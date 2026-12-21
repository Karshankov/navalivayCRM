import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TMP_DB = path.resolve(__dirname, `.tmp-referral-program-${Date.now()}.db`);
process.env.DATABASE_FILE = TMP_DB;
process.env.BOT_TOKEN = "test-bot-token";

const { db, initDb } = await import("../db.js");
initDb();

const {
  createReferralInviteLink,
  redeemReferralInviteLink,
  handleOrderDeliveredForReferral,
  handleOrderRevertedForReferral,
  updateReferralProgramSettings,
  getReferralProgramSettings,
  setCustomerCustomReferralTerms,
  getCustomerReferralOverview,
  getCrmCustomerReferralDetails,
  canCustomerInvite,
} = await import("../utils/referral-program-service.js");
const { processDueReferralNotifications } = await import("../utils/referral-notify-worker.js");
const { getBalanceMinor } = await import("../utils/cashback-service.js");
const { migrateReferralProgram } = await import("../migrations/add_referral_program.js");

let passed = 0;
function check(cond, msg) {
  assert.ok(cond, msg);
  passed += 1;
}

function makeCustomer({ id, tgId, username, firstName, withIssuedOrder = false, legacy = false }) {
  db.prepare(
    `INSERT INTO customers (id, telegram_id, telegram_username, first_name, access_authorized_at, access_authorization_source)
     VALUES (?, ?, ?, ?, DATETIME('now'), ?)`,
  ).run(id, String(tgId), username, firstName, legacy ? "legacy" : "referral");
  if (withIssuedOrder) {
    db.prepare(
      `INSERT INTO orders (id, order_number, customer_id, status, delivery_type, total_amount, final_amount, paid_amount, paid_at)
       VALUES (?, ?, ?, 'delivered', 'pickup', 20, 20, 20, DATETIME('now'))`,
    ).run(`ord_init_${id}`, Math.floor(Math.random() * 900000) + 100000, id);
  }
}

function upsertMockCustomer(identity) {
  const existing = db
    .prepare("SELECT * FROM customers WHERE telegram_id = ?")
    .get(String(identity.telegramId));
  if (existing) return existing;
  const id = `cust_${identity.telegramId}`;
  db.prepare(
    `INSERT INTO customers (id, telegram_id, telegram_username, first_name)
     VALUES (?, ?, ?, ?)`,
  ).run(id, String(identity.telegramId), identity.telegramUsername || null, identity.firstName || "User");
  return db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
}

// 0. Legacy preservation & idempotent migration
makeCustomer({ id: "c_legacy_inviter", tgId: 1001, username: "leg_inv", firstName: "Legacy1", legacy: true, withIssuedOrder: true });
makeCustomer({ id: "c_legacy_invitee", tgId: 1002, username: "leg_ref", firstName: "Legacy2", legacy: false });
db.prepare(
  `INSERT INTO customer_referrals (invitee_customer_id, inviter_customer_id, inviter_username_snapshot, submitted_username, reward_status, conditions_source)
   VALUES ('c_legacy_invitee', 'c_legacy_inviter', 'leg_inv', 'leg_inv', 'legacy', 'legacy')`,
).run();
migrateReferralProgram();
const legRow = db.prepare("SELECT * FROM customer_referrals WHERE invitee_customer_id = 'c_legacy_invitee'").get();
check(legRow.reward_status === "legacy", "legacy referral preserved after re-migration");

// 1-3. One-time links: unique, multiple active allowed, unavailable before first issued order
makeCustomer({ id: "c_no_orders", tgId: 2001, username: "no_ord", firstName: "NoOrders" });
check(canCustomerInvite("c_no_orders").reason === "no_issued_order", "cannot invite without issued order");

makeCustomer({ id: "c_inviter", tgId: 2002, username: "inviter_one", firstName: "Inviter", withIssuedOrder: true });
const link1 = createReferralInviteLink("c_inviter");
const link2 = createReferralInviteLink("c_inviter");
check(link1.token !== link2.token && link1.token.length >= 20, "each click generates unique unpredictable token");
const activeLinks = db.prepare("SELECT * FROM referral_invite_links WHERE inviter_customer_id = 'c_inviter' AND status = 'active'").all();
check(activeLinks.length === 2, "creating second link does not invalidate first unused link");

// 4-7. Auto-auth new user, link exhausted for second new user, returning invitee, existing user, self-link
const resNew = redeemReferralInviteLink({
  startParam: link1.start_param,
  identity: { telegramId: "3001", telegramUsername: "friend1", firstName: "Friend1" },
  upsertCustomer: upsertMockCustomer,
});
check(resNew.outcome === "auto_authorized", "new user auto-authorized via link1");

const ovInviter = getCustomerReferralOverview("c_inviter");
check(ovInviter.referrals.length === 1 && ovInviter.referrals[0].username === "friend1", "new user appears in inviter referrals");

const resSecondNew = redeemReferralInviteLink({
  startParam: link1.start_param,
  identity: { telegramId: "3002", telegramUsername: "friend2", firstName: "Friend2" },
  upsertCustomer: upsertMockCustomer,
});
check(resSecondNew.outcome === "link_exhausted", "used link blocks second new user");

const resReturnInvitee = redeemReferralInviteLink({
  startParam: link1.start_param,
  identity: { telegramId: "3001", telegramUsername: "friend1", firstName: "Friend1" },
  upsertCustomer: upsertMockCustomer,
});
check(resReturnInvitee.outcome === "existing_customer", "returning invitee re-opening own link gets existing_customer");

const resExistingOnUnused = redeemReferralInviteLink({
  startParam: link2.start_param,
  identity: { telegramId: "1001", telegramUsername: "leg_inv", firstName: "Legacy1" },
  upsertCustomer: upsertMockCustomer,
});
check(resExistingOnUnused.outcome === "existing_customer", "existing customer does not consume unused link");
const link2AfterExisting = db.prepare("SELECT status FROM referral_invite_links WHERE id = ?").get(link2.id);
check(link2AfterExisting.status === "active", "link2 remains active after existing customer visit");

const resSelf = redeemReferralInviteLink({
  startParam: link2.start_param,
  identity: { telegramId: "2002", telegramUsername: "inviter_one", firstName: "Inviter" },
  upsertCustomer: upsertMockCustomer,
});
check(resSelf.outcome === "existing_customer", "self-link does not create self-referral");

// 10-11. Error during registration rolls back and preserves link; forged link rejected
let failedRollbackOk = false;
try {
  redeemReferralInviteLink({
    startParam: link2.start_param,
    identity: { telegramId: "3003", telegramUsername: "friend3", firstName: "Friend3" },
    upsertCustomer: () => { throw new Error("simulated_db_error"); },
  });
} catch {
  failedRollbackOk = true;
}
check(failedRollbackOk && db.prepare("SELECT status FROM referral_invite_links WHERE id = ?").get(link2.id).status === "active", "error during registration preserves link");
check(redeemReferralInviteLink({ startParam: "ref_invalidtoken123456", identity: { telegramId: "3004" }, upsertCustomer: upsertMockCustomer }).outcome === "invalid_link", "forged link rejected");

// 12-18. Order amount counting, idempotency, cashback payout, revert, no double payout
updateReferralProgramSettings({ status: "active", required_amount_minor: 2000, reward_minor: 1500, apply_to_existing: true });
const inviteeId = resNew.customer.id;
db.prepare("INSERT INTO orders (id, order_number, customer_id, status, total_amount, final_amount) VALUES ('o_r1', 9001, ?, 'delivered', 10, 10)").run(inviteeId);
db.prepare("INSERT INTO orders (id, order_number, customer_id, status, total_amount, final_amount) VALUES ('o_r2', 9002, ?, 'delivered', 10, 10)").run(inviteeId);
db.prepare("INSERT INTO orders (id, order_number, customer_id, status, total_amount, final_amount) VALUES ('o_r3', 9003, ?, 'delivered', 10, 10)").run(inviteeId);

handleOrderDeliveredForReferral({ orderId: "o_r1", customerId: inviteeId });
handleOrderDeliveredForReferral({ orderId: "o_r1", customerId: inviteeId }); // duplicate!
check(getCustomerReferralOverview("c_inviter").referrals[0].completed_orders === 1 && getCustomerReferralOverview("c_inviter").referrals[0].completed_amount_minor === 1000, "repeated order processing does not double count");
check(getBalanceMinor("c_inviter") === 0, "no cashback before threshold");

handleOrderDeliveredForReferral({ orderId: "o_r2", customerId: inviteeId });
check(getBalanceMinor("c_inviter") === 1500, "cashback 15 BYN credited on threshold");

handleOrderDeliveredForReferral({ orderId: "o_r3", customerId: inviteeId });
check(getBalanceMinor("c_inviter") === 1500, "subsequent orders do not trigger duplicate payout");

// 19. Userbot notifications & error resilience
let sentMessages = [];
const failTick = await processDueReferralNotifications(async () => { throw new Error("userbot_offline"); });
check(failTick.processed === 2 && failTick.sent === 0, "notification failure does not throw or lose queue");
db.prepare("UPDATE referral_notifications SET next_attempt_at = DATETIME('now')").run();
const okTick = await processDueReferralNotifications(async (msg) => { sentMessages.push(msg); return { ok: true }; });
check(okTick.sent === 2 && sentMessages.length === 2, "both new_referral and reward_earned sent once via userbot");
const secondTick = await processDueReferralNotifications(async (msg) => { sentMessages.push(msg); return { ok: true }; });
check(secondTick.processed === 0 && sentMessages.length === 2, "notifications are never duplicated");

// 22-23. Custom customer terms apply only to future referrals
setCustomerCustomReferralTerms("c_inviter", { required_amount_minor: 3000, reward_minor: 5000 });
const link3 = createReferralInviteLink("c_inviter");
const resFriend3 = redeemReferralInviteLink({
  startParam: link3.start_param,
  identity: { telegramId: "3005", telegramUsername: "friend5", firstName: "Friend5" },
  upsertCustomer: upsertMockCustomer,
});
check(resFriend3.terms.required_amount_minor === 3000 && resFriend3.terms.reward_minor === 5000, "custom terms applied to new referral");
const crmDetails = getCrmCustomerReferralDetails("c_inviter");
check(crmDetails.referrals.length === 2, "CRM details show both referrals");

// 24-28. Disable Mode 1 (paused_new) & Mode 2 (paused_all) & Re-enable
const linkUnusedBeforePause = createReferralInviteLink("c_inviter");
updateReferralProgramSettings({ status: "paused_new" });
check(redeemReferralInviteLink({ startParam: linkUnusedBeforePause.start_param, identity: { telegramId: "3006" }, upsertCustomer: upsertMockCustomer }).outcome === "program_disabled", "paused_new blocks unused link");
db.prepare("INSERT INTO orders (id, order_number, customer_id, status, total_amount, final_amount) VALUES ('o_f5_1', 9004, ?, 'delivered', 10, 10)").run(resFriend3.customer.id);
handleOrderDeliveredForReferral({ orderId: "o_f5_1", customerId: resFriend3.customer.id });
check(getCustomerReferralOverview("c_inviter").referrals.find((r) => r.customer_id === resFriend3.customer.id).completed_orders === 1, "paused_new still counts existing referral orders");

updateReferralProgramSettings({ status: "paused_all" });
db.prepare("INSERT INTO orders (id, order_number, customer_id, status, total_amount, final_amount) VALUES ('o_f5_pause', 9005, ?, 'delivered', 10, 10)").run(resFriend3.customer.id);
handleOrderDeliveredForReferral({ orderId: "o_f5_pause", customerId: resFriend3.customer.id });
check(getCustomerReferralOverview("c_inviter").referrals.find((r) => r.customer_id === resFriend3.customer.id).completed_orders === 1, "paused_all suspends counting");

updateReferralProgramSettings({ status: "active" });
check(getCustomerReferralOverview("c_inviter").referrals.find((r) => r.customer_id === resFriend3.customer.id).completed_orders === 1, "orders during paused_all are not counted retroactively");
const resAfterReenable = redeemReferralInviteLink({
  startParam: linkUnusedBeforePause.start_param,
  identity: { telegramId: "3006", telegramUsername: "friend6", firstName: "Friend6" },
  upsertCustomer: upsertMockCustomer,
});
check(resAfterReenable.outcome === "auto_authorized", "unused link works again after re-enabling");

// 29. Inviter banned AFTER creating link: previously generated link must NOT authorize friend
const linkBeforeBan = createReferralInviteLink("c_inviter");
db.prepare("INSERT INTO customer_blocks (id, customer_id, reason, active, blocked_at) VALUES ('blk_inviter', 'c_inviter', 'ban test', 1, DATETIME('now'))").run();
const resAfterInviterBan = redeemReferralInviteLink({
  startParam: linkBeforeBan.start_param,
  identity: { telegramId: "3007", telegramUsername: "friend7", firstName: "Friend7" },
  upsertCustomer: upsertMockCustomer,
});
check(resAfterInviterBan.outcome === "invalid_link", "previously generated link is rejected when inviter is banned");
db.prepare("UPDATE customer_blocks SET active = 0, unblocked_at = DATETIME('now') WHERE id = 'blk_inviter'").run();

// Cleanup temp DB
for (const ext of ["", "-shm", "-wal"]) {
  try { fs.unlinkSync(`${TMP_DB}${ext}`); } catch { /* ignore */ }
}

console.log(`=== referral-program.test.js: ${passed} passed ===`);

import { optionalTelegramMiniAppAuth, requireTelegramMiniAppAuth } from "../telegram-miniapp-auth.js";
import { db } from "../db.js";
import { createBlock, deletePendingBan, getActiveBlockForTelegramId, getPendingBanForUsername } from "./customer-blocks.js";
import { ensureUnauthorizedCustomer } from "./referral-authorization.js";

// Re-read under the write lock: a second launch or a staff cancellation may
// have resolved the same pending ban while this request waited for SQLite.
const bindVerifiedBan = db.transaction((identity) => {
  const active = getActiveBlockForTelegramId(identity.telegramId);
  if (active) return active;
  const pending = getPendingBanForUsername(identity.telegramUsername);
  if (!pending) return null;
  const customer = ensureUnauthorizedCustomer(identity);
  const { block } = createBlock({
    customer_id: customer.id,
    reason: pending.reason,
    block_until: pending.block_until,
    blocked_by: pending.created_by,
  });
  deletePendingBan(pending.id);
  return block;
});

export function resolveMiniAppBlock(identity) {
  let block = getActiveBlockForTelegramId(identity.telegramId);
  if (!block) {
    block = getPendingBanForUsername(identity.telegramUsername);
    if (block && identity.verified && identity.telegramId) {
      block = bindVerifiedBan.immediate(identity);
    }
  }
  if (!block) return null;
  return {
    reason: block.reason ?? null,
    block_until: block.block_until ?? null,
    blocked_at: block.blocked_at ?? block.created_at,
  };
}

function checkCustomerBlock(req, res, next) {
  const block = req.telegramAuth && resolveMiniAppBlock(req.telegramAuth);
  if (block) {
    return res.set("Cache-Control", "no-store").status(403).json({ error: "customer_blocked", block });
  }
  return next();
}

export const requireMiniAppAccess = [requireTelegramMiniAppAuth(), checkCustomerBlock];
export const optionalMiniAppAccess = [optionalTelegramMiniAppAuth(), checkCustomerBlock];

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useEventListener } from "@vueuse/core";
import { RouterLink, useRoute, useRouter } from "vue-router";
import inviteArt from "@/assets/profile/invite.png";
import cashbackArt from "@/assets/profile/cashback.png";
import { useUserStore, type CashbackSummary, type ReferralFriendItem, type ReferralOverview } from "@/stores/user";
import { useTelegramFullscreen } from "@/composables/useTelegramFullscreen";
import { useTheme } from "@/composables/useTheme";

const { canAddToHomeScreen, requestAddToHomeScreen } = useTelegramFullscreen();
const { isDark, toggleTheme } = useTheme();

const props = defineProps<{
  name: string;
  photoUrl: string | null;
  totalOrders?: number;
  referralCount?: number;
  cashback?: CashbackSummary | null;
}>();
const emit = defineEmits<{ dialogChange: [open: boolean] }>();
const userStore = useUserStore();
let routeRef: ReturnType<typeof useRoute> | null = null;
let routerRef: ReturnType<typeof useRouter> | null = null;
try {
  routeRef = useRoute();
  routerRef = useRouter();
} catch {
  /* noop: unit test without vue-router */
}

type Sheet = "referrals" | "invite";
const sheet = ref<Sheet | null>(null);
const panel = ref<HTMLElement | null>(null);
const expanded = ref(false);
const dragHeight = ref<number>();
const avatarError = ref(false);
let trigger: HTMLElement | null = null;
let drag: { startY: number; height: number; source: "touch" | "pointer"; id: number } | null = null;
let suppressGripClick = false;

/** Кэшбэк: баланс, уровень и прогресс до следующего уровня. */
const cashbackBalanceValue = computed(() => {
  if (!props.cashback) return "—";
  const byn = Number(props.cashback.balanceMinor || 0) / 100;
  return byn.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
});

const cashbackExplanation = computed(() => {
  if (!props.cashback) return "Данные пока недоступны";
  if (props.cashback.frozen) return "Заморожен менеджером";
  return "Возвращается с каждой покупки";
});

const cashbackTiersExpanded = ref(false);

const nextCashbackRate = computed(() => {
  if (!props.cashback || props.cashback.level >= 2) return null;
  return props.cashback.nextLevelRate ?? 5;
});

/** Сколько BYN осталось до 2-го уровня; null на 2-м уровне. */
const nextLevelRemainingByn = computed(() => {
  const cashback = props.cashback;
  if (!cashback || cashback.level >= 2) return null;
  const next = Number(cashback.nextLevelAt || 0);
  const spent = Number(cashback.lifetimeSpentMinor ?? cashback.yearSpentMinor ?? 0);
  const left = Math.max(0, next - spent);
  return (left / 100).toLocaleString("ru-RU", { maximumFractionDigits: 0 });
});

/** Полоса прогресса на 1-м уровне: от 0 до порога 2-го уровня. */
const cashbackProgress = computed(() => {
  const cashback = props.cashback;
  if (!cashback) return 0;
  if (cashback.level >= 2) return 100;
  const spent = Number(cashback.lifetimeSpentMinor ?? cashback.yearSpentMinor ?? 0);
  const next = Number(cashback.nextLevelAt || 0);
  if (next <= 0) return 100;
  const progress = (spent / next) * 100;
  return Math.min(100, Math.max(0, Math.round(progress)));
});

const maxOrderTierRate = computed(() => {
  const cashback = props.cashback;
  if (!cashback) return 0;
  if (typeof cashback.maxRate === "number" && cashback.maxRate > 0) return cashback.maxRate;
  const tiers = cashback.orderTiers || [];
  return tiers.reduce((max, t) => Math.max(max, Number(t.rate || 0)), cashback.rate);
});

const formattedOrderTiers = computed(() => {
  const cashback = props.cashback;
  if (!cashback || cashback.level < 2) return [];
  const raw = cashback.orderTiers?.length
    ? cashback.orderTiers
    : [
        { min_order_byn: 0, rate: cashback.rate },
        { min_order_byn: 100, rate: 7 },
        { min_order_byn: 250, rate: 10 },
      ];
  const sorted = [...raw].sort((a, b) => Number(a.min_order_byn) - Number(b.min_order_byn));
  return sorted.map((tier, idx) => {
    const min = Number(tier.min_order_byn);
    const next = sorted[idx + 1];
    let label = "";
    if (min === 0) {
      label = next ? `Заказ до ${next.min_order_byn} BYN` : "Любой заказ";
    } else if (next) {
      const upper = next.min_order_byn > min + 1 ? next.min_order_byn - 1 : next.min_order_byn;
      label = `Заказ на ${min}–${upper} BYN`;
    } else {
      label = `Заказ от ${min} BYN`;
    }
    return { label, rate: `${tier.rate}%` };
  });
});

watch(
  () => props.photoUrl,
  () => { avatarError.value = false; },
);

const inviteNoOrderErrorVisible = ref(false);
const inviteNoOrderErrorKey = ref(0);
let inviteNoOrderErrorTimer: ReturnType<typeof window.setTimeout> | null = null;
function showInviteNoOrderError() {
  if (inviteNoOrderErrorTimer) {
    window.clearTimeout(inviteNoOrderErrorTimer);
    inviteNoOrderErrorTimer = null;
  }
  inviteNoOrderErrorKey.value += 1;
  inviteNoOrderErrorVisible.value = true;
  inviteNoOrderErrorTimer = window.setTimeout(() => {
    inviteNoOrderErrorVisible.value = false;
    inviteNoOrderErrorTimer = null;
  }, 4100);
}

async function openSheet(kind: Sheet, event?: MouseEvent) {
  trigger = (event?.currentTarget as HTMLElement | null) ?? null;
  expanded.value = false;
  if (kind === "referrals") {
    sheet.value = kind;
    void loadReferralOverview();
    return;
  }
  if (kind === "invite") {
    if (inviteLinkLoading.value) return;
    inviteLinkLoading.value = true;
    inviteLinkError.value = "";
    inviteCannotInviteReason.value = null;
    try {
      const res = await userStore.createReferralInviteLink();
      inviteLinkUrl.value = res.url;
      sheet.value = "invite";
      if (!referralData.value) {
        void loadReferralOverview();
      }
    } catch (err: any) {
      const code = err?.code;
      if (code === "no_issued_order") {
        showInviteNoOrderError();
        return;
      }
      if (["program_disabled", "invite_banned", "customer_blocked"].includes(code)) {
        inviteCannotInviteReason.value = code;
      } else {
        inviteLinkError.value = err?.message || "Не удалось создать ссылку";
      }
      sheet.value = "invite";
      if (!referralData.value) {
        void loadReferralOverview();
      }
    } finally {
      inviteLinkLoading.value = false;
    }
  }
}

// --- Реферальные данные и одноразовые ссылки ---
const referralData = ref<ReferralOverview | null>(null);
const referralLoading = ref(false);
const referralError = ref("");

const inviteLinkUrl = ref("");
const inviteLinkLoading = ref(false);
const inviteLinkError = ref("");
const inviteCannotInviteReason = ref<string | null>(null);

watch(
  () => routeRef?.query?.sheet,
  (sheetQuery) => {
    if (sheetQuery === "referrals") {
      openSheet("referrals");
      if (routerRef && routeRef) {
        const nextQuery = { ...routeRef.query };
        delete nextQuery.sheet;
        void routerRef.replace({ query: nextQuery });
      }
    }
  },
  { immediate: true },
);

async function loadReferralOverview() {
  referralLoading.value = true;
  referralError.value = "";
  try {
    referralData.value = await userStore.fetchReferralOverview();
  } catch (err: any) {
    referralError.value = err?.message || "Не удалось загрузить данные о рефералах";
  } finally {
    referralLoading.value = false;
  }
}

async function generateFreshInviteLink(options: { silent?: boolean } = {}) {
  if (!options.silent) {
    inviteLinkLoading.value = true;
    inviteLinkUrl.value = "";
  }
  inviteLinkError.value = "";
  inviteCannotInviteReason.value = null;
  try {
    const res = await userStore.createReferralInviteLink();
    inviteLinkUrl.value = res.url;
  } catch (err: any) {
    const code = err?.code;
    if (["program_disabled", "no_issued_order", "invite_banned", "customer_blocked"].includes(code)) {
      inviteCannotInviteReason.value = code;
    } else if (!options.silent) {
      inviteLinkError.value = err?.message || "Не удалось создать ссылку";
    }
  } finally {
    if (!options.silent) {
      inviteLinkLoading.value = false;
    }
  }
}

function handleShareInviteLink() {
  const url = inviteLinkUrl.value;
  if (!url) return;
  const text = "Переходи по моей одноразовой ссылке в НАВАЛИВАЙ!";
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  if (window.Telegram?.WebApp?.openTelegramLink) {
    window.Telegram.WebApp.openTelegramLink(shareUrl);
  } else {
    window.open(shareUrl, "_blank", "noopener,noreferrer");
  }
  // Сразу под капотом меняем ссылку на новую.
  void generateFreshInviteLink({ silent: true });
}

function formatByn(minor?: number | null): string {
  const val = Number(minor || 0) / 100;
  return val.toLocaleString("ru-RU", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function formatOrdersCount(count: number): string {
  const abs = Math.abs(Math.trunc(count));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 19) return `${abs} заказов`;
  if (mod10 === 1) return `${abs} заказ`;
  if (mod10 >= 2 && mod10 <= 4) return `${abs} заказа`;
  return `${abs} заказов`;
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso.includes("T") ? iso : iso.replace(" ", "T") + "Z");
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

function friendInitials(name: string): string {
  const parts = String(name || "").replace(/^@/, "").trim().split(/\s+/);
  if (!parts[0]) return "Д";
  return ((parts[0][0] || "") + (parts[1]?.[0] || "")).toUpperCase();
}

function friendProgressPct(friend: ReferralFriendItem): number {
  if (friend.reward_status === "rewarded") return 100;
  if (friend.reward_status === "legacy") return 100;
  const req = Number(friend.required_amount_minor || 0);
  if (req <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((Number(friend.completed_amount_minor || 0) / req) * 100)));
}

const displayReferralCount = computed(() => {
  if (referralData.value) return referralData.value.referrals.length;
  return props.referralCount ?? "—";
});

const cannotInviteText = computed(() => {
  switch (inviteCannotInviteReason.value) {
    case "program_disabled":
      return "Реферальная программа временно приостановлена.";
    case "no_issued_order":
      return "Приглашать друзей можно после первого выданного заказа.";
    case "invite_banned":
    case "customer_blocked":
      return "Приглашение друзей недоступно для вашего аккаунта.";
    default:
      return "";
  }
});

async function closeSheet() {
  if (!sheet.value) return;
  drag = null;
  dragHeight.value = undefined;
  sheet.value = null;
  const previousTrigger = trigger;
  trigger = null;
  await nextTick();
  previousTrigger?.focus({ preventScroll: true });
}

watch(sheet, async (kind, _, onCleanup) => {
  emit("dialogChange", kind !== null);
  if (!kind) return;

  const html = document.documentElement;
  const body = document.body;
  const previousHtmlOverflow = html.style.overflow;
  const previousBodyOverflow = body.style.overflow;
  html.style.overflow = "hidden";
  body.style.overflow = "hidden";

  const webApp = window.Telegram?.WebApp;
  const swipesEnabled = (webApp as { isVerticalSwipesEnabled?: boolean } | undefined)
    ?.isVerticalSwipesEnabled;
  const pauseSwipes = kind === "referrals" && swipesEnabled === true;
  if (pauseSwipes) webApp?.disableVerticalSwipes?.();
  onCleanup(() => {
    html.style.overflow = previousHtmlOverflow;
    body.style.overflow = previousBodyOverflow;
    if (pauseSwipes) webApp?.enableVerticalSwipes?.();
  });

  await nextTick();
  if (sheet.value === kind) panel.value?.focus({ preventScroll: true });
});

function handleDialogKey(event: KeyboardEvent) {
  if (event.key === "Escape") {
    event.preventDefault();
    void closeSheet();
  }
  if (event.key !== "Tab") return;
  const focusable = panel.value?.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex="0"]');
  const first = focusable?.[0];
  const last = focusable?.[focusable.length - 1];
  if (!first || !last) return;
  if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.value)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function viewportHeight() {
  return window.visualViewport?.height || window.innerHeight;
}

function startDrag(event: TouchEvent | PointerEvent) {
  if (drag || sheet.value !== "referrals" || !panel.value) return;
  if ((event.target as Element).closest("button.sheet-close")) return;

  let startY: number;
  let source: "touch" | "pointer";
  let id: number;
  if ("touches" in event) {
    if (event.touches.length !== 1) return;
    startY = event.touches[0].clientY;
    id = event.touches[0].identifier;
    source = "touch";
  } else {
    if (event.pointerType === "touch" || event.button !== 0 || !event.isPrimary) return;
    startY = event.clientY;
    id = event.pointerId;
    source = "pointer";
  }

  suppressGripClick = false;
  drag = { startY, height: panel.value.getBoundingClientRect().height, source, id };
}

function moveDrag(event: Event, y: number) {
  if (!drag) return;
  const distance = drag.startY - y;
  if (dragHeight.value === undefined && Math.abs(distance) < 4) return;
  const height = viewportHeight();
  dragHeight.value = Math.max(height * 0.28, Math.min(height * 0.94, drag.height + distance));
  if (event.cancelable) event.preventDefault();
}

function finishDrag(y?: number) {
  if (!drag) return;
  const distance = drag.startY - (y ?? drag.startY);
  const height = drag.height + distance;
  const moved = dragHeight.value !== undefined;
  drag = null;
  dragHeight.value = undefined;
  if (!moved) return;

  suppressGripClick = true;
  if (y === undefined) return;
  if (height < viewportHeight() * 0.44) {
    void closeSheet();
  } else {
    expanded.value = distance > 30 || (distance >= -30 && height > viewportHeight() * 0.78);
  }
}

function toggleExpanded(event: MouseEvent) {
  if (event.detail !== 0 && suppressGripClick) return;
  expanded.value = !expanded.value;
}

function trackedTouch(event: TouchEvent) {
  if (drag?.source !== "touch") return;
  const id = drag.id;
  return Array.from(event.changedTouches).find((touch) => touch.identifier === id);
}

function isTrackedPointer(event: PointerEvent) {
  return drag?.source === "pointer" && event.pointerId === drag.id;
}

useEventListener("touchmove", (event) => {
  const touch = trackedTouch(event);
  if (touch) moveDrag(event, touch.clientY);
}, { passive: false, capture: true });
useEventListener("touchend", (event) => {
  const touch = trackedTouch(event);
  if (touch) finishDrag(touch.clientY);
}, { capture: true });
useEventListener("touchcancel", (event) => {
  if (trackedTouch(event)) finishDrag();
}, { capture: true });
useEventListener("pointermove", (event) => {
  if (isTrackedPointer(event)) moveDrag(event, event.clientY);
});
useEventListener("pointerup", (event) => {
  if (isTrackedPointer(event)) finishDrag(event.clientY);
});
useEventListener("pointercancel", (event) => {
  if (isTrackedPointer(event)) finishDrag();
});

</script>

<template>
  <div class="profile-overview" :inert="sheet !== null">
    <section class="summary-card">
      <div class="profile-row">
        <div class="avatar">
          <img v-if="photoUrl && !avatarError" :src="photoUrl" :alt="name" @error="avatarError = true" />
          <svg v-else width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="8" r="4" stroke="#aab2bd" stroke-width="1.8" />
            <path d="M4 21C4 17.134 7.58172 14 12 14C16.4183 14 20 17.134 20 21" stroke="#aab2bd" stroke-width="1.8" stroke-linecap="round" />
          </svg>
        </div>

        <div class="profile-info">
          <span class="profile-name" :title="name">{{ name }}</span>
          <div class="stats">
            <RouterLink class="stat orders-stat" to="/profile/orders">
              <strong>{{ totalOrders ?? "—" }}</strong>
              <span class="stat-caption">Мои заказы
                <svg aria-hidden="true" fill="none" height="10" width="10" viewBox="0 0 12 12">
                  <path d="m4 2.5 3.5 3.5L4 9.5" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" />
                </svg>
              </span>
            </RouterLink>
            <button type="button" class="stat referrals-stat" aria-haspopup="dialog" @click="openSheet('referrals', $event)">
              <strong>{{ displayReferralCount }}</strong>
              <span class="stat-caption">Мои рефералы
                <svg aria-hidden="true" fill="none" height="10" width="10" viewBox="0 0 12 12">
                  <path d="m4 2.5 3.5 3.5L4 9.5" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" />
                </svg>
              </span>
            </button>
          </div>
        </div>
      </div>

      <button type="button" class="invite-action" aria-haspopup="dialog" :disabled="inviteLinkLoading" @click="openSheet('invite', $event)">
        <img :src="inviteArt" alt="" />
        <span><strong>Пригласить друга</strong><small>Получайте кэшбэк за друзей</small></span>
        <svg aria-hidden="true" class="invite-arrow" fill="none" viewBox="0 0 12 12">
          <path d="m4 2.5 3.5 3.5L4 9.5" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" />
        </svg>
      </button>
      <div
        v-if="inviteNoOrderErrorVisible"
        :key="inviteNoOrderErrorKey"
        class="invite-inline-error"
        role="alert"
        data-test="invite-no-order-error"
      >
        <svg aria-hidden="true" fill="none" focusable="false" viewBox="0 0 20 20">
          <circle cx="10" cy="10" r="8" stroke="currentColor" stroke-width="1.5"></circle>
          <path d="M10 5.8v4.7m0 3.2h.01" stroke="currentColor" stroke-linecap="round" stroke-width="1.7"></path>
        </svg>
        <div class="invite-inline-error__copy">
          <strong>Вы ещё не сделали первый заказ, вы не можете приглашать</strong>
          <div aria-hidden="true" class="invite-inline-error__timer"><i></i></div>
        </div>
      </div>
    </section>

    <section class="cashback-card" aria-label="Кэшбэк">
      <div class="cashback-layout">
        <img class="cashback-art" :src="cashbackArt" alt="" />
        <div class="cashback-intro">
          <span class="cashback-heading">
            Кэшбэк <span v-if="cashback" class="cashback-rate">{{ cashback.rate }}%</span>
          </span>
          <span class="cashback-explain">{{ cashbackExplanation }}</span>
        </div>
        <div class="cashback-balance cashback-money">
          <span>Баланс</span>
          <strong>
            {{ cashbackBalanceValue }}<small v-if="cashback"> BYN</small>
          </strong>
        </div>
      </div>
      <template v-if="cashback && cashback.level >= 2">
        <div class="cashback-tier-summary">
          <span class="cashback-tier-summary-text">
            Кэшбэк до <strong>{{ maxOrderTierRate }}%</strong> за заказ
          </span>
          <button
            v-if="formattedOrderTiers.length"
            type="button"
            class="cashback-tier-toggle"
            :aria-expanded="cashbackTiersExpanded"
            @click="cashbackTiersExpanded = !cashbackTiersExpanded"
          >
            <span>{{ cashbackTiersExpanded ? "Свернуть" : "Подробнее" }}</span>
            <svg
              aria-hidden="true"
              class="cashback-tier-chevron"
              :class="{ 'is-open': cashbackTiersExpanded }"
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
            >
              <path d="m2.5 4.5 3.5 3.5 3.5-3.5" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" />
            </svg>
          </button>
        </div>

        <div v-if="cashbackTiersExpanded && formattedOrderTiers.length" class="cashback-tiers-panel">
          <strong class="cashback-tiers-title">Кэшбэк зависит от суммы заказа</strong>
          <ul class="cashback-tiers-list">
            <li v-for="tier in formattedOrderTiers" :key="tier.label" class="cashback-tiers-item">
              <span>{{ tier.label }}</span>
              <strong>{{ tier.rate }}</strong>
            </li>
          </ul>
        </div>
      </template>

      <template v-else>
        <div class="cashback-next cashback-money">
          <span v-if="cashback && nextLevelRemainingByn !== null && nextCashbackRate">
            До кэшбэка <b class="cashback-next-rate">{{ nextCashbackRate }}%</b> осталось потратить
          </span>
          <span v-else>Условия начисления</span>
          <strong v-if="cashback && nextLevelRemainingByn !== null">
            {{ nextLevelRemainingByn }} <small>BYN</small>
          </strong>
          <strong v-else>{{ cashback ? `${cashback.rate}%` : "—" }}</strong>
        </div>
        <div
          class="cashback-track"
          aria-hidden="true"
          :style="cashback ? { '--cashback-progress': cashbackProgress + '%' } : undefined"
        >
          <span v-if="cashback" class="cashback-track-fill" :style="{ width: cashbackProgress + '%' }"></span>
        </div>
      </template>
      <p v-if="cashback?.frozen" class="cashback-frozen">Кэшбэк заморожен менеджером — начисление и списание приостановлены.</p>
    </section>

    <button
      v-if="canAddToHomeScreen"
      type="button"
      class="invite-action homescreen-action"
      style="margin-top: 12px"
      @click="requestAddToHomeScreen"
    >
      <svg aria-hidden="true" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" style="color: #dc0d0d; flex: none; margin-left: 4px">
        <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v11.25m0-11.25 3.75 3.75M12 4.5 8.25 8.25M4.5 14.25v3a2.25 2.25 0 0 0 2.25 2.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-3" />
      </svg>
      <span>
        <strong>Добавить на главный экран</strong>
        <small>Быстрый доступ к магазину как к приложению</small>
      </span>
      <svg class="invite-arrow" aria-hidden="true" fill="none" viewBox="0 0 12 12">
        <path d="m4 2.5 3.5 3.5L4 9.5" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" />
      </svg>
    </button>

    <button
      v-if="false"
      type="button"
      class="invite-action theme-toggle-row"
      :aria-pressed="isDark"
      style="margin-top: 12px"
      @click="toggleTheme"
    >
      <svg aria-hidden="true" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" style="color: #dc0d0d; flex: none; margin-left: 4px">
        <path v-if="isDark" stroke-linecap="round" stroke-linejoin="round" d="M21.752 15.002A9.718 9.718 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z" />
        <path v-else stroke-linecap="round" stroke-linejoin="round" d="M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z" />
      </svg>
      <span>
        <strong>Тёмная тема</strong>
        <small>{{ isDark ? "Включена" : "Выключена · светлая" }}</small>
      </span>
      <span class="theme-switch" :class="{ 'theme-switch--on': isDark }" aria-hidden="true">
        <span class="theme-switch__thumb" />
      </span>
    </button>
  </div>

  <Teleport to="body">
    <Transition name="profile-sheet" :duration="400">
      <div v-if="sheet" class="sheet-shell profile-safe-area" :class="'sheet-shell--' + sheet">
        <div class="sheet-mask" aria-hidden="true" @click="closeSheet"></div>
        <section
          ref="panel"
          class="sheet-panel"
          :class="{ 'sheet-panel--expanded': expanded, 'sheet-panel--dragging': dragHeight !== undefined }"
          :style="{ height: dragHeight === undefined ? undefined : dragHeight + 'px' }"
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-sheet-title"
          tabindex="-1"
          @keydown="handleDialogKey"
        >
          <button v-if="sheet === 'referrals'" type="button" class="sheet-grip" aria-label="Развернуть или свернуть панель"
            :aria-expanded="expanded" @click="toggleExpanded" @pointerdown="startDrag" @touchstart.passive="startDrag">
            <i></i>
          </button>
          <div v-else class="sheet-grip" aria-hidden="true"><i></i></div>

          <header class="sheet-head" @pointerdown="startDrag" @touchstart.passive="startDrag">
            <div v-if="sheet === 'referrals'">
              <h2 id="profile-sheet-title">Мои рефералы</h2>
              <p>Приглашённые клиенты</p>
            </div>
            <h2 v-else id="profile-sheet-title">Пригласить друга</h2>
            <button type="button" class="sheet-close" aria-label="Закрыть" @click="closeSheet">×</button>
          </header>

          <div v-if="sheet === 'referrals'" class="referral-scroll" tabindex="0" role="region" aria-labelledby="profile-friends-title">
            <div v-if="referralLoading && !referralData" class="rf-state-card">
              <p>Загружаем данные…</p>
            </div>
            <div v-else-if="referralError && !referralData" class="rf-state-card">
              <p>{{ referralError }}</p>
              <button type="button" class="rf-retry-btn" @click="loadReferralOverview">Повторить</button>
            </div>
            <template v-else-if="referralData">
              <section class="referral-reward">
                <img :src="inviteArt" alt="" />
                <h3 id="profile-friends-title">
                  Получайте {{ formatByn(referralData.terms.reward_minor) }} BYN за каждого друга
                </h3>
                <p>
                  Как только приглашённый друг потратит у нас суммарно
                  <b>{{ formatByn(referralData.terms.required_amount_minor) }} BYN</b>,
                  вы получите
                  <b>{{ formatByn(referralData.terms.reward_minor) }} BYN</b>
                  на баланс кэшбэка.
                </p>
              </section>

              <div v-if="referralData.program_status !== 'active'" class="rf-notice">
                {{
                  referralData.program_status === "paused_all"
                    ? "Реферальная программа временно приостановлена."
                    : "Новые приглашения временно отключены, начисления по текущим рефералам продолжаются."
                }}
              </div>

              <div class="rf-invited-by">
                <span>Заработано рефералами</span>
                <strong>{{ formatByn(referralData.total_earned_minor) }} BYN</strong>
              </div>

              <div class="rf-tools">
                <strong>Приглашённые друзья</strong>
                <span>{{ referralData.referrals.length }}</span>
              </div>

              <div v-if="!referralData.referrals.length" class="rf-state-card">
                <p>У вас пока нет приглашённых друзей.</p>
              </div>

              <div v-else class="rf-list">
                <article
                  v-for="friend in referralData.referrals"
                  :key="friend.customer_id"
                  class="rf-person"
                  :class="{ complete: friend.reward_status === 'rewarded' }"
                >
                  <div class="rf-avatar" aria-hidden="true">{{ friendInitials(friend.name) }}</div>
                  <div class="rf-person-content">
                    <div class="rf-person-title">
                      <strong>{{ friend.name }}</strong>
                      <span v-if="friend.reward_status === 'rewarded'" class="rf-tag rf-tag-paid">
                        +{{ formatByn(friend.reward_minor) }} BYN
                      </span>
                      <span v-else-if="friend.reward_status === 'legacy'" class="rf-tag rf-tag-muted">
                        Ранее
                      </span>
                      <span v-else class="rf-tag">
                        В процессе
                      </span>
                    </div>
                    <template v-if="friend.reward_status === 'legacy'">
                      <div class="rf-meta">
                        <span>Приглашён {{ formatShortDate(friend.joined_at) }}</span>
                        <span class="rf-pending">Историческая связь</span>
                      </div>
                    </template>
                    <template v-else>
                      <div class="rf-bar" aria-hidden="true">
                        <i :style="{ '--stage-fill': friendProgressPct(friend) + '%' }"></i>
                      </div>
                    </template>
                  </div>
                </article>
              </div>

              <template v-if="referralData.payout_history.length">
                <div class="rf-tools">
                  <strong>История начислений</strong>
                  <span>{{ referralData.payout_history.length }}</span>
                </div>
                <div class="rf-list">
                  <div v-for="payout in referralData.payout_history" :key="payout.id" class="rf-history-row">
                    <div>
                      <strong>+{{ formatByn(payout.amount_minor) }} BYN</strong>
                    </div>
                    <span>{{ formatShortDate(payout.created_at) }}</span>
                  </div>
                </div>
              </template>
            </template>
          </div>

          <div v-else class="invite-content">
            <div class="invite-card">
              <div class="invite-plane" aria-hidden="true">
                <svg viewBox="0 0 88 76" fill="none">
                  <defs>
                    <linearGradient id="inv-plane-top" x1="12" y1="10" x2="78" y2="38" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stop-color="#ff3b3b" />
                      <stop offset="100%" stop-color="#d80808" />
                    </linearGradient>
                    <linearGradient id="inv-plane-side" x1="28" y1="30" x2="64" y2="58" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stop-color="#b80000" />
                      <stop offset="100%" stop-color="#7a0000" />
                    </linearGradient>
                    <radialGradient id="inv-plane-shadow" cx="0.5" cy="0.5" r="0.5">
                      <stop offset="0%" stop-color="#000000" stop-opacity="0.16" />
                      <stop offset="100%" stop-color="#000000" stop-opacity="0" />
                    </radialGradient>
                  </defs>
                  <ellipse cx="44" cy="67" rx="22" ry="4.5" fill="url(#inv-plane-shadow)" />
                  <path d="M74 10 10 34l22 8 42-32Z" fill="url(#inv-plane-top)" />
                  <path d="M74 10 32 42l5 16 11-11 16 10L74 10Z" fill="url(#inv-plane-side)" />
                  <path d="M74 10 48 47l16 10L74 10Z" fill="url(#inv-plane-top)" />
                  <path d="m32 42 5 16 11-11-16-5Z" fill="#630000" />
                </svg>
              </div>
              <h3 class="invite-title">Вход по приглашению</h3>
              <template v-if="inviteCannotInviteReason">
                <p class="invite-desc">{{ cannotInviteText }}</p>
              </template>
              <template v-else-if="inviteLinkLoading && !inviteLinkUrl">
                <p class="invite-desc">Проверяем доступ и создаём ссылку…</p>
              </template>
              <template v-else-if="inviteLinkError && !inviteLinkUrl">
                <p class="invite-desc">{{ inviteLinkError }}</p>
                <button type="button" class="invite-share" :disabled="inviteLinkLoading" @click="generateFreshInviteLink()">
                  Попробовать снова
                </button>
              </template>
              <template v-else>
                <p v-if="referralData?.terms" class="invite-desc">
                  Друг сразу попадёт в приложение, а вы получите
                  <strong>{{ formatByn(referralData.terms.reward_minor) }} BYN</strong>
                  на баланс кэшбэка, как только он сделает покупок на сумму
                  <strong>{{ formatByn(referralData.terms.required_amount_minor) }} BYN</strong>
                  (по выданным заказам).
                </p>
                <p v-else class="invite-desc">
                  Друг сразу попадёт в приложение, а вы получите бонус на баланс кэшбэка после выполнения условий программы.
                </p>
                <button
                  type="button"
                  class="invite-share"
                  :disabled="inviteLinkLoading || !inviteLinkUrl"
                  @click="handleShareInviteLink"
                >
                  <svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24">
                    <path d="M12 16V3m-5 5 5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
                  </svg>
                  {{ inviteLinkLoading ? "Создаём ссылку…" : "Отправить приглашение" }}
                </button>
              </template>
            </div>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped src="./profileOverview.css"></style>
<style scoped>
.invite-inline-error {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 8px 4px 2px;
  text-align: left;
  color: #c51414;
  font: 500 11.5px/1.45 "Montserrat", Arial, sans-serif;
}

.invite-inline-error svg {
  width: 16px;
  height: 16px;
  flex: none;
  margin-top: 1px;
}

.invite-inline-error__copy {
  flex: 1;
  min-width: 0;
}

.invite-inline-error__copy strong {
  display: block;
  font-weight: 500;
  font-size: inherit;
}

.invite-inline-error__timer {
  height: 2px;
  margin-top: 6px;
  border-radius: 8px;
  background: #e10b0b18;
  overflow: hidden;
}

.invite-inline-error__timer i {
  display: block;
  width: 100%;
  height: 100%;
  background: #e10b0b;
  border-radius: inherit;
  transform-origin: left center;
  animation: profile-invite-err-countdown 3.65s linear 0.35s both;
}

@keyframes profile-invite-err-countdown {
  from {
    transform: scaleX(1);
  }
  to {
    transform: scaleX(0);
  }
}
</style>

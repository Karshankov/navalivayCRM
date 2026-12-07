<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useEventListener } from "@vueuse/core";
import { RouterLink } from "vue-router";
import inviteArt from "@/assets/profile/invite.png";
import cashbackArt from "@/assets/profile/cashback.png";
import type { CashbackSummary } from "@/stores/user";

const props = defineProps<{
  name: string;
  photoUrl: string | null;
  totalOrders?: number;
  cashback?: CashbackSummary | null;
}>();
const emit = defineEmits<{ dialogChange: [open: boolean] }>();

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
  return `${props.cashback.rate}% с каждой выдачи · уровень ${props.cashback.level}`;
});

const cashbackNextLabel = computed(() => {
  if (!props.cashback) return "До следующего уровня";
  return props.cashback.level >= 3 ? "Ваш уровень" : "До следующего уровня";
});

/** Сколько BYN осталось до следующего порога; null на максимальном уровне. */
const nextLevelRemainingByn = computed(() => {
  const cashback = props.cashback;
  if (!cashback || cashback.level >= 3) return null;
  const next = Number(cashback.nextLevelAt || 0);
  const spent = Number(cashback.yearSpentMinor || 0);
  const left = Math.max(0, next - spent);
  return (left / 100).toLocaleString("ru-RU", { maximumFractionDigits: 0 });
});

const cashbackLevelBadge = computed(() => {
  const cashback = props.cashback;
  if (!cashback) return "—";
  return `Максимальный · ${cashback.rate}%`;
});

/** Полоса прогресса: путь от порога текущего уровня к следующему. */
const cashbackProgress = computed(() => {
  const cashback = props.cashback;
  if (!cashback) return 0;
  if (cashback.level >= 3) return 100;
  const spent = Number(cashback.yearSpentMinor || 0);
  const next = Number(cashback.nextLevelAt || 0);
  const previous = cashback.level === 1 ? 0 : 50000;
  const span = next - previous;
  if (span <= 0) return 100;
  const progress = ((spent - previous) / span) * 100;
  return Math.min(100, Math.max(0, Math.round(progress)));
});

watch(
  () => props.photoUrl,
  () => { avatarError.value = false; },
);

function openSheet(kind: Sheet, event: MouseEvent) {
  trigger = event.currentTarget as HTMLElement;
  expanded.value = false;
  sheet.value = kind;
}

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
              <strong>—</strong>
              <span class="stat-caption">Мои рефералы
                <svg aria-hidden="true" fill="none" height="10" width="10" viewBox="0 0 12 12">
                  <path d="m4 2.5 3.5 3.5L4 9.5" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" />
                </svg>
              </span>
            </button>
          </div>
        </div>
      </div>

      <button type="button" class="invite-action" aria-haspopup="dialog" @click="openSheet('invite', $event)">
        <img :src="inviteArt" alt="" />
        <span><strong>Пригласить друга</strong><small>Получайте кэшбэк за друзей</small></span>
        <svg aria-hidden="true" class="invite-arrow" fill="none" viewBox="0 0 12 12">
          <path d="m4 2.5 3.5 3.5L4 9.5" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" />
        </svg>
      </button>
    </section>

    <section class="cashback-card" aria-label="Кэшбэк">
      <div class="cashback-layout">
        <img class="cashback-art" :src="cashbackArt" alt="" />
        <div class="cashback-intro">
          <span class="cashback-heading">Кэшбэк</span>
          <span class="cashback-explain">{{ cashbackExplanation }}</span>
        </div>
        <div class="cashback-balance cashback-money">
          <span>Баланс</span>
          <strong>
            {{ cashbackBalanceValue }}<small v-if="cashback"> BYN</small>
          </strong>
        </div>
      </div>
      <div class="cashback-next cashback-money">
        <span>{{ cashbackNextLabel }}</span>
        <strong v-if="cashback && nextLevelRemainingByn !== null">
          {{ nextLevelRemainingByn }} <small>BYN</small>
        </strong>
        <strong v-else>{{ cashback ? cashbackLevelBadge : "—" }}</strong>
      </div>
      <div
        class="cashback-track"
        aria-hidden="true"
        :style="cashback ? { '--cashback-progress': cashbackProgress + '%' } : undefined"
      >
        <span v-if="cashback" class="cashback-track-fill" :style="{ width: cashbackProgress + '%' }"></span>
      </div>
      <p v-if="cashback?.frozen" class="cashback-frozen">Кэшбэк заморожен менеджером — начисление и списание приостановлены.</p>
    </section>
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
            <section class="referral-reward">
              <img :src="inviteArt" alt="" />
              <h3 id="profile-friends-title">Приглашённые друзья</h3>
              <p>Данные о приглашениях пока недоступны.</p>
            </section>
          </div>

          <div v-else class="invite-content">
            <div class="invite-card">
              <p class="invite-desc">Поделитесь персональной ссылкой с другом.</p>
              <strong class="invite-label">Ваша ссылка</strong>
              <button type="button" class="invite-copyrow" aria-label="Скопировать ссылку" disabled>
                <span class="invite-link">Ссылка пока недоступна</span>
                <span class="invite-copy">
                  <svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24">
                    <rect height="12" rx="3" width="12" x="8" y="8" />
                    <path d="M16 8V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h1" />
                  </svg>
                </span>
              </button>
              <button type="button" class="invite-share" disabled>
                <svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24">
                  <path d="M12 16V3m-5 5 5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
                </svg>
                Поделиться ссылкой
              </button>
            </div>
          </div>
        </section>
      </div>
    </Transition>

  </Teleport>
</template>

<style scoped src="./profileOverview.css"></style>

<template>
  <div class="order-history-page">
    <main class="order-history-container" aria-label="История заказов">
      <div class="archive-note page-enter">
        <span class="archive-icon" aria-hidden="true">
          <svg fill="none" viewBox="0 0 24 24">
            <rect height="5" rx="1.7" stroke="currentColor" stroke-width="1.65" width="18" x="3" y="4" />
            <path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4" stroke="currentColor" stroke-linecap="round" stroke-width="1.65" />
          </svg>
        </span>
        <div>
          <b>История заказов</b>
          <span>Сохраняются только последние 10 заказов</span>
        </div>
      </div>

      <p v-if="loading" class="order-state" role="status">Загружаем историю…</p>
      <div v-else-if="errorMessage" class="order-state">
        <p role="alert">{{ errorMessage }}</p>
        <button type="button" class="order-retry" @click="loadHistory">Повторить</button>
      </div>
      <p v-else-if="!orders.length" class="order-state">Здесь появятся завершённые заказы.</p>

      <details
        v-for="(order, idx) in orders"
        :key="order.id"
        class="order rise press"
        :style="{ '--i': Math.min(idx, 10) }"
        @toggle="onToggle($event, order)"
      >
        <summary @click="toggleOrder($event)">
          <span class="top">
            <span class="id">{{ formatOrderHistoryTitle(order.order_number) }}</span>
            <span class="state" :class="{ cancelled: order.status === 'cancelled' }">
              {{ formatOrderStatus(order.status, order.delivery_type) }}
            </span>
            <svg aria-hidden="true" class="arrow" fill="none" viewBox="0 0 16 16">
              <path d="m4 6 4 4 4-4" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" />
            </svg>
          </span>
          <span class="bottom">
            <span class="order-date">
              <span class="meta-label">Дата оформления</span>
              <time :datetime="order.created.iso">{{ order.created.label }}</time>
            </span>
            <span class="order-total">
              <span class="meta-label">Итоговая сумма</span>
              <span class="price">{{ priceFormat.format(order.final_amount) }} <small>BYN</small></span>
            </span>
          </span>
        </summary>

        <div v-if="order.detail?.status === 'ready'" class="content">
          <section aria-label="Состав заказа" class="items">
            <h2 class="section-title">Состав заказа</h2>
            <div v-for="item in order.detail.items" :key="item.id" class="item">
              <img v-if="item.image" :src="item.image" alt="" class="thumb" loading="lazy" decoding="async" />
              <span v-else class="thumb" aria-hidden="true" />
              <div class="item-name">
                <b>{{ item.title }}</b>
                <span v-if="item.variant_name">{{ item.variant_name }}</span>
              </div>
              <div class="item-price">
                <span class="price">{{ priceFormat.format(item.total_price) }} <small>BYN</small></span>
                <span class="qty">{{ item.quantity }} шт.</span>
              </div>
            </div>
          </section>

          <section v-if="order.detail.events.length" aria-label="История заказа" class="history">
            <h2 class="section-title">История заказа</h2>
            <div v-for="event in order.detail.events" :key="event.key" class="event">
              <span>{{ event.label }}</span>
              <time :datetime="event.iso">{{ event.time }}</time>
            </div>
          </section>

          <section
            v-if="order.detail.showExtra"
            aria-label="Дополнительная информация"
            class="order-extra"
          >
            <h2 class="section-title">Дополнительная информация</h2>
            <div class="event">
              <span>Использовано кэшбэка</span><span class="extra-amount">—</span>
            </div>
            <div class="event">
              <span>Начислено кэшбэка</span><span class="extra-amount">—</span>
            </div>
            <div v-if="order.detail.deliveryMethod" class="event">
              <span>Способ получения</span><span class="extra-amount">{{ order.detail.deliveryMethod }}</span>
            </div>
          </section>
        </div>
        <div v-else class="content order-state">
          <template v-if="order.detail?.status === 'error'">
            <p role="alert">{{ order.detail.message }}</p>
            <button type="button" class="order-retry" @click="loadDetail(order)">Повторить</button>
          </template>
          <p v-else role="status">Загружаем заказ…</p>
        </div>
      </details>
    </main>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { useRouter } from "vue-router";
import {
  buildFulfillmentTimelineLines,
  formatOrderHistoryTitle,
  formatOrderStatus,
  ORDER_TIME_ZONE,
  parseOrderDateTime,
  useCustomerOrders,
  type OrderDetailItem,
  type OrderHistoryItem,
} from "@/composables/useCustomerOrders";

const HISTORY_LIMIT = 10;
const historyStatuses = new Set(["completed", "delivered", "cancelled"]);
const priceFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat("ru-RU", {
  timeZone: ORDER_TIME_ZONE,
  day: "numeric",
  month: "long",
});
const timeFormat = new Intl.DateTimeFormat("ru-RU", {
  timeZone: ORDER_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
});
const deliveryMethods: ReadonlyMap<string, string> = new Map([
  ["pickup", "Самовывоз"],
  ["delivery", "Доставка"],
]);

type HistoricalOrder = OrderHistoryItem & {
  created: { iso?: string; label: string };
  detail?: OrderDetails;
};
type OrderDetails =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      items: OrderDetailItem[];
      events: { key: string; label: string; iso: string; time: string }[];
      showExtra: boolean;
      deliveryMethod?: string;
    };

const router = useRouter();
const { fetchOrderHistory, fetchOrderDetail } = useCustomerOrders();
const orders = ref<HistoricalOrder[]>([]);
const loading = ref(true);
const errorMessage = ref("");
const backButton = window.Telegram?.WebApp?.initData
  ? window.Telegram.WebApp.BackButton
  : undefined;

async function loadHistory() {
  loading.value = true;
  errorMessage.value = "";
  try {
    const { items } = await fetchOrderHistory({ limit: HISTORY_LIMIT });
    orders.value = items
      .filter((order) => historyStatuses.has(order.status))
      .slice(0, HISTORY_LIMIT)
      .map((order) => {
        const date = parseOrderDateTime(order.created_at);
        const created = Number.isNaN(date.getTime())
          ? { label: "—" }
          : { iso: date.toISOString(), label: dateFormat.format(date) };
        return { ...order, created };
      });
  } catch (error: unknown) {
    errorMessage.value = error instanceof Error ? error.message : "Не удалось загрузить историю";
  } finally {
    loading.value = false;
  }
}

const orderAnimations = new WeakMap<HTMLDetailsElement, () => void>();

function animateDetailsFlip(
  details: HTMLDetailsElement,
  startHeight: number,
  endHeight: number,
  onDone: () => void,
) {
  const deltaY = Math.round(endHeight - startHeight);
  if (
    Math.abs(deltaY) < 2 ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    !details.animate
  ) {
    onDone();
    return;
  }

  const opening = deltaY > 0;
  const absDelta = Math.abs(deltaY);
  const duration = opening ? 260 : 210;
  const easing = "cubic-bezier(0.22, 1, 0.36, 1)";
  const animations: Animation[] = [];

  details.style.willChange = "clip-path";
  animations.push(
    details.animate(
      opening
        ? [{ clipPath: `inset(0 0 ${absDelta}px 0)` }, { clipPath: "inset(0 0 0px 0)" }]
        : [{ clipPath: "inset(0 0 0px 0)" }, { clipPath: `inset(0 0 ${absDelta}px 0)` }],
      { duration, easing, fill: "forwards" },
    ),
  );

  const maxY = window.innerHeight + absDelta + 240;
  const siblings: HTMLElement[] = [];
  let sib = details.nextElementSibling;
  while (sib) {
    if (sib instanceof HTMLElement) {
      if (sib.getBoundingClientRect().top <= maxY) {
        siblings.push(sib);
      } else {
        break;
      }
    }
    sib = sib.nextElementSibling;
  }

  const sibFrom = opening ? `translate3d(0, ${-absDelta}px, 0)` : "translate3d(0, 0, 0)";
  const sibTo = opening ? "translate3d(0, 0, 0)" : `translate3d(0, ${-absDelta}px, 0)`;
  for (const el of siblings) {
    el.style.willChange = "transform";
    animations.push(
      el.animate([{ transform: sibFrom }, { transform: sibTo }], {
        duration,
        easing,
        fill: "forwards",
      }),
    );
  }

  let finished = false;
  const cleanup = () => {
    for (const anim of animations) {
      try {
        anim.cancel();
      } catch {
        /* noop */
      }
    }
    details.style.willChange = "";
    for (const el of siblings) el.style.willChange = "";
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    orderAnimations.delete(details);
    cleanup();
    onDone();
  };

  orderAnimations.set(details, () => {
    finished = true;
    cleanup();
  });

  void animations[0].finished.then(finish, finish);
}

function toggleOrder(event: MouseEvent) {
  const summary = event.currentTarget as HTMLElement;
  const details = summary.parentElement as HTMLDetailsElement;
  event.preventDefault();
  const stopRunning = orderAnimations.get(details);
  const startHeight = details.offsetHeight;
  const opening = !details.open || details.dataset.closing === "true";
  stopRunning?.();
  orderAnimations.delete(details);
  details.dataset.closing = opening ? "false" : "true";
  details.open = true;
  const endHeight = opening ? details.scrollHeight : summary.offsetHeight;
  animateDetailsFlip(details, startHeight, endHeight, () => {
    details.open = opening;
    delete details.dataset.closing;
  });
}

function onToggle(event: Event, order: HistoricalOrder) {
  if ((event.currentTarget as HTMLDetailsElement).open && !order.detail) {
    void loadDetail(order);
  }
}

async function loadDetail(order: HistoricalOrder) {
  if (order.detail?.status === "loading" || order.detail?.status === "ready") return;
  order.detail = { status: "loading" };
  try {
    const data = await fetchOrderDetail(order.id);
    if (!historyStatuses.has(data.status)) {
      orders.value = orders.value.filter((entry) => entry.id !== order.id);
      return;
    }

    order.status = data.status;
    order.delivery_type = data.delivery_type;
    order.final_amount = data.final_amount;
    const events = buildFulfillmentTimelineLines(
      data.fulfillment_milestones,
      data.status,
      data.delivery_type,
    ).flatMap(({ key, label, at }) => {
      const date = parseOrderDateTime(at);
      if (Number.isNaN(date.getTime())) return [];
      return [{ key, label, iso: date.toISOString(), time: timeFormat.format(date) }];
    });

    order.detail = {
      status: "ready",
      items: data.items,
      events,
      showExtra: data.status !== "cancelled",
      deliveryMethod: deliveryMethods.get(data.delivery_type),
    };
  } catch (error: unknown) {
    order.detail = {
      status: "error",
      message: error instanceof Error ? error.message : "Не удалось загрузить заказ",
    };
  }
}

function goBack() {
  if (window.history.state?.back === "/profile") {
    router.back();
  } else {
    void router.replace({ name: "profile" });
  }
}

onMounted(() => {
  backButton?.onClick(goBack);
  backButton?.show();
  void loadHistory();
});

onUnmounted(() => {
  backButton?.offClick(goBack);
  backButton?.hide();
});
</script>

<style scoped>
@font-face {
  font-family: "Montserrat Orders";
  src: url("/fonts/montserrat.woff") format("woff");
  font-style: normal;
  font-weight: 100 900;
  font-display: swap;
}

:global(body:has(.order-history-page) .vape-smoke-container) {
  display: none;
}

.order-history-page {
  --bg: #f4f5fa;
  --text: #25272c;
  --line: #edf0f4;
  --gutter: 15px;
  min-height: calc(100dvh - var(--app-safe-top, 0px));
  background: var(--bg);
  color: var(--text);
  color-scheme: light;
  font-family: "Montserrat Orders", Montserrat, Arial, sans-serif;
  line-height: normal;
  -webkit-font-smoothing: auto;
  -moz-osx-font-smoothing: auto;
  -webkit-text-size-adjust: 100%;
}

.order-history-container {
  --safe-top: calc(max(env(safe-area-inset-top, 0px), var(--tg-safe-area-inset-top, 0px)) + var(--tg-content-safe-area-inset-top, 0px));
  --safe-right: calc(max(env(safe-area-inset-right, 0px), var(--tg-safe-area-inset-right, 0px)) + var(--tg-content-safe-area-inset-right, 0px));
  --safe-bottom: calc(max(env(safe-area-inset-bottom, 0px), var(--tg-safe-area-inset-bottom, 0px)) + var(--tg-content-safe-area-inset-bottom, 0px));
  --safe-left: calc(max(env(safe-area-inset-left, 0px), var(--tg-safe-area-inset-left, 0px)) + var(--tg-content-safe-area-inset-left, 0px));
  max-width: 430px;
  margin: auto;
  padding: 12px calc(var(--gutter) + var(--safe-right))
    calc(24px + var(--safe-bottom)) calc(var(--gutter) + var(--safe-left));
}

.archive-note {
  display: flex;
  align-items: center;
  gap: 9px;
  background: #fff;
  border-radius: 13px;
  padding: 8px 10px;
  margin-bottom: 9px;
}

.archive-icon {
  width: 29px;
  height: 29px;
  display: grid;
  place-items: center;
  background: var(--bg);
  border-radius: 9px;
  color: #2687dd;
  flex: none;
}

.archive-icon svg {
  width: 19px;
  height: 19px;
}

.archive-note div {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.archive-note b {
  font-size: 11px;
  font-weight: 700;
  line-height: 1.25;
}

.archive-note div span {
  font-size: 10px;
  font-weight: 500;
  line-height: 1.35;
  color: #808794;
}

.order {
  background: #fff;
  border-radius: 21px;
  margin-bottom: 9px;
  overflow: hidden;
}

.order summary {
  cursor: pointer;
  list-style: none;
  padding: 13px var(--gutter) 12px;
  -webkit-tap-highlight-color: transparent;
}

.order summary::-webkit-details-marker {
  display: none;
}

.order summary:focus-visible,
.order-retry:focus-visible {
  outline: 2px solid #9399a4;
  outline-offset: -3px;
  border-radius: 21px;
}

.top,
.bottom,
.item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 9px;
}

.top {
  justify-content: flex-start;
  gap: 8px;
  margin-bottom: 10px;
}

.id {
  font-size: 13px;
  font-weight: 750;
  letter-spacing: -.2px;
  line-height: 1.25;
}

.state {
  font-size: 9px;
  font-weight: 650;
  color: #fff;
  line-height: 1.2;
  background: linear-gradient(135deg, #24bd70 0%, #07974e 55%, #08763b 100%);
  padding: 4px 7px;
  border-radius: 6px;
  white-space: nowrap;
}

.state.cancelled {
  background: linear-gradient(135deg, #ff4545, #d71919 55%, #9b0000);
}

.arrow {
  width: 13px;
  height: 13px;
  flex: none;
  color: #9399a4;
  transition: transform .25s ease;
  display: block;
  margin-left: auto;
}

.order[open] .arrow {
  transform: rotate(180deg);
}

.bottom {
  align-items: flex-end;
}

.order-date,
.order-total {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.order-total {
  text-align: right;
  align-items: flex-end;
  flex: none;
}

.meta-label {
  font-size: 10px;
  line-height: 1.3;
  font-weight: 500;
  color: #9399a4;
  white-space: nowrap;
}

.order-date time {
  font-size: 12px;
  line-height: 1.3;
  font-weight: 600;
}

.price {
  font-size: 16px;
  font-weight: 750;
  letter-spacing: -.35px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.price small {
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0;
}

.order-total .price {
  line-height: 1.1;
}

.content {
  margin: 0 var(--gutter);
  padding: 0 0 13px;
  border-top: 1px solid var(--line);
}

.order[open] .content {
  animation: reveal .24s ease both;
}

@keyframes reveal {
  from {
    opacity: 0;
    transform: translateY(-3px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

.section-title {
  font-size: 13px;
  font-weight: 750;
  letter-spacing: -.2px;
  color: var(--text);
  line-height: 1.25;
  margin: 0 0 6px;
}

.item {
  justify-content: flex-start;
  min-height: 38px;
}

.thumb {
  width: 38px;
  height: 38px;
  object-fit: contain;
  border-radius: 9px;
  flex: none;
  display: block;
  background: #fff;
}

.item-name {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 3px;
  overflow-wrap: anywhere;
}

.item-name b {
  font-size: 12px;
  font-weight: 700;
}

.item-name span {
  font-size: 10px;
  color: #808794;
  font-weight: 500;
}

.item-price {
  text-align: right;
  display: grid;
  gap: 3px;
}

.item-price .price {
  font-size: 13px;
}

.item-price .price small {
  font-size: 9px;
}

.qty {
  font-size: 9px;
  font-weight: 550;
  color: #9399a4;
}

.items {
  padding-top: 10px;
}

.history,
.order-extra {
  padding-top: 11px;
}

.event {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  min-height: 23px;
  font-size: 11px;
  font-weight: 550;
  color: #737b88;
}

.event time {
  font-size: 10px;
  color: #858c97;
  font-weight: 500;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.extra-amount {
  font-size: 11px;
  font-weight: 600;
  color: var(--text);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.order-state {
  padding: 13px 0;
  text-align: center;
  font-size: 12px;
  color: #737b88;
}

.order-retry {
  margin-top: 6px;
  min-height: 44px;
  padding: 0 13px;
  cursor: pointer;
  color: var(--text);
  font-weight: 650;
}

@media (prefers-reduced-motion: reduce) {
  .order[open] .content {
    animation: none;
  }

  .order::details-content {
    transition: none;
  }

  .arrow {
    transition: none;
  }
}

@media (max-width: 355px) {
  .order-history-page {
    --gutter: 12px;
  }
}
</style>

<template>
  <div class="order-page">
    <div class="order-atmosphere" aria-hidden="true">
      <i v-for="(style, index) in embers" :key="index" :style="style"></i>
    </div>
    <main class="order-content" :inert="compositionOpen || cancelOpen">
      <section v-if="cancelled" class="ao-cancelled" aria-labelledby="cancelled-title">
        <h1 id="cancelled-title" ref="cancelledTitle" tabindex="-1">Заказ отменён</h1>
        <form v-if="!feedbackDone" class="ao-reason-form" @submit.prevent="submitFeedback">
          <fieldset>
            <legend>Почему отменили заказ?</legend>
            <label v-for="reason in cancelReasons" :key="reason.value" class="ao-reason">
              <input v-model="feedbackReason" type="radio" name="cancel-reason" :value="reason.value" />
              <span class="ao-reason-dot" aria-hidden="true"></span>
              {{ reason.label }}
            </label>
          </fieldset>
          <div class="ao-reason-other" :inert="feedbackReason !== 'other'">
            <textarea v-model="feedbackText" maxlength="300" :aria-label="feedbackPlaceholder"
              :placeholder="feedbackPlaceholder"></textarea>
          </div>
          <button type="submit" class="ao-reason-send" :disabled="!canSendFeedback">Отправить</button>
          <small class="feedback-note">Демо-опрос. Ответ никуда не отправляется.</small>
        </form>
        <div v-else class="ao-reason-thanks" role="status">
          <span class="ao-reason-check" aria-hidden="true">✓</span> Спасибо за обратную связь!
        </div>
        <button class="btn secondary assortment-button" type="button" @click="router.push('/')">В ассортимент</button>
      </section>
      <section v-else-if="!order" class="state-card">
        <p v-if="isLoading" role="status">Загружаем ваш заказ…</p>
        <template v-else-if="loadError">
          <p role="alert">{{ loadError }}</p>
          <button class="btn secondary" type="button" @click="loadOrder()">Попробовать снова</button>
        </template>
        <template v-else>
          <h1>Активного заказа нет</h1>
          <p>Когда оформите новый заказ, он появится здесь.</p>
          <button class="btn primary" type="button" @click="router.push('/')">В ассортимент</button>
        </template>
      </section>
      <template v-else>
        <section class="hero" aria-label="Статус заказа" aria-live="polite">
          <div v-if="!isReady" class="assembling-slot ao-assembling">
            <div class="ao-pack-motion" aria-hidden="true">
              <svg fill="none" viewBox="0 0 50 50" xmlns="http://www.w3.org/2000/svg">
                  <defs>
                  <linearGradient id="active-order-sheet-white" x1="0" x2="1" y1="0" y2="1">
                  <stop stop-color="#fff">
                  </stop>
                  <stop offset="1" stop-color="#dce6f6">
                  </stop>
                  </linearGradient>
                  </defs>
                  <ellipse class="rx-shadow" cx="25" cy="43" rx="12" ry="2">
                  </ellipse>
                  <g class="rx-list">
                  <rect fill="#fff" fill-opacity=".32" height="34" rx="5" transform="rotate(7 26 25)" width="28" x="12" y="8">
                  </rect>
                  <rect fill="url(#active-order-sheet-white)" height="35" rx="5" width="28" x="10" y="6">
                  </rect>
                  <rect fill="#fff" height="6" rx="2.5" stroke="#e9eef8" stroke-width=".6" width="12" x="18" y="4">
                  </rect>
                  <g fill="#17304b">
                  <g class="rx-row">
                  <rect height="2.6" rx="1.3" width="11" x="21" y="15">
                  </rect>
                  <rect height="1.3" opacity=".4" rx=".65" width="7" x="21" y="19">
                  </rect>
                  </g>
                  <g class="rx-row rx-row2">
                  <rect height="2.6" rx="1.3" width="11" x="21" y="24">
                  </rect>
                  <rect height="1.3" opacity=".4" rx=".65" width="8" x="21" y="28">
                  </rect>
                  </g>
                  <g class="rx-row rx-row3">
                  <rect height="2.6" rx="1.3" width="11" x="21" y="33">
                  </rect>
                  </g>
                  </g>
                  <g fill="none" stroke="#7891ac" stroke-opacity=".35" stroke-width=".9">
                  <rect height="5" rx="1.4" width="5" x="14" y="14">
                  </rect>
                  <rect height="5" rx="1.4" width="5" x="14" y="23">
                  </rect>
                  <rect height="5" rx="1.4" width="5" x="14" y="32">
                  </rect>
                  </g>
                  <g fill="none" stroke="#23425f" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5">
                  <path class="rx-tick" d="m14.8 16.4 1.4 1.4 2.4-2.7">
                  </path>
                  <path class="rx-tick rx-tick2" d="m14.8 25.4 1.4 1.4 2.4-2.7">
                  </path>
                  <path class="rx-tick rx-tick3" d="m14.8 34.4 1.4 1.4 2.4-2.7">
                  </path>
                  </g>
                  </g>
                  </svg>
            </div>
            <div class="ao-pack-copy">
              <h1>Собираем заказ</h1>
              <p class="ao-pack-eta">Обычно занимает 2–3 минуты</p>
              <div class="ao-pack-meter" aria-hidden="true"><i></i></div>
            </div>
          </div>
          <div v-else class="ready-slot ao-ready">
            <div class="ao-ready-heading">
              <span class="ao-check" aria-hidden="true">
                <svg fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"
                  stroke-width="2.5" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6" /></svg>
              </span>
              <div>
                <h1>Заказ собран</h1>
                <p v-if="order.pickup_cell_number != null" class="pickup-number">
                  Заказ №{{ order.pickup_cell_number }}
                </p>
                <p v-if="order.delivery_type === 'delivery'">Дождитесь сообщения в Telegram для дальнейших действий.</p>
                <p v-else>Можно забирать!</p>
              </div>
            </div>
            <!-- TODO: render a scannable code only when one is provided by the pickup API. -->
            <div v-if="order.delivery_type === 'pickup'" class="pickup ao-code">
              <svg class="barcode" viewBox="8 0 143 49" preserveAspectRatio="none" aria-hidden="true">
                  <rect height="49" width="1" x="29" y="0">
                  </rect>
                  <rect height="49" width="2" x="31" y="0">
                  </rect>
                  <rect height="49" width="1" x="36" y="0">
                  </rect>
                  <rect height="49" width="1" x="40" y="0">
                  </rect>
                  <rect height="49" width="2" x="44" y="0">
                  </rect>
                  <rect height="49" width="1" x="47" y="0">
                  </rect>
                  <rect height="49" width="1" x="51" y="0">
                  </rect>
                  <rect height="49" width="3" x="53" y="0">
                  </rect>
                  <rect height="49" width="2" x="57" y="0">
                  </rect>
                  <rect height="49" width="1" x="62" y="0">
                  </rect>
                  <rect height="49" width="3" x="66" y="0">
                  </rect>
                  <rect height="49" width="2" x="70" y="0">
                  </rect>
                  <rect height="49" width="1" x="73" y="0">
                  </rect>
                  <rect height="49" width="2" x="76" y="0">
                  </rect>
                  <rect height="49" width="3" x="79" y="0">
                  </rect>
                  <rect height="49" width="1" x="84" y="0">
                  </rect>
                  <rect height="49" width="3" x="86" y="0">
                  </rect>
                  <rect height="49" width="4" x="90" y="0">
                  </rect>
                  <rect height="49" width="2" x="95" y="0">
                  </rect>
                  <rect height="49" width="2" x="98" y="0">
                  </rect>
                  <rect height="49" width="2" x="102" y="0">
                  </rect>
                  <rect height="49" width="1" x="106" y="0">
                  </rect>
                  <rect height="49" width="1" x="110" y="0">
                  </rect>
                  <rect height="49" width="2" x="113" y="0">
                  </rect>
                  <rect height="49" width="2" x="117" y="0">
                  </rect>
                  <rect height="49" width="2" x="120" y="0">
                  </rect>
                  <rect height="49" width="2" x="124" y="0">
                  </rect>
                  <rect height="49" width="2" x="128" y="0">
                  </rect>
                  <rect height="49" width="3" x="133" y="0">
                  </rect>
                  <rect height="49" width="1" x="137" y="0">
                  </rect>
                  <rect height="49" width="2" x="139" y="0">
                  </rect>
                  </svg>
              <small>Код для получения</small>
              <small>Штрихкод пока недоступен</small>
            </div>
          </div>
        </section>

        <section v-if="loadError" class="state-card">
          <p role="alert">{{ loadError }}</p>
          <button class="btn secondary" type="button" :disabled="isLoading" @click="loadOrder()">
            {{ isLoading ? "Обновляем…" : "Обновить заказ" }}
          </button>
        </section>

        <section class="ao-body">
          <button class="composition-toggle" type="button" :aria-expanded="compositionOpen"
            :aria-controls="compositionOpen ? 'active-order-items' : undefined" @click="openComposition">
            <span class="section-title">Состав заказа <small>{{ orderQuantity }} {{ pluralProducts(orderQuantity) }}</small></span>
            <span class="ao-thumbs" aria-hidden="true">
              <span v-for="item in previewItems" :key="item.id" class="mini-thumb">
                <img v-if="item.image" :src="item.image" alt="" decoding="async" />
                <small v-if="item.quantity > 1" class="quantity-badge">×{{ item.quantity }}</small>
              </span>
              <span v-if="order.items.length > 5" class="more-thumbs">+{{ order.items.length - 4 }}</span>
              <span v-if="!hintSeen && previewItems.length" class="tap-hint">
                <i class="tap-wave"></i><i class="tap-contact"></i><i class="tap-pointer"></i>
              </span>
            </span>
          </button>
          <div class="total"><span>Итого</span><strong>{{ formatPrice(order.final_amount) }} BYN</strong></div>
        </section>

        <div class="actions">
          <p v-if="errorMessage && !cancelOpen" class="order-error" role="alert">{{ errorMessage }}</p>
          <button class="btn primary" type="button"
            :disabled="isEditingOrder || isCancellingOrder || !order.can_edit" @click="handleEditOrder">
            <span>{{ isEditingOrder ? "Открываем корзину…" : "Изменить заказ" }}</span>
            <svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"
              stroke-width="1.8" viewBox="0 0 24 24"><path d="m14 5 5 5M5 19l4-1L20 7l-4-4L5 14z" /></svg>
          </button>
          <button class="btn secondary" type="button"
            :disabled="isEditingOrder || isCancellingOrder || !order.can_cancel" @click="cancelOpen = true">Отменить заказ</button>
        </div>
      </template>
    </main>

    <CustomerModalShell :open="compositionOpen" bottom title="Состав заказа"
      max-width="420px" @close="compositionOpen = false">
      <div id="active-order-items" class="order-items">
        <article v-for="item in order?.items" :key="item.id" class="item">
          <span class="thumb">
            <img v-if="item.image" :src="item.image" alt="" loading="lazy" decoding="async" />
          </span>
          <div class="item-name">
            <small v-if="item.group_name">{{ item.group_name }}</small>
            <b>{{ item.base_product_title || item.product_title }}</b>
            <small v-if="item.variant_name">{{ item.variant_name }}</small>
          </div>
          <div class="item-price">
            <b>{{ formatPrice(item.total_price) }} BYN</b>
            <small>{{ item.quantity }} шт.</small>
          </div>
        </article>
      </div>
      <template #footer>
        <div v-if="order" class="total sheet-total"><span>Итого</span><strong>{{ formatPrice(order.final_amount) }} BYN</strong></div>
        <button class="btn primary sheet-action" type="button" @click="compositionOpen = false">Понятно</button>
      </template>
    </CustomerModalShell>

    <CustomerModalShell :open="cancelOpen" bottom title="Отменить заказ?"
      max-width="420px" :close-disabled="isCancellingOrder" @close="closeCancel">
      <p class="sheet-copy">После отмены этот заказ нельзя будет восстановить.</p>
      <p v-if="errorMessage" class="order-error" role="alert">{{ errorMessage }}</p>
      <template #footer>
        <div class="sheet-actions">
          <button class="btn primary sheet-action" type="button" :disabled="isCancellingOrder" @click="closeCancel">Сохранить заказ</button>
          <button class="btn secondary sheet-action sheet-danger" type="button"
            :disabled="isCancellingOrder || !order?.can_cancel" @click="handleCancelOrder">
            {{ isCancellingOrder ? "Отменяем…" : "Да, отменить заказ" }}
          </button>
        </div>
      </template>
    </CustomerModalShell>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import CustomerModalShell from "@/components/CustomerModalShell.vue";
import { useRouter } from "vue-router";
import { useCartStore } from "@/stores/cart";
import { useWholesaleStore } from "@/stores/wholesale";
import {
  fetchMyActiveOrder,
  getTelegramIdentity,
  type CustomerActiveOrder,
} from "@/utils/customerOrders";
import { withTelegramAuthHeaders } from "@/utils/telegramAuth";

const router = useRouter();
const cartStore = useCartStore();
const wholesaleStore = useWholesaleStore();

const order = ref<CustomerActiveOrder | null>(null);
const isLoading = ref(true);
const loadError = ref("");
const compositionOpen = ref(false);
const cancelOpen = ref(false);
const cancelled = ref(false);
const cancelledTitle = ref<HTMLElement | null>(null);
const hintSeen = ref(false);
const embers = Array.from({ length: 28 }, (_, index) => ({
  "--x": `${(index * 47 + 7) % 100}%`,
  "--y": `${(index * 39 + 11) % 100}%`,
  "--size": `${2 + index % 4}px`,
  "--delay": `${-(index % 8)}s`,
  "--duration": `${6 + index % 6}s`,
  "--color": ["#1164d9", "#67b3f7", "#ad861d", "#8ba6e8"][index % 4],
}));
const cancelReasons = [
  { value: "cheaper", label: "Нашёл в другом месте дешевле" },
  { value: "today", label: "Не могу забрать сегодня" },
  { value: "other", label: "Другая причина" },
] as const;
type CancelReason = (typeof cancelReasons)[number]["value"];
const feedbackReason = ref<CancelReason | null>(null);
const feedbackText = ref("");
const feedbackDone = ref(false);
const feedbackPlaceholder = "Поделись причиной, станем лучше благодаря твоей обратной связи";
const canSendFeedback = computed(() =>
  Boolean(feedbackReason.value && (feedbackReason.value !== "other" || feedbackText.value.trim())),
);
const isCancellingOrder = ref(false);
const isEditingOrder = ref(false);
const errorMessage = ref("");

let pollTimer: number | undefined;
let loadSequence = 0;
let isFetching = false;

const isReady = computed(() => order.value?.status === "in_progress");
const orderQuantity = computed(() => order.value?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0);
const previewItems = computed(() => {
  const items = order.value?.items ?? [];
  return items.length > 5 ? items.slice(0, 4) : items;
});

function openComposition() {
  compositionOpen.value = true;
  hintSeen.value = true;
}

function closeCancel() {
  if (isCancellingOrder.value) return;
  cancelOpen.value = false;
  errorMessage.value = "";
}

function submitFeedback() {
  if (!canSendFeedback.value) return;
  // TODO: connect the survey to a feedback API once one exists.
  feedbackText.value = "";
  feedbackDone.value = true;
}

async function loadOrder(options: { silent?: boolean } = {}) {
  if (cancelled.value || isFetching || isCancellingOrder.value || isEditingOrder.value) return;
  isFetching = true;
  const sequence = ++loadSequence;
  if (!options.silent) {
    isLoading.value = true;
  }

  try {
    const nextOrder = await fetchMyActiveOrder(getTelegramIdentity());
    if (sequence !== loadSequence) return;
    if (order.value?.id !== nextOrder?.id) {
      compositionOpen.value = false;
      cancelOpen.value = false;
      hintSeen.value = false;
    }
    order.value = nextOrder;
    loadError.value = "";
  } catch (error: unknown) {
    if (sequence !== loadSequence) return;
    console.error("[MyOrder] Failed to load order", error);
    loadError.value = error instanceof Error ? error.message : "Не удалось загрузить заказ";
  } finally {
    isFetching = false;
    if (sequence === loadSequence) isLoading.value = false;
  }
}

async function handleEditOrder() {
  if (!order.value?.can_edit || isEditingOrder.value || isCancellingOrder.value) return;

  if (
    cartStore.items.length > 0 &&
    !cartStore.editingOrderId &&
    !window.confirm("Текущая корзина будет заменена товарами из заказа. Продолжить?")
  ) {
    return;
  }

  isEditingOrder.value = true;
  try {
    if (order.value.is_wholesale) {
      wholesaleStore.applyOrderWholesaleContext({
        code: order.value.wholesale_code,
        secret: order.value.wholesale_secret,
        label: order.value.wholesale_tier_label,
        minOrderAmount: order.value.wholesale_min_amount,
        minQuantity: order.value.wholesale_min_quantity,
      });
    } else if (wholesaleStore.isWholesale) {
      wholesaleStore.clearContext();
    }

    cartStore.replaceItemsFromOrder(order.value.items);
    cartStore.startOrderEdit(order.value.id, {
      promoCode: order.value.promo_code_text,
    });
    await router.push("/");
  } finally {
    isEditingOrder.value = false;
  }
}

async function handleCancelOrder() {
  if (!order.value?.can_cancel || isCancellingOrder.value || isEditingOrder.value) return;
  if (!cancelOpen.value) return;

  isCancellingOrder.value = true;
  ++loadSequence; // A pre-cancellation poll cannot restore a cancelled order.
  errorMessage.value = "";

  const orderId = order.value.id;
  try {
    const identity = getTelegramIdentity();
    const response = await fetch(`/api/orders/${orderId}/cancel-by-customer`, {
      method: "POST",
      headers: withTelegramAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        telegram_id: identity.telegramId || undefined,
        telegram_username: identity.telegramUsername || undefined,
      }),
    });

    const result = await response.json().catch(() => null);
    if (!response.ok || result?.success !== true || result.order_id !== orderId || result.status !== "cancelled") {
      throw new Error(result?.message || "Не удалось отменить заказ");
    }

    cartStore.clearOrderEdit();
    order.value = null;
    cancelOpen.value = false;
    cancelled.value = true;
    await nextTick();
    cancelledTitle.value?.focus();
  } catch (error: unknown) {
    console.error("[MyOrder] Failed to cancel order", error);
    errorMessage.value = (error instanceof Error && error.message) || "Не удалось отменить заказ";
  } finally {
    isCancellingOrder.value = false;
  }
}

const priceFormatter = new Intl.NumberFormat("ru-BY", { maximumFractionDigits: 2 });

function formatPrice(value: number) {
  return priceFormatter.format(value);
}

function pluralProducts(value: number) {
  const mod10 = value % 10;
  const mod100 = value % 100;
  if (mod10 === 1 && mod100 !== 11) return 'товар';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 'товара';
  return 'товаров';
}

function refreshOnWake() {
  if (document.hidden) return;
  void loadOrder({ silent: true });
}

onMounted(() => {
  void loadOrder();
  pollTimer = window.setInterval(() => {
    if (!document.hidden) void loadOrder({ silent: true });
  }, 12000);
  document.addEventListener("visibilitychange", refreshOnWake);
});

onUnmounted(() => {
  ++loadSequence;
  window.clearInterval(pollTimer);
  document.removeEventListener("visibilitychange", refreshOnWake);
});
</script>

<style scoped src="./my-order-rezonance.css"></style>

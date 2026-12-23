<template>
  <Teleport v-if="topmost" to="body">
    <div
      v-if="isOpen && !!order"
      class="issue-topmost-root"
      role="dialog"
      aria-modal="true"
      :aria-label="modalTitle"
      data-test="issue-modal-topmost"
      @keydown.esc.stop.prevent="handleClose"
    >
      <div class="issue-topmost-backdrop" aria-hidden="true" @click="handleClose" />
      <div class="issue-topmost-container" @click.self="handleClose">
        <div class="issue-topmost-panel">
          <div class="issue-topmost-header">
            <div>
              <h2 class="issue-topmost-title">{{ modalTitle }}</h2>
              <p v-if="modalDescription" class="issue-topmost-description">{{ modalDescription }}</p>
            </div>
            <button
              type="button"
              class="issue-topmost-close"
              :disabled="isIssuing"
              aria-label="Закрыть модальное окно"
              @click="handleClose"
            >
              <XMarkIcon class="h-5 w-5" />
            </button>
          </div>
          <form class="issue-payment" data-test="issue-payment-form" novalidate @submit.prevent>
            <div
              v-if="isCardPaymentBadgeVisible"
              class="issue-card-banner"
              data-test="issue-card-payment-badge"
              role="status"
            >
              <CreditCardIcon class="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Оплата картой</span>
            </div>
            <div v-if="orderItems.length" class="issue-payment-items" data-test="issue-payment-items">
              <ol class="issue-payment-items-list">
                <li v-for="(item, index) in visibleOrderItems" :key="item.id || index">
                  <span class="issue-payment-items-index">{{ index + 1 }}.</span>
                  <span class="issue-payment-items-name">
                    <strong v-if="item.group_name">{{ item.group_name }}</strong>{{ item.group_name ? " — " : "" }}{{ item.base_product_title || item.product_title }}{{ item.variant_name ? " · " + item.variant_name : "" }}
                  </span>
                  <span class="issue-payment-items-qty">×{{ item.quantity }}</span>
                </li>
              </ol>
              <button
                v-if="orderItems.length > ITEMS_PREVIEW_LIMIT"
                type="button"
                class="issue-payment-items-toggle"
                data-test="issue-payment-items-toggle"
                @click="itemsExpanded = !itemsExpanded"
              >
                {{ itemsExpanded ? "Свернуть" : `Показать все (${orderItems.length})` }}
              </button>
            </div>

            <fieldset v-if="paymentAmount > 0" class="issue-payment-method" :disabled="isIssuing">
              <legend>Тип оплаты</legend>
              <div class="issue-payment-method-buttons">
                <button
                  v-if="order?.delivery_type !== 'delivery'"
                  type="button"
                  data-test="issue-payment-cash"
                  :class="paymentMethod === 'cash' ? 'issue-payment-method-button issue-payment-method-button--active' : 'issue-payment-method-button'"
                  @click="setPaymentMethod('cash')"
                >
                  <BanknotesIcon class="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>Наличными</span>
                </button>
                <button
                  v-if="order?.delivery_type !== 'delivery'"
                  type="button"
                  data-test="issue-payment-card"
                  :class="paymentMethod === 'card' ? 'issue-payment-method-button issue-payment-method-button--active' : 'issue-payment-method-button'"
                  @click="setPaymentMethod('card')"
                >
                  <CreditCardIcon class="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>По карте</span>
                </button>
                <button
                  v-if="order?.delivery_type === 'delivery'"
                  type="button"
                  class="issue-payment-method-button issue-payment-method-button--active"
                  aria-pressed="true"
                >
                  Доставка
                </button>
              </div>
            </fieldset>

            <label v-if="paymentAmount > 0 && paymentMethod === 'bank_transfer'" class="issue-payment-cash">
              Счёт зачисления
              <select v-model="selectedAccountId" :disabled="isIssuing" required>
                <option value="" disabled>Выберите счёт</option>
                <option v-for="account in cashAccounts" :key="account.id" :value="account.id">
                  {{ account.name }} ({{ formatCurrency(account.balance) }})
                </option>
              </select>
            </label>

            <div
              v-if="paymentAmount > 0 && paymentMethod === 'cash'"
              class="issue-payment-cash"
              data-test="change-calculator"
            >
              <label for="issue-payment-received-topmost">Клиент дал, BYN</label>
              <input
                id="issue-payment-received-topmost"
                ref="cashReceivedInput"
                v-model.number="cashReceived"
                type="number"
                min="0"
                step="0.01"
                inputmode="decimal"
                placeholder="0"
                :disabled="isIssuing"
                @focus="($event.target as HTMLInputElement).select()"
              />
              <div v-if="cashReceived > 0" class="issue-payment-change">
                <p v-if="changeDue >= 0" class="issue-payment-change-due" data-test="change-due">
                  Сдача: {{ formatCurrency(changeDue) }}
                </p>
                <p v-else class="issue-payment-change-shortfall" role="alert" data-test="change-shortfall">
                  Не хватает {{ formatCurrency(-changeDue) }}
                </p>
                <p v-if="convenientChangeHint" class="issue-payment-change-hint" data-test="convenient-change-hint">
                  {{ convenientChangeHint }}
                </p>
              </div>
            </div>

            <div
              v-if="paymentAmount > 0 && paymentMethod === 'card' && order?.card_amount_minor"
              class="issue-payment-split"
            >
              <div><span>По карте</span><strong>{{ formatCurrency(order.card_amount_minor / 100) }}</strong></div>
              <div v-if="order.cash_due_minor">
                <span>Наличными</span>
                <strong>{{ formatCurrency(order.cash_due_minor / 100) }}</strong>
              </div>
            </div>

            <div class="issue-payment-total" aria-live="polite">
              <span>К оплате</span>
              <strong data-test="issue-payment-amount">{{ formatCurrency(paymentAmount) }}</strong>
            </div>
            <p v-if="paymentAmount === 0" class="issue-payment-change-hint">Доплата не требуется.</p>

            <div class="issue-payment-actions">
              <button type="button" class="issue-payment-cancel" :disabled="isIssuing" @click="handleClose">
                Отмена
              </button>
              <button
                type="button"
                class="issue-payment-submit"
                :disabled="isIssuing || !Number.isFinite(paymentAmount) || paymentAmount < 0"
                @click="submitIssuePayment"
              >
                <svg v-if="isIssuing" class="h-4 w-4 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                {{ isIssuing ? "Выдаём…" : "Подтвердить и выдать" }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  </Teleport>
  <AdminModal
    v-else
    :isOpen="isOpen && !!order"
    :title="modalTitle"
    :description="order ? modalDescription : undefined"
    size="lg"
    reference-design
    :showActions="false"
    :isLoading="isIssuing"
    :persistent="isIssuing"
    :initialFocus="cashReceivedInput"
    @close="handleClose"
    @cancel="handleClose"
  >
    <form class="issue-payment" data-test="issue-payment-form" novalidate @submit.prevent>
      <div
        v-if="isCardPaymentBadgeVisible"
        class="issue-card-banner"
        data-test="issue-card-payment-badge"
        role="status"
      >
        <CreditCardIcon class="h-5 w-5 shrink-0" aria-hidden="true" />
        <span>Оплата картой</span>
      </div>
      <div v-if="orderItems.length" class="issue-payment-items" data-test="issue-payment-items">
        <ol class="issue-payment-items-list">
          <li v-for="(item, index) in visibleOrderItems" :key="item.id || index">
            <span class="issue-payment-items-index">{{ index + 1 }}.</span>
            <span class="issue-payment-items-name">
              <strong v-if="item.group_name">{{ item.group_name }}</strong>{{ item.group_name ? " — " : "" }}{{ item.base_product_title || item.product_title }}{{ item.variant_name ? " · " + item.variant_name : "" }}
            </span>
            <span class="issue-payment-items-qty">×{{ item.quantity }}</span>
          </li>
        </ol>
        <button
          v-if="orderItems.length > ITEMS_PREVIEW_LIMIT"
          type="button"
          class="issue-payment-items-toggle"
          data-test="issue-payment-items-toggle"
          @click="itemsExpanded = !itemsExpanded"
        >
          {{ itemsExpanded ? "Свернуть" : `Показать все (${orderItems.length})` }}
        </button>
      </div>

      <fieldset v-if="paymentAmount > 0" class="issue-payment-method" :disabled="isIssuing">
        <legend>Тип оплаты</legend>
        <div class="issue-payment-method-buttons">
          <button
            v-if="order?.delivery_type !== 'delivery'"
            type="button"
            data-test="issue-payment-cash"
            :class="paymentMethod === 'cash' ? 'issue-payment-method-button issue-payment-method-button--active' : 'issue-payment-method-button'"
            @click="setPaymentMethod('cash')"
          >
            <BanknotesIcon class="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Наличными</span>
          </button>
          <button
            v-if="order?.delivery_type !== 'delivery'"
            type="button"
            data-test="issue-payment-card"
            :class="paymentMethod === 'card' ? 'issue-payment-method-button issue-payment-method-button--active' : 'issue-payment-method-button'"
            @click="setPaymentMethod('card')"
          >
            <CreditCardIcon class="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>По карте</span>
          </button>
          <button
            v-if="order?.delivery_type === 'delivery'"
            type="button"
            class="issue-payment-method-button issue-payment-method-button--active"
            aria-pressed="true"
          >
            Доставка
          </button>
        </div>
      </fieldset>

      <label v-if="paymentAmount > 0 && paymentMethod === 'bank_transfer'" class="issue-payment-cash">
        Счёт зачисления
        <select v-model="selectedAccountId" :disabled="isIssuing" required>
          <option value="" disabled>Выберите счёт</option>
          <option v-for="account in cashAccounts" :key="account.id" :value="account.id">
            {{ account.name }} ({{ formatCurrency(account.balance) }})
          </option>
        </select>
      </label>

      <!-- Подсчёт сдачи: вводим, сколько дал клиент, сразу после
           открытия окна — курсор уже в поле, кликать не нужно. -->
      <div
        v-if="paymentAmount > 0 && paymentMethod === 'cash'"
        class="issue-payment-cash"
        data-test="change-calculator"
      >
        <label for="issue-payment-received">Клиент дал, BYN</label>
        <input
          id="issue-payment-received"
          ref="cashReceivedInput"
          v-model.number="cashReceived"
          type="number"
          min="0"
          step="0.01"
          inputmode="decimal"
          placeholder="0"
          :disabled="isIssuing"
          @focus="($event.target as HTMLInputElement).select()"
        />
        <div v-if="cashReceived > 0" class="issue-payment-change">
          <p
            v-if="changeDue >= 0"
            class="issue-payment-change-due"
            data-test="change-due"
          >
            Сдача: {{ formatCurrency(changeDue) }}
          </p>
          <p v-else class="issue-payment-change-shortfall" role="alert" data-test="change-shortfall">
            Не хватает {{ formatCurrency(-changeDue) }}
          </p>
          <p
            v-if="convenientChangeHint"
            class="issue-payment-change-hint"
            data-test="convenient-change-hint"
          >
            {{ convenientChangeHint }}
          </p>
        </div>
      </div>

      <!-- Смешанная оплата: карта + наличная доплата. -->
      <div
        v-if="paymentAmount > 0 && paymentMethod === 'card' && order?.card_amount_minor"
        class="issue-payment-split"
      >
        <div><span>По карте</span><strong>{{ formatCurrency(order.card_amount_minor / 100) }}</strong></div>
        <div v-if="order.cash_due_minor">
          <span>Наличными</span>
          <strong>{{ formatCurrency(order.cash_due_minor / 100) }}</strong>
        </div>
      </div>

      <div class="issue-payment-total" aria-live="polite">
        <span>К оплате</span>
        <strong data-test="issue-payment-amount">{{ formatCurrency(paymentAmount) }}</strong>
      </div>
      <p v-if="paymentAmount === 0" class="issue-payment-change-hint">Доплата не требуется.</p>

      <div class="issue-payment-actions">
        <button
          type="button"
          class="issue-payment-cancel"
          :disabled="isIssuing"
          @click="handleClose"
        >
          Отмена
        </button>
        <button
          type="button"
          class="issue-payment-submit"
          :disabled="isIssuing || !Number.isFinite(paymentAmount) || paymentAmount < 0"
          @click="submitIssuePayment"
        >
          <svg
            v-if="isIssuing"
            class="h-4 w-4 animate-spin"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
            />
          </svg>
          {{ isIssuing ? "Выдаём…" : "Подтвердить и выдать" }}
        </button>
      </div>
    </form>
  </AdminModal>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import { BanknotesIcon, CreditCardIcon, XMarkIcon } from "@heroicons/vue/24/outline";
import AdminModal from "@/components/AdminModal.vue";
import { useCrmStore, type Order } from "@/stores/crm";
import { buildAutoNotifyToast } from "@/utils/auto-notify-message";

const ITEMS_PREVIEW_LIMIT = 3;

const props = withDefaults(
  defineProps<{
    isOpen: boolean;
    order: Order | null;
    scannedBarcode?: string;
    topmost?: boolean;
    requestShiftRequired?: (actionLabel: string, retry: () => Promise<boolean>) => Promise<void> | void;
  }>(),
  {
    scannedBarcode: "",
    topmost: false,
    requestShiftRequired: undefined,
  },
);

const emit = defineEmits<{
  (e: "close"): void;
  (e: "issued", payload: { orderNumber: number; deliveryType: Order["delivery_type"]; result: any }): void;
  (e: "toast", payload: { kind: "success" | "error" | "warning"; message: string }): void;
}>();

const crmStore = useCrmStore();
const { cashAccounts } = storeToRefs(crmStore);

const itemsExpanded = ref(false);
const paymentMethod = ref<"cash" | "card" | "bank_transfer">("cash");
const selectedAccountId = ref("");
const paymentAmount = ref(0);
const paymentNotes = ref("");
const cashReceived = ref(0);
const cashReceivedInput = ref<HTMLInputElement | null>(null);
const isIssuing = ref(false);

const modalTitle = computed(() => {
  const order = props.order;
  if (!order) return "Выдача заказа";
  if (order.pickup_cell_number) return `Ячейка ${order.pickup_cell_number}`;
  return order.delivery_type === "delivery" ? "Доставка" : "Самовывоз";
});

const modalDescription = computed(() => {
  const order = props.order;
  if (!order) return undefined;
  const parts = [order.customer_name || "клиент без имени"];
  if (order.delivery_type === "delivery") parts.push("доставка");
  else if (!order.pickup_cell_number) parts.push("без ячейки");
  return parts.join(" · ");
});

const orderItems = computed(() => props.order?.items ?? []);
const visibleOrderItems = computed(() =>
  itemsExpanded.value ? orderItems.value : orderItems.value.slice(0, ITEMS_PREVIEW_LIMIT),
);

const isCardPaymentBadgeVisible = computed(() => {
  if (!props.order) return false;
  return (
    paymentMethod.value === "card" ||
    props.order.payment_type === "card" ||
    Boolean(props.order.card_amount_minor)
  );
});

function formatCurrency(value?: number | null) {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "BYN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value ?? 0);
}

function roundMoneyTo2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

const changeDue = computed(() => {
  const received = Number(cashReceived.value) || 0;
  if (received <= 0) return 0;
  return roundMoneyTo2(received - (Number(paymentAmount.value) || 0));
});

const convenientChangeHint = computed(() => {
  const received = Number(cashReceived.value) || 0;
  const total = Number(paymentAmount.value) || 0;
  if (received <= 0 || total <= 0 || changeDue.value < 0) return "";
  const roundSteps = [5, 10, 20, 50, 100, 200, 500];
  let bestHint = "";
  let bestExtra = Infinity;
  for (const step of roundSteps) {
    const extra = roundMoneyTo2(total + step - received);
    if (extra > 0 && extra < bestExtra && extra <= 10) {
      bestExtra = extra;
      bestHint = `Если клиент даст ещё ${formatCurrency(extra)} — сдача будет ровно ${formatCurrency(step)}`;
    }
  }
  return bestHint;
});

async function initForOrder(order: Order) {
  itemsExpanded.value = false;
  paymentAmount.value = order.final_amount;
  paymentMethod.value =
    order.delivery_type === "delivery"
      ? "bank_transfer"
      : order.payment_type === "card"
        ? "card"
        : "cash";
  paymentNotes.value = order.payment_notes || "";
  cashReceived.value = 0;

  try {
    if (paymentAmount.value === 0) {
      selectedAccountId.value = "";
    } else if (cashAccounts.value.length === 0) {
      await crmStore.fetchCashAccounts();
    }
    const defaultAccount =
      cashAccounts.value.find((account) => account.is_default === 1) ||
      cashAccounts.value[0] ||
      null;
    selectedAccountId.value = defaultAccount ? defaultAccount.id : "";
  } catch (error) {
    console.error("[CRM] Failed to preload default cash account:", error);
    selectedAccountId.value = "";
  }
}

watch(
  [() => props.isOpen, () => props.order],
  ([open, order]) => {
    if (open && order) {
      void initForOrder(order).then(() => {
        if (props.topmost) {
          void nextTick(() => cashReceivedInput.value?.focus());
        }
      });
    } else if (!open) {
      itemsExpanded.value = false;
      paymentNotes.value = "";
      cashReceived.value = 0;
    }
  },
  { immediate: true },
);

function setPaymentMethod(method: "cash" | "card") {
  paymentMethod.value = method;
  if (method === "cash") {
    void nextTick(() => cashReceivedInput.value?.focus());
  }
}

function handleClose() {
  if (isIssuing.value) return;
  emit("close");
}

function submitIssuePayment() {
  queueMicrotask(() => {
    void submitPayment();
  });
}

async function submitPayment(): Promise<boolean> {
  if (!props.order || !Number.isFinite(paymentAmount.value) || paymentAmount.value < 0) return false;
  if (
    paymentAmount.value > 0 &&
    (paymentMethod.value === "cash" ||
      paymentMethod.value === "bank_transfer" ||
      (props.order.cash_due_minor || 0) > 0) &&
    !selectedAccountId.value
  ) {
    try {
      await crmStore.fetchCashAccounts();
      const defaultAccount =
        cashAccounts.value.find((account) => account.is_default === 1) ||
        cashAccounts.value[0] ||
        null;
      selectedAccountId.value = defaultAccount ? defaultAccount.id : "";
    } catch {
      /* handled below */
    }
  }
  if (
    paymentAmount.value > 0 &&
    (paymentMethod.value === "cash" ||
      paymentMethod.value === "bank_transfer" ||
      (props.order.cash_due_minor || 0) > 0) &&
    !selectedAccountId.value
  ) {
    emit("toast", {
      kind: "error",
      message: "Счёт кассы по умолчанию не найден. Проверьте раздел «Финансы».",
    });
    return false;
  }

  isIssuing.value = true;
  const orderNumber = props.order.order_number;
  const deliveryType = props.order.delivery_type;
  const orderId = props.order.id;
  const barcode = props.scannedBarcode || undefined;

  try {
    const result = await crmStore.issueOrder(orderId, {
      payment_type: paymentMethod.value,
      payment_account_id: paymentAmount.value > 0 ? selectedAccountId.value || undefined : undefined,
      amount: paymentAmount.value,
      pickup_barcode: barcode,
      payment_notes: paymentNotes.value || undefined,
    });
    const toast = buildAutoNotifyToast(result.auto_notification, {
      actionDescription: `Заказ #${orderNumber}: выдан`,
    });
    emit("toast", toast);
    emit("issued", { orderNumber, deliveryType, result });
    emit("close");
    return true;
  } catch (error: any) {
    if (error?.code === "shift_required" && props.order) {
      if (props.requestShiftRequired) {
        emit("close");
        await props.requestShiftRequired(`Выдать заказ #${orderNumber}`, () => submitPayment());
        return false;
      }
      emit("toast", {
        kind: "error",
        message: "Смена не открыта. Откройте смену в разделе «Заказы» для выдачи заказа.",
      });
      return false;
    }
    console.error("[CRM] Failed to issue order:", error);
    if (error?.outcomeUnknown) {
      emit("close");
      emit("toast", {
        kind: "error",
        message: `Заказ #${orderNumber}: ответ не получен. Проверьте доску и оплату перед повтором.`,
      });
      return false;
    }
    const errorMessage = error?.message || "Не удалось выдать заказ";
    emit("toast", { kind: "error", message: `Заказ #${orderNumber}: ${errorMessage}` });
    return false;
  } finally {
    isIssuing.value = false;
  }
}
</script>

<style scoped>
/* Поверх всех открытых модалок (например, «Закупки») */
.issue-topmost-root { position: fixed; inset: 0; z-index: 20000; }
.issue-topmost-backdrop { position: fixed; inset: 0; background: rgba(8, 27, 75, 0.52); backdrop-filter: blur(5px); }
.issue-topmost-container { position: fixed; inset: 0; z-index: 20001; display: flex; align-items: center; justify-content: center; padding: 16px; overflow-y: auto; }
.issue-topmost-panel { width: 100%; max-width: 520px; max-height: 90dvh; overflow-y: auto; padding: 24px; border-radius: 20px; border: 1px solid #dce8fa; background: #fff; box-shadow: 0 24px 60px rgba(8, 27, 75, 0.28); }
.issue-topmost-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid #eef3fb; }
.issue-topmost-title { margin: 0; color: #081b4b; font-size: 20px; font-weight: 850; letter-spacing: -.02em; line-height: 1.2; }
.issue-topmost-description { margin: 4px 0 0; color: #5b6e91; font-size: 13px; font-weight: 500; }
.issue-topmost-close { flex-shrink: 0; padding: 6px; border: 0; border-radius: 10px; background: #f3f7fe; color: #5b6e91; cursor: pointer; }
.issue-topmost-close:hover:not(:disabled) { background: #e6effc; color: #081b4b; }

/* Окно «Оплата и выдача» — эталонный стиль страницы «Заказы»:
   Inter, ink #081b4b, крупная табличная типографика, панели на белом. */
.issue-payment { min-width: 0; color: #081b4b; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; }
.issue-payment *, .issue-payment *::before, .issue-payment *::after { box-sizing: border-box; }
.issue-payment-items { margin: 0 0 16px; padding: 10px 12px; border: 1px solid #e3ecf9; border-radius: 12px; background: #f8fbff; }
.issue-payment-items-list { display: grid; gap: 5px; margin: 0; padding: 0; list-style: none; }
.issue-payment-items-list li { display: flex; align-items: baseline; gap: 6px; font-size: 12px; line-height: 1.35; color: #233e70; }
.issue-payment-items-index { flex-shrink: 0; color: #7c8fb2; font-variant-numeric: tabular-nums; }
.issue-payment-items-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.issue-payment-items-name strong { font-weight: 700; color: #081b4b; }
.issue-payment-items-qty { flex-shrink: 0; font-weight: 700; color: #081b4b; font-variant-numeric: tabular-nums; }
.issue-payment-items-toggle { display: inline-block; margin-top: 7px; padding: 0; border: 0; background: none; color: #0958ff; font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; }
.issue-payment-method { min-width: 0; margin: 0 0 22px; padding: 0; border: 0; }
.issue-payment-method legend { margin-bottom: 10px; color: #081b4b; font-size: 12px; font-weight: 800; letter-spacing: .02em; }
.issue-payment-method-buttons { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.issue-payment-method-button { display: inline-flex; align-items: center; justify-content: center; gap: 9px; min-height: 48px; padding: 13px 14px; border: 1px solid #dce8fa; border-radius: 13px; background: linear-gradient(#f7faff, #e9f0fa); color: #233e70; font: inherit; font-size: 14px; font-weight: 750; cursor: pointer; box-shadow: none; transition: filter 160ms ease-out, background-color 160ms ease-out; }
.issue-payment-method-button svg { width: 20px; height: 20px; }
.issue-payment-method-button:hover:not(:disabled) { filter: brightness(1.04); }
.issue-payment-method-button--active { border-color: #0958ff; background: #eaf3ff; color: #0a3dbd; box-shadow: 0 8px 18px #148cff26; }
.issue-payment-cash { min-width: 0; padding: 16px; border: 1px solid #e3ecf9; border-radius: 14px; background: #fff; }
.issue-payment-cash label { display: block; margin-bottom: 10px; color: #081b4b; font-size: 12px; font-weight: 800; letter-spacing: .02em; }
.issue-payment-cash input { display: block; width: 100%; min-width: 0; padding: 13px 15px; border: 1px solid #dce8fa; border-radius: 11px; background: #f7fbff; color: #081b4b; font: inherit; font-size: 22px; font-weight: 750; font-variant-numeric: tabular-nums; caret-color: #0958ff; }
.issue-payment-cash input::placeholder { color: #9ba8c0; opacity: 1; }
.issue-payment-cash input:disabled { opacity: .6; cursor: not-allowed; }
.issue-payment-change { margin-top: 12px; }
.issue-payment-change-due { margin: 0; color: #0d9663; font-size: 25px; font-weight: 850; letter-spacing: -.03em; font-variant-numeric: tabular-nums; }
.issue-payment-change-shortfall { display: inline-block; margin: 0; padding: 9px 13px; border: 1px solid #ffd4dc; border-radius: 10px; background: #fff4f6; color: #c92b4f; font-size: 14px; font-weight: 800; font-variant-numeric: tabular-nums; }
.issue-payment-change-hint { margin: 8px 0 0; color: #66799e; font-size: 11px; line-height: 1.5; }
.issue-payment-split { display: grid; gap: 10px; margin: 0 0 22px; padding: 16px; border: 1px solid #e3ecf9; border-radius: 14px; background: #fff; }
.issue-payment-split > div { display: flex; align-items: center; justify-content: space-between; gap: 18px; }
.issue-payment-split span { color: #66799e; font-size: 12px; font-weight: 600; }
.issue-payment-split strong { font-size: 18px; font-weight: 800; font-variant-numeric: tabular-nums; }
.issue-payment-total { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 20px; margin-top: 22px; padding: 22px; border: 1px solid #dce8fa; border-radius: 16px; background: linear-gradient(140deg, #fff, #edf6ff); }
.issue-payment-total span { color: #425778; font-size: 13px; font-weight: 700; }
.issue-payment-total strong { color: #081b4b; font-size: 34px; font-weight: 900; letter-spacing: -.04em; line-height: 1; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.issue-payment-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 10px; margin-top: 22px; }
.issue-payment-actions button { min-height: 48px; padding: 13px 22px; border: 0; border-radius: 12px; font: inherit; font-size: 14px; font-weight: 750; cursor: pointer; }
.issue-payment-cancel { border: 1px solid #dce8fa; background: linear-gradient(#f7faff, #e9f0fa); color: #233e70; }
.issue-payment-submit { display: inline-flex; align-items: center; justify-content: center; gap: 9px; background: linear-gradient(100deg, #05b8ff, #185dff); color: #fff; box-shadow: 0 8px 16px #148cff30; }
.issue-payment-submit svg { width: 17px; height: 17px; }
.issue-payment :is(input, button):focus-visible { outline: 2px solid #0958ff; outline-offset: 3px; }
.issue-payment button:not(:disabled):hover { filter: brightness(1.05); }
.issue-payment :disabled { opacity: .6; cursor: not-allowed; }
.issue-card-banner {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  margin: 0 0 16px;
  padding: 11px 16px;
  border-radius: 12px;
  background: linear-gradient(135deg, #ef4444, #dc2626);
  color: #ffffff;
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  box-shadow: 0 8px 20px rgba(220, 38, 38, 0.28);
}
@media (max-width: 640px) {
  .issue-payment-method-button { font-size: 13px; }
  .issue-payment-cash input { font-size: 16px; }
  .issue-payment-change-due { font-size: 21px; }
  .issue-payment-total strong { font-size: 27px; }
  .issue-payment-actions { flex-direction: column-reverse; align-items: stretch; }
  .issue-payment-actions button { width: 100%; }
}
</style>

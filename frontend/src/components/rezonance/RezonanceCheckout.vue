<template>
  <main class="rz-checkout" :class="{ 'rz-checkout--entry': entryOrigin && stage === 'review' && entryActive }">
    <div class="rz-checkout-bg" aria-hidden="true">
      <i v-for="(style, index) in embers" :key="index" :style="style" />
    </div>

    <div v-if="entryOrigin && stage === 'review' && entryActive" class="rz-flight" :style="originStyle" aria-hidden="true">
      <PencilIcon v-if="editing" /><ShoppingCartIcon v-else /><span>{{ editing ? 'Изменить заказ' : 'Оформить заказ' }}</span><strong>{{ amount(cartTotal) }} BYN</strong>
    </div>
    <div v-if="entryOrigin && stage === 'review' && entryActive" class="rz-burst" aria-hidden="true">
      <i v-for="(style, index) in burst" :key="index" :style="style" />
    </div>

    <section v-if="stage === 'accepted'" class="rz-accepted" role="status">
      <span class="rz-accepted-mark"><CheckIcon /></span>
      <strong>{{ acceptedMessage || 'Заказ принят' }}</strong>
      <p v-if="error" class="rz-error" role="alert">{{ error }}</p>
      <a v-if="error" class="rz-action" href="/my-order">Открыть мой заказ</a>
      <div class="rz-burst rz-burst--accepted" aria-hidden="true">
        <i v-for="(style, index) in burst" :key="index" :style="style" />
      </div>
    </section>

    <section v-else-if="stage === 'review'" class="rz-card rz-review">
      <header class="rz-review-copy">
        <h1>{{ editing ? 'Проверьте изменения' : 'Проверьте заказ' }}</h1>
        <p v-if="!items.length">Корзина пуста</p>
        <p v-if="editing && error" class="rz-error" role="alert">{{ error }}</p>
        <button v-if="editing && error" type="button" class="rz-back" :disabled="busy" @click="$emit('retry')">Повторить</button>
      </header>
      <button v-if="items.length" type="button" class="rz-gallery" aria-label="Посмотреть и изменить состав заказа" aria-haspopup="dialog" @click="openItems">
        <span class="rz-gallery-heading">
          <span>Состав заказа <small>· {{ quantityLabel }}</small></span>
          <strong>{{ amount(cartTotal) }} <small>BYN</small></strong>
        </span>
        <span class="rz-photos">
          <span v-for="item in gallery" :key="itemKey(item)" class="rz-thumb">
            <img v-if="item.image" :src="item.image" :alt="item.title" />
            <CubeIcon v-else aria-hidden="true" />
            <small v-if="item.quantity > 1">×{{ item.quantity }}</small>
          </span>
          <span v-if="items.length > 5" class="rz-thumb rz-overflow">+{{ items.length - 4 }}</span>
          <span v-if="!hintSeen" class="rz-tap" aria-hidden="true"><i /><i /><i /></span>
        </span>
      </button>
      <div class="rz-actions">
        <button v-if="items.length" type="button" class="rz-action" :disabled="busy || disabled" @click="next">Да, заказ верен <ChevronRightIcon /></button>
        <button type="button" class="rz-action rz-action-dark" @click="$emit('back')">
          {{ items.length ? (editing ? 'Продолжить редактирование' : 'Хочу изменить заказ') : 'В ассортимент' }} <ArrowLeftIcon v-if="items.length" />
        </button>
      </div>
    </section>

    <section v-else class="rz-card rz-method">
      <header class="rz-review-copy">
        <button type="button" class="rz-back" :disabled="busy" @click="$emit('review')"><ChevronLeftIcon /> Назад</button>
        <h1>Получение и оплата</h1>
      </header>
      <div class="rz-fields">
        <fieldset>
          <legend>Как будете забирать?</legend>
          <div class="rz-delivery">
            <button type="button" class="rz-choice" :aria-pressed="!delivery" :disabled="busy" @click="$emit('delivery', false)">
              <svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24"><path d="M4 10v10h16V10M3 9l2-5h14l2 5M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M9 20v-6h6v6" /></svg>
              <span>Самовывоз</span><small class="rz-delivery-rate">Бесплатно</small>
            </button>
            <div class="rz-yandex">
              <button type="button" class="rz-choice" :aria-pressed="delivery" :disabled="busy" @click="selectDelivery">
                <svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24"><path d="m4 10 2-5h12l2 5M3 11l1-1h16l1 1v7H3zM6 18v2m12-2v2M6 14h2m8 0h2" /></svg>
                <span>Яндекс Доставка</span><small v-if="!delivery" class="rz-delivery-rate">{{ payableTotal >= 125 ? 'Бесплатно' : 'По тарифу' }}</small>
              </button>
              <button v-if="delivery" type="button" :class="{ 'rz-conditions--glow': coach }" class="rz-conditions" aria-haspopup="dialog" @click="showConditions">Условия <InformationCircleIcon /></button>
              <div v-if="coach && delivery" class="rz-coach" role="status" @animationend.self="coach = false">
                <span><strong>Условия доставки</strong><small>Посмотрите условия доставки и компенсации Яндекс Доставки.</small></span>
                <span class="rz-clock" aria-hidden="true">
                  <svg viewBox="0 0 34 34"><circle cx="17" cy="17" r="15" /><circle cx="17" cy="17" r="15" pathLength="100" /></svg>
                  <i />
                </span>
              </div>
            </div>
          </div>
        </fieldset>
        <fieldset>
          <legend>Как оплатите?</legend>
          <div class="rz-payment" :class="{ 'rz-payment--card-only': delivery }">
            <button type="button" class="rz-choice" :aria-pressed="payment === 'cash' && !delivery" :inert="delivery" :disabled="busy" @click="$emit('payment', 'cash')">
              <svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24"><rect height="12" rx="2" width="18" x="3" y="6" /><circle cx="12" cy="12" r="3" /><path d="M6 12h.01M18 12h.01" /></svg>
              Наличными
            </button>
            <button
              type="button"
              class="rz-choice"
              :class="{ 'rz-choice--unavailable': !cardAvailable && !delivery }"
              :aria-pressed="delivery || (payment === 'card' && cardAvailable)"
              :aria-haspopup="cardAvailable || delivery ? undefined : 'dialog'"
              :aria-label="cardAvailable || delivery ? 'Картой' : 'Картой, недоступно. Подробнее'"
              :disabled="busy"
              @click="delivery || cardAvailable ? $emit('payment', 'card') : sheet = 'card'"
            >
              <svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24"><rect height="14" rx="3" width="18" x="3" y="5" /><path d="M3 10h18M7 15h4" /></svg>
              <span :class="{ 'rz-card-copy': !cardAvailable && !delivery }">
                <span class="rz-card-title">Картой <InformationCircleIcon v-if="!cardAvailable && !delivery" class="rz-card-info" /></span>
                <small v-if="!cardAvailable && !delivery">Недоступно</small>
              </span>
            </button>
          </div>
        </fieldset>
        <button v-if="hasDetails" type="button" class="rz-details-link" :disabled="busy" aria-haspopup="dialog" @click="sheet = 'details'">
          {{ delivery ? 'Адрес и контакты' : 'Скидки и данные заказа' }} <ChevronRightIcon />
        </button>
      </div>
      <button
        v-if="cashbackAvailable"
        type="button"
        class="rz-redeem"
        :class="{ 'rz-redeem--active': redeem }"
        role="switch"
        :aria-checked="redeem"
        :disabled="busy || (cashbackRedeemableByn === 0 && !redeem)"
        @click="console.log('Click details: busy=', busy, 'redeemable=', cashbackRedeemableByn, 'redeem=', redeem); redeem = !redeem"
      >
        <span class="rz-redeem-icon" aria-hidden="true"><svg fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M15 8.5c-.7-.8-1.8-1.2-3-1.2-1.7 0-3 .9-3 2.3 0 3.3 6 1.5 6 4.8 0 1.4-1.3 2.3-3 2.3-1.2 0-2.3-.4-3-1.2M12 5.8v12.4"/></svg></span>
        <span class="rz-redeem-copy">
          <b>Списать кэшбэк</b>
          <small v-if="cashbackRedeemableByn">Можно списать <b>{{ amount(cashbackRedeemableByn) }} BYN</b></small>
          <small v-else-if="cashbackFrozen">Кэшбэк заморожен</small>
          <small v-else>Списание пока недоступно</small>
        </span>
        <span class="rz-redeem-switch" aria-hidden="true"><i /></span>
      </button>
      <div v-if="cashbackFrozen" class="rz-cashback-frozen" role="status">
        Кэшбэк заморожен менеджером — списание и начисление приостановлены.
      </div>
      <div class="rz-totals">
        <div class="rz-discount-reveal" :class="{ 'rz-discount-reveal--open': redeem }"><div class="rz-discount-line"><span>Списание кэшбэка</span><b>−{{ amount(cashbackAppliedByn) }} BYN</b></div></div>
        <div class="rz-total"><span>{{ delivery && payableTotal < 125 ? 'Итого без доставки' : 'Итого к оплате' }}</span><strong>{{ amount(payableTotal) }} BYN</strong></div>
        <div v-if="cashbackRate" class="rz-reward"><span>Кэшбэк за этот заказ <small>{{ cashbackRate }}%</small></span><strong>+{{ rewardAmount(cashbackForOrder) }} BYN</strong></div>
      </div>
      <slot name="agreement" />
      <p v-if="error" class="rz-error" role="alert">{{ error }}</p>
      <button type="button" class="rz-action" :disabled="disabled" @click="$emit('submit')">
        {{ submitLabel }} <ArrowRightIcon />
      </button>
    </section>

    <RezonanceCheckoutSheet :open="sheet === 'items'" title="Состав заказа" @close="sheet = null">
      <div v-if="!items.length" class="rz-no-items">Корзина пуста</div>
      <article v-for="item in items" :key="itemKey(item)" class="rz-item">
        <span class="rz-item-photo"><img v-if="item.image" :src="item.image" alt="" /><CubeIcon v-else aria-hidden="true" /></span>
        <span class="rz-item-copy">
          <small v-if="item.groupName">{{ item.groupName }}</small><b>{{ item.title }}</b>
          <small v-if="item.variantName">{{ item.variantName }}</small>
          <strong>{{ amount(itemTotal ? itemTotal(item) : item.priceRub * item.quantity) }} BYN</strong>
        </span>
        <span class="rz-counter">
          <button type="button" :aria-label="`Уменьшить количество: ${item.title}`" @click="$emit('decrement', item)"><MinusIcon /></button>
          <output>{{ item.quantity }}</output>
          <button type="button" :aria-label="`Увеличить количество: ${item.title}`" :disabled="!canIncrement(item)" @click="$emit('increment', item)"><PlusIcon /></button>
        </span>
      </article>
      <template #footer>
        <div class="rz-sheet-total"><span>Итого</span><strong>{{ amount(cartTotal) }} BYN</strong></div>
        <button type="button" class="rz-action" @click="sheet = null">Готово</button>
      </template>
    </RezonanceCheckoutSheet>

    <RezonanceCheckoutSheet :open="sheet === 'card'" title="Оплата картой временно недоступна" @close="sheet = null">
      <p class="rz-sheet-copy">{{ cardUnavailableText || 'Сейчас при самовывозе принимаем только наличные. Извини за неудобства!' }}</p>
      <template #footer><button type="button" class="rz-action" @click="sheet = null">Понятно</button></template>
    </RezonanceCheckoutSheet>

    <RezonanceCheckoutSheet :open="sheet === 'conditions'" title="Условия доставки" @close="sheet = null">
      <div class="rz-terms rz-terms-preview">
        <div class="rz-terms-intro"><svg fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24"><path d="m3 10 18-7-4 18-6-6-4 3 1-6 10-6-7 9" /></svg><div><b>Дождитесь сообщения в Telegram</b><p>Соберём заказ и пришлём реквизиты для оплаты. После оплаты отправим адрес и инструкцию. Вызовите доставку сами, выбрав «От двери до двери».</p></div></div>
        <div class="rz-terms-rules"><h3>Компенсируем доставку, если</h3><div class="rz-terms-rows"><small>Сумма к оплате после кэшбэка</small><div :class="{ 'rz-tier-active': payableTotal >= 70 && payableTotal < 100 }"><span>Заказ от 70 BYN</span><b>До 5 BYN</b></div><div :class="{ 'rz-tier-active': payableTotal >= 100 && payableTotal < 125 }"><span>Заказ от 100 BYN</span><b>До 10 BYN</b></div><div :class="{ 'rz-tier-active': payableTotal >= 125 }"><span>Заказ от 125 BYN</span><b>Бесплатно</b></div></div></div>
        <div class="rz-terms-example"><p><b>Например:</b> заказ на {{ previewTier.minimum }} BYN</p><div class="rz-terms-math"><div><small>Доставка</small><strong>14 BYN</strong></div><i>=</i><div><small>Мы платим</small><strong>{{ previewTier.paid }} BYN</strong></div><i>+</i><div><small>Вы платите</small><strong>{{ 14 - previewTier.paid }} BYN</strong></div></div></div>
      </div>
      <template #footer><button type="button" class="rz-action" @click="sheet = null">Понятно</button></template>
    </RezonanceCheckoutSheet>

    <RezonanceCheckoutSheet :open="sheet === 'details'" :title="delivery ? 'Адрес и контакты' : 'Данные заказа'" @close="sheet = null">
      <slot name="details" :close="closeSheet" />
      <template #footer><button type="button" class="rz-action" @click="sheet = null">Готово</button></template>
    </RezonanceCheckoutSheet>
    <div v-if="coach && delivery && stage === 'method'" class="rz-coach-shade" aria-hidden="true" @click="coach = false" />
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import {
  ArrowLeftIcon, ArrowRightIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, CubeIcon,
  InformationCircleIcon, MinusIcon, PlusIcon, PencilIcon, ShoppingCartIcon,
} from "@heroicons/vue/24/outline";
import type { CartItem } from "@/stores/cart";
import RezonanceCheckoutSheet from "./RezonanceCheckoutSheet.vue";
import "./checkout.css";

type Payment = "cash" | "card";
type Origin = Pick<DOMRect, "left" | "top" | "width" | "height">;

const props = defineProps<{
  stage: "review" | "method" | "accepted";
  preview?: boolean;
  editing?: boolean;
  acceptedMessage?: string;
  initialRedeem?: boolean;
  /** Кэшбэк: реальный баланс/ставка с сервера; null — клиента нет или не загрузился. */
  cashback?: {
    balanceMinor: number;
    rate: number;
    frozen: boolean;
    minRedemptionMinor?: number;
    maxRedemptionPercent?: number;
  } | null;
  /** Сумма заказа для расчёта начисления и лимита списания. */
  cashbackOrderTotal?: number;
  items: CartItem[];
  total: number;
  cartTotal: number;
  itemTotal?: (item: CartItem) => number;
  payment: Payment;
  delivery: boolean;
  cardAvailable: boolean;
  cardUnavailableText?: string;
  busy: boolean;
  disabled: boolean;
  hasDetails: boolean;
  detailsRequest: number;
  submitLabel: string;
  error?: string;
  deliveryConditionsImage?: string | null;
  canIncrement: (item: CartItem) => boolean;
  entryOrigin?: Origin;
}>();

const emit = defineEmits<{
  back: [];
  next: [];
  review: [];
  submit: [];
  delivery: [enabled: boolean];
  payment: [method: Payment];
  increment: [item: CartItem];
  decrement: [item: CartItem];
  redeem: [enabled: boolean];
  retry: [];
}>();

const sheet = ref<"items" | "conditions" | "card" | "details" | null>(null);
const hintSeen = ref(false);
const coach = ref(false);
const entryActive = ref(true);
// Кэшбэк: реальные данные. Списание кратно 1 BYN, ограничено балансом
// и настроенным процентом от суммы заказа. Числа уходят в order payload
// через CheckoutView (cashback_redeem_byn), здесь только отображение.
const redeem = ref(Boolean(props.initialRedeem));
watch(() => props.initialRedeem, value => { redeem.value = Boolean(value); });
watch(redeem, value => emit("redeem", value));

const cashbackAvailable = computed(() => Boolean(props.cashback));
const cashbackFrozen = computed(() => Boolean(props.cashback?.frozen));
const cashbackRate = computed(() => (cashbackFrozen.value ? 0 : Number(props.cashback?.rate || 0)));

/** Сумма заказа, от которой считается кэшбэк (без списания). */
const orderTotal = computed(() => Math.max(0, Number(props.cashbackOrderTotal ?? props.total)));

/** Столько целых рублей можно списать: баланс, % лимит и минимальная сумма. */
const cashbackRedeemableByn = computed(() => {
  const summary = props.cashback;
  if (!summary || summary.frozen) return 0;
  const wholeRubleBalance = Math.floor(Number(summary.balanceMinor || 0) / 100);
  const capByn = Math.floor((orderTotal.value * Number(summary.maxRedemptionPercent ?? 50)) / 100);
  const minByn = Math.ceil(Number(summary.minRedemptionMinor || 0) / 100);
  const limit = Math.min(wholeRubleBalance, capByn);
  // Разрешаем списание, если лимит соблюдается ИЛИ кэшбэк уже активирован (redeem)
  return (limit >= minByn || redeem.value) ? Math.max(limit, 0) : 0;
});

/** Реально списываемая сумма: переключатель разрешён только при лимите ≥ 1. */
const cashbackAppliedByn = computed(() =>
  redeem.value ? Math.min(cashbackRedeemableByn.value, orderTotal.value) : 0,
);

/** Итог к оплате: заказ минус списанный кэшбэк. */
const payableTotal = computed(() => Math.max(0, orderTotal.value - cashbackAppliedByn.value));

/**
 * Начисление за заказ: ставка от суммы К ОПЛАТЕ (после списания кэшбэка) —
 * так же считает сервер при выдаче. Заказ, оплаченный кэшбэком целиком,
 * кэшбэка не начисляет (процент от нуля = 0).
 */
const cashbackForOrder = computed(() => {
  if (!cashbackRate.value) return 0;
  return Math.floor(payableTotal.value * 100 * cashbackRate.value / 100) / 100;
});
const rewardAmount = (value: number) => value.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const previewTier = computed(() => payableTotal.value >= 125 ? { minimum: 125, paid: 14 } : payableTotal.value >= 100 ? { minimum: 100, paid: 10 } : payableTotal.value >= 70 ? { minimum: 70, paid: 5 } : { minimum: 50, paid: 0 });
const quantity = computed(() => props.items.reduce((sum, item) => sum + item.quantity, 0));
const quantityLabel = computed(() => {
  const n = quantity.value;
  const word = n % 100 >= 11 && n % 100 <= 14 ? "товаров" : n % 10 === 1 ? "товар" : n % 10 >= 2 && n % 10 <= 4 ? "товара" : "товаров";
  return `${n} ${word}`;
});
const gallery = computed(() => props.items.slice(0, props.items.length > 5 ? 4 : 5));
const currency = new Intl.NumberFormat("ru-BY", { maximumFractionDigits: 2 });
const amount = (value: number) => currency.format(value);
const itemKey = (item: CartItem) => JSON.stringify([item.productId, item.variantId ?? null]);

const originStyle = computed(() => {
  const origin = props.entryOrigin;
  return origin ? {
    "--from-left": `${origin.left + origin.width / 2}px`,
    "--from-top": `${origin.top + origin.height / 2}px`,
    "--from-width": `${origin.width}px`,
    "--from-height": `${origin.height}px`,
  } : undefined;
});

const embers = Array.from({ length: 28 }, (_, index) => ({
  "--x": `${(index * 47 + 7) % 100}%`,
  "--y": `${(index * 39 + 11) % 100}%`,
  "--size": `${2 + index % 4}px`,
  "--delay": `${-(index % 8)}s`,
  "--duration": `${6 + index % 6}s`,
  "--color": ["#1164d9", "#67b3f7", "#ad861d", "#8ba6e8"][index % 4],
}));
const burst = Array.from({ length: 32 }, (_, index) => {
  const angle = index * 2.4;
  const radius = 30 + (index * 17) % 112;
  return {
    "--dx": `${Math.cos(angle) * radius}px`,
    "--dy": `${Math.sin(angle) * radius}px`,
    "--delay": `${(index % 7) * 13}ms`,
    "--size": `${3 + index % 5}px`,
    "--color": ["#0764d9", "#65b8ff", "#9dcbff", "#e7b448"][index % 4],
  };
});

onMounted(() => {
  try { hintSeen.value = sessionStorage.getItem("rezonance-checkout-tap") === "1"; } catch { /* Storage is optional. */ }
});

watch(() => props.stage, (stage) => {
  sheet.value = null;
  coach.value = false;
  if (stage !== "review") entryActive.value = false;
});

watch(() => props.detailsRequest, () => {
  if (props.stage === "method" && props.hasDetails) sheet.value = "details";
});

function closeSheet() {
  sheet.value = null;
}

function openItems() {
  sheet.value = "items";
  hintSeen.value = true;
  try { sessionStorage.setItem("rezonance-checkout-tap", "1"); } catch { /* Storage is optional. */ }
}

function next() {
  if (props.items.length) emit("next");
}

function selectDelivery() {
  emit("delivery", true);
  coach.value = true;
}

function showConditions() {
  coach.value = false;
  sheet.value = "conditions";
}

</script>

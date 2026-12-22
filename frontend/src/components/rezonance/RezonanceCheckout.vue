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
        <p v-if="!hasAnyContent">Корзина пуста</p>
        <p v-if="editing && error" class="rz-error" role="alert">{{ error }}</p>
        <button v-if="editing && error" type="button" class="rz-back" :disabled="busy" @click="$emit('retry')">Повторить</button>
      </header>
      <button v-if="hasAnyContent" type="button" class="rz-gallery" aria-label="Посмотреть и изменить состав заказа" aria-haspopup="dialog" @click="openItems">
        <span class="rz-gallery-heading">
          <span>Состав заказа <small>· {{ quantityLabel }}</small></span>
          <strong>{{ amount(cartTotal) }} <small>BYN</small></strong>
        </span>
        <span class="rz-photos">
          <span v-for="thumb in gallery" :key="thumb.key" class="rz-thumb">
            <img v-if="thumb.image" :src="thumb.image" :alt="thumb.title" />
            <CubeIcon v-else aria-hidden="true" />
            <small v-if="thumb.badge">{{ thumb.badge }}</small>
          </span>
          <span v-if="totalThumbCount > 5" class="rz-thumb rz-overflow">+{{ totalThumbCount - 4 }}</span>
          <span v-if="!hintSeen" class="rz-tap" aria-hidden="true"><i /><i /><i /></span>
        </span>
      </button>
      <div class="rz-actions">
        <button v-if="hasAnyContent" type="button" class="rz-action" :disabled="busy || disabled" @click="next">Да, заказ верен <ChevronRightIcon /></button>
        <button type="button" class="rz-action rz-action-dark" @click="$emit('back')">
          {{ hasAnyContent ? (editing ? 'Продолжить редактирование' : 'Хочу изменить заказ') : 'В ассортимент' }} <ArrowLeftIcon v-if="hasAnyContent" />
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
                <span>Яндекс Доставка</span><small v-if="!delivery" class="rz-delivery-rate">По тарифу</small>
              </button>
              <button v-if="delivery" type="button" :class="{ 'rz-conditions--glow': coach }" class="rz-conditions" aria-haspopup="dialog" @click="showConditions">Условия <InformationCircleIcon /></button>
              <div v-if="coach && delivery" class="rz-coach" role="status" @animationend.self="coach = false">
                <span><strong>Условия доставки</strong><small>Посмотрите условия Яндекс Доставки.</small></span>
                <span class="rz-clock" aria-hidden="true">
                  <svg viewBox="0 0 34 34"><circle cx="17" cy="17" r="15" /><circle cx="17" cy="17" r="15" pathLength="100" /></svg>
                  <i />
                </span>
              </div>
            </div>
          </div>
          <div v-if="delivery" class="rz-delivery-address-wrap">
            <input
              :value="deliveryAddress || ''"
              type="text"
              autocomplete="street-address"
              placeholder="Введите улицу и дом"
              aria-label="Адрес доставки: улица и дом"
              required
              :disabled="busy"
              data-test="delivery-address-input"
              class="rz-delivery-address-input"
              @input="emit('update:deliveryAddress', ($event.target as HTMLInputElement).value)"
            />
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
        :class="{ 'rz-redeem--active': redeem, 'rz-redeem--frozen': cashbackFrozen }"
        role="switch"
        :aria-checked="redeem"
        :disabled="busy || (cashbackRedeemableByn === 0 && !redeem)"
        @click="emit('redeem', !redeem)"
      >
        <span class="rz-redeem-icon" aria-hidden="true"><svg fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M15 8.5c-.7-.8-1.8-1.2-3-1.2-1.7 0-3 .9-3 2.3 0 3.3 6 1.5 6 4.8 0 1.4-1.3 2.3-3 2.3-1.2 0-2.3-.4-3-1.2M12 5.8v12.4"/></svg></span>
        <span class="rz-redeem-copy">
          <b>Списать кэшбэк</b>
          <small v-if="cashbackFrozen">Кэшбэк заморожен</small>
          <small v-else-if="cashbackRedeemableByn">Сейчас на балансе <b>{{ amount(cashbackBalanceByn) }} BYN</b></small>
          <small v-else>Списание пока недоступно</small>
        </span>
        <span class="rz-redeem-switch" aria-hidden="true"><i /></span>
      </button>
      <div class="rz-totals">
        <div
          class="rz-discount-reveal"
          :class="{ 'rz-discount-reveal--open': (badWeatherDiscountByn || 0) > 0 }"
          data-test="checkout-bad-weather-discount"
        >
          <div class="rz-discount-line"><span>Скидка за плохую погоду</span><b>−{{ amount(badWeatherDiscountByn || 0) }} BYN</b></div>
        </div>
        <div class="rz-discount-reveal" :class="{ 'rz-discount-reveal--open': cashbackAppliedByn > 0 }"><div class="rz-discount-line"><span>Списание кэшбэка</span><b>−{{ amount(cashbackAppliedByn) }} BYN</b></div></div>
        <div class="rz-total"><span>{{ delivery ? 'Итого без доставки' : 'Итого к оплате' }}</span><strong>{{ amount(payableTotal) }} BYN</strong></div>
        <div v-if="cashbackRate" class="rz-reward"><span>Кэшбэк за этот заказ <small>{{ cashbackRate }}%</small></span><strong>+{{ rewardAmount(cashbackForOrder) }} BYN</strong></div>
      </div>
      <slot name="agreement" />
      <p v-if="error" class="rz-error" role="alert">{{ error }}</p>
      <button
        type="button"
        class="rz-action"
        :disabled="disabled || (delivery && !String(deliveryAddress || '').trim())"
        data-test="checkout-submit-btn"
        @click="$emit('submit')"
      >
        {{ submitLabel }} <ArrowRightIcon />
      </button>
    </section>

    <RezonanceCheckoutSheet :open="sheet === 'items'" title="Состав заказа" @close="sheet = null">
      <div v-if="!hasAnyContent" class="rz-no-items">Корзина пуста</div>
      <article v-for="lot in lots || []" :key="lot.instanceId" class="rz-lot-item">
        <div class="rz-lot-head">
          <span class="rz-item-photo">
            <img v-if="lot.image" :src="lot.image" :alt="lot.title" />
            <CubeIcon v-else aria-hidden="true" />
          </span>
          <span class="rz-item-copy">
            <small class="rz-lot-badge">{{ lot.kicker || 'ЛОТ' }}</small>
            <b>{{ lot.title }}</b>
            <strong>{{ amount(lot.priceRub) }} BYN</strong>
          </span>
        </div>
        <ul class="rz-lot-subs">
          <li v-for="(sel, sIdx) in lot.selections" :key="`${lot.instanceId}-${sIdx}`">
            <span>
              {{ sel.productTitle }}<template v-if="sel.variantName"> · {{ sel.variantName }}</template>
              <template v-if="sel.quantity > 1"> ×{{ sel.quantity }}</template>
            </span>
            <em v-if="sel.isGift">В подарок</em>
          </li>
        </ul>
        <div class="rz-lot-actions">
          <button type="button" class="rz-lot-btn" @click="sheet = null; $emit('editLot', lot)">Изменить</button>
          <button type="button" class="rz-lot-btn rz-lot-btn--danger" @click="$emit('removeLot', lot.instanceId)">Удалить</button>
        </div>
      </article>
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
        <div class="rz-terms-step">
          <span class="rz-terms-step-icon" aria-hidden="true">
            <svg fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24">
              <path d="m3 11 18-8-4.5 18-5.5-5.5-4 2.5 1-5.5L18 6l-7.5 8.5" />
            </svg>
          </span>
          <div>
            <b>Дождитесь сообщения</b>
            <p>Соберём заказ, проверим оплату и сообщим, когда можно вызывать доставку.</p>
          </div>
        </div>
        <div class="rz-terms-step">
          <span class="rz-terms-step-icon" aria-hidden="true">
            <svg fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24">
              <path d="M5 17h14v-5l-2-5H7l-2 5v5Z" />
              <path d="M3 13h18M7.5 17v1.5M16.5 17v1.5" />
              <circle cx="8" cy="14" r="1" fill="currentColor" stroke="none" />
              <circle cx="16" cy="14" r="1" fill="currentColor" stroke="none" />
            </svg>
          </span>
          <div>
            <b>Вызов доставки</b>
            <p>После сообщения от нас вызовите Яндекс Доставку и выберите «От двери до двери».</p>
          </div>
        </div>
        <div class="rz-terms-step">
          <span class="rz-terms-step-icon" aria-hidden="true">
            <svg fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24">
              <ellipse cx="9.5" cy="7.5" rx="5.5" ry="2.5" />
              <path d="M4 7.5v4c0 1.38 2.46 2.5 5.5 2.5s5.5-1.12 5.5-2.5v-4" />
              <path d="M4 11.5v4c0 1.38 2.46 2.5 5.5 2.5s5.5-1.12 5.5-2.5v-4" />
              <path d="M15 11.5c2.76.12 5 1.18 5 2.5v4c0 1.38-2.46 2.5-5.5 2.5-1.65 0-3.13-.32-4.14-.83" />
            </svg>
          </span>
          <div>
            <b>Оплата доставки</b>
            <p>Доставку оплачиваете самостоятельно по тарифу Яндекса.</p>
          </div>
        </div>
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
import type { CartItem, CartLot } from "@/stores/cart";
import RezonanceCheckoutSheet from "./RezonanceCheckoutSheet.vue";
import "./checkout.css";

type Payment = "cash" | "card";
type Origin = Pick<DOMRect, "left" | "top" | "width" | "height">;

const props = defineProps<{
  stage: "review" | "method" | "accepted";
  preview?: boolean;
  editing?: boolean;
  acceptedMessage?: string;
  redeem: boolean;
  /** Кэшбэк: реальный баланс/ставка с сервера; null — клиента нет или не загрузился. */
  cashback?: {
    balanceMinor: number;
    level?: number;
    rate: number;
    frozen: boolean;
    minRedemptionMinor?: number;
    maxRedemptionPercent?: number;
    orderTiers?: Array<{ min_order_byn: number; rate: number }>;
  } | null;
  cashbackRedeemableByn: number;
  cashbackAppliedByn: number;
  badWeatherDiscountByn?: number;
  payableTotal: number;
  items: CartItem[];
  lots?: CartLot[];
  cartTotal: number;
  itemTotal?: (item: CartItem) => number;
  payment: Payment;
  delivery: boolean;
  deliveryAddress?: string;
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
  "update:deliveryAddress": [value: string];
  payment: [method: Payment];
  increment: [item: CartItem];
  decrement: [item: CartItem];
  editLot: [lot: CartLot];
  removeLot: [instanceId: string];
  redeem: [enabled: boolean];
  retry: [];
}>();

const sheet = ref<"items" | "conditions" | "card" | "details" | null>(null);
const hintSeen = ref(false);
const coach = ref(false);
const entryActive = ref(true);
const cashbackAvailable = computed(() => Boolean(props.cashback || props.redeem || props.cashbackRedeemableByn));
const cashbackFrozen = computed(() => Boolean(props.cashback?.frozen));
const cashbackRate = computed(() => {
  if (cashbackFrozen.value || !props.cashback) return 0;
  const level = Number(props.cashback.level || 1);
  const tiers = props.cashback.orderTiers;
  if (level >= 2 && Array.isArray(tiers) && tiers.length > 0) {
    const payableMinor = Math.round(Number(props.payableTotal || 0) * 100);
    const sorted = [...tiers].sort((a, b) => Number(a.min_order_byn) - Number(b.min_order_byn));
    let matched = sorted[0];
    for (const tier of sorted) {
      if (payableMinor >= Math.round(Number(tier.min_order_byn || 0) * 100)) {
        matched = tier;
      }
    }
    return Number(matched?.rate ?? props.cashback.rate ?? 0);
  }
  return Number(props.cashback.rate || 0);
});
const cashbackBalanceByn = computed(() =>
  props.cashback ? props.cashback.balanceMinor / 100 : props.cashbackRedeemableByn,
);

/**
 * Начисление за заказ: ставка от суммы К ОПЛАТЕ (после списания кэшбэка) —
 * так же считает сервер при выдаче. Заказ, оплаченный кэшбэком целиком,
 * кэшбэка не начисляет (процент от нуля = 0).
 */
const cashbackForOrder = computed(() => {
  if (!cashbackRate.value) return 0;
  return Math.floor(props.payableTotal * 100 * cashbackRate.value / 100) / 100;
});
const rewardAmount = (value: number) => value.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hasAnyContent = computed(() => props.items.length > 0 || (props.lots?.length ?? 0) > 0);
const quantity = computed(() => props.items.reduce((sum, item) => sum + item.quantity, 0) + (props.lots?.length ?? 0));
const quantityLabel = computed(() => {
  const n = quantity.value;
  const word = n % 100 >= 11 && n % 100 <= 14 ? "позиций" : n % 10 === 1 ? "позиция" : n % 10 >= 2 && n % 10 <= 4 ? "позиции" : "позиций";
  return `${n} ${word}`;
});
const allThumbs = computed(() => [
  ...(props.lots || []).map((l) => ({
    key: `lot:${l.instanceId}`,
    image: l.image || l.selections[0]?.image || null,
    title: l.title,
    badge: "ЛОТ",
  })),
  ...props.items.map((item) => ({
    key: itemKey(item),
    image: item.image || null,
    title: item.title,
    badge: item.quantity > 1 ? `×${item.quantity}` : "",
  })),
]);
const totalThumbCount = computed(() => allThumbs.value.length);
const gallery = computed(() => allThumbs.value.slice(0, allThumbs.value.length > 5 ? 4 : 5));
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
  "--color": "#1689e5",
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
  if (hasAnyContent.value) emit("next");
}

function selectDelivery() {
  if (props.delivery) return;
  emit("delivery", true);
  coach.value = true;
}

function showConditions() {
  coach.value = false;
  sheet.value = "conditions";
}

</script>

<style scoped>
.rz-delivery-address-wrap {
  margin-top: 10px;
}

.rz-delivery-address-input {
  width: 100%;
  box-sizing: border-box;
  height: 46px;
  padding: 0 14px;
  border-radius: 14px;
  border: 1.5px solid #e2e6ef;
  background: #ffffff;
  color: #16181f;
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.rz-delivery-address-input::placeholder {
  color: #8f96a8;
}

.rz-delivery-address-input:focus {
  border-color: #bfc6d6;
  box-shadow: none;
}

.rz-lot-item {
  border-radius: 18px;
  background: #f8f9fc;
  border: 1px solid #eceef4;
  padding: 12px;
  display: grid;
  gap: 10px;
  margin-bottom: 10px;
}

.rz-lot-head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.rz-lot-badge {
  display: inline-block;
  width: max-content;
  padding: 2px 7px;
  border-radius: 999px;
  background: #fff0f2;
  color: #de1930;
  font-size: 9px;
  font-weight: 800;
  text-transform: uppercase;
}

.rz-lot-subs {
  list-style: none;
  margin: 0;
  padding: 8px 0 0;
  border-top: 1px solid #e7eaf1;
  display: grid;
  gap: 5px;
}

.rz-lot-subs li {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
  color: #495060;
}

.rz-lot-subs em {
  font-style: normal;
  font-size: 10px;
  font-weight: 700;
  color: #d91936;
  background: #fff0f2;
  padding: 2px 6px;
  border-radius: 6px;
  white-space: nowrap;
}

.rz-lot-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.rz-lot-btn {
  border: 0;
  border-radius: 10px;
  padding: 6px 12px;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  background: #eceef4;
  color: #2c313d;
  cursor: pointer;
}

.rz-lot-btn--danger {
  background: #fff0f2;
  color: #d91936;
}
</style>

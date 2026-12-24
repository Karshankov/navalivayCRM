<template>
  <nav
    ref="navRef"
    class="qnav"
    :class="{
      'qnav--dragging': isDragging,
      'qnav--checkout-only': checkoutOnly,
      'qnav--checkout-only-hidden': checkoutOnly && !hasCartItems,
    }"
    aria-label="Категории товаров"
    :data-category="categorySlug || String(route.params.slug || '')"
    :data-discounts="discountCount > 0"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <section v-if="!checkoutOnly" class="filter-variant" aria-label="Фильтры"><div class="filter-clip"><div class="filter-row"><label class="filter-control strength" title="Выбор крепости"><svg class="f-icon f-strength" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V15M9.3 20V11M14.7 20V7M20 20V4" stroke-width="2.4"/></svg><select aria-label="Крепость" :value="strengthTier ?? ''" required @change="emit('update:strengthTier', ($event.target as HTMLSelectElement).value)"><option value="">Крепость</option><option value="light">Лёгкая</option><option value="strong">Крепкая</option><option value="very_strong">Очень крепкая</option></select><span class="strength-label" aria-hidden="true"></span><svg class="f-icon f-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></label><label class="filter-control toggle discount"><input type="checkbox" aria-label="Скидки" :checked="discountActive" @change="emit('update:discountActive', ($event.target as HTMLInputElement).checked)"><svg class="f-icon f-discount" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 13 13 20a2 2 0 0 1-2.8 0L3 12.8V4h8.8L20 12.2a.6.6 0 0 1 0 .8Z"/><circle cx="7.6" cy="8" r="1.3"/><path d="m11 15 4-4"/></svg><span class="filter-label">Скидки</span><span class="discount-count" aria-hidden="true">{{ discountCount }}</span></label><label class="filter-control toggle top"><input type="checkbox" aria-label="Топ" :checked="topActive" :disabled="topLoading" @change="emit('update:topActive', ($event.target as HTMLInputElement).checked)"><svg class="f-icon f-top" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2c1 4 5 5.4 5 9.2 1.4-.7 2-1.6 2-2.5 2.5 4.4.4 10.1-7 10.1S2.8 14.6 6 10c.2 2 1.5 3 2 3.2-.5-4.1 2.1-6.1 4-10Z"/><path d="M12 14c-2.2 2.1-2.3 4.1 0 6 2.4-1.7 2.5-3.8 0-6Z"/></svg><span class="filter-label">Топ</span></label></div></div></section>
    <!-- Строка «Оформить заказ»: появляется, когда в корзине что-то
         есть. Раскрывается по высоте, без display:none — иначе
         исчезновение обрывалось бы мгновенно. -->
    <div class="qnav__checkout" :class="{ 'qnav__checkout--open': hasCartItems }">
      <div class="qnav__checkout-clip">
        <div class="qnav__checkout-inner" :inert="!hasCartItems">
          <button
            type="button"
            class="qnav__checkout-button"
            :class="{ 'qnav__checkout-button--editing': cartStore.editingOrderId }"
            :aria-label="checkoutAriaLabel"
            @click="openCart"
          >
            <span class="qnav__cart-symbol" aria-hidden="true">
              <svg v-if="cartStore.editingOrderId" viewBox="0 0 24 24"><path d="m14 5 5 5M5 19l4-1L20 7l-4-4L5 14z" /></svg>
              <svg v-else viewBox="0 0 24 24">
                <path d="M2 3h3l3 13h11l2-9H6" />
                <circle cx="10" cy="21" r="1" />
                <circle cx="18" cy="21" r="1" />
              </svg>
              <span class="qnav__cart-count" :key="cartItemsCount">{{ cartItemsCount }}</span>
            </span>
            <span class="qnav__checkout-label">{{ cartStore.editingOrderId ? 'Изменить заказ' : 'Оформить заказ' }}</span>
            <OneNumberFlow
              class="qnav__checkout-sum"
              :value="cartTotal"
              :format="cartAmountFormat"
              :trend="0"
              :plugins="[continuous]"
              suffix=" BYN"
              :transform-timing="{ duration: 550, easing: 'ease-out' }"
              :spin-timing="{ duration: 550, easing: 'ease-out' }"
            />
          </button>
        </div>
      </div>
    </div>

    <!-- Дорожка-карусель: viewport прячет горизонтальный скролл
         страниц, чтобы страница карусели не выезжала за панель. -->
    <div v-if="!checkoutOnly" class="qnav__viewport" data-no-swipe-back>
      <div
        class="qnav__track"
        :class="{ 'qnav__track--teasing': teasing && teasingAnimating }"
        :style="{ transform: `translateX(calc(${-page * 100}% + ${dragOffset}px))` }"
      >
        <div
          v-for="(chunk, pageIndex) in pages"
          :key="`page-${pageIndex}`"
          class="qnav__page"
        >
          <button
            v-for="cat in chunk"
            :key="cat.slug"
            type="button"
            class="qnav__category"
            :class="{ 'qnav__category--active': isActive(cat.slug) }"
            :data-wide="cat.wideIcon ? 'true' : undefined"
            :aria-label="cat.name"
            @click="select(cat)"
          >
            <span class="qnav__icon-pair" aria-hidden="true">
              <img class="qnav__icon-3d" :src="cat.icon" alt="" loading="lazy" decoding="async" />
            </span>
            <span class="qnav__label">{{ cat.name }}</span>
            <!-- Красная заливка активной категории. -->
            <span class="qnav__fill" aria-hidden="true"></span>
          </button>
        </div>
      </div>
    </div>

    <!-- Точки-индикаторы страниц. -->
    <div v-if="!checkoutOnly" class="qnav__dots" aria-hidden="true">
      <span
        v-for="(chunk, pageIndex) in pages"
        :key="`dot-${pageIndex}`"
        class="qnav__dot"
        :class="{ 'qnav__dot--active': pageIndex === page }"
      ></span>
    </div>
  </nav>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useCartStore } from "@/stores/cart";
import NumberFlow, { continuous } from "@number-flow/vue";


/* Имя с префиксом: в шаблоне NumberFlow соседствует с одноимённым
   компонентом ниже, и без псевдонима терялась бы ясность. */
const OneNumberFlow = NumberFlow;

/**
 * Быстрая навигация по категориям внутри «Наш ассортимент».
 *
 * Один ряд по 3 категории; вторая тройка (Одноразки, Снюс,
 * Кальянка) — свайпом: горизонтальная карирусель из двух страниц.
 * Подсказка справа — мерцающий градиент со стрелкой и лёгкий
 * «подёргивающийся» сдвиг дорожки; после первого свайпа исчезает.
 * Активная категория — красный градиент, иконка «загорается»,
 * заливка перетекает от покинутой категории к выбранной; свайп —
 * следующий экран категорий.
 */

interface QuickNavItem {
  slug: string;
  name: string;
  icon: string;
  /** Широкая иконка (снюс) занимает больше колонки кнопки. */
  wideIcon?: boolean;
}

/** Разделы по реальным slug каталога (демо-названия сохранены).
 *  Порядок: снюс на первой странице (третья кнопка), устройства
 *  открываются свайпом на второй. */
const items: QuickNavItem[] = [
  { slug: "zhidkosti", name: "Жидкости", icon: "/quicknav/liquids-icon.png" },
  { slug: "rashodniki", name: "Расходники", icon: "/quicknav/rashodniki-icon.png" },
  { slug: "snyus-i-plastiny", name: "Снюс", icon: "/quicknav/snus-icon.png", wideIcon: true },
  { slug: "odnorazki", name: "Одноразки", icon: "/quicknav/disposable-icon.png" },
  { slug: "ustrojstva", name: "Устройства", icon: "/quicknav/ustrojstva-icon.png" },
  { slug: "kalyanka", name: "Кальянка", icon: "/quicknav/hookah-icon.png" },
];

const PER_PAGE = 3;

/** Две страницы по три категории. */
const pages = computed<QuickNavItem[][]>(() => {
  const result: QuickNavItem[][] = [];
  for (let i = 0; i < items.length; i += PER_PAGE) {
    result.push(items.slice(i, i + PER_PAGE));
  }
  return result;
});

withDefaults(defineProps<{ strengthTier?: string | null; topActive?: boolean; topLoading?: boolean; discountActive?: boolean; discountCount?: number; categorySlug?: string; checkoutOnly?: boolean }>(), { strengthTier: "", topActive: false, topLoading: false, discountActive: false, discountCount: 0, categorySlug: "", checkoutOnly: false });

const emit = defineEmits<{
  (e: "update:strengthTier", value: string): void;
  (e: "update:topActive", value: boolean): void;
  (e: "update:discountActive", value: boolean): void;
  (e: "select", slug: string): void;
}>();

const route = useRoute();
const router = useRouter();

/** Текущая страница карусели (0 — первая тройка, 1 — вторая). */
const page = ref(0);
const hasMore = computed(() => pages.value.length > 1);

/** Показывать подсказку «есть ещё»: до первого свайпа. */
const teasing = ref(true);

/* ===== Горизонтальный свайп ===== */
const navRef = ref<HTMLElement | null>(null);
const isDragging = ref(false);
const dragStartX = ref(0);
const dragOffset = ref(0);
/** Порог свайпа: короткий жест уже листает страницу. */
const SWIPE_THRESHOLD = 40;
let suppressClick = false;

function onPointerDown(event: PointerEvent) {
  // Только горизонтальный жест: вертикальный скролл страницы
  // не должен блокироваться панелью.
  if (!(event.target as Element).closest(".qnav__viewport")) return;
  isDragging.value = false;
  dragStartX.value = event.clientX;
  dragOffset.value = 0;
}

function onPointerMove(event: PointerEvent) {
  if (dragStartX.value === 0) return;
  const dx = event.clientX - dragStartX.value;
  // Начинаем перетаскивание только при выраженном горизонтальном
  // движении — иначе это тап или вертикальный скролл.
  if (!isDragging.value && Math.abs(dx) < 10) return;
  // Первый реальный драг гасит подсказку навсегда: tease-анимация
  // крутит transform дорожки и перебивает inline-переход страниц
  // (первый свайп выглядел мгновенным/дёрганым).
  if (isDragging.value === false && teasingAnimating.value) {
    teasingAnimating.value = false;
  }
  isDragging.value = true;

  // Резиновые края: за пределами первой/последней страницы
  // движение встречает сопротивление.
  const canGoLeft = page.value > 0;
  const canGoRight = page.value < pages.value.length - 1;
  if ((!canGoLeft && dx > 0) || (!canGoRight && dx < 0)) {
    dragOffset.value = dx * 0.25;
  } else {
    dragOffset.value = dx;
  }
}

function onPointerUp(event: PointerEvent) {
  if (!isDragging.value) {
    dragStartX.value = 0;
    return;
  }
  const dx = event.clientX - dragStartX.value;
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 0);
  isDragging.value = false;
  dragOffset.value = 0;
  dragStartX.value = 0;

  if (dx <= -SWIPE_THRESHOLD && page.value < pages.value.length - 1) {
    page.value++;
    teasing.value = false;
    haptic();
  } else if (dx >= SWIPE_THRESHOLD && page.value > 0) {
    page.value--;
    haptic();
  }
}

/** Свайп вернул активную категорию на экран? Активная категория
 *  всегда держится на видимой странице. */
watch(
  () => route.params.slug,
  (slug) => {
    const idx = items.findIndex((item) => item.slug === slug);
    if (idx >= 0) {
      const targetPage = Math.floor(idx / PER_PAGE);
      if (targetPage !== page.value) {
        page.value = targetPage;
        teasing.value = false;
      }
    }
  },
  { immediate: true },
);

const hasActive = computed(() => items.some((item) => isActive(item.slug)));

function isActive(slug: string): boolean {
  return route.params.slug === slug;
}

/** Выбор категории: переключаем маршрут, заливка активной категории
 *  включается сразу — без перетекания и летящей капсулы. */
/* ===== Строка «Оформить заказ» ===== */

const cartStore = useCartStore();

const cartItemsCount = computed(() => cartStore.totalItems);
const hasCartItems = computed(() => cartItemsCount.value > 0);

/** Сумма числом: прокрутку цифр делает NumberFlow. */
const cartTotal = computed(() => cartStore.totalAmount);

/** Формат приложения: без группировки тысяч, копейки до двух знаков. */
const cartAmountFormat = {
  useGrouping: false,
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
};

/** Подпись для скринридера: сумму берём в том же формате. */
const checkoutAriaLabel = computed(() => {
  if (cartStore.editingOrderId) return "Изменить заказ";
  const total = new Intl.NumberFormat("ru-RU", cartAmountFormat).format(cartTotal.value);
  return `Открыть корзину: ${cartItemsCount.value} шт., ${total} BYN`;
});

/** Открывает существующую корзину — отдельного экрана не заводим. */
function openCart(event: MouseEvent) {
  haptic();
  const button = event.currentTarget;
  if (!(button instanceof HTMLElement)) {
    router.push("/checkout");
    return;
  }
  const { left, top, width, height } = button.getBoundingClientRect();
  router.push({
    path: "/checkout",
    state: { rezonanceCheckoutOrigin: { left, top, width, height } },
  });
}

/**
 * Отдаёт высоту панели наружу: каталог резервирует столько места
 * снизу, чтобы последний товар прокручивался выше доки.
 */
let lastPublishedHeight = -1;
let heightPublishTimer: ReturnType<typeof setTimeout> | null = null;

function publishHeight() {
  const el = navRef.value;
  if (!el) return;
  const box = el.getBoundingClientRect();
  const safeArea = Math.max(8, window.innerHeight - box.bottom);
  const nextHeight = Math.round(box.height + safeArea);
  if (Math.abs(nextHeight - lastPublishedHeight) < 2) return;
  lastPublishedHeight = nextHeight;
  document.documentElement.style.setProperty("--nav-cart-height", `${nextHeight}px`);
}

function schedulePublishHeight() {
  if (heightPublishTimer !== null) {
    clearTimeout(heightPublishTimer);
  }
  // Коалесцируем пересчёт во время 110мс transition панели фильтров,
  // чтобы не дёргать CSS-переменную на :root каждый кадр анимации смены вкладки.
  heightPublishTimer = setTimeout(() => {
    heightPublishTimer = null;
    publishHeight();
  }, 130);
}

let heightObserver: ResizeObserver | null = null;

function select(cat: QuickNavItem) {
  if (suppressClick) { suppressClick = false; return; }
  haptic();
  // Любое взаимодействие с панелью гасит подсказку: tease-анимация
  // перебивает transform дорожки и ломает переход свайпа.
  teasing.value = false;
  teasingAnimating.value = false;

  // Повторная активация той же категории — только хаптика, без
  // перезагрузки контента.
  if (isActive(cat.slug)) {
    return;
  }

  emit("select", cat.slug);
  router.replace({ name: "category", params: { slug: cat.slug } });
}

/** Мягкая хаптика как в демо (platform-conditional). */
function haptic() {
  try {
    const tg = window.Telegram?.WebApp;
    if (tg?.platform && tg.platform !== "unknown" && tg.isVersionAtLeast?.("6.1")) {
      tg.HapticFeedback?.impactOccurred("soft");
    }
  } catch {
    /* нет Telegram — без хаптики */
  }
}

// Подсказка-дёргание: через 1.2 с после монтирования панель
// слегка «дёргается», намекая на свайп (класс навешивается на
// дорожку вместе с мерцающим градиентом справа).
const teasingAnimating = ref(false);

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

const timeoutHandles: ReturnType<typeof setTimeout>[] = [];

onMounted(() => {
  const timer = setTimeout(() => {
    if (!teasing.value || !hasMore.value) return;
    if (prefersReducedMotion()) return;
    teasingAnimating.value = true;
  }, 1200);
  timeoutHandles.push(timer);

  publishHeight();
  if (typeof ResizeObserver !== "undefined" && navRef.value) {
    heightObserver = new ResizeObserver(schedulePublishHeight);
    heightObserver.observe(navRef.value);
  }
});

onBeforeUnmount(() => {
  timeoutHandles.forEach(clearTimeout);
  if (heightPublishTimer !== null) {
    clearTimeout(heightPublishTimer);
    heightPublishTimer = null;
  }
  heightObserver?.disconnect();
  heightObserver = null;
});
</script>

<style scoped>
.qnav {
  position: relative;
  width: 100%;
  max-width: 414px;
  margin: 0 auto;
  /* Верхний отступ задаёт строка «Оформить заказ», когда она видна;
     панель без неё остаётся компактной. */
  padding: 0 8px;
  background: var(--customer-surface, #ffffff);
  border-radius: 25px;
  /* Визуальное отделение от контента: тень сверху панели. */
  box-shadow:
    0 -3px 12px rgba(23, 34, 58, 0.06),
    0 -8px 24px rgba(23, 34, 58, 0.08),
    0 2px 10px rgba(23, 34, 58, 0.04);
  /* Частицы взрыва летят выше панели — не обрезаем.
     Скролл карусели ограничен отдельной обёрткой дорожки. */
  overflow: visible;
  /* Свайп-карусель: тапы по кнопкам не должны выделять текст. */
  touch-action: pan-y;
  user-select: none;
  -webkit-user-select: none;
  transition: opacity 0.28s ease, transform 0.36s cubic-bezier(0.22, 0.68, 0.22, 1);
}

.qnav--checkout-only {
  padding: 0;
  background: transparent;
  box-shadow: none;
}

.qnav--checkout-only .qnav__checkout-inner {
  padding: 0;
}

.qnav--checkout-only-hidden {
  opacity: 0;
  pointer-events: none;
  transform: translateY(16px);
}

/* Обёртка дорожки: маскирует горизонтальный скролл страниц,
   Плюс внешний вид панели (тень, скругление). */
/* ===== Строка «Оформить заказ» =====
   Раскрывается по высоте строкой грида 0fr → 1fr: высота считается
   сама, а transition идёт плавно. display:none и visibility:hidden
   здесь не годятся — они обрывают скрытие мгновенно. */
.qnav__checkout {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.48s cubic-bezier(0.22, 0.68, 0.22, 1);
}

.qnav__checkout--open {
  grid-template-rows: 1fr;
}

.qnav__checkout-clip {
  min-height: 0;
  overflow: hidden;
}

/* visibility обязательна: одного opacity: 0 мало — прозрачный блок
   остаётся в потоке и перекрывает ряд категорий под собой. Скрытие
   идёт с задержкой 0.48s, чтобы не оборвать анимацию ухода. */
.qnav__checkout-inner {
  padding: 6px 2px 0;
  opacity: 0;
  transform: translateY(12px);
  visibility: hidden;
  pointer-events: none;
  transition:
    transform 0.48s cubic-bezier(0.22, 0.68, 0.22, 1),
    opacity 0.28s ease,
    visibility 0s linear 0.48s;
}

.qnav__checkout--open .qnav__checkout-inner {
  opacity: 1;
  transform: translateY(0);
  visibility: visible;
  pointer-events: auto;
  /* visibility включается мгновенно (0s без задержки): иначе она
     ждала бы конца анимации и строка появлялась поздно. */
  transition:
    transform 0.48s cubic-bezier(0.22, 0.68, 0.22, 1),
    opacity 0.32s ease 0.05s,
    visibility 0s;
}

.qnav__checkout-button {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) max-content;
  align-items: center;
  gap: 8px;
  width: 100%;
  max-width: 100%;
  height: 49px;
  padding: 0 13px;
  border: 0;
  appearance: none;
  border-radius: 17px;
  background: linear-gradient(106.76deg, #0076CB -2.64%, #0764D9 48%, #164BC7 100%);
  color: #ffffff;
  text-align: left;
  cursor: pointer;
}

.qnav__checkout-button--editing {
  background: linear-gradient(106deg, #4a4b52, #24252a);
  box-shadow: 0 5px 16px #24252a24;
}

.qnav__checkout-button--editing .qnav__cart-count {
  color: #303234;
}

.qnav__cart-symbol {
  display: flex;
  align-items: center;
  gap: 4px;
}

.qnav__cart-symbol svg {
  width: 21px;
  height: 21px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.qnav__cart-count {
  display: grid;
  place-items: center;
  min-width: 16px;
  height: 16px;
  padding: 0 3px;
  background: #ffffff;
  color: #075BCB;
  border-radius: 20px;
  font-family: "Montserrat", sans-serif;
  font-size: 10px;
  font-weight: 700;
  /* Число подпрыгивает при каждом изменении: :key заставляет Vue
     пересоздать элемент, и анимация проигрывается заново. */
  animation: qnav-count-pop 0.42s cubic-bezier(0.22, 0.68, 0.22, 1);
}

@keyframes qnav-count-pop {
  0% {
    transform: scale(0.72);
    opacity: 0.4;
  }
  55% {
    transform: scale(1.18);
    opacity: 1;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .qnav__cart-count {
    animation: none;
  }
}

.qnav__checkout-label {
  min-width: 0;
  font-family: "Montserrat", sans-serif;
  font-size: 13px;
  font-weight: 650;
  white-space: nowrap;
}

/* Сумма прижата к правому краю и не сжимается: на узком экране она
   должна помещаться внутри кнопки, а не выдавливать подпись. */
.qnav__checkout-sum {
  justify-self: end;
  min-width: 0;
  text-align: right;
  font-family: "Montserrat", sans-serif;
  font-size: 16px;
  font-weight: 700;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* Числа прокручиваются: разряды не должны прыгать по ширине. */
.qnav__checkout-sum::part(integer),
.qnav__checkout-sum::part(fraction) {
  font-variant-numeric: tabular-nums;
}

@media (prefers-reduced-motion: reduce) {
  .qnav__checkout,
  .qnav__checkout-inner {
    transition: none;
  }
}

.qnav__viewport {
  touch-action: none;
  overflow: clip;
  position: relative;
  padding: 6px 0 4px;
}

/* ===== Карусельная дорожка ===== */
.qnav__track {
  display: flex;
  /* Плавный переход между страницами; при драге — мгновенно,
     движение ведёт палец (transition отключается классом). */
  transition: transform 0.32s cubic-bezier(0.2, 0.65, 0.3, 1);
}

.qnav--dragging .qnav__track {
  transition: none;
}

.qnav__page {
  clip-path: inset(-6px 0 -4px 0);
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px 3px;
  flex: 0 0 100%;
  min-width: 0;
}

.qnav__category {
  position: relative;
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr);
  align-items: center;
  justify-content: start;
  gap: 5px;
  height: 48px;
  padding: 6px 5px;
  border: 0;
  appearance: none;
  border-radius: 16px;
  min-width: 0;
  background: transparent;
  color: #303234;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: background 0.15s, color 0.15s;
  overflow: visible;
}

.qnav__category:active {
  background: #f5f5f7;
}

.qnav__category:focus-visible {
  outline: 2px solid #e40009;
  outline-offset: 2px;
}

.qnav__label {
  text-align: left;
  font-family: "Montserrat", sans-serif;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  letter-spacing: -0.25px;
}

/* 3D-иконка: в покое цветная, у активной — «белая раскалённая»
   (grayscale + brightness), лёгкий рост и световой ореол. */
.qnav__icon-pair {
  position: relative;
  display: block;
  /* 30x40 — размер иконки из референса. */
  width: 30px;
  height: 40px;
  font-size: 0;
  line-height: 0;
  isolation: isolate;
}

.qnav__icon-3d {
  position: absolute;
  inset: 5%;
  width: 90%;
  height: 90%;
  object-fit: contain;
  transition: filter 0.25s ease, transform 0.25s ease;
}

/* ===== Активная категория: заливка =====
   Красный градиент в подложке .qnav__fill: она лежит под иконкой и
   подписью, поэтому цвет текста меняется независимо от заливки. */
.qnav__category {
  /* isolation создаёт контекст наложения: без него заливка с
     z-index: -1 проваливается ЗА категорию, за дорожку и за весь док —
     и при сдвиге ряда вылезает наружу пятном поверх соседних блоков. */
  isolation: isolate;
}

.qnav__category--active {
  color: #fff;
}

.qnav__fill {
  position: absolute;
  z-index: 0;
  inset: 0;
  border-radius: 16px;
  background: var(--customer-red-gradient);
  opacity: 0;
  pointer-events: none;
}

.qnav__category--active .qnav__fill {
  opacity: 1;
}

/* Текст и иконка — над заливкой. */
.qnav__icon-pair,
.qnav__label {
  position: relative;
  z-index: 1;
}

/* Активная категория: красная заливка и подсвеченная иконка
   включаются сразу при переключении, без анимации перетекания. */
.qnav__category--active .qnav__icon-3d {
  filter: grayscale(1) brightness(2.6) contrast(0.65) drop-shadow(0 0 2px rgba(255, 255, 255, 0.7));
}

/* Световой ореол вокруг активной иконки — мягкая пульсация.
   Ореол лежит пол слоем иконки, но внутри её рамки: отрицательный
   z-index без контекста у родителя уводил его за всю панель. */
.qnav__category--active .qnav__icon-pair::after {
  content: "";
  position: absolute;
  z-index: 0;
  inset: 4px 0;
  border-radius: 50%;
  background: radial-gradient(ellipse, rgba(255, 255, 255, 0.33) 0%, rgba(255, 255, 255, 0.1) 42%, transparent 72%);
  opacity: 0.65;
  animation: qnav-icon-light 2.8s ease-in-out infinite;
  pointer-events: none;
}

@keyframes qnav-icon-light {
  0%,
  100% {
    opacity: 0.35;
    transform: scale(0.9);
  }
  50% {
    opacity: 0.8;
    transform: scale(1.22);
  }
}

/* Снюс-иконка шире остальных (как в демо). */
.qnav__category[data-wide] {
  grid-template-columns: 38px minmax(0, 1fr);
}

.qnav__category[data-wide] .qnav__icon-pair {
  /* Совпадает с колонкой 38px: иконка и ореол стоят по одной оси. */
  width: 38px;
}

/* Лёгкий «дёргающийся» сдвиг дорожки — подсказка, что ряд
   листается. Волна с паузой, работает вместе с мерцанием. */
.qnav__track--teasing {
  animation: qnav-tease 2.4s ease-in-out infinite;
}

@keyframes qnav-tease {
  0%,
  12%,
  70%,
  100% {
    transform: translateX(0);
  }
  22% {
    transform: translateX(12px);
  }
  32% {
    transform: translateX(0);
  }
  42% {
    transform: translateX(10px);
  }
  55% {
    transform: translateX(0);
  }
}

/* ===== Точки-индикаторы страниц ===== */
/* Точки: блок фиксированной высоты 16px, точки по его центру —
   как .pager в референсе. Отступ сверху задаёт сам блок, а не
   внешний margin: иначе точки уезжают вниз. */
.qnav__dots {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 16px;
}

.qnav__dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #d5d9e0;
  transition:
    width 0.25s ease,
    background 0.25s ease;
}

.qnav__dot--active {
  width: 14px;
  border-radius: 999px;
  background: #ff0505;
}

/* ===== Компактная раскладка на узких экранах ===== */
@media (max-width: 360px) {
  .qnav {
    padding: 0 5px 6px;
  }

  .qnav__page {
    gap: 6px 2px;
  }

  .qnav__category {
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 4px;
    padding: 6px 3px;
    height: 48px;
  }

  .qnav__category[data-wide] {
    grid-template-columns: 30px minmax(0, 1fr);
  }

  .qnav__category[data-wide] .qnav__icon-pair {
    width: 30px;
  }

  .qnav__icon-pair {
    width: 20px;
    height: 32px;
  }

  .qnav__label {
    font-size: 10.5px;
    letter-spacing: -0.3px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .qnav__track {
    transition: none;
  }

  .qnav__category,
  .qnav__icon-3d {
    transition: none;
  }

  /* Заливка появляется сразу — движения у неё нет. */
  .qnav__category--active .qnav__fill {
    transition: none;
  }

  .qnav__category--active .qnav__icon-pair::after {
    animation: none;
  }

  .qnav__track--teasing {
    animation: none;
  }
}
.filter-control{position:relative;display:flex;align-items:center;justify-content:center;gap:5px;min-width:0;height:36px;border:0;border-radius:12px;color:#303234;background:#f5f5f7;font:600 11px Montserrat,sans-serif;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;white-space:nowrap;transition:background .16s,color .16s,box-shadow .16s;}
.filter-control .f-icon{display:block;width:16px;height:16px;flex:0 0 16px;}
.filter-control .f-chevron{width:11px;height:11px;flex-basis:11px;}
.filter-control input{position:absolute;width:1px;height:1px;opacity:0;clip-path:inset(50%);overflow:hidden;margin:0;}
.filter-control.strength{padding:0 5px;}
.filter-control.strength select{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;z-index:2;cursor:pointer;font:inherit;}
.strength>.f-icon,.strength>.strength-label{pointer-events:none;}
.strength-label{min-width:0;overflow:hidden;text-overflow:ellipsis;line-height:1.2;}
.strength-label::before{content:"Крепость";}
.strength:has(option[value="light"]:checked) .strength-label::before{content:"Лёгкая";}
.strength:has(option[value="strong"]:checked) .strength-label::before{content:"Крепкая";}
.strength:has(option[value="very_strong"]:checked) .strength-label::before{content:"Очень крепкая";}
.filter-control:has(input:checked),.filter-control:has(select:valid){background:var(--customer-red-gradient);color:white;box-shadow:inset 0 0 0 1px #e10b0b38;}
.filter-control:has(:focus-visible){outline:2px solid #e10b0b;outline-offset:2px;}
@media(max-width:360px){.filter-row{gap:5px;}
.filter-control{gap:3px;font-size:10px;}
.filter-control .f-icon{width:14px;height:14px;flex-basis:14px;}
.filter-control .f-chevron{width:10px;height:10px;flex-basis:10px;}
.filter-control.strength{padding:0 3px;}}
@media(prefers-reduced-motion:reduce){.filter-control{transition:none;}}
.category-state{position:absolute;width:1px;height:1px;opacity:0;clip-path:inset(50%);overflow:hidden;margin:0;padding:0;}
.qnav__category:has(.category-state:focus-visible){outline:2px solid #e40009;outline-offset:2px;}
.qnav__category{touch-action:manipulation;}
.filter-variant{display:grid;grid-template-rows:1fr;padding:0 2px;transition:grid-template-rows 110ms cubic-bezier(.22,.72,.24,1);}
.filter-clip{min-height:0;overflow:hidden;}
.filter-row{--fg:7px;position:relative;display:block;height:48px;contain:layout paint;}
.filter-control{position:absolute;top:12px;left:var(--fx);width:var(--fw);height:36px;opacity:1;visibility:visible;transform:translateY(0) scale(1);transition:left 110ms cubic-bezier(.22,.72,.24,1),width 110ms cubic-bezier(.22,.72,.24,1),opacity 90ms ease,transform 100ms cubic-bezier(.22,.72,.24,1),visibility 0s,background .1s,color .1s,box-shadow .1s;}
.filter-control.strength{--fx:0%;--fw:calc((100% - 2 * var(--fg)) * .421875);}
.filter-control.discount{--fx:calc((100% - 2 * var(--fg)) * .421875 + var(--fg));--fw:calc((100% - 2 * var(--fg)) * .3125);}
.filter-control.top{--fx:calc((100% - 2 * var(--fg)) * .734375 + 2 * var(--fg));--fw:calc((100% - 2 * var(--fg)) * .265625);}
.qnav:is([data-category="snyus-i-plastiny"],[data-category="odnorazki"],[data-category="ustrojstva"]) .filter-control.discount{--fx:0%;--fw:calc((100% - var(--fg)) / 2);}
.qnav:is([data-category="snyus-i-plastiny"],[data-category="odnorazki"],[data-category="ustrojstva"]) .filter-control.top{--fx:calc((100% + var(--fg)) / 2);--fw:calc((100% - var(--fg)) / 2);}
.qnav[data-category="kalyanka"] .filter-control.discount{--fx:0%;--fw:100%;}
.qnav[data-discounts="false"][data-category="zhidkosti"] .filter-control.strength{--fx:0%;--fw:calc((100% - var(--fg)) * .56);}
.qnav[data-discounts="false"][data-category="zhidkosti"] .filter-control.top{--fx:calc((100% - var(--fg)) * .56 + var(--fg));--fw:calc((100% - var(--fg)) * .44);}
.qnav[data-discounts="false"]:is([data-category="snyus-i-plastiny"],[data-category="odnorazki"],[data-category="ustrojstva"]) .filter-control.top{--fx:0%;--fw:100%;}
.qnav[data-category="rashodniki"] .filter-variant,
.qnav[data-discounts="false"][data-category="kalyanka"] .filter-variant{grid-template-rows:0fr;}
.qnav[data-category="rashodniki"] .filter-control,
.qnav:is([data-category="snyus-i-plastiny"],[data-category="odnorazki"],[data-category="ustrojstva"]) .filter-control.strength,
.qnav[data-category="kalyanka"] .filter-control:not(.discount),
.qnav[data-discounts="false"] .filter-control.discount{opacity:0;transform:translateY(8px) scale(.94);visibility:hidden;pointer-events:none;transition:left 110ms cubic-bezier(.22,.72,.24,1),width 110ms cubic-bezier(.22,.72,.24,1),opacity 80ms ease,transform 90ms ease,visibility 0s linear 80ms,background .1s,color .1s,box-shadow .1s;}
.qnav[data-category="rashodniki"] .filter-clip,
.qnav[data-discounts="false"][data-category="kalyanka"] .filter-clip{pointer-events:none;}
@media(max-width:360px){.filter-row{--fg:5px;}}
@media(prefers-reduced-motion:reduce){.filter-variant,.filter-control,.qnav[data-category] .filter-control{transition:none!important;}}
.discount-count{display:inline-grid;place-items:center;flex:0 0 16px;width:16px;height:16px;border-radius:50%;background:#e10b0b;color:#fff;font:700 9px/1 Montserrat,sans-serif;font-variant-numeric:tabular-nums;transition:background .16s,color .16s;}

.filter-control.discount:has(input:checked) .discount-count{background:#fff;color:#d50b0a;}
@media(max-width:360px){.discount-count{flex-basis:15px;width:15px;height:15px;}}

</style>



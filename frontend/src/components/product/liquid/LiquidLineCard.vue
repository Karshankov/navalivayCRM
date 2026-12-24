<template>
  <div
    ref="cardRef"
    class="liquid-line-card"
    :class="{
      expanded,
      'liquid-line-card--unavailable': unavailable,
      // Хост эффекта: карточка обрезает градиент по своим скруглениям.
      'has-new-ribbon': isNew && showPromoBadges,
    }"
  >
    <!-- Эффект «Новинка»: накрывает карточку градиентом с надписью.
         Класс is-viewed останавливает анимацию, когда линейку открыли. -->
    <span
      v-if="isNew && showPromoBadges"
      class="nvl-effect"
      :class="{ 'is-viewed': newArrivalViewed, 'is-offscreen': !isCardInView }"
      aria-hidden="true"
    >
      <span class="nvl-word">НОВИНКА</span>
    </span>
    <span v-if="topRank && showPromoBadges" class="liquid-line-top-rank">#{{ topRank }}</span>
    <div class="liquid-line-header" @pointerdown="onHeaderPointerDown" @click="toggle">
      <div class="liquid-line-main">
        <!-- Область фото: своя ширина, обрезка по её границам. -->
        <div class="liquid-line-art">
          <div class="liquid-line-crop">
            <ImageFade
              :key="coverUrl"
              :src="coverUrl ?? null"
              :alt="title"
              :slot-width="88"
              :slot-height="104"
              :zoom="coverZoom != null ? coverZoom / 100 : undefined"
              :shift-x="coverShift ?? undefined"
              :shift-y="coverOffsetY ?? undefined"
              :manual="coverManual === true"
              :defer-offscreen="deferCover"
            />
          </div>
          <DiscountBadge v-if="hasDiscount && showPromoBadges" class="liquid-line-discount" />
        </div>
        <div class="liquid-line-info">
          <h3 class="liquid-line-title">
            <button type="button" class="liquid-line-title-button" :aria-expanded="expanded">
              {{ title }}
            </button>
          </h3>
          <!-- Линейка закончилась: серая карточка + пометка (избранное). -->
          <p v-if="unavailable" class="liquid-line-unavailable" role="status">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.6"/>
              <path d="M8 4.8V8.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
              <circle cx="8" cy="11" r="0.9" fill="currentColor"/>
            </svg>
            Нет в наличии
          </p>
          <!-- У родительской линейки вместо крепости — сколько внутри
               линеек: строка стоит на том же месте и тем же шрифтом,
               поэтому карточки выглядят однородно. -->
          <p v-if="childrenCountLabel" class="liquid-line-meta liquid-line-count">
            {{ childrenCountLabel }}
          </p>
          <p v-else-if="metaText" class="liquid-line-meta">{{ metaText }}</p>
          <div class="liquid-line-actions">
            <ReviewRatingLink
              v-if="showReviewSummary"
              :ready="reviewsLoaded"
              :count="reviewCount"
              :average-rating="averageRating"
              :mode="reviewDisplayMode"
              compact
              @click="openReviewsModal"
            />
            <FavoriteGroupHeart
              v-if="!subgroups?.length || favoritesStore.isGroupDirectlyFavorite(groupId)"
              :group-id="groupId"
              :preview="coverPreview"
            />
          </div>
        </div>
      </div>
      <!-- Справа цена и стрелка без круга. Круглая кнопка была нужна,
           когда места не занимала цена; теперь её место занято. -->
      <div class="liquid-line-side">
        <span v-if="groupPriceLabel" class="liquid-line-price">
          <b class="liquid-line-price__amount">{{ groupPriceLabel }}</b>
          <small class="liquid-line-price__currency">BYN</small>
        </span>
        <ChevronDownIcon class="liquid-line-chevron" :class="{ expanded }" aria-hidden="true" />
      </div>
    </div>

    <!-- Пометка значимости: под шапкой линейки, вне кликабельного заголовка —
        своя кнопка «Подробнее» не сворачивает линейку. -->
    <div v-if="mark && showPromoBadges" class="liquid-line-mark-wrapper">
      <SignificanceMark :mark="mark" />
    </div>

    <Transition v-if="hasMountedBody && hasBodyContent" v-bind="catalogExpandTransition" appear>
      <div
        v-show="expanded"
        class="liquid-line-body-wrapper catalog-expand-panel"
      >
        <div class="liquid-line-body catalog-expand-content">
          <!-- Подлинейки (товары с вариантами) - новый дизайн -->
          <div v-if="productsWithVariants.length" class="liquid-sublines">
            <div
              v-for="(product, subIdx) in productsWithVariants"
              :key="product.id"
              class="liquid-subline-card"
              :style="{ '--i': Math.min(subIdx, 8) }"
            >
            <!-- Разделитель сверху -->
            <div class="liquid-subline-divider"></div>

            <!-- Заголовок подлинейки -->
            <div
              class="liquid-subline-header"
              @click="toggleVariantProductExpansion(product.id)"
            >
              <!-- Область фото вкуса: та же схема, что у линейки. -->
              <div class="liquid-flavour-art">
                <ImageFade :src="getProductImage(product)" :alt="product.title" :slot-width="64" :slot-height="78" />
              </div>
              <div class="liquid-subline-info">
                <h4 class="liquid-subline-title">{{ product.title }}</h4>
                <p v-if="product.variant" class="liquid-subline-description">
                  {{ product.variant }}
                </p>
                <p class="liquid-subline-price">
                  {{ formatPrice(product.priceRub) }} BYN
                </p>
              </div>
              <button
                type="button"
                class="liquid-subline-toggle"
                :class="{ expanded: isVariantProductExpanded(product.id) }"
                @click.stop="toggleVariantProductExpansion(product.id)"
                aria-label="Переключить подлинейку"
              >
                <ChevronDownIcon class="liquid-subline-toggle-icon" />
              </button>
            </div>

            <!-- Раскрытый список вариантов -->
            <Transition v-bind="catalogExpandTransition">
              <div
                v-if="isVariantProductExpanded(product.id)"
                class="liquid-variants-panel catalog-expand-panel"
              >
                <div class="liquid-variants-list catalog-expand-content">
                  <div
                    v-for="variant in getInStockVariants(product)"
                    :key="variant.id ?? variant.name"
                    class="liquid-variant-row"
                  >
                    <!-- Круглое превью варианта: colorImage если режим "картинка", иначе цвет -->
                    <div
                      class="liquid-variant-preview"
                      :style="getVariantColorStyle(variant)"
                    >
                      <!-- Режим "картинка": показываем colorImage в кружочке -->
                      <img
                        v-if="isImageDisplayMode(variant) && variant.colorImage && !isImageFailed(variant.colorImage)"
                        :src="variant.colorImage"
                        :alt="variant.name"
                        class="liquid-variant-preview-img"
                        loading="lazy"
                        decoding="async"
                        @error="(e) => handleImageError(e, variant.colorImage!)"
                      />
                    </div>
                    <div class="liquid-variant-info">
                      <!-- Название варианта - всегда черным текстом -->
                      <span class="liquid-variant-title">{{ variant.name }}</span>
                      <span v-if="shouldShowVariantPrice(variant, product)" class="liquid-variant-price">
                        <span v-if="!lotsStore.isAssembling && variant.oldPriceRub" class="liquid-price-old">{{ formatPrice(variant.oldPriceRub) }}</span>
                        {{ formatPrice(displayPriceOf(variant)) }} BYN
                        <span v-if="priceDropPercent(variant) > 0" class="liquid-price-drop">-{{ priceDropPercent(variant) }}%</span>
                      </span>
                      <!--
                        Кнопка "Как выглядит цвет" показывается ВСЕГДА когда есть изображение товара варианта
                        Независимо от режима отображения (цвет или картинка)
                      -->
                      <button
                        v-if="getVariantProductImage(variant) && !isImageFailed(getVariantProductImage(variant)!)"
                        type="button"
                        class="liquid-variant-color-link"
                        @click.stop="openColorPreview(variant)"
                      >
                        Как выглядит цвет
                      </button>
                    </div>
                    <div class="liquid-variant-actions" :class="{ 'has-quantity': (variant.id ? getVariantQuantity(variant.id) : 0) > 0 }">
                      <div class="liquid-qty-reveal" :inert="(variant.id ? getVariantQuantity(variant.id) : 0) === 0">
                        <div class="liquid-qty-reveal-inner">
                          <button
                          type="button"
                          class="liquid-qty-btn liquid-qty-btn-minus"
                          @click.stop="decrementVariantQuantity(product, variant, $event)"
                          aria-label="Убавить количество"
                          >
                          <svg class="liquid-qty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14" /></svg>
                          </button>
                          <span class="liquid-qty-field">{{ variant.id ? getVariantQuantity(variant.id) : 0 }}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        class="liquid-qty-btn liquid-qty-btn-plus"
                        :disabled="isVariantAtStockLimit(variant)"
                        @click.stop="handleVariantIncrement(product, variant, $event)"
                        :aria-label="(variant.id ? getVariantQuantity(variant.id) : 0) > 0 ? 'Добавить еще' : 'Добавить в корзину'"
                      >
                        <svg class="liquid-qty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </Transition>
          </div>
        </div>

        <!-- Обычные товары без вариантов -->
        <ul v-if="productsWithoutVariants.length" class="liquid-flavor-list">
          <li
            v-for="(product, flvIdx) in productsWithoutVariants"
            :key="product.id"
            class="liquid-flavor-row"
            :style="{ '--i': Math.min(flvIdx, 8) }"
          >
            <div class="liquid-flavor-info">
              <span class="liquid-flavor-title">{{ product.title }}</span>
              <span v-if="shouldShowFlavorPrice(product)" class="liquid-flavor-price">
                <span v-if="!lotsStore.isAssembling && product.oldPriceRub" class="liquid-price-old">{{ formatPrice(product.oldPriceRub) }}</span>
                {{ formatPrice(displayPriceOf(product)) }} BYN
                <span v-if="priceDropPercent(product) > 0" class="liquid-price-drop">-{{ priceDropPercent(product) }}%</span>
              </span>
            </div>
            <div class="liquid-flavor-actions" :class="{ 'has-quantity': (getQuantity(product.id)) > 0 }">
              <div class="liquid-qty-reveal" :inert="(getQuantity(product.id)) === 0">
                <div class="liquid-qty-reveal-inner">
                  <button
                  type="button"
                  class="liquid-qty-btn liquid-qty-btn-minus"
                  @click.stop="decrementQuantity(product, $event)"
                  aria-label="Убавить количество"
                  >
                  <svg class="liquid-qty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14" /></svg>
                  </button>
                  <span class="liquid-qty-field">{{ getQuantity(product.id) }}</span>
                </div>
              </div>
              <button
                type="button"
                class="liquid-qty-btn liquid-qty-btn-plus"
                :disabled="isAtStockLimit(product)"
                @click.stop="handleIncrement(product, $event)"
                :aria-label="(getQuantity(product.id)) > 0 ? 'Добавить еще' : 'Добавить в корзину'"
              >
                <svg class="liquid-qty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
              </button>
            </div>
          </li>
        </ul>
      </div>
    </div>
    </Transition>

    <!-- Модальное окно для просмотра цвета (ленивый монтаж только по запросу) -->
    <ColorPreviewModal
      v-if="hasOpenedColorPreview || colorPreviewOpen"
      :is-open="colorPreviewOpen"
      :image-url="colorPreviewImage"
      :title="colorPreviewTitle"
      @close="closeColorPreview"
    />

    <!-- Панель отзывов монтируется только если пользователь нажал на отзывы этой линейки -->
    <ReviewsFeedPanel
      v-if="hasOpenedReviewsModal || showReviewsModal"
      :open="showReviewsModal"
      :group-id="groupId"
      :heading="`О линейке «${title}»`"
      @close="showReviewsModal = false"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, nextTick, watch } from "vue";
import { getPreferredProductThumb, warmGroupImages } from "@/utils/prefetchStorefront";
import ReviewsFeedPanel from "@/components/reviews/ReviewsFeedPanel.vue";
import ReviewRatingLink from "@/components/reviews/ReviewRatingLink.vue";
import ImageFade from "@/components/product/ImageFade.vue";
import SignificanceMark from "@/components/product/SignificanceMark.vue";
import type { ProductMark } from "@/stores/catalog";
import { useCustomerOrders } from "@/composables/useCustomerOrders";
import {
  isParentGroupLine,
  shouldShowGroupReviewSummary,
} from "@/utils/groupReviewDisplay";
import { ChevronDownIcon } from "@heroicons/vue/24/outline";
import { useCartStore } from "@/stores/cart";
import { useLotsStore } from "@/stores/lots";
import { useFavoritesStore } from "@/stores/favorites";
import { useCartFlight } from "@/composables/useCartFlight";
import { catalogExpandTransition } from "@/composables/useCatalogExpandTransition";
import { useCatalogStore, type Product, type ProductVariant } from "@/stores/catalog";
import FavoriteGroupHeart from "@/components/product/FavoriteGroupHeart.vue";
import ColorPreviewModal from "@/components/product/ColorPreviewModal.vue";
import DiscountBadge from "@/components/product/DiscountBadge.vue";
import {
  discountPercent,
  getMaxBasePriceForProducts,
  getMinBasePriceForProducts,
  getMinPriceForProducts,
  hasDiscountInTree,
  isFullyDiscountedProduct,
  shouldShowPrice,
} from "@/components/product/groupPrice";

/**
 * Подлинейка приезжает целиком, вместе со своими товарами и вложенностью:
 * плашка скидки на родителе зажигается от того, что подешевело внутри.
 */
interface SubgroupInfo {
  id: string;
  name: string;
  slug?: string;
  productCount?: number;
  products?: Product[];
  children?: SubgroupInfo[];
}

const props = withDefaults(
  defineProps<{
    groupId: string;
    title: string;
    products: Product[];
    expanded: boolean;
    coverPreview?: boolean;
    coverImage?: string | null;
    fallbackImage?: string;
    subgroups?: SubgroupInfo[];
    badge?: string;
    badgeColor?: string;
    isNew?: boolean;
    metaLabel?: string | null;
    metaValue?: string | null;
    /** Расположение обложки из CRM: множитель масштаба в процентах. */
    coverZoom?: number | null;
    /** Сдвиг обложки вбок в процентах: минус влево, плюс вправо. */
    coverShift?: number | null;
    /** Сдвиг обложки по вертикали в процентах: минус вверх, плюс вниз. */
    coverOffsetY?: number | null;
    /** Кадр настроен руками в CRM: автоподбор не применяется. */
    coverManual?: boolean | null;
    topRank?: number | null;
    /** Пометка значимости линейки: ярлык в строке, рядом с отзывами. */
    mark?: ProductMark | null;
    /** Плашки «акционный/новинка/топ/социальный»: в избранном скрыты. */
    showPromoBadges?: boolean;
    /** Линейку уже открывали в этом посещении: эффект новинки не играет. */
    newArrivalViewed?: boolean;
    /** Линейка закончилась: серая карточка с пометкой (избранное). */
    unavailable?: boolean;
    /** Отложить загрузку обложки до приближения к экрану (для карточек ниже первого экрана). */
    deferCover?: boolean;
    /** Скрыть счётчик «Доступно N линеек» (например, в категории устройств). */
    hideChildrenCount?: boolean;
  }>(),
  {
    showPromoBadges: true,
    newArrivalViewed: false,
    unavailable: false,
    deferCover: false,
    hideChildrenCount: false,
  },
);

const emit = defineEmits<{
  (e: "toggle", groupId: string): void;
  (e: "prewarm"): void;
  (e: "showToast", message: string, type: "error" | "success" | "info"): void;
}>();

const RU_PRICE_FORMATTER = new Intl.NumberFormat("ru-RU");

const cartStore = useCartStore();
const lotsStore = useLotsStore();
const favoritesStore = useFavoritesStore();
const { addItemWithFlight, notifyArrivalFrom, eventSource } = useCartFlight();

const catalogStore = useCatalogStore();
const { fetchGroupReviewSummary, getCachedGroupReviewSummary } = useCustomerOrders();
const initialReviewSummary =
  props.coverPreview && !props.groupId
    ? { review_count: 0, average_rating: null }
    : getCachedGroupReviewSummary?.(props.groupId) ?? null;
const reviewCount = ref(initialReviewSummary?.review_count ?? 0);
const averageRating = ref<number | null>(initialReviewSummary?.average_rating ?? null);
const reviewsLoaded = ref(initialReviewSummary !== null);
const showReviewsModal = ref(false);
const hasOpenedReviewsModal = ref(false);
const hasOpenedColorPreview = ref(false);
const reviewTreeNode = computed(() => ({
  id: props.groupId,
  children: props.subgroups ?? [],
}));
const showReviewSummary = computed(() =>
  shouldShowGroupReviewSummary(reviewTreeNode.value),
);
const reviewDisplayMode = computed(() =>
  isParentGroupLine(reviewTreeNode.value) ? "parent" : "leaf",
);
const expandedVariantProducts = ref<Record<string, boolean>>({});
const failedImages = ref<Set<string>>(new Set());

const cardRef = ref<HTMLElement | null>(null);
const isCardInView = ref(true);
let ribbonObserver: IntersectionObserver | null = null;
const hasMountedBody = ref(props.expanded);

watch(
  () => props.expanded,
  (val) => {
    if (val) hasMountedBody.value = true;
  },
);

onBeforeUnmount(() => {
  if (ribbonObserver) {
    ribbonObserver.disconnect();
    ribbonObserver = null;
  }
});

// Разделение товаров на те, у которых есть варианты, и без них
const productsWithVariants = computed(() =>
  props.products.filter(
    (p) => p.hasVariants && p.variants && p.variants.length > 0,
  ),
);

const productsWithoutVariants = computed(() =>
  props.products.filter((p) => !p.hasVariants),
);

const hasBodyContent = computed(
  () => productsWithVariants.value.length > 0 || productsWithoutVariants.value.length > 0,
);

const coverUrl = computed(
  () => props.coverImage || catalogStore.getGroupImage(props.groupId) || props.fallbackImage,
);

/** Миниатюра для полёта: обложка этой линейки (не категории —
 *  fallback пропускаем, иначе полетит картинка раздела). */
const flyCover = computed(
  () => props.coverImage || catalogStore.getGroupImage(props.groupId) || null,
);
const discountedMinPrice = computed(() => getMinPriceForProducts(props.products));
const baseMinPrice = computed(() => getMinBasePriceForProducts(props.products));

/** Подешевела ли линейка целиком, а не отдельные её вкусы. */
const wholeLineDiscounted = computed(
  () =>
    props.products.length > 0 &&
    props.products.every((product) => isFullyDiscountedProduct(product)),
);

/**
 * Цена на обложке. Скидка на отдельный вкус её не трогает: остальные вкусы
 * продаются по-старому, и обложка обязана называть цену, по которой линейку
 * реально можно взять. Новую цену показываем, только когда подешевело всё.
 */
const groupMinPrice = computed(() =>
  !lotsStore.isAssembling && wholeLineDiscounted.value ? discountedMinPrice.value : baseMinPrice.value,
);

/**
 * Цена для блока справа: самая высокая в линейке.
 *
 * Вкусы продаются по разным ценам (у CATSWILL 9, 15 и 18), и минимум
 * здесь обещал бы цену, которой в линейке может не быть у половины
 * вкусов. Свою цену вкус называет сам в раскрытом списке.
 */
const groupPriceLabel = computed(() => {
  if (lotsStore.isCurrentStepGift) {
    return props.products.length > 0 ? "0" : null;
  }
  const price = getMaxBasePriceForProducts(props.products);
  return price === null ? null : formatPrice(price);
});

/**
 * «Доступно 5 линеек» — сколько вложенных у родительской.
 *
 * Родительская линейка товаров не продаёт: её место справа занято не
 * ценой, а этим счётчиком. Склонение по правилам русского: 1 линейка,
 * 2 линейки, 5 линеек.
 */
const childrenCountLabel = computed(() => {
  if (props.hideChildrenCount) return null;
  const count = props.subgroups?.length ?? 0;
  if (!count) return null;

  const lastTwo = count % 100;
  const last = count % 10;

  let word = "линеек";
  if (lastTwo < 11 || lastTwo > 14) {
    if (last === 1) word = "линейка";
    else if (last >= 2 && last <= 4) word = "линейки";
  }

  /* Заголовок согласуется с числом: «доступна 1 линейка» — единственное
     число и женский род, «доступно 2 линейки» — множественное. */
  const head = word === "линейка" ? "Доступна" : "Доступно";

  return `${head} ${count} ${word}`;
});

/*/** Плашка: показываем, пока скидка есть хоть где-то в линейке или внутри неё (вне сборки лота). */
const hasDiscount = computed(() =>
  !lotsStore.isAssembling && hasDiscountInTree({ products: props.products, children: props.subgroups }),
);

function displayPriceOf(item: { priceRub?: number | null; oldPriceRub?: number | null }): number {
  if (lotsStore.isCurrentStepGift) return 0;
  const price = Number(item.priceRub ?? 0);
  const oldPrice = Number(item.oldPriceRub ?? 0);
  if (lotsStore.isAssembling && oldPrice > price) {
    return oldPrice;
  }
  return price;
}

/** Насколько подешевела позиция: для бейджа рядом с ценой (в лотах скидки каталога не применяются). */
function priceDropPercent(item: Product | ProductVariant): number {
  if (lotsStore.isAssembling) return 0;
  return discountPercent(Number(item.oldPriceRub ?? 0), Number(item.priceRub ?? 0));
}

function shouldShowFlavorPrice(product: Product): boolean {
  if (lotsStore.isCurrentStepGift) return false;
  if (lotsStore.isAssembling) {
    const price = displayPriceOf(product);
    if (price <= 0) return false;
    return groupMinPrice.value === null || Math.abs(price - groupMinPrice.value) > 0.001;
  }
  return shouldShowPrice(product, groupMinPrice.value);
}

function shouldShowVariantPrice(variant: ProductVariant, product: Product): boolean {
  if (lotsStore.isCurrentStepGift) return false;
  if (lotsStore.isAssembling) {
    const price = displayPriceOf(variant);
    if (price <= 0) return false;
    const base = displayPriceOf(product);
    return base <= 0 || Math.abs(price - base) > 0.001;
  }
  return shouldShowPrice(variant, Number(product.priceRub ?? 0));
}

const metaText = computed(() => {
  const label = (props.metaLabel ?? '').trim();
  const value = (props.metaValue ?? '').trim();
  if (label && value) {
    return `${label} ${value}`;
  }
  return label || value;
});

function onHeaderPointerDown() {
  if (!props.expanded) {
    // Предварительно монтируем скрытый список вкусов (v-show="false") во время нажатия пальцем
    // (за 70–130 мс до click), чтобы в момент старта анимации раскрытия не создавать DOM с нуля.
    hasMountedBody.value = true;
    emit("prewarm");
    if (productsWithVariants.value.length > 0) {
      warmGroupImages(productsWithVariants.value);
    }
  }
}

function toggle() {
  emit("toggle", props.groupId);
}

function openReviewsModal() {
  hasOpenedReviewsModal.value = true;
  showReviewsModal.value = true;
}

onMounted(async () => {
  if (
    props.isNew &&
    props.showPromoBadges &&
    !props.newArrivalViewed &&
    cardRef.value &&
    typeof IntersectionObserver !== "undefined"
  ) {
    ribbonObserver = new IntersectionObserver(
      (entries) => {
        isCardInView.value = entries[0]?.isIntersecting ?? true;
      },
      { rootMargin: "100px 0px" },
    );
    ribbonObserver.observe(cardRef.value);
  }

  if (reviewsLoaded.value) return;
  if (props.coverPreview && !props.groupId) {
    reviewsLoaded.value = true;
    return;
  }
  try {
    const summary = await fetchGroupReviewSummary(props.groupId);
    reviewCount.value = summary.review_count;
    averageRating.value = summary.average_rating;
  } catch {
    reviewCount.value = 0;
    averageRating.value = null;
  } finally {
    reviewsLoaded.value = true;
  }
});

function formatPrice(value?: number | null) {
  if (value === null || value === undefined) return "-";
  return RU_PRICE_FORMATTER.format(value);
}

function getQuantity(productId: string): number {
  return typeof cartStore.getItemQuantity === "function"
    ? cartStore.getItemQuantity(productId, null)
    : (cartStore.items.find((item) => item.productId === productId)?.quantity ?? 0);
}

function canAdd(product: Product) {
  if (product.isAvailable === false) {
    return false;
  }
  if (typeof product.stock === "number") {
    const stock = Math.max(product.stock, 0);
    if (stock === 0) {
      return false;
    }
    return getQuantity(product.id) < stock;
  }
  return true;
}

function isAtStockLimit(product: Product) {
  if (product.isAvailable === false) {
    return true;
  }
  if (typeof product.stock === "number") {
    const stock = Math.max(product.stock, 0);
    if (stock === 0) {
      return true;
    }
    return getQuantity(product.id) >= stock;
  }
  return false;
}

function handleIncrement(product: Product, event?: MouseEvent) {
  if (!canAdd(product)) {
    if (
      product.isAvailable === false ||
      (typeof product.stock === "number" && product.stock <= 0)
    ) {
      emit("showToast", "Товара нет в наличии", "error");
    } else {
      emit("showToast", "В наличии больше нет", "error");
    }
    return;
  }
  const currentQty = getQuantity(product.id);
  if (currentQty > 0) {
    cartStore.updateQuantity(product.id, currentQty + 1);
    notifyArrivalFrom(eventSource(event), product, null, flyCover.value);
  } else {
    addItemWithFlight(product, 1, null, eventSource(event), flyCover.value);
  }
}

function restoreQuantityFocus(event: MouseEvent) {
  const button = event.currentTarget;
  if (!(button instanceof HTMLElement) || document.activeElement !== button) return;
  const plus = button.closest(".liquid-qty-reveal")?.nextElementSibling;
  if (plus instanceof HTMLButtonElement) void nextTick(() => plus.focus());
}

function decrementQuantity(product: Product, event: MouseEvent) {
  const currentQty = getQuantity(product.id);
  if (currentQty > 1) {
    cartStore.updateQuantity(product.id, currentQty - 1);
  } else if (currentQty === 1) {
    cartStore.removeItem(product.id);
    restoreQuantityFocus(event);
  }
}

// Функции для работы с товарами с вариантами
function isVariantProductExpanded(productId: string): boolean {
  return expandedVariantProducts.value[productId] ?? false;
}

function toggleVariantProductExpansion(productId: string) {
  expandedVariantProducts.value[productId] = !isVariantProductExpanded(productId);
}


// Функции для работы с изображениями товаров
function getProductImage(product: Product): string | null {
  const preferred = getPreferredProductThumb(product);
  if (preferred) return preferred;
  // Сначала проверяем загруженные изображения
  if (product.images?.[0]) {
    return product.images[0];
  }
  // Если нет изображений, ищем ссылку на картинку в links
  if (product.links?.length) {
    for (const link of product.links) {
      const url = link.url?.toLowerCase() || "";
      if (url.match(/\.(jpg|jpeg|png|gif|webp|svg)(\?.*)?$/i)) {
        return link.url;
      }
    }
    return product.links[0]?.url || null;
  }
  return null;
}

// Функции для работы с вариантами
function getSafeVariants(product: Product): ProductVariant[] {
  if (!Array.isArray(product.variants)) return [];
  return product.variants.filter(
    (variant): variant is ProductVariant => Boolean(variant),
  );
}

function getInStockVariants(product: Product): ProductVariant[] {
  return getSafeVariants(product).filter((variant) =>
    isVariantInStock(variant),
  );
}

const variantQtyById = computed(() => {
  if (lotsStore.isAssembling) {
    return lotsStore.getStepVariantQtyMap();
  }
  const map = new Map<string, number>();
  for (const item of cartStore.items) {
    if (item.variantId) {
      map.set(item.variantId, (map.get(item.variantId) ?? 0) + item.quantity);
    }
  }
  return map;
});

function getVariantQuantity(variantId: string): number {
  return variantQtyById.value.get(variantId) ?? 0;
}

function canAddVariant(variant: {
  id?: string;
  stock?: number | null;
  isAvailable?: boolean;
}) {
  if (!variant.id) return false;
  if (variant.isAvailable === false) {
    return false;
  }
  if (typeof variant.stock === "number") {
    const stock = Math.max(variant.stock, 0);
    if (stock === 0) {
      return false;
    }
    return getVariantQuantity(variant.id) < stock;
  }
  return true;
}

function isVariantAtStockLimit(variant: {
  id?: string;
  stock?: number | null;
  isAvailable?: boolean;
}) {
  if (!variant.id) return true;
  if (lotsStore.isSingleChoiceStep && getVariantQuantity(variant.id) > 0) {
    return false;
  }
  if (variant.isAvailable === false) {
    return true;
  }
  if (typeof variant.stock === "number") {
    const stock = Math.max(variant.stock, 0);
    if (stock === 0) {
      return true;
    }
    return getVariantQuantity(variant.id) >= stock;
  }
  return false;
}

// Проверяет, есть ли вариант в наличии (stock > 0)
function isVariantInStock(variant: {
  id?: string;
  stock?: number | null;
  isAvailable?: boolean;
}) {
  if (variant.isAvailable === false) return false;
  if (typeof variant.stock === "number") {
    return variant.stock > 0;
  }
  // Если stock не указан, считаем что в наличии
  return true;
}

function handleVariantIncrement(
  product: Product,
  variant: { id?: string; stock?: number | null; isAvailable?: boolean },
  event?: MouseEvent,
) {
  if (!variant.id) return;
  if (lotsStore.isSingleChoiceStep) {
    if (getVariantQuantity(variant.id) > 0) {
      lotsStore.selectOptionInCurrentStep(product.id, variant.id, 1, { toggle: true });
      return;
    }
    if (!canAddVariant(variant)) {
      emit("showToast", "Товара нет в наличии", "error");
      return;
    }
    lotsStore.selectOptionInCurrentStep(product.id, variant.id, 1);
    return;
  }
  if (!canAddVariant(variant)) {
    if (
      variant.isAvailable === false ||
      (typeof variant.stock === "number" && variant.stock <= 0)
    ) {
      emit("showToast", "Товара нет в наличии", "error");
    } else {
      emit("showToast", "В наличии больше нет", "error");
    }
    return;
  }
  const currentQty = getVariantQuantity(variant.id);
  if (currentQty > 0) {
    cartStore.updateQuantity(product.id, currentQty + 1, variant.id);
    notifyArrivalFrom(eventSource(event), product, variant.id, flyCover.value);
  } else {
    addItemWithFlight(product, 1, variant.id, eventSource(event), flyCover.value);
  }
}

function decrementVariantQuantity(product: Product, variant: { id?: string }, event: MouseEvent) {
  if (!variant.id) return;
  const currentQty = getVariantQuantity(variant.id);
  if (currentQty > 1) {
    cartStore.updateQuantity(product.id, currentQty - 1, variant.id);
  } else if (currentQty === 1) {
    cartStore.removeItem(product.id, variant.id);
    restoreQuantityFocus(event);
  }
}

// Функция для получения стиля цвета варианта
function getVariantColorStyle(variant: {
  colorCode?: string | null;
}): Record<string, string> {
  if (variant.colorCode) {
    return { backgroundColor: variant.colorCode };
  }
  return { backgroundColor: "#F5F7FA" };
}

// Проверка режима "картинка" (colorDisplayMode === 'image')
function isImageDisplayMode(variant: {
  colorDisplayMode?: 'color' | 'image';
}): boolean {
  return variant.colorDisplayMode === 'image';
}

// Получить изображение товара варианта (НЕ colorImage, а фото самого товара)
function getVariantProductImage(variant: { images?: string[] }): string | null {
  const url = Array.isArray(variant.images)
    ? variant.images.find((src) => typeof src === "string" && src.trim().length > 0)
    : null;
  return url ? url : null;
}

// Проверка, не загрузилось ли изображение
function isImageFailed(imageUrl: string): boolean {
  return failedImages.value.has(imageUrl);
}

// Обработка ошибки загрузки изображения
function handleImageError(event: Event, imageUrl: string) {
  failedImages.value.add(imageUrl);
  const img = event.target as HTMLImageElement;
  if (img) {
    img.style.display = "none";
  }
}

// Состояние для модального окна просмотра цвета
const colorPreviewOpen = ref(false);
const colorPreviewImage = ref<string | null>(null);
const colorPreviewTitle = ref("");

function openColorPreview(variant: {
  name: string;
  images?: string[];
}) {
  // При клике показываем фото ТОВАРА варианта (variant.images[0]), а НЕ colorImage
  const imageUrl = getVariantProductImage(variant);
  if (imageUrl && !isImageFailed(imageUrl)) {
    colorPreviewImage.value = imageUrl;
    colorPreviewTitle.value = variant.name;
    hasOpenedColorPreview.value = true;
    colorPreviewOpen.value = true;
  }
}

function closeColorPreview() {
  colorPreviewOpen.value = false;
}
</script>

<style scoped>
/* Figma Redesign - Карточка линейки жидкостей */
/* Плашка лежит поверх обложки линейки, как на карточке категории. */
/* Здесь только положение на фото. Размер, скругление и шрифт живут
   в самом компоненте: раньше кегль переопределялся тут, и плашка
   выходила ниже кнопки никобустера. */
.liquid-line-discount {
  position: absolute;
  left: 50%;
  bottom: 6px;
  transform: translateX(-50%);
  z-index: 2;
}

/*
 * Старая цена того же размера и веса, что и новая: разный кегль сажает их на
 * разную высоту, и пара выглядит съехавшей. Отличается только цветом и
 * прозрачностью, чтобы взгляд цеплялся за новую цену.
 */
/* Старая цена и глубина скидки у позиции: одинаково у вкусов и у вариантов. */
.liquid-price-old {
  margin-right: 6px;
  color: #98a2b3;
  opacity: 0.6;
  text-decoration: line-through;
}

.liquid-price-drop {
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 999px;
  background: linear-gradient(106.76deg, #f50302 -2.64%, #a90f0e 85.78%);
  font-size: 11px;
  font-weight: 800;
  line-height: 14px;
  color: #ffffff;
  white-space: nowrap;
}

.liquid-line-card {
  position: relative;
  box-sizing: border-box;
  --liquid-card-bg: #ffffff;
  background: var(--liquid-card-bg);
  border-radius: 20px;
  --liquid-card-padding-left: 12px;
  overflow: clip;
  padding: 16px 16px 16px var(--liquid-card-padding-left);
  margin-bottom: 0;
  contain: layout style paint;
}

/* ===== Эффект «Новинка» =====
   Красный градиент накрывает карточку целиком, в центре всплывает
   надпись. Полный цикл 5,8 с: показ, пауза, повтор. Нажатия не ловит. */
.nvl-effect {
  position: absolute;
  inset: 0;
  z-index: 4;
  pointer-events: none;
  opacity: 0;
  display: grid;
  place-items: center;
  /* Тот же красный, что у кнопки никобустера и остальных акцентных
     поверхностей приложения. */
  background: var(--customer-red-gradient, linear-gradient(106.76deg, #f50302 -2.64%, #a90f0e 85.78%));
  animation: nvl-reveal 5.8s cubic-bezier(0.22, 1, 0.36, 1) infinite;
  will-change: opacity;
}

/* Световой проход слева направо. */
.nvl-effect::before {
  content: "";
  position: absolute;
  inset: -32% -14%;
  background: linear-gradient(
    100deg,
    transparent 34%,
    rgba(255, 255, 255, 0.08) 47%,
    rgba(255, 255, 255, 0.17) 52%,
    rgba(255, 255, 255, 0.08) 57%,
    transparent 68%
  );
  transform: translateX(-65%) skewX(-12deg);
  animation: nvl-sheen 5.8s ease-in-out infinite;
  /* Без mix-blend-mode: screen — он пересчитывает смешение каждый кадр
     и на телефоне давал рывки. Белый блик поверх красного читается
     так же, а рисуется дешевле. */
}

/* Лёгкая объёмная подложка. */
.nvl-effect::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.04), rgba(0, 0, 0, 0.04));
}

.nvl-effect.is-offscreen,
.nvl-effect.is-offscreen::before,
.nvl-effect.is-offscreen .nvl-word {
  animation-play-state: paused;
}

.nvl-word {
  position: relative;
  z-index: 2;
  font-family: "Montserrat", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: clamp(20px, 4.8vw, 30px);
  font-weight: 800;
  /* 0.18em из макета на телефоне разводит буквы слишком широко —
     берём половину: надпись разрежена, но не разваливается. */
  letter-spacing: 0.09em;
  color: #ffffff;
  text-transform: uppercase;
  text-shadow: 0 2px 18px rgba(96, 0, 0, 0.22);
  transform: translateY(5px) scale(0.985);
  opacity: 0;
  animation: nvl-word 5.8s ease-in-out infinite;
  user-select: none;
}

@keyframes nvl-reveal {
  0%, 7% { opacity: 0; }
  13% { opacity: 0.95; }
  18% { opacity: 1; }
  42% { opacity: 1; }
  50%, 100% { opacity: 0; }
}

@keyframes nvl-word {
  0%, 9% { opacity: 0; transform: translate3d(0, 5px, 0) scale3d(0.985, 0.985, 1); }
  18% { opacity: 1; transform: translate3d(0, 0, 0) scale3d(1, 1, 1); }
  42% { opacity: 1; transform: translate3d(0, 0, 0) scale3d(1, 1, 1); }
  50%, 100% { opacity: 0; transform: translate3d(0, -2px, 0) scale3d(0.99, 0.99, 1); }
}

@keyframes nvl-sheen {
  0%, 10% { transform: translate3d(-65%, 0, 0) skewX(-12deg); opacity: 0; }
  18% { opacity: 1; }
  44% { transform: translate3d(55%, 0, 0) skewX(-12deg); opacity: 0.94; }
  50%, 100% { transform: translate3d(55%, 0, 0) skewX(-12deg); opacity: 0; }
}

/* Линейку открыли: эффект гаснет и больше не запускается. */
.nvl-effect.is-viewed {
  animation: none;
  opacity: 0;
  visibility: hidden;
}

.nvl-effect.is-viewed::before,
.nvl-effect.is-viewed .nvl-word {
  animation: none;
}

/* Кому движение мешает — эффект просто не показываем. */
@media (prefers-reduced-motion: reduce) {
  .nvl-effect,
  .nvl-effect::before,
  .nvl-word {
    animation: none !important;
  }

  .nvl-effect {
    opacity: 0 !important;
  }
}

/* Линейка закончилась (избранное): приглушённая карточка. */
.liquid-line-card--unavailable {
  --liquid-card-bg: #f5f6f8;
  background: var(--liquid-card-bg);
}

.liquid-line-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 4px;
  width: 100%;
}

.liquid-line-actions:has(.favorite-button) {
  width: calc(100% + 28px);
}

.liquid-line-actions:empty {
  display: none;
}

.liquid-line-actions :deep(.review-rating-row__score) {
  gap: 2px;
  font-size: 11px;
}

.liquid-line-card--unavailable .liquid-line-title {
  color: #aab2bd;
}

.liquid-line-unavailable {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 4px 0 0;
  font-family: -apple-system, "SF Pro Display", sans-serif;
  font-weight: 600;
  font-size: 13px;
  line-height: 16px;
  color: #98a1ad;
}

.liquid-line-title-button {
  appearance: none;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  max-width: 100%;
  overflow-wrap: inherit;
  cursor: pointer;
}

.liquid-line-card--unavailable .liquid-line-meta {
  color: #b3bac4;
}

.liquid-line-card:last-of-type {
  margin-bottom: 0;
}

.liquid-line-header {
  display: flex;
  min-height: 87px;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  cursor: pointer;
}

.liquid-line-main {
  display: flex;
  align-self: stretch;
  align-items: center;
  gap: 7px;
  flex: 1;
  cursor: pointer;
  outline: none;
  min-width: 0;
}

/* Зарезервированное место под обложку рядом с текстом. */
.liquid-line-art {
  position: relative;
  flex: 0 0 auto;
  width: 64px;
  align-self: stretch;
  min-height: 92px;
  margin-left: -3px;
  margin-top: -16px;
  margin-bottom: -16px;
}

.liquid-line-crop {
  position: absolute;
  inset: 0;
  --image-fade-overflow: visible;
  --image-fade-crop-left: calc(3px - var(--liquid-card-padding-left));
  --image-fade-crop-right: 12px;
}

/* Узкий кадр обрезает правый край исходной области 76px,
   сохраняя масштаб и смещение настроенных вручную обложек. */
.liquid-line-crop :deep(.image-fade) {
  width: 118.75%;
}

.liquid-line-top-rank {
  position: absolute;
  top: 5px;
  right: 7px;
  z-index: 2;
  pointer-events: none;
  min-width: 28px;
  height: 28px;
  padding: 0 6px;
  border-radius: 999px;
  background: #e60000;
  border: 2px solid #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: "Montserrat", sans-serif;
  font-size: 11px;
  font-weight: 800;
  color: #ffffff;
  box-shadow: 0 4px 10px rgba(230, 0, 0, 0.35);
}

/* Фото линейки: 75x88 — на 15% меньше прежних 88x104. Рамки нет:
   светлый фон карточки и так отделяет картинку. */
.liquid-line-info {
  /* Единый вертикальный контейнер: название, крепость, рейтинг и кнопка
     «Избранное». Родитель (liquid-line-main) центрирует его по высоте
     карточки через align-items: center — свободное место сверху и снизу
     одинаково, без ручных сдвигов, для любого числа строк названия. */
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  /* Между строками мало воздуха ещё и внутри line-height, поэтому
     зазор небольшой: название и крепость читаются парой. */
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.liquid-line-title {
  max-width: 100%;
  margin: 0;
  font-family: "Montserrat", sans-serif;
  font-weight: 650;
  font-size: 16px;
  line-height: 20px;
  color: #3a3a3a;
  overflow-wrap: break-word;
}

.liquid-line-meta {
  margin: 0;
  /* Та же гарнитура, что у названия линейки. */
  font-family: "Montserrat", sans-serif;
  font-style: normal;
  font-weight: 500;
  font-size: 13.2px;
  line-height: 17px;
  color: #535b68;
}

.liquid-reviews-link {
  margin: 0;
  padding: 0;
  border: none;
  background: none;
  align-self: flex-start;
  font-family: -apple-system, "SF Pro Display", sans-serif;
  font-size: 13px;
  line-height: 16px;
  color: #5c6470;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

.liquid-line-side {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
  gap: 4px;
}

/* Цена линейки справа: число жирным, валюта мельче, цвет как у названия.
   Не кнопка — фон, рамок и теней нет. */
.liquid-line-price {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  font-family: "Montserrat", sans-serif;
  white-space: nowrap;
}

.liquid-line-price__amount {
  font-size: 16.2px;
  font-weight: 700;
  /* Красный, как звезда в отзывах: цена — акцент, а не часть описания. */
  color: var(--customer-red-start, #f50302);
  line-height: 1.1;
}

.liquid-line-price__currency {
  font-size: 10.8px;
  font-weight: 700;
  /* Валюта остаётся цветом названия: акцент только на числе.
     Прозрачность ниже: подпись не спорит с ценой. */
  color: #3a3a3a;
  opacity: 0.8;
  line-height: 1.1;
}

/* Стрелка раскрытия: без круга и фона, на месте бывшей кнопки. */
.liquid-line-chevron {
  width: 12px;
  height: 12px;
  flex-shrink: 0;
  color: #191919;
  /* Тусклее, чем был: рядом с ценой стрелка — служебная.
     Сдвиг вниз выравнивает её центр по строке валюты. */
  opacity: 0.8;
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
  transform: translate3d(0, 2px, 0) rotate(-90deg);
}

.liquid-line-chevron.expanded {
  transform: translate3d(0, 2px, 0) rotate(0deg);
}

/* ========== Подлинейки (sublines) ========== */
.liquid-sublines {
  margin-top: 0;
}

.liquid-subline-card {
  position: relative;
}

.liquid-subline-divider {
  width: 100%;
  height: 1px;
  background: #e6e9ed;
  margin: 16px 0;
}

.liquid-subline-header {
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
  /* Длинный контент заголовка сжимается, шеврон не уезжает. */
  min-width: 0;
}

/* Область фото вкуса: меньше, чем у линейки — строка компактнее. */
.liquid-flavour-art {
  position: relative;
  flex: 0 0 auto;
  width: 64px;
  height: 78px;
  margin-right: 10px;
}

/*
.liquid-subline-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
}
*/

.liquid-subline-title {
  margin: 0;
  font-family: "Montserrat", sans-serif;
  font-style: normal;
  /* medium: вкус — строка списка, а не заголовок. Название линейки
     остаётся самым плотным в карточке. */
  font-weight: 500;
  font-size: 13.2px;
  line-height: 17px;
  color: #191919;
  /* Длинные названия подлинеек переносятся по словам целиком — без обрезки
     многоточием и без уменьшения шрифта. */
  overflow-wrap: break-word;
}

.liquid-subline-description {
  margin: 0;
  font-family:
    "SF Pro Display",
    -apple-system,
    BlinkMacSystemFont,
    sans-serif;
  font-style: normal;
  font-weight: 400;
  font-size: 14px;
  line-height: 17px;
  color: #6b7280;
}

.liquid-subline-price {
  margin: 0;
  font-family: "Montserrat", sans-serif;
  font-style: normal;
  font-weight: 700;
  font-size: 20px;
  line-height: 24px;
  color: #191919;
}

.liquid-subline-toggle {
  width: 40px;
  height: 40px;
  /* Не сжимается длинными названиями: стрелка всегда на месте. */
  flex-shrink: 0;
  border-radius: var(--customer-radius-pill, 999px);
  border: none;
  background: #f5f7fa;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 80ms ease;
  flex-shrink: 0;
}

.liquid-subline-toggle:hover {
  background: #e6e9ed;
}

.liquid-subline-toggle.expanded .liquid-subline-toggle-icon {
  transform: rotate(180deg);
}

.liquid-subline-toggle-icon {
  width: 12px;
  height: 12px;
  color: #191919;
  transition: transform 180ms cubic-bezier(0.22, 1.3, 0.36, 1);
  transform: rotate(90deg);
}

/* ========== Список вариантов (variants) ========== */
.liquid-variants-panel {
  --catalog-expand-gap: 16px;
}

.liquid-variant-row {
  display: flex;
  align-items: center;
  gap: 12px;
  box-sizing: border-box;
  min-height: 46px;
  padding: 2px 0;
  /* Светлее: то же приглушение, что у списка вкусов. */
  border-bottom: 1px solid #f0f2f5;
}

.liquid-variant-row:first-child {
  padding-top: 0;
}

.liquid-variant-row:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

/* Превью варианта (круглое изображение) */
.liquid-variant-preview {
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: 50%;
  overflow: hidden;
  border: 1px solid #e6e9ed;
}

.liquid-variant-preview-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}


/* Инфо варианта (название + ссылка) */
.liquid-variant-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.liquid-variant-title {
  font-family: "Montserrat", sans-serif;
  font-style: normal;
  font-weight: 500;
  font-size: 13.2px;
  line-height: 17px;
  color: #191919;
  /* Длинные названия вариантов переносятся по словам целиком — без обрезки
     многоточием и без уменьшения шрифта. */
  overflow-wrap: break-word;
}

.liquid-variant-price {
  font-family: "Montserrat", sans-serif;
  font-style: normal;
  font-weight: 700;
  font-size: 16px;
  line-height: 20px;
  color: var(--navalivay-red, #d32f2f);
}

.liquid-variant-color-link {
  background: none;
  border: none;
  padding: 0;
  margin: 0;
  font-family:
    "SF Pro Display",
    -apple-system,
    BlinkMacSystemFont,
    sans-serif;
  font-style: normal;
  font-weight: 400;
  font-size: 12px;
  line-height: 14px;
  color: #0273f5;
  cursor: pointer;
  text-align: left;
  text-decoration: none;
}

.liquid-variant-color-link:hover {
  text-decoration: underline;
}

.liquid-variant-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

/* ========== Новые кнопки +/- согласно Figma ========== */
.liquid-qty-btn {
  width: 40px;
  height: 40px;
  border-radius: var(--customer-radius-pill, 999px);
  border: none;
  background: #f5f7fa;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 80ms ease;
  flex-shrink: 0;
}

.liquid-qty-btn {
  position: relative;
}

.liquid-qty-btn::after {
  content: "";
  position: absolute;
  top: 50%;
  right: 0;
  left: 0;
  height: 44px;
  transform: translateY(-50%);
}

.liquid-qty-btn:hover:not(:disabled):not(.is-disabled) {
  background: #e6e9ed;
}

.liquid-qty-btn.is-disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

/* При количестве 1 минус остаётся рабочим: он убирает последнюю
   единицу и возвращает кнопку «+». Приглушать его нельзя — выглядел
   бы выключенным, хотя нажатие работает. */
.liquid-qty-btn.is-first {
  opacity: 1;
}

.liquid-qty-btn-minus {
  background: #f5f7fa;
}

.liquid-qty-btn-plus,
.liquid-qty-btn-add {
  background: #f5f7fa;
}

.liquid-qty-icon {
  width: 18px;
  height: 18px;
  color: #191919;
  stroke-width: 2;
}

/* Число просто стоит между кнопками: ни рамки, ни подложки.
   Ширина фиксированная — иначе правый «+» сдвигался бы при смене
   разряда, а он обязан стоять на одном месте. */
.liquid-qty-field {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 32px;
  height: 40px;
  font-family:
    "SF Pro Display",
    -apple-system,
    BlinkMacSystemFont,
    sans-serif;
  font-style: normal;
  font-weight: 600;
  font-size: 16px;
  line-height: 19px;
  color: #191919;
}

/* ========== Список вкусов (обычные товары) ========== */
.liquid-flavor-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0;
}

.liquid-flavor-row {
  display: flex;
  /* Центр по вертикали: при переносе названия строка растёт, а кнопки
     остаются посередине относительно текста. */
  align-items: center;
  justify-content: space-between;
  box-sizing: border-box;
  min-height: 46px;
  padding: 2px 0;
  /* Светлее прежнего #e6e9ed: строки разделяет воздух, а не линия. */
  border-bottom: 1px solid #f0f2f5;
}

.liquid-flavor-row:first-child {
  margin-top: 0;
}

.liquid-flavor-row:last-child {
  border-bottom: none;
}

.liquid-flavor-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  /* Не меньше 12px до управления: длинное название переносится на
     следующую строку и растёт в высоту, но не подлезает под кнопки. */
  padding-right: 12px;
}

.liquid-flavor-title {
  font-family: "Montserrat", sans-serif;
  font-style: normal;
  font-weight: 500;
  font-size: 13.2px;
  line-height: 17px;
  color: #191919;
  /* Длинные названия вкусов переносятся по словам целиком — без обрезки
     многоточием и без уменьшения шрифта. */
  overflow-wrap: break-word;
}

.liquid-flavor-price {
  font-family: "Montserrat", sans-serif;
  font-style: normal;
  font-weight: 700;
  font-size: 16px;
  line-height: 20px;
  color: var(--navalivay-red, #d32f2f);
}

.liquid-flavor-actions {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.liquid-line-body-wrapper {
  --catalog-expand-gap: 20px;
}

.liquid-line-body {
  margin-top: 0;
  padding-inline: 0;
  padding-bottom: 0;
}

/* Адаптивные стили */

@media (max-width: 1024px) {
  .liquid-line-card {
    padding: 16px 16px 16px var(--liquid-card-padding-left);
  }

      .liquid-line-title {
    font-size: 16px;
    line-height: 20px;
  }

  .liquid-subline-toggle {
    width: 40px;
    height: 40px;
  }

  .liquid-subline-toggle-icon {
    width: 12px;
    height: 12px;
  }

  .liquid-subline-price {
    font-size: 18px;
  }

  .liquid-qty-btn {
    width: 36px;
    height: 36px;
  }

  .liquid-qty-field {
    width: 36px;
    height: 36px;
    font-size: 15px;
  }
}

@media (max-width: 768px) {
  .liquid-line-card {
    padding: 16px 16px 16px var(--liquid-card-padding-left);
    border-radius: 20px;
    margin-bottom: 0;
  }

  .liquid-line-header {
    gap: 10px;
  }

  .liquid-subline-header {
    gap: 12px;
  }

      .liquid-line-info {
    gap: 2px;
  }

  .liquid-line-title {
    font-size: 16px;
    line-height: 20px;
  }

  .liquid-subline-toggle {
    width: 40px;
    height: 40px;
  }

  .liquid-subline-toggle-icon {
    width: 12px;
    height: 12px;
  }

  .liquid-subline-description {
    font-size: 13px;
  }

  .liquid-subline-price {
    font-size: 16px;
    line-height: 20px;
  }

  .liquid-flavor-price,
  .liquid-variant-price {
    font-size: 15px;
  }

  .liquid-qty-btn {
    width: 34px;
    height: 34px;
  }

  .liquid-qty-field {
    width: 34px;
    height: 34px;
    font-size: 14px;
    border-radius: 10px;
  }

  .liquid-qty-icon {
    width: 16px;
    height: 16px;
  }
}

@media (max-width: 480px) {
  .liquid-line-card {
    padding: 16px 16px 16px var(--liquid-card-padding-left);
    border-radius: 20px;
  }

  .liquid-line-header {
    gap: 10px;
  }

  .liquid-subline-header {
    gap: 12px;
  }

      .liquid-line-info {
    gap: 2px;
  }

  .liquid-line-title {
    font-size: 16px;
    line-height: 20px;
  }

  .liquid-subline-toggle {
    width: 40px;
    height: 40px;
  }

  .liquid-subline-toggle-icon {
    width: 12px;
    height: 12px;
  }

  .liquid-subline-divider {
    margin: 12px 0;
  }

  .liquid-subline-description {
    font-size: 12px;
  }

  .liquid-subline-price {
    font-size: 14px;
    line-height: 18px;
  }

  .liquid-flavor-price,
  .liquid-variant-price {
    font-size: 14px;
    line-height: 18px;
  }

  .liquid-qty-btn {
    width: 32px;
    height: 32px;
  }

  .liquid-qty-field {
    width: 32px;
    height: 32px;
    font-size: 13px;
    border-radius: 8px;
  }

  .liquid-qty-icon {
    width: 14px;
    height: 14px;
  }

  .liquid-variant-actions,
  .liquid-flavor-actions {
    gap: 6px;
  }
}

@media (max-width: 360px) {
  .liquid-line-card {
    --liquid-card-padding-left: 14px;
    padding: 14px;
    border-radius: 18px;
  }

  .liquid-line-header {
    gap: 8px;
  }

  .liquid-subline-header {
    gap: 10px;
  }

      .liquid-line-info {
    gap: 2px;
  }

  .liquid-line-title {
    font-size: 15px;
    line-height: 19px;
  }


  .liquid-subline-toggle {
    width: 36px;
    height: 36px;
  }

  .liquid-subline-toggle-icon {
    width: 11px;
    height: 11px;
  }

  .liquid-subline-divider {
    margin: 10px 0;
  }

  .liquid-subline-description {
    font-size: 11px;
  }

  .liquid-subline-price {
    font-size: 13px;
    line-height: 16px;
  }

  .liquid-flavor-price,
  .liquid-variant-price {
    font-size: 13px;
    line-height: 16px;
  }

  .liquid-qty-btn {
    width: 28px;
    height: 28px;
  }

  .liquid-qty-field {
    width: 28px;
    height: 28px;
    font-size: 12px;
    border-radius: 6px;
  }

  .liquid-qty-icon {
    width: 12px;
    height: 12px;
  }

  .liquid-variant-actions,
  .liquid-flavor-actions {
    gap: 4px;
  }
}

.liquid-variant-actions,
.liquid-flavor-actions {
  gap: 0;
  border-radius: 10px;
  background: #f1f3f7;
}

.liquid-variant-actions .liquid-qty-btn,
.liquid-flavor-actions .liquid-qty-btn {
  border-radius: 10px;
  background: transparent;
}

.liquid-qty-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.liquid-qty-reveal {
  max-width: 0;
  overflow: clip;
  overflow-clip-margin: 4px;
  transition: max-width 80ms cubic-bezier(.22, .75, .24, 1);
}

.has-quantity .liquid-qty-reveal {
  max-width: 72px;
}

.liquid-qty-reveal-inner {
  display: flex;
  width: max-content;
  align-items: center;
  opacity: 0;
  transform: translateX(4px);
  transition: opacity 70ms ease, transform 80ms cubic-bezier(.22, .75, .24, 1);
}

.has-quantity .liquid-qty-reveal-inner {
  opacity: 1;
  transform: translateX(0);
}

@media (prefers-reduced-motion: reduce) {
  .liquid-qty-reveal,
  .liquid-qty-reveal-inner {
    transition: none;
  }
}

/* Пометка значимости: под шапкой линейки. Карточка уже даёт боковой
   отступ 16px — добавляем только вертикальный, чтобы блок не слипался. */
.liquid-line-mark-wrapper {
  margin-top: 10px;
}
@media (max-width: 360px) {
  .liquid-line-art {
    margin-top: -14px;
    margin-bottom: -14px;
  }
}
</style>

<template>
  <div
    ref="rootRef"
    class="group-line-item"
    :class="{
      'group-line-item--leaf': !node.children.length,
      'group-line-item--parent': node.children.length > 0,
      'is-expanded': isExpanded,
      'is-collapsing': isCollapsing,
      'is-just-collapsed': justCollapsed,
    }"
  >
    <div ref="cardRef" class="group-line-card" :class="{ 'has-new-ribbon': node.isNew }">
      <span
        v-if="node.isNew"
        class="nvl-effect"
        :class="{ 'is-viewed': isNewArrivalViewed, 'is-offscreen': !isCardInView }"
        aria-hidden="true"
      >
        <span class="nvl-word">НОВИНКА</span>
      </span>
      <span v-if="topRank" class="group-line-top-rank">#{{ topRank }}</span>
      <div class="group-line-header" @pointerdown="onHeaderPointerDown" @click="toggle">
        <div class="group-line-main">
          <div class="group-line-art">
            <div class="group-line-crop">
              <ImageFade
                :key="coverImage ?? undefined"
                :src="coverImage"
                :alt="node.name"
                :slot-width="88"
                :slot-height="104"
                :defer-offscreen="deferCover"
                :zoom="node.coverZoom != null ? node.coverZoom / 100 : undefined"
                :shift-x="node.coverShift ?? undefined"
                :shift-y="node.coverOffsetY ?? undefined"
                :manual="node.coverManual === true"
              />
            </div>
            <DiscountBadge v-if="hasDiscount" class="group-line-discount" />
          </div>

          <div class="group-line-info">
            <h3 class="group-line-title">
              <button
                :id="headerId"
                type="button"
                class="group-line-title-button"
                :aria-expanded="isExpanded"
                :aria-controls="isExpanded ? panelId : undefined"
              >
                {{ node.name }}
              </button>
            </h3>
            <p v-if="childrenCountLabel" class="group-line-meta group-line-count">{{ childrenCountLabel }}</p>
            <p v-if="metaText" class="group-line-meta">{{ metaText }}</p>
            <div class="group-line-actions">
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
                v-if="!isParentGroupLine(node) || favoritesStore.isGroupDirectlyFavorite(node.id)"
                :group-id="node.id"
              />
            </div>
          </div>
        </div>

        <div class="group-line-side">
          <span v-if="firstProductPrice != null" class="group-line-price">
            <b class="group-line-price__amount">{{ formatPrice(firstProductPrice) }}</b>
            <small class="group-line-price__currency">BYN</small>
          </span>
          <ChevronDownIcon class="group-line-chevron group-line-toggle" :class="{ expanded: isExpanded }" aria-hidden="true" />
        </div>
      </div>

      <!-- Пометка значимости: под шапкой линейки, вне кнопки-заголовка —
          своя кнопка «Подробнее» не сворачивает линейку. -->
      <div v-if="node.mark" class="group-line-mark-wrapper">
        <SignificanceMark :mark="node.mark" />
      </div>
    </div>

    <!-- Как в LiquidLineTree: дочерние карточки раскрываются под карточкой родителя. -->
    <Transition
      v-if="hasMountedBody"
      v-bind="node.children.length > 0 ? parentExpandTransition : catalogExpandTransition"
      appear
    >
      <div
        v-show="isExpanded"
        :id="panelId"
        class="group-line-body-wrapper catalog-expand-panel"
        role="region"
        :aria-labelledby="headerId"
      >
        <div class="group-line-body catalog-expand-content">
          <div v-if="node.products.length" class="group-line-products">
            <GroupLineItemContent
              :node="node"
              :category-image="categoryImage"
              @showToast="forwardToast"
            />
          </div>

          <div v-if="node.children.length" class="group-line-children">
            <GroupLineItem
              v-for="(child, childIdx) in node.children"
              :key="child.id"
              :node="child"
              :style="{ '--i': Math.min(childIdx, 8) }"
              :top-rank="resolveChildTopRank(child.id)"
              :top-rank-by-group-id="topRankByGroupId"
              :category-image="categoryImage"
              :expanded-groups="expandedGroups"
              :viewed-new-arrivals="viewedNewArrivals"
              :hide-children-count="hideChildrenCount"
              @toggle="$emit('toggle', $event)"
              @productClick="$emit('productClick', $event)"
              @showToast="forwardToast"
            />
            <button
              type="button"
              class="group-line-collapse"
              @click="collapseAndScroll"
            >
              <span>Свернуть {{ node.name }}</span>
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="m6 12 4-4 4 4" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Панель отзывов монтируется только по первому открытию -->
    <ReviewsFeedPanel
      v-if="hasOpenedReviewsModal || showReviewsModal"
      :open="showReviewsModal"
      :group-id="node.id"
      :heading="`О линейке «${node.name}»`"
      @close="showReviewsModal = false"
    />
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import ReviewsFeedPanel from "@/components/reviews/ReviewsFeedPanel.vue";
import ReviewRatingLink from "@/components/reviews/ReviewRatingLink.vue";
import ImageFade from "@/components/product/ImageFade.vue";
import SignificanceMark from "@/components/product/SignificanceMark.vue";
import {
  isParentGroupLine,
  shouldShowGroupReviewSummary,
} from "@/utils/groupReviewDisplay";
import { useCustomerOrders } from "@/composables/useCustomerOrders";
import { warmGroupImages } from "@/utils/prefetchStorefront";
import { ChevronDownIcon } from "@heroicons/vue/24/outline";
import { useCatalogStore, type Product } from "@/stores/catalog";
import { useFavoritesStore } from "@/stores/favorites";
import GroupLineItemContent from "@/components/product/GroupLineItemContent.vue";
import FavoriteGroupHeart from "@/components/product/FavoriteGroupHeart.vue";
import {
  catalogExpandTransition,
  createParentGroupExpandTransition,
} from "@/composables/useCatalogExpandTransition";
import { usePageScroller } from "@/composables/usePage";

import DiscountBadge from "@/components/product/DiscountBadge.vue";
import { getMinBasePriceForProducts, hasDiscountInTree } from "@/components/product/groupPrice";
import { useLotsStore } from "@/stores/lots";

const GroupLineItem = defineAsyncComponent(
  () => import("@/components/product/GroupLineItem.vue"),
);

interface GroupNode {
  id: string;
  name: string;
  slug: string;
  order: number;
  coverImage?: string | null;
  coverZoom?: number | null;
  coverShift?: number | null;
  coverOffsetY?: number | null;
  coverManual?: boolean | null;
  productCount: number;
  totalProductCount?: number;
  depth: number;
  parentId?: string | null;
  metaLabel?: string | null;
  metaValue?: string | null;
  isNew?: boolean;
  newSince?: string | null;
  mark?: import("@/stores/catalog").ProductMark | null;
  children: GroupNode[];
  products: Product[];
}

const props = defineProps<{
  categoryImage?: string | null;
  node: GroupNode;
  expandedGroups: Record<string, boolean>;
  viewedNewArrivals?: Record<string, boolean>;
  topRank?: number | null;
  topRankByGroupId?: Record<string, number>;
  deferCover?: boolean;
  hideChildrenCount?: boolean;
}>();

const emit = defineEmits<{
  (e: "toggle", groupId: string): void;
  (e: "productClick", product: Product): void;
  (e: "showToast", message: string, type: "error" | "success" | "info"): void;
}>();

const catalogStore = useCatalogStore();
const favoritesStore = useFavoritesStore();

const { fetchGroupReviewSummary, getCachedGroupReviewSummary } = useCustomerOrders();

const initialReviewSummary = getCachedGroupReviewSummary?.(props.node.id) ?? null;
const reviewCount = ref(initialReviewSummary?.review_count ?? 0);
const averageRating = ref<number | null>(initialReviewSummary?.average_rating ?? null);
const reviewsLoaded = ref(initialReviewSummary !== null);
const showReviewsModal = ref(false);
const hasOpenedReviewsModal = ref(false);
const showReviewSummary = computed(() => shouldShowGroupReviewSummary(props.node));
const reviewDisplayMode = computed(() =>
  isParentGroupLine(props.node) ? "parent" : "leaf",
);
const headerId = computed(() => `group-line-header-${props.node.id}`);
const panelId = computed(() => `group-line-panel-${props.node.id}`);
const isExpanded = computed(() => props.expandedGroups[props.node.id] ?? false);

const rootRef = ref<HTMLElement | null>(null);
const cardRef = ref<HTMLElement | null>(null);
const isCardInView = ref(true);
let ribbonObserver: IntersectionObserver | null = null;
const isNewArrivalViewed = computed(() => Boolean(props.viewedNewArrivals?.[props.node.id]));
const pageScroller = usePageScroller();
const isCollapsing = ref(false);
const justCollapsed = ref(false);
let pendingScrollToParent = false;
let pendingHighlightAfterCollapse = false;
let collapseHighlightTimer: ReturnType<typeof setTimeout> | null = null;

function triggerCollapseHighlight() {
  if (collapseHighlightTimer) clearTimeout(collapseHighlightTimer);
  justCollapsed.value = true;
  collapseHighlightTimer = setTimeout(() => {
    justCollapsed.value = false;
    collapseHighlightTimer = null;
  }, 1150);
}

const parentExpandTransition = createParentGroupExpandTransition({
  getRootEl: () => rootRef.value,
  getScroller: () => pageScroller.value,
  consumeScrollToParent: () => {
    const should = pendingScrollToParent;
    pendingScrollToParent = false;
    return should;
  },
  onLeaveStart: () => {
    isCollapsing.value = true;
  },
  onLeaveEnd: () => {
    isCollapsing.value = false;
    if (pendingHighlightAfterCollapse) {
      pendingHighlightAfterCollapse = false;
      triggerCollapseHighlight();
    }
  },
});

function collapseAndScroll() {
  if (collapseHighlightTimer) clearTimeout(collapseHighlightTimer);
  justCollapsed.value = false;
  pendingScrollToParent = true;
  pendingHighlightAfterCollapse = true;
  toggle();
}

onBeforeUnmount(() => {
  if (collapseHighlightTimer) clearTimeout(collapseHighlightTimer);
  if (ribbonObserver) {
    ribbonObserver.disconnect();
    ribbonObserver = null;
  }
});
const hasMountedBody = ref(isExpanded.value);
watch(isExpanded, (val) => {
  if (val) hasMountedBody.value = true;
});
const coverImage = computed(
  () => props.node.coverImage || catalogStore.getGroupImage(props.node.id) || null,
);

function resolveChildTopRank(groupId: string): number | null {
  return props.topRankByGroupId?.[groupId] ?? null;
}


/**
 * «Доступно 5 линеек» — сколько вложенных линеек у родительской.
 *
 * Родительская сама товаров не продаёт, поэтому её блок справа занят не
 * ценой, а этим счётчиком. Склонение по правилам русского: 1 линейка,
 * 2 линейки, 5 линеек.
 */
const childrenCountLabel = computed(() => {
  if (props.hideChildrenCount) return null;
  const count = props.node.children.length;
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

const totalProductCount = computed(() => {
  return props.node.products.length + props.node.children.reduce((count, child) => {
    return count + (child.totalProductCount ?? child.productCount ?? 0);
  }, 0);
});

const firstProductPrice = computed(() => {
  if (props.node.children.length > 0) return null;
  if (lotsStore.isCurrentStepGift) {
    return props.node.products.length > 0 ? 0 : null;
  }
  // Скидка на отдельный вкус цену линейки не занижает: остальные вкусы
  // продаются по-старому.
  return getMinBasePriceForProducts(props.node.products);
});

const lotsStore = useLotsStore();
/** Плашка: скидка где угодно в линейке, включая вложенные (вне сборки лота). */
const hasDiscount = computed(() => !lotsStore.isAssembling && hasDiscountInTree(props.node));

const metaText = computed(() => {
  const label = (props.node.metaLabel ?? "").trim();
  const value = (props.node.metaValue ?? "").trim();
  if (label && value) {
    return `${label} ${value}`;
  }
  return label || value;
});

function onHeaderPointerDown() {
  if (!isExpanded.value) {
    hasMountedBody.value = true;
    if (props.node.products.some((p) => p?.hasVariants)) {
      warmGroupImages(props.node.products);
    }
  }
}

function toggle() {
  emit("toggle", props.node.id);
}

function openReviewsModal() {
  hasOpenedReviewsModal.value = true;
  showReviewsModal.value = true;
}

onMounted(async () => {
  if (
    props.node.isNew &&
    !isNewArrivalViewed.value &&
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
  try {
    const summary = await fetchGroupReviewSummary(props.node.id);
    reviewCount.value = summary.review_count;
    averageRating.value = summary.average_rating;
  } catch {
    reviewCount.value = 0;
    averageRating.value = null;
  } finally {
    reviewsLoaded.value = true;
  }
});

function forwardToast(
  message: string,
  type: "error" | "success" | "info",
) {
  emit("showToast", message, type);
}

const RU_PRICE_FORMATTER = new Intl.NumberFormat("ru-RU");

function formatPrice(value?: number | null) {
  if (value === null || value === undefined) return "-";
  return RU_PRICE_FORMATTER.format(value);
}

</script>

<style scoped>
.group-line-item {
  --group-card-padding-left: 12px;
  --group-card-padding: 16px 16px 16px var(--group-card-padding-left);
  --group-card-radius: 20px;
}

.group-line-item--leaf,
.group-line-card,
.group-line-products {
  box-sizing: border-box;
  background: #ffffff;
  border-radius: var(--group-card-radius);
}

.group-line-card,
.group-line-products {
  padding: var(--group-card-padding);
}

/* Карточка обрезает фото и ленту по своему скруглению. */
.group-line-card {
  position: relative;
  overflow: clip;
  contain: layout style paint;
}

/* ===== Эффект «Новинка» (единый с карточками жидкостей) =====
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
  background: var(--customer-red-gradient, linear-gradient(106.76deg, #f50302 -2.64%, #a90f0e 85.78%));
  animation: nvl-reveal 5.8s cubic-bezier(0.22, 1, 0.36, 1) infinite;
  will-change: opacity;
}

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
}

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

.nvl-effect.is-viewed {
  animation: none;
  opacity: 0;
  visibility: hidden;
}

.nvl-effect.is-viewed::before,
.nvl-effect.is-viewed .nvl-word {
  animation: none;
}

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

/* Плашка лежит на обложке линейки, ровно как на карточке категории. */
.group-line-discount {
  position: absolute;
  left: 50%;
  bottom: 6px;
  transform: translateX(-50%);
  padding: 3px 8px;
  font-size: 9px;
  line-height: 11px;
  letter-spacing: 0.04em;
}

.group-line-header {
  display: flex;
  min-height: 87px;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  cursor: pointer;
}

.group-line-main {
  display: flex;
  align-self: stretch;
  align-items: center;
  gap: 7px;
  flex: 1;
  cursor: pointer;
  outline: none;
  min-width: 0;
}

.group-line-art {
  position: relative;
  flex: 0 0 auto;
  width: 64px;
  align-self: stretch;
  min-height: 92px;
  margin-left: -3px;
  margin-top: -16px;
  margin-bottom: -16px;
}

.group-line-crop {
  position: absolute;
  inset: 0;
  --image-fade-overflow: visible;
  --image-fade-crop-left: calc(3px - var(--group-card-padding-left));
  --image-fade-crop-right: 12px;
}

.group-line-crop :deep(.image-fade) {
  width: 118.75%;
}

.group-line-top-rank {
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

.group-line-info {
  /* Единый вертикальный контейнер: название, крепость, рейтинг и кнопка
     «Избранное». Родитель (group-line-main) центрирует его по высоте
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

.group-line-title {
  max-width: 100%;
  margin: 0;
  font-family: "Montserrat", sans-serif;
  font-weight: 650;
  font-size: 16px;
  line-height: 20px;
  color: #3a3a3a;
  overflow-wrap: break-word;
}

.group-line-title-button {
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

.group-line-meta {
  margin: 0;
  font-family: "Montserrat", sans-serif;
  font-weight: 500;
  font-size: 13.2px;
  line-height: 17px;
  color: #535b68;
}

.group-line-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 4px;
  width: 100%;
}

.group-line-actions:has(.favorite-button) {
  width: calc(100% + 28px);
}

.group-line-actions:empty {
  display: none;
}

.group-line-actions :deep(.review-rating-row__score) {
  gap: 2px;
  font-size: 11px;
}

.group-line-side {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
  gap: 4px;
}

.group-line-price {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  font-family: "Montserrat", sans-serif;
  white-space: nowrap;
}

.group-line-price__amount {
  font-size: 16.2px;
  font-weight: 700;
  /* Красный, как звезда в отзывах: цена — акцент, а не часть описания. */
  color: var(--customer-red-start, #f50302);
  line-height: 1.1;
}

.group-line-price__currency {
  font-size: 10.8px;
  font-weight: 700;
  /* Валюта остаётся цветом названия: акцент только на числе.
     Прозрачность ниже: подпись не спорит с ценой. */
  color: #3a3a3a;
  opacity: 0.8;
  line-height: 1.1;
}

.group-line-chevron {
  width: 12px;
  height: 12px;
  flex-shrink: 0;
  color: #191919;
  /* Тусклее, чем был: рядом с ценой стрелка — служебная.
     Сдвиг вниз выравнивает её центр по строке валюты. */
  opacity: 0.8;
  transition: transform 180ms cubic-bezier(0.22, 1.3, 0.36, 1);
  transform: translateY(2px) rotate(-90deg);
}

.group-line-chevron.expanded {
  transform: translateY(2px) rotate(-90deg) rotate(90deg);
}

.group-line-item:has(> .group-line-body-wrapper > .group-line-body > .group-line-products) > .group-line-card {
  border-end-start-radius: 0;
  border-end-end-radius: 0;
}

.group-line-products {
  padding-top: 0;
  border-start-start-radius: 0;
  border-start-end-radius: 0;
}

.group-line-item {
  scroll-margin-top: calc(var(--app-safe-top, 0px) + 64px);
}

.group-line-item--parent.is-expanded,
.group-line-item--parent.is-collapsing {
  border-radius: 22px;
  background: #eef1f6;
  box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.05);
}

.group-line-item--parent.is-expanded > .group-line-card,
.group-line-item--parent.is-collapsing > .group-line-card {
  border-radius: 20px;
}

.group-line-children {
  padding: 8px 8px 6px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  contain: style;
}

.group-line-children > .group-line-item > .group-line-card {
  border-radius: 16px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
}

.group-line-collapse {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  width: 100%;
  height: 34px;
  margin-top: 2px;
  padding: 0 10px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: #535b68;
  font-family: "Montserrat", sans-serif;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: background-color 140ms ease, color 140ms ease;
}

.group-line-collapse:active {
  background: rgba(15, 23, 42, 0.06);
  color: #191919;
}

.group-line-collapse svg {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
}

@media (max-width: 360px) {
  .group-line-item {
    --group-card-padding-left: 14px;
    --group-card-padding: 14px;
    --group-card-radius: 18px;
  }

  .group-line-header {
    gap: 8px;
  }

  .group-line-art {
    margin-block: -14px;
  }

  .group-line-title {
    font-size: 15px;
    line-height: 19px;
  }
}

/* Пометка значимости: под шапкой линейки. Карточка уже даёт боковой
   отступ 16px — добавляем только вертикальный, чтобы блок не слипался. */
.group-line-mark-wrapper {
  margin-top: 10px;
}

.group-line-item.is-just-collapsed > .group-line-card {
  animation: groupCollapseFocus 1.1s ease-in-out both;
}

@keyframes groupCollapseFocus {
  0% {
    box-shadow: 0 0 0 0 rgba(225, 11, 11, 0);
  }
  22% {
    box-shadow: 0 0 0 2px rgba(225, 11, 11, 0.55), 0 4px 14px -4px rgba(225, 11, 11, 0.22);
  }
  46% {
    box-shadow: 0 0 0 0 rgba(225, 11, 11, 0);
  }
  70% {
    box-shadow: 0 0 0 2px rgba(225, 11, 11, 0.5), 0 4px 14px -4px rgba(225, 11, 11, 0.18);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(225, 11, 11, 0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .group-line-item.is-just-collapsed > .group-line-card {
    animation: none;
    box-shadow: 0 0 0 2px rgba(225, 11, 11, 0.5);
  }
}
</style>

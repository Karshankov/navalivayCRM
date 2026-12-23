<template>
  <div class="min-h-[calc(100dvh-var(--app-safe-top,0px))] customer-page-surface">
    <!-- Шапка сборки лота держится поверх смены категорий (:key=screenKey),
         чтобы шкала шагов и заголовки плавно анимировались при переходе. -->
    <div v-if="lotsStore.isAssembling" class="lot-assembly-header-shell">
      <LotAssemblyHeader />
    </div>

    <!-- Мгновенная смена категории с эталонным каскадом .page-enter / .rise -->
    <div
      ref="qnavScreenRef"
      :key="screenKey"
      class="qnav-screen"
      :class="{
        'qnav-screen--with-notice': showCompatibilityNotice,
        'qnav-screen--lot-assembling': lotsStore.isAssembling,
        'qnav-screen--lot-red': lotsStore.isAssembling && props.slug !== 'zhidkosti',
        'qnav-screen--lot-single': lotsStore.isSingleChoiceStep && props.slug !== 'zhidkosti',
        'is-category-entering': isCategoryEntering,
      }"
    >
        <div v-if="showCompatibilityNotice && !lotsStore.isAssembling" class="compatibility-notice-sticky page-enter">
          <div class="compatibility-notice-inner">
            <CompatibilityNotice />
          </div>
        </div>

        <div class="main-content-wrapper">
          <!-- Воздух над поиском: категория и так названа активной
               кнопкой в навигации снизу, дублировать её заголовком
               незачем. Отступ просто отделяет шапку от края экрана. -->
          <div v-if="!showCompatibilityNotice && !lotsStore.isAssembling" class="category-top-space" aria-hidden="true" />

          <div v-if="cartStore.editingOrderId && !lotsStore.isAssembling" class="edit-order-banner">
            <div><b>Редактирование заказа</b><small>Изменения пока не сохранены</small></div>
            <button type="button" @click="exitOrderEdit">К заказу</button>
          </div>
          <div
            v-if="showSearch && !lotsStore.isAssembling"
            ref="searchBar"
            class="category-content category-filters--last page-enter"
            :class="{
              'search-pinned': isFlavorSearchActive,
              'search-overlay-open': searchOverlayOpen,
            }"
          >
            <CategoryFilterBar
              ref="filterBarRef"
              v-model:search-query="searchQuery"
              :profile="storefrontFiltersProfile"
              :result-count="resultCount"
              :search-active="isFlavorSearchActive"
              :is-searching="catalogStore.isLoading"
              search-only
              @search-focus="onSearchFocus"
              @search-clear="onSearchClear"
            />
          </div>
          <div v-if="showSearch && isFlavorSearchActive" class="search-pinned-spacer" aria-hidden="true" />
          <div v-if="showSearch && isFlavorSearchActive && !catalogStore.isLoading && !resultCount" class="category-content search-empty">
            <strong>Не нашли этот вкус</strong>
            <p v-if="filterHasActiveFilters">Попробуйте убрать фильтры или изменить запрос.</p>
            <p v-else>Попробуйте ввести другой вкус</p>
            <button v-if="filterHasActiveFilters" type="button" class="search-empty__reset" @click="clearFilters">Сбросить фильтры</button>
          </div>

          <!-- Никобустер (из «Вдруг пригодится» / cross-sell категории) -->
          <div
            v-if="nicoboosterProduct && !wholesaleStore.isWholesale && !isFlavorSearchActive && !lotsStore.isAssembling"
            class="category-content page-enter"
            style="margin-bottom: 10px"
          >
            <NicoboosterTile
              :product="nicoboosterProduct"
              :quantity="getUngroupedQuantity(nicoboosterProduct.id)"
              :can-add="canAddUngrouped(nicoboosterProduct)"
              @add="handleUngroupedAdd(nicoboosterProduct, $event)"
              @increment="handleUngroupedIncrement(nicoboosterProduct, $event)"
              @decrement="decrementUngroupedQuantity(nicoboosterProduct)"
            />
          </div>

      <section class="category-content">
          <div
            v-if="!showLiquidShowcase && groupCards.length && activeGroupCard && !isFlavorSearchActive"
            key="group-focus"
            class="group-focus-panel page-enter"
          >
            <div class="group-focus-media" :style="groupFocusStyle"></div>
            <div class="group-focus-overlay"></div>
            <div class="group-focus-content">
              <div class="group-focus-top">
                <button class="back-chip" @click="backToGroups">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <path d="M15 18l-6-6 6-6" />
                  </svg>
                  {{ selectedCategory?.name }}
                </button>
                <span class="group-focus-count"
                  >{{
                    activeGroupCard?.totalProductCount ??
                    activeGroupCard?.productCount
                  }}
                  вкусов</span
                >
              </div>
              <h3 class="group-focus-title">{{ activeGroupCard?.name }}</h3>
              <p class="group-focus-meta">
                Линейка выбрана и готова к просмотру
              </p>
            </div>
          </div>

          <div
            v-else-if="!showLiquidShowcase && groupCards.length"
            key="group-list"
            class="group-list-container"
          >
            <GroupLineItem
              v-for="(group, idx) in visibleGroupCards"
              :key="group.id"
              :class="{ rise: idx < 10 }"
              :style="idx < 10 ? { '--i': idx } : undefined"
              :defer-cover="idx >= 10"
              :node="group"
              :top-rank="categoryFilters.getTopRank(group.id)"
              :top-rank-by-group-id="filterTopActive ? topRankMap : undefined"
              :category-image="selectedCategory?.coverImage"
              :expanded-groups="effectiveGroupExpansionState"
              :viewed-new-arrivals="viewedNewArrivals"
              :hide-children-count="['ustrojstva', 'rashodniki'].includes(props.slug)"
              @toggle="toggleGroupExpansion"
              @productClick="openProduct"
              @showToast="showToast"
            />
          </div>

        <!-- Ничего не нашлось: у поиска своё сообщение, у фильтров — своё. -->
        <p
          v-if="!isFlavorSearchActive && !effectiveGroupCards.length && !showLiquidShowcase && groupCards.length"
          class="text-gray-600 bg-gray-100 border border-dashed border-gray-300 rounded-xl px-5 py-4 text-sm font-medium"
        >
          {{ emptySearchMessage }}
        </p>

        <!-- Прямые товары без линейки (например из «Вдруг пригодится») во время сборки лота -->
        <div
          v-if="!showLiquidShowcase && lotsStore.isAssembling && lotUngroupedProducts.length"
          class="liquid-showcase-container"
        >
          <SingleProductCard
            v-for="(product, idx) in lotUngroupedProducts"
            :key="product.id"
            :class="{ rise: idx < 10 }"
            :style="idx < 10 ? { '--i': idx } : undefined"
            :product="product"
            :quantity="getUngroupedQuantity(product.id)"
            :reserved-stock="editingReservedByProductId.get(product.id) ?? 0"
            @add="handleUngroupedAdd(product, $event)"
            @increment="handleUngroupedIncrement(product, $event)"
            @decrement="decrementUngroupedQuantity(product)"
          />
        </div>

        <p
          v-else-if="!isFlavorSearchActive && !groupCards.length && !showLiquidShowcase"
          class="text-gray-600 bg-gray-100 border border-dashed border-gray-300 rounded-xl px-5 py-4 text-sm font-medium"
        >
          Для категории пока не добавлены подгруппы - товары будут показаны в
          общем списке ниже.
        </p>

        <section
          v-if="showLiquidShowcase"
          class="liquid-showcase-container"
          ref="ungroupedContainer"
        >
          <p
            v-if="!isFlavorSearchActive && !effectiveLiquidGroups.length && (filterDiscountActive ? !visibleLiquidUngrouped.length : liquidGroups.length)"
            class="text-gray-600 bg-gray-100 border border-dashed border-gray-300 rounded-xl px-5 py-4 text-sm font-medium"
          >
            {{ emptySearchMessage }}
          </p>

          <LiquidLineTree
            v-for="(group, idx) in visibleLiquidGroups"
            :key="group.id"
            :class="{ rise: idx < 10 }"
            :style="idx < 10 ? { '--i': idx } : undefined"
            :defer-cover="idx >= 10"
            :group="group"
            :top-rank="categoryFilters.getTopRank(group.id)"
            :top-rank-by-group-id="filterTopActive ? topRankMap : undefined"
            :fallback-image="selectedCategory?.coverImage || PLACEHOLDER_IMAGE"
            :expanded-groups="effectiveLiquidExpansionState"
            :viewed-new-arrivals="viewedNewArrivals"
            :hide-children-count="['ustrojstva', 'rashodniki'].includes(props.slug)"
            @toggle="toggleLiquidExpansion"
            @showToast="showToast"
          />

          <SingleProductCard
            v-for="(product, idx) in visibleLiquidUngrouped"
            :key="product.id"
            :class="{ rise: visibleLiquidGroups.length + idx < 10 }"
            :style="visibleLiquidGroups.length + idx < 10 ? { '--i': visibleLiquidGroups.length + idx } : undefined"
            :product="product"
            :quantity="getUngroupedQuantity(product.id)"
            :reserved-stock="editingReservedByProductId.get(product.id) ?? 0"
            @add="handleUngroupedAdd(product, $event)"
            @increment="handleUngroupedIncrement(product, $event)"
            @decrement="decrementUngroupedQuantity(product)"
          />
        </section>
      </section>

      <section v-if="showProducts" class="category-content" :class="{ 'mt-12': !isFlavorSearchActive }">
        <div v-if="!isFlavorSearchActive" class="flex items-center justify-between mb-6">
          <button
            class="back-chip"
            @click="catalogStore.activeGroup ? backToGroups() : goBack()"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M15 18l-6-6 6-6" />
            </svg>
            {{
              catalogStore.activeGroup
                ? "Назад к подгруппам"
                : "Назад к категориям"
            }}
          </button>
        </div>

        <div class="category-product-card-list">
          <template
            v-if="
              catalogStore.isLoading && !visibleProducts.length
            "
          >
            <div
              v-for="n in 8"
              :key="`skeleton-${n}`"
              class="category-product-card category-product-card-skeleton animate-pulse"
              aria-hidden="true"
            >
              <span class="category-product-card-skeleton-image" />
              <span class="category-product-card-skeleton-title" />
            </div>
          </template>

          <button
            v-for="(product, idx) in visibleProducts"
            :key="product.id"
            type="button"
            class="category-product-card rise"
            :style="{ '--i': Math.min(idx, 10) }"
            @click="openProduct(product)"
          >
            <span class="category-product-card-media">
              <img
                v-if="getProductImage(product)"
                :src="getProductImage(product)!"
                alt=""
                loading="lazy"
              />
              <PhotoIcon v-else class="category-product-card-placeholder" aria-hidden="true" />
            </span>
            <span class="category-product-card-body">
              <span class="category-product-card-title">{{ product.title || "Без названия" }}</span>
              <span v-if="product.variant" class="category-product-card-variant">{{ product.variant }}</span>
              <span v-if="getProductBadges(product).length" class="category-product-card-badges">
                <span
                  v-for="(badge, index) in getProductBadges(product)"
                  :key="`${badge.type || 'badge'}-${index}`"
                  class="category-product-card-badge"
                  :style="getBadgeStyle(badge)"
                >
                  {{ getBadgeLabel(badge) }}
                </span>
              </span>
            </span>
            <span class="category-product-card-side">
              <span class="category-product-card-price">
                <b class="category-product-card-price__amount">{{ formatPrice(product.priceRub) }}</b>
                <small class="category-product-card-price__currency">BYN</small>
              </span>
              <ChevronRightIcon class="category-product-card-chevron" aria-hidden="true" />
            </span>
          </button>
        </div>

        <div
          v-if="
            !isFlavorSearchActive && !catalogStore.isLoading && !visibleProducts.length
          "
          class="text-center py-20"
        >
          <ExclamationTriangleIcon
            class="w-16 h-16 text-gray-400 mx-auto mb-4"
          />
          <h3 class="text-xl font-bold text-black mb-3">Товары не найдены</h3>
          <p class="text-gray-600 mb-6">
            Выберите другую категорию или подгруппу
          </p>
          <button
            @click="catalogStore.activeGroup ? backToGroups() : goBack()"
            class="btn-navalivay"
          >
            <span>Вернуться</span>
          </button>
        </div>
      </section>
        </div>
      </div>
    <!-- /qnav-screen -->

    <LotNextDock v-if="lotsStore.isAssembling" />

    <div v-if="!lotsStore.isAssembling" class="qnav-dock">
      <CategoryQuickNav
        :category-slug="props.slug"
        :strength-tier="filterStrengthTier"
        :top-active="filterTopActive"
        :top-loading="filterTopSalesLoading"
        :discount-active="filterDiscountActive"
        :discount-count="wholesaleStore.isWholesale ? 0 : discountedProductsCount"
        @update:top-active="toggleTopFilter()"
        @update:strength-tier="setStrengthFilter"
        @update:discount-active="toggleDiscountFilter()"
      />
    </div>

    <!-- Toast Notification -->
    <ToastNotification
      v-if="toastMessage"
      :key="toastKey"
      :message="toastMessage"
      :type="toastType"
      :duration="toastDuration"
      :bottom-offset="toastBottomOffset"
      @close="toastMessage = ''"
    />
    <CatalogOverlay
      v-model="searchQuery"
      :open="searchOverlayOpen"
      :anchor-rect="searchAnchorRect"
      @close="onOverlayClose"
      @after-leave="onOverlayAfterLeave"
      @search-started="onOverlaySearchStarted"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onBeforeUnmount, onMounted, watch, nextTick } from "vue";
import { goBack as navigateBack, onPageActivated, scrollPageTo, usePageScroller } from "@/composables/usePage";
import { preloadCategoryProductImages, warmGroupImages } from "@/utils/prefetchStorefront";
import { useRouter, useRoute } from "vue-router";
import { ChevronRightIcon, ExclamationTriangleIcon, PhotoIcon } from "@heroicons/vue/24/outline";

import {
  useCatalogStore,
  type Product,
  type Category,
  type CategoryGroup,
  type ProductBadge,
} from "@/stores/catalog";
import { useCartStore } from "@/stores/cart";
import { useCartFlight } from "@/composables/useCartFlight";
import { resolveCategoryDisplayMode } from "@/utils/categoryDisplayMode";
import { useWholesaleStore } from "@/stores/wholesale";
import SingleProductCard from "@/components/product/SingleProductCard.vue";
import NicoboosterTile from "@/components/product/NicoboosterTile.vue";
import LiquidLineTree from "@/components/product/liquid/LiquidLineTree.vue";
import { arrangeLineups } from "@/utils/lineupOrder";
import ToastNotification from "@/components/ToastNotification.vue";
import GroupLineItem from "@/components/product/GroupLineItem.vue";
import CompatibilityNotice from "@/components/product/CompatibilityNotice.vue";
import type { ProductMark } from "@/stores/catalog";
import CategoryFilterBar from "@/components/product/CategoryFilterBar.vue";
import CatalogOverlay, { type SearchAnchorRect } from "@/components/product/CatalogOverlay.vue";
import { searchFlavorGroups, MIN_QUERY_LENGTH, buildSearchStems, isProductInStock, productMatchesQuery } from "@/utils/flavorSearch";
import { hasDiscountForProduct } from "@/components/product/groupPrice";
import { useProductCardLayout } from "@/composables/useProductCardLayout";
import { useCategoryFilters, hasCachedTopSales, type StrengthTier } from "@/composables/useCategoryFilters";
import CategoryQuickNav from "@/components/CategoryQuickNav.vue";
import LotAssemblyHeader from "@/components/lots/LotAssemblyHeader.vue";
import LotNextDock from "@/components/lots/LotNextDock.vue";
import { useLotsStore } from "@/stores/lots";

const props = defineProps<{
  slug: string;
}>();

const catalogStore = useCatalogStore();
const cartStore = useCartStore();
const lotsStore = useLotsStore();
const { addItemWithFlight, notifyArrivalFrom, eventSource } = useCartFlight();
const wholesaleStore = useWholesaleStore();
const router = useRouter();
const route = useRoute();
const categoryFilters = useCategoryFilters();

function exitOrderEdit() {
  const current: Record<string, number> = {};
  for (const item of cartStore.items) {
    const key = JSON.stringify([item.productId, item.variantId || null]);
    current[key] = (current[key] || 0) + item.quantity;
  }
  const keys = new Set([...Object.keys(current), ...Object.keys(cartStore.editingOriginalItems)]);
  const changed = [...keys].some(key => (current[key] || 0) !== (cartStore.editingOriginalItems[key] || 0))
    || JSON.stringify(cartStore.editingOptions) !== JSON.stringify(cartStore.editingOriginalOptions);
  if (changed && !window.confirm('Выйти без сохранения изменений?')) return;
  cartStore.clearCart();
  cartStore.finishOrderEdit();
  void router.push('/my-order');
}

/** Ключ «экрана» категории: смена slug переключает контент с
 *  плавным переходом (fade + лёгкий сдвиг), а не пересборкой. */
const screenKey = computed(() => `screen-${props.slug}`);
const {
  topActive: filterTopActive,
  strengthTier: filterStrengthTier,
  topSalesLoading: filterTopSalesLoading,
  topSales: filterTopSales,
  hasActiveFilters: filterHasActiveFilters,
  discountActive: filterDiscountActive,
  toggleTopFilter,
  toggleStrengthFilter,
  toggleDiscountFilter,
} = categoryFilters;

function setStrengthFilter(value: string) {
  const next = value as StrengthTier | "";
  if (!next) {
    if (filterStrengthTier.value) toggleStrengthFilter(filterStrengthTier.value);
  } else if (next !== filterStrengthTier.value) {
    toggleStrengthFilter(next);
  }
}

const searchBar = ref<HTMLElement | null>(null);
const filterBarRef = ref<InstanceType<typeof CategoryFilterBar> | null>(null);
const searchQuery = ref("");
const searchOverlayOpen = ref(false);
const searchOverlayMounted = ref(false);
const searchAnchorRect = ref<SearchAnchorRect | null>(null);
const isFlavorSearchActive = computed(
  () => showSearch.value && searchQuery.value.trim().length >= MIN_QUERY_LENGTH,
);

let suppressOverlayFocus = false;
let suppressOverlayOnClear = false;

function measureSearchAnchorRect(): SearchAnchorRect | null {
  const target =
    searchBar.value?.querySelector<HTMLElement>(".filter-search") ??
    searchBar.value;
  if (!target) return null;
  const rect = target.getBoundingClientRect();
  return {
    top: Math.max(0, Math.round(rect.top)),
    left: Math.max(0, Math.round(rect.left)),
    width: Math.round(rect.width),
  };
}

function openSearchOverlay() {
  searchAnchorRect.value = measureSearchAnchorRect();
  searchOverlayOpen.value = true;
  searchOverlayMounted.value = true;
}

function onSearchFocus() {
  if (suppressOverlayFocus || isFlavorSearchActive.value) {
    suppressOverlayFocus = false;
    return;
  }
  openSearchOverlay();
}
function onSearchClear() {
  suppressOverlayFocus = true;
  suppressOverlayOnClear = true;
}
function onOverlaySearchStarted() {
  suppressOverlayFocus = true;
  searchOverlayOpen.value = false;
  void nextTick(() => {
    filterBarRef.value?.focusSearch();
  });
}
function onOverlayClose() {
  searchOverlayOpen.value = false;
  if (!isFlavorSearchActive.value) {
    searchQuery.value = "";
  }
}
function onOverlayAfterLeave() {
  searchOverlayMounted.value = false;
}

function clearFilters() {
  filterStrengthTier.value = null;
  filterTopActive.value = false;
  filterDiscountActive.value = false;
}

const emptySearchMessage = "По выбранным фильтрам линеек не найдено. Сбросьте фильтры и попробуйте снова.";
const toastMessage = ref("");
const toastType = ref<"error" | "success" | "info">("info");
const toastKey = ref(0);
const toastDuration = ref(3500);

function showToast(
  message: string,
  type: "error" | "success" | "info" = "info",
) {
  toastMessage.value = message;
  toastType.value = type;

  const msg = message.toLowerCase();
  const isOutOfStock =
    msg.includes("в наличии больше нет") || msg.includes("нет в наличии");

  toastDuration.value = isOutOfStock ? 3000 : 3500;
  toastKey.value++;
}

// Контейнеры для адаптации шрифтов
const ungroupedContainer = ref<HTMLElement | null>(null);

// Используем новый композабл для адаптации шрифтов
const { adjustFontSizes: adjustUngroupedFontSizes } =
  useProductCardLayout(ungroupedContainer);

const PLACEHOLDER_IMAGE = "/placeholder-category.png";

const categories = computed<Category[]>(() => catalogStore.categories);

const selectedCategory = computed<Category | null>(() => {
  return (
    categories.value.find((category) => category.slug === props.slug) ?? null
  );
});

/** Плашка консультации: категория расходников (картриджи, испарители, баки). */
const showCompatibilityNotice = computed(
  () => props.slug === "rashodniki" && !wholesaleStore.isWholesale,
);

const storefrontFiltersProfile = computed(
  () => selectedCategory.value?.storefrontFiltersProfile ?? "none",
);

/**
 * Разделы, где есть поиск по вкусам.
 *
 * Ищем только там, где вкусы — это и есть товар: жидкости, снюс, одноразки
 * и кальянка. В расходниках и устройствах вкусов нет (там цвета, сопротивления
 * и аксессуары), поэтому поля поиска там не показываем.
 */
const FLAVOR_CATEGORY_SLUGS = ["zhidkosti", "snyus-i-plastiny", "odnorazki", "kalyanka"];

const showSearch = computed(() => FLAVOR_CATEGORY_SLUGS.includes(props.slug));

const showCategoryFilters = computed(() =>
  ["zhidkosti", "snyus-i-plastiny", "odnorazki", "ustrojstva"].includes(props.slug),
);

const topRankMap = computed(() => {
  const map: Record<string, number> = {};
  categoryFilters.topRankByGroupId.value.forEach((rank, groupId) => {
    map[groupId] = rank;
  });
  return map;
});

async function prefetchCurrentCategoryImages() {
  const categoryId = selectedCategory.value?.id;
  if (!categoryId) {
    return;
  }

  await Promise.all([
    catalogStore.loadCategoryImages([categoryId]),
    catalogStore.loadGroupImagesForCategory(categoryId),
  ]);
}

async function prefetchChildGroupImages(groupId: string) {
  const categoryId = selectedCategory.value?.id;
  if (!categoryId) {
    return;
  }

  await catalogStore.loadGroupImagesForCategory(categoryId, groupId);
}

function collectVisibleGroupIds(groups: Array<{ id: string; children?: Array<{ id: string }> }>): string[] {
  const ids: string[] = [];
  const walk = (group: { id: string; children?: Array<{ id: string }> }) => {
    ids.push(group.id);
    (group.children ?? []).forEach((child) => walk(child));
  };
  groups.forEach((group) => walk(group));
  return ids;
}

async function prefetchVisibleFilterGroupImages() {
  if (!filterHasActiveFilters.value) {
    return;
  }

  const categoryId = selectedCategory.value?.id;
  if (!categoryId) {
    return;
  }

  const ids = new Set<string>();
  if (filterTopActive.value) {
    filterTopSales.value.forEach((item) => {
      if (item.groupId) {
        ids.add(String(item.groupId));
      }
    });
  }

  if (showLiquidShowcase.value) {
    collectVisibleGroupIds(filteredLiquidGroups.value).forEach((groupId) => ids.add(groupId));
  } else {
    collectVisibleGroupIds(filteredGroupCards.value).forEach((groupId) => ids.add(groupId));
  }

  if (!ids.size) {
    return;
  }

  await catalogStore.loadGroupImages([...ids]);
}

const resolvedDisplayMode = computed<"default" | "liquid" | "visual">(() =>
  resolveCategoryDisplayMode(selectedCategory.value, catalogStore.allProducts.length ? catalogStore.allProducts : catalogStore.products),
);
const isLiquidCategory = computed(() => resolvedDisplayMode.value === "liquid");
const showLiquidShowcase = computed(() => isLiquidCategory.value);

type GroupCard = CategoryGroup & {
  depth: number;
  previewImage: string;
  isActive: boolean;
};
type GroupCardNode = GroupCard & {
  children: GroupCardNode[];
  products: Product[];
};
type LiquidGroup = {
  id: string;
  name: string;
  slug: string;
  order: number;
  coverImage: string | null;
  /** Расположение обложки из CRM: множитель масштаба в процентах. */
  coverZoom?: number | null;
  /** Сдвиг обложки вбок в процентах. */
  coverShift?: number | null;
  /** Сдвиг обложки по вертикали в процентах. */
  coverOffsetY?: number | null;
  /** Кадр настроен руками: автоподбор не применяется. */
  coverManual?: boolean | null;
  products: Product[];
  productCount: number;
  badge?: string | null;
  badgeColor?: string | null;
  metaLabel?: string | null;
  metaValue?: string | null;
  strengthTier?: string | null;
  isNew?: boolean;
  newSince?: string | null;
  mark?: ProductMark | null;
  children: LiquidGroup[];
};

// Состояние раскрытия для линеек (включая подлинейки)
const groupExpansionState = ref<Record<string, boolean>>({});

function isGroupExpanded(groupId: string): boolean {
  return groupExpansionState.value[groupId] ?? false;
}

function toggleGroupExpansion(groupId: string) {
  if (isFlavorSearchActive.value) return toggleSearchGroup(groupId);
  const nextExpanded = !isGroupExpanded(groupId);

  groupExpansionState.value[groupId] = nextExpanded;

  if (nextExpanded) {
    markNewArrivalViewed(groupId);
    void prefetchChildGroupImages(groupId);
  }
}

/** Глобальный O(N) индекс всех товаров по categoryId и groupId:
 *  строится ОДИН раз при загрузке/обновлении каталога, поэтому переключение
 *  между вкладками (Жидкости ↔ Снюс ↔ Расходники ↔ Устройства) работает за O(1) без фильтрации массива. */
interface CategoryBucket {
  all: Product[];
  byGroup: Map<string, Product[]>;
  ungrouped: Product[];
}

const EMPTY_CATEGORY_BUCKET: CategoryBucket = {
  all: [],
  byGroup: new Map(),
  ungrouped: [],
};

const globalProductsByCategory = computed<Map<string, CategoryBucket>>(() => {
  const productsPool = catalogStore.allProducts.length
    ? catalogStore.allProducts
    : catalogStore.products;
  const lotAllowedIds = lotsStore.isAssembling ? lotsStore.currentStepAllowedProductIds : null;
  const map = new Map<string, CategoryBucket>();
  for (const product of productsPool) {
    if (lotAllowedIds) {
      if (!lotAllowedIds.has(String(product.id))) continue;
    } else if (product.isCrossSell) {
      // Товары из «Вдруг пригодится» (cross-sell) не показываются в обычном каталоге —
      // только в сборке лота, где они выбраны (и в своей спец-плитке кросс-селла).
      continue;
    }
    const catId = product.categoryId;
    if (!catId) continue;
    let bucket = map.get(catId);
    if (!bucket) {
      bucket = { all: [], byGroup: new Map(), ungrouped: [] };
      map.set(catId, bucket);
    }
    bucket.all.push(product);
    if (product.groupId) {
      let grp = bucket.byGroup.get(product.groupId);
      if (!grp) {
        grp = [];
        bucket.byGroup.set(product.groupId, grp);
      }
      grp.push(product);
    } else {
      bucket.ungrouped.push(product);
    }
  }
  return map;
});

const categoryProductsIndex = computed<CategoryBucket>(() => {
  const category = selectedCategory.value;
  if (!category) return EMPTY_CATEGORY_BUCKET;
  return globalProductsByCategory.value.get(category.id) ?? EMPTY_CATEGORY_BUCKET;
});

const categoryProductsAll = computed<Product[]>(() => categoryProductsIndex.value.all);
const lotUngroupedProducts = computed<Product[]>(() =>
  lotsStore.isAssembling ? categoryProductsIndex.value.ungrouped : [],
);

const groupCards = computed<GroupCardNode[]>(() => {
  if (showLiquidShowcase.value || !selectedCategory.value) return [];

  const groups = selectedCategory.value.groups;
  const byGroup = categoryProductsIndex.value.byGroup;
  const nodes = new Map<string, GroupCardNode>();

  // Создаём узлы для всех групп за O(G)
  for (const group of groups) {
    const groupProducts = byGroup.get(group.id) ?? [];
    nodes.set(group.id, {
      ...group,
      depth: 0,
      previewImage: group.coverImage || PLACEHOLDER_IMAGE,
      isActive: catalogStore.activeGroup === group.slug,
      children: [],
      products: groupProducts,
      productCount: groupProducts.length,
    });
  }

  const roots: GroupCardNode[] = [];

  // Строим иерархию за O(G)
  nodes.forEach((node) => {
    const parentId = node.parentId ? String(node.parentId) : null;
    if (parentId && nodes.has(parentId)) {
      const parent = nodes.get(parentId)!;
      node.depth = parent.depth + 1;
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  });

  // Новинка выходит из своей линейки наверх, дальше обычный порядок.
  const arranged = arrangeLineups(roots);

  const pruneGroupCards = (list: GroupCardNode[]): GroupCardNode[] => {
    const out: GroupCardNode[] = [];
    for (const node of list) {
      const prunedChildren = pruneGroupCards(node.children);
      const childTotal = prunedChildren.reduce((s, c) => s + (c.totalProductCount ?? c.products.length), 0);
      const total = node.products.length + childTotal;
      if (total > 0) {
        out.push({
          ...node,
          children: prunedChildren,
          productCount: node.products.length,
          totalProductCount: total,
        });
      }
    }
    return out;
  };

  return pruneGroupCards(arranged);
});

const liquidStructure = computed(() => {
  if (!showLiquidShowcase.value || !selectedCategory.value) {
    return { groups: [] as LiquidGroup[], ungrouped: [] as Product[] };
  }

  const category = selectedCategory.value;
  const { byGroup, ungrouped } = categoryProductsIndex.value;

  // Строим иерархическое дерево для liquid-режима за O(G)
  const groupMap = new Map<string, LiquidGroup>();
  const parentIdByGroup = new Map<string, string | null>();

  for (const group of category.groups) {
    const groupProducts = byGroup.get(group.id) ?? [];
    parentIdByGroup.set(group.id, group.parentId ? String(group.parentId) : null);
    groupMap.set(group.id, {
      id: group.id,
      name: group.name,
      slug: group.slug,
      order: group.order ?? 0,
      coverImage: group.coverImage || null,
      coverZoom: (group as any).coverZoom ?? null,
      coverShift: (group as any).coverShift ?? null,
      coverOffsetY: (group as any).coverOffsetY ?? null,
      coverManual: (group as any).coverManual ?? null,
      products: groupProducts,
      productCount: groupProducts.length,
      badge: group.badge ?? null,
      badgeColor: group.badgeColor ?? null,
      metaLabel: group.metaLabel ?? null,
      metaValue: group.metaValue ?? null,
      strengthTier: group.strengthTier ?? null,
      isNew: group.isNew ?? false,
      newSince: group.newSince ?? null,
      mark: group.mark ?? null,
      children: [],
    });
  }

  const roots: LiquidGroup[] = [];

  groupMap.forEach((group) => {
    const parentId = parentIdByGroup.get(group.id);
    if (parentId && groupMap.has(parentId)) {
      groupMap.get(parentId)!.children.push(group);
    } else {
      roots.push(group);
    }
  });

  const arranged = arrangeLineups(roots);

  const pruneLiquidGroups = (list: LiquidGroup[]): LiquidGroup[] => {
    const out: LiquidGroup[] = [];
    for (const g of list) {
      const prunedChildren = pruneLiquidGroups(g.children);
      if (g.products.length > 0 || prunedChildren.length > 0) {
        out.push({ ...g, children: prunedChildren });
      }
    }
    return out;
  };

  const liquidGroups = pruneLiquidGroups(arranged);

  return { groups: liquidGroups, ungrouped };
});

const liquidGroups = computed(() => liquidStructure.value.groups);

function matchesDiscount(product: Product) {
  if (!filterDiscountActive.value) return true;
  if (!isFlavorSearchActive.value || !product.hasVariants || !product.variants?.length)
    return hasDiscountForProduct(product);
  return product.variants.some(variant =>
    variant.hasDiscount && variant.isAvailable !== false && (variant.stock ?? 1) > 0,
  );
}

// Сначала ограничиваем товары по вкусу и наличию. Так скидка на другой
// вкус той же линейки не добавит её в выдачу, а «Топ» сохранит ранги.
function searchGroups<G extends CategoryGroup & { products: Product[]; children: G[] }>(groups: G[]): G[] {
  const matches = searchFlavorGroups<Product, G>(groups, categoryProductsAll.value.filter(matchesDiscount), searchQuery.value);
  const nodes = matches.map(({ group, products }) => ({
    ...group, products, children: [], isNew: false,
  }));
  return categoryFilters.filterGroupTree(nodes).map(node => ({
    ...node, productCount: node.products.length, totalProductCount: node.products.length,
  }));
}

const filteredLiquidGroups = computed(() =>
  categoryFilters.filterGroupTree(liquidGroups.value),
);

const filteredGroupCards = computed(() =>
  categoryFilters.filterGroupTree(groupCards.value),
);

const effectiveLiquidGroups = computed<LiquidGroup[]>(() =>
  isFlavorSearchActive.value ? searchGroups(liquidGroups.value) : filteredLiquidGroups.value,
);

const qnavScreenRef = ref<HTMLElement | null>(null);
const isCategoryEntering = ref(false);
let categoryEnterTimer: number | null = null;

function triggerCategoryEnterCascade() {
  if (typeof window === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  if (categoryEnterTimer !== null) {
    window.clearTimeout(categoryEnterTimer);
  }
  if (isCategoryEntering.value) {
    isCategoryEntering.value = false;
    window.requestAnimationFrame(() => {
      isCategoryEntering.value = true;
    });
  } else {
    isCategoryEntering.value = true;
  }
  categoryEnterTimer = window.setTimeout(() => {
    isCategoryEntering.value = false;
    categoryEnterTimer = null;
  }, 620);
}

const INITIAL_GROUP_BATCH = 14;
const GROUP_BATCH_STEP = 28;
const isTestEnv = import.meta.env.MODE === "test";
const renderedGroupLimit = ref<number>(
  isTestEnv ? Number.MAX_SAFE_INTEGER : INITIAL_GROUP_BATCH,
);
let progressiveMountRaf: number | null = null;
let deferredPreloadTimer: number | null = null;

function cancelProgressiveMount() {
  if (progressiveMountRaf !== null && typeof window !== "undefined") {
    window.cancelAnimationFrame(progressiveMountRaf);
    progressiveMountRaf = null;
  }
}

function scheduleProgressiveGroupMount() {
  if (isTestEnv || typeof window === "undefined") {
    renderedGroupLimit.value = Number.MAX_SAFE_INTEGER;
    return;
  }
  cancelProgressiveMount();
  renderedGroupLimit.value = INITIAL_GROUP_BATCH;

  // Даём браузеру отрисовать первый экран и запустить CSS-каскад .rise без нагрузки,
  // а затем догружаем карточки ниже сгиба порциями по кадрам.
  let warmupFrames = 2;
  const pump = () => {
    progressiveMountRaf = null;
    if (warmupFrames > 0) {
      warmupFrames -= 1;
      progressiveMountRaf = window.requestAnimationFrame(pump);
      return;
    }
    const total = Math.max(
      effectiveLiquidGroups.value.length,
      effectiveGroupCards.value.length,
      1,
    );
    if (renderedGroupLimit.value >= total) {
      renderedGroupLimit.value = Number.MAX_SAFE_INTEGER;
      return;
    }
    renderedGroupLimit.value += GROUP_BATCH_STEP;
    progressiveMountRaf = window.requestAnimationFrame(pump);
  };
  progressiveMountRaf = window.requestAnimationFrame(pump);
}

onBeforeUnmount(() => {
  cancelProgressiveMount();
  if (deferredPreloadTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(deferredPreloadTimer);
    deferredPreloadTimer = null;
  }
  if (categoryEnterTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(categoryEnterTimer);
    categoryEnterTimer = null;
  }
});

watch(isFlavorSearchActive, (active, prevActive) => {
  if (prevActive && !active) {
    if (suppressOverlayOnClear) {
      suppressOverlayOnClear = false;
      return;
    }
    if (filterBarRef.value?.isFocused?.()) {
      openSearchOverlay();
    }
  }
});

const visibleLiquidGroups = computed<LiquidGroup[]>(() => {
  const list = effectiveLiquidGroups.value;
  if (isFlavorSearchActive.value || renderedGroupLimit.value >= list.length) {
    return list;
  }
  return list.slice(0, renderedGroupLimit.value);
});

const effectiveGroupCards = computed<GroupCardNode[]>(() =>
  isFlavorSearchActive.value ? searchGroups(groupCards.value) : filteredGroupCards.value,
);

const visibleGroupCards = computed<GroupCardNode[]>(() => {
  const list = effectiveGroupCards.value;
  if (isFlavorSearchActive.value || renderedGroupLimit.value >= list.length) {
    return list;
  }
  return list.slice(0, renderedGroupLimit.value);
});

scheduleProgressiveGroupMount();

const pageScroller = usePageScroller();

// Результаты изначально открыты. Сворачивание не меняет состояние обычного каталога.
const searchExpansion = ref<Record<string, boolean>>({});
watch([searchQuery, filterStrengthTier, filterTopActive, filterDiscountActive], () => {
  searchExpansion.value = {};
  if (searchBar.value && (isFlavorSearchActive.value || searchBar.value.classList.contains("search-pinned"))) {
    const parent = searchBar.value.offsetParent;
    if (parent && parent.getBoundingClientRect().top < 0) scrollPageTo(pageScroller, 0);
  }
});
function toggleSearchGroup(id: string) {
  searchExpansion.value[id] = !(searchExpansion.value[id] ?? true);
}
function expandedResults<G extends { id: string; children?: G[] }>(groups: G[]): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  const visit = (group: G) => {
    result[group.id] = searchExpansion.value[group.id] ?? true;
    (group.children ?? []).forEach(visit);
  };
  groups.forEach(visit);
  return result;
}
const effectiveLiquidExpansionState = computed(() =>
  isFlavorSearchActive.value ? expandedResults(effectiveLiquidGroups.value) : liquidExpansionState.value,
);
const effectiveGroupExpansionState = computed(() =>
  isFlavorSearchActive.value ? expandedResults(effectiveGroupCards.value) : groupExpansionState.value,
);

const liquidUngrouped = computed(() => liquidStructure.value.ungrouped);

const liquidExpansionState = ref<Record<string, boolean>>({});

watch(
  () => [lotsStore.activeLot?.id, lotsStore.currentStepIndex],
  () => {
    liquidExpansionState.value = {};
    groupExpansionState.value = {};
  },
);

/* Линейки, которые открывали в этом посещении экрана: эффект «Новинка»
   у них больше не играет. Живёт вместе с раскрытием — отдельного
   хранилища не заводим. */
const viewedNewArrivals = ref<Record<string, boolean>>({});

/** Помечает линейку просмотренной: эффект новинки у неё гаснет. */
function markNewArrivalViewed(groupId: string) {
  if (viewedNewArrivals.value[groupId]) return;
  viewedNewArrivals.value[groupId] = true;
}

function collectLiquidGroupIds(groups: LiquidGroup[]): string[] {
  const ids: string[] = [];

  const visit = (group: LiquidGroup) => {
    ids.push(group.id);
    group.children.forEach(visit);
  };

  groups.forEach(visit);
  return ids;
}

watch(
  () => collectLiquidGroupIds(liquidGroups.value),
  (ids) => {
    if (!showLiquidShowcase.value) {
      liquidExpansionState.value = {};
      return;
    }

    const nextState: Record<string, boolean> = {};
    ids.forEach((id) => {
      nextState[id] = liquidExpansionState.value[id] ?? false;
    });
    liquidExpansionState.value = nextState;
  },
  { immediate: true },
);

watch(
  () => selectedCategory.value?.id,
  (categoryId) => {
    liquidExpansionState.value = {};
    groupExpansionState.value = {};

    if (categoryId) {
      void prefetchCurrentCategoryImages();
    }
  },
  { immediate: true },
);

watch(
  () =>
    [
      filterHasActiveFilters.value,
      filterTopActive.value,
      filterStrengthTier.value,
      filterTopSales.value.map((item) => item.groupId).join(","),
      showLiquidShowcase.value
        ? collectVisibleGroupIds(filteredLiquidGroups.value).join(",")
        : collectVisibleGroupIds(filteredGroupCards.value).join(","),
    ].join("|"),
  () => {
    if (!filterHasActiveFilters.value) {
      return;
    }
    void prefetchVisibleFilterGroupImages();
  },
);

const searchStems = computed(() => buildSearchStems(searchQuery.value));
function matchesFlavor(product: Product) {
  return isProductInStock(product) && productMatchesQuery(product, searchStems.value);
}

const visibleLiquidUngrouped = computed(() => {
  if (filterTopActive.value || filterStrengthTier.value) return [];
  return liquidUngrouped.value.filter(product =>
    (!isFlavorSearchActive.value || matchesFlavor(product)) &&
    matchesDiscount(product),
  );
});

const resultCount = computed(() => {
  const ungrouped = showLiquidShowcase.value ? visibleLiquidUngrouped.value : visibleProducts.value;
  const groups = showLiquidShowcase.value ? effectiveLiquidGroups.value : effectiveGroupCards.value;
  return groups.reduce((count, group) => count + group.products.length, ungrouped.length);
});

const discountedCategoryProducts = computed(() =>
  categoryProductsAll.value.filter((product) => hasDiscountForProduct(product)),
);

const discountedProductsCount = computed(() => discountedCategoryProducts.value.length);

watch(discountedProductsCount, (count) => {
  if (!count && filterDiscountActive.value) toggleDiscountFilter();
});

const visibleProducts = computed(() => {
  if (isFlavorSearchActive.value) {
    return categoryProductsAll.value.filter(product =>
      (!groupCards.value.length || !product.groupId) && !filterStrengthTier.value &&
      matchesFlavor(product) && matchesDiscount(product) &&
      (!filterTopActive.value || (product.groupId && topRankMap.value[product.groupId])),
    );
  }
  if (!filterDiscountActive.value) {
    const lotAllowedIds = lotsStore.isAssembling ? lotsStore.currentStepAllowedProductIds : null;
    const baseList = filterTopActive.value
      ? catalogStore.filteredProducts.filter((product) => product.groupId && topRankMap.value[String(product.groupId)])
      : catalogStore.filteredProducts;
    return lotAllowedIds
      ? baseList.filter((product) => lotAllowedIds.has(String(product.id)))
      : baseList.filter((product) => !product.isCrossSell);
  }

  const group = catalogStore.activeGroup;
  const query = catalogStore.searchQuery.toLowerCase();
  return discountedCategoryProducts.value.filter((product) =>
    (!filterTopActive.value || (product.groupId && topRankMap.value[String(product.groupId)])) &&
    (!group || product.groupSlug === group) &&
    (!query || product.title.toLowerCase().includes(query) ||
      product.description.toLowerCase().includes(query)),
  );
});

const activeGroupCard = computed(() => {
  if (!catalogStore.activeGroup) return null;
  return (
    groupCards.value.find((group) => group.slug === catalogStore.activeGroup) ??
    null
  );
});

const groupFocusStyle = computed(() => {
  const image =
    activeGroupCard.value?.previewImage ||
    selectedCategory.value?.coverImage ||
    PLACEHOLDER_IMAGE;
  return { backgroundImage: `url(${image})` };
});

const showProducts = computed(() => {
  if (showLiquidShowcase.value) {
    return false;
  }
  if (!selectedCategory.value) {
    return false;
  }
  if (isFlavorSearchActive.value) return !groupCards.value.length || visibleProducts.value.length > 0;
  if (resolvedDisplayMode.value === "visual") {
    return true;
  }
  if (!selectedCategory.value.groups.length) {
    return true;
  }
  return catalogStore.activeGroup !== null;
});

// Тост над футером: нижняя кнопка корзины убрана, смещение не нужно.
const toastBottomOffset = computed(() =>
  "calc(var(--app-bottom-tab-bar-height, 130px) + 20px)",
);

function getProductBadges(product: Product): ProductBadge[] {
  if (!Array.isArray(product.badges)) {
    return [];
  }
  return product.badges.filter((badge): badge is ProductBadge =>
    Boolean(badge && (badge.label || badge.type)),
  );
}

function getBadgeLabel(badge: ProductBadge) {
  return badge.label || badge.type || "";
}

function getBadgeStyle(badge: ProductBadge) {
  const style: Record<string, string> = {};
  if (badge.color) {
    style.backgroundColor = badge.color;
    style.borderColor = badge.color;
  }
  return style;
}

function formatPrice(price: number): string {
  return price.toLocaleString("ru-RU");
}

function getProductImage(product: Product): string | null {
  // Для товаров с вариантами берём изображение первого варианта
  if (
    product.hasVariants &&
    product.variants?.length &&
    product.variants[0].images?.length
  ) {
    return product.variants[0].images[0];
  }

  // Сначала проверяем загруженные изображения
  if (product.images?.[0]) {
    return product.images[0];
  }

  // Если нет изображений, ищем ссылку на картинку в links
  if (product.links?.length) {
    for (const link of product.links) {
      // Проверяем что URL ведёт на картинку
      const url = link.url?.toLowerCase() || "";
      if (url.match(/\.(jpg|jpeg|png|gif|webp|svg)(\?.*)?$/i)) {
        return link.url;
      }
    }

    // Если не нашли картинку по расширению, пробуем первую ссылку как потенциальную картинку
    // (для ссылок без расширения в URL, например CDN)
    return product.links[0]?.url || null;
  }

  return null;
}

function goBack() {
  navigateBack(router, { name: "home" });
}

async function backToGroups() {
  await catalogStore.setActiveGroup(null);
}

function openProduct(product: Product) {
  catalogStore.currentProduct = product;
  router.push({ name: "product", params: { id: product.id } });
  catalogStore.fetchProduct(product.id);
}

function toggleLiquidExpansion(groupId: string) {
  if (isFlavorSearchActive.value) return toggleSearchGroup(groupId);
  const nextExpanded = !isLiquidGroupExpanded(groupId);

  liquidExpansionState.value[groupId] = nextExpanded;

  /* Открытие линейки гасит её эффект новинки — и больше его не вернуть
     до перезахода на экран. Ставим и при закрытии: линейку уже видели. */
  markNewArrivalViewed(groupId);

  if (nextExpanded) {
    markNewArrivalViewed(groupId);
    void prefetchChildGroupImages(groupId);
  }
}

function isLiquidGroupExpanded(groupId: string): boolean {
  return liquidExpansionState.value[groupId] ?? false;
}

const crossSellItems = computed<Product[]>(() => {
  return catalogStore.crossSellProducts[props.slug] ?? [];
});

/* Никобустер приходит кросс-селлом («Вдруг пригодится»): товар лежит
   в расходниках, а предлагается в жидкостях. */
const nicoboosterProduct = computed<Product | null>(() => {
  const items = crossSellItems.value;
  return (
    items.find(
      (p) =>
        p.title.toLowerCase().includes("никобустер") ||
        p.title.toLowerCase().includes("nikobuster") ||
        p.title.toLowerCase().includes("nica booster"),
    ) ?? null
  );
});

// Ungrouped товары без линейки - cart functions
function getUngroupedQuantity(productId: string): number {
  if (lotsStore.isAssembling) {
    return lotsStore.getStepOptionQty(productId, null);
  }
  const item = cartStore.items.find((item) => item.productId === productId);
  return item ? item.quantity : 0;
}

function canAddUngrouped(product: Product) {
  if (lotsStore.isSingleChoiceStep && getUngroupedQuantity(product.id) > 0) {
    return true;
  }
  if (product.isAvailable === false && !(cartStore.editingReservedStock[JSON.stringify([product.id, null])] > 0)) {
    return false;
  }
  if (typeof product.stock === "number") {
    const reserved = cartStore.editingReservedStock[JSON.stringify([product.id, null])] || 0;
    const stock = Math.max(product.stock, 0) + reserved;
    if (stock === 0) {
      return false;
    }
    return getUngroupedQuantity(product.id) < stock;
  }
  return true;
}

function handleUngroupedAdd(product: Product, event?: MouseEvent) {
  if (lotsStore.isSingleChoiceStep) {
    if (getUngroupedQuantity(product.id) > 0) {
      lotsStore.selectOptionInCurrentStep(product.id, null, 1, { toggle: true });
      return;
    }
    if (!canAddUngrouped(product)) {
      showToast("Товара нет в наличии", "error");
      return;
    }
    lotsStore.selectOptionInCurrentStep(product.id, null, 1);
    return;
  }
  if (!canAddUngrouped(product)) {
    if (
      product.isAvailable === false ||
      (typeof product.stock === "number" && product.stock <= 0)
    ) {
      showToast("Товара нет в наличии", "error");
    } else {
      showToast("В наличии больше нет", "error");
    }
    return;
  }
  addItemWithFlight(product, 1, null, eventSource(event));
}

function handleUngroupedIncrement(product: Product, event?: MouseEvent) {
  if (lotsStore.isSingleChoiceStep) {
    if (getUngroupedQuantity(product.id) > 0) {
      lotsStore.selectOptionInCurrentStep(product.id, null, 1, { toggle: true });
      return;
    }
    if (!canAddUngrouped(product)) {
      showToast("Товара нет в наличии", "error");
      return;
    }
    lotsStore.selectOptionInCurrentStep(product.id, null, 1);
    return;
  }
  if (!canAddUngrouped(product)) {
    if (
      product.isAvailable === false ||
      (typeof product.stock === "number" && product.stock <= 0)
    ) {
      showToast("Товара нет в наличии", "error");
    } else {
      showToast("В наличии больше нет", "error");
    }
    return;
  }
  const currentQty = getUngroupedQuantity(product.id);
  if (currentQty > 0) {
    cartStore.updateQuantity(product.id, currentQty + 1);
    notifyArrivalFrom(eventSource(event), product);
  } else {
    addItemWithFlight(product, 1, null, eventSource(event));
  }
}

function decrementUngroupedQuantity(product: Product) {
  const currentQty = getUngroupedQuantity(product.id);
  if (currentQty > 1) {
    cartStore.updateQuantity(product.id, currentQty - 1);
  } else if (currentQty === 1) {
    cartStore.removeItem(product.id);
  }
}

// При изменении корзины адаптируем шрифты карточек вне линеек.
watch(
  () => [
    cartStore.items.length,
    cartStore.items.map((i) => i.quantity).join(","),
  ],
  () => {
    if (showLiquidShowcase.value || !showProducts.value) return;
    // Задержка для завершения рендеринга DOM
    nextTick(() => {
      setTimeout(() => {
        adjustUngroupedFontSizes();
      }, 50);
    });
  },
  { flush: "post" },
);

async function syncCategoryFilters() {
  categoryFilters.resetFilters();
  const category = selectedCategory.value;
  if (!category?.id || !showCategoryFilters.value) {
    categoryFilters.topSales.value = [];
    return;
  }
  await categoryFilters.loadTopSales(category.id, 5);
}

function preloadVisibleCategoryImages(slug: string) {
  if (lotsStore.isAssembling) {
    const allowed = lotsStore.currentStepAllowedProductIds;
    if (allowed.size > 0) {
      const lotProducts = catalogStore.products.filter((p) => allowed.has(String(p.id)));
      warmGroupImages(lotProducts);
    }
    return;
  }
  preloadCategoryProductImages(catalogStore.products, slug);
}

onMounted(async () => {
  // Инициализируем каталог если ещё не загружен
  if (!catalogStore.categories.length) {
    await catalogStore.initialize();
  }

  // Устанавливаем активную категорию (синхронно, если allProducts уже в памяти)
  void catalogStore.setActiveCategory(props.slug);
  void catalogStore.fetchCrossSell(props.slug);
  void syncCategoryFilters();
  preloadVisibleCategoryImages(props.slug);
});

onPageActivated(() => {
  if (props.slug && catalogStore.activeCategory !== props.slug) {
    void catalogStore.setActiveCategory(props.slug);
    void syncCategoryFilters();
  }
  if (props.slug) {
    void catalogStore.fetchCrossSell(props.slug);
  }
  preloadVisibleCategoryImages(props.slug);
});

const editingReservedByProductId = computed(() => {
  const map = new Map<string, number>();
  const source = cartStore.editingReservedStock;
  if (!source) return map;
  for (const [key, qty] of Object.entries(source)) {
    if (!qty) continue;
    try {
      const parsed = JSON.parse(key);
      if (Array.isArray(parsed) && parsed[1] === null && typeof parsed[0] === "string") {
        map.set(parsed[0], qty);
      }
    } catch {
      // ignore malformed keys
    }
  }
  return map;
});

// Переход внутрь подгруппы/бренда и возврат назад к подгруппам — тот же каскад .page-enter / .rise
watch(
  () => catalogStore.activeGroup,
  (nextGroup, prevGroup) => {
    if (nextGroup !== prevGroup) {
      triggerCategoryEnterCascade();
    }
  },
);

// Следим за изменением slug в роуте
watch(
  () => props.slug,
  (newSlug, oldSlug) => {
    if (newSlug) {
      searchQuery.value = "";
      groupExpansionState.value = {};
      liquidExpansionState.value = {};
      categoryFilters.resetFilters();
      scrollPageTo(pageScroller, 0);
      scheduleProgressiveGroupMount();
      void catalogStore.setActiveCategory(newSlug);
      void catalogStore.fetchCrossSell(newSlug);

      const nextCat = catalogStore.categories.find((c) => c.slug === newSlug);
      const topCached = nextCat?.id ? hasCachedTopSales(nextCat.id, 5) : false;
      if (topCached || isTestEnv || typeof window === "undefined") {
        void syncCategoryFilters();
      }

      if (deferredPreloadTimer !== null && typeof window !== "undefined") {
        window.clearTimeout(deferredPreloadTimer);
      }
      if (typeof window !== "undefined") {
        deferredPreloadTimer = window.setTimeout(() => {
          deferredPreloadTimer = null;
          if (!topCached && !isTestEnv) {
            void syncCategoryFilters();
          }
          preloadVisibleCategoryImages(newSlug);
        }, 420);
      } else {
        preloadVisibleCategoryImages(newSlug);
      }
      if (oldSlug && newSlug !== oldSlug) {
        triggerCategoryEnterCascade();
      }
    }
  },
);
</script>

<style scoped>
/* В режиме сборки лота (кроме жидкостей — в них всё как в обычном каталоге)
   выбранная позиция подсвечивается фирменным красным. */
.qnav-screen--lot-red :deep(.liquid-variant-actions.has-quantity),
.qnav-screen--lot-red :deep(.liquid-flavor-actions.has-quantity),
.qnav-screen--lot-red :deep(.group-qty-actions.has-quantity) {
  background: linear-gradient(135deg, #fb3848, #ed1729 60%, #d81022);
  box-shadow: 0 4px 12px rgba(237, 23, 41, 0.28);
}

.qnav-screen--lot-red :deep(.liquid-variant-actions.has-quantity .liquid-qty-btn),
.qnav-screen--lot-red :deep(.liquid-flavor-actions.has-quantity .liquid-qty-btn),
.qnav-screen--lot-red :deep(.group-qty-actions.has-quantity .group-qty-btn) {
  color: #ffffff !important;
}

.qnav-screen--lot-red :deep(.liquid-variant-actions.has-quantity .liquid-qty-icon),
.qnav-screen--lot-red :deep(.liquid-flavor-actions.has-quantity .liquid-qty-icon),
.qnav-screen--lot-red :deep(.group-qty-actions.has-quantity .group-qty-icon),
.qnav-screen--lot-red :deep(.single-product-actions:has(.single-qty-field) .single-qty-icon) {
  color: #ffffff !important;
  stroke: #ffffff !important;
}

.qnav-screen--lot-red :deep(.liquid-variant-actions.has-quantity .liquid-qty-btn:disabled),
.qnav-screen--lot-red :deep(.liquid-flavor-actions.has-quantity .liquid-qty-btn:disabled),
.qnav-screen--lot-red :deep(.group-qty-actions.has-quantity .group-qty-btn:disabled) {
  opacity: 0.45;
  color: #ffffff;
}

.qnav-screen--lot-red :deep(.liquid-variant-actions.has-quantity .liquid-qty-field),
.qnav-screen--lot-red :deep(.liquid-flavor-actions.has-quantity .liquid-qty-field),
.qnav-screen--lot-red :deep(.group-qty-actions.has-quantity .group-qty-field) {
  color: #ffffff;
  font-weight: 700;
  background: transparent;
}

.qnav-screen--lot-red :deep(.single-product-actions:has(.single-qty-field)) {
  border-radius: 10px;
  background: linear-gradient(135deg, #fb3848, #ed1729 60%, #d81022);
  box-shadow: 0 4px 12px rgba(237, 23, 41, 0.28);
}

.qnav-screen--lot-red :deep(.single-product-actions:has(.single-qty-field) .single-qty-btn),
.qnav-screen--lot-red :deep(.single-product-actions:has(.single-qty-field) .single-qty-field) {
  color: #ffffff;
  background: transparent;
}

/* Шаг с выбором 1 шт.: скрываем «−» и «1», оставляем только кнопку «+»,
   которая у выбранной позиции становится красной с белым плюсом. */
.qnav-screen--lot-single :deep(.liquid-qty-reveal),
.qnav-screen--lot-single :deep(.group-qty-reveal),
.qnav-screen--lot-single :deep(.single-qty-btn-minus),
.qnav-screen--lot-single :deep(.single-qty-field) {
  display: none !important;
}

.qnav-screen--lot-single :deep(.has-quantity .liquid-qty-btn-plus),
.qnav-screen--lot-single :deep(.has-quantity .group-qty-btn-plus),
.qnav-screen--lot-single :deep(.single-product-actions:has(.single-qty-field) .single-qty-btn-plus) {
  color: #ffffff !important;
  opacity: 1 !important;
  background: transparent !important;
}

.edit-order-banner { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:12px; border-radius:15px; background:#fff; border:1px solid #e6e6ea; margin:0 12px 12px; box-shadow:0 3px 12px #24242905; font-family:"Rezonance Checkout Montserrat",Montserrat,sans-serif; }
.edit-order-banner b,.edit-order-banner small { display:block; } .edit-order-banner b { font-size:12px; font-weight:700; color:#303234; } .edit-order-banner small { font-size:10px; line-height:1.4; margin-top:3px; color:#777982; font-weight:550; } .edit-order-banner button { font:650 11px "Rezonance Checkout Montserrat",Montserrat,sans-serif; background:#f1f1f4; color:#565862; padding:8px 10px; border:0; border-radius:10px; white-space:nowrap; cursor:pointer; }

/* overflow:hidden создаёт отдельную область прокрутки и мешает sticky. */
:global(.app-shell:has(.search-pinned)) { overflow-x: clip; }
.category-content.search-overlay-open {
  opacity: 0;
  pointer-events: none;
}
.category-content.search-pinned {
  position: fixed;
  top: var(--app-safe-top, 0px);
  left: 0;
  right: 0;
  z-index: 26;
  max-width: 1280px;
  margin: 0 auto;
  padding: 6px 16px 8px;
  background: transparent;
}
.search-pinned-spacer {
  height: 62px;
}
.category-content.search-pinned :deep(.filter-search) {
  box-shadow: 0 3px 12px rgba(17, 24, 39, 0.06);
}
.search-pinned:not(:has(.search-empty)) { margin-bottom: 5px; }
.search-empty { text-align: center; padding: 36px 20px; font-family: Montserrat, sans-serif; }
.search-empty strong { font-size: 17px; color: #25262a; }
.search-empty p { max-width: 270px; margin: 8px auto 0; color: #686b73; font-size: 14px; line-height: 1.5; }
.search-empty__reset {
  margin-top: 12px;
  padding: 8px 14px;
  border: 0;
  border-radius: 10px;
  background: #f5f5f7;
  color: #cf0a12;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;
}

.category-filters--last {
  margin-bottom: 13px;
}

.discount-tile-slot {
  margin-top: 13px;
  margin-bottom: 7px;
}

/* Main Content Wrapper: снизу — резерв под быструю навигацию.
   Высоту панель сообщает сама (--nav-cart-height) и она меняется:
   со строкой «Оформить заказ» панель выше. 140px остаются запасом
   на случай, если панель ещё не измерилась. */
.main-content-wrapper {
  max-width: 1280px;
  margin: 0 auto;
  padding: 0 0 calc(var(--nav-cart-height, 140px) + 16px) 0;
  position: relative;
  z-index: 10;
}

/* ===== Быстрая навигация по категориям ===== */
.qnav-dock {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  bottom: calc(10px + env(safe-area-inset-bottom, 0px));
  width: min(calc(100% - 16px), 446px);
  z-index: 40;
}

/* ===== Плавный переход между экранами категорий =====
   Уходящий контент растворяется и мягко уезжает вниз; входящий
   приходит снизу с коротким разгоном — быстрый (0.22s) и понятный. */
.qnav-screen {
  will-change: opacity;
}

.qnav-screen-enter-active,
.qnav-screen-leave-active {
  transition:
    opacity 0.22s ease,
    transform 0.22s cubic-bezier(0.2, 0.65, 0.3, 1);
}

.qnav-screen-enter-from {
  opacity: 0;
  transform: translateY(14px);
}

.qnav-screen-leave-to {
  opacity: 0;
  transform: translateY(10px);
}

@media (prefers-reduced-motion: reduce) {
  .qnav-screen-enter-active,
  .qnav-screen-leave-active {
    transition: opacity 0.15s ease;
  }

  .qnav-screen-enter-from,
  .qnav-screen-leave-to {
    transform: none;
  }
}

.qnav-screen--with-notice {
  --notice-block-gap: 16px;
}

.compatibility-notice-sticky {
  padding: var(--notice-block-gap) 16px 12px;
}
.compatibility-notice-inner {
  max-width: 430px;
  margin: 0 auto;
}

/* Category Content - контейнер для контента категории */
.category-content {
  padding: 0 16px;
}

/* ===== Воздух над поиском =====
   Категория названа активной кнопкой в навигации снизу, поэтому
   отдельный заголовок только дублировал её и съедал 77px высоты.
   Оставляем отступ: поиск отделён от края, товары выше на экране. */
.lot-assembly-header-shell {
  max-width: 480px;
  margin: 0 auto;
  padding-top: 6px;
}

.qnav-screen--lot-assembling .main-content-wrapper {
  padding-bottom: calc(96px + env(safe-area-inset-bottom, 0px));
}

.category-top-space {
  height: 22px;
}

/* Liquid Showcase Container */
/* Боковой отступ витрины убран: карточки внутри неё были на 6px уже
   плиток фильтров, и колонка выглядела рваной. Вертикальный оставлен. */
.liquid-showcase-container {
  padding: 8px 0;
  background: var(--customer-bg, #f5f7fa);
}

.category-filters--last + .category-content .liquid-showcase-container {
  padding-top: 0;
}

/* Group List Container - для устройств */
.group-list-container {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.qnav-screen--with-notice .group-list-container,
.qnav-screen--with-notice .liquid-showcase-container {
  gap: var(--notice-block-gap);
}

.qnav-screen--with-notice .liquid-showcase-container {
  display: flex;
  flex-direction: column;
  padding-block-start: 0;
}

.qnav-screen--with-notice .liquid-showcase-container > :is(.liquid-tree-item, .single-product-card) {
  margin-bottom: 0;
}

@media (max-width: 768px) {
  .liquid-showcase-container {
    padding: 6px 0;
  }

  .category-content {
    padding: 0 12px;
  }

  .category-top-space {
    height: 20px;
  }
}

@media (max-width: 480px) {
  .liquid-showcase-container {
    padding: 5px 0;
  }

  .category-content {
    padding: 0 10px;
  }

  .category-top-space {
    height: 18px;
  }
}

@media (max-width: 360px) {
  .liquid-showcase-container {
    padding: 4px 0;
  }

  .category-content {
    padding: 0 8px;
  }

  .category-top-space {
    height: 16px;
  }
}

/* Плавные переходы - только fade */
.fade-enter-active {
  transition: opacity 0.25s ease-out;
}

.fade-leave-active {
  transition: opacity 0.2s ease-in;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.fade-enter-to,
.fade-leave-from {
  opacity: 1;
}

/* Group focus panel */
.group-focus-panel {
  position: relative;
  border-radius: var(--customer-radius-card, 24px);
  overflow: hidden;
  border: 0;
  background: var(--customer-surface, #ffffff);
  min-height: 240px;
  box-shadow: var(--customer-shadow-card, 0 8px 24px rgba(31, 41, 55, 0.08));
}

.group-focus-media {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  filter: blur(6px) brightness(0.78);
  transform: scale(1.08);
}

.group-focus-overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    135deg,
    rgba(255, 255, 255, 0.85),
    rgba(255, 255, 255, 0.65)
  );
}

.group-focus-content {
  position: relative;
  padding: clamp(1.5rem, 3vw, 2.4rem);
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.group-focus-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
}

.group-focus-count {
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: rgba(0, 0, 0, 0.55);
}

.group-focus-title {
  font-family: var(--font-display);
  font-size: clamp(1.6rem, 3vw, 2.1rem);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--customer-ink, #191919);
}

.group-focus-meta {
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: rgba(0, 0, 0, 0.5);
}

@media (max-width: 768px) {
  .group-focus-panel {
    min-height: 200px;
    border-width: 2px;
  }

  .group-focus-content {
    padding: 1.25rem;
    gap: 0.75rem;
  }

  .group-focus-top {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.75rem;
  }

  .group-focus-title {
    font-size: clamp(1.2rem, 6vw, 1.75rem);
  }
}

@media (max-width: 480px) {
  .group-focus-panel {
    border-radius: 18px;
  }

  .group-focus-content {
    padding: 1.1rem;
  }
}

/* Back chip */
.back-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.55rem 1rem;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  border: 1px solid var(--customer-border, #e6e9ed);
  border-radius: var(--customer-radius-action, 18px);
  transition: background-color 0.2s ease, border-color 0.2s ease;
  background: var(--customer-surface, #ffffff);
}

.back-chip:hover {
  border-color: var(--customer-red-start, #f50302);
  background: var(--customer-bg, #f5f7fa);
}

/* Product card styles */
.category-product-card-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.category-product-card {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 119px;
  padding: 16px 16px 16px 9px;
  border: 0;
  border-radius: 20px;
  background: #ffffff;
  text-align: left;
  cursor: pointer;
}

.category-product-card-media {
  display: grid;
  place-items: center;
  flex: 0 0 64px;
  align-self: stretch;
  position: relative;
  margin-right: -3px;
}

.category-product-card-media img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.category-product-card-placeholder {
  width: 28px;
  height: 28px;
  color: #b3bac4;
}

.category-product-card-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.category-product-card-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}

.category-product-card-badge {
  padding: 2px 6px;
  border-radius: var(--customer-radius-pill, 999px);
  background: var(--customer-red-gradient);
  font-size: 9px;
  font-weight: 700;
  text-transform: uppercase;
  color: #ffffff;
}

.category-product-card-title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  max-width: 100%;
  margin: 0;
  font-family: "Montserrat", sans-serif;
  font-weight: 650;
  font-size: 16px;
  line-height: 20px;
  color: #3a3a3a;
  overflow-wrap: break-word;
}

.category-product-card-variant {
  margin: 0;
  font-family: "Montserrat", sans-serif;
  font-weight: 500;
  font-size: 13.2px;
  line-height: 17px;
  color: #535b68;
}

.category-product-card-side {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
  gap: 4px;
}

.category-product-card-price {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  font-family: "Montserrat", sans-serif;
  white-space: nowrap;
}

.category-product-card-price__amount {
  font-size: 16.2px;
  font-weight: 700;
  /* Красный, как звезда в отзывах: цена — акцент, а не часть описания. */
  color: var(--customer-red-start, #f50302);
  line-height: 1.1;
}

.category-product-card-price__currency {
  font-size: 10.8px;
  font-weight: 700;
  /* Валюта остаётся цветом названия: акцент только на числе.
     Прозрачность ниже: подпись не спорит с ценой. */
  color: #3a3a3a;
  opacity: 0.8;
  line-height: 1.1;
}

.category-product-card-chevron {
  width: 12px;
  height: 12px;
  color: #191919;
  opacity: 0.8;
  transform: translateY(2px);
}

.category-product-card-skeleton {
  cursor: default;
}

.category-product-card-skeleton-image,
.category-product-card-skeleton-title {
  border-radius: 8px;
  background: #e6e9ed;
}

.category-product-card-skeleton-image {
  width: 64px;
  height: 75px;
}

.category-product-card-skeleton-title {
  width: 40%;
  height: 16px;
}

@media (max-width: 360px) {
  .category-product-card {
    min-height: 115px;
    padding: 14px;
    padding-left: 11px;
    gap: 8px;
    border-radius: 18px;
  }

  .category-product-card-title {
    font-size: 15px;
    line-height: 19px;
  }
}

/* Deep styles for liquid components */
:deep(.liquid-ungrouped) {
  border-radius: var(--customer-radius-card, 24px);
  border: 3px dashed var(--navalivay-black);
  background: rgba(255, 255, 255, 0.9);
  padding: 1.5rem 1.4rem 1.8rem;
}

:deep(.liquid-ungrouped-title) {
  font-family: var(--font-display);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  font-size: 1rem;
  color: var(--customer-ink, #191919);
  margin-bottom: 1rem;
}
</style>

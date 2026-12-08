<template>
  <Teleport to="body">
    <Transition name="cs-fade">
      <div
        v-if="open"
        class="cs-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Поиск по вкусам"
      >
        <!-- Затемнение: фон уводим в тень и слегка размываем. -->
        <div class="cs-backdrop" aria-hidden="true" />

        <div class="cs-sheet">
          <!-- Строка поиска: белая капсула поверх затемнения. -->
          <header class="cs-head">
            <label class="cs-search">
              <svg class="cs-search__icon" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6.5" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <input
                ref="inputRef"
                v-model="query"
                class="cs-search__input"
                type="search"
                inputmode="search"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                :aria-label="`Поиск по вкусам в разделе ${categoryName}`"
                data-test="overlay-search"
              />
              <button
                v-if="query"
                type="button"
                class="cs-search__clear"
                aria-label="Очистить поиск"
                @click="query = ''"
              >
                ×
              </button>
            </label>
            <button type="button" class="cs-cancel" @click="requestClose">
              Отмена
            </button>
          </header>

          <div
            class="cs-body"
            :class="{ 'cs-body--results': hasResults }"
            @click.self="onBodyBackground"
          >
            <!-- Начальный экран: пока запрос короче двух букв. -->
            <div v-if="!isSearching" class="cs-intro">
              <span class="cs-intro__badge" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none">
                  <circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" stroke-width="1.7" />
                  <path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
                </svg>
              </span>
              <p class="cs-intro__title">Поиск работает только по вкусам</p>
              <p class="cs-intro__sub">
                Начните вводить вкус — например, «малина», «мята» или «арбуз»
              </p>
            </div>

            <!-- Ничего не нашлось. -->
            <div v-else-if="!hasResults" class="cs-empty">
              <p class="cs-empty__title">Ничего не найдено</p>
              <p class="cs-empty__sub">
                По запросу «{{ trimmedQuery }}» нет вкусов в наличии.
                Попробуйте другой вкус.
              </p>
            </div>

            <!-- Найденные линейки, вкусы — только совпавшие. -->
            <div v-else class="cs-results">
              <p class="cs-results__meta">
                {{ resultsMeta }}
              </p>

              <!-- Жидкости и снюс: карточки линеек как в каталоге. -->
              <template v-if="isLiquid">
                <LiquidLineCard
                  v-for="item in results"
                  :key="item.group.id"
                  :group-id="item.group.id"
                  :title="item.group.name"
                  :products="item.products"
                  :expanded="true"
                  :cover-image="item.group.coverImage ?? null"
                  :fallback-image="fallbackImage"
                  :cover-zoom="item.group.coverZoom ?? null"
                  :cover-shift="item.group.coverShift ?? null"
                  :cover-offset-y="item.group.coverOffsetY ?? null"
                  :cover-manual="item.group.coverManual ?? null"
                  :badge="item.group.badge ?? undefined"
                  :badge-color="item.group.badgeColor ?? undefined"
                  :meta-label="item.group.metaLabel ?? null"
                  :meta-value="item.group.metaValue ?? null"
                  :is-new="false"
                  :unavailable="false"
                  @show-toast="showToast"
                />
              </template>

              <!-- Одноразки и кальянка: те же карточки, что в каталоге,
                   сразу раскрытые. -->
              <template v-else>
                <GroupLineItem
                  v-for="item in results"
                  :key="item.group.id"
                  :node="groupNodeFor(item)"
                  :category-image="categoryImage"
                  :expanded-groups="expandedGroups"
                  @toggle="toggleGroup"
                  @showToast="showToast"
                />
              </template>
            </div>
          </div>
        </div>

        <ToastNotification
          v-if="toastMessage"
          :key="toastKey"
          :message="toastMessage"
          :type="toastType"
          :duration="toastDuration"
          bottom-offset="calc(env(safe-area-inset-bottom, 0px) + 24px)"
          @close="toastMessage = ''"
        />
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";

import {
  useCatalogStore,
  type Category,
  type CategoryGroup,
  type Product,
} from "@/stores/catalog";
import { resolveCategoryDisplayMode } from "@/utils/categoryDisplayMode";
import { searchFlavorGroups, MIN_QUERY_LENGTH } from "@/utils/flavorSearch";
import LiquidLineCard from "@/components/product/liquid/LiquidLineCard.vue";
import GroupLineItem from "@/components/product/GroupLineItem.vue";
import ToastNotification from "@/components/ToastNotification.vue";

const props = withDefaults(defineProps<{ open: boolean }>(), { open: false });

const emit = defineEmits<{ (e: "close"): void }>();

const PLACEHOLDER_IMAGE = "/placeholder-category.png";

const catalogStore = useCatalogStore();

const query = ref("");
const trimmedQuery = computed(() => query.value.trim());
const isSearching = computed(
  () => trimmedQuery.value.length >= MIN_QUERY_LENGTH,
);

/** Текущая категория — та, что открыта в каталоге под оверлеем. */
const selectedCategory = computed<Category | null>(() => {
  const slug = catalogStore.activeCategory;
  if (!slug) return null;
  return catalogStore.categories.find((c) => c.slug === slug) ?? null;
});

const categoryName = computed(() => selectedCategory.value?.name ?? "каталог");
const categoryImage = computed(() => selectedCategory.value?.coverImage ?? PLACEHOLDER_IMAGE);
const fallbackImage = computed(() => selectedCategory.value?.coverImage || PLACEHOLDER_IMAGE);

/** Общий пул товаров: полный список важнее пагинированного. */
const productsPool = computed<Product[]>(() =>
  catalogStore.allProducts.length ? catalogStore.allProducts : catalogStore.products,
);

const categoryProducts = computed<Product[]>(() => {
  const category = selectedCategory.value;
  if (!category) return [];
  return productsPool.value.filter((p) => p.categoryId === category.id);
});

/**
 * Дерево линеек категории (с детьми и товарами) — то же, что строит
 * каталог, но без перестановки «новинок»: поиск отдаёт строгий порядок
 * каталога.
 */
type GroupNode = CategoryGroup & { depth: number; products: Product[]; children: GroupNode[] };

const groupTree = computed<GroupNode[]>(() => {
  const category = selectedCategory.value;
  if (!category) return [];

  const nodes = new Map<string, GroupNode>();
  category.groups.forEach((group) => {
    nodes.set(group.id, {
      ...group,
      depth: 0,
      children: [],
      products: categoryProducts.value.filter((p) => p.groupId === group.id),
    });
  });

  const roots: GroupNode[] = [];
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

  return roots;
});

const isLiquid = computed(
  () => resolveCategoryDisplayMode(selectedCategory.value, productsPool.value) === "liquid",
);

const results = computed(() =>
  searchFlavorGroups(groupTree.value, categoryProducts.value, trimmedQuery.value),
);

const hasResults = computed(() => results.value.length > 0);

/** Заголовок выдачи: «18 вкусов в 4 линейках». */
const resultsMeta = computed(() => {
  const flavors = results.value.reduce((sum, item) => sum + item.products.length, 0);
  return `${flavors} ${plural(flavors, "вкус", "вкуса", "вкусов")} в ${results.value.length} ${plural(
    results.value.length,
    "линейке",
    "линейках",
    "линейках",
  )}`;
});

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
}

/* ===== Раскрытие карточек в режиме «default» =====
   По умолчанию все найденные линейки раскрыты. Сворачивать можно —
   держим набор свёрнутых. */
const collapsed = ref<Set<string>>(new Set());

const expandedGroups = computed<Record<string, boolean>>(() => {
  const map: Record<string, boolean> = {};
  for (const item of results.value) {
    map[item.group.id] = !collapsed.value.has(item.group.id);
  }
  return map;
});

function toggleGroup(groupId: string) {
  const next = new Set(collapsed.value);
  if (next.has(groupId)) next.delete(groupId);
  else next.add(groupId);
  collapsed.value = next;
}

/** Узел для GroupLineItem: конечная линейка с совпавшими вкусами. */
function groupNodeFor(item: (typeof results.value)[number]): GroupNode {
  const group = item.group as GroupNode;
  return {
    ...group,
    depth: group.depth ?? 0,
    children: [],
    products: item.products,
    productCount: item.products.length,
    totalProductCount: item.products.length,
    isNew: false,
  };
}

/* ===== Тост ===== */
const toastMessage = ref("");
const toastType = ref<"error" | "success" | "info">("info");
const toastKey = ref(0);
const toastDuration = ref(3200);

function showToast(message: string, type: "error" | "success" | "info" = "info") {
  toastMessage.value = message;
  toastType.value = type;
  toastKey.value++;
}

/* ===== Открытие / закрытие ===== */
const inputRef = ref<HTMLInputElement | null>(null);

function requestClose() {
  emit("close");
}

/** Клик по пустому тёмному фону закрывает — но только когда результатам
 *  некуда промахнуться (нет списка). */
function onBodyBackground() {
  if (hasResults.value) return;
  requestClose();
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") requestClose();
}

let previousOverflow = "";

watch(
  () => props.open,
  async (open) => {
    if (open) {
      query.value = "";
      collapsed.value = new Set();
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      document.addEventListener("keydown", onKeydown);
      await nextTick();
      inputRef.value?.focus();
    } else {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeydown);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  document.body.style.overflow = previousOverflow;
  document.removeEventListener("keydown", onKeydown);
});
</script>

<style scoped>
.cs-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  font-family: "Montserrat", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

/* Затемнение с размытием — сквозь него проглядывает каталог. */
.cs-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(12, 12, 15, 0.62);
  backdrop-filter: blur(10px) saturate(0.9);
  -webkit-backdrop-filter: blur(10px) saturate(0.9);
}

.cs-sheet {
  position: relative;
  z-index: 1;
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-width: 520px;
  width: 100%;
  margin: 0 auto;
  padding: calc(env(safe-area-inset-top, 0px) + 12px) 14px 0;
}

/* ===== Строка поиска ===== */
.cs-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}

.cs-search {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  flex: 1;
  min-width: 0;
  height: 50px;
  padding: 0 14px;
  border-radius: 16px;
  background: #ffffff;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
}

.cs-search__icon {
  flex: none;
  width: 20px;
  height: 20px;
  fill: none;
  stroke: #99a1ad;
  stroke-width: 1.7;
}

.cs-search__input {
  width: 100%;
  min-width: 0;
  border: 0;
  background: none;
  color: #191919;
  font-family: inherit;
  font-size: 16px;
  outline: none;
}

.cs-search__input::-webkit-search-cancel-button {
  display: none;
}

.cs-search__clear {
  flex: none;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: #f0f2f7;
  color: #7e8998;
  font-size: 17px;
  line-height: 1;
  cursor: pointer;
}

.cs-cancel {
  flex: none;
  padding: 0 4px;
  border: 0;
  background: none;
  color: #ffffff;
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  opacity: 0.9;
}

.cs-cancel:active {
  opacity: 0.6;
}

/* ===== Тело ===== */
.cs-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 28px);
}

/* Начальный экран: надпись по центру затемнения. */
.cs-intro {
  min-height: 68vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 24px 18px;
  text-align: center;
}

.cs-intro__badge {
  display: grid;
  place-items: center;
  width: 66px;
  height: 66px;
  margin-bottom: 4px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.16);
  color: #ffffff;
}

.cs-intro__badge svg {
  width: 30px;
  height: 30px;
}

.cs-intro__title {
  margin: 0;
  max-width: 15em;
  font-size: clamp(20px, 6vw, 26px);
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.01em;
  color: #ffffff;
  text-wrap: balance;
}

.cs-intro__sub {
  margin: 0;
  max-width: 20em;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.45;
  color: rgba(255, 255, 255, 0.72);
}

/* Пустой результат. */
.cs-empty {
  min-height: 60vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 24px 18px;
  text-align: center;
}

.cs-empty__title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: #ffffff;
}

.cs-empty__sub {
  margin: 0;
  max-width: 22em;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.45;
  color: rgba(255, 255, 255, 0.72);
}

/* ===== Результаты ===== */
.cs-results {
  padding-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.cs-results__meta {
  margin: 0 0 2px;
  padding: 0 4px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: rgba(255, 255, 255, 0.72);
}

/* Отступ снизу под последней карточкой — чтобы её не срезал край. */
.cs-results > :last-child {
  margin-bottom: 4px;
}

/* ===== Переход ===== */
.cs-fade-enter-active,
.cs-fade-leave-active {
  transition: opacity 0.22s ease;
}

.cs-fade-enter-active .cs-sheet,
.cs-fade-leave-active .cs-sheet {
  transition: transform 0.24s cubic-bezier(0.2, 0.65, 0.3, 1);
}

.cs-fade-enter-from,
.cs-fade-leave-to {
  opacity: 0;
}

.cs-fade-enter-from .cs-sheet {
  transform: translateY(-10px);
}

@media (prefers-reduced-motion: reduce) {
  .cs-fade-enter-active,
  .cs-fade-leave-active,
  .cs-fade-enter-active .cs-sheet,
  .cs-fade-leave-active .cs-sheet {
    transition: none;
  }
}
</style>

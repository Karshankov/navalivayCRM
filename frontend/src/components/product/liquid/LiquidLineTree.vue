<template>
  <div
    ref="rootRef"
    class="liquid-tree-item"
    :class="{
      'is-expanded': isExpanded,
      'is-collapsing': isCollapsing,
      'is-just-collapsed': justCollapsed,
      'liquid-tree-item--parent': group.children.length > 0,
    }"
  >
    <!-- Линейка с товарами -->
    <LiquidLineCard
      :group-id="group.id"
      :title="group.name"
      :products="group.products"
      :cover-image="group.coverImage"
      :fallback-image="fallbackImage"
      :badge="group.badge ?? undefined"
      :badge-color="group.badgeColor ?? undefined"
      :is-new="group.isNew ?? false"
      :cover-zoom="group.coverZoom ?? null"
      :cover-shift="group.coverShift ?? null"
      :cover-offset-y="group.coverOffsetY ?? null"
      :cover-manual="group.coverManual ?? null"
      :meta-label="group.metaLabel ?? null"
      :meta-value="group.metaValue ?? null"
      :mark="group.mark ?? null"
      :subgroups="group.children"
      :expanded="isExpanded"
      :top-rank="topRank"
      :show-promo-badges="showPromoBadges"
      :new-arrival-viewed="viewedNewArrivals?.[group.id] ?? false"
      :unavailable="group.unavailable ?? false"
      :defer-cover="deferCover"
      :hide-children-count="hideChildrenCount"
      @toggle="toggleExpand"
      @prewarm="hasMountedChildren = true"
      @show-toast="
        (msg: string, type: 'error' | 'success' | 'info') =>
          $emit('showToast', msg, type)
      "
    />

    <!-- Подлинейки (рекурсивно) -->
    <Transition v-if="group.children.length && hasMountedChildren" v-bind="parentExpandTransition" appear>
      <div
        v-show="isExpanded"
        class="liquid-tree-children-wrapper catalog-expand-panel"
      >
        <div class="liquid-tree-children catalog-expand-content">
          <LiquidLineTree
            v-for="(child, childIdx) in group.children"
            :key="child.id"
            :group="child"
            :style="{ '--i': Math.min(childIdx, 8) }"
            :top-rank="resolveChildTopRank(child.id)"
            :fallback-image="fallbackImage"
            :expanded-groups="expandedGroups"
            :viewed-new-arrivals="viewedNewArrivals"
            :show-promo-badges="showPromoBadges"
            :hide-children-count="hideChildrenCount"
            @toggle="$emit('toggle', $event)"
            @showToast="
              (msg: string, type: 'error' | 'success' | 'info') =>
                $emit('showToast', msg, type)
            "
          />
          <button
            type="button"
            class="liquid-tree-collapse"
            @click="collapseAndScroll"
          >
            <span>Свернуть {{ group.name }}</span>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="m6 12 4-4 4 4" />
            </svg>
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import LiquidLineCard from "./LiquidLineCard.vue";
import { createParentGroupExpandTransition } from "@/composables/useCatalogExpandTransition";
import { usePageScroller } from "@/composables/usePage";
import type { Product, ProductMark } from "@/stores/catalog";

interface LiquidGroup {
  id: string;
  name: string;
  slug: string;
  order: number;
  coverImage: string | null;
  products: Product[];
  productCount: number;
  badge?: string | null;
  badgeColor?: string | null;
  metaLabel?: string | null;
  metaValue?: string | null;
  /** Расположение обложки из CRM. */
  coverZoom?: number | null;
  coverShift?: number | null;
  /** Сдвиг обложки по вертикали в процентах. */
  coverOffsetY?: number | null;
  /** Кадр настроен руками: автоподбор не применяется. */
  coverManual?: boolean | null;
  strengthTier?: string | null;
  isNew?: boolean;
  newSince?: string | null;
  mark?: ProductMark | null;
  /** Линейка закончилась: серая карточка с пометкой (избранное). */
  unavailable?: boolean;
  children: LiquidGroup[];
}

const props = withDefaults(
  defineProps<{
    group: LiquidGroup;
    topRank?: number | null;
    topRankByGroupId?: Record<string, number>;
    fallbackImage?: string;
    expandedGroups: Record<string, boolean>;
    /** Линейки, которые уже открывали: эффект новинки у них не играет.
     *  Необязательный: в избранном эффект всё равно скрыт плашками. */
    viewedNewArrivals?: Record<string, boolean>;
    /** Плашки «акционный/новинка/топ/социальный»: в избранном скрыты. */
    showPromoBadges?: boolean;
    /** Отложить загрузку обложки до приближения к экрану. */
    deferCover?: boolean;
    /** Скрыть счётчик «Доступно N линеек» (например, в категории устройств). */
    hideChildrenCount?: boolean;
  }>(),
  {
    showPromoBadges: true,
    deferCover: false,
  },
);

function resolveChildTopRank(groupId: string): number | null {
  const fromMap = props.topRankByGroupId?.[groupId];
  return fromMap ?? null;
}

const emit = defineEmits<{
  (e: "toggle", groupId: string): void;
  (e: "showToast", message: string, type: "error" | "success" | "info"): void;
}>();


const isExpanded = computed(
  () => props.expandedGroups[props.group.id] ?? false,
);

const hasMountedChildren = ref(isExpanded.value);
watch(isExpanded, (val) => {
  if (val) hasMountedChildren.value = true;
});

const rootRef = ref<HTMLElement | null>(null);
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

function toggleExpand(groupId: string) {
  emit("toggle", groupId);
}

function collapseAndScroll() {
  if (collapseHighlightTimer) clearTimeout(collapseHighlightTimer);
  justCollapsed.value = false;
  pendingScrollToParent = true;
  pendingHighlightAfterCollapse = true;
  emit("toggle", props.group.id);
}

onBeforeUnmount(() => {
  if (collapseHighlightTimer) clearTimeout(collapseHighlightTimer);
});

</script>

<style scoped>
.liquid-tree-item {
  @apply mb-2;
  scroll-margin-top: calc(var(--app-safe-top, 0px) + 64px);
}

.liquid-tree-item--parent.is-expanded,
.liquid-tree-item--parent.is-collapsing {
  border-radius: 22px;
  background: #eef1f6;
  box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.05);
}

.liquid-tree-item--parent.is-expanded > :deep(.liquid-line-card),
.liquid-tree-item--parent.is-collapsing > :deep(.liquid-line-card) {
  border-radius: 20px;
}

.liquid-tree-children-wrapper {
  --catalog-expand-gap: 0px;
}

.liquid-tree-children {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 8px 6px;
  contain: style;
}

.liquid-tree-children > .liquid-tree-item {
  margin-bottom: 0;
}

.liquid-tree-children > .liquid-tree-item > :deep(.liquid-line-card) {
  border-radius: 16px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
}

.liquid-tree-collapse {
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

.liquid-tree-collapse:active {
  background: rgba(15, 23, 42, 0.06);
  color: #191919;
}

.liquid-tree-collapse svg {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
}

.liquid-tree-item.is-just-collapsed > :deep(.liquid-line-card) {
  animation: liquidCollapseFocus 1.1s ease-in-out both;
}

@keyframes liquidCollapseFocus {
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
  .liquid-tree-item.is-just-collapsed > :deep(.liquid-line-card) {
    animation: none;
    box-shadow: 0 0 0 2px rgba(225, 11, 11, 0.5);
  }
}
</style>

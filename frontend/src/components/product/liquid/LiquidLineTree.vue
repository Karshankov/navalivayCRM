<template>
  <div class="liquid-tree-item" :class="{ 'is-expanded': isExpanded }">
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
      @toggle="toggleExpand"
      @show-toast="
        (msg: string, type: 'error' | 'success' | 'info') =>
          $emit('showToast', msg, type)
      "
    />

    <!-- Подлинейки (рекурсивно) -->
    <Transition v-if="group.children.length && hasMountedChildren" v-bind="catalogExpandTransition" appear>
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
            @toggle="$emit('toggle', $event)"
            @showToast="
              (msg: string, type: 'error' | 'success' | 'info') =>
                $emit('showToast', msg, type)
            "
          />
        </div>
      </div>
    </Transition>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import LiquidLineCard from "./LiquidLineCard.vue";
import { catalogExpandTransition } from "@/composables/useCatalogExpandTransition";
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

function toggleExpand(groupId: string) {
  emit("toggle", groupId);
}

</script>

<style scoped>
.liquid-tree-item {
  @apply mb-2;
  content-visibility: auto;
  contain-intrinsic-size: auto 108px;
}

.liquid-tree-item.is-expanded {
  content-visibility: visible;
}

.liquid-tree-children-wrapper {
  --catalog-expand-gap: 8px;
}

.liquid-tree-children {
  @apply space-y-2;
}
</style>

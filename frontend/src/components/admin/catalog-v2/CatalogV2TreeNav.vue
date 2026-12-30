<template>
  <nav class="cv2-nav" aria-label="Дерево каталога">
    <!-- Разделы верхнего уровня -->
    <div v-if="!reorderingCategories && !reorderingLineups" class="cv2-routes" data-test="catalog-v2-routes">
      <button
        type="button"
        class="cv2-nav-item"
        :class="target.type === 'rest' ? 'is-current' : ''"
        data-test="catalog-v2-route-rest"
        @click="$emit('select-rest')"
      >
        <Square3Stack3DIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
        <span class="cv2-nav-item-label">Остатки</span>
      </button>

      <button
        type="button"
        class="cv2-nav-item"
        :class="target.type === 'overview' ? 'is-current' : ''"
        data-test="catalog-v2-route-overview"
        @click="$emit('select-overview')"
      >
        <CubeIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
        <span class="cv2-nav-item-label">Все товары</span>
      </button>

      <button
        type="button"
        class="cv2-nav-item"
        :class="target.type === 'control' ? 'is-current' : ''"
        data-test="catalog-v2-route-control"
        @click="$emit('select-control')"
      >
        <EyeIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
        <span class="cv2-nav-item-label">Тотальный контроль</span>
        <em
          v-if="controlAlertCount > 0"
          class="cv2-route-badge"
          data-test="catalog-v2-control-badge"
        >
          {{ controlAlertCount }}
        </em>
      </button>

      <button
        type="button"
        class="cv2-nav-item"
        :class="target.type === 'buying' ? 'is-current' : ''"
        data-test="catalog-v2-route-buying"
        @click="$emit('select-buying')"
      >
        <TruckIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
        <span class="cv2-nav-item-label">Закупки</span>
      </button>
    </div>

    <div
      class="cv2-nav-head"
      :class="{ 'is-sticky-reorder': reorderingLineups || reorderingCategories }"
      :data-test="reorderingLineups ? 'catalog-v2-reorder-bar' : undefined"
    >
      <div class="min-w-0">
        <b class="block text-[14px] text-[#12254b]">
          {{
            reorderingCategories
              ? 'Порядок категорий'
              : reorderingLineups
                ? 'Порядок линеек'
                : 'Категории'
          }}
        </b>
        <span
          v-if="reorderingLineups"
          class="block text-[11px] font-normal text-[#5b7191] leading-tight mt-0.5"
        >
          Дочерние двигаются внутри родительской
        </span>
      </div>

      <div v-if="reorderingCategories" class="flex items-center gap-1 shrink-0">
        <button
          type="button"
          class="cv2-btn cv2-btn--flat !px-2 !py-1 !text-xs"
          :disabled="savingOrder"
          @click="$emit('cancel-category-order')"
        >
          Отмена
        </button>
        <button
          type="button"
          class="cv2-btn cv2-btn--primary !px-2.5 !py-1 !text-xs"
          :disabled="savingOrder"
          data-test="catalog-v2-cat-order-save"
          @click="saveCategoryOrder"
        >
          Готово
        </button>
      </div>

      <div v-else-if="reorderingLineups" class="flex items-center gap-1.5 shrink-0">
        <span
          v-if="orderSaveStatus === 'saving'"
          class="cv2-reorder-status is-saving !text-[11px] !px-2 !py-0.5"
          data-test="catalog-v2-order-status"
        >
          Сохраняем…
        </span>
        <span
          v-else-if="orderSaveStatus === 'saved'"
          class="cv2-reorder-status is-saved !text-[11px] !px-2 !py-0.5"
          data-test="catalog-v2-order-status"
        >
          ✓ Сохранено
        </span>
        <span
          v-else-if="orderSaveStatus === 'error'"
          class="cv2-reorder-status is-error !text-[11px] !px-2 !py-0.5"
          data-test="catalog-v2-order-status"
        >
          Ошибка
        </span>
        <button
          type="button"
          class="cv2-btn cv2-btn--primary !px-2.5 !py-1 !text-xs"
          data-test="catalog-v2-order-done"
          @click="$emit('done-lineup-order')"
        >
          Готово
        </button>
      </div>

      <div v-else class="flex items-center gap-0.5 shrink-0">
        <button
          v-if="canStartLineupOrder"
          type="button"
          class="cv2-btn cv2-btn--flat !p-1.5"
          title="Изменить порядок линеек"
          aria-label="Изменить порядок линеек"
          data-test="catalog-v2-tree-order-btn"
          @click="$emit('start-lineup-order')"
        >
          <ArrowsUpDownIcon class="h-4 w-4" />
        </button>
        <button
          type="button"
          class="cv2-btn cv2-btn--flat !p-1.5"
          title="Действия с категориями"
          aria-label="Действия с категориями"
          @click="$emit('open-category-options')"
        >
          <EllipsisHorizontalIcon class="h-4 w-4" />
        </button>
      </div>
    </div>

    <!-- Режим inline drag-and-drop порядка категорий -->
    <div
      v-if="reorderingCategories"
      ref="catListRef"
      class="space-y-1"
      data-test="catalog-v2-cat-reorder-list"
    >
      <div
        v-for="(cat, idx) in localCategories"
        :key="cat.id"
        :data-cat-id="cat.id"
        class="cv2-nav-item is-category select-none"
        :class="{
          'is-dragging': dragId === cat.id,
          'is-drop-before': dropIndex === idx && dragId !== cat.id,
          'is-drop-after': dropIndex === localCategories.length && idx === localCategories.length - 1 && dragId !== cat.id,
        }"
        @pointerdown="startCatDrag($event, cat.id)"
        @pointermove="moveCatDrag"
        @pointerup="endCatDrag"
        @pointercancel="cancelCatDrag"
      >
        <span class="cv2-drag-handle !w-5 !h-6" aria-hidden="true">
          <svg viewBox="0 0 20 20" fill="currentColor" class="h-3.5 w-3.5">
            <circle cx="7" cy="5" r="1.4" />
            <circle cx="13" cy="5" r="1.4" />
            <circle cx="7" cy="10" r="1.4" />
            <circle cx="13" cy="10" r="1.4" />
            <circle cx="7" cy="15" r="1.4" />
            <circle cx="13" cy="15" r="1.4" />
          </svg>
        </span>
        <span class="cv2-mini !w-7 !h-7" aria-hidden="true">
          <img v-if="cat.coverUrl" :src="cat.coverUrl" alt="" loading="lazy" />
          <FolderIcon v-else class="h-3.5 w-3.5" />
        </span>
        <span class="cv2-nav-item-label">{{ cat.name }}</span>
        <div class="ml-auto flex items-center gap-0.5" @pointerdown.stop>
          <button
            type="button"
            class="cv2-btn cv2-btn--flat !px-1 !py-0.5 !text-xs"
            :disabled="savingOrder || idx === 0"
            aria-label="Выше"
            @click.stop="moveCatStep(idx, -1)"
          >
            ↑
          </button>
          <button
            type="button"
            class="cv2-btn cv2-btn--flat !px-1 !py-0.5 !text-xs"
            :disabled="savingOrder || idx === localCategories.length - 1"
            aria-label="Ниже"
            @click.stop="moveCatStep(idx, 1)"
          >
            ↓
          </button>
        </div>
      </div>
    </div>

    <!-- Режим inline drag-and-drop порядка линеек прямо в боковом меню -->
    <template v-else-if="reorderingLineups">
      <label
        class="cv2-stockfilter"
        :class="{ 'is-checked': onlyStock }"
        data-test="catalog-v2-only-stock"
      >
        <input
          type="checkbox"
          :checked="onlyStock"
          data-test="catalog-v2-only-stock-input"
          @change="$emit('update:onlyStock', ($event.target as HTMLInputElement).checked)"
        />
        <span>Только в наличии</span>
      </label>

      <div class="space-y-1.5" data-test="catalog-v2-sidebar-reorder-tree">
        <div
          v-for="cat in categories"
          :key="cat.id"
          class="space-y-1"
        >
          <button
            type="button"
            class="cv2-nav-item is-category"
            :class="reorderExpandedCats.has(cat.id) ? 'is-current' : ''"
            :data-test="`catalog-v2-reorder-cat-${cat.id}`"
            @click="toggleReorderCategory(cat.id)"
          >
            <span class="cv2-mini" aria-hidden="true">
              <img v-if="cat.coverUrl" :src="cat.coverUrl" alt="" loading="lazy" />
              <FolderIcon v-else class="h-4 w-4" />
            </span>
            <span class="min-w-0 flex-1 truncate">{{ cat.name }}</span>
            <component
              :is="reorderExpandedCats.has(cat.id) ? ChevronDownIcon : ChevronRightIcon"
              class="cv2-nav-arrow"
              aria-hidden="true"
            />
          </button>

          <CatalogV2ReorderBranch
            v-if="reorderExpandedCats.has(cat.id)"
            :groups="groups"
            :category-id="cat.id"
            :parent-id="null"
            :depth="0"
            :only-stock="onlyStock"
            :compact="true"
            :order-overrides="lineupOrderOverrides"
            :day-tick="dayTick"
            @reorder-siblings="(pId, ids) => handleLineupReorderSiblings(cat.id, pId, ids)"
          />
        </div>
      </div>
    </template>

    <!-- Обычное дерево -->
    <template v-else>
      <label
        v-if="target.type !== 'rest'"
        class="cv2-stockfilter"
        :class="{ 'is-checked': onlyStock }"
        data-test="catalog-v2-only-stock"
      >
        <input
          type="checkbox"
          :checked="onlyStock"
          data-test="catalog-v2-only-stock-input"
          @change="$emit('update:onlyStock', ($event.target as HTMLInputElement).checked)"
        />
        <span>Только в наличии</span>
        <span class="cv2-stockfilter-tip" role="tooltip">
          {{
            onlyStock
              ? 'В каталоге видны товары и линейки с остатком в рознице или на складе.'
              : 'В каталоге видны и нулевые остатки.'
          }}
          На контроль и закупки фильтр не влияет.
        </span>
      </label>

      <div class="space-y-0.5">
      <template v-for="row in visibleNodes" :key="`${row.nodeType}:${row.id}`">
        <!-- Категория (depth === 0) -->
        <button
          v-if="row.depth === 0"
          type="button"
          class="cv2-nav-item is-category"
          :class="[isCurrent(row) ? 'is-current' : isBranch(row) ? 'is-branch' : '']"
          :data-test="`catalog-v2-tree-category-${row.id}`"
          @click="onCategoryClick(row)"
        >
          <span class="cv2-mini" aria-hidden="true">
            <img v-if="row.coverUrl" :src="row.coverUrl" alt="" loading="lazy" />
            <FolderIcon v-else class="h-4 w-4" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate">{{ row.name }}</span>
            <span v-if="row.hasActiveDiscounts" class="cv2-tags20" data-test="catalog-v2-tree-cat-sale">
              <span class="cv2-badge-sale">Есть скидки</span>
            </span>
          </span>
          <span
            v-if="row.hasChildren"
            role="button"
            tabindex="0"
            class="ml-auto inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-white/70"
            :aria-label="isExpanded(row) ? `Свернуть ${row.name}` : `Развернуть ${row.name}`"
            :data-test="`catalog-v2-tree-toggle-cat:${row.id}`"
            @click.stop="emit('toggle-expand', `cat:${row.id}`)"
            @keydown.enter.stop.prevent="emit('toggle-expand', `cat:${row.id}`)"
            @keydown.space.stop.prevent="emit('toggle-expand', `cat:${row.id}`)"
          >
            <component
              :is="isExpanded(row) ? ChevronDownIcon : ChevronRightIcon"
              class="cv2-nav-arrow !ml-0"
              aria-hidden="true"
            />
          </span>
          <ChevronRightIcon v-else class="cv2-nav-arrow" aria-hidden="true" />
        </button>

        <div
          v-if="row.depth === 0 && row.hasChildren && isExpanded(row)"
          class="cv2-pricehead"
          aria-hidden="true"
        >
          <span>Линейка · BYN</span>
          <span>Себест.</span>
          <span>Розница</span>
        </div>

        <!-- Линейка (depth >= 1) с мини-фотографией слева + колонками себестоимости и розницы -->
        <div
          v-if="row.depth > 0"
          class="cv2-tree-node"
          :class="{
            'is-parent': row.hasChildren,
            'is-deep': row.depth >= 2 && !row.hasChildren,
          }"
          :style="row.depth >= 3 ? { paddingLeft: `${Math.min(row.depth, 4) * 10}px` } : undefined"
        >
          <button
            type="button"
            class="cv2-photo-btn is-little"
            :title="row.coverUrl ? 'Изменить фото' : 'Загрузить фото'"
            :aria-label="`Фото линейки ${row.name}`"
            :data-test="`catalog-v2-tree-photo-${row.id}`"
            @click.stop="$emit('open-photo', row.id)"
          >
            <img v-if="row.coverUrl" :src="row.coverUrl" alt="" loading="lazy" />
            <PhotoIcon v-else class="h-4 w-4" />
            <span class="cv2-photo-veil">
              <CameraIcon class="h-3.5 w-3.5" />
            </span>
          </button>

          <button
            type="button"
            class="cv2-nav-item is-priced min-w-0 flex-1"
            :class="[isCurrent(row) ? 'is-current' : isBranch(row) ? 'is-branch' : '']"
            :data-test="`catalog-v2-tree-group-${row.id}`"
            @click="onGroupClick(row)"
          >
            <span class="cv2-nm">
              <span
                v-if="row.hasChildren"
                role="button"
                tabindex="0"
                class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-white/70"
                :aria-label="isExpanded(row) ? `Свернуть ${row.name}` : `Развернуть ${row.name}`"
                :data-test="`catalog-v2-tree-toggle-group:${row.id}`"
                @click.stop="emit('toggle-expand', `group:${row.id}`)"
                @keydown.enter.stop.prevent="emit('toggle-expand', `group:${row.id}`)"
                @keydown.space.stop.prevent="emit('toggle-expand', `group:${row.id}`)"
              >
                <component
                  :is="isExpanded(row) ? ChevronDownIcon : ChevronRightIcon"
                  class="h-3.5 w-3.5 opacity-80"
                  aria-hidden="true"
                />
              </span>
              <MinusIcon v-else class="h-3.5 w-3.5 shrink-0 opacity-65" aria-hidden="true" />
              <span class="cv2-nm-text">
                {{ row.name }}
                <span v-if="row.hasChildren" class="cv2-parent-sub">Родительская линейка</span>
              </span>
            </span>

            <span class="cv2-cost9" :data-test="`catalog-v2-tree-cost-${row.id}`">
              {{ formatRowCost(row) }}
            </span>

            <span class="cv2-ret9" :data-test="`catalog-v2-tree-retail-${row.id}`">
              {{ formatRowRetail(row) }}
            </span>

            <span
              v-if="isRowNew(row) || row.hasActiveDiscounts"
              class="cv2-tags20"
            >
              <span
                v-if="isRowNew(row)"
                class="cv2-badge-new"
                :title="row.newUntilDate ? `Новинка до ${row.newUntilDate}` : 'Новинка'"
                :data-test="`catalog-v2-tree-new-${row.id}`"
              >
                Новинка
              </span>
              <span
                v-if="row.hasActiveDiscounts"
                class="cv2-badge-sale"
                :data-test="`catalog-v2-tree-sale-${row.id}`"
              >
                Есть скидки
              </span>
            </span>
          </button>
        </div>
      </template>
      </div>
    </template>
  </nav>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  ArrowsUpDownIcon,
  CameraIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CubeIcon,
  EllipsisHorizontalIcon,
  EyeIcon,
  FolderIcon,
  MinusIcon,
  PhotoIcon,
  Square3Stack3DIcon,
  TruckIcon,
} from '@heroicons/vue/24/outline'
import CatalogV2ReorderBranch from './CatalogV2ReorderBranch.vue'
import type { CatalogV2Category, CatalogV2Group, CatalogV2Target } from './types'

interface TreeRow {
  nodeType: 'category' | 'group'
  id: string
  name: string
  depth: number
  hasChildren: boolean
  coverUrl: string | null
  hasActiveDiscounts: boolean
  isNew?: boolean
  newUntilDate?: string | null
  costMin?: number | null
  costMax?: number | null
  inStockCostMin?: number | null
  inStockCostMax?: number | null
  retailMin?: number | null
  retailMax?: number | null
  inStockRetailMin?: number | null
  inStockRetailMax?: number | null
}

const props = defineProps<{
  categories: CatalogV2Category[]
  groups: CatalogV2Group[]
  target: CatalogV2Target
  expandedKeys: Set<string>
  activeCategoryIds: Set<string>
  activeGroupIds: Set<string>
  controlAlertCount: number
  onlyStock: boolean
  reorderingCategories?: boolean
  reorderingLineups?: boolean
  reorderCategoryId?: string | null
  orderSaveStatus?: 'idle' | 'saving' | 'saved' | 'error'
  canStartLineupOrder?: boolean
  savingOrder?: boolean
  dayTick?: number
}>()

const emit = defineEmits<{
  (e: 'select-category', id: string): void
  (e: 'select-group', id: string): void
  (e: 'toggle-expand', key: string): void
  (e: 'select-rest'): void
  (e: 'select-overview'): void
  (e: 'select-control'): void
  (e: 'select-buying'): void
  (e: 'update:onlyStock', value: boolean): void
  (e: 'open-category-options'): void
  (e: 'open-photo', groupId: string): void
  (e: 'save-category-order', reordered: Array<{ id: string; order: number }>): void
  (e: 'cancel-category-order'): void
  (e: 'start-lineup-order'): void
  (e: 'auto-save-lineup-order', reordered: Array<{ id: string; order: number }>): void
  (e: 'done-lineup-order'): void
}>()

const groupsByParent = computed(() => {
  const map = new Map<string, CatalogV2Group[]>()
  for (const g of props.groups) {
    if (props.onlyStock && g.totalStock <= 0) continue
    const key = g.parentId ? `group:${g.parentId}` : `cat:${g.categoryId}`
    const list = map.get(key) || []
    list.push(g)
    map.set(key, list)
  }
  return map
})

const visibleNodes = computed<TreeRow[]>(() => {
  const result: TreeRow[] = []

  function walkGroups(parentKey: string, depth: number) {
    const children = groupsByParent.value.get(parentKey) || []
    for (const g of children) {
      const hasChildren = (groupsByParent.value.get(`group:${g.id}`) || []).length > 0
      result.push({
        nodeType: 'group',
        id: g.id,
        name: g.name,
        depth,
        hasChildren,
        coverUrl: g.coverUrl,
        hasActiveDiscounts: Boolean(g.hasActiveDiscounts),
        isNew: Boolean(g.isNew),
        newUntilDate: g.newUntilDate ?? null,
        costMin: g.costMin ?? null,
        costMax: g.costMax ?? null,
        inStockCostMin: g.inStockCostMin ?? null,
        inStockCostMax: g.inStockCostMax ?? null,
        retailMin: g.retailMin ?? null,
        retailMax: g.retailMax ?? null,
        inStockRetailMin: g.inStockRetailMin ?? null,
        inStockRetailMax: g.inStockRetailMax ?? null,
      })
      if (hasChildren && props.expandedKeys.has(`group:${g.id}`)) {
        walkGroups(`group:${g.id}`, depth + 1)
      }
    }
  }

  for (const cat of props.categories) {
    const children = groupsByParent.value.get(`cat:${cat.id}`) || []
    result.push({
      nodeType: 'category',
      id: cat.id,
      name: cat.name,
      depth: 0,
      hasChildren: children.length > 0,
      coverUrl: cat.coverUrl,
      hasActiveDiscounts: Boolean(cat.hasActiveDiscounts),
    })
    if (children.length > 0 && props.expandedKeys.has(`cat:${cat.id}`)) {
      walkGroups(`cat:${cat.id}`, 1)
    }
  }

  return result
})

const todayStr = computed(() => {
  void props.dayTick
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
})

function isRowNew(row: TreeRow): boolean {
  if (!row.isNew) return false
  if (row.newUntilDate) return row.newUntilDate >= todayStr.value
  return true
}

function fmtPriceNumber(value: number): string {
  return value.toFixed(2).replace('.', ',')
}

function formatPriceRange(min: number | null | undefined, max: number | null | undefined): string {
  if (min == null || max == null) return '—'
  return min === max ? fmtPriceNumber(min) : `${fmtPriceNumber(min)}–${fmtPriceNumber(max)}`
}

function formatRowCost(row: TreeRow): string {
  return props.onlyStock
    ? formatPriceRange(row.inStockCostMin, row.inStockCostMax)
    : formatPriceRange(row.costMin, row.costMax)
}

function formatRowRetail(row: TreeRow): string {
  return props.onlyStock
    ? formatPriceRange(row.inStockRetailMin, row.inStockRetailMax)
    : formatPriceRange(row.retailMin, row.retailMax)
}

function isCurrent(row: TreeRow): boolean {
  if (row.nodeType === 'category') {
    return (
      (props.target.type === 'category' && props.target.id === row.id) ||
      (props.target.type === 'ungrouped' && props.target.categoryId === row.id)
    )
  }
  return props.target.type === 'group' && props.target.id === row.id
}

function isExpanded(row: TreeRow): boolean {
  if (!row.hasChildren) return false
  return props.expandedKeys.has(`${row.nodeType === 'category' ? 'cat' : 'group'}:${row.id}`)
}

function isBranch(row: TreeRow): boolean {
  if (isCurrent(row)) return false
  return row.nodeType === 'category'
    ? props.activeCategoryIds.has(row.id)
    : props.activeGroupIds.has(row.id)
}

function onCategoryClick(row: TreeRow) {
  if (props.target.type === 'category' && props.target.id === row.id && row.hasChildren) {
    emit('toggle-expand', `cat:${row.id}`)
    return
  }
  emit('select-category', row.id)
}

function onGroupClick(row: TreeRow) {
  if (props.target.type === 'group' && props.target.id === row.id && row.hasChildren) {
    emit('toggle-expand', `group:${row.id}`)
    return
  }
  emit('select-group', row.id)
}

// Inline drag-and-drop категорий
const localCategories = ref<CatalogV2Category[]>([])
const catListRef = ref<HTMLElement | null>(null)
const dragId = ref<string | null>(null)
const dropIndex = ref<number | null>(null)

watch(
  () => [props.reorderingCategories, props.categories] as const,
  ([active, cats]) => {
    if (active) {
      localCategories.value = [...cats].sort((a, b) => a.order - b.order)
      dragId.value = null
      dropIndex.value = null
    }
  },
  { immediate: true },
)

function moveCatStep(index: number, delta: -1 | 1) {
  const nextIdx = index + delta
  if (nextIdx < 0 || nextIdx >= localCategories.value.length) return
  const copy = [...localCategories.value]
  const [item] = copy.splice(index, 1)
  copy.splice(nextIdx, 0, item)
  localCategories.value = copy
}

function startCatDrag(event: PointerEvent, id: string) {
  if ((event.target as HTMLElement)?.closest('button')) return
  dragId.value = id
  dropIndex.value = localCategories.value.findIndex((c) => c.id === id)
  ;(event.currentTarget as HTMLElement)?.setPointerCapture?.(event.pointerId)
}

function moveCatDrag(event: PointerEvent) {
  if (!dragId.value || !catListRef.value) return
  const rows = Array.from(catListRef.value.querySelectorAll<HTMLElement>('[data-cat-id]'))
  let nextDrop = rows.length
  for (let i = 0; i < rows.length; i++) {
    const rect = rows[i].getBoundingClientRect()
    if (event.clientY < rect.top + rect.height / 2) {
      nextDrop = i
      break
    }
  }
  dropIndex.value = nextDrop
}

function endCatDrag(event: PointerEvent) {
  if (!dragId.value) return
  const fromIdx = localCategories.value.findIndex((c) => c.id === dragId.value)
  let toIdx = dropIndex.value ?? fromIdx
  if (fromIdx !== -1 && toIdx !== fromIdx) {
    if (toIdx > fromIdx) toIdx -= 1
    const copy = [...localCategories.value]
    const [item] = copy.splice(fromIdx, 1)
    copy.splice(Math.max(0, Math.min(copy.length, toIdx)), 0, item)
    localCategories.value = copy
  }
  dragId.value = null
  dropIndex.value = null
  ;(event.currentTarget as HTMLElement)?.releasePointerCapture?.(event.pointerId)
}

function cancelCatDrag() {
  dragId.value = null
  dropIndex.value = null
}

function saveCategoryOrder() {
  emit(
    'save-category-order',
    localCategories.value.map((cat, index) => ({ id: cat.id, order: index })),
  )
}

// Inline drag-and-drop порядка линеек прямо в боковом меню
const reorderExpandedCats = ref<Set<string>>(new Set())
const lineupOrderOverrides = reactive<Record<string, number>>({})

watch(
  () => [props.reorderingLineups, props.reorderCategoryId] as const,
  ([active, catId]) => {
    if (!active) {
      for (const key of Object.keys(lineupOrderOverrides)) {
        delete lineupOrderOverrides[key]
      }
      return
    }
    const targetCatId = catId || props.categories[0]?.id
    const next = new Set<string>()
    if (targetCatId) next.add(targetCatId)
    reorderExpandedCats.value = next
  },
  { immediate: true },
)

function toggleReorderCategory(catId: string) {
  const next = new Set(reorderExpandedCats.value)
  if (next.has(catId)) next.delete(catId)
  else next.add(catId)
  reorderExpandedCats.value = next
}

function effectiveGroupOrder(group: CatalogV2Group): number {
  const ov = lineupOrderOverrides[group.id]
  return ov !== undefined ? ov : group.order
}

function handleLineupReorderSiblings(categoryId: string, parentId: string | null, orderedIds: string[]) {
  if (orderedIds.length < 2) return

  const allSiblings = props.groups
    .filter((g) => g.categoryId === categoryId && (g.parentId || null) === parentId)
    .sort((a, b) => (effectiveGroupOrder(a) - effectiveGroupOrder(b)) || a.name.localeCompare(b.name, 'ru'))

  const visibleIdSet = new Set(orderedIds)
  const visibleSiblings = allSiblings.filter((g) => visibleIdSet.has(g.id))
  if (visibleSiblings.length !== orderedIds.length) return

  // Переиспользуем слоты видимых линеек, чтобы скрытые нулевые не трогать в базе (ни order, ни parked_order)
  const existingOrders = visibleSiblings.map(effectiveGroupOrder).sort((a, b) => a - b)
  const hasDistinctExisting = new Set(existingOrders).size === existingOrders.length

  let targetSlots: number[]
  if (hasDistinctExisting) {
    targetSlots = existingOrders
  } else {
    targetSlots = []
    allSiblings.forEach((g, idx) => {
      if (visibleIdSet.has(g.id)) targetSlots.push(idx)
    })
  }

  const payload = orderedIds.map((id, idx) => ({
    id,
    order: targetSlots[idx] ?? idx,
  }))

  for (const item of payload) {
    lineupOrderOverrides[item.id] = item.order
  }

  emit('auto-save-lineup-order', payload)
}
</script>

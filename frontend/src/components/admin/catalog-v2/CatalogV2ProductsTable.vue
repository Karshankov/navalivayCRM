<template>
  <div>
    <div v-if="checkedKeys.size > 0" class="cv2-bulk" data-test="catalog-v2-bulk-bar">
      <span>Выбрано · {{ checkedKeys.size }}</span>
      <div class="cv2-bulk-actions">
        <button type="button" data-test="catalog-v2-bulk-transfer" @click="$emit('bulk', 'transfer')">
          Переместить
        </button>
        <button type="button" data-test="catalog-v2-bulk-resort" @click="$emit('bulk', 'resort')">
          Пересорт
        </button>
        <button type="button" data-test="catalog-v2-bulk-move" @click="$emit('bulk', 'move')">
          В линейку
        </button>
        <button type="button" data-test="catalog-v2-bulk-discount" @click="$emit('open-bulk-discount')">
          Проставить скидку
        </button>
        <button type="button" data-test="catalog-v2-bulk-price" @click="$emit('bulk', 'price')">
          Цена
        </button>
        <button
          type="button"
          class="!bg-white/15 !text-white hover:!bg-white/25"
          title="Снять выделение"
          aria-label="Снять выделение"
          @click="$emit('clear-selection')"
        >
          ×
        </button>
      </div>
    </div>

    <!-- Панель быстрой сортировки внутри линейки/таблицы -->
    <div v-if="showSortBar !== false" class="cv2-sortbar" data-test="catalog-v2-sort-bar">
      <button
        type="button"
        class="cv2-sort-chip"
        :class="{ 'is-active': activeSort === 'default' || activeSort === 'name_asc' }"
        data-test="catalog-v2-sort-name-asc"
        @click="selectPresetSort('name_asc')"
      >
        По названию
      </button>
      <button
        type="button"
        class="cv2-sort-chip"
        :class="{ 'is-active': activeSort === 'total_asc' }"
        data-test="catalog-v2-sort-total-asc"
        @click="selectPresetSort('total_asc', true)"
      >
        Сначала меньше (0 → ∞)
      </button>
      <button
        type="button"
        class="cv2-sort-chip"
        :class="{ 'is-active': activeSort === 'total_desc' }"
        data-test="catalog-v2-sort-total-desc"
        @click="selectPresetSort('total_desc')"
      >
        Сначала больше
      </button>
      <button
        type="button"
        class="cv2-sort-chip"
        :class="{ 'is-active': activeSort === 'retail_asc' }"
        data-test="catalog-v2-sort-retail-asc"
        @click="selectPresetSort('retail_asc', true)"
      >
        По рознице ↑
      </button>

      <button
        v-if="onlyStock && (zeroStockCount ?? 0) > 0"
        type="button"
        class="cv2-sort-zero-chip"
        :class="{ 'is-showing': includeZero }"
        data-test="catalog-v2-toggle-zero"
        @click="$emit('toggle-include-zero', !includeZero)"
      >
        <template v-if="!includeZero">
          Скрыто с нулём: {{ zeroStockCount }} · Показать нулевые
        </template>
        <template v-else>
          Нулевые показаны ({{ zeroStockCount }}) · Скрыть
        </template>
      </button>
    </div>

    <section class="cv2-section">
      <div class="cv2-line is-head">
        <input
          type="checkbox"
          :checked="allVisibleChecked"
          :indeterminate="someVisibleChecked && !allVisibleChecked"
          aria-label="Выбрать все видимые позиции"
          @change="toggleAll(($event.target as HTMLInputElement).checked)"
        />
        <button
          type="button"
          class="cv2-th-btn is-left"
          :class="{ 'is-active': activeSort === 'name_asc' || activeSort === 'name_desc' }"
          data-test="catalog-v2-th-name"
          @click="toggleColumnSort('name')"
        >
          <span>Товар</span>
          <span v-if="sortArrow('name')" aria-hidden="true">{{ sortArrow('name') }}</span>
        </button>
        <button
          type="button"
          class="cv2-th-btn"
          :class="{ 'is-active': activeSort === 'retail_asc' || activeSort === 'retail_desc' }"
          data-test="catalog-v2-th-retail"
          @click="toggleColumnSort('retail', true)"
        >
          <span>Розница</span>
          <span v-if="sortArrow('retail')" aria-hidden="true">{{ sortArrow('retail') }}</span>
        </button>
        <button
          type="button"
          class="cv2-th-btn"
          :class="{ 'is-active': activeSort === 'warehouse_asc' || activeSort === 'warehouse_desc' }"
          data-test="catalog-v2-th-warehouse"
          @click="toggleColumnSort('warehouse', true)"
        >
          <span>Склад</span>
          <span v-if="sortArrow('warehouse')" aria-hidden="true">{{ sortArrow('warehouse') }}</span>
        </button>
        <button
          type="button"
          class="cv2-th-btn"
          :class="{ 'is-active': activeSort === 'total_asc' || activeSort === 'total_desc' }"
          data-test="catalog-v2-th-total"
          @click="toggleColumnSort('total', true)"
        >
          <span>Всего</span>
          <span v-if="sortArrow('total')" aria-hidden="true">{{ sortArrow('total') }}</span>
        </button>
        <button
          type="button"
          class="cv2-th-btn"
          :class="{ 'is-active': activeSort === 'price_asc' || activeSort === 'price_desc' }"
          data-test="catalog-v2-th-price"
          @click="toggleColumnSort('price')"
        >
          <span>Цена, BYN</span>
          <span v-if="sortArrow('price')" aria-hidden="true">{{ sortArrow('price') }}</span>
        </button>
        <span aria-hidden="true" />
      </div>

      <div v-if="loading && !items.length" class="cv2-empty-box">
        Загружаем товары…
      </div>

      <template v-else-if="items.length">
        <div
          v-for="item in items"
          :key="item.rowKey"
          class="cv2-line"
          :class="{
            'is-checked': checkedKeys.has(item.rowKey),
            'is-zero': item.totalStock <= 0,
          }"
          :data-test="`catalog-v2-item-${item.rowKey}`"
        >
          <input
            type="checkbox"
            :checked="checkedKeys.has(item.rowKey)"
            :aria-label="`Выбрать ${item.title}`"
            @change="$emit('toggle-row', item.rowKey, ($event.target as HTMLInputElement).checked)"
          />

          <div class="min-w-0 cursor-pointer" @click="$emit('edit-item', item)">
            <div class="flex items-center gap-2 min-w-0">
              <span
                v-if="item.colorCode"
                class="inline-block h-3 w-3 shrink-0 rounded-full border border-slate-300"
                :style="{ backgroundColor: item.colorCode }"
                aria-hidden="true"
              />
              <b class="truncate text-[#12254b] hover:text-[#1262ed]">
                {{ item.title }}<template v-if="item.variantName"> — {{ item.variantName }}</template>
              </b>
            </div>
            <small v-if="showLineup" class="block truncate text-[12px] text-[#71819d] !mt-0.5">
              {{ item.groupName || `${item.categoryName} · без линейки` }}
            </small>
          </div>

          <span :class="{ 'cv2-danger': item.retailStock <= 0 }">{{ item.retailStock }}</span>
          <span>{{ item.warehouseStock }}</span>
          <b :class="{ 'cv2-danger': item.totalStock <= 0 }">{{ item.totalStock }}</b>

          <span class="cv2-amount18">
            <template v-if="effectiveDiscountInfo(item)">
              <b>{{ formatPrice(effectiveDiscountInfo(item)!.price) }}</b>
              <small>{{ effectiveDiscountInfo(item)!.term }}</small>
            </template>
            <template v-else>{{ formatPrice(item.priceRub) }}</template>
          </span>

          <button
            type="button"
            class="cv2-pct18"
            :class="{ 'is-discounted': hasAnyDiscount(item) }"
            :title="hasAnyDiscount(item) ? 'Изменить или снять скидку' : 'Поставить скидку'"
            :aria-label="`Скидка · ${item.title}`"
            :data-test="`catalog-v2-item-discount-${item.rowKey}`"
            @click.stop="$emit('open-discount', item)"
          >
            %
          </button>
        </div>

        <div
          v-if="hasMore"
          class="flex items-center justify-between gap-3 border-t border-[#edf1f7] bg-[#fafbfe] px-5 py-3"
        >
          <span class="text-xs text-[#687b9a]">Показано {{ items.length }} из {{ total }}</span>
          <button
            type="button"
            class="cv2-btn !py-1.5 !px-3.5 !text-xs"
            :disabled="loading"
            @click="$emit('load-more')"
          >
            {{ loading ? 'Загружаем…' : 'Показать ещё' }}
          </button>
        </div>
      </template>

      <div v-else class="cv2-empty-box">
        <template v-if="onlyStockEmpty && !includeZero">
          Нет товаров в наличии.
          <button
            type="button"
            class="cv2-btn cv2-btn--flat ml-1 !inline-flex !px-2 !py-1 !text-[#1262ed]"
            @click="$emit('show-all-stock')"
          >
            Показать все
          </button>
        </template>
        <template v-else>
          Нет товаров
        </template>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { CatalogV2BulkMode, CatalogV2Item, CatalogV2SortKey } from './types'

const props = withDefaults(defineProps<{
  items: CatalogV2Item[]
  checkedKeys: Set<string>
  showLineup?: boolean
  loading?: boolean
  hasMore?: boolean
  total?: number
  onlyStockEmpty?: boolean
  sortKey?: CatalogV2SortKey
  showSortBar?: boolean
  onlyStock?: boolean
  includeZero?: boolean
  zeroStockCount?: number
  dayTick?: number
}>(), {
  showSortBar: true,
})

const emit = defineEmits<{
  (e: 'toggle-row', rowKey: string, checked: boolean): void
  (e: 'toggle-all', rowKeys: string[], checked: boolean): void
  (e: 'clear-selection'): void
  (e: 'edit-item', item: CatalogV2Item): void
  (e: 'bulk', mode: CatalogV2BulkMode): void
  (e: 'open-discount', item: CatalogV2Item): void
  (e: 'open-bulk-discount'): void
  (e: 'update:sortKey', value: CatalogV2SortKey): void
  (e: 'toggle-include-zero', value: boolean): void
  (e: 'load-more'): void
  (e: 'show-all-stock'): void
}>()

const activeSort = computed<CatalogV2SortKey>(() => props.sortKey || 'default')

const todayStr = computed(() => {
  void props.dayTick
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
})

const allVisibleChecked = computed(() => (
  props.items.length > 0 && props.items.every((item) => props.checkedKeys.has(item.rowKey))
))

const someVisibleChecked = computed(() => (
  props.items.some((item) => props.checkedKeys.has(item.rowKey))
))

function toggleAll(checked: boolean) {
  emit('toggle-all', props.items.map((item) => item.rowKey), checked)
}

function selectPresetSort(key: CatalogV2SortKey, revealZeros = false) {
  emit('update:sortKey', key)
  if (revealZeros && props.onlyStock && !props.includeZero && (props.zeroStockCount ?? 0) > 0) {
    emit('toggle-include-zero', true)
  }
}

type SortColumn = 'name' | 'retail' | 'warehouse' | 'total' | 'price'

function toggleColumnSort(col: SortColumn, revealZerosOnAsc = false) {
  const ascKey = `${col}_asc` as CatalogV2SortKey
  const descKey = `${col}_desc` as CatalogV2SortKey
  let next: CatalogV2SortKey
  if (activeSort.value === ascKey || (col === 'name' && activeSort.value === 'default')) {
    next = descKey
  } else {
    next = ascKey
  }
  emit('update:sortKey', next)
  if (revealZerosOnAsc && next === ascKey && props.onlyStock && !props.includeZero && (props.zeroStockCount ?? 0) > 0) {
    emit('toggle-include-zero', true)
  }
}

function sortArrow(col: SortColumn): string {
  if (activeSort.value === `${col}_asc`) return '↑'
  if (activeSort.value === `${col}_desc`) return '↓'
  return ''
}

function formatTerm(untilDate: string | null | undefined): string {
  if (!untilDate) return 'Бессрочно'
  const parts = untilDate.split('-')
  if (parts.length !== 3) return `до ${untilDate}`
  return `до ${parts[2]}.${parts[1]}.${parts[0]}`
}

function effectiveDiscountInfo(item: CatalogV2Item): { price: number; term: string } | null {
  const today = todayStr.value
  const ind =
    item.discount?.active &&
    (!item.discount.untilDate || item.discount.untilDate >= today) &&
    item.discount.price < item.priceRub
      ? item.discount
      : null
  const grp =
    item.groupDiscount?.active &&
    (!item.groupDiscount.untilDate || item.groupDiscount.untilDate >= today) &&
    item.groupDiscount.price < item.priceRub
      ? item.groupDiscount
      : null

  if (!ind && !grp) return null
  if (ind && grp) {
    const winner = ind.price <= grp.price ? ind : grp
    return { price: winner.price, term: formatTerm(winner.untilDate) }
  }
  const active = ind || grp!
  return { price: active.price, term: formatTerm(active.untilDate) }
}

function hasAnyDiscount(item: CatalogV2Item): boolean {
  return effectiveDiscountInfo(item) !== null
}

function formatPrice(value: number): string {
  const num = Number(value || 0)
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.00$/, '')
}
</script>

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

    <section class="cv2-section">
      <div class="cv2-line is-head">
        <input
          type="checkbox"
          :checked="allVisibleChecked"
          :indeterminate="someVisibleChecked && !allVisibleChecked"
          aria-label="Выбрать все видимые позиции"
          @change="toggleAll(($event.target as HTMLInputElement).checked)"
        />
        <span>Товар</span>
        <span>Розница</span>
        <span>Склад</span>
        <span>Всего</span>
        <span>Цена, BYN</span>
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
          :class="{ 'is-checked': checkedKeys.has(item.rowKey) }"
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
          <b>{{ item.totalStock }}</b>

          <span>
            <template v-if="effectiveDiscount(item) !== null">
              <span class="text-[#d74255] font-semibold">{{ formatPrice(effectiveDiscount(item)!) }}</span>
              <span class="ml-1 text-[11px] text-[#8898b5] line-through">{{ formatPrice(item.priceRub) }}</span>
            </template>
            <template v-else>{{ formatPrice(item.priceRub) }}</template>
          </span>

          <button
            type="button"
            class="cv2-btn cv2-btn--flat !p-1.5 justify-self-end"
            title="Редактировать товар"
            aria-label="Редактировать товар"
            @click="$emit('edit-item', item)"
          >
            <PencilIcon class="h-4 w-4" />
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
        <template v-if="onlyStockEmpty">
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
import { PencilIcon } from '@heroicons/vue/24/outline'
import type { CatalogV2BulkMode, CatalogV2Item } from './types'

const props = defineProps<{
  items: CatalogV2Item[]
  checkedKeys: Set<string>
  showLineup?: boolean
  loading?: boolean
  hasMore?: boolean
  total?: number
  onlyStockEmpty?: boolean
}>()

const emit = defineEmits<{
  (e: 'toggle-row', rowKey: string, checked: boolean): void
  (e: 'toggle-all', rowKeys: string[], checked: boolean): void
  (e: 'clear-selection'): void
  (e: 'edit-item', item: CatalogV2Item): void
  (e: 'bulk', mode: CatalogV2BulkMode): void
  (e: 'load-more'): void
  (e: 'show-all-stock'): void
}>()

const allVisibleChecked = computed(() => (
  props.items.length > 0 && props.items.every((item) => props.checkedKeys.has(item.rowKey))
))

const someVisibleChecked = computed(() => (
  props.items.some((item) => props.checkedKeys.has(item.rowKey))
))

function toggleAll(checked: boolean) {
  emit('toggle-all', props.items.map((item) => item.rowKey), checked)
}

function effectiveDiscount(item: CatalogV2Item): number | null {
  if (item.discount?.active && item.discount.price < item.priceRub) {
    return item.discount.price
  }
  if (item.groupDiscount?.active && item.groupDiscount.price < item.priceRub) {
    return item.groupDiscount.price
  }
  return null
}

function formatPrice(value: number): string {
  const num = Number(value || 0)
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.00$/, '')
}
</script>

<template>
  <div data-test="catalog-v2-grouped-products">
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

    <div v-if="loading && !items.length" class="cv2-section">
      <div class="cv2-empty-box">Загружаем вкусы…</div>
    </div>

    <div v-else-if="!sections.length" class="cv2-section">
      <div class="cv2-empty-box">
        <template v-if="onlyStock">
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
          В этом разделе пока нет товаров
        </template>
      </div>
    </div>

    <section
      v-for="sec in sections"
      :key="sec.id"
      class="cv2-section"
      :data-test="`catalog-v2-group-section-${sec.id}`"
    >
      <div
        class="cv2-group-card-head"
        :class="{ 'is-collapsed': collapsedIds.has(sec.id) }"
      >
        <button
          type="button"
          class="cv2-photo-btn is-medium"
          :aria-label="`Фото · ${sec.group.name}`"
          @click.stop="$emit('open-photo', sec.group.id)"
        >
          <img v-if="sec.group.coverUrl" :src="sec.group.coverUrl" alt="" loading="lazy" />
          <PhotoIcon v-else class="h-5 w-5" />
          <span class="cv2-photo-veil">
            <CameraIcon class="h-3.5 w-3.5" />
          </span>
        </button>

        <div class="min-w-0 flex-1">
          <button
            type="button"
            class="border-none bg-transparent p-0 text-left font-bold text-[#12254b] hover:text-[#1262ed] cursor-pointer truncate max-w-full block"
            @click="$emit('open-group', sec.group.id)"
          >
            <span v-if="sec.prefix" class="text-[#71819d] font-medium">{{ sec.prefix }} / </span>
            {{ sec.group.name }}
          </button>
          <small class="!mt-0.5 text-[12px] text-[#71819d]">
            {{ sec.items.length }} поз. · розница {{ sec.retailSum }} · склад {{ sec.warehouseSum }} · всего <b>{{ sec.totalSum }}</b> шт.
          </small>
        </div>

        <button
          type="button"
          class="cv2-pin"
          :class="{ 'is-pinned': sec.group.totalControl }"
          :title="sec.group.totalControl ? 'Снять с контроля' : 'В тотальный контроль'"
          :aria-label="sec.group.totalControl ? `Снять с контроля ${sec.group.name}` : `В тотальный контроль ${sec.group.name}`"
          @click.stop="$emit('toggle-watch', sec.group.id)"
        >
          <EyeIcon class="h-4 w-4" />
        </button>

        <button
          type="button"
          class="cv2-btn cv2-btn--flat !p-1.5"
          title="Действия с линейкой"
          aria-label="Действия с линейкой"
          @click.stop="$emit('open-menu', sec.group.id)"
        >
          <EllipsisHorizontalIcon class="h-4 w-4" />
        </button>

        <button
          type="button"
          class="cv2-btn cv2-btn--flat !p-1.5"
          :aria-label="collapsedIds.has(sec.id) ? 'Развернуть вкусы' : 'Свернуть вкусы'"
          @click="toggleCollapse(sec.id)"
        >
          <ChevronDownIcon v-if="!collapsedIds.has(sec.id)" class="h-4 w-4" />
          <ChevronRightIcon v-else class="h-4 w-4" />
        </button>
      </div>

      <template v-if="!collapsedIds.has(sec.id)">
        <div v-if="sec.items.length" class="cv2-line is-head">
          <input
            type="checkbox"
            :checked="sec.items.every((i) => checkedKeys.has(i.rowKey))"
            :indeterminate="sec.items.some((i) => checkedKeys.has(i.rowKey)) && !sec.items.every((i) => checkedKeys.has(i.rowKey))"
            :aria-label="`Выбрать все в ${sec.group.name}`"
            @change="$emit('toggle-all', sec.items.map((i) => i.rowKey), ($event.target as HTMLInputElement).checked)"
          />
          <span>Вкус / Товар</span>
          <span>Розница</span>
          <span>Склад</span>
          <span>Всего</span>
          <span>Цена, BYN</span>
          <span aria-hidden="true" />
        </div>

        <div
          v-for="item in sec.items"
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

        <div v-if="!sec.items.length" class="px-5 py-3 text-xs text-[#71819d]">
          В этой линейке пока нет товаров
        </div>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  CameraIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  EllipsisHorizontalIcon,
  EyeIcon,
  PencilIcon,
  PhotoIcon,
} from '@heroicons/vue/24/outline'
import type { CatalogV2BulkMode, CatalogV2Group, CatalogV2Item } from './types'

const props = defineProps<{
  parentGroup: CatalogV2Group
  allGroups: CatalogV2Group[]
  items: CatalogV2Item[]
  checkedKeys: Set<string>
  loading?: boolean
  onlyStock?: boolean
}>()

defineEmits<{
  (e: 'toggle-row', rowKey: string, checked: boolean): void
  (e: 'toggle-all', rowKeys: string[], checked: boolean): void
  (e: 'clear-selection'): void
  (e: 'edit-item', item: CatalogV2Item): void
  (e: 'bulk', mode: CatalogV2BulkMode): void
  (e: 'open-group', groupId: string): void
  (e: 'open-photo', groupId: string): void
  (e: 'open-menu', groupId: string): void
  (e: 'toggle-watch', groupId: string): void
  (e: 'show-all-stock'): void
}>()

const collapsedIds = ref<Set<string>>(new Set())

function toggleCollapse(id: string) {
  const next = new Set(collapsedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  collapsedIds.value = next
}

interface GroupSection {
  id: string
  group: CatalogV2Group
  prefix: string
  items: CatalogV2Item[]
  retailSum: number
  warehouseSum: number
  totalSum: number
}

const sections = computed<GroupSection[]>(() => {
  const itemsByGroup = new Map<string, CatalogV2Item[]>()
  for (const item of props.items) {
    const gid = item.groupId || props.parentGroup.id
    const list = itemsByGroup.get(gid) || []
    list.push(item)
    itemsByGroup.set(gid, list)
  }

  const result: GroupSection[] = []
  const directItems = itemsByGroup.get(props.parentGroup.id) || []
  if (directItems.length > 0) {
    result.push({
      id: props.parentGroup.id,
      group: props.parentGroup,
      prefix: '',
      items: directItems,
      retailSum: directItems.reduce((s, i) => s + i.retailStock, 0),
      warehouseSum: directItems.reduce((s, i) => s + i.warehouseStock, 0),
      totalSum: directItems.reduce((s, i) => s + i.totalStock, 0),
    })
  }

  function walkDescendants(parentId: string, prefixParts: string[]) {
    const children = props.allGroups
      .filter((g) => g.parentId === parentId)
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'ru'))
    for (const child of children) {
      const childItems = itemsByGroup.get(child.id) || []
      if (props.onlyStock && child.totalStock <= 0 && childItems.length === 0) {
        continue
      }
      if (!child.hasChildren || childItems.length > 0) {
        if (!props.onlyStock || childItems.length > 0) {
          result.push({
            id: child.id,
            group: child,
            prefix: prefixParts.join(' / '),
            items: childItems,
            retailSum: childItems.reduce((s, i) => s + i.retailStock, 0),
            warehouseSum: childItems.reduce((s, i) => s + i.warehouseStock, 0),
            totalSum: childItems.reduce((s, i) => s + i.totalStock, 0),
          })
        }
      }
      if (child.hasChildren) {
        walkDescendants(child.id, [...prefixParts, child.name])
      }
    }
  }

  walkDescendants(props.parentGroup.id, [])
  return result
})

function effectiveDiscount(item: CatalogV2Item): number | null {
  if (item.discount?.active && item.discount.price < item.priceRub) return item.discount.price
  if (item.groupDiscount?.active && item.groupDiscount.price < item.priceRub) return item.groupDiscount.price
  return null
}

function formatPrice(value: number): string {
  const num = Number(value || 0)
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.00$/, '')
}
</script>

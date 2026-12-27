<template>
  <AdminModal
    :isOpen="isOpen && group !== null"
    :title="group?.name || 'Линейка'"
    size="lg"
    :showActions="false"
    @close="$emit('close')"
    @cancel="$emit('close')"
  >
    <div v-if="group" class="space-y-4" data-test="catalog-v2-inspect-modal">
      <div class="flex flex-wrap items-center gap-3 rounded-xl bg-[#f5f8fc] px-4 py-3.5 text-sm text-[#12254b]">
        <b class="text-base tabular-nums">{{ group.totalStock }} шт.</b>
        <span class="text-[#516789] tabular-nums">
          Розница {{ group.totalRetailStock }} · Склад {{ group.totalWarehouseStock }}
        </span>
        <b class="ml-auto text-[#12254b] tabular-nums">{{ group.daysWord || '—' }}</b>
      </div>

      <p class="text-xs text-[#677c99]">
        <template v-if="(group.sales7d ?? 0) > 0">
          Продано {{ group.sales7d }} шт. за неделю · {{ dailyRate }} шт. в день
        </template>
        <template v-else>
          Нет данных о продажах за неделю
        </template>
        <template v-if="group.minStockThreshold && group.minStockThreshold > 0">
          · Порог {{ group.minStockThreshold }} шт.
        </template>
      </p>

      <div v-if="loading" class="py-6 text-center text-sm text-[#677c99]">
        Загружаем позиции…
      </div>

      <div v-else-if="sortedItems.length" class="max-h-[46vh] overflow-y-auto pr-1">
        <div class="cv2-vrow text-[#71819d] !text-xs font-semibold">
          <span>Позиция</span>
          <span>Точка</span>
          <span>Склад</span>
          <span />
        </div>

        <div
          v-for="item in sortedItems"
          :key="item.rowKey"
          class="cv2-vrow"
          :data-test="`catalog-v2-inspect-item-${item.rowKey}`"
        >
          <b class="truncate text-[#12254b]">
            {{ item.title }}<template v-if="item.variantName"> — {{ item.variantName }}</template>
          </b>
          <span>{{ item.retailStock }}</span>
          <span>{{ item.warehouseStock }}</span>
          <div>
            <b v-if="item.retailStock <= 0 && item.warehouseStock <= 0" class="cv2-danger">
              Закупить
            </b>
            <button
              v-else-if="item.retailStock <= 1 && item.warehouseStock > 0"
              type="button"
              class="cv2-link-move"
              :data-test="`catalog-v2-inspect-move-${item.rowKey}`"
              @click="$emit('quick-move', item)"
            >
              Переместить
            </button>
            <span v-else class="text-[#71819d]">В наличии</span>
          </div>
        </div>
      </div>

      <div v-else class="rounded-xl bg-[#f5f8fc] px-4 py-5 text-center text-sm text-[#677c99]">
        В этой линейке пока нет позиций
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 border-t border-[#e6ecf5] pt-4">
        <button
          type="button"
          class="cv2-btn cv2-btn--flat"
          data-test="catalog-v2-inspect-toggle-watch"
          @click="$emit('toggle-watch', group.id)"
        >
          {{ group.totalControl ? 'Снять с контроля' : 'В тотальный контроль' }}
        </button>
        <button
          type="button"
          class="cv2-btn cv2-btn--primary"
          data-test="catalog-v2-inspect-open-group"
          @click="$emit('open-group', group.id)"
        >
          Открыть линейку →
        </button>
      </div>
    </div>
  </AdminModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AdminModal from '@/components/AdminModal.vue'
import { $fetch } from '@/utils/http'
import type { CatalogV2Group, CatalogV2Item, CatalogV2ItemsResponse } from './types'

const props = defineProps<{
  isOpen: boolean
  group: CatalogV2Group | null
  authHeaders: Record<string, string>
}>()

defineEmits<{
  (e: 'close'): void
  (e: 'toggle-watch', groupId: string): void
  (e: 'open-group', groupId: string): void
  (e: 'quick-move', item: CatalogV2Item): void
}>()

const loading = ref(false)
const items = ref<CatalogV2Item[]>([])

const dailyRate = computed(() => {
  const s = props.group?.sales7d ?? 0
  return (s / 7).toFixed(1).replace(/\.0$/, '')
})

const sortedItems = computed(() => (
  items.value
    .slice()
    .sort((a, b) => {
      const aKey = a.totalStock <= 0 ? -1 : a.retailStock
      const bKey = b.totalStock <= 0 ? -1 : b.retailStock
      return aKey - bKey || a.title.localeCompare(b.title, 'ru')
    })
))

async function loadItems() {
  if (!props.isOpen || !props.group) return
  loading.value = true
  try {
    const params = new URLSearchParams({
      scope: 'group',
      groupId: props.group.id,
      includeChildren: 'true',
      limit: '500',
      page: '1',
    })
    const res = await $fetch<CatalogV2ItemsResponse>(`/api/admin/catalog-v2/items?${params.toString()}`, {
      headers: props.authHeaders,
    })
    items.value = res.items || []
  } catch {
    items.value = []
  } finally {
    loading.value = false
  }
}

watch(
  () => [props.isOpen, props.group?.id] as const,
  ([open]) => {
    if (open) {
      void loadItems()
    } else {
      items.value = []
    }
  },
  { immediate: true },
)
</script>

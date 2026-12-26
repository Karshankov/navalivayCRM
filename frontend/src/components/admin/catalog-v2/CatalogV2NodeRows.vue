<template>
  <section class="cv2-section">
    <div
      v-for="row in rows"
      :key="row.key"
      class="cv2-row"
      :data-test="`catalog-v2-row-${row.key}`"
      @click="$emit('open', row)"
    >
      <div class="cv2-ico">
        <img v-if="row.coverUrl" :src="row.coverUrl" alt="" />
        <FolderIcon v-else-if="row.isParent" class="h-5 w-5" />
        <Square3Stack3DIcon v-else class="h-5 w-5" />
      </div>

      <div class="cv2-row-body">
        <b class="cv2-row-title">{{ row.name }}</b>
        <small class="cv2-row-sub">{{ row.subtitle }}</small>
      </div>

      <div class="cv2-counter">
        <b>{{ row.totalStock }}</b> шт.
      </div>

      <button
        v-if="!row.hideMenu"
        type="button"
        class="cv2-btn cv2-btn--flat !p-1.5"
        title="Действия"
        aria-label="Действия"
        @click.stop="$emit('menu', row)"
      >
        <EllipsisHorizontalIcon class="h-4 w-4" />
      </button>

      <ChevronRightIcon class="h-4 w-4 shrink-0 text-[#94a1ba]" aria-hidden="true" />
    </div>

    <div v-if="!rows.length" class="cv2-empty-box">
      {{ emptyText || 'Разделы не найдены' }}
    </div>
  </section>
</template>

<script setup lang="ts">
import {
  ChevronRightIcon,
  EllipsisHorizontalIcon,
  FolderIcon,
  Square3Stack3DIcon,
} from '@heroicons/vue/24/outline'

export interface CatalogV2RowItem {
  key: string
  nodeType: 'category' | 'group' | 'ungrouped'
  id: string
  categoryId?: string
  name: string
  subtitle: string
  totalStock: number
  isParent: boolean
  coverUrl?: string | null
  hideMenu?: boolean
}

defineProps<{
  rows: CatalogV2RowItem[]
  emptyText?: string
}>()

defineEmits<{
  (e: 'open', row: CatalogV2RowItem): void
  (e: 'menu', row: CatalogV2RowItem): void
}>()
</script>

<template>
  <div>
    <div v-if="reordering" class="cv2-reorder-bar" data-test="catalog-v2-reorder-bar">
      <span>Перетащите линейки мышью или кнопками ↑ ↓</span>
      <div class="ml-auto flex items-center gap-2">
        <button
          type="button"
          class="cv2-btn !py-1.5 !px-3 !text-xs"
          :disabled="savingOrder"
          @click="$emit('cancel-order')"
        >
          Отмена
        </button>
        <button
          type="button"
          class="cv2-btn cv2-btn--primary !py-1.5 !px-3.5 !text-xs"
          :disabled="savingOrder || !sortableRows.length"
          data-test="catalog-v2-save-order"
          @click="saveOrder"
        >
          {{ savingOrder ? 'Сохраняем…' : 'Сохранить порядок' }}
        </button>
      </div>
    </div>

    <section ref="listRef" class="cv2-section">
      <!-- Режим inline drag-and-drop -->
      <template v-if="reordering">
        <div
          v-for="(row, idx) in sortableRows"
          :key="row.key"
          :data-order-id="row.id"
          class="cv2-row is-reordering"
          :class="{
            'is-dragging': dragId === row.id,
            'is-drop-before': isMeaningfulDrop && dropIndex === idx && dragId !== row.id,
            'is-drop-after': isMeaningfulDrop && dropIndex === sortableRows.length && idx === sortableRows.length - 1 && dragId !== row.id,
          }"
          @pointerdown="startDrag($event, row.id)"
          @pointermove="moveDrag"
          @pointerup="endDrag"
          @pointercancel="cancelDrag"
        >
          <span class="cv2-drag-handle" aria-hidden="true">
            <svg viewBox="0 0 20 20" fill="currentColor" class="h-4 w-4">
              <circle cx="7" cy="5" r="1.4" />
              <circle cx="13" cy="5" r="1.4" />
              <circle cx="7" cy="10" r="1.4" />
              <circle cx="13" cy="10" r="1.4" />
              <circle cx="7" cy="15" r="1.4" />
              <circle cx="13" cy="15" r="1.4" />
            </svg>
          </span>

          <div class="cv2-photo-btn is-medium pointer-events-none">
            <img v-if="row.coverUrl" :src="row.coverUrl" alt="" loading="lazy" />
            <PhotoIcon v-else class="h-5 w-5" />
          </div>

          <div class="cv2-row-body">
            <div class="flex flex-wrap items-center gap-1.5 min-w-0">
              <b class="cv2-row-title max-w-full">{{ row.name }}</b>
              <span
                v-if="isRowNew(row)"
                class="cv2-badge-new"
                :title="row.newUntilDate ? `Новинка до ${row.newUntilDate}` : 'Новинка'"
                :data-test="`catalog-v2-row-new-${row.id}`"
              >
                Новинка
              </span>
              <span v-if="row.nodeType === 'group' && row.isParent" class="cv2-tag-parent">
                Родительская линейка
              </span>
            </div>
            <small class="cv2-row-sub">{{ row.subtitle }}</small>
          </div>

          <div class="ml-auto flex items-center gap-1" @pointerdown.stop>
            <button
              type="button"
              class="cv2-btn !px-2.5 !py-1.5 !text-xs"
              :disabled="savingOrder || idx === 0"
              aria-label="Выше"
              @click.stop="moveStep(idx, -1)"
            >
              ↑
            </button>
            <button
              type="button"
              class="cv2-btn !px-2.5 !py-1.5 !text-xs"
              :disabled="savingOrder || idx === sortableRows.length - 1"
              aria-label="Ниже"
              @click.stop="moveStep(idx, 1)"
            >
              ↓
            </button>
          </div>
        </div>

        <div v-if="!sortableRows.length" class="cv2-empty-box">
          Нет линеек для сортировки
        </div>
      </template>

      <!-- Обычный режим списка -->
      <template v-else>
        <div
          v-for="row in rows"
          :key="row.key"
          class="cv2-row"
          :data-test="`catalog-v2-row-${row.key}`"
          @click="$emit('open', row)"
        >
          <button
            v-if="row.nodeType === 'group'"
            type="button"
            class="cv2-photo-btn"
            :aria-label="`${row.coverUrl ? 'Заменить' : 'Загрузить'} фото · ${row.name}`"
            :data-test="`catalog-v2-row-photo-${row.id}`"
            @click.stop="$emit('open-photo', row)"
          >
            <img v-if="row.coverUrl" :src="row.coverUrl" alt="" loading="lazy" />
            <PhotoIcon v-else class="h-6 w-6" />
            <span class="cv2-photo-veil">
              <CameraIcon class="h-4 w-4" />
              <span>{{ row.coverUrl ? 'Заменить' : 'Загрузить' }}</span>
            </span>
          </button>

          <div v-else class="cv2-ico">
            <img v-if="row.coverUrl" :src="row.coverUrl" alt="" loading="lazy" class="!object-contain p-1" />
            <FolderIcon v-else-if="row.isParent" class="h-5 w-5" />
            <Square3Stack3DIcon v-else class="h-5 w-5" />
          </div>

          <div class="cv2-row-body">
            <div class="flex flex-wrap items-center gap-1.5 min-w-0">
              <b class="cv2-row-title max-w-full">{{ row.name }}</b>
              <span
                v-if="isRowNew(row)"
                class="cv2-badge-new"
                :title="row.newUntilDate ? `Новинка до ${row.newUntilDate}` : 'Новинка'"
                :data-test="`catalog-v2-row-new-${row.id}`"
              >
                Новинка
              </span>
              <span v-if="row.nodeType === 'group' && row.isParent" class="cv2-tag-parent">
                Родительская линейка
              </span>
            </div>
            <small class="cv2-row-sub">{{ row.subtitle }}</small>
          </div>

          <div class="cv2-counter">
            <b>{{ row.totalStock }}</b> шт.
          </div>

          <button
            v-if="row.nodeType === 'group' && !row.hideWatch"
            type="button"
            class="cv2-pin"
            :class="{ 'is-pinned': row.totalControl }"
            :title="row.totalControl ? 'Снять с контроля' : 'В тотальный контроль'"
            :aria-label="row.totalControl ? `Снять с контроля ${row.name}` : `В тотальный контроль ${row.name}`"
            :data-test="`catalog-v2-row-watch-${row.id}`"
            @click.stop="$emit('toggle-watch', row)"
          >
            <EyeIcon class="h-4 w-4" />
          </button>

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
          <template v-if="onlyStockEmpty">
            Нет линеек в наличии.
            <button
              type="button"
              class="cv2-btn cv2-btn--flat ml-1 !inline-flex !px-2 !py-1 !text-[#1262ed]"
              data-test="catalog-v2-show-all-stock"
              @click="$emit('show-all-stock')"
            >
              Показать все
            </button>
          </template>
          <template v-else>
            {{ emptyText || 'Разделы не найдены' }}
          </template>
        </div>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  CameraIcon,
  ChevronRightIcon,
  EllipsisHorizontalIcon,
  EyeIcon,
  FolderIcon,
  PhotoIcon,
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
  totalControl?: boolean
  isNew?: boolean
  newUntilDate?: string | null
  hideWatch?: boolean
  hideMenu?: boolean
}

const props = defineProps<{
  rows: CatalogV2RowItem[]
  emptyText?: string
  onlyStockEmpty?: boolean
  reordering?: boolean
  savingOrder?: boolean
  dayTick?: number
}>()

const emit = defineEmits<{
  (e: 'open', row: CatalogV2RowItem): void
  (e: 'menu', row: CatalogV2RowItem): void
  (e: 'open-photo', row: CatalogV2RowItem): void
  (e: 'toggle-watch', row: CatalogV2RowItem): void
  (e: 'show-all-stock'): void
  (e: 'save-order', reordered: Array<{ id: string; order: number }>): void
  (e: 'cancel-order'): void
}>()

const listRef = ref<HTMLElement | null>(null)

const todayStr = computed(() => {
  void props.dayTick
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
})

function isRowNew(row: CatalogV2RowItem): boolean {
  if (!row.isNew) return false
  if (row.newUntilDate) return row.newUntilDate >= todayStr.value
  return true
}
const sortableRows = ref<CatalogV2RowItem[]>([])
const dragId = ref<string | null>(null)
const dropIndex = ref<number | null>(null)

const dragIndex = computed(() => (
  dragId.value ? sortableRows.value.findIndex((r) => r.id === dragId.value) : -1
))

const isMeaningfulDrop = computed(() => (
  dropIndex.value !== null &&
  dragIndex.value !== -1 &&
  dropIndex.value !== dragIndex.value &&
  dropIndex.value !== dragIndex.value + 1
))

watch(
  () => [props.reordering, props.rows] as const,
  ([active, rows]) => {
    if (active) {
      sortableRows.value = rows.filter((r) => r.nodeType === 'group')
      dragId.value = null
      dropIndex.value = null
    }
  },
  { immediate: true },
)

function moveStep(index: number, delta: -1 | 1) {
  const nextIdx = index + delta
  if (nextIdx < 0 || nextIdx >= sortableRows.value.length) return
  const copy = [...sortableRows.value]
  const [item] = copy.splice(index, 1)
  copy.splice(nextIdx, 0, item)
  sortableRows.value = copy
}

function startDrag(event: PointerEvent, id: string) {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  if ((event.target as HTMLElement)?.closest('button')) return
  if (event.pointerType === 'mouse') {
    event.preventDefault()
  }
  dragId.value = id
  dropIndex.value = sortableRows.value.findIndex((r) => r.id === id)
  ;(event.currentTarget as HTMLElement)?.setPointerCapture?.(event.pointerId)
}

function moveDrag(event: PointerEvent) {
  if (!dragId.value || !listRef.value) return
  const els = Array.from(listRef.value.querySelectorAll<HTMLElement>('[data-order-id]'))
  let nextDrop = els.length
  for (let i = 0; i < els.length; i++) {
    const rect = els[i].getBoundingClientRect()
    if (event.clientY < rect.top + rect.height / 2) {
      nextDrop = i
      break
    }
  }
  dropIndex.value = nextDrop
}

function endDrag(event: PointerEvent) {
  if (!dragId.value) return
  const fromIdx = sortableRows.value.findIndex((r) => r.id === dragId.value)
  let toIdx = dropIndex.value ?? fromIdx
  if (fromIdx !== -1 && toIdx !== fromIdx) {
    if (toIdx > fromIdx) toIdx -= 1
    const copy = [...sortableRows.value]
    const [item] = copy.splice(fromIdx, 1)
    copy.splice(Math.max(0, Math.min(copy.length, toIdx)), 0, item)
    sortableRows.value = copy
  }
  dragId.value = null
  dropIndex.value = null
  ;(event.currentTarget as HTMLElement)?.releasePointerCapture?.(event.pointerId)
}

function cancelDrag() {
  dragId.value = null
  dropIndex.value = null
}

function saveOrder() {
  emit(
    'save-order',
    sortableRows.value.map((row, idx) => ({ id: row.id, order: idx })),
  )
}
</script>

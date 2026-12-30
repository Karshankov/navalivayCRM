<template>
  <div
    ref="listRef"
    :class="[
      depth === 0 ? 'cv2-reorder-root' : 'cv2-reorder-children',
      { 'is-compact': compact },
    ]"
    :data-reorder-scope="scopeKey"
    :data-test="`catalog-v2-reorder-scope-${scopeKey}`"
  >
    <div
      v-for="(node, idx) in visibleNodes"
      :key="node.id"
      :data-reorder-id="node.id"
      :class="[
        depth === 0 ? 'cv2-reorder-group' : 'cv2-reorder-child',
        {
          'is-compact': compact,
          'is-parent-node': childrenOf(node.id).length > 0,
          'is-dragging': dragId === node.id,
          'is-drop-before': isMeaningfulDrop && dropIndex === idx && dragId !== node.id,
          'is-drop-after': isMeaningfulDrop && dropIndex === visibleNodes.length && idx === visibleNodes.length - 1 && dragId !== node.id,
        },
      ]"
      :data-test="`catalog-v2-reorder-item-${node.id}`"
    >
      <!-- Строка самой линейки (заголовок родительской или строка обычной/дочерней) -->
      <div
        class="cv2-reorder-item-head"
        :class="{
          'is-compact': compact,
          'is-draggable': canDragSiblings,
          'is-parent-head': childrenOf(node.id).length > 0,
        }"
        @pointerdown="startDrag($event, node.id)"
        @pointermove="moveDrag"
        @pointerup="endDrag"
        @pointercancel="cancelDrag"
      >
        <span
          v-if="canDragSiblings"
          class="cv2-drag-handle"
          :class="compact ? '!w-5 !h-6' : ''"
          title="Перетащить для изменения порядка"
          aria-hidden="true"
        >
          <svg viewBox="0 0 20 20" fill="currentColor" :class="compact ? 'h-3.5 w-3.5' : 'h-4 w-4'">
            <circle cx="7" cy="5" r="1.4" />
            <circle cx="13" cy="5" r="1.4" />
            <circle cx="7" cy="10" r="1.4" />
            <circle cx="13" cy="10" r="1.4" />
            <circle cx="7" cy="15" r="1.4" />
            <circle cx="13" cy="15" r="1.4" />
          </svg>
        </span>
        <span v-else :class="compact ? 'w-3 shrink-0' : 'w-5 shrink-0'" aria-hidden="true" />

        <div
          class="cv2-photo-btn pointer-events-none"
          :class="compact || depth > 0 ? 'is-little' : 'is-medium'"
        >
          <img v-if="node.coverUrl" :src="node.coverUrl" alt="" loading="lazy" />
          <PhotoIcon v-else :class="compact || depth > 0 ? 'h-3.5 w-3.5' : 'h-5 w-5'" />
        </div>

        <div class="cv2-row-body">
          <div class="flex flex-wrap items-center gap-1 min-w-0">
            <b
              class="cv2-row-title max-w-full"
              :class="compact ? (depth === 0 ? '!text-[12.5px] !whitespace-normal !leading-tight' : '!text-[12px] !font-medium !whitespace-normal !leading-tight') : (depth > 0 ? '!text-[13.5px]' : '')"
            >
              {{ node.name }}
            </b>
            <span
              v-if="isNodeNew(node)"
              class="cv2-badge-new"
              :title="node.newUntilDate ? `Новинка до ${node.newUntilDate}` : 'Новинка'"
            >
              Новинка
            </span>
            <span
              v-if="!compact && childrenOf(node.id).length > 0"
              class="cv2-tag-parent"
            >
              Родительская линейка
            </span>
            <span
              v-if="dragId === node.id && childrenOf(node.id).length > 0"
              class="cv2-reorder-collapsed-pill"
              :data-test="`catalog-v2-reorder-collapsed-${node.id}`"
            >
              {{ compact ? `Свёрнуто · ${childrenOf(node.id).length}` : `Свёрнуто на время переноса · ${childrenOf(node.id).length}` }}
            </span>
          </div>
          <small
            v-if="compact"
            class="block text-[10.5px] text-[#6a7c97] leading-tight mt-0.5"
          >
            <template v-if="childrenOf(node.id).length > 0">
              Родительская · {{ childrenOf(node.id).length }}
            </template>
            <template v-else>
              {{ node.totalStock }} шт.
            </template>
          </small>
          <small v-else class="cv2-row-sub !text-xs">
            <template v-if="childrenOf(node.id).length > 0">
              Дочерних линеек · {{ childrenOf(node.id).length }} · {{ node.totalStock }} шт.
            </template>
            <template v-else>
              Товаров · {{ node.totalPositionCount }} · {{ node.totalStock }} шт.
            </template>
          </small>
        </div>

        <div
          v-if="canDragSiblings"
          class="ml-auto flex items-center gap-0.5 shrink-0"
          @pointerdown.stop
        >
          <button
            type="button"
            class="cv2-btn !text-xs"
            :class="compact ? 'cv2-btn--flat !px-1 !py-0.5' : '!px-2 !py-1'"
            :disabled="idx === 0"
            :aria-label="`Переместить ${node.name} выше`"
            :data-test="`catalog-v2-reorder-up-${node.id}`"
            @click.stop="moveStep(idx, -1)"
          >
            ↑
          </button>
          <button
            type="button"
            class="cv2-btn !text-xs"
            :class="compact ? 'cv2-btn--flat !px-1 !py-0.5' : '!px-2 !py-1'"
            :disabled="idx === visibleNodes.length - 1"
            :aria-label="`Переместить ${node.name} ниже`"
            :data-test="`catalog-v2-reorder-down-${node.id}`"
            @click.stop="moveStep(idx, 1)"
          >
            ↓
          </button>
        </div>
      </div>

      <!-- Автоматически раскрытые дочерние линейки (временно схлопываются, пока тащат этого родителя) -->
      <CatalogV2ReorderBranch
        v-if="childrenOf(node.id).length > 0 && dragId !== node.id"
        :groups="groups"
        :category-id="categoryId"
        :parent-id="node.id"
        :depth="depth + 1"
        :only-stock="onlyStock"
        :compact="compact"
        :order-overrides="orderOverrides"
        :day-tick="dayTick"
        @reorder-siblings="(pId, ids) => $emit('reorder-siblings', pId, ids)"
      />
    </div>

    <div v-if="depth === 0 && !visibleNodes.length" class="cv2-empty-box !py-6 !text-xs">
      <template v-if="onlyStock">
        Нет линеек в наличии для сортировки.
      </template>
      <template v-else>
        Нет линеек для сортировки
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { PhotoIcon } from '@heroicons/vue/24/outline'
import type { CatalogV2Group } from './types'

defineOptions({ name: 'CatalogV2ReorderBranch' })

const props = defineProps<{
  groups: CatalogV2Group[]
  categoryId: string
  parentId: string | null
  depth: number
  onlyStock: boolean
  compact?: boolean
  orderOverrides: Record<string, number>
  dayTick?: number
}>()

const emit = defineEmits<{
  (e: 'reorder-siblings', parentId: string | null, orderedIds: string[]): void
}>()

const scopeKey = computed(() => props.parentId || 'root')

function effectiveOrder(group: CatalogV2Group): number {
  const override = props.orderOverrides[group.id]
  return override !== undefined ? override : group.order
}

function getVisibleChildren(parentId: string | null): CatalogV2Group[] {
  return props.groups
    .filter((g) => {
      if (g.categoryId !== props.categoryId) return false
      if ((g.parentId || null) !== parentId) return false
      if (props.onlyStock && g.totalStock <= 0) return false
      return true
    })
    .sort((a, b) => (effectiveOrder(a) - effectiveOrder(b)) || a.name.localeCompare(b.name, 'ru'))
}

const visibleNodes = computed(() => getVisibleChildren(props.parentId))
const canDragSiblings = computed(() => visibleNodes.value.length >= 2)

function childrenOf(groupId: string): CatalogV2Group[] {
  return getVisibleChildren(groupId)
}

const todayStr = computed(() => {
  void props.dayTick
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
})

function isNodeNew(node: CatalogV2Group): boolean {
  if (!node.isNew) return false
  if (node.newUntilDate) return node.newUntilDate >= todayStr.value
  return true
}

// Drag-and-drop строго в рамках текущего списка соседей (scopeKey)
const listRef = ref<HTMLElement | null>(null)
const dragId = ref<string | null>(null)
const dropIndex = ref<number | null>(null)
let autoScrollRaf: number | null = null
let lastClientY = 0

const dragIndex = computed(() => (
  dragId.value ? visibleNodes.value.findIndex((n) => n.id === dragId.value) : -1
))

const isMeaningfulDrop = computed(() => (
  dropIndex.value !== null &&
  dragIndex.value !== -1 &&
  dropIndex.value !== dragIndex.value &&
  dropIndex.value !== dragIndex.value + 1
))

function stopAutoScroll() {
  if (autoScrollRaf !== null) {
    cancelAnimationFrame(autoScrollRaf)
    autoScrollRaf = null
  }
}

function updateDropFromClientY(clientY: number) {
  if (!dragId.value || !listRef.value) return
  const fromIdx = dragIndex.value
  if (fromIdx === -1) return

  const els = Array.from(listRef.value.children).filter(
    (el): el is HTMLElement => el instanceof HTMLElement && el.dataset.reorderId != null,
  )
  let nextDrop = els.length
  for (let i = 0; i < els.length; i++) {
    const rect = els[i].getBoundingClientRect()
    let threshold: number
    if (i < fromIdx) {
      // Двигаемся вверх: достаточно зайти в нижнюю зону раскрытого родителя
      threshold = rect.bottom - Math.min(rect.height / 2, 56)
    } else if (i > fromIdx) {
      // Двигаемся вниз: достаточно пройти шапку раскрытого родителя
      threshold = rect.top + Math.min(rect.height / 2, 56)
    } else {
      threshold = rect.top + rect.height / 2
    }
    if (clientY < threshold) {
      nextDrop = i
      break
    }
  }
  dropIndex.value = nextDrop
}

function getScrollContainer(): HTMLElement | null {
  const nav = listRef.value?.closest('.cv2-nav') as HTMLElement | null
  if (nav && nav.scrollHeight > nav.clientHeight + 4) return nav
  return null
}

function tickAutoScroll() {
  if (!dragId.value || typeof window === 'undefined') {
    autoScrollRaf = null
    return
  }
  const container = getScrollContainer()
  if (container) {
    const rect = container.getBoundingClientRect()
    const edge = 64
    let delta = 0
    if (lastClientY < rect.top + edge) {
      delta = -Math.ceil(((rect.top + edge - lastClientY) / edge) * 12)
    } else if (lastClientY > rect.bottom - edge) {
      delta = Math.ceil(((lastClientY - (rect.bottom - edge)) / edge) * 12)
    }
    if (delta !== 0) {
      container.scrollTop += delta
      updateDropFromClientY(lastClientY)
      autoScrollRaf = requestAnimationFrame(tickAutoScroll)
      return
    }
  }

  const edge = 76
  let delta = 0
  if (lastClientY < edge) {
    delta = -Math.ceil(((edge - lastClientY) / edge) * 14)
  } else if (lastClientY > window.innerHeight - edge) {
    delta = Math.ceil(((lastClientY - (window.innerHeight - edge)) / edge) * 14)
  }
  if (delta !== 0) {
    window.scrollBy(0, delta)
    updateDropFromClientY(lastClientY)
    autoScrollRaf = requestAnimationFrame(tickAutoScroll)
  } else {
    autoScrollRaf = null
  }
}

function shouldAutoScroll(clientY: number): boolean {
  const container = getScrollContainer()
  if (container) {
    const rect = container.getBoundingClientRect()
    if (clientY < rect.top + 64 || clientY > rect.bottom - 64) return true
  }
  return typeof window !== 'undefined' && (clientY < 76 || clientY > window.innerHeight - 76)
}

function startDrag(event: PointerEvent, id: string) {
  event.stopPropagation()
  if (!canDragSiblings.value) return
  if (event.pointerType === 'mouse' && event.button !== 0) return
  if ((event.target as HTMLElement)?.closest('button')) return
  if (event.pointerType === 'mouse') {
    event.preventDefault()
  }
  dragId.value = id
  lastClientY = event.clientY
  dropIndex.value = visibleNodes.value.findIndex((n) => n.id === id)
  ;(event.currentTarget as HTMLElement)?.setPointerCapture?.(event.pointerId)
}

function moveDrag(event: PointerEvent) {
  if (!dragId.value) return
  event.stopPropagation()
  lastClientY = event.clientY
  updateDropFromClientY(event.clientY)
  if (autoScrollRaf === null && shouldAutoScroll(lastClientY)) {
    autoScrollRaf = requestAnimationFrame(tickAutoScroll)
  }
}

function endDrag(event: PointerEvent) {
  if (!dragId.value) return
  event.stopPropagation()
  stopAutoScroll()

  const fromIdx = visibleNodes.value.findIndex((n) => n.id === dragId.value)
  let toIdx = dropIndex.value ?? fromIdx
  if (fromIdx !== -1 && toIdx !== fromIdx) {
    if (toIdx > fromIdx) toIdx -= 1
    if (toIdx !== fromIdx) {
      const ids = visibleNodes.value.map((n) => n.id)
      const [moved] = ids.splice(fromIdx, 1)
      ids.splice(Math.max(0, Math.min(ids.length, toIdx)), 0, moved)
      emit('reorder-siblings', props.parentId, ids)
    }
  }

  dragId.value = null
  dropIndex.value = null
  ;(event.currentTarget as HTMLElement)?.releasePointerCapture?.(event.pointerId)
}

function cancelDrag(event?: PointerEvent) {
  if (!dragId.value) return
  event?.stopPropagation()
  stopAutoScroll()
  dragId.value = null
  dropIndex.value = null
}

function moveStep(index: number, delta: -1 | 1) {
  const nextIdx = index + delta
  if (nextIdx < 0 || nextIdx >= visibleNodes.value.length) return
  const ids = visibleNodes.value.map((n) => n.id)
  const [moved] = ids.splice(index, 1)
  ids.splice(nextIdx, 0, moved)
  emit('reorder-siblings', props.parentId, ids)
}

onBeforeUnmount(() => {
  stopAutoScroll()
})
</script>

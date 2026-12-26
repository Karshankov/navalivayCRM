<template>
  <nav class="cv2-nav" aria-label="Дерево каталога">
    <div class="cv2-nav-head">
      <b class="text-[14px] text-[#12254b]">Категории</b>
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

    <div class="space-y-0.5">
      <button
        v-for="row in visibleNodes"
        :key="`${row.nodeType}:${row.id}`"
        type="button"
        class="cv2-nav-item"
        :class="[
          row.depth === 0 ? 'is-category' : '',
          isCurrent(row) ? 'is-current' : isBranch(row) ? 'is-branch' : '',
        ]"
        :style="row.depth > 0 ? { paddingLeft: `${12 + row.depth * 14}px`, fontSize: row.depth >= 2 ? '12px' : '13px', fontWeight: row.depth >= 2 ? 500 : 550 } : undefined"
        :data-test="`catalog-v2-tree-${row.nodeType}-${row.id}`"
        @click="selectNode(row)"
      >
        <span v-if="row.depth === 0" class="cv2-mini" aria-hidden="true">
          <img v-if="categoryCovers[row.id]" :src="categoryCovers[row.id]" alt="" />
          <FolderIcon v-else class="h-4 w-4" />
        </span>
        <component
          v-else
          :is="row.hasChildren ? (isExpanded(row) ? ChevronDownIcon : ChevronRightIcon) : MinusIcon"
          class="h-3.5 w-3.5 shrink-0 opacity-75"
          aria-hidden="true"
        />
        <span class="cv2-nav-item-label">{{ row.name }}</span>
        <component
          v-if="row.depth === 0"
          :is="isExpanded(row) ? ChevronDownIcon : ChevronRightIcon"
          class="cv2-nav-arrow"
          aria-hidden="true"
        />
      </button>
    </div>

    <div class="cv2-nav-footer">
      <button
        type="button"
        class="cv2-nav-item"
        :class="target.type === 'overview' ? 'is-current' : ''"
        data-test="catalog-v2-tree-overview"
        @click="$emit('select-overview')"
      >
        <CubeIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
        <span class="cv2-nav-item-label">Все товары</span>
        <span
          v-if="incompleteCount > 0"
          class="ml-auto rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white"
          :title="`Нужно дозаполнить: ${incompleteCount}`"
        >
          {{ incompleteCount }}
        </span>
      </button>
    </div>
  </nav>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  ChevronDownIcon,
  ChevronRightIcon,
  CubeIcon,
  EllipsisHorizontalIcon,
  FolderIcon,
  MinusIcon,
} from '@heroicons/vue/24/outline'
import type { CatalogV2Category, CatalogV2Group, CatalogV2Target } from './types'

interface TreeRow {
  nodeType: 'category' | 'group'
  id: string
  name: string
  depth: number
  hasChildren: boolean
}

const props = defineProps<{
  categories: CatalogV2Category[]
  groups: CatalogV2Group[]
  target: CatalogV2Target
  activeCategoryIds: Set<string>
  activeGroupIds: Set<string>
  categoryCovers: Record<string, string>
  incompleteCount: number
}>()

const emit = defineEmits<{
  (e: 'select-category', id: string): void
  (e: 'select-group', id: string): void
  (e: 'select-overview'): void
  (e: 'open-category-options'): void
}>()

const groupsByParent = computed(() => {
  const map = new Map<string, CatalogV2Group[]>()
  for (const g of props.groups) {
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
      })
      if (hasChildren && props.activeGroupIds.has(g.id)) {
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
    })
    if (children.length > 0 && props.activeCategoryIds.has(cat.id)) {
      walkGroups(`cat:${cat.id}`, 1)
    }
  }

  return result
})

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
  return row.nodeType === 'category'
    ? props.activeCategoryIds.has(row.id)
    : props.activeGroupIds.has(row.id)
}

function isBranch(row: TreeRow): boolean {
  if (isCurrent(row)) return false
  return row.nodeType === 'category'
    ? props.activeCategoryIds.has(row.id)
    : props.activeGroupIds.has(row.id)
}

function selectNode(row: TreeRow) {
  if (row.nodeType === 'category') {
    emit('select-category', row.id)
  } else {
    emit('select-group', row.id)
  }
}
</script>

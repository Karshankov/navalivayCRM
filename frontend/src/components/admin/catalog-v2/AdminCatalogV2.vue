<template>
  <div class="cv2-root" data-test="catalog-v2-root">
    <!-- Шапка -->
    <header class="cv2-header">
      <h1 class="cv2-title">Каталог 2.0</h1>

      <div class="cv2-search">
        <MagnifyingGlassIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
        <input
          v-model="searchQuery"
          type="search"
          placeholder="Найти категорию, линейку или товар"
          aria-label="Поиск по каталогу"
          data-test="catalog-v2-search"
        />
        <button
          v-if="searchQuery"
          type="button"
          class="cv2-btn cv2-btn--flat !p-1"
          aria-label="Очистить поиск"
          @click="searchQuery = ''"
        >
          <XMarkIcon class="h-4 w-4" />
        </button>
      </div>

      <div class="cv2-header-actions">
        <button type="button" class="cv2-btn" data-test="catalog-v2-tools-btn" @click="toolsModalOpen = true">
          Инструменты
        </button>
        <button
          type="button"
          class="cv2-btn cv2-btn--primary"
          data-test="catalog-v2-create-btn"
          @click="onCreateClick"
        >
          <PlusIcon class="h-4 w-4" />
          <span>{{ target.type === 'overview' ? 'Добавить категорию' : 'Добавить линейку' }}</span>
        </button>
      </div>
    </header>

    <!-- Хлебные крошки -->
    <nav
      v-if="target.type !== 'overview' && !isSearching && breadcrumbs.length"
      class="cv2-crumb"
      aria-label="Путь в каталоге"
      data-test="catalog-v2-breadcrumbs"
    >
      <template v-for="(crumb, idx) in breadcrumbs" :key="`${crumb.key}-${idx}`">
        <ChevronRightIcon v-if="idx > 0" class="cv2-crumb-sep" aria-hidden="true" />
        <button
          type="button"
          class="cv2-crumb-btn"
          :class="{ 'is-last': idx === breadcrumbs.length - 1 }"
          @click="navigateToTarget(crumb.target)"
        >
          {{ crumb.label }}
        </button>
      </template>
    </nav>

    <!-- Загрузка дерева -->
    <div v-if="loadingTree && !tree" class="cv2-section">
      <div class="cv2-empty-box">Загружаем каталог…</div>
    </div>

    <!-- Основной 2-колоночный каркас -->
    <div v-else class="cv2-layout">
      <CatalogV2TreeNav
        :categories="categories"
        :groups="groups"
        :target="target"
        :active-category-ids="activePath.categoryIds"
        :active-group-ids="activePath.groupIds"
        :category-covers="categoryCovers"
        :incomplete-count="incompleteGroups.length"
        @select-category="goToCategory"
        @select-group="goToGroup"
        @select-overview="goToOverview(0)"
        @open-category-options="categoryOptionsOpen = true"
      />

      <div class="min-w-0">
        <!-- 1. Глобальный поиск -->
        <template v-if="isSearching">
          <div class="cv2-main-head">
            <h2>Поиск по каталогу</h2>
          </div>

          <CatalogV2NodeRows
            v-if="searchNodeRows.length"
            :rows="searchNodeRows"
            @open="openRowItem"
            @menu="openRowMenu"
          />

          <CatalogV2ProductsTable
            :items="itemsState.items"
            :checked-keys="checkedKeys"
            :show-lineup="true"
            :loading="itemsLoading"
            :has-more="itemsState.pagination.hasMore"
            :total="itemsState.pagination.total"
            @toggle-row="toggleRow"
            @toggle-all="toggleAll"
            @clear-selection="clearSelection"
            @edit-item="openProductModal"
            @bulk="openBulkModal"
            @load-more="loadMoreItems"
          />
        </template>

        <!-- 2. Обзор («Все товары» / «Нужно дозаполнить») -->
        <template v-else-if="target.type === 'overview'">
          <div class="cv2-tabs !mt-0">
            <button
              type="button"
              class="cv2-tab"
              :class="{ 'is-active': overviewTab === 0 }"
              data-test="catalog-v2-overview-tab-all"
              @click="goToOverview(0)"
            >
              Все товары
            </button>
            <button
              type="button"
              class="cv2-tab"
              :class="{ 'is-active': overviewTab === 1 }"
              data-test="catalog-v2-overview-tab-incomplete"
              @click="goToOverview(1)"
            >
              Нужно дозаполнить ({{ incompleteGroups.length }})
            </button>
          </div>

          <CatalogV2ProductsTable
            v-if="overviewTab === 0"
            :items="itemsState.items"
            :checked-keys="checkedKeys"
            :show-lineup="true"
            :loading="itemsLoading"
            :has-more="itemsState.pagination.hasMore"
            :total="itemsState.pagination.total"
            @toggle-row="toggleRow"
            @toggle-all="toggleAll"
            @clear-selection="clearSelection"
            @edit-item="openProductModal"
            @bulk="openBulkModal"
            @load-more="loadMoreItems"
          />

          <CatalogV2NodeRows
            v-else
            :rows="incompleteRows"
            empty-text="Все линейки заполнены"
            @open="openRowItem"
            @menu="openRowMenu"
          />
        </template>

        <!-- 3. Выбранная категория / родительская линейка / конечная линейка -->
        <template v-else>
          <div class="cv2-main-head">
            <h2>{{ currentTitle }}</h2>
            <div class="ml-auto flex items-center gap-2">
              <button
                v-if="target.type !== 'ungrouped'"
                type="button"
                class="cv2-btn"
                data-test="catalog-v2-node-settings-btn"
                @click="openCurrentSettings"
              >
                <AdjustmentsHorizontalIcon class="h-4 w-4" />
                <span>Настройки</span>
              </button>
              <button
                v-if="target.type !== 'ungrouped'"
                type="button"
                class="cv2-btn !px-3"
                aria-label="Меню раздела"
                @click="openCurrentMenu"
              >
                <EllipsisHorizontalIcon class="h-4 w-4" />
              </button>
            </div>
          </div>

          <!-- Синяя плашка статистики -->
          <div class="cv2-stats" data-test="catalog-v2-stats">
            <span class="cv2-stats-item">
              Всего, шт.
              <b>{{ currentStats.totalStock }}</b>
            </span>
            <span class="cv2-stats-item">
              Розница
              <b>{{ currentStats.retailStock }}</b>
            </span>
            <span class="cv2-stats-item">
              Склад
              <b>{{ currentStats.warehouseStock }}</b>
            </span>
            <span class="cv2-stats-item ml-auto">
              В наличии
              <b>{{ currentStats.inStockCount }} из {{ currentStats.totalPositions }}</b>
            </span>
          </div>

          <!-- Категория или родительская линейка с детьми -->
          <template v-if="hasChildRows">
            <div class="cv2-tabs">
              <button
                type="button"
                class="cv2-tab"
                :class="{ 'is-active': nodeTab === 0 }"
                data-test="catalog-v2-node-tab-lines"
                @click="switchNodeTab(0)"
              >
                Линейки
              </button>
              <button
                type="button"
                class="cv2-tab"
                :class="{ 'is-active': nodeTab === 1 }"
                data-test="catalog-v2-node-tab-products"
                @click="switchNodeTab(1)"
              >
                Все товары
              </button>
            </div>

            <CatalogV2NodeRows
              v-if="nodeTab === 0"
              :rows="childNodeRows"
              empty-text="В этом разделе пока нет линеек"
              @open="openRowItem"
              @menu="openRowMenu"
            />

            <CatalogV2ProductsTable
              v-else
              :items="itemsState.items"
              :checked-keys="checkedKeys"
              :show-lineup="true"
              :loading="itemsLoading"
              :has-more="itemsState.pagination.hasMore"
              :total="itemsState.pagination.total"
              @toggle-row="toggleRow"
              @toggle-all="toggleAll"
              @clear-selection="clearSelection"
              @edit-item="openProductModal"
              @bulk="openBulkModal"
              @load-more="loadMoreItems"
            />
          </template>

          <!-- Конечная линейка или «Без линейки» -->
          <CatalogV2ProductsTable
            v-else
            :items="itemsState.items"
            :checked-keys="checkedKeys"
            :show-lineup="false"
            :loading="itemsLoading"
            :has-more="itemsState.pagination.hasMore"
            :total="itemsState.pagination.total"
            @toggle-row="toggleRow"
            @toggle-all="toggleAll"
            @clear-selection="clearSelection"
            @edit-item="openProductModal"
            @bulk="openBulkModal"
            @load-more="loadMoreItems"
          />
        </template>
      </div>
    </div>

    <!-- Модалка: Инструменты каталога -->
    <AdminModal
      :isOpen="toolsModalOpen"
      title="Инструменты каталога"
      size="sm"
      :showActions="false"
      @close="toolsModalOpen = false"
      @cancel="toolsModalOpen = false"
    >
      <div class="space-y-2">
        <button type="button" class="cv2-btn w-full !justify-start" @click="openWholesaleLinks">
          Оптовые ссылки
        </button>
        <button type="button" class="cv2-btn w-full !justify-start" @click="openLotsModal">
          Конструктор лотов
        </button>
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="toolsModalOpen = false; goToOverview(0)"
        >
          Массовые операции
        </button>
      </div>
    </AdminModal>

    <!-- Модалка: Действия с категориями -->
    <AdminModal
      :isOpen="categoryOptionsOpen"
      title="Категории"
      size="sm"
      :showActions="false"
      @close="categoryOptionsOpen = false"
      @cancel="categoryOptionsOpen = false"
    >
      <div class="space-y-2">
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="categoryOptionsOpen = false; openNodeCreator('category')"
        >
          Добавить категорию
        </button>
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="categoryOptionsOpen = false; openOrderForParent('root')"
        >
          Порядок категорий
        </button>
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="categoryOptionsOpen = false; goToOverview(1)"
        >
          Нужно дозаполнить ({{ incompleteGroups.length }})
        </button>
      </div>
    </AdminModal>

    <!-- Модалка: Что создать в категории -->
    <AdminModal
      :isOpen="createKindOpen"
      :title="`Добавить в категорию «${currentCategory?.name || ''}»`"
      size="sm"
      :showActions="false"
      @close="createKindOpen = false"
      @cancel="createKindOpen = false"
    >
      <div class="space-y-2">
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="createKindOpen = false; openNodeCreator('line')"
        >
          Линейка с товарами
        </button>
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="createKindOpen = false; openNodeCreator('parent')"
        >
          Родительская линейка
        </button>
      </div>
    </AdminModal>

    <!-- Модалка: Меню раздела (···) -->
    <AdminModal
      :isOpen="nodeMenuOpen"
      :title="nodeMenuTarget?.name || 'Раздел'"
      size="sm"
      :showActions="false"
      @close="nodeMenuOpen = false"
      @cancel="nodeMenuOpen = false"
    >
      <div v-if="nodeMenuTarget" class="space-y-2">
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="nodeMenuOpen = false; openNodeEditorByTarget(nodeMenuTarget)"
        >
          Редактировать
        </button>
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="nodeMenuOpen = false; openOrderForNode(nodeMenuTarget)"
        >
          Изменить порядок
        </button>
        <button
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="copyNodePath(nodeMenuTarget)"
        >
          Скопировать путь
        </button>
        <button
          v-if="nodeMenuTarget.nodeType === 'category'"
          type="button"
          class="cv2-btn w-full !justify-start"
          @click="nodeMenuOpen = false; openCrossSell(nodeMenuTarget.id)"
        >
          Вдруг пригодится
        </button>
        <button
          v-if="canDeleteNode(nodeMenuTarget)"
          type="button"
          class="cv2-btn cv2-btn--danger w-full !justify-start"
          @click="deleteEmptyNode(nodeMenuTarget)"
        >
          Удалить
        </button>
        <p v-else class="pt-1 text-xs text-[#71819d]">
          Удаление доступно только для пустого раздела.
        </p>
      </div>
    </AdminModal>

    <!-- Редактор категории / линейки -->
    <CatalogV2NodeEditorModal
      :is-open="editorState.open"
      :node-type="editorState.nodeType"
      :editing-category="editorState.category"
      :editing-group="editorState.group"
      :initial-category-id="editorState.initialCategoryId"
      :initial-parent-id="editorState.initialParentId"
      :categories="categories"
      :groups="groups"
      :wholesale-tiers="wholesaleTiers"
      :significance-marks="significanceMarks"
      :path-label="editorPathLabel"
      @close="editorState.open = false"
      @saved="handleNodeSaved"
    />

    <!-- Быстрый редактор товара -->
    <CatalogV2ProductModal
      :is-open="productModalOpen"
      :item="editingItem"
      :categories="categories"
      :groups="groups"
      :path-label="editingItemPath"
      @close="productModalOpen = false"
      @saved="handleDataMutated('Товар сохранён')"
    />

    <!-- Массовые операции -->
    <CatalogV2BulkModal
      :is-open="bulkModalOpen"
      :mode="bulkMode"
      :items="selectedItems"
      :categories="categories"
      :groups="groups"
      @close="bulkModalOpen = false"
      @done="handleBulkDone"
    />

    <!-- Порядок на витрине -->
    <CatalogV2OrderModal
      :is-open="orderState.open"
      :subtitle="orderState.subtitle"
      :items="orderState.items"
      :saving="orderState.saving"
      @close="orderState.open = false"
      @save="handleOrderSave"
    />

    <!-- Вдруг пригодится -->
    <CatalogV2CrossSellModal
      :is-open="crossSellCategory !== null"
      :category="crossSellCategory"
      @close="crossSellCategory = null"
      @saved="handleDataMutated('Подборка «Вдруг пригодится» обновлена')"
    />

    <!-- Оптовые ссылки -->
    <AdminModal
      :isOpen="wholesaleModalOpen"
      title="Оптовые ссылки"
      description="Актуальные прайс-ссылки для оптовых клиентов."
      size="lg"
      :showActions="false"
      @close="wholesaleModalOpen = false"
      @cancel="wholesaleModalOpen = false"
    >
      <AdminWholesaleLinksPanel
        :links="adminStore.wholesaleLinks"
        :is-loading="wholesaleLoading"
      />
    </AdminModal>

    <!-- Конструктор лотов -->
    <AdminLotsModal
      :is-open="lotsModalOpen"
      @close="lotsModalOpen = false"
    />

    <div v-if="toastText" class="cv2-toast" role="status">
      {{ toastText }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  AdjustmentsHorizontalIcon,
  ChevronRightIcon,
  EllipsisHorizontalIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  XMarkIcon,
} from '@heroicons/vue/24/outline'
import AdminModal from '@/components/AdminModal.vue'
import AdminWholesaleLinksPanel from '@/components/admin/AdminWholesaleLinksPanel.vue'
import AdminLotsModal from '@/components/admin/lots/AdminLotsModal.vue'
import { useAdminStore } from '@/stores/admin'
import { $fetch } from '@/utils/http'
import './catalog-v2.css'
import CatalogV2TreeNav from './CatalogV2TreeNav.vue'
import CatalogV2NodeRows, { type CatalogV2RowItem } from './CatalogV2NodeRows.vue'
import CatalogV2ProductsTable from './CatalogV2ProductsTable.vue'
import CatalogV2NodeEditorModal from './CatalogV2NodeEditorModal.vue'
import CatalogV2ProductModal from './CatalogV2ProductModal.vue'
import CatalogV2BulkModal from './CatalogV2BulkModal.vue'
import CatalogV2OrderModal, { type OrderableNode } from './CatalogV2OrderModal.vue'
import CatalogV2CrossSellModal from './CatalogV2CrossSellModal.vue'
import type {
  CatalogV2BulkMode,
  CatalogV2Category,
  CatalogV2Group,
  CatalogV2Item,
  CatalogV2ItemsResponse,
  CatalogV2Target,
  CatalogV2TreeResponse,
} from './types'

const adminStore = useAdminStore()

const tree = ref<CatalogV2TreeResponse | null>(null)
const loadingTree = ref(false)
const target = ref<CatalogV2Target>({ type: 'overview' })
const overviewTab = ref<0 | 1>(0)
const nodeTab = ref<0 | 1>(0)
const searchQuery = ref('')
const debouncedSearch = ref('')
const checkedKeys = ref<Set<string>>(new Set())

const itemsLoading = ref(false)
const itemsState = reactive<CatalogV2ItemsResponse>({
  items: [],
  stats: { totalStock: 0, retailStock: 0, warehouseStock: 0, inStockCount: 0, totalPositions: 0 },
  matchedNodes: [],
  pagination: { page: 1, limit: 100, total: 0, totalPages: 1, hasMore: false },
})

const categoryCovers = reactive<Record<string, string>>({})
const groupCovers = reactive<Record<string, string>>({})
const loadingCovers = new Set<string>()

const toolsModalOpen = ref(false)
const categoryOptionsOpen = ref(false)
const createKindOpen = ref(false)
const nodeMenuOpen = ref(false)
const nodeMenuTarget = ref<{ nodeType: 'category' | 'group'; id: string; name: string } | null>(null)

const productModalOpen = ref(false)
const editingItem = ref<CatalogV2Item | null>(null)

const bulkModalOpen = ref(false)
const bulkMode = ref<CatalogV2BulkMode>('transfer')

const crossSellCategory = ref<CatalogV2Category | null>(null)
const wholesaleModalOpen = ref(false)
const wholesaleLoading = ref(false)
const lotsModalOpen = ref(false)

const editorState = reactive<{
  open: boolean
  nodeType: 'category' | 'parent' | 'line'
  category: CatalogV2Category | null
  group: CatalogV2Group | null
  initialCategoryId: string | null
  initialParentId: string | null
}>({
  open: false,
  nodeType: 'line',
  category: null,
  group: null,
  initialCategoryId: null,
  initialParentId: null,
})

const orderState = reactive<{
  open: boolean
  mode: 'categories' | 'groups'
  subtitle: string
  items: OrderableNode[]
  saving: boolean
}>({
  open: false,
  mode: 'categories',
  subtitle: '',
  items: [],
  saving: false,
})

const toastText = ref('')
let toastTimer: ReturnType<typeof setTimeout> | null = null
let searchTimer: ReturnType<typeof setTimeout> | null = null
let initialized = false

const categories = computed(() => tree.value?.categories || [])
const groups = computed(() => tree.value?.groups || [])
const incompleteGroups = computed(() => tree.value?.incompleteGroups || [])
const wholesaleTiers = computed(() => tree.value?.wholesaleTiers || [])
const significanceMarks = computed(() => tree.value?.significanceMarks || [])
const isSearching = computed(() => debouncedSearch.value.length > 0)

const categoryMap = computed(() => new Map(categories.value.map((c) => [c.id, c])))
const groupMap = computed(() => new Map(groups.value.map((g) => [g.id, g])))

const activePath = computed(() => {
  const categoryIds = new Set<string>()
  const groupIds = new Set<string>()
  if (target.value.type === 'category') {
    categoryIds.add(target.value.id)
  } else if (target.value.type === 'ungrouped') {
    categoryIds.add(target.value.categoryId)
  } else if (target.value.type === 'group') {
    let cur: CatalogV2Group | undefined = groupMap.value.get(target.value.id)
    while (cur) {
      groupIds.add(cur.id)
      categoryIds.add(cur.categoryId)
      cur = cur.parentId ? groupMap.value.get(cur.parentId) : undefined
    }
  }
  return { categoryIds, groupIds }
})

const currentCategory = computed(() => {
  if (target.value.type === 'category') return categoryMap.value.get(target.value.id) || null
  if (target.value.type === 'ungrouped') return categoryMap.value.get(target.value.categoryId) || null
  if (target.value.type === 'group') {
    const grp = groupMap.value.get(target.value.id)
    return grp ? categoryMap.value.get(grp.categoryId) || null : null
  }
  return null
})

const currentGroup = computed(() => (
  target.value.type === 'group' ? groupMap.value.get(target.value.id) || null : null
))

const breadcrumbs = computed(() => {
  const list: Array<{ key: string; label: string; target: CatalogV2Target }> = [
    { key: 'root', label: 'Каталог', target: { type: 'overview' } },
  ]
  if (target.value.type === 'category') {
    const cat = categoryMap.value.get(target.value.id)
    if (cat) list.push({ key: cat.id, label: cat.name, target: { type: 'category', id: cat.id } })
  } else if (target.value.type === 'ungrouped') {
    const cat = categoryMap.value.get(target.value.categoryId)
    if (cat) {
      list.push({ key: cat.id, label: cat.name, target: { type: 'category', id: cat.id } })
      list.push({ key: 'ungrouped', label: 'Без линейки', target: { type: 'ungrouped', categoryId: cat.id } })
    }
  } else if (target.value.type === 'group') {
    const chain: CatalogV2Group[] = []
    let cur = groupMap.value.get(target.value.id)
    while (cur) {
      chain.unshift(cur)
      cur = cur.parentId ? groupMap.value.get(cur.parentId) : undefined
    }
    const cat = chain[0] ? categoryMap.value.get(chain[0].categoryId) : null
    if (cat) list.push({ key: cat.id, label: cat.name, target: { type: 'category', id: cat.id } })
    for (const g of chain) {
      list.push({ key: g.id, label: g.name, target: { type: 'group', id: g.id } })
    }
  }
  return list
})

const currentTitle = computed(() => {
  if (target.value.type === 'category') return currentCategory.value?.name || 'Категория'
  if (target.value.type === 'ungrouped') return `${currentCategory.value?.name || ''} · Без линейки`
  if (target.value.type === 'group') return currentGroup.value?.name || 'Линейка'
  return 'Все товары'
})

const currentStats = computed(() => {
  if (target.value.type === 'category' && currentCategory.value) {
    const c = currentCategory.value
    return {
      totalStock: c.totalStock,
      retailStock: c.totalRetailStock,
      warehouseStock: c.totalWarehouseStock,
      inStockCount: c.inStockCount,
      totalPositions: c.totalPositionCount,
    }
  }
  if (target.value.type === 'ungrouped' && currentCategory.value) {
    const c = currentCategory.value
    return {
      totalStock: c.ungroupedRetailStock + c.ungroupedWarehouseStock,
      retailStock: c.ungroupedRetailStock,
      warehouseStock: c.ungroupedWarehouseStock,
      inStockCount: c.ungroupedInStockCount,
      totalPositions: c.ungroupedCount,
    }
  }
  if (target.value.type === 'group' && currentGroup.value) {
    const g = currentGroup.value
    return {
      totalStock: g.totalStock,
      retailStock: g.totalRetailStock,
      warehouseStock: g.totalWarehouseStock,
      inStockCount: g.inStockCount,
      totalPositions: g.totalPositionCount,
    }
  }
  return itemsState.stats
})

const childNodeRows = computed<CatalogV2RowItem[]>(() => {
  if (target.value.type === 'category') {
    const catId = target.value.id
    const cat = categoryMap.value.get(catId)
    const rows: CatalogV2RowItem[] = groups.value
      .filter((g) => g.categoryId === catId && !g.parentId)
      .map((g) => ({
        key: `group:${g.id}`,
        nodeType: 'group',
        id: g.id,
        categoryId: g.categoryId,
        name: g.name,
        subtitle: g.hasChildren
          ? `Дочерних линеек · ${g.childGroupCount}`
          : `Товаров · ${g.totalPositionCount}`,
        totalStock: g.totalStock,
        isParent: g.hasChildren,
        coverUrl: groupCovers[g.id] || null,
      }))
    if (cat && cat.ungroupedCount > 0) {
      rows.push({
        key: `ungrouped:${cat.id}`,
        nodeType: 'ungrouped',
        id: cat.id,
        categoryId: cat.id,
        name: 'Без линейки',
        subtitle: `Товары без линейки · ${cat.ungroupedCount}`,
        totalStock: cat.ungroupedRetailStock + cat.ungroupedWarehouseStock,
        isParent: false,
        hideMenu: true,
      })
    }
    return rows
  }

  if (target.value.type === 'group') {
    const grpId = target.value.id
    return groups.value
      .filter((g) => g.parentId === grpId)
      .map((g) => ({
        key: `group:${g.id}`,
        nodeType: 'group',
        id: g.id,
        categoryId: g.categoryId,
        name: g.name,
        subtitle: g.hasChildren
          ? `Дочерних линеек · ${g.childGroupCount}`
          : `Товаров · ${g.totalPositionCount}`,
        totalStock: g.totalStock,
        isParent: g.hasChildren,
        coverUrl: groupCovers[g.id] || null,
      }))
  }

  return []
})

const hasChildRows = computed(() => {
  if (target.value.type === 'category') return true
  if (target.value.type === 'group') return Boolean(currentGroup.value?.hasChildren)
  return false
})

const searchNodeRows = computed<CatalogV2RowItem[]>(() => (
  itemsState.matchedNodes.map((n) => ({
    key: `${n.nodeType}:${n.id}`,
    nodeType: n.nodeType,
    id: n.id,
    categoryId: n.categoryId,
    name: n.name,
    subtitle: n.nodeType === 'category'
      ? `Категория · линеек ${n.childGroupCount}`
      : n.hasChildren
        ? `Дочерних линеек · ${n.childGroupCount}`
        : `Товаров · ${n.totalProductCount}`,
    totalStock: n.totalStock,
    isParent: n.nodeType === 'category' || n.hasChildren,
    coverUrl: n.nodeType === 'category' ? categoryCovers[n.id] : groupCovers[n.id],
  }))
))

const fieldLabels: Record<string, string> = {
  description: 'Описание',
  min_stock: 'Мин. остаток',
  wholesale: 'Оптовые цены',
  strength_tier: 'Крепость',
}

const incompleteRows = computed<CatalogV2RowItem[]>(() => (
  incompleteGroups.value.map((inc) => {
    const grp = groupMap.value.get(inc.id)
    return {
      key: `group:${inc.id}`,
      nodeType: 'group',
      id: inc.id,
      categoryId: inc.categoryId,
      name: inc.name,
      subtitle: inc.missingFields.map((f) => fieldLabels[f] || f).join(' · '),
      totalStock: grp?.totalStock ?? 0,
      isParent: Boolean(grp?.hasChildren),
      coverUrl: groupCovers[inc.id] || null,
    }
  })
))

const selectedItems = computed(() => (
  itemsState.items.filter((item) => checkedKeys.value.has(item.rowKey))
))

const editorPathLabel = computed(() => {
  if (editorState.nodeType === 'category') return 'Каталог'
  const catId = editorState.group?.categoryId || editorState.initialCategoryId
  const parentId = editorState.group ? editorState.group.parentId : editorState.initialParentId
  const parts = ['Каталог']
  if (catId && categoryMap.value.get(catId)) parts.push(categoryMap.value.get(catId)!.name)
  if (parentId && groupMap.value.get(parentId)) parts.push(groupMap.value.get(parentId)!.name)
  return parts.join(' / ')
})

const editingItemPath = computed(() => {
  if (!editingItem.value) return ''
  const parts = ['Каталог']
  if (editingItem.value.categoryName) parts.push(editingItem.value.categoryName)
  if (editingItem.value.groupName) parts.push(editingItem.value.groupName)
  return parts.join(' / ')
})

function showToast(text: string) {
  toastText.value = text
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastText.value = ''
  }, 2600)
}

function getAdminAuthHeaders(): Record<string, string> {
  const tok = adminStore.token || (typeof window !== 'undefined' ? window.localStorage.getItem('admin_token') || '' : '')
  return tok ? { Authorization: `Bearer ${tok}` } : {}
}

async function fetchTree() {
  loadingTree.value = true
  try {
    const data = await $fetch<CatalogV2TreeResponse>('/api/admin/catalog-v2/tree', {
      headers: getAdminAuthHeaders(),
    })
    tree.value = data
    if (!initialized) {
      initialized = true
      if (data.categories.length > 0) {
        target.value = { type: 'category', id: data.categories[0].id }
      } else {
        target.value = { type: 'overview' }
      }
    }
    void loadVisibleCovers()
  } finally {
    loadingTree.value = false
  }
}

async function fetchItems(page = 1, append = false) {
  const q = debouncedSearch.value
  const shouldLoadItems =
    Boolean(q) ||
    (target.value.type === 'overview' && overviewTab.value === 0) ||
    target.value.type === 'ungrouped' ||
    (target.value.type === 'group' && !hasChildRows.value) ||
    (hasChildRows.value && nodeTab.value === 1)

  if (!shouldLoadItems) return

  const params = new URLSearchParams()
  params.set('page', String(page))
  params.set('limit', '100')
  if (q) {
    params.set('scope', 'all')
    params.set('search', q)
  } else if (target.value.type === 'overview') {
    params.set('scope', 'all')
  } else if (target.value.type === 'category') {
    params.set('scope', 'category')
    params.set('categoryId', target.value.id)
  } else if (target.value.type === 'ungrouped') {
    params.set('scope', 'ungrouped')
    params.set('categoryId', target.value.categoryId)
  } else if (target.value.type === 'group') {
    params.set('scope', 'group')
    params.set('groupId', target.value.id)
    params.set('includeChildren', 'true')
  }

  itemsLoading.value = true
  try {
    const res = await $fetch<CatalogV2ItemsResponse>(`/api/admin/catalog-v2/items?${params.toString()}`, {
      headers: getAdminAuthHeaders(),
    })
    itemsState.items = append ? [...itemsState.items, ...res.items] : res.items
    itemsState.stats = res.stats
    itemsState.matchedNodes = res.matchedNodes || []
    itemsState.pagination = res.pagination
    void loadMatchedNodeCovers()
  } finally {
    itemsLoading.value = false
  }
}

async function loadVisibleCovers() {
  for (const cat of categories.value) {
    if (!cat.hasCoverImage || categoryCovers[cat.id] || loadingCovers.has(`cat:${cat.id}`)) continue
    loadingCovers.add(`cat:${cat.id}`)
    adminStore.fetchCategoryImage(cat.id).then((img) => {
      if (img) categoryCovers[cat.id] = img
    }).finally(() => {
      loadingCovers.delete(`cat:${cat.id}`)
    })
  }
  const visibleGroupIds = childNodeRows.value
    .filter((r) => r.nodeType === 'group')
    .map((r) => r.id)
  for (const id of visibleGroupIds.slice(0, 30)) {
    const grp = groupMap.value.get(id)
    if (!grp?.hasCoverImage || groupCovers[id] || loadingCovers.has(`grp:${id}`)) continue
    loadingCovers.add(`grp:${id}`)
    adminStore.fetchCategoryGroupImage(id).then((img) => {
      if (img) groupCovers[id] = img
    }).finally(() => {
      loadingCovers.delete(`grp:${id}`)
    })
  }
}

function loadMatchedNodeCovers() {
  for (const n of itemsState.matchedNodes.slice(0, 20)) {
    if (n.nodeType === 'group' && n.hasCoverImage && !groupCovers[n.id] && !loadingCovers.has(`grp:${n.id}`)) {
      loadingCovers.add(`grp:${n.id}`)
      adminStore.fetchCategoryGroupImage(n.id).then((img) => {
        if (img) groupCovers[n.id] = img
      }).finally(() => {
        loadingCovers.delete(`grp:${n.id}`)
      })
    }
  }
}

function clearSelection() {
  checkedKeys.value = new Set()
}

function toggleRow(rowKey: string, checked: boolean) {
  const next = new Set(checkedKeys.value)
  if (checked) next.add(rowKey)
  else next.delete(rowKey)
  checkedKeys.value = next
}

function toggleAll(rowKeys: string[], checked: boolean) {
  const next = new Set(checkedKeys.value)
  for (const key of rowKeys) {
    if (checked) next.add(key)
    else next.delete(key)
  }
  checkedKeys.value = next
}

function goToCategory(id: string) {
  target.value = { type: 'category', id }
  nodeTab.value = 0
  searchQuery.value = ''
  clearSelection()
}

function goToGroup(id: string) {
  target.value = { type: 'group', id }
  nodeTab.value = 0
  searchQuery.value = ''
  clearSelection()
}

function goToOverview(tab: 0 | 1) {
  target.value = { type: 'overview' }
  overviewTab.value = tab
  searchQuery.value = ''
  clearSelection()
}

function navigateToTarget(nextTarget: CatalogV2Target) {
  if (nextTarget.type === 'overview') goToOverview(0)
  else if (nextTarget.type === 'category') goToCategory(nextTarget.id)
  else if (nextTarget.type === 'group') goToGroup(nextTarget.id)
  else target.value = nextTarget
}

function switchNodeTab(tab: 0 | 1) {
  nodeTab.value = tab
  clearSelection()
}

function openRowItem(row: CatalogV2RowItem) {
  if (row.nodeType === 'category') {
    goToCategory(row.id)
  } else if (row.nodeType === 'ungrouped' && row.categoryId) {
    target.value = { type: 'ungrouped', categoryId: row.categoryId }
    searchQuery.value = ''
    clearSelection()
  } else {
    goToGroup(row.id)
  }
}

function openRowMenu(row: CatalogV2RowItem) {
  if (row.nodeType === 'ungrouped') return
  nodeMenuTarget.value = { nodeType: row.nodeType, id: row.id, name: row.name }
  nodeMenuOpen.value = true
}

function openCurrentMenu() {
  if (target.value.type === 'category' && currentCategory.value) {
    nodeMenuTarget.value = {
      nodeType: 'category',
      id: currentCategory.value.id,
      name: currentCategory.value.name,
    }
    nodeMenuOpen.value = true
  } else if (target.value.type === 'group' && currentGroup.value) {
    nodeMenuTarget.value = {
      nodeType: 'group',
      id: currentGroup.value.id,
      name: currentGroup.value.name,
    }
    nodeMenuOpen.value = true
  }
}

function onCreateClick() {
  if (target.value.type === 'overview') {
    openNodeCreator('category')
  } else {
    createKindOpen.value = true
  }
}

function openNodeCreator(nodeType: 'category' | 'parent' | 'line') {
  editorState.nodeType = nodeType
  editorState.category = null
  editorState.group = null
  editorState.initialCategoryId = currentCategory.value?.id || categories.value[0]?.id || null
  editorState.initialParentId = nodeType === 'line' && currentGroup.value?.hasChildren
    ? currentGroup.value.id
    : nodeType === 'line' && currentGroup.value
      ? currentGroup.value.parentId
      : null
  editorState.open = true
}

function openCurrentSettings() {
  if (target.value.type === 'category' && currentCategory.value) {
    openNodeEditorByTarget({ nodeType: 'category', id: currentCategory.value.id })
  } else if (target.value.type === 'group' && currentGroup.value) {
    openNodeEditorByTarget({ nodeType: 'group', id: currentGroup.value.id })
  }
}

function openNodeEditorByTarget(info: { nodeType: 'category' | 'group'; id: string }) {
  if (info.nodeType === 'category') {
    const cat = categoryMap.value.get(info.id) || null
    editorState.nodeType = 'category'
    editorState.category = cat
    editorState.group = null
    editorState.initialCategoryId = null
    editorState.initialParentId = null
  } else {
    const grp = groupMap.value.get(info.id) || null
    editorState.nodeType = grp?.hasChildren ? 'parent' : 'line'
    editorState.category = null
    editorState.group = grp
    editorState.initialCategoryId = grp?.categoryId || null
    editorState.initialParentId = grp?.parentId || null
  }
  editorState.open = true
}

function openOrderForParent(parentKey: 'root' | { categoryId: string; parentId: string | null; label: string }) {
  if (parentKey === 'root') {
    orderState.mode = 'categories'
    orderState.subtitle = 'Категории на витрине'
    orderState.items = categories.value.map((c) => ({ id: c.id, name: c.name, order: c.order }))
  } else {
    orderState.mode = 'groups'
    orderState.subtitle = parentKey.label
    orderState.items = groups.value
      .filter((g) => g.categoryId === parentKey.categoryId && (g.parentId || null) === parentKey.parentId)
      .map((g) => ({ id: g.id, name: g.name, order: g.order }))
  }
  orderState.open = true
}

function openOrderForNode(info: { nodeType: 'category' | 'group'; id: string }) {
  if (info.nodeType === 'category') {
    openOrderForParent('root')
    return
  }
  const grp = groupMap.value.get(info.id)
  if (!grp) return
  const cat = categoryMap.value.get(grp.categoryId)
  const parent = grp.parentId ? groupMap.value.get(grp.parentId) : null
  openOrderForParent({
    categoryId: grp.categoryId,
    parentId: grp.parentId,
    label: parent ? `${cat?.name || ''} / ${parent.name}` : cat?.name || 'Линейки',
  })
}

async function handleOrderSave(reordered: Array<{ id: string; order: number }>) {
  orderState.saving = true
  try {
    if (orderState.mode === 'categories') {
      await adminStore.reorderCategories(reordered)
    } else {
      await adminStore.reorderCategoryGroups(reordered)
    }
    orderState.open = false
    await handleDataMutated('Порядок обновлён')
  } finally {
    orderState.saving = false
  }
}

function copyNodePath(info: { nodeType: 'category' | 'group'; id: string }) {
  const parts = ['Каталог']
  if (info.nodeType === 'category') {
    const cat = categoryMap.value.get(info.id)
    if (cat) parts.push(cat.name)
  } else {
    const chain: CatalogV2Group[] = []
    let cur = groupMap.value.get(info.id)
    while (cur) {
      chain.unshift(cur)
      cur = cur.parentId ? groupMap.value.get(cur.parentId) : undefined
    }
    const cat = chain[0] ? categoryMap.value.get(chain[0].categoryId) : null
    if (cat) parts.push(cat.name)
    for (const g of chain) parts.push(g.name)
  }
  const text = parts.join(' / ')
  navigator.clipboard?.writeText(text).catch(() => {})
  nodeMenuOpen.value = false
  showToast(`Скопировано: ${text}`)
}

function canDeleteNode(info: { nodeType: 'category' | 'group'; id: string }) {
  if (info.nodeType === 'category') {
    const cat = categoryMap.value.get(info.id)
    return Boolean(cat && cat.childGroupCount === 0 && cat.totalProductCount === 0)
  }
  const grp = groupMap.value.get(info.id)
  return Boolean(grp && !grp.hasChildren && grp.totalProductCount === 0)
}

async function deleteEmptyNode(info: { nodeType: 'category' | 'group'; id: string; name: string }) {
  if (!canDeleteNode(info)) return
  if (!confirm(`Удалить пустой раздел «${info.name}»?`)) return
  nodeMenuOpen.value = false
  if (info.nodeType === 'category') {
    await adminStore.deleteCategory(info.id)
    if (target.value.type === 'category' && target.value.id === info.id) {
      goToOverview(0)
    }
  } else {
    const grp = groupMap.value.get(info.id)
    await adminStore.deleteCategoryGroup(info.id)
    if (target.value.type === 'group' && target.value.id === info.id) {
      if (grp?.parentId) goToGroup(grp.parentId)
      else if (grp?.categoryId) goToCategory(grp.categoryId)
      else goToOverview(0)
    }
  }
  await handleDataMutated('Раздел удалён')
}

function openCrossSell(categoryId: string) {
  crossSellCategory.value = categoryMap.value.get(categoryId) || null
}

async function openWholesaleLinks() {
  toolsModalOpen.value = false
  wholesaleModalOpen.value = true
  wholesaleLoading.value = true
  try {
    await adminStore.fetchWholesaleLinks()
  } finally {
    wholesaleLoading.value = false
  }
}

function openLotsModal() {
  toolsModalOpen.value = false
  lotsModalOpen.value = true
}

function openProductModal(item: CatalogV2Item) {
  editingItem.value = item
  productModalOpen.value = true
}

function openBulkModal(mode: CatalogV2BulkMode) {
  bulkMode.value = mode
  bulkModalOpen.value = true
}

function loadMoreItems() {
  if (!itemsState.pagination.hasMore || itemsLoading.value) return
  void fetchItems(itemsState.pagination.page + 1, true)
}

async function handleNodeSaved(payload: { nodeType: 'category' | 'parent' | 'line'; id: string }) {
  delete categoryCovers[payload.id]
  delete groupCovers[payload.id]
  if (payload.nodeType === 'category') {
    target.value = { type: 'category', id: payload.id }
  } else {
    target.value = { type: 'group', id: payload.id }
  }
  await handleDataMutated('Изменения сохранены')
}

async function handleBulkDone(message: string) {
  clearSelection()
  await handleDataMutated(message)
}

async function handleDataMutated(message: string) {
  await Promise.all([
    fetchTree(),
    adminStore.fetchIncompleteGroupsSummary().catch(() => {}),
  ])
  await fetchItems(1, false)
  showToast(message)
}

watch(searchQuery, (val) => {
  clearSelection()
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    debouncedSearch.value = val.trim()
  }, 200)
})

watch(
  [target, overviewTab, nodeTab, debouncedSearch],
  () => {
    void fetchItems(1, false)
    void loadVisibleCovers()
  },
  { deep: true },
)

onMounted(async () => {
  await fetchTree()
  await fetchItems(1, false)
})

onBeforeUnmount(() => {
  if (toastTimer) clearTimeout(toastTimer)
  if (searchTimer) clearTimeout(searchTimer)
})
</script>

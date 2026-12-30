import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import AdminCatalogV2 from '../AdminCatalogV2.vue'
import { useAdminStore } from '@/stores/admin'

const fetchMock = vi.fn()

vi.mock('@/utils/http', () => ({
  $fetch: (...args: any[]) => fetchMock(...args),
}))

vi.mock('@/components/AdminModal.vue', () => ({
  default: {
    props: ['isOpen'],
    template: '<div v-if="isOpen" data-test="admin-modal-stub"><slot /></div>',
  },
}))

vi.mock('@/components/admin/CoverPreview.vue', () => ({
  default: { template: '<div data-test="cover-preview-stub" />' },
}))

vi.mock('@/components/admin/lots/AdminLotsModal.vue', () => ({
  default: { template: '<div />' },
}))

vi.mock('@/components/admin/AdminWholesaleLinksPanel.vue', () => ({
  default: { template: '<div />' },
}))

vi.mock('@/components/admin/AdminProductForm.vue', () => ({
  default: { template: '<div />' },
}))

const mockTree = {
  categories: [
    {
      id: 'cat_liq',
      slug: 'liquids',
      name: 'Жидкости',
      order: 0,
      hideEmpty: false,
      hasCoverImage: true,
      coverUrl: '/uploads/cat_liq.webp',
      displayMode: 'liquid',
      storefrontFiltersProfile: 'liquids',
      posPublication: null,
      crossSellCount: 1,
      childGroupCount: 2,
      ungroupedCount: 0,
      ungroupedProductCount: 0,
      ungroupedRetailStock: 0,
      ungroupedWarehouseStock: 0,
      ungroupedInStockCount: 0,
      totalProductCount: 2,
      totalPositionCount: 2,
      totalRetailStock: 5,
      totalWarehouseStock: 12,
      totalStock: 17,
      inStockCount: 2,
      isConsumableCategory: false,
      hasActiveDiscounts: true,
    },
    {
      id: 'cat_parts',
      slug: 'rashodniki',
      name: 'Расходники',
      order: 1,
      hideEmpty: false,
      hasCoverImage: false,
      coverUrl: null,
      displayMode: 'default',
      storefrontFiltersProfile: 'none',
      posPublication: null,
      crossSellCount: 0,
      childGroupCount: 1,
      ungroupedCount: 0,
      ungroupedProductCount: 0,
      ungroupedRetailStock: 0,
      ungroupedWarehouseStock: 0,
      ungroupedInStockCount: 0,
      totalProductCount: 2,
      totalPositionCount: 2,
      totalRetailStock: 28,
      totalWarehouseStock: 0,
      totalStock: 28,
      inStockCount: 1,
      isConsumableCategory: true,
      hasActiveDiscounts: false,
    },
  ],
  groups: [
    {
      id: 'grp_parent',
      categoryId: 'cat_liq',
      slug: 'podonki',
      name: 'PODONKI',
      order: 0,
      parentId: null,
      hasCoverImage: true,
      coverUrl: '/uploads/podonki.webp',
      coverZoom: 100,
      coverShift: 0,
      coverOffsetY: 0,
      coverManual: false,
      hideEmpty: true,
      metaLabel: null,
      metaValue: null,
      minStockThreshold: null,
      totalControl: false,
      isNew: false,
      newSince: null,
      newUntil: null,
      newUntilDate: null,
      newDaysTotal: null,
      newDaysLeft: null,
      hasActiveDiscounts: true,
      costMin: 5.5,
      costMax: 5.9,
      costAvg: 5.7,
      inStockCostMin: 5.7,
      inStockCostMax: 5.7,
      baseRetailMin: 15,
      baseRetailMax: 15,
      retailMin: 12,
      retailMax: 15,
      inStockRetailMin: 12,
      inStockRetailMax: 15,
      waiveDescription: false,
      waiveMinStock: false,
      waiveWholesale: false,
      waiveStrengthTier: false,
      strengthTier: null,
      significanceMarkId: null,
      posPublication: null,
      discount: null,
      wholesalePrices: {},
      averageCostAuto: 5.7,
      productsWithCostCount: 2,
      linePrice: null,
      directProductCount: 0,
      directPositionCount: 0,
      directRetailStock: 0,
      directWarehouseStock: 0,
      directInStockCount: 0,
      totalProductCount: 2,
      totalPositionCount: 2,
      totalRetailStock: 5,
      totalWarehouseStock: 12,
      totalStock: 17,
      inStockCount: 2,
      childGroupCount: 2,
      hasChildren: true,
    },
    {
      id: 'grp_other',
      categoryId: 'cat_liq',
      slug: 'oggo',
      name: 'OGGO',
      order: 1,
      parentId: null,
      hasCoverImage: false,
      coverUrl: null,
      coverZoom: 100,
      coverShift: 0,
      coverOffsetY: 0,
      coverManual: false,
      hideEmpty: true,
      metaLabel: null,
      metaValue: null,
      minStockThreshold: null,
      totalControl: false,
      isNew: false,
      newSince: null,
      newUntil: null,
      newDaysTotal: null,
      newDaysLeft: null,
      waiveDescription: false,
      waiveMinStock: false,
      waiveWholesale: false,
      waiveStrengthTier: false,
      strengthTier: null,
      significanceMarkId: null,
      posPublication: null,
      discount: null,
      wholesalePrices: {},
      averageCostAuto: null,
      productsWithCostCount: 0,
      linePrice: null,
      directProductCount: 0,
      directPositionCount: 0,
      directRetailStock: 0,
      directWarehouseStock: 0,
      directInStockCount: 0,
      totalProductCount: 0,
      totalPositionCount: 0,
      totalRetailStock: 0,
      totalWarehouseStock: 0,
      totalStock: 0,
      inStockCount: 0,
      childGroupCount: 0,
      hasChildren: false,
    },
    {
      id: 'grp_leaf',
      categoryId: 'cat_liq',
      slug: 'podonki-podgon',
      name: 'PODONKI PODGON',
      order: 0,
      parentId: 'grp_parent',
      hasCoverImage: true,
      coverUrl: '/uploads/podgon.webp',
      coverZoom: 100,
      coverShift: 0,
      coverOffsetY: 0,
      coverManual: false,
      hideEmpty: true,
      metaLabel: null,
      metaValue: 'Крепость 50 мг',
      minStockThreshold: 20,
      totalControl: true,
      isNew: true,
      newSince: '2026-01-01T00:00:00.000Z',
      newUntil: '2100-01-01T00:00:00.000Z',
      newUntilDate: '2099-12-31',
      newDaysTotal: 30,
      newDaysLeft: 20,
      hasActiveDiscounts: true,
      costMin: 5.5,
      costMax: 5.9,
      costAvg: 5.7,
      inStockCostMin: 5.7,
      inStockCostMax: 5.7,
      baseRetailMin: 15,
      baseRetailMax: 15,
      retailMin: 12,
      retailMax: 15,
      inStockRetailMin: 12,
      inStockRetailMax: 15,
      waiveDescription: false,
      waiveMinStock: false,
      waiveWholesale: false,
      waiveStrengthTier: false,
      strengthTier: 'strong',
      significanceMarkId: null,
      posPublication: null,
      discount: null,
      wholesalePrices: { '25': 9.5 },
      averageCostAuto: 5.7,
      productsWithCostCount: 2,
      linePrice: null,
      directProductCount: 2,
      directPositionCount: 2,
      directRetailStock: 5,
      directWarehouseStock: 12,
      directInStockCount: 2,
      totalProductCount: 2,
      totalPositionCount: 2,
      totalRetailStock: 5,
      totalWarehouseStock: 12,
      totalStock: 17,
      inStockCount: 2,
      sales7d: 35,
      salesWindowQty: 35,
      dailySalesRate: 5,
      restDaysLeft: 3.4,
      emptyPositionCount: 0,
      firstEmptyName: null,
      movePositionCount: 0,
      firstMoveName: null,
      restMovePositionCount: 1,
      restDaysLimit: null,
      restVariantsPct: null,
      emptySince: null,
      emptyAgeDays: 0,
      restSearchText: 'вишня лайм арбуз мята',
      daysLeft: 3.4,
      daysWord: '3 дн.',
      controlRank: 1,
      controlInfo: 'Ниже порога 20',
      previewPositions: [],
      isConsumableCategory: false,
      childGroupCount: 0,
      hasChildren: false,
    },
    {
      id: 'grp_parts',
      categoryId: 'cat_parts',
      isConsumableCategory: true,
      slug: 'xros-cart',
      name: 'Картриджи для XROS',
      order: 0,
      parentId: null,
      hasCoverImage: false,
      coverUrl: null,
      coverZoom: 100,
      coverShift: 0,
      coverOffsetY: 0,
      coverManual: false,
      hideEmpty: true,
      metaLabel: null,
      metaValue: null,
      minStockThreshold: 50,
      totalControl: true,
      isNew: false,
      newSince: null,
      newUntil: null,
      newDaysTotal: null,
      newDaysLeft: null,
      waiveDescription: false,
      waiveMinStock: false,
      waiveWholesale: false,
      waiveStrengthTier: false,
      strengthTier: null,
      significanceMarkId: null,
      posPublication: null,
      discount: null,
      wholesalePrices: {},
      averageCostAuto: null,
      productsWithCostCount: 0,
      linePrice: null,
      directProductCount: 2,
      directPositionCount: 2,
      directRetailStock: 28,
      directWarehouseStock: 0,
      directInStockCount: 1,
      totalProductCount: 2,
      totalPositionCount: 2,
      totalRetailStock: 28,
      totalWarehouseStock: 0,
      totalStock: 28,
      inStockCount: 1,
      sales7d: 0,
      emptyPositionCount: 1,
      firstEmptyName: '0.7 Ω',
      movePositionCount: 0,
      firstMoveName: null,
      daysLeft: null,
      daysWord: '—',
      controlRank: 1,
      controlInfo: 'Ниже порога 50',
      previewPositions: [
        {
          id: 'p_x1',
          productId: 'p_x1',
          variantId: null,
          name: '0.7 Ω',
          spec: '3 мл · боковая заправка',
          retailStock: 0,
          warehouseStock: 0,
          totalStock: 0,
        },
        {
          id: 'p_x2',
          productId: 'p_x2',
          variantId: null,
          name: '0.8 Ω',
          spec: '',
          retailStock: 28,
          warehouseStock: 0,
          totalStock: 28,
        },
      ],
      childGroupCount: 0,
      hasChildren: false,
    },
    {
      id: 'grp_leaf_2',
      categoryId: 'cat_liq',
      slug: 'podonki-blood',
      name: 'PODONKI BLOOD',
      order: 1,
      parentId: 'grp_parent',
      hasCoverImage: false,
      coverUrl: null,
      coverZoom: 100,
      coverShift: 0,
      coverOffsetY: 0,
      coverManual: false,
      hideEmpty: true,
      metaLabel: null,
      metaValue: null,
      minStockThreshold: null,
      totalControl: false,
      isNew: false,
      newSince: null,
      newUntil: null,
      newDaysTotal: null,
      newDaysLeft: null,
      waiveDescription: false,
      waiveMinStock: false,
      waiveWholesale: false,
      waiveStrengthTier: false,
      strengthTier: null,
      significanceMarkId: null,
      posPublication: null,
      discount: null,
      wholesalePrices: {},
      averageCostAuto: null,
      productsWithCostCount: 0,
      linePrice: null,
      directProductCount: 0,
      directPositionCount: 0,
      directRetailStock: 0,
      directWarehouseStock: 0,
      directInStockCount: 0,
      totalProductCount: 0,
      totalPositionCount: 0,
      totalRetailStock: 0,
      totalWarehouseStock: 0,
      totalStock: 0,
      inStockCount: 0,
      childGroupCount: 0,
      hasChildren: false,
    },
    {
      id: 'grp_third',
      categoryId: 'cat_liq',
      slug: 'freeze',
      name: 'FREEZE',
      order: 2,
      parentId: null,
      hasCoverImage: false,
      coverUrl: null,
      coverZoom: 100,
      coverShift: 0,
      coverOffsetY: 0,
      coverManual: false,
      hideEmpty: true,
      metaLabel: null,
      metaValue: null,
      minStockThreshold: null,
      totalControl: false,
      isNew: false,
      newSince: null,
      newUntil: null,
      newUntilDate: null,
      newDaysTotal: null,
      newDaysLeft: null,
      waiveDescription: false,
      waiveMinStock: false,
      waiveWholesale: false,
      waiveStrengthTier: false,
      strengthTier: null,
      significanceMarkId: null,
      posPublication: null,
      discount: null,
      wholesalePrices: {},
      averageCostAuto: null,
      productsWithCostCount: 0,
      linePrice: null,
      directProductCount: 1,
      directPositionCount: 1,
      directRetailStock: 8,
      directWarehouseStock: 0,
      directInStockCount: 1,
      totalProductCount: 1,
      totalPositionCount: 1,
      totalRetailStock: 8,
      totalWarehouseStock: 0,
      totalStock: 8,
      inStockCount: 1,
      sales7d: 7,
      salesWindowQty: 7,
      dailySalesRate: 1,
      restDaysLeft: 8,
      restMovePositionCount: 0,
      restSearchText: 'холодный манго',
      childGroupCount: 0,
      hasChildren: false,
    },
    {
      id: 'grp_leaf_3',
      categoryId: 'cat_liq',
      slug: 'podonki-vintage',
      name: 'PODONKI VINTAGE',
      order: 2,
      parentId: 'grp_parent',
      hasCoverImage: false,
      coverUrl: null,
      coverZoom: 100,
      coverShift: 0,
      coverOffsetY: 0,
      coverManual: false,
      hideEmpty: true,
      metaLabel: null,
      metaValue: null,
      minStockThreshold: null,
      totalControl: false,
      isNew: false,
      newSince: null,
      newUntil: null,
      newUntilDate: null,
      newDaysTotal: null,
      newDaysLeft: null,
      waiveDescription: false,
      waiveMinStock: false,
      waiveWholesale: false,
      waiveStrengthTier: false,
      strengthTier: null,
      significanceMarkId: null,
      posPublication: null,
      discount: null,
      wholesalePrices: {},
      averageCostAuto: null,
      productsWithCostCount: 0,
      linePrice: null,
      directProductCount: 1,
      directPositionCount: 1,
      directRetailStock: 6,
      directWarehouseStock: 0,
      directInStockCount: 1,
      totalProductCount: 1,
      totalPositionCount: 1,
      totalRetailStock: 6,
      totalWarehouseStock: 0,
      totalStock: 6,
      inStockCount: 1,
      childGroupCount: 0,
      hasChildren: false,
    },
  ],
  summary: {
    categoriesCount: 1,
    groupsCount: 4,
    totalProductCount: 2,
    totalPositionCount: 2,
    totalRetailStock: 5,
    totalWarehouseStock: 12,
    totalStock: 17,
    inStockCount: 2,
  },
  incompleteGroups: [],
  incompleteSummary: { hasAny: false, count: 0 },
  wholesaleTiers: [
    { id: 't25', code: '25', label: '25+', minOrderAmount: 25, minQuantity: 25, sortOrder: 0 },
  ],
  significanceMarks: [
    { id: 'sigm_1', title: 'Помогаем хвостикам!', isActive: true, sortOrder: 0, color: null, icon: null },
  ],
  restSettings: {
    salesWindowDays: 7,
    salesSource: 'all',
    buyDaysLimit: 4,
    buyVariantsPct: 50,
    soonDaysHorizon: 14,
    moveRetailMax: 1,
    zeroHideAfterDays: 15,
    calcDefaultDays: 14,
    calcDayOptions: [7, 14, 21, 30],
  },
}

const mockItems = [
  {
    rowKey: 'prod_1',
    productId: 'prod_1',
    variantId: null,
    categoryId: 'cat_liq',
    categoryName: 'Жидкости',
    groupId: 'grp_leaf',
    groupName: 'PODONKI PODGON',
    title: 'Вишня Лайм',
    variantName: null,
    colorCode: null,
    hasVariants: false,
    retailStock: 5,
    warehouseStock: 12,
    totalStock: 17,
    priceRub: 15,
    costPrice: 5.7,
    discount: { active: true, price: 12, untilDate: '2099-12-31' },
    groupDiscount: null,
  },
  {
    rowKey: 'prod_0',
    productId: 'prod_0',
    variantId: null,
    categoryId: 'cat_liq',
    categoryName: 'Жидкости',
    groupId: 'grp_leaf',
    groupName: 'PODONKI PODGON',
    title: 'Арбуз Мята',
    variantName: null,
    colorCode: null,
    hasVariants: false,
    retailStock: 0,
    warehouseStock: 0,
    totalStock: 0,
    priceRub: 15,
    costPrice: 5.5,
    discount: null,
    groupDiscount: null,
  },
]

describe('AdminCatalogV2', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    window.localStorage.clear()
    const adminStore = useAdminStore()
    adminStore.token = 'test-token'
    fetchMock.mockReset()
    fetchMock.mockImplementation((url: string, opts?: any) => {
      if (url === '/api/admin/catalog-v2/tree') {
        return Promise.resolve(JSON.parse(JSON.stringify(mockTree)))
      }
      if (url.startsWith('/api/admin/catalog-v2/items')) {
        const onlyStockParam = url.includes('onlyStock=true')
        let list = onlyStockParam ? mockItems.filter((i) => i.totalStock > 0) : [...mockItems]
        if (url.includes('sort=total_asc')) {
          list = [...list].sort((a, b) => a.totalStock - b.totalStock)
        }
        return Promise.resolve({
          items: list,
          stats: {
            totalStock: 17,
            retailStock: 5,
            warehouseStock: 12,
            inStockCount: 1,
            totalPositions: 2,
            zeroStockCount: 1,
          },
          matchedNodes: [],
          pagination: { page: 1, limit: 500, total: list.length, totalPages: 1, hasMore: false },
        })
      }
      if (url === '/api/admin/catalog-v2/bulk/price') {
        return Promise.resolve({ ok: true, updatedCount: 1, priceRub: opts?.body?.priceRub ?? 18 })
      }
      if (url === '/api/admin/catalog-v2/bulk/discount') {
        return Promise.resolve({ ok: true, updatedCount: opts?.body?.items?.length ?? 1 })
      }
      if (url.includes('/new-badge')) {
        return Promise.resolve({ ok: true, isNew: Boolean(opts?.body?.untilDate), newUntilDate: opts?.body?.untilDate ?? null })
      }
      if (url.includes('/retail-price')) {
        return Promise.resolve({ ok: true, priceRub: opts?.body?.priceRub ?? 16 })
      }
      if (url.includes('/total-control')) {
        return Promise.resolve({ ok: true, totalControl: Boolean(opts?.body?.totalControl) })
      }
      if (url === '/api/admin/catalog-v2/rest-settings') {
        return Promise.resolve({ ...mockTree.restSettings, ...(opts?.body || {}) })
      }
      if (url.includes('/rest-thresholds')) {
        return Promise.resolve({ ok: true, ...(opts?.body || {}) })
      }
      return Promise.resolve({ ok: true })
    })
  })

  it('opens parent lineup on child lineups tab (v20) and switches to products tab with both bulk discount and price actions', async () => {
    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    // Left tree renders photo thumbnails, cost/retail columns, and sale badge on category
    expect(wrapper.find('[data-test="catalog-v2-tree-photo-grp_parent"] img').attributes('src')).toBe('/uploads/podonki.webp')
    expect(wrapper.find('[data-test="catalog-v2-tree-cost-grp_parent"]').text()).toBe('5,70')
    expect(wrapper.find('[data-test="catalog-v2-tree-retail-grp_parent"]').text()).toBe('12,00–15,00')
    expect(wrapper.find('[data-test="catalog-v2-tree-cat-sale"]').text()).toContain('Есть скидки')

    // Clicking parent lineup PODONKI opens v20 header + Tab 0 (child lineups)
    await wrapper.find('[data-test="catalog-v2-row-group:grp_parent"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-group-header"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-row-group:grp_leaf"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-tree-new-grp_leaf"]').text()).toContain('Новинка')
    expect(wrapper.find('[data-test="catalog-v2-tree-sale-grp_leaf"]').text()).toContain('Есть скидки')

    // Switch to Tab 1 ("Товары") and verify bulk bar has BOTH "Проставить скидку" and "Цена"
    await wrapper.find('[data-test="catalog-v2-parent-tab-flavors"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-item-prod_1"]').exists()).toBe(true)
    const checkbox = wrapper.find('[data-test="catalog-v2-item-prod_1"] input[type="checkbox"]')
    await checkbox.setValue(true)

    expect(wrapper.find('[data-test="catalog-v2-bulk-discount"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-bulk-price"]').exists()).toBe(true)

    await wrapper.find('[data-test="catalog-v2-bulk-price"]').trigger('click')
    await flushPromises()
    await wrapper.find('form').trigger('submit.prevent')
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/catalog-v2/bulk/price',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('collapses and expands category in left tree on repeated click', async () => {
    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-tree-group-grp_parent"]').exists()).toBe(true)

    // Repeated click on active category collapses its children
    await wrapper.find('[data-test="catalog-v2-tree-category-cat_liq"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-tree-group-grp_parent"]').exists()).toBe(false)

    // Click again expands it back
    await wrapper.find('[data-test="catalog-v2-tree-category-cat_liq"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-tree-group-grp_parent"]').exists()).toBe(true)
  })

  it('auto-expands all child lineups in inline reorder mode, auto-saves parent & child order without touching 0-stock slots, and collapses parent while dragging', async () => {
    const adminStore = useAdminStore()
    const reorderSpy = vi.spyOn(adminStore, 'reorderCategoryGroups').mockResolvedValue()

    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    await wrapper.find('[data-test="catalog-v2-tree-order-btn"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-reorder-bar"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-sidebar-reorder-tree"]').exists()).toBe(true)

    // With onlyStock=true, 0-stock lineups (grp_other, grp_leaf_2) are hidden; child lineups of grp_parent are auto-expanded!
    expect(wrapper.find('[data-test="catalog-v2-reorder-item-grp_parent"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-reorder-item-grp_third"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-reorder-item-grp_other"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="catalog-v2-reorder-scope-grp_parent"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-reorder-item-grp_leaf"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-reorder-item-grp_leaf_3"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-reorder-item-grp_leaf_2"]').exists()).toBe(false)

    // Moving child lineup grp_leaf down auto-saves immediately, preserving 0-stock slot (order=1) untouched
    await wrapper.find('[data-test="catalog-v2-reorder-down-grp_leaf"]').trigger('click')
    await flushPromises()

    expect(reorderSpy).toHaveBeenCalledWith([
      { id: 'grp_leaf_3', order: 0 },
      { id: 'grp_leaf', order: 2 },
    ])
    expect(wrapper.find('[data-test="catalog-v2-order-status"]').text()).toContain('Сохранено')

    // Moving parent lineup grp_parent down auto-saves immediately, preserving 0-stock grp_other (order=1) untouched
    reorderSpy.mockClear()
    await wrapper.find('[data-test="catalog-v2-reorder-down-grp_parent"]').trigger('click')
    await flushPromises()

    expect(reorderSpy).toHaveBeenCalledWith([
      { id: 'grp_third', order: 0 },
      { id: 'grp_parent', order: 2 },
    ])

    // Starting drag on parent lineup temporarily collapses its child list, releasing expands it back
    const parentHead = wrapper.find('[data-test="catalog-v2-reorder-item-grp_parent"] > .cv2-reorder-item-head')
    await parentHead.trigger('pointerdown', { pointerType: 'mouse', button: 0, clientY: 100, pointerId: 1 })
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-reorder-collapsed-grp_parent"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-reorder-scope-grp_parent"]').exists()).toBe(false)

    await parentHead.trigger('pointerup', { pointerType: 'mouse', clientY: 100, pointerId: 1 })
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-reorder-scope-grp_parent"]').exists()).toBe(true)

    // Clicking "Готово" exits reorder mode
    await wrapper.find('[data-test="catalog-v2-order-done"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-reorder-bar"]').exists()).toBe(false)
  })

  it('starts lineup reorder (not category reorder) from category header menu', async () => {
    const adminStore = useAdminStore()
    const reorderSpy = vi.spyOn(adminStore, 'reorderCategoryGroups').mockResolvedValue()

    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    await wrapper.find('button[aria-label="Меню раздела"]').trigger('click')
    await flushPromises()

    const menuOrderBtn = wrapper.find('[data-test="catalog-v2-menu-order-lineups"]')
    expect(menuOrderBtn.exists()).toBe(true)
    await menuOrderBtn.trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-reorder-bar"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-cat-reorder-list"]').exists()).toBe(false)

    await wrapper.find('[data-test="catalog-v2-reorder-down-grp_parent"]').trigger('click')
    await flushPromises()

    expect(reorderSpy).toHaveBeenCalledWith([
      { id: 'grp_third', order: 0 },
      { id: 'grp_parent', order: 2 },
    ])
  })

  it('starts child lineup reorder inside parent lineup via Settings -> Other actions', async () => {
    const adminStore = useAdminStore()
    const reorderSpy = vi.spyOn(adminStore, 'reorderCategoryGroups').mockResolvedValue()

    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    await wrapper.find('[data-test="catalog-v2-row-group:grp_parent"]').trigger('click')
    await flushPromises()

    await wrapper.find('[data-test="catalog-v2-node-settings-btn"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-lineup-settings-modal"]').exists()).toBe(true)
    await wrapper.find('[data-test="catalog-v2-settings-other-actions"]').trigger('click')
    await flushPromises()

    await wrapper.find('[data-test="catalog-v2-menu-order-lineups"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-reorder-bar"]').exists()).toBe(true)
    await wrapper.find('[data-test="catalog-v2-reorder-down-grp_leaf"]').trigger('click')
    await flushPromises()

    expect(reorderSpy).toHaveBeenCalledWith([
      { id: 'grp_leaf_3', order: 0 },
      { id: 'grp_leaf', order: 2 },
    ])
  })

  it('shows inline order button on category "All products" tab and switches to lineups reorder', async () => {
    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    await wrapper.find('[data-test="catalog-v2-node-tab-products"]').trigger('click')
    await flushPromises()

    const orderBtn = wrapper.find('[data-test="catalog-v2-inline-order-btn"]')
    expect(orderBtn.exists()).toBe(true)
    await orderBtn.trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-reorder-bar"]').exists()).toBe(true)
  })

  it('opens PhotoModal from tree thumbnail and saves cover frame without wiping coverImage', async () => {
    const adminStore = useAdminStore()
    vi.spyOn(adminStore, 'fetchCategoryGroupImage').mockResolvedValue('data:image/png;base64,abc')
    const updateSpy = vi.spyOn(adminStore, 'updateCategoryGroup').mockResolvedValue({} as any)

    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    await wrapper.find('[data-test="catalog-v2-tree-photo-grp_parent"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="cover-preview-stub"]').exists()).toBe(true)
    await wrapper.find('[data-test="catalog-v2-photo-save"]').trigger('click')
    await flushPromises()

    expect(updateSpy).toHaveBeenCalledTimes(1)
    const payload = updateSpy.mock.calls[0][1] as Record<string, unknown>
    expect('coverImage' in payload).toBe(false)
  })

  it('places "All products" in top routes above Total Control & Buying, shows badge, and filters by onlyStock', async () => {
    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    // Old bottom sidebar button is gone; top routes have Все товары, Тотальный контроль, Закупки
    expect(wrapper.find('[data-test="catalog-v2-tree-overview"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="catalog-v2-route-overview"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-route-control"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-control-badge"]').text()).toBe('2')
    expect(wrapper.find('[data-test="catalog-v2-route-buying"]').exists()).toBe(true)

    // onlyStock is checked by default: 0-stock lineup grp_other is hidden in tree and rows
    const checkbox = wrapper.find('[data-test="catalog-v2-only-stock-input"]')
    expect((checkbox.element as HTMLInputElement).checked).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-row-group:grp_other"]').exists()).toBe(false)

    // Unchecking onlyStock reveals 0-stock lineups
    await checkbox.setValue(false)
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-row-group:grp_other"]').exists()).toBe(true)

    // Clicking "Все товары" opens overview with "Все товары" / "Нужно дозаполнить" tabs
    await wrapper.find('[data-test="catalog-v2-route-overview"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-overview-tab-all"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-overview-tab-incomplete"]').exists()).toBe(true)
  })

  it('renders Total Control board with consumables and standard cards, opens Inspect modal, and toggles watch', async () => {
    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    // Toggle watch via eye button on a lineup row
    await wrapper.find('[data-test="catalog-v2-row-watch-grp_parent"]').trigger('click')
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/catalog-v2/groups/grp_parent/total-control',
      expect.objectContaining({ method: 'PATCH', body: { totalControl: true } }),
    )

    // Switch to Total Control view
    await wrapper.find('[data-test="catalog-v2-route-control"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-total-control"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-control-part-grp_parts"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-control-card-grp_leaf"]').exists()).toBe(true)

    // Click card -> opens Inspect modal
    await wrapper.find('[data-test="catalog-v2-control-card-grp_leaf"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-inspect-modal"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-inspect-item-prod_1"]').exists()).toBe(true)
  })

  it('opens Buying view and adds lineup quantity to buying draft', async () => {
    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    await wrapper.find('[data-test="catalog-v2-route-buying"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-buying"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-buying-row-grp_leaf"]').exists()).toBe(true)

    await wrapper.find('[data-test="catalog-v2-buying-add-grp_leaf"]').trigger('click')
    await flushPromises()

    await wrapper.find('[data-test="catalog-v2-buying-qty-input"]').setValue(15)
    await wrapper.find('[data-test="catalog-v2-buying-qty-save"]').trigger('submit')
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-buying-draft-btn"]').text()).toContain('15 шт.')
  })

  it('supports inline group header edits, new badge modal, retail price modal, and compact lineup settings', async () => {
    const adminStore = useAdminStore()
    const updateSpy = vi.spyOn(adminStore, 'updateCategoryGroup').mockResolvedValue({} as any)

    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    // Navigate to leaf lineup grp_leaf
    await wrapper.find('[data-test="catalog-v2-row-group:grp_parent"]').trigger('click')
    await flushPromises()
    await wrapper.find('[data-test="catalog-v2-row-group:grp_leaf"]').trigger('click')
    await flushPromises()

    // 1. Inline name edit
    await wrapper.find('[data-test="catalog-v2-inline-name-btn"]').trigger('click')
    await wrapper.find('[data-test="catalog-v2-inline-name-input"]').setValue('PODONKI PODGON PRO')
    await wrapper.find('[data-test="catalog-v2-inline-save"]').trigger('submit')
    await flushPromises()
    expect(updateSpy).toHaveBeenCalledWith('grp_leaf', { name: 'PODONKI PODGON PRO' })

    // 2. New badge modal
    await wrapper.find('[data-test="catalog-v2-header-new-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-new-badge-modal"]').exists()).toBe(true)
    await wrapper.find('[data-test="catalog-v2-new-until-input"]').setValue('2099-11-15')
    await wrapper.find('[data-test="catalog-v2-new-badge-modal"]').trigger('submit.prevent')
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/catalog-v2/groups/grp_leaf/new-badge',
      expect.objectContaining({ method: 'PATCH', body: { untilDate: '2099-11-15' } }),
    )

    // 3. Retail price modal
    await wrapper.find('[data-test="catalog-v2-header-retail-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-retail-price-modal"]').exists()).toBe(true)
    await wrapper.find('[data-test="catalog-v2-retail-price-input"]').setValue('16.5')
    await wrapper.find('[data-test="catalog-v2-retail-price-modal"]').trigger('submit.prevent')
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/catalog-v2/groups/grp_leaf/retail-price',
      expect.objectContaining({ method: 'PATCH', body: { priceRub: 16.5 } }),
    )

    // 4. Compact lineup settings modal: Save disabled until dirty, and supports retail price update for entire lineup
    await wrapper.find('[data-test="catalog-v2-node-settings-btn"]').trigger('click')
    await flushPromises()
    const saveBtn = wrapper.find('[data-test="catalog-v2-settings-save"]')
    expect((saveBtn.element as HTMLButtonElement).disabled).toBe(true)

    const settingsRetailInput = wrapper.find('[data-test="catalog-v2-settings-retail-input"]')
    expect((settingsRetailInput.element as HTMLInputElement).value).toBe('15')
    fetchMock.mockClear()
    await settingsRetailInput.setValue('17.5')
    await flushPromises()
    expect((saveBtn.element as HTMLButtonElement).disabled).toBe(false)

    await wrapper.find('[data-test="catalog-v2-lineup-settings-modal"]').trigger('submit.prevent')
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/catalog-v2/groups/grp_leaf/retail-price',
      expect.objectContaining({ method: 'PATCH', body: { priceRub: 17.5 } }),
    )
  })

  it('sorts flavors by lowest stock (0 -> inf), auto-reveals 0-stock items without unchecking global onlyStock, and supports % discount & readonly costPrice', async () => {
    const adminStore = useAdminStore()
    const updateProdSpy = vi.spyOn(adminStore, 'updateProduct').mockResolvedValue({} as any)

    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    await wrapper.find('[data-test="catalog-v2-row-group:grp_parent"]').trigger('click')
    await flushPromises()
    await wrapper.find('[data-test="catalog-v2-row-group:grp_leaf"]').trigger('click')
    await flushPromises()

    // Initially onlyStock=true hides prod_0, and zero-stock chip reports 1 hidden
    expect(wrapper.find('[data-test="catalog-v2-item-prod_1"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-item-prod_0"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="catalog-v2-toggle-zero"]').text()).toContain('Скрыто с нулём: 1')

    // Click "Сначала меньше (0 → ∞)" -> reveals 0-stock items with sort=total_asc, keeps global onlyStock checked
    fetchMock.mockClear()
    await wrapper.find('[data-test="catalog-v2-sort-total-asc"]').trigger('click')
    await flushPromises()

    const itemsCalls = fetchMock.mock.calls.filter(([u]) => typeof u === 'string' && u.startsWith('/api/admin/catalog-v2/items'))
    expect(itemsCalls.length).toBeGreaterThan(0)
    const lastUrl = String(itemsCalls[itemsCalls.length - 1][0])
    expect(lastUrl).toContain('sort=total_asc')
    expect(lastUrl).not.toContain('onlyStock=true')

    const globalOnlyStock = wrapper.find('[data-test="catalog-v2-only-stock-input"]')
    expect((globalOnlyStock.element as HTMLInputElement).checked).toBe(true)

    const zeroRow = wrapper.find('[data-test="catalog-v2-item-prod_0"]')
    expect(zeroRow.exists()).toBe(true)
    expect(zeroRow.classes()).toContain('is-zero')

    // Individual % discount button opens CatalogV2DiscountModal and submits to bulk/discount
    await wrapper.find('[data-test="catalog-v2-item-discount-prod_1"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-discount-modal"]').exists()).toBe(true)
    await wrapper.find('[data-test="catalog-v2-discount-price-input"]').setValue('11.5')
    await wrapper.find('[data-test="catalog-v2-discount-modal"]').trigger('submit.prevent')
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/catalog-v2/bulk/discount',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({ price: 11.5 }),
      }),
    )

    // Clicking product title opens CatalogV2ProductModal with readonly costPrice and does not send costPrice on save
    await wrapper.find('[data-test="catalog-v2-item-prod_1"] b').trigger('click')
    await flushPromises()
    const costInput = wrapper.find('[data-test="catalog-v2-product-cost-input"]')
    expect(costInput.exists()).toBe(true)
    expect(costInput.attributes('readonly')).toBeDefined()

    await wrapper.find('form').trigger('submit.prevent')
    await flushPromises()
    expect(updateProdSpy).toHaveBeenCalledTimes(1)
    const prodPatch = updateProdSpy.mock.calls[0][1] as Record<string, unknown>
    expect('costPrice' in prodPatch).toBe(false)
  })

  it('opens Rest tab (v28) from first sidebar route, filters cards/search/sort, calculates purchase plan, updates draft, thresholds & global settings', async () => {
    const customTree = JSON.parse(JSON.stringify(mockTree))
    // Add a recent zero-stock lineup (age 4d) and an old hidden zero-stock lineup (age 20d)
    customTree.groups.push(
      {
        ...customTree.groups.find((g: any) => g.id === 'grp_third'),
        id: 'grp_zero_recent',
        name: 'RECENT ZERO',
        slug: 'recent-zero',
        totalProductCount: 2,
        totalPositionCount: 2,
        totalRetailStock: 0,
        totalWarehouseStock: 0,
        totalStock: 0,
        inStockCount: 0,
        dailySalesRate: 0,
        restDaysLeft: 0,
        emptyAgeDays: 4,
        restMovePositionCount: 0,
        restSearchText: 'клубника банан',
      },
      {
        ...customTree.groups.find((g: any) => g.id === 'grp_third'),
        id: 'grp_zero_hidden',
        name: 'OLD HIDDEN',
        slug: 'old-hidden',
        totalProductCount: 2,
        totalPositionCount: 2,
        totalRetailStock: 0,
        totalWarehouseStock: 0,
        totalStock: 0,
        inStockCount: 0,
        dailySalesRate: 0,
        restDaysLeft: 0,
        emptyAgeDays: 20,
        restMovePositionCount: 0,
        restSearchText: 'дыня',
      },
    )

    const customItems = [
      { ...mockItems[0], retailStock: 1, warehouseStock: 12, totalStock: 13 },
      { ...mockItems[1] },
    ]

    fetchMock.mockImplementation((url: string, opts?: any) => {
      if (url === '/api/admin/catalog-v2/tree') return Promise.resolve(JSON.parse(JSON.stringify(customTree)))
      if (url.startsWith('/api/admin/catalog-v2/items')) {
        return Promise.resolve({
          items: customItems,
          stats: { totalStock: 13, retailStock: 1, warehouseStock: 12, inStockCount: 1, totalPositions: 2, zeroStockCount: 1 },
          matchedNodes: [],
          pagination: { page: 1, limit: 500, total: customItems.length, totalPages: 1, hasMore: false },
        })
      }
      if (url === '/api/admin/catalog-v2/rest-settings') {
        return Promise.resolve({ ...customTree.restSettings, ...(opts?.body || {}) })
      }
      if (url.includes('/rest-thresholds')) {
        return Promise.resolve({ ok: true, ...(opts?.body || {}) })
      }
      return Promise.resolve({ ok: true })
    })

    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    // Initial landing stays on first category ("Жидкости"), while "Остатки" is the first top route
    expect(wrapper.find('[data-test="catalog-v2-rest"]').exists()).toBe(false)
    const routes = wrapper.findAll('[data-test="catalog-v2-routes"] > button')
    expect(routes[0].attributes('data-test')).toBe('catalog-v2-route-rest')

    // Click "Остатки"
    await wrapper.find('[data-test="catalog-v2-route-rest"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-rest"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-create-btn"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="catalog-v2-only-stock"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="catalog-v2-search"]').attributes('placeholder')).toBe('Найти линейку или вкус')

    // Verify 4 dark cards counts:
    // Soon: grp_third (8 days <= 14, not buy) -> 1
    // Buy: grp_leaf (3.4 days <= 4 & 17 < 20) -> 1
    // Move: grp_leaf (restMovePositionCount = 1) -> 1
    // Zero: grp_zero_recent (age 4 < 15) -> 1 (grp_zero_hidden age 20 is hidden!)
    expect(wrapper.find('[data-test="catalog-v2-rest-card-soon"]').text()).toContain('1')
    expect(wrapper.find('[data-test="catalog-v2-rest-card-buy"]').text()).toContain('1')
    expect(wrapper.find('[data-test="catalog-v2-rest-card-move"]').text()).toContain('1')
    expect(wrapper.find('[data-test="catalog-v2-rest-card-zero"]').text()).toContain('1')

    // Switch to "Закончились" -> shows grp_zero_recent and collapsible "Скрытые · 1" containing grp_zero_hidden
    await wrapper.find('[data-test="catalog-v2-rest-card-zero"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-rest-row-grp_zero_recent"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-rest-hidden-details"]').text()).toContain('Скрытые · 1')
    expect(wrapper.find('[data-test="catalog-v2-rest-hidden-row-grp_zero_hidden"]').exists()).toBe(true)

    // Toggle back to all via "Показать все линейки" and search by flavor ("манго")
    await wrapper.find('[data-test="catalog-v2-rest-all-btn"]').trigger('click')
    await flushPromises()
    await wrapper.find('[data-test="catalog-v2-search"]').setValue('манго')
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-rest-row-grp_third"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-rest-row-grp_leaf"]').exists()).toBe(false)

    // Clear search, switch to "Закупить", open grp_leaf detail modal
    await wrapper.find('[data-test="catalog-v2-search"]').setValue('')
    await wrapper.find('[data-test="catalog-v2-rest-card-buy"]').trigger('click')
    await flushPromises()
    await wrapper.find('[data-test="catalog-v2-rest-row-grp_leaf"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-rest-detail-modal"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-rest-detail-alert"]').text()).toContain('Ниже минимума')

    // Purchase calculator: dailyRate=5, totalStock=17, default 14d -> ceil(14*5)-17 = 53 шт.
    expect(wrapper.find('[data-test="catalog-v2-rest-calc-output"]').text()).toContain('Докупить 53 шт.')

    // Switch calculator to custom 10 days -> ceil(10*5)-17 = 33 шт.
    await wrapper.find('[data-test="catalog-v2-rest-calc-select"]').setValue('custom')
    await wrapper.find('[data-test="catalog-v2-rest-calc-custom"]').setValue(10)
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-rest-calc-output"]').text()).toContain('Докупить 33 шт.')

    // Add calculated qty to buying draft
    await wrapper.find('[data-test="catalog-v2-rest-add-draft"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-rest-draft-pill"]').text()).toContain('33 шт.')

    // Quick move button appears for prod_1 (retail=1 <= 1, warehouse=12 > 0)
    expect(wrapper.find('[data-test="catalog-v2-rest-move-prod_1"]').exists()).toBe(true)

    // Save per-lineup notification thresholds
    await wrapper.find('[data-test="catalog-v2-rest-threshold-days"]').setValue(6)
    await wrapper.find('[data-test="catalog-v2-rest-threshold-pct"]').setValue(60)
    await wrapper.find('[data-test="catalog-v2-rest-threshold-min"]').setValue(30)
    await wrapper.find('[data-test="catalog-v2-rest-thresholds-details"] form').trigger('submit.prevent')
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/catalog-v2/groups/grp_leaf/rest-thresholds',
      expect.objectContaining({
        method: 'PATCH',
        body: { restDaysLimit: 6, restVariantsPct: 60, minStockThreshold: 30 },
      }),
    )

    // Close detail modal and open global Rest settings modal
    await wrapper.find('[data-test="catalog-v2-rest-detail-done"]').trigger('click')
    await flushPromises()

    await wrapper.find('[data-test="catalog-v2-rest-settings-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-rest-settings-form"]').exists()).toBe(true)

    await wrapper.find('[data-test="catalog-v2-rest-window-14"]').trigger('click')
    await wrapper.find('[data-test="catalog-v2-rest-source-pos"]').setValue(true)
    await wrapper.find('[data-test="catalog-v2-rest-move-max"]').setValue(2)
    await wrapper.find('[data-test="catalog-v2-rest-settings-form"]').trigger('submit.prevent')
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/catalog-v2/rest-settings',
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          salesWindowDays: 14,
          salesSource: 'pos_only',
          moveRetailMax: 2,
        }),
      }),
    )
  })
})

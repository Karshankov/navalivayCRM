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
      isNew: false,
      newSince: null,
      newUntil: null,
      newDaysTotal: null,
      newDaysLeft: null,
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
  significanceMarks: [],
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
    discount: null,
    groupDiscount: null,
  },
]

describe('AdminCatalogV2', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const adminStore = useAdminStore()
    adminStore.token = 'test-token'
    fetchMock.mockReset()
    fetchMock.mockImplementation((url: string, opts?: any) => {
      if (url === '/api/admin/catalog-v2/tree') {
        return Promise.resolve(mockTree)
      }
      if (url.startsWith('/api/admin/catalog-v2/items')) {
        return Promise.resolve({
          items: mockItems,
          stats: { totalStock: 17, retailStock: 5, warehouseStock: 12, inStockCount: 1, totalPositions: 1 },
          matchedNodes: [],
          pagination: { page: 1, limit: 500, total: 1, totalPages: 1, hasMore: false },
        })
      }
      if (url === '/api/admin/catalog-v2/bulk/price') {
        return Promise.resolve({ ok: true, updatedCount: 1, priceRub: opts?.body?.priceRub ?? 18 })
      }
      return Promise.resolve({ ok: true })
    })
  })

  it('opens parent lineup with expanded flavors immediately and allows bulk price update', async () => {
    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    // Left tree renders photo thumbnails for lineups
    expect(wrapper.find('[data-test="catalog-v2-tree-photo-grp_parent"] img').attributes('src')).toBe('/uploads/podonki.webp')

    // Clicking parent lineup PODONKI immediately shows expanded flavors grouped by child lineup
    await wrapper.find('[data-test="catalog-v2-row-group:grp_parent"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-grouped-products"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-group-section-grp_leaf"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="catalog-v2-item-prod_1"]').exists()).toBe(true)

    const checkbox = wrapper.find('[data-test="catalog-v2-item-prod_1"] input[type="checkbox"]')
    await checkbox.setValue(true)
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

  it('opens inline drag-and-drop reorder mode without a modal and saves order', async () => {
    const adminStore = useAdminStore()
    const reorderSpy = vi.spyOn(adminStore, 'reorderCategoryGroups').mockResolvedValue()

    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    await wrapper.find('[data-test="catalog-v2-inline-order-btn"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-reorder-bar"]').exists()).toBe(true)
    await wrapper.find('[data-test="catalog-v2-save-order"]').trigger('click')
    await flushPromises()

    expect(reorderSpy).toHaveBeenCalledWith([
      { id: 'grp_parent', order: 0 },
      { id: 'grp_other', order: 1 },
    ])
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

    await wrapper.find('[data-test="catalog-v2-save-order"]').trigger('click')
    await flushPromises()

    expect(reorderSpy).toHaveBeenCalledWith([
      { id: 'grp_parent', order: 0 },
      { id: 'grp_other', order: 1 },
    ])
  })

  it('starts child lineup reorder inside parent lineup from its header menu', async () => {
    const adminStore = useAdminStore()
    const reorderSpy = vi.spyOn(adminStore, 'reorderCategoryGroups').mockResolvedValue()

    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    await wrapper.find('[data-test="catalog-v2-row-group:grp_parent"]').trigger('click')
    await flushPromises()

    await wrapper.find('button[aria-label="Меню раздела"]').trigger('click')
    await flushPromises()

    await wrapper.find('[data-test="catalog-v2-menu-order-lineups"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="catalog-v2-reorder-bar"]').exists()).toBe(true)
    await wrapper.find('[data-test="catalog-v2-save-order"]').trigger('click')
    await flushPromises()

    expect(reorderSpy).toHaveBeenCalledWith([
      { id: 'grp_leaf', order: 0 },
      { id: 'grp_leaf_2', order: 1 },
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
})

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
      hasCoverImage: false,
      displayMode: 'liquid',
      storefrontFiltersProfile: 'liquids',
      posPublication: null,
      crossSellCount: 1,
      childGroupCount: 1,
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
      hasCoverImage: false,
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
      childGroupCount: 1,
      hasChildren: true,
    },
    {
      id: 'grp_leaf',
      categoryId: 'cat_liq',
      slug: 'podonki-podgon',
      name: 'PODONKI PODGON',
      order: 0,
      parentId: 'grp_parent',
      hasCoverImage: true,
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
  ],
  summary: {
    categoriesCount: 1,
    groupsCount: 2,
    totalProductCount: 2,
    totalPositionCount: 2,
    totalRetailStock: 5,
    totalWarehouseStock: 12,
    totalStock: 17,
    inStockCount: 2,
  },
  incompleteGroups: [
    {
      id: 'grp_leaf',
      name: 'PODONKI PODGON',
      slug: 'podonki-podgon',
      categoryId: 'cat_liq',
      categoryName: 'Жидкости',
      hasCoverImage: true,
      productCount: 2,
      missingFields: ['wholesale'],
      missingWholesaleTiers: ['50'],
      wholesaleFilledCount: 1,
      wholesaleTotalCount: 2,
      waivers: { description: false, min_stock: false, wholesale: false, strength_tier: false },
    },
  ],
  incompleteSummary: { hasAny: true, count: 1 },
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
        const isSearch = url.includes('search=')
        return Promise.resolve({
          items: mockItems,
          stats: { totalStock: 17, retailStock: 5, warehouseStock: 12, inStockCount: 1, totalPositions: 1 },
          matchedNodes: isSearch
            ? [{ nodeType: 'group', id: 'grp_leaf', name: 'PODONKI PODGON', categoryId: 'cat_liq', parentId: 'grp_parent', hasCoverImage: false, totalStock: 17, childGroupCount: 0, totalProductCount: 2, hasChildren: false }]
            : [],
          pagination: { page: 1, limit: 100, total: 1, totalPages: 1, hasMore: false },
        })
      }
      if (url === '/api/admin/catalog-v2/bulk/price') {
        return Promise.resolve({ ok: true, updatedCount: 1, priceRub: opts?.body?.priceRub ?? 18 })
      }
      return Promise.resolve({ ok: true })
    })
  })

  it('renders tree, breadcrumbs, stats, and navigates to leaf lineup with bulk price action', async () => {
    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('Каталог 2.0')
    expect(wrapper.find('[data-test="catalog-v2-stats"]').text()).toContain('17')
    expect(wrapper.find('[data-test="catalog-v2-row-group:grp_parent"]').exists()).toBe(true)

    // Drill down into parent -> leaf
    await wrapper.find('[data-test="catalog-v2-row-group:grp_parent"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-breadcrumbs"]').text()).toContain('PODONKI')

    await wrapper.find('[data-test="catalog-v2-row-group:grp_leaf"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="catalog-v2-item-prod_1"]').exists()).toBe(true)

    // Select item and run bulk price update
    const checkbox = wrapper.find('[data-test="catalog-v2-item-prod_1"] input[type="checkbox"]')
    await checkbox.setValue(true)
    expect(wrapper.find('[data-test="catalog-v2-bulk-bar"]').exists()).toBe(true)

    await wrapper.find('[data-test="catalog-v2-bulk-price"]').trigger('click')
    await flushPromises()
    await wrapper.find('form').trigger('submit.prevent')
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/catalog-v2/bulk/price',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('does not overwrite existing coverImage when saving group settings without cover changes', async () => {
    const adminStore = useAdminStore()
    vi.spyOn(adminStore, 'fetchCategoryGroupImage').mockResolvedValue('data:image/png;base64,abc')
    const updateSpy = vi.spyOn(adminStore, 'updateCategoryGroup').mockResolvedValue({} as any)

    const wrapper = mount(AdminCatalogV2, {
      global: { stubs: { Teleport: true } },
    })
    await flushPromises()

    await wrapper.find('[data-test="catalog-v2-tree-group-grp_parent"]').trigger('click')
    await flushPromises()
    await wrapper.find('[data-test="catalog-v2-tree-group-grp_leaf"]').trigger('click')
    await flushPromises()

    await wrapper.find('[data-test="catalog-v2-node-settings-btn"]').trigger('click')
    await flushPromises()

    const forms = wrapper.findAll('form')
    await forms[forms.length - 1].trigger('submit.prevent')
    await flushPromises()

    expect(updateSpy).toHaveBeenCalledTimes(1)
    const payload = updateSpy.mock.calls[0][1] as Record<string, unknown>
    expect('coverImage' in payload).toBe(false)
  })
})

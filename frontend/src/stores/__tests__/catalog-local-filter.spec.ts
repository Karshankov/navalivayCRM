import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useCatalogStore } from '../catalog'

describe('catalog store local filtering without network', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('setActiveCategory, setActiveGroup, setSortBy, and searchProducts filter allProducts locally with zero fetch calls', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const store = useCatalogStore()

    store.categories = [
      { id: 'c1', slug: 'liquids', name: 'Жидкости', order: 1, productCount: 2, groups: [] },
      { id: 'c2', slug: 'snus', name: 'Снюс', order: 2, productCount: 1, groups: [] },
    ]
    store.allProducts = [
      { id: 'p1', categoryId: 'c1', groupId: 'g1', groupSlug: 'podonki', groupName: 'PODONKI', title: 'Яблоко', priceRub: 20, description: '', images: [], createdAt: '' },
      { id: 'p2', categoryId: 'c1', groupId: 'g2', groupSlug: 'catswill', groupName: 'CATSWILL', title: 'Манго', priceRub: 15, description: '', images: [], createdAt: '' },
      { id: 'p3', categoryId: 'c2', groupId: 'g3', groupSlug: 'corvus', groupName: 'CORVUS', title: 'Мята', priceRub: 25, description: '', images: [], createdAt: '' },
    ]

    await store.setActiveCategory('liquids')
    expect(store.products.map(p => p.id)).toEqual(['p2', 'p1'])

    await store.setSortBy('price_desc')
    expect(store.products.map(p => p.id)).toEqual(['p1', 'p2'])

    await store.setActiveGroup('podonki')
    expect(store.products.map(p => p.id)).toEqual(['p1'])

    await store.setActiveCategory(null)
    await store.searchProducts('мята')
    expect(store.products.map(p => p.id)).toEqual(['p3'])

    store.clearSearch()
    expect(store.products.length).toBe(3)

    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })
})

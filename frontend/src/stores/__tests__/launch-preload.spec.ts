import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useCatalogStore } from '@/stores/catalog'
import { CustomerProfileHttpError, useUserStore } from '@/stores/user'

const cacheKey = 'navalivay_catalog_v1:__retail__'
const products = { products: [], total: 0, hasMore: false }

function stubCatalog(unavailable?: (url: string) => boolean) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (unavailable?.(url)) return new Response(null, { status: 503 })
    if (url === '/api/catalog/version') return Response.json({ revision: 'new' })
    if (url === '/api/categories') return Response.json([])
    if (url.startsWith('/api/products?')) return Response.json(products)
    throw new Error('Unexpected request: ' + url)
  }))
}

describe('preload during customer launch', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it.each(['/api/categories', '/api/products?limit=20', '/api/products?limit=1000'])('rejects a partial catalog when %s is unavailable', async (path) => {
    localStorage.setItem(cacheKey, JSON.stringify({ revision: 'old', categories: [], allProducts: [] }))
    stubCatalog(url => url.startsWith(path))
    const store = useCatalogStore()
    await expect(store.initialize({ strict: true })).rejects.toThrow()
    expect(store.offline).toBe(true)
    expect(JSON.parse(localStorage.getItem(cacheKey) || '').revision).toBe('old')
  })

  it.each([false, true])('rejects unavailable revision with cached catalog = %s', async (hasCache) => {
    if (hasCache) localStorage.setItem(cacheKey, JSON.stringify({ revision: 'old', categories: [], allProducts: [] }))
    stubCatalog(() => true)
    const store = useCatalogStore()
    await expect(store.initialize({ strict: true })).rejects.toThrow('Catalog revision unavailable')
    expect(store.offline).toBe(true)
  })

  it('accepts a valid empty catalog', async () => {
    stubCatalog()
    const store = useCatalogStore()
    await expect(store.initialize({ strict: true })).resolves.toBeUndefined()
    expect(store.offline).toBe(false)
    expect(store.allProducts).toEqual([])
  })

  it('passes through server block status and reason without using a local profile', async () => {
    const block = { error: 'customer_blocked', block: { reason: 'Корневой тест', block_until: null } }
    const fetchProfile = vi.fn(async () => Response.json(block, { status: 403 }))
    vi.stubGlobal('fetch', fetchProfile)
    const signal = new AbortController().signal
    const store = useUserStore()
    const request = store.fetchProfile('42', { strict: true, signal })
    await expect(request).rejects.toBeInstanceOf(CustomerProfileHttpError)
    await expect(request).rejects.toMatchObject({ status: 403, body: block })
    expect(fetchProfile).toHaveBeenCalledWith('/api/customer/me?telegram_id=42', expect.objectContaining({ signal }))
    expect(store.profile).toBeNull()
  })
})

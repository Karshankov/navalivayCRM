import type { Category, Product } from '@/stores/catalog'

const HOME_CRITICAL_IMAGES = [
  '/shortcuts/assortment-art.png',
  '/shortcuts/favorites-art.png',
  '/shortcuts/cashback-coin.png',
  '/shortcuts/reviews-art.png',
  '/shortcuts/reviews-coin.png',
]

let chunksPrefetchPromise: Promise<void> | null = null
const preloadedImages = new Set<string>()
let idlePreloadScheduled = false

/**
 * Prefetch all customer storefront view chunks during the launch screen.
 * Admin/CRM chunks are intentionally excluded.
 */
export function prefetchStorefrontChunks(): Promise<void> {
  if (import.meta.env.MODE === 'test') return Promise.resolve()
  if (chunksPrefetchPromise) return chunksPrefetchPromise

  const loaders = [
    () => import('@/views/HomeView.vue'),
    () => import('@/views/CategoryView.vue'),
    () => import('@/views/ProductView.vue'),
    () => import('@/views/CheckoutView.vue'),
    () => import('@/views/MyOrderView.vue'),
    () => import('@/views/FavoritesView.vue'),
    () => import('@/views/ProfileView.vue'),
    () => import('@/views/OrderHistoryView.vue'),
    () => import('@/views/OrderDetailView.vue'),
    () => import('@/views/CardRulesView.vue'),
  ]

  chunksPrefetchPromise = Promise.allSettled(loaders.map((load) => load())).then(() => undefined)
  return chunksPrefetchPromise
}

function preloadSingleImage(url: string): Promise<void> {
  if (!url || preloadedImages.has(url) || typeof Image === 'undefined') {
    return Promise.resolve()
  }
  preloadedImages.add(url)

  return new Promise<void>((resolve) => {
    const img = new Image()
    img.decoding = 'async'
    const done = () => resolve()
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(done)
      } else {
        done()
      }
    }
    img.onerror = done
    img.src = url
  })
}

async function preloadImageQueue(urls: string[], concurrency = 4): Promise<void> {
  const unique = urls.filter((u) => Boolean(u) && !preloadedImages.has(u))
  if (!unique.length) return

  let idx = 0
  const workers = Array.from({ length: Math.min(concurrency, unique.length) }, async () => {
    while (idx < unique.length) {
      const current = unique[idx++]
      await preloadSingleImage(current)
    }
  })
  await Promise.allSettled(workers)
}

/**
 * Preload and decode Home screen static art plus first visible category/group covers.
 */
export function preloadCriticalStorefrontImages(categories: Category[]): Promise<void> {
  const urls: string[] = [...HOME_CRITICAL_IMAGES]

  const firstCategory = categories.find((c) => c.slug === 'zhidkosti') || categories[0]
  if (firstCategory?.coverImage) {
    urls.push(firstCategory.coverImage)
  }
  if (firstCategory?.groups?.length) {
    for (const group of firstCategory.groups.slice(0, 8)) {
      if (group.coverImage) {
        urls.push(group.coverImage)
      }
    }
  }

  return preloadImageQueue(urls, 4)
}

/**
 * Schedule idle background preloading of product thumbnails (capped at 40) after entering storefront.
 */
export function scheduleIdleProductImagesPreload(products: Product[] | undefined, limit = 40): void {
  if (idlePreloadScheduled || typeof window === 'undefined' || !Array.isArray(products) || !products.length) return
  idlePreloadScheduled = true

  const urls: string[] = []
  for (const product of products) {
    if (urls.length >= limit) break
    const img = product.images?.[0]
    if (img && !preloadedImages.has(img)) {
      urls.push(img)
    }
  }
  if (!urls.length) return

  const run = () => {
    void preloadImageQueue(urls, 3)
  }

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 2500 })
  } else {
    window.setTimeout(run, 800)
  }
}

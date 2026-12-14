import type { Category, Product } from '@/stores/catalog'
import { withTelegramAuthHeaders } from '@/utils/telegramAuth'
import { setPreloadedTopSales } from '@/composables/useCategoryFilters'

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
let secondaryDataPreloaded = false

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

const MAX_DECODED_IMAGE_POOL = 250
const decodedImagePool = new Map<string, HTMLImageElement>()

export function getDecodedImageDimensions(url: string | null | undefined): { width: number; height: number } | null {
  if (!url) return null
  const img = decodedImagePool.get(url)
  if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
    return { width: img.naturalWidth, height: img.naturalHeight }
  }
  return null
}

function retainDecodedImage(url: string, img: HTMLImageElement) {
  if (!url || !img.naturalWidth) return
  if (!decodedImagePool.has(url) && decodedImagePool.size >= MAX_DECODED_IMAGE_POOL) {
    const oldestKey = decodedImagePool.keys().next().value
    if (oldestKey) decodedImagePool.delete(oldestKey)
  }
  decodedImagePool.set(url, img)
}

function preloadSingleImage(url: string): Promise<void> {
  if (!url || preloadedImages.has(url) || typeof Image === 'undefined') {
    return Promise.resolve()
  }
  preloadedImages.add(url)

  return new Promise<void>((resolve) => {
    const img = new Image()
    img.decoding = 'async'
    const done = () => {
      if (img.complete && img.naturalWidth > 0) {
        retainDecodedImage(url, img)
      }
      resolve()
    }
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
 * Preload and decode Home screen static art plus ALL category and group covers.
 * Prioritizes the first visible category ("Жидкости") before remaining categories.
 */
export function preloadCriticalStorefrontImages(categories: Category[]): Promise<void> {
  const urls: string[] = [...HOME_CRITICAL_IMAGES]

  const orderedCategories = [...categories].sort((a, b) => {
    if (a.slug === 'zhidkosti') return -1
    if (b.slug === 'zhidkosti') return 1
    return (a.order ?? 0) - (b.order ?? 0)
  })

  for (const cat of orderedCategories) {
    if (cat?.coverImage) {
      urls.push(cat.coverImage)
    }
    if (cat?.groups?.length) {
      for (const group of cat.groups) {
        if (group.coverImage) {
          urls.push(group.coverImage)
        }
      }
    }
  }

  return preloadImageQueue(urls, 8)
}

/**
 * Warm up secondary screen data (favorites, top-sales filters, agreements, cashback, card status)
 * during RezonanceLaunch so switching to Favorites/Categories/Checkout feels instant.
 */
export function preloadSecondaryScreenData(
  categories: Category[],
  favoritesStore?: { isLoaded?: boolean; fetchFavorites?: () => Promise<boolean> },
): void {
  if (import.meta.env.MODE === 'test' || secondaryDataPreloaded || typeof window === 'undefined') {
    return
  }
  secondaryDataPreloaded = true

  if (favoritesStore && !favoritesStore.isLoaded && typeof favoritesStore.fetchFavorites === 'function') {
    void favoritesStore.fetchFavorites().catch(() => {})
  }

  // Warm top-sales cache for categories that expose storefront filters.
  for (const cat of categories) {
    if (!cat?.id) continue
    if (cat.storefrontFiltersProfile && cat.storefrontFiltersProfile !== 'none') {
      void fetch(`/api/top-sales-groups?category=${encodeURIComponent(cat.id)}&limit=5`, {
        credentials: 'include',
        headers: withTelegramAuthHeaders(),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (Array.isArray(data?.items)) {
            setPreloadedTopSales(
              cat.id,
              5,
              data.items.map((row: Record<string, unknown>) => ({
                groupId: String(row.groupId),
                rank: Number(row.rank ?? 0),
                groupName: typeof row.groupName === 'string' ? row.groupName : undefined,
              })),
            )
          }
        })
        .catch(() => {})
    }
  }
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

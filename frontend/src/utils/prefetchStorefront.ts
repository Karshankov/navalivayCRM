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

let essentialChunksPromise: Promise<void> | null = null
let remainingChunksStarted = false
const preloadedImages = new Set<string>()
const preloadedCategories = new Set<string>()
let idlePreloadScheduled = false
let remainingCoversScheduled = false
let secondaryDataPreloaded = false

/**
 * Предзагрузка только 2 критичных чанков (Home + Category) на старте,
 * чтобы не конкурировать с анимацией загрузочного экрана за основной поток.
 */
export function prefetchEssentialStorefrontChunks(): Promise<void> {
  if (import.meta.env.MODE === 'test') return Promise.resolve()
  if (essentialChunksPromise) return essentialChunksPromise

  const loaders = [
    () => import('@/views/HomeView.vue'),
    () => import('@/views/CategoryView.vue'),
  ]

  essentialChunksPromise = Promise.allSettled(loaders.map((load) => load())).then(() => undefined)
  return essentialChunksPromise
}

/**
 * Поочерёдная фоновая догрузка остальных экранов витрины через requestIdleCallback
 * после завершения интро-анимации.
 */
export function prefetchRemainingStorefrontChunksIdle(): void {
  if (import.meta.env.MODE === 'test' || remainingChunksStarted || typeof window === 'undefined') {
    return
  }
  remainingChunksStarted = true

  const loaders = [
    () => import('@/views/ProductView.vue'),
    () => import('@/views/CheckoutView.vue'),
    () => import('@/views/MyOrderView.vue'),
    () => import('@/views/FavoritesView.vue'),
    () => import('@/views/ProfileView.vue'),
    () => import('@/views/OrderHistoryView.vue'),
    () => import('@/views/OrderDetailView.vue'),
    () => import('@/views/CardRulesView.vue'),
  ]

  let index = 0
  const loadNext = () => {
    if (index >= loaders.length) return
    const loader = loaders[index++]
    void loader()
      .catch(() => {})
      .finally(() => {
        scheduleIdle(loadNext, 2000)
      })
  }

  scheduleIdle(loadNext, 1200)
}

/**
 * Обратная совместимость: предзагрузка всех клиентских чанков.
 */
export function prefetchStorefrontChunks(): Promise<void> {
  return prefetchEssentialStorefrontChunks()
}

function scheduleIdle(cb: () => void, timeout = 2000): void {
  if (typeof window === 'undefined') return
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(() => cb(), { timeout })
  } else {
    window.setTimeout(cb, 120)
  }
}

const MAX_DECODED_IMAGE_POOL = 800
const decodedImagePool = new Map<string, HTMLImageElement>()

/**
 * Возвращает натуральные размеры уже декодированной картинки и обновляет её LRU-позицию.
 */
export function getDecodedImageDimensions(url: string | null | undefined): { width: number; height: number } | null {
  if (!url) return null
  const img = decodedImagePool.get(url)
  if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
    // LRU touch: переносим в конец Map
    decodedImagePool.delete(url)
    decodedImagePool.set(url, img)
    return { width: img.naturalWidth, height: img.naturalHeight }
  }
  return null
}

function retainDecodedImage(url: string, img: HTMLImageElement) {
  if (!url || !img.naturalWidth) return
  if (decodedImagePool.has(url)) {
    decodedImagePool.delete(url)
  } else if (decodedImagePool.size >= MAX_DECODED_IMAGE_POOL) {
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
 * Возвращает оптимальный URL картинки товара для списка вкусов (предпочитает 160px превью).
 */
export function getPreferredProductThumb(product: Product): string | null {
  if (product.hasVariants && product.variants?.length) {
    const v0 = product.variants[0]
    if (v0.thumb) return v0.thumb
    if (v0.images?.[0]) return v0.images[0]
  }
  if (product.thumb) return product.thumb
  if (product.images?.[0]) return product.images[0]
  return null
}

function sortCategoriesPrimaryFirst(categories: Category[]): Category[] {
  return [...categories].sort((a, b) => {
    if (a.slug === 'zhidkosti') return -1
    if (b.slug === 'zhidkosti') return 1
    return (a.order ?? 0) - (b.order ?? 0)
  })
}

function collectCategoryCovers(cat: Category): string[] {
  const urls: string[] = []
  if (cat?.coverImage) urls.push(cat.coverImage)
  if (cat?.groups?.length) {
    for (const group of cat.groups) {
      if (group.coverImage) urls.push(group.coverImage)
    }
  }
  return urls
}

/**
 * Предзагрузка критичных картинок во время launch screen:
 * только статический арт главной + обложки первой категории («Жидкости») в 2 потока,
 * чтобы не перегружать основной поток во время SVG-интро.
 */
export function preloadCriticalStorefrontImages(
  categories: Category[],
  extraUrls: string[] = [],
): Promise<void> {
  const urls: string[] = [...HOME_CRITICAL_IMAGES, ...extraUrls.filter(Boolean)]
  const ordered = sortCategoriesPrimaryFirst(categories)
  if (ordered[0]) {
    urls.push(...collectCategoryCovers(ordered[0]))
  }
  return preloadImageQueue(urls, 2)
}

/**
 * Фоновая догрузка обложек остальных категорий после входа в приложение.
 */
export function preloadRemainingCoversIdle(categories: Category[]): void {
  if (remainingCoversScheduled || typeof window === 'undefined' || !categories.length) return
  remainingCoversScheduled = true

  const ordered = sortCategoriesPrimaryFirst(categories)
  const urls: string[] = []
  for (let i = 1; i < ordered.length; i++) {
    urls.push(...collectCategoryCovers(ordered[i]))
  }
  if (!urls.length) return

  scheduleIdle(() => {
    void preloadImageQueue(urls, 4)
  }, 1500)
}

/**
 * Приоритетная предзагрузка конкретного списка URL картинок (например, обложки и превью текущего шага лота).
 */
export function preloadImageUrlsPriority(urls: Array<string | null | undefined>, concurrency = 6): void {
  if (typeof window === 'undefined' || !Array.isArray(urls) || !urls.length) return
  const clean = urls.filter((u): u is string => typeof u === 'string' && u.length > 0 && !preloadedImages.has(u))
  if (!clean.length) return
  void preloadImageQueue(clean, concurrency)
}

/**
 * Приоритетный прогрев фото конкретной линейки на pointerdown (80-150 мс до click).
 */
export function warmGroupImages(products: Product[] | undefined): void {
  if (typeof window === 'undefined' || !Array.isArray(products) || !products.length) return
  const urls: string[] = []
  for (const product of products) {
    const url = getPreferredProductThumb(product)
    if (url && !preloadedImages.has(url)) {
      urls.push(url)
    }
  }
  if (!urls.length) return
  void preloadImageQueue(urls, 6)
}

/**
 * Загружает и декодирует превью всех товаров выбранной категории (4 потока).
 */
export function preloadCategoryProductImages(
  products: Product[] | undefined,
  categoryKey?: string,
): void {
  if (typeof window === 'undefined' || !Array.isArray(products) || !products.length) return
  if (categoryKey && preloadedCategories.has(categoryKey)) return
  if (categoryKey) preloadedCategories.add(categoryKey)

  const urls: string[] = []
  for (const product of products) {
    const url = getPreferredProductThumb(product)
    if (url && !preloadedImages.has(url)) {
      urls.push(url)
    }
  }
  if (!urls.length) return

  scheduleIdle(() => {
    void preloadImageQueue(urls, 4)
  }, 600)
}

/**
 * Warm up secondary screen data (favorites, top-sales filters) after entering or on launch.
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
 * Фоновый прогрев превью товаров после входа на витрину (начиная с первой категории).
 */
export function scheduleIdleProductImagesPreload(
  products: Product[] | undefined,
  primaryCategoryId?: string | null,
  limit = 200,
): void {
  if (idlePreloadScheduled || typeof window === 'undefined' || !Array.isArray(products) || !products.length) return
  idlePreloadScheduled = true

  const ordered = primaryCategoryId
    ? [
        ...products.filter((p) => p.categoryId === primaryCategoryId),
        ...products.filter((p) => p.categoryId !== primaryCategoryId),
      ]
    : products

  const urls: string[] = []
  for (const product of ordered) {
    if (urls.length >= limit) break
    const img = getPreferredProductThumb(product)
    if (img && !preloadedImages.has(img)) {
      urls.push(img)
    }
  }
  if (!urls.length) return

  scheduleIdle(() => {
    void preloadImageQueue(urls, 4)
  }, 1500)
}

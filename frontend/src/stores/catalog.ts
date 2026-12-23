import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { useWholesaleStore } from './wholesale'
import { withTelegramAuthHeaders } from '@/utils/telegramAuth'
import { readCatalogIdb, writeCatalogIdb } from '@/utils/catalogCacheIdb'

type CatalogLoadOptions = { strict?: boolean; signal?: AbortSignal; knownRevision?: string | null }

/** Пометка значимости линейки: блок в карточке товара + сообщение после выдачи. */
export interface ProductMark {
  code: string
  title: string
  description: string | null
  /** Иконка пометки: загруженная картинка (data-URL WebP). */
  icon: string
  color: string
  detailTitle: string | null
  /** Признак, что есть текст «Подробнее» внутри мини-аппа. */
  detailBody: boolean
  detailButtonText: string | null
  detailUrl: string | null
}

export interface CategoryGroup {
  id: string
  slug: string
  name: string
  order: number
  mark?: ProductMark | null
  coverImage?: string | null
  /** Расположение обложки из CRM: множитель масштаба в процентах. */
  coverZoom?: number | null
  /** Сдвиг обложки вбок в процентах. */
  coverShift?: number | null
  /** Сдвиг обложки по вертикали в процентах. */
  coverOffsetY?: number | null
  /** Кадр настроен руками: автоподбор для линейки не применяется. */
  coverManual?: boolean | null
  hasCoverImage?: boolean
  productCount: number
  totalProductCount?: number
  parentId?: string | null
  badge?: string | null
  badgeColor?: string | null
  metaLabel?: string | null
  metaValue?: string | null
  strengthTier?: string | null
  isNew?: boolean
  newSince?: string | null
  reviewCount?: number
  reviewAverageRating?: number | null
  children?: CategoryGroup[]
}

export interface Category {
  id: string
  slug: string
  name: string
  order: number
  productCount: number
  coverImage?: string | null
  hasCoverImage?: boolean
  groups: CategoryGroup[]
  displayMode?: 'default' | 'liquid' | 'visual'
  storefrontFiltersProfile?: 'none' | 'liquids' | 'snus_plates'
}

export interface ProductLink {
  label?: string
  url: string
}

export interface ProductBadge {
  type: string | null
  label: string | null
  color: string | null
}

export interface ProductVariant {
  id?: string
  product_id?: string
  name: string
  colorCode?: string | null
  colorImage?: string | null
  colorDisplayMode?: 'color' | 'image'  // Режим отображения: цвет или картинка
  priceRub?: number | null
  /** Цена до скидки. Пусто означает, что скидки нет. */
  oldPriceRub?: number | null
  hasDiscount?: boolean
  stock?: number
  position?: number
  images: string[]
  thumb?: string | null
  isAvailable?: boolean
}

export interface Product {
  id: string
  categoryId: string
  groupId?: string | null
  groupSlug?: string | null
  groupName?: string | null
  title: string
  priceRub: number
  /** Цена до скидки. Пусто означает, что скидки нет. */
  oldPriceRub?: number | null
  hasDiscount?: boolean
  description: string
  images: string[]
  thumb?: string | null
  links?: ProductLink[]
  createdAt: string
  color?: string
  variant?: string
  strength?: string | null
  costPrice?: number
  stock?: number | null
  minStock?: number | null
  isAvailable?: boolean
  badges?: ProductBadge[]
  hasVariants?: boolean
  variants?: ProductVariant[]
  needsCategoryImage?: boolean // Флаг: нужно загрузить обложку категории
  isWholesale?: boolean
  wholesaleCode?: string | null
  wholesaleMinAmount?: number | null
  /** Минимум опта в позициях (ссылка клиента). */
  wholesaleMinQuantity?: number | null
  /** Товар не приближает корзину к оптовому минимуму (прямые товары — всегда). */
  excludedFromWholesaleMin?: boolean
  /** Товар привязан к кросс-селлу («Вдруг пригодится») — скрыт из обычного каталога, доступен в лотах. */
  isCrossSell?: boolean
  /** Пометка значимости линейки товара. */
  mark?: ProductMark | null
}

export type SortOption = 'price_asc' | 'price_desc' // | 'newest' | 'oldest'

export const useCatalogStore = defineStore('catalog', () => {
  // State
  const categories = ref<Category[]>([])
  const products = ref<Product[]>([])
  const allProducts = ref<Product[]>([]) // Store all products for category counts
  const currentProduct = ref<Product | null>(null)
  
  const activeCategory = ref<string | null>(null)
  const activeGroup = ref<string | null>(null)
  const sortBy = ref<SortOption>('price_asc')
  const searchQuery = ref('')
  const crossSellProducts = ref<Record<string, Product[]>>({})
  
  const isLoading = ref(false)
  const error = ref<string | null>(null)
  /** Сервер недоступен: первичная загрузка каталога упала —
   * App.vue показывает оффлайн-заглушку вместо контента. */
  const offline = ref(false)
  
  // Pagination
  const currentPage = ref(0)
  const itemsPerPage = ref(20)
  const hasMore = ref(true)
  const totalProducts = ref(0)

  /**
   * Полный список товаров: дедуп по ключу опта (розница vs code:secret).
   * Связка гонки с оптом: cart.loadFromStorage в setup WholesaleEntry до activateFromLink
   * может запустить fetch без заголовков опта; поколение fetchAllProductsLatestGen отбрасывает
   * ответ такого запроса, если уже стартовала более новая загрузка (например с оптом).
   */
  let fetchAllProductsLatestGen = 0
  const fetchAllProductsInFlight = new Map<string, Promise<void>>()

  // Кэш изображений категорий (categoryId -> base64 image)
  const categoryImageCache = ref<Map<string, string>>(new Map())
  // Кэш изображений групп (groupId -> base64 image)
  const groupImageCache = ref<Map<string, string>>(new Map())
  // Отслеживание загрузок в процессе
  const loadingCategoryImages = ref<Set<string>>(new Set())
  const loadingGroupImages = ref<Set<string>>(new Set())

  function getWholesaleHeaders(): Record<string, string> {
    const wholesaleStore = useWholesaleStore()
    return withTelegramAuthHeaders(wholesaleStore.buildHeaders()) as Record<string, string>
  }

  function createHttpError(message: string, status: number) {
    const err = new Error(message) as Error & { status?: number }
    err.status = status
    return err
  }

  function getAllProductsFetchKey(): string {
    const h = getWholesaleHeaders()
    const code = h['x-wholesale-code'] || ''
    const secret = h['x-wholesale-secret'] || ''
    return code && secret ? `${code}:${secret}` : '__retail__'
  }

  // Computed
  const filteredProducts = computed(() => {
    let filtered = products.value
    
    if (activeCategory.value) {
      const category = categories.value.find(c => c.slug === activeCategory.value)
      if (category) {
        filtered = filtered.filter(p => p.categoryId === category.id)
      }
    }

    if (activeGroup.value) {
      filtered = filtered.filter(p => p.groupSlug === activeGroup.value)
    }
    
    if (searchQuery.value) {
      const query = searchQuery.value.toLowerCase()
      filtered = filtered.filter(p => 
        p.title.toLowerCase().includes(query) || 
        p.description.toLowerCase().includes(query)
      )
    }
    
    return filtered
  })

  const categoriesWithProductCounts = computed(() => {
    return categories.value.map(category => ({
      ...category,
      productCount: allProducts.value.filter(p => p.categoryId === category.id).length
    }))
  })

  const activeCategoryName = computed(() => {
    if (!activeCategory.value) return 'Все товары'
    const category = categories.value.find(c => c.slug === activeCategory.value)
    return category?.name || 'Все товары'
  })

  const activeGroupName = computed(() => {
    if (!activeGroup.value) return null
    const category = categories.value.find(c => c.slug === activeCategory.value)
    const group = category?.groups.find(g => g.slug === activeGroup.value)
    return group?.name || null
  })

  // Helpers
  function delay(ms: number) { return new Promise(res => setTimeout(res, ms)) }
  async function waitForIdle(timeoutMs = 3000) {
    const start = Date.now()
    while (isLoading.value) {
      if (Date.now() - start > timeoutMs) break
      await delay(50)
    }
  }

  // Функция загрузки изображения категории с кэшированием
  async function fetchCategoryImage(categoryId: string): Promise<string | null> {
    // Новый API уже присылает короткий адрес обложки в списке категорий.
    // Старый JSON с base64 оставляем только запасным путём.
    const existingImage = getCategoryImage(categoryId)
    if (existingImage) {
      return existingImage
    }
    // Проверяем, не загружается ли уже
    if (loadingCategoryImages.value.has(categoryId)) {
      // Ждём завершения загрузки
      while (loadingCategoryImages.value.has(categoryId)) {
        await delay(50)
      }
      return categoryImageCache.value.get(categoryId) || null
    }
    
    try {
      loadingCategoryImages.value.add(categoryId)
      const response = await fetch(`/api/categories/${categoryId}/image`, {
        headers: withTelegramAuthHeaders(),
        credentials: 'include',
      })
      if (!response.ok) return null
      const data = await response.json()
      if (data.image) {
        categoryImageCache.value.set(categoryId, data.image)
        return data.image
      }
      return null
    } catch {
      return null
    } finally {
      loadingCategoryImages.value.delete(categoryId)
    }
  }

  // Функция загрузки изображения группы с кэшированием
  async function fetchGroupImage(groupId: string): Promise<string | null> {
    const existingImage = getGroupImage(groupId)
    if (existingImage) {
      return existingImage
    }
    if (loadingGroupImages.value.has(groupId)) {
      while (loadingGroupImages.value.has(groupId)) {
        await delay(50)
      }
      return groupImageCache.value.get(groupId) || null
    }
    
    try {
      loadingGroupImages.value.add(groupId)
      const response = await fetch(`/api/category-groups/${groupId}/image`, {
        headers: withTelegramAuthHeaders(),
        credentials: 'include',
      })
      if (!response.ok) return null
      const data = await response.json()
      if (data.image) {
        updateGroupCoverImage(groupId, data.image)
        return data.image
      }
      return null
    } catch {
      return null
    } finally {
      loadingGroupImages.value.delete(groupId)
    }
  }

  // Получить актуальное изображение категории (синхронно).
  // coverImage — основной путь, кэш нужен для старого API с base64.
  function getCategoryImage(categoryId: string): string | null {
    const normalizedId = String(categoryId)
    const categoryImage = categories.value.find(
      (category) => category.id === normalizedId,
    )?.coverImage
    return categoryImage || categoryImageCache.value.get(normalizedId) || null
  }

  // Получить актуальное изображение линейки (синхронно).
  function getGroupImage(groupId: string): string | null {
    const normalizedId = String(groupId)
    for (const category of categories.value) {
      const groupImage = category.groups.find(
        (group) => group.id === normalizedId,
      )?.coverImage
      if (groupImage) return groupImage
    }
    return groupImageCache.value.get(normalizedId) || null
  }

  function updateCategoryCoverImage(categoryId: string, image: string) {
    const categoryIndex = categories.value.findIndex(category => category.id === categoryId)
    if (categoryIndex === -1) return

    categories.value[categoryIndex] = {
      ...categories.value[categoryIndex],
      coverImage: image
    }
  }

  function updateGroupCoverImage(groupId: string, image: string) {
    groupImageCache.value.set(groupId, image)

    categories.value = categories.value.map((category) => {
      const groupIndex = category.groups.findIndex((group) => group.id === groupId)
      if (groupIndex === -1) {
        return category
      }

      const groups = [...category.groups]
      groups[groupIndex] = {
        ...groups[groupIndex],
        coverImage: image,
      }

      return {
        ...category,
        groups,
      }
    })
  }

  // Actions
  async function fetchCategories(options?: CatalogLoadOptions) {
    try {
      const response = await fetch('/api/categories', {
        headers: getWholesaleHeaders(),
        credentials: 'include',
        ...(options?.signal && { signal: options.signal }),
      })
      if (!response.ok) throw createHttpError('Failed to fetch categories', response.status)
      const data = await response.json()
      const mapped: Category[] = (data as any[]).map((cat) => ({
        id: String(cat.id),
        slug: cat.slug,
        name: cat.name,
        order: cat.order ?? 0,
        productCount: cat.productCount ?? 0,
        // Сервер присылает готовый адрес картинки, тянет её сам браузер.
        // Кэш остаётся запасным путём для старых ответов без адреса.
        coverImage: cat.coverImage ?? categoryImageCache.value.get(String(cat.id)) ?? null,
        hasCoverImage: cat.hasCoverImage ?? false,
        displayMode: (cat.displayMode ?? cat.display_mode ?? 'default') as 'default' | 'liquid' | 'visual',
        storefrontFiltersProfile: (cat.storefrontFiltersProfile ?? cat.storefront_filters_profile ?? 'none') as 'none' | 'liquids' | 'snus_plates',
        groups: Array.isArray(cat.groups)
          ? (cat.groups as any[]).map((group) => ({
              id: String(group.id),
              slug: group.slug,
              name: group.name,
              order: group.order ?? 0,
              coverImage: group.coverImage ?? groupImageCache.value.get(String(group.id)) ?? null,
              // Расположение обложки, подобранное в CRM. Без этих строк
              // поля терялись при нормализации ответа.
              coverZoom: group.coverZoom ?? group.cover_zoom ?? null,
              coverShift: group.coverShift ?? group.cover_shift ?? null,
              coverOffsetY: group.coverOffsetY ?? group.cover_offset_y ?? null,
              coverManual: group.coverManual ?? group.cover_manual ?? null,
              hasCoverImage: group.hasCoverImage ?? false,
              productCount: group.productCount ?? 0,
              totalProductCount: group.totalProductCount ?? group.productCount ?? 0,
              parentId: group.parentId ?? null,
              badge: group.badge ?? null,
              badgeColor: group.badgeColor ?? null,
              metaLabel: group.metaLabel ?? group.meta_label ?? null,
              metaValue: group.metaValue ?? group.meta_value ?? null,
              strengthTier: group.strengthTier ?? group.strength_tier ?? null,
              isNew: Boolean(group.isNew),
              newSince: group.newSince ?? null,
              // Пометка значимости линейки: блок в каталоге и карточке товара.
              mark: group.mark ?? null,
              reviewCount: typeof group.reviewCount === 'number' ? group.reviewCount : undefined,
              reviewAverageRating: group.reviewAverageRating ?? null,
            }))
          : []
      }))
      options?.signal?.throwIfAborted()
      categories.value = mapped.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      
      // Асинхронно загружаем изображения для категорий с hasCoverImage
      loadCategoryImages()
    } catch (err) {
      if (options?.strict) throw err
      error.value = err instanceof Error ? err.message : 'Unknown error'
      console.error('Error fetching categories:', err)
    }
  }

  // Загружаем только обложки категорий.
  // Обложки групп подгружаем точечно по текущей категории и раскрытым веткам,
  // чтобы не тормозить интерфейс десятками base64-картинок сразу.
  async function loadCategoryImages(categoryIds?: string[]) {
    const requestedIds = categoryIds?.length
      ? new Set(categoryIds.map(id => String(id)))
      : null
    const categoriesToLoad = categories.value.filter((category) => {
      if (!category.hasCoverImage || category.coverImage) return false
      return requestedIds ? requestedIds.has(category.id) : true
    })

    const batchSize = 2
    for (let i = 0; i < categoriesToLoad.length; i += batchSize) {
      const batch = categoriesToLoad.slice(i, i + batchSize)
      await Promise.all(batch.map(async (category) => {
        const image = await fetchCategoryImage(category.id)
        if (image) {
          updateCategoryCoverImage(category.id, image)
        }
      }))

      if (i + batchSize < categoriesToLoad.length) {
        await delay(16)
      }
    }
  }

  async function loadGroupImages(groupIds: string[]) {
    const requestedIds = Array.from(new Set(groupIds.map(id => String(id)).filter(id => id.length > 0)))
    if (!requestedIds.length) {
      return
    }

    const groupsToLoad = requestedIds.filter((groupId) => {
      if (groupImageCache.value.has(groupId) || loadingGroupImages.value.has(groupId)) {
        return false
      }

      return categories.value.some((category) =>
        category.groups.some((group) =>
          group.id === groupId && group.hasCoverImage && !group.coverImage
        )
      )
    })

    const batchSize = 2
    for (let i = 0; i < groupsToLoad.length; i += batchSize) {
      const batch = groupsToLoad.slice(i, i + batchSize)
      await Promise.all(batch.map(async (groupId) => {
        await fetchGroupImage(groupId)
      }))

      if (i + batchSize < groupsToLoad.length) {
        await delay(16)
      }
    }
  }

  async function loadGroupImagesForCategory(
    categoryId: string,
    parentGroupId: string | null = null,
  ) {
    const category = categories.value.find((item) => item.id === categoryId)
    if (!category) {
      return
    }

    const targetGroupIds = category.groups
      .filter((group) => {
        const normalizedParentId = group.parentId ? String(group.parentId) : null
        return parentGroupId === null
          ? normalizedParentId === null
          : normalizedParentId === parentGroupId
      })
      .map((group) => group.id)

    return loadGroupImages(targetGroupIds)
  }

  async function fetchProducts(loadMore = false, options?: CatalogLoadOptions) {
    if (isLoading.value) {
      if (!options?.strict) return
      await waitForIdle()
      options.signal?.throwIfAborted()
      if (isLoading.value) throw new Error('Catalog product load is busy')
    }
    
    try {
      isLoading.value = true
      error.value = null
      
      const offset = loadMore ? currentPage.value * itemsPerPage.value : 0
      const params = new URLSearchParams({
        limit: itemsPerPage.value.toString(),
        offset: offset.toString(),
        sort: sortBy.value
      })
      
      if (activeCategory.value) {
        params.set('category', activeCategory.value)
      }

      if (activeGroup.value) {
        params.set('group', activeGroup.value)
      }
      
      const response = await fetch(`/api/products?${params}`, {
        headers: getWholesaleHeaders(),
        credentials: 'include',
        ...(options?.signal && { signal: options.signal }),
      })
      if (!response.ok) throw createHttpError('Failed to fetch products', response.status)
      
      const data = await response.json()
      
      // Обрабатываем товары, которым нужна обложка категории
      const processedProducts = await processProductImages(data.products)
      options?.signal?.throwIfAborted()
      
      if (loadMore) {
        products.value.push(...processedProducts)
        currentPage.value++
      } else {
        products.value = processedProducts
        currentPage.value = 0
      }
      
      totalProducts.value = data.total
      hasMore.value = data.hasMore
      
    } catch (err) {
      if (options?.strict) throw err
      error.value = err instanceof Error ? err.message : 'Unknown error'
      console.error('Error fetching products:', err)
    } finally {
      isLoading.value = false
    }
  }

  // Обработка изображений товаров - подставляем обложки категорий где нужно
  async function processProductImages(productsList: Product[]): Promise<Product[]> {
    // Собираем уникальные categoryId для товаров с needsCategoryImage
    const categoryIdsToLoad = new Set<string>()
    productsList.forEach(p => {
      if (p.needsCategoryImage && p.categoryId) {
        categoryIdsToLoad.add(p.categoryId)
      }
    })
    
    // Загружаем недостающие изображения категорий
    await Promise.all(
      Array.from(categoryIdsToLoad).map(catId => fetchCategoryImage(catId))
    )
    
    // Подставляем прямой адрес из списка категорий или старое значение из кэша.
    return productsList.map(p => {
      if (p.needsCategoryImage && p.categoryId) {
        const categoryImage = getCategoryImage(p.categoryId)
        if (categoryImage) {
          return { ...p, images: [categoryImage] }
        }
      }
      return p
    })
  }

  async function fetchAllProducts(options?: CatalogLoadOptions & { force?: boolean }) {
    const key = getAllProductsFetchKey()
    if (!options?.force && !options?.strict) {
      const existing = fetchAllProductsInFlight.get(key)
      if (existing) {
        await existing.catch(err => console.error('Error fetching all products for counts:', err))
        return
      }
    } else {
      fetchAllProductsInFlight.delete(key)
    }

    const myGen = ++fetchAllProductsLatestGen

    const inFlightRef: { current?: Promise<void> } = {}
    const promise: Promise<void> = (async () => {
      try {
        const response = await fetch('/api/products?limit=1000&offset=0', {
          headers: getWholesaleHeaders(),
          credentials: 'include',
          ...(options?.signal && { signal: options.signal }),
        })
        if (!response.ok) throw createHttpError('Failed to fetch all products', response.status)
        const data = await response.json()
        const processed = await processProductImages(data.products)
        options?.signal?.throwIfAborted()
        if (myGen !== fetchAllProductsLatestGen) {
          const newer = fetchAllProductsInFlight.get(key)
          if (newer && newer !== inFlightRef.current) {
            await newer
          }
          return
        }
        allProducts.value = processed
        applyLocalProductsFilter()
        if (allProducts.value.length) {
          const { useCartStore } = await import('./cart')
          options?.signal?.throwIfAborted()
          useCartStore().syncItemPricesFromCatalog()
          // Товары только что перезагружены по сети — обновляем кэш каталога,
          // если он есть (снимаем снапшот актуальных refs).
          if (!options?.strict && readCatalogCache()) {
            writeCatalogCache(null)
          }
        }
      } catch (err) {
        if (options?.strict) throw err
        console.error('Error fetching all products for counts:', err)
      } finally {
        if (fetchAllProductsInFlight.get(key) === inFlightRef.current) {
          fetchAllProductsInFlight.delete(key)
        }
      }
    })()

    inFlightRef.current = promise
    fetchAllProductsInFlight.set(key, promise)
    await promise
  }

  let fetchProductLatestGen = 0

  async function fetchProduct(id: string) {
    const myGen = ++fetchProductLatestGen
    try {
      isLoading.value = true
      error.value = null
      
      const response = await fetch(`/api/product/${id}`, {
        headers: getWholesaleHeaders(),
        credentials: 'include',
      })
      if (!response.ok) throw createHttpError('Product not found', response.status)
      
      let product = await response.json()
      if (myGen !== fetchProductLatestGen) return
      
      // Если нужна обложка категории
      if (product.needsCategoryImage && product.categoryId) {
        const categoryImage = await fetchCategoryImage(product.categoryId)
        if (myGen !== fetchProductLatestGen) return
        if (categoryImage) {
          product = { ...product, images: [categoryImage] }
        }
      }
      
      currentProduct.value = product
      
    } catch (err) {
      if (myGen !== fetchProductLatestGen) return
      error.value = err instanceof Error ? err.message : 'Unknown error'
      console.error('Error fetching product:', err)
    } finally {
      if (myGen === fetchProductLatestGen) {
        isLoading.value = false
      }
    }
  }

  const productsByCategoryId = computed(() => {
    const map = new Map<string, Product[]>()
    for (const p of allProducts.value) {
      if (!p.categoryId) continue
      let arr = map.get(p.categoryId)
      if (!arr) {
        arr = []
        map.set(p.categoryId, arr)
      }
      arr.push(p)
    }
    return map
  })

  function applyLocalProductsFilter() {
    let list: Product[]

    if (activeCategory.value) {
      const cat = categories.value.find(c => c.slug === activeCategory.value)
      list = cat ? (productsByCategoryId.value.get(cat.id) ?? []).slice() : allProducts.value.slice()
    } else {
      list = allProducts.value.slice()
    }

    if (activeGroup.value) {
      const targetGroup = activeGroup.value
      list = list.filter(p => p.groupSlug === targetGroup || p.groupId === targetGroup)
    }

    const q = searchQuery.value.trim().toLowerCase()
    if (q) {
      list = list.filter(p => {
        const title = (p.title || '').toLowerCase()
        const groupName = (p.groupName || '').toLowerCase()
        const desc = (p.description || '').toLowerCase()
        const variant = (p.variant || '').toLowerCase()
        return title.includes(q) || groupName.includes(q) || desc.includes(q) || variant.includes(q)
      })
    }

    if (sortBy.value === 'price_desc') {
      list.sort((a, b) => (b.priceRub ?? 0) - (a.priceRub ?? 0))
    } else {
      list.sort((a, b) => (a.priceRub ?? 0) - (b.priceRub ?? 0))
    }

    products.value = list
    totalProducts.value = list.length
    hasMore.value = false
    error.value = null
  }

  async function searchProducts(query: string) {
    const trimmed = query.trim()
    if (!trimmed) {
      searchQuery.value = ''
      if (allProducts.value.length > 0) {
        applyLocalProductsFilter()
        return
      }
      await fetchProducts()
      return
    }

    if (allProducts.value.length > 0) {
      searchQuery.value = query
      applyLocalProductsFilter()
      return
    }

    try {
      isLoading.value = true
      error.value = null
      searchQuery.value = query
      
      const response = await fetch(`/api/search?q=${encodeURIComponent(query)}&limit=50`, {
        headers: getWholesaleHeaders(),
        credentials: 'include',
      })
      if (!response.ok) throw createHttpError('Search failed', response.status)
      
      const data = await response.json()
      products.value = data.results
      hasMore.value = false
      
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Unknown error'
      console.error('Error searching products:', err)
    } finally {
      isLoading.value = false
    }
  }

  async function setActiveCategory(categorySlug: string | null) {
    activeCategory.value = categorySlug
    activeGroup.value = null
    currentPage.value = 0
    if (allProducts.value.length > 0) {
      applyLocalProductsFilter()
      return
    }
    await waitForIdle()
    return fetchProducts()
  }

  async function setActiveGroup(groupSlug: string | null) {
    activeGroup.value = groupSlug
    currentPage.value = 0
    if (allProducts.value.length > 0) {
      applyLocalProductsFilter()
      return
    }
    await waitForIdle()
    return fetchProducts()
  }

  async function setSortBy(sort: SortOption) {
    sortBy.value = sort
    currentPage.value = 0
    if (allProducts.value.length > 0) {
      applyLocalProductsFilter()
      return
    }
    await waitForIdle()
    return fetchProducts()
  }

  function loadMoreProducts() {
    if (hasMore.value && !isLoading.value) {
      fetchProducts(true)
    }
  }

  function clearSearch() {
    searchQuery.value = ''
    if (allProducts.value.length > 0) {
      applyLocalProductsFilter()
      return
    }
    fetchProducts()
  }

  async function fetchCrossSell(categorySlug: string) {
    try {
      const response = await fetch(`/api/cross-sells?category=${encodeURIComponent(categorySlug)}`, {
        headers: getWholesaleHeaders(),
        credentials: 'include',
      })
      if (!response.ok) throw createHttpError('Failed to fetch cross sell items', response.status)
      const data = await response.json()
      // Обрабатываем изображения
      const processed = await processProductImages(data)
      crossSellProducts.value = { ...crossSellProducts.value, [categorySlug]: processed }
      return processed as Product[]
    } catch (err) {
      console.error('Error fetching cross-sell:', err)
      return []
    }
  }

  function clearError() {
    error.value = null
  }
  
  function clearCurrentProduct() {
    currentProduct.value = null
  }


  // ===== Кэш каталога в localStorage (мгновенное повторное открытие) =====
  //
  // Каталог меняется редко, а мини-апп открывают часто. При старте гидрируем
  // стор из кэша, затем одной дешёвой проверкой ревизии
  // (`/api/catalog/version`) решаем: тянуть каталог заново или нет.
  // Кэш раздельён по ключу опта (розница/`code:secret`) — тот же ключ, что у
  // fetchAllProducts, чтобы оптовые цены и товары не смешивались с розницей.

  /** Версия формата кэша: изменение структуры — сброс старых записей. */
  const CATALOG_CACHE_SCHEMA = 1
  const CATALOG_CACHE_PREFIX = `navalivay_catalog_v${CATALOG_CACHE_SCHEMA}:`

  type CatalogCache = {
    revision: string
    savedAt: number
    categories: Category[]
    allProducts: Product[]
  }

  function getCatalogCacheKey(): string {
    return CATALOG_CACHE_PREFIX + getAllProductsFetchKey()
  }

  function readCatalogCache(): CatalogCache | null {
    try {
      const raw = localStorage.getItem(getCatalogCacheKey())
      if (!raw) return null
      const parsed = JSON.parse(raw) as CatalogCache
      if (
        !parsed
        || typeof parsed.revision !== 'string'
        || !Array.isArray(parsed.categories)
        || !Array.isArray(parsed.allProducts)
      ) {
        return null
      }
      return parsed
    } catch {
      return null
    }
  }

  async function readCatalogCacheAsync(): Promise<CatalogCache | null> {
    const lsCached = readCatalogCache()
    if (lsCached) return lsCached
    const idbCached = await readCatalogIdb<Category, Product>(getCatalogCacheKey())
    return idbCached
  }

  function writeCatalogCache(revision: string | null) {
    const resolvedRevision = revision || lastKnownRevision || readCatalogCache()?.revision || ''
    if (!resolvedRevision) return

    const snapshot: CatalogCache = {
      revision: resolvedRevision,
      savedAt: Date.now(),
      categories: categories.value,
      allProducts: allProducts.value,
    }
    const currentKey = getCatalogCacheKey()
    const retailKey = CATALOG_CACHE_PREFIX + '__retail__'

    // Основное хранилище для больших каталогов (3000+ товаров) — IndexedDB.
    void writeCatalogIdb(currentKey, JSON.parse(JSON.stringify(snapshot)), [retailKey])

    try {
      localStorage.setItem(currentKey, JSON.stringify(snapshot))
      // Гигиена: не копим чужие wholesale-ключи (розничный ключ не трогаем).
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i)
          if (
            key !== null
            && key.startsWith(CATALOG_CACHE_PREFIX)
            && key !== currentKey
            && key !== retailKey
          ) {
            localStorage.removeItem(key)
          }
        }
      } catch {
        /* очистка — best-effort */
      }
    } catch {
      // QuotaExceededError на большом каталоге в localStorage — ожидаемо, данные уже в IndexedDB.
    }
  }

  /** Ревизия витрины с сервера; null — сервер недоступен/ответ невалиден. */
  async function fetchCatalogRevision(signal?: AbortSignal): Promise<string | null> {
    try {
      const response = await fetch('/api/catalog/version', {
        headers: getWholesaleHeaders(),
        credentials: 'include',
        ...(signal && { signal }),
      })
      if (!response.ok) return null
      const data = await response.json()
      return typeof data?.revision === 'string' && data.revision ? data.revision : null
    } catch {
      return null
    }
  }

  let lastKnownRevision = ''
  let revisionCheckInFlight: Promise<boolean> | null = null

  /**
   * Лёгкая фоновая ревалидация каталога: проверяет /api/catalog/version и
   * перетягивает каталог только если ревизия реально изменилась.
   */
  async function revalidateIfChanged(): Promise<boolean> {
    if (revisionCheckInFlight) return revisionCheckInFlight
    const promise = (async () => {
      try {
        const serverRevision = await fetchCatalogRevision()
        if (!serverRevision) return false
        const currentRevision = lastKnownRevision || readCatalogCache()?.revision || ''
        if (currentRevision && serverRevision === currentRevision) {
          return false
        }
        lastKnownRevision = serverRevision
        await Promise.all([
          fetchCategories(),
          fetchAllProducts({ force: true }),
        ])
        if (categories.value.length || allProducts.value.length) {
          writeCatalogCache(serverRevision)
        }
        return true
      } catch {
        return false
      } finally {
        revisionCheckInFlight = null
      }
    })()
    revisionCheckInFlight = promise
    return promise
  }

  // Initialize
  async function initialize(options?: CatalogLoadOptions) {
    options?.signal?.throwIfAborted()
    // 1) Мгновенная гидрация из кэша (localStorage или IndexedDB для больших каталогов).
    const cached = await readCatalogCacheAsync()
    options?.signal?.throwIfAborted()
    let cacheIsFresh = false
    if (cached) {
      categories.value = cached.categories
      allProducts.value = cached.allProducts
      lastKnownRevision = cached.revision
    }

    // 2) Проверка ревизии: без изменений — каталог по сети не тянем вовсе.
    // Если ревизия уже пришла из GET /api/bootstrap (knownRevision), лишний запрос не делаем.
    const serverRevision =
      typeof options?.knownRevision === 'string' && options.knownRevision
        ? options.knownRevision
        : await fetchCatalogRevision(options?.signal)
    options?.signal?.throwIfAborted()
    if (options?.strict && serverRevision === null) {
      offline.value = true
      throw new Error('Catalog revision unavailable')
    }
    if (cached && serverRevision !== null) {
      lastKnownRevision = serverRevision
      if (serverRevision === cached.revision) {
        offline.value = false
        cacheIsFresh = true
      }
      // Ревизия другая — cacheIsFresh остаётся false: перезагружаем каталог.
    } else if (cached && serverRevision === null) {
      // Сети нет, но кэш есть — показываем закэшированный каталог,
      // оффлайн-заглушку не включаем.
      offline.value = false
      cacheIsFresh = true
    }

    if (cacheIsFresh) {
      if (allProducts.value.length) {
        applyLocalProductsFilter()
      } else if (!products.value.length && cached) {
        products.value = cached.allProducts.slice(0, itemsPerPage.value)
      }
      const { useCartStore } = await import('./cart')
      options?.signal?.throwIfAborted()
      useCartStore().syncItemPricesFromCatalog()
      return
    }

    const loaders: Array<Promise<unknown>> = [
      fetchCategories(options),
      fetchAllProducts(options),
    ]

    try {
      if (options?.strict) {
        const results = await Promise.allSettled(loaders)
        const failure = results.find(result => result.status === 'rejected')
        if (failure) throw failure.reason
      } else {
        await Promise.all(loaders)
      }
      options?.signal?.throwIfAborted()
      if (allProducts.value.length > 0) {
        applyLocalProductsFilter()
      }
      // Каталог загрузился: оффлайн-заглушка больше не нужна.
      offline.value = false
      // Фетчеры ловят ошибки сами и не бросают, поэтому записи кэша
      // предшествует проверка: были ли данные.
      if (options?.strict || categories.value.length || allProducts.value.length) {
        if (serverRevision) lastKnownRevision = serverRevision
        writeCatalogCache(serverRevision)
      }
    } catch (err) {
      if (options?.signal?.aborted) throw err
      console.error('[catalog] initialize failed:', err)
      // Сервер недоступен: App.vue заменит контент оффлайн-заглушкой.
      offline.value = true
      throw err
    }
  }

  return {
    // State
    categories,
    products,
    allProducts,
    currentProduct,
    activeCategory,
    activeGroup,
    sortBy,
    searchQuery,
    crossSellProducts,
    isLoading,
    error,
    offline,
    currentPage,
    hasMore,
    totalProducts,
    categoryImageCache,
    groupImageCache,
    
    // Computed
    filteredProducts,
    activeCategoryName,
    activeGroupName,
    categoriesWithProductCounts,
    
    // Actions
    fetchCategories,
    fetchProducts,
    fetchAllProducts,
    fetchProduct,
    searchProducts,
    setActiveCategory,
    setActiveGroup,
    setSortBy,
    loadMoreProducts,
    clearSearch,
    clearError,
    clearCurrentProduct,
    fetchCrossSell,
    initialize,
    revalidateIfChanged,
    // Новые функции для работы с изображениями
    fetchCategoryImage,
    fetchGroupImage,
    getCategoryImage,
    getGroupImage,
    loadCategoryImages,
    loadGroupImages,
    loadGroupImagesForCategory
  }
})

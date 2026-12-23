import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Product } from './catalog'
import { useCatalogStore } from './catalog'
import { useWholesaleStore } from './wholesale'
import { useLotsStore } from './lots'
import type { CustomerOrderItem } from '@/utils/customerOrders'
import { hasTelegramMiniAppUserContext } from '@/utils/telegramMiniAppContext'

export interface EditingOrderOptions { deliveryType: 'pickup' | 'delivery'; paymentMethod: 'cash' | 'card'; redeem: boolean }

export interface CartItem {
  productId: string
  title: string
  productTitle?: string | null
  groupName?: string | null
  priceRub: number
  quantity: number
  image?: string | null
  variantId?: string | null
  variantName?: string | null
  groupId?: string | null
  categoryId?: string | null
  /** Товар не приближает корзину к оптовому минимуму (прямые товары — всегда). */
  excludedFromWholesaleMin?: boolean
}

export interface CartLotSelection {
  stepId: string
  stepLabel: string
  productId: string
  productTitle: string
  groupName?: string | null
  variantId?: string | null
  variantName?: string | null
  image?: string | null
  quantity: number
  unitPriceRub: number
  isGift?: boolean
}

export interface CartLot {
  instanceId: string
  lotId: string
  title: string
  kicker?: string
  image?: string | null
  priceRub: number
  cashbackAccrual: boolean
  cashbackRedemption: boolean
  cashbackLevelProgress: boolean
  selections: CartLotSelection[]
}

export const useCartStore = defineStore('cart', () => {
  const items = ref<CartItem[]>([])
  const lots = ref<CartLot[]>([])
  const editingOrderId = ref<string | null>(null)
  const editingOrderRevision = ref<number | null>(null)
  const editingReservedStock = ref<Record<string, number>>({})
  const editingOriginalItems = ref<Record<string, number>>({})
  const editingPriceLayers = ref<Record<string, Array<{ quantity: number; price: number }>>>({})
  const editingOptions = ref<EditingOrderOptions | null>(null)
  const editingOriginalOptions = ref<EditingOrderOptions | null>(null)

  const totalItems = computed(() => {
    const regularCount = items.value.reduce((sum, item) => sum + item.quantity, 0)
    const lotCount = lots.value.length
    return regularCount + lotCount
  })

  const hasContent = computed(() => items.value.length > 0 || lots.value.length > 0)

  function itemTotal(item: CartItem): number {
    const layers = editingOrderId.value ? editingPriceLayers.value[JSON.stringify([item.productId, item.variantId || null])] || [] : []
    let remaining = item.quantity
    let total = 0
    for (const layer of layers) {
      const count = Math.min(remaining, layer.quantity)
      total += count * layer.price
      remaining -= count
      if (remaining <= 0) break
    }
    return Math.round((total + remaining * item.priceRub + Number.EPSILON) * 100) / 100
  }

  const lotsTotalAmount = computed(() =>
    Math.round((lots.value.reduce((sum, lot) => sum + Number(lot.priceRub || 0), 0) + Number.EPSILON) * 100) / 100,
  )

  const totalAmount = computed(() =>
    Math.round((items.value.reduce((sum, item) => sum + itemTotal(item), 0) + lotsTotalAmount.value + Number.EPSILON) * 100) / 100,
  )

  const nonRedeemableLotsAmount = computed(() =>
    Math.round(
      (lots.value.reduce((sum, lot) => (lot.cashbackRedemption ? sum : sum + Number(lot.priceRub || 0)), 0) + Number.EPSILON) * 100,
    ) / 100,
  )

  const nonAccruableLotsAmount = computed(() =>
    Math.round(
      (lots.value.reduce((sum, lot) => (lot.cashbackAccrual ? sum : sum + Number(lot.priceRub || 0)), 0) + Number.EPSILON) * 100,
    ) / 100,
  )

  const cashbackEligibleRedemptionTotal = computed(() =>
    Math.max(0, Math.round((totalAmount.value - nonRedeemableLotsAmount.value + Number.EPSILON) * 100) / 100),
  )

  function getTotalReservedQuantity(
    productId: string,
    variantId: string | null = null,
    excludeLotInstanceId: string | null = null,
  ): number {
    let total = getItemQuantity(productId, variantId)
    for (const lot of lots.value) {
      if (excludeLotInstanceId && lot.instanceId === excludeLotInstanceId) continue
      for (const sel of lot.selections) {
        if (sel.productId === productId && (sel.variantId ?? null) === (variantId ?? null)) {
          total += sel.quantity
        }
      }
    }
    return total
  }

  /** O(1) индекс количества по (productId, variantId) для списков вкусов. */
  const quantityByKey = computed(() => {
    const map = new Map<string, number>()
    for (const item of items.value) {
      const key = `${item.productId}::${item.variantId ?? ''}`
      map.set(key, (map.get(key) ?? 0) + item.quantity)
    }
    return map
  })

  function getItemQuantity(productId: string, variantId: string | null = null): number {
    const lotsStore = useLotsStore()
    if (lotsStore.isAssembling) {
      return lotsStore.getStepOptionQty(productId, variantId)
    }
    return quantityByKey.value.get(`${productId}::${variantId ?? ''}`) ?? 0
  }

  /** Считаемые в оптовом минимуме единицы: штуки товаров без флага исключения. */
  const countableWholesaleUnits = computed(() => {
    return items.value.reduce(
      (sum, item) => (item.excludedFromWholesaleMin ? sum : sum + item.quantity),
      0,
    )
  })

  function resolveCartItemImage(
    product: Product,
    variantId?: string | null,
    fallbackImage: string | null = null,
  ): string | null {
    const catalogStore = useCatalogStore()
    const variantImage = variantId
      ? product.variants?.find((variant) => variant.id === variantId)?.images?.[0]
      : null

    // Собственное фото товара или варианта всегда точнее обложки линейки.
    if (variantImage) return variantImage
    if (!product.needsCategoryImage && product.images?.[0]) {
      return product.images[0]
    }

    if (product.needsCategoryImage) {
      const groupImage = product.groupId
        ? catalogStore.getGroupImage(product.groupId)
        : null
      if (groupImage) return groupImage

      const categoryImage = product.categoryId
        ? catalogStore.getCategoryImage(product.categoryId)
        : null
      if (categoryImage) return categoryImage
    }

    return product.images?.[0] || fallbackImage
  }

  /** Подтянуть цены строк корзины из актуального каталога (опт: после повторного fetch allProducts). */
  function syncItemPricesFromCatalog() {
    if (!items.value.length) return

    const catalogStore = useCatalogStore()
    if (!catalogStore.allProducts.length) return

    let changed = false
    items.value = items.value.map((item) => {
      const catalogProduct = catalogStore.allProducts.find((p) => p.id === item.productId)
      if (!catalogProduct) return item

      let synced: number | null = null
      if (item.variantId && catalogProduct.variants?.length) {
        const vv = catalogProduct.variants.find((v) => v.id === item.variantId)
        if (vv && vv.priceRub != null) {
          const vp = Number(vv.priceRub)
          if (Number.isFinite(vp) && vp > 0) synced = vp
        }
      }
      if (synced == null) {
        const pp = Number(catalogProduct.priceRub)
        if (Number.isFinite(pp) && pp > 0) synced = pp
      }
      const excluded = catalogProduct.groupId == null
        || catalogProduct.excludedFromWholesaleMin === true
      if ((synced != null && synced !== item.priceRub) || excluded !== Boolean(item.excludedFromWholesaleMin)) {
        changed = true
        return {
          ...item,
          priceRub: synced != null ? synced : item.priceRub,
          excludedFromWholesaleMin: excluded,
        }
      }
      return item
    })
    if (changed) saveToStorage()
  }

  async function loadFromStorage() {
    try {
      const stored = localStorage.getItem('navalivay_cart')
      if (stored) {
        const loadedItems = JSON.parse(stored)
        const catalogStore = useCatalogStore()
        const wholesaleStore = useWholesaleStore()

        // На /opt/... корзина инициализируется до onMounted WholesaleEntry; не дергаем
        // каталог без опта, пока activateFromLink не выставил контекст (иначе розничный снимок).
        if (!catalogStore.allProducts.length || !catalogStore.categories.length) {
          const path =
            typeof window !== 'undefined' ? (window.location.pathname.split('?')[0] || '') : ''
          const onWholesaleEntryPath = /^\/opt\/[^/]+\/[^/]+\/?$/.test(path)
          if (
            onWholesaleEntryPath
            && hasTelegramMiniAppUserContext()
            && !wholesaleStore.isWholesale
          ) {
            const deadline = Date.now() + 12000
            while (!wholesaleStore.isWholesale && Date.now() < deadline) {
              await new Promise((r) => setTimeout(r, 40))
            }
          }
          await Promise.all([
            !catalogStore.allProducts.length
              ? catalogStore.fetchAllProducts()
              : Promise.resolve(),
            !catalogStore.categories.length
              ? catalogStore.fetchCategories()
              : Promise.resolve(),
          ])
        }
        
        // Migrate old items
        items.value = loadedItems.map((item: CartItem) => {
          const migrated = { ...item }

          if (!item.productTitle) {
            const titleParts = item.title.split(' - ')
            migrated.productTitle = titleParts.length > 1 ? titleParts[0] : item.title
            migrated.variantName = titleParts.length > 1 ? titleParts.slice(1).join(' - ') : null
          }
          
          // Fix duplicate variantName (if variantName equals title or productTitle, clear it)
          if (migrated.variantName && !migrated.variantId) {
            // No variantId means this is not a real variant - clear variantName
            migrated.variantName = null
          }
          
          const product = catalogStore.allProducts.find(p => p.id === item.productId)
          if (product) {
            migrated.groupId = product.groupId || migrated.groupId || null
            migrated.categoryId = product.categoryId || migrated.categoryId || null
            migrated.excludedFromWholesaleMin = product.groupId == null
              || product.excludedFromWholesaleMin === true
            migrated.image = resolveCartItemImage(
              product,
              migrated.variantId,
              migrated.image || null,
            )
          } else {
            // Старая строка без каталога: флаг по умолчанию — прямые товары (без
            // линейки) не считаются в оптовом минимуме.
            if (migrated.excludedFromWholesaleMin === undefined) {
              migrated.excludedFromWholesaleMin = migrated.groupId == null
            }
            if (!migrated.image) {
              // Удалённый из каталога товар не теряем: для старой строки используем
              // доступную обложку, но существующее сохранённое фото не затираем.
              migrated.image = (migrated.groupId
                ? catalogStore.getGroupImage(migrated.groupId)
                : null) || (migrated.categoryId
                ? catalogStore.getCategoryImage(migrated.categoryId)
                : null)
            }
          }

          return migrated
        })
        syncItemPricesFromCatalog()
        saveToStorage()
      }
      const storedLots = localStorage.getItem('navalivay_cart_lots')
      if (storedLots) {
        const parsedLots = JSON.parse(storedLots)
        if (Array.isArray(parsedLots)) {
          lots.value = parsedLots
        }
      }
    } catch (error) {
      console.error('[Cart] Failed to load from storage', error)
    }
  }

  function loadEditState() {
    try {
      const storedOrderId = localStorage.getItem('navalivay_edit_order_id')
      editingReservedStock.value = JSON.parse(localStorage.getItem('navalivay_edit_reserved_stock') || '{}')
      editingOriginalItems.value = JSON.parse(localStorage.getItem('navalivay_edit_original_items') || '{}')
      editingPriceLayers.value = JSON.parse(localStorage.getItem('navalivay_edit_price_layers') || '{}')
      editingOptions.value = JSON.parse(localStorage.getItem('navalivay_edit_options') || 'null')
      editingOriginalOptions.value = JSON.parse(localStorage.getItem('navalivay_edit_original_options') || 'null')
      editingOrderId.value = storedOrderId || null
      const revision = localStorage.getItem('navalivay_edit_order_revision')
      editingOrderRevision.value = revision === null ? null : Number(revision)
    } catch (error) {
      console.error('[Cart] Failed to load edit state', error)
    }
  }

  function saveToStorage() {
    try {
      localStorage.setItem('navalivay_cart', JSON.stringify(items.value))
      if (lots.value.length > 0) {
        localStorage.setItem('navalivay_cart_lots', JSON.stringify(lots.value))
      } else {
        localStorage.removeItem('navalivay_cart_lots')
      }
    } catch (error) {
      console.error('[Cart] Failed to save to storage', error)
    }
  }

  function saveEditState() {
    try {
      if (editingOrderId.value) {
        localStorage.setItem('navalivay_edit_order_id', editingOrderId.value)
      } else {
        localStorage.removeItem('navalivay_edit_order_id')
      }

      if (editingOrderId.value && editingOptions.value) localStorage.setItem('navalivay_edit_options', JSON.stringify(editingOptions.value))
      else localStorage.removeItem('navalivay_edit_options')
      if (editingOrderId.value && editingOriginalOptions.value) localStorage.setItem('navalivay_edit_original_options', JSON.stringify(editingOriginalOptions.value))
      else localStorage.removeItem('navalivay_edit_original_options')
      if (editingOrderId.value) localStorage.setItem('navalivay_edit_price_layers', JSON.stringify(editingPriceLayers.value))
      else localStorage.removeItem('navalivay_edit_price_layers')
      if (editingOrderId.value) localStorage.setItem('navalivay_edit_original_items', JSON.stringify(editingOriginalItems.value))
      else localStorage.removeItem('navalivay_edit_original_items')
      if (editingOrderId.value) localStorage.setItem('navalivay_edit_reserved_stock', JSON.stringify(editingReservedStock.value))
      else localStorage.removeItem('navalivay_edit_reserved_stock')

      if (editingOrderId.value && editingOrderRevision.value !== null) {
        localStorage.setItem('navalivay_edit_order_revision', String(editingOrderRevision.value))
      } else {
        localStorage.removeItem('navalivay_edit_order_revision')
      }
    } catch (error) {
      console.error('[Cart] Failed to save edit state', error)
    }
  }

  function addItem(product: Product, quantity = 1, variantId?: string | null) {
    const lotsStore = useLotsStore()
    if (lotsStore.isAssembling) {
      lotsStore.selectOptionInCurrentStep(product.id, variantId ?? null, Math.max(1, quantity))
      return
    }
    // Для товаров с вариантами учитываем variantId при поиске
    const existing = items.value.find(item => 
      item.productId === product.id && 
      (!variantId || item.variantId === variantId)
    )
    
    if (existing) {
      existing.quantity += quantity
    } else {
      let title = product.title
      const productTitle = product.title
      let priceRub = product.priceRub
      let image: string | null = null
      let variantName: string | null = null
      
      // Если указан variantId, найдем его данные
      if (variantId && product.variants) {
        const variant = product.variants.find(v => v.id === variantId)
        if (variant) {
          variantName = variant.name
          title = `${product.title} - ${variant.name}`
          if (variant.priceRub) {
            priceRub = variant.priceRub
          }
        }
      }

      image = resolveCartItemImage(product, variantId)
      
      items.value.push({
        productId: product.id,
        productTitle,
        title,
        groupName: product.groupName || null,
        priceRub,
        quantity,
        image,
        variantId: variantId || null,
          variantName: variantName || null,
          groupId: product.groupId || null,
          categoryId: product.categoryId || null,
        excludedFromWholesaleMin: product.groupId == null
          || product.excludedFromWholesaleMin === true,
        })
      }
    
    saveToStorage()
  }

  function updateQuantity(productId: string, quantity: number, variantId?: string | null) {
    const lotsStore = useLotsStore()
    if (lotsStore.isAssembling) {
      const current = lotsStore.getStepOptionQty(productId, variantId ?? null)
      lotsStore.selectOptionInCurrentStep(productId, variantId ?? null, quantity - current)
      return
    }
    const item = items.value.find(item => 
      item.productId === productId && 
      (!variantId || item.variantId === variantId)
    )
    if (item) {
      item.quantity = Math.max(1, quantity)
      saveToStorage()
    }
  }

  function removeItem(productId: string, variantId?: string | null) {
    const lotsStore = useLotsStore()
    if (lotsStore.isAssembling) {
      lotsStore.selectOptionInCurrentStep(productId, variantId ?? null, -999)
      return
    }
    items.value = items.value.filter(item => 
      !(item.productId === productId && (!variantId || item.variantId === variantId))
    )
    saveToStorage()
  }

  function addLot(payload: Omit<CartLot, 'instanceId'> & { instanceId?: string }) {
    const instanceId = payload.instanceId || `linst_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    lots.value.push({
      ...payload,
      instanceId,
    })
    saveToStorage()
    return instanceId
  }

  function updateLot(instanceId: string, payload: Omit<CartLot, 'instanceId'>) {
    const idx = lots.value.findIndex((l) => l.instanceId === instanceId)
    if (idx === -1) return
    lots.value[idx] = {
      ...payload,
      instanceId,
    }
    saveToStorage()
  }

  function removeLot(instanceId: string) {
    lots.value = lots.value.filter((l) => l.instanceId !== instanceId)
    saveToStorage()
  }

  function clearCart() {
    items.value = []
    lots.value = []
    saveToStorage()
  }

  function replaceItemsFromOrder(orderItems: Array<CustomerOrderItem | CartItem>) {
    const regularItems: CartItem[] = []
    const lotBuckets = new Map<string, {
      instanceId: string
      lotId: string
      title: string
      kicker: string
      image: string | null
      priceSum: number
      cashbackAccrual: boolean
      cashbackRedemption: boolean
      cashbackLevelProgress: boolean
      selections: CartLotSelection[]
    }>()

    for (const item of orderItems) {
      if ('cart_item' in item && item.lot_instance_id && item.lot_id) {
        const instId = String(item.lot_instance_id)
        let bucket = lotBuckets.get(instId)
        if (!bucket) {
          bucket = {
            instanceId: instId,
            lotId: String(item.lot_id),
            title: String(item.lot_title || 'Лот'),
            kicker: String(item.lot_kicker || 'ЛОТ'),
            image: item.lot_image || item.image || item.cart_item.image || null,
            priceSum: 0,
            cashbackAccrual: Number(item.lot_cashback_accrual || 0) === 1 || item.lot_cashback_accrual === true,
            cashbackRedemption: item.lot_cashback_redemption === null || item.lot_cashback_redemption === undefined
              ? true
              : (Number(item.lot_cashback_redemption) === 1 || item.lot_cashback_redemption === true),
            cashbackLevelProgress: item.lot_cashback_level_progress === null || item.lot_cashback_level_progress === undefined
              ? true
              : (Number(item.lot_cashback_level_progress) === 1 || item.lot_cashback_level_progress === true),
            selections: [],
          }
          lotBuckets.set(instId, bucket)
        }
        const qty = Math.max(1, Number(item.quantity || 1))
        const unitPrice = Number(item.price_per_unit || 0)
        const lineTotal = Number.isFinite(Number(item.total_price))
          ? Number(item.total_price)
          : unitPrice * qty
        bucket.priceSum += lineTotal
        if (!bucket.image && (item.image || item.cart_item.image)) {
          bucket.image = item.image || item.cart_item.image || null
        }
        bucket.selections.push({
          stepId: String(item.lot_step_id || ''),
          stepLabel: String(item.lot_step_label || item.group_name || ''),
          productId: String(item.product_id || item.cart_item.productId || ''),
          productTitle: String(item.base_product_title || item.product_title || item.cart_item.title || ''),
          groupName: item.group_name || item.cart_item.groupName || null,
          variantId: item.variant_id || item.cart_item.variantId || null,
          variantName: item.variant_name || item.cart_item.variantName || null,
          image: item.image || item.cart_item.image || null,
          quantity: qty,
          unitPriceRub: unitPrice,
          isGift: Boolean(item.lot_is_gift),
        })
        continue
      }

      if ('cart_item' in item) {
        regularItems.push({
          ...item.cart_item,
          // Старые payload без флага: прямые товары (без линейки) не считаются.
          excludedFromWholesaleMin: item.cart_item.excludedFromWholesaleMin
            ?? (item.cart_item.groupId == null),
        })
      } else {
        regularItems.push({
          ...item,
          excludedFromWholesaleMin: item.excludedFromWholesaleMin
            ?? (item.groupId == null),
        })
      }
    }

    const combined = new Map<string, CartItem>()
    for (const item of regularItems) {
      const key = JSON.stringify([item.productId, item.variantId || null])
      const existing = combined.get(key)
      if (existing) existing.quantity += item.quantity
      else combined.set(key, { ...item })
    }
    items.value = [...combined.values()]
    lots.value = [...lotBuckets.values()].map((b) => ({
      instanceId: b.instanceId,
      lotId: b.lotId,
      title: b.title,
      kicker: b.kicker,
      image: b.image,
      priceRub: Math.round(b.priceSum * 100) / 100,
      cashbackAccrual: b.cashbackAccrual,
      cashbackRedemption: b.cashbackRedemption,
      cashbackLevelProgress: b.cashbackLevelProgress,
      selections: b.selections,
    }))
    saveToStorage()
  }

  function startOrderEdit(orderId: string, options: { revision?: number | null; originalItems?: CustomerOrderItem[]; reservedItems?: CustomerOrderItem[]; options?: EditingOrderOptions } = {}) {
    editingOrderId.value = orderId
    editingOrderRevision.value = options.revision ?? null
    editingOptions.value = options.options ? { ...options.options } : null
    editingOriginalOptions.value = options.options ? { ...options.options } : null
    editingReservedStock.value = {}
    editingOriginalItems.value = {}
    editingPriceLayers.value = {}
    for (const item of options.originalItems || []) {
      const key = JSON.stringify([item.product_id, item.variant_id || null])
      editingOriginalItems.value[key] = (editingOriginalItems.value[key] || 0) + Number(item.quantity || 0)
      ;(editingPriceLayers.value[key] ||= []).push({ quantity: Number(item.quantity || 0), price: Number(item.price_per_unit || 0) })
    }
    for (const item of options.reservedItems || []) {
      const key = JSON.stringify([item.product_id, item.variant_id || null])
      editingReservedStock.value[key] = (editingReservedStock.value[key] || 0) + Number(item.quantity || 0)
    }
    saveEditState()
  }

  function updateEditingOptions(patch: Partial<EditingOrderOptions>) {
    if (!editingOrderId.value) return
    if (!editingOptions.value) {
      editingOptions.value = { deliveryType: 'pickup', paymentMethod: 'cash', redeem: false, ...patch }
    } else {
      editingOptions.value = { ...editingOptions.value, ...patch }
    }
    saveEditState()
  }

  function finishOrderEdit() {
    editingOrderId.value = null
    editingOrderRevision.value = null
    editingReservedStock.value = {}
    editingOriginalItems.value = {}
    editingPriceLayers.value = {}
    editingOptions.value = null
    editingOriginalOptions.value = null
    saveEditState()
  }

  function clearOrderEdit() {
    finishOrderEdit()
  }

  // Initialize on store creation
  loadFromStorage()
  loadEditState()

  return {
    items,
    lots,
    hasContent,
    lotsTotalAmount,
    nonRedeemableLotsAmount,
    nonAccruableLotsAmount,
    cashbackEligibleRedemptionTotal,
    editingOrderId,
    editingOrderRevision,
    editingReservedStock,
    editingOriginalItems,
    editingPriceLayers,
    itemTotal,
    editingOptions,
    editingOriginalOptions,
    updateEditingOptions,
    totalItems,
    totalAmount,
    countableWholesaleUnits,
    getItemQuantity,
    getTotalReservedQuantity,
    addItem,
    updateQuantity,
    removeItem,
    addLot,
    updateLot,
    removeLot,
    clearCart,
    replaceItemsFromOrder,
    startOrderEdit,
    finishOrderEdit,
    clearOrderEdit,
    syncItemPricesFromCatalog,
  }
})

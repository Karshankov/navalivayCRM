import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { Router } from 'vue-router'
import { useCartStore, type CartLot, type CartLotSelection } from './cart'
import { useCatalogStore } from './catalog'
import { withTelegramAuthHeaders } from '@/utils/telegramAuth'
import { getPreferredProductThumb, preloadImageUrlsPriority } from '@/utils/prefetchStorefront'

export interface PublicLotOption {
  key: string
  productId: string
  variantId: string | null
  productTitle: string
  groupName: string | null
  label: string
  colorCode: string | null
  colorImage: string | null
  image: string | null
  stock: number
  retailPrice: number
  displayPrice: number | null
}

export interface PublicLotModel {
  productId: string | null
  title: string
  options: PublicLotOption[]
}

export interface PublicLotFamily {
  id: string
  title: string
  description: string
  image: string | null
  kind: 'device' | 'line'
  minPrice: number | null
  maxPrice: number | null
  models: PublicLotModel[]
}

export interface PublicLotStep {
  id: string
  step_order: number
  short_label: string
  title: string
  subtitle: string
  required_qty: number
  step_pricing_mode: 'included' | 'catalog' | 'gift' | 'fixed_price' | 'discount_rub' | 'percent_discount'
  step_price_value: number
  badge_label: string
  families: PublicLotFamily[]
}

export interface PublicLot {
  id: string
  title: string
  kicker: string
  description: string
  image_url: string | null
  image_scale?: number
  image_offset_x?: number
  image_offset_y?: number
  theme: 'red' | 'blue' | 'graphite' | string
  cta_label: string
  pricing_mode: 'fixed' | 'dynamic' | 'discount_rub'
  fixed_price: number | null
  discount_rub?: number | null
  old_price: number | null
  cashback_accrual_enabled: boolean
  cashback_redemption_enabled: boolean
  cashback_level_progress_enabled: boolean
  is_active: boolean
  display_order: number
  detailsLoaded?: boolean
  steps: PublicLotStep[]
}

function haptic(type: 'light' | 'selection' | 'success') {
  try {
    const hf = (window as any)?.Telegram?.WebApp?.HapticFeedback
    if (!hf) return
    if (type === 'light') hf.impactOccurred?.('light')
    else if (type === 'selection') hf.selectionChanged?.()
    else if (type === 'success') hf.notificationOccurred?.('success')
  } catch {
    // ignore
  }
}

export const useLotsStore = defineStore('lots', () => {
  const lots = ref<PublicLot[]>([])
  const isLoading = ref(false)
  const isLoaded = ref(false)
  const lastFetchedAt = ref(0)
  const detailsFetchedAt = new Map<string, number>()
  const detailsInFlight = new Map<string, Promise<PublicLot | null>>()
  const DETAILS_CACHE_TTL_MS = 15_000

  // Активная сборка лота прямо внутри «Наш ассортимент» (CategoryView)
  const activeLot = ref<PublicLot | null>(null)
  const editingCartInstance = ref<CartLot | null>(null)
  const currentStepIndex = ref(0)
  // stepId -> optionKey -> { option, quantity }
  const selectionsByStep = ref<Record<string, Record<string, { option: PublicLotOption; quantity: number }>>>({})

  // Триггер анимации завершения сборки лота и подсветки кнопки «Оформить заказ»
  const lotAddedTick = ref(0)
  const showCompletionSuccess = ref(false)
  const showCartSpotlight = ref(false)
  const completionOrigin = ref<{ width: number; fromY: number } | null>(null)

  function setCompletionOrigin(origin: { width: number; fromY: number } | null) {
    completionOrigin.value = origin
  }

  const isAssembling = computed(() => Boolean(activeLot.value))
  const isSingleChoiceStep = computed(
    () => isAssembling.value && Number(currentStep.value?.required_qty || 0) === 1,
  )
  const isCurrentStepGift = computed(
    () => isAssembling.value && currentStep.value?.step_pricing_mode === 'gift',
  )

  const currentStep = computed<PublicLotStep | null>(() => {
    if (!activeLot.value) return null
    return activeLot.value.steps[currentStepIndex.value] || activeLot.value.steps[0] || null
  })

  const currentStepOptionsMap = computed(() => {
    const map = new Map<string, PublicLotOption>()
    const step = currentStep.value
    if (!step) return map
    for (const fam of step.families) {
      for (const model of fam.models) {
        for (const opt of model.options) {
          map.set(opt.key, opt)
        }
      }
    }
    return map
  })

  const currentStepAllowedProductIds = computed(() => {
    const set = new Set<string>()
    for (const opt of currentStepOptionsMap.value.values()) {
      set.add(String(opt.productId))
    }
    return set
  })

  const currentStepEntries = computed(() => {
    const step = currentStep.value
    if (!step) return []
    return Object.values(selectionsByStep.value[step.id] || {})
  })

  const currentStepSelectedCount = computed(() =>
    currentStepEntries.value.reduce((sum, e) => sum + e.quantity, 0),
  )

  const isCurrentStepComplete = computed(() => {
    const step = currentStep.value
    if (!step) return false
    return currentStepSelectedCount.value === step.required_qty
  })

  const computedLotTotal = computed(() => {
    if (!activeLot.value) return 0
    if (activeLot.value.pricing_mode === 'fixed') {
      return Number(activeLot.value.fixed_price || 0)
    }
    if (activeLot.value.pricing_mode === 'discount_rub') {
      let rawSum = 0
      for (const step of activeLot.value.steps) {
        const entries = Object.values(selectionsByStep.value[step.id] || {})
        for (const e of entries) {
          rawSum += Number(e.option.retailPrice || 0) * e.quantity
        }
      }
      const discounted = Math.max(0, rawSum - Number(activeLot.value.discount_rub || 0))
      return Math.round((discounted + Number.EPSILON) * 100) / 100
    }
    let sum = 0
    for (const step of activeLot.value.steps) {
      const entries = Object.values(selectionsByStep.value[step.id] || {})
      if (step.step_pricing_mode === 'gift') continue
      if (step.step_pricing_mode === 'fixed_price') {
        if (entries.length > 0) sum += Number(step.step_price_value || 0)
        continue
      }
      if (step.step_pricing_mode === 'discount_rub') {
        const stepRaw = entries.reduce((acc, e) => acc + Number(e.option.retailPrice || 0) * e.quantity, 0)
        sum += Math.max(0, stepRaw - Number(step.step_price_value || 0))
        continue
      }
      for (const e of entries) {
        const unit = e.option.displayPrice !== null ? e.option.displayPrice : e.option.retailPrice
        sum += unit * e.quantity
      }
    }
    return Math.round((sum + Number.EPSILON) * 100) / 100
  })

  function hasLoadedStepFamilies(lot: PublicLot | null | undefined): boolean {
    if (!lot || !Array.isArray(lot.steps) || lot.steps.length === 0) return false
    if (lot.detailsLoaded) return true
    return lot.steps.every((s) => Array.isArray(s.families) && s.families.length > 0)
  }

  function mergeLotList(incoming: PublicLot[]) {
    const prevById = new Map(lots.value.map((l) => [l.id, l]))
    lots.value = incoming.map((item) => {
      if (hasLoadedStepFamilies(item)) return { ...item, detailsLoaded: true }
      const prev = prevById.get(item.id)
      if (prev && hasLoadedStepFamilies(prev)) {
        return { ...item, detailsLoaded: true, steps: prev.steps }
      }
      return item
    })
  }

  function hasFreshDetails(lot: PublicLot | null | undefined): boolean {
    if (!hasLoadedStepFamilies(lot)) return false
    const ts = lot?.id ? detailsFetchedAt.get(lot.id) || 0 : 0
    return ts > 0 && Date.now() - ts < DETAILS_CACHE_TTL_MS
  }

  function warmStepImages(step: PublicLotStep | null | undefined, priority = true) {
    if (!step || typeof window === 'undefined') return
    const catalogStore = useCatalogStore()
    const allowedIds = new Set<string>()
    const urls: string[] = []
    for (const fam of step.families) {
      if (fam.image) urls.push(fam.image)
      for (const m of fam.models) {
        for (const o of m.options) {
          allowedIds.add(String(o.productId))
        }
      }
    }
    const groupIds = new Set<string>()
    const thumbLimit = priority ? 24 : 12
    let thumbsAdded = 0
    for (const p of catalogStore.allProducts) {
      if (!allowedIds.has(String(p.id))) continue
      if (p.groupId && !groupIds.has(p.groupId)) {
        groupIds.add(p.groupId)
        const groupCover = catalogStore.getGroupImage(p.groupId)
        if (groupCover) urls.push(groupCover)
      }
      if (thumbsAdded < thumbLimit) {
        const thumb = getPreferredProductThumb(p)
        if (thumb) {
          urls.push(thumb)
          thumbsAdded += 1
        }
      }
    }
    preloadImageUrlsPriority(urls, priority ? 6 : 3)
  }

  function prefetchLotDetailsIdle() {
    if (typeof window === 'undefined' || import.meta.env.MODE === 'test') return
    const pending = lots.value.filter((l) => !hasFreshDetails(l)).slice(0, 3)
    if (!pending.length) return
    const run = () => {
      void (async () => {
        for (const lot of pending) {
          const detailed = await fetchLotDetails(lot.id)
          if (detailed?.steps?.[0]) {
            warmStepImages(detailed.steps[0], false)
          }
        }
      })()
    }
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(run, { timeout: 1500 })
    } else {
      window.setTimeout(run, 300)
    }
  }

  function hydrateFromBootstrap(rawLots: unknown): boolean {
    if (!Array.isArray(rawLots)) return false
    mergeLotList(rawLots as PublicLot[])
    isLoaded.value = true
    lastFetchedAt.value = Date.now()
    prefetchLotDetailsIdle()
    return true
  }

  async function fetchLots(force = false, options?: { signal?: AbortSignal; summary?: boolean }) {
    if (!force && isLoaded.value && Date.now() - lastFetchedAt.value < 20_000) {
      return lots.value
    }
    const useSummary = options?.summary !== false
    isLoading.value = true
    try {
      const response = await fetch(useSummary ? '/api/lots?summary=1' : '/api/lots', {
        credentials: 'include',
        headers: withTelegramAuthHeaders(),
        signal: options?.signal,
      })
      if (!response.ok) return lots.value
      const data = await response.json()
      mergeLotList(Array.isArray(data?.lots) ? data.lots : [])
      isLoaded.value = true
      lastFetchedAt.value = Date.now()
      if (useSummary) prefetchLotDetailsIdle()
      return lots.value
    } catch (error) {
      console.error('[lots] failed to fetch public lots:', error)
      return lots.value
    } finally {
      isLoading.value = false
    }
  }

  async function fetchLotDetails(lotId: string): Promise<PublicLot | null> {
    const existing = detailsInFlight.get(lotId)
    if (existing) return existing
    const promise = (async () => {
      try {
        const response = await fetch(`/api/lots/${encodeURIComponent(lotId)}`, {
          credentials: 'include',
          headers: withTelegramAuthHeaders(),
        })
        if (!response.ok) return null
        const data = await response.json()
        const detailed = data?.lot as PublicLot | undefined
        if (!detailed) return null
        const normalized: PublicLot = { ...detailed, detailsLoaded: true }
        detailsFetchedAt.set(normalized.id, Date.now())
        const idx = lots.value.findIndex((l) => l.id === normalized.id)
        if (idx >= 0) {
          lots.value.splice(idx, 1, normalized)
        } else {
          lots.value.push(normalized)
        }
        return normalized
      } catch (error) {
        console.error('[lots] failed to fetch lot details:', error)
        return null
      } finally {
        detailsInFlight.delete(lotId)
      }
    })()
    detailsInFlight.set(lotId, promise)
    return promise
  }

  function findOptionInStep(step: PublicLotStep, productId: string, variantId: string | null): PublicLotOption | null {
    const key = `${productId}::${variantId || ''}`
    for (const fam of step.families) {
      for (const model of fam.models) {
        for (const opt of model.options) {
          if (opt.key === key) return opt
        }
      }
    }
    return null
  }

  /**
   * Находит slug категории в каталоге, в которой лежат товары указанного шага.
   */
  async function resolveCategorySlugForStep(step: PublicLotStep): Promise<string> {
    const catalogStore = useCatalogStore()
    if (!catalogStore.categories.length) {
      await catalogStore.fetchCategories().catch(() => {})
    }
    if (!catalogStore.allProducts.length) {
      await catalogStore.fetchAllProducts().catch(() => {})
    }
    const allowedIds = new Set<string>()
    for (const fam of step.families) {
      for (const m of fam.models) {
        for (const o of m.options) allowedIds.add(o.productId)
      }
    }
    for (const p of catalogStore.allProducts) {
      if (!allowedIds.has(p.id)) continue
      const cat = catalogStore.categories.find((c) => c.id === p.categoryId)
      if (cat?.slug) return cat.slug
    }
    return catalogStore.categories[0]?.slug || 'zhidkosti'
  }

  async function startLotAssembly(lot: PublicLot, router: Router, editingInstance: CartLot | null = null) {
    const catalogStore = useCatalogStore()
    const needDetails = !hasFreshDetails(lot)
    const [fetchedLot] = await Promise.all([
      needDetails ? fetchLotDetails(lot.id) : Promise.resolve(lot),
      !catalogStore.categories.length ? catalogStore.fetchCategories().catch(() => {}) : Promise.resolve(),
      !catalogStore.allProducts.length ? catalogStore.fetchAllProducts().catch(() => {}) : Promise.resolve(),
    ])
    const resolvedLot = fetchedLot || (hasLoadedStepFamilies(lot) ? lot : null)
    if (!resolvedLot) return
    activeLot.value = resolvedLot
    editingCartInstance.value = editingInstance
    currentStepIndex.value = 0
    selectionsByStep.value = {}
    completionOrigin.value = null
    showCompletionSuccess.value = false
    showCartSpotlight.value = false

    if (editingInstance && editingInstance.lotId === resolvedLot.id) {
      for (const sel of editingInstance.selections) {
        const step = resolvedLot.steps.find((s) => s.id === sel.stepId)
        if (!step) continue
        const opt = findOptionInStep(step, sel.productId, sel.variantId || null)
        if (!opt) continue
        if (!selectionsByStep.value[step.id]) selectionsByStep.value[step.id] = {}
        selectionsByStep.value[step.id][opt.key] = { option: opt, quantity: sel.quantity }
      }
    }

    const firstStep = resolvedLot.steps[0]
    if (firstStep) {
      warmStepImages(firstStep, true)
      if (resolvedLot.steps[1]) {
        warmStepImages(resolvedLot.steps[1], false)
      }
      const slug = await resolveCategorySlugForStep(firstStep)
      await router.push({ name: 'category', params: { slug } })
    }
  }

  async function startLotAssemblyById(lotId: string, router: Router, editingInstance: CartLot | null = null) {
    const cached = lots.value.find((l) => l.id === lotId && hasLoadedStepFamilies(l))
    const found = cached || (await fetchLotDetails(lotId))
    if (found) {
      await startLotAssembly(found, router, editingInstance)
      return true
    }
    return false
  }

  function getStepOptionQty(productId: string, variantId: string | null = null): number {
    const step = currentStep.value
    if (!step) return 0
    const key = `${productId}::${variantId || ''}`
    return selectionsByStep.value[step.id]?.[key]?.quantity || 0
  }

  function getStepVariantQtyMap(): Map<string, number> {
    const map = new Map<string, number>()
    const step = currentStep.value
    if (!step) return map
    const entries = Object.values(selectionsByStep.value[step.id] || {})
    for (const e of entries) {
      if (e.option.variantId) {
        map.set(e.option.variantId, (map.get(e.option.variantId) ?? 0) + e.quantity)
      }
    }
    return map
  }

  function getRemainingStockForOption(stepId: string, opt: PublicLotOption): number {
    const cartStore = useCartStore()
    const excludeInstanceId = editingCartInstance.value?.instanceId || null
    const usedInCart = cartStore.getTotalReservedQuantity(opt.productId, opt.variantId, excludeInstanceId)
    const editReservedKey = JSON.stringify([opt.productId, opt.variantId || null])
    const orderReserved = cartStore.editingOrderId
      ? Number(cartStore.editingReservedStock[editReservedKey] || 0)
      : 0
    let usedInOtherSteps = 0
    for (const [sId, map] of Object.entries(selectionsByStep.value)) {
      if (sId === stepId) continue
      usedInOtherSteps += map[opt.key]?.quantity || 0
    }
    return Math.max(0, Number(opt.stock || 0) + orderReserved - usedInCart - usedInOtherSteps)
  }

  function selectOptionInCurrentStep(
    productId: string,
    variantId: string | null,
    delta: number,
    options?: { toggle?: boolean },
  ) {
    const step = currentStep.value
    if (!step) return
    const key = `${productId}::${variantId || ''}`
    const opt = currentStepOptionsMap.value.get(key)
    if (!opt) return

    const currentQty = selectionsByStep.value[step.id]?.[key]?.quantity || 0

    if (delta > 0) {
      const remaining = getRemainingStockForOption(step.id, opt)
      if (step.required_qty === 1) {
        if (currentQty >= 1 && options?.toggle) {
          haptic('light')
          selectionsByStep.value = {
            ...selectionsByStep.value,
            [step.id]: {},
          }
          return
        }
        if (remaining < 1) return
        haptic('light')
        selectionsByStep.value = {
          ...selectionsByStep.value,
          [step.id]: { [key]: { option: opt, quantity: 1 } },
        }
        return
      }
      if (currentStepSelectedCount.value >= step.required_qty) return
      if (currentQty >= remaining) return
      haptic('light')
      const nextStepMap = { ...(selectionsByStep.value[step.id] || {}) }
      nextStepMap[key] = { option: opt, quantity: currentQty + 1 }
      selectionsByStep.value = {
        ...selectionsByStep.value,
        [step.id]: nextStepMap,
      }
    } else if (delta < 0) {
      if (currentQty <= 0) return
      haptic('light')
      const nextStepMap = { ...(selectionsByStep.value[step.id] || {}) }
      const nextQty = currentQty + delta
      if (nextQty <= 0) {
        delete nextStepMap[key]
      } else {
        nextStepMap[key] = { option: opt, quantity: nextQty }
      }
      selectionsByStep.value = {
        ...selectionsByStep.value,
        [step.id]: nextStepMap,
      }
    }
  }

  async function goToStep(idx: number, router: Router) {
    if (!activeLot.value) return
    if (idx < 0 || idx >= activeLot.value.steps.length) return
    haptic('selection')
    currentStepIndex.value = idx
    const step = activeLot.value.steps[idx]
    if (step) {
      warmStepImages(step, true)
      if (activeLot.value.steps[idx + 1]) {
        warmStepImages(activeLot.value.steps[idx + 1], false)
      }
      const slug = await resolveCategorySlugForStep(step)
      if (router.currentRoute.value.params.slug !== slug) {
        await router.replace({ name: 'category', params: { slug } })
      }
    }
  }

  async function nextOrComplete(router: Router) {
    if (!activeLot.value || !isCurrentStepComplete.value) return
    if (currentStepIndex.value < activeLot.value.steps.length - 1) {
      await goToStep(currentStepIndex.value + 1, router)
      return
    }
    await completeAssembly(router)
  }

  async function completeAssembly(router: Router) {
    if (!activeLot.value) return
    const cartStore = useCartStore()
    const lot = activeLot.value
    const flatSelections: CartLotSelection[] = []

    for (const step of lot.steps) {
      const entries = Object.values(selectionsByStep.value[step.id] || {})
      for (const e of entries) {
        flatSelections.push({
          stepId: step.id,
          stepLabel: step.short_label,
          productId: e.option.productId,
          productTitle: e.option.productTitle,
          groupName: e.option.groupName,
          variantId: e.option.variantId,
          variantName: e.option.variantId ? e.option.label : null,
          image: e.option.image,
          quantity: e.quantity,
          unitPriceRub: e.option.displayPrice !== null ? e.option.displayPrice : e.option.retailPrice,
          isGift: lot.pricing_mode === 'dynamic' && step.step_pricing_mode === 'gift',
        })
      }
    }

    const payload = {
      lotId: lot.id,
      title: lot.title.replace(/\n/g, ' '),
      kicker: lot.kicker,
      image: lot.image_url,
      priceRub: computedLotTotal.value,
      cashbackAccrual: lot.cashback_accrual_enabled,
      cashbackRedemption: lot.cashback_redemption_enabled,
      cashbackLevelProgress: lot.cashback_level_progress_enabled,
      selections: flatSelections,
    }

    const wasEditing = Boolean(editingCartInstance.value)
    if (wasEditing && editingCartInstance.value) {
      cartStore.updateLot(editingCartInstance.value.instanceId, payload)
    } else {
      cartStore.addLot(payload)
    }

    activeLot.value = null
    editingCartInstance.value = null
    selectionsByStep.value = {}
    currentStepIndex.value = 0

    haptic('success')
    lotAddedTick.value += 1

    if (wasEditing) {
      completionOrigin.value = null
      await router.push({ name: 'checkout' })
    } else {
      showCompletionSuccess.value = true
      window.setTimeout(() => {
        showCompletionSuccess.value = false
        showCartSpotlight.value = true
      }, 2150)
    }
  }

  function dismissCartSpotlight() {
    showCartSpotlight.value = false
    completionOrigin.value = null
  }

  function resetAssembly() {
    activeLot.value = null
    editingCartInstance.value = null
    selectionsByStep.value = {}
    currentStepIndex.value = 0
    completionOrigin.value = null
  }

  async function cancelAssembly(router: Router) {
    const wasEditing = Boolean(editingCartInstance.value)
    resetAssembly()
    if (wasEditing) {
      await router.push({ name: 'checkout' })
    }
  }

  return {
    lots,
    isLoading,
    isLoaded,
    lastFetchedAt,
    hydrateFromBootstrap,
    activeLot,
    editingCartInstance,
    currentStepIndex,
    isAssembling,
    isSingleChoiceStep,
    isCurrentStepGift,
    currentStep,
    currentStepAllowedProductIds,
    currentStepEntries,
    currentStepSelectedCount,
    isCurrentStepComplete,
    computedLotTotal,
    lotAddedTick,
    showCompletionSuccess,
    showCartSpotlight,
    completionOrigin,
    setCompletionOrigin,
    dismissCartSpotlight,
    fetchLots,
    startLotAssembly,
    startLotAssemblyById,
    getStepOptionQty,
    getStepVariantQtyMap,
    selectOptionInCurrentStep,
    goToStep,
    nextOrComplete,
    completeAssembly,
    cancelAssembly,
    resetAssembly,
  }
})

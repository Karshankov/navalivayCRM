import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { CartLot } from './cart'
import { withTelegramAuthHeaders } from '@/utils/telegramAuth'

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
  step_pricing_mode: 'included' | 'catalog' | 'gift' | 'fixed_price' | 'percent_discount'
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
  theme: 'red' | 'blue' | 'graphite'
  cta_label: string
  pricing_mode: 'fixed' | 'dynamic'
  fixed_price: number | null
  old_price: number | null
  cashback_accrual_enabled: boolean
  cashback_redemption_enabled: boolean
  cashback_level_progress_enabled: boolean
  is_active: boolean
  display_order: number
  steps: PublicLotStep[]
}

export const useLotsStore = defineStore('lots', () => {
  const lots = ref<PublicLot[]>([])
  const isLoading = ref(false)
  const lastFetchedAt = ref(0)
  const activeLot = ref<PublicLot | null>(null)
  const editingCartInstance = ref<CartLot | null>(null)
  const showAssortmentGuide = ref(false)

  async function fetchLots(force = false) {
    if (!force && lots.value.length > 0 && Date.now() - lastFetchedAt.value < 20_000) {
      return lots.value
    }
    isLoading.value = true
    try {
      const response = await fetch('/api/lots', {
        credentials: 'include',
        headers: withTelegramAuthHeaders(),
      })
      if (!response.ok) return lots.value
      const data = await response.json()
      lots.value = Array.isArray(data?.lots) ? data.lots : []
      lastFetchedAt.value = Date.now()
      return lots.value
    } catch (error) {
      console.error('[lots] failed to fetch public lots:', error)
      return lots.value
    } finally {
      isLoading.value = false
    }
  }

  function openLotBuilder(lot: PublicLot, editingInstance: CartLot | null = null) {
    activeLot.value = lot
    editingCartInstance.value = editingInstance
  }

  async function openLotBuilderById(lotId: string, editingInstance: CartLot | null = null) {
    if (!lots.value.length) {
      await fetchLots(true)
    }
    const found = lots.value.find((l) => l.id === lotId)
    if (found) {
      openLotBuilder(found, editingInstance)
      return true
    }
    return false
  }

  function closeLotBuilder() {
    activeLot.value = null
    editingCartInstance.value = null
  }

  function triggerAssortmentGuide() {
    showAssortmentGuide.value = true
  }

  function dismissAssortmentGuide() {
    showAssortmentGuide.value = false
  }

  return {
    lots,
    isLoading,
    lastFetchedAt,
    activeLot,
    editingCartInstance,
    showAssortmentGuide,
    fetchLots,
    openLotBuilder,
    openLotBuilderById,
    closeLotBuilder,
    triggerAssortmentGuide,
    dismissAssortmentGuide,
  }
})

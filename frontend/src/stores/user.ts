import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { withTelegramAuthHeaders } from '@/utils/telegramAuth'

export interface CashbackOrderTier {
  min_order_byn: number
  rate: number
}

export interface CashbackSummary {
  balanceMinor: number
  lifetimeSpentMinor?: number
  yearSpentMinor: number
  level: 1 | 2
  manualLevelOverride: number | null
  rate: number
  maxRate?: number
  nextLevelRate?: number | null
  frozen: boolean
  nextLevelAt: number | null
  orderTiers?: CashbackOrderTier[]
  // Ограничения списания — показываем в чекауте.
  minRedemptionMinor: number
  maxRedemptionPercent: number
  redeemableMinor: number
}

export interface ReferralSummary {
  count: number
  total_earned_minor: number
  can_invite: boolean
  cannot_invite_reason?: string | null
  program_status: 'active' | 'paused_new' | 'paused_all'
}

export interface ReferralFriendItem {
  customer_id: string
  name: string
  username: string | null
  completed_orders: number
  completed_amount_minor: number
  required_amount_minor: number | null
  reward_minor: number | null
  reward_status: 'pending' | 'rewarded' | 'legacy'
  rewarded_at: string | null
  joined_at: string | null
}

export interface ReferralPayoutItem {
  id: string
  amount_minor: number
  note: string
  created_at: string
}

export interface ReferralOverview {
  program_status: 'active' | 'paused_new' | 'paused_all'
  can_invite: boolean
  cannot_invite_reason: string | null
  terms: {
    required_amount_minor: number
    reward_minor: number
    conditions_source: 'global' | 'custom'
  }
  invited_by: {
    customer_id: string
    name: string
    username: string | null
    joined_at: string
  } | null
  referrals: ReferralFriendItem[]
  total_earned_minor: number
  payout_history: ReferralPayoutItem[]
}

export interface UserProfile {
  id: string | null
  telegramId: string
  telegramUsername: string | null
  firstName: string | null
  lastName: string | null
  photoUrl: string | null
  totalOrders: number
  totalSpent: number
  memberSince: string | null
  cashback: CashbackSummary | null
  referral?: ReferralSummary | null
}

export class CustomerProfileHttpError extends Error {
  constructor(public readonly status: number, public readonly body: unknown) {
    super('Не удалось загрузить профиль')
    this.name = 'CustomerProfileHttpError'
  }
}

export interface CustomerCardPaymentStatus {
  enabled: boolean
  max_order_minor: number
  cooldown_hours?: number
  cooldown_days: number
  cooldown_until: string | null
  has_active_card_order?: boolean
  request_cooldown_until: string | null
  card_available: boolean
  // Общие (магазинные) лимиты оплаты картой — внутренняя механика.
  limits: {
    monthly_limit_minor: number
    spent_month_minor: number
    remaining_month_minor: number
    daily_limit_minor: number
    spent_today_minor: number
    reserved_minor: number
    remaining_today_minor: number
    // false — общий дневной лимит по карте исчерпан.
    can_start_order?: boolean
  }
}

export const useUserStore = defineStore('user', () => {
  const profile = ref<UserProfile | null>(null)
  const cardPaymentStatus = ref<CustomerCardPaymentStatus | null>(null)
  const isLoadingCardPaymentStatus = ref(false)
  const isLoading = ref(false)
  const lastFetchedAt = ref(0)
  const error = ref<string | null>(null)

  const displayName = computed(() => {
    if (!profile.value) return 'Пользователь'
    const { firstName, lastName } = profile.value
    if (firstName && lastName) return `${firstName} ${lastName}`
    if (firstName) return firstName
    return 'Пользователь'
  })

  const hasUsername = computed(() => {
    return Boolean(profile.value?.telegramUsername)
  })

  const photoUrl = computed(() => {
    return profile.value?.photoUrl || null
  })

  function getTelegramUser() {
    if (typeof window === 'undefined') return null
    return window.Telegram?.WebApp?.initDataUnsafe?.user ?? null
  }

  async function fetchProfile(
    telegramId?: string,
    options: { strict?: boolean; signal?: AbortSignal } = {},
  ): Promise<void> {
    const tgUser = getTelegramUser()
    const id = telegramId || (tgUser?.id ? String(tgUser.id) : null)

    if (!id && !options.strict) {
      // No Telegram context - use local data from initDataUnsafe
      if (tgUser) {
        profile.value = {
          id: null,
          telegramId: String(tgUser.id),
          telegramUsername: tgUser.username || null,
          firstName: tgUser.first_name || null,
          lastName: tgUser.last_name || null,
          photoUrl: tgUser.photo_url || null,
          totalOrders: 0,
          totalSpent: 0,
          memberSince: null,
          cashback: null,
        }
      }
      return
    }

    isLoading.value = true
    error.value = null

    try {
      const path = id ? `/api/customer/me?telegram_id=${encodeURIComponent(id)}` : '/api/customer/me'
      const response = await fetch(path, {
        headers: withTelegramAuthHeaders(),
        signal: options.signal,
      })

      if (!response.ok) {
        if (options.strict) {
          const body: unknown = await response.json().catch(() => null)
          options.signal?.throwIfAborted()
          throw new CustomerProfileHttpError(response.status, body)
        }
        throw new Error('Не удалось загрузить профиль')
      }

      const data = await response.json()
      options.signal?.throwIfAborted()
      if (options.strict && (typeof data?.found !== 'boolean' || !data.telegram_id)) {
        throw new Error('Некорректный ответ профиля')
      }
      const fallback = options.strict ? null : tgUser

      profile.value = {
        id: data.id || null,
        telegramId: data.telegram_id || id || '',
        telegramUsername: data.telegram_username || fallback?.username || null,
        firstName: data.first_name || fallback?.first_name || null,
        lastName: data.last_name || fallback?.last_name || null,
        photoUrl: data.photo_url || fallback?.photo_url || null,
        totalOrders: data.total_orders || 0,
        totalSpent: data.total_spent || 0,
        memberSince: data.member_since || null,
        cashback: data.cashback || null,
        referral: data.referral || null,
      }
      lastFetchedAt.value = Date.now()
    } catch (e: any) {
      if (options.signal?.aborted) throw e
      console.error('[UserStore] Failed to fetch profile:', e)
      error.value = e?.message || 'Ошибка загрузки профиля'
      if (options.strict) throw e

      // Fallback to Telegram data
      if (tgUser) {
        profile.value = {
          id: null,
          telegramId: String(tgUser.id),
          telegramUsername: tgUser.username || null,
          firstName: tgUser.first_name || null,
          lastName: tgUser.last_name || null,
          photoUrl: tgUser.photo_url || null,
          totalOrders: 0,
          totalSpent: 0,
          memberSince: null,
          cashback: null,
        }
      }
    } finally {
      isLoading.value = false
    }
  }

  function hydrateFromBootstrap(data: any): boolean {
    if (!data || typeof data.found !== 'boolean' || !data.telegram_id) {
      return false
    }
    profile.value = {
      id: data.id || null,
      telegramId: String(data.telegram_id),
      telegramUsername: data.telegram_username || null,
      firstName: data.first_name || null,
      lastName: data.last_name || null,
      photoUrl: data.photo_url || null,
      totalOrders: data.total_orders || 0,
      totalSpent: data.total_spent || 0,
      memberSince: data.member_since || null,
      cashback: data.cashback || null,
      referral: data.referral || null,
    }
    error.value = null
    lastFetchedAt.value = Date.now()
    return true
  }

  async function fetchCardPaymentStatus(): Promise<void> {
    isLoadingCardPaymentStatus.value = true
    try {
      const response = await fetch('/api/card-payment/status', {
        headers: withTelegramAuthHeaders(),
      })
      if (!response.ok) {
        cardPaymentStatus.value = null
        return
      }
      cardPaymentStatus.value = await response.json()
    } catch (e) {
      console.warn('[UserStore] Failed to fetch card payment status:', e)
      cardPaymentStatus.value = null
    } finally {
      isLoadingCardPaymentStatus.value = false
    }
  }

  async function fetchReferralOverview(): Promise<ReferralOverview> {
    const response = await fetch('/api/referrals/me', {
      credentials: 'include',
      cache: 'no-store',
      headers: withTelegramAuthHeaders(),
    })
    if (!response.ok) {
      throw new Error('Не удалось загрузить реферальные данные')
    }
    return response.json()
  }

  async function createReferralInviteLink(): Promise<{
    id: string;
    token: string;
    start_param: string;
    url: string;
    prepared_message_id?: string | null;
    share_text?: string | null;
  }> {
    const response = await fetch('/api/referrals/invite-links', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: withTelegramAuthHeaders({ 'Content-Type': 'application/json' }),
    })
    const data = await response.json().catch(() => null)
    if (!response.ok || !data?.url) {
      const err: any = new Error(data?.message || 'Не удалось создать ссылку')
      err.code = data?.error || 'invite_link_failed'
      throw err
    }
    return data
  }

  return {
    profile,
    cardPaymentStatus,
    isLoadingCardPaymentStatus,
    isLoading,
    lastFetchedAt,
    error,
    displayName,
    hasUsername,
    photoUrl,
    fetchProfile,
    hydrateFromBootstrap,
    fetchCardPaymentStatus,
    fetchReferralOverview,
    createReferralInviteLink,
  }
})

import { defineStore } from 'pinia'
import { ref } from 'vue'
import { $fetch } from '@/utils/http'

export interface BadWeatherTier {
  min_order_byn: number
  discount_byn: number
}

export interface BadWeatherPublicConfig {
  enabled: boolean
  tiers: BadWeatherTier[]
  screen_title: string
  screen_subtitle: string
  read_seconds: number
}

export interface PublicSettings {
  manager_telegram: string
  /** Имя бота без @ для ссылок t.me/...?startapp= */
  telegram_bot_username: string
  /** Сегмент t.me/bot/SHORT/app — из BotFather; для compact-ссылок direct link */
  telegram_mini_app_short_name: string
  // Минимальная сумма для доставки
  min_delivery_amount: string
  min_delivery_banner_image: string
  min_delivery_banner_button_text: string
  min_delivery_banner_button_color: string
  // Баннер условий доставки (fullscreen)
  delivery_conditions_image: string
  // Текст перед финальным подтверждением заказа
  order_confirmation_text: string
  order_agreement_main_text: string
  order_agreement_small_text: string
  // Редирект в Telegram после заказа
  order_redirect_telegram: string
  order_redirect_text_template: string
  // Новогодний снег на витрине
  snowfall_enabled?: boolean
  // Акция «Плохая погода»
  bad_weather?: BadWeatherPublicConfig
}

export const useSettingsStore = defineStore('settings', () => {
  // State
  const settings = ref<PublicSettings>({
    manager_telegram: 'dmitriy_mityuk',
    telegram_bot_username: '',
    telegram_mini_app_short_name: '',
    min_delivery_amount: '0',
    min_delivery_banner_image: '',
    min_delivery_banner_button_text: 'Понятно',
    min_delivery_banner_button_color: '#FFD700',
    delivery_conditions_image: '',
    order_confirmation_text: 'Пожалуйста, проверьте заказ и подтвердите, что согласны с условиями оформления и заберёте заказ в выбранный срок.',
    order_agreement_main_text: 'Нажав кнопку «Оформить заказ», вы автоматически соглашаетесь с условиями оформления заказа.',
    order_agreement_small_text: 'Проверьте состав заказа перед отправкой.',
    order_redirect_telegram: '',
    order_redirect_text_template: 'Здравствуйте, хочу уточнить по покупке',
    snowfall_enabled: false
  })
  const isLoading = ref(false)
  const error = ref<string | null>(null)

  // Actions
  async function fetchSettings() {
    try {
      isLoading.value = true
      error.value = null

      const response = await $fetch<PublicSettings>('/api/settings')
      settings.value = response
      return response
    } catch (err: any) {
      console.error('[settings] Failed to fetch settings:', err)
      error.value = 'Failed to fetch settings'
      // Не кидаем ошибку, используем дефолтные значения
    } finally {
      isLoading.value = false
    }
  }

  function hydrateFromBootstrap(data: PublicSettings | null | undefined): boolean {
    if (!data || typeof data.telegram_bot_username !== 'string') {
      return false
    }
    settings.value = data
    error.value = null
    return true
  }

  return {
    // State
    settings,
    isLoading,
    error,
    
    // Actions
    fetchSettings,
    hydrateFromBootstrap
  }
})
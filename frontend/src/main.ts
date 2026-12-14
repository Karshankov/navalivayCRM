import 'virtual:uno.css'
import '@/styles/navalivay-theme.css'
import '@/assets/main.css'
import '@/styles/catalog-expand.css'
import '@/styles/tactile-motion.css'
import '@/styles/dark-theme.css'
import '@/assets/fly-to-cart.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import { applyTelegramWholesaleStartParam } from '@/utils/telegramMiniAppContext'
import { loadTelegramWebAppSdk } from '@/utils/loadTelegramWebAppSdk'
import { applyDevTelegramMockIfNeeded } from '@/utils/devTelegramMock'

function initTelegramChrome() {
  if (!window.Telegram?.WebApp) return
  const tg = window.Telegram.WebApp
  tg.ready()
  // Не вызываем expand(): иначе витрина всегда на полный экран. Компактный лист как на скрине
  // остаётся, если клиент открыл мини-приложение в обычном режиме (см. mode=compact в ссылке / BotFather).
}

async function bootstrap() {
  applyDevTelegramMockIfNeeded()
  const telegramReady = loadTelegramWebAppSdk().then(initTelegramChrome).catch(() => undefined)

  const app = createApp(App)
  app.use(createPinia())
  app.use(router)

  app.mount('#app')

  if (
    import.meta.env.PROD &&
    typeof window !== 'undefined' &&
    !window.location.pathname.startsWith('/admin') &&
    'serviceWorker' in navigator
  ) {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  }

  await Promise.all([telegramReady, router.isReady()])
  await applyTelegramWholesaleStartParam(router)
}

void bootstrap()

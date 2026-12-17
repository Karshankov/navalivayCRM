import { createApp, h, ref } from 'vue'
import RezonanceLaunch from './components/rezonance/RezonanceLaunch.vue'

type Screen = 'returning' | 'referral' | 'no-username' | 'offline' | 'blocked' | 'link-exhausted' | 'link-invalid'
const allowed: Screen[] = ['returning', 'referral', 'no-username', 'offline', 'blocked', 'link-exhausted', 'link-invalid']
const requested = new URLSearchParams(location.search).get('screen') as Screen
const screen = allowed.includes(requested) ? requested : 'returning'

createApp({
  setup() {
    const errorVersion = ref(0)
    return () => h(RezonanceLaunch, {
      screen,
      firstName: 'Александр',
      blockReason: 'Пример причины блокировки',
      busy: false,
      errorVersion: errorVersion.value,
      onCheckReferral: () => errorVersion.value++,
      onCheckUsername: () => errorVersion.value++,
      onRetry: () => location.reload(),
    })
  },
}).mount('#app')

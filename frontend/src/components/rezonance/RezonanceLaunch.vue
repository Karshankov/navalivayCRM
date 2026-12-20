<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import RezonanceIntro from './RezonanceIntro.vue'
import './reference.css'
import './transitions.css'

type Screen = 'pending' | 'returning' | 'referral' | 'no-username' | 'offline' | 'blocked' | 'link-exhausted' | 'link-invalid'

const props = withDefaults(defineProps<{
  screen: Screen
  firstName?: string | null
  blockReason?: string | null
  busy?: boolean
  errorVersion?: number
  photoUrl?: string | null
  inviteErrorVisible?: boolean
  inviteErrorKey?: number
}>(), { busy: false, errorVersion: 0, photoUrl: null, inviteErrorVisible: false, inviteErrorKey: 0 })

const emit = defineEmits<{
  continue: []
  invite: []
  'check-referral': [username: string]
  'check-username': []
  retry: []
  'intro-settled': []
}>()

const introDuration = 2500
const errorDuration = 4350
const usernamePattern = /^@?[A-Za-z0-9_]{5,32}$/
const activeScreen = ref<Screen>(props.screen === 'offline' ? 'offline' : 'pending')
const stageId: Record<Screen, string> = {
  pending: 'stage-full-1',
  returning: 'stage-full-1',
  referral: 'stage-full-2',
  'no-username': 'stage-full-3',
  offline: 'stage-full-4',
  blocked: 'stage-full-5',
  'link-exhausted': 'stage-full-5',
  'link-invalid': 'stage-full-5',
}

const root = ref<HTMLElement>()
const stage = ref<HTMLElement>()
const referralWelcomeRef = ref<HTMLElement>()
const field = ref<HTMLInputElement>()
const inviter = ref('')
const clipboardMessage = ref('')
const clipboardBusy = ref(false)
const errorActive = ref(false)
const direct = ref(false)
const dockStart = ref(1000000000)
const captionStart = ref(introDuration + 940)
const kbShiftPx = ref(0)
let viewportRaf: number | null = null
const stageStyle = computed(() => ({
  '--welcome-start': dockStart.value + 'ms',
  '--dock-type-delay': (direct.value ? -60 : captionStart.value) + 'ms',
  '--panel-start': direct.value ? '-1000ms' : '0ms',
  '--dock-y': '-33%',
  '--dock-scale': '.66',
  '--dock-alpha': '1',
  '--step-y': '18px',
  '--ref-kb-shift': kbShiftPx.value ? `${kbShiftPx.value}px` : '0px',
}))

let mounted = false
let startedAt = 0
let revealTimer: number | undefined
let errorTimer: number | undefined
let errorRun = 0
let clipboardRun = 0
let motionPreference: MediaQueryList | undefined

function syncScreen() {
  if (!mounted) return
  window.clearTimeout(revealTimer)
  const target = props.screen
  const previous = activeScreen.value
  if (target === previous) return

  if (target === 'pending') {
    // Retry replaces the static failure screen with a fresh loading animation.
    if (previous === 'offline') {
      startedAt = performance.now()
      dockStart.value = 1000000000
      direct.value = false
      activeScreen.value = 'pending'
    }
    return
  }

  if (previous === 'pending' && !motionPreference?.matches) {
    const remaining = introDuration - (performance.now() - startedAt)
    if (remaining > 0) {
      revealTimer = window.setTimeout(syncScreen, Math.ceil(remaining))
      return
    }
  }

  clearError()
  clipboardRun += 1
  clipboardBusy.value = false
  clipboardMessage.value = ''
  if (previous === 'pending') {
    // The logo is persistent. Changing its CSS delay releases the original dock animation.
    dockStart.value = Math.max(introDuration, Math.round(performance.now() - startedAt))
  } else {
    direct.value = target === 'referral' && previous !== 'offline'
    // The docked logo stays in place on reclassification. A newly mounted panel
    // has its own delay/beginning so its reference animation still plays.
    if (previous === 'offline') dockStart.value = -1000
  }
  activeScreen.value = target
  if (target === 'returning') {
    emit('intro-settled')
  }
  void nextTick(syncViewport)
}

function syncViewportNow() {
  viewportRaf = null
  if (activeScreen.value !== 'referral') {
    kbShiftPx.value = 0
    return
  }
  const viewport = window.visualViewport
  const base = window.innerHeight
  const visible = viewport?.height ?? base
  const keyboardOpen = !!viewport && viewport.scale < 1.05 && visible < base - 100
  if (!keyboardOpen) {
    kbShiftPx.value = 0
    return
  }
  const formEl = referralWelcomeRef.value
  if (!formEl) return
  // Измеряем текущее положение формы без учёта нашего сдвига
  const rect = formEl.getBoundingClientRect()
  const unshiftedBottom = rect.bottom - kbShiftPx.value
  const safeBottom = (viewport?.offsetTop ?? 0) + visible - 16
  const overlap = unshiftedBottom - safeBottom
  kbShiftPx.value = overlap > 4 ? -Math.min(Math.round(overlap), 120) : 0
}

function syncViewport() {
  if (typeof window === 'undefined') return
  if (viewportRaf !== null) return
  viewportRaf = window.requestAnimationFrame(syncViewportNow)
}

function stopPan(event: Event) {
  if (event.cancelable && !(event.target as Element | null)?.closest?.('input,textarea,[contenteditable=true],.blocked-reason')) {
    event.preventDefault()
  }
}

function clearError() {
  errorRun += 1
  window.clearTimeout(errorTimer)
  errorActive.value = false
}

async function showError() {
  clearError()
  const run = errorRun
  await nextTick()
  if (!mounted || run !== errorRun) return
  window.requestAnimationFrame(() => {
    if (!mounted || run !== errorRun) return
    errorActive.value = true
    errorTimer = window.setTimeout(clearError, errorDuration)
  })
}

function handleInput() {
  clipboardRun += 1
  clipboardBusy.value = false
  clipboardMessage.value = ''
  clearError()
}

function checkReferral() {
  const username = inviter.value.trim()
  if (props.busy || !username) return
  if (!usernamePattern.test(username)) {
    void showError()
    return
  }
  handleInput()
  emit('check-referral', username.replace(/^@/, ''))
}

function manualPaste(message: string) {
  field.value?.focus({ preventScroll: true })
  clipboardMessage.value = message
}

async function paste() {
  if (props.busy || clipboardBusy.value) return
  const run = ++clipboardRun
  clipboardBusy.value = true
  let timeout: number | undefined
  try {
    const text = (await Promise.race([
      navigator.clipboard?.readText() ?? Promise.reject(),
      new Promise<never>((_, reject) => {
        timeout = window.setTimeout(reject, 1200)
      }),
    ])).trim()
    if (run !== clipboardRun || props.busy) return
    if (!text) {
      manualPaste('Буфер обмена пуст.')
      return
    }
    if (!usernamePattern.test(text)) {
      manualPaste('В буфере нет подходящего @username.')
      return
    }
    inviter.value = text
    handleInput()
  } catch {
    if (run === clipboardRun && !props.busy) manualPaste('Удержи поле и выбери «Вставить».')
  } finally {
    window.clearTimeout(timeout)
    if (run === clipboardRun) clipboardBusy.value = false
  }
}

watch(() => props.screen, syncScreen)
watch(() => props.errorVersion, () => {
  if (activeScreen.value === 'referral' || activeScreen.value === 'no-username') void showError()
})

onMounted(() => {
  mounted = true
  startedAt = performance.now()
  motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  motionPreference?.addEventListener?.('change', syncScreen)
  window.addEventListener('resize', syncViewport)
  window.visualViewport?.addEventListener('resize', syncViewport)
  window.visualViewport?.addEventListener('scroll', syncViewport)
  root.value?.addEventListener('wheel', stopPan, { capture: true, passive: false })
  root.value?.addEventListener('touchmove', stopPan, { capture: true, passive: false })
  syncScreen()
})

onBeforeUnmount(() => {
  mounted = false
  clipboardRun += 1
  clearError()
  window.clearTimeout(revealTimer)
  if (viewportRaf !== null) {
    window.cancelAnimationFrame(viewportRaf)
    viewportRaf = null
  }
  motionPreference?.removeEventListener?.('change', syncScreen)
  window.removeEventListener('resize', syncViewport)
  window.visualViewport?.removeEventListener('resize', syncViewport)
  window.visualViewport?.removeEventListener('scroll', syncViewport)
  root.value?.removeEventListener('wheel', stopPan, true)
  root.value?.removeEventListener('touchmove', stopPan, true)
})
</script>

<template>
  <main ref="root" class="rz-launch" :data-design="activeScreen" :aria-busy="busy || activeScreen === 'pending'">
    <section class="variant v1">
      <div
        :id="stageId[activeScreen]"
        ref="stage"
        class="stage v1"
        :class="{
          'welcome-up-refined': activeScreen !== 'offline',
          'is-direct': direct && activeScreen === 'referral',
        }"
        :style="stageStyle"
      >
        <RezonanceIntro v-if="activeScreen !== 'offline'" />
        <div v-if="activeScreen === 'returning'" class="welcome">
        <!-- Аватар из Telegram: анимированный останется анимированным
             (GIF/WebP-анимация), статичный — статичным. Если аватара нет,
             остаётся прежний визуал с заглушкой из CSS. -->
        <img
          v-if="photoUrl"
          :src="photoUrl"
          class="welcome-avatar welcome-avatar--photo welcome-step"
          alt=""
        />
        <div v-else aria-label="Аватар" class="welcome-avatar welcome-step" role="img"></div>
        <div class="welcome-copy welcome-step"><div class="welcome-kicker">Добро пожаловать,</div><h1>{{ firstName || 'клиент' }}</h1></div>
        <div class="welcome-action welcome-step"><button class="enter-app" data-action="continue" :disabled="busy" @click="$emit('continue')" type="button"><span class="action-label">Продолжить</span><svg aria-hidden="true" class="action-icon" fill="none" focusable="false" viewBox="0 0 24 24"><path d="M4 12h15m-6-6 6 6-6 6" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"></path></svg></button><button aria-label="Пригласить друга" class="invite-friend" data-action="invite" :disabled="busy" @click="$emit('invite')" type="button"><span class="action-label">Пригласить друга</span><svg aria-hidden="true" class="action-icon" fill="none" focusable="false" viewBox="0 0 24 24"><path d="M21 3 10 14m11-11-6 18-5-7-7-5 18-6Z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"></path></svg></button><div class="launch-invite-inline-error" :class="{ 'is-active': inviteErrorVisible }" :aria-hidden="inviteErrorVisible ? undefined : 'true'" role="alert" data-test="launch-invite-no-order-error"><div class="launch-invite-error-clip"><div class="launch-invite-error-content"><svg aria-hidden="true" fill="none" focusable="false" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" stroke="currentColor" stroke-width="1.5"></circle><path d="M10 5.8v4.7m0 3.2h.01" stroke="currentColor" stroke-linecap="round" stroke-width="1.7"></path></svg><div class="launch-invite-inline-error__copy"><strong>Вы ещё не сделали первый заказ, вы не можете приглашать</strong><div aria-hidden="true" class="launch-invite-inline-error__timer"><i :key="inviteErrorKey"></i></div></div></div></div></div></div>
        </div>
        <div v-if="activeScreen === 'referral'" ref="referralWelcomeRef" class="welcome referral-welcome">
        <div class="ref-heading welcome-step"><h1>Кто тебя пригласил?</h1><p>Укажи его юзернейм в Telegram.</p></div>
        <div class="ref-form welcome-step"><input ref="field" v-model="inviter" :aria-invalid="errorActive ? 'true' : undefined" :readonly="busy" @input="handleInput" @keydown.enter.prevent="checkReferral" aria-describedby="ref-validation-error ref-paste-status" aria-label="Telegram-юзернейм пригласившего" autocapitalize="none" autocomplete="off" class="ref-input" enterkeyhint="done" id="ref-username" maxlength="33" pattern="@?[A-Za-z0-9_]{5,32}" placeholder="@username" :required="true" spellcheck="false" type="text"/><button aria-label="Вставить юзернейм из буфера обмена" class="ref-paste" data-action="paste" :disabled="busy || clipboardBusy" @click="paste" type="button">Вставить</button><div class="ref-validation-error" id="ref-validation-error" role="alert"><div class="ref-error-clip"><div class="ref-error-content"><svg aria-hidden="true" fill="none" focusable="false" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" stroke="currentColor" stroke-width="1.5"></circle><path d="M10 5.8v4.7m0 3.2h.01" stroke="currentColor" stroke-linecap="round" stroke-width="1.7"></path></svg><div class="ref-error-copy"><strong>Этого пользователя нельзя указать, так как он не является нашим клиентом либо заблокирован. Попробуй другого.</strong><div aria-hidden="true" class="ref-error-timer"><i></i></div></div></div></div></div><div class="welcome-action ref-actions"><button class="enter-app" data-action="check-referral" :disabled="busy || !inviter.trim()" @click="checkReferral" type="button"><span class="action-label">Продолжить</span><svg aria-hidden="true" class="action-icon" fill="none" focusable="false" viewBox="0 0 24 24"><path d="M4 12h15m-6-6 6 6-6 6" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"></path></svg></button></div><p class="ref-paste-status" :hidden="!clipboardMessage" id="ref-paste-status" role="status">{{ clipboardMessage }}</p></div>
        </div>
        <div v-if="activeScreen === 'no-username'" class="welcome username-welcome">
        <div class="username-heading welcome-step"><svg aria-hidden="true" class="username-symbol" viewBox="0 0 64 64"><circle cx="32" cy="32" fill="#e10b0b" opacity=".035" r="30"></circle><circle cx="32" cy="32" fill="#e10b0b" opacity=".065" r="24"></circle><circle cx="32" cy="32" fill="none" r="24" stroke="#e10b0b" stroke-opacity=".14"></circle><g class="at-orbit"><circle cx="55" cy="11" fill="#e10b0b" opacity=".65" r="2"></circle><circle cx="9" cy="53" fill="#e10b0b" opacity=".45" r="1.5"></circle></g><g class="at-glyph" fill="none" stroke="#e10b0b" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.9"><path d="M44 44a17 17 0 1 1 5-12c0 7-3 10-7 10-3 0-5-2-5-5v-13m0 4a8 8 0 1 0 0 8"></path></g></svg><h1>Создай юзернейм</h1><p>Для покупок и приглашений.</p></div>
        <div class="username-steps welcome-step"><h2 class="username-steps-title">Как создать юзернейм?</h2><ol class="username-step-list"><li class="username-path" style="--item-delay:690ms"><span aria-hidden="true" class="username-number">01</span><div class="username-step-copy"><strong>Открой настройки Telegram</strong><span>Перейди к редактированию профиля.</span></div></li><li class="username-path" style="--item-delay:810ms"><span aria-hidden="true" class="username-number">02</span><div class="username-step-copy"><strong>Выбери «Имя пользователя»</strong><span>Придумай и сохрани свой юзернейм.</span><code class="username-example">@alex_123</code></div></li><li class="username-path" style="--item-delay:930ms"><span aria-hidden="true" class="username-number">03</span><div class="username-step-copy"><strong>Вернись в REZONANCE</strong><span>Нажми кнопку проверки ниже.</span></div></li></ol></div>
        <div class="welcome-action username-actions welcome-step"><div class="user-error" :class="{ 'is-active': errorActive }" role="status"><div class="user-error-clip"><div class="user-error-content"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"></circle><path d="M12 7v6m0 4h.01" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"></path></svg><div class="user-error-copy">Юзернейм пока не найден. Создай его в Telegram и попробуй снова.<div aria-hidden="true" class="user-timer"><i></i></div></div></div></div></div><button class="enter-app" data-action="check-username" :disabled="busy" @click="$emit('check-username')" type="button"><span class="action-label">Проверить юзернейм</span><svg aria-hidden="true" class="action-icon" fill="none" viewBox="0 0 24 24"><path d="M20 7v5h-5M20 12a8 8 0 1 0-2.4 5.7" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"></path></svg></button></div>
        </div>
        <div v-if="activeScreen === 'offline'" class="rz-offline"><div class="rz-offline-content"><svg aria-hidden="true" class="rz-offline-icon" fill="none" viewBox="0 0 88 88"><g stroke="#292930" stroke-linecap="round" stroke-width="4"><path d="M13 31a47 47 0 0 1 62 0"></path><path d="M24 43a30 30 0 0 1 40 0"></path><path d="M35 55a14 14 0 0 1 18 0"></path></g><circle cx="44" cy="65" fill="#292930" r="3.5"></circle><circle cx="67" cy="62" fill="white" r="16"></circle><circle cx="67" cy="62" fill="#e10b0b" r="12.5"></circle><path d="m63 58 8 8m0-8-8 8" stroke="white" stroke-linecap="round" stroke-width="2.4"></path></svg><h1>Нет соединения</h1><p>Проверь подключение к интернету.</p><p>Если включён VPN или настроен частный DNS, попробуй подключиться без них.</p><button class="rz-offline-retry" data-action="retry" :disabled="busy" @click="$emit('retry')" type="button"><span>Повторить</span><svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.4 6.7M20 4v7h-7"></path></svg></button></div></div>
        <div v-if="activeScreen === 'blocked'" aria-labelledby="rz-blocked-title" class="welcome blocked-welcome" role="region"><div class="blocked-symbol welcome-step"><svg aria-hidden="true" class="blocked-icon" fill="none" viewBox="0 0 88 88"><g stroke="#292930" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.8"><path d="M29 36V25a15 15 0 0 1 30 0v11"></path><rect height="39" rx="9" width="50" x="19" y="36"></rect><path d="M44 52v9"></path></g><circle cx="44" cy="50" fill="#292930" r="3"></circle><circle cx="68" cy="66" fill="white" r="16"></circle><circle cx="68" cy="66" fill="#e10b0b" r="12.5"></circle><path d="M63 66h10" stroke="white" stroke-linecap="round" stroke-width="2.6"></path></svg></div><div class="blocked-copy welcome-step"><h1 id="rz-blocked-title">Аккаунт заблокирован</h1><div class="blocked-reason" v-if="blockReason"><p class="blocked-reason-label">Причина блокировки</p><p class="blocked-reason-text" id="rz-blocked-reason">{{ blockReason }}</p></div></div></div>
        <div v-if="activeScreen === 'link-exhausted' || activeScreen === 'link-invalid'" aria-labelledby="rz-link-title" class="welcome blocked-welcome" role="region">
          <div class="blocked-symbol welcome-step">
            <svg aria-hidden="true" class="blocked-icon" fill="none" viewBox="0 0 88 88">
              <g stroke="#292930" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.8">
                <path d="M36 52 52 36" />
                <path d="M49 27a12 12 0 0 1 17 17l-7 7" />
                <path d="M39 61a12 12 0 0 1-17-17l7-7" />
              </g>
              <circle cx="68" cy="66" fill="white" r="16"></circle>
              <circle cx="68" cy="66" fill="#e10b0b" r="12.5"></circle>
              <path d="m64 62 8 8m0-8-8 8" stroke="white" stroke-linecap="round" stroke-width="2.4"></path>
            </svg>
          </div>
          <div class="blocked-copy welcome-step">
            <h1 id="rz-link-title">
              {{ activeScreen === 'link-exhausted' ? 'Ссылка уже использована' : 'Ссылка недействительна' }}
            </h1>
            <div class="blocked-reason">
              <p class="blocked-reason-text">
                {{
                  activeScreen === 'link-exhausted'
                    ? 'Лимит этой ссылки исчерпан. Попросите друга создать новую ссылку.'
                    : 'Ссылка не действительна, по ней уже кто-то авторизировался. Запросите новую'
                }}
              </p>
            </div>
          </div>
          <div class="welcome-action welcome-step" style="margin-top: 16px;">
            <button class="enter-app" data-action="retry-link" :disabled="busy" @click="$emit('retry')" type="button">
              <span class="action-label">Проверить снова</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  </main>
</template>

<style scoped>
.blocked-reason { max-height: min(36vh, 260px); overflow-y: auto; overscroll-behavior: contain; }
.blocked-welcome { grid-template-rows: auto; }
.blocked-welcome .welcome-action {
  --step-delay: 720ms;
  width: 100%;
  max-width: 290px;
}
.blocked-welcome .enter-app {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 49px;
  padding: 12px 16px;
  border: 0;
  border-radius: 13px;
  color: #fff;
  background: #e10b0b;
  font: 600 13px RezMontserrat, RezCaption, Arial, sans-serif;
  box-shadow: 0 7px 18px #e10b0b26;
  cursor: pointer;
  pointer-events: auto;
  user-select: none;
  touch-action: manipulation;
  transition: box-shadow .2s, transform .2s;
}
.blocked-welcome .enter-app:active { transform: scale(.97); box-shadow: 0 3px 8px #e10b0b1a; }
.blocked-welcome .enter-app:disabled { opacity: .6; cursor: default; }

/* Аватар из Telegram поверх заглушки: <img> наследует у .welcome-avatar
   размер, круглую рамку и тень. Свои правила только для заливки кадра и
   отключения фоновой картинки-заглушки. Анимированные аватары Telegram
   (GIF/WebP) играются браузером как есть, статичные JPEG остаются статичными. */
img.welcome-avatar--photo {
  display: block;
  object-fit: cover;
  background: #09090a;
}

.launch-invite-inline-error {
  display: grid;
  grid-template-rows: 0fr;
  width: 100%;
  visibility: hidden;
  pointer-events: none;
  transition: grid-template-rows 0.35s cubic-bezier(0.22, 0.8, 0.25, 1), visibility 0s linear 0.35s;
}

.launch-invite-inline-error.is-active {
  grid-template-rows: 1fr;
  visibility: visible;
  transition: grid-template-rows 0.35s cubic-bezier(0.22, 0.8, 0.25, 1), visibility 0s linear 0s;
}

.launch-invite-error-clip {
  min-height: 0;
  overflow: hidden;
}

.launch-invite-error-content {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 8px 2px 1px;
  text-align: left;
  color: #c51414;
  font: 500 11.5px/1.45 "Montserrat", Arial, sans-serif;
  opacity: 0;
  transform: translateY(-5px);
  transition: opacity 0.24s ease, transform 0.35s cubic-bezier(0.22, 0.8, 0.25, 1);
}

.launch-invite-inline-error.is-active .launch-invite-error-content {
  opacity: 1;
  transform: translateY(0);
}

.launch-invite-error-content svg {
  width: 16px;
  height: 16px;
  flex: none;
  margin-top: 1px;
}

.launch-invite-inline-error__copy {
  flex: 1;
  min-width: 0;
}

.launch-invite-inline-error__copy strong {
  display: block;
  font-weight: 500;
  font-size: inherit;
}

.launch-invite-inline-error__timer {
  height: 2px;
  margin-top: 6px;
  border-radius: 8px;
  background: #e10b0b18;
  overflow: hidden;
}

.launch-invite-inline-error__timer i {
  display: block;
  width: 100%;
  height: 100%;
  background: #e10b0b;
  border-radius: inherit;
  transform-origin: left center;
  transform: scaleX(0);
}

.launch-invite-inline-error.is-active .launch-invite-inline-error__timer i {
  animation: launch-invite-err-countdown 3.65s linear 0.35s both;
}

@keyframes launch-invite-err-countdown {
  from {
    transform: scaleX(1);
  }
  to {
    transform: scaleX(0);
  }
}
</style>

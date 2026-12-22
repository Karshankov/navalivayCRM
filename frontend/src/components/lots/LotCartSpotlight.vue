<template>
  <Teleport to="body">
    <!-- 1. Экран завершения сборки лота 1-в-1 из прототипа (2.15s morph + искры + Лот собран) -->
    <div
      v-if="lotsStore.showCompletionSuccess"
      class="ao-accepted"
      role="status"
      aria-live="polite"
      aria-label="Лот собран"
    >
      <div aria-hidden="true" class="accept-atmosphere">
        <div class="accept-halo"></div>
        <div class="accept-background-embers">
          <i v-for="(ember, idx) in embers" :key="`e-${idx}`" :style="ember" />
        </div>
        <div class="accept-background-glints">
          <i v-for="(glint, idx) in glints" :key="`g-${idx}`" :style="glint" />
        </div>
      </div>

      <div class="ao-accept-content">
        <div aria-hidden="true" class="accept-impact">
          <i
            v-for="(p, idx) in impactParticles"
            :key="`p-${idx}`"
            :class="p.cls"
            :style="p.style"
          />
        </div>
        <div class="ao-accept-mark" :style="acceptMarkStyle">
          <svg aria-hidden="true" fill="none" viewBox="0 0 48 48">
            <path
              d="m13 24 8 8 15-17"
              stroke="currentColor"
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="3.5"
            />
          </svg>
        </div>
        <strong>Лот собран</strong>
      </div>
    </div>

    <!-- 2. Spotlight-подсветка вокруг кнопки «Оформить заказ» в нашем ассортименте -->
    <div v-if="lotsStore.showCartSpotlight && rect" class="lot-guide-root" @click="dismiss">
      <div
        class="lot-spotlight"
        aria-hidden="true"
        :style="{
          left: `${rect.left}px`,
          top: `${rect.top}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          borderRadius: `${rect.radius}px`,
        }"
      />

      <!-- Прозрачная кликабельная зона поверх кнопки «Оформить заказ» -->
      <button
        type="button"
        class="lot-cart-target"
        aria-label="Перейти к оформлению заказа"
        :style="{
          left: `${rect.left}px`,
          top: `${rect.top}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          borderRadius: `${rect.radius}px`,
        }"
        @click.stop="openCheckout"
      />

      <!-- Белое облачко со стрелкой, указывающей прямо на кнопку «Оформить заказ» -->
      <aside
        class="lot-guide"
        :class="placeAbove ? 'lot-guide--above' : 'lot-guide--below'"
        role="status"
        aria-label="Подсказка о лоте"
        :style="guideStyle"
        @click.stop
      >
        <span
          class="lot-guide-arrow"
          :class="placeAbove ? 'lot-guide-arrow--bottom' : 'lot-guide-arrow--top'"
          :style="arrowStyle"
          aria-hidden="true"
        ></span>
        <strong>Твой лот уже в корзине</strong>
        <p>Можешь продолжить покупки или сразу оформить заказ.</p>
        <button type="button" class="lot-guide-dismiss" @click="dismiss">
          Я понял
        </button>
      </aside>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useLotsStore } from '@/stores/lots'

const lotsStore = useLotsStore()
const router = useRouter()

// Детерминированные фоновые искры (1-в-1 палитра и динамика из прототипа)
const embers: Record<string, string>[] = [
  { '--x': '62.8%', '--y': '13.9%', '--dx': '-22px', '--dy': '-34px', '--boost-size': '3.04px', '--bd': '0.268s', '--bt': '0.686s', '--travel': '1.48' },
  { '--x': '86.1%', '--y': '18.6%', '--dx': '-38px', '--dy': '-63px', '--boost-size': '3.42px', '--bd': '0.285s', '--bt': '0.686s', '--travel': '1.37' },
  { '--x': '6.4%', '--y': '27.1%', '--dx': '4px', '--dy': '-63px', '--boost-size': '4.36px', '--bd': '0.344s', '--bt': '0.715s', '--travel': '1.31' },
  { '--x': '78.5%', '--y': '12.5%', '--dx': '16px', '--dy': '-56px', '--boost-size': '4.93px', '--bd': '0.451s', '--bt': '0.686s', '--travel': '1.15' },
  { '--x': '92.1%', '--y': '37.6%', '--dx': '-32px', '--dy': '-28px', '--boost-size': '2.28px', '--bd': '0.247s', '--bt': '0.724s', '--travel': '1.08' },
  { '--x': '78.3%', '--y': '67.5%', '--dx': '38px', '--dy': '-54px', '--boost-size': '3.99px', '--bd': '0.486s', '--bt': '0.750s', '--travel': '1.79' },
  { '--x': '80.3%', '--y': '59.0%', '--dx': '6px', '--dy': '-36px', '--boost-size': '5.12px', '--bd': '0.312s', '--bt': '0.780s', '--travel': '1.22' },
  { '--x': '45.7%', '--y': '84.5%', '--dx': '-19px', '--dy': '-47px', '--boost-size': '5.31px', '--bd': '0.289s', '--bt': '0.960s', '--travel': '1.26' },
  { '--x': '88.0%', '--y': '78.2%', '--dx': '11px', '--dy': '-42px', '--boost-size': '3.04px', '--bd': '0.409s', '--bt': '0.907s', '--travel': '1.32' },
  { '--x': '75.6%', '--y': '50.9%', '--dx': '-16px', '--dy': '-59px', '--boost-size': '3.99px', '--bd': '0.365s', '--bt': '0.941s', '--travel': '1.58' },
  { '--x': '58.0%', '--y': '33.6%', '--dx': '22px', '--dy': '-44px', '--boost-size': '3.22px', '--bd': '0.370s', '--bt': '0.831s', '--travel': '1.36' },
  { '--x': '84.3%', '--y': '55.8%', '--dx': '19px', '--dy': '-40px', '--boost-size': '4.36px', '--bd': '0.347s', '--bt': '0.875s', '--travel': '1.19' },
  { '--x': '70.3%', '--y': '56.2%', '--dx': '-5px', '--dy': '-76px', '--boost-size': '4.93px', '--bd': '0.456s', '--bt': '0.743s', '--travel': '1.19' },
  { '--x': '19.2%', '--y': '48.0%', '--dx': '29px', '--dy': '-76px', '--boost-size': '2.84px', '--bd': '0.481s', '--bt': '0.645s', '--travel': '1.33' },
  { '--x': '24.9%', '--y': '88.3%', '--dx': '7px', '--dy': '-64px', '--boost-size': '4.55px', '--bd': '0.378s', '--bt': '0.794s', '--travel': '1.66' },
  { '--x': '11.8%', '--y': '35.5%', '--dx': '2px', '--dy': '-46px', '--boost-size': '3.79px', '--bd': '0.408s', '--bt': '0.816s', '--travel': '1.00' },
  { '--x': '63.1%', '--y': '76.3%', '--dx': '-30px', '--dy': '-74px', '--boost-size': '4.17px', '--bd': '0.486s', '--bt': '0.768s', '--travel': '1.29' },
  { '--x': '44.7%', '--y': '30.0%', '--dx': '28px', '--dy': '-70px', '--boost-size': '4.36px', '--bd': '0.295s', '--bt': '0.709s', '--travel': '1.08' },
  { '--x': '27.7%', '--y': '61.8%', '--dx': '13px', '--dy': '-38px', '--boost-size': '2.28px', '--bd': '0.273s', '--bt': '0.875s', '--travel': '1.24' },
  { '--x': '17.5%', '--y': '43.2%', '--dx': '31px', '--dy': '-39px', '--boost-size': '2.28px', '--bd': '0.368s', '--bt': '0.868s', '--travel': '1.06' },
  { '--x': '34.5%', '--y': '83.5%', '--dx': '-20px', '--dy': '-29px', '--boost-size': '5.12px', '--bd': '0.430s', '--bt': '0.708s', '--travel': '1.64' },
  { '--x': '5.6%', '--y': '77.4%', '--dx': '-31px', '--dy': '-56px', '--boost-size': '4.17px', '--bd': '0.462s', '--bt': '0.798s', '--travel': '1.26' },
  { '--x': '57.1%', '--y': '44.6%', '--dx': '34px', '--dy': '-38px', '--boost-size': '3.99px', '--bd': '0.419s', '--bt': '0.780s', '--travel': '1.32' },
  { '--x': '24.4%', '--y': '40.6%', '--dx': '-26px', '--dy': '-39px', '--boost-size': '4.93px', '--bd': '0.414s', '--bt': '0.755s', '--travel': '1.63' },
  { '--x': '10.3%', '--y': '45.8%', '--dx': '26px', '--dy': '-54px', '--boost-size': '5.31px', '--bd': '0.371s', '--bt': '0.935s', '--travel': '1.71' },
  { '--x': '44.7%', '--y': '62.7%', '--dx': '-19px', '--dy': '-64px', '--boost-size': '5.31px', '--bd': '0.435s', '--bt': '0.865s', '--travel': '1.32' },
]

// Мягкие фоновые блики
const glints: Record<string, string>[] = [
  { '--x': '22%', '--y': '28%', '--size': '92px', '--gx': '-14px', '--gy': '-18px', '--bd': '0.24s', '--bt': '0.92s' },
  { '--x': '72%', '--y': '24%', '--size': '110px', '--gx': '16px', '--gy': '-14px', '--bd': '0.30s', '--bt': '0.98s' },
  { '--x': '16%', '--y': '66%', '--size': '84px', '--gx': '-10px', '--gy': '-22px', '--bd': '0.34s', '--bt': '0.88s' },
  { '--x': '76%', '--y': '62%', '--size': '102px', '--gx': '12px', '--gy': '-16px', '--bd': '0.28s', '--bt': '0.94s' },
  { '--x': '48%', '--y': '18%', '--size': '78px', '--gx': '6px', '--gy': '-20px', '--bd': '0.36s', '--bt': '0.86s' },
  { '--x': '44%', '--y': '74%', '--size': '96px', '--gx': '-8px', '--gy': '-14px', '--bd': '0.32s', '--bt': '0.90s' },
]

// 32 радиальных частицы разлёта вокруг красной галочки
const IMPACT_COLORS = ['#f12743', '#e71937', '#bd0c2e', '#ffc0ca', '#ff7186']
const IMPACT_SHAPES = ['', 'dash', 'diamond']
const impactParticles = Array.from({ length: 32 }, (_, idx) => {
  const angle = (idx / 32) * Math.PI * 2 + ((idx % 3) - 1) * 0.06
  const startR = 18 + (idx % 4) * 2.5
  const dist = 62 + ((idx * 19) % 68)
  const sx = Math.cos(angle) * startR
  const sy = Math.sin(angle) * startR
  const dx = Math.cos(angle) * dist
  const dy = Math.sin(angle) * dist
  const size = 2.6 + ((idx * 7) % 38) / 10
  const rot = (angle * 180) / Math.PI
  const delay = 0.28 + ((idx * 13) % 16) * 0.01
  const life = 0.56 + ((idx * 11) % 32) * 0.01
  return {
    cls: IMPACT_SHAPES[idx % IMPACT_SHAPES.length],
    style: {
      '--sx': `${sx.toFixed(1)}px`,
      '--sy': `${sy.toFixed(1)}px`,
      '--dx': `${dx.toFixed(1)}px`,
      '--dy': `${dy.toFixed(1)}px`,
      '--s': `${size.toFixed(1)}px`,
      '--c': IMPACT_COLORS[idx % IMPACT_COLORS.length],
      '--rot': `${rot.toFixed(1)}deg`,
      '--delay': `${delay.toFixed(3)}s`,
      '--life': `${life.toFixed(3)}s`,
    },
  }
})

const acceptMarkStyle = computed(() => {
  const origin = lotsStore.completionOrigin
  if (!origin) return undefined
  return {
    '--accept-width': `${Math.round(origin.width)}px`,
    '--accept-from': `${Math.round(origin.fromY)}px`,
  }
})

interface RectBox {
  left: number
  top: number
  width: number
  height: number
  radius: number
}

const rect = ref<RectBox | null>(null)
let measureTimers: ReturnType<typeof setTimeout>[] = []

function clearMeasureTimers() {
  for (const t of measureTimers) clearTimeout(t)
  measureTimers = []
}

function findCheckoutButton(): HTMLElement | null {
  const candidates = document.querySelectorAll<HTMLElement>(
    '.qnav__checkout-button, [data-navalivay-cart-bar]',
  )
  for (const el of candidates) {
    const r = el.getBoundingClientRect()
    if (r.width > 10 && r.height > 10) {
      return el
    }
  }
  return null
}

function measureCartButton() {
  const el = findCheckoutButton()
  if (!el) return
  const r = el.getBoundingClientRect()
  if (r.width <= 10 || r.height <= 10) return
  const pad = 4
  const isQuickNav = el.classList.contains('qnav__checkout-button')
  rect.value = {
    left: Math.max(4, r.left - pad),
    top: Math.max(4, r.top - pad),
    width: r.width + pad * 2,
    height: r.height + pad * 2,
    radius: isQuickNav ? 20 : 999,
  }
}

const placeAbove = computed(() => {
  if (!rect.value || typeof window === 'undefined') return true
  return rect.value.top > window.innerHeight * 0.45
})

const guideBox = computed(() => {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 390
  const vh = typeof window !== 'undefined' ? window.innerHeight : 844
  if (!rect.value) return { left: 14, width: Math.min(370, vw - 28), top: 80, bottom: null as number | null }
  const width = Math.min(370, vw - 28)
  const centerX = rect.value.left + rect.value.width / 2
  const left = Math.max(14, Math.min(vw - width - 14, centerX - width / 2))
  if (placeAbove.value) {
    const bottom = Math.max(16, vh - rect.value.top + 13)
    return { left, width, top: null as number | null, bottom }
  }
  const top = rect.value.top + rect.value.height + 13
  return { left, width, top, bottom: null as number | null }
})

const guideStyle = computed(() => {
  const style: Record<string, string> = {
    left: `${guideBox.value.left}px`,
    width: `${guideBox.value.width}px`,
  }
  if (guideBox.value.bottom !== null) {
    style.bottom = `${guideBox.value.bottom}px`
  } else if (guideBox.value.top !== null) {
    style.top = `${guideBox.value.top}px`
  }
  return style
})

const arrowStyle = computed(() => {
  if (!rect.value) return { left: '50%' }
  const btnCenterX = rect.value.left + rect.value.width / 2
  const relativeX = Math.max(24, Math.min(guideBox.value.width - 24, btnCenterX - guideBox.value.left))
  return { left: `${relativeX}px` }
})

function onViewportChange() {
  if (lotsStore.showCartSpotlight) measureCartButton()
}

watch(
  () => lotsStore.showCartSpotlight,
  async (visible) => {
    clearMeasureTimers()
    if (!visible) {
      rect.value = null
      return
    }
    await nextTick()
    measureCartButton()
    for (const delay of [80, 220, 480, 700]) {
      measureTimers.push(setTimeout(measureCartButton, delay))
    }
  },
  { immediate: true },
)

if (typeof window !== 'undefined') {
  window.addEventListener('resize', onViewportChange, { passive: true })
  window.addEventListener('scroll', onViewportChange, { passive: true })
}

onBeforeUnmount(() => {
  clearMeasureTimers()
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', onViewportChange)
    window.removeEventListener('scroll', onViewportChange)
  }
})

function dismiss() {
  lotsStore.dismissCartSpotlight()
}

function openCheckout() {
  const origin = rect.value
    ? { left: rect.value.left, top: rect.value.top, width: rect.value.width, height: rect.value.height }
    : undefined
  lotsStore.dismissCartSpotlight()
  void router.push({
    path: '/checkout',
    ...(origin ? { state: { rezonanceCheckoutOrigin: origin } } : {}),
  })
}
</script>

<style scoped>
/* 1. Экран завершения сборки лота — 1-в-1 из прототипа */
.ao-accepted {
  position: fixed;
  inset: 0;
  z-index: 9600;
  display: grid;
  place-items: center;
  background: #ffffff;
  font-family: 'Montserrat', Arial, sans-serif;
  overflow: hidden;
  isolation: isolate;
  pointer-events: none;
  animation: lotCoverSequence 2.15s ease both;
}

.ao-accept-content {
  display: grid;
  justify-items: center;
  gap: 14px;
  position: relative;
  width: 100%;
  min-width: 0;
  padding: 0 15px;
  text-align: center;
  z-index: 2;
  isolation: isolate;
}

.ao-accept-mark {
  --accept-width: min(calc(100% - 24px), 410px);
  --accept-from: calc(50dvh - 64px);
  position: relative;
  display: grid;
  place-items: center;
  width: 68px;
  height: 68px;
  border-radius: 22px;
  background: linear-gradient(135deg, #fc3950, #df102f);
  color: #ffffff;
  box-shadow: 0 10px 30px #e719372e;
  transform-origin: center;
  overflow: visible;
  isolation: isolate;
  z-index: 2;
  animation: aoAcceptMorph 1.65s cubic-bezier(0.22, 0.78, 0.18, 1) both;
}

.ao-accept-mark::before {
  content: "";
  position: absolute;
  inset: -16px;
  border-radius: 30px;
  background: radial-gradient(
    circle,
    rgba(237, 25, 55, 0.22) 0%,
    rgba(237, 25, 55, 0.14) 32%,
    rgba(237, 25, 55, 0) 72%
  );
  opacity: 0;
  transform: scale(0.72);
  z-index: 0;
  animation: aoAcceptGlow 0.7s ease-out 0.08s both;
}

.ao-accept-mark::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: 22px;
  background: linear-gradient(
    135deg,
    rgba(255, 255, 255, 0.34),
    rgba(255, 255, 255, 0) 42%,
    rgba(255, 255, 255, 0.14) 72%,
    rgba(255, 255, 255, 0)
  );
  opacity: 0;
  z-index: 1;
  animation: aoAcceptSheen 0.55s ease-out 0.08s both;
}

.ao-accept-mark svg {
  position: absolute;
  width: 43px;
  height: 43px;
  opacity: 0;
  z-index: 3;
  animation: aoAcceptIcon 0.24s 0.13s ease both;
}

.ao-accept-mark path {
  stroke-dasharray: 38;
  stroke-dashoffset: 38;
  animation: aoAcceptDraw 0.32s 0.15s ease-out both;
}

.ao-accept-content > strong {
  position: relative;
  z-index: 3;
  font-size: 23px;
  font-weight: 750;
  color: #303234;
  letter-spacing: -0.03em;
  opacity: 0;
  line-height: 1.2;
  animation: aoAcceptText 0.24s 0.19s ease-out both;
}

.accept-atmosphere {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  z-index: 0;
}

.accept-halo {
  position: absolute;
  inset: 0;
  opacity: 0;
  background: radial-gradient(
    ellipse at 50% 45%,
    #ff496422 0%,
    #ff6a7e13 25%,
    #e719370a 46%,
    transparent 73%
  );
  animation: acceptHaloBoost 1.36s ease-out 0.12s both;
}

.accept-background-embers,
.accept-background-glints {
  position: absolute;
  inset: 0;
}

.accept-background-embers i {
  position: absolute;
  left: var(--x);
  top: var(--y);
  width: var(--boost-size);
  height: var(--boost-size);
  background: #f12743;
  border-radius: 50%;
  box-shadow: 0 0 7px #f1274377;
  opacity: 0;
  animation: acceptEmberBoost var(--bt) cubic-bezier(0.16, 0.76, 0.27, 1) var(--bd) both;
}

.accept-background-glints i {
  position: absolute;
  left: var(--x);
  top: var(--y);
  width: var(--size);
  height: var(--size);
  border-radius: 50%;
  background: radial-gradient(circle, #ff6a7e5c 0%, #ff6a7e28 27%, transparent 72%);
  opacity: 0;
  animation: acceptGlintBoost var(--bt) ease-out var(--bd) both;
}

.accept-impact {
  position: absolute;
  top: 34px;
  left: 50%;
  width: 0;
  height: 0;
  pointer-events: none;
  z-index: 1;
}

.accept-impact i {
  position: absolute;
  width: var(--s);
  height: var(--s);
  border-radius: 50%;
  background: var(--c);
  box-shadow: 0 0 5px color-mix(in srgb, var(--c), transparent 40%);
  opacity: 0;
  will-change: transform, opacity;
  animation: acceptImpactFlight var(--life) cubic-bezier(0.12, 0.73, 0.23, 1) var(--delay) both;
}

.accept-impact .dash {
  width: calc(var(--s) * 2.1);
  height: calc(var(--s) * 0.54);
  border-radius: 4px;
}

.accept-impact .diamond {
  border-radius: 1px;
}

@keyframes lotCoverSequence {
  0% { opacity: 0; visibility: visible; }
  8%, 75% { opacity: 1; visibility: visible; }
  99% { opacity: 0; visibility: visible; }
  100% { opacity: 0; visibility: hidden; pointer-events: none; }
}

@keyframes aoAcceptMorph {
  0% {
    width: var(--accept-width, min(calc(100% - 24px), 410px));
    height: 45px;
    border-radius: 13px;
    transform: translateY(var(--accept-from, 140px));
    box-shadow: 0 6px 16px #e7193726;
  }
  20% {
    width: 68px;
    height: 68px;
    border-radius: 22px;
    transform: translateY(0) scale(0.92);
  }
  29% {
    width: 68px;
    height: 68px;
    border-radius: 22px;
    transform: translateY(0) scale(1.13);
    box-shadow: 0 10px 38px #e7193763;
  }
  39%, 78% {
    width: 68px;
    height: 68px;
    border-radius: 22px;
    transform: translateY(0) scale(1);
    box-shadow: 0 10px 30px #e719372e;
  }
  100% {
    width: 68px;
    height: 68px;
    border-radius: 22px;
    transform: translateY(0) scale(1);
    box-shadow: 0 10px 30px #e719372e;
  }
}

@keyframes aoAcceptIcon {
  from { opacity: 0; transform: scale(0.8); }
  to { opacity: 1; transform: scale(1); }
}

@keyframes aoAcceptDraw {
  to { stroke-dashoffset: 0; }
}

@keyframes aoAcceptText {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes aoAcceptGlow {
  0% { opacity: 0; transform: scale(0.72); }
  38% { opacity: 1; transform: scale(1.04); }
  100% { opacity: 0; transform: scale(1.22); }
}

@keyframes aoAcceptSheen {
  0% { opacity: 0; transform: translateX(-16px) skewX(-18deg); }
  18% { opacity: 0.95; }
  100% { opacity: 0; transform: translateX(20px) skewX(-18deg); }
}

@keyframes acceptHaloBoost {
  0% { opacity: 0; transform: scale(0.72); }
  23% { opacity: 0.35; }
  43% { opacity: 1; transform: scale(1); }
  67% { opacity: 0.63; }
  100% { opacity: 0; transform: scale(1.14); }
}

@keyframes acceptEmberBoost {
  0% { opacity: 0; transform: translate3d(0, 12px, 0) scale(0.5); }
  17% { opacity: 0.92; transform: translate3d(0, 0, 0) scale(1.15); }
  55% { opacity: 0.68; }
  100% {
    opacity: 0;
    transform: translate3d(calc(var(--dx) * var(--travel)), calc(var(--dy) * var(--travel)), 0) scale(0.72);
  }
}

@keyframes acceptGlintBoost {
  0% { opacity: 0; transform: scale(0.55); }
  27% { opacity: 1; transform: scale(1.2); }
  100% { opacity: 0; transform: translate3d(var(--gx), var(--gy), 0) scale(1.45); }
}

@keyframes acceptImpactFlight {
  0% { opacity: 0; transform: translate3d(var(--sx), var(--sy), 0) rotate(var(--rot)) scale(0.25); }
  14% { opacity: 1; }
  50% { opacity: 0.95; }
  100% { opacity: 0; transform: translate3d(var(--dx), var(--dy), 0) rotate(var(--rot)) scale(0.35); }
}

/* 2. Spotlight вокруг кнопки «Оформить заказ» — 1-в-1 из прототипа */
.lot-guide-root {
  position: fixed;
  inset: 0;
  z-index: 9500;
  overflow: hidden;
  font-family: 'Montserrat', Arial, sans-serif;
}

.lot-spotlight {
  position: fixed;
  box-shadow:
    0 0 0 2px #ffffff,
    0 0 0 5px #7cb6ff68,
    0 0 28px #2b7cfc91,
    0 0 0 150vmax rgba(18, 21, 30, 0.65);
  pointer-events: none;
  animation: spotlightIn 0.42s ease both;
}

.lot-cart-target {
  position: fixed;
  border: 0;
  background: transparent;
  cursor: pointer;
  z-index: 2;
}

.lot-guide {
  position: fixed;
  z-index: 5;
  background: #ffffff;
  border-radius: 17px;
  padding: 14px 14px 12px;
  box-shadow: 0 9px 32px #13172335;
  animation: coachTipIn 0.42s 0.22s cubic-bezier(0.22, 0.74, 0.24, 1) both;
}

.lot-guide-arrow {
  position: absolute;
  width: 13px;
  height: 13px;
  background: #ffffff;
  transform: translateX(-50%) rotate(45deg);
  border-radius: 2px;
}

.lot-guide-arrow--bottom {
  bottom: -6px;
}

.lot-guide-arrow--top {
  top: -6px;
}

.lot-guide strong {
  display: block;
  color: #34373e;
  font-family: 'Montserrat', Arial, sans-serif;
  font-size: 15px;
  line-height: 1.25;
  font-weight: 700;
  letter-spacing: -0.2px;
}

.lot-guide p {
  margin: 5px 0 12px;
  color: #707682;
  font-size: 12.5px;
  line-height: 1.45;
  font-weight: 550;
}

.lot-guide-dismiss {
  border: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 43px;
  padding: 0 16px;
  border-radius: 12px;
  background: linear-gradient(106.76deg, #f50302 -2.64%, #d50009 55%, #a90f0e 100%);
  color: #ffffff;
  font-family: 'Montserrat', Arial, sans-serif;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  cursor: pointer;
  transition: transform 0.15s ease;
}

.lot-guide-dismiss:active {
  transform: scale(0.96);
}

@keyframes spotlightIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes coachTipIn {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ao-accepted,
  .ao-accept-mark,
  .ao-accept-mark svg,
  .ao-accept-mark path,
  .ao-accept-content > strong,
  .lot-spotlight,
  .lot-guide {
    animation: none;
  }
  .ao-accept-mark svg,
  .ao-accept-content > strong {
    opacity: 1;
  }
  .ao-accept-mark path {
    stroke-dashoffset: 0;
  }
  .accept-atmosphere,
  .accept-impact {
    display: none;
  }
}
</style>

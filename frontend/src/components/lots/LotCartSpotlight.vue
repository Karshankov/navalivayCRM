<template>
  <Teleport to="body">
    <!-- 1. Экран успеха «Лот собран!» (1.48s плавное исчезновение, как в HTML-прототипе) -->
    <div v-if="lotsStore.showCompletionSuccess" class="lot-success" role="status" aria-live="polite">
      <div class="lot-success-card">
        <div class="lot-success-check">
          <svg viewBox="0 0 48 48" width="46" height="46" fill="none">
            <path
              d="m12 24 8 8 16-17"
              stroke="white"
              stroke-width="4"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </div>
        <h2>Лот собран!</h2>
        <p>Добавлен в твою корзину</p>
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
        :style="guideStyle"
        @click.stop
      >
        <span
          class="lot-guide-arrow"
          :class="placeAbove ? 'lot-guide-arrow--bottom' : 'lot-guide-arrow--top'"
          :style="arrowStyle"
          aria-hidden="true"
        ></span>
        <strong>Лот уже в твоей корзине</strong>
        <p>Можешь сразу оформить заказ или добрать что-то ещё в нашем ассортименте.</p>
        <button type="button" class="lot-guide-dismiss" @click="dismiss">
          Понятно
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
    const bottom = Math.max(16, vh - rect.value.top + 16)
    return { left, width, top: null as number | null, bottom }
  }
  const top = rect.value.top + rect.value.height + 16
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
    // Повторные замеры на случай плавного раскрытия .qnav__checkout--open (0.48s)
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
/* 1. Экран успеха «Лот собран!» */
.lot-success {
  position: fixed;
  inset: 0;
  z-index: 9600;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 22px 22px 80px;
  background: #f3f4f9;
  animation: lot-success-hide 1.48s ease both;
  pointer-events: none;
  font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, sans-serif;
}

.lot-success-card {
  display: grid;
  justify-items: center;
  gap: 9px;
  text-align: center;
  animation: lot-pop 0.45s cubic-bezier(0.18, 0.84, 0.28, 1.15) both;
}

.lot-success-check {
  display: grid;
  place-items: center;
  width: 78px;
  height: 78px;
  border-radius: 26px;
  background: linear-gradient(145deg, #fa3248, #ce0b28);
  box-shadow: 0 10px 24px rgba(215, 20, 51, 0.2);
  margin-bottom: 8px;
}

.lot-success-check svg path {
  stroke-dasharray: 40;
  stroke-dashoffset: 40;
  animation: lot-check 0.36s 0.15s ease-out forwards;
}

.lot-success h2 {
  margin: 0;
  color: #353842;
  font-size: 27px;
  font-weight: 700;
  letter-spacing: -0.7px;
}

.lot-success p {
  margin: 0;
  color: #757b85;
  font-size: 13px;
  font-weight: 600;
}

/* 2. Spotlight вокруг кнопки «Оформить заказ» */
.lot-guide-root {
  position: fixed;
  inset: 0;
  z-index: 9500;
  overflow: hidden;
  font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, sans-serif;
}

.lot-spotlight {
  position: fixed;
  box-shadow:
    0 0 0 150vmax rgba(22, 25, 35, 0.65),
    0 0 0 2px #ffffff,
    0 0 0 5px rgba(237, 25, 55, 0.38),
    0 0 28px rgba(237, 25, 55, 0.32);
  pointer-events: none;
  animation: lot-guide-in 0.42s cubic-bezier(0.22, 0.78, 0.18, 1) both;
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
  z-index: 3;
  background: #ffffff;
  border-radius: 17px;
  padding: 14px 16px;
  box-shadow: 0 8px 26px rgba(20, 23, 32, 0.2);
  animation: lot-guide-in 0.42s 0.1s cubic-bezier(0.22, 0.78, 0.18, 1) both;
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
  color: #353842;
  font-size: 14px;
  line-height: 1.3;
  font-weight: 700;
}

.lot-guide p {
  margin: 5px 0 11px;
  color: #686e7a;
  font-size: 12px;
  line-height: 1.4;
  font-weight: 500;
}

.lot-guide-dismiss {
  border: 0;
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0 14px;
  border-radius: 10px;
  background: #ed1937;
  color: #ffffff;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

@keyframes lot-check {
  to { stroke-dashoffset: 0; }
}

@keyframes lot-pop {
  from { opacity: 0; transform: scale(0.88) translateY(8px); }
  to { opacity: 1; transform: none; }
}

@keyframes lot-success-hide {
  0%, 66% { opacity: 1; }
  100% { opacity: 0; }
}

@keyframes lot-guide-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: none; }
}

@media (prefers-reduced-motion: reduce) {
  .lot-spotlight, .lot-guide, .lot-success-card { animation: none; }
  .lot-success-check svg path { animation: none; stroke-dashoffset: 0; }
}
</style>

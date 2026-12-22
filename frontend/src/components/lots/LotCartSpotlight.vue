<template>
  <Teleport to="body">
    <!-- 1. Экран успеха «Лот собран!» (1.45s плавное исчезновение) -->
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

    <!-- 2. Spotlight-подсветка на кнопке «Оформить заказ» в TopCartBar -->
    <div v-if="lotsStore.showCartSpotlight && rect" class="lot-guide-root" @click="dismiss">
      <div
        class="lot-spotlight"
        aria-hidden="true"
        :style="{
          left: `${rect.left}px`,
          top: `${rect.top}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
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
        }"
        @click.stop="openCheckout"
      />

      <!-- Белое облачко со стрелкой вверх, указывающей на кнопку корзины -->
      <aside
        class="lot-guide"
        role="status"
        :style="guideStyle"
        @click.stop
      >
        <span class="lot-guide-arrow" :style="arrowStyle" aria-hidden="true"></span>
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
}

const rect = ref<RectBox | null>(null)

function measureCartButton() {
  const el = document.querySelector<HTMLElement>('[data-navalivay-cart-bar]')
  if (!el) {
    rect.value = null
    return
  }
  const r = el.getBoundingClientRect()
  if (r.width <= 0 || r.height <= 0) {
    rect.value = null
    return
  }
  const pad = 4
  rect.value = {
    left: Math.max(6, r.left - pad),
    top: Math.max(6, r.top - pad),
    width: r.width + pad * 2,
    height: r.height + pad * 2,
  }
}

const guideBox = computed(() => {
  if (!rect.value) return { left: 14, width: 320, top: 80 }
  const width = Math.min(370, window.innerWidth - 28)
  const left = Math.max(14, Math.min(window.innerWidth - width - 14, rect.value.left))
  const top = rect.value.top + rect.value.height + 16
  return { left, width, top }
})

const guideStyle = computed(() => ({
  left: `${guideBox.value.left}px`,
  width: `${guideBox.value.width}px`,
  top: `${guideBox.value.top}px`,
}))

const arrowStyle = computed(() => {
  if (!rect.value) return { left: '48px' }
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
    if (!visible) {
      rect.value = null
      return
    }
    await nextTick()
    measureCartButton()
    // Повторный замер после завершения transition раскрытия кнопки корзины
    window.setTimeout(measureCartButton, 220)
  },
  { immediate: true },
)

if (typeof window !== 'undefined') {
  window.addEventListener('resize', onViewportChange, { passive: true })
  window.addEventListener('scroll', onViewportChange, { passive: true })
}

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', onViewportChange)
    window.removeEventListener('scroll', onViewportChange)
  }
})

function dismiss() {
  lotsStore.dismissCartSpotlight()
}

function openCheckout() {
  lotsStore.dismissCartSpotlight()
  void router.push('/checkout')
}
</script>

<style scoped>
/* 1. Экран успеха «Лот собран!» */
.lot-success {
  position: fixed;
  inset: 0;
  z-index: 1250;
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
  z-index: 1200;
  overflow: hidden;
  font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, sans-serif;
}

.lot-spotlight {
  position: fixed;
  border-radius: 999px;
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
  border-radius: 999px;
  cursor: pointer;
  z-index: 2;
}

.lot-guide {
  position: fixed;
  z-index: 3;
  background: #ffffff;
  border-radius: 17px;
  padding: 13px 15px;
  box-shadow: 0 8px 26px rgba(20, 23, 32, 0.2);
  animation: lot-guide-in 0.42s 0.1s cubic-bezier(0.22, 0.78, 0.18, 1) both;
}

.lot-guide-arrow {
  position: absolute;
  top: -6px;
  width: 13px;
  height: 13px;
  background: #ffffff;
  transform: translateX(-50%) rotate(45deg);
  border-radius: 2px;
}

.lot-guide strong {
  display: block;
  color: #353842;
  font-size: 14px;
  line-height: 1.3;
  font-weight: 700;
}

.lot-guide p {
  margin: 5px 0 10px;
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
  padding: 0 13px;
  border-radius: 10px;
  background: #ed1937;
  color: #ffffff;
  font-family: inherit;
  font-size: 11px;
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
  from { opacity: 0; transform: translateY(-6px); }
  to { opacity: 1; transform: none; }
}

@media (prefers-reduced-motion: reduce) {
  .lot-spotlight, .lot-guide, .lot-success-card { animation: none; }
  .lot-success-check svg path { animation: none; stroke-dashoffset: 0; }
}
</style>

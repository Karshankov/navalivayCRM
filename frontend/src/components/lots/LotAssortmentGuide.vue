<template>
  <Teleport to="body">
    <div v-if="visible && rect" class="lot-guide-root" @click="dismiss">
      <!-- Подсвеченная рамка вокруг «Наш ассортимент» с затемнением всего остального -->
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

      <!-- Прозрачная кликабельная зона поверх «Наш ассортимент» -->
      <button
        type="button"
        class="lot-assortment-target"
        aria-label="Перейти в наш ассортимент"
        :style="{
          left: `${rect.left}px`,
          top: `${rect.top}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
        }"
        @click.stop="openAssortment"
      />

      <!-- Всплывающая подсказка со стрелкой вниз к «Наш ассортимент» -->
      <aside
        class="lot-guide"
        role="status"
        :style="guideStyle"
        @click.stop
      >
        <strong>Лот уже в твоей корзине</strong>
        <p>Если нужно что-то ещё, можешь добрать в нашем ассортименте.</p>
        <button type="button" class="lot-guide-dismiss" @click="dismiss">
          Понятно
        </button>
      </aside>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{
  visible: boolean
  targetEl?: HTMLElement | null
}>()

const emit = defineEmits<{
  (e: 'dismiss'): void
  (e: 'open-assortment'): void
}>()

interface RectBox {
  left: number
  top: number
  width: number
  height: number
}

const rect = ref<RectBox | null>(null)

function measureTarget() {
  const el = props.targetEl
  if (!el) {
    rect.value = null
    return
  }
  const r = el.getBoundingClientRect()
  const padX = 6
  const padY = 6
  rect.value = {
    left: Math.max(8, r.left - padX),
    top: Math.max(8, r.top - padY),
    width: Math.min(window.innerWidth - 16, r.width + padX * 2),
    height: r.height + padY * 2,
  }
}

const guideStyle = computed(() => {
  if (!rect.value) return {}
  const maxWidth = Math.min(380, window.innerWidth - 28)
  const centerX = rect.value.left + rect.value.width / 2
  const left = Math.max(14, Math.min(window.innerWidth - maxWidth - 14, centerX - maxWidth / 2))
  const bottomFromTop = window.innerHeight - rect.value.top + 14
  return {
    left: `${left}px`,
    width: `${maxWidth}px`,
    bottom: `${bottomFromTop}px`,
  }
})

function onViewportChange() {
  if (props.visible) measureTarget()
}

watch(
  () => [props.visible, props.targetEl] as const,
  async ([isVisible, el]) => {
    if (!isVisible || !el) {
      rect.value = null
      return
    }
    await nextTick()
    const r = el.getBoundingClientRect()
    const bottomLimit = (window.visualViewport?.height || window.innerHeight) - 100
    if (r.bottom > bottomLimit || r.top < 140) {
      el.scrollIntoView({
        block: 'center',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      })
      window.setTimeout(measureTarget, 260)
    }
    measureTarget()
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
  emit('dismiss')
}

function openAssortment() {
  emit('dismiss')
  emit('open-assortment')
}
</script>

<style scoped>
.lot-guide-root {
  position: fixed;
  inset: 0;
  z-index: 1150;
  overflow: hidden;
  font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, sans-serif;
}

.lot-spotlight {
  position: fixed;
  border-radius: 22px;
  box-shadow:
    0 0 0 150vmax rgba(22, 25, 35, 0.65),
    0 0 0 2px #ffffff,
    0 0 0 5px rgba(237, 25, 55, 0.33),
    0 0 28px rgba(237, 25, 55, 0.28);
  pointer-events: none;
  animation: lot-guide-in 0.45s cubic-bezier(0.22, 0.78, 0.18, 1) both;
}

.lot-assortment-target {
  position: fixed;
  border: 0;
  background: transparent;
  border-radius: 22px;
  cursor: pointer;
  z-index: 2;
}

.lot-guide {
  position: fixed;
  z-index: 3;
  background: #ffffff;
  border-radius: 17px;
  padding: 13px 15px;
  box-shadow: 0 8px 26px rgba(20, 23, 32, 0.18);
  animation: lot-guide-in 0.45s 0.12s cubic-bezier(0.22, 0.78, 0.18, 1) both;
}

.lot-guide::after {
  content: '';
  position: absolute;
  top: 100%;
  left: 50%;
  width: 13px;
  height: 13px;
  background: #ffffff;
  transform: translate(-50%, -6px) rotate(45deg);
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

@keyframes lot-guide-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: none; }
}

@media (prefers-reduced-motion: reduce) {
  .lot-spotlight, .lot-guide {
    animation: none;
  }
}
</style>

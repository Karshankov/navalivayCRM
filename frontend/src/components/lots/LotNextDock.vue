<template>
  <div
    v-if="lotsStore.isAssembling && lotsStore.activeLot"
    class="lot-next-dock"
    aria-label="Подтверждение выбора"
  >
    <div class="lot-next-group">
      <button
        type="button"
        class="lot-next-button lot-next-disabled"
        :class="{ 'lot-next-hidden': lotsStore.isCurrentStepComplete }"
        disabled
      >
        {{ disabledLabel }}
      </button>
      <button
        ref="enabledBtnRef"
        type="button"
        class="lot-next-button lot-next-enabled"
        :class="{ 'lot-next-visible': lotsStore.isCurrentStepComplete }"
        :disabled="!lotsStore.isCurrentStepComplete"
        @click="onNextClick"
      >
        {{ enabledLabel }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useLotsStore } from '@/stores/lots'

const lotsStore = useLotsStore()
const router = useRouter()
const enabledBtnRef = ref<HTMLButtonElement | null>(null)

const isLastStep = computed(() => {
  if (!lotsStore.activeLot) return true
  return lotsStore.currentStepIndex >= lotsStore.activeLot.steps.length - 1
})

const disabledLabel = computed(() => {
  const step = lotsStore.currentStep
  if (step && step.required_qty > 1) {
    const rem = Math.max(1, step.required_qty - lotsStore.currentStepSelectedCount)
    return `Выбери ещё ${rem} поз.`
  }
  return 'Сначала выбери позицию'
})

const enabledLabel = computed(() => {
  if (!isLastStep.value) return 'Далее'
  return lotsStore.editingCartInstance ? 'Сохранить лот' : 'Собрать лот'
})

function onNextClick() {
  if (!lotsStore.isCurrentStepComplete) return
  if (isLastStep.value && enabledBtnRef.value) {
    const r = enabledBtnRef.value.getBoundingClientRect()
    const vh = window.innerHeight || 844
    lotsStore.setCompletionOrigin({
      width: Math.round(r.width),
      fromY: Math.round(r.top + r.height / 2 - vh / 2),
    })
  }
  void lotsStore.nextOrComplete(router)
}
</script>

<style scoped>
.lot-next-dock {
  position: fixed;
  left: 50%;
  right: auto;
  width: min(calc(100% - 30px), 400px);
  transform: translateX(-50%);
  bottom: calc(20px + env(safe-area-inset-bottom, 0px));
  z-index: 45;
  font-family: 'Montserrat', Arial, sans-serif;
}

.lot-next-group {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}

.lot-next-button {
  grid-area: 1 / 1;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 49px;
  width: 100%;
  margin: 0;
  padding: 0 40px;
  border: 0;
  border-radius: 16px;
  font-family: 'Montserrat', Arial, sans-serif;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0;
  white-space: nowrap;
  appearance: none;
  -webkit-appearance: none;
  transition:
    opacity 0.24s ease,
    transform 0.15s ease,
    visibility 0s 0.24s;
}

.lot-next-button::after {
  content: '→';
  position: absolute;
  right: 17px;
  font-size: 18px;
  font-weight: 600;
  line-height: 1;
}

.lot-next-disabled {
  background: #e9ebef;
  color: #8e949e;
  opacity: 1;
  visibility: visible;
  pointer-events: none;
  cursor: default;
}

.lot-next-disabled::after {
  display: none;
}

.lot-next-disabled.lot-next-hidden {
  opacity: 0;
  visibility: hidden;
}

.lot-next-enabled {
  background: linear-gradient(106.76deg, #f50302 -2.64%, #d50009 55%, #a90f0e 100%);
  color: #ffffff;
  box-shadow: 0 4px 12px rgba(213, 0, 9, 0.16);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  cursor: pointer;
  transform: scale(0.99);
}

.lot-next-enabled:active {
  transform: scale(0.98);
}

.lot-next-enabled.lot-next-visible {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transform: scale(1);
  transition-delay: 0ms, 0ms, 0ms;
}

@media (max-width: 350px) {
  .lot-next-dock {
    width: calc(100% - 24px);
  }
  .lot-next-button {
    font-size: 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .lot-next-button {
    transition-duration: 0.12s;
  }
}
</style>

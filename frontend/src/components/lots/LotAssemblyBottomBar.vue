<template>
  <Teleport to="body">
    <!-- Экран успеха «Лот собран!» после завершения сборки -->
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
        <h2>{{ lotsStore.completionWasEdit ? 'Лот обновлён!' : 'Лот собран!' }}</h2>
        <p>{{ lotsStore.completionWasEdit ? 'Изменения сохранены в корзине' : 'Добавлен в твою корзину' }}</p>
      </div>
    </div>

    <!-- Липкая нижняя панель шага во время сборки внутри «Наш ассортимент» -->
    <div v-if="lotsStore.isAssembling && lot && step" class="lot-bottom-dock">
      <div class="lot-bottom-inner">
        <div class="lbb-status">
          <template v-if="lotsStore.currentStepSelectedCount === 0">
            <span class="lbb-label">{{ step.short_label }}</span>
            <strong class="lbb-empty">Не выбрано</strong>
          </template>
          <template v-else>
            <span class="lbb-picked">
              <b>{{ summaryTitle }}</b>
              <small>{{ summarySub }}</small>
            </span>
            <strong
              v-if="badgeText"
              class="lbb-badge"
              :class="{ 'lbb-badge--gift': step.step_pricing_mode === 'gift' }"
            >
              {{ badgeText }}
            </strong>
          </template>
        </div>

        <button
          type="button"
          class="lbb-next"
          :class="{ 'lbb-next--disabled': !lotsStore.isCurrentStepComplete }"
          :disabled="!lotsStore.isCurrentStepComplete"
          @click="lotsStore.nextOrComplete(router)"
        >
          <span>{{ nextLabel }}</span>
          <span class="lbb-arrow" aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useLotsStore } from '@/stores/lots'

const lotsStore = useLotsStore()
const router = useRouter()

const lot = computed(() => lotsStore.activeLot)
const step = computed(() => lotsStore.currentStep)

const summaryTitle = computed(() => {
  const entries = lotsStore.currentStepEntries
  if (entries.length === 1) {
    const e = entries[0]
    return e.option.groupName || e.option.productTitle
  }
  return `Выбрано ${lotsStore.currentStepSelectedCount} из ${step.value?.required_qty || 1}`
})

const summarySub = computed(() => {
  const entries = lotsStore.currentStepEntries
  if (entries.length === 1) {
    const e = entries[0]
    const namePart = e.option.variantId ? e.option.label : e.option.productTitle
    return `${namePart} · ${e.quantity} шт.`
  }
  return entries.map((e) => `${e.option.label}${e.quantity > 1 ? ` ×${e.quantity}` : ''}`).join(', ')
})

const badgeText = computed(() => {
  if (!lot.value || !step.value) return ''
  if (step.value.badge_label) return step.value.badge_label
  if (lot.value.pricing_mode === 'dynamic' && step.value.step_pricing_mode === 'gift') {
    return 'В подарок'
  }
  if (lotsStore.currentStepIndex === lot.value.steps.length - 1) {
    const val = lotsStore.computedLotTotal
    return `${Number.isInteger(val) ? val : val.toFixed(2).replace(/\.00$/, '')} BYN`
  }
  return ''
})

const nextLabel = computed(() => {
  if (!lot.value) return 'Далее'
  if (lotsStore.currentStepIndex < lot.value.steps.length - 1) return 'Далее'
  return lotsStore.editingCartInstance ? 'Сохранить лот' : 'Собрать лот'
})
</script>

<style scoped>
.lot-bottom-dock {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1080;
  display: flex;
  justify-content: center;
  pointer-events: none;
  font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, sans-serif;
}

.lot-bottom-inner {
  pointer-events: auto;
  width: min(100%, 430px);
  padding: 11px 14px calc(13px + env(safe-area-inset-bottom, 0px));
  background: #ffffff;
  border-radius: 22px 22px 0 0;
  box-shadow: 0 -8px 28px rgba(20, 24, 34, 0.12);
  display: grid;
  gap: 9px;
}

.lbb-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 22px;
  padding: 0 2px;
}

.lbb-label {
  font-size: 11px;
  font-weight: 600;
  color: #898f9a;
}

.lbb-empty {
  font-size: 11px;
  font-weight: 700;
  color: #858b95;
}

.lbb-picked {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.lbb-picked b {
  font-size: 12px;
  font-weight: 800;
  color: #20232b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.lbb-picked small {
  font-size: 10.5px;
  font-weight: 600;
  color: #7e8490;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.lbb-badge {
  flex: none;
  padding: 5px 8px;
  border-radius: 8px;
  background: #f2f4f8;
  color: #20232b;
  font-size: 11px;
  font-weight: 800;
  white-space: nowrap;
}

.lbb-badge--gift {
  background: #fff0f2;
  color: #d91936;
}

.lbb-next {
  position: relative;
  border: 0;
  width: 100%;
  height: 48px;
  border-radius: 15px;
  background: linear-gradient(138deg, #fa2c44 0%, #e31230 57%, #c90023 100%);
  box-shadow: 0 6px 15px rgba(226, 10, 44, 0.18);
  color: #ffffff;
  font-family: inherit;
  font-size: 13px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.lbb-arrow {
  position: absolute;
  right: 17px;
  font-size: 18px;
  font-weight: 600;
}

.lbb-next--disabled {
  background: #eceef2;
  color: #a6abb5;
  box-shadow: none;
  cursor: default;
}

/* Экран успеха «Лот собран!» */
.lot-success {
  position: fixed;
  inset: 0;
  z-index: 1250;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 22px 22px 80px;
  background: #f3f4f9;
  animation: lot-success-hide 1.52s ease both;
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
</style>

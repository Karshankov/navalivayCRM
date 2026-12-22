<template>
  <header
    v-if="lotsStore.isAssembling && lotsStore.activeLot"
    class="lot-hdr"
    aria-label="Этапы сборки лота"
  >
    <div class="lot-hdr__top">
      <button
        type="button"
        class="lot-hdr__cancel"
        @click="lotsStore.cancelAssembly(router)"
      >
        Отмена
      </button>
      <div
        v-if="!lotsStore.activeLot.cashback_accrual_enabled"
        class="lot-hdr__cashback"
      >
        <span class="lot-hdr__asterisk" aria-hidden="true">*</span>
        <span>За этот лот кэшбэк не начисляется</span>
      </div>
    </div>

    <div
      class="lot-hdr__scale"
      :aria-label="`Шаг ${lotsStore.currentStepIndex + 1} из ${lotsStore.activeLot.steps.length}`"
    >
      <button
        v-for="(step, idx) in lotsStore.activeLot.steps"
        :key="step.id"
        type="button"
        class="lot-hdr__segment"
        :class="{
          'lot-hdr__segment--done': idx < lotsStore.currentStepIndex,
          'lot-hdr__segment--active': idx === lotsStore.currentStepIndex,
          'lot-hdr__segment--upcoming': idx > lotsStore.currentStepIndex,
        }"
        :aria-current="idx === lotsStore.currentStepIndex ? 'step' : undefined"
        :aria-label="`${step.short_label || step.title}${idx < lotsStore.currentStepIndex ? ' — выбрано' : ''}`"
        :disabled="idx > lotsStore.currentStepIndex"
        @click="idx < lotsStore.currentStepIndex && lotsStore.goToStep(idx, router)"
      >
        <span class="lot-hdr__step-text">{{ idx + 1 }}. {{ step.short_label || step.title }}</span>
        <span class="lot-hdr__rail" aria-hidden="true"></span>
      </button>
    </div>

    <div class="lot-hdr__titles">
      <h1
        v-for="(step, idx) in lotsStore.activeLot.steps"
        :key="step.id"
        class="lot-hdr__title"
        :class="{
          'lot-hdr__title--past': idx < lotsStore.currentStepIndex,
          'lot-hdr__title--current': idx === lotsStore.currentStepIndex,
          'lot-hdr__title--future': idx > lotsStore.currentStepIndex,
        }"
        :aria-hidden="idx !== lotsStore.currentStepIndex"
      >
        {{ step.title }}<template v-if="step.required_qty > 1"> ({{ idx === lotsStore.currentStepIndex ? lotsStore.currentStepSelectedCount : 0 }}/{{ step.required_qty }})</template>
      </h1>
    </div>
  </header>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useLotsStore } from '@/stores/lots'

const lotsStore = useLotsStore()
const router = useRouter()
</script>

<style scoped>
.lot-hdr {
  --lot-curve: cubic-bezier(0.22, 0.74, 0.24, 1);
  --lot-motion: 650ms;
  --lot-gradient: linear-gradient(135deg, #fc3950, #df102f);
  margin: 0 12px 12px;
  padding: 4px 5px 9px;
  position: relative;
  font-family: 'Montserrat', Arial, sans-serif;
}

.lot-hdr__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 15px;
}

.lot-hdr__cancel {
  flex: none;
  background: #f0f0f3;
  border: 0;
  border-radius: 10px;
  color: #555863;
  font-family: 'Montserrat', Arial, sans-serif;
  font-size: 11px;
  font-weight: 700;
  min-height: 31px;
  padding: 0 11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.15s ease, transform 0.15s ease;
}

.lot-hdr__cancel:active {
  background: #e8e8ec;
  transform: scale(0.95);
}

.lot-hdr__cashback {
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  gap: 5px;
  min-width: 0;
  margin-left: auto;
  color: #848993;
  font-family: 'Montserrat', Arial, sans-serif;
  font-size: 10.5px;
  line-height: 1.35;
  font-weight: 500;
  letter-spacing: -0.05px;
  text-align: left;
}

.lot-hdr__asterisk {
  color: #d96373;
  font-size: 14px;
  line-height: 1;
  font-weight: 650;
  flex: none;
}

/* Equal-width stages; completed tracks collapse independently to 29px pills. */
.lot-hdr__scale {
  display: flex;
  align-items: flex-end;
  gap: 5px;
  width: 100%;
  margin-bottom: 15px;
}

.lot-hdr__segment {
  min-width: 0;
  border: 0;
  padding: 0;
  margin: 0;
  background: transparent;
  text-align: left;
  font-family: 'Montserrat', Arial, sans-serif;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 5px;
  flex-grow: 1;
  flex-shrink: 1;
  flex-basis: 0px;
  overflow: hidden;
  cursor: default;
  transition:
    flex-grow var(--lot-motion) var(--lot-curve) 85ms,
    flex-basis var(--lot-motion) var(--lot-curve) 85ms;
}

.lot-hdr__segment--done {
  flex-grow: 0;
  flex-basis: 29px;
  cursor: pointer;
}

.lot-hdr__step-text {
  display: block;
  min-height: 15px;
  line-height: 15px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 11.6px;
  font-weight: 650;
  letter-spacing: -0.05px;
  color: #9297a1;
  opacity: 1;
  transform: translateY(0);
  visibility: visible;
  transition:
    color 310ms ease,
    opacity 180ms ease,
    transform 220ms var(--lot-curve),
    visibility 0s 0s;
}

.lot-hdr__segment--active .lot-hdr__step-text {
  font-weight: 700;
  color: #34373e;
}

.lot-hdr__segment--done .lot-hdr__step-text {
  opacity: 0;
  transform: translateY(-7px);
  visibility: hidden;
  transition-delay: 0ms, 0ms, 0ms, 185ms;
}

.lot-hdr__rail {
  display: block;
  position: relative;
  width: 100%;
  height: 5px;
  border-radius: 9px;
  overflow: hidden;
  background: #e1e4e9;
  transition: background-color 230ms ease;
}

.lot-hdr__rail::after {
  content: '';
  position: absolute;
  inset: 0;
  background: var(--lot-gradient);
  border-radius: 9px;
  transform-origin: left;
  transform: scaleX(0);
  opacity: 1;
  transition:
    transform 680ms var(--lot-curve) 100ms,
    opacity 230ms ease;
}

.lot-hdr__segment--active .lot-hdr__rail::after {
  transform: scaleX(1);
}

.lot-hdr__segment--done .lot-hdr__rail {
  background: #d3d6dc;
}

.lot-hdr__segment--done .lot-hdr__rail::after {
  transform: scaleX(1);
  opacity: 0;
}

.lot-hdr__titles {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  min-height: 28px;
  min-width: 0;
}

.lot-hdr__title {
  grid-area: 1 / 1;
  margin: 0;
  font-family: 'Montserrat', Arial, sans-serif;
  font-size: 21px;
  font-weight: 750;
  line-height: 1.24;
  letter-spacing: -0.4px;
  color: #34373e;
  transition:
    opacity 240ms ease,
    transform 430ms var(--lot-curve),
    visibility 0s 0s;
}

.lot-hdr__title--current {
  opacity: 1;
  transform: translateY(0);
  visibility: visible;
  transition-delay: 100ms, 100ms, 0ms;
}

.lot-hdr__title--past {
  opacity: 0;
  transform: translateY(-9px);
  visibility: hidden;
  transition-delay: 0ms, 0ms, 245ms;
}

.lot-hdr__title--future {
  opacity: 0;
  transform: translateY(9px);
  visibility: hidden;
  transition-delay: 0ms, 0ms, 245ms;
}

@media (max-width: 350px) {
  .lot-hdr {
    padding: 4px 5px 9px;
  }
  .lot-hdr__title {
    font-size: 19px;
  }
  .lot-hdr__step-text {
    font-size: 10.7px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .lot-hdr {
    --lot-motion: 180ms;
  }
  .lot-hdr__segment,
  .lot-hdr__rail::after,
  .lot-hdr__title {
    transition-duration: 180ms;
    transition-delay: 0ms;
  }
  .lot-hdr__title {
    transform: none !important;
  }
}
</style>

<template>
  <section v-if="lot && step" class="lot-top-bar" aria-label="Сборка лота">
    <div class="ltb-head">
      <button type="button" class="ltb-back" @click="handleBack">
        <i aria-hidden="true"></i>
        <span>{{ lotsStore.currentStepIndex > 0 ? 'Пред. шаг' : 'Отмена' }}</span>
      </button>
      <span class="ltb-lot-name">{{ lot.title.replace(/\n/g, ' ') }}</span>
      <button type="button" class="ltb-close" aria-label="Выйти из сборки лота" @click="lotsStore.cancelAssembly(router)">
        ×
      </button>
    </div>

    <div
      class="ltb-progress"
      :style="{ gridTemplateColumns: `repeat(${lot.steps.length}, minmax(0, 1fr))` }"
    >
      <button
        v-for="(s, idx) in lot.steps"
        :key="s.id"
        type="button"
        class="ltb-step"
        :class="{
          'ltb-step--active': idx === lotsStore.currentStepIndex,
          'ltb-step--done': idx < lotsStore.currentStepIndex,
        }"
        :disabled="idx > lotsStore.currentStepIndex"
        @click="idx < lotsStore.currentStepIndex ? lotsStore.goToStep(idx, router) : undefined"
      >
        <i>{{ idx < lotsStore.currentStepIndex ? '✓' : idx + 1 }}</i>
        <span>{{ s.short_label }}</span>
      </button>
    </div>

    <div class="ltb-copy">
      <h2>{{ step.title }}</h2>
      <p v-if="step.subtitle">{{ step.subtitle }}</p>
      <p v-else-if="step.required_qty > 1">
        Выбери {{ step.required_qty }} шт. из доступных позиций ниже
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useLotsStore } from '@/stores/lots'

const lotsStore = useLotsStore()
const router = useRouter()

const lot = computed(() => lotsStore.activeLot)
const step = computed(() => lotsStore.currentStep)

function handleBack() {
  if (lotsStore.currentStepIndex > 0) {
    void lotsStore.goToStep(lotsStore.currentStepIndex - 1, router)
  } else {
    void lotsStore.cancelAssembly(router)
  }
}
</script>

<style scoped>
.lot-top-bar {
  margin: 0 12px 10px;
  padding: 12px 13px 13px;
  border-radius: 22px;
  background: #ffffff;
  box-shadow: 0 6px 20px rgba(24, 28, 38, 0.06), inset 0 0 0 1px rgba(23, 24, 30, 0.04);
  font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, sans-serif;
  display: grid;
  gap: 10px;
}

.ltb-head {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
}

.ltb-back {
  border: 0;
  background: #f3f4f8;
  border-radius: 10px;
  padding: 5px 10px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  color: #4f5460;
  cursor: pointer;
}

.ltb-back i {
  width: 7px;
  height: 7px;
  border-left: 1.7px solid currentColor;
  border-bottom: 1.7px solid currentColor;
  transform: rotate(45deg);
}

.ltb-lot-name {
  text-align: center;
  font-size: 12px;
  font-weight: 800;
  color: #20232b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ltb-close {
  border: 0;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: #f3f4f8;
  color: #5d626f;
  font-size: 17px;
  line-height: 1;
  display: grid;
  place-items: center;
  cursor: pointer;
}

.ltb-progress {
  display: grid;
  gap: 6px;
}

.ltb-step {
  border: 0;
  background: transparent;
  padding: 0 0 7px;
  border-bottom: 2px solid #e4e6ec;
  display: flex;
  align-items: center;
  gap: 6px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  color: #8f95a0;
  white-space: nowrap;
  overflow: hidden;
  cursor: default;
}

.ltb-step i {
  flex: none;
  font-style: normal;
  width: 21px;
  height: 21px;
  border-radius: 7px;
  background: #eceef3;
  color: #757b85;
  display: grid;
  place-items: center;
  font-size: 10.5px;
  font-weight: 800;
}

.ltb-step span {
  overflow: hidden;
  text-overflow: ellipsis;
}

.ltb-step--active {
  color: #1f222a;
  border-color: #ed1937;
}

.ltb-step--active i {
  color: #ffffff;
  background: linear-gradient(145deg, #fa3248, #dc0627);
}

.ltb-step--done {
  color: #555a66;
  border-color: #ed1937;
  cursor: pointer;
}

.ltb-step--done i {
  color: #df1734;
  background: #ffe8ec;
}

.ltb-copy h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 800;
  letter-spacing: -0.4px;
  color: #1c1f26;
  line-height: 1.2;
}

.ltb-copy p {
  margin: 3px 0 0;
  font-size: 11.5px;
  font-weight: 600;
  color: #6b7280;
  line-height: 1.35;
}
</style>

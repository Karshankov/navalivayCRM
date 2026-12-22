<template>
  <Teleport to="body">
    <div v-if="lot" class="lot-builder-root" role="dialog" aria-modal="true" aria-label="Сборка лота">
      <!-- Экран успеха после сборки -->
      <div v-if="showSuccess" class="lot-success" role="status" aria-live="polite">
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
          <h2>{{ isEditing ? 'Лот обновлён!' : 'Лот собран!' }}</h2>
          <p>{{ isEditing ? 'Изменения сохранены в корзине' : 'Добавлен в твою корзину' }}</p>
        </div>
      </div>

      <!-- Полноэкранный пошаговый сборщик -->
      <section v-else class="device-flow">
        <header class="df-top">
          <button
            type="button"
            class="df-back"
            :aria-label="currentStepIndex === 0 ? 'Вернуться назад' : 'Предыдущий шаг'"
            @click="handleBack"
          >
            <i aria-hidden="true"></i>
            <span>Назад</span>
          </button>
          <span class="df-top-title">Сборка лота</span>
          <span class="df-top-spacer"></span>
        </header>

        <main ref="scrollRef" class="df-scroll">
          <div class="df-intro">
            <div
              class="df-progress"
              :style="{ gridTemplateColumns: `repeat(${lot.steps.length}, minmax(0, 1fr))` }"
              :aria-label="`Этап ${currentStepIndex + 1} из ${lot.steps.length}`"
            >
              <button
                v-for="(step, idx) in lot.steps"
                :key="step.id"
                type="button"
                class="df-progress-item"
                :class="{
                  'df-progress-active': idx === currentStepIndex,
                  'df-progress-done': idx < currentStepIndex,
                }"
                :disabled="idx > currentStepIndex"
                @click="idx < currentStepIndex ? goToStep(idx) : undefined"
              >
                <i>{{ idx < currentStepIndex ? '✓' : idx + 1 }}</i>
                <span>{{ step.short_label }}</span>
              </button>
            </div>

            <h1>{{ currentStep.title }}</h1>
            <p v-if="currentStep.subtitle" class="df-subtitle">{{ currentStep.subtitle }}</p>
            <p v-else-if="currentStep.required_qty > 1" class="df-subtitle">
              Выбери {{ currentStep.required_qty }} шт. из доступных вариантов
            </p>

            <!-- Быстрый поиск внутри шага, если линеек больше 4 -->
            <div v-if="currentStep.families.length > 4" class="df-search-wrap">
              <input
                v-model="stepSearchQuery"
                type="search"
                placeholder="Поиск по линейке или вкусу…"
                class="df-search-input"
                aria-label="Поиск по линейке или вкусу"
              />
              <button
                v-if="stepSearchQuery"
                type="button"
                class="df-search-clear"
                aria-label="Очистить поиск"
                @click="stepSearchQuery = ''"
              >×</button>
            </div>
          </div>

          <div class="df-catalog">
            <div
              v-for="family in filteredCurrentStepFamilies"
              :key="family.id"
              class="df-family"
              :class="{
                'df-family--open': isFamilyOpen(family.id) || Boolean(stepSearchQuery.trim()),
                'df-family--selected': familySelectedCount(family) > 0,
              }"
            >
              <button
                type="button"
                class="df-family-head"
                :aria-expanded="isFamilyOpen(family.id)"
                @click="toggleFamily(family.id)"
              >
                <span class="df-thumb" :class="{ 'df-liquid-thumb': family.kind === 'line' }">
                  <img
                    v-if="family.image"
                    :src="family.image"
                    :alt="family.title"
                    loading="lazy"
                    decoding="async"
                  />
                  <span v-else class="df-liquid-placeholder" aria-hidden="true">
                    <svg width="26" height="35" viewBox="0 0 26 35" fill="none">
                      <path
                        d="M10 3h6v5l3 4v4l3 4v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V20l3-4v-4l3-4V3Z"
                        stroke="currentColor"
                        stroke-width="1.5"
                        stroke-linejoin="round"
                      />
                      <path d="M8 16h10M4 23h18" stroke="currentColor" stroke-width="1.5" />
                    </svg>
                  </span>
                </span>

                <span class="df-family-copy">
                  <span class="df-family-title-row">
                    <strong>{{ family.title }}</strong>
                    <span v-if="familySelectedCount(family) > 0" class="df-family-picked-pill">
                      Выбрано: {{ familySelectedCount(family) }}
                    </span>
                  </span>
                  <span v-if="family.description" class="df-family-desc">{{ family.description }}</span>
                  <span
                    v-if="lot.pricing_mode === 'dynamic' && family.minPrice !== null && family.minPrice > 0"
                    class="df-family-price"
                  >
                    <template v-if="family.maxPrice !== null && family.maxPrice > family.minPrice">
                      от <b>{{ formatPrice(family.minPrice) }}</b> BYN
                    </template>
                    <template v-else>
                      <b>{{ formatPrice(family.minPrice) }}</b> BYN
                    </template>
                  </span>
                  <span
                    v-else-if="lot.pricing_mode === 'dynamic' && currentStep.step_pricing_mode === 'gift'"
                    class="df-family-gift"
                  >
                    {{ currentStep.badge_label || 'В подарок' }}
                  </span>
                </span>

                <span class="df-chevron" aria-hidden="true"></span>
              </button>

              <div v-if="isFamilyOpen(family.id) || Boolean(stepSearchQuery.trim())" class="df-expanded">
                <div v-for="(model, mIdx) in family.models" :key="model.productId || mIdx" class="df-model-block">
                  <div class="df-model">
                    <b>{{ model.title }}</b>
                    <span>
                      {{
                        currentStep.required_qty > 1
                          ? `Выбери до ${currentStep.required_qty} шт.`
                          : family.kind === 'device'
                            ? 'Выбери цвет'
                            : 'Выбери один'
                      }}
                    </span>
                  </div>

                  <div
                    v-for="opt in model.options"
                    :key="opt.key"
                    class="df-color"
                    :class="{ 'df-color--selected': getOptionQty(currentStep.id, opt.key) > 0 }"
                  >
                    <span
                      v-if="opt.colorImage"
                      class="df-swatch df-swatch--img"
                    >
                      <img :src="opt.colorImage" :alt="opt.label" />
                    </span>
                    <span
                      v-else-if="opt.colorCode"
                      class="df-swatch"
                      :style="{ '--swatch': opt.colorCode }"
                    ></span>
                    <span v-else class="df-flavour-dot" aria-hidden="true"></span>

                    <div class="df-color-meta">
                      <span class="df-color-name">{{ opt.label }}</span>
                      <span class="df-color-sub-row">
                        <span
                          v-if="lot.pricing_mode === 'dynamic' && opt.displayPrice !== null && opt.displayPrice > 0"
                          class="df-color-price"
                        >
                          {{ formatPrice(opt.displayPrice) }} BYN
                        </span>
                        <span
                          v-if="getRemainingStockForOption(currentStep.id, opt) > 0 && getRemainingStockForOption(currentStep.id, opt) <= 3"
                          class="df-color-low-stock"
                        >
                          Осталось {{ getRemainingStockForOption(currentStep.id, opt) }} шт.
                        </span>
                      </span>
                    </div>

                    <div class="df-qty">
                      <button
                        type="button"
                        class="df-qty-btn df-minus"
                        :disabled="getOptionQty(currentStep.id, opt.key) <= 0"
                        :aria-label="`Убрать ${opt.label}`"
                        @click="decrementOption(currentStep, opt)"
                      >
                        −
                      </button>
                      <span class="df-qty-val">{{ getOptionQty(currentStep.id, opt.key) }}</span>
                      <button
                        type="button"
                        class="df-qty-btn df-plus"
                        :disabled="!canIncrementOption(currentStep, opt)"
                        :aria-label="`Выбрать ${opt.label}`"
                        @click="incrementOption(currentStep, opt)"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div v-if="filteredCurrentStepFamilies.length === 0" class="df-empty-search">
              По запросу «{{ stepSearchQuery }}» ничего не найдено
            </div>
          </div>
        </main>

        <footer class="df-bottom">
          <div class="df-status">
            <template v-if="currentStepSelectedCount === 0">
              <span class="df-status-label">{{ currentStep.short_label }}</span>
              <strong class="df-status-empty">Не выбрано</strong>
            </template>
            <template v-else>
              <span class="df-selected-summary">
                <b>{{ currentStepSummaryTitle }}</b>
                <small>{{ currentStepSummarySub }}</small>
              </span>
              <strong
                v-if="currentStepBadgeText"
                class="df-badge"
                :class="{ 'df-badge--gift': currentStep.step_pricing_mode === 'gift' }"
              >
                {{ currentStepBadgeText }}
              </strong>
            </template>
          </div>

          <button
            type="button"
            class="df-next"
            :class="{ disabled: !isCurrentStepComplete }"
            :disabled="!isCurrentStepComplete"
            @click="handleNext"
          >
            <span>{{ nextButtonText }}</span>
            <span class="df-next-arrow" aria-hidden="true">→</span>
          </button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useLotsStore, type PublicLotOption, type PublicLotStep } from '@/stores/lots'
import { useCartStore, type CartLotSelection } from '@/stores/cart'

const lotsStore = useLotsStore()
const cartStore = useCartStore()

const lot = computed(() => lotsStore.activeLot)
const isEditing = computed(() => Boolean(lotsStore.editingCartInstance))

const currentStepIndex = ref(0)
const showSuccess = ref(false)
const scrollRef = ref<HTMLElement | null>(null)
const stepSearchQuery = ref('')

function haptic(type: 'light' | 'selection' | 'success') {
  try {
    const hf = (window as any)?.Telegram?.WebApp?.HapticFeedback
    if (!hf) return
    if (type === 'light') hf.impactOccurred?.('light')
    else if (type === 'selection') hf.selectionChanged?.()
    else if (type === 'success') hf.notificationOccurred?.('success')
  } catch {
    // ignore
  }
}

const filteredCurrentStepFamilies = computed(() => {
  const q = stepSearchQuery.value.trim().toLowerCase()
  const families = currentStep.value.families || []
  if (!q) return families
  return families
    .map((fam) => {
      if (fam.title.toLowerCase().includes(q) || (fam.description || '').toLowerCase().includes(q)) {
        return fam
      }
      const matchedModels = fam.models
        .map((m) => ({
          ...m,
          options: m.options.filter(
            (o) =>
              o.label.toLowerCase().includes(q) ||
              o.productTitle.toLowerCase().includes(q) ||
              (o.groupName || '').toLowerCase().includes(q),
          ),
        }))
        .filter((m) => m.options.length > 0)
      if (!matchedModels.length) return null
      return { ...fam, models: matchedModels }
    })
    .filter((f): f is NonNullable<typeof f> => Boolean(f))
})

// stepId -> Map<optionKey, { option, quantity }>
const selectionsByStep = ref<Record<string, Record<string, { option: PublicLotOption; quantity: number }>>>({})
const openFamilies = ref<Record<string, boolean>>({})

const currentStep = computed<PublicLotStep>(() => {
  return lot.value!.steps[currentStepIndex.value] || lot.value!.steps[0]
})

function findOptionInStep(step: PublicLotStep, productId: string, variantId: string | null): PublicLotOption | null {
  const key = `${productId}::${variantId || ''}`
  for (const fam of step.families) {
    for (const model of fam.models) {
      for (const opt of model.options) {
        if (opt.key === key) return opt
      }
    }
  }
  return null
}

function initBuilderState() {
  currentStepIndex.value = 0
  showSuccess.value = false
  selectionsByStep.value = {}
  openFamilies.value = {}

  if (!lot.value) return

  // Pre-fill if editing an existing cart lot instance
  const editing = lotsStore.editingCartInstance
  if (editing && editing.lotId === lot.value.id) {
    for (const sel of editing.selections) {
      const step = lot.value.steps.find((s) => s.id === sel.stepId)
      if (!step) continue
      const opt = findOptionInStep(step, sel.productId, sel.variantId || null)
      if (!opt) continue
      if (!selectionsByStep.value[step.id]) selectionsByStep.value[step.id] = {}
      selectionsByStep.value[step.id][opt.key] = { option: opt, quantity: sel.quantity }
    }
  }

  // Auto-open single-family step for instant selection
  autoOpenStepFamilies(lot.value.steps[0])
}

function autoOpenStepFamilies(step: PublicLotStep | undefined) {
  if (!step) return
  if (step.families.length === 1) {
    openFamilies.value[step.families[0].id] = true
  }
}

watch(
  () => [lotsStore.activeLot?.id, lotsStore.editingCartInstance?.instanceId],
  () => {
    if (lotsStore.activeLot) {
      initBuilderState()
    }
  },
  { immediate: true },
)

function isFamilyOpen(familyId: string): boolean {
  return Boolean(openFamilies.value[familyId])
}

function toggleFamily(familyId: string) {
  openFamilies.value = {
    ...openFamilies.value,
    [familyId]: !openFamilies.value[familyId],
  }
}

function getOptionQty(stepId: string, optionKey: string): number {
  return selectionsByStep.value[stepId]?.[optionKey]?.quantity || 0
}

function stepSelectedTotal(stepId: string): number {
  const map = selectionsByStep.value[stepId] || {}
  return Object.values(map).reduce((sum, entry) => sum + entry.quantity, 0)
}

function familySelectedCount(family: { models: Array<{ options: PublicLotOption[] }> }): number {
  let count = 0
  for (const m of family.models) {
    for (const o of m.options) {
      count += getOptionQty(currentStep.value.id, o.key)
    }
  }
  return count
}

/**
 * Total stock available for this option, subtracting regular cart items,
 * other lot instances in cart, and OTHER steps in this same builder.
 */
function getRemainingStockForOption(stepId: string, opt: PublicLotOption): number {
  const excludeInstanceId = lotsStore.editingCartInstance?.instanceId || null
  const usedInCart = cartStore.getTotalReservedQuantity(opt.productId, opt.variantId, excludeInstanceId)
  let usedInOtherSteps = 0
  for (const [sId, map] of Object.entries(selectionsByStep.value)) {
    if (sId === stepId) continue
    usedInOtherSteps += map[opt.key]?.quantity || 0
  }
  return Math.max(0, Number(opt.stock || 0) - usedInCart - usedInOtherSteps)
}

function canIncrementOption(step: PublicLotStep, opt: PublicLotOption): boolean {
  const currentQty = getOptionQty(step.id, opt.key)
  const remaining = getRemainingStockForOption(step.id, opt)
  if (step.required_qty === 1) {
    // Allow 1-tap switching between options when required_qty === 1
    return currentQty === 0 && remaining >= 1
  }
  const totalInStep = stepSelectedTotal(step.id)
  return totalInStep < step.required_qty && currentQty < remaining
}

function incrementOption(step: PublicLotStep, opt: PublicLotOption) {
  if (!canIncrementOption(step, opt)) return
  haptic('light')
  const nextStepMap = step.required_qty === 1 ? {} : { ...(selectionsByStep.value[step.id] || {}) }
  const prev = nextStepMap[opt.key]?.quantity || 0
  nextStepMap[opt.key] = { option: opt, quantity: prev + 1 }
  selectionsByStep.value = {
    ...selectionsByStep.value,
    [step.id]: nextStepMap,
  }
}

function decrementOption(step: PublicLotStep, opt: PublicLotOption) {
  const current = getOptionQty(step.id, opt.key)
  if (current <= 0) return
  haptic('light')
  const nextStepMap = { ...(selectionsByStep.value[step.id] || {}) }
  if (current <= 1) {
    delete nextStepMap[opt.key]
  } else {
    nextStepMap[opt.key] = { option: opt, quantity: current - 1 }
  }
  selectionsByStep.value = {
    ...selectionsByStep.value,
    [step.id]: nextStepMap,
  }
}

const currentStepEntries = computed(() => {
  return Object.values(selectionsByStep.value[currentStep.value.id] || {})
})

const currentStepSelectedCount = computed(() => stepSelectedTotal(currentStep.value.id))

const isCurrentStepComplete = computed(() => currentStepSelectedCount.value === currentStep.value.required_qty)

const currentStepSummaryTitle = computed(() => {
  const entries = currentStepEntries.value
  if (entries.length === 1) {
    const e = entries[0]
    return e.option.groupName || e.option.productTitle
  }
  return `Выбрано ${currentStepSelectedCount.value} из ${currentStep.value.required_qty}`
})

const currentStepSummarySub = computed(() => {
  const entries = currentStepEntries.value
  if (entries.length === 1) {
    const e = entries[0]
    const namePart = e.option.variantId ? e.option.label : e.option.productTitle
    return `${namePart} · ${e.quantity} шт.`
  }
  return entries.map((e) => `${e.option.label}${e.quantity > 1 ? ` ×${e.quantity}` : ''}`).join(', ')
})

const computedDynamicTotal = computed(() => {
  if (!lot.value) return 0
  if (lot.value.pricing_mode === 'fixed') {
    return Number(lot.value.fixed_price || 0)
  }
  let sum = 0
  for (const step of lot.value.steps) {
    const entries = Object.values(selectionsByStep.value[step.id] || {})
    if (step.step_pricing_mode === 'gift') continue
    if (step.step_pricing_mode === 'fixed_price') {
      if (entries.length > 0) sum += Number(step.step_price_value || 0)
      continue
    }
    for (const e of entries) {
      const unit = e.option.displayPrice !== null ? e.option.displayPrice : e.option.retailPrice
      sum += unit * e.quantity
    }
  }
  return Math.round((sum + Number.EPSILON) * 100) / 100
})

const currentStepBadgeText = computed(() => {
  if (!lot.value) return ''
  if (currentStep.value.badge_label) return currentStep.value.badge_label
  if (lot.value.pricing_mode === 'dynamic' && currentStep.value.step_pricing_mode === 'gift') {
    return 'В подарок'
  }
  if (currentStepIndex.value === lot.value.steps.length - 1) {
    return `${formatPrice(computedDynamicTotal.value)} BYN`
  }
  return ''
})

const nextButtonText = computed(() => {
  if (!lot.value) return 'Далее'
  if (currentStepIndex.value < lot.value.steps.length - 1) {
    return 'Далее'
  }
  return isEditing.value ? 'Сохранить лот' : 'Собрать лот'
})

function goToStep(idx: number) {
  haptic('selection')
  currentStepIndex.value = idx
  stepSearchQuery.value = ''
  autoOpenStepFamilies(lot.value?.steps[idx])
  nextTick(() => {
    if (scrollRef.value) scrollRef.value.scrollTop = 0
  })
}

function handleBack() {
  if (currentStepIndex.value > 0) {
    goToStep(currentStepIndex.value - 1)
  } else {
    lotsStore.closeLotBuilder()
  }
}

function handleNext() {
  if (!lot.value || !isCurrentStepComplete.value) return
  if (currentStepIndex.value < lot.value.steps.length - 1) {
    goToStep(currentStepIndex.value + 1)
    return
  }
  completeLot()
}

function completeLot() {
  if (!lot.value) return
  const flatSelections: CartLotSelection[] = []
  for (const step of lot.value.steps) {
    const entries = Object.values(selectionsByStep.value[step.id] || {})
    for (const e of entries) {
      flatSelections.push({
        stepId: step.id,
        stepLabel: step.short_label,
        productId: e.option.productId,
        productTitle: e.option.productTitle,
        groupName: e.option.groupName,
        variantId: e.option.variantId,
        variantName: e.option.variantId ? e.option.label : null,
        image: e.option.image,
        quantity: e.quantity,
        unitPriceRub: e.option.displayPrice !== null ? e.option.displayPrice : e.option.retailPrice,
        isGift: lot.value.pricing_mode === 'dynamic' && step.step_pricing_mode === 'gift',
      })
    }
  }

  const lotPayload = {
    lotId: lot.value.id,
    title: lot.value.title.replace(/\n/g, ' '),
    kicker: lot.value.kicker,
    image: lot.value.image_url,
    priceRub: computedDynamicTotal.value,
    cashbackAccrual: lot.value.cashback_accrual_enabled,
    cashbackRedemption: lot.value.cashback_redemption_enabled,
    cashbackLevelProgress: lot.value.cashback_level_progress_enabled,
    selections: flatSelections,
  }

  const wasEditing = isEditing.value
  if (wasEditing && lotsStore.editingCartInstance) {
    cartStore.updateLot(lotsStore.editingCartInstance.instanceId, lotPayload)
  } else {
    cartStore.addLot(lotPayload)
  }

  showSuccess.value = true
  haptic('success')
  window.setTimeout(() => {
    showSuccess.value = false
    lotsStore.closeLotBuilder()
    if (!wasEditing) {
      lotsStore.triggerAssortmentGuide()
    }
  }, 1520)
}

function formatPrice(val: number): string {
  const num = Number(val || 0)
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.00$/, '')
}
</script>

<style scoped>
.lot-builder-root {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: #f3f4f9;
  display: flex;
  justify-content: center;
  font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, sans-serif;
  color: #17181e;
}

.device-flow {
  width: min(100%, 430px);
  height: 100vh;
  height: 100dvh;
  background: #f3f4f9;
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
  animation: df-enter 0.3s cubic-bezier(0.22, 0.78, 0.18, 1) both;
}

@keyframes df-enter {
  from { opacity: 0; transform: translateX(12px); }
  to { opacity: 1; transform: none; }
}

.df-top {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: 6px;
  align-items: center;
  padding: calc(10px + var(--app-safe-top, env(safe-area-inset-top, 0px))) 14px 9px;
  min-height: 54px;
  background: #f3f4f9;
  flex: none;
}

.df-back {
  border: 0;
  background: transparent;
  padding: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  width: max-content;
  cursor: pointer;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  color: #5d626f;
  min-height: 34px;
}

.df-back i {
  height: 9px;
  width: 9px;
  border-left: 1.75px solid currentColor;
  border-bottom: 1.75px solid currentColor;
  transform: rotate(45deg);
  margin-left: 3px;
}

.df-top-title {
  font-size: 13px;
  font-weight: 700;
  color: #292b34;
  white-space: nowrap;
  letter-spacing: -0.15px;
}

.df-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  padding: 0 12px 16px;
}

.df-scroll::-webkit-scrollbar {
  display: none;
}

.df-intro {
  padding: 9px 5px 16px;
}

.df-progress {
  display: grid;
  gap: 7px;
  margin-bottom: 16px;
}

.df-progress-item {
  border: 0;
  background: transparent;
  padding: 0 0 8px;
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 34px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  border-bottom: 2px solid #e0e2e8;
  color: #8f95a0;
  cursor: default;
  text-align: left;
}

.df-progress-item i {
  flex: none;
  font-style: normal;
  width: 23px;
  height: 23px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  background: #e6e8ed;
  color: #757b85;
  font-size: 11px;
  font-weight: 800;
}

.df-progress-item span {
  overflow: hidden;
  text-overflow: ellipsis;
}

.df-progress-active {
  color: #22242b;
  border-color: #ed1937;
}

.df-progress-active i {
  color: #ffffff;
  background: linear-gradient(145deg, #fa3248, #dc0627);
  box-shadow: 0 3px 8px rgba(240, 20, 48, 0.16);
}

.df-progress-done {
  color: #555a66;
  border-color: #ed1937;
  cursor: pointer;
}

.df-progress-done i {
  color: #df1734;
  background: #ffe8ec;
}

.df-intro h1 {
  font-size: 25px;
  font-weight: 700;
  letter-spacing: -0.7px;
  line-height: 1.15;
  margin: 0 0 7px;
  color: #353842;
}

.df-subtitle {
  margin: 0;
  color: #666c78;
  font-size: 13px;
  line-height: 1.4;
  font-weight: 600;
  letter-spacing: -0.1px;
}

.df-catalog {
  display: grid;
  gap: 10px;
}

.df-family {
  border-radius: 23px;
  background: #ffffff;
  box-shadow: 0 2px 6px rgba(32, 36, 46, 0.03);
  overflow: hidden;
  border: 1.5px solid transparent;
  transition: border-color 0.2s;
}

.df-family--open {
  border-color: #e4e6ec;
}

.df-family--selected {
  border-color: #e82c44;
}

.df-family-head {
  width: 100%;
  border: 0;
  background: transparent;
  text-align: left;
  font-family: inherit;
  display: grid;
  grid-template-columns: 70px minmax(0, 1fr) 12px;
  align-items: center;
  gap: 8px;
  min-height: 96px;
  padding: 8px 13px 8px 8px;
  cursor: pointer;
}

.df-thumb {
  width: 70px;
  height: 82px;
  display: grid;
  place-items: center;
  overflow: hidden;
  border-radius: 12px;
  background: #f8f9fb;
}

.df-thumb img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.df-liquid-placeholder {
  width: 53px;
  height: 68px;
  border-radius: 12px;
  background: #f2f3f6;
  color: #9da3ad;
  display: grid;
  place-items: center;
}

.df-family-copy {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.df-family-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.df-family-title-row > strong {
  font-size: 15px;
  line-height: 1.15;
  letter-spacing: -0.36px;
  font-weight: 800;
  color: #24262d;
}

.df-family-picked-pill {
  font-size: 10px;
  font-weight: 800;
  color: #d91936;
  background: #fff0f2;
  padding: 2px 7px;
  border-radius: 999px;
}

.df-search-wrap {
  position: relative;
  margin-top: 12px;
}

.df-search-input {
  width: 100%;
  height: 40px;
  border: 1.5px solid #e2e5ed;
  border-radius: 13px;
  background: #ffffff;
  padding: 0 34px 0 13px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  color: #20232b;
  outline: none;
}

.df-search-input:focus {
  border-color: #ed1937;
}

.df-search-clear {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 50%;
  background: #eceef3;
  color: #555a66;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
}

.df-color-sub-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.df-color-low-stock {
  font-size: 10px;
  font-weight: 700;
  color: #b45309;
}

.df-empty-search {
  padding: 24px 12px;
  text-align: center;
  font-size: 13px;
  font-weight: 600;
  color: #858b95;
}

.df-family-desc {
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1.38;
  color: #626873;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.df-family-price {
  font-size: 10px;
  font-weight: 700;
  color: #5d636e;
}

.df-family-price b {
  font-size: 15px;
  font-weight: 800;
  color: #e91c36;
}

.df-family-gift {
  font-size: 10.5px;
  font-weight: 800;
  color: #d91936;
}

.df-chevron {
  width: 8px;
  height: 8px;
  border-right: 1.5px solid #797f88;
  border-top: 1.5px solid #797f88;
  transform: rotate(45deg);
  transition: transform 0.22s;
}

.df-family--open .df-chevron {
  transform: rotate(135deg);
}

.df-expanded {
  border-top: 1px solid #eff0f3;
  padding: 11px 12px 6px;
  animation: df-reveal 0.22s ease both;
}

@keyframes df-reveal {
  from { opacity: 0.5; transform: translateY(-3px); }
  to { opacity: 1; transform: none; }
}

.df-model-block + .df-model-block {
  margin-top: 10px;
}

.df-model {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  padding: 0 3px 7px;
}

.df-model b {
  font-size: 13px;
  font-weight: 700;
  color: #292c35;
}

.df-model span {
  font-size: 10px;
  color: #9298a2;
  font-weight: 600;
  white-space: nowrap;
}

.df-color {
  display: grid;
  grid-template-columns: 21px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  min-height: 45px;
  padding: 4px 3px;
  border-top: 1px solid #f0f1f4;
}

.df-swatch {
  display: block;
  width: 19px;
  height: 19px;
  background: var(--swatch, #c9cdd5);
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px rgba(23, 24, 30, 0.08);
  overflow: hidden;
}

.df-swatch--img img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.df-flavour-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #c9cdd5;
  justify-self: center;
}

.df-color--selected .df-flavour-dot {
  background: #ed1937;
}

.df-color-meta {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.df-color-name {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.25;
  color: #30323b;
}

.df-color-price {
  font-size: 10px;
  font-weight: 700;
  color: #e91c36;
}

.df-qty {
  display: grid;
  grid-template-columns: 29px 20px 29px;
  align-items: center;
  gap: 3px;
  justify-items: center;
  font-size: 12px;
  font-weight: 700;
  color: #a6aab2;
}

.df-color--selected .df-qty-val {
  color: #20232b;
}

.df-qty-btn {
  border: 0;
  width: 29px;
  height: 29px;
  display: grid;
  place-items: center;
  border-radius: 9px;
  font-size: 19px;
  font-weight: 600;
  font-family: inherit;
  line-height: 1;
  cursor: pointer;
  user-select: none;
  transition: transform 0.12s;
}

.df-qty-btn:active:not(:disabled) {
  transform: scale(0.91);
}

.df-minus {
  background: #edeef2;
  color: #393b43;
}

.df-minus:disabled {
  background: #f0f1f5;
  color: #a4a8b1;
  cursor: default;
}

.df-plus {
  background: linear-gradient(145deg, #ff364b, #d90e2d);
  color: #ffffff;
  box-shadow: 0 3px 7px rgba(223, 23, 53, 0.16);
}

.df-plus:disabled {
  background: #f5e8ec;
  color: #db9aa4;
  box-shadow: none;
  cursor: default;
}

.df-bottom {
  flex: none;
  padding: 11px 13px calc(13px + env(safe-area-inset-bottom, 0px));
  background: #ffffff;
  border-radius: 22px 22px 0 0;
  box-shadow: 0 -7px 25px rgba(32, 36, 47, 0.05);
  display: grid;
  gap: 9px;
}

.df-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 22px;
  gap: 8px;
  padding: 0 3px;
}

.df-status-label {
  font-size: 11px;
  color: #898f9a;
  font-weight: 600;
}

.df-status-empty {
  font-size: 11px;
  color: #858b95;
  font-weight: 700;
}

.df-selected-summary {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.df-selected-summary b {
  font-size: 12px;
  font-weight: 800;
  color: #22242c;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.df-selected-summary small {
  font-size: 10px;
  font-weight: 600;
  color: #858b95;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.df-badge {
  color: #22242c;
  background: #f2f4f8;
  border-radius: 8px;
  padding: 5px 8px;
  font-size: 11px;
  font-weight: 800;
  white-space: nowrap;
  flex: none;
}

.df-badge--gift {
  color: #d91936;
  background: #fff0f2;
}

.df-next {
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  width: 100%;
  height: 48px;
  border: 0;
  border-radius: 15px;
  background: linear-gradient(138deg, #fa2c44 0%, #e31230 57%, #c90023 100%);
  box-shadow: 0 6px 15px rgba(226, 10, 44, 0.16);
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: #ffffff;
  cursor: pointer;
}

.df-next-arrow {
  position: absolute;
  right: 17px;
  font-size: 18px;
  font-weight: 600;
}

.df-next.disabled {
  background: #eceef2;
  color: #a6abb5;
  box-shadow: none;
  cursor: default;
}

/* Экран успеха */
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
}

@keyframes lot-success-hide {
  0%, 66% { opacity: 1; }
  100% { opacity: 0; }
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
</style>

<template>
  <AdminModal
    :isOpen="isOpen && group !== null"
    :title="group?.name || 'Линейка'"
    size="lg"
    :showActions="false"
    @close="$emit('close')"
    @cancel="$emit('close')"
  >
    <div v-if="group && evalInfo" data-test="catalog-v2-rest-detail-modal">
      <!-- 1. Hero-карточка: причина + баланс и прогноз -->
      <div class="cv2-rest-hero">
        <div v-if="evalInfo.buyAlertBanner" class="cv2-rest-alert" data-test="catalog-v2-rest-detail-alert">
          {{ evalInfo.buyAlertBanner }}
        </div>
        <div class="cv2-rest-balance">
          <div>
            <b class="tabular-nums">{{ evalInfo.totalStock }} шт.</b>
            <small class="tabular-nums">
              Точка {{ evalInfo.retailStock }} · Склад {{ evalInfo.warehouseStock }}
            </small>
          </div>
          <div class="text-right">
            <b class="tabular-nums">{{ balanceForecastLabel }}</b>
            <small>{{ salesRateLabel }}</small>
          </div>
        </div>
      </div>

      <!-- 2. Интерактивный калькулятор дозакупа -->
      <section
        v-if="!evalInfo.isConsumable && evalInfo.dailyRate > 0"
        class="cv2-rest-plan"
        data-test="catalog-v2-rest-calc"
      >
        <div class="cv2-rest-plan-top">
          <label class="cv2-rest-plan-label">
            <span>Хочу запас на</span>
            <select
              v-model="selectedPreset"
              data-test="catalog-v2-rest-calc-select"
              @change="onPresetChange"
            >
              <option
                v-for="days in settings.calcDayOptions"
                :key="days"
                :value="String(days)"
              >
                {{ pluralizeDays(days) }}
              </option>
              <option value="custom">Свой срок…</option>
            </select>
            <input
              v-if="selectedPreset === 'custom'"
              v-model.number="customDays"
              type="number"
              min="1"
              max="180"
              step="1"
              aria-label="Свой срок запаса, дней"
              data-test="catalog-v2-rest-calc-custom"
              class="cv2-rest-plan-custom"
            />
            <span v-if="selectedPreset === 'custom'" class="text-xs text-[#57585d]">дн.</span>
          </label>

          <output class="cv2-rest-plan-out" data-test="catalog-v2-rest-calc-output">
            <b class="tabular-nums">Докупить {{ plan.needQty }} шт.</b>
            <small v-if="plan.subtitle">{{ plan.subtitle }}</small>
          </output>
        </div>

        <div class="cv2-rest-plan-actions">
          <span v-if="draftQty > 0" class="cv2-rest-draft-pill" data-test="catalog-v2-rest-draft-pill">
            В черновике · {{ draftQty }} шт.
          </span>

          <div class="ml-auto flex flex-wrap items-center gap-2">
            <button
              v-if="draftQty > 0"
              type="button"
              class="cv2-btn cv2-btn--flat !px-2.5 !py-1.5 !text-xs"
              data-test="catalog-v2-rest-draft-remove"
              @click="$emit('update-draft', group.id, 0)"
            >
              Убрать
            </button>
            <button
              v-if="plan.needQty > 0"
              type="button"
              class="cv2-btn cv2-btn--primary !px-3.5 !py-1.5 !text-xs"
              data-test="catalog-v2-rest-add-draft"
              @click="$emit('update-draft', group.id, plan.needQty)"
            >
              {{ draftQty > 0 ? `Обновить в черновике · ${plan.needQty} шт.` : `＋ В черновик закупки (${plan.needQty} шт.)` }}
            </button>
          </div>
        </div>
      </section>

      <!-- Компактное добавление в черновик, если продаж за период не было -->
      <div
        v-else-if="!evalInfo.isConsumable"
        class="cv2-rest-manual-draft"
        data-test="catalog-v2-rest-manual-draft"
      >
        <span class="text-xs text-[#516789]">
          {{ draftQty > 0 ? `В черновике закупки · ${draftQty} шт.` : 'Добавить линейку в черновик закупки' }}
        </span>
        <div class="ml-auto flex items-center gap-1.5">
          <input
            v-model.number="manualDraftQty"
            type="number"
            min="1"
            max="10000"
            step="1"
            aria-label="Количество для закупки, шт."
            data-test="catalog-v2-rest-manual-draft-input"
            class="w-20 rounded-lg border border-[#d5d6da] bg-white px-2.5 py-1 text-right text-xs text-[#12254b] outline-none focus:border-[#247aff]"
          />
          <button
            type="button"
            class="cv2-btn !px-3 !py-1.5 !text-xs"
            data-test="catalog-v2-rest-manual-draft-btn"
            @click="applyManualDraft"
          >
            {{ draftQty > 0 ? 'Обновить' : '＋ В черновик' }}
          </button>
          <button
            v-if="draftQty > 0"
            type="button"
            class="cv2-btn cv2-btn--flat !px-2 !py-1.5 !text-xs"
            @click="$emit('update-draft', group.id, 0)"
          >
            ×
          </button>
        </div>
      </div>

      <!-- 3. Сворачиваемая настройка индивидуальных уведомлений линейки -->
      <details
        v-if="!evalInfo.isConsumable"
        ref="toolDetailsRef"
        class="cv2-rest-tool"
        data-test="catalog-v2-rest-thresholds-details"
      >
        <summary>
          <span>Настроить уведомления</span>
          <span v-if="hasCustomThresholds" class="cv2-rest-custom-dot">Свои пороги</span>
        </summary>

        <form class="mt-2.5 space-y-3" @submit.prevent="saveThresholds">
          <p class="text-xs text-[#637389]">
            Линейка попадёт в «Закупить», если сработает хотя бы одно условие.
          </p>

          <div class="grid gap-3 sm:grid-cols-3">
            <label class="block text-xs font-medium text-[#354a6b]">
              <span>Дней осталось ≤</span>
              <input
                v-model.number="thresholdDays"
                type="number"
                min="0"
                max="90"
                step="1"
                required
                data-test="catalog-v2-rest-threshold-days"
                class="mt-1 w-full rounded-xl border border-[#e0e6f0] bg-white px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
              />
              <small class="mt-1 block text-[11px] text-[#7b8ca6]">
                Общий порог: {{ settings.buyDaysLimit }} дн.
              </small>
            </label>

            <label class="block text-xs font-medium text-[#354a6b]">
              <span>В наличии, % вариантов ≤</span>
              <input
                v-model.number="thresholdPct"
                type="number"
                min="0"
                max="100"
                step="1"
                required
                data-test="catalog-v2-rest-threshold-pct"
                class="mt-1 w-full rounded-xl border border-[#e0e6f0] bg-white px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
              />
              <small class="mt-1 block text-[11px] text-[#7b8ca6]">
                Общий порог: {{ settings.buyVariantsPct }}%
              </small>
            </label>

            <label class="block text-xs font-medium text-[#354a6b]">
              <span>Всего штук меньше</span>
              <input
                v-model.number="thresholdMin"
                type="number"
                min="0"
                max="100000"
                step="1"
                required
                data-test="catalog-v2-rest-threshold-min"
                class="mt-1 w-full rounded-xl border border-[#e0e6f0] bg-white px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
              />
              <small class="mt-1 block text-[11px] text-[#7b8ca6]">
                0 — не ограничивать
              </small>
            </label>
          </div>

          <p v-if="thresholdError" class="text-xs text-[#d74255]" role="alert">
            {{ thresholdError }}
          </p>

          <div class="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              class="cv2-btn !px-4 !py-2 !text-xs"
              :disabled="savingThresholds"
              data-test="catalog-v2-rest-threshold-save"
            >
              {{ savingThresholds ? 'Сохраняем…' : 'Применить' }}
            </button>
            <button
              v-if="hasCustomThresholds"
              type="button"
              class="cv2-btn cv2-btn--flat !px-3 !py-2 !text-xs"
              :disabled="savingThresholds"
              data-test="catalog-v2-rest-threshold-reset"
              @click="resetThresholdsToGlobal"
            >
              Сбросить к общим
            </button>
          </div>
        </form>
      </details>

      <!-- 4. Таблица вариантов / вкусов с сортировкой и быстрым перемещением -->
      <div v-if="loading" class="py-6 text-center text-sm text-[#677c99]">
        Загружаем варианты…
      </div>

      <div v-else-if="sortedItems.length" class="cv2-rest-vlist" data-test="catalog-v2-rest-variants">
        <div class="cv2-rest-vrow is-head">
          <span>Вариант</span>
          <button
            type="button"
            :class="{ 'is-on': variantSort.key === 'retail' }"
            data-test="catalog-v2-rest-vsort-retail"
            @click="toggleVariantSort('retail')"
          >
            Точка {{ sortArrow('retail') }}
          </button>
          <button
            type="button"
            :class="{ 'is-on': variantSort.key === 'warehouse' }"
            data-test="catalog-v2-rest-vsort-warehouse"
            @click="toggleVariantSort('warehouse')"
          >
            Склад {{ sortArrow('warehouse') }}
          </button>
          <button
            type="button"
            :class="{ 'is-on': variantSort.key === 'total' }"
            data-test="catalog-v2-rest-vsort-total"
            @click="toggleVariantSort('total')"
          >
            Всего {{ sortArrow('total') }}
          </button>
          <span />
        </div>

        <div
          v-for="item in sortedItems"
          :key="item.rowKey"
          class="cv2-rest-vrow"
          :class="{ 'cv2-danger': item.totalStock <= 0 }"
          :data-test="`catalog-v2-rest-variant-${item.rowKey}`"
        >
          <b class="truncate">
            {{ item.title }}<template v-if="item.variantName"> — {{ item.variantName }}</template>
          </b>
          <span class="tabular-nums" :class="{ 'cv2-rest-col-hl': variantSort.key === 'retail' }">
            {{ item.retailStock }}
          </span>
          <span class="tabular-nums" :class="{ 'cv2-rest-col-hl': variantSort.key === 'warehouse' }">
            {{ item.warehouseStock }}
          </span>
          <b class="tabular-nums" :class="{ 'cv2-rest-col-hl': variantSort.key === 'total' }">
            {{ item.totalStock }}
          </b>
          <div class="text-right">
            <button
              v-if="needsMove(item)"
              type="button"
              class="cv2-link-move"
              :data-test="`catalog-v2-rest-move-${item.rowKey}`"
              @click="$emit('quick-move', item)"
            >
              Переместить
            </button>
          </div>
        </div>
      </div>

      <div v-else class="rounded-xl bg-[#f5f8fc] px-4 py-5 text-center text-sm text-[#677c99]">
        В этой линейке пока нет позиций
      </div>

      <!-- Подвал -->
      <div class="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#e6ecf5] pt-4">
        <button
          type="button"
          class="cv2-btn cv2-btn--flat"
          data-test="catalog-v2-rest-open-group"
          @click="$emit('open-group', group.id)"
        >
          Открыть линейку
        </button>
        <button
          type="button"
          class="cv2-btn cv2-btn--primary ml-auto"
          data-test="catalog-v2-rest-detail-done"
          @click="$emit('close')"
        >
          Готово
        </button>
      </div>
    </div>
  </AdminModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AdminModal from '@/components/AdminModal.vue'
import { $fetch } from '@/utils/http'
import {
  computePurchasePlan,
  evaluateRestGroup,
  formatSalesWindowGenitive,
  pluralizeDays,
  type CatalogV2RestMode,
} from './restUtils'
import type {
  CatalogV2Group,
  CatalogV2Item,
  CatalogV2ItemsResponse,
  CatalogV2RestSettings,
} from './types'

type VariantSortKey = 'retail' | 'warehouse' | 'total'

const props = defineProps<{
  isOpen: boolean
  group: CatalogV2Group | null
  settings: CatalogV2RestSettings
  fromMode: CatalogV2RestMode
  draftQty: number
  authHeaders: Record<string, string>
  refreshTick?: number
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'open-group', groupId: string): void
  (e: 'thresholds-saved', message: string): void
  (e: 'quick-move', item: CatalogV2Item): void
  (e: 'update-draft', groupId: string, qty: number): void
}>()

const loading = ref(false)
const items = ref<CatalogV2Item[]>([])
const variantSort = ref<{ key: VariantSortKey | null; dir: 1 | -1 }>({ key: null, dir: 1 })

const selectedPreset = ref<string>('14')
const customDays = ref<number>(14)
const manualDraftQty = ref<number>(10)

const thresholdDays = ref<number>(4)
const thresholdPct = ref<number>(50)
const thresholdMin = ref<number>(0)
const savingThresholds = ref(false)
const thresholdError = ref('')
const toolDetailsRef = ref<HTMLDetailsElement | null>(null)

const evalInfo = computed(() => (
  props.group ? evaluateRestGroup(props.group, props.settings) : null
))

const hasCustomThresholds = computed(() => (
  Boolean(props.group && (props.group.restDaysLimit != null || props.group.restVariantsPct != null))
))

const activeTargetDays = computed(() => {
  if (selectedPreset.value === 'custom') {
    const val = Math.floor(Number(customDays.value) || 1)
    return Math.min(Math.max(val, 1), 180)
  }
  return Math.max(1, Number(selectedPreset.value) || props.settings.calcDefaultDays || 14)
})

const plan = computed(() => {
  if (!evalInfo.value) return { needQty: 0, each: 0, extra: 0, subtitle: '' }
  return computePurchasePlan(evalInfo.value, activeTargetDays.value)
})

const balanceForecastLabel = computed(() => {
  if (!evalInfo.value) return '—'
  if (evalInfo.value.totalStock <= 0) return 'Нет в наличии'
  if (evalInfo.value.dailyRate <= 0 || evalInfo.value.daysLeft === null) return 'Нет прогноза'
  if (evalInfo.value.daysLeft < 1) return 'Меньше дня'
  return `Запас ≈ ${pluralizeDays(Math.round(evalInfo.value.daysLeft))}`
})

const salesRateLabel = computed(() => {
  if (!evalInfo.value) return ''
  const windowLabel = formatSalesWindowGenitive(props.settings.salesWindowDays)
  const sourceSuffix = props.settings.salesSource === 'pos_only' ? ' · только розница' : ''
  if (evalInfo.value.dailyRate <= 0) {
    return `Нет продаж за ${windowLabel}${sourceSuffix}`
  }
  const formatted = evalInfo.value.dailyRate.toLocaleString('ru-RU', { maximumFractionDigits: 2 })
  return `${formatted} шт. в день за ${windowLabel}${sourceSuffix}`
})

function needsMove(item: CatalogV2Item): boolean {
  return item.retailStock <= props.settings.moveRetailMax && item.warehouseStock > 0
}

function sortArrow(key: VariantSortKey): string {
  if (variantSort.value.key !== key) return '↕'
  return variantSort.value.dir === 1 ? '↑' : '↓'
}

function toggleVariantSort(key: VariantSortKey) {
  if (variantSort.value.key === key) {
    variantSort.value = { key, dir: variantSort.value.dir === 1 ? -1 : 1 }
  } else {
    variantSort.value = { key, dir: 1 }
  }
}

const sortedItems = computed(() => {
  const list = items.value.slice()
  const { key, dir } = variantSort.value
  if (key) {
    return list.sort((a, b) => {
      const av = key === 'retail' ? a.retailStock : key === 'warehouse' ? a.warehouseStock : a.totalStock
      const bv = key === 'retail' ? b.retailStock : key === 'warehouse' ? b.warehouseStock : b.totalStock
      return dir * (av - bv) || a.title.localeCompare(b.title, 'ru')
    })
  }
  if (props.fromMode === 'move') {
    return list.sort((a, b) => {
      const am = needsMove(a) ? 1 : 0
      const bm = needsMove(b) ? 1 : 0
      if (am !== bm) return bm - am
      return a.retailStock - b.retailStock || b.warehouseStock - a.warehouseStock || a.title.localeCompare(b.title, 'ru')
    })
  }
  return list.sort((a, b) => a.totalStock - b.totalStock || a.title.localeCompare(b.title, 'ru'))
})

function syncCalculatorDefaults() {
  const def = props.settings.calcDefaultDays || 14
  if (props.settings.calcDayOptions.includes(def)) {
    selectedPreset.value = String(def)
    customDays.value = def
  } else {
    selectedPreset.value = 'custom'
    customDays.value = def
  }
}

function onPresetChange() {
  if (selectedPreset.value !== 'custom') {
    customDays.value = Number(selectedPreset.value) || props.settings.calcDefaultDays || 14
  }
}

function syncThresholdsFromGroup() {
  if (!props.group) return
  thresholdDays.value = props.group.restDaysLimit ?? props.settings.buyDaysLimit
  thresholdPct.value = props.group.restVariantsPct ?? props.settings.buyVariantsPct
  thresholdMin.value = props.group.minStockThreshold ?? 0
  thresholdError.value = ''
  manualDraftQty.value = props.draftQty > 0 ? props.draftQty : Math.max(1, props.group.minStockThreshold || 10)
}

function applyManualDraft() {
  if (!props.group) return
  const qty = Math.max(1, Math.floor(Number(manualDraftQty.value) || 1))
  emit('update-draft', props.group.id, qty)
}

async function saveThresholds() {
  if (!props.group) return
  thresholdError.value = ''
  const d = Math.floor(Number(thresholdDays.value))
  const p = Math.floor(Number(thresholdPct.value))
  const m = Math.floor(Number(thresholdMin.value))
  if (!Number.isFinite(d) || d < 0 || d > 90) {
    thresholdError.value = 'Дней осталось: укажите число от 0 до 90'
    return
  }
  if (!Number.isFinite(p) || p < 0 || p > 100) {
    thresholdError.value = 'Процент вариантов: укажите число от 0 до 100'
    return
  }
  if (!Number.isFinite(m) || m < 0) {
    thresholdError.value = 'Минимальный остаток должен быть ≥ 0'
    return
  }

  savingThresholds.value = true
  try {
    await $fetch(`/api/admin/catalog-v2/groups/${encodeURIComponent(props.group.id)}/rest-thresholds`, {
      method: 'PATCH',
      headers: props.authHeaders,
      body: {
        restDaysLimit: d,
        restVariantsPct: p,
        minStockThreshold: m,
      },
    })
    emit('thresholds-saved', 'Пороги уведомлений обновлены')
  } catch (err: any) {
    thresholdError.value = err?.data?.message || err?.message || 'Не удалось сохранить пороги'
  } finally {
    savingThresholds.value = false
  }
}

async function resetThresholdsToGlobal() {
  if (!props.group) return
  savingThresholds.value = true
  thresholdError.value = ''
  try {
    await $fetch(`/api/admin/catalog-v2/groups/${encodeURIComponent(props.group.id)}/rest-thresholds`, {
      method: 'PATCH',
      headers: props.authHeaders,
      body: {
        restDaysLimit: null,
        restVariantsPct: null,
      },
    })
    emit('thresholds-saved', 'Пороги сброшены к общим настройкам')
  } catch (err: any) {
    thresholdError.value = err?.data?.message || err?.message || 'Не удалось сбросить пороги'
  } finally {
    savingThresholds.value = false
  }
}

async function loadItems() {
  if (!props.isOpen || !props.group) return
  loading.value = true
  try {
    const params = new URLSearchParams({
      scope: 'group',
      groupId: props.group.id,
      includeChildren: 'true',
      limit: '500',
      page: '1',
    })
    const res = await $fetch<CatalogV2ItemsResponse>(`/api/admin/catalog-v2/items?${params.toString()}`, {
      headers: props.authHeaders,
    })
    items.value = res.items || []
  } catch {
    items.value = []
  } finally {
    loading.value = false
  }
}

watch(
  () => [props.isOpen, props.group?.id] as const,
  ([open]) => {
    if (open) {
      variantSort.value = { key: null, dir: 1 }
      syncCalculatorDefaults()
      syncThresholdsFromGroup()
      void loadItems()
    } else {
      items.value = []
    }
  },
  { immediate: true },
)

watch(
  () => [props.group?.restDaysLimit, props.group?.restVariantsPct, props.group?.minStockThreshold, props.settings],
  () => {
    if (props.isOpen) syncThresholdsFromGroup()
  },
)

watch(
  () => props.refreshTick,
  () => {
    if (props.isOpen && props.group) {
      void loadItems()
    }
  },
)
</script>

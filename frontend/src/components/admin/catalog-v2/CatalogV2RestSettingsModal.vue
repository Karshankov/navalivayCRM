<template>
  <AdminModal
    :isOpen="isOpen"
    title="Настройки раздела «Остатки»"
    description="Глобальные правила расчёта прогноза и уведомлений. У каждой линейки можно переопределить пороги отдельно."
    size="lg"
    :showActions="false"
    @close="$emit('close')"
    @cancel="$emit('close')"
  >
    <form class="space-y-4" data-test="catalog-v2-rest-settings-form" @submit.prevent="submit">
      <!-- 1. Расчёт скорости продаж -->
      <section class="cv2-rest-set-block">
        <h3 class="cv2-rest-set-title">
          <span>1</span>
          Расчёт скорости продаж
        </h3>

        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <span class="block text-xs font-semibold text-[#455876]">Период расчёта, дней</span>
            <div class="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                v-for="preset in [7, 14, 30]"
                :key="preset"
                type="button"
                class="cv2-rest-chip"
                :class="{ 'is-active': form.salesWindowDays === preset }"
                :data-test="`catalog-v2-rest-window-${preset}`"
                @click="form.salesWindowDays = preset"
              >
                {{ preset }} дн.
              </button>
              <input
                v-model.number="form.salesWindowDays"
                type="number"
                min="1"
                max="90"
                step="1"
                required
                aria-label="Свой период расчёта продаж, дней"
                data-test="catalog-v2-rest-window-input"
                class="w-20 rounded-xl border border-[#e0e6f0] bg-white px-2.5 py-1.5 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
              />
            </div>
            <small class="mt-1.5 block text-xs text-[#677c99]">
              За сколько последних дней считать средний темп продаж в день.
            </small>
          </div>

          <div>
            <span class="block text-xs font-semibold text-[#455876]">Какие продажи учитывать</span>
            <div class="mt-2 grid grid-cols-1 gap-1.5">
              <label class="cv2-rest-radio" :class="{ 'is-active': form.salesSource === 'all' }">
                <input
                  v-model="form.salesSource"
                  type="radio"
                  value="all"
                  data-test="catalog-v2-rest-source-all"
                />
                <span>
                  <b>Розница + заказы сайта/бота</b>
                  <small>Все завершённые продажи и выданные заказы</small>
                </span>
              </label>
              <label class="cv2-rest-radio" :class="{ 'is-active': form.salesSource === 'pos_only' }">
                <input
                  v-model="form.salesSource"
                  type="radio"
                  value="pos_only"
                  data-test="catalog-v2-rest-source-pos"
                />
                <span>
                  <b>Только розница (касса)</b>
                  <small>Без онлайн-заказов сайта и Telegram</small>
                </span>
              </label>
            </div>
          </div>
        </div>
      </section>

      <!-- 2. Правила «Закупить» и «Скоро закончатся» -->
      <section class="cv2-rest-set-block">
        <h3 class="cv2-rest-set-title">
          <span>2</span>
          Пороги «Закупить» и «Скоро закончатся»
        </h3>
        <div class="grid gap-3.5 sm:grid-cols-3">
          <label class="block text-xs font-semibold text-[#455876]">
            <span>Закупить: дней запаса ≤</span>
            <input
              v-model.number="form.buyDaysLimit"
              type="number"
              min="0"
              max="90"
              step="1"
              required
              data-test="catalog-v2-rest-buy-days"
              class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] bg-white px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
            />
          </label>
          <label class="block text-xs font-semibold text-[#455876]">
            <span>Закупить: в наличии ≤ %</span>
            <input
              v-model.number="form.buyVariantsPct"
              type="number"
              min="0"
              max="100"
              step="1"
              required
              data-test="catalog-v2-rest-buy-pct"
              class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] bg-white px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
            />
          </label>
          <label class="block text-xs font-semibold text-[#455876]">
            <span>Скоро закончатся: ≤ дней</span>
            <input
              v-model.number="form.soonDaysHorizon"
              type="number"
              min="1"
              max="180"
              step="1"
              required
              data-test="catalog-v2-rest-soon-days"
              class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] bg-white px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
            />
          </label>
        </div>
        <small class="mt-2 block text-xs text-[#677c99]">
          Линейка попадает в «Закупить», если сработало хотя бы одно правило (дни, % вкусов или минимальный остаток линейки).
        </small>
      </section>

      <!-- 3. Довезти и скрытие пустых -->
      <section class="cv2-rest-set-block">
        <h3 class="cv2-rest-set-title">
          <span>3</span>
          Довезти со склада и скрытие пустых
        </h3>
        <div class="grid gap-3.5 sm:grid-cols-2">
          <label class="block text-xs font-semibold text-[#455876]">
            <span>Довезти: на точке ≤ шт. (если на складе &gt; 0)</span>
            <input
              v-model.number="form.moveRetailMax"
              type="number"
              min="0"
              max="50"
              step="1"
              required
              data-test="catalog-v2-rest-move-max"
              class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] bg-white px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
            />
          </label>
          <label class="block text-xs font-semibold text-[#455876]">
            <span>Скрывать пустые линейки через, дней</span>
            <input
              v-model.number="form.zeroHideAfterDays"
              type="number"
              min="1"
              max="365"
              step="1"
              required
              data-test="catalog-v2-rest-zero-days"
              class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] bg-white px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
            />
          </label>
        </div>
      </section>

      <!-- 4. Калькулятор дозакупа -->
      <section class="cv2-rest-set-block">
        <h3 class="cv2-rest-set-title">
          <span>4</span>
          Калькулятор дозакупа
        </h3>
        <div class="grid gap-3.5 sm:grid-cols-2">
          <label class="block text-xs font-semibold text-[#455876]">
            <span>Горизонт по умолчанию, дней</span>
            <input
              v-model.number="form.calcDefaultDays"
              type="number"
              min="1"
              max="180"
              step="1"
              required
              data-test="catalog-v2-rest-calc-default"
              class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] bg-white px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
            />
          </label>
          <label class="block text-xs font-semibold text-[#455876]">
            <span>Варианты в списке (через запятую)</span>
            <input
              v-model="calcOptionsText"
              type="text"
              required
              placeholder="7, 14, 21, 30"
              data-test="catalog-v2-rest-calc-options"
              class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] bg-white px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
            />
          </label>
        </div>
        <small class="mt-1.5 block text-xs text-[#677c99]">
          Прямо в калькуляторе линейки всегда можно выбрать «Свой срок» и ввести любое число дней.
        </small>
      </section>

      <p v-if="errorText" class="text-xs font-medium text-[#d74255]" role="alert">
        {{ errorText }}
      </p>

      <div class="flex flex-wrap items-center gap-2 border-t border-[#e6ecf5] pt-4">
        <button
          type="button"
          class="cv2-btn cv2-btn--flat !text-xs"
          :disabled="saving"
          data-test="catalog-v2-rest-settings-reset"
          @click="resetDefaults"
        >
          По умолчанию
        </button>
        <button
          type="button"
          class="cv2-btn cv2-btn--flat ml-auto"
          :disabled="saving"
          @click="$emit('close')"
        >
          Отмена
        </button>
        <button
          type="submit"
          class="cv2-btn cv2-btn--primary"
          :disabled="saving"
          data-test="catalog-v2-rest-settings-save"
        >
          {{ saving ? 'Сохраняем…' : 'Сохранить' }}
        </button>
      </div>
    </form>
  </AdminModal>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import AdminModal from '@/components/AdminModal.vue'
import { $fetch } from '@/utils/http'
import { DEFAULT_CATALOG_V2_REST_SETTINGS, resolveRestSettings } from './restUtils'
import type { CatalogV2RestSettings } from './types'

const props = defineProps<{
  isOpen: boolean
  settings: CatalogV2RestSettings
  authHeaders: Record<string, string>
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved', next: CatalogV2RestSettings): void
}>()

const form = reactive<CatalogV2RestSettings>({
  ...DEFAULT_CATALOG_V2_REST_SETTINGS,
  calcDayOptions: [...DEFAULT_CATALOG_V2_REST_SETTINGS.calcDayOptions],
})
const calcOptionsText = ref('7, 14, 21, 30')
const saving = ref(false)
const errorText = ref('')

function syncFromProps() {
  const s = resolveRestSettings(props.settings)
  Object.assign(form, s)
  calcOptionsText.value = s.calcDayOptions.join(', ')
  errorText.value = ''
}

function resetDefaults() {
  Object.assign(form, {
    ...DEFAULT_CATALOG_V2_REST_SETTINGS,
    calcDayOptions: [...DEFAULT_CATALOG_V2_REST_SETTINGS.calcDayOptions],
  })
  calcOptionsText.value = DEFAULT_CATALOG_V2_REST_SETTINGS.calcDayOptions.join(', ')
  errorText.value = ''
}

function parseCalcOptions(): number[] | null {
  const parts = calcOptionsText.value
    .split(/[\s,;]+/)
    .map((p) => p.trim())
    .filter(Boolean)
  if (!parts.length || parts.length > 8) return null
  const out: number[] = []
  const seen = new Set<number>()
  for (const part of parts) {
    const val = Number(part)
    if (!Number.isInteger(val) || val < 1 || val > 180) return null
    if (!seen.has(val)) {
      seen.add(val)
      out.push(val)
    }
  }
  out.sort((a, b) => a - b)
  return out
}

async function submit() {
  errorText.value = ''
  const parsedOptions = parseCalcOptions()
  if (!parsedOptions) {
    errorText.value = 'Укажите от 1 до 8 целых чисел (1–180) через запятую для калькулятора.'
    return
  }

  saving.value = true
  try {
    const saved = await $fetch<CatalogV2RestSettings>('/api/admin/catalog-v2/rest-settings', {
      method: 'PUT',
      headers: props.authHeaders,
      body: {
        salesWindowDays: form.salesWindowDays,
        salesSource: form.salesSource,
        buyDaysLimit: form.buyDaysLimit,
        buyVariantsPct: form.buyVariantsPct,
        soonDaysHorizon: form.soonDaysHorizon,
        moveRetailMax: form.moveRetailMax,
        zeroHideAfterDays: form.zeroHideAfterDays,
        calcDefaultDays: form.calcDefaultDays,
        calcDayOptions: parsedOptions,
      },
    })
    emit('saved', saved)
  } catch (err: any) {
    errorText.value = err?.data?.message || err?.message || 'Не удалось сохранить настройки'
  } finally {
    saving.value = false
  }
}

watch(
  () => [props.isOpen, props.settings] as const,
  ([open]) => {
    if (open) syncFromProps()
  },
  { immediate: true },
)
</script>

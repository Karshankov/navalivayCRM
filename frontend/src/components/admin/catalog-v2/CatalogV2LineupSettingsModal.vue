<template>
  <AdminModal
    :isOpen="isOpen && group !== null"
    title="Настройки линейки"
    :description="group?.name || ''"
    size="lg"
    :showActions="false"
    @close="$emit('close')"
    @cancel="$emit('close')"
  >
    <form
      v-if="group"
      class="space-y-3"
      data-test="catalog-v2-lineup-settings-modal"
      @submit.prevent="submit"
    >
      <!-- Карточка 1: Витрина -->
      <section class="cv2-block11">
        <h3 class="cv2-block11-title">
          <span class="cv2-block11-num">1</span>
          <span>Витрина</span>
        </h3>
        <div class="grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
          <label class="cv2-switch11">
            <span>Скрывать пустую линейку</span>
            <input v-model="form.hideEmpty" type="checkbox" @change="dirty = true" />
          </label>
          <label class="cv2-switch11">
            <span>Показывать на кассе</span>
            <input v-model="form.posPublished" type="checkbox" @change="dirty = true" />
          </label>
          <label
            v-for="mark in significanceMarks"
            :key="mark.id"
            class="cv2-switch11"
          >
            <span>{{ mark.title }}</span>
            <input
              type="checkbox"
              :checked="form.significanceMarkId === mark.id"
              @change="toggleSignificanceMark(mark.id, ($event.target as HTMLInputElement).checked)"
            />
          </label>
        </div>
      </section>

      <!-- Карточка 2: Цены -->
      <section class="cv2-block11 space-y-3">
        <h3 class="cv2-block11-title">
          <span class="cv2-block11-num">2</span>
          <span>Цены</span>
        </h3>

        <div class="grid grid-cols-1 items-end gap-4 sm:grid-cols-2">
          <label class="block text-xs font-medium text-[#455876]">
            <span>Розничная цена, BYN</span>
            <input
              v-model="form.retailPrice"
              type="number"
              min="0.01"
              step="0.01"
              :placeholder="retailPlaceholder"
              data-test="catalog-v2-settings-retail-input"
              class="mt-1 w-full rounded-xl border border-[#e0e6f0] bg-[#fbfcff] px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
              @input="onRetailPriceInput"
            />
          </label>
          <label class="cv2-switch11 pb-2">
            <span>Скидка на всю линейку</span>
            <input
              v-model="form.discountEnabled"
              type="checkbox"
              data-test="catalog-v2-settings-sale-toggle"
              @change="dirty = true"
            />
          </label>
        </div>

        <p class="text-xs text-[#71819d]">
          Розничная цена обновится сразу у всех позиций линейки ({{ group.totalPositionCount }}). Скидки сохранятся.
        </p>

        <div v-if="form.discountEnabled" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label class="block text-xs font-medium text-[#455876]">
            <span>Цена со скидкой, BYN</span>
            <input
              v-model="form.discountPrice"
              type="number"
              min="0.01"
              step="0.01"
              required
              placeholder="Например, 12"
              class="mt-1 w-full rounded-xl border border-[#e0e6f0] bg-[#fbfcff] px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
              @input="dirty = true"
            />
          </label>
          <label class="block text-xs font-medium text-[#455876]">
            <span>Действует по (опционально)</span>
            <input
              v-model="form.discountUntil"
              type="date"
              class="mt-1 w-full rounded-xl border border-[#e0e6f0] bg-[#fbfcff] px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
              @input="dirty = true"
            />
          </label>
        </div>

        <div v-if="wholesaleTiers.length" class="cv2-prices11">
          <label
            v-for="tier in wholesaleTiers"
            :key="tier.id"
            class="block text-xs font-medium text-[#455876]"
          >
            <span>Опт от {{ tier.code }} шт., BYN</span>
            <input
              v-model="form.wholesalePrices[tier.code]"
              type="number"
              min="0"
              step="0.01"
              placeholder="—"
              class="mt-1 w-full rounded-xl border border-[#e0e6f0] bg-[#fbfcff] px-2.5 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
              @input="dirty = true"
            />
          </label>
        </div>
      </section>

      <!-- Карточка 3: Остатки и закупки -->
      <section class="cv2-block11 space-y-2">
        <h3 class="cv2-block11-title">
          <span class="cv2-block11-num">3</span>
          <span>Остатки и закупки</span>
        </h3>
        <div class="grid grid-cols-1 items-end gap-4 sm:grid-cols-2">
          <label class="block text-xs font-medium text-[#455876]">
            <span>Минимальный остаток, шт.</span>
            <input
              v-model="form.minStockThreshold"
              type="number"
              min="0"
              step="1"
              placeholder="Не задан"
              class="mt-1 w-full rounded-xl border border-[#e0e6f0] bg-[#fbfcff] px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
              @input="dirty = true"
            />
          </label>
          <label class="cv2-switch11 pb-2">
            <span>Тотальный контроль</span>
            <input v-model="form.totalControl" type="checkbox" @change="dirty = true" />
          </label>
        </div>
        <p class="text-xs text-[#71819d]">
          Без порога уведомление появится при нулевом остатке.
        </p>
      </section>

      <!-- Какие поля можно не заполнять -->
      <details class="px-1 text-xs text-[#627796]">
        <summary class="cursor-pointer font-semibold text-[#4772b4]">
          Какие поля можно не заполнять
        </summary>
        <div class="mt-2.5 grid grid-cols-1 gap-x-8 gap-y-1.5 sm:grid-cols-2">
          <label class="cv2-switch11 !text-xs">
            <span>Описание</span>
            <input v-model="form.waiveDescription" type="checkbox" @change="dirty = true" />
          </label>
          <label class="cv2-switch11 !text-xs">
            <span>Минимальный остаток</span>
            <input v-model="form.waiveMinStock" type="checkbox" @change="dirty = true" />
          </label>
          <label class="cv2-switch11 !text-xs">
            <span>Оптовые цены</span>
            <input v-model="form.waiveWholesale" type="checkbox" @change="dirty = true" />
          </label>
          <label class="cv2-switch11 !text-xs">
            <span>Крепость</span>
            <input v-model="form.waiveStrengthTier" type="checkbox" @change="dirty = true" />
          </label>
        </div>
      </details>

      <p v-if="errorText" role="alert" class="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
        {{ errorText }}
      </p>

      <!-- Sticky-футер -->
      <footer class="sticky bottom-0 -mx-2 flex flex-wrap items-center gap-2 border-t border-[#dbe5f4] bg-white px-2 pt-3 pb-1">
        <button
          type="button"
          class="cv2-btn cv2-btn--flat !px-2.5 !text-xs"
          data-test="catalog-v2-settings-other-actions"
          @click="$emit('open-other-actions', group)"
        >
          Другие действия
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
          :disabled="!dirty || saving"
          data-test="catalog-v2-settings-save"
        >
          {{ saving ? 'Сохраняем…' : 'Сохранить' }}
        </button>
      </footer>
    </form>
  </AdminModal>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import AdminModal from '@/components/AdminModal.vue'
import { useAdminStore, type SignificanceMark, type WholesaleTier } from '@/stores/admin'
import { $fetch } from '@/utils/http'
import type { CatalogV2Group } from './types'

const props = defineProps<{
  isOpen: boolean
  group: CatalogV2Group | null
  wholesaleTiers: WholesaleTier[]
  significanceMarks: SignificanceMark[]
  authHeaders: Record<string, string>
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved', message: string): void
  (e: 'open-other-actions', group: CatalogV2Group): void
}>()

const adminStore = useAdminStore()
const dirty = ref(false)
const retailPriceChanged = ref(false)
const initialRetailPrice = ref('')
const saving = ref(false)
const errorText = ref('')

const form = reactive({
  hideEmpty: true,
  posPublished: false,
  significanceMarkId: '' as string,
  retailPrice: '',
  discountEnabled: false,
  discountPrice: '',
  discountUntil: '',
  wholesalePrices: {} as Record<string, string>,
  minStockThreshold: '',
  totalControl: false,
  waiveDescription: false,
  waiveMinStock: false,
  waiveWholesale: false,
  waiveStrengthTier: false,
})

function fmtMoney(value: number): string {
  return Number(value).toLocaleString('ru-RU', { maximumFractionDigits: 2 })
}

const retailPlaceholder = computed(() => {
  const grp = props.group
  if (!grp) return 'Не задана'
  const lo = grp.baseRetailMin
  const hi = grp.baseRetailMax
  if (lo != null && hi != null && lo !== hi) {
    return `Разные: ${fmtMoney(lo)}–${fmtMoney(hi)}`
  }
  return 'Не задана'
})

watch(
  () => [props.isOpen, props.group?.id] as const,
  ([open]) => {
    if (!open || !props.group) return
    const grp = props.group
    dirty.value = false
    retailPriceChanged.value = false
    errorText.value = ''
    form.hideEmpty = Boolean(grp.hideEmpty)
    form.posPublished = Boolean(grp.posPublication?.published)
    form.significanceMarkId = grp.significanceMarkId || ''
    const lo = grp.baseRetailMin
    const hi = grp.baseRetailMax
    const uniformRetail = lo != null && hi != null && lo === hi
      ? String(lo)
      : (grp.linePrice != null ? String(grp.linePrice) : '')
    form.retailPrice = uniformRetail
    initialRetailPrice.value = uniformRetail
    form.discountEnabled = Boolean(grp.discount?.active)
    form.discountPrice = grp.discount?.active ? String(grp.discount.price) : ''
    form.discountUntil = grp.discount?.active ? (grp.discount.untilDate || '') : ''
    form.minStockThreshold = grp.minStockThreshold != null ? String(grp.minStockThreshold) : ''
    form.totalControl = Boolean(grp.totalControl)
    form.waiveDescription = Boolean(grp.waiveDescription)
    form.waiveMinStock = Boolean(grp.waiveMinStock)
    form.waiveWholesale = Boolean(grp.waiveWholesale)
    form.waiveStrengthTier = Boolean(grp.waiveStrengthTier)

    const nextW: Record<string, string> = {}
    for (const tier of props.wholesaleTiers) {
      const val = grp.wholesalePrices?.[tier.code]
      nextW[tier.code] = val != null ? String(val) : ''
    }
    form.wholesalePrices = nextW
  },
  { immediate: true },
)

function onRetailPriceInput() {
  retailPriceChanged.value = String(form.retailPrice ?? '').trim() !== initialRetailPrice.value.trim()
  dirty.value = true
}

function toggleSignificanceMark(markId: string, checked: boolean) {
  form.significanceMarkId = checked ? markId : ''
  dirty.value = true
}

async function submit() {
  if (!props.group) return
  errorText.value = ''

  let nextRetailPrice: number | null = null
  const retailRaw = String(form.retailPrice ?? '').trim()
  if (retailPriceChanged.value && retailRaw !== '') {
    const parsedRetail = Number(retailRaw.replace(',', '.'))
    if (!Number.isFinite(parsedRetail) || parsedRetail <= 0) {
      errorText.value = 'Укажите розничную цену больше нуля'
      return
    }
    nextRetailPrice = parsedRetail
  }

  const wholesalePrices: Record<string, number | null> = {}
  for (const tier of props.wholesaleTiers) {
    const raw = String(form.wholesalePrices[tier.code] ?? '').trim()
    if (!raw) {
      wholesalePrices[tier.code] = null
    } else {
      const parsed = Number(raw.replace(',', '.'))
      if (!Number.isFinite(parsed) || parsed < 0) {
        errorText.value = `Некорректная оптовая цена для ${tier.code}+`
        return
      }
      wholesalePrices[tier.code] = parsed
    }
  }

  const minRaw = String(form.minStockThreshold ?? '').trim()
  const minStockThreshold = minRaw === '' ? null : Number(minRaw)
  if (minStockThreshold !== null && (!Number.isInteger(minStockThreshold) || minStockThreshold < 0)) {
    errorText.value = 'Минимальный остаток должен быть целым числом'
    return
  }

  let discountPayload: { price: number | null; untilDate: string | null } = { price: null, untilDate: null }
  if (form.discountEnabled) {
    const num = Number(String(form.discountPrice).replace(',', '.'))
    if (!Number.isFinite(num) || num <= 0) {
      errorText.value = 'Укажите цену со скидкой больше нуля'
      return
    }
    if (nextRetailPrice !== null && num >= nextRetailPrice) {
      errorText.value = `Цена со скидкой должна быть ниже розничной (${fmtMoney(nextRetailPrice)} BYN)`
      return
    }
    discountPayload = { price: num, untilDate: form.discountUntil.trim() || null }
  }

  const existingPos = props.group.posPublication
  const posPublication = {
    published: form.posPublished,
    fixed_price: existingPos?.fixed_price ?? null,
    markup_amount: existingPos?.markup_amount ?? null,
    markup_percent: existingPos?.markup_percent ?? null,
  }

  saving.value = true
  try {
    if (nextRetailPrice !== null) {
      await $fetch(`/api/admin/catalog-v2/groups/${encodeURIComponent(props.group.id)}/retail-price`, {
        method: 'PATCH',
        headers: props.authHeaders,
        body: { priceRub: nextRetailPrice },
      })
    }

    await adminStore.updateCategoryGroup(props.group.id, {
      hideEmpty: form.hideEmpty,
      posPublication,
      significanceMarkId: form.significanceMarkId || null,
      discount: discountPayload,
      wholesalePrices,
      minStockThreshold,
      totalControl: form.totalControl,
      waiveDescription: form.waiveDescription,
      waiveMinStock: form.waiveMinStock,
      waiveWholesale: form.waiveWholesale,
      waiveStrengthTier: form.waiveStrengthTier,
    } as any)
    dirty.value = false
    retailPriceChanged.value = false
    emit('close')
    emit('saved', nextRetailPrice !== null ? `Настройки и розничная цена (${fmtMoney(nextRetailPrice)} BYN) сохранены` : 'Настройки линейки сохранены')
  } catch (err: any) {
    errorText.value = err?.data?.message || err?.message || 'Не удалось сохранить настройки'
  } finally {
    saving.value = false
  }
}
</script>

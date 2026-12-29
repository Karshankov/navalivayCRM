<template>
  <AdminModal
    :isOpen="isOpen && items.length > 0"
    :title="isSingle ? 'Скидка на товар' : 'Скидка на выбранные товары'"
    size="sm"
    :showActions="false"
    @close="$emit('close')"
    @cancel="$emit('close')"
  >
    <form v-if="items.length" class="space-y-3.5" data-test="catalog-v2-discount-modal" @submit.prevent="applyDiscount">
      <p class="text-sm text-[#677c99]">
        {{
          isSingle
            ? (items[0].variantName ? `${items[0].title} — ${items[0].variantName}` : items[0].title)
            : `Выбрано позиций · ${items.length}`
        }}
      </p>

      <div class="rounded-xl bg-[#f4f7fb] px-3.5 py-3 text-sm text-[#455876]">
        Обычная цена
        <b class="ml-1 text-[#12254b] tabular-nums">
          {{ fmtPrice(minBasePrice) }}<template v-if="maxBasePrice !== minBasePrice">–{{ fmtPrice(maxBasePrice) }}</template> BYN
        </b>
      </div>

      <label class="block text-sm font-medium text-[#12254b]">
        <span>Цена со скидкой, BYN</span>
        <input
          ref="priceInputRef"
          v-model="priceInput"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          placeholder="Например, 12"
          data-test="catalog-v2-discount-price-input"
          class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] px-3.5 py-2.5 text-[15px] outline-none focus:border-[#247aff]"
        />
      </label>

      <p v-if="validationError" role="alert" class="text-xs font-medium text-[#d6294b]">
        {{ validationError }}
      </p>

      <label class="block text-sm font-medium text-[#12254b]">
        <span>Действует по</span>
        <input
          v-model="untilDate"
          type="date"
          :min="today"
          max="9999-12-31"
          data-test="catalog-v2-discount-date-input"
          class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
        />
      </label>

      <div class="space-y-1 text-xs text-[#71819d]">
        <p>Без даты скидка действует, пока её не снимут.</p>
        <p v-if="!isSingle">Указанная цена применится к каждой выбранной позиции.</p>
        <p v-if="anyHasGroupDiscount">При скидке на линейку действует меньшая из двух цен.</p>
      </div>

      <div class="rounded-xl bg-[#fff9e8] px-3.5 py-3 text-xs leading-relaxed text-[#8e5616]">
        Бонусы за покупку со скидкой не начисляются и не списываются.
      </div>

      <p v-if="serverError" role="alert" class="text-xs font-medium text-[#d6294b]">
        {{ serverError }}
      </p>

      <div class="flex flex-wrap items-center gap-2 pt-2">
        <button
          v-if="anyIndividualDiscount"
          type="button"
          class="cv2-btn cv2-btn--flat !px-2.5 !text-xs !text-[#d74255]"
          :disabled="saving"
          data-test="catalog-v2-discount-remove"
          @click="removeDiscount"
        >
          Снять скидку
        </button>
        <button
          type="button"
          class="cv2-btn cv2-btn--flat ml-auto !text-xs"
          :disabled="saving"
          @click="$emit('close')"
        >
          Отмена
        </button>
        <button
          type="submit"
          class="cv2-btn cv2-btn-deal !text-xs"
          :disabled="saving || !canSubmit"
          data-test="catalog-v2-discount-submit"
        >
          {{ saving ? 'Сохраняем…' : allSameDiscount ? 'Сохранить' : 'Поставить скидку' }}
        </button>
      </div>
    </form>
  </AdminModal>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import AdminModal from '@/components/AdminModal.vue'
import { $fetch } from '@/utils/http'
import type { CatalogV2Item } from './types'

const props = defineProps<{
  isOpen: boolean
  items: CatalogV2Item[]
  authHeaders: Record<string, string>
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'done', message: string): void
}>()

const priceInput = ref('')
const untilDate = ref('')
const saving = ref(false)
const serverError = ref('')
const priceInputRef = ref<HTMLInputElement | null>(null)

function todayMinsk(): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

const today = computed(() => todayMinsk())
const isSingle = computed(() => props.items.length === 1)

function activeIndividualPrice(item: CatalogV2Item): number {
  if (!item.discount?.active) return 0
  if (item.discount.untilDate && item.discount.untilDate < today.value) return 0
  return item.discount.price < item.priceRub ? item.discount.price : 0
}

const minBasePrice = computed(() => (
  props.items.length ? Math.min(...props.items.map((i) => i.priceRub)) : 0
))

const maxBasePrice = computed(() => (
  props.items.length ? Math.max(...props.items.map((i) => i.priceRub)) : 0
))

const anyIndividualDiscount = computed(() => (
  props.items.some((item) => activeIndividualPrice(item) > 0)
))

const allSameDiscount = computed(() => {
  if (!anyIndividualDiscount.value || !props.items.length) return false
  const firstPrice = activeIndividualPrice(props.items[0])
  const firstUntil = props.items[0].discount?.untilDate || ''
  return props.items.every(
    (item) => activeIndividualPrice(item) === firstPrice && (item.discount?.untilDate || '') === firstUntil,
  )
})

const anyHasGroupDiscount = computed(() => (
  props.items.some((item) => Boolean(item.groupDiscount?.active && item.groupDiscount.price < item.priceRub))
))

function fmtPrice(value: number): string {
  return Number(value).toLocaleString('ru-RU', { maximumFractionDigits: 2 })
}

const parsedPrice = computed(() => {
  const raw = priceInput.value.trim().replace(',', '.')
  if (!raw) return null
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return NaN
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : NaN
})

const validationError = computed(() => {
  const raw = priceInput.value.trim()
  if (raw) {
    if (parsedPrice.value === null || Number.isNaN(parsedPrice.value)) {
      return 'Введи цену больше нуля с точностью до копейки.'
    }
    if (parsedPrice.value >= minBasePrice.value) {
      return `Цена должна быть ниже ${fmtPrice(minBasePrice.value)} BYN.`
    }
  }
  if (untilDate.value && untilDate.value < today.value) {
    return 'Выбери сегодняшнюю или будущую дату.'
  }
  return ''
})

const canSubmit = computed(() => (
  parsedPrice.value !== null && !Number.isNaN(parsedPrice.value) && !validationError.value
))

watch(
  () => [props.isOpen, props.items.map((i) => i.rowKey).join(',')] as const,
  async ([open]) => {
    if (!open || !props.items.length) return
    serverError.value = ''
    if (allSameDiscount.value) {
      priceInput.value = String(activeIndividualPrice(props.items[0]))
      untilDate.value = props.items[0].discount?.untilDate || ''
    } else {
      priceInput.value = ''
      untilDate.value = ''
    }
    await nextTick()
    priceInputRef.value?.focus()
  },
  { immediate: true },
)

async function applyDiscount() {
  if (!canSubmit.value || parsedPrice.value === null) return
  saving.value = true
  serverError.value = ''
  try {
    await $fetch('/api/admin/catalog-v2/bulk/discount', {
      method: 'POST',
      headers: props.authHeaders,
      body: {
        items: props.items.map((i) => ({ productId: i.productId, variantId: i.variantId })),
        price: parsedPrice.value,
        untilDate: untilDate.value.trim() || null,
      },
    })
    emit('close')
    emit('done', `Скидка установлена · ${props.items.length}`)
  } catch (err: any) {
    serverError.value = err?.data?.message || err?.message || 'Не удалось установить скидку'
  } finally {
    saving.value = false
  }
}

async function removeDiscount() {
  saving.value = true
  serverError.value = ''
  try {
    await $fetch('/api/admin/catalog-v2/bulk/discount', {
      method: 'POST',
      headers: props.authHeaders,
      body: {
        items: props.items.map((i) => ({ productId: i.productId, variantId: i.variantId })),
        price: null,
        untilDate: null,
      },
    })
    emit('close')
    emit('done', 'Скидка снята')
  } catch (err: any) {
    serverError.value = err?.data?.message || err?.message || 'Не удалось снять скидку'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AdminModal
    :isOpen="isOpen && group !== null"
    title="Розничная цена"
    size="sm"
    :showActions="false"
    @close="$emit('close')"
    @cancel="$emit('close')"
  >
    <form v-if="group" class="space-y-4" data-test="catalog-v2-retail-price-modal" @submit.prevent="submit">
      <p class="text-sm text-[#677c99]">{{ group.name }}</p>

      <label class="block text-sm font-medium text-[#12254b]">
        <span>Новая цена, BYN</span>
        <input
          ref="inputRef"
          v-model="priceInput"
          type="number"
          min="0.01"
          step="0.01"
          required
          data-test="catalog-v2-retail-price-input"
          class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
        />
      </label>

      <p class="text-xs leading-relaxed text-[#677c99]">
        Цена изменится у всех позиций ({{ group.totalPositionCount }}), включая отсутствующие. Скидки сохранятся.
      </p>

      <p v-if="errorText" role="alert" class="text-xs font-medium text-[#d74255]">
        {{ errorText }}
      </p>

      <div class="flex items-center justify-end gap-2 border-t border-[#e6ecf5] pt-4">
        <button
          type="button"
          class="cv2-btn cv2-btn--flat"
          :disabled="saving"
          @click="$emit('close')"
        >
          Отмена
        </button>
        <button
          type="submit"
          class="cv2-btn cv2-btn--primary"
          :disabled="saving"
          data-test="catalog-v2-retail-price-save"
        >
          {{ saving ? 'Сохраняем…' : 'Сохранить' }}
        </button>
      </div>
    </form>
  </AdminModal>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import AdminModal from '@/components/AdminModal.vue'
import { $fetch } from '@/utils/http'
import type { CatalogV2Group } from './types'

const props = defineProps<{
  isOpen: boolean
  group: CatalogV2Group | null
  authHeaders: Record<string, string>
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved', message: string): void
}>()

const priceInput = ref('')
const errorText = ref('')
const saving = ref(false)
const inputRef = ref<HTMLInputElement | null>(null)

watch(
  () => [props.isOpen, props.group?.id] as const,
  async ([open]) => {
    if (!open || !props.group) return
    errorText.value = ''
    const lo = props.group.baseRetailMin
    const hi = props.group.baseRetailMax
    priceInput.value = lo != null && hi != null && lo === hi ? String(lo) : ''
    await nextTick()
    inputRef.value?.focus()
    inputRef.value?.select()
  },
  { immediate: true },
)

async function submit() {
  if (!props.group) return
  const num = Number(String(priceInput.value).replace(',', '.'))
  if (!Number.isFinite(num) || num <= 0) {
    errorText.value = 'Укажите цену больше нуля'
    return
  }

  saving.value = true
  errorText.value = ''
  try {
    await $fetch(`/api/admin/catalog-v2/groups/${encodeURIComponent(props.group.id)}/retail-price`, {
      method: 'PATCH',
      headers: props.authHeaders,
      body: { priceRub: num },
    })
    emit('close')
    emit('saved', `Розничная цена обновлена: ${num} BYN`)
  } catch (err: any) {
    errorText.value = err?.data?.message || err?.message || 'Не удалось обновить цену'
  } finally {
    saving.value = false
  }
}
</script>

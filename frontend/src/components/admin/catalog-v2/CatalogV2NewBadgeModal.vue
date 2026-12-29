<template>
  <AdminModal
    :isOpen="isOpen && group !== null"
    :title="isActive ? 'Срок новинки' : 'Пометить как новинку'"
    size="sm"
    :showActions="false"
    @close="$emit('close')"
    @cancel="$emit('close')"
  >
    <form v-if="group" class="space-y-4" data-test="catalog-v2-new-badge-modal" @submit.prevent="submit">
      <p class="text-sm text-[#677c99]">{{ group.name }}</p>

      <label class="block text-sm font-medium text-[#12254b]">
        <span>Показывать до включительно</span>
        <input
          ref="inputRef"
          v-model="untilDate"
          type="date"
          :min="minDate"
          max="9999-12-31"
          required
          data-test="catalog-v2-new-until-input"
          class="mt-1.5 w-full cursor-pointer rounded-xl border border-[#e0e6f0] px-3.5 py-2.5 text-base outline-none focus:border-[#247aff]"
        />
      </label>

      <p v-if="errorText" role="alert" class="text-xs font-medium text-[#ce2441]">
        {{ errorText }}
      </p>

      <p class="text-xs text-[#71819d]">
        Пометка исчезнет в полночь после выбранной даты по Минску.
      </p>

      <div class="flex flex-wrap items-center gap-2 border-t border-[#e6ecf5] pt-4">
        <button
          v-if="isActive"
          type="button"
          class="cv2-btn cv2-btn--flat !text-[#d74255]"
          :disabled="saving"
          data-test="catalog-v2-new-badge-clear"
          @click="clearBadge"
        >
          Снять пометку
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
          data-test="catalog-v2-new-badge-save"
        >
          {{ saving ? 'Сохраняем…' : 'Сохранить' }}
        </button>
      </div>
    </form>
  </AdminModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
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

const untilDate = ref('')
const errorText = ref('')
const saving = ref(false)
const inputRef = ref<HTMLInputElement | null>(null)

function todayMinsk(): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

const minDate = computed(() => todayMinsk())

const isActive = computed(() => Boolean(props.group?.isNew))

function prettyDate(raw: string): string {
  return new Date(`${raw}T12:00:00`)
    .toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
    .replace(/\s*г\.$/, '')
}

watch(
  () => [props.isOpen, props.group?.id] as const,
  ([open]) => {
    if (!open || !props.group) return
    errorText.value = ''
    untilDate.value = props.group.isNew && props.group.newUntilDate ? props.group.newUntilDate : ''
  },
  { immediate: true },
)

async function submit() {
  if (!props.group) return
  const val = untilDate.value.trim()
  if (!val) {
    errorText.value = 'Выбери дату окончания.'
    inputRef.value?.focus()
    return
  }
  if (val < minDate.value) {
    errorText.value = 'Выбери сегодняшнюю или будущую дату.'
    inputRef.value?.focus()
    return
  }

  saving.value = true
  errorText.value = ''
  try {
    await $fetch(`/api/admin/catalog-v2/groups/${encodeURIComponent(props.group.id)}/new-badge`, {
      method: 'PATCH',
      headers: props.authHeaders,
      body: { untilDate: val },
    })
    emit('close')
    emit('saved', `Новинка до ${prettyDate(val)}`)
  } catch (err: any) {
    errorText.value = err?.data?.message || err?.message || 'Не удалось сохранить дату новинки'
  } finally {
    saving.value = false
  }
}

async function clearBadge() {
  if (!props.group) return
  saving.value = true
  errorText.value = ''
  try {
    await $fetch(`/api/admin/catalog-v2/groups/${encodeURIComponent(props.group.id)}/new-badge`, {
      method: 'PATCH',
      headers: props.authHeaders,
      body: { untilDate: null },
    })
    emit('close')
    emit('saved', 'Пометка снята')
  } catch (err: any) {
    errorText.value = err?.data?.message || err?.message || 'Не удалось снять пометку'
  } finally {
    saving.value = false
  }
}
</script>

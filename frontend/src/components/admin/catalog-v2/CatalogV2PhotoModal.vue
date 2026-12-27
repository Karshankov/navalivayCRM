<template>
  <AdminModal
    :isOpen="isOpen"
    title="Фото линейки"
    :description="group?.name || ''"
    size="xl"
    :showActions="false"
    @close="$emit('close')"
    @cancel="$emit('close')"
  >
    <div v-if="group" class="space-y-4">
      <div
        class="cv2-upload"
        :class="{ 'is-dragover': dragOver }"
        @dragover.prevent="dragOver = true"
        @dragleave="dragOver = false"
        @drop.prevent="onDropFile"
      >
        <button
          type="button"
          class="cv2-btn cv2-btn--primary !py-2 !px-3.5 !text-xs"
          :disabled="saving"
          @click="fileInput?.click()"
        >
          <CameraIcon class="h-4 w-4" />
          <span>Загрузить фото</span>
        </button>
        <input
          ref="fileInput"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          class="hidden"
          @change="onFileSelected"
        />
        <span class="text-xs text-[#617496]">или перетащите PNG, JPG, WebP сюда</span>
        <button
          v-if="previewSrc"
          type="button"
          class="cv2-btn cv2-btn--flat cv2-btn--danger ml-auto !py-1.5 !px-2.5 !text-xs"
          :disabled="saving"
          @click="clearPhoto"
        >
          Очистить
        </button>
      </div>

      <label class="block text-xs font-medium text-[#516789]">
        <span>Или ссылка на изображение</span>
        <input
          v-model="urlInput"
          type="url"
          class="mt-1 w-full rounded-xl border border-[#e0e6f0] px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
          placeholder="https://..."
          @input="onUrlInput"
        />
      </label>

      <p v-if="errorText" class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
        {{ errorText }}
      </p>

      <div v-if="loadingOriginal && !previewSrc" class="py-10 text-center text-sm text-[#71819d]">
        Загружаем обложку…
      </div>

      <CoverPreview
        v-else-if="previewSrc"
        v-model:zoom="frame.zoom"
        v-model:shift-x="frame.shiftX"
        v-model:shift-y="frame.shiftY"
        v-model:manual="frame.manual"
        :src="previewSrc"
        :liquid="isLiquid"
        :group-id="group.id"
        :category-slug="category?.slug"
        :children="childRefs"
        :title="group.name"
        :meta="group.metaValue || ''"
        :previous="previousNeighbour"
        :next="nextNeighbour"
      />

      <div
        v-else
        class="rounded-2xl border border-dashed border-[#dce6f4] bg-[#f8fafd] px-6 py-10 text-center text-sm text-[#71819d]"
      >
        У линейки пока нет фото. Загрузите файл выше или вставьте ссылку.
      </div>

      <footer class="flex items-center justify-end gap-2.5 border-t border-[#e6ecf5] pt-4">
        <button type="button" class="cv2-btn cv2-btn--flat" :disabled="saving" @click="$emit('close')">
          Отмена
        </button>
        <button
          type="button"
          class="cv2-btn cv2-btn--primary"
          :disabled="saving"
          data-test="catalog-v2-photo-save"
          @click="savePhoto"
        >
          {{ saving ? 'Сохраняем…' : 'Сохранить фото' }}
        </button>
      </footer>
    </div>
  </AdminModal>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { CameraIcon } from '@heroicons/vue/24/outline'
import AdminModal from '@/components/AdminModal.vue'
import CoverPreview, { type CoverNeighbour } from '@/components/admin/CoverPreview.vue'
import { useAdminStore } from '@/stores/admin'
import type { CatalogV2Category, CatalogV2Group } from './types'

const props = defineProps<{
  isOpen: boolean
  group: CatalogV2Group | null
  category: CatalogV2Category | null
  siblings: CatalogV2Group[]
  allGroups: CatalogV2Group[]
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved', groupId: string): void
}>()

const adminStore = useAdminStore()
const fileInput = ref<HTMLInputElement | null>(null)
const dragOver = ref(false)
const loadingOriginal = ref(false)
const saving = ref(false)
const errorText = ref('')

const coverDirty = ref(false)
const originalSrc = ref<string | null>(null)
const uploadedSrc = ref<string | null>(null)
const urlInput = ref('')

const frame = reactive({
  zoom: 100,
  shiftX: 0,
  shiftY: 0,
  manual: false,
})

const isLiquid = computed(() => (
  props.category?.displayMode === 'liquid' ||
  props.category?.storefrontFiltersProfile === 'liquids'
))

const childRefs = computed(() => {
  if (!props.group) return []
  return props.allGroups
    .filter((g) => g.parentId === props.group?.id)
    .map((g) => ({ id: g.id, name: g.name }))
})

function toNeighbour(grp: CatalogV2Group | undefined): CoverNeighbour | null {
  if (!grp) return null
  return {
    id: grp.id,
    name: grp.name,
    metaLabel: grp.metaLabel,
    metaValue: grp.metaValue,
    children: props.allGroups.filter((c) => c.parentId === grp.id).map((c) => ({ id: c.id, name: c.name })),
    coverImage: grp.coverUrl,
    coverZoom: grp.coverZoom,
    coverShift: grp.coverShift,
    coverOffsetY: grp.coverOffsetY,
    coverManual: grp.coverManual,
  }
}

const siblingIndex = computed(() => (
  props.group ? props.siblings.findIndex((s) => s.id === props.group?.id) : -1
))

const previousNeighbour = computed(() => (
  siblingIndex.value > 0 ? toNeighbour(props.siblings[siblingIndex.value - 1]) : null
))

const nextNeighbour = computed(() => (
  siblingIndex.value >= 0 && siblingIndex.value < props.siblings.length - 1
    ? toNeighbour(props.siblings[siblingIndex.value + 1])
    : null
))

const previewSrc = computed(() => {
  if (coverDirty.value) {
    return uploadedSrc.value || urlInput.value.trim() || null
  }
  return originalSrc.value || props.group?.coverUrl || null
})

watch(
  () => [props.isOpen, props.group?.id] as const,
  async ([open, groupId]) => {
    if (!open || !props.group || !groupId) return
    errorText.value = ''
    dragOver.value = false
    coverDirty.value = false
    uploadedSrc.value = null
    urlInput.value = ''
    originalSrc.value = props.group.coverUrl || null

    frame.zoom = props.group.coverZoom ?? 100
    frame.shiftX = props.group.coverShift ?? 0
    frame.shiftY = props.group.coverOffsetY ?? 0
    frame.manual = Boolean(props.group.coverManual)

    if (props.group.hasCoverImage) {
      loadingOriginal.value = true
      try {
        const fetched = await adminStore.fetchCategoryGroupImage(groupId)
        if (fetched && props.group?.id === groupId && !coverDirty.value) {
          originalSrc.value = fetched
          if (/^https?:\/\//i.test(fetched)) {
            urlInput.value = fetched
          }
        }
      } finally {
        loadingOriginal.value = false
      }
    }
  },
)

function loadFile(file: File | undefined) {
  if (!file) return
  errorText.value = ''
  if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) {
    errorText.value = 'Не удалось открыть фото. Выберите PNG, JPG или WebP.'
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    if (typeof reader.result === 'string') {
      uploadedSrc.value = reader.result
      urlInput.value = ''
      coverDirty.value = true
      frame.zoom = 100
      frame.shiftX = 0
      frame.shiftY = 0
      frame.manual = false
    }
  }
  reader.onerror = () => {
    errorText.value = 'Не удалось прочитать файл изображения.'
  }
  reader.readAsDataURL(file)
}

function onFileSelected(event: Event) {
  const input = event.target as HTMLInputElement
  loadFile(input.files?.[0])
  input.value = ''
}

function onDropFile(event: DragEvent) {
  dragOver.value = false
  loadFile(event.dataTransfer?.files?.[0])
}

function onUrlInput() {
  uploadedSrc.value = null
  coverDirty.value = true
}

function clearPhoto() {
  uploadedSrc.value = null
  urlInput.value = ''
  originalSrc.value = null
  coverDirty.value = true
  frame.zoom = 100
  frame.shiftX = 0
  frame.shiftY = 0
  frame.manual = false
}

async function savePhoto() {
  if (!props.group) return
  saving.value = true
  errorText.value = ''
  try {
    const payload: Record<string, unknown> = {
      coverZoom: frame.zoom,
      coverShift: frame.shiftX,
      coverOffsetY: frame.shiftY,
      coverManual: frame.manual,
    }
    if (coverDirty.value) {
      payload.coverImage = uploadedSrc.value || urlInput.value.trim() || null
    }
    await adminStore.updateCategoryGroup(props.group.id, payload as any)
    emit('saved', props.group.id)
    emit('close')
  } catch (err: any) {
    errorText.value = err?.message || 'Не удалось сохранить фото'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AdminModal
    :isOpen="isOpen"
    title="Порядок на витрине"
    :description="subtitle"
    size="md"
    :showActions="false"
    @close="$emit('close')"
    @cancel="$emit('close')"
  >
    <div class="space-y-2">
      <div
        v-for="(item, index) in localItems"
        :key="item.id"
        class="flex items-center gap-3 rounded-xl border border-[#e5ebf5] bg-white px-4 py-2.5"
      >
        <span class="w-6 text-xs font-semibold text-[#8898b5] tabular-nums">{{ index + 1 }}</span>
        <span class="min-w-0 flex-1 truncate text-sm font-semibold text-[#12254b]">{{ item.name }}</span>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="cv2-btn !px-2.5 !py-1.5"
            :disabled="saving || index === 0"
            title="Выше"
            @click="move(index, -1)"
          >
            ↑
          </button>
          <button
            type="button"
            class="cv2-btn !px-2.5 !py-1.5"
            :disabled="saving || index === localItems.length - 1"
            title="Ниже"
            @click="move(index, 1)"
          >
            ↓
          </button>
        </div>
      </div>

      <p v-if="!localItems.length" class="py-6 text-center text-sm text-[#71819d]">
        В этом разделе пока нет элементов для сортировки.
      </p>

      <div class="flex justify-end gap-2 border-t border-[#e6ecf5] pt-4">
        <button type="button" class="cv2-btn" :disabled="saving" @click="$emit('close')">
          Отмена
        </button>
        <button
          type="button"
          class="cv2-btn cv2-btn--primary"
          :disabled="saving || !localItems.length"
          @click="save"
        >
          {{ saving ? 'Сохраняем…' : 'Сохранить' }}
        </button>
      </div>
    </div>
  </AdminModal>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import AdminModal from '@/components/AdminModal.vue'

export interface OrderableNode {
  id: string
  name: string
  order: number
}

const props = defineProps<{
  isOpen: boolean
  subtitle: string
  items: OrderableNode[]
  saving?: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'save', reordered: Array<{ id: string; order: number }>): void
}>()

const localItems = ref<OrderableNode[]>([])

watch(
  () => [props.isOpen, props.items] as const,
  ([open, items]) => {
    if (open) {
      localItems.value = [...items].sort((a, b) => a.order - b.order)
    }
  },
  { immediate: true },
)

function move(index: number, delta: -1 | 1) {
  const nextIndex = index + delta
  if (nextIndex < 0 || nextIndex >= localItems.value.length) return
  const copy = [...localItems.value]
  const [moved] = copy.splice(index, 1)
  copy.splice(nextIndex, 0, moved)
  localItems.value = copy
}

function save() {
  emit(
    'save',
    localItems.value.map((item, idx) => ({ id: item.id, order: idx })),
  )
}
</script>

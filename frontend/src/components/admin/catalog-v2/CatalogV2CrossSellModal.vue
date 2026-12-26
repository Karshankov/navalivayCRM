<template>
  <AdminModal
    :isOpen="isOpen"
    :title="category ? `Вдруг пригодится: ${category.name}` : 'Вдруг пригодится'"
    description="Дополнительные товары, которые предлагаются клиенту в корзине для этой категории."
    size="lg"
    :showActions="false"
    @close="$emit('close')"
    @cancel="$emit('close')"
  >
    <div v-if="category" class="space-y-4">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          v-model="search"
          type="search"
          class="w-full rounded-xl border border-[#e0e6f0] px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
          placeholder="Найти товар для добавления…"
        />
        <button
          type="button"
          class="cv2-btn cv2-btn--primary shrink-0"
          :disabled="saving || loading"
          @click="save"
        >
          {{ saving ? 'Сохраняем…' : `Сохранить (${selectedIds.length})` }}
        </button>
      </div>

      <div v-if="loading" class="py-8 text-center text-sm text-[#71819d]">
        Загружаем список…
      </div>

      <template v-else>
        <div v-if="selectedProducts.length" class="space-y-2">
          <p class="text-xs font-bold uppercase tracking-wider text-[#71819d]">
            Выбрано ({{ selectedProducts.length }})
          </p>
          <div class="max-h-52 space-y-1.5 overflow-y-auto pr-1">
            <div
              v-for="p in selectedProducts"
              :key="p.id"
              class="flex items-center justify-between gap-3 rounded-xl border border-[#cfe0ff] bg-[#f4f8ff] px-3.5 py-2 text-sm"
            >
              <div class="min-w-0">
                <b class="block truncate text-[#12254b]">{{ p.title }}</b>
                <span class="text-xs text-[#71819d]">{{ p.categoryName }} · {{ p.priceRub }} BYN</span>
              </div>
              <button
                type="button"
                class="cv2-btn cv2-btn--danger !py-1 !px-2.5 !text-xs"
                @click="toggle(p.id)"
              >
                Убрать
              </button>
            </div>
          </div>
        </div>

        <div class="space-y-2">
          <p class="text-xs font-bold uppercase tracking-wider text-[#71819d]">
            Доступные товары
          </p>
          <div class="max-h-64 space-y-1.5 overflow-y-auto pr-1">
            <div
              v-for="p in availableProducts"
              :key="p.id"
              class="flex items-center justify-between gap-3 rounded-xl border border-[#e5ebf5] bg-white px-3.5 py-2 text-sm"
            >
              <div class="min-w-0">
                <b class="block truncate text-[#12254b]">{{ p.title }}</b>
                <span class="text-xs text-[#71819d]">{{ p.categoryName }} · {{ p.priceRub }} BYN</span>
              </div>
              <button
                type="button"
                class="cv2-btn !py-1 !px-2.5 !text-xs"
                @click="toggle(p.id)"
              >
                Добавить
              </button>
            </div>
            <p v-if="!availableProducts.length" class="py-4 text-center text-xs text-[#71819d]">
              {{ search ? 'По запросу ничего не найдено' : 'Нет доступных товаров' }}
            </p>
          </div>
        </div>
      </template>
    </div>
  </AdminModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AdminModal from '@/components/AdminModal.vue'
import { useAdminStore, type Product } from '@/stores/admin'
import type { CatalogV2Category } from './types'

const props = defineProps<{
  isOpen: boolean
  category: CatalogV2Category | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved'): void
}>()

const adminStore = useAdminStore()
const search = ref('')
const loading = ref(false)
const saving = ref(false)
const selectedIds = ref<string[]>([])
const catalogProducts = ref<Product[]>([])

watch(
  () => [props.isOpen, props.category?.id] as const,
  async ([open, categoryId]) => {
    if (!open || !categoryId) return
    search.value = ''
    loading.value = true
    try {
      const [crossSells, products] = await Promise.all([
        adminStore.fetchCategoryCrossSells(categoryId),
        adminStore.fetchProductOptions(300),
      ])
      selectedIds.value = (crossSells || []).map((p) => p.id)
      catalogProducts.value = products || []
    } finally {
      loading.value = false
    }
  },
)

const selectedProducts = computed(() => {
  const set = new Set(selectedIds.value)
  return catalogProducts.value.filter((p) => set.has(p.id))
})

const availableProducts = computed(() => {
  const set = new Set(selectedIds.value)
  const q = search.value.trim().toLowerCase()
  return catalogProducts.value
    .filter((p) => !set.has(p.id))
    .filter((p) => !q || `${p.title} ${p.categoryName || ''}`.toLowerCase().includes(q))
    .slice(0, 60)
})

function toggle(productId: string) {
  if (selectedIds.value.includes(productId)) {
    selectedIds.value = selectedIds.value.filter((id) => id !== productId)
  } else {
    selectedIds.value = [...selectedIds.value, productId]
  }
}

async function save() {
  if (!props.category) return
  saving.value = true
  try {
    await adminStore.updateCategoryCrossSells(props.category.id, selectedIds.value)
    emit('saved')
    emit('close')
  } finally {
    saving.value = false
  }
}
</script>

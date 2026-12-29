<template>
  <AdminModal
    :isOpen="isOpen"
    :title="fullMode ? 'Полная карточка товара' : 'Редактировать товар'"
    :description="pathLabel"
    :size="fullMode ? '2xl' : 'lg'"
    :showActions="false"
    @close="$emit('close')"
    @cancel="$emit('close')"
  >
    <div v-if="loadingFull" class="py-10 text-center text-sm text-[#71819d]">
      Загружаем данные товара…
    </div>

    <AdminProductForm
      v-else-if="fullMode && loadedProduct"
      :product="loadedProduct"
      :categories="adminStore.categories"
      @submit="handleFullSubmit"
      @cancel="fullMode = false"
    />

    <form v-else-if="item" class="space-y-4" @submit.prevent="saveQuick">
      <div
        v-if="item.variantName"
        class="rounded-xl border border-[#cfe0ff] bg-[#f4f8ff] px-3.5 py-2.5 text-xs font-semibold text-[#1262ed]"
      >
        Вариант: {{ item.variantName }} (цена применится именно к этому варианту)
      </div>

      <label class="block text-sm font-medium text-[#12254b]">
        <span>Название *</span>
        <input
          v-model="form.title"
          type="text"
          required
          class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
        />
      </label>

      <label class="block text-sm font-medium text-[#12254b]">
        <span>Линейка</span>
        <select
          v-model="form.placementKey"
          class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
        >
          <optgroup v-for="cat in categories" :key="cat.id" :label="cat.name">
            <option :value="`cat:${cat.id}`">{{ cat.name }} · без линейки</option>
            <option
              v-for="g in groupsForCategory(cat.id)"
              :key="g.id"
              :value="`grp:${g.id}`"
            >
              {{ g.name }}
            </option>
          </optgroup>
        </select>
      </label>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label class="block text-sm font-medium text-[#12254b]">
          <span>Себестоимость, BYN</span>
          <input
            :value="form.costPrice"
            type="number"
            readonly
            tabindex="-1"
            title="Себестоимость рассчитывается автоматически по закупкам"
            data-test="catalog-v2-product-cost-input"
            class="mt-1.5 w-full cursor-not-allowed rounded-xl border border-[#e0e6f0] bg-[#f5f8fc] px-3.5 py-2.5 text-sm text-[#71819d] outline-none"
          />
        </label>
        <label class="block text-sm font-medium text-[#12254b]">
          <span>Цена, BYN</span>
          <input
            v-model.number="form.priceRub"
            type="number"
            min="0"
            step="0.01"
            required
            class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
          />
        </label>
      </div>

      <div class="rounded-xl bg-[#f5f8fc] px-4 py-3 text-sm text-[#516789]">
        Розница · <b class="text-[#12254b]">{{ item.retailStock }}</b>
        <span class="mx-3 text-[#cbd5e1]">|</span>
        Склад · <b class="text-[#12254b]">{{ item.warehouseStock }}</b>
      </div>

      <p v-if="errorText" class="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
        {{ errorText }}
      </p>

      <footer class="flex flex-wrap items-center gap-2 border-t border-[#e6ecf5] pt-4">
        <button
          type="button"
          class="cv2-btn !text-xs"
          :disabled="saving"
          @click="openFullCard"
        >
          Полная карточка
        </button>
        <button
          type="button"
          class="cv2-btn cv2-btn--flat ml-auto"
          :disabled="saving"
          @click="$emit('close')"
        >
          Отмена
        </button>
        <button type="submit" class="cv2-btn cv2-btn--primary" :disabled="saving">
          {{ saving ? 'Сохраняем…' : 'Сохранить' }}
        </button>
      </footer>
    </form>
  </AdminModal>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import AdminModal from '@/components/AdminModal.vue'
import AdminProductForm from '@/components/admin/AdminProductForm.vue'
import { useAdminStore, type Product } from '@/stores/admin'
import type { CatalogV2Category, CatalogV2Group, CatalogV2Item } from './types'

const props = defineProps<{
  isOpen: boolean
  item: CatalogV2Item | null
  categories: CatalogV2Category[]
  groups: CatalogV2Group[]
  pathLabel: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved'): void
}>()

const adminStore = useAdminStore()
const fullMode = ref(false)
const loadingFull = ref(false)
const saving = ref(false)
const errorText = ref('')
const loadedProduct = ref<Product | null>(null)

const form = reactive({
  title: '',
  placementKey: '',
  costPrice: 0,
  priceRub: 0,
})

watch(
  () => [props.isOpen, props.item?.rowKey] as const,
  ([open]) => {
    if (!open || !props.item) return
    fullMode.value = false
    loadedProduct.value = null
    errorText.value = ''
    form.title = props.item.title
    form.placementKey = props.item.groupId
      ? `grp:${props.item.groupId}`
      : `cat:${props.item.categoryId}`
    form.costPrice = props.item.costPrice
    form.priceRub = props.item.priceRub
  },
)

function groupsForCategory(categoryId: string) {
  return props.groups.filter((g) => g.categoryId === categoryId)
}

async function ensureFullProduct() {
  if (!props.item) return null
  if (loadedProduct.value && loadedProduct.value.id === props.item.productId) {
    return loadedProduct.value
  }
  loadingFull.value = true
  try {
    if (!adminStore.categories.length) {
      await adminStore.fetchCategories()
    }
    if (!adminStore.categoryGroups.length) {
      await adminStore.fetchCategoryGroups()
    }
    const product = await adminStore.fetchProduct(props.item.productId)
    loadedProduct.value = product
    return product
  } finally {
    loadingFull.value = false
  }
}

async function openFullCard() {
  try {
    await ensureFullProduct()
    fullMode.value = true
  } catch (err: any) {
    errorText.value = err?.message || 'Не удалось загрузить карточку товара'
  }
}

async function handleFullSubmit(payload: Omit<Product, 'id' | 'createdAt' | 'categoryName'>) {
  if (!props.item) return
  saving.value = true
  errorText.value = ''
  try {
    await adminStore.updateProduct(props.item.productId, payload)
    emit('saved')
    emit('close')
  } catch (err: any) {
    errorText.value = err?.message || 'Не удалось сохранить товар'
  } finally {
    saving.value = false
  }
}

async function saveQuick() {
  if (!props.item) return
  const title = form.title.trim()
  if (!title) {
    errorText.value = 'Укажите название товара'
    return
  }

  saving.value = true
  errorText.value = ''
  try {
    let nextCategoryId = props.item.categoryId
    let nextGroupId: string | null = null
    if (form.placementKey.startsWith('grp:')) {
      const grpId = form.placementKey.slice(4)
      const grp = props.groups.find((g) => g.id === grpId)
      nextGroupId = grpId
      if (grp) nextCategoryId = grp.categoryId
    } else if (form.placementKey.startsWith('cat:')) {
      nextCategoryId = form.placementKey.slice(4)
      nextGroupId = null
    }

    const updates: Partial<Product> = {
      title,
      categoryId: nextCategoryId,
      groupId: nextGroupId,
    }

    if (props.item.variantId) {
      // Критично: загружаем актуальные варианты и сохраняем их ID, чтобы не затереть складские остатки
      const fullProduct = await ensureFullProduct()
      const existingVariants = fullProduct?.variants || []
      updates.hasVariants = true
      updates.variants = existingVariants.map((variant) => (
        variant.id === props.item?.variantId
          ? { ...variant, priceRub: Number(form.priceRub || 0) }
          : variant
      ))
    } else {
      updates.priceRub = Number(form.priceRub || 0)
    }

    await adminStore.updateProduct(props.item.productId, updates)
    emit('saved')
    emit('close')
  } catch (err: any) {
    errorText.value = err?.message || 'Не удалось сохранить изменения'
  } finally {
    saving.value = false
  }
}
</script>

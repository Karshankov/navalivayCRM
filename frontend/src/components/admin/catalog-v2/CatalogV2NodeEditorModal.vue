<template>
  <AdminModal
    :isOpen="isOpen"
    :title="modalTitle"
    :description="pathLabel"
    size="xl"
    :showActions="false"
    @close="$emit('close')"
    @cancel="$emit('close')"
  >
    <div class="space-y-4">
      <div class="cv2-tabs !mt-0 !mb-4 flex-wrap">
        <button
          v-for="tab in visibleTabs"
          :key="tab.id"
          type="button"
          class="cv2-tab !py-2.5"
          :class="{ 'is-active': activeTab === tab.id }"
          @click="selectTab(tab.id)"
        >
          {{ tab.label }}
        </button>
      </div>

      <form class="space-y-4" @submit.prevent="submit">
        <!-- Вкладка: Основное -->
        <div v-show="activeTab === 'main'" class="space-y-4">
          <label class="block text-sm font-medium text-[#12254b]">
            <span>Название *</span>
            <input
              v-model="form.name"
              type="text"
              required
              class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
              :placeholder="nodeType === 'category' ? 'Например: Жидкости' : 'Например: PODONKI PODGON'"
            />
          </label>

          <template v-if="nodeType === 'category'">
            <label class="block text-sm font-medium text-[#12254b]">
              <span>Адрес категории (slug)</span>
              <input
                v-model="form.slug"
                type="text"
                class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] px-3.5 py-2.5 text-sm font-mono outline-none focus:border-[#247aff]"
                placeholder="Оставьте пустым для автогенерации"
              />
            </label>

            <label class="block text-sm font-medium text-[#12254b]">
              <span>Фильтры на витрине</span>
              <select
                v-model="form.storefrontFiltersProfile"
                class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
              >
                <option value="none">Без фильтров</option>
                <option value="liquids">Жидкости (топ + крепость)</option>
                <option value="snus_plates">Снюс и пластины (топ)</option>
              </select>
            </label>

            <label class="flex cursor-pointer items-center gap-2.5 text-sm text-[#12254b]">
              <input
                v-model="form.hideEmpty"
                type="checkbox"
                class="h-4 w-4 rounded accent-[#156efa]"
              />
              <span>Скрывать пустую категорию на витрине</span>
            </label>

            <PosPublicationField
              :model-value="form.posPublication"
              scope="category"
              @update:model-value="form.posPublication = $event"
            />
          </template>

          <template v-else>
            <label class="block text-sm font-medium text-[#12254b]">
              <span>{{ nodeType === 'parent' ? 'Категория' : 'Размещение' }}</span>
              <select
                v-model="form.placementKey"
                :disabled="Boolean(editingGroup)"
                class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff] disabled:bg-[#f5f8fc] disabled:text-[#71819d]"
              >
                <option
                  v-for="opt in placementOptions"
                  :key="opt.key"
                  :value="opt.key"
                >
                  {{ opt.label }}
                </option>
              </select>
              <span v-if="editingGroup" class="mt-1 block text-xs text-[#71819d]">
                Перенос между разделами выполняется в меню родителя или в полной миграции.
              </span>
            </label>

            <label class="block text-sm font-medium text-[#12254b]">
              <span>Дополнительный параметр</span>
              <input
                v-model="form.metaValue"
                type="text"
                class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
                placeholder="Крепость 50 мг или Затяжек 2000"
              />
            </label>

            <label class="block text-sm font-medium text-[#12254b]">
              <span>Крепость для фильтра</span>
              <select
                v-model="form.strengthTier"
                class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
              >
                <option value="">Не задано</option>
                <option value="light">Лёгкая</option>
                <option value="strong">Крепкая</option>
                <option value="very_strong">Очень крепкая</option>
              </select>
            </label>

            <details class="rounded-xl border border-[#e5ebf5] bg-[#f8fafd] px-4 py-3 text-sm">
              <summary class="cursor-pointer font-semibold text-[#12254b]">
                Какие поля можно не заполнять
              </summary>
              <div class="mt-3 space-y-2">
                <label class="flex cursor-pointer items-center gap-2 text-xs text-[#4b5e7c]">
                  <input v-model="form.waiveDescription" type="checkbox" class="h-4 w-4 accent-[#156efa]" />
                  <span>Описание / параметр не требуется</span>
                </label>
                <label class="flex cursor-pointer items-center gap-2 text-xs text-[#4b5e7c]">
                  <input v-model="form.waiveMinStock" type="checkbox" class="h-4 w-4 accent-[#156efa]" />
                  <span>Минимальный остаток не требуется</span>
                </label>
                <label class="flex cursor-pointer items-center gap-2 text-xs text-[#4b5e7c]">
                  <input v-model="form.waiveWholesale" type="checkbox" class="h-4 w-4 accent-[#156efa]" />
                  <span>Оптовые цены не требуются</span>
                </label>
                <label class="flex cursor-pointer items-center gap-2 text-xs text-[#4b5e7c]">
                  <input v-model="form.waiveStrengthTier" type="checkbox" class="h-4 w-4 accent-[#156efa]" />
                  <span>Крепость для фильтра не требуется</span>
                </label>
              </div>
            </details>
          </template>
        </div>

        <!-- Вкладка: Витрина (только линейка) -->
        <div v-show="activeTab === 'storefront' && nodeType !== 'category'" class="space-y-4">
          <label class="flex cursor-pointer items-center gap-2.5 text-sm text-[#12254b]">
            <input v-model="form.hideEmpty" type="checkbox" class="h-4 w-4 rounded accent-[#156efa]" />
            <span>Скрывать пустую линейку на витрине</span>
          </label>

          <PosPublicationField
            :model-value="form.posPublication"
            scope="group"
            @update:model-value="form.posPublication = $event"
          />

          <label class="block text-sm font-medium text-[#12254b]">
            <span>Пометка значимости</span>
            <select
              v-model="form.significanceMarkId"
              class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
            >
              <option value="">Без пометки</option>
              <option
                v-for="mark in significanceMarks"
                :key="mark.id"
                :value="mark.id"
              >
                {{ mark.title }}{{ mark.adminNote ? ` (${mark.adminNote})` : '' }}
              </option>
            </select>
          </label>

          <div class="rounded-xl border border-[#e5ebf5] bg-[#f8fafd] p-4 space-y-3">
            <label class="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-[#12254b]">
              <input v-model="form.isNew" type="checkbox" class="h-4 w-4 rounded accent-[#156efa]" />
              <span>Пометить как новинку</span>
            </label>
            <label v-if="form.isNew" class="block text-xs font-medium text-[#516789]">
              <span>Срок показа новинки, дней (1–180)</span>
              <input
                v-model.number="form.newDays"
                type="number"
                min="1"
                max="180"
                step="1"
                class="mt-1 w-32 rounded-xl border border-[#e0e6f0] bg-white px-3 py-2 text-sm outline-none focus:border-[#247aff]"
              />
            </label>
          </div>
        </div>

        <!-- Вкладка: Цены (только линейка) -->
        <div v-show="activeTab === 'prices' && nodeType !== 'category'" class="space-y-4">
          <div class="rounded-xl border border-[#e5ebf5] bg-[#f8fafd] p-4 space-y-3">
            <label class="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-[#12254b]">
              <input v-model="form.discountEnabled" type="checkbox" class="h-4 w-4 rounded accent-[#e11d48]" />
              <span>Скидка на всю линейку</span>
            </label>
            <div v-if="form.discountEnabled" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label class="block text-xs font-medium text-[#516789]">
                <span>Цена со скидкой, BYN</span>
                <input
                  v-model="form.discountPrice"
                  type="number"
                  min="0"
                  step="0.01"
                  class="mt-1 w-full rounded-xl border border-[#e0e6f0] bg-white px-3 py-2 text-sm outline-none focus:border-[#247aff]"
                  placeholder="Например: 12"
                />
              </label>
              <label class="block text-xs font-medium text-[#516789]">
                <span>Действует по</span>
                <input
                  v-model="form.discountUntil"
                  type="date"
                  class="mt-1 w-full rounded-xl border border-[#e0e6f0] bg-white px-3 py-2 text-sm outline-none focus:border-[#247aff]"
                />
              </label>
            </div>
          </div>

          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-bold text-[#12254b]">Оптовые цены</h3>
              <span v-if="editingGroup?.averageCostAuto != null" class="text-xs text-[#71819d]">
                Ср. себестоимость: <b class="text-[#12254b]">{{ editingGroup.averageCostAuto }} BYN</b>
              </span>
            </div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label
                v-for="tier in wholesaleTiers"
                :key="tier.id"
                class="block text-xs font-medium text-[#516789]"
              >
                <span>{{ tier.code }} шт. и более, BYN</span>
                <input
                  v-model="form.wholesalePrices[tier.code]"
                  type="number"
                  min="0"
                  step="0.01"
                  class="mt-1 w-full rounded-xl border border-[#e0e6f0] px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
                  placeholder="-"
                />
              </label>
            </div>
          </div>
        </div>

        <!-- Вкладка: Остатки (только линейка) -->
        <div v-show="activeTab === 'stock' && nodeType !== 'category'" class="space-y-4">
          <label class="block text-sm font-medium text-[#12254b]">
            <span>Минимальный остаток, шт.</span>
            <input
              v-model="form.minStockThreshold"
              type="number"
              min="0"
              step="1"
              class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
              placeholder="Пусто — оповещение при 0 шт."
            />
          </label>
          <p class="text-xs leading-relaxed text-[#71819d]">
            Если общий остаток линейки опустится ниже этого порога, она появится в «Заканчиваются».
            Без порога уведомление появится только при полном обнулении.
          </p>

          <label class="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-[#12254b]">
            <input v-model="form.totalControl" type="checkbox" class="h-4 w-4 rounded accent-[#156efa]" />
            <span>Тотальный контроль</span>
          </label>
        </div>

        <!-- Вкладка: Обложка -->
        <div v-show="activeTab === 'cover'" class="space-y-4">
          <div class="flex flex-wrap items-center gap-2">
            <label class="cv2-btn cursor-pointer">
              <span>Выбрать обложку</span>
              <input type="file" accept="image/*" class="hidden" @change="onFileSelected" />
            </label>
            <button
              v-if="currentCoverPreview"
              type="button"
              class="cv2-btn cv2-btn--danger"
              @click="clearCover"
            >
              Очистить
            </button>
          </div>

          <label class="block text-sm font-medium text-[#12254b]">
            <span>Или ссылка на изображение</span>
            <input
              v-model="coverUrlInput"
              type="text"
              class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
              placeholder="https://..."
              @input="onCoverUrlInput"
            />
          </label>

          <div v-if="nodeType !== 'category' && currentCoverPreview">
            <CoverPreview
              v-model:zoom="form.coverZoom"
              v-model:shift-x="form.coverShift"
              v-model:shift-y="form.coverOffsetY"
              v-model:manual="form.coverManual"
              :src="currentCoverPreview"
              :title="form.name || 'Линейка'"
              :meta="form.metaValue"
              :group-id="editingGroup?.id"
            />
          </div>

          <div
            v-else-if="currentCoverPreview"
            class="flex items-center gap-4 rounded-2xl border-2 border-[#2274ff] p-4"
          >
            <img
              :src="currentCoverPreview"
              alt=""
              class="h-20 w-28 rounded-xl object-cover bg-[#eff4fb]"
            />
            <div class="min-w-0">
              <b class="block truncate text-base text-[#12254b]">{{ form.name || 'Название' }}</b>
              <small class="text-xs text-[#71819d]">Превью обложки категории</small>
            </div>
          </div>
        </div>

        <p v-if="errorText" class="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
          {{ errorText }}
        </p>

        <footer class="flex items-center justify-end gap-2.5 border-t border-[#e6ecf5] pt-4">
          <button type="button" class="cv2-btn cv2-btn--flat" :disabled="saving" @click="$emit('close')">
            Отмена
          </button>
          <button type="submit" class="cv2-btn cv2-btn--primary" :disabled="saving">
            {{ saving ? 'Сохраняем…' : 'Сохранить' }}
          </button>
        </footer>
      </form>
    </div>
  </AdminModal>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import AdminModal from '@/components/AdminModal.vue'
import CoverPreview from '@/components/admin/CoverPreview.vue'
import PosPublicationField, { type PosPublicationValue } from '@/components/admin/PosPublicationField.vue'
import { useAdminStore, type SignificanceMark, type WholesaleTier } from '@/stores/admin'
import type { CatalogV2Category, CatalogV2Group } from './types'

type EditorTabId = 'main' | 'storefront' | 'prices' | 'stock' | 'cover'

const props = defineProps<{
  isOpen: boolean
  nodeType: 'category' | 'parent' | 'line'
  editingCategory: CatalogV2Category | null
  editingGroup: CatalogV2Group | null
  initialCategoryId: string | null
  initialParentId: string | null
  categories: CatalogV2Category[]
  groups: CatalogV2Group[]
  wholesaleTiers: WholesaleTier[]
  significanceMarks: SignificanceMark[]
  pathLabel: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved', payload: { nodeType: 'category' | 'parent' | 'line'; id: string }): void
  (e: 'open-photo', groupId: string): void
}>()

function selectTab(tabId: EditorTabId) {
  if (tabId === 'cover' && props.nodeType !== 'category' && props.editingGroup) {
    const id = props.editingGroup.id
    emit('close')
    emit('open-photo', id)
    return
  }
  activeTab.value = tabId
}

const adminStore = useAdminStore()
const activeTab = ref<EditorTabId>('main')
const saving = ref(false)
const errorText = ref('')
const coverDirty = ref(false)
const coverDataUrl = ref<string | null>(null)
const coverUrlInput = ref('')
const loadedCoverSrc = ref<string | null>(null)

const form = reactive({
  name: '',
  slug: '',
  storefrontFiltersProfile: 'none' as 'none' | 'liquids' | 'snus_plates',
  hideEmpty: true,
  placementKey: '',
  metaValue: '',
  strengthTier: '',
  waiveDescription: false,
  waiveMinStock: false,
  waiveWholesale: false,
  waiveStrengthTier: false,
  significanceMarkId: '',
  isNew: false,
  newDays: 7,
  discountEnabled: false,
  discountPrice: '',
  discountUntil: '',
  wholesalePrices: {} as Record<string, string>,
  minStockThreshold: '',
  totalControl: false,
  coverZoom: 100,
  coverShift: 0,
  coverOffsetY: 0,
  coverManual: false,
  posPublication: {
    published: false,
    fixed_price: null,
    markup_amount: null,
    markup_percent: null,
  } as PosPublicationValue,
})

const visibleTabs = computed(() => (
  props.nodeType === 'category'
    ? [
        { id: 'main' as const, label: 'Основное' },
        { id: 'cover' as const, label: 'Обложка' },
      ]
    : [
        { id: 'main' as const, label: 'Основное' },
        { id: 'storefront' as const, label: 'Витрина' },
        { id: 'prices' as const, label: 'Цены' },
        { id: 'stock' as const, label: 'Остатки' },
        { id: 'cover' as const, label: 'Обложка' },
      ]
))

const modalTitle = computed(() => {
  const isEdit = Boolean(props.editingCategory || props.editingGroup)
  const prefix = isEdit ? 'Изменить ' : 'Добавить '
  if (props.nodeType === 'category') return `${prefix}категорию`
  if (props.nodeType === 'parent') return `${prefix}родительскую линейку`
  return `${prefix}линейку`
})

const placementOptions = computed(() => {
  const catId = props.editingGroup?.categoryId || props.initialCategoryId || props.categories[0]?.id || ''
  const cat = props.categories.find((c) => c.id === catId)
  const options: Array<{ key: string; label: string; categoryId: string; parentId: string | null }> = []
  if (cat) {
    options.push({ key: `cat:${cat.id}`, label: cat.name, categoryId: cat.id, parentId: null })
  }
  if (props.nodeType !== 'parent' && cat) {
    for (const g of props.groups) {
      if (g.categoryId !== cat.id) continue
      if (props.editingGroup && g.id === props.editingGroup.id) continue
      options.push({
        key: `grp:${g.id}`,
        label: `${cat.name} / ${g.name}`,
        categoryId: cat.id,
        parentId: g.id,
      })
    }
  }
  return options
})

const currentCoverPreview = computed(() => {
  if (coverDirty.value) {
    return coverDataUrl.value || (coverUrlInput.value.trim() || null)
  }
  return loadedCoverSrc.value
})

watch(
  () => props.isOpen,
  async (open) => {
    if (!open) return
    activeTab.value = 'main'
    errorText.value = ''
    coverDirty.value = false
    coverDataUrl.value = null
    coverUrlInput.value = ''
    loadedCoverSrc.value = null

    if (props.nodeType === 'category') {
      const cat = props.editingCategory
      form.name = cat?.name || ''
      form.slug = cat?.slug || ''
      form.storefrontFiltersProfile = cat?.storefrontFiltersProfile || 'none'
      form.hideEmpty = cat ? Boolean(cat.hideEmpty) : false
      form.posPublication = cat?.posPublication
        ? { ...cat.posPublication }
        : { published: false, fixed_price: null, markup_amount: null, markup_percent: null }
      if (cat?.id && cat.hasCoverImage) {
        const img = await adminStore.fetchCategoryImage(cat.id)
        loadedCoverSrc.value = img
        if (img && /^https?:\/\//i.test(img)) coverUrlInput.value = img
      }
      return
    }

    const grp = props.editingGroup
    const catId = grp?.categoryId || props.initialCategoryId || props.categories[0]?.id || ''
    const parentId = grp ? grp.parentId : props.initialParentId
    form.name = grp?.name || ''
    form.placementKey = parentId ? `grp:${parentId}` : `cat:${catId}`
    form.metaValue = grp?.metaValue || ''
    form.strengthTier = grp?.strengthTier || ''
    form.waiveDescription = Boolean(grp?.waiveDescription)
    form.waiveMinStock = Boolean(grp?.waiveMinStock)
    form.waiveWholesale = Boolean(grp?.waiveWholesale)
    form.waiveStrengthTier = Boolean(grp?.waiveStrengthTier)
    form.hideEmpty = grp ? Boolean(grp.hideEmpty) : true
    form.significanceMarkId = grp?.significanceMarkId || ''
    form.isNew = Boolean(grp?.isNew)
    form.newDays = grp?.newDaysTotal || 7
    form.discountEnabled = Boolean(grp?.discount?.active)
    form.discountPrice = grp?.discount?.price != null ? String(grp.discount.price) : ''
    form.discountUntil = grp?.discount?.untilDate || ''
    form.minStockThreshold = grp?.minStockThreshold != null ? String(grp.minStockThreshold) : ''
    form.totalControl = Boolean(grp?.totalControl)
    form.coverZoom = grp?.coverZoom ?? 100
    form.coverShift = grp?.coverShift ?? 0
    form.coverOffsetY = grp?.coverOffsetY ?? 0
    form.coverManual = Boolean(grp?.coverManual)
    form.posPublication = grp?.posPublication
      ? { ...grp.posPublication }
      : { published: false, fixed_price: null, markup_amount: null, markup_percent: null }

    const nextWholesale: Record<string, string> = {}
    for (const tier of props.wholesaleTiers) {
      const val = grp?.wholesalePrices?.[tier.code]
      nextWholesale[tier.code] = val != null ? String(val) : ''
    }
    form.wholesalePrices = nextWholesale

    if (grp?.id && grp.hasCoverImage) {
      const img = await adminStore.fetchCategoryGroupImage(grp.id)
      loadedCoverSrc.value = img
      if (img && /^https?:\/\//i.test(img)) coverUrlInput.value = img
    }
  },
)

function onFileSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    coverDataUrl.value = typeof reader.result === 'string' ? reader.result : null
    coverUrlInput.value = ''
    coverDirty.value = true
  }
  reader.readAsDataURL(file)
}

function onCoverUrlInput() {
  coverDataUrl.value = null
  coverDirty.value = true
}

function clearCover() {
  coverDataUrl.value = null
  coverUrlInput.value = ''
  loadedCoverSrc.value = null
  coverDirty.value = true
}

async function submit() {
  const name = form.name.trim()
  if (!name) {
    activeTab.value = 'main'
    errorText.value = 'Введите название'
    return
  }

  saving.value = true
  errorText.value = ''

  try {
    if (props.nodeType === 'category') {
      if (props.editingCategory) {
        const payload: Record<string, unknown> = {
          name,
          slug: form.slug.trim() || undefined,
          hide_empty: form.hideEmpty,
          storefront_filters_profile: form.storefrontFiltersProfile,
          pos_publication: form.posPublication,
        }
        if (coverDirty.value) {
          payload.cover_image = coverDataUrl.value || coverUrlInput.value.trim() || null
        }
        await adminStore.updateCategory(props.editingCategory.id, payload as any)
        emit('saved', { nodeType: 'category', id: props.editingCategory.id })
      } else {
        const created = await adminStore.createCategory({
          name,
          slug: form.slug.trim(),
          hide_empty: form.hideEmpty,
          coverImage: coverDirty.value ? (coverDataUrl.value || coverUrlInput.value.trim() || null) : null,
          storefrontFiltersProfile: form.storefrontFiltersProfile,
          posPublication: form.posPublication,
        })
        emit('saved', { nodeType: 'category', id: created.id })
      }
      emit('close')
      return
    }

    const selectedPlacement = placementOptions.value.find((opt) => opt.key === form.placementKey)
    const categoryId = props.editingGroup?.categoryId || selectedPlacement?.categoryId || props.initialCategoryId || ''
    const parentId = props.editingGroup ? props.editingGroup.parentId : (selectedPlacement?.parentId ?? null)

    const wholesalePrices: Record<string, number | null> = {}
    for (const tier of props.wholesaleTiers) {
      const raw = String(form.wholesalePrices[tier.code] ?? '').trim()
      if (!raw) {
        wholesalePrices[tier.code] = null
      } else {
        const parsed = Number(raw.replace(',', '.'))
        if (!Number.isFinite(parsed) || parsed < 0) {
          activeTab.value = 'prices'
          errorText.value = `Некорректная оптовая цена для ${tier.code}+`
          saving.value = false
          return
        }
        wholesalePrices[tier.code] = parsed
      }
    }

    const minStockRaw = String(form.minStockThreshold ?? '').trim()
    const minStockThreshold = minStockRaw === '' ? null : Number(minStockRaw)
    if (minStockThreshold !== null && (!Number.isInteger(minStockThreshold) || minStockThreshold < 0)) {
      activeTab.value = 'stock'
      errorText.value = 'Минимальный остаток должен быть целым неотрицательным числом'
      saving.value = false
      return
    }

    const discountPriceNum = Number(String(form.discountPrice).replace(',', '.'))
    const discountPayload = form.discountEnabled && Number.isFinite(discountPriceNum) && discountPriceNum > 0
      ? { price: discountPriceNum, untilDate: form.discountUntil || null }
      : { price: null, untilDate: null }

    if (props.editingGroup) {
      const updates: Record<string, unknown> = {
        name,
        hideEmpty: form.hideEmpty,
        metaValue: form.metaValue.trim() || null,
        strengthTier: form.strengthTier || null,
        waiveDescription: form.waiveDescription,
        waiveMinStock: form.waiveMinStock,
        waiveWholesale: form.waiveWholesale,
        waiveStrengthTier: form.waiveStrengthTier,
        significanceMarkId: form.significanceMarkId || null,
        isNew: form.isNew,
        ...(form.isNew ? { newDays: Math.min(180, Math.max(1, Number(form.newDays) || 7)) } : {}),
        discount: discountPayload,
        wholesalePrices,
        minStockThreshold,
        totalControl: form.totalControl,
        coverZoom: form.coverZoom,
        coverShift: form.coverShift,
        coverOffsetY: form.coverOffsetY,
        coverManual: form.coverManual,
        posPublication: form.posPublication,
      }
      if (coverDirty.value) {
        updates.coverImage = coverDataUrl.value || coverUrlInput.value.trim() || null
      }
      await adminStore.updateCategoryGroup(props.editingGroup.id, updates as any)
      emit('saved', { nodeType: props.nodeType, id: props.editingGroup.id })
    } else {
      const created = await adminStore.createCategoryGroup({
        categoryId,
        name,
        parentId,
        hideEmpty: form.hideEmpty,
        metaValue: form.metaValue.trim() || null,
        strengthTier: form.strengthTier || null,
        waiveDescription: form.waiveDescription,
        waiveMinStock: form.waiveMinStock,
        waiveWholesale: form.waiveWholesale,
        waiveStrengthTier: form.waiveStrengthTier,
        significanceMarkId: form.significanceMarkId || null,
        isNew: form.isNew,
        ...(form.isNew ? { newDays: Math.min(180, Math.max(1, Number(form.newDays) || 7)) } : {}),
        wholesalePrices,
        minStockThreshold,
        totalControl: form.totalControl,
        coverImage: coverDirty.value ? (coverDataUrl.value || coverUrlInput.value.trim() || null) : null,
        coverZoom: form.coverZoom,
        coverShift: form.coverShift,
        coverOffsetY: form.coverOffsetY,
        coverManual: form.coverManual,
        posPublication: form.posPublication,
      })
      emit('saved', { nodeType: props.nodeType, id: created.id })
    }

    emit('close')
  } catch (err: any) {
    errorText.value = err?.message || 'Не удалось сохранить изменения'
  } finally {
    saving.value = false
  }
}
</script>

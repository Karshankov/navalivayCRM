<template>
  <div class="cv2-head12" data-test="catalog-v2-group-header">
    <!-- Крупное фото линейки -->
    <button
      type="button"
      class="cv2-photo-btn"
      :aria-label="`${group.coverUrl ? 'Заменить' : 'Загрузить'} фото · ${group.name}`"
      data-test="catalog-v2-header-photo"
      @click="$emit('open-photo', group.id)"
    >
      <img v-if="group.coverUrl" :src="group.coverUrl" alt="" />
      <PhotoIcon v-else class="h-6 w-6" />
      <span class="cv2-photo-veil">
        <CameraIcon class="h-4 w-4" />
        <span>{{ group.coverUrl ? 'Заменить' : 'Загрузить' }}</span>
      </span>
    </button>

    <!-- Блок идентификации с inline-редактированием -->
    <div class="cv2-identity">
      <!-- 1. Размещение (внутри своей категории) -->
      <div v-if="editingField === 'parent'" class="cv2-inline-edit">
        <select
          ref="inlineInputRef"
          v-model="draftValue"
          aria-label="Размещение"
          data-test="catalog-v2-inline-parent-select"
          @keydown.esc.prevent="cancelInline"
          @keydown.enter.prevent="commitInline"
        >
          <option v-for="opt in placementOptions" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </option>
        </select>
        <button
          type="button"
          class="cv2-inline-edit-btn is-ok"
          title="Применить"
          :disabled="savingInline"
          data-test="catalog-v2-inline-save"
          @click="commitInline"
        >
          ✓
        </button>
        <button
          type="button"
          class="cv2-inline-edit-btn"
          title="Отмена"
          :disabled="savingInline"
          @click="cancelInline"
        >
          ×
        </button>
      </div>
      <div v-else class="flex items-center gap-1.5">
        <button
          v-if="canChangePlacement"
          type="button"
          class="cv2-identity-btn cv2-place12"
          title="Изменить родительскую линейку"
          data-test="catalog-v2-inline-parent-btn"
          @click="startInline('parent')"
        >
          <span v-if="group.hasChildren" class="text-[#71819d]">Родительская ·</span>
          <FolderIcon class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span class="truncate">{{ placementLabel }}</span>
          <ChevronDownIcon class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </button>
        <span v-else class="cv2-place12 inline-flex items-center gap-1.5">
          <span v-if="group.hasChildren" class="text-[#71819d]">Родительская ·</span>
          <FolderIcon class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{{ placementLabel }}</span>
        </span>
      </div>

      <!-- 2. Название -->
      <form
        v-if="editingField === 'name'"
        class="cv2-inline-edit my-1"
        @submit.prevent="commitInline"
      >
        <input
          ref="inlineInputRef"
          v-model="draftValue"
          type="text"
          required
          aria-label="Название линейки"
          data-test="catalog-v2-inline-name-input"
          @keydown.esc.prevent="cancelInline"
        />
        <button
          type="submit"
          class="cv2-inline-edit-btn is-ok"
          title="Применить"
          :disabled="savingInline"
          data-test="catalog-v2-inline-save"
        >
          ✓
        </button>
        <button
          type="button"
          class="cv2-inline-edit-btn"
          title="Отмена"
          :disabled="savingInline"
          @click="cancelInline"
        >
          ×
        </button>
      </form>
      <div v-else class="cv2-name12">
        <h2>{{ group.name }}</h2>
        <button
          type="button"
          class="cv2-identity-btn !h-6 !w-6 !justify-center !p-0"
          title="Изменить название"
          aria-label="Изменить название"
          data-test="catalog-v2-inline-name-btn"
          @click="startInline('name')"
        >
          <PencilIcon class="h-3.5 w-3.5" />
        </button>
      </div>

      <!-- 3. Доп. параметр + Крепость -->
      <div class="cv2-meta12">
        <form
          v-if="editingField === 'metaValue'"
          class="cv2-inline-edit"
          @submit.prevent="commitInline"
        >
          <input
            ref="inlineInputRef"
            v-model="draftValue"
            type="text"
            placeholder="Например: Крепость 50 мг"
            aria-label="Дополнительный параметр"
            data-test="catalog-v2-inline-meta-input"
            @keydown.esc.prevent="cancelInline"
          />
          <button
            type="submit"
            class="cv2-inline-edit-btn is-ok"
            title="Применить"
            :disabled="savingInline"
            data-test="catalog-v2-inline-save"
          >
            ✓
          </button>
          <button
            type="button"
            class="cv2-inline-edit-btn"
            title="Отмена"
            :disabled="savingInline"
            @click="cancelInline"
          >
            ×
          </button>
        </form>
        <button
          v-else
          type="button"
          class="cv2-identity-btn !text-[12.5px] !text-[#526580]"
          title="Изменить параметр на витрине"
          data-test="catalog-v2-inline-meta-btn"
          @click="startInline('metaValue')"
        >
          <span>{{ group.metaValue || 'Добавить параметр' }}</span>
          <PencilIcon class="h-3 w-3 opacity-65" aria-hidden="true" />
        </button>

        <div v-if="editingField === 'strengthTier'" class="cv2-inline-edit">
          <select
            ref="inlineInputRef"
            v-model="draftValue"
            aria-label="Крепость для фильтра"
            data-test="catalog-v2-inline-strength-select"
            @keydown.esc.prevent="cancelInline"
            @keydown.enter.prevent="commitInline"
          >
            <option value="">Не задано</option>
            <option value="light">Лёгкая</option>
            <option value="strong">Крепкая</option>
            <option value="very_strong">Очень крепкая</option>
          </select>
          <button
            type="button"
            class="cv2-inline-edit-btn is-ok"
            title="Применить"
            :disabled="savingInline"
            data-test="catalog-v2-inline-save"
            @click="commitInline"
          >
            ✓
          </button>
          <button
            type="button"
            class="cv2-inline-edit-btn"
            title="Отмена"
            :disabled="savingInline"
            @click="cancelInline"
          >
            ×
          </button>
        </div>
        <button
          v-else
          type="button"
          class="cv2-str12"
          title="Крепость для фильтра"
          data-test="catalog-v2-inline-strength-btn"
          @click="startInline('strengthTier')"
        >
          <span>{{ strengthLabel }}</span>
          <ChevronDownIcon class="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>

    <!-- Блок цен в шапке (v16): средняя себестоимость (readonly) + кликабельная розница -->
    <div class="cv2-prices16">
      <div title="Среднее по всем позициям линейки">
        <span>Себестоимость</span>
        <b>{{ costAvgLabel }} BYN</b>
      </div>
      <button
        type="button"
        class="cv2-retail16"
        title="Изменить розничную цену"
        :disabled="group.totalPositionCount <= 0"
        data-test="catalog-v2-header-retail-btn"
        @click="$emit('open-retail-price')"
      >
        <span>Розница</span>
        <b>
          {{ baseRetailLabel }} BYN
          <PencilIcon class="h-3.5 w-3.5 text-[#718098]" aria-hidden="true" />
        </b>
      </button>
    </div>

    <!-- Кнопка «Новинка» (v13) + Меню настроек (···) -->
    <div class="ml-auto flex items-center gap-2">
      <button
        type="button"
        class="cv2-action-new"
        :class="{ 'is-lit': isNewActive }"
        data-test="catalog-v2-header-new-btn"
        @click="$emit('open-new-badge')"
      >
        <SparklesIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{{ isNewActive && newUntilPretty ? `Новинка до ${newUntilPretty}` : 'Пометить как новинку' }}</span>
      </button>

      <button
        v-if="canReorderChildren && !reorderingLineups"
        type="button"
        class="cv2-btn !px-3"
        title="Изменить порядок дочерних линеек"
        data-test="catalog-v2-inline-order-btn"
        @click="$emit('start-reorder')"
      >
        <ArrowsUpDownIcon class="h-4 w-4" />
        <span>Порядок</span>
      </button>

      <button
        type="button"
        class="cv2-btn !px-3"
        aria-label="Настройки линейки"
        title="Настройки линейки"
        data-test="catalog-v2-node-settings-btn"
        @click="$emit('open-settings')"
      >
        <EllipsisHorizontalIcon class="h-4 w-4" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  ArrowsUpDownIcon,
  CameraIcon,
  ChevronDownIcon,
  EllipsisHorizontalIcon,
  FolderIcon,
  PencilIcon,
  PhotoIcon,
  SparklesIcon,
} from '@heroicons/vue/24/outline'
import type { CatalogV2Category, CatalogV2Group } from './types'

const props = defineProps<{
  group: CatalogV2Group
  category: CatalogV2Category | null
  allGroups: CatalogV2Group[]
  canReorderChildren?: boolean
  reorderingLineups?: boolean
  savingInline?: boolean
}>()

const emit = defineEmits<{
  (e: 'open-photo', groupId: string): void
  (e: 'open-retail-price'): void
  (e: 'open-new-badge'): void
  (e: 'open-settings'): void
  (e: 'start-reorder'): void
  (e: 'inline-update', payload: { field: 'name' | 'metaValue' | 'strengthTier' | 'parent'; value: string | null }): void
}>()

type InlineField = 'name' | 'metaValue' | 'strengthTier' | 'parent'

const editingField = ref<InlineField | null>(null)
const draftValue = ref('')
const inlineInputRef = ref<HTMLInputElement | HTMLSelectElement | null>(null)

const strengthMap: Record<string, string> = {
  light: 'Лёгкая',
  strong: 'Крепкая',
  very_strong: 'Очень крепкая',
}

function todayMinsk(): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function fmtMoney(value: number): string {
  return value.toFixed(2).replace('.', ',')
}

const isNewActive = computed(() => {
  if (!props.group.isNew) return false
  if (props.group.newUntilDate) return props.group.newUntilDate >= todayMinsk()
  return true
})

const newUntilPretty = computed(() => {
  const raw = props.group.newUntilDate
  if (!raw) return ''
  return new Date(`${raw}T12:00:00`)
    .toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
    .replace(/\s*г\.$/, '')
})

const strengthLabel = computed(() => (
  props.group.strengthTier ? (strengthMap[props.group.strengthTier] || props.group.strengthTier) : 'Крепость для фильтра'
))

const descendantIds = computed(() => {
  const set = new Set<string>([props.group.id])
  let added = true
  while (added) {
    added = false
    for (const g of props.allGroups) {
      if (g.parentId && set.has(g.parentId) && !set.has(g.id)) {
        set.add(g.id)
        added = true
      }
    }
  }
  return set
})

const placementOptions = computed(() => {
  const opts: Array<{ value: string; label: string }> = [
    {
      value: '',
      label: `${props.category?.name || 'Категория'} · без родительской линейки`,
    },
  ]
  const sameCategoryParents = props.allGroups.filter(
    (g) => g.categoryId === props.group.categoryId && !descendantIds.value.has(g.id) && (g.hasChildren || !g.parentId),
  )
  for (const cand of sameCategoryParents) {
    opts.push({ value: cand.id, label: cand.name })
  }
  return opts
})

const canChangePlacement = computed(() => (
  !props.group.hasChildren && placementOptions.value.length > 1
))

const placementLabel = computed(() => {
  if (props.group.parentId) {
    const parent = props.allGroups.find((g) => g.id === props.group.parentId)
    if (parent) return parent.name
  }
  return props.category?.name || 'Категория'
})

const costAvgLabel = computed(() => {
  const avg = props.group.costAvg ?? props.group.averageCostAuto
  return avg != null && Number.isFinite(avg) ? fmtMoney(avg) : '—'
})

const baseRetailLabel = computed(() => {
  const lo = props.group.baseRetailMin
  const hi = props.group.baseRetailMax
  if (lo == null || hi == null) return '—'
  return lo === hi ? fmtMoney(lo) : `${fmtMoney(lo)}–${fmtMoney(hi)}`
})

async function startInline(field: InlineField) {
  editingField.value = field
  if (field === 'name') draftValue.value = props.group.name
  else if (field === 'metaValue') draftValue.value = props.group.metaValue || ''
  else if (field === 'strengthTier') draftValue.value = props.group.strengthTier || ''
  else if (field === 'parent') draftValue.value = props.group.parentId || ''

  await nextTick()
  const el = inlineInputRef.value
  if (el) {
    el.focus()
    if (el instanceof HTMLInputElement) el.select()
  }
}

function cancelInline() {
  editingField.value = null
}

function commitInline() {
  if (!editingField.value) return
  const field = editingField.value
  const val = draftValue.value.trim()
  if (field === 'name' && !val) {
    inlineInputRef.value?.focus()
    return
  }
  emit('inline-update', {
    field,
    value: val || null,
  })
  editingField.value = null
}

watch(
  () => props.group.id,
  () => {
    editingField.value = null
  },
)
</script>

<template>
  <AdminModal
    :isOpen="isOpen"
    :title="modalTitle"
    :description="`Выбрано позиций · ${items.length}`"
    size="lg"
    :showActions="false"
    @close="$emit('close')"
    @cancel="$emit('close')"
  >
    <form class="space-y-4" @submit.prevent="submit">
      <!-- 1. Перемещение -->
      <template v-if="mode === 'transfer'">
        <label class="block text-sm font-medium text-[#12254b]">
          <span>Направление</span>
          <select
            v-model="transferDirection"
            class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
          >
            <option value="warehouse_to_retail">Склад → Розница</option>
            <option value="retail_to_warehouse">Розница → Склад</option>
          </select>
        </label>

        <div class="max-h-72 space-y-2.5 overflow-y-auto pr-1">
          <label
            v-for="item in items"
            :key="item.rowKey"
            class="block text-xs font-medium text-[#516789]"
          >
            <span>
              {{ item.title }}<template v-if="item.variantName"> — {{ item.variantName }}</template>
              · розница {{ item.retailStock }} / склад {{ item.warehouseStock }}
            </span>
            <input
              v-model.number="quantities[item.rowKey]"
              type="number"
              min="0"
              :max="transferDirection === 'warehouse_to_retail' ? item.warehouseStock : item.retailStock"
              step="1"
              class="mt-1 w-full rounded-xl border border-[#e0e6f0] px-3 py-2 text-sm text-[#12254b] outline-none focus:border-[#247aff]"
            />
          </label>
        </div>

        <label class="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[#12254b]">
          <input v-model="completeImmediately" type="checkbox" class="h-4 w-4 rounded accent-[#156efa]" />
          <span>Сразу провести перемещение (обновить остатки)</span>
        </label>
      </template>

      <!-- 2. Пересорт -->
      <template v-else-if="mode === 'resort'">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs text-[#516789]">
            Укажите фактический остаток. Можно сохранить и с расхождением (+/−).
          </p>
          <div class="inline-flex rounded-xl border border-[#e0e6f0] bg-[#f8fafd] p-1 text-xs font-semibold">
            <button
              type="button"
              class="rounded-lg px-3 py-1 transition"
              :class="resortLocation === 'retail' ? 'bg-white text-[#1262ed] shadow-sm' : 'text-[#60728f]'"
              @click="switchResortLocation('retail')"
            >
              Розница
            </button>
            <button
              type="button"
              class="rounded-lg px-3 py-1 transition"
              :class="resortLocation === 'warehouse' ? 'bg-white text-[#1262ed] shadow-sm' : 'text-[#60728f]'"
              @click="switchResortLocation('warehouse')"
            >
              Склад
            </button>
          </div>
        </div>

        <div
          v-if="!singleGroupId"
          class="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
        >
          Выбраны позиции из разных линеек (или без линейки). Журнал пересорта работает по одной линейке за раз — выберите позиции одной линейки.
        </div>

        <div class="max-h-72 space-y-2.5 overflow-y-auto pr-1">
          <div
            v-for="item in items"
            :key="item.rowKey"
            class="flex items-center gap-3 rounded-xl border border-[#e5ebf5] px-3.5 py-2.5"
          >
            <div class="min-w-0 flex-1">
              <b class="block truncate text-sm text-[#12254b]">
                {{ item.title }}<template v-if="item.variantName"> — {{ item.variantName }}</template>
              </b>
              <span class="text-xs text-[#71819d]">
                Числится: {{ resortExpected(item) }} шт.
              </span>
            </div>
            <input
              v-model.number="quantities[item.rowKey]"
              type="number"
              min="0"
              step="1"
              class="w-24 rounded-xl border border-[#e0e6f0] px-3 py-1.5 text-right text-sm text-[#12254b] outline-none focus:border-[#247aff]"
            />
            <span
              class="w-14 text-right text-xs font-bold tabular-nums"
              :class="itemDelta(item) === 0 ? 'text-[#71819d]' : itemDelta(item) > 0 ? 'text-emerald-600' : 'text-[#d74255]'"
            >
              {{ itemDelta(item) > 0 ? `+${itemDelta(item)}` : itemDelta(item) }}
            </span>
          </div>
        </div>

        <div class="flex items-center justify-between rounded-xl bg-[#ecf4ff] px-4 py-2.5 text-xs font-semibold text-[#162f55]">
          <span>Числится: {{ totalExpected }} шт. → По факту: {{ totalActual }} шт.</span>
          <span :class="totalDiff === 0 ? 'text-[#1262ed]' : totalDiff > 0 ? 'text-emerald-700' : 'text-[#d74255]'">
            Разница: {{ totalDiff > 0 ? `+${totalDiff}` : totalDiff }} шт.
          </span>
        </div>
      </template>

      <!-- 3. Сменить линейку -->
      <template v-else-if="mode === 'move'">
        <label class="block text-sm font-medium text-[#12254b]">
          <span>Целевая линейка</span>
          <select
            v-model="targetPlacementKey"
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
      </template>

      <!-- 4. Общая цена -->
      <template v-else-if="mode === 'price'">
        <label class="block text-sm font-medium text-[#12254b]">
          <span>Новая розничная цена, BYN</span>
          <input
            v-model.number="bulkPrice"
            type="number"
            min="0"
            step="0.01"
            required
            class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
          />
        </label>
      </template>

      <p v-if="errorText" class="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
        {{ errorText }}
      </p>

      <footer class="flex items-center justify-end gap-2.5 border-t border-[#e6ecf5] pt-4">
        <button type="button" class="cv2-btn cv2-btn--flat" :disabled="saving" @click="$emit('close')">
          Отмена
        </button>
        <button
          type="submit"
          class="cv2-btn cv2-btn--primary"
          :disabled="saving || (mode === 'resort' && !singleGroupId)"
        >
          {{ saving ? 'Сохраняем…' : 'Сохранить' }}
        </button>
      </footer>
    </form>

    <StaffActorPrompt
      :open="actorPromptOpen"
      title="Кто выполняет перемещение?"
      description="Выберите сотрудника и введите ПИН для записи в журнал."
      :loading="saving"
      :error="actorError"
      @close="actorPromptOpen = false"
      @submit="onActorConfirmed"
    />
  </AdminModal>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import AdminModal from '@/components/AdminModal.vue'
import StaffActorPrompt from '@/components/admin/staff/StaffActorPrompt.vue'
import { useAdminStore } from '@/stores/admin'
import { useCrmStore } from '@/stores/crm'
import { $fetch } from '@/utils/http'
import type { CatalogV2BulkMode, CatalogV2Category, CatalogV2Group, CatalogV2Item } from './types'

const props = defineProps<{
  isOpen: boolean
  mode: CatalogV2BulkMode
  items: CatalogV2Item[]
  categories: CatalogV2Category[]
  groups: CatalogV2Group[]
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'done', message: string): void
}>()

const adminStore = useAdminStore()
const crmStore = useCrmStore()
const { staffTrackingEnabled } = storeToRefs(crmStore)

const saving = ref(false)
const errorText = ref('')
const transferDirection = ref<'warehouse_to_retail' | 'retail_to_warehouse'>('warehouse_to_retail')
const completeImmediately = ref(true)
const resortLocation = ref<'retail' | 'warehouse'>('retail')
const targetPlacementKey = ref('')
const bulkPrice = ref(15)
const quantities = reactive<Record<string, number>>({})
const actorPromptOpen = ref(false)
const actorError = ref('')

const modalTitle = computed(() => {
  if (props.mode === 'transfer') return 'Перемещение'
  if (props.mode === 'resort') return 'Пересорт'
  if (props.mode === 'move') return 'Сменить линейку'
  return 'Общая цена'
})

const singleGroupId = computed(() => {
  const ids = Array.from(new Set(props.items.map((item) => item.groupId).filter(Boolean)))
  if (ids.length !== 1 || props.items.some((item) => !item.groupId)) return null
  return ids[0] as string
})

watch(
  () => [props.isOpen, props.mode] as const,
  ([open]) => {
    if (!open) return
    errorText.value = ''
    actorPromptOpen.value = false
    actorError.value = ''
    for (const key of Object.keys(quantities)) {
      delete quantities[key]
    }
    if (props.mode === 'transfer') {
      transferDirection.value = 'warehouse_to_retail'
      completeImmediately.value = true
      for (const item of props.items) {
        quantities[item.rowKey] = 0
      }
    } else if (props.mode === 'resort') {
      resortLocation.value = 'retail'
      for (const item of props.items) {
        quantities[item.rowKey] = item.retailStock
      }
    } else if (props.mode === 'move') {
      const first = props.items[0]
      targetPlacementKey.value = first?.groupId
        ? `grp:${first.groupId}`
        : props.groups[0]
          ? `grp:${props.groups[0].id}`
          : props.categories[0]
            ? `cat:${props.categories[0].id}`
            : ''
    } else if (props.mode === 'price') {
      bulkPrice.value = props.items[0]?.priceRub ?? 15
    }
  },
)

function groupsForCategory(categoryId: string) {
  return props.groups.filter((g) => g.categoryId === categoryId)
}

function resortExpected(item: CatalogV2Item) {
  return resortLocation.value === 'warehouse' ? item.warehouseStock : item.retailStock
}

function switchResortLocation(loc: 'retail' | 'warehouse') {
  resortLocation.value = loc
  for (const item of props.items) {
    quantities[item.rowKey] = loc === 'warehouse' ? item.warehouseStock : item.retailStock
  }
}

function itemDelta(item: CatalogV2Item) {
  const actual = Number(quantities[item.rowKey] ?? 0)
  return actual - resortExpected(item)
}

const totalExpected = computed(() => props.items.reduce((sum, item) => sum + resortExpected(item), 0))
const totalActual = computed(() => props.items.reduce((sum, item) => sum + Number(quantities[item.rowKey] ?? 0), 0))
const totalDiff = computed(() => totalActual.value - totalExpected.value)

async function executeTransfer() {
  const source = transferDirection.value === 'warehouse_to_retail' ? 'warehouse' : 'retail'
  const destination = source === 'warehouse' ? 'retail' : 'warehouse'
  const transferItems: Array<{ product_id: string; variant_id: string | null; quantity: number }> = []

  for (const item of props.items) {
    const qty = Number(quantities[item.rowKey] ?? 0)
    if (!Number.isInteger(qty) || qty < 0) {
      errorText.value = 'Введите целые неотрицательные количества'
      return
    }
    const maxAvail = source === 'warehouse' ? item.warehouseStock : item.retailStock
    if (qty > maxAvail) {
      errorText.value = `Недостаточно товара «${item.title}» (доступно ${maxAvail} шт.)`
      return
    }
    if (qty > 0) {
      transferItems.push({
        product_id: item.productId,
        variant_id: item.variantId,
        quantity: qty,
      })
    }
  }

  if (!transferItems.length) {
    errorText.value = 'Укажите количество хотя бы для одной позиции'
    return
  }

  saving.value = true
  try {
    const created = await adminStore.createInventoryTransfer({
      source_location: source,
      destination_location: destination,
      comment: 'Создано из Каталога 2.0',
      items: transferItems,
    })
    if (completeImmediately.value && created?.id) {
      await adminStore.completeInventoryTransfer(created.id)
      emit('done', `Перемещение №${created.transfer_number} проведено`)
    } else {
      emit('done', `Создан черновик перемещения №${created?.transfer_number || ''}`)
    }
    emit('close')
  } catch (err: any) {
    errorText.value = err?.message || 'Не удалось выполнить перемещение'
  } finally {
    saving.value = false
  }
}

async function onActorConfirmed(payload: { employeeId: string; pin: string }) {
  actorError.value = ''
  try {
    await crmStore.unlockStaffActor(payload.employeeId, payload.pin)
    actorPromptOpen.value = false
    await executeTransfer()
  } catch (err: any) {
    actorError.value = err?.message || 'Неверный ПИН'
  }
}

async function submit() {
  errorText.value = ''

  if (props.mode === 'transfer') {
    if (staffTrackingEnabled.value) {
      actorPromptOpen.value = true
      return
    }
    await executeTransfer()
    return
  }

  if (props.mode === 'resort') {
    if (!singleGroupId.value) return
    for (const item of props.items) {
      const actual = Number(quantities[item.rowKey])
      if (!Number.isInteger(actual) || actual < 0) {
        errorText.value = 'Фактический остаток должен быть целым неотрицательным числом'
        return
      }
    }
    saving.value = true
    try {
      const result = await adminStore.createInventoryCheck({
        group_id: singleGroupId.value,
        location: resortLocation.value,
        notes: 'Пересорт из Каталога 2.0',
        items: props.items.map((item) => ({
          product_id: item.productId,
          variant_id: item.variantId,
          actual: Number(quantities[item.rowKey]),
        })),
      })
      emit('done', `Пересорт №${result?.check_number || ''} сохранён`)
      emit('close')
    } catch (err: any) {
      errorText.value = err?.message || 'Не удалось сохранить пересорт'
    } finally {
      saving.value = false
    }
    return
  }

  if (props.mode === 'move') {
    const productIds = Array.from(new Set(props.items.map((item) => item.productId)))
    const isGroup = targetPlacementKey.value.startsWith('grp:')
    const targetGroupId = isGroup ? targetPlacementKey.value.slice(4) : null
    const targetCategoryId = !isGroup && targetPlacementKey.value.startsWith('cat:')
      ? targetPlacementKey.value.slice(4)
      : null

    saving.value = true
    try {
      const tok = adminStore.token || (typeof window !== 'undefined' ? window.localStorage.getItem('admin_token') || '' : '')
      await $fetch('/api/admin/catalog-v2/bulk/move-group', {
        method: 'POST',
        headers: tok ? { Authorization: `Bearer ${tok}` } : {},
        body: { productIds, targetGroupId, targetCategoryId },
      })
      emit('done', `Перенесено товаров: ${productIds.length}`)
      emit('close')
    } catch (err: any) {
      errorText.value = err?.message || 'Не удалось перенести товары'
    } finally {
      saving.value = false
    }
    return
  }

  if (props.mode === 'price') {
    const priceNum = Number(bulkPrice.value)
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      errorText.value = 'Укажите корректную цену'
      return
    }
    saving.value = true
    try {
      const tok = adminStore.token || (typeof window !== 'undefined' ? window.localStorage.getItem('admin_token') || '' : '')
      await $fetch('/api/admin/catalog-v2/bulk/price', {
        method: 'POST',
        headers: tok ? { Authorization: `Bearer ${tok}` } : {},
        body: {
          items: props.items.map((item) => ({ productId: item.productId, variantId: item.variantId })),
          priceRub: priceNum,
        },
      })
      emit('done', `Цена обновлена для ${props.items.length} поз.`)
      emit('close')
    } catch (err: any) {
      errorText.value = err?.message || 'Не удалось обновить цены'
    } finally {
      saving.value = false
    }
  }
}
</script>

<template>
  <AdminModal
    v-if="isOpen && !actorPromptOpen"
    :isOpen="true"
    :title="procurement ? `Закупка #${procurement.procurement_number}` : 'Закупка'"
    :description="procurement?.status === 'draft'
      ? 'Сверьте коробку с накладной, распределите по живым остаткам на розницу и склад, затем оприходуйте.'
      : (procurement?.supplier_name || 'Без поставщика')"
    size="wide"
    :showActions="false"
    :persistent="true"
    @close="emit('close')"
    @cancel="emit('close')"
  >
    <div v-if="loading" class="py-12 text-center text-sm text-[#7584a7]">Загружаем закупку…</div>

    <div v-else-if="procurement" class="space-y-4">
      <!-- Верхняя сводка -->
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div class="crm-ref-stat">
          <span class="crm-ref-stat-label">Статус</span>
          <span class="crm-ref-stat-value" :class="procurement.status === 'draft' ? 'text-amber-700' : 'text-emerald-700'">
            {{ procurement.status === 'draft' ? 'Черновик' : 'Завершена' }}
          </span>
        </div>
        <div class="crm-ref-stat">
          <span class="crm-ref-stat-label">Поставщик</span>
          <span class="crm-ref-stat-value truncate">{{ procurement.supplier_name || 'Без поставщика' }}</span>
        </div>
        <div class="crm-ref-stat">
          <span class="crm-ref-stat-label">Позиций / Штук</span>
          <span class="crm-ref-stat-value tabular-nums">{{ editableItems.length }} / {{ totalQty }} шт</span>
        </div>
        <div class="crm-ref-stat">
          <span class="crm-ref-stat-label">Розница / Склад</span>
          <span class="crm-ref-stat-value tabular-nums">{{ totalRetailQty }} р · {{ totalWarehouseQty }} ск</span>
        </div>
        <div class="crm-ref-stat">
          <span class="crm-ref-stat-label">Сумма</span>
          <span class="crm-ref-stat-value tabular-nums">{{ totalAmount.toFixed(2) }} BYN</span>
        </div>
      </div>

      <!-- Для черновика: умное распределение на склад по живым остаткам -->
      <div
        v-if="procurement.status === 'draft'"
        class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#dce8fa] bg-[#f7fbff] p-3.5"
      >
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-xs font-bold text-[#081b4b]">Умное распределение по текущим остаткам:</span>
          <label class="inline-flex items-center gap-1.5 text-xs font-semibold text-[#233e70]">
            <span>В рознице должно стать</span>
            <input
              v-model.number="targetRetailStock"
              type="number"
              min="0"
              max="100"
              class="w-16 rounded-lg border border-[#dce8fa] bg-white px-2 py-1 text-center text-xs font-bold"
            />
            <span>шт</span>
          </label>
          <button
            type="button"
            class="crm-ref-chip-button crm-ref-chip-button--primary"
            data-test="v2-receiving-smart-distribute"
            @click="applySmartDistribution"
          >
            Распределить остальное на склад
          </button>
          <button
            type="button"
            class="crm-ref-chip-button"
            @click="setAllWarehouse(0)"
          >
            Всё в розницу
          </button>
        </div>

        <div class="text-xs font-bold text-[#4a5f8c] tabular-nums">
          Проверено по коробке: {{ checkedCount }} / {{ editableItems.length }}
        </div>
      </div>

      <!-- Поиск по строкам -->
      <div class="flex flex-wrap items-center gap-2">
        <input
          v-model="searchQuery"
          type="search"
          placeholder="Найти позицию в накладной…"
          class="crm-ref-input !py-2 text-xs flex-1 min-w-[200px]"
        />
        <button
          v-if="procurement.status === 'draft'"
          type="button"
          class="crm-ref-chip-button"
          :class="onlyUnchecked ? 'border-[#185dff] bg-[#e7f1ff] text-[#1759ed]' : ''"
          @click="onlyUnchecked = !onlyUnchecked"
        >
          Только непроверенные
        </button>
      </div>

      <!-- Таблица позиций -->
      <div class="max-h-[48vh] overflow-auto rounded-2xl border border-[#eaf0f9]">
        <table class="crm-ref-table min-w-[780px]">
          <thead>
            <tr>
            <th v-if="procurement.status === 'draft'" class="w-10">Сверка</th>
              <th>Товар / Вкус</th>
              <th v-if="procurement.status === 'draft'">Сейчас в наличии</th>
              <th>Кол-во</th>
              <th>На склад</th>
              <th>Цена</th>
              <th class="text-right">Сумма</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in visibleRows"
              :key="row.id"
              :class="row.checked ? 'bg-emerald-50/40' : ''"
            >
              <td v-if="procurement.status === 'draft'">
                <input
                  type="checkbox"
                  :checked="row.checked"
                  class="h-4 w-4 rounded border-gray-300 text-emerald-600"
                  @change="toggleChecked(row.id)"
                />
              </td>
              <td>
                <div class="flex items-center gap-2.5">
                  <img
                    v-if="row.productImage"
                    :src="row.productImage"
                    alt=""
                    class="h-9 w-9 flex-shrink-0 rounded-lg object-cover ring-1 ring-[#eaf0f9]"
                  />
                  <div class="min-w-0">
                    <div class="font-semibold text-[#081b4b]">{{ row.title }}</div>
                    <div v-if="row.groupName" class="text-[11px] font-semibold text-[#1759ed]">{{ row.groupName }}</div>
                  </div>
                </div>
              </td>

              <td v-if="procurement.status === 'draft'" class="text-xs tabular-nums">
                <div>
                  Розн: <strong :class="row.liveRetail === 0 ? 'text-rose-600' : ''">{{ row.liveRetail }}</strong>
                  · Склад: <strong class="text-sky-700">{{ row.liveWarehouse }}</strong>
                </div>
                <div class="text-[11px] text-emerald-700">
                  Станет: {{ row.liveRetail + (row.quantity - row.warehouseQuantity) }}р / {{ row.liveWarehouse + row.warehouseQuantity }}ск
                </div>
              </td>

              <td class="tabular-nums">
                <template v-if="procurement.status === 'draft'">
                  <input
                    v-model.number="row.quantity"
                    type="number"
                    min="1"
                    class="w-20 rounded-lg border border-[#dce8fa] px-2 py-1 text-xs font-bold"
                    @change="clampRow(row)"
                  />
                </template>
                <span v-else class="font-semibold">{{ row.quantity }} шт</span>
              </td>

              <td class="tabular-nums">
                <template v-if="procurement.status === 'draft'">
                  <input
                    v-model.number="row.warehouseQuantity"
                    type="number"
                    min="0"
                    :max="row.quantity"
                    class="w-20 rounded-lg border border-[#dce8fa] px-2 py-1 text-xs font-bold"
                    @change="clampRow(row)"
                  />
                  <div class="mt-0.5 text-[11px] text-[#7584a7]">
                    В розницу: {{ row.quantity - row.warehouseQuantity }}
                  </div>
                </template>
                <div v-else class="text-xs">
                  <div>Розн: {{ row.quantity - row.warehouseQuantity }}</div>
                  <div>Склад: {{ row.warehouseQuantity }}</div>
                </div>
              </td>

              <td class="tabular-nums">
                <template v-if="procurement.status === 'draft'">
                  <input
                    v-model.number="row.costPerUnit"
                    type="number"
                    min="0"
                    step="0.01"
                    class="w-24 rounded-lg border border-[#dce8fa] px-2 py-1 text-xs font-bold"
                    @change="clampRow(row)"
                  />
                  <div
                    v-if="row.prevCost > 0 && row.costPerUnit > row.prevCost"
                    class="mt-0.5 text-[10px] font-bold text-amber-700"
                  >
                    ↑ +{{ (row.costPerUnit - row.prevCost).toFixed(2) }}
                  </div>
                </template>
                <span v-else>{{ row.costPerUnit.toFixed(2) }} BYN</span>
              </td>

              <td class="text-right font-bold tabular-nums">
                {{ (row.quantity * row.costPerUnit).toFixed(2) }} BYN
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <p v-if="errorText" class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
        {{ errorText }}
      </p>

      <!-- Действия -->
      <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#eaf0f9]">
        <div class="flex flex-wrap gap-2">
          <button
            v-if="procurement.status === 'draft'"
            type="button"
            class="crm-ref-chip-button"
            @click="emit('edit-composition', procurement.id)"
          >
            Редактировать состав
          </button>
          <button
            v-if="procurement.status === 'completed' && procurement.expense_transaction_id"
            type="button"
            class="crm-ref-chip-button crm-ref-chip-button--danger"
            :disabled="busy"
            @click="emit('remove-payment', procurement.id)"
          >
            Удалить оплату
          </button>
          <button
            type="button"
            class="crm-ref-chip-button crm-ref-chip-button--danger"
            :disabled="busy"
            @click="emit('delete', procurement.id)"
          >
            Удалить закупку
          </button>
        </div>

        <div v-if="procurement.status === 'draft'" class="flex flex-wrap gap-2">
          <button
            type="button"
            class="crm-ref-button crm-ref-button--gray"
            :disabled="!isDirty || busy"
            data-test="v2-receiving-save-dist"
            @click="saveDistributionOnly"
          >
            {{ savingDist ? 'Сохраняем…' : 'Сохранить распределение' }}
          </button>
          <button
            type="button"
            class="crm-ref-button crm-ref-button--primary"
            :disabled="busy"
            data-test="v2-receiving-complete"
            @click="requestComplete"
          >
            {{ busy ? 'Оприходуем…' : 'Оприходовать закупку' }}
          </button>
        </div>
      </div>
    </div>
  </AdminModal>

  <StaffActorPrompt
    :open="actorPromptOpen"
    title="Оприходовать закупку"
    description="Проверьте сотрудника: после подтверждения остатки в рознице и на складе изменятся."
    :context="actorContext"
    action-label="Оприходовать закупку"
    :loading="busy"
    :error="actorError"
    :error-code="actorErrorCode"
    @close="actorPromptOpen = false"
    @confirm="confirmActorComplete"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import AdminModal from "@/components/AdminModal.vue";
import StaffActorPrompt from "@/components/admin/staff/StaffActorPrompt.vue";
import { useCrmStore, type Procurement } from "@/stores/crm";

interface EditableReceivingRow {
  id: string;
  productId: string;
  variantId: string | null;
  title: string;
  groupName: string | null;
  productImage: string | null;
  liveRetail: number;
  liveWarehouse: number;
  prevCost: number;
  quantity: number;
  warehouseQuantity: number;
  costPerUnit: number;
  origQuantity: number;
  origWarehouseQuantity: number;
  origCostPerUnit: number;
  checked: boolean;
}

const props = defineProps<{
  isOpen: boolean;
  procurement: Procurement | null;
  loading: boolean;
}>();

const emit = defineEmits<{
  (e: "close"): void;
  (e: "completed"): void;
  (e: "updated"): void;
  (e: "edit-composition", id: string): void;
  (e: "delete", id: string): void;
  (e: "remove-payment", id: string): void;
}>();

const crmStore = useCrmStore();
const { staffTrackingEnabled } = storeToRefs(crmStore);

const editableItems = ref<EditableReceivingRow[]>([]);
const targetRetailStock = ref(3);
const searchQuery = ref("");
const onlyUnchecked = ref(false);
const savingDist = ref(false);
const completing = ref(false);
const errorText = ref("");

const actorPromptOpen = ref(false);
const actorError = ref("");
const actorErrorCode = ref("");

function checkedStorageKey(id: string) {
  return `crm_procurement_v2_receiving:${id}`;
}

function loadCheckedSet(id: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(checkedStorageKey(id));
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function saveCheckedSet(id: string) {
  if (typeof window === "undefined") return;
  try {
    const ids = editableItems.value.filter((r) => r.checked).map((r) => r.id);
    window.localStorage.setItem(checkedStorageKey(id), JSON.stringify(ids));
  } catch {
    // ignore
  }
}

watch(
  () => props.procurement,
  (p) => {
    errorText.value = "";
    searchQuery.value = "";
    onlyUnchecked.value = false;
    if (!p?.items) {
      editableItems.value = [];
      return;
    }
    const checked = loadCheckedSet(p.id);
    editableItems.value = p.items.map((item) => {
      const liveRetail = item.variant_id
        ? Number(item.variant_stock ?? 0)
        : Number(item.stock ?? 0);
      const liveWarehouse = item.variant_id
        ? Number(item.variant_warehouse_stock ?? 0)
        : Number(item.warehouse_stock ?? 0);
      const qty = Number(item.quantity || 1);
      const whQty = Number(item.warehouse_quantity || 0);
      const cost = Number(item.cost_per_unit || 0);
      return {
        id: item.id,
        productId: item.product_id,
        variantId: item.variant_id || null,
        title: item.product_title || "Товар",
        groupName: item.group_name || null,
        productImage: item.product_image || null,
        liveRetail,
        liveWarehouse,
        prevCost: Number(item.product_cost_price || 0),
        quantity: qty,
        warehouseQuantity: whQty,
        costPerUnit: cost,
        origQuantity: qty,
        origWarehouseQuantity: whQty,
        origCostPerUnit: cost,
        checked: checked.has(item.id),
      };
    });
  },
  { immediate: true },
);

const busy = computed(() => savingDist.value || completing.value);
const isDirty = computed(() =>
  editableItems.value.some(
    (r) =>
      r.quantity !== r.origQuantity
      || r.warehouseQuantity !== r.origWarehouseQuantity
      || r.costPerUnit !== r.origCostPerUnit,
  ),
);

const totalQty = computed(() => editableItems.value.reduce((s, r) => s + r.quantity, 0));
const totalWarehouseQty = computed(() => editableItems.value.reduce((s, r) => s + r.warehouseQuantity, 0));
const totalRetailQty = computed(() => totalQty.value - totalWarehouseQty.value);
const totalAmount = computed(() => editableItems.value.reduce((s, r) => s + r.quantity * r.costPerUnit, 0));
const checkedCount = computed(() => editableItems.value.filter((r) => r.checked).length);

const visibleRows = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return editableItems.value.filter((r) => {
    if (onlyUnchecked.value && r.checked) return false;
    if (!q) return true;
    return r.title.toLowerCase().includes(q) || (r.groupName || "").toLowerCase().includes(q);
  });
});

const actorContext = computed(() => {
  if (!props.procurement) return "";
  return [
    `Закупка #${props.procurement.procurement_number}`,
    props.procurement.supplier_name || "Без поставщика",
    `${totalQty.value} шт (${totalRetailQty.value} в розницу, ${totalWarehouseQty.value} на склад) · ${totalAmount.value.toFixed(2)} BYN`,
  ].join("\n");
});

function clampRow(row: EditableReceivingRow) {
  if (!Number.isFinite(row.quantity) || row.quantity < 1) row.quantity = 1;
  row.quantity = Math.floor(row.quantity);
  if (!Number.isFinite(row.warehouseQuantity) || row.warehouseQuantity < 0) row.warehouseQuantity = 0;
  row.warehouseQuantity = Math.min(row.quantity, Math.floor(row.warehouseQuantity));
  if (!Number.isFinite(row.costPerUnit) || row.costPerUnit < 0) row.costPerUnit = 0;
}

function toggleChecked(id: string) {
  const row = editableItems.value.find((r) => r.id === id);
  if (!row || !props.procurement) return;
  row.checked = !row.checked;
  saveCheckedSet(props.procurement.id);
}

function applySmartDistribution() {
  const target = Math.max(0, Math.floor(Number(targetRetailStock.value || 0)));
  for (const row of editableItems.value) {
    row.warehouseQuantity = Math.min(
      row.quantity,
      Math.max(0, row.liveRetail + row.quantity - target),
    );
  }
}

function setAllWarehouse(value: number) {
  for (const row of editableItems.value) {
    row.warehouseQuantity = Math.min(row.quantity, Math.max(0, value));
  }
}

async function persistChangesIfDirty(): Promise<boolean> {
  if (!props.procurement || !isDirty.value) return true;
  savingDist.value = true;
  errorText.value = "";
  try {
    await crmStore.updateProcurement(props.procurement.id, {
      items: editableItems.value.map((r) => ({
        product_id: r.productId,
        variant_id: r.variantId || undefined,
        quantity: r.quantity,
        warehouse_quantity: r.warehouseQuantity,
        cost_per_unit: r.costPerUnit,
      })),
    });
    for (const r of editableItems.value) {
      r.origQuantity = r.quantity;
      r.origWarehouseQuantity = r.warehouseQuantity;
      r.origCostPerUnit = r.costPerUnit;
    }
    return true;
  } catch (err: any) {
    errorText.value = err?.message || "Не удалось сохранить распределение";
    return false;
  } finally {
    savingDist.value = false;
  }
}

async function saveDistributionOnly() {
  const ok = await persistChangesIfDirty();
  if (ok) emit("updated");
}

async function requestComplete() {
  if (!props.procurement || busy.value) return;
  const saved = await persistChangesIfDirty();
  if (!saved) return;

  if (staffTrackingEnabled.value) {
    actorError.value = "";
    actorErrorCode.value = "";
    actorPromptOpen.value = true;
    return;
  }
  await runComplete({});
}

async function confirmActorComplete(actor: { employeeId: string; pin: string }) {
  await runComplete({
    actor_employee_id: actor.employeeId,
    actor_pin: actor.pin,
  });
}

async function runComplete(actor: { actor_employee_id?: string; actor_pin?: string }) {
  if (!props.procurement) return;
  completing.value = true;
  errorText.value = "";
  actorError.value = "";
  try {
    await crmStore.completeProcurement(props.procurement.id, actor);
    try {
      window.localStorage.removeItem(checkedStorageKey(props.procurement.id));
    } catch {
      // ignore
    }
    actorPromptOpen.value = false;
    emit("completed");
  } catch (err: any) {
    const msg = err?.message || "Не удалось оприходовать закупку";
    if (actorPromptOpen.value) {
      actorError.value = msg;
      actorErrorCode.value = err?.code || "";
    } else {
      errorText.value = msg;
    }
  } finally {
    completing.value = false;
  }
}
</script>

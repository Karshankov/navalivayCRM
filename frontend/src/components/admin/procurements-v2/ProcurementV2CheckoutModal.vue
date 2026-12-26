<template>
  <AdminModal
    v-if="isOpen && !actorPromptOpen && !showAddLineup && !showQuickProduct"
    :isOpen="true"
    :title="editingProcurement ? `Редактирование #${editingProcurement.procurement_number}` : 'Документ закупки по накладной'"
    description="Укажите поставщика, позиции, закупочные цены и сколько отправить на склад."
    size="wide"
    :showActions="false"
    :persistent="true"
    @close="emit('close')"
    @cancel="emit('close')"
  >
    <div class="space-y-4">
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block">
          <span class="mb-1 block text-xs font-bold uppercase tracking-wider text-[#5d7099]">Поставщик</span>
          <input
            v-model="supplierName"
            type="text"
            list="v2-checkout-suppliers"
            placeholder="Например, 1vape"
            class="crm-ref-input !py-2.5"
          />
          <datalist id="v2-checkout-suppliers">
            <option v-for="sup in suppliers" :key="sup" :value="sup" />
          </datalist>
        </label>
        <label class="block">
          <span class="mb-1 block text-xs font-bold uppercase tracking-wider text-[#5d7099]">Комментарий / накладная</span>
          <input
            v-model="notes"
            type="text"
            placeholder="Номер накладной, условия"
            class="crm-ref-input !py-2.5"
          />
        </label>
      </div>

      <!-- Поиск и быстрое добавление -->
      <div class="rounded-2xl border border-[#eaf0f9] bg-[#fbfdff] p-3.5 space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-bold uppercase tracking-wider text-[#5d7099]">Добавить позиции</span>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="crm-ref-chip-button" @click="showAddLineup = true">
              + Всю линейку
            </button>
            <button type="button" class="crm-ref-chip-button" @click="openQuickProduct">
              + Новый товар
            </button>
          </div>
        </div>

        <input
          v-model="productSearch"
          type="search"
          placeholder="Поиск по названию или вкусу (от 2 символов)…"
          class="crm-ref-input !py-2 text-xs"
        />

        <div
          v-if="productResults.length || searching"
          class="max-h-48 overflow-y-auto rounded-xl border border-[#eaf0f9] bg-white divide-y divide-[#eaf0f9]"
        >
          <div v-if="searching" class="py-4 text-center text-xs text-[#7584a7]">Поиск…</div>
          <div
            v-for="prod in productResults"
            :key="prod.id"
            class="flex items-center justify-between gap-3 px-3 py-2 text-xs"
          >
            <div class="min-w-0">
              <div class="truncate font-bold text-[#081b4b]">{{ prod.title }}</div>
              <div class="text-[11px] text-[#7584a7]">
                <span v-if="prod.groupName" class="text-[#1759ed] font-semibold">{{ prod.groupName }} · </span>
                Розн: {{ prod.stock }} · Склад: {{ Number(prod.warehouseStock || 0) }} · Себест: {{ prod.costPrice.toFixed(2) }}
              </div>
            </div>
            <button
              type="button"
              class="crm-ref-chip-button crm-ref-chip-button--primary"
              @click="addProduct(prod)"
            >
              + Добавить
            </button>
          </div>
        </div>
      </div>

      <!-- Умное распределение и таблица позиций -->
      <div v-if="rows.length" class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dce8fa] bg-[#f7fbff] px-3.5 py-2.5">
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span class="font-bold text-[#081b4b]">Распределение:</span>
          <span>довести розницу до</span>
          <input
            v-model.number="targetRetail"
            type="number"
            min="0"
            class="w-14 rounded-lg border border-[#dce8fa] bg-white px-2 py-1 text-center font-bold"
          />
          <button type="button" class="crm-ref-chip-button" @click="applySmartWarehouse">
            Остальное → на склад
          </button>
          <button type="button" class="crm-ref-chip-button" @click="setAllWarehouse(0)">
            Всё в розницу
          </button>
        </div>
      </div>

      <div class="max-h-[40vh] overflow-auto rounded-2xl border border-[#eaf0f9]">
        <table class="crm-ref-table min-w-[760px]">
          <thead>
            <tr>
              <th>Товар</th>
              <th>Остаток</th>
              <th>Кол-во</th>
              <th>На склад</th>
              <th>Цена закупки</th>
              <th class="text-right">Сумма</th>
              <th></th>
            </tr>
          </thead>
          <tbody v-if="rows.length">
            <tr v-for="row in rows" :key="row.key">
              <td>
                <div class="font-semibold text-[#081b4b]">{{ row.label }}</div>
                <div v-if="row.groupName" class="text-[11px] font-semibold text-[#1759ed]">{{ row.groupName }}</div>
                <div v-if="row.priceRub > 0" class="text-[11px] text-[#7584a7]">
                  Розн: {{ row.priceRub }} BYN · маржа {{ marginPct(row) }}%
                </div>
              </td>
              <td class="text-xs tabular-nums">
                <div>Розн: {{ row.retailStock }}</div>
                <div>Склад: {{ row.warehouseStock }}</div>
              </td>
              <td>
                <input
                  v-model.number="row.quantity"
                  type="number"
                  min="1"
                  class="w-20 rounded-lg border border-[#dce8fa] px-2 py-1 text-xs font-bold"
                  @change="clampRow(row)"
                />
              </td>
              <td>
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
              </td>
              <td>
                <input
                  v-model.number="row.costPerUnit"
                  type="number"
                  min="0"
                  step="0.01"
                  class="w-24 rounded-lg border border-[#dce8fa] px-2 py-1 text-xs font-bold"
                  @change="clampRow(row)"
                />
                <div
                  v-if="row.costPrice > 0 && row.costPerUnit > row.costPrice"
                  class="mt-0.5 text-[10px] font-bold text-amber-700"
                >
                  ↑ +{{ (row.costPerUnit - row.costPrice).toFixed(2) }} ({{ Math.round(((row.costPerUnit - row.costPrice) / row.costPrice) * 100) }}%)
                </div>
              </td>
              <td class="text-right font-bold tabular-nums">
                {{ (row.quantity * row.costPerUnit).toFixed(2) }} BYN
              </td>
              <td class="text-right">
                <button
                  type="button"
                  class="crm-ref-chip-button crm-ref-chip-button--danger"
                  @click="removeRow(row.key)"
                >
                  ✕
                </button>
              </td>
            </tr>
          </tbody>
          <tbody v-else>
            <tr>
              <td colspan="7" class="py-10 text-center text-sm text-[#7584a7]">
                Добавьте товары из поиска выше или соберите список в мониторинге
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <p v-if="errorText" class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
        {{ errorText }}
      </p>

      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-[#eaf0f9] pt-3">
        <div class="text-sm font-bold text-[#081b4b] tabular-nums">
          {{ rows.length }} поз. · {{ totalQty }} шт (склад {{ totalWarehouseQty }}) · {{ totalAmount.toFixed(2) }} BYN
        </div>
        <div class="flex gap-2">
          <button type="button" class="crm-ref-button crm-ref-button--gray" :disabled="saving" @click="emit('close')">
            Отмена
          </button>
          <button
            type="button"
            class="crm-ref-button crm-ref-button--primary"
            :disabled="!rows.length || saving"
            data-test="v2-checkout-submit"
            @click="requestSave"
          >
            {{ saving ? 'Сохраняем…' : editingProcurement ? 'Сохранить изменения' : 'Создать черновик закупки' }}
          </button>
        </div>
      </div>
    </div>
  </AdminModal>

  <AddLineupModal
    ref="addLineupRef"
    :isOpen="showAddLineup"
    @close="showAddLineup = false"
    @confirm="onAddLineupConfirm"
  />

  <AdminModal
    v-if="showQuickProduct"
    :isOpen="true"
    title="Быстрое создание товара"
    description="Создаст товар и сразу добавит в документ закупки."
    size="md"
    :showActions="false"
    :persistent="true"
    @close="showQuickProduct = false"
    @cancel="showQuickProduct = false"
  >
    <form class="space-y-3" @submit.prevent="submitQuickProduct">
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block">
          <span class="mb-1 block text-xs font-bold text-[#5d7099]">Категория</span>
          <select v-model="quickForm.categoryId" class="crm-ref-select" required>
            <option value="" disabled>Выберите</option>
            <option v-for="c in adminCategories" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
        </label>
        <label class="block">
          <span class="mb-1 block text-xs font-bold text-[#5d7099]">Линейка</span>
          <select v-model="quickForm.groupId" class="crm-ref-select" :disabled="!quickForm.categoryId">
            <option value="">Без линейки</option>
            <option v-for="g in quickGroups" :key="g.id" :value="g.id">{{ g.name }}</option>
          </select>
        </label>
      </div>
      <label class="block">
        <span class="mb-1 block text-xs font-bold text-[#5d7099]">Название вкуса / товара</span>
        <input v-model.trim="quickForm.title" type="text" class="crm-ref-input" required placeholder="Например, Арбуз-лёд" />
      </label>
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block">
          <span class="mb-1 block text-xs font-bold text-[#5d7099]">Розничная цена, BYN</span>
          <input v-model.number="quickForm.priceRub" type="number" min="1" step="1" class="crm-ref-input" required />
        </label>
        <label class="block">
          <span class="mb-1 block text-xs font-bold text-[#5d7099]">Себестоимость, BYN</span>
          <input v-model.number="quickForm.costPrice" type="number" min="0" step="0.01" class="crm-ref-input" />
        </label>
      </div>
      <p v-if="quickError" class="text-xs font-semibold text-rose-600">{{ quickError }}</p>
      <div class="flex gap-2 pt-2">
        <button type="submit" class="crm-ref-button crm-ref-button--primary flex-1" :disabled="quickSaving">
          {{ quickSaving ? 'Создаём…' : 'Создать и добавить' }}
        </button>
        <button type="button" class="crm-ref-button crm-ref-button--gray flex-1" @click="showQuickProduct = false">
          Отмена
        </button>
      </div>
    </form>
  </AdminModal>

  <StaffActorPrompt
    :open="actorPromptOpen"
    title="Создать черновик закупки"
    description="Подтвердите сотрудника, который оформляет накладную."
    :context="actorContext"
    action-label="Создать закупку"
    :loading="saving"
    :error="actorError"
    :error-code="actorErrorCode"
    @close="actorPromptOpen = false"
    @confirm="confirmActorCreate"
  />
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import AdminModal from "@/components/AdminModal.vue";
import AddLineupModal from "@/components/admin/crm/AddLineupModal.vue";
import StaffActorPrompt from "@/components/admin/staff/StaffActorPrompt.vue";
import {
  useCrmStore,
  type CrmGroupSummary,
  type CrmProductSummary,
  type Procurement,
} from "@/stores/crm";
import { useAdminStore } from "@/stores/admin";
import type { ProcurementV2CartItem } from "@/composables/useProcurementV2Cart";

interface CheckoutRow {
  key: string;
  productId: string;
  variantId: string | null;
  label: string;
  groupName: string | null;
  retailStock: number;
  warehouseStock: number;
  priceRub: number;
  costPrice: number;
  quantity: number;
  warehouseQuantity: number;
  costPerUnit: number;
}

const props = defineProps<{
  isOpen: boolean;
  initialCartItems?: ProcurementV2CartItem[];
  editingProcurement?: Procurement | null;
  suppliers: string[];
}>();

const emit = defineEmits<{
  (e: "close"): void;
  (e: "saved", info: { id: string; fromCart: boolean }): void;
}>();

const crmStore = useCrmStore();
const adminStore = useAdminStore();
const { staffTrackingEnabled } = storeToRefs(crmStore);

const supplierName = ref("");
const notes = ref("");
const rows = ref<CheckoutRow[]>([]);
const targetRetail = ref(3);
const saving = ref(false);
const errorText = ref("");
const openedFromCart = ref(false);

const productSearch = ref("");
const productResults = ref<CrmProductSummary[]>([]);
const searching = ref(false);
let searchTimer: ReturnType<typeof setTimeout> | null = null;

const showAddLineup = ref(false);
const addLineupRef = ref<{ settle: (error?: string) => void } | null>(null);

const showQuickProduct = ref(false);
const quickSaving = ref(false);
const quickError = ref("");
const quickForm = reactive({
  categoryId: "",
  groupId: "",
  title: "",
  priceRub: 0,
  costPrice: 0,
});

const actorPromptOpen = ref(false);
const actorError = ref("");
const actorErrorCode = ref("");

const adminCategories = computed(() => adminStore.categories || []);
const quickGroups = computed(() =>
  quickForm.categoryId
    ? (adminStore.categoryGroups || []).filter((g) => g.categoryId === quickForm.categoryId)
    : [],
);

watch(
  () => quickForm.categoryId,
  async (cid) => {
    quickForm.groupId = "";
    if (cid) {
      await adminStore.fetchCategoryGroups(cid).catch(() => {});
    }
  },
);

watch(
  () => [props.isOpen, props.editingProcurement, props.initialCartItems] as const,
  ([open, editing, cartItems]) => {
    if (!open) return;
    errorText.value = "";
    productSearch.value = "";
    productResults.value = [];

    if (editing) {
      openedFromCart.value = false;
      supplierName.value = editing.supplier_name || "";
      notes.value = editing.notes || "";
      rows.value = (editing.items || []).map((item) => ({
        key: item.variant_id ? `${item.product_id}:${item.variant_id}` : item.product_id,
        productId: item.product_id,
        variantId: item.variant_id || null,
        label: item.product_title || "Товар",
        groupName: item.group_name || null,
        retailStock: item.variant_id ? Number(item.variant_stock || 0) : Number(item.stock || 0),
        warehouseStock: item.variant_id
          ? Number(item.variant_warehouse_stock || 0)
          : Number(item.warehouse_stock || 0),
        priceRub: 0,
        costPrice: Number(item.product_cost_price || 0),
        quantity: Number(item.quantity || 1),
        warehouseQuantity: Number(item.warehouse_quantity || 0),
        costPerUnit: Number(item.cost_per_unit || 0),
      }));
    } else if (cartItems?.length) {
      openedFromCart.value = true;
      supplierName.value = "";
      notes.value = "";
      rows.value = cartItems.map((c) => ({
        key: c.key,
        productId: c.productId,
        variantId: c.variantId,
        label: c.label,
        groupName: c.groupName,
        retailStock: c.retailStock,
        warehouseStock: c.warehouseStock,
        priceRub: c.priceRub,
        costPrice: c.costPrice,
        quantity: c.quantity,
        warehouseQuantity: c.warehouseQuantity,
        costPerUnit: c.costPerUnit,
      }));
    } else {
      openedFromCart.value = false;
      supplierName.value = "";
      notes.value = "";
      rows.value = [];
    }
  },
  { immediate: true },
);

watch(productSearch, (q) => {
  if (searchTimer) clearTimeout(searchTimer);
  const trimmed = q.trim();
  if (trimmed.length < 2) {
    productResults.value = [];
    searching.value = false;
    return;
  }
  searchTimer = setTimeout(async () => {
    searching.value = true;
    try {
      productResults.value = await crmStore.searchCrmProducts({ search: trimmed, limit: 30 });
    } catch {
      productResults.value = [];
    } finally {
      searching.value = false;
    }
  }, 250);
});

const totalQty = computed(() => rows.value.reduce((s, r) => s + r.quantity, 0));
const totalWarehouseQty = computed(() => rows.value.reduce((s, r) => s + r.warehouseQuantity, 0));
const totalAmount = computed(() => rows.value.reduce((s, r) => s + r.quantity * r.costPerUnit, 0));

const actorContext = computed(() =>
  [
    supplierName.value.trim() || "Без поставщика",
    `${rows.value.length} поз. · ${totalQty.value} шт · ${totalAmount.value.toFixed(2)} BYN`,
  ].join("\n"),
);

function marginPct(row: CheckoutRow) {
  if (!row.priceRub || row.costPerUnit <= 0) return 0;
  return Math.round(((row.priceRub - row.costPerUnit) / row.priceRub) * 100);
}

function addProduct(prod: CrmProductSummary, customQty = 1, customCost?: number) {
  const key = prod.isVariant ? `${prod.productId}:${prod.id}` : prod.id;
  const existing = rows.value.find((r) => r.key === key);
  if (existing) {
    existing.quantity += customQty;
    return;
  }
  rows.value.push({
    key,
    productId: prod.productId || prod.id,
    variantId: prod.isVariant ? prod.id : null,
    label: prod.variantName ? `${prod.title} · ${prod.variantName}` : prod.title,
    groupName: prod.groupName || null,
    retailStock: prod.stock,
    warehouseStock: Number(prod.warehouseStock || 0),
    priceRub: prod.priceRub,
    costPrice: prod.costPrice,
    quantity: customQty,
    warehouseQuantity: 0,
    costPerUnit: customCost ?? (prod.costPrice > 0 ? prod.costPrice : 0),
  });
}

function removeRow(key: string) {
  rows.value = rows.value.filter((r) => r.key !== key);
}

function clampRow(row: CheckoutRow) {
  if (!Number.isFinite(row.quantity) || row.quantity < 1) row.quantity = 1;
  row.quantity = Math.floor(row.quantity);
  if (!Number.isFinite(row.warehouseQuantity) || row.warehouseQuantity < 0) row.warehouseQuantity = 0;
  row.warehouseQuantity = Math.min(row.quantity, Math.floor(row.warehouseQuantity));
  if (!Number.isFinite(row.costPerUnit) || row.costPerUnit < 0) row.costPerUnit = 0;
}

function applySmartWarehouse() {
  const target = Math.max(0, Math.floor(Number(targetRetail.value || 0)));
  for (const row of rows.value) {
    row.warehouseQuantity = Math.min(
      row.quantity,
      Math.max(0, row.retailStock + row.quantity - target),
    );
  }
}

function setAllWarehouse(value: number) {
  for (const row of rows.value) {
    row.warehouseQuantity = Math.min(row.quantity, Math.max(0, value));
  }
}

async function onAddLineupConfirm({
  group,
  quantity,
  costPerUnit,
}: {
  group: CrmGroupSummary;
  quantity: number;
  costPerUnit: number;
}) {
  try {
    const items = await crmStore.searchCrmProducts({ groupId: group.id, limit: 200 });
    for (const item of items) {
      addProduct(item, quantity, costPerUnit);
    }
    addLineupRef.value?.settle();
    showAddLineup.value = false;
  } catch (err: any) {
    addLineupRef.value?.settle(err?.message || "Не удалось загрузить линейку");
  }
}

async function openQuickProduct() {
  if (!adminStore.categories.length) {
    await adminStore.fetchCategories().catch(() => {});
  }
  quickForm.categoryId = adminStore.categories[0]?.id || "";
  quickForm.groupId = "";
  quickForm.title = "";
  quickForm.priceRub = 0;
  quickForm.costPrice = 0;
  quickError.value = "";
  showQuickProduct.value = true;
}

async function submitQuickProduct() {
  if (quickSaving.value) return;
  quickSaving.value = true;
  quickError.value = "";
  try {
    const created = await adminStore.createProduct({
      categoryId: quickForm.categoryId,
      groupId: quickForm.groupId || null,
      title: quickForm.title,
      priceRub: Math.round(quickForm.priceRub),
      description: "",
      images: [],
      links: [],
      strength: null,
      costPrice: Number(quickForm.costPrice || 0),
      stock: 0,
      minStock: 0,
      useCategoryImage: true,
    });
    rows.value.push({
      key: created.id,
      productId: created.id,
      variantId: null,
      label: created.title || quickForm.title,
      groupName: null,
      retailStock: 0,
      warehouseStock: 0,
      priceRub: Number(created.priceRub || quickForm.priceRub),
      costPrice: Number(created.costPrice || quickForm.costPrice),
      quantity: 1,
      warehouseQuantity: 0,
      costPerUnit: Number(created.costPrice || quickForm.costPrice),
    });
    showQuickProduct.value = false;
  } catch (err: any) {
    quickError.value = err?.message || "Не удалось создать товар";
  } finally {
    quickSaving.value = false;
  }
}

async function requestSave() {
  if (!rows.value.length || saving.value) return;
  errorText.value = "";
  if (props.editingProcurement) {
    await executeSave({});
    return;
  }
  if (staffTrackingEnabled.value) {
    actorError.value = "";
    actorErrorCode.value = "";
    actorPromptOpen.value = true;
    return;
  }
  await executeSave({});
}

async function confirmActorCreate(actor: { employeeId: string; pin: string }) {
  await executeSave({
    actor_employee_id: actor.employeeId,
    actor_pin: actor.pin,
  });
}

async function executeSave(actor: { actor_employee_id?: string; actor_pin?: string }) {
  saving.value = true;
  errorText.value = "";
  actorError.value = "";
  const payloadItems = rows.value.map((r) => ({
    product_id: r.productId,
    variant_id: r.variantId || undefined,
    quantity: r.quantity,
    warehouse_quantity: r.warehouseQuantity,
    cost_per_unit: r.costPerUnit,
  }));

  try {
    let savedId = "";
    if (props.editingProcurement) {
      const updated = await crmStore.updateProcurement(props.editingProcurement.id, {
        supplier_name: supplierName.value.trim() || undefined,
        notes: notes.value.trim() || undefined,
        items: payloadItems,
      });
      savedId = updated.id;
    } else {
      const created = await crmStore.createProcurement({
        supplier_name: supplierName.value.trim() || undefined,
        notes: notes.value.trim() || undefined,
        items: payloadItems,
        ...actor,
      });
      savedId = created.id;
    }
    actorPromptOpen.value = false;
    emit("saved", { id: savedId, fromCart: openedFromCart.value });
  } catch (err: any) {
    const msg = err?.message || "Не удалось сохранить закупку";
    if (actorPromptOpen.value) {
      actorError.value = msg;
      actorErrorCode.value = err?.code || "";
    } else {
      errorText.value = msg;
    }
  } finally {
    saving.value = false;
  }
}
</script>

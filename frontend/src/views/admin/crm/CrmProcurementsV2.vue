<template>
  <div class="crm-ref min-h-screen px-4 py-4 sm:px-6">
    <div class="mx-auto w-full max-w-[1440px] space-y-3">
      <!-- Лицензионный ключ -->
      <div v-if="!profitUnlocked" class="crm-ref-gate-wrap" data-test="v2-license-gate">
        <div class="crm-ref-gate">
          <div class="crm-ref-gate-icon">
            <LockClosedIcon />
          </div>
          <h1 class="crm-ref-gate-title">Закупки 2.0</h1>
          <p class="crm-ref-gate-text">
            Введите лицензионный ключ, чтобы открыть остатки, зоны закупок и накладные.
          </p>
          <form class="crm-ref-gate-form" autocomplete="on" @submit.prevent="submitPassword">
            <label for="v2-profit-password">Лицензионный ключ</label>
            <CrmProfitPasswordField
              id="v2-profit-password"
              v-model="passwordInput"
              :password-error="passwordError"
              :verifying-password="verifyingProfitAccess"
              input-class="crm-ref-input"
            />
            <div class="crm-ref-gate-actions">
              <button
                type="submit"
                class="crm-ref-button crm-ref-button--primary"
                :disabled="verifyingProfitAccess"
                data-test="v2-license-submit"
              >
                {{ verifyingProfitAccess ? 'Проверяем…' : 'Открыть' }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- Разблокировано -->
      <template v-else>
        <!-- Компактная 1-строчная шапка -->
        <header class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-4">
            <h1 class="text-2xl font-bold tracking-tight text-[#081b4b]">Закупки 2.0</h1>

            <div class="crm-ref-segment">
              <button
                type="button"
                :class="activeTab === 'stock' ? 'is-active' : ''"
                data-test="v2-tab-stock"
                @click="activeTab = 'stock'"
              >
                Остатки
              </button>
              <button
                type="button"
                :class="activeTab === 'history' ? 'is-active' : ''"
                data-test="v2-tab-history"
                @click="activeTab = 'history'"
              >
                Закупки
                <span
                  v-if="draftProcurementsCount > 0"
                  class="ml-1.5 inline-flex rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-800"
                >
                  {{ draftProcurementsCount }}
                </span>
              </button>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="crm-ref-button crm-ref-button--gray !py-2.5 text-xs"
              data-test="v2-open-transfers"
              @click="openTransfersList"
            >
              <span>Перемещения</span>
              <span
                v-if="overview?.summary.draftTransfersCount"
                class="crm-ref-counter crm-ref-counter--accent !py-0.5 !px-1.5"
              >
                {{ overview.summary.draftTransfersCount }}
              </span>
            </button>

            <button
              type="button"
              class="crm-ref-button crm-ref-button--primary !py-2.5 text-xs"
              data-test="v2-new-invoice-btn"
              @click="openBlankCheckout"
            >
              + Новая закупка
            </button>

            <button
              type="button"
              class="crm-ref-button crm-ref-button--gray !p-2.5"
              title="Настройки расчёта зон"
              aria-label="Настройки расчёта зон"
              data-test="v2-open-settings"
              @click="showSettingsModal = true"
            >
              <Cog6ToothIcon class="h-4 w-4" />
            </button>
          </div>
        </header>

        <!-- Toast -->
        <div
          v-if="toastMessage"
          class="rounded-xl border px-4 py-2 text-xs font-semibold shadow-sm"
          :class="toastKind === 'error'
            ? 'border-rose-200 bg-rose-50 text-rose-700'
            : 'border-emerald-200 bg-emerald-50 text-emerald-800'"
          role="status"
        >
          {{ toastMessage }}
        </div>

        <!-- Загрузка -->
        <div v-if="procurementV2Loading && !overview" class="crm-ref-card py-20 text-center text-sm text-[#7584a7]">
          Загружаем остатки и зоны…
        </div>

        <!-- Ошибка -->
        <div v-else-if="overviewError && !overview" class="crm-ref-card p-8 text-center space-y-3">
          <p class="text-sm font-semibold text-rose-600">{{ overviewError }}</p>
          <button type="button" class="crm-ref-button crm-ref-button--primary" @click="refreshAll">
            Повторить
          </button>
        </div>

        <!-- Вкладка 1: Полноэкранный Split-рабочий стол -->
        <template v-else-if="activeTab === 'stock' && overview">
          <div class="flex h-[calc(100vh-112px)] min-h-[560px] overflow-hidden rounded-[19px] border border-[#eaf0f9] bg-white shadow-[0_12px_35px_#20386908]">
            <ProcurementV2LineupList
              :class="mobileDetailOpen ? 'hidden lg:flex' : 'flex'"
              :groups="filteredStockGroups"
              :total-control="overview.totalControl"
              :summary="overview.summary"
              :categories="overview.categories"
              v-model:zone-filter="zoneFilter"
              v-model:transfer-only="transferOnly"
              v-model:archived-mode="archivedMode"
              :archived-count="archivedGroups.length"
              v-model:search-query="searchQuery"
              v-model:category-filter="categoryFilter"
              :selected-group-id="selectedGroupId"
              :bulk-busy="bulkBusy"
              @select="selectGroup"
              @bulk-transfer="openBulkWarehouseTransfer"
              @discontinue-one="discontinueSingleGroup"
              @discontinue-dormant="discontinueDormantGroups"
              @restore-one="restoreGroup"
            />

            <div
              :class="[
                mobileDetailOpen
                  ? 'fixed inset-0 z-40 flex bg-white lg:static lg:z-auto lg:flex-1 lg:min-w-0'
                  : 'hidden lg:flex lg:flex-1 lg:min-w-0'
              ]"
            >
              <ProcurementV2LineupDetail
                :group="selectedGroup"
                :items="selectedItems"
                :loading-items="loadingItems"
                :items-error="itemsError"
                :cover-image="selectedGroup ? coverImages[selectedGroup.id] : undefined"
                :sales-window-days="overview.settings.salesWindowDays"
                :saving-meta="savingMeta"
                :get-cart-qty="cart.getQty"
                @close-mobile="mobileDetailOpen = false"
                @update-group="handleUpdateGroup"
                @transfer-group="openGroupWarehouseTransfer"
                @transfer-item="openItemWarehouseTransfer"
                @increment-cart="onIncrementCart"
                @decrement-cart="cart.decrementItem"
                @set-cart-qty="onSetCartQty"
                @auto-plan="onAutoPlan"
              />
            </div>
          </div>

          <ProcurementV2CartBar
            :item-count="cart.itemCount.value"
            :total-quantity="cart.totalQuantity.value"
            :estimated-amount="cart.estimatedAmount.value"
            :liquid-cash-balance="overview.cashBudget.totalLiquidBalance"
            @clear="cart.clearCart"
            @copy-telegram="copyCartForTelegram"
            @create-invoice="openCheckoutFromCart"
          />
        </template>

        <!-- Вкладка 2: Закупки и приёмка -->
        <ProcurementV2HistoryTab
          v-else-if="activeTab === 'history'"
          :procurements="procurements"
          :loading="loadingProcurements"
          :search-query="historySearchQuery"
          @open-details="openReceivingModal"
          @edit="openEditCheckout"
          @delete="handleDeleteProcurement"
        />

        <datalist id="v2-suppliers-datalist">
          <option v-for="sup in overview?.suppliers || []" :key="sup" :value="sup" />
        </datalist>
      </template>
    </div>

    <!-- Модалка настроек зон -->
    <ProcurementV2SettingsModal
      v-if="overview"
      :is-open="showSettingsModal"
      :settings="overview.settings"
      :saving="savingSettings"
      @close="showSettingsModal = false"
      @save="handleSaveSettings"
    />

    <!-- Модалка создания / редактирования документа закупки -->
    <ProcurementV2CheckoutModal
      :is-open="showCheckoutModal"
      :initial-cart-items="checkoutCartItems"
      :editing-procurement="editingProcurement"
      :suppliers="overview?.suppliers || []"
      @close="closeCheckoutModal"
      @saved="handleProcurementSaved"
    />

    <!-- Модалка приёмки черновика / деталей завершённой закупки -->
    <ProcurementV2ReceivingModal
      :is-open="showReceivingModal"
      :procurement="receivingProcurement"
      :loading="loadingReceiving"
      @close="closeReceivingModal"
      @updated="handleReceivingUpdated"
      @completed="handleReceivingCompleted"
      @edit-composition="switchReceivingToEdit"
      @delete="handleDeleteProcurement"
      @remove-payment="handleRemovePayment"
    />

    <!-- Модалка перемещений -->
    <AdminStockTransferModal
      :is-open="showTransferModal"
      :initial-source="transferInitialSource"
      :initial-items="transferInitialItems"
      :open-in-create="transferOpenInCreate"
      @close="closeTransferModal"
      @saved="handleTransferChanged"
      @completed="handleTransferChanged"
      @cancelled="handleTransferChanged"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import { Cog6ToothIcon, LockClosedIcon } from "@heroicons/vue/24/outline";
import "@/styles/crm-reference-page.css";
import {
  useCrmStore,
  type Procurement,
  type ProcurementV2Group,
  type ProcurementV2Item,
  type ProcurementV2Settings,
  type ProcurementV2Zone,
} from "@/stores/crm";
import CrmProfitPasswordField from "@/components/crm/CrmProfitPasswordField.vue";
import AdminStockTransferModal from "@/components/admin/AdminStockTransferModal.vue";
import ProcurementV2LineupList from "@/components/admin/procurements-v2/ProcurementV2LineupList.vue";
import ProcurementV2LineupDetail from "@/components/admin/procurements-v2/ProcurementV2LineupDetail.vue";
import ProcurementV2CartBar from "@/components/admin/procurements-v2/ProcurementV2CartBar.vue";
import ProcurementV2SettingsModal from "@/components/admin/procurements-v2/ProcurementV2SettingsModal.vue";
import ProcurementV2CheckoutModal from "@/components/admin/procurements-v2/ProcurementV2CheckoutModal.vue";
import ProcurementV2ReceivingModal from "@/components/admin/procurements-v2/ProcurementV2ReceivingModal.vue";
import ProcurementV2HistoryTab from "@/components/admin/procurements-v2/ProcurementV2HistoryTab.vue";
import { useProcurementV2Cart, type ProcurementV2CartItem } from "@/composables/useProcurementV2Cart";

interface TransferSeedItem {
  productId: string;
  variantId: string | null;
  title: string;
  categoryName?: string | null;
  groupId?: string | null;
  groupName?: string | null;
  image?: string | null;
  available: number;
  quantity: number;
}

const crmStore = useCrmStore();
const {
  profitUnlocked,
  verifyingProfitAccess,
  procurementV2Overview: overview,
  procurementV2Loading,
  procurements,
  loadingProcurements,
} = storeToRefs(crmStore);

const cart = useProcurementV2Cart();

const passwordInput = ref("");
const passwordError = ref("");

const activeTab = ref<"stock" | "history">("stock");
const zoneFilter = ref<ProcurementV2Zone>("red");
const transferOnly = ref(false);
const archivedMode = ref(false);
const searchQuery = ref("");
const categoryFilter = ref("");
const historySearchQuery = ref("");

const selectedGroupId = ref<string | null>(null);
const mobileDetailOpen = ref(false);
const selectedItems = ref<ProcurementV2Item[]>([]);
const loadingItems = ref(false);
const itemsError = ref<string | null>(null);
let itemsReqId = 0;

const coverImages = reactive<Record<string, string>>({});
const coverInFlight = new Set<string>();

const savingMeta = ref(false);
const bulkBusy = ref(false);
const savingSettings = ref(false);
const overviewError = ref<string | null>(null);

const showSettingsModal = ref(false);
const showCheckoutModal = ref(false);
const checkoutCartItems = ref<ProcurementV2CartItem[] | undefined>(undefined);
const editingProcurement = ref<Procurement | null>(null);

const showReceivingModal = ref(false);
const receivingProcurement = ref<Procurement | null>(null);
const loadingReceiving = ref(false);

const showTransferModal = ref(false);
const transferInitialSource = ref<"retail" | "warehouse">("warehouse");
const transferInitialItems = ref<TransferSeedItem[] | undefined>(undefined);
const transferOpenInCreate = ref(false);

const toastMessage = ref("");
const toastKind = ref<"ok" | "error">("ok");
let toastTimer: ReturnType<typeof setTimeout> | null = null;

function showToast(message: string, kind: "ok" | "error" = "ok") {
  toastMessage.value = message;
  toastKind.value = kind;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastMessage.value = "";
  }, 3600);
}

const draftProcurementsCount = computed(
  () => procurements.value.filter((p) => p.status === "draft").length,
);

const archivedGroups = computed(() =>
  (overview.value?.groups || []).filter((g) => g.supplyStatus === "discontinued" || g.isPaused),
);

const filteredStockGroups = computed(() => {
  const list = overview.value?.groups || [];
  const q = searchQuery.value.trim().toLowerCase();

  return list.filter((g) => {
    if (archivedMode.value) {
      if (g.supplyStatus !== "discontinued" && !g.isPaused) return false;
    } else {
      if (g.supplyStatus !== "active" || g.isPaused) return false;
      if (transferOnly.value) {
        if (!g.needsWarehouseTransfer) return false;
      } else if (g.zone !== zoneFilter.value) {
        return false;
      }
    }
    if (categoryFilter.value && g.categoryId !== categoryFilter.value) return false;
    if (q) {
      const hay = [
        g.name,
        g.parentGroupName || "",
        g.categoryName || "",
        ...g.previewItems.map((i) => i.label),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
});

const selectedGroup = computed<ProcurementV2Group | null>(() => {
  if (!selectedGroupId.value || !overview.value) return null;
  return (
    overview.value.groups.find((g) => g.id === selectedGroupId.value)
    || overview.value.totalControl.find((g) => g.id === selectedGroupId.value)
    || null
  );
});

async function submitPassword() {
  passwordError.value = "";
  try {
    const valid = await crmStore.verifyProfitPassword(passwordInput.value);
    if (!valid) {
      passwordError.value = "Неверный лицензионный ключ";
      return;
    }
    passwordInput.value = "";
  } catch (err: any) {
    passwordError.value = err?.message || "Не удалось проверить ключ";
  }
}

async function loadCover(groupId: string) {
  if (!groupId || groupId.startsWith("ungrouped:") || coverImages[groupId] || coverInFlight.has(groupId)) return;
  coverInFlight.add(groupId);
  try {
    const res = await fetch(`/api/admin/category-groups/${encodeURIComponent(groupId)}/image`, {
      credentials: "include",
    });
    if (!res.ok) return;
    const data = (await res.json()) as { cover_image?: string | null };
    if (data?.cover_image) coverImages[groupId] = data.cover_image;
  } catch {
    // non-blocking
  } finally {
    coverInFlight.delete(groupId);
  }
}

async function selectGroup(groupId: string, openMobile = true) {
  selectedGroupId.value = groupId;
  if (openMobile && typeof window !== "undefined" && window.innerWidth < 1024) {
    mobileDetailOpen.value = true;
  }
  const group =
    overview.value?.groups.find((g) => g.id === groupId)
    || overview.value?.totalControl.find((g) => g.id === groupId);
  if (group?.hasCoverImage) void loadCover(group.id);

  const reqId = ++itemsReqId;
  loadingItems.value = true;
  itemsError.value = null;
  try {
    const items = await crmStore.fetchProcurementV2GroupItems(groupId);
    if (reqId === itemsReqId) selectedItems.value = items;
  } catch (err: any) {
    if (reqId === itemsReqId) {
      itemsError.value = err?.message || "Не удалось загрузить вкусы";
      selectedItems.value = [];
    }
  } finally {
    if (reqId === itemsReqId) loadingItems.value = false;
  }
}

function pickFirstVisibleIfNeeded() {
  const first = filteredStockGroups.value.find((g) => !g.isDormantZero) || filteredStockGroups.value[0];
  if (first) {
    void selectGroup(first.id, false);
  } else {
    selectedGroupId.value = null;
    selectedItems.value = [];
  }
}

watch([zoneFilter, transferOnly, archivedMode], () => {
  if (!overview.value) return;
  const visible = filteredStockGroups.value.some((g) => g.id === selectedGroupId.value);
  if (!visible) {
    pickFirstVisibleIfNeeded();
  }
});

async function refreshOverview({ reloadSelected = true }: { reloadSelected?: boolean } = {}) {
  overviewError.value = null;
  try {
    const data = await crmStore.fetchProcurementV2Overview();
    if (!selectedGroupId.value) {
      pickFirstVisibleIfNeeded();
    } else if (reloadSelected) {
      const stillExists =
        data.groups.some((g) => g.id === selectedGroupId.value)
        || data.totalControl.some((g) => g.id === selectedGroupId.value);
      if (stillExists) {
        void selectGroup(selectedGroupId.value, false);
      } else {
        pickFirstVisibleIfNeeded();
      }
    }
  } catch (err: any) {
    overviewError.value = err?.message || "Не удалось загрузить данные";
  }
}

async function refreshAll() {
  await Promise.all([
    refreshOverview({ reloadSelected: true }),
    crmStore.fetchProcurements().catch(() => {}),
    crmStore.fetchLowStockSummary().catch(() => {}),
  ]);
}

async function handleUpdateGroup(payload: {
  groupId: string;
  totalControl?: boolean;
  redThreshold?: number | null;
  yellowThreshold?: number | null;
  supplyStatus?: "active" | "discontinued";
  defaultSupplier?: string | null;
  pauseDays?: number | null;
}) {
  savingMeta.value = true;
  try {
    const { groupId, ...body } = payload;
    await crmStore.updateProcurementV2Group(groupId, body);
    await Promise.all([
      refreshOverview({ reloadSelected: body.supplyStatus !== "discontinued" }),
      crmStore.fetchLowStockSummary().catch(() => {}),
    ]);
    showToast("Настройки линейки сохранены");
  } catch (err: any) {
    showToast(err?.message || "Не удалось обновить линейку", "error");
  } finally {
    savingMeta.value = false;
  }
}

async function discontinueSingleGroup(groupId: string) {
  bulkBusy.value = true;
  try {
    await crmStore.updateProcurementV2Group(groupId, { supplyStatus: "discontinued", pauseDays: 0 });
    await Promise.all([
      refreshOverview({ reloadSelected: false }),
      crmStore.fetchLowStockSummary().catch(() => {}),
    ]);
    showToast("Линейка перенесена в «Снятые»");
  } catch (err: any) {
    showToast(err?.message || "Не удалось перенести линейку", "error");
  } finally {
    bulkBusy.value = false;
  }
}

async function discontinueDormantGroups(groupIds: string[]) {
  bulkBusy.value = true;
  try {
    const res = await crmStore.bulkUpdateProcurementV2SupplyStatus(groupIds, "discontinued");
    await Promise.all([
      refreshOverview({ reloadSelected: false }),
      crmStore.fetchLowStockSummary().catch(() => {}),
    ]);
    showToast(`Перенесено в «Снятые»: ${res.updatedCount}`);
  } catch (err: any) {
    showToast(err?.message || "Не удалось перенести линейки", "error");
  } finally {
    bulkBusy.value = false;
  }
}

async function restoreGroup(groupId: string) {
  savingMeta.value = true;
  try {
    await crmStore.updateProcurementV2Group(groupId, { supplyStatus: "active", pauseDays: 0 });
    await Promise.all([
      refreshOverview({ reloadSelected: false }),
      crmStore.fetchLowStockSummary().catch(() => {}),
    ]);
    showToast("Линейка возвращена в работу");
  } catch (err: any) {
    showToast(err?.message || "Не удалось вернуть линейку", "error");
  } finally {
    savingMeta.value = false;
  }
}

async function handleSaveSettings(nextSettings: ProcurementV2Settings) {
  savingSettings.value = true;
  try {
    await crmStore.updateProcurementV2Settings(nextSettings);
    showSettingsModal.value = false;
    await refreshOverview({ reloadSelected: true });
    showToast("Настройки зон обновлены");
  } catch (err: any) {
    showToast(err?.message || "Не удалось сохранить настройки", "error");
  } finally {
    savingSettings.value = false;
  }
}

function onIncrementCart(item: ProcurementV2Item) {
  cart.incrementItem(item, 1, {
    groupId: selectedGroup.value?.id ?? null,
    groupName: selectedGroup.value?.name ?? null,
  });
}

function onSetCartQty(payload: { item: ProcurementV2Item; quantity: number }) {
  cart.setItemQty(payload.item, payload.quantity, {
    groupId: selectedGroup.value?.id ?? null,
    groupName: selectedGroup.value?.name ?? null,
  });
}

function onAutoPlan(entries: Array<{ item: ProcurementV2Item; quantity: number }>) {
  const count = cart.addCalculatedItems(entries, {
    groupId: selectedGroup.value?.id ?? null,
    groupName: selectedGroup.value?.name ?? null,
  });
  showToast(count > 0 ? `Добавлено в список заказа: ${count} поз.` : "По выбранному правилу добавлять нечего");
}

async function copyCartForTelegram(includePrices: boolean) {
  const text = cart.formatForTelegram({ includePrices });
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showToast("Список скопирован для Telegram");
  } catch {
    showToast("Не удалось скопировать в буфер", "error");
  }
}

function closeAllModals() {
  showSettingsModal.value = false;
  showCheckoutModal.value = false;
  showReceivingModal.value = false;
  showTransferModal.value = false;
}

function openBlankCheckout() {
  closeAllModals();
  editingProcurement.value = null;
  checkoutCartItems.value = undefined;
  showCheckoutModal.value = true;
}

function openCheckoutFromCart() {
  closeAllModals();
  editingProcurement.value = null;
  checkoutCartItems.value = [...cart.items.value];
  showCheckoutModal.value = true;
}

async function openEditCheckout(id: string) {
  closeAllModals();
  try {
    editingProcurement.value = await crmStore.fetchProcurement(id);
    checkoutCartItems.value = undefined;
    showCheckoutModal.value = true;
  } catch (err: any) {
    showToast(err?.message || "Не удалось открыть черновик", "error");
  }
}

function closeCheckoutModal() {
  showCheckoutModal.value = false;
  editingProcurement.value = null;
  checkoutCartItems.value = undefined;
}

async function handleProcurementSaved({ fromCart }: { id: string; fromCart: boolean }) {
  closeCheckoutModal();
  if (fromCart) cart.clearCart();
  activeTab.value = "history";
  await refreshAll();
  showToast("Документ закупки сохранён");
}

async function openReceivingModal(id: string) {
  closeAllModals();
  showReceivingModal.value = true;
  loadingReceiving.value = true;
  receivingProcurement.value = null;
  try {
    receivingProcurement.value = await crmStore.fetchProcurement(id);
  } catch (err: any) {
    showReceivingModal.value = false;
    showToast(err?.message || "Не удалось загрузить закупку", "error");
  } finally {
    loadingReceiving.value = false;
  }
}

function closeReceivingModal() {
  showReceivingModal.value = false;
  receivingProcurement.value = null;
}

async function switchReceivingToEdit(id: string) {
  closeReceivingModal();
  await openEditCheckout(id);
}

async function handleReceivingUpdated() {
  await refreshAll();
  showToast("Распределение сохранено в черновике");
}

async function handleReceivingCompleted() {
  closeReceivingModal();
  await refreshAll();
  showToast("Закупка оприходована, остатки обновлены");
}

async function handleDeleteProcurement(id: string) {
  if (!confirm("Удалить эту закупку? Если она проведена, остатки откатятся.")) return;
  try {
    await crmStore.deleteProcurement(id);
    if (showReceivingModal.value) closeReceivingModal();
    await refreshAll();
    showToast("Закупка удалена");
  } catch (err: any) {
    showToast(err?.message || "Не удалось удалить закупку", "error");
  }
}

async function handleRemovePayment(id: string) {
  if (!confirm("Удалить платёж по этой закупке из кассы?")) return;
  try {
    receivingProcurement.value = await crmStore.removeProcurementPayment(id);
    await refreshAll();
    showToast("Платёж удалён");
  } catch (err: any) {
    showToast(err?.message || "Не удалось удалить платёж", "error");
  }
}

function openTransfersList() {
  closeAllModals();
  transferInitialSource.value = "warehouse";
  transferInitialItems.value = undefined;
  transferOpenInCreate.value = false;
  showTransferModal.value = true;
}

function openGroupWarehouseTransfer({
  group,
  items,
}: {
  group: ProcurementV2Group;
  items: ProcurementV2Item[];
}) {
  const zeroRetail = items.filter((i) => i.retailStock === 0 && i.warehouseStock > 0);
  const pool = zeroRetail.length ? zeroRetail : items.filter((i) => i.warehouseStock > 0);
  if (!pool.length) {
    showToast("На складе нет доступных позиций для этой линейки");
    return;
  }
  closeAllModals();
  transferInitialSource.value = "warehouse";
  transferInitialItems.value = pool.map((i) => ({
    productId: i.productId,
    variantId: i.variantId,
    title: i.variantName ? `${i.title}, ${i.variantName}` : i.title,
    categoryName: i.categoryName,
    groupId: i.subGroupId || group.id,
    groupName: i.groupName || group.name,
    image: i.image,
    available: i.warehouseStock,
    quantity: 1,
  }));
  transferOpenInCreate.value = true;
  showTransferModal.value = true;
}

function openItemWarehouseTransfer({
  group,
  item,
}: {
  group: ProcurementV2Group;
  item: ProcurementV2Item;
}) {
  if (item.warehouseStock <= 0) return;
  closeAllModals();
  transferInitialSource.value = "warehouse";
  transferInitialItems.value = [
    {
      productId: item.productId,
      variantId: item.variantId,
      title: item.variantName ? `${item.title}, ${item.variantName}` : item.title,
      categoryName: item.categoryName,
      groupId: item.subGroupId || group.id,
      groupName: item.groupName || group.name,
      image: item.image,
      available: item.warehouseStock,
      quantity: 1,
    },
  ];
  transferOpenInCreate.value = true;
  showTransferModal.value = true;
}

async function openBulkWarehouseTransfer() {
  try {
    const candidates = await crmStore.fetchProcurementV2RestockCandidates({ targetRetail: 1 });
    if (!candidates.length) {
      showToast("Все пустые позиции со склада уже в черновиках перемещений или отсутствуют");
      return;
    }
    closeAllModals();
    transferInitialSource.value = "warehouse";
    transferInitialItems.value = candidates.map((c) => ({
      productId: c.productId,
      variantId: c.variantId,
      title: c.title,
      categoryName: c.categoryName,
      groupId: c.groupId,
      groupName: c.groupName,
      image: c.image,
      available: c.available,
      quantity: c.quantity,
    }));
    transferOpenInCreate.value = true;
    showTransferModal.value = true;
  } catch (err: any) {
    showToast(err?.message || "Не удалось собрать позиции со склада", "error");
  }
}

function closeTransferModal() {
  showTransferModal.value = false;
  transferInitialItems.value = undefined;
  transferOpenInCreate.value = false;
}

async function handleTransferChanged() {
  await refreshAll();
}

function handleKeyboardNav(event: KeyboardEvent) {
  if (!profitUnlocked.value || activeTab.value !== "stock") return;
  if (showSettingsModal.value || showCheckoutModal.value || showReceivingModal.value || showTransferModal.value) return;
  const target = event.target as HTMLElement | null;
  if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;

  const list = filteredStockGroups.value.filter((g) => archivedMode.value || transferOnly.value || zoneFilter.value !== "red" || !g.isDormantZero);
  if (!list.length) return;
  event.preventDefault();
  const idx = list.findIndex((g) => g.id === selectedGroupId.value);
  const nextIdx =
    event.key === "ArrowDown"
      ? idx < list.length - 1 ? idx + 1 : 0
      : idx > 0 ? idx - 1 : list.length - 1;
  void selectGroup(list[nextIdx].id, false);
}

watch(
  profitUnlocked,
  (unlocked) => {
    if (unlocked) {
      void crmStore.fetchStaffSettings().catch(() => {});
      void refreshAll();
    }
  },
  { immediate: true },
);

onMounted(() => {
  window.addEventListener("keydown", handleKeyboardNav);
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", handleKeyboardNav);
  if (toastTimer) clearTimeout(toastTimer);
});
</script>

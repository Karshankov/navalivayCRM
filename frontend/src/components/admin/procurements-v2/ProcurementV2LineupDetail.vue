<template>
  <section class="flex h-full min-w-0 flex-1 flex-col bg-white" data-test="v2-lineup-detail">
    <div v-if="!group" class="flex flex-1 flex-col items-center justify-center p-8 text-center text-sm text-[#7584a7]">
      Выберите линейку слева, чтобы увидеть остатки по вкусам
    </div>

    <template v-else>
      <!-- Спокойная шапка выбранной линейки -->
      <header class="border-b border-[#eaf0f9] px-5 py-4 flex-shrink-0">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="flex min-w-0 items-center gap-3">
            <button
              type="button"
              class="crm-ref-chip-button lg:hidden"
              @click="emit('close-mobile')"
            >
              ← Назад
            </button>
            <div class="h-10 w-10 flex-shrink-0 overflow-hidden rounded-xl bg-[#f4f7fd] ring-1 ring-[#eaf0f9]">
              <img v-if="coverImage" :src="coverImage" alt="" class="h-full w-full object-cover" />
              <span v-else class="flex h-full w-full items-center justify-center text-xs font-bold text-[#4d6089]">
                {{ initials(group.name) }}
              </span>
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="h-2.5 w-2.5 flex-shrink-0 rounded-full" :class="zoneDotClass(group)" />
                <h2 class="truncate text-lg font-extrabold text-[#081b4b]">{{ group.name }}</h2>
              </div>
              <div class="mt-0.5 text-xs text-[#7584a7]">
                {{ group.categoryName || 'Без категории' }}
                <template v-if="group.effectiveSupplier"> · {{ group.effectiveSupplier }}</template>
              </div>
            </div>
          </div>

          <div v-if="!group.isSynthetic" class="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              class="crm-ref-chip-button"
              :class="group.totalControl ? 'border-amber-300 bg-amber-50 text-amber-800' : ''"
              :disabled="savingMeta"
              data-test="v2-toggle-total-control"
              @click="toggleTotalControl"
            >
              <StarIcon class="h-4 w-4" :class="group.totalControl ? 'fill-amber-400 text-amber-500' : ''" />
              <span>{{ group.totalControl ? 'На контроле' : 'В контроль' }}</span>
            </button>

            <button
              type="button"
              class="crm-ref-chip-button"
              :class="showSettings ? 'border-[#185dff] bg-[#e7f1ff] text-[#1759ed]' : ''"
              data-test="v2-toggle-group-settings"
              @click="showSettings = !showSettings"
            >
              Настройки
            </button>
          </div>
        </div>

        <!-- Инлайн-настройки линейки -->
        <div
          v-if="showSettings && !group.isSynthetic"
          class="mt-3.5 rounded-2xl border border-[#dce8fa] bg-[#f7fbff] p-3.5 space-y-3"
          data-test="v2-group-settings-panel"
        >
          <div class="grid gap-2.5 sm:grid-cols-3">
            <label class="block">
              <span class="mb-1 block text-[11px] font-bold text-[#5d7099]">Красный порог, шт</span>
              <input v-model="draftRed" type="number" min="0" placeholder="25" class="crm-ref-input !py-2 text-xs" />
            </label>
            <label class="block">
              <span class="mb-1 block text-[11px] font-bold text-[#5d7099]">Жёлтый порог, шт</span>
              <input v-model="draftYellow" type="number" min="0" placeholder="45" class="crm-ref-input !py-2 text-xs" />
            </label>
            <label class="block">
              <span class="mb-1 block text-[11px] font-bold text-[#5d7099]">Поставщик</span>
              <input v-model="draftSupplier" type="text" list="v2-suppliers-datalist" placeholder="1vape" class="crm-ref-input !py-2 text-xs" />
            </label>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <button
              v-if="group.recommendedRedThreshold"
              type="button"
              class="crm-ref-chip-button"
              @click="applyRecommendedThresholds"
            >
              По продажам: {{ group.recommendedRedThreshold }} / {{ group.recommendedYellowThreshold }}
            </button>
            <div class="flex items-center gap-2 ml-auto">
              <select v-model="draftStatusAction" class="crm-ref-select !w-auto !py-1.5 text-xs font-semibold">
                <option value="active">Активная</option>
                <option value="pause_3">Пауза 3 дня</option>
                <option value="pause_7">Пауза 7 дней</option>
                <option value="pause_14">Пауза 14 дней</option>
                <option value="pause_30">Пауза 30 дней</option>
                <option value="discontinued">Ушла с рынка (в «Снятые»)</option>
              </select>
              <button
                type="button"
                class="crm-ref-chip-button crm-ref-chip-button--primary"
                :disabled="savingMeta"
                data-test="v2-save-group-settings"
                @click="saveGroupSettings"
              >
                Сохранить
              </button>
            </div>
          </div>
          <p v-if="metaError" class="text-xs font-semibold text-rose-600">{{ metaError }}</p>
        </div>

        <!-- Одна спокойная строка цифр -->
        <div class="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-[#7584a7] tabular-nums">
          <span>
            Розница <strong class="ml-1 text-sm" :class="group.retailStock === 0 ? 'text-rose-600' : 'text-[#081b4b]'">{{ group.retailStock }} шт</strong>
          </span>
          <span>
            Склад <strong class="ml-1 text-sm" :class="group.warehouseStock > 0 ? 'text-sky-700' : 'text-[#081b4b]'">{{ group.warehouseStock }} шт</strong>
          </span>
          <span>
            Всего <strong class="ml-1 text-sm text-[#081b4b]">{{ group.totalStock }} шт</strong>
            <span v-if="group.redThreshold || group.effectiveYellowThreshold" class="ml-1">
              (пороги {{ group.redThreshold ?? '—' }} / {{ group.effectiveYellowThreshold ?? '—' }})
            </span>
          </span>
          <span>
            Продано ({{ salesWindowDays }} дн) <strong class="ml-1 text-sm text-[#081b4b]">{{ group.soldInWindow }} шт</strong>
            <span v-if="group.daysLeft !== null" class="ml-1">· ~{{ group.daysLeft }} дн</span>
          </span>
        </div>
      </header>

      <!-- Тихий суб-тулбар -->
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[#f0f4fa] bg-[#fbfdff] px-5 py-2.5 flex-shrink-0">
        <div class="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <input
            v-model="flavorSearch"
            type="search"
            placeholder="Найти вкус…"
            class="crm-ref-input !w-[180px] !py-1.5 text-xs"
          />
          <div class="flex items-center gap-1">
            <button
              v-for="tab in flavorTabs"
              :key="tab.id"
              type="button"
              class="rounded-lg px-2.5 py-1 text-xs font-semibold transition"
              :class="flavorFilter === tab.id
                ? 'bg-[#081b4b] text-white'
                : 'text-[#5d7099] hover:bg-[#eef4ff]'"
              @click="flavorFilter = tab.id"
            >
              {{ tab.label }}
            </button>
          </div>
        </div>

        <div class="flex items-center gap-2 flex-shrink-0">
          <button
            v-if="group.warehouseStock > 0"
            type="button"
            class="crm-ref-chip-button border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100"
            data-test="v2-lineup-transfer-btn"
            @click="emit('transfer-group', { group, items })"
          >
            Переместить со склада
          </button>

          <div class="relative inline-block">
            <button
              type="button"
              class="crm-ref-chip-button crm-ref-chip-button--primary"
              :disabled="loadingItems || !items.length"
              @click="showPlanMenu = !showPlanMenu"
            >
              В заказ
            </button>
            <div
              v-if="showPlanMenu"
              class="absolute right-0 z-20 mt-1.5 w-56 rounded-2xl border border-[#dce8fa] bg-white p-1.5 shadow-xl space-y-1"
            >
              <button
                type="button"
                class="w-full rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#081b4b] hover:bg-[#f4f8fd]"
                data-test="v2-autoplan-14d"
                @click="runAutoPlan('days', 14)"
              >
                Рассчитать на 14 дней
              </button>
              <button
                type="button"
                class="w-full rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#081b4b] hover:bg-[#f4f8fd]"
                @click="runAutoPlan('empty', 3)"
              >
                Добавить пустые (по 3 шт)
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Чистая 4-колоночная таблица вкусов -->
      <div class="min-h-0 flex-1 overflow-y-auto">
        <div v-if="loadingItems" class="py-12 text-center text-sm text-[#7584a7]">Загружаем вкусы…</div>
        <div v-else-if="itemsError" class="p-6 text-center text-sm text-rose-600">{{ itemsError }}</div>
        <div v-else-if="!filteredItems.length" class="py-12 text-center text-sm text-[#7584a7]">Ничего не найдено</div>
        <table v-else class="crm-ref-table">
          <thead class="sticky top-0 z-10 bg-white">
            <tr>
              <th class="!pl-5">Вкус</th>
              <th class="text-right">Розница</th>
              <th class="text-right">Склад</th>
              <th class="text-right !pr-5">В список</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in filteredItems"
              :key="item.key"
              :class="getCartQty(item.key) > 0 ? 'is-selected' : ''"
            >
              <td class="!pl-5">
                <div class="text-[13.5px] font-medium text-[#081b4b]">{{ item.label }}</div>
                <div
                  v-if="item.subGroupName || item.speedTag === 'hit' || item.pendingProcurementQty > 0"
                  class="mt-0.5 text-[11px] text-[#7584a7]"
                >
                  <span v-if="item.subGroupName" class="font-semibold text-[#233e70]">{{ item.subGroupName }}</span>
                  <span v-if="item.subGroupName && (item.speedTag === 'hit' || item.pendingProcurementQty > 0)"> · </span>
                  <span v-if="item.speedTag === 'hit'" class="font-semibold text-amber-700">
                    хит<template v-if="item.daysLeft !== null"> · ~{{ item.daysLeft }} дн</template>
                  </span>
                  <span v-if="item.speedTag === 'hit' && item.pendingProcurementQty > 0"> · </span>
                  <span v-if="item.pendingProcurementQty > 0" class="font-semibold text-indigo-700">
                    в закупке #{{ item.pendingProcurementNumbers[0] }} (+{{ item.pendingProcurementQty }})
                  </span>
                </div>
              </td>

              <td
                class="text-right text-sm font-bold tabular-nums"
                :class="item.retailStock === 0
                  ? 'text-rose-600'
                  : item.retailStock <= 3
                    ? 'text-amber-700'
                    : 'text-[#081b4b]'"
              >
                {{ item.retailStock }}
              </td>

              <td class="text-right tabular-nums">
                <div v-if="item.warehouseStock > 0" class="inline-flex items-center justify-end gap-1.5">
                  <span class="text-sm font-bold text-sky-700">{{ item.warehouseStock }}</span>
                  <button
                    type="button"
                    class="rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[11px] font-bold text-sky-700 hover:bg-sky-100"
                    title="Переместить со склада в розницу"
                    @click="emit('transfer-item', { group, item })"
                  >
                    →
                  </button>
                </div>
                <span v-else class="text-sm text-[#c4cee0]">·</span>
              </td>

              <td class="text-right !pr-5">
                <button
                  v-if="getCartQty(item.key) === 0"
                  type="button"
                  class="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#dce8fa] bg-white text-sm font-bold text-[#4a5f8c] transition hover:border-[#185dff] hover:text-[#185dff]"
                  aria-label="Добавить в заказ"
                  @click="emit('increment-cart', item)"
                >
                  +
                </button>
                <div v-else class="inline-flex items-center gap-1 rounded-xl bg-[#eef5ff] p-0.5">
                  <button
                    type="button"
                    class="h-7 w-7 rounded-lg bg-white text-sm font-bold text-[#233e70] shadow-sm"
                    @click="emit('decrement-cart', item.key)"
                  >
                    −
                  </button>
                  <input
                    :value="getCartQty(item.key)"
                    type="number"
                    min="0"
                    class="w-10 bg-transparent text-center text-xs font-bold tabular-nums text-[#081b4b] focus:outline-none"
                    @change="onQtyInput(item, $event)"
                  />
                  <button
                    type="button"
                    class="h-7 w-7 rounded-lg bg-[#185dff] text-sm font-bold text-white shadow-sm"
                    @click="emit('increment-cart', item)"
                  >
                    +
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { StarIcon } from "@heroicons/vue/24/outline";
import type { ProcurementV2Group, ProcurementV2Item } from "@/stores/crm";

const props = defineProps<{
  group: ProcurementV2Group | null;
  items: ProcurementV2Item[];
  loadingItems: boolean;
  itemsError: string | null;
  coverImage?: string;
  salesWindowDays: number;
  savingMeta?: boolean;
  getCartQty: (key: string) => number;
}>();

const emit = defineEmits<{
  (e: "close-mobile"): void;
  (e: "update-group", payload: {
    groupId: string;
    totalControl?: boolean;
    redThreshold?: number | null;
    yellowThreshold?: number | null;
    supplyStatus?: "active" | "discontinued";
    defaultSupplier?: string | null;
    pauseDays?: number | null;
  }): void;
  (e: "transfer-group", payload: { group: ProcurementV2Group; items: ProcurementV2Item[] }): void;
  (e: "transfer-item", payload: { group: ProcurementV2Group; item: ProcurementV2Item }): void;
  (e: "increment-cart", item: ProcurementV2Item): void;
  (e: "decrement-cart", key: string): void;
  (e: "set-cart-qty", payload: { item: ProcurementV2Item; quantity: number }): void;
  (e: "auto-plan", entries: Array<{ item: ProcurementV2Item; quantity: number }>): void;
}>();

const showSettings = ref(false);
const showPlanMenu = ref(false);
const flavorSearch = ref("");
const flavorFilter = ref<"all" | "zero_retail" | "warehouse">("all");

const draftRed = ref("");
const draftYellow = ref("");
const draftSupplier = ref("");
const draftStatusAction = ref("active");
const metaError = ref("");

watch(
  () => props.group,
  (g) => {
    metaError.value = "";
    showPlanMenu.value = false;
    flavorFilter.value = "all";
    flavorSearch.value = "";
    if (!g) {
      showSettings.value = false;
      return;
    }
    draftRed.value = g.redThreshold !== null ? String(g.redThreshold) : "";
    draftYellow.value = g.yellowThreshold !== null ? String(g.yellowThreshold) : "";
    draftSupplier.value = g.defaultSupplier || g.lastSupplierName || "";
    draftStatusAction.value = g.supplyStatus === "discontinued" ? "discontinued" : "active";
  },
  { immediate: true },
);

const flavorTabs = [
  { id: "all" as const, label: "Все" },
  { id: "zero_retail" as const, label: "Нет в рознице" },
  { id: "warehouse" as const, label: "На складе" },
];

const filteredItems = computed(() => {
  const q = flavorSearch.value.trim().toLowerCase();
  return props.items.filter((item) => {
    if (flavorFilter.value === "zero_retail" && item.retailStock > 0) return false;
    if (flavorFilter.value === "warehouse" && item.warehouseStock <= 0) return false;
    if (q && !item.label.toLowerCase().includes(q) && !(item.subGroupName || "").toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });
});

function onQtyInput(item: ProcurementV2Item, event: Event) {
  const raw = Number((event.target as HTMLInputElement).value);
  emit("set-cart-qty", { item, quantity: Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0 });
}

function toggleTotalControl() {
  if (!props.group) return;
  emit("update-group", { groupId: props.group.id, totalControl: !props.group.totalControl });
}

function applyRecommendedThresholds() {
  if (!props.group?.recommendedRedThreshold) return;
  draftRed.value = String(props.group.recommendedRedThreshold);
  draftYellow.value = String(props.group.recommendedYellowThreshold ?? props.group.recommendedRedThreshold + 1);
  metaError.value = "";
}

function saveGroupSettings() {
  if (!props.group) return;
  metaError.value = "";
  const parseOpt = (raw: string) => {
    const trimmed = String(raw ?? "").trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isInteger(n) && n >= 0 ? n : NaN;
  };
  const red = parseOpt(draftRed.value);
  const yellow = parseOpt(draftYellow.value);
  if (Number.isNaN(red) || Number.isNaN(yellow)) {
    metaError.value = "Пороги должны быть целыми числами ≥ 0";
    return;
  }
  if (red !== null && red > 0 && yellow !== null && yellow > 0 && yellow <= red) {
    metaError.value = "Жёлтый порог должен быть больше красного";
    return;
  }

  let supplyStatus: "active" | "discontinued" = "active";
  let pauseDays: number | null = 0;
  if (draftStatusAction.value === "discontinued") {
    supplyStatus = "discontinued";
  } else if (draftStatusAction.value.startsWith("pause_")) {
    pauseDays = Number(draftStatusAction.value.slice("pause_".length));
  }

  emit("update-group", {
    groupId: props.group.id,
    redThreshold: red,
    yellowThreshold: yellow,
    supplyStatus,
    pauseDays,
    defaultSupplier: draftSupplier.value.trim() || null,
  });
}

function runAutoPlan(mode: "days" | "empty", param: number) {
  showPlanMenu.value = false;
  const entries: Array<{ item: ProcurementV2Item; quantity: number }> = [];
  for (const item of props.items) {
    if (item.speedTag === "dead") continue;
    if (mode === "days") {
      if (item.dailySales <= 0) continue;
      const needed = Math.ceil(item.dailySales * param) - (item.totalStock + item.pendingProcurementQty);
      if (needed > 0) entries.push({ item, quantity: needed });
    } else if (item.totalStock === 0 && item.pendingProcurementQty === 0) {
      entries.push({ item, quantity: param });
    }
  }
  emit("auto-plan", entries);
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || "").join("") || "?";
}

function zoneDotClass(group: ProcurementV2Group) {
  if (group.zone === "red") return "bg-rose-500";
  if (group.zone === "yellow") return "bg-amber-400";
  return "bg-emerald-500";
}
</script>

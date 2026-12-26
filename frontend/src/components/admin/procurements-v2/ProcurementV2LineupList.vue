<template>
  <aside
    class="flex h-full w-full flex-col border-r border-[#eaf0f9] bg-[#fbfdff] lg:w-[360px] xl:w-[390px] flex-shrink-0"
    data-test="v2-lineup-list"
  >
    <!-- Фильтры навигатора -->
    <div class="border-b border-[#eaf0f9] bg-white p-3 space-y-2.5 flex-shrink-0">
      <div class="flex items-center gap-2">
        <div class="relative flex-1 min-w-0">
          <MagnifyingGlassIcon class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9ba8c0]" />
          <input
            :value="searchQuery"
            type="search"
            placeholder="Поиск линейки или вкуса…"
            class="crm-ref-input !py-2 !pl-8 !pr-3 text-xs"
            data-test="v2-search-input"
            @input="emit('update:searchQuery', ($event.target as HTMLInputElement).value)"
          />
        </div>
        <select
          :value="categoryFilter"
          class="crm-ref-select !w-[132px] flex-shrink-0 !py-2 !pl-2.5 !pr-7 text-xs font-medium"
          aria-label="Категория"
          @change="emit('update:categoryFilter', ($event.target as HTMLSelectElement).value)"
        >
          <option value="">Все категории</option>
          <option v-for="cat in categories" :key="cat.id" :value="cat.id">
            {{ cat.name }}
          </option>
        </select>
      </div>

      <!-- 3 таба зон -->
      <div class="grid grid-cols-3 gap-1 rounded-xl bg-[#f2f6fd] p-1">
        <button
          type="button"
          data-test="v2-filter-red"
          class="flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs transition"
          :class="!transferOnly && !archivedMode && zoneFilter === 'red'
            ? 'bg-white font-bold text-[#081b4b] shadow-sm'
            : 'font-medium text-[#5d7099] hover:text-[#081b4b]'"
          @click="selectZone('red')"
        >
          <span class="h-2 w-2 rounded-full bg-rose-500" />
          <span>Красная</span>
          <span class="text-[11px] tabular-nums text-[#7584a7]">{{ summary.redLiveCount }}</span>
        </button>

        <button
          type="button"
          data-test="v2-filter-yellow"
          class="flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs transition"
          :class="!transferOnly && !archivedMode && zoneFilter === 'yellow'
            ? 'bg-white font-bold text-[#081b4b] shadow-sm'
            : 'font-medium text-[#5d7099] hover:text-[#081b4b]'"
          @click="selectZone('yellow')"
        >
          <span class="h-2 w-2 rounded-full bg-amber-400" />
          <span>Жёлтая</span>
          <span class="text-[11px] tabular-nums text-[#7584a7]">{{ summary.yellowCount }}</span>
        </button>

        <button
          type="button"
          data-test="v2-filter-green"
          class="flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs transition"
          :class="!transferOnly && !archivedMode && zoneFilter === 'green'
            ? 'bg-white font-bold text-[#081b4b] shadow-sm'
            : 'font-medium text-[#5d7099] hover:text-[#081b4b]'"
          @click="selectZone('green')"
        >
          <span class="h-2 w-2 rounded-full bg-emerald-500" />
          <span>Зелёная</span>
          <span class="text-[11px] tabular-nums text-[#7584a7]">{{ summary.greenCount }}</span>
        </button>
      </div>

      <!-- Тихая строка доп. режимов -->
      <div class="flex items-center justify-between gap-2 text-xs">
        <div class="flex items-center gap-2">
          <button
            type="button"
            data-test="v2-filter-transfer"
            class="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold transition"
            :class="transferOnly
              ? 'bg-sky-600 text-white'
              : 'text-[#4a5f8c] hover:bg-[#f2f6fd]'"
            @click="toggleTransferOnly"
          >
            <span>Со склада</span>
            <span class="tabular-nums opacity-80">{{ summary.needsTransferCount }}</span>
          </button>

          <button
            v-if="transferOnly && summary.missingRetailFlavorsCount > 0"
            type="button"
            class="font-bold text-[#1759ed] hover:underline"
            data-test="v2-bulk-transfer-all"
            @click="emit('bulk-transfer')"
          >
            Переместить все →
          </button>
        </div>

        <button
          type="button"
          data-test="v2-filter-archived"
          class="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold transition"
          :class="archivedMode
            ? 'bg-[#081b4b] text-white'
            : 'text-[#7584a7] hover:bg-[#f2f6fd] hover:text-[#081b4b]'"
          @click="toggleArchivedMode"
        >
          <span>Снятые</span>
          <span class="tabular-nums opacity-80">{{ archivedCount }}</span>
        </button>
      </div>
    </div>

    <!-- Прокручиваемый список -->
    <div class="min-h-0 flex-1 overflow-y-auto">
      <!-- Закреплённый Тотальный контроль (как закреплённые чаты) -->
      <section
        v-if="!archivedMode && !transferOnly && totalControl.length > 0 && !searchQuery.trim()"
        data-test="v2-total-control-strip"
        class="border-b border-[#eaf0f9] bg-white"
      >
        <button
          type="button"
          class="flex w-full items-center justify-between px-3.5 py-2 text-[10.5px] font-bold uppercase tracking-wider text-[#7584a7] hover:bg-[#f8fbff]"
          @click="tcCollapsed = !tcCollapsed"
        >
          <span class="inline-flex items-center gap-1.5">
            <StarIcon class="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
            <span>Тотальный контроль · {{ totalControl.length }}</span>
          </span>
          <ChevronDownIcon class="h-3.5 w-3.5 transition-transform" :class="tcCollapsed ? '' : 'rotate-180'" />
        </button>

        <div v-if="!tcCollapsed" class="divide-y divide-[#f2f6fd]">
          <button
            v-for="group in totalControl"
            :key="`tc-${group.id}`"
            type="button"
            :data-tc-group-id="group.id"
            class="w-full px-3.5 py-2 text-left transition hover:bg-[#f7fbff]"
            :class="selectedGroupId === group.id ? 'bg-[#eef5ff] border-l-[3px] border-l-[#185dff]' : ''"
            @click="emit('select', group.id)"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex min-w-0 items-center gap-2">
                <span class="h-2 w-2 flex-shrink-0 rounded-full" :class="zoneDotClass(group.zone)" />
                <span class="truncate text-[13px] font-semibold text-[#081b4b]">{{ group.name }}</span>
              </div>
              <span class="flex-shrink-0 text-[13px] font-bold tabular-nums text-[#081b4b]">
                {{ group.totalStock }}
              </span>
            </div>
            <div class="mt-0.5 flex items-center justify-between text-[11px] text-[#7584a7] tabular-nums pl-4">
              <span>{{ group.retailStock }} р · {{ group.warehouseStock }} ск</span>
              <span v-if="group.onlyWarehouseCount > 0" class="font-semibold text-sky-700">
                со склада {{ group.onlyWarehouseCount }}
              </span>
            </div>
          </button>
        </div>
      </section>

      <!-- Заголовок основного списка -->
      <div class="sticky top-0 z-10 border-b border-[#eef3fa] bg-[#f6f9fc] px-3.5 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#8898b5]">
        <template v-if="archivedMode">Снятые и на паузе · {{ mainRows.length }}</template>
        <template v-else-if="transferOnly">Пополнить со склада · {{ mainRows.length }}</template>
        <template v-else-if="zoneFilter === 'red'">Красная зона · {{ mainRows.length }}</template>
        <template v-else-if="zoneFilter === 'yellow'">Жёлтая зона · {{ mainRows.length }}</template>
        <template v-else>Зелёная зона · {{ mainRows.length }}</template>
      </div>

      <div v-if="!mainRows.length" class="px-4 py-12 text-center text-xs text-[#7584a7]">
        По текущему фильтру линеек нет
      </div>

      <div v-else class="divide-y divide-[#f0f4fa]">
        <div
          v-for="group in mainRows"
          :key="group.id"
          :data-list-group-id="group.id"
          class="cursor-pointer px-3.5 py-2.5 transition"
          :class="selectedGroupId === group.id
            ? 'bg-[#eef5ff] border-l-[3px] border-l-[#185dff]'
            : 'bg-white hover:bg-[#f7fbff]'"
          @click="emit('select', group.id)"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="flex min-w-0 items-center gap-2">
              <span class="h-2 w-2 flex-shrink-0 rounded-full" :class="zoneDotClass(group.zone)" />
              <span class="truncate text-[13.5px] font-semibold text-[#081b4b]">{{ group.name }}</span>
              <StarIcon
                v-if="group.totalControl"
                class="h-3.5 w-3.5 flex-shrink-0 fill-amber-400 text-amber-500"
              />
            </div>
            <span class="flex-shrink-0 text-[13.5px] font-bold tabular-nums text-[#081b4b]">
              {{ group.totalStock }}
            </span>
          </div>

          <div class="mt-0.5 flex items-center justify-between gap-2 pl-4 text-[11.5px] text-[#7584a7] tabular-nums">
            <div>
              <span :class="group.retailStock === 0 ? 'font-semibold text-rose-600' : ''">{{ group.retailStock }} р</span>
              <span> · </span>
              <span :class="group.warehouseStock > 0 ? 'font-semibold text-sky-700' : ''">{{ group.warehouseStock }} ск</span>
            </div>

            <div class="truncate">
              <template v-if="archivedMode">
                <button
                  type="button"
                  class="font-semibold text-[#1759ed] hover:underline"
                  @click.stop="emit('restore-one', group.id)"
                >
                  Вернуть
                </button>
              </template>
              <span v-else-if="group.onlyWarehouseCount > 0" class="font-semibold text-sky-700">
                со склада {{ group.onlyWarehouseCount }}
              </span>
              <span v-else-if="group.pendingProcurementQty > 0" class="font-semibold text-indigo-700">
                в #{{ group.pendingProcurementNumbers[0] }}
              </span>
              <span v-else-if="group.atRiskHits.length > 0" class="font-semibold text-amber-700">
                хит ~{{ group.atRiskHits[0].daysLeft }} дн
              </span>
              <span v-else-if="group.daysLeft !== null">~{{ group.daysLeft }} дн</span>
              <span v-else-if="group.redThreshold">порог {{ group.redThreshold }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Свёрнутые мёртвые нули (только в Красной зоне) -->
      <div
        v-if="!transferOnly && !archivedMode && zoneFilter === 'red' && dormantGroups.length > 0"
        class="border-t border-[#eaf0f9] bg-[#f8fbff]"
        data-test="v2-dormant-section"
      >
        <div class="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
          <button
            type="button"
            class="font-semibold text-[#5d7099] hover:text-[#081b4b]"
            data-test="v2-toggle-dormant"
            @click="showDormant = !showDormant"
          >
            Давно в нуле · {{ dormantGroups.length }} {{ showDormant ? '▴' : '▾' }}
          </button>
          <button
            type="button"
            class="font-semibold text-rose-600 hover:underline disabled:opacity-50"
            :disabled="bulkBusy"
            data-test="v2-discontinue-all-dormant"
            @click="discontinueAllDormant"
          >
            В снятые
          </button>
        </div>

        <div v-if="showDormant" class="divide-y divide-[#eef3fa] border-t border-[#eef3fa]">
          <div
            v-for="group in dormantGroups"
            :key="group.id"
            class="flex items-center justify-between gap-2 px-3.5 py-2 text-xs hover:bg-white"
          >
            <button
              type="button"
              class="min-w-0 flex-1 truncate text-left font-medium text-[#425778]"
              @click="emit('select', group.id)"
            >
              {{ group.name }}
            </button>
            <button
              v-if="!group.isSynthetic"
              type="button"
              class="flex-shrink-0 font-semibold text-rose-600 hover:underline"
              :disabled="bulkBusy"
              @click="emit('discontinue-one', group.id)"
            >
              Снять
            </button>
          </div>
        </div>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { ChevronDownIcon, MagnifyingGlassIcon, StarIcon } from "@heroicons/vue/24/outline";
import type { ProcurementV2Group, ProcurementV2Overview, ProcurementV2Zone } from "@/stores/crm";

const props = defineProps<{
  groups: ProcurementV2Group[];
  totalControl: ProcurementV2Group[];
  summary: ProcurementV2Overview["summary"];
  categories: ProcurementV2Overview["categories"];
  zoneFilter: ProcurementV2Zone;
  transferOnly: boolean;
  archivedMode: boolean;
  archivedCount: number;
  searchQuery: string;
  categoryFilter: string;
  selectedGroupId: string | null;
  bulkBusy?: boolean;
}>();

const emit = defineEmits<{
  (e: "update:zoneFilter", value: ProcurementV2Zone): void;
  (e: "update:transferOnly", value: boolean): void;
  (e: "update:archivedMode", value: boolean): void;
  (e: "update:searchQuery", value: string): void;
  (e: "update:categoryFilter", value: string): void;
  (e: "select", groupId: string): void;
  (e: "bulk-transfer"): void;
  (e: "discontinue-one", groupId: string): void;
  (e: "discontinue-dormant", groupIds: string[]): void;
  (e: "restore-one", groupId: string): void;
}>();

const tcCollapsed = ref(false);
const showDormant = ref(false);

const mainRows = computed(() => {
  if (props.archivedMode || props.transferOnly) return props.groups;
  if (props.zoneFilter === "red") {
    return props.groups.filter((g) => !g.isDormantZero);
  }
  return props.groups;
});

const dormantGroups = computed(() => {
  if (props.archivedMode || props.transferOnly || props.zoneFilter !== "red") return [];
  return props.groups.filter((g) => g.isDormantZero);
});

function selectZone(zone: ProcurementV2Zone) {
  emit("update:archivedMode", false);
  emit("update:transferOnly", false);
  emit("update:zoneFilter", zone);
}

function toggleTransferOnly() {
  emit("update:archivedMode", false);
  emit("update:transferOnly", !props.transferOnly);
}

function toggleArchivedMode() {
  emit("update:transferOnly", false);
  emit("update:archivedMode", !props.archivedMode);
}

function discontinueAllDormant() {
  const ids = dormantGroups.value.filter((g) => !g.isSynthetic).map((g) => g.id);
  if (!ids.length) return;
  if (!confirm(`Перенести ${ids.length} пустых линеек без продаж в «Снятые»?`)) return;
  emit("discontinue-dormant", ids);
}

function zoneDotClass(zone: ProcurementV2Zone) {
  if (zone === "red") return "bg-rose-500";
  if (zone === "yellow") return "bg-amber-400";
  return "bg-emerald-500";
}
</script>

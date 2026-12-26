<template>
  <div class="space-y-4" data-test="v2-history-tab">
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div class="crm-ref-card p-4">
        <div class="text-[11px] font-extrabold uppercase tracking-wider text-[#8898b5]">
          Ожидают приёмки (черновики)
        </div>
        <div class="mt-2 flex items-baseline justify-between">
          <span class="text-2xl font-extrabold text-[#081b4b] tabular-nums">{{ draftCount }}</span>
          <span class="text-sm font-bold text-[#1759ed] tabular-nums">{{ formatCurrency(draftAmount) }}</span>
        </div>
      </div>
      <div class="crm-ref-card p-4">
        <div class="text-[11px] font-extrabold uppercase tracking-wider text-[#8898b5]">
          Завершённые закупки
        </div>
        <div class="mt-2 flex items-baseline justify-between">
          <span class="text-2xl font-extrabold text-[#081b4b] tabular-nums">{{ completedCount }}</span>
          <span class="text-sm font-bold text-emerald-700 tabular-nums">{{ formatCurrency(completedAmount) }}</span>
        </div>
      </div>
      <div class="crm-ref-card p-4 flex flex-col justify-between gap-2">
        <div class="text-[11px] font-extrabold uppercase tracking-wider text-[#8898b5]">
          Фильтр списка
        </div>
        <div class="crm-ref-segment w-full justify-between">
          <button
            type="button"
            :class="statusFilter === 'all' ? 'is-active' : ''"
            @click="statusFilter = 'all'"
          >
            Все
          </button>
          <button
            type="button"
            :class="statusFilter === 'draft' ? 'is-active' : ''"
            @click="statusFilter = 'draft'"
          >
            Черновики
          </button>
          <button
            type="button"
            :class="statusFilter === 'completed' ? 'is-active' : ''"
            @click="statusFilter = 'completed'"
          >
            Проведены
          </button>
        </div>
      </div>
    </div>

    <div class="crm-ref-card overflow-hidden">
      <div v-if="loading" class="py-14 text-center text-sm text-[#7584a7]">
        Загружаем закупки…
      </div>

      <div v-else-if="!filteredProcurements.length" class="crm-ref-empty m-4">
        <div class="crm-ref-empty-symbol">0</div>
        <b>Закупок пока нет</b>
        <span>Создайте документ по накладной поставщика — здесь же удобно принять коробку и распределить товар на склад</span>
      </div>

      <div v-else class="overflow-x-auto">
        <table class="crm-ref-table min-w-[820px]">
          <thead>
            <tr>
              <th>№</th>
              <th>Поставщик</th>
              <th>Сотрудники</th>
              <th>Сумма</th>
              <th>Статус</th>
              <th>Создана</th>
              <th class="text-right">Действия</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in filteredProcurements" :key="p.id">
              <td class="font-extrabold tabular-nums">#{{ p.procurement_number }}</td>
              <td>
                <div class="font-bold text-[#081b4b]">{{ p.supplier_name || 'Без поставщика' }}</div>
                <div v-if="p.notes" class="text-xs text-[#7584a7] truncate max-w-[260px]">{{ p.notes }}</div>
              </td>
              <td class="text-xs text-[#4a5f8c]">
                <div>Создал: {{ p.created_by_name || '—' }}</div>
                <div v-if="p.accepted_by_name">Принял: {{ p.accepted_by_name }}</div>
              </td>
              <td class="font-bold tabular-nums">{{ formatCurrency(p.total_amount) }}</td>
              <td>
                <span
                  class="inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold"
                  :class="p.status === 'draft' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'"
                >
                  {{ p.status === 'draft' ? 'Черновик (ждёт приёмки)' : 'Завершена' }}
                </span>
              </td>
              <td class="text-xs text-[#7584a7] tabular-nums">{{ formatDate(p.created_at) }}</td>
              <td class="text-right">
                <div class="flex justify-end gap-2">
                  <button
                    v-if="p.status === 'draft'"
                    type="button"
                    class="crm-ref-chip-button crm-ref-chip-button--primary"
                    data-test="v2-history-receive-btn"
                    @click="emit('open-details', p.id)"
                  >
                    Принять и распределить
                  </button>
                  <button
                    v-else
                    type="button"
                    class="crm-ref-chip-button"
                    @click="emit('open-details', p.id)"
                  >
                    Подробнее
                  </button>
                  <button
                    v-if="p.status === 'draft'"
                    type="button"
                    class="crm-ref-chip-button"
                    @click="emit('edit', p.id)"
                  >
                    Состав
                  </button>
                  <button
                    type="button"
                    class="crm-ref-chip-button crm-ref-chip-button--danger"
                    @click="emit('delete', p.id)"
                  >
                    Удалить
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import type { Procurement } from "@/stores/crm";

const props = defineProps<{
  procurements: Procurement[];
  loading: boolean;
  searchQuery: string;
}>();

const emit = defineEmits<{
  (e: "open-details", id: string): void;
  (e: "edit", id: string): void;
  (e: "delete", id: string): void;
}>();

const statusFilter = ref<"all" | "draft" | "completed">("all");

const draftCount = computed(() => props.procurements.filter((p) => p.status === "draft").length);
const draftAmount = computed(() =>
  props.procurements
    .filter((p) => p.status === "draft")
    .reduce((sum, p) => sum + Number(p.total_amount || 0), 0),
);
const completedCount = computed(() => props.procurements.filter((p) => p.status === "completed").length);
const completedAmount = computed(() =>
  props.procurements
    .filter((p) => p.status === "completed")
    .reduce((sum, p) => sum + Number(p.total_amount || 0), 0),
);

const filteredProcurements = computed(() => {
  const q = props.searchQuery.trim().toLowerCase();
  return props.procurements.filter((p) => {
    if (statusFilter.value !== "all" && p.status !== statusFilter.value) return false;
    if (!q) return true;
    return (
      `#${p.procurement_number}`.includes(q)
      || (p.supplier_name || "").toLowerCase().includes(q)
      || (p.notes || "").toLowerCase().includes(q)
    );
  });
});

function formatCurrency(value: number) {
  return `${Number(value || 0).toFixed(2)} BYN`;
}

function formatDate(value: string) {
  if (!value) return "—";
  const d = new Date(value.includes("T") ? value : value.replace(" ", "T") + "Z");
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}
</script>

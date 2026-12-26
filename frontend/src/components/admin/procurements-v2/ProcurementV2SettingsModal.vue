<template>
  <AdminModal
    :isOpen="isOpen"
    title="Настройки расчёта зон"
    description="Как «Закупки 2.0» определяют Красную, Жёлтую и Зелёную зоны."
    size="md"
    :showActions="false"
    @close="emit('close')"
    @cancel="emit('close')"
  >
    <form class="space-y-4" @submit.prevent="save">
      <label class="block">
        <span class="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#5d7099]">
          Режим определения зон
        </span>
        <select v-model="form.zoneMode" class="crm-ref-select">
          <option value="combined">Пороги + Продажи (рекомендуется — берёт более срочный сигнал)</option>
          <option value="velocity">Только по скорости продаж (хватит на N дней)</option>
          <option value="thresholds">Только по ручным порогам (в штуках)</option>
        </select>
      </label>

      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block">
          <span class="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#5d7099]">
            Красная зона (&lt; дней)
          </span>
          <input
            v-model.number="form.redDays"
            type="number"
            min="1"
            max="60"
            class="crm-ref-input"
          />
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#5d7099]">
            Жёлтая зона (≤ дней)
          </span>
          <input
            v-model.number="form.yellowDays"
            type="number"
            min="2"
            max="180"
            class="crm-ref-input"
          />
        </label>
      </div>

      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block">
          <span class="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#5d7099]">
            Окно продаж
          </span>
          <select v-model.number="form.salesWindowDays" class="crm-ref-select">
            <option :value="7">7 дней</option>
            <option :value="14">14 дней</option>
            <option :value="30">30 дней</option>
            <option :value="60">60 дней</option>
            <option :value="90">90 дней</option>
          </select>
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#5d7099]">
            Неликвид (0 продаж)
          </span>
          <select v-model.number="form.deadStockDays" class="crm-ref-select">
            <option :value="30">30 дней</option>
            <option :value="60">60 дней</option>
            <option :value="90">90 дней</option>
            <option :value="120">120 дней</option>
          </select>
        </label>
      </div>

      <p v-if="errorText" class="text-xs font-semibold text-rose-600">{{ errorText }}</p>

      <div class="flex gap-3 pt-2">
        <button
          type="submit"
          class="crm-ref-button crm-ref-button--primary flex-1"
          :disabled="saving"
        >
          {{ saving ? 'Сохраняем…' : 'Сохранить настройки' }}
        </button>
        <button
          type="button"
          class="crm-ref-button crm-ref-button--gray flex-1"
          :disabled="saving"
          @click="emit('close')"
        >
          Отмена
        </button>
      </div>
    </form>
  </AdminModal>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from "vue";
import AdminModal from "@/components/AdminModal.vue";
import type { ProcurementV2Settings } from "@/stores/crm";

const props = defineProps<{
  isOpen: boolean;
  settings: ProcurementV2Settings;
  saving?: boolean;
}>();

const emit = defineEmits<{
  (e: "close"): void;
  (e: "save", settings: ProcurementV2Settings): void;
}>();

const form = reactive<ProcurementV2Settings>({
  redDays: 5,
  yellowDays: 14,
  salesWindowDays: 30,
  zoneMode: "combined",
  deadStockDays: 60,
});
const errorText = ref("");

watch(
  () => [props.isOpen, props.settings] as const,
  ([open, s]) => {
    if (!open || !s) return;
    form.redDays = s.redDays;
    form.yellowDays = s.yellowDays;
    form.salesWindowDays = s.salesWindowDays;
    form.zoneMode = s.zoneMode;
    form.deadStockDays = s.deadStockDays;
    errorText.value = "";
  },
  { immediate: true },
);

function save() {
  errorText.value = "";
  if (!Number.isInteger(form.redDays) || form.redDays < 1 || form.redDays > 60) {
    errorText.value = "Красная зона должна быть от 1 до 60 дней";
    return;
  }
  if (!Number.isInteger(form.yellowDays) || form.yellowDays <= form.redDays || form.yellowDays > 180) {
    errorText.value = "Жёлтая зона должна быть больше красной (до 180 дней)";
    return;
  }
  emit("save", { ...form });
}
</script>

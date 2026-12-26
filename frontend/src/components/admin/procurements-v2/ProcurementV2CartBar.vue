<template>
  <div
    v-if="itemCount > 0"
    class="sticky bottom-3 z-30 mt-4 rounded-2xl border border-[#185dff]/30 bg-white px-4 py-3 shadow-xl"
    data-test="v2-cart-bar"
  >
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span class="text-sm font-extrabold text-[#081b4b] tabular-nums">
          К заказу: {{ itemCount }} поз. · {{ totalQuantity }} шт (~{{ estimatedAmount.toFixed(2) }} BYN)
        </span>
        <span v-if="liquidCashBalance > 0" class="text-xs font-medium text-[#7584a7] tabular-nums">
          В кассе и выручке: {{ liquidCashBalance.toFixed(0) }} BYN
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="crm-ref-chip-button"
          data-test="v2-cart-copy-tg"
          @click="emit('copy-telegram', false)"
        >
          Скопировать для Telegram
        </button>
        <button
          type="button"
          class="crm-ref-chip-button crm-ref-chip-button--danger"
          @click="emit('clear')"
        >
          Очистить
        </button>
        <button
          type="button"
          class="crm-ref-button crm-ref-button--primary !py-2 text-xs"
          data-test="v2-cart-to-invoice"
          @click="emit('create-invoice')"
        >
          Создать закупку
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  itemCount: number;
  totalQuantity: number;
  estimatedAmount: number;
  liquidCashBalance: number;
}>();

const emit = defineEmits<{
  (e: "clear"): void;
  (e: "copy-telegram", includePrices: boolean): void;
  (e: "create-invoice"): void;
}>();
</script>

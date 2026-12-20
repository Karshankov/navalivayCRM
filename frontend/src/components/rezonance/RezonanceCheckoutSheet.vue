<template>
  <CustomerModalShell :open="open" :title="title" bottom max-width="450px" @close="$emit('close')">
    <div class="rz-sheet-content"><slot /></div>
    <template #footer><slot name="footer" /></template>
  </CustomerModalShell>
</template>

<script setup lang="ts">
import CustomerModalShell from "@/components/CustomerModalShell.vue";

defineProps<{ open: boolean; title: string }>();
defineEmits<{ close: [] }>();
</script>

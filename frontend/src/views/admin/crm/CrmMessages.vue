<template>
  <div class="tg-messages-page">
    <MessengerWorkspace />
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue';
import MessengerWorkspace from '@/components/admin/messenger/MessengerWorkspace.vue';
import { useMessengerStore } from '@/stores/messenger';

const store = useMessengerStore();

onMounted(() => {
  void store.init();
});
</script>

<style scoped>
.tg-messages-page {
  height: 100%;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

@media (max-width: 768px) {
  .tg-messages-page {
    height: 100dvh;
  }
}
</style>

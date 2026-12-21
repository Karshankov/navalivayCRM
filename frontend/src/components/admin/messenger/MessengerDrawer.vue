<template>
  <Teleport to="body">
    <Transition name="tg-drawer">
      <div v-if="store.drawerOpen" class="tg-drawer-backdrop" @click.self="store.closeDrawer()">
        <div class="tg-drawer-panel tg-crm" :data-theme="store.theme">
          <div class="tg-drawer-topbar">
            <strong>💬 Быстрый чат</strong>
            <div class="tg-drawer-topbar__actions">
              <button type="button" class="tg-drawer-btn" @click="openFullScreen">
                На весь экран ↗
              </button>
              <button type="button" class="tg-drawer-btn" @click="store.closeDrawer()">✕</button>
            </div>
          </div>
          <div class="tg-drawer-content">
            <MessengerWorkspace compact />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useMessengerStore } from '@/stores/messenger';
import MessengerWorkspace from './MessengerWorkspace.vue';
import './messenger-theme.css';

const store = useMessengerStore();
const router = useRouter();

function openFullScreen() {
  store.closeDrawer();
  void router.push('/admin/crm/messages');
}
</script>

<style scoped>
.tg-drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 95;
  background: rgba(8, 27, 75, 0.35);
  backdrop-filter: blur(2px);
  display: flex;
  justify-content: flex-end;
}
.tg-drawer-panel {
  width: min(860px, 100vw);
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--tg-surface);
  box-shadow: -16px 0 48px rgba(8, 27, 75, 0.22);
}
.tg-drawer-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-bottom: 1px solid var(--tg-border);
  font-size: 14px;
}
.tg-drawer-topbar__actions {
  display: flex;
  gap: 8px;
}
.tg-drawer-btn {
  border: 1px solid var(--tg-border);
  background: var(--tg-surface-muted);
  color: var(--tg-ink);
  border-radius: 8px;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.tg-drawer-content {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.tg-drawer-enter-active,
.tg-drawer-leave-active {
  transition: opacity 180ms ease;
}
.tg-drawer-enter-from,
.tg-drawer-leave-to {
  opacity: 0;
}
</style>

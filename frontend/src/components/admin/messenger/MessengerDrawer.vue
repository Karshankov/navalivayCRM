<template>
  <Teleport to="body">
    <Transition name="tg-drawer">
      <div v-if="store.drawerOpen" class="tg-drawer-backdrop" @click.self="store.closeDrawer()">
        <div class="tg-drawer-panel tg-crm" :data-theme="store.theme">
          <div class="tg-drawer-topbar">
            <strong class="tg-drawer-title">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
              Быстрый чат
            </strong>
            <div class="tg-drawer-topbar__actions">
              <button type="button" class="tg-drawer-btn" @click="store.toggleTheme()">
                {{ store.theme === 'dark' ? '☀ Белая тема' : '☾ Тёмная тема' }}
              </button>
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
  background: rgba(0, 0, 0, 0.5);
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
  background: var(--tg-surface);
  font-size: 14px;
}
.tg-drawer-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--tg-ink);
  font-weight: 750;
}
.tg-drawer-title svg {
  color: var(--tg-accent);
}
.tg-drawer-topbar__actions {
  display: flex;
  gap: 7px;
}
.tg-drawer-btn {
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-btn-gray-bg);
  color: var(--tg-btn-gray-ink);
  border-radius: 9px;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 120ms ease, color 120ms ease;
}
.tg-drawer-btn:hover {
  border-color: var(--tg-accent);
  color: var(--tg-accent);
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

<template>
  <Teleport to="body">
    <div
      v-if="store.incomingToasts.length"
      class="tg-crm tg-inc-toasts"
      :data-theme="store.theme"
      data-chats-portal="true"
      data-test="messenger-incoming-toasts"
      role="status"
      aria-live="polite"
      @mouseenter="paused = true"
      @mouseleave="paused = false"
    >
      <TransitionGroup name="tg-inc-toast">
        <div
          v-for="toast in store.incomingToasts"
          :key="toast.id"
          class="tg-inc-toast"
          data-test="messenger-incoming-toast"
          :data-peer-id="toast.peerId"
          @click="openToastChat(toast)"
        >
          <span class="tg-inc-toast__bar" aria-hidden="true" />
          <div class="tg-inc-toast__avatar" :style="{ background: avatarBg(toast.peerId) }">
            <img
              v-if="!failedAvatars[`${toast.accountId}:${toast.peerId}`]"
              :src="avatarUrl(toast.accountId, toast.peerId)"
              :alt="toast.title"
              @error="failedAvatars[`${toast.accountId}:${toast.peerId}`] = true"
            />
            <span v-else>{{ initials(toast.title) }}</span>
            <i class="tg-inc-toast__pulse" aria-hidden="true" />
          </div>

          <div class="tg-inc-toast__body">
            <div class="tg-inc-toast__head">
              <strong class="tg-inc-toast__title">{{ toast.title }}</strong>
              <span v-if="toast.orderNumber" class="tg-inc-toast__order">#{{ toast.orderNumber }}</span>
              <span class="tg-inc-toast__tag">Новое</span>
            </div>
            <p class="tg-inc-toast__text">{{ formatPreview(toast) }}</p>
            <span class="tg-inc-toast__cta">Нажмите, чтобы открыть чат →</span>
          </div>

          <button
            type="button"
            class="tg-inc-toast__close"
            data-test="messenger-incoming-toast-close"
            title="Скрыть уведомление"
            aria-label="Скрыть уведомление"
            @click.stop="store.dismissIncomingToast(toast.id)"
          >
            ✕
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useMessengerStore, type IncomingChatToast } from '@/stores/messenger';
import { useAdminStore } from '@/stores/admin';
import './messenger-theme.css';

const AUTO_DISMISS_MS = 9000;

const store = useMessengerStore();
const adminStore = useAdminStore();
const route = useRoute();
const router = useRouter();

const paused = ref(false);
const failedAvatars = ref<Record<string, boolean>>({});
const remainingMsById = new Map<string, number>();

let tickTimer: ReturnType<typeof setInterval> | null = null;
let lastTickAt = Date.now();

function startTickerIfNeeded() {
  if (tickTimer || !store.incomingToasts.length) return;
  lastTickAt = Date.now();
  tickTimer = setInterval(() => {
    const now = Date.now();
    const delta = now - lastTickAt;
    lastTickAt = now;
    if (paused.value) return;
    const toDismiss: string[] = [];
    for (const toast of store.incomingToasts) {
      const prev = remainingMsById.get(toast.id) ?? AUTO_DISMISS_MS;
      const next = prev - delta;
      if (next <= 0) {
        toDismiss.push(toast.id);
      } else {
        remainingMsById.set(toast.id, next);
      }
    }
    for (const id of toDismiss) {
      remainingMsById.delete(id);
      store.dismissIncomingToast(id);
    }
    if (!store.incomingToasts.length && tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  }, 400);
}

watch(
  () => store.incomingToasts.map((t) => t.id),
  (ids) => {
    const idSet = new Set(ids);
    for (const key of Array.from(remainingMsById.keys())) {
      if (!idSet.has(key)) remainingMsById.delete(key);
    }
    for (const id of ids) {
      if (!remainingMsById.has(id)) {
        remainingMsById.set(id, AUTO_DISMISS_MS);
      }
    }
    if (ids.length) {
      startTickerIfNeeded();
    } else if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
});

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #0ea5ff, #185dff)',
  'linear-gradient(135deg, #14b8a6, #0d9488)',
  'linear-gradient(135deg, #3b82f6, #1d4ed8)',
  'linear-gradient(135deg, #10b981, #059669)',
  'linear-gradient(135deg, #f59e0b, #d97706)',
  'linear-gradient(135deg, #f43f5e, #e11d48)',
];

function avatarBg(seed: string) {
  let hash = 0;
  const s = String(seed || '0');
  for (let i = 0; i < s.length; i++) hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

function avatarUrl(accountId: string, peerId: string) {
  const token = adminStore.token || '';
  return `/api/admin/crm/messenger/avatar/${encodeURIComponent(accountId)}/${encodeURIComponent(peerId)}?token=${encodeURIComponent(token)}`;
}

function initials(name: string) {
  return String(name || '?').trim().slice(0, 1).toUpperCase();
}

function formatPreview(toast: IncomingChatToast): string {
  if (toast.text && toast.text.trim()) return toast.text.trim();
  const labels: Record<string, string> = {
    photo: '📷 Фото',
    video: '🎥 Видео',
    voice: '🎤 Голосовое сообщение',
    video_note: '⭕ Видеосообщение',
    sticker: '🎭 Стикер',
    gif: 'GIF-анимация',
    document: '📎 Файл',
  };
  return (toast.mediaType && labels[toast.mediaType]) || 'Новое сообщение';
}

async function openToastChat(toast: IncomingChatToast) {
  store.dismissIncomingToast(toast.id);
  const norm = route.path.replace(/\/$/, '');
  if (norm === '/admin/crm/orders' || norm === '/admin/crm/messages') {
    await store.openChatInDrawer({
      accountId: toast.accountId,
      peerId: toast.peerId,
    });
    return;
  }
  await router.push({
    path: '/admin/crm/messages',
    query: {
      peer: toast.peerId,
      ...(toast.accountId ? { account: toast.accountId } : {}),
    },
  });
}
</script>

<style scoped>
.tg-inc-toasts {
  position: fixed;
  top: 16px;
  right: 16px;
  z-index: 210;
  width: min(368px, calc(100vw - 24px));
  display: flex;
  flex-direction: column;
  gap: 10px;
  pointer-events: none;
}

.tg-inc-toast {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 11px;
  padding: 12px 12px 11px 15px;
  border-radius: 16px;
  background: var(--tg-surface);
  border: 1.5px solid rgba(239, 68, 68, 0.45);
  box-shadow: 0 14px 36px rgba(225, 29, 72, 0.18), 0 4px 12px rgba(8, 27, 75, 0.1);
  color: var(--tg-ink);
  cursor: pointer;
  pointer-events: auto;
  overflow: hidden;
  transition: transform 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
  animation: tg-inc-toast-glow 1.8s ease-in-out infinite;
}

.tg-inc-toast:hover {
  transform: translateY(-2px);
  border-color: #ef4444;
  box-shadow: 0 18px 40px rgba(225, 29, 72, 0.25), 0 6px 14px rgba(8, 27, 75, 0.14);
}

.tg-crm[data-theme="dark"] .tg-inc-toast {
  background: #141f36;
  border-color: rgba(251, 113, 133, 0.55);
  box-shadow: 0 16px 40px rgba(2, 6, 23, 0.65), 0 0 0 1px rgba(244, 63, 94, 0.24);
}

.tg-inc-toast__bar {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 4px;
  background: linear-gradient(180deg, #ff5f52 0%, #e11d48 100%);
}

.tg-inc-toast__avatar {
  position: relative;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  color: #fff;
  font-size: 15px;
  font-weight: 700;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  margin-top: 1px;
  box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.45);
}

.tg-inc-toast__avatar img {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
  display: block;
}

.tg-inc-toast__pulse {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #ef4444;
  border: 2px solid var(--tg-surface);
  animation: tg-inc-dot-ping 1.2s ease-out infinite;
}

.tg-inc-toast__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.tg-inc-toast__head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.tg-inc-toast__title {
  font-size: 13.5px;
  font-weight: 750;
  color: var(--tg-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tg-inc-toast__order {
  padding: 1px 6px;
  border-radius: 6px;
  background: var(--tg-accent-soft);
  color: var(--tg-accent);
  font-size: 10.5px;
  font-weight: 700;
  flex-shrink: 0;
}

.tg-inc-toast__tag {
  padding: 1px 6px;
  border-radius: 999px;
  background: linear-gradient(115deg, #ff5f52, #e11d48);
  color: #fff;
  font-size: 9.5px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  flex-shrink: 0;
}

.tg-inc-toast__text {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.38;
  color: var(--tg-ink-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}

.tg-inc-toast__cta {
  font-size: 11px;
  font-weight: 700;
  color: var(--tg-danger-solid);
  margin-top: 2px;
}

.tg-inc-toast__close {
  width: 24px;
  height: 24px;
  border-radius: 8px;
  border: 0;
  background: transparent;
  color: var(--tg-ink-muted);
  font-size: 12px;
  font-weight: 700;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 120ms ease, color 120ms ease;
}

.tg-inc-toast__close:hover {
  background: var(--tg-surface-hover);
  color: var(--tg-ink);
}

.tg-inc-toast-enter-active,
.tg-inc-toast-leave-active {
  transition: opacity 200ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.tg-inc-toast-enter-from {
  opacity: 0;
  transform: translateX(24px) scale(0.96);
}

.tg-inc-toast-leave-to {
  opacity: 0;
  transform: translateX(20px) scale(0.96);
}

@keyframes tg-inc-toast-glow {
  0%, 100% {
    border-color: rgba(239, 68, 68, 0.42);
  }
  50% {
    border-color: #ef4444;
  }
}

@keyframes tg-inc-dot-ping {
  0% {
    box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.72);
  }
  70% {
    box-shadow: 0 0 0 8px rgba(239, 68, 68, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(239, 68, 68, 0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .tg-inc-toast,
  .tg-inc-toast__pulse {
    animation: none !important;
  }
}
</style>

<template>
  <Teleport to="body">
    <div v-if="open" class="tg-crm tg-am-backdrop" :data-theme="store.theme" data-chats-portal="true" @click.self="$emit('close')">
    <div class="tg-am-modal">
      <header class="tg-am-head">
        <div>
          <h3>⚙️ Управление Telegram-аккаунтами</h3>
          <p>Переподключение, смена прокси, основной аккаунт для авто-уведомлений</p>
        </div>
        <button type="button" class="tg-am-close" @click="$emit('close')">✕</button>
      </header>

      <div class="tg-am-body">
        <div v-if="!store.accounts.length" class="tg-am-empty">
          Аккаунты ещё не подключены.
        </div>

        <div v-for="acc in store.accounts" :key="acc.id" class="tg-am-card">
          <div class="tg-am-card__top">
            <div class="tg-am-card__info">
              <div class="tg-am-card__title">
                <span class="tg-am-dot" :class="acc.connected ? 'ok' : 'err'" />
                <strong>{{ acc.label || (acc.username ? `@${acc.username}` : acc.id) }}</strong>
                <span v-if="acc.is_default" class="tg-am-badge">Основной</span>
              </div>
              <div class="tg-am-card__meta">
                <span v-if="acc.username">@{{ acc.username }}</span>
                <span v-if="acc.phone">{{ acc.phone }}</span>
                <span>Статус: {{ acc.connected ? 'Подключён' : (acc.status || 'Отключён') }}</span>
              </div>
              <div v-if="acc.last_error" class="tg-am-err">{{ acc.last_error }}</div>
            </div>

            <div class="tg-am-card__btns">
              <button
                type="button"
                class="tg-am-btn"
                :disabled="busyId === acc.id"
                title="Переподключить сессию"
                @click="reconnect(acc.id)"
              >
                ↻
              </button>
              <button
                type="button"
                class="tg-am-btn"
                title="Настроить имя и прокси"
                @click="startEdit(acc)"
              >
                ✎
              </button>
              <button
                v-if="!acc.is_default"
                type="button"
                class="tg-am-btn"
                :disabled="busyId === acc.id"
                title="Сделать основным для CRM"
                @click="setDefault(acc.id)"
              >
                ★
              </button>
              <button
                type="button"
                class="tg-am-btn tg-am-btn--danger"
                :disabled="busyId === acc.id"
                title="Отключить и удалить из CRM"
                @click="removeAccount(acc.id)"
              >
                🗑
              </button>
            </div>
          </div>

          <!-- Форма редактирования имени и прокси -->
          <div v-if="editingId === acc.id" class="tg-am-edit">
            <div class="tg-am-field">
              <label>Название в CRM</label>
              <input v-model="editForm.label" type="text" placeholder="Основной менеджер" />
            </div>

            <div class="tg-am-proxy-grid">
              <select v-model="editForm.proxyType">
                <option value="none">Без прокси (системный)</option>
                <option value="socks5">SOCKS5</option>
                <option value="socks4">SOCKS4</option>
                <option value="mtproxy">MTProxy</option>
              </select>
              <template v-if="editForm.proxyType !== 'none'">
                <input v-model="editForm.proxyHost" type="text" placeholder="IP / Host" />
                <input v-model="editForm.proxyPort" type="number" placeholder="Порт" />
                <input
                  v-if="editForm.proxyType === 'mtproxy'"
                  v-model="editForm.proxySecret"
                  type="text"
                  placeholder="MTProxy secret"
                />
                <template v-else>
                  <input v-model="editForm.proxyUser" type="text" placeholder="Логин (опц.)" />
                  <input v-model="editForm.proxyPass" type="password" placeholder="Пароль (опц.)" />
                </template>
              </template>
            </div>

            <div class="tg-am-edit__actions">
              <button type="button" class="tg-am-btn" @click="editingId = null">Отмена</button>
              <button type="button" class="tg-am-btn-primary" :disabled="busyId === acc.id" @click="saveEdit(acc.id)">
                {{ busyId === acc.id ? 'Сохраняем…' : 'Сохранить' }}
              </button>
            </div>
          </div>
        </div>

        <button type="button" class="tg-am-btn-primary tg-am-btn-full" @click="$emit('addAccount')">
          + Добавить новый Telegram-аккаунт (QR / SMS)
        </button>
      </div>
    </div>
  </div>
  </Teleport>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useMessengerStore, type MessengerAccount } from '@/stores/messenger';

defineProps<{ open: boolean }>();
defineEmits<{ close: []; addAccount: [] }>();

const store = useMessengerStore();
const busyId = ref<string | null>(null);
const editingId = ref<string | null>(null);

const editForm = reactive({
  label: '',
  proxyType: 'none' as 'none' | 'socks5' | 'socks4' | 'mtproxy',
  proxyHost: '',
  proxyPort: '',
  proxyUser: '',
  proxyPass: '',
  proxySecret: '',
});

function startEdit(acc: MessengerAccount) {
  if (editingId.value === acc.id) {
    editingId.value = null;
    return;
  }
  editingId.value = acc.id;
  editForm.label = acc.label || '';
  editForm.proxyType = 'none';
  editForm.proxyHost = '';
  editForm.proxyPort = '';
  editForm.proxyUser = '';
  editForm.proxyPass = '';
  editForm.proxySecret = '';
}

async function saveEdit(id: string) {
  busyId.value = true ? id : null;
  try {
    const payload: Record<string, any> = { label: editForm.label.trim() };
    if (editForm.proxyType === 'none') {
      payload.proxy = null;
    } else if (editForm.proxyHost.trim() && Number(editForm.proxyPort)) {
      payload.proxy =
        editForm.proxyType === 'mtproxy'
          ? { type: 'mtproxy', ip: editForm.proxyHost.trim(), port: Number(editForm.proxyPort), secret: editForm.proxySecret.trim() }
          : {
              type: editForm.proxyType,
              ip: editForm.proxyHost.trim(),
              port: Number(editForm.proxyPort),
              username: editForm.proxyUser.trim() || undefined,
              password: editForm.proxyPass || undefined,
            };
    }
    await store.apiFetch(`/accounts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    editingId.value = null;
    await store.fetchAccounts();
  } finally {
    busyId.value = null;
  }
}

async function reconnect(id: string) {
  busyId.value = id;
  try {
    await store.apiFetch(`/accounts/${encodeURIComponent(id)}/reconnect`, { method: 'POST' });
    await store.fetchAccounts();
  } finally {
    busyId.value = null;
  }
}

async function setDefault(id: string) {
  busyId.value = id;
  try {
    await store.apiFetch(`/accounts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_default: true }),
    });
    await store.fetchAccounts();
  } finally {
    busyId.value = null;
  }
}

async function removeAccount(id: string) {
  if (!window.confirm('Отключить этот Telegram-аккаунт от CRM?')) return;
  busyId.value = id;
  try {
    await store.apiFetch(`/accounts/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await store.fetchAccounts();
    if (store.activeAccountId === id) {
      store.activeAccountId = store.accounts[0]?.id || '';
      store.activePeerId = '';
      await store.fetchDialogs();
    }
  } finally {
    busyId.value = null;
  }
}
</script>

<style scoped>
.tg-am-backdrop {
  position: fixed;
  inset: 0;
  z-index: 130;
  background: rgba(0, 0, 0, 0.62);
  backdrop-filter: blur(4px);
  display: grid;
  place-items: center;
  padding: 16px;
}
.tg-am-modal {
  width: 100%;
  max-width: 560px;
  max-height: 86vh;
  display: flex;
  flex-direction: column;
  border-radius: 18px;
  background: var(--tg-surface);
  color: var(--tg-ink);
  border: 1px solid var(--tg-border-strong);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
  overflow: hidden;
}
.tg-am-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 16px 20px;
  border-bottom: 1px solid var(--tg-border);
}
.tg-am-head h3 { margin: 0; font-size: 16px; font-weight: 700; }
.tg-am-head p { margin: 3px 0 0; font-size: 12px; color: var(--tg-ink-secondary); }
.tg-am-close {
  border: 0; background: transparent; color: var(--tg-ink-secondary);
  font-size: 16px; width: 32px; height: 32px; border-radius: 50%; cursor: pointer;
}
.tg-am-close:hover { background: var(--tg-surface-hover); color: var(--tg-ink); }
.tg-am-body {
  padding: 16px 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tg-am-empty { text-align: center; font-size: 13px; color: var(--tg-ink-muted); padding: 16px; }
.tg-am-card {
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tg-am-card__top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
.tg-am-card__info { min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.tg-am-card__title { display: flex; align-items: center; gap: 7px; font-size: 14px; }
.tg-am-dot { width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0; }
.tg-am-dot.ok { background: var(--tg-success); }
.tg-am-dot.err { background: #e53935; }
.tg-am-badge {
  padding: 1px 7px; border-radius: 999px;
  background: var(--tg-accent-soft); color: var(--tg-accent);
  font-size: 10px; font-weight: 700;
}
.tg-am-card__meta { display: flex; flex-wrap: wrap; gap: 8px; font-size: 12px; color: var(--tg-ink-secondary); }
.tg-am-err { font-size: 11px; color: #ef4444; }
.tg-am-card__btns { display: flex; gap: 5px; flex-shrink: 0; }
.tg-am-btn {
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface);
  color: var(--tg-ink);
  border-radius: 8px;
  padding: 4px 9px;
  font-size: 13px;
  cursor: pointer;
}
.tg-am-btn:hover { background: var(--tg-surface-hover); }
.tg-am-btn--danger:hover { border-color: #ef4444; color: #ef4444; }
.tg-am-edit {
  padding-top: 10px;
  border-top: 1px solid var(--tg-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tg-am-field { display: flex; flex-direction: column; gap: 4px; }
.tg-am-field label { font-size: 11px; font-weight: 600; color: var(--tg-ink-secondary); }
.tg-am-edit input,
.tg-am-edit select {
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface);
  color: var(--tg-ink);
  font-size: 12px;
}
.tg-am-proxy-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.tg-am-edit__actions { display: flex; justify-content: flex-end; gap: 6px; }
.tg-am-btn-primary {
  border: 0; border-radius: 10px; padding: 8px 14px;
  background: var(--tg-accent); color: #fff; font-size: 13px; font-weight: 600; cursor: pointer;
}
.tg-am-btn-full { width: 100%; padding: 10px 16px; }
</style>

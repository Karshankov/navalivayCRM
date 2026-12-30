<template>
  <div class="tg-cp-qr-card" data-test="cp-quick-replies-card">
    <div class="tg-cp-qr-card__head">
      <span class="tg-cp-qr-card__title">Быстрые ответы</span>
      <div class="tg-cp-qr-card__head-right">
        <label class="tg-cp-qr-instant" title="Отправлять сообщение сразу по клику, без вставки в поле ввода">
          <input
            type="checkbox"
            :checked="store.quickSendInstant"
            data-test="cp-qr-instant-toggle"
            @change="store.setQuickSendInstant(($event.target as HTMLInputElement).checked)"
          />
          <span>Сразу</span>
        </label>
        <button
          v-if="tab === 'business'"
          type="button"
          class="tg-cp-qr-refresh"
          title="Обновить ответы из Telegram Business"
          aria-label="Обновить ответы из Telegram Business"
          :disabled="refreshingBusiness"
          @click="refreshBusinessReplies"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" :class="{ spinning: refreshingBusiness }">
            <polyline points="23 4 23 10 17 10" />
            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
          </svg>
        </button>
      </div>
    </div>

    <!-- Две переключалки: Шаблоны CRM / Telegram Business -->
    <div class="tg-cp-qr-switch" role="tablist" aria-label="Источник быстрых ответов">
      <button
        type="button"
        role="tab"
        :aria-selected="tab === 'crm'"
        :class="{ active: tab === 'crm' }"
        data-test="cp-qr-tab-crm"
        @click="selectTab('crm')"
      >
        <span>Шаблоны CRM</span>
        <span class="tg-cp-qr-switch__count">{{ crmItems.length }}</span>
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="tab === 'business'"
        :class="{ active: tab === 'business' }"
        data-test="cp-qr-tab-business"
        @click="selectTab('business')"
      >
        <span>Telegram Business</span>
        <span class="tg-cp-qr-switch__count">{{ tgItems.length }}</span>
      </button>
    </div>

    <!-- Список плашек: каждая плашка — ровно одна строка -->
    <div v-if="tab === 'crm'" class="tg-cp-qr-list" data-test="cp-qr-crm-list">
      <div
        v-for="tpl in crmItems"
        :key="tpl.id"
        class="tg-cp-qr-row"
        :class="{ 'tg-cp-qr-row--confirming': confirmingDeleteId === tpl.id }"
        data-test="cp-qr-crm-row"
      >
        <template v-if="confirmingDeleteId === tpl.id">
          <span class="tg-cp-qr-row__confirm-label">Удалить «{{ tpl.title }}»?</span>
          <div class="tg-cp-qr-row__confirm-actions">
            <button
              type="button"
              class="tg-cp-qr-row__confirm-yes"
              :disabled="deletingId === tpl.id"
              data-test="cp-qr-delete-confirm"
              @click.stop="confirmDelete(tpl.id)"
            >
              {{ deletingId === tpl.id ? '…' : 'Да' }}
            </button>
            <button
              type="button"
              class="tg-cp-qr-row__confirm-no"
              :disabled="deletingId === tpl.id"
              @click.stop="confirmingDeleteId = null"
            >
              Нет
            </button>
          </div>
        </template>

        <template v-else>
          <button
            type="button"
            class="tg-cp-qr-row__main"
            :title="tpl.body"
            data-test="cp-qr-crm-select"
            @click="$emit('selectCrm', tpl)"
          >
            <span class="tg-cp-qr-row__title">{{ tpl.title }}</span>
            <span v-if="tpl.shortcut" class="tg-cp-qr-row__shortcut">/{{ tpl.shortcut }}</span>
          </button>

          <div class="tg-cp-qr-row__actions">
            <button
              type="button"
              class="tg-cp-qr-row__ico"
              title="Редактировать шаблон"
              aria-label="Редактировать шаблон"
              data-test="cp-qr-edit-btn"
              @click.stop="openEditModal(tpl)"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
              </svg>
            </button>
            <button
              type="button"
              class="tg-cp-qr-row__ico tg-cp-qr-row__ico--danger"
              title="Удалить шаблон"
              aria-label="Удалить шаблон"
              data-test="cp-qr-delete-btn"
              @click.stop="confirmingDeleteId = tpl.id"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                <path d="M10 11v6" />
                <path d="M14 11v6" />
                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
              </svg>
            </button>
          </div>
        </template>
      </div>

      <p v-if="!crmItems.length" class="tg-cp-qr-empty">
        Шаблонов пока нет — создайте первый ниже
      </p>
    </div>

    <div v-else class="tg-cp-qr-list" data-test="cp-qr-business-list">
      <button
        v-for="item in tgItems"
        :key="item.id"
        type="button"
        class="tg-cp-qr-row tg-cp-qr-row--business"
        :title="item.text || `/${item.name}`"
        data-test="cp-qr-business-select"
        @click="$emit('selectBusiness', item)"
      >
        <span class="tg-cp-qr-row__title">/{{ item.name }}</span>
        <span v-if="item.text" class="tg-cp-qr-row__hint">{{ item.text }}</span>
      </button>

      <p v-if="!tgItems.length" class="tg-cp-qr-empty">
        В Telegram Business этого аккаунта пока нет быстрых ответов (требуется Telegram Premium).
      </p>
    </div>

    <!-- Одна графитовая кнопка «Создать шаблон» -->
    <button
      v-if="tab === 'crm'"
      type="button"
      class="tg-cp-qr-create-btn"
      data-test="cp-qr-create-btn"
      @click="openCreateModal"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <line x1="12" y1="5" x2="12" y2="19" />
        <line x1="5" y1="12" x2="19" y2="12" />
      </svg>
      <span>Создать шаблон</span>
    </button>

    <QuickReplyTemplateModal
      :open="modalOpen"
      :template="editingTemplate"
      @close="closeModal"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useMessengerStore, type CrmQuickReply, type TelegramQuickReply } from '@/stores/messenger';
import QuickReplyTemplateModal from './QuickReplyTemplateModal.vue';

const TAB_STORAGE_KEY = 'navalivay_messenger_cp_qr_tab';

const emit = defineEmits<{
  selectBusiness: [item: TelegramQuickReply];
  selectCrm: [item: CrmQuickReply];
  modalOpenChange: [open: boolean];
}>();

const store = useMessengerStore();
const tgItems = computed(() => store.activeQuickReplies.telegram_business || []);
const crmItems = computed(() => store.activeQuickReplies.crm_templates || []);

function loadSavedTab(): 'crm' | 'business' {
  if (typeof localStorage === 'undefined') return 'crm';
  return localStorage.getItem(TAB_STORAGE_KEY) === 'business' ? 'business' : 'crm';
}

const tab = ref<'crm' | 'business'>(loadSavedTab());
const modalOpen = ref(false);
const editingTemplate = ref<CrmQuickReply | null>(null);
const confirmingDeleteId = ref<string | null>(null);
const deletingId = ref<string | null>(null);
const refreshingBusiness = ref(false);

watch(modalOpen, (open) => {
  emit('modalOpenChange', open);
});

function selectTab(next: 'crm' | 'business') {
  tab.value = next;
  confirmingDeleteId.value = null;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAB_STORAGE_KEY, next);
    } catch { /* ignore */ }
  }
}

function openCreateModal() {
  confirmingDeleteId.value = null;
  editingTemplate.value = null;
  modalOpen.value = true;
}

function openEditModal(tpl: CrmQuickReply) {
  confirmingDeleteId.value = null;
  editingTemplate.value = tpl;
  modalOpen.value = true;
}

function closeModal() {
  modalOpen.value = false;
  editingTemplate.value = null;
}

async function confirmDelete(id: string) {
  deletingId.value = id;
  try {
    await store.deleteCrmTemplate(id);
  } finally {
    deletingId.value = null;
    confirmingDeleteId.value = null;
  }
}

async function refreshBusinessReplies() {
  if (refreshingBusiness.value) return;
  refreshingBusiness.value = true;
  try {
    await store.fetchQuickReplies(true);
  } finally {
    refreshingBusiness.value = false;
  }
}
</script>

<style scoped>
.tg-cp-qr-card {
  padding: 13px;
  border-radius: 15px;
  background: var(--tg-surface-elevated);
  border: 1px solid var(--tg-border);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tg-cp-qr-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.tg-cp-qr-card__title {
  font-size: 10.5px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--tg-ink-muted);
}
.tg-cp-qr-card__head-right {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.tg-cp-qr-instant {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 600;
  color: var(--tg-ink-secondary);
  cursor: pointer;
  user-select: none;
}
.tg-cp-qr-instant input {
  width: 13px;
  height: 13px;
  margin: 0;
  accent-color: #1f2329;
  cursor: pointer;
}
:global(.tg-crm[data-theme="dark"]) .tg-cp-qr-instant input {
  accent-color: var(--tg-accent);
}
.tg-cp-qr-refresh {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface);
  color: var(--tg-ink-secondary);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: color 120ms ease, border-color 120ms ease;
}
.tg-cp-qr-refresh:hover:not(:disabled) {
  color: var(--tg-ink);
  border-color: var(--tg-ink-muted);
}
.tg-cp-qr-refresh svg.spinning {
  animation: tg-qr-spin 700ms linear infinite;
}
@keyframes tg-qr-spin {
  to { transform: rotate(360deg); }
}

/* Переключатель Шаблоны CRM / Telegram Business */
.tg-cp-qr-switch {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 3px;
  padding: 3px;
  border-radius: 11px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
}
.tg-cp-qr-switch button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 0;
  border: 0;
  border-radius: 8px;
  padding: 6px 6px;
  background: transparent;
  color: var(--tg-ink-secondary);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 130ms ease, color 130ms ease, box-shadow 130ms ease;
}
.tg-cp-qr-switch button:hover {
  color: var(--tg-ink);
}
.tg-cp-qr-switch button.active {
  background: var(--tg-surface);
  color: var(--tg-ink);
  font-weight: 700;
  box-shadow: 0 2px 6px rgba(8, 27, 75, 0.08);
}
.tg-cp-qr-switch__count {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--tg-ink-muted);
  font-variant-numeric: tabular-nums;
}
.tg-cp-qr-switch button.active .tg-cp-qr-switch__count {
  color: var(--tg-ink-secondary);
}

/* Список плашек — каждая занимает ровно одну строку */
.tg-cp-qr-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tg-cp-qr-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-height: 36px;
  padding: 0 6px 0 11px;
  border-radius: 10px;
  border: 1px solid var(--tg-border);
  background: var(--tg-surface);
  transition: border-color 120ms ease, background-color 120ms ease, box-shadow 120ms ease;
}
.tg-cp-qr-row:hover {
  border-color: var(--tg-border-strong);
  box-shadow: 0 2px 8px rgba(8, 27, 75, 0.045);
}
.tg-cp-qr-row--confirming {
  padding: 0 8px 0 11px;
  border-color: rgba(225, 29, 72, 0.34);
  background: rgba(225, 29, 72, 0.05);
}
.tg-cp-qr-row--business {
  width: 100%;
  padding: 0 11px;
  text-align: left;
  cursor: pointer;
}
.tg-cp-qr-row--business:hover {
  border-color: var(--tg-accent);
  background: var(--tg-primary-soft);
}
.tg-cp-qr-row__main {
  flex: 1;
  min-width: 0;
  height: 36px;
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--tg-ink);
  display: flex;
  align-items: center;
  gap: 6px;
  text-align: left;
  cursor: pointer;
}
.tg-cp-qr-row__title {
  font-size: 12.5px;
  font-weight: 650;
  color: var(--tg-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-cp-qr-row__main:hover .tg-cp-qr-row__title {
  color: var(--tg-accent);
}
.tg-cp-qr-row__shortcut {
  flex-shrink: 0;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--tg-ink-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.tg-cp-qr-row__hint {
  flex: 1;
  min-width: 0;
  font-size: 11.5px;
  color: var(--tg-ink-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: right;
}
.tg-cp-qr-row__actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}
.tg-cp-qr-row__ico {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  border: 0;
  background: transparent;
  color: var(--tg-ink-muted);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: color 120ms ease, background-color 120ms ease;
}
.tg-cp-qr-row__ico:hover {
  color: var(--tg-ink);
  background: var(--tg-surface-muted);
}
.tg-cp-qr-row__ico--danger:hover {
  color: var(--tg-danger-solid);
  background: rgba(225, 29, 72, 0.1);
}
.tg-cp-qr-row__confirm-label {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  font-weight: 650;
  color: var(--tg-danger-solid);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-cp-qr-row__confirm-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.tg-cp-qr-row__confirm-yes,
.tg-cp-qr-row__confirm-no {
  border-radius: 7px;
  padding: 4px 8px;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}
.tg-cp-qr-row__confirm-yes {
  border: 0;
  background: var(--tg-danger-solid);
  color: #ffffff;
}
.tg-cp-qr-row__confirm-no {
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface);
  color: var(--tg-ink-secondary);
}
.tg-cp-qr-empty {
  margin: 0;
  padding: 10px 4px;
  text-align: center;
  font-size: 12px;
  line-height: 1.4;
  color: var(--tg-ink-muted);
}

/* Дизайнерская графитовая кнопка «Создать шаблон» (неглубокий чёрный) */
.tg-cp-qr-create-btn {
  width: 100%;
  height: 38px;
  padding: 0 14px;
  border-radius: 11px;
  border: 0;
  background: #1f2329;
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 650;
  letter-spacing: -0.01em;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(17, 24, 39, 0.14);
  transition: background-color 130ms ease, transform 110ms ease, box-shadow 130ms ease;
}
.tg-cp-qr-create-btn:hover {
  background: #2b313b;
  box-shadow: 0 6px 16px rgba(17, 24, 39, 0.18);
}
.tg-cp-qr-create-btn:active {
  background: #171a1f;
  transform: scale(0.99);
}
:global(.tg-crm[data-theme="dark"]) .tg-cp-qr-create-btn {
  background: #272e3a;
  border: 1px solid rgba(255, 255, 255, 0.13);
  color: #f8fafc;
  box-shadow: 0 6px 16px rgba(2, 6, 23, 0.34);
}
:global(.tg-crm[data-theme="dark"]) .tg-cp-qr-create-btn:hover {
  background: #323a48;
  border-color: rgba(255, 255, 255, 0.2);
}
</style>

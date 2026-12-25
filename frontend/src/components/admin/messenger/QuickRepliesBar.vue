<template>
  <div class="tg-qr-bar">
    <div class="tg-qr-bar__head">
      <div class="tg-qr-bar__title">
        <span class="tg-qr-bar__label">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>
          Быстрые ответы
        </span>
        <div class="tg-qr-bar__tabs">
          <button
            type="button"
            :class="{ active: tab === 'business' }"
            @click="tab = 'business'; userPickedTab = true"
          >
            Telegram Business ({{ tgItems.length }})
          </button>
          <button
            type="button"
            :class="{ active: tab === 'crm' }"
            @click="tab = 'crm'; userPickedTab = true"
          >
            Шаблоны CRM ({{ crmItems.length }})
          </button>
        </div>
      </div>

      <div class="tg-qr-bar__actions">
        <label class="tg-qr-bar__mode" title="Режим клика по блоку">
          <input
            type="checkbox"
            :checked="store.quickSendInstant"
            @change="store.setQuickSendInstant(($event.target as HTMLInputElement).checked)"
          />
          <span>Отправлять сразу</span>
        </label>
        <button
          v-if="tab === 'business'"
          type="button"
          class="tg-qr-bar__mini-btn"
          title="Обновить из Telegram Business"
          @click="store.fetchQuickReplies(true)"
        >
          ↻
        </button>
        <button
          v-else
          type="button"
          class="tg-qr-bar__mini-btn"
          @click="showNewForm = !showNewForm"
        >
          + Шаблон
        </button>
        <button
          type="button"
          class="tg-qr-bar__mini-btn"
          :title="collapsed ? 'Развернуть' : 'Свернуть'"
          @click="collapsed = !collapsed"
        >
          {{ collapsed ? '▲' : '▼' }}
        </button>
      </div>
    </div>

    <!-- Создание нового CRM-шаблона -->
    <div v-if="!collapsed && showNewForm && tab === 'crm'" class="tg-qr-form">
      <div class="tg-qr-form__row">
        <input v-model="newTitle" type="text" placeholder="Название кнопки" />
        <input v-model="newShortcut" type="text" placeholder="/команда (опц.)" />
      </div>
      <textarea
        v-model="newBody"
        rows="2"
        placeholder="Текст ответа. Переменные: {имя}, {заказ}, {сумма_заказа}, {баланс}"
      />
      <div class="tg-qr-form__foot">
        <span class="tg-qr-form__hint">Переменные: {имя}, {заказ}, {баланс}</span>
        <div class="tg-qr-form__btns">
          <button type="button" class="tg-qr-bar__mini-btn" @click="showNewForm = false">Отмена</button>
          <button type="button" class="tg-qr-form__save" :disabled="!newTitle.trim() || !newBody.trim()" @click="createTemplate">
            Сохранить
          </button>
        </div>
      </div>
    </div>

    <!-- Сетка блоков (как на референсе, но с CRM-дизайном) -->
    <div v-if="!collapsed" class="tg-qr-grid">
      <template v-if="tab === 'business'">
        <button
          v-for="item in tgItems"
          :key="item.id"
          type="button"
          class="tg-qr-card"
          :title="item.text || `/${item.name}`"
          @click="$emit('selectBusiness', item)"
        >
          <span class="tg-qr-card__name">/{{ item.name }}</span>
          <span v-if="item.text" class="tg-qr-card__preview">{{ item.text }}</span>
        </button>
        <div v-if="!tgItems.length" class="tg-qr-empty">
          В Telegram Business этого аккаунта пока нет быстрых ответов (требуется Telegram Premium).
        </div>
      </template>

      <template v-else>
        <div
          v-for="tpl in crmItems"
          :key="tpl.id"
          class="tg-qr-card tg-qr-card--crm"
          role="button"
          tabindex="0"
          :title="tpl.body"
          @click="$emit('selectCrm', tpl)"
        >
          <div class="tg-qr-card__top">
            <span class="tg-qr-card__name">{{ tpl.title }}</span>
            <div class="tg-qr-card__icons">
              <button
                type="button"
                class="tg-qr-card__del"
                title="Редактировать шаблон"
                @click.stop="startEditTemplate(tpl)"
              >
                ✎
              </button>
              <button
                type="button"
                class="tg-qr-card__del"
                title="Удалить шаблон"
                @click.stop="store.deleteCrmTemplate(tpl.id)"
              >
                ✕
              </button>
            </div>
          </div>
          <span class="tg-qr-card__preview">{{ tpl.body }}</span>
        </div>
        <div v-if="!crmItems.length" class="tg-qr-empty">
          Нет CRM-шаблонов. Нажмите «+ Шаблон», чтобы добавить.
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useMessengerStore, type CrmQuickReply, type TelegramQuickReply } from '@/stores/messenger';

defineEmits<{
  selectBusiness: [item: TelegramQuickReply];
  selectCrm: [item: CrmQuickReply];
}>();

const store = useMessengerStore();
const tgItems = computed(() => store.activeQuickReplies.telegram_business || []);
const crmItems = computed(() => store.activeQuickReplies.crm_templates || []);
const tab = ref<'business' | 'crm'>(tgItems.value.length > 0 ? 'business' : 'crm');
const userPickedTab = ref(false);
const collapsed = ref(false);
const showNewForm = ref(false);
const editingId = ref<string | null>(null);
const newTitle = ref('');
const newShortcut = ref('');
const newBody = ref('');

function startEditTemplate(tpl: CrmQuickReply) {
  editingId.value = tpl.id;
  newTitle.value = tpl.title;
  newShortcut.value = tpl.shortcut || '';
  newBody.value = tpl.body;
  showNewForm.value = true;
}

watch(() => tgItems.value.length, (len) => {
  if (!userPickedTab.value && len > 0) tab.value = 'business';
});

async function createTemplate() {
  if (!newTitle.value.trim() || !newBody.value.trim()) return;
  await store.saveCrmTemplate({
    id: editingId.value || undefined,
    title: newTitle.value.trim(),
    shortcut: newShortcut.value.trim() || undefined,
    body: newBody.value.trim(),
  });
  editingId.value = null;
  newTitle.value = '';
  newShortcut.value = '';
  newBody.value = '';
  showNewForm.value = false;
}
</script>

<style scoped>
.tg-qr-bar {
  border-radius: 18px;
  background: var(--tg-surface-glass);
  backdrop-filter: blur(20px) saturate(165%);
  -webkit-backdrop-filter: blur(20px) saturate(165%);
  border: 1px solid var(--tg-border-strong);
  box-shadow: 0 8px 26px rgba(0, 0, 0, 0.28);
  padding: 9px 12px 10px;
}
:global(.tg-crm[data-theme="light"]) .tg-qr-bar {
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.08);
}
.tg-qr-bar__label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--tg-ink-secondary);
}
.tg-qr-bar__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.tg-qr-bar__title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--tg-ink);
}
.tg-qr-bar__tabs {
  display: inline-flex;
  background: var(--tg-surface-muted);
  border-radius: 9px;
  padding: 3px;
  gap: 3px;
}
.tg-qr-bar__tabs button {
  border: 0;
  background: transparent;
  color: var(--tg-ink-secondary);
  font-size: 12.5px;
  font-weight: 600;
  padding: 5px 10px;
  border-radius: 7px;
  cursor: pointer;
}
.tg-qr-bar__tabs button.active {
  background: var(--tg-surface);
  color: var(--tg-primary-solid);
  box-shadow: 0 1px 3px rgba(8, 27, 75, 0.08);
}
.tg-qr-bar__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tg-qr-bar__mode {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--tg-ink-secondary);
  cursor: pointer;
}
.tg-qr-bar__mini-btn {
  border: 1px solid var(--tg-border);
  background: var(--tg-surface-muted);
  color: var(--tg-ink-secondary);
  border-radius: 8px;
  padding: 5px 10px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}
.tg-qr-bar__mini-btn:hover { background: var(--tg-surface-hover); color: var(--tg-ink); }
.tg-qr-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(185px, 1fr));
  gap: 8px;
  margin-top: 9px;
  max-height: 148px;
  overflow-y: auto;
}
.tg-qr-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  text-align: left;
  padding: 9px 12px;
  border-radius: 11px;
  border: 1px solid var(--tg-border);
  background: var(--tg-surface-muted);
  color: var(--tg-ink);
  cursor: pointer;
  transition: border-color 120ms ease, background-color 120ms ease, transform 120ms ease;
}
.tg-qr-card:hover {
  border-color: var(--tg-primary-solid);
  background: var(--tg-primary-soft);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.14);
}
.tg-qr-card:active {
  transform: translateY(0) scale(0.99);
}
.tg-qr-card__top {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.tg-qr-card__name {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--tg-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}
.tg-qr-card__preview {
  font-size: 12.5px;
  color: var(--tg-ink-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: 1.35;
}
.tg-qr-card__icons { display: inline-flex; gap: 3px; flex-shrink: 0; }
.tg-qr-card__del {
  border: 0;
  background: transparent;
  color: var(--tg-ink-muted);
  font-size: 10px;
  cursor: pointer;
  padding: 0 2px;
}
.tg-qr-card__del:hover { color: #ef4444; }
.tg-qr-empty {
  grid-column: 1 / -1;
  font-size: 12px;
  color: var(--tg-ink-muted);
  padding: 6px 2px;
}
.tg-qr-form {
  margin-top: 8px;
  padding: 10px;
  border-radius: 12px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tg-qr-form__row { display: grid; grid-template-columns: 1fr 140px; gap: 6px; }
.tg-qr-form input,
.tg-qr-form textarea {
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface);
  color: var(--tg-ink);
  font-size: 12px;
}
.tg-qr-form__foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.tg-qr-form__hint { font-size: 11px; color: var(--tg-ink-muted); }
.tg-qr-form__btns { display: flex; gap: 6px; }
.tg-qr-form__save {
  border: 0;
  border-radius: 8px;
  padding: 4px 12px;
  background: var(--tg-primary);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.tg-qr-form__save:disabled { opacity: 0.5; }
</style>

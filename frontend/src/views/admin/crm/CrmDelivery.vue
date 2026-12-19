<template>
  <main class="delivery-settings">
    <header class="delivery-header">
      <h1>Доставка</h1>
      <p>
        4 независимых сообщения для заказов Яндекс Доставки. Они не пересекаются с сообщениями самовывоза.
        Поддерживаются HTML-форматирование, цитаты <code>&lt;blockquote&gt;</code>, премиум-смайлики Telegram и любые переменные заказа.
      </p>
    </header>

    <p v-if="loading" role="status" class="delivery-status">Загрузка…</p>

    <form v-else class="delivery-settings__form" @submit.prevent="save">
      <section
        v-for="step in steps"
        :key="step.key"
        class="delivery-card"
        :data-test="`delivery-step-${step.key}`"
      >
        <div class="delivery-card__head">
          <div>
            <span class="delivery-step-badge">{{ step.badge }}</span>
            <h2>{{ step.title }}</h2>
            <p class="delivery-card__hint">{{ step.hint }}</p>
          </div>
          <label class="toggle">
            <input v-model="form[step.enabledKey]" type="checkbox" />
            <span>Включено</span>
          </label>
        </div>

        <!-- Панель инструментов: форматирование, цитата, премиум-смайлик -->
        <div class="delivery-toolbar">
          <button
            type="button"
            class="tool-btn"
            title="Жирный текст (<b>)"
            @click="wrapSelection(step.textKey, '<b>', '</b>', 'жирный текст')"
          >
            <b>B</b> Жирный
          </button>
          <button
            type="button"
            class="tool-btn"
            title="Цитата Telegram (<blockquote>)"
            :data-test="`delivery-quote-${step.key}`"
            @click="wrapSelection(step.textKey, '<blockquote>', '</blockquote>', 'Текст цитаты')"
          >
            ❝ Цитата
          </button>
          <button
            type="button"
            class="tool-btn"
            title="Вставить премиум-смайлик Telegram"
            :data-test="`delivery-emoji-${step.key}`"
            @click="toggleEmojiPicker(step.textKey)"
          >
            ✨ Премиум-смайлик
          </button>
        </div>

        <!-- Пикер премиум-смайликов Telegram -->
        <div v-if="openEmojiField === step.textKey" class="emoji-popover">
          <div v-if="customEmojis.length" class="emoji-grid">
            <button
              v-for="item in customEmojis"
              :key="item.id"
              type="button"
              class="emoji-chip"
              :title="item.label || item.id"
              @click="insertEmoji(step.textKey, item.id, item.alt || '✨')"
            >
              <span>{{ item.alt || '✨' }}</span>
              <small>{{ item.label || item.id.slice(-6) }}</small>
            </button>
          </div>
          <div class="emoji-manual">
            <input
              v-model.trim="manualEmojiId"
              type="text"
              placeholder="emoji-id (например 5368324170671202286)"
              class="emoji-input"
            />
            <input
              v-model.trim="manualEmojiFallback"
              type="text"
              placeholder="Смайл (✨)"
              class="emoji-input emoji-input--short"
            />
            <button
              type="button"
              class="tool-btn tool-btn--primary"
              @click="insertManualEmoji(step.textKey)"
            >
              Вставить
            </button>
          </div>
        </div>

        <label class="field-label">
          <span>Текст сообщения</span>
          <textarea
            :ref="(el) => setTextareaRef(step.textKey, el as HTMLTextAreaElement | null)"
            v-model="form[step.textKey]"
            maxlength="4000"
            rows="5"
            :placeholder="step.placeholder"
            :data-test="`delivery-text-${step.key}`"
          />
        </label>

        <!-- Кликабельные переменные -->
        <div class="vars-wrap">
          <span class="vars-title">Переменные (клик вставит в текст):</span>
          <div class="vars-list">
            <button
              v-for="v in variablesForStep(step.key)"
              :key="v.token"
              type="button"
              class="var-chip"
              :class="{ 'var-chip--accent': v.accent }"
              :title="v.label"
              @click="insertAtCursor(step.textKey, v.token)"
            >
              {{ v.token }}
            </button>
          </div>
        </div>

        <!-- Реквизиты (для шага 2 «Заказ собран») -->
        <div v-if="step.key === 'assembled'" class="delivery-details-box">
          <label class="field-label">
            <span>Реквизиты для оплаты (переменная {payment_details})</span>
            <textarea
              v-model="form.payment_details"
              maxlength="4000"
              rows="3"
              placeholder="Номер карты / ЕРИП / получатель (опционально — можно вписать прямо в текст выше)"
            />
          </label>
          <p class="delivery-card__hint">
            Если заполнено — реквизиты подставятся на место <code>{payment_details}</code> или добавятся в конец сообщения.
          </p>
        </div>
      </section>

      <div class="delivery-footer">
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <p v-if="saved" class="saved" role="status">✓ Настройки доставки сохранены</p>
        <button type="submit" class="save-btn" :disabled="saving" data-test="delivery-save-btn">
          {{ saving ? 'Сохраняем…' : 'Сохранить настройки доставки' }}
        </button>
      </div>
    </form>
  </main>
</template>

<script setup lang="ts">
import { nextTick, onMounted, reactive, ref } from 'vue';
import { getCrmRequestHeaders } from '@/stores/crm';

type TextFieldKey = 'accepted_text' | 'assembled_text' | 'paid_text' | 'issued_text';
type BoolFieldKey = 'accepted_enabled' | 'assembled_enabled' | 'paid_enabled' | 'issued_enabled';
type StepKey = 'accepted' | 'assembled' | 'paid' | 'issued';

interface DeliveryStepConfig {
  key: StepKey;
  badge: string;
  title: string;
  hint: string;
  enabledKey: BoolFieldKey;
  textKey: TextFieldKey;
  placeholder: string;
}

const steps: DeliveryStepConfig[] = [
  {
    key: 'accepted',
    badge: 'Сообщение 1',
    title: 'Заказ поступил в CRM',
    hint: 'Отправляется сразу после оформления заказа на доставку.',
    enabledKey: 'accepted_enabled',
    textKey: 'accepted_text',
    placeholder: 'Привет, {customer_name}! Заказ на доставку по адресу {delivery_address} принят в работу.',
  },
  {
    key: 'assembled',
    badge: 'Сообщение 2',
    title: 'Заказ собран (колонка «Доставка»)',
    hint: 'Отправляется, когда заказ собран и перенесён в колонку Доставка. Статус заказа: «Не оплачен».',
    enabledKey: 'assembled_enabled',
    textKey: 'assembled_text',
    placeholder: 'Заказ собран! Сумма к оплате: {final_amount} BYN. Адрес: {delivery_address}\n<blockquote>{payment_details}</blockquote>',
  },
  {
    key: 'paid',
    badge: 'Сообщение 3',
    title: 'Оплатили (нажата кнопка «Оплатили»)',
    hint: 'Отправляется при нажатии кнопки «Оплатили» в колонке Доставка. После этого появляется кнопка «Выдать».',
    enabledKey: 'paid_enabled',
    textKey: 'paid_text',
    placeholder: 'Оплата {final_amount} BYN получена! Вызываем курьера по адресу {delivery_address}.',
  },
  {
    key: 'issued',
    badge: 'Сообщение 4',
    title: 'Заказ выдан (передан курьеру)',
    hint: 'Отправляется при нажатии кнопки «Выдать» и закрытии заказа.',
    enabledKey: 'issued_enabled',
    textKey: 'issued_text',
    placeholder: 'Заказ передан курьеру на адрес {delivery_address}! Спасибо за покупку.',
  },
];

const BASE_VARIABLES: Array<{ token: string; label: string; accent?: boolean }> = [
  { token: '{delivery_address}', label: 'Адрес доставки (улица и дом)', accent: true },
  { token: '{customer_name}', label: 'Имя клиента' },
  { token: '{customer_username}', label: 'Username клиента' },
  { token: '{final_amount}', label: 'Итоговая сумма к оплате' },
  { token: '{total_amount}', label: 'Сумма без скидок' },
  { token: '{order_number}', label: 'Номер заказа' },
  { token: '{payment_method}', label: 'Способ оплаты' },
  { token: '{cashback}', label: 'Начисленный кэшбэк' },
  { token: '{cashback_balance}', label: 'Баланс кэшбэка' },
  { token: '{client_number}', label: 'Номер клиента' },
  { token: '{store_name}', label: 'Название магазина' },
  { token: '{edit_order_link}', label: 'Ссылка «Изменить заказ»' },
  { token: '{referral_link}', label: 'Реферальная ссылка' },
  { token: '{reviews_link}', label: 'Ссылка на отзывы' },
];

function variablesForStep(key: StepKey) {
  if (key === 'assembled') {
    return [
      { token: '{payment_details}', label: 'Реквизиты для оплаты', accent: true },
      ...BASE_VARIABLES,
    ];
  }
  return BASE_VARIABLES;
}

const form = reactive({
  accepted_enabled: false,
  accepted_text: '',
  assembled_enabled: false,
  assembled_text: '',
  payment_details: '',
  paid_enabled: false,
  paid_text: '',
  issued_enabled: false,
  issued_text: '',
});

const loading = ref(true);
const saving = ref(false);
const saved = ref(false);
const error = ref('');

const customEmojis = ref<Array<{ id: string; alt?: string; label?: string }>>([]);
const openEmojiField = ref<TextFieldKey | null>(null);
const manualEmojiId = ref('');
const manualEmojiFallback = ref('✨');
const textareaRefs: Partial<Record<TextFieldKey, HTMLTextAreaElement | null>> = {};

function setTextareaRef(key: TextFieldKey, el: HTMLTextAreaElement | null) {
  textareaRefs[key] = el;
}

function toggleEmojiPicker(field: TextFieldKey) {
  openEmojiField.value = openEmojiField.value === field ? null : field;
}

async function insertAtCursor(field: TextFieldKey, snippet: string) {
  const el = textareaRefs[field];
  const current = form[field] || '';
  if (!el) {
    form[field] = current + snippet;
    return;
  }
  const start = el.selectionStart ?? current.length;
  const end = el.selectionEnd ?? current.length;
  form[field] = current.slice(0, start) + snippet + current.slice(end);
  await nextTick();
  el.focus();
  const pos = start + snippet.length;
  el.setSelectionRange(pos, pos);
}

async function wrapSelection(field: TextFieldKey, openTag: string, closeTag: string, fallbackText: string) {
  const el = textareaRefs[field];
  const current = form[field] || '';
  if (!el) {
    form[field] = `${current}${openTag}${fallbackText}${closeTag}`;
    return;
  }
  const start = el.selectionStart ?? current.length;
  const end = el.selectionEnd ?? current.length;
  const selected = current.slice(start, end) || fallbackText;
  const inserted = `${openTag}${selected}${closeTag}`;
  form[field] = current.slice(0, start) + inserted + current.slice(end);
  await nextTick();
  el.focus();
  el.setSelectionRange(start + openTag.length, start + openTag.length + selected.length);
}

async function insertEmoji(field: TextFieldKey, id: string, alt: string) {
  await insertAtCursor(field, `<tg-emoji emoji-id="${id}">${alt || '✨'}</tg-emoji>`);
  openEmojiField.value = null;
}

async function insertManualEmoji(field: TextFieldKey) {
  const cleanId = manualEmojiId.value.replace(/\D+/g, '');
  if (!cleanId) return;
  await insertEmoji(field, cleanId, manualEmojiFallback.value || '✨');
  manualEmojiId.value = '';
}

onMounted(async () => {
  try {
    const [settingsRes, emojisRes] = await Promise.all([
      fetch('/api/admin/crm/delivery-settings', { headers: getCrmRequestHeaders() }),
      fetch('/api/admin/crm/bot/custom-emojis', { headers: getCrmRequestHeaders() }).catch(() => null),
    ]);
    if (!settingsRes.ok) throw new Error('Не удалось загрузить настройки');
    Object.assign(form, await settingsRes.json());
    if (emojisRes && emojisRes.ok) {
      const emojiData = await emojisRes.json().catch(() => null);
      if (Array.isArray(emojiData?.emojis)) customEmojis.value = emojiData.emojis;
      else if (Array.isArray(emojiData)) customEmojis.value = emojiData;
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Ошибка загрузки';
  } finally {
    loading.value = false;
  }
});

async function save() {
  if (saving.value) return;
  saving.value = true;
  saved.value = false;
  error.value = '';
  try {
    const response = await fetch('/api/admin/crm/delivery-settings', {
      method: 'PUT',
      headers: { ...getCrmRequestHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(
        data.error === 'delivery_settings_incomplete'
          ? 'Заполните текст для каждого включённого сообщения.'
          : data.error === 'delivery_settings_too_long'
            ? 'Текст сообщения слишком длинный (лимит Telegram — 4096 символов).'
            : 'Не удалось сохранить настройки',
      );
    }
    Object.assign(form, data);
    saved.value = true;
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Ошибка сохранения';
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.delivery-settings {
  padding: 20px;
  color: #081b4b;
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
}

.delivery-header,
.delivery-settings__form {
  max-width: 880px;
  margin: 0 auto;
}

.delivery-header h1 {
  margin: 0;
  font-size: 28px;
  letter-spacing: -0.03em;
  font-weight: 800;
}

.delivery-header p {
  margin: 6px 0 0;
  color: #66799e;
  font-size: 13px;
  line-height: 1.5;
}

.delivery-status {
  text-align: center;
  color: #66799e;
  padding: 24px;
}

.delivery-card {
  margin: 18px 0;
  padding: 20px 22px;
  background: #ffffff;
  border: 1px solid #eaf0f9;
  border-radius: 19px;
  box-shadow: 0 12px 35px #20386908;
}

.delivery-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.delivery-step-badge {
  display: inline-block;
  padding: 3px 9px;
  border-radius: 999px;
  background: #edf5ff;
  color: #1759ed;
  font-size: 11px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  margin-bottom: 6px;
}

.delivery-card h2 {
  font-size: 17px;
  font-weight: 700;
  margin: 0;
}

.delivery-card__hint {
  margin: 4px 0 0;
  color: #7584a7;
  font-size: 12px;
}

.toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 700;
  color: #233e70;
  background: #f7faff;
  border: 1px solid #dce8fa;
  border-radius: 11px;
  padding: 7px 12px;
  cursor: pointer;
}

.delivery-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 14px 0 10px;
}

.tool-btn {
  border: 1px solid #dce8fa;
  background: #f7faff;
  color: #233e70;
  border-radius: 10px;
  padding: 6px 11px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.tool-btn:hover {
  background: #edf5ff;
  border-color: #93c5fd;
}

.tool-btn--primary {
  background: linear-gradient(100deg, #05b8ff, #185dff);
  border-color: transparent;
  color: #ffffff;
}

.emoji-popover {
  margin: 0 0 12px;
  padding: 12px;
  background: #f8fbff;
  border: 1px solid #dce8fa;
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.emoji-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.emoji-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 1px solid #dce8fa;
  background: #ffffff;
  border-radius: 9px;
  padding: 4px 8px;
  font-size: 12px;
  cursor: pointer;
}

.emoji-chip small {
  color: #7584a7;
  font-size: 11px;
}

.emoji-manual {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.emoji-input {
  flex: 1;
  min-width: 180px;
  border: 1px solid #dce8fa;
  border-radius: 9px;
  padding: 6px 10px;
  font-size: 12px;
  color: #081b4b;
  background: #ffffff;
}

.emoji-input--short {
  flex: 0 0 100px;
  min-width: 90px;
}

.field-label {
  display: grid;
  gap: 6px;
  margin: 10px 0;
  font-size: 13px;
  font-weight: 600;
  color: #233e70;
}

textarea {
  width: 100%;
  padding: 12px;
  border: 1px solid #dce6f4;
  border-radius: 12px;
  resize: vertical;
  font: inherit;
  font-size: 13px;
  color: #081b4b;
  background: #ffffff;
}

textarea:focus {
  outline: 2px solid #0958ff33;
  border-color: #185dff;
}

.vars-wrap {
  margin-top: 8px;
}

.vars-title {
  display: block;
  font-size: 11px;
  font-weight: 700;
  color: #7584a7;
  margin-bottom: 6px;
}

.vars-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.var-chip {
  border: 1px solid #e2eaf6;
  background: #f8fafc;
  color: #233e70;
  border-radius: 8px;
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  cursor: pointer;
}

.var-chip:hover {
  background: #edf5ff;
  border-color: #93c5fd;
}

.var-chip--accent {
  background: #edf5ff;
  border-color: #93c5fd;
  color: #1759ed;
}

.delivery-details-box {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px dashed #dce6f4;
}

.delivery-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 14px;
  flex-wrap: wrap;
  margin-top: 20px;
}

.save-btn {
  padding: 12px 22px;
  border: 0;
  border-radius: 12px;
  background: linear-gradient(100deg, #05b8ff, #185dff);
  color: #ffffff;
  font-weight: 700;
  font-size: 14px;
  cursor: pointer;
  box-shadow: 0 8px 16px #148cff30;
}

.save-btn:disabled {
  opacity: 0.6;
}

.error {
  color: #c62828;
  font-size: 13px;
  font-weight: 600;
  margin: 0;
}

.saved {
  color: #059669;
  font-size: 13px;
  font-weight: 700;
  margin: 0;
}
</style>

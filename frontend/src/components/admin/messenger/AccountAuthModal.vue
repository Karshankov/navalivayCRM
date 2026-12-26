<template>
  <Teleport to="body">
    <div v-if="open" class="tg-crm tg-auth-backdrop" :data-theme="store.theme" data-chats-portal="true" @click.self="close">
    <div class="tg-auth-modal">
      <header class="tg-auth-head">
        <div>
          <h3>Подключить Telegram-аккаунт</h3>
          <p>Отдельный рабочий аккаунт со своей сессией и прокси</p>
        </div>
        <button type="button" class="tg-auth-close" @click="close">✕</button>
      </header>

      <div class="tg-auth-tabs">
        <button
          type="button"
          :class="{ active: mode === 'qr' }"
          @click="switchMode('qr')"
        >
          По QR-коду
        </button>
        <button
          type="button"
          :class="{ active: mode === 'phone' }"
          @click="switchMode('phone')"
        >
          Телефон + SMS
        </button>
      </div>

      <div class="tg-auth-body">
        <div class="tg-auth-field">
          <label>Название аккаунта в CRM</label>
          <input v-model="label" type="text" placeholder="Например: Основной менеджер / Тест" />
        </div>

        <details class="tg-auth-proxy">
          <summary>Прокси для аккаунта (опционально)</summary>
          <div class="tg-auth-proxy-grid">
            <select v-model="proxyType">
              <option value="socks5">SOCKS5</option>
              <option value="socks4">SOCKS4</option>
              <option value="mtproxy">MTProxy</option>
            </select>
            <input v-model="proxyHost" type="text" placeholder="IP / Host" />
            <input v-model="proxyPort" type="number" placeholder="Порт" />
            <template v-if="proxyType === 'mtproxy'">
              <input v-model="proxySecret" type="text" placeholder="MTProxy secret" class="col-span-2" />
            </template>
            <template v-else>
              <input v-model="proxyUser" type="text" placeholder="Логин (если есть)" />
              <input v-model="proxyPass" type="password" placeholder="Пароль (если есть)" />
            </template>
          </div>
        </details>

        <!-- Шаг 2FA (общий для QR и SMS) -->
        <div v-if="step === 'need_2fa'" class="tg-auth-box">
          <p class="tg-auth-hint">На аккаунте включён облачный пароль (2FA). Введите его для завершения входа:</p>
          <input
            v-model="password2fa"
            type="password"
            placeholder="Облачный пароль Telegram"
            @keyup.enter="submit2fa"
          />
          <button type="button" class="tg-auth-btn-primary" :disabled="busy || !password2fa" @click="submit2fa">
            {{ busy ? 'Проверяем…' : 'Подтвердить 2FA' }}
          </button>
        </div>

        <!-- Успех -->
        <div v-else-if="step === 'authorized'" class="tg-auth-success">
          <strong>Аккаунт подключён!</strong>
          <p>Диалоги и папки синхронизируются автоматически.</p>
          <button type="button" class="tg-auth-btn-primary" @click="close">Готово</button>
        </div>

        <!-- QR-вход -->
        <div v-else-if="mode === 'qr'" class="tg-auth-qr">
          <template v-if="qrUrl">
            <div class="tg-auth-qr-card">
              <img :src="qrImageSrc" alt="QR-код для входа в Telegram" width="210" height="210" />
            </div>
            <ol class="tg-auth-steps">
              <li>Откройте Telegram на телефоне</li>
              <li>Настройки → Устройства → Подключить устройство</li>
              <li>Наведите камеру на QR-код выше</li>
            </ol>
          </template>
          <button v-else type="button" class="tg-auth-btn-primary" :disabled="busy" @click="startQr">
            {{ busy ? 'Генерируем QR…' : 'Сгенерировать QR-код' }}
          </button>
        </div>

        <!-- Phone + SMS вход -->
        <div v-else class="tg-auth-box">
          <template v-if="step !== 'need_code'">
            <div class="tg-auth-field">
              <label>Номер телефона</label>
              <input v-model="phone" type="tel" placeholder="+375291234567" @keyup.enter="startPhone" />
            </div>
            <button type="button" class="tg-auth-btn-primary" :disabled="busy || !phone.trim()" @click="startPhone">
              {{ busy ? 'Отправляем код…' : 'Получить код в Telegram' }}
            </button>
          </template>
          <template v-else>
            <div class="tg-auth-field">
              <label>Код из Telegram / SMS</label>
              <input v-model="smsCode" type="text" inputmode="numeric" placeholder="12345" @keyup.enter="verifyCode" />
            </div>
            <button type="button" class="tg-auth-btn-primary" :disabled="busy || !smsCode.trim()" @click="verifyCode">
              {{ busy ? 'Входим…' : 'Войти' }}
            </button>
          </template>
        </div>

        <p v-if="error" class="tg-auth-error">{{ error }}</p>
      </div>
    </div>
  </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useMessengerStore } from '@/stores/messenger';

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: []; connected: [accountId: string] }>();

const store = useMessengerStore();

const mode = ref<'qr' | 'phone'>('qr');
const step = ref<'idle' | 'pending_qr' | 'need_code' | 'need_2fa' | 'authorized'>('idle');
const authId = ref('');
const qrUrl = ref('');
const label = ref('');
const phone = ref('');
const smsCode = ref('');
const password2fa = ref('');
const proxyType = ref<'socks5' | 'socks4' | 'mtproxy'>('socks5');
const proxyHost = ref('');
const proxyPort = ref('');
const proxyUser = ref('');
const proxyPass = ref('');
const proxySecret = ref('');
const busy = ref(false);
const error = ref('');

let pollTimer: ReturnType<typeof setInterval> | null = null;

const qrImageSrc = computed(() =>
  qrUrl.value
    ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=10&data=${encodeURIComponent(qrUrl.value)}`
    : '',
);

function buildProxyPayload() {
  if (!proxyHost.value.trim() || !Number(proxyPort.value)) return null;
  if (proxyType.value === 'mtproxy') {
    return { type: 'mtproxy', ip: proxyHost.value.trim(), port: Number(proxyPort.value), secret: proxySecret.value.trim() };
  }
  return {
    type: proxyType.value,
    ip: proxyHost.value.trim(),
    port: Number(proxyPort.value),
    username: proxyUser.value.trim() || undefined,
    password: proxyPass.value || undefined,
  };
}

function stopPoll() {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
}

function resetState() {
  stopPoll();
  step.value = 'idle';
  authId.value = '';
  qrUrl.value = '';
  smsCode.value = '';
  password2fa.value = '';
  error.value = '';
  busy.value = false;
}

function switchMode(next: 'qr' | 'phone') {
  mode.value = next;
  resetState();
}

async function startQr() {
  error.value = '';
  busy.value = true;
  try {
    const res = await store.apiFetch('/accounts/auth/qr/start', {
      method: 'POST',
      body: JSON.stringify({ label: label.value.trim(), proxy: buildProxyPayload() }),
    });
    authId.value = res.authId;
    qrUrl.value = res.qrUrl || '';
    step.value = res.status || 'pending_qr';
    stopPoll();
    pollTimer = setInterval(pollQrStatus, 2000);
  } catch (err: any) {
    error.value = err?.message || 'Не удалось запустить QR-вход';
  } finally {
    busy.value = false;
  }
}

async function pollQrStatus() {
  if (!authId.value) return;
  try {
    const res = await store.apiFetch(`/accounts/auth/qr/${encodeURIComponent(authId.value)}`);
    if (res.qrUrl) qrUrl.value = res.qrUrl;
    if (res.status === 'need_2fa') {
      stopPoll();
      step.value = 'need_2fa';
    } else if (res.status === 'authorized') {
      stopPoll();
      step.value = 'authorized';
      await store.fetchAccounts();
      if (res.accountId) {
        store.activeAccountId = res.accountId;
        await store.fetchDialogs();
        emit('connected', res.accountId);
      }
    } else if (res.status === 'error' || res.status === 'expired') {
      stopPoll();
      error.value = res.error || 'Сессия QR истекла, попробуйте снова';
      step.value = 'idle';
      qrUrl.value = '';
    }
  } catch { /* ignore transient poll errors */ }
}

async function startPhone() {
  error.value = '';
  busy.value = true;
  try {
    const res = await store.apiFetch('/accounts/auth/phone/start', {
      method: 'POST',
      body: JSON.stringify({ phone: phone.value.trim(), label: label.value.trim(), proxy: buildProxyPayload() }),
    });
    authId.value = res.authId;
    step.value = 'need_code';
  } catch (err: any) {
    error.value = err?.message || 'Не удалось отправить код';
  } finally {
    busy.value = false;
  }
}

async function verifyCode() {
  error.value = '';
  busy.value = true;
  try {
    const res = await store.apiFetch('/accounts/auth/phone/verify', {
      method: 'POST',
      body: JSON.stringify({ authId: authId.value, code: smsCode.value.trim() }),
    });
    if (res.status === 'need_2fa') {
      step.value = 'need_2fa';
    } else if (res.status === 'authorized') {
      step.value = 'authorized';
      await store.fetchAccounts();
      if (res.accountId) {
        store.activeAccountId = res.accountId;
        await store.fetchDialogs();
        emit('connected', res.accountId);
      }
    }
  } catch (err: any) {
    error.value = err?.message || 'Неверный код';
  } finally {
    busy.value = false;
  }
}

async function submit2fa() {
  error.value = '';
  busy.value = true;
  try {
    const res = await store.apiFetch('/accounts/auth/2fa', {
      method: 'POST',
      body: JSON.stringify({ authId: authId.value, password: password2fa.value }),
    });
    if (res.status === 'authorized') {
      step.value = 'authorized';
      await store.fetchAccounts();
      if (res.accountId) {
        store.activeAccountId = res.accountId;
        await store.fetchDialogs();
        emit('connected', res.accountId);
      }
    }
  } catch (err: any) {
    error.value = err?.message || 'Неверный пароль 2FA';
  } finally {
    busy.value = false;
  }
}

function close() {
  resetState();
  emit('close');
}

watch(() => props.open, (isOpen) => {
  if (!isOpen) resetState();
});

onBeforeUnmount(stopPoll);
</script>

<style scoped>
.tg-auth-backdrop {
  position: fixed;
  inset: 0;
  z-index: 120;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
  display: grid;
  place-items: center;
  padding: 16px;
}
.tg-auth-modal {
  width: 100%;
  max-width: 440px;
  border-radius: 20px;
  background: var(--tg-surface, #fff);
  color: var(--tg-ink, #081b4b);
  border: 1px solid var(--tg-border, #e5edf8);
  box-shadow: 0 24px 60px rgba(8, 27, 75, 0.22);
  overflow: hidden;
}
.tg-auth-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 18px 20px 12px;
  border-bottom: 1px solid var(--tg-border, #e5edf8);
}
.tg-auth-head h3 { font-size: 17px; font-weight: 700; margin: 0; }
.tg-auth-head p { font-size: 12px; color: var(--tg-ink-secondary, #5c6e91); margin: 3px 0 0; }
.tg-auth-close {
  border: 0; background: transparent; color: var(--tg-ink-muted); font-size: 16px; cursor: pointer;
  width: 30px; height: 30px; border-radius: 8px;
}
.tg-auth-close:hover { background: var(--tg-surface-hover); }
.tg-auth-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 12px 20px 0;
}
.tg-auth-tabs button {
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid var(--tg-border, #e5edf8);
  background: var(--tg-surface-muted, #f2f6fc);
  color: var(--tg-ink-secondary);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.tg-auth-tabs button.active {
  background: var(--tg-primary);
  border-color: transparent;
  color: #fff;
}
.tg-auth-body {
  padding: 16px 20px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.tg-auth-field { display: flex; flex-direction: column; gap: 4px; }
.tg-auth-field label { font-size: 12px; font-weight: 600; color: var(--tg-ink-secondary); }
.tg-auth-body input,
.tg-auth-body select {
  padding: 9px 12px;
  border-radius: 10px;
  border: 1px solid var(--tg-border-strong, #d3e0f4);
  background: var(--tg-surface, #fff);
  color: var(--tg-ink, #081b4b);
  font-size: 13px;
}
.tg-auth-proxy {
  border: 1px dashed var(--tg-border-strong);
  border-radius: 12px;
  padding: 8px 12px;
  font-size: 12px;
}
.tg-auth-proxy summary { cursor: pointer; font-weight: 600; color: var(--tg-ink-secondary); }
.tg-auth-proxy-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 10px;
}
.tg-auth-qr { display: flex; flex-direction: column; align-items: center; gap: 12px; }
.tg-auth-qr-card {
  padding: 12px;
  background: #ffffff;
  border-radius: 16px;
  border: 1px solid #e5edf8;
}
.tg-auth-steps {
  margin: 0;
  padding-left: 18px;
  font-size: 12px;
  color: var(--tg-ink-secondary);
  line-height: 1.5;
}
.tg-auth-box { display: flex; flex-direction: column; gap: 10px; }
.tg-auth-hint { margin: 0; font-size: 12px; color: var(--tg-ink-secondary); }
.tg-auth-btn-primary {
  width: 100%;
  padding: 10px 16px;
  border-radius: 12px;
  border: 0;
  background: var(--tg-primary);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.tg-auth-btn-primary:disabled { opacity: 0.55; cursor: default; }
.tg-auth-success { text-align: center; display: flex; flex-direction: column; gap: 8px; }
.tg-auth-error { margin: 0; font-size: 12px; color: #ef4444; font-weight: 600; }
</style>

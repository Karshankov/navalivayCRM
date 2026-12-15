<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useSystemEnv } from '@/composables/useSystemEnv';
import { useAdminStore } from '@/stores/admin';

interface BetaTester {
  id: string;
  telegram_id: string;
  label: string | null;
  role: string;
  allow_outgoing: number;
  active: number;
  added_by: string | null;
  created_at: string;
}

interface BlockedSendItem {
  id: number;
  channel: string;
  recipient_telegram_id: string | null;
  reason: string;
  context: string | null;
  created_at: string;
}

const adminStore = useAdminStore();
const { appEnv, isBetaEnv, outgoingEnabled, buildInfo, loadSystemEnv } = useSystemEnv();

const testers = ref<BetaTester[]>([]);
const envAllowedIds = ref<string[]>([]);
const blockedSends = ref<BlockedSendItem[]>([]);
const loading = ref(false);
const error = ref('');

const newTelegramId = ref('');
const newLabel = ref('');
const newAllowOutgoing = ref(true);
const saving = ref(false);

function authHeaders() {
  return {
    'Content-Type': 'application/json',
    ...(adminStore.token ? { Authorization: `Bearer ${adminStore.token}` } : {}),
  };
}

async function fetchBetaDetails() {
  if (!isBetaEnv.value) return;
  loading.value = true;
  error.value = '';
  try {
    const res = await fetch('/api/admin/beta/testers', {
      headers: authHeaders(),
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Не удалось загрузить список тестировщиков');
    const data = await res.json();
    testers.value = Array.isArray(data.testers) ? data.testers : [];
    envAllowedIds.value = Array.isArray(data.envAllowedIds) ? data.envAllowedIds : [];
    blockedSends.value = Array.isArray(data.blockedSends) ? data.blockedSends : [];
  } catch (err: any) {
    error.value = err?.message || 'Ошибка загрузки BETA-настроек';
  } finally {
    loading.value = false;
  }
}

async function handleAddTester() {
  const tgId = newTelegramId.value.trim();
  if (!/^\d+$/.test(tgId)) {
    error.value = 'Укажите числовой Telegram ID';
    return;
  }
  saving.value = true;
  error.value = '';
  try {
    const res = await fetch('/api/admin/beta/testers', {
      method: 'POST',
      headers: authHeaders(),
      credentials: 'include',
      body: JSON.stringify({
        telegram_id: tgId,
        label: newLabel.value.trim(),
        allow_outgoing: newAllowOutgoing.value,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Не удалось добавить тестировщика');
    newTelegramId.value = '';
    newLabel.value = '';
    await fetchBetaDetails();
  } catch (err: any) {
    error.value = err?.message || 'Ошибка сохранения';
  } finally {
    saving.value = false;
  }
}

async function handleRemoveTester(telegramId: string) {
  error.value = '';
  try {
    const res = await fetch(`/api/admin/beta/testers/${encodeURIComponent(telegramId)}`, {
      method: 'DELETE',
      headers: authHeaders(),
      credentials: 'include',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Не удалось удалить тестировщика');
    await fetchBetaDetails();
  } catch (err: any) {
    error.value = err?.message || 'Ошибка удаления';
  }
}

function formatDate(val: string | null) {
  if (!val) return '—';
  const d = new Date(val.includes('T') ? val : val.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return val;
  return d.toLocaleString('ru-RU');
}

onMounted(async () => {
  await loadSystemEnv(true);
  if (isBetaEnv.value) {
    await fetchBetaDetails();
  }
});
</script>

<template>
  <section class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm lg:col-span-2">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="space-y-1">
        <div class="flex items-center gap-2">
          <h3 class="text-lg font-semibold text-gray-900">Окружение и версия сборки</h3>
          <span
            class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold uppercase"
            :class="isBetaEnv ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'"
          >
            {{ appEnv }}
          </span>
        </div>
        <p class="text-sm text-gray-600">
          Информация о текущем релизе, дате развёртывания и параметрах изоляции.
        </p>
      </div>
    </div>

    <div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div class="rounded-xl border border-gray-100 bg-gray-50 p-3">
        <div class="text-xs text-gray-500">Версия сборки</div>
        <div class="mt-1 font-mono text-sm font-semibold text-gray-900">{{ buildInfo.version }}</div>
      </div>
      <div class="rounded-xl border border-gray-100 bg-gray-50 p-3">
        <div class="text-xs text-gray-500">Ветка</div>
        <div class="mt-1 font-mono text-sm font-semibold text-gray-900">{{ buildInfo.branch || '—' }}</div>
      </div>
      <div class="rounded-xl border border-gray-100 bg-gray-50 p-3">
        <div class="text-xs text-gray-500">Дата развёртывания</div>
        <div class="mt-1 text-sm font-semibold text-gray-900">{{ formatDate(buildInfo.deployedAt || buildInfo.builtAt) }}</div>
      </div>
      <div class="rounded-xl border border-gray-100 bg-gray-50 p-3">
        <div class="text-xs text-gray-500">Исходящие Telegram</div>
        <div class="mt-1 text-sm font-semibold" :class="outgoingEnabled ? 'text-emerald-700' : 'text-amber-700'">
          {{ isBetaEnv ? (outgoingEnabled ? 'Только белый список' : 'Отключены (безопасный режим)') : 'Штатный режим' }}
        </div>
      </div>
    </div>

    <div v-if="isBetaEnv" class="mt-6 border-t border-gray-100 pt-6 space-y-5">
      <div>
        <h4 class="text-base font-semibold text-gray-900">Разрешённые тестировщики BETA</h4>
        <p class="text-xs text-gray-500 mt-0.5">
          Доступ к Mini App, Telegram-боту, вложениям и исходящим сообщениям открыт только для указанных Telegram ID.
        </p>
      </div>

      <p v-if="error" class="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
        {{ error }}
      </p>

      <form class="flex flex-wrap items-end gap-3" @submit.prevent="handleAddTester">
        <div class="min-w-[180px] flex-1">
          <label class="block text-xs font-medium text-gray-700 mb-1">Telegram ID</label>
          <input
            v-model="newTelegramId"
            type="text"
            placeholder="Например: 2035055116"
            class="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />
        </div>
        <div class="min-w-[180px] flex-1">
          <label class="block text-xs font-medium text-gray-700 mb-1">Имя / заметка</label>
          <input
            v-model="newLabel"
            type="text"
            placeholder="Например: Тестировщик"
            class="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />
        </div>
        <label class="flex items-center gap-2 text-xs font-medium text-gray-700 pb-2">
          <input v-model="newAllowOutgoing" type="checkbox" class="rounded border-gray-300" />
          Разрешить исходящие
        </label>
        <button
          type="submit"
          :disabled="saving"
          class="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {{ saving ? 'Добавление...' : 'Добавить' }}
        </button>
      </form>

      <div v-if="loading" class="text-xs text-gray-500">Загрузка списка...</div>
      <div v-else class="overflow-x-auto rounded-xl border border-gray-200">
        <table class="min-w-full divide-y divide-gray-200 text-xs">
          <thead class="bg-gray-50">
            <tr>
              <th class="px-3 py-2 text-left font-semibold text-gray-600">Telegram ID</th>
              <th class="px-3 py-2 text-left font-semibold text-gray-600">Метка</th>
              <th class="px-3 py-2 text-left font-semibold text-gray-600">Исходящие</th>
              <th class="px-3 py-2 text-left font-semibold text-gray-600">Источник</th>
              <th class="px-3 py-2 text-right font-semibold text-gray-600">Действие</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100 bg-white">
            <tr v-for="t in testers" :key="t.telegram_id">
              <td class="px-3 py-2 font-mono font-semibold text-gray-900">{{ t.telegram_id }}</td>
              <td class="px-3 py-2 text-gray-700">{{ t.label || '—' }}</td>
              <td class="px-3 py-2">
                <span :class="t.allow_outgoing ? 'text-emerald-700 font-medium' : 'text-gray-500'">
                  {{ t.allow_outgoing ? 'Разрешены' : 'Запрещены' }}
                </span>
              </td>
              <td class="px-3 py-2 text-gray-500">{{ envAllowedIds.includes(t.telegram_id) ? 'ENV (закреплён)' : (t.added_by || 'admin') }}</td>
              <td class="px-3 py-2 text-right">
                <button
                  v-if="!envAllowedIds.includes(t.telegram_id)"
                  type="button"
                  class="text-red-600 hover:underline"
                  @click="handleRemoveTester(t.telegram_id)"
                >
                  Удалить
                </button>
                <span v-else class="text-gray-400">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="blockedSends.length > 0" class="space-y-2">
        <h5 class="text-xs font-semibold uppercase tracking-wide text-gray-500">
          Последние заблокированные исходящие ({{ blockedSends.length }})
        </h5>
        <div class="max-h-40 overflow-y-auto rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-xs space-y-1">
          <div v-for="item in blockedSends" :key="item.id" class="flex justify-between gap-2 text-gray-700">
            <span>
              <strong class="font-mono">{{ item.channel }}</strong> → {{ item.recipient_telegram_id || '?' }}
              ({{ item.reason }})
            </span>
            <span class="text-gray-400">{{ formatDate(item.created_at) }}</span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

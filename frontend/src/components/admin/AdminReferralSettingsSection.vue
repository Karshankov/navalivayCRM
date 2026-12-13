<template>
  <section class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm" data-test="admin-referral-settings">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 class="text-lg font-bold text-gray-900">Реферальная программа</h3>
        <p class="mt-0.5 text-sm text-gray-500">
          Условия начисления кэшбэка за приглашённых друзей и режим работы программы
        </p>
      </div>
      <span
        class="inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold"
        :class="
          form.status === 'active'
            ? 'bg-emerald-50 text-emerald-700'
            : form.status === 'paused_new'
              ? 'bg-amber-50 text-amber-700'
              : 'bg-red-50 text-red-700'
        "
      >
        {{
          form.status === 'active'
            ? 'Активна'
            : form.status === 'paused_new'
              ? 'Только старые связи'
              : 'Приостановлена'
        }}
      </span>
    </div>

    <div v-if="loading" class="mt-4 text-sm text-gray-500">Загрузка настроек…</div>

    <form v-else class="mt-5 space-y-5" @submit.prevent="save">
      <div class="space-y-2">
        <label class="block text-xs font-semibold uppercase tracking-wide text-gray-600">
          Режим работы программы
        </label>
        <div class="space-y-2">
          <label class="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 p-3 hover:bg-gray-50">
            <input v-model="form.status" type="radio" value="active" class="mt-0.5" />
            <div class="text-sm">
              <div class="font-semibold text-gray-900">Программа включена</div>
              <div class="text-xs text-gray-500">
                Генерируются одноразовые ссылки, регистрируются новые рефералы и начисляется кэшбэк.
              </div>
            </div>
          </label>
          <label class="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 p-3 hover:bg-gray-50">
            <input v-model="form.status" type="radio" value="paused_new" class="mt-0.5" />
            <div class="text-sm">
              <div class="font-semibold text-gray-900">
                Режим 1: отключить новые приглашения, сохранив существующих рефералов
              </div>
              <div class="text-xs text-gray-500">
                Новые ссылки не создаются и не работают, но заказы текущих рефералов продолжают учитываться и оплачиваться.
              </div>
            </div>
          </label>
          <label class="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 p-3 hover:bg-gray-50">
            <input v-model="form.status" type="radio" value="paused_all" class="mt-0.5" />
            <div class="text-sm">
              <div class="font-semibold text-gray-900">
                Режим 2: полностью приостановить реферальную программу
              </div>
              <div class="text-xs text-gray-500">
                Ссылки отключены, подсчёт новых заказов остановлен. Заказы за период паузы не учтутся после включения.
              </div>
            </div>
          </label>
        </div>
      </div>

      <div class="grid gap-4 sm:grid-cols-2">
        <div>
          <label for="ref-required-orders" class="mb-1.5 block text-xs font-semibold text-gray-700">
            Необходимо выданных заказов
          </label>
          <input
            id="ref-required-orders"
            v-model.number="form.required_orders"
            type="number"
            min="1"
            max="1000"
            step="1"
            required
            class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
          />
        </div>
        <div>
          <label for="ref-reward-byn" class="mb-1.5 block text-xs font-semibold text-gray-700">
            Вознаграждение пригласившему, BYN
          </label>
          <input
            id="ref-reward-byn"
            v-model.number="form.reward_byn"
            type="number"
            min="0.01"
            step="0.01"
            required
            class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
          />
        </div>
      </div>

      <div
        v-if="termsChanged"
        class="space-y-2 rounded-xl border border-blue-200 bg-blue-50/70 p-4"
        data-test="referral-terms-apply-mode"
      >
        <p class="text-xs font-bold uppercase tracking-wide text-blue-900">
          Как применить изменённые условия?
        </p>
        <label class="flex cursor-pointer items-start gap-2.5 text-sm text-gray-800">
          <input v-model="applyToExisting" type="radio" :value="false" class="mt-0.5" />
          <span>
            <strong>Вариант 1:</strong> только к будущим рефералам (существующие сохраняют прежние условия)
          </span>
        </label>
        <label class="flex cursor-pointer items-start gap-2.5 text-sm text-gray-800">
          <input v-model="applyToExisting" type="radio" :value="true" class="mt-0.5" />
          <span>
            <strong>Вариант 2:</strong> также к существующим рефералам без начисленной награды (с пересчётом)
          </span>
        </label>
      </div>

      <p v-if="errorMsg" class="text-sm font-medium text-red-600" role="alert">{{ errorMsg }}</p>
      <p v-if="successMsg" class="text-sm font-medium text-emerald-700" role="status">{{ successMsg }}</p>

      <button
        type="submit"
        :disabled="saving"
        class="inline-flex w-full items-center justify-center rounded-lg bg-gradient-to-r from-slate-900 via-slate-800 to-slate-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-60"
      >
        {{ saving ? 'Сохраняем…' : 'Сохранить настройки реферальной программы' }}
      </button>
    </form>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useAdminStore } from '@/stores/admin'

type ProgramStatus = 'active' | 'paused_new' | 'paused_all'

const adminStore = useAdminStore()
const loading = ref(true)
const saving = ref(false)
const errorMsg = ref('')
const successMsg = ref('')

const saved = reactive<{ status: ProgramStatus; required_orders: number; reward_byn: number }>({
  status: 'active',
  required_orders: 10,
  reward_byn: 25,
})

const form = reactive<{ status: ProgramStatus; required_orders: number; reward_byn: number }>({
  status: 'active',
  required_orders: 10,
  reward_byn: 25,
})

const applyToExisting = ref(false)

const termsChanged = computed(
  () =>
    Number(form.required_orders) !== Number(saved.required_orders) ||
    Math.round(Number(form.reward_byn) * 100) !== Math.round(Number(saved.reward_byn) * 100),
)

function buildHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (adminStore.token) headers.Authorization = `Bearer ${adminStore.token}`
  const staffToken =
    typeof localStorage !== 'undefined'
      ? localStorage.getItem('staff_session_token') || localStorage.getItem('navalivay_staff_token') || ''
      : ''
  if (staffToken) headers['X-Staff-Token'] = staffToken
  return headers
}

async function load() {
  loading.value = true
  errorMsg.value = ''
  try {
    const res = await fetch('/api/admin/crm/referral-program/settings', {
      credentials: 'include',
      headers: buildHeaders(),
    })
    if (!res.ok) throw new Error('Не удалось загрузить настройки реферальной программы')
    const data = await res.json()
    const rewardByn = Math.round(Number(data.reward_minor || 2500)) / 100
    saved.status = data.status || 'active'
    saved.required_orders = Number(data.required_orders || 10)
    saved.reward_byn = rewardByn
    form.status = saved.status
    form.required_orders = saved.required_orders
    form.reward_byn = saved.reward_byn
    applyToExisting.value = false
  } catch (err: any) {
    errorMsg.value = err?.message || 'Ошибка загрузки настроек'
  } finally {
    loading.value = false
  }
}

async function save() {
  errorMsg.value = ''
  successMsg.value = ''
  const reqOrders = Number(form.required_orders)
  const rewardMinor = Math.round(Number(form.reward_byn) * 100)
  if (!Number.isInteger(reqOrders) || reqOrders < 1 || reqOrders > 1000) {
    errorMsg.value = 'Количество заказов должно быть целым числом от 1 до 1000'
    return
  }
  if (!Number.isInteger(rewardMinor) || rewardMinor <= 0) {
    errorMsg.value = 'Сумма вознаграждения должна быть больше 0'
    return
  }

  saving.value = true
  try {
    const res = await fetch('/api/admin/crm/referral-program/settings', {
      method: 'PUT',
      credentials: 'include',
      headers: buildHeaders(),
      body: JSON.stringify({
        status: form.status,
        required_orders: reqOrders,
        reward_minor: rewardMinor,
        apply_to_existing: termsChanged.value ? applyToExisting.value : false,
      }),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      throw new Error(data?.message || (res.status === 403 ? 'Нет прав на изменение настроек реферальной программы' : 'Не удалось сохранить настройки'))
    }
    saved.status = data.settings.status
    saved.required_orders = data.settings.required_orders
    saved.reward_byn = data.settings.reward_minor / 100
    form.status = saved.status
    form.required_orders = saved.required_orders
    form.reward_byn = saved.reward_byn
    applyToExisting.value = false
    successMsg.value = data.rewardedCount
      ? `Сохранено. Обновлено связей: ${data.updatedExistingCount}, начислено наград: ${data.rewardedCount}.`
      : 'Настройки реферальной программы сохранены.'
  } catch (err: any) {
    errorMsg.value = err?.message || 'Ошибка сохранения'
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void load()
})
</script>

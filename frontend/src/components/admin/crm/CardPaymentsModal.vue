<template>
  <AdminModal
    :isOpen="isOpen"
    title="Оплата картой и лимиты"
    size="wide"
    reference-design
    :showActions="false"
    @close="requestClose"
    @cancel="requestClose"
  >
    <div class="crm-card-payments">
      <div v-if="loadingCardPaymentAdmin" class="cp-loading">
        Загружаем данные по оплате картой…
      </div>

      <template v-else-if="snapshot">
        <!-- Общая ошибка -->
        <div v-if="errorText" role="alert" class="cp-alert cp-alert--error">
          <ExclamationCircleIcon class="cp-alert-icon" aria-hidden="true" />
          <span class="cp-alert-text">{{ errorText }}</span>
          <button type="button" class="cp-alert-close" @click="errorText = ''">Скрыть</button>
        </div>

        <!-- Превышение дневного лимита -->
        <div v-if="limits.exceeded_today_minor > 0" role="alert" class="cp-alert cp-alert--error">
          <ExclamationTriangleIcon class="cp-alert-icon" aria-hidden="true" />
          <span class="cp-alert-text">
            Дневной лимит превышен на <strong>{{ money(limits.exceeded_today_minor) }}</strong>
          </span>
        </div>

        <!-- Сводка лимитов: Сегодня и Месяц -->
        <div class="cp-stats-grid">
          <section class="cp-stat-card" aria-label="Дневной лимит">
            <div class="cp-stat-top">
              <span class="cp-section-label">Сегодня</span>
              <span class="cp-pill cp-pill--accent">{{ money(limits.remaining_today_minor) }} свободно</span>
            </div>
            <div class="cp-stat-figure">
              <strong>{{ money(limits.committed_today_minor) }}</strong>
              <span>из {{ money(limits.daily_limit_minor) }}</span>
            </div>
            <div
              class="cp-progress"
              role="progressbar"
              :aria-valuenow="percent(limits.committed_today_minor, limits.daily_limit_minor)"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-label="Заполнение дневного лимита"
            >
              <span :style="{ width: `${percent(limits.committed_today_minor, limits.daily_limit_minor)}%` }" />
            </div>
            <div class="cp-stat-meta">
              <span>Выдано: <b>{{ money(limits.spent_today_minor) }}</b></span>
              <span>Резервы: <b>{{ money(limits.reserved_minor) }}</b></span>
              <span v-if="limits.daily_increase_minor > 0">
                Корректировка: <b>+{{ money(limits.daily_increase_minor) }}</b>
              </span>
              <span v-else-if="limits.daily_increase_minor < 0">
                Корректировка: <b>{{ money(limits.daily_increase_minor) }}</b>
              </span>
            </div>
          </section>

          <section class="cp-stat-card" aria-label="Месячный лимит">
            <div class="cp-stat-top">
              <span class="cp-section-label">Месяц {{ limits.month_key }}</span>
              <span class="cp-pill cp-pill--soft">{{ money(limits.remaining_month_minor) }} остаток</span>
            </div>
            <div class="cp-stat-figure">
              <strong>{{ money(limits.spent_month_minor) }}</strong>
              <span>из {{ money(limits.monthly_limit_minor) }}</span>
            </div>
            <div
              class="cp-progress"
              role="progressbar"
              :aria-valuenow="percent(limits.spent_month_minor, limits.monthly_limit_minor)"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-label="Заполнение месячного лимита"
            >
              <span :style="{ width: `${percent(limits.spent_month_minor, limits.monthly_limit_minor)}%` }" />
            </div>
            <div class="cp-stat-meta">
              <span>План на день: <b>{{ money(limits.base_daily_limit_minor) }}</b></span>
            </div>
          </section>
        </div>

        <!-- Единый рабочий экран: Лимиты и операции | Аккаунты клиентов -->
        <div class="cp-layout">
          <!-- Левая колонка: управление лимитами + операции -->
          <div class="cp-col">
            <section class="cp-panel">
              <div class="cp-panel-head">
                <div class="cp-head">
                  <span class="cp-head-icon" aria-hidden="true">
                    <ChartBarIcon />
                  </span>
                  <h3 class="cp-section-label">Управление лимитами</h3>
                </div>
              </div>

              <!-- Месячные лимиты -->
              <div class="cp-subsection">
                <span class="cp-sublabel">Месячные лимиты</span>
                <div class="cp-month-list">
                  <div
                    v-for="month in snapshot.months || []"
                    :key="month.month_key"
                    class="cp-month-item"
                    :class="{ 'cp-month-item--current': month.is_current }"
                  >
                    <div class="cp-month-row">
                      <div class="cp-month-info">
                        <div class="cp-month-name">
                          {{ monthName(month.month_key) }}
                          <span v-if="month.is_current" class="cp-pill cp-pill--accent">текущий</span>
                        </div>
                        <div class="cp-month-value">Лимит: <b>{{ money(month.limit_minor) }}</b></div>
                      </div>
                      <button
                        type="button"
                        class="cp-btn cp-btn--secondary cp-btn--sm"
                        @click="startEditMonth(month)"
                      >
                        Изменить
                      </button>
                    </div>
                    <form
                      v-if="editingMonthKey === month.month_key"
                      class="cp-inline-form"
                      @submit.prevent="saveMonth"
                    >
                      <input
                        v-model.number="editingMonthLimit"
                        type="number"
                        min="0"
                        step="0.01"
                        inputmode="decimal"
                        class="cp-input"
                        :aria-label="`Лимит месяца ${monthName(month.month_key)} BYN`"
                      />
                      <button
                        type="submit"
                        class="cp-btn cp-btn--primary cp-btn--sm"
                        :disabled="busyForm === 'monthly'"
                      >
                        {{ busyForm === 'monthly' ? 'Сохраняем…' : 'Сохранить' }}
                      </button>
                      <button
                        type="button"
                        class="cp-btn cp-btn--secondary cp-btn--sm"
                        @click="editingMonthKey = ''"
                      >
                        Отмена
                      </button>
                    </form>
                  </div>
                </div>
              </div>

              <!-- Правила для всех клиентов -->
              <div class="cp-subsection" data-test="card-global-settings">
                <span class="cp-sublabel">Правила для всех клиентов</span>
                <form class="cp-control-group" @submit.prevent="saveGlobalMaxOrder">
                  <label class="cp-sublabel" for="card-global-max-order">
                    Лимит на 1 заказ, BYN · сейчас <b>{{ money(globalMaxOrderMinor) }}</b>
                  </label>
                  <div class="cp-inline-form">
                    <input
                      id="card-global-max-order"
                      v-model.number="globalMaxOrderByn"
                      type="number"
                      min="0.01"
                      step="0.01"
                      inputmode="decimal"
                      class="cp-input"
                      data-test="card-global-max-order-input"
                      aria-label="Глобальный лимит на 1 заказ BYN"
                    />
                    <button
                      type="submit"
                      class="cp-btn cp-btn--secondary cp-btn--sm"
                      :disabled="busyForm === 'global_max_order'"
                      data-test="card-global-max-order-save"
                    >
                      {{ busyForm === 'global_max_order' ? 'Сохраняем…' : 'Сохранить' }}
                    </button>
                  </div>
                </form>

                <form class="cp-control-group" @submit.prevent="saveGlobalCooldownHours">
                  <label class="cp-sublabel" for="card-global-cooldown-hours">
                    Пауза после выдачи (часов · 0 = без паузы) · сейчас <b>{{ pluralHours(globalCooldownHoursCurrent) }}</b>
                  </label>
                  <div class="cp-inline-form">
                    <input
                      id="card-global-cooldown-hours"
                      v-model.number="globalCooldownHours"
                      type="number"
                      min="0"
                      max="720"
                      step="1"
                      inputmode="numeric"
                      class="cp-input cp-input--days"
                      data-test="card-global-cooldown-hours-input"
                      aria-label="Пауза между заказами по карте в часах"
                    />
                    <button
                      type="submit"
                      class="cp-btn cp-btn--secondary cp-btn--sm"
                      :disabled="busyForm === 'global_cooldown'"
                      data-test="card-global-cooldown-hours-save"
                    >
                      {{ busyForm === 'global_cooldown' ? 'Сохраняем…' : 'Сохранить' }}
                    </button>
                  </div>
                </form>
              </div>

              <!-- Корректировка на сегодня -->
              <form class="cp-subsection" @submit.prevent="adjustDaily">
                <label class="cp-sublabel" for="card-daily-input">
                  Лимит на сегодня · <b>{{ money(limits.daily_limit_minor) }}</b>
                </label>
                <div class="cp-inline-form">
                  <input
                    id="card-daily-input"
                    v-model.number="dailyDelta"
                    type="number"
                    step="0.01"
                    inputmode="decimal"
                    placeholder="± Сумма, BYN"
                    class="cp-input"
                    aria-label="Изменение дневного лимита BYN, минус для уменьшения"
                  />
                  <button
                    type="submit"
                    class="cp-btn cp-btn--secondary cp-btn--sm"
                    :disabled="busyForm === 'daily'"
                  >
                    {{ busyForm === 'daily' ? 'Сохраняем…' : 'Применить' }}
                  </button>
                </div>
              </form>

              <!-- Ручное пробитие -->
              <form class="cp-subsection" @submit.prevent="addManual">
                <label class="cp-sublabel" for="card-manual-input">Ручное пробитие</label>
                <div class="cp-manual-grid">
                  <input
                    id="card-manual-input"
                    v-model.number="manualAmount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputmode="decimal"
                    placeholder="Сумма"
                    class="cp-input cp-input--amount"
                    aria-label="Сумма ручного пробития BYN"
                  />
                  <input
                    v-model="manualNote"
                    type="text"
                    placeholder="Комментарий"
                    class="cp-input"
                    aria-label="Комментарий к пробитию"
                  />
                  <button
                    type="submit"
                    class="cp-btn cp-btn--primary cp-btn--sm"
                    :disabled="busyForm === 'manual'"
                  >
                    {{ busyForm === 'manual' ? 'Вносим…' : 'Внести' }}
                  </button>
                </div>
              </form>
            </section>

            <!-- Операции за сегодня -->
            <section class="cp-panel">
              <div class="cp-panel-head">
                <div class="cp-head">
                  <span class="cp-head-icon" aria-hidden="true">
                    <CreditCardIcon />
                  </span>
                  <h3 class="cp-section-label">Операции за {{ limits.business_date }}</h3>
                </div>
                <span class="cp-pill cp-pill--soft">{{ todayOperationsTotal }}</span>
              </div>

              <div v-if="todayOperations.length" class="cp-ops-list">
                <div v-for="op in todayOperations" :key="op.id" class="cp-op-row">
                  <div class="cp-op-info">
                    <div class="cp-op-title">
                      <span v-if="op.operation_type === 'manual'">Ручное пробитие</span>
                      <template v-else>
                        Заказ<span v-if="op.order_number"> №{{ op.order_number }}</span>
                      </template>
                      <span class="cp-op-time">{{ operationTime(op.issued_at || op.created_at) }}</span>
                    </div>
                    <div v-if="op.operation_type === 'manual' && op.note" class="cp-op-note">
                      {{ op.note }}
                    </div>
                  </div>
                  <strong class="cp-op-amount">{{ compactMoney(op.amount_minor) }}</strong>
                  <button
                    v-if="op.operation_type === 'manual' && !(op as any).pos_sale_id"
                    type="button"
                    class="cp-op-delete"
                    :disabled="deletingOpId === op.id"
                    title="Удалить ручное пробитие"
                    :aria-label="`Удалить ручное пробитие ${compactMoney(op.amount_minor)}`"
                    @click="confirmDeleteManualOp = op"
                  >
                    <TrashIcon aria-hidden="true" />
                  </button>
                </div>
              </div>
              <p v-else class="cp-empty">Операций за сегодня нет.</p>
            </section>
          </div>

          <!-- Правая колонка: Аккаунты клиентов -->
          <div class="cp-col">
            <section class="cp-panel">
              <div class="cp-panel-head">
                <div class="cp-head">
                  <span class="cp-head-icon" aria-hidden="true">
                    <UserCircleIcon />
                  </span>
                  <h3 class="cp-section-label">Аккаунты и доступ</h3>
                </div>
                <span class="cp-pill cp-pill--soft">{{ snapshot.accounts.length }}</span>
              </div>

              <p class="cp-sublabel" style="margin-top: -6px;">
                По умолчанию оплата картой разрешена всем. Здесь можно запретить карту конкретному клиенту или снять паузу.
              </p>

              <!-- Поиск клиента -->
              <form class="cp-inline-form" @submit.prevent="searchProfile">
                <input
                  v-model="accountUsername"
                  type="text"
                  placeholder="@username или Telegram ID"
                  autocomplete="off"
                  class="cp-input"
                  :class="{ 'cp-input--error': Boolean(accountError) }"
                  aria-label="Telegram username без собаки"
                />
                <button
                  type="submit"
                  class="cp-btn cp-btn--primary cp-btn--sm"
                  :disabled="profileSearching"
                >
                  {{ profileSearching ? 'Ищем…' : 'Найти' }}
                </button>
              </form>
              <p v-if="accountError" class="cp-field-error">{{ accountError }}</p>

              <!-- Карточка найденного клиента -->
              <div v-if="foundProfile" class="cp-profile" aria-live="polite">
                <div class="cp-profile-head">
                  <div class="cp-profile-who">
                    <div class="cp-profile-name-row">
                      <strong class="cp-profile-username">@{{ foundProfile.telegram_username }}</strong>
                      <span
                        class="cp-pill"
                        :class="foundProfile.enabled ? 'cp-pill--accent' : 'cp-pill--muted'"
                      >
                        {{ foundProfile.enabled ? 'карта разрешена' : foundProfile.source === 'new' ? 'новый клиент' : 'карта запрещена' }}
                      </span>
                    </div>
                    <div class="cp-profile-meta">
                      <template v-if="foundProfile.source === 'pending'">
                        Ожидает первого входа — запрет применится по @username
                      </template>
                      <template v-else-if="foundProfile.source === 'new'">
                        Новый клиент — по умолчанию оплата картой разрешена
                      </template>
                      <template v-else-if="foundProfile.source === 'default'">
                        TG ID {{ foundProfile.telegram_id || '—' }} · доступ по умолчанию<span v-if="foundProfile.last_issued_at"> · выдача {{ formatPauseDateTime(foundProfile.last_issued_at) }}</span>
                      </template>
                      <template v-else>
                        TG ID {{ foundProfile.telegram_id }}<span v-if="foundProfile.last_issued_at"> · выдача {{ formatPauseDateTime(foundProfile.last_issued_at) }}</span>
                      </template>
                    </div>
                  </div>
                  <button
                    type="button"
                    class="cp-btn cp-btn--sm"
                    :class="foundProfile.enabled ? 'cp-btn--danger-soft' : 'cp-btn--primary'"
                    :disabled="profileToggling"
                    @click="toggleProfileEnabled"
                  >
                    {{ foundProfile.enabled ? 'Запретить карту' : 'Разрешить карту' }}
                  </button>
                </div>

                <!-- Активная пауза -->
                <div v-if="foundProfile.cooldown_until" class="cp-cooldown-banner">
                  <div class="cp-cooldown-text">
                    <ClockIcon class="cp-cooldown-icon" aria-hidden="true" />
                    <span>
                      Пауза до <b>{{ formatPauseDateTime(foundProfile.cooldown_until) }}</b>
                    </span>
                  </div>
                  <button
                    type="button"
                    class="cp-btn cp-btn--secondary cp-btn--xs"
                    :disabled="profileToggling"
                    title="Снять паузу досрочно. После следующей выдачи пауза вернётся."
                    @click="confirmCooldownClear = true"
                  >
                    Снять паузу
                  </button>
                </div>

                <!-- Активный невыданный заказ по карте -->
                <div v-if="foundProfile.has_active_card_order" class="cp-cooldown-banner">
                  <div class="cp-cooldown-text">
                    <ClockIcon class="cp-cooldown-icon" aria-hidden="true" />
                    <span>Есть активный невыданный заказ по карте — второй заказ картой недоступен.</span>
                  </div>
                </div>
              </div>

              <!-- Ограничения и изменения -->
              <div class="cp-subsection">
                <span class="cp-sublabel">Последние изменения</span>
                <div v-if="snapshot.accounts.length" class="cp-accounts-list">
                  <button
                    v-for="account in snapshot.accounts"
                    :key="account.telegram_id"
                    type="button"
                    class="cp-account-row"
                    :aria-label="`Открыть карточку @${account.telegram_username || account.telegram_id}`"
                    @click="openRecentAccount(account)"
                  >
                    <span
                      class="cp-dot"
                      :class="account.enabled ? 'cp-dot--active' : 'cp-dot--off'"
                      aria-hidden="true"
                    />
                    <span class="cp-account-name">
                      @{{ account.telegram_username || account.telegram_id }}
                    </span>
                    <span v-if="cooldownUntil(account)" class="cp-pill cp-pill--warn">пауза</span>
                    <span
                      class="cp-pill"
                      :class="account.enabled ? 'cp-pill--accent' : 'cp-pill--muted'"
                    >
                      {{ account.enabled ? 'разрешено' : 'откл.' }}
                    </span>
                  </button>
                </div>
                <p v-else class="cp-empty">
                  Пока нет ограничений. По умолчанию карта разрешена всем.
                </p>
              </div>
            </section>
          </div>
        </div>
      </template>

      <div v-else class="cp-error-state">
        <span>Не удалось загрузить данные.</span>
        <button type="button" class="cp-btn cp-btn--secondary cp-btn--sm" @click="load">
          Повторить
        </button>
      </div>

      <!-- Подтверждение удаления ручного пробития -->
      <div
        v-if="confirmDeleteManualOp"
        class="cp-confirm-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Подтверждение удаления ручного пробития"
        @click.self="confirmDeleteManualOp = null"
      >
        <div class="cp-confirm-panel">
          <h4>Удалить ручное пробитие?</h4>
          <p>
            Сумма <strong>{{ compactMoney(confirmDeleteManualOp.amount_minor) }}</strong>
            <template v-if="confirmDeleteManualOp.note"> ({{ confirmDeleteManualOp.note }})</template>
            вернётся в свободный дневной и месячный лимит.
          </p>
          <div class="cp-confirm-actions">
            <button type="button" class="cp-btn cp-btn--secondary cp-btn--sm" @click="confirmDeleteManualOp = null">
              Отмена
            </button>
            <button
              type="button"
              class="cp-btn cp-btn--danger-solid cp-btn--sm"
              :disabled="deletingOpId === confirmDeleteManualOp.id"
              @click="removeManualOperation(confirmDeleteManualOp)"
            >
              {{ deletingOpId === confirmDeleteManualOp.id ? 'Удаляем…' : 'Удалить' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Подтверждение принудительного снятия паузы -->
      <div
        v-if="confirmCooldownClear && foundProfile"
        class="cp-confirm-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Подтверждение снятия паузы"
        @click.self="confirmCooldownClear = false"
      >
        <div class="cp-confirm-panel">
          <h4>Снять паузу принудительно?</h4>
          <p>
            @{{ foundProfile.telegram_username }} сможет платить картой сразу.
            После следующей выдачи пауза вернётся на {{ pluralHours(globalCooldownHoursCurrent) }}.
          </p>
          <div class="cp-confirm-actions">
            <button type="button" class="cp-btn cp-btn--secondary cp-btn--sm" @click="confirmCooldownClear = false">
              Отмена
            </button>
            <button
              type="button"
              class="cp-btn cp-btn--primary cp-btn--sm"
              :disabled="profileToggling"
              @click="clearCooldown"
            >
              {{ profileToggling ? 'Снимаем…' : 'Снять паузу' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </AdminModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  ChartBarIcon,
  ClockIcon,
  CreditCardIcon,
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
  TrashIcon,
  UserCircleIcon,
} from "@heroicons/vue/24/outline";
import AdminModal from "@/components/AdminModal.vue";
import { useCrmStore, type CardAccountProfile } from "@/stores/crm";

type Snapshot = NonNullable<ReturnType<typeof useCrmStore>["cardPaymentAdminSnapshot"]>;

const props = defineProps<{
  isOpen: boolean;
  /** @username или Telegram ID: при открытии сразу ищем этого клиента. */
  focusAccount?: string | null;
}>();
const emit = defineEmits<{ close: [] }>();
const crm = useCrmStore();

const snapshot = computed(() => crm.cardPaymentAdminSnapshot);
const loadingCardPaymentAdmin = computed(() => crm.loadingCardPaymentAdmin);
const limits = computed(() => snapshot.value!.limits);

const errorText = ref("");
const busyForm = ref("");

const editingMonthKey = ref("");
const editingMonthLimit = ref(0);
const dailyDelta = ref<number | null>(null);
const globalMaxOrderByn = ref(110);
const globalCooldownHours = ref(6);
const globalMaxOrderMinor = computed(() => Number(snapshot.value?.global_settings?.max_order_minor ?? 11000));
const globalCooldownHoursCurrent = computed(() => Number(snapshot.value?.global_settings?.cooldown_hours ?? 6));
const foundProfile = ref<CardAccountProfile | null>(null);
const profileSearching = ref(false);
const profileToggling = ref(false);
const profileOrderLimit = ref(0);
const profileCooldownDays = ref(10);
const confirmCooldownClear = ref(false);
const manualAmount = ref<number | null>(null);
const manualNote = ref("");
const deletingOpId = ref("");
const confirmDeleteManualOp = ref<Snapshot["operations"][number] | null>(null);
const accountUsername = ref("");
const accountError = ref("");

const todayOperations = computed(() => snapshot.value?.operations || []);

const todayOperationsTotal = computed(() => {
  const total = todayOperations.value.reduce((sum, op) => sum + Number(op.amount_minor || 0), 0);
  return `${compactMoney(total)} за день`;
});

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      accountError.value = "";
      const focus = String(props.focusAccount || "").trim().replace(/^@+/, "");
      void load();
      if (focus) {
        accountUsername.value = focus;
        void searchProfile();
      }
    } else {
      foundProfile.value = null;
      profileSearching.value = false;
      profileToggling.value = false;
      confirmCooldownClear.value = false;
      confirmDeleteManualOp.value = null;
      editingMonthKey.value = "";
      errorText.value = "";
    }
  },
  { immediate: true },
);

const COOLDOWN_DAYS = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

function money(minor: number) {
  return `${(Number(minor || 0) / 100).toFixed(2)} BYN`;
}
function compactMoney(minor: number) {
  return `${new Intl.NumberFormat("ru-BY", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(minor || 0) / 100)} BYN`;
}
function percent(part: number, whole: number) {
  const p = Number(whole || 0) > 0 ? (Number(part || 0) / Number(whole)) * 100 : 0;
  return Math.min(100, Math.max(0, Math.round(p)));
}
function operationTime(value: string) {
  return new Intl.DateTimeFormat("ru-BY", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Minsk",
  }).format(new Date(value));
}
function dateShort(value: string | number | Date) {
  return new Intl.DateTimeFormat("ru-BY", { day: "numeric", month: "short", timeZone: "Europe/Minsk" }).format(new Date(value));
}
watch(
  () => snapshot.value?.global_settings,
  (settings) => {
    if (!settings) return;
    globalMaxOrderByn.value = Number(settings.max_order_minor ?? 11000) / 100;
    globalCooldownHours.value = Number(settings.cooldown_hours ?? 6);
  },
  { immediate: true },
);

function formatPauseDateTime(value: string | number | Date) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const timeFmt = new Intl.DateTimeFormat("ru-BY", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Minsk",
  });
  const dayKeyFmt = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Europe/Minsk",
  });
  if (dayKeyFmt.format(date) === dayKeyFmt.format(new Date())) {
    return timeFmt.format(date);
  }
  const dateFmt = new Intl.DateTimeFormat("ru-BY", {
    day: "numeric",
    month: "short",
    timeZone: "Europe/Minsk",
  });
  return `${dateFmt.format(date)}, ${timeFmt.format(date)}`;
}

function pluralHours(hours: number) {
  if (hours === 0) return "без паузы";
  const mod10 = hours % 10;
  const mod100 = hours % 100;
  if (mod10 === 1 && mod100 !== 11) return `${hours} час`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${hours} часа`;
  return `${hours} часов`;
}

function cooldownUntil(account: Snapshot["accounts"][number]): number | null {
  if (account.cooldown_until) {
    const until = new Date(account.cooldown_until).getTime();
    return !Number.isNaN(until) && until > Date.now() ? until : null;
  }
  if (!account.cooldown_started_at) return null;
  const pauseHours = Number(globalCooldownHoursCurrent.value ?? 6);
  if (pauseHours <= 0) return null;
  const until = new Date(account.cooldown_started_at).getTime() + pauseHours * 60 * 60 * 1000;
  return until > Date.now() ? until : null;
}

function requestClose() {
  emit("close");
}

async function run(action: () => Promise<unknown>, busyKey = "") {
  errorText.value = "";
  busyForm.value = busyKey;
  try {
    await action();
    return true;
  } catch (error: any) {
    errorText.value = error?.message || "Не удалось сохранить изменения";
    return false;
  } finally {
    busyForm.value = "";
  }
}

async function load() {
  await run(() => crm.fetchCardPaymentAdmin());
}

function monthName(monthKey: string) {
  const [year, month] = monthKey.split("-").map(Number);
  const label = new Intl.DateTimeFormat("ru-BY", { month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function startEditMonth(month: { month_key: string; limit_minor: number }) {
  editingMonthKey.value = month.month_key;
  editingMonthLimit.value = Number(month.limit_minor) / 100;
}

async function saveMonth() {
  if (editingMonthLimit.value == null || editingMonthLimit.value < 0) return;
  const ok = await run(
    () => crm.setCardMonthlyLimit(editingMonthKey.value, editingMonthLimit.value),
    "monthly",
  );
  if (ok) editingMonthKey.value = "";
}

async function adjustDaily() {
  if (dailyDelta.value == null || dailyDelta.value === 0) return;
  const ok = await run(() => crm.adjustCardDailyLimit(dailyDelta.value!), "daily");
  if (ok) dailyDelta.value = null;
}

async function saveGlobalMaxOrder() {
  const val = Number(globalMaxOrderByn.value);
  if (!Number.isFinite(val) || val <= 0) {
    errorText.value = "Лимит на 1 заказ должен быть больше нуля";
    return;
  }
  await run(() => crm.updateCardGlobalSettings({ max_order: val }), "global_max_order");
}

async function saveGlobalCooldownHours() {
  const hours = Number(globalCooldownHours.value);
  if (!Number.isInteger(hours) || hours < 0 || hours > 720) {
    errorText.value = "Пауза: целое число часов от 0 до 720";
    return;
  }
  await run(() => crm.updateCardGlobalSettings({ cooldown_hours: hours }), "global_cooldown");
}

function pluralDays(days: number) {
  const mod10 = days % 10;
  const mod100 = days % 100;
  if (mod10 === 1 && mod100 !== 11) return `${days} день`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${days} дня`;
  return `${days} дней`;
}

async function searchProfile() {
  accountError.value = "";
  foundProfile.value = null;
  const username = accountUsername.value.trim().replace(/^@+/, "");
  if (!username) {
    accountError.value = "Введите @username клиента.";
    return;
  }
  profileSearching.value = true;
  try {
    const profile = await crm.searchCardProfile(username);
    foundProfile.value = profile;
    profileOrderLimit.value = Number(profile.max_order_minor) / 100;
    profileCooldownDays.value = Number(profile.cooldown_days ?? 10);
  } catch (error: any) {
    if (error?.status === 404 || String(error?.message || "").includes("не найден")) {
      foundProfile.value = {
        source: "new",
        telegram_id: null,
        telegram_username: username,
        enabled: true,
        monthly_limit_minor: 0,
        max_order_minor: globalMaxOrderMinor.value,
        tariff_id: null,
        tariff_title: null,
        cooldown_started_at: null,
        cooldown_until: null,
        cooldown_minutes_left: 0,
        cooldown_days_left: 0,
        cooldown_hours: globalCooldownHoursCurrent.value,
        cooldown_days: Math.ceil(globalCooldownHoursCurrent.value / 24),
        has_active_card_order: false,
        last_issued_at: null,
      };
    } else {
      accountError.value = error?.message || "Не удалось загрузить профиль";
    }
  } finally {
    profileSearching.value = false;
  }
}

function openRecentAccount(account: { telegram_id: string; telegram_username: string | null }) {
  accountUsername.value = account.telegram_username || account.telegram_id;
  void searchProfile();
}

async function toggleProfileEnabled() {
  if (!foundProfile.value) return;
  profileToggling.value = true;
  errorText.value = "";
  try {
    if (foundProfile.value.source === "linked" && foundProfile.value.telegram_id) {
      await crm.updateCardAccount(foundProfile.value.telegram_id, {
        enabled: !foundProfile.value.enabled,
      });
    } else if (foundProfile.value.telegram_id) {
      await crm.saveCardAccount({
        telegram_id: foundProfile.value.telegram_id,
        telegram_username: foundProfile.value.telegram_username || "",
        enabled: !foundProfile.value.enabled,
      });
    } else {
      await crm.saveCardAccount({
        telegram_username: foundProfile.value.telegram_username || "",
        enabled: !foundProfile.value.enabled,
      });
    }
    await refreshProfile();
    void load();
  } catch (error: any) {
    errorText.value = error?.message || "Не удалось изменить разрешение";
  } finally {
    profileToggling.value = false;
  }
}

async function saveProfileOrderLimit() {
  if (!foundProfile.value || !foundProfile.value.telegram_id) {
    errorText.value = "Лимит сохранится после первого входа клиента в приложение";
    return;
  }
  if (profileOrderLimit.value == null || profileOrderLimit.value <= 0) {
    errorText.value = "Лимит заказа должен быть больше нуля";
    return;
  }
  profileToggling.value = true;
  errorText.value = "";
  try {
    await crm.updateCardAccount(foundProfile.value.telegram_id, {
      max_order: profileOrderLimit.value,
    });
    await refreshProfile();
  } catch (error: any) {
    errorText.value = error?.message || "Не удалось сохранить лимит";
  } finally {
    profileToggling.value = false;
  }
}

const cooldownDaysChanged = computed(
  () =>
    foundProfile.value != null &&
    Number.isFinite(Number(profileCooldownDays.value)) &&
    Number(profileCooldownDays.value) !== Number(foundProfile.value.cooldown_days ?? 10),
);

function resetCooldownDays() {
  profileCooldownDays.value = Number(foundProfile.value?.cooldown_days ?? 10);
}

async function saveCooldownDays() {
  if (!foundProfile.value || !foundProfile.value.telegram_id) {
    errorText.value = "Длительность паузы сохранится после первого входа клиента в приложение";
    return;
  }
  const days = Number(profileCooldownDays.value);
  if (!Number.isInteger(days) || days < 0 || days > 365) {
    errorText.value = "Дни паузы: целое число от 0 до 365";
    return;
  }
  profileToggling.value = true;
  errorText.value = "";
  try {
    await crm.setCardAccountCooldownDays(foundProfile.value.telegram_id, days);
    await refreshProfile();
  } catch (error: any) {
    errorText.value = error?.message || "Не удалось сохранить длительность паузы";
  } finally {
    profileToggling.value = false;
  }
}

async function clearCooldown() {
  if (!foundProfile.value?.telegram_id) return;
  profileToggling.value = true;
  errorText.value = "";
  try {
    await crm.clearCardAccountCooldown(foundProfile.value.telegram_id);
    confirmCooldownClear.value = false;
    await refreshProfile();
  } catch (error: any) {
    errorText.value = error?.message || "Не удалось снять паузу";
    confirmCooldownClear.value = false;
  } finally {
    profileToggling.value = false;
  }
}

async function refreshProfile() {
  const username = foundProfile.value?.telegram_username;
  if (!username) return;
  try {
    const profile = await crm.searchCardProfile(username);
    foundProfile.value = profile;
    profileOrderLimit.value = Number(profile.max_order_minor) / 100;
    profileCooldownDays.value = Number(profile.cooldown_days ?? 10);
  } catch {
    // профиль мог стать недоступным — оставляем как есть
  }
}

async function addManual() {
  if (!manualAmount.value || manualAmount.value <= 0) return;
  const ok = await run(() => crm.addManualCardPayment(manualAmount.value!, manualNote.value), "manual");
  if (ok) {
    manualAmount.value = null;
    manualNote.value = "";
  }
}

async function removeManualOperation(op: Snapshot["operations"][number]) {
  deletingOpId.value = op.id;
  errorText.value = "";
  try {
    await crm.deleteManualCardPayment(op.id);
    confirmDeleteManualOp.value = null;
  } catch (error: any) {
    errorText.value = error?.message || "Не удалось удалить ручное пробитие";
    confirmDeleteManualOp.value = null;
  } finally {
    deletingOpId.value = "";
  }
}
</script>

<style scoped>
/* Единый стиль с CustomerHubModal и страницей «Заказы» */
.crm-card-payments {
  --cp-ink: #081b4b;
  --cp-text: #233e70;
  --cp-muted: #66799e;
  --cp-faint: #8999b7;
  --cp-line: #eaf0f9;
  --cp-field: #dce8fa;
  --cp-soft: #f7fbff;
  --cp-tint: #f2f6fd;
  --cp-accent: #1759ed;
  --cp-accent-soft: #edf5ff;
  --cp-danger-ink: #d92342;
  --cp-danger-soft: #fff1f3;
  --cp-primary: linear-gradient(100deg, #05b8ff, #185dff);
  --cp-secondary: linear-gradient(#f7faff, #e9f0fa);
  --cp-card: linear-gradient(140deg, #fff, #edf6ff);

  display: grid;
  gap: 14px;
  min-width: 0;
  color: var(--cp-ink);
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
  font-size: 13px;
  line-height: 1.4;
}
.crm-card-payments *, .crm-card-payments *::before { box-sizing: border-box; }
.crm-card-payments p, .crm-card-payments h3, .crm-card-payments h4 { margin: 0; }
.crm-card-payments button { font-family: inherit; }
.crm-card-payments :is(input, button):focus-visible { outline: 2px solid #0958ff; outline-offset: 2px; }

.cp-loading {
  padding: 40px 16px;
  text-align: center;
  color: var(--cp-muted);
  font-size: 13px;
}

.cp-error-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 32px 16px;
  color: var(--cp-muted);
}

/* Алерты */
.cp-alert {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 12px;
  font-size: 12.5px;
}
.cp-alert--error {
  border: 1px solid #ffd4dc;
  background: var(--cp-danger-soft);
  color: #b82648;
}
.cp-alert-icon { width: 17px; height: 17px; flex-shrink: 0; }
.cp-alert-text { flex: 1; min-width: 0; }
.cp-alert-close {
  border: 0;
  background: transparent;
  color: #b82648;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

/* Сводные карточки */
.cp-stats-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.cp-stat-card {
  display: grid;
  gap: 8px;
  padding: 14px 16px;
  border: 1px solid var(--cp-field);
  border-radius: 16px;
  background: var(--cp-card);
}
.cp-stat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.cp-stat-figure {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px;
}
.cp-stat-figure strong {
  font-size: 24px;
  font-weight: 850;
  letter-spacing: -.035em;
  font-variant-numeric: tabular-nums;
  color: var(--cp-ink);
}
.cp-stat-figure span {
  font-size: 12px;
  font-weight: 500;
  color: var(--cp-muted);
}
.cp-progress {
  height: 5px;
  border-radius: 999px;
  background: var(--cp-field);
  overflow: hidden;
}
.cp-progress > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--cp-primary);
  transition: width .25s ease;
}
.cp-stat-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  font-size: 11.5px;
  color: var(--cp-muted);
}
.cp-stat-meta b { color: var(--cp-text); font-weight: 700; font-variant-numeric: tabular-nums; }

/* Основная 2-колоночная сетка */
.cp-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}
.cp-col {
  display: grid;
  gap: 14px;
  min-width: 0;
}

/* Карточки-панели в стиле CustomerHub */
.cp-panel {
  display: grid;
  align-content: start;
  gap: 12px;
  min-width: 0;
  padding: 14px 16px 16px;
  border: 1px solid var(--cp-line);
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 2px 8px #20386908;
}
.cp-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 26px;
}
.cp-head {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}
.cp-head-icon {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: var(--cp-primary);
  color: #fff;
}
.cp-head-icon svg { width: 15px; height: 15px; stroke-width: 2; }
.cp-section-label {
  color: #5b6d93;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: .08em;
  line-height: 1.3;
  text-transform: uppercase;
}

.cp-subsection {
  display: grid;
  gap: 8px;
  min-width: 0;
}
.cp-subsection + .cp-subsection {
  padding-top: 12px;
  border-top: 1px solid var(--cp-line);
}
.cp-sublabel {
  display: block;
  font-size: 12px;
  font-weight: 650;
  color: var(--cp-text);
}
.cp-sublabel b { color: var(--cp-ink); font-weight: 750; font-variant-numeric: tabular-nums; }

/* Пилсы */
.cp-pill {
  display: inline-flex;
  align-items: center;
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
}
.cp-pill--accent { background: var(--cp-accent-soft); color: var(--cp-accent); }
.cp-pill--soft { background: var(--cp-tint); color: var(--cp-text); }
.cp-pill--muted { background: #eef2f7; color: var(--cp-muted); }
.cp-pill--warn { background: #fff1f3; color: #c92b4f; }

/* Инпуты и кнопки */
.cp-input {
  width: 100%;
  min-width: 0;
  flex: 1;
  height: 36px;
  padding: 0 11px;
  border: 1px solid var(--cp-field);
  border-radius: 10px;
  background: var(--cp-soft);
  color: var(--cp-ink);
  font: inherit;
  font-size: 13px;
  transition: border-color .15s, background .15s;
}
.cp-input::placeholder { color: var(--cp-faint); opacity: 1; }
.cp-input:focus { border-color: #93b7f4; background: #fff; outline: none; }
.cp-input--error { border-color: #f43f5e; }
.cp-input--amount { flex: 0 0 96px; }
.cp-input--days { flex: 0 0 76px; text-align: center; font-variant-numeric: tabular-nums; }

.cp-inline-form {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.cp-manual-grid {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.cp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex-shrink: 0;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: filter .15s, background .15s;
}
.cp-btn:disabled { opacity: .6; cursor: not-allowed; }
.cp-btn:not(:disabled):hover { filter: brightness(1.03); }
.cp-btn--sm { height: 36px; padding: 0 13px; }
.cp-btn--xs { height: 30px; padding: 0 10px; font-size: 11.5px; }
.cp-btn--primary {
  border: 1px solid transparent;
  background: var(--cp-primary);
  color: #fff;
  box-shadow: 0 4px 12px #148cff24;
}
.cp-btn--secondary {
  border: 1px solid var(--cp-field);
  background: var(--cp-secondary);
  color: var(--cp-text);
}
.cp-btn--danger-soft {
  border: 1px solid #ffd4dc;
  background: var(--cp-danger-soft);
  color: var(--cp-danger-ink);
}
.cp-btn--danger-solid {
  border: 1px solid transparent;
  background: linear-gradient(115deg, #ff685a, #fa104f);
  color: #fff;
}

/* Месячные лимиты */
.cp-month-list { display: grid; gap: 8px; }
.cp-month-item {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--cp-line);
  border-radius: 12px;
  background: #fff;
}
.cp-month-item--current {
  border-color: var(--cp-field);
  background: var(--cp-soft);
}
.cp-month-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.cp-month-info { min-width: 0; }
.cp-month-name {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 13px;
  font-weight: 700;
  color: var(--cp-ink);
}
.cp-month-value { font-size: 11.5px; color: var(--cp-muted); margin-top: 2px; }
.cp-month-value b { color: var(--cp-text); font-weight: 700; font-variant-numeric: tabular-nums; }

/* Операции */
.cp-ops-list {
  display: grid;
  gap: 6px;
  max-height: 220px;
  overflow-y: auto;
  padding-right: 2px;
}
.cp-op-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--cp-soft);
}
.cp-op-info { min-width: 0; flex: 1; }
.cp-op-title {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--cp-ink);
}
.cp-op-time { font-size: 11px; font-weight: 500; color: var(--cp-faint); font-variant-numeric: tabular-nums; }
.cp-op-note {
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--cp-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cp-op-amount { flex-shrink: 0; font-size: 12.5px; font-weight: 750; font-variant-numeric: tabular-nums; color: var(--cp-ink); }
.cp-op-delete {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--cp-faint);
  cursor: pointer;
  transition: color .15s, background .15s, border-color .15s;
}
.cp-op-delete svg { width: 14px; height: 14px; }
.cp-op-delete:hover { color: var(--cp-danger-ink); background: var(--cp-danger-soft); border-color: #ffd4dc; }
.cp-op-delete:disabled { opacity: .5; cursor: not-allowed; }

/* Профиль найденного клиента */
.cp-profile {
  display: grid;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--cp-field);
  border-radius: 14px;
  background: var(--cp-card);
}
.cp-profile-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}
.cp-profile-who { min-width: 0; flex: 1; }
.cp-profile-name-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.cp-profile-username { font-size: 14px; font-weight: 750; color: var(--cp-ink); }
.cp-profile-meta { margin-top: 3px; font-size: 11.5px; color: var(--cp-muted); }

.cp-cooldown-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid #ffd4dc;
  border-radius: 10px;
  background: var(--cp-danger-soft);
}
.cp-cooldown-text {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #b82648;
}
.cp-cooldown-icon { width: 15px; height: 15px; flex-shrink: 0; }

.cp-profile-controls {
  display: grid;
  gap: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--cp-field);
}
.cp-control-group { display: grid; gap: 6px; }
.cp-hint-inline { font-size: 11.5px; color: var(--cp-muted); }

/* Список последних аккаунтов */
.cp-accounts-list {
  display: grid;
  gap: 4px;
  max-height: 240px;
  overflow-y: auto;
}
.cp-account-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background .15s, border-color .15s;
}
.cp-account-row:hover { background: var(--cp-soft); border-color: var(--cp-line); }
.cp-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.cp-dot--active { background: var(--cp-accent); }
.cp-dot--off { background: #cbd5e1; }
.cp-account-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 600;
  color: var(--cp-ink);
}

.cp-field-error { font-size: 12px; font-weight: 600; color: var(--cp-danger-ink); }
.cp-empty { font-size: 12px; color: var(--cp-muted); padding: 4px 0; }

/* Модалка подтверждения */
.cp-confirm-overlay {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgb(8 27 75 / 38%);
  backdrop-filter: blur(6px);
}
.cp-confirm-panel {
  width: 100%;
  max-width: 380px;
  padding: 20px;
  border: 1px solid var(--cp-line);
  border-radius: 18px;
  background: radial-gradient(ellipse at 75% 0%, #e7f1ff, transparent 65%), #f6f9fc;
  color: var(--cp-ink);
  box-shadow: 0 24px 70px #03071140;
}
.cp-confirm-panel h4 { font-size: 16px; font-weight: 800; letter-spacing: -.02em; }
.cp-confirm-panel p { margin-top: 8px; font-size: 13px; color: var(--cp-text); line-height: 1.45; }
.cp-confirm-actions {
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 820px) {
  .cp-stats-grid,
  .cp-layout { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 520px) {
  .cp-manual-grid { flex-wrap: wrap; }
  .cp-input--amount { flex: 1 1 100px; }
  .cp-input { font-size: 16px; }
}
</style>

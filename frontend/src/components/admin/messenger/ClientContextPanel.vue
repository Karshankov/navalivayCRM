<template>
  <aside class="tg-client-panel">
    <div class="tg-client-panel__head">
      <span>Карточка клиента</span>
      <button v-if="closable" type="button" class="tg-client-panel__close" @click="$emit('close')">✕</button>
    </div>

    <div v-if="!ctx" class="tg-client-panel__empty">
      Выберите чат, чтобы увидеть данные клиента
    </div>

    <!-- Клиент найден в CRM -->
    <div v-else-if="ctx.matched && ctx.customer" class="tg-client-panel__body">
      <div class="tg-client-hero">
        <div class="tg-client-avatar">
          <img
            v-if="avatarSrc && !avatarBroken"
            :src="avatarSrc"
            :alt="fullName"
            class="tg-client-avatar__img"
            @error="avatarBroken = true"
          />
          <span v-else>{{ initials(ctx.customer.first_name || ctx.customer.telegram_username || '?') }}</span>
        </div>
        <div class="tg-client-hero__info">
          <strong>{{ fullName }}</strong>
          <button
            v-if="ctx.customer.telegram_username"
            type="button"
            class="tg-client-username"
            title="Нажмите, чтобы скопировать @username"
            @click="copyUsername(ctx.customer.telegram_username)"
          >
            @{{ ctx.customer.telegram_username }}
            <small v-if="copiedUsername">✓</small>
          </button>
          <span v-if="ctx.customer.client_number" class="tg-client-num">Клиент №{{ ctx.customer.client_number }}</span>
        </div>
      </div>

      <div v-if="ctx.active_block" class="tg-client-blocked-banner">
        ⛔ Клиент заблокирован
        <small v-if="ctx.active_block.reason">{{ ctx.active_block.reason }}</small>
      </div>

      <!-- Метрики (как на референсе, в стиле CRM) -->
      <div class="tg-client-stats">
        <div v-if="ctx.cashback" class="tg-client-stat">
          <span class="tg-client-stat__label">Уровень</span>
          <strong class="tg-client-stat__value tg-client-stat__value--gold">
            Уровень {{ ctx.cashback.level }} · {{ ctx.cashback.rate }}%
          </strong>
        </div>
        <div class="tg-client-stat">
          <span class="tg-client-stat__label">Всего покупок</span>
          <strong class="tg-client-stat__value">{{ formatMoney(ctx.customer.total_spent_byn) }} BYN</strong>
        </div>
        <div v-if="ctx.cashback" class="tg-client-stat">
          <span class="tg-client-stat__label">Кэшбэк</span>
          <strong class="tg-client-stat__value tg-client-stat__value--green">
            {{ formatMoney(ctx.cashback.balance_byn) }} BYN
            <small v-if="ctx.cashback.frozen">(заморожен)</small>
          </strong>
        </div>
        <div class="tg-client-stat">
          <span class="tg-client-stat__label">Заказы</span>
          <strong class="tg-client-stat__value">{{ ctx.customer.orders_count }}</strong>
        </div>
      </div>

      <!-- Теги CRM на чате -->
      <div class="tg-client-section">
        <div class="tg-client-section__head">
          <div class="tg-client-section__title">Теги чата</div>
          <button type="button" class="tg-client-add-tag-btn" @click="creatingTag = !creatingTag">
            {{ creatingTag ? '✕' : '+ Тег' }}
          </button>
        </div>
        <div v-if="creatingTag" class="tg-client-tag-form">
          <input v-model="newTagName" type="text" placeholder="Название тега" @keyup.enter="submitNewTag" />
          <input v-model="newTagColor" type="color" title="Цвет тега" />
          <button type="button" :disabled="!newTagName.trim()" @click="submitNewTag">Ок</button>
        </div>
        <div class="tg-client-tags">
          <button
            v-for="tag in store.tags"
            :key="tag.id"
            type="button"
            class="tg-client-tag"
            :class="{ active: hasTag(tag.id) }"
            :style="hasTag(tag.id) ? { background: tag.color, borderColor: tag.color, color: '#fff' } : { borderColor: tag.color, color: tag.color }"
            @click="toggleTag(tag.id)"
          >
            {{ tag.name }}
          </button>
        </div>
      </div>

      <!-- Активные заказы с быстрыми действиями -->
      <div v-if="ctx.active_orders?.length" class="tg-client-section">
        <div class="tg-client-section__title">Активные заказы ({{ ctx.active_orders.length }})</div>
        <div class="tg-client-orders">
          <div v-for="ord in ctx.active_orders" :key="ord.id" class="tg-client-order">
            <div class="tg-client-order__top">
              <strong>#{{ ord.order_number }}</strong>
              <span class="tg-client-order__badge" :data-status="ord.status">{{ statusLabel(ord.status) }}</span>
              <b>{{ formatMoney(ord.final_amount) }} BYN</b>
            </div>
            <div class="tg-client-order__meta">
              {{ ord.delivery_type === 'delivery' ? '🚗 Яндекс Доставка' : '🏪 Самовывоз' }}
            </div>
            <div class="tg-client-order__actions">
              <button
                v-if="ord.status === 'new' || ord.status === 'in_progress'"
                type="button"
                class="tg-client-order__btn tg-client-order__btn--primary"
                :disabled="orderBusyId === ord.id"
                @click="markAssembled(ord.id)"
              >
                Собрать
              </button>
              <button
                v-else-if="ord.status === 'completed'"
                type="button"
                class="tg-client-order__btn tg-client-order__btn--success"
                :disabled="orderBusyId === ord.id"
                @click="markDelivered(ord.id)"
              >
                Выдать
              </button>
              <button
                type="button"
                class="tg-client-order__btn"
                @click="openOrder(ord.id)"
              >
                Открыть →
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Действия с профилем -->
      <div class="tg-client-links">
        <button type="button" class="tg-client-link" @click="$emit('openProfile', ctx.customer.id)">
          <span class="tg-client-link__left">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
            Профиль, кэшбэк и скидки
          </span>
          <span class="tg-client-link__chev">›</span>
        </button>
        <button type="button" class="tg-client-link" @click="openOrdersList">
          <span class="tg-client-link__left">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" /><line x1="3" y1="6" x2="21" y2="6" /><path d="M16 10a4 4 0 0 1-8 0" /></svg>
            Все заказы клиента
          </span>
          <span class="tg-client-link__chev">›</span>
        </button>
        <button
          type="button"
          class="tg-client-link tg-client-link--danger"
          @click="$emit('openProfile', ctx.customer.id)"
        >
          <span class="tg-client-link__left">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><line x1="4.93" y1="4.93" x2="19.07" y2="19.07" /></svg>
            {{ ctx.active_block ? 'Управление блокировкой' : 'Заблокировать' }}
          </span>
          <span class="tg-client-link__chev">›</span>
        </button>
      </div>
    </div>

    <!-- Контакт НЕ найден в базе CRM -->
    <div v-else class="tg-client-panel__body">
      <div class="tg-client-hero">
        <div class="tg-client-avatar">{{ initials(ctx.peer?.title || '?') }}</div>
        <div class="tg-client-hero__info">
          <strong>{{ ctx.peer?.title || 'Контакт Telegram' }}</strong>
          <span v-if="ctx.peer?.username">@{{ ctx.peer.username }}</span>
          <span class="tg-client-num">ID {{ ctx.peer?.peer_id }}</span>
        </div>
      </div>

      <p class="tg-client-unmatched">
        Этот контакт ещё не привязан к клиенту CRM. Вы можете создать нового клиента в 1 клик или привязать к существующему.
      </p>

      <button
        type="button"
        class="tg-client-btn-primary"
        :disabled="creatingCustomer"
        @click="createCustomer"
      >
        {{ creatingCustomer ? 'Создаём…' : '+ Создать клиента в CRM' }}
      </button>

      <div class="tg-client-link-search">
        <input
          v-model="linkSearch"
          type="text"
          placeholder="Найти клиента (имя / @username)…"
          @input="searchCustomers"
        />
        <div v-if="foundCustomers.length" class="tg-client-link-results">
          <button
            v-for="c in foundCustomers"
            :key="c.id"
            type="button"
            @click="linkCustomer(c.id)"
          >
            <strong>{{ [c.first_name, c.last_name].filter(Boolean).join(' ') || c.telegram_username || c.id }}</strong>
            <small v-if="c.telegram_username">@{{ c.telegram_username }}</small>
          </button>
        </div>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useMessengerStore } from '@/stores/messenger';
import { useCrmStore } from '@/stores/crm';
import { useAdminStore } from '@/stores/admin';

defineProps<{ closable?: boolean }>();
defineEmits<{ close: []; openProfile: [customerId: string] }>();

const store = useMessengerStore();
const crmStore = useCrmStore();
const adminStore = useAdminStore();
const router = useRouter();

const ctx = computed(() => store.activeCustomerContext);
const avatarBroken = ref(false);
const avatarSrc = computed(() => {
  if (!store.activeAccountId || !store.activePeerId) return '';
  return `/api/admin/crm/messenger/avatar/${encodeURIComponent(store.activeAccountId)}/${encodeURIComponent(store.activePeerId)}?token=${encodeURIComponent(adminStore.token || '')}`;
});
watch(() => `${store.activeAccountId}:${store.activePeerId}`, () => { avatarBroken.value = false; });
const orderBusyId = ref<string | null>(null);
const creatingCustomer = ref(false);
const copiedUsername = ref(false);
const creatingTag = ref(false);
const newTagName = ref('');
const newTagColor = ref('#8774e1');
const linkSearch = ref('');
const foundCustomers = ref<Array<{ id: string; first_name?: string; last_name?: string; telegram_username?: string }>>([]);

const fullName = computed(() => {
  const c = ctx.value?.customer;
  if (!c) return '';
  return [c.first_name, c.last_name].filter(Boolean).join(' ') || (c.telegram_username ? `@${c.telegram_username}` : 'Клиент');
});

function initials(name: string) {
  return String(name || '?').trim().slice(0, 1).toUpperCase();
}

async function copyUsername(username: string) {
  try {
    await navigator.clipboard.writeText(`@${username}`);
    copiedUsername.value = true;
    setTimeout(() => { copiedUsername.value = false; }, 1600);
  } catch { /* ignore */ }
}

function formatMoney(val: number) {
  return Number(val || 0).toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function statusLabel(status: string) {
  const map: Record<string, string> = {
    new: 'Новый',
    in_progress: 'В работе',
    completed: 'Собран',
    delivered: 'Выдан',
    cancelled: 'Отменён',
  };
  return map[status] || status;
}

function hasTag(tagId: string) {
  return Boolean(ctx.value?.tags?.some((t) => t.id === tagId));
}

async function toggleTag(tagId: string) {
  if (!store.activePeerId) return;
  const current = (ctx.value?.tags || []).map((t) => t.id);
  const next = current.includes(tagId) ? current.filter((id) => id !== tagId) : [...current, tagId];
  await store.updateDialogTags(store.activePeerId, next);
}

async function submitNewTag() {
  const name = newTagName.value.trim();
  if (!name) return;
  const created = await store.createTag(name, newTagColor.value);
  newTagName.value = '';
  creatingTag.value = false;
  if (created?.id && store.activePeerId) {
    await toggleTag(created.id);
  }
}

async function markAssembled(orderId: string) {
  orderBusyId.value = orderId;
  try {
    await crmStore.updateOrderStatus(orderId, 'completed');
    if (store.activeAccountId && store.activePeerId) {
      await store.fetchCustomerContext(store.activeAccountId, store.activePeerId);
    }
  } finally {
    orderBusyId.value = null;
  }
}

async function markDelivered(orderId: string) {
  if (!window.confirm('Отметить заказ как выданный?')) return;
  orderBusyId.value = orderId;
  try {
    await crmStore.updateOrderStatus(orderId, 'delivered');
    if (store.activeAccountId && store.activePeerId) {
      await store.fetchCustomerContext(store.activeAccountId, store.activePeerId);
    }
  } finally {
    orderBusyId.value = null;
  }
}

function openOrder(orderId: string) {
  store.closeDrawer();
  void router.push(`/admin/crm/orders/${orderId}`);
}

function openOrdersList() {
  store.closeDrawer();
  void router.push('/admin/crm/orders');
}

async function createCustomer() {
  if (!store.activePeerId) return;
  creatingCustomer.value = true;
  try {
    await store.createCustomerFromDialog(store.activePeerId, ctx.value?.peer?.title);
  } finally {
    creatingCustomer.value = false;
  }
}

let searchTimer: ReturnType<typeof setTimeout> | null = null;
function searchCustomers() {
  if (searchTimer) clearTimeout(searchTimer);
  const q = linkSearch.value.trim();
  if (q.length < 2) {
    foundCustomers.value = [];
    return;
  }
  searchTimer = setTimeout(async () => {
    try {
      const list = await crmStore.fetchCustomers({ search: q, limit: 6 } as any);
      foundCustomers.value = Array.isArray(list) ? list : (crmStore.customers || []).slice(0, 6);
    } catch {
      foundCustomers.value = [];
    }
  }, 250);
}

async function linkCustomer(customerId: string) {
  if (!store.activePeerId) return;
  await store.linkCustomerToDialog(store.activePeerId, customerId);
  linkSearch.value = '';
  foundCustomers.value = [];
}
</script>

<style scoped>
.tg-client-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  border-left: 1px solid var(--tg-border);
  background: var(--tg-surface);
  overflow: hidden;
}
.tg-client-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 56px;
  padding: 0 16px;
  border-bottom: 1px solid var(--tg-border);
  font-size: 15px;
  font-weight: 600;
  color: var(--tg-ink);
  flex-shrink: 0;
}
.tg-client-panel__close {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 0;
  background: transparent;
  color: var(--tg-ink-secondary);
  cursor: pointer;
  font-size: 15px;
  display: grid;
  place-items: center;
}
.tg-client-panel__close:hover { background: var(--tg-surface-hover); color: var(--tg-ink); }
.tg-client-panel__empty {
  padding: 28px 16px;
  text-align: center;
  font-size: 13px;
  color: var(--tg-ink-muted);
}
.tg-client-panel__body {
  flex: 1;
  overflow-y: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.tg-client-hero {
  display: flex;
  align-items: center;
  gap: 12px;
}
.tg-client-avatar {
  width: 54px;
  height: 54px;
  border-radius: 50%;
  background: linear-gradient(135deg, #8774e1, #665fff);
  color: #fff;
  font-size: 20px;
  font-weight: 600;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.tg-client-hero__info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.tg-client-hero__info strong {
  font-size: 15px;
  font-weight: 700;
  color: var(--tg-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-client-hero__info span {
  font-size: 12px;
  color: var(--tg-ink-secondary);
}
.tg-client-username {
  align-self: flex-start;
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--tg-accent);
  font-size: 13px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.tg-client-username:hover { text-decoration: underline; }
.tg-client-link__left {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}
.tg-client-link__chev {
  color: var(--tg-ink-muted);
  font-size: 16px;
}
.tg-client-num {
  font-size: 11px !important;
  color: var(--tg-ink-muted) !important;
}
.tg-client-blocked-banner {
  padding: 9px 12px;
  border-radius: 12px;
  background: rgba(239, 68, 68, 0.12);
  color: #dc2626;
  font-size: 12px;
  font-weight: 700;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.tg-client-stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.tg-client-stat {
  padding: 10px 11px;
  border-radius: 12px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.tg-client-stat__label {
  font-size: 11px;
  color: var(--tg-ink-muted);
}
.tg-client-stat__value {
  font-size: 13px;
  font-weight: 700;
  color: var(--tg-ink);
}
.tg-client-stat__value--gold { color: #d97706; }
.tg-client-stat__value--green { color: #059669; }
.tg-client-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tg-client-section__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.tg-client-add-tag-btn {
  border: 0;
  background: transparent;
  color: var(--tg-accent);
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.tg-client-tag-form {
  display: flex;
  align-items: center;
  gap: 5px;
}
.tg-client-tag-form input[type="text"] {
  flex: 1;
  min-width: 0;
  padding: 5px 8px;
  border-radius: 8px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface-muted);
  color: var(--tg-ink);
  font-size: 12px;
}
.tg-client-tag-form input[type="color"] {
  width: 28px;
  height: 28px;
  border: 0;
  background: transparent;
  cursor: pointer;
  padding: 0;
}
.tg-client-tag-form button {
  border: 0;
  border-radius: 7px;
  padding: 5px 9px;
  background: var(--tg-accent);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.tg-client-section__title {
  font-size: 11px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--tg-ink-muted);
}
.tg-client-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.tg-client-tag {
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid;
  background: transparent;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.tg-client-orders {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tg-client-order {
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tg-client-order__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 12px;
}
.tg-client-order__badge {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--tg-primary-soft);
  color: var(--tg-primary-solid);
}
.tg-client-order__meta {
  font-size: 11px;
  color: var(--tg-ink-secondary);
}
.tg-client-order__actions {
  display: flex;
  gap: 6px;
}
.tg-client-order__btn {
  flex: 1;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface);
  color: var(--tg-ink);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.tg-client-avatar__img {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
  display: block;
}
.tg-client-order__btn--primary {
  border: 0;
  background: var(--tg-primary);
  color: #fff;
}
.tg-client-order__btn--success {
  border: 0;
  background: #22c55e;
  color: #fff;
}
.tg-client-links {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px solid var(--tg-border);
}
.tg-client-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 10px;
  border-radius: 10px;
  border: 0;
  background: transparent;
  color: var(--tg-ink);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.tg-client-link:hover { background: var(--tg-surface-hover); }
.tg-client-link--danger { color: #ef4444; }
.tg-client-unmatched {
  margin: 0;
  font-size: 12px;
  color: var(--tg-ink-secondary);
  line-height: 1.5;
}
.tg-client-btn-primary {
  width: 100%;
  padding: 10px 14px;
  border-radius: 12px;
  border: 0;
  background: var(--tg-primary);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.tg-client-link-search {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tg-client-link-search input {
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface-muted);
  color: var(--tg-ink);
  font-size: 12px;
}
.tg-client-link-results {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.tg-client-link-results button {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--tg-border);
  background: var(--tg-surface);
  color: var(--tg-ink);
  font-size: 12px;
  cursor: pointer;
}
.tg-client-link-results button:hover {
  border-color: var(--tg-primary-solid);
  background: var(--tg-primary-soft);
}
</style>

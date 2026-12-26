<template>
  <aside class="tg-client-panel">
    <div class="tg-client-panel__head">
      <span>Карточка клиента</span>
      <button v-if="closable" type="button" class="tg-client-panel__close" @click="$emit('close')">✕</button>
    </div>

    <div v-if="!store.activePeerId" class="tg-client-panel__empty">
      Выберите чат, чтобы увидеть данные клиента
    </div>

    <div v-else-if="!ctx" class="tg-client-panel__empty">
      Загружаем данные клиента…
    </div>

    <template v-else>
      <!-- Вкладки как в профиле Telegram Web -->
      <div class="tg-cp-tabs">
        <button type="button" :class="{ active: panelTab === 'info' }" @click="panelTab = 'info'">Инфо</button>
        <button type="button" :class="{ active: panelTab === 'media' }" @click="openMediaTab">Медиа</button>
        <button type="button" :class="{ active: panelTab === 'notes' }" @click="openNotesTab">
          Заметки <span v-if="internalNotes.length" class="tg-cp-count">{{ internalNotes.length }}</span>
        </button>
      </div>

      <!-- Вкладка МЕДИА (Фото, Файлы, Ссылки) -->
      <div v-if="panelTab === 'media'" class="tg-client-panel__body">
        <div class="tg-cp-subtabs">
          <button type="button" :class="{ active: mediaSubTab === 'photos' }" @click="mediaSubTab = 'photos'">
            Фото ({{ sharedMedia.photos.length }})
          </button>
          <button type="button" :class="{ active: mediaSubTab === 'files' }" @click="mediaSubTab = 'files'">
            Файлы ({{ sharedMedia.files.length }})
          </button>
          <button type="button" :class="{ active: mediaSubTab === 'links' }" @click="mediaSubTab = 'links'">
            Ссылки ({{ sharedMedia.links.length }})
          </button>
        </div>

        <div v-if="mediaSubTab === 'photos'" class="tg-cp-photo-grid">
          <a
            v-for="p in sharedMedia.photos"
            :key="p.telegram_msg_id"
            :href="mediaItemUrl(p)"
            target="_blank"
            rel="noopener"
            class="tg-cp-photo-cell"
          >
            <img v-if="p.media_type === 'photo'" :src="mediaItemUrl(p)" alt="Фото" loading="lazy" />
            <span v-else class="tg-cp-video-badge">▶</span>
          </a>
          <p v-if="!sharedMedia.photos.length" class="tg-cp-empty-note">Нет фото или видео</p>
        </div>

        <div v-else-if="mediaSubTab === 'files'" class="tg-cp-list">
          <a
            v-for="f in sharedMedia.files"
            :key="f.telegram_msg_id"
            :href="mediaItemUrl(f)"
            target="_blank"
            rel="noopener"
            class="tg-cp-list-item"
          >
            <strong>📎 {{ f.media_meta?.fileName || 'Файл' }}</strong>
            <small>{{ String(f.created_at || '').slice(0, 10) }}</small>
          </a>
          <p v-if="!sharedMedia.files.length" class="tg-cp-empty-note">Нет файлов</p>
        </div>

        <div v-else class="tg-cp-list">
          <a
            v-for="(l, idx) in sharedMedia.links"
            :key="`${l.telegram_msg_id}-${idx}`"
            :href="l.url"
            target="_blank"
            rel="noopener noreferrer"
            class="tg-cp-list-item tg-cp-link-item"
          >
            <strong>{{ l.url }}</strong>
            <small>{{ String(l.created_at || '').slice(0, 10) }}</small>
          </a>
          <p v-if="!sharedMedia.links.length" class="tg-cp-empty-note">Нет ссылок</p>
        </div>
      </div>

      <!-- Вкладка ЗАМЕТКИ (видны только команде CRM, не уходят в Telegram) -->
      <div v-else-if="panelTab === 'notes'" class="tg-client-panel__body">
        <div class="tg-cp-note-hint">Внутренние заметки видны только команде CRM — клиент их не увидит.</div>
        <div class="tg-cp-note-form">
          <textarea
            v-model="newNoteBody"
            rows="2"
            placeholder="Например: попросил отложить заказ до вечера…"
            @keydown.ctrl.enter.prevent="submitNote"
          />
          <button type="button" class="tg-client-btn-primary" :disabled="!newNoteBody.trim() || savingNote" @click="submitNote">
            {{ savingNote ? 'Сохраняем…' : 'Добавить заметку' }}
          </button>
        </div>
        <div class="tg-cp-notes-list">
          <div v-for="n in internalNotes" :key="n.id" class="tg-cp-note-card">
            <div class="tg-cp-note-card__head">
              <strong>{{ n.author_name }}</strong>
              <button type="button" class="tg-cp-note-del" title="Удалить" @click="removeNote(n.id)">✕</button>
            </div>
            <p>{{ n.body }}</p>
            <small>{{ String(n.created_at || '').slice(0, 16) }}</small>
          </div>
          <p v-if="!internalNotes.length" class="tg-cp-empty-note">Заметок пока нет</p>
        </div>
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

      <div v-if="ctx.is_tg_blocked || store.activeDialog?.is_tg_blocked" class="tg-client-blocked-banner">
        Заблокирован в Telegram
        <small>Переписка недоступна, пока не разблокируете</small>
      </div>
      <div v-else-if="ctx.active_block" class="tg-client-blocked-banner">
        Клиент заблокирован в CRM
        <small v-if="ctx.active_block.reason">{{ ctx.active_block.reason }}</small>
      </div>

      <!-- Кликабельные метрики (всё раскрывается нативно прямо здесь) -->
      <div class="tg-client-stats">
        <button
          v-if="ctx.cashback"
          type="button"
          class="tg-client-stat tg-client-stat--btn"
          title="Нажмите, чтобы открыть кэшбэк и уровень клиента"
          @click="$emit('openCashback', { customerId: ctx.customer.id, username: ctx.customer.telegram_username || null })"
        >
          <span class="tg-client-stat__label">Уровень</span>
          <strong class="tg-client-stat__value tg-client-stat__value--gold">
            Уровень {{ ctx.cashback.level }} · {{ ctx.cashback.rate }}%
          </strong>
        </button>
        <button
          type="button"
          class="tg-client-stat tg-client-stat--btn"
          title="Нажмите, чтобы раскрыть историю заказов"
          @click="historyExpanded = !historyExpanded"
        >
          <span class="tg-client-stat__label">Всего покупок</span>
          <strong class="tg-client-stat__value">{{ formatMoney(ctx.customer.total_spent_byn) }} BYN</strong>
        </button>
        <button
          v-if="ctx.cashback"
          type="button"
          class="tg-client-stat tg-client-stat--btn"
          title="Нажмите, чтобы начислить или списать кэшбэк"
          @click="$emit('openCashback', { customerId: ctx.customer.id, username: ctx.customer.telegram_username || null })"
        >
          <span class="tg-client-stat__label">Кэшбэк</span>
          <strong class="tg-client-stat__value tg-client-stat__value--green">
            {{ formatMoney(ctx.cashback.balance_byn) }} BYN
            <small v-if="ctx.cashback.frozen">(заморожен)</small>
          </strong>
        </button>
        <button
          type="button"
          class="tg-client-stat tg-client-stat--btn"
          title="Нажмите, чтобы раскрыть заказы"
          @click="historyExpanded = !historyExpanded"
        >
          <span class="tg-client-stat__label">Заказы</span>
          <strong class="tg-client-stat__value">{{ ctx.customer.orders_count }}</strong>
        </button>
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
              {{ ord.delivery_type === 'delivery' ? 'Яндекс Доставка' : 'Самовывоз' }}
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
                :disabled="orderBusyId === ord.id"
                :title="ord.delivery_type === 'delivery' ? 'Отправить сводку заказа в чат' : 'Отправить штрих-код получения в чат'"
                @click="sendOrderBarcodeToChat(ord.id)"
              >
                {{ ord.delivery_type === 'delivery' ? 'Чек' : 'Штрихкод' }}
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

      <!-- Кэшбэк: начислить / списать прямо в карточке -->
      <div v-if="ctx.cashback" class="tg-client-section">
        <div class="tg-client-section__head">
          <div class="tg-client-section__title">Кэшбэк</div>
          <button type="button" class="tg-client-add-tag-btn" @click="cashbackFormOpen = !cashbackFormOpen">
            {{ cashbackFormOpen ? '✕' : '± Изменить' }}
          </button>
        </div>
        <div v-if="cashbackFormOpen" class="tg-cp-cb-form">
          <input v-model="cashbackAmount" type="number" step="0.1" placeholder="Сумма BYN (напр. 5 или -2)" />
          <input v-model="cashbackNote" type="text" placeholder="Комментарий (опц.)" />
          <button type="button" class="tg-client-btn-primary" :disabled="cashbackBusy || !Number(cashbackAmount)" @click="submitCashbackAdjust">
            {{ cashbackBusy ? 'Сохраняем…' : 'Применить' }}
          </button>
          <small v-if="cashbackFeedback" class="tg-cp-cb-msg">{{ cashbackFeedback }}</small>
        </div>
      </div>

      <!-- История заказов (раскрываемые карточки) -->
      <div v-if="ctx.recent_orders?.length" class="tg-client-section">
        <div class="tg-client-section__head">
          <div class="tg-client-section__title">История заказов ({{ ctx.recent_orders.length }})</div>
          <button type="button" class="tg-client-add-tag-btn" @click="historyExpanded = !historyExpanded">
            {{ historyExpanded ? 'Свернуть' : 'Показать' }}
          </button>
        </div>
        <div v-if="historyExpanded" class="tg-client-orders">
          <div
            v-for="ord in ctx.recent_orders"
            :key="ord.id"
            class="tg-client-order tg-client-order--clickable"
            @click="expandedOrderId = expandedOrderId === ord.id ? null : ord.id"
          >
            <div class="tg-client-order__top">
              <strong>#{{ ord.order_number }}</strong>
              <span class="tg-client-order__badge">{{ statusLabel(ord.status) }}</span>
              <b>{{ formatMoney(ord.final_amount) }} BYN</b>
            </div>
            <div v-if="expandedOrderId === ord.id" class="tg-client-order__expand">
              <div class="tg-client-order__meta">
                {{ ord.delivery_type === 'delivery' ? 'Яндекс Доставка' : 'Самовывоз' }} ·
                {{ String(ord.created_at || '').slice(0, 10) }}
              </div>
              <button type="button" class="tg-client-order__btn tg-client-order__btn--primary" @click.stop="openOrder(ord.id)">
                Перейти к заказу →
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- История рефералов -->
      <div v-if="ctx.referrals?.length || ctx.invite_ban" class="tg-client-section">
        <div class="tg-client-section__head">
          <div class="tg-client-section__title">Рефералы ({{ ctx.referrals_count || 0 }})</div>
          <button type="button" class="tg-client-add-tag-btn" @click="referralsExpanded = !referralsExpanded">
            {{ referralsExpanded ? 'Скрыть' : 'Список' }}
          </button>
        </div>
        <div v-if="ctx.invite_ban" class="tg-cp-note-hint">
          Приглашения в CRM запрещены<span v-if="ctx.invite_ban.reason">: {{ ctx.invite_ban.reason }}</span>
        </div>
        <div v-if="referralsExpanded && ctx.referrals?.length" class="tg-cp-list">
          <div v-for="refUser in ctx.referrals" :key="refUser.id" class="tg-cp-list-item">
            <strong>
              {{ [refUser.first_name, refUser.last_name].filter(Boolean).join(' ') || (refUser.telegram_username ? `@${refUser.telegram_username}` : 'Клиент') }}
            </strong>
            <small>
              <span v-if="refUser.telegram_username">@{{ refUser.telegram_username }} · </span>
              Заказов: {{ refUser.orders_count }} · {{ String(refUser.created_at || '').slice(0, 10) }}
            </small>
          </div>
        </div>
      </div>

      <!-- Действия с профилем (все модалки открываются нативно внутри чата) -->
      <div class="tg-client-links">
        <button
          type="button"
          class="tg-client-link"
          @click="$emit('createOrder', { username: ctx.customer.telegram_username || ctx.peer?.username || null })"
        >
          <span class="tg-client-link__left">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
            Создать заказ
          </span>
          <span class="tg-client-link__chev">›</span>
        </button>
        <button
          type="button"
          class="tg-client-link"
          @click="$emit('openCashback', { customerId: ctx.customer.id, username: ctx.customer.telegram_username || null })"
        >
          <span class="tg-client-link__left">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v10M9 10h6M9 14h6" /></svg>
            Начислить / изменить кэшбэк
          </span>
          <span class="tg-client-link__chev">›</span>
        </button>
        <button type="button" class="tg-client-link" @click="$emit('openProfile', ctx.customer.id)">
          <span class="tg-client-link__left">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
            Профиль и настройки клиента
          </span>
          <span class="tg-client-link__chev">›</span>
        </button>
        <button
          v-if="ctx.recent_orders?.length"
          type="button"
          class="tg-client-link"
          @click="historyExpanded = !historyExpanded"
        >
          <span class="tg-client-link__left">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" /><line x1="3" y1="6" x2="21" y2="6" /><path d="M16 10a4 4 0 0 1-8 0" /></svg>
            {{ historyExpanded ? 'Свернуть историю заказов' : 'История заказов клиента' }}
          </span>
          <span class="tg-client-link__chev">›</span>
        </button>
        <button type="button" class="tg-client-link" :disabled="inviteBanBusy" @click="toggleInviteBan">
          <span class="tg-client-link__left">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><line x1="18" y1="8" x2="23" y2="13" /><line x1="23" y1="8" x2="18" y2="13" /></svg>
            {{ ctx.invite_ban ? 'Разрешить приглашать в CRM' : 'Запретить приглашать в CRM' }}
          </span>
          <span class="tg-client-link__chev">›</span>
        </button>
        <button
          v-if="ctx.is_tg_blocked || store.activeDialog?.is_tg_blocked"
          type="button"
          class="tg-client-link tg-client-link--success"
          @click="toggleTgBlock(false)"
        >
          <span class="tg-client-link__left">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
            Разблокировать в Telegram
          </span>
          <span class="tg-client-link__chev">›</span>
        </button>
        <button
          v-else
          type="button"
          class="tg-client-link tg-client-link--danger"
          @click="toggleTgBlock(true)"
        >
          <span class="tg-client-link__left">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><line x1="4.93" y1="4.93" x2="19.07" y2="19.07" /></svg>
            Заблокировать в Telegram (+ CRM)
          </span>
          <span class="tg-client-link__chev">›</span>
        </button>
        <button
          type="button"
          class="tg-client-link"
          :class="ctx.active_block ? 'tg-client-link--success' : 'tg-client-link--danger'"
          :disabled="crmBlockBusy"
          @click="toggleNativeCrmBlock"
        >
          <span class="tg-client-link__left">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
            {{ ctx.active_block ? 'Разблокировать в CRM' : 'Заблокировать только в CRM' }}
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

      <button
        type="button"
        class="tg-client-link"
        style="margin-top: 8px"
        @click="$emit('createOrder', { username: ctx.peer?.username || null })"
      >
        <span class="tg-client-link__left">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
          Создать заказ
        </span>
        <span class="tg-client-link__chev">›</span>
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
    </template>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useMessengerStore } from '@/stores/messenger';
import { useCrmStore } from '@/stores/crm';
import { useAdminStore } from '@/stores/admin';
import { useOrdersChatsWorkspaceStore } from '@/stores/ordersChatsWorkspace';

defineProps<{ closable?: boolean }>();
defineEmits<{
  close: [];
  openProfile: [customerId: string];
  createOrder: [payload: { username: string | null }];
  openCashback: [payload: { customerId: string; username: string | null }];
}>();

const store = useMessengerStore();
const crmStore = useCrmStore();
const adminStore = useAdminStore();
const workspaceStore = useOrdersChatsWorkspaceStore();
const router = useRouter();

const ctx = computed(() => store.activeCustomerContext);
const avatarBroken = ref(false);
const avatarSrc = computed(() => {
  if (!store.activeAccountId || !store.activePeerId) return '';
  return `/api/admin/crm/messenger/avatar/${encodeURIComponent(store.activeAccountId)}/${encodeURIComponent(store.activePeerId)}?token=${encodeURIComponent(adminStore.token || '')}`;
});
let mediaFetchSeq = 0;
let notesFetchSeq = 0;

watch(() => `${store.activeAccountId}:${store.activePeerId}`, () => {
  mediaFetchSeq += 1;
  notesFetchSeq += 1;
  avatarBroken.value = false;
  sharedMedia.value = { photos: [], files: [], links: [] };
  internalNotes.value = [];
  historyExpanded.value = false;
  expandedOrderId.value = null;
  referralsExpanded.value = false;
  cashbackFormOpen.value = false;
  cashbackFeedback.value = '';
  if (store.activeAccountId && store.activePeerId) {
    void fetchNotes();
    if (panelTab.value === 'media') {
      void openMediaTab();
    }
  }
});

function mediaItemUrl(item: { account_id: string; peer_id: string; telegram_msg_id: number }) {
  return `/api/admin/crm/messenger/media/${encodeURIComponent(item.account_id)}/${encodeURIComponent(item.peer_id)}/${item.telegram_msg_id}?token=${encodeURIComponent(adminStore.token || '')}`;
}

async function openMediaTab() {
  panelTab.value = 'media';
  const accountId = store.activeAccountId;
  const peerId = store.activePeerId;
  if (!accountId || !peerId) return;
  const targetKey = `${accountId}:${peerId}`;
  const seq = ++mediaFetchSeq;
  try {
    const data = await store.apiFetch<{ ok: boolean; photos: any[]; files: any[]; links: any[] }>(
      `/shared-media/${encodeURIComponent(accountId)}/${encodeURIComponent(peerId)}`,
    );
    if (seq !== mediaFetchSeq || `${store.activeAccountId}:${store.activePeerId}` !== targetKey) return;
    sharedMedia.value = {
      photos: data.photos || [],
      files: data.files || [],
      links: data.links || [],
    };
  } catch { /* ignore */ }
}

async function fetchNotes() {
  const accountId = store.activeAccountId;
  const peerId = store.activePeerId;
  if (!accountId || !peerId) return;
  const targetKey = `${accountId}:${peerId}`;
  const seq = ++notesFetchSeq;
  try {
    const data = await store.apiFetch<{ ok: boolean; notes: any[] }>(
      `/notes/${encodeURIComponent(accountId)}/${encodeURIComponent(peerId)}`,
    );
    if (seq !== notesFetchSeq || `${store.activeAccountId}:${store.activePeerId}` !== targetKey) return;
    internalNotes.value = data.notes || [];
  } catch { /* ignore */ }
}

function openNotesTab() {
  panelTab.value = 'notes';
  void fetchNotes();
}

async function submitNote() {
  if (!newNoteBody.value.trim() || !store.activeAccountId || !store.activePeerId) return;
  savingNote.value = true;
  try {
    const data = await store.apiFetch<{ ok: boolean; note?: any }>(
      `/notes/${encodeURIComponent(store.activeAccountId)}/${encodeURIComponent(store.activePeerId)}`,
      { method: 'POST', body: JSON.stringify({ body: newNoteBody.value.trim() }) },
    );
    if (data.note) internalNotes.value.unshift(data.note);
    newNoteBody.value = '';
  } finally {
    savingNote.value = false;
  }
}

async function removeNote(id: string) {
  await store.apiFetch(`/notes/${encodeURIComponent(id)}`, { method: 'DELETE' });
  internalNotes.value = internalNotes.value.filter((n) => n.id !== id);
}

async function sendOrderBarcodeToChat(orderId: string) {
  orderBusyId.value = orderId;
  try {
    await store.sendOrderBarcode(orderId);
  } finally {
    orderBusyId.value = null;
  }
}

function crmAuthHeaders() {
  const token = adminStore.token || (typeof localStorage !== 'undefined' ? localStorage.getItem('admin_token') : '') || '';
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function submitCashbackAdjust() {
  const customerId = ctx.value?.customer?.id;
  const amount = Number(cashbackAmount.value);
  if (!customerId || !Number.isFinite(amount) || amount === 0) return;
  cashbackBusy.value = true;
  cashbackFeedback.value = '';
  try {
    const resp = await fetch(`/api/admin/crm/customers/${encodeURIComponent(customerId)}/cashback/adjust`, {
      method: 'POST',
      headers: crmAuthHeaders(),
      body: JSON.stringify({ amount_byn: amount, note: cashbackNote.value.trim() || 'Из чата Telegram CRM' }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      cashbackFeedback.value = data?.message || 'Ошибка начисления';
      return;
    }
    cashbackAmount.value = '';
    cashbackNote.value = '';
    cashbackFeedback.value = 'Кэшбэк обновлён';
    if (store.activeAccountId && store.activePeerId) {
      await store.fetchCustomerContext(store.activeAccountId, store.activePeerId);
    }
  } finally {
    cashbackBusy.value = false;
  }
}

async function toggleInviteBan() {
  const customerId = ctx.value?.customer?.id;
  if (!customerId) return;
  inviteBanBusy.value = true;
  try {
    const existingBan = ctx.value?.invite_ban;
    if (existingBan?.id) {
      if (!window.confirm('Снять запрет на приглашения в CRM?')) return;
      await fetch(`/api/admin/crm/invite-bans/${encodeURIComponent(existingBan.id)}`, {
        method: 'DELETE',
        headers: crmAuthHeaders(),
      });
    } else {
      const reason = window.prompt('Причина запрета приглашений (опционально):', '') ?? null;
      if (reason === null) return;
      await fetch('/api/admin/crm/invite-bans', {
        method: 'POST',
        headers: crmAuthHeaders(),
        body: JSON.stringify({ customer_id: customerId, reason: reason.trim() }),
      });
    }
    if (store.activeAccountId && store.activePeerId) {
      await store.fetchCustomerContext(store.activeAccountId, store.activePeerId);
    }
  } finally {
    inviteBanBusy.value = false;
  }
}

async function toggleTgBlock(block: boolean) {
  if (!store.activePeerId) return;
  const msg = block
    ? 'Заблокировать этого человека в Telegram и навсегда в CRM?'
    : 'Разблокировать этого человека в Telegram?';
  if (!window.confirm(msg)) return;
  if (block) await store.blockPeer(store.activePeerId);
  else await store.unblockPeer(store.activePeerId);
}

async function toggleNativeCrmBlock() {
  const customerId = ctx.value?.customer?.id;
  if (!customerId) return;
  crmBlockBusy.value = true;
  try {
    const existing = ctx.value?.active_block;
    if (existing?.id) {
      if (!window.confirm('Снять блокировку клиента в CRM?')) return;
      await store.apiFetch(`/crm-block/${encodeURIComponent(existing.id)}`, { method: 'DELETE' });
    } else {
      const reason = window.prompt('Причина блокировки в CRM (навсегда):', 'Заблокирован из чата') ?? null;
      if (reason === null) return;
      await store.apiFetch('/crm-block', {
        method: 'POST',
        body: JSON.stringify({ customer_id: customerId, reason }),
      });
    }
    if (store.activeAccountId && store.activePeerId) {
      await store.fetchCustomerContext(store.activeAccountId, store.activePeerId);
    }
  } finally {
    crmBlockBusy.value = false;
  }
}
const orderBusyId = ref<string | null>(null);
const panelTab = ref<'info' | 'media' | 'notes'>('info');
const mediaSubTab = ref<'photos' | 'files' | 'links'>('photos');
const sharedMedia = ref<{ photos: any[]; files: any[]; links: any[] }>({ photos: [], files: [], links: [] });
const internalNotes = ref<Array<{ id: string; author_name: string; body: string; created_at: string }>>([]);
const newNoteBody = ref('');
const savingNote = ref(false);
const historyExpanded = ref(false);
const expandedOrderId = ref<string | null>(null);
const referralsExpanded = ref(false);
const cashbackFormOpen = ref(false);
const cashbackAmount = ref('');
const cashbackNote = ref('');
const cashbackBusy = ref(false);
const cashbackFeedback = ref('');
const inviteBanBusy = ref(false);
const crmBlockBusy = ref(false);
const creatingCustomer = ref(false);
const copiedUsername = ref(false);
const creatingTag = ref(false);
const newTagName = ref('');
const newTagColor = ref('#185dff');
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
  if (workspaceStore.isWorkspaceMounted) {
    workspaceStore.collapseToOrders({ suppressHover: true });
  }
  void router.push(`/admin/crm/orders/${orderId}`);
}

function openOrdersList() {
  store.closeDrawer();
  if (workspaceStore.isWorkspaceMounted) {
    workspaceStore.collapseToOrders({ suppressHover: true });
    return;
  }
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
  border-radius: 19px;
  border: 1px solid var(--tg-border);
  box-shadow: var(--tg-card-shadow);
  background: var(--tg-surface);
  overflow: hidden;
}
.tg-cp-cb-form {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tg-cp-cb-form input {
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface-elevated);
  color: var(--tg-ink);
  font-size: 12.5px;
  outline: none;
}
.tg-cp-cb-form input:focus {
  border-color: var(--tg-accent);
  background: var(--tg-surface);
}
.tg-cp-cb-msg {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--tg-success);
}
.tg-client-order--clickable {
  cursor: pointer;
}
.tg-client-order__expand {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
  padding-top: 6px;
  border-top: 1px solid var(--tg-border);
}
.tg-cp-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 3px;
  margin: 10px 14px 4px;
  padding: 3px;
  border-radius: 12px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
  flex-shrink: 0;
}
.tg-cp-tabs button {
  position: relative;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--tg-ink-secondary);
  font-size: 12.5px;
  font-weight: 600;
  padding: 7px 6px;
  cursor: pointer;
  transition: background-color 130ms ease, color 130ms ease, box-shadow 130ms ease;
}
.tg-cp-tabs button:hover {
  color: var(--tg-ink);
}
.tg-cp-tabs button.active {
  background: var(--tg-surface);
  color: var(--tg-ink);
  font-weight: 700;
  box-shadow: 0 2px 8px rgba(8, 27, 75, 0.08);
}
.tg-cp-count {
  display: inline-grid;
  place-items: center;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--tg-accent-soft);
  color: var(--tg-accent);
  font-size: 10px;
  font-weight: 700;
  margin-left: 3px;
}
.tg-cp-subtabs {
  display: flex;
  gap: 4px;
  padding: 3px;
  border-radius: 10px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
}
.tg-cp-subtabs button {
  flex: 1;
  border: 0;
  border-radius: 7px;
  padding: 5px 6px;
  background: transparent;
  color: var(--tg-ink-secondary);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.tg-cp-subtabs button.active {
  background: var(--tg-surface);
  color: var(--tg-accent);
  font-weight: 700;
  box-shadow: 0 1px 4px rgba(8, 27, 75, 0.08);
}
.tg-cp-photo-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 5px;
}
.tg-cp-photo-cell {
  aspect-ratio: 1;
  border-radius: 10px;
  overflow: hidden;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
  display: grid;
  place-items: center;
  text-decoration: none;
  color: var(--tg-ink);
  transition: transform 140ms ease, box-shadow 140ms ease;
}
.tg-cp-photo-cell:hover {
  transform: scale(1.02);
  box-shadow: 0 4px 12px rgba(8, 27, 75, 0.14);
}
.tg-cp-photo-cell img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.tg-cp-video-badge {
  font-size: 18px;
}
.tg-cp-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tg-cp-list-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 9px 11px;
  border-radius: 11px;
  background: var(--tg-surface-elevated);
  border: 1px solid var(--tg-border);
  text-decoration: none;
  color: var(--tg-ink);
  font-size: 12px;
}
.tg-cp-list-item strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-cp-list-item small {
  color: var(--tg-ink-muted);
  font-size: 11px;
}
.tg-cp-link-item strong {
  color: var(--tg-accent);
}
.tg-cp-empty-note {
  grid-column: 1 / -1;
  text-align: center;
  font-size: 12.5px;
  color: var(--tg-ink-muted);
  padding: 16px 0;
  margin: 0;
}
.tg-cp-note-hint {
  font-size: 11.5px;
  font-weight: 500;
  color: #b45309;
  padding: 8px 10px;
  border-radius: 10px;
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.26);
}
:global(.tg-crm[data-theme="dark"]) .tg-cp-note-hint {
  color: #fbbf24;
}
.tg-cp-note-form {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.tg-cp-note-form textarea {
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface-elevated);
  color: var(--tg-ink);
  font-size: 12.5px;
  resize: vertical;
  outline: none;
}
.tg-cp-note-form textarea:focus {
  border-color: var(--tg-accent);
  background: var(--tg-surface);
}
.tg-cp-notes-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.tg-cp-note-card {
  padding: 9px 11px;
  border-radius: 11px;
  background: rgba(245, 158, 11, 0.09);
  border: 1px solid rgba(245, 158, 11, 0.22);
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 12.5px;
}
.tg-cp-note-card__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11.5px;
}
.tg-cp-note-card p {
  margin: 0;
  white-space: pre-wrap;
  line-height: 1.4;
}
.tg-cp-note-card small {
  font-size: 10.5px;
  color: var(--tg-ink-muted);
}
.tg-cp-note-del {
  border: 0;
  background: transparent;
  color: var(--tg-ink-muted);
  cursor: pointer;
  font-size: 11px;
}
.tg-client-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 60px;
  padding: 0 16px;
  border-bottom: 1px solid var(--tg-border);
  font-size: 15px;
  font-weight: 750;
  letter-spacing: -0.015em;
  color: var(--tg-ink);
  flex-shrink: 0;
}
.tg-client-panel__close {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-btn-gray-bg);
  color: var(--tg-btn-gray-ink);
  cursor: pointer;
  font-size: 14px;
  display: grid;
  place-items: center;
  transition: border-color 130ms ease, color 130ms ease;
}
.tg-client-panel__close:hover {
  border-color: var(--tg-accent);
  color: var(--tg-accent);
}
.tg-client-panel__empty {
  margin: 16px;
  padding: 28px 16px;
  border-radius: 14px;
  border: 1px dashed var(--tg-border-strong);
  background: var(--tg-surface-elevated);
  text-align: center;
  font-size: 13px;
  color: var(--tg-ink-muted);
}
.tg-client-panel__body {
  flex: 1;
  overflow-y: auto;
  padding: 14px 16px 16px;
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
  width: 50px;
  height: 50px;
  border-radius: 50%;
  background: var(--tg-accent-gradient);
  color: #fff;
  font-size: 18px;
  font-weight: 700;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  box-shadow: 0 6px 14px rgba(24, 93, 255, 0.18);
}
.tg-client-hero__info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.tg-client-hero__info strong {
  font-size: 15px;
  font-weight: 750;
  letter-spacing: -0.01em;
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
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.tg-client-username:hover {
  text-decoration: underline;
}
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
  background: rgba(225, 29, 72, 0.1);
  border: 1px solid rgba(225, 29, 72, 0.22);
  color: var(--tg-danger-solid);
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
  padding: 11px 12px;
  border-radius: 13px;
  background: var(--tg-surface-elevated);
  border: 1px solid var(--tg-border);
  display: flex;
  flex-direction: column;
  gap: 4px;
  text-align: left;
  transition: border-color 140ms ease, background-color 140ms ease;
}
.tg-client-stat--btn {
  cursor: pointer;
}
.tg-client-stat--btn:hover {
  border-color: var(--tg-accent);
  background: var(--tg-surface-hover);
}
.tg-client-stat__label {
  font-size: 12px;
  font-weight: 500;
  color: var(--tg-ink-muted);
}
.tg-client-stat__value {
  font-size: 14.5px;
  font-weight: 750;
  color: var(--tg-ink);
  font-variant-numeric: tabular-nums;
}
.tg-client-stat__value--gold {
  color: #d97706;
}
.tg-client-stat__value--green {
  color: #059669;
}
:global(.tg-crm[data-theme="dark"]) .tg-client-stat__value--gold {
  color: #fbbf24;
}
:global(.tg-crm[data-theme="dark"]) .tg-client-stat__value--green {
  color: #34d399;
}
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
  font-size: 11.5px;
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
  padding: 6px 9px;
  border-radius: 9px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface-elevated);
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
  border-radius: 8px;
  padding: 6px 10px;
  background: var(--tg-accent-gradient);
  color: #fff;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}
.tg-client-section__title {
  font-size: 10.5px;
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
  font-weight: 650;
  cursor: pointer;
}
.tg-client-orders {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tg-client-order {
  padding: 11px 12px;
  border-radius: 13px;
  background: var(--tg-surface-elevated);
  border: 1px solid var(--tg-border);
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: border-color 140ms ease, transform 140ms ease;
}
.tg-client-order--clickable:hover {
  border-color: var(--tg-accent);
  transform: translateY(-1px);
}
.tg-client-order__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 12.5px;
}
.tg-client-order__badge {
  font-size: 10.5px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--tg-primary-soft);
  color: var(--tg-primary-solid);
}
.tg-client-order__meta {
  font-size: 11.5px;
  color: var(--tg-ink-secondary);
}
.tg-client-order__actions {
  display: flex;
  gap: 6px;
}
.tg-client-order__btn {
  flex: 1;
  padding: 6px 10px;
  border-radius: 9px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-btn-gray-bg);
  color: var(--tg-btn-gray-ink);
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 120ms ease, color 120ms ease;
}
.tg-client-order__btn:hover {
  border-color: var(--tg-accent);
  color: var(--tg-accent);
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
  background: var(--tg-accent-gradient);
  color: #fff;
}
.tg-client-order__btn--primary:hover {
  color: #fff;
  filter: brightness(1.05);
}
.tg-client-order__btn--success {
  border: 0;
  background: var(--tg-success);
  color: #fff;
}
.tg-client-order__btn--success:hover {
  color: #fff;
  filter: brightness(1.05);
}
.tg-client-links {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid var(--tg-border);
}
.tg-client-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 11px;
  border-radius: 11px;
  border: 0;
  background: transparent;
  color: var(--tg-ink);
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 120ms ease;
}
.tg-client-link:hover {
  background: var(--tg-surface-hover);
}
.tg-client-link--danger {
  color: var(--tg-danger-solid);
}
.tg-client-link--success {
  color: var(--tg-success);
}
.tg-client-unmatched {
  margin: 0;
  font-size: 12.5px;
  color: var(--tg-ink-secondary);
  line-height: 1.5;
}
.tg-client-btn-primary {
  width: 100%;
  padding: 10px 14px;
  border-radius: 11px;
  border: 0;
  background: var(--tg-accent-gradient);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: var(--tg-accent-glow);
  transition: transform 120ms ease, filter 120ms ease;
}
.tg-client-btn-primary:hover {
  filter: brightness(1.05);
  transform: translateY(-1px);
}
.tg-client-btn-primary:active {
  transform: translateY(0);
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
  background: var(--tg-surface-elevated);
  color: var(--tg-ink);
  font-size: 12.5px;
  outline: none;
}
.tg-client-link-search input:focus {
  border-color: var(--tg-accent);
  background: var(--tg-surface);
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
  border-radius: 9px;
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

@media (max-width: 768px) {
  .tg-client-panel {
    border-radius: 0;
    border: 0;
    box-shadow: none;
  }
}
</style>

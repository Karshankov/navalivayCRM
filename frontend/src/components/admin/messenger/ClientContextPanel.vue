<template>
  <aside class="tg-client-panel" @click="moreMenuOpen = false">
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
        <button type="button" :class="{ active: panelTab === 'info' }" @click="openInfoTab">Инфо</button>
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

      <!-- Подэкраны из меню «⋯» (Теги чата / История заказов / Рефералы / Ограничения) -->
      <div v-else-if="infoSubView" class="tg-client-panel__body">
        <div class="tg-cp-subview-head">
          <button
            type="button"
            class="tg-cp-back-btn"
            data-test="cp-subview-back"
            @click="infoSubView = null"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
            Назад
          </button>
          <strong class="tg-cp-subview-title">{{ subViewTitle }}</strong>
        </div>

        <!-- Подэкран: Теги чата -->
        <div v-if="infoSubView === 'tags'" class="tg-client-section" data-test="cp-subview-tags">
          <div class="tg-client-section__head">
            <div class="tg-client-section__title">Доступные теги</div>
            <button type="button" class="tg-client-add-tag-btn" @click="creatingTag = !creatingTag">
              {{ creatingTag ? '✕' : '+ Новый тег' }}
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
            <p v-if="!store.tags.length && !creatingTag" class="tg-cp-empty-note">Тегов пока нет — создайте первый</p>
          </div>
        </div>

        <!-- Подэкран: История заказов -->
        <div v-else-if="infoSubView === 'history'" class="tg-client-section" data-test="cp-subview-history">
          <div v-if="ctx.recent_orders?.length" class="tg-client-orders">
            <div
              v-for="ord in ctx.recent_orders"
              :key="ord.id"
              class="tg-client-order tg-client-order--clickable"
              @click="expandedOrderId = expandedOrderId === ord.id ? null : ord.id"
            >
              <div class="tg-client-order__top">
                <strong>#{{ ord.order_number }}</strong>
                <span class="tg-client-order__badge" :data-status="ord.status">{{ statusLabel(ord.status) }}</span>
                <b>{{ formatMoney(ord.final_amount) }} BYN</b>
              </div>
              <div class="tg-client-order__meta">
                {{ ord.delivery_type === 'delivery' ? 'Яндекс Доставка' : 'Самовывоз' }} ·
                {{ formatShortDate(ord.created_at) }}
              </div>
              <div v-if="expandedOrderId === ord.id" class="tg-client-order__expand">
                <button type="button" class="tg-client-order__btn tg-client-order__btn--primary" @click.stop="openOrder(ord.id)">
                  Перейти к заказу →
                </button>
              </div>
            </div>
          </div>
          <p v-else class="tg-cp-empty-note">Завершённых заказов пока нет</p>
        </div>

        <!-- Подэкран: Рефералы -->
        <div v-else-if="infoSubView === 'referrals'" class="tg-client-section" data-test="cp-subview-referrals">
          <div v-if="ctx.invite_ban" class="tg-cp-note-hint">
            Приглашения в CRM запрещены<span v-if="ctx.invite_ban.reason">: {{ ctx.invite_ban.reason }}</span>
          </div>
          <div v-if="ctx.referrals?.length" class="tg-cp-list">
            <div v-for="refUser in ctx.referrals" :key="refUser.id" class="tg-cp-list-item">
              <strong>
                {{ [refUser.first_name, refUser.last_name].filter(Boolean).join(' ') || (refUser.telegram_username ? `@${refUser.telegram_username}` : 'Клиент') }}
              </strong>
              <small>
                <span v-if="refUser.telegram_username">@{{ refUser.telegram_username }} · </span>
                Заказов: {{ refUser.orders_count }} · {{ formatShortDate(refUser.created_at) }}
              </small>
            </div>
          </div>
          <p v-else class="tg-cp-empty-note">Приглашённых клиентов пока нет</p>
        </div>

        <!-- Подэкран: Ограничения и блокировка -->
        <div v-else-if="infoSubView === 'restrictions' && ctx.matched && ctx.customer" class="tg-client-section" data-test="cp-subview-restrictions">
          <div v-if="ctx.is_tg_blocked || store.activeDialog?.is_tg_blocked" class="tg-client-blocked-banner">
            Заблокирован в Telegram
            <small>Переписка недоступна, пока не разблокируете</small>
          </div>
          <div v-if="ctx.active_block" class="tg-client-blocked-banner">
            Клиент заблокирован в CRM
            <small v-if="ctx.active_block.reason">{{ ctx.active_block.reason }}</small>
          </div>
          <div v-if="ctx.invite_ban" class="tg-cp-note-hint">
            Приглашения в CRM запрещены<span v-if="ctx.invite_ban.reason">: {{ ctx.invite_ban.reason }}</span>
          </div>

          <div class="tg-client-links tg-client-links--standalone">
            <button type="button" class="tg-client-link" :disabled="inviteBanBusy" @click="toggleInviteBan">
              <span class="tg-client-link__left">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><line x1="18" y1="8" x2="23" y2="13" /><line x1="23" y1="8" x2="18" y2="13" /></svg>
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
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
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
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><line x1="4.93" y1="4.93" x2="19.07" y2="19.07" /></svg>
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
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
                {{ ctx.active_block ? 'Разблокировать в CRM' : 'Заблокировать только в CRM' }}
              </span>
              <span class="tg-client-link__chev">›</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Клиент найден в CRM: спокойная чистая карточка -->
      <div v-else-if="ctx.matched && ctx.customer" class="tg-client-panel__body">
        <!-- Единая карточка профиля клиента (клик по аватарке или имени открывает профиль клиента с баном/настройками) -->
        <div class="tg-client-profile-card">
          <div class="tg-client-hero">
            <button
              type="button"
              class="tg-client-avatar tg-client-avatar--btn"
              data-test="cp-avatar-profile-btn"
              title="Открыть профиль клиента (блокировки, настройки, кэшбэк)"
              @click="emitOpenFullProfile"
            >
              <img
                v-if="avatarSrc && !avatarBroken"
                :src="avatarSrc"
                :alt="fullName"
                class="tg-client-avatar__img"
                @error="avatarBroken = true"
              />
              <span v-else>{{ initials(ctx.customer.first_name || ctx.customer.telegram_username || '?') }}</span>
            </button>
            <div class="tg-client-hero__info">
              <button
                type="button"
                class="tg-client-name-btn"
                data-test="cp-name-profile-btn"
                title="Открыть профиль клиента (блокировки, настройки, кэшбэк)"
                @click="emitOpenFullProfile"
              >
                <strong>{{ fullName }}</strong>
              </button>
              <button
                v-if="ctx.customer.telegram_username"
                type="button"
                class="tg-client-copy-btn"
                title="Нажмите, чтобы скопировать @username"
                @click.stop="copyText(`@${ctx.customer.telegram_username}`, 'username')"
              >
                @{{ ctx.customer.telegram_username }}
                <small v-if="copiedField === 'username'" class="tg-client-copied">✓</small>
              </button>
              <button
                v-if="ctx.customer.phone"
                type="button"
                class="tg-client-copy-btn tg-client-copy-btn--phone"
                title="Нажмите, чтобы скопировать номер телефона"
                @click.stop="copyText(ctx.customer.phone, 'phone')"
              >
                {{ ctx.customer.phone }}
                <small v-if="copiedField === 'phone'" class="tg-client-copied">✓</small>
              </button>
              <span v-if="ctx.customer.client_number" class="tg-client-num">Клиент №{{ ctx.customer.client_number }}</span>
            </div>

            <!-- Кнопка «⋯» напротив аватарки (теги, история заказов, заметки, рефералы, ограничения) -->
            <div class="tg-cp-more-wrap" @click.stop>
              <button
                type="button"
                class="tg-cp-more-btn"
                :class="{ active: moreMenuOpen }"
                data-test="cp-more-btn"
                title="Теги, история заказов, заметки и ограничения"
                aria-label="Дополнительные разделы клиента"
                @click="moreMenuOpen = !moreMenuOpen"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="12" cy="5" r="2" />
                  <circle cx="12" cy="12" r="2" />
                  <circle cx="12" cy="19" r="2" />
                </svg>
                <i v-if="hasActiveRestrictions" class="tg-cp-more-dot" aria-hidden="true" />
              </button>

              <div v-if="moreMenuOpen" class="tg-cp-more-menu" data-test="cp-more-menu">
                <button
                  type="button"
                  class="tg-cp-more-item"
                  data-test="cp-more-tags"
                  @click="openSubView('tags')"
                >
                  <span class="tg-cp-more-item__left">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" /><line x1="7" y1="7" x2="7.01" y2="7" /></svg>
                    Теги чата
                  </span>
                  <span v-if="ctx.tags?.length" class="tg-cp-more-badge">{{ ctx.tags.length }}</span>
                </button>

                <button
                  type="button"
                  class="tg-cp-more-item"
                  data-test="cp-more-history"
                  @click="openSubView('history')"
                >
                  <span class="tg-cp-more-item__left">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15 14" /></svg>
                    История заказов
                  </span>
                  <span v-if="ctx.recent_orders?.length" class="tg-cp-more-badge">{{ ctx.recent_orders.length }}</span>
                </button>

                <button
                  type="button"
                  class="tg-cp-more-item"
                  data-test="cp-more-notes"
                  @click="openNotesTab"
                >
                  <span class="tg-cp-more-item__left">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="8" y1="13" x2="16" y2="13" /><line x1="8" y1="17" x2="13" y2="17" /></svg>
                    Заметки
                  </span>
                  <span v-if="internalNotes.length" class="tg-cp-more-badge">{{ internalNotes.length }}</span>
                </button>

                <button
                  v-if="ctx.referrals?.length || ctx.invite_ban"
                  type="button"
                  class="tg-cp-more-item"
                  data-test="cp-more-referrals"
                  @click="openSubView('referrals')"
                >
                  <span class="tg-cp-more-item__left">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
                    Рефералы
                  </span>
                  <span v-if="ctx.referrals_count" class="tg-cp-more-badge">{{ ctx.referrals_count }}</span>
                </button>

                <div class="tg-cp-more-sep" />

                <button
                  type="button"
                  class="tg-cp-more-item"
                  :class="{ 'tg-cp-more-item--danger': hasActiveRestrictions }"
                  data-test="cp-more-restrictions"
                  @click="openSubView('restrictions')"
                >
                  <span class="tg-cp-more-item__left">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
                    Ограничения и блокировка
                  </span>
                  <span v-if="activeRestrictionsCount > 0" class="tg-cp-more-badge tg-cp-more-badge--danger">
                    {{ activeRestrictionsCount }}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <!-- Ограничения на аккаунте (ровно по левой линейке под аватаркой и именем) -->
          <div
            v-if="accountRestrictions.length"
            class="tg-client-restrictions"
            data-test="cp-account-restrictions"
          >
            <button
              v-for="item in accountRestrictions"
              :key="item.id"
              type="button"
              class="tg-client-restriction-row"
              :data-restriction="item.id"
              :title="item.title"
              @click="emitOpenFullProfile"
            >
              <span
                class="tg-client-restriction-ico"
                :class="item.severity === 'hard' ? 'tg-client-restriction-ico--hard' : 'tg-client-restriction-ico--soft'"
                aria-hidden="true"
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round">
                  <line x1="12" y1="6.5" x2="12" y2="13.5" />
                  <circle cx="12" cy="17.8" r="0.9" fill="currentColor" />
                </svg>
              </span>
              <span class="tg-client-restriction-body">
                <span class="tg-client-restriction-head">
                  <strong class="tg-client-restriction-label">{{ item.label }}</strong>
                  <small v-if="item.until" class="tg-client-restriction-until">{{ item.until }}</small>
                </span>
                <span v-if="item.reason" class="tg-client-restriction-reason">{{ item.reason }}</span>
              </span>
            </button>
          </div>

          <!-- Спокойная строка кэшбэка внутри карточки профиля (красный % без «Ур.») + карандашик -->
          <div class="tg-client-cashback-row" data-test="cp-cashback-row">
            <div class="tg-client-cashback-row__info">
              <span class="tg-client-cashback-row__label">Кэшбэк</span>
              <span v-if="ctx.cashback" class="tg-client-cashback-row__rate" data-test="cp-cashback-rate">{{ ctx.cashback.rate }}%</span>
              <strong class="tg-client-cashback-row__val">{{ formatMoney(ctx.cashback?.balance_byn ?? 0) }} BYN</strong>
            </div>
            <button
              type="button"
              class="tg-client-edit-icon"
              data-test="cp-cashback-edit"
              title="Настроить или изменить кэшбэк"
              aria-label="Изменить кэшбэк клиента"
              @click="$emit('openCashback', { customerId: ctx.customer.id, username: ctx.customer.telegram_username || null })"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
              </svg>
            </button>
          </div>

          <!-- Компактные назначенные теги (только если назначены; редактируются через ⋯) -->
          <div v-if="ctx.tags?.length" class="tg-client-assigned-tags">
            <button
              v-for="tag in ctx.tags"
              :key="tag.id"
              type="button"
              class="tg-client-assigned-tag"
              title="Нажмите, чтобы изменить теги чата"
              @click="openSubView('tags')"
            >
              <i class="tg-client-assigned-tag__dot" :style="{ background: tag.color }" />
              {{ tag.name }}
            </button>
          </div>
        </div>

        <!-- Активные заказы: фирменный красный градиент CRM, без серого заголовка сверху -->
        <div v-if="ctx.active_orders?.length" class="tg-client-section">
          <p v-if="orderError" class="tg-cp-error-note">{{ orderError }}</p>
          <div class="tg-client-orders">
            <div
              v-for="ord in ctx.active_orders"
              :key="ord.id"
              class="tg-client-order tg-client-order--active"
              data-test="cp-active-order-card"
            >
              <div class="tg-client-order__top tg-client-order__top--active">
                <div class="tg-client-order__heading">
                  <strong>#{{ ord.order_number }}</strong>
                  <span class="tg-client-order__label">— Активный заказ</span>
                </div>
                <span
                  class="tg-client-order__badge tg-client-order__badge--active"
                  data-test="cp-active-order-status"
                  :data-status="ord.status"
                >{{ statusLabel(ord.status) }}</span>
              </div>
              <div class="tg-client-order__price-row" data-test="cp-active-order-price">
                <strong class="tg-client-order__price">{{ formatMoney(ord.final_amount) }} BYN</strong>
              </div>
              <div class="tg-client-order__meta tg-client-order__meta--active">
                {{ ord.delivery_type === 'delivery' ? 'Яндекс Доставка' : 'Самовывоз' }}
                <template v-if="ord.delivery_type === 'delivery' && ord.delivery_address">
                  · {{ ord.delivery_address }}
                </template>
              </div>
              <div class="tg-client-order__actions">
                <button
                  type="button"
                  class="tg-client-order__btn tg-client-order__btn--white"
                  data-test="cp-active-order-open"
                  :disabled="orderBusyId === ord.id"
                  @click="openActiveOrderOnBoard(ord)"
                >
                  Открыть
                </button>
                <button
                  type="button"
                  class="tg-client-order__btn tg-client-order__btn--ghost-light"
                  data-test="cp-active-order-cancel"
                  :disabled="orderBusyId === ord.id"
                  @click="cancelActiveOrder(ord)"
                >
                  {{ orderBusyId === ord.id ? 'Отменяем…' : 'Отменить заказ' }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Пересобранная спокойная карточка «Покупки» -->
        <div class="tg-purchases-card" data-test="cp-purchases-card">
          <div class="tg-purchases-card__head">
            <span class="tg-client-section__title">Покупки</span>
            <span class="tg-purchases-card__date">
              {{ lastPurchaseLabel ? `Посл. ${lastPurchaseLabel}` : 'Покупок пока нет' }}
            </span>
          </div>

          <div class="tg-purchases-card__hero">
            <strong class="tg-purchases-card__total">{{ formatMoney(purchaseStats.totalSpent) }} BYN</strong>
            <span class="tg-purchases-card__caption">Потрачено всего</span>
          </div>

          <div class="tg-purchases-grid">
            <div class="tg-purchases-cell">
              <span class="tg-purchases-cell__label">Заказов</span>
              <strong class="tg-purchases-cell__val">{{ purchaseStats.ordersCount }}</strong>
            </div>
            <div class="tg-purchases-cell">
              <span class="tg-purchases-cell__label">Покупок</span>
              <strong class="tg-purchases-cell__val">{{ purchaseStats.purchasesCount }}</strong>
              <small v-if="purchaseStats.posSalesCount > 0" class="tg-purchases-cell__sub">
                в кассе: {{ purchaseStats.posSalesCount }}
              </small>
            </div>
            <div class="tg-purchases-cell">
              <span class="tg-purchases-cell__label">Средний чек</span>
              <strong class="tg-purchases-cell__val">
                {{ purchaseStats.purchasesCount > 0 ? `${formatMoney(purchaseStats.avgCheck)} BYN` : '—' }}
              </strong>
            </div>
          </div>

          <div v-if="purchaseStats.activeCount > 0 || purchaseStats.cancelledCount > 0" class="tg-purchases-card__foot">
            <span v-if="purchaseStats.activeCount > 0">Активных: {{ purchaseStats.activeCount }}</span>
            <span v-if="purchaseStats.activeCount > 0 && purchaseStats.cancelledCount > 0" class="tg-purchases-card__sep">·</span>
            <span v-if="purchaseStats.cancelledCount > 0">Отменено: {{ purchaseStats.cancelledCount }}</span>
          </div>
        </div>

        <!-- Быстрые ответы (Шаблоны CRM / Telegram Business) -->
        <ClientQuickRepliesCard
          @select-business="$emit('selectBusiness', $event)"
          @select-crm="$emit('selectCrm', $event)"
          @modal-open-change="$emit('qrModalOpenChange', $event)"
        />
      </div>

      <!-- Контакт НЕ найден в базе CRM -->
      <div v-else class="tg-client-panel__body">
        <div class="tg-client-profile-card">
          <div class="tg-client-hero">
            <button
              type="button"
              class="tg-client-avatar tg-client-avatar--btn"
              data-test="cp-avatar-profile-btn"
              title="Открыть профиль контакта в CRM"
              @click="emitOpenFullProfile"
            >
              {{ initials(ctx.peer?.title || '?') }}
            </button>
            <div class="tg-client-hero__info">
              <button
                type="button"
                class="tg-client-name-btn"
                data-test="cp-name-profile-btn"
                title="Открыть профиль контакта в CRM"
                @click="emitOpenFullProfile"
              >
                <strong>{{ ctx.peer?.title || 'Контакт Telegram' }}</strong>
              </button>
              <button
                v-if="ctx.peer?.username"
                type="button"
                class="tg-client-copy-btn"
                title="Нажмите, чтобы скопировать @username"
                @click.stop="copyText(`@${ctx.peer.username}`, 'username')"
              >
                @{{ ctx.peer.username }}
                <small v-if="copiedField === 'username'" class="tg-client-copied">✓</small>
              </button>
              <span class="tg-client-num">ID {{ ctx.peer?.peer_id }}</span>
            </div>

            <div class="tg-cp-more-wrap" @click.stop>
              <button
                type="button"
                class="tg-cp-more-btn"
                :class="{ active: moreMenuOpen }"
                data-test="cp-more-btn"
                title="Теги чата и заметки"
                aria-label="Дополнительные разделы контакта"
                @click="moreMenuOpen = !moreMenuOpen"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="12" cy="5" r="2" />
                  <circle cx="12" cy="12" r="2" />
                  <circle cx="12" cy="19" r="2" />
                </svg>
              </button>
              <div v-if="moreMenuOpen" class="tg-cp-more-menu" data-test="cp-more-menu">
                <button type="button" class="tg-cp-more-item" data-test="cp-more-tags" @click="openSubView('tags')">
                  <span class="tg-cp-more-item__left">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" /><line x1="7" y1="7" x2="7.01" y2="7" /></svg>
                    Теги чата
                  </span>
                  <span v-if="ctx.tags?.length" class="tg-cp-more-badge">{{ ctx.tags.length }}</span>
                </button>
                <button type="button" class="tg-cp-more-item" data-test="cp-more-notes" @click="openNotesTab">
                  <span class="tg-cp-more-item__left">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="8" y1="13" x2="16" y2="13" /><line x1="8" y1="17" x2="13" y2="17" /></svg>
                    Заметки
                  </span>
                  <span v-if="internalNotes.length" class="tg-cp-more-badge">{{ internalNotes.length }}</span>
                </button>
              </div>
            </div>
          </div>

          <div
            v-if="accountRestrictions.length"
            class="tg-client-restrictions"
            data-test="cp-account-restrictions"
          >
            <button
              v-for="item in accountRestrictions"
              :key="item.id"
              type="button"
              class="tg-client-restriction-row"
              :data-restriction="item.id"
              :title="item.title"
              @click="emitOpenFullProfile"
            >
              <span
                class="tg-client-restriction-ico"
                :class="item.severity === 'hard' ? 'tg-client-restriction-ico--hard' : 'tg-client-restriction-ico--soft'"
                aria-hidden="true"
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round">
                  <line x1="12" y1="6.5" x2="12" y2="13.5" />
                  <circle cx="12" cy="17.8" r="0.9" fill="currentColor" />
                </svg>
              </span>
              <span class="tg-client-restriction-body">
                <span class="tg-client-restriction-head">
                  <strong class="tg-client-restriction-label">{{ item.label }}</strong>
                  <small v-if="item.until" class="tg-client-restriction-until">{{ item.until }}</small>
                </span>
                <span v-if="item.reason" class="tg-client-restriction-reason">{{ item.reason }}</span>
              </span>
            </button>
          </div>

          <div v-if="ctx.tags?.length" class="tg-client-assigned-tags">
            <button
              v-for="tag in ctx.tags"
              :key="tag.id"
              type="button"
              class="tg-client-assigned-tag"
              title="Нажмите, чтобы изменить теги чата"
              @click="openSubView('tags')"
            >
              <i class="tg-client-assigned-tag__dot" :style="{ background: tag.color }" />
              {{ tag.name }}
            </button>
          </div>
        </div>

        <p class="tg-client-unmatched">
          Этот контакт ещё не привязан к клиенту CRM. Вы можете создать нового клиента в 1 клик или привязать к существующему.
        </p>

        <div class="tg-client-cta-stack">
          <button
            type="button"
            class="tg-client-btn-primary"
            :disabled="creatingCustomer"
            @click="createCustomer"
          >
            {{ creatingCustomer ? 'Создаём…' : '+ Создать клиента в CRM' }}
          </button>
        </div>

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

        <!-- Быстрые ответы доступны и для непривязанных контактов -->
        <ClientQuickRepliesCard
          @select-business="$emit('selectBusiness', $event)"
          @select-crm="$emit('selectCrm', $event)"
          @modal-open-change="$emit('qrModalOpenChange', $event)"
        />
      </div>
    </template>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useMessengerStore, type CrmQuickReply, type TelegramQuickReply } from '@/stores/messenger';
import { useCrmStore } from '@/stores/crm';
import { useAdminStore } from '@/stores/admin';
import { useOrdersChatsWorkspaceStore } from '@/stores/ordersChatsWorkspace';
import ClientQuickRepliesCard from './ClientQuickRepliesCard.vue';

defineProps<{ closable?: boolean }>();
const emit = defineEmits<{
  close: [];
  openProfile: [payload: {
    customerId: string | null;
    username: string | null;
    telegramId: string | null;
    customerName: string | null;
  }];
  createOrder: [payload: { username: string | null }];
  openCashback: [payload: { customerId: string; username: string | null }];
  selectBusiness: [item: TelegramQuickReply];
  selectCrm: [item: CrmQuickReply];
  qrModalOpenChange: [open: boolean];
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
  if (store.activeDialog?.has_photo === false) return '';
  return `/api/admin/crm/messenger/avatar/${encodeURIComponent(store.activeAccountId)}/${encodeURIComponent(store.activePeerId)}?token=${encodeURIComponent(adminStore.token || '')}`;
});
let mediaFetchSeq = 0;
let notesFetchSeq = 0;

type InfoSubView = 'tags' | 'history' | 'referrals' | 'restrictions' | null;

const orderBusyId = ref<string | null>(null);
const orderError = ref('');
const panelTab = ref<'info' | 'media' | 'notes'>('info');
const infoSubView = ref<InfoSubView>(null);
const moreMenuOpen = ref(false);
const mediaSubTab = ref<'photos' | 'files' | 'links'>('photos');
const sharedMedia = ref<{ photos: any[]; files: any[]; links: any[] }>({ photos: [], files: [], links: [] });
const internalNotes = ref<Array<{ id: string; author_name: string; body: string; created_at: string }>>([]);
const newNoteBody = ref('');
const savingNote = ref(false);
const expandedOrderId = ref<string | null>(null);
const inviteBanBusy = ref(false);
const crmBlockBusy = ref(false);
const creatingCustomer = ref(false);
const copiedField = ref<'username' | 'phone' | null>(null);
const creatingTag = ref(false);
const newTagName = ref('');
const newTagColor = ref('#185dff');
const linkSearch = ref('');
const foundCustomers = ref<Array<{ id: string; first_name?: string | null; last_name?: string | null; telegram_username?: string | null }>>([]);

const subViewTitle = computed(() => {
  if (infoSubView.value === 'tags') return 'Теги чата';
  if (infoSubView.value === 'history') return `История заказов (${ctx.value?.recent_orders?.length || 0})`;
  if (infoSubView.value === 'referrals') return `Рефералы (${ctx.value?.referrals_count || 0})`;
  if (infoSubView.value === 'restrictions') return 'Ограничения и блокировка';
  return '';
});

const accountRestrictions = computed<Array<{
  id: string;
  severity: 'hard' | 'soft';
  label: string;
  until: string;
  reason: string;
  title: string;
}>>(() => {
  const list: Array<{
    id: string;
    severity: 'hard' | 'soft';
    label: string;
    until: string;
    reason: string;
    title: string;
  }> = [];

  if (ctx.value?.is_tg_blocked || store.activeDialog?.is_tg_blocked) {
    list.push({
      id: 'tg_block',
      severity: 'hard',
      label: 'Заблокирован в Telegram',
      until: '',
      reason: 'Переписка недоступна',
      title: 'Пользователь заблокирован в Telegram — нажмите, чтобы открыть профиль',
    });
  }
  if (ctx.value?.active_block) {
    const until = ctx.value.active_block.block_until
      ? `до ${formatShortDate(ctx.value.active_block.block_until)}`
      : '';
    const reason = String(ctx.value.active_block.reason || '').trim();
    list.push({
      id: 'crm_block',
      severity: 'hard',
      label: 'Заблокирован в CRM',
      until,
      reason,
      title: reason
        ? `Заблокирован в CRM: ${reason}`
        : 'Клиент заблокирован в CRM — нажмите, чтобы управлять',
    });
  }
  const discountUntil = ctx.value?.discount_block?.until || ctx.value?.customer?.discount_blocked_until || null;
  const cashbackFrozen = Boolean(ctx.value?.discount_block?.blocked || ctx.value?.cashback?.frozen);
  if (cashbackFrozen) {
    const reason = String(ctx.value?.discount_block?.comment || '').trim();
    list.push({
      id: 'cashback_frozen',
      severity: 'soft',
      label: 'Кэшбэк заморожен',
      until: discountUntil ? `до ${formatShortDate(discountUntil)}` : '',
      reason,
      title: reason
        ? `Кэшбэк заморожен: ${reason}`
        : 'Кэшбэк не начисляется и не списывается — нажмите, чтобы открыть профиль',
    });
  }
  if (ctx.value?.invite_ban) {
    const reason = String(ctx.value.invite_ban.reason || '').trim();
    list.push({
      id: 'invite_ban',
      severity: 'soft',
      label: 'Запрещено приглашать',
      until: '',
      reason,
      title: reason
        ? `Запрет приглашений: ${reason}`
        : 'Клиенту запрещено приглашать новых пользователей',
    });
  }
  if (ctx.value?.card_payment_blocked) {
    list.push({
      id: 'card_blocked',
      severity: 'soft',
      label: 'Оплата картой запрещена',
      until: '',
      reason: '',
      title: 'Оплата картой отключена для этого клиента — нажмите, чтобы открыть профиль',
    });
  }
  return list;
});

const activeRestrictionsCount = computed(() => accountRestrictions.value.length);
const hasActiveRestrictions = computed(() => activeRestrictionsCount.value > 0);

const purchaseStats = computed(() => {
  const customer = ctx.value?.customer;
  const ordersCount = Number(customer?.orders_count || 0);
  const posSalesCount = Number(customer?.pos_sales_count || 0);
  const purchasesCount = customer?.purchases_count != null
    ? Number(customer.purchases_count)
    : ordersCount + posSalesCount;
  const totalSpent = Number(customer?.total_spent_byn || 0);
  const avgCheck = customer?.avg_check_byn != null
    ? Number(customer.avg_check_byn)
    : (purchasesCount > 0 ? totalSpent / purchasesCount : 0);
  const activeCount = ctx.value?.active_orders?.length || 0;
  const cancelledCount = customer?.cancelled_orders_count != null
    ? Number(customer.cancelled_orders_count)
    : (ctx.value?.recent_orders || []).filter((o) => o.status === 'cancelled').length;

  return {
    ordersCount,
    posSalesCount,
    purchasesCount,
    totalSpent,
    avgCheck,
    activeCount,
    cancelledCount,
  };
});

const lastPurchaseLabel = computed(() => {
  const raw = ctx.value?.customer?.last_purchase_at
    || ctx.value?.recent_orders?.find((o) => o.status === 'delivered')?.created_at
    || ctx.value?.recent_orders?.[0]?.created_at
    || null;
  return raw ? formatShortDate(raw) : '';
});

watch(() => `${store.activeAccountId}:${store.activePeerId}`, () => {
  mediaFetchSeq += 1;
  notesFetchSeq += 1;
  avatarBroken.value = false;
  sharedMedia.value = { photos: [], files: [], links: [] };
  internalNotes.value = [];
  infoSubView.value = null;
  moreMenuOpen.value = false;
  expandedOrderId.value = null;
  creatingTag.value = false;
  orderError.value = '';
  if (store.activeAccountId && store.activePeerId) {
    void fetchNotes();
    if (panelTab.value === 'media') {
      void openMediaTab();
    }
  }
});

function openInfoTab() {
  panelTab.value = 'info';
  infoSubView.value = null;
  moreMenuOpen.value = false;
}

function openSubView(view: Exclude<InfoSubView, null>) {
  panelTab.value = 'info';
  infoSubView.value = view;
  moreMenuOpen.value = false;
}

function mediaItemUrl(item: { account_id: string; peer_id: string; telegram_msg_id: number }) {
  return `/api/admin/crm/messenger/media/${encodeURIComponent(item.account_id)}/${encodeURIComponent(item.peer_id)}/${item.telegram_msg_id}?token=${encodeURIComponent(adminStore.token || '')}`;
}

async function openMediaTab() {
  panelTab.value = 'media';
  infoSubView.value = null;
  moreMenuOpen.value = false;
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
  infoSubView.value = null;
  moreMenuOpen.value = false;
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
      await store.fetchCustomerContext(store.activeAccountId, store.activePeerId, { force: true });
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
      await store.fetchCustomerContext(store.activeAccountId, store.activePeerId, { force: true });
    }
  } finally {
    crmBlockBusy.value = false;
  }
}

const fullName = computed(() => {
  const c = ctx.value?.customer;
  if (!c) return '';
  return [c.first_name, c.last_name].filter(Boolean).join(' ') || (c.telegram_username ? `@${c.telegram_username}` : 'Клиент');
});

function initials(name: string) {
  return String(name || '?').trim().slice(0, 1).toUpperCase();
}

let copiedTimer: ReturnType<typeof setTimeout> | null = null;
async function copyText(text: string, field: 'username' | 'phone') {
  try {
    await navigator.clipboard.writeText(text);
    copiedField.value = field;
    if (copiedTimer) clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => { copiedField.value = null; }, 1600);
  } catch { /* ignore */ }
}

function formatMoney(val: number) {
  return Number(val || 0).toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function formatShortDate(raw?: string | null): string {
  if (!raw) return '';
  const iso = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(raw).slice(0, 10);
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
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

function emitOpenFullProfile() {
  const c = ctx.value?.customer;
  const p = ctx.value?.peer;
  const username = c?.telegram_username || p?.username || store.activeDialog?.username || null;
  const telegramId = c?.telegram_id || p?.peer_id || store.activePeerId || null;
  const customerName = fullName.value || p?.title || store.activeDialog?.title || null;
  emit('openProfile', {
    customerId: c?.id || null,
    username,
    telegramId,
    customerName,
  });
}

async function cancelActiveOrder(ord: { id: string; order_number: number }) {
  if (!window.confirm(`Отменить заказ #${ord.order_number}?`)) return;
  orderBusyId.value = ord.id;
  orderError.value = '';
  try {
    await crmStore.updateOrder(ord.id, { status: 'cancelled' });
    if (store.activeAccountId && store.activePeerId) {
      await store.fetchCustomerContext(store.activeAccountId, store.activePeerId, { force: true });
    }
  } catch (err: any) {
    orderError.value = err?.message || 'Не удалось отменить заказ';
  } finally {
    orderBusyId.value = null;
  }
}

function openActiveOrderOnBoard(ord: { id: string; order_number: number }) {
  store.closeDrawer();
  if (workspaceStore.isWorkspaceMounted) {
    workspaceStore.collapseToOrders({ suppressHover: true });
    workspaceStore.highlightOrderOnBoard({ orderId: ord.id, orderNumber: ord.order_number });
    return;
  }
  void router.push(`/admin/crm/orders/${ord.id}`);
}

function openOrder(orderId: string) {
  store.closeDrawer();
  if (workspaceStore.isWorkspaceMounted) {
    workspaceStore.collapseToOrders({ suppressHover: true });
  }
  void router.push(`/admin/crm/orders/${orderId}`);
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
.tg-cp-error-note {
  margin: 0;
  padding: 7px 10px;
  border-radius: 10px;
  background: rgba(225, 29, 72, 0.1);
  border: 1px solid rgba(225, 29, 72, 0.24);
  color: var(--tg-danger-solid);
  font-size: 12px;
  font-weight: 600;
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
  padding: 12px 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* Единая спокойная карточка профиля клиента */
.tg-client-profile-card {
  position: relative;
  padding: 13px;
  border-radius: 15px;
  background: var(--tg-surface-elevated);
  border: 1px solid var(--tg-border);
  display: flex;
  flex-direction: column;
  gap: 11px;
}
.tg-client-hero {
  display: flex;
  align-items: flex-start;
  gap: 11px;
}
.tg-client-avatar {
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: var(--tg-accent-gradient);
  color: #fff;
  font-size: 17px;
  font-weight: 700;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  box-shadow: 0 5px 12px rgba(24, 93, 255, 0.16);
}
.tg-client-avatar--btn {
  border: 0;
  padding: 0;
  cursor: pointer;
  transition: transform 130ms ease, box-shadow 140ms ease;
}
.tg-client-avatar--btn:hover {
  transform: scale(1.04);
  box-shadow: 0 6px 16px rgba(24, 93, 255, 0.28);
}
.tg-client-hero__info {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 1px;
}
.tg-client-name-btn {
  align-self: flex-start;
  max-width: 100%;
  border: 0;
  background: transparent;
  padding: 0;
  text-align: left;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
}
.tg-client-name-btn strong {
  font-size: 14.5px;
  font-weight: 750;
  letter-spacing: -0.01em;
  color: var(--tg-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 120ms ease;
}
.tg-client-name-btn:hover strong {
  color: var(--tg-accent);
}
.tg-client-hero__info span {
  font-size: 12px;
  color: var(--tg-ink-secondary);
}
.tg-client-copy-btn {
  align-self: flex-start;
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--tg-accent);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.tg-client-copy-btn:hover {
  text-decoration: underline;
}
.tg-client-copy-btn--phone {
  color: var(--tg-ink-secondary);
  font-size: 12px;
  font-weight: 500;
}
.tg-client-copied {
  color: var(--tg-success);
  font-weight: 800;
}
.tg-client-num {
  font-size: 11px !important;
  color: var(--tg-ink-muted) !important;
}

/* Кнопка «⋯» напротив аватарки и выпадающее меню */
.tg-cp-more-wrap {
  position: relative;
  flex-shrink: 0;
}
.tg-cp-more-btn {
  position: relative;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--tg-ink-secondary);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background-color 130ms ease, border-color 130ms ease, color 130ms ease;
}
.tg-cp-more-btn:hover,
.tg-cp-more-btn.active {
  background: var(--tg-surface);
  border-color: var(--tg-border-strong);
  color: var(--tg-ink);
}
.tg-cp-more-dot {
  position: absolute;
  top: 5px;
  right: 5px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--tg-danger-solid);
}
.tg-cp-more-menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 25;
  width: 232px;
  padding: 6px;
  border-radius: 14px;
  background: var(--tg-surface);
  border: 1px solid var(--tg-border-strong);
  box-shadow: var(--tg-shadow);
  display: flex;
  flex-direction: column;
  gap: 2px;
  animation: tg-pop 110ms ease-out;
}
.tg-cp-more-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border-radius: 9px;
  border: 0;
  background: transparent;
  color: var(--tg-ink);
  font-size: 12.5px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms ease;
}
.tg-cp-more-item:hover {
  background: var(--tg-surface-hover);
}
.tg-cp-more-item--danger {
  color: var(--tg-danger-solid);
}
.tg-cp-more-item__left {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.tg-cp-more-item__left svg {
  color: var(--tg-ink-muted);
  flex-shrink: 0;
}
.tg-cp-more-item--danger .tg-cp-more-item__left svg {
  color: var(--tg-danger-solid);
}
.tg-cp-more-badge {
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
  color: var(--tg-ink-secondary);
  font-size: 10.5px;
  font-weight: 700;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
}
.tg-cp-more-badge--danger {
  background: var(--tg-danger-solid);
  border-color: var(--tg-danger-solid);
  color: #fff;
}
.tg-cp-more-sep {
  height: 1px;
  background: var(--tg-border);
  margin: 4px 6px;
}

/* Спокойный блок ограничений строго по левой линейке карточки */
.tg-client-restrictions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--tg-border);
}
.tg-client-restriction-row {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  align-items: start;
  column-gap: 9px;
  width: 100%;
  padding: 2px 0;
  margin: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--tg-ink);
  text-align: left;
  cursor: pointer;
  transition: opacity 120ms ease;
}
.tg-client-restriction-row:hover {
  opacity: 0.78;
}
.tg-client-restriction-ico {
  width: 20px;
  height: 20px;
  margin-top: 1px;
  border-radius: 50%;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
}
.tg-client-restriction-ico--hard {
  background: var(--tg-danger-gradient, linear-gradient(115deg, #ff685a, #fa104f));
  color: #ffffff;
  box-shadow: 0 2px 6px rgba(250, 16, 79, 0.22);
}
.tg-client-restriction-ico--soft {
  background: rgba(250, 16, 79, 0.1);
  border: 1px solid rgba(250, 16, 79, 0.26);
  color: #e11d48;
}
:global(.tg-crm[data-theme="dark"]) .tg-client-restriction-ico--soft {
  background: rgba(251, 113, 133, 0.14);
  border-color: rgba(251, 113, 133, 0.32);
  color: #fb7185;
}
.tg-client-restriction-body {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
  text-align: left;
}
.tg-client-restriction-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 5px;
  width: 100%;
}
.tg-client-restriction-label {
  font-family: 'Montserrat', Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: var(--tg-ink);
  line-height: 1.3;
}
.tg-client-restriction-until {
  font-size: 11px;
  font-weight: 600;
  color: var(--tg-ink-muted);
  font-variant-numeric: tabular-nums;
}
.tg-client-restriction-reason {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--tg-ink-secondary);
  line-height: 1.35;
  word-break: break-word;
}

/* Спокойная строка кэшбэка внутри карточки клиента (без ярких цветов) */
.tg-client-cashback-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--tg-border);
}
.tg-client-cashback-row__info {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}
.tg-client-cashback-row__label {
  font-size: 12px;
  font-weight: 500;
  color: var(--tg-ink-muted);
}
.tg-client-cashback-row__rate {
  font-size: 12px;
  font-weight: 750;
  color: #fa104f;
  font-variant-numeric: tabular-nums;
}
:global(.tg-crm[data-theme="dark"]) .tg-client-cashback-row__rate {
  color: #fb7185;
}
.tg-client-cashback-row__val {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--tg-ink);
  font-variant-numeric: tabular-nums;
}
.tg-client-cashback-row__meta {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--tg-ink-secondary);
}
.tg-client-edit-icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--tg-ink-muted);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 130ms ease, border-color 130ms ease, color 130ms ease;
}
.tg-client-edit-icon:hover {
  background: var(--tg-surface);
  border-color: var(--tg-border-strong);
  color: var(--tg-ink);
}

/* Тихие назначенные теги внутри карточки (показываются только если выбраны) */
.tg-client-assigned-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding-top: 9px;
  border-top: 1px solid var(--tg-border);
}
.tg-client-assigned-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2.5px 8px;
  border-radius: 999px;
  border: 1px solid var(--tg-border);
  background: var(--tg-surface);
  color: var(--tg-ink-secondary);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 120ms ease, color 120ms ease;
}
.tg-client-assigned-tag:hover {
  border-color: var(--tg-border-strong);
  color: var(--tg-ink);
}
.tg-client-assigned-tag__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

/* Заголовок подэкранов меню ⋯ */
.tg-cp-subview-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--tg-border);
}
.tg-cp-back-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 9px 5px 6px;
  border-radius: 9px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface-elevated);
  color: var(--tg-ink-secondary);
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  transition: border-color 120ms ease, color 120ms ease;
}
.tg-cp-back-btn:hover {
  border-color: var(--tg-accent);
  color: var(--tg-accent);
}
.tg-cp-subview-title {
  font-size: 13.5px;
  font-weight: 750;
  color: var(--tg-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Пересобранная спокойная карточка «Покупки» */
.tg-purchases-card {
  padding: 13px;
  border-radius: 15px;
  background: var(--tg-surface-elevated);
  border: 1px solid var(--tg-border);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tg-purchases-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.tg-purchases-card__date {
  font-size: 11px;
  font-weight: 500;
  color: var(--tg-ink-muted);
  font-variant-numeric: tabular-nums;
}
.tg-purchases-card__hero {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.tg-purchases-card__total {
  font-size: 21px;
  font-weight: 780;
  letter-spacing: -0.02em;
  color: var(--tg-ink);
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
}
.tg-purchases-card__caption {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--tg-ink-muted);
}
.tg-purchases-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--tg-border);
}
.tg-purchases-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.tg-purchases-cell__label {
  font-size: 11px;
  font-weight: 500;
  color: var(--tg-ink-muted);
}
.tg-purchases-cell__val {
  font-size: 13.5px;
  font-weight: 750;
  color: var(--tg-ink);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tg-purchases-cell__sub {
  font-size: 10px;
  font-weight: 500;
  color: var(--tg-ink-muted);
}
.tg-purchases-card__foot {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid var(--tg-border);
  font-size: 11.5px;
  font-weight: 500;
  color: var(--tg-ink-secondary);
}
.tg-purchases-card__sep {
  opacity: 0.5;
}

.tg-client-cta-row {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 8px;
}
.tg-client-cta-stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tg-client-cta-main {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.tg-client-btn-secondary {
  width: 100%;
  padding: 9px 11px;
  border-radius: 11px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-btn-gray-bg);
  color: var(--tg-btn-gray-ink);
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition: border-color 130ms ease, color 130ms ease, transform 110ms ease;
}
.tg-client-btn-secondary:hover {
  border-color: var(--tg-accent);
  color: var(--tg-accent);
}
.tg-client-btn-secondary:active {
  transform: scale(0.99);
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
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid;
  background: transparent;
  font-size: 11.5px;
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
  transition: border-color 120ms ease, color 120ms ease, background-color 120ms ease;
}
.tg-client-order__btn:hover {
  border-color: var(--tg-accent);
  color: var(--tg-accent);
}
/* Активный заказ — фирменный красный градиент CRM (идёт после базовых правил, чтобы гарантированно перекрывать цвета) */
.tg-client-order--active {
  padding: 13px;
  border-radius: 15px;
  border: 0;
  background: var(--tg-danger-gradient, linear-gradient(115deg, #ff685a, #fa104f));
  color: #ffffff;
  box-shadow: 0 10px 24px rgba(250, 16, 79, 0.24);
  gap: 7px;
}
.tg-client-order__top--active {
  align-items: center;
  gap: 8px;
}
.tg-client-order__heading {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  min-width: 0;
  flex-wrap: wrap;
}
.tg-client-order__heading strong {
  font-size: 13.5px;
  font-weight: 800;
  color: #ffffff;
  font-variant-numeric: tabular-nums;
}
.tg-client-order__label {
  font-size: 12px;
  font-weight: 600;
  color: #ffffff;
}
.tg-client-order__badge--active {
  background: #ffffff;
  color: #0f172a;
  font-size: 11px;
  font-weight: 750;
  padding: 3px 9px;
  flex-shrink: 0;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.12);
}
.tg-client-order__price-row {
  display: flex;
  align-items: baseline;
  justify-content: flex-start;
}
.tg-client-order__price {
  font-size: 18px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: #ffffff;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
}
.tg-client-order__meta--active {
  color: #ffffff;
  font-size: 12px;
  font-weight: 500;
}
.tg-client-order__btn--white {
  border: 0;
  background: #ffffff;
  color: #0f172a;
  padding: 8px 10px;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.14);
}
.tg-client-order__btn--white:hover {
  background: #fff5f6;
  color: #be123c;
}
.tg-client-order__btn--ghost-light {
  border: 1px solid rgba(255, 255, 255, 0.65);
  background: rgba(255, 255, 255, 0.16);
  color: #ffffff;
  padding: 8px 10px;
}
.tg-client-order__btn--ghost-light:hover {
  border-color: #ffffff;
  background: rgba(255, 255, 255, 0.28);
  color: #ffffff;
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
  gap: 2px;
  padding-top: 4px;
  border-top: 1px solid var(--tg-border);
}
.tg-client-links--standalone {
  padding-top: 0;
  border-top: 0;
  gap: 4px;
}
.tg-client-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 10px;
  border-radius: 10px;
  border: 1px solid var(--tg-border);
  background: var(--tg-surface-elevated);
  color: var(--tg-ink);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.tg-client-link:hover {
  background: var(--tg-surface-hover);
  border-color: var(--tg-border-strong);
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

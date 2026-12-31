<template>
  <div
    class="tg-crm tg-crm-shell"
    :class="{
      'tg-crm-shell--collapsed': isCollapsed,
      'tg-crm-shell--preview': isPreview,
      'tg-crm-shell--expanded': isExpanded,
    }"
    :data-theme="store.theme"
    @click="closeAllPopovers"
  >
    <!-- 3-колоночное рабочее пространство 1-в-1 Telegram Web -->
    <div
      class="tg-crm-body"
      :class="{
        'tg-crm-body--unified': isUnified,
        'tg-crm-body--collapsed': isCollapsed,
        'tg-crm-body--preview': isPreview,
        'tg-crm-body--expanded': isExpanded,
        'tg-crm-body--drawer-right': isExpanded && clientCardMode === 'drawer',
        'tg-crm-body--no-right': !effectiveClientPanelOpen || compact || isPreview || isCollapsed || clientCardMode === 'hidden',
        'tg-crm-body--compact': compact,
      }"
      :style="listWidthPx ? { '--tg-list-w': `${listWidthPx}px` } : undefined"
    >
      <!-- ЛЕВАЯ КОЛОНКА: список чатов в стилистике NAVALIVAY CRM -->
      <aside class="tg-left" :class="{ 'tg-mobile-hidden': mobileView !== 'list' }">
        <!-- Шапка колонки чатов: меню, заголовок, переключатель темы (Белая/Тёмная), новый чат -->
        <div class="tg-left-top">
          <div class="tg-left-top__main">
            <div class="tg-menu-wrap" @click.stop>
              <button
                ref="menuBtnEl"
                type="button"
                class="tg-tool-btn"
                :class="{ active: menuOpen }"
                title="Меню, аккаунты и настройки"
                @click="toggleMenuDropdown"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
              </button>

              <!-- Выпадающее меню настроек и аккаунтов (телепортируется в body с темой) -->
              <Teleport to="body">
                <div
                  v-if="menuOpen"
                  class="tg-crm tg-dropdown tg-dropdown--portal"
                  :data-theme="store.theme"
                  data-chats-portal="true"
                  :style="menuDropdownStyle"
                  @click.stop
                >
                <div class="tg-dropdown__section">Аккаунты Telegram</div>
                <button
                  v-for="acc in store.accounts"
                  :key="acc.id"
                  type="button"
                  class="tg-dropdown__item"
                  :class="{ active: acc.id === store.activeAccountId }"
                  @click="switchAccount(acc.id); menuOpen = false"
                >
                  <span class="tg-mini-avatar" :style="{ background: avatarBg(acc.id) }">
                    {{ initials(acc.label || acc.username || 'T') }}
                    <i class="tg-dot" :class="acc.connected ? 'tg-dot--ok' : 'tg-dot--err'" />
                  </span>
                  <span class="tg-dropdown__label">
                    <strong>{{ acc.label || (acc.username ? `@${acc.username}` : 'Аккаунт') }}</strong>
                    <small v-if="acc.username">@{{ acc.username }}</small>
                  </span>
                  <span v-if="acc.unread_total > 0" class="tg-badge">{{ acc.unread_total > 99 ? '99+' : acc.unread_total }}</span>
                </button>

                <button
                  v-if="!store.accounts.length"
                  type="button"
                  class="tg-dropdown__item"
                  data-test="menu-add-account"
                  @click="authModalOpen = true; menuOpen = false"
                >
                  <span class="tg-dropdown__ico">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
                  </span>
                  <span>Подключить аккаунт</span>
                </button>

                <button
                  v-else
                  type="button"
                  class="tg-dropdown__item"
                  data-test="menu-manage-accounts"
                  @click="accountManagerOpen = true; menuOpen = false"
                >
                  <span class="tg-dropdown__ico">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
                  </span>
                  <span>Управление аккаунтами</span>
                </button>

                <div class="tg-dropdown__sep" />
                <div class="tg-dropdown__section">Уведомления</div>

                <button
                  type="button"
                  class="tg-dropdown__item"
                  @click="store.toggleSound()"
                >
                  <span class="tg-dropdown__ico">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="M15.54 8.46a5 5 0 0 1 0 7.07" /></svg>
                  </span>
                  <span>Звук сообщений</span>
                  <span class="tg-switch" :class="{ on: store.soundEnabled }" />
                </button>

                <button
                  type="button"
                  class="tg-dropdown__item"
                  @click="store.toggleReminder()"
                >
                  <span class="tg-dropdown__ico">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15 14" /></svg>
                  </span>
                  <span>Напоминания 5 мин (10–21)</span>
                  <span class="tg-switch" :class="{ on: store.reminderEnabled }" />
                </button>

                <button
                  type="button"
                  class="tg-dropdown__item"
                  @click="toggleDnd"
                >
                  <span class="tg-dropdown__ico">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><line x1="4.93" y1="4.93" x2="19.07" y2="19.07" /></svg>
                  </span>
                  <span>Не беспокоить (1 час)</span>
                  <span class="tg-switch" :class="{ on: store.isDndActive }" />
                </button>

                <button
                  type="button"
                  class="tg-dropdown__item"
                  @click="enableBrowserNotifications"
                >
                  <span class="tg-dropdown__ico">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>
                  </span>
                  <span>Пуш-уведомления</span>
                  <span class="tg-dropdown__status" :class="`tg-dropdown__status--${browserNotifStatus}`">
                    {{ browserNotifLabel }}
                  </span>
                </button>

                <div class="tg-dropdown__sep" />
                <div class="tg-dropdown__section">Инструменты</div>

                <button
                  type="button"
                  class="tg-dropdown__item"
                  @click="analyticsModalOpen = true; menuOpen = false"
                >
                  <span class="tg-dropdown__ico">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>
                  </span>
                  <span>Аналитика чатов</span>
                </button>

                <button
                  type="button"
                  class="tg-dropdown__item"
                  @click="automationsModalOpen = true; menuOpen = false"
                >
                  <span class="tg-dropdown__ico">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>
                  </span>
                  <span>Автоматизации</span>
                </button>

                <button
                  type="button"
                  class="tg-dropdown__item"
                  :disabled="store.syncingDialogs || !store.activeAccountId"
                  @click="store.syncDialogs(); menuOpen = false"
                >
                  <span class="tg-dropdown__ico">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg>
                  </span>
                  <span>{{ store.syncingDialogs ? 'Синхронизация…' : 'Синхронизировать чаты' }}</span>
                </button>

                <button
                  type="button"
                  class="tg-dropdown__item"
                  :disabled="syncingBlocks || !store.activeAccountId"
                  @click="runSyncBlocks(); menuOpen = false"
                >
                  <span class="tg-dropdown__ico">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
                  </span>
                  <span>{{ syncingBlocks ? 'Синхронизация ЧС…' : 'Синхронизировать ЧС TG → CRM' }}</span>
                </button>

                <div class="tg-dropdown__foot">
                  <i class="tg-conn-dot" :class="{ ok: store.activeAccount?.connected && store.sseConnected }" />
                  {{ store.activeAccount?.connected ? 'Telegram подключён' : 'Нет подключения' }}
                </div>
                </div>
              </Teleport>
            </div>

            <div class="tg-left-heading">
              <strong class="tg-left-title">Чаты</strong>
              <button
                v-if="isCollapsed && alertingDialogs.length > 0"
                type="button"
                class="tg-collapsed-alert-pill"
                data-test="collapsed-alert-jump"
                :title="`Новых сообщений: ${alertingDialogs.length} — нажмите, чтобы открыть`"
                @click.stop="jumpToNextAlertDialog"
              >
                <i class="tg-collapsed-alert-pill__dot" />
                <span>{{ alertingDialogs.length > 99 ? '99+' : alertingDialogs.length }}</span>
              </button>
              <button
                v-else-if="!isCollapsed && store.activeAccount && store.accounts.length > 1"
                type="button"
                class="tg-account-chip"
                :title="`Переключить аккаунт · ${store.activeAccount.connected && store.sseConnected ? 'онлайн' : 'переподключение'}`"
                @click.stop="toggleMenuDropdown"
              >
                <i class="tg-account-chip__dot" :class="{ ok: store.activeAccount.connected && store.sseConnected }" />
                <span>{{ store.activeAccount.username ? `@${store.activeAccount.username}` : (store.activeAccount.label || 'Telegram') }}</span>
                <svg class="tg-account-chip__caret" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9" /></svg>
              </button>
              <span
                v-else-if="!isCollapsed && store.activeAccount"
                class="tg-account-status"
                :title="`${store.activeAccount.label || store.activeAccount.username || 'Telegram'} · ${store.activeAccount.connected && store.sseConnected ? 'онлайн' : 'переподключение'}`"
              >
                <i class="tg-account-chip__dot" :class="{ ok: store.activeAccount.connected && store.sseConnected }" />
                <span>{{ store.activeAccount.username ? `@${store.activeAccount.username}` : (store.activeAccount.label || 'Telegram') }}</span>
              </span>
            </div>
          </div>

          <div class="tg-left-top__actions">
            <!-- Компактная иконка переключения темы (единая точка переключения без дубля в меню) -->
            <button
              v-if="!isCollapsed"
              type="button"
              class="tg-tool-btn tg-theme-toggle"
              data-test="messenger-theme-toggle"
              :title="store.theme === 'light' ? 'Включить тёмную тему' : 'Включить светлую тему'"
              :aria-label="store.theme === 'light' ? 'Включить тёмную тему' : 'Включить светлую тему'"
              @click="store.toggleTheme()"
            >
              <svg v-if="store.theme === 'dark'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
              <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            </button>

            <!-- Кнопка «Новый чат» в шапке -->
            <button
              type="button"
              class="tg-new-chat-btn"
              title="Новый чат по @username или телефону"
              @click.stop="openNewChatModal"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
          </div>
        </div>

        <!-- Строка поиска в стилистике «Заказов» -->
        <div class="tg-left-search">
          <button
            v-if="isCollapsed"
            type="button"
            class="tg-collapsed-search-btn"
            data-test="collapsed-search-trigger"
            title="Поиск чата или сообщения (Ctrl+K)"
            @click.stop="emit('requestExpand', { focusSearch: true })"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <circle cx="11" cy="11" r="7" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <span>{{ store.searchQuery.trim() || 'Поиск…' }}</span>
          </button>
          <div v-else class="tg-search-pill">
            <svg class="tg-search-pill__ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <circle cx="11" cy="11" r="7" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              ref="searchInputEl"
              v-model="store.searchQuery"
              type="text"
              class="tg-search-input"
              placeholder="Поиск чата или сообщения (Ctrl+K)"
              @input="debouncedFetchDialogs"
            />
            <button
              v-if="store.searchQuery"
              type="button"
              class="tg-search-clear"
              data-test="clear-chat-search"
              title="Очистить поиск"
              aria-label="Очистить поиск"
              @click.stop="clearSearch"
            >
              ✕
            </button>
          </div>
        </div>

        <!-- Компактная плашка переподключения (показывается только при обрыве связи) -->
        <div v-if="!isCollapsed && store.accounts.length && (!store.sseConnected || !store.activeAccount?.connected)" class="tg-conn-banner">
          <span class="tg-conn-banner__dot" />
          <span>{{ !store.activeAccount?.connected ? 'Telegram не подключён' : 'Переподключаем live-поток…' }}</span>
          <button type="button" @click="reconnectAll">Обновить</button>
        </div>

        <!-- Вкладки папок и CRM-фильтров (без дубля Архива) -->
        <div v-if="!isCollapsed" class="tg-tabs">
          <button
            v-for="f in smartFilters"
            :key="f.id"
            type="button"
            class="tg-tab"
            :class="{ active: store.filter === f.id && store.activeFolderId === null && !store.activeTagId }"
            @click="selectSmartFilter(f.id)"
          >
            <span>{{ f.label }}</span>
            <span
              v-if="f.id === 'unread' && store.totalUnreadCount > 0"
              class="tg-tab__badge"
              :class="{ 'tg-tab__badge--alert': alertingDialogs.length > 0 }"
            >
              {{ store.totalUnreadCount > 99 ? '99+' : store.totalUnreadCount }}
            </span>
          </button>

          <button
            v-for="folder in store.folders"
            :key="`f-${folder.folder_id}`"
            type="button"
            class="tg-tab"
            :class="{ active: store.activeFolderId === folder.folder_id }"
            @click="selectFolder(folder.folder_id)"
          >
            <span>{{ folder.title }}</span>
          </button>
        </div>

        <!-- Единая полоса быстрого перехода к новым/ждущим сообщениям (Alt+U) -->
        <div
          v-if="!isCollapsed && alertingDialogs.length > 0"
          class="tg-alert-jump-bar"
          data-test="unread-jump-bar"
        >
          <button
            type="button"
            class="tg-alert-jump-bar__open"
            title="Открыть следующий непрочитанный чат (Alt+U)"
            @click="jumpToNextAlertDialog"
          >
            <span class="tg-alert-jump-bar__dot" aria-hidden="true" />
            <span v-if="store.waitingDialogs.length && store.reminderEnabled">
              Новых: <strong>{{ alertingDialogs.length }}</strong> · ждут до {{ store.waitingDialogs[0].waitMin }} мин
            </span>
            <span v-else>
              Новых сообщений: <strong>{{ alertingDialogs.length }}</strong> · Открыть →
            </span>
          </button>
          <button
            v-if="store.waitingDialogs.length && store.reminderEnabled"
            type="button"
            class="tg-alert-jump-bar__snooze"
            title="Отложить напоминания на 15 минут"
            @click="store.snoozeReminders(15); showToast('Напоминания отложены на 15 мин')"
          >
            +15м
          </button>
        </div>

        <!-- Поисковые результаты по всем сообщениям -->
        <div v-if="!isCollapsed && store.searchQuery.trim().length >= 2 && globalResults.length" class="tg-global-results">
          <div class="tg-global-results__head">Сообщения ({{ globalResults.length }})</div>
          <button
            v-for="res in globalResults"
            :key="`g-${res.peer_id}-${res.telegram_msg_id}`"
            type="button"
            class="tg-global-results__item"
            @click="jumpToGlobalResult(res)"
          >
            <div class="tg-global-results__top">
              <strong>{{ res.dialog_title || `ID ${res.peer_id}` }}</strong>
              <small>{{ formatShortTime(res.created_at) }}</small>
            </div>
            <span class="tg-global-results__text">{{ res.text }}</span>
          </button>
        </div>

        <!-- Список диалогов -->
        <div class="tg-dialog-list">
          <!-- Кнопка возврата из архива -->
          <button
            v-if="!isCollapsed && store.filter === 'archived'"
            type="button"
            class="tg-archive-row tg-archive-row--back"
            @click="selectSmartFilter('all')"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
            <strong>Назад к чатам</strong>
          </button>

          <!-- Свернутая строка «Архив» как в Telegram Web -->
          <button
            v-else-if="!isCollapsed && store.filter === 'all' && !store.searchQuery && store.archivedCount > 0"
            type="button"
            class="tg-archive-row"
            @click="selectSmartFilter('archived')"
          >
            <span class="tg-archive-ico">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="21 8 21 21 3 21 3 8" /><rect x="1" y="3" width="22" height="5" /><line x1="10" y1="12" x2="14" y2="12" /></svg>
            </span>
            <span class="tg-archive-body">
              <strong>Архивированные чаты</strong>
              <small>Нажмите, чтобы открыть архив</small>
            </span>
            <span class="tg-archive-badge">{{ store.archivedCount }}</span>
          </button>

          <div v-if="!store.accounts.length" class="tg-empty-left">
            <p>Нет подключённых аккаунтов Telegram</p>
            <button type="button" class="tg-btn-primary" @click="authModalOpen = true">
              Подключить по QR / SMS
            </button>
          </div>
          <div v-else-if="store.loadingDialogs && !store.dialogs.length" class="tg-skeleton-list" aria-label="Загрузка чатов">
            <div v-for="n in 6" :key="n" class="tg-skeleton-dialog">
              <div class="tg-skel tg-skel--av" />
              <div class="tg-skeleton-dialog__lines">
                <div class="tg-skel tg-skel--title" :style="{ width: `${55 + (n * 11) % 32}%` }" />
                <div class="tg-skel tg-skel--sub" :style="{ width: `${68 + (n * 13) % 24}%` }" />
              </div>
            </div>
          </div>
          <div v-else-if="!store.dialogs.length" class="tg-empty-left">
            <span>{{ hasActiveListFilters ? 'По выбранному фильтру чатов нет' : 'Чаты не найдены' }}</span>
            <button
              v-if="store.searchQuery.trim().length >= 3 && store.activeAccount?.connected"
              type="button"
              class="tg-btn-primary tg-empty-reset-btn"
              data-test="search-in-telegram-btn"
              :disabled="resolvingSearchQuery"
              @click="findSearchQueryInTelegram"
            >
              {{ resolvingSearchQuery ? 'Ищем в Telegram…' : `Найти «${store.searchQuery.trim()}» в Telegram` }}
            </button>
            <button
              v-if="hasActiveListFilters"
              type="button"
              class="tg-btn-ghost tg-empty-reset-btn"
              data-test="reset-chat-filters"
              @click="resetListFilters"
            >
              Сбросить фильтры
            </button>
          </div>

          <div
            v-for="dlg in store.dialogs"
            :key="`${dlg.account_id}:${dlg.peer_id}`"
            class="tg-dialog-item"
            :class="{
              active: dlg.peer_id === store.activePeerId && dlg.account_id === store.activeAccountId,
              'preview-active': isPreview && dlg.peer_id === displayedPeerId && dlg.account_id === store.activeAccountId,
              'tg-dialog-item--alert': isDialogAlerting(dlg),
              'tg-dialog-item--alert-fresh': isDialogFreshAlert(dlg),
            }"
            :data-peer-id="dlg.peer_id"
            :title="isCollapsed ? dlg.title : undefined"
            @mouseenter="onDialogRowMouseEnter(dlg)"
            @mouseleave="onDialogRowMouseLeave(dlg)"
            @click.stop="onDialogRowClick(dlg.peer_id)"
            @contextmenu.prevent="openDialogContextMenu($event, dlg)"
          >
            <div class="tg-avatar" :class="{ 'tg-avatar--alert': isDialogAlerting(dlg) }" :style="{ background: avatarBg(dlg.peer_id) }">
              <img
                v-if="dlg.has_photo !== false && !failedAvatars[`${dlg.account_id}:${dlg.peer_id}`]"
                :src="avatarUrl(dlg.account_id, dlg.peer_id)"
                :alt="dlg.title"
                class="tg-avatar__img"
                loading="lazy"
                @error="markAvatarFailed(dlg.account_id, dlg.peer_id)"
              />
              <span v-else>{{ initials(dlg.title) }}</span>
              <i v-if="dlg.online_status === 'online'" class="tg-online-dot" />
            </div>

            <div class="tg-dialog-content">
              <div class="tg-dialog-row1">
                <strong class="tg-dialog-title">
                  {{ dlg.title }}
                  <svg v-if="!isCollapsed && dlg.is_muted" class="tg-muted-ico" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" title="Звук отключён">
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    <path d="M18.63 13A17.89 17.89 0 0 1 18 8" />
                    <path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                </strong>
                <div v-if="isCollapsed && dlg.unread_count > 0" class="tg-dialog-right1">
                  <span class="tg-unread-pill" :class="{ 'tg-unread-pill--alert': isDialogAlerting(dlg) }">{{ dlg.unread_count > 99 ? '99+' : dlg.unread_count }}</span>
                </div>
                <div v-else-if="!isCollapsed" class="tg-dialog-right1">
                  <span
                    v-if="dlg.last_message_out && !dialogDraftText(dlg)"
                    class="tg-check-inline"
                    :class="{ read: (dlg.last_message_id || 0) <= dlg.last_read_outbox_max_id }"
                  >
                    <svg v-if="(dlg.last_message_id || 0) <= dlg.last_read_outbox_max_id" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 12 6 17 16 7" /><polyline points="9 12 14 17 23 7" /></svg>
                    <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                  </span>
                  <span class="tg-dialog-time">{{ formatShortTime(dlg.last_message_at) }}</span>
                </div>
              </div>

              <div v-if="!isCollapsed" class="tg-dialog-row2">
                <span class="tg-dialog-preview">
                  <template v-if="peerTypingLabel(dlg.account_id, dlg.peer_id)">
                    <em class="tg-typing-text tg-typing-inline">
                      <span class="tg-typing-dots tg-typing-dots--sm" aria-hidden="true"><i /><i /><i /></span>
                      {{ peerTypingLabel(dlg.account_id, dlg.peer_id) }}
                    </em>
                  </template>
                  <template v-else-if="dialogDraftText(dlg)">
                    <span class="tg-draft-prefix">Черновик:</span> {{ dialogDraftText(dlg) }}
                  </template>
                  <template v-else>
                    {{ previewText(dlg) }}
                  </template>
                </span>
                <div class="tg-dialog-right2">
                  <svg v-if="dlg.is_pinned && !dlg.unread_count" class="tg-pin-svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-label="Закреплён">
                    <path d="M16 3a1 1 0 0 1 .7.3l4 4a1 1 0 0 1 0 1.4l-2.3 2.3.7 4.2a1 1 0 0 1-.28.87l-1.5 1.5a1 1 0 0 1-1.42 0L12 13.66l-5.3 5.3a1 1 0 0 1-1.4-1.42l5.3-5.3-3.9-3.9a1 1 0 0 1 0-1.42l1.5-1.5a1 1 0 0 1 .87-.28l4.2.7L15.3 3.3A1 1 0 0 1 16 3z" />
                  </svg>
                  <span v-if="dlg.unread_count > 0" class="tg-unread-pill" :class="{ 'tg-unread-pill--alert': isDialogAlerting(dlg) }">{{ dlg.unread_count > 99 ? '99+' : dlg.unread_count }}</span>
                </div>
              </div>

              <div v-if="!isCollapsed && (dlg.active_order_number || dlg.tags.length || dlg.viewers?.length || dialogWaitMin(dlg) >= 5)" class="tg-dialog-meta">
                <span
                  v-if="dialogWaitMin(dlg) >= 5"
                  class="tg-mini-pill"
                  :class="dialogWaitMin(dlg) >= 20 ? 'tg-mini-pill--wait-red' : 'tg-mini-pill--wait-amber'"
                  title="Время ожидания ответа"
                >
                  {{ dialogWaitMin(dlg) }} мин
                </span>
                <span v-if="dlg.active_order_number" class="tg-mini-pill tg-mini-pill--order">
                  #{{ dlg.active_order_number }}
                </span>
                <span
                  v-for="tag in dlg.tags.slice(0, 2)"
                  :key="tag.id"
                  class="tg-mini-pill"
                  :style="{ background: `${tag.color}28`, color: tag.color }"
                >
                  {{ tag.name }}
                </span>
                <span v-if="dlg.viewers?.length" class="tg-mini-pill tg-mini-pill--viewer" title="Коллега сейчас в чате">
                  {{ dlg.viewers[0].name }}
                </span>
              </div>
            </div>
          </div>

          <!-- Пагинация списка диалогов: подгружаем по 30 штук по кнопке -->
          <div v-if="store.canLoadMoreDialogs" class="tg-load-more-wrap">
            <button
              type="button"
              class="tg-load-more-btn"
              :class="{ 'tg-load-more-btn--compact': isCollapsed }"
              data-test="load-more-dialogs-btn"
              :disabled="store.loadingMoreDialogs"
              :title="isCollapsed ? 'Загрузить ещё 30 чатов' : undefined"
              @click.stop="store.loadMoreDialogs()"
            >
              <template v-if="store.loadingMoreDialogs">
                {{ isCollapsed ? '…' : 'Загружаем ещё 30…' }}
              </template>
              <template v-else-if="isCollapsed">
                +30 чатов
              </template>
              <template v-else>
                <span>Загрузить ещё 30</span>
                <small v-if="remainingCachedDialogs > 0" class="tg-load-more-btn__meta">
                  ещё {{ remainingCachedDialogs }}
                </small>
              </template>
            </button>
          </div>
        </div>
      </aside>

      <!-- ЦЕНТРАЛЬНАЯ КОЛОНКА: переписка -->
      <section
        class="tg-center tg-wallpaper"
        :class="{
          'tg-mobile-hidden': mobileView !== 'chat',
          'tg-center--drop': isDraggingFile && !isPreview && !isCollapsed,
          'tg-center--preview': isPreview,
        }"
        :inert="isCollapsed"
        :aria-hidden="isCollapsed || undefined"
        @click="onCenterAreaClick"
        @dragover.prevent="!isPreview && !isCollapsed && (isDraggingFile = true)"
        @dragleave.self="isDraggingFile = false"
        @drop.prevent="!isPreview && !isCollapsed && onDropFile($event)"
      >
        <div v-if="isDraggingFile && displayedPeerId && !isPreview" class="tg-drop-overlay">
          <div class="tg-drop-card">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg>
            <strong>Отпустите файл, чтобы отправить</strong>
            <span>Фото, видео или документ (до 18 МБ)</span>
          </div>
        </div>
        <div v-if="!displayedPeerId" class="tg-center-empty">
          <div class="tg-empty-card">
            <div class="tg-empty-card__icon">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M22 2L11 13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
            </div>
            <h3>Выберите чат, чтобы начать общение</h3>
            <p v-if="store.activeAccount">
              <i class="tg-conn-dot" :class="{ ok: store.activeAccount.connected && store.sseConnected }" />
              <span>
                {{ store.activeAccount.label || (store.activeAccount.username ? `@${store.activeAccount.username}` : 'Telegram') }}
                · {{ store.activeAccount.connected && store.sseConnected ? 'В реальном времени' : 'Подключаемся…' }}
              </span>
            </p>
            <div v-if="!isPreview" class="tg-empty-card__actions">
              <button
                type="button"
                class="tg-btn-primary"
                @click="openNewChatModal"
              >
                Новый чат
              </button>
              <button
                v-if="store.dialogs.length"
                type="button"
                class="tg-btn-ghost"
                @click="onDialogRowClick(store.dialogs[0].peer_id)"
              >
                Открыть последний
              </button>
            </div>
            <div v-if="!isPreview" class="tg-empty-shortcuts">
              <span><kbd>Ctrl+K</kbd> Поиск</span>
              <span><kbd>Alt+U</kbd> Новые</span>
              <span><kbd>Alt+↑↓</kbd> Чаты</span>
              <span><kbd>↑</kbd> Правка</span>
            </div>
          </div>
        </div>

        <template v-else>
          <!-- Шапка чата -->
          <header class="tg-chat-header">
            <div class="tg-chat-header__left">
              <button v-if="!isPreview" type="button" class="tg-mobile-back tg-tool-btn" @click="mobileView = 'list'">
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
              <div class="tg-avatar tg-avatar--sm" :style="{ background: avatarBg(displayedPeerId) }" @click="!isPreview && toggleClientPanel()">
                <img
                  v-if="store.activeAccountId && !failedAvatars[`${store.activeAccountId}:${displayedPeerId}`]"
                  :src="avatarUrl(store.activeAccountId, displayedPeerId)"
                  :alt="displayedDialog?.title || ''"
                  class="tg-avatar__img"
                  @error="markAvatarFailed(store.activeAccountId, displayedPeerId)"
                />
                <span v-else>{{ initials(displayedDialog?.title || displayedPeerId) }}</span>
                <i v-if="displayedDialog?.online_status === 'online'" class="tg-online-dot" />
              </div>
              <div class="tg-chat-header__info" @click="!isPreview && toggleClientPanel()">
                <strong>{{ displayedDialog?.title || `ID ${displayedPeerId}` }}</strong>
                <span class="tg-chat-status">
                  <template v-if="isDisplayedPeerBlocked">
                    <span class="tg-status-blocked">заблокирован</span>
                  </template>
                  <template v-else-if="displayedPeerTyping">
                    <em class="tg-typing-text">{{ formatPeerTypingAction(displayedPeerTyping) }}</em>
                  </template>
                  <template v-else-if="displayedDialog?.online_status === 'online'">
                    <span class="tg-status-online">в сети</span>
                  </template>
                  <template v-else-if="displayedDialog?.online_status === 'recently'">
                    был(а) недавно
                  </template>
                  <template v-else-if="displayedDialog?.last_seen_at">
                    был(а) {{ formatShortTime(displayedDialog.last_seen_at) }}
                  </template>
                  <template v-else>
                    {{ displayedDialog?.username ? `@${displayedDialog.username}` : `ID ${displayedPeerId}` }}
                  </template>
                </span>
              </div>
            </div>

            <div class="tg-chat-header__right">
              <button
                v-if="!isPreview && headerActiveOrder"
                type="button"
                class="tg-header-order-pill"
                data-test="chat-header-order-pill"
                title="Активный заказ клиента — нажмите, чтобы открыть карточку"
                @click="toggleClientPanel"
              >
                <strong>#{{ headerActiveOrder.order_number }}</strong>
                <span v-if="headerActiveOrder.status">{{ orderStatusShort(headerActiveOrder.status) }}</span>
                <b v-if="headerActiveOrder.final_amount != null">{{ headerActiveOrder.final_amount }} BYN</b>
              </button>
              <span v-if="!isPreview && store.syncingActiveChat" class="tg-sync-pill" title="Синхронизация с Telegram">
                <span class="tg-sync-spinner" />
              </span>
              <span v-if="!isPreview && displayedPeerViewers.length" class="tg-presence-pill" title="Коллега сейчас просматривает этот чат">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" /><circle cx="12" cy="12" r="3" /></svg>
                {{ displayedPeerViewers.map((v) => v.name).join(', ') }}
              </span>
              <button
                v-if="!isPreview"
                type="button"
                class="tg-tool-btn"
                :class="{ active: inChatSearchOpen }"
                title="Поиск по чату"
                @click="inChatSearchOpen = !inChatSearchOpen"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <circle cx="11" cy="11" r="7" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </button>
              <button
                v-if="!compact && !isPreview && clientCardMode !== 'hidden'"
                type="button"
                class="tg-tool-btn"
                :class="{ active: effectiveClientPanelOpen }"
                title="Карточка клиента"
                data-test="toggle-client-panel"
                @click="toggleClientPanel"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="3" width="18" height="18" rx="3" />
                  <line x1="15" y1="3" x2="15" y2="21" />
                </svg>
              </button>
            </div>
          </header>

          <!-- Закреплённое сообщение в шапке чата (как в Telegram Web) -->
          <div v-if="displayedDialog?.pinned_msg_id" class="tg-pinned-bar">
            <button
              type="button"
              class="tg-pinned-bar__main"
              @click="!isPreview && scrollToMessage(displayedDialog.pinned_msg_id!)"
            >
              <span class="tg-pinned-bar__line" />
              <span class="tg-pinned-bar__body">
                <strong>Закреплённое сообщение</strong>
                <small>{{ displayedDialog.pinned_msg_text || `Сообщение #${displayedDialog.pinned_msg_id}` }}</small>
              </span>
            </button>
            <button
              v-if="!isPreview"
              type="button"
              class="tg-pinned-bar__unpin"
              title="Открепить сообщение"
              @click="unpinActiveMessage"
            >
              ✕
            </button>
          </div>

          <!-- Поиск внутри чата -->
          <div v-if="!isPreview && inChatSearchOpen" class="tg-inchat-search">
            <input
              v-model="inChatQuery"
              type="search"
              placeholder="Найти сообщение в этом чате…"
              @keyup.enter="runInChatSearch"
            />
            <input
              v-model="inChatDate"
              type="date"
              class="tg-inchat-date"
              title="Перейти к дате"
              @change="jumpToDate"
            />
            <button type="button" class="tg-mini-btn" @click="runInChatSearch">Найти</button>
            <button type="button" class="tg-mini-btn" @click="closeInChatSearch">✕</button>
          </div>

          <div v-if="inChatResults.length" class="tg-inchat-results">
            <button
              v-for="res in inChatResults"
              :key="res.telegram_msg_id"
              type="button"
              @click="scrollToMessage(res.telegram_msg_id)"
            >
              <span>{{ res.text }}</span>
              <small>{{ formatShortTime(res.created_at) }}</small>
            </button>
          </div>

          <!-- Лента сообщений (центрированная колонка 728px как в Telegram Web) -->
          <div ref="feedEl" class="tg-feed" @scroll="onFeedScroll">
            <div class="tg-feed-inner">
              <!-- Скелетон-лента при первом открытии некэшированного чата -->
              <div v-if="isDisplayedLoading && !displayedMessages.length" class="tg-skeleton-feed" aria-label="Загрузка сообщений">
                <div class="tg-skel-bubble tg-skel-bubble--in" style="width: 54%" />
                <div class="tg-skel-bubble tg-skel-bubble--in" style="width: 38%" />
                <div class="tg-skel-bubble tg-skel-bubble--out" style="width: 48%" />
                <div class="tg-skel-bubble tg-skel-bubble--in" style="width: 62%" />
                <div class="tg-skel-bubble tg-skel-bubble--out" style="width: 34%" />
              </div>

              <div v-if="!isPreview && canLoadOlderDisplayed" class="tg-load-older">
                <button type="button" :disabled="store.loadingMessages" @click="loadOlderMessages">
                  {{ store.loadingMessages ? 'Загружаем…' : '↑ Загрузить ранние сообщения' }}
                </button>
              </div>

              <template v-for="entry in feedItems" :key="entry.key">
                <!-- Плашка даты (Сегодня / Вчера / 21 декабря) -->
                <div v-if="entry.type === 'date'" class="tg-date-divider">
                  <span>{{ entry.label }}</span>
                </div>

                <!-- Разделитель «Непрочитанные сообщения» -->
                <div v-else-if="entry.type === 'unread'" class="tg-unread-divider">
                  <span>Непрочитанные сообщения</span>
                </div>

                <!-- Альбом из нескольких фото подряд -->
                <div
                  v-else-if="entry.type === 'album'"
                  class="tg-msg-row"
                  :class="{ 'tg-msg-row--out': entry.direction === 'out' }"
                >
                  <div class="tg-bubble tg-bubble--album" :class="entry.direction === 'out' ? 'tg-bubble--out tg-bubble--tail' : 'tg-bubble--in tg-bubble--tail'">
                    <div class="tg-album-grid" :class="{ 'tg-album-grid--2': entry.msgs.length === 2, 'tg-album-grid--many': entry.msgs.length >= 3 }">
                      <img
                        v-for="p in entry.msgs"
                        :key="p.telegram_msg_id"
                        :data-msg-id="p.telegram_msg_id"
                        :src="mediaUrl(p)"
                        alt="Фото"
                        class="tg-album-img"
                        loading="lazy"
                        @click="!isPreview && openLightboxForMsg(p)"
                      />
                    </div>
                    <div v-if="entry.msgs[entry.msgs.length - 1]?.text" class="tg-msg-text-wrap tg-album-caption">
                      <span class="tg-msg-text" v-html="formatMessageHtml(entry.msgs[entry.msgs.length - 1])" />
                    </div>
                    <div class="tg-msg-foot">
                      <span>{{ formatClock(entry.msgs[entry.msgs.length - 1].created_at) }}</span>
                      <span v-if="entry.direction === 'out'" class="tg-check">
                        {{ entry.msgs[entry.msgs.length - 1].telegram_msg_id <= (displayedDialog?.last_read_outbox_max_id || 0) ? '✓✓' : '✓' }}
                      </span>
                    </div>
                  </div>
                </div>

                <!-- Сообщение -->
                <div
                  v-else
                  :data-msg-id="entry.msg.telegram_msg_id"
                  class="tg-msg-row"
                  :class="{
                    'tg-msg-row--out': entry.msg.direction === 'out',
                    'tg-msg-row--highlight': highlightedMsgId === entry.msg.telegram_msg_id,
                    'tg-msg-row--grouped': entry.grouped,
                    'tg-msg-row--selectable': selectMode,
                    'tg-msg-row--selected': selectedMsgIds.includes(entry.msg.telegram_msg_id),
                  }"
                  @click="selectMode && toggleSelectMsg(entry.msg.telegram_msg_id)"
                >
                  <button
                    v-if="selectMode"
                    type="button"
                    class="tg-select-check"
                    :class="{ checked: selectedMsgIds.includes(entry.msg.telegram_msg_id) }"
                    aria-label="Выбрать сообщение"
                  >
                    <svg v-if="selectedMsgIds.includes(entry.msg.telegram_msg_id)" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                  </button>
                  <div
                    class="tg-bubble"
                    :class="[
                      entry.msg.direction === 'out' ? 'tg-bubble--out' : 'tg-bubble--in',
                      entry.isLastInGroup ? 'tg-bubble--tail' : '',
                      entry.msg.media_type === 'sticker' ? 'tg-bubble--sticker' : '',
                    ]"
                    @dblclick="!isPreview && startReply(entry.msg)"
                    @contextmenu="!isPreview && ($event.preventDefault(), openMsgContextMenu($event, entry.msg))"
                  >
                    <!-- Быстрая hover-панель действий над сообщением (как в Telegram Desktop) -->
                    <div
                      v-if="!isPreview && !selectMode && entry.msg.telegram_msg_id > 0"
                      class="tg-msg-actions"
                      @click.stop
                    >
                      <button type="button" title="👍" @click="store.reactToMessage(entry.msg.telegram_msg_id, '👍')">👍</button>
                      <button type="button" title="❤️" @click="store.reactToMessage(entry.msg.telegram_msg_id, '❤️')">❤️</button>
                      <button type="button" title="🔥" @click="store.reactToMessage(entry.msg.telegram_msg_id, '🔥')">🔥</button>
                      <span class="tg-msg-actions__sep" />
                      <button type="button" title="Ответить (двойной клик)" @click="startReply(entry.msg)">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 17 4 12 9 7" /><path d="M20 18v-2a4 4 0 0 0-4-4H4" /></svg>
                      </button>
                      <button
                        v-if="entry.msg.direction === 'out' && entry.msg.text"
                        type="button"
                        title="Редактировать"
                        @click="startEdit(entry.msg)"
                      >
                        <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                      </button>
                      <button type="button" title="Ещё действия" @click="openMsgContextMenu($event, entry.msg)">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
                      </button>
                    </div>

                    <!-- Цитата ответа (Reply) -->
                    <button
                      v-if="entry.msg.reply_to_msg_id"
                      type="button"
                      class="tg-reply-quote"
                      @click="scrollToMessage(entry.msg.reply_to_msg_id)"
                    >
                      {{ replyPreview(entry.msg.reply_to_msg_id) }}
                    </button>

                    <!-- Медиа: Фото (с резервом пропорций, размытым превью Telegram, спиннером и авто-доскроллом) -->
                    <div
                      v-if="entry.msg.media_type === 'photo'"
                      class="tg-photo-frame"
                      :class="{
                        'tg-photo-frame--loaded': isPhotoLoaded(entry.msg),
                        'tg-photo-frame--error': Boolean(failedPhotos[photoKey(entry.msg)]),
                      }"
                      :style="photoFrameStyle(entry.msg)"
                      @click="!isPreview && !failedPhotos[photoKey(entry.msg)] && openLightboxForMsg(entry.msg)"
                    >
                      <img
                        v-if="entry.msg.media_meta?.thumb && !isPhotoLoaded(entry.msg)"
                        :src="entry.msg.media_meta.thumb"
                        alt=""
                        aria-hidden="true"
                        class="tg-photo-thumb"
                      />
                      <img
                        v-if="!failedPhotos[photoKey(entry.msg)]"
                        :src="photoSrc(entry.msg)"
                        alt="Фото"
                        class="tg-msg-photo"
                        :class="{ loaded: isPhotoLoaded(entry.msg) }"
                        :loading="isRecentMessage(entry.msg) ? 'eager' : 'lazy'"
                        @load="onPhotoLoaded(entry.msg)"
                        @error="onPhotoError(entry.msg)"
                      />
                      <div
                        v-if="!isPhotoLoaded(entry.msg) && !failedPhotos[photoKey(entry.msg)]"
                        class="tg-photo-loader"
                        aria-label="Загрузка фото"
                      >
                        <span class="tg-photo-spinner" />
                      </div>
                      <div v-else-if="entry.msg.send_state === 'sending'" class="tg-photo-loader" aria-label="Отправка фото">
                        <span class="tg-photo-spinner" />
                      </div>
                      <div v-else-if="entry.msg.send_state === 'error'" class="tg-photo-retry" @click.stop>
                        <span>! Не удалось отправить</span>
                        <small>Попробуйте отправить файл ещё раз</small>
                      </div>
                      <button
                        v-if="failedPhotos[photoKey(entry.msg)]"
                        type="button"
                        class="tg-photo-retry"
                        @click.stop="retryPhotoLoad(entry.msg)"
                      >
                        <span>↻ Не удалось загрузить</span>
                        <small>Нажмите, чтобы повторить</small>
                      </button>
                    </div>

                    <!-- Медиа: Голосовое -->
                    <VoiceMessagePlayer
                      v-else-if="entry.msg.media_type === 'voice'"
                      :src="mediaUrl(entry.msg)"
                      :duration="entry.msg.media_meta?.duration"
                      :waveform="entry.msg.media_meta?.waveform"
                      :outgoing="entry.msg.direction === 'out'"
                    />

                    <!-- Медиа: Стикер -->
                    <img
                      v-else-if="entry.msg.media_type === 'sticker' && !entry.msg.media_meta?.isVideo"
                      :src="mediaUrl(entry.msg)"
                      :alt="entry.msg.media_meta?.alt || 'Стикер'"
                      class="tg-msg-sticker"
                      loading="lazy"
                    />
                    <video
                      v-else-if="entry.msg.media_type === 'sticker' || entry.msg.media_type === 'gif' || entry.msg.media_type === 'video_note'"
                      :src="mediaUrl(entry.msg)"
                      class="tg-msg-gif"
                      autoplay
                      loop
                      muted
                      playsinline
                    />

                    <!-- Медиа: Видео -->
                    <video
                      v-else-if="entry.msg.media_type === 'video'"
                      :src="mediaUrl(entry.msg)"
                      class="tg-msg-video"
                      controls
                      preload="metadata"
                      playsinline
                    />

                    <!-- Медиа: Документ -->
                    <a
                      v-else-if="entry.msg.media_type === 'document'"
                      :href="mediaUrl(entry.msg)"
                      target="_blank"
                      rel="noopener"
                      class="tg-msg-doc"
                    >
                      <span class="tg-msg-doc__ico">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>
                      </span>
                      <span class="tg-msg-doc__meta">
                        <strong>{{ entry.msg.media_meta?.fileName || 'Файл' }}</strong>
                        <small v-if="entry.msg.media_meta?.size">{{ formatBytes(entry.msg.media_meta.size) }}</small>
                      </span>
                    </a>

                    <!-- Текст сообщения с форматированием Telegram и Premium Emoji -->
                    <div v-if="entry.msg.text" class="tg-msg-text-wrap" @click="onMessageContentClick">
                      <span class="tg-msg-text" v-html="formatMessageHtml(entry.msg)" />
                      <span class="tg-msg-meta-inline">
                        <span v-if="entry.msg.is_edited" class="tg-edited">изм.</span>
                        <span>{{ formatClock(entry.msg.created_at) }}</span>
                        <template v-if="entry.msg.direction === 'out'">
                          <span v-if="entry.msg.send_state === 'sending'" class="tg-send-clock" title="Отправляется…">
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15 14" /></svg>
                          </span>
                          <button
                            v-else-if="entry.msg.send_state === 'error'"
                            type="button"
                            class="tg-send-err"
                            title="Не отправлено. Нажмите, чтобы повторить"
                            @click.stop="store.retryFailedMessage(entry.msg)"
                          >
                            !
                          </button>
                          <span
                            v-else-if="entry.msg.telegram_msg_id > 0"
                            class="tg-check"
                            :class="{ read: entry.msg.telegram_msg_id <= (displayedDialog?.last_read_outbox_max_id || 0) }"
                            :title="entry.msg.telegram_msg_id <= (displayedDialog?.last_read_outbox_max_id || 0) ? 'Прочитано' : 'Отправлено'"
                          >
                            <svg v-if="entry.msg.telegram_msg_id <= (displayedDialog?.last_read_outbox_max_id || 0)" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 12 6 17 16 7" /><polyline points="9 12 14 17 23 7" /></svg>
                            <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                          </span>
                        </template>
                      </span>
                    </div>

                    <!-- Время для медиа без текста -->
                    <div v-else class="tg-msg-foot">
                      <span v-if="entry.msg.is_edited" class="tg-edited">изм.</span>
                      <span>{{ formatClock(entry.msg.created_at) }}</span>
                      <template v-if="entry.msg.direction === 'out'">
                        <span v-if="entry.msg.send_state === 'sending'" class="tg-send-clock" title="Отправляется…">
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15 14" /></svg>
                        </span>
                        <span
                          v-else-if="entry.msg.send_state === 'error'"
                          class="tg-send-err"
                          title="Не отправлено"
                        >
                          !
                        </span>
                        <span
                          v-else-if="entry.msg.telegram_msg_id > 0"
                          class="tg-check"
                          :class="{ read: entry.msg.telegram_msg_id <= (displayedDialog?.last_read_outbox_max_id || 0) }"
                          :title="entry.msg.telegram_msg_id <= (displayedDialog?.last_read_outbox_max_id || 0) ? 'Прочитано' : 'Отправлено'"
                        >
                          <svg v-if="entry.msg.telegram_msg_id <= (displayedDialog?.last_read_outbox_max_id || 0)" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 12 6 17 16 7" /><polyline points="9 12 14 17 23 7" /></svg>
                          <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                        </span>
                      </template>
                    </div>

                    <!-- Реакции -->
                    <div v-if="entry.msg.reactions?.length" class="tg-reactions">
                      <button
                        v-for="(r, idx) in entry.msg.reactions"
                        :key="idx"
                        type="button"
                        class="tg-reaction-pill"
                        :class="{ chosen: r.chosen }"
                        @click="!isPreview && store.reactToMessage(entry.msg.telegram_msg_id, r.chosen ? '' : (r.emoticon || '👍'))"
                      >
                        {{ r.emoticon || '✨' }} <span>{{ r.count }}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </template>

              <!-- Индикатор набора текста собеседником внизу ленты -->
              <div v-if="displayedPeerTyping" class="tg-msg-row tg-msg-row--in tg-typing-row">
                <div class="tg-bubble tg-bubble--in tg-typing-bubble">
                  <span class="tg-typing-dots" aria-hidden="true"><i /><i /><i /></span>
                  <span class="tg-typing-bubble-label">{{ formatPeerTypingAction(displayedPeerTyping) }}</span>
                </div>
              </div>
            </div>

            <!-- Плавающая кнопка «Вниз ↓» с бейджем новых сообщений -->
            <button
              v-if="showScrollDownBtn && !isPreview"
              type="button"
              class="tg-scroll-down-btn"
              title="Вниз к новым сообщениям"
              @click="scrollToBottom(true)"
            >
              <span v-if="pendingScrollUnread > 0" class="tg-scroll-down-badge">
                {{ pendingScrollUnread > 99 ? '99+' : pendingScrollUnread }}
              </span>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
          </div>

          <!-- В режиме preview (hover) — компактная неразрушающая подсказка вместо ввода -->
          <div v-if="isPreview" class="tg-preview-hint-bar" data-test="preview-open-hint">
            <span>Просмотр переписки · Кликните, чтобы открыть чат и карточку клиента</span>
          </div>

          <!-- Нижний плавающий блок ввода (капсула + круглая кнопка микрофона/отправки, как в Telegram Web) -->
          <div v-else class="tg-bottom-wrap">
            <div class="tg-bottom-inner">
              <!-- Автодополнение по /команде (с навигацией ↑↓ / Enter / Tab) -->
              <div v-if="slashSuggestions.length" class="tg-slash-menu">
                <button
                  v-for="(s, idx) in slashSuggestions"
                  :key="s.key"
                  type="button"
                  :class="{ active: idx === slashSelectedIndex }"
                  @mouseenter="slashSelectedIndex = idx"
                  @click="applySlashSuggestion(s)"
                >
                  <strong>/{{ s.shortcut }}</strong>
                  <span>{{ s.preview }}</span>
                </button>
              </div>

              <!-- Пикер эмодзи / Premium Emoji / стикеров / GIF -->
              <div v-if="pickerOpen" class="tg-picker">
                <div class="tg-picker__tabs">
                  <button type="button" :class="{ active: pickerTab === 'emoji' }" @click="pickerTab = 'emoji'">Эмодзи</button>
                  <button type="button" :class="{ active: pickerTab === 'premium' }" @click="openPremiumEmojiTab">Premium</button>
                  <button type="button" :class="{ active: pickerTab === 'stickers' }" @click="openStickersTab">Стикеры</button>
                  <button type="button" :class="{ active: pickerTab === 'gifs' }" @click="openGifsTab">GIF</button>
                </div>
                <div v-if="pickerTab === 'emoji'" class="tg-picker__emojis">
                  <button
                    v-for="e in quickEmojis"
                    :key="e"
                    type="button"
                    @click="draftText += e"
                  >
                    {{ e }}
                  </button>
                </div>
                <div v-else-if="pickerTab === 'premium'" class="tg-picker__docs">
                  <template v-for="set in customEmojiSets" :key="set.id">
                    <div class="tg-picker__set-title">{{ set.title }}</div>
                    <div class="tg-picker__set-grid">
                      <button
                        v-for="em in set.emojis"
                        :key="em.id"
                        type="button"
                        class="tg-picker__premium-btn"
                        :title="em.alt || 'Premium Emoji'"
                        @click="draftText += (em.alt || '✨')"
                      >
                        <video
                          v-if="em.mime_type === 'video/webm'"
                          :src="customEmojiUrl(em.id)"
                          class="tg-picker__premium-img"
                          autoplay
                          loop
                          muted
                          playsinline
                        />
                        <img
                          v-else
                          :src="customEmojiUrl(em.id)"
                          :alt="em.alt || '✨'"
                          class="tg-picker__premium-img"
                          loading="lazy"
                        />
                      </button>
                    </div>
                  </template>
                  <p v-if="!customEmojiSets.length" class="tg-picker__empty">Загрузка Premium Emoji или наборов нет…</p>
                </div>
                <div v-else-if="pickerTab === 'stickers'" class="tg-picker__docs">
                  <template v-for="set in stickerSets" :key="set.id">
                    <div class="tg-picker__set-title">{{ set.title }}</div>
                    <div class="tg-picker__set-grid">
                      <button
                        v-for="st in set.stickers"
                        :key="st.id"
                        type="button"
                        class="tg-picker__sticker-btn"
                        :title="st.alt || 'Стикер'"
                        @click="sendStickerOrGif(st)"
                      >
                        <img
                          v-if="st.mime_type !== 'video/webm' && !failedThumbs[st.id]"
                          :src="docThumbUrl(st)"
                          :alt="st.alt || '🧩'"
                          class="tg-picker__thumb"
                          loading="lazy"
                          @error="failedThumbs[st.id] = true"
                        />
                        <video
                          v-else-if="st.mime_type === 'video/webm' && !failedThumbs[st.id]"
                          :src="docThumbUrl(st)"
                          class="tg-picker__thumb"
                          autoplay
                          loop
                          muted
                          playsinline
                          @error="failedThumbs[st.id] = true"
                        />
                        <span v-else>{{ st.alt || '🧩' }}</span>
                      </button>
                    </div>
                  </template>
                  <p v-if="!stickerSets.length" class="tg-picker__empty">Стикеры не загружены</p>
                </div>
                <div v-else class="tg-picker__docs">
                  <div class="tg-picker__gif-grid">
                    <button
                      v-for="(g, i) in savedGifs"
                      :key="g.id"
                      type="button"
                      class="tg-picker__gif-btn"
                      @click="sendStickerOrGif(g)"
                    >
                      <video
                        v-if="!failedThumbs[g.id]"
                        :src="docThumbUrl(g)"
                        class="tg-picker__gif-vid"
                        autoplay
                        loop
                        muted
                        playsinline
                        @error="failedThumbs[g.id] = true"
                      />
                      <span v-else>GIF #{{ i + 1 }}</span>
                    </button>
                  </div>
                  <p v-if="!savedGifs.length" class="tg-picker__empty">Нет сохранённых GIF</p>
                </div>
              </div>

              <!-- Нативная полоса «РАЗБЛОКИРОВАТЬ» 1-в-1 как в Telegram Web (писать нельзя) -->
              <button
                v-if="isActivePeerBlocked"
                type="button"
                class="tg-unblock-bar"
                @click="unblockActivePeer"
              >
                РАЗБЛОКИРОВАТЬ
              </button>

              <!-- Панель действий мультивыбора (вместо поля ввода) -->
              <div v-else-if="selectMode" class="tg-select-bar">
                <button type="button" class="tg-select-bar__cancel" @click="exitSelectMode">Отмена</button>
                <strong class="tg-select-bar__count">Выбрано: {{ selectedMsgIds.length }}</strong>
                <div class="tg-select-bar__actions">
                  <button
                    type="button"
                    class="tg-select-bar__btn"
                    :disabled="!selectedMsgIds.length"
                    @click="openBatchForward"
                  >
                    Переслать
                  </button>
                  <button
                    type="button"
                    class="tg-select-bar__btn tg-select-bar__btn--danger"
                    :disabled="!selectedMsgIds.length"
                    @click="confirmBatchDelete"
                  >
                    Удалить
                  </button>
                </div>
              </div>

              <!-- Плавающая строка ввода + круглая кнопка -->
              <div v-else class="tg-composer-row">
                <div class="tg-composer-pill">
                  <!-- Превью Reply / Edit внутри капсулы -->
                  <div v-if="replyingTo || editingMsg" class="tg-reply-bar">
                    <div class="tg-reply-bar__line" />
                    <div class="tg-reply-bar__body">
                      <strong>{{ editingMsg ? 'Редактирование' : 'Ответ на сообщение' }}</strong>
                      <p>{{ (editingMsg || replyingTo)?.text || '[Медиа]' }}</p>
                    </div>
                    <button type="button" class="tg-reply-bar__close" @click="cancelReplyOrEdit">✕</button>
                  </div>

                  <!-- Превью прикреплённого фото / файла / видео -->
                  <div v-if="pendingAttachment" class="tg-photo-preview">
                    <img v-if="pendingAttachment.isImage" :src="pendingAttachment.dataUrl" alt="Превью" />
                    <span v-else class="tg-file-ico">{{ pendingAttachment.isVideo ? '🎬' : '📄' }}</span>
                    <div class="tg-file-meta">
                      <strong>{{ pendingAttachment.name }}</strong>
                      <small v-if="pendingAttachment.size">{{ formatBytes(pendingAttachment.size) }}</small>
                    </div>
                    <button type="button" @click="pendingAttachment = null">✕</button>
                  </div>

                  <!-- Мини-панель форматирования (показывается по кнопке Aa) -->
                  <div v-if="formatBarOpen" class="tg-format-bar">
                    <button type="button" title="Жирный (**текст**)" @click="wrapSelection('**', '**')"><b>B</b></button>
                    <button type="button" title="Курсив (__текст__)" @click="wrapSelection('__', '__')"><i>I</i></button>
                    <button type="button" title="Зачёркнутый (~~текст~~)" @click="wrapSelection('~~', '~~')"><s>S</s></button>
                    <button type="button" title="Моноширинный (`код`)" @click="wrapSelection('`', '`')">&lt;/&gt;</button>
                    <button type="button" title="Спойлер (||текст||)" @click="wrapSelection('||', '||')">||</button>
                    <button type="button" title="Цитата (> текст)" @click="wrapSelection('> ', '')">❝</button>
                  </div>

                  <div class="tg-composer-line">
                    <label class="tg-composer-ico" title="Прикрепить фото, видео или файл (или Ctrl+V)">
                      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                      </svg>
                      <input type="file" hidden @change="onFileSelect" />
                    </label>

                    <template v-if="recordingVoice">
                      <div class="tg-voice-rec">
                        <span class="tg-rec-dot" />
                        <strong>Запись: {{ recordingSec }}с</strong>
                        <button type="button" class="tg-mini-btn" @click="cancelVoiceRecording">Отмена</button>
                      </div>
                    </template>

                    <textarea
                      v-else
                      ref="inputEl"
                      v-model="draftText"
                      rows="1"
                      class="tg-input"
                      placeholder="Сообщение"
                      @input="onInputChange"
                      @paste="onPaste"
                      @keydown="onComposerKeydown"
                    />

                    <button
                      type="button"
                      class="tg-composer-ico tg-composer-ico--text"
                      :class="{ active: formatBarOpen }"
                      title="Форматирование текста (жирный, курсив, спойлер, цитата)"
                      @click="formatBarOpen = !formatBarOpen"
                    >
                      Aa
                    </button>

                    <button
                      type="button"
                      class="tg-composer-ico"
                      :class="{ active: pickerOpen }"
                      title="Эмодзи, стикеры, GIF"
                      @click="pickerOpen = !pickerOpen"
                    >
                      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <path d="M8 14s1.5 2 4 2 4-2 4-2" />
                        <line x1="9" y1="9" x2="9.01" y2="9" />
                        <line x1="15" y1="9" x2="15.01" y2="9" />
                      </svg>
                    </button>

                    <button
                      v-if="compact"
                      type="button"
                      class="tg-composer-ico"
                      :class="{ active: showQuickReplies }"
                      title="Быстрые ответы Telegram Business и CRM"
                      @click="showQuickReplies = !showQuickReplies"
                    >
                      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                      </svg>
                    </button>
                  </div>
                </div>

                <!-- Отдельная круглая кнопка Telegram Web (Микрофон / Отправить) -->
                <button
                  v-if="recordingVoice"
                  type="button"
                  class="tg-fab-btn tg-fab-btn--rec"
                  title="Отправить голосовое"
                  @click="stopAndSendVoice"
                >
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                  </svg>
                </button>
                <button
                  v-else-if="!draftText.trim() && !pendingAttachment && !editingMsg"
                  type="button"
                  class="tg-fab-btn"
                  title="Записать голосовое сообщение"
                  @click="startVoiceRecording"
                >
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" y1="19" x2="12" y2="23" />
                    <line x1="8" y1="23" x2="16" y2="23" />
                  </svg>
                </button>
                <button
                  v-else
                  type="button"
                  class="tg-fab-btn"
                  :disabled="sending"
                  :title="editingMsg ? 'Сохранить' : 'Отправить'"
                  @click="submitMessage"
                >
                  <svg v-if="editingMsg" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  <svg v-else width="21" height="21" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                  </svg>
                </button>
              </div>

              <!-- В полном режиме быстрые ответы живут в карточке клиента справа; под чатом оставляем только для компактного drawer без правой колонки -->
              <QuickRepliesBar
                v-if="compact && showQuickReplies"
                @select-business="onSelectBusinessReply"
                @select-crm="onSelectCrmReply"
              />
            </div>
          </div>
        </template>

        <div
          v-if="isExpanded && !compact && clientCardMode === 'drawer' && effectiveClientPanelOpen"
          class="tg-client-drawer-backdrop"
          data-test="client-card-drawer-backdrop"
          @click.self="closeClientPanel"
        >
          <div class="tg-client-drawer-wrap" data-test="client-card-drawer" @click.stop>
            <ClientContextPanel
              :closable="true"
              @close="closeClientPanel"
              @open-profile="openFullCustomerHub"
              @create-order="openNativeCreateOrder"
              @open-cashback="openNativeCashbackModal"
              @select-business="onSelectBusinessReplyFromPanel"
              @select-crm="onSelectCrmReplyFromPanel"
              @qr-modal-open-change="qrTemplateModalOpen = $event"
            />
          </div>
        </div>
      </section>

      <!-- ПРАВАЯ КОЛОНКА: Карточка клиента (inline на широком экране) -->
      <ClientContextPanel
        v-if="!isCollapsed && !isPreview && !compact && effectiveClientPanelOpen && clientCardMode === 'inline'"
        :class="{ 'tg-mobile-hidden': mobileView !== 'client' }"
        :inert="isCollapsed || undefined"
        :closable="true"
        @close="closeClientPanel"
        @open-profile="openFullCustomerHub"
        @create-order="openNativeCreateOrder"
        @open-cashback="openNativeCashbackModal"
        @select-business="onSelectBusinessReplyFromPanel"
        @select-crm="onSelectCrmReplyFromPanel"
        @qr-modal-open-change="qrTemplateModalOpen = $event"
      />
    </div>

    <Teleport to="body">
      <div class="tg-crm" :data-theme="store.theme" data-chats-portal="true">
        <!-- Нативное контекстное меню сообщения (правый клик) -->
        <div
          v-if="msgCtxMenu"
          class="tg-ctx-menu"
          :style="{ left: `${msgCtxMenu.x}px`, top: `${msgCtxMenu.y}px` }"
          @click.stop
        >
      <div class="tg-ctx-reactions">
        <button
          v-for="emo in ['👍', '❤️', '🔥', '😂', '😮', '😢', '🙏']"
          :key="emo"
          type="button"
          @click="reactFromCtx(emo)"
        >
          {{ emo }}
        </button>
      </div>
      <div class="tg-ctx-sep" />
      <button type="button" class="tg-ctx-item" @click="startReply(msgCtxMenu.msg); msgCtxMenu = null">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 17 4 12 9 7" /><path d="M20 18v-2a4 4 0 0 0-4-4H4" /></svg>
        <span>Ответить</span>
      </button>
      <button type="button" class="tg-ctx-item" @click="openForwardModal(msgCtxMenu.msg); msgCtxMenu = null">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 17 20 12 15 7" /><path d="M4 18v-2a4 4 0 0 1 4-4h12" /></svg>
        <span>Переслать</span>
      </button>
      <button type="button" class="tg-ctx-item" @click="togglePinMsgFromCtx(msgCtxMenu.msg)">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5" /><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" /></svg>
        <span>{{ store.activeDialog?.pinned_msg_id === msgCtxMenu.msg.telegram_msg_id ? 'Открепить' : 'Закрепить' }}</span>
      </button>
      <button type="button" class="tg-ctx-item" @click="enterSelectModeWith(msgCtxMenu.msg.telegram_msg_id)">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
        <span>Выбрать</span>
      </button>
      <button v-if="msgCtxMenu.msg.text" type="button" class="tg-ctx-item" @click="copyMessageText(msgCtxMenu.msg)">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
        <span>Копировать текст</span>
      </button>
      <button
        v-if="msgCtxMenu.msg.direction === 'out' && msgCtxMenu.msg.text"
        type="button"
        class="tg-ctx-item"
        @click="startEdit(msgCtxMenu.msg); msgCtxMenu = null"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
        <span>Редактировать</span>
      </button>
      <button
        v-if="msgCtxMenu.msg.direction === 'out'"
        type="button"
        class="tg-ctx-item tg-ctx-item--danger"
        @click="confirmDeleteMessage(msgCtxMenu.msg.telegram_msg_id); msgCtxMenu = null"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /></svg>
        <span>Удалить</span>
      </button>
    </div>

    <!-- Нативное контекстное меню диалога (правый клик в левой колонке) -->
    <div
      v-if="dialogCtxMenu"
      class="tg-ctx-menu"
      :style="{ left: `${dialogCtxMenu.x}px`, top: `${dialogCtxMenu.y}px` }"
      @click.stop
    >
      <button
        v-if="dialogCtxMenu.dlg.unread_count > 0 || store.hasChatAlert(dialogCtxMenu.dlg.account_id, dialogCtxMenu.dlg.peer_id)"
        type="button"
        class="tg-ctx-item"
        data-test="ctx-mark-read"
        @click="markDialogReadFromCtx"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 12 6 17 16 7" /><polyline points="9 12 14 17 23 7" /></svg>
        <span>Отметить прочитанным</span>
      </button>
      <button type="button" class="tg-ctx-item" @click="togglePinFromCtx">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5" /><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" /></svg>
        <span>{{ dialogCtxMenu.dlg.is_pinned ? 'Открепить чат' : 'Закрепить чат' }}</span>
      </button>
      <button type="button" class="tg-ctx-item" @click="toggleMuteFromCtx">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>
        <span>{{ dialogCtxMenu.dlg.is_muted ? 'Включить уведомления' : 'Отключить уведомления' }}</span>
      </button>
      <button type="button" class="tg-ctx-item" @click="toggleArchiveFromCtx">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="21 8 21 21 3 21 3 8" /><rect x="1" y="3" width="22" height="5" /><line x1="10" y1="12" x2="14" y2="12" /></svg>
        <span>{{ dialogCtxMenu.dlg.is_archived ? 'Вернуть из архива' : 'В архив' }}</span>
      </button>
      <div class="tg-ctx-sep" />
      <button type="button" class="tg-ctx-item" :class="dialogCtxMenu.dlg.is_tg_blocked ? '' : 'tg-ctx-item--danger'" @click="blockFromCtx">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><line x1="4.93" y1="4.93" x2="19.07" y2="19.07" /></svg>
        <span>{{ dialogCtxMenu.dlg.is_tg_blocked ? 'Разблокировать в Telegram' : 'Заблокировать в Telegram (+ CRM)' }}</span>
      </button>
      <button type="button" class="tg-ctx-item tg-ctx-item--danger" @click="openDeleteDialogModal(dialogCtxMenu.dlg)">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /></svg>
        <span>Удалить диалог</span>
      </button>
    </div>

    <!-- Модалка удаления всего диалога (как в Telegram: у себя / у обоих) -->
    <div v-if="deletingDialog" class="tg-fwd-backdrop" @click.self="deletingDialog = null">
      <div class="tg-fwd-modal" style="max-width: 380px; padding: 18px;">
        <h4 style="margin: 0 0 8px; font-size: 16px;">Удалить чат «{{ deletingDialog.title }}»?</h4>
        <p style="margin: 0 0 14px; font-size: 13px; color: var(--tg-ink-secondary);">
          Выберите, удалить ли всю переписку только для вас или для обоих собеседников в Telegram.
        </p>
        <div style="display: flex; flex-direction: column; gap: 8px;">
          <button type="button" class="tg-del-choice tg-del-choice--danger" @click="confirmDeleteDialog(true)">
            Удалить у обоих в Telegram
          </button>
          <button type="button" class="tg-del-choice" @click="confirmDeleteDialog(false)">
            Удалить только у меня
          </button>
          <button type="button" class="tg-del-choice tg-del-choice--ghost" @click="deletingDialog = null">
            Отмена
          </button>
        </div>
      </div>
    </div>

    <!-- Модалка нового чата по @username или номеру телефона -->
    <div v-if="newChatModalOpen" class="tg-fwd-backdrop" @click.self="newChatModalOpen = false">
      <div class="tg-fwd-modal" style="max-width: 390px; padding: 18px;">
        <div class="tg-fwd-head" style="padding: 0 0 12px; border: 0;">
          <strong>Новый чат в Telegram</strong>
          <button type="button" @click="newChatModalOpen = false">✕</button>
        </div>
        <p style="margin: 0 0 10px; font-size: 12.5px; color: var(--tg-ink-secondary);">
          Введите @username или номер телефона (+375…), чтобы начать переписку, даже если чата ещё нет в списке.
        </p>
        <input
          v-model="newChatQuery"
          type="text"
          class="tg-fwd-search"
          style="margin: 0 0 10px;"
          placeholder="@username или +375291234567"
          @keyup.enter="submitNewChat"
        />
        <p v-if="newChatError" style="margin: 0 0 8px; font-size: 12px; color: #ef4444;">{{ newChatError }}</p>
        <button
          type="button"
          class="tg-btn-primary"
          style="width: 100%;"
          :disabled="newChatBusy || !newChatQuery.trim()"
          @click="submitNewChat"
        >
          {{ newChatBusy ? 'Ищем…' : 'Открыть чат' }}
        </button>
      </div>
    </div>

    <!-- Модалка аналитики мессенджера -->
    <AnalyticsModal :open="analyticsModalOpen" @close="analyticsModalOpen = false" />

    <!-- Нативный Telegram Toast-уведомитель -->
    <div v-if="toastText" class="tg-toast">{{ toastText }}</div>

    <!-- Лайтбокс-галерея фото с навигацией ←/→, счётчиком и скачиванием -->
    <div v-if="lightboxSrc" class="tg-lightbox" @click.self="closeLightbox">
      <div class="tg-lightbox__bar">
        <span v-if="chatPhotoUrls.length > 1 && lightboxIndex >= 0" class="tg-lightbox__counter">
          {{ lightboxIndex + 1 }} / {{ chatPhotoUrls.length }}
        </span>
        <span v-else class="tg-lightbox__counter">Фото</span>
        <div class="tg-lightbox__tools">
          <a :href="lightboxSrc" download class="tg-lightbox__btn" title="Скачать фото" @click.stop>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
          </a>
          <button type="button" class="tg-lightbox__btn" title="Закрыть (Esc)" @click="closeLightbox">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>
      </div>

      <button
        v-if="chatPhotoUrls.length > 1"
        type="button"
        class="tg-lightbox__nav tg-lightbox__nav--prev"
        title="Предыдущее (←)"
        @click.stop="stepLightbox(-1)"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
      </button>

      <img :src="lightboxSrc" alt="Фото" class="tg-lightbox__img" @click.stop />

      <button
        v-if="chatPhotoUrls.length > 1"
        type="button"
        class="tg-lightbox__nav tg-lightbox__nav--next"
        title="Следующее (→)"
        @click.stop="stepLightbox(1)"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
      </button>

      <div v-if="lightboxCaption" class="tg-lightbox__caption" @click.stop>{{ lightboxCaption }}</div>
    </div>

    <!-- Модалка пересылки сообщения -->
    <div v-if="forwardingMsg" class="tg-fwd-backdrop" @click.self="forwardingMsg = null">
      <div class="tg-fwd-modal">
        <div class="tg-fwd-head">
          <strong>Переслать сообщение</strong>
          <button type="button" @click="forwardingMsg = null">✕</button>
        </div>
        <input v-model="forwardSearch" type="search" class="tg-fwd-search" placeholder="Найти чат…" />
        <div class="tg-fwd-list">
          <button
            v-for="dlg in forwardTargets"
            :key="dlg.peer_id"
            type="button"
            class="tg-fwd-item"
            :disabled="forwardingBusy"
            @click="confirmForward(dlg.peer_id)"
          >
            <span class="tg-mini-avatar" :style="{ background: avatarBg(dlg.peer_id) }">
              {{ initials(dlg.title) }}
            </span>
            <span>{{ dlg.title }}</span>
          </button>
          <p v-if="!forwardTargets.length" class="tg-fwd-empty">Чаты не найдены</p>
        </div>
      </div>
    </div>
      </div>
    </Teleport>

    <!-- Модалка добавления аккаунта (QR / SMS / 2FA / Proxy) -->
    <AccountAuthModal :open="authModalOpen" @close="authModalOpen = false" />

    <!-- Модалка управления аккаунтами -->
    <AccountManagerModal
      :open="accountManagerOpen"
      @close="accountManagerOpen = false"
      @add-account="accountManagerOpen = false; authModalOpen = true"
    />

    <!-- Модалка автоматизаций Telegram -->
    <AutomationsModal :open="automationsModalOpen" @close="automationsModalOpen = false" />

    <!-- Полная карточка клиента (fallback когда вне единого рабочего пространства) -->
    <CustomerHubModal
      v-if="hubProfilePrefill"
      :is-open="Boolean(hubProfilePrefill)"
      :prefill="hubProfilePrefill"
      @close="hubProfilePrefill = null; refreshActiveClientContext()"
      @action="handleHubAction"
    />

    <!-- Нативное создание заказа прямо из чата (с предзаполненным @username клиента) -->
    <OrderCreateModal
      :is-open="orderCreateOpen"
      :initial-username="orderCreateUsername"
      @close="orderCreateOpen = false"
      @created="handleNativeOrderCreated"
    />

    <!-- Нативное управление кэшбэком клиента прямо из чата -->
    <CustomerCashbackModal
      :is-open="Boolean(cashbackModalTarget)"
      :customer-id="cashbackModalTarget?.customerId || null"
      :username="cashbackModalTarget?.username || null"
      @close="cashbackModalTarget = null"
      @changed="refreshActiveClientContext"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  formatPeerTypingAction,
  getDialogWaitMinutes,
  renderCrmQuickReply,
  useMessengerStore,
  type CrmQuickReply,
  type MessengerDialog,
  type MessengerMessage,
  type TelegramQuickReply,
} from '@/stores/messenger';
import { useAdminStore } from '@/stores/admin';
import { useOrdersChatsWorkspaceStore } from '@/stores/ordersChatsWorkspace';
import { prepareOutgoingFormattedText, renderTelegramEntitiesHtml } from '@/utils/telegramFormat';
import AccountAuthModal from './AccountAuthModal.vue';
import AccountManagerModal from './AccountManagerModal.vue';
import AnalyticsModal from './AnalyticsModal.vue';
import AutomationsModal from './AutomationsModal.vue';
import ClientContextPanel from './ClientContextPanel.vue';
import QuickRepliesBar from './QuickRepliesBar.vue';
import VoiceMessagePlayer from './VoiceMessagePlayer.vue';
import CustomerHubModal from '@/components/admin/crm/CustomerHubModal.vue';
import OrderCreateModal from '@/components/crm/OrderCreateModal.vue';
import CustomerCashbackModal from '@/components/admin/CustomerCashbackModal.vue';
import type { Order } from '@/stores/crm';
import './messenger-theme.css';

const props = withDefaults(defineProps<{
  compact?: boolean;
  workspaceMode?: 'standalone' | 'collapsed' | 'preview' | 'expanded';
  previewPeerId?: string;
  listWidthPx?: number;
  clientCardMode?: 'inline' | 'drawer' | 'hidden';
  clientPanelOpen?: boolean;
}>(), {
  compact: false,
  workspaceMode: 'standalone',
  previewPeerId: '',
  listWidthPx: undefined,
  clientCardMode: 'inline',
  clientPanelOpen: undefined,
});

const emit = defineEmits<{
  dialogHover: [peerId: string];
  dialogHoverLeave: [peerId: string];
  dialogClick: [peerId: string];
  previewChatClick: [payload: { peerId: string; scrollTop: number | null }];
  requestExpand: [opts?: { focusSearch?: boolean }];
  requestCollapse: [];
  'update:clientPanelOpen': [open: boolean];
  overlayOpenChange: [open: boolean];
}>();

const store = useMessengerStore();
const adminStore = useAdminStore();
const workspaceStore = useOrdersChatsWorkspaceStore();

const isUnified = computed(() => props.workspaceMode !== 'standalone');
const isCollapsed = computed(() => props.workspaceMode === 'collapsed');
const isPreview = computed(() => props.workspaceMode === 'preview');
const isExpanded = computed(() => props.workspaceMode === 'expanded');
const effectiveClientPanelOpen = computed(() =>
  props.clientPanelOpen !== undefined ? props.clientPanelOpen : showRightPanel.value,
);

const displayedPeerId = computed(() => {
  if (isPreview.value) {
    return props.previewPeerId || store.activePeerId || store.dialogs[0]?.peer_id || '';
  }
  return store.activePeerId;
});

const displayedDialog = computed(() => {
  if (!store.activeAccountId || !displayedPeerId.value) return null;
  return (
    store.dialogs.find(
      (d) => d.account_id === store.activeAccountId && d.peer_id === displayedPeerId.value,
    ) || null
  );
});

const displayedMessages = computed(() => {
  if (!store.activeAccountId || !displayedPeerId.value) return [];
  return store.messagesByChat[`${store.activeAccountId}:${displayedPeerId.value}`] || [];
});

const isDisplayedPeerBlocked = computed(() => {
  if (displayedPeerId.value && displayedPeerId.value === store.activePeerId) {
    return Boolean(displayedDialog.value?.is_tg_blocked || store.activeCustomerContext?.is_tg_blocked);
  }
  return Boolean(displayedDialog.value?.is_tg_blocked);
});

const displayedPeerTyping = computed(() => {
  if (!store.activeAccountId || !displayedPeerId.value) return null;
  const entry = store.typingByChat[`${store.activeAccountId}:${displayedPeerId.value}`];
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return entry.action;
});

const displayedPeerViewers = computed(() => {
  if (!store.activeAccountId || !displayedPeerId.value) return [];
  if (displayedPeerId.value === store.activePeerId) return store.activePeerViewers;
  return [];
});

const isDisplayedLoading = computed(() => {
  if (isPreview.value) {
    const key = store.activeAccountId && displayedPeerId.value
      ? `${store.activeAccountId}:${displayedPeerId.value}`
      : '';
    return Boolean(key && store.previewLoadingKey === key);
  }
  return store.loadingMessages;
});

const menuBtnEl = ref<HTMLElement | null>(null);
const menuDropdownStyle = ref<Record<string, string>>({});

function updateMenuDropdownPosition() {
  if (typeof window === 'undefined' || !menuBtnEl.value) return;
  const rect = menuBtnEl.value.getBoundingClientRect();
  const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - 294));
  const top = Math.min(rect.bottom + 6, Math.max(12, window.innerHeight - 440));
  menuDropdownStyle.value = { left: `${left}px`, top: `${top}px` };
}

function toggleMenuDropdown() {
  const next = !menuOpen.value;
  if (next) updateMenuDropdownPosition();
  menuOpen.value = next;
}

function openNewChatModal() {
  menuOpen.value = false;
  newChatModalOpen.value = true;
  newChatQuery.value = '';
  newChatError.value = '';
}

const menuOpen = ref(false);
const authModalOpen = ref(false);
const accountManagerOpen = ref(false);
const analyticsModalOpen = ref(false);
const automationsModalOpen = ref(false);
const qrTemplateModalOpen = ref(false);
const deletingDialog = ref<MessengerDialog | null>(null);
const newChatModalOpen = ref(false);
const newChatQuery = ref('');
const newChatBusy = ref(false);
const newChatError = ref('');
const forwardingMsg = ref<MessengerMessage | null>(null);
const forwardMsgIds = ref<number[]>([]);
const selectMode = ref(false);
const selectedMsgIds = ref<number[]>([]);
const unreadDividerMsgId = ref<number | null>(null);
const forwardSearch = ref('');
const forwardingBusy = ref(false);
const showScrollDownBtn = ref(false);
const pendingScrollUnread = ref(0);
const slashSelectedIndex = ref(0);
const searchInputEl = ref<HTMLInputElement | null>(null);
const msgCtxMenu = ref<{ x: number; y: number; msg: MessengerMessage } | null>(null);
const dialogCtxMenu = ref<{ x: number; y: number; dlg: MessengerDialog } | null>(null);
const toastText = ref('');
let toastTimer: ReturnType<typeof setTimeout> | null = null;

function showToast(text: string) {
  toastText.value = text;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastText.value = ''; }, 2200);
}

function closeAllPopovers() {
  menuOpen.value = false;
  msgCtxMenu.value = null;
  dialogCtxMenu.value = null;
}

function clampMenuPos(x: number, y: number, w = 230, h = 240) {
  const maxX = Math.max(12, window.innerWidth - w - 12);
  const maxY = Math.max(12, window.innerHeight - h - 12);
  return { x: Math.min(x, maxX), y: Math.min(y, maxY) };
}

function openMsgContextMenu(ev: MouseEvent, msg: MessengerMessage) {
  closeAllPopovers();
  const pos = clampMenuPos(ev.clientX, ev.clientY, 240, 260);
  msgCtxMenu.value = { ...pos, msg };
}

function openDialogContextMenu(ev: MouseEvent, dlg: MessengerDialog) {
  closeAllPopovers();
  const pos = clampMenuPos(ev.clientX, ev.clientY, 210, 120);
  dialogCtxMenu.value = { ...pos, dlg };
}

async function reactFromCtx(emo: string) {
  if (!msgCtxMenu.value) return;
  const msgId = msgCtxMenu.value.msg.telegram_msg_id;
  msgCtxMenu.value = null;
  await store.reactToMessage(msgId, emo);
}

async function copyMessageText(msg: MessengerMessage) {
  msgCtxMenu.value = null;
  if (!msg.text) return;
  try {
    await navigator.clipboard.writeText(msg.text);
    showToast('Текст скопирован');
  } catch {
    showToast('Не удалось скопировать');
  }
}

async function togglePinFromCtx() {
  if (!dialogCtxMenu.value) return;
  const dlg = dialogCtxMenu.value.dlg;
  dialogCtxMenu.value = null;
  await store.togglePinDialog(dlg.peer_id, !dlg.is_pinned);
  showToast(dlg.is_pinned ? 'Чат откреплён' : 'Чат закреплён');
}

async function toggleMuteFromCtx() {
  if (!dialogCtxMenu.value) return;
  const dlg = dialogCtxMenu.value.dlg;
  dialogCtxMenu.value = null;
  await store.toggleMuteDialog(dlg.peer_id, !dlg.is_muted);
  showToast(dlg.is_muted ? 'Уведомления включены' : 'Уведомления отключены');
}

async function submitNewChat() {
  const q = newChatQuery.value.trim();
  if (!q || newChatBusy.value) return;
  newChatBusy.value = true;
  newChatError.value = '';
  try {
    await store.startChatByQuery(q);
    newChatModalOpen.value = false;
    mobileView.value = 'chat';
    showToast('Чат открыт');
  } catch (err: any) {
    newChatError.value = err?.message === 'user_not_found'
      ? 'Пользователь не найден в Telegram'
      : (err?.message || 'Не удалось найти пользователя');
  } finally {
    newChatBusy.value = false;
  }
}

async function markDialogReadFromCtx() {
  if (!dialogCtxMenu.value) return;
  const dlg = dialogCtxMenu.value.dlg;
  dialogCtxMenu.value = null;
  await store.markDialogRead(dlg.peer_id, dlg.account_id);
  showToast('Чат отмечен прочитанным');
}

async function toggleArchiveFromCtx() {
  if (!dialogCtxMenu.value) return;
  const dlg = dialogCtxMenu.value.dlg;
  dialogCtxMenu.value = null;
  await store.toggleArchiveDialog(dlg.peer_id, !dlg.is_archived);
  showToast(dlg.is_archived ? 'Возвращено из архива' : 'Чат перенесён в архив');
}

function toggleDnd() {
  if (store.isDndActive) {
    store.clearDnd();
    showToast('Режим «Не беспокоить» выключен');
  } else {
    store.setDndForMinutes(60);
    showToast('Не беспокоить на 1 час');
  }
}

const browserNotifStatus = ref<'granted' | 'denied' | 'default' | 'unsupported'>(
  typeof window === 'undefined' || !('Notification' in window)
    ? 'unsupported'
    : (Notification.permission as 'granted' | 'denied' | 'default'),
);
const browserNotifLabel = computed(() => {
  if (browserNotifStatus.value === 'granted') return 'Вкл';
  if (browserNotifStatus.value === 'denied') return 'Блок';
  if (browserNotifStatus.value === 'unsupported') return '—';
  return 'Выкл';
});

async function enableBrowserNotifications() {
  menuOpen.value = false;
  const perm = await store.requestBrowserNotifications();
  browserNotifStatus.value = perm as 'granted' | 'denied' | 'default' | 'unsupported';
  if (perm === 'granted') showToast('Пуш-уведомления браузера включены');
  else if (perm === 'denied') showToast('Уведомления заблокированы в браузере');
  else showToast('Браузер не поддерживает уведомления');
}

async function blockFromCtx() {
  if (!dialogCtxMenu.value) return;
  const dlg = dialogCtxMenu.value.dlg;
  dialogCtxMenu.value = null;
  if (dlg.is_tg_blocked) {
    if (!window.confirm(`Разблокировать «${dlg.title}» в Telegram?`)) return;
    await store.unblockPeer(dlg.peer_id);
    showToast('Пользователь разблокирован в Telegram');
  } else {
    if (!window.confirm(`Заблокировать «${dlg.title}» в Telegram и навсегда в CRM?`)) return;
    await store.blockPeer(dlg.peer_id);
    showToast('Заблокирован в Telegram и CRM');
  }
}

async function unblockActivePeer() {
  if (!store.activePeerId) return;
  await store.unblockPeer(store.activePeerId);
  showToast('Пользователь разблокирован в Telegram');
}

async function runSyncBlocks() {
  if (syncingBlocks.value) return;
  syncingBlocks.value = true;
  try {
    const res = await store.syncTelegramBlocks();
    showToast(`ЧС Telegram: ${res.total_blocked_tg} · Новых в CRM: ${res.crm_created}`);
  } catch {
    showToast('Ошибка синхронизации блокировок');
  } finally {
    syncingBlocks.value = false;
  }
}

function customEmojiUrl(docId: string) {
  const token = adminStore.token || '';
  return `/api/admin/crm/messenger/custom-emoji/${encodeURIComponent(store.activeAccountId || '')}/${encodeURIComponent(docId)}?token=${encodeURIComponent(token)}`;
}

async function openPremiumEmojiTab() {
  pickerTab.value = 'premium';
  if (!customEmojiSets.value.length && store.activeAccountId) {
    const res = await store.apiFetch(`/custom-emoji-sets/${encodeURIComponent(store.activeAccountId)}`);
    customEmojiSets.value = res.sets || [];
  }
}

function openDeleteDialogModal(dlg: MessengerDialog) {
  dialogCtxMenu.value = null;
  deletingDialog.value = dlg;
}

async function confirmDeleteDialog(revoke: boolean) {
  if (!deletingDialog.value) return;
  const peerId = deletingDialog.value.peer_id;
  deletingDialog.value = null;
  try {
    await store.deleteDialogHistory(peerId, revoke);
    showToast(revoke ? 'Диалог удалён у обоих' : 'Диалог удалён у вас');
  } catch {
    showToast('Ошибка при удалении диалога');
  }
}

function onComposerKeydown(ev: KeyboardEvent) {
  // Навигация клавиатурой по /командам быстрых ответов
  if (slashSuggestions.value.length) {
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      slashSelectedIndex.value = (slashSelectedIndex.value + 1) % slashSuggestions.value.length;
      return;
    }
    if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      slashSelectedIndex.value = (slashSelectedIndex.value - 1 + slashSuggestions.value.length) % slashSuggestions.value.length;
      return;
    }
    if (ev.key === 'Tab' || (ev.key === 'Enter' && !ev.shiftKey)) {
      ev.preventDefault();
      const target = slashSuggestions.value[slashSelectedIndex.value] || slashSuggestions.value[0];
      if (target) void applySlashSuggestion(target);
      return;
    }
  }
  if (ev.key === 'Enter' && !ev.shiftKey) {
    ev.preventDefault();
    void submitMessage();
    return;
  }
  // Стрелка вверх при пустом поле — редактирование последнего своего сообщения (как в Telegram!)
  if (ev.key === 'ArrowUp' && !draftText.value.trim() && !editingMsg.value) {
    const lastOut = [...store.activeMessages].reverse().find((m) => m.direction === 'out' && m.text);
    if (lastOut) {
      ev.preventDefault();
      startEdit(lastOut);
    }
    return;
  }
  // Клавиатурные шорткаты форматирования (Ctrl/Cmd + B / I / E / Shift+X)
  if (ev.metaKey || ev.ctrlKey) {
    const k = ev.key.toLowerCase();
    if (k === 'b') { ev.preventDefault(); wrapSelection('**', '**'); }
    else if (k === 'i') { ev.preventDefault(); wrapSelection('__', '__'); }
    else if (k === 'e') { ev.preventDefault(); wrapSelection('`', '`'); }
    else if (k === 'x' && ev.shiftKey) { ev.preventDefault(); wrapSelection('~~', '~~'); }
  }
}

function hasExternalModalOpen() {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.querySelector('#headlessui-portal-root [role="dialog"], .crm-reference-mobile-menu'),
  );
}

function onGlobalKeydown(ev: KeyboardEvent) {
  if (hasExternalModalOpen()) return;
  // Ctrl+K / Cmd+K — мгновенный фокус в поиск чатов
  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
    ev.preventDefault();
    if (isUnified.value && !isExpanded.value) {
      emit('requestExpand', { focusSearch: true });
      return;
    }
    searchInputEl.value?.focus();
    searchInputEl.value?.select();
    return;
  }
  // Навигация в лайтбоксе по стрелкам ← / →
  if (lightboxSrc.value) {
    if (ev.key === 'ArrowLeft') { ev.preventDefault(); stepLightbox(-1); return; }
    if (ev.key === 'ArrowRight') { ev.preventDefault(); stepLightbox(1); return; }
    if (ev.key === 'Escape') { closeLightbox(); return; }
  }
  // Alt + U — мгновенный переход к следующему непрочитанному / мигающему чату
  if (ev.altKey && ev.key.toLowerCase() === 'u' && alertingDialogs.value.length) {
    ev.preventDefault();
    jumpToNextAlertDialog();
    return;
  }
  // Alt + ↑ / ↓ — быстрое переключение между диалогами (только в активных чатах)
  if (
    (props.workspaceMode === 'standalone' || isExpanded.value)
    && ev.altKey
    && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')
    && store.dialogs.length
  ) {
    ev.preventDefault();
    const idx = store.dialogs.findIndex((d) => d.peer_id === store.activePeerId);
    const nextIdx = idx < 0
      ? 0
      : ev.key === 'ArrowDown'
        ? (idx + 1) % store.dialogs.length
        : (idx - 1 + store.dialogs.length) % store.dialogs.length;
    void openDialog(store.dialogs[nextIdx].peer_id);
    return;
  }
  if (ev.key !== 'Escape') return;
  if (authModalOpen.value) { authModalOpen.value = false; return; }
  if (accountManagerOpen.value) { accountManagerOpen.value = false; return; }
  if (analyticsModalOpen.value) { analyticsModalOpen.value = false; return; }
  if (automationsModalOpen.value) { automationsModalOpen.value = false; return; }
  if (deletingDialog.value) { deletingDialog.value = null; return; }
  if (newChatModalOpen.value) { newChatModalOpen.value = false; return; }
  if (msgCtxMenu.value || dialogCtxMenu.value || menuOpen.value) { closeAllPopovers(); return; }
  if (forwardingMsg.value) { forwardingMsg.value = null; return; }
  if (pickerOpen.value) { pickerOpen.value = false; return; }
  if (inChatSearchOpen.value) { closeInChatSearch(); return; }
  if (selectMode.value) { exitSelectMode(); return; }
  if (replyingTo.value || editingMsg.value) { cancelReplyOrEdit(); return; }
  if (isExpanded.value && props.clientCardMode === 'drawer' && effectiveClientPanelOpen.value) {
    closeClientPanel();
    return;
  }
  if (isExpanded.value || isPreview.value) {
    emit('requestCollapse');
  }
}

onMounted(() => window.addEventListener('keydown', onGlobalKeydown));
const QUICK_REPLIES_STORAGE_KEY = 'navalivay_messenger_show_quick_replies';
const showRightPanel = ref(true);
const showQuickReplies = ref(
  typeof localStorage === 'undefined' ? true : localStorage.getItem(QUICK_REPLIES_STORAGE_KEY) !== '0',
);
watch(showQuickReplies, (val) => {
  try {
    localStorage.setItem(QUICK_REPLIES_STORAGE_KEY, val ? '1' : '0');
  } catch { /* ignore */ }
});
const mobileView = ref<'list' | 'chat' | 'client'>('list');
const feedEl = ref<HTMLElement | null>(null);
const inputEl = ref<HTMLTextAreaElement | null>(null);

const draftText = ref('');
const sending = ref(false);
const replyingTo = ref<MessengerMessage | null>(null);
const editingMsg = ref<MessengerMessage | null>(null);
const pendingAttachment = ref<{ dataUrl: string; name: string; mimeType: string; size: number; isImage: boolean; isVideo: boolean } | null>(null);
const formatBarOpen = ref(false);
const failedAvatars = ref<Record<string, boolean>>({});
const failedThumbs = ref<Record<string, boolean>>({});
const loadedPhotos = ref<Record<string, boolean>>({});
const failedPhotos = ref<Record<string, boolean>>({});
const photoRetries = ref<Record<string, number>>({});
const isDraggingFile = ref(false);
const lightboxSrc = ref('');
const lightboxMsgId = ref<number | null>(null);
const hubProfilePrefill = ref<{
  username?: string | null;
  customerId?: string | null;
  customerName?: string | null;
} | null>(null);

const chatPhotos = computed(() =>
  displayedMessages.value.filter((m) => m.media_type === 'photo' && m.telegram_msg_id > 0),
);
const chatPhotoUrls = computed(() => chatPhotos.value.map((m) => mediaUrl(m)));
const lightboxIndex = computed(() => {
  if (!lightboxSrc.value) return -1;
  if (lightboxMsgId.value) {
    const idx = chatPhotos.value.findIndex((m) => m.telegram_msg_id === lightboxMsgId.value);
    if (idx >= 0) return idx;
  }
  return chatPhotoUrls.value.indexOf(lightboxSrc.value);
});
const lightboxCaption = computed(() => {
  if (lightboxIndex.value < 0) return '';
  return chatPhotos.value[lightboxIndex.value]?.text || '';
});

function openLightboxForMsg(msg: MessengerMessage) {
  lightboxMsgId.value = msg.telegram_msg_id;
  lightboxSrc.value = photoSrc(msg);
}

function stepLightbox(delta: number) {
  const photos = chatPhotos.value;
  if (photos.length <= 1) return;
  const cur = lightboxIndex.value < 0 ? 0 : lightboxIndex.value;
  const next = (cur + delta + photos.length) % photos.length;
  lightboxMsgId.value = photos[next].telegram_msg_id;
  lightboxSrc.value = photoSrc(photos[next]);
}

function closeLightbox() {
  lightboxSrc.value = '';
  lightboxMsgId.value = null;
}

function dialogDraftText(dlg: MessengerDialog): string {
  if (dlg.account_id === store.activeAccountId && dlg.peer_id === store.activePeerId) return '';
  return store.getDraft(dlg.account_id, dlg.peer_id);
}

async function reconnectAll() {
  await store.fetchAccounts().catch(() => {});
  if (!store.sseConnected) {
    store.disconnectSse();
    void store.connectSse();
  }
  if (store.activeAccountId) {
    await store.fetchDialogs().catch(() => {});
  }
  showToast('Соединение обновлено');
}

const inChatSearchOpen = ref(false);
const inChatQuery = ref('');
const inChatDate = ref('');
const inChatResults = ref<MessengerMessage[]>([]);
const globalResults = ref<Array<{
  account_id: string;
  peer_id: string;
  telegram_msg_id: number;
  direction: 'in' | 'out';
  text: string;
  created_at: string;
  dialog_title: string | null;
  dialog_username: string | null;
}>>([]);
const highlightedMsgId = ref<number | null>(null);

const pickerOpen = ref(false);
const pickerTab = ref<'emoji' | 'premium' | 'stickers' | 'gifs'>('emoji');
const stickerSets = ref<any[]>([]);
const customEmojiSets = ref<any[]>([]);
const savedGifs = ref<any[]>([]);
const syncingBlocks = ref(false);

const isActivePeerBlocked = computed(() =>
  Boolean(store.activeDialog?.is_tg_blocked || store.activeCustomerContext?.is_tg_blocked),
);
const quickEmojis = ['😊', '👍', '❤️', '🔥', '🙏', '👋', '✅', '🎉', '😎', '🤝', '📦', '🚗', '💸', '⚡', '👌', '😅'];

// Голосовая запись
const recordingVoice = ref(false);
const recordingSec = ref(0);
let mediaRecorder: MediaRecorder | null = null;
let audioChunks: Blob[] = [];
let recTimer: ReturnType<typeof setInterval> | null = null;
let recCancelled = false;

const smartFilters = [
  { id: 'all', label: 'Все' },
  { id: 'unread', label: 'Новые' },
  { id: 'active_order', label: 'Заказ' },
  { id: 'delivery', label: 'Доставка' },
  { id: 'waiting_reply', label: 'Ждут' },
] as const;

function isDialogFreshAlert(dlg: MessengerDialog): boolean {
  return store.hasChatAlert(dlg.account_id, dlg.peer_id);
}

function isDialogAlerting(dlg: MessengerDialog): boolean {
  if (isDialogFreshAlert(dlg)) return true;
  return dlg.unread_count > 0 && !dlg.last_message_out && !dlg.is_muted && !dlg.is_archived;
}

const alertingDialogs = computed(() =>
  store.dialogs
    .filter((d) => isDialogAlerting(d))
    .sort((a, b) => {
      const aFresh = isDialogFreshAlert(a) ? 1 : 0;
      const bFresh = isDialogFreshAlert(b) ? 1 : 0;
      if (aFresh !== bFresh) return bFresh - aFresh;
      return String(b.last_message_at || '').localeCompare(String(a.last_message_at || ''));
    }),
);

function jumpToNextAlertDialog() {
  const list = alertingDialogs.value;
  if (!list.length) return;
  const target = list.find((d) => d.peer_id !== store.activePeerId) || list[0];
  onDialogRowClick(target.peer_id);
}

const hasActiveListFilters = computed(() =>
  store.filter !== 'all'
  || store.activeFolderId !== null
  || Boolean(store.activeTagId)
  || Boolean(store.searchQuery.trim()),
);

function clearSearch() {
  store.searchQuery = '';
  globalResults.value = [];
  void store.fetchDialogs();
  searchInputEl.value?.focus();
}

function resetListFilters() {
  store.filter = 'all';
  store.activeFolderId = null;
  store.activeTagId = '';
  store.searchQuery = '';
  globalResults.value = [];
  void store.fetchDialogs();
}

const headerActiveOrder = computed<{ order_number: number; status?: string; final_amount?: number } | null>(() => {
  if (displayedPeerId.value && displayedPeerId.value === store.activePeerId) {
    const first = store.activeCustomerContext?.active_orders?.[0];
    if (first) {
      return {
        order_number: first.order_number,
        status: first.status,
        final_amount: first.final_amount,
      };
    }
  }
  if (displayedDialog.value?.active_order_number) {
    return { order_number: displayedDialog.value.active_order_number };
  }
  return null;
});

function orderStatusShort(status: string): string {
  const map: Record<string, string> = {
    new: 'Новый',
    in_progress: 'Сборка',
    completed: 'Собран',
    delivered: 'Выдан',
    cancelled: 'Отменён',
  };
  return map[status] || status;
}

// Фирменные спокойные градиенты аватаров в палитре NAVALIVAY CRM
const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #0ea5ff, #185dff)',
  'linear-gradient(135deg, #14b8a6, #0d9488)',
  'linear-gradient(135deg, #3b82f6, #1d4ed8)',
  'linear-gradient(135deg, #10b981, #059669)',
  'linear-gradient(135deg, #f59e0b, #d97706)',
  'linear-gradient(135deg, #06b6d4, #0284c7)',
  'linear-gradient(135deg, #f43f5e, #e11d48)',
];

function avatarBg(seed: string) {
  let hash = 0;
  const s = String(seed || '0');
  for (let i = 0; i < s.length; i++) hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

const canLoadOlderDisplayed = computed(() => {
  if (!store.activeAccountId || !displayedPeerId.value) return false;
  return Boolean(store.hasMoreByChat[`${store.activeAccountId}:${displayedPeerId.value}`]);
});

function parseIso(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDateLabel(d: Date): string {
  const now = new Date();
  const startOfDay = (dt: Date) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  const diffDays = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  if (diffDays === 0) return 'Сегодня';
  if (diffDays === 1) return 'Вчера';
  return d.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

// Лента с автоматическими разделителями дат, группировкой альбомов и сообщений
const feedItems = computed(() => {
  const msgs = displayedMessages.value;
  const out: Array<
    | { type: 'date'; key: string; label: string }
    | { type: 'unread'; key: string }
    | { type: 'album'; key: string; direction: 'in' | 'out'; msgs: MessengerMessage[] }
    | { type: 'msg'; key: string; msg: MessengerMessage; grouped: boolean; isLastInGroup: boolean }
  > = [];
  let lastDayKey = '';
  let insertedUnread = false;

  for (let i = 0; i < msgs.length; i++) {
    const msg = msgs[i];
    if (!isPreview.value && !insertedUnread && unreadDividerMsgId.value && msg.telegram_msg_id === unreadDividerMsgId.value) {
      insertedUnread = true;
      out.push({ type: 'unread', key: 'unread-sep' });
    }
    const dt = parseIso(msg.created_at);
    const dayKey = dt ? `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}` : '';
    if (dt && dayKey !== lastDayKey) {
      lastDayKey = dayKey;
      out.push({ type: 'date', key: `d-${dayKey}-${i}`, label: formatDateLabel(dt) });
    }

    // Группировка подряд идущих фото (альбом Telegram)
    if (msg.media_type === 'photo' && !msg.reply_to_msg_id && msg.telegram_msg_id > 0) {
      const group: MessengerMessage[] = [msg];
      let j = i + 1;
      while (j < msgs.length && group.length < 10) {
        const cand = msgs[j];
        const candDt = parseIso(cand.created_at);
        const within2Min = dt && candDt && Math.abs(candDt.getTime() - dt.getTime()) <= 120_000;
        if (cand.media_type === 'photo' && cand.direction === msg.direction && !cand.reply_to_msg_id && within2Min) {
          group.push(cand);
          j++;
        } else {
          break;
        }
      }
      if (group.length >= 2) {
        out.push({ type: 'album', key: `alb-${msg.telegram_msg_id}`, direction: msg.direction, msgs: group });
        i = j - 1;
        continue;
      }
    }

    const prev = i > 0 ? msgs[i - 1] : null;
    const next = i + 1 < msgs.length ? msgs[i + 1] : null;
    const prevDt = parseIso(prev?.created_at);
    const nextDt = parseIso(next?.created_at);
    const prevSameDay = Boolean(prevDt && dt && prevDt.toDateString() === dt.toDateString());
    const nextSameDay = Boolean(nextDt && dt && nextDt.toDateString() === dt.toDateString());
    const grouped = Boolean(prev && prev.direction === msg.direction && prevSameDay);
    const isLastInGroup = !(next && next.direction === msg.direction && nextSameDay);

    out.push({
      type: 'msg',
      key: `m-${msg.telegram_msg_id}`,
      msg,
      grouped,
      isLastInGroup,
    });
  }
  return out;
});

function avatarUrl(accountId: string, peerId: string) {
  const token = adminStore.token || '';
  return `/api/admin/crm/messenger/avatar/${encodeURIComponent(accountId)}/${encodeURIComponent(peerId)}?token=${encodeURIComponent(token)}`;
}

function markAvatarFailed(accountId: string, peerId: string) {
  failedAvatars.value[`${accountId}:${peerId}`] = true;
}

function docThumbUrl(doc: { id: string; access_hash: string; file_reference_b64: string; mime_type?: string }) {
  const token = adminStore.token || '';
  const accId = store.activeAccountId || '';
  return `/api/admin/crm/messenger/doc-thumb/${encodeURIComponent(accId)}/${encodeURIComponent(doc.id)}?accessHash=${encodeURIComponent(doc.access_hash)}&fileRef=${encodeURIComponent(doc.file_reference_b64 || '')}&mime=${encodeURIComponent(doc.mime_type || 'image/webp')}&token=${encodeURIComponent(token)}`;
}

function formatMessageHtml(msg: MessengerMessage) {
  return renderTelegramEntitiesHtml(msg.text || '', msg.entities || [], {
    accountId: msg.account_id,
    token: adminStore.token || '',
  });
}

function onMessageContentClick(ev: MouseEvent) {
  const target = ev.target as HTMLElement | null;
  if (target?.classList?.contains('tg-spoiler')) {
    target.classList.toggle('revealed');
  }
}

function formatBytes(bytes: number) {
  if (!bytes || bytes < 1024) return `${bytes || 0} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

function wrapSelection(prefix: string, suffix: string) {
  const el = inputEl.value;
  if (!el) {
    draftText.value += `${prefix}текст${suffix}`;
    return;
  }
  const start = el.selectionStart ?? draftText.value.length;
  const end = el.selectionEnd ?? draftText.value.length;
  const selected = draftText.value.slice(start, end) || 'текст';
  draftText.value = `${draftText.value.slice(0, start)}${prefix}${selected}${suffix}${draftText.value.slice(end)}`;
  void nextTick(() => {
    autoResizeInput();
    el.focus();
    el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
  });
}

const slashSuggestions = computed(() => {
  if (!draftText.value.startsWith('/')) return [];
  const q = draftText.value.slice(1).toLowerCase();
  const out: Array<{ key: string; shortcut: string; preview: string; kind: 'business' | 'crm'; item: any }> = [];
  for (const item of store.activeQuickReplies.telegram_business || []) {
    if (!q || item.name.toLowerCase().includes(q) || (item.text || '').toLowerCase().includes(q)) {
      out.push({ key: `b-${item.id}`, shortcut: item.name, preview: item.text || `/${item.name}`, kind: 'business', item });
    }
  }
  for (const tpl of store.activeQuickReplies.crm_templates || []) {
    const sc = tpl.shortcut || tpl.title;
    if (!q || sc.toLowerCase().includes(q) || tpl.body.toLowerCase().includes(q)) {
      out.push({ key: `c-${tpl.id}`, shortcut: sc, preview: tpl.body, kind: 'crm', item: tpl });
    }
  }
  return out.slice(0, 6);
});

function initials(name: string) {
  return String(name || '?').trim().slice(0, 1).toUpperCase();
}

function dialogWaitMin(dlg: MessengerDialog) {
  return getDialogWaitMinutes(dlg);
}

function previewText(dlg: MessengerDialog) {
  if (dlg.last_message_text) return dlg.last_message_text;
  const map: Record<string, string> = {
    photo: '🖼 Фото',
    voice: '🎤 Голосовое сообщение',
    sticker: '🧩 Стикер',
    gif: '🎞 GIF',
    video_note: '⏺ Видеосообщение',
    document: '📎 Файл',
  };
  return (dlg.last_message_media_type && map[dlg.last_message_media_type]) || 'Нет сообщений';
}

function peerTypingLabel(accountId: string, peerId: string) {
  const entry = store.typingByChat?.[`${accountId}:${peerId}`];
  if (!entry || entry.expiresAt <= Date.now()) return '';
  return formatPeerTypingAction(entry.action);
}

function formatClock(iso?: string | null) {
  const d = parseIso(iso);
  if (!d) return '';
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function formatShortTime(iso?: string | null) {
  const d = parseIso(iso);
  if (!d) return '';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
}

function mediaUrl(msg: MessengerMessage) {
  const token = adminStore.token || '';
  return `/api/admin/crm/messenger/media/${encodeURIComponent(msg.account_id)}/${encodeURIComponent(msg.peer_id)}/${msg.telegram_msg_id}?token=${encodeURIComponent(token)}`;
}

function photoKey(msg: MessengerMessage) {
  return `${msg.account_id}:${msg.peer_id}:${msg.telegram_msg_id}`;
}

function photoSrc(msg: MessengerMessage) {
  if (msg.local_preview_url) return msg.local_preview_url;
  const base = mediaUrl(msg);
  const retry = photoRetries.value[photoKey(msg)] || 0;
  return retry > 0 ? `${base}&r=${retry}` : base;
}

function isPhotoLoaded(msg: MessengerMessage) {
  return Boolean(msg.local_preview_url || loadedPhotos.value[photoKey(msg)]);
}

function isRecentMessage(msg: MessengerMessage) {
  const msgs = displayedMessages.value;
  if (!msgs.length) return true;
  const idx = msgs.findIndex((m) => m.telegram_msg_id === msg.telegram_msg_id);
  return idx < 0 || idx >= msgs.length - 8;
}

function photoFrameStyle(msg: MessengerMessage) {
  const w = Number(msg.media_meta?.width || 0);
  const h = Number(msg.media_meta?.height || 0);
  if (w > 0 && h > 0) {
    const maxW = 320;
    const maxH = 340;
    const scale = Math.min(maxW / w, maxH / h, 1);
    const renderW = Math.max(140, Math.round(w * scale));
    const renderH = Math.max(72, Math.round(h * scale));
    return {
      width: `${renderW}px`,
      height: `${renderH}px`,
    };
  }
  return {
    width: '260px',
    minHeight: '170px',
  };
}

function onPhotoLoaded(msg: MessengerMessage) {
  const k = photoKey(msg);
  loadedPhotos.value[k] = true;
  if (failedPhotos.value[k]) delete failedPhotos.value[k];
  if (!showScrollDownBtn.value) {
    scrollToBottom();
  }
}

function onPhotoError(msg: MessengerMessage) {
  if (msg.local_preview_url) return;
  const k = photoKey(msg);
  // Одна тихая авто-попытка через 1.2с на случай краткого таймаута скачивания из Telegram
  const retries = photoRetries.value[k] || 0;
  if (retries < 1) {
    setTimeout(() => {
      photoRetries.value[k] = retries + 1;
    }, 1200);
    return;
  }
  failedPhotos.value[k] = true;
}

function retryPhotoLoad(msg: MessengerMessage) {
  const k = photoKey(msg);
  delete failedPhotos.value[k];
  delete loadedPhotos.value[k];
  photoRetries.value[k] = (photoRetries.value[k] || 0) + 1;
}

function replyPreview(replyId: number) {
  const found = displayedMessages.value.find((m) => m.telegram_msg_id === replyId);
  return found ? (found.text || `[${found.media_type || 'Сообщение'}]`) : `Сообщение #${replyId}`;
}

async function switchAccount(accountId: string) {
  store.activeAccountId = accountId;
  store.activePeerId = '';
  store.activeFolderId = null;
  await Promise.all([store.fetchDialogs({ reset: true }), store.fetchQuickReplies({ includeBusiness: false })]);
}

function selectSmartFilter(id: 'all' | 'unread' | 'active_order' | 'delivery' | 'waiting_reply' | 'archived') {
  store.filter = id;
  store.activeFolderId = null;
  store.activeTagId = '';
  void store.fetchDialogs();
}

function selectFolder(folderId: number) {
  store.activeFolderId = store.activeFolderId === folderId ? null : folderId;
  store.filter = 'all';
  void store.fetchDialogs();
}

let searchDebounce: ReturnType<typeof setTimeout> | null = null;
function debouncedFetchDialogs() {
  if (searchDebounce) clearTimeout(searchDebounce);
  searchDebounce = setTimeout(async () => {
    void store.fetchDialogs();
    const q = store.searchQuery.trim();
    if (q.length >= 2) {
      globalResults.value = await store.searchGlobalMessages(q);
    } else {
      globalResults.value = [];
    }
  }, 240);
}

async function jumpToGlobalResult(res: { peer_id: string; telegram_msg_id: number }) {
  globalResults.value = [];
  await openDialog(res.peer_id);
  void nextTick(() => scrollToMessage(res.telegram_msg_id));
}

function jumpToDate() {
  if (!inChatDate.value) return;
  const target = inChatDate.value;
  const found = store.activeMessages.find((m) => String(m.created_at || '').startsWith(target));
  if (found) {
    scrollToMessage(found.telegram_msg_id);
    showToast(`Переход к ${target}`);
  } else {
    showToast('В загруженной истории сообщений за эту дату нет');
  }
}

const resolvingSearchQuery = ref(false);
const remainingCachedDialogs = computed(() =>
  Math.max(0, Number(store.dialogsTotal || 0) - store.dialogs.length),
);

async function findSearchQueryInTelegram() {
  const q = store.searchQuery.trim();
  if (!q || resolvingSearchQuery.value) return;
  resolvingSearchQuery.value = true;
  try {
    const res = await store.startChatByQuery(q);
    if (res?.peer_id) {
      store.searchQuery = '';
      globalResults.value = [];
      showToast(`Чат открыт: ${res.title || q}`);
    } else {
      showToast('Контакт в Telegram не найден');
    }
  } catch (err: any) {
    showToast(err?.message || 'Контакт в Telegram не найден');
  } finally {
    resolvingSearchQuery.value = false;
  }
}

const scrollStateByChat = new Map<string, { top: number; atBottom: boolean }>();
let prefetchHoverTimer: ReturnType<typeof setTimeout> | null = null;

function schedulePrefetchChat(peerId: string) {
  if (prefetchHoverTimer) clearTimeout(prefetchHoverTimer);
  prefetchHoverTimer = setTimeout(() => {
    prefetchHoverTimer = null;
    store.prefetchChat(peerId);
  }, 180);
}

function onDialogRowMouseEnter(dlg: MessengerDialog) {
  if (isUnified.value) {
    emit('dialogHover', dlg.peer_id);
    if (isExpanded.value) {
      schedulePrefetchChat(dlg.peer_id);
    }
    return;
  }
  schedulePrefetchChat(dlg.peer_id);
}

function onDialogRowMouseLeave(dlg: MessengerDialog) {
  if (prefetchHoverTimer) {
    clearTimeout(prefetchHoverTimer);
    prefetchHoverTimer = null;
  }
  if (isUnified.value) {
    emit('dialogHoverLeave', dlg.peer_id);
  }
}

function onDialogRowClick(peerId: string) {
  if (isUnified.value) {
    emit('dialogClick', peerId);
    return;
  }
  void openDialog(peerId);
}

function onCenterAreaClick(ev: MouseEvent) {
  if (!isPreview.value) return;
  const sel = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
  if (sel && sel.length > 0) return;
  const target = ev.target as HTMLElement | null;
  if (target?.closest('button, a, input, textarea, [data-chats-portal]')) return;
  emit('previewChatClick', {
    peerId: displayedPeerId.value,
    scrollTop: feedEl.value ? feedEl.value.scrollTop : null,
  });
}

async function openDialog(peerId: string, opts: { preserveScrollTop?: number | null } = {}) {
  // Сохраняем текущий черновик и scroll перед переключением чата
  if (store.activeAccountId && store.activePeerId && !editingMsg.value) {
    store.setDraft(store.activeAccountId, store.activePeerId, draftText.value);
  }
  if (store.activeAccountId && store.activePeerId && feedEl.value && !isPreview.value && !isCollapsed.value) {
    const dist = feedEl.value.scrollHeight - feedEl.value.scrollTop - feedEl.value.clientHeight;
    scrollStateByChat.set(`${store.activeAccountId}:${store.activePeerId}`, {
      top: feedEl.value.scrollTop,
      atBottom: dist < 40,
    });
  }
  mobileView.value = 'chat';
  inChatSearchOpen.value = false;
  inChatResults.value = [];
  exitSelectMode();
  unreadDividerMsgId.value = null;
  pendingScrollUnread.value = 0;
  showScrollDownBtn.value = false;
  const targetDlg = store.dialogs.find((d) => d.peer_id === peerId);
  const unreadCount = targetDlg?.unread_count || 0;
  cancelReplyOrEdit();
  // Восстанавливаем сохранённый черновик нового чата
  draftText.value = store.activeAccountId ? store.getDraft(store.activeAccountId, peerId) : '';
  await store.selectChat(peerId);
  if (unreadCount > 0) {
    const incoming = store.activeMessages.filter((m) => m.direction === 'in' && m.telegram_msg_id > 0);
    const idx = Math.max(0, incoming.length - unreadCount);
    unreadDividerMsgId.value = incoming[idx]?.telegram_msg_id || null;
  }
  if (opts.preserveScrollTop != null) {
    void nextTick(() => {
      if (feedEl.value) {
        feedEl.value.scrollTop = opts.preserveScrollTop!;
        const dist = feedEl.value.scrollHeight - feedEl.value.scrollTop - feedEl.value.clientHeight;
        showScrollDownBtn.value = dist > 180;
      }
    });
  } else {
    scrollToBottom();
  }
  void nextTick(() => {
    autoResizeInput();
    if (window.innerWidth > 768 && !isCollapsed.value && !isPreview.value) inputEl.value?.focus();
  });
}

function enterSelectModeWith(msgId: number) {
  msgCtxMenu.value = null;
  selectMode.value = true;
  selectedMsgIds.value = [msgId];
}

function exitSelectMode() {
  selectMode.value = false;
  selectedMsgIds.value = [];
}

function toggleSelectMsg(msgId: number) {
  if (msgId <= 0) return;
  if (selectedMsgIds.value.includes(msgId)) {
    selectedMsgIds.value = selectedMsgIds.value.filter((id) => id !== msgId);
  } else {
    selectedMsgIds.value = [...selectedMsgIds.value, msgId];
  }
}

function openBatchForward() {
  if (!selectedMsgIds.value.length) return;
  forwardMsgIds.value = [...selectedMsgIds.value];
  forwardingMsg.value = store.activeMessages.find((m) => m.telegram_msg_id === selectedMsgIds.value[0]) || null;
  forwardSearch.value = '';
}

async function confirmBatchDelete() {
  if (!selectedMsgIds.value.length) return;
  if (!window.confirm(`Удалить выбранные сообщения (${selectedMsgIds.value.length}) у обоих?`)) return;
  const ids = [...selectedMsgIds.value];
  exitSelectMode();
  await store.batchDeleteMessages(ids, true);
  showToast(`Удалено сообщений: ${ids.length}`);
}

async function togglePinMsgFromCtx(msg: MessengerMessage) {
  msgCtxMenu.value = null;
  const isPinned = store.activeDialog?.pinned_msg_id === msg.telegram_msg_id;
  await store.pinMessage(msg.telegram_msg_id, isPinned);
  showToast(isPinned ? 'Сообщение откреплено' : 'Сообщение закреплено');
}

async function unpinActiveMessage() {
  if (!store.activeDialog?.pinned_msg_id) return;
  await store.pinMessage(store.activeDialog.pinned_msg_id, true);
  showToast('Сообщение откреплено');
}

const forwardTargets = computed(() => {
  const q = forwardSearch.value.trim().toLowerCase();
  return store.dialogs.filter((d) => {
    if (!q) return true;
    return (d.title || '').toLowerCase().includes(q) || (d.username || '').toLowerCase().includes(q);
  });
});

function openForwardModal(msg: MessengerMessage) {
  forwardMsgIds.value = [msg.telegram_msg_id];
  forwardingMsg.value = msg;
  forwardSearch.value = '';
}

async function confirmForward(toPeerId: string) {
  const ids = forwardMsgIds.value.length ? forwardMsgIds.value : (forwardingMsg.value ? [forwardingMsg.value.telegram_msg_id] : []);
  if (!ids.length || forwardingBusy.value) return;
  forwardingBusy.value = true;
  try {
    await store.forwardMessages(toPeerId, ids);
    forwardingMsg.value = null;
    forwardMsgIds.value = [];
    if (selectMode.value) exitSelectMode();
    showToast(ids.length > 1 ? `Переслано сообщений: ${ids.length}` : 'Сообщение переслано');
  } finally {
    forwardingBusy.value = false;
  }
}

function scrollToBottom(smooth = false) {
  void nextTick(() => {
    if (!feedEl.value) return;
    if (smooth) {
      feedEl.value.scrollTo({ top: feedEl.value.scrollHeight, behavior: 'smooth' });
    } else {
      feedEl.value.scrollTop = feedEl.value.scrollHeight;
    }
    showScrollDownBtn.value = false;
    pendingScrollUnread.value = 0;
  });
}

function scrollToMessage(msgId: number) {
  const el = feedEl.value?.querySelector(`[data-msg-id="${msgId}"]`) as HTMLElement | null;
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    highlightedMsgId.value = msgId;
    setTimeout(() => { if (highlightedMsgId.value === msgId) highlightedMsgId.value = null; }, 1800);
  }
}

async function loadOlderMessages() {
  if (!store.activeAccountId || !store.activePeerId || !store.activeMessages.length || store.loadingMessages) return;
  const el = feedEl.value;
  const prevHeight = el?.scrollHeight || 0;
  const prevTop = el?.scrollTop || 0;
  const oldestId = store.activeMessages[0].telegram_msg_id;
  // Сначала дочитываем более старые сообщения из локального SQLite, и только при нехватке идём в Telegram
  const localRes = await store.fetchMessages(store.activeAccountId, store.activePeerId, {
    beforeId: oldestId,
    sync: false,
    limit: 30,
  });
  if (localRes.count < 30) {
    const nextOldestId = store.activeMessages[0]?.telegram_msg_id || oldestId;
    await store.fetchMessages(store.activeAccountId, store.activePeerId, {
      beforeId: nextOldestId,
      sync: true,
      limit: 30,
    });
  }
  void nextTick(() => {
    if (feedEl.value && prevHeight > 0) {
      feedEl.value.scrollTop = feedEl.value.scrollHeight - prevHeight + prevTop;
    }
  });
}

function onFeedScroll() {
  if (!feedEl.value) return;
  const distFromBottom = feedEl.value.scrollHeight - feedEl.value.scrollTop - feedEl.value.clientHeight;
  showScrollDownBtn.value = distFromBottom > 180;
  if (isPreview.value) return;
  if (store.activeAccountId && store.activePeerId && !isCollapsed.value) {
    scrollStateByChat.set(`${store.activeAccountId}:${store.activePeerId}`, {
      top: feedEl.value.scrollTop,
      atBottom: distFromBottom < 40,
    });
  }
  if (distFromBottom < 40) {
    pendingScrollUnread.value = 0;
    if ((store.activeDialog?.unread_count || 0) > 0) {
      void store.markActiveChatRead();
    }
  }
  if (!store.loadingMessages && canLoadOlderDisplayed.value && feedEl.value.scrollTop < 40) {
    void loadOlderMessages();
  }
}

async function runInChatSearch() {
  inChatResults.value = await store.searchMessagesInChat(inChatQuery.value);
}

function closeInChatSearch() {
  inChatSearchOpen.value = false;
  inChatQuery.value = '';
  inChatResults.value = [];
}

function startReply(msg: MessengerMessage) {
  editingMsg.value = null;
  replyingTo.value = msg;
  inputEl.value?.focus();
}

function startEdit(msg: MessengerMessage) {
  replyingTo.value = null;
  editingMsg.value = msg;
  draftText.value = msg.text;
  inputEl.value?.focus();
}

function cancelReplyOrEdit() {
  replyingTo.value = null;
  if (editingMsg.value) {
    editingMsg.value = null;
    draftText.value = '';
  }
}

async function confirmDeleteMessage(msgId: number) {
  if (!window.confirm('Удалить это сообщение для обеих сторон?')) return;
  await store.deleteMessage(msgId);
}

function autoResizeInput() {
  const el = inputEl.value;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 130)}px`;
}

function onInputChange() {
  autoResizeInput();
  slashSelectedIndex.value = 0;
  if (store.activeAccountId && store.activePeerId && !editingMsg.value) {
    store.setDraft(store.activeAccountId, store.activePeerId, draftText.value);
  }
  store.notifyTyping('typing');
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function attachAnyFile(file: File) {
  if (file.size > 18 * 1024 * 1024) {
    window.alert('Максимальный размер файла — 18 МБ.');
    return;
  }
  const dataUrl = await readFileAsDataUrl(file);
  const mime = file.type || '';
  pendingAttachment.value = {
    dataUrl,
    name: file.name || 'file',
    mimeType: mime,
    size: file.size || 0,
    isImage: mime.startsWith('image/'),
    isVideo: mime.startsWith('video/'),
  };
}

async function onFileSelect(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) await attachAnyFile(file);
  input.value = '';
}

async function onPaste(ev: ClipboardEvent) {
  const items = ev.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.kind === 'file') {
      const file = item.getAsFile();
      if (file) {
        ev.preventDefault();
        await attachAnyFile(file);
        return;
      }
    }
  }
}

async function onDropFile(ev: DragEvent) {
  isDraggingFile.value = false;
  const file = ev.dataTransfer?.files?.[0];
  if (file) await attachAnyFile(file);
}

async function submitMessage() {
  const text = draftText.value.trim();
  if (!text && !pendingAttachment.value) return;
  const accId = store.activeAccountId;
  const peerId = store.activePeerId;

  if (editingMsg.value) {
    if (sending.value) return;
    sending.value = true;
    try {
      await store.editMessage(editingMsg.value.telegram_msg_id, text);
      editingMsg.value = null;
      draftText.value = '';
      void nextTick(autoResizeInput);
    } finally {
      sending.value = false;
    }
    return;
  }

  const replyId = replyingTo.value?.telegram_msg_id || null;
  if (pendingAttachment.value) {
    const att = pendingAttachment.value;
    if (att.isImage) {
      // Мгновенно переносим фото в ленту как оптимистичное сообщение (0ms отклик)
      pendingAttachment.value = null;
      draftText.value = '';
      if (accId && peerId) store.clearDraft(accId, peerId);
      replyingTo.value = null;
      pickerOpen.value = false;
      void nextTick(() => {
        autoResizeInput();
        inputEl.value?.focus();
      });
      scrollToBottom(true);
      void store.sendPhotoMessage(att.dataUrl, att.name, text, replyId).catch(() => {
        showToast('Не удалось отправить фото');
      });
      return;
    }
    if (sending.value) return;
    sending.value = true;
    try {
      await store.sendFileMessage(att.dataUrl, att.name, att.mimeType, text, replyId);
      pendingAttachment.value = null;
      draftText.value = '';
      if (accId && peerId) store.clearDraft(accId, peerId);
      replyingTo.value = null;
      pickerOpen.value = false;
      void nextTick(autoResizeInput);
      scrollToBottom();
    } catch {
      showToast('Не удалось отправить файл');
    } finally {
      sending.value = false;
    }
    return;
  }

  // Мгновенная оптимистичная отправка текста: очищаем поле сразу (0ms задержки),
  // пока сообщение уходит в фоне через store.sendTextMessage
  const prepared = prepareOutgoingFormattedText(text);
  draftText.value = '';
  if (accId && peerId) store.clearDraft(accId, peerId);
  replyingTo.value = null;
  pickerOpen.value = false;
  void nextTick(() => {
    autoResizeInput();
    inputEl.value?.focus();
  });
  scrollToBottom(true);
  void store.sendTextMessage(prepared.text, replyId, prepared.parseMode);
}

async function onSelectBusinessReply(item: TelegramQuickReply) {
  if (store.quickSendInstant) {
    await store.sendTelegramQuickReply(item);
    scrollToBottom();
  } else {
    draftText.value = item.text || `/${item.name}`;
    void nextTick(autoResizeInput);
    inputEl.value?.focus();
  }
}

async function onSelectCrmReply(tpl: CrmQuickReply) {
  const rendered = renderCrmQuickReply(tpl.body, store.activeCustomerContext);
  if (store.quickSendInstant) {
    await store.sendTextMessage(rendered, replyingTo.value?.telegram_msg_id || null);
    replyingTo.value = null;
    scrollToBottom();
  } else {
    draftText.value = rendered;
    void nextTick(autoResizeInput);
    inputEl.value?.focus();
  }
}

async function onSelectBusinessReplyFromPanel(item: TelegramQuickReply) {
  if (props.clientCardMode === 'drawer') closeClientPanel();
  if (mobileView.value === 'client') mobileView.value = 'chat';
  await onSelectBusinessReply(item);
}

async function onSelectCrmReplyFromPanel(tpl: CrmQuickReply) {
  if (props.clientCardMode === 'drawer') closeClientPanel();
  if (mobileView.value === 'client') mobileView.value = 'chat';
  await onSelectCrmReply(tpl);
}

async function applySlashSuggestion(s: { kind: 'business' | 'crm'; item: any }) {
  draftText.value = '';
  if (s.kind === 'business') await onSelectBusinessReply(s.item);
  else await onSelectCrmReply(s.item);
}

async function openStickersTab() {
  pickerTab.value = 'stickers';
  if (!stickerSets.value.length && store.activeAccountId) {
    const res = await store.apiFetch(`/stickers/${encodeURIComponent(store.activeAccountId)}`);
    stickerSets.value = res.sets || [];
  }
}

async function openGifsTab() {
  pickerTab.value = 'gifs';
  if (!savedGifs.value.length && store.activeAccountId) {
    const res = await store.apiFetch(`/gifs/${encodeURIComponent(store.activeAccountId)}`);
    savedGifs.value = res.gifs || [];
  }
}

async function sendStickerOrGif(doc: any) {
  await store.sendDocumentByRef(doc, replyingTo.value?.telegram_msg_id || null);
  pickerOpen.value = false;
  replyingTo.value = null;
  scrollToBottom();
}

// Запись голосового (MediaRecorder -> Opus)
async function startVoiceRecording() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
      ? 'audio/ogg;codecs=opus'
      : 'audio/webm;codecs=opus';
    audioChunks = [];
    recCancelled = false;
    recordingSec.value = 0;
    mediaRecorder = new MediaRecorder(stream, { mimeType: mime });
    mediaRecorder.ondataavailable = (ev) => { if (ev.data.size > 0) audioChunks.push(ev.data); };
    mediaRecorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      if (recCancelled || !audioChunks.length) return;
      const blob = new Blob(audioChunks, { type: mime });
      const dataUrl = await readFileAsDataUrl(new File([blob], 'voice.ogg', { type: mime }));
      await store.sendVoiceMessage(dataUrl, Math.max(1, recordingSec.value), replyingTo.value?.telegram_msg_id || null);
      replyingTo.value = null;
      scrollToBottom();
    };
    mediaRecorder.start();
    recordingVoice.value = true;
    store.notifyTyping('record_voice');
    recTimer = setInterval(() => { recordingSec.value += 1; }, 1000);
  } catch {
    window.alert('Не удалось получить доступ к микрофону.');
  }
}

function stopAndSendVoice() {
  if (recTimer) { clearInterval(recTimer); recTimer = null; }
  recordingVoice.value = false;
  mediaRecorder?.stop();
}

function cancelVoiceRecording() {
  recCancelled = true;
  if (recTimer) { clearInterval(recTimer); recTimer = null; }
  recordingVoice.value = false;
  mediaRecorder?.stop();
  store.notifyTyping('cancel');
}

function toggleClientPanel() {
  if (window.innerWidth <= 768) {
    mobileView.value = mobileView.value === 'client' ? 'chat' : 'client';
  } else if (props.clientPanelOpen !== undefined) {
    emit('update:clientPanelOpen', !props.clientPanelOpen);
  } else {
    showRightPanel.value = !showRightPanel.value;
  }
}

function closeClientPanel() {
  if (window.innerWidth <= 768) mobileView.value = 'chat';
  else if (props.clientPanelOpen !== undefined) emit('update:clientPanelOpen', false);
  else showRightPanel.value = false;
}

const orderCreateOpen = ref(false);
const orderCreateUsername = ref<string | null>(null);
const cashbackModalTarget = ref<{ customerId: string; username: string | null } | null>(null);

function refreshActiveClientContext() {
  if (store.activeAccountId && store.activePeerId) {
    void store.fetchCustomerContext(store.activeAccountId, store.activePeerId, { force: true });
  }
}

function openFullCustomerHub(payload: {
  customerId: string | null;
  username: string | null;
  telegramId: string | null;
  customerName: string | null;
}) {
  const prefill = {
    username: payload.username || payload.telegramId || null,
    telegramId: payload.telegramId || null,
    customerId: payload.customerId || null,
    customerName: payload.customerName || null,
  };
  // В едином рабочем пространстве открываем полный CustomerHubModal из CrmOrders (со всеми банами/настройками)
  if (workspaceStore.openCustomerProfile(prefill)) {
    return;
  }
  hubProfilePrefill.value = {
    username: prefill.username,
    customerId: prefill.customerId,
    customerName: prefill.customerName,
  };
}

function openNativeCreateOrder(payload: { username: string | null }) {
  orderCreateUsername.value = payload.username || null;
  orderCreateOpen.value = true;
}

function openNativeCashbackModal(payload: { customerId: string; username: string | null }) {
  cashbackModalTarget.value = {
    customerId: payload.customerId,
    username: payload.username || null,
  };
}

function handleNativeOrderCreated(order: Order) {
  orderCreateOpen.value = false;
  showToast(`Заказ #${order.order_number} создан`);
  refreshActiveClientContext();
}

function handleHubAction(action: string, context: { customerId?: string | null; username?: string | null }) {
  if (action === 'cashback' && context?.customerId) {
    hubProfilePrefill.value = null;
    openNativeCashbackModal({
      customerId: context.customerId,
      username: context.username || null,
    });
  }
}

watch(
  () => {
    const msgs = displayedMessages.value;
    return msgs.length ? msgs[msgs.length - 1] : null;
  },
  (lastMsg, prevLastMsg) => {
    if (!lastMsg || isCollapsed.value) return;
    if (prevLastMsg && lastMsg.telegram_msg_id === prevLastMsg.telegram_msg_id) return;
    if (isPreview.value) {
      scrollToBottom(false);
      return;
    }
    if (lastMsg.direction === 'out' || !showScrollDownBtn.value) {
      scrollToBottom(Boolean(prevLastMsg));
    } else if (lastMsg.direction === 'in') {
      pendingScrollUnread.value += 1;
    }
  },
);

watch(() => displayedPeerTyping.value, (val) => {
  if (val && !showScrollDownBtn.value && !isCollapsed.value) scrollToBottom(true);
});

watch(
  () => props.workspaceMode,
  (nextMode, prevMode) => {
    if (prevMode === 'expanded' && store.activeAccountId && store.activePeerId && feedEl.value) {
      const dist = feedEl.value.scrollHeight - feedEl.value.scrollTop - feedEl.value.clientHeight;
      scrollStateByChat.set(`${store.activeAccountId}:${store.activePeerId}`, {
        top: feedEl.value.scrollTop,
        atBottom: dist < 40,
      });
    }
    if (nextMode === 'preview') {
      void nextTick(() => {
        if (feedEl.value) feedEl.value.scrollTop = feedEl.value.scrollHeight;
      });
    } else if (nextMode === 'expanded') {
      void nextTick(() => {
        if (!feedEl.value || !store.activeAccountId || !store.activePeerId) return;
        const saved = scrollStateByChat.get(`${store.activeAccountId}:${store.activePeerId}`);
        if (!saved || saved.atBottom) {
          feedEl.value.scrollTop = feedEl.value.scrollHeight;
          showScrollDownBtn.value = false;
          if ((store.activeDialog?.unread_count || 0) > 0) {
            void store.markActiveChatRead();
          }
        } else {
          feedEl.value.scrollTop = saved.top;
          const dist = feedEl.value.scrollHeight - feedEl.value.scrollTop - feedEl.value.clientHeight;
          showScrollDownBtn.value = dist > 180;
        }
      });
    }
  },
);

watch(
  () => props.previewPeerId,
  (nextPeer) => {
    if (isPreview.value && nextPeer) {
      void nextTick(() => {
        if (feedEl.value) feedEl.value.scrollTop = feedEl.value.scrollHeight;
      });
    }
  },
);

const hasAnyOverlay = computed(() => Boolean(
  menuOpen.value
  || msgCtxMenu.value
  || dialogCtxMenu.value
  || authModalOpen.value
  || accountManagerOpen.value
  || analyticsModalOpen.value
  || automationsModalOpen.value
  || deletingDialog.value
  || newChatModalOpen.value
  || forwardingMsg.value
  || lightboxSrc.value
  || hubProfilePrefill.value
  || orderCreateOpen.value
  || cashbackModalTarget.value
  || qrTemplateModalOpen.value,
));

watch(hasAnyOverlay, (val) => {
  emit('overlayOpenChange', val);
});

function focusSearch() {
  void nextTick(() => {
    searchInputEl.value?.focus();
    searchInputEl.value?.select();
  });
}

defineExpose({
  openDialog,
  focusSearch,
  closeAllPopovers,
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown);
  if (recTimer) clearInterval(recTimer);
  if (searchDebounce) clearTimeout(searchDebounce);
  if (prefetchHoverTimer) clearTimeout(prefetchHoverTimer);
  if (toastTimer) clearTimeout(toastTimer);
});
</script>

<style scoped>
/* Кнопки тулбара в стилистике NAVALIVAY CRM («Заказы» / «Обзор») */
.tg-tool-btn,
.tg-circle-btn {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-btn-gray-bg);
  color: var(--tg-btn-gray-ink);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: transform 120ms ease, border-color 140ms ease, background-color 140ms ease, color 140ms ease;
}
.tg-tool-btn:hover,
.tg-circle-btn:hover {
  border-color: var(--tg-accent);
  color: var(--tg-accent);
}
.tg-tool-btn:focus-visible,
.tg-circle-btn:focus-visible,
.tg-theme-toggle:focus-visible,
.tg-new-chat-btn:focus-visible {
  outline: 2px solid #0958ff;
  outline-offset: 2px;
}
.tg-tool-btn.active,
.tg-circle-btn.active {
  color: var(--tg-accent);
  background: var(--tg-accent-soft);
  border-color: var(--tg-dialog-active-border);
}

/* ЛЕВАЯ КОЛОНКА — карточка 19px как колонки на странице «Заказы» */
.tg-left {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-radius: 19px;
  border: 1px solid var(--tg-border);
  box-shadow: var(--tg-card-shadow);
  background: var(--tg-surface);
  overflow: hidden;
}
.tg-crm-body--compact .tg-left {
  border-radius: 0;
  border: 0;
  border-right: 1px solid var(--tg-border);
  box-shadow: none;
}

.tg-left-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 12px 8px;
  flex-shrink: 0;
}
.tg-left-top__main {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.tg-left-heading {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.tg-left-title {
  font-size: 19px;
  font-weight: 800;
  letter-spacing: -0.025em;
  color: var(--tg-ink);
  line-height: 1;
}
.tg-account-chip,
.tg-account-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 138px;
  padding: 4px 9px;
  border-radius: 999px;
  border: 1px solid var(--tg-border);
  background: var(--tg-surface-muted);
  color: var(--tg-ink-secondary);
  font-size: 11.5px;
  font-weight: 600;
}
.tg-account-chip {
  cursor: pointer;
  transition: border-color 140ms ease, color 140ms ease;
}
.tg-account-chip:hover {
  border-color: var(--tg-accent);
  color: var(--tg-ink);
}
.tg-account-chip__caret {
  opacity: 0.65;
  flex-shrink: 0;
}
.tg-account-chip span,
.tg-account-status span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-account-chip__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f59e0b;
  flex-shrink: 0;
}
.tg-account-chip__dot.ok {
  background: var(--tg-success);
  animation: tg-live-pulse 2.2s infinite;
}
.tg-collapsed-alert-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  border: 0;
  background: linear-gradient(115deg, #ff5252, #e11d48);
  color: #ffffff;
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(225, 29, 72, 0.38);
  animation: tg-alert-badge-pulse 1.25s ease-in-out infinite;
}
.tg-collapsed-alert-pill__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #ffffff;
}

.tg-left-top__actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.tg-theme-toggle {
  width: 36px;
  height: 36px;
  padding: 0;
}
.tg-theme-toggle:active {
  transform: scale(0.96);
}

.tg-new-chat-btn {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  border: 0;
  background: var(--tg-accent-gradient);
  color: #ffffff;
  display: grid;
  place-items: center;
  cursor: pointer;
  box-shadow: 0 6px 14px rgba(20, 140, 255, 0.24);
  transition: transform 120ms ease, filter 120ms ease;
}
.tg-new-chat-btn:hover {
  filter: brightness(1.05);
  transform: translateY(-1px);
}
.tg-new-chat-btn:active {
  transform: translateY(0);
}

.tg-left-search {
  padding: 0 12px 8px;
  flex-shrink: 0;
}

.tg-archive-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 8px 10px;
  margin-bottom: 4px;
  border-radius: 13px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--tg-ink);
  text-align: left;
  cursor: pointer;
  transition: background-color 130ms ease, border-color 130ms ease;
}
.tg-archive-row:hover {
  background: var(--tg-surface-hover);
  border-color: var(--tg-border);
}
.tg-archive-row--back {
  color: var(--tg-accent);
  font-size: 13.5px;
}
.tg-archive-ico {
  width: 46px;
  height: 46px;
  border-radius: 13px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
  color: var(--tg-ink-secondary);
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.tg-archive-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.tg-archive-body strong {
  font-size: 13.5px;
  font-weight: 700;
}
.tg-archive-body small {
  font-size: 12px;
  color: var(--tg-ink-secondary);
}
.tg-archive-badge {
  min-width: 22px;
  height: 22px;
  padding: 0 7px;
  border-radius: 999px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border-strong);
  color: var(--tg-ink-secondary);
  font-size: 11.5px;
  font-weight: 700;
  display: inline-grid;
  place-items: center;
}
.tg-muted-ico {
  margin-left: 4px;
  opacity: 0.58;
  vertical-align: -1px;
}

/* Выпадающее меню настроек (в стилистике .crm-orders-menu) */
.tg-menu-wrap {
  position: relative;
}
.tg-dropdown {
  position: absolute;
  top: 42px;
  left: 0;
  z-index: 60;
  width: 282px;
  padding: 7px;
  border-radius: 16px;
  background: var(--tg-surface);
  border: 1px solid var(--tg-border-strong);
  box-shadow: var(--tg-shadow);
  display: flex;
  flex-direction: column;
  gap: 2px;
  animation: tg-pop 120ms ease-out;
}
.tg-dropdown__status {
  margin-left: auto;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
  background: var(--tg-surface-muted);
  color: var(--tg-ink-muted);
}
.tg-dropdown__status--granted {
  background: rgba(22, 163, 74, 0.14);
  color: var(--tg-success);
}
.tg-dropdown__status--denied {
  background: rgba(225, 29, 72, 0.12);
  color: var(--tg-danger-solid);
}
.tg-dropdown__section {
  padding: 6px 10px 4px;
  font-size: 10.5px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: var(--tg-ink-muted);
}
.tg-dropdown__item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  border-radius: 10px;
  border: 0;
  background: transparent;
  color: var(--tg-ink);
  font-size: 13px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms ease;
}
.tg-dropdown__item:hover {
  background: var(--tg-surface-hover);
}
.tg-dropdown__item.active {
  background: var(--tg-accent-soft);
  color: var(--tg-accent);
}
.tg-dropdown__item:disabled {
  opacity: 0.5;
  cursor: default;
}
.tg-dropdown__ico {
  width: 22px;
  display: inline-grid;
  place-items: center;
  color: var(--tg-ink-secondary);
}
.tg-dropdown__label {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.tg-dropdown__label strong {
  font-size: 13px;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-dropdown__label small {
  font-size: 11px;
  color: var(--tg-ink-secondary);
}
.tg-dropdown__sep {
  height: 1px;
  background: var(--tg-border);
  margin: 4px 6px;
}
.tg-dropdown__foot {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 10px 4px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--tg-ink-secondary);
}
.tg-conn-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #e11d48;
}
.tg-conn-dot.ok {
  background: var(--tg-success);
}
.tg-mini-avatar {
  position: relative;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.tg-dot {
  position: absolute;
  right: -1px;
  bottom: -1px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  border: 2px solid var(--tg-surface);
}
.tg-dot--ok {
  background: var(--tg-success);
}
.tg-dot--err {
  background: #e11d48;
}
.tg-switch {
  margin-left: auto;
  width: 32px;
  height: 18px;
  border-radius: 999px;
  background: var(--tg-border-strong);
  position: relative;
  transition: background-color 140ms ease;
}
.tg-switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 3px rgba(8, 27, 75, 0.2);
  transition: transform 140ms ease;
}
.tg-switch.on {
  background: var(--tg-accent);
}
.tg-switch.on::after {
  transform: translateX(14px);
}

/* Поле поиска в стилистике «Заказов» */
.tg-search-pill {
  width: 100%;
  height: 38px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 8px 0 11px;
  border-radius: 11px;
  background: var(--tg-surface-elevated);
  border: 1px solid var(--tg-border-strong);
  transition: border-color 140ms ease, background-color 140ms ease, box-shadow 140ms ease;
}
.tg-search-pill:focus-within {
  border-color: var(--tg-accent);
  background: var(--tg-surface);
  box-shadow: 0 0 0 3px var(--tg-accent-soft);
}
.tg-search-pill__ico {
  color: var(--tg-ink-muted);
  flex-shrink: 0;
}
.tg-search-input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--tg-ink);
  font-size: 13.5px;
  font-weight: 500;
  outline: none;
}
.tg-search-input::placeholder {
  color: var(--tg-ink-muted);
}
.tg-search-clear {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 0;
  background: var(--tg-surface-muted);
  color: var(--tg-ink-secondary);
  font-size: 11px;
  font-weight: 700;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 120ms ease, color 120ms ease;
}
.tg-search-clear:hover {
  background: var(--tg-border-strong);
  color: var(--tg-ink);
}

/* Баннеры соединения и ожидания (контрастные на белом и тёмном фоне) */
.tg-conn-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 12px 8px;
  padding: 7px 10px;
  border-radius: 11px;
  background: #fffbeb;
  border: 1px solid #fde68a;
  color: #b45309;
  font-size: 12px;
  font-weight: 600;
  flex-shrink: 0;
}
.tg-crm[data-theme="dark"] .tg-conn-banner {
  background: rgba(245, 158, 11, 0.14);
  border-color: rgba(245, 158, 11, 0.3);
  color: #fbbf24;
}
.tg-conn-banner__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  animation: tg-pulse 1.1s infinite;
  flex-shrink: 0;
}
.tg-conn-banner button {
  margin-left: auto;
  border: 0;
  border-radius: 7px;
  padding: 3px 9px;
  background: rgba(245, 158, 11, 0.2);
  color: inherit;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}
.tg-conn-banner button:hover {
  background: rgba(245, 158, 11, 0.32);
}

/* Сегментные вкладки папок и фильтров (как переключатели на «Заказах» и «Обзоре») */
.tg-tabs {
  display: flex;
  align-items: center;
  gap: 2px;
  margin: 0 12px 8px;
  padding: 3px;
  border-radius: 12px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
  overflow-x: auto;
  scrollbar-width: none;
  flex-shrink: 0;
}
.tg-tabs::-webkit-scrollbar {
  display: none;
}
.tg-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 10px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--tg-ink-secondary);
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: color 130ms ease, background-color 130ms ease, box-shadow 130ms ease;
}
.tg-tab:hover {
  color: var(--tg-ink);
}
.tg-tab.active {
  background: var(--tg-surface);
  color: var(--tg-ink);
  font-weight: 700;
  box-shadow: 0 2px 8px rgba(8, 27, 75, 0.08);
}
.tg-crm[data-theme="dark"] .tg-tab.active {
  background: var(--tg-surface-elevated);
  color: #ffffff;
  box-shadow: 0 2px 8px rgba(2, 6, 23, 0.35);
}
.tg-tab__badge {
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--tg-accent-gradient);
  color: #fff;
  font-size: 10.5px;
  font-weight: 700;
  display: inline-grid;
  place-items: center;
}
.tg-tab__badge--alert {
  background: linear-gradient(115deg, #ff5252, #e11d48);
  box-shadow: 0 2px 8px rgba(225, 29, 72, 0.35);
  animation: tg-alert-badge-pulse 1.3s ease-in-out infinite;
}

.tg-alert-jump-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin: 0 12px 6px;
  padding: 6px 10px;
  border-radius: 11px;
  background: rgba(239, 68, 68, 0.1);
  border: 1px solid rgba(239, 68, 68, 0.35);
  color: #be123c;
  font-size: 12px;
  font-weight: 600;
  flex-shrink: 0;
}
.tg-crm[data-theme="dark"] .tg-alert-jump-bar {
  background: rgba(244, 63, 94, 0.16);
  border-color: rgba(251, 113, 133, 0.42);
  color: #fda4af;
}
.tg-alert-jump-bar__open {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  padding: 0;
  text-align: left;
  flex: 1;
  min-width: 0;
}
.tg-alert-jump-bar__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #ef4444;
  flex-shrink: 0;
  animation: tg-alert-dot-ring 1.2s ease-out infinite;
}
.tg-alert-jump-bar__snooze {
  border: 0;
  border-radius: 7px;
  padding: 2px 7px;
  background: rgba(239, 68, 68, 0.16);
  color: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  flex-shrink: 0;
}
.tg-empty-reset-btn {
  padding: 6px 12px;
  font-size: 12px;
}
.tg-mini-pill--wait-amber {
  background: #fef3c7;
  color: #b45309;
}
.tg-crm[data-theme="dark"] .tg-mini-pill--wait-amber {
  background: rgba(245, 158, 11, 0.2);
  color: #fbbf24;
}
.tg-mini-pill--wait-red {
  background: #ffe4e6;
  color: #be123c;
}
.tg-crm[data-theme="dark"] .tg-mini-pill--wait-red {
  background: rgba(244, 63, 94, 0.22);
  color: #fb7185;
}

/* Список чатов */
.tg-dialog-list {
  flex: 1;
  overflow-y: auto;
  padding: 6px 8px 84px;
}
.tg-load-more-wrap {
  padding: 8px 4px 4px;
}
.tg-load-more-btn {
  width: 100%;
  min-height: 36px;
  padding: 7px 12px;
  border-radius: 11px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface-elevated);
  color: var(--tg-ink);
  font-size: 12.5px;
  font-weight: 650;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  cursor: pointer;
  transition: border-color 130ms ease, background-color 130ms ease, color 130ms ease;
}
.tg-load-more-btn:hover:not(:disabled) {
  border-color: var(--tg-accent);
  background: var(--tg-primary-soft);
  color: var(--tg-accent);
}
.tg-load-more-btn:disabled {
  opacity: 0.6;
  cursor: default;
}
.tg-load-more-btn--compact {
  min-height: 32px;
  padding: 5px 8px;
  font-size: 11.5px;
  border-radius: 9px;
}
.tg-load-more-btn__meta {
  font-size: 11px;
  font-weight: 600;
  color: var(--tg-ink-muted);
  font-variant-numeric: tabular-nums;
}
.tg-load-more-btn:hover:not(:disabled) .tg-load-more-btn__meta {
  color: var(--tg-accent);
}
.tg-empty-left {
  margin: 12px 6px;
  padding: 28px 16px;
  border-radius: 14px;
  border: 1px dashed var(--tg-border-strong);
  background: var(--tg-surface-elevated);
  text-align: center;
  font-size: 13px;
  font-weight: 500;
  color: var(--tg-ink-secondary);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}
.tg-btn-primary {
  border: 0;
  border-radius: 11px;
  padding: 9px 17px;
  background: var(--tg-accent-gradient);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: var(--tg-accent-glow);
  transition: transform 120ms ease, filter 120ms ease;
}
.tg-btn-primary:hover {
  filter: brightness(1.05);
  transform: translateY(-1px);
}
.tg-btn-primary:active {
  transform: translateY(0);
}
.tg-btn-ghost {
  border: 1px solid var(--tg-border-strong);
  border-radius: 11px;
  padding: 9px 16px;
  background: var(--tg-btn-gray-bg);
  color: var(--tg-btn-gray-ink);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 120ms ease, color 120ms ease;
}
.tg-btn-ghost:hover {
  border-color: var(--tg-accent);
  color: var(--tg-accent);
}

/* Скелетон-загрузчики */
.tg-skeleton-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 2px;
}
.tg-skeleton-dialog {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 8px 10px;
}
.tg-skeleton-dialog__lines {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tg-skel {
  background: linear-gradient(90deg, var(--tg-shimmer-base) 25%, var(--tg-shimmer-hi) 50%, var(--tg-shimmer-base) 75%);
  background-size: 220% 100%;
  animation: tg-shimmer 1.4s infinite linear;
  border-radius: 8px;
}
.tg-skel--av {
  width: 46px;
  height: 46px;
  border-radius: 50%;
  flex-shrink: 0;
}
.tg-skel--title {
  height: 13px;
}
.tg-skel--sub {
  height: 11px;
}

.tg-skeleton-feed {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 0;
}
.tg-skel-bubble {
  height: 44px;
  border-radius: 15px;
  background: linear-gradient(90deg, var(--tg-shimmer-base) 25%, var(--tg-shimmer-hi) 50%, var(--tg-shimmer-base) 75%);
  background-size: 220% 100%;
  animation: tg-shimmer 1.4s infinite linear;
}
.tg-skel-bubble--in {
  align-self: flex-start;
  border-bottom-left-radius: 5px;
}
.tg-skel-bubble--out {
  align-self: flex-end;
  border-bottom-right-radius: 5px;
}

/* Элемент списка диалогов — живая карточка CRM */
.tg-dialog-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 8px 10px;
  margin-bottom: 2px;
  border-radius: 13px;
  border: 1px solid transparent;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.tg-dialog-item:hover {
  background: var(--tg-surface-hover);
}
.tg-dialog-item.active {
  background: var(--tg-dialog-active-bg);
  border-color: var(--tg-dialog-active-border);
}
.tg-dialog-item.active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 9px;
  bottom: 9px;
  width: 3.5px;
  border-radius: 0 4px 4px 0;
  background: var(--tg-accent-gradient);
}
.tg-dialog-item.active .tg-dialog-title {
  color: var(--tg-ink);
  font-weight: 700;
}

/* Автоматическое красное мигание и пульсация чата при входящем сообщении */
.tg-dialog-item--alert {
  border-color: rgba(239, 68, 68, 0.5);
  background: rgba(239, 68, 68, 0.1);
  animation: tg-dialog-alert-pulse 1.5s ease-in-out infinite;
}
.tg-dialog-item--alert-fresh {
  animation-duration: 1.05s;
}
.tg-dialog-item--alert::before {
  content: '';
  position: absolute;
  left: 0;
  top: 7px;
  bottom: 7px;
  width: 3.5px;
  border-radius: 0 4px 4px 0;
  background: linear-gradient(180deg, #ff5252 0%, #e11d48 100%);
}
.tg-dialog-item--alert .tg-dialog-title {
  color: #be123c;
  font-weight: 750;
}
.tg-dialog-item--alert .tg-dialog-time {
  color: #e11d48;
  font-weight: 700;
}
.tg-crm[data-theme="dark"] .tg-dialog-item--alert {
  border-color: rgba(251, 113, 133, 0.55);
  background: rgba(244, 63, 94, 0.16);
  animation: tg-dialog-alert-pulse-dark 1.5s ease-in-out infinite;
}
.tg-crm[data-theme="dark"] .tg-dialog-item--alert-fresh {
  animation-duration: 1.05s;
}
.tg-crm[data-theme="dark"] .tg-dialog-item--alert .tg-dialog-title {
  color: #fda4af;
}
.tg-crm[data-theme="dark"] .tg-dialog-item--alert .tg-dialog-time {
  color: #fb7185;
}
.tg-avatar--alert {
  box-shadow: 0 0 0 2px #ef4444, 0 0 0 4px rgba(239, 68, 68, 0.24);
  animation: tg-avatar-alert-ring 1.3s ease-out infinite;
}

@keyframes tg-dialog-alert-pulse {
  0%, 100% {
    background-color: rgba(239, 68, 68, 0.08);
    border-color: rgba(239, 68, 68, 0.42);
    box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.24);
  }
  50% {
    background-color: rgba(239, 68, 68, 0.24);
    border-color: #ef4444;
    box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.18), 0 4px 14px rgba(225, 29, 72, 0.18);
  }
}

@keyframes tg-dialog-alert-pulse-dark {
  0%, 100% {
    background-color: rgba(244, 63, 94, 0.13);
    border-color: rgba(251, 113, 133, 0.45);
    box-shadow: 0 0 0 0 rgba(244, 63, 94, 0.26);
  }
  50% {
    background-color: rgba(244, 63, 94, 0.32);
    border-color: #fb7185;
    box-shadow: 0 0 0 3px rgba(244, 63, 94, 0.22), 0 4px 16px rgba(244, 63, 94, 0.28);
  }
}

@keyframes tg-avatar-alert-ring {
  0% {
    box-shadow: 0 0 0 2px #ef4444, 0 0 0 2px rgba(239, 68, 68, 0.55);
  }
  70% {
    box-shadow: 0 0 0 2px #ef4444, 0 0 0 8px rgba(239, 68, 68, 0);
  }
  100% {
    box-shadow: 0 0 0 2px #ef4444, 0 0 0 2px rgba(239, 68, 68, 0);
  }
}

@keyframes tg-alert-badge-pulse {
  0%, 100% {
    transform: scale(1);
    box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.65);
  }
  50% {
    transform: scale(1.09);
    box-shadow: 0 0 0 6px rgba(239, 68, 68, 0);
  }
}

@keyframes tg-alert-dot-ring {
  0% {
    box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.72);
  }
  70% {
    box-shadow: 0 0 0 7px rgba(239, 68, 68, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(239, 68, 68, 0);
  }
}

.tg-avatar {
  position: relative;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  color: #fff;
  font-weight: 700;
  font-size: 17px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  user-select: none;
}
.tg-avatar--sm {
  width: 40px;
  height: 40px;
  font-size: 15px;
  cursor: pointer;
}
.tg-online-dot {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--tg-success);
  border: 2px solid var(--tg-surface);
}
.tg-dialog-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.tg-dialog-row1,
.tg-dialog-row2 {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.tg-dialog-title {
  font-size: 14px;
  font-weight: 650;
  letter-spacing: -0.005em;
  color: var(--tg-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-dialog-right1,
.tg-dialog-right2 {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.tg-check-inline {
  display: inline-flex;
  align-items: center;
  color: var(--tg-ink-muted);
}
.tg-check-inline.read {
  color: var(--tg-accent);
}
.tg-dialog-time {
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: var(--tg-ink-muted);
}
.tg-dialog-preview {
  font-size: 13px;
  color: var(--tg-ink-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-draft-prefix {
  color: var(--tg-draft-color);
  font-weight: 700;
}
.tg-typing-inline {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.tg-typing-dots--sm i {
  width: 4.5px;
  height: 4.5px;
}
.tg-typing-text {
  color: var(--tg-accent);
  font-style: normal;
  font-weight: 600;
}
.tg-typing-row {
  margin-top: 4px;
}
.tg-typing-bubble {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px !important;
  min-height: 32px;
}
.tg-typing-bubble-label {
  font-size: 13px;
  color: var(--tg-ink-secondary);
}
.tg-typing-dots {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.tg-typing-dots i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--tg-accent);
  display: block;
  animation: tgTypingBounce 1.15s infinite ease-in-out;
}
.tg-typing-dots i:nth-child(2) {
  animation-delay: 0.16s;
}
.tg-typing-dots i:nth-child(3) {
  animation-delay: 0.32s;
}
@keyframes tgTypingBounce {
  0%, 80%, 100% {
    transform: translateY(0);
    opacity: 0.45;
  }
  40% {
    transform: translateY(-3px);
    opacity: 1;
  }
}
.tg-unread-pill,
.tg-badge {
  min-width: 21px;
  height: 21px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--tg-accent-gradient);
  color: #fff;
  font-size: 11.5px;
  font-weight: 700;
  display: inline-grid;
  place-items: center;
}
.tg-unread-pill--alert {
  background: linear-gradient(115deg, #ff5252, #e11d48);
  box-shadow: 0 3px 10px rgba(225, 29, 72, 0.42);
  animation: tg-alert-badge-pulse 1.25s ease-in-out infinite;
}
.tg-dialog-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 3px;
}
.tg-mini-pill {
  padding: 1.5px 7px;
  border-radius: 6px;
  font-size: 10.5px;
  font-weight: 700;
}
.tg-mini-pill--order {
  background: var(--tg-accent-soft);
  color: var(--tg-accent);
}
.tg-mini-pill--viewer {
  background: #fef3c7;
  color: #b45309;
}
.tg-crm[data-theme="dark"] .tg-mini-pill--viewer {
  background: rgba(245, 158, 11, 0.2);
  color: #fbbf24;
}

/* ЦЕНТРАЛЬНАЯ КОЛОНКА — карточка 19px */
.tg-center {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  position: relative;
  border-radius: 19px;
  border: 1px solid var(--tg-border);
  box-shadow: var(--tg-card-shadow);
  overflow: hidden;
}
.tg-crm-body--compact .tg-center {
  border-radius: 0;
  border: 0;
  box-shadow: none;
}
.tg-center--drop {
  outline: 2px dashed var(--tg-accent);
  outline-offset: -8px;
}
.tg-center-empty {
  flex: 1;
  display: grid;
  place-items: center;
  padding: 24px;
}

/* Пустое состояние в стилистике .crm-orders-empty (без нейрослопных светящихся пятен) */
.tg-empty-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 11px;
  max-width: 396px;
  width: 100%;
  padding: 28px 30px 24px;
  border-radius: 18px;
  background: var(--tg-surface);
  border: 1.5px dashed var(--tg-border-strong);
  box-shadow: var(--tg-card-shadow);
  text-align: center;
  animation: tg-pop 180ms ease-out;
}
.tg-empty-card__icon {
  width: 54px;
  height: 54px;
  border-radius: 15px;
  background: var(--tg-accent-soft);
  color: var(--tg-accent);
  display: grid;
  place-items: center;
}
.tg-empty-card h3 {
  margin: 2px 0 0;
  font-size: 16.5px;
  font-weight: 750;
  color: var(--tg-ink);
  letter-spacing: -0.015em;
}
.tg-empty-card p {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--tg-ink-secondary);
}
.tg-empty-card__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}
.tg-empty-shortcuts {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  margin-top: 6px;
  padding-top: 12px;
  border-top: 1px solid var(--tg-border);
  width: 100%;
  font-size: 11.5px;
  color: var(--tg-ink-muted);
}
.tg-empty-shortcuts kbd {
  display: inline-block;
  padding: 2px 6px;
  margin-right: 3px;
  border-radius: 6px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border-strong);
  color: var(--tg-ink-secondary);
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
}

/* Шапка открытого чата */
.tg-chat-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  height: 60px;
  padding: 0 16px;
  background: var(--tg-surface);
  border-bottom: 1px solid var(--tg-border);
  flex-shrink: 0;
  z-index: 6;
}
.tg-sync-pill {
  width: 28px;
  height: 28px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  background: var(--tg-accent-soft);
}
.tg-sync-spinner {
  width: 13px;
  height: 13px;
  border-radius: 50%;
  border: 2px solid var(--tg-accent-soft);
  border-top-color: var(--tg-accent);
  animation: tg-spin 0.75s linear infinite;
}
@keyframes tg-spin {
  to { transform: rotate(360deg); }
}
.tg-chat-header__left,
.tg-chat-header__right {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.tg-mobile-back {
  display: none;
}
.tg-chat-header__info {
  display: flex;
  flex-direction: column;
  min-width: 0;
  cursor: pointer;
}
.tg-chat-header__info strong {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--tg-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-chat-status {
  font-size: 12.5px;
  color: var(--tg-ink-secondary);
}
.tg-status-online {
  color: var(--tg-success);
  font-weight: 600;
}
.tg-presence-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 9px;
  background: #fef3c7;
  border: 1px solid #fde68a;
  color: #b45309;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}
.tg-crm[data-theme="dark"] .tg-presence-pill {
  background: rgba(245, 158, 11, 0.16);
  border-color: rgba(245, 158, 11, 0.3);
  color: #fbbf24;
}
.tg-header-order-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid var(--tg-dialog-active-border);
  background: var(--tg-accent-soft);
  color: var(--tg-accent);
  font-size: 12px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition: filter 120ms ease, transform 110ms ease;
}
.tg-header-order-pill:hover {
  filter: brightness(0.97);
  transform: translateY(-1px);
}
.tg-header-order-pill strong {
  font-weight: 800;
}
.tg-header-order-pill span {
  opacity: 0.85;
  font-size: 11px;
}
.tg-header-order-pill b {
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}

/* Поиск внутри чата */
.tg-inchat-search {
  display: flex;
  gap: 8px;
  padding: 8px 16px;
  background: var(--tg-surface);
  border-bottom: 1px solid var(--tg-border);
}
.tg-inchat-search input {
  flex: 1;
  padding: 7px 12px;
  border-radius: 10px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface-elevated);
  color: var(--tg-ink);
  font-size: 13px;
  outline: none;
}
.tg-inchat-search input:focus {
  border-color: var(--tg-accent);
  background: var(--tg-surface);
}
.tg-mini-btn {
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-btn-gray-bg);
  color: var(--tg-btn-gray-ink);
  border-radius: 10px;
  padding: 5px 12px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.tg-mini-btn:hover {
  border-color: var(--tg-accent);
  color: var(--tg-accent);
}
.tg-inchat-results {
  max-height: 150px;
  overflow-y: auto;
  background: var(--tg-surface);
  border-bottom: 1px solid var(--tg-border);
  display: flex;
  flex-direction: column;
}
.tg-inchat-results button {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 16px;
  border: 0;
  border-bottom: 1px solid var(--tg-border);
  background: transparent;
  color: var(--tg-ink);
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}
.tg-inchat-results button:hover {
  background: var(--tg-surface-hover);
}

/* Лента сообщений */
.tg-feed {
  flex: 1;
  overflow-y: auto;
  padding: 14px 18px 10px;
}
.tg-feed-inner {
  max-width: 740px;
  width: 100%;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.tg-load-older {
  text-align: center;
  margin-bottom: 8px;
}
.tg-load-older button {
  border: 1px solid var(--tg-date-pill-border);
  background: var(--tg-date-pill-bg);
  color: var(--tg-date-pill-text);
  border-radius: 999px;
  padding: 5px 14px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(8, 27, 75, 0.04);
}
.tg-load-older button:hover {
  border-color: var(--tg-accent);
  color: var(--tg-accent);
}

/* Плашка даты */
.tg-date-divider {
  display: flex;
  justify-content: center;
  margin: 10px 0 8px;
}
.tg-date-divider span {
  padding: 4px 13px;
  border-radius: 999px;
  background: var(--tg-date-pill-bg);
  border: 1px solid var(--tg-date-pill-border);
  color: var(--tg-date-pill-text);
  font-size: 12px;
  font-weight: 600;
  box-shadow: 0 2px 8px rgba(8, 27, 75, 0.04);
}

.tg-msg-row {
  display: flex;
  justify-content: flex-start;
  margin-top: 6px;
  animation: tg-msg-in 150ms ease-out;
}
.tg-msg-row--grouped {
  margin-top: 2px;
}
.tg-msg-row--out {
  justify-content: flex-end;
}
.tg-msg-row--highlight .tg-bubble {
  box-shadow: 0 0 0 2px var(--tg-accent);
}

/* Пузыри сообщений — чистые карточки NAVALIVAY CRM без мультяшных хвостиков */
.tg-bubble {
  position: relative;
  max-width: min(510px, 82%);
  padding: 8px 13px 7px;
  border-radius: 15px;
  font-size: 14px;
  line-height: 1.45;
  word-break: break-word;
  transition: box-shadow 140ms ease;
}
.tg-bubble--in {
  background: var(--tg-bubble-in);
  border: 1px solid var(--tg-bubble-in-border);
  color: var(--tg-ink);
  box-shadow: var(--tg-bubble-in-shadow);
}
.tg-bubble--out {
  background: var(--tg-bubble-out-bg);
  border: 1px solid var(--tg-bubble-out-border);
  color: var(--tg-bubble-out-text);
  box-shadow: var(--tg-bubble-out-shadow);
}
.tg-bubble--in.tg-bubble--tail {
  border-bottom-left-radius: 5px;
}
.tg-bubble--out.tg-bubble--tail {
  border-bottom-right-radius: 5px;
}
.tg-bubble--sticker {
  background: transparent !important;
  border: 0 !important;
  box-shadow: none !important;
  padding: 2px;
}

.tg-reply-quote {
  display: block;
  width: 100%;
  text-align: left;
  border: 0;
  border-left: 2.5px solid var(--tg-accent);
  background: var(--tg-accent-soft);
  color: inherit;
  padding: 5px 9px;
  border-radius: 7px;
  font-size: 12.5px;
  font-weight: 500;
  margin-bottom: 5px;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-bubble--out .tg-reply-quote {
  border-left-color: rgba(255, 255, 255, 0.9);
  background: rgba(255, 255, 255, 0.18);
  color: #ffffff;
}

.tg-photo-frame {
  position: relative;
  max-width: 100%;
  max-height: 340px;
  border-radius: 11px;
  overflow: hidden;
  margin-bottom: 4px;
  cursor: zoom-in;
  background: linear-gradient(90deg, var(--tg-shimmer-base) 25%, var(--tg-shimmer-hi) 50%, var(--tg-shimmer-base) 75%);
  background-size: 220% 100%;
  animation: tg-shimmer 1.4s infinite linear;
}
.tg-photo-frame--loaded,
.tg-photo-frame--error {
  animation: none;
  background: rgba(8, 27, 75, 0.08);
}
.tg-photo-frame--error {
  cursor: pointer;
}
.tg-photo-thumb {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(14px) scale(1.08);
  pointer-events: none;
}
.tg-msg-photo {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: 340px;
  object-fit: cover;
  border-radius: 11px;
  opacity: 0;
  transition: opacity 220ms ease;
}
.tg-msg-photo.loaded {
  opacity: 1;
}
.tg-photo-loader {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgba(8, 27, 75, 0.18);
  pointer-events: none;
}
.tg-photo-spinner {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 3px solid rgba(255, 255, 255, 0.28);
  border-top-color: #ffffff;
  background: rgba(8, 27, 75, 0.36);
  backdrop-filter: blur(6px);
  animation: tg-spin 0.78s linear infinite;
}
.tg-photo-retry {
  position: absolute;
  inset: 0;
  border: 0;
  background: rgba(8, 27, 75, 0.72);
  color: #f8fafc;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 12px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  text-align: center;
}
.tg-photo-retry small {
  font-size: 11.5px;
  font-weight: 400;
  opacity: 0.82;
}
.tg-msg-sticker {
  max-width: 160px;
  max-height: 160px;
  display: block;
}
.tg-msg-gif {
  max-width: 240px;
  max-height: 240px;
  border-radius: 11px;
  display: block;
  margin-bottom: 4px;
}
.tg-msg-doc {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 7px 11px;
  border-radius: 11px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
  color: inherit;
  text-decoration: none;
  margin-bottom: 4px;
  transition: border-color 120ms ease;
}
.tg-msg-doc:hover {
  border-color: var(--tg-accent);
}
.tg-bubble--out .tg-msg-doc {
  background: rgba(255, 255, 255, 0.16);
  border-color: rgba(255, 255, 255, 0.24);
  color: #ffffff;
}
.tg-msg-doc__ico {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: var(--tg-accent-soft);
  color: var(--tg-accent);
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.tg-bubble--out .tg-msg-doc__ico {
  background: rgba(255, 255, 255, 0.22);
  color: #ffffff;
}
.tg-msg-doc__meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.tg-msg-doc__meta strong {
  font-size: 13px;
  font-weight: 650;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-msg-doc__meta small {
  font-size: 11px;
  opacity: 0.78;
}

.tg-msg-text-wrap {
  white-space: pre-wrap;
}
.tg-msg-link {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.tg-bubble--in .tg-msg-link {
  color: var(--tg-accent);
}
.tg-msg-meta-inline {
  float: right;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin: 5px 0 -2px 10px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  opacity: 0.72;
  user-select: none;
}
.tg-bubble--out .tg-msg-meta-inline {
  opacity: 0.88;
}
.tg-msg-foot {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  margin-top: 3px;
  opacity: 0.75;
}
.tg-bubble--out .tg-msg-foot {
  opacity: 0.9;
}
.tg-check {
  display: inline-flex;
  align-items: center;
  opacity: 0.88;
}
.tg-check.read {
  color: var(--tg-check-read);
  opacity: 1;
}
.tg-edited {
  font-style: italic;
}

.tg-reactions {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 6px;
}
.tg-reaction-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid var(--tg-border);
  background: var(--tg-surface-muted);
  color: var(--tg-ink);
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: transform 120ms ease, background-color 120ms ease, border-color 120ms ease;
}
.tg-reaction-pill:hover {
  transform: scale(1.05);
  border-color: var(--tg-accent);
}
.tg-bubble--out .tg-reaction-pill {
  background: rgba(255, 255, 255, 0.18);
  border-color: rgba(255, 255, 255, 0.25);
  color: #ffffff;
}
.tg-reaction-pill.chosen {
  background: var(--tg-accent-soft);
  border-color: var(--tg-accent);
  color: var(--tg-accent);
}
.tg-bubble--out .tg-reaction-pill.chosen {
  background: rgba(255, 255, 255, 0.32);
  border-color: rgba(255, 255, 255, 0.65);
  color: #ffffff;
}

.tg-msg-actions {
  position: absolute;
  top: -17px;
  right: 10px;
  display: flex;
  align-items: center;
  gap: 1px;
  background: var(--tg-surface);
  border: 1px solid var(--tg-border-strong);
  border-radius: 11px;
  padding: 2px 5px;
  box-shadow: var(--tg-shadow);
  z-index: 8;
  opacity: 0;
  transform: translateY(4px) scale(0.97);
  pointer-events: none;
  transition: opacity 130ms ease, transform 140ms ease;
}
.tg-bubble--out .tg-msg-actions {
  right: auto;
  left: 10px;
}
.tg-bubble:hover .tg-msg-actions,
.tg-msg-actions:focus-within {
  opacity: 1;
  transform: translateY(0) scale(1);
  pointer-events: auto;
}
.tg-msg-actions__sep {
  width: 1px;
  height: 14px;
  background: var(--tg-border-strong);
  margin: 0 3px;
}
.tg-msg-actions button {
  border: 0;
  background: transparent;
  color: var(--tg-ink);
  font-size: 13px;
  cursor: pointer;
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border-radius: 7px;
  transition: background-color 110ms ease, transform 110ms ease;
}
.tg-msg-actions button:hover {
  background: var(--tg-surface-hover);
  transform: scale(1.1);
}

/* НИЖНИЙ БЛОК ВВОДА СООБЩЕНИЯ */
.tg-bottom-wrap {
  padding: 6px 16px 14px;
  flex-shrink: 0;
}
.tg-bottom-inner {
  position: relative;
  max-width: 740px;
  width: 100%;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tg-composer-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}
.tg-composer-pill {
  flex: 1;
  min-width: 0;
  background: var(--tg-surface);
  border: 1px solid var(--tg-border-strong);
  border-radius: 15px;
  box-shadow: 0 6px 20px rgba(8, 27, 75, 0.06);
  overflow: hidden;
  transition: border-color 140ms ease, box-shadow 140ms ease;
}
.tg-crm[data-theme="dark"] .tg-composer-pill {
  box-shadow: 0 8px 24px rgba(2, 6, 23, 0.36);
}
.tg-composer-pill:focus-within {
  border-color: var(--tg-accent);
  box-shadow: 0 6px 20px rgba(24, 93, 255, 0.1), 0 0 0 3px var(--tg-accent-soft);
}
.tg-composer-line {
  display: flex;
  align-items: flex-end;
  gap: 3px;
  padding: 4px 8px;
  min-height: 46px;
}
.tg-composer-ico {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  border: 0;
  background: transparent;
  color: var(--tg-ink-secondary);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: color 130ms ease, background-color 130ms ease;
}
.tg-composer-ico:hover {
  color: var(--tg-ink);
  background: var(--tg-surface-hover);
}
.tg-composer-ico.active {
  color: var(--tg-accent);
  background: var(--tg-accent-soft);
}

.tg-input {
  flex: 1;
  min-width: 0;
  resize: none;
  border: 0;
  background: transparent;
  color: var(--tg-ink);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.42;
  padding: 8px 4px;
  max-height: 130px;
  outline: none;
}
.tg-input::placeholder {
  color: var(--tg-ink-muted);
}

/* Акцентная кнопка отправки / микрофона в стилистике кнопок NAVALIVAY */
.tg-fab-btn {
  width: 46px;
  height: 46px;
  border-radius: 14px;
  border: 0;
  background: var(--tg-accent-gradient);
  color: #fff;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
  box-shadow: var(--tg-accent-glow);
  transition: filter 130ms ease, transform 120ms ease;
}
.tg-fab-btn:hover {
  filter: brightness(1.05);
  transform: translateY(-1px);
}
.tg-fab-btn:active {
  transform: translateY(0) scale(0.97);
}
.tg-fab-btn:disabled {
  opacity: 0.55;
  cursor: default;
  transform: none;
}
.tg-fab-btn--rec {
  background: var(--tg-danger-gradient);
}

.tg-reply-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px 5px;
  border-bottom: 1px solid var(--tg-border);
  background: var(--tg-surface-elevated);
}
.tg-reply-bar__line {
  width: 3px;
  height: 28px;
  border-radius: 2px;
  background: var(--tg-accent);
  flex-shrink: 0;
}
.tg-reply-bar__body {
  flex: 1;
  min-width: 0;
  font-size: 12px;
}
.tg-reply-bar__body strong {
  color: var(--tg-accent);
  display: block;
}
.tg-reply-bar__body p {
  margin: 1px 0 0;
  color: var(--tg-ink-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-reply-bar__close {
  border: 0;
  background: transparent;
  color: var(--tg-ink-muted);
  cursor: pointer;
  font-size: 15px;
  padding: 4px;
}

.tg-photo-preview {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--tg-border);
  background: var(--tg-surface-elevated);
  font-size: 12px;
}
.tg-photo-preview img {
  width: 42px;
  height: 42px;
  object-fit: cover;
  border-radius: 9px;
}
.tg-photo-preview button {
  margin-left: auto;
  border: 0;
  background: transparent;
  color: var(--tg-ink-muted);
  cursor: pointer;
}

.tg-voice-rec {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 8px;
  height: 36px;
  font-size: 13.5px;
}
.tg-rec-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #e11d48;
  animation: tg-pulse 1s infinite;
}
@keyframes tg-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.25; }
}

/* Slash-меню и пикер */
.tg-slash-menu {
  background: var(--tg-surface);
  border: 1px solid var(--tg-border-strong);
  border-radius: 14px;
  box-shadow: var(--tg-shadow);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.tg-slash-menu button {
  display: flex;
  gap: 10px;
  align-items: baseline;
  padding: 9px 14px;
  border: 0;
  border-bottom: 1px solid var(--tg-border);
  background: transparent;
  color: var(--tg-ink);
  text-align: left;
  font-size: 13px;
  cursor: pointer;
}
.tg-slash-menu button:last-child {
  border-bottom: 0;
}
.tg-slash-menu button:hover,
.tg-slash-menu button.active {
  background: var(--tg-accent-soft);
}
.tg-slash-menu strong {
  color: var(--tg-accent);
  white-space: nowrap;
}
.tg-slash-menu span {
  color: var(--tg-ink-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tg-picker {
  padding: 10px 12px;
  border-radius: 16px;
  background: var(--tg-surface);
  border: 1px solid var(--tg-border-strong);
  box-shadow: var(--tg-shadow);
}
.tg-picker__tabs {
  display: inline-flex;
  gap: 3px;
  padding: 3px;
  border-radius: 10px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
  margin-bottom: 8px;
}
.tg-picker__tabs button {
  border: 0;
  background: transparent;
  color: var(--tg-ink-secondary);
  padding: 5px 12px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
}
.tg-picker__tabs button.active {
  background: var(--tg-surface);
  color: var(--tg-accent);
  box-shadow: 0 2px 6px rgba(8, 27, 75, 0.08);
}
.tg-picker__emojis {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.tg-picker__emojis button {
  border: 0;
  background: transparent;
  font-size: 22px;
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 8px;
}
.tg-picker__emojis button:hover {
  background: var(--tg-surface-hover);
}
.tg-picker__docs {
  max-height: 150px;
  overflow-y: auto;
}
.tg-picker__set-title {
  font-size: 11px;
  font-weight: 700;
  color: var(--tg-ink-muted);
  margin: 6px 0 4px;
}
.tg-picker__set-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.tg-picker__sticker-btn {
  border: 1px solid var(--tg-border);
  background: var(--tg-surface-muted);
  color: var(--tg-ink);
  border-radius: 10px;
  padding: 6px 10px;
  font-size: 16px;
  cursor: pointer;
}
.tg-picker__empty {
  margin: 8px 0;
  font-size: 12px;
  color: var(--tg-ink-muted);
}

.tg-avatar__img {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
  display: block;
}
.tg-msg-video {
  display: block;
  max-width: 100%;
  max-height: 320px;
  border-radius: 10px;
  margin-bottom: 4px;
  background: #000;
}
.tg-file-ico {
  font-size: 22px;
}
.tg-file-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.tg-file-meta strong {
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-file-meta small {
  font-size: 11px;
  color: var(--tg-ink-secondary);
}
.tg-format-bar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px 4px;
  border-bottom: 1px solid var(--tg-border);
}
.tg-format-bar button {
  border: 1px solid var(--tg-border);
  background: var(--tg-surface-muted);
  color: var(--tg-ink);
  border-radius: 7px;
  padding: 3px 9px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.tg-format-bar button:hover {
  background: var(--tg-accent-soft);
  border-color: var(--tg-accent);
  color: var(--tg-accent);
}
.tg-composer-ico--text {
  font-size: 12.5px;
  font-weight: 750;
}
.tg-picker__thumb {
  width: 52px;
  height: 52px;
  object-fit: contain;
  display: block;
}
.tg-picker__gif-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}
.tg-picker__gif-btn {
  border: 1px solid var(--tg-border);
  background: var(--tg-surface-muted);
  border-radius: 10px;
  overflow: hidden;
  padding: 0;
  height: 82px;
  cursor: pointer;
}
.tg-picker__gif-vid {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
:deep(.tg-inline-code) {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12.5px;
  padding: 1px 5px;
  border-radius: 5px;
  background: rgba(8, 27, 75, 0.07);
}
.tg-bubble--out :deep(.tg-inline-code),
.tg-crm[data-theme="dark"] :deep(.tg-inline-code) {
  background: rgba(0, 0, 0, 0.22);
}
:deep(.tg-code-block) {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12.5px;
  padding: 8px 10px;
  margin: 4px 0;
  border-radius: 8px;
  background: rgba(8, 27, 75, 0.06);
  overflow-x: auto;
}
.tg-bubble--out :deep(.tg-code-block),
.tg-crm[data-theme="dark"] :deep(.tg-code-block) {
  background: rgba(0, 0, 0, 0.24);
}
:deep(.tg-quote) {
  margin: 4px 0;
  padding: 4px 10px;
  border-left: 3px solid var(--tg-accent);
  background: var(--tg-accent-soft);
  border-radius: 6px;
}
.tg-bubble--out :deep(.tg-quote) {
  border-left-color: rgba(255, 255, 255, 0.85);
  background: rgba(255, 255, 255, 0.18);
}
:deep(.tg-spoiler) {
  background: currentColor;
  color: transparent;
  border-radius: 4px;
  padding: 0 3px;
  cursor: pointer;
  user-select: none;
  transition: background-color 180ms ease, color 180ms ease;
}
:deep(.tg-spoiler.revealed) {
  background: rgba(24, 93, 255, 0.12);
  color: inherit;
  user-select: text;
}
:deep(.tg-custom-emoji) {
  width: 21px;
  height: 21px;
  vertical-align: -4px;
  display: inline-block;
  object-fit: contain;
}

.tg-status-blocked {
  color: var(--tg-danger-solid);
  font-weight: 700;
}
.tg-unblock-bar {
  width: 100%;
  height: 50px;
  border-radius: 14px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface);
  color: var(--tg-accent);
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.04em;
  cursor: pointer;
  box-shadow: var(--tg-card-shadow);
  transition: background-color 130ms ease, border-color 130ms ease;
}
.tg-unblock-bar:hover {
  background: var(--tg-accent-soft);
  border-color: var(--tg-accent);
}
.tg-picker__premium-btn {
  border: 0;
  background: transparent;
  padding: 4px;
  border-radius: 8px;
  cursor: pointer;
  display: grid;
  place-items: center;
}
.tg-picker__premium-btn:hover {
  background: var(--tg-surface-hover);
}
.tg-picker__premium-img {
  width: 28px;
  height: 28px;
  object-fit: contain;
  display: block;
}

.tg-pinned-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 16px;
  background: var(--tg-surface-elevated);
  border-bottom: 1px solid var(--tg-border);
  flex-shrink: 0;
}
.tg-pinned-bar__main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  border: 0;
  background: transparent;
  color: var(--tg-ink);
  text-align: left;
  cursor: pointer;
  padding: 0;
}
.tg-pinned-bar__line {
  width: 3px;
  height: 28px;
  border-radius: 2px;
  background: var(--tg-accent);
  flex-shrink: 0;
}
.tg-pinned-bar__body {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.tg-pinned-bar__body strong {
  font-size: 12px;
  color: var(--tg-accent);
}
.tg-pinned-bar__body small {
  font-size: 12.5px;
  color: var(--tg-ink-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-pinned-bar__unpin {
  border: 0;
  background: transparent;
  color: var(--tg-ink-muted);
  cursor: pointer;
  font-size: 14px;
  width: 28px;
  height: 28px;
  border-radius: 8px;
}
.tg-pinned-bar__unpin:hover {
  background: var(--tg-surface-hover);
  color: var(--tg-ink);
}
.tg-unread-divider {
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 10px 0;
  padding: 5px 12px;
  background: var(--tg-accent-soft);
  border: 1px solid var(--tg-dialog-active-border);
  border-radius: 9px;
}
.tg-unread-divider span {
  font-size: 12px;
  font-weight: 700;
  color: var(--tg-accent);
}
.tg-msg-row--selectable {
  align-items: center;
  gap: 10px;
  cursor: pointer;
}
.tg-msg-row--selected {
  background: var(--tg-accent-soft);
  border-radius: 12px;
  padding: 2px 6px;
  margin: 2px -6px;
}
.tg-select-check {
  width: 22px;
  height: 22px;
  border-radius: 7px;
  border: 2px solid var(--tg-ink-muted);
  background: transparent;
  color: #fff;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  cursor: pointer;
}
.tg-select-check.checked {
  border-color: var(--tg-accent);
  background: var(--tg-accent);
}
.tg-select-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 15px;
  background: var(--tg-surface);
  border: 1px solid var(--tg-border-strong);
  box-shadow: var(--tg-card-shadow);
}
.tg-select-bar__cancel {
  border: 0;
  background: transparent;
  color: var(--tg-ink-secondary);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.tg-select-bar__count {
  font-size: 13.5px;
  color: var(--tg-ink);
}
.tg-select-bar__actions {
  display: flex;
  gap: 6px;
}
.tg-select-bar__btn {
  border: 0;
  border-radius: 10px;
  padding: 7px 14px;
  background: var(--tg-accent-gradient);
  color: #fff;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}
.tg-select-bar__btn--danger {
  background: var(--tg-danger-gradient);
}
.tg-select-bar__btn:disabled {
  opacity: 0.45;
  cursor: default;
}

.tg-del-choice {
  width: 100%;
  padding: 9px 12px;
  border-radius: 10px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-btn-gray-bg);
  color: var(--tg-btn-gray-ink);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.tg-del-choice--danger {
  background: #fff1f2;
  border-color: #fecdd3;
  color: #e11d48;
}
.tg-crm[data-theme="dark"] .tg-del-choice--danger {
  background: rgba(244, 63, 94, 0.16);
  border-color: rgba(244, 63, 94, 0.36);
  color: #fb7185;
}
.tg-del-choice--ghost {
  background: transparent;
  border-color: transparent;
  color: var(--tg-ink-secondary);
}

/* Глобальный поиск, drag-drop, альбомы */
.tg-global-results {
  border-bottom: 1px solid var(--tg-border);
  max-height: 220px;
  overflow-y: auto;
  background: var(--tg-surface-elevated);
  flex-shrink: 0;
}
.tg-global-results__head {
  padding: 6px 12px 2px;
  font-size: 10.5px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--tg-ink-muted);
}
.tg-global-results__item {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 12px;
  border: 0;
  border-bottom: 1px solid var(--tg-border);
  background: transparent;
  color: var(--tg-ink);
  text-align: left;
  cursor: pointer;
}
.tg-global-results__item:hover {
  background: var(--tg-surface-hover);
}
.tg-global-results__top {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-size: 12.5px;
}
.tg-global-results__top small {
  color: var(--tg-ink-muted);
  font-size: 11px;
}
.tg-global-results__text {
  font-size: 12px;
  color: var(--tg-ink-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-drop-overlay {
  position: absolute;
  inset: 0;
  z-index: 40;
  background: rgba(8, 27, 75, 0.32);
  backdrop-filter: blur(4px);
  display: grid;
  place-items: center;
  pointer-events: none;
}
.tg-drop-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 28px 36px;
  border-radius: 18px;
  border: 2px dashed var(--tg-accent);
  background: var(--tg-surface);
  color: var(--tg-ink);
  box-shadow: var(--tg-shadow);
  font-size: 14px;
}
.tg-drop-card span {
  font-size: 12px;
  color: var(--tg-ink-secondary);
}
.tg-inchat-date {
  max-width: 140px;
  padding: 5px 8px !important;
  font-size: 12px !important;
}
.tg-bubble--album {
  padding: 4px;
  max-width: min(360px, 82%);
}
.tg-album-grid {
  display: grid;
  gap: 3px;
  border-radius: 11px;
  overflow: hidden;
}
.tg-album-grid--2 {
  grid-template-columns: 1fr 1fr;
}
.tg-album-grid--many {
  grid-template-columns: 1fr 1fr;
}
.tg-album-img {
  width: 100%;
  height: 150px;
  object-fit: cover;
  display: block;
  cursor: zoom-in;
}
.tg-album-caption {
  padding: 6px 7px 0;
}
.tg-send-clock {
  display: inline-flex;
  align-items: center;
  opacity: 0.85;
}
.tg-send-err {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 0;
  background: #e11d48;
  color: #fff;
  font-size: 11px;
  font-weight: 800;
  display: inline-grid;
  place-items: center;
  cursor: pointer;
}

.tg-pin-svg {
  color: var(--tg-ink-muted);
  opacity: 0.8;
}

/* Контекстное меню (в стилистике .crm-orders-menu) */
.tg-ctx-menu {
  position: fixed;
  z-index: 160;
  min-width: 218px;
  padding: 6px;
  border-radius: 15px;
  background: var(--tg-surface);
  border: 1px solid var(--tg-border-strong);
  box-shadow: var(--tg-shadow);
  display: flex;
  flex-direction: column;
  gap: 2px;
  animation: tg-pop 110ms ease-out;
}
.tg-ctx-reactions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 3px 4px;
  gap: 2px;
}
.tg-ctx-reactions button {
  border: 0;
  background: transparent;
  font-size: 19px;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  cursor: pointer;
  display: grid;
  place-items: center;
  transition: transform 110ms ease, background-color 110ms ease;
}
.tg-ctx-reactions button:hover {
  transform: scale(1.18);
  background: var(--tg-surface-hover);
}
.tg-ctx-sep {
  height: 1px;
  background: var(--tg-border);
  margin: 3px 6px;
}
.tg-ctx-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  border-radius: 9px;
  border: 0;
  background: transparent;
  color: var(--tg-ink);
  font-size: 13px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}
.tg-ctx-item:hover {
  background: var(--tg-surface-hover);
}
.tg-ctx-item--danger {
  color: var(--tg-danger-solid);
}
.tg-ctx-item--danger:hover {
  background: rgba(225, 29, 72, 0.1);
}
.tg-toast {
  position: fixed;
  left: 50%;
  bottom: 26px;
  transform: translateX(-50%);
  z-index: 180;
  padding: 9px 18px;
  border-radius: 12px;
  background: #081b4b;
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  box-shadow: 0 10px 28px rgba(8, 27, 75, 0.28);
  animation: tg-toast-in 160ms ease-out;
  pointer-events: none;
}

/* Кнопка скролла вниз и модалки */
.tg-scroll-down-btn {
  position: sticky;
  bottom: 14px;
  left: calc(100% - 52px);
  width: 42px;
  height: 42px;
  border-radius: 12px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface);
  color: var(--tg-ink);
  display: grid;
  place-items: center;
  cursor: pointer;
  box-shadow: var(--tg-shadow);
  z-index: 10;
  transition: transform 120ms ease, border-color 120ms ease, color 120ms ease;
}
.tg-scroll-down-btn:hover {
  border-color: var(--tg-accent);
  color: var(--tg-accent);
  transform: translateY(-2px);
}
.tg-scroll-down-badge {
  position: absolute;
  top: -7px;
  right: -5px;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--tg-accent-gradient);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  display: inline-grid;
  place-items: center;
  box-shadow: 0 3px 8px rgba(24, 93, 255, 0.3);
}
.tg-fwd-backdrop {
  position: fixed;
  inset: 0;
  z-index: 140;
  background: rgba(8, 27, 75, 0.46);
  backdrop-filter: blur(3px);
  display: grid;
  place-items: center;
  padding: 16px;
}
.tg-fwd-modal {
  width: 100%;
  max-width: 380px;
  max-height: 72vh;
  display: flex;
  flex-direction: column;
  border-radius: 18px;
  background: var(--tg-surface);
  color: var(--tg-ink);
  border: 1px solid var(--tg-border-strong);
  box-shadow: var(--tg-shadow);
  overflow: hidden;
}
.tg-fwd-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 13px 16px;
  border-bottom: 1px solid var(--tg-border);
  font-size: 14.5px;
}
.tg-fwd-head button {
  border: 0;
  background: transparent;
  color: var(--tg-ink-secondary);
  cursor: pointer;
  font-size: 15px;
}
.tg-fwd-search {
  margin: 10px 12px 6px;
  padding: 9px 12px;
  border-radius: 11px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface-elevated);
  color: var(--tg-ink);
  font-size: 13px;
  outline: none;
}
.tg-fwd-search:focus {
  border-color: var(--tg-accent);
  background: var(--tg-surface);
}
.tg-fwd-list {
  flex: 1;
  overflow-y: auto;
  padding: 6px 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.tg-fwd-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 0;
  background: transparent;
  color: var(--tg-ink);
  font-size: 13px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}
.tg-fwd-item:hover {
  background: var(--tg-surface-hover);
}
.tg-fwd-empty {
  text-align: center;
  font-size: 12px;
  color: var(--tg-ink-muted);
  padding: 14px;
}

/* Лайтбокс-галерея */
.tg-lightbox {
  position: fixed;
  inset: 0;
  z-index: 170;
  background: rgba(6, 12, 24, 0.9);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 64px 72px;
  animation: tg-pop 140ms ease-out;
}
.tg-lightbox__bar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 58px;
  padding: 0 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: linear-gradient(180deg, rgba(0, 0, 0, 0.56), transparent);
  color: #fff;
}
.tg-lightbox__counter {
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.92);
}
.tg-lightbox__tools {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tg-lightbox__btn {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  display: grid;
  place-items: center;
  cursor: pointer;
  text-decoration: none;
  transition: background-color 120ms ease, transform 120ms ease;
}
.tg-lightbox__btn:hover {
  background: rgba(255, 255, 255, 0.22);
  transform: scale(1.05);
}
.tg-lightbox__nav {
  position: fixed;
  top: 50%;
  transform: translateY(-50%);
  width: 46px;
  height: 46px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.1);
  backdrop-filter: blur(12px);
  color: #fff;
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background-color 120ms ease, transform 120ms ease;
}
.tg-lightbox__nav:hover {
  background: rgba(255, 255, 255, 0.22);
  transform: translateY(-50%) scale(1.06);
}
.tg-lightbox__nav--prev {
  left: 20px;
}
.tg-lightbox__nav--next {
  right: 20px;
}
.tg-lightbox__img {
  max-width: 100%;
  max-height: 100%;
  border-radius: 14px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
  object-fit: contain;
}
.tg-lightbox__caption {
  position: fixed;
  bottom: 22px;
  left: 50%;
  transform: translateX(-50%);
  max-width: min(640px, 88vw);
  padding: 9px 16px;
  border-radius: 12px;
  background: rgba(8, 27, 75, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #f8fafc;
  font-size: 13.5px;
  line-height: 1.45;
  text-align: center;
  backdrop-filter: blur(14px);
}

/* Режим единого рабочего пространства: collapsed (200px), preview (~50%), expanded (80%), drawer карточки */
.tg-crm-shell--collapsed .tg-left {
  border-radius: 0;
  border: 0;
  border-right: 1px solid var(--tg-border);
  box-shadow: none;
}
.tg-crm-shell--collapsed .tg-center {
  display: none;
}
.tg-crm-shell--collapsed .tg-left-top {
  padding: 10px 10px 6px;
  gap: 6px;
}
.tg-crm-shell--collapsed .tg-left-top__main {
  gap: 7px;
}
.tg-crm-shell--collapsed .tg-left-title {
  font-size: 16px;
}
.tg-crm-shell--collapsed .tg-tool-btn,
.tg-crm-shell--collapsed .tg-new-chat-btn {
  width: 32px;
  height: 32px;
  border-radius: 9px;
}
.tg-crm-shell--collapsed .tg-left-search {
  padding: 0 10px 6px;
}
.tg-collapsed-search-btn {
  width: 100%;
  height: 34px;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface-elevated);
  color: var(--tg-ink-muted);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: border-color 140ms ease, color 140ms ease;
}
.tg-collapsed-search-btn:hover {
  border-color: var(--tg-accent);
  color: var(--tg-ink);
}
.tg-collapsed-search-btn span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-crm-shell--collapsed .tg-dialog-list {
  padding: 4px 6px 84px;
}
.tg-crm-shell--collapsed .tg-dialog-item {
  padding: 6px 7px;
  gap: 8px;
  border-radius: 11px;
}
.tg-crm-shell--collapsed .tg-avatar {
  width: 36px;
  height: 36px;
  font-size: 14px;
}
.tg-crm-shell--collapsed .tg-online-dot {
  width: 10px;
  height: 10px;
}
.tg-crm-shell--collapsed .tg-dialog-title {
  font-size: 13px;
}
.tg-crm-shell--collapsed .tg-unread-pill {
  min-width: 19px;
  height: 19px;
  padding: 0 5px;
  font-size: 10.5px;
}

.tg-dialog-item.preview-active {
  background: var(--tg-surface-hover);
  border-color: var(--tg-border-strong);
}

.tg-center--preview {
  cursor: pointer;
}
.tg-preview-hint-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 9px 14px;
  border-top: 1px solid var(--tg-border);
  background: var(--tg-surface);
  color: var(--tg-ink-secondary);
  font-size: 12px;
  font-weight: 600;
  flex-shrink: 0;
}

.tg-client-drawer-backdrop {
  position: absolute;
  inset: 0;
  z-index: 30;
  background: rgba(8, 27, 75, 0.28);
  display: flex;
  justify-content: flex-end;
  padding: 10px;
}
.tg-client-drawer-wrap {
  width: min(320px, calc(100% - 16px));
  height: 100%;
  min-height: 0;
}

:global(.tg-dropdown--portal) {
  position: fixed !important;
  z-index: 155 !important;
  max-height: min(76dvh, 520px);
  overflow-y: auto;
}

@media (prefers-reduced-motion: reduce) {
  .tg-dialog-item--alert,
  .tg-dialog-item--alert-fresh,
  .tg-avatar--alert,
  .tg-unread-pill--alert,
  .tg-tab__badge--alert,
  .tg-collapsed-alert-pill,
  .tg-alert-jump-bar__dot {
    animation: none !important;
  }
}

@media (max-width: 768px) {
  .tg-left,
  .tg-center {
    border-radius: 0;
    border: 0;
    box-shadow: none;
  }
  .tg-mobile-hidden {
    display: none !important;
  }
  .tg-mobile-back {
    display: grid;
  }
  .tg-presence-pill,
  .tg-header-order-pill span,
  .tg-header-order-pill b {
    display: none;
  }
  .tg-bottom-wrap {
    padding: 4px 8px 10px;
  }
}
</style>

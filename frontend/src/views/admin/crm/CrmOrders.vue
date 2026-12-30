<template>
  <div class="crm-orders-page">
    <div class="crm-orders-content">
      <div
        v-if="userbotDisconnected"
        class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        role="status"
      >
        <span class="font-semibold">Автоуведомления отложены:</span>
        нет связи с Telegram. Отправим клиентам, когда канал восстановится.
      </div>
      <StaffShiftBar ref="staffShiftBarRef">
        <template #financial-close>
          <button type="button" class="crm-reference-button crm-reference-button--danger" data-test="orders-financial-close" ref="financialCloseButtonRef" @click="openFinancialDayClose">
            <svg class="h-4 w-4 shrink-0" width="16" height="16" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4M6 3h12v18l-3-2-3 2-3-2-3 2V3z" /></svg>
            <span>Закрыть финансовый день</span>
          </button>
        </template>
      </StaffShiftBar>
      <div class="crm-orders-heading">
        <div class="crm-orders-title-row">
          <h1 class="crm-orders-title">Заказы</h1>
        </div>
        <!-- Поле сканера штрихкода клиента: USB-сканер «печатает» номер и
             жмёт Enter — открываем модалку выдачи. Работает и ручной ввод. -->
        <form class="crm-scanner" data-test="client-code-scanner" @submit.prevent="submitClientCode">
          <svg class="crm-scanner-icon" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
              d="M3 5h2M3 9h2M3 13h2M3 17h2M7 3v18M11 7v10M14 7v10M17 7v10M20 7v10" />
          </svg>
          <input
            ref="clientCodeInputRef"
            v-model="clientCodeValue"
            @input="onBarcodeInput"
            type="text"
            inputmode="text"
            autocomplete="off"
            placeholder="Сканируйте штрихкод клиента"
            class="crm-scanner-input"
            aria-label="Штрихкод клиента"
            :disabled="isLookingUpClientCode"
          />
          <button
            type="button"
            class="crm-scanner-camera-btn"
            data-test="orders-camera-scan"
            title="Сканировать штрихкод камерой"
            aria-label="Сканировать штрихкод камерой"
            :disabled="isLookingUpClientCode"
            @click="cameraScannerOpen = true"
          >
            <CameraIcon aria-hidden="true" />
          </button>
          <span v-if="isLookingUpClientCode" class="crm-scanner-status" aria-live="polite">Ищем заказ…</span>
          <span v-else-if="lastClientCodeMessage" class="crm-scanner-status" role="status">{{ lastClientCodeMessage }}</span>
        </form>

        <button
          type="button"
          class="crm-orders-cells-chip"
          data-test="orders-cells-chip"
          :aria-label="pickupCellsLoaded
            ? `Ячейки: занято ${pickupCells.occupied} из ${pickupCells.capacity}`
            : loadingPickupCells ? 'Ячейки: загружаются' : 'Ячейки: данные недоступны'"
          title="Показать занятые ячейки самовывоза"
          @click="openPickupCellsModal()"
        >
          <span>Ячейки</span>
          <strong v-if="pickupCellsLoaded">{{ pickupCells.occupied }}/{{ pickupCells.capacity }}</strong>
          <strong v-else-if="loadingPickupCells">…/…</strong>
          <strong v-else>—/—</strong>
        </button>

        <CrmWeatherWidget v-if="BAD_WEATHER_FEATURE_ENABLED" />
        <CrmBadWeatherToggle
          v-if="BAD_WEATHER_FEATURE_ENABLED"
          @toggled="onBadWeatherToggled"
          @error="(msg) => showOrderToast({ kind: 'error', message: msg })"
        />

      </div>

      <div class="crm-orders-toolbar">
          <!-- Создать заказ -->
          <button
            @click="showCreateModal = true"
            class="crm-reference-button crm-reference-button--primary"
            data-test="orders-create"
          >
            <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
            </svg>
            <span>Создать заказ</span>
          </button>

          <!-- Клиент: единый хаб действий -->
          <button
            @click="openCustomerHub()"
            class="crm-reference-button crm-reference-button--gray"
            data-test="orders-customer-hub"
            title="Карточка клиента: блокировка, заметки, приглашения, опт и оплата картой"
          >
            <UserCircleIcon class="h-4 w-4" />
            <span>Клиент</span>
          </button>

          <div class="crm-orders-disclosure" ref="moreDropdownRef" @keydown.esc.stop="moreDropdownOpen = false; moreDropdownRef?.querySelector('button')?.focus()">
            <button type="button" class="crm-reference-button crm-reference-button--gray" data-test="orders-actions-toggle" aria-controls="crm-orders-actions" :aria-expanded="moreDropdownOpen" @click.stop="moreDropdownOpen = !moreDropdownOpen">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" d="M4 7h16M4 12h16M4 17h16" /></svg>
              <span>Действия</span>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="m6 9 6 6 6-6" /></svg>
            </button>
            <div v-if="moreDropdownOpen" id="crm-orders-actions" class="crm-orders-menu crm-orders-actions-menu" @click.stop>
          <CrmButton
            variant="secondary"
            size="sm"
            @click="openCardPaymentsModal(); moreDropdownOpen = false"
          >
            <span>Оплата картой и лимиты</span>
          </CrmButton>

          <!-- Отмененные -->
          <button
            v-if="cancelledOrders.length"
            @click="cancelledModalOpen = true; moreDropdownOpen = false"
            class="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-red-200 bg-gradient-to-r from-red-50 to-rose-50 px-3 py-2 text-sm font-medium text-red-600 shadow-sm transition-all duration-200 hover:from-red-100 hover:to-rose-100"
          >
            <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
            </svg>
            <span>Отмененные</span>
          </button>

          <!-- Выданные (запаролено) -->
          <button
            @click="profitUnlocked ? openDeliveredModal('today') : openPasswordModal(); moreDropdownOpen = false"
            class="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-green-50 px-3 py-2 text-sm font-medium text-emerald-600 shadow-sm transition-all duration-200 hover:from-emerald-100 hover:to-green-100"
          >
            <LockClosedIcon v-if="!profitUnlocked" class="h-4 w-4" />
            <svg v-else class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
            </svg>
            <span>Выданные</span>
          </button>

                <!-- Заголовок -->
                <div class="px-2 py-1.5 mb-2">
                  <h3 class="text-[11px] font-semibold uppercase tracking-[0.2em] text-gray-400">Дополнительно</h3>
                </div>

                <button
                  @click="$router.push('/admin/crm/message-templates'); moreDropdownOpen = false"
                  class="flex w-full items-center gap-3 rounded-xl border border-slate-200/40 bg-gradient-to-br from-slate-50/90 to-gray-50/60 px-3 py-2.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300/50 hover:shadow-md focus:outline-none"
                >
                  <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-100/80 text-blue-500 shadow-sm shadow-blue-200/50">
                    <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                    </svg>
                  </span>
                  <div>
                    <div class="text-sm font-semibold text-slate-800">Шаблоны сообщений</div>
                    <div class="text-xs text-slate-400">Готовые ответы клиентам</div>
                  </div>
                </button>

                <button
                  @click="$router.push('/admin/crm/orders/archive'); moreDropdownOpen = false"
                  class="mt-2 flex w-full items-center gap-3 rounded-xl border border-slate-200/40 bg-gradient-to-br from-slate-50/90 to-gray-50/60 px-3 py-2.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300/50 hover:shadow-md focus:outline-none"
                >
                  <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100/80 text-amber-500 shadow-sm shadow-amber-200/50">
                    <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
                    </svg>
                  </span>
                  <div>
                    <div class="text-sm font-semibold text-slate-800">Архив заказов</div>
                    <div class="text-xs text-slate-400">Старые и завершенные</div>
                  </div>
                </button>
            </div>
          </div>
          <button
            type="button"
            class="crm-card-limit"
            :class="{
              'crm-card-limit--exhausted': toolbarCardLimitState === 'ready' && toolbarCardLimits?.remaining_today_minor === 0,
              'crm-card-limit--unavailable': toolbarCardLimitState === 'error' || toolbarCardLimitState === 'unavailable',
              'crm-card-limit--has-requests': toolbarCardNewRequestCount > 0,
            }"
            data-test="orders-card-limit"
            :aria-busy="refreshingCardLimit || crmStore.loadingCardPaymentAdmin"
            :aria-label="(toolbarCardLimitState === 'ready'
              ? `По карте сегодня осталось ${toolbarCardRemaining}. Открыть оплату картой и лимиты`
              : `${toolbarCardLimitMessage}. Открыть оплату картой и лимиты`)
              + (toolbarCardNewRequestCount > 0 ? `. Новых заявок на увеличение лимита: ${toolbarCardNewRequestCount}` : '')"
            title="Оплата картой и лимиты · остаток учитывает выданные оплаты и резервы"
            @click="openCardPaymentsModal()"
          >
            <span
              v-if="toolbarCardNewRequestCount > 0"
              class="crm-card-limit-request-badge"
              data-test="orders-card-limit-request-count"
              aria-hidden="true"
            >{{ toolbarCardNewRequestCount }}</span>
            <svg class="crm-card-limit-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
              <rect x="3" y="5" width="18" height="14" rx="3" />
              <path d="M3 10h18M7 15h3" stroke-linecap="round" />
            </svg>
            <span class="crm-card-limit-content">
              <span class="crm-card-limit-caption">Карта · сегодня</span>
              <span class="crm-card-limit-summary">
                <strong v-if="toolbarCardLimitState === 'ready'" data-test="orders-card-limit-remaining">{{ toolbarCardRemaining }}</strong>
                <span>{{ toolbarCardLimitMessage }}</span>
              </span>
              <span
                v-if="toolbarCardLimitState === 'ready'"
                class="crm-card-limit-track"
                role="progressbar"
                aria-label="Свободная доля дневного лимита оплаты картой"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-valuenow="Math.round(toolbarCardRemainingPercent)"
                :aria-valuetext="`${toolbarCardRemaining} осталось на сегодня`"
              ><span :style="{ width: `${toolbarCardRemainingPercent}%` }" /></span>
              <span v-else class="crm-card-limit-track crm-card-limit-track--unknown" aria-hidden="true" />
            </span>
          </button>
          <label
            class="crm-no-change-toggle"
            :class="{ 'crm-no-change-toggle--active': noChangeEnabled, 'crm-no-change-toggle--loading': noChangeLoading }"
            data-test="orders-no-change-toggle"
            title="Если включено, сразу после «Заказ собран» клиентам с самовывозом, оплатой наличными и суммой, не кратной 5 BYN, отдельным сообщением уйдёт предупреждение (текст настраивается в Настройках → Сообщения клиентам)"
          >
            <input
              type="checkbox"
              class="crm-no-change-checkbox"
              :checked="noChangeEnabled"
              :disabled="noChangeLoading"
              @change="toggleNoChange"
            />
            <span>Нет сдачи</span>
          </label>
        <span class="crm-orders-toolbar-spacer" aria-hidden="true" />
          <div class="crm-refresh-control">
          <span class="crm-sync-status" :class="{ 'crm-sync-status--warning': !syncHealthy }" role="status" aria-live="polite" data-test="orders-sync-status"><span class="crm-sync-status-dot" aria-hidden="true"></span>{{ syncStatus }}</span>
          <!-- Обновить -->
          <CrmButton
            class="crm-reference-button crm-reference-button--gray"
            variant="secondary"
            size="sm"
            refresh-icon
            :loading="isRefreshing"
            loading-label="Обновляем..."
            @click="deferClick(refreshOrdersManually)"
          >
            <span>Обновить</span>
          </CrmButton>
          </div>

          <!-- Dropdown: Настройки -->
          <div class="crm-orders-disclosure crm-orders-other" ref="settingsDropdownRef" @keydown.esc.stop="settingsDropdownOpen = false; settingsDropdownRef?.querySelector('button')?.focus()">
            <button
              type="button"
              @click.stop="settingsDropdownOpen = !settingsDropdownOpen; refreshNotificationPermission()"
              title="Остальное"
              aria-controls="crm-orders-settings"
              :aria-expanded="settingsDropdownOpen"
              class="inline-flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-2 text-sm font-medium transition-all duration-200"
              :class="
                hasActiveSettings
                  ? 'border-emerald-200 bg-gradient-to-r from-emerald-50 to-green-50 text-emerald-700 shadow-sm'
                  : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:border-gray-300'
              "
            >
              <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              <span>Остальное</span>
              <svg
                class="h-3 w-3 transition-transform duration-200"
                :class="{ 'rotate-180': settingsDropdownOpen }"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            <Transition
              enter-active-class="transition ease-out duration-150"
              enter-from-class="transform opacity-0 scale-95 -translate-y-1"
              enter-to-class="transform opacity-100 scale-100 translate-y-0"
              leave-active-class="transition ease-in duration-100"
              leave-from-class="transform opacity-100 scale-100 translate-y-0"
              leave-to-class="transform opacity-0 scale-95 -translate-y-1"
            >
              <div
                v-if="settingsDropdownOpen"
                id="crm-orders-settings"
                class="crm-orders-menu"
                @click.stop
              >
                <!-- Заголовок -->
                <div class="px-2 py-1.5 mb-2">
                  <h3 class="text-[11px] font-semibold uppercase tracking-[0.2em] text-gray-400">Уведомления</h3>
                </div>

                <!-- Автообновление -->
                <button
                  type="button"
                  :aria-pressed="autoRefreshEnabled"
                  @click="crmStore.setAutoRefreshEnabled(!autoRefreshEnabled)"
                  class="flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-all duration-200 hover:-translate-y-0.5 focus:outline-none"
                  :class="autoRefreshEnabled
                    ? 'border-emerald-200/60 bg-gradient-to-br from-emerald-50/90 to-green-50/60 shadow-lg shadow-emerald-100/50'
                    : 'border-slate-200/40 bg-gradient-to-br from-slate-50/90 to-gray-50/60 hover:border-slate-300/50 hover:shadow-md'"
                >
                  <div class="flex items-center gap-3">
                    <span
                      class="flex h-9 w-9 items-center justify-center rounded-xl transition-all"
                      :class="autoRefreshEnabled ? 'bg-emerald-100/80 text-emerald-600 shadow-sm shadow-emerald-200/50' : 'bg-slate-100/80 text-slate-500'"
                    >
                      <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                      </svg>
                    </span>
                    <div>
                      <div class="text-sm font-semibold text-slate-800">Автообновление</div>
                    </div>
                  </div>
                  <div
                    class="relative h-6 w-11 rounded-full transition-colors duration-200"
                    :class="autoRefreshEnabled ? 'bg-emerald-500' : 'bg-slate-300'"
                  >
                    <div
                      class="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all duration-200"
                      :class="autoRefreshEnabled ? 'left-[22px]' : 'left-0.5'"
                    />
                  </div>
                </button>

                <!-- Уведомления -->
                <button
                  @click="crmStore.setNotificationsEnabled(!notificationsEnabled)"
                  :disabled="!notificationsSupported || notificationPermissionDenied"
                  class="mt-2 flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-all duration-200 hover:-translate-y-0.5 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
                  :class="notificationsEnabled
                    ? 'border-sky-200/60 bg-gradient-to-br from-sky-50/90 to-blue-50/60 shadow-lg shadow-sky-100/50'
                    : 'border-slate-200/40 bg-gradient-to-br from-slate-50/90 to-gray-50/60 hover:border-slate-300/50 hover:shadow-md'"
                >
                  <div class="flex items-center gap-3">
                    <span
                      class="flex h-9 w-9 items-center justify-center rounded-xl transition-all"
                      :class="notificationsEnabled ? 'bg-sky-100/80 text-sky-600 shadow-sm shadow-sky-200/50' : 'bg-slate-100/80 text-slate-500'"
                    >
                      <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                      </svg>
                    </span>
                    <div>
                      <div class="text-sm font-semibold text-slate-800">Push-уведомления</div>
                      <div class="text-xs text-slate-400">Браузерные оповещения</div>
                    </div>
                  </div>
                  <div
                    class="relative h-6 w-11 rounded-full transition-colors duration-200"
                    :class="notificationsEnabled ? 'bg-sky-500' : 'bg-slate-300'"
                  >
                    <div
                      class="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all duration-200"
                      :class="notificationsEnabled ? 'left-[22px]' : 'left-0.5'"
                    />
                  </div>
                </button>

                <!-- Звук -->
                <button
                  @click="crmStore.setSoundEnabled(!soundEnabled)"
                  class="mt-2 flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-all duration-200 hover:-translate-y-0.5 focus:outline-none"
                  :class="soundEnabled
                    ? 'border-purple-200/60 bg-gradient-to-br from-purple-50/90 to-violet-50/60 shadow-lg shadow-purple-100/50'
                    : 'border-slate-200/40 bg-gradient-to-br from-slate-50/90 to-gray-50/60 hover:border-slate-300/50 hover:shadow-md'"
                >
                  <div class="flex items-center gap-3">
                    <span
                      class="flex h-9 w-9 items-center justify-center rounded-xl transition-all"
                      :class="soundEnabled ? 'bg-purple-100/80 text-purple-600 shadow-sm shadow-purple-200/50' : 'bg-slate-100/80 text-slate-500'"
                    >
                      <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                      </svg>
                    </span>
                    <div>
                      <div class="text-sm font-semibold text-slate-800">Звук</div>
                      <div class="text-xs text-slate-400">При новом заказе</div>
                    </div>
                  </div>
                  <div
                    class="relative h-6 w-11 rounded-full transition-colors duration-200"
                    :class="soundEnabled ? 'bg-purple-500' : 'bg-slate-300'"
                  >
                    <div
                      class="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all duration-200"
                      :class="soundEnabled ? 'left-[22px]' : 'left-0.5'"
                    />
                  </div>
                </button>

                <!-- Разрешить уведомления (если нужно) -->
                <template v-if="notificationPermissionStatus === 'default'">
                  <div class="my-3 border-t border-slate-100"></div>
                  <button
                    @click="requestNotificationPermission"
                    class="flex w-full items-center gap-3 rounded-xl border border-orange-200/60 bg-gradient-to-br from-orange-50/90 to-amber-50/60 px-3 py-2.5 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus:outline-none"
                  >
                    <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-100/80 text-orange-500 shadow-sm shadow-orange-200/50">
                      <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                      </svg>
                    </span>
                    <div>
                      <div class="text-sm font-semibold text-orange-700">Разрешить уведомления</div>
                      <div class="text-xs text-orange-500/80">Требуется разрешение браузера</div>
                    </div>
                  </button>
                </template>

                <!-- Статус уведомлений если заблокированы -->
                <template v-if="notificationPermissionStatus === 'denied'">
                  <div class="my-3 border-t border-slate-100"></div>
                  <div class="flex items-center gap-3 rounded-xl border border-red-200/60 bg-gradient-to-br from-red-50/90 to-rose-50/60 px-3 py-2.5">
                    <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-red-100/80 text-red-500">
                      <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                      </svg>
                    </span>
                    <div class="text-xs font-medium text-red-600">
                      Уведомления заблокированы в браузере
                    </div>
                  </div>
                </template>
              </div>
            </Transition>
          </div>

      </div>

      <!-- Розыгрыш отзывов: плашка для менеджеров на доске заказов -->
      <Transition
        enter-active-class="transition ease-out duration-200"
        enter-from-class="opacity-0 -translate-y-2"
        enter-to-class="opacity-100 translate-y-0"
        leave-active-class="transition ease-in duration-150"
        leave-from-class="opacity-100 translate-y-0"
        leave-to-class="opacity-0 -translate-y-2"
      >
        <div
          v-if="crmStore.hasUnseenDraw && crmStore.latestMonthlyDraw"
          class="crm-orders-draw"
        >
          <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div class="flex items-start gap-3">
              <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-600">
                <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.802 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.802-2.034a1 1 0 00-1.175 0l-2.802 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.88 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                </svg>
              </span>
              <div>
                <p class="font-semibold text-violet-900">
                  Розыгрыш за {{ drawPeriodLabel }}
                </p>
                <p class="mt-1 text-sm text-violet-800/90">
                  {{ drawWinnerCountLabel }}
                </p>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              <button
                type="button"
                class="rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-violet-700"
                @click="openReviews"
              >
                Список победителей
              </button>
              <button
                type="button"
                class="rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm font-medium text-violet-700 transition-colors hover:bg-violet-50"
                @click="crmStore.markDrawAsSeen()"
              >
                Понятно
              </button>
            </div>
          </div>
        </div>
      </Transition>

      <!-- Error banner -->
      <Transition
        enter-active-class="transition ease-out duration-200"
        enter-from-class="opacity-0 -translate-y-2"
        enter-to-class="opacity-100 translate-y-0"
        leave-active-class="transition ease-in duration-150"
        leave-from-class="opacity-100 translate-y-0"
        leave-to-class="opacity-0 -translate-y-2"
      >
        <div
          v-if="orderToast"
          :class="[
            'rounded-lg border p-4 shadow-sm',
            orderToast.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50'
              : orderToast.kind === 'info'
                ? 'border-blue-200 bg-blue-50'
                : 'border-red-200 bg-red-50',
          ]"
        >
          <div class="flex items-start gap-3">
            <!-- Иконка под цвет: чек для success, info-точка для info, восклицательный для error -->
            <svg
              v-if="orderToast.kind === 'success'"
              class="h-5 w-5 flex-shrink-0 text-emerald-500"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
            </svg>
            <svg
              v-else-if="orderToast.kind === 'info'"
              class="h-5 w-5 flex-shrink-0 text-blue-500"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <svg
              v-else
              class="h-5 w-5 flex-shrink-0 text-red-500"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <div class="flex-1 space-y-2">
              <p
                :class="[
                  'text-sm font-medium',
                  orderToast.kind === 'success'
                    ? 'text-emerald-800'
                    : orderToast.kind === 'info'
                      ? 'text-blue-800'
                      : 'text-red-800',
                ]"
              >{{ orderToast.message }}</p>
              <a
                v-if="orderToast.action"
                :href="orderToast.action.url"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-1 text-sm font-semibold underline transition"
                :class="orderToast.kind === 'error' ? 'text-red-700 hover:text-red-800' : 'text-blue-700 hover:text-blue-800'"
              >{{ orderToast.action.label }}</a>
              <button
                v-if="orderToast.copyable"
                @click="copyToastValue(orderToast.copyable.value)"
                class="inline-flex items-center gap-1 text-sm font-semibold underline transition"
                :class="orderToast.kind === 'error' ? 'text-red-700 hover:text-red-800' : 'text-blue-700 hover:text-blue-800'"
              >{{ orderToast.copyable.label }}</button>
            </div>
            <button
              @click="dismissOrderToast"
              :class="[
                'inline-flex h-6 w-6 items-center justify-center rounded-full transition',
                orderToast.kind === 'success'
                  ? 'text-emerald-500 hover:bg-emerald-100'
                  : orderToast.kind === 'info'
                    ? 'text-blue-500 hover:bg-blue-100'
                    : 'text-red-500 hover:bg-red-100',
              ]"
            >
              <svg
                class="h-4 w-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>
        </div>
      </Transition>

      <div
        v-if="loadingOrders"
        class="flex min-h-[420px] items-center justify-center rounded-xl border border-dashed border-blue-200 bg-white"
      >
        <div class="flex flex-col items-center gap-4">
          <div
            class="h-12 w-12 animate-spin rounded-full border-4 border-blue-600 border-r-transparent"
          ></div>
          <p class="text-sm text-gray-500">Загружаем заказы...</p>
        </div>
      </div>

      <div v-else class="space-y-6">
        <div class="crm-orders-board">
          <section
            v-for="column in kanbanColumns"
            :key="column.key"
            class="crm-orders-column"
            :data-column="column.key"
          >
            <header class="crm-orders-column-header">
              <div class="flex items-center justify-between">
                <div>
                  <div class="flex items-center gap-2">
                    <h2 class="crm-orders-column-title inline-flex items-center gap-1.5">
                      <SparklesIcon
                        v-if="column.key === 'new'"
                        class="h-4 w-4 shrink-0 text-amber-500"
                        aria-hidden="true"
                      />
                      <BuildingStorefrontIcon
                        v-else-if="column.key === 'in_progress'"
                        class="h-4 w-4 shrink-0 text-blue-600"
                        aria-hidden="true"
                      />
                      <TruckIcon
                        v-else
                        class="h-4 w-4 shrink-0 text-rose-500"
                        aria-hidden="true"
                      />
                      {{ column.label }}
                    </h2>
                  </div>
                  <p class="text-xs text-gray-500">{{ column.description }}</p>
                </div>
                <div class="flex items-center gap-2">
                  <span
                    :class="[
                      'rounded-full px-2 py-1 text-xs font-semibold',
                      column.badgeClass,
                    ]"
                  >
                    {{ column.orders.length }}
                  </span>
                  <span
                    v-if="column.key === 'new' && unseenOrdersCount > 0"
                    class="inline-flex items-center rounded-full bg-red-100 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-red-700"
                  >
                    +{{ unseenOrdersCount }}
                  </span>
                  <span
                    v-if="column.key === 'new' && crmStore.actionRequiredCount > 0"
                    class="inline-flex items-center rounded-full bg-orange-100 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-orange-700"
                    title="Изменённые или отменённые заказы"
                  >
                    +{{ crmStore.actionRequiredCount }}
                  </span>
                </div>
              </div>
            </header>
            <div
              class="crm-orders-column-body"
              :class="[
                activeDropColumn === column.key
                  ? 'bg-blue-50/60 ring-2 ring-blue-300 ring-offset-2'
                  : '',
              ]"
              @dragover.prevent="onDragOver(column.key)"
              @dragenter.prevent="onDragOver(column.key)"
              @dragleave.prevent="onDragLeave(column.key)"
              @drop.prevent="onDrop(column.key)"
            >
              <div v-if="column.orders.length === 0" class="crm-orders-empty">
                <span class="crm-orders-empty-symbol" aria-hidden="true">{{ column.key === 'delivery' ? '⇢' : column.key === 'in_progress' ? '⬡' : '▤' }}</span>
                <b>Нет заказов в этом статусе</b>
                <span>{{ column.key === 'delivery' ? 'Здесь появятся собранные заказы, готовые к доставке' : column.key === 'in_progress' ? 'Здесь появятся собранные заказы, готовые к выдаче клиенту' : 'Здесь появятся новые заказы, которые необходимо собрать' }}</span>
              </div>

              <article
                v-for="order in column.orders"
                :key="order.id"
                :data-order-id="order.id"
                class="order-card cursor-grab border border-gray-200 bg-white transition active:cursor-grabbing"
                :class="[
                  order.delivery_type === 'delivery'
                    ? 'border-rose-200 ring-1 ring-rose-100'
                    : '',
                  unseenOrderIds.has(order.id)
                    ? 'ring-2 ring-amber-400 border-amber-300 bg-amber-50/50'
                    : '',
                  unseenOrderIds.has(order.id) && newOrderHighlight
                    ? 'animate-pulse'
                    : '',
                  order.needs_manager_action && order.manager_action_type === 'cancelled_by_customer'
                    ? 'ring-2 ring-red-400 border-red-300 bg-red-50/30'
                    : '',
                  order.needs_manager_action && order.manager_action_type === 'modified'
                    ? 'ring-2 ring-orange-400 border-orange-300 bg-orange-50/30'
                    : '',
                  order.auto_notification?.status === 'pending_retry' && !order.needs_manager_action
                    ? 'ring-2 ring-amber-300 border-amber-200 bg-amber-50/40'
                    : '',
                  order.auto_notification?.status === 'failed' && !order.needs_manager_action
                    ? 'ring-2 ring-red-400 border-red-300 bg-red-50/30'
                    : '',
                ]"
                :draggable="!order.needs_manager_action && updatingOrderId !== order.id"
                @dragstart="onDragStart(order)"
                @dragend="onDragEnd"
              >
                <div class="order-card-crown">
                  <span class="order-card-cell" :aria-label="order.pickup_cell_number ? `Ячейка ${order.pickup_cell_number}` : `Заказ ${order.order_number}`" :title="order.pickup_cell_number ? `Ячейка ${order.pickup_cell_number}` : 'Ячейка пока не назначена'" data-test="order-cell">{{ order.pickup_cell_number || `#${order.order_number}` }}</span>
                  <span
                    v-if="!order.is_blocked && order.is_returning_customer !== undefined && !order.is_returning_customer"
                    class="order-card-first"
                    title="Первый заказ клиента — обратить внимание"
                  >Первый заказ</span>
                  <button
                    v-if="!order.needs_manager_action"
                    type="button"
                    class="order-card-cancel"
                    data-test="order-cancel"
                    title="Отменить заказ"
                    :aria-label="`Отменить заказ #${order.order_number}`"
                    @click.stop="openCancelModal(order)"
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
                <div class="order-card-status">
                  <span v-if="!order.pickup_cell_number && order.status === 'in_progress'" class="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">Без ячейки · старый заказ</span>
                  <span v-if="order.needs_manager_action && order.manager_action_type === 'modified'" class="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold text-orange-700">Изменен покупателем</span>
                  <span v-else-if="order.needs_manager_action && order.manager_action_type === 'cancelled_by_customer'" class="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">Отменен покупателем</span>
                  <span v-else-if="order.auto_notification?.status === 'pending_retry'" class="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800" :title="order.auto_notification?.error || 'Нет связи с Telegram, уведомление в очереди'">Отложено</span>
                  <span v-else-if="order.auto_notification?.status === 'failed'" class="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700" :title="order.auto_notification?.error || 'Уведомление клиенту не доставлено'">Не дошло клиенту</span>
                  <span v-else-if="order.auto_notification?.warn" class="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700" :title="order.auto_notification?.warn">Могло не дойти</span>
                </div>

                <div class="order-card-customer space-y-2 text-sm text-gray-700">
                  <div class="order-card-client-row">
                    <div class="order-card-client-identity">
                      <!-- Имя клиента — точка входа в хаб действий с клиентом:
                           сразу открывает его карточку, если у заказа есть username. -->
                      <button
                        type="button"
                        class="order-card-client-name order-card-client-name--action"
                        data-test="order-customer-name"
                        aria-haspopup="dialog"
                        :aria-expanded="isHubOpenForOrder(order)"
                        :disabled="generatingMessageForOrder === order.id"
                        :title="generatingMessageForOrder === order.id ? 'Подготавливаем данные клиента…' : 'Действия с клиентом'"
                        @click.stop="openCustomerHub({
                          username: order.telegram_username || null,
                          customerId: order.customer_id || null,
                          customerName: order.customer_name || null,
                          orderId: order.id,
                        })"
                      >{{ order.customer_name || 'Без имени' }}</button>
                      <span
                        class="order-card-cashback-badge"
                        :class="getCustomerCashbackBalance(order) > 0 ? 'order-card-cashback-badge--positive' : 'order-card-cashback-badge--zero'"
                        data-test="order-card-cashback-balance"
                        :title="`Баланс кэшбэка клиента: ${formatCustomerCashbackBalance(order)}`"
                      >
                        <svg class="order-card-cashback-badge-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <circle cx="8" cy="8" r="6.25" stroke="currentColor" stroke-width="1.5" />
                          <path d="M8 4.6v6.8M10.1 6.2c0-.8-.9-1.3-2.1-1.3s-2 .5-2 1.3c0 .9.9 1.2 2 1.4 1.2.2 2.2.5 2.2 1.5s-1 1.4-2.2 1.4-2.1-.5-2.1-1.4" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" />
                        </svg>
                        <span>{{ formatCustomerCashbackBalance(order) }}</span>
                      </span>
                      <button
                        v-if="order.telegram_username || order.customer_id"
                        type="button"
                        class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-indigo-50 text-xs text-indigo-600 transition hover:bg-indigo-100"
                        title="Открыть чат с клиентом в Telegram CRM"
                        @click.stop="messengerStore.openChatInDrawer({
                          customerId: order.customer_id || undefined,
                          username: order.telegram_username || undefined,
                        })"
                      >
                        💬
                      </button>
                    </div>
                  </div>
                  <div v-if="order.is_blocked" class="order-card-client-flags">
                    <span v-if="order.is_blocked" class="rounded-full bg-red-200 px-2 py-0.5 text-[10px] font-semibold text-red-800" title="Клиент заблокирован. Сообщения не отправляются.">Заблокирован</span>
                  </div>
                  <div
                    v-if="!order.referral?.inviter_username && order.access_authorization?.access_authorization_source === 'staff'"
                    class="flex min-h-5 items-center gap-1 text-[11px] leading-5"
                  >
                    <span class="font-medium text-slate-500">Доступ:</span>
                    <span class="font-semibold text-emerald-700">разрешён администратором</span>
                  </div>
                  <div
                    v-if="order.auto_notification?.status === 'pending_retry'"
                    class="rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] font-medium text-amber-800"
                    :title="order.auto_notification?.error || ''"
                  >
                    Отправим клиенту, когда восстановится связь с Telegram
                  </div>
                  <!-- Авто-уведомление клиенту не дошло. Менеджер должен
                       написать вручную через кнопку «Написать» выше. -->
                  <div
                    v-else-if="order.auto_notification?.status === 'failed'"
                    class="rounded-md border border-red-200 bg-red-50 px-2 py-1.5 text-[11px] font-medium text-red-700"
                    :title="order.auto_notification?.error || ''"
                  >
                    Не удалось отправить сообщение клиенту
                  </div>
                  <div
                    v-if="order.customer_notes"
                    class="flex items-start gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-2 py-1.5 text-[11px] font-medium text-sky-900"
                  >
                    <svg class="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-sky-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 8h10M7 12h6m-6 8l-2 4 4-2h8a2 2 0 002-2V6a2 2 0 00-2-2H7a2 2 0 00-2 2v12z" />
                    </svg>
                    <span class="leading-snug">{{ order.customer_notes }}</span>
                  </div>
                  <p v-if="order.notes" class="text-xs text-gray-500">
                    {{ order.notes }}
                  </p>
                </div>

                <div v-if="order.items?.length" class="space-y-2">
                  <!-- Сгруппированные лоты с названием, скидкой и комплектностью -->
                  <div
                    v-for="lot in orderLotGroups(order)"
                    :key="lot.instanceId"
                    class="rounded-xl border border-rose-200/90 bg-rose-50/70 px-2.5 py-2 text-xs"
                    data-test="order-card-lot"
                  >
                    <div class="flex flex-wrap items-center justify-between gap-1.5">
                      <div class="flex min-w-0 items-center gap-1.5">
                        <span class="inline-flex flex-shrink-0 items-center rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white">
                          Лот
                        </span>
                        <span class="truncate font-bold text-gray-900">{{ lot.title }}</span>
                      </div>
                      <div class="flex flex-shrink-0 items-center gap-1.5">
                        <span
                          v-if="lot.discountAmount > 0"
                          class="inline-flex items-center rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800"
                        >
                          Скидка −{{ formatCurrency(lot.discountAmount) }}
                        </span>
                        <span
                          v-if="lot.discountAmount > 0"
                          class="text-[11px] font-medium text-gray-400 line-through"
                        >
                          {{ formatCurrency(lot.regularPrice) }}
                        </span>
                        <span class="font-bold text-gray-900">{{ formatCurrency(lot.lotPrice) }}</span>
                      </div>
                    </div>
                    <ul class="mt-1.5 space-y-0.5 border-t border-rose-200/70 pt-1.5 text-[11px] text-gray-700">
                      <li v-for="(item, lIdx) in lot.items" :key="item.id || lIdx" class="flex min-w-0 items-baseline justify-between gap-2">
                        <span class="min-w-0">
                          <span class="text-rose-400">•</span>
                          <span v-if="item.group_name" class="ml-1 font-semibold text-blue-700">{{ item.group_name }}</span>{{ item.group_name ? " - " : " " }}<span>{{ item.base_product_title || item.product_title }}</span>{{ item.variant_name ? " - " + item.variant_name : "" }}
                          <span v-if="Number(item.total_price || 0) === 0" class="ml-1 rounded bg-rose-100 px-1 py-px text-[9px] font-bold uppercase text-rose-700">подарок</span>
                        </span>
                        <span class="flex-shrink-0 font-semibold text-gray-800">× {{ item.quantity }}</span>
                      </li>
                    </ul>
                  </div>

                  <ol
                    v-if="orderRegularItems(order).length"
                    class="order-card-products text-xs text-gray-600"
                  >
                    <li v-for="(item, index) in previewRegularItems(order)" :key="item.id" class="flex min-w-0 gap-2">
                      <span class="flex-shrink-0 font-medium text-gray-400">{{ index + 1 }}.</span>
                      <div class="flex-1">
                        <div>
                          <span
                            v-if="item.group_name"
                            class="font-semibold text-blue-600"
                          >{{ item.group_name }}</span
                          >{{ item.group_name ? " - " : "" }}<span :class="!item.group_name ? 'font-semibold text-blue-600' : ''">{{ item.base_product_title || item.product_title }}</span>{{ item.variant_name ? " - " + item.variant_name : "" }}
                          <span
                            v-if="catalogDiscountPerUnit(item) > 0"
                            class="ml-1 inline-flex items-center rounded px-1 py-px align-middle text-[10px] font-bold uppercase tracking-wide text-white"
                            style="background: linear-gradient(106.76deg, #f50302 -2.64%, #a90f0e 85.78%)"
                            :title="discountHint(item)"
                            data-test="order-item-discount"
                          >Скидка</span>
                          <span class="font-medium text-gray-800">× {{ item.quantity }}</span>
                        </div>
                        <div v-if="item.product_description" class="text-[11px] text-gray-400 leading-tight">
                          {{ item.product_description }}
                        </div>
                      </div>
                    </li>
                    <li
                      v-if="
                        hiddenRegularItemsCount(order) > 0 && !isOrderExpanded(order.id)
                      "
                    >
                      <button
                        type="button"
                        class="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-800 hover:underline transition-colors"
                        @click.stop="toggleOrderExpanded(order.id)"
                      >
                        <svg
                          class="h-3 w-3"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            stroke-width="2"
                            d="M19 9l-7 7-7-7"
                          />
                        </svg>
                        и ещё {{ hiddenRegularItemsCount(order) }}
                        {{ pluralizePositions(hiddenRegularItemsCount(order)) }}
                      </button>
                    </li>
                    <li
                      v-if="
                        isOrderExpanded(order.id) &&
                        orderRegularItems(order).length > previewLimit
                      "
                    >
                      <button
                        type="button"
                        class="inline-flex items-center gap-1 text-[11px] text-gray-500 hover:text-gray-700 hover:underline transition-colors"
                        @click.stop="toggleOrderExpanded(order.id)"
                      >
                        <svg
                          class="h-3 w-3 rotate-180"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            stroke-width="2"
                            d="M19 9l-7 7-7-7"
                          />
                        </svg>
                        свернуть
                      </button>
                    </li>
                  </ol>
                </div>

                <div class="order-card-bottom space-y-3">
                  <!-- Примечание об изменениях (для action_required) -->
                  <div
                    v-if="order.needs_manager_action && order.manager_action_note"
                    class="rounded-xl bg-slate-50/90 px-3 py-2.5 ring-1 ring-inset ring-slate-100"
                  >
                    <ManagerActionSummary
                      :note="order.manager_action_note"
                      :items="order.items"
                      size="xs"
                    />
                  </div>
                  <div
                    v-if="order.status === 'cancelled' && order.cancellation_reason"
                    class="rounded-xl bg-red-50/90 px-3 py-2 text-xs text-red-800 ring-1 ring-inset ring-red-100"
                    data-test="order-card-cancellation-reason"
                  >
                    <span class="font-semibold">Причина отмены:</span> {{ order.cancellation_reason }}
                  </div>
                  <!-- Сумма, способ оплаты и существующие действия заказа -->
                  <div class="order-card-finance">
                    <div class="order-card-footer">
                      <div class="order-card-price">
                        <button
                          type="button"
                          data-test="order-total"
                          class="order-card-total"
                          title="Изменить стоимость заказа"
                          :aria-label="'Изменить стоимость заказа. Итого ' + formatCurrency(order.final_amount)"
                          @click.stop="openDiscountModal(order)"
                        >
                          <span v-if="getOrderTotalDiscount(order) > 0" class="order-card-original-total">{{ formatCurrency(order.total_amount) }}</span>
                          <span>{{ formatCurrency(order.final_amount) }}</span>
                        </button>
                        <span v-if="order.delivery_type !== 'delivery' && order.payment_type === 'card'" class="order-card-payment order-card-payment--card">Оплата картой</span>
                        <span v-else-if="order.delivery_type !== 'delivery' && order.payment_type === 'cash'" class="order-card-payment order-card-payment--cash">Оплата наличными</span>
                        <span v-else-if="order.delivery_type !== 'delivery' && order.payment_type === 'bank_transfer'" class="order-card-payment order-card-payment--transfer">Оплата переводом</span>
                      </div>
                  <!-- Кнопки resolve для action_required -->
                  <div v-if="order.needs_manager_action" class="order-card-controls">
                    <button
                      @click.stop="viewOrder(order.id)"
                      type="button" class="order-card-button order-card-button--details"
                    >
                      Подробнее
                    </button>
                    <button
                      v-if="order.manager_action_type === 'modified'"
                      @click.stop="deferClick(() => { void handleResolveAndAssemble(order) })"
                      :disabled="resolvingOrderId === order.id || updatingOrderId === order.id"
                      type="button" class="order-card-button admin-link-button admin-link-button--compact admin-link-button--primary disabled:opacity-60"
                    >
                      {{ resolvingOrderId === order.id || updatingOrderId === order.id ? 'Назначаем ячейку...' : nextStatusLabel('new') }}
                    </button>
                    <button
                      v-else-if="order.manager_action_type === 'cancelled_by_customer'"
                      @click.stop="deferClick(() => { void handleResolveAction(order) })"
                      :disabled="resolvingOrderId === order.id"
                      type="button" class="order-card-button order-card-button--danger bg-red-600 text-white hover:bg-red-700 disabled:opacity-60"
                    >
                      {{ resolvingOrderId === order.id ? 'Обработка...' : 'Разобрать' }}
                    </button>
                  </div>
                  <!-- Обычные кнопки -->
                  <div v-else class="order-card-controls">
                    <button
                      v-if="order.delivery_type !== 'delivery' && order.status === 'in_progress' && !order.postponed_for_date"
                      type="button"
                      class="order-card-button order-card-button--postpone"
                      data-test="order-postpone-btn"
                      :disabled="updatingOrderId === order.id"
                      aria-label="Перенести заказ на завтрашний день"
                      @click.stop="deferClick(() => { void handlePostponeOrder(order) })"
                    >
                      <span class="order-card-postpone-tooltip" role="tooltip">Перенести заказ на завтрашний день</span>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <rect x="3" y="4" width="16" height="15" rx="2.5" />
                        <path d="M8 2v4M14 2v4M3 9h16" />
                        <circle cx="17.5" cy="17.5" r="4.5" fill="#eef1f6" />
                        <path d="M17.5 15.5v2.2l1.5.9" />
                      </svg>
                    </button>
                    <button
                      @click.stop="viewOrder(order.id)"
                      type="button" class="order-card-button order-card-button--details"
                    >
                      Подробнее
                    </button>
                    <button
                      v-if="order.delivery_type === 'delivery' && order.status === 'in_progress' && !order.delivery_paid_at"
                      @click.stop="deferClick(() => { void handleMarkDeliveryPaid(order) })"
                      :disabled="updatingOrderId === order.id"
                      type="button"
                      data-test="order-delivery-paid-btn"
                      class="order-card-button order-card-button--delivery-paid"
                    >
                      {{ updatingOrderId === order.id ? 'Отмечаем…' : 'Оплатили' }}
                    </button>
                    <button
                      v-else-if="canAdvance(order)"
                      @click.stop="deferClick(() => { void advanceOrder(order) })"
                      :disabled="updatingOrderId === order.id"
                      type="button" class="order-card-button admin-link-button admin-link-button--compact"
                      :class="advanceButtonClass(order)"
                    >
                      {{ updatingOrderId === order.id ? 'Назначаем ячейку...' : nextStatusLabel(order.status) }}
                    </button>
                  </div>
                    </div>
                    <div
                      v-if="getOrderTotalDiscount(order) > 0"
                      class="mt-1 space-y-0.5 text-xs"
                    >
                      <div
                        v-if="getOrderBadWeatherDiscount(order) > 0"
                        class="flex items-center gap-1 text-rose-600"
                        data-test="order-bad-weather-discount"
                      >
                        <span class="text-gray-500">Плохая погода:</span>
                        <span class="font-medium">-{{ formatCurrency(getOrderBadWeatherDiscount(order)) }}</span>
                      </div>
                      <div
                        v-if="getOrderCashbackRedeemed(order) > 0"
                        class="flex items-center gap-1 text-amber-600"
                      >
                        <span class="text-gray-500">Кэшбэк:</span>
                        <span class="font-medium">-{{ formatCurrency(getOrderCashbackRedeemed(order)) }}</span>
                      </div>
                      <div
                        v-if="Number(order.no_cashback_accrual || 0) === 1"
                        class="flex items-center gap-1"
                      >
                        <span class="inline-flex items-center rounded-md bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">
                          Без кэшбэка
                        </span>
                      </div>
                      <div
                        v-if="getOrderOrderLevelDiscount(order) > 0"
                        class="flex items-center gap-1 text-emerald-600"
                      >
                        <span class="text-gray-500">На заказ:</span>
                        <span class="font-medium">-{{ formatCurrency(getOrderOrderLevelDiscount(order)) }}</span>
                      </div>
                    </div>
                    <span
                      v-if="order.is_wholesale"
                      class="ml-1 inline-flex items-center rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700"
                    >
                      ОПТ{{ order.wholesale_tier_label ? `: ${order.wholesale_tier_label}` : '' }}
                    </span>
                    <p
                      v-if="order.is_wholesale && order.wholesale_min_amount"
                      class="mt-1 text-[11px] text-violet-700"
                    >
                      Минимальный заказ: {{ formatCurrency(order.wholesale_min_amount) }}
                    </p>
                    <div class="order-card-metadata" data-test="order-card-metadata">
                      <span data-test="order-number">#{{ order.order_number }}</span>
                      <span data-test="order-created-at">{{ formatDate(order.created_at) }}</span>
                    </div>
                    <!-- Плашка переноса самовывоза на завтра / сегодня -->
                    <div
                      v-if="order.delivery_type !== 'delivery' && order.postponed_for_date"
                      class="order-card-postponed-banner"
                      :class="{ 'order-card-postponed-banner--today': order.postponed_for_date <= minskTodayKey }"
                      data-test="order-postponed-banner"
                    >
                      {{ formatPostponedBannerText(order.postponed_for_date) }}
                    </div>
                    <!-- Блок Яндекс.Доставки и статус оплаты -->
                    <div
                      v-if="order.delivery_type === 'delivery'"
                      class="order-card-delivery-stack"
                      data-test="order-delivery-stack"
                    >
                      <div
                        class="order-card-delivery-banner"
                        data-test="order-delivery-banner"
                        :title="order.delivery_address || 'Адрес не указан'"
                      >
                        <div class="order-card-delivery-pin" aria-hidden="true">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11z" />
                            <circle cx="12" cy="10" r="2.4" />
                          </svg>
                        </div>
                        <div class="order-card-delivery-info">
                          <span class="order-card-delivery-service">Яндекс.Доставка</span>
                          <span class="order-card-delivery-street" data-test="order-delivery-address">{{ order.delivery_address || 'Адрес не указан' }}</span>
                        </div>
                        <svg
                          class="order-card-delivery-route"
                          viewBox="0 0 160 54"
                          fill="none"
                          aria-hidden="true"
                        >
                          <defs>
                            <linearGradient :id="'delivery-route-grad-' + order.id" x1="0" y1="0" x2="1" y2="0">
                              <stop offset="0%" stop-color="#ffffff" stop-opacity="0.15" />
                              <stop offset="45%" stop-color="#ffffff" stop-opacity="0.65" />
                              <stop offset="100%" stop-color="#ffffff" stop-opacity="1" />
                            </linearGradient>
                          </defs>
                          <path
                            d="M4 46 C 24 30, 42 46, 62 34 C 82 22, 98 20, 114 28 C 128 35, 138 26, 146 15"
                            :stroke="'url(#delivery-route-grad-' + order.id + ')'"
                            stroke-width="1.8"
                            stroke-dasharray="4 4.5"
                            stroke-linecap="round"
                          />
                          <circle cx="149" cy="12" r="3.4" stroke="#ffffff" stroke-width="2" fill="none" />
                        </svg>
                      </div>
                      <div
                        class="order-card-delivery-status"
                        :class="order.delivery_paid_at ? 'order-card-delivery-status--paid' : 'order-card-delivery-status--unpaid'"
                        data-test="delivery-payment-status"
                      >
                        {{ order.delivery_paid_at ? 'Заказ оплачен' : 'Заказ не оплачен' }}
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </section>
        </div>
      </div>
    </div>

    <!-- Оплата и выдача -->
    <OrderIssueModal
      :isOpen="paymentModalOpen && !!paymentOrder"
      :order="paymentOrder"
      :scannedBarcode="scannedBarcode"
      :requestShiftRequired="requestIssueShiftRequired"
      @close="closePaymentModal"
      @issued="handleOrderIssued"
      @toast="showOrderToast"
    />

    <CardPaymentsModal
      :isOpen="cardPaymentsModalOpen"
      :focus-account="cardPaymentsFocusAccount"
      @close="cardPaymentsModalOpen = false"
    />

    <AdminModal
      :isOpen="showPasswordModal"
      title="Подтверждение доступа"
      size="sm"
      :showActions="false"
      @close="closePasswordModal"
      @cancel="closePasswordModal"
    >
      <form class="space-y-4" autocomplete="on" @submit.prevent="submitPassword">
        <CrmProfitPasswordField
          v-model="passwordInput"
          :password-error="passwordError"
          :verifying-password="verifyingPassword"
        />
        <div class="flex gap-3 pt-2">
          <button
            type="submit"
            class="flex-1 rounded-xl bg-[linear-gradient(100deg,#05b8ff,#185dff)] px-4 py-3 text-[13px] font-bold text-white shadow-[0_8px_16px_#148cff30] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="verifyingPassword"
          >
            {{ verifyingPassword ? "Проверяем…" : "Подтвердить" }}
          </button>
          <button
            type="button"
            class="flex-1 rounded-xl bg-[linear-gradient(#f7faff,#e9f0fa)] px-4 py-3 text-[13px] font-bold text-[#233e70] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
            @click="closePasswordModal"
            :disabled="verifyingPassword"
          >
            Отмена
          </button>
        </div>
      </form>
    </AdminModal>

    <AdminModal
      :isOpen="deliveredModalOpen"
      title="Статистика заказов"
      description="Статистика выполненных заказов и доставок."
      size="xl"
      :showActions="false"
      @close="closeDeliveredModal"
      @cancel="closeDeliveredModal"
    >
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap gap-2">
            <button
              v-for="option in deliveredFilterOptions"
              :key="option.value"
              type="button"
              class="rounded-full px-3 py-1 text-xs font-semibold transition"
              :class="
                deliveredFilter === option.value
                  ? 'bg-emerald-600 text-white shadow'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              "
              @click="deliveredFilter = option.value"
            >
              {{ option.label }}
            </button>
          </div>
          <div class="relative">
            <input
              v-model.trim="deliveredSearch"
              type="search"
              class="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100 sm:w-64"
              placeholder="Поиск по номеру или клиенту"
            />
          </div>
        </div>

        <div class="grid gap-4 lg:grid-cols-2">
          <div class="rounded-lg border border-gray-200 bg-gray-50 p-4">
            <div class="text-xs uppercase text-gray-500">Всего заказов</div>
            <div class="mt-2 text-2xl font-semibold text-gray-900">
              {{ deliveredSummary.totalCount }}
            </div>
            <p class="text-xs text-gray-500">{{ deliveredSummaryLabel }}</p>
          </div>
          <div class="rounded-lg border border-gray-200 bg-gray-50 p-4">
            <div class="text-xs uppercase text-gray-500">Выручка</div>
            <div class="mt-2 text-2xl font-semibold text-emerald-700">
              {{ formatCurrency(deliveredSummary.totalAmount) }}
            </div>
            <p class="text-xs text-gray-500">{{ deliveredSummaryLabel }}</p>
          </div>
        </div>

        <div
          v-if="filteredDeliveredOrders.length"
          class="overflow-hidden rounded-lg border border-gray-200"
        >
          <table class="w-full text-sm">
            <thead
              class="bg-gray-50 text-xs font-semibold uppercase text-gray-500"
            >
              <tr>
                <th class="px-4 py-3 text-left">№</th>
                <th class="px-4 py-3 text-left">Клиент</th>
                <th class="px-4 py-3 text-left">Сумма</th>
                <th class="px-4 py-3 text-left">Завершён</th>
                <th class="px-4 py-3 text-right">Действия</th>
              </tr>
            </thead>
            <tbody class="divide-y">
              <tr
                v-for="order in filteredDeliveredOrders"
                :key="order.id"
                class="hover:bg-gray-50"
              >
                <td class="px-4 py-3 font-semibold text-gray-900">
                  #{{ order.order_number }}
                </td>
                <td class="px-4 py-3 text-gray-700">
                  {{ order.customer_name || "Без имени" }}
                </td>
                <td class="px-4 py-3 font-medium text-gray-900">
                  {{ formatCurrency(order.final_amount) }}
                </td>
                <td class="px-4 py-3 text-gray-500">
                  {{ formatDate(orderCompletedAt(order) || order.created_at) }}
                </td>
                <td class="px-4 py-3 text-right">
                  <button
                    class="text-sm font-medium text-blue-600 transition hover:text-blue-800"
                    @click="viewOrder(order.id)"
                  >
                    Открыть
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <!-- Загрузить ещё -->
        <div
          v-if="filteredDeliveredOrders.length && deliveredPagination && deliveredPagination.page < deliveredPagination.totalPages"
          class="flex justify-center pt-2"
        >
          <button
            :disabled="crmStore.loadingDelivered"
            class="rounded-lg border border-gray-200 bg-white px-6 py-2 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:opacity-50"
            @click="loadMoreDelivered"
          >
            <span v-if="crmStore.loadingDelivered">Загрузка...</span>
            <span v-else>Загрузить ещё ({{ filteredDeliveredOrders.length }} из {{ deliveredPagination.total }})</span>
          </button>
        </div>
        <div
          v-else-if="!filteredDeliveredOrders.length"
          class="rounded-lg border border-dashed border-gray-200 bg-gray-50 px-4 py-8 text-center text-sm text-gray-500"
        >
          За выбранный период заказов не найдено.
        </div>
      </div>
    </AdminModal>

    <!-- Создание заказа -->
    <OrderCreateModal
      :is-open="showCreateModal"
      @close="showCreateModal = false"
      @created="handleOrderCreated"
      @shift-required="handleOrderCreateShiftRequired"
    />

    <FinancialDayCloseModal
      :is-open="showFinancialDayCloseModal"
      @close="showFinancialDayCloseModal = false"
      @saved="refreshFinancialCloseAccounts"
      @reset="refreshFinancialCloseAccounts"
    />

    <FindInviterModal
      :is-open="showFindInviterModal"
      :busy="Boolean(lookupActionBusy || pendingLookupAction || removingInviterBanId || sendingInviterMessage)"
      :prefill="findInviterPrefill"
      @close="closeFindInviter"
      @action="queueLookupInviterAction"
      @after-leave="runLookupInviterAction"
    />

    <CustomerHubModal
      :is-open="showCustomerHubModal"
      :prefill="customerHubPrefill"
      :message-generating="Boolean(customerHubContactOrderId && generatingMessageForOrder === customerHubContactOrderId)"
      @close="closeCustomerHub"
      @action="handleCustomerHubAction"
      @inviter-action="handleCustomerHubInviterAction"
      @customer-found="rememberHubCustomer"
      @notify="handleCustomerHubNotify"
      @open-order="openOrderFromCustomerHub"
      @open-card-settings="openCardSettingsFromCustomerHub"
    />

    <OrderBoardSpotlight
      :has-active-search="Boolean(searchQuery.trim())"
      @clear-search="searchQuery = ''"
    />

    <!-- Блокировка клиента -->
    <CustomerBlockModal
      :is-open="showBlockModal"
      :prefill-username="blockPrefillUsername"
      :customer-id="blockCustomerId"
      @close="showBlockModal = false; maybeReopenCustomerHub()"
      @created="handleBlockCreated"
      @notify-result="handleBlockNotifyResult"
    />

    <CustomerInviteBanModal
      :is-open="showInviteBanModal"
      :customer-id="inviteBanCustomerId"
      :username="inviteBanUsername"
      @close="showInviteBanModal = false; maybeReopenCustomerHub()"
      @created="handleInviteBanChanged"
    />

    <DiscountBlockModal
      :is-open="showDiscountBlockModal"
      :customer-id="discountBlockCustomerId"
      :status="lastHubDiscountBlock"
      @close="showDiscountBlockModal = false; maybeReopenCustomerHub()"
      @changed="handleDiscountBlockChanged"
    />

    <CustomerCashbackModal
      :is-open="showCashbackModal"
      :customer-id="cashbackCustomerId"
      :username="cashbackUsername"
      @close="showCashbackModal = false; maybeReopenCustomerHub()"
      @changed="handleCashbackChanged"
    />

    <AdminModal
      :is-open="showInviterMessageModal"
      title="Написать пригласившему"
      :description="inviterMessageUsername ? `@${inviterMessageUsername}` : undefined"
      size="sm"
      :show-actions="false"
      @close="closeInviterMessage"
    >
      <form class="space-y-3" @submit.prevent="sendInviterMessage">
        <textarea
          v-model.trim="inviterMessageText"
          rows="5"
          class="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
          placeholder="Текст сообщения"
        />
        <div class="flex justify-end gap-2">
          <button type="button" class="rounded-lg border px-4 py-2 text-sm" @click="closeInviterMessage">Отмена</button>
          <button
            type="submit"
            :disabled="sendingInviterMessage || !inviterMessageText.trim()"
            class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >{{ sendingInviterMessage ? 'Отправляем...' : 'Отправить' }}</button>
        </div>
      </form>
    </AdminModal>

    <CustomerNoteModal
      :is-open="showNoteModal"
      :mode="noteModalMode"
      :prefill-username="notePrefillUsername"
      :customer-id="noteCustomerId"
      :customer-name="noteCustomerName"
      :initial-notes="noteInitialText"
      @close="showNoteModal = false; maybeReopenCustomerHub()"
      @saved="handleNoteSaved"
    />

    <CustomerSettingsModal
      :is-open="showCustomerSettingsModal"
      :prefill="customerSettingsPrefill"
      @close="showCustomerSettingsModal = false; customerSettingsPrefill = null; maybeReopenCustomerHub()"
      @saved="handleCustomerSettingsSaved"
    />

    <!-- Стоимость заказа: скидка и отдельная надбавка -->
    <AdminModal
      :isOpen="discountModalOpen && !!discountOrder"
      :title="discountOrder ? `Стоимость заказа #${discountOrder.order_number}` : 'Стоимость заказа'"
      description="Скидка уменьшает сумму, добавочная стоимость увеличивает её."
      size="md"
      reference-design
      :is-loading="isApplyingDiscount"
      :showActions="false"
      @close="closeDiscountModal"
      @cancel="closeDiscountModal"
    >
      <form class="crm-order-price" data-test="order-price-form" novalidate @submit.prevent="applyDiscount">
        <div class="crm-order-price-base">
          <span>Стоимость товаров со скидками по позициям</span>
          <strong>{{ formatCurrency(orderPriceSubtotal) }}</strong>
        </div>
        <fieldset class="crm-order-price-fields" :disabled="isApplyingDiscount">
          <div class="crm-order-price-field">
            <label for="order-price-discount">Скидка на заказ <span>BYN</span></label>
            <input id="order-price-discount" v-model.number="discountAmount" type="number" min="0"
              :max="orderPriceSubtotal" step="0.01" inputmode="decimal" placeholder="0"
              :aria-invalid="!!orderPriceValidation" aria-describedby="order-price-discount-hint order-price-validation" />
            <p id="order-price-discount-hint">Вычитается из стоимости товаров.</p>
          </div>
          <div class="crm-order-price-field">
            <label for="order-price-additional">Добавочная стоимость <span>BYN</span></label>
            <input id="order-price-additional" v-model.number="additionalCost" type="number" min="0"
              max="999999999.99" step="0.01" inputmode="decimal" placeholder="0" :disabled="orderPriceAdditionalLocked"
              :aria-invalid="!!orderPriceValidation" aria-describedby="order-price-additional-hint order-price-validation" />
            <p id="order-price-additional-hint">{{ orderPriceAdditionalLocked
              ? 'Для изменения надбавки сначала отмените оплату заказа.'
              : 'Добавляется после скидок и целиком увеличивает прибыль.' }}</p>
          </div>
        </fieldset>
        <p v-if="discountPercent > 0" class="crm-order-price-hint">Сохранена скидка {{ discountPercent }}% на товары после скидки в BYN.</p>
        <p v-if="discountOrder && getOrderCashbackRedeemed(discountOrder) > 0" class="crm-order-price-hint">
          Списано кэшбэка: −{{ formatCurrency(getOrderCashbackRedeemed(discountOrder)) }} (учитывается в итоге, здесь не редактируется).
          <button type="button" class="crm-order-price-reset-inline" :disabled="isApplyingDiscount" @click="removeCashback">Убрать списание кэшбэка</button>
        </p>
        <div class="crm-order-price-result" aria-live="polite" aria-atomic="true">
          <div><span>Итого к оплате</span><strong data-test="order-price-preview">{{ orderPriceValidation ? '—' : formatCurrency(orderPriceFinal) }}</strong></div>
          <p v-if="!orderPriceValidation && Number(additionalCost) > 0">Включая добавочную стоимость +{{ formatCurrency(Number(additionalCost)) }}</p>
          <div class="mt-2 flex items-center justify-between border-t border-slate-200/70 pt-2 text-sm">
            <span class="text-slate-600">Кэшбэк за этот заказ</span>
            <strong
              data-test="order-price-cashback-preview"
              :class="noCashbackAccrual ? 'text-rose-600' : 'text-emerald-700'"
            >
              <template v-if="orderPriceValidation">—</template>
              <template v-else-if="noCashbackAccrual">0 BYN (не начисляется)</template>
              <template v-else-if="cashbackPreviewLoading">…</template>
              <template v-else-if="orderPriceCashbackPreview.frozen">0 BYN (заморожен)</template>
              <template v-else-if="orderPriceCashbackPreview.amountByn > 0">
                +{{ formatCurrency(orderPriceCashbackPreview.amountByn) }} ({{ orderPriceCashbackPreview.rate }}%)
              </template>
              <template v-else>0 BYN</template>
            </strong>
          </div>
        </div>
        <label
          v-if="discountOrder && !['delivered', 'cancelled'].includes(discountOrder.status)"
          class="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm transition hover:bg-slate-100/70"
        >
          <input
            v-model="noCashbackAccrual"
            type="checkbox"
            class="mt-0.5 h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            :disabled="isApplyingDiscount"
          />
          <span class="flex flex-col">
            <span class="font-semibold text-slate-900">Не начислять кэшбэк за этот заказ</span>
            <span class="text-xs text-slate-500">После нажатия «Сохранить» клиенту автоматически уйдёт уведомление в Telegram.</span>
          </span>
        </label>
        <p v-if="orderPriceValidation" id="order-price-validation" class="crm-order-price-error" role="alert">{{ orderPriceValidation }}</p>
        <p v-else id="order-price-validation" class="crm-order-price-hint">Чтобы убрать добавочную стоимость, укажите 0.</p>
        <p v-if="orderPriceError" class="crm-order-price-error" role="alert">{{ orderPriceError }}</p>
        <div class="crm-order-price-actions">
          <button v-if="Number(discountOrder?.discount_amount) > 0 || Number(discountOrder?.discount_percent) > 0"
            type="button" class="crm-order-price-reset" :disabled="isApplyingDiscount || !!orderPriceValidation" @click="removeDiscount">Убрать скидку</button>
          <div class="crm-order-price-main-actions">
            <button type="button" class="crm-order-price-secondary" :disabled="isApplyingDiscount" @click="closeDiscountModal">Отмена</button>
            <button type="submit" class="crm-order-price-primary" data-test="order-price-save" :disabled="isApplyingDiscount || !!orderPriceValidation">{{ isApplyingDiscount ? 'Сохраняем…' : 'Сохранить' }}</button>
          </div>
        </div>
      </form>
    </AdminModal>

    <!-- Модалка отмены заказа -->
    <AdminModal
      :isOpen="cancelModalOpen && !!cancelOrder"
      :title="cancelOrder ? `Отмена заказа #${cancelOrder.order_number}` : 'Отмена заказа'"
      description="Вы уверены, что хотите отменить этот заказ?"
      size="sm"
      :showActions="false"
      @close="closeCancelModal"
      @cancel="closeCancelModal"
    >
      <div class="rounded-lg bg-red-50 p-4 text-center">
        <div class="text-sm text-gray-600">Заказ на сумму</div>
        <div class="text-2xl font-bold text-gray-900">
          {{ cancelOrder ? formatCurrency(cancelOrder.final_amount) : '' }}
        </div>
        <div class="mt-2 text-sm text-red-600">
          Товары вернутся на склад
        </div>
      </div>
      <footer class="mt-6 flex justify-end gap-3">
        <button
          @click="closeCancelModal"
          class="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 transition hover:bg-gray-100"
          :disabled="isCancelling"
        >
          Нет, оставить
        </button>
        <button
          @click="deferClick(() => { void confirmCancelOrder() })"
          class="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700 disabled:opacity-50"
          :disabled="isCancelling"
        >
          {{ isCancelling ? 'Отмена...' : 'Да, отменить' }}
        </button>
      </footer>
    </AdminModal>

    <!-- Модалка списка отмененных заказов -->
    <AdminModal
      :isOpen="cancelledModalOpen"
      title="Отмененные заказы"
      :description="`Всего отменено: ${cancelledOrders.length}`"
      size="lg"
      :showActions="false"
      @close="cancelledModalOpen = false"
      @cancel="cancelledModalOpen = false"
    >
      <div v-if="cancelledOrders.length" class="space-y-3 max-h-96 overflow-y-auto">
        <article
          v-for="order in cancelledOrders"
          :key="order.id"
          class="flex items-center justify-between rounded-lg border border-gray-200 bg-white p-3 transition hover:bg-gray-50"
        >
          <div class="flex-1">
            <div class="flex items-center gap-2">
              <span class="font-semibold text-red-600">#{{ order.order_number }}</span>
              <span class="text-xs text-gray-400">{{ formatDate(order.created_at) }}</span>
            </div>
            <div class="mt-1 text-sm font-medium text-gray-800">
              {{ order.customer_name || "Без имени" }}
            </div>
            <div
              v-if="order.cancellation_reason"
              class="mt-1 text-xs text-red-700"
              data-test="cancelled-order-reason"
            >
              Причина отмены: <span class="font-medium">{{ order.cancellation_reason }}</span>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-sm font-semibold text-gray-600">{{ formatCurrency(order.final_amount) }}</span>
            <button
              @click="viewOrder(order.id); cancelledModalOpen = false"
              class="admin-link-button admin-link-button--compact admin-link-button--muted"
            >
              Открыть
            </button>
          </div>
        </article>
      </div>
      <div v-else class="py-8 text-center text-gray-500">
        Нет отмененных заказов
      </div>
    </AdminModal>

    <AdminModal
      :isOpen="pickupCellsModalOpen"
      title="Ячейки хранения"
      :description="pickupCellsLoaded
        ? `Занято ${pickupCells.occupied} из ${pickupCells.capacity}`
        : loadingPickupCells ? 'Загрузка данных…' : 'Данные недоступны'"
      size="lg"
      :showActions="false"
      @close="closePickupCellsModal"
      @cancel="closePickupCellsModal"
    >
      <div class="space-y-5">
        <div class="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <label class="block text-sm font-semibold text-slate-800" for="pickup-cell-capacity">
            Количество ячеек
          </label>
          <div class="mt-2 flex items-start gap-2">
            <input
              id="pickup-cell-capacity"
              v-model.number="pickupCellCapacityInput"
              type="number"
              inputmode="text"
              min="1"
              max="100"
              class="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              :disabled="savingPickupCellCapacity || !pickupCellsLoaded"
            />
            <button
              type="button"
              class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              :disabled="savingPickupCellCapacity || !pickupCellsLoaded"
              @click="savePickupCellCapacity"
            >
              {{ savingPickupCellCapacity ? 'Сохраняем...' : 'Сохранить' }}
            </button>
          </div>
          <p v-if="pickupCellsError" class="mt-2 text-sm text-red-600" role="alert">
            {{ pickupCellsError }}
          </p>
        </div>

        <div v-if="loadingPickupCells" class="py-10 text-center text-sm text-slate-500">
          Загружаем ячейки...
        </div>
        <div v-else-if="pickupCellsLoadError" class="py-8 text-center">
          <p class="text-sm text-red-600">{{ pickupCellsLoadError }}</p>
          <button
            type="button"
            class="mt-3 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"
            @click="loadPickupCells"
          >Повторить</button>
        </div>
        <div v-else class="grid grid-cols-4 gap-2 sm:grid-cols-5 md:grid-cols-8">
          <button
            v-for="cell in pickupCells.cells"
            :key="cell.number"
            type="button"
            class="min-h-24 rounded-xl border p-2 text-left transition"
            :class="cell.occupied
              ? 'border-indigo-300 bg-indigo-50 hover:bg-indigo-100'
              : 'cursor-default border-slate-200 bg-white text-slate-400'"
            :disabled="!cell.occupied"
            :aria-label="cell.occupied
              ? `Ячейка ${cell.number}, занята заказом ${cell.order_number}, клиент ${cell.customer_name || 'без имени'}`
              : `Ячейка ${cell.number}, свободна`"
            @click="cell.order_id && openOrderFromPickupCell(cell.order_id)"
          >
            <span class="block text-lg font-black" :class="cell.occupied ? 'text-indigo-900' : 'text-slate-500'">
              {{ cell.number }}
            </span>
            <template v-if="cell.occupied">
              <span class="mt-1 block text-[11px] font-semibold text-indigo-800">#{{ cell.order_number }}</span>
              <span
                class="mt-0.5 block truncate text-[10px] text-indigo-700"
                :title="cell.customer_name"
              >{{ cell.customer_name }}</span>
              <span class="mt-1 block text-[9px] uppercase tracking-wide text-indigo-500">Занята</span>
            </template>
            <span v-else class="mt-1 block text-[10px]">Свободна</span>
          </button>
        </div>
      </div>
    </AdminModal>

    <BarcodeCameraScannerModal
      :isOpen="cameraScannerOpen"
      @close="cameraScannerOpen = false"
      @detected="handleCameraBarcodeDetected"
    />

    <p class="crm-orders-icon-credit">Uicons by <a href="https://www.flaticon.com/uicons" target="_blank" rel="noopener noreferrer">Flaticon</a></p>

    <!-- In-app Toast Notification (Safari fallback) -->
    <Teleport to="body">
      <Transition name="toast-slide">
        <div
          v-if="crmStore.inAppToast.show"
          class="fixed top-4 right-4 z-[9999] flex items-center gap-3 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 px-5 py-4 text-white shadow-2xl"
          style="min-width: 280px;"
        >
          <div class="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
            <svg class="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
          </div>
          <div class="flex-1">
            <div class="font-bold text-lg">{{ crmStore.inAppToast.message }}</div>
            <div class="text-sm text-white/80">{{ crmStore.inAppToast.hint || "Проверьте колонку «Новые»" }}</div>
          </div>
          <button
            @click="crmStore.hideInAppToast()"
            class="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 hover:bg-white/30 transition-colors"
          >
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </Transition>
    </Teleport>

    <!-- Dota 2 Style Quick Number Input Overlay: мгновенное появление и исчезновение, без переходов и блюра -->
    <Teleport to="body">
      <div
        v-if="dotaOverlayActive"
        class="fixed inset-0 z-[9998] flex items-center justify-center bg-black/45 pointer-events-none"
      >
        <div
          class="flex items-center justify-center rounded-3xl bg-black/85 px-14 py-9 text-white shadow-2xl border border-white/15"
        >
          <div class="text-center">
            <div class="text-[11px] uppercase tracking-[0.3em] text-amber-400 font-semibold mb-1">Поиск по ячейке / номеру</div>
            <div class="text-8xl font-black tracking-wider text-amber-300 font-mono drop-shadow-[0_0_30px_rgba(251,191,36,0.8)]">
              {{ dotaKeyBuffer }}
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useRouter } from "vue-router";

const props = withDefaults(defineProps<{ inactive?: boolean }>(), { inactive: false });
import { storeToRefs } from "pinia";
import type { Order, OrderItem } from "@/stores/crm";
import { useCrmStore } from "@/stores/crm";
import { useMessengerStore } from "@/stores/messenger";
import CrmButton from "@/components/admin/crm/CrmButton.vue";
import OrderCreateModal from "@/components/crm/OrderCreateModal.vue";
import ManagerActionSummary from "@/components/crm/ManagerActionSummary.vue";
import AdminModal from "@/components/AdminModal.vue";
import CustomerBlockModal from "@/components/admin/CustomerBlockModal.vue";
import CustomerNoteModal from "@/components/admin/CustomerNoteModal.vue";
import CustomerSettingsModal from "@/components/admin/crm/CustomerSettingsModal.vue";
import CustomerInviteBanModal from "@/components/admin/CustomerInviteBanModal.vue";
import DiscountBlockModal from "@/components/admin/DiscountBlockModal.vue";
import CustomerCashbackModal from "@/components/admin/CustomerCashbackModal.vue";
import { copyText } from '@/utils/copyText';
import CustomerHubModal, { type CustomerHubAction, type CustomerHubActionContext, type CustomerHubInviter, type HubInviterAction } from "@/components/admin/crm/CustomerHubModal.vue";
import OrderBoardSpotlight from "@/components/admin/crm/OrderBoardSpotlight.vue";
import { useOrdersChatsWorkspaceStore } from "@/stores/ordersChatsWorkspace";
import FindInviterModal, { type InviterAction } from "@/components/admin/crm/FindInviterModal.vue";
import FinancialDayCloseModal from "@/components/admin/crm/FinancialDayCloseModal.vue";
import { lookupCrmInviter, type InviterLookupResult } from "@/utils/crmInviterLookup";
import { BuildingStorefrontIcon, CameraIcon, LockClosedIcon, NoSymbolIcon, SparklesIcon, TruckIcon, UserCircleIcon } from "@heroicons/vue/24/outline";
import OrderIssueModal from "@/components/admin/crm/OrderIssueModal.vue";
import { buildAutoNotifyToast } from "@/utils/auto-notify-message";
import CrmProfitPasswordField from "@/components/crm/CrmProfitPasswordField.vue";
import StaffShiftBar from "@/components/admin/staff/StaffShiftBar.vue";
import CrmWeatherWidget from "@/components/admin/crm/CrmWeatherWidget.vue";
import CrmBadWeatherToggle from "@/components/admin/crm/CrmBadWeatherToggle.vue";
import CardPaymentsModal from "@/components/admin/crm/CardPaymentsModal.vue";
import { groupCrmOrderItems } from "@/utils/crmLotGroups";
import BarcodeCameraScannerModal from "@/components/admin/crm/BarcodeCameraScannerModal.vue";
import { getCardLimitBusinessDateKey } from "@/utils/businessTime";
import { BAD_WEATHER_FEATURE_ENABLED } from "../../../../../shared/feature-flags.js";

/** Отдаёт клик браузеру сразу — меньше [Violation] 'click' handler took Nms */
function deferClick(fn: () => void | Promise<void>) {
  queueMicrotask(() => {
    void fn();
  });
}

const crmStore = useCrmStore();
const messengerStore = useMessengerStore();
const workspaceStore = useOrdersChatsWorkspaceStore();
const {
  orders,
  loadingOrders,
  cashAccounts,
  profitUnlocked,
  verifyingProfitAccess,
  deliveredOrders: storeDeliveredOrders,
  deliveredStats,
  deliveredPagination,
  pickupCells,
  loadingPickupCells,
} = storeToRefs(crmStore);

const router = useRouter();
type StaffShiftBarExpose = {
  requestShiftRequired: (
    label: string,
    retry: () => unknown | Promise<unknown>,
  ) => Promise<void>;
};
const staffShiftBarRef = ref<StaffShiftBarExpose | null>(null);

const DRAW_MONTH_LABELS = [
  "январь", "февраль", "март", "апрель", "май", "июнь",
  "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь",
];

const drawPeriodLabel = computed(() => {
  const periodKey = crmStore.latestMonthlyDraw?.period_key || "";
  const match = /^(\d{4})-(\d{2})$/.exec(periodKey);
  if (!match) return periodKey;
  const month = DRAW_MONTH_LABELS[Number(match[2]) - 1];
  return month ? `${month} ${match[1]}` : periodKey;
});

function formatDrawWinnerCount(count: number) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} победитель`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) {
    return `${count} победителя`;
  }
  return `${count} победителей`;
}

const drawWinnerCountLabel = computed(() => {
  const count = crmStore.latestMonthlyDraw?.winner_count || 0;
  return count > 0 ? formatDrawWinnerCount(count) : "Победители не выбраны";
});

function openReviews() {
  crmStore.markReviewsAsSeen();
  crmStore.markDrawAsSeen();
  moreDropdownOpen.value = false;
  router.push("/admin/crm/reviews");
}


const showCreateModal = ref(false);
const showFindInviterModal = ref(false);
const showFinancialDayCloseModal = ref(false);
const financialCloseButtonRef = ref<HTMLButtonElement | null>(null);
async function refreshFinancialCloseAccounts() {
  try { await crmStore.fetchCashAccounts(); }
  catch (error) { console.warn('Не удалось обновить счета после финансового закрытия или сброса', error); }
}
function openFinancialDayClose() {
  moreDropdownOpen.value = false;
  if (showFindInviterModal.value || showCustomerHubModal.value || showCreateModal.value || lookupActionBusy.value || pendingLookupAction.value) return;
  financialCloseButtonRef.value?.focus({ preventScroll: true });
  showFinancialDayCloseModal.value = true;
}
const lookupActionBusy = ref(false);
const pendingLookupAction = ref<{ action: InviterAction; result: InviterLookupResult } | null>(null);
let lookupActionRevision = 0;
// Предзаполнение «Найти пригласившего» из хаба клиента.
const findInviterPrefill = ref<{ username: string | null } | null>(null);

function openFindInviter() {
  moreDropdownOpen.value = false;
  if (showCustomerHubModal.value || lookupActionBusy.value || sendingInviterMessage.value || removingInviterBanId.value) return;
  pendingLookupAction.value = null;
  lookupActionRevision += 1;
  findInviterPrefill.value = null;
  moreDropdownRef.value?.querySelector('button')?.focus({ preventScroll: true });
  showFindInviterModal.value = true;
}
function closeFindInviter() {
  pendingLookupAction.value = null;
  lookupActionRevision += 1;
  findInviterPrefill.value = null;
  showFindInviterModal.value = false;
}
function queueLookupInviterAction(action: InviterAction, result: InviterLookupResult) {
  const referral = result.referral;
  if (!showFindInviterModal.value || lookupActionBusy.value || pendingLookupAction.value || showCustomerHubModal.value || !result.customer || !referral) return;
  if (!referral.inviter_customer_id && !referral.inviter_username) return;
  if (action === 'copy' && !referral.inviter_username) return;
  if (action === 'message' && !referral.inviter_customer_id) return;
  if (action === 'invite-ban' && referral.inviter_is_invite_banned) return;
  if (action === 'remove-ban' && (!referral.inviter_is_invite_banned || !referral.inviter_invite_ban_id)) return;
  pendingLookupAction.value = { action, result: { customer: { ...result.customer }, referral: { ...referral } } };
  showFindInviterModal.value = false;
}
async function runLookupInviterAction() {
  const pending = pendingLookupAction.value;
  pendingLookupAction.value = null;
  if (!pending || lookupActionBusy.value) {
    // Поиск закрыли без действия — если хаб его запустил, возвращаемся в хаб.
    maybeReopenCustomerHub();
    return;
  }
  const revision = ++lookupActionRevision;
  lookupActionBusy.value = true;
  try {
    await nextTick();
    const fresh = await lookupCrmInviter(pending.result.customer?.telegram_username || '');
    if (revision !== lookupActionRevision) return;
    const before = pending.result.referral!;
    const referral = fresh.referral;
    if (!fresh.customer || fresh.customer.id !== pending.result.customer?.id || !referral ||
        referral.inviter_customer_id !== before.inviter_customer_id ||
        (!before.inviter_customer_id && referral.inviter_username !== before.inviter_username)) {
      throw new Error('Пригласивший изменился. Выполните поиск заново.');
    }
    if (pending.action === 'copy') await copyInviterUsername(referral.inviter_username);
    else if (pending.action === 'message' && referral.inviter_customer_id) openInviterMessage({ customerId: referral.inviter_customer_id || null, username: referral.inviter_username || '' });
    else if (pending.action === 'block') openBlockModal(referral.inviter_username || '', referral.inviter_customer_id || null);
    else if (pending.action === 'invite-ban') {
      if (referral.inviter_is_invite_banned) throw new Error('Запрет уже установлен. Выполните поиск заново.');
      openInviteBanModal({ customerId: referral.inviter_customer_id || null, username: referral.inviter_username || '' });
    } else if (pending.action === 'remove-ban') {
      if (!referral.inviter_is_invite_banned || referral.inviter_invite_ban_id !== before.inviter_invite_ban_id) throw new Error('Запрет изменился. Выполните поиск заново.');
      await removeInviterBan(referral.inviter_invite_ban_id);
    }
  } catch (error) {
    if (revision === lookupActionRevision) showOrderToast({ kind: 'error', message: error instanceof Error ? error.message : 'Не удалось проверить пригласившего' });
  } finally {
    lookupActionBusy.value = false;
    // Если поиск запущен из хаба и не открыл свою модалку — возвращаемся в хаб.
    maybeReopenCustomerHub();
  }
}
onUnmounted(() => {
  workspaceStore.registerCustomerProfileOpener(null);
  if (minskTodayTimer) {
    clearInterval(minskTodayTimer);
    minskTodayTimer = null;
  } lookupActionRevision += 1; pendingLookupAction.value = null; });

// Единый хаб действий с клиентом: тулбар и карточка заказа открывают одну
// модалку (из карточки заказа — с предзаполнением клиента).
const showCustomerHubModal = ref(false);
const customerHubPrefill = ref<{
  username: string | null;
  customerId: string | null;
  customerName: string | null;
  orderId: string | null;
} | null>(null);
// Последний найденный в хабе клиент: хаб возвращается к нему после действия,
// даже если его искали вручную (prefill пуст).
const lastHubCustomer = ref<{ username: string; customerId: string | null; customerName: string | null } | null>(null);
// Предзаполнение «Настройки клиента» из хаба — клиент не вводится заново.
const customerSettingsPrefill = ref<{ username: string | null } | null>(null);
// Заморозка скидочной системы из хаба: статус подтянется при переоткрытии.
const showDiscountBlockModal = ref(false);
const discountBlockCustomerId = ref('');
const lastHubDiscountBlock = ref<{ blocked: boolean; until: string | null; comment: string | null } | null>(null);
// Кэшбэк из хаба: баланс, история и ручные операции.
const showCashbackModal = ref(false);
const cashbackCustomerId = ref<string | null>(null);
const cashbackUsername = ref<string | null>(null);
// Хаб возвращается после закрытия под-модалки действия: HeadlessUI не умеет
// стек диалогов, поэтому закрываем хаб → открываем действие → возвращаемся.
const customerHubReturnAfterAction = ref(false);
const customerHubContactOrderId = ref<string | null>(null);

function openCustomerHub(prefill: {
  username?: string | null;
  telegramId?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  orderId?: string | null;
} | null = null) {
  if (showCustomerHubModal.value || showFindInviterModal.value || lookupActionBusy.value || pendingLookupAction.value) return;
  const resolvedUsername = prefill?.username || prefill?.telegramId || null;
  // Без username хаб открывается в режиме поиска, но заказ помнит: после
  // поиска появится «Написать клиенту» именно по этому заказу.
  customerHubPrefill.value = resolvedUsername || prefill?.customerId || prefill?.orderId
    ? {
        username: resolvedUsername,
        customerId: prefill?.customerId ?? null,
        customerName: prefill?.customerName ?? null,
        orderId: prefill?.orderId ?? null,
      }
    : null;
  customerHubReturnAfterAction.value = false;
  customerHubContactOrderId.value = null;
  showCustomerHubModal.value = true;
}

function closeCustomerHub() {
  showCustomerHubModal.value = false;
  customerHubReturnAfterAction.value = false;
  customerHubContactOrderId.value = null;
  if (messengerStore.activeAccountId && messengerStore.activePeerId) {
    void messengerStore.fetchCustomerContext(messengerStore.activeAccountId, messengerStore.activePeerId);
  }
}

// Хаб открыт для этой карточки: из неё (prefill с orderId) или после возврата
// к последнему найденному клиенту (prefill без orderId).
function isHubOpenForOrder(order: { id: string; telegram_username?: string | null }) {
  if (!showCustomerHubModal.value) return false;
  if (customerHubPrefill.value?.orderId === order.id) return true;
  return !customerHubPrefill.value?.orderId && lastHubCustomer.value?.username === order.telegram_username;
}

function rememberHubCustomer(payload: { username: string; customerId: string | null; customerName: string | null }) {
  lastHubCustomer.value = payload;
  const previous = customerHubPrefill.value;
  if (previous) {
    const sameCustomer = previous.customerId && payload.customerId
      ? previous.customerId === payload.customerId
      : Boolean(previous.username && payload.username && previous.username.replace(/^@+/, '').toLowerCase() === payload.username.replace(/^@+/, '').toLowerCase());
    customerHubPrefill.value = { ...payload, orderId: sameCustomer ? previous.orderId : null };
  }
}

function maybeReopenCustomerHub() {
  if (!customerHubReturnAfterAction.value) return;
  if (showCustomerHubModal.value || showBlockModal.value || showInviteBanModal.value || showNoteModal.value ||
      showCustomerSettingsModal.value || showInviterMessageModal.value || showFindInviterModal.value ||
      showDiscountBlockModal.value || showCashbackModal.value || lookupActionBusy.value) return;
  customerHubReturnAfterAction.value = false;
  customerHubContactOrderId.value = null;
  // Клиент искали вручную — возвращаемся к нему, а не к пустому поиску.
  if (!customerHubPrefill.value && lastHubCustomer.value) {
    customerHubPrefill.value = {
      username: lastHubCustomer.value.username,
      customerId: lastHubCustomer.value.customerId,
      customerName: lastHubCustomer.value.customerName,
      orderId: null,
    };
  }
  // Хаб перезагружает данные при каждом открытии — клиент всегда свежий.
  showCustomerHubModal.value = true;
}

function openOrderFromCustomerHub(orderId: string) {
  closeCustomerHub();
  viewOrder(orderId);
}

function handleCustomerHubNotify(payload: { ok: boolean; message: string }) {
  showOrderToast({ kind: payload.ok ? 'success' : 'error', message: payload.message });
}

async function handleCustomerHubAction(action: CustomerHubAction, context: CustomerHubActionContext) {
  if (action === 'contact') {
    // Генерация сообщения не открывает модалку — хаб остаётся открытым.
    if (!context.orderId || generatingMessageForOrder.value) return;
    customerHubContactOrderId.value = context.orderId;
    await contactClient(context.orderId);
    customerHubContactOrderId.value = null;
    return;
  }
  if (action === 'chat') {
    if (messengerStore.accounts.length > 0 && (context.telegramId || context.username || context.customerId)) {
      showCustomerHubModal.value = false;
      void messengerStore.openChatInDrawer({
        customerId: context.customerId || undefined,
        telegramId: context.telegramId || undefined,
        username: context.username || undefined,
      });
      return;
    }
    if (context.username) {
      window.open(`https://t.me/${context.username}`, '_blank');
    } else if (context.telegramId) {
      window.open(`tg://openmessage?user_id=${context.telegramId}`, '_blank');
    } else {
      showOrderToast({ kind: 'error', message: 'У клиента нет Telegram.' });
    }
    return;
  }
  customerHubReturnAfterAction.value = true;
  showCustomerHubModal.value = false;
  // Первая модалка должна вернуть фокус до открытия следующей (паттерн очереди).
  await nextTick();
  if (action === 'block') {
    openBlockModal(context.username, context.customerId);
  } else if (action === 'discount-block') {
    discountBlockCustomerId.value = context.customerId || '';
    lastHubDiscountBlock.value = context.discountBlock ?? null;
    showDiscountBlockModal.value = true;
  } else if (action === 'cashback') {
    if (!context.customerId) {
      showOrderToast({ kind: 'error', message: 'Нет данных клиента для кэшбэка.' });
      maybeReopenCustomerHub();
      return;
    }
    cashbackCustomerId.value = context.customerId;
    cashbackUsername.value = context.username || null;
    showCashbackModal.value = true;
  } else if (action === 'invite-ban') {
    inviteBanCustomerId.value = context.customerId;
    inviteBanUsername.value = context.username;
    showInviteBanModal.value = true;
  } else if (action === 'remove-invite-ban') {
    // Снимаем запрет приглашать с самого клиента и возвращаемся в хаб —
    // плашка статуса перечитается при переоткрытии.
    await removeInviterBan(context.inviteBanId);
    maybeReopenCustomerHub();
  } else if (action === 'note') {
    noteModalMode.value = 'card';
    notePrefillUsername.value = context.username;
    noteCustomerId.value = context.customerId || undefined;
    noteCustomerName.value = context.customerName || '';
    noteInitialText.value = context.notes;
    showNoteModal.value = true;
  } else if (action === 'wholesale') {
    customerSettingsPrefill.value = { username: context.username };
    showCustomerSettingsModal.value = true;
  } else if (action === 'find-inviter') {
    pendingLookupAction.value = null;
    lookupActionRevision += 1;
    findInviterPrefill.value = { username: context.username };
    showFindInviterModal.value = true;
  }
}

async function handleCustomerHubInviterAction(action: HubInviterAction, inviter: CustomerHubInviter) {
  if (action === 'copy') {
    // Копирование username не требует модалки — хаб остаётся открытым.
    await copyInviterUsername(inviter.username || undefined);
    return;
  }
  customerHubReturnAfterAction.value = true;
  showCustomerHubModal.value = false;
  await nextTick();
  if (action === 'message' && inviter.customer_id) {
    openInviterMessage({ customerId: inviter.customer_id, username: inviter.username || '' });
  } else if (action === 'block') {
    openBlockModal(inviter.username || '', inviter.customer_id);
  } else if (action === 'invite-ban') {
    openInviteBanModal({ customerId: inviter.customer_id, username: inviter.username || '' });
  } else if (action === 'remove-ban') {
    await removeInviterBan(inviter.invite_ban_id);
    maybeReopenCustomerHub();
  }
}

// Модалка блокировки клиента
const showBlockModal = ref(false);
const blockPrefillUsername = ref<string>('');
const blockCustomerId = ref<string | null>(null);
const showInviteBanModal = ref(false);
const inviteBanCustomerId = ref<string | null>(null);
const inviteBanUsername = ref('');
const showInviterMessageModal = ref(false);
const inviterMessageCustomerId = ref<string | null>(null);
const inviterMessageUsername = ref('');
const inviterMessageText = ref('');
const sendingInviterMessage = ref(false);
const removingInviterBanId = ref<string | null>(null);

function openBlockModal(prefill?: string, customerId: string | null = null) {
  blockPrefillUsername.value = prefill ?? '';
  blockCustomerId.value = customerId;
  showBlockModal.value = true;
}

async function copyInviterUsername(username?: string | null) {
  if (!username) return;
  const text = `@${username}`;
  if (!(await copyText(text))) {
    window.prompt('Скопируйте username', text);
  } else {
    showOrderToast({ kind: 'success', message: `${text} скопирован` });
  }
}

function openInviteBanModal(target: { customerId: string | null; username: string }) {
  inviteBanCustomerId.value = target.customerId;
  inviteBanUsername.value = target.username;
  showInviteBanModal.value = true;
}

async function removeInviterBan(banId: string | null | undefined) {
  if (!banId || removingInviterBanId.value || !window.confirm('Снять запрет приглашать?')) return;
  removingInviterBanId.value = banId;
  try {
    const response = await fetch(`/api/admin/crm/invite-bans/${encodeURIComponent(banId)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({}),
    });
    if (!response.ok) throw new Error('failed');
    await handleInviteBanChanged();
    showOrderToast({ kind: 'success', message: 'Запрет приглашать снят' });
  } catch {
    showOrderToast({ kind: 'error', message: 'Не удалось снять запрет' });
  } finally {
    removingInviterBanId.value = null;
  }
}

async function handleInviteBanChanged() {
  showInviteBanModal.value = false;
  await refreshOrders({ skipNotify: true });
  maybeReopenCustomerHub();
}

/** Заморозка изменилась: хаб переоткроется (из close) и перезагрузит статус. */
function handleDiscountBlockChanged() {
  // Ничего не закрываем принудительно: сабмит оставляет модалку открытой
  // для повторной правки, снятие закрывает её само (emit close).
  // Статус на кнопке хаба обновится при переоткрытии.
  lastHubDiscountBlock.value = null;
}

function handleCashbackChanged() {
  // Баланс обновился — хаб перечитает карточку при возврате.
}

function openInviterMessage(target: { customerId: string | null; username: string }) {
  inviterMessageCustomerId.value = target.customerId;
  inviterMessageUsername.value = target.username;
  inviterMessageText.value = '';
  showInviterMessageModal.value = true;
}

function closeInviterMessage() {
  if (sendingInviterMessage.value) return;
  showInviterMessageModal.value = false;
  maybeReopenCustomerHub();
}

async function sendInviterMessage() {
  if (!inviterMessageCustomerId.value || !inviterMessageText.value.trim() || sendingInviterMessage.value) return;
  sendingInviterMessage.value = true;
  try {
    const response = await fetch('/api/admin/crm/bot/send-custom', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        customer_id: inviterMessageCustomerId.value,
        text: inviterMessageText.value.trim(),
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.ok) throw new Error(data?.message || data?.error || 'send_failed');
    showInviterMessageModal.value = false;
    showOrderToast({ kind: 'success', message: 'Сообщение отправлено' });
  } catch (error: any) {
    showOrderToast({ kind: 'error', message: error?.message || 'Не удалось отправить сообщение' });
  } finally {
    sendingInviterMessage.value = false;
  }
}

const showNoteModal = ref(false);
const showCustomerSettingsModal = ref(false);

function pluralPositions(value: number) {
  const mod10 = value % 10;
  const mod100 = value % 100;
  if (mod10 === 1 && mod100 !== 11) return 'позиция';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 'позиции';
  return 'позиций';
}

function handleCustomerSettingsSaved(payload: { username: string; minQuantity: number | null }) {
  if (payload.minQuantity === null) {
    showOrderToast({
      kind: 'success',
      message: `Персональный минимум @${payload.username} сброшен к уровню.`,
    });
    return;
  }
  showOrderToast({
    kind: 'success',
    message: `Персональный минимум @${payload.username}: ${payload.minQuantity} ${pluralPositions(payload.minQuantity)}.`,
  });
}

const noteModalMode = ref<'toolbar' | 'card'>('toolbar');
const notePrefillUsername = ref('');
const noteCustomerId = ref<string | undefined>(undefined);
const noteCustomerName = ref('');
const noteInitialText = ref<string | null>(null);

function openNoteModal() {
  noteModalMode.value = 'toolbar';
  notePrefillUsername.value = '';
  noteCustomerId.value = undefined;
  noteCustomerName.value = '';
  noteInitialText.value = null;
  showNoteModal.value = true;
}

function handleNoteSaved(payload: {
  kind: 'active' | 'pending' | 'cleared';
  customerId?: string;
  username?: string;
  notes: string | null;
}) {
  if (payload.customerId) {
    crmStore.patchCustomerNotesOnOrders(payload.customerId, payload.notes);
  }
  if (payload.kind === 'pending') {
    showOrderToast({
      kind: 'success',
      message: `Заметка сохранена. Появится, когда @${payload.username || 'клиент'} сделает заказ.`,
    });
    return;
  }
  if (payload.kind === 'cleared') {
    showOrderToast({ kind: 'success', message: 'Заметка удалена.' });
    return;
  }
  showOrderToast({ kind: 'success', message: 'Заметка сохранена.' });
}
function handleBlockCreated(payload: { kind: 'active' | 'pending'; username: string }) {
  const verb = payload.kind === 'pending'
    ? 'превентивный бан создан (активируется при первом заходе)'
    : 'клиент заблокирован';
  // В CrmOrders нет глобального toast-стека — пока используем нативное уведомление
  // браузера. Когда будет общая toast-инфраструктура (см. фоновую задачу про
  // унификацию уведомлений) — мигрируем сюда.
  window.alert(`@${payload.username}: ${verb}`);
}
function handleBlockNotifyResult(payload: { ok: boolean; error?: string; text?: string; username?: string }) {
  if (payload.ok) {
    showOrderToast({ kind: 'success', message: 'Сообщение о блокировке отправлено клиенту.' })
  } else if (payload.username && payload.text) {
    // Failed - show toast with Telegram link button
    const encodedText = encodeURIComponent(payload.text)
    const tgUrl = `https://t.me/${payload.username}?text=${encodedText}`
    showOrderToast({
      kind: 'error',
      message: 'Не удалось отправить сообщение о блокировке. Напишите клиенту вручную.',
      action: { label: 'Написать в Telegram', url: tgUrl },
    })
  }
}

const paymentModalOpen = ref(false);
const paymentOrder = ref<Order | null>(null);

// --- Сканер штрихкода клиента (поиск заказа по номеру клиента) ---
const clientCodeValue = ref("");
const scannedBarcode = ref("");
const clientCodeInputRef = ref<HTMLInputElement | null>(null);
const isLookingUpClientCode = ref(false);
const lastClientCodeMessage = ref("");
let clientCodeLookupSeq = 0;
const dragOrder = ref<Order | null>(null);
const activeDropColumn = ref<string | null>(null);
const updatingOrderId = ref<string | null>(null);
const pickupCellsModalOpen = ref(false);
const pickupCellCapacityInput = ref(50);
const pickupCellsError = ref("");
const pickupCellsLoadError = ref("");
const savingPickupCellCapacity = ref(false);
const pickupCellsLoaded = ref(false);
const cardPaymentsModalOpen = ref(false);
const cardLimitRefreshError = ref(false);
const refreshingCardLimit = ref(false);
let cardLimitTimer: ReturnType<typeof setInterval> | null = null;
let cardLimitDisposed = false;

function currentCardBusinessDate() {
  return getCardLimitBusinessDateKey();
}
const cardLimitBusinessDate = ref(currentCardBusinessDate());
// Считаем необработанные заявки, а не непросмотренные уведомления.
const toolbarCardNewRequestCount = computed(() =>
  crmStore.cardPaymentAdminSnapshot?.requests?.filter((request) => request.status === "new").length || 0,
);
const toolbarCardLimits = computed(() => {
  const limits = crmStore.cardPaymentAdminSnapshot?.limits;
  if (!limits || limits.business_date !== cardLimitBusinessDate.value) return null;
  if (![limits.daily_limit_minor, limits.remaining_today_minor].every(
    (amount) => Number.isSafeInteger(amount) && amount >= 0,
  )) return null;
  return limits;
});
const toolbarCardLimitState = computed(() => {
  if (cardLimitRefreshError.value) return "error";
  if (toolbarCardLimits.value) return "ready";
  if (refreshingCardLimit.value || crmStore.loadingCardPaymentAdmin) return "loading";
  return "unavailable";
});
const toolbarCardRemaining = computed(() => {
  const minor = toolbarCardLimits.value?.remaining_today_minor;
  if (minor == null) return "";
  return `${new Intl.NumberFormat("ru-BY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(minor / 100)} BYN`;
});
// Только визуальная доля свободного лимита; сумму и финансовые правила отдаёт сервер.
const toolbarCardRemainingPercent = computed(() => {
  const limits = toolbarCardLimits.value;
  if (!limits || limits.daily_limit_minor <= 0) return 0;
  return Math.min(100, Math.max(0,
    limits.remaining_today_minor / limits.daily_limit_minor * 100,
  ));
});
const toolbarCardLimitMessage = computed(() => {
  if (toolbarCardLimitState.value === "loading") return "Загружаем лимит…";
  if (toolbarCardLimitState.value !== "ready") return "Лимит недоступен";
  return toolbarCardLimits.value?.remaining_today_minor === 0
    ? "Лимит исчерпан" : "осталось";
});

async function refreshToolbarCardLimit() {
  if (cardLimitDisposed) return;
  cardLimitBusinessDate.value = currentCardBusinessDate();
  // Не мешаем загрузке и сохранению в существующем окне лимитов.
  if (cardPaymentsModalOpen.value || refreshingCardLimit.value || crmStore.loadingCardPaymentAdmin) return;
  if (document.visibilityState !== "visible") return;
  refreshingCardLimit.value = true;
  try {
    const previousSnapshot = crmStore.cardPaymentAdminSnapshot;
    await crmStore.fetchCardPaymentAdmin({
      background: true,
      shouldApply: () => !cardLimitDisposed && !cardPaymentsModalOpen.value
        && crmStore.cardPaymentAdminSnapshot === previousSnapshot,
    });
    if (!cardLimitDisposed) {
      cardLimitBusinessDate.value = currentCardBusinessDate();
      cardLimitRefreshError.value = false;
    }
  } catch {
    if (!cardLimitDisposed) cardLimitRefreshError.value = true;
  } finally {
    if (!cardLimitDisposed) refreshingCardLimit.value = false;
  }
}

watch(() => crmStore.cardPaymentAdminSnapshot, (snapshot) => {
  if (!snapshot) return;
  cardLimitBusinessDate.value = currentCardBusinessDate();
  cardLimitRefreshError.value = false;
});
watch(cardPaymentsModalOpen, (open) => {
  if (!open) void refreshToolbarCardLimit();
});

// Клиент, на котором окно оплаты картой откроется сразу (из карточки клиента).
const cardPaymentsFocusAccount = ref<string | null>(null);

function openCardPaymentsModal(focusAccount: string | null = null) {
  cardPaymentsFocusAccount.value = focusAccount;
  cardPaymentsModalOpen.value = true;
}

/** Клик по данным оплаты картой в карточке клиента — к его настройкам в «Аккаунтах». */
function openCardSettingsFromCustomerHub(account: string) {
  closeCustomerHub();
  openCardPaymentsModal(account);
}

async function loadPickupCells() {
  pickupCellsLoadError.value = "";
  pickupCellsLoaded.value = false;
  try {
    await crmStore.fetchPickupCells();
    pickupCellCapacityInput.value = pickupCells.value.capacity;
    pickupCellsLoaded.value = true;
  } catch (error: any) {
    pickupCellsLoadError.value = error?.message || "Не удалось загрузить ячейки";
  }
}

function openPickupCellsModal() {
  pickupCellsModalOpen.value = true;
  pickupCellsError.value = "";
}

function closePickupCellsModal() {
  if (savingPickupCellCapacity.value) return;
  pickupCellsModalOpen.value = false;
}

async function savePickupCellCapacity() {
  pickupCellsError.value = "";
  if (!pickupCellsLoaded.value) {
    pickupCellsError.value = "Сначала загрузите данные о ячейках";
    return;
  }
  const capacity = Number(pickupCellCapacityInput.value);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100) {
    pickupCellsError.value = "Введите целое число от 1 до 100";
    return;
  }
  savingPickupCellCapacity.value = true;
  try {
    await crmStore.updatePickupCellCapacity(capacity);
    pickupCellCapacityInput.value = pickupCells.value.capacity;
    showOrderToast({ kind: "success", message: `Количество ячеек: ${capacity}` });
  } catch (error: any) {
    pickupCellsError.value = error?.message || "Не удалось сохранить количество ячеек";
  } finally {
    savingPickupCellCapacity.value = false;
  }
}

function openOrderFromPickupCell(orderId: string) {
  pickupCellsModalOpen.value = false;
  viewOrder(orderId);
}

// Dropdown states
const settingsDropdownOpen = ref(false);
const moreDropdownOpen = ref(false);
const settingsDropdownRef = ref<HTMLElement | null>(null);
const moreDropdownRef = ref<HTMLElement | null>(null);

// Computed for settings indicator
const hasActiveSettings = computed(() =>
  autoRefreshEnabled.value || notificationsEnabled.value || soundEnabled.value
);

const searchQuery = ref("");
let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let dotaKeyBuffer = "";
let dotaKeyTimer: ReturnType<typeof setTimeout> | null = null;
const dotaOverlayActive = ref(false);
let dotaOverlayTimer: ReturnType<typeof setTimeout> | null = null;

function triggerDotaOverlay() {
  // Мгновенное появление без анимации
  dotaOverlayActive.value = true;
  if (dotaOverlayTimer) {
    clearTimeout(dotaOverlayTimer);
  }
  dotaOverlayTimer = setTimeout(() => {
    if (!dotaKeyBuffer) {
      dotaOverlayActive.value = false;
    }
  }, 450);
}

function hideDotaOverlay() {
  // Мгновенное исчезновение без анимации
  if (dotaOverlayTimer) {
    clearTimeout(dotaOverlayTimer);
    dotaOverlayTimer = null;
  }
  dotaOverlayActive.value = false;
}

function normalizeScannedBarcode(raw: string): string {
  const trimmed = raw.trim();
  if (/^[qQйЙ]\d{12}$/.test(trimmed)) return `Q${trimmed.slice(1)}`;
  if (/^\d{12}$/.test(trimmed)) return trimmed;
  return "";
}

function onBarcodeInput(event: Event) {
  const code = normalizeScannedBarcode((event.target as HTMLInputElement).value);
  if (code) submitClientCodeLookup(code);
}

function submitClientCodeLookup(code: string) {
  clientCodeValue.value = code;
  submitClientCode();
}

function handleGlobalKeydown(event: KeyboardEvent) {
  if (props.inactive) return;
  // Ignore if user is typing in an input, textarea, select, or contenteditable
  const target = event.target as HTMLElement | null;
  if (
    target &&
    (target.tagName === "INPUT" ||
     target.tagName === "TEXTAREA" ||
     target.tagName === "SELECT" ||
     target.isContentEditable)
  ) {
    return;
  }

  // Check if pressed key is a digit 0-9
  if (/^[0-9]$/.test(event.key)) {
    event.preventDefault();

    // Append digit to buffer
    dotaKeyBuffer += event.key;
    if (dotaKeyTimer) clearTimeout(dotaKeyTimer);
    if (dotaKeyBuffer.length === 12) {
      const code = dotaKeyBuffer;
      dotaKeyBuffer = "";
      searchQuery.value = "";
      handleSearch();
      hideDotaOverlay();
      submitClientCodeLookup(code);
      return;
    }

    // Set search query immediately
    searchQuery.value = dotaKeyBuffer;
    handleSearch();
    triggerDotaOverlay();

    // Reset buffer after 1.2 seconds of inactivity so next typing starts fresh
    dotaKeyTimer = setTimeout(() => {
      dotaKeyBuffer = "";
      dotaKeyTimer = null;
      hideDotaOverlay();
    }, 1200);
  } else if (event.key === "Backspace") {
    // Backspace removes last digit or clears quick filter
    if (dotaKeyBuffer.length > 0) {
      event.preventDefault();
      dotaKeyBuffer = dotaKeyBuffer.slice(0, -1);
      searchQuery.value = dotaKeyBuffer;
      handleSearch();
      if (dotaKeyBuffer.length > 0) {
        triggerDotaOverlay();
      } else {
        hideDotaOverlay();
      }
    } else if (searchQuery.value) {
      event.preventDefault();
      searchQuery.value = "";
      handleSearch();
      hideDotaOverlay();
    }
  } else if (event.key === "Escape") {
    // Clear quick filter on ESC
    if (searchQuery.value || dotaKeyBuffer) {
      event.preventDefault();
      searchQuery.value = "";
      dotaKeyBuffer = "";
      handleSearch();
      hideDotaOverlay();
    }
  }
}

// Use store for notification settings (global)
const {
  notificationsEnabled,
  soundEnabled,
  autoRefreshEnabled,
  ordersConnectionState,
  unseenOrderIds: storeUnseenOrderIds,
  newOrdersCount
} = storeToRefs(crmStore);

const lastUpdateAt = ref<Date | null>(null);
const isRefreshing = ref(false);
const boardSyncFailed = ref(false);
const boardSyncing = ref(false);
const syncWarning = computed(() => boardSyncFailed.value || ordersConnectionState.value === 'disconnected');
const syncHealthy = computed(() => autoRefreshEnabled.value && !syncWarning.value && !boardSyncing.value && ordersConnectionState.value === 'connected' && lastUpdateAt.value !== null);
const syncStatus = computed(() => {
  const time = lastUpdateAt.value ? lastUpdateLabel.value : null;
  if (!autoRefreshEnabled.value) return time ? `Автообновление выключено · данные на ${time}` : 'Автообновление выключено';
  if (syncWarning.value) return time ? `Нет обновления · данные на ${time}` : 'Нет обновления';
  if (boardSyncing.value || ordersConnectionState.value === 'connecting') return 'Синхронизация…';
  return time ? `Обновлено в ${time}` : 'Загрузка…';
});
const newOrderHighlight = ref(false);
// Local unseenOrderIds synced with store
const unseenOrderIds = computed(() => storeUnseenOrderIds.value);

const notificationsSupported =
  typeof window !== "undefined" && "Notification" in window;

let unsubscribeOrderActivity: (() => void) | null = null;
let boardRefreshTimer: ReturnType<typeof setTimeout> | null = null;
let pendingBoardRefresh: string | null | undefined;
let ordersRefreshInFlight: Promise<boolean> | null = null;
let ordersRefreshController: AbortController | null = null;
let highlightTimer: ReturnType<typeof setTimeout> | null = null;

const previewLimit = 4;
const expandedOrders = ref<Set<string>>(new Set());

// Тост по операциям с заказами: success / error / info. Костя 10.05.2026:
// «нажимаешь "Собрано" или "Выдать" — пусть тост вылазит, что отправилось
// успешно или не отправилось». Раньше был только error-тост (orderError);
// теперь — единая плашка с тремя видами.
type OrderToastKind = "success" | "error" | "info";
interface OrderToastAction {
  label: string;
  url: string;
}
interface OrderToastCopyable {
  label: string;
  value: string;
}
interface OrderToast {
  kind: OrderToastKind;
  message: string;
  action?: OrderToastAction;
  copyable?: OrderToastCopyable;
}
const orderToast = ref<OrderToast | null>(null);
const orderToastTimeout = ref<ReturnType<typeof setTimeout> | null>(null);

function showOrderToast(toast: OrderToast) {
  orderToast.value = toast;
  if (orderToastTimeout.value) {
    clearTimeout(orderToastTimeout.value);
  }
  // Ошибки не пропадают автоматически — менеджер сам нажмёт крестик.
  // Костя 15.05.2026: «сообщения с ошибками сделай так чтобы они
  // автоматически НЕ пропадали, а только когда менеджер сам нажмёт».
  if (toast.kind !== 'error') {
    orderToastTimeout.value = setTimeout(() => {
      orderToast.value = null;
    }, 4000);
  }
}

function dismissOrderToast() {
  orderToast.value = null;
  if (orderToastTimeout.value) {
    clearTimeout(orderToastTimeout.value);
    orderToastTimeout.value = null;
  }
}

function copyToastValue(value: string) {
  navigator.clipboard.writeText(value).catch(() => {
    // Fallback: textarea trick for older browsers
    const el = document.createElement('textarea');
    el.value = value;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
  });
}

function getOrderOrderLevelDiscount(order: Order) {
  // Скидка менеджера на заказ = общее уменьшение минус списание кэшбэка и скидка за плохую погоду,
  // чтобы не показывать одно и то же дважды.
  return Math.max(0, getOrderTotalDiscount(order) - getOrderCashbackRedeemed(order) - getOrderBadWeatherDiscount(order));
}

function getOrderBadWeatherDiscount(order: Order) {
  return Number(order.bad_weather_discount_amount || 0);
}

function onBadWeatherToggled(payload: { enabled: boolean; message: string; recalculatedCount: number }) {
  showOrderToast({ kind: 'success', message: payload.message });
  if (payload.recalculatedCount > 0) {
    void refreshOrders({ skipNotify: true });
  }
}

function getOrderTotalDiscount(order: Order) {
  return Math.max(
    0,
    Number(order.total_amount || 0) + Number(order.additional_cost || 0) - Number(order.final_amount || 0),
  );
}

/** Списание кэшбэка на заказе (BYN). 0 — кэшбэк не использовали. */
function getOrderCashbackRedeemed(order: Order) {
  return Number(order.cashback_redeemed_minor || 0) / 100;
}

/** Текущий баланс кэшбэка на счету клиента (BYN). */
function getCustomerCashbackBalance(order: Order) {
  return Math.max(0, Number(order.customer_cashback_balance_minor || 0)) / 100;
}

function formatCustomerCashbackBalance(order: Order) {
  const amount = getCustomerCashbackBalance(order);
  const formatted = new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return `${formatted} BYN`;
}

function handleNewOrders(newOrders: Order[]) {
  if (!newOrders.length) return;
  newOrderHighlight.value = true;
  if (highlightTimer) {
    clearTimeout(highlightTimer);
  }
  highlightTimer = setTimeout(() => {
    newOrderHighlight.value = false;
  }, 2600);
}

const deliveredModalOpen = ref(false);
const deliveredFilter = ref<DeliveredFilter>("today");
const deliveredSearch = ref("");
const deliveredFilterOptions: Array<{ value: DeliveredFilter; label: string }> =
  [
    { value: "today", label: "Сегодня" },
    { value: "week", label: "7 дней" },
    { value: "month", label: "30 дней" },
    { value: "all", label: "За всё время" },
  ];
const pendingDeliveredPreset = ref<DeliveredFilter | null>(null);
const showPasswordModal = ref(false);
const passwordInput = ref("");
const passwordError = ref("");
const verifyingPassword = computed(() => verifyingProfitAccess.value);
const generatingMessageForOrder = ref<string | null>(null);
const userbotDisconnected = ref(false);
let userbotStatusTimer: ReturnType<typeof setInterval> | null = null;

async function refreshUserbotStatus() {
  try {
    const response = await fetch('/api/admin/crm/bot/status', { credentials: 'include' });
    if (!response.ok) return;
    const data = await response.json();
    userbotDisconnected.value = data?.userbot_connected === false;
  } catch {
    // Не блокируем доску, если статус бота временно недоступен.
  }
}

// Discount modal state
const discountModalOpen = ref(false);
const discountOrder = ref<Order | null>(null);
const discountAmount = ref<number | string>(0);
const discountPercent = ref(0);
const additionalCost = ref<number | string>(0);
const orderPriceError = ref("");
const isApplyingDiscount = ref(false);
let orderPriceGeneration = 0;
const orderPriceAdditionalLocked = computed(() => {
  const order = crmStore.orders.find(item => item.id === discountOrder.value?.id) || discountOrder.value;
  return Number(order?.paid_amount || 0) > 0 || order?.status === "delivered";
});
const orderPriceSubtotal = computed(() => {
  const order = discountOrder.value;
  if (!order) return 0;
  return order.items?.length
    ? Math.round(order.items.reduce((sum, item) => sum + Number(item.total_price || 0), 0) * 100) / 100
    : Number(order.total_amount || 0);
});
const orderPriceValidation = computed(() => {
  const discount = Number(discountAmount.value);
  const extra = Number(additionalCost.value);
  const validMoney = (value: number | string, amount: number) => String(value).trim() !== ""
    && Number.isFinite(amount) && amount >= 0 && amount <= 999999999.99
    && Math.abs(amount * 100 - Math.round(amount * 100)) < 0.00001;
  if (!validMoney(discountAmount.value, discount) || discount > orderPriceSubtotal.value)
    return "Скидка: сумма от 0 до стоимости товаров, с точностью до копеек.";
  if (!validMoney(additionalCost.value, extra))
    return "Добавочная стоимость: неотрицательная сумма с точностью до копеек.";
  return "";
});
const orderPriceFinal = computed(() => {
  // Списание кэшбэка не редактируется в модалке — просто вычитается,
  // как на сервере (PATCH сохраняет cashback_redeemed_minor в final).
  const order = discountOrder.value;
  const cashback = order ? getOrderCashbackRedeemed(order) : 0;
  const badWeather = order ? getOrderBadWeatherDiscount(order) : 0;
  return Math.max(0, Math.round((
    Math.max(0, orderPriceSubtotal.value - Number(discountAmount.value))
    * (1 - discountPercent.value / 100) + Number(additionalCost.value) - badWeather - cashback
  ) * 100) / 100);
});

const noCashbackAccrual = ref(false);
const cashbackPreviewLoading = ref(false);
const cashbackPreviewContext = ref<{
  eligible: boolean;
  frozen: boolean;
  level: number;
  base_rate: number;
  is_wholesale: boolean;
  wholesale_rate: number;
  order_tiers: Array<{ min_byn: number; rate: number }>;
  excluded_accrual_non_redeemable_byn?: number;
  excluded_accrual_redeemable_byn?: number;
  total_items_byn?: number;
  all_items_non_accruable?: boolean;
} | null>(null);

const orderPriceCashbackPreview = computed(() => {
  if (noCashbackAccrual.value) {
    return { amountByn: 0, rate: 0, frozen: false };
  }
  const ctx = cashbackPreviewContext.value;
  if (!ctx) {
    return { amountByn: 0, rate: 0, frozen: false };
  }
  if (ctx.frozen || !ctx.eligible) {
    return { amountByn: 0, rate: 0, frozen: Boolean(ctx.frozen) };
  }
  if (ctx.all_items_non_accruable) {
    return { amountByn: 0, rate: 0, frozen: false };
  }
  const finalByn = Math.max(0, Number(orderPriceFinal.value || 0));
  const totalItemsByn = Math.max(0, Number(ctx.total_items_byn || orderPriceSubtotal.value || 0));
  const redeemedByn = discountOrder.value ? getOrderCashbackRedeemed(discountOrder.value) : 0;
  const amountBeforeRedeem = finalByn + redeemedByn;
  const orderDiscountRatio =
    totalItemsByn > 0 && amountBeforeRedeem < totalItemsByn
      ? amountBeforeRedeem / totalItemsByn
      : 1;
  const finalRatio =
    totalItemsByn > 0 && finalByn < totalItemsByn
      ? finalByn / totalItemsByn
      : 1;
  const excludedShare =
    Math.max(0, Number(ctx.excluded_accrual_non_redeemable_byn || 0)) * orderDiscountRatio +
    Math.max(0, Number(ctx.excluded_accrual_redeemable_byn || 0)) * finalRatio;
  const eligibleByn = Math.max(0, Math.round((finalByn - excludedShare + Number.EPSILON) * 100) / 100);
  const finalMinor = Math.max(0, Math.round(eligibleByn * 100));
  if (finalMinor <= 0) {
    return { amountByn: 0, rate: 0, frozen: false };
  }
  let rate = 0;
  if (ctx.is_wholesale) {
    rate = Number(ctx.wholesale_rate || 0);
  } else if (Number(ctx.level) >= 2) {
    const tiers = [...(ctx.order_tiers || [])].sort(
      (a, b) => Number(a.min_byn || 0) - Number(b.min_byn || 0),
    );
    rate = Number(tiers[0]?.rate ?? ctx.base_rate ?? 0);
    for (const tier of tiers) {
      const minMinor = Math.round(Number(tier.min_byn || 0) * 100);
      if (finalMinor >= minMinor) {
        rate = Number(tier.rate || 0);
      }
    }
  } else {
    rate = Number(ctx.base_rate || 0);
  }
  const accrualMinor = rate > 0 ? Math.floor((finalMinor * rate) / 100) : 0;
  return {
    amountByn: accrualMinor / 100,
    rate,
    frozen: false,
  };
});

// Cancel order modal state
const cancelModalOpen = ref(false);
const cancelOrder = ref<Order | null>(null);
const isCancelling = ref(false);

// Resolve manager action
const resolvingOrderId = ref<string | null>(null);

async function handleResolveAction(order: Order) {
  resolvingOrderId.value = order.id;
  try {
    await crmStore.resolveManagerAction(order.id);
    void loadPickupCells();
    return true;
  } catch (error: any) {
    if (error?.code === "shift_required") {
      void staffShiftBarRef.value?.requestShiftRequired(
        `Обработать заказ #${order.order_number}`,
        () => handleResolveAction(order),
      );
      return false;
    }
    if (error?.outcomeUnknown) {
      showOrderToast({
        kind: "error",
        message: `Заказ #${order.order_number}: ответ не получен. Обновите доску перед повтором.`,
      });
      void refreshOrders({ skipNotify: true });
      return false;
    }
    console.error("[CRM] Resolve action failed:", error);
    showOrderToast({
      kind: "error",
      message: error?.message || "Не удалось обработать заказ",
    });
    return false;
  } finally {
    resolvingOrderId.value = null;
  }
}

async function handleResolveAndAssemble(order: Order) {
  if (resolvingOrderId.value || updatingOrderId.value) return false;
  resolvingOrderId.value = order.id;
  try {
    const resolved = await crmStore.resolveManagerAction(order.id);
    resolvingOrderId.value = null;
    return await advanceOrder({
      ...order,
      ...resolved,
      status: "new",
      needs_manager_action: 0,
    });
  } catch (error: any) {
    if (error?.code === "shift_required") {
      void staffShiftBarRef.value?.requestShiftRequired(
        `Собрать заказ #${order.order_number}`,
        () => handleResolveAndAssemble(order),
      );
      return false;
    }
    if (error?.outcomeUnknown) {
      showOrderToast({
        kind: "error",
        message: `Заказ #${order.order_number}: ответ не получен. Обновите доску перед повтором.`,
      });
      void refreshOrders({ skipNotify: true });
      return false;
    }
    console.error("[CRM] Resolve and assemble failed:", error);
    showOrderToast({
      kind: "error",
      message: error?.message || "Не удалось собрать изменённый заказ",
    });
    return false;
  } finally {
    resolvingOrderId.value = null;
  }
}

// Cancelled orders modal
const cancelledModalOpen = ref(false);

type KanbanColumnConfig = {
  key: "new" | "in_progress" | "delivery";
  label: string;
  description: string;
  filter: (order: Order) => boolean;
  badgeClass: string;
};

type DeliveredFilter = "today" | "week" | "month" | "all";

const deliveredStatuses: Array<Order["status"]> = ["delivered", "completed"];

const kanbanConfig: KanbanColumnConfig[] = [
  {
    key: "new",
    label: "Новые",
    description: "Необходимо собрать заказ",
    filter: (order) =>
      order.needs_manager_action === 1 || order.status === "new",
    badgeClass: "bg-amber-100 text-amber-700",
  },
  {
    key: "in_progress",
    label: "Самовывоз",
    description: "Ожидает выдачи клиенту",
    filter: (order) =>
      order.status === "in_progress" &&
      order.delivery_type !== "delivery" &&
      !order.needs_manager_action,
    badgeClass: "bg-blue-100 text-blue-700",
  },
  {
    key: "delivery",
    label: "Доставка",
    description: "Собранные заказы на доставку",
    filter: (order) =>
      order.status === "in_progress" &&
      order.delivery_type === "delivery" &&
      !order.needs_manager_action,
    badgeClass: "bg-rose-100 text-rose-700",
  },
];

const kanbanColumns = computed(() =>
  kanbanConfig.map((column) => {
    const filtered = orders.value.filter(column.filter);
    if (column.key === "new") {
      filtered.sort(
        (a, b) =>
          (b.needs_manager_action === 1 ? 1 : 0) -
          (a.needs_manager_action === 1 ? 1 : 0),
      );
    }
    return {
      ...column,
      orders: filtered,
    };
  }),
);

function orderCompletedAt(order: Order): string | null {
  return (
    order.completed_at ||
    order.paid_at ||
    order.updated_at ||
    order.created_at ||
    null
  );
}

function isDeliveredInRange(order: Order, filter: DeliveredFilter) {
  if (filter === "all") return true;
  const source = orderCompletedAt(order);
  if (!source) return false;
  const date = new Date(source);
  const now = new Date();
  if (filter === "today") {
    return date.toDateString() === now.toDateString();
  }
  const diff = now.getTime() - date.getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  if (filter === "week") {
    return diff <= 7 * dayMs;
  }
  if (filter === "month") {
    return diff <= 30 * dayMs;
  }
  return true;
}

const filteredDeliveredOrders = computed(() => {
  return storeDeliveredOrders.value
    .sort((a, b) => {
      const dateB = orderCompletedAt(b);
      const dateA = orderCompletedAt(a);
      return (
        (dateB ? new Date(dateB).getTime() : 0) -
        (dateA ? new Date(dateA).getTime() : 0)
      );
    });
});

const deliveredSummary = computed(() => {
  const s = deliveredStats.value;
  if (s) return s;
  return {
    totalCount: 0,
    totalAmount: 0,
    deliveryCount: 0,
    deliveryAmount: 0,
    pickupCount: 0,
    pickupAmount: 0,
  };
});

const deliveredSummaryLabel = computed(() => {
  switch (deliveredFilter.value) {
    case "today":
      return "сегодня";
    case "week":
      return "за 7 дней";
    case "month":
      return "за 30 дней";
    default:
      return "за всё время";
  }
});

const cancelledOrders = computed(() =>
  orders.value.filter((order) => order.status === "cancelled"),
);

const unseenOrdersCount = computed(() => unseenOrderIds.value.size);

const lastUpdateLabel = computed(() => {
  if (!lastUpdateAt.value) return "—";
  return lastUpdateAt.value.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
});

const notificationPermissionStatus = ref<string>('not supported');
function refreshNotificationPermission() {
  notificationPermissionStatus.value = notificationsSupported ? Notification.permission : 'not supported';
}
const notificationPermissionDenied = computed(() => notificationPermissionStatus.value === 'denied');
refreshNotificationPermission();

// Request notification permission (used in settings dropdown)
async function requestNotificationPermission() {
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    try {
      await Notification.requestPermission();
      refreshNotificationPermission();
    } catch (e) {
      console.error("Failed to request notification permission:", e);
    }
  }
}

const nextStatusMap: Record<
  Order["status"],
  "in_progress" | "delivered" | null
> = {
  new: "in_progress",
  in_progress: "delivered",
  completed: null,
  delivered: null,
  cancelled: null,
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "BYN",
    minimumFractionDigits: 0,
  }).format(value);
}

function formatDate(dateString: string) {
  // SQLite хранит время в UTC, добавляем 'Z' для корректной интерпретации
  const isoString =
    dateString.includes("Z") || dateString.includes("+")
      ? dateString
      : dateString.replace(" ", "T") + "Z";
  return new Date(isoString).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Скидка каталога, срезанная с единицы товара на момент оформления.
 *
 * Берём снимок из позиции, а не текущую скидку из каталога: акция могла
 * закончиться или появиться уже после заказа, и тогда пометка врала бы про то,
 * как человек покупал на самом деле. У заказов старше этого снимка поле пустое,
 * и пометки просто нет — это честнее, чем гадать.
 */
function catalogDiscountPerUnit(item: OrderItem): number {
  return Number(item.catalog_discount_per_unit ?? 0);
}

function discountHint(item: OrderItem): string {
  const base = Number(item.base_price_per_unit ?? 0);
  const perUnit = catalogDiscountPerUnit(item);
  if (base > 0) {
    return `Продано со скидкой: было ${base} BYN, скидка ${perUnit} BYN за штуку`;
  }
  return `Продано со скидкой ${perUnit} BYN за штуку`;
}

function orderLotGroups(order: Order) {
  return groupCrmOrderItems(order.items).lots;
}

function orderRegularItems(order: Order) {
  return groupCrmOrderItems(order.items).regularItems;
}

function previewRegularItems(order: Order) {
  const regular = orderRegularItems(order);
  if (expandedOrders.value.has(order.id)) {
    return regular;
  }
  return regular.slice(0, previewLimit);
}

function hiddenRegularItemsCount(order: Order) {
  return Math.max(0, orderRegularItems(order).length - previewLimit);
}

function previewItems(order: Order) {
  if (!order.items) return [];
  if (expandedOrders.value.has(order.id)) {
    return order.items;
  }
  return order.items.slice(0, previewLimit);
}

function toggleOrderExpanded(orderId: string) {
  const next = new Set(expandedOrders.value);
  if (next.has(orderId)) {
    next.delete(orderId);
  } else {
    next.add(orderId);
  }
  expandedOrders.value = next;
}

function isOrderExpanded(orderId: string) {
  return expandedOrders.value.has(orderId);
}

function hiddenItemsCount(order: Order) {
  if (!order.items) return 0;
  return Math.max(0, order.items.length - previewLimit);
}

function pluralizePositions(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "позиция";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20))
    return "позиции";
  return "позиций";
}

function deliveryBadgeClass(order: Order) {
  return order.delivery_type === "delivery"
    ? "bg-rose-100 text-rose-700"
    : "bg-gray-100 text-gray-600";
}

// Плашка «сколько сообщений с клиентом» — подсказка менеджеру по
// степени знакомства перед отправкой авто-уведомления. Костя 11.05.2026:
// «вижу 0 — насторожусь, вижу 20 — спокойно жму». Считается на бэке
function nextStatusLabel(status: Order["status"]) {
  if (status === "new") return "Собрано";
  if (status === "in_progress") return "Выдать";
  return "";
}

function advanceButtonClass(order: Order) {
  if (order.status === "new") return "admin-link-button--primary";
  if (order.status === "in_progress") return "admin-link-button--success";
  return "admin-link-button--muted";
}

function canAdvance(order: Order) {
  return nextStatusMap[order.status] !== null;
}

const minskTodayKey = ref(computeMinskTodayKey());
let minskTodayTimer: ReturnType<typeof setInterval> | null = null;

function computeMinskTodayKey(): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Minsk",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const map: Record<string, string> = {};
    for (const part of parts) {
      if (part.type !== "literal") map[part.type] = part.value;
    }
    return `${map.year}-${map.month}-${map.day}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatPostponedBannerText(forDate: string): string {
  if (!forDate) return "";
  if (forDate <= minskTodayKey.value) {
    return "Заказ должны забрать сегодня";
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(forDate).trim());
  const shortDate = match ? `${match[3]}.${match[2]}` : forDate;
  return `Заказ перенесён на завтра, ${shortDate}`;
}

async function handlePostponeOrder(order: Order) {
  if (updatingOrderId.value || order.postponed_for_date) return;
  updatingOrderId.value = order.id;
  try {
    const updated = await crmStore.postponeOrderToTomorrow(order.id);
    markOrderSeen(order.id);
    const toast = buildAutoNotifyToast(updated.auto_notification, {
      actionDescription: `Заказ #${order.order_number} перенесён на завтра`,
    });
    showOrderToast(toast);
  } catch (error: any) {
    showOrderToast({
      kind: "error",
      message: error?.data?.message || error?.message || "Не удалось перенести заказ на завтра",
    });
  } finally {
    updatingOrderId.value = null;
  }
}

async function handleMarkDeliveryPaid(order: Order) {
  if (updatingOrderId.value) return;
  updatingOrderId.value = order.id;
  try {
    const updated = await crmStore.markDeliveryOrderPaid(order.id);
    markOrderSeen(order.id);
    const toast = buildAutoNotifyToast(updated.auto_notification, {
      actionDescription: `Заказ #${order.order_number} отмечен как оплаченный`,
    });
    showOrderToast(toast);
  } catch (error: any) {
    showOrderToast({
      kind: "error",
      message: error?.data?.message || error?.message || "Не удалось отметить оплату доставки",
    });
  } finally {
    updatingOrderId.value = null;
  }
}

async function issueDeliveryOrderDirectly(order: Order): Promise<boolean> {
  if (updatingOrderId.value) return false;
  const amount = Math.max(0, Number(order.final_amount ?? order.total_amount ?? 0));
  if (amount > 0 && cashAccounts.value.length === 0) {
    try {
      await crmStore.fetchCashAccounts();
    } catch {
      /* handled below */
    }
  }
  const defaultAccount =
    cashAccounts.value.find((account) => account.is_default === 1) ||
    cashAccounts.value[0] ||
    null;
  if (amount > 0 && !defaultAccount) {
    showOrderToast({
      kind: "error",
      message: "Счёт кассы по умолчанию не найден. Проверьте раздел «Финансы».",
    });
    return false;
  }

  updatingOrderId.value = order.id;
  try {
    const result = await crmStore.issueOrder(order.id, {
      payment_type: "bank_transfer",
      payment_account_id: amount > 0 ? defaultAccount?.id : undefined,
      amount,
    });
    markOrderSeen(order.id);
    const toast = buildAutoNotifyToast(result.auto_notification, {
      actionDescription: `Заказ #${order.order_number}: выдан`,
    });
    showOrderToast(toast);
    void loadPickupCells();
    return true;
  } catch (error: any) {
    if (error?.code === "shift_required") {
      await staffShiftBarRef.value?.requestShiftRequired(
        `Выдать заказ #${order.order_number}`,
        () => issueDeliveryOrderDirectly(order),
      );
      return false;
    }
    showOrderToast({
      kind: "error",
      message: error?.data?.message || error?.message || `Не удалось выдать заказ #${order.order_number}`,
    });
    return false;
  } finally {
    updatingOrderId.value = null;
  }
}

async function advanceOrder(order: Order) {
  const nextStatus = nextStatusMap[order.status];
  if (!nextStatus || updatingOrderId.value) return false;

  if (nextStatus === "delivered") {
    if (order.delivery_type === "delivery") {
      return issueDeliveryOrderDirectly(order);
    }
    await openPaymentModal(order);
    return true;
  }

  updatingOrderId.value = order.id;
  try {
    const updated = await crmStore.updateOrder(order.id, { status: nextStatus });
    markOrderSeen(order.id);
    // Тост по итогу авто-уведомления клиенту. Кость 10.05.2026 просил
    // подтверждение «дошло / не дошло» прямо после клика, чтобы менеджер
    // не шёл в карточку заказа проверять плашку.
    const toast = buildAutoNotifyToast(updated.auto_notification, {
      actionDescription: updated.pickup_cell_number
        ? `Заказ #${order.order_number} собран · ячейка ${updated.pickup_cell_number}`
        : `Заказ #${order.order_number}: ${orderStatusLabel(nextStatus, order.delivery_type).toLowerCase()}`,
    });
    showOrderToast(toast);
    void loadPickupCells();
    return true;
  } catch (error: any) {
    if (error?.code === "shift_required") {
      await staffShiftBarRef.value?.requestShiftRequired(
        `Собрать заказ #${order.order_number}`,
        () => advanceOrder(order),
      );
      return false;
    }
    if (error?.outcomeUnknown) {
      showOrderToast({
        kind: "error",
        message: `Заказ #${order.order_number}: ответ не получен. Обновите доску перед повтором.`,
      });
      void refreshOrders({ skipNotify: true });
      return false;
    }
    const errorMessage = error?.code === "pickup_cells_full"
      ? "Свободных ячеек нет. Выдайте или разберите заказ и повторите."
      : error?.message || "Не удалось изменить статус заказа";
    showOrderToast({ kind: "error", message: `Заказ #${order.order_number}: ${errorMessage}` });
    return false;
  } finally {
    updatingOrderId.value = null;
  }
}

function viewOrder(id: string) {
  markOrderSeen(id);
  router.push(`/admin/crm/orders/${id}`);
}

function canDropTo(columnKey: string, order: Order) {
  // Нельзя перетаскивать заказы, требующие действий менеджера
  if (order.needs_manager_action) return false;
  // Из "Новые" в "Собран" (самовывоз) или "Доставка" (доставка)
  if (columnKey === "in_progress") {
    return order.status === "new" && order.delivery_type !== "delivery";
  }
  if (columnKey === "delivery") {
    return order.status === "new" && order.delivery_type === "delivery";
  }
  return false;
}

function onDragStart(order: Order) {
  dragOrder.value = order;
}

function onDragEnd() {
  dragOrder.value = null;
  activeDropColumn.value = null;
}

function onDragOver(columnKey: string) {
  if (!dragOrder.value) return;
  if (canDropTo(columnKey, dragOrder.value)) {
    activeDropColumn.value = columnKey;
  }
}

function onDragLeave(columnKey: string) {
  if (activeDropColumn.value === columnKey) {
    activeDropColumn.value = null;
  }
}

function onDrop(columnKey: string) {
  if (!dragOrder.value) return;
  if (!canDropTo(columnKey, dragOrder.value)) {
    onDragEnd();
    return;
  }

  const order = dragOrder.value;
  onDragEnd();
  deferClick(() => {
    void advanceOrder(order);
  });
}

function speak(text: string) {
  try {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ru-RU";
    u.rate = 1.1;
    window.speechSynthesis.speak(u);
  } catch {
    /* озвучка не критична — при недоступности просто молчим */
  }
}

const cameraScannerOpen = ref(false);

function handleCameraBarcodeDetected(rawCode: string) {
  cameraScannerOpen.value = false;
  clientCodeValue.value = rawCode;
  void submitClientCode();
}

// Сканирование штрихкода клиента (или ручной ввод номера).
// Результат: если есть собранный заказ — открываем модалку выдачи и
// озвучиваем «Заказ номер …».
async function submitClientCode() {
  const raw = clientCodeValue.value.trim();
  if (!raw || isLookingUpClientCode.value || paymentModalOpen.value) return;
  const code = normalizeScannedBarcode(raw);
  if (!code) {
    lastClientCodeMessage.value = "Отсканируйте штрихкод из заказа";
    clientCodeValue.value = "";
    return;
  }
  const seq = ++clientCodeLookupSeq;
  isLookingUpClientCode.value = true;
  lastClientCodeMessage.value = "";
  try {
    const lookup = await crmStore.lookupClientCode(code);
    if (seq !== clientCodeLookupSeq) return;
    if (lookup.result === "ready" && lookup.order) {
      const orderForIssue = lookup.order;
      lastClientCodeMessage.value = "";
      // Загружаем полный обогащённый заказ для модалки выдачи (items, поля).
      let fullOrder: Order;
      try {
        fullOrder = await crmStore.fetchOrder(orderForIssue.id);
      } catch {
        // Если полный заказ не подгрузился — открываем по данным лукапа.
        fullOrder = orderForIssue as unknown as Order;
      }
      await openPaymentModal(fullOrder, code);
      speak(`Заказ номер ${orderForIssue.pickup_cell_number ?? ""}, к оплате ${orderForIssue.final_amount ?? 0} рублей. Проверьте заказ на месте.`);
    } else {
      lastClientCodeMessage.value = "Заказ не найден.";
      speak("Заказ не найден.");
    }
  } catch {
    if (seq !== clientCodeLookupSeq) return;
    lastClientCodeMessage.value = "Не удалось найти заказ по коду. Повторите попытку.";
    speak("Не удалось найти заказ по коду.");
  } finally {
    if (seq === clientCodeLookupSeq) {
      isLookingUpClientCode.value = false;
      clientCodeValue.value = "";
    }
  }
}

async function openPaymentModal(order: Order, barcode = "") {
  scannedBarcode.value = barcode;
  paymentOrder.value = order;
  paymentModalOpen.value = true;
}

function closePaymentModal() {
  paymentModalOpen.value = false;
  paymentOrder.value = null;
}

function handleOrderIssued() {
  void loadPickupCells();
}

async function requestIssueShiftRequired(actionLabel: string, retry: () => Promise<boolean>) {
  await staffShiftBarRef.value?.requestShiftRequired(actionLabel, retry);
}

function openPasswordModal() {
  if (verifyingPassword.value) return;
  passwordInput.value = "";
  passwordError.value = "";
  showPasswordModal.value = true;
}

function closePasswordModal() {
  if (verifyingPassword.value) return;
  showPasswordModal.value = false;
  passwordInput.value = "";
  passwordError.value = "";
}

async function submitPassword() {
  if (!passwordInput.value.trim()) {
    passwordError.value = "Введите ключ";
    return;
  }

  passwordError.value = "";
  try {
    await crmStore.verifyProfitPassword(passwordInput.value.trim());
    showPasswordModal.value = false;
    passwordInput.value = "";
    passwordError.value = "";
  } catch (error) {
    passwordError.value = "Неверный ключ";
  }
}

function handleSearch() {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer);
  }
  searchDebounceTimer = setTimeout(() => {
    void refreshOrders({ skipNotify: true });
  }, 400);
}

function queueBoardRefresh(activitySince: string | null, delay = 800) {
  if (!unsubscribeOrderActivity || !autoRefreshEnabled.value) return;
  // Keep the oldest unapplied change. A full refresh covers any pending delta.
  if (pendingBoardRefresh === undefined || activitySince === null ||
      (pendingBoardRefresh !== null && activitySince < pendingBoardRefresh)) {
    pendingBoardRefresh = activitySince;
  }
  boardSyncing.value = true;
  if (document.visibilityState !== 'visible') return;
  if (boardRefreshTimer) {
    if (delay !== 0) return;
    clearTimeout(boardRefreshTimer);
  }

  boardRefreshTimer = setTimeout(async () => {
    boardRefreshTimer = null;
    if (!autoRefreshEnabled.value || document.visibilityState !== 'visible') return;
    const since = pendingBoardRefresh;
    if (since === undefined) return;
    if (ordersRefreshInFlight) {
      queueBoardRefresh(since);
      return;
    }
    pendingBoardRefresh = undefined;
    const updated = await refreshOrders({ skipNotify: true, activitySince: since });
    if (!updated) queueBoardRefresh(since, 5000);
    else if (pendingBoardRefresh === undefined) boardSyncing.value = false;
  }, delay);
}

async function refreshOrdersManually() {
  isRefreshing.value = true;
  try {
    await refreshOrders();
  } finally {
    isRefreshing.value = false;
  }
}

async function refreshOrders(
  options: { skipNotify?: boolean; showBoardLoader?: boolean; activitySince?: string | null } = {},
) {
  while (ordersRefreshInFlight) await ordersRefreshInFlight;
  if (!unsubscribeOrderActivity) return false;

  const controller = new AbortController();
  ordersRefreshController = controller;
  const timeout = setTimeout(() => controller.abort(), 10_000);
  const request = loadOrders(options, controller.signal);
  ordersRefreshInFlight = request;
  try {
    return await request;
  } finally {
    clearTimeout(timeout);
    ordersRefreshController = null;
    ordersRefreshInFlight = null;
  }
}

async function loadOrders(
  options: { skipNotify?: boolean; showBoardLoader?: boolean; activitySince?: string | null },
  signal: AbortSignal,
) {
  const previousIds = new Set<string>(orders.value.map((order) => order.id));

  try {
    const searchParam = searchQuery.value.trim() || undefined;
    const background = options.showBoardLoader !== true;
    if (searchParam) {
      await crmStore.fetchOrders({
        limit: 200,
        search: searchParam,
        background,
        signal,
      });
    } else if (options.activitySince) {
      await crmStore.syncKanbanBoardSince(options.activitySince, signal);
    } else {
      await crmStore.fetchKanbanBoard({ limit: 200, background, signal });
    }
    if (signal.aborted) return false;
    lastUpdateAt.value = new Date();
    boardSyncFailed.value = false;

    if (options.skipNotify) {
      return true;
    }

    const newOrders = orders.value.filter(
      (order) => !previousIds.has(order.id) && order.status === "new",
    );
    if (newOrders.length > 0) {
      handleNewOrders(newOrders);
    }
    return true;
  } catch (error) {
    if (unsubscribeOrderActivity) boardSyncFailed.value = true;
    if (unsubscribeOrderActivity) console.error("[CRM] Failed to refresh orders:", error);
    return false;
  }
}

function handleOrderCreated(order: Order) {
  showCreateModal.value = false;
  handleNewOrders([order]);
  void refreshOrders({ skipNotify: true });
}

async function handleOrderCreateShiftRequired(payload: {
  label: string;
  retry: () => Promise<boolean>;
}) {
  showCreateModal.value = false;
  await nextTick();
  await staffShiftBarRef.value?.requestShiftRequired(
    payload.label,
    async () => {
      showCreateModal.value = true;
      await nextTick();
      return payload.retry();
    },
  );
}

async function contactClient(orderId: string) {
  if (generatingMessageForOrder.value) return;

  generatingMessageForOrder.value = orderId;

  try {
    const data = await crmStore.generateOrderMessage(orderId);
    const { message, telegramUsername, telegramId } = data;

    const encoded = encodeURIComponent(message);
    if (telegramUsername) {
      window.open(`https://t.me/${telegramUsername}?text=${encoded}`, '_blank');
    } else if (telegramId) {
      window.open(`tg://openmessage?user_id=${telegramId}&text=${encoded}`, '_blank');
    } else {
      showOrderToast({ kind: 'error', message: 'У клиента нет Telegram.' });
    }
  } catch (error: any) {
    console.error('[CRM] Contact client error:', error);
    showOrderToast({ kind: 'error', message: 'Не удалось подготовить сообщение.' });
  } finally {
    generatingMessageForOrder.value = null;
  }
}

const noChangeEnabled = ref(false);
const noChangeLoading = ref(false);

async function loadNoChangeState() {
  try {
    const res = await fetch('/api/admin/crm/no-change', { credentials: 'include' });
    if (!res.ok) return;
    const data = await res.json();
    noChangeEnabled.value = Boolean(data?.enabled);
  } catch (err) {
    console.warn('[CRM] Failed to load no-change state', err);
  }
}

async function toggleNoChange(event: Event) {
  const input = event.target as HTMLInputElement | null;
  const nextValue = Boolean(input?.checked);
  if (noChangeLoading.value) return;
  noChangeLoading.value = true;
  const prevValue = noChangeEnabled.value;
  noChangeEnabled.value = nextValue;
  try {
    const res = await fetch('/api/admin/crm/no-change', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ enabled: nextValue }),
    });
    if (!res.ok) throw new Error('Не удалось сохранить настройку');
    const data = await res.json();
    noChangeEnabled.value = Boolean(data?.enabled);
    showOrderToast({
      kind: 'success',
      message: noChangeEnabled.value
        ? 'Галочка «Нет сдачи» включена: после сборки клиентам уйдёт доп. сообщение'
        : 'Галочка «Нет сдачи» выключена',
    });
  } catch (err: any) {
    noChangeEnabled.value = prevValue;
    if (input) input.checked = prevValue;
    showOrderToast({ kind: 'error', message: err?.message || 'Не удалось переключить «Нет сдачи»' });
  } finally {
    noChangeLoading.value = false;
  }
}

onMounted(async () => {
  workspaceStore.registerCustomerProfileOpener((payload) => {
    openCustomerHub(payload);
  });
  // Сканер штрихкода сразу готов к работе (USB-сканер «печатает» в поле).
  if (!props.inactive) {
    await nextTick(() => clientCodeInputRef.value?.focus());
  }
  void loadNoChangeState();
  void refreshToolbarCardLimit();
  cardLimitTimer = setInterval(() => { void refreshToolbarCardLimit(); }, 30_000);
  minskTodayTimer = setInterval(() => { minskTodayKey.value = computeMinskTodayKey(); }, 60_000);
  void refreshUserbotStatus();
  userbotStatusTimer = setInterval(() => {
    void refreshUserbotStatus();
  }, 30_000);
  await refreshOrders({ skipNotify: true, trigger: 'initial', showBoardLoader: true });
  void loadPickupCells();
  if (cashAccounts.value.length === 0) {
    await crmStore.fetchCashAccounts();
  }
  unsubscribeOrderActivity = crmStore.subscribeOrderActivity((activitySince) => {
    queueBoardRefresh(activitySince);
  });
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('online', handleOrdersOnline);
  // Don't auto-mark as seen - user should interact with orders to mark them seen

  // Unlock AudioContext on first user interaction (required for Safari)
  const unlockOnInteraction = () => {
    crmStore.unlockAudioContext();
    document.removeEventListener('click', unlockOnInteraction);
    document.removeEventListener('touchstart', unlockOnInteraction);
  };
  document.addEventListener('click', unlockOnInteraction, { once: true });
  document.addEventListener('touchstart', unlockOnInteraction, { once: true });

  // Close dropdowns on click outside
  document.addEventListener('click', handleClickOutside);
  window.addEventListener('keydown', handleGlobalKeydown);

  const updated = await refreshOrders({ skipNotify: true, showBoardLoader: true });
  if (!unsubscribeOrderActivity) return;
  if (!updated) queueBoardRefresh(null, 5000);
  void loadPickupCells();
  if (cashAccounts.value.length === 0) {
    await crmStore.fetchCashAccounts();
  }
});

onUnmounted(() => {
  workspaceStore.registerCustomerProfileOpener(null);
  if (minskTodayTimer) {
    clearInterval(minskTodayTimer);
    minskTodayTimer = null;
  }
  cardLimitDisposed = true;
  if (cardLimitTimer) {
    clearInterval(cardLimitTimer);
    cardLimitTimer = null;
  }
  if (userbotStatusTimer) {
    clearInterval(userbotStatusTimer);
    userbotStatusTimer = null;
  }
  if (unsubscribeOrderActivity) {
    unsubscribeOrderActivity();
    unsubscribeOrderActivity = null;
  }
  ordersRefreshController?.abort();
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  window.removeEventListener('online', handleOrdersOnline);
  window.removeEventListener('keydown', handleGlobalKeydown);
  if (highlightTimer) {
    clearTimeout(highlightTimer);
    highlightTimer = null;
  }
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = null;
  }
  if (dotaKeyTimer) {
    clearTimeout(dotaKeyTimer);
    dotaKeyTimer = null;
  }
  if (dotaOverlayTimer) {
    clearTimeout(dotaOverlayTimer);
    dotaOverlayTimer = null;
  }
  if (boardRefreshTimer) {
    clearTimeout(boardRefreshTimer);
    boardRefreshTimer = null;
  }
  document.removeEventListener('click', handleClickOutside);
});

function handleClickOutside(event: MouseEvent) {
  const target = event.target as Node;
  if (settingsDropdownRef.value && !settingsDropdownRef.value.contains(target)) {
    settingsDropdownOpen.value = false;
  }
  if (moreDropdownRef.value && !moreDropdownRef.value.contains(target)) {
    moreDropdownOpen.value = false;
  }
}

function handleVisibilityChange() {
  if (document.visibilityState !== 'visible') return;
  void refreshToolbarCardLimit();
  // Значок пополнения пересчитывается раз в сутки в 9:00 (и после действий
  // с перемещениями), поэтому переключение вкладок его не перезапрашивает.
  queueBoardRefresh(null, 0);
}

function handleOrdersOnline() {
  queueBoardRefresh(null, 0);
}

function markOrderSeen(orderId: string) {
  crmStore.markOrderAsSeen(orderId);
}

// handleNewOrders, triggerBrowserNotification, playNotificationSound, ensureNotificationPermission
// moved to crm.ts store for global notifications

watch(profitUnlocked, (unlocked) => {
  if (!unlocked) {
    deliveredModalOpen.value = false;
    showPasswordModal.value = false;
    passwordInput.value = "";
    passwordError.value = "";
  }
});

// Серверная фильтрация доставленных заказов
let deliveredSearchTimer: ReturnType<typeof setTimeout> | null = null;

watch(() => deliveredFilter.value, (newFilter) => {
  if (deliveredModalOpen.value) {
    void crmStore.fetchDeliveredOrders({ limit: 30, period: newFilter, search: deliveredSearch.value.trim() || undefined });
  }
});

watch(() => deliveredSearch.value, () => {
  if (deliveredSearchTimer) clearTimeout(deliveredSearchTimer);
  deliveredSearchTimer = setTimeout(() => {
    if (deliveredModalOpen.value) {
      void crmStore.fetchDeliveredOrders({ limit: 30, period: deliveredFilter.value, search: deliveredSearch.value.trim() || undefined });
    }
  }, 400);
});

watch(autoRefreshEnabled, (enabled) => {
  if (enabled) {
    queueBoardRefresh(null, 0);
  } else {
    if (boardRefreshTimer) clearTimeout(boardRefreshTimer);
    boardRefreshTimer = null;
    pendingBoardRefresh = undefined;
  }
});

function openDeliveredModal(preset: DeliveredFilter = "all") {
  if (!profitUnlocked.value) {
    openPasswordModal();
    return;
  }
  deliveredFilter.value = preset;
  deliveredSearch.value = "";
  deliveredModalOpen.value = true;
  void crmStore.fetchDeliveredOrders({ limit: 30, period: preset });
}

function closeDeliveredModal() {
  deliveredModalOpen.value = false;
}

function loadMoreDelivered() {
  const p = deliveredPagination.value;
  if (!p || p.page >= p.totalPages) return;
  void crmStore.fetchDeliveredOrders({
    page: p.page + 1,
    limit: p.limit,
    period: deliveredFilter.value,
    search: deliveredSearch.value.trim() || undefined,
  });
}

function orderStatusLabel(
  status: Order["status"],
  deliveryType?: "pickup" | "delivery",
) {
  switch (status) {
    case "new":
      return "Новый";
    case "in_progress":
      return "Собран";
    case "delivered":
    case "completed":
      // Условные статусы: доставка → доставлена, самовывоз → выдан
      return deliveryType === "delivery" ? "Доставлена" : "Выдан";
    case "cancelled":
      return "Отменён";
    default:
      return status;
  }
}

// Стоимость заказа: сохраняем абсолютные значения, безопасные при повторе.
function openDiscountModal(order: Order) {
  if (isApplyingDiscount.value) return;
  orderPriceGeneration++;
  const gen = orderPriceGeneration;
  discountOrder.value = order;
  discountAmount.value = Number(order.discount_amount || 0);
  discountPercent.value = Number(order.discount_percent || 0);
  additionalCost.value = Number(order.additional_cost || 0);
  noCashbackAccrual.value = Number(order.no_cashback_accrual || 0) === 1;
  cashbackPreviewContext.value = null;
  cashbackPreviewLoading.value = true;
  orderPriceError.value = "";
  discountModalOpen.value = true;
  void crmStore.fetchOrderCashbackPreview(order.id)
    .then((ctx) => {
      if (gen !== orderPriceGeneration) return;
      cashbackPreviewContext.value = ctx;
      if (typeof ctx.no_cashback_accrual === "boolean") {
        noCashbackAccrual.value = ctx.no_cashback_accrual;
      }
    })
    .catch(() => {
      if (gen === orderPriceGeneration) cashbackPreviewContext.value = null;
    })
    .finally(() => {
      if (gen === orderPriceGeneration) cashbackPreviewLoading.value = false;
    });
}

function closeDiscountModal() {
  if (isApplyingDiscount.value) return;
  orderPriceGeneration++;
  resetOrderPriceModal();
}

function resetOrderPriceModal() {
  discountModalOpen.value = false;
  discountOrder.value = null;
  discountAmount.value = 0;
  discountPercent.value = 0;
  additionalCost.value = 0;
  noCashbackAccrual.value = false;
  cashbackPreviewContext.value = null;
  cashbackPreviewLoading.value = false;
  orderPriceError.value = "";
}

async function applyDiscount() {
  if (!discountOrder.value || isApplyingDiscount.value || orderPriceValidation.value) return false;
  const activeOrder = discountOrder.value;
  const generation = orderPriceGeneration;
  const values = {
    discount_amount: Number(discountAmount.value),
    discount_percent: discountPercent.value,
    additional_cost: Number(additionalCost.value),
    no_cashback_accrual: noCashbackAccrual.value,
    notify_cashback_disabled: noCashbackAccrual.value,
  };
  orderPriceError.value = "";
  isApplyingDiscount.value = true;
  try {
    await crmStore.updateOrder(activeOrder.id, values);
    resetOrderPriceModal();
    return true;
  } catch (error: any) {
    if (error?.code === "shift_required") {
      discountModalOpen.value = false;
      void staffShiftBarRef.value?.requestShiftRequired(
        `Изменить стоимость заказа #${activeOrder.order_number}`,
        async () => {
          if (generation !== orderPriceGeneration) return false;
          discountOrder.value = activeOrder;
          discountAmount.value = values.discount_amount;
          discountPercent.value = values.discount_percent;
          additionalCost.value = values.additional_cost;
          noCashbackAccrual.value = values.no_cashback_accrual;
          discountModalOpen.value = true;
          await nextTick();
          return applyDiscount();
        },
      );
      return false;
    }
    if (error?.outcomeUnknown) {
      resetOrderPriceModal();
      showOrderToast({ kind: "error", message: `Заказ #${activeOrder.order_number}: ответ не получен. Обновите доску перед повтором.` });
      void refreshOrders({ skipNotify: true });
      return false;
    }
    orderPriceError.value = error?.code === "order_price_locked" || error?.message === "order_price_locked"
      ? "Для изменения надбавки сначала отмените оплату заказа."
      : error?.message || "Не удалось сохранить стоимость. Попробуйте ещё раз.";
    return false;
  } finally {
    isApplyingDiscount.value = false;
  }
}

async function removeDiscount() {
  if (!discountOrder.value || isApplyingDiscount.value || orderPriceValidation.value) return false;
  discountAmount.value = 0;
  discountPercent.value = 0;
  return applyDiscount();
}

async function removeCashback() {
  if (!discountOrder.value || isApplyingDiscount.value) return false;
  isApplyingDiscount.value = true;
  try {
    await crmStore.updateOrder(discountOrder.value.id, { cashback_redeemed_minor: 0 });
    // Reload local order data from store
    const updatedOrder = crmStore.orders.find(o => o.id === discountOrder.value?.id);
    if (updatedOrder) discountOrder.value = updatedOrder;
    showOrderToast({ kind: 'success', message: 'Списание кэшбэка отменено' });
  } catch (error: any) {
    showOrderToast({ kind: 'error', message: error?.message || 'Не удалось убрать кэшбэк' });
  } finally {
    isApplyingDiscount.value = false;
  }
}

// Cancel order modal functions
function openCancelModal(order: Order) {
  cancelOrder.value = order;
  cancelModalOpen.value = true;
}

function closeCancelModal() {
  if (isCancelling.value) return;
  cancelModalOpen.value = false;
  cancelOrder.value = null;
}

async function confirmCancelOrder() {
  if (!cancelOrder.value) return false;
  const activeOrder = cancelOrder.value;
  isCancelling.value = true;
  try {
    await crmStore.updateOrder(activeOrder.id, { status: "cancelled" });
    void loadPickupCells();
    // Закрываем модалку напрямую
    cancelModalOpen.value = false;
    cancelOrder.value = null;
    return true;
  } catch (error: any) {
    if (error?.code === "shift_required") {
      cancelModalOpen.value = false;
      void staffShiftBarRef.value?.requestShiftRequired(
        `Отменить заказ #${activeOrder.order_number}`,
        async () => {
          cancelOrder.value = activeOrder;
          cancelModalOpen.value = true;
          await nextTick();
          return confirmCancelOrder();
        },
      );
      return false;
    }
    if (error?.outcomeUnknown) {
      cancelModalOpen.value = false;
      showOrderToast({
        kind: "error",
        message: `Заказ #${activeOrder.order_number}: ответ не получен. Обновите доску перед повтором.`,
      });
      void refreshOrders({ skipNotify: true });
      return false;
    }
    const errorMessage = error?.message || "Не удалось отменить заказ";
    showOrderToast({ kind: "error", message: `Заказ #${activeOrder.order_number}: ${errorMessage}` });
    return false;
  } finally {
    isCancelling.value = false;
  }
}
</script>

<style src="@/styles/crm-orders-reference.css"></style>

<style scoped>
.crm-refresh-control {
  position: relative;
  flex: none;
}

.crm-sync-status {
  position: absolute;
  bottom: calc(100% + 2px);
  right: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
  color: #64748b;
  font-size: 10px;
  line-height: 1.3;
}

.crm-sync-status-dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: #16a34a;
}

.crm-sync-status--warning .crm-sync-status-dot {
  background: #dc2626;
}
.order-card {
  --order-primary: linear-gradient(100deg, #05b8ff, #185dff);
  --order-danger: linear-gradient(115deg, #ff685a, #fa104f);
  position: relative;
  min-width: 0;
  margin-top: 38px;
  padding: 36px 18px 17px;
  border-style: solid;
  border-width: 1.5px;
  border-color: #ffc72e;
  border-radius: 13px;
  box-shadow: 0 6px 19px #455f7a0a;
  color: #081b4b;
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
  container-type: inline-size;
}
/* Preserve the existing semantic borders and rings for exceptional orders. */
.order-card.border-rose-200 { border-color: #fecdd3; }
.order-card.border-amber-300 { border-color: #fcd34d; }
.order-card.border-amber-200 { border-color: #fde68a; }
.order-card.border-red-300 { border-color: #fca5a5; }
.order-card.border-orange-300 { border-color: #fdba74; }
.order-card + .order-card { margin-top: 38px; }
.order-card-crown { position: absolute; top: -17px; left: 14px; right: 11px; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: start; gap: 6px; }
.order-card-cell { grid-column: 1; justify-self: start; max-width: 100%; margin-top: 2px; padding: 8px 15px; border-radius: 12px; background: linear-gradient(145deg, #09265c, #06143b); box-shadow: 0 6px 13px #0a1e4033; color: #fff; font-size: 20px; line-height: 1.2; font-weight: 850; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.order-card-first { grid-column: 2; align-self: start; margin-top: 2px; padding: 7px 14px; border-radius: 30px; background: var(--order-danger); box-shadow: 0 8px 13px #fb456038; color: #fff; font-size: 11px; line-height: 1.2; font-weight: 750; white-space: nowrap; transform: translateX(-1.5px); }
.order-card-cancel { grid-column: 3; justify-self: end; display: grid; place-items: center; width: 35px; height: 35px; border: 0; border-radius: 10px; background: var(--order-danger); color: #fff; cursor: pointer; }
.order-card-cancel svg { width: 19px; height: 19px; }
.order-card-cancel:hover { filter: brightness(1.08); }
.order-card-status { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 8px; }
.order-card-status:empty { display: none; }
.order-card-metadata { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; min-width: 0; margin-top: 6px; color: #66799e; font-size: 9px; line-height: 1.2; font-weight: 400; overflow-wrap: anywhere; }
.order-card-client-row { display: flex; flex-wrap: wrap; align-items: center; gap: 11px; margin: 1px 0 13px; }
.order-card-client-name { min-width: 0; color: #081b4b; font-size: 23px; font-weight: 800; letter-spacing: -.03em; line-height: 1.2; overflow-wrap: anywhere; }
/* Имя клиента — единственная точка входа в хаб действий с клиентом. */
.order-card-client-name--action { padding: 0; border: 0; background: none; font-family: inherit; cursor: pointer; transition: color 140ms ease-out; }
.order-card-client-name--action:hover { color: #1759ed; }
.order-card-client-name--action:disabled { color: #8999b7; cursor: not-allowed; }
.order-card-client-name--action:focus-visible { outline: 2px solid #0958ff; outline-offset: 3px; border-radius: 6px; }
.order-card-customer, .order-card-finance { min-width: 0; overflow-wrap: anywhere; }
.order-card-customer { color: #081b4b; }
.order-card-client-flags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.order-card-client-identity { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; max-width: 100%; }
.order-card-cashback-badge { display: inline-flex; align-items: center; gap: 4px; flex: 0 0 auto; height: 24px; padding: 0 8px; box-sizing: border-box; border-radius: 7px; font-size: 11px; font-weight: 700; line-height: 1; white-space: nowrap; font-variant-numeric: tabular-nums; }
.order-card-cashback-badge--positive { border: 1px solid #cfe2ff; background: #edf5ff; color: #1759ed; }
.order-card-cashback-badge--zero { border: 1px solid #e2e8f0; background: #f1f5f9; color: #64748b; }
.order-card-cashback-badge-icon { display: block; flex: 0 0 13px; width: 13px; height: 13px; }
.crm-orders-icon-credit { margin: 20px 0 0; color: #66799e; font-size: 10px; line-height: 1.4; }
.crm-orders-icon-credit a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
.order-card-customer [data-inviter-menu] { min-height: 0; font-size: 12px; line-height: normal; }
.order-card-customer [data-inviter-menu] > span { color: #8999b7; font-weight: 400; }
.order-card .inviter-trigger { color: #1759ed; font-weight: 700; line-height: normal; text-decoration: none; }
.order-card .inviter-trigger:hover { text-decoration: underline; }
.order-card-products { display: grid; gap: 10px; margin: 20px 0 10px; color: #081b4b; font-size: 12px; line-height: 1.35; overflow-wrap: anywhere; }
.order-card-products li > div { min-width: 0; }
.order-card-products li > div .text-blue-600 { color: #1055e9; }
.order-card-products .text-gray-800 { color: #081b4b; }
.order-card-products button { min-height: 28px; padding: 0; border: 0; background: none; color: #819bd0; font-size: 11px; }
.order-card-bottom { margin-top: 24px; }
.order-card-footer { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 8px; margin-bottom: 0; }
.order-card-price { display: flex; min-width: 0; flex-direction: column; align-items: flex-start; gap: 9px; }
.order-card-total { display: flex; flex-direction: column; align-items: flex-start; max-width: 100%; padding: 0; border: 0; border-radius: 4px; background: none; color: #081b4b; font-size: 30px; font-weight: 900; letter-spacing: -.04em; line-height: 1; text-align: left; font-variant-numeric: tabular-nums; cursor: pointer; overflow-wrap: anywhere; }
.order-card-total:hover { color: #1759ed; }
.order-card-original-total { color: #66799e; font-size: 12px; font-weight: 500; letter-spacing: 0; text-decoration: line-through; margin-bottom: 4px; }
.order-card-payment { display: inline-block; max-width: 100%; padding: 7px 9px; border-radius: 30px; font-size: 10px; font-weight: 800; line-height: 1.2; text-transform: uppercase; }
.order-card-payment--card { background: var(--order-danger); color: #fff; }
.order-card-payment--cash { background: #edf2fa; color: #425778; }
.order-card-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; max-width: 100%; min-width: 0; }
.order-card-button { display: inline-flex; align-items: center; justify-content: center; min-height: 41px; max-width: 100%; padding: 13px 12px; border: 0; border-radius: 12px; font-size: 11px; line-height: 1.35; font-weight: 750; cursor: pointer; white-space: normal; text-align: center; }
.order-card-button--details { background: linear-gradient(#f7faff, #e9f0fa); color: #233e70; }
.order-card-button.admin-link-button--primary { background: var(--order-primary); color: #fff; box-shadow: 0 8px 16px #148cff30; }
.order-card-button--danger { background: var(--order-danger); color: #fff; }
.order-card-button:hover { filter: brightness(1.05); }
.order-card button:disabled { opacity: .6; cursor: not-allowed; }
.order-card button:focus-visible { outline: 2px solid #1759ed; outline-offset: 3px; }
.order-card .text-gray-400 { color: #66799e; }
.order-card ::selection { background: #d9ecff; color: #081b4b; }
@container (max-width: 300px) {
  .order-card-cell { padding: 7px 8px; font-size: 18px; }
  .order-card-first { padding: 7px; font-size: 10px; }
  .order-card-total { font-size: 26px; }
  .order-card-footer { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  .order-card-controls { width: 100%; }
  .order-card-controls .order-card-button { flex: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .order-card, .order-card svg { transition: none; }
  .order-card.animate-pulse { animation: none; }
}

.inviter-trigger,
.inviter-trigger:hover,
.inviter-trigger:focus,
.inviter-trigger:active {
  appearance: none !important;
  -webkit-appearance: none !important;
  margin: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  outline: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  -webkit-tap-highlight-color: transparent;
}

/* Toast notification animation */
.toast-slide-enter-active {
  animation: toast-in 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.toast-slide-leave-active {
  animation: toast-out 0.3s cubic-bezier(0.4, 0, 1, 1);
}

@keyframes toast-in {
  0% {
    opacity: 0;
    transform: translateX(100%) scale(0.8);
  }
  100% {
    opacity: 1;
    transform: translateX(0) scale(1);
  }
}

@keyframes toast-out {
  0% {
    opacity: 1;
    transform: translateX(0) scale(1);
  }
  100% {
    opacity: 0;
    transform: translateX(100%) scale(0.8);
  }
}
</style>

<style scoped>
.crm-order-price { min-width: 0; color: #081b4b; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; font-size: 13px; line-height: 1.5; }
.crm-order-price *, .crm-order-price *::before, .crm-order-price *::after { box-sizing: border-box; }
.crm-order-price-base { display: flex; align-items: center; justify-content: space-between; gap: 18px; padding: 16px 18px; margin-bottom: 16px; border: 1px solid #e3ecf9; border-radius: 14px; background: #fff; }
.crm-order-price-base span { color: #66799e; font-size: 12px; }
.crm-order-price-base strong { flex-shrink: 0; font-size: 17px; font-weight: 750; font-variant-numeric: tabular-nums; }
.crm-order-price-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin: 0; padding: 0; border: 0; min-width: 0; }
.crm-order-price-field { min-width: 0; padding: 16px; border: 1px solid #e3ecf9; border-radius: 14px; background: #fff; }
.crm-order-price-field label { display: block; margin-bottom: 9px; font-size: 12px; font-weight: 750; }
.crm-order-price-field label span { margin-left: 4px; color: #8999b7; font-size: 10px; }
.crm-order-price-field input { width: 100%; min-width: 0; border: 1px solid #dce8fa; border-radius: 10px; background: #f7fbff; padding: 11px 12px; color: #081b4b; font: inherit; font-size: 17px; font-weight: 700; font-variant-numeric: tabular-nums; }
.crm-order-price-field p, .crm-order-price-hint { margin: 9px 0 0; color: #66799e; font-size: 11px; line-height: 1.5; }
.crm-order-price-result { margin-top: 16px; padding: 20px; border: 1px solid #dce8fa; border-radius: 16px; background: linear-gradient(140deg, #fff, #edf6ff); }
.crm-order-price-result > div { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 20px; }
.crm-order-price-result span { color: #425778; font-size: 12px; font-weight: 600; }
.crm-order-price-result strong { font-size: 28px; font-weight: 850; letter-spacing: -.035em; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.crm-order-price-result p { margin: 5px 0 0; color: #66799e; font-size: 11px; }
.crm-order-price-error { padding: 10px 12px; border: 1px solid #ffd4dc; border-radius: 10px; background: #fff4f6; color: #c92b4f; font-size: 12px; }
.crm-order-price-actions, .crm-order-price-main-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.crm-order-price-actions { margin-top: 20px; justify-content: space-between; }
.crm-order-price-main-actions { margin-left: auto; }
.crm-order-price-actions button { min-height: 42px; padding: 10px 16px; border-radius: 11px; font: inherit; font-size: 12px; font-weight: 750; cursor: pointer; }
.crm-order-price-primary { border: 1px solid transparent; background: linear-gradient(100deg, #05b8ff, #185dff); color: #fff; box-shadow: 0 6px 14px #148cff24; }
.crm-order-price-secondary { border: 1px solid #dce8fa; background: linear-gradient(#f7faff, #e9f0fa); color: #233e70; }
.crm-order-price-reset { border: 1px solid #ffd4dc; background: #fff4f6; color: #c92b4f; }
.crm-order-price-reset-inline { display: block; margin-top: 8px; font-size: 13px; color: #c92b4f; text-decoration: underline; cursor: pointer; }
.crm-order-price :is(input, button):focus-visible { outline: 2px solid #0958ff; outline-offset: 3px; }
.crm-order-price button:not(:disabled):hover { filter: brightness(1.04); }
.crm-order-price :disabled { opacity: .6; cursor: not-allowed; }
@media (max-width: 480px) { .crm-order-price-fields { grid-template-columns: minmax(0, 1fr); } .crm-order-price-base { flex-wrap: wrap; gap: 6px; } .crm-order-price-main-actions { width: 100%; } .crm-order-price-main-actions button { flex: 1; } }
</style>

<style scoped>
.order-card-button--postpone {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  min-width: 34px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: #eef1f6;
  color: #182230;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.order-card-button--postpone:hover:not(:disabled) {
  background: #e2e7f0;
}

.order-card-button--postpone svg {
  width: 18px;
  height: 18px;
}

.order-card-postpone-tooltip {
  position: absolute;
  bottom: calc(100% + 9px);
  left: 50%;
  transform: translateX(-50%) translateY(4px);
  padding: 6px 11px;
  border-radius: 9px;
  background: #2f333a;
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.24);
  transition: opacity 0.16s ease, transform 0.16s ease;
  z-index: 30;
}

.order-card-postpone-tooltip::after {
  content: "";
  position: absolute;
  top: 100%;
  left: 50%;
  transform: translateX(-50%);
  border: 5px solid transparent;
  border-top-color: #2f333a;
}

.order-card-button--postpone:hover .order-card-postpone-tooltip,
.order-card-button--postpone:focus-visible .order-card-postpone-tooltip {
  opacity: 1;
  transform: translateX(-50%) translateY(0);
}

.order-card-postponed-banner {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 30px;
  margin-top: 10px;
  padding: 6px 12px;
  border-radius: 10px;
  background: linear-gradient(90deg, #ff3447 0%, #f0283d 100%);
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.2;
  text-align: center;
  box-shadow: 0 4px 12px rgba(240, 40, 61, 0.22);
}

.order-card-postponed-banner--today {
  background: linear-gradient(100deg, #003cff 0%, #0077ff 52%, #00b2ff 100%);
  box-shadow: 0 4px 12px rgba(0, 96, 255, 0.24);
}

.order-card-delivery-stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 12px;
}

.order-card-delivery-banner {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 14px;
  background: linear-gradient(100deg, #003cff 0%, #0077ff 52%, #00b2ff 100%);
  color: #ffffff;
  overflow: hidden;
  box-shadow: 0 6px 16px rgba(0, 96, 255, 0.22);
}

.order-card-delivery-pin {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.2);
  color: #ffffff;
}

.order-card-delivery-pin svg {
  width: 22px;
  height: 22px;
}

.order-card-delivery-info {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.order-card-delivery-service {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.2;
  color: rgba(255, 255, 255, 0.92);
}

.order-card-delivery-street {
  margin-top: 2px;
  font-size: 18px;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: #ffffff;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.order-card-delivery-route {
  position: absolute;
  right: 12px;
  bottom: 8px;
  width: 148px;
  height: 50px;
  pointer-events: none;
  z-index: 0;
  opacity: 0.92;
}

.order-card-delivery-status {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 28px;
  padding: 5px 12px;
  border-radius: 9px;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.01em;
  color: #ffffff;
  text-align: center;
}

.order-card-delivery-status--unpaid {
  background: linear-gradient(90deg, #cf1729 0%, #ec1d34 100%);
  box-shadow: 0 4px 10px rgba(220, 28, 46, 0.2);
}

.order-card-delivery-status--paid {
  background: linear-gradient(90deg, #059669 0%, #10b981 100%);
  box-shadow: 0 4px 10px rgba(16, 185, 129, 0.22);
}

.order-card-button--delivery-paid {
  border: 0;
  border-radius: 10px;
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 750;
  color: #ffffff;
  background: linear-gradient(100deg, #f59e0b, #ea580c);
  box-shadow: 0 6px 14px rgba(234, 88, 12, 0.25);
  cursor: pointer;
  transition: filter 0.15s ease, transform 0.12s ease;
}

.order-card-button--delivery-paid:hover:not(:disabled) {
  filter: brightness(1.06);
}

.order-card-button--delivery-paid:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.crm-no-change-toggle {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 36px;
  padding: 0 12px;
  border-radius: 12px;
  border: 1px solid #dbe2ee;
  background: #ffffff;
  color: #334155;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
}

.crm-no-change-toggle:hover {
  background: #f8fafc;
  border-color: #cbd5e1;
}

.crm-no-change-toggle--active {
  background: #fff7ed;
  border-color: #fb923c;
  color: #9a3412;
  box-shadow: 0 2px 8px rgba(234, 88, 12, 0.14);
}

.crm-no-change-toggle--active:hover {
  background: #ffedd5;
  border-color: #f97316;
}

.crm-no-change-toggle--loading {
  opacity: 0.65;
  cursor: wait;
}

.crm-no-change-checkbox {
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: #ea580c;
  cursor: inherit;
}
</style>

<template>
  <div class="crm-cashback-page">
    <header class="crm-cashback-head">
      <div>
        <h1 class="crm-cashback-title">Кешбек</h1>
        <p class="crm-cashback-subtitle">
          Балансы клиентов, уровни начисления и списание в чекауте.
        </p>
      </div>
      <span class="crm-cashback-plate">{{ rateSummary }}</span>
    </header>

    <p v-if="loading" class="crm-cashback-status" role="status">Загружаем настройки…</p>
    <p v-else-if="loadError" class="crm-cashback-error" role="alert">{{ loadError }}</p>

    <template v-else>
      <!-- Уровни: 2 карточки с правилами перехода. -->
      <section class="crm-cashback-panel" aria-labelledby="cashback-levels-title">
        <div class="crm-cashback-panel-head">
          <div>
            <h2 id="cashback-levels-title">Уровни кэшбэка</h2>
            <p class="crm-cashback-hint">
              Уровень считается по сумме всех выданных розничных заказов клиента за всё время и не сбрасывается.
            </p>
          </div>
        </div>

        <div class="crm-cashback-levels">
          <article
            v-for="(level, index) in form.levels"
            :key="level.level"
            class="crm-cashback-level"
            :class="`crm-cashback-level--${level.level}`"
          >
            <div class="crm-cashback-level-head">
              <span class="crm-cashback-level-badge">
                {{ level.level === 1 ? 'Уровень 1 · Стартовый' : 'Уровень 2 · Навсегда' }}
              </span>
              <strong class="crm-cashback-level-rate">{{ level.rate }}%</strong>
            </div>

            <label class="crm-cashback-field">
              <span class="crm-cashback-field-label">
                {{ level.level === 1 ? 'От суммы покупок, BYN' : 'Порог перехода (за всё время), BYN' }}
              </span>
              <input
                :id="`cashback-level-${level.level}-min`"
                v-model.number="form.levels[index].min_byn"
                type="number"
                :min="level.level === 1 ? 0 : 1"
                step="1"
                inputmode="decimal"
                :disabled="saving || level.level === 1"
                :aria-describedby="level.level === 1 ? 'cashback-level-1-hint' : undefined"
              >
            </label>
            <p v-if="level.level === 1" id="cashback-level-1-hint" class="crm-cashback-hint">
              Первый уровень стартует с нуля — порог не редактируется.
            </p>
            <p v-else class="crm-cashback-hint">
              Заказ, которым клиент достигает порога, начисляется по 1-му уровню; 2-й уровень — со следующего заказа.
            </p>

            <label class="crm-cashback-field">
              <span class="crm-cashback-field-label">
                {{ level.level === 1 ? 'Кэшбэк, %' : 'Базовый кэшбэк (1-я ступень), %' }}
              </span>
              <input
                :id="`cashback-level-${level.level}-rate`"
                :value="form.levels[index].rate"
                type="number"
                min="0"
                max="50"
                step="0.5"
                inputmode="decimal"
                :disabled="saving"
                @input="onLevelRateInput(index, ($event.target as HTMLInputElement).value)"
              >
            </label>
          </article>
        </div>
      </section>

      <!-- Шкала кэшбэка от суммы заказа для 2-го уровня. -->
      <section class="crm-cashback-panel" aria-labelledby="cashback-order-tiers-title">
        <div class="crm-cashback-panel-head">
          <div>
            <h2 id="cashback-order-tiers-title">Кэшбэк от суммы заказа (2-й уровень)</h2>
            <p class="crm-cashback-hint">
              Действует для клиентов со 2-м уровнем. Ступень определяется по итоговой сумме заказа к оплате (после скидок и списания кэшбэка).
            </p>
          </div>
          <CrmButton variant="secondary" size="sm" :disabled="saving || form.orderTiers.length >= 10" @click="addOrderTier">
            + Добавить ступень
          </CrmButton>
        </div>

        <div class="crm-cashback-tiers">
          <div
            v-for="(tier, index) in form.orderTiers"
            :key="index"
            class="crm-cashback-tier-row"
          >
            <div class="crm-cashback-tier-preview">
              <span class="crm-cashback-level-badge">Ступень {{ index + 1 }}</span>
              <strong>{{ tierPreviewLabel(index) }}</strong>
            </div>

            <label class="crm-cashback-field">
              <span class="crm-cashback-field-label">От суммы заказа, BYN</span>
              <input
                :id="`cashback-tier-${index}-min`"
                v-model.number="form.orderTiers[index].min_order_byn"
                type="number"
                min="0"
                step="1"
                inputmode="decimal"
                :disabled="saving || index === 0"
              >
            </label>

            <label class="crm-cashback-field">
              <span class="crm-cashback-field-label">Кэшбэк, %</span>
              <input
                :id="`cashback-tier-${index}-rate`"
                :value="form.orderTiers[index].rate"
                type="number"
                min="0"
                max="50"
                step="0.5"
                inputmode="decimal"
                :disabled="saving"
                @input="onTierRateInput(index, ($event.target as HTMLInputElement).value)"
              >
            </label>

            <div class="crm-cashback-tier-actions">
              <CrmButton
                v-if="index > 0"
                variant="secondary"
                size="sm"
                :disabled="saving"
                @click="removeOrderTier(index)"
              >
                Удалить
              </CrmButton>
              <span v-else class="crm-cashback-hint">Базовая</span>
            </div>
          </div>
        </div>
      </section>

      <!-- Сообщение при переходе на 2-й уровень. -->
      <section class="crm-cashback-panel" aria-labelledby="cashback-level2-msg-title">
        <div class="crm-cashback-panel-head">
          <div>
            <h2 id="cashback-level2-msg-title">Сообщение при переходе на 2-й уровень</h2>
            <p class="crm-cashback-hint">
              Отправляется клиенту в Telegram один раз, когда он достигает порога 2-го уровня. Поддерживаются теги
              <code>&lt;b&gt;</code>, <code>&lt;i&gt;</code>, премиум-смайлики <code>&lt;tg-emoji emoji-id="ID"&gt;🪙&lt;/tg-emoji&gt;</code>
              и переменные <code>{level2_rate}</code>, <code>{order_tiers}</code>.
            </p>
          </div>
          <label class="crm-cashback-switch">
            <input
              v-model="form.level2NotifyEnabled"
              type="checkbox"
              :disabled="saving"
            >
            <span>{{ form.level2NotifyEnabled ? 'Отправка включена' : 'Отправка выключена' }}</span>
          </label>
        </div>

        <label class="crm-cashback-field">
          <span class="crm-cashback-field-label">Смайлик перед каждой ступенью (в <code>{order_tiers}</code>)</span>
          <input
            ref="tierPrefixInputRef"
            id="cashback-level2-tier-prefix"
            v-model="form.level2TierPrefix"
            type="text"
            maxlength="200"
            placeholder="🪙 или <tg-emoji emoji-id=&quot;...&quot;>🪙</tg-emoji>"
            :disabled="saving"
            @focus="emojiTarget = 'prefix'"
          >
          <span class="crm-cashback-hint">
            Подставляется перед каждой строкой ступени. Можно вставить обычный или премиум-смайлик Telegram.
          </span>
        </label>

        <div class="crm-cashback-field">
          <div class="crm-cashback-msg-toolbar">
            <span class="crm-cashback-field-label">Текст сообщения</span>
            <div class="crm-cashback-msg-actions">
              <button type="button" class="crm-cashback-chip" :disabled="saving" @click="insertInMessage('<b>', '</b>')">
                &lt;b&gt;Жирный&lt;/b&gt;
              </button>
              <button type="button" class="crm-cashback-chip" :disabled="saving" @click="insertInMessage('<i>', '</i>')">
                &lt;i&gt;Курсив&lt;/i&gt;
              </button>
              <button type="button" class="crm-cashback-chip" :disabled="saving" @click="insertInMessage('{level2_rate}')">
                + {level2_rate}
              </button>
              <button type="button" class="crm-cashback-chip" :disabled="saving" @click="insertInMessage('{order_tiers}')">
                + {order_tiers}
              </button>
              <button
                type="button"
                class="crm-cashback-chip crm-cashback-chip--accent"
                :class="{ 'is-active': emojiPickerOpen }"
                :disabled="saving"
                @click="toggleEmojiPicker"
              >
                ✨ Смайлики Telegram
              </button>
            </div>
          </div>

          <textarea
            ref="messageTextareaRef"
            id="cashback-level2-message"
            v-model="form.level2NotifyMessage"
            rows="9"
            maxlength="4000"
            :disabled="saving"
            @focus="emojiTarget = 'message'"
          />
        </div>

        <!-- Панель вставки обычных и Telegram Premium смайликов -->
        <div v-if="emojiPickerOpen" class="crm-cashback-emoji-picker">
          <div class="crm-cashback-emoji-head">
            <div class="crm-cashback-emoji-tabs">
              <button
                type="button"
                class="crm-cashback-chip"
                :class="{ 'is-active': emojiTab === 'premium' }"
                @click="openPremiumEmojiTab"
              >
                Telegram Premium
              </button>
              <button
                type="button"
                class="crm-cashback-chip"
                :class="{ 'is-active': emojiTab === 'standard' }"
                @click="emojiTab = 'standard'"
              >
                Обычные
              </button>
            </div>
            <div class="crm-cashback-emoji-tabs">
              <span class="crm-cashback-hint">Вставлять в:</span>
              <button
                type="button"
                class="crm-cashback-chip"
                :class="{ 'is-active': emojiTarget === 'message' }"
                @click="emojiTarget = 'message'"
              >
                Текст
              </button>
              <button
                type="button"
                class="crm-cashback-chip"
                :class="{ 'is-active': emojiTarget === 'prefix' }"
                @click="emojiTarget = 'prefix'"
              >
                Префикс ступени
              </button>
            </div>
          </div>

          <div v-if="emojiTab === 'standard'" class="crm-cashback-emoji-grid">
            <button
              v-for="emoji in STANDARD_EMOJIS"
              :key="emoji"
              type="button"
              class="crm-cashback-emoji-btn"
              @click="insertEmojiSnippet(emoji)"
            >{{ emoji }}</button>
          </div>

          <div v-else class="crm-cashback-premium-box">
            <div class="crm-cashback-premium-controls">
              <CrmButton variant="secondary" size="sm" :disabled="customEmojisLoading" @click="loadCustomEmojis('')">
                {{ customEmojisLoading ? 'Загружаем…' : 'Из Избранного Telegram' }}
              </CrmButton>
              <input
                v-model="customEmojiSetInput"
                type="text"
                placeholder="t.me/addemoji/... или название пака"
                class="crm-cashback-premium-input"
                @keydown.enter.prevent="loadCustomEmojis(customEmojiSetInput)"
              >
              <CrmButton
                variant="secondary"
                size="sm"
                :disabled="customEmojisLoading || !customEmojiSetInput.trim()"
                @click="loadCustomEmojis(customEmojiSetInput)"
              >
                Загрузить пак
              </CrmButton>
            </div>

            <p v-if="customEmojisError" class="crm-cashback-error">{{ customEmojisError }}</p>

            <div v-if="customEmojisList.length" class="crm-cashback-emoji-grid">
              <button
                v-for="item in customEmojisList"
                :key="item.id"
                type="button"
                class="crm-cashback-emoji-btn"
                :title="`Вставить ${item.alt} (ID ${item.id})`"
                @click="insertEmojiSnippet(`<tg-emoji emoji-id=&quot;${item.id}&quot;>${item.alt || '✨'}</tg-emoji>`)"
              >
                <img
                  v-if="!failedCustomEmojiThumbs[item.id]"
                  :src="`/api/admin/crm/bot/custom-emoji-thumb/${item.id}`"
                  :alt="item.alt"
                  class="crm-cashback-emoji-img"
                  loading="lazy"
                  @error="failedCustomEmojiThumbs[item.id] = true"
                >
                <span v-else>{{ item.alt || '✨' }}</span>
              </button>
            </div>
            <p v-else-if="!customEmojisLoading" class="crm-cashback-hint">
              Отправьте нужные анимированные смайлики в «Избранное» (Saved Messages) аккаунта Telegram и нажмите
              <strong>«Из Избранного Telegram»</strong> или вставьте ссылку на пак <code>t.me/addemoji/...</code>.
            </p>

            <details class="crm-cashback-manual-emoji">
              <summary>Вставить по Emoji ID вручную</summary>
              <div class="crm-cashback-premium-controls">
                <input
                  v-model="premiumEmojiId"
                  type="text"
                  inputmode="numeric"
                  placeholder="Emoji ID, например 5368324170671202286"
                  class="crm-cashback-premium-input"
                >
                <input
                  v-model="premiumEmojiFallback"
                  type="text"
                  maxlength="4"
                  placeholder="✨"
                  class="crm-cashback-premium-fallback"
                >
                <CrmButton variant="secondary" size="sm" @click="insertManualPremiumEmoji">
                  Вставить
                </CrmButton>
              </div>
            </details>
          </div>
        </div>

        <!-- Живой предпросмотр -->
        <div class="crm-cashback-preview">
          <span class="crm-cashback-level-badge">Предпросмотр сообщения в Telegram</span>
          <div class="crm-cashback-preview-bubble" v-html="renderedMessagePreviewHtml" />
        </div>
      </section>

      <!-- Уведомление при ручном начислении / списании кэшбэка. -->
      <section class="crm-cashback-panel" aria-labelledby="cashback-manual-msg-title">
        <div class="crm-cashback-panel-head">
          <div>
            <h2 id="cashback-manual-msg-title">Сообщение при ручной корректировке кэшбэка</h2>
            <p class="crm-cashback-hint">
              Отправляется клиенту в Telegram, когда менеджер вручную начисляет или списывает кэшбэк. Поддерживаются теги
              <code>&lt;b&gt;</code>, <code>&lt;i&gt;</code>, <code>&lt;blockquote&gt;</code>, премиум-смайлики и переменные
              <code>{amount}</code>, <code>{cashback_balance}</code>, <code>{action}</code>, <code>{note}</code>, <code>{customer_name}</code>.
            </p>
          </div>
          <label class="crm-cashback-switch">
            <input
              v-model="form.manualNotifyEnabled"
              type="checkbox"
              :disabled="saving"
            >
            <span>{{ form.manualNotifyEnabled ? 'Отправка включена' : 'Отправка выключена' }}</span>
          </label>
        </div>

        <div class="crm-cashback-emoji-tabs" role="tablist" aria-label="Тип ручной операции">
          <button
            type="button"
            role="tab"
            :aria-selected="manualMsgTab === 'credit'"
            class="crm-cashback-chip"
            :class="{ 'is-active': manualMsgTab === 'credit' }"
            @click="manualMsgTab = 'credit'"
          >
            Начисление (+)
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="manualMsgTab === 'debit'"
            class="crm-cashback-chip"
            :class="{ 'is-active': manualMsgTab === 'debit' }"
            @click="manualMsgTab = 'debit'"
          >
            Списание (−)
          </button>
        </div>

        <div class="crm-cashback-field">
          <div class="crm-cashback-msg-toolbar">
            <span class="crm-cashback-field-label">
              {{ manualMsgTab === 'credit' ? 'Текст при начислении кэшбэка' : 'Текст при списании кэшбэка' }}
            </span>
            <div class="crm-cashback-msg-actions">
              <button type="button" class="crm-cashback-chip" :disabled="saving" @click="insertInManualMessage('<b>', '</b>')">
                &lt;b&gt;Жирный&lt;/b&gt;
              </button>
              <button type="button" class="crm-cashback-chip" :disabled="saving" @click="insertInManualMessage('<i>', '</i>')">
                &lt;i&gt;Курсив&lt;/i&gt;
              </button>
              <button type="button" class="crm-cashback-chip" :disabled="saving" @click="insertInManualMessage('<blockquote>', '</blockquote>')">
                Цитата
              </button>
              <button type="button" class="crm-cashback-chip" :disabled="saving" @click="insertInManualMessage('{amount}')">
                + {amount}
              </button>
              <button type="button" class="crm-cashback-chip" :disabled="saving" @click="insertInManualMessage('{cashback_balance}')">
                + {cashback_balance}
              </button>
              <button type="button" class="crm-cashback-chip" :disabled="saving" @click="insertInManualMessage('{action}')">
                + {action}
              </button>
              <button type="button" class="crm-cashback-chip" :disabled="saving" @click="insertInManualMessage('{note}')">
                + {note}
              </button>
              <button type="button" class="crm-cashback-chip" :disabled="saving" @click="insertInManualMessage('{customer_name}')">
                + {customer_name}
              </button>
              <button
                type="button"
                class="crm-cashback-chip crm-cashback-chip--accent"
                :class="{ 'is-active': manualEmojiPickerOpen }"
                :disabled="saving"
                @click="toggleManualEmojiPicker"
              >
                ✨ Смайлики Telegram
              </button>
            </div>
          </div>

          <textarea
            ref="manualMessageTextareaRef"
            id="cashback-manual-message"
            v-model="activeManualMessage"
            rows="6"
            maxlength="4000"
            :disabled="saving"
          />
          <span class="crm-cashback-hint">
            <code>{amount}</code> — сумма операции (BYN), <code>{cashback_balance}</code> — текущий баланс после операции (BYN),
            <code>{action}</code> — «начислил» или «списал», <code>{note}</code> — комментарий менеджера, <code>{customer_name}</code> — имя клиента.
          </span>
        </div>

        <div v-if="manualEmojiPickerOpen" class="crm-cashback-emoji-picker">
          <div class="crm-cashback-emoji-head">
            <div class="crm-cashback-emoji-tabs">
              <button
                type="button"
                class="crm-cashback-chip"
                :class="{ 'is-active': emojiTab === 'premium' }"
                @click="openPremiumEmojiTab"
              >
                Telegram Premium
              </button>
              <button
                type="button"
                class="crm-cashback-chip"
                :class="{ 'is-active': emojiTab === 'standard' }"
                @click="emojiTab = 'standard'"
              >
                Обычные
              </button>
            </div>
          </div>

          <div v-if="emojiTab === 'standard'" class="crm-cashback-emoji-grid">
            <button
              v-for="emoji in STANDARD_EMOJIS"
              :key="`manual-${emoji}`"
              type="button"
              class="crm-cashback-emoji-btn"
              @click="insertInManualMessage(emoji)"
            >{{ emoji }}</button>
          </div>

          <div v-else class="crm-cashback-premium-box">
            <div class="crm-cashback-premium-controls">
              <CrmButton variant="secondary" size="sm" :disabled="customEmojisLoading" @click="loadCustomEmojis('')">
                {{ customEmojisLoading ? 'Загружаем…' : 'Из Избранного Telegram' }}
              </CrmButton>
              <input
                v-model="customEmojiSetInput"
                type="text"
                placeholder="t.me/addemoji/... или название пака"
                class="crm-cashback-premium-input"
                @keydown.enter.prevent="loadCustomEmojis(customEmojiSetInput)"
              >
              <CrmButton
                variant="secondary"
                size="sm"
                :disabled="customEmojisLoading || !customEmojiSetInput.trim()"
                @click="loadCustomEmojis(customEmojiSetInput)"
              >
                Загрузить пак
              </CrmButton>
            </div>

            <p v-if="customEmojisError" class="crm-cashback-error">{{ customEmojisError }}</p>

            <div v-if="customEmojisList.length" class="crm-cashback-emoji-grid">
              <button
                v-for="item in customEmojisList"
                :key="`manual-${item.id}`"
                type="button"
                class="crm-cashback-emoji-btn"
                :title="`Вставить ${item.alt} (ID ${item.id})`"
                @click="insertInManualMessage(`<tg-emoji emoji-id=&quot;${item.id}&quot;>${item.alt || '✨'}</tg-emoji>`)"
              >
                <img
                  v-if="!failedCustomEmojiThumbs[item.id]"
                  :src="`/api/admin/crm/bot/custom-emoji-thumb/${item.id}`"
                  :alt="item.alt"
                  class="crm-cashback-emoji-img"
                  loading="lazy"
                  @error="failedCustomEmojiThumbs[item.id] = true"
                >
                <span v-else>{{ item.alt || '✨' }}</span>
              </button>
            </div>
            <p v-else-if="!customEmojisLoading" class="crm-cashback-hint">
              Отправьте нужные анимированные смайлики в «Избранное» (Saved Messages) аккаунта Telegram и нажмите
              <strong>«Из Избранного Telegram»</strong> или вставьте ссылку на пак <code>t.me/addemoji/...</code>.
            </p>

            <details class="crm-cashback-manual-emoji">
              <summary>Вставить по Emoji ID вручную</summary>
              <div class="crm-cashback-premium-controls">
                <input
                  v-model="premiumEmojiId"
                  type="text"
                  inputmode="numeric"
                  placeholder="Emoji ID, например 5368324170671202286"
                  class="crm-cashback-premium-input"
                >
                <input
                  v-model="premiumEmojiFallback"
                  type="text"
                  maxlength="4"
                  placeholder="✨"
                  class="crm-cashback-premium-fallback"
                >
                <CrmButton variant="secondary" size="sm" @click="insertManualSectionPremiumEmoji">
                  Вставить
                </CrmButton>
              </div>
            </details>
          </div>
        </div>

        <div class="crm-cashback-preview">
          <span class="crm-cashback-level-badge">
            Предпросмотр в Telegram ({{ manualMsgTab === 'credit' ? 'начисление 3 BYN' : 'списание 3 BYN' }})
          </span>
          <div class="crm-cashback-preview-bubble" v-html="renderedManualPreviewHtml" />
        </div>
      </section>

      <!-- Списание и оптовая ставка. -->
      <section class="crm-cashback-panel" aria-labelledby="cashback-rules-title">
        <div class="crm-cashback-panel-head">
          <div>
            <h2 id="cashback-rules-title">Списание и опт</h2>
            <p class="crm-cashback-hint">
              Списать можно только целыми рублями и в пределах заданных ограничений.
            </p>
          </div>
        </div>

        <div class="crm-cashback-grid">
          <label class="crm-cashback-field">
            <span class="crm-cashback-field-label">Минимальное списание, BYN</span>
            <input
              id="cashback-min-redemption"
              v-model.number="form.minRedemptionByn"
              type="number"
              min="0"
              step="1"
              inputmode="decimal"
              :disabled="saving"
            >
          </label>

          <label class="crm-cashback-field">
            <span class="crm-cashback-field-label">Максимум списания от суммы заказа, %</span>
            <input
              id="cashback-max-percent"
              v-model.number="form.maxRedemptionPercent"
              type="number"
              min="0"
              max="100"
              step="1"
              inputmode="decimal"
              :disabled="saving"
            >
            <span class="crm-cashback-hint">0 — списание запрещено, 100 — можно списать всю сумму.</span>
          </label>

          <label class="crm-cashback-field">
            <span class="crm-cashback-field-label">Ставка для опта, %</span>
            <input
              id="cashback-wholesale-rate"
              v-model.number="form.wholesaleRate"
              type="number"
              min="0"
              max="50"
              step="0.5"
              inputmode="decimal"
              :disabled="saving"
            >
            <span class="crm-cashback-hint">
              Оптовые заказы начисляются по этой ставке вместо уровней. Списывать кэшбэк в опте нельзя.
            </span>
          </label>
        </div>

        <p v-if="saveError" class="crm-cashback-error" role="alert">{{ saveError }}</p>
        <div class="crm-cashback-panel-actions">
          <p v-if="savedAt" class="crm-cashback-hint" role="status">Настройки сохранены.</p>
          <CrmButton variant="primary" size="md" :loading="saving" loading-label="Сохраняем…" @click="save">
            Сохранить настройки
          </CrmButton>
        </div>
      </section>

    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import CrmButton from '@/components/admin/crm/CrmButton.vue'
import { useCrmStore, type CashbackSettings } from '@/stores/crm'

const crmStore = useCrmStore()

const loading = ref(true)
const saving = ref(false)
const loadError = ref('')
const saveError = ref('')
const savedAt = ref(false)

const STANDARD_EMOJIS = [
  '⚡', '🪙', '❤️', '🔥', '✨', '🎉', '🎁', '💎', '🚀', '💸', '💰', '🏆', '👑', '✅', '🙌', '💥',
]

const DEFAULT_LEVEL2_MESSAGE = [
  '⚡ <b>Поздравляю! Ты на новом уровне!</b>',
  '',
  'Теперь у тебя <b>{level2_rate}% кэшбэка навсегда</b> и доступ к повышенному кэшбэку.',
  '',
  'Чем больше сумма заказа, тем выше кэшбэк:',
  '',
  '{order_tiers}',
  '',
  '❤️ Спасибо, что выбираешь нас и остаёшься с нами. Мы ценим твоё доверие и продолжаем становиться лучше для тебя. Дальше — больше!',
].join('\n')

const DEFAULT_MANUAL_CREDIT_MESSAGE = [
  '💰 Менеджер начислил вам <b>{amount} BYN</b> кэшбэка.',
  '',
  'Текущий баланс: <b>{cashback_balance} BYN</b>.',
].join('\n')

const DEFAULT_MANUAL_DEBIT_MESSAGE = [
  '💸 Менеджер списал у вас <b>{amount} BYN</b> кэшбэка.',
  '',
  'Текущий баланс: <b>{cashback_balance} BYN</b>.',
].join('\n')

const form = reactive<{
  levels: { level: number; min_byn: number; rate: number }[]
  orderTiers: { min_order_byn: number; rate: number }[]
  minRedemptionByn: number
  maxRedemptionPercent: number
  wholesaleRate: number
  level2NotifyEnabled: boolean
  level2TierPrefix: string
  level2NotifyMessage: string
  manualNotifyEnabled: boolean
  manualCreditNotifyMessage: string
  manualDebitNotifyMessage: string
}>({
  levels: [
    { level: 1, min_byn: 0, rate: 3 },
    { level: 2, min_byn: 500, rate: 5 },
  ],
  orderTiers: [
    { min_order_byn: 0, rate: 5 },
    { min_order_byn: 100, rate: 7 },
    { min_order_byn: 250, rate: 10 },
  ],
  minRedemptionByn: 1,
  maxRedemptionPercent: 50,
  wholesaleRate: 1,
  level2NotifyEnabled: true,
  level2TierPrefix: '🪙',
  level2NotifyMessage: DEFAULT_LEVEL2_MESSAGE,
  manualNotifyEnabled: true,
  manualCreditNotifyMessage: DEFAULT_MANUAL_CREDIT_MESSAGE,
  manualDebitNotifyMessage: DEFAULT_MANUAL_DEBIT_MESSAGE,
})

const messageTextareaRef = ref<HTMLTextAreaElement | null>(null)
const tierPrefixInputRef = ref<HTMLInputElement | null>(null)
const manualMessageTextareaRef = ref<HTMLTextAreaElement | null>(null)
const emojiPickerOpen = ref(false)
const manualEmojiPickerOpen = ref(false)
const manualMsgTab = ref<'credit' | 'debit'>('credit')
const emojiTab = ref<'premium' | 'standard'>('premium')
const emojiTarget = ref<'message' | 'prefix'>('message')

const activeManualMessage = computed({
  get: () => (manualMsgTab.value === 'credit' ? form.manualCreditNotifyMessage : form.manualDebitNotifyMessage),
  set: (val: string) => {
    if (manualMsgTab.value === 'credit') {
      form.manualCreditNotifyMessage = val
    } else {
      form.manualDebitNotifyMessage = val
    }
  },
})
const customEmojiSetInput = ref('')
const customEmojisLoading = ref(false)
const customEmojisError = ref('')
const customEmojisList = ref<Array<{ id: string; alt: string }>>([])
const failedCustomEmojiThumbs = reactive<Record<string, boolean>>({})
const premiumEmojiId = ref('')
const premiumEmojiFallback = ref('✨')

function toggleEmojiPicker() {
  emojiPickerOpen.value = !emojiPickerOpen.value
  if (emojiPickerOpen.value && emojiTab.value === 'premium' && !customEmojisList.value.length && !customEmojisLoading.value) {
    void loadCustomEmojis('')
  }
}

function toggleManualEmojiPicker() {
  manualEmojiPickerOpen.value = !manualEmojiPickerOpen.value
  if (manualEmojiPickerOpen.value && emojiTab.value === 'premium' && !customEmojisList.value.length && !customEmojisLoading.value) {
    void loadCustomEmojis('')
  }
}

function openPremiumEmojiTab() {
  emojiTab.value = 'premium'
  if (!customEmojisList.value.length && !customEmojisLoading.value) {
    void loadCustomEmojis('')
  }
}

async function loadCustomEmojis(setQuery: string) {
  customEmojisLoading.value = true
  customEmojisError.value = ''
  try {
    const qs = setQuery.trim() ? `?set=${encodeURIComponent(setQuery.trim())}` : ''
    const response = await fetch(`/api/admin/crm/bot/custom-emojis${qs}`, { credentials: 'include' })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data?.ok) {
      throw new Error(data?.error || 'Не удалось загрузить эмодзи из Telegram')
    }
    customEmojisList.value = Array.isArray(data.items) ? data.items : []
  } catch (err: any) {
    customEmojisError.value = err?.message || 'Не удалось загрузить эмодзи из Telegram'
  } finally {
    customEmojisLoading.value = false
  }
}

function insertAtInput(
  el: HTMLTextAreaElement | HTMLInputElement | null,
  current: string,
  before: string,
  after = '',
): { next: string; caret: number } {
  if (el && typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
    const start = el.selectionStart
    const end = el.selectionEnd
    const selected = current.slice(start, end)
    const inserted = after ? `${before}${selected}${after}` : before
    const next = current.slice(0, start) + inserted + current.slice(end)
    const caret = after && !selected ? start + before.length : start + inserted.length
    return { next, caret }
  }
  const inserted = `${before}${after}`
  return { next: current + inserted, caret: current.length + inserted.length }
}

function insertInMessage(before: string, after = '') {
  const { next, caret } = insertAtInput(messageTextareaRef.value, form.level2NotifyMessage, before, after)
  form.level2NotifyMessage = next
  const el = messageTextareaRef.value
  if (el) {
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(caret, caret)
    })
  }
}

function insertEmojiSnippet(snippet: string) {
  if (emojiTarget.value === 'prefix') {
    const { next, caret } = insertAtInput(tierPrefixInputRef.value, form.level2TierPrefix, snippet)
    form.level2TierPrefix = next
    const el = tierPrefixInputRef.value
    if (el) {
      requestAnimationFrame(() => {
        el.focus()
        el.setSelectionRange(caret, caret)
      })
    }
    return
  }
  insertInMessage(snippet)
}

function insertInManualMessage(before: string, after = '') {
  const { next, caret } = insertAtInput(manualMessageTextareaRef.value, activeManualMessage.value, before, after)
  activeManualMessage.value = next
  const el = manualMessageTextareaRef.value
  if (el) {
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(caret, caret)
    })
  }
}

function insertManualPremiumEmoji() {
  const id = premiumEmojiId.value.trim()
  if (!/^\d+$/.test(id)) {
    saveError.value = 'Введите числовой Emoji ID из Telegram (только цифры).'
    return
  }
  const fallback = premiumEmojiFallback.value.trim() || '✨'
  insertEmojiSnippet(`<tg-emoji emoji-id="${id}">${fallback}</tg-emoji>`)
  premiumEmojiId.value = ''
}

function insertManualSectionPremiumEmoji() {
  const id = premiumEmojiId.value.trim()
  if (!/^\d+$/.test(id)) {
    saveError.value = 'Введите числовой Emoji ID из Telegram (только цифры).'
    return
  }
  const fallback = premiumEmojiFallback.value.trim() || '✨'
  insertInManualMessage(`<tg-emoji emoji-id="${id}">${fallback}</tg-emoji>`)
  premiumEmojiId.value = ''
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function formatMessageTiersText(): string {
  const sorted = [...form.orderTiers].sort((a, b) => Number(a.min_order_byn) - Number(b.min_order_byn))
  const prefix = form.level2TierPrefix.trim() ? `${form.level2TierPrefix.trim()} ` : ''
  return sorted
    .map((tier, idx) => {
      const min = Number(tier.min_order_byn || 0)
      const next = sorted[idx + 1]
      let rangeLabel = ''
      if (min === 0) {
        rangeLabel = next ? `До ${next.min_order_byn} BYN` : 'Любой заказ'
      } else if (next) {
        const upper = Number(next.min_order_byn) > min + 1 ? Number(next.min_order_byn) - 1 : Number(next.min_order_byn)
        rangeLabel = `От ${min} до ${upper} BYN`
      } else {
        rangeLabel = `От ${min} BYN`
      }
      return `${prefix}${rangeLabel} — <b>${tier.rate}%</b>`
    })
    .join('\n')
}

function renderTelegramPreviewHtml(raw: string): string {
  const tokens: string[] = []
  const withPlaceholders = raw.replace(
    /<tg-emoji\s+emoji-id=["'](\d+)["']\s*>([\s\S]*?)<\/tg-emoji>|<(b|i|blockquote)>([\s\S]*?)<\/\3>/gi,
    (_m, emojiId, emojiFallback, tag, inner) => {
      const idx = tokens.length
      if (emojiId) {
        const safeAlt = escapeHtml(String(emojiFallback || '✨'))
        tokens.push(
          `<span class="crm-cashback-preview-emoji" title="Premium Emoji ID: ${emojiId}"><img src="/api/admin/crm/bot/custom-emoji-thumb/${emojiId}" alt="${safeAlt}" onerror="this.style.display='none';this.nextElementSibling.style.display='inline'" /><span style="display:none">${safeAlt}</span></span>`,
        )
      } else if (tag) {
        const t = String(tag).toLowerCase()
        tokens.push(`<${t}>${escapeHtml(String(inner || ''))}</${t}>`)
      }
      return `\u0000TOKEN_${idx}\u0000`
    },
  )

  return escapeHtml(withPlaceholders)
    .replace(/\u0000TOKEN_(\d+)\u0000/g, (_m, i) => tokens[Number(i)] || '')
    .replace(/\n/g, '<br>')
}

const renderedMessagePreviewHtml = computed(() => {
  const l2 = form.levels.find((l) => l.level === 2)
  const raw = (form.level2NotifyMessage || DEFAULT_LEVEL2_MESSAGE)
    .replace(/\{level2_rate\}/g, String(l2?.rate ?? 5))
    .replace(/\{order_tiers\}/g, formatMessageTiersText())

  return renderTelegramPreviewHtml(raw)
})

const renderedManualPreviewHtml = computed(() => {
  const isCredit = manualMsgTab.value === 'credit'
  const fallback = isCredit ? DEFAULT_MANUAL_CREDIT_MESSAGE : DEFAULT_MANUAL_DEBIT_MESSAGE
  const raw = (activeManualMessage.value || fallback)
    .replace(/\{amount\}|\{cashback\}|\{cashback_amount\}/g, '3')
    .replace(/\{cashback_balance\}|\{balance\}/g, isCredit ? '12' : '6')
    .replace(/\{action\}/g, isCredit ? 'начислил' : 'списал')
    .replace(/\{note\}/g, 'Бонус от менеджера')
    .replace(/\{customer_name\}/g, 'Иван')

  return renderTelegramPreviewHtml(raw)
})

const rateSummary = computed(() => {
  const l1 = form.levels.find((l) => l.level === 1)
  const l2 = form.levels.find((l) => l.level === 2)
  const rates = form.orderTiers.map((t) => Number(t.rate || 0))
  const minTier = rates.length ? Math.min(...rates) : Number(l2?.rate ?? 5)
  const maxTier = rates.length ? Math.max(...rates) : minTier
  const tierText = minTier === maxTier ? `${minTier}%` : `${minTier}%–${maxTier}%`
  return `Ур. 1: ${l1?.rate ?? 3}% · Ур. 2 (от ${l2?.min_byn ?? 500} BYN): ${tierText}`
})

function onLevelRateInput(index: number, raw: string) {
  const value = Number(raw)
  form.levels[index].rate = Number.isFinite(value) ? value : 0
  if (form.levels[index].level === 2 && form.orderTiers[0]) {
    form.orderTiers[0].rate = form.levels[index].rate
  }
}

function onTierRateInput(index: number, raw: string) {
  const value = Number(raw)
  form.orderTiers[index].rate = Number.isFinite(value) ? value : 0
  if (index === 0) {
    const l2 = form.levels.find((l) => l.level === 2)
    if (l2) l2.rate = form.orderTiers[0].rate
  }
}

function addOrderTier() {
  if (form.orderTiers.length >= 10) return
  const last = form.orderTiers[form.orderTiers.length - 1]
  const nextMin = Math.round(Number(last?.min_order_byn || 0) + 100)
  const nextRate = Math.min(50, Number(last?.rate || 5) + 2)
  form.orderTiers.push({ min_order_byn: nextMin, rate: nextRate })
}

function removeOrderTier(index: number) {
  if (index <= 0) return
  form.orderTiers.splice(index, 1)
}

function tierPreviewLabel(index: number) {
  const sorted = [...form.orderTiers]
    .map((t, idx) => ({ idx, min: Number(t.min_order_byn || 0) }))
    .sort((a, b) => a.min - b.min)
  const pos = sorted.findIndex((item) => item.idx === index)
  const current = sorted[pos]
  const next = sorted[pos + 1]
  if (!current) return ''
  if (current.min === 0) {
    return next ? `Заказ до ${next.min} BYN` : 'Любой заказ'
  }
  if (next) {
    const upper = next.min > current.min + 1 ? next.min - 1 : next.min
    return `Заказ на ${current.min}–${upper} BYN`
  }
  return `Заказ от ${current.min} BYN`
}

function applySettings(settings: CashbackSettings) {
  const rawLevels = settings.levels || []
  const l1 = rawLevels.find((l) => Number(l.level) === 1)
  const l2 = rawLevels.find((l) => Number(l.level) === 2)
  form.levels = [
    { level: 1, min_byn: 0, rate: Number(l1?.rate ?? 3) },
    { level: 2, min_byn: Number(l2?.min_byn ?? 500), rate: Number(l2?.rate ?? 5) },
  ]
  form.orderTiers = (settings.order_tiers?.length
    ? settings.order_tiers
    : [
        { min_order_byn: 0, rate: Number(l2?.rate ?? 5) },
        { min_order_byn: 100, rate: 7 },
        { min_order_byn: 250, rate: 10 },
      ]
  ).map((t) => ({
    min_order_byn: Number(t.min_order_byn),
    rate: Number(t.rate),
  }))
  form.minRedemptionByn = Number(settings.min_redemption_minor || 0) / 100
  form.maxRedemptionPercent = Number(settings.max_redemption_percent ?? 50)
  form.wholesaleRate = Number(settings.wholesale_rate ?? 0)
  form.level2NotifyEnabled = settings.level2_notify_enabled !== false
  form.level2TierPrefix = typeof settings.level2_tier_prefix === 'string' ? settings.level2_tier_prefix : '🪙'
  form.level2NotifyMessage = typeof settings.level2_notify_message === 'string' && settings.level2_notify_message.trim()
    ? settings.level2_notify_message
    : DEFAULT_LEVEL2_MESSAGE
  form.manualNotifyEnabled = settings.manual_notify_enabled !== false
  form.manualCreditNotifyMessage = typeof settings.manual_credit_notify_message === 'string' && settings.manual_credit_notify_message.trim()
    ? settings.manual_credit_notify_message
    : DEFAULT_MANUAL_CREDIT_MESSAGE
  form.manualDebitNotifyMessage = typeof settings.manual_debit_notify_message === 'string' && settings.manual_debit_notify_message.trim()
    ? settings.manual_debit_notify_message
    : DEFAULT_MANUAL_DEBIT_MESSAGE
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const settings = await crmStore.fetchCashbackSettings()
    applySettings(settings)
  } catch (error: any) {
    loadError.value = error?.message || 'Не удалось загрузить настройки кэшбэка.'
  } finally {
    loading.value = false
  }
}

async function save() {
  if (saving.value) return
  saveError.value = ''
  savedAt.value = false

  const l2 = form.levels.find((l) => l.level === 2)
  if (!l2 || !Number.isFinite(Number(l2.min_byn)) || Number(l2.min_byn) <= 0) {
    saveError.value = 'Порог 2-го уровня должен быть больше 0 BYN.'
    return
  }

  const seenThresholds = new Set<number>()
  for (const tier of form.orderTiers) {
    const minVal = Number(tier.min_order_byn)
    const rateVal = Number(tier.rate)
    if (!Number.isFinite(minVal) || minVal < 0) {
      saveError.value = 'Сумма заказа в ступени должна быть неотрицательной.'
      return
    }
    if (!Number.isFinite(rateVal) || rateVal < 0 || rateVal > 50) {
      saveError.value = 'Процент кэшбэка в ступени должен быть от 0 до 50%.'
      return
    }
    const key = Math.round(minVal * 100)
    if (seenThresholds.has(key)) {
      saveError.value = 'Пороги суммы заказа в ступенях не должны повторяться.'
      return
    }
    seenThresholds.add(key)
  }

  saving.value = true
  try {
    const settings = await crmStore.saveCashbackSettings({
      min_redemption_byn: Number(form.minRedemptionByn),
      max_redemption_percent: Number(form.maxRedemptionPercent),
      wholesale_rate: Number(form.wholesaleRate),
      level2_notify_enabled: Boolean(form.level2NotifyEnabled),
      level2_tier_prefix: form.level2TierPrefix,
      level2_notify_message: form.level2NotifyMessage,
      manual_notify_enabled: Boolean(form.manualNotifyEnabled),
      manual_credit_notify_message: form.manualCreditNotifyMessage,
      manual_debit_notify_message: form.manualDebitNotifyMessage,
      levels: form.levels.map((level) => ({
        level: level.level,
        min_byn: level.level === 1 ? 0 : Number(level.min_byn),
        rate: Number(level.rate),
      })),
      order_tiers: form.orderTiers.map((tier, idx) => ({
        min_order_byn: idx === 0 ? 0 : Number(tier.min_order_byn),
        rate: Number(tier.rate),
      })),
    })
    applySettings(settings)
    savedAt.value = true
  } catch (error: any) {
    saveError.value = error?.message || 'Не удалось сохранить настройки.'
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<style scoped>
/* Страница в языке CRM: чернильный текст, белые карточки с мягкой тенью,
   синий градиент на главном действии. */
.crm-cashback-page {
  display: grid;
  gap: 18px;
  min-width: 0;
  width: 100%;
  color: #081b4b;
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
}

.crm-cashback-page *,
.crm-cashback-page *::before { box-sizing: border-box; }

.crm-cashback-page :is(button, input, select, textarea, a):focus-visible {
  outline: 2px solid #0958ff;
  outline-offset: 3px;
}

.crm-cashback-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.crm-cashback-title {
  margin: 0;
  color: #081b4b;
  font-size: 37px;
  font-weight: 700;
  letter-spacing: -0.04em;
  line-height: 1.1;
}

.crm-cashback-subtitle {
  margin: 8px 0 0;
  color: #7584a7;
  font-size: 13px;
  line-height: 1.5;
}

.crm-cashback-plate {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  padding: 7px 13px;
  border-radius: 999px;
  background: #eef4ff;
  color: #1555e8;
  font-size: 11px;
  font-weight: 750;
  line-height: 1.3;
}

.crm-cashback-plate--success { background: #eaf8f0; color: #20704a; }
.crm-cashback-plate--warning { background: #fff8e8; color: #a06414; }

.crm-cashback-panel {
  display: grid;
  gap: 14px;
  padding: 22px;
  border-radius: 19px;
  background: #ffffff;
  box-shadow: 0 12px 35px #20386908;
}

.crm-cashback-panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.crm-cashback-panel-head h2 {
  margin: 0;
  color: #081b4b;
  font-size: 17px;
  font-weight: 700;
}

.crm-cashback-hint {
  margin: 0;
  color: #8898b5;
  font-size: 12px;
  line-height: 1.55;
}

.crm-cashback-status { margin: 0; color: #7584a7; font-size: 13px; }

.crm-cashback-error {
  margin: 0;
  padding: 11px 14px;
  border: 1px solid #ffd4dc;
  border-radius: 12px;
  background: #fff4f6;
  color: #b82648;
  font-size: 12.5px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.crm-cashback-success {
  margin: 0;
  padding: 11px 14px;
  border: 1px solid #cdeedb;
  border-radius: 12px;
  background: #f2fbf6;
  color: #1b6b45;
  font-size: 12.5px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

/* Уровни: две равные карточки, на мобильных — в столбец. */
.crm-cashback-levels {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.crm-cashback-tiers {
  display: grid;
  gap: 10px;
}

.crm-cashback-tier-row {
  display: grid;
  grid-template-columns: minmax(170px, 1.2fr) repeat(2, minmax(130px, 1fr)) auto;
  gap: 12px;
  align-items: end;
  padding: 14px 16px;
  border: 1px solid #eaf0f9;
  border-radius: 14px;
  background: #fbfdff;
}

.crm-cashback-tier-preview {
  display: grid;
  gap: 4px;
  align-self: center;
}

.crm-cashback-tier-preview strong {
  color: #081b4b;
  font-size: 13px;
  font-weight: 700;
}

.crm-cashback-tier-actions {
  display: flex;
  align-items: center;
  min-height: 44px;
}

.crm-cashback-level {
  display: grid;
  gap: 10px;
  min-width: 0;
  padding: 16px;
  border: 1px solid #eaf0f9;
  border-radius: 16px;
  background: #fbfdff;
}

.crm-cashback-level--2 { background: #f7fbff; }
.crm-cashback-level--3 { background: #f4f9ff; border-color: #dce8fa; }

.crm-cashback-level-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.crm-cashback-level-badge {
  color: #7584a7;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.17em;
  text-transform: uppercase;
}

.crm-cashback-level-rate {
  color: #081b4b;
  font-size: 20px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.03em;
}

.crm-cashback-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 14px;
}

.crm-cashback-field { display: grid; gap: 6px; min-width: 0; }

.crm-cashback-field-label {
  color: #425778;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.4;
}

.crm-cashback-page input {
  width: 100%;
  min-width: 0;
  max-width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  border: 1px solid #dce8fa;
  border-radius: 12px;
  background: #ffffff;
  color: #081b4b;
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.crm-cashback-page input:disabled {
  background: #f4f7fd;
  color: #8898b5;
  cursor: not-allowed;
}

.crm-cashback-panel-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
}

/* Перенос штампов — отдельный блок с предпросмотром. */
.crm-cashback-panel--migration { border: 1px solid #f4e2c7; background: #fffdf7; }

.crm-cashback-migration-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 14px;
  align-items: end;
}

.crm-cashback-migration-preview {
  display: grid;
  gap: 4px;
  min-width: 0;
  padding: 12px 14px;
  border: 1px solid #f0e3cc;
  border-radius: 12px;
  background: #ffffff;
}

.crm-cashback-migration-preview strong {
  color: #081b4b;
  font-size: 15px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}

.crm-cashback-confirm { display: grid; gap: 10px; color: #081b4b; font-size: 13px; line-height: 1.6; }
.crm-cashback-confirm p { margin: 0; }

.crm-cashback-switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  font-weight: 650;
  color: #081b4b;
  cursor: pointer;
}

.crm-cashback-switch input {
  width: 18px;
  height: 18px;
  min-height: 18px;
  accent-color: #0958ff;
}

.crm-cashback-page textarea {
  width: 100%;
  min-width: 0;
  padding: 12px 14px;
  border: 1px solid #dce8fa;
  border-radius: 12px;
  background: #ffffff;
  color: #081b4b;
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  resize: vertical;
}

.crm-cashback-msg-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.crm-cashback-msg-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.crm-cashback-chip {
  padding: 5px 10px;
  border: 1px solid #dce8fa;
  border-radius: 8px;
  background: #f6f9ff;
  color: #294169;
  font-size: 11.5px;
  font-weight: 650;
  cursor: pointer;
}

.crm-cashback-chip:hover:not(:disabled) {
  background: #eaf1ff;
  border-color: #b7cef7;
}

.crm-cashback-chip--accent,
.crm-cashback-chip.is-active {
  background: #1555e8;
  border-color: #1555e8;
  color: #ffffff;
}

.crm-cashback-emoji-picker {
  display: grid;
  gap: 10px;
  padding: 14px;
  border: 1px solid #dce8fa;
  border-radius: 14px;
  background: #f9fbff;
}

.crm-cashback-emoji-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.crm-cashback-emoji-tabs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.crm-cashback-emoji-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 160px;
  overflow-y: auto;
  padding: 8px;
  border: 1px solid #e7eef9;
  border-radius: 10px;
  background: #ffffff;
}

.crm-cashback-emoji-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: 1px solid #e5ecf7;
  border-radius: 8px;
  background: #ffffff;
  font-size: 18px;
  cursor: pointer;
}

.crm-cashback-emoji-btn:hover {
  border-color: #0958ff;
  background: #eef4ff;
}

.crm-cashback-emoji-img {
  width: 24px;
  height: 24px;
  object-fit: contain;
}

.crm-cashback-premium-box {
  display: grid;
  gap: 8px;
}

.crm-cashback-premium-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.crm-cashback-premium-input {
  flex: 1 1 200px;
}

.crm-cashback-premium-fallback {
  width: 64px !important;
  flex: 0 0 64px;
  text-align: center;
}

.crm-cashback-manual-emoji {
  font-size: 12px;
  color: #5a6d8f;
}

.crm-cashback-manual-emoji summary {
  cursor: pointer;
  margin-bottom: 8px;
}

.crm-cashback-preview {
  display: grid;
  gap: 8px;
}

.crm-cashback-preview-bubble {
  padding: 14px 16px;
  border-radius: 14px;
  background: #17212b;
  color: #f5f7fa;
  font-size: 13.5px;
  line-height: 1.5;
  word-break: break-word;
}

.crm-cashback-preview-bubble :deep(.crm-cashback-preview-emoji) {
  display: inline-flex;
  align-items: center;
  vertical-align: -3px;
}

.crm-cashback-preview-bubble :deep(.crm-cashback-preview-emoji img) {
  width: 18px;
  height: 18px;
  object-fit: contain;
}

.crm-cashback-preview-bubble :deep(blockquote) {
  margin: 6px 0;
  padding: 6px 10px;
  border-left: 3px solid #5eb5f7;
  border-radius: 0 8px 8px 0;
  background: rgba(94, 181, 247, 0.14);
}

@media (max-width: 900px) {
  .crm-cashback-levels { grid-template-columns: minmax(0, 1fr); }
  .crm-cashback-tier-row { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .crm-cashback-tier-preview { grid-column: 1 / -1; }
}

@media (max-width: 700px) {
  .crm-cashback-title { font-size: 30px; }
  .crm-cashback-head { flex-direction: column; }
  .crm-cashback-panel { padding: 18px; }
  .crm-cashback-panel-actions :deep(button) { width: 100%; }
}
</style>

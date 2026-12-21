<template>
  <div class="tg-crm tg-crm-shell" :data-theme="store.theme">
    <!-- Верхняя панель: аккаунты, статус, тема, звук -->
    <header class="tg-topbar">
      <div class="tg-topbar__left">
        <div class="tg-brand">
          <span class="tg-brand__icon">💬</span>
          <strong>NAVALIVAY · Сообщения</strong>
        </div>

        <div class="tg-accounts">
          <button
            v-for="acc in store.accounts"
            :key="acc.id"
            type="button"
            class="tg-account-pill"
            :class="{ active: acc.id === store.activeAccountId }"
            :title="acc.last_error || acc.proxy_summary || acc.username || acc.label"
            @click="switchAccount(acc.id)"
          >
            <span class="tg-dot" :class="acc.connected ? 'tg-dot--ok' : 'tg-dot--err'" />
            <span class="tg-account-pill__name">{{ acc.label || (acc.username ? `@${acc.username}` : 'Аккаунт') }}</span>
            <span v-if="acc.unread_total > 0" class="tg-badge">{{ acc.unread_total > 99 ? '99+' : acc.unread_total }}</span>
          </button>

          <button type="button" class="tg-account-add" @click="authModalOpen = true">
            + Аккаунт
          </button>
        </div>
      </div>

      <div class="tg-topbar__right">
        <button
          type="button"
          class="tg-icon-btn"
          :disabled="store.syncingDialogs || !store.activeAccountId"
          title="Синхронизировать диалоги и папки из Telegram"
          @click="store.syncDialogs()"
        >
          {{ store.syncingDialogs ? '…' : '↻' }}
        </button>
        <button
          type="button"
          class="tg-icon-btn"
          :title="store.soundEnabled ? 'Звук включён' : 'Звук выключен'"
          @click="store.toggleSound()"
        >
          {{ store.soundEnabled ? '🔔' : '🔕' }}
        </button>
        <button
          type="button"
          class="tg-icon-btn"
          :title="store.theme === 'light' ? 'Тёмная тема' : 'Светлая тема'"
          @click="store.toggleTheme()"
        >
          {{ store.theme === 'light' ? '🌙' : '☀️' }}
        </button>
        <span class="tg-conn-pill" :class="{ ok: store.activeAccount?.connected && store.sseConnected }">
          <i />
          {{ store.activeAccount?.connected ? 'Подключено' : 'Нет связи' }}
        </span>
      </div>
    </header>

    <!-- 3-колоночное рабочее пространство -->
    <div
      class="tg-crm-body"
      :class="{
        'tg-crm-body--no-right': !showRightPanel || compact,
        'tg-crm-body--compact': compact,
      }"
    >
      <!-- ЛЕВАЯ КОЛОНКА: список чатов -->
      <aside class="tg-left" :class="{ 'tg-mobile-hidden': mobileView !== 'list' }">
        <div class="tg-search-wrap">
          <input
            v-model="store.searchQuery"
            type="search"
            class="tg-search-input"
            placeholder="Поиск: имя, @username, #заказ…"
            @input="debouncedFetchDialogs"
          />
        </div>

        <!-- Умные фильтры CRM -->
        <div class="tg-filters">
          <button
            v-for="f in smartFilters"
            :key="f.id"
            type="button"
            class="tg-filter-chip"
            :class="{ active: store.filter === f.id && store.activeFolderId === null && !store.activeTagId }"
            @click="selectSmartFilter(f.id)"
          >
            {{ f.label }}
          </button>
        </div>

        <!-- Папки Telegram + Теги CRM -->
        <div v-if="store.folders.length || store.tags.length" class="tg-subfilters">
          <button
            v-for="folder in store.folders"
            :key="`f-${folder.folder_id}`"
            type="button"
            class="tg-subchip"
            :class="{ active: store.activeFolderId === folder.folder_id }"
            @click="selectFolder(folder.folder_id)"
          >
            📁 {{ folder.title }}
          </button>
          <button
            v-for="tag in store.tags"
            :key="tag.id"
            type="button"
            class="tg-subchip"
            :class="{ active: store.activeTagId === tag.id }"
            :style="store.activeTagId === tag.id ? { background: tag.color, color: '#fff', borderColor: tag.color } : {}"
            @click="selectTag(tag.id)"
          >
            <i class="tg-tag-dot" :style="{ background: tag.color }" />
            {{ tag.name }}
          </button>
        </div>

        <!-- Список диалогов -->
        <div class="tg-dialog-list">
          <div v-if="!store.accounts.length" class="tg-empty-left">
            <p>Нет подключённых Telegram-аккаунтов</p>
            <button type="button" class="tg-btn-primary" @click="authModalOpen = true">
              Подключить по QR / SMS
            </button>
          </div>
          <div v-else-if="store.loadingDialogs && !store.dialogs.length" class="tg-empty-left">
            Загружаем чаты…
          </div>
          <div v-else-if="!store.dialogs.length" class="tg-empty-left">
            Чатов по фильтру не найдено
          </div>

          <div
            v-for="dlg in store.dialogs"
            :key="`${dlg.account_id}:${dlg.peer_id}`"
            class="tg-dialog-item"
            :class="{ active: dlg.peer_id === store.activePeerId && dlg.account_id === store.activeAccountId }"
            @click="openDialog(dlg.peer_id)"
          >
            <div class="tg-dialog-avatar">
              <span>{{ initials(dlg.title) }}</span>
              <i v-if="dlg.online_status === 'online'" class="tg-online-dot" />
            </div>

            <div class="tg-dialog-content">
              <div class="tg-dialog-row1">
                <strong class="tg-dialog-title">
                  <span v-if="dlg.is_pinned" class="tg-pin-mark" title="Закреплён">📌</span>
                  {{ dlg.title }}
                </strong>
                <span class="tg-dialog-time">{{ formatShortTime(dlg.last_message_at) }}</span>
              </div>

              <div class="tg-dialog-row2">
                <span class="tg-dialog-preview">
                  <template v-if="isPeerTyping(dlg.account_id, dlg.peer_id)">
                    <em class="tg-typing-text">печатает…</em>
                  </template>
                  <template v-else>
                    <span v-if="dlg.last_message_out" class="tg-check">
                      {{ (dlg.last_message_id || 0) <= dlg.last_read_outbox_max_id ? '✓✓' : '✓' }}
                    </span>
                    {{ previewText(dlg) }}
                  </template>
                </span>
                <span v-if="dlg.unread_count > 0" class="tg-badge">{{ dlg.unread_count }}</span>
              </div>

              <div v-if="dlg.active_order_number || dlg.tags.length || dlg.viewers?.length" class="tg-dialog-meta">
                <span v-if="dlg.active_order_number" class="tg-mini-pill tg-mini-pill--order">
                  #{{ dlg.active_order_number }}
                </span>
                <span
                  v-for="tag in dlg.tags.slice(0, 2)"
                  :key="tag.id"
                  class="tg-mini-pill"
                  :style="{ background: `${tag.color}20`, color: tag.color }"
                >
                  {{ tag.name }}
                </span>
                <span v-if="dlg.viewers?.length" class="tg-mini-pill tg-mini-pill--viewer" title="Коллега сейчас в чате">
                  👀 {{ dlg.viewers[0].name }}
                </span>
              </div>
            </div>

            <div class="tg-dialog-quick-actions" @click.stop>
              <button
                type="button"
                :title="dlg.is_pinned ? 'Открепить' : 'Закрепить'"
                @click="store.togglePinDialog(dlg.peer_id, !dlg.is_pinned)"
              >
                📌
              </button>
              <button
                type="button"
                :title="dlg.is_archived ? 'Вернуть из архива' : 'В архив'"
                @click="store.toggleArchiveDialog(dlg.peer_id, !dlg.is_archived)"
              >
                📦
              </button>
            </div>
          </div>
        </div>
      </aside>

      <!-- ЦЕНТРАЛЬНАЯ КОЛОНКА: переписка -->
      <section
        class="tg-center"
        :class="{ 'tg-mobile-hidden': mobileView !== 'chat', 'tg-center--drop': isDraggingFile }"
        @dragover.prevent="isDraggingFile = true"
        @dragleave.self="isDraggingFile = false"
        @drop.prevent="onDropFile"
      >
        <div v-if="!store.activePeerId" class="tg-center-empty">
          <div class="tg-center-empty__icon">💬</div>
          <h3>Выберите диалог</h3>
          <p>История переписки, быстрые ответы Telegram Business и карточка клиента появятся здесь.</p>
        </div>

        <template v-else>
          <!-- Шапка чата -->
          <div class="tg-chat-header">
            <div class="tg-chat-header__left">
              <button type="button" class="tg-mobile-back" @click="mobileView = 'list'">←</button>
              <div class="tg-dialog-avatar tg-dialog-avatar--sm">
                <span>{{ initials(store.activeDialog?.title || store.activePeerId) }}</span>
                <i v-if="store.activeDialog?.online_status === 'online'" class="tg-online-dot" />
              </div>
              <div class="tg-chat-header__info" @click="mobileView = 'client'">
                <strong>{{ store.activeDialog?.title || `ID ${store.activePeerId}` }}</strong>
                <span class="tg-chat-status">
                  <template v-if="store.activePeerTyping">
                    <em class="tg-typing-text">{{ store.activePeerTyping.includes('Audio') ? 'записывает голосовое…' : 'печатает…' }}</em>
                  </template>
                  <template v-else-if="store.activeDialog?.online_status === 'online'">
                    <span class="tg-status-online">● в сети</span>
                  </template>
                  <template v-else-if="store.activeDialog?.online_status === 'recently'">
                    был(а) недавно
                  </template>
                  <template v-else-if="store.activeDialog?.last_seen_at">
                    был(а) {{ formatShortTime(store.activeDialog.last_seen_at) }}
                  </template>
                  <template v-else>
                    {{ store.activeDialog?.username ? `@${store.activeDialog.username}` : `ID ${store.activePeerId}` }}
                  </template>
                </span>
              </div>
            </div>

            <div class="tg-chat-header__right">
              <!-- Индикатор присутствия коллег (защита от двойных ответов) -->
              <span v-if="store.activePeerViewers.length" class="tg-presence-pill">
                👀 В чате: {{ store.activePeerViewers.map((v) => v.name).join(', ') }}
              </span>
              <button
                type="button"
                class="tg-icon-btn"
                title="Поиск по чату"
                @click="inChatSearchOpen = !inChatSearchOpen"
              >
                🔍
              </button>
              <button
                v-if="!compact"
                type="button"
                class="tg-icon-btn"
                title="Карточка клиента"
                @click="toggleClientPanel"
              >
                👤
              </button>
            </div>
          </div>

          <!-- Поиск внутри чата -->
          <div v-if="inChatSearchOpen" class="tg-inchat-search">
            <input
              v-model="inChatQuery"
              type="search"
              placeholder="Найти сообщение в этом чате…"
              @keyup.enter="runInChatSearch"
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

          <!-- Лента сообщений -->
          <div ref="feedEl" class="tg-feed" @scroll="onFeedScroll">
            <div v-if="canLoadOlder" class="tg-load-older">
              <button type="button" :disabled="store.loadingMessages" @click="loadOlderMessages">
                {{ store.loadingMessages ? 'Загружаем…' : '↑ Загрузить ранние сообщения' }}
              </button>
            </div>

            <div
              v-for="msg in store.activeMessages"
              :key="msg.telegram_msg_id"
              :data-msg-id="msg.telegram_msg_id"
              class="tg-msg-row"
              :class="{
                'tg-msg-row--out': msg.direction === 'out',
                'tg-msg-row--highlight': highlightedMsgId === msg.telegram_msg_id,
              }"
            >
              <div class="tg-bubble" :class="msg.direction === 'out' ? 'tg-bubble--out' : 'tg-bubble--in'">
                <!-- Цитата ответа (Reply) -->
                <button
                  v-if="msg.reply_to_msg_id"
                  type="button"
                  class="tg-reply-quote"
                  @click="scrollToMessage(msg.reply_to_msg_id)"
                >
                  {{ replyPreview(msg.reply_to_msg_id) }}
                </button>

                <!-- Медиа: Фото -->
                <img
                  v-if="msg.media_type === 'photo'"
                  :src="mediaUrl(msg)"
                  alt="Фото"
                  class="tg-msg-photo"
                  loading="lazy"
                  @click="lightboxSrc = mediaUrl(msg)"
                />

                <!-- Медиа: Голосовое -->
                <VoiceMessagePlayer
                  v-else-if="msg.media_type === 'voice'"
                  :src="mediaUrl(msg)"
                  :duration="msg.media_meta?.duration"
                  :waveform="msg.media_meta?.waveform"
                  :outgoing="msg.direction === 'out'"
                />

                <!-- Медиа: Стикер -->
                <img
                  v-else-if="msg.media_type === 'sticker' && !msg.media_meta?.isVideo"
                  :src="mediaUrl(msg)"
                  :alt="msg.media_meta?.alt || 'Стикер'"
                  class="tg-msg-sticker"
                  loading="lazy"
                />
                <video
                  v-else-if="msg.media_type === 'sticker' || msg.media_type === 'gif' || msg.media_type === 'video_note'"
                  :src="mediaUrl(msg)"
                  class="tg-msg-gif"
                  autoplay
                  loop
                  muted
                  playsinline
                />

                <!-- Медиа: Документ -->
                <a
                  v-else-if="msg.media_type === 'document'"
                  :href="mediaUrl(msg)"
                  target="_blank"
                  rel="noopener"
                  class="tg-msg-doc"
                >
                  📎 {{ msg.media_meta?.fileName || 'Файл' }}
                </a>

                <!-- Текст сообщения -->
                <p v-if="msg.text" class="tg-msg-text">{{ msg.text }}</p>

                <!-- Реакции -->
                <div v-if="msg.reactions?.length" class="tg-reactions">
                  <button
                    v-for="(r, idx) in msg.reactions"
                    :key="idx"
                    type="button"
                    class="tg-reaction-pill"
                    :class="{ chosen: r.chosen }"
                    @click="store.reactToMessage(msg.telegram_msg_id, r.chosen ? '' : (r.emoticon || '👍'))"
                  >
                    {{ r.emoticon || '✨' }} <span>{{ r.count }}</span>
                  </button>
                </div>

                <!-- Время, правка, галочки прочтения -->
                <div class="tg-msg-foot">
                  <span v-if="msg.is_edited" class="tg-edited">изм.</span>
                  <span>{{ formatClock(msg.created_at) }}</span>
                  <span v-if="msg.direction === 'out'" class="tg-check">
                    {{ msg.telegram_msg_id <= (store.activeDialog?.last_read_outbox_max_id || 0) ? '✓✓' : '✓' }}
                  </span>
                </div>

                <!-- Действия по наведению -->
                <div class="tg-msg-actions">
                  <button type="button" title="Ответить" @click="startReply(msg)">↩</button>
                  <button type="button" title="Реакция 👍" @click="store.reactToMessage(msg.telegram_msg_id, '👍')">👍</button>
                  <button type="button" title="Реакция ❤️" @click="store.reactToMessage(msg.telegram_msg_id, '❤️')">❤️</button>
                  <button
                    v-if="msg.direction === 'out' && msg.text"
                    type="button"
                    title="Редактировать"
                    @click="startEdit(msg)"
                  >
                    ✎
                  </button>
                  <button
                    v-if="msg.direction === 'out'"
                    type="button"
                    title="Удалить"
                    @click="confirmDeleteMessage(msg.telegram_msg_id)"
                  >
                    🗑
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Поле ввода -->
          <div class="tg-composer-wrap">
            <!-- Автодополнение по /команде -->
            <div v-if="slashSuggestions.length" class="tg-slash-menu">
              <button
                v-for="s in slashSuggestions"
                :key="s.key"
                type="button"
                @click="applySlashSuggestion(s)"
              >
                <strong>/{{ s.shortcut }}</strong>
                <span>{{ s.preview }}</span>
              </button>
            </div>

            <!-- Превью Reply / Edit -->
            <div v-if="replyingTo || editingMsg" class="tg-reply-bar">
              <div>
                <strong>{{ editingMsg ? 'Редактирование сообщения' : 'Ответ на сообщение' }}</strong>
                <p>{{ (editingMsg || replyingTo)?.text || '[Медиа]' }}</p>
              </div>
              <button type="button" @click="cancelReplyOrEdit">✕</button>
            </div>

            <!-- Превью прикреплённого фото -->
            <div v-if="pendingPhoto" class="tg-photo-preview">
              <img :src="pendingPhoto.dataUrl" alt="Превью" />
              <span>{{ pendingPhoto.name }}</span>
              <button type="button" @click="pendingPhoto = null">✕</button>
            </div>

            <!-- Пикер эмодзи / стикеров / GIF -->
            <div v-if="pickerOpen" class="tg-picker">
              <div class="tg-picker__tabs">
                <button type="button" :class="{ active: pickerTab === 'emoji' }" @click="pickerTab = 'emoji'">Эмодзи</button>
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
              <div v-else-if="pickerTab === 'stickers'" class="tg-picker__docs">
                <template v-for="set in stickerSets" :key="set.id">
                  <div class="tg-picker__set-title">{{ set.title }}</div>
                  <div class="tg-picker__set-grid">
                    <button
                      v-for="st in set.stickers"
                      :key="st.id"
                      type="button"
                      class="tg-picker__sticker-btn"
                      @click="sendStickerOrGif(st)"
                    >
                      {{ st.alt || '🧩' }}
                    </button>
                  </div>
                </template>
                <p v-if="!stickerSets.length" class="tg-picker__empty">Стикеры не загружены</p>
              </div>
              <div v-else class="tg-picker__docs">
                <div class="tg-picker__set-grid">
                  <button
                    v-for="(g, i) in savedGifs"
                    :key="g.id"
                    type="button"
                    class="tg-picker__sticker-btn"
                    @click="sendStickerOrGif(g)"
                  >
                    GIF #{{ i + 1 }}
                  </button>
                </div>
                <p v-if="!savedGifs.length" class="tg-picker__empty">Нет сохранённых GIF</p>
              </div>
            </div>

            <!-- Строка ввода -->
            <div class="tg-composer">
              <label class="tg-icon-btn" title="Прикрепить фото (или Ctrl+V)">
                📎
                <input type="file" accept="image/*" hidden @change="onFileSelect" />
              </label>

              <button
                type="button"
                class="tg-icon-btn"
                title="Эмодзи, стикеры, GIF"
                @click="pickerOpen = !pickerOpen"
              >
                😊
              </button>

              <template v-if="recordingVoice">
                <div class="tg-voice-rec">
                  <span class="tg-rec-dot" />
                  <strong>Запись голосового: {{ recordingSec }}с</strong>
                  <button type="button" class="tg-mini-btn" @click="cancelVoiceRecording">Отмена</button>
                </div>
                <button type="button" class="tg-send-btn" @click="stopAndSendVoice">➤</button>
              </template>

              <template v-else>
                <textarea
                  ref="inputEl"
                  v-model="draftText"
                  rows="1"
                  class="tg-input"
                  placeholder="Сообщение… (введите / для быстрых ответов)"
                  @input="onInputChange"
                  @paste="onPaste"
                  @keydown.enter.exact.prevent="submitMessage"
                />
                <button
                  v-if="!draftText.trim() && !pendingPhoto && !editingMsg"
                  type="button"
                  class="tg-icon-btn"
                  title="Записать голосовое сообщение"
                  @click="startVoiceRecording"
                >
                  🎤
                </button>
                <button
                  v-else
                  type="button"
                  class="tg-send-btn"
                  :disabled="sending"
                  @click="submitMessage"
                >
                  {{ editingMsg ? '✓' : '➤' }}
                </button>
              </template>
            </div>

            <!-- Блоки быстрых ответов Telegram Business + CRM -->
            <QuickRepliesBar
              @select-business="onSelectBusinessReply"
              @select-crm="onSelectCrmReply"
            />
          </div>
        </template>
      </section>

      <!-- ПРАВАЯ КОЛОНКА: Карточка клиента -->
      <ClientContextPanel
        v-if="showRightPanel && !compact"
        :class="{ 'tg-mobile-hidden': mobileView !== 'client' }"
        :closable="true"
        @close="closeClientPanel"
        @open-profile="openFullCustomerHub"
      />
    </div>

    <!-- Лайтбокс фото -->
    <div v-if="lightboxSrc" class="tg-lightbox" @click="lightboxSrc = ''">
      <img :src="lightboxSrc" alt="Фото" />
    </div>

    <!-- Модалка добавления аккаунта (QR / SMS / 2FA / Proxy) -->
    <AccountAuthModal :open="authModalOpen" @close="authModalOpen = false" />

    <!-- Полная карточка клиента (переиспользуем существующий CustomerHubModal) -->
    <CustomerHubModal
      v-if="hubCustomerId"
      :is-open="Boolean(hubCustomerId)"
      :prefill="{ customerId: hubCustomerId }"
      @close="hubCustomerId = null"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import {
  renderCrmQuickReply,
  useMessengerStore,
  type CrmQuickReply,
  type MessengerDialog,
  type MessengerMessage,
  type TelegramQuickReply,
} from '@/stores/messenger';
import { useAdminStore } from '@/stores/admin';
import AccountAuthModal from './AccountAuthModal.vue';
import ClientContextPanel from './ClientContextPanel.vue';
import QuickRepliesBar from './QuickRepliesBar.vue';
import VoiceMessagePlayer from './VoiceMessagePlayer.vue';
import CustomerHubModal from '@/components/admin/crm/CustomerHubModal.vue';
import './messenger-theme.css';

defineProps<{ compact?: boolean }>();

const store = useMessengerStore();
const adminStore = useAdminStore();

const authModalOpen = ref(false);
const showRightPanel = ref(true);
const mobileView = ref<'list' | 'chat' | 'client'>('list');
const feedEl = ref<HTMLElement | null>(null);
const inputEl = ref<HTMLTextAreaElement | null>(null);

const draftText = ref('');
const sending = ref(false);
const replyingTo = ref<MessengerMessage | null>(null);
const editingMsg = ref<MessengerMessage | null>(null);
const pendingPhoto = ref<{ dataUrl: string; name: string } | null>(null);
const isDraggingFile = ref(false);
const lightboxSrc = ref('');
const hubCustomerId = ref<string | null>(null);

const inChatSearchOpen = ref(false);
const inChatQuery = ref('');
const inChatResults = ref<MessengerMessage[]>([]);
const highlightedMsgId = ref<number | null>(null);

const pickerOpen = ref(false);
const pickerTab = ref<'emoji' | 'stickers' | 'gifs'>('emoji');
const stickerSets = ref<any[]>([]);
const savedGifs = ref<any[]>([]);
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
  { id: 'unread', label: 'Непрочитанные' },
  { id: 'active_order', label: 'Заказ' },
  { id: 'delivery', label: 'Доставка' },
  { id: 'waiting_reply', label: 'Ждут ответа' },
  { id: 'archived', label: 'Архив' },
] as const;

const canLoadOlder = computed(() => {
  if (!store.activeAccountId || !store.activePeerId) return false;
  return Boolean(store.hasMoreByChat[`${store.activeAccountId}:${store.activePeerId}`]);
});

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

function isPeerTyping(accountId: string, peerId: string) {
  const entry = store.typingByChat?.[`${accountId}:${peerId}`];
  return Boolean(entry && entry.expiresAt > Date.now());
}

function formatClock(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function formatShortTime(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return '';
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

function replyPreview(replyId: number) {
  const found = store.activeMessages.find((m) => m.telegram_msg_id === replyId);
  return found ? (found.text || `[${found.media_type || 'Сообщение'}]`) : `Сообщение #${replyId}`;
}

async function switchAccount(accountId: string) {
  store.activeAccountId = accountId;
  store.activePeerId = '';
  store.activeFolderId = null;
  await Promise.all([store.fetchDialogs(), store.fetchQuickReplies()]);
}

function selectSmartFilter(id: typeof smartFilters[number]['id']) {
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

function selectTag(tagId: string) {
  store.activeTagId = store.activeTagId === tagId ? '' : tagId;
  void store.fetchDialogs();
}

let searchDebounce: ReturnType<typeof setTimeout> | null = null;
function debouncedFetchDialogs() {
  if (searchDebounce) clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => void store.fetchDialogs(), 220);
}

async function openDialog(peerId: string) {
  mobileView.value = 'chat';
  inChatSearchOpen.value = false;
  inChatResults.value = [];
  cancelReplyOrEdit();
  await store.selectChat(peerId);
  scrollToBottom();
}

function scrollToBottom() {
  void nextTick(() => {
    if (feedEl.value) feedEl.value.scrollTop = feedEl.value.scrollHeight;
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
  if (!store.activeAccountId || !store.activePeerId || !store.activeMessages.length) return;
  const oldestId = store.activeMessages[0].telegram_msg_id;
  await store.fetchMessages(store.activeAccountId, store.activePeerId, { beforeId: oldestId, sync: true });
}

function onFeedScroll() {
  if (!feedEl.value || store.loadingMessages || !canLoadOlder.value) return;
  if (feedEl.value.scrollTop < 40) {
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

function onInputChange() {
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

async function attachImageFile(file: File) {
  if (!file.type.startsWith('image/')) return;
  const dataUrl = await readFileAsDataUrl(file);
  pendingPhoto.value = { dataUrl, name: file.name || 'image.png' };
}

async function onFileSelect(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) await attachImageFile(file);
  input.value = '';
}

async function onPaste(ev: ClipboardEvent) {
  const items = ev.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) {
        ev.preventDefault();
        await attachImageFile(file);
        return;
      }
    }
  }
}

async function onDropFile(ev: DragEvent) {
  isDraggingFile.value = false;
  const file = ev.dataTransfer?.files?.[0];
  if (file) await attachImageFile(file);
}

async function submitMessage() {
  if (sending.value) return;
  const text = draftText.value.trim();
  if (!text && !pendingPhoto.value) return;
  sending.value = true;
  try {
    if (editingMsg.value) {
      await store.editMessage(editingMsg.value.telegram_msg_id, text);
      editingMsg.value = null;
      draftText.value = '';
      return;
    }
    const replyId = replyingTo.value?.telegram_msg_id || null;
    if (pendingPhoto.value) {
      await store.sendPhotoMessage(pendingPhoto.value.dataUrl, pendingPhoto.value.name, text, replyId);
      pendingPhoto.value = null;
      draftText.value = '';
    } else {
      await store.sendTextMessage(text, replyId);
      draftText.value = '';
    }
    replyingTo.value = null;
    pickerOpen.value = false;
    scrollToBottom();
  } finally {
    sending.value = false;
  }
}

async function onSelectBusinessReply(item: TelegramQuickReply) {
  if (store.quickSendInstant) {
    await store.sendTelegramQuickReply(item);
    scrollToBottom();
  } else {
    draftText.value = item.text || `/${item.name}`;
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
    inputEl.value?.focus();
  }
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
  } else {
    showRightPanel.value = !showRightPanel.value;
  }
}

function closeClientPanel() {
  if (window.innerWidth <= 768) mobileView.value = 'chat';
  else showRightPanel.value = false;
}

function openFullCustomerHub(customerId: string) {
  hubCustomerId.value = customerId;
}

watch(() => store.activeMessages.length, (next, prev) => {
  if (next > prev) scrollToBottom();
});

onBeforeUnmount(() => {
  if (recTimer) clearInterval(recTimer);
  if (searchDebounce) clearTimeout(searchDebounce);
});
</script>

<style scoped>
.tg-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--tg-border);
  background: var(--tg-surface);
  flex-wrap: wrap;
}
.tg-topbar__left,
.tg-topbar__right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.tg-brand {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 14px;
  font-weight: 800;
  color: var(--tg-ink);
  margin-right: 6px;
}
.tg-accounts { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.tg-account-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 10px;
  border: 1px solid var(--tg-border);
  background: var(--tg-surface-muted);
  color: var(--tg-ink-secondary);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.tg-account-pill.active {
  background: var(--tg-primary-soft);
  border-color: var(--tg-primary-solid);
  color: var(--tg-primary-solid);
}
.tg-account-add {
  padding: 5px 10px;
  border-radius: 10px;
  border: 1px dashed var(--tg-border-strong);
  background: transparent;
  color: var(--tg-primary-solid);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.tg-dot { width: 8px; height: 8px; border-radius: 999px; flex-shrink: 0; }
.tg-dot--ok { background: #10b981; }
.tg-dot--err { background: #ef4444; }
.tg-badge {
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--tg-primary);
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.tg-icon-btn {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: 1px solid var(--tg-border);
  background: var(--tg-surface-muted);
  color: var(--tg-ink);
  display: grid;
  place-items: center;
  font-size: 14px;
  cursor: pointer;
}
.tg-icon-btn:hover { background: var(--tg-surface-hover); }
.tg-conn-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--tg-ink-muted);
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--tg-surface-muted);
}
.tg-conn-pill i { width: 7px; height: 7px; border-radius: 999px; background: #ef4444; }
.tg-conn-pill.ok { color: #059669; }
.tg-conn-pill.ok i { background: #10b981; }

/* Левая колонка */
.tg-left {
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--tg-border);
  background: var(--tg-surface);
  min-height: 0;
  overflow: hidden;
}
.tg-search-wrap { padding: 10px 12px 6px; }
.tg-search-input {
  width: 100%;
  padding: 8px 12px;
  border-radius: 11px;
  border: 1px solid var(--tg-border);
  background: var(--tg-surface-muted);
  color: var(--tg-ink);
  font-size: 13px;
}
.tg-filters,
.tg-subfilters {
  display: flex;
  gap: 5px;
  padding: 4px 12px 6px;
  overflow-x: auto;
  scrollbar-width: none;
}
.tg-filter-chip,
.tg-subchip {
  flex-shrink: 0;
  padding: 4px 9px;
  border-radius: 999px;
  border: 1px solid var(--tg-border);
  background: var(--tg-surface-muted);
  color: var(--tg-ink-secondary);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.tg-filter-chip.active,
.tg-subchip.active {
  background: var(--tg-primary);
  border-color: transparent;
  color: #fff;
}
.tg-tag-dot { width: 7px; height: 7px; border-radius: 999px; }
.tg-dialog-list {
  flex: 1;
  overflow-y: auto;
  padding: 4px 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.tg-empty-left {
  padding: 32px 16px;
  text-align: center;
  font-size: 13px;
  color: var(--tg-ink-muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.tg-btn-primary {
  padding: 9px 14px;
  border-radius: 11px;
  border: 0;
  background: var(--tg-primary);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.tg-dialog-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 13px;
  cursor: pointer;
  transition: background-color 120ms ease;
}
.tg-dialog-item:hover { background: var(--tg-surface-hover); }
.tg-dialog-item.active { background: var(--tg-primary-soft); }
.tg-dialog-avatar {
  position: relative;
  width: 42px;
  height: 42px;
  border-radius: 14px;
  background: var(--tg-primary);
  color: #fff;
  font-size: 15px;
  font-weight: 700;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.tg-dialog-avatar--sm { width: 36px; height: 36px; border-radius: 12px; font-size: 13px; }
.tg-online-dot {
  position: absolute;
  right: -1px;
  bottom: -1px;
  width: 11px;
  height: 11px;
  border-radius: 999px;
  background: #10b981;
  border: 2px solid var(--tg-surface);
}
.tg-dialog-content { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.tg-dialog-row1,
.tg-dialog-row2 { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.tg-dialog-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--tg-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-dialog-time { font-size: 11px; color: var(--tg-ink-muted); flex-shrink: 0; }
.tg-dialog-preview {
  font-size: 12px;
  color: var(--tg-ink-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-typing-text { color: var(--tg-primary-solid); font-style: normal; font-weight: 600; }
.tg-dialog-meta { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 1px; }
.tg-mini-pill {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
}
.tg-mini-pill--order { background: rgba(16, 185, 129, 0.14); color: #059669; }
.tg-mini-pill--viewer { background: rgba(245, 158, 11, 0.16); color: #b45309; }
.tg-dialog-quick-actions {
  display: none;
  position: absolute;
  right: 8px;
  top: 8px;
  gap: 3px;
  background: var(--tg-surface);
  padding: 2px;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
}
.tg-dialog-item:hover .tg-dialog-quick-actions { display: flex; }
.tg-dialog-quick-actions button {
  border: 0; background: transparent; cursor: pointer; font-size: 11px; padding: 2px 4px;
}

/* Центр: переписка */
.tg-center {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--tg-chat-bg);
  position: relative;
}
.tg-center--drop::after {
  content: 'Отпустите фото, чтобы прикрепить к сообщению';
  position: absolute;
  inset: 12px;
  z-index: 30;
  border: 2px dashed var(--tg-primary-solid);
  border-radius: 16px;
  background: rgba(24, 93, 255, 0.08);
  display: grid;
  place-items: center;
  font-size: 15px;
  font-weight: 700;
  color: var(--tg-primary-solid);
}
.tg-center-empty {
  margin: auto;
  text-align: center;
  padding: 24px;
  color: var(--tg-ink-secondary);
}
.tg-center-empty__icon { font-size: 40px; margin-bottom: 8px; }
.tg-center-empty h3 { margin: 0 0 4px; color: var(--tg-ink); }
.tg-center-empty p { margin: 0; font-size: 13px; max-width: 320px; }

.tg-chat-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  background: var(--tg-surface);
  border-bottom: 1px solid var(--tg-border);
}
.tg-chat-header__left,
.tg-chat-header__right { display: flex; align-items: center; gap: 10px; min-width: 0; }
.tg-mobile-back {
  display: none;
  border: 0;
  background: var(--tg-surface-muted);
  color: var(--tg-ink);
  width: 32px;
  height: 32px;
  border-radius: 9px;
  font-size: 16px;
  cursor: pointer;
}
.tg-chat-header__info { display: flex; flex-direction: column; min-width: 0; cursor: pointer; }
.tg-chat-header__info strong {
  font-size: 14px; font-weight: 700; color: var(--tg-ink);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.tg-chat-status { font-size: 12px; color: var(--tg-ink-secondary); }
.tg-status-online { color: #10b981; font-weight: 600; }
.tg-presence-pill {
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.16);
  color: #b45309;
  font-size: 11px;
  font-weight: 700;
}

.tg-inchat-search {
  display: flex;
  gap: 6px;
  padding: 8px 14px;
  background: var(--tg-surface);
  border-bottom: 1px solid var(--tg-border);
}
.tg-inchat-search input {
  flex: 1;
  padding: 6px 10px;
  border-radius: 9px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface-muted);
  color: var(--tg-ink);
  font-size: 12px;
}
.tg-inchat-results {
  max-height: 140px;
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
  padding: 7px 14px;
  border: 0;
  border-bottom: 1px solid var(--tg-border);
  background: transparent;
  color: var(--tg-ink);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.tg-inchat-results button:hover { background: var(--tg-surface-hover); }

.tg-feed {
  flex: 1;
  overflow-y: auto;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tg-load-older { text-align: center; margin-bottom: 6px; }
.tg-load-older button {
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface);
  color: var(--tg-ink-secondary);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.tg-msg-row { display: flex; justify-content: flex-start; }
.tg-msg-row--out { justify-content: flex-end; }
.tg-msg-row--highlight .tg-bubble { box-shadow: 0 0 0 3px #f59e0b; }

.tg-bubble {
  position: relative;
  max-width: min(74%, 520px);
  padding: 9px 12px 6px;
  border-radius: 16px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  word-break: break-word;
}
.tg-bubble--in {
  background: var(--tg-bubble-in);
  border: 1px solid var(--tg-bubble-in-border);
  color: var(--tg-ink);
  border-bottom-left-radius: 5px;
}
.tg-bubble--out {
  background: var(--tg-bubble-out);
  color: var(--tg-bubble-out-text);
  border-bottom-right-radius: 5px;
}
.tg-reply-quote {
  border: 0;
  border-left: 3px solid var(--tg-primary-solid);
  background: rgba(24, 93, 255, 0.08);
  color: inherit;
  border-radius: 6px;
  padding: 4px 8px;
  font-size: 11px;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tg-bubble--out .tg-reply-quote {
  border-left-color: #fff;
  background: rgba(255, 255, 255, 0.18);
}
.tg-msg-photo {
  max-width: 280px;
  max-height: 280px;
  border-radius: 11px;
  object-fit: cover;
  cursor: zoom-in;
}
.tg-msg-sticker { width: 140px; height: 140px; object-fit: contain; }
.tg-msg-gif { max-width: 240px; max-height: 220px; border-radius: 11px; }
.tg-msg-doc {
  font-size: 12px;
  font-weight: 600;
  color: inherit;
  text-decoration: underline;
}
.tg-msg-text {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.45;
  white-space: pre-wrap;
}
.tg-reactions { display: flex; flex-wrap: wrap; gap: 4px; }
.tg-reaction-pill {
  border: 1px solid rgba(128, 128, 128, 0.25);
  background: rgba(255, 255, 255, 0.18);
  color: inherit;
  border-radius: 999px;
  padding: 2px 7px;
  font-size: 11px;
  cursor: pointer;
}
.tg-reaction-pill.chosen { border-color: var(--tg-primary-solid); font-weight: 700; }
.tg-msg-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 5px;
  font-size: 10px;
  opacity: 0.78;
}
.tg-check { font-weight: 700; letter-spacing: -1px; }
.tg-msg-actions {
  display: none;
  position: absolute;
  top: -26px;
  right: 6px;
  background: var(--tg-surface);
  border: 1px solid var(--tg-border);
  border-radius: 9px;
  padding: 2px 4px;
  gap: 2px;
  box-shadow: 0 6px 16px rgba(8, 27, 75, 0.14);
}
.tg-bubble:hover .tg-msg-actions { display: flex; }
.tg-msg-actions button {
  border: 0;
  background: transparent;
  color: var(--tg-ink);
  font-size: 12px;
  padding: 2px 5px;
  border-radius: 6px;
  cursor: pointer;
}
.tg-msg-actions button:hover { background: var(--tg-surface-hover); }

/* Поле ввода */
.tg-composer-wrap {
  position: relative;
  background: var(--tg-surface);
  border-top: 1px solid var(--tg-border);
}
.tg-slash-menu {
  position: absolute;
  left: 14px;
  right: 14px;
  bottom: 100%;
  background: var(--tg-surface);
  border: 1px solid var(--tg-border-strong);
  border-radius: 12px;
  box-shadow: 0 -10px 28px rgba(8, 27, 75, 0.14);
  overflow: hidden;
  z-index: 20;
}
.tg-slash-menu button {
  width: 100%;
  display: flex;
  gap: 10px;
  padding: 8px 12px;
  border: 0;
  border-bottom: 1px solid var(--tg-border);
  background: transparent;
  color: var(--tg-ink);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.tg-slash-menu button:hover { background: var(--tg-primary-soft); }
.tg-slash-menu span { color: var(--tg-ink-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.tg-reply-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 14px;
  background: var(--tg-primary-soft);
  border-bottom: 1px solid var(--tg-border);
  font-size: 12px;
}
.tg-reply-bar p { margin: 2px 0 0; color: var(--tg-ink-secondary); font-size: 11px; }
.tg-reply-bar button { border: 0; background: transparent; cursor: pointer; color: var(--tg-ink-muted); }

.tg-photo-preview {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  background: var(--tg-surface-muted);
  border-bottom: 1px solid var(--tg-border);
  font-size: 12px;
}
.tg-photo-preview img { width: 44px; height: 44px; border-radius: 8px; object-fit: cover; }
.tg-photo-preview button { margin-left: auto; border: 0; background: transparent; cursor: pointer; }

.tg-picker {
  padding: 10px 14px;
  border-bottom: 1px solid var(--tg-border);
  background: var(--tg-surface-muted);
}
.tg-picker__tabs { display: flex; gap: 6px; margin-bottom: 8px; }
.tg-picker__tabs button {
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid var(--tg-border);
  background: var(--tg-surface);
  color: var(--tg-ink-secondary);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.tg-picker__tabs button.active { background: var(--tg-primary); color: #fff; border-color: transparent; }
.tg-picker__emojis { display: flex; flex-wrap: wrap; gap: 4px; }
.tg-picker__emojis button {
  border: 0; background: transparent; font-size: 20px; padding: 3px 5px; border-radius: 7px; cursor: pointer;
}
.tg-picker__emojis button:hover { background: var(--tg-surface-hover); }
.tg-picker__docs { max-height: 140px; overflow-y: auto; }
.tg-picker__set-title { font-size: 11px; font-weight: 700; color: var(--tg-ink-muted); margin: 4px 0; }
.tg-picker__set-grid { display: flex; flex-wrap: wrap; gap: 5px; }
.tg-picker__sticker-btn {
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--tg-border);
  background: var(--tg-surface);
  font-size: 16px;
  cursor: pointer;
}
.tg-picker__empty { margin: 4px 0; font-size: 12px; color: var(--tg-ink-muted); }

.tg-composer {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  padding: 10px 14px;
}
.tg-input {
  flex: 1;
  min-height: 36px;
  max-height: 110px;
  resize: none;
  padding: 8px 12px;
  border-radius: 12px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface-muted);
  color: var(--tg-ink);
  font-size: 13.5px;
  line-height: 1.35;
}
.tg-send-btn {
  width: 36px;
  height: 36px;
  border-radius: 11px;
  border: 0;
  background: var(--tg-primary);
  color: #fff;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
  flex-shrink: 0;
}
.tg-send-btn:disabled { opacity: 0.5; }
.tg-voice-rec {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  border-radius: 12px;
  background: rgba(239, 68, 68, 0.1);
  color: #dc2626;
  font-size: 13px;
}
.tg-rec-dot {
  width: 9px; height: 9px; border-radius: 999px; background: #ef4444;
  animation: tg-pulse 1s infinite;
}
@keyframes tg-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
.tg-mini-btn {
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid var(--tg-border);
  background: var(--tg-surface);
  color: var(--tg-ink);
  font-size: 12px;
  cursor: pointer;
}
.tg-lightbox {
  position: fixed;
  inset: 0;
  z-index: 150;
  background: rgba(0, 0, 0, 0.82);
  display: grid;
  place-items: center;
  padding: 20px;
  cursor: zoom-out;
}
.tg-lightbox img { max-width: 92vw; max-height: 90vh; border-radius: 12px; }

@media (max-width: 768px) {
  .tg-mobile-hidden { display: none !important; }
  .tg-mobile-back { display: grid; place-items: center; }
  .tg-bubble { max-width: 88%; }
  .tg-brand strong { display: none; }
}
</style>

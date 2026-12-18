<template>
  <div class="crm-bad-weather-page">
    <div v-if="loading" class="bw-loading">Загрузка настроек...</div>
    <div v-else class="bw-stack">
      <!-- Карточка статуса и быстрого переключателя -->
      <section class="bw-card bw-status-card" :class="{ 'bw-status-card--active': enabled }">
        <div class="bw-status-header">
          <div>
            <div class="bw-status-kicker">
              <span class="bw-dot" :class="{ 'bw-dot--on': enabled }"></span>
              <span>{{ enabled ? 'Режим активен' : 'Режим выключен' }}</span>
            </div>
            <h2 class="bw-title">Плохая погода</h2>
            <p class="bw-desc">
              При включении все новые розничные заказы получают скидку автоматически,
              активные невыданные заказы пересчитываются с уведомлением в Telegram,
              а в мини-приложении показывается экран акции.
            </p>
          </div>
          <button
            type="button"
            class="bw-toggle-btn"
            :class="{ 'bw-toggle-btn--on': enabled }"
            :disabled="toggling"
            data-test="bad-weather-settings-toggle"
            @click="onToggleClick"
          >
            <span class="bw-toggle-track" aria-hidden="true">
              <span class="bw-toggle-thumb"></span>
            </span>
            <span class="bw-toggle-label">
              {{ toggling ? 'Применяем…' : (enabled ? 'Включена' : 'Выключена') }}
            </span>
          </button>
        </div>

        <div class="bw-status-meta">
          <span v-if="!enabled && preview.eligible_count > 0">
            Сейчас подходит <strong>{{ preview.eligible_count }}</strong> активных заказов
            (общая скидка ≈ <strong>−{{ formatByn(preview.total_discount_byn) }} BYN</strong>) —
            они пересчитаются и получат уведомление при включении.
          </span>
          <span v-else-if="!enabled">
            Подходящих активных заказов для пересчёта сейчас нет — скидка начнёт действовать на все новые заказы.
          </span>
          <span v-else>
            Скидка действует на все новые розничные заказы (доставка и самовывоз, наличные и карта) и суммируется с кэшбэком и ручными скидками.
          </span>
        </div>

        <div v-if="lastToggleReport" class="bw-report-banner" role="status">
          {{ lastToggleReport }}
        </div>
      </section>

      <!-- Ступени скидок -->
      <section class="bw-card">
        <div class="bw-section-head">
          <div>
            <h3 class="bw-section-title">Ступени скидки от суммы заказа</h3>
            <p class="bw-section-hint">
              Порог считается по сумме товаров заказа (до списания кэшбэка). Изменения сразу обновляют промо-экран в мини-приложении.
            </p>
          </div>
          <button type="button" class="bw-btn-secondary" @click="addTier">
            + Добавить ступень
          </button>
        </div>

        <div class="bw-tiers-list">
          <div
            v-for="(tier, idx) in tiers"
            :key="idx"
            class="bw-tier-row"
            :data-test="`bad-weather-tier-${idx}`"
          >
            <div class="bw-tier-badge">Ступень {{ idx + 1 }}</div>
            <div class="bw-tier-fields">
              <label class="bw-field">
                <span>От суммы заказа, BYN</span>
                <input
                  v-model.number="tier.min_order_byn"
                  type="number"
                  min="0"
                  step="1"
                  class="bw-input"
                />
              </label>
              <label class="bw-field">
                <span>Скидка, BYN</span>
                <input
                  v-model.number="tier.discount_byn"
                  type="number"
                  min="0.5"
                  step="0.5"
                  class="bw-input"
                />
              </label>
            </div>
            <button
              type="button"
              class="bw-btn-danger-ghost"
              :disabled="tiers.length <= 1"
              @click="removeTier(idx)"
            >
              Удалить
            </button>
          </div>
        </div>
      </section>

      <!-- Настройки промо-экрана -->
      <section class="bw-card">
        <div class="bw-section-head">
          <div>
            <h3 class="bw-section-title">Экран акции в мини-приложении</h3>
            <p class="bw-section-hint">
              Показывается сразу после заставки при каждом открытии мини-приложения по любой ссылке, пока тумблер включён.
            </p>
          </div>
        </div>

        <div class="bw-grid-2">
          <label class="bw-field">
            <span>Заголовок экрана</span>
            <input v-model="screenTitle" type="text" class="bw-input" placeholder="Сегодня плохая погода" />
          </label>
          <label class="bw-field">
            <span>Таймер до активации кнопки, сек</span>
            <input v-model.number="readSeconds" type="number" min="0" max="30" step="1" class="bw-input" />
            <small class="bw-hint">0 — кнопка активна сразу, по умолчанию 6 сек.</small>
          </label>
        </div>

        <label class="bw-field bw-field--mt">
          <span>Подзаголовок</span>
          <input
            v-model="screenSubtitle"
            type="text"
            class="bw-input"
            placeholder="Чуть поднимем вам настроение: скидки на заказы с доставкой и самовывозом."
          />
        </label>

        <!-- Мини-превью блока ступеней -->
        <div class="bw-screen-preview">
          <div class="bw-screen-preview-title">{{ screenTitle || 'Сегодня плохая погода' }}</div>
          <div class="bw-screen-preview-sub">
            {{ screenSubtitle || 'Чуть поднимем вам настроение: скидки на заказы с доставкой и самовывозом.' }}
          </div>
          <ul class="bw-screen-preview-offers">
            <li v-for="(tier, idx) in sortedPreviewTiers" :key="idx">
              <span class="bw-offer-threshold">Заказ от {{ formatByn(tier.min_order_byn) }} BYN</span>
              <strong class="bw-offer-discount">−{{ formatByn(tier.discount_byn) }} BYN</strong>
            </li>
          </ul>
        </div>
      </section>

      <!-- Telegram-уведомление для уже собранных/активных заказов -->
      <section class="bw-card">
        <div class="bw-section-head">
          <div>
            <h3 class="bw-section-title">Сообщение клиентам при пересчёте заказов</h3>
            <p class="bw-section-hint">
              Отправляется в Telegram клиентам, чьи активные заказы («Новый» или «Собран») были пересчитаны при включении тумблера в середине дня. Поддерживаются HTML-теги и анимированные эмодзи Telegram Premium.
            </p>
          </div>
        </div>

        <div class="bw-vars-bar">
          <span class="bw-vars-label">Переменные:</span>
          <button
            v-for="v in templateVars"
            :key="v.token"
            type="button"
            class="bw-var-chip"
            :title="v.hint"
            @click="insertToken(v.token)"
          >
            {{ v.token }}
          </button>
          <button
            type="button"
            class="bw-var-chip bw-var-chip--emoji"
            @click="toggleEmojiPicker"
          >
            ✨ Premium эмодзи
          </button>
        </div>

        <div v-if="emojiPickerOpen" class="bw-emoji-picker">
          <div class="bw-emoji-picker-head">
            <input
              v-model="emojiSearch"
              type="text"
              class="bw-input bw-input--sm"
              placeholder="Поиск по названию или символу…"
            />
            <button type="button" class="bw-btn-secondary bw-btn-sm" @click="loadCustomEmojis(true)">
              Обновить
            </button>
          </div>
          <div v-if="loadingEmojis" class="bw-emoji-empty">Загрузка эмодзи…</div>
          <div v-else-if="filteredEmojis.length === 0" class="bw-emoji-empty">
            Кастомные эмодзи не найдены. Вы также можете вставить тег вручную:
            <code>&lt;tg-emoji emoji-id="ID"&gt;🌧&lt;/tg-emoji&gt;</code>
          </div>
          <div v-else class="bw-emoji-grid">
            <button
              v-for="item in filteredEmojis"
              :key="item.custom_emoji_id"
              type="button"
              class="bw-emoji-item"
              :title="item.title || item.emoji || item.custom_emoji_id"
              @click="insertCustomEmoji(item)"
            >
              <img
                :src="`/api/admin/crm/bot/custom-emoji-thumb/${encodeURIComponent(item.custom_emoji_id)}`"
                :alt="item.emoji || '✨'"
                class="bw-emoji-img"
                loading="lazy"
                @error="(e) => ((e.target as HTMLImageElement).style.display = 'none')"
              />
              <span class="bw-emoji-fallback">{{ item.emoji || '✨' }}</span>
            </button>
          </div>
        </div>

        <textarea
          ref="messageTextareaRef"
          v-model="notificationMessage"
          rows="5"
          class="bw-textarea"
          placeholder="Привет! Сегодня плохая погода — дарим скидку −{discount} BYN на заказ №{order_number}..."
        ></textarea>

        <div class="bw-msg-preview">
          <div class="bw-msg-preview-label">Предпросмотр сообщения (пример заказа №1042 на 85 BYN)</div>
          <div class="bw-msg-preview-bubble" v-html="renderedMessagePreview"></div>
        </div>
      </section>

      <!-- История в Telegram-канал -->
      <section class="bw-card" data-test="bad-weather-story-section">
        <div class="bw-section-head">
          <div>
            <h3 class="bw-section-title">История в Telegram-канал (Stories)</h3>
            <p class="bw-section-hint">
              При включении тумблера «Плохая погода» привязанный юзер-бот автоматически выложит историю от имени выбранного канала.
            </p>
          </div>
          <label class="bw-inline-switch">
            <input v-model="story.enabled" type="checkbox" data-test="bad-weather-story-enabled" />
            <span>{{ story.enabled ? 'Автопубликация включена' : 'Выключено' }}</span>
          </label>
        </div>

        <div class="bw-story-layout">
          <div class="bw-story-controls">
            <!-- Выбор канала -->
            <div class="bw-field">
              <span>Telegram-канал</span>
              <div class="bw-channel-row">
                <select
                  v-if="storyChannels.length > 0"
                  v-model="selectedChannelFromList"
                  class="bw-input"
                  @change="onSelectChannelFromList"
                >
                  <option value="">— Выбрать из каналов юзер-бота —</option>
                  <option
                    v-for="ch in storyChannels"
                    :key="ch.id"
                    :value="ch.username || ch.id"
                  >
                    {{ ch.title }}{{ ch.username ? ` (${ch.username})` : '' }}
                  </option>
                </select>
                <button
                  type="button"
                  class="bw-btn-secondary bw-btn-sm"
                  :disabled="loadingChannels"
                  @click="loadStoryChannels"
                >
                  {{ loadingChannels ? 'Загрузка…' : 'Обновить каналы' }}
                </button>
              </div>
              <div class="bw-channel-row bw-channel-row--mt">
                <input
                  v-model="story.channel"
                  type="text"
                  class="bw-input"
                  placeholder="@username или -1001234567890"
                  data-test="bad-weather-story-channel"
                />
                <button
                  type="button"
                  class="bw-btn-secondary bw-btn-sm"
                  :disabled="checkingChannel || !story.channel.trim()"
                  @click="checkStoryChannel"
                >
                  {{ checkingChannel ? 'Проверка…' : 'Проверить доступ' }}
                </button>
              </div>
              <div v-if="channelCheckStatus" class="bw-check-pill" :class="channelCheckStatus.ok ? 'bw-check-pill--ok' : 'bw-check-pill--err'">
                {{ channelCheckStatus.text }}
              </div>
            </div>

            <!-- Загрузка картинки -->
            <div class="bw-field">
              <span>Картинка истории (рекомендуется 9:16, 1080×1920)</span>
              <div class="bw-upload-row">
                <label class="bw-upload-btn">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    class="bw-hidden-file"
                    :disabled="uploadingStoryImage"
                    @change="onStoryImageSelected"
                  />
                  <span>{{ uploadingStoryImage ? 'Загрузка…' : (story.image ? 'Заменить картинку' : 'Загрузить картинку') }}</span>
                </label>
                <button
                  v-if="story.image"
                  type="button"
                  class="bw-btn-danger-ghost"
                  @click="story.image = ''"
                >
                  Удалить
                </button>
              </div>
              <span v-if="storyUploadError" class="bw-error-text">{{ storyUploadError }}</span>
            </div>

            <!-- Срок жизни -->
            <div class="bw-field">
              <span>Срок жизни истории</span>
              <div class="bw-period-pills">
                <button
                  v-for="h in [6, 12, 24, 48]"
                  :key="h"
                  type="button"
                  class="bw-period-pill"
                  :class="{ 'bw-period-pill--active': story.period_hours === h }"
                  @click="story.period_hours = h"
                >
                  {{ h }} ч
                </button>
              </div>
            </div>

            <!-- Кликабельная ссылка -->
            <div class="bw-field">
              <span>Кликабельная ссылка на истории (мини-приложение)</span>
              <div class="bw-channel-row">
                <input
                  v-model="story.link_url"
                  type="url"
                  class="bw-input"
                  placeholder="https://t.me/your_bot/app"
                />
                <button
                  v-if="defaultMiniAppUrl"
                  type="button"
                  class="bw-btn-secondary bw-btn-sm"
                  @click="story.link_url = defaultMiniAppUrl"
                >
                  Подставить мини-апп
                </button>
              </div>
              <small class="bw-hint">Если уровень бустов канала не позволяет стикер-ссылку, история выйдет без него (ссылку можно продублировать в подписи через {app_link}).</small>
            </div>

            <!-- Подпись к истории -->
            <div class="bw-field">
              <span>Подпись под историей</span>
              <div class="bw-vars-bar">
                <button type="button" class="bw-var-chip" @click="insertStoryToken('{tiers}')">{tiers}</button>
                <button type="button" class="bw-var-chip" @click="insertStoryToken('{app_link}')">{app_link}</button>
                <button type="button" class="bw-var-chip bw-var-chip--emoji" @click="toggleStoryEmojiPicker">
                  ✨ Premium эмодзи
                </button>
              </div>
              <div v-if="storyEmojiPickerOpen" class="bw-emoji-picker">
                <div class="bw-emoji-picker-head">
                  <input v-model="emojiSearch" type="text" class="bw-input bw-input--sm" placeholder="Поиск эмодзи…" />
                  <button type="button" class="bw-btn-secondary bw-btn-sm" @click="loadCustomEmojis(true)">Обновить</button>
                </div>
                <div v-if="loadingEmojis" class="bw-emoji-empty">Загрузка эмодзи…</div>
                <div v-else-if="filteredEmojis.length === 0" class="bw-emoji-empty">
                  Нет кастомных эмодзи. Можно вставить вручную: <code>&lt;tg-emoji emoji-id="ID"&gt;🌧&lt;/tg-emoji&gt;</code>
                </div>
                <div v-else class="bw-emoji-grid">
                  <button
                    v-for="item in filteredEmojis"
                    :key="item.custom_emoji_id"
                    type="button"
                    class="bw-emoji-item"
                    :title="item.title || item.emoji || item.custom_emoji_id"
                    @click="insertStoryCustomEmoji(item)"
                  >
                    <img
                      :src="`/api/admin/crm/bot/custom-emoji-thumb/${encodeURIComponent(item.custom_emoji_id)}`"
                      :alt="item.emoji || '✨'"
                      class="bw-emoji-img"
                      loading="lazy"
                      @error="(e) => ((e.target as HTMLImageElement).style.display = 'none')"
                    />
                    <span class="bw-emoji-fallback">{{ item.emoji || '✨' }}</span>
                  </button>
                </div>
              </div>
              <textarea
                ref="storyCaptionRef"
                v-model="story.caption"
                rows="4"
                class="bw-textarea"
                placeholder="🌧 Сегодня плохая погода — скидки на все заказы!&#10;{tiers}"
              ></textarea>
            </div>

            <!-- Автоудаление и тестовая публикация -->
            <label class="bw-checkbox-row">
              <input v-model="story.delete_on_disable" type="checkbox" />
              <span>Удалять опубликованную историю из канала при выключении тумблера «Плохая погода»</span>
            </label>

            <div class="bw-story-actions-row">
              <button
                type="button"
                class="bw-btn-secondary"
                :disabled="publishingStory || !story.channel.trim() || !story.image"
                data-test="bad-weather-story-publish-now"
                @click="publishStoryNow"
              >
                {{ publishingStory ? 'Публикуем…' : 'Опубликовать сейчас (тест)' }}
              </button>
              <span v-if="story.last_story_id" class="bw-hint">
                Последняя история #{{ story.last_story_id }}
                <template v-if="story.last_story_posted_at">
                  · {{ formatShortDateTime(story.last_story_posted_at) }}
                </template>
              </span>
            </div>
            <div v-if="storyActionFeedback" class="bw-check-pill" :class="storyActionFeedback.ok ? 'bw-check-pill--ok' : 'bw-check-pill--err'">
              {{ storyActionFeedback.text }}
            </div>
          </div>

          <!-- Реалистичное превью 9:16 в стиле Telegram Story -->
          <div class="bw-story-preview-col">
            <div class="bw-story-phone" aria-label="Предпросмотр истории Telegram 9:16">
              <div class="bw-story-progress"><span></span></div>
              <div class="bw-story-header">
                <div class="bw-story-avatar">{{ storyChannelInitial }}</div>
                <div class="bw-story-meta">
                  <strong>{{ story.channel_title || story.channel || 'Ваш Telegram-канал' }}</strong>
                  <span>только что · {{ story.period_hours }} ч</span>
                </div>
              </div>

              <img
                v-if="story.image"
                :src="story.image"
                alt="Предпросмотр истории"
                class="bw-story-bg"
              />
              <div v-else class="bw-story-empty-bg">
                <span>9:16</span>
                <small>Загрузите картинку истории</small>
              </div>

              <div v-if="story.link_url" class="bw-story-link-sticker">
                <span class="bw-story-link-icon">🔗</span>
                <span>{{ story.link_label || 'Открыть магазин' }}</span>
              </div>

              <div v-if="renderedStoryCaptionPreview" class="bw-story-caption-overlay">
                <div class="bw-story-caption-text" v-html="renderedStoryCaptionPreview"></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Кнопка сохранения -->
      <div class="bw-footer-actions">
        <span v-if="saveError" class="bw-error-text">{{ saveError }}</span>
        <span v-else-if="saveSuccess" class="bw-success-text">{{ saveSuccess }}</span>
        <button
          type="button"
          class="bw-btn-primary"
          :disabled="saving"
          data-test="bad-weather-save"
          @click="saveSettings"
        >
          {{ saving ? 'Сохранение…' : 'Сохранить настройки' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { $fetch } from '@/utils/http'

interface BadWeatherTier {
  min_order_byn: number
  discount_byn: number
}

interface CustomEmojiItem {
  custom_emoji_id: string
  emoji?: string
  title?: string
}

const loading = ref(true)
const saving = ref(false)
const toggling = ref(false)
const saveError = ref('')
const saveSuccess = ref('')
const lastToggleReport = ref('')

const enabled = ref(false)
const tiers = ref<BadWeatherTier[]>([
  { min_order_byn: 75, discount_byn: 5 },
  { min_order_byn: 150, discount_byn: 10 },
])
const screenTitle = ref('Сегодня плохая погода')
const screenSubtitle = ref('Чуть поднимем вам настроение: скидки на заказы с доставкой и самовывозом.')
const readSeconds = ref(6)
const notificationMessage = ref('')
const defaultMiniAppUrl = ref('')
const preview = ref({ active_retail_count: 0, eligible_count: 0, total_discount_byn: 0 })

interface StoryChannelItem {
  id: string
  title: string
  username: string | null
  can_post_stories: boolean
}

const story = ref({
  enabled: false,
  channel: '',
  channel_title: '',
  image: '',
  caption: '',
  link_url: '',
  link_label: 'Открыть магазин',
  period_hours: 24,
  delete_on_disable: true,
  last_story_id: null as number | null,
  last_story_posted_at: null as string | null,
  last_story_expires_at: null as string | null,
})

const storyChannels = ref<StoryChannelItem[]>([])
const selectedChannelFromList = ref('')
const loadingChannels = ref(false)
const checkingChannel = ref(false)
const channelCheckStatus = ref<{ ok: boolean; text: string } | null>(null)
const uploadingStoryImage = ref(false)
const storyUploadError = ref('')
const publishingStory = ref(false)
const storyActionFeedback = ref<{ ok: boolean; text: string } | null>(null)
const storyCaptionRef = ref<HTMLTextAreaElement | null>(null)
const storyEmojiPickerOpen = ref(false)

const messageTextareaRef = ref<HTMLTextAreaElement | null>(null)
const emojiPickerOpen = ref(false)
const loadingEmojis = ref(false)
const emojiSearch = ref('')
const customEmojis = ref<CustomEmojiItem[]>([])
let emojisLoaded = false

const templateVars = [
  { token: '{discount}', hint: 'Сумма скидки в BYN (например, 5)' },
  { token: '{old_total}', hint: 'Старая сумма заказа к оплате' },
  { token: '{new_total}', hint: 'Новая сумма заказа к оплате' },
  { token: '{order_number}', hint: 'Номер заказа' },
  { token: '{tiers}', hint: 'Список всех настроенных ступеней' },
]

function formatByn(value: number): string {
  const n = Math.round(Number(value || 0) * 100) / 100
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')
}

const sortedPreviewTiers = computed(() =>
  [...tiers.value]
    .filter((t) => Number.isFinite(Number(t.min_order_byn)) && Number(t.min_order_byn) >= 0 && Number(t.discount_byn) > 0)
    .sort((a, b) => Number(a.min_order_byn) - Number(b.min_order_byn)),
)

const filteredEmojis = computed(() => {
  const q = emojiSearch.value.trim().toLowerCase()
  if (!q) return customEmojis.value
  return customEmojis.value.filter(
    (item) =>
      String(item.title || '').toLowerCase().includes(q)
      || String(item.emoji || '').toLowerCase().includes(q)
      || String(item.custom_emoji_id || '').includes(q),
  )
})

const renderedMessagePreview = computed(() => {
  const sampleTier = sortedPreviewTiers.value[0] || { min_order_byn: 75, discount_byn: 5 }
  const sampleOld = Math.max(sampleTier.min_order_byn + 10, 85)
  const sampleDiscount = sampleTier.discount_byn
  const sampleNew = Math.max(0, sampleOld - sampleDiscount)
  const tiersText = sortedPreviewTiers.value
    .map((t) => `Заказ от ${formatByn(t.min_order_byn)} BYN — <b>−${formatByn(t.discount_byn)} BYN</b>`)
    .join('\n')

  const raw = (notificationMessage.value || '').trim()
  if (!raw) return '<span style="color:#94a3b8">Текст сообщения не задан</span>'

  const substituted = raw
    .replace(/\{discount\}/g, formatByn(sampleDiscount))
    .replace(/\{old_total\}/g, formatByn(sampleOld))
    .replace(/\{new_total\}/g, formatByn(sampleNew))
    .replace(/\{order_number\}/g, '1042')
    .replace(/\{tiers\}/g, tiersText)

  // Рендерим <tg-emoji> как миниатюру с фолбэком
  const withEmojis = substituted.replace(
    /<tg-emoji\s+emoji-id="([^"]+)"[^>]*>([\s\S]*?)<\/tg-emoji>/gi,
    (_m, id, fallback) =>
      `<span class="bw-inline-tg-emoji" title="Premium emoji ${id}"><img src="/api/admin/crm/bot/custom-emoji-thumb/${encodeURIComponent(id)}" alt="${fallback || '✨'}" onerror="this.style.display='none'" /><span>${fallback || '✨'}</span></span>`,
  )
  return withEmojis.replace(/\n/g, '<br />')
})

const storyChannelInitial = computed(() => {
  const name = (story.value.channel_title || story.value.channel || 'R').replace(/^@/, '').trim()
  return (name[0] || 'R').toUpperCase()
})

const renderedStoryCaptionPreview = computed(() => {
  const raw = (story.value.caption || '').trim()
  if (!raw) return ''
  const tiersText = sortedPreviewTiers.value
    .map((t) => `Заказ от ${formatByn(t.min_order_byn)} BYN — <b>−${formatByn(t.discount_byn)} BYN</b>`)
    .join('\n')
  const appLink = story.value.link_url || defaultMiniAppUrl.value || 'https://t.me/bot/app'
  const substituted = raw
    .replace(/\{tiers\}/g, tiersText)
    .replace(/\{app_link\}/g, appLink)
  const withEmojis = substituted.replace(
    /<tg-emoji\s+emoji-id="([^"]+)"[^>]*>([\s\S]*?)<\/tg-emoji>/gi,
    (_m, id, fallback) =>
      `<span class="bw-inline-tg-emoji" title="Premium emoji ${id}"><img src="/api/admin/crm/bot/custom-emoji-thumb/${encodeURIComponent(id)}" alt="${fallback || '✨'}" onerror="this.style.display='none'" /><span>${fallback || '✨'}</span></span>`,
  )
  return withEmojis.replace(/\n/g, '<br />')
})

function formatShortDateTime(iso: string) {
  try {
    return new Date(iso).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

async function fetchData() {
  loading.value = true
  try {
    const res = await $fetch<any>('/api/admin/crm/bad-weather')
    enabled.value = Boolean(res?.enabled)
    if (Array.isArray(res?.tiers) && res.tiers.length > 0) {
      tiers.value = res.tiers.map((t: any) => ({
        min_order_byn: Number(t.min_order_byn ?? 0),
        discount_byn: Number(t.discount_byn ?? 0),
      }))
    }
    screenTitle.value = String(res?.screen_title || 'Сегодня плохая погода')
    screenSubtitle.value = String(
      res?.screen_subtitle || 'Чуть поднимем вам настроение: скидки на заказы с доставкой и самовывозом.',
    )
    readSeconds.value = Number(res?.read_seconds ?? 6)
    notificationMessage.value = String(res?.notification_message || '')
    defaultMiniAppUrl.value = String(res?.default_mini_app_url || '')
    if (res?.story) {
      story.value = {
        enabled: Boolean(res.story.enabled),
        channel: String(res.story.channel || ''),
        channel_title: String(res.story.channel_title || ''),
        image: String(res.story.image || ''),
        caption: String(res.story.caption || ''),
        link_url: String(res.story.link_url || ''),
        link_label: String(res.story.link_label || 'Открыть магазин'),
        period_hours: Number(res.story.period_hours || 24),
        delete_on_disable: res.story.delete_on_disable !== false,
        last_story_id: res.story.last_story_id ?? null,
        last_story_posted_at: res.story.last_story_posted_at ?? null,
        last_story_expires_at: res.story.last_story_expires_at ?? null,
      }
      selectedChannelFromList.value = story.value.channel
    }
    if (res?.preview) {
      preview.value = res.preview
    }
  } catch (err: any) {
    saveError.value = err?.message || 'Не удалось загрузить настройки'
  } finally {
    loading.value = false
  }
}

function addTier() {
  const last = sortedPreviewTiers.value[sortedPreviewTiers.value.length - 1]
  tiers.value.push({
    min_order_byn: last ? Number(last.min_order_byn) + 50 : 75,
    discount_byn: last ? Number(last.discount_byn) + 5 : 5,
  })
}

function removeTier(idx: number) {
  if (tiers.value.length <= 1) return
  tiers.value.splice(idx, 1)
}

function insertToken(token: string) {
  const el = messageTextareaRef.value
  if (!el) {
    notificationMessage.value += token
    return
  }
  const start = el.selectionStart ?? notificationMessage.value.length
  const end = el.selectionEnd ?? notificationMessage.value.length
  const before = notificationMessage.value.slice(0, start)
  const after = notificationMessage.value.slice(end)
  notificationMessage.value = `${before}${token}${after}`
  nextTick(() => {
    el.focus()
    const pos = start + token.length
    el.setSelectionRange(pos, pos)
  })
}

async function loadCustomEmojis(force = false) {
  if (emojisLoaded && !force) return
  loadingEmojis.value = true
  try {
    const res = await $fetch<any>('/api/admin/crm/bot/custom-emojis')
    const list = Array.isArray(res?.emojis) ? res.emojis : Array.isArray(res) ? res : []
    customEmojis.value = list
    emojisLoaded = true
  } catch {
    customEmojis.value = []
  } finally {
    loadingEmojis.value = false
  }
}

function toggleEmojiPicker() {
  emojiPickerOpen.value = !emojiPickerOpen.value
  if (emojiPickerOpen.value) {
    void loadCustomEmojis()
  }
}

function insertCustomEmoji(item: CustomEmojiItem) {
  const tag = `<tg-emoji emoji-id="${item.custom_emoji_id}">${item.emoji || '✨'}</tg-emoji>`
  insertToken(tag)
}

function insertStoryToken(token: string) {
  const el = storyCaptionRef.value
  if (!el) {
    story.value.caption += token
    return
  }
  const start = el.selectionStart ?? story.value.caption.length
  const end = el.selectionEnd ?? story.value.caption.length
  story.value.caption = `${story.value.caption.slice(0, start)}${token}${story.value.caption.slice(end)}`
  nextTick(() => {
    el.focus()
    const pos = start + token.length
    el.setSelectionRange(pos, pos)
  })
}

function toggleStoryEmojiPicker() {
  storyEmojiPickerOpen.value = !storyEmojiPickerOpen.value
  if (storyEmojiPickerOpen.value) {
    void loadCustomEmojis()
  }
}

function insertStoryCustomEmoji(item: CustomEmojiItem) {
  const tag = `<tg-emoji emoji-id="${item.custom_emoji_id}">${item.emoji || '✨'}</tg-emoji>`
  insertStoryToken(tag)
}

async function loadStoryChannels() {
  loadingChannels.value = true
  channelCheckStatus.value = null
  try {
    const res = await $fetch<any>('/api/admin/crm/bad-weather/story-channels')
    if (res?.ok && Array.isArray(res.channels)) {
      storyChannels.value = res.channels
      if (res.channels.length === 0) {
        channelCheckStatus.value = { ok: false, text: 'Каналы с правами админа не найдены у привязанного юзер-бота.' }
      }
    } else {
      channelCheckStatus.value = {
        ok: false,
        text: `Юзер-бот недоступен или вернул ошибку: ${res?.error || 'нет связи'}`,
      }
    }
  } catch (err: any) {
    channelCheckStatus.value = { ok: false, text: err?.message || 'Не удалось загрузить каналы' }
  } finally {
    loadingChannels.value = false
  }
}

function onSelectChannelFromList() {
  const val = selectedChannelFromList.value
  if (!val) return
  story.value.channel = val
  const found = storyChannels.value.find((c) => (c.username || c.id) === val)
  if (found) story.value.channel_title = found.title
}

async function checkStoryChannel() {
  const ch = story.value.channel.trim()
  if (!ch) return
  checkingChannel.value = true
  channelCheckStatus.value = null
  try {
    const res = await $fetch<any>('/api/admin/crm/bad-weather/story-check', {
      method: 'POST',
      body: { channel: ch },
    })
    if (res?.ok && res.can_send) {
      story.value.channel_title = res.title || story.value.channel_title
      channelCheckStatus.value = {
        ok: true,
        text: `Доступ подтверждён: «${res.title || ch}» может публиковать истории.`,
      }
    } else if (res?.ok && !res.can_send) {
      story.value.channel_title = res.title || story.value.channel_title
      channelCheckStatus.value = {
        ok: false,
        text: `Канал найден («${res.title || ch}»), но публикация историй сейчас недоступна: ${res.reason || 'нет прав или лимит'}.`,
      }
    } else {
      channelCheckStatus.value = {
        ok: false,
        text: `Не удалось проверить канал: ${res?.error || 'ошибка юзер-бота'}`,
      }
    }
  } catch (err: any) {
    channelCheckStatus.value = { ok: false, text: err?.message || 'Ошибка проверки канала' }
  } finally {
    checkingChannel.value = false
  }
}

async function onStoryImageSelected(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  storyUploadError.value = ''
  uploadingStoryImage.value = true
  try {
    const fd = new FormData()
    fd.append('image', file)
    const response = await fetch('/api/admin/crm/bad-weather/story-image', {
      method: 'POST',
      credentials: 'include',
      body: fd,
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data?.url) {
      throw new Error(data?.message || data?.error || 'Ошибка загрузки изображения')
    }
    story.value.image = data.url
  } catch (err: any) {
    storyUploadError.value = err?.message || 'Не удалось загрузить картинку'
  } finally {
    uploadingStoryImage.value = false
  }
}

async function publishStoryNow() {
  if (!window.confirm('Опубликовать историю «Плохая погода» в выбранный Telegram-канал прямо сейчас?')) return
  publishingStory.value = true
  storyActionFeedback.value = null
  try {
    // Сначала сохраняем актуальные настройки, чтобы ушли свежие картинка/подпись/ступени
    await saveSettings()
    const res = await $fetch<any>('/api/admin/crm/bad-weather/story-publish', { method: 'POST' })
    if (res?.story) {
      story.value.last_story_id = res.story.last_story_id ?? null
      story.value.last_story_posted_at = res.story.last_story_posted_at ?? null
      story.value.last_story_expires_at = res.story.last_story_expires_at ?? null
    }
    if (res?.ok) {
      const fallbackNote = res.story_result?.link_area_fallback
        ? ' (стикер-ссылка не поддержана уровнем канала — опубликовано без неё)'
        : ''
      storyActionFeedback.value = {
        ok: true,
        text: `История успешно опубликована в «${res.story_result?.channel_title || story.value.channel}»!${fallbackNote}`,
      }
    } else {
      storyActionFeedback.value = {
        ok: false,
        text: `Не удалось опубликовать историю: ${res?.story_result?.reason || res?.error || 'ошибка'}`,
      }
    }
  } catch (err: any) {
    storyActionFeedback.value = { ok: false, text: err?.message || 'Ошибка публикации истории' }
  } finally {
    publishingStory.value = false
  }
}

async function saveSettings() {
  saveError.value = ''
  saveSuccess.value = ''
  saving.value = true
  try {
    const res = await $fetch<any>('/api/admin/crm/bad-weather', {
      method: 'PUT',
      body: {
        tiers: tiers.value,
        screen_title: screenTitle.value,
        screen_subtitle: screenSubtitle.value,
        read_seconds: readSeconds.value,
        notification_message: notificationMessage.value,
        story: {
          enabled: story.value.enabled,
          channel: story.value.channel,
          channel_title: story.value.channel_title,
          image: story.value.image,
          caption: story.value.caption,
          link_url: story.value.link_url,
          link_label: story.value.link_label,
          period_hours: story.value.period_hours,
          delete_on_disable: story.value.delete_on_disable,
        },
      },
    })
    if (Array.isArray(res?.tiers)) {
      tiers.value = res.tiers
    }
    if (res?.preview) preview.value = res.preview
    saveSuccess.value = 'Настройки сохранены'
    setTimeout(() => {
      if (saveSuccess.value === 'Настройки сохранены') saveSuccess.value = ''
    }, 3500)
  } catch (err: any) {
    saveError.value = err?.data?.message || err?.message || 'Ошибка сохранения'
  } finally {
    saving.value = false
  }
}

async function onToggleClick() {
  const next = !enabled.value
  if (next && preview.value.eligible_count > 0) {
    const confirmed = window.confirm(
      `Включить режим «Плохая погода»?\n\nБудет пересчитано активных заказов: ${preview.value.eligible_count} (на сумму −${formatByn(preview.value.total_discount_byn)} BYN), клиентам автоматически уйдёт уведомление в Telegram.`,
    )
    if (!confirmed) return
  }

  toggling.value = true
  lastToggleReport.value = ''
  saveError.value = ''
  try {
    const res = await $fetch<any>('/api/admin/crm/bad-weather/toggle', {
      method: 'POST',
      body: { enabled: next },
    })
    enabled.value = Boolean(res?.enabled)
    if (res?.preview) preview.value = res.preview
    if (next && res?.applied) {
      const a = res.applied
      lastToggleReport.value =
        a.recalculated_count > 0
          ? `Режим включён. Пересчитано заказов: ${a.recalculated_count} (−${formatByn(a.total_discount_byn)} BYN), отправлено уведомлений: ${a.notified_count}.`
          : 'Режим включён. Новые розничные заказы будут получать скидку автоматически.'
    } else if (!next) {
      lastToggleReport.value = 'Режим выключен. Уже применённые скидки на заказах сохранены.'
    }
  } catch (err: any) {
    saveError.value = err?.data?.message || err?.message || 'Не удалось переключить режим'
  } finally {
    toggling.value = false
  }
}

onMounted(() => {
  void fetchData()
})
</script>

<style scoped>
.crm-bad-weather-page {
  display: grid;
  gap: 16px;
}

.bw-loading {
  padding: 24px;
  color: #64748b;
  font-size: 14px;
}

.bw-stack {
  display: grid;
  gap: 16px;
}

.bw-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 16px;
  padding: 20px;
}

.bw-status-card--active {
  border-color: #fca5a5;
  background: linear-gradient(180deg, #fff5f5 0%, #ffffff 100%);
}

.bw-status-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.bw-status-kicker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
  margin-bottom: 4px;
}

.bw-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #94a3b8;
}

.bw-dot--on {
  background: #e10b0b;
  box-shadow: 0 0 0 3px rgba(225, 11, 11, 0.16);
}

.bw-title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: #0f172a;
}

.bw-desc {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.5;
  color: #475569;
  max-width: 620px;
}

.bw-status-meta {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid #e2e8f0;
  font-size: 13px;
  color: #475569;
}

.bw-report-banner {
  margin-top: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  color: #166534;
  font-size: 13px;
  font-weight: 500;
}

.bw-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  border-radius: 999px;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #334155;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.18s ease;
}

.bw-toggle-btn--on {
  border-color: #e10b0b;
  background: #e10b0b;
  color: #ffffff;
}

.bw-toggle-btn:disabled {
  opacity: 0.6;
  cursor: wait;
}

.bw-toggle-track {
  position: relative;
  width: 34px;
  height: 20px;
  border-radius: 999px;
  background: #cbd5e1;
  transition: background 0.18s ease;
}

.bw-toggle-btn--on .bw-toggle-track {
  background: rgba(255, 255, 255, 0.35);
}

.bw-toggle-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  background: #ffffff;
  transition: transform 0.18s ease;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.2);
}

.bw-toggle-btn--on .bw-toggle-thumb {
  transform: translateX(14px);
}

.bw-section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.bw-section-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
}

.bw-section-hint {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: #64748b;
  line-height: 1.45;
}

.bw-tiers-list {
  display: grid;
  gap: 10px;
}

.bw-tier-row {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 14px;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}

.bw-tier-badge {
  font-size: 12px;
  font-weight: 700;
  color: #475569;
  min-width: 78px;
  align-self: center;
}

.bw-tier-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(130px, 1fr));
  gap: 12px;
  flex: 1;
}

.bw-grid-2 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 14px;
}

.bw-field {
  display: grid;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 600;
  color: #334155;
}

.bw-field--mt {
  margin-top: 12px;
}

.bw-hint {
  font-size: 11.5px;
  font-weight: 400;
  color: #64748b;
}

.bw-input,
.bw-textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  padding: 9px 12px;
  font-size: 14px;
  color: #0f172a;
  background: #ffffff;
  font-family: inherit;
}

.bw-input:focus,
.bw-textarea:focus {
  outline: none;
  border-color: #2563eb;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
}

.bw-input--sm {
  padding: 6px 10px;
  font-size: 13px;
}

.bw-screen-preview {
  margin-top: 16px;
  padding: 16px;
  border-radius: 14px;
  border: 1px dashed #cbd5e1;
  background: #ffffff;
  text-align: center;
}

.bw-screen-preview-title {
  font-size: 18px;
  font-weight: 700;
  color: #242429;
  letter-spacing: -0.03em;
}

.bw-screen-preview-sub {
  margin-top: 4px;
  font-size: 12.5px;
  color: #666670;
}

.bw-screen-preview-offers {
  margin: 14px auto 0;
  padding: 0;
  list-style: none;
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0;
  max-width: 420px;
}

.bw-screen-preview-offers li {
  flex: 1 1 130px;
  display: flex;
  flex-direction: column-reverse;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
}

.bw-screen-preview-offers li + li {
  border-left: 1px solid #eeeef1;
}

.bw-offer-threshold {
  font-size: 12px;
  font-weight: 500;
  color: #585861;
}

.bw-offer-discount {
  font-size: 22px;
  font-weight: 700;
  color: #e10b0b;
  letter-spacing: -0.03em;
}

.bw-vars-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 10px;
}

.bw-vars-label {
  font-size: 12px;
  color: #64748b;
  margin-right: 4px;
}

.bw-var-chip {
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #1e293b;
  border-radius: 8px;
  padding: 4px 9px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.bw-var-chip:hover {
  background: #eff6ff;
  border-color: #93c5fd;
}

.bw-var-chip--emoji {
  background: #fefce8;
  border-color: #fde047;
  color: #854d0e;
}

.bw-emoji-picker {
  margin-bottom: 10px;
  padding: 12px;
  border-radius: 12px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
}

.bw-emoji-picker-head {
  display: flex;
  gap: 8px;
  margin-bottom: 10px;
}

.bw-emoji-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 160px;
  overflow-y: auto;
}

.bw-emoji-item {
  width: 38px;
  height: 38px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  cursor: pointer;
  position: relative;
}

.bw-emoji-item:hover {
  border-color: #3b82f6;
  background: #eff6ff;
}

.bw-emoji-img {
  width: 24px;
  height: 24px;
  object-fit: contain;
}

.bw-emoji-fallback {
  font-size: 16px;
}

.bw-emoji-item img + .bw-emoji-fallback {
  display: none;
}

.bw-emoji-empty {
  font-size: 12.5px;
  color: #64748b;
}

.bw-msg-preview {
  margin-top: 12px;
}

.bw-msg-preview-label {
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
  margin-bottom: 6px;
}

.bw-msg-preview-bubble {
  padding: 12px 14px;
  border-radius: 12px;
  background: #17212b;
  color: #f8fafc;
  font-size: 13.5px;
  line-height: 1.5;
}

.bw-msg-preview-bubble :deep(.bw-inline-tg-emoji) {
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
}

.bw-msg-preview-bubble :deep(.bw-inline-tg-emoji img) {
  width: 18px;
  height: 18px;
  object-fit: contain;
}

.bw-msg-preview-bubble :deep(.bw-inline-tg-emoji img + span) {
  display: none;
}

.bw-footer-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
}

.bw-btn-primary {
  padding: 10px 20px;
  border: 0;
  border-radius: 11px;
  background: #2563eb;
  color: #ffffff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.bw-btn-primary:hover {
  background: #1d4ed8;
}

.bw-btn-primary:disabled {
  opacity: 0.6;
  cursor: wait;
}

.bw-btn-secondary {
  padding: 7px 12px;
  border-radius: 9px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #1e293b;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.bw-btn-sm {
  padding: 6px 10px;
  font-size: 12.5px;
}

.bw-btn-danger-ghost {
  padding: 8px 11px;
  border-radius: 9px;
  border: 1px solid #fecaca;
  background: #ffffff;
  color: #dc2626;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.bw-btn-danger-ghost:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.bw-error-text {
  color: #dc2626;
  font-size: 13px;
  font-weight: 500;
}

.bw-success-text {
  color: #16a34a;
  font-size: 13px;
  font-weight: 600;
}

/* Блок «История в Telegram-канал» */
.bw-inline-switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
  cursor: pointer;
}

.bw-story-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 252px;
  gap: 20px;
  align-items: start;
}

@media (max-width: 860px) {
  .bw-story-layout {
    grid-template-columns: 1fr;
  }
}

.bw-story-controls {
  display: grid;
  gap: 14px;
}

.bw-channel-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.bw-channel-row--mt {
  margin-top: 6px;
}

.bw-upload-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.bw-upload-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 8px 14px;
  border-radius: 10px;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #0f172a;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.bw-upload-btn:hover {
  background: #f1f5f9;
}

.bw-hidden-file {
  display: none;
}

.bw-period-pills {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.bw-period-pill {
  padding: 6px 14px;
  border-radius: 999px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #334155;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.bw-period-pill--active {
  border-color: #2563eb;
  background: #2563eb;
  color: #ffffff;
}

.bw-checkbox-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #334155;
  cursor: pointer;
}

.bw-story-actions-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.bw-check-pill {
  margin-top: 6px;
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 12.5px;
  font-weight: 500;
}

.bw-check-pill--ok {
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  color: #166534;
}

.bw-check-pill--err {
  background: #fef2f2;
  border: 1px solid #fecaca;
  color: #b91c1c;
}

/* Превью 9:16 экрана Telegram Story */
.bw-story-preview-col {
  display: flex;
  justify-content: center;
}

.bw-story-phone {
  position: relative;
  width: 248px;
  aspect-ratio: 9 / 16;
  border-radius: 26px;
  overflow: hidden;
  background: #0f172a;
  box-shadow: 0 14px 36px -12px rgba(15, 23, 42, 0.45);
  border: 3px solid #1e293b;
  color: #ffffff;
  display: flex;
  flex-direction: column;
}

.bw-story-progress {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 10px;
  z-index: 3;
  height: 2.5px;
  border-radius: 99px;
  background: rgba(255, 255, 255, 0.35);
  overflow: hidden;
}

.bw-story-progress span {
  display: block;
  width: 45%;
  height: 100%;
  background: #ffffff;
}

.bw-story-header {
  position: absolute;
  top: 19px;
  left: 11px;
  right: 11px;
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 8px;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.55);
}

.bw-story-avatar {
  width: 28px;
  height: 28px;
  border-radius: 999px;
  background: linear-gradient(135deg, #e10b0b, #ff5e5e);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 700;
  flex-shrink: 0;
}

.bw-story-meta {
  display: grid;
  line-height: 1.2;
  min-width: 0;
}

.bw-story-meta strong {
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bw-story-meta span {
  font-size: 10px;
  opacity: 0.85;
}

.bw-story-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.bw-story-empty-bg {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: rgba(255, 255, 255, 0.55);
  background: radial-gradient(circle at 50% 35%, #1e293b 0%, #0f172a 100%);
}

.bw-story-empty-bg span {
  font-size: 22px;
  font-weight: 800;
  letter-spacing: 0.04em;
}

.bw-story-empty-bg small {
  font-size: 11.5px;
}

.bw-story-link-sticker {
  position: absolute;
  left: 50%;
  bottom: 92px;
  transform: translateX(-50%);
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.92);
  color: #0f172a;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
}

.bw-story-caption-overlay {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 3;
  padding: 28px 12px 14px;
  background: linear-gradient(180deg, transparent 0%, rgba(0, 0, 0, 0.72) 45%, rgba(0, 0, 0, 0.88) 100%);
}

.bw-story-caption-text {
  font-size: 11.5px;
  line-height: 1.4;
  color: #ffffff;
  max-height: 92px;
  overflow-y: auto;
}

.bw-story-caption-text :deep(.bw-inline-tg-emoji) {
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
}

.bw-story-caption-text :deep(.bw-inline-tg-emoji img) {
  width: 15px;
  height: 15px;
  object-fit: contain;
}

.bw-story-caption-text :deep(.bw-inline-tg-emoji img + span) {
  display: none;
}
</style>

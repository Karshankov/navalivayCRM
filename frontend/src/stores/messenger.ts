import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { useAdminStore } from '@/stores/admin';

export interface MessengerAccount {
  id: string;
  label: string;
  telegram_user_id: string | null;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  avatar_path: string | null;
  status: 'connected' | 'connecting' | 'disconnected' | 'session_dead' | 'flood_wait';
  connected: boolean;
  last_error: string | null;
  is_default: boolean;
  has_proxy?: boolean;
  proxy_summary?: string | null;
  unread_total: number;
}

export interface ChatTag {
  id: string;
  name: string;
  color: string;
}

export interface ChatViewer {
  staffKey: string;
  name: string;
  color: string;
  typing: boolean;
}

export interface IncomingChatToast {
  id: string;
  accountId: string;
  peerId: string;
  title: string;
  text: string;
  mediaType: string | null;
  orderNumber: number | null;
  createdAt: number;
}

export interface MessengerDialog {
  account_id: string;
  peer_id: string;
  customer_id: string | null;
  title: string;
  username: string | null;
  has_avatar: boolean;
  has_photo?: boolean;
  unread_count: number;
  is_pinned: boolean;
  is_archived: boolean;
  is_muted?: boolean;
  is_tg_blocked?: boolean;
  pinned_msg_id?: number | null;
  pinned_msg_text?: string | null;
  folder_ids: number[];
  last_message_id: number | null;
  last_message_text: string;
  last_message_media_type: string | null;
  last_message_out: boolean;
  last_message_at: string | null;
  last_read_inbox_max_id: number;
  last_read_outbox_max_id: number;
  online_status: string;
  last_seen_at: string | null;
  active_orders_count: number;
  active_delivery_count: number;
  active_order_number: number | null;
  customer_total_orders: number;
  tags: ChatTag[];
  viewers: ChatViewer[];
}

export interface MessengerMessage {
  id?: number;
  account_id: string;
  peer_id: string;
  telegram_msg_id: number;
  direction: 'in' | 'out';
  sender_id: string | null;
  text: string;
  entities: Array<{ type: string; offset: number; length: number; url?: string; documentId?: string }>;
  reply_to_msg_id: number | null;
  media_type: 'photo' | 'video' | 'voice' | 'sticker' | 'gif' | 'video_note' | 'document' | null;
  media_meta: Record<string, any> | null;
  reactions: Array<{ emoticon: string | null; documentId: string | null; count: number; chosen: boolean }>;
  is_edited: boolean;
  is_deleted: boolean;
  sent_by_employee_id: string | null;
  created_at: string;
  local_preview_url?: string;
  send_state?: 'sending' | 'error';
  retry_payload?: { text: string; replyToMsgId: number | null; parseMode: 'plain' | 'html' };
}

export interface MessengerFolder {
  folder_id: number;
  title: string;
  emoticon: string | null;
}

export interface TelegramQuickReply {
  id: number;
  name: string;
  count: number;
  topMessage: number;
  text: string;
}

export interface CrmQuickReply {
  id: string;
  title: string;
  shortcut: string | null;
  description?: string | null;
  body: string;
  category: string;
}

export interface MessengerCustomerContext {
  matched: boolean;
  peer?: { peer_id: string; title: string; username: string | null; phone: string | null };
  customer?: {
    id: string;
    first_name: string | null;
    last_name: string | null;
    telegram_id: string | null;
    telegram_username: string | null;
    phone: string | null;
    client_number: number | null;
    orders_count: number;
    pos_sales_count?: number;
    purchases_count?: number;
    cancelled_orders_count?: number;
    orders_spent_byn?: number;
    pos_sales_spent_byn?: number;
    total_spent_byn: number;
    avg_check_byn?: number;
    last_purchase_at?: string | null;
    discount_blocked_until: string | null;
  };
  cashback?: {
    level: number;
    rate: number;
    balance_byn: number;
    lifetime_spent_byn: number;
    frozen: boolean;
  } | null;
  active_block?: { id: string; reason?: string; block_until?: string | null } | null;
  is_tg_blocked?: boolean;
  invite_ban?: { id: string; reason?: string | null; created_at?: string | null } | null;
  discount_block?: { blocked: boolean; until?: string | null; comment?: string | null } | null;
  card_payment_blocked?: boolean;
  referrals?: Array<{
    id: string;
    first_name: string | null;
    last_name: string | null;
    telegram_username: string | null;
    created_at: string;
    orders_count: number;
  }>;
  referrals_count?: number;
  active_orders?: Array<{
    id: string;
    order_number: number;
    status: string;
    delivery_type: string;
    delivery_address: string | null;
    final_amount: number;
    payment_type: string | null;
    created_at: string;
  }>;
  recent_orders?: Array<{
    id: string;
    order_number: number;
    status: string;
    delivery_type: string;
    final_amount: number;
    created_at: string;
  }>;
  tags: ChatTag[];
}

const THEME_STORAGE_KEY = 'navalivay_crm_chat_theme';
const SOUND_STORAGE_KEY = 'navalivay_messenger_sound';
const QUICK_SEND_MODE_KEY = 'navalivay_messenger_quick_send_mode';
const DND_STORAGE_KEY = 'navalivay_messenger_dnd_until';
const REMINDER_STORAGE_KEY = 'navalivay_messenger_unread_reminder';
const DRAFTS_STORAGE_KEY = 'navalivay_messenger_drafts';

function loadSavedDrafts(): Record<string, string> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export const DIALOGS_PAGE_SIZE = 30;
export const REMINDER_INTERVAL_MS = 5 * 60 * 1000;
const HISTORY_SYNC_TTL_MS = 3 * 60 * 1000;
const CUSTOMER_CTX_TTL_MS = 30 * 1000;

/**
 * Рабочее окно умных напоминаний: 10:00–21:00 по Минску (круглогодично UTC+3).
 */
export function isWithinReminderHours(date = new Date()): boolean {
  const minskMinutes = (date.getUTCHours() * 60 + date.getUTCMinutes() + 180) % 1440;
  return minskMinutes >= 10 * 60 && minskMinutes < 21 * 60;
}

export function getDialogWaitMinutes(dlg: Pick<MessengerDialog, 'is_archived' | 'is_muted' | 'unread_count' | 'last_message_out' | 'last_message_at'>, nowMs = Date.now()): number {
  if (dlg.is_archived || dlg.is_muted) return 0;
  if (!(dlg.unread_count > 0)) return 0;
  if (dlg.last_message_out || !dlg.last_message_at) return 0;
  const iso = dlg.last_message_at.includes('T') ? dlg.last_message_at : `${dlg.last_message_at.replace(' ', 'T')}Z`;
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 0;
  return Math.max(0, Math.floor((nowMs - ts) / 60_000));
}

export function playUnreadReminderSound() {
  if (typeof window === 'undefined') return;
  try {
    const Ctor = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctor) return;
    const ctx = cachedAudioCtx && cachedAudioCtx.state !== 'closed'
      ? cachedAudioCtx
      : (cachedAudioCtx = new Ctor());
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // Мягкое тёплое напоминание (520 Гц -> 440 Гц -> 520 Гц) — отличается от нового сообщения
    const tone = (freq: number, offset: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.11, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.01);
    };
    tone(520, 0, 0.14);
    tone(440, 0.16, 0.14);
    tone(520, 0.34, 0.22);
  } catch { /* ignore */ }
}

let cachedAudioCtx: AudioContext | null = null;
let originalDocTitle = typeof document !== 'undefined' ? document.title : 'NAVALIVAY CRM';

export function playChatMessageSound() {
  if (typeof window === 'undefined') return;
  try {
    const Ctor = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctor) return;
    const ctx = cachedAudioCtx && cachedAudioCtx.state !== 'closed'
      ? cachedAudioCtx
      : (cachedAudioCtx = new Ctor());
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    if (ctx.state !== 'running') return;

    // Мягкий двойной кристальный импульс (660 Гц -> 880 Гц, ~0.22с) —
    // чётко отличается и от звонка заказа (880 Гц / 1с), и от «булька» отзыва.
    const now = ctx.currentTime;
    const playTone = (freq: number, startOffset: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.16, now + startOffset + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.01);
    };
    playTone(660, 0, 0.09);
    playTone(880, 0.085, 0.13);
  } catch {
    /* ignore */
  }
}

export function formatPeerTypingAction(action: string | null | undefined): string {
  if (!action || action === 'SendMessageCancelAction') return '';
  if (action.includes('RecordAudio')) return 'записывает голосовое…';
  if (action.includes('UploadAudio')) return 'отправляет голосовое…';
  if (action.includes('RecordRound')) return 'записывает видеосообщение…';
  if (action.includes('UploadRound')) return 'отправляет видеосообщение…';
  if (action.includes('UploadPhoto')) return 'отправляет фото…';
  if (action.includes('UploadVideo')) return 'отправляет видео…';
  if (action.includes('UploadDocument')) return 'отправляет файл…';
  if (action.includes('ChooseSticker')) return 'выбирает стикер…';
  return 'печатает…';
}

export function renderCrmQuickReply(body: string, ctx: MessengerCustomerContext | null): string {
  const name = ctx?.customer?.first_name || ctx?.peer?.title || 'клиент';
  const activeOrder = ctx?.active_orders?.[0];
  const orderNum = activeOrder ? `#${activeOrder.order_number}` : '';
  const orderAmt = activeOrder ? `${activeOrder.final_amount} BYN` : '';
  const balance = ctx?.cashback?.balance_byn != null
    ? Number(ctx.cashback.balance_byn).toFixed(2).replace(/\.00$/, '')
    : '0';
  return String(body || '')
    .replace(/\{имя\}/gi, name)
    .replace(/\{заказ\}/gi, orderNum)
    .replace(/\{сумма_заказа\}/gi, orderAmt)
    .replace(/\{баланс\}/gi, balance);
}

export const useMessengerStore = defineStore('messenger', () => {
  const accounts = ref<MessengerAccount[]>([]);
  const activeAccountId = ref<string>('');
  const dialogs = ref<MessengerDialog[]>([]);
  const dialogsTotal = ref(0);
  const hasMoreDialogs = ref(false);
  const remoteDialogsExhausted = ref(false);
  const loadingMoreDialogs = ref(false);
  const archivedCount = ref(0);
  const folders = ref<MessengerFolder[]>([]);
  const tags = ref<ChatTag[]>([]);
  const activePeerId = ref<string>('');
  const messagesByChat = ref<Record<string, MessengerMessage[]>>({});
  const hasMoreByChat = ref<Record<string, boolean>>({});
  const customerContextByChat = ref<Record<string, MessengerCustomerContext>>({});
  const quickRepliesByAccount = ref<Record<string, { telegram_business: TelegramQuickReply[]; crm_templates: CrmQuickReply[] }>>({});
  const businessQuickRepliesLoaded = ref<Record<string, boolean>>({});
  const loadingBusinessQuickReplies = ref(false);
  const typingByChat = ref<Record<string, { action: string; expiresAt: number }>>({});
  const presenceByChat = ref<Record<string, ChatViewer[]>>({});
  const draftsByChat = ref<Record<string, string>>(loadSavedDrafts());
  const syncingActiveChat = ref(false);
  // Живые алерты входящих сообщений (красная пульсация в списке чатов до прочтения/открытия)
  const alertChats = ref<Record<string, number>>({});
  const incomingToasts = ref<IncomingChatToast[]>([]);

  const alertChatCount = computed(() => Object.keys(alertChats.value).length);

  function hasChatAlert(accountId: string, peerId: string): boolean {
    if (!accountId || !peerId) return false;
    return Boolean(alertChats.value[chatKey(accountId, peerId)]);
  }

  function markChatAlert(accountId: string, peerId: string) {
    if (!accountId || !peerId) return;
    alertChats.value = {
      ...alertChats.value,
      [chatKey(accountId, peerId)]: Date.now(),
    };
  }

  function clearChatAlert(accountId: string, peerId: string) {
    if (!accountId || !peerId) return;
    const key = chatKey(accountId, peerId);
    if (key in alertChats.value) {
      const next = { ...alertChats.value };
      delete next[key];
      alertChats.value = next;
    }
    if (incomingToasts.value.some((t) => t.accountId === accountId && t.peerId === peerId)) {
      incomingToasts.value = incomingToasts.value.filter(
        (t) => !(t.accountId === accountId && t.peerId === peerId),
      );
    }
  }

  function pushIncomingToast(payload: Omit<IncomingChatToast, 'id' | 'createdAt'>) {
    const now = Date.now();
    const id = `${payload.accountId}:${payload.peerId}:${now}`;
    const rest = incomingToasts.value.filter(
      (t) => !(t.accountId === payload.accountId && t.peerId === payload.peerId),
    );
    incomingToasts.value = [
      { ...payload, id, createdAt: now },
      ...rest,
    ].slice(0, 3);
  }

  function dismissIncomingToast(id: string) {
    incomingToasts.value = incomingToasts.value.filter((t) => t.id !== id);
  }

  function clearAllIncomingToasts() {
    incomingToasts.value = [];
  }

  function persistDrafts() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(draftsByChat.value));
    } catch { /* ignore */ }
  }

  function getDraft(accountId: string, peerId: string): string {
    if (!accountId || !peerId) return '';
    return draftsByChat.value[chatKey(accountId, peerId)] || '';
  }

  function setDraft(accountId: string, peerId: string, text: string) {
    if (!accountId || !peerId) return;
    const key = chatKey(accountId, peerId);
    if (text && text.trim().length > 0) {
      draftsByChat.value[key] = text;
    } else if (key in draftsByChat.value) {
      delete draftsByChat.value[key];
    }
    persistDrafts();
  }

  function clearDraft(accountId: string, peerId: string) {
    setDraft(accountId, peerId, '');
  }

  function recomputeAccountUnread(accountId: string) {
    const acc = accounts.value.find((a) => a.id === accountId);
    if (!acc) return;
    acc.unread_total = dialogs.value
      .filter((d) => d.account_id === accountId && !d.is_archived)
      .reduce((sum, d) => sum + Number(d.unread_count || 0), 0);
  }

  const filter = ref<'all' | 'unread' | 'active_order' | 'delivery' | 'waiting_reply' | 'archived'>('all');
  const activeFolderId = ref<number | null>(null);
  const activeTagId = ref<string>('');
  const searchQuery = ref<string>('');

  const loadingAccounts = ref(false);
  const loadingDialogs = ref(false);
  const loadingMessages = ref(false);
  const previewLoadingKey = ref('');
  const syncingDialogs = ref(false);
  const sseConnected = ref(false);
  const isActiveChatVisible = ref(true);

  function setActiveChatVisible(visible: boolean) {
    const wasVisible = isActiveChatVisible.value;
    isActiveChatVisible.value = visible;
    if (wasVisible && !visible && activeAccountId.value && activePeerId.value) {
      sendPresenceHeartbeat(false, true);
    }
  }

  const drawerOpen = ref(false);
  const theme = ref<'light' | 'dark'>(
    (typeof localStorage !== 'undefined' && localStorage.getItem(THEME_STORAGE_KEY) === 'dark') ? 'dark' : 'light',
  );
  const soundEnabled = ref<boolean>(
    typeof localStorage === 'undefined' ? true : localStorage.getItem(SOUND_STORAGE_KEY) !== '0',
  );
  const quickSendInstant = ref<boolean>(
    typeof localStorage !== 'undefined' && localStorage.getItem(QUICK_SEND_MODE_KEY) === 'instant',
  );
  const dndUntil = ref<number>(
    typeof localStorage !== 'undefined' ? Number(localStorage.getItem(DND_STORAGE_KEY) || 0) : 0,
  );
  const isDndActive = computed(() => dndUntil.value > Date.now());
  const reminderEnabled = ref<boolean>(
    typeof localStorage === 'undefined' ? true : localStorage.getItem(REMINDER_STORAGE_KEY) !== '0',
  );
  const reminderSnoozedUntil = ref<number>(0);
  const reminderClockTick = ref<number>(Date.now());
  let lastReminderSentAt = 0;

  function toggleReminder() {
    reminderEnabled.value = !reminderEnabled.value;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(REMINDER_STORAGE_KEY, reminderEnabled.value ? '1' : '0');
    }
  }

  function snoozeReminders(minutes = 15) {
    reminderSnoozedUntil.value = Date.now() + Math.max(1, minutes) * 60_000;
  }

  const waitingDialogs = computed(() => {
    const now = reminderClockTick.value;
    return dialogs.value
      .map((dlg) => ({ dlg, waitMin: getDialogWaitMinutes(dlg, now) }))
      .filter((x) => x.waitMin >= 5)
      .sort((a, b) => b.waitMin - a.waitMin);
  });

  function checkAndSendUnreadReminders() {
    const now = Date.now();
    reminderClockTick.value = now;
    if (!reminderEnabled.value) return;
    if (isDndActive.value) return;
    if (now < reminderSnoozedUntil.value) return;
    if (!isWithinReminderHours(new Date(now))) return;
    if (now - lastReminderSentAt < REMINDER_INTERVAL_MS) return;

    const list = waitingDialogs.value;
    if (!list.length) return;

    lastReminderSentAt = now;
    if (soundEnabled.value) playUnreadReminderSound();

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      const oldest = list[0];
      const preview = list
        .slice(0, 3)
        .map((x) => `${x.dlg.title} (${x.waitMin} мин)`)
        .join(', ');
      try {
        const n = new Notification(`Ждут ответа: ${list.length}`, {
          body: `${preview}${list.length > 3 ? ` и ещё ${list.length - 3}` : ''}`,
          tag: 'tg-crm-unread-reminder',
          renotify: true,
        } as NotificationOptions);
        n.onclick = () => {
          window.focus();
          void selectChat(oldest.dlg.peer_id);
          n.close();
        };
      } catch { /* ignore */ }
    }
  }

  function setDndForMinutes(minutes: number) {
    const until = Date.now() + Math.max(1, minutes) * 60_000;
    dndUntil.value = until;
    if (typeof localStorage !== 'undefined') localStorage.setItem(DND_STORAGE_KEY, String(until));
  }

  function clearDnd() {
    dndUntil.value = 0;
    if (typeof localStorage !== 'undefined') localStorage.removeItem(DND_STORAGE_KEY);
  }

  async function requestBrowserNotifications() {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    if (Notification.permission === 'granted') return 'granted';
    return Notification.requestPermission();
  }

  function maybeShowBrowserNotification(title: string, body: string, peerId: string) {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    if (document.visibilityState === 'visible') return;
    if (isDndActive.value) return;
    try {
      const n = new Notification(title || 'Новое сообщение в Telegram', {
        body: (body || 'Новое вложение').slice(0, 120),
        tag: `tg-crm-${peerId}`,
      });
      n.onclick = () => {
        window.focus();
        void openChatInDrawer({ peerId });
        n.close();
      };
    } catch { /* ignore */ }
  }

  // Уникальный ключ сотрудника в текущей вкладке для Presence
  const myStaffKey = ref(`staff_${Math.random().toString(36).slice(2, 8)}`);

  let eventSource: EventSource | null = null;
  let hasConnectedSseOnce = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let presenceTimer: ReturnType<typeof setInterval> | null = null;
  let typingCleanupTimer: ReturnType<typeof setInterval> | null = null;
  let reminderTimer: ReturnType<typeof setInterval> | null = null;

  function chatKey(accountId: string, peerId: string) {
    return `${accountId}:${peerId}`;
  }

  function authHeaders(): Record<string, string> {
    const adminStore = useAdminStore();
    const token = adminStore.token || (typeof localStorage !== 'undefined' ? localStorage.getItem('admin_token') : '') || '';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  }

  async function apiFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
    const resp = await fetch(`/api/admin/crm/messenger${path}`, {
      ...init,
      headers: {
        ...authHeaders(),
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    const data = await resp.json().catch(() => ({ ok: false, error: `http_${resp.status}` }));
    if (!resp.ok) {
      throw new Error(data?.error || data?.message || `HTTP ${resp.status}`);
    }
    return data as T;
  }

  const totalUnreadCount = computed(() =>
    accounts.value.reduce((sum, a) => sum + Number(a.unread_total || 0), 0),
  );

  const canLoadMoreDialogs = computed(() => {
    if (!activeAccountId.value || !dialogs.value.length) return false;
    if (hasMoreDialogs.value) return true;
    const isSimpleFeed = !searchQuery.value.trim()
      && activeFolderId.value === null
      && !activeTagId.value
      && (filter.value === 'all' || filter.value === 'archived');
    return isSimpleFeed
      && !remoteDialogsExhausted.value
      && Boolean(activeAccount.value?.connected);
  });

  const activeAccount = computed(() =>
    accounts.value.find((a) => a.id === activeAccountId.value) || null,
  );

  const activeDialog = computed(() =>
    dialogs.value.find((d) => d.account_id === activeAccountId.value && d.peer_id === activePeerId.value) || null,
  );

  const activeMessages = computed(() => {
    if (!activeAccountId.value || !activePeerId.value) return [];
    return messagesByChat.value[chatKey(activeAccountId.value, activePeerId.value)] || [];
  });

  const activeCustomerContext = computed(() => {
    if (!activeAccountId.value || !activePeerId.value) return null;
    return customerContextByChat.value[chatKey(activeAccountId.value, activePeerId.value)] || null;
  });

  const activeQuickReplies = computed(() => {
    const empty = { telegram_business: [] as TelegramQuickReply[], crm_templates: [] as CrmQuickReply[] };
    if (!activeAccountId.value) return empty;
    return quickRepliesByAccount.value[activeAccountId.value] || empty;
  });

  const activePeerViewers = computed(() => {
    if (!activeAccountId.value || !activePeerId.value) return [];
    const list = presenceByChat.value[chatKey(activeAccountId.value, activePeerId.value)] || [];
    return list.filter((v) => v.staffKey !== myStaffKey.value);
  });

  const activePeerTyping = computed(() => {
    if (!activeAccountId.value || !activePeerId.value) return null;
    const entry = typingByChat.value[chatKey(activeAccountId.value, activePeerId.value)];
    if (!entry || entry.expiresAt <= Date.now()) return null;
    return entry.action;
  });

  // Обновляем бейдж непрочитанных и красный индикатор входящих в заголовке вкладки браузера
  watch([totalUnreadCount, alertChatCount], ([count, alerts]) => {
    if (typeof document === 'undefined') return;
    const base = originalDocTitle.replace(/^(?:🔴\s*)?\(\d+\+?\)\s*/, '');
    originalDocTitle = base;
    if (count > 0) {
      const label = count > 99 ? '99+' : String(count);
      document.title = alerts > 0 ? `🔴 (${label}) ${base}` : `(${label}) ${base}`;
    } else if (alerts > 0) {
      document.title = `🔴 (${alerts}) ${base}`;
    } else {
      document.title = base;
    }
  });

  function setTheme(next: 'light' | 'dark') {
    theme.value = next;
    try { localStorage.setItem(THEME_STORAGE_KEY, next); } catch { /* ignore */ }
  }

  function toggleTheme() {
    setTheme(theme.value === 'light' ? 'dark' : 'light');
  }

  function setQuickSendInstant(val: boolean) {
    quickSendInstant.value = val;
    try { localStorage.setItem(QUICK_SEND_MODE_KEY, val ? 'instant' : 'insert'); } catch { /* ignore */ }
  }

  function toggleSound() {
    soundEnabled.value = !soundEnabled.value;
    try { localStorage.setItem(SOUND_STORAGE_KEY, soundEnabled.value ? '1' : '0'); } catch { /* ignore */ }
  }

  async function fetchAccounts() {
    loadingAccounts.value = true;
    try {
      const data = await apiFetch<{ ok: boolean; accounts: MessengerAccount[] }>('/accounts');
      accounts.value = data.accounts || [];
      if (!activeAccountId.value || !accounts.value.some((a) => a.id === activeAccountId.value)) {
        const def = accounts.value.find((a) => a.is_default) || accounts.value[0];
        activeAccountId.value = def?.id || '';
      }
    } finally {
      loadingAccounts.value = false;
    }
  }

  async function fetchTags() {
    try {
      const data = await apiFetch<{ ok: boolean; tags: ChatTag[] }>('/tags');
      tags.value = data.tags || [];
    } catch { /* ignore */ }
  }

  let dialogsFetchSeq = 0;
  let lastDialogsContextKey = '';

  function dialogsContextKey() {
    return `${activeAccountId.value}|${filter.value}|${activeFolderId.value ?? ''}|${activeTagId.value}|${searchQuery.value.trim()}`;
  }

  function clearStaleAlertsFromDialogs(list: MessengerDialog[]) {
    for (const dlg of list) {
      if ((dlg.unread_count <= 0 || dlg.is_muted || dlg.is_archived) && hasChatAlert(dlg.account_id, dlg.peer_id)) {
        clearChatAlert(dlg.account_id, dlg.peer_id);
      }
    }
  }

  async function fetchDialogs(opts: { reset?: boolean; preserveCount?: boolean } = {}) {
    const { preserveCount = false } = opts;
    if (!activeAccountId.value) {
      dialogs.value = [];
      dialogsTotal.value = 0;
      hasMoreDialogs.value = false;
      remoteDialogsExhausted.value = false;
      folders.value = [];
      return;
    }
    const ctxKey = dialogsContextKey();
    if (ctxKey !== lastDialogsContextKey) {
      lastDialogsContextKey = ctxKey;
      remoteDialogsExhausted.value = false;
    }
    const seq = ++dialogsFetchSeq;
    const limit = preserveCount
      ? Math.min(100, Math.max(DIALOGS_PAGE_SIZE, dialogs.value.length))
      : DIALOGS_PAGE_SIZE;
    loadingDialogs.value = true;
    try {
      const qs = new URLSearchParams({
        accountId: activeAccountId.value,
        filter: filter.value,
        limit: String(limit),
        offset: '0',
      });
      if (activeFolderId.value != null) qs.set('folderId', String(activeFolderId.value));
      if (activeTagId.value) qs.set('tagId', activeTagId.value);
      if (searchQuery.value.trim()) qs.set('search', searchQuery.value.trim());

      const data = await apiFetch<{
        ok: boolean;
        dialogs: MessengerDialog[];
        total?: number;
        has_more?: boolean;
        folders: MessengerFolder[];
        total_unread: number;
        archived_count?: number;
      }>(`/dialogs?${qs.toString()}`);

      if (seq !== dialogsFetchSeq) return;

      const list = data.dialogs || [];
      dialogs.value = list;
      dialogsTotal.value = data.total != null ? Number(data.total) : list.length;
      hasMoreDialogs.value = data.has_more != null ? Boolean(data.has_more) : false;
      folders.value = data.folders || [];
      if (data.archived_count != null) archivedCount.value = Number(data.archived_count || 0);
      const acc = accounts.value.find((a) => a.id === activeAccountId.value);
      if (acc) acc.unread_total = Number(data.total_unread || 0);
      clearStaleAlertsFromDialogs(list);
    } finally {
      if (seq === dialogsFetchSeq) loadingDialogs.value = false;
    }
  }

  async function loadMoreDialogs() {
    if (!activeAccountId.value || loadingMoreDialogs.value || loadingDialogs.value) return;
    const ctxKey = dialogsContextKey();
    loadingMoreDialogs.value = true;
    try {
      const appendPage = async (offset: number) => {
        const qs = new URLSearchParams({
          accountId: activeAccountId.value,
          filter: filter.value,
          limit: String(DIALOGS_PAGE_SIZE),
          offset: String(offset),
        });
        if (activeFolderId.value != null) qs.set('folderId', String(activeFolderId.value));
        if (activeTagId.value) qs.set('tagId', activeTagId.value);
        if (searchQuery.value.trim()) qs.set('search', searchQuery.value.trim());

        const data = await apiFetch<{
          ok: boolean;
          dialogs: MessengerDialog[];
          total?: number;
          has_more?: boolean;
          total_unread?: number;
          archived_count?: number;
        }>(`/dialogs?${qs.toString()}`);
        if (ctxKey !== dialogsContextKey()) return 0;

        const incoming = data.dialogs || [];
        const existingPeers = new Set(dialogs.value.map((d) => `${d.account_id}:${d.peer_id}`));
        const fresh = incoming.filter((d) => !existingPeers.has(`${d.account_id}:${d.peer_id}`));
        if (fresh.length) {
          dialogs.value = [...dialogs.value, ...fresh];
          clearStaleAlertsFromDialogs(fresh);
        }
        dialogsTotal.value = data.total != null ? Number(data.total) : dialogs.value.length;
        hasMoreDialogs.value = data.has_more != null ? Boolean(data.has_more) : false;
        if (data.archived_count != null) archivedCount.value = Number(data.archived_count || 0);
        if (data.total_unread != null) {
          const acc = accounts.value.find((a) => a.id === activeAccountId.value);
          if (acc) acc.unread_total = Number(data.total_unread || 0);
        }
        return fresh.length;
      };

      // 1. Сначала добираем следующую страницу из локального кэша SQLite (~5 мс)
      if (hasMoreDialogs.value) {
        await appendPage(dialogs.value.length);
        return;
      }

      // 2. Если локальный кэш закончился — по кнопке догружаем следующие 30 старых чатов из Telegram
      const isSimpleFeed = !searchQuery.value.trim()
        && activeFolderId.value === null
        && !activeTagId.value
        && (filter.value === 'all' || filter.value === 'archived');
      if (!isSimpleFeed || remoteDialogsExhausted.value) return;

      const nonPinned = dialogs.value.filter((d) => !d.is_pinned);
      const oldest = nonPinned.length ? nonPinned[nonPinned.length - 1] : dialogs.value[dialogs.value.length - 1];
      let offsetDate = 0;
      if (oldest?.last_message_at) {
        const iso = oldest.last_message_at.includes('T')
          ? oldest.last_message_at
          : `${oldest.last_message_at.replace(' ', 'T')}Z`;
        const ts = Math.floor(new Date(iso).getTime() / 1000);
        if (Number.isFinite(ts) && ts > 0) offsetDate = ts;
      }
      const offsetId = Number(oldest?.last_message_id || 0);

      const syncRes = await apiFetch<{ ok: boolean; synced?: number; remote_has_more?: boolean }>(
        '/dialogs/sync-more',
        {
          method: 'POST',
          body: JSON.stringify({
            account_id: activeAccountId.value,
            offset_date: offsetDate,
            offset_id: offsetId,
            archived: filter.value === 'archived',
            limit: DIALOGS_PAGE_SIZE,
          }),
        },
      );
      if (ctxKey !== dialogsContextKey()) return;

      const added = await appendPage(dialogs.value.length);
      if (!syncRes.remote_has_more || (added === 0 && !hasMoreDialogs.value)) {
        remoteDialogsExhausted.value = true;
      }
    } finally {
      loadingMoreDialogs.value = false;
    }
  }

  async function lookupAndMergeDialog(opts: {
    peerId?: string | null;
    telegramId?: string | null;
    customerId?: string | null;
    username?: string | null;
  } = {}): Promise<MessengerDialog | null> {
    const existing = findDialogByTarget(opts);
    if (existing) return existing;
    if (!activeAccountId.value) return null;
    const qs = new URLSearchParams({ accountId: activeAccountId.value });
    if (opts.peerId) qs.set('peerId', String(opts.peerId));
    if (opts.telegramId) qs.set('telegramId', String(opts.telegramId));
    if (opts.customerId) qs.set('customerId', String(opts.customerId));
    if (opts.username) qs.set('username', String(opts.username).replace(/^@/, ''));
    try {
      const data = await apiFetch<{ ok: boolean; dialog?: MessengerDialog | null }>(`/dialogs/lookup?${qs.toString()}`);
      const dlg = data.dialog || null;
      if (dlg) {
        const idx = dialogs.value.findIndex((d) => d.account_id === dlg.account_id && d.peer_id === dlg.peer_id);
        if (idx >= 0) {
          const next = [...dialogs.value];
          next[idx] = dlg;
          dialogs.value = next;
        } else {
          dialogs.value = [dlg, ...dialogs.value].sort((a, b) => {
            if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
            return String(b.last_message_at || '').localeCompare(String(a.last_message_at || ''));
          });
        }
      }
      return dlg;
    } catch {
      return null;
    }
  }

  async function syncDialogs() {
    if (!activeAccountId.value) return;
    syncingDialogs.value = true;
    try {
      await apiFetch('/dialogs/sync', {
        method: 'POST',
        body: JSON.stringify({ account_id: activeAccountId.value, limit: 60, archived_limit: 20 }),
      });
      remoteDialogsExhausted.value = false;
      await fetchDialogs({ reset: true, preserveCount: true });
    } finally {
      syncingDialogs.value = false;
    }
  }

  async function fetchQuickReplies(arg: boolean | { refresh?: boolean; includeBusiness?: boolean } = false) {
    if (!activeAccountId.value) return;
    const accId = activeAccountId.value;
    const opts = typeof arg === 'boolean'
      ? { refresh: arg, includeBusiness: arg }
      : { refresh: Boolean(arg.refresh), includeBusiness: Boolean(arg.includeBusiness || arg.refresh) };

    if (opts.includeBusiness && !opts.refresh && businessQuickRepliesLoaded.value[accId]) {
      return;
    }

    const qs = new URLSearchParams();
    if (opts.includeBusiness) qs.set('includeBusiness', '1');
    if (opts.refresh) qs.set('refresh', '1');
    const queryStr = qs.toString() ? `?${qs.toString()}` : '';

    if (opts.includeBusiness) loadingBusinessQuickReplies.value = true;
    try {
      const data = await apiFetch<{
        ok: boolean;
        telegram_business?: TelegramQuickReply[];
        crm_templates?: CrmQuickReply[];
        business_loaded?: boolean;
      }>(`/quick-replies/${encodeURIComponent(accId)}${queryStr}`);
      const prev = quickRepliesByAccount.value[accId];
      const businessLoadedNow = opts.includeBusiness || data.business_loaded === true || (data.telegram_business?.length ?? 0) > 0;
      quickRepliesByAccount.value[accId] = {
        telegram_business: businessLoadedNow
          ? (data.telegram_business || [])
          : (prev?.telegram_business || []),
        crm_templates: data.crm_templates || [],
      };
      if (businessLoadedNow) {
        businessQuickRepliesLoaded.value[accId] = true;
      }
    } catch { /* ignore */ } finally {
      if (opts.includeBusiness) loadingBusinessQuickReplies.value = false;
    }
  }

  const lastCustomerCtxAt = new Map<string, number>();

  async function fetchCustomerContext(accountId: string, peerId: string, opts: { force?: boolean } = {}) {
    const key = chatKey(accountId, peerId);
    const now = Date.now();
    if (
      !opts.force
      && customerContextByChat.value[key]
      && (now - (lastCustomerCtxAt.get(key) || 0) < CUSTOMER_CTX_TTL_MS)
    ) {
      return;
    }
    try {
      const data = await apiFetch<MessengerCustomerContext & { ok: boolean }>(
        `/customer-context/${encodeURIComponent(accountId)}/${encodeURIComponent(peerId)}`,
      );
      customerContextByChat.value[key] = data;
      lastCustomerCtxAt.set(key, Date.now());
    } catch { /* ignore */ }
  }

  async function fetchMessages(
    accountId: string,
    peerId: string,
    {
      beforeId = 0,
      sync = false,
      limit = 30,
      silent = false,
      signal,
    }: { beforeId?: number; sync?: boolean; limit?: number; silent?: boolean; signal?: AbortSignal } = {},
  ): Promise<{ count: number; hasMore: boolean }> {
    const key = chatKey(accountId, peerId);
    if (!silent) loadingMessages.value = true;
    try {
      const qs = new URLSearchParams({ limit: String(limit) });
      if (beforeId > 0) qs.set('beforeId', String(beforeId));
      if (sync) qs.set('sync', '1');
      const data = await apiFetch<{ ok: boolean; messages: MessengerMessage[]; has_more: boolean }>(
        `/messages/${encodeURIComponent(accountId)}/${encodeURIComponent(peerId)}?${qs.toString()}`,
        signal ? { signal } : {},
      );
      if (signal?.aborted) return { count: 0, hasMore: false };
      const incoming = data.messages || [];
      if (beforeId > 0) {
        const existing = messagesByChat.value[key] || [];
        const existingIds = new Set(existing.map((m) => m.telegram_msg_id));
        const prepended = incoming.filter((m) => !existingIds.has(m.telegram_msg_id));
        messagesByChat.value[key] = [...prepended, ...existing];
      } else {
        // Сохраняем любые незавершённые оптимистичные сообщения (id < 0) в конце списка
        const existing = messagesByChat.value[key] || [];
        const pendingOptimistic = existing.filter((m) => m.telegram_msg_id < 0);
        // Если уже были загружены более ранние сообщения, мягко мерджим без потери прокрученной истории
        if (existing.length > incoming.length && incoming.length > 0) {
          const byId = new Map<number, MessengerMessage>();
          for (const m of existing) {
            if (m.telegram_msg_id > 0) byId.set(m.telegram_msg_id, m);
          }
          for (const m of incoming) {
            byId.set(m.telegram_msg_id, m);
          }
          const merged = [...byId.values()].sort((a, b) => a.telegram_msg_id - b.telegram_msg_id);
          messagesByChat.value[key] = pendingOptimistic.length ? [...merged, ...pendingOptimistic] : merged;
        } else {
          messagesByChat.value[key] = pendingOptimistic.length ? [...incoming, ...pendingOptimistic] : incoming;
        }
      }
      hasMoreByChat.value[key] = Boolean(data.has_more);
      return { count: incoming.length, hasMore: Boolean(data.has_more) };
    } finally {
      if (!silent) loadingMessages.value = false;
    }
  }

  const prefetchedChats = new Set<string>();
  function prefetchChat(peerId: string) {
    if (!activeAccountId.value || !peerId) return;
    const accId = activeAccountId.value;
    const key = chatKey(accId, peerId);
    if (prefetchedChats.has(key) || (messagesByChat.value[key]?.length ?? 0) > 0) return;
    prefetchedChats.add(key);
    // Предзагружаем только лёгкий локальный кэш SQLite (без MTProto и без тяжёлого customer-context)
    void fetchMessages(accId, peerId, { sync: false, limit: 30, silent: true }).catch(() => {
      prefetchedChats.delete(key);
    });
  }

  let previewFetchSeq = 0;
  let previewAbortController: AbortController | null = null;

  function cancelPreviewLoad() {
    previewFetchSeq += 1;
    if (previewAbortController) {
      previewAbortController.abort();
      previewAbortController = null;
    }
    previewLoadingKey.value = '';
  }

  async function loadPreviewMessages(accountId: string, peerId: string) {
    if (!accountId || !peerId) return;
    const key = chatKey(accountId, peerId);
    if ((messagesByChat.value[key]?.length ?? 0) > 0) {
      previewLoadingKey.value = '';
      return;
    }
    if (previewAbortController) {
      previewAbortController.abort();
    }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    previewAbortController = controller;
    const seq = ++previewFetchSeq;
    previewLoadingKey.value = key;
    try {
      // Hover-превью читает ТОЛЬКО локальный кэш SQLite — никаких запросов к Telegram API при наведении мыши
      await fetchMessages(accountId, peerId, { sync: false, limit: 20, silent: true, signal: controller?.signal });
    } catch {
      /* ignore cancelled or failed preview fetch */
    } finally {
      if (seq === previewFetchSeq) {
        previewLoadingKey.value = '';
      }
      if (previewAbortController === controller) {
        previewAbortController = null;
      }
    }
  }

  async function searchMessagesInChat(query: string): Promise<MessengerMessage[]> {
    if (!activeAccountId.value || !activePeerId.value || !query.trim()) return [];
    const qs = new URLSearchParams({ search: query.trim() });
    const data = await apiFetch<{ ok: boolean; messages: MessengerMessage[] }>(
      `/messages/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(activePeerId.value)}?${qs.toString()}`,
    );
    return data.messages || [];
  }

  const lastHistorySyncAt = new Map<string, number>();
  let selectChatSeq = 0;
  async function selectChat(peerId: string) {
    if (!activeAccountId.value) return;
    const seq = ++selectChatSeq;
    activePeerId.value = peerId;
    const accId = activeAccountId.value;
    clearChatAlert(accId, peerId);
    const key = chatKey(accId, peerId);
    const hasCachedMsgs = (messagesByChat.value[key]?.length ?? 0) > 0;
    sendPresenceHeartbeat(false);

    // 1. Мгновенный рендер: если сообщений ещё нет в RAM — сначала читаем из SQLite (~5 мс)
    const fastTasks: Promise<unknown>[] = [fetchCustomerContext(accId, peerId)];
    if (!hasCachedMsgs) {
      fastTasks.unshift(fetchMessages(accId, peerId, { sync: false, limit: 30, silent: false }));
    }
    await Promise.all(fastTasks);
    if (seq !== selectChatSeq) return;

    // Отмечаем прочитанным сразу после открытия
    const markReadIfNeeded = () => {
      const dlg = dialogs.value.find((d) => d.account_id === accId && d.peer_id === peerId);
      const msgs = messagesByChat.value[key] || [];
      const realMsgs = msgs.filter((m) => m.telegram_msg_id > 0);
      const maxId = realMsgs.length ? realMsgs[realMsgs.length - 1].telegram_msg_id : (dlg?.last_message_id || 0);
      if (dlg && dlg.unread_count > 0 && maxId > 0) {
        dlg.unread_count = 0;
        recomputeAccountUnread(accId);
        void apiFetch(`/dialogs/${encodeURIComponent(accId)}/${encodeURIComponent(peerId)}/read`, {
          method: 'POST',
          body: JSON.stringify({ max_id: maxId }),
        }).catch(() => {});
      }
    };
    markReadIfNeeded();

    // 2. Умная досинхронизация с Telegram: пропускаем MTProto GetHistory, если история уже свежая и SSE живой
    const cachedRealCount = (messagesByChat.value[key] || []).filter((m) => m.telegram_msg_id > 0).length;
    const lastSync = lastHistorySyncAt.get(key) || 0;
    const isFresh = lastSync > 0 && (Date.now() - lastSync < HISTORY_SYNC_TTL_MS);
    const needsRemoteSync = cachedRealCount < 15 || !sseConnected.value || !isFresh;
    if (!needsRemoteSync) {
      syncingActiveChat.value = false;
      return;
    }

    syncingActiveChat.value = true;
    void fetchMessages(accId, peerId, { sync: true, limit: 30, silent: true })
      .then(() => {
        lastHistorySyncAt.set(key, Date.now());
        if (seq === selectChatSeq) markReadIfNeeded();
      })
      .catch(() => {})
      .finally(() => {
        if (seq === selectChatSeq) syncingActiveChat.value = false;
      });
  }

  async function markDialogRead(peerId: string, accountId?: string) {
    const accId = accountId || activeAccountId.value;
    if (!accId || !peerId) return;
    clearChatAlert(accId, peerId);
    const dlg = dialogs.value.find((d) => d.account_id === accId && d.peer_id === peerId);
    const msgs = messagesByChat.value[chatKey(accId, peerId)] || [];
    const realMsgs = msgs.filter((m) => m.telegram_msg_id > 0);
    const maxId = realMsgs.length ? realMsgs[realMsgs.length - 1].telegram_msg_id : (dlg?.last_message_id || 0);
    if (dlg && dlg.unread_count > 0) {
      dlg.unread_count = 0;
      recomputeAccountUnread(accId);
      if (maxId > 0) {
        await apiFetch(`/dialogs/${encodeURIComponent(accId)}/${encodeURIComponent(peerId)}/read`, {
          method: 'POST',
          body: JSON.stringify({ max_id: maxId }),
        }).catch(() => {});
      }
    }
  }

  async function markActiveChatRead() {
    if (!activeAccountId.value || !activePeerId.value) return;
    await markDialogRead(activePeerId.value, activeAccountId.value);
  }

  let tempMsgSeq = 1;
  async function sendTextMessage(
    text: string,
    replyToMsgId: number | null = null,
    parseMode: 'plain' | 'html' = 'plain',
  ) {
    if (!activeAccountId.value || !activePeerId.value || !text.trim()) return;
    const accId = activeAccountId.value;
    const peerId = activePeerId.value;
    const cleanText = text.trim();
    const key = chatKey(accId, peerId);
    const tempId = -(Date.now() + tempMsgSeq++);
    const optimistic: MessengerMessage = {
      account_id: accId,
      peer_id: peerId,
      telegram_msg_id: tempId,
      direction: 'out',
      sender_id: null,
      text: cleanText,
      entities: [],
      reply_to_msg_id: replyToMsgId,
      media_type: null,
      media_meta: null,
      reactions: [],
      is_edited: false,
      is_deleted: false,
      sent_by_employee_id: null,
      created_at: new Date().toISOString().replace('T', ' ').slice(0, 19),
      send_state: 'sending',
      retry_payload: { text: cleanText, replyToMsgId, parseMode },
    };
    appendOrUpdateMessage(accId, peerId, optimistic);
    try {
      const data = await apiFetch<{ ok: boolean; message?: MessengerMessage }>(
        `/messages/${encodeURIComponent(accId)}/${encodeURIComponent(peerId)}/send`,
        {
          method: 'POST',
          body: JSON.stringify({ text: cleanText, reply_to_msg_id: replyToMsgId, parse_mode: parseMode }),
        },
      );
      const list = messagesByChat.value[key] || [];
      messagesByChat.value[key] = list.filter((m) => m.telegram_msg_id !== tempId);
      if (data.message) appendOrUpdateMessage(accId, peerId, data.message);
    } catch {
      const list = messagesByChat.value[key] || [];
      const found = list.find((m) => m.telegram_msg_id === tempId);
      if (found) found.send_state = 'error';
    }
  }

  async function retryFailedMessage(msg: MessengerMessage) {
    if (!msg.retry_payload || msg.send_state !== 'error') return;
    const key = chatKey(msg.account_id, msg.peer_id);
    messagesByChat.value[key] = (messagesByChat.value[key] || []).filter(
      (m) => m.telegram_msg_id !== msg.telegram_msg_id,
    );
    await sendTextMessage(msg.retry_payload.text, msg.retry_payload.replyToMsgId, msg.retry_payload.parseMode);
  }

  async function sendOrderBarcode(orderId: string) {
    if (!activeAccountId.value || !activePeerId.value || !orderId) return;
    const data = await apiFetch<{ ok: boolean; message?: MessengerMessage }>(
      `/messages/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(activePeerId.value)}/send-order-barcode`,
      { method: 'POST', body: JSON.stringify({ order_id: orderId }) },
    );
    if (data.message) appendOrUpdateMessage(activeAccountId.value, activePeerId.value, data.message);
  }

  async function searchGlobalMessages(q: string) {
    if (!activeAccountId.value || q.trim().length < 2) return [];
    const data = await apiFetch<{
      ok: boolean;
      results: Array<{
        account_id: string;
        peer_id: string;
        telegram_msg_id: number;
        direction: 'in' | 'out';
        text: string;
        created_at: string;
        dialog_title: string | null;
        dialog_username: string | null;
      }>;
    }>(`/search-global?accountId=${encodeURIComponent(activeAccountId.value)}&q=${encodeURIComponent(q.trim())}`);
    return data.results || [];
  }

  async function sendPhotoMessage(imageBase64: string, filename: string, caption = '', replyToMsgId: number | null = null) {
    if (!activeAccountId.value || !activePeerId.value) return;
    const accId = activeAccountId.value;
    const peerId = activePeerId.value;
    const key = chatKey(accId, peerId);
    const tempId = -(Date.now() + tempMsgSeq++);
    const optimistic: MessengerMessage = {
      account_id: accId,
      peer_id: peerId,
      telegram_msg_id: tempId,
      direction: 'out',
      sender_id: null,
      text: caption.trim(),
      entities: [],
      reply_to_msg_id: replyToMsgId,
      media_type: 'photo',
      media_meta: null,
      reactions: [],
      is_edited: false,
      is_deleted: false,
      sent_by_employee_id: null,
      created_at: new Date().toISOString().replace('T', ' ').slice(0, 19),
      local_preview_url: imageBase64,
      send_state: 'sending',
    };
    appendOrUpdateMessage(accId, peerId, optimistic);
    try {
      const data = await apiFetch<{ ok: boolean; message?: MessengerMessage }>(
        `/messages/${encodeURIComponent(accId)}/${encodeURIComponent(peerId)}/photo`,
        {
          method: 'POST',
          body: JSON.stringify({ image_base64: imageBase64, filename, caption, reply_to_msg_id: replyToMsgId }),
        },
      );
      const list = messagesByChat.value[key] || [];
      messagesByChat.value[key] = list.filter((m) => m.telegram_msg_id !== tempId);
      if (data.message) {
        appendOrUpdateMessage(accId, peerId, {
          ...data.message,
          media_type: data.message.media_type || 'photo',
          local_preview_url: imageBase64,
        });
      }
    } catch (err) {
      const list = messagesByChat.value[key] || [];
      const found = list.find((m) => m.telegram_msg_id === tempId);
      if (found) found.send_state = 'error';
      throw err;
    }
  }

  async function sendFileMessage(
    fileBase64: string,
    filename: string,
    mimeType = '',
    caption = '',
    replyToMsgId: number | null = null,
  ) {
    if (!activeAccountId.value || !activePeerId.value) return;
    const data = await apiFetch<{ ok: boolean; message?: MessengerMessage }>(
      `/messages/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(activePeerId.value)}/file`,
      {
        method: 'POST',
        body: JSON.stringify({
          file_base64: fileBase64,
          filename,
          mime_type: mimeType,
          caption,
          reply_to_msg_id: replyToMsgId,
        }),
      },
    );
    if (data.message) appendOrUpdateMessage(activeAccountId.value, activePeerId.value, data.message);
  }

  async function sendVoiceMessage(audioBase64: string, duration: number, replyToMsgId: number | null = null) {
    if (!activeAccountId.value || !activePeerId.value) return;
    const data = await apiFetch<{ ok: boolean; message?: MessengerMessage }>(
      `/messages/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(activePeerId.value)}/voice`,
      {
        method: 'POST',
        body: JSON.stringify({ audio_base64: audioBase64, duration, reply_to_msg_id: replyToMsgId }),
      },
    );
    if (data.message) appendOrUpdateMessage(activeAccountId.value, activePeerId.value, data.message);
  }

  async function sendDocumentByRef(doc: { id: string; access_hash: string; file_reference_b64: string }, replyToMsgId: number | null = null) {
    if (!activeAccountId.value || !activePeerId.value) return;
    const data = await apiFetch<{ ok: boolean; message?: MessengerMessage }>(
      `/messages/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(activePeerId.value)}/document`,
      {
        method: 'POST',
        body: JSON.stringify({
          document_id: doc.id,
          access_hash: doc.access_hash,
          file_reference_b64: doc.file_reference_b64,
          reply_to_msg_id: replyToMsgId,
        }),
      },
    );
    if (data.message) appendOrUpdateMessage(activeAccountId.value, activePeerId.value, data.message);
  }

  async function sendTelegramQuickReply(shortcut: TelegramQuickReply) {
    if (!activeAccountId.value || !activePeerId.value) return;
    await apiFetch(
      `/messages/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(activePeerId.value)}/quick-reply`,
      {
        method: 'POST',
        body: JSON.stringify({ shortcut_id: shortcut.id, shortcut_count: shortcut.count || 1 }),
      },
    );
    setTimeout(() => {
      if (activeAccountId.value && activePeerId.value) {
        void fetchMessages(activeAccountId.value, activePeerId.value, { sync: true });
      }
    }, 600);
  }

  async function editMessage(msgId: number, text: string) {
    if (!activeAccountId.value || !activePeerId.value) return;
    await apiFetch(
      `/messages/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(activePeerId.value)}/${msgId}`,
      { method: 'PATCH', body: JSON.stringify({ text }) },
    );
  }

  async function deleteMessage(msgId: number) {
    if (!activeAccountId.value || !activePeerId.value) return;
    await apiFetch(
      `/messages/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(activePeerId.value)}/${msgId}`,
      { method: 'DELETE' },
    );
  }

  async function batchDeleteMessages(msgIds: number[], revoke = true) {
    if (!activeAccountId.value || !activePeerId.value || !msgIds.length) return;
    await apiFetch(
      `/messages/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(activePeerId.value)}/batch-delete`,
      { method: 'POST', body: JSON.stringify({ msg_ids: msgIds, revoke }) },
    );
  }

  async function pinMessage(msgId: number, unpin = false) {
    if (!activeAccountId.value || !activePeerId.value) return;
    await apiFetch(
      `/messages/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(activePeerId.value)}/${msgId}/pin`,
      { method: 'POST', body: JSON.stringify({ unpin }) },
    );
    const dlg = dialogs.value.find((d) => d.account_id === activeAccountId.value && d.peer_id === activePeerId.value);
    if (dlg) {
      if (unpin) {
        dlg.pinned_msg_id = null;
        dlg.pinned_msg_text = null;
      } else {
        const msg = (messagesByChat.value[chatKey(activeAccountId.value, activePeerId.value)] || []).find(
          (m) => m.telegram_msg_id === msgId,
        );
        dlg.pinned_msg_id = msgId;
        dlg.pinned_msg_text = msg?.text || (msg?.media_type ? `[${msg.media_type}]` : `Сообщение #${msgId}`);
      }
    }
  }

  async function reactToMessage(msgId: number, emoticon: string) {
    if (!activeAccountId.value || !activePeerId.value) return;
    const accId = activeAccountId.value;
    const peerId = activePeerId.value;
    const key = chatKey(accId, peerId);
    const list = messagesByChat.value[key];
    // Оптимистичное обновление реакций (0ms отклик)
    if (list) {
      const idx = list.findIndex((m) => m.telegram_msg_id === msgId);
      if (idx >= 0) {
        const msg = list[idx];
        const prev = Array.isArray(msg.reactions) ? msg.reactions.map((r) => ({ ...r })) : [];
        let nextReactions = prev
          .map((r) => (r.chosen ? { ...r, chosen: false, count: Math.max(0, r.count - 1) } : r))
          .filter((r) => r.count > 0);
        if (emoticon) {
          const existing = nextReactions.find((r) => r.emoticon === emoticon);
          if (existing) {
            existing.chosen = true;
            existing.count += 1;
          } else {
            nextReactions.push({ emoticon, documentId: null, count: 1, chosen: true });
          }
        }
        const nextList = [...list];
        nextList[idx] = { ...msg, reactions: nextReactions };
        messagesByChat.value[key] = nextList;
      }
    }
    const data = await apiFetch<{ ok: boolean; reactions?: MessengerMessage['reactions'] | null }>(
      `/messages/${encodeURIComponent(accId)}/${encodeURIComponent(peerId)}/${msgId}/react`,
      { method: 'POST', body: JSON.stringify({ emoticon }) },
    );
    if (Array.isArray(data?.reactions) && messagesByChat.value[key]) {
      const cur = messagesByChat.value[key];
      const idx = cur.findIndex((m) => m.telegram_msg_id === msgId);
      if (idx >= 0) {
        const next = [...cur];
        next[idx] = { ...next[idx], reactions: data.reactions };
        messagesByChat.value[key] = next;
      }
    }
  }

  async function forwardMessages(toPeerId: string, msgIds: number[]) {
    if (!activeAccountId.value || !activePeerId.value || !toPeerId || !msgIds.length) return;
    await apiFetch(
      `/messages/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(activePeerId.value)}/forward`,
      { method: 'POST', body: JSON.stringify({ to_peer_id: toPeerId, msg_ids: msgIds }) },
    );
    await fetchDialogs();
  }

  async function togglePinDialog(peerId: string, pinned: boolean) {
    if (!activeAccountId.value) return;
    await apiFetch(`/dialogs/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(peerId)}/pin`, {
      method: 'POST',
      body: JSON.stringify({ pinned }),
    });
    await fetchDialogs();
  }

  async function toggleArchiveDialog(peerId: string, archived: boolean) {
    if (!activeAccountId.value) return;
    if (archived) clearChatAlert(activeAccountId.value, peerId);
    await apiFetch(`/dialogs/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(peerId)}/archive`, {
      method: 'POST',
      body: JSON.stringify({ archived }),
    });
    await fetchDialogs();
  }

  async function toggleMuteDialog(peerId: string, muted: boolean) {
    if (!activeAccountId.value) return;
    if (muted) clearChatAlert(activeAccountId.value, peerId);
    await apiFetch(`/dialogs/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(peerId)}/mute`, {
      method: 'POST',
      body: JSON.stringify({ muted }),
    });
    const dlg = dialogs.value.find((d) => d.account_id === activeAccountId.value && d.peer_id === peerId);
    if (dlg) dlg.is_muted = muted;
  }

  async function startChatByQuery(query: string) {
    if (!activeAccountId.value || !query.trim()) return null;
    const data = await apiFetch<{ ok: boolean; peer_id: string; title: string; username: string | null }>(
      '/dialogs/resolve',
      {
        method: 'POST',
        body: JSON.stringify({ account_id: activeAccountId.value, query: query.trim() }),
      },
    );
    await fetchDialogs();
    if (data.peer_id) await selectChat(data.peer_id);
    return data;
  }

  async function updateDialogTags(peerId: string, tagIds: string[]) {
    if (!activeAccountId.value) return;
    const data = await apiFetch<{ ok: boolean; tags: ChatTag[] }>(
      `/dialogs/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(peerId)}/tags`,
      { method: 'PUT', body: JSON.stringify({ tag_ids: tagIds }) },
    );
    const dlg = dialogs.value.find((d) => d.account_id === activeAccountId.value && d.peer_id === peerId);
    if (dlg) dlg.tags = data.tags || [];
    const ctx = customerContextByChat.value[chatKey(activeAccountId.value, peerId)];
    if (ctx) ctx.tags = data.tags || [];
  }

  async function createTag(name: string, color: string) {
    const data = await apiFetch<{ ok: boolean; tag: ChatTag }>('/tags', {
      method: 'POST',
      body: JSON.stringify({ name, color }),
    });
    await fetchTags();
    return data.tag;
  }

  async function saveCrmTemplate(payload: { id?: string; title: string; shortcut?: string; description?: string; body: string }) {
    if (payload.id) {
      await apiFetch(`/crm-quick-replies/${encodeURIComponent(payload.id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    } else {
      await apiFetch('/crm-quick-replies', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }
    await fetchQuickReplies();
  }

  async function deleteCrmTemplate(id: string) {
    await apiFetch(`/crm-quick-replies/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await fetchQuickReplies();
  }

  async function linkCustomerToDialog(peerId: string, customerId: string) {
    if (!activeAccountId.value) return;
    await apiFetch(
      `/dialogs/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(peerId)}/link-customer`,
      { method: 'POST', body: JSON.stringify({ customer_id: customerId }) },
    );
    await Promise.all([
      fetchDialogs({ preserveCount: true }),
      fetchCustomerContext(activeAccountId.value, peerId, { force: true }),
    ]);
  }

  async function createCustomerFromDialog(peerId: string, firstName?: string) {
    if (!activeAccountId.value) return;
    await apiFetch(
      `/dialogs/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(peerId)}/create-customer`,
      { method: 'POST', body: JSON.stringify({ first_name: firstName }) },
    );
    await Promise.all([
      fetchDialogs({ preserveCount: true }),
      fetchCustomerContext(activeAccountId.value, peerId, { force: true }),
    ]);
  }

  async function blockPeer(peerId: string) {
    if (!activeAccountId.value) return;
    await apiFetch(`/dialogs/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(peerId)}/block`, {
      method: 'POST',
    });
    const dlg = dialogs.value.find((d) => d.account_id === activeAccountId.value && d.peer_id === peerId);
    if (dlg) dlg.is_tg_blocked = true;
    await fetchCustomerContext(activeAccountId.value, peerId, { force: true });
  }

  async function unblockPeer(peerId: string) {
    if (!activeAccountId.value) return;
    await apiFetch(`/dialogs/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(peerId)}/unblock`, {
      method: 'POST',
    });
    const dlg = dialogs.value.find((d) => d.account_id === activeAccountId.value && d.peer_id === peerId);
    if (dlg) dlg.is_tg_blocked = false;
    await fetchCustomerContext(activeAccountId.value, peerId, { force: true });
  }

  async function syncTelegramBlocks() {
    if (!activeAccountId.value) return { total_blocked_tg: 0, crm_created: 0, crm_already_blocked: 0 };
    const data = await apiFetch<{
      ok: boolean;
      total_blocked_tg: number;
      crm_created: number;
      crm_already_blocked: number;
    }>('/blocks/sync', {
      method: 'POST',
      body: JSON.stringify({ account_id: activeAccountId.value }),
    });
    await fetchDialogs({ preserveCount: true });
    if (activePeerId.value) await fetchCustomerContext(activeAccountId.value, activePeerId.value, { force: true });
    return data;
  }

  async function deleteDialogHistory(peerId: string, revoke: boolean) {
    if (!activeAccountId.value) return;
    const accId = activeAccountId.value;
    await apiFetch(
      `/dialogs/${encodeURIComponent(accId)}/${encodeURIComponent(peerId)}/history?revoke=${revoke ? '1' : '0'}`,
      { method: 'DELETE' },
    );
    dialogs.value = dialogs.value.filter((d) => !(d.account_id === accId && d.peer_id === peerId));
    delete messagesByChat.value[chatKey(accId, peerId)];
    clearChatAlert(accId, peerId);
    if (activePeerId.value === peerId) activePeerId.value = '';
  }

  let lastTypingSentAt = 0;
  function notifyTyping(action: 'typing' | 'record_voice' | 'cancel' = 'typing') {
    if (!activeAccountId.value || !activePeerId.value) return;
    const now = Date.now();
    if (action === 'typing' && now - lastTypingSentAt < 4000) return;
    lastTypingSentAt = now;
    void apiFetch(
      `/messages/${encodeURIComponent(activeAccountId.value)}/${encodeURIComponent(activePeerId.value)}/typing`,
      { method: 'POST', body: JSON.stringify({ action }) },
    ).catch(() => {});
    sendPresenceHeartbeat(action !== 'cancel');
  }

  function sendPresenceHeartbeat(typing = false, leave = false) {
    const adminStore = useAdminStore();
    const staffName = (adminStore as any).staffName || 'Менеджер';
    void apiFetch('/presence', {
      method: 'POST',
      body: JSON.stringify({
        account_id: activeAccountId.value || null,
        peer_id: activePeerId.value || null,
        staff_key: myStaffKey.value,
        staff_name: staffName,
        typing,
        leave,
      }),
    }).catch(() => {});
  }

  function appendOrUpdateMessage(accountId: string, peerId: string, msg: MessengerMessage) {
    const key = chatKey(accountId, peerId);
    const list = messagesByChat.value[key] || [];
    const idx = list.findIndex((m) => m.telegram_msg_id === msg.telegram_msg_id);
    if (idx >= 0) {
      const next = [...list];
      next[idx] = {
        ...next[idx],
        ...msg,
        local_preview_url: msg.local_preview_url ?? next[idx].local_preview_url,
      };
      messagesByChat.value[key] = next;
    } else {
      messagesByChat.value[key] = [...list, msg].sort((a, b) => {
        const aTemp = a.telegram_msg_id < 0;
        const bTemp = b.telegram_msg_id < 0;
        if (aTemp !== bTemp) return aTemp ? 1 : -1;
        if (aTemp && bTemp) return b.telegram_msg_id - a.telegram_msg_id;
        return a.telegram_msg_id - b.telegram_msg_id;
      });
    }
  }

  // --- SSE подключение ---
  async function connectSse() {
    if (eventSource) return;
    try {
      const { ticket } = await apiFetch<{ ticket: string }>('/events/ticket', { method: 'POST' });
      const es = new EventSource(`/api/admin/crm/messenger/events?ticket=${encodeURIComponent(ticket)}`);
      eventSource = es;

      es.addEventListener('connected', (ev: MessageEvent) => {
        sseConnected.value = true;
        try {
          const parsed = JSON.parse(ev.data);
          if (parsed.presence) presenceByChat.value = parsed.presence;
        } catch { /* ignore */ }
        if (hasConnectedSseOnce) {
          // Подтягиваем сообщения/диалоги, которые могли прийти во время краткого обрыва SSE
          if (activeAccountId.value) {
            void fetchDialogs().catch(() => {});
            if (activePeerId.value) {
              void fetchMessages(activeAccountId.value, activePeerId.value, { sync: false }).catch(() => {});
            }
          }
        }
        hasConnectedSseOnce = true;
      });

      es.addEventListener('message:new', (ev: MessageEvent) => {
        try {
          const { accountId, peerId, message, unreadCount } = JSON.parse(ev.data);
          const key = chatKey(accountId, peerId);
          if (message?.direction === 'in' && typingByChat.value[key]) {
            delete typingByChat.value[key];
          }
          appendOrUpdateMessage(accountId, peerId, message);
          const isCurrentOpen = isActiveChatVisible.value
            && accountId === activeAccountId.value
            && peerId === activePeerId.value
            && typeof document !== 'undefined'
            && document.visibilityState === 'visible';
          const dlgForNotif = dialogs.value.find((d) => d.account_id === accountId && d.peer_id === peerId);
          const isMutedChat = Boolean(dlgForNotif?.is_muted);
          if (message.direction === 'in' && !isCurrentOpen && !isMutedChat) {
            markChatAlert(accountId, peerId);
            if (!isDndActive.value) {
              if (soundEnabled.value) playChatMessageSound();
              pushIncomingToast({
                accountId,
                peerId,
                title: dlgForNotif?.title || 'Новое сообщение',
                text: message.text || '',
                mediaType: message.media_type || null,
                orderNumber: dlgForNotif?.active_order_number ?? null,
              });
            }
            maybeShowBrowserNotification(dlgForNotif?.title || 'Telegram', message.text || '', peerId);
          }
          // Если чат сейчас открыт и вкладка активна — отмечаем входящее прочитанным и в Telegram/БД
          if (isCurrentOpen && message.direction === 'in' && Number(message.telegram_msg_id) > 0) {
            void apiFetch(`/dialogs/${encodeURIComponent(accountId)}/${encodeURIComponent(peerId)}/read`, {
              method: 'POST',
              body: JSON.stringify({ max_id: Number(message.telegram_msg_id) }),
            }).catch(() => {});
          }
          // Обновляем список диалогов и счётчик
          const dlg = dialogs.value.find((d) => d.account_id === accountId && d.peer_id === peerId);
          if (dlg) {
            dlg.last_message_id = message.telegram_msg_id;
            dlg.last_message_text = message.text || '';
            dlg.last_message_media_type = message.media_type;
            dlg.last_message_out = message.direction === 'out';
            dlg.last_message_at = message.created_at;
            dlg.unread_count = isCurrentOpen ? 0 : Number(unreadCount ?? dlg.unread_count);
            dialogs.value = [...dialogs.value].sort((a, b) => {
              if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
              return String(b.last_message_at || '').localeCompare(String(a.last_message_at || ''));
            });
            recomputeAccountUnread(accountId);
          } else if (accountId === activeAccountId.value) {
            // Точечно подгружаем 1 новый/выпавший из топ-30 диалог вместо полной перезагрузки списка
            if (fullInitDone) {
              void lookupAndMergeDialog({ peerId }).then(() => recomputeAccountUnread(accountId));
            } else {
              void fetchAccounts();
            }
          } else {
            void fetchAccounts();
          }
        } catch { /* ignore */ }
      });

      es.addEventListener('message:edit', (ev: MessageEvent) => {
        try {
          const { accountId, peerId, message } = JSON.parse(ev.data);
          appendOrUpdateMessage(accountId, peerId, message);
        } catch { /* ignore */ }
      });

      es.addEventListener('message:delete', (ev: MessageEvent) => {
        try {
          const { accountId, peerId, messageIds } = JSON.parse(ev.data);
          const key = chatKey(accountId, peerId);
          const set = new Set((messageIds || []).map(Number));
          if (messagesByChat.value[key]) {
            messagesByChat.value[key] = messagesByChat.value[key].filter((m) => !set.has(m.telegram_msg_id));
          }
        } catch { /* ignore */ }
      });

      es.addEventListener('dialog:read_outbox', (ev: MessageEvent) => {
        try {
          const { accountId, peerId, maxId } = JSON.parse(ev.data);
          const dlg = dialogs.value.find((d) => d.account_id === accountId && d.peer_id === peerId);
          if (dlg) dlg.last_read_outbox_max_id = Math.max(dlg.last_read_outbox_max_id, Number(maxId || 0));
        } catch { /* ignore */ }
      });

      es.addEventListener('dialog:read_inbox', (ev: MessageEvent) => {
        try {
          const { accountId, peerId, unreadCount } = JSON.parse(ev.data);
          const nextUnread = Number(unreadCount || 0);
          const dlg = dialogs.value.find((d) => d.account_id === accountId && d.peer_id === peerId);
          if (dlg) {
            dlg.unread_count = nextUnread;
            recomputeAccountUnread(accountId);
          }
          if (nextUnread === 0) {
            clearChatAlert(accountId, peerId);
          }
        } catch { /* ignore */ }
      });

      es.addEventListener('peer:typing', (ev: MessageEvent) => {
        try {
          const { accountId, peerId, action } = JSON.parse(ev.data);
          const key = chatKey(accountId, peerId);
          if (!action || action === 'SendMessageCancelAction') {
            delete typingByChat.value[key];
          } else {
            typingByChat.value[key] = { action, expiresAt: Date.now() + 6000 };
          }
        } catch { /* ignore */ }
      });

      es.addEventListener('peer:status', (ev: MessageEvent) => {
        try {
          const { accountId, peerId, onlineStatus, lastSeenAt } = JSON.parse(ev.data);
          const dlg = dialogs.value.find((d) => d.account_id === accountId && d.peer_id === peerId);
          if (dlg) {
            dlg.online_status = onlineStatus;
            if (lastSeenAt) dlg.last_seen_at = lastSeenAt;
          }
        } catch { /* ignore */ }
      });

      es.addEventListener('message:reactions', (ev: MessageEvent) => {
        try {
          const { accountId, peerId, msgId, reactions } = JSON.parse(ev.data);
          const key = chatKey(accountId, peerId);
          const list = messagesByChat.value[key];
          if (list) {
            const idx = list.findIndex((m) => m.telegram_msg_id === Number(msgId));
            if (idx >= 0) {
              const next = [...list];
              next[idx] = { ...next[idx], reactions: reactions || [] };
              messagesByChat.value[key] = next;
            }
          }
        } catch { /* ignore */ }
      });

      es.addEventListener('presence:update', (ev: MessageEvent) => {
        try {
          const { accountId, peerId, viewers } = JSON.parse(ev.data);
          presenceByChat.value[chatKey(accountId, peerId)] = viewers || [];
          const dlg = dialogs.value.find((d) => d.account_id === accountId && d.peer_id === peerId);
          if (dlg) dlg.viewers = viewers || [];
        } catch { /* ignore */ }
      });

      let dialogsSyncDebounce: ReturnType<typeof setTimeout> | null = null;
      es.addEventListener('dialogs:synced', (ev: MessageEvent) => {
        try {
          const { accountId } = JSON.parse(ev.data);
          if (accountId === activeAccountId.value && fullInitDone) {
            if (dialogsSyncDebounce) clearTimeout(dialogsSyncDebounce);
            dialogsSyncDebounce = setTimeout(() => {
              dialogsSyncDebounce = null;
              void fetchDialogs({ preserveCount: true });
            }, 400);
          }
        } catch { /* ignore */ }
      });

      es.onerror = () => {
        sseConnected.value = false;
        es.close();
        eventSource = null;
        if (!reconnectTimer) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            void connectSse();
          }, 4000);
        }
      };
    } catch {
      sseConnected.value = false;
      if (!reconnectTimer) {
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          void connectSse();
        }, 6000);
      }
    }
  }

  function disconnectSse() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (presenceTimer) { clearInterval(presenceTimer); presenceTimer = null; }
    if (typingCleanupTimer) { clearInterval(typingCleanupTimer); typingCleanupTimer = null; }
    if (reminderTimer) { clearInterval(reminderTimer); reminderTimer = null; }
    if (eventSource) { eventSource.close(); eventSource = null; }
    sseConnected.value = false;
    sendPresenceHeartbeat(false, true);
  }

  let lightweightInitDone = false;
  let fullInitDone = false;
  let lightweightInitPromise: Promise<void> | null = null;
  let fullInitPromise: Promise<void> | null = null;

  function ensureBackgroundTimers() {
    if (!presenceTimer) {
      presenceTimer = setInterval(() => {
        if (isActiveChatVisible.value && activeAccountId.value && activePeerId.value) {
          sendPresenceHeartbeat(false);
        }
      }, 15_000);
    }
    if (!typingCleanupTimer) {
      typingCleanupTimer = setInterval(() => {
        const now = Date.now();
        for (const [k, v] of Object.entries(typingByChat.value)) {
          if (v.expiresAt <= now) delete typingByChat.value[k];
        }
      }, 1000);
    }
    if (!reminderTimer) {
      reminderTimer = setInterval(checkAndSendUnreadReminders, 30_000);
    }
  }

  async function init(opts: { lightweight?: boolean; force?: boolean } = {}) {
    const { lightweight = false, force = false } = opts;

    if (lightweight) {
      if (!force && (fullInitDone || lightweightInitDone)) return;
      if (fullInitPromise) return fullInitPromise;
      if (lightweightInitPromise) return lightweightInitPromise;
      lightweightInitPromise = (async () => {
        await fetchAccounts();
        lightweightInitDone = true;
        void connectSse();
        ensureBackgroundTimers();
      })().finally(() => {
        lightweightInitPromise = null;
      });
      return lightweightInitPromise;
    }

    if (!force && fullInitDone) return;
    if (fullInitPromise) return fullInitPromise;

    fullInitPromise = (async () => {
      // Если уже идёт lightweight init (из AdminLayout) — дожидаемся его, чтобы не дублировать /accounts
      if (lightweightInitPromise) {
        await lightweightInitPromise.catch(() => {});
      }
      const needAccounts = force || accounts.value.length === 0;
      const tasks: Promise<unknown>[] = [];
      if (needAccounts) tasks.push(fetchAccounts());
      if (force || tags.value.length === 0) tasks.push(fetchTags());
      if (tasks.length) await Promise.all(tasks);
      if (activeAccountId.value) {
        await Promise.all([
          fetchDialogs({ reset: true }),
          // При старте CRM грузим только CRM-шаблоны из SQLite — без MTProto Telegram Business!
          fetchQuickReplies({ includeBusiness: false }),
        ]);
      }
      lightweightInitDone = true;
      fullInitDone = true;
      void connectSse();
      ensureBackgroundTimers();
    })().finally(() => {
      fullInitPromise = null;
    });
    return fullInitPromise;
  }

  function findDialogByTarget(opts: {
    peerId?: string | null;
    telegramId?: string | null;
    customerId?: string | null;
    username?: string | null;
  } = {}): MessengerDialog | null {
    const cleanUser = opts.username ? opts.username.replace(/^@/, '').toLowerCase() : '';
    return (
      dialogs.value.find(
        (d) =>
          (opts.peerId && d.peer_id === String(opts.peerId))
          || (opts.telegramId && d.peer_id === String(opts.telegramId))
          || (opts.customerId && d.customer_id === opts.customerId)
          || (cleanUser && d.username && d.username.toLowerCase() === cleanUser),
      ) || null
    );
  }

  type UnifiedChatOpener = (opts: {
    accountId?: string | null;
    peerId?: string | null;
    telegramId?: string | null;
    customerId?: string | null;
    username?: string | null;
  }) => Promise<void> | void;
  let unifiedChatOpener: UnifiedChatOpener | null = null;

  function registerUnifiedChatOpener(handler: UnifiedChatOpener | null) {
    unifiedChatOpener = handler;
  }

  async function openChatInDrawer(opts: {
    accountId?: string | null;
    peerId?: string | null;
    telegramId?: string | null;
    customerId?: string | null;
    username?: string | null;
  } = {}) {
    if (unifiedChatOpener) {
      await unifiedChatOpener(opts);
      return;
    }
    drawerOpen.value = true;
    if (!accounts.value.length) {
      await init();
    } else if (opts.accountId && accounts.value.some((a) => a.id === opts.accountId) && activeAccountId.value !== opts.accountId) {
      activeAccountId.value = opts.accountId;
      await fetchDialogs();
    } else if (!dialogs.value.length && activeAccountId.value) {
      await fetchDialogs();
    }
    const target = await lookupAndMergeDialog(opts);
    if (target) {
      await selectChat(target.peer_id);
    } else if (opts.peerId || opts.telegramId) {
      await selectChat(String(opts.peerId || opts.telegramId));
    }
  }

  function closeDrawer() {
    drawerOpen.value = false;
  }

  return {
    accounts,
    activeAccountId,
    activeAccount,
    dialogs,
    dialogsTotal,
    hasMoreDialogs,
    remoteDialogsExhausted,
    loadingMoreDialogs,
    canLoadMoreDialogs,
    archivedCount,
    folders,
    tags,
    activePeerId,
    activeDialog,
    activeMessages,
    activeCustomerContext,
    customerContextByChat,
    activeQuickReplies,
    businessQuickRepliesLoaded,
    loadingBusinessQuickReplies,
    activePeerViewers,
    activePeerTyping,
    typingByChat,
    presenceByChat,
    draftsByChat,
    syncingActiveChat,
    alertChats,
    alertChatCount,
    incomingToasts,
    hasChatAlert,
    markChatAlert,
    clearChatAlert,
    pushIncomingToast,
    dismissIncomingToast,
    clearAllIncomingToasts,
    messagesByChat,
    hasMoreByChat,
    getDraft,
    setDraft,
    clearDraft,
    prefetchChat,
    filter,
    activeFolderId,
    activeTagId,
    searchQuery,
    loadingAccounts,
    loadingDialogs,
    loadingMessages,
    previewLoadingKey,
    syncingDialogs,
    sseConnected,
    isActiveChatVisible,
    setActiveChatVisible,
    loadPreviewMessages,
    cancelPreviewLoad,
    findDialogByTarget,
    registerUnifiedChatOpener,
    totalUnreadCount,
    drawerOpen,
    theme,
    soundEnabled,
    quickSendInstant,
    dndUntil,
    isDndActive,
    reminderEnabled,
    reminderSnoozedUntil,
    waitingDialogs,
    toggleReminder,
    snoozeReminders,
    setDndForMinutes,
    clearDnd,
    requestBrowserNotifications,
    blockPeer,
    unblockPeer,
    syncTelegramBlocks,
    deleteDialogHistory,
    apiFetch,
    init,
    connectSse,
    disconnectSse,
    fetchAccounts,
    fetchDialogs,
    loadMoreDialogs,
    lookupAndMergeDialog,
    syncDialogs,
    fetchMessages,
    searchMessagesInChat,
    fetchQuickReplies,
    fetchCustomerContext,
    fetchTags,
    selectChat,
    sendTextMessage,
    retryFailedMessage,
    sendOrderBarcode,
    markDialogRead,
    markActiveChatRead,
    searchGlobalMessages,
    sendPhotoMessage,
    sendFileMessage,
    sendVoiceMessage,
    sendDocumentByRef,
    sendTelegramQuickReply,
    editMessage,
    deleteMessage,
    batchDeleteMessages,
    pinMessage,
    reactToMessage,
    forwardMessages,
    togglePinDialog,
    toggleArchiveDialog,
    toggleMuteDialog,
    startChatByQuery,
    updateDialogTags,
    createTag,
    saveCrmTemplate,
    deleteCrmTemplate,
    linkCustomerToDialog,
    createCustomerFromDialog,
    notifyTyping,
    setTheme,
    toggleTheme,
    setQuickSendInstant,
    toggleSound,
    openChatInDrawer,
    closeDrawer,
  };
});

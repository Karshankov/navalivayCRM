import { describe, expect, it, beforeEach, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { mount } from '@vue/test-utils';
import { formatPeerTypingAction, getDialogWaitMinutes, isWithinReminderHours, renderCrmQuickReply, useMessengerStore } from '@/stores/messenger';
import { prepareOutgoingFormattedText, renderTelegramEntitiesHtml } from '@/utils/telegramFormat';
import CrmMessages from '@/views/admin/crm/CrmMessages.vue';

describe('useMessengerStore & CRM quick reply interpolation', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('interpolates {имя}, {заказ}, {сумма_заказа} and {баланс}', () => {
    const out = renderCrmQuickReply(
      'Привет, {имя}! Заказ {заказ} на {сумма_заказа} собран. Кэшбэк: {баланс} BYN.',
      {
        matched: true,
        customer: {
          id: 'c1',
          first_name: 'Александр',
          last_name: null,
          telegram_id: '123',
          telegram_username: 'alex',
          phone: null,
          client_number: 7,
          orders_count: 5,
          total_spent_byn: 250,
          discount_blocked_until: null,
        },
        cashback: { level: 2, rate: 5, balance_byn: 14.5, lifetime_spent_byn: 600, frozen: false },
        active_orders: [
          {
            id: 'o1',
            order_number: 21700,
            status: 'completed',
            delivery_type: 'pickup',
            delivery_address: null,
            final_amount: 42,
            payment_type: null,
            created_at: '2026-12-22',
          },
        ],
        tags: [],
      },
    );
    expect(out).toBe('Привет, Александр! Заказ #21700 на 42 BYN собран. Кэшбэк: 14.50 BYN.');
  });

  it('toggles theme, sound and computes totalUnreadCount across accounts', () => {
    const store = useMessengerStore();
    expect(store.theme).toBe('light');
    store.toggleTheme();
    expect(store.theme).toBe('dark');

    store.accounts = [
      {
        id: 'a1', label: 'A1', telegram_user_id: '1', username: 'a1', first_name: 'A1',
        last_name: null, phone: null, avatar_path: null, status: 'connected',
        connected: true, last_error: null, is_default: true, unread_total: 3,
      },
      {
        id: 'a2', label: 'A2', telegram_user_id: '2', username: 'a2', first_name: 'A2',
        last_name: null, phone: null, avatar_path: null, status: 'connected',
        connected: true, last_error: null, is_default: false, unread_total: 4,
      },
    ];
    expect(store.totalUnreadCount).toBe(7);
  });

  it('mounts CrmMessages cleanly with populated dialogs without runtime errors', () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, accounts: [], tags: [], dialogs: [], folders: [], total_unread: 0 }) })));
    const store = useMessengerStore();
    store.activeAccountId = 'acc_default';
    store.dialogs = [
      {
        account_id: 'acc_default',
        peer_id: '5000670859',
        customer_id: null,
        title: 'паўлік',
        username: 'pavlik',
        has_avatar: false,
        unread_count: 2,
        is_pinned: false,
        is_archived: false,
        folder_ids: [],
        last_message_id: 10,
        last_message_text: 'Привет',
        last_message_media_type: null,
        last_message_out: false,
        last_message_at: '2026-12-22 02:00:00',
        last_read_inbox_max_id: 8,
        last_read_outbox_max_id: 8,
        online_status: 'online',
        last_seen_at: null,
        active_orders_count: 1,
        active_delivery_count: 0,
        active_order_number: 21700,
        customer_total_orders: 3,
        tags: [],
        viewers: [],
      },
    ];
    const wrapper = mount(CrmMessages, {
      global: {
        stubs: { RouterLink: true },
        mocks: { $router: { push: vi.fn() } },
      },
    });
    expect(wrapper.text()).toContain('Выберите чат');
    expect(wrapper.text()).toContain('паўлік');
  });

  it('renders Telegram entities (bold, spoiler, custom emoji) safely and parses outgoing markup', () => {
    const html = renderTelegramEntitiesHtml(
      'Привет <script>🔥 мир',
      [
        { type: 'MessageEntityBold', offset: 0, length: 6 },
        { type: 'MessageEntityCustomEmoji', offset: 15, length: 2, documentId: '555123' },
        { type: 'MessageEntitySpoiler', offset: 18, length: 3 },
      ],
      { accountId: 'acc_default', token: 'tok' },
    );
    expect(html).toContain('<strong>Привет</strong>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('/api/admin/crm/messenger/custom-emoji/acc_default/555123');
    expect(html).toContain('class="tg-spoiler"');

    const plain = prepareOutgoingFormattedText('Обычный текст без разметки');
    expect(plain).toEqual({ text: 'Обычный текст без разметки', parseMode: 'plain' });

    const formatted = prepareOutgoingFormattedText('**Жирный** и ||секрет||');
    expect(formatted.parseMode).toBe('html');
    expect(formatted.text).toBe('<b>Жирный</b> и <tg-spoiler>секрет</tg-spoiler>');
  });

  it('evaluates smart unread reminder window (10:00-21:00 Minsk) and skips muted/archived chats', () => {
    // 07:00 UTC = 10:00 Minsk (inside)
    expect(isWithinReminderHours(new Date('2026-12-22T07:00:00Z'))).toBe(true);
    // 18:00 UTC = 21:00 Minsk (outside)
    expect(isWithinReminderHours(new Date('2026-12-22T18:00:00Z'))).toBe(false);
    // 06:59 UTC = 09:59 Minsk (outside)
    expect(isWithinReminderHours(new Date('2026-12-22T06:59:00Z'))).toBe(false);

    const nowMs = new Date('2026-12-22T12:12:00Z').getTime();
    expect(getDialogWaitMinutes({
      is_archived: false, is_muted: false, unread_count: 1, last_message_out: false, last_message_at: '2026-12-22 12:00:00',
    }, nowMs)).toBe(12);
    expect(getDialogWaitMinutes({
      is_archived: false, is_muted: true, unread_count: 1, last_message_out: false, last_message_at: '2026-12-22 12:00:00',
    }, nowMs)).toBe(0);
    expect(getDialogWaitMinutes({
      is_archived: true, is_muted: false, unread_count: 1, last_message_out: false, last_message_at: '2026-12-22 12:00:00',
    }, nowMs)).toBe(0);
  });

  it('formats Telegram typing actions and clears typing on cancel or incoming message', async () => {
    expect(formatPeerTypingAction('SendMessageTypingAction')).toBe('печатает…');
    expect(formatPeerTypingAction('SendMessageRecordAudioAction')).toBe('записывает голосовое…');
    expect(formatPeerTypingAction('SendMessageUploadPhotoAction')).toBe('отправляет фото…');
    expect(formatPeerTypingAction('SendMessageCancelAction')).toBe('');

    const listeners = new Map<string, (ev: MessageEvent) => void>();
    class FakeEventSource {
      onerror: (() => void) | null = null;
      addEventListener(type: string, cb: (ev: MessageEvent) => void) {
        listeners.set(type, cb);
      }
      close() {}
    }
    vi.stubGlobal('EventSource', FakeEventSource as any);
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true, ticket: 'test_ticket', accounts: [], dialogs: [], folders: [], total_unread: 0 }),
    })));

    const store = useMessengerStore();
    store.activeAccountId = 'acc_default';
    store.activePeerId = '5000670859';
    await store.connectSse();

    listeners.get('connected')?.({ data: JSON.stringify({ ok: true, presence: {} }) } as MessageEvent);
    expect(store.sseConnected).toBe(true);

    listeners.get('peer:typing')?.({
      data: JSON.stringify({ accountId: 'acc_default', peerId: '5000670859', action: 'SendMessageTypingAction' }),
    } as MessageEvent);
    expect(store.activePeerTyping).toBe('SendMessageTypingAction');

    listeners.get('peer:typing')?.({
      data: JSON.stringify({ accountId: 'acc_default', peerId: '5000670859', action: 'SendMessageCancelAction' }),
    } as MessageEvent);
    expect(store.activePeerTyping).toBeNull();

    listeners.get('peer:typing')?.({
      data: JSON.stringify({ accountId: 'acc_default', peerId: '5000670859', action: 'SendMessageTypingAction' }),
    } as MessageEvent);
    expect(store.activePeerTyping).toBe('SendMessageTypingAction');

    listeners.get('message:new')?.({
      data: JSON.stringify({
        accountId: 'acc_default',
        peerId: '5000670859',
        unreadCount: 1,
        message: {
          account_id: 'acc_default',
          peer_id: '5000670859',
          telegram_msg_id: 201,
          direction: 'in',
          sender_id: '5000670859',
          text: 'Привет в реальном времени!',
          entities: [],
          reply_to_msg_id: null,
          media_type: null,
          media_meta: null,
          reactions: [],
          is_edited: false,
          is_deleted: false,
          sent_by_employee_id: null,
          created_at: '2026-12-25 10:30:00',
        },
      }),
    } as MessageEvent);

    expect(store.activePeerTyping).toBeNull();
    expect(store.activeMessages.some((m) => m.telegram_msg_id === 201 && m.text === 'Привет в реальном времени!')).toBe(true);
    store.disconnectSse();
  });

  it('persists per-chat drafts and applies optimistic reactions instantly', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true, reactions: [{ emoticon: '🔥', documentId: null, count: 1, chosen: true }] }),
    })));
    const store = useMessengerStore();
    store.activeAccountId = 'acc_default';
    store.activePeerId = '5000670859';

    store.setDraft('acc_default', '5000670859', 'Черновик сообщения');
    expect(store.getDraft('acc_default', '5000670859')).toBe('Черновик сообщения');
    store.clearDraft('acc_default', '5000670859');
    expect(store.getDraft('acc_default', '5000670859')).toBe('');

    store.messagesByChat['acc_default:5000670859'] = [
      {
        account_id: 'acc_default',
        peer_id: '5000670859',
        telegram_msg_id: 301,
        direction: 'in',
        sender_id: '5000670859',
        text: 'Тест реакции',
        entities: [],
        reply_to_msg_id: null,
        media_type: null,
        media_meta: null,
        reactions: [],
        is_edited: false,
        is_deleted: false,
        sent_by_employee_id: null,
        created_at: '2026-12-25 14:00:00',
      },
    ];
    await store.reactToMessage(301, '🔥');
    expect(store.activeMessages[0].reactions).toEqual([
      { emoticon: '🔥', documentId: null, count: 1, chosen: true },
    ]);
  });

  it('tracks red alert state and incoming toast notifications on SSE incoming messages and clears them on read/open', async () => {
    const listeners = new Map<string, (ev: MessageEvent) => void>();
    class FakeEventSource {
      onerror: (() => void) | null = null;
      addEventListener(type: string, cb: (ev: MessageEvent) => void) {
        listeners.set(type, cb);
      }
      close() {}
    }
    vi.stubGlobal('EventSource', FakeEventSource as any);
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true, ticket: 't1', messages: [], has_more: false, matched: false, tags: [] }),
    })));

    const store = useMessengerStore();
    store.accounts = [
      {
        id: 'acc_1', label: 'Main', telegram_user_id: '1', username: 'main', first_name: 'Main',
        last_name: null, phone: null, avatar_path: null, status: 'connected', connected: true,
        last_error: null, is_default: true, unread_total: 0,
      },
    ];
    store.activeAccountId = 'acc_1';
    store.activePeerId = 'peer_other';
    store.dialogs = [
      {
        account_id: 'acc_1', peer_id: 'peer_alert', customer_id: 'c1', title: 'Иван', username: 'ivan',
        has_avatar: false, unread_count: 0, is_pinned: false, is_archived: false, is_muted: false,
        folder_ids: [], last_message_id: 1, last_message_text: '', last_message_media_type: null,
        last_message_out: false, last_message_at: '2026-12-29 10:00:00', last_read_inbox_max_id: 1,
        last_read_outbox_max_id: 1, online_status: 'online', last_seen_at: null,
        active_orders_count: 1, active_delivery_count: 0, active_order_number: 22100,
        customer_total_orders: 2, tags: [], viewers: [],
      },
      {
        account_id: 'acc_1', peer_id: 'peer_muted', customer_id: null, title: 'Muted', username: null,
        has_avatar: false, unread_count: 0, is_pinned: false, is_archived: false, is_muted: true,
        folder_ids: [], last_message_id: 1, last_message_text: '', last_message_media_type: null,
        last_message_out: false, last_message_at: '2026-12-29 09:00:00', last_read_inbox_max_id: 1,
        last_read_outbox_max_id: 1, online_status: 'offline', last_seen_at: null,
        active_orders_count: 0, active_delivery_count: 0, active_order_number: null,
        customer_total_orders: 0, tags: [], viewers: [],
      },
    ];

    await store.connectSse();

    // Incoming message on unmuted non-active chat triggers red alert + toast
    listeners.get('message:new')?.({
      data: JSON.stringify({
        accountId: 'acc_1',
        peerId: 'peer_alert',
        unreadCount: 1,
        message: {
          account_id: 'acc_1', peer_id: 'peer_alert', telegram_msg_id: 50, direction: 'in',
          sender_id: 'peer_alert', text: 'Подскажите по заказу!', entities: [], reply_to_msg_id: null,
          media_type: null, media_meta: null, reactions: [], is_edited: false, is_deleted: false,
          sent_by_employee_id: null, created_at: '2026-12-29 10:05:00',
        },
      }),
    } as MessageEvent);

    expect(store.hasChatAlert('acc_1', 'peer_alert')).toBe(true);
    expect(store.incomingToasts).toHaveLength(1);
    expect(store.incomingToasts[0].title).toBe('Иван');
    expect(store.incomingToasts[0].orderNumber).toBe(22100);
    expect(store.incomingToasts[0].text).toBe('Подскажите по заказу!');

    // Second message from same peer updates existing toast instead of duplicating
    listeners.get('message:new')?.({
      data: JSON.stringify({
        accountId: 'acc_1',
        peerId: 'peer_alert',
        unreadCount: 2,
        message: {
          account_id: 'acc_1', peer_id: 'peer_alert', telegram_msg_id: 51, direction: 'in',
          sender_id: 'peer_alert', text: 'Жду ответ', entities: [], reply_to_msg_id: null,
          media_type: null, media_meta: null, reactions: [], is_edited: false, is_deleted: false,
          sent_by_employee_id: null, created_at: '2026-12-29 10:06:00',
        },
      }),
    } as MessageEvent);
    expect(store.incomingToasts).toHaveLength(1);
    expect(store.incomingToasts[0].text).toBe('Жду ответ');

    // Muted chat does NOT trigger alert or toast
    listeners.get('message:new')?.({
      data: JSON.stringify({
        accountId: 'acc_1',
        peerId: 'peer_muted',
        unreadCount: 1,
        message: {
          account_id: 'acc_1', peer_id: 'peer_muted', telegram_msg_id: 60, direction: 'in',
          sender_id: 'peer_muted', text: 'Тихое сообщение', entities: [], reply_to_msg_id: null,
          media_type: null, media_meta: null, reactions: [], is_edited: false, is_deleted: false,
          sent_by_employee_id: null, created_at: '2026-12-29 10:07:00',
        },
      }),
    } as MessageEvent);
    expect(store.hasChatAlert('acc_1', 'peer_muted')).toBe(false);
    expect(store.incomingToasts).toHaveLength(1);

    // Marking dialog read clears alert, toast, and unread_count
    await store.markDialogRead('peer_alert', 'acc_1');
    expect(store.hasChatAlert('acc_1', 'peer_alert')).toBe(false);
    expect(store.incomingToasts).toHaveLength(0);
    expect(store.dialogs.find((d) => d.peer_id === 'peer_alert')?.unread_count).toBe(0);

    // Re-trigger alert and verify dialog:read_inbox SSE clears it
    store.markChatAlert('acc_1', 'peer_alert');
    expect(store.hasChatAlert('acc_1', 'peer_alert')).toBe(true);
    listeners.get('dialog:read_inbox')?.({
      data: JSON.stringify({ accountId: 'acc_1', peerId: 'peer_alert', unreadCount: 0 }),
    } as MessageEvent);
    expect(store.hasChatAlert('acc_1', 'peer_alert')).toBe(false);

    store.disconnectSse();
  });
});

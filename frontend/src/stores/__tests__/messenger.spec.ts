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

  it('deduplicates init(), skips dialogs/quick-replies in lightweight mode, and keeps Telegram Business lazy', async () => {
    const calledUrls: string[] = [];
    vi.stubGlobal('EventSource', class {
      onerror: (() => void) | null = null;
      addEventListener() {}
      close() {}
    } as any);
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('/accounts')) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            accounts: [{
              id: 'acc_1', label: 'Main', telegram_user_id: '1', username: 'main', first_name: 'Main',
              last_name: null, phone: null, avatar_path: null, status: 'connected', connected: true,
              last_error: null, is_default: true, unread_total: 3,
            }],
          }),
        };
      }
      if (url.includes('/dialogs?')) {
        return { ok: true, json: async () => ({ ok: true, dialogs: [], total: 0, has_more: false, folders: [], total_unread: 3 }) };
      }
      if (url.includes('/quick-replies/')) {
        return { ok: true, json: async () => ({ ok: true, crm_templates: [], telegram_business: [], business_loaded: url.includes('includeBusiness=1') }) };
      }
      return { ok: true, json: async () => ({ ok: true, tags: [], ticket: 't1' }) };
    }));

    const store = useMessengerStore();
    // 1. Lightweight init (на страницах вне Заказов/Чатов): только /accounts + SSE, ноль /dialogs и /quick-replies
    await Promise.all([store.init({ lightweight: true }), store.init({ lightweight: true })]);
    expect(calledUrls.filter((u) => u.includes('/accounts'))).toHaveLength(1);
    expect(calledUrls.some((u) => u.includes('/dialogs?'))).toBe(false);
    expect(calledUrls.some((u) => u.includes('/quick-replies/'))).toBe(false);

    // 2. Полный init (вход в Заказы/Чаты) с параллельным дублем: /accounts не дублируется, /dialogs ровно 1 раз с limit=30, quick-replies без includeBusiness=1
    await Promise.all([store.init(), store.init()]);
    expect(calledUrls.filter((u) => u.includes('/accounts'))).toHaveLength(1);
    const dialogCalls = calledUrls.filter((u) => u.includes('/dialogs?'));
    expect(dialogCalls).toHaveLength(1);
    expect(dialogCalls[0]).toContain('limit=30');
    expect(dialogCalls[0]).toContain('offset=0');
    const qrCalls = calledUrls.filter((u) => u.includes('/quick-replies/'));
    expect(qrCalls).toHaveLength(1);
    expect(qrCalls[0]).not.toContain('includeBusiness=1');

    // 3. Повторный full init без force не шлёт повторных запросов
    const countBefore = calledUrls.length;
    await store.init();
    expect(calledUrls.length).toBe(countBefore);

    store.disconnectSse();
  });

  it('paginates dialogs by 30, loads more from SQLite then Telegram sync-more, and avoids redundant GetHistory sync', async () => {
    const calledUrls: string[] = [];
    const makeDlg = (idx: number) => ({
      account_id: 'acc_1',
      peer_id: `peer_${idx}`,
      customer_id: null,
      title: `Клиент ${idx}`,
      username: `user_${idx}`,
      has_avatar: false,
      has_photo: false,
      unread_count: 0,
      is_pinned: false,
      is_archived: false,
      folder_ids: [],
      last_message_id: 1000 - idx,
      last_message_text: `Сообщение ${idx}`,
      last_message_media_type: null,
      last_message_out: true,
      last_message_at: '2026-12-30 12:00:00',
      last_read_inbox_max_id: 0,
      last_read_outbox_max_id: 0,
      online_status: 'offline',
      last_seen_at: null,
      active_orders_count: 0,
      active_delivery_count: 0,
      active_order_number: null,
      customer_total_orders: 0,
      tags: [],
      viewers: [],
    });

    const page1 = Array.from({ length: 30 }, (_, i) => makeDlg(i + 1));
    const page2 = [makeDlg(31), makeDlg(32)];
    let syncedRemote = false;

    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('/dialogs/sync-more')) {
        syncedRemote = true;
        return { ok: true, json: async () => ({ ok: true, synced: 1, remote_has_more: false }) };
      }
      if (url.includes('/dialogs/lookup')) {
        return { ok: true, json: async () => ({ ok: true, dialog: makeDlg(99) }) };
      }
      if (url.includes('/dialogs?')) {
        const u = new URL(url, 'http://localhost');
        const offset = Number(u.searchParams.get('offset') || 0);
        if (offset === 0) {
          return { ok: true, json: async () => ({ ok: true, dialogs: page1, total: 32, has_more: true, folders: [], total_unread: 0 }) };
        }
        if (offset === 30) {
          return { ok: true, json: async () => ({ ok: true, dialogs: page2, total: 32, has_more: false, folders: [], total_unread: 0 }) };
        }
        return {
          ok: true,
          json: async () => ({
            ok: true,
            dialogs: syncedRemote ? [makeDlg(33)] : [],
            total: syncedRemote ? 33 : 32,
            has_more: false,
            folders: [],
            total_unread: 0,
          }),
        };
      }
      if (url.includes('/messages/acc_1/peer_1')) {
        const msgs = Array.from({ length: 20 }, (_, i) => ({
          account_id: 'acc_1', peer_id: 'peer_1', telegram_msg_id: i + 1, direction: 'in',
          sender_id: 'peer_1', text: `Msg ${i + 1}`, entities: [], reply_to_msg_id: null,
          media_type: null, media_meta: null, reactions: [], is_edited: false, is_deleted: false,
          sent_by_employee_id: null, created_at: '2026-12-30 12:00:00',
        }));
        return { ok: true, json: async () => ({ ok: true, messages: msgs, has_more: false }) };
      }
      if (url.includes('/messages/acc_1/peer_2')) {
        return { ok: true, json: async () => ({ ok: true, messages: [], has_more: false }) };
      }
      return { ok: true, json: async () => ({ ok: true, matched: false, tags: [] }) };
    }));

    const store = useMessengerStore();
    store.accounts = [{
      id: 'acc_1', label: 'Main', telegram_user_id: '1', username: 'main', first_name: 'Main',
      last_name: null, phone: null, avatar_path: null, status: 'connected', connected: true,
      last_error: null, is_default: true, unread_total: 0,
    }];
    store.activeAccountId = 'acc_1';
    store.sseConnected = true;

    // 1. Первая загрузка: ровно 30 диалогов, hasMoreDialogs = true
    await store.fetchDialogs();
    expect(store.dialogs).toHaveLength(30);
    expect(store.hasMoreDialogs).toBe(true);
    expect(store.canLoadMoreDialogs).toBe(true);

    // 2. Первое нажатие «Загрузить ещё 30»: добирает из локального SQLite (без sync-more)
    await store.loadMoreDialogs();
    expect(store.dialogs).toHaveLength(32);
    expect(store.hasMoreDialogs).toBe(false);
    expect(calledUrls.some((u) => u.includes('/dialogs/sync-more'))).toBe(false);

    // 3. Второе нажатие «Загрузить ещё 30»: SQLite исчерпан → идёт sync-more в Telegram, добавляет peer_33 и закрывает кнопку
    await store.loadMoreDialogs();
    expect(calledUrls.some((u) => u.includes('/dialogs/sync-more'))).toBe(true);
    expect(store.dialogs).toHaveLength(33);
    expect(store.remoteDialogsExhausted).toBe(true);
    expect(store.canLoadMoreDialogs).toBe(false);

    // 4. lookupAndMergeDialog подтягивает диалог вне загруженных 30 (например, при клике из карточки заказа)
    const found = await store.lookupAndMergeDialog({ peerId: 'peer_99' });
    expect(found?.peer_id).toBe('peer_99');
    expect(store.dialogs.some((d) => d.peer_id === 'peer_99')).toBe(true);

    // 5. loadPreviewMessages читает ТОЛЬКО SQLite (без sync=1)
    await store.loadPreviewMessages('acc_1', 'peer_2');
    const previewCalls = calledUrls.filter((u) => u.includes('/messages/acc_1/peer_2'));
    expect(previewCalls).toHaveLength(1);
    expect(previewCalls[0]).not.toContain('sync=1');

    // 6. Повторный selectChat при живом SSE и >=15 свежих сообщениях не дёргает sync=1 повторно
    await store.selectChat('peer_1');
    await Promise.resolve();
    const syncCallsFirst = calledUrls.filter((u) => u.includes('/messages/acc_1/peer_1') && u.includes('sync=1'));
    expect(syncCallsFirst).toHaveLength(1);

    await store.selectChat('peer_1');
    await Promise.resolve();
    const syncCallsSecond = calledUrls.filter((u) => u.includes('/messages/acc_1/peer_1') && u.includes('sync=1'));
    expect(syncCallsSecond).toHaveLength(1);
  });
});

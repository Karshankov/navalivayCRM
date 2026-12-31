import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import CrmOrdersChatsWorkspace from '@/views/admin/crm/CrmOrdersChatsWorkspace.vue';
import ClientContextPanel from '@/components/admin/messenger/ClientContextPanel.vue';
import MessengerIncomingToasts from '@/components/admin/messenger/MessengerIncomingToasts.vue';
import OrderBoardSpotlight from '@/components/admin/crm/OrderBoardSpotlight.vue';
import { useMessengerStore } from '@/stores/messenger';
import { useCrmStore } from '@/stores/crm';
import { useOrdersChatsWorkspaceStore } from '@/stores/ordersChatsWorkspace';
import { HOVER_OPEN_DELAY_MS } from '@/config/ordersChatsWorkspace';

let wrapper: VueWrapper | undefined;

function mockMatchMedia(matchesFineHover = true) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('hover: hover') ? matchesFineHover : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

function seedMessengerStore(store: ReturnType<typeof useMessengerStore>) {
  store.accounts = [
    {
      id: 'acc_1',
      label: 'Main',
      telegram_user_id: '1',
      username: 'main_acc',
      first_name: 'Main',
      last_name: null,
      phone: null,
      avatar_path: null,
      status: 'connected',
      connected: true,
      last_error: null,
      is_default: true,
      unread_total: 2,
    },
  ];
  store.activeAccountId = 'acc_1';
  store.dialogs = [
    {
      account_id: 'acc_1',
      peer_id: 'peer_1',
      customer_id: 'cust_1',
      title: 'Мария',
      username: 'mariya',
      has_avatar: false,
      unread_count: 2,
      is_pinned: false,
      is_archived: false,
      folder_ids: [],
      last_message_id: 11,
      last_message_text: 'А заказ сегодня будет?',
      last_message_media_type: null,
      last_message_out: false,
      last_message_at: '2026-12-26 14:27:00',
      last_read_inbox_max_id: 9,
      last_read_outbox_max_id: 9,
      online_status: 'online',
      last_seen_at: null,
      active_orders_count: 1,
      active_delivery_count: 0,
      active_order_number: 21198,
      customer_total_orders: 3,
      tags: [],
      viewers: [],
    },
    {
      account_id: 'acc_1',
      peer_id: 'peer_2',
      customer_id: 'cust_2',
      title: 'Артём',
      username: 'artem',
      has_avatar: false,
      unread_count: 0,
      is_pinned: false,
      is_archived: false,
      folder_ids: [],
      last_message_id: 22,
      last_message_text: 'Ок, принял, спасибо',
      last_message_media_type: null,
      last_message_out: true,
      last_message_at: '2026-12-26 13:58:00',
      last_read_inbox_max_id: 22,
      last_read_outbox_max_id: 22,
      online_status: 'recently',
      last_seen_at: null,
      active_orders_count: 0,
      active_delivery_count: 0,
      active_order_number: null,
      customer_total_orders: 1,
      tags: [],
      viewers: [],
    },
  ];
  store.messagesByChat['acc_1:peer_1'] = [
    {
      account_id: 'acc_1',
      peer_id: 'peer_1',
      telegram_msg_id: 11,
      direction: 'in',
      sender_id: 'peer_1',
      text: 'А заказ сегодня будет?',
      entities: [],
      reply_to_msg_id: null,
      media_type: null,
      media_meta: null,
      reactions: [],
      is_edited: false,
      is_deleted: false,
      sent_by_employee_id: null,
      created_at: '2026-12-26 14:27:00',
    },
  ];
  store.messagesByChat['acc_1:peer_2'] = [
    {
      account_id: 'acc_1',
      peer_id: 'peer_2',
      telegram_msg_id: 22,
      direction: 'out',
      sender_id: null,
      text: 'Ок, принял, спасибо',
      entities: [],
      reply_to_msg_id: null,
      media_type: null,
      media_meta: null,
      reactions: [],
      is_edited: false,
      is_deleted: false,
      sent_by_employee_id: null,
      created_at: '2026-12-26 13:58:00',
    },
  ];
}

async function mountWorkspace(initialPath = '/admin/crm/orders') {
  const fetchSpy = vi.fn(async (url: string) => {
    if (String(url).includes('/accounts')) {
      return { ok: true, json: async () => ({ ok: true, accounts: useMessengerStore().accounts }) };
    }
    if (String(url).includes('/dialogs')) {
      return { ok: true, json: async () => ({ ok: true, dialogs: useMessengerStore().dialogs, folders: [], total_unread: 2 }) };
    }
    return { ok: true, json: async () => ({ ok: true, tags: [], messages: [], has_more: false }) };
  });
  vi.stubGlobal('fetch', fetchSpy);

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/admin/crm/orders', name: 'CrmOrders', component: CrmOrdersChatsWorkspace, meta: { workspaceKey: 'crm-orders-chats' } },
      { path: '/admin/crm/messages', name: 'CrmMessages', component: CrmOrdersChatsWorkspace, meta: { workspaceKey: 'crm-orders-chats' } },
      { path: '/admin/crm/orders/:id', name: 'CrmOrderDetail', component: { template: '<div />' } },
    ],
  });
  await router.push(initialPath);
  await router.isReady();

  wrapper = mount(CrmOrdersChatsWorkspace, {
    global: {
      plugins: [router],
      stubs: {
        CrmOrders: {
          name: 'CrmOrders',
          props: { inactive: Boolean },
          template: '<div data-test="stub-orders" :data-inactive="String(inactive)"><button data-test="order-action-btn" @click="$emit(\'orderClicked\')">Выдать</button></div>',
        },
        AccountAuthModal: true,
        AccountManagerModal: true,
        AnalyticsModal: true,
        AutomationsModal: true,
        CustomerHubModal: true,
        OrderCreateModal: true,
        CustomerCashbackModal: true,
      },
    },
  });
  seedMessengerStore(useMessengerStore());
  await flushPromises();
  return { router, fetchSpy };
}

describe('CrmOrdersChatsWorkspace integration', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
    mockMatchMedia(true);
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true, configurable: true });
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('opens Orders in collapsed mode, keeps CrmOrders mounted across mode switches, and syncs URL via router.replace', async () => {
    const { router } = await mountWorkspace('/admin/crm/orders');
    const workspace = useOrdersChatsWorkspaceStore();
    expect(workspace.mode).toBe('collapsed');
    expect(wrapper!.find('.tg-crm-shell--collapsed').exists()).toBe(true);
    expect(wrapper!.find('[data-test="stub-orders"]').attributes('data-inactive')).toBe('false');

    await wrapper!.find('[data-peer-id="peer_1"]').trigger('click');
    await flushPromises();

    expect(workspace.mode).toBe('expanded');
    expect(router.currentRoute.value.path).toBe('/admin/crm/messages');
    expect(wrapper!.find('[data-test="stub-orders"]').attributes('data-inactive')).toBe('true');

    await wrapper!.get('[data-test="orders-dismiss-shield"]').trigger('pointerdown');
    await wrapper!.get('[data-test="orders-dismiss-shield"]').trigger('click');
    await flushPromises();

    expect(workspace.mode).toBe('collapsed');
    expect(router.currentRoute.value.path).toBe('/admin/crm/orders');
  });

  it('shows real message history in hover preview without mutating activePeerId, drafts, URL, or marking read, then commits on click', async () => {
    const { router, fetchSpy } = await mountWorkspace('/admin/crm/orders');
    const messenger = useMessengerStore();
    const workspace = useOrdersChatsWorkspaceStore();

    messenger.activePeerId = 'peer_1';
    messenger.setDraft('acc_1', 'peer_1', 'Черновик для Марии');

    await wrapper!.find('[data-peer-id="peer_2"]').trigger('mouseenter');
    vi.advanceTimersByTime(HOVER_OPEN_DELAY_MS);
    await flushPromises();

    expect(workspace.mode).toBe('preview');
    expect(workspace.previewPeerId).toBe('peer_2');
    expect(messenger.activePeerId).toBe('peer_1');
    expect(messenger.getDraft('acc_1', 'peer_1')).toBe('Черновик для Марии');
    expect(router.currentRoute.value.path).toBe('/admin/crm/orders');
    expect(wrapper!.text()).toContain('Ок, принял, спасибо');
    expect(wrapper!.find('[data-test="preview-open-hint"]').exists()).toBe(true);
    expect(fetchSpy.mock.calls.some(([u]) => String(u).includes('/read'))).toBe(false);

    // Click inside preview feed commits previewPeerId ('peer_2') into expanded
    await wrapper!.find('.tg-center--preview').trigger('click');
    await flushPromises();

    expect(workspace.mode).toBe('expanded');
    expect(messenger.activePeerId).toBe('peer_2');
    expect(router.currentRoute.value.path).toBe('/admin/crm/messages');
  });

  it('does not auto-mark SSE incoming message read while chats are collapsed', async () => {
    await mountWorkspace('/admin/crm/orders');
    const messenger = useMessengerStore();
    const listeners = new Map<string, (ev: MessageEvent) => void>();
    class FakeEventSource {
      onerror: (() => void) | null = null;
      addEventListener(type: string, cb: (ev: MessageEvent) => void) { listeners.set(type, cb); }
      close() {}
    }
    vi.stubGlobal('EventSource', FakeEventSource as any);
    messenger.activePeerId = 'peer_1';
    messenger.setActiveChatVisible(false);
    await messenger.connectSse();

    const fetchMock = vi.mocked(fetch);
    fetchMock.mockClear();

    listeners.get('message:new')?.({
      data: JSON.stringify({
        accountId: 'acc_1',
        peerId: 'peer_1',
        unreadCount: 3,
        message: {
          account_id: 'acc_1',
          peer_id: 'peer_1',
          telegram_msg_id: 99,
          direction: 'in',
          sender_id: 'peer_1',
          text: 'Новое сообщение пока вы в заказах',
          entities: [],
          reply_to_msg_id: null,
          media_type: null,
          media_meta: null,
          reactions: [],
          is_edited: false,
          is_deleted: false,
          sent_by_employee_id: null,
          created_at: '2026-12-26 14:35:00',
        },
      }),
    } as MessageEvent);
    await flushPromises();

    expect(messenger.dialogs[0].unread_count).toBe(3);
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/read'))).toBe(false);
    messenger.disconnectSse();
  });

  it('routes openChatInDrawer calls into the unified left panel instead of opening MessengerDrawer', async () => {
    await mountWorkspace('/admin/crm/orders');
    const messenger = useMessengerStore();
    const workspace = useOrdersChatsWorkspaceStore();

    await messenger.openChatInDrawer({ customerId: 'cust_2' });
    await flushPromises();

    expect(messenger.drawerOpen).toBe(false);
    expect(workspace.mode).toBe('expanded');
    expect(messenger.activePeerId).toBe('peer_2');
  });

  it('handles Escape priority: closes narrow client drawer before collapsing expanded chats', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 1024, writable: true, configurable: true });
    await mountWorkspace('/admin/crm/messages');
    const workspace = useOrdersChatsWorkspaceStore();
    workspace.narrowClientDrawerOpen = true;
    await flushPromises();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();
    expect(workspace.narrowClientDrawerOpen).toBe(false);
    expect(workspace.mode).toBe('expanded');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();
    expect(workspace.mode).toBe('collapsed');
  });

  it('commits previewPeerId when clicking empty area in .tg-left during preview', async () => {
    await mountWorkspace('/admin/crm/orders');
    const messenger = useMessengerStore();
    const workspace = useOrdersChatsWorkspaceStore();

    await wrapper!.find('[data-peer-id="peer_2"]').trigger('mouseenter');
    vi.advanceTimersByTime(HOVER_OPEN_DELAY_MS);
    await flushPromises();
    expect(workspace.mode).toBe('preview');
    expect(workspace.previewPeerId).toBe('peer_2');

    await wrapper!.find('.tg-dialog-list').trigger('click');
    await flushPromises();
    expect(workspace.mode).toBe('expanded');
    expect(messenger.activePeerId).toBe('peer_2');
  });

  it('cancels pending hover open when pointer leaves chats panel onto focus-dock', async () => {
    await mountWorkspace('/admin/crm/orders');
    const workspace = useOrdersChatsWorkspaceStore();

    const dock = document.createElement('div');
    dock.setAttribute('data-focus-dock', 'true');
    document.body.appendChild(dock);

    await wrapper!.find('[data-peer-id="peer_1"]').trigger('mouseenter');
    await wrapper!.find('.crm-unified-chats-panel').trigger('pointerleave', { relatedTarget: dock });
    vi.advanceTimersByTime(HOVER_OPEN_DELAY_MS + 50);
    await flushPromises();

    expect(workspace.mode).toBe('collapsed');
    dock.remove();
  });

  it('removes duplicate left-sidebar controls, highlights unread incoming chats with red alert class, and supports collapsed alert jump', async () => {
    await mountWorkspace('/admin/crm/orders');
    const messenger = useMessengerStore();
    const workspace = useOrdersChatsWorkspaceStore();

    // Unread incoming chat peer_1 pulses red right in collapsed mode
    const peer1Collapsed = wrapper!.find('[data-peer-id="peer_1"]');
    expect(peer1Collapsed.classes()).toContain('tg-dialog-item--alert');
    expect(peer1Collapsed.find('.tg-unread-pill--alert').exists()).toBe(true);
    expect(wrapper!.find('[data-peer-id="peer_2"]').classes()).not.toContain('tg-dialog-item--alert');

    // Collapsed header shows red alert jump pill; clicking jumps into peer_1 in expanded mode
    const jumpPill = wrapper!.find('[data-test="collapsed-alert-jump"]');
    expect(jumpPill.exists()).toBe(true);
    await jumpPill.trigger('click');
    await flushPromises();

    expect(workspace.mode).toBe('expanded');
    expect(messenger.activePeerId).toBe('peer_1');
    expect(wrapper!.find('[data-peer-id="peer_1"]').classes()).not.toContain('tg-dialog-item--alert');

    // No duplicate controls in expanded left sidebar: no .tg-acc-stack, no .tg-tag-strip, no Archive tab in .tg-tabs
    expect(wrapper!.find('.tg-acc-stack').exists()).toBe(false);
    expect(wrapper!.find('.tg-tag-strip').exists()).toBe(false);
    const tabLabels = wrapper!.findAll('.tg-tab').map((t) => t.text());
    expect(tabLabels.some((l) => l.includes('Архив'))).toBe(false);

    // Header active order pill appears for peer_1 (#21198)
    const orderPill = wrapper!.find('[data-test="chat-header-order-pill"]');
    expect(orderPill.exists()).toBe(true);
    expect(orderPill.text()).toContain('#21198');

    // Open dropdown menu: no duplicate theme switch, single account management entry
    await wrapper!.find('.tg-menu-wrap button').trigger('click');
    await flushPromises();
    expect(document.body.querySelector('.tg-theme-seg')).toBeNull();
    expect(document.body.querySelector('[data-test="menu-add-account"]')).toBeNull();
    expect(document.body.querySelector('[data-test="menu-manage-accounts"]')).not.toBeNull();
  });

  it('shows MessengerIncomingToasts on incoming message and opens target chat in unified workspace on click', async () => {
    const fetchSpy = vi.fn(async (url: string) => {
      if (String(url).includes('/accounts')) {
        return { ok: true, json: async () => ({ ok: true, accounts: useMessengerStore().accounts }) };
      }
      if (String(url).includes('/dialogs')) {
        return { ok: true, json: async () => ({ ok: true, dialogs: useMessengerStore().dialogs, folders: [], total_unread: 2 }) };
      }
      return { ok: true, json: async () => ({ ok: true, tags: [], messages: [], has_more: false }) };
    });
    vi.stubGlobal('fetch', fetchSpy);

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/admin/crm/orders', name: 'CrmOrders', component: CrmOrdersChatsWorkspace, meta: { workspaceKey: 'crm-orders-chats' } },
        { path: '/admin/crm/messages', name: 'CrmMessages', component: CrmOrdersChatsWorkspace, meta: { workspaceKey: 'crm-orders-chats' } },
      ],
    });
    await router.push('/admin/crm/orders');
    await router.isReady();

    wrapper = mount(
      {
        components: { CrmOrdersChatsWorkspace, MessengerIncomingToasts },
        template: '<div><CrmOrdersChatsWorkspace /><MessengerIncomingToasts /></div>',
      },
      {
        global: {
          plugins: [router],
          stubs: {
            CrmOrders: {
              name: 'CrmOrders',
              props: { inactive: Boolean },
              template: '<div data-test="stub-orders" :data-inactive="String(inactive)" />',
            },
            AccountAuthModal: true,
            AccountManagerModal: true,
            AnalyticsModal: true,
            AutomationsModal: true,
            CustomerHubModal: true,
            OrderCreateModal: true,
            CustomerCashbackModal: true,
          },
        },
      },
    );
    const messenger = useMessengerStore();
    const workspace = useOrdersChatsWorkspaceStore();
    seedMessengerStore(messenger);
    await flushPromises();

    messenger.pushIncomingToast({
      accountId: 'acc_1',
      peerId: 'peer_2',
      title: 'Артём',
      text: 'Здравствуйте, можно забрать сегодня?',
      mediaType: null,
      orderNumber: 21999,
    });
    await flushPromises();

    const toastEl = document.body.querySelector('[data-test="messenger-incoming-toast"]') as HTMLElement | null;
    expect(toastEl).not.toBeNull();
    expect(toastEl?.textContent).toContain('Артём');
    expect(toastEl?.textContent).toContain('#21999');

    toastEl!.click();
    await flushPromises();

    expect(messenger.incomingToasts).toHaveLength(0);
    expect(workspace.mode).toBe('expanded');
    expect(messenger.activePeerId).toBe('peer_2');
    expect(wrapper.find('.tg-qr-bar').exists()).toBe(false);
  });
});

describe('ClientContextPanel race safety & openOrder', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('ignores stale /notes response when switching clients quickly and collapses workspace on openOrder', async () => {
    let resolveFirstNotes!: (val: any) => void;
    const firstNotesPromise = new Promise((r) => { resolveFirstNotes = r; });

    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.includes('/notes/acc_1/peer_1')) {
        return firstNotesPromise;
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          ok: true,
          notes: [{ id: 'n2', author_name: 'Admin', body: 'Заметка peer_2', created_at: '2026-12-26 12:00:00' }],
        }),
      });
    }));

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/admin/crm/orders', component: { template: '<div />' } },
        { path: '/admin/crm/orders/:id', component: { template: '<div />' } },
      ],
    });
    await router.push('/admin/crm/orders');
    await router.isReady();

    const messenger = useMessengerStore();
    const workspace = useOrdersChatsWorkspaceStore();
    workspace.isWorkspaceMounted = true;
    workspace.expandChats();
    messenger.activeAccountId = 'acc_1';
    messenger.activePeerId = 'peer_1';
    messenger.customerContextByChat['acc_1:peer_1'] = {
      matched: true,
      customer: {
        id: 'c1', first_name: 'Мария', last_name: null, telegram_id: 'peer_1', telegram_username: 'mariya',
        phone: null, client_number: 1, orders_count: 1, total_spent_byn: 50, discount_blocked_until: null,
      },
      active_orders: [{
        id: 'ord_77', order_number: 77, status: 'new', delivery_type: 'pickup',
        delivery_address: null, final_amount: 50, payment_type: null, created_at: '2026-12-26',
      }],
      tags: [],
    };
    messenger.customerContextByChat['acc_1:peer_2'] = {
      matched: true,
      customer: {
        id: 'c2', first_name: 'Артём', last_name: null, telegram_id: 'peer_2', telegram_username: 'artem',
        phone: null, client_number: 2, orders_count: 0, total_spent_byn: 0, discount_blocked_until: null,
      },
      tags: [],
    };

    const panel = mount(ClientContextPanel, {
      props: { closable: true },
      global: { plugins: [router] },
    });

    // Trigger notes for peer_1, then switch to peer_2 before peer_1 resolves
    await panel.findAll('.tg-cp-tabs button')[2]!.trigger('click');
    messenger.activePeerId = 'peer_2';
    await flushPromises();

    resolveFirstNotes({
      ok: true,
      json: async () => ({
        ok: true,
        notes: [{ id: 'n1', author_name: 'Admin', body: 'Устаревшая заметка peer_1', created_at: '2026-12-26 11:00:00' }],
      }),
    });
    await flushPromises();

    expect(panel.text()).toContain('Заметка peer_2');
    expect(panel.text()).not.toContain('Устаревшая заметка peer_1');

    // Switch back to peer_1 and open active order -> collapses chats & highlights order on Orders board
    messenger.activePeerId = 'peer_1';
    await flushPromises();
    await panel.findAll('.tg-cp-tabs button')[0]!.trigger('click');
    await flushPromises();
    const openBtn = panel.find('[data-test="cp-active-order-open"]');
    await openBtn.trigger('click');
    await flushPromises();

    expect(workspace.mode).toBe('collapsed');
    expect(workspace.spotlightOrder?.orderId).toBe('ord_77');
    expect(workspace.spotlightOrder?.orderNumber).toBe(77);
    panel.unmount();
  });

  it('reloads /shared-media for the new client when switching activePeerId while on Media tab', async () => {
    const fetchSpy = vi.fn(async (url: string) => {
      if (String(url).includes('/shared-media/acc_1/peer_2')) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            photos: [],
            files: [],
            links: [{ telegram_msg_id: 55, url: 'https://navalivay.by/order', created_at: '2026-12-26' }],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({ ok: true, photos: [], files: [], links: [], notes: [] }),
      };
    });
    vi.stubGlobal('fetch', fetchSpy);

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }],
    });
    await router.push('/admin/crm/messages');
    await router.isReady();

    const messenger = useMessengerStore();
    messenger.activeAccountId = 'acc_1';
    messenger.activePeerId = 'peer_1';
    messenger.customerContextByChat['acc_1:peer_1'] = { matched: false, tags: [] };
    messenger.customerContextByChat['acc_1:peer_2'] = { matched: false, tags: [] };

    const panel = mount(ClientContextPanel, {
      props: { closable: true },
      global: { plugins: [router] },
    });

    await panel.findAll('.tg-cp-tabs button')[1]!.trigger('click');
    await flushPromises();
    expect(fetchSpy.mock.calls.some(([u]) => String(u).includes('/shared-media/acc_1/peer_1'))).toBe(true);

    messenger.activePeerId = 'peer_2';
    await flushPromises();
    expect(fetchSpy.mock.calls.some(([u]) => String(u).includes('/shared-media/acc_1/peer_2'))).toBe(true);
    expect(panel.text()).not.toContain('https://navalivay.by/order');
    await panel.findAll('.tg-cp-subtabs button')[2]!.trigger('click');
    expect(panel.text()).toContain('https://navalivay.by/order');
    panel.unmount();
  });

  it('opens full profile from avatar/name, hides create-order button, shows red cashback rate, red active order with open/cancel, and 1.5s board spotlight', async () => {
    const mockCtx = {
      matched: true,
      customer: {
        id: 'c1', first_name: 'Павел', last_name: null, telegram_id: 'peer_1', telegram_username: 'pavel',
        phone: '+375291234567', client_number: 2550, orders_count: 3, pos_sales_count: 2,
        purchases_count: 5, total_spent_byn: 263, avg_check_byn: 52.6,
        last_purchase_at: '2026-12-20 15:00:00', discount_blocked_until: null,
      },
      cashback: { level: 1, rate: 3, balance_byn: 7.11, lifetime_spent_byn: 263, frozen: false },
      active_orders: [{
        id: 'ord_1', order_number: 21198, status: 'new', delivery_type: 'pickup',
        delivery_address: null, final_amount: 18, payment_type: null, created_at: '2026-12-29',
      }],
      recent_orders: [{
        id: 'ord_0', order_number: 21000, status: 'delivered', delivery_type: 'pickup',
        final_amount: 50, created_at: '2026-12-20',
      }],
      tags: [],
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).includes('/customer-context/')) {
        return { ok: true, json: async () => ({ ok: true, ...mockCtx }) };
      }
      return { ok: true, json: async () => ({ ok: true, notes: [] }) };
    }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }],
    });
    await router.push('/admin/crm/messages');
    await router.isReady();

    const messenger = useMessengerStore();
    const crmStore = useCrmStore();
    const workspace = useOrdersChatsWorkspaceStore();
    workspace.isWorkspaceMounted = true;
    workspace.expandChats();
    const updateOrderSpy = vi.spyOn(crmStore, 'updateOrder').mockResolvedValue({ id: 'ord_1', status: 'cancelled' } as any);

    messenger.activeAccountId = 'acc_1';
    messenger.activePeerId = 'peer_1';
    messenger.tags = [{ id: 'tag_vip', name: 'VIP', color: '#f59e0b' }];
    messenger.customerContextByChat['acc_1:peer_1'] = mockCtx;

    const panel = mount(ClientContextPanel, {
      props: { closable: true },
      global: { plugins: [router] },
    });
    await flushPromises();

    // Create Order & separate Profile buttons are removed
    expect(panel.find('[data-test="cp-create-order"]').exists()).toBe(false);
    expect(panel.find('[data-test="cp-open-profile"]').exists()).toBe(false);

    // Avatar & Name open full customer profile modal with prefilled username/id
    await panel.find('[data-test="cp-avatar-profile-btn"]').trigger('click');
    await panel.find('[data-test="cp-name-profile-btn"]').trigger('click');
    const profileEmits = panel.emitted('openProfile');
    expect(profileEmits).toHaveLength(2);
    expect(profileEmits?.[0]?.[0]).toEqual({
      customerId: 'c1',
      username: 'pavel',
      telegramId: 'peer_1',
      customerName: 'Павел',
    });

    // Cashback row shows "Кэшбэк" + red "3%" (NO "Ур. 1") + balance + pencil edit
    const cbRow = panel.find('[data-test="cp-cashback-row"]');
    expect(cbRow.text()).toContain('7,11 BYN');
    expect(cbRow.text()).not.toContain('Ур.');
    expect(panel.find('[data-test="cp-cashback-rate"]').text()).toBe('3%');
    await panel.find('[data-test="cp-cashback-edit"]').trigger('click');
    expect(panel.emitted('openCashback')).toHaveLength(1);

    // Purchases summary card
    const purchasesCard = panel.find('[data-test="cp-purchases-card"]');
    expect(purchasesCard.text()).toContain('263 BYN');
    expect(purchasesCard.text()).toContain('Заказов');
    expect(purchasesCard.text()).toContain('Покупок');
    expect(purchasesCard.text()).toContain('в кассе: 2');
    expect(purchasesCard.text()).toContain('52,6 BYN');

    // Active order card has red gradient class, no grey header above it, "— Активный заказ", white status pill, left-aligned price, and ONLY Open + Cancel Order buttons
    expect(panel.text()).not.toContain('Активные заказы (1)');
    const activeCard = panel.find('[data-test="cp-active-order-card"]');
    expect(activeCard.classes()).toContain('tg-client-order--active');
    expect(activeCard.text()).toContain('#21198');
    expect(activeCard.text()).toContain('— Активный заказ');
    expect(activeCard.find('[data-test="cp-active-order-status"]').text().trim()).toBe('Новый');
    expect(activeCard.find('[data-test="cp-active-order-price"]').text().trim()).toBe('18 BYN');
    expect(activeCard.find('[data-test="cp-active-order-open"]').text().trim()).toBe('Открыть');
    expect(activeCard.find('[data-test="cp-active-order-cancel"]').text().trim()).toBe('Отменить заказ');

    // Clicking "Отменить заказ" calls crmStore.updateOrder(id, { status: 'cancelled' })
    await activeCard.find('[data-test="cp-active-order-cancel"]').trigger('click');
    await flushPromises();
    expect(updateOrderSpy).toHaveBeenCalledWith('ord_1', { status: 'cancelled' });

    // Open ⋯ menu opposite avatar -> open Tags / Order History / Restrictions subviews
    await panel.find('[data-test="cp-more-btn"]').trigger('click');
    await panel.find('[data-test="cp-more-tags"]').trigger('click');
    expect(panel.find('[data-test="cp-subview-tags"]').text()).toContain('VIP');
    await panel.find('[data-test="cp-subview-back"]').trigger('click');

    await panel.find('[data-test="cp-more-btn"]').trigger('click');
    await panel.find('[data-test="cp-more-history"]').trigger('click');
    expect(panel.find('[data-test="cp-subview-history"]').text()).toContain('#21000');
    await panel.find('[data-test="cp-subview-back"]').trigger('click');

    await panel.find('[data-test="cp-more-btn"]').trigger('click');
    await panel.find('[data-test="cp-more-restrictions"]').trigger('click');
    expect(panel.find('[data-test="cp-subview-restrictions"]').text()).toContain('Заблокировать только в CRM');

    panel.unmount();

    // Verify OrderBoardSpotlight shows for 1.5s and auto-clears
    vi.useFakeTimers();
    const orderEl = document.createElement('article');
    orderEl.setAttribute('data-order-id', 'ord_1');
    orderEl.getBoundingClientRect = () => ({
      left: 260, top: 180, width: 300, height: 140, right: 560, bottom: 320, x: 260, y: 180, toJSON: () => ({}),
    });
    orderEl.scrollIntoView = vi.fn();
    document.body.appendChild(orderEl);

    const spotWrapper = mount(OrderBoardSpotlight, {
      global: { plugins: [router] },
    });
    workspace.highlightOrderOnBoard({ orderId: 'ord_1', orderNumber: 21198 });
    await flushPromises();

    vi.advanceTimersByTime(250);
    await flushPromises();
    const spotOverlay = document.body.querySelector('[data-test="order-board-spotlight"]');
    expect(spotOverlay).not.toBeNull();
    expect(spotOverlay?.textContent).toContain('Заказ #21198');

    vi.advanceTimersByTime(1550);
    await flushPromises();
    expect(document.body.querySelector('[data-test="order-board-spotlight"]')).toBeNull();
    expect(workspace.spotlightOrder).toBeNull();

    spotWrapper.unmount();
    orderEl.remove();
    vi.useRealTimers();
  });

  it('displays calm account restrictions directly under avatar/name when present and opens full profile on click', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, notes: [] }) })));
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }],
    });
    await router.push('/admin/crm/messages');
    await router.isReady();

    const messenger = useMessengerStore();
    messenger.activeAccountId = 'acc_1';
    messenger.activePeerId = 'peer_1';
    messenger.customerContextByChat['acc_1:peer_1'] = {
      matched: true,
      customer: {
        id: 'c1', first_name: 'Иван', last_name: null, telegram_id: 'peer_1', telegram_username: 'ivan',
        phone: null, client_number: 10, orders_count: 1, total_spent_byn: 25, discount_blocked_until: '2027-01-15 20:59:59',
      },
      cashback: { level: 1, rate: 3, balance_byn: 2, lifetime_spent_byn: 25, frozen: true },
      active_block: { id: 'b1', reason: 'Спам', block_until: '2027-01-20 00:00:00' },
      invite_ban: { id: 'ib1', reason: 'Фейки' },
      discount_block: { blocked: true, until: '2027-01-15 20:59:59', comment: 'Нарушение' },
      card_payment_blocked: true,
      tags: [],
    };

    const panel = mount(ClientContextPanel, {
      props: { closable: true },
      global: { plugins: [router] },
    });
    await flushPromises();

    expect(panel.findAll('[data-test="cp-account-restrictions"]')).toHaveLength(1);
    const box = panel.find('[data-test="cp-account-restrictions"]');
    expect(box.exists()).toBe(true);
    expect(box.text()).toContain('Заблокирован в CRM');
    expect(box.text()).toContain('Спам');
    expect(box.text()).toContain('Кэшбэк заморожен');
    expect(box.text()).toContain('Нарушение');
    expect(box.text()).toContain('Запрещено приглашать');
    expect(box.text()).toContain('Фейки');
    expect(box.text()).toContain('Оплата картой запрещена');

    await box.find('[data-restriction="crm_block"]').trigger('click');
    expect(panel.emitted('openProfile')).toHaveLength(1);
    panel.unmount();
  });

  it('renders quick replies inside ClientContextPanel with title+description, gear manage toggle, create/edit modal and delete confirmation', async () => {
    localStorage.removeItem('navalivay_messenger_cp_qr_tab');
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/quick-replies/acc_1')) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            crm_templates: [
              { id: 'tpl_1', title: 'Приветствие', shortcut: 'hello', description: 'Первым сообщением новому клиенту', body: 'Здравствуйте, {имя}!', category: 'general' },
              { id: 'tpl_2', title: 'Заказ готовится', shortcut: null, description: '', body: 'Ваш заказ {заказ} в сборке', category: 'general' },
              { id: 'tpl_3', title: 'Баланс кэшбэка', shortcut: 'bal', description: 'Когда клиент спрашивает про бонусы', body: 'На балансе {баланс} BYN', category: 'general' },
            ],
            telegram_business: [
              { id: 101, name: 'addr', count: 1, topMessage: 1, text: 'Минск, ул. Примерная 1' },
            ],
          }),
        };
      }
      return { ok: true, json: async () => ({ ok: true, notes: [] }) };
    }));
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }],
    });
    await router.push('/admin/crm/messages');
    await router.isReady();

    const messenger = useMessengerStore();
    messenger.activeAccountId = 'acc_1';
    messenger.activePeerId = 'peer_1';
    await messenger.fetchQuickReplies();
    messenger.customerContextByChat['acc_1:peer_1'] = {
      matched: true,
      customer: {
        id: 'c1', first_name: 'Анна', last_name: null, telegram_id: 'peer_1', telegram_username: 'anna',
        phone: null, client_number: 12, orders_count: 2, total_spent_byn: 80, discount_blocked_until: null,
      },
      cashback: { level: 1, rate: 3, balance_byn: 4.5, lifetime_spent_byn: 80, frozen: false },
      tags: [],
    };
    const saveSpy = vi.spyOn(messenger, 'saveCrmTemplate').mockResolvedValue(undefined as any);
    const deleteSpy = vi.spyOn(messenger, 'deleteCrmTemplate').mockResolvedValue(undefined as any);

    const panel = mount(ClientContextPanel, {
      props: { closable: true },
      global: { plugins: [router] },
      attachTo: document.body,
    });
    await flushPromises();

    // По умолчанию иконки редактирования и удаления скрыты, показаны только заголовок и описание (или превью текста)
    const qrCard = panel.find('[data-test="cp-quick-replies-card"]');
    expect(qrCard.exists()).toBe(true);
    expect(qrCard.find('[data-test="cp-qr-edit-btn"]').exists()).toBe(false);
    expect(qrCard.find('[data-test="cp-qr-delete-btn"]').exists()).toBe(false);

    const rows = qrCard.findAll('[data-test="cp-qr-crm-row"]');
    expect(rows).toHaveLength(3);
    expect(rows[0].text()).toContain('Приветствие');
    expect(rows[0].find('[data-test="cp-qr-crm-desc"]').text()).toBe('Первым сообщением новому клиенту');
    expect(rows[1].find('[data-test="cp-qr-crm-desc"]').text()).toBe('Ваш заказ {заказ} в сборке');
    expect(rows[2].find('[data-test="cp-qr-crm-desc"]').text()).toBe('Когда клиент спрашивает про бонусы');

    // Клик по карточке в обычном режиме отправляет/вставляет ответ
    await rows[0].find('[data-test="cp-qr-crm-select"]').trigger('click');
    expect(panel.emitted('selectCrm')?.[0]?.[0]).toMatchObject({ id: 'tpl_1', title: 'Приветствие' });

    // Кнопка «Создать шаблон» открывает модалку с полем описания и сохраняет шаблон
    await qrCard.find('[data-test="cp-qr-create-btn"]').trigger('click');
    await flushPromises();
    expect(panel.emitted('qrModalOpenChange')?.at(-1)).toEqual([true]);
    const titleInput = document.body.querySelector('[data-test="qr-modal-title"]') as HTMLInputElement;
    const descInput = document.body.querySelector('[data-test="qr-modal-description"]') as HTMLInputElement;
    const bodyInput = document.body.querySelector('[data-test="qr-modal-body"]') as HTMLTextAreaElement;
    expect(titleInput).toBeTruthy();
    expect(descInput).toBeTruthy();
    titleInput.value = 'Спасибо';
    titleInput.dispatchEvent(new Event('input'));
    descInput.value = 'После выдачи заказа';
    descInput.dispatchEvent(new Event('input'));
    bodyInput.value = 'Спасибо за покупку, {имя}!';
    bodyInput.dispatchEvent(new Event('input'));
    await flushPromises();
    (document.body.querySelector('[data-test="qr-modal-save"]') as HTMLButtonElement).click();
    await flushPromises();
    expect(saveSpy).toHaveBeenCalledWith({
      id: undefined,
      title: 'Спасибо',
      shortcut: undefined,
      description: 'После выдачи заказа',
      body: 'Спасибо за покупку, {имя}!',
    });

    // Нажатие на шестерёнку включает режим настройки и показывает иконки редактирования/удаления
    await qrCard.find('[data-test="cp-qr-manage-btn"]').trigger('click');
    await flushPromises();
    expect(qrCard.find('[data-test="cp-qr-edit-btn"]').exists()).toBe(true);
    expect(qrCard.find('[data-test="cp-qr-delete-btn"]').exists()).toBe(true);

    // Редактирование существующего шаблона открывает модалку с предзаполненными данными
    await rows[1].find('[data-test="cp-qr-edit-btn"]').trigger('click');
    await flushPromises();
    const editTitle = document.body.querySelector('[data-test="qr-modal-title"]') as HTMLInputElement;
    const editDesc = document.body.querySelector('[data-test="qr-modal-description"]') as HTMLInputElement;
    expect(editTitle.value).toBe('Заказ готовится');
    editTitle.value = 'Заказ в сборке';
    editTitle.dispatchEvent(new Event('input'));
    editDesc.value = 'Когда передали на сборку';
    editDesc.dispatchEvent(new Event('input'));
    await flushPromises();
    (document.body.querySelector('[data-test="qr-modal-save"]') as HTMLButtonElement).click();
    await flushPromises();
    expect(saveSpy).toHaveBeenLastCalledWith({
      id: 'tpl_2',
      title: 'Заказ в сборке',
      shortcut: undefined,
      description: 'Когда передали на сборку',
      body: 'Ваш заказ {заказ} в сборке',
    });

    // Удаление через двухшаговое подтверждение в строке
    await rows[2].find('[data-test="cp-qr-delete-btn"]').trigger('click');
    await flushPromises();
    expect(deleteSpy).not.toHaveBeenCalled();
    await qrCard.find('[data-test="cp-qr-delete-confirm"]').trigger('click');
    await flushPromises();
    expect(deleteSpy).toHaveBeenCalledWith('tpl_3');

    // Переключение на Telegram Business
    await qrCard.find('[data-test="cp-qr-tab-business"]').trigger('click');
    await flushPromises();
    expect(qrCard.find('[data-test="cp-qr-create-btn"]').exists()).toBe(false);
    expect(qrCard.find('[data-test="cp-qr-manage-btn"]').exists()).toBe(false);
    const bizBtn = qrCard.find('[data-test="cp-qr-business-select"]');
    expect(bizBtn.exists()).toBe(true);
    expect(bizBtn.text()).toContain('/addr');
    await bizBtn.trigger('click');
    expect(panel.emitted('selectBusiness')?.[0]?.[0]).toMatchObject({ id: 101, name: 'addr' });

    panel.unmount();
  });

  it('renders load-more-30 button, skips avatar <img> when has_photo is false, and lazy-loads Telegram Business replies only on tab click', async () => {
    localStorage.removeItem('navalivay_messenger_cp_qr_tab');
    const calledUrls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('/quick-replies/acc_1')) {
        const incBiz = url.includes('includeBusiness=1');
        return {
          ok: true,
          json: async () => ({
            ok: true,
            crm_templates: [{ id: 'tpl_1', title: 'Привет', shortcut: null, description: '', body: 'Привет!', category: 'general' }],
            telegram_business: incBiz ? [{ id: 7, name: 'hi', count: 1, topMessage: 1, text: 'Бизнес-ответ' }] : [],
            business_loaded: incBiz,
          }),
        };
      }
      if (url.includes('/dialogs?')) {
        const u = new URL(url, 'http://localhost');
        const offset = Number(u.searchParams.get('offset') || 0);
        if (offset === 0) {
          return {
            ok: true,
            json: async () => ({
              ok: true,
              dialogs: [{
                account_id: 'acc_1', peer_id: 'peer_nophoto', customer_id: null, title: 'Без фото', username: 'nophoto',
                has_avatar: false, has_photo: false, unread_count: 0, is_pinned: false, is_archived: false,
                folder_ids: [], last_message_id: 1, last_message_text: 'hi', last_message_media_type: null,
                last_message_out: true, last_message_at: '2026-12-30 12:00:00', last_read_inbox_max_id: 0,
                last_read_outbox_max_id: 0, online_status: 'offline', last_seen_at: null,
                active_orders_count: 0, active_delivery_count: 0, active_order_number: null,
                customer_total_orders: 0, tags: [], viewers: [],
              }],
              total: 35,
              has_more: true,
              folders: [],
              total_unread: 0,
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({
            ok: true,
            dialogs: [{
              account_id: 'acc_1', peer_id: 'peer_more', customer_id: null, title: 'Второй', username: 'second',
              has_avatar: false, has_photo: true, unread_count: 0, is_pinned: false, is_archived: false,
              folder_ids: [], last_message_id: 2, last_message_text: 'hello', last_message_media_type: null,
              last_message_out: true, last_message_at: '2026-12-30 11:00:00', last_read_inbox_max_id: 0,
              last_read_outbox_max_id: 0, online_status: 'offline', last_seen_at: null,
              active_orders_count: 0, active_delivery_count: 0, active_order_number: null,
              customer_total_orders: 0, tags: [], viewers: [],
            }],
            total: 35,
            has_more: false,
            folders: [],
            total_unread: 0,
          }),
        };
      }
      return { ok: true, json: async () => ({ ok: true, notes: [], tags: [], ticket: 't1', accounts: [] }) };
    }));

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/admin/crm/orders', name: 'CrmOrders', component: CrmOrdersChatsWorkspace, meta: { workspaceKey: 'crm-orders-chats' } },
        { path: '/admin/crm/messages', name: 'CrmMessages', component: CrmOrdersChatsWorkspace, meta: { workspaceKey: 'crm-orders-chats' } },
      ],
    });
    await router.push('/admin/crm/messages');
    await router.isReady();

    const messenger = useMessengerStore();
    messenger.accounts = [{
      id: 'acc_1', label: 'Main', telegram_user_id: '1', username: 'main', first_name: 'Main',
      last_name: null, phone: null, avatar_path: null, status: 'connected', connected: true,
      last_error: null, is_default: true, unread_total: 0,
    }];
    messenger.activeAccountId = 'acc_1';

    const ws = mount(CrmOrdersChatsWorkspace, {
      global: {
        plugins: [router],
        stubs: {
          CrmOrders: { template: '<div />' },
          AccountAuthModal: true,
          AccountManagerModal: true,
          AnalyticsModal: true,
          AutomationsModal: true,
          CustomerHubModal: true,
          OrderCreateModal: true,
          CustomerCashbackModal: true,
        },
      },
    });
    await flushPromises();

    // 1. Для контакта с has_photo=false не рендерится <img> аватарки (0 запросов в /avatar/)
    const noPhotoRow = ws.find('[data-peer-id="peer_nophoto"]');
    expect(noPhotoRow.exists()).toBe(true);
    expect(noPhotoRow.find('img.tg-avatar__img').exists()).toBe(false);

    // 2. Кнопка «Загрузить ещё 30» видна и подгружает следующую порцию
    const loadMoreBtn = ws.find('[data-test="load-more-dialogs-btn"]');
    expect(loadMoreBtn.exists()).toBe(true);
    expect(loadMoreBtn.text()).toContain('Загрузить ещё 30');
    await loadMoreBtn.trigger('click');
    await flushPromises();
    expect(ws.find('[data-peer-id="peer_more"]').exists()).toBe(true);

    // 3. Telegram Business quick replies НЕ запрашивались до переключения вкладки
    expect(calledUrls.some((u) => u.includes('includeBusiness=1'))).toBe(false);

    // Выбираем чат и переключаемся на Telegram Business в карточке клиента → только теперь уходит includeBusiness=1
    messenger.activePeerId = 'peer_nophoto';
    messenger.customerContextByChat['acc_1:peer_nophoto'] = {
      matched: false,
      peer: { peer_id: 'peer_nophoto', title: 'Без фото', username: 'nophoto', phone: null },
      tags: [],
    };
    await flushPromises();
    await ws.find('[data-test="cp-qr-tab-business"]').trigger('click');
    await flushPromises();
    expect(calledUrls.some((u) => u.includes('includeBusiness=1'))).toBe(true);
    expect(ws.find('[data-test="cp-qr-business-select"]').text()).toContain('/hi');

    ws.unmount();
  });
});

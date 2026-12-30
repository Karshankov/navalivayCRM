import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import {
  HOVER_CLOSE_DELAY_MS,
  HOVER_OPEN_DELAY_MS,
  HOVER_SWITCH_DIALOG_DELAY_MS,
  TRANSITION_MS,
} from '@/config/ordersChatsWorkspace';

export type WorkspaceChatsMode = 'collapsed' | 'preview' | 'expanded';

export interface OpenCustomerChatPayload {
  accountId?: string | null;
  peerId?: string | null;
  telegramId?: string | null;
  customerId?: string | null;
  username?: string | null;
}

export interface OpenCustomerProfilePayload {
  username?: string | null;
  telegramId?: string | null;
  customerId?: string | null;
  customerName?: string | null;
}

export interface OrderBoardSpotlightTarget {
  orderId: string;
  orderNumber?: number | null;
  triggeredAt: number;
}

export const useOrdersChatsWorkspaceStore = defineStore('ordersChatsWorkspace', () => {
  const mode = ref<WorkspaceChatsMode>('collapsed');
  const previousMode = ref<WorkspaceChatsMode>('collapsed');
  const previewPeerId = ref<string>('');
  const suppressHoverUntilReenter = ref<boolean>(false);
  const desktopClientPanelOpen = ref<boolean>(true);
  const narrowClientDrawerOpen = ref<boolean>(false);
  const isWorkspaceMounted = ref<boolean>(false);
  const hoverHoldReasons = ref<Set<string>>(new Set());
  const spotlightOrder = ref<OrderBoardSpotlightTarget | null>(null);

  let customerProfileOpener: ((payload: OpenCustomerProfilePayload) => void) | null = null;

  function registerCustomerProfileOpener(handler: ((payload: OpenCustomerProfilePayload) => void) | null) {
    customerProfileOpener = handler;
  }

  function openCustomerProfile(payload: OpenCustomerProfilePayload): boolean {
    if (!customerProfileOpener) return false;
    customerProfileOpener(payload);
    return true;
  }

  function highlightOrderOnBoard(payload: { orderId: string; orderNumber?: number | null }) {
    if (!payload.orderId) return;
    spotlightOrder.value = {
      orderId: payload.orderId,
      orderNumber: payload.orderNumber ?? null,
      triggeredAt: Date.now(),
    };
  }

  function clearOrderSpotlight() {
    spotlightOrder.value = null;
  }

  let openTimer: ReturnType<typeof setTimeout> | null = null;
  let switchTimer: ReturnType<typeof setTimeout> | null = null;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingCloseOnHoldRelease = false;

  const transitionDurationMs = computed<number>(() => {
    if (previousMode.value === 'collapsed' && mode.value === 'preview') {
      return TRANSITION_MS.collapsedToPreview;
    }
    if (previousMode.value === 'preview' && mode.value === 'collapsed') {
      return TRANSITION_MS.previewToCollapsed;
    }
    if (mode.value === 'expanded') {
      return TRANSITION_MS.toExpanded;
    }
    return TRANSITION_MS.expandedToCollapsed;
  });

  function clearOpenTimer() {
    if (openTimer) {
      clearTimeout(openTimer);
      openTimer = null;
    }
  }

  function clearSwitchTimer() {
    if (switchTimer) {
      clearTimeout(switchTimer);
      switchTimer = null;
    }
  }

  function clearCloseTimer() {
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    pendingCloseOnHoldRelease = false;
  }

  function clearAllTimers() {
    clearOpenTimer();
    clearSwitchTimer();
    clearCloseTimer();
  }

  function setModeFromRoute(next: 'collapsed' | 'expanded') {
    clearAllTimers();
    previewPeerId.value = '';
    suppressHoverUntilReenter.value = false;
    if (next === 'collapsed') {
      narrowClientDrawerOpen.value = false;
    }
    previousMode.value = mode.value;
    mode.value = next;
  }

  function setHoverHold(reason: string, active: boolean) {
    const next = new Set(hoverHoldReasons.value);
    if (active) {
      next.add(reason);
      clearCloseTimer();
    } else {
      next.delete(reason);
    }
    hoverHoldReasons.value = next;

    if (!active && next.size === 0 && pendingCloseOnHoldRelease && mode.value === 'preview') {
      pendingCloseOnHoldRelease = false;
      scheduleHoverClose();
    }
  }

  function scheduleHoverOpen(peerId: string, canHover: boolean) {
    if (!canHover || mode.value !== 'collapsed' || suppressHoverUntilReenter.value) {
      return;
    }
    clearCloseTimer();
    clearOpenTimer();
    openTimer = setTimeout(() => {
      openTimer = null;
      if (mode.value !== 'collapsed' || suppressHoverUntilReenter.value) return;
      previousMode.value = mode.value;
      mode.value = 'preview';
      previewPeerId.value = peerId;
    }, HOVER_OPEN_DELAY_MS);
  }

  function schedulePreviewDialogSwitch(peerId: string) {
    if (mode.value !== 'preview') return;
    if (!peerId || peerId === previewPeerId.value) {
      clearSwitchTimer();
      return;
    }
    clearSwitchTimer();
    switchTimer = setTimeout(() => {
      switchTimer = null;
      if (mode.value !== 'preview') return;
      previewPeerId.value = peerId;
    }, HOVER_SWITCH_DIALOG_DELAY_MS);
  }

  function scheduleHoverClose(onBeforeCollapse?: () => void) {
    clearOpenTimer();
    clearSwitchTimer();
    if (mode.value !== 'preview') return;
    if (hoverHoldReasons.value.size > 0) {
      pendingCloseOnHoldRelease = true;
      return;
    }
    clearCloseTimer();
    closeTimer = setTimeout(() => {
      closeTimer = null;
      if (mode.value !== 'preview' || hoverHoldReasons.value.size > 0) return;
      onBeforeCollapse?.();
      previousMode.value = mode.value;
      mode.value = 'collapsed';
      previewPeerId.value = '';
    }, HOVER_CLOSE_DELAY_MS);
  }

  function cancelHoverClose() {
    clearCloseTimer();
  }

  function expandChats() {
    clearAllTimers();
    suppressHoverUntilReenter.value = false;
    previewPeerId.value = '';
    previousMode.value = mode.value;
    mode.value = 'expanded';
  }

  function collapseToOrders(opts: { suppressHover?: boolean } = {}) {
    clearAllTimers();
    previewPeerId.value = '';
    narrowClientDrawerOpen.value = false;
    previousMode.value = mode.value;
    mode.value = 'collapsed';
    if (opts.suppressHover !== false) {
      suppressHoverUntilReenter.value = true;
    }
  }

  function clearHoverSuppression() {
    suppressHoverUntilReenter.value = false;
  }

  function dispose() {
    clearAllTimers();
    previewPeerId.value = '';
    suppressHoverUntilReenter.value = false;
    hoverHoldReasons.value = new Set();
    isWorkspaceMounted.value = false;
  }

  return {
    mode,
    previousMode,
    previewPeerId,
    suppressHoverUntilReenter,
    desktopClientPanelOpen,
    narrowClientDrawerOpen,
    isWorkspaceMounted,
    hoverHoldReasons,
    transitionDurationMs,
    spotlightOrder,
    registerCustomerProfileOpener,
    openCustomerProfile,
    highlightOrderOnBoard,
    clearOrderSpotlight,
    clearAllTimers,
    setModeFromRoute,
    setHoverHold,
    scheduleHoverOpen,
    schedulePreviewDialogSwitch,
    scheduleHoverClose,
    cancelHoverClose,
    expandChats,
    collapseToOrders,
    clearHoverSuppression,
    dispose,
  };
});

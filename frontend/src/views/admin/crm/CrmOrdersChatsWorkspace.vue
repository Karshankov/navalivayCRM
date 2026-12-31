<template>
  <div
    ref="workspaceEl"
    class="crm-unified-shell"
    :class="{ 'crm-unified-shell--mobile': layout.isMobile }"
    :data-chats-mode="workspace.mode"
    :style="shellCssVars"
  >
    <!-- Постоянная область заказов (не меняет ширину/положение при переходах чатов) -->
    <div
      ref="ordersPaneEl"
      class="crm-unified-orders-pane"
      :inert="workspace.mode === 'expanded' || undefined"
      :aria-hidden="(workspace.mode === 'expanded' && layout.isMobile) || undefined"
    >
      <div class="crm-unified-orders-inner">
        <CrmOrders :inactive="workspace.mode === 'expanded'" />
      </div>
    </div>

    <!-- Прозрачный слой возврата к заказам: гасит первый pointerdown + click без click-through -->
    <div
      v-if="workspace.mode === 'expanded' && !layout.isMobile"
      class="crm-unified-dismiss-shield"
      data-test="orders-dismiss-shield"
      aria-label="Вернуться к заказам"
      @pointerdown.prevent.stop="onShieldPointerDown"
      @pointerup.prevent.stop
      @click.prevent.stop="onShieldClick"
    />

    <!-- Единая расширяемая панель чатов слева -->
    <aside
      ref="chatsPanelEl"
      class="crm-unified-chats-panel"
      :class="{
        'crm-unified-chats-panel--collapsed': workspace.mode === 'collapsed',
        'crm-unified-chats-panel--preview': workspace.mode === 'preview',
        'crm-unified-chats-panel--expanded': workspace.mode === 'expanded',
        'crm-unified-chats-panel--mobile-hidden': layout.isMobile && workspace.mode !== 'expanded',
      }"
      :data-theme="messengerStore.theme"
      :inert="(layout.isMobile && workspace.mode !== 'expanded') || undefined"
      @pointerenter="onPanelPointerEnter"
      @pointerleave="onPanelPointerLeave"
      @focusin="onPanelFocusIn"
      @focusout="onPanelFocusOut"
      @click="onPanelBackgroundClick"
    >
      <MessengerWorkspace
        ref="messengerRef"
        :workspace-mode="workspace.mode"
        :preview-peer-id="workspace.previewPeerId"
        :list-width-px="activeListWidthPx"
        :client-card-mode="layout.clientCardMode"
        :client-panel-open="activeClientPanelOpen"
        @dialog-hover="onDialogHover"
        @dialog-hover-leave="onDialogHoverLeave"
        @dialog-click="onDialogClick"
        @preview-chat-click="onPreviewChatClick"
        @request-expand="onRequestExpand"
        @request-collapse="onRequestCollapse"
        @update:client-panel-open="onUpdateClientPanelOpen"
        @overlay-open-change="onOverlayOpenChange"
      />
    </aside>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import CrmOrders from '@/views/admin/crm/CrmOrders.vue';
import MessengerWorkspace from '@/components/admin/messenger/MessengerWorkspace.vue';
import { computeWorkspaceLayout } from '@/config/ordersChatsWorkspace';
import { useMessengerStore } from '@/stores/messenger';
import { useOrdersChatsWorkspaceStore, type OpenCustomerChatPayload } from '@/stores/ordersChatsWorkspace';

const route = useRoute();
const router = useRouter();
const messengerStore = useMessengerStore();
const workspace = useOrdersChatsWorkspaceStore();

const workspaceEl = ref<HTMLElement | null>(null);
const ordersPaneEl = ref<HTMLElement | null>(null);
const chatsPanelEl = ref<HTMLElement | null>(null);
const messengerRef = ref<InstanceType<typeof MessengerWorkspace> | null>(null);

const containerWidth = ref<number>(typeof window !== 'undefined' ? window.innerWidth : 1440);
const hasFineHoverPointer = ref<boolean>(false);

const layout = computed(() => computeWorkspaceLayout(containerWidth.value));
const canUseHoverPreview = computed(() => hasFineHoverPointer.value && layout.value.canHoverPreview);

const currentPanelWidth = computed(() => {
  if (workspace.mode === 'expanded') return layout.value.expandedWidth;
  if (workspace.mode === 'preview') return layout.value.previewWidth;
  return layout.value.collapsedWidth;
});

const activeListWidthPx = computed(() => {
  if (workspace.mode === 'preview') return layout.value.previewListWidth;
  if (workspace.mode === 'expanded') return layout.value.expandedListWidth;
  return layout.value.collapsedWidth;
});

const activeClientPanelOpen = computed(() =>
  layout.value.clientCardMode === 'drawer'
    ? workspace.narrowClientDrawerOpen
    : workspace.desktopClientPanelOpen,
);

const shellCssVars = computed<Record<string, string>>(() => ({
  '--crm-chats-collapsed-w': `${layout.value.collapsedWidth}px`,
  '--crm-chats-expanded-w': `${layout.value.expandedWidth}px`,
  '--crm-chats-current-w': `${currentPanelWidth.value}px`,
  '--crm-chats-dur': `${workspace.transitionDurationMs}ms`,
}));

function updatePointerCapability() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    hasFineHoverPointer.value = false;
    return;
  }
  const next = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  hasFineHoverPointer.value = next;
  if (!next && workspace.mode === 'preview') {
    workspace.collapseToOrders({ suppressHover: false });
    messengerStore.cancelPreviewLoad();
  }
}

function resolvePreviewCandidate(hoveredPeerId?: string): string {
  if (hoveredPeerId) return hoveredPeerId;
  if (messengerStore.activePeerId) return messengerStore.activePeerId;
  return messengerStore.dialogs[0]?.peer_id || '';
}

watch(
  () => [workspace.mode, workspace.previewPeerId, messengerStore.activeAccountId] as const,
  ([mode, peerId, accountId]) => {
    if (mode === 'preview' && accountId && peerId) {
      void messengerStore.loadPreviewMessages(accountId, peerId);
    } else if (mode !== 'preview') {
      messengerStore.cancelPreviewLoad();
    }
  },
);

function isInsideChatPortal(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(
    el.closest('[data-chats-portal="true"], #headlessui-portal-root, .crm-reference-mobile-menu'),
  );
}

function isInsideFocusDock(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(el.closest('[data-focus-dock="true"]'));
}

function onPanelPointerEnter(ev: PointerEvent) {
  if (ev.pointerType && ev.pointerType !== 'mouse') return;
  if (isInsideChatPortal(ev.target) || isInsideFocusDock(ev.target)) return;
  workspace.cancelHoverClose();
  if (workspace.mode === 'collapsed' && canUseHoverPreview.value) {
    workspace.scheduleHoverOpen(resolvePreviewCandidate(), true);
  }
}

function onPanelPointerLeave(ev: PointerEvent) {
  const related = ev.relatedTarget as HTMLElement | null;
  if (related && (chatsPanelEl.value?.contains(related) || isInsideChatPortal(related))) {
    return;
  }
  workspace.clearHoverSuppression();
  if (workspace.mode === 'preview') {
    workspace.scheduleHoverClose(() => messengerStore.cancelPreviewLoad());
  } else {
    workspace.clearAllTimers();
  }
}

function onDialogHover(peerId: string) {
  if (!canUseHoverPreview.value) return;
  if (workspace.mode === 'collapsed') {
    workspace.scheduleHoverOpen(peerId, true);
  } else if (workspace.mode === 'preview') {
    workspace.schedulePreviewDialogSwitch(peerId);
  }
}

function onDialogHoverLeave(_peerId: string) {
  // Переходы между строками списка не закрывают preview — закрытие обрабатывает уход со всей панели
}

function onPanelFocusIn() {
  if (workspace.mode === 'preview') {
    workspace.setHoverHold('focus', true);
  }
}

function onPanelFocusOut(ev: FocusEvent) {
  const nextTarget = ev.relatedTarget as HTMLElement | null;
  if (nextTarget && (chatsPanelEl.value?.contains(nextTarget) || isInsideChatPortal(nextTarget))) {
    return;
  }
  workspace.setHoverHold('focus', false);
}

function onOverlayOpenChange(open: boolean) {
  workspace.setHoverHold('overlay', open);
}

async function onDialogClick(peerId: string) {
  workspace.expandChats();
  await messengerRef.value?.openDialog(peerId);
}

async function onPreviewChatClick(payload: { peerId: string; scrollTop: number | null }) {
  workspace.expandChats();
  if (payload.peerId) {
    await messengerRef.value?.openDialog(payload.peerId, {
      preserveScrollTop: payload.scrollTop,
    });
  }
}

async function onRequestExpand(opts?: { focusSearch?: boolean }) {
  workspace.expandChats();
  if (opts?.focusSearch) {
    await nextTick();
    messengerRef.value?.focusSearch();
  }
}

function restoreOrdersFocus() {
  if (typeof document === 'undefined') return;
  const active = document.activeElement as HTMLElement | null;
  if (active && chatsPanelEl.value?.contains(active)) {
    active.blur();
  }
  const scannerInput = ordersPaneEl.value?.querySelector<HTMLElement>('.crm-scanner-input');
  if (scannerInput && !layout.value.isMobile) {
    scannerInput.focus({ preventScroll: true });
  }
}

function onRequestCollapse() {
  workspace.collapseToOrders({ suppressHover: true });
  restoreOrdersFocus();
}

function onUpdateClientPanelOpen(open: boolean) {
  if (layout.value.clientCardMode === 'drawer') {
    workspace.narrowClientDrawerOpen = open;
  } else {
    workspace.desktopClientPanelOpen = open;
  }
}

async function onPanelBackgroundClick(ev: MouseEvent) {
  if (workspace.mode !== 'collapsed' && workspace.mode !== 'preview') return;
  const sel = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
  if (sel && sel.length > 0) return;
  const target = ev.target as HTMLElement | null;
  if (target?.closest('button, a, input, textarea, .tg-dialog-item, [data-chats-portal="true"]')) return;
  if (workspace.mode === 'collapsed') {
    workspace.expandChats();
    return;
  }
  const targetPeer = workspace.previewPeerId || messengerStore.activePeerId || messengerStore.dialogs[0]?.peer_id || '';
  workspace.expandChats();
  if (targetPeer) {
    await messengerRef.value?.openDialog(targetPeer);
  }
}

let shieldPointerDown = false;
function onShieldPointerDown() {
  shieldPointerDown = true;
}

function onShieldClick() {
  if (!shieldPointerDown && workspace.mode !== 'expanded') return;
  shieldPointerDown = false;
  workspace.collapseToOrders({ suppressHover: true });
  restoreOrdersFocus();
}

function onWindowPointerDownCapture(ev: PointerEvent) {
  if (workspace.mode !== 'preview') return;
  const target = ev.target as Node | null;
  if (target && chatsPanelEl.value?.contains(target)) return;
  if (isInsideChatPortal(ev.target) || isInsideFocusDock(ev.target)) return;
  workspace.collapseToOrders({ suppressHover: false });
  messengerStore.cancelPreviewLoad();
}

async function openCustomerChatFromOrders(opts: OpenCustomerChatPayload) {
  workspace.expandChats();
  if (!messengerStore.accounts.length) {
    await messengerStore.init().catch(() => {});
  } else if (
    opts.accountId
    && messengerStore.accounts.some((a) => a.id === opts.accountId)
    && messengerStore.activeAccountId !== opts.accountId
  ) {
    messengerStore.activeAccountId = opts.accountId;
    await messengerStore.fetchDialogs().catch(() => {});
  } else if (!messengerStore.dialogs.length && messengerStore.activeAccountId) {
    await messengerStore.fetchDialogs().catch(() => {});
  }
  const target = await messengerStore.lookupAndMergeDialog(opts);
  if (target) {
    await messengerRef.value?.openDialog(target.peer_id);
  } else if (opts.telegramId || opts.peerId) {
    await messengerRef.value?.openDialog(String(opts.peerId || opts.telegramId));
  }
}

function normalizedPath(path: string): string {
  return path.replace(/\/$/, '');
}

let syncingRoute = false;
watch(
  () => workspace.mode,
  (nextMode) => {
    messengerStore.setActiveChatVisible(nextMode === 'expanded');
    if (syncingRoute) return;
    const curPath = normalizedPath(route.path);
    if (nextMode === 'expanded' && curPath !== '/admin/crm/messages') {
      syncingRoute = true;
      void router.replace({ path: '/admin/crm/messages', query: route.query }).finally(() => {
        syncingRoute = false;
      });
    } else if (nextMode === 'collapsed' && curPath !== '/admin/crm/orders') {
      syncingRoute = true;
      void router.replace({ path: '/admin/crm/orders' }).finally(() => {
        syncingRoute = false;
      });
    }
  },
);

watch(
  () => route.path,
  (nextPath) => {
    if (syncingRoute) return;
    const norm = normalizedPath(nextPath);
    if (norm === '/admin/crm/messages' && workspace.mode !== 'expanded') {
      syncingRoute = true;
      workspace.setModeFromRoute('expanded');
      syncingRoute = false;
    } else if (norm === '/admin/crm/orders' && workspace.mode !== 'collapsed') {
      syncingRoute = true;
      workspace.setModeFromRoute('collapsed');
      syncingRoute = false;
    }
  },
);

let resizeObserver: ResizeObserver | null = null;
let hoverMediaQuery: MediaQueryList | null = null;

onMounted(async () => {
  workspace.isWorkspaceMounted = true;
  messengerStore.registerUnifiedChatOpener(openCustomerChatFromOrders);
  updatePointerCapability();

  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    hoverMediaQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
    hoverMediaQuery.addEventListener?.('change', updatePointerCapability);
  }

  if (typeof ResizeObserver !== 'undefined' && workspaceEl.value) {
    containerWidth.value = Math.round(workspaceEl.value.getBoundingClientRect().width) || window.innerWidth;
    resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.round(entry.contentRect.width);
      if (w > 0 && w !== containerWidth.value) {
        containerWidth.value = w;
        if (!computeWorkspaceLayout(w).canHoverPreview && workspace.mode === 'preview') {
          workspace.collapseToOrders({ suppressHover: false });
          messengerStore.cancelPreviewLoad();
        }
      }
    });
    resizeObserver.observe(workspaceEl.value);
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', onWindowPointerDownCapture, true);
  }

  const initialMode = normalizedPath(route.path) === '/admin/crm/messages' ? 'expanded' : 'collapsed';
  syncingRoute = true;
  workspace.setModeFromRoute(initialMode);
  messengerStore.setActiveChatVisible(initialMode === 'expanded');
  syncingRoute = false;

  await messengerStore.init().catch(() => {});

  const qAccount = typeof route.query.account === 'string' ? route.query.account : '';
  const qPeer = typeof route.query.peer === 'string'
    ? route.query.peer
    : typeof route.query.dialog === 'string'
      ? route.query.dialog
      : '';
  if (qAccount && messengerStore.accounts.some((a) => a.id === qAccount) && messengerStore.activeAccountId !== qAccount) {
    messengerStore.activeAccountId = qAccount;
    await messengerStore.fetchDialogs().catch(() => {});
  }
  if (qPeer) {
    workspace.expandChats();
    await messengerRef.value?.openDialog(qPeer);
  }
});

onBeforeUnmount(() => {
  messengerStore.registerUnifiedChatOpener(null);
  messengerStore.setActiveChatVisible(true);
  messengerStore.cancelPreviewLoad();
  workspace.dispose();
  resizeObserver?.disconnect();
  resizeObserver = null;
  hoverMediaQuery?.removeEventListener?.('change', updatePointerCapability);
  hoverMediaQuery = null;
  if (typeof window !== 'undefined') {
    window.removeEventListener('pointerdown', onWindowPointerDownCapture, true);
  }
});
</script>

<style scoped>
.crm-unified-shell {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
  flex: 1;
  overflow: hidden;
}

.crm-unified-orders-pane {
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  margin-left: var(--crm-chats-collapsed-w, 200px);
  width: calc(100% - var(--crm-chats-collapsed-w, 200px));
  scrollbar-gutter: stable;
}

.crm-unified-shell--mobile .crm-unified-orders-pane {
  margin-left: 0;
  width: 100%;
}

.crm-unified-orders-inner {
  min-width: 0;
  width: 100%;
}

.crm-unified-dismiss-shield {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: var(--crm-chats-expanded-w, 80%);
  z-index: 62;
  background: transparent;
  cursor: pointer;
}

.crm-unified-chats-panel {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  z-index: 65;
  width: var(--crm-chats-current-w, 200px);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: #ffffff;
  border-right: 1px solid #e6eef9;
  transition:
    width var(--crm-chats-dur, 200ms) cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow var(--crm-chats-dur, 200ms) cubic-bezier(0.22, 1, 0.36, 1);
  will-change: width;
}

.crm-unified-chats-panel[data-theme="dark"] {
  background: #0b1120;
  border-right-color: #1e2d4a;
}

.crm-unified-chats-panel--preview {
  box-shadow: 18px 0 46px rgba(8, 27, 75, 0.16);
}

.crm-unified-chats-panel--expanded {
  box-shadow: 24px 0 64px rgba(8, 27, 75, 0.22);
}

.crm-unified-chats-panel[data-theme="dark"].crm-unified-chats-panel--preview,
.crm-unified-chats-panel[data-theme="dark"].crm-unified-chats-panel--expanded {
  box-shadow: 24px 0 64px rgba(2, 6, 23, 0.55);
}

.crm-unified-chats-panel--mobile-hidden {
  display: none;
}

@media (max-width: 768px) {
  .crm-unified-orders-pane {
    margin-left: 0;
    width: 100%;
    height: 100dvh;
  }
  .crm-unified-chats-panel {
    width: 100%;
    border-right: 0;
    box-shadow: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .crm-unified-chats-panel {
    transition-duration: 0ms !important;
  }
}
</style>

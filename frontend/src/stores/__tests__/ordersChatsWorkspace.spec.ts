import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import {
  computeWorkspaceLayout,
  HOVER_CLOSE_DELAY_MS,
  HOVER_OPEN_DELAY_MS,
  HOVER_SWITCH_DIALOG_DELAY_MS,
  TRANSITION_MS,
} from '@/config/ordersChatsWorkspace';
import { useOrdersChatsWorkspaceStore } from '@/stores/ordersChatsWorkspace';

describe('computeWorkspaceLayout', () => {
  it('computes desktop 1920, 1440, 1280 layouts with inline client card and preview < expanded', () => {
    for (const width of [1920, 1440, 1280]) {
      const l = computeWorkspaceLayout(width);
      expect(l.isMobile).toBe(false);
      expect(l.collapsedWidth).toBe(200);
      expect(l.expandedWidth).toBe(Math.round(width * 0.8));
      expect(l.canHoverPreview).toBe(true);
      expect(l.previewWidth).toBeGreaterThanOrEqual(640);
      expect(l.previewWidth).toBeLessThan(l.expandedWidth);
      expect(l.clientCardMode).toBe('inline');
    }
  });

  it('switches client card to drawer at 1024px where chat width would drop below 420px', () => {
    const l = computeWorkspaceLayout(1024);
    expect(l.isMobile).toBe(false);
    expect(l.expandedWidth).toBe(819);
    expect(l.previewWidth).toBe(614);
    expect(l.previewWidth).toBeLessThan(l.expandedWidth);
    expect(l.clientCardMode).toBe('drawer');
  });

  it('disables hover preview below 960px and uses mobile layout at <= 768px (390px)', () => {
    const narrow = computeWorkspaceLayout(900);
    expect(narrow.isMobile).toBe(false);
    expect(narrow.canHoverPreview).toBe(false);
    expect(narrow.previewWidth).toBe(0);
    expect(narrow.clientCardMode).toBe('drawer');

    const mobile = computeWorkspaceLayout(390);
    expect(mobile.isMobile).toBe(true);
    expect(mobile.collapsedWidth).toBe(0);
    expect(mobile.expandedWidth).toBe(390);
    expect(mobile.canHoverPreview).toBe(false);
  });
});

describe('useOrdersChatsWorkspaceStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens preview after 250ms hover and cancels if cursor leaves early', () => {
    const store = useOrdersChatsWorkspaceStore();
    store.scheduleHoverOpen('peer_1', true);
    vi.advanceTimersByTime(HOVER_OPEN_DELAY_MS - 20);
    expect(store.mode).toBe('collapsed');

    store.scheduleHoverClose();
    vi.advanceTimersByTime(200);
    expect(store.mode).toBe('collapsed');

    store.scheduleHoverOpen('peer_1', true);
    vi.advanceTimersByTime(HOVER_OPEN_DELAY_MS);
    expect(store.mode).toBe('preview');
    expect(store.previewPeerId).toBe('peer_1');
    expect(store.transitionDurationMs).toBe(TRANSITION_MS.collapsedToPreview);
  });

  it('debounces preview dialog switch (160ms) and closes after 180ms unless cancelled or held', () => {
    const store = useOrdersChatsWorkspaceStore();
    store.scheduleHoverOpen('peer_1', true);
    vi.advanceTimersByTime(HOVER_OPEN_DELAY_MS);
    expect(store.previewPeerId).toBe('peer_1');

    store.schedulePreviewDialogSwitch('peer_2');
    vi.advanceTimersByTime(HOVER_SWITCH_DIALOG_DELAY_MS - 30);
    expect(store.previewPeerId).toBe('peer_1');
    vi.advanceTimersByTime(30);
    expect(store.previewPeerId).toBe('peer_2');

    // Hover hold prevents close until released
    store.setHoverHold('overlay', true);
    store.scheduleHoverClose();
    vi.advanceTimersByTime(HOVER_CLOSE_DELAY_MS + 100);
    expect(store.mode).toBe('preview');

    store.setHoverHold('overlay', false);
    vi.advanceTimersByTime(HOVER_CLOSE_DELAY_MS);
    expect(store.mode).toBe('collapsed');
    expect(store.previewPeerId).toBe('');
    expect(store.transitionDurationMs).toBe(TRANSITION_MS.previewToCollapsed);
  });

  it('suppresses immediate hover reopen after collapsing until pointer reenters', () => {
    const store = useOrdersChatsWorkspaceStore();
    store.expandChats();
    expect(store.mode).toBe('expanded');
    expect(store.transitionDurationMs).toBe(TRANSITION_MS.toExpanded);

    store.collapseToOrders({ suppressHover: true });
    expect(store.mode).toBe('collapsed');
    expect(store.suppressHoverUntilReenter).toBe(true);
    expect(store.transitionDurationMs).toBe(TRANSITION_MS.expandedToCollapsed);

    store.scheduleHoverOpen('peer_1', true);
    vi.advanceTimersByTime(HOVER_OPEN_DELAY_MS + 50);
    expect(store.mode).toBe('collapsed');

    store.clearHoverSuppression();
    store.scheduleHoverOpen('peer_1', true);
    vi.advanceTimersByTime(HOVER_OPEN_DELAY_MS);
    expect(store.mode).toBe('preview');
  });

  it('clears all pending timers on dispose()', () => {
    const store = useOrdersChatsWorkspaceStore();
    store.isWorkspaceMounted = true;
    store.scheduleHoverOpen('peer_1', true);
    store.dispose();
    vi.advanceTimersByTime(500);
    expect(store.mode).toBe('collapsed');
    expect(store.isWorkspaceMounted).toBe(false);
  });
});

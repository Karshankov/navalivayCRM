export const COLLAPSED_WIDTH = 200;
export const PREVIEW_RATIO = 0.5;
export const PREVIEW_MAX_RATIO = 0.6;
export const PREVIEW_MIN_WIDTH = 640;
export const PREVIEW_MAX_WIDTH = 860;
export const PREVIEW_MIN_CONTAINER_WIDTH = 960;
export const EXPANDED_RATIO = 0.8;
export const MOBILE_BREAKPOINT = 768;

export const CLIENT_CARD_WIDTH = 300;
export const MIN_CHAT_WIDTH_WITH_INLINE_CARD = 420;

export const HOVER_OPEN_DELAY_MS = 250;
export const HOVER_SWITCH_DIALOG_DELAY_MS = 160;
export const HOVER_CLOSE_DELAY_MS = 180;

export const TRANSITION_MS = {
  collapsedToPreview: 180,
  previewToCollapsed: 160,
  toExpanded: 280,
  expandedToCollapsed: 240,
  clientPanel: 200,
} as const;

export type ClientCardLayoutMode = 'inline' | 'drawer';

export interface WorkspaceLayoutMetrics {
  containerWidth: number;
  isMobile: boolean;
  collapsedWidth: number;
  expandedWidth: number;
  canHoverPreview: boolean;
  previewWidth: number;
  previewListWidth: number;
  expandedListWidth: number;
  clientCardMode: ClientCardLayoutMode;
}

export function computeWorkspaceLayout(containerWidth: number): WorkspaceLayoutMetrics {
  const W = Math.max(0, Math.round(Number.isFinite(containerWidth) ? containerWidth : 0));
  const isMobile = W <= MOBILE_BREAKPOINT;
  const collapsedWidth = isMobile ? 0 : COLLAPSED_WIDTH;
  const expandedWidth = isMobile ? W : Math.round(W * EXPANDED_RATIO);
  const canHoverPreview = !isMobile && W >= PREVIEW_MIN_CONTAINER_WIDTH;

  let previewWidth = 0;
  if (canHoverPreview) {
    const targetHalf = Math.min(PREVIEW_MAX_WIDTH, Math.round(W * PREVIEW_RATIO));
    const minReadable = Math.min(PREVIEW_MIN_WIDTH, Math.round(W * PREVIEW_MAX_RATIO));
    previewWidth = Math.min(expandedWidth - 80, Math.max(minReadable, targetHalf));
  }

  const previewListWidth = W >= 1600 ? 250 : W >= 1360 ? 240 : W >= 1150 ? 236 : 220;
  const expandedListWidth = W >= 1360 ? 260 : W >= 1150 ? 250 : 240;

  const remainingForChatWithInlineCard = expandedWidth - expandedListWidth - CLIENT_CARD_WIDTH;
  const clientCardMode: ClientCardLayoutMode = isMobile
    ? 'inline'
    : remainingForChatWithInlineCard >= MIN_CHAT_WIDTH_WITH_INLINE_CARD
      ? 'inline'
      : 'drawer';

  return {
    containerWidth: W,
    isMobile,
    collapsedWidth,
    expandedWidth,
    canHoverPreview,
    previewWidth,
    previewListWidth,
    expandedListWidth,
    clientCardMode,
  };
}

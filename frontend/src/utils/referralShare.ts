export interface ReferralInviteSharePayload {
  url: string;
  prepared_message_id?: string | null;
  share_text?: string | null;
}

/**
 * Открывает нативное окно Telegram `t.me/share/url` для отправки приглашения
 * обычным сообщением от имени пользователя (без пометки «переслано / via bot»).
 */
export function shareReferralInvite(
  payload: ReferralInviteSharePayload,
  onShared?: () => void,
): void {
  const url = String(payload?.url || "").trim();
  if (!url) return;

  const fallbackText = `Приглашаю тебя покупать вместе\nсо мной в REZONANCE\n\n— ${url}`;
  const rawText = String(payload.share_text || "").trim();
  const fullMessage = rawText
    ? (rawText.includes(url) ? rawText : `${rawText}\n\n— ${url}`)
    : fallbackText;

  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(fullMessage)}`;
  if (window.Telegram?.WebApp?.openTelegramLink) {
    window.Telegram.WebApp.openTelegramLink(shareUrl);
  } else {
    window.open(shareUrl, "_blank", "noopener,noreferrer");
  }
  onShared?.();
}

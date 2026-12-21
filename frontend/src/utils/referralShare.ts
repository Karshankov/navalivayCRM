export interface ReferralInviteSharePayload {
  url: string;
  prepared_message_id?: string | null;
  share_text?: string | null;
}

/**
 * Открывает нативное окно Telegram для отправки приглашения другу.
 * Если сервер подготовил HTML-сообщение через `savePreparedInlineMessage`
 * и клиент Telegram поддерживает `WebApp.shareMessage` (Bot API 8.0+),
 * отправляется красиво отформатированное HTML-сообщение (с `<a href="...">`,
 * жирным текстом и без «голой» длинной ссылки).
 * Иначе — автоматический fallback на `https://t.me/share/url`.
 */
export function shareReferralInvite(
  payload: ReferralInviteSharePayload,
  onShared?: () => void,
): void {
  const url = String(payload?.url || "").trim();
  if (!url) return;

  const tg = window.Telegram?.WebApp as
    | (typeof window.Telegram.WebApp & {
        shareMessage?: (msgId: string, callback?: (sent?: boolean) => void) => void;
      })
    | undefined;

  if (payload.prepared_message_id && typeof tg?.shareMessage === "function") {
    try {
      tg.shareMessage(payload.prepared_message_id, (sent?: boolean) => {
        if (sent !== false) {
          onShared?.();
        }
      });
      return;
    } catch {
      // Fallback to t.me/share/url below
    }
  }

  const text =
    String(payload.share_text || "").trim() ||
    "Переходи по моей одноразовой ссылке в НАВАЛИВАЙ!";
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(shareUrl);
  } else {
    window.open(shareUrl, "_blank", "noopener,noreferrer");
  }
  onShared?.();
}

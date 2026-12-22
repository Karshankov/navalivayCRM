/**
 * Безопасный рендер Telegram MessageEntities (жирный, курсив, код, спойлер,
 * цитаты, ссылки, Premium Custom Emoji) в HTML + парсер markdown-разметки
 * из поля ввода в Telegram HTML.
 */

export interface TelegramEntity {
  type: string;
  offset: number;
  length: number;
  url?: string;
  documentId?: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHref(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed) || /^tg:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function linkifyPlain(escapedText: string): string {
  return escapedText.replace(
    /(https?:\/\/[^\s<]+)/gi,
    (m) => `<a href="${m}" target="_blank" rel="noopener noreferrer" class="tg-msg-link">${m}</a>`,
  );
}

/**
 * Рендерит текст сообщения с Telegram-сущностями (offset/length в UTF-16 code units,
 * как в JS string и MTProto) в безопасный HTML.
 */
export function renderTelegramEntitiesHtml(
  text: string,
  entities: TelegramEntity[] | undefined,
  opts: { accountId?: string; token?: string } = {},
): string {
  const src = String(text || '');
  if (!src) return '';
  if (!Array.isArray(entities) || entities.length === 0) {
    return linkifyPlain(escapeHtml(src));
  }

  // Собираем точки разреза по UTF-16 индексам
  const valid = entities
    .filter((e) => Number.isFinite(e.offset) && Number.isFinite(e.length) && e.length > 0 && e.offset >= 0)
    .map((e) => ({
      ...e,
      start: Math.min(src.length, e.offset),
      end: Math.min(src.length, e.offset + e.length),
    }))
    .filter((e) => e.end > e.start);

  if (!valid.length) return linkifyPlain(escapeHtml(src));

  const cutSet = new Set<number>([0, src.length]);
  for (const e of valid) {
    cutSet.add(e.start);
    cutSet.add(e.end);
  }
  const cuts = Array.from(cutSet).sort((a, b) => a - b);

  let html = '';
  for (let i = 0; i < cuts.length - 1; i++) {
    const segStart = cuts[i];
    const segEnd = cuts[i + 1];
    const rawSeg = src.slice(segStart, segEnd);
    const active = valid.filter((e) => e.start <= segStart && e.end >= segEnd);

    // Custom Emoji заменяет текстовый fallback-эмодзи на картинку с fallback
    const customEmoji = active.find((e) => e.type === 'MessageEntityCustomEmoji' && e.documentId);
    if (customEmoji && opts.accountId && segStart === customEmoji.start) {
      const emojiSrc = `/api/admin/crm/messenger/custom-emoji/${encodeURIComponent(opts.accountId)}/${encodeURIComponent(customEmoji.documentId!)}?token=${encodeURIComponent(opts.token || '')}`;
      const fallback = escapeHtml(src.slice(customEmoji.start, customEmoji.end));
      html += `<span class="tg-custom-emoji-wrap"><img src="${emojiSrc}" alt="${fallback}" class="tg-custom-emoji" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='inline'" /><span class="tg-custom-emoji-fb" style="display:none">${fallback}</span></span>`;
      continue;
    }
    if (customEmoji && segStart > customEmoji.start) {
      continue;
    }

    let chunk = escapeHtml(rawSeg);
    let hasLink = false;

    for (const e of active) {
      switch (e.type) {
        case 'MessageEntityBold':
          chunk = `<strong>${chunk}</strong>`;
          break;
        case 'MessageEntityItalic':
          chunk = `<em>${chunk}</em>`;
          break;
        case 'MessageEntityUnderline':
          chunk = `<u>${chunk}</u>`;
          break;
        case 'MessageEntityStrike':
          chunk = `<s>${chunk}</s>`;
          break;
        case 'MessageEntityCode':
          chunk = `<code class="tg-inline-code">${chunk}</code>`;
          break;
        case 'MessageEntityPre':
          chunk = `<pre class="tg-code-block">${chunk}</pre>`;
          break;
        case 'MessageEntitySpoiler':
          chunk = `<span class="tg-spoiler" role="button" tabindex="0" title="Нажмите, чтобы показать спойлер">${chunk}</span>`;
          break;
        case 'MessageEntityBlockquote':
          chunk = `<blockquote class="tg-quote">${chunk}</blockquote>`;
          break;
        case 'MessageEntityUrl': {
          const href = sanitizeHref(rawSeg);
          if (href) {
            chunk = `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" class="tg-msg-link">${chunk}</a>`;
            hasLink = true;
          }
          break;
        }
        case 'MessageEntityTextUrl': {
          const href = sanitizeHref(e.url);
          if (href) {
            chunk = `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" class="tg-msg-link">${chunk}</a>`;
            hasLink = true;
          }
          break;
        }
        case 'MessageEntityMention': {
          const uname = rawSeg.replace(/^@/, '');
          if (uname) {
            chunk = `<a href="https://t.me/${encodeURIComponent(uname)}" target="_blank" rel="noopener noreferrer" class="tg-msg-link">${chunk}</a>`;
            hasLink = true;
          }
          break;
        }
        default:
          break;
      }
    }

    if (!hasLink && !active.some((e) => e.type === 'MessageEntityCode' || e.type === 'MessageEntityPre')) {
      chunk = linkifyPlain(chunk);
    }
    html += chunk;
  }

  return html;
}

/**
 * Конвертирует простую разметку из поля ввода в Telegram HTML, если она используется:
 * **жирный**, __курсив__, ~~зачёркнутый~~, ||спойлер||, `код`, > цитата.
 * Если разметки нет — возвращает { text, parseMode: 'plain' }.
 */
export function prepareOutgoingFormattedText(raw: string): { text: string; parseMode: 'plain' | 'html' } {
  const src = String(raw || '');
  const hasFormatting = /(\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\|\|[^|\n]+\|\||`[^`\n]+`|^>\s+.+)/m.test(src);
  if (!hasFormatting) {
    return { text: src, parseMode: 'plain' };
  }

  let out = escapeHtml(src);
  // Цитаты в начале строк (> текст)
  out = out.replace(/^&gt;\s+(.+)$/gm, '<blockquote>$1</blockquote>');
  // Встроенный код
  out = out.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  // Жирный
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  // Курсив
  out = out.replace(/__([^_\n]+)__/g, '<i>$1</i>');
  // Зачёркнутый
  out = out.replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
  // Спойлер
  out = out.replace(/\|\|([^|\n]+)\|\|/g, '<tg-spoiler>$1</tg-spoiler>');

  return { text: out, parseMode: 'html' };
}

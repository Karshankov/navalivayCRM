/**
 * Code 128 — генератор штрихкода (SVG и список модулей) без внешних зависимостей.
 *
 * Кодирует постоянный номер клиента (`0001`…`9999`, 4 цифры).
 *
 * Почему Code 128: кодирует любые цифры/латиницу, компактный, отлично
 * читается USB-сканерами. Тот же алгоритм используется:
 *   - в мини-аппе (фронт) — рисуем SVG прямо в компоненте заказа;
 *   - на сервере — рисуем SVG → PNG (sharp) для картинки в Telegram.
 *
 * Кодировка — Code 128C для чётной длины цифр (компактнее, по 2 цифры на
 * символ), иначе Code 128B. Номер клиента — 4 цифры, всегда чётная длина,
 * поэтому на практике всегда 128C.
 *
 * Реализация таблиц соответствуют стандарту ISO/IEC 15417 (Code 128).
 */

// 107 паттернов (значения 0..106). Каждый — 6 цифр:ширины чередующихся
// штрихов/пробелов, начиная со штриха. Плюс стоп-паттерн (106) = 7 элементов
// (7 цифр). Таблица из общедоступной спецификации Code 128.
const CODE128_PATTERNS = [
  // 0
  '212222', '222122', '222221', '121223', '121322', '131222', '122213',
  '122312', '132212', '221213', '221312', '231212', '112232', '122132',
  '122231', '113222', '123122', '123221', '223211', '221132', '221231',
  '213212', '223112', '312131', '311222', '321122', '321221', '312212',
  '322112', '322211', '212123', '212321', '232121', '111323', '131123',
  '131321', '112313', '132113', '132311', '211313', '231113', '231311',
  '112133', '112331', '132131', '113123', '113321', '133121', '313121',
  '211331', '231131', '213113', '213311', '213131', '311123', '311321',
  '331121', '312113', '312311', '332111', '314111', '221411', '431111',
  '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114',
  '413111', '241112', '134111', '111242', '121142', '121241', '114212',
  '124112', '124211', '411212', '421112', '421211', '212141', '214121',
  '412121', '111143', '111341', '131141', '114113', '114311', '411113',
  '411311', '113141', '114131', '311141', '411131', '211412', '211214',
  '211232',
  // 106 — STOP (7 элементов)
  '2331112',
];

const START_B = 104;
const START_C = 105;
const STOP = 106;

// Состояние кодов (Code 128B / 128C). Значения чисел-кодов совпадают.
const CODE_C = 99;
const CODE_B = 100;

function isAllDigits(value) {
  return /^\d+$/.test(value);
}

/**
 * Строит последовательность значений Code 128 для строки.
 * @returns {number[]} значения кодов включая START, данные, checksum, STOP.
 */
function buildCodeValues(text) {
  const values = [];

  if (isAllDigits(text) && text.length % 2 === 0) {
    // Code 128C: пара цифр на символ.
    values.push(START_C);
    for (let i = 0; i < text.length; i += 2) {
      values.push(Number(text.slice(i, i + 2)));
    }
  } else {
    // Code 128B: по одному символу (ASCII 32..126 → значение = charCode-32).
    values.push(START_B);
    for (const ch of text) {
      const code = ch.charCodeAt(0);
      if (code < 32 || code > 126) {
        throw new Error('code128_unsupported_character');
      }
      values.push(code - 32);
    }
  }

  // Контрольная сумма: START + Σ(value_i * position_i), mod 103.
  let checksum = values[0];
  for (let i = 1; i < values.length; i += 1) {
    checksum += values[i] * i;
  }
  checksum %= 103;

  return [...values, checksum, STOP];
}

/**
 * Возвращает список модулей (штрих/пробел) для рендера.
 * Каждый элемент: { bar: boolean, width: number }.
 * Общая ширина в модулях удобна для масштабирования на фронте.
 */
export function code128Modules(text) {
  const str = String(text ?? '');
  if (!str) throw new Error('code128_empty_input');
  const values = buildCodeValues(str);
  const modules = [];
  for (const value of values) {
    const pattern = CODE128_PATTERNS[value];
    if (!pattern) throw new Error('code128_invalid_pattern');
    for (let i = 0; i < pattern.length; i += 1) {
      modules.push({ bar: i % 2 === 0, width: Number(pattern[i]) });
    }
  }
  return modules;
}

/**
 * Рендерит Code 128 в SVG-строку.
 *
 * @param {string} text  Кодируемое значение (номер клиента).
 * @param {object} [opts]
 * @param {number} [opts.moduleWidth=2]  Ширина одного модуля в px.
 * @param {number} [opts.height=70]      Высота штрихов в px.
 * @param {number} [opts.quietZone=10]   Поле по бокам в px.
 * @param {boolean} [opts.includeText=false] Печатать под штрихкодом сам текст.
 * @param {string} [opts.textColor='#0f172a']
 * @param {string} [opts.barColor='#0f172a']
 * @param {string} [opts.background='#ffffff']
 * @returns {string} SVG-разметка.
 */
export function code128Svg(text, opts = {}) {
  const {
    moduleWidth = 2,
    height = 70,
    quietZone = 10,
    includeText = false,
    textColor = '#0f172a',
    barColor = '#0f172a',
    background = '#ffffff',
  } = opts;

  const modules = code128Modules(text);
  const barsWidth = modules.reduce((sum, m) => sum + m.width, 0) * moduleWidth;
  const width = barsWidth + quietZone * 2;
  const textHeight = includeText ? 22 : 0;

  let x = quietZone;
  let rects = '';
  for (const mod of modules) {
    const w = mod.width * moduleWidth;
    if (mod.bar) {
      rects += `<rect x="${x}" y="0" width="${w}" height="${height}" fill="${barColor}"/>`;
    }
    x += w;
  }

  const textEl = includeText
    ? `<text x="${width / 2}" y="${height + 16}" text-anchor="middle" font-family="ui-monospace, 'SF Mono', Menlo, monospace" font-size="16" fill="${textColor}">${String(text)}</text>`
    : '';

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height + textHeight}" ` +
    `viewBox="0 0 ${width} ${height + textHeight}" role="img" aria-label="Штрихкод ${String(text)}">` +
    `<rect x="0" y="0" width="${width}" height="${height + textHeight}" fill="${background}"/>` +
    rects +
    textEl +
    `</svg>`
  );
}

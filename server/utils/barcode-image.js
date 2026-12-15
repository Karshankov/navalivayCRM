/**
 * Генерация PNG-изображения штрихкода для отправки в Telegram.
 *
 * Берёт SVG от shared/code128.js и рендерит в PNG через sharp.
 * Используется в auto-notify при отправке «заказ собран» с картинкой
 * штрихкода клиента.
 */
import sharp from 'sharp';
import { code128Modules, code128Svg } from '../../shared/code128.js';

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Создаёт PNG-буфер штрихкода числа.
 *
 * @param {string|number} clientNumber  Номер клиента («0042»).
 * @param {object} [opts]
 * @param {number} [opts.moduleWidth=3] Ширина штриха.
 * @param {number} [opts.height=120]
 * @param {boolean} [opts.includeText=true] Печатать номер под штрихкодом.
 * @returns {Promise<Buffer>} PNG-буфер.
 */
export async function renderBarcodePng(clientNumber, opts = {}) {
  const {
    moduleWidth = 3,
    height = 120,
    includeText = true,
  } = opts;

  const svg = code128Svg(String(clientNumber), {
    moduleWidth,
    height,
    quietZone: moduleWidth * 10,
    includeText,
    barColor: '#0b1220',
  });

  return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Создаёт JPEG-фото штрихкода с подписью под полосами для отправки в Telegram
 * как нативное фото (без документа).
 *
 * @param {string|number} code
 * @param {object} [opts]
 * @param {number} [opts.moduleWidth=4]
 * @param {number} [opts.height=170]
 * @param {string} [opts.label='Штрих-код для получения']
 * @returns {Promise<Buffer>} JPEG-буфер.
 */
export async function renderBarcodePhoto(code, opts = {}) {
  const {
    moduleWidth = 4,
    height = 170,
    label = 'Штрих-код для получения',
  } = opts;

  const modules = code128Modules(String(code));
  const barsWidth = modules.reduce((sum, m) => sum + m.width, 0) * moduleWidth;
  const padX = Math.max(36, moduleWidth * 10);
  const padTop = 28;
  const labelHeight = label ? 52 : 28;
  const width = barsWidth + padX * 2;
  const totalHeight = padTop + height + labelHeight;

  let x = padX;
  let rects = '';
  for (const mod of modules) {
    const w = mod.width * moduleWidth;
    if (mod.bar) {
      rects += `<rect x="${x}" y="${padTop}" width="${w}" height="${height}" fill="#000000"/>`;
    }
    x += w;
  }

  const labelEl = label
    ? `<text x="${width / 2}" y="${padTop + height + 34}" text-anchor="middle" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="24" font-weight="600" fill="#222222">${escapeXml(label)}</text>`
    : '';

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${totalHeight}" viewBox="0 0 ${width} ${totalHeight}">` +
    `<rect x="0" y="0" width="${width}" height="${totalHeight}" fill="#ffffff"/>` +
    rects +
    labelEl +
    `</svg>`;

  return sharp(Buffer.from(svg))
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 92 })
    .toBuffer();
}

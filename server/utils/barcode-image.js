/**
 * Генерация PNG-изображения штрихкода для отправки в Telegram.
 *
 * Берёт SVG от shared/code128.js и рендерит в PNG через sharp.
 * Используется в auto-notify при отправке «заказ собран» с картинкой
 * штрихкода клиента.
 */
import sharp from 'sharp';
import { code128Svg } from '../../shared/code128.js';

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

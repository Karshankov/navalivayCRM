/**
 * Отрисовка штрихкода Code 128 в SVG (используется в мини-аппе).
 *
 * Алгоритм общий с сервером — `shared/code128.js`, поэтому картинка в
 * Telegram и штрихкод на экране клиента кодируют одно и то же число.
 */

import { code128Modules } from "../../../shared/code128.js";

export interface BarcodeBar {
  /** Позиция левого края полосы (в единицах viewBox). */
  x: number;
  /** Ширина полосы. */
  width: number;
}

export interface BarcodeRender {
  /** Закодированное значение (номер клиента). */
  number: string;
  /** Общая ширина в единицах viewBox. */
  width: number;
  /** Высота штрихов. */
  height: number;
  /** Полоски (только чёрные — пробелы и есть фон). */
  bars: BarcodeBar[];
}

const BAR_HEIGHT = 56;
const MODULE_WIDTH = 2;
const QUIET_ZONE = 10 * MODULE_WIDTH;

/**
 * Строит штрихкод для строки. Возвращает пустой результат (без полос),
 * если значение пустое или содержит неподдерживаемые символы.
 */
export function buildBarcode(value: string | null | undefined): BarcodeRender {
  const text = String(value ?? "").trim();
  if (!text) {
    return { number: "", width: 0, height: BAR_HEIGHT, bars: [] };
  }

  let modules;
  try {
    modules = code128Modules(text);
  } catch {
    return { number: text, width: 0, height: BAR_HEIGHT, bars: [] };
  }

  const bars: BarcodeBar[] = [];
  let x = QUIET_ZONE;
  for (const mod of modules) {
    const width = mod.width * MODULE_WIDTH;
    if (mod.bar) {
      bars.push({ x, width });
    }
    x += width;
  }

  return {
    number: text,
    width: x + QUIET_ZONE,
    height: BAR_HEIGHT,
    bars,
  };
}

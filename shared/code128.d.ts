export interface Code128Module {
  /** true = штрих, false = пробел. */
  bar: boolean;
  /** Ширина в модулях. */
  width: number;
}

export function code128Modules(text: string): Code128Module[];

export interface Code128SvgOptions {
  moduleWidth?: number;
  height?: number;
  quietZone?: number;
  includeText?: boolean;
  textColor?: string;
  barColor?: string;
  background?: string;
}

export function code128Svg(text: string, opts?: Code128SvgOptions): string;

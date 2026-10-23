// Scales and ticks for the LineChart block: linear or base-10 log on y, linear on x.

export type Scale = { map: (v: number) => number; ticks: number[] };

/** Round step for about `count` ticks: 1, 2 or 5 × 10^k. */
function niceStep(span: number, count: number): number {
  const raw = span / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
}

/** `exact`: the axis spans exactly [min, max] (x axes); otherwise it is widened to round ticks (y axes). */
export function linearScale(min: number, max: number, from: number, to: number, count = 5, exact = false): Scale {
  const step = niceStep(max - min || 1, count);
  const lo = exact ? min : Math.floor(min / step) * step;
  const hi = exact ? max : Math.ceil(max / step) * step || step;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + (exact ? 1e-9 : step / 2); v += step) ticks.push(Number(v.toPrecision(12)));
  return { map: (v) => from + ((v - lo) / (hi - lo || 1)) * (to - from), ticks };
}

export function logScale(min: number, max: number, from: number, to: number): Scale {
  const lo = Math.floor(Math.log10(Math.max(min, Number.MIN_VALUE)));
  const hi = Math.max(lo + 1, Math.ceil(Math.log10(max)));
  const ticks = Array.from({ length: hi - lo + 1 }, (_, i) => 10 ** (lo + i));
  return { map: (v) => from + ((Math.log10(v) - lo) / (hi - lo)) * (to - from), ticks };
}

/** 1200 → "1.2k", 3e6 → "3M": short tick labels. */
export function shortNumber(v: number): string {
  const a = Math.abs(v);
  const fmt = (x: number, s: string) => `${Number(x.toPrecision(3))}${s}`;
  if (a >= 1e9) return fmt(v / 1e9, 'G');
  if (a >= 1e6) return fmt(v / 1e6, 'M');
  if (a >= 1e3) return fmt(v / 1e3, 'k');
  return String(Number(v.toPrecision(3)));
}

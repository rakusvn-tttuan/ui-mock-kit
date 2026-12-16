// Pure helpers shared by every layer. No UI, no state.

export type Format = 'text' | 'money' | 'date' | 'badge' | 'code';
export type Tone = 'danger' | 'warn' | 'success' | 'info' | 'neutral';

export function format(value: unknown, as: Format = 'text'): string {
  if (value == null) return '';
  if (as === 'money') return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(Number(value));
  if (as === 'date') return new Date(String(value)).toLocaleDateString('vi-VN');
  if (as === 'code') return codeText(value);
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/** format "code": objects and JSON text (a string holding an object / array) pretty-printed with 2-space indents;
 *  any other text kept as it is (whitespace and line breaks are shown by the block). */
export function codeText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  const text = String(value);
  const t = text.trim();
  if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
    try { return JSON.stringify(JSON.parse(t), null, 2); } catch { /* not JSON: keep the text */ }
  }
  return text;
}

/** Map a free-text value to a badge tone, so specs never have to. */
export function toneOf(value: unknown): Tone {
  const v = String(value).toLowerCase();
  // Order matters: "Đã hủy" must be danger, not success.
  if (/(fail|cancel|error|overdue|hủy|lỗi)/.test(v)) return 'danger';
  if (/(pending|wait|draft|chờ|nháp)/.test(v)) return 'warn';
  if (/(done|paid|active|success|hoàn|đã)/.test(v)) return 'success';
  return 'neutral';
}

// Pure helpers shared by every layer. No UI, no state.

export type Format = 'text' | 'money' | 'date' | 'badge';
export type Tone = 'danger' | 'warn' | 'success' | 'info' | 'neutral';

export function format(value: unknown, as: Format = 'text'): string {
  if (value == null) return '';
  if (as === 'money') return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(Number(value));
  if (as === 'date') return new Date(String(value)).toLocaleDateString('vi-VN');
  return String(value);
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

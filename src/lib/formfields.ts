// Form field logic shared by the Form block and the DataTable action dialogs: list values (multiselect) kept as one
// ", "-joined string so rows stay flat, options merged from the spec and from live rows, prefill from a row with
// {key} placeholders, required checks. Pure: no Svelte, no stores.

export type FieldType = 'text' | 'email' | 'number' | 'date' | 'select' | 'multiselect' | 'textarea';
export type FieldSpec = {
  name: string;
  label: string;
  type?: FieldType;
  options?: string[];
  optionsFrom?: { source: string; key: string };
  allowCustom?: boolean;
  value?: string;
  required?: boolean;
  hint?: string;
  readonly?: boolean;
  hidden?: boolean;
};
type Row = Record<string, unknown>;

export const LIST_SEP = ', ';

/** Values of a list: an array, or a string split on commas; trimmed, empty and repeated values dropped. */
export function splitList(value: unknown): string[] {
  const parts = Array.isArray(value) ? value.map((v) => String(v ?? '')) : value == null ? [] : String(value).split(',');
  return [...new Set(parts.map((p) => p.trim()).filter(Boolean))];
}

/** One flat string for a row: values joined with ", " (repeats and empty values dropped). */
export const joinList = (values: readonly string[]): string => splitList([...values]).join(LIST_SEP);

/** A row value as the text a field shows (arrays joined, null / undefined empty). */
export const fieldText = (value: unknown): string =>
  value == null ? '' : Array.isArray(value) ? joinList(value.map(String)) : String(value);

/** Distinct non-empty values of one column, each cell split as a list, sorted (Vietnamese collation, numbers by value). */
export function distinctValues(rows: readonly Row[], key: string): string[] {
  const seen = new Set<string>();
  for (const r of rows) for (const v of splitList(r[key])) seen.add(v);
  return [...seen].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
}

/** Static options first (spec order), then the ones found in rows that are not already there. */
export const mergeOptions = (fixed: readonly string[] = [], found: readonly string[] = []): string[] =>
  [...new Set([...fixed, ...found])];

/** Replaces {key} with the row's value of key (missing → empty); other braces stay. */
export const fillTemplate = (text: string, row: Row = {}): string =>
  text.replace(/\{([\w.-]+)\}/g, (_, k: string) => fieldText(row[k]));

/** First values of a form: the row's own value of the field's name when it has one, else the field's `value`
 *  (with {key} placeholders filled from the row), else empty. */
export function initialValues(fields: readonly FieldSpec[], row?: Row): Record<string, string> {
  return Object.fromEntries(fields.map((f) => {
    const own = row ? fieldText(row[f.name]) : '';
    return [f.name, own !== '' ? own : f.value != null ? fillTemplate(f.value, row) : ''];
  }));
}

/** Required fields the user can fill that are still empty (hidden / readonly fields are the page's job). */
export const missingRequired = (fields: readonly FieldSpec[], values: Record<string, string>): FieldSpec[] =>
  fields.filter((f) => f.required && !f.hidden && !f.readonly && !(values[f.name] ?? '').trim());

/** Values to send: every field (hidden ones too), text trimmed, lists normalised to ", ". */
export function submitValues(fields: readonly FieldSpec[], values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(fields.map((f) => {
    const v = values[f.name] ?? '';
    return [f.name, f.type === 'multiselect' ? joinList(splitList(v)) : f.type === 'textarea' ? v : v.trim()];
  }));
}

/** Toggles one value in a list string; adding keeps the order the values were picked in. */
export function toggleListValue(list: string, value: string, on?: boolean): string {
  const cur = splitList(list);
  const has = cur.includes(value);
  const want = on ?? !has;
  if (want === has) return joinList(cur);
  return joinList(want ? [...cur, value] : cur.filter((v) => v !== value));
}

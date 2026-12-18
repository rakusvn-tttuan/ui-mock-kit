// DataTable actions (create / per-row buttons opening a form or a confirm dialog) and the rows API's answers.
// Pure: no Svelte, no stores.
import { fieldText, fillTemplate, initialValues, submitValues, type FieldSpec } from './formfields.ts';

type Row = Record<string, unknown>;

/** Shows a row action only on rows where `key`'s text: equals / notEquals the given value, is empty (true) or not
 *  (false). Every condition given must hold; with none, the value must be non-empty. */
export type When = { key: string; equals?: string; notEquals?: string; empty?: boolean };
export type RowAction = {
  label: string; title?: string; source: string; submit?: string; fields?: FieldSpec[]; confirm?: string; tone?: 'danger'; when?: When;
};

export function matchesWhen(row: Row, when?: When): boolean {
  if (!when) return true;
  const v = fieldText(row[when.key]).trim();
  const { equals, notEquals, empty } = when;
  if (equals === undefined && notEquals === undefined && empty === undefined) return v !== '';
  return (equals === undefined || v === equals)
    && (notEquals === undefined || v !== notEquals)
    && (empty === undefined || (v === '') === empty);
}

/** Actions shown for one row (in spec order). */
export const actionsFor = (row: Row, actions: readonly RowAction[] = []) => actions.filter((a) => matchesWhen(row, a.when));

/** Dialog heading and confirm text, with {key} placeholders filled from the row. */
export const dialogTitle = (a: { label: string; title?: string }, row?: Row) => fillTemplate(a.title ?? a.label, row);
export const confirmText = (a: { confirm?: string }, row?: Row) => (a.confirm ? fillTemplate(a.confirm, row) : '');

/** Row to send for an action: the form's values, or (confirm only, no fields) the clicked row's id. */
export function actionPayload(fields: readonly FieldSpec[] | undefined, values: Record<string, string>, row?: Row): Record<string, string> {
  if (fields?.length) return submitValues(fields, values);
  return row && row.id != null ? { id: fieldText(row.id) } : {};
}

/** First values of an action's form for a row. */
export const actionValues = (fields: readonly FieldSpec[] | undefined, row?: Row) => initialValues(fields ?? [], row);

/** What a failed /api/rows answer means. unavailable = no backend behind the page (network error, a static host's
 *  HTML 404, 501 not implemented, 503 persistence disabled): keep working in memory. Otherwise the backend refused the
 *  request and `message` is its `{ error }` text, shown to the user. */
export type Failure = { unavailable: true } | { unavailable: false; status: number; message: string };

export function failureOf(status: number, body: unknown): Failure {
  const error = body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string'
    ? (body as { error: string }).error.trim() : '';
  if (!error || status === 501 || status === 503 || status === 0) return { unavailable: true };
  return { unavailable: false, status, message: error };
}

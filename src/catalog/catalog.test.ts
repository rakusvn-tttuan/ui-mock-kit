import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { catalogText, hasPassMark, signature, speakersOf, tocOf, usesInteractive, validatePage } from './index.ts';

const page = (body: unknown[], data: Record<string, unknown> = { orders: [] }) => ({ title: 'T', data, body });

test('valid spec passes', () => {
  const r = validatePage(page([{ c: 'DataTable', source: 'orders', cols: [{ key: 'id', label: 'ID' }] }]));
  assert.equal(r.ok, true);
});

test('errors are short and path-based', () => {
  const r = validatePage(page([{ c: 'Callout', text: 'x' }, { c: 'DataTable', source: 'orders' }]));
  assert.equal(r.ok, false);
  assert.ok(!r.ok && r.errors.some((e) => e.startsWith('body[1].cols')), JSON.stringify(r));
});

test('unknown block and unknown source are rejected, including inside Grid', () => {
  const r = validatePage(page([{ c: 'Grid', children: [{ c: 'Nope' }, { c: 'DataTable', source: 'x', cols: [{ key: 'a', label: 'A' }] }] }]));
  assert.ok(!r.ok && r.errors.length === 2, JSON.stringify(r));
  assert.ok(!r.ok && r.errors[0].startsWith('body[0].children[0].c'));
  assert.ok(!r.ok && r.errors[1].includes('unknown source "x"'));
});

test('DataTable view props are optional and checked', () => {
  const t = (extra: Record<string, unknown>) => validatePage(page([{ c: 'DataTable', source: 'orders', cols: [{ key: 'id', label: 'ID' }], ...extra }]));
  assert.equal(t({ sort: true, sortBy: [{ key: 'id', dir: 'desc' }], columns: true, hiddenCols: ['id'], remember: 'orders' }).ok, true);
  assert.equal(t({ sortBy: [{ key: 'id', dir: 'up' }] }).ok, false);
  assert.equal(t({ hiddenCols: 'id' }).ok, false);
});

test('unknown props are rejected (strict)', () => {
  const r = validatePage(page([{ c: 'Callout', text: 'x', color: 'red' }]));
  assert.equal(r.ok, false);
});

test('refresh / pageSize / sourceParams are validated', () => {
  const page = (extra: object, block: object) => ({ title: 't', data: { log: [{ a: 1 }] }, ...extra, body: [block] });
  const table = { c: 'DataTable', source: 'log', cols: [{ key: 'a', label: 'A' }] };
  assert.ok(validatePage(page({ persist: ['log'], sourceParams: { log: { days: 7, limit: 2000, all: true } } }, { ...table, pageSize: 50, refresh: 30 })).ok);
  assert.ok(validatePage(page({}, { c: 'StatCards', refresh: 10, items: [{ label: 'n', source: 'log' }] })).ok);
  assert.ok(validatePage(page({}, { c: 'DataChart', source: 'log', kind: 'bar', x: 'a', series: [{ field: 'a', label: 'A' }], refresh: 60 })).ok);
  const errs = (r: ReturnType<typeof validatePage>) => (r.ok ? [] : r.errors).join('\n');
  assert.match(errs(validatePage(page({}, { ...table, pageSize: 2 }))), /pageSize/);
  assert.match(errs(validatePage(page({}, { ...table, refresh: 4000 }))), /refresh/);
  assert.match(errs(validatePage(page({ sourceParams: { log: { days: 7 } } }, table))), /sourceParams\.log: only for persisted sources/);
  assert.match(errs(validatePage(page({ persist: ['log'], sourceParams: { log: { task: 'x' } } }, table))), /sourceParams\.log\.task: reserved/);
});

test('compact signature', () => {
  assert.equal(
    signature('DataTable'),
    'DataTable{source, title?, cols:{key, label, format?:Format}[], sort?:boolean, sortBy?:{key, dir?:asc|desc}[], columns?:boolean, '
      + 'hiddenCols?:string[], remember?, resizable?:boolean, wrap?:boolean, pageSize?:number, refresh?:number, '
      + 'actions?:{create?:{label, title?, source, submit?, fields:Field[]}, row?:{label, title?, source, submit?, fields?:Field[], confirm?, tone?:danger, '
      + 'when?:{key, equals?, notEquals?, empty?:boolean}}[]}} — Table of a source rows (filtered); click a row to select it. Opt-in: sort = click a header '
      + '(asc → desc → off), shift+click or the sort bar adds keys (numbers, dates, text); columns = picker to show / hide columns; '
      + 'resizable = drag column edges; pageSize = draw one page at a time (pager); refresh = re-read the source every n seconds; remember = keep the view in the browser; '
      + 'actions = create button + per-row buttons opening a dialog (Form fields prefilled from the row, or a confirm), '
      + 'submit adds a row to the action source (backend errors shown in the dialog) and re-reads the table source; a row action without '
      + 'fields but with confirm only confirms and sends {id}; when = only on rows whose key equals / notEquals / is empty (bare key: non-empty)',
  );
  assert.ok(signature('Table').includes('cols:(string|{label, mono?:boolean})[]'));
  assert.ok(catalogText().split('\n').length > 5);
});

test('containers validate their children recursively', () => {
  const r = validatePage(page([{ c: 'Ticket', ref: 'BUG-01', title: 'T', severity: { label: 'must', tone: 'danger' },
    children: [{ c: 'Part', label: 'L', children: [{ c: 'Prose' }] }] }]));
  assert.ok(!r.ok && r.errors[0].startsWith('body[0].children[0].children[0].text'), JSON.stringify(r));
});

test('Diagram edges and Matrix cells must reference declared ids', () => {
  const r = validatePage(page([
    { c: 'Diagram', width: 400, height: 200, nodes: [{ id: 'a', x: 50, y: 50, label: 'A' }], edges: [{ from: 'a', to: 'b' }] },
    { c: 'Matrix', rows: ['a'], cols: ['b'], cells: [['a', 'b', 2, 1], ['a', 'z', 1, 0]] },
  ]));
  assert.ok(!r.ok);
  assert.deepEqual(!r.ok && r.errors, ['body[0].edges[0]: unknown node "b"', 'body[1].cells[1]: "a → z" not in rows/cols']);
});

test('Card, Facts, Checklist: valid shapes pass, missing fields are path-based errors', () => {
  const ok = validatePage({
    title: 'T',
    body: [{ c: 'Card', id: 'k', title: 'K', sub: 's', open: false, children: [
      { c: 'Facts', items: [{ label: 'File', value: '`a.php:1`' }] },
      { c: 'Checklist', items: [{ text: 'x', done: true, detail: 'd' }, { text: 'y', done: false }] },
    ] }],
  });
  assert.ok(ok.ok, JSON.stringify(ok));
  const bad = validatePage({ title: 'T', body: [{ c: 'Card', title: 'K', children: [{ c: 'Checklist', items: [{ text: 'x' }] }] }] });
  assert.ok(!bad.ok && bad.errors.some((e) => e.startsWith('body[0].children[0].items[0].done')), JSON.stringify(bad));
});

test('every template is a valid spec (templates must never drift from the catalog)', () => {
  const dir = join(import.meta.dirname, '../../templates');
  for (const f of readdirSync(dir)) {
    const r = validatePage(JSON.parse(readFileSync(join(dir, f), 'utf8')));
    assert.ok(r.ok, `${f}: ${!r.ok && r.errors.join('; ')}`);
  }
});

test('toc: header entry + grouped by block type', () => {
  const r = validatePage({
    title: 'T', toc: 'Bối cảnh',
    body: [
      { c: 'Section', id: 'list', toc: 'Danh sách', title: 'L', children: [{ c: 'Prose', text: 'x' }] },
      { c: 'Ticket', ref: 'BUG-01', toc: 'Lỗi 1', title: 'B', severity: { label: 'must', tone: 'danger' }, children: [{ c: 'Prose', text: 'x' }] },
      { c: 'Section', id: 'q', toc: 'Câu hỏi', title: 'Q', children: [{ c: 'Prose', text: 'x' }] },
    ],
  });
  assert.ok(r.ok);
  assert.deepEqual(r.ok && tocOf(r.page).map((e) => `${e.group}:${e.tag}:${e.href}`), ['0:—:#top', '0:—:#list', '1:BUG-01:#bug-01', '2:—:#q']);
});

test('practice blocks: cross checks and hydration flag', () => {
  const doc = (body: unknown[]) => ({ title: 'T', body });
  const quiz = validatePage(doc([{ c: 'Quiz', items: [{ q: 'q', choices: ['a', 'b'], answer: 2 }] }]));
  assert.ok(!quiz.ok && quiz.errors[0].startsWith('body[0].items[0].answer'), JSON.stringify(quiz));
  const items = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }];
  const bisect = validatePage(doc([{ c: 'Bisect', task: 't', items, firstBad: 'a', skip: ['z'] }]));
  assert.ok(!bisect.ok && bisect.errors.length === 2, JSON.stringify(bisect));
  const threads = validatePage(doc([{
    c: 'Threads', task: 't', goal: 'race', vars: { x: 0 },
    threads: [{ name: 'A', steps: [{ op: 'load', var: 'y' }] }, { name: 'B', steps: [{ op: 'add' }] }],
  }]));
  assert.ok(!threads.ok && threads.errors.length === 2, JSON.stringify(threads));
  const ok = validatePage(doc([{ c: 'Section', title: 'S', children: [{ c: 'Bisect', task: 't', items, firstBad: 'b' }] }]));
  assert.ok(ok.ok && usesInteractive(ok.page.body));
  const plain = validatePage(doc([{ c: 'Steps', items: [{ title: 'x' }] }, { c: 'Terminal', text: '$ ls' }]));
  assert.ok(plain.ok && !usesInteractive(plain.page.body));
});

test('AlgoTrace / LineChart cross checks', () => {
  const doc = (body: unknown[]) => ({ title: 'T', body });
  const arr = validatePage(doc([{
    c: 'AlgoTrace', view: 'array', mode: 'do',
    frames: [{ note: 'a', values: [1, 2, 3] }, { note: 'b', pick: 5 }, { note: 'c', marks: { 7: 'done' } }],
  }]));
  assert.ok(!arr.ok && arr.errors.length === 3, JSON.stringify(arr)); // pick out of range, missing pick, bad mark
  const graph = validatePage(doc([{
    c: 'AlgoTrace', view: 'graph', nodes: [{ id: 'a', x: 0, y: 0 }], edges: [['a', 'z']],
    frames: [{ note: 'a', values: { a: 1 }, pointers: { cur: 'a' } }],
  }]));
  assert.ok(!graph.ok && graph.errors[0].includes('unknown node "z"'), JSON.stringify(graph));
  const chart = validatePage(doc([{ c: 'LineChart', log: true, series: [{ label: 's', points: [[1, 0], [2, 4]] }] }]));
  assert.ok(!chart.ok && chart.errors[0].includes('log scale'), JSON.stringify(chart));
  const ok = validatePage(doc([{ c: 'AlgoTrace', view: 'array', frames: [{ note: 'a', values: [1, 2], pointers: { lo: 0, hi: 1 } }] }]));
  assert.ok(ok.ok && usesInteractive(ok.page.body));
});

test('Dialogue is static; a Quiz pass mark is a percent and is found inside containers', () => {
  const doc = (body: unknown[]) => ({ title: 'T', body });
  const story = validatePage(doc([{ c: 'Dialogue', lines: [{ text: 'Đêm mưa.' }, { who: 'Trần Tuấn', text: 'Ai đó?' }] }]));
  assert.ok(story.ok && !usesInteractive(story.page.body), JSON.stringify(story));
  assert.equal(validatePage(doc([{ c: 'Dialogue', lines: [] }])).ok, false);
  const quiz = { c: 'Quiz', items: [{ q: 'q', choices: ['a', 'b'], answer: 0 }] };
  assert.equal(validatePage(doc([{ ...quiz, pass: 0 }])).ok, false);
  assert.equal(validatePage(doc([{ ...quiz, pass: 120 }])).ok, false);
  const exam = validatePage(doc([{ c: 'Section', title: 'S', children: [{ ...quiz, pass: 80 }] }]));
  assert.ok(exam.ok && hasPassMark(exam.page.body), JSON.stringify(exam));
  const practice = validatePage(doc([quiz]));
  assert.ok(practice.ok && !hasPassMark(practice.page.body));
});

test('speakersOf lists Dialogue speakers once, including inside containers', () => {
  const r = validatePage({ title: 'T', body: [
    { c: 'Dialogue', lines: [{ text: 'Đêm mưa.' }, { who: 'A', text: 'x' }, { who: 'B', text: 'y' }] },
    { c: 'Section', title: 'S', children: [{ c: 'Dialogue', lines: [{ who: 'A', text: 'z' }, { who: 'C', text: 'w' }] }] },
  ] });
  assert.ok(r.ok && JSON.stringify(speakersOf(r.page.body)) === '["A","B","C"]', JSON.stringify(r));
});

test('hidden: any block may carry hidden:true; publishedBody drops those blocks and the flag', async () => {
  const { publishedBody, hiddenCount } = await import('./index.ts');
  const body = [
    { c: 'Section', id: 'a', title: 'A', children: [{ c: 'Prose', text: 'giữ' }, { c: 'Prose', text: 'ẩn', hidden: true }] },
    { c: 'Section', id: 'b', title: 'B', hidden: true, children: [{ c: 'Prose', text: 'x' }] },
    { c: 'Section', id: 'c', title: 'C', hidden: false, children: [{ c: 'Prose', text: 'c' }] },
  ];
  assert.equal(validatePage(page(body, {})).ok, true);
  assert.equal(hiddenCount(body as never), 2);
  assert.deepEqual(publishedBody(body as never), [
    { c: 'Section', id: 'a', title: 'A', children: [{ c: 'Prose', text: 'giữ' }] },
    { c: 'Section', id: 'c', title: 'C', children: [{ c: 'Prose', text: 'c' }] },
  ]);
  const bad = validatePage(page([{ c: 'Prose', text: 'x', hidden: 1 }], {}));
  assert.ok(!bad.ok && bad.errors.includes('body[0].hidden: must be true or false'), JSON.stringify(bad));
});

test('unhiddenBlocks: dropped hidden flags are reported; moved or deleted hidden blocks are not', async () => {
  const { unhiddenBlocks } = await import('./index.ts');
  const a = { c: 'Card', id: 'a', title: 'A', children: [{ c: 'Prose', text: 'x' }] };
  const b = { c: 'Card', id: 'b', title: 'B', children: [{ c: 'Prose', text: 'y' }] };
  const before = [{ ...a, hidden: true }, b];
  assert.deepEqual(unhiddenBlocks(before as never, [a, b] as never), ['body[0] (Card:a)']);
  assert.deepEqual(unhiddenBlocks(before as never, [b, { ...a, hidden: true }] as never), []);
  assert.deepEqual(unhiddenBlocks(before as never, [b] as never), []);
  assert.deepEqual(unhiddenBlocks(before as never, [{ c: 'Section', id: 's', title: 'S', children: [{ ...a, hidden: true }] }] as never), []);
});

test('UiMock: rows are a union on kind, unknown kinds and bad props are path-based errors', () => {
  const ok = validatePage(page([{ c: 'UiMock', title: 'Bag', tabs: [{ label: 'All', active: true }], rows: [
    { kind: 'slots', cols: 4, items: [{ icon: '🧪', count: 5 }, { empty: true }, { locked: true }] },
    { kind: 'progress', label: 'Cap', value: 3, max: 10 },
    { kind: 'buttons', align: 'end', items: [{ label: 'Use', variant: 'primary', hint: 'E' }] },
  ], toast: { text: 'Got it' }, dialog: { title: 'Drop?', buttons: [{ label: 'OK' }] } }]));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  const bad = validatePage(page([{ c: 'UiMock', rows: [{ kind: 'table' }, { kind: 'progress' }] }]));
  assert.ok(!bad.ok && bad.errors.some((e) => e.startsWith('body[0].rows[0]')), JSON.stringify(bad));
  assert.ok(!bad.ok && bad.errors.some((e) => e.startsWith('body[0].rows[1]')), JSON.stringify(bad));
  assert.match(signature('UiMock'), /rows:\(\{kind:text, .* \| \{kind:divider, label\?\}\)\[\]/);
});

test('catalog: DataChart needs a declared source and a known kind', () => {
  const page = (body: unknown[]) => ({ title: 't', data: { daily: [] }, body });
  assert.ok(validatePage(page([{ c: 'DataChart', source: 'daily', kind: 'line', x: 'day', series: [{ field: 'n', label: 'N' }], unit: 'pct', target: { value: 80, label: 'ngưỡng' } }])).ok);
  const bad = validatePage(page([{ c: 'DataChart', source: 'nope', kind: 'pie', x: 'day', series: [{ field: 'n', label: 'N' }] }]));
  assert.ok(!bad.ok);
  assert.ok(bad.errors.some((e) => /kind/.test(e)));
});

test('catalog: Flow — static ids checked without a source, rows may bring nodes with one; interactive', () => {
  const flow = (p: Record<string, unknown>, data: Record<string, unknown> = { live: [] }) => validatePage(page([{ c: 'Flow', ...p }], data));
  const nodes = [{ id: 'g', label: 'Máy 1', kind: 'group' }, { id: 'a', label: 'A', kind: 'agent', parent: 'g', status: 'online' }, { id: 'hub', label: 'Hub', kind: 'hub' }];
  const ok = flow({ title: 'Agents', height: 360, nodes, edges: [{ from: 'a', to: 'hub', animated: true, activity: 3 }], layout: 'tb', legend: false, interactive: false });
  assert.ok(ok.ok && usesInteractive(ok.page.body), JSON.stringify(ok));
  assert.ok(flow({}).ok, 'everything optional (the builder drops an empty Flow)');
  const bad = flow({ nodes: [...nodes, { id: 'a', label: 'dup' }, { id: 'b', label: 'B', parent: 'zz' }], edges: [{ from: 'a', to: 'nope' }], layout: 'rl', refresh: -1 });
  assert.ok(!bad.ok && bad.errors.some((e) => e.includes('layout')) && bad.errors.some((e) => e.includes('refresh')), JSON.stringify(bad));
  const cross = flow({ nodes: [...nodes, { id: 'a', label: 'dup' }, { id: 'b', label: 'B', parent: 'zz' }], edges: [{ from: 'a', to: 'nope' }] });
  assert.ok(!cross.ok, JSON.stringify(cross));
  assert.deepEqual(cross.errors, ['body[0].nodes[3].id: duplicate "a"', 'body[0].nodes[4].parent: unknown node "zz"', 'body[0].edges[0]: unknown node "nope"']);
  assert.ok(flow({ source: 'live', refresh: 10, nodes, edges: [{ from: 'a', to: 'agent:x' }] }).ok, 'with a source, edges may point at nodes from rows');
  assert.ok(!flow({ source: 'nope' }).ok, 'the source must be declared');
  assert.match(signature('Flow'), /^Flow\{title\?, height\?:number, nodes\?:\{id, label, sub\?, kind\?:agent\|hub\|store\|service\|client\|group, parent\?, collapsed\?:boolean, status\?:online\|idle\|offline\|ok\|warn\|error, x\?:number, y\?:number\}\[\]/);
});

test('catalog: DataChart scatter props, refused on the other kinds; DataTable resizable / wrap', () => {
  const page = (body: unknown[]) => ({ title: 't', data: { usage: [] }, body });
  const sc = { c: 'DataChart', source: 'usage', kind: 'scatter', x: 'tokens', series: [{ field: 'eff', label: 'Hiệu quả' }] };
  assert.ok(validatePage(page([{ ...sc, xLabel: 'Token', size: 'sessions', label: 'agent', color: 'client', median: true, unit: 'pct' }])).ok);
  const bad = validatePage(page([{ ...sc, kind: 'bar', size: 'sessions', median: true }]));
  assert.ok(!bad.ok);
  assert.deepEqual(bad.errors, ['body[0].size: only for kind "scatter"', 'body[0].median: only for kind "scatter"']);
  const dt = validatePage(page([{ c: 'DataTable', source: 'usage', cols: [{ key: 'a', label: 'A' }], resizable: true, wrap: true, remember: 'u' }]));
  assert.ok(dt.ok, JSON.stringify(dt));
  assert.ok(!validatePage(page([{ c: 'DataTable', source: 'usage', cols: [{ key: 'a', label: 'A' }], resizable: 'yes' }])).ok);
});

test('catalog: Section icon (known names) and color (palette name or hex)', () => {
  const sec = (extra: Record<string, unknown>) => validatePage({ title: 't', body: [{ c: 'Section', title: 'S', children: [{ c: 'Prose', text: 'x' }], ...extra }] });
  assert.ok(sec({ icon: 'brain', color: 'violet' }).ok);
  assert.ok(sec({ icon: 'memory', color: '#0a8' }).ok);
  assert.ok(sec({ color: '#00AA88' }).ok);
  const bad = sec({ icon: 'unicorn', color: 'red; x' });
  assert.ok(!bad.ok && bad.errors.some((e) => e.startsWith('body[0].icon')) && bad.errors.some((e) => e.startsWith('body[0].color')), JSON.stringify(bad));
  assert.match(signature('Section'), /icon\?:brain\|robot\|tasks\|.*\|log, color\?:blue\|green\|amber\|.*\|red\|hex, children:Block\[\]\}/);
});

test('Form fields: multiselect, allowCustom, optionsFrom, value / required / hint / readonly / hidden; old fields still valid', () => {
  const data = { tokens: [], projects: [{ name: 'web' }] };
  const old = validatePage(page([{ c: 'Form', source: 'tokens', submit: 'Gửi', fields: [{ name: 'a', label: 'A', type: 'select', options: ['x'] }] }], data));
  assert.equal(old.ok, true, JSON.stringify(old));
  const ok = validatePage(page([{ c: 'Form', source: 'tokens', submit: 'Gửi', fields: [
    { name: 'projects', label: 'Project', type: 'multiselect', optionsFrom: { source: 'projects', key: 'name' }, allowCustom: true, required: true, hint: 'h' },
    { name: 'kind', label: 'Loại', type: 'select', options: ['a'], allowCustom: true, value: 'a' },
    { name: 'id', label: 'id', hidden: true, value: '{id}' },
    { name: 'created', label: 'Tạo', readonly: true },
  ] }], data));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  const bad = validatePage(page([{ c: 'Form', submit: 'Gửi', fields: [
    { name: 'a', label: 'A', allowCustom: true },
    { name: 'a', label: 'A2', type: 'multiselect', optionsFrom: { source: 'nope', key: 'k' } },
  ] }], data));
  assert.ok(!bad.ok);
  assert.ok(!bad.ok && bad.errors.includes('body[0].fields[0].allowCustom: only for type select | multiselect'), JSON.stringify(bad));
  assert.ok(!bad.ok && bad.errors.includes('body[0].fields[1].name: duplicate "a"'), JSON.stringify(bad));
  assert.ok(!bad.ok && bad.errors.some((e) => e.includes('unknown source "nope"')), JSON.stringify(bad));
  assert.match(signature('Form'), /^Form\{title\?, source\?, submit, fields:Field\[\]\}/);
  assert.match(catalogText(), /Field \(Form, DataTable actions\) = \{name, label, type\?:text\|email\|number\|date\|select\|multiselect\|textarea, options\?:string\[\], optionsFrom\?:\{source, key\}/);
});

test('DataTable actions: create + row actions validate; a row action needs fields or confirm; action sources must exist', () => {
  const data = { tokens: [], token_ops: [] };
  const fields = [{ name: 'name', label: 'Tên', required: true }, { name: 'scopes', label: 'Quyền', type: 'multiselect', options: ['a', 'b'] }];
  const ok = validatePage(page([{ c: 'DataTable', source: 'tokens', cols: [{ key: 'name', label: 'Tên' }], actions: {
    create: { label: 'Thêm token', source: 'token_ops', fields },
    row: [
      { label: 'Sửa', title: 'Sửa {name}', source: 'token_ops', fields: [{ name: 'id', label: 'id', hidden: true, value: '{id}' }, ...fields] },
      { label: 'Thu hồi', source: 'token_ops', confirm: 'Thu hồi {name}?', tone: 'danger', when: { key: 'revoked', empty: true } },
    ],
  } }], data));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  const bad = validatePage(page([{ c: 'DataTable', source: 'tokens', cols: [{ key: 'name', label: 'Tên' }], actions: {
    create: { label: 'Thêm', source: 'missing', fields },
    row: [{ label: 'X', source: 'token_ops' }, { label: 'Y', source: 'token_ops', confirm: 'y', fields: [{ name: 'a', label: 'A', allowCustom: true }] }],
  } }], data));
  assert.ok(!bad.ok);
  assert.ok(!bad.ok && bad.errors.includes('body[0].actions.row[0]: needs fields (a form) or confirm (a confirm dialog)'), JSON.stringify(bad));
  assert.ok(!bad.ok && bad.errors.includes('body[0].actions.row[1].fields[0].allowCustom: only for type select | multiselect'), JSON.stringify(bad));
  const tone = validatePage(page([{ c: 'DataTable', source: 'tokens', cols: [{ key: 'name', label: 'Tên' }], actions: { row: [{ label: 'Y', source: 'token_ops', confirm: 'y', tone: 'warn' }] } }], data));
  assert.ok(!tone.ok && tone.errors.some((e) => e.startsWith('body[0].actions.row[0].tone')), JSON.stringify(tone));
  const missing = validatePage(page([{ c: 'DataTable', source: 'tokens', cols: [{ key: 'name', label: 'Tên' }], actions: { create: { label: 'Thêm', source: 'missing', fields } } }], data));
  assert.ok(!missing.ok && missing.errors.some((e) => e.includes('unknown source "missing"')), JSON.stringify(missing));
  assert.match(signature('DataTable'), /actions\?:\{create\?:\{label, title\?, source, submit\?, fields:/);
});

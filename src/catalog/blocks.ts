// The catalog: the ONLY vocabulary Claude may use in a page spec.
// Pure Zod — importable from Astro, Svelte and the MCP server (Node) alike.
// Adding a block = add an entry here + a component in src/blocks + a line in src/renderer/registry.ts.
// Text fields accept inline markup: `code`, **bold**, [label](#anchor), "\n".
import { z } from 'zod';

const format = z.enum(['text', 'money', 'date', 'badge', 'code']).describe('Format');
const tone = z.enum(['danger', 'warn', 'success', 'info', 'neutral']).describe('Tone');
const col = z.object({ key: z.string(), label: z.string(), format: format.optional() });
const text = z.union([z.string(), z.array(z.string())]).describe('string|string[]');
const children = z.array(z.unknown()).min(1).describe('Block[]');
const toc = z.string().optional().describe('label in the side table of contents');
const info = text.optional().describe('string|string[]');
const refresh = z.number().min(0).max(3600).optional().describe('seconds between re-reads of the (persisted) source; 0 / absent = never');
/** Icon names of src/lib/icons.ts (flat duotone SVG, kept in step by src/renderer/icons.test.ts); the last six are synonyms. */
export const SECTION_ICONS = [
  'brain', 'robot', 'tasks', 'share', 'chart', 'book', 'activity', 'history', 'home', 'settings', 'database', 'users', 'bell',
  'search', 'code', 'file', 'calendar', 'shield', 'cloud', 'bolt', 'folder', 'star', 'flag', 'link', 'chat', 'key', 'globe',
  'layers', 'list', 'server', 'eye', 'tag',
  'memory', 'agent', 'checklist', 'analytics', 'reference', 'log',
] as const;
/** Colour names (tokens.css --c-pal-<name>, light + dark). */
export const SECTION_COLORS = ['blue', 'green', 'amber', 'violet', 'teal', 'rose', 'slate', 'orange', 'indigo', 'cyan', 'pink', 'red'] as const;
const sectionColor = z.string()
  .regex(new RegExp(`^(${SECTION_COLORS.join('|')}|#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6})$`), `${SECTION_COLORS.join(' | ')} or #rgb / #rrggbb`)
  .describe(`${SECTION_COLORS.join('|')}|hex`);
const cell = z.union([
  z.string(),
  z.object({ t: z.string(), tone: tone.optional(), badge: z.boolean().optional(), mono: z.boolean().optional(), span: z.number().int().min(2).optional() }),
]);

/** A Form field (Form block, DataTable action dialogs). Rows stay flat strings: multiselect sends its values joined with ", ". */
export const formField = z.object({
  name: z.string().describe('row key the value is sent as (and prefilled from, in a row action)'),
  label: z.string(),
  type: z.enum(['text', 'email', 'number', 'date', 'select', 'multiselect', 'textarea']).optional(),
  options: z.array(z.string()).optional(),
  optionsFrom: z.object({ source: z.string(), key: z.string() }).optional()
    .describe('options = distinct non-empty values of that column of the source rows (list cells split on ","), after options'),
  allowCustom: z.boolean().optional().describe('select / multiselect: the user may also type a value not in the options'),
  value: z.string().optional().describe('default value; {key} = that column of the clicked row (row actions)'),
  required: z.boolean().optional(),
  hint: z.string().optional().describe('small help text under the field'),
  readonly: z.boolean().optional().describe('shown, not editable (still sent)'),
  hidden: z.boolean().optional().describe('not shown, still sent (an id)'),
});
const when = z.object({
  key: z.string(), equals: z.string().optional(), notEquals: z.string().optional(), empty: z.boolean().optional(),
}).describe('row filter: every condition given must hold (no condition: the value is non-empty)');
const tableAction = {
  label: z.string(),
  title: z.string().optional().describe('dialog heading; {key} = column of the row'),
  source: z.string().describe('source the values are added to (POST /api/rows?source=…); list it in persist'),
  submit: z.string().optional().describe('submit button label (default: label)'),
};

/** URL prefixes an Embed may show (each a whole host or host + path; https only). */
export const EMBED_ALLOW = [
  'https://www.google.com/maps', 'https://maps.google.com/', 'https://www.openstreetmap.org/export/embed.html',
  'https://www.youtube.com/embed/', 'https://www.youtube-nocookie.com/embed/', 'https://player.vimeo.com/video/',
  'https://docs.google.com/', 'https://calendar.google.com/calendar/embed', 'https://lookerstudio.google.com/embed/',
];
export const embedAllowed = (src: string) => {
  let url: URL;
  try { url = new URL(src); } catch { return false; }
  return url.protocol === 'https:' && !url.username && !url.password && EMBED_ALLOW.some((p) => src.startsWith(p));
};

export const blocks = {
  // ── layout / containers (children: Block[]) ─────────────────────────────
  Grid: {
    doc: 'Columns containing other blocks',
    props: z.object({ cols: z.number().int().min(1).max(4).optional(), children }),
  },
  Section: {
    doc: 'Titled section (h2); id makes it linkable; info = ⓘ popup with long guidance; open = collapsible (true open, false closed; not on a tab Section); '
      + 'icon = flat coloured icon before the title (tab button, heading, Mục lục); color = colour of the icon and of the active tab underline (palette name or hex)',
    props: z.object({
      id: z.string().optional(), toc, title: z.string(), info, open: z.boolean().optional(),
      icon: z.enum(SECTION_ICONS).optional(), color: sectionColor.optional(), children,
    }),
  },
  Ticket: {
    doc: 'Issue card with severity stripe; anchor = ref lowercased (BUG-01 → #bug-01)',
    props: z.object({
      ref: z.string(), toc, title: z.string(),
      severity: z.object({ label: z.string(), tone }),
      tags: z.array(z.object({ text: z.string(), tone: tone.optional() })).optional(),
      children,
    }),
  },
  Part: {
    doc: 'Labeled sub-part inside a Ticket/Section (small uppercase label)',
    props: z.object({ id: z.string().optional(), label: z.string(), children }),
  },
  Card: {
    doc: 'Collapsible card (h3 title + optional sub line), open unless open=false; works without JS; id makes it linkable; info = ⓘ popup with long guidance; dense = less padding (default: layout.dense)',
    props: z.object({
      id: z.string().optional(), title: z.string(), sub: z.string().optional(), open: z.boolean().optional(), dense: z.boolean().optional(), info, children,
    }),
  },

  // ── content ─────────────────────────────────────────────────────────────
  Prose: {
    doc: 'Paragraphs; note=true → small muted text',
    props: z.object({ text, note: z.boolean().optional() }),
  },
  Callout: {
    doc: 'Highlighted message box',
    props: z.object({ tone: tone.optional(), title: z.string().optional(), text }),
  },
  Dialogue: {
    doc: 'Story scene: lines spoken by named characters; a line without who is narration',
    props: z.object({
      title: z.string().optional(),
      lines: z.array(z.object({ who: z.string().optional(), text: z.string() })).min(1),
    }),
  },
  Cards: {
    doc: 'Grid of small titled cards (key points, mechanisms)',
    props: z.object({ items: z.array(z.object({ title: z.string(), text: z.string() })).min(1) }),
  },
  Table: {
    doc: 'Static table; cell = text or {t, tone?, badge?, mono?, span?}',
    props: z.object({
      cols: z.array(z.union([z.string(), z.object({ label: z.string(), mono: z.boolean().optional() })])).min(1),
      rows: z.array(z.array(cell)).min(1),
    }),
  },
  Code: {
    doc: 'Code/diff block; add/del = 1-based line numbers to highlight; "// …" dimmed; copy = Copy button (drafts to paste); wrap = long text lines wrap (logs, Markdown drafts)',
    props: z.object({
      code: z.string(), file: z.string().optional(),
      add: z.array(z.number().int()).optional(), del: z.array(z.number().int()).optional(),
      copy: z.boolean().optional(), wrap: z.boolean().optional(),
    }),
  },
  Mermaid: {
    doc: 'Mermaid diagram (sequenceDiagram, flowchart…) rendered in the browser from the source, click to zoom; without JS the source shows',
    props: z.object({ code: z.string().min(1), caption: z.string().optional() }),
  },
  List: {
    doc: 'Bullet list, or numbered steps when ordered=true',
    props: z.object({ items: z.array(z.string()).min(1), ordered: z.boolean().optional() }),
  },
  Gallery: {
    doc: 'Screenshots with captions, click to zoom; src = file in public/tasks/<id>/',
    props: z.object({
      items: z.array(z.object({ src: z.string(), caption: z.string().optional(), tag: z.string().optional(), alt: z.string().optional() })).min(1),
      phone: z.boolean().optional(),
    }),
  },
  Embed: {
    doc: 'External page in a frame (Google Maps embed, OpenStreetMap, YouTube, Google Docs / Calendar…); src must start with one of EMBED_ALLOW (https); works without JS',
    props: z.object({
      src: z.string().refine(embedAllowed, { message: 'src: https URL starting with one of the allowed embeds (see EMBED_ALLOW in src/catalog/blocks.ts)' })
        .meta({ examples: ['https://www.google.com/maps?q=Ph%C3%BA%20Qu%E1%BB%91c&output=embed'] }),
      title: z.string(),
      height: z.number().int().min(120).max(2000).optional().describe('px, default 420'),
      caption: z.string().optional(),
    }),
  },
  Diagram: {
    doc: 'Node/edge diagram (C4, dependency map) drawn as SVG; x/y = node centers in a width×height canvas',
    props: z.object({
      title: z.string().optional(),
      width: z.number().int().min(200), height: z.number().int().min(100),
      nodes: z.array(z.object({
        id: z.string(), x: z.number(), y: z.number(), label: z.string(), tag: z.string().optional(),
        style: z.enum(['default', 'ext', 'hub', 'done']).optional(),
      })).min(1),
      edges: z.array(z.object({
        from: z.string(), to: z.string(), label: z.string().optional(),
        kind: z.enum(['default', 'bad', 'warn', 'contract', 'new']).optional(),
        offset: z.number().optional().describe('px shift sideways, to separate a pair of opposite edges'),
        at: z.number().min(0).max(1).optional().describe('label position along the edge (0..1)'),
      })).optional(),
      groups: z.array(z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number(), label: z.string().optional(), tone: tone.optional() })).optional(),
      legend: z.array(z.object({
        label: z.string(),
        edge: z.enum(['default', 'bad', 'warn', 'contract', 'new']).optional(),
        node: z.enum(['default', 'ext', 'hub', 'done']).optional(),
        group: tone.optional(),
      })).optional(),
      caption: z.string().optional(),
    }),
  },
  Matrix: {
    doc: 'Adjacency matrix (row → col). cell = [row, col, total, highlighted]; highlighted>0 shows red, rings = pairs to outline (cycles)',
    props: z.object({
      rows: z.array(z.string()).min(1),
      cols: z.array(z.string()).min(1),
      cells: z.array(z.tuple([z.string(), z.string(), z.number(), z.number()])).describe('[row, col, total, highlighted][]'),
      rings: z.array(z.tuple([z.string(), z.string()])).optional().describe('[a, b][]'),
      corner: z.string().optional(),
    }),
  },
  Questions: {
    doc: 'Numbered questions to confirm, each with an optional rationale',
    props: z.object({ items: z.array(z.object({ id: z.string(), q: z.string(), why: z.string().optional() })).min(1) }),
  },
  Facts: {
    doc: 'Label → value pairs (overview: target, file, symptom, goal)',
    props: z.object({ items: z.array(z.object({ label: z.string(), value: z.string() })).min(1) }),
  },
  Checklist: {
    doc: 'Checklist: each item done or not, with an optional detail line (where it was checked, links)',
    props: z.object({
      items: z.array(z.object({ text: z.string(), done: z.boolean(), detail: z.string().optional() })).min(1),
    }),
  },

  // ── learning: walkthroughs (static) and practice (interactive) ───────────
  // Blocks with `interactive: true` make their page hydrate even without data sources.
  Steps: {
    doc: 'Numbered walkthrough / evidence timeline; each step has a title, text, optional code / terminal output and an optional screenshot (src = file in public/tasks/<id>/, click to zoom)',
    props: z.object({
      items: z.array(z.object({
        title: z.string(), text: text.optional(), code: z.string().optional(), src: z.string().optional(), alt: z.string().optional(),
      })).min(1),
    }),
  },
  Terminal: {
    doc: 'Terminal transcript: lines starting "$ " are commands, "! " errors, the rest output',
    props: z.object({ title: z.string().optional(), text: z.string() }),
  },
  Quiz: {
    interactive: true,
    doc: 'Multiple-choice questions graded on click; answer = index of the right choice; pass = percent right that passes the lesson (gated skills)',
    props: z.object({
      title: z.string().optional(),
      pass: z.number().int().min(1).max(100).optional(),
      items: z.array(z.object({
        q: z.string(), choices: z.array(z.string()).min(2), answer: z.number().int().min(0), why: z.string().optional(),
      })).min(1),
    }),
  },
  Bisect: {
    interactive: true,
    doc: 'Practice: find the first failing item of an ordered list by testing items (git bisect, pipeline stages). First item is known good, last known bad',
    props: z.object({
      title: z.string().optional(),
      task: z.string(),
      items: z.array(z.object({ id: z.string(), label: z.string(), detail: z.string().optional() })).min(3),
      firstBad: z.string().describe('id of the first failing item'),
      skip: z.array(z.string()).optional().describe('ids that cannot be tested (e.g. broken build)'),
      verb: z.string().optional().describe('test button label, e.g. "Chạy test"'),
    }),
  },
  Reduce: {
    interactive: true,
    doc: 'Practice (delta debugging): find a minimal set of items that still fails. remove = start from the full failing input and drop items; apply = start from the good system and apply differences',
    props: z.object({
      title: z.string().optional(),
      task: z.string(),
      mode: z.enum(['remove', 'apply']),
      items: z.array(z.object({
        id: z.string(), label: z.string(),
        good: z.string().optional().describe('apply mode: value on the good system'),
        bad: z.string().optional().describe('apply mode: value on the failing system'),
      })).min(2),
      culprits: z.array(z.array(z.string()).min(1)).min(1).describe('[id[]]: fails when every id of any set is present'),
    }),
  },
  Shell: {
    interactive: true,
    doc: 'Practice: mini shell over files (cat grep cut awk sort uniq head tail wc, piped with |); each task is graded by comparing the output',
    props: z.object({
      title: z.string().optional(),
      files: z.record(z.string(), z.string()).describe('{name: content}'),
      start: z.string().optional().describe('command prefilled in the prompt'),
      tasks: z.array(z.object({
        q: z.string(), answer: z.string().describe('expected output (trimmed)'),
        hint: z.string().optional(), solution: z.string().optional(),
      })).min(1),
    }),
  },
  Threads: {
    interactive: true,
    doc: 'Practice: run threads one step at a time in any order to expose a race (final vars ≠ expect) or a deadlock. Ops: load var→reg, add value to reg, store reg→var, lock/unlock a mutex',
    props: z.object({
      title: z.string().optional(),
      task: z.string(),
      goal: z.enum(['race', 'deadlock']),
      vars: z.record(z.string(), z.number()).describe('{name: initial value}'),
      expect: z.record(z.string(), z.number()).optional().describe('race: correct final values'),
      threads: z.array(z.object({
        name: z.string(),
        steps: z.array(z.object({
          op: z.enum(['load', 'add', 'store', 'lock', 'unlock']),
          var: z.string().optional().describe('load/store: shared var; lock/unlock: mutex name'),
          value: z.number().optional().describe('add: amount'),
        })).min(1),
      })).min(2).max(4),
    }),
  },
  DebugTrace: {
    interactive: true,
    doc: 'Practice: debugger over a recorded run — step into/over/out, breakpoints, watch a variable, call stack; learner names the first wrong line',
    props: z.object({
      title: z.string().optional(),
      task: z.string(),
      code: z.string(),
      trace: z.array(z.object({
        line: z.number().int().min(1),
        stack: z.array(z.object({ fn: z.string(), vars: z.record(z.string(), z.string()) })).min(1).describe('innermost frame last'),
      })).min(1),
      answer: z.number().int().min(1).describe('first wrong line'),
    }),
  },
  AlgoTrace: {
    interactive: true,
    doc: 'Recorded states of an algorithm. view array = cells (cols > 1 → 2D grid), graph = nodes at x/y + edges (trees, linked lists). mode watch = step / play; do = learner clicks the cell (index) or node (id) each next frame names in `pick`. values / edges carry over from the previous frame when omitted',
    props: z.object({
      title: z.string().optional(),
      task: z.string().optional(),
      view: z.enum(['array', 'graph']),
      mode: z.enum(['watch', 'do']).optional().describe('default watch'),
      cols: z.number().int().min(1).optional().describe('array: cells per row (2D table)'),
      rowLabels: z.array(z.string()).optional(),
      colLabels: z.array(z.string()).optional().describe('array: header per column (default: index)'),
      nodes: z.array(z.object({ id: z.string(), x: z.number(), y: z.number(), label: z.string().optional() })).optional(),
      edges: z.array(z.tuple([z.string(), z.string()])).optional().describe('[from, to][]'),
      directed: z.boolean().optional(),
      width: z.number().int().min(100).optional(), height: z.number().int().min(60).optional(),
      frames: z.array(z.object({
        note: z.string(),
        values: z.union([z.array(z.union([z.string(), z.number()])), z.record(z.string(), z.union([z.string(), z.number()]))]).optional()
          .describe('array: cell values; graph: {node id: value}'),
        edges: z.array(z.tuple([z.string(), z.string()])).optional().describe('graph: replaces the edges from here on'),
        marks: z.record(z.string(), z.enum(['current', 'compare', 'done', 'found', 'visited', 'frontier', 'removed'])).optional()
          .describe('{cell index | node id: state}'),
        path: z.array(z.tuple([z.string(), z.string()])).optional().describe('graph: edges to highlight'),
        pointers: z.record(z.string(), z.union([z.number(), z.string()])).optional().describe('{name: cell index | node id}'),
        vars: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
        pick: z.union([z.number().int(), z.string()]).optional().describe('do: what the learner clicks to reach this frame'),
        hint: z.string().optional().describe('do: shown after a wrong click'),
      })).min(1),
    }),
  },
  LineChart: {
    doc: 'Line chart (static SVG): one or more series of [x, y] points; log = logarithmic y axis',
    props: z.object({
      title: z.string().optional(),
      xLabel: z.string().optional(), yLabel: z.string().optional(),
      log: z.boolean().optional(),
      series: z.array(z.object({ label: z.string(), points: z.array(z.tuple([z.number(), z.number()])).min(2) })).min(1).max(6),
      caption: z.string().optional(),
    }),
  },

  UiMock: {
    doc: 'Static mock of one app / game screen: window frame (title, tabs), rows of slots, buttons, progress, chips, '
      + 'stat lines, list, image, text; optional toast and dialog on top. Restyle per project with a theme skin '
      + '("skin" on the block). size: sm|md|lg width',
    props: z.object({
      title: z.string().optional(),
      sub: z.string().optional(),
      size: z.enum(['sm', 'md', 'lg']).optional(),
      tabs: z.array(z.object({ label: z.string(), active: z.boolean().optional(), badge: z.string().optional() })).max(8).optional(),
      rows: z.array(z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('text'), text, tone: tone.optional(), muted: z.boolean().optional(), center: z.boolean().optional() }),
        z.object({
          kind: z.literal('slots'), cols: z.number().int().min(1).max(12).optional(), label: z.string().optional(),
          items: z.array(z.object({
            icon: z.string().max(8).optional().describe('emoji / 1–2 letters'), src: z.string().optional().describe('image file'),
            label: z.string().optional(), count: z.union([z.number(), z.string()]).optional(),
            tone: tone.optional(), empty: z.boolean().optional(), selected: z.boolean().optional(), locked: z.boolean().optional(),
          })).min(1).max(60),
        }),
        z.object({
          kind: z.literal('buttons'), align: z.enum(['start', 'center', 'end', 'between', 'stretch']).optional(),
          items: z.array(z.object({
            label: z.string(), variant: z.enum(['primary', 'secondary', 'danger', 'ghost']).optional(),
            icon: z.string().max(8).optional(), disabled: z.boolean().optional(), hint: z.string().optional().describe('key / shortcut'),
          })).min(1).max(6),
        }),
        z.object({ kind: z.literal('progress'), label: z.string().optional(), value: z.number(), max: z.number().positive().optional(), tone: tone.optional(), text: z.string().optional().describe('shown instead of value/max') }),
        z.object({ kind: z.literal('chips'), items: z.array(z.object({ text: z.string(), tone: tone.optional(), icon: z.string().max(8).optional() })).min(1) }),
        z.object({ kind: z.literal('stats'), cols: z.number().int().min(1).max(4).optional(), items: z.array(z.object({ label: z.string(), value: z.union([z.string(), z.number()]), tone: tone.optional() })).min(1) }),
        z.object({ kind: z.literal('list'), items: z.array(z.object({ text: z.string(), sub: z.string().optional(), icon: z.string().max(8).optional(), right: z.string().optional(), selected: z.boolean().optional(), tone: tone.optional() })).min(1) }),
        z.object({ kind: z.literal('image'), src: z.string(), alt: z.string().optional() }),
        z.object({ kind: z.literal('divider'), label: z.string().optional() }),
      ])).min(1).max(30),
      toast: z.object({ text: z.string(), tone: tone.optional() }).optional(),
      dialog: z.object({
        title: z.string(), text: text.optional(),
        buttons: z.array(z.object({ label: z.string(), variant: z.enum(['primary', 'secondary', 'danger', 'ghost']).optional() })).max(3).optional(),
      }).optional(),
      caption: z.string().optional(),
    }),
  },

  // ── data-bound (source = key of page.data) ──────────────────────────────
  StatCards: {
    doc: 'KPI cards; value is static, or computed live from a source (count | sum of field); refresh = re-read those sources every n seconds',
    props: z.object({
      refresh: refresh.describe('seconds between re-reads of the persisted sources of the items; 0 / absent = never'),
      items: z.array(z.object({
        label: z.string(),
        value: z.union([z.string(), z.number()]).optional(),
        source: z.string().optional(),
        agg: z.enum(['count', 'sum']).optional(),
        field: z.string().optional(),
        format: format.optional(),
      })).min(1).max(6),
    }),
  },
  FilterBar: {
    doc: 'Search box + select filters bound to a source (options derived from data)',
    props: z.object({
      source: z.string(),
      search: z.string().optional().describe('placeholder; omit to hide search'),
      filters: z.array(z.object({ field: z.string(), label: z.string() })).optional(),
    }),
  },
  DataChart: {
    doc: 'Live chart of a source rows (filtered, like DataTable): bar = horizontal ranking (top `limit`, default 10), '
      + 'column = columns over x, stack = stacked columns (parts of a whole per x), line = lines over x, scatter = one dot per row '
      + 'at (x, series[0]) — size = bubble area, color = category with legend, label = point name, median = dashed median lines '
      + '(four quadrants). Zero baseline (not scatter), hover / focus shows the values; pair it with a DataTable of the same source (the table view)',
    props: z.object({
      source: z.string(),
      kind: z.enum(['bar', 'column', 'stack', 'line', 'scatter']),
      x: z.string().describe('field naming each bar / x position (day, name…); scatter: numeric field of the x axis'),
      series: z.array(z.object({ field: z.string(), label: z.string() })).min(1).max(6).describe('numeric fields; colors in fixed order; scatter: series[0] = y'),
      xLabel: z.string().optional().describe('scatter: x axis title (default: the x field)'),
      size: z.string().optional().describe('scatter: numeric field → bubble area'),
      label: z.string().optional().describe('scatter: field naming each point (tooltip; drawn beside the point when ≤ 12 points)'),
      color: z.string().optional().describe('scatter: field → categorical colour + legend (up to 6 values; more: the 5 most frequent + "khác")'),
      median: z.boolean().optional().describe('scatter: dashed median lines on both axes'),
      title: z.string().optional().describe('say what the reader should see'),
      caption: z.string().optional(),
      order: z.enum(['data', 'x', 'value']).optional().describe('default: bar → value (high first), others → x ascending'),
      limit: z.number().int().min(1).max(60).optional().describe('bar: top N; over x: last N'),
      unit: z.enum(['number', 'pct']).optional().describe('pct: values are percentages (0–100)'),
      target: z.object({ value: z.number(), label: z.string() }).optional().describe('reference line (threshold, target)'),
      refresh,
    }),
  },
  DataTable: {
    doc: 'Table of a source rows (filtered); click a row to select it. Opt-in: sort = click a header (asc → desc → off), '
      + 'shift+click or the sort bar adds keys (numbers, dates, text); columns = picker to show / hide columns; resizable = drag '
      + 'column edges; pageSize = draw one page at a time (pager); refresh = re-read the source every n seconds; remember = keep the view in the browser; '
      + 'actions = create button + per-row buttons opening a dialog (Form fields prefilled from the row, or a confirm), '
      + 'submit adds a row to the action source (backend errors shown in the dialog) and re-reads the table source; a row action without '
      + 'fields but with confirm only confirms and sends {id}; when = only on rows whose key equals / notEquals / is empty (bare key: non-empty)',
    props: z.object({
      source: z.string(), title: z.string().optional(), cols: z.array(col).min(1),
      sort: z.boolean().optional().describe('sortable headers + sort bar (multi-column)'),
      sortBy: z.array(z.object({ key: z.string(), dir: z.enum(['asc', 'desc']).optional() })).optional()
        .describe('initial sort, first = primary (implies sort)'),
      columns: z.boolean().optional().describe('column picker: show / hide columns'),
      hiddenCols: z.array(z.string()).optional().describe('col keys hidden at first'),
      remember: z.string().optional().describe('localStorage key: keeps sort + shown columns + widths across reloads'),
      resizable: z.boolean().optional().describe('drag a header edge to set a column width (double-click: automatic); long text is cut with a tooltip'),
      wrap: z.boolean().optional().describe('resizable: long text wraps instead of being cut'),
      pageSize: z.number().int().min(5).max(1000).optional().describe('rows per page: only one page is drawn, pager below; filter / sort / search still cover every row'),
      refresh,
      actions: z.object({
        create: z.object({ ...tableAction, fields: z.array(formField).min(1).describe('Field[]') }).optional()
          .describe('toolbar button opening an empty form'),
        row: z.array(z.object({
          ...tableAction,
          fields: z.array(formField).optional().describe('Field[]'),
          confirm: z.string().optional().describe('confirm text; without fields the dialog only confirms and sends {id} of the row'),
          tone: z.enum(['danger']).optional(),
          when: when.optional(),
        })).optional().describe('one button per action in a last column "Thao tác"'),
      }).optional().describe('CRUD buttons: submit = add a row to the action source, then re-read the table source'),
    }),
  },
  Flow: {
    interactive: true,
    doc: 'Animated node / edge diagram (agents connected to a hub, architecture): nodes laid out automatically in layers '
      + '(layout lr | tb) unless they give x/y (top-left, relative to their group); parent = group node drawn around its '
      + 'children; status colours (online pulses green, idle amber, offline grey, warn / error); animated edges move from → to, '
      + 'an edge whose activity grows pulses once. source = rows {type: node | edge, ...same fields} merged over the static '
      + 'nodes / edges by id; refresh = seconds between re-reads of that (persisted) source. Click a node for its fields; '
      + 'pan, ctrl+wheel zoom, drag nodes (interactive, default true); groups open / close (▾ / ▸, ⊞ / ⊟), collapsed = first state',
    props: z.object({
      title: z.string().optional(),
      height: z.number().int().min(160).max(2000).optional().describe('px, default 420'),
      nodes: z.array(z.object({
        id: z.string(), label: z.string(), sub: z.string().optional(),
        kind: z.enum(['agent', 'hub', 'store', 'service', 'client', 'group']).optional(),
        parent: z.string().optional().describe('id of the group node it is drawn inside'),
        collapsed: z.boolean().optional().describe('group starts closed (one box, children hidden, edges merged onto it); the viewer opens / closes it'),
        status: z.enum(['online', 'idle', 'offline', 'ok', 'warn', 'error']).optional(),
        x: z.number().optional(), y: z.number().optional(),
      })).optional(),
      edges: z.array(z.object({
        id: z.string().optional(), from: z.string(), to: z.string(), label: z.string().optional(),
        animated: z.boolean().optional(), status: z.enum(['online', 'idle', 'offline', 'ok', 'warn', 'error']).optional(),
        activity: z.number().optional().describe('counter; growth between two reads pulses the edge'),
      })).optional(),
      source: z.string().optional().describe('rows {type: node | edge, ...}; merged over nodes / edges by id'),
      refresh: z.number().min(0).max(3600).optional().describe('seconds between re-reads of source (persisted); 0 / absent = never'),
      layout: z.enum(['lr', 'tb']).optional().describe('automatic layout direction, default lr'),
      legend: z.boolean().optional().describe('status legend, default true'),
      interactive: z.boolean().optional().describe('pan / zoom / drag nodes, default true'),
      caption: z.string().optional(),
    }),
  },
  DetailPanel: {
    doc: 'Shows fields of the selected row of a source',
    props: z.object({ source: z.string(), title: z.string().optional(), fields: z.array(col).min(1) }),
  },
  Form: {
    doc: 'Form; on submit adds a row to `source` (if given) and shows a toast (a backend refusal is shown in the form). '
      + 'Field types text | email | number | date | select | multiselect (values joined with ", ") | textarea; optionsFrom = options '
      + 'from a source column; allowCustom = type a value not listed; value / required / hint / readonly / hidden',
    props: z.object({
      title: z.string().optional(),
      source: z.string().optional(),
      submit: z.string(),
      fields: z.array(formField).min(1).describe('Field[]'),
    }),
  },
  Widget: {
    interactive: true,
    doc: 'INTERNAL — what a project widget instance (e.g. travel.LiveMap) expands to; never write it in a spec, use the widget name',
    props: z.object({
      name: z.string(), html: z.string(), csp: z.string(), height: z.number(),
      props: z.record(z.string(), z.unknown()), bind: z.array(z.string()), write: z.array(z.string()),
      geolocation: z.boolean(), popups: z.boolean(),
    }),
  },
} as const;

export type BlockName = keyof typeof blocks;
export type PropsOf<N extends BlockName> = z.infer<(typeof blocks)[N]['props']>;
export type Col = z.infer<typeof col>;
export type FormField = z.infer<typeof formField>;
export type Cell = z.infer<typeof cell>;

export const blockNames = Object.keys(blocks) as BlockName[];

/** Blocks that need JS in the browser: a page using one hydrates even without data sources. */
export const interactiveBlocks = new Set(blockNames.filter((n) => 'interactive' in blocks[n]));

/** Anchor id of a node, used by the block itself and by the table of contents. */
export function anchorOf(node: { c: string; id?: unknown; ref?: unknown }): string | undefined {
  if (node.c === 'Ticket' && typeof node.ref === 'string') return node.ref.toLowerCase().replace(/[^\w-]+/g, '-');
  return typeof node.id === 'string' ? node.id : undefined;
}

// A small but real Unix shell over in-memory text files, for command-line practice blocks:
// cat, ls, grep, cut, awk, sort, uniq, head, tail, wc, chained with `|`. Every stage's output is kept,
// so the UI can show how each command narrows the data. Messages are Vietnamese (shown to learners).

export type Files = Record<string, string[]>;
export type Stage = { cmd: string; out: string[]; error?: string };
export type PipelineRun = { stages: Stage[]; output: string[]; error?: string };

/** `{name: content}` → `{name: lines}`; a trailing newline does not make an extra empty line. */
export function toFiles(record: Record<string, string>): Files {
  return Object.fromEntries(Object.entries(record).map(([name, text]) => [name, text.replace(/\n$/, '').split('\n')]));
}

/** Splits a command line into words, honouring '…' and "…" (a quoted part glues to the word around it, like -d' '). */
export function words(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let has = false;
  let q: string | null = null;
  for (const ch of line) {
    if (q) {
      if (ch === q) q = null;
      else cur += ch;
    } else if (ch === "'" || ch === '"') {
      q = ch;
      has = true;
    } else if (/\s/.test(ch)) {
      if (has || cur) out.push(cur);
      cur = '';
      has = false;
    } else {
      cur += ch;
      has = true;
    }
  }
  if (q) throw new Error('thiếu dấu nháy đóng');
  if (has || cur) out.push(cur);
  return out;
}

/** Splits on `|` outside quotes. */
export function splitPipes(line: string): string[] {
  const parts: string[] = [];
  let cur = '';
  let q: string | null = null;
  for (const ch of line) {
    if (q) {
      if (ch === q) q = null;
      cur += ch;
    } else if (ch === "'" || ch === '"') {
      q = ch;
      cur += ch;
    } else if (ch === '|') {
      parts.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  parts.push(cur.trim());
  return parts;
}

type Parsed = { flags: Set<string>; values: Record<string, string>; args: string[] };

/** Short options; `withValue` options take the next word or the rest of the same word (-d, -d: , -n5). */
function parseOpts(argv: string[], withValue: string[]): Parsed {
  const flags = new Set<string>();
  const values: Record<string, string> = {};
  const args: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const w = argv[i];
    if (w.startsWith('-') && w.length > 1 && !/^-\d/.test(w)) {
      for (let j = 1; j < w.length; j++) {
        const f = w[j];
        if (withValue.includes(f)) {
          const rest = w.slice(j + 1);
          if (rest !== '') values[f] = rest;
          else if (i + 1 < argv.length) values[f] = argv[++i];
          else throw new Error(`thiếu giá trị cho -${f}`);
          break;
        }
        flags.add(f);
      }
    } else if (/^-\d+$/.test(w)) {
      values.n = w.slice(1);
    } else args.push(w);
  }
  return { flags, values, args };
}

const fieldsOf = (line: string) => line.trim().split(/\s+/);
const numOf = (s: string) => {
  const m = s.trim().match(/^-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : 0;
};

/** Expands one argument to file names: exact name, a `*` glob, or a directory prefix (`src` → `src/…`). */
function expand(files: Files, arg: string): string[] {
  if (arg in files) return [arg];
  const names = Object.keys(files);
  if (arg.includes('*')) {
    const re = new RegExp(`^${arg.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`);
    return names.filter((n) => re.test(n));
  }
  const dir = arg.replace(/\/$/, '');
  return names.filter((n) => n.startsWith(`${dir}/`) || dir === '.');
}

type Input = { sources: { name: string; lines: string[] }[]; fromFiles: boolean };

/** File arguments, or stdin when there are none. */
function inputOf(files: Files, args: string[], stdin: string[] | null): Input {
  if (args.length) {
    const sources = args.flatMap((a) => {
      const names = expand(files, a);
      if (!names.length) throw new Error(`${a}: không có file này (có: ${Object.keys(files).join(', ')})`);
      return names.map((name) => ({ name, lines: files[name] }));
    });
    return { sources, fromFiles: true };
  }
  if (stdin === null) throw new Error(`lệnh đầu tiên cần đọc file, ví dụ "${Object.keys(files)[0] ?? 'file.txt'}"`);
  return { sources: [{ name: '(stdin)', lines: stdin }], fromFiles: false };
}

const allLines = (input: Input) => input.sources.flatMap((s) => s.lines);

type Cmd = (files: Files, argv: string[], stdin: string[] | null) => string[];

const grep: Cmd = (files, argv, stdin) => {
  const o = parseOpts(argv, ['e']);
  const pattern = o.values.e ?? o.args.shift();
  if (pattern === undefined) throw new Error('grep cần một mẫu tìm');
  const input = inputOf(files, o.args, stdin);
  const source = o.flags.has('E') ? pattern : o.flags.has('F') ? pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : pattern.replace(/[+?|(){}]/g, '\\$&');
  let re: RegExp;
  try {
    re = new RegExp(source, o.flags.has('i') ? 'i' : '');
  } catch {
    throw new Error(`mẫu không hợp lệ: ${pattern}`);
  }
  // Like real grep: file name prefixes when reading several files (or -r), unless -h.
  const named = input.fromFiles && (input.sources.length > 1 || o.flags.has('r')) && !o.flags.has('h');
  const out: string[] = [];
  for (const src of input.sources) {
    const hits = src.lines.map((l, i) => ({ l, n: i + 1 })).filter(({ l }) => re.test(l) !== o.flags.has('v'));
    if (o.flags.has('l')) {
      if (hits.length) out.push(src.name);
      continue;
    }
    if (o.flags.has('c')) {
      out.push(named ? `${src.name}:${hits.length}` : String(hits.length));
      continue;
    }
    for (const { l, n } of hits) {
      const prefix = `${named ? `${src.name}:` : ''}${o.flags.has('n') ? `${n}:` : ''}`;
      if (o.flags.has('o')) out.push(...(l.match(new RegExp(re.source, `${re.flags}g`)) ?? []).map((m) => prefix + m));
      else out.push(prefix + l);
    }
  }
  return out;
};

function fieldList(spec: string): (n: number) => boolean {
  const parts = spec.split(',').map((p) => {
    const m = p.match(/^(\d*)-(\d*)$/);
    if (m) return { lo: m[1] ? Number(m[1]) : 1, hi: m[2] ? Number(m[2]) : Infinity };
    if (!/^\d+$/.test(p)) throw new Error(`danh sách cột không hợp lệ: ${spec}`);
    return { lo: Number(p), hi: Number(p) };
  });
  return (n) => parts.some((p) => n >= p.lo && n <= p.hi);
}

const cut: Cmd = (files, argv, stdin) => {
  const o = parseOpts(argv, ['d', 'f']);
  if (!o.values.f) throw new Error('cut cần -f, ví dụ -f4');
  const d = o.values.d ?? '\t';
  if (d.length !== 1) throw new Error('cut: -d chỉ nhận một ký tự');
  const keep = fieldList(o.values.f);
  return allLines(inputOf(files, o.args, stdin)).map((l) => (l.includes(d) ? l.split(d).filter((_, i) => keep(i + 1)).join(d) : l));
};

/** awk subset: [-F c] '[pattern] {print a, b}' where pattern is /re/ or $N op value. */
const awk: Cmd = (files, argv, stdin) => {
  const o = parseOpts(argv, ['F']);
  const prog = o.args.shift();
  if (!prog) throw new Error("awk cần chương trình, ví dụ '{print $4}'");
  const lines = allLines(inputOf(files, o.args, stdin));
  const m = prog.trim().match(/^(.*?)\s*(\{\s*print\s*(.*?)\s*\})?\s*$/);
  if (!m) throw new Error('awk: chỉ hỗ trợ dạng [điều kiện] {print …}');
  const cond = m[1].trim();
  const printArgs = m[2] ? m[3] || '$0' : '$0';
  if (!m[2] && !cond) throw new Error('awk: chương trình rỗng');
  const split = (l: string) => (o.values.F ? l.split(o.values.F) : fieldsOf(l));
  const field = (f: string[], line: string, ref: string) => {
    if (ref === '$0') return line;
    if (ref === '$NF') return f[f.length - 1] ?? '';
    if (ref === 'NF') return String(f.length);
    const k = ref.match(/^\$(\d+)$/);
    if (k) return f[Number(k[1]) - 1] ?? '';
    const s = ref.match(/^"(.*)"$/);
    if (s) return s[1];
    throw new Error(`awk: không hiểu "${ref}"`);
  };
  let test: (f: string[], line: string) => boolean = () => true;
  if (cond) {
    const re = cond.match(/^\/(.*)\/$/);
    const cmp = cond.match(/^(\$\w+)\s*(==|!=|>=|<=|>|<|~)\s*(.+)$/);
    if (re) {
      const r = new RegExp(re[1]);
      test = (_, line) => r.test(line);
    } else if (cmp) {
      const [, ref, op, raw] = cmp;
      const val = raw.trim().replace(/^"(.*)"$/, '$1');
      const numeric = /^-?\d+(\.\d+)?$/.test(val);
      test = (f, line) => {
        const v = field(f, line, ref);
        if (op === '~') return new RegExp(val.replace(/^\/(.*)\/$/, '$1')).test(v);
        const a = numeric ? numOf(v) : v;
        const b = numeric ? Number(val) : val;
        return op === '==' ? a === b : op === '!=' ? a !== b : op === '>=' ? a >= b : op === '<=' ? a <= b : op === '>' ? a > b : a < b;
      };
    } else throw new Error(`awk: không hiểu điều kiện "${cond}"`);
  }
  const refs = printArgs.split(',').map((s) => s.trim()).filter(Boolean);
  return lines.filter((l) => test(split(l), l)).map((l) => {
    const f = split(l);
    return refs.map((r) => field(f, l, r)).join(' ');
  });
};

const sort: Cmd = (files, argv, stdin) => {
  const o = parseOpts(argv, ['k', 't']);
  const lines = allLines(inputOf(files, o.args, stdin));
  const k = o.values.k ? Number(o.values.k.split(',')[0]) : 0;
  const key = (l: string) => (k ? (o.values.t ? l.split(o.values.t) : fieldsOf(l))[k - 1] ?? '' : l);
  const numeric = o.flags.has('n');
  const sorted = [...lines].sort((a, b) => {
    const x = key(a);
    const y = key(b);
    const c = numeric ? numOf(x) - numOf(y) || (a < b ? -1 : a > b ? 1 : 0) : x < y ? -1 : x > y ? 1 : 0;
    return o.flags.has('r') ? -c : c;
  });
  return o.flags.has('u') ? sorted.filter((l, i) => i === 0 || key(l) !== key(sorted[i - 1])) : sorted;
};

const uniq: Cmd = (files, argv, stdin) => {
  const o = parseOpts(argv, []);
  const out: [string, number][] = [];
  for (const l of allLines(inputOf(files, o.args, stdin))) {
    const last = out[out.length - 1];
    if (last && last[0] === l) last[1]++;
    else out.push([l, 1]);
  }
  const kept = o.flags.has('d') ? out.filter(([, c]) => c > 1) : out;
  return kept.map(([l, c]) => (o.flags.has('c') ? `${String(c).padStart(7)} ${l}` : l));
};

const headTail = (which: 'head' | 'tail'): Cmd => (files, argv, stdin) => {
  const o = parseOpts(argv, ['n']);
  const lines = allLines(inputOf(files, o.args, stdin));
  const n = o.values.n === undefined ? 10 : Number(o.values.n);
  if (!Number.isFinite(n)) throw new Error(`${which}: số dòng không hợp lệ`);
  return which === 'head' ? lines.slice(0, n) : lines.slice(Math.max(0, lines.length - n));
};

const wc: Cmd = (files, argv, stdin) => {
  const o = parseOpts(argv, []);
  if (!o.flags.has('l')) throw new Error('chỉ hỗ trợ wc -l (đếm dòng)');
  const input = inputOf(files, o.args, stdin);
  if (input.fromFiles && input.sources.length > 1) return input.sources.map((s) => `${s.lines.length} ${s.name}`);
  return [String(allLines(input).length)];
};

const COMMANDS: Record<string, Cmd> = {
  cat: (files, argv, stdin) => allLines(inputOf(files, argv, stdin)),
  ls: (files) => Object.keys(files).sort(),
  grep,
  cut,
  awk,
  sort,
  uniq,
  head: headTail('head'),
  tail: headTail('tail'),
  wc,
};

export const SUPPORTED = Object.keys(COMMANDS);

/** Runs a pipeline, keeping every stage's output. Stops at the first failing stage. */
export function runPipeline(files: Files, line: string): PipelineRun {
  const stages: Stage[] = [];
  let stdin: string[] | null = null;
  const parts = splitPipes(line);
  if (parts.some((p) => p === '')) return { stages, output: [], error: 'có dấu | thừa hoặc lệnh rỗng' };
  for (const cmd of parts) {
    try {
      const [name, ...argv] = words(cmd);
      const run = COMMANDS[name];
      if (!run) throw new Error(`${name}: lệnh không có ở đây (có: ${SUPPORTED.join(', ')})`);
      stdin = run(files, argv, stdin);
      stages.push({ cmd, out: stdin });
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      stages.push({ cmd, out: [], error });
      return { stages, output: [], error };
    }
  }
  return { stages, output: stdin ?? [] };
}

/** Output lines compared for grading: trimmed, inner whitespace collapsed, no blank lines at the end. */
export function normalize(lines: string[]): string[] {
  const out = lines.map((l) => l.trim().replace(/\s+/g, ' '));
  while (out.length && out[out.length - 1] === '') out.pop();
  return out;
}

/** True when `output` matches the expected answer text (as written in a spec). */
export function sameOutput(output: string[], answer: string): boolean {
  const a = normalize(output);
  const b = normalize(answer.split('\n'));
  return a.length === b.length && a.every((l, i) => l === b[i]);
}

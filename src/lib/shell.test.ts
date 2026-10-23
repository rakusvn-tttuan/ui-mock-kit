import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, runPipeline, sameOutput, toFiles, words } from './shell.ts';

const files = toFiles({
  'app.log': [
    '2026-10-23T08:00:01Z INFO GET /api/products 200 u001 35ms ok',
    '2026-10-23T08:00:04Z ERROR POST /api/payment 500 u007 120ms timeout calling bank-gw',
    '2026-10-23T08:00:06Z WARN GET /api/orders 404 u002 20ms not found',
    '2026-10-23T08:00:09Z ERROR POST /api/payment 504 u007 3200ms timeout calling bank-gw',
    '2026-10-23T08:00:12Z ERROR POST /api/cart 500 u003 80ms db pool exhausted',
  ].join('\n') + '\n',
  'src/cart.ts': 'const qty = parseFloat(input.qty);\nreturn qty * price;',
  'src/report.ts': 'const rate = parseFloat(cfg.rate);',
  'src/util.ts': 'export const ok = true;',
});

const out = (line: string) => runPipeline(files, line).output;

test('toFiles drops the trailing newline only', () => {
  assert.equal(files['app.log'].length, 5);
});

test('words keeps quoted parts glued, like a shell', () => {
  assert.deepEqual(words(`cut -d' ' -f4 "a b"`), ['cut', '-d ', '-f4', 'a b']);
  assert.throws(() => words("grep 'x"), /nháy/);
});

test('count-and-rank pipeline', () => {
  assert.deepEqual(normalize(out(`grep ERROR app.log | cut -d' ' -f4 | sort | uniq -c | sort -rn | head -1`)), ['2 /api/payment']);
  assert.deepEqual(out(`awk '$5 == 500' app.log | wc -l`), ['2']);
  assert.deepEqual(out(`grep ERROR app.log | head -n 1 | cut -d' ' -f1`), ['2026-10-23T08:00:04Z']);
  assert.deepEqual(out(`grep ERROR app.log | awk '$7 > 1000 {print $6, $7}'`), ['u007 3200ms']);
  assert.deepEqual(out(`grep -v -E 'ERROR|WARN' app.log | wc -l`), ['1']);
  assert.deepEqual(out(`grep -c -i error app.log`), ['3']);
});

test('several files: names prefixed like grep, globs and directories expand', () => {
  assert.deepEqual(out('grep -n parseFloat src/*.ts'), ['src/cart.ts:1:const qty = parseFloat(input.qty);', 'src/report.ts:1:const rate = parseFloat(cfg.rate);']);
  assert.deepEqual(out('grep -rl parseFloat src'), ['src/cart.ts', 'src/report.ts']);
  assert.deepEqual(out('grep -c parseFloat src/cart.ts'), ['1']);
  assert.deepEqual(out('ls'), ['app.log', 'src/cart.ts', 'src/report.ts', 'src/util.ts']);
});

test('errors stop the pipeline at the failing stage', () => {
  const r = runPipeline(files, 'grep ERROR nope.log | wc -l');
  assert.equal(r.stages.length, 1);
  assert.match(r.error ?? '', /không có file/);
  assert.match(runPipeline(files, 'cat app.log | rm -rf').error ?? '', /lệnh không có/);
  assert.match(runPipeline(files, 'grep ERROR app.log |').error ?? '', /thừa/);
  assert.match(runPipeline(files, 'sort').error ?? '', /cần đọc file/);
});

test('grading ignores padding and trailing blank lines', () => {
  assert.ok(sameOutput(['      2 /api/payment', ''], '2 /api/payment'));
  assert.ok(!sameOutput(['2 /api/payment', '1 /api/cart'], '2 /api/payment'));
});

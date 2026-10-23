import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deadlocked, enumerate, initial, isFailure, replay, runnable, stepLabel, waitGraph, type ThreadProgram } from './threads.ts';

const deposit = (name: string, value: number, lock = false) => ({
  name,
  steps: [
    ...(lock ? [{ op: 'lock' as const, var: 'M' }] : []),
    { op: 'load' as const, var: 'balance' },
    { op: 'add' as const, value },
    { op: 'store' as const, var: 'balance' },
    ...(lock ? [{ op: 'unlock' as const, var: 'M' }] : []),
  ],
});
const race: ThreadProgram = { vars: { balance: 100 }, threads: [deposit('A', 50), deposit('B', 30)] };
const expect = { balance: 180 };

test('labels read like instructions', () => {
  assert.equal(stepLabel({ op: 'load', var: 'balance' }), 'load balance → r');
  assert.equal(stepLabel({ op: 'add', value: -30 }), 'r −= 30');
  assert.equal(stepLabel({ op: 'lock', var: 'A' }), 'lock A');
});

test('a bad interleaving loses an update and names the overwritten writer', () => {
  const { states, events } = replay(race, [0, 1, 0, 0, 1, 1]);
  const end = states.at(-1)!;
  assert.equal(end.vars.balance, 130);
  assert.ok(isFailure(race, end, 'race', expect));
  assert.equal(events.at(-1)!.overwrote, 0);
  assert.ok(!isFailure(race, replay(race, [0, 0, 0, 1, 1, 1]).states.at(-1)!, 'race', expect));
});

test('enumeration: 2 threads 18/20 bad, 3 threads 1674/1680 bad, a lock makes it 0', () => {
  assert.deepEqual(enumerate(race, 'race', expect), { total: 20, bad: 18 });
  const three: ThreadProgram = { vars: { balance: 100 }, threads: [deposit('A', 50), deposit('B', 30), deposit('C', 20)] };
  assert.deepEqual(enumerate(three, 'race', { balance: 200 }), { total: 1680, bad: 1674 });
  const locked: ThreadProgram = { vars: { balance: 100 }, threads: [deposit('A', 50, true), deposit('B', 30, true)] };
  const r = enumerate(locked, 'race', expect);
  assert.equal(r.bad, 0);
  assert.equal(r.total, 2);
});

test('deadlock: opposite lock order can get stuck; one global order cannot', () => {
  const transfer = (name: string, a: string, b: string) => ({
    name,
    steps: [{ op: 'lock' as const, var: a }, { op: 'lock' as const, var: b }, { op: 'unlock' as const, var: b }, { op: 'unlock' as const, var: a }],
  });
  const p: ThreadProgram = { vars: {}, threads: [transfer('T1', 'A', 'B'), transfer('T2', 'B', 'A')] };
  const stuck = replay(p, [0, 1]).states.at(-1)!;
  assert.ok(deadlocked(p, stuck));
  assert.deepEqual(runnable(p, stuck), []);
  assert.deepEqual(waitGraph(p, stuck).cycle.sort(), [0, 1]);
  assert.deepEqual(enumerate(p, 'deadlock'), { total: 6, bad: 2 });
  const fixed: ThreadProgram = { vars: {}, threads: [transfer('T1', 'A', 'B'), transfer('T2', 'A', 'B')] };
  assert.equal(enumerate(fixed, 'deadlock').bad, 0);
  assert.ok(!deadlocked(fixed, initial(fixed)));
});

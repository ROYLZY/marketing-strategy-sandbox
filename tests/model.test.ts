import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeCase } from '../src/model/cases.ts';
import { makeCsv, makeSnapshot } from '../src/model/export.ts';
import { inputSchema, snapshotSchema } from '../src/model/schema.ts';
import { compare, marginalRoas, simulate, sweep } from '../src/model/simulate.ts';

const nearly = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8, String(actual));

test('both fictional cases satisfy the input contract and conserve budget across plans and scenarios', () => {
  for (const id of ['portable-monitor', 'dehumidifier'] as const) {
    const input = inputSchema.parse(makeCase(id));
    for (const row of compare(input).rows) {
      for (const result of [row.base, row.stress]) {
        nearly(result.spend + result.unused, input.budget);
        assert.ok(result.pools.every(pool => pool.clicks <= pool.capacity));
        assert.ok(result.pools.some(pool => pool.gmv > 0));
      }
    }
  }
});

test('balanced plan reproduces the published two-scenario hand calculation', () => {
  const result = compare(makeCase('portable-monitor'));
  assert.equal(result.best?.id, 'balanced');
  const { base, stress } = result.rows[1];
  assert.equal(base.clicks, 6000);
  assert.equal(base.spend, 9000);
  assert.equal(base.unused, 1000);
  nearly(base.orders, 155);
  nearly(base.gmv, 62000);
  assert.equal(stress.clicks, 4800);
  assert.equal(stress.spend, 9000);
  nearly(stress.orders, 99.2);
  nearly(stress.gmv, 39680);
});

test('a search CPC increase changes the feasible recommendation', () => {
  const input = makeCase('portable-monitor');
  assert.equal(sweep(input, 0, 'cpc', 84, 124).at(-1)?.best, 'coverage');
  input.pools[0].cpc = 2.48;
  const result = compare(input);
  assert.equal(result.best?.id, 'coverage');
  assert.ok(result.rows[1].failures.includes('压力 ROAS 未达下限'));
});

test('zero denominators and an impossible minimum deliver an explicit no-candidate result', () => {
  const input = makeCase('portable-monitor');
  input.budget = 0;
  const result = compare(input);
  assert.equal(result.best, null);
  assert.equal(result.rows[0].base.roas, null);
  assert.equal(result.rows[0].base.cvr, null);
  assert.equal(result.rows[0].base.cpa, null);
  assert.equal(result.rows[0].base.utilization, null);
  input.budget = 10000;
  input.pools[0].min = 9000;
  assert.equal(compare(input).best, null);
});

test('invalid weights, pool bounds and imported versions are rejected', () => {
  const input = makeCase('portable-monitor');
  const blank = { planId: 'balanced', reasoning: '', metric: '', review: '' } as const;
  const snapshot = makeSnapshot(input, blank);
  assert.equal(snapshotSchema.safeParse({ ...snapshot, modelVersion: '2.0.0' }).success, false);
  input.plans[0].weights = [50, 50, 50];
  assert.equal(inputSchema.safeParse(input).success, false);
  input.plans[0].weights = [25, 55, 20];
  input.pools[0].firstCapacity = 3000;
  assert.equal(inputSchema.safeParse(input).success, false);
});

test('JSON replays inputs and exports allocation as a separate baseline; CSV quotes decision notes', () => {
  const input = makeCase('portable-monitor');
  const saved = { planId: 'balanced', reasoning: '=2+2', metric: '测试指标', review: '结束后复核' } as const;
  const snapshot = makeSnapshot(input, saved);
  const parsed = snapshotSchema.parse(JSON.parse(JSON.stringify(snapshot)));
  assert.deepEqual(compare(parsed.assumptions), snapshot.results);
  assert.deepEqual(parsed.decision, saved);
  assert.equal(snapshot.budgetBaseline?.pools[0].planned, 5000);
  assert.equal(snapshot.budgetBaseline?.pools[0].estimatedSpend, 4000);
  assert.match(makeCsv(input, saved), /"\x27=2\+2"/);
});

test('product-line budget and capacity are independent, and portfolio totals equal their lines', () => {
  const input = inputSchema.parse(makeCase('portfolio'));
  const initial = compare(input).rows[0];
  const changed = structuredClone(input);
  changed.lines![0].budgetShare += 10;
  changed.lines![1].budgetShare -= 10;
  const reallocated = compare(changed).rows[0];
  nearly(reallocated.base.lines[0].budget - initial.base.lines[0].budget, 30_000);
  assert.equal(reallocated.base.lines[0].pools[0].capacity, initial.base.lines[0].pools[0].capacity);
  for (const scenario of ['base', 'stress'] as const) {
    const result = reallocated[scenario];
    nearly(result.spend + result.unused, input.budget);
    for (const metric of ['spend', 'clicks', 'orders', 'gmv'] as const) {
      nearly(result[metric], result.lines.reduce((sum, line) => sum + line[metric], 0));
    }
    assert.ok(result.lines.every(line => line.pools.every(pool => pool.clicks <= pool.capacity)));
  }
  assert.notEqual(reallocated.base.gmv, initial.base.gmv);
  changed.lines![0].capacityShare += 5;
  assert.equal(inputSchema.safeParse(changed).success, false);
});

test('portfolio exports line baselines and accepts compatible historical snapshots', () => {
  const decision = { planId: 'balanced', reasoning: '', metric: '', review: '' } as const;
  const input = makeCase('portfolio');
  const snapshot = makeSnapshot(input, decision);
  assert.equal(snapshot.modelVersion, '1.2.0');
  assert.equal(snapshot.budgetBaseline?.productLines?.length, 3);
  assert.equal(snapshot.budgetBaseline?.productLines?.[0].planned, 135_000);
  assert.deepEqual(compare(snapshotSchema.parse(JSON.parse(JSON.stringify(snapshot))).assumptions), snapshot.results);
  const legacyV11 = {
    ...makeSnapshot({ ...input, responseCurve: undefined, cpcInflation: undefined }, decision),
    modelVersion: '1.1.0', schemaVersion: '1.1.0',
  };
  assert.equal(snapshotSchema.safeParse(legacyV11).success, true);
  const legacy = { ...makeSnapshot(makeCase('portable-monitor'), decision), modelVersion: '1.0.0', schemaVersion: '1.0.0' };
  assert.equal(snapshotSchema.safeParse(legacy).success, true);
  assert.equal(snapshotSchema.safeParse({ ...snapshot, modelVersion: '1.0.0', schemaVersion: '1.0.0' }).success, false);
});

test('concave diminishing returns produce strictly decreasing marginal GMV and lower marginal ROAS than average ROAS', () => {
  const input = makeCase('portfolio');
  assert.equal(input.responseCurve, 'concave');
  assert.equal(input.cpcInflation, 15);
  const plan = input.plans[1]; // balanced
  const gmvAt = (budget: number) => simulate({ ...input, budget }, plan, 'base').gmv;
  const delta1 = gmvAt(100_000) - gmvAt(50_000);
  const delta2 = gmvAt(200_000) - gmvAt(150_000);
  const delta3 = gmvAt(300_000) - gmvAt(250_000);
  assert.ok(delta1 > delta2 && delta2 > delta3, `Expected strict concavity: ${delta1} > ${delta2} > ${delta3}`);

  const atRef = compare(input);
  assert.equal(atRef.best?.id, 'balanced');
  const mRoas = marginalRoas(input, plan, 'base');
  assert.ok(mRoas !== null && atRef.best!.base.roas !== null && mRoas < atRef.best!.base.roas);

  // Expanding to 125% shifts concave recommendation from balanced to coverage
  const expanded = compare({ ...input, budget: 375_000 });
  assert.equal(expanded.best?.id, 'coverage');

  // Switching the same 300k budget back to piecewise v1.1 reproduces coverage
  const piecewise = compare({ ...input, responseCurve: 'piecewise', cpcInflation: 0 });
  assert.equal(piecewise.best?.id, 'coverage');
});

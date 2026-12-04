import { POOLS } from './cases.ts';
import type { Inputs, Plan, Pool, ResponseCurve } from './schema.ts';

export const MODEL_VERSION = '1.2.0' as const;
export const SCHEMA_VERSION = '1.2.0' as const;
const tolerance = 1e-6;

function divide(numerator: number, denominator: number) {
  return denominator > 0 ? numerator / denominator : null;
}

export function resolveCurve(input: Pick<Inputs, 'responseCurve' | 'cpcInflation'>): {
  curve: ResponseCurve;
  cpcInflation: number;
} {
  const curve: ResponseCurve = input.responseCurve ?? 'piecewise';
  const cpcInflation = curve === 'concave' ? (input.cpcInflation ?? 0) : 0;
  return { curve, cpcInflation };
}

function simulatePool(
  pool: Pool,
  planned: number,
  pressure: Inputs['pressure'],
  curve: ResponseCurve,
  cpcInflation: number,
) {
  const baseCpc = pool.cpc * (1 + pressure.cpcUp / 100);
  const capacityScale = 1 - pressure.capacityDown / 100;
  const capacity = pool.capacity * capacityScale;
  const firstCapacity = pool.firstCapacity * capacityScale;
  const cvrScale = (1 - pressure.cvrDown / 100) / 100;

  let cpc = baseCpc;
  let clicks: number;
  let spend: number;
  let firstClicks: number;
  let nextClicks: number;
  let orders: number;

  if (curve === 'concave') {
    const refBudget = baseCpc * capacity;
    const utilizationRatio = refBudget > 0 ? Math.min(planned / refBudget, 1) : 0;
    cpc = baseCpc * (1 + (cpcInflation / 100) * utilizationRatio);
    clicks = capacity > 0 ? Math.min(planned / cpc, capacity) : 0;
    spend = Math.min(planned, clicks * cpc);
    firstClicks = Math.min(clicks, firstCapacity);
    nextClicks = Math.max(0, clicks - firstCapacity);
    const scale = 2 * firstCapacity;
    const smoothOrders = scale > 0
      ? pool.nextCvr * clicks + (pool.firstCvr - pool.nextCvr) * scale * (1 - Math.exp(-clicks / scale))
      : pool.nextCvr * clicks;
    orders = smoothOrders * cvrScale;
  } else {
    clicks = Math.min(planned / cpc, capacity);
    spend = Math.min(planned, clicks * cpc);
    firstClicks = Math.min(clicks, firstCapacity);
    nextClicks = Math.max(0, clicks - firstCapacity);
    orders = (firstClicks * pool.firstCvr + nextClicks * pool.nextCvr) * cvrScale;
  }

  const gmv = orders * pool.aov;
  const boundsOk = planned + tolerance >= pool.min && planned <= pool.max + tolerance;
  return {
    id: pool.id, planned, cpc, capacity, firstCapacity, clicks, firstClicks, nextClicks,
    spend, unused: Math.max(0, planned - spend), orders, gmv, roas: divide(gmv, spend), boundsOk,
    capped: planned > 0 && clicks + tolerance >= capacity,
  };
}

type PoolResult = ReturnType<typeof simulatePool>;

function summarize(pools: PoolResult[], budget: number) {
  const totals = pools.reduce((sum, pool) => ({
    spend: sum.spend + pool.spend, orders: sum.orders + pool.orders,
    clicks: sum.clicks + pool.clicks, gmv: sum.gmv + pool.gmv,
  }), { spend: 0, orders: 0, clicks: 0, gmv: 0 });
  return {
    ...totals, pools,
    unused: Math.max(0, budget - totals.spend),
    utilization: divide(totals.spend, budget),
    roas: divide(totals.gmv, totals.spend),
    cpa: divide(totals.spend, totals.orders),
    cvr: divide(totals.orders, totals.clicks),
  };
}

export function simulate(input: Inputs, plan: Plan, scenario: 'base' | 'stress') {
  const pressure = scenario === 'stress' ? input.pressure : { cpcUp: 0, cvrDown: 0, capacityDown: 0 };
  const { curve, cpcInflation } = resolveCurve(input);
  const lines = (input.lines ?? []).map(line => {
    const budget = input.budget * line.budgetShare / 100;
    const pools = input.pools.map((pool, index) => simulatePool({
      ...pool,
      cpc: pool.cpc * line.cpcFactor / 100,
      firstCvr: Math.min(100, pool.firstCvr * line.cvrFactor / 100),
      nextCvr: Math.min(100, pool.nextCvr * line.cvrFactor / 100),
      capacity: pool.capacity * line.capacityShare / 100,
      firstCapacity: pool.firstCapacity * line.capacityShare / 100,
      aov: pool.aov * line.aovFactor / 100,
      min: 0,
    }, budget * plan.weights[index] / 100, pressure, curve, cpcInflation));
    return { id: line.id, name: line.name, budget, ...summarize(pools, budget) };
  });

  const pools = input.pools.map((pool, index) => {
    const planned = input.budget * plan.weights[index] / 100;
    if (!lines.length) return simulatePool(pool, planned, pressure, curve, cpcInflation);
    const details = lines.map(line => line.pools[index]);
    const sum = (key: 'capacity' | 'firstCapacity' | 'clicks' | 'firstClicks' | 'nextClicks' | 'spend' | 'orders' | 'gmv') =>
      details.reduce((total, detail) => total + detail[key], 0);
    const [capacity, clicks, spend, gmv] = [sum('capacity'), sum('clicks'), sum('spend'), sum('gmv')];
    return {
      id: pool.id, planned, capacity, clicks, spend, gmv,
      cpc: divide(spend, clicks) ?? pool.cpc,
      firstCapacity: sum('firstCapacity'), firstClicks: sum('firstClicks'), nextClicks: sum('nextClicks'),
      unused: Math.max(0, planned - spend), orders: sum('orders'), roas: divide(gmv, spend),
      boundsOk: planned + tolerance >= pool.min && planned <= pool.max + tolerance,
      capped: planned > 0 && clicks + tolerance >= capacity,
    };
  });

  return { ...summarize(pools, input.budget), lines };
}

export function marginalRoas(input: Inputs, plan: Plan, scenario: 'base' | 'stress') {
  const delta = Math.max(100, Math.round(input.budget * 0.02));
  const current = simulate(input, plan, scenario);
  const next = simulate({ ...input, budget: input.budget + delta }, plan, scenario);
  const addedSpend = next.spend - current.spend;
  const addedGmv = next.gmv - current.gmv;
  if (addedSpend <= tolerance) return null;
  return addedGmv / addedSpend;
}

export function compare(input: Inputs) {
  const rows = input.plans.map(plan => {
    const base = simulate(input, plan, 'base');
    const stress = simulate(input, plan, 'stress');
    const failures = base.pools.filter(pool => !pool.boundsOk)
      .map(pool => POOLS[pool.id] + '分配额超出上下限');
    if (stress.roas === null || stress.roas + tolerance < input.roasFloor) failures.push('压力 ROAS 未达下限');
    if (stress.utilization === null || stress.utilization * 100 + tolerance < input.utilizationFloor) {
      failures.push('压力利用率未达下限');
    }
    if (input.goal === 'min_stress_cpa' && stress.cpa === null) failures.push('压力 CPA 不可计算');
    return { id: plan.id, base, stress, failures };
  });
  const eligible = rows.filter(row => row.failures.length === 0);
  const objective = (row: typeof rows[number]) => input.goal === 'max_gmv' ? row.base.gmv : -(row.stress.cpa ?? Infinity);
  eligible.sort((a, b) => objective(b) - objective(a) || (b.stress.utilization ?? 0) - (a.stress.utilization ?? 0));
  return { rows, best: eligible[0] ?? null };
}

export type Comparison = ReturnType<typeof compare>;
export type Result = ReturnType<typeof simulate>;
export type SensitivityKey = 'cpc' | 'cvr' | 'capacity';

export function sweep(input: Inputs, poolIndex: number, dimension: SensitivityKey, start: number, end: number) {
  const grid = Array.from({ length: 11 }, (_, i) => start + i * (end - start) / 10);
  return grid.map(percent => {
    const copy = structuredClone(input);
    const pool = copy.pools[poolIndex];
    const factor = percent / 100;
    switch (dimension) {
      case 'cpc':
        pool.cpc *= factor;
        break;
      case 'cvr':
        pool.firstCvr = Math.min(100, pool.firstCvr * factor);
        pool.nextCvr = Math.min(100, pool.nextCvr * factor);
        break;
      case 'capacity':
        pool.firstCapacity *= factor;
        pool.capacity *= factor;
        break;
    }
    const result = compare(copy);
    return {
      percent: Math.round(percent),
      best: result.best?.id ?? null,
      baseGmv: result.best?.base.gmv ?? null,
      stressCpa: result.best?.stress.cpa ?? null,
    };
  });
}

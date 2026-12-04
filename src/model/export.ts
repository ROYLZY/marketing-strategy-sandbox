import { compare, MODEL_VERSION, resolveCurve, SCHEMA_VERSION } from './simulate.ts';
import { PLANS, RESPONSE_CURVES } from './cases.ts';
import type { Decision, Inputs } from './schema.ts';

const LIMITATIONS = [
  '输入使用合成数据，结果为模型期望值。',
  '归因成交与增量贡献属于不同口径。',
  '凹形递减模式含单池竞价爬坡与连续转化衰减，仍未模拟跨池重叠或跨期滞后。',
];

export function makeSnapshot(input: Inputs, decision: Decision) {
  const result = compare(input);
  const selected = result.rows.find(row => row.id === decision.planId);
  return {
    schemaVersion: SCHEMA_VERSION, modelVersion: MODEL_VERSION,
    runId: globalThis.crypto.randomUUID(), scenarioId: input.scenarioId, dataKind: 'synthetic',
    currency: input.currency, period: { kind: input.lines ? 'portfolio' : 'launch', days: input.days },
    assumptions: input, evidenceRefs: ['fixture:' + input.scenarioId + '@' + (input.lines ? '1.1.0' : '1.0.0')],
    limitations: LIMITATIONS, decision,
    budgetBaseline: selected ? {
      kind: 'planned_allocation', currency: input.currency, days: input.days,
      budget: input.budget, attribution: 'simulated_mutually_exclusive',
      ...(input.lines && { productLines: selected.base.lines.map(line => ({
        id: line.id, name: line.name, planned: line.budget, estimatedSpend: line.spend,
      })) }),
      pools: selected.base.pools.map(pool => ({
        id: pool.id, planned: pool.planned, estimatedSpend: pool.spend,
      })),
    } : null,
    results: result,
  };
}

function escapeCell(value: string | number | null) {
  if (typeof value === 'number') return String(Number(value.toFixed(8)));
  const raw = value ?? '';
  const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function makeCsv(input: Inputs, decision: Decision) {
  const { curve, cpcInflation } = resolveCurve(input);
  const rows: (string | number | null)[][] = [
    ['合成模拟数据', '归因成交与增量贡献分开使用', '单位', input.currency],
    ['版本', MODEL_VERSION, '案例', input.scenarioId, '模拟天数', input.days, '响应曲线', RESPONSE_CURVES[curve], '竞价爬坡系数%', cpcInflation],
    ['压力 CPC 增加%', input.pressure.cpcUp, '压力 CVR 下降%', input.pressure.cvrDown,
      '压力容量下降%', input.pressure.capacityDown, '压力 ROAS 下限', input.roasFloor,
      '最低利用率%', input.utilizationFloor, '目标', input.goal],
    ['选择方案', decision.planId ? PLANS[decision.planId] : '', '理由', decision.reasoning],
    ['验证指标', decision.metric, '执行与复核', decision.review],
    [],
    ['方案', '情景', '流量池', '计划额', '预计消耗', '未用预算', '预计点击', '期望订单', '归因GMV', '归因ROAS', 'CPA', 'CVR', '利用率', '压力护栏'],
  ];
  const comparison = compare(input);
  for (const row of comparison.rows) {
    for (const mode of ['base', 'stress'] as const) {
      const result = row[mode];
      const label = mode === 'base' ? '基准' : '压力';
      rows.push([PLANS[row.id], label, '合计', input.budget, result.spend, result.unused,
        result.clicks, result.orders, result.gmv, result.roas, result.cpa, result.cvr,
        result.utilization, row.failures.join('；') || '通过']);
      for (const pool of result.pools) {
        rows.push([PLANS[row.id], label, pool.id, pool.planned, pool.spend, pool.unused,
          pool.clicks, pool.orders, pool.gmv, pool.roas, null, null, null, '']);
      }
    }
  }
  if (input.lines) {
    rows.push([], ['方案', '情景', '品线', '计划额', '预计消耗', '未用预算', '预计点击', '期望订单', '归因 GMV', 'ROAS']);
    for (const row of comparison.rows) {
      for (const mode of ['base', 'stress'] as const) {
        for (const line of row[mode].lines) {
          rows.push([PLANS[row.id], mode === 'base' ? '基准' : '压力', line.name, line.budget,
            line.spend, line.unused, line.clicks, line.orders, line.gmv, line.roas]);
        }
      }
    }
    rows.push([], ['品线', '预算占比%', '容量占比%', 'CPC 系数%', 'CVR 系数%', '客单价系数%']);
    for (const line of input.lines) {
      rows.push([line.name, line.budgetShare, line.capacityShare, line.cpcFactor, line.cvrFactor, line.aovFactor]);
    }
  }
  rows.push([], ['流量池', '基准 CPC', '优质段 CVR%', '后段 CVR%', '优质段容量', '总容量', '客单价', '下限', '上限']);
  for (const pool of input.pools) {
    rows.push([pool.id, pool.cpc, pool.firstCvr, pool.nextCvr, pool.firstCapacity,
      pool.capacity, pool.aov, pool.min, pool.max]);
  }
  return '\uFEFF' + rows.map(row => row.map(escapeCell).join(',')).join('\r\n');
}

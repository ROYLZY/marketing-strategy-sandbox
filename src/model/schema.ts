import { z } from 'zod';

const nonnegative = z.number().min(0).max(1e9);
const positive = nonnegative.gt(0);
const pct = z.number().min(0).max(100);
const poolIds = ['intent_search', 'discovery', 'retargeting'] as const;
const planIds = ['coverage', 'balanced', 'intent'] as const;
const responseCurves = ['piecewise', 'concave'] as const;
const pool = z.object({
  id: z.enum(poolIds), cpc: positive, firstCvr: pct, nextCvr: pct,
  firstCapacity: nonnegative, capacity: nonnegative, aov: positive,
  min: nonnegative, max: nonnegative,
}).refine(p => p.firstCapacity <= p.capacity, {
  path: ['firstCapacity'], message: '优质段上限不能超过总容量',
}).refine(p => p.nextCvr <= p.firstCvr, {
  path: ['nextCvr'], message: '后段 CVR 不能超过优质段 CVR',
}).refine(p => p.min <= p.max, {
  path: ['min'], message: '最低分配额不能超过最高分配额',
});

const plan = z.object({
  id: z.enum(planIds), weights: z.tuple([pct, pct, pct]),
}).refine(p => Math.abs(p.weights.reduce((a, b) => a + b, 0) - 100) < 1e-8, {
  path: ['weights'], message: '该方案的分配比例须合计 100%',
});

const factor = z.number().min(1).max(500);
const productLine = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,50}$/),
  name: z.string().trim().min(1).max(32),
  budgetShare: pct, capacityShare: pct,
  cpcFactor: factor, cvrFactor: factor, aovFactor: factor,
});
const lines = z.array(productLine).min(1).max(8).superRefine((items, context) => {
  if (new Set(items.map(item => item.id)).size !== items.length) {
    context.addIssue({ code: 'custom', message: '品线标识必须唯一' });
  }
  for (const key of ['budgetShare', 'capacityShare'] as const) {
    if (Math.abs(items.reduce((sum, item) => sum + item[key], 0) - 100) > 1e-8) {
      context.addIssue({ code: 'custom', path: [key], message: key === 'budgetShare'
        ? '各品线预算占比须合计 100%' : '各品线容量占比须合计 100%' });
    }
  }
});

export const inputSchema = z.object({
  scenarioId: z.enum(['portfolio', 'portable-monitor', 'dehumidifier']),
  lines: lines.optional(),
  budget: nonnegative,
  days: z.number().int().min(1).max(365),
  currency: z.enum(['CNY', 'USD']),
  goal: z.enum(['max_gmv', 'min_stress_cpa']),
  responseCurve: z.enum(responseCurves).optional(),
  cpcInflation: pct.optional(),
  roasFloor: nonnegative, utilizationFloor: pct,
  pressure: z.object({ cpcUp: pct, cvrDown: pct, capacityDown: pct }),
  pools: z.tuple([pool, pool, pool]).refine(p => p.every((v, i) => v.id === poolIds[i]), '流量池顺序或标识无效'),
  plans: z.tuple([plan, plan, plan]).refine(p => p.every((v, i) => v.id === planIds[i]), '方案顺序或标识无效'),
}).refine(input => input.scenarioId === 'portfolio' ? !!input.lines : !input.lines, {
  path: ['lines'], message: '组合推演需要品线配置',
});

export const snapshotSchema = z.object({
  schemaVersion: z.enum(['1.0.0', '1.1.0', '1.2.0']),
  modelVersion: z.enum(['1.0.0', '1.1.0', '1.2.0']),
  dataKind: z.literal('synthetic'),
  assumptions: inputSchema,
  decision: z.object({
    planId: z.enum(planIds).nullable(), reasoning: z.string().max(1000),
    metric: z.string().max(1000), review: z.string().max(1000),
  }),
}).refine(snapshot => snapshot.schemaVersion === snapshot.modelVersion
  && (snapshot.schemaVersion !== '1.0.0' || !snapshot.assumptions.lines),
  '快照版本与模型输入不匹配');

export type Inputs = z.infer<typeof inputSchema>;
export type Pool = Inputs['pools'][number];
export type PoolId = Pool['id'];
export type Plan = Inputs['plans'][number];
export type PlanId = Plan['id'];
export type ResponseCurve = typeof responseCurves[number];
export type Decision = z.infer<typeof snapshotSchema>['decision'];
export type ProductLine = NonNullable<Inputs['lines']>[number];

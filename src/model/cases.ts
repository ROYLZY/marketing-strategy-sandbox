import type { Inputs, PoolId, PlanId, ResponseCurve } from './schema.ts';

export const POOLS: Record<PoolId, string> = {
  intent_search: '意图搜索',
  discovery: '内容拓新',
  retargeting: '再营销',
};

export const PLANS: Record<PlanId, string> = {
  coverage: '覆盖优先',
  balanced: '均衡增长',
  intent: '高意图优先',
};

export const RESPONSE_CURVES: Record<ResponseCurve, string> = {
  concave: '凹形递减（v1.2）',
  piecewise: '分段线性（v1.1）',
};

export const REFERENCE_BUDGET = 300_000;
export const DEFAULT_CPC_INFLATION = 15;

export const METRIC_GOALS = {
  max_gmv: '基准归因 GMV 最大',
  min_stress_cpa: '压力 CPA 最低',
};

export function makeCase(id: Inputs['scenarioId']): Inputs {
  const portfolio = id === 'portfolio';
  const appliance = id === 'dehumidifier';
  return {
    scenarioId: id,
    budget: portfolio ? REFERENCE_BUDGET : appliance ? 16_000 : 10_000,
    lines: portfolio ? [
      { id: 'established', name: '成熟品线', budgetShare: 45, capacityShare: 43, cpcFactor: 92, cvrFactor: 117, aovFactor: 95 },
      { id: 'growth', name: '增长品线', budgetShare: 35, capacityShare: 37, cpcFactor: 105, cvrFactor: 102, aovFactor: 120 },
      { id: 'incubation', name: '培育品线', budgetShare: 20, capacityShare: 20, cpcFactor: 118, cvrFactor: 70, aovFactor: 84 },
    ] : undefined,
    days: portfolio ? 30 : 14,
    currency: 'CNY',
    goal: 'max_gmv',
    responseCurve: portfolio ? 'concave' : 'piecewise',
    cpcInflation: portfolio ? DEFAULT_CPC_INFLATION : 0,
    roasFloor: 4,
    utilizationFloor: portfolio ? 70 : 75,
    pressure: { cpcUp: 25, cvrDown: 20, capacityDown: 20 },
    pools: [
      { id: 'intent_search', cpc: appliance ? 2.4 : 2, firstCvr: appliance ? 5 : 4,
        nextCvr: appliance ? 2.2 : 2, firstCapacity: portfolio ? 31_000 : appliance ? 1500 : 1000,
        capacity: portfolio ? 70_000 : appliance ? 2900 : 2000, aov: appliance ? 650 : 400, min: 0, max: 1e9 },
      { id: 'discovery', cpc: appliance ? 1.4 : 1, firstCvr: appliance ? 2.5 : 2,
        nextCvr: appliance ? 1.3 : 1, firstCapacity: portfolio ? 60_000 : appliance ? 3000 : 2000,
        capacity: portfolio ? 160_000 : appliance ? 5200 : 4000, aov: appliance ? 650 : 400, min: 0, max: 1e9 },
      { id: 'retargeting', cpc: appliance ? 2.8 : 2, firstCvr: appliance ? 6.5 : 6,
        nextCvr: appliance ? 3.5 : 3, firstCapacity: portfolio ? 20_000 : appliance ? 600 : 500,
        capacity: portfolio ? 45_000 : appliance ? 1800 : 1500, aov: appliance ? 650 : 400, min: 0, max: 1e9 },
    ],
    plans: [
      { id: 'coverage', weights: [25, 55, 20] },
      { id: 'balanced', weights: [50, 30, 20] },
      { id: 'intent', weights: [70, 10, 20] },
    ],
  };
}

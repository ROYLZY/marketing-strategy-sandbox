import type { CSSProperties } from 'react';
import { Field, Numeric } from './Controls';
import type { Edit, Fields } from './Controls';
import { count, money, percent, ratio } from './format';
import { DEFAULT_CPC_INFLATION, PLANS, REFERENCE_BUDGET, RESPONSE_CURVES } from './model/cases';
import type { Inputs, PlanId, ResponseCurve } from './model/schema';
import { marginalRoas, resolveCurve, simulate } from './model/simulate';
import type { Comparison } from './model/simulate';

const BUDGET_LIMIT = 1e9;
const POINTS = 32;
const PRESETS = [75, 100, 125];

function compactCurrency(value: number, currency: Inputs['currency']) {
  const unit = currency === 'CNY' ? '¥' : 'US$';
  return unit + (value >= 10000 ? count(value / 10000, 1) + '万' : count(value, 0));
}

function relativeChange(a: number | null, b: number | null) {
  if (a === null || a <= 0 || b === null) return '—';
  const change = (b / a - 1) * 100;
  const rounded = Number(change.toFixed(1));
  return (rounded > 0 ? '+' : '') + count(rounded, 1) + '%';
}

export function BudgetCurve({ input, selected, result, limit, noRecommendation }:
  { input: Inputs; selected: PlanId; result: Comparison['rows'][number]; limit: number; noRecommendation: boolean }) {
  const { budget, ...curveInput } = input;
  const plan = input.plans.find(item => item.id === selected) ?? input.plans[0];
  const points = Array.from({ length: POINTS + 1 }, (_, i) => {
    const candidate = { ...curveInput, budget: limit * i / POINTS };
    return {
      budget: candidate.budget,
      base: simulate(candidate, plan, 'base').gmv,
      stress: simulate(candidate, plan, 'stress').gmv,
    };
  });
  const values = [...points.flatMap(point => [point.base, point.stress]), result.base.gmv, result.stress.gmv];
  const highest = Math.max(1, ...values);
  const rough = highest / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const unit = ([1, 2, 2.5, 5, 10].find(value => value * magnitude >= rough) ?? 10) * magnitude;
  const intervals = Math.ceil(highest / unit);
  const top = unit * intervals;
  const x = (amount: number) => amount / limit * 1000;
  const y = (amount: number) => 270 - amount / top * 270;
  const curve = (key: 'base' | 'stress') => points.map((point, i) => (
    (i === 0 ? 'M' : 'L') + x(point.budget).toFixed(2) + ',' + y(point[key]).toFixed(2)
  )).join(' ');
  const plotX = x(budget);
  const { curve: curveMode, cpcInflation } = resolveCurve(input);
  const baseMarginal = marginalRoas(input, plan, 'base');
  const status = noRecommendation ? '无达标候选，展示该方案供对照'
    : result.failures.length ? result.failures.join('，') : '通过压力护栏';

  return <section className="portfolio-panel curve-section" aria-labelledby="curve-title">
    <div className="module-head">
      <div><h2 id="curve-title">预算响应曲线</h2><p>{RESPONSE_CURVES[curveMode]}{curveMode === 'concave' ? ` · 竞价爬坡 ${cpcInflation}%` : ''} · {input.days} 天周期</p></div>
      <div className="series-key" aria-label="图例"><span>基准</span><span>压力</span></div>
    </div>
    <figure className="response-chart" aria-label={'当前预算 ' + money(budget, input.currency) + '，基准归因成交 '
      + money(result.base.gmv, input.currency) + '，压力归因成交 ' + money(result.stress.gmv, input.currency)}>
      <div className="curve-y" aria-hidden="true">
        {Array.from({ length: intervals + 1 }, (_, i) => <span key={i}>{compactCurrency(top - i * unit, input.currency)}</span>)}
      </div>
      <div className="curve-plot" aria-hidden="true">
        <div className="plot-grid">{Array.from({ length: intervals + 1 }, (_, i) => <span key={i} />)}</div>
        <svg className="response-svg" viewBox="0 0 1000 270" preserveAspectRatio="none">
          <defs><linearGradient id="curve-fill" x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox">
            <stop offset="0" stopColor="#40b8c2" stopOpacity=".27" /><stop offset="1" stopColor="#466aab" stopOpacity=".025" />
          </linearGradient></defs>
          <path d={curve('base') + ' L1000,270 L0,270 Z'} fill="url(#curve-fill)" />
          <path d={curve('stress')} className="curve-path stress-line" />
          <path d={curve('base')} className="curve-path base-line" />
          <path d={'M' + plotX + ',0 V270'} className="budget-marker" />
        </svg>
        <span className="current-dot stress-dot" style={{ left: x(budget) / 10 + '%', top: y(result.stress.gmv) / 2.7 + '%' }} />
        <span className="current-dot" style={{ left: x(budget) / 10 + '%', top: y(result.base.gmv) / 2.7 + '%' }} />
      </div>
      <div className="curve-x" aria-hidden="true">{[0, .25, .5, .75, 1].map(fraction =>
        <span key={fraction}>{compactCurrency(limit * fraction, input.currency)}</span>)}</div>
      <figcaption>计划预算</figcaption>
    </figure>
    <div className="curve-insight">
      <div><strong>{PLANS[selected]}</strong><span className={result.failures.length ? 'status-fail' : 'status-pass'}>{status}</span></div>
      <div className="curve-meta">
        <span>边际 ROAS <strong>{ratio(baseMarginal)}</strong></span>
        <a href="#drivers">查看流量承接</a>
      </div>
    </div>
  </section>;
}

export function Portfolio({ draft, input, edit, fields, result, selected, strategy, onSelect }:
  { draft: Inputs; input: Inputs; edit: Edit; fields: Fields; result: Comparison;
    selected: PlanId | null; strategy: PlanId | 'auto'; onSelect: (id: PlanId | 'auto') => void }) {
  const row = result.rows.find(item => item.id === selected) ?? result.best ?? result.rows[1];
  const reference = input.lines ? REFERENCE_BUDGET : 10000;
  const limit = Math.min(BUDGET_LIMIT, Math.max(reference * 2, Math.ceil(input.budget / reference) * reference));
  const budgetPct = input.budget / reference * 100;
  const setBudget = (value: number) => edit(next => { next.budget = value; });
  const { base, stress } = row;
  const impact = [
    { name: '预计消耗', base: base.spend, stress: stress.spend, format: (n: number) => money(n, input.currency) },
    { name: '预计点击', base: base.clicks, stress: stress.clicks, format: count },
    { name: '期望订单', base: base.orders, stress: stress.orders, format: count },
  ];
  const metrics = [
    { name: '预计归因成交', main: money(base.gmv, input.currency), stress: money(stress.gmv, input.currency), delta: relativeChange(base.gmv, stress.gmv) },
    { name: '期望订单', main: count(base.orders, 1), stress: count(stress.orders, 1), delta: relativeChange(base.orders, stress.orders) },
    { name: '归因 ROAS', main: ratio(base.roas), stress: ratio(stress.roas), delta: relativeChange(base.roas, stress.roas) },
  ];

  return <div className="portfolio-console">
    <div className="portfolio-layout">
      <div className="control-column">
        <section className="portfolio-panel scenario-controls" aria-labelledby="scenario-title">
          <div className="module-head control-head">
            <h2 id="scenario-title">情景控制</h2>
            <a href="#drivers">{input.lines ? input.lines.length + ' 条品线' : '历史快照'}</a>
          </div>
          <Numeric label="计划预算" value={draft.budget} update={setBudget} error={fields.budget}
            prefix={input.currency === 'CNY' ? '¥' : 'US$'}
            formatted={Number.isFinite(draft.budget) ? count(draft.budget, 2) : undefined} />
          <input aria-label="拖动调整预算" className="scenario-slider" type="range" min={0} max={limit}
            step={input.lines ? 1000 : 100} value={input.budget} onChange={event => setBudget(event.target.valueAsNumber)}
            style={{ '--slider-progress': (input.budget / limit * 100) + '%' } as CSSProperties} />
          <div className="range-labels" aria-hidden="true"><span>{compactCurrency(0, input.currency)}</span><span>参考 {compactCurrency(reference, input.currency)}</span><span>{compactCurrency(limit, input.currency)}</span></div>
          <div className="preset-row" aria-label="预算预设">
            {PRESETS.map(preset => <button key={preset} aria-pressed={budgetPct === preset}
              onClick={() => setBudget(reference * preset / 100)}>{preset}%</button>)}
          </div>
          <Field label="推演策略">
            <select value={strategy} onChange={event => onSelect(event.target.value as PlanId | 'auto')}>
              <option value="auto">自动推荐</option>
              {Object.entries(PLANS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </Field>
          <Field label="响应曲线">
            <select value={resolveCurve(draft).curve} onChange={event => {
              const nextCurve = event.target.value as ResponseCurve;
              edit(next => {
                next.responseCurve = nextCurve;
                if (nextCurve === 'concave' && !next.cpcInflation) next.cpcInflation = DEFAULT_CPC_INFLATION;
              });
            }}>
              {Object.entries(RESPONSE_CURVES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </Field>
          {resolveCurve(draft).curve === 'concave' && <Numeric label="竞价爬坡系数" value={draft.cpcInflation ?? DEFAULT_CPC_INFLATION} suffix="%"
            error={fields.cpcInflation} update={value => edit(next => { next.cpcInflation = value; })} />}
          <a className="assumptions-link" href="#compare">编辑方案与约束</a>
        </section>

        <div className="scenario-metrics" aria-label="组合指标">
          {metrics.map(metric => <section className="portfolio-panel portfolio-metric" key={metric.name}>
            <h2>{metric.name}</h2>
            <strong>{metric.main}</strong>
            <p><span>压力 {metric.stress}</span><span>{metric.delta}</span></p>
          </section>)}
        </div>
      </div>

      <div className="results-column">
        <BudgetCurve input={input} selected={row.id} result={row} limit={limit}
          noRecommendation={strategy === 'auto' && !result.best} />
        <section className="portfolio-panel impact-section" aria-labelledby="impact-title">
          <div className="module-head">
            <div><h2 id="impact-title">情景影响对比</h2><p>同一预算和打法 · 基准与压力</p></div>
          </div>
          <div className="impact-table" role="table" aria-label="基准与压力对比">
            <div role="row" className="impact-labels"><span role="columnheader">指标</span><span role="columnheader">基准</span><span role="columnheader">压力</span><span role="columnheader">变化</span></div>
            {impact.map(item => {
              const scale = Math.max(1, item.base, item.stress);
              return <div role="row" key={item.name}>
                <span role="rowheader">{item.name}</span>
                <div className="impact-number" role="cell"><strong>{item.format(item.base)}</strong>
                  <span aria-hidden="true"><i style={{ width: item.base / scale * 100 + '%' }} /></span></div>
                <div className="impact-number stress-number" role="cell"><strong>{item.format(item.stress)}</strong>
                  <span aria-hidden="true"><i style={{ width: item.stress / scale * 100 + '%' }} /></span></div>
                <span role="cell">{relativeChange(item.base, item.stress)}</span>
              </div>;
            })}
          </div>
          <div className="impact-footer"><div><span>压力预算利用率</span><strong>{percent(stress.utilization)}</strong></div>
            <div><span>压力未用预算</span><strong>{money(stress.unused, input.currency)}</strong></div></div>
        </section>
      </div>
    </div>

    {base.lines.length > 0 && <section className="portfolio-panel line-results" aria-labelledby="lines-title">
      <div className="module-head">
        <div><h2 id="lines-title">品线贡献</h2><p>各品线独立消耗与转化后汇总</p></div>
        <a href="#drivers">编辑品线</a>
      </div>
      <p className="mobile-scroll-note">左右滑动查看全部指标</p>
      <div className="table-scroll" tabIndex={0} aria-label="品线贡献表"><table>
        <thead><tr><th>品线</th><th>计划预算</th><th>基准消耗</th><th>基准归因 GMV</th><th>压力归因 GMV</th><th>压力 ROAS</th></tr></thead>
        <tbody>{base.lines.map((line, index) => <tr key={line.id}>
          <th scope="row">{line.name}</th>
          <td>{money(line.budget, input.currency)}</td><td>{money(line.spend, input.currency)}</td>
          <td>{money(line.gmv, input.currency)}</td><td>{money(stress.lines[index].gmv, input.currency)}</td>
          <td>{ratio(stress.lines[index].roas)}</td>
        </tr>)}</tbody>
      </table></div>
    </section>}
  </div>;
}

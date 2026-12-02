import { useState } from 'react';
import { Field, Numeric } from './Controls';
import type { Edit, Fields } from './Controls';
import { money } from './format';
import { PLANS, POOLS } from './model/cases';
import type { Inputs, Pool } from './model/schema';
import { sweep } from './model/simulate';
import type { SensitivityKey } from './model/simulate';

function residualWeight(weights: number[], excluded: number) {
  const assigned = weights.reduce((total, weight, index) => index === excluded ? total : total + weight, 0);
  return Number((100 - assigned).toFixed(8));
}

export function Allocations({ input, edit, fields }: { input: Inputs; edit: Edit; fields: Fields }) {
  const [residuals, setResiduals] = useState([2, 2, 2]);
  return <section className="panel">
    <h2>编辑三案分配</h2>
    <p className="muted">每套方案合计 100%。可以直接编辑三池，或选其中一池自动填入前两项分配后的余额。</p>
    <div className="allocation-grid">
      {input.plans.map((plan, row) => <fieldset key={plan.id}>
        <legend>{PLANS[plan.id]}</legend>
        <Field label="自动补齐流量池">
          <select value={residuals[row]} onChange={event => {
            const value = Number(event.currentTarget.value);
            setResiduals(previous => previous.map((item, index) => index === row ? value : item));
            if (value >= 0) edit(draft => {
              const weights = draft.plans[row].weights;
              weights[value] = residualWeight(weights, value);
            });
          }}>
            <option value={-1}>手工编辑三池</option>
            {input.pools.map((pool, i) => <option key={pool.id} value={i}>{POOLS[pool.id]}</option>)}
          </select>
        </Field>
        {input.pools.map((pool, column) => {
          const label = PLANS[plan.id] + ' · ' + POOLS[pool.id];
          const field = 'plans.' + row + '.weights';
          const residual = residuals[row];
          if (residual === column) return <div className="field" key={pool.id}><span>{label}</span>
            <output className="number-input">{Number.isFinite(plan.weights[column]) ? plan.weights[column] + '%' : '—'}</output></div>;
          return <Numeric key={pool.id} label={label} suffix="%" value={plan.weights[column]}
            error={fields[field + '.' + column]} update={n => edit(draft => {
              const weights = draft.plans[row].weights;
              weights[column] = n;
              if (residual >= 0) weights[residual] = residualWeight(weights, residual);
            })} />;
        })}
        {(fields['plans.' + row + '.weights'] || fields['plans.' + row + '.weights.' + residuals[row]]) &&
          <small className="invalid">检查三池比例。每项须在 0–100%，合计须为 100%。</small>}
      </fieldset>)}
    </div>
  </section>;
}

const PRESSURE_LABELS = [
  ['cpcUp', '点击成本上升'],
  ['cvrDown', '转化率下降'],
  ['capacityDown', '承接容量下降'],
] as const;

export function Pressure({ input, edit, fields }: { input: Inputs; edit: Edit; fields: Fields }) {
  return <section className="panel pressure">
    <h2>压力测试</h2>
    <p className="muted caption">同一组扰动适用于三套方案。</p>
    <div className="pressure-grid">
      {PRESSURE_LABELS.map(([key, label]) =>
        <Numeric key={key} label={label} suffix="%" value={input.pressure[key]}
          error={fields['pressure.' + key]} update={n => edit(draft => { draft.pressure[key] = n; })} />)}
    </div>
  </section>;
}

const ASSUMPTIONS = [
  ['cpc', '基准 CPC', ''], ['aov', '客单价', ''], ['firstCvr', '优质段 CVR', '%'],
  ['nextCvr', '后段 CVR', '%'], ['firstCapacity', '优质段上限', '次'],
  ['capacity', '总点击容量', '次'], ['min', '最小计划额', ''], ['max', '最大计划额', ''],
] as const satisfies ReadonlyArray<readonly [Exclude<keyof Pool, 'id'>, string, string]>;

export function Drivers({ input, edit, fields }: { input: Inputs; edit: Edit; fields: Fields }) {
  return <section className="panel">
    <h2>流量池假设</h2>
    <p className="muted">每套打法共用同一组单价、转化率和承接上限。</p>
    <div className="allocation-grid">
      {input.pools.map((pool, index) => <fieldset key={pool.id}>
        <legend>{POOLS[pool.id]}</legend>
        <div className="field-grid">
          {ASSUMPTIONS.map(([key, label, unit]) =>
            <Numeric key={key} label={label} suffix={unit || input.currency} value={pool[key]}
              error={fields['pools.' + index + '.' + key]} update={n => edit(draft => { draft.pools[index][key] = n; })} />)}
        </div>
      </fieldset>)}
    </div>
  </section>;
}

export function Sensitivity({ input }: { input: Inputs }) {
  const [pool, setPool] = useState(0);
  const [dimension, setDimension] = useState<SensitivityKey>('cpc');
  const [start, setStart] = useState(84);
  const [end, setEnd] = useState(124);
  const valid = start > 0 && start < end && end <= 300;
  const rows = valid ? sweep(input, pool, dimension, start, end) : [];
  const transitions = rows.filter((row, index) => index > 0 && row.best !== rows[index - 1].best);
  return <section className="panel">
    <h2>单变量敏感性</h2>
    <p className="muted">100% 为当前假设。按 11 个均匀采样点重算，通过护栏的推荐变化会标记在对应采样点。</p>
    <div className="setup sensitivity-controls">
      <Field label="敏感性流量池"><select value={pool} onChange={event => setPool(Number(event.target.value))}>
        {input.pools.map((item, index) => <option key={item.id} value={index}>{POOLS[item.id]}</option>)}
      </select></Field>
      <Field label="敏感性变量"><select value={dimension} onChange={event => setDimension(event.target.value as SensitivityKey)}>
        <option value="cpc">CPC</option><option value="cvr">两段 CVR</option><option value="capacity">两段容量</option>
      </select></Field>
      <Numeric label="范围起点" suffix="%" value={start} update={setStart} />
      <Numeric label="范围终点" suffix="%" value={end} update={setEnd} />
    </div>
    {valid ? <>
      <p className="sweep-summary" role="status">{transitions.length
        ? '推荐在采样点发生变化：' + transitions.map(row => Number(row.percent.toFixed(2)) + '%').join('、')
        : '所选范围内的采样点未出现推荐变化。'}</p>
      <div className="table-scroll" tabIndex={0} aria-label="敏感性结果">
        <table>
          <thead><tr><th>基准参数倍率</th><th>达标推荐</th><th>推荐的基准归因 GMV</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.percent}>
            <td>{Number(row.percent.toFixed(2))}%</td>
            <td>{row.best ? PLANS[row.best] : '无达标候选'}</td>
            <td>{money(row.baseGmv, input.currency)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </> : <p className="invalid" role="alert">范围须满足 0% &lt; 起点 &lt; 终点 ≤ 300%。</p>}
  </section>;
}

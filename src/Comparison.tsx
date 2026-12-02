import type { CSSProperties } from 'react';
import { count, money, percent, ratio } from './format';
import { METRIC_GOALS, PLANS, POOLS } from './model/cases';
import type { Inputs, PlanId } from './model/schema';
import type { Comparison as ComparisonResult } from './model/simulate';

export type Mode = 'base' | 'stress';

export function Comparison({ result, mode, onMode, currency, selected, onSelect }:
  { result: ComparisonResult; mode: Mode; onMode: (mode: Mode) => void; currency: string;
    selected: PlanId | null; onSelect: (id: PlanId) => void }) {
  const largest = Math.max(...result.rows.map(row => row[mode].gmv));
  const upperValue = Math.max(1, largest);
  const roughStep = upperValue / 7;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const step = ([1, 2, 2.5, 5, 10].find(value => value * magnitude >= roughStep) ?? 10) * magnitude;
  const intervals = Math.ceil(upperValue / step);
  const max = intervals * step;
  const ticks = Array.from({ length: intervals + 1 }, (_, i) => i * step);
  return <section className="panel chart-panel" aria-labelledby="comparison-title">
    <div className="panel-header">
      <h2 id="comparison-title">方案比较</h2>
      <div className="segments" aria-label="情景">
        <button aria-pressed={mode === 'base'} onClick={() => onMode('base')}>基准</button>
        <button aria-pressed={mode === 'stress'} onClick={() => onMode('stress')}>压力</button>
      </div>
    </div>
    <figure className="bar-chart">
      <div className="plot">
        {result.rows.map(row => <div className="plot-row" key={row.id}>
          <button className="chart-label text-button" aria-pressed={selected === row.id} onClick={() => onSelect(row.id)}>
            {PLANS[row.id]}
          </button>
          <div className="bar-cell">
            <div className="bar-lane" style={{ '--bar-width': (row[mode].gmv / max * 100) + '%' } as CSSProperties}>
              <span className={row.id === result.best?.id ? 'bar winner' : 'bar'} aria-hidden="true" />
              <strong className="bar-value">{money(row[mode].gmv, currency)}</strong>
            </div>
          </div>
        </div>)}
        <div className="axis" aria-hidden="true">
          {ticks.map(tick => <span key={tick}>{count(tick, 2)}</span>)}
        </div>
      </div>
      <figcaption>归因 GMV（{currency}）</figcaption>
    </figure>
    <div className="table-scroll" tabIndex={0} aria-label="方案指标对照表">
      <table>
        <thead><tr><th>方案</th><th>归因 GMV</th><th>ROAS</th><th>预计消耗</th><th>压力护栏</th></tr></thead>
        <tbody>{result.rows.map(row => <tr key={row.id} className={selected === row.id ? 'selected-row' : ''}>
          <th scope="row"><button className="text-button" onClick={() => onSelect(row.id)}>{PLANS[row.id]}</button></th>
          <td>{money(row[mode].gmv, currency)}</td>
          <td>{ratio(row[mode].roas)}</td>
          <td>{money(row[mode].spend, currency)}</td>
          <td><span className={row.failures.length ? 'warning' : 'pass'}>
            {row.failures.length ? row.failures.join('；') : '通过'}</span></td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}

export function Inspector({ result, input }: { result: ComparisonResult; input: Inputs }) {
  const best = result.best;
  const limiting = best?.stress.pools.find(pool => pool.capped);
  return <aside className="panel inspector" aria-labelledby="recommendation-title">
    <div className="muted">推荐方案</div>
    <h2 id="recommendation-title" aria-live="polite">{best ? PLANS[best.id] : '无达标候选'}</h2>
    {best ? <>
      <dl className="evidence-metrics">
        <div><dt>压力 ROAS</dt><dd>{ratio(best.stress.roas)}</dd></div>
        <div><dt>预算利用率</dt><dd>{percent(best.stress.utilization)}</dd></div>
        <div><dt>未用预算</dt><dd>{money(best.stress.unused, input.currency)}</dd></div>
      </dl>
      <h3>推荐理由</h3>
      <p>在符合预算约束和压力护栏的候选中，该方案达到「{METRIC_GOALS[input.goal]}」。压力情景的归因 GMV 为 {money(best.stress.gmv, input.currency)}。</p>
      {limiting && <p>{POOLS[limiting.id]}达到压力承接上限 {count(limiting.capacity)} 次点击，可优先验证新增容量。</p>}
    </> : <>
      <h3>约束核对</h3>
      <ul className="failures">{result.rows.map(row => <li key={row.id}><strong>{PLANS[row.id]}</strong>{row.failures.join('；')}</li>)}</ul>
    </>}
  </aside>;
}

export function PoolResults({ result, selected, mode, currency }:
  { result: ComparisonResult; selected: PlanId | null; mode: Mode; currency: string }) {
  const row = result.rows.find(item => item.id === selected) ?? result.best ?? result.rows[0];
  const alternate = mode === 'base' ? 'stress' : 'base';
  return <section className="panel pool-results">
    <h2>流量池明细</h2>
    <p className="muted caption">{PLANS[row.id]} · {mode === 'base' ? '基准' : '压力'}情景</p>
    <p className="mobile-scroll-note">左右滑动查看其他流量池指标</p>
    <div className="table-scroll" tabIndex={0} aria-label="各流量池指标">
      <table>
        <thead><tr><th>流量池</th><th>计划额</th><th>预计消耗</th><th>点击 / 上限</th><th>期望订单</th><th>归因 GMV</th><th>{mode === 'base' ? '压力' : '基准'}差额</th></tr></thead>
        <tbody>{row[mode].pools.map((pool, i) =>
          <tr key={pool.id}>
            <th scope="row">{POOLS[pool.id]}{pool.capped && <small className="pool-note">触顶</small>}</th>
            <td>{money(pool.planned, currency)}</td><td>{money(pool.spend, currency)}</td>
            <td>{count(pool.clicks)} / {count(pool.capacity)}</td><td>{count(pool.orders, 2)}</td>
            <td>{money(pool.gmv, currency)}</td>
            <td>{money(row[alternate].pools[i].gmv - pool.gmv, currency)}</td>
          </tr>)}</tbody>
      </table>
    </div>
    <details className="formula"><summary>查看点击、订单与承接计算</summary>
      <p>预计点击取「预算 ÷ CPC」与点击上限的较小值。优质段和后段按不同 CVR 计算期望订单。</p>
      <ul>{row[mode].pools.map(pool => <li key={pool.id}>{POOLS[pool.id]}：{count(pool.firstClicks)} 次优质段点击，{count(pool.nextClicks)} 次后段点击，未用预算 {money(pool.unused, currency)}。</li>)}</ul>
      <p>合计 CPA {row[mode].cpa === null ? '不可计算' : money(row[mode].cpa, currency, 2)} · CVR {percent(row[mode].cvr)}。</p>
    </details>
  </section>;
}

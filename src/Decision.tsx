import { useState } from 'react';
import { Field } from './Controls';
import { saveFile } from './format';
import { makeCsv, makeSnapshot } from './model/export';
import { PLANS } from './model/cases';
import { MODEL_VERSION } from './model/simulate';
import { snapshotSchema } from './model/schema';
import type { Decision, Inputs, PlanId } from './model/schema';
import type { Comparison } from './model/simulate';

export function DecisionView({ input, result, decision, change, load, valid }: {
  input: Inputs; result: Comparison; decision: Decision;
  change: (value: Decision) => void; load: (input: Inputs, decision: Decision) => void; valid: boolean;
}) {
  const [message, setMessage] = useState('');
  const chosen = result.rows.find(row => row.id === decision.planId);
  const filename = 'strategy-' + input.scenarioId;
  async function importFile(file: File) {
    if (file.size > 1_000_000) {
      setMessage('快照须小于 1 MB。');
      return;
    }
    try {
      const parsed = snapshotSchema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) {
        setMessage('快照版本、案例输入或决策字段无效。当前方案已保留。');
        return;
      }
      load(parsed.data.assumptions, parsed.data.decision);
      setMessage('已载入快照并按模型版本重新计算。');
    } catch {
      setMessage('无法读取此 JSON。当前方案已保留。');
    }
  }

  return <div className="decision-layout">
    <section className="panel decision-form">
      <h2>记录决策</h2>
      <Field label="所选方案">
        <select value={decision.planId ?? ''} onChange={event =>
          change({ ...decision, planId: (event.currentTarget.value || null) as PlanId | null })}>
          <option value="">暂不选择</option>
          {result.rows.map(row => <option value={row.id} key={row.id}>{PLANS[row.id]}{row.failures.length ? ' · 有约束未通过' : ''}</option>)}
        </select>
      </Field>
      {chosen?.failures.length ? <p className="warning" role="status">{chosen.failures.join('；')}</p> : null}
      {([['reasoning', '选择理由'], ['metric', '待验证指标'], ['review', '执行窗口与复核条件']] as const).map(([key, label]) =>
        <Field label={label} key={key}>
          <textarea value={decision[key]} maxLength={1000}
            onChange={event => change({ ...decision, [key]: event.currentTarget.value })} />
        </Field>)}
      <div className="actions">
        <button className="primary" disabled={!valid} onClick={() => {
          saveFile(filename + '.json', 'application/json', JSON.stringify(makeSnapshot(input, decision), null, 2));
          setMessage('已生成可重放的 JSON 快照。');
        }}>下载 JSON</button>
        <button className="outline" disabled={!valid} onClick={() => {
          saveFile(filename + '.csv', 'text/csv;charset=utf-8', makeCsv(input, decision));
          setMessage('已生成对照 CSV。');
        }}>下载 CSV</button>
      </div>
      <Field label="导入 JSON 快照">
        <input type="file" accept=".json,application/json" onChange={event => {
          const file = event.currentTarget.files?.[0];
          if (file) void importFile(file);
          event.currentTarget.value = '';
        }} />
      </Field>
      {message && <p className="muted" role="status">{message}</p>}
    </section>
    <aside className="panel model-notes">
      <h2>模型与口径</h2>
      <dl>
        <dt>点击与花费</dt><dd>限于承接上限。预计花费为点击 × CPC。</dd>
        <dt>订单与归因 GMV</dt><dd>按两段点击分别乘 CVR，再以期望订单乘客单价。流量池按互斥归因演示。</dd>
        <dt>ROAS 与利用率</dt><dd>采用预计消耗计算 ROAS；以消耗除以计划预算得到利用率。分母为零时显示不可计算。</dd>
        <dt>压力与选择</dt><dd>统一上调 CPC，下调转化和容量。组合先按品线计算并汇总。候选须先通过护栏，再按已选目标排序。</dd>
        <dt>可复核的交接</dt><dd>JSON 带模型版本、假设、计算结果、分配基线及决策。归因 GMV 与增量贡献分别使用。</dd>
      </dl>
      <p className="muted">模型 v{MODEL_VERSION} · 合成案例 · 单周期</p>
    </aside>
  </div>;
}

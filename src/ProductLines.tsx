import { Field, Numeric } from './Controls';
import type { Edit, Fields } from './Controls';
import type { Inputs, ProductLine } from './model/schema';

const inputs = [
  ['budgetShare', '预算占比'], ['capacityShare', '容量占比'],
  ['cpcFactor', 'CPC 系数'], ['cvrFactor', 'CVR 系数'], ['aovFactor', '客单价系数'],
] as const;
const shares = ['budgetShare', 'capacityShare'] as const;

export function ProductLines({ lines, edit, fields }: { lines: Inputs['lines']; edit: Edit; fields: Fields }) {
  if (!lines) return null;
  const totals = Object.fromEntries(shares.map(share => [share,
    lines.reduce((sum, line) => sum + line[share], 0),
  ]));
  const canNormalize = shares.every(key => Number.isFinite(totals[key]) && totals[key] > 0
    && lines.every(line => line[key] >= 0));

  function add() {
    edit(draft => {
      const items = draft.lines!;
      items.push({ id: crypto.randomUUID(), name: '品线 ' + (items.length + 1),
        budgetShare: 0, capacityShare: 0, cpcFactor: 100, cvrFactor: 100, aovFactor: 100 });
    });
  }

  function remove(index: number) {
    edit(draft => {
      const items = draft.lines!;
      const [removed] = items.splice(index, 1);
      for (const key of shares) {
        items[0][key] = Number((items[0][key] + removed[key]).toFixed(8));
      }
    });
  }

  function normalize() {
    edit(draft => {
      const items = draft.lines!;
      for (const key of shares) {
        const basis = items.map(line => line[key]);
        const biggest = basis.indexOf(Math.max(...basis));
        items.forEach((line, index) => { line[key] = Math.floor(basis[index] / totals[key] * 10000) / 100; });
        items[biggest][key] += Number((100 - items.reduce((sum, line) => sum + line[key], 0)).toFixed(2));
      }
    });
  }

  return <section className="panel product-editor" aria-labelledby="product-editor-title">
    <div className="panel-header">
      <div><h2 id="product-editor-title">品线配置</h2><p className="muted">预算与容量分别分配，各占比合计 100%。系数 100% 表示采用流量池基准。</p></div>
      <div className="actions">
        <button className="outline" disabled={!canNormalize} onClick={normalize}>归一化占比</button>
        <button className="primary" disabled={lines.length >= 8} onClick={add}>新增品线</button>
      </div>
    </div>
    <p className={fields['lines.budgetShare'] || fields['lines.capacityShare'] ? 'invalid' : 'muted'}>
      预算合计 {Number.isFinite(totals.budgetShare) ? totals.budgetShare.toFixed(2) + '%' : '—'}
      {' · 容量合计 '}{Number.isFinite(totals.capacityShare) ? totals.capacityShare.toFixed(2) + '%' : '—'}
    </p>
    <div className="allocation-grid">
      {lines.map((line, index) => <fieldset key={line.id}>
        <legend>{line.name || '品线 ' + (index + 1)}</legend>
        <Field label="品线名称" error={fields['lines.' + index + '.name']}>
          <input value={line.name} maxLength={32} onChange={event => {
            const name = event.currentTarget.value;
            edit(draft => { draft.lines![index].name = name; });
          }} />
        </Field>
        <div className="field-grid">
          {inputs.map(([key, label]) => <Numeric key={key} label={label} value={line[key]} suffix="%"
            error={fields['lines.' + index + '.' + key]} update={value => edit(draft => {
              const selected: ProductLine = draft.lines![index];
              selected[key] = value;
            })} />)}
        </div>
        {lines.length > 1 && <button className="text-button remove-line" onClick={() => remove(index)}
          aria-label={'移除' + line.name}>移除品线</button>}
      </fieldset>)}
    </div>
    {lines.length > 1 && <p className="muted caption">移除后，该品线的预算和容量占比归入第一条剩余品线。</p>}
  </section>;
}

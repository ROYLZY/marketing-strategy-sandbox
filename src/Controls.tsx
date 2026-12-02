import type { ReactNode } from 'react';
import { METRIC_GOALS } from './model/cases';
import type { Inputs } from './model/schema';

export type Edit = (change: (draft: Inputs) => void) => void;
export type Fields = Record<string, string>;

export function Field({ label, children, error }: { label: string; children: ReactNode; error?: string }) {
  return <label className="field">
    <span>{label}</span>
    {children}
    {error && <small className="invalid"><span className="sr-only">错误：</span>{error}</small>}
  </label>;
}

export function Numeric({ label, value, update, error, prefix, suffix, formatted }:
  { label: string; value: number; update: (value: number) => void; error?: string; prefix?: string; suffix?: string; formatted?: string }) {
  return <Field label={label} error={error}>
    <span className={formatted ? "number-input with-formatted-value" : "number-input"}>
      {prefix && <span aria-hidden="true">{prefix}</span>}
      {formatted && <span className="formatted-value" aria-hidden="true">{formatted}</span>}
      <input aria-label={label} aria-invalid={Boolean(error)} type="number" step="any"
        value={Number.isFinite(value) ? value : ''} onChange={event => update(event.currentTarget.valueAsNumber)} />
      {suffix && <span aria-hidden="true">{suffix}</span>}
    </span>
  </Field>;
}

export function Setup({ input, edit, fields, expanded = false }:
  { input: Inputs; edit: Edit; fields: Fields; expanded?: boolean }) {
  return <section className="panel setup" aria-label="方案设置">
    <Numeric label="计划预算" value={input.budget} prefix={input.currency === 'CNY' ? '¥' : '$'}
      error={fields.budget} update={value => edit(draft => { draft.budget = value; })} />
    <Numeric label="压力 ROAS 下限" value={input.roasFloor} suffix="×"
      error={fields.roasFloor} update={value => edit(draft => { draft.roasFloor = value; })} />
    <Numeric label="最低利用率" value={input.utilizationFloor} suffix="%"
      error={fields.utilizationFloor} update={value => edit(draft => { draft.utilizationFloor = value; })} />
    {expanded && <>
      <Field label="决策目标">
        <select value={input.goal} onChange={event => {
          const goal = event.currentTarget.value as Inputs['goal'];
          edit(draft => { draft.goal = goal; });
        }}>
          {Object.entries(METRIC_GOALS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </Field>
      <Numeric label="模拟周期" value={input.days} suffix="天"
        error={fields.days} update={value => edit(draft => { draft.days = value; })} />
      <Field label="案例币种（金额单位）">
        <select value={input.currency} onChange={event => {
          const currency = event.currentTarget.value as Inputs['currency'];
          edit(draft => { draft.currency = currency; });
        }}>
          <option value="CNY">CNY 人民币</option><option value="USD">USD 美元</option>
        </select>
      </Field>
      <p className="setup-note">金额沿用输入值。切换币种只更改单位。</p>
    </>}
  </section>;
}

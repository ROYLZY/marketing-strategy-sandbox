import { useEffect, useState } from 'react';
import { Comparison, Inspector, PoolResults } from './Comparison';
import type { Mode } from './Comparison';
import { Setup } from './Controls';
import type { Edit, Fields } from './Controls';
import { DecisionView } from './Decision';
import { Allocations, Drivers, Pressure, Sensitivity } from './Drivers';
import { makeCase } from './model/cases';
import { inputSchema } from './model/schema';
import type { Decision, Inputs, PlanId } from './model/schema';
import { Portfolio } from './Portfolio';
import { ProductLines } from './ProductLines';
import { compare } from './model/simulate';

const PAGES = {
  workbench: '策略工作台',
  compare: '方案比较',
  drivers: '流量池与压力',
  decision: '决策与方法',
} as const;
type Page = keyof typeof PAGES;
const EMPTY: Decision = { planId: null, reasoning: '', metric: '', review: '' };
const initial = makeCase('portfolio');

function activePage(): Page {
  const name = window.location.hash.slice(1);
  return Object.hasOwn(PAGES, name) ? name as Page : 'workbench';
}

export function App() {
  const [page, setPage] = useState<Page>(activePage);
  const [draft, setDraft] = useState<Inputs>(initial);
  const [lastValid, setLastValid] = useState<Inputs>(initial);
  const [mode, setMode] = useState<Mode>('base');
  const [decision, setDecision] = useState<Decision>(EMPTY);
  const [manual, setManual] = useState(false);
  const [caseRevision, setCaseRevision] = useState(0);
  useEffect(() => {
    function navigate() {
      setPage(activePage());
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);

  const parsed = inputSchema.safeParse(draft);
  const fields: Fields = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      fields[issue.path.join('.')] = /^[\x00-\x7F]+$/.test(issue.message)
        ? '请输入有效范围内的数值' : issue.message;
    }
  }
  const applied = parsed.success ? parsed.data : lastValid;
  const result = compare(applied);
  const selected = manual ? decision.planId : result.best?.id ?? null;
  const resolvedDecision = { ...decision, planId: selected };

  const edit: Edit = change => {
    const next = structuredClone(draft);
    change(next);
    setDraft(next);
    const validated = inputSchema.safeParse(next);
    if (validated.success) setLastValid(validated.data);
  };

  function reset() {
    const next = makeCase('portfolio');
    setCaseRevision(revision => revision + 1);
    setDraft(next);
    setLastValid(next);
    setManual(false);
    setDecision(EMPTY);
    setMode('base');
  }

  function select(id: PlanId | 'auto') {
    setManual(id !== 'auto');
    setDecision(current => ({ ...current, planId: id === 'auto' ? null : id }));
  }

  function load(input: Inputs, saved: Decision) {
    setDraft(input);
    setLastValid(input);
    setDecision(saved);
    setManual(true);
    setMode('base');
  }

  const setup = <Setup input={draft} edit={edit} fields={fields} expanded={page === 'compare'} />;
  const comparison = <div className="comparison-layout">
    <Comparison result={result} mode={mode} onMode={setMode} selected={selected}
      onSelect={select} currency={applied.currency} />
    <Inspector result={result} input={applied} />
  </div>;
  const details = <PoolResults result={result} selected={selected} mode={mode} currency={applied.currency} />;
  const pressure = <Pressure input={draft} edit={edit} fields={fields} />;

  return <div className="strategy-app">
    <header className="strategy-header">
      <div className="header-inner">
        <a href="#workbench" className="brand">
          <span className="mark" aria-hidden="true"><i /><i /></span><span>AI Business Intelligence Lab</span>
        </a>
        <nav aria-label="工作台导航">
          {Object.entries(PAGES).map(([id, title]) => <a href={'#' + id} aria-current={id === page ? 'page' : undefined} key={id}>{title}</a>)}
        </nav>
        <div className="header-actions"><span>合成数据</span><button className="outline" onClick={reset}>重置</button></div>
      </div>
    </header>
    <main className={page === 'workbench' ? 'dashboard-main' : 'workspace-main'}>
      <div className={page === 'workbench' ? 'portfolio-hero' : 'title-line'}>
        <div>
          <h1>{page === 'workbench' ? <>预算变动，<span>结果会怎样？</span></> : PAGES[page]}</h1>
          {page === 'workbench' && <p>全域策略营销沙盘 <span aria-hidden="true">/</span> 多品线预算推演</p>}
        </div>
        {page !== 'workbench' && page !== 'decision' && <a className="primary" href="#decision">导出方案</a>}
      </div>
      {!parsed.success && <p className="invalid notice" role="alert">有参数需要修正。下方结果来自上一次有效输入，暂不能导出。</p>}
      <div className="workspace-stack">
        {page === 'workbench' && <Portfolio draft={draft} input={applied} edit={edit} fields={fields}
          result={result} selected={selected} strategy={manual && decision.planId ? decision.planId : 'auto'} onSelect={select} />}
        {page === 'compare' && <>{setup}<Allocations key={caseRevision} input={draft} edit={edit} fields={fields} />{comparison}</>}
        {page === 'drivers' && <><ProductLines lines={draft.lines} edit={edit} fields={fields} />
          <Drivers input={draft} edit={edit} fields={fields} />
          <div className="secondary-layout">{details}{pressure}</div><Sensitivity input={applied} /></>}
        {page === 'decision' && <DecisionView input={applied} result={result} decision={resolvedDecision}
          change={value => {
            if (value.planId !== resolvedDecision.planId) setManual(true);
            setDecision(value);
          }} load={load} valid={parsed.success} />}
      </div>
    </main>
  </div>;
}

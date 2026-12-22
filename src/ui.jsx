import { h } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import * as S from './store.js';
import { today, fmt, addDays, diffDays } from './logic.js';

export const CATS = ['School', 'Olympiads', 'Debate', 'Personal', 'Applications', 'Other'];
export const EVENT_CATS = [...CATS, 'Holiday'];

/* re-render on any data change, and when the day turns */
export function useStore() {
  const [, tick] = useState(0);
  useEffect(() => { const off = S.subscribe(() => tick(n => n + 1)); tick(n => n + 1); return off; }, []); // the extra tick catches changes made before this ran
  useEffect(() => { let d = today(); const t = setInterval(() => { if (today() !== d) { d = today(); tick(n => n + 1); } }, 20000); return () => clearInterval(t); }, []);
}

/* one sheet and one toast at a time */
export const ui = { sheet: null, toast: null, set: () => {} };
let toastTimer = 0;
export const openSheet = make => { ui.sheet = make; ui.set({}); };
export const closeSheet = () => { ui.sheet = null; ui.set({}); };
export function toast(text, undo) {
  clearTimeout(toastTimer); ui.toast = { text, undo }; ui.set({});
  toastTimer = setTimeout(() => { ui.toast = null; ui.set({}); }, undo ? 7000 : 3000);
}
export function del(id, name) { S.remove(id); closeSheet(); toast(`${name} deleted`, () => { S.restore(id); toast(`${name} restored`); }); }

export function Sheet({ title, children, onSubmit, action = 'Save', onDelete }) {
  const ref = useRef();
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.open && d.close(); }, []);
  const body = [
    <header class="sheet-head"><h2>{title}</h2><button type="button" class="icon" aria-label="Close" onClick={closeSheet}><Icon n="x" /></button></header>,
    <div class="sheet-body">{children}</div>,
    (onSubmit || onDelete) && <footer class="sheet-foot">{onDelete && <button type="button" class="btn danger" onClick={onDelete}>Delete</button>}{onSubmit && <button class="btn primary">{action}</button>}</footer>,
  ];
  return <dialog ref={ref} class="sheet" onCancel={e => { e.preventDefault(); closeSheet(); }} onMouseDown={e => { if (e.target === ref.current) closeSheet(); }}>
    {onSubmit ? <form onSubmit={e => { e.preventDefault(); onSubmit(); }}>{body}</form> : <div class="sheet-in">{body}</div>}
  </dialog>;
}

export function useForm(init) {
  const [v, setV] = useState(init);
  const up = c => setV(o => ({ ...o, ...c }));
  const bind = k => ({ value: v[k] ?? '', onInput: e => up({ [k]: e.currentTarget.value }) });
  const check = k => ({ checked: !!v[k], onChange: e => up({ [k]: e.currentTarget.checked }) });
  return { v, up, bind, check };
}
export const Field = ({ label, children, hint }) => <label class="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
export const Row = ({ children }) => <div class="cols">{children}</div>;
export const Select = ({ options, none, ...p }) => <select {...p}>{none != null && <option value="">{none}</option>}{options.map(o => Array.isArray(o) ? <option value={o[0]}>{o[1]}</option> : <option value={o}>{o}</option>)}</select>;
export const Seg = ({ value, onChange, options, label }) => <div class="seg" role="group" aria-label={label}>{options.map(([k, t]) => <button type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{t}</button>)}</div>;
export const Days = ({ value, onChange }) => <div class="days" role="group" aria-label="Weekdays">{[1, 2, 3, 4, 5, 6, 0].map(d => <button type="button" aria-pressed={value.includes(d)} aria-label={['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d]} onClick={() => onChange(value.includes(d) ? value.filter(x => x !== d) : [...value, d])}>{'SMTWTFS'[d]}</button>)}</div>;

// Editable list used for subtasks, exam topics and milestones.
export function ListEdit({ items, onChange, placeholder, dates }) {
  const [t, setT] = useState('');
  const add = () => { if (t.trim()) { onChange([...items, { t: t.trim(), done: false }]); setT(''); } };
  const edit = (i, c) => onChange(items.map((x, j) => j === i ? { ...x, ...c } : x));
  return <div class="listedit">
    {items.map((x, i) => <div class="li"><Check on={x.done} label={x.t} onClick={() => edit(i, { done: !x.done })} />
      <input aria-label={`Item ${i + 1}`} value={x.t} onInput={e => edit(i, { t: e.currentTarget.value })} />
      {dates && <input type="date" aria-label="Due date" class="mini" value={x.due || ''} onInput={e => edit(i, { due: e.currentTarget.value })} />}
      <button type="button" class="icon" aria-label={`Remove ${x.t}`} onClick={() => onChange(items.filter((_, j) => j !== i))}><Icon n="x" /></button></div>)}
    <div class="li add"><input value={t} placeholder={placeholder} aria-label={placeholder} onInput={e => setT(e.currentTarget.value)} onBlur={add} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /><button type="button" class="btn small" onClick={add}>Add</button></div>
  </div>;
}

export const Check = ({ on, onClick, label, big }) => <button type="button" role="checkbox" aria-checked={!!on} aria-label={label} class={'check' + (big ? ' big' : '')} onClick={e => { e.stopPropagation(); onClick(e); }}><svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9" /></svg></button>;

const P = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', tasks: 'M4 7l2 2 3-4M4 16l2 2 3-4M12 7h8M12 16h8', study: 'M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.500 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14',
  habits: 'M12 21a9 9 0 100-18 9 9 0 000 18zM8 12l3 3 5-6', goals: 'M6 21V4M6 5h12l-3 4 3 4H6', more: 'M5 7h14M5 12h14M5 17h14', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', search: 'M10.500 17a6.500 6.500 0 100-13 6.500 6.500 0 000 13zM15.500 15.500L20 20',
  left: 'M14 6l-6 6 6 6', right: 'M10 6l6 6-6 6', gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 9.500a2.500 2.500 0 100-5 2.500 2.500 0 000 5zM8 19.500a2.500 2.500 0 100-5 2.500 2.500 0 000 5z', star: 'M12 4l2.500 5.200 5.500.8-4 4 1 5.600-5-2.700-5 2.700 1-5.600-4-4 5.500-.8z',
};
export const Icon = ({ n }) => <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d={P[n]} /></svg>;

export const rel = k => { const n = diffDays(today(), k); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : fmt(k, { weekday: 'short', day: 'numeric', month: 'short', ...(k.slice(0, 4) !== today().slice(0, 4) && { year: 'numeric' }) }); };
// mid-sentence form: 'today', but still 'Fri 25 Dec'
export const relMid = k => { const t = rel(k); return /^(Today|Tomorrow|Yesterday)$/.test(t) ? t.toLowerCase() : t; };
export const countdown = k => { const n = diffDays(today(), k); return n < 0 ? 'Past' : n === 0 ? 'Today' : n === 1 ? '1 day' : `${n} days`; };
export const Empty = ({ children, action, onClick }) => <div class="empty"><p>{children}</p>{action && <button class="btn small" onClick={onClick}>{action}</button>}</div>;
export const Section = ({ title, side, children, id }) => <section class="sec" id={id}><div class="sec-head"><h2>{title}</h2>{side}</div>{children}</section>;
export const Bar = ({ v, label }) => <div class="bar" role="img" aria-label={label || `${Math.round(v)}%`}><i style={{ width: Math.min(100, v) + '%' }} /></div>;
export const Links = ({ text }) => { const l = String(text || '').split(/\s+/).filter(x => /^https?:\/\//i.test(x)); return l.length ? <p class="links">{l.map(u => <a href={u} target="_blank" rel="noopener noreferrer">{u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40)}</a>)}</p> : null; };
export { addDays };

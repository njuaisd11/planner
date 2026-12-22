import { h } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import * as S from './store.js';
import * as L from './logic.js';
import { Check, Section, Empty, Bar, Icon, Seg, Select, CATS, openSheet, closeSheet, toast, del, rel, relMid, countdown, Sheet, Field, useForm } from './ui.jsx';
import { TaskForm, EventForm, EventView, StudyForm, ReviewSheet, ExamForm, HabitForm, GoalForm, toggleTask } from './forms.jsx';

const byDue = (a, b) => (a.data.due || '9').localeCompare(b.data.due || '9') || (a.data.priority || '2').localeCompare(b.data.priority || '2') || (a.data.time || '~').localeCompare(b.data.time || '~');
const byOrder = (a, b) => (a.data.order ?? 99) - (b.data.order ?? 99);
export const color = c => S.settings().colors[c] || '#7d6b5a';
const goalsActive = () => S.all('goal').filter(g => g.data.status === 'active').sort(byOrder);
const dueReviews = () => S.all('study').filter(s => { const r = L.nextReview(s.data); return r && r.due <= L.today(); });
const reviewedOn = k => S.all('study').filter(s => s.data.reviews?.some(r => r.done === k));
const examsAhead = () => S.all('exam').filter(e => e.data.date >= L.today()).sort((a, b) => a.data.date.localeCompare(b.data.date));

export const TaskRow = ({ t, date = true }) => {
  const d = t.data, sub = d.subtasks || [], late = L.isOverdue(t, L.today());
  const meta = [date && d.due && rel(d.due), d.time, d.subject || d.category, sub.length > 0 && `${sub.filter(x => x.done).length} of ${sub.length} subtasks`, d.status === 'doing' && 'In progress', d.status === 'done' && d.due && d.doneOn > d.due && `Finished late, ${relMid(d.doneOn)}`].filter(Boolean).join(', ');
  return <div class={'row' + (d.status === 'done' ? ' done' : '')}><Check on={d.status === 'done'} label={`Complete ${d.title}`} onClick={() => toggleTask(t)} />
    <button class="row-main" onClick={() => openSheet(() => <TaskForm id={t.id} />)}><span>{d.title}{d.priority === '1' && <b class="hi">High</b>}</span><small class={late ? 'late' : ''}>{late && 'Overdue. '}{meta}</small></button></div>;
};
const ReviewRow = ({ s }) => { const r = L.nextReview(s.data); return <button class="row plain" onClick={() => openSheet(() => <ReviewSheet id={s.id} />)}><span class="dot rev" /><span class="row-main"><span>{s.data.topic}</span><small class={r && r.due < L.today() ? 'late' : ''}>{s.data.subject}{r && `, review ${relMid(r.due)}`}</small></span><em>Review</em></button>; };
const EventRow = ({ e, k }) => <button class="row plain" onClick={() => openSheet(() => <EventView id={e.id} k={k} />)}><time>{e.data.allDay ? 'All day' : e.data.start}</time><span class="stripe" style={{ background: color(e.data.category) }} /><span class="row-main"><span>{e.data.title}</span><small>{[!e.data.allDay && e.data.end && `until ${e.data.end}`, e.data.location].filter(Boolean).join(', ') || e.data.category}</small></span></button>;

/* ---------- habits data ---------- */
const doneMap = () => { const m = {}; for (const l of S.all('habitlog')) (m[l.data.habitId] ||= new Set()).add(l.data.date); return m; };
const NONE = new Set();
function toggleHabit(hb, k) {
  const id = `log:${hb.id}:${k}`;
  if (S.get(id)) S.remove(id); else S.put('habitlog', { habitId: hb.id, date: k, amount: Number(hb.data.amount) || null }, id);
}
const habitsFor = k => S.all('habit').filter(hb => L.habitOnDay(hb.data, k)).sort(byOrder);

/* ---------- HOME ---------- */
const TITLES = { top3: 'Today’s top 3', agenda: 'Today’s calendar', tasks: 'Today’s deliverables', reviews: 'Reviews', habits: 'Habits', exams: 'Upcoming exams', upcoming: 'Next 7 days', goals: '2027 goals' };
export function Home() {
  const k = L.today(), st = S.settings(), tasks = S.all('task'), dm = doneMap();
  const day = L.dayTasks(tasks, k, k), late = tasks.filter(t => L.isOverdue(t, k)).sort(byDue);
  const habits = habitsFor(k), reviews = dueReviews(), reviewed = reviewedOn(k);
  const weeklyFull = hb => hb.data.freq === 'weekly' && !dm[hb.id]?.has(k) && L.habitWeek(hb.data, dm[hb.id] || NONE, L.weekStart(k)).n >= hb.data.target;
  const counted = habits.filter(hb => !weeklyFull(hb));
  const total = day.completed.length + day.pending.length + counted.length + reviews.length + reviewed.length;
  const done = day.completed.length + counted.filter(hb => dm[hb.id]?.has(k)).length + reviewed.length;
  const occ = L.occurrences(S.all('event'), k, L.addDays(k, 7));
  const S3 = {
    top3: () => <Top3 k={k} tasks={tasks} />,
    agenda: () => occ[k].length ? occ[k].map(e => <EventRow e={e} k={k} />) : <Empty action="Add event" onClick={() => openSheet(() => <EventForm />)}>Nothing scheduled today.</Empty>,
    tasks: () => <div>{late.length > 0 && <div class="sub"><h3 class="late">Overdue</h3>{late.map(t => <TaskRow t={t} />)}</div>}
      {day.pending.length > 0 && <div class="sub"><h3>Still to do</h3>{day.pending.sort(byDue).map(t => <TaskRow t={t} date={false} />)}</div>}
      {day.completed.length > 0 && <div class="sub"><h3>Completed</h3>{day.completed.map(t => <TaskRow t={t} date={false} />)}</div>}
      {!late.length && !day.pending.length && !day.completed.length && <Empty action="Add task" onClick={() => openSheet(() => <TaskForm init={{ due: k }} />)}>Nothing is due today.</Empty>}</div>,
    reviews: () => reviews.length ? reviews.map(s => <ReviewRow s={s} />) : <Empty action="Add study record" onClick={() => openSheet(() => <StudyForm />)}>{reviewed.length ? `You finished ${reviewed.length === 1 ? 'your review' : `all ${reviewed.length} reviews`} for today.` : 'No reviews due. Register what you learn and they appear here.'}</Empty>,
    habits: () => habits.length ? <div class="habits-today">{habits.map(hb => { const on = dm[hb.id]?.has(k), w = L.habitWeek(hb.data, dm[hb.id] || NONE, L.weekStart(k)); return <div class={'row' + (on ? ' done' : '')}><Check on={on} label={hb.data.name} onClick={() => toggleHabit(hb, k)} /><button class="row-main" onClick={() => { location.hash = 'habits'; }}><span>{hb.data.name}</span><small>{w.n} of {w.target} this week</small></button></div>; })}</div> : <Empty>No habits planned for today.</Empty>,
    exams: () => examsAhead().length ? examsAhead().slice(0, 4).map(e => <ExamRow e={e} />) : <Empty action="Add exam" onClick={() => openSheet(() => <ExamForm />)}>No exams registered.</Empty>,
    upcoming: () => { const l = Object.entries(occ).slice(1).flatMap(([d, es]) => es.filter(e => !(e.data.repeat && e.data.category === 'School')).map(e => ({ d, e }))); return l.length ? l.slice(0, 8).map(({ d, e }) => <button class="row plain" onClick={() => openSheet(() => <EventView id={e.id} k={d} />)}><time class="wide">{rel(d)}</time><span class="stripe" style={{ background: color(e.data.category) }} /><span class="row-main"><span>{e.data.title}</span><small>{e.data.allDay ? 'All day' : e.data.start}</small></span></button>) : <Empty>No appointments in the next 7 days.</Empty>; },
    goals: () => goalsActive().length ? goalsActive().map(g => <button class="goal-line" onClick={() => openSheet(() => <GoalForm id={g.id} />)}><span>{g.data.title}</span><b>{L.goalProgress(g.data)}%</b><Bar v={L.goalProgress(g.data)} /></button>) : <Empty action="Add goal" onClick={() => openSheet(() => <GoalForm />)}>No active goals.</Empty>,
  };
  const pct = total ? done / total : 0;
  return <div class="home">
    <header class="cover">
      <div class="cover-date"><strong>{Number(k.slice(8))}</strong><div><h1>{L.fmt(k, { weekday: 'long' })}</h1><p>{L.fmt(k, { month: 'long', year: 'numeric' })}</p></div></div>
      <div class="ribbon" style={{ '--p': pct }} role="img" aria-label={`${done} of ${total} done today`}><span><b>{done}</b> of {total}</span></div>
    </header>
    <div class="home-grid">{st.home.filter(x => S3[x] && !st.hidden.includes(x)).map(x => <Section key={x} id={'s-' + x} title={TITLES[x]}>{S3[x]()}</Section>)}</div>
    <button class="btn quiet" onClick={() => openSheet(() => <Customize />)}>Customize this page</button>
  </div>;
}
function Top3({ k, tasks }) {
  const id = 'top3:' + k, ids = S.get(id)?.data.ids || [];
  const picks = ids.map(x => S.get(x)).filter(Boolean);
  const save = l => S.put('top3', { date: k, ids: l }, id);
  const pick = () => openSheet(() => <PickTop ids={picks.map(p => p.id)} save={save} tasks={tasks} k={k} />);
  return <div class="top3">{[0, 1, 2].map(i => { const t = picks[i]; return t ? <div class={'top' + (t.data.status === 'done' ? ' done' : '')}><i>{i + 1}</i><button class="row-main" onClick={() => openSheet(() => <TaskForm id={t.id} />)}><span>{t.data.title}</span></button><Check on={t.data.status === 'done'} label={`Complete ${t.data.title}`} onClick={() => toggleTask(t)} /></div> : <button class="top blank" onClick={pick}><i>{i + 1}</i><span>Choose a priority</span></button>; })}{picks.length > 0 && <button class="btn small" onClick={pick}>Change priorities</button>}</div>;
}
function PickTop({ ids, save, tasks, k }) {
  const [sel, setSel] = useState(ids), [title, setT] = useState('');
  const open = tasks.filter(t => t.data.status !== 'done' || ids.includes(t.id)).sort(byDue);
  const set = l => { setSel(l); save(l); };
  const add = () => { if (title.trim() && sel.length < 3) { const id = S.put('task', { title: title.trim(), due: k, category: 'Personal', priority: '1', status: 'todo', subtasks: [], source: 'planner', created: k }); set([...sel, id]); setT(''); } };
  const list = [...open, ...sel.map(x => S.get(x)).filter(t => t && !open.some(o => o.id === t.id))];
  return <Sheet title="Choose up to three" onSubmit={() => { add(); closeSheet(); }} action="Done">
    {sel.length < 3 && <div class="li add"><input aria-label="New priority" placeholder="Write a new one" value={title} onInput={e => setT(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /><button type="button" class="btn small" onClick={add}>Add</button></div>}
    {list.map(t => { const on = sel.includes(t.id); return <label class="pick"><input type="checkbox" checked={on} disabled={!on && sel.length >= 3} onChange={() => set(on ? sel.filter(x => x !== t.id) : [...sel, t.id])} /><span>{t.data.title}</span><em>{t.data.due ? rel(t.data.due) : ''}</em></label>; })}
  </Sheet>;
}
function Customize() {
  const s0 = S.settings(); const [o, setO] = useState([...s0.home, ...S.HOME.filter(x => !s0.home.includes(x))]), [hid, setH] = useState(s0.hidden);
  const save = (home, hidden) => { setO(home); setH(hidden); S.setSettings({ home, hidden }); };
  const move = (i, d) => { const l = [...o]; [l[i], l[i + d]] = [l[i + d], l[i]]; save(l, hid); };
  return <Sheet title="Customize this page">{o.map((x, i) => <div class="cust"><label class="switch"><input type="checkbox" checked={!hid.includes(x)} onChange={() => save(o, hid.includes(x) ? hid.filter(y => y !== x) : [...hid, x])} /> {TITLES[x]}</label><button class="btn small" disabled={!i} aria-label={`Move ${TITLES[x]} up`} onClick={() => move(i, -1)}>Up</button><button class="btn small" disabled={i === o.length - 1} aria-label={`Move ${TITLES[x]} down`} onClick={() => move(i, 1)}>Down</button></div>)}</Sheet>;
}

/* ---------- CALENDAR ---------- */
export function Calendar() {
  const [view, setView] = useState('month'), [k, setK] = useState(L.today());
  const now = L.today();
  const span = view === 'month' ? [L.weekStart(L.monthStart(k)), L.addDays(L.weekStart(L.monthEnd(k)), 6)] : view === 'week' ? [L.weekStart(k), L.addDays(L.weekStart(k), 6)] : [k, k];
  const occ = L.occurrences(S.all('event'), ...span);
  const extra = d => ({ tasks: S.all('task').filter(t => t.data.due === d), exams: S.all('exam').filter(e => e.data.date === d), revs: S.all('study').filter(s => { const r = L.nextReview(s.data); return r && r.due === d; }) });
  const step = n => setK(view === 'month' ? L.addMonths(k, n) : L.addDays(k, n * (view === 'week' ? 7 : 1)));
  const title = view === 'month' ? L.fmt(k, { month: 'long', year: 'numeric' }) : view === 'week' ? `${L.fmt(span[0], { day: 'numeric', month: 'short' })} to ${L.fmt(span[1], { day: 'numeric', month: 'short' })}` : L.fmt(k, { weekday: 'long', day: 'numeric', month: 'long' });
  const swipe = useRef(0);
  return <div class="page">
    <div class="page-head"><h1>{title}</h1><div class="nav-arrows"><button class="icon" aria-label="Previous" onClick={() => step(-1)}><Icon n="left" /></button><button class="btn small" onClick={() => setK(now)}>Today</button><button class="icon" aria-label="Next" onClick={() => step(1)}><Icon n="right" /></button></div></div>
    <div class="tools"><Seg label="View" value={view} onChange={setView} options={[['month', 'Month'], ['week', 'Week'], ['day', 'Day']]} /><button class="btn small" onClick={() => openSheet(() => <EventForm timetable init={{ date: k }} />)}>Add a class</button></div>
    <div onTouchStart={e => { swipe.current = e.touches.length === 1 ? e.touches[0].clientX : 0; }} onTouchEnd={e => { const d = e.changedTouches[0].clientX - swipe.current; if (swipe.current > 30 && Math.abs(d) > 90 && view !== 'week') step(d < 0 ? 1 : -1); }}>
      {view === 'month' && <div><div class="month">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => <span class="wd">{d}</span>)}{L.range(...span).map(d => { const x = extra(d), n = occ[d].length + x.tasks.length + x.exams.length; return <button class={'cell' + (d.slice(0, 7) !== k.slice(0, 7) ? ' out' : '') + (d === now ? ' now' : '') + (d === k ? ' sel' : '')} aria-label={`${L.fmt(d, { day: 'numeric', month: 'long' })}, ${n} items`} onClick={() => setK(d)} onDblClick={() => setView('day')}><b>{Number(d.slice(8))}</b><span class="marks">{x.exams.map(() => <i style={{ background: color('Holiday') }} />)}{occ[d].slice(0, 4).map(e => <i style={{ background: color(e.data.category) }} />)}{x.tasks.length > 0 && <i class="ring" />}</span><span class="chips">{x.exams.map(e => <em style={{ '--c': color('Holiday') }}>{e.data.subject} exam</em>)}{occ[d].slice(0, 3).map(e => <em style={{ '--c': color(e.data.category) }}>{e.data.title}</em>)}{n > 3 + x.exams.length && <small>{n - 3 - x.exams.length} more</small>}</span></button>; })}</div><DayList k={k} list={occ[k] || []} x={extra(k)} /></div>}
      {view === 'week' && <div class="week">{L.range(...span).map(d => <div class={'week-day' + (d === now ? ' now' : '')}><button class="week-h" onClick={() => { setK(d); setView('day'); }}><b>{Number(d.slice(8))}</b> {L.fmt(d, { weekday: 'long' })}</button><DayItems k={d} list={occ[d]} x={extra(d)} /></div>)}</div>}
      {view === 'day' && <DayGrid k={k} list={occ[k]} x={extra(k)} />}
    </div>
  </div>;
}
const DayItems = ({ k, list, x, none }) => <div>{x.exams.map(e => <ExamRow e={e} />)}{list.map(e => <EventRow e={e} k={k} />)}{x.tasks.map(t => <TaskRow t={t} date={false} />)}{x.revs.map(s => <ReviewRow s={s} />)}{none && !list.length && !x.tasks.length && !x.exams.length && !x.revs.length && <Empty action="Add event" onClick={() => openSheet(() => <EventForm init={{ date: k }} />)}>Nothing on this day.</Empty>}</div>;
const DayList = ({ k, list, x }) => <Section title={L.fmt(k, { weekday: 'long', day: 'numeric', month: 'long' })} side={<button class="btn small" onClick={() => openSheet(() => <EventForm init={{ date: k }} />)}>Add event</button>}><DayItems k={k} list={list} x={x} none /></Section>;
function DayGrid({ k, list, x }) {
  const ref = useRef(), items = L.layoutDay(list), allDay = list.filter(e => e.data.allDay), H = 56;
  const n = new Date(), nowM = n.getHours() * 60 + n.getMinutes(), at = m => m / 60 * H;
  useEffect(() => { ref.current.scrollTop = at(Math.max(0, (items[0] ? Math.min(items[0].s, 480) : 420) - 30)); }, [k]);
  const add = e => { if (e.target !== e.currentTarget) return; const y = e.clientY - e.currentTarget.getBoundingClientRect().top; const hr = Math.min(23, Math.floor(y / H)); const p = v => String(v).padStart(2, '0'); openSheet(() => <EventForm init={{ date: k, start: p(hr) + ':00', end: hr < 23 ? p(hr + 1) + ':00' : '23:59' }} />); };
  return <div><DayItems k={k} list={allDay} x={x} /><div class="hours" ref={ref}><div class="hours-in" style={{ height: 24 * H + 'px' }}>
    {Array.from({ length: 24 }, (_, i) => <span class="hour" style={{ top: i * H + 'px' }}>{String(i).padStart(2, '0')}:00</span>)}
    <div class="slots" onClick={add}>{items.map(({ e, s, en, col, cols }) => <button class="block" style={{ top: at(s) + 'px', height: Math.max(24, at(en - s) - 2) + 'px', left: `${100 * col / cols}%`, width: `calc(${100 / cols}% - 3px)`, background: color(e.data.category) }} onClick={() => openSheet(() => <EventView id={e.id} k={k} />)}><b>{e.data.title}</b> <span>{e.data.start}{e.data.location && `, ${e.data.location}`}</span></button>)}{k === L.today() && <i class="nowline" style={{ top: at(nowM) + 'px' }} />}</div></div></div>
    <p class="hint">Tap an empty hour to add an event.</p></div>;
}

/* ---------- TASKS ---------- */
export function Tasks() {
  const [view, setView] = useState('day'), [k, setK] = useState(L.today()), [cat, setCat] = useState('');
  const now = L.today(), tasks = S.all('task').filter(t => !cat || t.data.category === cat), d = L.dayTasks(tasks, k, now), open = tasks.filter(t => t.data.status !== 'done').sort(byDue);
  const wk = L.addDays(now, 7);
  const groups = [['Overdue', open.filter(t => L.isOverdue(t, now))], ['Today', open.filter(t => t.data.due === now)], ['Next 7 days', open.filter(t => t.data.due > now && t.data.due <= wk)], ['Later', open.filter(t => t.data.due > wk)], ['No date', open.filter(t => !t.data.due)]].filter(g => g[1].length);
  const doneList = tasks.filter(t => t.data.status === 'done').sort((a, b) => (b.data.doneOn || '').localeCompare(a.data.doneOn || ''));
  const revs = !cat || cat === 'School' ? S.all('study').filter(s => { const r = L.nextReview(s.data); return r && (view === 'day' ? (k === now ? r.due <= k : k > now && r.due === k) : r.due <= wk); }) : [];
  return <div class="page">
    <div class="page-head"><h1>Tasks</h1><button class="btn small" onClick={() => openSheet(() => <TaskForm init={{ due: view === 'day' ? k : '', ...(cat && { category: cat }) }} />)}>Add task</button></div>
    <div class="tools"><Seg label="View" value={view} onChange={setView} options={[['day', 'By day'], ['open', 'All open'], ['done', 'Completed']]} /><Select aria-label="Category" none="All categories" options={CATS} value={cat} onChange={e => setCat(e.currentTarget.value)} /></div>
    {view === 'day' && <div><div class="daynav"><button class="icon" aria-label="Previous day" onClick={() => setK(L.addDays(k, -1))}><Icon n="left" /></button><h2>{k === now ? 'Today’s deliverables' : L.fmt(k, { weekday: 'long', day: 'numeric', month: 'long' })}</h2><button class="icon" aria-label="Next day" onClick={() => setK(L.addDays(k, 1))}><Icon n="right" /></button></div>
      {[['Still to do', d.pending], ['Became overdue', d.overdue], ['Completed', d.completed]].map(([t, l]) => l.length > 0 && <Section title={t} side={<span class="count">{l.length}</span>}>{l.map(x => <TaskRow t={x} date={x.data.due !== k} />)}</Section>)}
      {revs.length > 0 && <Section title="Reviews" side={<span class="count">{revs.length}</span>}>{revs.map(s => <ReviewRow s={s} />)}</Section>}
      {!d.pending.length && !d.overdue.length && !d.completed.length && !revs.length && <Empty>Nothing was due on this day.</Empty>}
      {k !== now && <button class="btn small" onClick={() => setK(now)}>Back to today</button>}</div>}
    {view === 'open' && <div>{groups.map(([t, l]) => <Section title={t} side={<span class="count">{l.length}</span>}>{l.map(x => <TaskRow t={x} />)}</Section>)}{revs.length > 0 && <Section title="Reviews this week">{revs.map(s => <ReviewRow s={s} />)}</Section>}{!groups.length && !revs.length && <Empty action="Add task" onClick={() => openSheet(() => <TaskForm />)}>No open tasks.</Empty>}</div>}
    {view === 'done' && (doneList.length ? <Section title={`${doneList.length} completed`}>{doneList.slice(0, 200).map(t => <TaskRow t={t} />)}</Section> : <Empty>Completed tasks stay here.</Empty>)}
  </div>;
}

/* ---------- STUDY HUB ---------- */
const topicState = e => { const st = S.all('study'); return (e.data.topics || []).map(t => ({ t: t.t, ok: L.topicStudied(e.id, t, st) })); };
export const ExamRow = ({ e }) => { const t = topicState(e), ok = t.filter(x => x.ok).length; return <button class="row plain exam" onClick={() => openSheet(() => <ExamView id={e.id} />)}><strong>{countdown(e.data.date)}</strong><span class="row-main"><span>{e.data.subject} exam</span><small>{L.fmt(e.data.date, { weekday: 'short', day: 'numeric', month: 'short' })}{t.length > 0 && `, ${ok} of ${t.length} topics studied`}</small></span></button>; };
function ExamView({ id }) {
  const e = S.get(id); if (!e) return null;
  const t = topicState(e), rs = S.all('study').filter(s => s.data.examId === id);
  const List = ({ title, l }) => l.length > 0 && <div class="sub"><h3>{title}</h3><ul class="revs">{l.map(x => <li>{x.t}</li>)}</ul></div>;
  return <Sheet title={`${e.data.subject} exam`}><p class="lead">{L.fmt(e.data.date, { weekday: 'long', day: 'numeric', month: 'long' })}{e.data.time && `, ${e.data.time}`}. {countdown(e.data.date)}.</p>
    {t.length > 0 && <Bar v={100 * t.filter(x => x.ok).length / t.length} />}<List title="Needs attention" l={t.filter(x => !x.ok)} /><List title="Studied" l={t.filter(x => x.ok)} />
    {e.data.goals && <div class="sub"><h3>Study goals</h3><p class="pre">{e.data.goals}</p></div>}{e.data.notes && <div class="sub"><h3>Notes</h3><p class="pre">{e.data.notes}</p></div>}
    {rs.length > 0 && <div class="sub"><h3>Reviews</h3>{rs.map(s => <ReviewRow s={s} />)}</div>}
    <div class="actions"><button class="btn" onClick={() => openSheet(() => <StudyForm init={{ subject: e.data.subject, examId: id }} />)}>Add study record</button><button class="btn primary" onClick={() => openSheet(() => <ExamForm id={id} />)}>Edit</button></div></Sheet>;
}
export function Study() {
  const [subj, setSubj] = useState(''), k = L.today();
  const all = S.all('study').sort((a, b) => b.data.date.localeCompare(a.data.date)), list = all.filter(s => !subj || s.data.subject === subj), due = dueReviews();
  const wk = L.weekStart(k), mins = all.filter(s => s.data.date >= wk && s.data.date <= k).reduce((n, s) => n + (Number(s.data.minutes) || 0), 0);
  const past = S.all('exam').filter(e => e.data.date < k).sort((a, b) => b.data.date.localeCompare(a.data.date));
  return <div class="page">
    <div class="page-head"><h1>Study Hub</h1><button class="btn small" onClick={() => openSheet(() => <StudyForm />)}>Add study record</button></div>
    {mins > 0 && <p class="lead">{Math.floor(mins / 60) > 0 && `${Math.floor(mins / 60)} h `}{mins % 60 > 0 && `${mins % 60} min `}studied this week.</p>}
    <div class="two"><div>
      <Section title="Reviews due" side={due.length > 0 && <span class="count">{due.length}</span>}>{due.length ? due.map(s => <ReviewRow s={s} />) : <Empty>No reviews due today.</Empty>}</Section>
      <Section title="Exams" side={<button class="btn small" onClick={() => openSheet(() => <ExamForm />)}>Add exam</button>}>{examsAhead().map(e => <ExamRow e={e} />)}{!examsAhead().length && <Empty>Add an exam to see its countdown and topics.</Empty>}{past.length > 0 && <details><summary>Past exams</summary>{past.map(e => <ExamRow e={e} />)}</details>}</Section></div>
      <Section title="What I learned" side={<Select aria-label="Subject" none="All subjects" options={[...new Set(all.map(s => s.data.subject))].sort()} value={subj} onChange={e => setSubj(e.currentTarget.value)} />}>
        {list.map((s, i) => { const n = L.nextReview(s.data); return [(!i || list[i - 1].data.date !== s.data.date) && <h3 class="date">{rel(s.data.date)}</h3>, <button class="row plain" onClick={() => openSheet(() => <StudyForm id={s.id} />)}><span class="row-main"><span>{s.data.topic}</span><small>{s.data.subject}, {n ? `next review ${relMid(n.due)}` : 'all reviews finished'}</small></span></button>]; })}
        {!list.length && <Empty>Write down one thing you learned today. Reviews are scheduled for you.</Empty>}</Section></div>
  </div>;
}

/* ---------- HABITS ---------- */
export function Habits() {
  const k = L.today(), [m, setM] = useState(L.monthStart(k)), [open, setOpen] = useState(null), dm = doneMap();
  const hs = S.all('habit').sort(byOrder), wk = L.weekStart(k), end = L.monthEnd(m) < k ? L.monthEnd(m) : k;
  const avg = (a, b) => { const r = hs.map(x => L.habitRate(x.data, dm[x.id] || NONE, a, b)).filter(x => x != null); return r.length ? Math.round(100 * r.reduce((x, y) => x + y, 0) / r.length) : null; };
  const w = avg(wk, k), mo = avg(m, end);
  return <div class="page">
    <div class="page-head"><h1>Habits</h1><button class="btn small" onClick={() => openSheet(() => <HabitForm />)}>Add habit</button></div>
    {hs.length > 0 && <p class="lead">{w == null ? 'Tick your first habit to start.' : `${w}% of what you planned so far this week`}{mo != null && w != null && `, ${mo}% in ${L.fmt(m, { month: 'long' })}`}</p>}
    <Section title="This week"><div class="habit-grid"><div class="hrow head"><span />{L.range(wk, L.addDays(wk, 6)).map(d => <span class={d === k ? 'now' : ''}>{L.fmt(d, { weekday: 'narrow' })}<b>{Number(d.slice(8))}</b></span>)}</div>
      {hs.map(x => { const s = dm[x.id] || NONE, r = L.habitWeek(x.data, s, wk); return <div class="hrow"><button class="hname" onClick={() => setOpen(open === x.id ? null : x.id)} aria-expanded={open === x.id}><span>{x.data.name}</span><small>{r.n} of {r.target}{r.n >= r.target && ', done'}</small></button>{L.range(wk, L.addDays(wk, 6)).map(d => <span class="hcell">{d <= k ? <Check on={s.has(d)} label={`${x.data.name}, ${L.fmt(d, { weekday: 'long' })}`} onClick={() => toggleHabit(x, d)} /> : <i class={L.habitOnDay(x.data, d) ? '' : 'off'} />}</span>)}
        {open === x.id && <div class="hdetail"><HabitMonth x={x} s={s} m={m} k={k} /><div class="actions"><button class="btn" onClick={() => openSheet(() => <HabitForm id={x.id} />)}>Edit habit</button></div></div>}</div>; })}
      {!hs.length && <Empty action="Add habit" onClick={() => openSheet(() => <HabitForm />)}>No habits yet.</Empty>}</div><p class="hint">Tap a habit’s name to see its month.</p></Section>
    {hs.length > 0 && <Section title={L.fmt(m, { month: 'long', year: 'numeric' })} side={<div class="nav-arrows"><button class="icon" aria-label="Previous month" onClick={() => setM(L.addMonths(m, -1))}><Icon n="left" /></button><button class="icon" aria-label="Next month" disabled={L.addMonths(m, 1) > k} onClick={() => setM(L.addMonths(m, 1))}><Icon n="right" /></button></div>}>
      {hs.map(x => { const r = L.habitRate(x.data, dm[x.id] || NONE, m, end), n = L.range(m, end).filter(d => dm[x.id]?.has(d)).length; return <div class="hstat"><span>{x.data.name}</span><b>{r == null ? 'Not started' : `${Math.round(r * 100)}%`}</b><Bar v={(r || 0) * 100} /><small>{n} {n === 1 ? 'day' : 'days'}{x.data.amount > 0 && x.data.unit && n > 0 && `, ${S.all('habitlog').filter(l => l.data.habitId === x.id && l.data.date >= m && l.data.date <= end).reduce((a, l) => a + (l.data.amount || 0), 0)} ${x.data.unit}`}</small></div>; })}</Section>}
  </div>;
}
const HabitMonth = ({ x, s, m, k }) => <div class="hmonth" aria-label={L.fmt(m, { month: 'long' })}>{Array.from({ length: (L.dow(m) + 6) % 7 }, () => <i class="pad" />)}{L.range(m, L.monthEnd(m)).map(d => <button disabled={d > k} aria-pressed={s.has(d)} aria-label={L.fmt(d, { day: 'numeric', month: 'long' })} onClick={() => toggleHabit(x, d)}>{Number(d.slice(8))}</button>)}</div>;

/* ---------- GOALS ---------- */
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const f = Math.min(1, 1100 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
    const g = c.getContext('2d'); g.fillStyle = '#fffdf8'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.78);
  } finally { URL.revokeObjectURL(url); }
}
export function Goals() {
  const [tab, setTab] = useState('goals'), [st, setSt] = useState('active');
  const gs = S.all('goal').filter(g => g.data.status === st).sort(byOrder), vis = S.all('vision').sort(byOrder), file = useRef();
  const upload = async e => {
    const files = [...e.currentTarget.files]; e.currentTarget.value = ''; let n = vis.length, bad = 0;
    for (const f of files) try { S.put('vision', { img: await shrink(f), caption: '', order: n++ }); } catch { bad++; }
    toast(bad ? `${bad} ${bad === 1 ? 'file is' : 'files are'} not an image this browser can open` : files.length === 1 ? 'Image added' : 'Images added');
  };
  const move = (i, d) => { const l = [...vis]; [l[i], l[i + d]] = [l[i + d], l[i]]; l.forEach((v, j) => v.data.order !== j && S.patch(v.id, { order: j })); };
  return <div class="page">
    <div class="page-head"><h1>{tab === 'goals' ? 'Goals' : 'Vision board'}</h1>{tab === 'goals' ? <button class="btn small" onClick={() => openSheet(() => <GoalForm />)}>Add goal</button> : <span class="pair"><button class="btn small" onClick={() => file.current.click()}>Add images</button><button class="btn small" onClick={() => openSheet(() => <VisionForm n={vis.length} />)}>Add quote</button></span>}</div>
    <div class="tools"><Seg label="Section" value={tab} onChange={setTab} options={[['goals', 'Goals'], ['vision', 'Vision board']]} />{tab === 'goals' && <Select aria-label="Status" options={[['active', 'Active'], ['done', 'Achieved'], ['archived', 'Archived']]} value={st} onChange={e => setSt(e.currentTarget.value)} />}</div>
    <input ref={file} type="file" accept="image/*" multiple hidden onChange={upload} />
    {tab === 'goals' ? <div class="goals">{gs.map(g => { const p = L.goalProgress(g.data), next = (g.data.milestones || []).filter(x => !x.done).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'))[0], ref = vis.find(v => v.data.goalId === g.id && v.data.img); return <button class="goal" onClick={() => openSheet(() => <GoalForm id={g.id} />)}>{ref && <img src={ref.data.img} alt="" />}<div><small>{g.data.category}</small><h2>{g.data.title}</h2><div class="goal-p"><Bar v={p} /><b>{p}%</b></div><small>{[g.data.deadline && `${countdown(g.data.deadline)}${g.data.deadline > L.today() ? ' left' : ''}`, next && `Next: ${next.t}${next.due ? `, ${rel(next.due)}` : ''}`].filter(Boolean).join('. ') || 'Add a deadline and milestones'}</small></div></button>; })}{!gs.length && <Empty>{{ active: 'No active goals.', done: 'Goals you achieve appear here.', archived: 'No archived goals.' }[st]}</Empty>}</div>
      : <div class="board">{vis.map((v, i) => <figure class={v.data.img ? '' : 'quote'}><button class="fig" onClick={() => openSheet(() => <VisionForm id={v.id} move={move} />)}>{v.data.img ? <img src={v.data.img} alt={v.data.caption || 'Vision board image'} /> : <blockquote>{v.data.quote}</blockquote>}{(v.data.caption || S.get(v.data.goalId)) && <figcaption>{v.data.caption || S.get(v.data.goalId).data.title}</figcaption>}</button></figure>)}{!vis.length && <Empty action="Add images" onClick={() => file.current.click()}>Add photos and quotes that remind you what you are working for.</Empty>}</div>}
  </div>;
}
function VisionForm({ id, n, move }) {
  const { v, bind } = useForm(id ? S.get(id).data : { quote: '', order: n });
  const i = S.all('vision').sort(byOrder).findIndex(x => x.id === id), last = S.all('vision').length - 1;
  const save = () => { if (id) S.patch(id, { quote: v.quote, caption: v.caption, goalId: v.goalId }); else S.put('vision', v); closeSheet(); toast('Vision board saved'); };
  return <Sheet title={v.img ? 'Image' : 'Quote'} onSubmit={save} onDelete={id && (() => del(id, v.img ? 'Image' : 'Quote'))}>
    {v.img ? <img class="preview" src={v.img} alt="" /> : <Field label="Quote"><textarea required autofocus rows="3" {...bind('quote')} /></Field>}
    <Field label={v.img ? 'Caption' : 'Who said it'}><input {...bind('caption')} /></Field>
    <Field label="Goal"><Select none="None" options={S.all('goal').map(g => [g.id, g.data.title])} {...bind('goalId')} /></Field>
    {id && <div class="pair"><button type="button" class="btn small" disabled={i <= 0} onClick={() => move(i, -1)}>Move earlier</button><button type="button" class="btn small" disabled={i >= last} onClick={() => move(i, 1)}>Move later</button></div>}
  </Sheet>;
}

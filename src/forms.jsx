import { h } from 'preact';
import { useState } from 'preact/hooks';
import * as S from './store.js';
import { today, dow, editSeries, deleteSeries, fmt, rateReview, nextReview, search } from './logic.js';
import { Sheet, useForm, Field, Row, Select, Days, Seg, ListEdit, CATS, EVENT_CATS, openSheet, closeSheet, toast, del, rel, relMid, Links } from './ui.jsx';

const goalOpts = () => S.all('goal').filter(g => g.data.status !== 'archived').map(g => [g.id, g.data.title]);
const examOpts = () => S.all('exam').sort((a, b) => a.data.date.localeCompare(b.data.date)).map(e => [e.id, `${e.data.subject}, ${rel(e.data.date)}`]);
export const subjects = () => [...new Set([...S.all('study'), ...S.all('exam'), ...S.all('task')].map(r => r.data.subject).filter(Boolean))].sort();
const Subject = p => <input list="subjects" maxLength="80" {...p} />;

/* ---------- task ---------- */
export function setTask(id, status) {
  const t = S.get(id); if (!t) return;
  S.patch(id, { status, doneOn: status === 'done' ? today() : null });
}
export const toggleTask = t => setTask(t.id, t.data.status === 'done' ? 'todo' : 'done');
export function TaskForm({ id, init }) {
  const { v, up, bind } = useForm(id ? S.get(id).data : { title: '', due: '', category: 'School', priority: '2', status: 'todo', subtasks: [], ...init });
  const save = () => {
    const d = { ...v, title: v.title.trim(), doneOn: v.status === 'done' ? v.doneOn || today() : null };
    if (id) S.patch(id, d); else S.put('task', { ...d, source: 'planner', created: today() });
    closeSheet(); toast('Task saved');
  };
  return <Sheet title={id ? 'Edit task' : 'New task'} onSubmit={save} onDelete={id && (() => del(id, 'Task'))}>
    <Field label="Title"><input required autofocus={!id} maxLength="300" {...bind('title')} /></Field>
    <Row><Field label="Due date"><input type="date" {...bind('due')} /></Field><Field label="Time"><input type="time" {...bind('time')} /></Field></Row>
    <Row><Field label="Category"><Select options={CATS} {...bind('category')} /></Field><Field label="Priority"><Select options={[['1', 'High'], ['2', 'Normal'], ['3', 'Low']]} {...bind('priority')} /></Field></Row>
    <Field label="Status"><Seg label="Status" value={v.status} onChange={status => up({ status })} options={[['todo', 'To do'], ['doing', 'In progress'], ['done', 'Done']]} /></Field>
    <div class="field"><span>Subtasks</span><ListEdit items={v.subtasks || []} onChange={subtasks => up({ subtasks })} placeholder="Add a subtask" /></div>
    <Row><Field label="Subject"><Subject {...bind('subject')} /></Field><Field label="Goal"><Select none="None" options={goalOpts()} {...bind('goalId')} /></Field></Row>
    <Field label="Description"><textarea rows="3" {...bind('desc')} /></Field>
    <Field label="Notes and links"><textarea rows="2" {...bind('notes')} /></Field><Links text={`${v.desc || ''} ${v.notes || ''}`} />
  </Sheet>;
}

/* ---------- event ---------- */
const timeText = e => e.allDay ? 'All day' : [e.start, e.end].filter(Boolean).join(' to ');
const REPEAT = { daily: 'Every day', monthly: 'Every month', yearly: 'Every year' };
const repeatText = e => e.repeat === 'weekly' ? 'Every ' + (e.days?.length ? e.days : [dow(e.date)]).map(d => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ') : REPEAT[e.repeat];
export function EventView({ id, k }) {
  const e = S.get(id)?.data; if (!e) return null;
  const goal = e.goalId && S.get(e.goalId);
  const [mode, setMode] = useState(null);
  const pick = scope => {
    if (mode === 'edit') return openSheet(() => <EventForm id={id} k={k} scope={scope} />);
    const before = e, r = deleteSeries(e, k, scope);
    if (r.remove) return del(id, 'Event');
    S.put('event', r.update, id); closeSheet(); toast('Event deleted', () => { S.put('event', before, id); toast('Event restored'); });
  };
  const start = m => e.repeat ? setMode(m) : m === 'edit' ? openSheet(() => <EventForm id={id} k={k} scope="all" />) : del(id, 'Event');
  return <Sheet title={e.title}>
    <dl class="facts"><dt>When</dt><dd>{fmt(k, { weekday: 'long', day: 'numeric', month: 'long' })}<br />{timeText(e)}</dd>
      {e.repeat && [<dt>Repeats</dt>, <dd>{repeatText(e)}{e.until && `, until ${rel(e.until)}`}</dd>]}
      {e.location && [<dt>Where</dt>, <dd>{e.location}</dd>]}<dt>Category</dt><dd>{e.category}</dd>
      {goal && [<dt>Goal</dt>, <dd>{goal.data.title}</dd>]}{e.desc && [<dt>Details</dt>, <dd class="pre">{e.desc}</dd>]}{e.notes && [<dt>Notes</dt>, <dd class="pre">{e.notes}</dd>]}</dl>
    <Links text={`${e.desc || ''} ${e.notes || ''}`} />
    {mode ? <div class="scope"><p>{mode === 'edit' ? 'What do you want to edit?' : 'What do you want to delete?'}</p>
      <button class="btn" onClick={() => pick('one')}>Only {fmt(k, { weekday: 'short', day: 'numeric', month: 'short' })}</button>
      <button class="btn" onClick={() => pick('after')}>This day and every one after</button>
      <button class="btn" onClick={() => pick('all')}>The whole series</button></div>
      : <div class="actions"><button class="btn danger" onClick={() => start('delete')}>Delete</button><button class="btn primary" onClick={() => start('edit')}>Edit</button></div>}
  </Sheet>;
}
export function EventForm({ id, k, scope = 'all', init, timetable }) {
  const base = id ? S.get(id).data : { title: '', date: today(), start: '', end: '', category: timetable ? 'School' : 'Personal', repeat: timetable ? 'weekly' : '', days: [], ...init };
  const { v, up, bind, check } = useForm(id && base.repeat && scope !== 'all' ? { ...base, date: k, ...(scope === 'one' && { repeat: '' }) } : base);
  const [err, setErr] = useState('');
  const save = again => {
    if (!v.title.trim()) return setErr('Give it a title.');
    if (!v.allDay && !v.start) return setErr('Set a start time, or mark it as all day.');
    if (!v.allDay && v.end && v.end <= v.start) return setErr('The end time must be after the start time.');
    if (v.allDay && !v.repeat && v.endDate && v.endDate < v.date) return setErr('The last day must be on or after the first day.');
    if (v.repeat && v.until && v.until < v.date) return setErr('The repeat must end after it starts.');
    const d = { ...v, title: v.title.trim(), days: v.repeat === 'weekly' ? (v.days?.length ? v.days : [dow(v.date)]) : [], endDate: v.allDay && !v.repeat ? v.endDate : '' };
    if (!id) S.put('event', d);
    else { const r = editSeries(base, k || base.date, scope, d); S.put('event', r.update, id); if (r.create) S.put('event', r.create); }
    toast(timetable ? 'Class saved' : 'Event saved');
    if (again === true) { up({ title: '', location: '' }); setErr(''); } else closeSheet();
  };
  return <Sheet title={timetable ? 'Add a class' : id ? { one: 'Edit this day only', after: 'Edit from this day on', all: 'Edit event' }[scope] : 'New event'} onSubmit={save}>
    <Field label={timetable ? 'Class' : 'Title'}><input autofocus={!id} maxLength="300" {...bind('title')} /></Field>
    {!timetable && <label class="switch"><input type="checkbox" {...check('allDay')} /> All day</label>}
    {!v.allDay && <Row><Field label="Starts"><input type="time" {...bind('start')} /></Field><Field label="Ends"><input type="time" {...bind('end')} /></Field></Row>}
    {timetable && <div class="field"><span>Weekdays</span><Days value={v.days} onChange={days => up({ days })} /></div>}
    {id && base.repeat && scope === 'all' ? <p class="hint">The series still starts on {rel(base.date)}. To change it from a certain day, open that day and choose “This day and every one after”.</p>
      : <Row><Field label={v.repeat ? 'Starts on' : 'Date'}><input type="date" required {...bind('date')} /></Field>{v.allDay && !v.repeat && <Field label="Last day"><input type="date" min={v.date} {...bind('endDate')} /></Field>}{v.repeat && <Field label="Repeats until"><input type="date" {...bind('until')} /></Field>}</Row>}
    {!timetable && <Row>{scope !== 'one' && <Field label="Repeats"><Select none="Never" options={[['daily', 'Every day'], ['weekly', 'Every week'], ['monthly', 'Every month'], ['yearly', 'Every year']]} {...bind('repeat')} /></Field>}<Field label="Category"><Select options={EVENT_CATS} {...bind('category')} /></Field></Row>}
    {!timetable && v.repeat === 'weekly' && <div class="field"><span>Weekdays</span><Days value={v.days || []} onChange={days => up({ days })} /></div>}
    {v.allDay && <label class="switch"><input type="checkbox" {...check('noClasses')} /> No classes: hide the school timetable on these days</label>}
    <Field label={timetable ? 'Room' : 'Location'}><input {...bind('location')} /></Field>
    {!timetable && <Field label="Goal"><Select none="None" options={goalOpts()} {...bind('goalId')} /></Field>}
    <Field label="Details and links"><textarea rows="2" {...bind('desc')} /></Field>
    {err && <p class="err" role="alert">{err}</p>}
    {timetable && <button type="button" class="btn" onClick={() => save(true)}>Save and add another</button>}
  </Sheet>;
}

/* ---------- study, review, exam ---------- */
export function StudyForm({ id, init }) {
  const { v, bind } = useForm(id ? S.get(id).data : { date: today(), subject: '', topic: '', difficulty: 'Medium', minutes: '', ...init });
  const exam = v.examId && S.get(v.examId);
  const save = () => { if (id) S.patch(id, v); else S.newStudy(v); closeSheet(); toast(id ? 'Study record saved' : 'Saved. Reviews are scheduled.'); };
  return <Sheet title={id ? 'Edit study record' : 'What did you learn?'} onSubmit={save} onDelete={id && (() => del(id, 'Study record'))}>
    <Row><Field label="Subject"><Subject required autofocus={!id} {...bind('subject')} /></Field><Field label="Date"><input type="date" required disabled={!!id} {...bind('date')} /></Field></Row>
    <Field label="Topic"><input required maxLength="300" {...bind('topic')} /></Field>
    <Row><Field label="Minutes studied"><input type="number" inputMode="numeric" min="0" max="1440" {...bind('minutes')} /></Field><Field label="Difficulty"><Select options={['Easy', 'Medium', 'Hard']} {...bind('difficulty')} /></Field></Row>
    <Row><Field label="For the exam"><Select none="None" options={examOpts()} {...bind('examId')} /></Field>{exam && exam.data.topics?.length > 0 && <Field label="Exam topic"><Select none="None" options={exam.data.topics.map(t => t.t)} {...bind('examTopic')} /></Field>}</Row>
    <Field label="Description"><textarea rows="2" {...bind('desc')} /></Field>
    <Field label="Notes, links and materials"><textarea rows="4" {...bind('notes')} /></Field><Links text={v.notes} />
    {id && <div class="field"><span>Reviews</span><ul class="revs">{v.reviews.map(r => <li class={r.done ? 'done' : ''}>{rel(r.done || r.due)}<em>{r.done ? { forgot: 'Forgot', hard: 'Hard', good: 'Good', easy: 'Easy' }[r.rating] : r.again ? 'Repeat' : 'Planned'}</em></li>)}</ul></div>}
  </Sheet>;
}
export function ReviewSheet({ id }) {
  const s = S.get(id); if (!s) return null;
  const d = s.data;
  const rate = r => { const next = rateReview(d, r, today()); S.put('study', next, id); closeSheet(); const n = nextReview(next); toast(n ? `Next review: ${rel(n.due)}` : 'All reviews finished', () => S.put('study', d, id)); };
  return <Sheet title={d.topic}>
    <p class="lead">{d.subject}, studied {relMid(d.date)}</p>
    {d.desc && <p class="pre">{d.desc}</p>}{d.notes && <details><summary>Show my notes</summary><p class="pre">{d.notes}</p><Links text={d.notes} /></details>}
    {nextReview(d) ? <div class="scope"><p>How well did you remember it?</p><div class="rate">{[['forgot', 'Forgot', 'again tomorrow'], ['hard', 'Hard', 'sooner'], ['good', 'Good', 'as planned'], ['easy', 'Easy', 'later']].map(([k, t, n]) => <button onClick={() => rate(k)}><b>{t}</b><small>{n}</small></button>)}</div></div> : <p>All reviews finished.</p>}
    <button class="btn" onClick={() => openSheet(() => <StudyForm id={id} />)}>Edit study record</button>
  </Sheet>;
}
export function ExamForm({ id }) {
  const { v, up, bind } = useForm(id ? S.get(id).data : { subject: '', date: '', topics: [] });
  const save = () => { if (id) S.patch(id, v); else S.put('exam', v); closeSheet(); toast('Exam saved'); };
  return <Sheet title={id ? 'Edit exam' : 'New exam'} onSubmit={save} onDelete={id && (() => del(id, 'Exam'))}>
    <Field label="Subject"><Subject required autofocus={!id} {...bind('subject')} /></Field>
    <Row><Field label="Date"><input type="date" required {...bind('date')} /></Field><Field label="Time"><input type="time" {...bind('time')} /></Field></Row>
    <div class="field"><span>Topics</span><ListEdit items={v.topics || []} onChange={topics => up({ topics })} placeholder="Add a topic" /><small>A topic is also marked as studied when you link a study record to it.</small></div>
    <Field label="Study goals"><textarea rows="2" {...bind('goals')} /></Field>
    <Field label="Notes"><textarea rows="3" {...bind('notes')} /></Field>
  </Sheet>;
}

/* ---------- habit, goal ---------- */
export function HabitForm({ id }) {
  const { v, up, bind } = useForm(id ? S.get(id).data : { name: '', freq: 'daily', target: 4, days: [1, 2, 3, 4, 5], order: S.all('habit').length });
  const save = () => {
    const d = { ...v, name: v.name.trim(), target: Math.min(7, Math.max(1, Number(v.target) || 1)), freq: v.freq === 'days' && !v.days.length ? 'daily' : v.freq };
    if (id) S.patch(id, d); else S.put('habit', { ...d, since: today() });
    closeSheet(); toast('Habit saved');
  };
  return <Sheet title={id ? 'Edit habit' : 'New habit'} onSubmit={save} onDelete={id && (() => del(id, 'Habit'))}>
    <Field label="Name"><input required autofocus={!id} maxLength="120" {...bind('name')} /></Field>
    <Field label="How often"><Seg label="How often" value={v.freq} onChange={freq => up({ freq })} options={[['daily', 'Every day'], ['days', 'Some days'], ['weekly', 'Times a week']]} /></Field>
    {v.freq === 'weekly' && <Field label="Times a week"><input type="number" inputMode="numeric" min="1" max="7" {...bind('target')} /></Field>}
    {v.freq === 'days' && <div class="field"><span>Weekdays</span><Days value={v.days || []} onChange={days => up({ days })} /></div>}
    <Row><Field label="Amount each time"><input type="number" inputMode="numeric" min="0" {...bind('amount')} /></Field><Field label="Unit"><input placeholder="pages" {...bind('unit')} /></Field></Row>
  </Sheet>;
}
export function GoalForm({ id }) {
  const { v, up, bind, check } = useForm(id ? S.get(id).data : { title: '', category: '', status: 'active', progress: 0, milestones: [], order: S.all('goal').length });
  const linked = id ? [...S.all('task').filter(t => t.data.goalId === id).map(t => [t.data.title, t.data.status === 'done' ? 'Done' : t.data.due ? rel(t.data.due) : 'Task']), ...S.all('event').filter(e => e.data.goalId === id).map(e => [e.data.title, rel(e.data.date)])] : [];
  const save = () => { const d = { ...v, title: v.title.trim(), progress: Math.min(100, Math.max(0, Number(v.progress) || 0)) }; if (id) S.patch(id, d); else S.put('goal', d); closeSheet(); toast('Goal saved'); };
  return <Sheet title={id ? 'Edit goal' : 'New goal'} onSubmit={save} onDelete={id && (() => del(id, 'Goal'))}>
    <Field label="Goal"><input required autofocus={!id} maxLength="200" {...bind('title')} /></Field>
    <Row><Field label="Category"><input {...bind('category')} /></Field><Field label="Deadline"><input type="date" {...bind('deadline')} /></Field></Row>
    <Field label="Status"><Seg label="Status" value={v.status} onChange={status => up({ status })} options={[['active', 'Active'], ['done', 'Achieved'], ['archived', 'Archived']]} /></Field>
    <div class="field"><span>Monthly and weekly milestones</span><ListEdit dates items={v.milestones || []} onChange={milestones => up({ milestones })} placeholder="Add a milestone" /></div>
    <label class="switch"><input type="checkbox" {...check('auto')} /> Work out progress from milestones</label>
    {!(v.auto && v.milestones?.length) && <Field label={`Progress: ${v.progress || 0}%`}><input type="range" min="0" max="100" step="5" {...bind('progress')} /></Field>}
    <Field label="Description"><textarea rows="2" {...bind('desc')} /></Field>
    <Field label="Notes and links"><textarea rows="3" {...bind('notes')} /></Field><Links text={v.notes} />
    {linked.length > 0 && <div class="field"><span>Linked tasks and events</span><ul class="revs">{linked.map(([t, s]) => <li>{t}<em>{s}</em></li>)}</ul></div>}
  </Sheet>;
}

/* ---------- note on an existing record, search ---------- */
export const nameOf = r => r.data.title || r.data.name || r.data.topic || r.data.quote || (r.type === 'exam' ? `${r.data.subject} exam` : r.data.caption) || 'Untitled';
export const KIND = { task: 'Task', event: 'Event', study: 'Study record', exam: 'Exam', habit: 'Habit', goal: 'Goal', vision: 'Vision board' };
export function openRecord(r) {
  const f = { task: () => <TaskForm id={r.id} />, event: () => <EventView id={r.id} k={r.data.date} />, study: () => <StudyForm id={r.id} />, exam: () => <ExamForm id={r.id} />, habit: () => <HabitForm id={r.id} />, goal: () => <GoalForm id={r.id} /> }[r.type];
  if (f) openSheet(f); else { closeSheet(); location.hash = 'goals'; }
}
const Results = ({ q, onPick, types }) => {
  const hits = search(S.everything().filter(r => types.includes(r.type)), q);
  if (!q.trim()) return null;
  if (!hits.length) return <p class="hint">Nothing matches “{q}”.</p>;
  return <div>{types.map(t => { const l = hits.filter(r => r.type === t); return l.length > 0 && <div class="hits"><h3>{KIND[t]}</h3>{l.slice(0, 30).map(r => <button class="hit" onClick={() => onPick(r)}><span>{nameOf(r)}</span><em>{r.data.due || r.data.date ? rel(r.data.due || r.data.date) : r.data.category || ''}</em></button>)}</div>; })}</div>;
};
export function SearchSheet() {
  const [q, setQ] = useState('');
  return <Sheet title="Search"><input type="search" autofocus aria-label="Search everything" placeholder="Try a subject, a competition, a goal" value={q} onInput={e => setQ(e.currentTarget.value)} /><Results q={q} types={Object.keys(KIND)} onPick={openRecord} /></Sheet>;
}
export function NoteForm() {
  const [q, setQ] = useState(''), [r, setR] = useState(null), [note, setNote] = useState('');
  const save = () => { S.patch(r.id, { notes: [S.get(r.id).data.notes, note.trim()].filter(Boolean).join('\n\n') }); closeSheet(); toast('Note added'); };
  if (!r) return <Sheet title="Add a note to"><input type="search" autofocus aria-label="Find a record" placeholder="Find a task, event, goal, exam or topic" value={q} onInput={e => setQ(e.currentTarget.value)} /><Results q={q} types={['task', 'event', 'study', 'exam', 'goal']} onPick={setR} /></Sheet>;
  return <Sheet key="note" title={nameOf(r)} onSubmit={save} action="Add note"><Field label="Note"><textarea required autofocus rows="5" value={note} onInput={e => setNote(e.currentTarget.value)} /></Field></Sheet>;
}
export function QuickAdd() {
  const go = f => () => openSheet(f);
  return <Sheet title="Add"><div class="quick">
    <button onClick={go(() => <TaskForm init={{ due: today() }} />)}>Task</button><button onClick={go(() => <EventForm />)}>Event</button>
    <button onClick={go(() => <StudyForm />)}>Study record</button><button onClick={go(() => <ExamForm />)}>Exam</button>
    <button onClick={go(() => <HabitForm />)}>Habit</button><button onClick={go(() => <GoalForm />)}>Goal</button>
    <button onClick={go(() => <NoteForm />)}>Note on a record</button></div></Sheet>;
}

// Pure rules: no storage, no screen. Dates are 'YYYY-MM-DD' strings.
const p2 = n => String(n).padStart(2, '0');
export const toKey = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const today = () => toKey(new Date());
const utc = k => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const addDays = (k, n) => new Date(utc(k) + n * 864e5).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const dow = k => new Date(utc(k)).getUTCDay();
export const weekStart = k => addDays(k, -((dow(k) + 6) % 7));
export const range = (a, b) => { const r = []; for (let k = a; k <= b; k = addDays(k, 1)) r.push(k); return r; };
export const monthStart = k => k.slice(0, 8) + '01';
export const addMonths = (k, n) => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10); };
export const monthEnd = k => addDays(addMonths(k, 1), -1);
export const fmt = (k, o) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o }).format(new Date(utc(k)));

/* ---------- calendar ---------- */
export function occursOn(ev, k) {
  if (!ev.repeat) return k >= ev.date && k <= (ev.endDate && ev.endDate > ev.date ? ev.endDate : ev.date);
  if (k < ev.date || (ev.until && k > ev.until) || (ev.exdates || []).includes(k)) return false;
  if (ev.repeat === 'daily') return true;
  if (ev.repeat === 'weekly') return (ev.days?.length ? ev.days : [dow(ev.date)]).includes(dow(k));
  if (ev.repeat === 'monthly') return k.slice(8) === ev.date.slice(8);
  if (ev.repeat === 'yearly') return k.slice(5) === ev.date.slice(5);
  return false;
}
// events: [{id,data}]. Days marked "no classes" hide repeating School events.
export function occurrences(events, from, to) {
  const off = events.filter(e => e.data.noClasses);
  const out = {};
  const at = e => e.data.allDay ? '' : e.data.start || '';
  for (const k of range(from, to)) {
    const free = off.some(e => occursOn(e.data, k));
    out[k] = events.filter(e => occursOn(e.data, k) && !(free && e.data.repeat && e.data.category === 'School'))
      .sort((a, b) => at(a).localeCompare(at(b)));
  }
  return out;
}
// Returns the writes needed: {update, create?}
export function editSeries(ev, k, scope, change) {
  if (!ev.repeat) return { update: { ...ev, ...change } };
  if (scope === 'all') return { update: { ...ev, ...change, date: ev.date } };
  if (scope === 'one') {
    const { repeat, days, until, exdates, ...rest } = ev;
    return { update: { ...ev, exdates: [...(ev.exdates || []), k] }, create: { ...rest, date: k, ...change, repeat: '', movedFrom: k } };
  }
  const next = { ...ev, date: k, ...change, exdates: (ev.exdates || []).filter(x => x >= k) };
  if (k <= ev.date) return { update: next };
  return { update: { ...ev, until: addDays(k, -1), exdates: (ev.exdates || []).filter(x => x < k) }, create: next };
}
export function deleteSeries(ev, k, scope) {
  if (!ev.repeat || scope === 'all' || (scope === 'after' && k <= ev.date)) return { remove: true };
  if (scope === 'one') return { update: { ...ev, exdates: [...(ev.exdates || []), k] } };
  return { update: { ...ev, until: addDays(k, -1) } };
}
const mins = t => { const [h, m] = (t || '0:0').split(':').map(Number); return h * 60 + m; };
export function layoutDay(list) {
  const items = list.filter(e => !e.data.allDay && e.data.start).map(e => {
    const s = mins(e.data.start), en = e.data.end ? mins(e.data.end) : s + 60;
    return { e, s, en: Math.max(en, s + 20) };
  }).sort((a, b) => a.s - b.s || b.en - a.en);
  let group = [], end = -1;
  const close = () => { const n = Math.max(0, ...group.map(g => g.col + 1)); group.forEach(g => { g.cols = n; }); group = []; };
  for (const it of items) {
    if (it.s >= end) { close(); end = -1; }
    const used = group.filter(g => g.en > it.s).map(g => g.col);
    it.col = 0; while (used.includes(it.col)) it.col++;
    group.push(it); end = Math.max(end, it.en);
  }
  close();
  return items;
}

/* ---------- spaced repetition ---------- */
export const INTERVALS = [1, 3, 7, 14, 30, 60];
export const planReviews = (date, intervals = INTERVALS) => intervals.map((n, i) => ({ i, due: addDays(date, n), done: null }));
const EASE = { forgot: 0.5, hard: 0.8, good: 1, easy: 1.3 };
// Rating the next pending review moves every later one.
export function rateReview(study, rating, on) {
  const reviews = study.reviews.map(r => ({ ...r }));
  const at = reviews.findIndex(r => !r.done);
  if (at < 0) return study;
  const before = study.ease || 1;
  const ease = Math.min(2.5, Math.max(0.4, before * EASE[rating]));
  const scale = ease / before;
  let rest = reviews.slice(at + 1);
  let gaps = rest.map((r, j) => Math.max(1, Math.round(Math.max(1, diffDays(reviews[at + j].due, r.due)) * scale)));
  reviews[at].done = on; reviews[at].rating = rating;
  if (rating === 'forgot') { rest = [{ i: reviews[at].i, done: null, again: true }, ...rest]; gaps = [1, ...gaps]; }
  let k = on;
  rest = rest.map((r, j) => { k = addDays(k, gaps[j]); return { ...r, due: k }; });
  return { ...study, ease, reviews: [...reviews.slice(0, at + 1), ...rest] };
}
export const nextReview = s => (s.reviews || []).find(r => !r.done);

/* ---------- tasks ---------- */
export function dayTasks(tasks, k, now) {
  const due = tasks.filter(t => t.data.due === k);
  const open = due.filter(t => t.data.status !== 'done');
  return {
    completed: tasks.filter(t => t.data.status === 'done' && (t.data.due === k || t.data.doneOn === k)),
    pending: k >= now ? open : [], overdue: k < now ? open : [],
  };
}
export const isOverdue = (t, now) => t.data.status !== 'done' && !!t.data.due && t.data.due < now;

/* ---------- habits ---------- */
export const habitWeekTarget = h => h.freq === 'weekly' ? h.target : h.freq === 'days' ? h.days.length : 7;
export const habitOnDay = (h, k) => h.freq !== 'days' || h.days.includes(dow(k));
export const habitWeek = (h, done, wk) => ({ n: range(wk, addDays(wk, 6)).filter(k => done.has(k)).length, target: habitWeekTarget(h) });
// Share of what was planned between two dates, counting only days since the habit began.
export function habitRate(h, done, from, to) {
  const a = h.since && h.since > from ? h.since : from;
  if (a > to) return null;
  const days = range(a, to);
  if (h.freq !== 'weekly') {
    const plan = days.filter(k => habitOnDay(h, k));
    return plan.length ? plan.filter(k => done.has(k)).length / plan.length : null;
  }
  const weeks = {};
  for (const k of days) { const w = weekStart(k); (weeks[w] ||= { d: 0, n: 0 }).d++; if (done.has(k)) weeks[w].n++; }
  let plan = 0, got = 0;
  for (const w of Object.values(weeks)) { const t = h.target * w.d / 7; plan += t; got += Math.min(w.n, t); }
  return plan ? got / plan : null;
}

/* ---------- goals, exams, search ---------- */
export const goalProgress = g => g.status === 'done' ? 100
  : g.auto && g.milestones?.length ? Math.round(100 * g.milestones.filter(m => m.done).length / g.milestones.length)
  : Number(g.progress) || 0;
export const topicStudied = (examId, t, studies) => !!t.done || studies.some(s => s.data.examId === examId && s.data.examTopic === t.t);
const plain = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const text = v => typeof v === 'string' ? (v.startsWith('data:') ? '' : v) : Array.isArray(v) ? v.map(text).join(' ') : v && typeof v === 'object' ? Object.values(v).map(text).join(' ') : '';
export function search(records, q) {
  const words = plain(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return records.filter(r => { const s = plain(text(r.data)); return words.every(w => s.includes(w)); });
}
// Which version wins when a server row meets a local one: the newest edit.
export const keepLocal = (local, row) => !!local && !!local.dirty && local.ts > row.client_ts;

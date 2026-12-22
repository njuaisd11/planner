import { createClient } from '@supabase/supabase-js';
import { today, planReviews, keepLocal } from './logic.js';

/* global __LOCAL__ */
export const LOCAL = __LOCAL__;
const cfg = globalThis.PLANNER_CONFIG || {};
export const configured = LOCAL || !!(cfg.url && cfg.key);
export const sb = !LOCAL && configured ? createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true } }) : null;

const ls = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } },
};
let db = null, uid = null, cursor = 0, records = new Map(), channel = null, leaving = false;
const subs = new Set();
export const status = { sync: 'idle', last: Number(ls.get('planner.last')) || 0, error: '', auth: 'loading', email: '', recovery: false };
export const subscribe = f => { subs.add(f); return () => subs.delete(f); };
let queued = false;
const emit = () => { if (!queued) { queued = true; queueMicrotask(() => { queued = false; subs.forEach(f => f()); }); } };
export const set = o => { Object.assign(status, o); emit(); };

/* ---------- on-device database ---------- */
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function open(user) {
  const o = indexedDB.open('planner-' + user, 1);
  o.onupgradeneeded = () => { o.result.createObjectStore('records', { keyPath: 'id' }); o.result.createObjectStore('meta'); };
  db = await req(o);
  const tx = db.transaction(['records', 'meta']);
  const [rows, c] = await Promise.all([req(tx.objectStore('records').getAll()), req(tx.objectStore('meta').get('cursor'))]);
  records = new Map(rows.map(r => [r.id, r])); cursor = c || 0;
}
function save(list, cur) {
  for (const r of list) records.set(r.id, r);
  emit();
  if (!db) return Promise.resolve();
  return new Promise((ok, no) => {
    const tx = db.transaction(['records', 'meta'], 'readwrite');
    for (const r of list) tx.objectStore('records').put(r);
    if (cur != null) tx.objectStore('meta').put(cur, 'cursor');
    tx.oncomplete = ok;
    tx.onabort = () => { set({ sync: 'error', error: 'This device could not save the change. Free some storage and try again.' }); no(tx.error || new Error('Device storage failed')); };
  });
}

/* ---------- reading and writing ---------- */
export const all = type => [...records.values()].filter(r => r.type === type && !r.deleted);
export const everything = () => [...records.values()].filter(r => !r.deleted);
export const get = id => { const r = records.get(id); return r && !r.deleted ? r : null; };
export const unsynced = () => [...records.values()].filter(r => r.dirty).length;
function write(id, type, data, deleted, ts) {
  const old = records.get(id);
  save([{ id, type, data, deleted, dirty: !LOCAL, ts: ts ?? Math.max(Date.now(), (old?.ts || 0) + 1) }]).catch(() => {});
  soon(); return id;
}
export const put = (type, data, id = crypto.randomUUID()) => write(id, type, data, false);
export const patch = (id, change) => { const r = records.get(id); return write(id, r.type, { ...r.data, ...change }, false); };
export const remove = id => { const r = records.get(id); if (r) write(id, r.type, r.data, true); };
export const restore = id => { const r = records.get(id); if (r) write(id, r.type, r.data, false); };

export const HOME = ['top3', 'agenda', 'tasks', 'reviews', 'habits', 'exams', 'upcoming', 'goals'];
const COLORS = { School: '#1f3357', Olympiads: '#96702a', Debate: '#5a3a2b', Personal: '#7d6b5a', Applications: '#56698a', Other: '#9c8462', Holiday: '#7d3f38' };
export const settings = () => { const s = get('settings')?.data || {}; return { intervals: [1, 3, 7, 14, 30, 60], hidden: [], home: HOME, ...s, colors: { ...COLORS, ...s.colors } }; };
export const setSettings = c => put('settings', { ...(get('settings')?.data || {}), ...c }, 'settings');
export const newStudy = d => put('study', { ...d, ease: 1, reviews: planReviews(d.date, settings().intervals) });

function seed() {
  if (records.has('settings')) return;
  const since = today();
  const H = (name, x) => ({ name, freq: 'daily', target: 7, days: [], since, ...x });
  const G = (title, category) => ({ title, category, status: 'active', progress: 0, auto: false, milestones: [], deadline: '' });
  const habits = [H('Drink 2 liters of water'), H('Exercise', { freq: 'weekly', target: 4 }), H('Daily Prep'), H('Read the news'), H('Read 15 pages', { amount: 15, unit: 'pages' }), H('Skincare')];
  const goals = [G('Top Speaker at Harvard', 'Competitive Debate'), G('Enter Team Brazil', 'International Competition'), G('Save R$10,000', 'Financial Goal'), G('Gold at OBEcon', 'Academic Competition'), G('Ace the First Trimester', 'Academic Performance')];
  // Fixed ids and an old timestamp: two devices starting at once cannot create doubles or overwrite edits.
  const add = (id, type, data) => { if (!records.has(id)) write(id, type, data, false, 1); };
  add('settings', 'settings', { seeded: true });
  habits.forEach((d, i) => add('seed-habit-' + (i + 1), 'habit', { ...d, order: i }));
  goals.forEach((d, i) => add('seed-goal-' + (i + 1), 'goal', { ...d, order: i }));
}

/* ---------- cloud sync ---------- */
let running = null, again = false, timer = 0;
function soon() { if (LOCAL) return; clearTimeout(timer); timer = setTimeout(sync, 600); }
async function pull() {
  for (;;) {
    const { data, error } = await sb.from('records').select('id,type,data,client_ts,deleted,seq').gt('seq', cursor).order('seq').limit(500);
    if (error) throw error;
    if (!data.length) return;
    const take = data.filter(r => !keepLocal(records.get(r.id), r)).map(r => ({ id: r.id, type: r.type, data: r.data, deleted: r.deleted, ts: r.client_ts, dirty: false }));
    cursor = data[data.length - 1].seq;
    await save(take, cursor);
    if (data.length < 500) return;
  }
}
async function push() {
  for (;;) {
    const batch = []; let size = 0;
    for (const r of records.values()) {
      if (!r.dirty) continue;
      const n = JSON.stringify(r.data).length;
      if (batch.length && (size + n > 8e5 || batch.length >= 200)) break;
      batch.push(r); size += n;
    }
    if (!batch.length) return;
    const { error } = await sb.from('records').upsert(batch.map(r => ({ user_id: uid, id: r.id, type: r.type, data: r.data, client_ts: r.ts, deleted: r.deleted })), { onConflict: 'user_id,id' });
    if (error) throw error;
    await save(batch.filter(r => records.get(r.id)?.ts === r.ts).map(r => ({ ...r, dirty: false })));
  }
}
export function sync() {
  if (LOCAL || !uid || status.auth !== 'in') return Promise.resolve();
  if (!navigator.onLine) { set({ sync: 'offline' }); return Promise.resolve(); }
  if (running) { again = true; return running; }
  set({ sync: 'syncing', error: '' });
  running = (async () => {
    try {
      await pull(); seed(); await push(); await pull();
      const now = Date.now(); ls.set('planner.last', now); set({ sync: 'ok', last: now });
    } catch (e) {
      const net = /fetch|network|load failed/i.test(e.message || '');
      set({ sync: net ? 'offline' : 'error', error: net ? '' : e.message || 'Sync failed' });
      clearTimeout(timer); timer = setTimeout(sync, 30000);
    } finally { running = null; if (again) { again = false; soon(); } }
  })();
  return running;
}

/* ---------- account ---------- */
async function enter(user) {
  if (uid !== user.id) {
    await open(user.id); uid = user.id;
    ls.set('planner.user', JSON.stringify({ id: user.id, email: user.email }));
  }
  set({ auth: 'in', email: user.email });
  sync();
  if (!channel) channel = sb.channel('mine').on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: 'user_id=eq.' + uid }, soon).subscribe();
}
export async function boot() {
  if (LOCAL) { try { await open('local'); } catch { db = null; } seed(); set({ auth: 'in', sync: 'ok' }); return; }
  if (!configured) { set({ auth: 'setup' }); return; }
  addEventListener('online', sync);
  addEventListener('offline', () => set({ sync: 'offline' }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
  setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 45000);
  sb.auth.onAuthStateChange((ev, s) => {
    if (ev === 'PASSWORD_RECOVERY') set({ recovery: true });
    if (ev === 'SIGNED_OUT' && !leaving) set({ auth: 'out' });
    if (s?.user && ev !== 'TOKEN_REFRESHED') setTimeout(() => enter(s.user), 0);
  });
  const known = JSON.parse(ls.get('planner.user') || 'null');
  if (known) { await open(known.id); uid = known.id; set({ auth: 'in', email: known.email, sync: navigator.onLine ? 'syncing' : 'offline' }); }
  const { data } = await sb.auth.getSession();
  if (!data.session && (navigator.onLine || !known)) set({ auth: 'out' });
}
// Returns false, and stays signed in, when some changes have not reached the cloud yet.
export async function signOut(force) {
  if (!force) { await sync(); if (unsynced()) return false; }
  leaving = true;
  try { await sb.auth.signOut({ scope: 'local' }); } catch { /* offline: the local session is cleared below */ }
  const name = 'planner-' + uid; db?.close(); db = null;
  await new Promise(ok => { const d = indexedDB.deleteDatabase(name); d.onsuccess = d.onerror = d.onblocked = ok; });
  ls.set('planner.user', null); ls.set('planner.last', null);
  location.hash = ''; location.reload(); return true;
}

/* ---------- backup ---------- */
export const exportAll = () => JSON.stringify({ app: 'planner-2027', version: 1, exportedAt: new Date().toISOString(), records: everything().map(({ id, type, data, ts }) => ({ id, type, data, ts })) }, null, 1);
export function importAll(txt) {
  let f; try { f = JSON.parse(txt); } catch { throw new Error('This file is not a planner backup.'); }
  if (f?.app !== 'planner-2027' || !Array.isArray(f.records)) throw new Error('This file is not a planner backup.');
  let n = 0;
  for (const r of f.records) {
    if (typeof r?.id !== 'string' || typeof r.type !== 'string' || !r.data || typeof r.data !== 'object') continue;
    const mine = records.get(r.id);
    if (mine && !mine.deleted && mine.ts >= r.ts) continue; // newer data on this device stays
    write(r.id, r.type, r.data, false); n++;
  }
  return n;
}

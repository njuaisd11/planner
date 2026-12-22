import { h, render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import * as S from './store.js';
import { INTERVALS } from './logic.js';
import { useStore, ui, openSheet, closeSheet, toast, Icon, Section, Field, Row, Sheet, EVENT_CATS, useForm } from './ui.jsx';
import { QuickAdd, SearchSheet, subjects } from './forms.jsx';
import { Home, Calendar, Tasks, Study, Habits, Goals } from './pages.jsx';

const PAGES = { home: ['Home', Home], calendar: ['Calendar', Calendar], tasks: ['Tasks', Tasks], study: ['Study Hub', Study], habits: ['Habits', Habits], goals: ['Goals', Goals], options: ['Settings', Settings] };
const route = () => { const r = location.hash.replace(/^#\/?/, ''); return PAGES[r] ? r : 'home'; };

function syncText() {
  const s = S.status, n = S.unsynced(), ago = s.last ? new Date(s.last).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  if (S.LOCAL) return 'Preview, saved on this device only';
  const wait = n ? `${n} ${n === 1 ? 'change' : 'changes'} waiting` : '';
  if (s.sync === 'offline') return `Offline. ${wait ? wait + ' to sync' : 'Everything is saved here'}`;
  if (s.sync === 'error') return `Sync problem. ${wait || 'Your data is safe here'}`;
  if (s.sync === 'syncing') return 'Syncing';
  return wait || (ago ? `Synced at ${ago}` : 'Synced');
}
function App() {
  useStore();
  const [, tick] = useState(0), [r, setR] = useState(route());
  useEffect(() => {
    ui.set = () => tick(n => n + 1);
    const f = () => { setR(route()); closeSheet(); scrollTo(0, 0); };
    addEventListener('hashchange', f); return () => removeEventListener('hashchange', f);
  }, []);
  const a = S.status.auth;
  if (a === 'loading') return <div class="gate"><p>Opening your planner</p></div>;
  if (a === 'setup') return <div class="gate"><h1>Planner 2027</h1><p>The database is not connected yet. Fill in config.js with the project URL and publishable key.</p></div>;
  if (S.status.recovery) return <div class="gate"><NewPassword /></div>;
  if (a === 'out') return <Login />;
  const Page = PAGES[r][1], link = k => <a href={'#' + k} aria-current={r === k ? 'page' : undefined}><Icon n={k === 'options' ? 'gear' : k} /><span>{PAGES[k][0]}</span></a>;
  const alarm = S.LOCAL || ['offline', 'error'].includes(S.status.sync);
  return <div class="shell">
    <nav class="rail" aria-label="Sections"><p class="brand">2027</p>{Object.keys(PAGES).map(link)}<button onClick={() => openSheet(() => <SearchSheet />)}><Icon n="search" /><span>Search</span></button><button class="rail-add" onClick={() => openSheet(() => <QuickAdd />)}><Icon n="plus" /><span>Add</span></button><small class={alarm ? 'alarm' : ''} role="status">{syncText()}</small></nav>
    <main>{alarm && <a class="banner" href="#options">{syncText()}</a>}<Page /></main>
    <nav class="tabs" aria-label="Sections">{link('home')}{link('calendar')}<button class="add" aria-label="Add" onClick={() => openSheet(() => <QuickAdd />)}><Icon n="plus" /></button>{link('tasks')}<button onClick={() => openSheet(() => <More link={link} />)} class={['study', 'habits', 'goals', 'options'].includes(r) ? 'on' : ''}><Icon n="more" /><span>More</span></button></nav>
    <datalist id="subjects">{subjects().map(x => <option value={x} />)}</datalist>
    {ui.sheet && <div key={ui.sheet}>{ui.sheet()}</div>}
    {ui.toast && <div class="toast" role="status">{ui.toast.text}{ui.toast.undo && <button onClick={ui.toast.undo}>Undo</button>}</div>}
  </div>;
}
const More = ({ link }) => <Sheet title="More"><div class="more" onClick={e => e.target.closest('a') && closeSheet()}>{['study', 'habits', 'goals', 'options'].map(link)}<button onClick={() => openSheet(() => <SearchSheet />)}><Icon n="search" /><span>Search</span></button></div><p class="hint">{syncText()}</p></Sheet>;

/* ---------- account ---------- */
const clean = m => /invalid login/i.test(m) ? 'That email and password do not match.' : /already registered/i.test(m) ? 'This email already has an account. Sign in instead.' : /not confirmed/i.test(m) ? 'Open the confirmation email first, then sign in.' : /fetch|network|load failed/i.test(m) ? 'No connection to the server. Check the internet and try again.' : /signups? not allowed|disabled/i.test(m) ? 'New accounts are turned off for this planner.' : m;
function Login() {
  const [mode, setMode] = useState('in'), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), { v, bind } = useForm({ email: S.status.email || '', password: '' });
  const go = async e => {
    e.preventDefault(); setErr(''); setMsg(''); setBusy(true);
    const back = location.origin + location.pathname, email = v.email.trim();
    try {
      const { data, error } = mode === 'in' ? await S.sb.auth.signInWithPassword({ email, password: v.password }) : mode === 'up' ? await S.sb.auth.signUp({ email, password: v.password, options: { emailRedirectTo: back } }) : await S.sb.auth.resetPasswordForEmail(email, { redirectTo: back });
      if (error) setErr(clean(error.message)); else if (mode === 'reset') setMsg('Check your email for the link to set a new password.'); else if (mode === 'up' && !data.session) setMsg('Check your email to confirm the account, then sign in.');
    } catch (x) { setErr(clean(x.message)); }
    setBusy(false);
  };
  const T = { in: 'Sign in', up: 'Create account', reset: 'Send reset link' }, to = m => () => { setMode(m); setErr(''); setMsg(''); };
  return <div class="gate"><p class="gate-year">2027</p><form onSubmit={go}><h1>{{ in: 'Welcome back', up: 'Create your account', reset: 'Reset your password' }[mode]}</h1>
    <Field label="Email"><input type="email" required autocomplete="email" {...bind('email')} /></Field>
    {mode !== 'reset' && <Field label="Password" hint={mode === 'up' ? 'At least 8 characters.' : ''}><input type="password" required minLength={mode === 'up' ? 8 : 1} autocomplete={mode === 'up' ? 'new-password' : 'current-password'} {...bind('password')} /></Field>}
    {err && <p class="err" role="alert">{err}</p>}{msg && <p role="status">{msg}</p>}<button class="btn primary" disabled={busy}>{T[mode]}</button></form>
    <p class="gate-links">{mode !== 'in' && <button onClick={to('in')}>Sign in</button>}{mode !== 'up' && <button onClick={to('up')}>Create account</button>}{mode !== 'reset' && <button onClick={to('reset')}>Forgot password</button>}</p></div>;
}
function NewPassword() {
  const [err, setErr] = useState(''), { v, bind } = useForm({ password: '' });
  return <form onSubmit={async e => { e.preventDefault(); const { error } = await S.sb.auth.updateUser({ password: v.password }); if (error) setErr(clean(error.message)); else { S.set({ recovery: false }); toast('Password changed'); } }}><h1>Set a new password</h1><Field label="New password" hint="At least 8 characters."><input type="password" required minLength="8" autocomplete="new-password" {...bind('password')} /></Field>{err && <p class="err" role="alert">{err}</p>}<button class="btn primary">Change password</button></form>;
}

/* ---------- settings ---------- */
function Settings() {
  const s = S.settings(), [iv, setIv] = useState(s.intervals.join(', ')), [err, setErr] = useState('');
  const saveIv = () => { const l = [...new Set(iv.split(/[\s,;]+/).filter(Boolean).map(Number))].sort((a, b) => a - b); if (!l.length || l.some(n => !Number.isInteger(n) || n < 1 || n > 730)) return setErr('Use whole numbers of days from 1 to 730, separated by commas.'); setErr(''); setIv(l.join(', ')); S.setSettings({ intervals: l }); toast('Intervals saved. They apply to new study records.'); };
  const down = () => { const u = URL.createObjectURL(new Blob([S.exportAll()], { type: 'application/json' })), a = document.createElement('a'); a.href = u; a.download = `planner-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
  const up = async e => { const f = e.currentTarget.files[0]; e.currentTarget.value = ''; if (!f) return; try { const n = S.importAll(await f.text()); toast(n ? `${n} records restored` : 'Everything in this backup is already here'); } catch (x) { toast(x.message); } };
  const out = async () => { if (await S.signOut() === false) openSheet(() => <Sheet title="Some changes are not in the cloud yet"><p>Signing out now erases {S.unsynced()} unsynced changes from this device. Connect to the internet and sync first to keep them.</p><div class="actions"><button class="btn danger" onClick={() => S.signOut(true)}>Erase and sign out</button><button class="btn primary" onClick={closeSheet}>Stay signed in</button></div></Sheet>); };
  return <div class="page"><div class="page-head"><h1>Settings</h1></div>
    <Section title="Sync"><p>{syncText()}</p>{S.status.error && <p class="err">{S.status.error}</p>}{!S.LOCAL && <button class="btn" onClick={S.sync}>Sync now</button>}</Section>
    <Section title="Review intervals"><Row><Field label="Days after studying"><input value={iv} inputMode="text" onInput={e => setIv(e.currentTarget.value)} /></Field></Row>{err && <p class="err" role="alert">{err}</p>}<div class="pair"><button class="btn" onClick={saveIv}>Save intervals</button><button class="btn quiet" onClick={() => setIv(INTERVALS.join(', '))}>Use 1, 3, 7, 14, 30, 60</button></div></Section>
    <Section title="Category colors"><div class="colors">{EVENT_CATS.map(c => <label><input type="color" value={s.colors[c]} onChange={e => S.setSettings({ colors: { ...S.settings().colors, [c]: e.currentTarget.value } })} />{c}</label>)}</div></Section>
    {!S.LOCAL && <Section title="Backup"><p>Download everything in the planner as one file, or restore from one. Restoring never replaces newer data.</p><div class="pair"><button class="btn" onClick={down}>Download backup</button><label class="btn">Restore backup<input type="file" accept="application/json,.json" onChange={up} class="sr" /></label></div></Section>}
    {!S.LOCAL && <Section title="Account"><p>{S.status.email}</p><div class="pair"><button class="btn" onClick={() => S.set({ recovery: true })}>Change password</button><button class="btn" onClick={out}>Sign out</button></div><p class="hint">Signing out also removes your data from this device.</p></Section>}
  </div>;
}

render(<App />, document.getElementById('app'));
S.boot().catch(e => { console.error(e); S.set({ auth: S.LOCAL ? 'in' : 'out' }); });
if (!S.LOCAL && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

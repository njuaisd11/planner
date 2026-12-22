// Test stand-in for Supabase: the real schema.sql on a real Postgres, with row-level security, behind the same HTTP calls.
import http from 'node:http'; import { readFileSync, existsSync } from 'node:fs'; import pg from 'pg'; import { randomUUID } from 'node:crypto';
const pool = new pg.Pool({ host: '/tmp/pgs', port: 5499, user: 'postgres', database: 'postgres' }), PORT = 8787, users = new Map(), toks = new Map();
pg.types.setTypeParser(20, Number);
const as = async (uid, f) => { const c = await pool.connect(); try { await c.query('begin'); await c.query(`select set_config('request.jwt.claims',$1,true)`, [JSON.stringify({ sub: uid })]); await c.query(`set local role ${uid ? 'authenticated' : 'anon'}`); const r = await f(c); await c.query('commit'); return r; } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); } };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = u => { const exp = Math.floor(Date.now() / 1000) + 3600, t = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, exp, role: 'authenticated', n: randomUUID() })}.c2ln`; toks.set(t, u); return { access_token: t, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r' + u.id, user: { id: u.id, email: u.email, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' } }; };
const type = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', png: 'image/png', webmanifest: 'application/manifest+json' };
http.createServer(async (q, s) => {
  const u = new URL(q.url, 'http://x'); let body = ''; for await (const c of q) body += c;
  const out = (n, o) => { s.writeHead(n, { 'content-type': 'application/json' }); s.end(o === undefined ? '' : JSON.stringify(o)); };
  try {
    if (u.pathname.startsWith('/auth/v1')) {
      const p = u.pathname.slice(8), j = body ? JSON.parse(body) : {};
      if (p === '/signup') { if (users.has(j.email)) return out(422, { code: 'user_already_exists', msg: 'User already registered' }); const n = { id: randomUUID(), email: j.email, password: j.password }; await pool.query('insert into auth.users(id) values($1)', [n.id]); users.set(j.email, n); return out(200, session(n)); }
      if (p === '/token') { const n = u.searchParams.get('grant_type') === 'password' ? users.get(j.email) : [...users.values()].find(x => 'r' + x.id === j.refresh_token); if (!n || (j.password && j.password !== n.password)) return out(400, { code: 'invalid_credentials', msg: 'Invalid login credentials' }); return out(200, session(n)); }
      return p === '/logout' ? out(204) : out(404, {});
    }
    if (u.pathname === '/rest/v1/records') {
      const id = toks.get((q.headers.authorization || '').slice(7))?.id;
      if (q.method === 'GET') return out(200, await as(id, c => c.query('select id,type,data,client_ts,deleted,seq from public.records where seq>$1 order by seq limit $2', [u.searchParams.get('seq').slice(3), u.searchParams.get('limit')]).then(r => r.rows)));
      await as(id, async c => { for (const r of JSON.parse(body)) await c.query('insert into public.records(user_id,id,type,data,client_ts,deleted) values($1,$2,$3,$4,$5,$6) on conflict(user_id,id) do update set type=excluded.type,data=excluded.data,client_ts=excluded.client_ts,deleted=excluded.deleted', [r.user_id, r.id, r.type, JSON.stringify(r.data), r.client_ts, r.deleted]); });
      return out(201);
    }
    const f = u.pathname === '/' ? 'index.html' : u.pathname.slice(1);
    if (f === 'config.js') { s.writeHead(200, { 'content-type': type.js }); return s.end(`window.PLANNER_CONFIG={url:"http://localhost:${PORT}",key:"test"}`); }
    if (f.includes('..') || !existsSync('docs/' + f)) return out(404, {});
    s.writeHead(200, { 'content-type': type[f.split('.').pop()] || 'text/plain' }); s.end(readFileSync('docs/' + f));
  } catch (e) { out(e.code === '42501' ? 403 : 500, { message: e.message, code: e.code }); }
}).listen(PORT);

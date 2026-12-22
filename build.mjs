// Builds the site into docs/ (what GitHub Pages serves) and a one-file device-only preview into preview/.
import { build } from 'esbuild';
import { readFileSync as read, writeFileSync as write, mkdirSync, cpSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const F = 'node_modules/@fontsource-variable/';
const fonts = [['Bodoni Moda Variable', F + 'bodoni-moda/files/bodoni-moda-latin-opsz-normal.woff2', '400 900', 'bodoni.woff2'], ['Instrument Sans Variable', F + 'instrument-sans/files/instrument-sans-latin-wght-normal.woff2', '400 700', 'instrument.woff2']];
const face = inline => fonts.map(([n, p, w, o]) => `@font-face{font-family:"${n}";font-weight:${w};font-display:swap;src:url(${inline ? 'data:font/woff2;base64,' + read(p).toString('base64') : o}) format("woff2")}`).join('');
const bundle = async local => (await build({ entryPoints: ['src/app.jsx'], bundle: true, minify: true, write: false, format: 'iife', target: 'safari16', jsxFactory: 'h', define: { __LOCAL__: String(local), 'process.env.NODE_ENV': '"production"' } })).outputFiles[0].text;
const css = (await build({ stdin: { contents: read('src/style.css', 'utf8'), loader: 'css' }, minify: true, write: false, target: 'safari16' })).outputFiles[0].text;
const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Planner 2027</title><meta name="theme-color" content="#17243d">`;

mkdirSync('docs', { recursive: true }); mkdirSync('preview', { recursive: true });
const config = existsSync('config.js') ? read('config.js', 'utf8') : 'window.PLANNER_CONFIG = { url: "", key: "" };\n';
const cloud = await bundle(false);
write('docs/app.js', cloud); write('docs/style.css', face(false) + css); write('docs/config.js', config); write('docs/.nojekyll', '');
for (const f of fonts) cpSync(f[1], 'docs/' + f[3]);
for (const f of readdirSync('static')) cpSync('static/' + f, 'docs/' + f);
write('docs/index.html', `<!doctype html><html lang="en"><head>${head}<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'self';img-src 'self' data: blob:;style-src 'self' 'unsafe-inline';connect-src 'self' https://*.supabase.co wss://*.supabase.co;object-src 'none';base-uri 'none';form-action 'self'"><link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-180.png"><link rel="icon" href="icon-192.png"><meta name="apple-mobile-web-app-title" content="2027"><link rel="stylesheet" href="style.css"></head><body><div id="app"></div><script src="config.js"></script><script src="app.js"></script></body></html>`);
const files = ['./', 'app.js', 'style.css', 'config.js', 'bodoni.woff2', 'instrument.woff2', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png'];
const v = createHash('sha256').update(cloud + css + config).digest('hex').slice(0, 10);
write('docs/sw.js', `const C='planner-${v}',F=${JSON.stringify(files)};
addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(f=>new Request(f,{cache:'reload'})))).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('planner-')&&x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
e.respondWith(caches.open(C).then(c=>c.match(e.request.mode==='navigate'?'./':e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)));});
`);
write('preview/index.html', `<!doctype html><html lang="en"><head>${head}<meta name="claude:search" content="Planner 2027, preview version. A personal planner with a daily home page, calendar and weekly timetable, tasks, spaced repetition study hub, exams, habits, goals and a vision board. Navy, ivory and gold editorial look. Data stays in this browser only."><style>${face(true)}${css}</style></head><body><div id="app"></div><script>${(await bundle(true)).replace(/<\/script/gi, '<\\/script')}</script></body></html>`);
console.log('built', v);

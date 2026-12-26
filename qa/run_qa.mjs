#!/usr/bin/env node
// Headless QA for the production build. Run: node /workspace/MOBA/qa/run_qa.mjs
// Uses Chrome DevTools Protocol directly (Node 22+), so no browser automation package is required.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const QA = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(QA, '..');
const DIST = path.join(ROOT, 'dist');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const round = (n, d = 2) => typeof n === 'number' ? Number(n.toFixed(d)) : n;
const SLOTS = ['Q', 'W', 'E', 'R'];

const results = {
  startedAt: new Date().toISOString(),
  checks: {}, modes: {}, screenshots: [], errors: [],
  consoleErrors: [], browserLogErrors: [], consoleWarnings: [], pageErrors: [],
  httpErrors: [], failedRequests: [], glbLoads: [],
};
let phase = 'setup';
function check(name, pass, detail) {
  results.checks[name] = { pass: !!pass, ...(detail === undefined ? {} : { detail }) };
  console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail === undefined ? '' : ' ' + JSON.stringify(detail).slice(0, 500)));
  return !!pass;
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon',
};
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let file = path.resolve(DIST, '.' + decodeURIComponent(url.pathname));
    if (file !== DIST && !file.startsWith(DIST + path.sep)) { res.writeHead(403).end(); return; }
    let st = await fsp.stat(file);
    if (st.isDirectory()) { file = path.join(file, 'index.html'); st = await fsp.stat(file); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store' });
    if (req.method === 'HEAD') res.end();
    else fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
  }
});

let chrome, ws, profile, base;
let networkRequests = new Map();
let seq = 0;
const pending = new Map();
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, 60000);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function ev(fn, ...args) {
  const expression = typeof fn === 'string' ? fn : '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')';
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function waitFor(fn, timeout = 30000, ...args) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try { last = await ev(fn, ...args); if (last) return last; } catch (e) { last = e.message; }
    await sleep(150);
  }
  throw new Error('Timed out waiting for ' + fn.toString().slice(0, 160) + '; last=' + JSON.stringify(last));
}
async function mouse(type, x, y, extra = {}) {
  await send('Input.dispatchMouseEvent', { type, x, y, ...extra });
}
async function clickAt(x, y, button = 'left') {
  await mouse('mouseMoved', x, y);
  await mouse('mousePressed', x, y, { button, buttons: button === 'right' ? 2 : 1, clickCount: 1 });
  await mouse('mouseReleased', x, y, { button, buttons: 0, clickCount: 1 });
}
async function click(selector) {
  const p = await ev(sel => {
    const el = document.querySelector(sel);
    if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    return { x, y, disabled: !!el.disabled, visible: r.width > 0 && r.height > 0, hit: !!hit && (hit === el || el.contains(hit)) };
  }, selector);
  if (!p || p.disabled || !p.visible || !p.hit) throw new Error('Cannot click ' + selector + ' ' + JSON.stringify(p));
  await clickAt(p.x, p.y);
}
async function key(k, type = 'both') {
  const upper = k.toUpperCase();
  const arrows = { ArrowRight: 39, ArrowLeft: 37, ArrowUp: 38, ArrowDown: 40 };
  const code = arrows[k] ? k : 'Key' + upper;
  const name = arrows[k] ? k : k.toLowerCase();
  const vk = arrows[k] || upper.charCodeAt(0);
  if (type !== 'up') await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, windowsVirtualKeyCode: vk, ...(arrows[k] ? {} : { text: name }) });
  if (type !== 'down') await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode: vk });
}
async function frames(n = 2) {
  await ev(n => new Promise(resolve => {
    let i = 0;
    const t = setTimeout(resolve, 5000);
    const f = () => { if (++i >= n) { clearTimeout(t); resolve(); } else requestAnimationFrame(f); };
    requestAnimationFrame(f);
  }), n);
}
async function modelState() {
  return await ev(() => {
    const m = window.__MOBA_MATCH__?.(), e = window.__MOBA_ENGINE__;
    if (!m || !e) return [];
    const units = [
      ...m.champions.map(c => ({ kind: 'champion', c, type: c.championId })),
      ...m.monsters.map(c => ({ kind: 'monster', c, type: c.type })),
      ...m.convoys.map(c => ({ kind: 'convoy', c, type: c.type })),
    ];
    return units.map(({ kind, c, type }) => {
      const root = e.scene.getObjectByName(kind + ':' + c.id);
      let meshes = 0, triangles = 0, textured = 0;
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      if (root) {
        root.updateMatrixWorld(true);
        root.traverseVisible(o => {
          if (!o.isMesh || o.parent?.name === 'hpbar') return;
          meshes++;
          const g = o.geometry;
          triangles += (g?.index ? g.index.count : g?.attributes?.position?.count || 0) / 3;
          for (const mat of (Array.isArray(o.material) ? o.material : [o.material])) if (mat?.map) textured++;
          if (g?.attributes?.position) {
            if (!g.boundingBox) g.computeBoundingBox();
            const bb = g.boundingBox;
            for (let i = 0; i < 8; i++) {
              const v = root.position.clone().set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z);
              v.applyMatrix4(o.matrixWorld);
              [v.x, v.y, v.z].forEach((n, j) => { min[j] = Math.min(min[j], n); max[j] = Math.max(max[j], n); });
            }
          }
        });
      }
      let onScreen = false;
      if (root) {
        const v = root.position.clone(); root.getWorldPosition(v); v.project(e.camera.camera);
        onScreen = root.visible && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z >= -1 && v.z <= 1;
      }
      const url = root?.userData?.modelUrl || null;
      return {
        id: c.id, kind, type, team: c.team, alive: c.alive, url,
        glb: !!url && /\.glb/i.test(url), meshes, triangles: Math.round(triangles), textured, onScreen,
        size: meshes ? max.map((n, j) => +(n - min[j]).toFixed(2)) : null,
        expectedGlb: kind === 'champion' || kind === 'convoy' || (kind === 'monster' && type === 'apex_behemoth'),
      };
    });
  });
}

async function waitForModels() {
  const start = Date.now();
  let state = [], pending = 0;
  while (Date.now() - start < 15000) {
    await frames(1);
    pending = [...networkRequests.values()].filter(q => !q.done && /\.glb(?:[?#]|$)/i.test(q.url)).length;
    state = await modelState();
    if (!pending && state.every(u => !u.expectedGlb || !u.alive || (u.glb && u.meshes > 0))) break;
    await sleep(200);
  }
  await sleep(200);
  await frames(2);
  return { state: await modelState(), pending: [...networkRequests.values()].filter(q => !q.done && /\.glb(?:[?#]|$)/i.test(q.url)).length, waitMs: Date.now() - start };
}

async function screenshot(name) {
  let models = null;
  if (!name.startsWith('01_')) models = await waitForModels();
  await mouse('mouseMoved', 640, 300);
  await frames(2);
  const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  const buf = Buffer.from(r.data, 'base64');
  const file = path.join(QA, name);
  await fsp.writeFile(file, buf);
  const width = buf.readUInt32BE(16), height = buf.readUInt32BE(20);
  results.screenshots.push({ file, width, height, ...(models ? { models: models.state, pendingGlb: models.pending, modelWaitMs: models.waitMs } : {}) });
  check('screenshot ' + name, width === 1280 && height === 720, { width, height });
}

async function launch() {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  profile = await fsp.mkdtemp(path.join(os.tmpdir(), 'moba-qa-'));
  const args = [
    '--headless=new', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist',
    '--enable-unsafe-swiftshader', '--window-size=1280,720', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--no-sandbox',
    '--disable-dev-shm-usage', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', 'about:blank',
  ];
  chrome = spawn('/usr/bin/google-chrome', args, { stdio: 'ignore', detached: true });
  let port;
  for (let i = 0; i < 100; i++) {
    try { port = Number((await fsp.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); if (port) break; } catch {}
    await sleep(100);
  }
  if (!port) throw new Error('Chrome did not start');
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const target = targets.find(t => t.type === 'page');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const requests = networkRequests;
  ws.onmessage = msg => {
    const m = JSON.parse(msg.data);
    if (m.id) {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id); clearTimeout(p.timer);
      if (m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result);
      return;
    }
    const p = m.params || {};
    if (m.method === 'Runtime.consoleAPICalled') {
      const text = (p.args || []).map(a => a.value ?? a.description ?? JSON.stringify(a)).join(' ');
      if (p.type === 'error' || p.type === 'assert') results.consoleErrors.push({ phase, text });
      if (p.type === 'warning') results.consoleWarnings.push({ phase, text });
    } else if (m.method === 'Runtime.exceptionThrown') {
      results.pageErrors.push({ phase, text: p.exceptionDetails.exception?.description || p.exceptionDetails.text });
    } else if (m.method === 'Log.entryAdded' && p.entry.level === 'error') {
      results.browserLogErrors.push({ phase, text: p.entry.text, url: p.entry.url?.replace(base, ''), source: p.entry.source });
    } else if (m.method === 'Network.requestWillBeSent') {
      requests.set(p.requestId, { url: p.request.url, phase });
    } else if (m.method === 'Network.responseReceived') {
      const q = requests.get(p.requestId);
      const url = p.response.url.replace(base, '');
      if (p.response.status >= 400) {
        const item = { phase: q?.phase || phase, status: p.response.status, url };
        results.httpErrors.push(item);
        console.log('HTTP ' + JSON.stringify(item));
      }
      if (/\.glb(?:[?#]|$)/i.test(url)) {
        const item = { phase: q?.phase || phase, status: p.response.status, url, finished: false };
        results.glbLoads.push(item);
        if (q) q.glb = item;
        console.log('GLB ' + JSON.stringify(item));
      }
    } else if (m.method === 'Network.loadingFinished') {
      const q = requests.get(p.requestId);
      if (q) { q.done = true; if (q.glb) { q.glb.finished = true; q.glb.bytes = p.encodedDataLength; } }
    } else if (m.method === 'Network.loadingFailed') {
      const q = requests.get(p.requestId);
      if (q) q.done = true;
      results.failedRequests.push({ phase: q?.phase || phase, url: q?.url.replace(base, ''), error: p.errorText, canceled: !!p.canceled });
    }
  };
  await Promise.all(['Page.enable', 'Runtime.enable', 'Log.enable', 'Network.enable'].map(m => send(m)));
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
}

async function loadSource() {
  const vite = await import(pathToFileURL(path.join(ROOT, 'node_modules/vite/dist/node/index.js')).href);
  const s = await vite.createServer({
    configFile: false, root: ROOT, server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true },
  });
  try {
    const g = await s.ssrLoadModule('/src/game/index.ts');
    const d = await s.ssrLoadModule('/src/data/champions.ts');
    const canonical = d.CHAMPIONS.map(c => ({
      id: c.id, name: c.name, weapon: c.weapon.name, weaponStyle: c.weapon.style,
      abilities: Object.fromEntries(SLOTS.map(k => [k, { name: c.abilities[k].name, kind: c.abilities[k].kind }])),
    }));
    const runtime = g.getChampionCatalog().map(c => ({
      id: c.id, name: c.name, weapon: c.weapon,
      abilities: Object.fromEntries(SLOTS.map(k => [k, c.abilities[k].name])),
    }));
    // Supplemental simulation: every champion casts every ability against a nearby enemy.
    const simulated = [];
    for (const c of canonical) {
      const m = new g.MatchEngine({ mode: '2v2' });
      await m.whenReady();
      m.startMatch({ mode: '2v2', playerChampionId: c.id, playerTeam: 'blue' });
      m.disableBots = true;
      const p = m.getPlayer();
      const enemy = m.champions.find(x => x.team === 'red');
      const casts = {};
      for (const k of SLOTS) {
        try {
          p.x = 0; p.z = 0; p.mana = p.maxMana;
          enemy.x = 1.5; enemy.z = -1.5; enemy.hp = enemy.maxHp = 100000; enemy.alive = true;
          const before = p.cooldowns[k];
          const r = m.castAbility(k, enemy.x, enemy.z, enemy.id);
          for (let i = 0; i < 3; i++) m.update(1 / 30);
          casts[k] = { ok: r.ok, reason: r.reason, before, cooldown: round(p.cooldowns[k]) };
        } catch (e) { casts[k] = { ok: false, reason: String(e) }; }
      }
      simulated.push({ id: c.id, casts });
    }
    return { canonical, runtime, simulated };
  } finally { await s.close(); }
}

async function openGame() {
  await send('Page.navigate', { url: base + '/' });
  await waitFor(() => !!window.__MOBA_ENGINE__ && !!document.querySelector('[data-mode]'));
  await frames(2);
}

async function testRoster(src) {
  phase = 'champion-select';
  await openGame();
  const modes = await ev(() => [...document.querySelectorAll('[data-mode]')].map(b => ({ mode: b.dataset.mode, text: b.innerText.replace(/\s+/g, ' ') })));
  check('mode buttons', modes.map(m => m.mode).join(',') === '2v2,3v3,5v5', modes.map(m => m.mode));
  await screenshot('01_mode_select.png');
  await click('[data-mode="2v2"]');
  await click('[data-action="continue"]');
  await waitFor(() => !!document.querySelector('[data-champion]'));
  const ids = await ev(() => [...document.querySelectorAll('[data-champion]')].map(b => b.dataset.champion));
  const roster = [];
  for (const id of ids) {
    await click('[data-champion="' + id + '"]');
    roster.push(await ev(id => {
      const b = document.querySelector('[data-champion="' + id + '"]');
      const d = document.querySelector('.cr-detail');
      const weapon = d.querySelector('.cr-weapon');
      return {
        id, name: d.querySelector('h2')?.textContent.trim(),
        cardName: b.querySelector('.cr-card-info b')?.textContent.trim(),
        weapon: weapon ? [...weapon.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim() : '',
        selected: b.classList.contains('selected') && b.getAttribute('aria-pressed') === 'true',
        abilities: [...d.querySelectorAll('.cr-detail-ability')].map(a => ({
          key: a.querySelector('em')?.textContent.trim(),
          name: a.querySelector('.cr-ability-heading b')?.textContent.trim(),
          description: a.querySelector('p')?.textContent.trim(),
        })),
      };
    }, id));
  }
  const unique = arr => new Set(arr.map(x => String(x || '').trim().toLowerCase())).size;
  const abilities = roster.flatMap(c => c.abilities.map(a => a.name));
  const counts = {
    champions: roster.length, selected: roster.filter(c => c.selected && c.name === c.cardName).length,
    uniqueNames: unique(roster.map(c => c.name)), uniqueWeapons: unique(roster.map(c => c.weapon)),
    abilities: abilities.length, uniqueAbilities: unique(abilities),
    uniqueWeaponStyles: unique(src.canonical.map(c => c.weaponStyle)),
  };
  const mismatches = [];
  for (const c of roster) {
    const d = src.canonical.find(x => x.id === c.id);
    const r = src.runtime.find(x => x.id === c.id);
    if (!d || !r) { mismatches.push(c.id + ': missing source/runtime data'); continue; }
    if (c.name !== d.name || c.name !== r.name) mismatches.push(c.id + ': name');
    if (c.weapon !== d.weapon || c.weapon !== r.weapon) mismatches.push(c.id + ': weapon UI=' + c.weapon + ' data=' + d.weapon + ' runtime=' + r.weapon);
    SLOTS.forEach((k, i) => {
      if (c.abilities[i]?.key !== k || c.abilities[i]?.name !== d.abilities[k].name || c.abilities[i]?.name !== r.abilities[k])
        mismatches.push(c.id + ': ' + k + ' UI=' + c.abilities[i]?.name + ' data=' + d.abilities[k].name + ' runtime=' + r.abilities[k]);
    });
  }
  results.roster = { counts, champions: roster, mismatches, simulated: src.simulated };
  check('15 champions selectable and unique', counts.champions === 15 && counts.selected === 15 && counts.uniqueNames === 15 &&
    counts.uniqueWeapons === 15 && counts.abilities === 60 && counts.uniqueAbilities === 60 && mismatches.length === 0, { ...counts, mismatches });
  const simCasts = src.simulated.flatMap(c => Object.values(c.casts));
  check('all 15 champions abilities (supplemental simulation)', simCasts.length === 60 && simCasts.every(c => c.ok), {
    successful: simCasts.filter(c => c.ok).length, total: simCasts.length,
    failures: src.simulated.flatMap(c => Object.entries(c.casts).filter(([, v]) => !v.ok).map(([k, v]) => ({ id: c.id, k, ...v }))),
  });
  await click('[data-champion="' + ids[0] + '"]');
  await ev(() => { window.scrollTo(0, 0); document.querySelectorAll('*').forEach(e => { if (e.scrollTop) e.scrollTop = 0; }); });
  results.roster.visibility = await ev(() => [...document.querySelectorAll('[data-champion]')].map(b => {
    const r = b.getBoundingClientRect();
    return { id: b.dataset.champion, fullyVisible: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth };
  }));
  await screenshot('01_champion_select.png');
}

async function focusPlayer() {
  await ev(() => {
    const e = window.__MOBA_ENGINE__, p = window.__MOBA_MATCH__().getPlayer();
    e.camera.focusPosition(p.x, p.z);
    e.camera.setToggleLock(true);
  });
  await frames(2);
}
async function aim(dx = 3, dz = -3) {
  const p = await ev((dx, dz) => {
    const e = window.__MOBA_ENGINE__, p = window.__MOBA_MATCH__().getPlayer();
    const cam = e.camera.camera;
    const candidates = [[dx, dz], [-dx, -dz], [dx, 0], [0, dz], [-dx, dz], [dx, -dz]];
    for (const [a, b] of candidates) {
      const x = p.x + a, z = p.z + b;
      const v = cam.position.clone().set(x, 0, z).project(cam);
      const sx = (v.x + 1) * innerWidth / 2, sy = (1 - v.y) * innerHeight / 2;
      if (sx > 30 && sx < innerWidth - 30 && sy > 30 && sy < innerHeight - 30 && document.elementFromPoint(sx, sy) === e.renderer.canvas)
        return { sx, sy, x, z };
    }
    return null;
  }, dx, dz);
  if (!p) throw new Error('No unobstructed canvas point for aiming');
  await mouse('mouseMoved', p.sx, p.sy);
  return p;
}

async function performanceSample(duration = 2500) {
  return await ev(duration => new Promise(resolve => {
    const e = window.__MOBA_ENGINE__, m = window.__MOBA_MATCH__();
    const r = e.renderer.renderer;
    const start = performance.now(), startGame = m.time, startFrame = r.info.render.frame;
    let last = start;
    const deltas = [], calls = [], triangles = [];
    function tick(now) {
      deltas.push(now - last); last = now;
      calls.push(r.info.render.calls); triangles.push(r.info.render.triangles);
      if (now - start < duration) return requestAnimationFrame(tick);
      const elapsed = now - start;
      const sorted = [...deltas].sort((a, b) => a - b);
      const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
      const gl = r.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      resolve({
        fps: +(1000 * deltas.length / elapsed).toFixed(2),
        renderedFps: +(1000 * (r.info.render.frame - startFrame) / elapsed).toFixed(2),
        averageFrameMs: +(elapsed / deltas.length).toFixed(2),
        p95FrameMs: +sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * .95))].toFixed(2),
        frames: deltas.length, gameSeconds: +(m.time - startGame).toFixed(2), wallSeconds: +(elapsed / 1000).toFixed(2),
        drawCalls: Math.round(avg(calls)), maxDrawCalls: Math.max(...calls), triangles: Math.round(avg(triangles)),
        geometries: r.info.memory.geometries, textures: r.info.memory.textures,
        minions: m.minions.filter(x => x.alive).length,
        webgl2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext,
        contextLost: gl.isContextLost(),
        gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      });
    }
    requestAnimationFrame(t => { last = t; requestAnimationFrame(tick); });
  }), duration);
}

async function startMatch(mode, champion, label = mode) {
  phase = label;
  await openGame();
  await click('[data-mode="' + mode + '"]');
  await click('[data-action="continue"]');
  await click('[data-champion="' + champion + '"]');
  await click('[data-action="start"]');
  await waitFor(mode => {
    const m = window.__MOBA_MATCH__?.();
    return m && m.started && m.mode === mode && m.time > 0 && !!document.querySelector('.cr-minimap-canvas');
  }, 30000, mode);
  await ev(() => {
    const m = window.__MOBA_MATCH__();
    const q = window.__QA__ = { events: [], monsters: {}, convoys: {} };
    const distLane = (p, pts) => {
      let best = Infinity;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.z - a.z - t * dz));
      }
      return best;
    };
    const hud = () => [...document.querySelectorAll('.cr-convoy-row')].map(r => r.innerText.replace(/\s+/g, ' ').trim());
    const record = () => {
      for (const c of m.convoys) {
        if (!q.convoys[c.id]) q.convoys[c.id] = { id: c.id, team: c.team, lane: c.lane, type: c.type, maxHp: c.maxHp, hp: c.hp, alive: c.alive, spawnedAt: m.time, x: c.x, z: c.z };
      }
      for (const mon of m.monsters) {
        let t = q.monsters[mon.id];
        if (!t) {
          const den = m.map.forestDens.find(d => d.id === mon.denId);
          t = q.monsters[mon.id] = { id: mon.id, type: mon.type, denId: mon.denId, spawnedAt: m.time, start: { x: mon.x, z: mon.z }, den: den?.position, maxTravel: 0, minMidDistance: Infinity, trail: [] };
        }
        t.x = mon.x; t.z = mon.z; t.alive = mon.alive; t.state = mon.state;
        t.maxTravel = Math.max(t.maxTravel, Math.hypot(mon.x - t.start.x, mon.z - t.start.z));
        for (const l of m.map.lanes.filter(l => m.map.middleLanes.includes(l.id))) {
          const d = distLane(mon, l.waypoints);
          t.minMidDistance = Math.min(t.minMidDistance, d);
          if (d <= 4.5 && t.reachedMidAt === undefined) { t.reachedMidAt = m.time; t.reachedLane = l.id; }
        }
        if (!t.trail.length || m.time - t.trail[t.trail.length - 1].time >= 2)
          t.trail.push({ time: +m.time.toFixed(2), x: +mon.x.toFixed(2), z: +mon.z.toFixed(2), state: mon.state });
      }
    };
    m.onEvent(e => {
      const target = e.targetId ? m.findEntity(e.targetId) : null;
      const isConvoyDamage = e.type === 'damage' && (e.data?.kind === 'convoy' || e.targetId?.startsWith('convoy-'));
      if (e.type === 'ability_cast' || e.type === 'ability_failed') {
        if (e.sourceId === m.playerId) q.events.push({ ...e });
      } else if (/^(monster_spawned|monster_warning|monster_hunting_convoy|convoy_|match_ended)/.test(e.type) || isConvoyDamage) {
        record();
        const source = e.sourceId ? m.findEntity(e.sourceId) : null;
        const item = { ...e };
        if (isConvoyDamage) {
          item.sourceKind = q.monsters[e.sourceId] ? 'monster' : source?.championId ? 'champion' : e.sourceId?.split('-')[0];
          const c = q.convoys[e.targetId];
          if (c) { c.hp = target ? target.hp : 0; item.hpAfter = c.hp; }
        }
        if (e.type === 'convoy_destroyed' && q.convoys[e.targetId]) {
          q.convoys[e.targetId].hp = 0; q.convoys[e.targetId].alive = false;
          q.convoys[e.targetId].destroyedAt = e.time;
        }
        if (e.type === 'monster_spawned') {
          const mon = m.monsters.find(x => x.id === e.sourceId);
          item.monster = mon ? { id: mon.id, x: mon.x, z: mon.z } : undefined;
        }
        q.events.push(item);
      }
    });
    const original = m.update.bind(m);
    m.update = dt => { original(dt); record(); };
    q.hud = hud;
  });
  await sleep(700);
  await frames(3);
  await waitForModels();
}

async function testMode(mode, champion, index) {
  await startMatch(mode, champion);
  const size = Number(mode[0]), laneCount = mode === '5v5' ? 4 : 3;
  const out = results.modes[mode] = {};
  out.initial = await ev(() => {
    const m = window.__MOBA_MATCH__(), e = window.__MOBA_ENGINE__;
    const arena = e.scene.getObjectByName('Arena_' + m.mode);
    const turretLanes = [...new Set(m.turrets.filter(t => arena?.getObjectByName(t.id)).map(t => t.lane))];
    const visible = sel => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' && !el.closest('[hidden]');
    };
    const champions = m.champions.map(c => {
      const root = e.scene.getObjectByName('champion:' + c.id);
      const colors = {}, geometries = [];
      let meshes = 0, fallback = false;
      root?.traverse(o => {
        if (o.name.startsWith('fallback.')) fallback = true;
        if (!o.isMesh || o.parent?.name === 'hpbar') return;
        meshes++;
        geometries.push(o.geometry?.type);
        for (const mat of (Array.isArray(o.material) ? o.material : [o.material])) {
          if (mat?.color) { const h = '#' + mat.color.getHexString(); colors[h] = (colors[h] || 0) + 1; }
        }
      });
      return { id: c.id, championId: c.championId, team: c.team, isPlayer: c.isPlayer, visible: !!root?.visible, meshes, fallback, colors, geometries };
    });
    return {
      mode: m.mode, player: m.getPlayer().championId,
      lanes: m.map.lanes.map(l => ({ id: l.id, name: l.name, waypoints: l.waypoints })),
      turretLanes, arena: !!arena,
      blue: m.champions.filter(c => c.team === 'blue').length,
      red: m.champions.filter(c => c.team === 'red').length,
      champions,
      hud: {
        visible: visible(".cr-topbar"), minimap: visible('.cr-minimap-canvas'),
        mode: document.querySelector('[data-ref="mode"]')?.textContent,
        hp: document.querySelector('[data-ref="hp-text"]')?.textContent,
        mana: document.querySelector('[data-ref="mana-text"]')?.textContent,
        skills: [...document.querySelectorAll('.cr-skill[data-action]')].filter(b => ['Q', 'W', 'E', 'R'].includes(b.dataset.action)).map(b => b.dataset.action),
      },
    };
  });
  const i = out.initial;
  check(mode + ' lanes and teams', i.mode === mode && i.player === champion && i.lanes.length === laneCount &&
    new Set(i.lanes.map(l => JSON.stringify(l.waypoints))).size === laneCount && i.turretLanes.length === laneCount &&
    i.blue === size && i.red === size && i.arena,
    { lanes: i.lanes.map(l => l.id), renderedTurretLanes: i.turretLanes, blue: i.blue, red: i.red, player: i.player });

  await focusPlayer();
  const before = await ev(() => { const p = window.__MOBA_MATCH__().getPlayer(); return { x: p.x, z: p.z, time: window.__MOBA_MATCH__().time }; });
  const dest = await aim(5, -5);
  await clickAt(dest.sx, dest.sy, 'right');
  const ordered = await ev(() => { const p = window.__MOBA_MATCH__().getPlayer(); return { moveTarget: p.moveTarget, attackTargetId: p.attackTargetId }; });
  const t0 = Date.now();
  let after;
  while (Date.now() - t0 < 10000) {
    await sleep(200);
    after = await ev(() => { const m = window.__MOBA_MATCH__(), p = m.getPlayer(); return { x: p.x, z: p.z, time: m.time }; });
    if (Math.hypot(after.x - before.x, after.z - before.z) > 2.5) break;
  }
  await key('s');
  const distance = Math.hypot(after.x - before.x, after.z - before.z);
  out.movement = { before, destination: dest, ordered, after, distance: round(distance) };
  check(mode + ' right-click movement', !!ordered.moveTarget && distance > 1, { distance: round(distance), moveTarget: ordered.moveTarget });

  out.abilities = {};
  // Cast mobility last so the other abilities are aimed from the same position.
  for (const k of ['Q', 'W', 'R', 'E']) {
    await focusPlayer();
    await aim(3, -3);
    const pre = await ev(k => {
      const m = window.__MOBA_MATCH__(), p = m.getPlayer();
      return { cooldown: p.cooldowns[k], mana: p.mana, count: window.__QA__.events.length };
    }, k);
    await key(k);
    await sleep(250);
    const post = await ev((k, count) => {
      const m = window.__MOBA_MATCH__(), p = m.getPlayer();
      const b = document.querySelector('.cr-skill[data-action="' + k + '"]');
      return {
        cooldown: p.cooldowns[k], mana: p.mana,
        events: window.__QA__.events.slice(count).filter(e => e.slot === k && (e.type === 'ability_cast' || e.type === 'ability_failed')),
        hudCooldown: b?.querySelector('.cr-cooldown-text')?.textContent,
        hudClass: b?.className,
      };
    }, k, pre.count);
    let repeat = null;
    if (post.cooldown > 0) {
      const n = await ev(() => window.__QA__.events.length);
      await key(k);
      repeat = await ev((k, n) => window.__QA__.events.slice(n).filter(e => e.slot === k).map(e => ({ type: e.type, message: e.message })), k, n);
    }
    const pass = pre.cooldown === 0 && post.cooldown > 0 && post.events.some(e => e.type === 'ability_cast') &&
      !!repeat && repeat.some(e => e.type === 'ability_failed' && e.message === 'cooldown') && !repeat.some(e => e.type === 'ability_cast');
    out.abilities[k] = { pass, pre: { cooldown: pre.cooldown, mana: round(pre.mana) }, ...post, repeat };
    check(mode + ' ability ' + k, pass, { cooldown: round(post.cooldown), hudCooldown: post.hudCooldown, events: post.events.map(e => e.type + (e.message ? ':' + e.message : '')), repeat });
  }

  if (mode === '3v3') {
    await focusPlayer();
    const cam0 = await ev(() => { const c = window.__MOBA_ENGINE__.camera; return { x: c.focus.x, z: c.focus.z, zoom: c.zoom, locked: c.locked }; });
    await key('ArrowRight', 'down');
    await sleep(700);
    await key('ArrowRight', 'up');
    const cam1 = await ev(() => { const c = window.__MOBA_ENGINE__.camera; return { x: c.focus.x, z: c.focus.z, zoom: c.zoom, locked: c.locked }; });
    await mouse('mouseMoved', 640, 300);
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 640, y: 300, deltaX: 0, deltaY: 200 });
    await sleep(700);
    const zoom = await ev(() => window.__MOBA_ENGINE__.camera.zoom);
    const mm = await ev(() => { const r = document.querySelector('.cr-minimap-canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    await clickAt(mm.x + mm.w / 2, mm.y + mm.h / 2);
    await frames(2);
    const cam2 = await ev(() => { const c = window.__MOBA_ENGINE__.camera; return { x: c.focus.x, z: c.focus.z, locked: c.locked }; });
    const minimap = await ev(() => {
      const c = document.querySelector('.cr-minimap-canvas');
      let colors = 0, error = null;
      try {
        const ctx = c.getContext('2d');
        const data = ctx.getImageData(0, 0, c.width, c.height).data;
        const set = new Set();
        for (let j = 0; j < data.length; j += 64) set.add((data[j] << 16) | (data[j + 1] << 8) | data[j + 2]);
        colors = set.size;
      } catch (e) { error = String(e); }
      return { width: c.width, height: c.height, sampledColors: colors, error };
    });
    out.camera = { initial: cam0, afterArrow: cam1, afterWheelZoom: zoom, afterMinimap: cam2, minimap };
    check('3v3 camera and minimap', Math.hypot(cam1.x - cam0.x, cam1.z - cam0.z) > .5 && Math.abs(zoom - cam0.zoom) > .01 &&
      Math.hypot(cam2.x, cam2.z) < 5 && minimap.sampledColors > 10, out.camera);
    await ev(() => window.__MOBA_ENGINE__.camera.setZoom(1));
  }
  check(mode + ' HUD', i.hud.visible && i.hud.minimap && i.hud.mode?.includes(mode) && i.hud.skills.length === 4, i.hud);

  // Wait briefly for the first minion wave so screenshots and performance include active units.
  const waitStart = Date.now();
  while (Date.now() - waitStart < 12000) {
    if (await ev(() => window.__MOBA_MATCH__().minions.some(x => x.alive))) break;
    await sleep(300);
  }
  await focusPlayer();
  out.models = (await waitForModels()).state;
  const champs = out.models.filter(u => u.kind === 'champion');
  check(mode + ' real GLB champions', champs.length === size * 2 && champs.every(u => u.glb && u.meshes > 0 && u.textured > 0),
    champs.map(u => ({ type: u.type, url: u.url, triangles: u.triangles, textured: u.textured, size: u.size })));
  out.performance = await performanceSample();
  console.log('PERF ' + mode + ' ' + JSON.stringify(out.performance));
  await screenshot('0' + index + '_mode_' + mode + '.png');

  if (mode === '2v2') {
    // Move the player into open ground so the Nexus does not hide the close-up.
    await ev(() => {
      const m = window.__MOBA_MATCH__(), p = m.getPlayer(), e = window.__MOBA_ENGINE__;
      p.x = -8; p.z = 8; p.moveTarget = null; p.attackTargetId = null;
      e.camera.focusPosition(p.x, p.z);
      e.camera.setZoom(e.camera.minZoom);
    });
    await waitFor(() => { const c = window.__MOBA_ENGINE__.camera; return Math.abs(c.zoom - c.minZoom) < 0.02; }, 10000);
    await ev(() => {
      const p = window.__MOBA_MATCH__().getPlayer();
      window.__MOBA_ENGINE__.camera.focusPosition(p.x, p.z);
    });
    await screenshot('07a_meshy_champion_closeup.png');
    await ev(() => window.__MOBA_ENGINE__.camera.setZoom(1));
  }

  if (mode === '5v5') {
    results.mapEdge = await ev(() => {
      const e = window.__MOBA_ENGINE__, s = e.scene;
      return {
        background: s.background?.getHexString ? '#' + s.background.getHexString() : null,
        fog: s.fog ? { color: '#' + s.fog.color.getHexString(), near: s.fog.near, far: s.fog.far } : null,
        edgeFade: !!s.getObjectByName('engine.arenaEdgeFade'),
      };
    });
    await ev(() => { const c = window.__MOBA_ENGINE__.camera; const b = window.__MOBA_MATCH__().map.bounds; c.focusPosition(b.minX + 2, b.maxZ - 2); c.setZoom(1.8); });
    await sleep(1000);
    await screenshot('06_map_edge.png');
    await ev(() => window.__MOBA_ENGINE__.camera.setZoom(1));
  }
}

async function testSiege() {
  phase = 'convoy-siege';
  // Use a fresh 2v2 match: the smallest map reaches the first siege soonest.
  await startMatch('2v2', 'kaelen', 'convoy-siege');
  phase = 'convoy-siege';
  const s = results.siege = { mode: '2v2', samples: [], accelerated: false };
  const start = Date.now();
  let spawnShot = false, attackShot = false, lastLog = 0;
  while (Date.now() - start < 240000) {
    const st = await ev(() => {
      const m = window.__MOBA_MATCH__(), q = window.__QA__, e = window.__MOBA_ENGINE__;
      const monsters = m.monsters.filter(x => x.alive);
      const convoys = m.convoys.map(c => ({ id: c.id, team: c.team, lane: c.lane, hp: +c.hp.toFixed(2), maxHp: c.maxHp, alive: c.alive, x: +c.x.toFixed(2), z: +c.z.toFixed(2) }));
      const damage = q.events.filter(x => x.type === 'damage' && x.sourceKind === 'monster');
      const destroyed = q.events.filter(x => x.type === 'convoy_destroyed');
      let focus = null;
      if (damage.length) {
        const id = damage[damage.length - 1].targetId;
        const c = m.convoys.find(c => c.id === id && c.alive);
        if (c) focus = { x: c.x, z: c.z };
        else {
          const live = m.convoys.find(c => c.alive && damage.some(d => d.targetId === c.id));
          if (live) focus = { x: live.x, z: live.z };
        }
      }
      if (!focus && monsters.length) {
        const mon = monsters[0];
        focus = { x: mon.x, z: mon.z };
      }
      if (focus) e.camera.focusPosition(focus.x, focus.z);
      const visible = (kind, id) => {
        const o = e.scene.getObjectByName(kind + ':' + id);
        if (!o || !o.visible) return false;
        const v = o.position.clone(); o.getWorldPosition(v); v.project(e.camera.camera);
        return Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z >= -1 && v.z <= 1;
      };
      return {
        time: +m.time.toFixed(2), winner: m.winner, convoys,
        monsters: monsters.length,
        visibleMonsters: monsters.filter(x => visible('monster', x.id)).length,
        visibleConvoys: convoys.filter(c => c.alive && visible('convoy', c.id)).map(c => c.id),
        monsterDamage: damage.length, destroyed,
        hud: q.hud(),
        banner: document.querySelector('[data-ref="banner"]')?.hidden === false ? document.querySelector('[data-ref="banner"]').innerText.replace(/\s+/g, ' ') : '',
      };
    });
    if (st.time - lastLog >= 5 || st.destroyed.length) {
      s.samples.push(st); lastLog = st.time;
      console.log('SIEGE ' + JSON.stringify({ time: st.time, monsters: st.monsters, convoys: st.convoys.map(c => [c.id, c.hp]), damage: st.monsterDamage, hud: st.hud }));
    }
    if (!spawnShot && st.monsters > 0) {
      spawnShot = true;
      await frames(2);
      s.spawnObservation = st;
      await screenshot('05a_monster_spawn.png');
    }
    if (!attackShot && st.monsterDamage > 0 && st.visibleMonsters > 0 && st.visibleConvoys.length > 0) {
      attackShot = true;
      await screenshot('05_convoy_siege.png');
      s.attackScreenshot = st;
      s.attackModels = results.screenshots.at(-1).models;
      const trucks = s.attackModels.filter(u => u.kind === 'convoy');
      check('supply truck real GLB', trucks.length > 0 && trucks.every(u => u.glb && u.url.includes('supply_truck.glb') && u.textured > 0) && trucks.some(u => u.onScreen),
        trucks.map(u => ({ id: u.id, url: u.url, triangles: u.triangles, textured: u.textured, onScreen: u.onScreen, size: u.size })));
      s.performance = await performanceSample(1500);
      console.log('PERF convoy-siege ' + JSON.stringify(s.performance));
    }
    if (st.destroyed.some(d => d.data?.killerKind === 'monster')) {
      await frames(1);
      await sleep(250);
      s.afterDestruction = await ev(() => {
        const m = window.__MOBA_MATCH__(), q = window.__QA__;
        return { time: m.time, hud: q.hud(), convoysDestroyed: { ...m.convoysDestroyed }, banner: document.querySelector('[data-ref="banner"]')?.innerText.replace(/\s+/g, ' ') };
      });
      await screenshot('05b_convoy_destroyed.png');
      break;
    }
    if (st.winner || st.time > 180) break;
    // If software rendering is too slow, advance the same simulation in normal fixed steps.
    // Performance measurements above are always taken without acceleration.
    const wall = (Date.now() - start) / 1000;
    if (wall > 3 && st.time / wall < 0.8) {
      s.accelerated = true;
      await ev(() => {
        const m = window.__MOBA_MATCH__(), q = window.__QA__;
        const beforeDamage = q.events.filter(x => x.type === 'damage' && x.sourceKind === 'monster').length;
        const beforeMonsters = Object.keys(q.monsters).length;
        for (let i = 0; i < 15 && !m.winner; i++) {
          m.update(1 / 30);
          if (q.events.some(x => x.type === 'convoy_destroyed')) break;
          if (!beforeMonsters && Object.keys(q.monsters).length) break;
          if (!beforeDamage && q.events.some(x => x.type === 'damage' && x.sourceKind === 'monster')) break;
        }
      });
      await frames(1);
    } else await sleep(250);
  }
  s.wallSeconds = round((Date.now() - start) / 1000);
  const data = await ev(() => {
    const q = window.__QA__, m = window.__MOBA_MATCH__();
    return { time: m.time, events: q.events, monsters: Object.values(q.monsters), convoys: Object.values(q.convoys), score: m.getSnapshot().score };
  });
  Object.assign(s, data);
  const monsterDamage = s.events.filter(e => e.type === 'damage' && e.sourceKind === 'monster');
  const destroyed = s.events.filter(e => e.type === 'convoy_destroyed' && monsterDamage.some(d => d.targetId === e.targetId));
  const spawnedInJungle = s.monsters.length > 0 && s.monsters.every(m => m.den && Math.hypot(m.start.x - m.den.x, m.start.z - m.den.z) < 6);
  const reached = s.monsters.filter(m => m.reachedMidAt !== undefined);
  check('forest monsters spawn in jungle', spawnedInJungle && (s.spawnObservation?.visibleMonsters || 0) > 0,
    { count: s.monsters.length, firstSpawn: round(s.monsters[0]?.spawnedAt), visible: s.spawnObservation?.visibleMonsters });
  check('forest monsters march to mid lane', reached.length > 0, { reached: reached.length, total: s.monsters.length, first: round(Math.min(...reached.map(m => m.reachedMidAt))) });
  check('forest monsters damage and destroy convoy', monsterDamage.length > 0 && destroyed.length > 0, {
    hits: monsterDamage.length, monsterDamage: round(monsterDamage.reduce((a, e) => a + (e.amount || 0), 0)),
    destroyed: destroyed.map(d => ({ time: round(d.time), target: d.targetId, team: d.team })),
    convoys: s.convoys,
  });
  if (!attackShot) {
    if (fs.existsSync(path.join(QA, '05a_monster_spawn.png'))) await fsp.copyFile(path.join(QA, '05a_monster_spawn.png'), path.join(QA, '05_convoy_siege.png'));
    else await screenshot('05_convoy_siege.png');
  }
}

async function testBehemoth() {
  phase = 'apex-behemoth';
  // The apex behemoth naturally spawns at 180 seconds. Use 5v5, which tends to last longer.
  await startMatch('5v5', 'kaelen', 'apex-behemoth');
  phase = 'apex-behemoth';
  const b = results.behemoth = {};
  b.spawn = await ev(() => {
    const m = window.__MOBA_MATCH__();
    for (let i = 0; i < 30 * 185 && !m.winner; i++) {
      m.update(1 / 30);
      const boss = m.monsters.find(x => x.type === 'apex_behemoth' && x.alive);
      if (boss) return { time: m.time, id: boss.id, x: boss.x, z: boss.z, winner: m.winner };
    }
    return { time: m.time, winner: m.winner };
  });
  if (!b.spawn.id) {
    check('apex behemoth real GLB', false, b.spawn);
    return;
  }
  await frames(2);
  await ev(() => {
    const m = window.__MOBA_MATCH__(), e = window.__MOBA_ENGINE__;
    const boss = m.monsters.find(x => x.type === 'apex_behemoth');
    if (boss) e.camera.focusPosition(boss.x, boss.z);
    e.camera.setZoom(e.camera.minZoom);
  });
  b.models = (await waitForModels()).state.filter(u => u.kind === 'monster' || u.kind === 'convoy');
  const boss = b.models.find(u => u.type === 'apex_behemoth');
  check('apex behemoth real GLB', !!boss && boss.glb && boss.url.includes('apex_behemoth.glb') && boss.textured > 0 && boss.onScreen, boss);
  await screenshot('08_apex_behemoth.png');

  // Continue until the behemoth attacks a truck, or 60 more game seconds pass.
  b.combat = await ev(id => {
    const m = window.__MOBA_MATCH__(), q = window.__QA__;
    let hit = false;
    for (let i = 0; i < 30 * 60 && !m.winner; i++) {
      m.update(1 / 30);
      const hits = q.events.filter(e => e.type === 'damage' && e.sourceId === id && e.targetId?.startsWith('convoy-'));
      if (hits.length) { hit = true; break; }
    }
    const boss = m.monsters.find(x => x.id === id);
    const hits = q.events.filter(e => e.type === 'damage' && e.sourceId === id && e.targetId?.startsWith('convoy-'));
    const target = hits.length ? m.convoys.find(c => c.id === hits[0].targetId) : null;
    if (boss) {
      const c = window.__MOBA_ENGINE__.camera;
      c.focusPosition(target ? (boss.x + target.x) / 2 : boss.x, target ? (boss.z + target.z) / 2 : boss.z);
      c.setZoom(target ? 0.85 : c.minZoom);
    }
    return { time: m.time, hit, hits, winner: m.winner };
  }, b.spawn.id);
  await sleep(1200);
  await screenshot('07_meshy_closeup.png');
  b.after = await ev(id => {
    const m = window.__MOBA_MATCH__(), q = window.__QA__;
    for (let i = 0; i < 30 * 30 && !m.winner; i++) {
      const hits = q.events.filter(e => e.type === 'damage' && e.sourceId === id && e.targetId?.startsWith('convoy-'));
      if (q.events.some(e => e.type === 'convoy_destroyed' && e.time >= 180 && hits.some(h => h.targetId === e.targetId))) break;
      m.update(1 / 30);
    }
    const hits = q.events.filter(e => e.type === 'damage' && e.sourceId === id && e.targetId?.startsWith('convoy-'));
    return {
      time: m.time, winner: m.winner, hits: hits.length,
      damage: hits.reduce((a, e) => a + e.amount, 0),
      destroyed: q.events.filter(e => e.type === 'convoy_destroyed' && e.time >= 180),
      lastHits: hits.slice(-3),
    };
  }, b.spawn.id);
  check('apex behemoth attacks convoy', b.after.hits > 0, { time: round(b.after.time), hits: b.after.hits, damage: round(b.after.damage), destroyed: b.after.destroyed });
}

async function testAllModels() {
  phase = 'all-models';
  // Load any remaining registered champions through the production browser loader.
  const ids = JSON.parse(await fsp.readFile(path.join(DIST, 'assets/models/manifest.json'), 'utf8')).models.map(m => m.id);
  results.allModels = await ev(async ids => {
    const loader = window.__MOBA_ENGINE__.models;
    const out = [];
    for (const id of ids) {
      const loaded = await loader.load(id, { kind: id === 'apex_behemoth' ? 'jungle' : id === 'supply_truck' ? 'prop' : 'champion', team: 'blue' });
      let meshes = 0, textured = 0;
      loaded.root.traverse(o => {
        if (!o.isMesh) return;
        meshes++;
        for (const mat of (Array.isArray(o.material) ? o.material : [o.material])) if (mat?.map) textured++;
      });
      out.push({ id, source: loaded.source, url: loaded.url, meshes, textured });
    }
    return out;
  }, ids);
  check('all 17 registered models load', results.allModels.length === 17 && results.allModels.every(m => m.source === 'glb' && m.meshes > 0 && m.textured > 0),
    { total: results.allModels.length, loaded: results.allModels.filter(m => m.source === 'glb').length });
}

async function cleanup() {
  try { if (ws && ws.readyState === WebSocket.OPEN) { await Promise.race([send('Browser.close'), sleep(1000)]); } } catch {}
  try { ws?.close(); } catch {}
  if (chrome && chrome.exitCode === null) {
    await sleep(300);
    try { process.kill(-chrome.pid, 'SIGTERM'); } catch {}
    await sleep(300);
    try { process.kill(-chrome.pid, 'SIGKILL'); } catch {}
  }
  server.closeAllConnections?.();
  if (server.listening) await new Promise(r => server.close(r));
  if (profile) await fsp.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  for (const p of pending.values()) clearTimeout(p.timer);
  pending.clear();
}

let interrupted = false;
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => {
  if (interrupted) return;
  interrupted = true;
  await cleanup();
  process.exit(1);
});

try {
  const src = await loadSource();
  await launch();
  const steps = [
    ['roster', () => testRoster(src)],
    ['2v2', () => testMode('2v2', 'kaelen', 2)],
    ['3v3', () => testMode('3v3', 'sera', 3)],
    ['5v5', () => testMode('5v5', 'jettrix', 4)],
    ['siege', () => testSiege()],
    ['apex-behemoth', () => testBehemoth()],
    ['all-models', () => testAllModels()],
  ];
  for (const [name, fn] of steps) {
    try { await fn(); }
    catch (e) {
      results.errors.push({ step: name, error: e.stack || String(e) });
      check(name + ' completed', false, String(e));
      console.error(e);
    }
  }
} catch (e) {
  results.errors.push({ step: 'setup', error: e.stack || String(e) });
  console.error(e);
} finally {
  await cleanup();
  results.finishedAt = new Date().toISOString();
  const probes = results.httpErrors.filter(e => /\.(glb|gltf)$/i.test(e.url));
  results.summary = {
    consoleErrors: results.consoleErrors.length,
    browserLogErrors: results.browserLogErrors.length,
    pageErrors: results.pageErrors.length,
    httpErrors: results.httpErrors.length,
    notFound: results.httpErrors.filter(e => e.status === 404).length,
    modelProbe404: probes.filter(e => e.status === 404).length,
    otherHttpErrors: results.httpErrors.length - probes.length,
    failedRequests: results.failedRequests.length,
    canceledRequests: results.failedRequests.filter(e => e.canceled).length,
  };
  results.summary.glb200 = results.glbLoads.filter(e => e.status === 200).length;
  results.summary.glb200Completed = results.glbLoads.filter(e => e.status === 200 && e.finished).length;
  results.summary.uniqueGlb200 = new Set(results.glbLoads.filter(e => e.status === 200).map(e => e.url)).size;
  results.byPhase = {};
  for (const ph of new Set(['champion-select', '2v2', '3v3', '5v5', 'convoy-siege', 'apex-behemoth', 'all-models', ...results.glbLoads.map(e => e.phase)])) {
    results.byPhase[ph] = {
      consoleErrors: results.consoleErrors.filter(e => e.phase === ph).length,
      pageErrors: results.pageErrors.filter(e => e.phase === ph).length,
      browserLogErrors: results.browserLogErrors.filter(e => e.phase === ph).length,
      notFound: results.httpErrors.filter(e => e.phase === ph && e.status === 404).length,
      glb200: results.glbLoads.filter(e => e.phase === ph && e.status === 200).length,
      glbFiles: results.glbLoads.filter(e => e.phase === ph && e.status === 200).map(e => e.url),
    };
  }
  console.log('BY PHASE ' + JSON.stringify(results.byPhase));
  check('zero console and page errors', results.consoleErrors.length === 0 && results.pageErrors.length === 0, results.summary);
  check('zero HTTP and network errors', results.httpErrors.length === 0 && results.failedRequests.filter(e => !e.canceled).length === 0, results.summary);
  await fsp.writeFile(path.join(QA, 'qa_results.json'), JSON.stringify(results, null, 2));
  console.log('SUMMARY ' + JSON.stringify(results.summary));
  if (results.errors.length || Object.values(results.checks).some(c => !c.pass)) process.exitCode = 1;
}

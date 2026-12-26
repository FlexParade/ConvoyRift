#!/usr/bin/env node
// Feature wave QA for the production build. Run: node /workspace/MOBA/qa/run_feature_wave_qa.mjs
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


const NEW_MODELS = ['lane_minion', 'lane_elite', 'forest_stalker', 'forest_golem', 'forest_shaman'];
async function openGame() {
  await send('Page.navigate', { url: base + '/' });
  await waitFor(() => !!window.__MOBA_ENGINE__ && !!document.querySelector('[data-mode]'));
  await frames(2);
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


async function digit(n) {
  const p = { key: String(n), code: 'Digit' + n, windowsVirtualKeyCode: 48 + n };
  await send('Input.dispatchKeyEvent', { type: 'keyDown', ...p, text: String(n) });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...p });
}
async function pause(value) {
  await ev(value => { window.__FW__.paused = value; }, value);
}
async function begin(label) {
  await startMatch('3v3', 'kaelen', label);
  await ev(() => {
    const m = window.__MOBA_MATCH__();
    const original = m.update.bind(m);
    const fw = window.__FW__ = { paused: false, waves: [], purchases: [], used: [] };
    m.onEvent(e => {
      if (e.type === 'minion_wave_spawned') fw.waves.push({ time: e.time, wave: e.amount });
      if (e.type === 'item_purchased') fw.purchases.push({ time: e.time, sourceId: e.sourceId, amount: e.amount, itemId: e.data?.itemId });
      if (e.type === 'consumable_used') fw.used.push({ time: e.time, sourceId: e.sourceId, itemId: e.data?.itemId, remaining: e.data?.remaining });
    });
    m.update = dt => { if (!fw.paused) original(dt); };
    fw.advance = seconds => {
      for (let i = 0; i < Math.round(seconds * 30) && !m.winner; i++) original(1 / 30);
    };
    fw.advanceUntil = (seconds) => {
      while (m.time < seconds && !m.winner) original(1 / 30);
    };
    m.disableBots = true;
  });
}
async function settle() {
  await frames(3);
  await sleep(350);
  await frames(2);
}
async function setCamera(x, z, zoom) {
  await ev((x, z, zoom) => {
    const c = window.__MOBA_ENGINE__.camera;
    c.focusPosition(x, z);
    c.setZoom(zoom);
    c.zoomLevel = c.targetZoom;
    c.update(0);
  }, x, z, zoom);
  await settle();
}

async function testManifest() {
  const manifest = JSON.parse(await fsp.readFile(path.join(ROOT, 'assets/models/manifest.json'), 'utf8'));
  const built = JSON.parse(await fsp.readFile(path.join(DIST, 'assets/models/manifest.json'), 'utf8'));
  const entries = manifest.models.map(m => ({
    id: m.id, path: m.path, valid: m.valid,
    sourceExists: fs.existsSync(path.join(ROOT, m.path)),
    distExists: fs.existsSync(path.join(DIST, m.path)),
    inDistManifest: built.models.some(b => b.id === m.id && b.path === m.path),
  }));
  results.manifest = { count: entries.length, unique: new Set(entries.map(e => e.id)).size, summary: manifest.summary, entries };
  check('manifest declares 22 Meshy models', entries.length === 22 && results.manifest.unique === 22 &&
    entries.every(e => e.valid !== false && e.sourceExists && e.distExists && e.inDistManifest) &&
    NEW_MODELS.every(id => entries.some(e => e.id === id)),
    { count: entries.length, unique: results.manifest.unique });
}

async function shopState() {
  return await ev(() => {
    const m = window.__MOBA_MATCH__(), p = m.getPlayer();
    const shown = el => {
      if (!el || el.closest('[hidden]')) return false;
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0;
    };
    const rect = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    const shop = document.querySelector('.cr-shop');
    return {
      gold: p.gold, hp: p.hp, maxHp: p.maxHp, mana: p.mana, ad: p.ad, moveSpeed: p.moveSpeed,
      inventory: p.inventory.map(s => ({ ...s })),
      activePotionEffects: JSON.parse(JSON.stringify(p.activePotionEffects || [])),
      hudGold: document.querySelector('[data-ref="gold"]')?.textContent,
      shopOpen: shown(shop),
      cards: [...document.querySelectorAll('.cr-shop-card')].map(c => ({
        name: c.querySelector('.cr-shop-name')?.textContent.trim(),
        id: c.querySelector('[data-buy]')?.dataset.buy,
        disabled: c.querySelector('[data-buy]')?.disabled,
        text: c.innerText.replace(/\s+/g, ' ').trim(),
        visible: shown(c), rect: rect(c),
      })),
      slots: [...document.querySelectorAll('[data-item-slot]')].map(el => ({
        index: Number(el.dataset.itemSlot), visible: shown(el), className: el.className,
        text: el.innerText.replace(/\s+/g, ' ').trim(), title: el.title,
        aria: el.getAttribute('aria-label'), icon: el.querySelector('.cr-item-icon')?.innerHTML,
        rect: rect(el),
      })),
      purchases: window.__FW__.purchases.filter(e => e.sourceId === p.id),
      used: window.__FW__.used.filter(e => e.sourceId === p.id),
    };
  });
}

async function testShop() {
  await begin('shop');
  await pause(true);
  const initial = await shopState();
  await key('p');
  await settle();
  const opened = await shopState();
  check('P opens shop with items and potions', opened.shopOpen && opened.cards.length === 10 &&
    opened.cards.some(c => c.id === 'health_potion') && opened.cards.some(c => c.id === 'mana_potion'),
    { open: opened.shopOpen, cards: opened.cards.map(c => c.name), startingGold: initial.gold });

  // Starting gold is below the price of every permanent item.
  await ev(() => { const m = window.__MOBA_MATCH__(); m.getPlayer().gold = 2000; });
  await pause(false); await settle(); await pause(true);

  const purchases = [];
  for (const [id, cost] of [['windstrider_boots', 700], ['health_potion', 50], ['health_potion', 50]]) {
    const before = await shopState();
    await click('[data-buy="' + id + '"]');
    await settle();
    // Allow the HUD to refresh while keeping simulation progress minimal.
    await pause(false); await frames(2); await pause(true); await settle();
    const after = await shopState();
    purchases.push({ id, cost, before: before.gold, after: after.gold, delta: round(before.gold - after.gold), inventory: after.inventory, hudGold: after.hudGold });
  }
  const bought = await shopState();
  results.shop = { initial, opened, purchases, bought };
  check('purchase item and potions deducts gold', purchases.every(p => Math.abs(p.delta - p.cost) < 5) &&
    bought.purchases.length === 3 && bought.inventory.some(s => s.itemId === 'windstrider_boots') &&
    bought.inventory.some(s => s.itemId === 'health_potion' && s.quantity === 2), purchases);

  const populated = bought.slots.filter(s => s.icon && s.icon.trim());
  check('six-slot HUD bar shows purchases', bought.slots.length === 6 && bought.slots.every(s => s.visible) && populated.length === 2,
    bought.slots.map(s => ({ index: s.index, text: s.text, title: s.title, aria: s.aria, className: s.className, visible: s.visible, rect: s.rect })));
  await screenshot('09_shop_and_items.png');

  await key('p');
  await settle();
  results.shop.closed = !(await shopState()).shopOpen;
  check('P closes shop', results.shop.closed);

  const potion = bought.inventory.find(s => s.itemId === 'health_potion');
  if (!potion) throw new Error('No healing potion in inventory');
  await ev(() => { const p = window.__MOBA_MATCH__().getPlayer(); p.hp = Math.round(p.maxHp * 0.4); });
  const before = await shopState();
  await digit(potion.slotIndex + 1);
  const immediate = await shopState();
  await ev(() => window.__FW__.advance(4.2));
  await settle();
  const after = await shopState();
  results.shop.potion = {
    key: potion.slotIndex + 1,
    before: { hp: before.hp, inventory: before.inventory },
    immediate: { hp: immediate.hp, inventory: immediate.inventory, effects: immediate.activePotionEffects },
    after: { hp: after.hp, maxHp: after.maxHp, inventory: after.inventory, effects: after.activePotionEffects, slots: after.slots.map(s => s.text) },
    used: after.used,
  };
  check('potion hotkey consumes potion and heals', after.used.length === 1 &&
    immediate.inventory.find(s => s.itemId === 'health_potion')?.quantity === 1 &&
    immediate.hp >= before.hp + 99 && after.hp > immediate.hp,
    results.shop.potion);
}

async function mobState(kind) {
  return await ev(kind => {
    const m = window.__MOBA_MATCH__(), e = window.__MOBA_ENGINE__;
    const list = kind === 'minion' ? m.minions : m.monsters;
    return list.filter(u => u.alive).map(u => {
      const root = e.scene.getObjectByName(kind + ':' + u.id);
      let meshes = 0, triangles = 0, textured = 0;
      const colors = new Set(), emissive = new Set();
      let minY = Infinity, maxY = -Infinity;
      root?.updateMatrixWorld(true);
      root?.traverseVisible(o => {
        if (!o.isMesh || o.parent?.name === 'hpbar' || o.name === 'teamRing') return;
        meshes++;
        const g = o.geometry;
        triangles += (g?.index ? g.index.count : g?.attributes?.position?.count || 0) / 3;
        for (const mat of (Array.isArray(o.material) ? o.material : [o.material])) {
          if (mat?.map) textured++;
          if (mat?.color) colors.add('#' + mat.color.getHexString());
          if (mat?.emissive) emissive.add('#' + mat.emissive.getHexString());
        }
        if (g?.attributes?.position) {
          if (!g.boundingBox) g.computeBoundingBox();
          const bb = g.boundingBox;
          for (let i = 0; i < 8; i++) {
            const v = root.position.clone().set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(o.matrixWorld);
            minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
          }
        }
      });
      const ring = root?.getObjectByName('teamRing');
      let onScreen = false;
      if (root) {
        const v = root.position.clone(); root.getWorldPosition(v); v.project(e.camera.camera);
        onScreen = root.visible && Math.abs(v.x) < .95 && Math.abs(v.y) < .95 && v.z >= -1 && v.z <= 1;
      }
      return {
        id: u.id, kind, team: u.team, type: u.type, lane: u.lane, denId: u.denId,
        archetype: u.archetype, modelKey: u.modelKey, scale: u.scale,
        x: +u.x.toFixed(2), z: +u.z.toFixed(2),
        visible: !!root?.visible, onScreen,
        source: root?.userData.modelSource, url: root?.userData.modelUrl?.replace(location.origin, ''),
        resolved: root?.userData.resolvedModelKey, visualScale: root?.userData.scale,
        meshes, triangles: Math.round(triangles), textured, colors: [...colors], emissive: [...emissive],
        height: meshes ? +(maxY - minY).toFixed(2) : null,
        ring: ring ? { visible: ring.visible, color: '#' + ring.material.color.getHexString(), y: ring.position.y } : null,
      };
    });
  }, kind);
}

async function waitMobs(kind) {
  const start = Date.now();
  let list = [];
  while (Date.now() - start < 15000) {
    await frames(2);
    list = await mobState(kind);
    const pending = [...networkRequests.values()].some(q => !q.done && /\.glb(?:[?#]|$)/i.test(q.url));
    if (list.length && !pending && list.every(u => u.source === 'glb' && u.textured > 0)) break;
    await sleep(250);
  }
  return list;
}

async function testMobs() {
  await begin('mobs');
  await pause(true);

  const laneInfo = await ev(() => {
    const m = window.__MOBA_MATCH__(), fw = window.__FW__;
    fw.advanceUntil(52.9);
    const before = new Set(m.minions.map(u => u.id));
    while (!fw.waves.some(w => w.wave >= 3) && m.time < 60 && !m.winner) fw.advance(1 / 30);
    fw.advance(1.5);
    return { time: m.time, waves: fw.waves, newIds: m.minions.filter(u => !before.has(u.id)).map(u => u.id) };
  });
  let lane = await waitMobs('minion');
  const third = lane.filter(u => laneInfo.newIds.includes(u.id));
  results.lane = { time: round(laneInfo.time), waves: laneInfo.waves, natural: third };

  // Arrange a sample of the naturally spawned third wave in open ground so both teams fit in one close view.
  await ev(ids => {
    const m = window.__MOBA_MATCH__();
    const set = new Set(ids);
    const units = m.minions.filter(u => u.alive && set.has(u.id) && u.lane === 'mid');
    for (const team of ['blue', 'red']) {
      const group = units.filter(u => u.team === team);
      const regular = group.filter(u => u.archetype === 'lane_minion');
      const elite = group.filter(u => u.archetype === 'lane_elite');
      const chosen = [...regular.slice(0, 3), ...elite.slice(0, 1)];
      chosen.forEach((u, i) => {
        u.x = -23 + i * 3.5;
        u.z = team === 'blue' ? 20.5 : 15;
        u.rotation = team === 'blue' ? Math.PI : 0;
      });
    }
  }, laneInfo.newIds);
  await setCamera(-17.75, 17.75, 0.65);
  lane = await waitMobs('minion');
  await screenshot('10_lane_mobs_meshy.png');
  lane = await mobState('minion');
  results.lane.screenshot = lane.filter(u => u.onScreen);

  const regular = third.filter(u => u.archetype === 'lane_minion');
  const elite = third.filter(u => u.archetype === 'lane_elite');
  const valid = (u, id) => u.source === 'glb' && u.url === '/assets/models/mobs/' + id + '.glb' && u.textured > 0;
  const tinted = u => {
    const expected = u.team === 'blue' ? '#2f7dff' : '#e23b3b';
    const c = u.colors[0] || '';
    const rgb = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
    return u.ring?.visible && u.ring.color === expected && (u.team === 'blue' ? rgb[2] > rgb[0] : rgb[0] > rgb[2]);
  };
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const ratio = avg(elite.map(u => u.height)) / avg(regular.map(u => u.height));
  results.lane.summary = {
    time: round(laneInfo.time), waves: laneInfo.waves, regular: regular.length, elite: elite.length,
    blue: third.filter(u => u.team === 'blue').length, red: third.filter(u => u.team === 'red').length,
    regularHeight: round(avg(regular.map(u => u.height))), eliteHeight: round(avg(elite.map(u => u.height))),
    heightRatio: round(ratio), eliteScales: [...new Set(elite.map(u => u.scale))],
    regularScales: [...new Set(regular.map(u => u.scale))],
  };
  check('third-wave lane minions and elites use Meshy models', third.length > 0 && regular.length > 0 && elite.length > 0 &&
    regular.every(u => valid(u, 'lane_minion')) && elite.every(u => valid(u, 'lane_elite') && u.scale === 1.45) &&
    third.every(tinted) && ['blue', 'red'].every(t => results.lane.screenshot.some(u => u.team === t)) &&
    ['lane_minion', 'lane_elite'].every(a => results.lane.screenshot.some(u => u.archetype === a)),
    results.lane.summary);

  check('lane elite rendered 1.45x larger than regular minion', ratio >= 1.3,
    { regularHeight: results.lane.summary.regularHeight, eliteHeight: results.lane.summary.eliteHeight, heightRatio: round(ratio) });

  const forestInfo = await ev(() => {
    const m = window.__MOBA_MATCH__(), fw = window.__FW__;
    const seen = {};
    while (m.time < 100 && !m.winner) {
      fw.advance(1 / 30);
      for (const u of m.monsters) if (u.alive && !seen[u.archetype || u.type]) seen[u.archetype || u.type] = +m.time.toFixed(2);
      if (['forest_stalker', 'forest_golem', 'forest_shaman'].every(k => m.monsters.some(u => u.alive && u.archetype === k))) break;
    }
    return { time: m.time, seen, winner: m.winner };
  });
  let forest = await waitMobs('monster');
  results.forest = { time: round(forestInfo.time), seen: forestInfo.seen, natural: forest };

  await ev(() => {
    const m = window.__MOBA_MATCH__();
    ['forest_stalker', 'forest_golem', 'forest_shaman'].forEach((k, i) => {
      const u = m.monsters.find(x => x.alive && x.archetype === k);
      if (u) { u.x = -17.75 + (i - 1) * 6; u.z = 18; u.rotation = 0; }
    });
  });
  await setCamera(-17.75, 16.5, 0.85);
  await waitMobs('monster');
  await screenshot('11_forest_mobs_meshy.png');
  forest = await mobState('monster');
  results.forest.screenshot = forest.filter(u => u.onScreen);

  const expected = { forest_stalker: 1.5, forest_golem: 1.95, forest_shaman: 1.65 };
  const summary = {};
  for (const [id, scale] of Object.entries(expected)) {
    const all = results.forest.natural.filter(u => u.archetype === id);
    summary[id] = {
      count: all.length, firstSeen: forestInfo.seen[id],
      scales: [...new Set(all.map(u => u.scale))], visualScales: [...new Set(all.map(u => u.visualScale))],
      heights: [...new Set(all.map(u => u.height))],
      allGlb: all.length > 0 && all.every(u => valid(u, id)),
      expectedScale: scale,
      onScreen: results.forest.screenshot.some(u => u.archetype === id && valid(u, id)),
    };
  }
  results.forest.summary = summary;
  check('three forest mob types use Meshy models and expected scales',
    Object.values(summary).every(s => s.allGlb && s.onScreen && s.scales.length === 1 && s.scales[0] === s.expectedScale && s.visualScales[0] === s.expectedScale),
    summary);
  results.mobPerformance = await performanceSample(1500);
}

async function stealthState() {
  return await ev(() => {
    const m = window.__MOBA_MATCH__(), e = window.__MOBA_ENGINE__;
    const describe = c => {
      const root = e.scene.getObjectByName('champion:' + c.id);
      const materials = [];
      root?.traverse(o => {
        if (!o.isMesh || o.parent?.name === 'hpbar') return;
        for (const mat of (Array.isArray(o.material) ? o.material : [o.material]))
          if (mat) materials.push({ opacity: +mat.opacity.toFixed(2), transparent: mat.transparent, textured: !!mat.map });
      });
      const hp = root?.getObjectByName('hpbar');
      return {
        id: c.id, team: c.team, alive: c.alive, x: +c.x.toFixed(2), z: +c.z.toFixed(2),
        inBushId: c.inBushId, stealthed: c.stealthed, visibleToEnemy: c.visibleToEnemy,
        visible: root?.visible ?? null, hpBarVisible: hp?.visible ?? null, materials,
      };
    };
    const badge = document.querySelector('[data-ref="stealth"]');
    const br = badge?.getBoundingClientRect();
    return {
      time: +m.time.toFixed(2),
      player: describe(m.getPlayer()),
      enemy: describe(m.champions.find(c => c.team !== m.playerTeam)),
      badge: !!badge && !badge.hidden && !badge.closest('[hidden]') && br.width > 0 && br.height > 0 && getComputedStyle(badge).display !== 'none',
      badgeText: badge?.innerText.replace(/\s+/g, ' ').trim(),
    };
  });
}

async function place(positions) {
  await ev(positions => {
    const m = window.__MOBA_MATCH__(), fw = window.__FW__;
    const p = m.getPlayer(), enemy = m.champions.find(c => c.team !== m.playerTeam);
    for (const [who, pos] of Object.entries(positions)) {
      const c = who === 'player' ? p : enemy;
      c.x = pos.x; c.z = pos.z; c.moveTarget = null; c.attackTargetId = null; c.attackMoveTarget = null;
    }
    fw.advance(2 / 30);
  }, positions);
  await settle();
}

async function testStealth() {
  await begin('stealth');
  await pause(true);
  const setup = await ev(() => {
    const m = window.__MOBA_MATCH__();
    const bushes = m.getSnapshot().mapConfig.bushes;
    const bush = bushes.find(b => b.id === 'bush-river-se') || bushes[0];
    // Keep other champions at their own bases, away from the test bush.
    for (const c of m.champions) {
      const f = c.team === 'blue' ? m.map.blueFountain : m.map.redFountain;
      c.x = f.x; c.z = f.z; c.moveTarget = null; c.attackTargetId = null;
    }
    return { bushes, bush };
  });
  const b = setup.bush;
  results.stealth = { bushes: setup.bushes, bush: b };
  check('map config contains bushes', Array.isArray(setup.bushes) && setup.bushes.length > 0, { count: setup.bushes.length, selected: b });

  const outside = { x: b.x + b.radius + 3, z: b.z + 2 };
  await place({ player: outside });
  results.stealth.initial = await stealthState();
  await setCamera(b.x + 2, b.z, 0.65);

  // Walk into the bush using a real right-click.
  const point = await ev(b => {
    const e = window.__MOBA_ENGINE__;
    const v = e.camera.camera.position.clone().set(b.x, 0, b.z).project(e.camera.camera);
    return { x: (v.x + 1) * innerWidth / 2, y: (1 - v.y) * innerHeight / 2 };
  }, b);
  await clickAt(point.x, point.y, 'right');
  const walk = await ev(b => {
    const m = window.__MOBA_MATCH__(), p = m.getPlayer();
    const target = p.moveTarget ? { x: p.moveTarget.x, z: p.moveTarget.z } : null;
    let steps = 0;
    while (steps < 180 && Math.hypot(p.x - b.x, p.z - b.z) > 0.6) { window.__FW__.advance(1 / 30); steps++; }
    window.__FW__.advance(2 / 30);
    return { target, steps, distance: Math.hypot(p.x - b.x, p.z - b.z) };
  }, b);
  await settle();
  results.stealth.walk = walk;
  results.stealth.playerInside = await stealthState();
  const inside = results.stealth.playerInside;
  check('player enters bush and becomes stealthed', !!walk.target && inside.player.inBushId === b.id && inside.player.stealthed &&
    inside.player.visible && inside.badge && /STEALTHED/i.test(inside.badgeText) &&
    inside.player.materials.some(m => m.transparent && m.opacity < 1),
    { walk, player: inside.player, badge: inside.badge, badgeText: inside.badgeText });
  await setCamera(b.x, b.z, 0.65);
  await screenshot('12_stealth_bushes.png');

  await place({ player: outside, enemy: { x: b.x, z: b.z } });
  results.stealth.enemyHidden = await stealthState();
  const hidden = results.stealth.enemyHidden;
  check('enemy in bush is hidden from player outside', hidden.enemy.inBushId === b.id && hidden.enemy.stealthed &&
    hidden.enemy.visible === false && hidden.player.inBushId == null && !hidden.badge,
    { player: hidden.player, enemy: hidden.enemy, badge: hidden.badge });

  await place({ player: { x: b.x + 1, z: b.z + 1 } });
  results.stealth.enemyRevealed = await stealthState();
  const revealed = results.stealth.enemyRevealed;
  check('entering same bush reveals enemy', revealed.player.inBushId === b.id && revealed.enemy.inBushId === b.id &&
    revealed.enemy.visible === true && !revealed.enemy.stealthed,
    { player: revealed.player, enemy: revealed.enemy });

  await place({ player: outside, enemy: { x: b.x - b.radius - 3, z: b.z - 2 } });
  results.stealth.bothOutside = await stealthState();
  const out = results.stealth.bothOutside;
  check('leaving bush restores visibility and opacity', out.player.visible && out.enemy.visible && !out.player.stealthed &&
    !out.enemy.stealthed && !out.badge && out.player.materials.filter(m => m.textured).every(m => m.opacity === 1),
    { player: out.player, enemy: out.enemy, badge: out.badge });
}

try {
  await testManifest();
  await launch();
  for (const [name, fn] of [['shop', testShop], ['mobs', testMobs], ['stealth', testStealth]]) {
    try { await fn(); }
    catch (e) {
      results.errors.push({ step: name, error: e.stack || String(e) });
      check(name + ' completed', false, String(e));
    }
  }
} catch (e) {
  results.errors.push({ step: 'setup', error: e.stack || String(e) });
  console.error(e);
} finally {
  await cleanup();
  results.finishedAt = new Date().toISOString();
  results.newModels = Object.fromEntries(NEW_MODELS.map(id => {
    const loads = results.glbLoads.filter(g => g.url === '/assets/models/mobs/' + id + '.glb');
    return [id, { http200: loads.filter(g => g.status === 200).length, completed: loads.filter(g => g.status === 200 && g.finished).length, statuses: loads.map(g => g.status) }];
  }));
  check('five new mob GLBs return HTTP 200', Object.values(results.newModels).every(m => m.http200 > 0 && m.completed > 0), results.newModels);
  results.summary = {
    consoleErrors: results.consoleErrors.length, pageErrors: results.pageErrors.length,
    browserLogErrors: results.browserLogErrors.length,
    notFound: results.httpErrors.filter(e => e.status === 404).length,
    httpErrors: results.httpErrors.length, failedRequests: results.failedRequests.length,
    glb200: results.glbLoads.filter(g => g.status === 200).length,
    uniqueGlb200: new Set(results.glbLoads.filter(g => g.status === 200).map(g => g.url)).size,
  };
  check('zero console, page, and network errors', !results.summary.consoleErrors && !results.summary.pageErrors &&
    !results.summary.browserLogErrors && !results.summary.httpErrors && !results.summary.failedRequests, results.summary);
  await fsp.writeFile(path.join(QA, 'feature_wave_results.json'), JSON.stringify(results, null, 2));
  console.log('SUMMARY ' + JSON.stringify(results.summary));
  if (results.errors.length || Object.values(results.checks).some(c => !c.pass)) process.exitCode = 1;
}

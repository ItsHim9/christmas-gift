// CHRISTMAS-FINAL-PERFORMANCE-P01 — regression + performance harness.
// Dev-only tooling: serves the repo statically and drives headless Chromium.
// Usage: node tests/run.mjs [tag]   (tag prefixes screenshot filenames, e.g. "before")
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TAG = process.argv[2] || 'run';
const SHOTS = path.join(ROOT, 'tests', 'shots', TAG);
fs.mkdirSync(SHOTS, { recursive: true });

const MIME = { '.html': 'text/html', '.png': 'image/png', '.md': 'text/markdown' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) {
    res.writeHead(404); res.end('nf'); return;
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

// ---- instrumentation injected before any page script ----
const PROBE = () => {
  const P = (window.__probe = {
    frames: [],          // {t, dt} rAF deltas
    longtasks: [],       // {t, d}
    audio: { ctxs: [], decodes: [], starts: [] },
    errors: []
  });
  let last = 0;
  const loop = (now) => {
    if (last) P.frames.push({ t: now, dt: now - last });
    last = now;
    if (P.frames.length < 30000) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) P.longtasks.push({ t: e.startTime, d: e.duration });
    }).observe({ entryTypes: ['longtask'] });
  } catch (e) {}

  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) {
    const Wrapped = function (...a) {
      const c = new AC(...a);
      P.audio.ctxs.push(c);
      return c;
    };
    Wrapped.prototype = AC.prototype;
    window.AudioContext = Wrapped;
    window.webkitAudioContext = Wrapped;
  }
  const wrapDecode = (proto) => {
    if (!proto || !proto.decodeAudioData) return;
    const od = proto.decodeAudioData;
    proto.decodeAudioData = function (...args) {
      const t0 = performance.now();
      const rec = { t0, t1: null, ok: null };
      P.audio.decodes.push(rec);
      const done = (ok) => { if (rec.t1 === null) { rec.t1 = performance.now(); rec.ok = ok; } };
      const cbArgs = args.map((a) =>
        typeof a === 'function' ? (...x) => { done(true); return a(...x); } : a);
      try {
        const r = od.apply(this, cbArgs);
        if (r && r.then) r.then(() => done(true), () => done(false));
        return r;
      } catch (e) { done(false); throw e; }
    };
  };
  if (window.OfflineAudioContext) wrapDecode(window.OfflineAudioContext.prototype);
  if (window.webkitOfflineAudioContext) wrapDecode(window.webkitOfflineAudioContext.prototype);
  if (AC) wrapDecode(AC.prototype);
  if (window.AudioBufferSourceNode) {
    const os = window.AudioBufferSourceNode.prototype.start;
    window.AudioBufferSourceNode.prototype.start = function (...a) {
      P.audio.starts.push({ t: performance.now(), loop: !!this.loop });
      return os.apply(this, a);
    };
  }
};

const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640 },
  { name: '380x720', width: 380, height: 720 },
  { name: '720x1280', width: 720, height: 1280 },
  { name: '1440x900', width: 1440, height: 900 }
];

const results = { viewports: {}, checks: [] };
const check = (name, ok, detail = '') => {
  results.checks.push({ name, ok, detail });
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};
const stats = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const sum = s.reduce((a, b) => a + b, 0);
  return {
    n: s.length,
    avg: +(sum / s.length).toFixed(2),
    p95: +s[Math.min(s.length - 1, Math.floor(s.length * 0.95))].toFixed(2),
    max: +s[s.length - 1].toFixed(2)
  };
};

async function frameWindow(page, fromT, toT) {
  return page.evaluate(([a, b]) => {
    const f = window.__probe.frames.filter((x) => x.t >= a && x.t <= b).map((x) => x.dt);
    const l = window.__probe.longtasks.filter((x) => x.t >= a && x.t <= b).map((x) => x.d);
    const q = (arr, p) => { if (!arr.length) return null; const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
    const avg = arr => arr.length ? arr.reduce((x, y) => x + y, 0) / arr.length : null;
    return {
      frames: f.length,
      avgDt: avg(f), p95Dt: q(f, 0.95), maxDt: q(f, 1),
      longtasks: l.length, longtaskMax: q(l, 1)
    };
  }, [fromT, toT]);
}

for (const vp of VIEWPORTS) {
  console.log(`\n=== viewport ${vp.name} ===`);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push('console: ' + m.text()); });
  await page.addInitScript(PROBE);

  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForTimeout(400);

  // intro state
  const introState = await page.evaluate(() => document.body.dataset.state);
  check(`${vp.name}: intro state`, introState === 'intro', introState);
  const giftVisible = await page.evaluate(() => {
    const r = document.getElementById('giftWrap').getBoundingClientRect();
    return r.width > 50 && r.height > 50;
  });
  check(`${vp.name}: gift visible`, giftVisible);

  // wait for decode to finish (or timeout 10s)
  const dec = await page.waitForFunction(
    () => window.__probe.audio.decodes.length && window.__probe.audio.decodes[0].t1 !== null,
    null, { timeout: 10000 }).then(() => true).catch(() => false);
  const decodeInfo = await page.evaluate(() => window.__probe.audio.decodes[0] || null);
  check(`${vp.name}: MP3 decode completed`, dec, decodeInfo ? `decode ${Math.round((decodeInfo.t1 - decodeInfo.t0))}ms` : 'no decode recorded');

  // intro perf sample (2s)
  const introT0 = await page.evaluate(() => performance.now());
  await page.waitForTimeout(2000);
  const introT1 = await page.evaluate(() => performance.now());
  const introPerf = await frameWindow(page, introT0, introT1);
  results.viewports[vp.name] = { intro: introPerf };

  // personalized link variant on one viewport
  if (vp.name === '380x720') {
    await page.goto(BASE + '?name=Ama%20%E2%9D%A4%EF%B8%8F', { waitUntil: 'load' });
    await page.waitForTimeout(300);
    const line = await page.evaluate(() => document.getElementById('introLine').textContent);
    check('unicode name applied', line.includes('Ama'), line);
    await page.goto(BASE, { waitUntil: 'load' });
    await page.waitForTimeout(300);
  }

  // ---- tap the gift ----
  const tapT = await page.evaluate(() => {
    window.__probe.tapT = performance.now();
    return window.__probe.tapT;
  });
  await page.locator('#giftBtn').click();
  const rightAfter = await page.evaluate(() => document.body.dataset.state);
  check(`${vp.name}: state opening after tap`, rightAfter === 'opening', rightAfter);

  // repeated tap during opening must be ignored
  await page.waitForTimeout(400);
  const preSecond = await page.evaluate(() => document.body.dataset.state);
  await page.locator('#giftBtn').click({ force: true }).catch(() => {});
  await page.waitForTimeout(120);
  const stillOpening = await page.evaluate((prev) => {
    const s = document.body.dataset.state;
    return s === prev; // state machine must not regress or restart
  }, preSecond);
  check(`${vp.name}: repeated tap ignored`, stillOpening, `was=${preSecond}`);

  await page.waitForTimeout(500); // mid-opening
  await page.screenshot({ path: path.join(SHOTS, 'mid-opening.png') });

  // wait for tree reveal (~1.55s after tap)
  await page.waitForFunction(() => document.body.dataset.state === 'tree', null, { timeout: 5000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, 'tree.png') });
  const treeRevealed = await page.evaluate(() => document.getElementById('treeWrap').classList.contains('revealed'));
  check(`${vp.name}: tree revealed`, treeRevealed);

  // wait for message state (~3.5s after tap)
  await page.waitForFunction(() => document.body.dataset.state === 'message', null, { timeout: 8000 });
  await page.waitForTimeout(1400); // card transition
  await page.screenshot({ path: path.join(SHOTS, 'message.png') });
  const cardShown = await page.evaluate(() => {
    const c = document.getElementById('card');
    return !c.hidden && c.classList.contains('show');
  });
  check(`${vp.name}: card shown`, cardShown);

  // opening window perf (tap .. message+1s)
  const endT = await page.evaluate(() => performance.now());
  const openPerf = await frameWindow(page, tapT, endT);
  const openLong = await page.evaluate(([a]) => window.__probe.longtasks.filter(x => x.t >= a).map(x => x.d), [tapT]);
  results.viewports[vp.name].opening = openPerf;
  results.viewports[vp.name].openingLongtasks = stats(openLong);

  // audio checks
  const audio = await page.evaluate(() => ({
    ctxCount: window.__probe.audio.ctxs.length,
    states: window.__probe.audio.ctxs.map(c => c.state),
    starts: window.__probe.audio.starts.length,
    firstStartDelay: window.__probe.tapT && window.__probe.audio.starts.length
      ? window.__probe.audio.starts[0].t - window.__probe.tapT : null
  }));
  results.viewports[vp.name].audio = audio;
  check(`${vp.name}: audio context created`, audio.ctxCount >= 1, `ctxs=${audio.ctxCount}`);
  check(`${vp.name}: music source started`, audio.starts >= 1, `starts=${audio.starts}`);
  check(`${vp.name}: context running`, audio.states.every(s => s === 'running'), audio.states.join(','));
  check(`${vp.name}: playback began`, audio.firstStartDelay !== null && audio.firstStartDelay < 8000,
    audio.firstStartDelay !== null ? `${Math.round(audio.firstStartDelay)}ms after tap` : 'never');

  // mute/unmute
  await page.locator('#muteBtn').click();
  const mutedState = await page.evaluate(() => document.getElementById('muteBtn').classList.contains('muted'));
  check(`${vp.name}: mute toggles`, mutedState);
  await page.locator('#muteBtn').click();
  const unmuted = await page.evaluate(() => !document.getElementById('muteBtn').classList.contains('muted'));
  check(`${vp.name}: unmute toggles`, unmuted);

  // gift tap after completion does nothing
  await page.locator('#giftBtn').click({ force: true }).catch(() => {});
  await page.waitForTimeout(200);
  const stateAfter = await page.evaluate(() => document.body.dataset.state);
  check(`${vp.name}: post-completion tap safe`, stateAfter === 'message', stateAfter);

  // console errors
  check(`${vp.name}: no console/page errors`, consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

  await page.screenshot({ path: path.join(SHOTS, 'final.png'), fullPage: false });
  await browser.close();
}

// ---- visibility hide/show (separate page, synthetic hidden flag) ----
{
  console.log('\n=== visibility hide/show ===');
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 380, height: 720 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.addInitScript(() => {
    window.__forceHidden = false;
    Object.defineProperty(document, 'hidden', { get: () => window.__forceHidden, configurable: true });
    Object.defineProperty(document, 'visibilityState', { get: () => window.__forceHidden ? 'hidden' : 'visible', configurable: true });
  });
  await page.addInitScript(PROBE);
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  await page.locator('#giftBtn').click();
  await page.waitForTimeout(4200);
  const st = await page.evaluate(() => document.body.dataset.state);
  check('vis: reached message', st === 'message', st);

  await page.evaluate(() => { window.__forceHidden = true; document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(300);
  const hiddenState = await page.evaluate(() => window.__probe.audio.ctxs.map(c => c.state).join(','));
  check('vis: audio suspended on hide', /suspended|interrupted/.test(hiddenState), hiddenState);

  await page.evaluate(() => { window.__forceHidden = false; document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(500);
  const visState = await page.evaluate(() => window.__probe.audio.ctxs.map(c => c.state).join(','));
  check('vis: audio resumed on show', visState.includes('running'), visState);
  check('vis: no errors', errs.length === 0, errs.join('|'));
  await browser.close();
}

// ---- long-message layout ----
{
  console.log('\n=== long message layout ===');
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 360, height: 640 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.addInitScript(PROBE);
  const longMsg = 'Merry Christmas! ' + 'This is a very long personalized message designed to test scrolling behaviour in the greeting card. '.repeat(8);
  const payload = Buffer.from(JSON.stringify({ name: 'Ama', sender: 'Deliver', message: longMsg.slice(0, 400) })).toString('base64url');
  await page.goto(BASE + '#g=' + payload, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  await page.locator('#giftBtn').click();
  await page.waitForFunction(() => document.body.dataset.state === 'message', null, { timeout: 8000 });
  await page.waitForTimeout(1200);
  const overflow = await page.evaluate(() => {
    const c = document.getElementById('card').getBoundingClientRect();
    return { w: c.width, h: c.height, vw: innerWidth, vh: innerHeight };
  });
  check('longmsg: card within viewport', overflow.w <= overflow.vw && overflow.h <= overflow.vh, JSON.stringify(overflow));
  const replyVisible = await page.evaluate(() => {
    const b = document.getElementById('replyBtn').getBoundingClientRect();
    return b.bottom <= innerHeight && b.top >= 0;
  });
  check('longmsg: reply button visible', replyVisible);
  await page.screenshot({ path: path.join(SHOTS, 'long-message.png') });
  check('longmsg: no errors', errs.length === 0, errs.join('|'));
  await browser.close();
}

// ---- link maker ----
{
  console.log('\n=== link maker ===');
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 380, height: 720 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE + '#make', { waitUntil: 'load' });
  await page.fill('#fName', 'Test Person');
  await page.fill('#fMsg', 'Hello there 🎄');
  await page.click('button[type="submit"], .maker-btn.primary');
  await page.waitForTimeout(200);
  const link = await page.evaluate(() => document.getElementById('outLink').value);
  check('maker: link generated', link.includes('#g='), link.slice(0, 60));
  const decoded = await page.evaluate((l) => {
    const h = new URL(l).hash;
    const b64 = h.slice(3).replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64 + '='.repeat((4 - b64.length % 4) % 4)), c => c.charCodeAt(0))));
  }, link);
  check('maker: payload round-trips', decoded.name === 'Test Person' && decoded.message.includes('🎄'), JSON.stringify(decoded).slice(0, 80));
  await page.click('#previewBtn');
  await page.waitForTimeout(300);
  const st = await page.evaluate(() => document.body.dataset.state);
  check('maker: preview opens gift', st === 'intro', st);
  const line = await page.evaluate(() => document.getElementById('introLine').textContent);
  check('maker: preview personalized', line.includes('Test Person'), line);
  check('maker: no errors', errs.length === 0, errs.join('|'));
  await browser.close();
}

// ---- reduced motion ----
{
  console.log('\n=== reduced motion ===');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 380, height: 720 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  const rm = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  check('rm: media query honored', rm);
  await page.locator('#giftBtn').click();
  await page.waitForFunction(() => document.body.dataset.state === 'message', null, { timeout: 8000 });
  const st = await page.evaluate(() => document.body.dataset.state);
  check('rm: sequence completes', st === 'message', st);
  check('rm: no errors', errs.length === 0, errs.join('|'));
  await browser.close();
}

// ---- write-back composer ----
for (const vp of [{ name: '360x640', width: 360, height: 640 }, { name: '380x720', width: 380, height: 720 }]) {
  console.log(`\n=== write-back composer @ ${vp.name} ===`);
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: vp.width, height: vp.height } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  await page.locator('#giftBtn').click();
  await page.waitForFunction(() => document.body.dataset.state === 'message', null, { timeout: 8000 });
  await page.waitForTimeout(1200);

  await page.locator('#replyBtn').click();
  const open = await page.evaluate(() => ({
    composerVisible: !document.getElementById('replyComposer').hidden,
    composing: document.getElementById('card').classList.contains('composing'),
    text: document.getElementById('replyText').value,
    placeholder: document.getElementById('replyText').placeholder,
    maxlen: document.getElementById('replyText').maxLength,
    sendDisabled: document.getElementById('replySend').disabled
  }));
  check(`${vp.name}: composer opens empty`, open.composerVisible && open.composing && open.text === '', JSON.stringify(open));
  check(`${vp.name}: placeholder + maxlength`, open.placeholder === 'Write your reply...' && open.maxlen === 300);
  check(`${vp.name}: send disabled while empty`, open.sendDisabled);

  // layout: composer inside card, card/composer must not cover the tree
  const boxes = await page.evaluate(() => {
    const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right }; };
    return { card: r('card'), composer: r('replyComposer'), tree: r('treeWrap') };
  });
  const insideCard = boxes.composer.t >= boxes.card.t && boxes.composer.b <= boxes.card.b + 1;
  const overlapsTree = !(boxes.card.b <= boxes.tree.t || boxes.card.t >= boxes.tree.b || boxes.card.r <= boxes.tree.l || boxes.card.l >= boxes.tree.r);
  check(`${vp.name}: composer inside card bounds`, insideCard, JSON.stringify(boxes));
  check(`${vp.name}: card does not cover tree`, !overlapsTree);

  // type -> send enabled; verify exact text reaches navigator.share
  await page.fill('#replyText', 'Thank you! 🎄');
  const enabled = await page.evaluate(() => !document.getElementById('replySend').disabled);
  check(`${vp.name}: send enabled after typing`, enabled);
  await page.evaluate(() => {
    window.__shared = null;
    Object.defineProperty(navigator, 'share', { value: async ({ text }) => { window.__shared = text; }, configurable: true });
  });
  await page.locator('#replySend').click();
  await page.waitForTimeout(300);
  const shared = await page.evaluate(() => window.__shared);
  check(`${vp.name}: share receives exact text`, shared === 'Thank you! 🎄', JSON.stringify(shared));
  const closed = await page.evaluate(() => document.getElementById('replyComposer').hidden);
  check(`${vp.name}: composer closes after send`, closed);

  // fallback path: no navigator.share -> wa.me with only typed text
  await page.locator('#replyBtn').click();
  await page.fill('#replyText', 'Hi there');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    window.__opened = null;
    window.open = (u) => { window.__opened = u; return null; };
  });
  await page.locator('#replySend').click();
  await page.waitForTimeout(200);
  const opened = await page.evaluate(() => window.__opened);
  check(`${vp.name}: wa.me fallback text-only`, typeof opened === 'string' && opened.startsWith('https://wa.me/?text=Hi%20there'), opened);
  check(`${vp.name}: no errors`, errs.length === 0, errs.join('|'));
  await browser.close();
}

server.close();
const fails = results.checks.filter(c => !c.ok);
console.log(`\n===== ${TAG}: ${results.checks.length - fails.length}/${results.checks.length} checks passed =====`);
fs.writeFileSync(path.join(SHOTS, 'results.json'), JSON.stringify(results, null, 2));
process.exit(fails.length ? 1 : 0);

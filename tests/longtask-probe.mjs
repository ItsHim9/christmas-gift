import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p);
  if (!fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const PROBE = () => {
  const P = (window.__probe = { frames: [], longtasks: [], marks: {}, gc: [] });
  let last = 0;
  const loop = (now) => { if (last) P.frames.push({ t: now, dt: now - last }); last = now; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  new PerformanceObserver((l) => { for (const e of l.getEntries()) P.longtasks.push({ t: e.startTime, d: e.duration }); }).observe({ entryTypes: ['longtask'] });
  if (window.performance && performance.memory) {
    setInterval(() => P.gc.push({ t: performance.now(), used: performance.memory.usedJSHeapSize / 1048576 }), 250);
  }
};

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 360, height: 640 } })).newPage();
await page.addInitScript(PROBE);
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForTimeout(500);
const tapT = await page.evaluate(() => { window.__probe.tapT = performance.now(); return window.__probe.tapT; });
await page.locator('#giftBtn').click();
// sample states over time
for (let i = 0; i < 14; i++) {
  await page.waitForTimeout(400);
  const s = await page.evaluate(() => ({ st: document.body.dataset.state, sparks: null, t: performance.now() }));
  console.log(`t+${Math.round(s.t - tapT)}ms state=${s.st}`);
}
const data = await page.evaluate(() => ({
  tapT: window.__probe.tapT,
  longtasks: window.__probe.longtasks,
  heap: window.__probe.gc.filter((_, i) => i % 4 === 0)
}));
console.log('longtasks (t rel tap, dur):');
for (const l of data.longtasks) console.log(`  ${(l.t - data.tapT).toFixed(0)}ms  ${l.d.toFixed(1)}ms`);
console.log('heap MB samples:', data.heap.map(h => `${Math.round(h.t - data.tapT)}:${h.used.toFixed(0)}`).join(' '));
await browser.close();
server.close();

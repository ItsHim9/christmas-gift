import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p);
  if (!fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const PROBE = () => {
  const P = (window.__probe = { frames: [] });
  let last = 0;
  const loop = (now) => { if (last) P.frames.push({ t: now, dt: now - last }); last = now; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
};
const stats = (a) => { const s=[...a].sort((x,y)=>x-y); return {avg:+(s.reduce((x,y)=>x+y)/s.length).toFixed(2), p95:+s[Math.floor(s.length*.95)].toFixed(1), max:+s[s.length-1].toFixed(1)}; };

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 380, height: 720 } })).newPage();
await page.addInitScript(PROBE);
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForTimeout(400);
await page.locator('#giftBtn').click();
await page.waitForTimeout(2500); // mid/late opening + tree

async function sample(label) {
  const t0 = await page.evaluate(() => performance.now());
  await page.waitForTimeout(2000);
  const t1 = await page.evaluate(() => performance.now());
  const d = await page.evaluate(([a,b]) => window.__probe.frames.filter(x=>x.t>=a&&x.t<=b).map(x=>x.dt), [t0,t1]);
  console.log(label, JSON.stringify(stats(d)));
}
await sample('vin visible   ');
await page.evaluate(() => { document.getElementById('sceneVin').style.display = 'none'; });
await page.waitForTimeout(300);
await sample('vin displaynone');
await page.evaluate(() => { document.getElementById('sceneVin').style.display = ''; });
await page.waitForTimeout(300);
await sample('vin visible2  ');
await browser.close();
server.close();

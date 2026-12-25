// Verify the production GitHub Pages deployment end-to-end.
import { chromium } from 'playwright';

const BASE = 'https://itshim9.github.io/christmas-gift/';
const PROBE = () => {
  const P = (window.__probe = { audio: { ctxs: [], starts: [] } });
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) {
    const W = function (...a) { const c = new AC(...a); P.audio.ctxs.push(c); return c; };
    W.prototype = AC.prototype;
    window.AudioContext = W; window.webkitAudioContext = W;
  }
  if (window.AudioBufferSourceNode) {
    const os = window.AudioBufferSourceNode.prototype.start;
    window.AudioBufferSourceNode.prototype.start = function (...a) {
      P.audio.starts.push(performance.now()); return os.apply(this, a);
    };
  }
};

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 380, height: 720 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript(PROBE);

// 1. deployed build marker
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForTimeout(500);
const hasVin = await page.evaluate(() => !!document.getElementById('sceneVin'));
console.log('sceneVin canvas present:', hasVin);

// 2. gift opens + music plays
await page.locator('#giftBtn').click();
await page.waitForFunction(() => document.body.dataset.state === 'opening', null, { timeout: 3000 });
await page.waitForTimeout(4500);
const st = await page.evaluate(() => document.body.dataset.state);
const audio = await page.evaluate(() => ({
  states: window.__probe.audio.ctxs.map(c => c.state),
  starts: window.__probe.audio.starts.length
}));
console.log('state after opening:', st, '| audio ctx:', audio.states.join(','), '| buffer sources started:', audio.starts);

// 3. ?name=Ama
await page.goto(BASE + '?name=Ama', { waitUntil: 'load' });
await page.waitForTimeout(300);
const line = await page.evaluate(() => document.getElementById('introLine').textContent);
console.log('name param:', JSON.stringify(line));

// 4. #make generates a link
await page.goto(BASE + '#make', { waitUntil: 'load' });
await page.fill('#fName', 'Ama');
await page.fill('#fMsg', 'Test message');
await page.click('.maker-btn.primary');
await page.waitForTimeout(200);
const link = await page.evaluate(() => document.getElementById('outLink').value);
console.log('generated link ok:', link.startsWith(BASE) && link.includes('#g='), '| len', link.length);
console.log('page errors:', errs.length ? errs : 'none');
await browser.close();

// Decode the embedded MP3 and analyze the loop seam for gaps/discontinuities.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const m = html.match(/const MP3 = "([^"]+)"/);
if (!m) { console.log('MP3 not found'); process.exit(1); }
const dataUri = m[1];
console.log('data uri bytes:', dataUri.length);

const browser = await chromium.launch();
const page = await (await browser.newContext()).newPage();
await page.goto('about:blank');
const report = await page.evaluate(async (uri) => {
  const bin = atob(uri.split(',')[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const OAC = window.OfflineAudioContext;
  const ctx = new OAC(2, 1, 44100);
  const buf = await ctx.decodeAudioData(bytes.buffer.slice(0));
  const sr = buf.sampleRate, n = buf.length, ch = buf.numberOfChannels;
  const d = buf.getChannelData(0);
  const rms = (a, b) => {
    let s = 0; for (let i = a; i < b; i++) s += d[i] * d[i];
    return Math.sqrt(s / (b - a));
  };
  const edge = Math.floor(sr * 0.05); // 50ms
  const head = rms(0, edge), tail = rms(n - edge, n);
  // find first/last sample above threshold
  const TH = 0.001;
  let first = 0; while (first < n && Math.abs(d[first]) < TH) first++;
  let last = n - 1; while (last > 0 && Math.abs(d[last]) < TH) last--;
  // seam discontinuity: |d[last]-d[first]| and max step near edges
  const seamJump = Math.abs(d[last] - d[first]);
  // max abs sample (clipping check)
  let peak = 0; for (let i = 0; i < n; i += 7) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
  // count digital silence runs longer than 20ms anywhere (dropout check)
  let runStart = -1, longGaps = 0, gapSamples = 0;
  const GAP = Math.floor(sr * 0.02);
  for (let i = 0; i < n; i++) {
    if (Math.abs(d[i]) < TH) { if (runStart < 0) runStart = i; }
    else { if (runStart >= 0 && i - runStart > GAP) { longGaps++; gapSamples += i - runStart; } runStart = -1; }
  }
  return {
    duration: buf.duration, samples: n, sampleRate: sr, channels: ch,
    headRms50ms: head, tailRms50ms: tail,
    leadingSilenceMs: first / sr * 1000, trailingSilenceMs: (n - 1 - last) / sr * 1000,
    seamJump, peak, longGaps, gapSeconds: gapSamples / sr
  };
}, dataUri);
console.log(JSON.stringify(report, null, 2));
await browser.close();

// Registra una partita completa del bot (i sei livelli, la festa finale e i titoli di coda) in un video.
//
//   node scripts/registra.mjs                 # → art/partita.mp4 (fuori da git: è grande)
//   node scripts/registra.mjs --en            # testi in inglese
//
// Avvia un Vite tutto suo, senza ricarica automatica (i ganci del bot ci sono solo in sviluppo, e una modifica ai
// file a metà registrazione ricaricherebbe la pagina), apre Chrome a 1280×720 e registra la
// scheda con lo screencast di Chrome: ogni fotogramma ha il suo istante, ffmpeg li rimette in fila a 30 fps.
// I fotogrammi grezzi restano in art/registrazione/ (fuori da git), utili per cercare errori a occhio.

import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const frames = join(root, 'art', 'registrazione');
const english = process.argv.includes('--en');
const out = join(root, 'art', english ? 'partita-en.mp4' : 'partita.mp4');
const PORT = 5184;
const SIZE = { width: 1280, height: 720 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const vite = await createServer({ root, logLevel: 'error', server: { port: PORT, strictPort: true, hmr: false, watch: null } });
await vite.listen();
const stop = () => void vite.close();

try {
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });

  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] });
  const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 1, locale: english ? 'en-US' : 'it-IT' });
  page.on('pageerror', (e) => console.error('errore nella pagina:', e.message));
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => window.__spool !== undefined, null, { timeout: 60_000 });

  // Lo screencast manda un fotogramma a ogni ridisegno, con l'istante in secondi.
  const cdp = await page.context().newCDPSession(page);
  const shots = [];
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const file = join(frames, `${String(shots.length).padStart(6, '0')}.jpg`);
    writeFileSync(file, Buffer.from(data, 'base64'));
    shots.push({ file, t: metadata.timestamp });
    void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: SIZE.width, maxHeight: SIZE.height });

  const mode = () => page.evaluate(() => window.__spool.state().mode);
  const until = async (test, ms = 180_000) => {
    const t0 = Date.now();
    while (!test(await mode())) {
      if (Date.now() - t0 > ms) throw new Error('tempo scaduto');
      await sleep(100);
    }
  };

  await sleep(3500); // il titolo, con la camera che gira
  for (let level = 0; level < 6; level++) {
    await page.evaluate((i) => window.__spool.play(i), level);
    await until((m) => m !== 'playing');
    const s = await page.evaluate(() => window.__spool.state());
    console.log(`livello ${level + 1}: ${s.elapsed.toFixed(1)} s, bottoni ${s.taken}/${s.total}, cadute ${s.falls}`);
    await until((m) => m === 'won', 15_000); // dopo l'ultimo c'è la festa attorno al ditale
    await sleep(3000);
  }
  await page.locator('#vittoria [data-titoli]').click();
  await sleep(12_000);

  await cdp.send('Page.stopScreencast');
  await browser.close();

  // Ogni fotogramma dura fino al successivo: il video tiene i tempi veri anche se qualche ridisegno è mancato.
  const list = shots
    .map((s, i) => `file '${s.file}'\nduration ${Math.max(0.001, (shots[i + 1]?.t ?? s.t + 1 / 30) - s.t).toFixed(4)}`)
    .join('\n');
  const listFile = join(frames, 'elenco.txt');
  writeFileSync(listFile, `${list}\nfile '${shots.at(-1).file}'\n`);
  const seconds = shots.at(-1).t - shots[0].t;
  console.log(`${shots.length} fotogrammi in ${seconds.toFixed(1)} s (${(shots.length / seconds).toFixed(1)} al secondo)`);
  await new Promise((resolve, reject) => {
    const ff = spawn(
      'ffmpeg',
      ['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart', out],
      { stdio: 'inherit' },
    );
    ff.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg: ${code}`))));
  });
  console.log(`✓ ${out}`);
} finally {
  stop();
}

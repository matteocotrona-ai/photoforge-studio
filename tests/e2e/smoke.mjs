#!/usr/bin/env node
/**
 * Prova end-to-end dell'editor nel browser (Chromium via Playwright):
 *   1. una pennellata cambia i pixel del documento;
 *   2. Ctrl+Z li ripristina;
 *   3. Livello > Nuovo livello porta il pannello Livelli a 2 righe;
 *   4. File > Esportazione rapida come PNG scarica un file PNG valido.
 * Avvia da solo il server di sviluppo di Vite su una porta libera e lo chiude alla fine.
 * Uso: npm run test:e2e
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PORT = 4179;
const URL_APP = `http://localhost:${PORT}/`;

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    try {
      return createRequire(import.meta.url)('playwright');
    } catch {
      console.error('Playwright non è installato: esegui "npm i -D playwright" e "npx playwright install chromium", poi riprova.');
      process.exit(1);
    }
  }
}

async function waitForServer(url, ms = 30000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // il server non risponde ancora
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Il server di sviluppo non risponde su ${url} dopo ${ms / 1000} s`);
}

function check(cond, message) {
  if (!cond) throw new Error(message);
  console.log(`  ok  ${message}`);
}

/** Colore del canvas del documento nel punto (x, y) della pagina. */
function pixelAt(page, x, y) {
  return page.evaluate(
    ([px, py]) => {
      const c = document.querySelector('main canvas.touch-none');
      const r = c.getBoundingClientRect();
      const k = c.width / r.width;
      return [...c.getContext('2d').getImageData(Math.round((px - r.left) * k), Math.round((py - r.top) * k), 1, 1).data];
    },
    [x, y],
  );
}

const { chromium } = await loadPlaywright();
const server = spawn(process.execPath, [`${ROOT}node_modules/vite/bin/vite.js`, '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
let browser;
let failed = false;
try {
  await waitForServer(URL_APP);
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL_APP);
  await page.waitForSelector('main canvas.touch-none');
  await page.waitForTimeout(500);

  const box = await page.locator('main canvas.touch-none').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const before = await pixelAt(page, cx, cy);
  check(before[0] > 240 && before[1] > 240 && before[2] > 240, `documento nuovo bianco al centro (${before.slice(0, 3)})`);

  await page.keyboard.press('b');
  await page.mouse.move(cx - 60, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 60, cy, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const painted = await pixelAt(page, cx, cy);
  check(painted[0] < 80 && painted[1] < 80 && painted[2] < 80, `la pennellata nera cambia i pixel (${painted.slice(0, 3)})`);

  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  const undone = await pixelAt(page, cx, cy);
  check(undone[0] > 240 && undone[1] > 240 && undone[2] > 240, `Ctrl+Z ripristina il bianco (${undone.slice(0, 3)})`);

  await page.getByRole('menuitem', { name: 'Livello' }).click();
  await page.getByRole('menuitem', { name: /Nuovo livello/ }).click();
  const rows = page.locator('[aria-label="Pannelli"] [draggable="true"]');
  await page.waitForTimeout(200);
  check((await rows.count()) === 2, `il pannello Livelli mostra 2 livelli (${await rows.count()})`);

  await page.getByRole('menuitem', { name: 'File' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Esportazione rapida come PNG' }).click()]);
  const bytes = await readFile(await download.path());
  check(download.suggestedFilename().endsWith('.png'), `scaricato ${download.suggestedFilename()}`);
  check(bytes.subarray(1, 4).toString() === 'PNG', `il file scaricato è un PNG (${bytes.length} byte)`);

  check(errors.length === 0, `nessun errore JavaScript nella pagina${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  console.log('Prova end-to-end superata.');
} catch (e) {
  failed = true;
  console.error(`Prova end-to-end non superata: ${e instanceof Error ? e.message : String(e)}`);
} finally {
  await browser?.close();
  server.kill();
}
process.exit(failed ? 1 : 0);

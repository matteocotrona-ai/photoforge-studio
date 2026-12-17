import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const run = promisify(execFile);
const CLI = join(process.cwd(), 'scripts/batch-process.mjs');
let dir = '';

async function png(path: string, w: number, h: number, color: { r: number; g: number; b: number }, square?: { r: number; g: number; b: number }) {
  let img = sharp({ create: { width: w, height: h, channels: 3, background: color } });
  if (square) {
    const s = Math.round(w / 2);
    const inner = await sharp({ create: { width: s, height: s, channels: 3, background: square } }).png().toBuffer();
    img = img.composite([{ input: inner, left: Math.round(w / 4), top: Math.round(h / 4) }]);
  }
  await img.png().toFile(path);
}

async function cli(...args: string[]) {
  try {
    const r = await run('node', [CLI, ...args]);
    return { code: 0, out: r.stdout + r.stderr };
  } catch (e) {
    const err = e as { code: number; stdout: string; stderr: string };
    return { code: err.code, out: err.stdout + err.stderr };
  }
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'pf-cli-'));
  await mkdir(join(dir, 'in'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('scripts/batch-process.mjs', () => {
  it('converte e ridimensiona una cartella', async () => {
    await png(join(dir, 'in/a.png'), 64, 64, { r: 200, g: 50, b: 50 });
    await png(join(dir, 'in/b.png'), 64, 64, { r: 50, g: 200, b: 50 });
    const r = await cli('--input', join(dir, 'in'), '--output', join(dir, 'out'), '--format', 'webp', '--resize', '32');
    expect(r.code).toBe(0);
    const files = (await readdir(join(dir, 'out'))).sort();
    expect(files).toEqual(['a.webp', 'b.webp']);
    for (const f of files) expect((await sharp(join(dir, 'out', f)).metadata()).width).toBe(32);
  });

  it('legge il preset esportato dall’editor (scala di grigi, formato, lato massimo)', async () => {
    await png(join(dir, 'in/c.png'), 40, 20, { r: 255, g: 0, b: 0 });
    const preset = { generator: 'PhotoForge Studio Pro', action: 'grayscale', format: 'png', quality: 90, maxSize: 20, suffix: '-bn', removeBackground: false, grayscale: true, cmykProof: false, adjustments: null };
    await writeFile(join(dir, 'preset.json'), JSON.stringify(preset));
    const r = await cli('--input', join(dir, 'in'), '--output', join(dir, 'out'), '--preset', join(dir, 'preset.json'));
    expect(r.code).toBe(0);
    const { data, info } = await sharp(join(dir, 'out/c-bn.png')).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([20, 10]);
    expect(data[0]).toBe(data[info.channels === 1 ? 0 : 1]);
  });

  it('rifiuta una cartella di output uguale a quella di input', async () => {
    const r = await cli('--input', join(dir, 'in'), '--output', join(dir, 'in'));
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/diversa/);
  });

  it('non sovrascrive file con lo stesso nome e mantiene le sottocartelle con --recursive', async () => {
    await png(join(dir, 'in/foto.png'), 8, 8, { r: 0, g: 0, b: 0 });
    await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).jpeg().toFile(join(dir, 'in/foto.jpg'));
    await mkdir(join(dir, 'in/sub'));
    await png(join(dir, 'in/sub/x.png'), 8, 8, { r: 0, g: 0, b: 0 });
    const r = await cli('--input', join(dir, 'in'), '--output', join(dir, 'out'), '--format', 'webp', '--recursive');
    expect(r.code).toBe(0);
    expect((await readdir(join(dir, 'out'))).sort()).toEqual(['foto-2.webp', 'foto.webp', 'sub']);
    expect(await readdir(join(dir, 'out/sub'))).toEqual(['x.webp']);
  });

  it('rimuove uno sfondo uniforme con il motore locale', async () => {
    await png(join(dir, 'in/p.png'), 40, 40, { r: 255, g: 255, b: 255 }, { r: 220, g: 30, b: 30 });
    const r = await cli('--input', join(dir, 'in'), '--output', join(dir, 'out'), '--remove-bg');
    expect(r.code).toBe(0);
    const { data, info } = await sharp(join(dir, 'out/p.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const alpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
    expect(alpha(1, 1)).toBe(0);
    expect(alpha(20, 20)).toBe(255);
  });

  it('un’opzione sconosciuta viene segnalata con l’aiuto', async () => {
    const r = await cli('--input', join(dir, 'in'), '--output', join(dir, 'out'), '--colore', 'blu');
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/--colore/);
    expect(r.out).toMatch(/--input/);
  });

  it('applica le regolazioni del preset con lo stesso motore dell’editor', async () => {
    await png(join(dir, 'in/r.png'), 4, 4, { r: 100, g: 100, b: 100 });
    const adjustments = { brightness: 20, contrast: 0, saturation: 0, vibrance: 0, hue: 0, blur: 0, sharpen: 0, sepia: 0, grayscale: 0, invert: true, threshold: 0, vignette: 0 };
    await writeFile(join(dir, 'p.json'), JSON.stringify({ action: 'apply-adjustments', format: 'png', quality: 90, maxSize: 0, suffix: '', adjustments }));
    const r = await cli('--input', join(dir, 'in'), '--output', join(dir, 'out'), '--preset', join(dir, 'p.json'));
    expect(r.code).toBe(0);
    const { data } = await sharp(join(dir, 'out/r.png')).raw().toBuffer({ resolveWithObject: true });
    // luminosità +20 => +30 livelli (come nell'editor), poi inversione: 255 - 130
    expect(data[0]).toBe(125);
  });

  it('un file illeggibile non ferma gli altri e l’uscita lo segnala', async () => {
    await png(join(dir, 'in/ok.png'), 8, 8, { r: 0, g: 0, b: 0 });
    await writeFile(join(dir, 'in/rotto.png'), 'non è un png');
    const r = await cli('--input', join(dir, 'in'), '--output', join(dir, 'out'));
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/rotto\.png: non elaborato/);
    expect(await readdir(join(dir, 'out'))).toEqual(['ok.png']);
  });
});

describe('CLI, casi limite', () => {
  it('accetta una qualità decimale (arrotondata) e un preset con formato PSD (salvato in PNG)', async () => {
    await png(join(dir, 'in/q.png'), 8, 8, { r: 10, g: 20, b: 30 });
    const r1 = await cli('--input', join(dir, 'in'), '--output', join(dir, 'out1'), '--format', 'jpg', '--quality', '85.5');
    expect(r1.code).toBe(0);
    expect(await readdir(join(dir, 'out1'))).toEqual(['q.jpg']);
    await writeFile(join(dir, 'ps.json'), JSON.stringify({ format: 'psd', quality: 90, maxSize: 0 }));
    const r2 = await cli('--input', join(dir, 'in'), '--output', join(dir, 'out2'), '--preset', join(dir, 'ps.json'));
    expect(r2.code).toBe(0);
    expect(r2.out).toMatch(/PNG/);
    expect(await readdir(join(dir, 'out2'))).toEqual(['q.png']);
  });

  it('converte i dati PSD a 16 e 32 bit per canale in 8 bit come l’editor', async () => {
    const { to8bit } = await import('../scripts/lib/process.mjs');
    const d16 = to8bit({ width: 1, height: 1, data: new Uint16Array([65535, 32768, 0, 65535]) });
    expect([...d16]).toEqual([255, 128, 0, 255]);
    const d32 = to8bit({ width: 1, height: 1, data: new Float32Array([1, 0.5, 0, 1]) });
    expect([...d32]).toEqual([255, Math.round(Math.pow(0.5, 1 / 2.2) * 255), 0, 255]);
  });
});

import type { LayerFilters } from '../types/document';
import { DEFAULT_FILTERS } from '../types/document';
import type { BatchAction, BatchJob, LocalFileEntry, LocalFolder } from '../types/workspace';
import { removeBackground } from '../engine/backgroundRemoval';
import { canvasToBlob, createCanvas, ctx2d, yieldToUI } from '../engine/canvasUtils';
import { downloadBlob } from './download';
import { proofCanvas } from '../engine/colorManagement';
import { applyFilters } from '../engine/filters';
import { maskToCanvas } from '../engine/floodFill';
import { ensureWritable, OUTPUT_DIR, readEntry, writeToFolder } from './fileSystem';
import { fileToCanvas, sanitizeName } from './imageIO';

/** Esecuzione locale di azioni batch sui file di una cartella (nel browser). */

export const BATCH_LABELS: Record<BatchAction, string> = {
  convert: 'Converti formato',
  resize: 'Ridimensiona (lato massimo)',
  'remove-bg': 'Rimuovi sfondo',
  'apply-adjustments': 'Applica regolazioni del livello attivo',
  grayscale: 'Converti in scala di grigi',
  'cmyk-proof': 'Simula stampa CMYK',
};

export { OUTPUT_DIR };

/** Nome libero nella destinazione: "foto.webp", poi "foto-2.webp", "foto-3.webp"… */
function uniqueName(used: Set<string>, dir: string, base: string, ext: string): string {
  for (let n = 1; ; n++) {
    const name = `${base}${n > 1 ? `-${n}` : ''}.${ext}`;
    const key = `${dir}/${name}`.toLowerCase();
    if (!used.has(key)) {
      used.add(key);
      return name;
    }
  }
}

async function entryToCanvas(entry: LocalFileEntry): Promise<HTMLCanvasElement> {
  const file = await readEntry(entry);
  if (entry.kind === 'psd') {
    // ag-psd viene caricato solo quando serve, per non appesantire l'avvio dell'editor
    const { readPsd } = await import('ag-psd');
    const psd = readPsd(await file.arrayBuffer(), { skipThumbnail: true, skipLayerImageData: true });
    if (!psd.canvas) throw new Error('PSD senza immagine composita (salvalo con "Massimizza compatibilità")');
    return psd.canvas;
  }
  return fileToCanvas(file);
}

function fit(c: HTMLCanvasElement, maxSize: number): HTMLCanvasElement {
  const k = maxSize > 0 ? maxSize / Math.max(c.width, c.height) : 1;
  if (k >= 1) return c;
  const out = createCanvas(Math.round(c.width * k), Math.round(c.height * k));
  const ctx = ctx2d(out);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(c, 0, 0, out.width, out.height);
  return out;
}

export interface BatchContext {
  folder: LocalFolder;
  entries: LocalFileEntry[];
  filters: LayerFilters | null;
  useAI: boolean;
  onUpdate: (job: BatchJob) => void;
}

export async function runBatch(job: BatchJob, ctx: BatchContext): Promise<BatchJob> {
  let j: BatchJob = { ...job, running: true, total: ctx.entries.length, done: 0, failed: 0, log: [] };
  ctx.onUpdate(j);
  const canWrite = ctx.folder.source === 'fs-access' && (await ensureWritable(ctx.folder).catch(() => false));
  if (!canWrite) j.log.push('Cartella non scrivibile: i risultati verranno scaricati dal browser.');
  const used = new Set<string>();
  const mime = j.format === 'png' ? 'image/png' : j.format === 'jpg' ? 'image/jpeg' : 'image/webp';
  for (const entry of ctx.entries) {
    if (entry.kind === 'project') {
      j = { ...j, done: j.done + 1, log: [...j.log, `Saltato (progetto): ${entry.name}`] };
      ctx.onUpdate(j);
      continue;
    }
    try {
      let c = await entryToCanvas(entry);
      switch (j.action) {
        case 'resize':
          c = fit(c, j.maxSize);
          break;
        case 'remove-bg': {
          const res = await removeBackground(c, ctx.useAI);
          const cut = createCanvas(c.width, c.height);
          const cctx = ctx2d(cut);
          cctx.drawImage(c, 0, 0);
          cctx.globalCompositeOperation = 'destination-in';
          cctx.drawImage(maskToCanvas(res.mask, c.width, c.height), 0, 0);
          c = cut;
          break;
        }
        case 'apply-adjustments':
          c = applyFilters(c, ctx.filters ?? DEFAULT_FILTERS);
          break;
        case 'grayscale':
          c = applyFilters(c, { ...DEFAULT_FILTERS, grayscale: 100 });
          break;
        case 'cmyk-proof':
          c = proofCanvas(c);
          break;
        default:
          break;
      }
      if (j.action !== 'resize' && j.maxSize > 0) c = fit(c, j.maxSize);
      if (j.format === 'jpg') {
        const flat = createCanvas(c.width, c.height);
        const fctx = ctx2d(flat);
        fctx.fillStyle = '#fff';
        fctx.fillRect(0, 0, flat.width, flat.height);
        fctx.drawImage(c, 0, 0);
        c = flat;
      }
      const blob = await canvasToBlob(c, mime, j.quality);
      const sub = entry.path.includes('/') ? `${OUTPUT_DIR}/${entry.path.split('/').slice(0, -1).join('/')}` : OUTPUT_DIR;
      // senza cartella scrivibile tutti i file finiscono nei Download: i nomi devono essere unici globalmente
      const name = uniqueName(used, canWrite ? sub : '', `${sanitizeName(entry.name)}${j.suffix}`, j.format);
      if (canWrite) await writeToFolder(ctx.folder, sub, name, blob);
      else if (!(await downloadBlob(blob, name))) throw new Error('salvataggio annullato');
      j = { ...j, done: j.done + 1, log: [...j.log, `OK ${entry.path} → ${canWrite ? `${sub}/` : ''}${name}`] };
    } catch (e) {
      j = { ...j, done: j.done + 1, failed: j.failed + 1, log: [...j.log, `ERRORE ${entry.name}: ${e instanceof Error ? e.message : String(e)}`] };
    }
    ctx.onUpdate(j);
    await yieldToUI();
  }
  j = { ...j, running: false };
  ctx.onUpdate(j);
  return j;
}

/**
 * Preset JSON dell'elaborazione batch, nello stesso formato di generatePreset: lo legge anche
 * `npm run batch -- --preset preset.json` (scripts/batch-process.mjs).
 */
export function batchPresetJson(job: Pick<BatchJob, 'action' | 'format' | 'quality' | 'maxSize' | 'suffix'>, filters: LayerFilters | null): string {
  return JSON.stringify(
    {
      generator: 'PhotoForge Studio Pro',
      createdAt: new Date().toISOString(),
      action: job.action,
      format: job.format,
      quality: Math.round(job.quality * 100),
      maxSize: job.maxSize,
      suffix: job.suffix,
      removeBackground: job.action === 'remove-bg',
      grayscale: job.action === 'grayscale',
      cmykProof: job.action === 'cmyk-proof',
      adjustments: job.action === 'apply-adjustments' ? (filters ?? DEFAULT_FILTERS) : null,
    },
    null,
    2,
  );
}

import type { Artboard } from '../types/document';
import type { ExportOptions } from '../types/workspace';
import { requestRender } from '../engine/canvasEngine';
import { blobToCanvas, canvasToBlob, createCanvas, ctx2d } from '../engine/canvasUtils';
import { downloadBlob } from './download';
import { proofCanvas, profileContext } from '../engine/colorManagement';
import { compositeArtboard, compositeWorld } from '../engine/compositing';
import { worldBounds } from '../engine/selection';
import { createDocument, createRasterLayer } from '../state/docFactory';
import { activeArtboard, insertLayer, rerenderVector } from '../state/layerActions';
import { getState } from '../state/useEditorStore';
import { loadProjectFile } from './projectIO';

/** Importazione immagini (dialog, drag & drop, appunti) ed esportazione PNG/JPG/WebP con sezioni. */

export const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|svg|avif|ico)$/i;

export function sanitizeName(name: string): string {
  return name.replace(/\.[a-z0-9]+$/i, '').replace(/[^\w\-. ]+/g, '_').trim() || 'documento';
}

/** Lato massimo accettato: oltre, molti browser non riescono ad allocare il canvas. */
export const MAX_SIDE = 8192;

/** Riduce proporzionalmente le immagini oltre MAX_SIDE, avvisando l'utente. */
export function limitCanvasSize(c: HTMLCanvasElement, name: string): HTMLCanvasElement {
  const side = Math.max(c.width, c.height);
  if (side <= MAX_SIDE) return c;
  const k = MAX_SIDE / side;
  const out = createCanvas(Math.max(1, Math.round(c.width * k)), Math.max(1, Math.round(c.height * k)));
  const ctx = ctx2d(out);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(c, 0, 0, out.width, out.height);
  getState().toast('warning', `"${name}" (${c.width}×${c.height}) ridimensionata a ${MAX_SIDE} px sul lato lungo: è il limite dei canvas del browser.`);
  return out;
}

export async function fileToCanvas(file: Blob): Promise<HTMLCanvasElement> {
  const name = file instanceof File ? file.name : 'Immagine';
  let c: HTMLCanvasElement;
  try {
    if (typeof createImageBitmap === 'function' && !(file instanceof File && /svg/i.test(file.type))) {
      const bmp = await createImageBitmap(file);
      c = createCanvas(bmp.width, bmp.height);
      ctx2d(c).drawImage(bmp, 0, 0);
      bmp.close();
    } else {
      c = await blobToCanvas(file);
    }
  } catch {
    throw new Error(`Immagine non valida o formato non supportato${file instanceof File ? `: ${file.name}` : ''}`);
  }
  return limitCanvasSize(c, name);
}

/** Apre un selettore file nativo e restituisce i file scelti. */
export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.onchange = () => resolve(input.files ? Array.from(input.files) : []);
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}

/** Inserisce un'immagine nella cornice indicata (riempimento "cover"). */
export function placeInFrame(layerId: string, content: HTMLCanvasElement): void {
  const layer = getState().doc.layers.find((l) => l.id === layerId);
  if (!layer?.frame) return;
  rerenderVector(layerId, { frame: { ...layer.frame, content, contentScale: 1, contentOffsetX: 0, contentOffsetY: 0 } }, 'Inserisci in cornice');
  getState().toast('success', 'Immagine inserita nella cornice (trascina con lo strumento Cornice per riposizionarla).');
}

/** Aggiunge un'immagine come nuovo livello (o nella cornice attiva). */
export function addImageLayer(canvas: HTMLCanvasElement, name: string, at?: { x: number; y: number }): void {
  const s = getState();
  const active = s.activeLayer();
  if (active?.type === 'frame' && !active.locked) {
    placeInFrame(active.id, canvas);
    return;
  }
  const ab: Artboard = activeArtboard();
  const layer = createRasterLayer(sanitizeName(name), ab, canvas.width, canvas.height);
  ctx2d(layer.canvas).drawImage(canvas, 0, 0);
  const cx = at?.x ?? ab.x + ab.width / 2;
  const cy = at?.y ?? ab.y + ab.height / 2;
  layer.x = Math.round(cx - canvas.width / 2);
  layer.y = Math.round(cy - canvas.height / 2);
  insertLayer(layer, s.activeLayerId, 'Inserisci immagine');
  requestRender(layer.id);
}

/** Apre un'immagine come nuovo documento. */
export function openImageAsDocument(canvas: HTMLCanvasElement, name: string): void {
  const doc = createDocument(sanitizeName(name), canvas.width, canvas.height, 'srgb', 'transparent');
  doc.layers[0].name = 'Sfondo';
  ctx2d(doc.layers[0].canvas).drawImage(canvas, 0, 0);
  getState().loadDocument(doc, 'Apri');
  getState().toast('success', `Aperto "${name}" (${canvas.width}×${canvas.height}).`);
}

/** Gestisce file aperti/trascinati: .psd, progetti .json e immagini. */
/**
 * In modalità 'open' il primo file diventa il documento e i successivi vengono aggiunti come livelli
 * (c'è un solo documento aperto). Un progetto .json in modalità 'layer' sostituirebbe il lavoro:
 * si chiede conferma con l'azione del toast.
 */
export async function openFiles(files: File[], mode: 'open' | 'layer', dropAt?: { x: number; y: number }): Promise<void> {
  const s = getState();
  let current = mode;
  for (const file of files) {
    try {
      if (/\.psd$/i.test(file.name)) {
        const { importPsdFile } = await import('./psdIO');
        await importPsdFile(file, current, dropAt);
        current = 'layer';
      } else if (/\.json$/i.test(file.name)) {
        if (current === 'layer') {
          s.toast('warning', `"${file.name}" è un progetto: aprirlo sostituisce il documento attuale e la sua cronologia.`, {
            label: 'Apri progetto',
            run: () => void openFiles([file], 'open'),
          });
          continue;
        }
        await loadProjectFile(file);
        current = 'layer';
      } else if (IMAGE_EXT.test(file.name) || file.type.startsWith('image/')) {
        const canvas = await fileToCanvas(file);
        if (current === 'open') openImageAsDocument(canvas, file.name);
        else addImageLayer(canvas, file.name, dropAt);
        current = 'layer';
      } else {
        s.toast('warning', `Formato non supportato: ${file.name}`);
      }
    } catch (e) {
      s.toast('error', e instanceof Error ? e.message : `Impossibile aprire ${file.name}`);
    }
  }
}

/** Composito finale di una tavola (con proof e profilo opzionali) scalato. */
export function renderForExport(ab: Artboard | null, opts: ExportOptions, region?: { x: number; y: number; w: number; h: number }): HTMLCanvasElement {
  const s = getState();
  let base: HTMLCanvasElement;
  if (region) {
    const world = compositeWorld(s.doc);
    const wb = worldBounds(s.doc);
    base = createCanvas(region.w, region.h);
    ctx2d(base).drawImage(world, wb.x - region.x, wb.y - region.y);
  } else {
    base = compositeArtboard(s.doc, ab ?? s.doc.artboards[0]);
  }
  if (opts.applyProof || s.doc.colorProfile === 'cmyk-sim') base = proofCanvas(base);
  const out = createCanvas(Math.max(1, Math.round(base.width * opts.scale)), Math.max(1, Math.round(base.height * opts.scale)));
  const ctx = profileContext(out, s.doc.colorProfile);
  if (opts.format === 'jpg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(base, 0, 0, out.width, out.height);
  return out;
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

export async function exportDocument(opts: ExportOptions): Promise<number> {
  const s = getState();
  const base = sanitizeName(s.doc.name);
  if (opts.format === 'psd') {
    const { exportPsd } = await import('./psdIO');
    await exportPsd();
    return 1;
  }
  const mime = MIME[opts.format];
  const jobs: { name: string; canvas: HTMLCanvasElement }[] = [];
  if (opts.target === 'slices') {
    if (!s.doc.slices.length) throw new Error('Nessuna sezione definita: usa lo strumento Sezione (Shift+C).');
    for (const sl of s.doc.slices) jobs.push({ name: sanitizeName(sl.name), canvas: renderForExport(null, opts, sl) });
  } else if (opts.target === 'all-artboards') {
    for (const ab of s.doc.artboards) jobs.push({ name: `${base}_${sanitizeName(ab.name)}`, canvas: renderForExport(ab, opts) });
  } else {
    jobs.push({ name: base, canvas: renderForExport(activeArtboard(), opts) });
  }
  let saved = 0;
  for (const j of jobs) {
    const blob = await canvasToBlob(j.canvas, mime, opts.quality);
    if (blob.type !== mime) s.toast('warning', `Il browser non supporta ${opts.format.toUpperCase()}: salvato come ${blob.type}.`);
    if (await downloadBlob(blob, `${j.name}.${opts.format}`)) saved++;
  }
  return saved;
}

/** Incolla un'immagine dagli appunti di sistema come nuovo livello. */
export async function pasteFromSystem(e: ClipboardEvent): Promise<boolean> {
  const items = e.clipboardData?.items;
  if (!items) return false;
  for (const it of Array.from(items)) {
    if (it.type.startsWith('image/')) {
      const f = it.getAsFile();
      if (!f) continue;
      addImageLayer(await fileToCanvas(f), 'Immagine incollata');
      return true;
    }
  }
  return false;
}

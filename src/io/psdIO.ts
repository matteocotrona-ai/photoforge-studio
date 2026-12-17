import { readPsd, writePsd, type Layer as PsdLayer, type Psd, type BlendMode as PsdBlend } from 'ag-psd';
import type { Artboard, EditorDocument, Layer, LayerGroup } from '../types/document';
import type { BlendMode } from '../types/tools';
import { cloneCanvas, createCanvas, ctx2d, hexToRgb, rgbToHex, uid } from '../engine/canvasUtils';
import { downloadBlob } from './download';
import { compositeWorld } from '../engine/compositing';
import { applyFilters, isDefaultFilters } from '../engine/filters';
import { bakeRotation, renderLayerContent } from '../engine/layerRender';
import { worldBounds } from '../engine/selection';
import { createArtboard, createDocument, createLayer } from '../state/docFactory';
import { activeArtboard, insertLayer } from '../state/layerActions';
import { getState } from '../state/useEditorStore';
import { sanitizeName } from './imageIO';
import { saveBlobWithPicker } from './fileSystem';
import { convertToSmart } from '../engine/smartObjects';

/** Import/Export .PSD con ag-psd: livelli, gruppi (anche annidati), tavole, visibilità, opacità, fusione, maschere, testi, clipping. */

const TO_PSD: Record<BlendMode, PsdBlend> = {
  normal: 'normal',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  darken: 'darken',
  lighten: 'lighten',
  'color-dodge': 'color dodge',
  'color-burn': 'color burn',
  'hard-light': 'hard light',
  'soft-light': 'soft light',
  difference: 'difference',
  exclusion: 'exclusion',
  hue: 'hue',
  saturation: 'saturation',
  color: 'color',
  luminosity: 'luminosity',
};

const APPROX: Partial<Record<PsdBlend, BlendMode>> = {
  'linear burn': 'multiply',
  'darker color': 'darken',
  'linear dodge': 'screen',
  'lighter color': 'lighten',
  'vivid light': 'hard-light',
  'linear light': 'hard-light',
  'pin light': 'soft-light',
  'hard mix': 'hard-light',
  subtract: 'difference',
  divide: 'color-dodge',
  dissolve: 'normal',
  'pass through': 'normal',
};

function fromPsdBlend(b: PsdBlend | undefined): BlendMode {
  if (!b) return 'normal';
  const direct = (Object.keys(TO_PSD) as BlendMode[]).find((k) => TO_PSD[k] === b);
  return direct ?? APPROX[b] ?? 'normal';
}

/** Converte la maschera PSD (scala di grigi + colore di default) in maschera alpha delle dimensioni del livello. */
function importMask(pl: PsdLayer, lw: number, lh: number): HTMLCanvasElement | null {
  const m = pl.mask;
  if (!m?.canvas) return null;
  const out = createCanvas(lw, lh);
  const ctx = ctx2d(out);
  if ((m.defaultColor ?? 0) >= 128) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, lw, lh);
  }
  const src = m.canvas;
  const img = ctx2d(src).getImageData(0, 0, src.width, src.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = img.data[i];
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
    img.data[i + 3] = v;
  }
  const tmp = createCanvas(src.width, src.height);
  ctx2d(tmp).putImageData(img, 0, 0);
  const ox = (m.left ?? 0) - (pl.left ?? 0);
  const oy = (m.top ?? 0) - (pl.top ?? 0);
  ctx.clearRect(ox, oy, src.width, src.height);
  ctx.drawImage(tmp, ox, oy);
  return out;
}

function importLayer(pl: PsdLayer, groupId: string | null, artboardId: string | null): Layer {
  const canvas = pl.canvas ? cloneCanvas(pl.canvas) : createCanvas(1, 1);
  const base = {
    groupId,
    artboardId,
    visible: !pl.hidden,
    opacity: pl.opacity ?? 1,
    blendMode: fromPsdBlend(pl.blendMode),
    x: pl.left ?? 0,
    y: pl.top ?? 0,
    clipped: !!pl.clipping,
  };
  if (pl.text) {
    const st = pl.text.style ?? {};
    const scale = pl.text.transform ? Math.hypot(pl.text.transform[0], pl.text.transform[1]) : 1;
    const fc = st.fillColor as { r?: number; g?: number; b?: number } | undefined;
    const layer = createLayer('text', pl.name ?? 'Testo', canvas, {
      ...base,
      text: {
        text: pl.text.text.replace(/\r/g, '\n'),
        fontFamily: st.font?.name ? `"${st.font.name}", Inter, system-ui, sans-serif` : 'Inter, system-ui, sans-serif',
        fontSize: Math.max(1, Math.round((st.fontSize ?? 24) * scale)),
        fontWeight: st.fauxBold || /bold/i.test(st.font?.name ?? '') ? 700 : 400,
        align: 'left',
        color: fc ? rgbToHex(fc.r ?? 0, fc.g ?? 0, fc.b ?? 0) : '#000000',
        lineHeight: 1.2,
      },
    });
    layer.canvas = renderLayerContent(layer);
    return layer;
  }
  const layer = createLayer('raster', pl.name ?? 'Livello', canvas, base);
  layer.mask = importMask(pl, canvas.width, canvas.height);
  layer.maskEnabled = !pl.mask?.disabled;
  return layer;
}

/** Livelli senza pixel propri (regolazione, riempimento) non sono rappresentabili come livelli raster. */
function hasNoPixels(pl: PsdLayer): boolean {
  return !pl.canvas && !pl.text && (!!pl.adjustment || !!pl.vectorFill);
}

export function psdToDocument(psd: Psd, name: string): { doc: EditorDocument; approximated: number; skipped: string[] } {
  const doc = createDocument(sanitizeName(name), psd.width, psd.height, 'srgb', 'transparent');
  const defaultAb = doc.artboards[0];
  const layers: Layer[] = [];
  const groups: LayerGroup[] = [];
  const artboards: Artboard[] = [];
  let approximated = 0;
  const skipped: string[] = [];
  const walk = (children: PsdLayer[], groupId: string | null, path: string, visible: boolean, opacity: number, abId: string | null) => {
    for (const pl of children) {
      if (pl.blendMode && !(Object.values(TO_PSD) as string[]).includes(pl.blendMode) && pl.blendMode !== 'pass through') approximated++;
      if (pl.children) {
        if (pl.artboard && !groupId) {
          const r = pl.artboard.rect;
          const ab = createArtboard(pl.name ?? 'Tavola', r.left, r.top, r.right - r.left, r.bottom - r.top, '#ffffff');
          artboards.push(ab);
          walk(pl.children, null, '', !pl.hidden, 1, ab.id);
          continue;
        }
        const g: LayerGroup = {
          id: uid('grp'),
          name: path ? `${path} / ${pl.name ?? 'Gruppo'}` : (pl.name ?? 'Gruppo'),
          visible: visible && !pl.hidden,
          opacity: opacity * (pl.opacity ?? 1),
          blendMode: fromPsdBlend(pl.blendMode),
          collapsed: !pl.opened,
          artboardId: abId ?? defaultAb.id,
        };
        groups.push(g);
        walk(pl.children, g.id, g.name, g.visible, g.opacity, abId);
        continue;
      }
      if (hasNoPixels(pl)) {
        skipped.push(pl.name ?? 'Livello');
        continue;
      }
      const layer = importLayer(pl, groupId, abId ?? defaultAb.id);
      // fuori dai gruppi la visibilità ereditata (tavola nascosta) va applicata al livello stesso
      if (!groupId) layer.visible = layer.visible && visible;
      layers.push(layer);
    }
  };
  walk(psd.children ?? [], null, '', true, 1, null);
  if (!layers.length && psd.canvas) {
    const l = createLayer('raster', 'Sfondo', cloneCanvas(psd.canvas), { artboardId: defaultAb.id });
    layers.push(l);
  }
  const usedDefault = layers.some((l) => l.artboardId === defaultAb.id);
  doc.artboards = [...(usedDefault || !artboards.length ? [defaultAb] : []), ...artboards];
  doc.layers = layers;
  doc.groups = groups.filter((g) => layers.some((l) => l.groupId === g.id));
  return { doc, approximated, skipped };
}

/** In modalità 'layer' il PSD diventa un oggetto avanzato centrato su `dropAt` o sulla tavola attiva. */
export async function importPsdFile(file: File, mode: 'open' | 'layer', dropAt?: { x: number; y: number }): Promise<void> {
  const s = getState();
  let psd: Psd;
  try {
    psd = readPsd(await file.arrayBuffer(), { skipThumbnail: true });
  } catch (e) {
    throw new Error(`File PSD non valido o non supportato (${file.name}): ${e instanceof Error ? e.message : String(e)}`);
  }
  if (mode === 'layer') {
    const composite = psd.canvas ?? compositeFromChildren(psd);
    const ab = activeArtboard();
    const layer = createLayer('raster', sanitizeName(file.name), cloneCanvas(composite), { artboardId: ab.id });
    layer.x = Math.round((dropAt?.x ?? ab.x + ab.width / 2) - composite.width / 2);
    layer.y = Math.round((dropAt?.y ?? ab.y + ab.height / 2) - composite.height / 2);
    insertLayer(layer, s.activeLayerId, 'Inserisci PSD');
    convertToSmart(layer.id);
    return;
  }
  const { doc, approximated, skipped } = psdToDocument(psd, file.name);
  s.loadDocument(doc, 'Apri PSD');
  s.toast('success', `PSD aperto: ${doc.layers.length} livelli, ${doc.groups.length} gruppi.`);
  if (approximated) s.toast('warning', `${approximated} metodi di fusione non supportati sono stati approssimati.`);
  if (skipped.length) {
    const list = skipped.slice(0, 3).join(', ') + (skipped.length > 3 ? ` e altri ${skipped.length - 3}` : '');
    s.toast('warning', `Livelli di regolazione o riempimento non importati: ${list}. Ricreali dal pannello Regolazioni.`);
  }
}

function compositeFromChildren(psd: Psd): HTMLCanvasElement {
  const { doc } = psdToDocument(psd, 'tmp');
  return compositeWorld(doc);
}

/** Maschera alpha -> scala di grigi opaca per il formato PSD. */
function exportMask(mask: HTMLCanvasElement): HTMLCanvasElement {
  const out = createCanvas(mask.width, mask.height);
  const ctx = ctx2d(out);
  const img = ctx2d(mask).getImageData(0, 0, mask.width, mask.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const a = img.data[i + 3];
    img.data[i] = img.data[i + 1] = img.data[i + 2] = a;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

function exportLayer(l: Layer, ox: number, oy: number): PsdLayer {
  const baked = bakeRotation({ ...l, canvas: isDefaultFilters(l.filters) ? l.canvas : applyFilters(l.canvas, l.filters) });
  const out: PsdLayer = {
    name: l.name,
    left: baked.x - ox,
    top: baked.y - oy,
    opacity: l.opacity,
    hidden: !l.visible,
    blendMode: TO_PSD[l.blendMode],
    clipping: l.clipped,
    canvas: baked.canvas,
  };
  if (l.mask) {
    const m = bakeRotation(l, l.mask);
    out.mask = { left: m.x - ox, top: m.y - oy, canvas: exportMask(m.canvas), defaultColor: 0, disabled: !l.maskEnabled };
  }
  if (l.type === 'text' && l.text) {
    const [r, g, b] = hexToRgb(l.text.color);
    out.text = {
      text: l.text.text,
      transform: [1, 0, 0, 1, l.x - ox, l.y - oy + l.text.fontSize],
      style: { font: { name: l.text.fontFamily.split(',')[0].replace(/"/g, '').trim() }, fontSize: l.text.fontSize, fillColor: { r, g, b } },
    };
  }
  return out;
}

export function documentToPsd(doc: EditorDocument): Psd {
  const b = worldBounds(doc);
  const children: PsdLayer[] = [];
  let i = 0;
  while (i < doc.layers.length) {
    const gid = doc.layers[i].groupId;
    let j = i;
    while (j < doc.layers.length && doc.layers[j].groupId === gid) j++;
    const chunk = doc.layers.slice(i, j).map((l) => exportLayer(l, b.x, b.y));
    if (gid) {
      const g = doc.groups.find((gg) => gg.id === gid);
      children.push({
        name: g?.name ?? 'Gruppo',
        opened: !g?.collapsed,
        hidden: g ? !g.visible : false,
        opacity: g?.opacity ?? 1,
        blendMode: g && g.blendMode !== 'normal' ? TO_PSD[g.blendMode] : 'pass through',
        children: chunk,
      });
    } else children.push(...chunk);
    i = j;
  }
  return { width: b.w, height: b.h, children, canvas: compositeWorld(doc) };
}

export async function exportPsd(): Promise<void> {
  const s = getState();
  const psd = documentToPsd(s.doc);
  const buffer = writePsd(psd, { generateThumbnail: true, noBackground: true });
  const blob = new Blob([buffer], { type: 'image/vnd.adobe.photoshop' });
  const name = `${sanitizeName(s.doc.name)}.psd`;
  const res = await saveBlobWithPicker(blob, name, 'Documento Photoshop', { 'image/vnd.adobe.photoshop': ['.psd'] });
  if (res === 'cancelled') return;
  if (res === 'unsupported' && !(await downloadBlob(blob, name))) return;
  s.toast('success', `Esportato ${name} (${s.doc.layers.length} livelli).`);
}

import type { Artboard, EditorDocument, Layer, LayerGroup, PathData } from '../types/document';
import type { SliceRect } from '../types/tools';
import { createArtboard } from '../state/docFactory';
import { DEFAULT_FILTERS } from '../types/document';
import { createCanvas, ctx2d, loadImage, nextVersion, uid } from '../engine/canvasUtils';
import { downloadBlob } from './download';
import { renderLayerContent } from '../engine/layerRender';
import { getState } from '../state/useEditorStore';
import { sanitizeName } from './imageIO';
import { saveBlobWithPicker } from './fileSystem';

/** Salvataggio/caricamento del progetto completo in .json (buffer in base64 PNG). */

const FORMAT = 'photoforge-project';
const VERSION = 1;

type SerializedLayer = Omit<Layer, 'canvas' | 'mask' | 'smart' | 'frame'> & {
  canvas: string;
  mask: string | null;
  smart?: { source: string; w: number; h: number; originalType: Layer['type'] };
  frame?: Omit<NonNullable<Layer['frame']>, 'content'> & { content: string | null };
};

export interface ProjectFile {
  format: string;
  version: number;
  savedAt: string;
  colors: { fg: string; bg: string };
  doc: Omit<EditorDocument, 'layers'> & { layers: SerializedLayer[] };
}

const toUrl = (c: HTMLCanvasElement) => c.toDataURL('image/png');

/** Solo immagini incorporate: un riferimento esterno farebbe richieste di rete e "contaminerebbe" il canvas. */
async function fromUrl(url: unknown): Promise<HTMLCanvasElement> {
  if (typeof url !== 'string' || !url.startsWith('data:image/')) {
    throw new Error('Il progetto contiene un riferimento esterno a un’immagine: apertura bloccata per sicurezza.');
  }
  const img = await loadImage(url);
  const c = createCanvas(img.naturalWidth || img.width, img.naturalHeight || img.height);
  ctx2d(c).drawImage(img, 0, 0);
  return c;
}

export function serializeProject(): ProjectFile {
  const s = getState();
  const layers: SerializedLayer[] = s.doc.layers.map((l) => ({
    ...l,
    canvas: toUrl(l.canvas),
    mask: l.mask ? toUrl(l.mask) : null,
    smart: l.smart ? { source: toUrl(l.smart.source), w: l.smart.w, h: l.smart.h, originalType: l.smart.originalType } : undefined,
    frame: l.frame ? { ...l.frame, content: l.frame.content ? toUrl(l.frame.content) : null } : undefined,
  }));
  return {
    format: FORMAT,
    version: VERSION,
    savedAt: new Date().toISOString(),
    colors: { fg: s.fg, bg: s.bg },
    doc: { ...s.doc, layers },
  };
}

/** JSON costruito a parti (un livello per volta): evita il limite di lunghezza delle stringhe sui progetti grandi. */
export async function projectBlob(): Promise<Blob> {
  const { doc, ...head } = serializeProject();
  const { layers, ...meta } = doc;
  const metaJson = JSON.stringify(meta);
  const parts: string[] = [JSON.stringify(head).slice(0, -1), ',"doc":', metaJson.slice(0, -1), metaJson.length > 2 ? ',' : '', '"layers":['];
  layers.forEach((l, i) => parts.push(i ? ',' : '', JSON.stringify(l)));
  parts.push(']}}');
  return new Blob(parts, { type: 'application/json' });
}

export async function saveProject(): Promise<void> {
  const s = getState();
  const name = `${sanitizeName(s.doc.name)}.json`;
  try {
    const blob = await projectBlob();
    const res = await saveBlobWithPicker(blob, name, 'Progetto PhotoForge', { 'application/json': ['.json'] });
    if (res === 'cancelled') return;
    if (res === 'unsupported' && !(await downloadBlob(blob, name))) return;
    s.toast('success', `Progetto salvato: ${name}`);
  } catch (e) {
    s.toast('error', `Salvataggio non riuscito: ${e instanceof Error ? e.message : String(e)}. Il lavoro è ancora aperto: riprova o esporta come PSD.`);
  }
}

export async function deserializeProject(data: ProjectFile): Promise<EditorDocument> {
  if (data.format !== FORMAT || !data.doc || !Array.isArray(data.doc.layers)) {
    throw new Error('File .json non valido: non è un progetto PhotoForge.');
  }
  const layers: Layer[] = [];
  for (const sl of data.doc.layers) {
    const canvas = await fromUrl(sl.canvas);
    const layer: Layer = {
      ...(sl as unknown as Layer),
      id: sl.id || uid('ly'),
      filters: { ...DEFAULT_FILTERS, ...(sl.filters ?? {}) },
      canvas,
      mask: sl.mask ? await fromUrl(sl.mask) : null,
      version: nextVersion(),
      smart: sl.smart ? { ...sl.smart, source: await fromUrl(sl.smart.source) } : undefined,
      frame: sl.frame ? { ...sl.frame, content: sl.frame.content ? await fromUrl(sl.frame.content) : null } : undefined,
    };
    if (layer.type === 'text' || layer.type === 'shape') layer.canvas = renderLayerContent(layer);
    layers.push(layer);
  }
  return normalizeDoc(data.doc, layers);
}

/** Valori di default per i campi assenti in progetti vecchi o modificati a mano. */
function normalizeDoc(raw: ProjectFile['doc'], layers: Layer[]): EditorDocument {
  const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const width = Number(raw.width) > 0 ? Number(raw.width) : 1280;
  const height = Number(raw.height) > 0 ? Number(raw.height) : 720;
  let artboards = arr<Artboard>(raw.artboards);
  if (!artboards.length) artboards = [createArtboard('Tavola 1', 0, 0, width, height, 'transparent')];
  return {
    ...raw,
    id: raw.id || uid('doc'),
    name: typeof raw.name === 'string' && raw.name ? raw.name : 'Progetto',
    width,
    height,
    colorProfile: raw.colorProfile === 'display-p3' || raw.colorProfile === 'cmyk-sim' ? raw.colorProfile : 'srgb',
    softProof: !!raw.softProof,
    artboards,
    groups: arr<LayerGroup>(raw.groups),
    paths: arr<PathData>(raw.paths),
    slices: arr<SliceRect>(raw.slices),
    layers,
  };
}

export async function loadProjectFile(file: File): Promise<void> {
  const s = getState();
  let data: ProjectFile;
  try {
    data = JSON.parse(await file.text()) as ProjectFile;
  } catch {
    throw new Error(`"${file.name}" non è un JSON valido.`);
  }
  const doc = await deserializeProject(data);
  s.loadDocument(doc, 'Apri progetto');
  if (data.colors) {
    s.setFg(data.colors.fg);
    s.setBg(data.colors.bg);
  }
  s.toast('success', `Progetto "${doc.name}" caricato (${doc.layers.length} livelli).`);
}

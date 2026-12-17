import type { EditorDocument, Layer } from '../types/document';
import { DEFAULT_FILTERS } from '../types/document';
import { createCanvas, ctx2d, downloadBlob, loadImage, nextVersion, uid } from '../engine/canvasUtils';
import { renderLayerContent } from '../engine/layerRender';
import { getState } from '../state/useEditorStore';
import { sanitizeName } from './imageIO';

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

async function fromUrl(url: string): Promise<HTMLCanvasElement> {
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

export async function projectBlob(): Promise<Blob> {
  return new Blob([JSON.stringify(serializeProject())], { type: 'application/json' });
}

export async function saveProject(): Promise<void> {
  const s = getState();
  const blob = await projectBlob();
  const name = `${sanitizeName(s.doc.name)}.json`;
  const { saveBlobWithPicker } = await import('./fileSystem');
  const res = await saveBlobWithPicker(blob, name, 'Progetto PhotoForge', { 'application/json': ['.json'] });
  if (res === 'cancelled') return;
  if (res === 'unsupported') downloadBlob(blob, name);
  s.toast('success', `Progetto salvato: ${name}`);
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
  return { ...data.doc, layers };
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

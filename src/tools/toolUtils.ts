import type { Layer } from '../types/document';
import type { Point } from '../types/tools';
import { requestRender } from '../engine/canvasEngine';
import { editsMask } from '../state/maskActions';
import { getState } from '../state/useEditorStore';

/** Informazioni sul puntatore passate agli strumenti. */
export interface ToolPointer {
  x: number; // coordinate mondo
  y: number;
  sx: number; // coordinate schermo (relative alla vista)
  sy: number;
  shift: boolean;
  alt: boolean;
  ctrl: boolean;
  button: number;
  pressure: number;
}

export interface ToolHandler {
  down?(p: ToolPointer): void;
  move?(p: ToolPointer): void;
  up?(p: ToolPointer): void;
  hover?(p: ToolPointer): void;
  dblclick?(p: ToolPointer): void;
  /** Invio: conferma; true se gestito */
  enter?(): boolean;
  /** Esc: annulla; true se gestito */
  cancel?(): boolean;
}

/** Coordinate locali del livello (i livelli raster hanno rotazione 0). */
export function toLocal(layer: Layer, p: Point): Point {
  return { x: p.x - layer.x, y: p.y - layer.y };
}

/** Canvas bersaglio del pennello: maschera se in modifica maschera, altrimenti pixel. */
export function paintTarget(layer: Layer): HTMLCanvasElement {
  return editsMask(layer) ? (layer.mask as HTMLCanvasElement) : layer.canvas;
}

/** Aggiorna l'anteprima dal vivo durante un tratto (senza toccare lo stato React). */
export function liveUpdate(layer: Layer): void {
  requestRender(layer.id);
}

/** Conclude una modifica pixel: nuova versione livello + voce di cronologia. */
export function finishEdit(layer: Layer, label: string): void {
  const s = getState();
  s.touchLayer(layer.id);
  requestRender(layer.id);
  s.commit(label);
}

/** Colore per la modifica maschera: bianco rivela, nero nasconde (luminanza). */
export function maskPaintColor(hex: string): { erase: boolean; alpha: number } {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum >= 0.5 ? { erase: false, alpha: lum } : { erase: true, alpha: 1 - lum };
}

/** Livello visibile più in alto sotto il punto (test su box ruotato e alpha per i raster). */
export function layerAt(p: Point, filter?: (l: Layer) => boolean): Layer | null {
  const s = getState();
  const layers = s.doc.layers;
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i];
    if (!l.visible || (filter && !filter(l))) continue;
    const g = s.doc.groups.find((gg) => gg.id === l.groupId);
    if (g && !g.visible) continue;
    const w = l.canvas.width;
    const h = l.canvas.height;
    const cx = l.x + w / 2;
    const cy = l.y + h / 2;
    const cos = Math.cos(-l.rotation);
    const sin = Math.sin(-l.rotation);
    const dx = p.x - cx;
    const dy = p.y - cy;
    const lx = dx * cos - dy * sin + w / 2;
    const ly = dx * sin + dy * cos + h / 2;
    if (lx < 0 || ly < 0 || lx >= w || ly >= h) continue;
    if (l.type === 'raster' || l.type === 'smart') {
      const a = l.canvas.getContext('2d')?.getImageData(Math.floor(lx), Math.floor(ly), 1, 1).data[3] ?? 0;
      if (a < 10) continue;
    }
    return l;
  }
  return null;
}

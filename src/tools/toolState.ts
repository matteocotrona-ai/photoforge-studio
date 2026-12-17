import type { Point } from '../types/tools';

/**
 * Stato transitorio degli strumenti letto dal renderer degli overlay a ogni frame
 * (anteprime di trascinamento, punti lazo, linea sfumatura, sorgente timbro...).
 * Non è reattivo per evitare re-render React durante i trascinamenti.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const overlay = {
  marquee: null as null | (Rect & { ellipse: boolean }),
  lassoPts: [] as Point[],
  lassoLive: null as Point | null,
  gradient: null as null | { x1: number; y1: number; x2: number; y2: number },
  shapeDraft: null as null | (Rect & { kind: string }),
  frameDraft: null as null | (Rect & { ellipse: boolean }),
  artboardDraft: null as Rect | null,
  sliceDraft: null as Rect | null,
  cloneSource: null as Point | null,
  cloneOffset: null as Point | null,
  brushPos: null as Point | null,
  penHover: null as Point | null,
  patchDelta: null as Point | null,
  quickSelectPath: [] as Point[],
};

export function resetOverlay(): void {
  overlay.marquee = null;
  overlay.lassoPts = [];
  overlay.lassoLive = null;
  overlay.gradient = null;
  overlay.shapeDraft = null;
  overlay.frameDraft = null;
  overlay.artboardDraft = null;
  overlay.sliceDraft = null;
  overlay.penHover = null;
  overlay.patchDelta = null;
  overlay.quickSelectPath = [];
}

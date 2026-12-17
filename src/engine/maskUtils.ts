import { createCanvas, ctx2d } from './canvasUtils';

/** Operazioni geometriche sulle maschere di livello (alpha = visibilità). */

/** Ridimensiona la maschera alle nuove dimensioni del contenuto (stessa area, scala diversa). */
export function resampleMask(mask: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  const out = createCanvas(Math.max(1, w), Math.max(1, h));
  const ctx = ctx2d(out);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(mask, 0, 0, out.width, out.height);
  return out;
}

/**
 * Mantiene la maschera ferma nel documento quando il canvas del livello cambia posizione o dimensioni:
 * l'area già coperta conserva i suoi valori, l'area nuova è visibile (bianca), come in Photoshop.
 */
export function reanchorMask(
  mask: HTMLCanvasElement,
  oldPos: { x: number; y: number },
  next: { x: number; y: number; w: number; h: number },
): HTMLCanvasElement {
  const out = createCanvas(Math.max(1, next.w), Math.max(1, next.h));
  const ctx = ctx2d(out);
  const ox = oldPos.x - next.x;
  const oy = oldPos.y - next.y;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.clearRect(ox, oy, mask.width, mask.height);
  ctx.drawImage(mask, ox, oy);
  return out;
}

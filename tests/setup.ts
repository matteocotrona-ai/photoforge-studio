/** Primitive geometriche del browser assenti in jsdom: prese da @napi-rs/canvas. */
import { DOMMatrix, DOMPoint, ImageData, Path2D } from '@napi-rs/canvas';

const g = globalThis as Record<string, unknown>;
if (typeof g.DOMMatrix === 'undefined') g.DOMMatrix = DOMMatrix;
if (typeof g.DOMPoint === 'undefined') g.DOMPoint = DOMPoint;
if (typeof g.Path2D === 'undefined') g.Path2D = Path2D;
if (typeof g.ImageData === 'undefined') g.ImageData = ImageData;

/**
 * jsdom non decodifica gli URL blob: e non ha createImageBitmap. Nei test DOM lo emuliamo passando
 * per un data URL (che jsdom carica con resources: 'usable') e restituendo un canvas con close().
 */
if (typeof window !== 'undefined' && typeof g.createImageBitmap === 'undefined') {
  g.createImageBitmap = async (blob: Blob) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('decodifica non riuscita'));
      img.src = `data:${blob.type || 'image/png'};base64,${btoa(bin)}`;
    });
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    c.getContext('2d')?.drawImage(img, 0, 0);
    return Object.assign(c, { close: () => undefined });
  };
}

/** jsdom non implementa lo scorrimento: nei test basta che la chiamata esista. */
if (typeof window !== 'undefined' && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => undefined;
}

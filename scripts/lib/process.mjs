import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { loadEngine, makeImageData } from './engine.mjs';
import { extensionOf } from './files.mjs';

/** Elaborazione di una singola immagine: lettura, ridimensionamento, regolazioni, sfondo, salvataggio. */

/** Regolazioni finali: quelle del preset, poi luminosità, saturazione e scala di grigi della riga di comando. */
export function buildFilters(defaults, settings) {
  const f = { ...defaults, ...(settings.adjustments ?? {}) };
  if (settings.brightness !== undefined) f.brightness = settings.brightness;
  if (settings.saturation !== undefined) f.saturation = settings.saturation;
  if (settings.grayscale) f.grayscale = 100;
  return f;
}

/** Formato di uscita: quello richiesto, altrimenti lo stesso del file (PNG per i formati non scrivibili). */
export function outputFormat(settings, inputPath) {
  let format = settings.format;
  if (!format) {
    const ext = extensionOf(inputPath);
    format = ext === 'jpeg' ? 'jpg' : ['png', 'jpg', 'webp'].includes(ext) ? ext : 'png';
  }
  // il JPG non ha trasparenza: con lo sfondo rimosso si salva in PNG per non perderla
  if (format === 'jpg' && settings.removeBackground) return { format: 'png', note: 'salvato in PNG per conservare la trasparenza' };
  return { format, note: '' };
}

async function readPixels(path) {
  if (extensionOf(path) === 'psd') {
    const { initializeCanvas, readPsd } = await import('ag-psd');
    // in Node non c'è un canvas: ag-psd lavora su ImageData semplici (useImageData)
    initializeCanvas(
      () => {
        throw new Error('questo PSD richiede un canvas; aprilo nell\'editor ed esportalo in PNG');
      },
      undefined,
      (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    );
    const buf = await readFile(path);
    const psd = readPsd(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), {
      skipLayerImageData: true,
      skipThumbnail: true,
      useImageData: true,
    });
    if (!psd.imageData) throw new Error('PSD senza immagine composita: salvalo in Photoshop con "Massimizza compatibilità"');
    const { data, width, height } = psd.imageData;
    return sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width, height, channels: 4 } });
  }
  // rotate() senza argomenti applica l'orientamento EXIF, come fa il browser all'apertura
  return sharp(path, { failOn: 'error', animated: false }).rotate();
}

/** Elabora un file e restituisce il buffer codificato nel formato di uscita. */
export async function processImage(path, settings, format) {
  const engine = await loadEngine();
  let img = await readPixels(path);
  if (settings.resize > 0) img = img.resize({ width: settings.resize, height: settings.resize, fit: 'inside', withoutEnlargement: true });
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let pixels = makeImageData(data, info.width, info.height);

  const filters = buildFilters(engine.DEFAULT_FILTERS, settings);
  if (!engine.isDefaultFilters(filters)) pixels = engine.applyFiltersToImageData(pixels, filters);
  if (settings.cmykProof) engine.applySoftProof(pixels);
  if (settings.removeBackground) {
    const mask = engine.removeBackgroundLocal(pixels);
    const d = pixels.data;
    for (let i = 0; i < mask.length; i++) d[i * 4 + 3] = Math.round((d[i * 4 + 3] * mask[i]) / 255);
  }

  const out = sharp(Buffer.from(pixels.data.buffer, pixels.data.byteOffset, pixels.data.byteLength), {
    raw: { width: pixels.width, height: pixels.height, channels: 4 },
  });
  if (format === 'jpg') return out.flatten({ background: '#ffffff' }).jpeg({ quality: settings.quality, mozjpeg: true }).toBuffer();
  if (format === 'webp') return out.webp({ quality: settings.quality, alphaQuality: 100 }).toBuffer();
  return out.png({ compressionLevel: 9 }).toBuffer();
}

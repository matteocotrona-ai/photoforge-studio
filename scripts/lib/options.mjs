import { readFile } from 'node:fs/promises';

/** Opzioni della riga di comando e lettura del preset esportato dall'editor. */

export const USAGE = `Uso: npm run batch -- --input <cartella> --output <cartella> [opzioni]

Elabora tutte le immagini di una cartella con il motore di PhotoForge Studio Pro.

Opzioni:
  --input <cartella>     cartella con le immagini da elaborare (obbligatoria)
  --output <cartella>    cartella dei risultati, diversa da quella di input (obbligatoria)
  --format <png|jpg|webp> formato di uscita (predefinito: quello del file, PNG per gli altri)
  --quality <1-100>      qualità per JPG e WebP (predefinita 90)
  --resize <pixel>       lato massimo; le immagini più piccole non vengono ingrandite
  --brightness <-100..100>  luminosità, come nel pannello Regolazioni
  --saturation <-100..100>  saturazione, come nel pannello Regolazioni
  --grayscale            converte in scala di grigi
  --remove-bg            rimuove lo sfondo (motore locale, nessuna rete)
  --cmyk-proof           applica la simulazione di stampa CMYK
  --suffix <testo>       aggiunto al nome dei file (es. -web)
  --recursive            elabora anche le sottocartelle e ne mantiene la struttura
  --preset <file.json>   preset salvato da Cartella > Batch > Salva preset;
                         le opzioni scritte qui hanno la precedenza sul preset
  --help                 mostra questo aiuto

Esempio:
  npm run batch -- --input ./foto --output ./web --format webp --quality 80 --resize 1600`;

export class UsageError extends Error {}

const VALUE_OPTIONS = new Set(['input', 'output', 'format', 'quality', 'resize', 'brightness', 'saturation', 'suffix', 'preset']);
const FLAG_OPTIONS = new Set(['grayscale', 'remove-bg', 'cmyk-proof', 'recursive', 'help']);
const FORMATS = ['png', 'jpg', 'webp'];
const LAYERED_FORMATS = ['psd', 'tif', 'tiff'];

function toNumber(name, raw, min, max) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) throw new UsageError(`--${name} deve essere un numero tra ${min} e ${max} (ricevuto "${raw}").`);
  return n;
}

/** Legge argv (senza "node" e lo script). Lancia UsageError per opzioni sconosciute o valori errati. */
export function parseArgs(argv) {
  const raw = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) throw new UsageError(`Argomento inatteso "${token}": le opzioni iniziano con --.`);
    const [name, inline] = token.slice(2).split(/=(.*)/s);
    if (FLAG_OPTIONS.has(name)) {
      if (inline !== undefined) throw new UsageError(`--${name} non accetta un valore.`);
      raw[name] = true;
    } else if (VALUE_OPTIONS.has(name)) {
      const value = inline ?? argv[++i];
      if (value === undefined || (inline === undefined && value.startsWith('--'))) throw new UsageError(`--${name} richiede un valore.`);
      raw[name] = value;
    } else {
      throw new UsageError(`Opzione sconosciuta --${name}.`);
    }
  }
  if (raw.help) return { help: true };
  if (!raw.input || !raw.output) throw new UsageError('Indica sia --input sia --output.');
  if (raw.format && !FORMATS.includes(raw.format.toLowerCase().replace('jpeg', 'jpg')))
    throw new UsageError(`--format accetta ${FORMATS.join(', ')} (ricevuto "${raw.format}").`);
  return {
    help: false,
    input: raw.input,
    output: raw.output,
    preset: raw.preset,
    recursive: Boolean(raw.recursive),
    format: raw.format?.toLowerCase().replace('jpeg', 'jpg'),
    quality: raw.quality !== undefined ? Math.round(toNumber('quality', raw.quality, 1, 100)) : undefined,
    resize: raw.resize !== undefined ? Math.round(toNumber('resize', raw.resize, 1, 30000)) : undefined,
    brightness: raw.brightness !== undefined ? toNumber('brightness', raw.brightness, -100, 100) : undefined,
    saturation: raw.saturation !== undefined ? toNumber('saturation', raw.saturation, -100, 100) : undefined,
    grayscale: raw.grayscale ? true : undefined,
    removeBackground: raw['remove-bg'] ? true : undefined,
    cmykProof: raw['cmyk-proof'] ? true : undefined,
    suffix: raw.suffix,
  };
}

/** Legge il preset JSON scritto dall'editor (batchPresetJson) e ne verifica i campi. */
export async function readPreset(path) {
  let data;
  try {
    data = JSON.parse(await readFile(path, 'utf8'));
  } catch (e) {
    throw new UsageError(`Preset non leggibile (${path}): ${e.code === 'ENOENT' ? 'il file non esiste' : 'non è un JSON valido'}. Salvalo di nuovo da Cartella > Batch > Salva preset.`);
  }
  if (!data || typeof data !== 'object') throw new UsageError(`Preset non valido (${path}): atteso un oggetto JSON.`);
  const preset = {};
  if (data.format !== undefined) {
    const format = String(data.format).toLowerCase().replace('jpeg', 'jpg');
    if (FORMATS.includes(format)) preset.format = format;
    else if (LAYERED_FORMATS.includes(format)) {
      // i preset dello Script per Photoshop possono indicare PSD/TIFF: la CLI scrive immagini piatte
      preset.format = 'png';
      preset.formatNote = `Il preset indica ${format.toUpperCase()}: la CLI salva immagini piatte in PNG.`;
    } else throw new UsageError(`Preset non valido: formato "${data.format}" (ammessi ${[...FORMATS, ...LAYERED_FORMATS].join(', ')}).`);
  }
  if (typeof data.quality === 'number') preset.quality = Math.round(Math.min(100, Math.max(1, data.quality)));
  if (typeof data.maxSize === 'number' && data.maxSize > 0) preset.resize = Math.round(data.maxSize);
  if (typeof data.suffix === 'string') preset.suffix = data.suffix;
  if (data.removeBackground === true) preset.removeBackground = true;
  if (data.grayscale === true) preset.grayscale = true;
  if (data.cmykProof === true) preset.cmykProof = true;
  if (data.adjustments && typeof data.adjustments === 'object') preset.adjustments = data.adjustments;
  return preset;
}

/** Unisce preset e riga di comando: i valori espliciti della riga di comando vincono. */
export function mergeSettings(preset, cli) {
  const merged = { ...preset };
  for (const [key, value] of Object.entries(cli)) if (value !== undefined) merged[key] = value;
  return {
    input: merged.input,
    output: merged.output,
    recursive: Boolean(merged.recursive),
    format: merged.format,
    quality: merged.quality ?? 90,
    resize: merged.resize ?? 0,
    suffix: merged.suffix ?? '',
    removeBackground: Boolean(merged.removeBackground),
    cmykProof: Boolean(merged.cmykProof),
    grayscale: Boolean(merged.grayscale),
    brightness: merged.brightness,
    saturation: merged.saturation,
    adjustments: merged.adjustments ?? null,
  };
}

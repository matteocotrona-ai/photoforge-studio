import { readdir } from 'node:fs/promises';
import { basename, extname, isAbsolute, join, relative, resolve } from 'node:path';

/** Ricerca dei file da elaborare e nomi di uscita senza sovrascritture. */

export const INPUT_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'tif', 'tiff', 'psd'];
/** Stessa cartella di servizio usata dal batch dell'editor: non viene mai rielaborata. */
export const OUTPUT_DIR = 'photoforge-output';

export function extensionOf(path) {
  return extname(path).slice(1).toLowerCase();
}

export function isInside(child, parent) {
  const rel = relative(resolve(parent), resolve(child));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/** Elenca le immagini supportate; con recursive scende nelle sottocartelle saltando quella di uscita. */
export async function listImages(inputDir, { recursive, outputDir }) {
  const found = [];
  const walk = async (dir) => {
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) {
        if (!recursive || e.name === OUTPUT_DIR || resolve(full) === resolve(outputDir)) continue;
        await walk(full);
      } else if (e.isFile() && INPUT_EXTENSIONS.includes(extensionOf(e.name))) {
        found.push({ path: full, rel: relative(inputDir, full) });
      }
    }
  };
  await walk(inputDir);
  return found;
}

/** Nome libero nella cartella di destinazione: "foto.webp", poi "foto-2.webp", "foto-3.webp"… */
export function uniqueName(used, dir, base, ext) {
  for (let n = 1; ; n++) {
    const name = `${base}${n > 1 ? `-${n}` : ''}.${ext}`;
    const key = join(dir, name).toLowerCase();
    if (!used.has(key)) {
      used.add(key);
      return name;
    }
  }
}

/** Registra i file già presenti in una cartella di destinazione, per non sovrascriverli. */
export async function rememberExisting(used, dir) {
  try {
    for (const name of await readdir(dir)) used.add(join(dir, name).toLowerCase());
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
}

export function baseName(path) {
  return basename(path, extname(path));
}

#!/usr/bin/env node
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { baseName, isInside, listImages, rememberExisting, uniqueName } from './lib/files.mjs';
import { mergeSettings, parseArgs, readPreset, USAGE, UsageError } from './lib/options.mjs';
import { outputFormat, processImage } from './lib/process.mjs';

/**
 * Elaborazione batch da riga di comando (equivalente al pannello Cartella > Batch dell'editor).
 * Codici di uscita: 0 tutto riuscito, 1 almeno un file non elaborato o errore, 2 opzioni errate.
 */

/** Problema con le cartelle indicate: si mostra il messaggio senza l'aiuto completo. */
class FolderError extends Error {}

async function checkFolders(settings) {
  const input = resolve(settings.input);
  const output = resolve(settings.output);
  let info;
  try {
    info = await stat(input);
  } catch {
    throw new FolderError(`La cartella di input "${settings.input}" non esiste. Controlla il percorso.`);
  }
  if (!info.isDirectory()) throw new FolderError(`"${settings.input}" è un file: --input deve indicare una cartella.`);
  if (input === output) throw new FolderError('La cartella di output deve essere diversa da quella di input, per non sovrascrivere gli originali.');
  if (settings.recursive && isInside(output, input))
    console.log('Nota: la cartella di output è dentro quella di input e non verrà rielaborata.');
  return { input, output };
}

function describe(settings) {
  const steps = [];
  if (settings.resize) steps.push(`lato massimo ${settings.resize} px`);
  if (settings.adjustments) steps.push('regolazioni del preset');
  if (settings.brightness !== undefined) steps.push(`luminosità ${settings.brightness}`);
  if (settings.saturation !== undefined) steps.push(`saturazione ${settings.saturation}`);
  if (settings.grayscale) steps.push('scala di grigi');
  if (settings.cmykProof) steps.push('simulazione CMYK');
  if (settings.removeBackground) steps.push('rimozione sfondo');
  return steps.length ? steps.join(', ') : 'solo conversione';
}

async function main(argv) {
  const cli = parseArgs(argv);
  if (cli.help) {
    console.log(USAGE);
    return 0;
  }
  const preset = cli.preset ? await readPreset(cli.preset) : {};
  if (preset.formatNote && !cli.format) console.log(preset.formatNote);
  const settings = mergeSettings(preset, cli);
  const { input, output } = await checkFolders(settings);
  const files = await listImages(input, { recursive: settings.recursive, outputDir: output });
  if (!files.length) {
    console.log(`Nessuna immagine trovata in "${settings.input}"${settings.recursive ? '' : ' (usa --recursive per includere le sottocartelle)'}.`);
    return 0;
  }
  console.log(`Elaborazione di ${files.length} file: ${describe(settings)}.`);
  const used = new Set();
  const seenDirs = new Set();
  let failed = 0;
  for (const [index, file] of files.entries()) {
    const destDir = join(output, dirname(file.rel));
    const { format, note } = outputFormat(settings, file.path);
    const prefix = `[${index + 1}/${files.length}] ${file.rel}`;
    try {
      if (!seenDirs.has(destDir)) {
        await mkdir(destDir, { recursive: true });
        await rememberExisting(used, destDir);
        seenDirs.add(destDir);
      }
      const buffer = await processImage(file.path, settings, format);
      const name = uniqueName(used, destDir, `${baseName(file.path)}${settings.suffix}`, format);
      await writeFile(join(destDir, name), buffer);
      console.log(`${prefix} → ${join(dirname(file.rel), name)}${note ? ` (${note})` : ''}`);
    } catch (e) {
      failed++;
      console.error(`${prefix}: non elaborato. ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const ok = files.length - failed;
  console.log(`Completato: ${ok} file salvati in "${settings.output}"${failed ? `, ${failed} non elaborati (vedi sopra)` : ''}.`);
  return failed ? 1 : 0;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (e) => {
    if (e instanceof UsageError) {
      console.error(`${e.message}\n\n${USAGE}`);
      process.exitCode = 2;
      return;
    }
    if (e instanceof FolderError) {
      console.error(e.message);
      process.exitCode = 1;
      return;
    }
    console.error(`Elaborazione interrotta: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  },
);

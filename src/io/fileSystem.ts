import type { FileKind, LocalFileEntry, LocalFolder } from '../types/workspace';
import { uid } from '../engine/canvasUtils';

/** Cartelle e file locali: File System Access API con fallback <input webkitdirectory>. */

type PermissionMode = { mode: 'read' | 'readwrite' };
interface DirHandleExt extends FileSystemDirectoryHandle {
  values(): AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
  queryPermission?(d: PermissionMode): Promise<PermissionState>;
  requestPermission?(d: PermissionMode): Promise<PermissionState>;
}
interface SavePickerOpts {
  suggestedName?: string;
  types?: { description: string; accept: Record<string, string[]> }[];
}
interface FsWindow {
  showDirectoryPicker?: (o?: PermissionMode & { id?: string }) => Promise<FileSystemDirectoryHandle>;
  showSaveFilePicker?: (o?: SavePickerOpts) => Promise<FileSystemFileHandle>;
}

const fsWindow = () => window as unknown as FsWindow;

/** Sottocartella in cui l'elaborazione batch scrive i risultati: non va rielencata come sorgente. */
export const OUTPUT_DIR = 'photoforge-output';

export function isFsAccessSupported(): boolean {
  return typeof fsWindow().showDirectoryPicker === 'function';
}

export function classify(name: string): FileKind {
  if (/\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(name)) return 'image';
  if (/\.psd$/i.test(name)) return 'psd';
  if (/\.json$/i.test(name)) return 'project';
  return 'other';
}

async function listDir(dir: DirHandleExt, path: string, recursive: boolean, out: LocalFileEntry[], depth = 0): Promise<void> {
  for await (const h of dir.values()) {
    if (h.kind === 'file') {
      const kind = classify(h.name);
      if (kind === 'other') continue;
      let file: File;
      try {
        file = await (h as FileSystemFileHandle).getFile();
      } catch {
        // file bloccato o rimosso durante la lettura: lo si salta senza perdere il resto della cartella
        continue;
      }
      out.push({ id: uid('f'), name: h.name, path: `${path}${h.name}`, kind, size: file.size, lastModified: file.lastModified, handle: h as FileSystemFileHandle, file: null });
    } else if (recursive && depth < 4 && !h.name.startsWith('.') && !(depth === 0 && h.name === OUTPUT_DIR)) {
      await listDir(h as DirHandleExt, `${path}${h.name}/`, recursive, out, depth + 1);
    }
  }
}

export class FolderAccessError extends Error {
  constructor(
    message: string,
    public reason: 'denied' | 'unsupported' | 'cancelled' | 'failed',
  ) {
    super(message);
  }
}

/** Apre una cartella: File System Access API se disponibile, altrimenti input webkitdirectory. */
export async function openFolder(recursive = true): Promise<LocalFolder> {
  const picker = fsWindow().showDirectoryPicker;
  if (picker) {
    let handle: FileSystemDirectoryHandle;
    try {
      handle = await picker({ mode: 'readwrite', id: 'photoforge' });
    } catch (e) {
      const name = (e as DOMException)?.name;
      if (name === 'AbortError') throw new FolderAccessError('Selezione cartella annullata.', 'cancelled');
      if (name === 'SecurityError' || name === 'NotAllowedError') throw new FolderAccessError('Permesso di accesso alla cartella negato.', 'denied');
      // in iframe o contesti senza permesso: si tenta il fallback
      return openFolderFallback();
    }
    const entries: LocalFileEntry[] = [];
    await listDir(handle as DirHandleExt, '', recursive, entries);
    const writable = (await (handle as DirHandleExt).queryPermission?.({ mode: 'readwrite' })) === 'granted';
    return { name: handle.name, handle, entries: sortEntries(entries), writable, source: 'fs-access' };
  }
  return openFolderFallback();
}

function sortEntries(e: LocalFileEntry[]): LocalFileEntry[] {
  return e.sort((a, b) => a.path.localeCompare(b.path, 'it', { numeric: true }));
}

/** Fallback: <input type="file" webkitdirectory directory multiple /> (sola lettura). */
export function openFolderFallback(): Promise<LocalFolder> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.setAttribute('webkitdirectory', '');
    input.setAttribute('directory', '');
    if (!('webkitdirectory' in input)) {
      reject(new FolderAccessError('Il browser non supporta la selezione di cartelle.', 'unsupported'));
      return;
    }
    input.onchange = () => {
      const files = input.files ? Array.from(input.files) : [];
      if (!files.length) {
        reject(new FolderAccessError('Nessun file selezionato.', 'cancelled'));
        return;
      }
      const rel = (f: File) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      const root = rel(files[0]).split('/')[0] || 'Cartella';
      const entries: LocalFileEntry[] = files
        .filter((f) => classify(f.name) !== 'other' && rel(f).split('/')[1] !== OUTPUT_DIR)
        .map((f) => ({
          id: uid('f'),
          name: f.name,
          path: rel(f).split('/').slice(1).join('/') || f.name,
          kind: classify(f.name),
          size: f.size,
          lastModified: f.lastModified,
          handle: null,
          file: f,
        }));
      resolve({ name: root, handle: null, entries: sortEntries(entries), writable: false, source: 'input-fallback' });
    };
    input.addEventListener('cancel', () => reject(new FolderAccessError('Selezione cartella annullata.', 'cancelled')));
    input.click();
  });
}

export async function readEntry(entry: LocalFileEntry): Promise<File> {
  if (entry.file) return entry.file;
  if (entry.handle) return entry.handle.getFile();
  throw new Error(`File non accessibile: ${entry.name}`);
}

export async function ensureWritable(folder: LocalFolder): Promise<boolean> {
  const h = folder.handle as DirHandleExt | null;
  if (!h) return false;
  if ((await h.queryPermission?.({ mode: 'readwrite' })) === 'granted') return true;
  return (await h.requestPermission?.({ mode: 'readwrite' })) === 'granted';
}

/** Scrive un file in una sottocartella della cartella aperta (creandola se necessario). */
export async function writeToFolder(folder: LocalFolder, subdir: string, name: string, blob: Blob): Promise<void> {
  if (!folder.handle) throw new Error('Cartella in sola lettura');
  let dir: FileSystemDirectoryHandle = folder.handle;
  for (const part of subdir.split('/').filter(Boolean)) dir = await dir.getDirectoryHandle(part, { create: true });
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await (fh as FileSystemFileHandle & { createWritable(): Promise<FileSystemWritableFileStream> }).createWritable();
  await w.write(blob);
  await w.close();
}

export async function refreshFolder(folder: LocalFolder): Promise<LocalFolder> {
  if (!folder.handle) return folder;
  const entries: LocalFileEntry[] = [];
  await listDir(folder.handle as DirHandleExt, '', true, entries);
  return { ...folder, entries: sortEntries(entries) };
}

export type SaveResult = 'saved' | 'cancelled' | 'unsupported';

/** Salvataggio con showSaveFilePicker; 'unsupported' => il chiamante usa il download classico. */
export async function saveBlobWithPicker(blob: Blob, suggestedName: string, description: string, accept: Record<string, string[]>): Promise<SaveResult> {
  const picker = fsWindow().showSaveFilePicker;
  if (!picker) return 'unsupported';
  try {
    const fh = await picker({ suggestedName, types: [{ description, accept }] });
    const w = await (fh as FileSystemFileHandle & { createWritable(): Promise<FileSystemWritableFileStream> }).createWritable();
    await w.write(blob);
    await w.close();
    return 'saved';
  } catch (e) {
    if ((e as DOMException)?.name === 'AbortError') return 'cancelled';
    return 'unsupported';
  }
}

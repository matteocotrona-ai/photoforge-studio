/** Directory handle in memoria che imita la File System Access API (lettura, scrittura, sottocartelle). */
export interface MemDir {
  kind: 'directory';
  name: string;
  files: Map<string, Blob | 'broken'>;
  dirs: Map<string, MemDir>;
  values(): AsyncIterable<unknown>;
  getDirectoryHandle(name: string, o?: { create?: boolean }): Promise<MemDir>;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<unknown>;
  queryPermission(): Promise<PermissionState>;
  requestPermission(): Promise<PermissionState>;
}

function fileHandle(dir: MemDir, name: string) {
  return {
    kind: 'file' as const,
    name,
    async getFile(): Promise<File> {
      const b = dir.files.get(name);
      if (!b || b === 'broken') throw new DOMException('Il file è bloccato da un altro programma', 'NotReadableError');
      return new File([b], name, { type: b.type, lastModified: 0 });
    },
    async createWritable() {
      let data: Blob = new Blob();
      return {
        write: async (b: Blob) => void (data = b),
        close: async () => void dir.files.set(name, data),
      };
    },
  };
}

export function memDir(name: string): MemDir {
  const d: MemDir = {
    kind: 'directory',
    name,
    files: new Map(),
    dirs: new Map(),
    async *values() {
      for (const n of d.files.keys()) yield fileHandle(d, n);
      for (const sub of d.dirs.values()) yield sub;
    },
    async getDirectoryHandle(n, o) {
      let sub = d.dirs.get(n);
      if (!sub) {
        if (!o?.create) throw new DOMException('assente', 'NotFoundError');
        sub = memDir(n);
        d.dirs.set(n, sub);
      }
      return sub;
    },
    async getFileHandle(n, o) {
      if (!d.files.has(n)) {
        if (!o?.create) throw new DOMException('assente', 'NotFoundError');
        d.files.set(n, new Blob());
      }
      return fileHandle(d, n);
    },
    queryPermission: async () => 'granted',
    requestPermission: async () => 'granted',
  };
  return d;
}

export type FileKind = 'image' | 'psd' | 'project' | 'other';

export interface LocalFileEntry {
  id: string;
  name: string;
  path: string;
  kind: FileKind;
  size: number;
  lastModified: number;
  handle: FileSystemFileHandle | null;
  file: File | null;
}

export interface LocalFolder {
  name: string;
  handle: FileSystemDirectoryHandle | null;
  entries: LocalFileEntry[];
  writable: boolean;
  source: 'fs-access' | 'input-fallback';
}

export type BatchAction =
  | 'convert'
  | 'resize'
  | 'remove-bg'
  | 'apply-adjustments'
  | 'grayscale'
  | 'cmyk-proof';

export type ExportFormat = 'png' | 'jpg' | 'webp' | 'psd';

export interface BatchJob {
  id: string;
  action: BatchAction;
  format: Exclude<ExportFormat, 'psd'>;
  quality: number;
  maxSize: number;
  suffix: string;
  total: number;
  done: number;
  failed: number;
  running: boolean;
  log: string[];
}

export interface ExportOptions {
  format: ExportFormat;
  quality: number; // 0..1
  scale: number;
  applyProof: boolean;
  target: 'artboard' | 'all-artboards' | 'slices';
}

export type PsScriptKind = 'batch-convert' | 'export-layers' | 'rebuild-document' | 'apply-adjustments';

export interface PsBridgeOptions {
  kind: PsScriptKind;
  inputFolder: string;
  outputFolder: string;
  format: 'png' | 'jpg' | 'psd' | 'tif';
  quality: number; // 1..12 (jpg PS)
  maxSize: number;
  flatten: boolean;
  includeAdjustments: boolean;
}

export type ToastKind = 'info' | 'success' | 'warning' | 'error';

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface Toast {
  id: string;
  kind: ToastKind;
  message: string;
  action?: ToastAction;
  timeout: number;
}

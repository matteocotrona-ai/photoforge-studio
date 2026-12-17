import { create } from 'zustand';
import type { EditorDocument, Layer, Selection } from '../types/document';
import type { CropRect, HistoryEntry, ToolId, ToolSettings, TransformBox } from '../types/tools';
import type { LocalFolder, Toast, ToastAction, ToastKind } from '../types/workspace';
import { nextVersion, uid } from '../engine/canvasUtils';
import { createDocument } from './docFactory';
import { makeEntry, pushEntry, restoreSnapshot, setPinnedHistories, snapshotDocument } from './historyManager';

/** Store centrale dell'editor (zustand). */

export interface ViewState {
  zoom: number;
  panX: number;
  panY: number;
}

export interface SmartEditFrame {
  doc: EditorDocument;
  history: HistoryEntry[];
  historyIndex: number;
  layerId: string;
  view: ViewState;
}

export type ModalId = 'new' | 'export' | 'photoshop' | 'image-size' | 'canvas-size' | null;

export const DEFAULT_SETTINGS: ToolSettings = {
  brushSize: 24,
  hardness: 0.8,
  opacity: 1,
  flow: 1,
  spacing: 0.12,
  smoothing: 0.35,
  tolerance: 32,
  contiguous: true,
  sampleAllLayers: true,
  antiAlias: true,
  selectionMode: 'new',
  feather: 0,
  mixerWet: 0.6,
  mixerLoad: 0.3,
  strength: 0.5,
  exposure: 0.5,
  toneRange: 'midtones',
  spongeMode: 'desaturate',
  gradientKind: 'linear',
  gradientReverse: false,
  shapeKind: 'rect',
  shapeFill: true,
  shapeStroke: false,
  shapeStrokeWidth: 4,
  shapeRadius: 24,
  frameShape: 'rect',
  fontFamily: 'Inter, system-ui, sans-serif',
  fontSize: 64,
  fontWeight: 600,
  textAlign: 'left',
  lineHeight: 1.2,
  cropShowThirds: true,
  magneticWidth: 10,
  magneticFrequency: 18,
  autoSelectLayer: false,
  cloneAligned: true,
  removeBgUseAI: true,
};

export interface EditorState {
  doc: EditorDocument;
  activeLayerId: string | null;
  activeGroupId: string | null;
  /**
   * Tavola scelta con lo strumento Tavola, valida finché il livello attivo resta quello del momento
   * del clic: qualunque cambio di livello attivo la invalida senza bisogno di azzerarla ovunque.
   */
  artboardPick: { id: string; layerId: string | null } | null;
  activePathId: string | null;
  tool: ToolId;
  settings: ToolSettings;
  fg: string;
  bg: string;
  swatches: string[];
  view: ViewState;
  viewport: { w: number; h: number };
  selection: Selection | null;
  transform: TransformBox | null;
  crop: CropRect | null;
  measure: { x1: number; y1: number; x2: number; y2: number } | null;
  cursor: { x: number; y: number } | null;
  showRulers: boolean;
  showGrid: boolean;
  gridSize: number;
  history: HistoryEntry[];
  historyIndex: number;
  historyBrushSource: number;
  toasts: Toast[];
  folder: LocalFolder | null;
  textEditing: { layerId: string; isNew: boolean } | null;
  smartStack: SmartEditFrame[];
  modal: ModalId;
  busy: string | null;
  clipboard: { canvas: HTMLCanvasElement; x: number; y: number } | null;
  /** Istante (ms) dell'ultima copia interna: decide tra appunti interni e di sistema all'incolla. */
  clipboardAt: number;
  spacePan: boolean;
  iccProfile: { description: string; colorSpace: string; deviceClass: string } | null;
  rightTab: string;
  /** Incrementato a ogni richiesta di mostrare un pannello: riapre l'area pannelli anche se la scheda non cambia. */
  panelRequest: number;

  setTool: (t: ToolId) => void;
  setSettings: (p: Partial<ToolSettings>) => void;
  setFg: (c: string) => void;
  setBg: (c: string) => void;
  swapColors: () => void;
  resetColors: () => void;
  addSwatch: (c: string) => void;
  setView: (v: Partial<ViewState>) => void;
  setViewport: (w: number, h: number) => void;
  zoomAt: (factor: number, sx: number, sy: number) => void;
  fitToScreen: () => void;
  setCursor: (p: { x: number; y: number } | null) => void;
  toast: (kind: ToastKind, message: string, action?: ToastAction, timeout?: number) => void;
  dismissToast: (id: string) => void;
  setDoc: (doc: EditorDocument) => void;
  patchDoc: (p: Partial<EditorDocument>) => void;
  setLayers: (fn: (layers: Layer[]) => Layer[]) => void;
  updateLayer: (id: string, patch: Partial<Layer>) => void;
  touchLayer: (id: string) => void;
  setActiveLayer: (id: string | null) => void;
  setActiveGroup: (id: string | null) => void;
  setSelection: (s: Selection | null) => void;
  setModal: (m: ModalId) => void;
  setBusy: (b: string | null) => void;
  commit: (label: string) => void;
  undo: () => void;
  redo: () => void;
  jumpHistory: (i: number) => void;
  /** keepSmartStack: solo editSmartContents apre un documento senza chiudere la modifica in corso */
  loadDocument: (doc: EditorDocument, label: string, opts?: { keepSmartStack?: boolean }) => void;
  activeLayer: () => Layer | null;
}

function initialDoc(): EditorDocument {
  return createDocument('Senza titolo-1', 1280, 720, 'srgb', '#ffffff');
}

const firstDoc = initialDoc();

export const useEditorStore = create<EditorState>((set, get) => ({
  doc: firstDoc,
  activeLayerId: firstDoc.layers[0].id,
  activeGroupId: null,
  artboardPick: null,
  activePathId: null,
  tool: 'brush',
  settings: { ...DEFAULT_SETTINGS },
  fg: '#000000',
  bg: '#ffffff',
  swatches: ['#000000', '#ffffff', '#e5484d', '#f5a524', '#f7e463', '#46a758', '#0d99ff', '#6e56cf', '#d6409f', '#8d6e63', '#9e9e9e', '#3a3a3a'],
  view: { zoom: 1, panX: 0, panY: 0 },
  viewport: { w: 1200, h: 800 },
  selection: null,
  transform: null,
  crop: null,
  measure: null,
  cursor: null,
  showRulers: true,
  showGrid: false,
  gridSize: 50,
  history: [makeEntry('Nuovo documento', snapshotDocument(firstDoc, null, firstDoc.layers[0].id))],
  historyIndex: 0,
  historyBrushSource: 0,
  toasts: [],
  folder: null,
  textEditing: null,
  smartStack: [],
  modal: null,
  busy: null,
  clipboard: null,
  clipboardAt: 0,
  spacePan: false,
  iccProfile: null,
  rightTab: 'layers',
  panelRequest: 0,

  setTool: (t) => set({ tool: t }),
  setSettings: (p) => set((s) => ({ settings: { ...s.settings, ...p } })),
  setFg: (c) => set({ fg: c }),
  setBg: (c) => set({ bg: c }),
  swapColors: () => set((s) => ({ fg: s.bg, bg: s.fg })),
  resetColors: () => set({ fg: '#000000', bg: '#ffffff' }),
  addSwatch: (c) => set((s) => (s.swatches.includes(c) ? s : { swatches: [...s.swatches, c].slice(-48) })),
  setView: (v) => set((s) => ({ view: { ...s.view, ...v } })),
  setViewport: (w, h) => set({ viewport: { w, h } }),
  zoomAt: (factor, sx, sy) =>
    set((s) => {
      const zoom = Math.min(64, Math.max(0.02, s.view.zoom * factor));
      const k = zoom / s.view.zoom;
      return { view: { zoom, panX: sx - (sx - s.view.panX) * k, panY: sy - (sy - s.view.panY) * k } };
    }),
  fitToScreen: () =>
    set((s) => {
      const abs = s.doc.artboards;
      const x0 = Math.min(...abs.map((a) => a.x));
      const y0 = Math.min(...abs.map((a) => a.y));
      const x1 = Math.max(...abs.map((a) => a.x + a.width));
      const y1 = Math.max(...abs.map((a) => a.y + a.height));
      const pad = 48;
      const zoom = Math.max(0.02, Math.min((s.viewport.w - pad * 2) / (x1 - x0), (s.viewport.h - pad * 2) / (y1 - y0), 8));
      return {
        view: {
          zoom,
          panX: (s.viewport.w - (x1 - x0) * zoom) / 2 - x0 * zoom,
          panY: (s.viewport.h - (y1 - y0) * zoom) / 2 - y0 * zoom,
        },
      };
    }),
  setCursor: (p) => set({ cursor: p }),
  toast: (kind, message, action, timeout) =>
    set((s) => {
      if (s.toasts.some((t) => t.message === message)) return s;
      const t: Toast = { id: uid('t'), kind, message, action, timeout: timeout ?? (action ? 7000 : 3800) };
      return { toasts: [...s.toasts, t].slice(-5) };
    }),
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  setDoc: (doc) => set({ doc }),
  patchDoc: (p) => set((s) => ({ doc: { ...s.doc, ...p } })),
  setLayers: (fn) => set((s) => ({ doc: { ...s.doc, layers: fn(s.doc.layers) } })),
  updateLayer: (id, patch) =>
    set((s) => ({
      doc: { ...s.doc, layers: s.doc.layers.map((l) => (l.id === id ? { ...l, ...patch, version: patch.version ?? nextVersion() } : l)) },
    })),
  touchLayer: (id) =>
    set((s) => ({ doc: { ...s.doc, layers: s.doc.layers.map((l) => (l.id === id ? { ...l, version: nextVersion() } : l)) } })),
  setActiveLayer: (id) => set({ activeLayerId: id, activeGroupId: null, artboardPick: null }),
  setActiveGroup: (id) => set({ activeGroupId: id }),
  setSelection: (sel) => {
    set({ selection: sel });
    if (sel?.faint) get().toast('warning', 'Nessun pixel è selezionato per più del 50%: i bordi della selezione non saranno visibili.');
  },
  setModal: (m) => set({ modal: m }),
  setBusy: (b) => set({ busy: b }),
  commit: (label) =>
    set((s) => {
      const entry = makeEntry(label, snapshotDocument(s.doc, s.selection, s.activeLayerId));
      const { entries, index, dropped } = pushEntry(s.history, s.historyIndex, entry);
      // la sorgente del Pennello storia segue la sua voce anche quando le più vecchie scorrono via
      return { history: entries, historyIndex: index, historyBrushSource: Math.max(0, Math.min(s.historyBrushSource, index) - dropped) };
    }),
  undo: () => {
    const s = get();
    if (s.transform || s.textEditing) return;
    if (s.historyIndex <= 0) {
      s.toast('info', 'Nessuna operazione da annullare.');
      return;
    }
    get().jumpHistory(s.historyIndex - 1);
  },
  redo: () => {
    const s = get();
    if (s.historyIndex >= s.history.length - 1) {
      s.toast('info', 'Nessuna operazione da ripetere.');
      return;
    }
    get().jumpHistory(s.historyIndex + 1);
  },
  jumpHistory: (i) =>
    set((s) => {
      const entry = s.history[i];
      if (!entry) return s;
      const r = restoreSnapshot(s.doc, entry.snapshot);
      const active = r.doc.layers.some((l) => l.id === r.activeLayerId) ? r.activeLayerId : (r.doc.layers.at(-1)?.id ?? null);
      return { doc: r.doc, selection: r.selection, activeLayerId: active, historyIndex: i, transform: null, crop: null };
    }),
  loadDocument: (doc, label, opts) => {
    const active = doc.layers.at(-1)?.id ?? null;
    if (!opts?.keepSmartStack && get().smartStack.length) {
      setPinnedHistories([]);
      set({ smartStack: [] });
    }
    set({
      doc,
      activeLayerId: active,
      activeGroupId: null,
      artboardPick: null,
      activePathId: null,
      selection: null,
      transform: null,
      crop: null,
      measure: null,
      textEditing: null,
      history: [makeEntry(label, snapshotDocument(doc, null, active))],
      historyIndex: 0,
      historyBrushSource: 0,
    });
    get().fitToScreen();
  },
  activeLayer: () => {
    const s = get();
    return s.doc.layers.find((l) => l.id === s.activeLayerId) ?? null;
  },
}));

export const getState = () => useEditorStore.getState();

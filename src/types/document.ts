import type { BlendMode, FrameShape, ShapeKind, SliceRect, TextAlign } from './tools';

export type LayerType = 'raster' | 'text' | 'shape' | 'frame' | 'smart';
export type ColorProfile = 'srgb' | 'display-p3' | 'cmyk-sim';

/** Regolazioni non distruttive applicate in fase di rendering. */
export interface LayerFilters {
  brightness: number; // -100..100 (esposizione/luminosità)
  contrast: number; // -100..100
  saturation: number; // -100..100
  vibrance: number; // -100..100
  hue: number; // -180..180
  blur: number; // 0..40 px
  sharpen: number; // 0..100
  sepia: number; // 0..100
  grayscale: number; // 0..100
  invert: boolean;
  threshold: number; // 0 = disattivo, 1..255
  vignette: number; // 0..100
}

export interface TextData {
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  align: TextAlign;
  color: string;
  lineHeight: number;
}

export interface ShapeData {
  kind: ShapeKind;
  w: number;
  h: number;
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  radius: number;
  /** Per linee/frecce: direzione (da angolo in alto a sinistra a basso destra se false) */
  flipX: boolean;
  flipY: boolean;
}

export interface SmartObjectData {
  /** buffer sorgente ad alta risoluzione: immutabile, sostituito solo su modifica contenuto */
  source: HTMLCanvasElement;
  /** dimensioni di visualizzazione correnti */
  w: number;
  h: number;
  originalType: LayerType;
}

export interface FrameData {
  shape: FrameShape;
  w: number;
  h: number;
  content: HTMLCanvasElement | null;
  /** scala e offset del contenuto rispetto al riempimento "cover" */
  contentScale: number;
  contentOffsetX: number;
  contentOffsetY: number;
}

export interface Layer {
  id: string;
  name: string;
  type: LayerType;
  groupId: string | null;
  artboardId: string | null;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0..1
  blendMode: BlendMode;
  x: number;
  y: number;
  rotation: number; // radianti
  clipped: boolean; // maschera di ritaglio sul livello sottostante
  filters: LayerFilters;
  canvas: HTMLCanvasElement;
  mask: HTMLCanvasElement | null; // alpha = visibilità
  maskEnabled: boolean;
  editingMask: boolean;
  version: number;
  text?: TextData;
  shape?: ShapeData;
  smart?: SmartObjectData;
  frame?: FrameData;
}

export interface LayerGroup {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  collapsed: boolean;
  artboardId: string | null;
}

export interface Artboard {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  background: string; // colore css o 'transparent'
}

export interface PathPoint {
  x: number;
  y: number;
  inX: number;
  inY: number;
  outX: number;
  outY: number;
  smooth: boolean;
}

export interface PathData {
  id: string;
  name: string;
  points: PathPoint[];
  closed: boolean;
}

/** Selezione: maschera alpha in coordinate mondo (immutabile). */
export interface Selection {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
  bounds: { x: number; y: number; w: number; h: number };
  edges: Path2D;
  /** nessun pixel selezionato oltre il 50%: la selezione esiste ma i bordi non sono visibili */
  faint: boolean;
}

export interface EditorDocument {
  id: string;
  name: string;
  width: number;
  height: number;
  colorProfile: ColorProfile;
  softProof: boolean;
  artboards: Artboard[];
  /** ordinati dal basso verso l'alto */
  layers: Layer[];
  groups: LayerGroup[];
  paths: PathData[];
  slices: SliceRect[];
}

export const DEFAULT_FILTERS: LayerFilters = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  vibrance: 0,
  hue: 0,
  blur: 0,
  sharpen: 0,
  sepia: 0,
  grayscale: 0,
  invert: false,
  threshold: 0,
  vignette: 0,
};

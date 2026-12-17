/** Identificatori di tutti gli strumenti della toolbar. */
export type ToolId =
  | 'move'
  | 'artboard'
  | 'marquee-rect'
  | 'marquee-ellipse'
  | 'lasso'
  | 'lasso-poly'
  | 'lasso-magnetic'
  | 'quick-select'
  | 'magic-wand'
  | 'brush'
  | 'pencil'
  | 'mixer-brush'
  | 'history-brush'
  | 'eraser'
  | 'magic-eraser'
  | 'healing'
  | 'patch'
  | 'clone-stamp'
  | 'blur-tool'
  | 'dodge'
  | 'burn'
  | 'sponge'
  | 'bucket'
  | 'gradient'
  | 'eyedropper'
  | 'ruler'
  | 'pen'
  | 'frame'
  | 'text'
  | 'shape'
  | 'crop'
  | 'slice'
  | 'zoom'
  | 'hand';

/** Metodi di fusione supportati (mappati su globalCompositeOperation). */
export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'hard-light'
  | 'soft-light'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity';

export type SelectionMode = 'new' | 'add' | 'subtract' | 'intersect';
export type ShapeKind = 'rect' | 'rounded' | 'ellipse' | 'line' | 'arrow';
export type GradientKind = 'linear' | 'radial';
export type ToneRange = 'shadows' | 'midtones' | 'highlights';
export type SpongeMode = 'saturate' | 'desaturate';
export type TextAlign = 'left' | 'center' | 'right';
export type FrameShape = 'rect' | 'ellipse';

export interface ToolSettings {
  brushSize: number;
  hardness: number; // 0..1
  opacity: number; // 0..1
  flow: number; // 0..1
  spacing: number; // frazione del diametro
  smoothing: number; // 0..1 stabilizzazione traccia
  tolerance: number; // 0..255
  contiguous: boolean;
  sampleAllLayers: boolean;
  antiAlias: boolean;
  selectionMode: SelectionMode;
  feather: number;
  mixerWet: number; // 0..1
  mixerLoad: number; // 0..1
  strength: number; // 0..1 (sfoca, timbro, ritocco)
  exposure: number; // 0..1 (scherma/brucia)
  toneRange: ToneRange;
  spongeMode: SpongeMode;
  gradientKind: GradientKind;
  gradientReverse: boolean;
  shapeKind: ShapeKind;
  shapeFill: boolean;
  shapeStroke: boolean;
  shapeStrokeWidth: number;
  shapeRadius: number;
  frameShape: FrameShape;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  textAlign: TextAlign;
  lineHeight: number;
  cropShowThirds: boolean;
  magneticWidth: number;
  magneticFrequency: number;
  autoSelectLayer: boolean;
  cloneAligned: boolean;
  removeBgUseAI: boolean;
}

/** Snapshot serializzabile in memoria di un livello per la cronologia. */
export interface LayerSnapshot {
  meta: Record<string, unknown>;
  canvasKey: string;
  maskKey: string | null;
}

export interface DocSnapshot {
  layers: LayerSnapshot[];
  groups: unknown[];
  artboards: unknown[];
  paths: unknown[];
  slices: unknown[];
  width: number;
  height: number;
  colorProfile: string;
  softProof: boolean;
  selection: unknown;
  activeLayerId: string | null;
}

export interface HistoryEntry {
  id: string;
  label: string;
  timestamp: number;
  snapshot: DocSnapshot;
}

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TransformBox {
  layerIds: string[];
  /** riquadro originale (coordinate mondo, non ruotato) */
  orig: { x: number; y: number; w: number; h: number; rotation: number };
  /** riquadro corrente */
  cur: { x: number; y: number; w: number; h: number; rotation: number };
}

export interface SliceRect {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

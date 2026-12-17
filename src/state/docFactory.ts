import type {
  Artboard,
  ColorProfile,
  EditorDocument,
  FrameData,
  Layer,
  LayerType,
  ShapeData,
  TextData,
} from '../types/document';
import { DEFAULT_FILTERS } from '../types/document';
import type { ToolSettings } from '../types/tools';
import { createCanvas, ctx2d, nextVersion, uid } from '../engine/canvasUtils';
import { renderLayerContent } from '../engine/layerRender';

/** Fabbriche per documenti, tavole e livelli. */

export function createArtboard(name: string, x: number, y: number, width: number, height: number, background = '#ffffff'): Artboard {
  return { id: uid('ab'), name, x, y, width, height, background };
}

export function createLayer(
  type: LayerType,
  name: string,
  canvas: HTMLCanvasElement,
  extra: Partial<Layer> = {},
): Layer {
  return {
    id: uid('ly'),
    name,
    type,
    groupId: null,
    artboardId: null,
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: 'normal',
    x: 0,
    y: 0,
    rotation: 0,
    clipped: false,
    filters: { ...DEFAULT_FILTERS },
    canvas,
    mask: null,
    maskEnabled: true,
    editingMask: false,
    version: nextVersion(),
    ...extra,
  };
}

export function createRasterLayer(name: string, ab: Artboard | null, w?: number, h?: number): Layer {
  const width = w ?? ab?.width ?? 1280;
  const height = h ?? ab?.height ?? 720;
  return createLayer('raster', name, createCanvas(width, height), {
    artboardId: ab?.id ?? null,
    x: ab?.x ?? 0,
    y: ab?.y ?? 0,
  });
}

export function textDataFromSettings(s: ToolSettings, color: string, text = 'Testo'): TextData {
  return {
    text,
    fontFamily: s.fontFamily,
    fontSize: s.fontSize,
    fontWeight: s.fontWeight,
    align: s.textAlign,
    color,
    lineHeight: s.lineHeight,
  };
}

export function createTextLayer(data: TextData, x: number, y: number, ab: Artboard | null): Layer {
  const layer = createLayer('text', data.text.split('\n')[0].slice(0, 32) || 'Testo', createCanvas(1, 1), {
    text: data,
    x,
    y,
    artboardId: ab?.id ?? null,
  });
  layer.canvas = renderLayerContent(layer);
  return layer;
}

export function createShapeLayer(data: ShapeData, x: number, y: number, ab: Artboard | null): Layer {
  const names: Record<ShapeData['kind'], string> = {
    rect: 'Rettangolo',
    rounded: 'Rettangolo arrotondato',
    ellipse: 'Ellisse',
    line: 'Linea',
    arrow: 'Freccia',
  };
  const layer = createLayer('shape', names[data.kind], createCanvas(1, 1), { shape: data, x, y, artboardId: ab?.id ?? null });
  layer.canvas = renderLayerContent(layer);
  return layer;
}

export function createFrameLayer(data: FrameData, x: number, y: number, ab: Artboard | null): Layer {
  const layer = createLayer('frame', data.shape === 'ellipse' ? 'Cornice ellittica' : 'Cornice', createCanvas(1, 1), {
    frame: data,
    x,
    y,
    artboardId: ab?.id ?? null,
  });
  layer.canvas = renderLayerContent(layer);
  return layer;
}

export function createDocument(
  name: string,
  width: number,
  height: number,
  profile: ColorProfile = 'srgb',
  background = '#ffffff',
): EditorDocument {
  const ab = createArtboard('Tavola 1', 0, 0, width, height, 'transparent');
  const bgLayer = createRasterLayer('Sfondo', ab);
  if (background !== 'transparent') {
    const ctx = ctx2d(bgLayer.canvas);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
  }
  return {
    id: uid('doc'),
    name,
    width,
    height,
    colorProfile: profile,
    softProof: profile === 'cmyk-sim',
    artboards: [ab],
    layers: [bgLayer],
    groups: [],
    paths: [],
    slices: [],
  };
}

export function duplicateLayerData(l: Layer): Layer {
  const canvas = createCanvas(l.canvas.width, l.canvas.height);
  ctx2d(canvas).drawImage(l.canvas, 0, 0);
  let mask: HTMLCanvasElement | null = null;
  if (l.mask) {
    mask = createCanvas(l.mask.width, l.mask.height);
    ctx2d(mask).drawImage(l.mask, 0, 0);
  }
  return {
    ...l,
    id: uid('ly'),
    name: `${l.name} copia`,
    canvas,
    mask,
    version: nextVersion(),
    filters: { ...l.filters },
    text: l.text ? { ...l.text } : undefined,
    shape: l.shape ? { ...l.shape } : undefined,
    smart: l.smart ? { ...l.smart } : undefined,
    frame: l.frame ? { ...l.frame } : undefined,
  };
}

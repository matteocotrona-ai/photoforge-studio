import type { PathData, PathPoint } from '../types/document';
import type { Point } from '../types/tools';

export interface View {
  zoom: number;
  panX: number;
  panY: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
}

export function screenToWorld(view: View, sx: number, sy: number): Point {
  return { x: (sx - view.panX) / view.zoom, y: (sy - view.panY) / view.zoom };
}

export function worldToScreen(view: View, wx: number, wy: number): Point {
  return { x: wx * view.zoom + view.panX, y: wy * view.zoom + view.panY };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Angolo in gradi stile Photoshop (positivo verso l'alto). */
export function angleDeg(a: Point, b: Point): number {
  return (-Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

export function rotatePoint(p: Point, c: Point, angle: number): Point {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

export function boxCenter(b: Box): Point {
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/** Angoli del box ruotato: TL, TR, BR, BL. */
export function boxCorners(b: Box): Point[] {
  const c = boxCenter(b);
  return [
    { x: b.x, y: b.y },
    { x: b.x + b.w, y: b.y },
    { x: b.x + b.w, y: b.y + b.h },
    { x: b.x, y: b.y + b.h },
  ].map((p) => rotatePoint(p, c, b.rotation));
}

export type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/** Maniglie nel sistema locale non ruotato: [id, fx, fy] (frazioni del box). */
export const HANDLES: [HandleId, number, number][] = [
  ['nw', 0, 0],
  ['n', 0.5, 0],
  ['ne', 1, 0],
  ['e', 1, 0.5],
  ['se', 1, 1],
  ['s', 0.5, 1],
  ['sw', 0, 1],
  ['w', 0, 0.5],
];

export function handlePositions(b: Box): { id: HandleId; p: Point }[] {
  const c = boxCenter(b);
  return HANDLES.map(([id, fx, fy]) => ({
    id,
    p: rotatePoint({ x: b.x + b.w * fx, y: b.y + b.h * fy }, c, b.rotation),
  }));
}

/** Converte un punto mondo nel sistema locale non ruotato del box. */
export function toBoxLocal(b: Box, p: Point): Point {
  return rotatePoint(p, boxCenter(b), -b.rotation);
}

export function pointInBox(b: Box, p: Point): boolean {
  const l = toBoxLocal(b, p);
  return l.x >= b.x && l.x <= b.x + b.w && l.y >= b.y && l.y <= b.y + b.h;
}

/** Bounding box assi-allineato di un box ruotato. */
export function rotatedBounds(b: Box): { x: number; y: number; w: number; h: number } {
  const pts = boxCorners(b);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Normalizza un rettangolo trascinato da due punti (con vincolo quadrato opzionale). */
export function rectFromPoints(a: Point, b: Point, square = false, fromCenter = false) {
  let w = b.x - a.x;
  let h = b.y - a.y;
  if (square) {
    const s = Math.max(Math.abs(w), Math.abs(h));
    w = Math.sign(w || 1) * s;
    h = Math.sign(h || 1) * s;
  }
  if (fromCenter) {
    return { x: a.x - Math.abs(w), y: a.y - Math.abs(h), w: Math.abs(w) * 2, h: Math.abs(h) * 2 };
  }
  return { x: Math.min(a.x, a.x + w), y: Math.min(a.y, a.y + h), w: Math.abs(w), h: Math.abs(h) };
}

/** Valuta una curva di Bézier cubica. */
export function cubicPoint(p0: Point, c1: Point, c2: Point, p1: Point, t: number): Point {
  const mt = 1 - t;
  const a = mt * mt * mt;
  const b = 3 * mt * mt * t;
  const c = 3 * mt * t * t;
  const d = t * t * t;
  return { x: a * p0.x + b * c1.x + c * c2.x + d * p1.x, y: a * p0.y + b * c1.y + c * c2.y + d * p1.y };
}

export function quadPoint(p0: Point, c: Point, p1: Point, t: number): Point {
  const mt = 1 - t;
  return { x: mt * mt * p0.x + 2 * mt * t * c.x + t * t * p1.x, y: mt * mt * p0.y + 2 * mt * t * c.y + t * t * p1.y };
}

export function makeAnchor(x: number, y: number): PathPoint {
  return { x, y, inX: x, inY: y, outX: x, outY: y, smooth: false };
}

/** Costruisce un Path2D da un tracciato della penna (coordinate mondo). */
export function pathToPath2D(path: PathData): Path2D {
  const p2 = new Path2D();
  const pts = path.points;
  if (pts.length === 0) return p2;
  p2.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    p2.bezierCurveTo(a.outX, a.outY, b.inX, b.inY, b.x, b.y);
  }
  if (path.closed && pts.length > 1) {
    const a = pts[pts.length - 1];
    const b = pts[0];
    p2.bezierCurveTo(a.outX, a.outY, b.inX, b.inY, b.x, b.y);
    p2.closePath();
  }
  return p2;
}

/** Appiattisce un tracciato Bézier in poligono. */
export function flattenPath(path: PathData, steps = 16): Point[] {
  const out: Point[] = [];
  const pts = path.points;
  if (pts.length === 0) return out;
  out.push({ x: pts[0].x, y: pts[0].y });
  const seg = (a: PathPoint, b: PathPoint) => {
    for (let s = 1; s <= steps; s++) {
      out.push(cubicPoint(a, { x: a.outX, y: a.outY }, { x: b.inX, y: b.inY }, b, s / steps));
    }
  };
  for (let i = 1; i < pts.length; i++) seg(pts[i - 1], pts[i]);
  if (path.closed && pts.length > 1) seg(pts[pts.length - 1], pts[0]);
  return out;
}

export function snapAngle(angle: number, stepDeg = 15): number {
  const step = (stepDeg * Math.PI) / 180;
  return Math.round(angle / step) * step;
}

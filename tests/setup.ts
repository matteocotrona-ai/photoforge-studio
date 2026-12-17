/** Primitive geometriche del browser assenti in jsdom: prese da @napi-rs/canvas. */
import { DOMMatrix, DOMPoint, ImageData, Path2D } from '@napi-rs/canvas';

const g = globalThis as Record<string, unknown>;
if (typeof g.DOMMatrix === 'undefined') g.DOMMatrix = DOMMatrix;
if (typeof g.DOMPoint === 'undefined') g.DOMPoint = DOMPoint;
if (typeof g.Path2D === 'undefined') g.Path2D = Path2D;
if (typeof g.ImageData === 'undefined') g.ImageData = ImageData;

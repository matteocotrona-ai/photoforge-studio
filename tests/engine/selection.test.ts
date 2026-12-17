// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createCanvas, ctx2d } from '../../src/engine/canvasUtils';
import { buildSelection, featherSelection } from '../../src/engine/selection';
import { getState } from '../../src/state/useEditorStore';

function rectCanvas(w: number, h: number, r: { x: number; y: number; w: number; h: number }, alpha = 1): HTMLCanvasElement {
  const c = createCanvas(w, h);
  const ctx = ctx2d(c);
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  return c;
}

describe('selezioni morbide', () => {
  it('una selezione piena ha bordi visibili', () => {
    const sel = buildSelection(rectCanvas(40, 40, { x: 10, y: 10, w: 10, h: 10 }), 0, 0);
    expect(sel).not.toBeNull();
    expect(sel!.faint).toBe(false);
    expect(sel!.bounds).toEqual({ x: 10, y: 10, w: 10, h: 10 });
  });

  it('una selezione sotto il 50% resta, segnata come non visibile', () => {
    const sel = buildSelection(rectCanvas(40, 40, { x: 5, y: 5, w: 20, h: 20 }, 0.4), 0, 0);
    expect(sel).not.toBeNull();
    expect(sel!.faint).toBe(true);
    expect(sel!.bounds).toEqual({ x: 5, y: 5, w: 20, h: 20 });
  });

  it('sfumare molto una selezione piccola non la elimina', () => {
    const small = buildSelection(rectCanvas(80, 80, { x: 34, y: 34, w: 12, h: 12 }), 0, 0)!;
    const feathered = featherSelection(small, 20);
    expect(feathered).not.toBeNull();
    expect(feathered!.bounds.w).toBeGreaterThan(12);
  });

  it('una maschera del tutto vuota non è una selezione', () => {
    expect(buildSelection(createCanvas(10, 10), 0, 0)).toBeNull();
  });

  it('impostare una selezione non visibile avvisa come Photoshop', () => {
    const sel = buildSelection(rectCanvas(40, 40, { x: 5, y: 5, w: 20, h: 20 }, 0.3), 0, 0);
    getState().setSelection(sel);
    expect(getState().selection).toBe(sel);
    expect(getState().toasts.some((t) => t.message.includes('più del 50%'))).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { TouchGestures } from '../src/components/canvas/touchGestures';

describe('TouchGestures', () => {
  it('un dito solo non avvia gesti', () => {
    const g = new TouchGestures();
    expect(g.down(1, { x: 10, y: 10 })).toBe(false);
    expect(g.active).toBe(false);
    expect(g.move(1, { x: 20, y: 20 })).toBeNull();
  });

  it('due dita: zoom dal rapporto delle distanze e spostamento dal punto medio', () => {
    const g = new TouchGestures();
    g.down(1, { x: 0, y: 0 });
    expect(g.down(2, { x: 100, y: 0 })).toBe(true);
    expect(g.active).toBe(true);
    const step = g.move(2, { x: 200, y: 0 });
    expect(step).not.toBeNull();
    expect(step!.zoom).toBeCloseTo(2);
    expect(step!.mid).toEqual({ x: 100, y: 0 });
    expect(step!.dx).toBe(50);
    expect(step!.dy).toBe(0);
    // trascinamento parallelo: nessuno zoom, solo spostamento
    const a = g.move(1, { x: 0, y: 30 })!;
    const b = g.move(2, { x: 200, y: 30 })!;
    expect(a.zoom * b.zoom).toBeCloseTo(1);
    expect(a.dy + b.dy).toBe(30);
  });

  it('il gesto resta attivo finché tutte le dita non sono sollevate', () => {
    const g = new TouchGestures();
    g.down(1, { x: 0, y: 0 });
    g.down(2, { x: 50, y: 0 });
    g.up(2);
    expect(g.active).toBe(true);
    expect(g.move(1, { x: 5, y: 5 })).toBeNull();
    g.up(1);
    expect(g.active).toBe(false);
    expect(g.down(3, { x: 0, y: 0 })).toBe(false);
  });

  it('dita sovrapposte non producono zoom infinito', () => {
    const g = new TouchGestures();
    g.down(1, { x: 10, y: 10 });
    g.down(2, { x: 10, y: 10 });
    expect(g.move(2, { x: 40, y: 10 })!.zoom).toBe(1);
  });
});

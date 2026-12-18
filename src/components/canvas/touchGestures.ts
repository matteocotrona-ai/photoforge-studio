/** Gesti a due dita sulla tela (iPhone, iPad, schermi touch): pizzica per lo zoom, trascina per spostare la vista. */

export interface Point {
  x: number;
  y: number;
}

export interface GestureStep {
  /** fattore di zoom rispetto al passo precedente */
  zoom: number;
  /** punto medio fra le due dita, coordinate della tela */
  mid: Point;
  /** spostamento del punto medio rispetto al passo precedente */
  dx: number;
  dy: number;
}

interface Measure {
  mid: Point;
  dist: number;
}

export class TouchGestures {
  private readonly points = new Map<number, Point>();
  private last: Measure | null = null;
  private gesturing = false;

  /** Vero dal secondo dito finché tutte le dita non sono sollevate: intanto la tela non disegna. */
  get active(): boolean {
    return this.gesturing;
  }

  /** Registra un dito; restituisce true se con questo dito parte un gesto (il tratto in corso va annullato). */
  down(id: number, p: Point): boolean {
    this.points.set(id, p);
    if (this.points.size === 2 && !this.gesturing) {
      this.gesturing = true;
      this.last = this.measure();
      return true;
    }
    return false;
  }

  move(id: number, p: Point): GestureStep | null {
    if (!this.points.has(id)) return null;
    this.points.set(id, p);
    if (!this.gesturing || this.points.size < 2 || !this.last) return null;
    const now = this.measure();
    const step: GestureStep = {
      zoom: this.last.dist > 0 && now.dist > 0 ? now.dist / this.last.dist : 1,
      mid: now.mid,
      dx: now.mid.x - this.last.mid.x,
      dy: now.mid.y - this.last.mid.y,
    };
    this.last = now;
    return step;
  }

  up(id: number): void {
    this.points.delete(id);
    this.last = this.points.size >= 2 ? this.measure() : null;
    if (this.points.size === 0) this.gesturing = false;
  }

  private measure(): Measure {
    const [a, b] = Array.from(this.points.values());
    return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(b.x - a.x, b.y - a.y) };
  }
}

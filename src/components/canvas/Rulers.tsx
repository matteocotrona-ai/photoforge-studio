import { useEffect, useRef } from 'react';
import { useEditorStore } from '../../state/useEditorStore';

/** Righello in pixel (orizzontale o verticale) con indicatore mobile della posizione del mouse. */

const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000];
export const RULER = 20;

export function Ruler({ orientation }: { orientation: 'h' | 'v' }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const view = useEditorStore((s) => s.view);
  const viewport = useEditorStore((s) => s.viewport);
  const cursor = useEditorStore((s) => s.cursor);
  const selection = useEditorStore((s) => s.selection);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const len = orientation === 'h' ? viewport.w : viewport.h;
    c.width = Math.max(1, len * dpr);
    c.height = RULER * dpr;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#2b2b2b';
    ctx.fillRect(0, 0, len, RULER);
    const z = view.zoom;
    const pan = orientation === 'h' ? view.panX : view.panY;
    // evidenzia l'estensione della selezione
    if (selection) {
      const a = (orientation === 'h' ? selection.bounds.x : selection.bounds.y) * z + pan;
      const b = (orientation === 'h' ? selection.bounds.w : selection.bounds.h) * z;
      ctx.fillStyle = 'rgba(13,153,255,0.18)';
      ctx.fillRect(a, 0, b, RULER);
    }
    const step = STEPS.find((s) => s * z >= 60) ?? 10000;
    const minor = step / 10;
    const start = Math.floor(-pan / z / step) * step;
    const end = (len - pan) / z;
    ctx.strokeStyle = '#6a6a6a';
    ctx.fillStyle = '#9e9e9e';
    ctx.font = '9px Inter, system-ui, sans-serif';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let v = start; v <= end; v += minor) {
      const p = Math.round(v * z + pan) + 0.5;
      const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
      const half = !major && Math.abs((v / step) * 2 - Math.round((v / step) * 2)) < 1e-6;
      const size = major ? RULER : half ? 8 : 4;
      ctx.moveTo(p, RULER);
      ctx.lineTo(p, RULER - size);
      if (major) {
        const label = String(Math.round(v));
        if (orientation === 'h') ctx.fillText(label, p + 3, 9);
        else {
          // il canvas verticale è trasposto via CSS: trasponendo anche il contesto si disegna in
          // coordinate dello schermo. Le cifre sono impilate dall'alto in basso, come in Photoshop.
          ctx.save();
          ctx.transform(0, 1, 1, 0, 0, 0);
          for (let i = 0; i < label.length; i++) ctx.fillText(label[i], 3, p + 9 + i * 8);
          ctx.restore();
        }
      }
    }
    ctx.stroke();
    ctx.strokeStyle = '#3a3a3a';
    ctx.beginPath();
    ctx.moveTo(0, RULER - 0.5);
    ctx.lineTo(len, RULER - 0.5);
    ctx.stroke();
    if (cursor) {
      const p = Math.round((orientation === 'h' ? cursor.x : cursor.y) * z + pan) + 0.5;
      ctx.strokeStyle = '#0d99ff';
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, RULER);
      ctx.stroke();
    }
  }, [orientation, view, viewport, cursor, selection]);

  if (orientation === 'h') return <canvas ref={ref} className="absolute top-0 left-[20px] pointer-events-none" style={{ width: viewport.w, height: RULER }} />;
  // il righello verticale è disegnato in orizzontale e trasposto (x↔y): la base delle tacche
  // (y = RULER nel canvas) finisce sul lato destro, accanto al documento
  return (
    <canvas
      ref={ref}
      className="absolute left-0 top-[20px] pointer-events-none origin-top-left"
      style={{ width: viewport.h, height: RULER, transform: 'matrix(0, 1, 1, 0, 0, 0)' }}
    />
  );
}

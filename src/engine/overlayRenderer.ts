import type { EditorState } from '../state/useEditorStore';
import { overlay } from '../tools/toolState';
import { angleDeg, boxCorners, distance, handlePositions, pathToPath2D, worldToScreen } from './geometry';

/** Disegna tutti gli overlay dell'interfaccia sulla vista (spazio schermo). */

const ACCENT = '#0d99ff';

function setScreen(ctx: CanvasRenderingContext2D, dpr: number) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function setWorld(ctx: CanvasRenderingContext2D, s: EditorState, dpr: number) {
  const { zoom, panX, panY } = s.view;
  ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * panX, dpr * panY);
}

function dashedRectWorld(ctx: CanvasRenderingContext2D, s: EditorState, r: { x: number; y: number; w: number; h: number }, ellipse = false, t = 0) {
  const z = s.view.zoom;
  ctx.beginPath();
  if (ellipse) ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, Math.abs(r.w / 2), Math.abs(r.h / 2), 0, 0, Math.PI * 2);
  else ctx.rect(r.x, r.y, r.w, r.h);
  ctx.lineWidth = 1 / z;
  ctx.setLineDash([]);
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  ctx.setLineDash([4 / z, 4 / z]);
  ctx.lineDashOffset = -t / z;
  ctx.strokeStyle = '#000';
  ctx.stroke();
  ctx.setLineDash([]);
}

function handle(ctx: CanvasRenderingContext2D, x: number, y: number, size = 7, round = false) {
  ctx.beginPath();
  if (round) ctx.arc(x, y, size / 2, 0, Math.PI * 2);
  else ctx.rect(x - size / 2, y - size / 2, size, size);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = ACCENT;
  ctx.stroke();
}

export function drawOverlays(ctx: CanvasRenderingContext2D, s: EditorState, dpr: number, time: number): void {
  const z = s.view.zoom;
  const ants = (time / 60) % 8;
  const ws = (x: number, y: number) => worldToScreen(s.view, x, y);

  // Etichette tavole da disegno
  setScreen(ctx, dpr);
  ctx.font = '11px Inter, system-ui, sans-serif';
  for (const ab of s.doc.artboards) {
    if (s.doc.artboards.length < 2 && s.tool !== 'artboard') break;
    const p = ws(ab.x, ab.y);
    ctx.fillStyle = s.tool === 'artboard' ? ACCENT : '#9e9e9e';
    ctx.fillText(ab.name, p.x, p.y - 6);
  }

  // Selezione (marching ants)
  if (s.selection) {
    setWorld(ctx, s, dpr);
    ctx.lineWidth = 1 / z;
    ctx.setLineDash([]);
    ctx.strokeStyle = '#ffffff';
    ctx.stroke(s.selection.edges);
    ctx.setLineDash([4 / z, 4 / z]);
    ctx.lineDashOffset = -ants / z;
    ctx.strokeStyle = '#000000';
    ctx.stroke(s.selection.edges);
    ctx.setLineDash([]);
  }

  setWorld(ctx, s, dpr);
  if (overlay.marquee) dashedRectWorld(ctx, s, overlay.marquee, overlay.marquee.ellipse, ants);
  if (overlay.lassoPts.length) {
    ctx.beginPath();
    ctx.moveTo(overlay.lassoPts[0].x, overlay.lassoPts[0].y);
    for (const p of overlay.lassoPts) ctx.lineTo(p.x, p.y);
    if (overlay.lassoLive) ctx.lineTo(overlay.lassoLive.x, overlay.lassoLive.y);
    ctx.lineWidth = 1 / z;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.setLineDash([4 / z, 4 / z]);
    ctx.strokeStyle = '#000';
    ctx.stroke();
    ctx.setLineDash([]);
    if (s.tool === 'lasso-poly' || s.tool === 'lasso-magnetic') {
      setScreen(ctx, dpr);
      for (const p of overlay.lassoPts) {
        const sp = ws(p.x, p.y);
        handle(ctx, sp.x, sp.y, 5);
      }
      setWorld(ctx, s, dpr);
    }
  }
  for (const d of [overlay.shapeDraft, overlay.frameDraft, overlay.artboardDraft, overlay.sliceDraft]) {
    if (d) dashedRectWorld(ctx, s, d, 'ellipse' in d ? !!d.ellipse : false, ants);
  }

  // Sezioni / slice
  if (s.doc.slices.length && (s.tool === 'slice' || s.modal === 'export')) {
    setScreen(ctx, dpr);
    s.doc.slices.forEach((sl, i) => {
      const a = ws(sl.x, sl.y);
      ctx.strokeStyle = '#f5a524';
      ctx.lineWidth = 1;
      ctx.strokeRect(a.x + 0.5, a.y + 0.5, sl.w * z, sl.h * z);
      ctx.fillStyle = '#f5a524';
      ctx.fillRect(a.x, a.y, 22, 14);
      ctx.fillStyle = '#111';
      ctx.fillText(String(i + 1).padStart(2, '0'), a.x + 4, a.y + 11);
    });
  }

  // Tracciati della penna
  if (s.doc.paths.length) {
    for (const path of s.doc.paths) {
      const active = path.id === s.activePathId;
      if (!active && s.tool !== 'pen') continue;
      setWorld(ctx, s, dpr);
      ctx.lineWidth = (active ? 1.5 : 1) / z;
      ctx.strokeStyle = active ? ACCENT : 'rgba(13,153,255,0.45)';
      ctx.stroke(pathToPath2D(path));
      if (active && s.tool === 'pen') {
        setScreen(ctx, dpr);
        const last = path.points[path.points.length - 1];
        if (last && overlay.penHover && !path.closed) {
          const a = ws(last.x, last.y);
          const b = ws(overlay.penHover.x, overlay.penHover.y);
          ctx.strokeStyle = 'rgba(13,153,255,0.6)';
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        for (const pt of path.points) {
          const a = ws(pt.x, pt.y);
          for (const [hx, hy] of [
            [pt.inX, pt.inY],
            [pt.outX, pt.outY],
          ]) {
            if (hx === pt.x && hy === pt.y) continue;
            const h = ws(hx, hy);
            ctx.strokeStyle = ACCENT;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(h.x, h.y);
            ctx.stroke();
            handle(ctx, h.x, h.y, 6, true);
          }
          handle(ctx, a.x, a.y, 7);
        }
      }
    }
  }

  // Trasformazione libera
  if (s.transform) {
    setScreen(ctx, dpr);
    const corners = boxCorners(s.transform.cur).map((p) => ws(p.x, p.y));
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1;
    ctx.beginPath();
    corners.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
    for (const h of handlePositions(s.transform.cur)) {
      const p = ws(h.p.x, h.p.y);
      handle(ctx, p.x, p.y, 8);
    }
    const c = ws(s.transform.cur.x + s.transform.cur.w / 2, s.transform.cur.y + s.transform.cur.h / 2);
    ctx.beginPath();
    ctx.arc(c.x, c.y, 4, 0, Math.PI * 2);
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  }

  // Ritaglio con regola dei terzi
  if (s.crop) {
    setScreen(ctx, dpr);
    const a = ws(s.crop.x, s.crop.y);
    const w = s.crop.w * z;
    const h = s.crop.h * z;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.rect(0, 0, ctx.canvas.width / dpr, ctx.canvas.height / dpr);
    ctx.rect(a.x, a.y + h, w, -h);
    ctx.fill('evenodd');
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.strokeRect(a.x + 0.5, a.y + 0.5, w, h);
    if (s.settings.cropShowThirds) {
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      for (let i = 1; i < 3; i++) {
        ctx.moveTo(a.x + (w * i) / 3, a.y);
        ctx.lineTo(a.x + (w * i) / 3, a.y + h);
        ctx.moveTo(a.x, a.y + (h * i) / 3);
        ctx.lineTo(a.x + w, a.y + (h * i) / 3);
      }
      ctx.stroke();
    }
    for (const h2 of handlePositions({ ...s.crop, rotation: 0 })) {
      const p = ws(h2.p.x, h2.p.y);
      handle(ctx, p.x, p.y, 8);
    }
  }

  // Righello di misurazione
  if (s.measure) {
    setScreen(ctx, dpr);
    const a = ws(s.measure.x1, s.measure.y1);
    const b = ws(s.measure.x2, s.measure.y2);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    handle(ctx, a.x, a.y, 6, true);
    handle(ctx, b.x, b.y, 6, true);
    const d = distance({ x: s.measure.x1, y: s.measure.y1 }, { x: s.measure.x2, y: s.measure.y2 });
    const ang = angleDeg({ x: s.measure.x1, y: s.measure.y1 }, { x: s.measure.x2, y: s.measure.y2 });
    const label = `${d.toFixed(1)} px  ${ang.toFixed(1)}°`;
    ctx.font = '11px Inter, system-ui, sans-serif';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(20,20,20,0.85)';
    ctx.fillRect(b.x + 8, b.y + 8, tw + 10, 18);
    ctx.fillStyle = '#e5e5e5';
    ctx.fillText(label, b.x + 13, b.y + 21);
  }

  // Linea sfumatura
  if (overlay.gradient) {
    setScreen(ctx, dpr);
    const a = ws(overlay.gradient.x1, overlay.gradient.y1);
    const b = ws(overlay.gradient.x2, overlay.gradient.y2);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    handle(ctx, a.x, a.y, 7, true);
    handle(ctx, b.x, b.y, 7, true);
  }

  // Sorgente timbro clone / pennello correttivo
  if (overlay.cloneSource && (s.tool === 'clone-stamp' || s.tool === 'healing')) {
    setScreen(ctx, dpr);
    let src = overlay.cloneSource;
    if (overlay.cloneOffset && overlay.brushPos) src = { x: overlay.brushPos.x + overlay.cloneOffset.x, y: overlay.brushPos.y + overlay.cloneOffset.y };
    const p = ws(src.x, src.y);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(4, (s.settings.brushSize / 2) * z), 0, Math.PI * 2);
    ctx.moveTo(p.x - 6, p.y);
    ctx.lineTo(p.x + 6, p.y);
    ctx.moveTo(p.x, p.y - 6);
    ctx.lineTo(p.x, p.y + 6);
    ctx.stroke();
  }

  // Anteprima cerotto (patch)
  if (overlay.patchDelta && s.selection) {
    setWorld(ctx, s, dpr);
    ctx.save();
    ctx.translate(overlay.patchDelta.x, overlay.patchDelta.y);
    ctx.lineWidth = 1 / z;
    ctx.strokeStyle = ACCENT;
    ctx.stroke(s.selection.edges);
    ctx.restore();
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

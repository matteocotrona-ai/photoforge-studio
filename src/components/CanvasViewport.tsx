import { useEffect, useRef, useState } from 'react';
import { startEngine } from '../engine/canvasEngine';
import { screenToWorld } from '../engine/geometry';
import { addImageLayer, fileToCanvas, IMAGE_EXT, openFiles, placeInFrame } from '../io/imageIO';
import { getState, useEditorStore } from '../state/useEditorStore';
import { BRUSH_CURSOR_TOOLS, dispatchPointer } from '../tools/toolRegistry';
import { layerAt, type ToolPointer } from '../tools/toolUtils';
import { BrushCursor } from './canvas/BrushCursor';
import { RULER, Ruler } from './canvas/Rulers';
import { TextEditorOverlay } from './canvas/TextEditorOverlay';

/** Area di lavoro: righelli, canvas della vista con motore di rendering, cursori, drag & drop. */

function cursorClass(tool: string, spacePan: boolean, dragging: boolean, transform: boolean): string {
  if (spacePan || tool === 'hand') return dragging ? 'cursor-grabbing' : 'cursor-grab';
  if (transform) return 'cursor-move';
  if (BRUSH_CURSOR_TOOLS.includes(tool as never)) return 'cursor-none-canvas';
  if (tool === 'zoom') return 'cursor-zoom-in';
  if (tool === 'text') return 'cursor-text';
  if (tool === 'move' || tool === 'artboard') return 'cursor-default';
  if (tool === 'eyedropper' || tool === 'bucket' || tool === 'magic-eraser') return 'cursor-copy';
  return 'cursor-crosshair';
}

export function CanvasViewport() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dragging, setDragging] = useState(false);
  const [dropHint, setDropHint] = useState(false);
  const showRulers = useEditorStore((s) => s.showRulers);
  const tool = useEditorStore((s) => s.tool);
  const spacePan = useEditorStore((s) => s.spacePan);
  const transform = useEditorStore((s) => !!s.transform);
  const offset = showRulers ? RULER : 0;

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const stop = startEngine(c);
    let first = true;
    const ro = new ResizeObserver(() => {
      getState().setViewport(c.clientWidth, c.clientHeight);
      if (first) {
        first = false;
        getState().fitToScreen();
      }
    });
    ro.observe(c);
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      const s = getState();
      if (e.ctrlKey || e.metaKey || e.altKey) {
        s.zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), e.clientX - r.left, e.clientY - r.top);
      } else if (e.shiftKey) {
        s.setView({ panX: s.view.panX - (e.deltaY || e.deltaX) });
      } else {
        s.setView({ panX: s.view.panX - e.deltaX, panY: s.view.panY - e.deltaY });
      }
    };
    c.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      stop();
      ro.disconnect();
      c.removeEventListener('wheel', onWheel);
    };
  }, []);

  const toPointer = (e: React.PointerEvent | React.MouseEvent): ToolPointer => {
    const c = canvasRef.current as HTMLCanvasElement;
    const r = c.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const w = screenToWorld(getState().view, sx, sy);
    return {
      x: w.x,
      y: w.y,
      sx,
      sy,
      shift: e.shiftKey,
      alt: e.altKey,
      ctrl: e.ctrlKey || e.metaKey,
      button: e.button,
      pressure: 'pressure' in e ? (e as React.PointerEvent).pressure || 0.5 : 0.5,
    };
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDropHint(false);
    const files = Array.from(e.dataTransfer.files);
    if (!files.length) return;
    const p = toPointer(e);
    const docs = files.filter((f) => /\.(psd|json)$/i.test(f.name));
    const images = files.filter((f) => IMAGE_EXT.test(f.name) || f.type.startsWith('image/'));
    if (docs.length) await openFiles(docs, 'open');
    const frameHit = layerAt(p, (l) => l.type === 'frame');
    for (const img of images) {
      try {
        const canvas = await fileToCanvas(img);
        if (frameHit && !frameHit.locked) placeInFrame(frameHit.id, canvas);
        else addImageLayer(canvas, img.name, { x: p.x, y: p.y });
      } catch (err) {
        getState().toast('error', err instanceof Error ? err.message : 'Immagine non valida');
      }
    }
    const other = files.length - docs.length - images.length;
    if (other > 0) getState().toast('warning', `${other} file ignorati: formato non supportato.`);
  };

  return (
    <div ref={wrapRef} className="relative flex-1 min-w-0 min-h-0 overflow-hidden bg-ws">
      {showRulers && (
        <>
          <div className="absolute top-0 left-0 w-[20px] h-[20px] bg-bar border-r border-b border-line z-10" />
          <Ruler orientation="h" />
          <Ruler orientation="v" />
        </>
      )}
      <div className="absolute" style={{ left: offset, top: offset, right: 0, bottom: 0 }}>
        <canvas
          ref={canvasRef}
          className={`absolute inset-0 w-full h-full touch-none ${cursorClass(tool, spacePan, dragging, transform)}`}
          onPointerDown={(e) => {
            if (e.button === 2) return;
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            setDragging(true);
            dispatchPointer('down', toPointer(e));
          }}
          onPointerMove={(e) => {
            const p = toPointer(e);
            getState().setCursor({ x: p.x, y: p.y });
            dispatchPointer(e.buttons ? 'move' : 'hover', p);
          }}
          onPointerUp={(e) => {
            setDragging(false);
            dispatchPointer('up', toPointer(e));
          }}
          onPointerCancel={(e) => {
            setDragging(false);
            dispatchPointer('up', toPointer(e));
          }}
          onPointerLeave={() => useEditorStore.setState({ cursor: null })}
          onDoubleClick={(e) => dispatchPointer('dblclick', toPointer(e))}
          onContextMenu={(e) => e.preventDefault()}
          onDragOver={(e) => {
            e.preventDefault();
            setDropHint(true);
          }}
          onDragLeave={() => setDropHint(false)}
          onDrop={(e) => void onDrop(e)}
        />
        <BrushCursor />
        <TextEditorOverlay />
        {dropHint && (
          <div className="absolute inset-3 border-2 border-dashed border-accent rounded-lg pointer-events-none flex items-center justify-center bg-accent/5">
            <span className="bg-bar px-3 py-1.5 rounded border border-line">Rilascia immagini (come livelli), .psd o progetti .json</span>
          </div>
        )}
      </div>
    </div>
  );
}

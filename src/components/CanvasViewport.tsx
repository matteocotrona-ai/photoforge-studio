import { useEffect, useRef, useState } from 'react';
import { startEngine } from '../engine/canvasEngine';
import { screenToWorld } from '../engine/geometry';
import { handleDroppedFiles } from '../io/dropFiles';
import { getState, useEditorStore } from '../state/useEditorStore';
import { BRUSH_CURSOR_TOOLS, dispatchPointer } from '../tools/toolRegistry';
import type { ToolPointer } from '../tools/toolUtils';
import { BrushCursor } from './canvas/BrushCursor';
import { RULER, Ruler } from './canvas/Rulers';
import { TextEditorOverlay } from './canvas/TextEditorOverlay';
import { TouchGestures } from './canvas/touchGestures';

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
  const gestures = useRef(new TouchGestures());
  // tratto iniziato con un dito: se arriva il secondo dito subito dopo, il tratto viene annullato
  const stroke = useRef<{ at: number; entry: unknown } | null>(null);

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

  /** Il secondo dito trasforma il tocco in gesto: chiude il tratto e, se era appena iniziato, lo annulla. */
  const cancelStroke = (p: ToolPointer) => {
    const started = stroke.current;
    stroke.current = null;
    if (!started) return;
    setDragging(false);
    dispatchPointer('up', p);
    const s = getState();
    if (Date.now() - started.at < 400 && s.history[s.historyIndex] !== started.entry) s.undo();
  };

  const endPointer = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      const gesture = gestures.current.active;
      gestures.current.up(e.pointerId);
      if (gesture) return;
      stroke.current = null;
    }
    setDragging(false);
    dispatchPointer('up', toPointer(e));
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDropHint(false);
    const files = Array.from(e.dataTransfer.files);
    if (!files.length) return;
    await handleDroppedFiles(files, toPointer(e));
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
            if (e.pointerType === 'touch') {
              const p = toPointer(e);
              if (gestures.current.down(e.pointerId, { x: p.sx, y: p.sy })) {
                cancelStroke(p);
                return;
              }
              if (gestures.current.active) return;
              const s = getState();
              stroke.current = { at: Date.now(), entry: s.history[s.historyIndex] };
            }
            setDragging(true);
            dispatchPointer('down', toPointer(e));
          }}
          onPointerMove={(e) => {
            if (e.pointerType === 'touch' && gestures.current.active) {
              const p = toPointer(e);
              const step = gestures.current.move(e.pointerId, { x: p.sx, y: p.sy });
              if (step) {
                const s = getState();
                s.setView({ panX: s.view.panX + step.dx, panY: s.view.panY + step.dy });
                if (step.zoom !== 1) s.zoomAt(step.zoom, step.mid.x, step.mid.y);
              }
              return;
            }
            const p = toPointer(e);
            getState().setCursor({ x: p.x, y: p.y });
            dispatchPointer(e.buttons ? 'move' : 'hover', p);
          }}
          onPointerUp={(e) => endPointer(e)}
          onPointerCancel={(e) => endPointer(e)}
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

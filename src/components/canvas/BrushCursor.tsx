import { useEditorStore } from '../../state/useEditorStore';
import { BRUSH_CURSOR_TOOLS } from '../../tools/toolRegistry';

/** Cursore SVG dinamico: cerchio alla dimensione reale del pennello moltiplicata per lo zoom. */
export function BrushCursor() {
  const cursor = useEditorStore((s) => s.cursor);
  const tool = useEditorStore((s) => s.tool);
  const size = useEditorStore((s) => s.settings.brushSize);
  const hardness = useEditorStore((s) => s.settings.hardness);
  const view = useEditorStore((s) => s.view);
  const spacePan = useEditorStore((s) => s.spacePan);
  const transform = useEditorStore((s) => s.transform);
  if (!cursor || spacePan || transform || !BRUSH_CURSOR_TOOLS.includes(tool)) return null;
  const d = Math.max(3, size * view.zoom);
  const sx = cursor.x * view.zoom + view.panX;
  const sy = cursor.y * view.zoom + view.panY;
  const pad = 2;
  const box = d + pad * 2;
  const r = d / 2;
  const square = tool === 'pencil';
  return (
    <svg
      className="absolute pointer-events-none z-20"
      width={box}
      height={box}
      style={{ left: sx - box / 2, top: sy - box / 2, overflow: 'visible' }}
    >
      {square ? (
        <>
          <rect x={pad} y={pad} width={d} height={d} fill="none" stroke="#000" strokeWidth={1.5} opacity={0.6} />
          <rect x={pad} y={pad} width={d} height={d} fill="none" stroke="#fff" strokeWidth={0.75} />
        </>
      ) : (
        <>
          <circle cx={box / 2} cy={box / 2} r={r} fill="none" stroke="#000" strokeWidth={1.5} opacity={0.6} />
          <circle cx={box / 2} cy={box / 2} r={r} fill="none" stroke="#fff" strokeWidth={0.75} />
          {hardness < 0.95 && r > 8 && (
            <circle cx={box / 2} cy={box / 2} r={Math.max(1, r * hardness)} fill="none" stroke="#fff" strokeWidth={0.6} strokeDasharray="2 3" opacity={0.7} />
          )}
        </>
      )}
      <g stroke="#fff" strokeWidth={1} style={{ mixBlendMode: 'difference' }}>
        <line x1={box / 2 - 4} y1={box / 2} x2={box / 2 + 4} y2={box / 2} />
        <line x1={box / 2} y1={box / 2 - 4} x2={box / 2} y2={box / 2 + 4} />
      </g>
    </svg>
  );
}

import { PROFILE_LABELS } from '../engine/colorManagement';
import { angleDeg, distance } from '../engine/geometry';
import { useEditorStore } from '../state/useEditorStore';
import { toolMeta } from '../tools/toolRegistry';
import { formatNumber, formatZoom } from './format';

/** Barra di stato: dimensioni, zoom, coordinate, misure, profilo colore, livelli, strumento. */

const ZOOMS = [0.0625, 0.125, 0.25, 0.333, 0.5, 0.667, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 32];

export function StatusBar() {
  const doc = useEditorStore((s) => s.doc);
  const zoom = useEditorStore((s) => s.view.zoom);
  const cursor = useEditorStore((s) => s.cursor);
  const measure = useEditorStore((s) => s.measure);
  const tool = useEditorStore((s) => s.tool);
  const selection = useEditorStore((s) => s.selection);
  const icc = useEditorStore((s) => s.iccProfile);
  const viewport = useEditorStore((s) => s.viewport);
  const zoomAt = useEditorStore((s) => s.zoomAt);
  const ab = doc.artboards[0];
  return (
    <footer className="h-6 shrink-0 bg-bar border-t border-line flex items-center gap-4 px-3 text-[11px] text-muted whitespace-nowrap overflow-hidden">
      <span className="flex items-center gap-1">
        <select
          className="h-[18px] text-[11px] py-0"
          aria-label="Zoom"
          value={ZOOMS.find((z) => Math.abs(z - zoom) < 0.001) ?? 'custom'}
          onChange={(e) => {
            const z = parseFloat(e.target.value);
            if (!Number.isNaN(z)) zoomAt(z / zoom, viewport.w / 2, viewport.h / 2);
          }}
        >
          {!ZOOMS.some((z) => Math.abs(z - zoom) < 0.001) && <option value="custom">{formatZoom(zoom)}</option>}
          {ZOOMS.map((z) => (
            <option key={z} value={z}>
              {formatZoom(z)}
            </option>
          ))}
        </select>
      </span>
      <span>
        Doc: <span className="text-fg">{ab ? `${ab.width} × ${ab.height}` : `${doc.width} × ${doc.height}`} px</span>
        {doc.artboards.length > 1 && ` (${doc.artboards.length} tavole)`}
      </span>
      <span className="w-[120px]">
        {cursor ? (
          <>
            X: <span className="text-fg">{Math.round(cursor.x)}</span> Y: <span className="text-fg">{Math.round(cursor.y)}</span>
          </>
        ) : (
          'X: — Y: —'
        )}
      </span>
      {selection && (
        <span>
          Selezione: <span className="text-fg">{selection.bounds.w} × {selection.bounds.h}</span>
        </span>
      )}
      {measure && (
        <span>
          Misura: <span className="text-fg">{formatNumber(distance({ x: measure.x1, y: measure.y1 }, { x: measure.x2, y: measure.y2 }))} px</span> ∠{' '}
          <span className="text-fg">{formatNumber(angleDeg({ x: measure.x1, y: measure.y1 }, { x: measure.x2, y: measure.y2 }))}°</span>
        </span>
      )}
      <span className="flex-1" />
      <span title={icc ? `ICC: ${icc.description}` : undefined}>
        Profilo: <span className={doc.softProof ? 'text-[#f5a524]' : 'text-fg'}>{PROFILE_LABELS[doc.colorProfile]}</span>
        {doc.softProof && ' · prova colori'}
        {icc && ` · ICC: ${icc.description}`}
      </span>
      <span>
        Livelli: <span className="text-fg">{doc.layers.length}</span>
      </span>
      <span>
        Strumento: <span className="text-fg">{toolMeta(tool).label}</span>
      </span>
    </footer>
  );
}

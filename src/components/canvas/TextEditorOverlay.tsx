import { useEffect, useRef } from 'react';
import { useEditorStore } from '../../state/useEditorStore';
import { commitTextEditing, setLiveText } from '../../tools/vectorTools';

/** Editor inline del testo vettoriale: textarea sovrapposta e allineata al livello. */
export function TextEditorOverlay() {
  const te = useEditorStore((s) => s.textEditing);
  const layer = useEditorStore((s) => s.doc.layers.find((l) => l.id === s.textEditing?.layerId));
  const view = useEditorStore((s) => s.view);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !te) return;
    el.focus();
    if (!te.isNew) el.select();
  }, [te]);

  if (!te || !layer?.text) return null;
  const t = layer.text;
  const z = view.zoom;
  const pad = Math.ceil(t.fontSize * 0.2);
  const left = layer.x * z + view.panX;
  const top = layer.y * z + view.panY;
  const lines = t.text.split('\n');
  return (
    <textarea
      ref={ref}
      value={t.text}
      spellCheck={false}
      onChange={(e) => setLiveText(layer.id, e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
          e.preventDefault();
          commitTextEditing();
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute z-30 resize-none bg-transparent outline-none border border-dashed border-accent overflow-hidden"
      style={{
        left,
        top,
        width: Math.max(layer.canvas.width * z, 40) + t.fontSize * z,
        height: Math.max(layer.canvas.height * z, t.fontSize * t.lineHeight * z + pad * 2 * z),
        padding: `${(pad + (t.fontSize * t.lineHeight - t.fontSize) / 2) * z}px ${pad * z}px`,
        font: `${t.fontWeight} ${t.fontSize * z}px ${t.fontFamily}`,
        lineHeight: `${t.fontSize * t.lineHeight * z}px`,
        color: t.color,
        textAlign: t.align,
        transform: layer.rotation ? `rotate(${layer.rotation}rad)` : undefined,
        transformOrigin: 'center',
        caretColor: '#0d99ff',
        whiteSpace: 'pre',
      }}
      rows={lines.length}
      placeholder="Digita il testo…"
    />
  );
}

import { useEditorStore } from '../state/useEditorStore';

/**
 * Scheda del documento come in Photoshop: "Nome @ 100% (Livello 1, RGB/8)". Con la prova colori
 * attiva Photoshop aggiunge lo spazio simulato ("RGB/8/CMYK"); il profilo P3 è indicato tra parentesi.
 */
export function documentTabLabel(o: { name: string; zoom: number; layer: string | null; profile: string; softProof: boolean }): string {
  const zoom = o.zoom >= 1 ? Math.round(o.zoom * 100) : Math.round(o.zoom * 1000) / 10;
  const mode = `RGB/8${o.profile === 'display-p3' ? ' P3' : ''}${o.softProof ? '/CMYK' : ''}`;
  return `${o.name} @ ${zoom}% (${o.layer ? `${o.layer}, ` : ''}${mode})`;
}

export function DocumentTab() {
  const name = useEditorStore((s) => s.doc.name);
  const zoom = useEditorStore((s) => s.view.zoom);
  const layer = useEditorStore((s) => s.activeLayer()?.name ?? null);
  const profile = useEditorStore((s) => s.doc.colorProfile);
  const softProof = useEditorStore((s) => s.doc.softProof);
  const smartDepth = useEditorStore((s) => s.smartStack.length);
  const label = documentTabLabel({ name, zoom, layer, profile, softProof });
  return (
    <div className="h-[26px] shrink-0 flex items-end bg-bar border-b border-line" role="tablist" aria-label="Documenti aperti">
      <div role="tab" aria-selected="true" className="h-[24px] max-w-[70%] flex items-center px-3 bg-ws border-t border-x border-line rounded-t-[3px] ml-1 text-fg" title={label}>
        <span className="truncate">{smartDepth > 0 ? `Contenuto Smart Object · ${label}` : label}</span>
      </div>
    </div>
  );
}

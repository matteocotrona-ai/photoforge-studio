import { useState, type MouseEvent } from 'react';
import { ChevronDown, ChevronRight, Folder, Plus } from 'lucide-react';
import { getState, useEditorStore } from '../../state/useEditorStore';
import { IconButton } from '../ui/Controls';
import { PanelFooter } from './PanelChrome';
import { SWATCH_GROUPS } from './swatchGroups';

/**
 * Pannello Campioni come in Photoshop: in alto i campioni personali (modificabili), sotto le cartelle
 * dei gruppi predefiniti, chiuse finché non si fa clic. Clic: primo piano, Ctrl+clic: sfondo,
 * Alt+clic su un campione personale: elimina.
 */

function Swatch({ color, removable }: { color: string; removable: boolean }) {
  const pick = (e: MouseEvent) => {
    const s = getState();
    if (removable && e.altKey) useEditorStore.setState({ swatches: s.swatches.filter((x) => x !== color) });
    else if (e.ctrlKey || e.metaKey) s.setBg(color);
    else s.setFg(color);
  };
  return (
    <button
      className="w-[18px] h-[18px] border border-[#111] hover:outline hover:outline-1 hover:outline-white"
      style={{ background: color }}
      title={`${color} · clic: primo piano · Ctrl+clic: sfondo${removable ? ' · Alt+clic: elimina' : ''}`}
      aria-label={`Campione ${color}`}
      onClick={pick}
    />
  );
}

function Grid({ colors, removable }: { colors: string[]; removable: boolean }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,18px)] gap-1 pl-5 pr-1 pb-2 pt-0.5">
      {colors.map((c) => (
        <Swatch key={c} color={c} removable={removable} />
      ))}
    </div>
  );
}

function FolderRow({ name, open, onToggle }: { name: string; open: boolean; onToggle: () => void }) {
  return (
    <button className="w-full h-[24px] flex items-center gap-1 text-left text-fg hover:bg-hover px-1" aria-expanded={open} onClick={onToggle}>
      {open ? <ChevronDown size={12} className="text-muted" /> : <ChevronRight size={12} className="text-muted" />}
      <Folder size={13} className="text-muted" />
      <span>{name}</span>
    </button>
  );
}

export function SwatchesPanel() {
  const swatches = useEditorStore((s) => s.swatches);
  const fg = useEditorStore((s) => s.fg);
  const [open, setOpen] = useState<Record<string, boolean>>({ Personali: true });
  const toggle = (name: string) => setOpen((o) => ({ ...o, [name]: !o[name] }));
  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto py-1.5">
        <FolderRow name="Personali" open={!!open.Personali} onToggle={() => toggle('Personali')} />
        {open.Personali &&
          (swatches.length ? (
            <Grid colors={swatches} removable />
          ) : (
            <p className="pl-6 pb-2 text-muted">Nessun campione: usa + per aggiungere il colore di primo piano.</p>
          ))}
        {SWATCH_GROUPS.map((g) => (
          <div key={g.name}>
            <FolderRow name={g.name} open={!!open[g.name]} onToggle={() => toggle(g.name)} />
            {open[g.name] && <Grid colors={g.colors} removable={false} />}
          </div>
        ))}
      </div>
      <PanelFooter info={`${swatches.length} campioni personali`}>
        <IconButton title="Aggiungi il colore di primo piano ai campioni" onClick={() => getState().addSwatch(fg)} disabled={swatches.includes(fg)}>
          <Plus size={15} />
        </IconButton>
      </PanelFooter>
    </>
  );
}

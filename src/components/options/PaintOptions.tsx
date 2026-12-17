import { useEditorStore } from '../../state/useEditorStore';
import type { ToolSettings } from '../../types/tools';
import { overlay } from '../../tools/toolState';
import { Divider, InlineSlider, Label, NumberField, Select, Toggle } from '../ui/Controls';

/** Opzioni di pennelli, gomme, strumenti di ritocco, riempimento e selezione. */

function useSettings(): [ToolSettings, (p: Partial<ToolSettings>) => void] {
  return [useEditorStore((s) => s.settings), useEditorStore((s) => s.setSettings)];
}

export function BrushOptions({ mixer, history }: { mixer?: boolean; history?: boolean }) {
  const [st, set] = useSettings();
  const histLabel = useEditorStore((s) => s.history[s.historyBrushSource]?.label ?? '—');
  return (
    <>
      <Label>Dim.:</Label>
      <NumberField value={st.brushSize} min={1} max={2500} onChange={(v) => set({ brushSize: v })} suffix="px" />
      <InlineSlider label="Durezza" value={st.hardness} min={0} max={1} step={0.01} scale={100} suffix="%" onChange={(v) => set({ hardness: v })} />
      <Divider />
      <InlineSlider label="Opacità" value={st.opacity} min={0.01} max={1} step={0.01} scale={100} suffix="%" onChange={(v) => set({ opacity: v })} />
      <InlineSlider label="Flusso" value={st.flow} min={0.01} max={1} step={0.01} scale={100} suffix="%" onChange={(v) => set({ flow: v })} />
      <InlineSlider label="Smussatura" value={st.smoothing} min={0} max={1} step={0.01} scale={100} suffix="%" onChange={(v) => set({ smoothing: v })} />
      {mixer && (
        <>
          <Divider />
          <InlineSlider label="Bagnato" value={st.mixerWet} min={0} max={1} step={0.01} scale={100} suffix="%" onChange={(v) => set({ mixerWet: v })} />
          <InlineSlider label="Carico" value={st.mixerLoad} min={0} max={1} step={0.01} scale={100} suffix="%" onChange={(v) => set({ mixerLoad: v })} />
        </>
      )}
      {history && (
        <>
          <Divider />
          <Label>Sorgente storia:</Label>
          <span className="text-accent truncate max-w-[180px]">{histLabel}</span>
          <span className="text-muted">(scegli nel pannello Storia)</span>
        </>
      )}
    </>
  );
}

export function PencilOptions() {
  const [st, set] = useSettings();
  return (
    <>
      <Label>Dim.:</Label>
      <NumberField value={st.brushSize} min={1} max={500} onChange={(v) => set({ brushSize: Math.round(v) })} suffix="px" />
      <InlineSlider label="Opacità" value={st.opacity} min={0.01} max={1} step={0.01} scale={100} suffix="%" onChange={(v) => set({ opacity: v })} />
      <span className="text-muted">Pixel-perfect attivo a 1 px (senza anti-alias)</span>
    </>
  );
}

export function ToleranceOptions({ opacity, sampleAll }: { opacity?: boolean; sampleAll?: boolean }) {
  const [st, set] = useSettings();
  return (
    <>
      <Label>Tolleranza:</Label>
      <NumberField value={st.tolerance} min={0} max={255} onChange={(v) => set({ tolerance: v })} />
      <Toggle label="Contigui" checked={st.contiguous} onChange={(v) => set({ contiguous: v })} />
      {sampleAll && <Toggle label="Campiona tutti i livelli" checked={st.sampleAllLayers} onChange={(v) => set({ sampleAllLayers: v })} />}
      {opacity && <InlineSlider label="Opacità" value={st.opacity} min={0.01} max={1} step={0.01} scale={100} suffix="%" onChange={(v) => set({ opacity: v })} />}
    </>
  );
}

export function RetouchOptions({ kind }: { kind: 'clone' | 'healing' | 'patch' | 'blur' | 'tone' | 'sponge' }) {
  const [st, set] = useSettings();
  return (
    <>
      {kind !== 'patch' && (
        <>
          <Label>Dim.:</Label>
          <NumberField value={st.brushSize} min={1} max={2500} onChange={(v) => set({ brushSize: v })} suffix="px" />
          <InlineSlider label="Durezza" value={st.hardness} min={0} max={1} step={0.01} scale={100} suffix="%" onChange={(v) => set({ hardness: v })} />
          <Divider />
        </>
      )}
      {(kind === 'clone' || kind === 'healing') && (
        <>
          <InlineSlider label="Opacità" value={st.opacity} min={0.01} max={1} step={0.01} scale={100} suffix="%" onChange={(v) => set({ opacity: v })} />
          <Toggle label="Allineato" checked={st.cloneAligned} onChange={(v) => set({ cloneAligned: v })} />
          <button className="text-accent hover:underline" onClick={() => {
              overlay.cloneSource = null;
              overlay.cloneOffset = null;
            }}>
            Azzera sorgente
          </button>
          <span className="text-muted">
            Alt+clic: sorgente{kind === 'healing' ? ' · senza sorgente = correttivo al volo (content-aware)' : ''}
          </span>
        </>
      )}
      {kind === 'patch' && <span className="text-muted">Disegna il contorno dell’area, poi trascinala sulla zona sorgente da usare per la correzione.</span>}
      {(kind === 'blur' || kind === 'sponge') && (
        <InlineSlider label={kind === 'blur' ? 'Intensità' : 'Flusso'} value={st.strength} min={0.01} max={1} step={0.01} scale={100} suffix="%" onChange={(v) => set({ strength: v })} />
      )}
      {kind === 'sponge' && (
        <>
          <Label>Modo:</Label>
          <Select value={st.spongeMode} onChange={(v) => set({ spongeMode: v })} options={[{ value: 'desaturate', label: 'Desatura' }, { value: 'saturate', label: 'Satura' }]} />
        </>
      )}
      {kind === 'tone' && (
        <>
          <Label>Intervallo:</Label>
          <Select
            value={st.toneRange}
            onChange={(v) => set({ toneRange: v })}
            options={[
              { value: 'shadows', label: 'Ombre' },
              { value: 'midtones', label: 'Mezzitoni' },
              { value: 'highlights', label: 'Luci' },
            ]}
          />
          <InlineSlider label="Esposizione" value={st.exposure} min={0.01} max={1} step={0.01} scale={100} suffix="%" onChange={(v) => set({ exposure: v })} />
        </>
      )}
    </>
  );
}

const MODES = [
  { id: 'new', label: 'Nuova selezione', glyph: '▢' },
  { id: 'add', label: 'Aggiungi (Shift)', glyph: '⊞' },
  { id: 'subtract', label: 'Sottrai (Alt)', glyph: '⊟' },
  { id: 'intersect', label: 'Interseca (Shift+Alt)', glyph: '⧈' },
] as const;

export function SelectionOptions({ tool }: { tool: string }) {
  const [st, set] = useSettings();
  return (
    <>
      {MODES.map((m) => (
        <button
          key={m.id}
          title={m.label}
          onClick={() => set({ selectionMode: m.id })}
          className={`w-6 h-6 rounded-[3px] text-[14px] ${st.selectionMode === m.id ? 'bg-[#4a4a4a] text-white' : 'text-muted hover:bg-hover'}`}
        >
          {m.glyph}
        </button>
      ))}
      <Divider />
      {(tool === 'magic-wand' || tool === 'quick-select') && <ToleranceOptions sampleAll />}
      {tool === 'quick-select' && (
        <>
          <Label>Dim.:</Label>
          <NumberField value={st.brushSize} min={2} max={500} onChange={(v) => set({ brushSize: v })} suffix="px" />
        </>
      )}
      {tool === 'lasso-magnetic' && (
        <>
          <Label>Larghezza:</Label>
          <NumberField value={st.magneticWidth} min={2} max={40} onChange={(v) => set({ magneticWidth: v })} suffix="px" />
          <Label>Frequenza:</Label>
          <NumberField value={st.magneticFrequency} min={1} max={100} onChange={(v) => set({ magneticFrequency: v })} />
        </>
      )}
      {tool !== 'magic-wand' && tool !== 'quick-select' && (
        <>
          <Label>Sfumatura:</Label>
          <NumberField value={st.feather} min={0} max={250} onChange={(v) => set({ feather: v })} suffix="px" />
        </>
      )}
      <Toggle label="Anti-alias" checked={st.antiAlias} onChange={(v) => set({ antiAlias: v })} />
      {(tool === 'lasso-poly' || tool === 'lasso-magnetic') && <span className="text-muted">Invio o doppio clic per chiudere · Esc per annullare</span>}
    </>
  );
}

export function GradientOptions() {
  const [st, set] = useSettings();
  const fg = useEditorStore((s) => s.fg);
  const bg = useEditorStore((s) => s.bg);
  return (
    <>
      <span
        className="w-24 h-4 rounded-sm border border-line"
        style={{ background: st.gradientKind === 'linear' ? `linear-gradient(90deg, ${st.gradientReverse ? bg : fg}, ${st.gradientReverse ? fg : bg})` : `radial-gradient(circle, ${st.gradientReverse ? bg : fg}, ${st.gradientReverse ? fg : bg})` }}
      />
      <Select value={st.gradientKind} onChange={(v) => set({ gradientKind: v })} options={[{ value: 'linear', label: 'Lineare' }, { value: 'radial', label: 'Radiale' }]} />
      <Toggle label="Inverti" checked={st.gradientReverse} onChange={(v) => set({ gradientReverse: v })} />
      <InlineSlider label="Opacità" value={st.opacity} min={0.01} max={1} step={0.01} scale={100} suffix="%" onChange={(v) => set({ opacity: v })} />
      <span className="text-muted">Trascina sulla tela · Shift: angoli di 45°</span>
    </>
  );
}

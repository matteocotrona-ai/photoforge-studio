import { AlignCenter, AlignLeft, AlignRight } from 'lucide-react';
import type { TextAlign } from '../../types/tools';
import { pickFiles, fileToCanvas, placeInFrame } from '../../io/imageIO';
import { rerenderVector } from '../../state/layerActions';
import { getState, useEditorStore } from '../../state/useEditorStore';
import { ColorInput } from '../ui/ColorInput';
import { Button, Divider, IconButton, Label, NumberField, Select, Toggle } from '../ui/Controls';

/** Opzioni degli strumenti vettoriali: Testo, Forme, Cornice. */

const FONTS = ['Inter, system-ui, sans-serif', 'Arial, sans-serif', 'Georgia, serif', '"Times New Roman", serif', '"Courier New", monospace', 'Verdana, sans-serif', 'Impact, sans-serif', '"Trebuchet MS", sans-serif'];

const ALIGN_TITLES: Record<TextAlign, string> = { left: 'Allinea testo a sinistra', center: 'Centra testo', right: 'Allinea testo a destra' };
const WEIGHTS: Record<string, string> = { '300': 'Light', '400': 'Regular', '500': 'Medium', '600': 'Semibold', '700': 'Bold', '800': 'Extrabold', '900': 'Black' };

export function TextOptions() {
  const st = useEditorStore((s) => s.settings);
  const set = useEditorStore((s) => s.setSettings);
  const layer = useEditorStore((s) => s.doc.layers.find((l) => l.id === s.activeLayerId && l.type === 'text'));
  const fg = useEditorStore((s) => s.fg);
  const t = layer?.text;
  type TextPatch = Partial<NonNullable<typeof t>>;
  /** Anteprima sul livello di testo attivo, senza passo di storia. */
  const preview = (p: TextPatch) => {
    if (layer?.text) rerenderVector(layer.id, { text: { ...layer.text, ...p } });
  };
  const commit = () => {
    if (layer) getState().commit('Formato testo');
  };
  /** Modifica immediata (menu, pulsanti): impostazioni dello strumento + livello + un passo di storia. */
  const update = (sp: Partial<typeof st>, tp: TextPatch) => {
    set(sp);
    preview(tp);
    commit();
  };
  return (
    <>
      <Select
        value={t?.fontFamily ?? st.fontFamily}
        className="w-40"
        onChange={(v) => update({ fontFamily: v }, { fontFamily: v })}
        options={FONTS.map((f) => ({ value: f, label: f.split(',')[0].replace(/"/g, '') }))}
      />
      <Select value={String(t?.fontWeight ?? st.fontWeight)} onChange={(v) => update({ fontWeight: +v }, { fontWeight: +v })} options={Object.keys(WEIGHTS).map((w) => ({ value: w, label: WEIGHTS[w] }))} />
      <NumberField
        value={t?.fontSize ?? st.fontSize}
        min={1}
        max={1000}
        title="Dimensione del testo"
        suffix="px"
        onChange={(v) => {
          set({ fontSize: v });
          preview({ fontSize: v });
        }}
        onCommit={commit}
      />
      <Label>Interlinea:</Label>
      <NumberField
        value={t?.lineHeight ?? st.lineHeight}
        min={0.5}
        max={4}
        step={0.05}
        title="Interlinea"
        onChange={(v) => {
          set({ lineHeight: v });
          preview({ lineHeight: v });
        }}
        onCommit={commit}
      />
      <Divider />
      {(['left', 'center', 'right'] as TextAlign[]).map((a) => {
        const I = a === 'left' ? AlignLeft : a === 'center' ? AlignCenter : AlignRight;
        return (
          <IconButton key={a} active={(t?.align ?? st.textAlign) === a} title={ALIGN_TITLES[a]} onClick={() => update({ textAlign: a }, { align: a })}>
            <I size={15} />
          </IconButton>
        );
      })}
      <Divider />
      <Label>Colore:</Label>
      <ColorInput
        title="Colore del testo"
        value={t?.color ?? fg}
        onPreview={(c) => {
          getState().setFg(c);
          preview({ color: c });
        }}
        onCommit={(c) => {
          getState().setFg(c);
          preview({ color: c });
          commit();
        }}
      />
      <span className="text-muted ml-2">Clic per un nuovo testo · clic su un testo per modificarlo · Esc o Ctrl+Invio per confermare</span>
    </>
  );
}

export function ShapeOptions() {
  const st = useEditorStore((s) => s.settings);
  const set = useEditorStore((s) => s.setSettings);
  return (
    <>
      <Select
        value={st.shapeKind}
        onChange={(v) => set({ shapeKind: v })}
        options={[
          { value: 'rect', label: 'Rettangolo' },
          { value: 'rounded', label: 'Rettangolo arrotondato' },
          { value: 'ellipse', label: 'Ellisse' },
          { value: 'line', label: 'Linea' },
          { value: 'arrow', label: 'Freccia' },
        ]}
      />
      <Toggle label="Riempimento (PP)" checked={st.shapeFill} onChange={(v) => set({ shapeFill: v })} />
      <Toggle label="Traccia (sfondo)" checked={st.shapeStroke} onChange={(v) => set({ shapeStroke: v })} />
      <Label>Spessore:</Label>
      <NumberField value={st.shapeStrokeWidth} min={1} max={200} onChange={(v) => set({ shapeStrokeWidth: v })} suffix="px" />
      {st.shapeKind === 'rounded' && (
        <>
          <Label>Raggio:</Label>
          <NumberField value={st.shapeRadius} min={0} max={1000} onChange={(v) => set({ shapeRadius: v })} suffix="px" />
        </>
      )}
      <span className="text-muted ml-2">Shift: proporzioni/45° · Alt: dal centro</span>
    </>
  );
}

export function FrameOptions() {
  const st = useEditorStore((s) => s.settings);
  const set = useEditorStore((s) => s.setSettings);
  const frame = useEditorStore((s) => s.doc.layers.find((l) => l.id === s.activeLayerId && l.type === 'frame'));
  const insert = async () => {
    if (!frame) return;
    const [f] = await pickFiles('image/*');
    if (!f) return;
    try {
      placeInFrame(frame.id, await fileToCanvas(f));
    } catch (e) {
      getState().toast('error', e instanceof Error ? e.message : 'Immagine non valida');
    }
  };
  return (
    <>
      <Select value={st.frameShape} onChange={(v) => set({ frameShape: v })} options={[{ value: 'rect', label: 'Cornice rettangolare' }, { value: 'ellipse', label: 'Cornice ellittica' }]} />
      <Button disabled={!frame} onClick={() => void insert()}>
        Inserisci immagine nella cornice…
      </Button>
      {frame?.frame?.content && (
        <>
          <Label>Scala contenuto:</Label>
          <NumberField
            value={Math.round(frame.frame.contentScale * 100)}
            min={10}
            max={800}
            suffix="%"
            title="Scala del contenuto della cornice"
            onChange={(v) => frame.frame && rerenderVector(frame.id, { frame: { ...frame.frame, contentScale: v / 100 } })}
            onCommit={() => getState().commit('Scala contenuto cornice')}
          />
        </>
      )}
      <span className="text-muted ml-2">Trascina per creare · trascina sul contenuto per riposizionarlo</span>
    </>
  );
}


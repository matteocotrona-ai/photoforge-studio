import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, AlignCenter, AlignLeft, AlignRight, Check, X } from 'lucide-react';
import type { TextAlign } from '../../types/tools';
import { angleDeg, distance } from '../../engine/geometry';
import { pickFiles, fileToCanvas, placeInFrame } from '../../io/imageIO';
import { activeArtboard, rerenderVector } from '../../state/layerActions';
import { getState, useEditorStore } from '../../state/useEditorStore';
import { cancelTransform, commitTransform, startTransform } from '../../tools/moveAndTransform';
import { applyCrop } from '../../tools/viewAndCropTools';
import { Button, Divider, IconButton, Label, NumberField, Select, Toggle } from '../ui/Controls';

/** Opzioni per Sposta, Trasformazione, Tavole, Testo, Forme, Cornice, Ritaglio, Sezioni, Vista e misure. */

function align(where: 'l' | 'ch' | 'r' | 't' | 'cv' | 'b'): void {
  const s = getState();
  const l = s.activeLayer();
  if (!l) return;
  const ab = activeArtboard();
  const w = l.canvas.width;
  const h = l.canvas.height;
  const patch: { x?: number; y?: number } = {};
  if (where === 'l') patch.x = ab.x;
  if (where === 'ch') patch.x = Math.round(ab.x + (ab.width - w) / 2);
  if (where === 'r') patch.x = ab.x + ab.width - w;
  if (where === 't') patch.y = ab.y;
  if (where === 'cv') patch.y = Math.round(ab.y + (ab.height - h) / 2);
  if (where === 'b') patch.y = ab.y + ab.height - h;
  s.updateLayer(l.id, { ...patch, version: l.version });
  s.commit('Allinea livello');
}

export function MoveOptions() {
  const st = useEditorStore((s) => s.settings);
  const set = useEditorStore((s) => s.setSettings);
  return (
    <>
      <Toggle label="Selezione automatica" checked={st.autoSelectLayer} onChange={(v) => set({ autoSelectLayer: v })} title="Seleziona il livello cliccato (o Ctrl+clic)" />
      <Divider />
      <Button onClick={startTransform}>Trasformazione libera (Ctrl+T)</Button>
      <Divider />
      <Label>Allinea alla tavola:</Label>
      <IconButton title="Allinea a sinistra" onClick={() => align('l')}>
        <AlignStartVertical size={15} />
      </IconButton>
      <IconButton title="Centra orizzontalmente" onClick={() => align('ch')}>
        <AlignCenterVertical size={15} />
      </IconButton>
      <IconButton title="Allinea a destra" onClick={() => align('r')}>
        <AlignEndVertical size={15} />
      </IconButton>
      <IconButton title="Allinea in alto" onClick={() => align('t')}>
        <AlignStartHorizontal size={15} />
      </IconButton>
      <IconButton title="Centra verticalmente" onClick={() => align('cv')}>
        <AlignCenterHorizontal size={15} />
      </IconButton>
      <IconButton title="Allinea in basso" onClick={() => align('b')}>
        <AlignEndHorizontal size={15} />
      </IconButton>
      <span className="text-muted ml-2">Frecce: sposta 1px (Shift 10px)</span>
    </>
  );
}

export function TransformOptions() {
  const t = useEditorStore((s) => s.transform);
  if (!t) return null;
  const set = (p: Partial<typeof t.cur>) => useEditorStore.setState({ transform: { ...t, cur: { ...t.cur, ...p } } });
  const pctW = (t.cur.w / t.orig.w) * 100;
  const pctH = (t.cur.h / t.orig.h) * 100;
  return (
    <>
      <Label>X:</Label>
      <NumberField value={Math.round(t.cur.x)} onChange={(v) => set({ x: v })} suffix="px" />
      <Label>Y:</Label>
      <NumberField value={Math.round(t.cur.y)} onChange={(v) => set({ y: v })} suffix="px" />
      <Divider />
      <Label>L:</Label>
      <NumberField value={Math.round(pctW * 10) / 10} min={1} onChange={(v) => set({ w: (t.orig.w * v) / 100 })} suffix="%" />
      <Label>A:</Label>
      <NumberField value={Math.round(pctH * 10) / 10} min={1} onChange={(v) => set({ h: (t.orig.h * v) / 100 })} suffix="%" />
      <Divider />
      <Label>∠</Label>
      <NumberField value={Math.round(((t.cur.rotation * 180) / Math.PI) * 10) / 10} onChange={(v) => set({ rotation: (v * Math.PI) / 180 })} suffix="°" />
      <span className="text-muted ml-2">Shift: proporzioni · Alt: dal centro · fuori dal riquadro: ruota</span>
      <span className="flex-1" />
      <IconButton title="Annulla trasformazione (Esc)" onClick={cancelTransform}>
        <X size={16} />
      </IconButton>
      <IconButton title="Conferma trasformazione (Invio)" onClick={commitTransform}>
        <Check size={16} />
      </IconButton>
    </>
  );
}

export function ArtboardOptions() {
  const abs = useEditorStore((s) => s.doc.artboards);
  const activeId = useEditorStore((s) => s.doc.layers.find((l) => l.id === s.activeLayerId)?.artboardId);
  const ab = abs.find((a) => a.id === activeId) ?? abs[0];
  const patch = (p: Partial<typeof ab>) => {
    const s = getState();
    s.patchDoc({ artboards: s.doc.artboards.map((a) => (a.id === ab.id ? { ...a, ...p } : a)) });
    s.commit('Modifica tavola');
  };
  const remove = () => {
    const s = getState();
    if (s.doc.artboards.length < 2) {
      s.toast('warning', 'Il documento deve contenere almeno una tavola da disegno.');
      return;
    }
    s.patchDoc({ artboards: s.doc.artboards.filter((a) => a.id !== ab.id), layers: s.doc.layers.filter((l) => l.artboardId !== ab.id) });
    s.setActiveLayer(getState().doc.layers.at(-1)?.id ?? null);
    s.commit('Elimina tavola');
  };
  return (
    <>
      <Label>Tavola:</Label>
      <input className="bg-input border border-line rounded-[3px] px-1.5 h-[22px] w-32" value={ab.name} onChange={(e) => patch({ name: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
      <Label>L:</Label>
      <NumberField value={ab.width} min={1} onChange={(v) => patch({ width: Math.round(v) })} suffix="px" />
      <Label>A:</Label>
      <NumberField value={ab.height} min={1} onChange={(v) => patch({ height: Math.round(v) })} suffix="px" />
      <Label>Sfondo:</Label>
      <Select
        value={ab.background === 'transparent' ? 'transparent' : 'color'}
        onChange={(v) => patch({ background: v === 'transparent' ? 'transparent' : '#ffffff' })}
        options={[{ value: 'color', label: 'Colore' }, { value: 'transparent', label: 'Trasparente' }]}
      />
      {ab.background !== 'transparent' && <input type="color" className="w-6 h-5" value={ab.background} onChange={(e) => patch({ background: e.target.value })} />}
      <Divider />
      <Button variant="danger" onClick={remove}>
        Elimina tavola
      </Button>
      <span className="text-muted ml-2">Trascina nel vuoto per creare · trascina una tavola per spostarla</span>
    </>
  );
}

const FONTS = ['Inter, system-ui, sans-serif', 'Arial, sans-serif', 'Georgia, serif', '"Times New Roman", serif', '"Courier New", monospace', 'Verdana, sans-serif', 'Impact, sans-serif', '"Trebuchet MS", sans-serif'];

export function TextOptions() {
  const st = useEditorStore((s) => s.settings);
  const set = useEditorStore((s) => s.setSettings);
  const layer = useEditorStore((s) => s.doc.layers.find((l) => l.id === s.activeLayerId && l.type === 'text'));
  const fg = useEditorStore((s) => s.fg);
  const apply = (p: Partial<NonNullable<typeof layer>['text'] & object>) => {
    if (layer?.text) rerenderVector(layer.id, { text: { ...layer.text, ...p } }, 'Formato testo');
  };
  const t = layer?.text;
  const update = (sp: Partial<typeof st>, tp: Parameters<typeof apply>[0]) => {
    set(sp);
    apply(tp);
  };
  return (
    <>
      <Select
        value={t?.fontFamily ?? st.fontFamily}
        className="w-40"
        onChange={(v) => update({ fontFamily: v }, { fontFamily: v })}
        options={FONTS.map((f) => ({ value: f, label: f.split(',')[0].replace(/"/g, '') }))}
      />
      <Select
        value={String(t?.fontWeight ?? st.fontWeight)}
        onChange={(v) => update({ fontWeight: +v }, { fontWeight: +v })}
        options={['300', '400', '500', '600', '700', '800', '900'].map((w) => ({ value: w, label: { '300': 'Light', '400': 'Regular', '500': 'Medium', '600': 'Semibold', '700': 'Bold', '800': 'Extrabold', '900': 'Black' }[w] as string }))}
      />
      <NumberField value={t?.fontSize ?? st.fontSize} min={1} max={1000} onChange={(v) => update({ fontSize: v }, { fontSize: v })} suffix="px" />
      <Label>Interlinea:</Label>
      <NumberField value={t?.lineHeight ?? st.lineHeight} min={0.5} max={4} step={0.05} onChange={(v) => update({ lineHeight: v }, { lineHeight: v })} />
      <Divider />
      {(['left', 'center', 'right'] as TextAlign[]).map((a) => {
        const I = a === 'left' ? AlignLeft : a === 'center' ? AlignCenter : AlignRight;
        return (
          <IconButton key={a} active={(t?.align ?? st.textAlign) === a} title={`Allinea ${a}`} onClick={() => update({ textAlign: a }, { align: a })}>
            <I size={15} />
          </IconButton>
        );
      })}
      <Divider />
      <Label>Colore:</Label>
      <input type="color" className="w-6 h-5" value={t?.color ?? fg} onChange={(e) => {
          getState().setFg(e.target.value);
          apply({ color: e.target.value });
        }} />
      <span className="text-muted ml-2">Clic per nuovo testo · clic su un testo per modificarlo · Esc/Ctrl+Invio per confermare</span>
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
          <NumberField value={Math.round(frame.frame.contentScale * 100)} min={10} max={800} suffix="%" onChange={(v) => frame.frame && rerenderVector(frame.id, { frame: { ...frame.frame, contentScale: v / 100 } }, 'Scala contenuto cornice')} />
        </>
      )}
      <span className="text-muted ml-2">Trascina per creare · trascina sul contenuto per riposizionarlo</span>
    </>
  );
}

export function CropOptions() {
  const crop = useEditorStore((s) => s.crop);
  const st = useEditorStore((s) => s.settings);
  const set = useEditorStore((s) => s.setSettings);
  return (
    <>
      <Toggle label="Regola dei terzi" checked={st.cropShowThirds} onChange={(v) => set({ cropShowThirds: v })} />
      {crop && (
        <>
          <Divider />
          <Label>L:</Label>
          <NumberField value={Math.round(crop.w)} min={1} onChange={(v) => useEditorStore.setState({ crop: { ...crop, w: v } })} suffix="px" />
          <Label>A:</Label>
          <NumberField value={Math.round(crop.h)} min={1} onChange={(v) => useEditorStore.setState({ crop: { ...crop, h: v } })} suffix="px" />
          <span className="flex-1" />
          <IconButton title="Annulla (Esc)" onClick={() => useEditorStore.setState({ crop: null })}>
            <X size={16} />
          </IconButton>
          <IconButton title="Applica ritaglio (Invio)" onClick={() => applyCrop(crop)}>
            <Check size={16} />
          </IconButton>
        </>
      )}
      {!crop && <span className="text-muted ml-2">Trascina per definire l’area di ritaglio · Shift: quadrato</span>}
    </>
  );
}

export function SliceOptions() {
  const slices = useEditorStore((s) => s.doc.slices);
  return (
    <>
      <Label>Sezioni: {slices.length}</Label>
      <Button
        disabled={!slices.length}
        onClick={() => {
          getState().patchDoc({ slices: [] });
          getState().commit('Elimina sezioni');
        }}
      >
        Elimina tutte
      </Button>
      <Button disabled={!slices.length} onClick={() => getState().setModal('export')}>
        Esporta sezioni…
      </Button>
    </>
  );
}

export function ViewOptions() {
  const zoom = useEditorStore((s) => s.view.zoom);
  const s = getState();
  const z = (f: number) => s.zoomAt(f, s.viewport.w / 2, s.viewport.h / 2);
  return (
    <>
      <Label>Zoom: {Math.round(zoom * 1000) / 10}%</Label>
      <Button onClick={() => z(1 / zoom)}>100%</Button>
      <Button onClick={s.fitToScreen}>Adatta allo schermo</Button>
      <Button onClick={() => z(1.5)}>+</Button>
      <Button onClick={() => z(1 / 1.5)}>−</Button>
      <span className="text-muted ml-2">Alt+clic: riduci · Ctrl+rotella: zoom · Spazio: mano temporanea</span>
    </>
  );
}

export function MeasureOptions() {
  const m = useEditorStore((s) => s.measure);
  if (!m) return <span className="text-muted">Trascina per misurare distanza e angolo · Shift: 45°</span>;
  const a = { x: m.x1, y: m.y1 };
  const b = { x: m.x2, y: m.y2 };
  return (
    <>
      <Label>X: {m.x1.toFixed(1)}</Label>
      <Label>Y: {m.y1.toFixed(1)}</Label>
      <Label>L: {(m.x2 - m.x1).toFixed(1)}</Label>
      <Label>A: {(m.y2 - m.y1).toFixed(1)}</Label>
      <Label>∠: {angleDeg(a, b).toFixed(1)}°</Label>
      <Label className="text-fg">D: {distance(a, b).toFixed(2)} px</Label>
      <Button onClick={() => useEditorStore.setState({ measure: null })}>Cancella</Button>
    </>
  );
}

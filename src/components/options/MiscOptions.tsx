import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, Check, X } from 'lucide-react';
import { angleDeg, distance } from '../../engine/geometry';
import { alignActiveLayer as align } from '../../state/artboardActions';
import { getState, useEditorStore } from '../../state/useEditorStore';
import { cancelTransform, commitTransform, startTransform } from '../../tools/moveAndTransform';
import { applyCrop } from '../../tools/viewAndCropTools';
import { Button, Divider, IconButton, Label, NumberField, Toggle } from '../ui/Controls';

/** Opzioni per Sposta, Trasformazione, Ritaglio, Sezioni, Vista e Righello. */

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

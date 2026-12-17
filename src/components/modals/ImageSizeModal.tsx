import { useEffect, useRef, useState } from 'react';
import { Link2, Link2Off } from 'lucide-react';
import { compositeArtboard, compositeWorld } from '../../engine/compositing';
import { MAX_SIDE } from '../../io/imageIO';
import { canvasSize, resizeImage, type Anchor } from '../../state/imageActions';
import { activeArtboard } from '../../state/layerActions';
import { getState } from '../../state/useEditorStore';
import { Button, IconButton, NumberField, Select, Toggle } from '../ui/Controls';
import { formatNumber } from '../format';
import { Field, Modal } from '../ui/Modal';

/** Dimensione immagine (ricampiona tutto il documento) e Dimensione quadro (tavola attiva, con ancoraggio). */

const ANCHORS: Anchor[] = ['tl', 't', 'tr', 'l', 'c', 'r', 'bl', 'b', 'br'];
const ARROWS: Record<Anchor, string> = { tl: '↖', t: '↑', tr: '↗', l: '←', c: '•', r: '→', bl: '↙', b: '↓', br: '↘' };
const ANCHOR_LABEL: Record<Anchor, string> = {
  tl: 'in alto a sinistra',
  t: 'in alto al centro',
  tr: 'in alto a destra',
  l: 'al centro a sinistra',
  c: 'al centro',
  r: 'al centro a destra',
  bl: 'in basso a sinistra',
  b: 'in basso al centro',
  br: 'in basso a destra',
};

/** Freccia mostrata in una cella: dal punto di ancoraggio verso l'esterno, come in Photoshop. */
function arrowFor(cell: number, anchor: Anchor): string {
  const a = ANCHORS.indexOf(anchor);
  const dx = (cell % 3) - (a % 3);
  const dy = Math.floor(cell / 3) - Math.floor(a / 3);
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1) return '';
  return ARROWS[ANCHORS[(dy + 1) * 3 + (dx + 1)]];
}

function AnchorGrid({ value, onChange }: { value: Anchor; onChange: (a: Anchor) => void }) {
  return (
    <div className="grid grid-cols-3 gap-[2px] w-[78px]" role="radiogroup" aria-label="Ancoraggio">
      {ANCHORS.map((a, i) => (
        <button
          key={a}
          role="radio"
          aria-checked={a === value}
          aria-label={`Ancora ${ANCHOR_LABEL[a]}`}
          className={`w-6 h-6 flex items-center justify-center border border-line text-[12px] ${a === value ? 'bg-[#4b4b4b] text-fg' : 'bg-input text-muted hover:text-fg'}`}
          onClick={() => onChange(a)}
        >
          {arrowFor(i, value)}
        </button>
      ))}
    </div>
  );
}

/** Peso in memoria di un'immagine RGB a 8 bit, come la riga "Dimensione immagine" di Photoshop. */
const megabytes = (w: number, h: number) => `${formatNumber((w * h * 3) / 1024 / 1024, 2)} MB`;

const PREVIEW = 200;

/** Anteprima del documento (o della tavola) adattata a un riquadro, a sinistra come in Photoshop. */
function SizePreview({ mode }: { mode: 'image' | 'canvas' }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const out = ref.current;
    const ctx = out?.getContext('2d');
    if (!out || !ctx) return;
    const s = getState();
    const src = mode === 'image' ? compositeWorld(s.doc) : compositeArtboard(s.doc, activeArtboard());
    const k = Math.min(PREVIEW / src.width, PREVIEW / src.height, 1);
    out.width = Math.max(1, Math.round(src.width * k));
    out.height = Math.max(1, Math.round(src.height * k));
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, out.width, out.height);
  }, [mode]);
  return (
    <div className="w-[208px] h-[208px] shrink-0 flex items-center justify-center bg-ws border border-line">
      <canvas ref={ref} role="img" aria-label="Anteprima del documento" className="checker max-w-[200px] max-h-[200px]" />
    </div>
  );
}

export function ImageSizeModal({ mode }: { mode: 'image' | 'canvas' }) {
  const close = () => getState().setModal(null);
  const s = getState();
  const base = mode === 'image' ? { w: s.doc.width, h: s.doc.height } : { w: activeArtboard().width, h: activeArtboard().height };
  const [w, setW] = useState(base.w);
  const [h, setH] = useState(base.h);
  const [unit, setUnit] = useState<'px' | 'pct'>('px');
  const [linked, setLinked] = useState(mode === 'image');
  const [relative, setRelative] = useState(false);
  const [anchor, setAnchor] = useState<Anchor>('c');
  const ratio = base.w / base.h;
  // in modalità "Relativa" i campi indicano quanto aggiungere (o togliere) a ciascun lato complessivo
  const shown = (v: number, b: number) => (unit === 'pct' ? Math.round((v / b) * 1000) / 10 : relative ? v - b : v);
  const fromField = (n: number, b: number) => Math.round(unit === 'pct' ? (b * n) / 100 : relative ? b + n : n);
  const setWidth = (n: number) => {
    const nw = fromField(n, base.w);
    setW(nw);
    if (linked) setH(Math.max(1, Math.round(nw / ratio)));
  };
  const setHeight = (n: number) => {
    const nh = fromField(n, base.h);
    setH(nh);
    if (linked) setW(Math.max(1, Math.round(nh * ratio)));
  };
  const valid = w >= 1 && h >= 1 && w <= MAX_SIDE * 2 && h <= MAX_SIDE * 2;
  const apply = () => {
    if (!valid) {
      s.toast('warning', `Larghezza e altezza devono essere tra 1 e ${MAX_SIDE * 2} pixel.`);
      return;
    }
    if (w !== base.w || h !== base.h) {
      if (mode === 'image') resizeImage(w, h);
      else canvasSize(w, h, anchor);
    }
    close();
  };
  const min = unit === 'pct' ? 1 : relative ? -Math.max(base.w, base.h) + 1 : 1;
  return (
    <Modal
      title={mode === 'image' ? 'Dimensione immagine' : 'Dimensione quadro'}
      onClose={close}
      width={640}
      footer={
        <>
          <Button onClick={close}>Annulla</Button>
          <Button variant="primary" disabled={!valid} onClick={apply}>
            OK
          </Button>
        </>
      }
    >
      <div className="flex gap-4">
        <SizePreview mode={mode} />
        <div className="flex-1 min-w-0 flex flex-col gap-1" onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON' && apply()}>
          <Field label={mode === 'image' ? 'Dimensioni attuali' : 'Dimensione attuale della tavola'}>
            <span>
              {base.w} × {base.h} px
            </span>
          </Field>
          <div className="h-px bg-line my-1.5" />
          <div className="flex items-center gap-2">
            <div className="flex-1 flex flex-col">
              <Field label="Larghezza">
                <NumberField title="Larghezza" value={shown(w, base.w)} min={min} width={70} onChange={setWidth} />
              </Field>
              <Field label="Altezza">
                <NumberField title="Altezza" value={shown(h, base.h)} min={min} width={70} onChange={setHeight} />
              </Field>
            </div>
            <IconButton title={linked ? 'Proporzioni vincolate: clic per svincolarle' : 'Vincola le proporzioni'} active={linked} onClick={() => setLinked((l) => !l)}>
              {linked ? <Link2 size={14} /> : <Link2Off size={14} />}
            </IconButton>
            <Select<'px' | 'pct'> title="Unità" value={unit} onChange={setUnit} options={[{ value: 'px', label: 'Pixel' }, { value: 'pct', label: 'Percentuale' }]} />
          </div>
          {mode === 'canvas' && (
            <>
              <div className="py-1">
                <Toggle label="Relativa" checked={relative} onChange={setRelative} title="I valori indicano quanto aggiungere alle dimensioni attuali" />
              </div>
              <Field label="Ancoraggio">
                <AnchorGrid value={anchor} onChange={setAnchor} />
              </Field>
              <p className="text-muted text-[11px] leading-relaxed">Le aree aggiunte mostrano lo sfondo della tavola; riducendo il quadro i pixel esterni vengono nascosti, non eliminati.</p>
            </>
          )}
          <Field label="Nuove dimensioni">
            <span className={valid ? 'text-fg' : 'text-danger'}>
              {w} × {h} px
            </span>
          </Field>
          <Field label="Dimensione immagine">
            <span>{w === base.w && h === base.h ? megabytes(w, h) : `${megabytes(w, h)} (era ${megabytes(base.w, base.h)})`}</span>
          </Field>
        </div>
      </div>
    </Modal>
  );
}

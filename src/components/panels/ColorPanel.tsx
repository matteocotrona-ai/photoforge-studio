import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { ArrowLeftRight, Plus, RotateCcw } from 'lucide-react';
import { hexToRgb, hsvToRgb, rgbToHex, rgbToHsv } from '../../engine/canvasUtils';
import { getState, useEditorStore } from '../../state/useEditorStore';
import { IconButton, NumberField } from '../ui/Controls';
import { PanelFooter } from './PanelChrome';

/** Pannelli Colore e Campioni in stile Photoshop: colori di primo piano/sfondo, campo S/B, striscia tonalità. */

type Target = 'fg' | 'bg';
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Trascinamento su un elemento: restituisce la posizione normalizzata 0..1. */
function useDrag(onMove: (x: number, y: number) => void) {
  const ref = useRef<HTMLDivElement>(null);
  const at = (e: RPointerEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (r) onMove(clamp01((e.clientX - r.left) / r.width), clamp01((e.clientY - r.top) / r.height));
  };
  return {
    ref,
    onPointerDown: (e: RPointerEvent) => {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      at(e);
    },
    onPointerMove: (e: RPointerEvent) => e.buttons & 1 && at(e),
  };
}

function Chips({ target, onTarget }: { target: Target; onTarget: (t: Target) => void }) {
  const fg = useEditorStore((s) => s.fg);
  const bg = useEditorStore((s) => s.bg);
  const ring = (t: Target) => (t === target ? 'outline outline-2 outline-accent outline-offset-1' : '');
  return (
    <div className="relative w-[46px] h-[46px] shrink-0">
      <button
        className={`absolute right-0 bottom-0 w-7 h-7 border border-[#111] ${ring('bg')}`}
        style={{ background: bg }}
        title="Colore di sfondo: clic per modificarlo"
        aria-label="Colore di sfondo"
        aria-pressed={target === 'bg'}
        onClick={() => onTarget('bg')}
      />
      <button
        className={`absolute left-0 top-0 w-7 h-7 border border-[#111] ${ring('fg')}`}
        style={{ background: fg }}
        title="Colore di primo piano: clic per modificarlo"
        aria-label="Colore di primo piano"
        aria-pressed={target === 'fg'}
        onClick={() => onTarget('fg')}
      />
    </div>
  );
}

/** Campo esadecimale: si digita liberamente, il colore cambia a 6 cifre valide; Esc ripristina. */
function HexField({ value, onCommit }: { value: string; onCommit: (hex: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      aria-label="Colore esadecimale"
      className="w-[62px] bg-input border border-line rounded-[3px] px-1 py-[2px]"
      value={draft ?? value.replace('#', '')}
      spellCheck={false}
      maxLength={7}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^0-9a-f]/gi, '').slice(0, 6);
        setDraft(raw);
        if (raw.length === 6) onCommit(`#${raw.toLowerCase()}`);
      }}
    />
  );
}

export function ColorPanel() {
  const [target, setTarget] = useState<Target>('fg');
  const color = useEditorStore((s) => (target === 'fg' ? s.fg : s.bg));
  const [hsv, setHsv] = useState(() => rgbToHsv(...hexToRgb(color)));
  // la tonalità resta quella scelta anche quando il colore diventa grigio (S = 0)
  const own = useRef(color);
  useEffect(() => {
    if (color.toLowerCase() === own.current.toLowerCase()) return;
    own.current = color;
    setHsv(rgbToHsv(...hexToRgb(color)));
  }, [color]);
  const apply = (h: number, s: number, v: number) => {
    setHsv([h, s, v]);
    const hex = rgbToHex(...hsvToRgb(h, s, v));
    own.current = hex;
    if (target === 'fg') getState().setFg(hex);
    else getState().setBg(hex);
  };
  const setHex = (hex: string) => {
    own.current = hex;
    setHsv(rgbToHsv(...hexToRgb(hex)));
    if (target === 'fg') getState().setFg(hex);
    else getState().setBg(hex);
  };
  const [h, s, v] = hsv;
  const sb = useDrag((x, y) => apply(h, x, 1 - y));
  const hue = useDrag((_x, y) => apply(y * 360, s, v));
  const rgb = hexToRgb(color);
  const keySB = (e: KeyboardEvent) => {
    const d = e.shiftKey ? 0.1 : 0.02;
    const m: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] };
    const k = m[e.key];
    if (!k) return;
    e.preventDefault();
    e.stopPropagation();
    apply(h, clamp01(s + k[0]), clamp01(v + k[1]));
  };
  const keyHue = (e: KeyboardEvent) => {
    const d = (e.shiftKey ? 10 : 2) * (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0);
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    apply((h + d + 360) % 360, s, v);
  };
  return (
    <div className="flex flex-col gap-2 px-2.5 py-2">
      <div className="flex gap-2.5 h-[104px]">
        <div className="flex flex-col justify-between">
          <Chips target={target} onTarget={setTarget} />
          <div className="flex gap-0.5">
            <IconButton title="Scambia colori di primo piano e sfondo (X)" onClick={() => getState().swapColors()}>
              <ArrowLeftRight size={13} />
            </IconButton>
            <IconButton title="Colori di primo piano e sfondo predefiniti (D)" onClick={() => getState().resetColors()}>
              <RotateCcw size={13} />
            </IconButton>
          </div>
        </div>
        <div
          {...sb}
          role="slider"
          tabIndex={0}
          aria-label="Saturazione e luminosità"
          aria-valuetext={`Saturazione ${Math.round(s * 100)}%, luminosità ${Math.round(v * 100)}%`}
          onKeyDown={keySB}
          className="relative flex-1 cursor-crosshair rounded-[2px] border border-[#111] touch-none focus-visible:outline focus-visible:outline-accent"
          style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${h} 100% 50%))` }}
        >
          <span
            className="absolute w-[11px] h-[11px] -ml-[5.5px] -mt-[5.5px] rounded-full border-2 pointer-events-none"
            style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%`, borderColor: v > 0.55 && s < 0.4 ? '#000' : '#fff' }}
          />
        </div>
        <div
          {...hue}
          role="slider"
          tabIndex={0}
          aria-label="Tonalità"
          aria-valuemin={0}
          aria-valuemax={360}
          aria-valuenow={Math.round(h)}
          onKeyDown={keyHue}
          className="relative w-3.5 cursor-ns-resize rounded-[2px] border border-[#111] touch-none focus-visible:outline focus-visible:outline-accent"
          style={{ background: 'linear-gradient(to bottom, #f00, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00)' }}
        >
          <span className="absolute -left-[3px] -right-[3px] h-[3px] -mt-[1.5px] border border-white bg-black/40 pointer-events-none" style={{ top: `${(h / 360) * 100}%` }} />
        </div>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="text-muted">#</span>
        <HexField value={color} onCommit={setHex} />
        {(['R', 'G', 'B'] as const).map((c, i) => (
          <span key={c} className="flex items-center gap-0.5">
            <span className="text-muted">{c}</span>
            <NumberField
              title={`Canale ${c}`}
              width={40}
              min={0}
              max={255}
              value={rgb[i]}
              onChange={(n) => {
                const next = [...rgb] as [number, number, number];
                next[i] = Math.round(n);
                setHex(rgbToHex(...next));
              }}
            />
          </span>
        ))}
      </div>
    </div>
  );
}

export function SwatchesPanel() {
  const swatches = useEditorStore((s) => s.swatches);
  const fg = useEditorStore((s) => s.fg);
  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5">
        <div className="grid grid-cols-[repeat(auto-fill,18px)] gap-1">
          {swatches.map((c) => (
            <button
              key={c}
              className="w-[18px] h-[18px] border border-[#111] hover:outline hover:outline-1 hover:outline-white"
              style={{ background: c }}
              title={`${c} · clic: primo piano · Ctrl+clic: sfondo · Alt+clic: elimina`}
              aria-label={`Campione ${c}`}
              onClick={(e) => {
                const s = getState();
                if (e.altKey) useEditorStore.setState({ swatches: s.swatches.filter((x) => x !== c) });
                else if (e.ctrlKey || e.metaKey) s.setBg(c);
                else s.setFg(c);
              }}
            />
          ))}
        </div>
      </div>
      <PanelFooter info={`${swatches.length} campioni`}>
        <IconButton title="Aggiungi il colore di primo piano ai campioni" onClick={() => getState().addSwatch(fg)} disabled={swatches.includes(fg)}>
          <Plus size={15} />
        </IconButton>
      </PanelFooter>
    </>
  );
}

import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Campo numerico in stile Photoshop:
 *  - nessuna freccia nativa del browser; freccia su/giù cambia di un passo, con Maiusc di dieci;
 *  - etichetta "scrubby": trascinandola in orizzontale il valore cambia (1 passo per pixel, Maiusc ×10);
 *  - decimali mostrati con la virgola, come nella versione italiana;
 *  - durante la digitazione i valori validi e nel range vengono applicati in anteprima (`onChange`)
 *    senza toccare il testo; alla conferma (Invio o perdita del focus) il valore viene limitato a
 *    [min, max] e `onCommit` registra un solo passo di storia. Esc annulla anche l'anteprima.
 */

interface Props {
  value: number;
  onChange: (v: number) => void;
  onCommit?: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  width?: number;
  title?: string;
  /** Etichetta trascinabile mostrata prima del campo (senza i due punti). */
  label?: string;
  /** Contenuto aggiuntivo dentro il riquadro del campo (es. la freccia del cursore a comparsa). */
  addon?: ReactNode;
}

const decimalsOf = (step: number) => (Number.isInteger(step) ? 0 : Math.min(4, String(step).split('.')[1]?.length ?? 2));

export function NumberField({ value, onChange, onCommit, min, max, step = 1, suffix, width = 52, title, label, addon }: Props) {
  const show = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');
  const [draft, setDraft] = useState(show(value));
  const dirty = useRef(false);
  /** Valore prima della modifica: Esc annulla anche l'anteprima già applicata. */
  const start = useRef(value);
  const scrub = useRef<{ x: number; from: number; last: number; id: number } | null>(null);
  useEffect(() => {
    if (!dirty.current) setDraft(show(value));
  }, [value]);

  /** Limita a [min, max] senza toccare i decimali digitati (es. 12,5° con passo 1). */
  const limit = (v: number) => {
    let out = v;
    if (min !== undefined) out = Math.max(min, out);
    if (max !== undefined) out = Math.min(max, out);
    return out;
  };
  /** Frecce e trascinamento: arrotonda ai decimali del passo per evitare errori di virgola mobile. */
  const snap = (v: number) => limit(Number(v.toFixed(decimalsOf(step))));
  const parse = (raw: string) => parseFloat(raw.replace(',', '.'));
  const inRange = (v: number) => (min === undefined || v >= min) && (max === undefined || v <= max);
  const begin = () => {
    if (!dirty.current) start.current = value;
    dirty.current = true;
  };
  const confirm = (raw: string) => {
    if (!dirty.current) return;
    dirty.current = false;
    const parsed = parse(raw);
    if (Number.isNaN(parsed)) {
      setDraft(show(value));
      return;
    }
    const v = limit(parsed);
    setDraft(show(v));
    if (v !== value) onChange(v);
    if (v !== start.current) onCommit?.(v);
  };
  const nudge = (dir: number, big: boolean) => {
    begin();
    const base = parse(draft);
    const v = snap((Number.isNaN(base) ? value : base) + dir * step * (big ? 10 : 1));
    setDraft(show(v));
    if (v !== value) onChange(v);
  };

  const endScrub = (e: React.PointerEvent) => {
    const s = scrub.current;
    if (!s || s.id !== e.pointerId) return;
    scrub.current = null;
    if (s.last !== s.from) onCommit?.(s.last);
  };

  const field = (
    <span
      className="inline-flex items-center bg-input border border-line rounded-[3px] focus-within:border-accent h-[22px] pr-1"
      style={{ width: width + (suffix ? 4 + suffix.length * 7 : 0) + (addon ? 14 : 0) }}
    >
      <input
        type="text"
        inputMode="decimal"
        role="spinbutton"
        aria-label={title ?? label}
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={max}
        className="w-full min-w-0 bg-transparent border-0 px-1 text-right text-fg outline-none"
        value={draft}
        onChange={(e) => {
          begin();
          setDraft(e.target.value);
          const v = parse(e.target.value);
          if (!Number.isNaN(v) && inRange(v)) onChange(v);
        }}
        onFocus={(e) => e.target.select()}
        onBlur={(e) => confirm(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          const input = e.target as HTMLInputElement;
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            nudge(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey);
          } else if (e.key === 'Enter') {
            confirm(input.value);
            input.blur();
          } else if (e.key === 'Escape' && dirty.current) {
            dirty.current = false;
            setDraft(show(start.current));
            if (value !== start.current) onChange(start.current);
            input.blur();
          }
        }}
      />
      {suffix && <span className="text-muted shrink-0">{suffix}</span>}
      {addon}
    </span>
  );

  if (!label) return <span title={title}>{field}</span>;
  return (
    <span className="inline-flex items-center gap-1" title={title}>
      <span
        className="text-muted whitespace-nowrap cursor-ew-resize hover:text-fg"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
          scrub.current = { x: e.clientX, from: value, last: value, id: e.pointerId };
        }}
        onPointerMove={(e) => {
          const s = scrub.current;
          if (!s || s.id !== e.pointerId) return;
          const v = snap(s.from + Math.round(e.clientX - s.x) * step * (e.shiftKey ? 10 : 1));
          if (v === s.last) return;
          s.last = v;
          setDraft(show(v));
          onChange(v);
        }}
        onPointerUp={endScrub}
        onPointerCancel={endScrub}
      >
        {label}:
      </span>
      {field}
    </span>
  );
}

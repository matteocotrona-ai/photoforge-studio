import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Controlli UI compatti in stile Photoshop. */

export function Label({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`text-muted whitespace-nowrap ${className}`}>{children}</span>;
}

/**
 * Campo numerico. Durante la digitazione i valori validi e nel range vengono applicati in anteprima
 * (`onChange`) senza toccare il testo; alla conferma (Invio o perdita del focus) il valore viene
 * limitato a [min, max], il campo mostra il valore reale e `onCommit` registra un solo passo di storia.
 */
export function NumberField({
  value,
  onChange,
  onCommit,
  min,
  max,
  step = 1,
  suffix,
  width = 52,
  title,
}: {
  value: number;
  onChange: (v: number) => void;
  onCommit?: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  width?: number;
  title?: string;
}) {
  const show = (v: number) => String(Math.round(v * 100) / 100);
  const [draft, setDraft] = useState(show(value));
  const dirty = useRef(false);
  /** Valore prima della digitazione: Esc annulla anche l'anteprima già applicata. */
  const start = useRef(value);
  useEffect(() => {
    if (!dirty.current) setDraft(show(value));
  }, [value]);
  const parse = (raw: string) => parseFloat(raw.replace(',', '.'));
  const inRange = (v: number) => (min === undefined || v >= min) && (max === undefined || v <= max);
  const confirm = (raw: string) => {
    if (!dirty.current) return;
    dirty.current = false;
    let v = parse(raw);
    if (Number.isNaN(v)) {
      setDraft(show(value));
      return;
    }
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    setDraft(show(v));
    if (v !== value) onChange(v);
    if (v !== start.current) onCommit?.(v);
  };
  return (
    <span className="inline-flex items-center gap-0.5" title={title}>
      <input
        type="number"
        className="bg-input border border-line rounded-[3px] px-1 py-[2px] text-right text-fg"
        style={{ width }}
        value={draft}
        min={min}
        max={max}
        step={step}
        aria-label={title}
        onChange={(e) => {
          if (!dirty.current) start.current = value;
          dirty.current = true;
          setDraft(e.target.value);
          const v = parse(e.target.value);
          if (!Number.isNaN(v) && inRange(v)) onChange(v);
        }}
        onBlur={(e) => confirm(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            confirm((e.target as HTMLInputElement).value);
            (e.target as HTMLInputElement).blur();
          }
          if (e.key === 'Escape' && dirty.current) {
            dirty.current = false;
            setDraft(show(start.current));
            if (value !== start.current) onChange(start.current);
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {suffix && <span className="text-muted">{suffix}</span>}
    </span>
  );
}

/** Slider con etichetta e campo numerico. */
export function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  onCommit,
  suffix,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  onCommit?: () => void;
  suffix?: string;
}) {
  return (
    <div className="flex flex-col gap-0.5 py-1">
      <div className="flex items-center justify-between">
        <Label>{label}</Label>
        <NumberField
          value={value}
          min={min}
          max={max}
          step={step}
          suffix={suffix}
          width={50}
          onChange={onChange}
          onCommit={() => onCommit?.()}
        />
      </div>
      <input
        type="range"
        className="w-full"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        onPointerUp={() => onCommit?.()}
        onKeyUp={() => onCommit?.()}
        onDoubleClick={() => {
          onChange(min < 0 ? 0 : min);
          onCommit?.();
        }}
      />
    </div>
  );
}

/** Slider compatto per la barra opzioni (popover). */
export function InlineSlider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  suffix = '',
  scale = 1,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  suffix?: string;
  scale?: number;
}) {
  const [open, setOpenPos] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  const setOpen = (fn: (o: boolean) => boolean) => {
    const r = ref.current?.getBoundingClientRect();
    setOpenPos((cur) => (fn(!!cur) && r ? { x: r.left, y: r.bottom + 4 } : null));
  };
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpenPos(null);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  return (
    <span ref={ref} className="relative inline-flex items-center gap-1">
      <Label>{label}:</Label>
      <NumberField value={Math.round(value * scale * 10) / 10} min={min * scale} max={max * scale} step={step * scale} onChange={(v) => onChange(v / scale)} suffix={suffix} width={46} />
      <button className="w-4 h-5 text-muted hover:text-fg" onClick={() => setOpen((o) => !o)} title="Mostra cursore">
        ▾
      </button>
      {open && (
        <span className="fixed z-50 bg-bar border border-line rounded px-2 py-1 shadow-xl w-40" style={{ left: open.x, top: open.y }}>
          <input type="range" className="w-full" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} />
        </span>
      )}
    </span>
  );
}

export function Select<T extends string>({
  value,
  options,
  onChange,
  title,
  className = '',
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  title?: string;
  className?: string;
}) {
  return (
    <select className={`h-[22px] ${className}`} value={value} title={title} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Toggle({ checked, onChange, label, title }: { checked: boolean; onChange: (v: boolean) => void; label: string; title?: string }) {
  return (
    <label className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap" title={title}>
      <input type="checkbox" className="accent-[#0d99ff]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Button({
  children,
  onClick,
  variant = 'default',
  title,
  disabled,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'default' | 'primary' | 'danger' | 'ghost';
  title?: string;
  disabled?: boolean;
  className?: string;
}) {
  const styles = {
    default: 'bg-[#3a3a3a] hover:bg-[#454545] text-fg',
    primary: 'bg-accent hover:bg-[#2aa5ff] text-white',
    danger: 'bg-danger/90 hover:bg-danger text-white',
    ghost: 'bg-transparent hover:bg-hover text-fg',
  }[variant];
  return (
    <button
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`px-2.5 h-[24px] rounded-[3px] inline-flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-40 disabled:pointer-events-none ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function IconButton({
  children,
  onClick,
  title,
  active,
  disabled,
  className = '',
}: {
  children: ReactNode;
  onClick?: (e: React.MouseEvent) => void;
  title?: string;
  active?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`w-6 h-6 inline-flex items-center justify-center rounded-[3px] disabled:opacity-30 ${active ? 'bg-[#454545] text-white' : 'text-muted hover:text-fg hover:bg-hover'} ${className}`}
    >
      {children}
    </button>
  );
}

export function Divider() {
  return <span className="w-px h-5 bg-line mx-1.5 shrink-0" />;
}

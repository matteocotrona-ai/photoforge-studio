import { useRef, useState } from 'react';

/**
 * Campo di rinomina in linea (pannelli Livelli, Tracciati). Invio o perdita del focus confermano,
 * Esc annulla; `onDone` viene chiamato una sola volta, anche quando il browser emette blur
 * rimuovendo il campo subito dopo Invio/Esc.
 */
export function InlineRename({ value, onDone, label = 'Nuovo nome' }: { value: string; onDone: (v: string | null) => void; label?: string }) {
  const [v, setV] = useState(value);
  const done = useRef(false);
  const finish = (result: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(result);
  };
  return (
    <input
      autoFocus
      aria-label={label}
      className="bg-input border border-accent rounded-[2px] px-1 h-5 w-full min-w-0"
      value={v}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => finish(v.trim() || null)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(v.trim() || null);
        if (e.key === 'Escape') finish(null);
      }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );
}

import { useEffect, useRef } from 'react';

/**
 * Selettore colore nativo: `onPreview` a ogni movimento (evento input), `onCommit` una sola volta
 * alla chiusura del selettore (evento change nativo), così il trascinamento non riempie la storia.
 */
export function ColorInput({
  value,
  onPreview,
  onCommit,
  title,
  className = 'w-6 h-5',
}: {
  value: string;
  onPreview: (hex: string) => void;
  onCommit: (hex: string) => void;
  title?: string;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onChange = () => commitRef.current(el.value);
    el.addEventListener('change', onChange);
    return () => el.removeEventListener('change', onChange);
  }, []);
  return (
    <input
      ref={ref}
      type="color"
      className={className}
      title={title}
      aria-label={title}
      value={value}
      onInput={(e) => onPreview((e.target as HTMLInputElement).value)}
      // React mappa onChange sull'evento input: qui serve solo a mantenere il campo controllato
      onChange={() => undefined}
    />
  );
}

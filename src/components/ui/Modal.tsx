import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

/** Finestra di dialogo modale con overlay: Esc chiude, il focus entra nel primo campo e torna dove era alla chiusura. */
export function Modal({
  title,
  onClose,
  children,
  footer,
  width = 520,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  const titleId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const first = boxRef.current?.querySelector<HTMLElement>('input, select, textarea, button:not([data-close])');
    first?.focus();
    return () => before?.focus?.();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[100] bg-black/55 flex items-center justify-center" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-panel border border-line rounded-[4px] shadow-2xl flex flex-col max-h-[90vh] max-w-[96vw]"
        style={{ width }}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between h-8 px-3 border-b border-line bg-bar rounded-t-[4px]">
          <span id={titleId} className="font-semibold text-[13px]">
            {title}
          </span>
          <button data-close className="text-muted hover:text-fg" onClick={onClose} title="Chiudi (Esc)" aria-label="Chiudi">
            <X size={15} />
          </button>
        </div>
        <div className="p-4 overflow-auto">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-4 py-3 border-t border-line">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-3 py-1">
      <span className="text-muted">{label}</span>
      <span className="flex items-center gap-1">{children}</span>
    </label>
  );
}

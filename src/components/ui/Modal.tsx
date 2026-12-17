import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

/** Finestra modale con overlay; Esc chiude. */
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
      <div className="bg-panel border border-line rounded-md shadow-2xl flex flex-col max-h-[90vh]" style={{ width }} onKeyDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between h-9 px-3 border-b border-line bg-bar rounded-t-md">
          <span className="font-semibold text-[13px]">{title}</span>
          <button className="text-muted hover:text-fg" onClick={onClose} title="Chiudi (Esc)">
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

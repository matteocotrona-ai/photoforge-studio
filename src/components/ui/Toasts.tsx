import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react';
import type { Toast } from '../../types/workspace';
import { useEditorStore } from '../../state/useEditorStore';

/** Notifiche toast non invasive (in basso a destra nell'area del documento, senza coprire i pannelli) + indicatore di lavorazione dei motori. */

const ICONS = {
  info: <Info size={15} className="text-accent shrink-0" />,
  success: <CheckCircle2 size={15} className="text-[#46a758] shrink-0" />,
  warning: <AlertTriangle size={15} className="text-[#f5a524] shrink-0" />,
  error: <XCircle size={15} className="text-danger shrink-0" />,
};

function ToastItem({ t }: { t: Toast }) {
  const dismiss = useEditorStore((s) => s.dismissToast);
  useEffect(() => {
    const id = setTimeout(() => dismiss(t.id), t.timeout);
    return () => clearTimeout(id);
  }, [t.id, t.timeout, dismiss]);
  return (
    <div className="animate-toast-in pointer-events-auto flex items-start gap-2 bg-bar/95 backdrop-blur border border-line rounded-md shadow-xl px-3 py-2 w-[340px]">
      {ICONS[t.kind]}
      <span className="flex-1 leading-snug text-[12px]">{t.message}</span>
      {t.action && (
        <button
          className="text-accent hover:underline whitespace-nowrap font-medium"
          onClick={() => {
            t.action?.run();
            dismiss(t.id);
          }}
        >
          {t.action.label}
        </button>
      )}
      <button className="text-muted hover:text-fg" onClick={() => dismiss(t.id)} title="Chiudi">
        <X size={13} />
      </button>
    </div>
  );
}

export function Toasts() {
  const toasts = useEditorStore((s) => s.toasts);
  const busy = useEditorStore((s) => s.busy);
  return (
    <div className="absolute right-3 bottom-3 z-[200] flex flex-col gap-2 items-end pointer-events-none">
      {busy && (
        <div className="animate-toast-in flex items-center gap-2 bg-bar/95 border border-accent/60 rounded-md shadow-xl px-3 py-2 w-[340px]">
          <Loader2 size={15} className="text-accent animate-spin shrink-0" />
          <span className="flex-1">{busy}</span>
        </div>
      )}
      {toasts.map((t) => (
        <ToastItem key={t.id} t={t} />
      ))}
    </div>
  );
}

import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { Menu } from 'lucide-react';
import type { MenuItem } from '../ui/MenuBar';

/** Struttura dei pannelli in stile Photoshop CC: striscia di schede, menu del pannello, barra icone in basso. */

export interface PanelTab<T extends string> {
  id: T;
  label: string;
}

function PanelMenu({ items }: { items: () => MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        className={`w-7 h-[26px] flex items-center justify-center ${open ? 'text-fg' : 'text-muted hover:text-fg'}`}
        title="Menu del pannello"
        aria-label="Menu del pannello"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Menu size={14} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-[80] min-w-[230px] bg-bar border border-line shadow-2xl py-1">
          {items().map((it, k) =>
            'separator' in it ? (
              <div key={k} className="h-px bg-line my-1 mx-2" />
            ) : (
              <button
                key={k}
                role="menuitem"
                disabled={it.disabled}
                className="w-full flex items-center gap-2 px-3 h-[24px] text-left hover:bg-accent-strong hover:text-white disabled:opacity-35 disabled:pointer-events-none"
                onClick={() => {
                  setOpen(false);
                  it.action();
                }}
              >
                <span className="flex-1">{it.label}</span>
                {it.shortcut && <span className="text-muted text-[11px]">{it.shortcut}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Gruppo di pannelli: schede testuali su una striscia più scura (la scheda attiva prende il colore del
 * pannello), menu ≡ a destra. Il contenuto riempie lo spazio rimasto.
 */
export function PanelGroup<T extends string>({
  tabs,
  active,
  onTab,
  menu,
  children,
  className = '',
}: {
  tabs: PanelTab<T>[];
  active: T;
  onTab: (id: T) => void;
  menu?: () => MenuItem[];
  children: ReactNode;
  className?: string;
}) {
  const uid = useId();
  const tabId = (id: T) => `${uid}-tab-${id}`;
  /** Frecce sinistra/destra, Home e Fine spostano la scheda attiva (schema WAI-ARIA delle schede). */
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((t) => t.id === active);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const t = tabs[(next + tabs.length) % tabs.length];
    onTab(t.id);
    document.getElementById(tabId(t.id))?.focus();
  };
  return (
    <section className={`flex flex-col min-h-0 bg-panel ${className}`}>
      <div className="h-[26px] shrink-0 flex items-stretch bg-[#1f1f1f] border-b border-line">
        <div role="tablist" className="flex items-stretch" onKeyDown={onKey}>
          {tabs.map((t) => (
            <button
              key={t.id}
              id={tabId(t.id)}
              role="tab"
              aria-selected={t.id === active}
              tabIndex={t.id === active ? 0 : -1}
              className={`px-3 text-[12px] border-r border-line ${t.id === active ? 'bg-panel text-fg font-medium -mb-px' : 'text-muted hover:text-fg'}`}
              onClick={() => onTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        {menu && <PanelMenu items={menu} />}
      </div>
      <div role="tabpanel" aria-labelledby={tabId(active)} className="flex-1 min-h-0 flex flex-col">
        {children}
      </div>
    </section>
  );
}

/** Barra delle icone in fondo al pannello (allineata a destra come in Photoshop). */
export function PanelFooter({ children, info }: { children?: ReactNode; info?: ReactNode }) {
  return (
    <div className="h-[30px] shrink-0 flex items-center justify-end gap-0.5 px-1.5 border-t border-line bg-panel">
      {info && <span className="mr-auto pl-1 text-muted text-[11px] truncate">{info}</span>}
      {children}
    </div>
  );
}

/** Stato vuoto: cosa manca e come iniziare. */
export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="px-4 py-6 text-center text-muted leading-relaxed">{children}</p>;
}

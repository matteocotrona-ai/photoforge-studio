import { useEffect, useRef, useState } from 'react';

/** Barra dei menu a tendina stile desktop (apertura al clic, scorrimento al passaggio). */

export type MenuItem =
  | { separator: true }
  | {
      label: string;
      shortcut?: string;
      action: () => void;
      disabled?: boolean;
      checked?: boolean;
    };

export interface MenuDef {
  label: string;
  items: () => MenuItem[];
}

export function MenuBar({ menus }: { menus: MenuDef[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open === null) return;
    const close = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div ref={ref} className="flex items-center h-full">
      {menus.map((m, i) => (
        <div key={m.label} className="relative h-full">
          <button
            className={`h-full px-2.5 ${open === i ? 'bg-[#3d3d3d] text-white' : 'hover:bg-hover'}`}
            onClick={() => setOpen(open === i ? null : i)}
            onPointerEnter={() => open !== null && setOpen(i)}
          >
            {m.label}
          </button>
          {open === i && (
            <div className="absolute left-0 top-full z-[90] min-w-[260px] bg-bar border border-line rounded-b shadow-2xl py-1">
              {m.items().map((it, k) =>
                'separator' in it ? (
                  <div key={k} className="h-px bg-line my-1 mx-2" />
                ) : (
                  <button
                    key={k}
                    disabled={it.disabled}
                    className="w-full flex items-center gap-2 px-3 h-[26px] text-left hover:bg-accent hover:text-white disabled:opacity-35 disabled:pointer-events-none"
                    onClick={() => {
                      setOpen(null);
                      it.action();
                    }}
                  >
                    <span className="w-3 text-accent">{it.checked ? '✓' : ''}</span>
                    <span className="flex-1">{it.label}</span>
                    {it.shortcut && <span className="text-muted text-[11px]">{it.shortcut}</span>}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

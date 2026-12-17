import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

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

/** Voci attivabili (non separatori né disattivate) del menu aperto, nell'ordine visivo. */
function enabledItems(menu: HTMLElement | null): HTMLButtonElement[] {
  return [...(menu?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not([disabled])') ?? [])];
}

/**
 * Barra dei menu a tendina stile desktop (WAI-ARIA menubar): clic per aprire, scorrimento al passaggio
 * del mouse; da tastiera Invio/Spazio/Giù aprono, Su/Giù scorrono le voci saltando quelle disattivate,
 * Sinistra/Destra passano al menu vicino, Esc chiude e riporta il focus sul titolo.
 */
export function MenuBar({ menus }: { menus: MenuDef[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const titles = useRef<(HTMLButtonElement | null)[]>([]);
  const menuRef = useRef<HTMLDivElement>(null);
  /** Dopo un'apertura da tastiera il focus va sulla prima (o ultima) voce attiva. */
  const focusOnOpen = useRef<'first' | 'last' | null>(null);

  useEffect(() => {
    if (open === null) return;
    const close = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null);
    };
    // Esc chiude anche quando il focus non è nella barra (Safari non dà il focus ai pulsanti cliccati)
    const esc = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);

  useEffect(() => {
    if (open === null || !focusOnOpen.current) return;
    const items = enabledItems(menuRef.current);
    (focusOnOpen.current === 'first' ? items[0] : items[items.length - 1])?.focus();
    focusOnOpen.current = null;
  }, [open]);

  const openWith = (i: number, where: 'first' | 'last') => {
    focusOnOpen.current = where;
    setOpen(i);
  };
  const closeToTitle = (i: number) => {
    setOpen(null);
    titles.current[i]?.focus();
  };
  const neighbour = (i: number, dir: number) => (i + dir + menus.length) % menus.length;

  const onTitleKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const keys: Record<string, () => void> = {
      ArrowDown: () => openWith(i, 'first'),
      Enter: () => openWith(i, 'first'),
      ' ': () => openWith(i, 'first'),
      ArrowUp: () => openWith(i, 'last'),
      ArrowRight: () => titles.current[neighbour(i, 1)]?.focus(),
      ArrowLeft: () => titles.current[neighbour(i, -1)]?.focus(),
      Escape: () => setOpen(null),
    };
    const run = keys[e.key];
    if (!run) return;
    e.preventDefault();
    e.stopPropagation();
    run();
  };

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>, i: number) => {
    const items = enabledItems(menuRef.current);
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const keys: Record<string, () => void> = {
      ArrowDown: () => items[(at + 1) % items.length]?.focus(),
      ArrowUp: () => items[(at - 1 + items.length) % items.length]?.focus(),
      Home: () => items[0]?.focus(),
      End: () => items[items.length - 1]?.focus(),
      ArrowRight: () => openWith(neighbour(i, 1), 'first'),
      ArrowLeft: () => openWith(neighbour(i, -1), 'first'),
      Escape: () => closeToTitle(i),
      Tab: () => setOpen(null),
    };
    const run = keys[e.key];
    if (!run) return;
    if (e.key !== 'Tab') e.preventDefault();
    e.stopPropagation();
    run();
  };

  return (
    <div ref={ref} role="menubar" aria-label="Menu principale" className="flex items-center h-full">
      {menus.map((m, i) => (
        <div key={m.label} className="relative h-full">
          <button
            ref={(el) => {
              titles.current[i] = el;
            }}
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={open === i}
            tabIndex={i === (open ?? 0) ? 0 : -1}
            className={`h-full px-2.5 ${open === i ? 'bg-[#3d3d3d] text-white' : 'hover:bg-hover'}`}
            onClick={() => setOpen(open === i ? null : i)}
            onPointerEnter={() => open !== null && setOpen(i)}
            onKeyDown={(e) => onTitleKey(e, i)}
          >
            {m.label}
          </button>
          {open === i && (
            <div
              ref={menuRef}
              role="menu"
              aria-label={m.label}
              className="absolute left-0 top-full z-[90] min-w-[260px] bg-bar border border-line rounded-b shadow-2xl py-1"
              onKeyDown={(e) => onMenuKey(e, i)}
            >
              {m.items().map((it, k) =>
                'separator' in it ? (
                  <div key={k} role="separator" className="h-px bg-line my-1 mx-2" />
                ) : (
                  <button
                    key={k}
                    role={it.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
                    aria-checked={it.checked !== undefined ? it.checked : undefined}
                    tabIndex={-1}
                    disabled={it.disabled}
                    className="w-full flex items-center gap-2 px-3 h-[26px] text-left outline-none hover:bg-accent-strong hover:text-white focus:bg-accent-strong focus:text-white disabled:opacity-35 disabled:pointer-events-none"
                    onPointerEnter={(e) => e.currentTarget.focus()}
                    onClick={() => {
                      closeToTitle(i);
                      it.action();
                    }}
                  >
                    <span className="w-3 text-accent" aria-hidden="true">
                      {it.checked ? '✓' : ''}
                    </span>
                    <span className="flex-1">{it.label}</span>
                    {it.shortcut && (
                      <span className="text-muted text-[11px]" aria-label={`scorciatoia ${it.shortcut}`}>
                        {it.shortcut}
                      </span>
                    )}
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

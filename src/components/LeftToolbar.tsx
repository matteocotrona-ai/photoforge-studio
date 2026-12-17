import { useEffect, useRef, useState } from 'react';
import {
  Blend,
  Brush,
  CircleDashed,
  Crop,
  Droplet,
  Droplets,
  Eraser,
  Flame,
  Frame,
  Hand,
  History,
  Lasso,
  LassoSelect,
  LayoutTemplate,
  Magnet,
  Move,
  PaintBucket,
  Paintbrush,
  PenTool,
  Pencil,
  Pipette,
  Ruler,
  Bandage,
  Scissors,
  Shapes,
  Slice,
  SquareDashed,
  Stamp,
  Sun,
  Type,
  Wand,
  WandSparkles,
  ZoomIn,
  ArrowLeftRight,
  type LucideIcon,
} from 'lucide-react';
import type { ToolId } from '../types/tools';
import { useEditorStore } from '../state/useEditorStore';
import { TOOL_GROUPS, selectTool, type ToolGroup } from '../tools/toolRegistry';

/** Toolbar verticale con gruppi di strumenti, menu a comparsa dei sotto-strumenti e colori. */

export const TOOL_ICONS: Record<ToolId, LucideIcon> = {
  move: Move,
  artboard: LayoutTemplate,
  'marquee-rect': SquareDashed,
  'marquee-ellipse': CircleDashed,
  lasso: Lasso,
  'lasso-poly': LassoSelect,
  'lasso-magnetic': Magnet,
  'quick-select': WandSparkles,
  'magic-wand': Wand,
  crop: Crop,
  slice: Slice,
  frame: Frame,
  eyedropper: Pipette,
  ruler: Ruler,
  healing: Bandage,
  patch: Scissors,
  brush: Brush,
  'mixer-brush': Paintbrush,
  'history-brush': History,
  pencil: Pencil,
  'clone-stamp': Stamp,
  eraser: Eraser,
  'magic-eraser': Eraser,
  gradient: Blend,
  bucket: PaintBucket,
  'blur-tool': Droplet,
  dodge: Sun,
  burn: Flame,
  sponge: Droplets,
  pen: PenTool,
  text: Type,
  shape: Shapes,
  hand: Hand,
  zoom: ZoomIn,
};

const SEPARATE_AFTER = new Set(['W', 'I', 'O', 'U']);

function GroupButton({ group, lastUsed }: { group: ToolGroup; lastUsed: ToolId }) {
  const tool = useEditorStore((s) => s.tool);
  const [open, setOpenPos] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const setOpen = (v: boolean) => {
    const r = ref.current?.getBoundingClientRect();
    setOpenPos(v && r ? { x: r.right + 4, y: r.top } : null);
  };
  const timer = useRef<number>(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const active = group.tools.some((t) => t.id === tool);
  const shown = group.tools.find((t) => t.id === (active ? tool : lastUsed)) ?? group.tools[0];
  const Icon = TOOL_ICONS[shown.id];

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  // all'apertura il focus va sullo strumento attivo del gruppo (o sul primo), come in un menu
  useEffect(() => {
    if (!open) return;
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])];
    (items.find((b) => b.getAttribute('aria-checked') === 'true') ?? items[0])?.focus();
  }, [open]);

  const closeMenu = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };
  const onMenuKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (e.key === 'Escape' || e.key === 'ArrowLeft') {
      e.preventDefault();
      closeMenu();
    } else if (e.key === 'Tab') setOpen(false);
  };

  return (
    <div ref={ref} className="relative">
      <button
        ref={buttonRef}
        aria-label={`${shown.label} (${group.key})`}
        aria-pressed={active}
        aria-haspopup={group.tools.length > 1 ? 'menu' : undefined}
        aria-expanded={group.tools.length > 1 ? !!open : undefined}
        onKeyDown={(e) => {
          if (group.tools.length > 1 && (e.key === 'ArrowRight' || (e.altKey && e.key === 'ArrowDown'))) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(true);
          }
        }}
        title={`${shown.label} (${group.key})${group.tools.length > 1 ? ` — Shift+${group.key} per ciclare, clic destro per altri` : ''}`}
        className={`relative w-8 h-8 flex items-center justify-center rounded-[3px] ${active ? 'bg-[#4a4a4a] text-white' : 'text-[#c8c8c8] hover:bg-hover hover:text-white'}`}
        onClick={() => selectTool(shown.id)}
        onContextMenu={(e) => {
          e.preventDefault();
          if (group.tools.length > 1) setOpen(true);
        }}
        onPointerDown={() => {
          if (group.tools.length > 1) timer.current = window.setTimeout(() => setOpen(true), 450);
        }}
        onPointerUp={() => clearTimeout(timer.current)}
        onPointerLeave={() => clearTimeout(timer.current)}
      >
        <Icon size={17} strokeWidth={1.6} className={shown.id === 'magic-eraser' ? 'opacity-80 -scale-x-100' : ''} />
        {group.tools.length > 1 && <span className="absolute right-[2px] bottom-[2px] w-0 h-0 border-l-[4px] border-l-transparent border-b-[4px] border-b-[#9e9e9e]" />}
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Strumenti del gruppo ${group.key}`}
          className="fixed z-50 bg-bar border border-line rounded shadow-2xl py-1 min-w-[210px]"
          style={{ left: open.x, top: open.y }}
          onKeyDown={onMenuKey}
        >
          {group.tools.map((t) => {
            const TI = TOOL_ICONS[t.id];
            return (
              <button
                key={t.id}
                role="menuitemradio"
                aria-checked={t.id === tool}
                className={`w-full flex items-center gap-2 px-3 h-7 text-left hover:bg-accent-strong hover:text-white ${t.id === tool ? 'text-white' : ''}`}
                onClick={() => {
                  selectTool(t.id);
                  closeMenu();
                }}
              >
                <span className="w-3 text-accent" aria-hidden="true">{t.id === tool ? '■' : ''}</span>
                <TI size={14} strokeWidth={1.6} />
                <span className="flex-1">{t.label}</span>
                <span className="text-muted">{group.key}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ColorSwatches() {
  const fg = useEditorStore((s) => s.fg);
  const bg = useEditorStore((s) => s.bg);
  const setFg = useEditorStore((s) => s.setFg);
  const setBg = useEditorStore((s) => s.setBg);
  const swap = useEditorStore((s) => s.swapColors);
  const reset = useEditorStore((s) => s.resetColors);
  return (
    <div className="relative w-9 h-11 mt-2 mx-auto">
      <label className="absolute left-3 top-3 w-5 h-5 border border-[#9e9e9e] shadow cursor-pointer" style={{ background: bg }} title="Colore di sfondo">
        <input type="color" aria-label="Colore di sfondo" className="opacity-0 w-0 h-0 absolute" value={bg} onChange={(e) => setBg(e.target.value)} />
      </label>
      <label className="absolute left-0 top-0 w-5 h-5 border border-[#e5e5e5] shadow cursor-pointer z-10" style={{ background: fg }} title="Colore di primo piano">
        <input type="color" aria-label="Colore di primo piano" className="opacity-0 w-0 h-0 absolute" value={fg} onChange={(e) => setFg(e.target.value)} />
      </label>
      <button className="absolute right-0 top-0 text-muted hover:text-fg" title="Scambia colori di primo piano e sfondo (X)" aria-label="Scambia colori di primo piano e sfondo" onClick={swap}>
        <ArrowLeftRight size={10} />
      </button>
      <button className="absolute left-0 bottom-0 w-3 h-3" title="Colori di primo piano e sfondo predefiniti (D)" aria-label="Colori di primo piano e sfondo predefiniti" onClick={reset}>
        <span className="absolute left-0 top-0 w-2 h-2 bg-black border border-[#e5e5e5]" />
        <span className="absolute left-1 top-1 w-2 h-2 bg-white border border-[#555]" />
      </button>
    </div>
  );
}

export function LeftToolbar() {
  const tool = useEditorStore((s) => s.tool);
  const [lastUsed, setLastUsed] = useState<Record<string, ToolId>>({});
  useEffect(() => {
    const g = TOOL_GROUPS.find((gg) => gg.tools.some((t) => t.id === tool));
    if (g) setLastUsed((m) => (m[g.key] === tool ? m : { ...m, [g.key]: tool }));
  }, [tool]);
  return (
    <aside aria-label="Strumenti" className="w-11 shrink-0 bg-panel border-r border-line flex flex-col items-center py-1.5 gap-[1px] overflow-y-auto overflow-x-visible">
      {TOOL_GROUPS.map((g) => (
        <div key={g.key} className="flex flex-col items-center">
          <GroupButton group={g} lastUsed={lastUsed[g.key] ?? g.tools[0].id} />
          {SEPARATE_AFTER.has(g.key) && <span className="w-6 h-px bg-line my-1" />}
        </div>
      ))}
      <span className="w-6 h-px bg-line my-1" />
      <ColorSwatches />
    </aside>
  );
}

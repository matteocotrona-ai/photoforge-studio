import { useEffect, useRef, useState } from 'react';
import { ChevronsLeft, ChevronsRight, FolderOpen, Grid3x3, History, Layers, Palette, SlidersHorizontal, Spline, type LucideIcon } from 'lucide-react';
import { openPanel } from '../state/panels';
import { useEditorStore } from '../state/useEditorStore';
import { AdjustmentsPanel } from './panels/AdjustmentsPanel';
import { ColorPanel } from './panels/ColorPanel';
import { SwatchesPanel } from './panels/SwatchesPanel';
import { FolderExplorerPanel } from './panels/FolderExplorerPanel';
import { HistoryPanel } from './panels/HistoryPanel';
import { LayersPanel, layersMenu } from './panels/LayersPanel';
import { PanelGroup, type PanelTab } from './panels/PanelChrome';
import { PathsPanel } from './panels/PathsPanel';

/**
 * Area pannelli a destra come in Photoshop CC: Colore/Campioni fisso in alto, Regolazioni/Cronologia
 * al centro, Livelli/Tracciati/Cartella in basso. Con » si comprime in una colonna di icone.
 */

type TopTab = 'color' | 'swatches';
type MidTab = 'adjust' | 'history';
type BottomTab = 'layers' | 'paths' | 'folder';
export type RightTab = TopTab | MidTab | BottomTab;

const TOP: PanelTab<TopTab>[] = [
  { id: 'color', label: 'Colore' },
  { id: 'swatches', label: 'Campioni' },
];
const MID: PanelTab<MidTab>[] = [
  { id: 'adjust', label: 'Regolazioni' },
  { id: 'history', label: 'Cronologia' },
];
const BOTTOM: PanelTab<BottomTab>[] = [
  { id: 'layers', label: 'Livelli' },
  { id: 'paths', label: 'Tracciati' },
  { id: 'folder', label: 'Cartella' },
];

const ICONS: { id: RightTab; label: string; Icon: LucideIcon }[] = [
  { id: 'color', label: 'Colore', Icon: Palette },
  { id: 'swatches', label: 'Campioni', Icon: Grid3x3 },
  { id: 'adjust', label: 'Regolazioni', Icon: SlidersHorizontal },
  { id: 'history', label: 'Cronologia', Icon: History },
  { id: 'layers', label: 'Livelli', Icon: Layers },
  { id: 'paths', label: 'Tracciati', Icon: Spline },
  { id: 'folder', label: 'Cartella', Icon: FolderOpen },
];

/** Scheda attiva di un gruppo: segue `rightTab` quando la richiesta riguarda una delle sue schede. */
function useGroupTab<T extends RightTab>(tabs: PanelTab<T>[], initial: T): [T, (t: T) => void] {
  const requested = useEditorStore((s) => s.rightTab) as RightTab;
  const [tab, setTab] = useState<T>(initial);
  useEffect(() => {
    const hit = tabs.find((t) => t.id === requested);
    if (hit) setTab(hit.id);
  }, [requested, tabs]);
  return [tab, (t: T) => openPanel(t)];
}

/** Larghezza sotto la quale l'area pannelli parte compressa in icone. */
const NARROW_SCREEN = 700;

export function RightSidebar() {
  // su uno schermo stretto (telefono in verticale) i pannelli partono compressi, per lasciare spazio alla tela
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < NARROW_SCREEN);
  const request = useEditorStore((s) => s.panelRequest);
  const firstRequest = useRef(request);
  const [top, setTop] = useGroupTab(TOP, 'color');
  const [mid, setMid] = useGroupTab(MID, 'adjust');
  const [bottom, setBottom] = useGroupTab(BOTTOM, 'layers');
  // una richiesta esplicita (menu, pulsante) riapre l'area pannelli compressa
  useEffect(() => {
    if (request !== firstRequest.current) setCollapsed(false);
  }, [request]);

  if (collapsed) {
    return (
      <aside className="w-10 shrink-0 bg-panel border-l border-line flex flex-col items-center" aria-label="Pannelli (compressi)">
        <button className="w-full h-[18px] flex items-center justify-center bg-bar text-muted hover:text-fg border-b border-line" title="Espandi i pannelli" aria-label="Espandi i pannelli" onClick={() => setCollapsed(false)}>
          <ChevronsLeft size={12} />
        </button>
        {ICONS.map(({ id, label, Icon }, i) => (
          <button
            key={id}
            className={`w-9 h-9 flex items-center justify-center text-muted hover:text-fg hover:bg-hover ${i === 2 || i === 4 ? 'mt-2' : ''}`}
            title={label}
            aria-label={label}
            onClick={() => openPanel(id)}
          >
            <Icon size={17} />
          </button>
        ))}
      </aside>
    );
  }

  return (
    <aside className="w-[300px] shrink-0 bg-ws border-l border-line flex flex-col gap-[3px] min-h-0" aria-label="Pannelli">
      <div className="h-[18px] shrink-0 bg-bar flex justify-end">
        <button className="w-8 flex items-center justify-center text-muted hover:text-fg" title="Comprimi i pannelli in icone" aria-label="Comprimi i pannelli in icone" onClick={() => setCollapsed(true)}>
          <ChevronsRight size={12} />
        </button>
      </div>
      <PanelGroup tabs={TOP} active={top} onTab={setTop} className="shrink-0 h-[178px]">
        {top === 'color' ? <ColorPanel /> : <SwatchesPanel />}
      </PanelGroup>
      <PanelGroup tabs={MID} active={mid} onTab={setMid} className="shrink-0 basis-[36%]">
        {mid === 'adjust' ? <AdjustmentsPanel /> : <HistoryPanel />}
      </PanelGroup>
      <PanelGroup tabs={BOTTOM} active={bottom} onTab={setBottom} menu={bottom === 'layers' ? layersMenu : undefined} className="flex-1">
        {bottom === 'layers' ? <LayersPanel /> : bottom === 'paths' ? <PathsPanel /> : <FolderExplorerPanel />}
      </PanelGroup>
    </aside>
  );
}

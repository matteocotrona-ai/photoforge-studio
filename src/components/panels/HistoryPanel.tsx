import { useEffect, useRef } from 'react';
import { Brush, Circle, Crop, Eraser, FileImage, History, Layers, Move, PaintBucket, PenTool, SquareDashed, Type, Wand2, type LucideIcon } from 'lucide-react';
import { MAX_HISTORY } from '../../state/historyManager';
import { useEditorStore } from '../../state/useEditorStore';
import { PanelFooter } from './PanelChrome';

/**
 * Pannello Cronologia come in Photoshop: a sinistra la colonna della sorgente del Pennello storia,
 * poi icona e nome dello stato. Gli stati successivi a quello corrente sono attenuati (ripristinabili
 * con Ripeti finché non si esegue una nuova operazione).
 */

const ICONS: [RegExp, LucideIcon][] = [
  [/^(apri|nuovo documento|progetto)/i, FileImage],
  [/pennello|matita|timbro|correttiv|toppa|sfoca|scherma|brucia|spugna|miscela/i, Brush],
  [/gomma|cancella|taglia/i, Eraser],
  [/testo/i, Type],
  [/sposta|allinea|trasform|rifletti|ruota/i, Move],
  [/riempi|secchiello|sfumatura|contenuto|sfondo/i, PaintBucket],
  [/selezion|lazo|bacchetta|deseleziona|inverti/i, SquareDashed],
  [/tracciato|penna/i, PenTool],
  [/maschera/i, Circle],
  [/ritaglio|rifila|quadro|dimensione/i, Crop],
  [/regolazion|filtro|fusione|opacità/i, Wand2],
  [/livell|gruppo|unisci|unico|smart|rasterizza|duplica|tavola/i, Layers],
];

function iconFor(label: string): LucideIcon {
  return ICONS.find(([re]) => re.test(label))?.[1] ?? History;
}

export function HistoryPanel() {
  const history = useEditorStore((s) => s.history);
  const index = useEditorStore((s) => s.historyIndex);
  const source = useEditorStore((s) => s.historyBrushSource);
  const jump = useEditorStore((s) => s.jumpHistory);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'nearest' });
  }, [index, history.length]);
  return (
    <>
      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto" role="list" aria-label="Stati della cronologia">
        {history.map((h, i) => {
          const Icon = iconFor(h.label);
          const current = i === index;
          const future = i > index;
          return (
            <div
              key={h.id}
              role="listitem"
              aria-current={current ? 'step' : undefined}
              className={`flex items-center h-[26px] border-b border-[#1f1f1f] ${current ? 'bg-[#4b4b4b]' : 'hover:bg-[#2f2f2f]'} ${i === 0 ? 'h-[32px]' : ''}`}
            >
              <button
                className="w-7 h-full flex items-center justify-center border-r border-[#1f1f1f] text-muted hover:text-fg shrink-0"
                title={source === i ? 'Sorgente del Pennello storia' : 'Imposta come sorgente del Pennello storia'}
                aria-label={`Sorgente del Pennello storia: ${h.label}`}
                aria-pressed={source === i}
                onClick={() => useEditorStore.setState({ historyBrushSource: i })}
              >
                {source === i && <Brush size={12} className="text-fg" />}
              </button>
              <button
                className={`flex-1 min-w-0 h-full flex items-center gap-2 px-2 text-left ${future ? 'text-muted opacity-60' : ''}`}
                title={new Date(h.timestamp).toLocaleTimeString('it-IT')}
                onClick={() => jump(i)}
              >
                <Icon size={13} className="shrink-0 text-muted" />
                <span className={`truncate ${i === 0 ? 'font-medium' : ''}`}>{h.label}</span>
              </button>
            </div>
          );
        })}
      </div>
      <PanelFooter info={`${history.length} stati · ne vengono conservati al massimo ${MAX_HISTORY}`} />
    </>
  );
}

import { useMemo, useState } from 'react';
import { FileImage, FileJson, FolderOpen, Layers, RefreshCw, Search } from 'lucide-react';
import type { FileKind, LocalFileEntry } from '../../types/workspace';
import { FolderAccessError, isFsAccessSupported, openFolder, readEntry, refreshFolder } from '../../io/fileSystem';
import { openFiles } from '../../io/imageIO';
import { formatNumber } from '../format';
import { getState, useEditorStore } from '../../state/useEditorStore';
import { Button, IconButton, Select } from '../ui/Controls';
import { BatchSection } from './BatchSection';
import { EmptyState } from './PanelChrome';

/** Esplora una cartella locale: filtra immagini, PSD e progetti; apri come documento o inserisci come livello; batch. */

type KindFilter = 'all' | Exclude<FileKind, 'other'>;
const KIND_ICON = { image: FileImage, psd: Layers, project: FileJson, other: FileImage } as const;

function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${formatNumber(n / 1024 / 1024)} MB`;
}

async function open(entries: LocalFileEntry[], mode: 'open' | 'layer'): Promise<void> {
  try {
    const files = await Promise.all(entries.map(readEntry));
    await openFiles(files, mode);
  } catch (e) {
    getState().toast('error', `File non leggibile: ${e instanceof Error ? e.message : String(e)}. Aggiorna la cartella e riprova.`);
  }
}

async function choose(): Promise<void> {
  const s = getState();
  try {
    const folder = await openFolder(true);
    useEditorStore.setState({ folder });
    const note = folder.source === 'input-fallback' ? ' Il browser concede solo la lettura: i risultati del batch verranno scaricati.' : '';
    s.toast('success', `Cartella "${folder.name}" aperta: ${folder.entries.length} file utilizzabili.${note}`);
  } catch (e) {
    if (e instanceof FolderAccessError && e.reason === 'cancelled') return;
    if (e instanceof FolderAccessError && e.reason === 'denied') s.toast('error', 'Permesso di accesso alla cartella negato: consenti l’accesso dal browser e riprova.');
    else if (e instanceof FolderAccessError && e.reason === 'unsupported') s.toast('error', 'Questo browser non permette di aprire cartelle: usa File › Apri per i singoli file.');
    else s.toast('error', `Apertura cartella non riuscita: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export function FolderExplorerPanel() {
  const folder = useEditorStore((s) => s.folder);
  const [kind, setKind] = useState<KindFilter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (folder?.entries ?? []).filter((e) => (kind === 'all' || e.kind === kind) && (!q || e.path.toLowerCase().includes(q)));
  }, [folder, kind, query]);
  if (!folder) {
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-6 text-center">
        <p className="text-muted leading-relaxed">Apri una cartella per sfogliare immagini, PSD e progetti, aprirli o inserirli come livelli ed elaborarli in batch.</p>
        <Button variant="primary" onClick={() => void choose()}>
          <FolderOpen size={13} /> Apri cartella…
        </Button>
        {!isFsAccessSupported() && <p className="text-muted text-[11px]">Con questo browser la cartella è in sola lettura: i risultati del batch vengono scaricati.</p>}
      </div>
    );
  }
  const sel = folder.entries.find((e) => e.id === selected) ?? null;
  return (
    <>
      <div className="shrink-0 flex items-center gap-1 px-2 py-1.5 border-b border-line">
        <FolderOpen size={13} className="text-[#d9b45a] shrink-0" />
        <span className="flex-1 min-w-0 truncate font-medium" title={folder.name}>
          {folder.name}
        </span>
        {folder.source === 'input-fallback' && <span className="text-muted text-[11px] shrink-0">sola lettura</span>}
        <IconButton
          title="Aggiorna l’elenco dei file"
          disabled={folder.source !== 'fs-access'}
          onClick={() =>
            void refreshFolder(folder)
              .then((f) => useEditorStore.setState({ folder: f }))
              .catch((e: unknown) => getState().toast('error', `Aggiornamento non riuscito: ${e instanceof Error ? e.message : String(e)}`))
          }
        >
          <RefreshCw size={13} />
        </IconButton>
        <IconButton title="Apri un’altra cartella" onClick={() => void choose()}>
          <FolderOpen size={13} />
        </IconButton>
      </div>
      <div className="shrink-0 flex items-center gap-1.5 px-2 py-1.5">
        <span className="relative flex-1 min-w-0">
          <Search size={12} className="absolute left-1.5 top-[5px] text-muted pointer-events-none" />
          <input
            aria-label="Cerca nella cartella"
            className="w-full bg-input border border-line rounded-[3px] pl-6 pr-1.5 h-[22px]"
            placeholder="Cerca file"
            value={query}
            onKeyDown={(e) => e.stopPropagation()}
            onChange={(e) => setQuery(e.target.value)}
          />
        </span>
        <Select<KindFilter>
          title="Tipo di file"
          value={kind}
          onChange={setKind}
          options={[{ value: 'all', label: 'Tutti' }, { value: 'image', label: 'Immagini' }, { value: 'psd', label: 'PSD' }, { value: 'project', label: 'Progetti' }]}
        />
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto" role="listbox" aria-label="File della cartella">
        {visible.map((e) => {
          const Icon = KIND_ICON[e.kind];
          return (
            <div
              key={e.id}
              role="option"
              aria-selected={e.id === selected}
              title={`${e.path} · doppio clic per aprire`}
              className={`flex items-center gap-2 h-[24px] px-2 ${e.id === selected ? 'bg-[#4b4b4b]' : 'hover:bg-[#2f2f2f]'}`}
              onClick={() => setSelected(e.id)}
              onDoubleClick={() => void open([e], 'open')}
            >
              <Icon size={13} className="text-muted shrink-0" />
              <span className="flex-1 min-w-0 truncate">{e.path}</span>
              <span className="text-muted text-[11px] shrink-0">{formatSize(e.size)}</span>
            </div>
          );
        })}
        {!visible.length && <EmptyState>{folder.entries.length ? 'Nessun file corrisponde alla ricerca.' : 'La cartella non contiene immagini, PSD o progetti .json.'}</EmptyState>}
      </div>
      <div className="shrink-0 flex gap-1.5 px-2 py-1.5 border-t border-line">
        <Button className="flex-1" disabled={!sel} onClick={() => sel && void open([sel], 'open')}>
          Apri
        </Button>
        <Button className="flex-1" disabled={!sel || sel.kind === 'project'} onClick={() => sel && void open([sel], 'layer')} title="Inserisce il file nel documento aperto">
          Inserisci come livello
        </Button>
      </div>
      <BatchSection folder={folder} entries={visible} />
    </>
  );
}

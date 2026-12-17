import { useMemo } from 'react';
import { Redo2, Undo2 } from 'lucide-react';
import { finishSmartEdit } from '../engine/smartObjects';
import { useEditorStore } from '../state/useEditorStore';
import { buildMenus } from './menuDefinitions';
import { Button, IconButton } from './ui/Controls';
import { MenuBar } from './ui/MenuBar';

/** Header: logo, menu (File, Modifica, Immagine, Livello, Selezione, Tracciato, Filtro, Vista, Automazione), nome progetto editabile. */
export function HeaderBar() {
  const menus = useMemo(buildMenus, []);
  const name = useEditorStore((s) => s.doc.name);
  const patchDoc = useEditorStore((s) => s.patchDoc);
  const smartDepth = useEditorStore((s) => s.smartStack.length);
  const canUndo = useEditorStore((s) => s.historyIndex > 0);
  const canRedo = useEditorStore((s) => s.historyIndex < s.history.length - 1);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  return (
    <header className="h-9 shrink-0 bg-bar border-b border-line flex items-center select-none">
      <h1 className="sr-only">PhotoForge Studio Pro</h1>
      <div className="w-11 h-full flex items-center justify-center border-r border-line">
        <span className="w-6 h-6 rounded-[4px] bg-[#001e36] text-accent font-bold text-[11px] flex items-center justify-center border border-accent/40">Pf</span>
      </div>
      <MenuBar menus={menus} />
      <div className="flex-1 flex items-center justify-center gap-2 min-w-0 px-3">
        {smartDepth > 0 && (
          <span className="flex items-center gap-1.5 bg-accent/15 border border-accent/40 rounded px-2 py-0.5 mr-2">
            <span className="text-accent">Smart Object</span>
            <Button variant="primary" onClick={() => finishSmartEdit(true)}>
              Salva e chiudi
            </Button>
            <Button onClick={() => finishSmartEdit(false)}>Annulla</Button>
          </span>
        )}
        <input
          value={name}
          onChange={(e) => patchDoc({ name: e.target.value })}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          spellCheck={false}
          title="Nome del progetto (modificabile)"
          aria-label="Nome del progetto"
          className="bg-transparent hover:bg-input focus:bg-input border border-transparent focus:border-accent rounded px-2 h-6 text-center min-w-[120px] max-w-[320px] w-auto text-fg"
          style={{ width: `${Math.max(12, name.length + 2)}ch` }}
        />
      </div>
      <div className="flex items-center gap-1 pr-2">
        <IconButton title="Annulla (Ctrl+Z)" onClick={undo} disabled={!canUndo}>
          <Undo2 size={15} />
        </IconButton>
        <IconButton title="Ripeti (Ctrl+Shift+Z)" onClick={redo} disabled={!canRedo}>
          <Redo2 size={15} />
        </IconButton>
        <Button variant="primary" className="ml-1" onClick={() => useEditorStore.getState().setModal('export')}>
          Esporta
        </Button>
      </div>
    </header>
  );
}

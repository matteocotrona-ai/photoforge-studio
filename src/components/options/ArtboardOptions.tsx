import { useState } from 'react';
import type { Artboard } from '../../types/document';
import { deleteArtboard, patchArtboard } from '../../state/artboardActions';
import { activeArtboard } from '../../state/layerActions';
import { getState, useEditorStore } from '../../state/useEditorStore';
import { ColorInput } from '../ui/ColorInput';
import { Button, Divider, Label, NumberField, Select } from '../ui/Controls';

/** Opzioni dello strumento Tavola: modifiche in anteprima, un passo di storia a conferma. */

function useActiveArtboard(): Artboard {
  // ci si iscrive ai dati da cui dipende la tavola attiva, poi la si risolve con la regola unica
  useEditorStore((s) => s.activeArtboardId);
  useEditorStore((s) => s.activeLayerId);
  useEditorStore((s) => s.doc.artboards);
  return activeArtboard();
}

function NameField({ ab }: { ab: Artboard }) {
  const [draft, setDraft] = useState<string | null>(null);
  const confirm = () => {
    if (draft === null) return;
    const name = draft.trim();
    setDraft(null);
    if (!name || name === ab.name) return;
    patchArtboard(ab.id, { name });
    getState().commit('Rinomina tavola');
  };
  return (
    <input
      className="bg-input border border-line rounded-[3px] px-1.5 h-[22px] w-32"
      aria-label="Nome della tavola"
      value={draft ?? ab.name}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={confirm}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') confirm();
        if (e.key === 'Escape') setDraft(null);
      }}
    />
  );
}

export function ArtboardOptions() {
  const ab = useActiveArtboard();
  const commit = (label: string) => getState().commit(label);
  return (
    <>
      <Label>Tavola:</Label>
      <NameField key={ab.id} ab={ab} />
      <Label>L:</Label>
      <NumberField value={ab.width} min={1} max={30000} title="Larghezza della tavola" onChange={(v) => patchArtboard(ab.id, { width: Math.round(v) })} onCommit={() => commit('Dimensioni tavola')} suffix="px" />
      <Label>A:</Label>
      <NumberField value={ab.height} min={1} max={30000} title="Altezza della tavola" onChange={(v) => patchArtboard(ab.id, { height: Math.round(v) })} onCommit={() => commit('Dimensioni tavola')} suffix="px" />
      <Label>Sfondo:</Label>
      <Select
        value={ab.background === 'transparent' ? 'transparent' : 'color'}
        onChange={(v) => {
          patchArtboard(ab.id, { background: v === 'transparent' ? 'transparent' : '#ffffff' });
          commit('Sfondo tavola');
        }}
        options={[{ value: 'color', label: 'Colore' }, { value: 'transparent', label: 'Trasparente' }]}
      />
      {ab.background !== 'transparent' && (
        <ColorInput
          title="Colore di sfondo della tavola"
          value={ab.background}
          onPreview={(c) => patchArtboard(ab.id, { background: c })}
          onCommit={(c) => {
            patchArtboard(ab.id, { background: c });
            commit('Sfondo tavola');
          }}
        />
      )}
      <Divider />
      <Button variant="danger" onClick={() => deleteArtboard(ab.id)}>
        Elimina tavola
      </Button>
      <span className="text-muted ml-2">Trascina nel vuoto per creare una tavola · trascina una tavola per spostarla</span>
    </>
  );
}

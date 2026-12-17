import { useState } from 'react';
import { RectangleHorizontal, RectangleVertical } from 'lucide-react';
import type { ColorProfile } from '../../types/document';
import { MAX_SIDE } from '../../io/imageIO';
import { getState, useEditorStore } from '../../state/useEditorStore';
import { Button, IconButton, NumberField, Select } from '../ui/Controls';
import { Field, Modal } from '../ui/Modal';
import { DOC_PRESETS, PROFILES, createNewDocument, type NewBackground } from './documentPresets';

/** Nuovo documento in stile Photoshop: preset a sinistra, dettagli modificabili a destra. */

const BACKGROUNDS: { value: NewBackground; label: string }[] = [
  { value: 'white', label: 'Bianco' },
  { value: 'black', label: 'Nero' },
  { value: 'bg', label: 'Colore di sfondo' },
  { value: 'transparent', label: 'Trasparente' },
];

function PresetGlyph({ w, h, active }: { w: number; h: number; active: boolean }) {
  const k = 22 / Math.max(w, h);
  return (
    <span className="w-7 h-7 flex items-center justify-center shrink-0">
      <span className={`border ${active ? 'border-accent bg-accent/15' : 'border-[#777]'}`} style={{ width: Math.max(6, w * k), height: Math.max(6, h * k) }} />
    </span>
  );
}

export function NewDocumentModal() {
  const close = () => getState().setModal(null);
  const edited = useEditorStore((s) => s.history.length > 1);
  const [name, setName] = useState('Senza titolo-1');
  const [width, setWidth] = useState(1920);
  const [height, setHeight] = useState(1080);
  const [profile, setProfile] = useState<ColorProfile>('srgb');
  const [background, setBackground] = useState<NewBackground>('white');
  const preset = DOC_PRESETS.find((p) => p.width === width && p.height === height);
  const create = () => {
    try {
      createNewDocument({ name, width, height, profile, background });
      close();
    } catch (e) {
      getState().toast('error', e instanceof Error ? e.message : String(e));
    }
  };
  const orient = (portrait: boolean) => {
    if (portrait === height > width || width === height) return;
    setWidth(height);
    setHeight(width);
  };
  return (
    <Modal
      title="Nuovo documento"
      onClose={close}
      width={700}
      footer={
        <>
          <Button onClick={close}>Annulla</Button>
          <Button variant="primary" onClick={create}>
            Crea
          </Button>
        </>
      }
    >
      <div
        className="flex gap-4 min-h-[300px]"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') create();
        }}
      >
        <div className="w-[260px] shrink-0 flex flex-col" role="listbox" aria-label="Preset">
          <span className="text-muted mb-1.5">Preset</span>
          {DOC_PRESETS.map((p) => {
            const active = p === preset;
            return (
              <button
                key={p.label}
                role="option"
                aria-selected={active}
                className={`flex items-center gap-2.5 px-2 py-1.5 text-left rounded-[3px] ${active ? 'bg-[#3a3a3a]' : 'hover:bg-[#2f2f2f]'}`}
                onClick={() => {
                  setWidth(p.width);
                  setHeight(p.height);
                }}
              >
                <PresetGlyph w={p.width} h={p.height} active={active} />
                <span className="flex flex-col min-w-0">
                  <span className={active ? 'text-fg font-medium' : ''}>{p.label}</span>
                  <span className={`text-[11px] ${active ? 'text-[#b8b8b8]' : 'text-muted'}`}>
                    {p.width} × {p.height} px · {p.note}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex-1 min-w-0 border-l border-line pl-4 flex flex-col gap-1">
          <span className="text-muted mb-1">Dettagli predefiniti</span>
          <input
            aria-label="Nome del documento"
            className="bg-input border border-line rounded-[3px] px-2 h-[26px] text-[13px] mb-2"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Field label="Larghezza">
            <NumberField title="Larghezza in pixel" value={width} min={1} max={MAX_SIDE} width={72} suffix="px" onChange={(v) => setWidth(Math.round(v))} />
          </Field>
          <Field label="Altezza">
            <NumberField title="Altezza in pixel" value={height} min={1} max={MAX_SIDE} width={72} suffix="px" onChange={(v) => setHeight(Math.round(v))} />
          </Field>
          <Field label="Orientamento">
            <IconButton title="Verticale" active={height > width} onClick={() => orient(true)}>
              <RectangleVertical size={15} />
            </IconButton>
            <IconButton title="Orizzontale" active={width > height} onClick={() => orient(false)}>
              <RectangleHorizontal size={15} />
            </IconButton>
          </Field>
          <Field label="Profilo colore">
            <Select title="Profilo colore" className="w-[220px]" value={profile} onChange={setProfile} options={PROFILES} />
          </Field>
          <Field label="Contenuto sfondo">
            <Select title="Contenuto sfondo" className="w-[220px]" value={background} onChange={setBackground} options={BACKGROUNDS} />
          </Field>
          {edited && <p className="text-muted text-[11px] mt-2 leading-relaxed">Il documento aperto verrà chiuso con la sua cronologia: se vuoi conservarlo salva prima il progetto (Ctrl+S).</p>}
        </div>
      </div>
    </Modal>
  );
}

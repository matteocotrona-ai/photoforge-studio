import { useMemo, useState } from 'react';
import { Copy, Download } from 'lucide-react';
import type { PsBridgeOptions, PsScriptKind } from '../../types/workspace';
import { downloadBlob } from '../../io/download';
import { sanitizeName } from '../../io/imageIO';
import { generatePreset, generatePsScript } from '../../io/photoshopBridge';
import { getState, useEditorStore } from '../../state/useEditorStore';
import { Button, NumberField, Select, Toggle } from '../ui/Controls';
import { Field, Modal } from '../ui/Modal';

/** Genera script ExtendScript (.jsx) per Photoshop: si eseguono da File › Script › Sfoglia… */

const KINDS: { value: PsScriptKind; label: string; help: string }[] = [
  { value: 'batch-convert', label: 'Batch su cartella', help: 'Apre ogni immagine della cartella di input, la ridimensiona e la salva nel formato scelto nella cartella di output.' },
  { value: 'export-layers', label: 'Esporta livelli come file', help: 'Salva ogni livello del documento aperto in Photoshop come file separato.' },
  { value: 'rebuild-document', label: 'Ricrea questo documento', help: 'Ricostruisce in Photoshop il documento di PhotoForge con livelli, gruppi, testi, maschere e posizioni.' },
  { value: 'apply-adjustments', label: 'Applica le regolazioni', help: 'Applica al livello attivo in Photoshop le regolazioni del livello attivo qui.' },
];

const usesFolders = (k: PsScriptKind) => k === 'batch-convert' || k === 'export-layers';
const usesOutput = (k: PsScriptKind) => k !== 'rebuild-document' && k !== 'apply-adjustments';

export function PhotoshopExportModal() {
  const close = () => getState().setModal(null);
  const doc = useEditorStore((s) => s.doc);
  const filters = useEditorStore((s) => s.activeLayer()?.filters ?? null);
  const [o, setO] = useState<PsBridgeOptions>({ kind: 'batch-convert', inputFolder: '', outputFolder: '', format: 'jpg', quality: 10, maxSize: 0, flatten: true, includeAdjustments: false });
  const set = (p: Partial<PsBridgeOptions>) => setO((c) => ({ ...c, ...p }));
  const script = useMemo(() => generatePsScript(o, doc, filters), [o, doc, filters]);
  const kind = KINDS.find((k) => k.value === o.kind)!;
  const fileName = `photoforge-${o.kind === 'rebuild-document' ? sanitizeName(doc.name) : o.kind}.jsx`;
  const save = (blob: Blob, name: string, done: string) =>
    downloadBlob(blob, name).then(
      (saved) => saved && getState().toast('success', done),
      (e: unknown) => getState().toast('error', `${name} non scaricato: ${e instanceof Error ? e.message : String(e)}.`),
    );
  const copy = () =>
    navigator.clipboard
      .writeText(script)
      .then(() => getState().toast('success', 'Script copiato negli appunti.'))
      .catch(() => getState().toast('error', 'Il browser non ha concesso gli appunti: usa Scarica .jsx.'));
  const folderInput = (label: string, key: 'inputFolder' | 'outputFolder') => (
    <Field label={label}>
      <input
        aria-label={label}
        className="w-[300px] bg-input border border-line rounded-[3px] px-1.5 h-[22px]"
        placeholder="Vuoto: la scegli in Photoshop"
        value={o[key]}
        spellCheck={false}
        onChange={(e) => set({ [key]: e.target.value })}
      />
    </Field>
  );
  return (
    <Modal
      title="Script per Photoshop"
      onClose={close}
      width={760}
      footer={
        <>
          <span className="mr-auto self-center text-muted text-[11px]">In Photoshop: File › Script › Sfoglia… e scegli il file .jsx</span>
          <Button
            onClick={() => void save(new Blob([generatePreset(o, filters)], { type: 'application/json' }), 'photoforge-preset.json', 'Preset scaricato: vale anche per npm run batch -- --preset.')}
          >
            Scarica preset
          </Button>
          <Button onClick={() => void copy()}>
            <Copy size={12} /> Copia
          </Button>
          <Button
            variant="primary"
            onClick={() => void save(new Blob([script], { type: 'text/plain' }), fileName, `Scaricato ${fileName}.`)}
          >
            <Download size={12} /> Scarica .jsx
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-1">
        <Field label="Script">
          <Select title="Tipo di script" className="w-[300px]" value={o.kind} onChange={(v) => set({ kind: v })} options={KINDS} />
        </Field>
        <p className="text-muted leading-relaxed mb-1">{kind.help}</p>
        {o.kind === 'batch-convert' && folderInput('Cartella di input', 'inputFolder')}
        {usesFolders(o.kind) && folderInput('Cartella di output', 'outputFolder')}
        {usesOutput(o.kind) && (
          <div className="flex items-center gap-4 py-1">
            <span className="flex items-center gap-1.5">
              <span className="text-muted">Formato</span>
              <Select title="Formato di salvataggio" value={o.format} onChange={(v) => set({ format: v })} options={[{ value: 'jpg', label: 'JPG' }, { value: 'png', label: 'PNG' }, { value: 'psd', label: 'PSD' }, { value: 'tif', label: 'TIFF' }]} />
            </span>
            {o.format === 'jpg' && (
              <span className="flex items-center gap-1.5">
                <span className="text-muted">Qualità</span>
                <NumberField title="Qualità JPG di Photoshop (1–12)" value={o.quality} min={1} max={12} width={44} onChange={(v) => set({ quality: Math.round(v) })} />
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <span className="text-muted">Lato max</span>
              <NumberField title="Lato massimo in pixel (0 = originale)" value={o.maxSize} min={0} max={30000} width={60} suffix="px" onChange={(v) => set({ maxSize: Math.round(v) })} />
            </span>
          </div>
        )}
        {o.kind === 'batch-convert' && (
          <div className="flex gap-4 py-1">
            <Toggle label="Unisci i livelli prima di salvare" checked={o.flatten} onChange={(v) => set({ flatten: v })} />
            <Toggle label="Applica le regolazioni del livello attivo" checked={o.includeAdjustments} onChange={(v) => set({ includeAdjustments: v })} />
          </div>
        )}
        {o.kind === 'export-layers' && (
          <div className="py-1">
            <Toggle label="Rifila i pixel trasparenti di ogni livello" checked={o.flatten} onChange={(v) => set({ flatten: v })} />
          </div>
        )}
        <pre className="mt-2 h-[220px] overflow-auto bg-input border border-line rounded-[3px] p-2 font-mono text-[11px] leading-[15px] text-[#c8c8c8] select-text whitespace-pre" aria-label="Anteprima dello script">
          {script}
        </pre>
      </div>
    </Modal>
  );
}

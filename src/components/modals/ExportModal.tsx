import { useState } from 'react';
import type { ExportFormat, ExportOptions } from '../../types/workspace';
import { exportDocument } from '../../io/imageIO';
import { getState, useEditorStore } from '../../state/useEditorStore';
import { Button, NumberField, Select, SliderRow, Toggle } from '../ui/Controls';
import { Field, Modal } from '../ui/Modal';
import { formatBytes, useExportPreview } from './useExportPreview';

/** Esporta come (stile Photoshop): anteprima viva a sinistra, impostazioni del file a destra. */

const FORMATS: { value: ExportFormat; label: string }[] = [
  { value: 'png', label: 'PNG' },
  { value: 'jpg', label: 'JPG' },
  { value: 'webp', label: 'WebP' },
  { value: 'psd', label: 'PSD (livelli)' },
];

export function ExportModal() {
  const close = () => getState().setModal(null);
  const artboards = useEditorStore((s) => s.doc.artboards.length);
  const slices = useEditorStore((s) => s.doc.slices.length);
  const proofOn = useEditorStore((s) => s.doc.colorProfile === 'cmyk-sim');
  const [opts, setOpts] = useState<ExportOptions>({ format: 'png', quality: 0.9, scale: 1, applyProof: false, target: slices ? 'slices' : 'artboard' });
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<ExportOptions>) => setOpts((o) => ({ ...o, ...p }));
  const preview = useExportPreview(opts);
  const lossy = opts.format === 'jpg' || opts.format === 'webp';
  const files = opts.format === 'psd' ? 1 : opts.target === 'all-artboards' ? artboards : opts.target === 'slices' ? slices : 1;
  const run = async () => {
    setBusy(true);
    try {
      const n = await exportDocument(opts);
      if (opts.format !== 'psd' && n === 0) return; // salvataggio rifiutato: la finestra resta aperta
      if (opts.format !== 'psd') getState().toast('success', n === 1 ? 'Esportato 1 file.' : `Esportati ${n} file.`);
      close();
    } catch (e) {
      getState().toast('error', `Esportazione non riuscita: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Esporta come"
      onClose={close}
      width={860}
      footer={
        <>
          <span className="mr-auto text-muted self-center">
            {preview.error ? '' : `${preview.width} × ${preview.height} px${preview.bytes !== null ? ` · ${formatBytes(preview.bytes)}` : ''}${files > 1 ? ` · ${files} file` : ''}`}
          </span>
          <Button onClick={close}>Annulla</Button>
          <Button variant="primary" disabled={busy || !!preview.error} onClick={() => void run()}>
            {busy ? 'Esportazione…' : 'Esporta'}
          </Button>
        </>
      }
    >
      <div className="flex gap-4 h-[440px]">
        <div className="flex-1 min-w-0 flex items-center justify-center border border-line rounded-[3px] overflow-hidden bg-ws">
          {preview.url ? (
            <img src={preview.url} alt="Anteprima dell’esportazione" className="max-w-full max-h-full object-contain checker" />
          ) : (
            <span className="text-muted px-6 text-center">{preview.error ?? 'Preparazione anteprima…'}</span>
          )}
        </div>
        <div className="w-[260px] shrink-0 flex flex-col gap-1">
          <span className="text-muted">Impostazioni file</span>
          <Field label="Formato">
            <Select title="Formato" className="w-[130px]" value={opts.format} onChange={(v) => set({ format: v })} options={FORMATS} />
          </Field>
          {lossy && <SliderRow label="Qualità" min={1} max={100} value={Math.round(opts.quality * 100)} suffix="%" onChange={(v) => set({ quality: v / 100 })} />}
          {opts.format !== 'psd' && (
            <>
              <span className="text-muted mt-2">Dimensioni immagine</span>
              <Field label="Scala">
                <NumberField title="Scala" value={Math.round(opts.scale * 100)} min={10} max={400} width={56} suffix="%" onChange={(v) => set({ scale: v / 100 })} />
              </Field>
              <Field label="Esporta">
                <Select
                  title="Cosa esportare"
                  className="w-[130px]"
                  value={opts.target}
                  onChange={(v) => set({ target: v })}
                  options={[
                    { value: 'artboard', label: 'Tavola attiva' },
                    { value: 'all-artboards', label: `Tutte le tavole (${artboards})` },
                    { value: 'slices', label: `Sezioni (${slices})` },
                  ]}
                />
              </Field>
              <div className="py-1">
                {proofOn ? (
                  <span className="text-muted text-[11px]">Profilo Simulazione CMYK: la prova colori è sempre applicata.</span>
                ) : (
                  <Toggle label="Applica la prova colori CMYK" checked={opts.applyProof} onChange={(v) => set({ applyProof: v })} />
                )}
              </div>
            </>
          )}
          {opts.format === 'psd' && <p className="text-muted leading-relaxed mt-2">Il PSD conserva livelli, gruppi, maschere, testi e tavole, ed è apribile in Photoshop.</p>}
          {opts.format === 'jpg' && <p className="text-muted text-[11px] leading-relaxed mt-2">Il JPG non supporta la trasparenza: le aree trasparenti diventano bianche.</p>}
        </div>
      </div>
    </Modal>
  );
}

import { useState } from 'react';
import { Download, Play } from 'lucide-react';
import type { BatchAction, BatchJob, LocalFileEntry, LocalFolder } from '../../types/workspace';
import { uid } from '../../engine/canvasUtils';
import { downloadBlob } from '../../io/download';
import { BATCH_LABELS, batchPresetJson, OUTPUT_DIR, runBatch } from '../../io/batchRunner';
import { getState, useEditorStore } from '../../state/useEditorStore';
import { Button, Label, NumberField, Select, SliderRow } from '../ui/Controls';

/** Elaborazione batch dei file della cartella aperta, con avanzamento e registro. */

type Settings = Pick<BatchJob, 'action' | 'format' | 'quality' | 'maxSize' | 'suffix'>;

export function BatchSection({ folder, entries }: { folder: LocalFolder; entries: LocalFileEntry[] }) {
  const [cfg, setCfg] = useState<Settings>({ action: 'convert', format: 'webp', quality: 0.9, maxSize: 0, suffix: '' });
  const [job, setJob] = useState<BatchJob | null>(null);
  const useAI = useEditorStore((s) => s.settings.removeBgUseAI);
  const set = (p: Partial<Settings>) => setCfg((c) => ({ ...c, ...p }));
  const targets = entries.filter((e) => e.kind !== 'project');
  const running = !!job?.running;
  const start = async () => {
    const s = getState();
    if (!targets.length) {
      s.toast('info', 'Nessuna immagine o PSD da elaborare con il filtro attuale.');
      return;
    }
    const filters = cfg.action === 'apply-adjustments' ? (s.activeLayer()?.filters ?? null) : null;
    const base: BatchJob = { id: uid('batch'), ...cfg, total: targets.length, done: 0, failed: 0, running: true, log: [] };
    const res = await runBatch(base, { folder, entries: targets, filters, useAI, onUpdate: setJob });
    const downloaded = res.log.some((l) => l.startsWith('Cartella non scrivibile'));
    const where = downloaded ? 'nei download del browser' : `nella sottocartella ${OUTPUT_DIR}`;
    if (res.failed) s.toast('warning', `Batch completato con ${res.failed} errori su ${res.total}: i dettagli sono nel registro. Risultati ${where}.`);
    else s.toast('success', `Batch completato: ${res.total} file elaborati ${where}.`);
  };
  const exportPreset = () => {
    const s = getState();
    const json = batchPresetJson(cfg, s.activeLayer()?.filters ?? null);
    downloadBlob(new Blob([json], { type: 'application/json' }), 'photoforge-preset.json').then(
      (saved) => saved && s.toast('success', 'Preset esportato: usalo con npm run batch -- --preset photoforge-preset.json'),
      (e: unknown) => s.toast('error', `Preset non esportato: ${e instanceof Error ? e.message : String(e)}.`),
    );
  };
  const pct = job && job.total ? Math.round((job.done / job.total) * 100) : 0;
  return (
    <div className="shrink-0 border-t border-line px-2.5 py-2 flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="font-medium">Elaborazione batch</span>
        <span className="text-muted text-[11px]">{targets.length} file</span>
      </div>
      <Select<BatchAction> title="Azione" value={cfg.action} onChange={(v) => set({ action: v })} options={(Object.keys(BATCH_LABELS) as BatchAction[]).map((a) => ({ value: a, label: BATCH_LABELS[a] }))} />
      <div className="flex items-center gap-1.5">
        <Label>Formato:</Label>
        <Select title="Formato di uscita" value={cfg.format} onChange={(v) => set({ format: v })} options={[{ value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }, { value: 'webp', label: 'WebP' }]} />
        <NumberField label="Lato max" title="Lato massimo in pixel (0 = dimensioni originali)" value={cfg.maxSize} min={0} max={20000} width={54} suffix="px" onChange={(v) => set({ maxSize: Math.round(v) })} />
      </div>
      {cfg.format !== 'png' && <SliderRow label="Qualità" min={10} max={100} value={Math.round(cfg.quality * 100)} suffix="%" onChange={(v) => set({ quality: v / 100 })} />}
      <div className="flex items-center gap-1.5">
        <Label>Suffisso:</Label>
        <input
          aria-label="Suffisso del nome dei file"
          className="flex-1 min-w-0 bg-input border border-line rounded-[3px] px-1.5 h-[22px]"
          placeholder="es. -web"
          value={cfg.suffix}
          onKeyDown={(e) => e.stopPropagation()}
          onChange={(e) => set({ suffix: e.target.value.replace(/[\\/:*?"<>|]/g, '') })}
        />
      </div>
      {cfg.action === 'apply-adjustments' && <span className="text-muted text-[11px]">Usa le regolazioni del livello attivo.</span>}
      <div className="flex gap-1.5">
        <Button variant="primary" className="flex-1" disabled={running || !targets.length} onClick={() => void start()}>
          <Play size={12} /> {running ? `Elaborazione ${job?.done}/${job?.total}…` : 'Avvia batch'}
        </Button>
        <Button title="Esporta le impostazioni come preset per lo script da terminale" onClick={exportPreset}>
          <Download size={12} /> Preset CLI
        </Button>
      </div>
      {job && (
        <>
          <div className="h-1.5 bg-input rounded-full overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Avanzamento batch">
            <div className={`h-full ${job.failed ? 'bg-danger' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
          </div>
          <pre className="max-h-24 overflow-y-auto bg-input border border-line rounded-[3px] p-1.5 text-[10.5px] leading-4 whitespace-pre-wrap text-muted select-text" aria-live="polite">
            {job.log.slice(-40).join('\n')}
          </pre>
        </>
      )}
    </div>
  );
}

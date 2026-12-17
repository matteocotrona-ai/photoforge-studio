import { useEffect, useState } from 'react';
import type { ExportOptions } from '../../types/workspace';
import { canvasToBlob } from '../../engine/canvasUtils';
import { renderForExport } from '../../io/imageIO';
import { activeArtboard } from '../../state/layerActions';
import { formatNumber } from '../format';
import { getState } from '../../state/useEditorStore';

export interface ExportPreview {
  url: string | null;
  width: number;
  height: number;
  bytes: number | null;
  error: string | null;
}

const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', psd: 'image/png' } as const;

/**
 * Anteprima viva dell'esportazione: rende la tavola attiva (o la prima sezione) con le opzioni
 * correnti, 150 ms dopo l'ultima modifica, e misura il peso reale del file codificato.
 */
export function useExportPreview(opts: ExportOptions): ExportPreview {
  const [p, setP] = useState<ExportPreview>({ url: null, width: 0, height: 0, bytes: null, error: null });
  useEffect(() => {
    let alive = true;
    let url: string | null = null;
    const t = window.setTimeout(async () => {
      try {
        const s = getState();
        const slice = opts.target === 'slices' ? s.doc.slices[0] : undefined;
        if (opts.target === 'slices' && !slice) throw new Error('Nessuna sezione definita: crea le sezioni con lo strumento Sezione (Shift+C).');
        const c = renderForExport(slice ? null : activeArtboard(), opts, slice);
        const blob = await canvasToBlob(c, MIME[opts.format], opts.quality);
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setP({ url, width: c.width, height: c.height, bytes: opts.format === 'psd' ? null : blob.size, error: null });
      } catch (e) {
        if (alive) setP({ url: null, width: 0, height: 0, bytes: null, error: e instanceof Error ? e.message : String(e) });
      }
    }, 150);
    return () => {
      alive = false;
      window.clearTimeout(t);
      if (url) URL.revokeObjectURL(url);
    };
  }, [opts.format, opts.quality, opts.scale, opts.applyProof, opts.target]);
  return p;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${formatNumber(n / 1024)} KB`;
  return `${formatNumber(n / 1024 / 1024, 2)} MB`;
}

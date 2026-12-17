/**
 * Salvataggio di un file generato dall'editor.
 *  - Nel browser normale: collegamento <a download>.
 *  - Nella versione pubblicata su claude.ai la pagina gira in un riquadro protetto che blocca i download
 *    diretti: si usa il permesso "downloads" della piattaforma, che chiede conferma a chi guarda.
 * Restituisce true se il file è stato consegnato, false se chi guarda ha rifiutato il salvataggio.
 */

interface HostDownloads {
  save(request: { filename: string; data: Blob }): Promise<unknown>;
}

interface HostWindow {
  claude?: { use?: (name: string) => Promise<unknown> };
}

let host: Promise<HostDownloads | null> | null = null;

function hostDownloads(): Promise<HostDownloads | null> {
  const use = (window as HostWindow).claude?.use;
  if (!use) return Promise.resolve(null);
  host ??= use('downloads').then(
    (d) => (d as HostDownloads | null) ?? null,
    () => null,
  );
  return host;
}

/** Solo per i test: dimentica il permesso letto in precedenza. */
export function resetDownloadHost(): void {
  host = null;
}

function anchorDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function hostError(code: string, filename: string): Error {
  const ext = filename.includes('.') ? filename.slice(filename.lastIndexOf('.')) : filename;
  switch (code) {
    case 'rejected_extension':
    case 'extension_not_enabled':
      return new Error(`i file ${ext} non si possono scaricare dalla versione pubblicata: usa Copia, oppure apri l'editor installato (npm run dev)`);
    case 'rate_limited':
      return new Error('è già aperta una richiesta di salvataggio: confermala o chiudila, poi riprova');
    case 'too_large':
      return new Error('il file è troppo grande per questa destinazione: riduci le dimensioni o scegli un formato più leggero');
    case 'host_unavailable':
      return new Error("quest'app non può salvare file: apri l'editor in un browser su computer");
    default:
      return new Error("salvataggio non disponibile in questa vista: apri l'editor dal link in un browser su computer");
  }
}

export async function downloadBlob(blob: Blob, filename: string): Promise<boolean> {
  const downloads = await hostDownloads();
  if (!downloads) {
    anchorDownload(blob, filename);
    return true;
  }
  try {
    await downloads.save({ filename, data: blob });
    return true;
  } catch (e) {
    const code = (e as { code?: string } | null)?.code ?? 'unavailable';
    if (code === 'declined') return false;
    throw hostError(code, filename);
  }
}

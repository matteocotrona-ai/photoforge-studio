/** Copia offline dell'app (sito pubblicato, app sulla schermata Home di iPhone). */

interface RegisterContext {
  prod: boolean;
  protocol: string;
  navigator: { serviceWorker?: unknown };
  /** dentro la pagina di claude.ai la cornice protetta non consente i service worker */
  insideClaude: boolean;
}

export function shouldRegisterServiceWorker(ctx: RegisterContext): boolean {
  return ctx.prod && ctx.protocol === 'https:' && !ctx.insideClaude && !!ctx.navigator.serviceWorker;
}

export function registerServiceWorker(): void {
  const ok = shouldRegisterServiceWorker({
    prod: import.meta.env.PROD,
    protocol: location.protocol,
    navigator,
    insideClaude: 'claude' in window,
  });
  if (!ok) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // senza copia offline l'app funziona lo stesso, serve solo la rete
    });
  });
}

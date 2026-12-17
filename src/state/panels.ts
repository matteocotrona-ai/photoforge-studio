import { useEditorStore } from './useEditorStore';

/** Mostra un pannello dell'area a destra (riaprendola se è compressa). */
export function openPanel(tab: 'layers' | 'adjust' | 'color' | 'swatches' | 'paths' | 'history' | 'folder'): void {
  useEditorStore.setState((s) => ({ rightTab: tab, panelRequest: s.panelRequest + 1 }));
}

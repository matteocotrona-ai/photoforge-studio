import { useEffect } from 'react';
import { requestViewRender } from '../engine/canvasEngine';
import { pickFiles, openFiles } from '../io/imageIO';
import { saveProject } from '../io/projectIO';
import {
  doCopy,
  doCut,
  doDeleteSelection,
  doDeselect,
  doFill,
  doInvertSelection,
  doSelectAll,
} from '../state/editActions';
import { addRasterLayer, createGroup, duplicateLayer, ungroup } from '../state/layerActions';
import { toggleClipping } from '../state/maskActions';
import { mergeDown } from '../state/mergeActions';
import { getState, useEditorStore } from '../state/useEditorStore';
import { nudge, startTransform } from '../tools/moveAndTransform';
import { selectToolByKey, toolCancel, toolEnter, isDragging } from '../tools/toolRegistry';
import { isCommand, routePaste, toggleFullScreen } from './shortcutRouting';

/** Tutte le scorciatoie da tastiera in stile Photoshop. */

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
}

function zoomCenter(factor: number): void {
  const s = getState();
  s.zoomAt(factor, s.viewport.w / 2, s.viewport.h / 2);
}

export function useKeyboardShortcuts(): void {
  useEffect(() => {
    /** Ultima volta che la finestra ha perso il focus: dopo, gli appunti di sistema possono essere cambiati. */
    let lastBlurAt = 0;
    const onKeyDown = (e: KeyboardEvent) => {
      const s = getState();
      if (s.modal || isTyping(e) || s.textEditing) return;
      const ctrl = isCommand(e);
      const key = e.key.toLowerCase();

      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat && !s.spacePan) useEditorStore.setState({ spacePan: true });
        return;
      }

      if (ctrl) {
        const run = (fn: () => void) => {
          e.preventDefault();
          fn();
        };
        // Ctrl+Alt+I / Ctrl+Alt+C come in Photoshop (codice fisico: con Alt il carattere cambia sul Mac)
        if (e.altKey && e.code === 'KeyI') return run(() => s.setModal('image-size'));
        if (e.altKey && e.code === 'KeyC') return run(() => s.setModal('canvas-size'));
        if (key === 'z' && e.shiftKey) return run(s.redo);
        if (key === 'z') return run(s.undo);
        if (key === 'y') return run(s.redo);
        if (key === 't') return run(() => (s.transform ? undefined : startTransform()));
        if (key === 'a') return run(doSelectAll);
        if (key === 'd') return run(doDeselect);
        if (key === 'i' && e.shiftKey) return run(doInvertSelection);
        if (key === 'c') return run(doCopy);
        if (key === 'x') return run(doCut);
        if (key === 'v') return; // gestito dall'evento "paste" (immagini di sistema + appunti interni)
        if (key === 's') return run(() => void saveProject());
        if (key === 'o') return run(() => void pickFiles('image/*,.psd,.json', true).then((f) => openFiles(f, 'open')));
        if (key === 'n' && e.shiftKey) return run(() => void addRasterLayer());
        if (key === 'n') return run(() => s.setModal('new'));
        if (key === 'j') return run(() => s.activeLayerId && duplicateLayer(s.activeLayerId));
        if (key === 'e' && !e.shiftKey) return run(() => s.activeLayerId && mergeDown(s.activeLayerId));
        if (key === 'e' && e.shiftKey) return run(() => s.setModal('export'));
        if (key === 'g' && e.altKey) return run(() => s.activeLayerId && toggleClipping(s.activeLayerId));
        if (key === 'g' && e.shiftKey) return run(() => s.activeLayer()?.groupId && ungroup(s.activeLayer()!.groupId!));
        if (key === 'g') return run(() => createGroup());
        if (key === 'r') return run(() => useEditorStore.setState({ showRulers: !s.showRulers }));
        if (key === "'" || key === '\\') return run(() => useEditorStore.setState({ showGrid: !s.showGrid }));
        if (key === '+' || key === '=') return run(() => zoomCenter(1.25));
        if (key === '-') return run(() => zoomCenter(0.8));
        if (key === '0') return run(s.fitToScreen);
        if (key === '1') return run(() => zoomCenter(1 / s.view.zoom));
        if (key === 'backspace' || key === 'delete') return run(() => doFill(true));
        return;
      }

      if (key === 'enter') {
        if (toolEnter()) e.preventDefault();
        return;
      }
      if (key === 'escape') {
        if (toolCancel()) e.preventDefault();
        requestViewRender();
        return;
      }
      if (key === 'delete' || key === 'backspace') {
        e.preventDefault();
        if (e.altKey) doFill(false);
        else doDeleteSelection();
        return;
      }
      if (isDragging()) return;
      if (key.startsWith('arrow') && s.tool === 'move') {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        nudge(key === 'arrowleft' ? -d : key === 'arrowright' ? d : 0, key === 'arrowup' ? -d : key === 'arrowdown' ? d : 0);
        return;
      }
      if (key === '[' || key === ']') {
        e.preventDefault();
        const st = s.settings;
        if (e.shiftKey) s.setSettings({ hardness: Math.min(1, Math.max(0, st.hardness + (key === ']' ? 0.25 : -0.25))) });
        else {
          const step = st.brushSize < 10 ? 1 : st.brushSize < 50 ? 5 : st.brushSize < 200 ? 10 : 50;
          s.setSettings({ brushSize: Math.min(2500, Math.max(1, st.brushSize + (key === ']' ? step : -step))) });
        }
        return;
      }
      if (/^[0-9]$/.test(key) && !e.altKey) {
        const v = key === '0' ? 1 : parseInt(key, 10) / 10;
        s.setSettings({ opacity: v });
        s.toast('info', `Opacità strumento: ${Math.round(v * 100)}%`, undefined, 1200);
        return;
      }
      if (key === 'f' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        toggleFullScreen().catch((err: unknown) => s.toast('error', `Schermo intero non disponibile: ${err instanceof Error ? err.message : String(err)}`));
        return;
      }
      if (key === 'x' && !e.shiftKey) {
        s.swapColors();
        return;
      }
      if (key === 'd' && !e.shiftKey) {
        s.resetColors();
        return;
      }
      if (key.length === 1 && /[a-z]/.test(key)) {
        if (selectToolByKey(key, e.shiftKey)) e.preventDefault();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && getState().spacePan) useEditorStore.setState({ spacePan: false });
    };

    const onPaste = (e: ClipboardEvent) => {
      const s = getState();
      if (s.modal || isTyping(e as unknown as KeyboardEvent) || s.textEditing) return;
      e.preventDefault();
      void routePaste(e, lastBlurAt);
    };

    const onBlur = () => {
      lastBlurAt = Date.now();
      useEditorStore.setState({ spacePan: false });
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('paste', onPaste);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('blur', onBlur);
    };
  }, []);
}

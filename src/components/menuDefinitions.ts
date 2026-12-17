import type { ColorProfile, LayerFilters } from '../types/document';
import { DEFAULT_FILTERS } from '../types/document';
import { requestRender } from '../engine/canvasEngine';
import { readIccProfile } from '../engine/colorManagement';
import { runBackgroundRemoval, runContentAwareFill } from '../engine/engineActions';
import { convertToSmart, editSmartContents, replaceSmartContent } from '../engine/smartObjects';
import { exportDocument, fileToCanvas, openFiles, pickFiles, sanitizeName } from '../io/imageIO';
import { saveProject } from '../io/projectIO';
import { exportPsd } from '../io/psdIO';
import * as edit from '../state/editActions';
import { transformCanvas, trimTransparent } from '../state/imageActions';
import * as layers from '../state/layerActions';
import * as merge from '../state/mergeActions';
import { addMask, deleteMask, invertMask } from '../state/maskActions';
import { getState, useEditorStore } from '../state/useEditorStore';
import { flipOrRotateLayer, startTransform } from '../tools/moveAndTransform';
import { selectTool } from '../tools/toolRegistry';
import type { MenuDef, MenuItem } from './ui/MenuBar';

/** Definizione dei menu dell'header (ricalcolati all'apertura per riflettere lo stato). */

const SEP: MenuItem = { separator: true };
const s = () => getState();

/** Esegue un'azione asincrona del menu mostrando l'eventuale errore invece di perderlo. */
function run(task: () => Promise<unknown>): void {
  task().catch((e: unknown) => s().toast('error', e instanceof Error ? e.message : String(e)));
}

async function quickExportPng(): Promise<void> {
  await exportDocument({ format: 'png', quality: 1, scale: 1, applyProof: false, target: 'artboard' });
  s().toast('success', `Esportato ${sanitizeName(s().doc.name)}.png.`);
}

function setProfile(p: ColorProfile): void {
  const st = s();
  st.patchDoc({ colorProfile: p, softProof: p === 'cmyk-sim' });
  requestRender();
  st.commit(`Profilo: ${p}`);
}

function quickFilter(patch: Partial<LayerFilters> | null): void {
  const st = s();
  const l = st.activeLayer();
  if (!l) return;
  st.updateLayer(l.id, { filters: patch ? { ...l.filters, ...patch } : { ...DEFAULT_FILTERS }, version: l.version });
  requestRender(l.id);
  st.commit(patch ? 'Regolazione' : 'Reimposta regolazioni');
}

async function loadIcc(): Promise<void> {
  const [f] = await pickFiles('.icc,.icm');
  if (!f) return;
  try {
    const info = readIccProfile(await f.arrayBuffer());
    useEditorStore.setState({ iccProfile: info });
    if (info.colorSpace.startsWith('CMYK')) setProfile('cmyk-sim');
    s().toast('success', `Profilo ICC caricato: ${info.description} (${info.colorSpace.trim()}, classe ${info.deviceClass}, v${info.version}).`);
  } catch (e) {
    s().toast('error', `Profilo ICC non valido: ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function replaceSmart(): Promise<void> {
  const l = s().activeLayer();
  if (!l?.smart) return;
  const [f] = await pickFiles('image/*');
  if (!f) return;
  try {
    replaceSmartContent(l.id, await fileToCanvas(f));
  } catch (e) {
    s().toast('error', e instanceof Error ? e.message : 'Immagine non valida');
  }
}

export function buildMenus(): MenuDef[] {
  return [
    {
      label: 'File',
      items: () => [
        { label: 'Nuovo…', shortcut: 'Ctrl+N', action: () => s().setModal('new') },
        { label: 'Apri…', shortcut: 'Ctrl+O', action: () => run(() => pickFiles('image/*,.psd,.json', true).then((f) => openFiles(f, 'open'))) },
        { label: 'Apri cartella locale…', action: () => useEditorStore.setState({ rightTab: 'folder' }) },
        SEP,
        { label: 'Inserisci immagine (livello / cornice)…', action: () => run(() => pickFiles('image/*', true).then((f) => openFiles(f, 'layer'))) },
        { label: 'Inserisci PSD come Smart Object…', action: () => run(() => pickFiles('.psd').then((f) => openFiles(f, 'layer'))) },
        SEP,
        { label: 'Salva progetto (.json)', shortcut: 'Ctrl+S', action: () => run(() => saveProject()) },
        { label: 'Esporta…', shortcut: 'Ctrl+Shift+E', action: () => s().setModal('export') },
        { label: 'Esporta come PSD', action: () => run(exportPsd) },
        { label: 'Esportazione rapida come PNG', action: () => run(quickExportPng) },
      ],
    },
    {
      label: 'Modifica',
      items: () => [
        { label: 'Annulla', shortcut: 'Ctrl+Z', action: s().undo, disabled: s().historyIndex <= 0 },
        { label: 'Ripeti', shortcut: 'Ctrl+Shift+Z', action: s().redo, disabled: s().historyIndex >= s().history.length - 1 },
        SEP,
        { label: 'Taglia', shortcut: 'Ctrl+X', action: edit.doCut },
        { label: 'Copia', shortcut: 'Ctrl+C', action: edit.doCopy },
        { label: 'Incolla', shortcut: 'Ctrl+V', action: edit.doPaste, disabled: !s().clipboard },
        { label: 'Cancella', shortcut: 'Canc', action: () => edit.doDeleteSelection() },
        SEP,
        { label: 'Riempi con colore di primo piano', shortcut: 'Alt+Canc', action: () => edit.doFill(false) },
        { label: 'Riempi con colore di sfondo', shortcut: 'Ctrl+Canc', action: () => edit.doFill(true) },
        { label: 'Riempimento in base al contenuto', action: () => run(() => runContentAwareFill()) },
        { label: 'Traccia selezione con il pennello', action: () => edit.doStrokeSelection(s().settings.brushSize) },
        SEP,
        { label: 'Trasformazione libera', shortcut: 'Ctrl+T', action: startTransform },
        { label: 'Rifletti livello in orizzontale', action: () => flipOrRotateLayer('flip-h') },
        { label: 'Rifletti livello in verticale', action: () => flipOrRotateLayer('flip-v') },
        { label: 'Ruota livello 90°', action: () => flipOrRotateLayer('rot-90') },
        { label: 'Ruota livello 180°', action: () => flipOrRotateLayer('rot-180') },
      ],
    },
    {
      label: 'Immagine',
      items: () => [
        { label: 'Dimensione immagine…', action: () => s().setModal('image-size') },
        { label: 'Dimensione quadro…', action: () => s().setModal('canvas-size') },
        { label: 'Rifila pixel trasparenti', action: trimTransparent },
        SEP,
        { label: 'Ruota quadro 90° orario', action: () => transformCanvas('rot-90') },
        { label: 'Ruota quadro 90° antiorario', action: () => transformCanvas('rot-270') },
        { label: 'Ruota quadro 180°', action: () => transformCanvas('rot-180') },
        { label: 'Rifletti quadro in orizzontale', action: () => transformCanvas('flip-h') },
        { label: 'Rifletti quadro in verticale', action: () => transformCanvas('flip-v') },
        SEP,
        { label: 'Profilo di lavoro: sRGB', checked: s().doc.colorProfile === 'srgb', action: () => setProfile('srgb') },
        { label: 'Profilo di lavoro: Display P3', checked: s().doc.colorProfile === 'display-p3', action: () => setProfile('display-p3') },
        { label: 'Profilo di lavoro: Simulazione CMYK', checked: s().doc.colorProfile === 'cmyk-sim', action: () => setProfile('cmyk-sim') },
        {
          label: 'Prova colori (CMYK)',
          checked: s().doc.softProof,
          action: () => {
            s().patchDoc({ softProof: !s().doc.softProof });
            requestRender();
          },
        },
        { label: 'Carica profilo ICC…', action: () => run(() => loadIcc()) },
      ],
    },
    {
      label: 'Livello',
      items: () => {
        const l = s().activeLayer();
        const g = s().activeGroupId;
        return [
          { label: 'Nuovo livello', shortcut: 'Ctrl+Shift+N', action: () => void layers.addRasterLayer() },
          { label: 'Duplica livello', shortcut: 'Ctrl+J', action: () => l && layers.duplicateLayer(l.id), disabled: !l },
          { label: 'Elimina livello', action: () => l && layers.deleteLayer(l.id), disabled: !l },
          SEP,
          { label: 'Raggruppa livelli', shortcut: 'Ctrl+G', action: () => layers.createGroup() },
          { label: 'Separa livelli', action: () => g && layers.ungroup(g), disabled: !g },
          { label: 'Unisci sotto', shortcut: 'Ctrl+E', action: () => l && merge.mergeDown(l.id), disabled: !l },
          { label: 'Unico livello', action: merge.flattenImage },
          SEP,
          { label: 'Rasterizza livello', action: () => l && merge.rasterizeLayer(l.id), disabled: !l || l.type === 'raster' },
          { label: 'Converti in Smart Object', action: () => l && convertToSmart(l.id), disabled: !l || l.type === 'smart' },
          { label: 'Modifica contenuto Smart Object', action: () => l && editSmartContents(l.id), disabled: l?.type !== 'smart' },
          { label: 'Sostituisci contenuto…', action: () => run(() => replaceSmart()), disabled: l?.type !== 'smart' },
          SEP,
          { label: 'Aggiungi maschera (da selezione)', action: () => l && addMask(l.id, true), disabled: !l || !!l.mask },
          { label: 'Inverti maschera', action: () => l && invertMask(l.id), disabled: !l?.mask },
          { label: 'Applica maschera', action: () => l && deleteMask(l.id, true), disabled: !l?.mask },
          { label: 'Elimina maschera', action: () => l && deleteMask(l.id, false), disabled: !l?.mask },
          {
            label: 'Crea maschera di ritaglio',
            checked: !!l?.clipped,
            disabled: !l,
            action: () => {
              if (!l) return;
              s().updateLayer(l.id, { clipped: !l.clipped, version: l.version });
              s().commit(l.clipped ? 'Rilascia maschera di ritaglio' : 'Maschera di ritaglio');
            },
          },
        ];
      },
    },
    {
      label: 'Selezione',
      items: () => [
        { label: 'Tutto', shortcut: 'Ctrl+A', action: edit.doSelectAll },
        { label: 'Deseleziona', shortcut: 'Ctrl+D', action: edit.doDeselect, disabled: !s().selection },
        { label: 'Inverti', shortcut: 'Ctrl+Shift+I', action: edit.doInvertSelection },
        SEP,
        ...[2, 5, 10, 25].map((r) => ({ label: `Sfuma ${r} px`, action: () => edit.doFeather(r), disabled: !s().selection })),
        SEP,
        { label: 'Carica selezione dal livello', action: () => s().activeLayerId && edit.selectionFromLayer(s().activeLayerId as string) },
        { label: 'Maschera di livello dalla selezione', action: () => s().activeLayerId && addMask(s().activeLayerId as string, true), disabled: !s().selection },
      ],
    },
    {
      label: 'Tracciato',
      items: () => {
        const p = s().activePathId;
        return [
          { label: 'Strumento Penna', shortcut: 'P', action: () => selectTool('pen') },
          SEP,
          { label: 'Crea selezione dal tracciato', action: () => p && edit.pathToSelection(p), disabled: !p },
          { label: 'Riempi tracciato con il colore di primo piano', action: () => p && edit.fillPath(p), disabled: !p },
          { label: 'Traccia tracciato con il pennello', action: () => p && edit.strokePath(p), disabled: !p },
          { label: 'Elimina tracciato', action: () => p && edit.deletePath(p), disabled: !p },
        ];
      },
    },
    {
      label: 'Filtro',
      items: () => [
        { label: 'Rimuovi sfondo', action: () => run(() => runBackgroundRemoval()) },
        { label: 'Riempimento in base al contenuto', action: () => run(() => runContentAwareFill()) },
        { label: 'Usa il modello AI per rimuovere lo sfondo', checked: s().settings.removeBgUseAI, action: () => s().setSettings({ removeBgUseAI: !s().settings.removeBgUseAI }) },
        SEP,
        { label: 'Scala di grigi', action: () => quickFilter({ grayscale: 100 }) },
        { label: 'Seppia', action: () => quickFilter({ sepia: 100 }) },
        { label: 'Inverti', action: () => quickFilter({ invert: !s().activeLayer()?.filters.invert }) },
        { label: 'Sfocatura gaussiana (4 px)', action: () => quickFilter({ blur: 4 }) },
        { label: 'Nitidezza', action: () => quickFilter({ sharpen: 50 }) },
        { label: 'Vignettatura', action: () => quickFilter({ vignette: 50 }) },
        { label: 'Reimposta regolazioni del livello', action: () => quickFilter(null) },
        SEP,
        { label: 'Pannello Regolazioni…', action: () => useEditorStore.setState({ rightTab: 'adjust' }) },
      ],
    },
    {
      label: 'Vista',
      items: () => {
        const st = s();
        const z = (f: number) => st.zoomAt(f, st.viewport.w / 2, st.viewport.h / 2);
        return [
          { label: 'Zoom avanti', shortcut: 'Ctrl++', action: () => z(1.25) },
          { label: 'Zoom indietro', shortcut: 'Ctrl+-', action: () => z(0.8) },
          { label: 'Adatta allo schermo', shortcut: 'Ctrl+0', action: st.fitToScreen },
          { label: 'Pixel effettivi (100%)', shortcut: 'Ctrl+1', action: () => z(1 / st.view.zoom) },
          SEP,
          { label: 'Righelli', shortcut: 'Ctrl+R', checked: st.showRulers, action: () => useEditorStore.setState({ showRulers: !st.showRulers }) },
          { label: 'Griglia', shortcut: "Ctrl+'", checked: st.showGrid, action: () => useEditorStore.setState({ showGrid: !st.showGrid }) },
          ...[10, 25, 50, 100].map((g) => ({ label: `Passo griglia ${g}px`, checked: st.gridSize === g, action: () => useEditorStore.setState({ gridSize: g, showGrid: true }) })),
        ];
      },
    },
    {
      label: 'Automatizza',
      items: () => [
        { label: 'Script per Photoshop (.jsx)…', action: () => s().setModal('photoshop') },
        { label: 'Batch su cartella locale…', action: () => useEditorStore.setState({ rightTab: 'folder' }) },
        {
          label: 'Batch da terminale (CLI)…',
          action: () =>
            s().toast('info', 'Da terminale: npm run batch -- --input ./foto --output ./out --format webp --resize 1920 [--remove-bg] [--preset preset.json]', undefined, 12000),
        },
      ],
    },
  ];
}

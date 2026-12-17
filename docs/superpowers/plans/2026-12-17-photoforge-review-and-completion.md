# PhotoForge Studio Pro — revisione e completamento — piano di implementazione

> **Per chi esegue:** SUB-SKILL OBBLIGATORIA: usare superpowers:subagent-driven-development oppure superpowers:executing-plans per eseguire il piano task per task. I passi usano caselle (`- [ ]`) per il tracciamento.

**Obiettivo:** rivedere e correggere tutto il codice già scritto (motori, stato, strumenti, I/O, componenti) e poi completare i file mancanti fino a un build funzionante, verificato nel browser.

**Architettura:** React 18 + Zustand 5 per lo stato; i buffer dei livelli sono `HTMLCanvasElement` mutabili, versionati con `version`. Il rendering avviene in un ciclo rAF (`engine/canvasEngine.ts`) che compone il "mondo" (unione delle tavole). Gli strumenti sono handler di puntatore puri (`tools/*`) che scrivono su un oggetto overlay mutabile e committano in uno storico a snapshot che condivide i canvas (`state/historyManager.ts`).

**Stack:** React 18, TypeScript 5.9 (strict, noUnused*), Vite 6, Tailwind 4 (`@tailwindcss/vite`, token `@theme`), zustand 5, ag-psd 28, @imgly/background-removal 1.7, lucide-react, sharp (CLI). Test: Vitest (da aggiungere) + Playwright (Chromium preinstallato).

**Specifica:** `docs/superpowers/specs/2026-12-17-photoforge-studio-pro.md`

## Vincoli globali

- "VIETATO mettere tutto in un unico file monolitico": file piccoli a responsabilità singola, nessuno oltre circa 300–350 righe.
- "VIETATO lasciare segnaposti, TODO, `// logica simile`, `// continua qui`, `...` o funzioni incomplete".
- "NON limitarti a riassumere o tralasciare alcuna sezione": sezioni 1–7 della specifica.
- Al termine `npm install` e poi `npm run build` senza errori TypeScript né del bundler.
- Palette: workspace #181818, pannelli #262626, barre #2b2b2b, input #1f1f1f, bordi #3a3a3a, testo #e5e5e5 / #9e9e9e, accento #0d99ff, pericolo #e5484d; 100vw x 100vh con overflow hidden; Inter / system-ui 12–13px.
- Testi UI in italiano, sentence case, nessuna etichetta in maiuscolo; i toast dicono cosa è successo e come rimediare.
- Nessun identificativo di modello nei commit o nel codice; commit solo locali (nessun push).

## Focus della revisione

1. Immagini enormi (≥ 8000 px per lato) aperte, incollate o trascinate: atteso un ridimensionamento o un toast di avviso, non un crash né un canvas vuoto (limite area canvas del browser). Test nel Task 4.
2. Operazioni su livelli bloccati, nascosti o non raster (pennello, riempimento, filtri distruttivi, rimozione sfondo): atteso un toast con azione (Sblocca / Mostra / Rasterizza) e nessuna modifica ai pixel. Test nel Task 3.
3. Browser senza `showDirectoryPicker` / `showSaveFilePicker` (Firefox, Safari): attesi il fallback `webkitdirectory` e il download classico, con la cartella in sola lettura dichiarata nella UI. Test nel Task 4.
4. Modello @imgly non raggiungibile (offline o rete bloccata): atteso il fallback locale entro il timeout, con un toast che nomina il motore usato. Test nel Task 4.
5. Storico: più di 30 operazioni, annulla/ripeti attraverso la modifica di uno Smart Object, pennello storia da uno stato eliminato. Attesi nessun canvas perso e nessun `undefined` in `restoreSnapshot`. Test nel Task 3.

---

### Task 1: Base di partenza e banco di prova

**File:**
- Modifica: `package.json` (devDependency `vitest` e `jsdom`, script `"test": "vitest run"`)
- Crea: `vitest.config.ts` (environment `node`), `tests/helpers/imageData.ts`

**Interfacce:**
- Produce: `makeImage(w: number, h: number, fill: [number, number, number, number]): ImageData` (oggetto `{ data, width, height, colorSpace: 'srgb' }` compatibile con le funzioni pure del motore); `npm test`.

- [ ] **Passo 1:** `git init` + `.gitignore` (`node_modules`, `dist`) + commit locale dello stato attuale ("stato prima della revisione").
- [ ] **Passo 2:** `npm i -D vitest jsdom`, scrivere `tests/helpers/imageData.ts` e un test di prova `tests/smoke.test.ts` (`expect(makeImage(2,2,[1,2,3,4]).data[4]).toBe(1)`).
- [ ] **Passo 3:** eseguire `npm test`. Atteso: 1 test passato.
- [ ] **Passo 4:** commit.

### Task 2: Revisione del motore (`src/engine/`)

**File:** tutti i file di `src/engine/`; test in `tests/engine/*.test.ts`.

- [ ] **Passo 1:** eseguire la skill `code-review` con livello `high` e target `src/engine`.
- [ ] **Passo 2:** per ogni bug confermato, applicare superpowers:systematic-debugging: prima scrivere un test che fallisce, poi la correzione minima, poi il test passa.
- [ ] **Passo 3:** test di caratterizzazione per le funzioni pure, con questi valori:
  - `floodFillMask(makeImage(4,4,[255,0,0,255]), 0, 0, { tolerance: 0, contiguous: true })` → 16 pixel a 255;
  - con un pixel centrale blu e `tolerance: 0` → quel pixel è a 0;
  - `rgbToCmyk(255,255,255)` → `{c:0,m:0,y:0,k:0}`, `rgbToCmyk(0,0,0).k` = 100, somma inchiostri ≤ 300;
  - `hexToRgb('#0d99ff')` → `[13,153,255]` e l'andata/ritorno con `rgbToHex`;
  - `rectFromPoints({x:10,y:10},{x:0,y:4},false,false)` → `{x:0,y:4,w:10,h:6}`;
  - `applyPixelAdjustments` con filtri di default → pixel invariati; con `invert: true` su `[10,20,30,255]` → `[245,235,225,255]`;
  - `readIccProfile` su un header sintetico da 132 byte con `desc` → `colorSpace` 'RGB ' e descrizione letta.
- [ ] **Passo 4:** `npm test` tutto verde e `npx tsc --noEmit` con il solo errore noto (`App` mancante). Commit.

### Task 3: Revisione di stato e strumenti (`src/state/`, `src/tools/`)

**File:** `src/state/*`, `src/tools/*`; dividere `src/tools/moveAndTransform.ts` (395 righe) in `moveTool.ts` + `transformTool.ts`, con gli export invariati re-esportati da `moveAndTransform.ts`.

- [ ] **Passo 1:** skill `code-review` livello `high`, target `src/state src/tools`.
- [ ] **Passo 2:** correggere i bug confermati, ciascuno con il proprio test e seguendo systematic-debugging.
- [ ] **Passo 3:** test con DOM (`environment: 'jsdom'` per file, `HTMLCanvasElement.getContext` sostituito da uno stub) per i punti 2 e 5 del Focus:
  - `guardPaintable()` con livello bloccato → `null` e un toast la cui azione si chiama 'Sblocca';
  - 35 `commit()` → `history.length === 30`; `undo()` ×29 poi `redo()` ×29 → `historyIndex === 29` senza eccezioni.
- [ ] **Passo 4:** divisione di `moveAndTransform.ts`, poi `tsc`. Commit.

### Task 4: Revisione di I/O e scorciatoie (`src/io/`, `src/hooks/`)

- [ ] **Passo 1:** skill `code-review` livello `high`, target `src/io src/hooks`.
- [ ] **Passo 2:** correzioni con test. Punti 1, 3 e 4 del Focus:
  - `fileToCanvas` su un'immagine oltre `MAX_SIDE = 8192` → canvas con lato massimo 8192 e toast 'Immagine ridimensionata a 8192 px';
  - `openFolder()` senza `showDirectoryPicker` → si usa `openFolderFallback` con `writable: false`;
  - `removeBackground(canvas, true)` con import di @imgly che rifiuta → `engine === 'local'` e `fallbackReason` valorizzato.
- [ ] **Passo 3:** test di `generatePreset` (JSON valido, `quality` 12 → 100) e di `generatePsScript` per i 4 tipi (nessun `undefined` nel testo e nessun costrutto non ES3 come `let`, `=>` o template literal).
- [ ] **Passo 4:** commit.

### Task 5: Revisione dei componenti già scritti (codice)

**File:** `src/components/**` esistenti (HeaderBar, OptionsBar, LeftToolbar, CanvasViewport, StatusBar, menuDefinitions, ui/*, canvas/*, options/*, panels/LayerRow).

- [ ] **Passo 1:** skill `code-review` livello `high` sui componenti.
- [ ] **Passo 2:** skill `design:ux-copy` su tutti i testi visibili (menu, tooltip, toast) e allineamento dei verbi (es. "Esporta" → toast "Esportato…").
- [ ] **Passo 3:** correzioni e commit.

### Task 6: Pannelli e barra laterale

**File da creare:** `src/components/panels/{LayersPanel,AdjustmentsPanel,ColorPanel,PathsPanel,HistoryPanel,FolderExplorerPanel}.tsx`, `src/components/RightSidebar.tsx`.

**Interfacce:**
- Consuma: `LayerRow`, `GroupRow`, `DRAG_MIME` (`panels/LayerRow.tsx`); `useEditorStore.rightTab` con id `'layers' | 'adjust' | 'color' | 'paths' | 'history' | 'folder'` (già usati da `menuDefinitions.ts`); `FILTER_LABELS`, `runBackgroundRemoval`, `runContentAwareFill`, `convertToSmart`, `editSmartContents`, `replaceSmartContent`, `addMask/deleteMask/invertMask`, `createFrameLayer`, `pathToSelection/fillPath/strokePath/deletePath`, `jumpHistory`, `openFolder`, `runBatch`, `openFiles`.
- Produce: `RightSidebar(): JSX.Element` (Colore fisso in alto, schede sotto, compressione a colonna di icone).

- [ ] **Passo 1:** scrivere i file seguendo `frontend-design` (piano già definito: niente card, miniature vive come unico elemento forte) e `design:ux-copy` per gli stati vuoti ("Nessun tracciato: usa la Penna (P) per crearne uno").
- [ ] **Passo 2:** `tsc` con il solo errore `App` restante. Commit.

### Task 7: Modali e App

**File da creare:** `src/components/modals/{NewDocumentModal,ExportModal,PhotoshopExportModal,ImageSizeModal}.tsx`, `src/components/App.tsx`.

- Preset del nuovo documento: 1080p 1920×1080, 4K 3840×2160, Quadrato 1080×1080, A4 2480×3508 (300 dpi); profili sRGB / Display P3 / Simulazione CMYK.
- Esportazione: PNG/JPG/WebP/PSD, qualità 1–100, scala 10–400%, target tavola / tutte / sezioni, anteprima viva.

- [ ] **Passo 1:** scrivere i file.
- [ ] **Passo 2:** `npm run build`. Atteso: exit 0, nessun errore TS. Commit.

### Task 8: CLI batch `scripts/batch-process.mjs`

- Opzioni: `--input --output --format png|jpg|webp --quality --resize --brightness --saturation --grayscale --remove-bg --recursive --preset <file.json>` (il preset è quello prodotto da `generatePreset`).

- [ ] **Passo 1:** test `tests/cli.test.ts`: genera 2 PNG 64×64 in una cartella temporanea, esegue `node scripts/batch-process.mjs --input tmp --output out --format webp --resize 32`, verifica 2 file `.webp` con lato 32 (letti con sharp).
- [ ] **Passo 2:** implementazione, poi test verde. Commit.

### Task 9: Avvio, revisione visiva e accessibilità

- [ ] **Passo 1:** skill `run`: `npm run dev`, screenshot Playwright a 1440×900 (deviceScaleFactor 2).
- [ ] **Passo 2:** skill `design:design-critique` e `design:accessibility-review` sugli screenshot, inclusi i componenti scritti prima del piano; correzioni.
- [ ] **Passo 3:** smoke test Playwright `tests/e2e/smoke.mjs`: tratto di pennello sul canvas → pixel cambiati nel livello; Ctrl+Z → ripristino; nuovo livello → il pannello mostra 2 righe; Esporta PNG → evento download.
- [ ] **Passo 4:** commit.

### Task 10: Verifica finale

- [ ] **Passo 1:** skill superpowers:verification-before-completion: `npm run build`, `npm test`, smoke e2e, `grep -rnE "TODO|FIXME|continua qui|logica simile" src scripts` vuoto, nessun file `.ts/.tsx` oltre 350 righe (`wc -l`).
- [ ] **Passo 2:** resoconto con l'output reale dei comandi.

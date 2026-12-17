2. DESIGN, TEMA E UX (Stile Adobe Photoshop CC Dark)
• Palette professionale:
• Workspace: #181818
• Pannelli: #262626
• Barre (header/opzioni): #2b2b2b
• Input: #1f1f1f
• Bordi sottili: #3a3a3a
• Testo principale: #e5e5e5
• Testo secondario: #9e9e9e
• Accento: #0d99ff
• Pericolo/avviso: #e5484d
• Struttura fissa 100vw x 100vh, overflow: hidden, font Inter / system-ui, 12px-13px.
• Cursore dinamico SVG per tutti i pennelli/gomme/ritocco che riflette la dimensione reale zoomata.
• Righelli in pixel (orizzontale e verticale) toggleabili con indicatore mobile della posizione del mouse.
• Notifiche toast non invasive per errori, permessi negati, livelli bloccati/nascosti, caricamento modelli o rasterizzazione richiesta.
3. TUTTI GLI STRUMENTI COMPLETI (Tutti realmente funzionanti)
Implementa ogni singolo strumento su HTML5 Canvas multi-livello:
• Sposta (V), Artboard / Tavole da disegno e Trasformazione Libera (Ctrl+T) con maniglie di ridimensionamento (Shift proporzioni), rotazione, conferma (Invio) e annullamento (Esc).
• Selezioni (M, Shift+M, L, W): Rettangolare, Ellittica, Lazo a mano libera, Lazo poligonale, Lazo magnetico (aggancio su contrasto locale), Selezione rapida (pennello che espande l'area simile), Bacchetta Magica con tolleranza. Tutte con marching ants animati, modalità Nuova / Aggiungi (Shift) / Sottrai (Alt), Canc, taglia/copia/incolla, inverti (Ctrl+Shift+I), deseleziona (Ctrl+D), tutto (Ctrl+A).
• Pennelli & Gomme (B, N, E): Pennello fluido Bézier (dimensione, durezza, opacità, flusso), Matita pixel-perfect, Pennello miscela (trascina/mescola i colori sottostanti), Pennello storia (ripristina pixel dallo snapshot selezionato in History), Gomma normale (destination-out) e Gomma magica (rimozione area colore simile tramite flood fill).
• Ritocco fotografico (J, S, R, O): Pennello correttivo / Cerotto (blend locale dell'area campionata), Timbro Clone (Alt+Click sorgente), Sfoca locale, Scherma (schiarisci/Dodge), Brucia (scurisci/Burn) e Spugna (saturazione/desaturazione locale).
• Riempimento, Colore e Misura (G, Shift+G, I): Secchiello con flood fill e tolleranza, Sfumatura/Gradiente lineare o radiale, Contagocce, Righello di misurazione (mostra distanza in px e angolo).
• Vettoriali, Testo e Cornice (P, K, T, U): Penna vettoriale Bézier con punti di ancoraggio/maniglie (salvati nel pannello Tracciati, convertibili in selezione/traccia/riempimento), Cornice/Frame (ritaglia un'immagine in una forma contenitore), Testo vettoriale editabile (font, dimensione, peso, allineamento, colore, interlinea), Forme vettoriali (Rettangolo, Arrotondato, Ellisse, Linea, Freccia).
• Vista, Ritaglio e Sezioni (C, Z, H): Ritaglia documento con regola dei terzi, Sezioni/Slice per definire aree da esportare separatamente, Zoom (Alt+Click per zoom out) e Mano (Spazio temporaneo).
4. MOTORI AVANZATI: .PSD, RIMOZIONE SFONDO, CONTENT-AWARE FILL, SMART OBJECTS E COLORE CMYK/ICC
Implementa realmente questi motori in src/engine/ e src/io/:
• Motore .psd (src/io/psdIO.ts): importa ed esporta file .psd (utilizzando ad es. ag-psd in package.json, con mappatura di livelli, gruppi, visibilità, opacità, metodi di fusione, maschere e testi).
• Motore Rimozione Sfondo (src/engine/backgroundRemoval.ts): esegue la rimozione dello sfondo sul livello attivo producendo una maschera/trasparenza pulita (supportando sia la segmentazione/raffinamento locale che l'integrazione con @imgly/background-removal con fallback automatico locale in caso di assenza rete/modello).
• Motore Content-Aware Fill (src/engine/contentAwareFill.ts): riempie e ricostruisce l'area selezionata (o la maschera attiva) campionando patch e colori circostanti tramite algoritmo locale di patch sampling / diffusione multi-passata sul canvas.
• Smart Objects: converte un livello raster o vettoriale in Smart Object (type: 'smart') preservando il buffer sorgente ad alta risoluzione, permettendo trasformazioni non distruttive ripetute, modifica/sostituzione del contenuto sorgente e rasterizzazione quando richiesto.
• Gestione / Simulazione Colore & CMYK (src/engine/colorManagement.ts): supporta profili/modalità di lavoro (sRGB, Display P3, CMYK Simulation), conversioni RGB <-> CMYK (incluso nel pannello Colore) e simulazione/anteprima soft-proof del profilo colore sul canvas e nell'esportazione.
5. LIVELLI, GRUPPI, MASCHERE, CARTELLE LOCALI E PHOTOSHOP BRIDGE
• Motore Multi-Livello (Offscreen Canvas): Ogni livello ha buffer <canvas> dedicato, id, name, type ('raster' | 'text' | 'shape' | 'frame' | 'smart'), groupId, artboardId, visible, locked, opacity, blendMode (tutti i principali metodi Photoshop), posizione, rotazione, filtri non distruttivi e maskCanvas opzionale (destination-in).
• Cartelle/Gruppi di Livelli & Artboard: Cartelle apribili/chiudibili con visibilità/opacità ereditate e drag & drop.
• Gestione Cartelle/File Locali (fileSystem.ts + FolderExplorerPanel.tsx): Apertura cartella tramite showDirectoryPicker() (con fallback <input type="file" webkitdirectory directory multiple />), elenco file immagine, .psd e .json, apertura come documento o livello e avvio azioni batch.
• Photoshop Bridge & Batch CLI (photoshopBridge.ts, PhotoshopExportModal.tsx, scripts/batch-process.mjs): Generatore di script ExtendScript .jsx per automazioni su Photoshop reale e script Node CLI per elaborare cartelle di immagini in locale.
• Import / Export: Documento iniziale 1280x720 px già pronto, Drag & Drop sulla tela, esportazione PNG/JPG/WebP/PSD e salvataggio/caricamento progetto .json completo.
6. SCORCIATOIE DA TASTIERA COMPLETE
Implementa in src/hooks/useKeyboardShortcuts.ts: V, M, L, W, B, N, E, J, S, R, O, G, I, P, K, T, U, C, Z, H, X (inverti colori), D (reset colori), [ / ] (dimensione pennello), Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z, Ctrl+T, Ctrl+A, Ctrl+D, Ctrl+Shift+I, Ctrl+C/X/V, Canc/Backspace, Spazio (Pan temporaneo).
7. GESTIONE ERRORI E CASI LIMITE
• Gestisci in modo elegante tramite notifiche toast non invasive i casi limite: tentativo di disegnare su un livello bloccato, nascosto, smart object o di testo (offrendo la rasterizzazione o un avviso chiaro), permessi su cartella negati o API non supportata, file .psd o immagine non valido, o fallback dei motori locali.
Procedi creando la struttura delle cartelle e scrivendo tutti i file in modo ordinato e completo fino al build finale funzionante.

Agisci come un Principal Frontend Engineer, Graphics Programmer (HTML5 Canvas 2D / WebGL / Image Processing), Desktop/Local Automation Architect e Senior UI/UX Designer specializzato in suite creative professionali.

Crea da zero un progetto multi-file completo, modulare, pulito e immediatamente avviabile chiamato **PhotoForge Studio Pro**, un editor grafico ispirato ad Adobe Photoshop con gestione avanzata di cartelle e file locali, batch/automazione locale, integrazione per Photoshop reale, supporto `.psd`, motori di rimozione sfondo, *Content-Aware Fill*, *Smart Objects* e simulazione colore CMYK/ICC, usando **React + TypeScript + Vite + Tailwind CSS**.

### REGOLE TASSATIVE DI ARCHITETTURA E CONSEGNA
- **VIETATO** mettere tutto in un unico file monolitico: dividi rigorosamente il codice in cartelle e file piccoli, modulari e con singola responsabilità (nessun file deve superare ~300-350 righe se possibile).
- **VIETATO** lasciare segnaposti, `TODO`, `// logica simile`, `// continua qui`, `// aggiungi qui la logica`, `// resto del codice`, `/* rest of CSS */` o funzioni incomplete: ogni file, strumento, filtro, gestione cartelle, automazione, motore e pannello deve essere implementato al 100% e funzionare fin da subito.
- **NON** limitarti a riassumere o tralasciare alcuna sezione: devi implementare **tutte le parti** descritte nei punti 1, 2, 3, 4, 5, 6 e 7.
- Al termine della creazione, esegui `npm install` e verifica che `npm run build` compili senza errori TypeScript o di bundler.

---

### 1. STRUTTURA DELLE CARTELLE E DEI FILE
Crea esattamente questa architettura modulare:

photoforge-studio/
├── package.json
├── tsconfig.json
├── vite.config.ts
├── index.html
├── scripts/
│   └── batch-process.mjs             # Script Node locale CLI per elaborazione cartelle/immagini/background/batch da terminale
└── src/
    ├── main.tsx
    ├── index.css                     # Tema dark Photoshop CC, scrollbar custom, cursori, animazioni marching ants
    ├── types/
    │   ├── document.ts               # Tipi per Document, Artboard, Layer, LayerGroup, SmartObjectData, Mask, Filters, Selection, TextData, PathData, ColorProfile
    │   ├── tools.ts                  # Tipi per ToolId, ToolSettings, BlendMode, HistoryEntry, CropRect, TransformBox, SliceRect
    │   └── workspace.ts              # Tipi per cartelle locali, file entry, batch job, export/PS bridge, toast
    ├── state/
    │   ├── useEditorStore.ts         # Store centrale per artboard, livelli, gruppi, smart object, maschere, tracciati, selezioni, zoom, tool, colori, profilo colore, history, cartelle locali
    │   └── historyManager.ts         # Gestione Undo/Redo (fino a 30 stati) con snapshot efficienti dei buffer canvas
    ├── engine/
    │   ├── canvasEngine.ts           # Pipeline di rendering multi-artboard/multi-livello con requestAnimationFrame e dirty flag
    │   ├── compositing.ts            # Compositing livelli, cartelle/gruppi, blend modes, frame/clipping e maschere (destination-in)
    │   ├── filters.ts                # Regolazioni live (Esposizione/Luminosità, Contrasto, Saturazione, Vividezza, Hue, Blur Gaussiano, Sharpen, Seppia, Scala di grigi, Inversione, Soglia, Vignettatura)
    │   ├── floodFill.ts              # Algoritmo flood fill veloce con tolleranza (per Secchiello, Bacchetta Magica e Gomma Magica)
    │   ├── geometry.ts               # Utility per curve di Bézier, ancoraggi penna, trasformazioni (x, y, w, h, rotazione), distanze/angoli, coordinate canvas/schermo
    │   ├── contentAwareFill.ts       # Motore Content-Aware Fill: campionamento patch circostanti / inpainting locale sull'area selezionata o mascherata
    │   ├── backgroundRemoval.ts      # Motore Rimozione Sfondo: segmentazione locale + supporto opzionale/fallback a @imgly/background-removal con raffinamento bordi/maschera
    │   └── colorManagement.ts        # Gestione/simulazione profili colore (sRGB, Display P3, simulazione CMYK / soft-proofing e conversione RGB <-> CMYK)
    ├── tools/
    │   ├── toolRegistry.ts           # Mappatura e dispatch eventi puntatore (pointerdown/move/up) verso lo strumento attivo
    │   ├── moveAndTransform.ts       # Sposta (V), Artboard (tavole da disegno) e Trasformazione Libera (Ctrl+T) con maniglie e rotazione
    │   ├── selectionTools.ts         # Selezione Rettangolare (M), Ellittica (Shift+M), Lazo (L), Lazo poligonale, Lazo magnetico, Selezione rapida, Bacchetta Magica (W) + marching ants
    │   ├── brushTools.ts             # Pennello (B), Matita (N), Pennello miscela, Pennello storia, Gomma (E), Gomma magica
    │   ├── retouchTools.ts           # Pennello correttivo / Cerotto (J), Timbro Clone (S), Sfoca locale (R), Scherma / Brucia / Spugna (O)
    │   ├── fillAndColorTools.ts      # Secchiello (G), Gradiente lineare/radiale (Shift+G), Contagocce (I), Righello di misurazione
    │   ├── vectorTools.ts            # Penna vettoriale Bézier (P) con ancoraggi/maniglie, Cornice/Frame (K), Testo vettoriale editabile (T), Forme (U)
    │   └── viewAndCropTools.ts       # Ritaglia documento (C) con regola dei terzi, Sezioni/Slice, Zoom (Z), Mano (H)
    ├── io/
    │   ├── projectIO.ts              # Salva/Carica progetto completo (.json con artboard, livelli, gruppi, smart object, maschere, tracciati e testi in base64)
    │   ├── psdIO.ts                  # Importazione ed esportazione file .PSD (con ag-psd o parser/builder dedicato, livelli, gruppi, maschere, opacità e blend mode)
    │   ├── imageIO.ts                # Importa immagine (file dialog o Drag & Drop) ed Esporta PNG/JPG/WebP con qualità + esportazione sezioni/slice
    │   ├── fileSystem.ts             # Gestione cartelle e file locali: File System Access API (showDirectoryPicker/open/save) + fallback webkitdirectory
    │   └── photoshopBridge.ts        # Generatore di script ExtendScript (.jsx) / preset per automazione e batch verso Photoshop reale
    ├── hooks/
    │   └── useKeyboardShortcuts.ts   # Tutte le scorciatoie da tastiera complete stile Photoshop
    └── components/
        ├── App.tsx                   # Layout fisso 100vw x 100vh + gestione toast di avviso
        ├── HeaderBar.tsx             # Menu File, Modifica, Immagine, Livello, Selezione, Tracciato, Filtro/Motori, Vista, Automazione/PS + nome progetto editabile
        ├── OptionsBar.tsx            # Barra dinamica sotto l'header che cambia in base allo strumento attivo
        ├── LeftToolbar.tsx           # Toolbar verticale con icone SVG (lucide-react), raggruppate con sub-tool menu, tooltip e shortcut
        ├── CanvasViewport.tsx        # Workspace con righelli px, scacchiera trasparenza, griglia opzionale, cursore pennello live e drag&drop
        ├── RightSidebar.tsx          # Pannelli laterali collassabili / tab
        ├── panels/
        │   ├── LayersPanel.tsx       # Livelli, Artboard, Cartelle/Gruppi, Smart Object (apri/aggiorna contenuto), miniature live, occhio, lucchetto, maschera, opacità, blend mode, drag & drop
        │   ├── AdjustmentsPanel.tsx  # Slider filtri/regolazioni non-distruttivi + azioni Rimozione Sfondo, Content-Aware Fill e Profilo Colore/CMYK
        │   ├── ColorPanel.tsx        # Selettore Foreground/Background sovrapposti, swap (X), reset (D), HSL/RGB/CMYK/HEX, Swatches
        │   ├── PathsPanel.tsx        # Elenco tracciati della Penna (P) con conversione tracciato -> selezione / riempimento / traccia
        │   ├── HistoryPanel.tsx      # Elenco cliccabile degli ultimi 30 stati per saltare nel tempo e scegliere sorgente Pennello storia
        │   └── FolderExplorerPanel.tsx # Esplora cartella locale selezionata, filtra immagini/.psd/progetti (.json), apri o inserisci come livello, azioni batch
        ├── modals/
        │   ├── NewDocumentModal.tsx  # Preset (1080p, 4K, Quadrato, A4), profilo colore (sRGB, Display P3, Simulazione CMYK) e dimensioni custom / Artboard
        │   ├── ExportModal.tsx       # Scelta formato (PNG/JPG/WebP/PSD), qualità, profilo colore, scala/dimensioni e esportazione sezioni/slice
        │   └── PhotoshopExportModal.tsx # Genera e scarica script/pacchetto di automazione (.jsx) per Photoshop reale
        └── StatusBar.tsx             # Dimensioni doc, zoom dropdown, coordinate mouse live, misure righello, profilo colore attivo, numero livelli, strumento attivo
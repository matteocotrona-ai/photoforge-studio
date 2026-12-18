# PhotoForge Studio Pro

Editor di immagini nel browser in stile Photoshop (tema scuro): livelli, maschere, pennelli, selezioni, testo, forme, tracciati, regolazioni, rimozione dello sfondo ed esportazione in PNG, JPG, WebP e PSD.

## Usarlo subito, senza installare niente

| Dove | Link | Cosa offre |
|------|------|------------|
| **Sito (consigliato)** | https://matteocotrona-ai.github.io/photoforge-studio/ | Tutte le funzioni, anche sfondo con AI e download normali. Si installa come app su iPhone, iPad, Android e computer. |
| Pagina su claude.ai | https://claude.ai/artifact/SemzFGkNnH58GZCG3mfZeh | Serve l'accesso a claude.ai. Ogni salvataggio chiede conferma, lo sfondo si rimuove senza AI e lo script .jsx si copia invece di scaricarlo. |

Il sito si aggiorna da solo a ogni modifica del ramo `main`.

### Metterlo su iPhone come app

1. Apri il link del sito in **Safari**.
2. Tocca **Condividi** (il quadrato con la freccia in su).
3. Scegli **Aggiungi alla schermata Home**, poi **Aggiungi**.

L'icona **PhotoForge** apre l'editor a schermo intero. Dopo la prima apertura funziona anche senza rete; solo la rimozione dello sfondo con AI ha bisogno della connessione la prima volta che scarica il modello.

Sulla tela: un dito disegna, due dita spostano la vista e pizzicando si cambia lo zoom. In verticale i pannelli partono compressi in icone: tocca un'icona per aprirli. In orizzontale c'è più spazio.

Su iPhone Safari chiede dove salvare i file esportati (di solito nell'app File, cartella Download). Safari su iPhone non lascia aprire cartelle intere: per le foto usa **File > Apri**, che apre anche la libreria Foto.

## Sul computer, per sviluppare

Serve Node.js 20 o successivo.

```bash
npm install
npm run dev        # editor su http://localhost:5173
npm test           # test
npm run build      # versione pronta da pubblicare in dist/
npm run test:e2e   # prova completa nel browser
```

### Elaborazione di una cartella (riga di comando)

```bash
npm run batch -- --input ./foto --output ./web --format webp --quality 80 --resize 1600
```

`npm run batch -- --help` elenca tutte le opzioni.

# MOFICS

Sito statico in italiano (`index.html`) e inglese (`en.html`), con stili e
animazioni condivisi. Le sei sezioni scorrono orizzontalmente con GSAP;
con la preferenza «riduci movimento» sono disposte verticalmente.
Lo sfondo ASCII si avvia automaticamente senza audio in entrambe le modalità.

## Avvio locale

Servire la cartella con un server HTTP per caricare correttamente il video e
leggerne i pixel nel canvas:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Aprire `http://127.0.0.1:8000/` oppure usare Live Server da VS Code.

## File principali

- `index.html`, `en.html`: contenuti e collegamenti IT / EN.
- `css/style.css`: layout, font e stili condivisi.
- `sketch.js`: video ASCII, griglia adattiva e gestione della riproduzione.
- `gsap.js`: scorrimento, glitch e navigazione da tastiera.
- `assets/`: video e font locali (WOFF2, con TTF come riserva).

GSAP è incluso localmente; il video ASCII usa solo API native del browser.
Non è necessario un build.

## Verifiche

Con Node.js, senza installare dipendenze:

```bash
node --check sketch.js
node --check gsap.js
node tests/check.cjs
```

I test verificano risorse, corrispondenza delle pagine, configurazione dello
scroll, focus da tastiera e logica ASCII con browser e video simulati.
Non sostituiscono una prova visiva su desktop e mobile.

Per una verifica manuale: visitare entrambe le lingue, scorrere tutte le sezioni,
raggiungere i contatti con Tab, ridimensionare la finestra e provare la preferenza
«riduci movimento». Controllare anche pausa e ripresa tornando alla prima sezione.

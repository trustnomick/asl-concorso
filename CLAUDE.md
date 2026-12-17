# Quiz Concorso ASL – note per Claude

PWA statica (HTML/CSS/JS, nessuna build) pubblicata con GitHub Pages dal branch `main`, cartella root.
Si installa su iPhone da Safari con "Aggiungi a Home". Tutti i dati sono locali.

## File
- `index.html`, `app.js`, `style.css`: app (viste: home, teoria, norme, studio, simulazione, statistiche).
- `sw.js`: service worker cache-first. **Aumentare `CACHE` (aslquiz-vN) a ogni modifica**, altrimenti l'iPhone resta sulla versione vecchia.
- `data/questions.json`: quesiti `{id, t, q, a[4], c, e}`. Gli `id` non vanno mai riutilizzati (i progressi sono legati agli id).
- `data/theory.json`: capitoli di teoria (mini-markup: `- ` elenchi, `**grassetto**`).
- `data/norme/index.json` + `data/norme/<id>.json`: testi delle norme per la sezione «Norme» (`art: [{n, r, cap, x}]`).
- `tools/scarica_norme.py`: scarica il testo vigente da Normattiva (export Akoma Ntoso) e rigenera `data/norme/`.

## Compito in sospeso: popolare la sezione «Norme»
La sezione è pronta ma resta nascosta finché non esiste `data/norme/index.json`.
1. Serve accesso di rete a `www.normattiva.it` (dominio consentito nelle impostazioni Capabilities di claude.ai).
2. `python3 tools/scarica_norme.py` dalla root del repo. Se il parser non trova articoli, ispezionare un XML scaricato
   (es. L. 241/1990) e correggere `parse_akn`. Controllare a campione: L. 241 art. 21-octies, Costituzione art. 97, D.Lgs. 165 art. 55-bis.
3. Aumentare `CACHE` in `sw.js`, provare l'app (server locale + browser headless), poi commit e push su `main`.

Norme richieste dall'utente: Costituzione, L. 241/1990, D.Lgs. 165/2001, D.P.R. 445/2000, L. 833/1978, D.Lgs. 502/1992.
Lingua dell'utente: italiano.

# Quiz Concorso ASL – PWA

App web installabile su iPhone, senza App Store e senza account Apple Developer.
Tutto è locale: i quesiti stanno in `data/questions.json`, i progressi nel telefono.

## 1. Pubblicare (gratis, 5 minuti)
Serve solo un indirizzo https. Scegli una strada:

- **Netlify Drop**: vai su app.netlify.com/drop, trascina la cartella `asl-quiz` (decompressa). Ottieni un link.
- **GitHub Pages**: crea un repository, carica tutti i file, poi Settings → Pages → branch `main`.
- **Cloudflare Pages / Vercel**: stesso principio, "deploy di una cartella statica".

## 2. Installare sull'iPhone
1. Apri il link **in Safari**.
2. Tocca Condividi ⬆︎ → **Aggiungi a Home**.
3. Apri l'app dall'icona la prima volta con la rete attiva: da lì in poi funziona anche offline.

## 3. Cosa fa
- **Teoria**: 14 capitoli (bando, Costituzione, L. 241/1990, atto e tutela, documentazione e CAD, contratti pubblici, pubblico impiego, anticorruzione e trasparenza, privacy, SSN, organizzazione delle aziende, LEA e territorio, diritti del paziente, logica), con ricerca, riepilogo "Da ricordare" e collegamento ai quiz della materia. Il testo sta in `data/theory.json`.
- **Ripasso di oggi**: ripetizione spaziata (scatole 1, 3, 7, 21, 60 giorni) + 10 quesiti nuovi al giorno.
- **Studia per materia**: risposta e spiegazione subito dopo ogni quesito.
- **Simulazione d'esame**: timer, segnalibro, elenco quesiti, punteggio in cinquantesimi, sufficienza a 35/50 (come da bando). La penalità per errore è impostabile, perché il bando non la indica.
- **Ripassa gli errori**, **statistiche**, **backup/ripristino** dei progressi in un file.

## 4. Sostituire / ampliare i quesiti
Modifica `data/questions.json`. Formato di ogni quesito:

```json
{ "id": "q051", "t": "amm", "q": "Testo della domanda?",
  "a": ["opzione 1", "opzione 2", "opzione 3", "opzione 4"],
  "c": 0, "e": "Spiegazione mostrata dopo la risposta." }
```
- `id` univoco e **mai riutilizzato** (i progressi sono legati all'id).
- `t` è una delle chiavi in `topics` (si possono aggiungere materie).
- `c` è la posizione (da 0) della risposta corretta; le opzioni vengono mescolate a ogni visualizzazione.
- Dopo ogni modifica cambia `CACHE = 'aslquiz-v1'` in `sw.js` (v2, v3…), così il telefono scarica la nuova versione.

## 5. Attenzione ai contenuti
I 250 quesiti e la teoria inclusi sono materiale di studio scritti sulle materie del bando da verificare su fonti ufficiali
(Normattiva, bando, eventuale banca dati ufficiale) prima di essere usati per studiare.
Le norme cambiano: controlla sempre la versione vigente.

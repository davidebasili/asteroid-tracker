# ☄️ NEO Tracker — asteroidi vicini alla Terra

Dashboard web che mostra **in tempo reale** tutti gli asteroidi che passano vicino alla Terra nei prossimi 7 giorni, usando l'API pubblica **NASA NeoWs** (Near Earth Object Web Service).

Per ogni oggetto: **dimensione stimata, velocità, distanza minima di passaggio** e se la NASA lo classifica come **potenzialmente pericoloso** (PHA).

🔗 **Demo live:** https://davidebasili.github.io/asteroid-tracker/

![Screenshot della dashboard](docs/screenshot.png)

## Funzionalità

- **Dati live** dall'endpoint `feed` di NeoWs, settimana corrente o qualsiasi altra (navigazione ← / →, date picker)
- **5 indicatori chiave**: numero di asteroidi, quanti sono pericolosi, passaggio più vicino, il più grande, il più veloce
- **Grafico interattivo** (SVG scritto a mano, nessuna libreria): data del passaggio vs distanza in *distanze lunari* su scala logaritmica, dimensione del punto = diametro, riferimento dell'orbita della Luna, tooltip al passaggio del mouse, click per aprire la scheda JPL
- **Tabella completa** ordinabile per ogni colonna, ricerca per nome e filtro "solo pericolosi"
- Badge per gli oggetti monitorati dal sistema **Sentry** della NASA (rischio d'impatto)
- **Cache** in `localStorage` (1 ora) per rispettare i limiti di richieste dell'API
- Gestione errori (limite 429, chiave non valida, rete) con messaggi chiari
- Chiave API personale configurabile dall'interfaccia, salvata solo nel browser
- Responsive (mobile → desktop), navigabile da tastiera, palette verificata per daltonismo

## Stack

| | |
|---|---|
| Frontend | HTML5, CSS3 (custom properties, grid), JavaScript ES2020 vanilla |
| Dati | [NASA NeoWs API](https://api.nasa.gov) — REST/JSON |
| Grafico | SVG generato via DOM API, scala logaritmica, nessuna dipendenza |
| Hosting | GitHub Pages (sito statico, zero build) |

Nessun framework e nessun passaggio di build: tre file (`index.html`, `style.css`, `app.js`).

## Cosa dimostra

- Consumo di una **API REST** reale, parsing e normalizzazione di **JSON annidato**
- Gestione di stato, filtri e ordinamento lato client senza framework
- **Data visualization** da zero (scale, assi, hit-target, tooltip)
- Attenzione a UX, accessibilità e limiti di rate dell'API

## Avvio in locale

```bash
git clone https://github.com/davidebasili/asteroid-tracker.git
cd asteroid-tracker
python3 -m http.server 8000   # oppure: npx serve
# apri http://localhost:8000
```

### Chiave API

Funziona subito con la `DEMO_KEY` pubblica della NASA (circa 30 richieste/ora per IP). Per un uso più intenso ottieni una chiave gratuita in un minuto su [api.nasa.gov](https://api.nasa.gov) e incollala nel pannello **🔑 api key** della pagina: resta solo nel `localStorage` del tuo browser, non viene mai salvata nel repository.

## Come funziona

1. `fetchWeek()` chiama `GET /neo/rest/v1/feed?start_date=…&end_date=…` (massimo 7 giorni per richiesta)
2. `normalize()` appiattisce la risposta (raggruppata per giorno) in una riga per passaggio: diametro medio, velocità km/s, distanza in km e in LD
3. `renderStats()`, `renderChart()` e `renderTable()` disegnano la dashboard; filtri e ordinamento ricalcolano solo grafico e tabella

**LD** = distanza lunare, ~384.400 km. Un asteroide è "potenzialmente pericoloso" quando supera ~140 m di diametro e la sua orbita si avvicina a meno di 0,05 UA (~19,5 LD) da quella terrestre: non significa che colpirà la Terra.

## Autore

**Davide Basili** — sviluppatore full-stack (frontend, backend e infrastruttura) · [davidebasili.github.io](https://davidebasili.github.io)

Dati forniti da NASA / JPL CNEOS. Progetto non affiliato alla NASA.

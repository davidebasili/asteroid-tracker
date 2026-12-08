# ☄️ NEO Tracker — asteroidi vicini alla Terra in 3D

Mappa 3D e dashboard web che mostrano **in tempo reale** tutti gli asteroidi che passano vicino alla Terra nei prossimi 7 giorni, usando l'API pubblica **NASA NeoWs** (Near Earth Object Web Service).

Per ogni oggetto: **dimensione stimata, velocità, distanza minima di passaggio** e se la NASA lo classifica come **potenzialmente pericoloso** (PHA).

🔗 **Demo live:** https://davidebasili.github.io/asteroid-tracker/

![Mappa 3D degli asteroidi](docs/screenshot.jpg)

## Funzionalità

- **Mappa 3D interattiva** (three.js): la Terra al centro, l'orbita della Luna e ogni asteroide della settimana disposto come su un orologio. Angolo = giorno del passaggio, distanza dal centro = distanza minima (scala logaritmica), grandezza = diametro, scia = velocità, alone rosso pulsante = potenzialmente pericoloso. Si ruota col mouse/touch, si clicca un asteroide per i dettagli
- **Traiettoria e rischio** per l'asteroide selezionato (endpoint `neo/{id}`): orbita attorno al Sole disegnata dagli elementi orbitali JPL con le posizioni di oggi di Terra e asteroide (equazione di Keplero), famiglia orbitale, periodo, perielio/afelio, inclinazione, eccentricità, precisione dell'orbita
- **Perché è (o non è) pericoloso**: verifica dei due criteri NASA sui dati reali (MOID ≤ 0,05 UA e H ≤ 22), passaggi ravvicinati 1900–2200 su una timeline e stima ipotetica dell'energia d'impatto
- **Pannello dettagli** per l'asteroide selezionato, con confronti concreti ("grande come la Torre di Pisa", "Roma–Milano in 30 secondi")
- **Legenda completa e glossario**: come leggere la mappa, cos'è una distanza lunare, perché il diametro è un intervallo, cosa vuol dire "potenzialmente pericoloso" e cos'è Sentry
- **Scala delle dimensioni** con oggetti reali (auto, autobus, campo da calcio, Torre Eiffel…) e gli asteroidi della settimana
- **Dati live** dall'endpoint `feed` di NeoWs: settimana corrente o qualsiasi altra (← / →, date picker)
- **5 indicatori chiave**, **vista 2D** (data vs distanza) e **tabella** ordinabile con ricerca e filtro "solo pericolosi"; cliccando una riga si evidenzia l'asteroide in 3D
- **Cache** in `localStorage` (1 ora) per rispettare i limiti dell'API, gestione errori chiara
- Responsive, navigabile da tastiera, rispetta `prefers-reduced-motion`, palette verificata per daltonismo

![Orbita e rischio](docs/screenshot-orbit.jpg)

![Legenda e indicatori](docs/screenshot-legend.jpg)

## Stack

| | |
|---|---|
| Frontend | HTML5, CSS3, JavaScript ES modules vanilla |
| 3D | [three.js](https://threejs.org) r170 (vendorizzato in `vendor/`), shader GLSL procedurali per Terra e atmosfera |
| Dati | [NASA NeoWs API](https://api.nasa.gov) — REST/JSON |
| Grafico 2D | SVG generato via DOM API, nessuna libreria |
| Hosting | GitHub Pages (sito statico, zero build) |

## Sicurezza e privacy

- **Content Security Policy** restrittiva: script, stili e font solo dal sito stesso; le uniche chiamate di rete consentite sono verso `api.nasa.gov`
- I dati ricevuti dall'API vengono sempre **escapati** prima di entrare nel DOM e i link esterni sono validati (`https://` soltanto), con `rel="noopener noreferrer"`
- **Nessun cookie, nessun tracker, nessun servizio di terze parti**: font (Space Grotesk / Space Mono, licenza OFL) e three.js sono ospitati nel repository, quindi l'IP dei visitatori non viene inviato a Google o a CDN esterne (GDPR)
- HTTPS fornito da GitHub Pages; nessun dato personale raccolto

## Cosa dimostra

- Consumo di una **API REST** reale, parsing e normalizzazione di **JSON annidato**
- **Grafica 3D in tempo reale** nel browser: scena, luci, geometrie procedurali, shader, raycasting per il picking, overlay HTML proiettati
- **Data visualization**: codifiche visive ragionate (scala log, dimensione, colore + forma), legenda e accessibilità
- Gestione di stato, filtri e ordinamento senza framework, attenzione a sicurezza e performance (render in pausa fuori schermo)

## Avvio in locale

```bash
git clone https://github.com/davidebasili/asteroid-tracker.git
cd asteroid-tracker
python3 -m http.server 8000   # oppure: npx serve
# apri http://localhost:8000
```

> Serve un server locale perché il sito usa i moduli ES (non funziona aprendo `index.html` con doppio clic).

### Chiave API

La chiave è nella costante `API_KEY` in `app.js` (chiave gratuita di [api.nasa.gov](https://api.nasa.gov), 1000 richieste/ora, più la cache di 1 ora). Se viene limitata, il sito ripiega automaticamente sulla `DEMO_KEY` pubblica. Per un fork, sostituiscila con la tua. Una chiave NASA è pensata per l'uso lato client e dà accesso solo a dati pubblici.

## Come funziona

1. `fetchWeek()` chiama `GET /neo/rest/v1/feed?start_date=…&end_date=…` (massimo 7 giorni per richiesta)
2. `normalize()` appiattisce la risposta (raggruppata per giorno) in una riga per passaggio: diametro medio, velocità km/s, distanza in km e in LD
3. `scene.js` posiziona ogni asteroide: angolo = istante del passaggio nella settimana, raggio = `1,6 + 3,2·log10(1 + 4·LD)`, scala ∝ √diametro, scia ∝ velocità
4. `renderStats()`, `renderChart()`, `renderTable()` e il pannello dettagli completano la dashboard; filtri e selezione sono sincronizzati tra 3D, grafico e tabella

**LD** = distanza lunare, ~384.400 km. Un asteroide è "potenzialmente pericoloso" quando supera ~140 m di diametro e la sua orbita si avvicina a meno di 0,05 UA (~19,5 LD) da quella terrestre: non significa che colpirà la Terra.

## Autore

**Davide Basili** — sviluppatore full-stack (frontend, backend e infrastruttura) · [davidebasili.github.io](https://davidebasili.github.io)

Dati forniti da NASA / JPL CNEOS. Progetto non affiliato alla NASA.

# NEO Tracker

Una mappa 3D degli asteroidi che passano vicino alla Terra nei prossimi 7 giorni, con i dati in tempo reale dell'API NeoWs della NASA.

Demo: https://davidebasili.github.io/asteroid-tracker/

![Mappa 3D degli asteroidi](docs/screenshot.jpg)

## Cosa fa

La pagina scarica i passaggi ravvicinati della settimana e li mostra in tre modi: una scena 3D, un grafico 2D e una tabella.

Nella scena 3D la Terra è al centro e gli asteroidi sono disposti come su un orologio: l'angolo indica il giorno del passaggio, la distanza dal centro quanto passano vicino (in scala logaritmica, così si vedono sia quelli vicini sia quelli lontani). La grandezza della roccia dipende dal diametro e la scia dalla velocità. Quelli che la NASA classifica come potenzialmente pericolosi sono in rosso.

Cliccando un asteroide si apre un pannello con distanza, diametro e velocità, e più sotto la sezione "Traiettoria e rischio":

- l'orbita attorno al Sole calcolata dagli elementi orbitali del JPL, con la posizione di oggi della Terra e dell'asteroide
- i due criteri che la NASA usa per dire se un asteroide è pericoloso (distanza minima tra le orbite e magnitudine assoluta), controllati sui suoi dati
- famiglia orbitale, periodo, perielio, afelio, inclinazione, eccentricità
- i passaggi vicino alla Terra dal 1900 al 2200
- una stima ipotetica dell'energia in caso di impatto

C'è anche una legenda con glossario, per chi non ha mai sentito parlare di distanze lunari o di MOID, e una scala che confronta le dimensioni degli asteroidi con oggetti conosciuti.

![Orbita e rischio](docs/screenshot-orbit.jpg)

## Tecnologie

- HTML, CSS e JavaScript senza framework né build
- three.js per la scena 3D, con shader scritti a mano per la Terra e l'atmosfera
- SVG generato da JavaScript per i grafici 2D e il diagramma dell'orbita
- NASA NeoWs (endpoint `feed` per la settimana e `neo/{id}` per i dettagli di un asteroide)
- GitHub Pages per l'hosting

Le risposte dell'API vengono salvate in `localStorage` per un'ora (un giorno per i dettagli orbitali), così da non sprecare richieste.

## Sicurezza e privacy

Il sito non usa cookie né tracker. Font e three.js sono inclusi nel repository invece di essere caricati da Google Fonts o da una CDN, quindi l'indirizzo IP di chi visita non viene inviato a terzi. Una Content Security Policy limita script, stili e font al sito stesso e permette chiamate di rete solo verso `api.nasa.gov`. I testi che arrivano dall'API vengono sempre escapati prima di finire nella pagina.

## Avvio in locale

```bash
git clone https://github.com/davidebasili/asteroid-tracker.git
cd asteroid-tracker
python3 -m http.server 8000
```

Poi apri http://localhost:8000. Serve un server perché la pagina usa i moduli ES, quindi aprire `index.html` con un doppio clic non basta.

La chiave API è nella costante `API_KEY` in `app.js`. Se viene limitata, il sito passa alla `DEMO_KEY` pubblica della NASA. Se fai un fork, metti la tua (si richiede gratis su api.nasa.gov).

## Struttura

- `app.js`: caricamento dati, indicatori, grafico 2D, tabella, filtri
- `scene.js`: scena 3D
- `orbit.js`: sezione traiettoria e rischio (meccanica orbitale, criteri di pericolosità, passaggi)
- `style.css`, `index.html`
- `vendor/`: three.js e OrbitControls
- `fonts/`: Space Grotesk e Space Mono (licenza OFL)

## Autore

Davide Basili, sviluppatore full-stack. Portfolio: https://davidebasili.github.io

Dati forniti da NASA e JPL CNEOS. Il progetto non è affiliato alla NASA.

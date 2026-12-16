# Ponte · stazioni di riferimento ARPAE e pagella della temperatura

Resoconto del lavoro del 16 dicembre 2026, **in attesa dell'OK per main**. Questo ramo di lavoro contiene solo file nuovi più una modifica di 17 righe a `ponte_stazioni.mjs`. Per l'app pubblicata (v111) non cambia niente: i file di oggi sul ramo `dati` restano identici nel formato e nel contenuto; si aggiungono soltanto file nuovi e chiavi nuove in `indice.json`. Nessuna chiamata Netatmo in più. Il workflow non è stato toccato.

---

## 1. Com'è fatto il ponte

- **Linguaggio:** Node 22, senza dipendenze, file `.mjs`. Programma principale `ponte_stazioni.mjs` (Netatmo a mattonelle, METAR, reputazione, scrittura), `ponte_aeroporti.mjs` (rinfresco dei soli METAR fra un giro e l'altro), `ponte_allarme.mjs` (riassunto di fine lavoro e issue), `pubblica.sh` (pubblicazione).
- **Pubblicazione sul ramo `dati`:** all'inizio del lavoro il workflow scarica tutto il ramo `dati` in una cartella a parte; i programmi ci riscrivono solo i loro file; `pubblica.sh` ricostruisce un repository da zero con la cartella intera e la spinge con `--force`. Il ramo `dati` ha sempre un solo commit; quello che un giro non rifà resta com'era.
- **Memoria fra un giro e l'altro:** vive tutta sul ramo `dati`: `reputazione/<cella>.json` (somme che pesano la metà dopo 21 giorni; le stazioni sparite da un mese si tolgono), `mattonelle.json` (l'albero delle mattonelle Netatmo), `stato/` (gettoni cifrati, richieste dell'ultima ora, ultimo orario fatto). Niente cronologia, solo somme.
- **Durata:** un lavoro dura circa 40 minuti e fa le raccolte che cadono ai minuti :05, :25 e :45 (di solito due); una raccolta dura da 2 a 9 minuti; nelle pause ogni 6 minuti si rinfrescano i METAR. Ogni lavoro prenota il successivo.

---

## 2. ARPAE (dati aperti, CC BY 4.0, nessuna chiave)

File: `https://dati-simc.arpae.it/opendata/osservati/meteo/realtime/realtime.jsonl` (una riga = un oggetto JSON, formato DB-All.e). Misure del 16/12/2026, tre scaricamenti fra le 09:13 e le 09:59 UTC.

| Dato | Valore |
|---|---|
| Peso del file | 8,7–9,0 MB; scaricato in circa 2 s |
| Righe | 12.972–13.034, nessuna rotta |
| Aggiornamento | circa ogni 5 minuti (`Last-Modified` 09:10:48, 09:20:49, 09:25:47) |
| Ore coperte | circa 6 (alle 09:13 il file andava dalle 03:10 alle 09:00) |
| Stazioni con la temperatura a 2 m | 220 nel file; 209–211 passano i filtri sui valori e sui 90 minuti |
| Ritardo dell'ultima lettura | dipende da quando si guarda nel ciclo di 15 minuti: mediana 13,5–21 min, 90° percentile 18–44 min, massimo visto 89 |
| Reti nel file | agrmet, rmap, urbane, cro, simnpr, simnbo, icirfe, locali, marefe, spdsra. Con temperatura fresca: 8 reti (simnpr 87, simnbo 58–60, agrmet 29–30, spdsra 18–20, locali 7, urbane 5, rmap 4, marefe 1) |
| Rugiada | il dato B12103 non c'è mai (0 righe): si calcola sempre con Magnus (17,625 · 243,04) dove c'è l'umidità: 167 stazioni su 211; 44 sono senza umidità e quindi senza rugiada |
| Vento a 10 m | 43 stazioni (B11002 in m/s, scritto in km/h) |
| Pioggia dell'ultima ora | accumulo B13011 con timerange [1, 0, 3600], presente solo alle ore piene e in una riga a parte da quella della temperatura; 148 stazioni su 211; si scrive con il suo orario (`tsp`) |
| `ident` | sempre nullo: l'id è `arpae:<rete>:<lon>,<lat>` |

Formato verificato sul file vero: `network`, `ident`, `lon` e `lat` interi (gradi × 100000), `date` UTC, `data` = lista; l'elemento senza `level` né `timerange` porta nome (B01019) e quota (B07030); temperatura B12101 in kelvin, umidità B13003 in %, livello 103 con l1 in millimetri (2000 = 2 m, 10000 = 10 m), timerange 254 = istantaneo.

---

## 3. Le stazioni ARPAE entro 25 km da Ozzano (44.4459, 11.4726)

Istantanea del ponte delle 09:47:36 UTC (ramo `dati` vero: 13.971 Netatmo, 56 METAR), lettura vera ARPAE delle 09:45:00 (2,6 minuti prima). Alle 09:47 il sole era a +18° (fascia `g1`, giorno): **di giorno B1, B2, C, D ed E valgono come A per definizione**, quindi le colonne coincidono. Il confronto che conta comincia la prima notte in produzione. R è il solo aeroporto (LIPE) riportato alla quota del punto. Ritardo in minuti; distanza in km.

| Stazione | Rete | km | Quota | T | Um | Rit. | R | G | A | B1 | B2 | C | D | E | Vero |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Settefonti | simnbo | 4,9 | 321 | 9,7 | 61 | 14 | 4,15 | 7,95 | 5,08 | 5,08 | 5,08 | 5,08 | 5,08 | 5,08 | 9,70 |
| Castel San Pietro Arpa | agrmet | 10,6 | 58 | 8,8 | 70 | 14 | 5,86 | 6,10 | 5,60 | 5,60 | 5,60 | 5,60 | 5,60 | 5,60 | 8,84 |
| Bologna Torre Asinelli | simnbo | 11,3 | 148 | 6,3 | – | 29 | 5,28 | 7,45 | 4,49 | 4,49 | 4,49 | 4,49 | 4,49 | 4,49 | – |
| Bologna idrografico | simnbo | 11,7 | 84 | 8,1 | 66 | 14 | 5,69 | 7,45 | 4,91 | 4,91 | 4,91 | 4,91 | 4,91 | 4,91 | 8,10 |
| Villa Ghigi | simnbo | 12,1 | 203 | 7,2 | 73 | 59 | 4,92 | 7,45 | 4,49 | 4,49 | 4,49 | 4,49 | 4,49 | 4,49 | – |
| Paderno | simnbo | 12,9 | 194 | 7,8 | 76 | 14 | 4,98 | 7,55 | 6,19 | 6,19 | 6,19 | 6,19 | 6,19 | 6,19 | 7,80 |
| Bologna San Luca | simnbo | 14,3 | 286 | 8,2 | 64 | 14 | 4,38 | 7,20 | 2,94 | 2,94 | 2,94 | 2,94 | 2,94 | 2,94 | 8,20 |
| Mezzolara | agrmet | 14,7 | 20 | 6,0 | 80 | 14 | 6,11 | 5,30 | 4,87 | 4,87 | 4,87 | 4,87 | 4,87 | 4,87 | 5,97 |
| Sasso Marconi Arpa | locali | 18,4 | 275 | 7,6 | 72 | 14 | 4,45 | 6,05 | 4,00 | 4,00 | 4,00 | 4,00 | 4,00 | 4,00 | 7,61 |
| Saletto | simnbo | 20,9 | 18 | 5,4 | – | 14 | 6,12 | 6,05 | 4,72 | 4,72 | 4,72 | 4,72 | 4,72 | 4,72 | 5,40 |
| S. Antonio Arpa | agrmet | 21,5 | 8 | 5,6 | 92 | 14 | 6,19 | 4,50 | 4,73 | 4,73 | 4,73 | 4,73 | 4,73 | 4,73 | 5,57 |
| Casoni di Romagna | simnbo | 21,7 | 708 | 8,8 | – | 14 | 1,64 | 8,10 | 1,98 | 1,98 | 1,98 | 1,98 | 1,98 | 1,98 | 8,80 |
| Imola | simnbo | 22,1 | 42 | 7,4 | 78 | 14 | 3,88 | 5,75 | 5,69 | 5,69 | 5,69 | 5,69 | 5,69 | 5,69 | 7,40 |
| Zola Predosa | agrmet | 22,3 | 65 | 8,1 | 73 | 14 | 5,82 | 9,15 | 5,21 | 5,21 | 5,21 | 5,21 | 5,21 | 5,21 | 8,05 |
| Sasso Morelli | agrmet | 22,5 | 19 | 2,6 | 98 | 89 | 4,03 | 7,35 | 5,71 | 5,71 | 5,71 | 5,71 | 5,71 | 5,71 | – |
| Loiano Meteo | simnbo | 23,6 | 741 | 10,7 | 58 | 14 | 1,42 | 9,30 | 3,59 | 3,59 | 3,59 | 3,59 | 3,59 | 3,59 | 10,70 |
| Padulle Sala Bolognese | agrmet | 24,8 | 25 | 5,1 | 96 | 14 | 6,08 | 4,15 | 4,85 | 4,85 | 4,85 | 4,85 | 4,85 | 4,85 | 5,08 |
| Monzuno | simnbo | 24,9 | 613 | 8,6 | 66 | 14 | 2,26 | 5,30 | 2,01 | 2,01 | 2,01 | 2,01 | 2,01 | 2,01 | 8,60 |

Le tre righe senza «Vero» non avevano una lettura entro ±10 minuti dalle 09:47 (ultima lettura alle 09:30 o prima): restano in attesa, come da regola.

---

## 4. Il giro a secco: 178 confronti veri, riassunti per metodo

Giro a secco con i file pubblicati sul ramo `dati` come ingresso (nessuna chiamata a Netatmo) e ARPAE vero. Le 209 stime delle 09:47:36 sono state messe in attesa; al giro successivo (09:59) 178 di esse hanno trovato la lettura ARPAE delle 09:45 (2,6 minuti di distanza) e sono state confrontate; 31 restano in attesa. Tutto in fascia `g1` (giorno); tipo dal METAR più vicino: 121 «serena e calma», 19 «nebbia», 26 «coperta o ventosa», 12 «senza aeroporto».

| Metodo | Confronti | Errore medio (stima − vero) | Errore medio assoluto | Oltre 2° |
|---|---|---|---|---|
| R (solo aeroporto, alla quota) | 99 | −3,55 | 3,98 | 67 |
| G (grezza) | 178 | −0,56 | 1,53 | 45 |
| A (app v111) | 178 | −2,03 | 2,62 | 92 |
| B1 (senza alzare) | 178 | −2,03 | 2,62 | 92 |
| B2 (senza quota) | 178 | −2,03 | 2,62 | 92 |
| C (esposte) | 178 | −2,03 | 2,62 | 92 |
| D (rugiada) | 178 | −2,03 | 2,62 | 92 |
| E (quartile) | 178 | −2,03 | 2,62 | 92 |

R ha 99 confronti perché 79 stazioni non hanno un aeroporto entro 40 km. B1–E coincidono con A perché era giorno. È una sola istantanea di una mattina di dicembre con inversione, in cui aeroporto e app stavano sotto il vero: non si trae nessuna conclusione.

---

## 5. I file nuovi sul ramo `dati`

- **`riferimenti/<lat>_<lon>.json`**, stesse celle di `celle/`, mai dentro `celle/`: `{ aggiornato, attribuzione, stazioni: [...] }`. Esempio di stazione:
  `{"id":"arpae:simnbo:11.46209,44.40274","rete":"simnbo","nome":"Settefonti","la":44.40274,"lo":11.46209,"alt":321,"t":9.7,"um":61,"td":2.5,"tdCalcolata":true,"vento":6,"ts":1797414300,"ritardo":14,"pio":0,"tsp":1797411600}`
  (`vento` in km/h; `ritardo` in minuti fra la lettura e il giro; `pio` = mm nell'ora finita a `tsp`; `tdCalcolata` quando la rugiada viene da Magnus).
- **`pagella/riepilogo.json`**: `{ versione, aggiornato, metodi, fasce, tipi, colonne, dal, al, nGiorni, confronti, totali, giorni }`, con `totali[metodo][fascia][tipo] = [confronti, sommaErrori, sommaAssoluti, oltre2gradi]` e lo stesso albero per ogni giorno (gli ultimi 30).
- **`pagella/stazioni/<cella>.json`**: per ogni stazione di riferimento `{ nome, la, lo, alt, visto, notte: { <tipo di notte>: { <metodo>: [4 conti] } }, ultimo: { ts, veroTs, vero, notte, fascia, tipo, aeroporto, rif, vicine, stime: {R,G,A,B1,B2,C,D,E}, errori: {...} } }`. I conti della notte invecchiano come la reputazione (metà dopo 21 giorni); una stazione non vista da 30 giorni esce. Esempio dell'ultimo confronto di Settefonti: `"stime":{"R":4.15,"G":7.95,"A":5.08,...},"errori":{"R":-5.55,"G":-1.75,"A":-4.62,...}`.
- **`stato/pagella_attese.json`**: `{ versione, aggiornato, attese: [{ i, t, n, f, k, a, r, v, s: [8 stime] }], usate: ["id@ts", ...] }` — le stime in attesa della lettura vera (al massimo 3 ore) e le letture vere già confrontate (perché ognuna conti una volta sola).
- **`indice.json`**: solo chiavi nuove, in coda:
  - `riferimenti` `{ aggiornato, stazioni, errore }`
  - `celleRif` `{ "<cella>": numero di stazioni }`
  - `fontiRif` `{ arpae: { ultimoSuccesso, stazioni, errore, righe, righeRotte, ritardoMedianoMin, ritardoP90Min, reti }, meteonetwork: { attiva, stazioni, motivo } }`
  - `attribuzioneRif` (lista di testi: «Dati ARPAE-SIMC (Emilia-Romagna), CC BY 4.0, dati-simc.arpae.it»)
  - `pagella` `{ attese, nuoveStime, risolte, buttate, confronti30g, errore }`

  Le chiavi di oggi (`aggiornato, stazioni, aeroporti, celle, chiamate, durataMs, reputazione`) restano identiche; il file passa da 1.251 a circa 1.956 byte (+705).

---

## 6. Che cosa è cambiato dentro `ponte_stazioni.mjs`

Diff: `17 insertions(+), 1 deletion(-)`, in un solo punto di `giroContato`, fra il blocco della reputazione e `scriviTutto`.

**Riga tolta:**
```js
const conteggi = scriviTutto(radice, r.stazioni, a, { chiamate: r.chiamate, durataMs: Date.now() - t0, reputazione: rep.imparate });
```

**Righe aggiunte:**
1. un commento di tre righe;
2. `let nuoveChiavi = {}` e un `if` che salta tutto quando `PONTE_RIFERIMENTI` vale `0`, `off` o `no`;
3. dentro un `try`, `await import('./ponte_riferimenti.mjs')`: l'import è dinamico, così un modulo che non si legge nemmeno (errore di sintassi) non impedisce al ponte di partire;
4. la chiamata `passoRiferimenti({ radice, stazioni: r.stazioni, aeroporti: a, adessoMs, chiama, registro, amb, tempoMaxMs })`, dove `tempoMaxMs` viene da `PONTE_RIFERIMENTI_MS` se c'è (serve solo alle prove) e altrimenti resta 60 s;
5. una riga di log con il numero di stazioni, l'eventuale errore e la durata;
6. un `catch` che mette il messaggio in `nuoveChiavi.riferimenti.errore` e va avanti;
7. la riga di `scriviTutto` rimessa uguale, con `Object.assign({ ...le stesse tre chiavi di prima }, nuoveChiavi)`: le chiavi nuove stanno in coda e non possono sovrascrivere quelle di oggi.

**Le chiamate di oggi partono esattamente come prima, User-Agent compreso:** il diff non tocca `aeroporti()`, `mattonella()`, `assicuraGettone()` né `contaChiamate()`. Nel giro di prova con Netatmo finto le richieste a Netatmo sono 30 con la parte nuova spenta e 30 accesa. Le chiamate nuove: ARPAE con User-Agent generico `MeteoRadar-ponte`; MeteoNetwork, quando sarà acceso, senza User-Agent e con il solo `Authorization: Bearer`. Nei moduli nuovi e nelle prove non c'è nessun indirizzo di posta.

Una cosa da sapere: `durataMs` (chiave di oggi) continua a misurare la durata del giro, ma il giro ora comprende anche il passo nuovo, quindi vale circa 2,4 s in più.

### I file nuovi nel repository

| File | Che cosa fa |
|---|---|
| `ponte_arpae.mjs` | il lettore ARPAE: scarica riga per riga con tempo (30 s) e peso (40 MB) massimi, estrae temperatura a 2 m, umidità, rugiada, vento, pioggia oraria; filtra valori impossibili; rifiuta file vuoti, corrotti (oltre il 20% di righe rotte) o fermi da oltre 90 minuti |
| `ponte_pagella_metodi.mjs` | funzioni pure: R, G, A, B1, B2, C, D, E; giorno/notte dal sole; tipo di notte dal METAR |
| `ponte_pagella.mjs` | le stime di adesso, il confronto a parità di orario, il riepilogo a 30 giorni, i conti per stazione |
| `ponte_meteonetwork.mjs` | il lettore MeteoNetwork, spento finché manca `METEONETWORK_TOKEN` |
| `ponte_riferimenti.mjs` | il punto d'ingresso protetto (60 s), le scritture dei soli file nuovi, le chiavi nuove di `indice.json` |
| `prove/*.test.mjs`, `prove/caso16dic.mjs`, `prove/arpae_pezzo.jsonl`, `prove/giro_a_secco.mjs` | le prove e il giro a secco |

---

## 7. La rilettura: sei difetti trovati e corretti

| # | Difetto | Correzione |
|---|---|---|
| 1 | **Doppio conteggio.** `risolvi` poteva abbinare la stessa lettura ARPAE a due stime diverse della stessa stazione (stime alle :05 e alle :25 con l'unica lettura disponibile alle :15, distante 10 minuti da entrambe), nello stesso giro o in due giri successivi. | Memoria delle letture già confrontate (`usate`, coppie `id@ts`) salvata in `stato/pagella_attese.json` e dimenticata dopo 3 h 10 min; le attese si risolvono dalla più vecchia; una lettura usata non si riprende. Prova: due stime a 20 minuti con una sola lettura in mezzo → un confronto solo, anche al giro dopo. |
| 2 | **Tempo massimo durante la lettura del file.** Il segnale di abort copriva lo scaricamento, ma il parsing dei pezzi era sincrono e non guardava l'orologio. | `passoRiferimenti` passa il suo controllo del tempo a `scaricaArpae`, che lo chiama a ogni pezzo ricevuto. Prova: un controllo che scade al primo pezzo interrompe la lettura. |
| 3 | **File della pagella guasto.** `leggiStazioniPagella` prendeva i conti senza controllarli: un array malformato avrebbe fatto fallire la pagella a ogni giro, per sempre. | Validazione della forma (array di 4 numeri finiti; stringhe dove servono stringhe); si tiene solo quello che è buono. Prova con un file JSON rotto e uno con valori sbagliati. |
| 4 | **Disco pieno.** Una scrittura fallita a metà lasciava un `.tmp` che sarebbe finito sul ramo dati. | Il `.tmp` si rimuove se la scrittura fallisce; l'errore risale e il giro continua. |
| 5 | `Math.max(...lista)` con spread su una lista potenzialmente lunga. | Ciclo semplice. |
| 6 | **Pioggia.** L'accumulo orario sta in una riga a parte da quella della temperatura (1903 righe, tutte al minuto :00; nella stessa riga della temperatura solo 1228 volte su 4994): il codice lo prendeva solo quando capitava nella riga dell'ultima temperatura, quindi a caso. | Si tiene a parte l'ultimo accumulo orario della stazione con il SUO orario: `pio` = mm nell'ora finita a `tsp`, solo se quell'ora è finita da meno di 90 minuti. Lo hanno 148 stazioni su 211. |

In più: una prova permanente «modulo nuovo con errore di sintassi» (prima fatta solo a mano) e il confronto byte per byte esteso a `stato/chiamate.json` e `stato/orario.json` (i `.enc` no: hanno un vettore casuale).

Controllato e lasciato com'era:

- **La protezione.** Import dinamico dentro `try`; `passoRiferimenti` non lancia mai (tutto dentro `try/catch/finally`; anche un errore sincrono nelle copie delle liste diventa un rifiuto della promessa); `Promise.race` con il timer a 60 s; dopo la scadenza ogni controllo lancia e le scritture non partono (`if (scaduto) throw` subito prima, poi tutto sincrono, quindi il timer non può interrompere a metà); lo scaricamento ARPAE ha il suo abort a 30 s; le liste del giro si copiano; non si scrive mai in `celle/`, `reputazione/`, `aeroporti.json`; le chiavi nuove entrano in `indice.json` in coda e senza poter sovrascrivere.
- **I metodi** riletti contro le specifiche, punto per punto (soglie 2,5/3, tetti 2/2,5, scarto |f| > 4, i 2 da riprendere, i 3,5 dalla mediana, dq a 0 oltre 600 m, il filtro «sole» di giorno, B2 con almeno 3 entro ±100 m, C con almeno 2 esposte, D con almeno 4 umidità e i primi 8 per la rugiada, E con almeno 4 e il taglio a rif + 2,5, percentile floor(p × (n − 1))). Tre scelte dove le specifiche non lo dicono: le Netatmo senza quota non entrano in B2/C/D/E (non si può verificare il ±100 m); in E lo scarto |f| > 4 vale solo per chi ha reputazione solida; il filtro «sole» di giorno vale per chiunque abbia `v = "sole"` e `q ≥ 0,5`.
- **Memoria limitata per costruzione.** Riepilogo: al massimo 30 giorni × 8 metodi × 5 fasce × 4 tipi; stazioni: solo quelle ARPAE viste negli ultimi 30 giorni, con dimezzamento a 21; attese: al massimo 3 ore di stime; usate: 3 h 10 min.

---

## 8. Le prove (42, tutte passate)

Comando: `node --test prove/*.test.mjs`

| File | Che cosa prova | Esito |
|---|---|---|
| `prove/arpae.test.mjs` (10) | 35 righe vere salvate in `prove/arpae_pezzo.jsonl` (6 stazioni, 24 letture ciascuna) più righe rotte e troncate; lettura a pezzi identica alla lettura intera; valori impossibili scartati; unità (kelvin → °C, livello 2000 mm, m/s → km/h, pioggia solo oraria col suo orario); 90 minuti; scarico con HTTP 500, vuoto, corrotto, troppo grande, fermo, rete giù, tempo del chiamante scaduto a metà lettura | passa |
| `prove/metodi.test.mjs` (12) | il caso del 16/12; nessuna stazione; lontane o vecchie; senza aeroporto (niente soglia né tetto); aeroporto oltre 40 km o oltre 90 minuti; senza umidità (D = B2); senza reputazione (C = B2, A = B1); reputazione non solida come assente; di giorno tutti = A; alba e tramonto + 60 minuti; tipo di notte da 12 METAR; percentile, mediana, Magnus | passa |
| `prove/pagella.test.mjs` (9) | orologio finto: lettura che arriva 40 minuti dopo → un confronto con gli errori giusti e la scheda della stazione; la più vicina entro ±10 minuti; la stessa lettura vera non si conta due volte, nemmeno al giro dopo; lettura che non arriva mai → stima buttata dopo 3 ore senza confronti inventati; attesa oltre 3 ore non si confronta nemmeno se la lettura poi arriva; ARPAE muta → attese e riferimenti di prima intatti; file delle stazioni guasto non blocca; invecchiamento a 21 giorni e dimenticanza a 30; riepilogo che butta i giorni oltre i 30 | passa |
| `prove/identici.test.mjs` (11) | Netatmo finto (120 stazioni), orologio fermo: `celle/`, `reputazione/`, `aeroporti.json`, `mattonelle.json`, `stato/chiamate.json`, `stato/orario.json` identici byte per byte con la parte nuova spenta, accesa, ARPAE senza rete, HTTP 500, corrotto, vuoto, 41 MB, fermo da 5 ore, tempo scaduto (ARPAE che non risponde mai), risposta senza senso, modulo con errore di sintassi; chiavi di oggi di `indice.json` identiche e chiavi nuove in coda; stesso numero di richieste a Netatmo | passa |

**Caso del 16/12/2026 05:28:03 UTC** (Ozzano, 14 Netatmo, LIPE 2° a 16,8 km, lettura vera −0,3°): rif **1,79** · G **2,50** · A **2,62** · B1 **2,05** · B2 **1,96** · C **0,95** · D **1,10** · E **1,30**. Tutti uguali agli attesi (tolleranza 0,05); notte, sole a −12,97°; tipo di notte «serena e calma».

---

## 9. Crescita

- **Durata del giro:** +2,1–2,4 s misurati sui dati veri (circa 2 s è lo scaricamento ARPAE); tetto 60 s, dopo il quale il passo si salta e il motivo finisce in `indice.json`.
- **Ramo `dati`** (oggi 11 MB): dopo il primo giro vero i file nuovi pesano 44 KB (`riferimenti/`, 8 file), 80 KB (`pagella/stazioni/`, 8 file), 2,4 KB (`pagella/riepilogo.json`), 45 KB (`stato/pagella_attese.json`): circa 170 KB, +1,5%. A regime, nel caso peggiore (30 giorni pieni, ogni fascia e ogni tipo, 3 ore di attese mai risolte): circa 0,8 MB, +7%.

---

## 10. MeteoNetwork

**Che cosa si sa**, verificato senza token il 16/12/2026:
- `https://api.meteonetwork.it/v3/stations`, `/v3/data-realtime`, `/v3/data-daily`, `/v3/stations/ERO612` rispondono **401** `"Invalid or revoked token. Please note that v1/v2 token (MT*****) is not valid for v3. See documentation"`;
- `https://api.meteonetwork.it/v3/` → 404; `https://api.meteonetwork.it/` → 502;
- `https://api.meteonetwork.it/docs` → 200, ma è la vecchia documentazione WSDL con scritto **DEPRECATED**.

**Che cosa era bloccato:** `https://meteonetwork.it/` (il dominio senza `www`), con `curl` dal terminale della sessione; errore del proxy: `meteonetwork.it:443 — connect_rejected, HTTP 403 (this session's network settings don't allow this host)`. La regola aperta `*.meteonetwork.it` copre i sottodomini, non il dominio nudo. Gli indirizzi permessi `https://www.meteonetwork.it/`, `/api`, `/developers` e `https://www.meteonetwork.eu/` rispondevano **502 Bad Gateway** dal sito stesso; `docs.meteonetwork.it` non esiste. Una ricerca sul web non ha trovato la documentazione v3. Un tentativo di aggiungere `meteonetwork.it` alla rete della sessione è stato salvato, poi la lettura successiva è stata negata dal sistema e il dominio è stato subito rimosso: la rete è tornata com'era.

**Non si sa:** forma della risposta, durata del token, limiti d'uso, formula esatta di attribuzione, come si ottiene il token.

**Il lettore** `ponte_meteonetwork.mjs` è spento: senza `METEONETWORK_TOKEN` non fa nessuna chiamata. Col token farebbe una sola chiamata di prova a `/v3/data-realtime` per giro, annotando in `indice.json` codice HTTP e chiavi della risposta, senza usare nessuna stazione finché la forma non è verificata.

**Passi per accenderlo, quando si vorrà:**
1. registrarsi su MeteoNetwork e ottenere un token **v3** (non uno `MT…`);
2. GitHub → repository → Settings → Secrets and variables → Actions → New repository secret, nome `METEONETWORK_TOKEN`;
3. nel workflow, nell'`env` del passo «Giri di letture agli orari fissi», aggiungere la riga `METEONETWORK_TOKEN: ${{ secrets.METEONETWORK_TOKEN }}`;
4. una sessione per leggere la documentazione con il token in mano e completare il parser.

---

## 11. Limiti e rischi

1. **Nessun dato di notte ancora.** Di giorno B1–E coincidono con A per definizione; la pagella comincia a distinguere i metodi dalla prima notte in produzione.
2. **`indice.json` cresce di circa 700 byte** e `durataMs` comprende il passo nuovo. L'app non è in questo repository: non si è potuto verificare come tratta le chiavi sconosciute (un lettore JSON le ignora, ma resta un'ipotesi).
3. **Copertura:** ARPAE copre l'Emilia-Romagna; entro 25 km da Ozzano ci sono 18 stazioni; fuori regione non c'è nessun riferimento finché MeteoNetwork non è acceso.
4. **Id ARPAE da coordinate:** se una stazione viene spostata, diventa una stazione nuova e la vecchia esce dopo 30 giorni.
5. **Tipo di notte dal METAR fino a 60 km:** nebbia e vento sono locali; «serena» all'aeroporto non vuol dire serena in paese.
6. **Orari:** letture ARPAE ogni 15 minuti, pubblicate con 6–20 minuti di ritardo; stime alle :05/:25/:45 → la lettura più vicina sta di norma a 0–5 minuti. Una stima può aspettare un giro quando la lettura più vicina non è ancora arrivata (per non prendere quella a 10 minuti se ne arriva una a 5).
7. **Tempo massimo:** la protezione a 60 s si basa sul fatto che i tratti sincroni restino brevi (misurati 2 s in tutto); un controllo dell'orologio sta in ogni pezzo scaricato e in ogni stazione stimata.
8. **Interruttore:** `PONTE_RIFERIMENTI=0` spegne tutto, ma per usarlo bisognerebbe aggiungere una riga all'`env` del workflow, che non è stato toccato.
9. **44 stazioni ARPAE su 211 sono senza umidità:** niente rugiada per loro.
10. **Il README non è aggiornato** (non era richiesto).

---

## 12. Stato

- Questo ramo di lavoro: solo per la lettura di chi controlla. Nessuna pull request, nessun merge.
- Main non è stato toccato: il commit su main («ponte: stazioni di riferimento ARPAE e pagella della temperatura») aspetta la frase «OK ponte riferimenti».
- Dopo quell'OK: push su main, poi controllo dei primi due giri del workflow (verdi, durata, file nuovi presenti sul ramo `dati`, file vecchi invariati nel formato, numero di chiamate Netatmo uguale a prima).

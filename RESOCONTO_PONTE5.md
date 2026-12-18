# Ponte 5 · la pagella misura la regola della v112

Resoconto del lavoro del 18 dicembre 2026, **in attesa dell'OK per main** («OK ponte 5»). Un solo lavoro, dentro il passo dei riferimenti del ponte 4: la pagella ora misura anche la regola della temperatura di notte pubblicata nell'app v112 il 17 dicembre, con tre metodi nuovi in coda a quelli di sempre: **U**, **NB** e **M**. L'app non cambia: `celle/`, `reputazione/`, `aeroporti.json`, `riferimenti/` e le chiavi di `indice.json` escono identici a prima (verificato byte per byte); nessuna chiamata Netatmo in più, nessuna chiamata verso siti nuovi; `ponte_stazioni.mjs`, il workflow e `ponte_meteonetwork.mjs` non sono stati toccati.

---

## 1. Che cosa fa

Per ogni stazione di riferimento X, a ogni giro, oltre a R, G, A, B1, B2, C, D ed E si calcola la regola della v112 **nel punto di X senza usare X** (tutte le altre stazioni di riferimento sì), con le Netatmo vicine; i tre numeri U, NB e M dell'uscita della regola diventano i metodi «U», «NB» e «M». Si calcolano in **tutte le fasce del sole, anche di giorno**: l'app oggi usa la regola solo di notte, la pagella deve dire se un domani può valere anche di giorno. Il confronto con la lettura vera è quello di sempre: a parità di orario (±10 minuti), errore = stima − vero, sommato per metodo × fascia × tipo di notte nel riepilogo e, di notte, per stazione.

Gli ingressi della regola, per la stazione X:

- `punto` = `{ la, lo, quota: alt di X }`; `adessoS` = l'orario della stima, lo stesso `tsS` degli altri metodi;
- `netatmo` = le Netatmo del giro con `la, lo, alt, t, ts` e `guasta` = reputazione **solida** e |f| > 4 (la stessa «solida» e lo stesso scarto dei metodi vecchi), ma solo quelle in un rettangolo di ±0,7° di latitudine e ±1° di longitudine attorno a X (dal punto, circa 78 km in latitudine e 79 in longitudine per lato: bastano per i 45 + 8 km della regola, e il conto non cambia: verificato su tutte le stazioni);
- `ufficiali` = tutte le stazioni di riferimento del giro tranne X (per id), con `nome, la, lo, alt, t, ts` presi dallo stesso elenco che finisce in `riferimenti/`.

---

## 2. Le scelte

1. **La copia della regola.** `ponte_regola112.mjs` contiene le costanti `COSTANTI1120` e la funzione `stimaNotte112` copiate **identiche, carattere per carattere**, fra i segni `/* v112-puro-inizio */` e `/* v112-puro-fine */`; l'unica differenza è la parola `export` davanti alle costanti e alla funzione. Il testo di riferimento (quello ricevuto, senza export) sta in `prove/regola112_v112.txt`; la prova `prove/regola112.test.mjs` estrae il blocco dal modulo, toglie i due `export` e pretende l'uguaglianza esatta (se differisce dice a quale riga). Il modulo è stato **generato** dal testo di riferimento con uno script, non riscritto a mano. SHA-256 del testo di riferimento: `9adaf6d1097f5051650b580ac03e2f177be338f9e64305b7802a24901b1dc95b`. Una cosa da sapere: i soli caratteri che non ho potuto contare con certezza nel testo ricevuto sono gli spazi di allineamento dei due commenti in coda alle righe `return vuoto();` (15 spazi) e `const km = (…) => {` (57 spazi): se nell'app sono diversi, la prova lo dice con la riga, e basta correggere il file di riferimento e rigenerare il modulo (stesso contenuto, solo gli spazi).
2. **Dove stanno i metodi nuovi.** In `ponte_pagella_metodi.mjs`: `METODI_VECCHI` (gli 8 di ieri, nello stesso ordine), `METODI_112 = ['U', 'NB', 'M']`, `METODI = METODI_VECCHI.concat(METODI_112)`, `RETTANGOLO_112`, `netatmoPer112` (prepara le Netatmo una volta per giro, con `guasta`) e `calcola112` (il rettangolo, la chiamata alla regola, i tre numeri arrotondati a due decimali come gli altri metodi, più i conti `nU, nN, nB`). `calcolaMetodi` non cambia: usa `METODI_VECCHI` per le sue chiavi a null, così la sua uscita ha **esattamente le chiavi di prima** (provato).
3. **Le stime.** `stimeDiAdesso` emette una stima alle stesse condizioni del ponte 4 (almeno una Netatmo fresca entro 25 km, G presente): stesse stazioni, stessi ingressi. In coda a `s` ci sono U, NB e M (11 numeri); in più `u = [nU, nN, nB]`, i conti della regola (quante ufficiali in U, quanti sensori nel gruppo attorno al punto, quanti scarti in B), che costano tre interi e dicono perché un numero manca.
4. **I numeri come li legge l'app.** La regola dell'app tratta `null` come «manca» (un sensore senza quota si salta), mentre `Number(null)` farebbe 0: l'involucro usa la stessa lettura dell'app (`num112`). Nei dati veri 229 Netatmo su 13.875 hanno `alt: null` e per la regola non esistono, come nell'app.
5. **I conti di oggi restano.** `PAG_VERSIONE` resta 1 (alzarla avrebbe buttato i giorni accumulati). Riepilogo e file per stazione hanno lo stesso formato con tre metodi in più: per i giorni prima del ponte 5 i metodi nuovi semplicemente non hanno la chiave (zero confronti). Le attese scritte col formato vecchio (8 stime) si **completano con null** in `leggiAttese` (`completaAttesa`), una volta sola, al primo giro: nessun confronto dei metodi vecchi si perde, nessun numero si inventa. Nei due punti che sommano gli errori il controllo `!== null` è diventato `Number.isFinite` (un errore assente non entra nei conti e non può produrre NaN): per gli ingressi validi è lo stesso conto di prima.
6. **Il file per stazione** porta per i metodi nuovi i conti di notte (`notte[tipo].U/NB/M`) e l'ultima stima con l'ultimo errore (`ultimo.stime.U`, `ultimo.errori.U`, …) più `ultimo.regola112 = { nU, nN, nB }`.
7. **Il registro.** `passoRiferimenti` scrive una riga in più nel log del lavoro: «pagella: N stime nuove, K confronti; regola v112: U n, NB n, M n». `indice.json` non cambia formato: la chiave `pagella` tiene i suoi sei campi di prima.
8. **Niente altro.** Nessuna chiamata di rete nuova; `ponte_stazioni.mjs`, `.github/workflows/stazioni.yml`, `ponte_arpae.mjs`, `ponte_meteonetwork.mjs`, `ponte_aeroporti.mjs`, `ponte_allarme.mjs`, `pubblica.sh` intatti. La protezione del passo (60 s, errori che non fermano il giro) è la stessa del ponte 4: i metodi nuovi girano dentro `stimeDiAdesso`, che controlla il tempo a ogni stazione.

---

## 3. I file toccati

| File | Che cosa |
|---|---|
| `ponte_regola112.mjs` | **nuovo** · la regola della v112, copia identica + export |
| `ponte_pagella_metodi.mjs` | `METODI_VECCHI`, `METODI_112`, `METODI`, `RETTANGOLO_112`, `netatmoPer112`, `calcola112`; `calcolaMetodi` con le stesse chiavi di prima |
| `ponte_pagella.mjs` | `stimeDiAdesso` con U, NB, M e `u`; `completaAttesa` e `leggiAttese` che accettano il formato vecchio; `Number.isFinite` nei conti; `regola112` nell'ultimo confronto |
| `ponte_riferimenti.mjs` | una riga di registro con il numero di stime nuove della regola (4 righe) |
| `prove/regola112_v112.txt` | **nuovo** · il testo di riferimento della regola (quello ricevuto) |
| `prove/regola112.test.mjs` | **nuovo** · 10 prove |
| `prove/ponte5_dati_veri.mjs` | **nuovo** · le prove sui dati veri (§ 5) |
| `prove/rete_finta.mjs`, `prove/giro_finto.mjs` | **nuovi** · il giro intero di `node ponte_stazioni.mjs` con la rete finta (§ 6) |
| `prove/giro_a_secco.mjs` | una riga: le stime si calcolano per tutte le stazioni (U, NB, M hanno bisogno delle altre), la tabella mostra le vicine |
| `README.md` | un paragrafo sul ponte 5 (l'elenco dei metodi sarebbe rimasto vecchio) |
| `RESOCONTO_PONTE5.md` | questo file |

Diff dei file esistenti: `ponte_pagella.mjs` +25/−9, `ponte_pagella_metodi.mjs` +56/−2, `ponte_riferimenti.mjs` +4, `prove/giro_a_secco.mjs` +1/−1, `README.md` +35.

---

## 4. Le prove: 52, tutte passate

Comando: `node --test prove/*.test.mjs` → 52 prove (le **42 del ponte 4, non toccate**, più 10 nuove).

| Prova nuova (`prove/regola112.test.mjs`) | Che cosa controlla |
|---|---|
| la copia è identica | blocco fra i segni, tolti i due `export`, = `prove/regola112_v112.txt` carattere per carattere; solo due `export`; niente import, fetch, Date.now, window, document nel codice; niente altro dopo il segno di chiusura |
| le costanti | `COSTANTI1120` con i 15 valori della v112, congelate; `METODI` = gli 8 di ieri nello stesso ordine + U, NB, M |
| il caso a mano | X a Ozzano, tre ufficiali utili (A 12 km, B 15 km, C 25 km), una a quota 600 (de ≈ 106: fuori), una vecchia di 2 ore (fuori); Netatmo attorno a X (4 buone, una guasta a 30°, una vecchia, una fuori quota), attorno ad A e a B, nessuna attorno a C → U = 2,0 · N = 1,75 · B = 0,5 · NB = 1,25 · M = 1,625 · nU 3, nN 4, nB 2, fatti a mano; `guasta` = solida e \|f\| > 4; senza quota o `alt: null` si salta, le stringhe numeriche valgono |
| il rettangolo | `calcola112` = la regola con TUTTI i sensori; arrotondamento a due decimali; senza quota → tutto null; senza ufficiali → U, NB, M null e nN = 4 |
| senza se stessa | in `stimeDiAdesso`, +20° a X non cambia U, NB, M di X; +1° ad A cambia U di X; X calda cambia U di A (che la usa) |
| i metodi vecchi | le prime 8 stime sono quelle di `calcolaMetodi`, nello stesso ordine, con i numeri attesi del caso vero del 16/12; `calcolaMetodi` ha le chiavi di prima |
| anche di giorno | alle 11 UTC (giorno) U, NB, M escono uguali |
| le attese del formato vecchio | 8 stime → 11 con null; quelle di forma sbagliata fuori; `usate` conservate; una nuova resta com'è |
| niente NaN | un errore assente (elenco di 8, o null) non entra nei conti; U senza confronti non ha la chiave |
| il primo giro sui file di ieri | cartella con riepilogo, file per stazione e attese del ponte 4 (8 metodi): al primo giro l'attesa vecchia si risolve (errore null, 1 risolta, 0 buttate), il giorno già accumulato resta identico, i metodi nuovi non hanno la chiave per ieri né per la stima vecchia, le stime nuove hanno 11 numeri e `u`; al giro dopo U, NB, M entrano nel riepilogo (somme giuste, fatte a mano), nei conti di notte per stazione e nell'ultimo confronto con `regola112`; i conti vecchi continuano (con l'invecchiamento giornaliero di sempre) |

---

## 5. Sui dati veri: `prove/ponte5_dati_veri.mjs`

Ingressi: i file del ramo `dati` delle 13:10:52 UTC del 18/12/2026 (13.875 Netatmo con la temperatura, di cui 229 senza quota; 56 METAR; 17.436 reputazioni) e il file ARPAE vero scaricato alle 13:14:14 UTC (8,9 MB, 12.962 righe, ultima lettura 13:00) servito da una rete finta; stime alle 13:14:14; «il codice di ieri» = main (`5d23f1f`) in una cartella a parte, sugli stessi identici ingressi.

| Controllo | Esito |
|---|---|
| metodi vecchi identici, valore per valore (214 stime, 1.712 valori, più `n, f, k, a, r, v`) | **214/214 uguali**, nessuna differenza |
| U, NB e M escono per quasi tutte le stazioni | U **214/214**, M **214/214**, NB **83/214** |
| nessuna stazione usa se stessa (+20° a X → U, NB, M di X uguali) | **214/214** con `calcola112`; 12/12 con tutta la catena `stimeDiAdesso` |
| il rettangolo non cambia il conto (= la regola con tutti i 13.646 sensori buoni) | **214/214**; sensori passati alla regola: mediana 916, massimo 2.031 |
| il passo cresce di meno di 3 secondi | **+59 ms** (vedi sotto) |

Perché NB manca in 131 stazioni su 214: NB ha bisogno del gruppo attorno al punto (almeno 3 Netatmo entro 8 km e ±100 m di quota) e di almeno 2 scarti attorno alle ufficiali; 130 stazioni hanno meno di 3 sensori nel gruppo (mediana 1: molte stazioni ARPAE stanno sull'Appennino, dove le Netatmo sono poche o a quote diverse), e 68 non hanno B (nB = 0). U c'è sempre: 208 stazioni hanno 3 ufficiali utili, 3 ne hanno due e 3 una sola. Nel giro delle 13:35 (209 stazioni fresche) la copertura è stata U 208, NB 83, M 208.

**I tempi**, mediane di tre giri ciascuno, stessi ingressi, ARPAE dal disco (senza la rete):

| | ieri (main) | oggi (ponte 5) | in più |
|---|---|---|---|
| `stimeDiAdesso` (214 stazioni) | 265 ms | 351 ms | +86 ms |
| il passo intero `passoRiferimenti` (lettura del file ARPAE, stime, confronti, scritture) | 309 ms | 368 ms | **+59 ms** |

Nel giro vero il passo costa circa 2,4 s come nel ponte 4 (2 s è lo scaricamento ARPAE): con il ponte 5 circa 2,5 s. Il tetto resta 60 s. Perché costa così poco: le Netatmo si preparano una volta per giro (13.875 → 13.646 buone), a ogni stazione passano solo quelle del rettangolo (in media 916) e le altre 213 ufficiali.

---

## 6. Il giro intero con la rete finta: `prove/giro_finto.mjs`

Lancia **davvero** `node ponte_stazioni.mjs` (processo a parte, `--import prove/rete_finta.mjs`) su copie della cartella del ramo `dati`, con l'orologio fermo alle 13:14:14 e una rete finta che risponde per Netatmo (le 13.875 stazioni delle celle, nel formato di `getpublicdata`), per gli aeroporti (`aeroporti.json`) e per ARPAE (il file vero su disco, oppure rete giù). Quattro casi: **spenta** (`PONTE_RIFERIMENTI=0`), **ARPAE sì**, **ARPAE giù**, e **il codice di ieri con ARPAE sì**. Il primo giro con le attese del formato vecchio è il caso «ARPAE sì»: la copia del ramo dati ne ha 287 a 8 stime.

Esiti (15 controlli su 15):

- uscita **0** in tutti e quattro i casi (927 · 1.363 · 727 · 1.038 ms);
- **124 richieste a Netatmo** in tutti i casi (gettone + 123 mattonelle): nessuna in più;
- chiavi vecchie di `indice.json` **identiche** nei quattro casi; chiavi nuove in coda (il testo della parte spenta è un prefisso);
- `celle/`, `reputazione/`, `aeroporti.json`, `mattonelle.json`: **200 file identici byte per byte** nei quattro casi;
- spenta: nessuna chiave nuova, `riferimenti/` e pagella intatti; ARPAE giù: motivo in `indice.json`, `riferimenti/` e pagella intatti;
- ARPAE sì: nessun errore; 214 stazioni; `pagella = { attese 494, nuoveStime 214, risolte 0, buttate 7, confronti30g 29679, errore null }`;
- le 287 attese vecchie lette senza errori e riscritte a 11 stime (280 completate con null, 7 buttate perché più vecchie di 3 ore, 214 nuove con `u`);
- i giorni già accumulati del riepilogo (16 e 17 dicembre) **identici** a prima; nessuna delle 215 stazioni della pagella si perde;
- `riferimenti/` di oggi **identici byte per byte** (8 file) a quelli scritti dal codice di ieri sugli stessi ingressi;
- metodi vecchi identici a ieri anche a livello di processo: 494 attese con gli stessi 8 numeri, totali del riepilogo uguali, conti di notte e ultimo confronto di tutte le 215 stazioni uguali.

---

## 7. I primi confronti veri dei metodi nuovi (due giri, 13:14 → 13:35 UTC)

Su una copia del ramo `dati` ho fatto due giri del passo con due file ARPAE veri: stime alle **13:14:14** (214, con U 214, NB 83, M 214) e confronto alle **13:35:46** con il file che conteneva le letture delle 13:15 (0,8 minuti dopo le stime). Per questo doppio giro ho tolto dalla copia le attese del giro vero delle 13:10: avrebbero preso loro la lettura delle 13:15 (ogni lettura vera conta una volta sola, dal ponte 4) e le stime delle 13:14 sarebbero rimaste in attesa, come infatti è successo al primo tentativo. In produzione le stime cadono alle :05/:25/:45 e il problema non si pone.

**Sugli stessi 182 confronti** (le stime delle 13:14 risolte; pieno giorno, fascia g1, sole basso; dal METAR «nebbia» 101, «coperta» 69, «senza aeroporto» 12):

| metodo | confronti | errore medio | errore assoluto medio | oltre 2° |
|---|---|---|---|---|
| R | 102 | −0,07 | 2,42 | 52 |
| G | 182 | +0,36 | 0,99 | 22 |
| A (= B1 … E, è giorno) | 182 | −0,51 | 1,35 | 39 |
| **U** | 182 | −0,14 | **0,63** | 3 |
| **NB** | 75 | −0,01 | **0,52** | 1 |
| **M** | 182 | −0,13 | **0,61** | 2 |

Sui soli 75 confronti dove c'è NB (gruppo Netatmo e scarti): A 1,06 · G 0,71 · U 0,54 · NB 0,52 · **M 0,48**, nessun M oltre 2°. Sui 107 dove NB manca (M = U): A 1,55 · U 0,69.

È **un'istantanea di giorno, con nebbia e cielo coperto**, e non dice niente sulle notti: il confronto che conta comincia la prima notte in produzione, con tutti i tipi di tempo. Un'altra cosa da tenere a mente: la più vicina ufficiale utile sta in mediana a 12 km (distanza con la quota), fra 6 e 21 km per l'80% delle stazioni, e di giorno in pianura respira la stessa aria del punto.

Esempio, entro 25 km da Ozzano (stima − vero, ultimo confronto a parità di orario):

| stazione | tipo | vero | A | U | NB | M | nU/nN/nB |
|---|---|---|---|---|---|---|---|
| Settefonti (321 m) | nebbia | 9,3 | −2,27 | 0 | – | 0 | 3/0/7 |
| Castel San Pietro Arpa | nebbia | 8,09 | +0,87 | +0,61 | −0,14 | +0,23 | 3/9/7 |
| Bologna idrografico | nebbia | 8,3 | −0,60 | −0,40 | +0,25 | −0,07 | 3/12/7 |
| Paderno (194 m) | nebbia | 10,6 | −2,47 | −1,30 | −2,15 | −1,72 | 3/12/7 |
| Serpieri | nebbia | 7,8 | +1,54 | −0,10 | −0,50 | −0,30 | 3/12/7 |
| Bologna San Luca (286 m) | nebbia | 9,5 | −3,47 | −1,50 | −1,20 | −1,35 | 3/3/7 |
| Mezzolara | nebbia | 7,57 | +0,64 | +0,43 | −0,17 | +0,13 | 3/11/7 |
| Sasso Marconi Arpa (275 m) | nebbia | 8,86 | −1,09 | +0,44 | +0,84 | +0,64 | 3/9/7 |
| Saletto | nebbia | 7,6 | +1,24 | 0 | +0,20 | +0,10 | 3/12/7 |
| Casoni di Romagna (708 m) | nebbia | 8,7 | −2,56 | −0,30 | – | −0,30 | 3/0/4 |
| Imola | coperta | 8,8 | +0,53 | −0,50 | −0,55 | −0,52 | 3/8/7 |
| Loiano Meteo (741 m) | nebbia | 8,3 | −2,38 | +0,70 | +0,20 | +0,45 | 3/3/4 |
| Monzuno (613 m) | nebbia | 8,9 | −2,42 | −0,50 | – | −0,50 | 3/1/7 |

---

## 8. Esempi dei file nuovi (dal giro vero delle 13:14 e dal confronto delle 13:35)

Una stima in `stato/pagella_attese.json` (11 numeri in `s`: R, G, A, B1, B2, C, D, E, U, NB, M; `u` = nU, nN, nB):

    {"i":"arpae:agrmet:10.97129,44.77839","t":1797599654,"n":0,"f":"g1","k":"nebbia","a":"LIPE","r":8.09,"v":106,
     "s":[8.09,9.05,9.72,9.72,9.72,9.72,9.72,9.72,8.4,8.95,8.68],"u":[3,10,7]}

Un'attesa del formato vecchio completata al primo giro: `"s":[12.71,12.95,12.27,12.27,12.27,12.27,12.27,12.27,null,null,null]` (senza `u`).

Settefonti in `pagella/stazioni/44_11.json` dopo il confronto (i conti di notte sono quelli già accumulati dal ponte 4, i metodi nuovi vi entreranno dalla prima notte; `ultimo` ha già U e M):

    "arpae:simnbo:11.46209,44.40274":{"nome":"Settefonti","la":44.40274,"lo":11.46209,"alt":321,"visto":"2026-12-18",
      "notte":{"serena":{"R":[7.489,-33.606,33.606,7.489],"G":[7.489,-8.612,8.894,0],"A":[7.489,-19.274,19.274,5.617], … },
               "nebbia":{ … },"senza":{ … }},
      "ultimo":{"ts":1797599654,"veroTs":1797599700,"vero":9.3,"notte":false,"fascia":"g1","tipo":"nebbia","aeroporto":"LIPE",
                "rif":6.15,"vicine":141,
                "stime":{"R":6.15,"G":8.5,"A":7.03,"B1":7.03,"B2":7.03,"C":7.03,"D":7.03,"E":7.03,"U":9.3,"NB":null,"M":9.3},
                "errori":{"R":-3.15,"G":-0.8,"A":-2.27,"B1":-2.27,"B2":-2.27,"C":-2.27,"D":-2.27,"E":-2.27,"U":0,"NB":null,"M":0},
                "regola112":{"nU":3,"nN":0,"nB":7}}}

`pagella/riepilogo.json`: `"metodi":["R","G","A","B1","B2","C","D","E","U","NB","M"]`; i giorni 16 e 17 dicembre hanno solo i metodi vecchi; dal 18 compaiono `U`, `NB` e `M` con lo stesso albero fascia × tipo → `[confronti, sommaErrori, sommaAssoluti, oltre2gradi]`. I file per stazione hanno lo stesso `"metodi"` e le chiavi nuove in `notte[tipo]` man mano che arrivano i confronti di notte.

Peso: una stima passa da 164 a 182 byte (+18); con 500 attese sono 9 KB in più; il riepilogo cresce di 3 metodi su 8 man mano che i giorni si riempiono (al massimo +40%: da 16,5 a 23 KB circa; dopo i due giri 17,1 KB).

---

## 9. Cose viste e lasciate com'erano, e limiti

1. **Netatmo senza quota nei metodi vecchi.** Nel ponte 4 `vicine()` legge `alt` con `Number(…)`: per le 229 stazioni con `alt: null` fa 0 m, e il riporto di quota le tratta come al livello del mare. Non l'ho toccato («stessi ingressi, stessi numeri»): lo segnalo. La regola della v112 (e quindi U, NB, M) le salta, come nell'app.
2. **Una lettura vera conta una volta sola** (ponte 4): due stime della stessa stazione a meno di 20 minuti si contendono la stessa lettura e una resta a mani vuote. Con gli orari :05/:25/:45 e le letture ogni 15 minuti succede di rado; nelle mie prove è successo perché avevo stime alle 13:10 e alle 13:14.
3. **Copertura di NB** (83 stazioni su 214): è la regola, non un difetto: in Appennino non c'è il gruppo di 3 sensori entro 8 km e ±100 m. La pagella lo dirà stazione per stazione (`u`, `regola112`).
4. **Il ponte dà alla regola tutto quello che c'è** entro 53 km: ufficiali e Netatmo anche di celle vicine. Se l'app carica solo la cella dell'utente, ai bordi delle celle l'app può vedere meno stazioni del ponte: la pagella misura la regola, non il caricamento dell'app.
5. **Stazioni di riferimento vicine fra loro**: per la regola due stazioni entro 2 km e 150 m valgono «a 2 km» l'una dall'altra, e la vicina pesa molto in U. Nei dati di oggi capita a 4 stazioni su 209 (nessuna nello stesso punto); per le altre la più vicina ufficiale utile sta in mediana a 12 km.
6. **Gli spazi dei due commenti in coda** nella copia della regola (§ 2.1): da controllare con il testo dell'app, la prova lo fa in un attimo.
7. `durataMs` di `indice.json` comprende il passo, come dal ponte 4: circa 0,06 s in più.

---

## 10. Per ricontrollare

    node --test prove/*.test.mjs
    node prove/ponte5_dati_veri.mjs <copia del ramo dati> <realtime.jsonl> <adessoMs> [cartella con il codice di main]
    node prove/giro_finto.mjs <copia del ramo dati> <realtime.jsonl> <adessoMs> [cartella con il codice di main]

(`adessoMs` = l'istante, in millisecondi, in cui il file ARPAE è stato scaricato: il passo rifiuta un file fermo da più di 90 minuti). Per confrontare la copia della regola con l'app: sostituire `prove/regola112_v112.txt` con il blocco dell'app (senza export) e rifare `node --test prove/regola112.test.mjs`.

---

## 11. Stato: su main, e i primi due giri veri

- Main è a `61dea33` dalle 14:43 UTC del 18 dicembre, dopo l'«OK ponte 5»: avanzamento semplice del ramo di lavoro, nessuna forzatura, nessuna pull request. Il run in corso e quello già prenotato hanno continuato con il codice vecchio (`actions/checkout` prende il commit registrato alla prenotazione); il primo run con il codice nuovo è il `50319586029`, partito alle 15:29 UTC e concluso verde alle 16:11. La catena dei run è proseguita da sola.
- I primi due giri con il codice nuovo, orari UTC, con i giri vecchi di oggi come base di confronto:

| giro | durata del giro | chiamate Netatmo | passo riferimenti | stazioni ARPAE | stime nuove | U / NB / M | confronti | errori in `indice.json` |
|---|---|---|---|---|---|---|---|---|
| 15:45, fascia c | 220 s | 122 | 2,5 s | 213 | 213 | 213 / 83 / 213 | 219 | nessuno |
| 16:05, fascia n1 | 381 s | 135 | 2,3 s | 213 | 213 | 213 / 83 / 213 | 191 | nessuno |
| giri vecchi di oggi | 315–387 s | 123–138 | 2,0–2,1 s | 208–213 | 208–214 | – | 199–218 | nessuno, a parte il 403 qui sotto |

- Le chiavi vecchie di `indice.json` ci sono tutte e nello stesso ordine; `celle/`, `reputazione/`, `aeroporti.json` e `riferimenti/` hanno il formato di sempre. Al primo giro le 292 attese del formato vecchio sono state lette e completate a 11 numeri senza errori: 219 risolte, 19 scadute (3 ore: due giri senza pagella per il 403 di cui sotto), 54 rimaste in attesa. `pagella/riepilogo.json` ha i metodi nuovi dal 18 dicembre; 191 stazioni hanno già `regola112` nell'ultimo confronto.
- **Primi confronti veri**: le 213 stime delle 15:45 (crepuscolo) risolte alle 16:05, 191 confronti (nebbia 137, coperta 42, senza aeroporto 12), stessi confronti per tutti i metodi:

| metodo | confronti | errore medio | errore assoluto medio | oltre 2° |
|---|---|---|---|---|
| R | 109 | −0,62 | 1,55 | 29 |
| G | 191 | +0,66 | 1,16 | 32 |
| A (= B1 … E, crepuscolo) | 191 | −0,13 | 1,28 | 42 |
| **U** | 191 | +0,14 | **0,74** | 15 |
| **NB** | 79 | +0,09 | **0,57** | 3 |
| **M** | 191 | +0,11 | **0,71** | 12 |

  Dove c'è NB (79 stazioni): A 0,90 · G 0,69 · U 0,62 · NB 0,57 · **M 0,55**. Dove NB manca (112, M = U): A 1,54 · G 1,49 · U 0,82. I 15 casi di U oltre 2° sono per lo più in collina e montagna con nebbia (Corniolo, Bardi, Ostia Parmense, Selvanizza, Guiglia) o in pianura con la nebbia a macchie (Martorano, Bertinoro, Castel San Pietro); in 11 di essi anche A sbaglia di oltre 1,5°. È un'istantanea del primo crepuscolo: la pagella farà il conto notte per notte.
- **Da segnalare, non legato al ponte 5**: il run `50312544423` (codice vecchio) ha ricevuto **HTTP 403 da ARPAE in tutti e due i suoi giri** (15:05 e 15:25 UTC). Il passo ha chiuso in meno di un secondo tenendo i riferimenti di prima e saltando la pagella, come previsto dal ponte 4, e il giro è finito regolarmente. Il run successivo, su un'altra macchina, ha avuto 200, e da questa sessione il file rispondeva 200 nello stesso momento. Sembra un blocco passeggero verso l'indirizzo di quel runner. Se si ripete, conviene guardare quante volte l'ora il ponte scarica il file e con quale User-Agent.

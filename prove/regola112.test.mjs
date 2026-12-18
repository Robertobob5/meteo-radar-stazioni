/* PONTE 5 · LA PAGELLA MISURA LA REGOLA DELLA V112.
   La copia della regola è identica al testo dell'app (carattere per carattere, a parte export); U, NB e M si
   calcolano nel punto di ogni stazione di riferimento SENZA quella stazione, anche di giorno, con le sole Netatmo
   del rettangolo attorno (stesso conto che con tutte); i metodi vecchi non cambiano; le attese del formato vecchio
   si completano con null al primo giro; riepilogo e file per stazione portano anche i metodi nuovi. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { stimaNotte112, COSTANTI1120 } from '../ponte_regola112.mjs';
import { METODI, METODI_VECCHI, METODI_112, RETTANGOLO_112, calcolaMetodi, calcola112, netatmoPer112 } from '../ponte_pagella_metodi.mjs';
import { stimeDiAdesso, leggiAttese, completaAttesa, aggiornaRiepilogo, nuovoRiepilogo, PAG_VERSIONE } from '../ponte_pagella.mjs';
import { passoRiferimenti } from '../ponte_riferimenti.mjs';
import { PUNTO, NETATMO, REP, AEROPORTI, TS, ATTESI } from './caso16dic.mjs';

const qui = path.dirname(new URL(import.meta.url).pathname);
const vicino = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, a + ' ≠ ' + b);
const muto = { log() {} };

/* ————————————————— 1 · la copia ————————————————— */

test('la copia è identica: il blocco fra v112-puro-inizio e v112-puro-fine, tolti i due export, è il testo di riferimento carattere per carattere', () => {
  const modulo = fs.readFileSync(path.join(qui, '..', 'ponte_regola112.mjs'), 'utf8');
  const rif = fs.readFileSync(path.join(qui, 'regola112_v112.txt'), 'utf8');
  const apre = '/* v112-puro-inizio */\n', chiude = '/* v112-puro-fine */';
  const i = modulo.indexOf(apre), j = modulo.indexOf(chiude);
  assert.ok(i >= 0 && j > i, 'i due segni ci sono, nell\'ordine');
  const blocco = modulo.slice(i + apre.length, j);
  assert.equal((blocco.match(/^export /mg) || []).length, 2, 'solo due export: le costanti e la funzione');
  assert.match(blocco, /^export const COSTANTI1120 = Object\.freeze\(\{$/m);
  assert.match(blocco, /^export function stimaNotte112\(dati\) \{$/m);
  const senzaExport = blocco.replace(/^export /mg, '');
  if (senzaExport !== rif) {
    let k = 0; while (k < rif.length && rif[k] === senzaExport[k]) k++;
    assert.fail('la copia differisce dal riferimento alla riga ' + rif.slice(0, k).split('\n').length + ': «' + senzaExport.slice(k, k + 50) + '» invece di «' + rif.slice(k, k + 50) + '»');
  }
  assert.equal(senzaExport, rif);
  /* pura: niente rete, orologio, finestra, moduli (nel codice; i commenti li nominano apposta) */
  assert.ok(!/\b(import|require|fetch|Date\.now|window|document|process)\b/.test(blocco.replace(/\/\*[\s\S]*?\*\//g, '')), 'la regola è pura');
  /* dopo il segno di chiusura non c'è altro codice */
  assert.equal(modulo.slice(j + chiude.length).trim(), '');
  console.log('   sha256 del testo di riferimento: ' + crypto.createHash('sha256').update(rif).digest('hex'));
});

test('le costanti della regola sono quelle della v112, congelate', () => {
  assert.deepEqual(COSTANTI1120, { ETA_NET: 45, RAGGIO_NET: 8, DZ_NET: 100, MAX_NET: 12, MIN_NET: 3, ETA_UFF: 90, K: 20, VICINA_KM: 2,
                                   VICINA_DZ: 150, LIM: 45, NU: 3, PESO_MIN: 2, MAX_B: 7, MIN_B: 2, LIMITE_MODELLO: 8 });
  assert.ok(Object.isFrozen(COSTANTI1120));
  /* e i metodi della pagella: quelli di ieri nello stesso ordine, poi U, NB, M */
  assert.deepEqual(METODI_VECCHI, ['R', 'G', 'A', 'B1', 'B2', 'C', 'D', 'E']);
  assert.deepEqual(METODI_112, ['U', 'NB', 'M']);
  assert.deepEqual(METODI, METODI_VECCHI.concat(METODI_112));
});

/* ————————————————— 2 · un caso costruito a mano, con i numeri fatti a mano ————————————————— */

/* X a Ozzano (quota 69). Ufficiali: A 12 km a nord (quota 70, 2,0°), B 15 km a est (quota 80, 3,0°), C 25 km a sud
   (quota 60, 1,0°), D a 3 km ma a quota 600 (de ≈ 106: fuori), V vecchia di 2 ore (fuori).
   Netatmo: 4 attorno a X (1,0 · 1,5 · 2,0 · 2,5 → N = 1,75), una guasta attorno a X (30°: non deve contare),
   3 attorno ad A (2,5 · 2,6 · 2,7 → gruppo 2,6, scarto 0,6), 3 attorno a B (3,2 · 3,4 · 3,6 → gruppo 3,4, scarto 0,4),
   nessuna attorno a C. B = mediana(0,6, 0,4) = 0,5 → NB = 1,25. Pesi: A 1/144, B 1/229,8, C 1/628 → la mediana pesata
   cade su A → U = 2,0 → M = 1,625. */
const X = { la: 44.44, lo: 11.47, alt: 69 };
const KM_LAT = 1 / 111.2, KM_LON = 1 / (111.2 * Math.cos(44.44 * Math.PI / 180));
const UFF = [
  { id: 'A', nome: 'A', la: X.la + 12 * KM_LAT, lo: X.lo, alt: 70, t: 2.0, ts: TS - 600 },
  { id: 'B', nome: 'B', la: X.la, lo: X.lo + 15 * KM_LON, alt: 80, t: 3.0, ts: TS - 600 },
  { id: 'C', nome: 'C', la: X.la - 25 * KM_LAT, lo: X.lo, alt: 60, t: 1.0, ts: TS - 600 },
  { id: 'D', nome: 'D', la: X.la + 3 * KM_LAT, lo: X.lo, alt: 600, t: -5, ts: TS - 600 },
  { id: 'V', nome: 'V', la: X.la, lo: X.lo - 2 * KM_LON, alt: 69, t: 20, ts: TS - 2 * 3600 }
];
const attorno = (c, lista, alt) => lista.map(([dla, dlo, t], i) => ({ id: c.id + i, la: c.la + dla, lo: c.lo + dlo, alt, t, um: 80, ts: TS - 300 }));
const NET = [
  ...attorno(X, [[0.01, 0, 1.0], [-0.01, 0, 1.5], [0, 0.01, 2.0], [0, -0.01, 2.5]], 70),
  { id: 'guasta', la: X.la + 0.005, lo: X.lo, alt: 70, t: 30, um: 50, ts: TS - 300 },
  { id: 'vecchia', la: X.la - 0.005, lo: X.lo, alt: 70, t: -10, um: 50, ts: TS - 46 * 60 },
  { id: 'inQuota', la: X.la, lo: X.lo + 0.005, alt: 300, t: -10, um: 50, ts: TS - 300 },
  ...attorno(UFF[0], [[0.005, 0, 2.5], [-0.005, 0, 2.6], [0, 0.005, 2.7]], 70),
  ...attorno(UFF[1], [[0.005, 0, 3.2], [-0.005, 0, 3.4], [0, 0.005, 3.6]], 80),
  { id: 'lontana', la: X.la + 0.9, lo: X.lo, alt: 70, t: 0, um: 50, ts: TS - 300 }       /* fuori dal rettangolo, e comunque a 100 km */
];
const REP_NET = { guasta: { f: 5, s: 0, q: 1, n: 100, v: 'alta' }, X0: { f: 3, s: 0, q: 1, n: 100, v: 'poco' } };   /* X0 ha f = 3: non è guasta */
const sens = () => netatmoPer112(NET, REP_NET);

test('il caso a mano: U = 2,0 · N = 1,75 · B = 0,5 · NB = 1,25 · M = 1,625; la guasta, la vecchia, la fuori quota e le ufficiali D e V non contano', () => {
  const r = stimaNotte112({ punto: { la: X.la, lo: X.lo, quota: X.alt }, adessoS: TS, netatmo: sens(), ufficiali: UFF });
  assert.equal(r.U, 2.0); vicino(r.N, 1.75); vicino(r.B, 0.5); vicino(r.NB, 1.25); vicino(r.M, 1.625);
  assert.equal(r.nU, 3); assert.equal(r.nN, 4); assert.equal(r.nB, 2);
  assert.deepEqual(r.ufficiali.map(u => u.nome), ['A', 'B', 'C']);
  assert.deepEqual(r.scarti.map(s => s.nome), ['A', 'B']);
  /* netatmoPer112: guasta = reputazione solida e |f| > 4; chi non ha la quota (assente o null) resta fuori, come nell'app */
  const s = sens();
  assert.equal(s.find(x => x.t === 30).guasta, true);
  assert.equal(s.filter(x => x.guasta).length, 1);
  assert.equal(netatmoPer112([{ id: 'q', la: 1, lo: 1, t: 1, ts: 1 }, { id: 'n', la: 1, lo: 1, alt: null, t: 1, ts: 1 }], {}).length, 0);
  assert.equal(netatmoPer112([{ id: 's', la: '44.4', lo: '11.4', alt: '70', t: '1', ts: '1' }], {}).length, 1, 'le stringhe numeriche valgono, come nell\'app');
});

test('il rettangolo ±0,7° × ±1° non cambia il conto: calcola112 = la regola con TUTTI i sensori', () => {
  assert.deepEqual(RETTANGOLO_112, { la: 0.7, lo: 1.0 });
  const c = calcola112(X, sens(), UFF, TS);
  const tutti = stimaNotte112({ punto: { la: X.la, lo: X.lo, quota: X.alt }, adessoS: TS, netatmo: sens(), ufficiali: UFF });
  assert.deepEqual(c, { U: 2, NB: 1.25, M: 1.63, nU: 3, nN: 4, nB: 2 });            /* arrotondati a due decimali, come gli altri metodi */
  assert.equal(c.U, Number(tutti.U.toFixed(2))); assert.equal(c.NB, Number(tutti.NB.toFixed(2))); assert.equal(c.M, Number(tutti.M.toFixed(2)));
  /* senza quota: niente (la regola non indovina) */
  assert.deepEqual(calcola112({ la: X.la, lo: X.lo, alt: null }, sens(), UFF, TS), { U: null, NB: null, M: null, nU: 0, nN: 0, nB: 0 });
  /* senza ufficiali: U e B mancano, NB manca, M manca */
  assert.deepEqual(calcola112(X, sens(), [], TS), { U: null, NB: null, M: null, nU: 0, nN: 4, nB: 0 });
});

/* ————————————————— 3 · dentro stimeDiAdesso: senza se stessa, metodi vecchi identici, anche di giorno ————————————————— */

const RIF = [{ id: 'X', nome: 'X', la: X.la, lo: X.lo, alt: X.alt, t: 7.7, ts: TS - 600 }].concat(UFF);
const stimaDi = (stime, id) => stime.find(s => s.i === id);

test('stimeDiAdesso: X si stima con le altre e mai con se stessa (+20° a X: U, NB e M di X non cambiano; +1° ad A: U cambia)', () => {
  const stime = stimeDiAdesso(RIF, NET, REP_NET, [], TS);
  const x = stimaDi(stime, 'X');
  assert.ok(x, 'X ha la stima');
  assert.equal(x.s.length, METODI.length);
  assert.deepEqual(x.s.slice(8), [2, 1.25, 1.63]); assert.deepEqual(x.u, [3, 4, 2]);
  const caldo = stimeDiAdesso(RIF.map(r => (r.id === 'X' ? { ...r, t: r.t + 20 } : r)), NET, REP_NET, [], TS);
  assert.deepEqual(stimaDi(caldo, 'X').s, x.s, 'la temperatura di X non entra nella stima di X');
  const altra = stimeDiAdesso(RIF.map(r => (r.id === 'A' ? { ...r, t: r.t + 1 } : r)), NET, REP_NET, [], TS);
  assert.equal(stimaDi(altra, 'X').s[8], 3, 'A più calda di un grado → U di X segue A');
  /* la stima di A usa X (a 12 km): X calda di 20° cambia U di A */
  assert.notEqual(stimaDi(caldo, 'A').s[8], stimaDi(stime, 'A').s[8]);
});

test('i metodi vecchi: stessi ingressi, stessi numeri (le prime 8 stime sono quelle di calcolaMetodi, nell\'ordine di sempre)', () => {
  const rif = [{ id: 'oz', nome: 'Ozzano', la: PUNTO.la, lo: PUNTO.lo, alt: PUNTO.alt, t: -0.3, ts: TS - 180 }].concat(UFF);
  const [s] = stimeDiAdesso(rif, NETATMO, REP, AEROPORTI, TS);
  const m = calcolaMetodi(PUNTO, NETATMO, REP, AEROPORTI);
  assert.deepEqual(s.s.slice(0, 8), METODI_VECCHI.map(k => m[k]));
  for (const k of ['G', 'A', 'B1', 'B2', 'C', 'D', 'E']) assert.ok(Math.abs(m[k] - ATTESI[k]) <= 0.05, k);
  assert.deepEqual(Object.keys(m).sort(), ['A', 'B1', 'B2', 'C', 'D', 'E', 'G', 'R', 'aeroporto', 'notte', 'rif', 'sole', 'vicine'], 'calcolaMetodi ha le chiavi di prima');
  assert.equal(s.n, 1); assert.equal(s.f, 'n1');                    /* sole a −13°: prima notte e fine notte */
  /* le 14 Netatmo del caso vero attorno a Ozzano: di notte la regola dà U dalle ufficiali e NB dal gruppo */
  assert.ok(Number.isFinite(s.s[8]) && Number.isFinite(s.s[10]), 'U e M ci sono: ' + JSON.stringify(s.s.slice(8)));
});

test('anche di giorno: U, NB e M si calcolano (l\'app oggi li usa solo di notte, la pagella li misura sempre)', () => {
  const tsGiorno = Math.floor(Date.parse('2026-12-16T11:00:00Z') / 1000);
  const spostate = l => l.map(s => ({ ...s, ts: tsGiorno - (TS - s.ts) }));          /* stesse età: la vecchia resta vecchia */
  const stime = stimeDiAdesso(spostate(RIF), spostate(NET), REP_NET, [], tsGiorno);
  const x = stimaDi(stime, 'X');
  assert.equal(x.n, 0, 'è giorno');
  assert.deepEqual(x.s.slice(8), [2, 1.25, 1.63]);
});

/* ————————————————— 4 · le attese del formato vecchio ————————————————— */

test('le attese scritte col formato vecchio (8 stime) si completano con null; quelle di forma sbagliata si lasciano fuori', () => {
  const r = fs.mkdtempSync(path.join(os.tmpdir(), 'p5-attese-'));
  fs.mkdirSync(path.join(r, 'stato'));
  const vecchia = { i: 'arpae:x', t: 1000, n: 1, f: 'n2', k: 'serena', a: '', r: 1, v: 3, s: [1, 2, 3, 4, 5, 6, 7, 8] };
  const nuova = { ...vecchia, t: 2000, s: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], u: [3, 4, 2] };
  fs.writeFileSync(path.join(r, 'stato', 'pagella_attese.json'), JSON.stringify({ versione: PAG_VERSIONE, aggiornato: 1, usate: ['arpae:x@900'],
    attese: [vecchia, nuova, { ...vecchia, s: [1, 2, 3] }, { ...vecchia, s: 'no' }] }));
  const { attese, usate } = leggiAttese(r);
  assert.equal(attese.length, 2);
  assert.deepEqual(attese[0].s, [1, 2, 3, 4, 5, 6, 7, 8, null, null, null]);
  assert.equal(attese[0].u, undefined);
  assert.deepEqual(attese[1], nuova);
  assert.deepEqual([...usate], ['arpae:x@900']);
  assert.equal(completaAttesa(nuova), nuova, 'una nuova resta com\'è');
});

test('un errore che manca (null, o assente in un vecchio elenco di 8) non entra nei conti: niente NaN', () => {
  const mk = (errori) => ({ attesa: { t: Math.floor(Date.parse('2026-12-16T03:00:00Z') / 1000), f: 'n2', k: 'serena', s: [] }, errori });
  const ri = aggiornaRiepilogo(nuovoRiepilogo(), [mk([1, 1, 1, 1, 1, 1, 1, 1]), mk([2, 2, 2, 2, 2, 2, 2, 2, null, null, 0.5])], Date.parse('2026-12-16T12:00:00Z'));
  assert.deepEqual(ri.totali.A.n2.serena, [2, 3, 3, 0]);
  assert.equal(ri.totali.U, undefined, 'U: nessun confronto, nessuna chiave');
  assert.deepEqual(ri.totali.M.n2.serena, [1, 0.5, 0.5, 0]);
  assert.equal(ri.confronti, 2);
  assert.deepEqual(ri.metodi, METODI);
});

/* ————————————————— 5 · il primo giro sui file di ieri, con due stazioni ARPAE finte ————————————————— */

const T0 = Date.parse('2026-12-16T05:25:00Z');
const min = m => m * 60000;
const OZ = { nome: 'Ozzano prova', lon: 1146800, lat: 4444200, alt: 69, rete: 'simnbo' };
const VI = { nome: 'Vicina prova', lon: 1147000, lat: 4449000, alt: 80, rete: 'agrmet' };       /* 5,3 km a nord, quota 80: utile alla regola */
const riga = (tsMs, tC, staz = OZ, um = 90) => JSON.stringify({ version: '0.1', network: staz.rete, ident: null, lon: staz.lon, lat: staz.lat, date: new Date(tsMs).toISOString().replace('.000', ''),
  data: [{ vars: { B01019: { v: staz.nome }, B07030: { v: staz.alt } } },
         { timerange: [254, 0, 0], level: [103, 2000, null, null], vars: { B12101: { v: tC + 273.15 }, B13003: { v: um } } }] });
const chiamaCon = righe => async url => { if (/arpae/.test(url)) return new Response(righe.join('\n') + '\n'); throw new Error('rete non attesa: ' + url); };
const leggi = (r, ...p) => JSON.parse(fs.readFileSync(path.join(r, ...p), 'utf8'));
function radiceDiIeri() {
  const r = fs.mkdtempSync(path.join(os.tmpdir(), 'p5-ieri-'));
  fs.mkdirSync(path.join(r, 'reputazione'), { recursive: true });
  fs.writeFileSync(path.join(r, 'reputazione', '44_11.json'), JSON.stringify({ stazioni: Object.fromEntries(Object.entries(REP).map(([id, v]) => [id, { f: v.f, s: v.s, q: v.q, v: v.v, p: { notte: [v.n, 0, 0, 9, 0] } }])) }));
  /* i file del ponte 4 così come stanno oggi sul ramo dati: 8 metodi, un giorno di conti, un'attesa in sospeso */
  const idOz = 'arpae:simnbo:11.46800,44.44200';
  const conti8 = Object.fromEntries(METODI_VECCHI.map(m => [m, [3, 1.5, 2.1, 0]]));
  fs.mkdirSync(path.join(r, 'pagella', 'stazioni'), { recursive: true });
  fs.writeFileSync(path.join(r, 'pagella', 'riepilogo.json'), JSON.stringify({ versione: 1, aggiornato: T0 - min(60), metodi: METODI_VECCHI, fasce: ['n2', 'n1', 'c', 'g1', 'g2'], tipi: ['serena', 'nebbia', 'coperta', 'senza'],
    colonne: ['confronti', 'sommaErrori', 'sommaAssoluti', 'oltre2gradi'], dal: '2026-12-15', al: '2026-12-15', nGiorni: 1, confronti: 3, totali: { A: { n2: { senza: [3, 1.5, 2.1, 0] } } }, giorni: { '2026-12-15': { A: { n2: { senza: [3, 1.5, 2.1, 0] } } } } }));
  fs.writeFileSync(path.join(r, 'pagella', 'stazioni', '44_11.json'), JSON.stringify({ versione: 1, aggiornato: T0 - min(60), decaduto: '2026-12-15', metodi: METODI_VECCHI, colonne: [],
    stazioni: { [idOz]: { nome: OZ.nome, la: 44.442, lo: 11.468, alt: 69, visto: '2026-12-15', notte: { senza: conti8 },
      ultimo: { ts: Math.floor(T0 / 1000) - 3600, veroTs: 1, vero: 1, notte: true, fascia: 'n2', tipo: 'senza', aeroporto: null, rif: null, vicine: 14, stime: Object.fromEntries(METODI_VECCHI.map(m => [m, 1])), errori: Object.fromEntries(METODI_VECCHI.map(m => [m, 0])) } } } }));
  fs.mkdirSync(path.join(r, 'stato'), { recursive: true });
  fs.writeFileSync(path.join(r, 'stato', 'pagella_attese.json'), JSON.stringify({ versione: 1, aggiornato: T0 - min(20), usate: [],
    attese: [{ i: idOz, t: Math.floor((T0 - min(20)) / 1000), n: 1, f: 'n2', k: 'senza', a: '', r: null, v: 14, s: [null, 2.5, 2.62, 2.05, 1.96, 0.95, 1.1, 1.3] }] }));
  return { r, idOz };
}
const giro = (radice, adesso, righe) => passoRiferimenti({ radice, adessoMs: adesso, chiama: chiamaCon(righe), registro: muto, amb: {},
  stazioni: NETATMO.map(s => ({ ...s, ts: Math.floor(adesso / 1000) - 300 })), aeroporti: [] });

test('primo giro del ponte 5 sui file di ieri: l\'attesa vecchia si risolve senza errori, i giorni restano, i metodi nuovi partono da zero e arrivano nei file', async () => {
  const { r, idOz } = radiceDiIeri();
  const tAttesa = T0 - min(20);
  /* giro 1 alle 05:25: arriva la lettura vera delle 05:05 → l'attesa del formato vecchio si confronta; nascono le stime nuove (con U, NB, M) */
  const g1 = await giro(r, T0, [riga(tAttesa, -0.3), riga(T0 - min(5), 0.5, VI), riga(tAttesa, 0.4, VI)]);
  assert.equal(g1.extra.pagella.errore, null, g1.extra.pagella.errore);
  assert.equal(g1.extra.fontiRif.arpae.errore, null);
  assert.equal(g1.extra.pagella.risolte, 1); assert.equal(g1.extra.pagella.buttate, 0);
  assert.equal(g1.extra.pagella.nuoveStime, 2, 'due stazioni, due stime');
  let riep = leggi(r, 'pagella', 'riepilogo.json');
  assert.deepEqual(riep.metodi, METODI);
  assert.deepEqual(riep.giorni['2026-12-15'].A.n2.senza, [3, 1.5, 2.1, 0], 'il giorno già accumulato resta');
  assert.equal(riep.giorni['2026-12-15'].U, undefined, 'i metodi nuovi non c\'erano: zero confronti');
  assert.equal(riep.giorni['2026-12-16'].G.n2.senza[0], 1);
  assert.equal(riep.giorni['2026-12-16'].U, undefined, 'l\'attesa vecchia non aveva U: non si inventa');
  assert.equal(riep.confronti, 4);
  const att = leggi(r, 'stato', 'pagella_attese.json').attese;
  assert.equal(att.length, 2);
  for (const a of att) { assert.equal(a.s.length, METODI.length); assert.ok(Array.isArray(a.u) && a.u.length === 3); }
  const aOz = att.find(a => a.i === idOz);
  assert.ok(Number.isFinite(aOz.s[8]) && Number.isFinite(aOz.s[10]), 'Ozzano ha U e M dalla Vicina: ' + JSON.stringify(aOz.s.slice(8)));
  assert.equal(aOz.s[8], 0.5, 'U di Ozzano = la sola ufficiale utile, la Vicina (0,5°)');
  const staz = leggi(r, 'pagella', 'stazioni', '44_11.json');
  assert.deepEqual(staz.metodi, METODI);
  const k21 = Math.pow(0.5, 1 / 21);                                /* dal 15 al 16: un giorno di invecchiamento (metà dopo 21) */
  assert.ok(Math.abs(staz.stazioni[idOz].notte.senza.A[0] - (3 * k21 + 1)) < 0.001, 'i conti vecchi continuano (3 invecchiati + 1): ' + staz.stazioni[idOz].notte.senza.A[0]);
  assert.equal(staz.stazioni[idOz].notte.senza.U, undefined);
  assert.equal(staz.stazioni[idOz].ultimo.stime.U, null, 'l\'ultimo confronto è di una stima vecchia: U null, non inventato');
  assert.equal(staz.stazioni[idOz].ultimo.regola112, null);
  /* giro 2 alle 05:45: arriva la lettura delle 05:25 → le stime nuove si confrontano, U/NB/M entrano nei conti e nell'ultimo */
  const g2 = await giro(r, T0 + min(20), [riga(T0, -0.1), riga(T0, 0.6, VI), riga(T0 + min(15), 0.7, VI)]);
  assert.equal(g2.extra.pagella.errore, null, g2.extra.pagella.errore);
  assert.ok(g2.extra.pagella.risolte >= 1, 'risolte: ' + g2.extra.pagella.risolte);
  riep = leggi(r, 'pagella', 'riepilogo.json');
  const tot = m => Object.values(riep.totali[m] || {}).flatMap(o => Object.values(o));
  assert.ok(tot('U').length >= 1 && tot('M').length >= 1, 'U e M hanno confronti: ' + JSON.stringify(riep.totali.U));
  /* si risolvono due stime, Ozzano e la Vicina, nella stessa foglia (notte, n1, senza aeroporto):
     U di Ozzano = 0,5 (la Vicina) contro −0,1 → +0,6; U della Vicina = −0,3 (Ozzano alle 05:05) contro 0,6 → −0,9 */
  const cU = tot('U')[0];
  assert.equal(cU[0], 2); assert.equal(cU[0], tot('M')[0][0]);
  assert.ok(Math.abs(cU[1] - (0.6 - 0.9)) < 0.011, 'somma degli errori U = 0,6 − 0,9: ' + cU[1]);
  assert.ok(Math.abs(cU[2] - (0.6 + 0.9)) < 0.011, 'somma degli errori assoluti U: ' + cU[2]);
  const st = leggi(r, 'pagella', 'stazioni', '44_11.json').stazioni[idOz];
  assert.equal(st.ultimo.stime.U, 0.5); assert.equal(st.ultimo.errori.U, 0.6);
  assert.ok(st.ultimo.stime.M !== undefined && st.ultimo.errori.M !== undefined);
  assert.deepEqual(Object.keys(st.ultimo.stime), METODI);
  assert.ok(st.ultimo.regola112 && st.ultimo.regola112.nU === 1, JSON.stringify(st.ultimo.regola112));
  assert.ok(st.notte.senza.U && st.notte.senza.U[0] === 1, 'i conti di notte di U per stazione: ' + JSON.stringify(st.notte.senza.U));
  assert.ok(Math.abs(st.notte.senza.A[0] - (3 * k21 + 2)) < 0.001, 'A continua a contare: 3 invecchiati + 1 + 1: ' + st.notte.senza.A[0]);
});

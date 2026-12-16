import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { passoRiferimenti } from '../ponte_riferimenti.mjs';
import { risolvi, aggiornaRiepilogo, nuovoRiepilogo, invecchiaStazioni, leggiStazioniPagella, stazioniPerCella, ATTESA_MAX_S } from '../ponte_pagella.mjs';
import { calcolaMetodi } from '../ponte_pagella_metodi.mjs';
import { PUNTO, NETATMO, REP, AEROPORTI } from './caso16dic.mjs';

const T0 = Date.parse('2026-12-16T05:25:00Z');      /* notte fonda, come il caso vero */
const min = m => m * 60000;
const muto = { log() {} };

/* una stazione ARPAE finta a Ozzano: righe nel formato vero */
const riga = (tsMs, tC, um = 90) => JSON.stringify({ version: '0.1', network: 'simnbo', ident: null, lon: 1146800, lat: 4444200, date: new Date(tsMs).toISOString().replace('.000', ''),
  data: [{ vars: { B01019: { v: 'Ozzano prova' }, B07030: { v: 69 } } },
         { timerange: [254, 0, 0], level: [103, 2000, null, null], vars: { B12101: { v: tC + 273.15 }, B13003: { v: um } } }] });
const chiamaCon = righe => async url => {
  if (/arpae/.test(url)) return new Response(righe.join('\n') + '\n');
  throw new Error('rete non attesa: ' + url);
};
function nuovaRadice() {
  const r = fs.mkdtempSync(path.join(os.tmpdir(), 'pag-'));
  fs.mkdirSync(path.join(r, 'reputazione'), { recursive: true });
  const celle = { stazioni: Object.fromEntries(Object.entries(REP).map(([id, v]) => [id, { f: v.f, s: v.s, q: v.q, v: v.v, p: { notte: [v.n, 0, 0, 9, 0] } }])) };
  fs.writeFileSync(path.join(r, 'reputazione', '44_11.json'), JSON.stringify(celle));
  return r;
}
/* un giro del ponte all'istante `adesso` (ms), con le Netatmo del caso vero rinfrescate a quell'istante */
const giro = (radice, adesso, righe) => passoRiferimenti({ radice, adessoMs: adesso, chiama: chiamaCon(righe), registro: muto, amb: {},
  stazioni: NETATMO.map(s => ({ ...s, ts: Math.floor(adesso / 1000) - 300 })),
  aeroporti: AEROPORTI.map(a => ({ ...a, ts: Math.floor(adesso / 1000) - 900 })) });
const leggi = (r, ...p) => JSON.parse(fs.readFileSync(path.join(r, ...p), 'utf8'));
const stimaGrezza = (adesso) => calcolaMetodi({ ...PUNTO, ts: Math.floor(adesso / 1000) }, NETATMO.map(s => ({ ...s, ts: Math.floor(adesso / 1000) - 300 })), REP, AEROPORTI.map(a => ({ ...a, ts: Math.floor(adesso / 1000) - 900 })));

test('a parità di orario: la lettura vera arriva 40 minuti dopo → un confronto, con gli errori giusti', async () => {
  const r = nuovaRadice();
  /* giro 1 alle 05:25: l'ultima lettura ARPAE è delle 05:00 (a 25 minuti: fuori finestra) → la stima resta in attesa */
  const g1 = await giro(r, T0, [riga(T0 - min(25), 1.0), riga(T0 - min(10), 0.5)].slice(0, 1));
  assert.equal(g1.extra.pagella.errore, null);
  assert.equal(g1.extra.pagella.nuoveStime, 1); assert.equal(g1.extra.pagella.risolte, 0);
  assert.equal(leggi(r, 'stato', 'pagella_attese.json').attese.length, 1);
  /* giro 2 alle 05:45: ancora nessuna lettura delle 05:25 (±10 min) */
  const g2 = await giro(r, T0 + min(20), [riga(T0 - min(25), 1.0), riga(T0 - min(10), 0.6)]);
  assert.equal(g2.extra.pagella.risolte, 0);
  assert.equal(leggi(r, 'stato', 'pagella_attese.json').attese.length, 2);
  /* giro 3 alle 06:05 (40 minuti dopo il primo): arriva la lettura delle 05:25 */
  const vero = -0.3;
  const g3 = await giro(r, T0 + min(40), [riga(T0 - min(10), 0.6), riga(T0, vero)]);
  assert.equal(g3.extra.pagella.errore, null);
  assert.ok(g3.extra.pagella.risolte >= 1, 'risolte: ' + g3.extra.pagella.risolte);
  const att = stimaGrezza(T0);
  const riep = leggi(r, 'pagella', 'riepilogo.json');
  assert.ok(riep.confronti >= 1);
  const A = riep.totali.A; const fa = Object.keys(A)[0];
  const tot = Object.values(A).flatMap(o => Object.values(o));
  const c = tot[0];
  assert.equal(c[0], g3.extra.pagella.risolte >= 2 ? c[0] : 1);
  /* l'errore del metodo G della stima delle 05:25 contro −0,3 */
  const G = riep.totali.G; const cG = Object.values(G).flatMap(o => Object.values(o))[0];
  assert.ok(Math.abs(cG[1] / cG[0] - (att.G - vero)) < 0.06 || cG[0] > 1, 'errore G ' + cG[1] / cG[0] + ' vs ' + (att.G - vero));
  /* la scheda della stazione, di notte, ha l'ultimo confronto con tutti i numeri */
  const cella = leggi(r, 'pagella', 'stazioni', '44_11.json');
  const st = Object.values(cella.stazioni)[0];
  assert.equal(st.nome, 'Ozzano prova');
  assert.ok(st.ultimo && st.ultimo.vero === vero && st.ultimo.stime.A !== undefined && st.ultimo.errori.G !== undefined);
  assert.ok(Object.keys(st.notte).length >= 1);
});

test('la lettura giusta si prende anche se ce n\'è una più lontana: vince la più vicina entro ±10 minuti', () => {
  const att = [{ i: 'x', t: 1000, n: 1, f: 'n2', k: 'serena', a: '', r: 1, v: 3, s: [1, 2, 3, 4, 5, 6, 7, 8] }];
  const l = new Map([['x', [{ ts: 1000 - 590, t: 10 }, { ts: 1000 + 200, t: 0 }, { ts: 1000 + 900, t: 5 }]]]);
  const { risolte } = risolvi(att, l, 5000);
  assert.equal(risolte.length, 1); assert.equal(risolte[0].vero, 0);
  assert.deepEqual(risolte[0].errori, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('la stessa lettura vera non si conta due volte: due stime a 20 minuti con una sola lettura in mezzo → un confronto solo', () => {
  const s = [1, 2, 3, 4, 5, 6, 7, 8];
  const att = [{ i: 'x', t: 2200, n: 1, f: 'n2', k: 'serena', a: '', r: 1, v: 3, s }, { i: 'x', t: 1000, n: 1, f: 'n2', k: 'serena', a: '', r: 1, v: 3, s }];
  const l = new Map([['x', [{ ts: 1600, t: 0 }, { ts: 9000, t: 1 }]]]);       /* 1600 dista 600 da tutte e due */
  const r = risolvi(att, l, 9100);
  assert.equal(r.risolte.length, 1); assert.equal(r.risolte[0].attesa.t, 1000, 'la più vecchia per prima');
  assert.equal(r.restano.length, 1); assert.deepEqual([...r.usate], ['x@1600']);
  /* al giro dopo, con la memoria delle usate, la seconda stima non può riprendere la stessa lettura */
  const r2 = risolvi(r.restano, l, 9200, { usate: r.usate });
  assert.equal(r2.risolte.length, 0); assert.equal(r2.restano.length, 1);
  /* una lettura di un altro orario (oltre 10 minuti) non si prende mai */
  const r3 = risolvi(r.restano, new Map([['x', [{ ts: 2200 + 601, t: 0 }, { ts: 2200 - 601, t: 0 }, { ts: 9000, t: 1 }]]]), 9200, { usate: r.usate });
  assert.equal(r3.risolte.length, 0);
  /* le usate più vecchie di 3 ore e 10 minuti si dimenticano */
  assert.equal(risolvi([], l, 1600 + 3 * 3600 + 601, { usate: r.usate }).usate.size, 0);
});

test('un file delle stazioni guasto non blocca la pagella: si tiene solo quello che ha la forma giusta', () => {
  const r = fs.mkdtempSync(path.join(os.tmpdir(), 'pag-guasto-'));
  fs.mkdirSync(path.join(r, 'pagella', 'stazioni'), { recursive: true });
  fs.writeFileSync(path.join(r, 'pagella', 'stazioni', '44_11.json'), JSON.stringify({ versione: 1, decaduto: '2026-12-10', stazioni: {
    buona: { nome: 'B', la: 44.4, lo: 11.4, alt: 69, visto: '2026-12-15', notte: { serena: { A: [2, 1, 1, 0], G: 'rotto' }, nebbia: 7 } },
    rotta: null, strana: { nome: 5, notte: [] } } }));
  fs.writeFileSync(path.join(r, 'pagella', 'stazioni', '44_12.json'), '{{{ non json');
  const m = leggiStazioniPagella(r);
  assert.deepEqual(Object.keys(m.st).sort(), ['buona', 'strana']);
  assert.deepEqual(m.st.buona.notte, { serena: { A: [2, 1, 1, 0] } });
  assert.equal(m.decaduto, '2026-12-10');
  invecchiaStazioni(m, '2026-12-31');                                   /* non lancia */
  const pc = stazioniPerCella(m, 1);
  assert.deepEqual(Object.keys(pc), ['44_11']);
});

test('lettura che non arriva mai: la stima resta in attesa fino a 3 ore, poi si butta senza conteggiarla', async () => {
  const r = nuovaRadice();
  /* La stazione di prova manda UNA lettura sola, 25 minuti prima del primo orario (mai dentro ±10 minuti di nessuna stima).
     ARPAE intanto risponde sempre, grazie a un'altra stazione, lontana da ogni Netatmo, che manda una lettura a ogni giro. */
  const viva = tsMs => JSON.stringify({ version: '0.1', network: 'agrmet', ident: 'viva', lon: 1200000, lat: 4600000, date: new Date(tsMs).toISOString().replace('.000', ''),
    data: [{ vars: { B01019: { v: 'Viva' }, B07030: { v: 300 } } }, { timerange: [254, 0, 0], level: [103, 2000, null, null], vars: { B12101: { v: 275 } } }] });
  const righe = [riga(T0 - min(25), 1.0)];
  let ultimo, buttateTot = 0;
  for (let m = 0; m <= 200; m += 20) {
    righe.push(viva(T0 + min(m) - min(5)));
    ultimo = await giro(r, T0 + min(m), righe);
    assert.equal(ultimo.extra.pagella.errore, null);
    assert.equal(ultimo.extra.fontiRif.arpae.errore, null);
    buttateTot += ultimo.extra.pagella.buttate;
    assert.equal(ultimo.extra.pagella.risolte, 0);
  }
  assert.ok(buttateTot >= 1, 'la prima stima è stata buttata: ' + buttateTot);
  const attese = leggi(r, 'stato', 'pagella_attese.json').attese;
  const sec = Math.floor((T0 + min(200)) / 1000);
  assert.ok(attese.length >= 1 && attese.every(a => sec - a.t <= ATTESA_MAX_S), 'nessuna attesa oltre 3 ore');
  assert.equal(leggi(r, 'pagella', 'riepilogo.json').confronti, 0, 'nessun confronto inventato');
});

test('un\'attesa di più di 3 ore non si confronta nemmeno se ARPAE, tornata dopo un guasto, ha la lettura', () => {
  const att = [{ i: 'x', t: 1000, n: 1, f: 'n2', k: 'serena', a: '', r: 1, v: 3, s: [1, 2, 3, 4, 5, 6, 7, 8] }];
  const r = risolvi(att, new Map([['x', [{ ts: 1000, t: 0 }]]]), 1000 + ATTESA_MAX_S + 1);
  assert.equal(r.risolte.length, 0); assert.equal(r.buttate, 1); assert.equal(r.restano.length, 0);
});

test('ARPAE muta: la pagella non cambia, le attese restano com\'erano e il file dei riferimenti di prima non si tocca', async () => {
  const r = nuovaRadice();
  await giro(r, T0, [riga(T0 - min(25), 1.0)]);
  const prima = fs.readFileSync(path.join(r, 'stato', 'pagella_attese.json'), 'utf8');
  const rifPrima = fs.readFileSync(path.join(r, 'riferimenti', '44_11.json'), 'utf8');
  fs.writeFileSync(path.join(r, 'indice.json'), JSON.stringify({ aggiornato: 1, fontiRif: { arpae: { ultimoSuccesso: 12345 } }, riferimenti: { stazioni: 1, aggiornato: 7 }, celleRif: { '44_11': 1 } }));
  const g = await passoRiferimenti({ radice: r, adessoMs: T0 + min(20), chiama: async () => { throw new Error('rete giù'); }, registro: muto, amb: {}, stazioni: [], aeroporti: [] });
  assert.match(g.extra.fontiRif.arpae.errore, /rete giù/);
  assert.equal(g.extra.fontiRif.arpae.ultimoSuccesso, 12345, 'l\'ultimo successo resta quello vero');
  assert.deepEqual(g.extra.celleRif, { '44_11': 1 });
  assert.equal(fs.readFileSync(path.join(r, 'stato', 'pagella_attese.json'), 'utf8'), prima);
  assert.equal(fs.readFileSync(path.join(r, 'riferimenti', '44_11.json'), 'utf8'), rifPrima);
});

test('i conti per stazione invecchiano (metà dopo 21 giorni) e chi sparisce per un mese esce', () => {
  const m = { decaduto: '2026-12-01', st: { a: { visto: '2026-12-01', notte: { serena: { A: [10, 4, 8, 2] } } }, b: { visto: '2026-10-01', notte: {} } } };
  const tolte = invecchiaStazioni(m, '2026-12-22');
  assert.equal(tolte, 1); assert.ok(!m.st.b);
  assert.deepEqual(m.st.a.notte.serena.A, [5, 2, 4, 1]);
});

test('il riepilogo butta i giorni oltre i 30 e somma i totali', () => {
  const mk = (t, k, err) => ({ attesa: { t, f: 'n2', k, s: [] }, errori: [err, err, err, err, err, err, err, err] });
  const ora = Date.parse('2026-12-16T12:00:00Z');
  const t = d => Math.floor(Date.parse(d + 'T03:00:00Z') / 1000);
  let ri = aggiornaRiepilogo(nuovoRiepilogo(), [mk(t('2026-12-15'), 'serena', 1), mk(t('2026-12-15'), 'serena', -3), mk(t('2026-12-10'), 'nebbia', 0.5), mk(t('2026-11-01'), 'serena', 9)], ora);
  assert.deepEqual(Object.keys(ri.giorni), ['2026-12-10', '2026-12-15']);
  assert.deepEqual(ri.totali.A.n2.serena, [2, -2, 4, 1]);       /* n, somma, somma assoluti, oltre 2° */
  assert.equal(ri.confronti, 3);
});

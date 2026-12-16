import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { leggiRiga, estraiRiga, nuovoLettore, perFileRiferimenti, scaricaArpae, rugiada } from '../ponte_arpae.mjs';

const testo = fs.readFileSync(new URL('./arpae_pezzo.jsonl', import.meta.url), 'utf8');
const ADESSO = Date.parse('2026-12-16T09:20:00Z');

test('il pezzo vero del file: stazioni, nome, quota, temperatura in °C, umidità, ritardo', () => {
  const l = nuovoLettore(ADESSO); l.aggiungi(testo);
  const { stazioni, conti } = l.fine();
  assert.equal(conti.rotte, 3, 'tre righe rotte, saltate');
  assert.equal(stazioni.length, 7, '6 stazioni scelte + 1 col pluviometro orario; quella con la sola pioggia non ha T e non conta');
  const rif = perFileRiferimenti(stazioni, ADESSO);
  const set = rif.find(r => r.nome === 'Settefonti');
  assert.ok(set, 'Settefonti c\'è');
  assert.ok(set.id.startsWith('arpae:simnbo:'));
  assert.equal(set.alt, 321);
  assert.ok(set.t > -30 && set.t < 40, 'temperatura in gradi, non in kelvin: ' + set.t);
  assert.equal(set.ts, Math.floor(Date.parse('2026-12-16T09:00:00Z') / 1000));
  assert.equal(set.ritardo, 20);
  assert.ok(Number.isFinite(set.um));
  assert.ok(set.td === undefined || Number.isFinite(set.td));
  for (const r of rif) assert.ok(r.la > 43 && r.la < 46 && r.lo > 10 && r.lo < 13, 'coordinate in gradi: ' + r.la + ',' + r.lo);
});

test('tutte le letture di temperatura si tengono (servono alla pagella), in ordine di tempo', () => {
  const l = nuovoLettore(ADESSO); l.aggiungi(testo);
  const s = l.fine().stazioni.find(x => x.nome === 'Mezzolara');
  assert.ok(s.letture.length >= 4);
  for (let i = 1; i < s.letture.length; i++) assert.ok(s.letture[i].ts > s.letture[i - 1].ts);
});

test('leggere a pezzi dà lo stesso risultato che leggere tutto (anche tagliando a metà una riga)', () => {
  const a = nuovoLettore(ADESSO); a.aggiungi(testo);
  const b = nuovoLettore(ADESSO);
  for (let i = 0; i < testo.length; i += 997) b.aggiungi(testo.slice(i, i + 997));
  assert.deepEqual(perFileRiferimenti(b.fine().stazioni, ADESSO), perFileRiferimenti(a.fine().stazioni, ADESSO));
});

test('righe rotte: niente eccezioni, niente stazioni inventate', () => {
  for (const r of ['', '   ', 'non json', '{"troncata": ', '[]', '{"network":"x"}', '{"network":"x","lat":1,"lon":2,"date":"ieri","data":[]}',
                   '{"network":"x","lat":1,"lon":2,"date":"2026-12-16T09:00:00Z","data":"no"}']) assert.equal(leggiRiga(r), null, r);
  const l = nuovoLettore(ADESSO); l.aggiungi('{{{\n{"x":1}\n');
  assert.equal(l.fine().stazioni.length, 0);
});

test('valori impossibili si scartano (kelvin a zero, umidità 250, vento negativo)', () => {
  const x = estraiRiga({ data: [{ level: [103, 2000, null, null], timerange: [254, 0, 0], vars: { B12101: { v: 0 }, B13003: { v: 250 } } },
                                 { level: [103, 10000, null, null], timerange: [254, 0, 0], vars: { B11002: { v: -4 } } }] });
  assert.ok(Number.isNaN(x.t)); assert.ok(Number.isNaN(x.um)); assert.ok(Number.isNaN(x.vento));
});

test('livello e unità: 2 m = 2000 mm, kelvin → °C, vento a 10 m in m/s → km/h, pioggia solo se è un accumulo di un\'ora', () => {
  const o = { network: 'agrmet', ident: null, lon: 1146800, lat: 4444200, date: '2026-12-16T09:00:00Z', data: [
    { vars: { B01019: { v: ' Prova ' }, B07030: { v: 70.0 } } },
    { level: [103, 2000, null, null], timerange: [254, 0, 0], vars: { B12101: { v: 274.15 }, B13003: { v: 90 } } },
    { level: [103, 1500, null, null], timerange: [254, 0, 0], vars: { B12101: { v: 300 } } },
    { level: [103, 10000, null, null], timerange: [254, 0, 0], vars: { B11002: { v: 5 } } },
    { level: [1, null, null, null], timerange: [1, 0, 900], vars: { B13011: { v: 9 } } },
    { level: [1, null, null, null], timerange: [1, 0, 3600], vars: { B13011: { v: 1.2 } } }] };
  const l = nuovoLettore(ADESSO); l.aggiungi(JSON.stringify(o) + '\n');
  const [r] = perFileRiferimenti(l.fine().stazioni, ADESSO);
  assert.equal(r.nome, 'Prova'); assert.equal(r.alt, 70); assert.equal(r.t, 1); assert.equal(r.um, 90);
  assert.equal(r.vento, 18); assert.equal(r.pio, 1.2); assert.equal(r.tsp, r.ts); assert.equal(r.ritardo, 20);
  assert.equal(r.lo, 11.468); assert.equal(r.la, 44.442);
  assert.ok(r.tdCalcolata && Math.abs(r.td - rugiada(1, 90)) < 0.06, 'rugiada calcolata con Magnus');
});

test('la pioggia oraria sta in una riga sua, alle ore piene: si prende l\'ultima col suo orario, e si dimentica dopo 90 minuti', () => {
  const o = (data, dati) => JSON.stringify({ network: 'simnbo', ident: null, lon: 1146800, lat: 4444200, date: data, data: [{ vars: { B01019: { v: 'P' } } }].concat(dati) });
  const T = (k, um) => ({ level: [103, 2000, null, null], timerange: [254, 0, 0], vars: { B12101: { v: k }, B13003: { v: um } } });
  const P = mm => ({ level: [1, null, null, null], timerange: [1, 0, 3600], vars: { B13011: { v: mm } } });
  const righe = [o('2026-12-16T08:00:00Z', [T(275, 80), P(0.4)]), o('2026-12-16T08:30:00Z', [T(276, 80)]), o('2026-12-16T09:00:00Z', [P(2.2)]), o('2026-12-16T09:15:00Z', [T(277, 80)])];
  const l = nuovoLettore(Date.parse('2026-12-16T09:20:00Z')); l.aggiungi(righe.join('\n') + '\n');
  const [r] = perFileRiferimenti(l.fine().stazioni, Date.parse('2026-12-16T09:20:00Z'));
  assert.equal(r.t, 3.9); assert.equal(r.ts, Date.parse('2026-12-16T09:15:00Z') / 1000);
  assert.equal(r.pio, 2.2); assert.equal(r.tsp, Date.parse('2026-12-16T09:00:00Z') / 1000);
  const l2 = nuovoLettore(Date.parse('2026-12-16T10:35:00Z')); l2.aggiungi(righe.join('\n') + '\n');
  const [r2] = perFileRiferimenti(l2.fine().stazioni, Date.parse('2026-12-16T10:35:00Z'));
  assert.equal(r2.pio, undefined, 'pioggia di un\'ora finita da 95 minuti: fuori'); assert.equal(r2.tsp, undefined);
});

test('letture più vecchie di 90 minuti non entrano nel file dei riferimenti', () => {
  const l = nuovoLettore(Date.parse('2026-12-16T11:00:00Z')); l.aggiungi(testo);
  assert.equal(perFileRiferimenti(l.fine().stazioni, Date.parse('2026-12-16T11:00:00Z')).length, 0);
});

const risposta = (corpo, stato = 200) => async () => new Response(corpo, { status: stato });
test('scarica: file buono, HTTP 500, file vuoto, file corrotto, file troppo grande, file fermo', async () => {
  const ok = await scaricaArpae(risposta(testo), ADESSO);
  assert.equal(ok.stazioni.length, 7);
  await assert.rejects(scaricaArpae(risposta('x', 500), ADESSO), /HTTP 500/);
  await assert.rejects(scaricaArpae(risposta(''), ADESSO), /vuoto/);
  await assert.rejects(scaricaArpae(risposta('{{{\n'.repeat(50)), ADESSO), /corrotto/);
  await assert.rejects(scaricaArpae(risposta(testo), ADESSO, { pesoMax: 1000 }), /più grande/);
  await assert.rejects(scaricaArpae(risposta(testo), Date.parse('2026-12-16T15:00:00Z')), /non è aggiornato/);
  await assert.rejects(scaricaArpae(async () => { throw new Error('rete giù'); }, ADESSO), /rete giù/);
  /* il controllo del tempo del chiamante vale anche mentre si legge il file, pezzo per pezzo */
  let pezzi = 0;
  await assert.rejects(scaricaArpae(risposta(testo), ADESSO, { controlla: () => { if (++pezzi >= 1) throw new Error('tempo scaduto'); } }), /tempo scaduto/);
});

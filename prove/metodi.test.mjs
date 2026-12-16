import test from 'node:test';
import assert from 'node:assert/strict';
import { calcolaMetodi, tipoNotte, giornoONotte, percentile, mediana, rugiadaMagnus } from '../ponte_pagella_metodi.mjs';
import { PUNTO, NETATMO, REP, AEROPORTI, ATTESI, TS } from './caso16dic.mjs';

const vicino = (a, b, tol = 0.05) => assert.ok(Math.abs(a - b) <= tol, a + ' ≠ ' + b);

test('il caso di prova vero del 16/12/2026 05:28:03 UTC (Ozzano): tutti i numeri attesi entro 0,05', () => {
  const m = calcolaMetodi(PUNTO, NETATMO, REP, AEROPORTI);
  assert.equal(m.notte, true);
  vicino(m.sole, -13, 0.1);
  assert.equal(m.vicine, 14);
  vicino(m.rif, ATTESI.rif);
  for (const k of ['G', 'A', 'B1', 'B2', 'C', 'D', 'E']) vicino(m[k], ATTESI[k]);
  console.log('   numeri:', JSON.stringify({ rif: m.rif, G: m.G, A: m.A, B1: m.B1, B2: m.B2, C: m.C, D: m.D, E: m.E }), '· vero −0,3');
});

test('nessuna stazione: tutto null, niente eccezioni', () => {
  const m = calcolaMetodi(PUNTO, [], REP, AEROPORTI);
  assert.equal(m.vicine, 0); assert.equal(m.G, null); assert.equal(m.A, null); assert.equal(m.R, m.rif);
  assert.equal(calcolaMetodi(PUNTO, undefined, undefined, undefined).A, null);
});

test('stazioni troppo lontane o vecchie non contano', () => {
  const lontane = NETATMO.map(s => ({ ...s, la: s.la + 1 }));
  assert.equal(calcolaMetodi(PUNTO, lontane, REP, AEROPORTI).vicine, 0);
  const vecchie = NETATMO.map(s => ({ ...s, ts: TS - 46 * 60 }));
  assert.equal(calcolaMetodi(PUNTO, vecchie, REP, AEROPORTI).vicine, 0);
  const quasi = NETATMO.map(s => ({ ...s, ts: TS - 44 * 60 }));
  assert.equal(calcolaMetodi(PUNTO, quasi, REP, AEROPORTI).vicine, 14);
});

test('senza aeroporto: niente soglia e niente tetto (la grezza e A coincidono con la mediana corretta)', () => {
  const m = calcolaMetodi(PUNTO, NETATMO, REP, []);
  assert.equal(m.rif, null); assert.equal(m.R, null);
  assert.equal(m.G, 2.5);
  assert.ok(Number.isFinite(m.A) && Number.isFinite(m.B1) && Number.isFinite(m.B2));
  assert.ok(m.A > 2.5, 'senza tetto, l\'app alza le basse: ' + m.A);
  assert.equal(tipoNotte(PUNTO, []), 'senza');
});

test('aeroporto troppo lontano (oltre 40 km) o letto da più di 90 minuti: come senza', () => {
  assert.equal(calcolaMetodi(PUNTO, NETATMO, REP, [{ ...AEROPORTI[0], la: 45.2 }]).rif, null);
  assert.equal(calcolaMetodi(PUNTO, NETATMO, REP, [{ ...AEROPORTI[0], ts: TS - 91 * 60 }]).rif, null);
  assert.notEqual(calcolaMetodi(PUNTO, NETATMO, REP, [{ ...AEROPORTI[0], ts: TS - 89 * 60 }]).rif, null);
});

test('senza umidità: D vale B2; con meno di 4 umidità, D vale B2', () => {
  const senzaUm = NETATMO.map(s => ({ ...s, um: undefined }));
  const m = calcolaMetodi(PUNTO, senzaUm, REP, AEROPORTI);
  assert.equal(m.D, m.B2);
  const tre = NETATMO.map((s, i) => (i < 3 ? s : { ...s, um: undefined }));
  assert.equal(calcolaMetodi(PUNTO, tre, REP, AEROPORTI).D, calcolaMetodi(PUNTO, tre, REP, AEROPORTI).B2);
});

test('senza reputazione: corretta = t, C e E ricadono su B2 (nessuna «esposta»)', () => {
  const m = calcolaMetodi(PUNTO, NETATMO, {}, AEROPORTI);
  assert.equal(m.C, m.B2);
  assert.equal(m.A, m.B1, 'senza f, alzare o no è lo stesso');
  assert.ok(Number.isFinite(m.G) && Number.isFinite(m.A));
});

test('reputazione non solida (q < 0,25 o poche notti): non conta, come senza', () => {
  const debole = Object.fromEntries(Object.entries(REP).map(([k, v]) => [k, { ...v, q: 0.2 }]));
  assert.deepEqual(calcolaMetodi(PUNTO, NETATMO, debole, AEROPORTI), calcolaMetodi(PUNTO, NETATMO, {}, AEROPORTI));
  const poche = Object.fromEntries(Object.entries(REP).map(([k, v]) => [k, { ...v, n: 4 }]));
  assert.deepEqual(calcolaMetodi(PUNTO, NETATMO, poche, AEROPORTI), calcolaMetodi(PUNTO, NETATMO, {}, AEROPORTI));
});

test('di giorno B1, B2, C, D ed E valgono come A', () => {
  const tsGiorno = Math.floor(Date.parse('2026-12-16T11:00:00Z') / 1000);   /* mezzogiorno circa */
  const p = { ...PUNTO, ts: tsGiorno };
  const m = calcolaMetodi(p, NETATMO.map(s => ({ ...s, ts: tsGiorno - 300 })), REP, AEROPORTI.map(a => ({ ...a, ts: tsGiorno - 600 })));
  assert.equal(m.notte, false);
  for (const k of ['B1', 'B2', 'C', 'D', 'E']) assert.equal(m[k], m.A);
});

test('giorno e notte: alba (sole sotto 8° e in salita) è notte; tramonto +60 minuti è ancora giorno', () => {
  const t = s => Math.floor(Date.parse(s) / 1000);
  assert.equal(giornoONotte(44.44, 11.47, t('2026-12-16T05:28:03Z')).giorno, false);     /* notte fonda */
  assert.equal(giornoONotte(44.44, 11.47, t('2026-12-16T07:00:00Z')).giorno, false);     /* alba: sole basso e in salita */
  assert.equal(giornoONotte(44.44, 11.47, t('2026-12-16T11:00:00Z')).giorno, true);
  /* tramonto a Bologna il 16/12 ≈ 15:49 UTC */
  assert.equal(giornoONotte(44.44, 11.47, t('2026-12-16T15:30:00Z')).giorno, true);      /* sole basso ma in discesa: giorno */
  assert.equal(giornoONotte(44.44, 11.47, t('2026-12-16T16:20:00Z')).giorno, true);      /* 30 minuti dopo il tramonto */
  assert.equal(giornoONotte(44.44, 11.47, t('2026-12-16T17:30:00Z')).giorno, false);     /* ormai notte */
});

test('tipo di notte dal METAR: serena e calma · nebbia · coperta o ventosa · senza aeroporto', () => {
  const a = (grezzo, extra = {}) => [{ ...AEROPORTI[0], grezzo, ...extra }];
  assert.equal(tipoNotte(PUNTO, a('METAR LIPE 160520Z 00000KT CAVOK 02/01 Q1030')), 'serena');
  assert.equal(tipoNotte(PUNTO, a('METAR LIPE 160520Z 03005KT 9999 FEW040 02/01 Q1030')), 'serena');
  assert.equal(tipoNotte(PUNTO, a('METAR LIPE 160520Z 03006KT CAVOK 02/01 Q1030')), 'coperta');      /* 6 nodi: ventosa */
  assert.equal(tipoNotte(PUNTO, a('METAR LIPE 160520Z 03003KT 9999 SCT040 02/01 Q1030')), 'coperta');
  assert.equal(tipoNotte(PUNTO, a('METAR LIPE 160520Z 03003KT 9999 NSC 02/01 Q1030')), 'serena');
  assert.equal(tipoNotte(PUNTO, a('METAR LIPE 160520Z VRB02KT 3000 BR FEW002 02/02 Q1030')), 'nebbia');
  assert.equal(tipoNotte(PUNTO, a('METAR LIPE 160520Z 00000KT 0200 FG VV001 02/02 Q1030')), 'nebbia');
  assert.equal(tipoNotte(PUNTO, a('METAR LIPE 160520Z 00000KT 0200 MIFG NSC 02/02 Q1030')), 'nebbia');
  assert.equal(tipoNotte(PUNTO, a('METAR LIPE 160520Z 00000KT 9999 OVC008 02/02 Q1030')), 'coperta');
  assert.equal(tipoNotte(PUNTO, a('', { wx: 'BR', vento: 0 })), 'nebbia');
  assert.equal(tipoNotte(PUNTO, [{ ...AEROPORTI[0], la: 46.5 }]), 'senza');                            /* oltre 60 km */
  assert.equal(tipoNotte(PUNTO, [{ ...AEROPORTI[0], ts: TS - 3 * 3600 }]), 'senza');                   /* METAR vecchio */
});

test('percentile = posto floor(p × (n − 1)); mediana e Magnus', () => {
  assert.equal(percentile([5, 1, 4, 2, 3, 9, 8, 7, 6, 10, 12, 11], 0.2), 3);    /* n=12 → posto 2 */
  assert.equal(percentile([1, 2, 3, 4, 5], 0.25), 2);                            /* posto 1 */
  assert.equal(mediana([1, 3, 2]), 2); assert.equal(mediana([1, 2, 3, 4]), 2.5);
  vicino(rugiadaMagnus(10, 100), 10, 0.01); assert.ok(rugiadaMagnus(10, 50) < 1);
});

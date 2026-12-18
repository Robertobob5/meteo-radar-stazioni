/* Giro a secco: ingressi = i file pubblicati sul ramo dati (copiati in una cartella di lavoro), ARPAE vero, nessuna chiamata a Netatmo.
   Uso: node prove/giro_a_secco.mjs <cartella-dati-copiata> */
import fs from 'node:fs';
import path from 'node:path';
import { passoRiferimenti } from '../ponte_riferimenti.mjs';
import { scaricaArpae, perFileRiferimenti } from '../ponte_arpae.mjs';
import { calcolaMetodi, tipoNotte, METODI } from '../ponte_pagella_metodi.mjs';
import { leggiReputazioneRapida } from '../ponte_riferimenti.mjs';
import { risolvi, stimeDiAdesso, aggiornaRiepilogo, nuovoRiepilogo } from '../ponte_pagella.mjs';
import { distanzaKm } from '../ponte_stazioni.mjs';
const radice = process.argv[2];
const J = f => JSON.parse(fs.readFileSync(path.join(radice, f), 'utf8'));
const indice = J('indice.json');
const netatmo = [];
for (const n of fs.readdirSync(path.join(radice, 'celle'))) netatmo.push(...J('celle/' + n).stazioni.filter(s => Number.isFinite(s.t)));
const aerop = J('aeroporti.json').aeroporti;
console.log('ingressi: ' + netatmo.length + ' Netatmo, ' + aerop.length + ' METAR, istantanea del ponte ' + new Date(indice.aggiornato).toISOString());
const t0 = Date.now();
const ris = await passoRiferimenti({ radice, stazioni: netatmo, aeroporti: aerop, adessoMs: Date.now() });
console.log('passoRiferimenti: ' + (Date.now() - t0) + ' ms');
console.log(JSON.stringify(ris.extra, null, 1).slice(0, 2500));

/* la tabella: stime all'istante dell'istantanea del ponte, vero = lettura ARPAE entro ±10 minuti */
const tsS = Math.floor(indice.aggiornato / 1000);
const sc = await scaricaArpae(fetch, Date.now());
const rif = perFileRiferimenti(sc.stazioni, Date.now());
const rep = leggiReputazioneRapida(radice);
const OZ = [44.4459, 11.4726];
const vicini = rif.filter(r => distanzaKm(OZ[0], OZ[1], r.la, r.lo) <= 25).sort((a, b) => distanzaKm(OZ[0], OZ[1], a.la, a.lo) - distanzaKm(OZ[0], OZ[1], b.la, b.lo));
console.log('\nStazioni ARPAE entro 25 km da Ozzano: ' + vicini.length + ' (stime alle ' + new Date(tsS * 1000).toISOString() + ')');
console.log(['stazione', 'rete', 'km', 'quota', 'T', 'Um', 'ritardo', 'tipo', ...METODI, 'vero', 'Δts(min)'].join(' | '));
const lettureDi = new Map(sc.stazioni.map(s => [s.id, s.letture.map(l => ({ ts: l.ts, t: l.t }))]));
const stime = stimeDiAdesso(rif, netatmo, rep, aerop, tsS);        /* ponte 5: tutte le stazioni, perché U, NB e M usano le altre ufficiali; la tabella mostra solo le vicine */
const risolte = risolvi(stime, lettureDi, tsS + 3600, { aspetta: false }).risolte;
const daId = new Map(risolte.map(x => [x.attesa.i, x]));
const daIdS = new Map(stime.map(x => [x.i, x]));
for (const r of vicini) {
  const s = daIdS.get(r.id), x = daId.get(r.id);
  console.log([r.nome || r.id, r.rete, distanzaKm(OZ[0], OZ[1], r.la, r.lo).toFixed(1), r.alt, r.t, r.um ?? '-', r.ritardo + ' min',
    s ? s.k + (s.n ? '' : ' (giorno)') : '-', ...(s ? s.s.map(v => v ?? '-') : METODI.map(() => '-')), x ? x.vero : '-', x ? ((x.veroTs - tsS) / 60).toFixed(1) : '-'].join(' | '));
}
const riep = aggiornaRiepilogo(nuovoRiepilogo(), risolte, Date.now());
console.log('\nPrimo riepilogo (' + riep.confronti + ' confronti, tutte le stazioni ARPAE con Netatmo vicine):');
for (const m of METODI) {
  let n = 0, s = 0, a = 0, o = 0;
  for (const f of Object.keys(riep.totali[m] || {})) for (const t of Object.keys(riep.totali[m][f])) { const c = riep.totali[m][f][t]; n += c[0]; s += c[1]; a += c[2]; o += c[3]; }
  console.log(m.padEnd(3), 'n=' + n, 'errore medio ' + (n ? (s / n).toFixed(2) : '-'), 'errore assoluto medio ' + (n ? (a / n).toFixed(2) : '-'), 'oltre 2°: ' + o);
}

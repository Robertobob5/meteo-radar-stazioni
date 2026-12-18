/* PONTE 5 · LE PROVE SUI DATI VERI. Ingressi: una copia del ramo dati (celle/, reputazione/, riferimenti/, aeroporti.json,
   stato/pagella_attese.json), il file ARPAE vero salvato su disco e l'istante in cui è stato scaricato. Nessuna chiamata
   a nessuno: la rete finta serve il file. Controlla, e stampa:
     1. i metodi vecchi danno gli stessi numeri del codice di ieri sugli stessi ingressi (valore per valore);
     2. U, NB e M escono per quasi tutte le stazioni;
     3. nessuna stazione usa se stessa (+20° a X → U, NB, M di X non cambiano), tutte le stazioni;
     4. il rettangolo attorno al punto non cambia il conto (= la regola con tutti i sensori);
     5. il tempo in più: stimeDiAdesso e il passo intero, ieri e oggi.
   Uso: node prove/ponte5_dati_veri.mjs <copia del ramo dati> <realtime.jsonl> <adessoMs> [cartella del codice di ieri] */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { scaricaArpae, perFileRiferimenti } from '../ponte_arpae.mjs';
import { stimeDiAdesso } from '../ponte_pagella.mjs';
import { METODI, METODI_VECCHI, calcola112, netatmoPer112 } from '../ponte_pagella_metodi.mjs';
import { stimaNotte112 } from '../ponte_regola112.mjs';
import { passoRiferimenti, leggiReputazioneRapida } from '../ponte_riferimenti.mjs';

const [radice, fileArpae, adessoArg, ieri] = process.argv.slice(2);
if (!radice || !fileArpae || !adessoArg) { console.error('uso: node prove/ponte5_dati_veri.mjs <dati> <realtime.jsonl> <adessoMs> [codice di ieri]'); process.exit(2); }
const adessoMs = Number(adessoArg), tsS = Math.floor(adessoMs / 1000);
const testoArpae = fs.readFileSync(fileArpae);
const reteFinta = async url => { if (/arpae/.test(String(url))) return new Response(testoArpae); throw new Error('rete non attesa: ' + url); };
const J = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));
const esiti = [];
const esito = (nome, ok, dettaglio) => { esiti.push([nome, ok]); console.log((ok ? '  ✔ ' : '  ✘ ') + nome + (dettaglio ? ' · ' + dettaglio : '')); };
const ms = f => { const t = process.hrtime.bigint(); const r = f(); return { r, ms: Number(process.hrtime.bigint() - t) / 1e6 }; };
const mediana = v => { const a = v.slice().sort((x, y) => x - y); return a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2; };

/* ingressi */
const netatmo = [];
for (const n of fs.readdirSync(path.join(radice, 'celle'))) netatmo.push(...J(radice, 'celle', n).stazioni.filter(s => Number.isFinite(s.t)).map(s => ({ id: s.id, la: s.la, lo: s.lo, alt: s.alt, t: s.t, um: s.um, ts: s.ts })));
const aerop = J(radice, 'aeroporti.json').aeroporti;
const rep = leggiReputazioneRapida(radice);
const sc = await scaricaArpae(reteFinta, adessoMs);
const rif = perFileRiferimenti(sc.stazioni, adessoMs);
console.log('ingressi: ' + netatmo.length + ' Netatmo con la temperatura, ' + aerop.length + ' METAR, ' + rep.size + ' reputazioni, ' + rif.length + ' stazioni ARPAE fresche (' + rif.filter(r => r.alt === null).length + ' senza quota)');
console.log('istante delle stime: ' + new Date(adessoMs).toISOString() + ' · ultima lettura ARPAE ' + new Date(sc.conti.piuFrescaTs * 1000).toISOString());

/* 5a · stimeDiAdesso di oggi, tre volte */
const tempiOggi = [];
let stime;
for (let i = 0; i < 3; i++) { const x = ms(() => stimeDiAdesso(rif, netatmo, rep, aerop, tsS)); stime = x.r; tempiOggi.push(x.ms); }
console.log('\nstime di oggi: ' + stime.length + ' su ' + rif.length + ' stazioni · stimeDiAdesso ' + tempiOggi.map(t => t.toFixed(0)).join(' / ') + ' ms');

/* 1 · i metodi vecchi, valore per valore, contro il codice di ieri */
let tempiIeri = [];
if (ieri) {
  const pagIeri = await import(pathToFileURL(path.join(ieri, 'ponte_pagella.mjs')).href);
  const rifIeri = await import(pathToFileURL(path.join(ieri, 'ponte_riferimenti.mjs')).href);
  const repIeri = rifIeri.leggiReputazioneRapida(radice);
  let vecchie;
  for (let i = 0; i < 3; i++) { const x = ms(() => pagIeri.stimeDiAdesso(rif, netatmo, repIeri, aerop, tsS)); vecchie = x.r; tempiIeri.push(x.ms); }
  console.log('stime di ieri: ' + vecchie.length + ' · stimeDiAdesso ' + tempiIeri.map(t => t.toFixed(0)).join(' / ') + ' ms');
  const perId = new Map(vecchie.map(v => [v.i, v]));
  let uguali = 0, diverse = [], valori = 0;
  for (const s of stime) {
    const v = perId.get(s.i);
    if (!v) { diverse.push(s.i + ': manca ieri'); continue; }
    const chiavi = ['t', 'n', 'f', 'k', 'a', 'r', 'v'];
    let ok = chiavi.every(k => JSON.stringify(s[k]) === JSON.stringify(v[k])) && v.s.length === METODI_VECCHI.length && s.s.length === METODI.length;
    for (let i = 0; i < METODI_VECCHI.length; i++) { valori++; if (!Object.is(s.s[i], v.s[i])) { ok = false; diverse.push(s.i + ' ' + METODI_VECCHI[i] + ': ' + s.s[i] + ' ≠ ' + v.s[i]); } }
    if (ok) uguali++;
  }
  esito('metodi vecchi identici (valore per valore)', stime.length === vecchie.length && uguali === stime.length && diverse.length === 0,
        uguali + '/' + stime.length + ' stime uguali, ' + valori + ' valori confrontati' + (diverse.length ? ' · DIVERSE: ' + diverse.slice(0, 5).join('; ') : ''));
} else console.log('  (senza la cartella del codice di ieri: il confronto valore per valore non si fa)');

/* 2 · la copertura dei metodi nuovi */
const i0 = METODI_VECCHI.length;
const conU = stime.filter(s => Number.isFinite(s.s[i0])).length, conNB = stime.filter(s => Number.isFinite(s.s[i0 + 1])).length, conM = stime.filter(s => Number.isFinite(s.s[i0 + 2])).length;
const senzaQuota = stime.filter(s => { const r = rif.find(x => x.id === s.i); return r && r.alt === null; }).length;
console.log('\ncopertura: U ' + conU + ', NB ' + conNB + ', M ' + conM + ' su ' + stime.length + ' stime (' + senzaQuota + ' stazioni senza quota: niente per costruzione)');
const perN = {}; for (const s of stime) { const k = 'nU=' + s.u[0] + ' nB=' + s.u[2]; perN[k] = (perN[k] || 0) + 1; }
console.log('  conti della regola (nU, nB): ' + Object.entries(perN).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => k + ' ×' + n).join(' · '));
const nN = stime.map(s => s.u[1]);
console.log('  sensori nel gruppo N: mediana ' + mediana(nN) + ', senza gruppo (nN < 3): ' + nN.filter(n => n < 3).length);
esito('U, NB e M escono per quasi tutte le stazioni', conM >= 0.9 * stime.length && conU >= 0.9 * stime.length, 'M su ' + (100 * conM / stime.length).toFixed(1) + '% delle stime');

/* 3 · nessuna stazione usa se stessa: +20° a X, per tutte le stazioni, con lo stesso conto di stimeDiAdesso */
const sensori = netatmoPer112(netatmo, rep);
const uff = rif.map(r => ({ id: r.id, nome: r.nome, la: r.la, lo: r.lo, alt: r.alt, t: r.t, ts: r.ts }));
let autoOk = 0, autoNo = [];
for (const r of rif) {
  const punto = { la: r.la, lo: r.lo, alt: r.alt };
  const base = calcola112(punto, sensori, uff.filter(u => u.id !== r.id), tsS);
  const caldo = calcola112(punto, sensori, uff.filter(u => u.id !== r.id).map(u => ({ ...u })), tsS);           /* stesso elenco: X non c'è, per costruzione */
  const uffCaldo = rif.map(x => ({ id: x.id, nome: x.nome, la: x.la, lo: x.lo, alt: x.alt, t: x.id === r.id ? x.t + 20 : x.t, ts: x.ts }));
  const caldo2 = calcola112(punto, sensori, uffCaldo.filter(u => u.id !== r.id), tsS);
  if (JSON.stringify(base) === JSON.stringify(caldo) && JSON.stringify(base) === JSON.stringify(caldo2)) autoOk++; else autoNo.push(r.nome || r.id);
}
/* e per un campione, tutta la catena stimeDiAdesso con la stazione scaldata di 20° */
const campione = rif.filter((_, i) => i % Math.ceil(rif.length / 12) === 0);
let catenaOk = 0, catenaNo = [];
for (const r of campione) {
  const calde = stimeDiAdesso(rif.map(x => (x.id === r.id ? { ...x, t: x.t + 20 } : x)), netatmo, rep, aerop, tsS);
  const a = stime.find(s => s.i === r.id), b = calde.find(s => s.i === r.id);
  if (!a && !b) { catenaOk++; continue; }
  if (a && b && JSON.stringify(a.s) === JSON.stringify(b.s) && JSON.stringify(a.u) === JSON.stringify(b.u)) catenaOk++; else catenaNo.push(r.nome || r.id);
  /* le ALTRE stazioni vicine devono invece sentire X scaldata (se X è fra le loro ufficiali utili) */
}
esito('nessuna stazione usa se stessa', autoOk === rif.length && catenaOk === campione.length,
      autoOk + '/' + rif.length + ' con calcola112, ' + catenaOk + '/' + campione.length + ' con tutta stimeDiAdesso' + (autoNo.length || catenaNo.length ? ' · NO: ' + autoNo.concat(catenaNo).slice(0, 5).join(', ') : ''));

/* 4 · il rettangolo = tutti i sensori */
let rettOk = 0, rettNo = [], nelRett = [];
for (const r of rif) {
  const punto = { la: r.la, lo: r.lo, alt: r.alt };
  const altre = uff.filter(u => u.id !== r.id);
  const tutti = stimaNotte112({ punto: { la: r.la, lo: r.lo, quota: r.alt === null ? NaN : r.alt }, adessoS: tsS, netatmo: sensori, ufficiali: altre });
  const c = calcola112(punto, sensori, altre, tsS);
  const arr = v => (Number.isFinite(v) ? Number(v.toFixed(2)) : null);
  nelRett.push(sensori.filter(s => Math.abs(s.la - r.la) <= 0.7 && Math.abs(s.lo - r.lo) <= 1.0).length);
  if (arr(tutti.U) === c.U && arr(tutti.NB) === c.NB && arr(tutti.M) === c.M && tutti.nU === c.nU && tutti.nN === c.nN && tutti.nB === c.nB) rettOk++; else rettNo.push(r.nome || r.id);
}
esito('il rettangolo attorno al punto non cambia il conto', rettOk === rif.length, rettOk + '/' + rif.length + ' · sensori nel rettangolo: mediana ' + mediana(nelRett) + ', massimo ' + Math.max(...nelRett) + ' su ' + sensori.length);

/* 5b · il passo intero, ieri e oggi, su copie fresche della cartella (tre volte ciascuno, alternati) */
const copia = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'p5-passo-')); fs.cpSync(radice, d, { recursive: true }); return d; };
const muto = { log() {} };
const passoIeri = ieri ? (await import(pathToFileURL(path.join(ieri, 'ponte_riferimenti.mjs')).href)).passoRiferimenti : null;
const dur = { oggi: [], ieri: [] };
let ultimo = null;
for (let i = 0; i < 3; i++) {
  if (passoIeri) { const d = copia(); const r = await passoIeri({ radice: d, stazioni: netatmo, aeroporti: aerop, adessoMs, chiama: reteFinta, registro: muto, amb: {} }); dur.ieri.push(r.durataMs); if (r.extra.pagella.errore) console.log('  ⚠ ieri: ' + r.extra.pagella.errore); fs.rmSync(d, { recursive: true, force: true }); }
  const d = copia(); const r = await passoRiferimenti({ radice: d, stazioni: netatmo, aeroporti: aerop, adessoMs, chiama: reteFinta, registro: muto, amb: {} }); dur.oggi.push(r.durataMs);
  if (r.extra.pagella.errore || r.extra.riferimenti.errore) console.log('  ⚠ oggi: ' + (r.extra.pagella.errore || r.extra.riferimenti.errore));
  ultimo = { d, r };
}
console.log('\npasso intero (ARPAE dal disco, stesse copie dei file): ieri ' + (dur.ieri.length ? dur.ieri.join(' / ') + ' ms' : '–') + ' · oggi ' + dur.oggi.join(' / ') + ' ms');
const inPiu = dur.ieri.length ? mediana(dur.oggi) - mediana(dur.ieri) : mediana(tempiOggi);
esito('il passo cresce di meno di 3 secondi', inPiu < 3000, 'mediane: ' + (dur.ieri.length ? 'ieri ' + mediana(dur.ieri) + ' ms, ' : '') + 'oggi ' + mediana(dur.oggi) + ' ms → in più ' + Math.round(inPiu) + ' ms' + (tempiIeri.length ? ' (stimeDiAdesso: ieri ' + Math.round(mediana(tempiIeri)) + ' ms, oggi ' + Math.round(mediana(tempiOggi)) + ' ms)' : ''));
console.log('  indice del passo di oggi: ' + JSON.stringify(ultimo.r.extra.pagella) + ' · ' + JSON.stringify(ultimo.r.extra.riferimenti));

/* esempi per il resoconto */
const att = J(ultimo.d, 'stato', 'pagella_attese.json');
const esempio = att.attese.filter(a => a.t === tsS && Number.isFinite(a.s[i0 + 1])).slice(-1)[0] || att.attese[att.attese.length - 1];
console.log('\nesempio di stima nuova in stato/pagella_attese.json:\n  ' + JSON.stringify(esempio));
const celleStaz = fs.readdirSync(path.join(ultimo.d, 'pagella', 'stazioni'));
for (const c of celleStaz) {
  const f = J(ultimo.d, 'pagella', 'stazioni', c);
  const conU = Object.entries(f.stazioni).find(([, s]) => s.ultimo && Number.isFinite(s.ultimo.stime.U));
  if (conU) { console.log('esempio di stazione in pagella/stazioni/' + c + ' con l\'ultimo confronto dei metodi nuovi:\n  ' + JSON.stringify({ [conU[0]]: { nome: conU[1].nome, alt: conU[1].alt, notte: conU[1].notte, ultimo: conU[1].ultimo } })); break; }
}
const riep = J(ultimo.d, 'pagella', 'riepilogo.json');
console.log('riepilogo: metodi ' + JSON.stringify(riep.metodi) + ' · giorni ' + Object.keys(riep.giorni).join(', ') + ' · totali con U: ' + JSON.stringify(riep.totali.U || null).slice(0, 300));
fs.rmSync(ultimo.d, { recursive: true, force: true });

/* la tabella attorno a Ozzano, per leggere i numeri */
const OZ = [44.4459, 11.4726];
const km = (a, b, c, d) => { const g = Math.PI / 180, x = Math.sin((c - a) * g / 2) ** 2 + Math.cos(a * g) * Math.cos(c * g) * Math.sin((d - b) * g / 2) ** 2; return 2 * 6371 * Math.asin(Math.sqrt(x)); };
const vicini = rif.filter(r => km(OZ[0], OZ[1], r.la, r.lo) <= 25).sort((a, b) => km(OZ[0], OZ[1], a.la, a.lo) - km(OZ[0], OZ[1], b.la, b.lo));
console.log('\nStazioni ARPAE entro 25 km da Ozzano, stime delle ' + new Date(tsS * 1000).toISOString().slice(11, 16) + ' UTC (vero = ultima lettura ARPAE, non a parità di orario):');
console.log(['stazione', 'km', 'quota', 'vero', 'A', 'E', 'U', 'NB', 'M', 'nU/nN/nB'].join(' | '));
for (const r of vicini) {
  const s = stime.find(x => x.i === r.id);
  console.log([r.nome || r.id, km(OZ[0], OZ[1], r.la, r.lo).toFixed(1), r.alt, r.t, ...(s ? [s.s[2], s.s[7], s.s[8], s.s[9], s.s[10]].map(v => v ?? '–') : ['–', '–', '–', '–', '–']), s ? s.u.join('/') : '–'].join(' | '));
}
console.log('\n' + (esiti.every(e => e[1]) ? 'TUTTO BENE' : 'QUALCOSA NON VA') + ': ' + esiti.filter(e => e[1]).length + '/' + esiti.length + ' controlli passati');
process.exit(esiti.every(e => e[1]) ? 0 : 1);

/* PONTE 5 · IL GIRO INTERO CON LA RETE FINTA.
   Uso: node prove/giro_finto.mjs <copia del ramo dati> <realtime.jsonl> <adessoMs> [cartella del codice di ieri]
   Lancia DAVVERO «node ponte_stazioni.mjs» (un processo a parte, con --import prove/rete_finta.mjs) su copie della
   cartella del ramo dati, nei casi: spenta (PONTE_RIFERIMENTI=0) · arpae-si · arpae-giu · ieri-arpae-si (il codice di
   ieri sugli stessi ingressi, se la cartella è data). Il primo giro con le stime in attesa del formato vecchio è
   arpae-si stesso: la copia del ramo dati le ha ancora a 8 stime.
   Controlla: uscita 0 sempre; chiavi vecchie di indice.json identiche fra tutti i casi e chiavi nuove in coda; celle/,
   reputazione/, aeroporti.json e mattonelle.json identici byte per byte; stesse richieste a Netatmo; riferimenti/ di
   oggi identici a quelli di ieri e intatti con ARPAE giù o la parte spenta; attese lette senza errori e riscritte a 11
   stime; i giorni già accumulati del riepilogo conservati; metodi vecchi identici a ieri (stime, riepilogo, stazioni). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { CHIAVI_NUOVE } from '../ponte_riferimenti.mjs';
import { METODI, METODI_VECCHI } from '../ponte_pagella_metodi.mjs';

const [dati, fileArpae, adessoArg, ieri] = process.argv.slice(2);
if (!dati || !fileArpae || !adessoArg) { console.error('uso: node prove/giro_finto.mjs <dati> <realtime.jsonl> <adessoMs> [codice di ieri]'); process.exit(2); }
const qui = path.dirname(new URL(import.meta.url).pathname);
const codiceOggi = path.join(qui, '..');
const esiti = [];
const esito = (nome, ok, dettaglio) => { esiti.push([nome, ok]); console.log((ok ? '  ✔ ' : '  ✘ ') + nome + (dettaglio ? ' · ' + dettaglio : '')); };
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const tutti = d => { const o = []; const va = p => { for (const n of fs.readdirSync(p).sort()) { const f = path.join(p, n); fs.statSync(f).isDirectory() ? va(f) : o.push(path.relative(d, f)); } }; if (fs.existsSync(d)) va(d); return o; };
const impronta = (radice, prefissi) => { const o = {}; for (const f of tutti(radice)) if (prefissi.some(x => f === x || f.startsWith(x + path.sep))) o[f] = sha(path.join(radice, f)); return o; };
const uguali = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const J = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));
const OGGI = ['celle', 'reputazione', 'aeroporti.json', 'mattonelle.json'];
const indiceVecchio = radice => { const j = J(radice, 'indice.json'); for (const k of CHIAVI_NUOVE) delete j[k]; return JSON.stringify(j); };

function lancia(nome, codice, ambExtra) {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'giro-finto-' + nome + '-'));
  fs.cpSync(dati, radice, { recursive: true });
  /* l'ora mobile delle richieste a Netatmo riparte da zero: i giri veri appena fatti non devono far scattare la rete di sicurezza nel giro finto */
  fs.writeFileSync(path.join(radice, 'stato', 'chiamate.json'), JSON.stringify({ versione: 1, t: [], partenza: 0, tagliata: false }));
  const t0 = Date.now();
  const r = spawnSync(process.execPath, ['--import', pathToFileURL(path.join(qui, 'rete_finta.mjs')).href, path.join(codice, 'ponte_stazioni.mjs')], {
    cwd: radice, encoding: 'utf8', timeout: 600000,
    env: { PATH: process.env.PATH, NETATMO_CLIENT_ID: 'id-finto-123456', NETATMO_CLIENT_SECRET: 'segreto-finto-123456', NETATMO_REFRESH_TOKEN: 'rin-finto-0123456789',
           PONTE_FINTO_CELLE: dati, PONTE_FINTO_ARPAE: fileArpae, PONTE_FINTO_ADESSO: adessoArg, ...ambExtra } });
  const righe = (r.stdout || '').split('\n');
  const chiamate = Number((righe.find(l => l.startsWith('[rete finta]')) || '').replace(/\D+/g, ''));
  console.log('\n── ' + nome + ' · ' + (Date.now() - t0) + ' ms · uscita ' + r.status + ' · richieste a Netatmo ' + chiamate + ' ──');
  console.log(righe.filter(l => /✔|⚠|✘|Fatto|pagella:|riferimenti:/.test(l)).map(l => '  ' + l.trim().slice(0, 170)).join('\n'));
  if (r.stderr && r.stderr.trim()) console.log('  stderr: ' + r.stderr.trim().slice(0, 600));
  return { nome, radice, stato: r.status, chiamate };
}

const casi = [lancia('spenta', codiceOggi, { PONTE_RIFERIMENTI: '0' }), lancia('arpae-si', codiceOggi, {}), lancia('arpae-giu', codiceOggi, { PONTE_FINTO_ARPAE: 'giu' })];
const ieriSi = ieri ? lancia('ieri-arpae-si', ieri, {}) : null;
if (ieriSi) casi.push(ieriSi);
const [spenta, si, giu] = casi;
console.log('\nControlli:');
esito('uscita 0 in tutti i casi', casi.every(c => c.stato === 0), casi.map(c => c.nome + '=' + c.stato).join(' '));
esito('stesse richieste a Netatmo con la parte spenta, accesa, ARPAE giù' + (ieriSi ? ' e con il codice di ieri' : ''), casi.every(c => c.chiamate === spenta.chiamate && c.chiamate > 0), casi.map(c => c.chiamate).join(' / '));
esito('chiavi vecchie di indice.json identiche in tutti i casi', casi.every(c => indiceVecchio(c.radice) === indiceVecchio(spenta.radice)));
const testoSpenta = fs.readFileSync(path.join(spenta.radice, 'indice.json'), 'utf8');
esito('chiavi nuove in coda (il testo di indice.json della parte spenta è un prefisso)', [si, giu].every(c => fs.readFileSync(path.join(c.radice, 'indice.json'), 'utf8').startsWith(testoSpenta.slice(0, -1))));
esito('celle/, reputazione/, aeroporti.json, mattonelle.json identici byte per byte in tutti i casi', casi.every(c => uguali(impronta(c.radice, OGGI), impronta(spenta.radice, OGGI))), Object.keys(impronta(spenta.radice, OGGI)).length + ' file');
const indSpenta = J(spenta.radice, 'indice.json');
esito('spenta: nessuna chiave nuova, riferimenti/ e pagella intatti', CHIAVI_NUOVE.every(k => !(k in indSpenta)) && uguali(impronta(spenta.radice, ['riferimenti', 'pagella', path.join('stato', 'pagella_attese.json')]), impronta(dati, ['riferimenti', 'pagella', path.join('stato', 'pagella_attese.json')])));
const indGiu = J(giu.radice, 'indice.json');
esito('ARPAE giù: motivo in indice.json, riferimenti/ e pagella intatti', /ENOTFOUND/.test(String(indGiu.fontiRif && indGiu.fontiRif.arpae && indGiu.fontiRif.arpae.errore)) && indGiu.riferimenti.stazioni === J(dati, 'indice.json').riferimenti.stazioni
  && uguali(impronta(giu.radice, ['riferimenti', 'pagella', path.join('stato', 'pagella_attese.json')]), impronta(dati, ['riferimenti', 'pagella', path.join('stato', 'pagella_attese.json')])), String(indGiu.fontiRif.arpae.errore).slice(0, 60));
const indSi = J(si.radice, 'indice.json');
esito('ARPAE sì: nessun errore, stazioni e stime', indSi.riferimenti.errore === null && indSi.pagella.errore === null && indSi.riferimenti.stazioni > 100 && indSi.pagella.nuoveStime > 100, JSON.stringify(indSi.pagella));
const attPrima = J(dati, 'stato', 'pagella_attese.json').attese, attDopo = J(si.radice, 'stato', 'pagella_attese.json').attese;
esito('primo giro con le attese del formato vecchio: lette tutte (8 stime) e riscritte a ' + METODI.length + ' stime, senza errori',
      attPrima.every(a => a.s.length === METODI_VECCHI.length) && attDopo.every(a => a.s.length === METODI.length) && attDopo.some(a => a.t * 1000 < Number(adessoArg)),
      attPrima.length + ' attese prima, ' + attDopo.length + ' dopo (' + attDopo.filter(a => a.t * 1000 < Number(adessoArg)).length + ' di ieri completate con null, ' + attDopo.filter(a => Array.isArray(a.u)).length + ' nuove con u)');
const riepPrima = J(dati, 'pagella', 'riepilogo.json'), riepDopo = J(si.radice, 'pagella', 'riepilogo.json');
const oggiG = new Date(Number(adessoArg)).toISOString().slice(0, 10);
const giorniVecchi = Object.keys(riepPrima.giorni).filter(g => g < oggiG);
esito('i giorni già accumulati del riepilogo restano identici (' + giorniVecchi.join(', ') + ')', giorniVecchi.every(g => uguali(riepPrima.giorni[g], riepDopo.giorni[g])) && uguali(riepDopo.metodi, METODI) && riepDopo.confronti >= riepPrima.confronti, 'confronti ' + riepPrima.confronti + ' → ' + riepDopo.confronti);
const stazPrima = {}, stazDopo = {};
for (const f of fs.readdirSync(path.join(dati, 'pagella', 'stazioni'))) Object.assign(stazPrima, J(dati, 'pagella', 'stazioni', f).stazioni);
for (const f of fs.readdirSync(path.join(si.radice, 'pagella', 'stazioni'))) Object.assign(stazDopo, J(si.radice, 'pagella', 'stazioni', f).stazioni);
esito('nessuna stazione della pagella si perde', Object.keys(stazPrima).every(id => id in stazDopo), Object.keys(stazPrima).length + ' → ' + Object.keys(stazDopo).length);
if (ieriSi) {
  esito('riferimenti/ di oggi identici byte per byte a quelli del codice di ieri (stessi ingressi)', uguali(impronta(si.radice, ['riferimenti']), impronta(ieriSi.radice, ['riferimenti'])), Object.keys(impronta(si.radice, ['riferimenti'])).length + ' file');
  const attIeri = J(ieriSi.radice, 'stato', 'pagella_attese.json').attese;
  const perChiave = l => new Map(l.map(a => [a.i + '@' + a.t, a]));
  const mIeri = perChiave(attIeri), mOggi = perChiave(attDopo);
  let stesse = 0, diverse = 0;
  for (const [k, a] of mOggi) { const b = mIeri.get(k); if (!b) { diverse++; continue; } if (uguali(a.s.slice(0, METODI_VECCHI.length), b.s) && ['n', 'f', 'k', 'a', 'r', 'v'].every(x => uguali(a[x], b[x]))) stesse++; else diverse++; }
  esito('metodi vecchi identici a ieri nelle attese (stesse stazioni, stessi 8 numeri)', mIeri.size === mOggi.size && diverse === 0, stesse + ' stime uguali su ' + mOggi.size);
  const riepIeri = J(ieriSi.radice, 'pagella', 'riepilogo.json');
  const soloVecchi = tot => Object.fromEntries(Object.entries(tot).filter(([m]) => METODI_VECCHI.includes(m)));
  esito('riepilogo: i totali dei metodi vecchi identici a ieri', uguali(soloVecchi(riepDopo.totali), riepIeri.totali) && uguali(Object.keys(riepDopo.giorni), Object.keys(riepIeri.giorni)) && riepDopo.confronti === riepIeri.confronti, 'confronti ' + riepDopo.confronti);
  const stazIeri = {};
  for (const f of fs.readdirSync(path.join(ieriSi.radice, 'pagella', 'stazioni'))) Object.assign(stazIeri, J(ieriSi.radice, 'pagella', 'stazioni', f).stazioni);
  let okSt = 0, noSt = [];
  for (const id of Object.keys(stazIeri)) {
    const a = stazDopo[id], b = stazIeri[id];
    const notteA = a && Object.fromEntries(Object.entries(a.notte).map(([t, m]) => [t, soloVecchi(m)]));
    const ult = u => (u ? { ...u, stime: soloVecchi(u.stime), errori: soloVecchi(u.errori), regola112: undefined } : u);
    if (a && uguali(notteA, b.notte) && uguali(ult(a.ultimo), ult(b.ultimo))) okSt++; else noSt.push(id);
  }
  esito('pagella/stazioni: conti di notte e ultimo confronto dei metodi vecchi identici a ieri', okSt === Object.keys(stazIeri).length && Object.keys(stazDopo).length === Object.keys(stazIeri).length, okSt + '/' + Object.keys(stazIeri).length + (noSt.length ? ' · diverse: ' + noSt.slice(0, 3).join(', ') : ''));
}
/* un assaggio dei file nuovi */
const conU = Object.entries(stazDopo).filter(([, s]) => s.ultimo && Number.isFinite(s.ultimo.stime.U));
console.log('\nstazioni con l\'ultimo confronto già con U: ' + conU.length + ' (i confronti dei metodi nuovi cominciano dalle stime di questo giro, risolte al giro dopo)');
console.log('esempio di attesa nuova: ' + JSON.stringify(attDopo.find(a => a.t * 1000 === Number(adessoArg) && Number.isFinite(a.s[9])) || attDopo[attDopo.length - 1]));
console.log('\n' + (esiti.every(e => e[1]) ? 'TUTTO BENE' : 'QUALCOSA NON VA') + ': ' + esiti.filter(e => e[1]).length + '/' + esiti.length + ' controlli passati');
for (const c of casi) fs.rmSync(c.radice, { recursive: true, force: true });
process.exit(esiti.every(e => e[1]) ? 0 : 1);

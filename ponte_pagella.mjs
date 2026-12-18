/* ════════════════════════════════════════════════════════════════
   Meteo Radar · la PAGELLA della temperatura (ponte 4)

   A ogni giro, per ogni stazione di riferimento, si calcola che cosa
   direbbe l'app a un utente fermo in quel punto (solo Netatmo, mai i
   riferimenti) e la stima si mette IN ATTESA in stato/pagella_attese.json.
   Le letture ufficiali arrivano in ritardo: quando ne arriva una dell'orario
   giusto (entro ±10 minuti) si calcola errore = stima − vero e lo si somma.
   Le attese più vecchie di 3 ore si buttano senza conteggiarle.

   I conti: metodo × fascia di sole × tipo di notte → [confronti, somma degli
   errori, somma degli errori assoluti, quanti oltre 2°].
   · pagella/riepilogo.json   — giorno per giorno (30 giorni) e totali
   · pagella/stazioni/<cella>.json — per stazione, di notte, con le somme che
     invecchiano come quelle della reputazione (metà dopo 21 giorni)

   PONTE 5 · in coda ai metodi di ieri (R, G, A, B1, B2, C, D, E) ci sono U, NB
   e M: la regola della v112 nel punto della stazione, senza quella stazione.
   Stesso formato dei file, tre numeri in più per stima (s) e i tre conti della
   regola (u = [nU, nN, nB]). I giorni e le stazioni già accumulati restano; per
   i giorni prima del ponte 5 i metodi nuovi valgono zero confronti. Le stime in
   attesa scritte col formato vecchio (8 numeri) si completano con null.

   Funzioni senza rete e senza orologio nascosto: tutto passa dai parametri.
   ════════════════════════════════════════════════════════════════ */

import fs from 'node:fs';
import path from 'node:path';
import { fasciaSole } from './ponte_stazioni.mjs';
import { METODI, METODI_VECCHI, METODI_112, calcolaMetodi, tipoNotte, netatmoPer112, calcola112 } from './ponte_pagella_metodi.mjs';

export const PAG_VERSIONE = 1;
export const ATTESA_MAX_S = 3 * 3600;      /* oltre, la stima si butta */
export const FINESTRA_S = 600;             /* la lettura vera dev'essere entro ±10 minuti dall'orario della stima */
export const VICINA_S = 300;               /* una lettura entro 5 minuti non può essere battuta: si confronta subito */
export const GIORNI_RIEPILOGO = 30;
export const DIMEZZA_STAZIONI_GIORNI = 21; /* come la reputazione */
export const DIMENTICA_STAZIONI_GIORNI = 30;
export const FILE_ATTESE = ['stato', 'pagella_attese.json'];

const finito = Number.isFinite;
const giornoDi = tsS => new Date(tsS * 1000).toISOString().slice(0, 10);
const giorniFra = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
const r3 = v => Number(v.toFixed(3));

export const cellaDi = (la, lo) => Math.floor(la) + '_' + Math.floor(lo);

/* ————————————————— i conti ————————————————— */

/** Aggiunge un errore a un conto [n, somma, sommaAssoluti, oltre2]. */
export function aggiungiErrore(conto, err, peso = 1) {
  conto[0] += peso; conto[1] += err * peso; conto[2] += Math.abs(err) * peso;
  if (Math.abs(err) > 2) conto[3] += peso;
}
export const contoVuoto = () => [0, 0, 0, 0];
const arr = c => [r3(c[0]), r3(c[1]), r3(c[2]), r3(c[3])];

/** albero[metodo][fascia][tipo] = conto, creandolo se manca */
function foglia(albero, metodo, fascia, tipo) {
  const a = albero[metodo] || (albero[metodo] = {});
  const b = a[fascia] || (a[fascia] = {});
  return b[tipo] || (b[tipo] = contoVuoto());
}
export function sommaAlberi(dest, da) {
  for (const m of Object.keys(da)) for (const f of Object.keys(da[m])) for (const t of Object.keys(da[m][f])) {
    const d = foglia(dest, m, f, t), s = da[m][f][t];
    for (let i = 0; i < 4; i++) d[i] += s[i];
  }
  return dest;
}

/* ————————————————— le stime di adesso ————————————————— */

/**
 * Le stime «di adesso» per ogni stazione di riferimento.
 *   riferimenti: [{ id, nome, la, lo, alt, t, ts }]   netatmo, rep, aeroporti: come per calcolaMetodi
 *   tsS: l'istante del giro, in secondi
 * Una stima c'è solo se almeno una Netatmo fresca sta entro 25 km (come nel ponte 4: stessi ingressi, stesse stime).
 * Ponte 5: in coda a s ci sono U, NB e M della regola della v112, calcolata nel punto della stazione con le Netatmo
 * vicine e TUTTE le altre stazioni di riferimento (mai lei stessa); u = [nU, nN, nB], i conti della regola.
 */
export function stimeDiAdesso(riferimenti, netatmo, rep, aeroporti, tsS, scaduto = () => false) {
  const fuori = [];
  const sensori = netatmoPer112(netatmo, rep);
  const ufficiali = riferimenti.map(r => ({ id: r.id, nome: r.nome, la: r.la, lo: r.lo, alt: r.alt, t: r.t, ts: r.ts }));
  for (const r of riferimenti) {
    if (scaduto()) throw new Error('tempo scaduto');
    if (!finito(Number(r.la)) || !finito(Number(r.lo))) continue;
    const punto = { la: Number(r.la), lo: Number(r.lo), alt: finito(Number(r.alt)) ? Number(r.alt) : NaN, ts: tsS };
    const m = calcolaMetodi(punto, netatmo, rep, aeroporti);
    if (!m.vicine || m.G === null) continue;
    const n = calcola112(punto, sensori, ufficiali.filter(u => u.id !== r.id), tsS);
    fuori.push({ i: r.id, t: tsS, n: m.notte ? 1 : 0, f: fasciaSole(m.sole) || 'c', k: tipoNotte(punto, aeroporti),
                 a: m.aeroporto || '', r: m.rif, v: m.vicine, s: METODI_VECCHI.map(x => m[x]).concat(METODI_112.map(x => n[x])), u: [n.nU, n.nN, n.nB] });
  }
  return fuori;
}

/* ————————————————— il confronto a parità di orario ————————————————— */

/**
 * Risolve le attese con le letture vere, la più vecchia per prima.
 *   attese: [{ i, t, ... }]      letture: Map id → [{ ts, t }] ordinate per ts      adessoS: l'ora del giro
 *   opz.usate: Set di "id@ts" delle letture vere già confrontate (ogni lettura vera conta UNA volta sola)
 *   opz.aspetta: false solo nelle prove a secco (non si aspetta una lettura più vicina)
 * Torna { risolte: [{ attesa, vero, veroTs, errori }], restano: [...], buttate: n, usate: Set }
 */
export function risolvi(attese, letture, adessoS, opz = {}) {
  const usate = opz.usate instanceof Set ? opz.usate : new Set();
  const aspetta = opz.aspetta !== false;
  const risolte = [], restano = [];
  let buttate = 0;
  for (const a of [...attese].sort((x, y) => x.t - y.t)) {
    if (adessoS - a.t > ATTESA_MAX_S) { buttate++; continue; }       /* più vecchia di 3 ore: si butta, anche se ARPAE ora ha la lettura */
    const l = letture.get(a.i);
    let scelta = null;
    if (l && l.length) {
      let dMin = Infinity;
      for (const x of l) {
        const d = Math.abs(x.ts - a.t);
        if (d <= FINESTRA_S && d < dMin && !usate.has(a.i + '@' + x.ts)) { dMin = d; scelta = x; }
      }
      if (scelta) {
        const chiusa = l[l.length - 1].ts > a.t + FINESTRA_S;        /* nessuna lettura migliore può ancora arrivare */
        if (aspetta && !(chiusa || dMin <= VICINA_S)) scelta = null;
      }
    }
    if (scelta) {
      usate.add(a.i + '@' + scelta.ts);
      const errori = a.s.map(s => (finito(s) ? Number((s - scelta.t).toFixed(2)) : null));
      risolte.push({ attesa: a, vero: Number(scelta.t.toFixed(2)), veroTs: scelta.ts, errori });
    } else restano.push(a);
  }
  /* si ricordano solo le letture usate che un'attesa ancora viva potrebbe rivolere */
  const vive = new Set();
  for (const u of usate) { const ts = Number(u.slice(u.lastIndexOf('@') + 1)); if (finito(ts) && adessoS - ts <= ATTESA_MAX_S + FINESTRA_S) vive.add(u); }
  return { risolte, restano, buttate, usate: vive };
}

/* ————————————————— il riepilogo (30 giorni, giorno per giorno) ————————————————— */

export function leggiJson(file, altrimenti) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return altrimenti; } }

export function nuovoRiepilogo() { return { versione: PAG_VERSIONE, aggiornato: 0, giorni: {} }; }

/** Aggiunge i confronti risolti al riepilogo e butta i giorni oltre i 30. Torna il riepilogo pronto (con i totali). */
export function aggiornaRiepilogo(riepilogo, risolte, adessoMs) {
  const ri = riepilogo && riepilogo.versione === PAG_VERSIONE && riepilogo.giorni ? riepilogo : nuovoRiepilogo();
  for (const x of risolte) {
    const g = giornoDi(x.attesa.t);
    const albero = ri.giorni[g] || (ri.giorni[g] = {});
    METODI.forEach((m, i) => { if (finito(x.errori[i])) aggiungiErrore(foglia(albero, m, x.attesa.f, x.attesa.k), x.errori[i]); });   /* ponte 5: una stima che manca (null o assente) non conta */
  }
  const oggi = giornoDi(adessoMs / 1000);
  for (const g of Object.keys(ri.giorni)) if (giorniFra(g, oggi) >= GIORNI_RIEPILOGO) delete ri.giorni[g];
  const totali = {};
  for (const g of Object.keys(ri.giorni)) sommaAlberi(totali, ri.giorni[g]);
  const g2 = {};
  for (const g of Object.keys(ri.giorni).sort()) g2[g] = nelFormato(ri.giorni[g]);
  const giorniOrd = Object.keys(g2);
  return { versione: PAG_VERSIONE, aggiornato: adessoMs, metodi: METODI, fasce: ['n2', 'n1', 'c', 'g1', 'g2'],
           tipi: ['serena', 'nebbia', 'coperta', 'senza'], colonne: ['confronti', 'sommaErrori', 'sommaAssoluti', 'oltre2gradi'],
           dal: giorniOrd[0] || null, al: giorniOrd[giorniOrd.length - 1] || null, nGiorni: giorniOrd.length,
           confronti: contaConfronti(totali), totali: nelFormato(totali), giorni: g2 };
}
function nelFormato(albero) {
  const f = {};
  for (const m of Object.keys(albero)) for (const fa of Object.keys(albero[m])) for (const t of Object.keys(albero[m][fa]))
    ((f[m] = f[m] || {})[fa] = f[m][fa] || {})[t] = arr(albero[m][fa][t]);
  return f;
}
const contaConfronti = albero => { let n = 0; const m = albero.A || {}; for (const f of Object.keys(m)) for (const t of Object.keys(m[f])) n += m[f][t][0]; return Math.round(n); };

/** il riepilogo di partenza: i giorni già conteggiati, come stanno nel file (i totali si ricalcolano) */
export function leggiRiepilogo(radice) {
  const j = leggiJson(path.join(radice, 'pagella', 'riepilogo.json'), null);
  if (!j || j.versione !== PAG_VERSIONE || !j.giorni) return nuovoRiepilogo();
  const giorni = {};
  for (const g of Object.keys(j.giorni)) {
    const alb = {};
    for (const m of Object.keys(j.giorni[g])) for (const f of Object.keys(j.giorni[g][m])) for (const t of Object.keys(j.giorni[g][m][f])) {
      const c = j.giorni[g][m][f][t];
      if (Array.isArray(c) && c.length === 4 && c.every(finito)) foglia(alb, m, f, t).splice(0, 4, ...c);
    }
    giorni[g] = alb;
  }
  return { versione: PAG_VERSIONE, aggiornato: j.aggiornato || 0, giorni };
}

/* ————————————————— i conti per stazione (di notte) ————————————————— */

const contoValido = c => Array.isArray(c) && c.length === 4 && c.every(finito);
export function leggiStazioniPagella(radice) {
  const cartella = path.join(radice, 'pagella', 'stazioni');
  const memoria = { decaduto: '', st: {} };
  let nomi = [];
  try { nomi = fs.readdirSync(cartella).filter(n => n.endsWith('.json')); } catch (_) { return memoria; }
  for (const n of nomi) {
    const j = leggiJson(path.join(cartella, n), null);
    if (!j || j.versione !== PAG_VERSIONE || !j.stazioni || typeof j.stazioni !== 'object') continue;
    if (typeof j.decaduto === 'string' && j.decaduto > memoria.decaduto) memoria.decaduto = j.decaduto;
    for (const id of Object.keys(j.stazioni)) {
      const v = j.stazioni[id];
      if (!v || typeof v !== 'object') continue;
      /* si prende solo quello che ha la forma giusta: un file guasto non deve bloccare la pagella per sempre */
      const st = { nome: typeof v.nome === 'string' ? v.nome : '', la: Number(v.la), lo: Number(v.lo), alt: finito(Number(v.alt)) ? Number(v.alt) : null,
                   visto: typeof v.visto === 'string' ? v.visto : '', notte: {}, ultimo: v.ultimo && typeof v.ultimo === 'object' ? v.ultimo : null };
      if (v.notte && typeof v.notte === 'object') for (const t of Object.keys(v.notte)) {
        if (!v.notte[t] || typeof v.notte[t] !== 'object') continue;
        for (const m of Object.keys(v.notte[t])) if (contoValido(v.notte[t][m])) (st.notte[t] = st.notte[t] || {})[m] = v.notte[t][m].map(Number);
      }
      memoria.st[id] = st;
    }
  }
  return memoria;
}

/** I conti vecchi pesano meno: metà dopo 21 giorni (una volta al giorno); chi non si vede da un mese esce. */
export function invecchiaStazioni(memoria, oggi) {
  if (!memoria.decaduto) { memoria.decaduto = oggi; return 0; }
  const giorni = giorniFra(memoria.decaduto, oggi);
  if (!finito(giorni) || giorni <= 0) return 0;
  const k = Math.pow(0.5, giorni / DIMEZZA_STAZIONI_GIORNI);
  let tolte = 0;
  for (const id of Object.keys(memoria.st)) {
    const st = memoria.st[id];
    if (!st.visto || giorniFra(st.visto, oggi) > DIMENTICA_STAZIONI_GIORNI) { delete memoria.st[id]; tolte++; continue; }
    for (const t of Object.keys(st.notte || {})) for (const m of Object.keys(st.notte[t])) st.notte[t][m] = st.notte[t][m].map(v => r3(v * k));
  }
  memoria.decaduto = oggi;
  return tolte;
}

/** Aggiunge ai conti delle stazioni i confronti risolti (di notte) e l'ultimo confronto di ognuna. */
export function aggiornaStazioni(memoria, risolte, riferimenti, adessoMs) {
  const oggi = giornoDi(adessoMs / 1000);
  invecchiaStazioni(memoria, oggi);
  const dati = new Map(riferimenti.map(r => [r.id, r]));
  const ordinate = [...risolte].sort((a, b) => a.attesa.t - b.attesa.t);
  for (const x of ordinate) {
    const a = x.attesa, id = a.i, r = dati.get(id);
    const st = memoria.st[id] || (memoria.st[id] = { nome: '', la: 0, lo: 0, alt: null, notte: {}, visto: oggi });
    if (r) { st.nome = r.nome || st.nome; st.la = Number(r.la); st.lo = Number(r.lo); st.alt = finito(Number(r.alt)) ? Number(r.alt) : st.alt; }
    st.visto = oggi;
    if (a.n === 1) {
      const per = st.notte[a.k] || (st.notte[a.k] = {});
      METODI.forEach((m, i) => { if (finito(x.errori[i])) aggiungiErrore(per[m] || (per[m] = contoVuoto()), x.errori[i]); });
    }
    const stime = {}, errori = {};
    METODI.forEach((m, i) => { stime[m] = finito(a.s[i]) ? a.s[i] : null; errori[m] = finito(x.errori[i]) ? x.errori[i] : null; });
    /* ponte 5: i conti della regola della v112 (quante ufficiali in U, quanti sensori nel gruppo N, quanti scarti in B) */
    const regola112 = Array.isArray(a.u) && a.u.length === 3 ? { nU: a.u[0], nN: a.u[1], nB: a.u[2] } : null;
    st.ultimo = { ts: a.t, veroTs: x.veroTs, vero: x.vero, notte: a.n === 1, fascia: a.f, tipo: a.k, aeroporto: a.a || null, rif: a.r, vicine: a.v, stime, errori, regola112 };
  }
  return memoria;
}

/** I file delle stazioni, uno per cella, pronti da scrivere. Le stazioni senza posizione si lasciano fuori. */
export function stazioniPerCella(memoria, adessoMs) {
  const celle = {};
  for (const id of Object.keys(memoria.st)) {
    const st = memoria.st[id];
    if (!finito(st.la) || !finito(st.lo) || (!st.la && !st.lo)) continue;
    const k = cellaDi(st.la, st.lo);
    const notte = {};
    for (const t of Object.keys(st.notte || {})) for (const m of Object.keys(st.notte[t])) ((notte[t] = notte[t] || {})[m] = arr(st.notte[t][m]));
    (celle[k] = celle[k] || {})[id] = { nome: st.nome, la: st.la, lo: st.lo, alt: st.alt, visto: st.visto, notte, ultimo: st.ultimo || null };
  }
  const fuori = {};
  for (const k of Object.keys(celle)) fuori[k] = { versione: PAG_VERSIONE, aggiornato: adessoMs, decaduto: memoria.decaduto || '',
    metodi: METODI, colonne: ['confronti', 'sommaErrori', 'sommaAssoluti', 'oltre2gradi'], stazioni: celle[k] };
  return fuori;
}

/* ————————————————— le attese ————————————————— */

/** ponte 5 · un'attesa scritta col formato di ieri (8 stime) si completa con null per i metodi nuovi: niente si perde, niente si inventa */
export const completaAttesa = a => (a.s.length === METODI.length ? a : Object.assign({}, a, { s: a.s.concat(new Array(METODI.length - a.s.length).fill(null)) }));
export function leggiAttese(radice) {
  const j = leggiJson(path.join(radice, ...FILE_ATTESE), null);
  const buone = j && j.versione === PAG_VERSIONE && Array.isArray(j.attese)
    ? j.attese.filter(a => a && typeof a.i === 'string' && finito(a.t) && Array.isArray(a.s) && (a.s.length === METODI.length || a.s.length === METODI_VECCHI.length)).map(completaAttesa) : [];
  const usate = new Set(j && Array.isArray(j.usate) ? j.usate.filter(u => typeof u === 'string' && u.includes('@')) : []);
  return { attese: buone, usate };
}

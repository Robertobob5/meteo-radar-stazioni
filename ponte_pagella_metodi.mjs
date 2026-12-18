/* ════════════════════════════════════════════════════════════════
   Meteo Radar · i METODI della pagella della temperatura (ponte 4)

   Funzioni PURE: dato un punto (posizione, quota, istante), le Netatmo,
   la reputazione e gli aeroporti, dicono che cosa risponderebbe ciascun
   metodo a un utente fermo lì. I riferimenti (ARPAE, MeteoNetwork) non
   entrano MAI qui dentro: sono la lettura vera con cui ci si confronta.

     R  · il solo aeroporto più vicino, riportato alla quota del punto
     G  · «grezza»: mediana delle prime 6 Netatmo
     A  · «app v111»: replica del conto dell'app (senza il modello)
     B1 · «senza alzare»: di notte non si alzano le stazioni «basse»
     B2 · «senza quota»: di notte niente riporto di quota, solo stazioni a ±100 m
     C  · «esposte»: le stazioni all'aperto (non riparate sotto un tetto)
     D  · «rugiada»: la rugiada delle vicine più il «difetto» minimo t − rugiada
     E  · «quartile»: 25° percentile delle vicine corrette
   Di giorno B1, B2, C, D ed E valgono come A.

   PONTE 5 · in coda, tre metodi che NON seguono la regola qui sopra: sono la
   regola della temperatura di notte dell'app v112 (ponte_regola112.mjs,
   copiata identica), calcolata nel punto di una stazione di riferimento
   SENZA quella stazione, con le Netatmo vicine e TUTTE le altre ufficiali.
     U  · la mediana pesata delle 3 ufficiali più vicine (distanza con quota)
     NB · il gruppo Netatmo attorno al punto, corretto con lo scarto mediano
          gruppo − ufficiale misurato attorno alle ufficiali vicine
     M  · la media di U e NB (o quello dei due che c'è)
   Si calcolano in tutte le fasce, anche di giorno: l'app oggi li usa solo di
   notte, la pagella deve dire se un domani possono valere anche di giorno.
   ════════════════════════════════════════════════════════════════ */

import { distanzaKm, altezzaSole, QUOTE_AERO } from './ponte_stazioni.mjs';
import { stimaNotte112 } from './ponte_regola112.mjs';

export const METODI_VECCHI = ['R', 'G', 'A', 'B1', 'B2', 'C', 'D', 'E'];   /* i conti di ieri: stessi ingressi, stessi numeri */
export const METODI_112 = ['U', 'NB', 'M'];                                 /* ponte 5: la regola della v112 */
export const METODI = METODI_VECCHI.concat(METODI_112);
/* ponte 5 · alla regola si passano solo le Netatmo in un rettangolo attorno al punto: mezzo lato di 0,7° di
   latitudine (78 km) e 1° di longitudine (79 km a 44,5° N). La regola guarda i sensori entro 8 km dal punto e
   dalle ufficiali utili, che stanno entro 45 km: 45 + 8 = 53 km, il rettangolo basta e il conto non cambia. */
export const RETTANGOLO_112 = { la: 0.7, lo: 1.0 };
export const GRADIENTE = 0.0065;
export const FRESCHE_S = 45 * 60;
export const RAGGIO_KM = 25;
export const AERO_KM = 40;
export const AERO_MAX_S = 90 * 60;
export const QUOTA_MAX = 600;

const finito = Number.isFinite;

export function mediana(valori) {
  const s = valori.filter(finito).sort((a, b) => a - b);
  const n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN;
}
/** Percentile = il valore di posto floor(p × (n − 1)) nell'elenco ordinato. */
export function percentile(valori, p) {
  const s = valori.filter(finito).sort((a, b) => a - b);
  return s.length ? s[Math.floor(p * (s.length - 1))] : NaN;
}
/** Rugiada con Magnus (17,625 e 243,04). */
export function rugiadaMagnus(t, um) {
  if (!finito(t) || !finito(um) || um <= 0 || um > 100) return NaN;
  const g = Math.log(um / 100) + 17.625 * t / (243.04 + t);
  return 243.04 * g / (17.625 - g);
}

/** «Giorno» = sole sopra l'orizzonte e non alba (alba = sole sotto 8° e in salita), oppure entro 60 minuti
 *  dal tramonto. Tutto il resto è «notte». Torna anche l'altezza del sole. */
export function giornoONotte(la, lo, tsS) {
  const h = altezzaSole(la, lo, new Date(tsS * 1000));
  if (!finito(h)) return { giorno: false, sole: NaN };
  const sale = altezzaSole(la, lo, new Date((tsS + 600) * 1000)) > h;
  let giorno;
  if (h > 0) giorno = !(h < 8 && sale);
  else giorno = !sale && altezzaSole(la, lo, new Date((tsS - 3600) * 1000)) > 0;
  return { giorno, sole: h };
}

/** La quota dell'aeroporto: quella del METAR se c'è, altrimenti la tabella del ponte. */
export function quotaAero(a) {
  const q = Number(a && a.q);
  if (finito(q)) return q;
  const t = QUOTE_AERO[String(a && a.icao || '').toUpperCase()];
  return finito(t) ? t : NaN;
}

/** L'aeroporto più vicino entro `maxKm`, con la temperatura (se `conTemp`) e letto da meno di `maxEtaS`. */
export function aeroportoVicino(punto, aeroporti, maxKm, maxEtaS = AERO_MAX_S, conTemp = true) {
  let meglio = null, dMin = Infinity;
  for (const a of aeroporti || []) {
    if (!a || !finito(Number(a.la)) || !finito(Number(a.lo)) || !finito(Number(a.ts))) continue;
    if (conTemp && !finito(Number(a.t))) continue;
    const eta = punto.ts - Number(a.ts);
    if (eta > maxEtaS || eta < -900) continue;
    const d = distanzaKm(punto.la, punto.lo, Number(a.la), Number(a.lo));
    if (d <= maxKm && d < dMin) { dMin = d; meglio = a; }
  }
  return meglio ? { a: meglio, km: dMin } : null;
}

/** Il riferimento dell'app: temperatura dell'aeroporto riportata alla quota del punto. */
export function rifAeroporto(punto, aeroporti) {
  const v = aeroportoVicino(punto, aeroporti, AERO_KM);
  if (!v) return null;
  const qa = quotaAero(v.a), qp = Number(punto.alt);
  const riporto = finito(qa) && finito(qp) ? GRADIENTE * (qp - qa) : 0;
  return { t: Number(v.a.t) - riporto, icao: v.a.icao, km: v.km, quota: qa };
}

/** V = Netatmo fresche (lette da non più di 45 minuti) entro 25 km, in ordine di distanza. */
export function vicine(punto, netatmo) {
  const fuori = [];
  for (const s of netatmo || []) {
    if (!s || !finito(Number(s.t)) || !finito(Number(s.la)) || !finito(Number(s.lo)) || !finito(Number(s.ts))) continue;
    const eta = punto.ts - Number(s.ts);
    if (eta > FRESCHE_S || eta < -900) continue;
    const km = distanzaKm(punto.la, punto.lo, Number(s.la), Number(s.lo));
    if (km > RAGGIO_KM) continue;
    fuori.push({ id: String(s.id), t: Number(s.t), um: finito(Number(s.um)) ? Number(s.um) : NaN, alt: finito(Number(s.alt)) ? Number(s.alt) : NaN, km });
  }
  fuori.sort((a, b) => a.km - b.km || (a.id < b.id ? -1 : 1));
  return fuori;
}

/** Reputazione «solida» = f presente, peso delle notti (p.notte[0]) ≥ 5, q ≥ 0,25. */
export const solida = r => !!r && finito(r.f) && finito(r.n) && r.n >= 5 && finito(r.q) && r.q >= 0.25;

/** Il conto dell'app (A) e le sue varianti: B1 (di notte non si alza) e B2 (anche senza quota). */
function contoApp(lista, punto, repDi, rif, notte, opz = {}) {
  const soglia = notte ? 2.5 : 3, tetto = notte ? 2 : 2.5;
  const senzaAlzare = !!opz.senzaAlzare && notte, dqZero = !!opz.dqZero && notte;
  let pool = [];
  for (const s of lista) {
    const r = repDi(s.id), sol = solida(r);
    let corretta;
    if (sol) {
      if (Math.abs(r.f) > 4) continue;
      corretta = s.t - (senzaAlzare ? Math.max(r.f, 0) : r.f);
    } else corretta = s.t;
    let dq = finito(s.alt) && finito(Number(punto.alt)) ? s.alt - Number(punto.alt) : 0;
    if (Math.abs(dq) > QUOTA_MAX || dqZero) dq = 0;
    pool.push({ corretta, dq, r });
  }
  if (!notte) pool = pool.filter(x => !(x.r && x.r.v === 'sole' && finito(x.r.q) && x.r.q >= 0.5));
  if (!pool.length) return NaN;
  let tenute = pool;
  if (rif) {
    const ecc = x => x.corretta - (rif.t - GRADIENTE * x.dq);
    tenute = pool.filter(x => ecc(x) <= soglia);
    if (tenute.length < 2) tenute = [...pool].sort((a, b) => ecc(a) - ecc(b)).slice(0, 2);
  }
  let valori = tenute.map(x => x.corretta + GRADIENTE * x.dq);
  if (valori.length >= 3) {
    const m = mediana(valori);
    valori = valori.filter(v => Math.abs(v - m) <= 3.5);
  }
  let ris = mediana(valori);
  if (rif && ris > rif.t + tetto) ris = rif.t + tetto;
  return ris;
}

const arrot = v => (finito(v) ? Number(v.toFixed(2)) : null);

/**
 * Tutti i metodi, per un punto. Torna { notte, sole, rif, vicine, [metodo]: valore o null }.
 *   punto: { la, lo, alt, ts }   ts in secondi
 *   netatmo: [{ id, la, lo, alt, t, um, ts }]
 *   rep: funzione id → { f, s, q, v, n } oppure Map/oggetto con gli stessi campi
 */
export function calcolaMetodi(punto, netatmo, rep, aeroporti) {
  const repDi = typeof rep === 'function' ? rep : rep instanceof Map ? (id => rep.get(id)) : (id => (rep || {})[id]);
  const { giorno, sole } = giornoONotte(punto.la, punto.lo, punto.ts);
  const notte = !giorno;
  const rif = rifAeroporto(punto, aeroporti);
  const V = vicine(punto, netatmo);
  const fuori = { notte, sole: arrot(sole), rif: rif ? arrot(rif.t) : null, aeroporto: rif ? rif.icao : null, vicine: V.length };
  for (const m of METODI_VECCHI) fuori[m] = null;                    /* ponte 5: qui solo i metodi di ieri, con le stesse chiavi di prima */
  fuori.R = rif ? arrot(rif.t) : null;
  if (!V.length) return fuori;

  const prime6 = V.slice(0, 6);
  fuori.G = arrot(mediana(prime6.map(s => s.t)));
  const A = contoApp(prime6, punto, repDi, rif, notte);
  fuori.A = arrot(A);
  if (!notte) {                                         /* di giorno tutti come A */
    for (const m of ['B1', 'B2', 'C', 'D', 'E']) fuori[m] = fuori.A;
    return fuori;
  }
  const B1 = contoApp(prime6, punto, repDi, rif, true, { senzaAlzare: true });
  fuori.B1 = arrot(B1);
  const vicinoQuota = s => finito(s.alt) && finito(Number(punto.alt)) && Math.abs(s.alt - Number(punto.alt)) <= 100;
  const stessaQuota6 = V.filter(vicinoQuota).slice(0, 6);
  const B2 = stessaQuota6.length >= 3 ? contoApp(stessaQuota6, punto, repDi, rif, true, { senzaAlzare: true, dqZero: true }) : B1;
  fuori.B2 = arrot(B2);
  const dodici = V.filter(s => s.km <= 10 && vicinoQuota(s)).slice(0, 12);

  /* C · le esposte: reputazione solida, |f| ≤ 4, s ≥ 1,5 e f ≤ 0,3 */
  const esposte = dodici.filter(s => { const r = repDi(s.id); return solida(r) && Math.abs(r.f) <= 4 && finito(r.s) && r.s >= 1.5 && r.f <= 0.3; });
  const C = esposte.length >= 2 ? mediana(esposte.map(s => s.t)) : B2;
  fuori.C = arrot(C);

  /* D · la rugiada */
  const conUm = dodici.filter(s => finito(s.um)).map(s => ({ t: s.t, td: rugiadaMagnus(s.t, s.um) })).filter(x => finito(x.td));
  let D = B2;
  if (conUm.length >= 4) D = mediana(conUm.slice(0, 8).map(x => x.td)) + percentile(conUm.map(x => x.t - x.td), 0.2);
  fuori.D = arrot(D);

  /* E · il quartile */
  const valE = [];
  for (const s of dodici) {
    const r = repDi(s.id), sol = solida(r);
    if (sol && Math.abs(r.f) > 4) continue;
    const v = s.t - (sol ? Math.max(r.f, 0) : 0);
    if (rif && v > rif.t + 2.5) continue;
    valE.push(v);
  }
  const E = valE.length >= 4 ? percentile(valE, 0.25) : B2;
  fuori.E = arrot(E);
  return fuori;
}

/* ————————————————— ponte 5 · la regola della v112 nel punto di una stazione, senza di lei ————————————————— */

/**
 * Le Netatmo del giro come le vuole la regola della v112: la, lo, alt, t, ts e «guasta» = reputazione solida
 * e |f| > 4 (lo stesso scarto dei metodi vecchi). Si prepara UNA volta per giro, non una per stazione.
 *   netatmo: [{ id, la, lo, alt, t, ts }]   rep: come per calcolaMetodi
 */
export function netatmoPer112(netatmo, rep) {
  const repDi = typeof rep === 'function' ? rep : rep instanceof Map ? (id => rep.get(id)) : (id => (rep || {})[id]);
  const fuori = [];
  for (const s of netatmo || []) {
    if (!s) continue;
    const la = num112(s.la), lo = num112(s.lo), alt = num112(s.alt), t = num112(s.t), ts = num112(s.ts);
    if (!finito(la) || !finito(lo) || !finito(alt) || !finito(t) || !finito(ts)) continue;     /* la regola li salterebbe comunque (alt null compreso) */
    const r = repDi(String(s.id));
    fuori.push({ la, lo, alt, t, ts, guasta: solida(r) && Math.abs(r.f) > 4 });
  }
  return fuori;
}
/** i numeri come li legge la regola dell'app: numeri o stringhe numeriche; null, undefined e il resto sono NaN (Number(null) sarebbe 0) */
const num112 = x => { const n = typeof x === 'string' ? Number(x) : x; return typeof n === 'number' && finito(n) ? n : NaN; };

/**
 * U, NB e M della regola della v112 nel punto di una stazione di riferimento, SENZA quella stazione.
 *   punto: { la, lo, alt }   sensori: da netatmoPer112   ufficiali: TUTTE le altre stazioni di riferimento
 *   [{ nome, la, lo, alt, t, ts }] (il chiamante toglie la stazione stessa)   tsS: l'orario della stima
 * Torna { U, NB, M } arrotondati a due decimali come gli altri metodi (null dove mancano) e i conti nU, nN, nB.
 */
export function calcola112(punto, sensori, ufficiali, tsS) {
  const la = num112(punto.la), lo = num112(punto.lo);
  const vicini = [];
  if (finito(la) && finito(lo)) for (const s of sensori || []) if (Math.abs(s.la - la) <= RETTANGOLO_112.la && Math.abs(s.lo - lo) <= RETTANGOLO_112.lo) vicini.push(s);
  const r = stimaNotte112({ punto: { la, lo, quota: num112(punto.alt) }, adessoS: tsS, netatmo: vicini, ufficiali });
  return { U: arrot(r.U), NB: arrot(r.NB), M: arrot(r.M), nU: r.nU, nN: r.nN, nB: r.nB };
}

/* ————————————————— il tipo di notte, dal METAR ————————————————— */

export const TIPI_NOTTE = ['serena', 'nebbia', 'coperta', 'senza'];     /* serena e calma · nebbia · coperta o ventosa · senza aeroporto */
export const TIPO_ETICHETTE = { serena: 'serena e calma', nebbia: 'nebbia', coperta: 'coperta o ventosa', senza: 'senza aeroporto' };

/** «serena e calma» (vento fino a 5 nodi e CAVOK, NSC, NCD, SKC, CLR o FEW), «nebbia» (FG o BR; ha la precedenza),
 *  «coperta o ventosa» (il resto), «senza aeroporto» (nessun METAR entro 60 km, letto da meno di 90 minuti). */
export function tipoNotte(punto, aeroporti) {
  const v = aeroportoVicino(punto, aeroporti, 60, AERO_MAX_S, false);
  if (!v) return 'senza';
  const a = v.a;
  const raw = String(a.grezzo || '');
  const gettoni = raw.split(/\s+/).filter(Boolean);
  const wx = String(a.wx || '').split(/\s+/).filter(Boolean);
  const eFoschia = g => /^(?:[-+]|VC)?(?:MI|BC|PR|FZ|DR|BL|SH|TS)?(?:FG|BR)$/.test(g);
  if (gettoni.some(eFoschia) || wx.some(eFoschia)) return 'nebbia';
  /* vento in nodi: dal bollettino, altrimenti dal numero già in km/h */
  let nodi = NaN;
  const m = raw.match(/\b(?:\d{3}|VRB)(\d{2,3})(?:G\d{2,3})?KT\b/);
  if (m) nodi = Number(m[1]);
  else if (finito(Number(a.vento))) nodi = Number(a.vento) / 1.852;
  if (!finito(nodi)) return 'coperta';
  let sereno;
  if (gettoni.length) {
    const strati = gettoni.filter(g => /^(FEW|SCT|BKN|OVC|VV)\d{0,3}/.test(g));
    const limpido = gettoni.some(g => g === 'CAVOK' || g === 'NSC' || g === 'NCD' || g === 'SKC' || g === 'CLR');
    sereno = limpido || (strati.length > 0 && strati.every(g => g.startsWith('FEW')));
  } else {
    const n = String(a.nubi || '').toUpperCase();
    sereno = n === 'FEW' || n === 'CAVOK' || n === 'NSC' || n === 'SKC' || n === 'CLR';
  }
  return nodi <= 5.0001 && sereno ? 'serena' : 'coperta';
}

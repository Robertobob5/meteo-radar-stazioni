/* ════════════════════════════════════════════════════════════════
   Meteo Radar · LA REGOLA DELLA V112 (ponte 5)

   Questa è la regola della temperatura di notte pubblicata nell'app Meteo
   Radar v112 il 17 dicembre 2026, fra i commenti «v112-puro-inizio» e
   «v112-puro-fine»: copiata IDENTICA, carattere per carattere, costanti
   comprese. L'unica differenza è la parola export davanti alle costanti e
   alla funzione, perché la pagella del ponte possa chiamarla.

   NON SI RISCRIVE E NON SI RITOCCA: app e ponte devono fare lo stesso conto.
   Se la regola cambia nell'app, si ricopia qui tutto il blocco e si aggiorna
   prove/regola112_v112.txt, il testo di riferimento con cui la prova
   prove/regola112.test.mjs confronta questo file carattere per carattere.

   La pagella (ponte_pagella_metodi.mjs → calcola112) la chiama nel punto di
   ogni stazione di riferimento SENZA quella stazione: i numeri U, NB e M
   dell'uscita diventano i metodi «U», «NB» e «M».
   ════════════════════════════════════════════════════════════════ */

/* v112-puro-inizio */
/* Le costanti della regola (richiesta di Roberto del 17 dicembre 2026): tutte qui, con i suoi valori. Il resto del blocco le legge da qui. */
export const COSTANTI1120 = Object.freeze({
  ETA_NET: 45,         /* minuti: un sensore di casa vale se letto da non più di 45 minuti (e non più di 15 nel futuro) */
  RAGGIO_NET: 8,       /* km: il gruppo dei sensori attorno a un punto */
  DZ_NET: 100,         /* m: differenza di quota massima fra sensore e punto */
  MAX_NET: 12,         /* i sensori più vicini che entrano nel gruppo */
  MIN_NET: 3,          /* sotto questo numero il gruppo non vale niente */
  ETA_UFF: 90,         /* minuti: una stazione ufficiale vale se letta da non più di 90 minuti */
  K: 20,               /* km per ogni 100 m di quota: 100 m di dislivello contano come 20 km di distanza */
  VICINA_KM: 2,        /* km: una ufficiale a meno di 2 km e a meno di 150 m di quota conta come a 2 km */
  VICINA_DZ: 150,      /* m */
  LIM: 45,             /* la distanza con quota massima perché una ufficiale sia utile */
  NU: 3,               /* le ufficiali che entrano nella mediana pesata U */
  PESO_MIN: 2,         /* il peso è 1 / max(de, 2)² */
  MAX_B: 7,            /* al massimo 7 scarti per B */
  MIN_B: 2,            /* almeno 2 scarti perché B esista */
  LIMITE_MODELLO: 8    /* gradi: oltre questa distanza dal modello la regola non si applica */
});
/* La regola della notte, pura: niente window, document, fetch, Date.now, niente variabili esterne oltre alle costanti qui sopra.
   dati = { punto: { la, lo, quota }, adessoS, netatmo: [{ la, lo, alt, t, ts, guasta }], ufficiali: [{ nome, la, lo, alt, t, ts }] }.
   Dà { U, N, B, NB, M, nU, nN, nB, ufficiali: [{ nome, km, de, alt, t, ts }], scarti: [{ nome, t, gruppo, n, scarto }] }, null dove manca. */
export function stimaNotte112(dati) {
  const C = COSTANTI1120;
  const fin = x => typeof x === "number" && Number.isFinite(x);
  const num = x => { const n = typeof x === "string" ? Number(x) : x; return fin(n) ? n : NaN; };
  const vuoto = () => ({ U: null, N: null, B: null, NB: null, M: null, nU: 0, nN: 0, nB: 0, ufficiali: [], scarti: [] });
  const d = dati || {};
  const punto = d.punto || {};
  const la0 = num(punto.la), lo0 = num(punto.lo), quota = num(punto.quota), adessoS = num(d.adessoS);
  if (!fin(la0) || !fin(lo0) || !fin(quota) || !fin(adessoS)) return vuoto();               /* i. quota sconosciuta: niente, non si indovina */
  const RAD = Math.PI / 180, R = 6371;
  const km = (la1, lo1, la2, lo2) => {                                                         /* a. emisenoverso */
    const dLa = (la2 - la1) * RAD, dLo = (lo2 - lo1) * RAD;
    const s = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * RAD) * Math.cos(la2 * RAD) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  };
  const mediana = v => { const a = v.slice().sort((x, y) => x - y), n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; };
  /* i sensori buoni una volta sola: numeri finiti, non guasti, freschi (≤ ETA_NET minuti fa, ≤ 15 minuti nel futuro) */
  const sensori = [];
  for (const s of (Array.isArray(d.netatmo) ? d.netatmo : [])) {
    if (!s || s.guasta) continue;
    const la = num(s.la), lo = num(s.lo), alt = num(s.alt), t = num(s.t), ts = num(s.ts);
    if (!fin(la) || !fin(lo) || !fin(alt) || !fin(t) || !fin(ts)) continue;
    const eta = adessoS - ts;
    if (eta > C.ETA_NET * 60 || eta < -15 * 60) continue;
    sensori.push({ la, lo, alt, t });
  }
  /* b. il gruppo dei sensori attorno a un punto: prima il rettangolo (veloce), poi le distanze; ordinamento stabile per distanza; i primi MAX_NET */
  const gruppo = (la, lo, q) => {
    const dLa = C.RAGGIO_NET / 111.2 * 1.02, dLo = C.RAGGIO_NET / (111.2 * Math.max(0.1, Math.cos(la * RAD))) * 1.02;
    const dentro = [];
    for (let i = 0; i < sensori.length; i++) {
      const s = sensori[i];
      if (Math.abs(s.alt - q) > C.DZ_NET) continue;
      if (Math.abs(s.la - la) > dLa || Math.abs(s.lo - lo) > dLo) continue;
      const k = km(la, lo, s.la, s.lo);
      if (k > C.RAGGIO_NET) continue;
      dentro.push({ k, i, t: s.t });
    }
    dentro.sort((x, y) => x.k - y.k || x.i - y.i);
    const presi = dentro.slice(0, C.MAX_NET);
    return { n: presi.length, valore: presi.length >= C.MIN_NET ? mediana(presi.map(x => x.t)) : null };
  };
  /* c. le ufficiali utili: numeri finiti, fresche (≤ ETA_UFF minuti), distanza con quota de ≤ LIM, in ordine di de (stabile) */
  const utili = [];
  (Array.isArray(d.ufficiali) ? d.ufficiali : []).forEach((u, i) => {
    if (!u) return;
    const la = num(u.la), lo = num(u.lo), alt = num(u.alt), t = num(u.t), ts = num(u.ts);
    if (!fin(la) || !fin(lo) || !fin(alt) || !fin(t) || !fin(ts)) return;
    if (adessoS - ts > C.ETA_UFF * 60) return;
    const k = km(la0, lo0, la, lo), dz = alt - quota;
    let de = Math.sqrt(k * k + (dz / 100 * C.K) ** 2);
    if (k <= C.VICINA_KM && Math.abs(dz) <= C.VICINA_DZ) de = Math.min(de, C.VICINA_KM);
    if (de > C.LIM) return;
    utili.push({ i, nome: u.nome == null ? "" : String(u.nome), la, lo, alt, t, ts, km: k, de });
  });
  utili.sort((x, y) => x.de - y.de || x.i - y.i);
  /* d. U: la mediana pesata delle t delle prime NU, peso 1 / max(de, PESO_MIN)² */
  let U = null;
  const perU = utili.slice(0, C.NU);
  if (perU.length) {
    const pesate = perU.map((u, i) => ({ t: u.t, w: 1 / Math.max(u.de, C.PESO_MIN) ** 2, i })).sort((x, y) => x.t - y.t || x.i - y.i);
    const tot = pesate.reduce((s, x) => s + x.w, 0);
    let somma = 0;
    for (const x of pesate) { somma += x.w; if (somma >= tot / 2 - 1e-9) { U = x.t; break; } }
    if (U === null) U = pesate[pesate.length - 1].t;
  }
  /* e. N: il gruppo attorno al punto dell'utente */
  const qui = gruppo(la0, lo0, quota);
  const N = qui.valore;
  /* f. B: gli scarti (gruppo − ufficiale) attorno alle ufficiali utili, nell'ordine di c, al massimo MAX_B; la mediana se almeno MIN_B */
  const scarti = [];
  for (const u of utili) {
    if (scarti.length >= C.MAX_B) break;
    const g = gruppo(u.la, u.lo, u.alt);
    if (g.valore === null) continue;
    scarti.push({ nome: u.nome, t: u.t, gruppo: g.valore, n: g.n, scarto: g.valore - u.t });
  }
  const B = scarti.length >= C.MIN_B ? mediana(scarti.map(x => x.scarto)) : null;
  /* g. NB, h. M */
  const NB = (N !== null && B !== null) ? N - B : null;
  const M = (U !== null && NB !== null) ? (U + NB) / 2 : (U !== null ? U : (NB !== null ? NB : null));
  return {
    U, N, B, NB, M,
    nU: perU.length, nN: qui.n, nB: B === null ? 0 : scarti.length,
    ufficiali: perU.map(u => ({ nome: u.nome, km: u.km, de: u.de, alt: u.alt, t: u.t, ts: u.ts })),
    scarti: B === null ? [] : scarti
  };
}
/* v112-puro-fine */

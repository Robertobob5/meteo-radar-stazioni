/* ════════════════════════════════════════════════════════════════
   Meteo Radar · il lettore ARPAE (ponte 4 · stazioni di riferimento)

   Dati aperti ARPAE-SIMC, licenza CC BY 4.0, nessuna chiave:
   https://dati-simc.arpae.it/opendata/osservati/meteo/realtime/realtime.jsonl
   Una riga = un oggetto JSON (formato DB-All.e): network, ident, lon e lat
   (interi, gradi × 100000), date (UTC), data = lista. L'elemento senza level
   né timerange porta i dati di stazione (B01019 nome, B07030 quota). Gli altri
   hanno level [tipo, l1, …], timerange [indicatore, p1, p2] e vars { Bxxyyy: { v } }.
   Temperatura B12101 in KELVIN, umidità B13003 in %, rugiada B12103 in kelvin,
   vento B11002 in m/s, pioggia B13011 in mm. Livello 103 = altezza dal suolo in
   MILLIMETRI (2 m = 2000, vento a 10 m = 10000). Timerange 254 = istantaneo;
   1 = accumulo, con p2 = durata in secondi.

   Modulo puro e a parte: non importa niente dal ponte, non scrive niente.
   Il file (~9 MB, ~6 ore di letture) si legge riga per riga con un peso
   massimo e un tempo massimo; una riga rotta si salta.
   ════════════════════════════════════════════════════════════════ */

export const ARPAE_URL = 'https://dati-simc.arpae.it/opendata/osservati/meteo/realtime/realtime.jsonl';
export const ARPAE_TEMPO_MAX_MS = 30000;          /* scaricare e leggere: oltre, si lascia stare */
export const ARPAE_PESO_MAX = 40 * 1024 * 1024;   /* il file di oggi pesa 9 MB: oltre 40 è qualcosa che non conosciamo */
export const ARPAE_ETA_MAX_S = 90 * 60;           /* una lettura più vecchia di 90 minuti non serve */
export const ARPAE_ATTRIBUZIONE = 'Dati ARPAE-SIMC (Emilia-Romagna), CC BY 4.0, dati-simc.arpae.it';
export const KELVIN = 273.15;

const num = v => (v === null || v === undefined || v === '' ? NaN : Number(v));
const arrotonda = (v, d) => Number.isFinite(v) ? Number(v.toFixed(d)) : null;

/** Rugiada con Magnus (17,625 · 243,04), da temperatura e umidità. */
export function rugiada(t, um) {
  if (!Number.isFinite(t) || !Number.isFinite(um) || um <= 0 || um > 100) return NaN;
  const g = Math.log(um / 100) + 17.625 * t / (243.04 + t);
  return 243.04 * g / (17.625 - g);
}

/** Una riga del file → oggetto, oppure null se rotta o senza le chiavi minime. */
export function leggiRiga(testo) {
  const t = String(testo || '').trim();
  if (!t || t[0] !== '{') return null;
  let o;
  try { o = JSON.parse(t); } catch (_) { return null; }
  if (!o || typeof o !== 'object' || !Array.isArray(o.data)) return null;
  if (!Number.isFinite(Number(o.lat)) || !Number.isFinite(Number(o.lon))) return null;
  if (typeof o.date !== 'string' || !Number.isFinite(Date.parse(o.date))) return null;
  return o;
}

/** I dati di una riga: stazione (nome, quota) e misure istantanee/di accumulo. */
export function estraiRiga(o) {
  const fuori = { nome: '', alt: NaN, t: NaN, um: NaN, td: NaN, vento: NaN, pio: NaN };
  for (const d of o.data) {
    if (!d || typeof d !== 'object' || !d.vars || typeof d.vars !== 'object') continue;
    const v = d.vars, val = k => (v[k] && typeof v[k] === 'object' ? v[k].v : undefined);
    if (!d.level && !d.timerange) {
      if (typeof val('B01019') === 'string') fuori.nome = val('B01019').trim();
      const q = num(val('B07030')); const q2 = num(val('B07031'));
      if (Number.isFinite(q)) fuori.alt = q; else if (Number.isFinite(q2)) fuori.alt = q2;
      continue;
    }
    const lv = Array.isArray(d.level) ? d.level : [], tr = Array.isArray(d.timerange) ? d.timerange : [];
    if (lv[0] === 103 && lv[1] === 2000 && tr[0] === 254) {              /* istantaneo a 2 m */
      const k = num(val('B12101')), um = num(val('B13003')), td = num(val('B12103'));
      if (Number.isFinite(k) && k > 200 && k < 340 && !Number.isFinite(fuori.t)) fuori.t = k - KELVIN;
      if (Number.isFinite(um) && um >= 0 && um <= 100 && !Number.isFinite(fuori.um)) fuori.um = um;
      if (Number.isFinite(td) && td > 200 && td < 340 && !Number.isFinite(fuori.td)) fuori.td = td - KELVIN;
    } else if (lv[0] === 103 && lv[1] === 10000 && tr[0] === 254) {      /* vento istantaneo a 10 m */
      const w = num(val('B11002'));
      if (Number.isFinite(w) && w >= 0 && w < 100 && !Number.isFinite(fuori.vento)) fuori.vento = w;
    } else if (lv[0] === 1 && tr[0] === 1 && tr[2] === 3600) {           /* pioggia: accumulo di UN'ORA, solo se c'è così com'è */
      const p = num(val('B13011'));
      if (Number.isFinite(p) && p >= 0 && p < 500 && !Number.isFinite(fuori.pio)) fuori.pio = p;
    }
  }
  return fuori;
}

/**
 * Legge il testo del file (anche a pezzi: `aggiungi(testo)` poi `fine()`), tenendo per ogni stazione
 * TUTTE le letture di temperatura a 2 m trovate (servono alla pagella, a parità di orario) e
 * come "ultima" quella più recente.
 */
export function nuovoLettore(adessoMs = Date.now()) {
  const staz = new Map();           /* chiave → { rete, ident, lon, lat, nome, alt, letture: [{ts, t, um, td, vento}], pio: { ts, mm } } */
  const conti = { righe: 0, rotte: 0, senzaTemperatura: 0, reti: {}, primaData: null, ultimaData: null };
  let resto = '';
  const riga = testo => {
    if (!testo.trim()) return;
    conti.righe++;
    const o = leggiRiga(testo);
    if (!o) { conti.rotte++; return; }
    conti.reti[o.network] = (conti.reti[o.network] || 0) + 1;
    if (!conti.primaData || o.date < conti.primaData) conti.primaData = o.date;
    if (!conti.ultimaData || o.date > conti.ultimaData) conti.ultimaData = o.date;
    const x = estraiRiga(o);
    const k = String(o.network) + '|' + String(o.ident) + '|' + o.lon + '|' + o.lat;
    let s = staz.get(k);
    if (!s) { s = { rete: String(o.network || ''), ident: o.ident === null || o.ident === undefined ? null : String(o.ident), lon: Number(o.lon) / 1e5, lat: Number(o.lat) / 1e5, nome: '', alt: NaN, letture: [] }; staz.set(k, s); }
    if (x.nome) s.nome = x.nome;
    if (Number.isFinite(x.alt)) s.alt = x.alt;
    const ts = Math.floor(Date.parse(o.date) / 1000);
    /* la pioggia dell'ultima ora arriva solo alle ore piene, in una riga sua: si tiene l'ultima, col SUO orario */
    if (Number.isFinite(x.pio) && (!s.pio || ts > s.pio.ts)) s.pio = { ts, mm: x.pio };
    if (!Number.isFinite(x.t)) { conti.senzaTemperatura++; return; }
    s.letture.push({ ts, t: x.t, um: x.um, td: x.td, vento: x.vento });
  };
  return {
    aggiungi(testo) {
      resto += testo;
      let i;
      while ((i = resto.indexOf('\n')) >= 0) { riga(resto.slice(0, i)); resto = resto.slice(i + 1); }
    },
    fine() {
      riga(resto); resto = '';
      const stazioni = [];
      for (const [k, s] of staz) {
        if (!s.letture.length || !Number.isFinite(s.lat) || !Number.isFinite(s.lon)) continue;
        s.letture.sort((a, b) => a.ts - b.ts);
        const ult = s.letture[s.letture.length - 1];
        const eta = adessoMs / 1000 - ult.ts;
        const id = 'arpae:' + s.rete + ':' + (s.ident || (s.lon.toFixed(5) + ',' + s.lat.toFixed(5)));
        stazioni.push({ id, chiave: k, rete: s.rete, nome: s.nome || '', la: s.lat, lo: s.lon, alt: s.alt, letture: s.letture, ultima: ult, etaS: eta, pio: s.pio || null });
      }
      return { stazioni, conti };
    }
  };
}

/** Le stazioni nel formato del file riferimenti: l'ultima lettura non più vecchia di 90 minuti. */
export function perFileRiferimenti(stazioni, adessoMs = Date.now(), maxEtaS = ARPAE_ETA_MAX_S) {
  const fuori = [];
  for (const s of stazioni) {
    const u = s.ultima;
    if (!u || adessoMs / 1000 - u.ts > maxEtaS || u.ts > adessoMs / 1000 + 600) continue;
    let td = u.td, tdDa = 'dato';
    if (!Number.isFinite(td)) { td = rugiada(u.t, u.um); tdDa = 'magnus'; }
    const r = { id: s.id, rete: s.rete, nome: s.nome, la: arrotonda(s.la, 5), lo: arrotonda(s.lo, 5), alt: Number.isFinite(s.alt) ? Math.round(s.alt) : null,
                t: arrotonda(u.t, 1) };
    if (Number.isFinite(u.um)) r.um = Math.round(u.um);
    if (Number.isFinite(td)) { r.td = arrotonda(td, 1); if (tdDa === 'magnus') r.tdCalcolata = true; }
    if (Number.isFinite(u.vento)) r.vento = Math.round(u.vento * 3.6);   /* m/s → km/h, come Netatmo e gli aeroporti */
    r.ts = u.ts;
    r.ritardo = Math.max(0, Math.round((adessoMs / 1000 - u.ts) / 60));    /* minuti fra la lettura e questo giro */
    /* pio = millimetri nell'ora finita a tsp (ore piene), se quell'ora è finita da meno di 90 minuti */
    if (s.pio && Number.isFinite(s.pio.mm) && adessoMs / 1000 - s.pio.ts <= maxEtaS) { r.pio = arrotonda(s.pio.mm, 1); r.tsp = s.pio.ts; }
    fuori.push(r);
  }
  return fuori;
}

/** Scarica e legge, riga per riga, con tempo e peso massimi. Lancia un errore chiaro se non va. */
export async function scaricaArpae(chiama = fetch, adessoMs = Date.now(), opzioni = {}) {
  const { url = ARPAE_URL, tempoMs = ARPAE_TEMPO_MAX_MS, pesoMax = ARPAE_PESO_MAX, controlla = () => {} } = opzioni;
  const segnale = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(tempoMs) : undefined;
  const r = await chiama(url, { headers: { 'User-Agent': 'MeteoRadar-ponte' }, signal: segnale });
  if (!r.ok) throw new Error('ARPAE: HTTP ' + r.status);
  const lettore = nuovoLettore(adessoMs);
  const dec = new TextDecoder('utf-8');
  let peso = 0;
  if (r.body && typeof r.body.getReader === 'function') {
    const rd = r.body.getReader();
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      peso += value.byteLength;
      controlla();                                   /* il tempo massimo del chiamante vale anche mentre si legge */
      if (peso > pesoMax) { try { await rd.cancel(); } catch (_) {} throw new Error('ARPAE: file più grande di ' + Math.round(pesoMax / 1048576) + ' MB, lo lascio stare'); }
      lettore.aggiungi(dec.decode(value, { stream: true }));
    }
    lettore.aggiungi(dec.decode());
  } else {
    const testo = await r.text();
    peso = testo.length;
    if (peso > pesoMax) throw new Error('ARPAE: file più grande di ' + Math.round(pesoMax / 1048576) + ' MB, lo lascio stare');
    lettore.aggiungi(testo);
  }
  const { stazioni, conti } = lettore.fine();
  conti.peso = peso;
  if (!conti.righe) throw new Error('ARPAE: file vuoto');
  if (conti.rotte > conti.righe * 0.2) throw new Error('ARPAE: file corrotto (' + conti.rotte + ' righe rotte su ' + conti.righe + ')');
  if (!stazioni.length) throw new Error('ARPAE: nessuna stazione con la temperatura a 2 m');
  /* un file fermo da ore non serve: l'ultima data deve essere recente (la più fresca fra tutte le stazioni) */
  let piuFresca = -Infinity;
  for (const s of stazioni) if (s.ultima.ts > piuFresca) piuFresca = s.ultima.ts;
  conti.piuFrescaTs = piuFresca;
  if (adessoMs / 1000 - piuFresca > ARPAE_ETA_MAX_S) throw new Error('ARPAE: il file non è aggiornato (ultima lettura di ' + Math.round((adessoMs / 1000 - piuFresca) / 60) + ' minuti fa)');
  return { stazioni, conti };
}

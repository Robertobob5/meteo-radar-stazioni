/* PONTE 5 · LA RETE FINTA per il giro intero:  node --import ./prove/rete_finta.mjs ponte_stazioni.mjs
   Nessuna chiamata esce davvero. Netatmo risponde con le stazioni di una copia del ramo dati (celle/, nel formato
   di getpublicdata), gli aeroporti con aeroporti.json (nel formato di aviationweather), ARPAE con un file salvato su
   disco, oppure «giu» (rete giù) o «500» (HTTP 500). L'orologio si ferma a PONTE_FINTO_ADESSO: stessi ingressi, stessi byte.
   Variabili: PONTE_FINTO_CELLE (la cartella con celle/ e aeroporti.json da servire), PONTE_FINTO_ARPAE (file .jsonl,
   «giu» o «500»), PONTE_FINTO_ADESSO (ms). Le richieste a Netatmo si contano e si stampano all'uscita.
   Solo per le prove: il programma del ponte non sa che la rete è finta. */
import fs from 'node:fs';
import path from 'node:path';

const amb = process.env;
const adesso = Number(amb.PONTE_FINTO_ADESSO);
if (Number.isFinite(adesso) && adesso > 0) Date.now = () => adesso;

const cartella = amb.PONTE_FINTO_CELLE || process.cwd();
const stazioni = [];
for (const n of fs.readdirSync(path.join(cartella, 'celle'))) {
  const j = JSON.parse(fs.readFileSync(path.join(cartella, 'celle', n), 'utf8'));
  for (const s of j.stazioni) {
    if (!Number.isFinite(s.t) || !Number.isFinite(s.ts)) continue;
    const valori = [s.t], tipi = ['temperature'];
    if (Number.isFinite(s.um)) { valori.push(s.um); tipi.push('humidity'); }
    if (Number.isFinite(s.p)) { valori.push(s.p); tipi.push('pressure'); }
    const place = { location: [s.lo, s.la], city: s.citta || '' };
    if (Number.isFinite(s.alt)) place.altitude = s.alt;
    stazioni.push({ la: s.la, lo: s.lo, grezza: { _id: s.id, place, measures: { m: { res: { [s.ts]: valori }, type: tipi } } } });
  }
}
let metar = [];
try {
  const j = JSON.parse(fs.readFileSync(path.join(cartella, 'aeroporti.json'), 'utf8'));
  const nodi = v => (v === null || v === undefined ? null : v / 1.852);
  metar = j.aeroporti.map(a => ({ icaoId: a.icao, name: a.nome, lat: a.la, lon: a.lo, temp: a.t, dewp: a.td, wdir: a.dir, wspd: nodi(a.vento), wgst: nodi(a.raff),
                                  visib: a.vis, elev: a.q, wxString: a.wx || '', clouds: a.nubi ? [{ cover: a.nubi }] : [], obsTime: a.ts, rawOb: a.grezzo }));
} catch (_) { /* senza aeroporti.json: nessun METAR */ }

let richiesteNetatmo = 0;
const json = (corpo, stato = 200) => new Response(JSON.stringify(corpo), { status: stato, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes('api.netatmo.com/oauth2/token')) { richiesteNetatmo++; return json({ access_token: 'tok-finto-0123456789', refresh_token: 'rin-finto-0123456789', expires_in: 10800 }); }
  if (u.includes('api.netatmo.com/api/getpublicdata')) {
    richiesteNetatmo++;
    const q = new URL(u).searchParams, g = k => Number(q.get(k));
    return json({ body: stazioni.filter(s => s.la >= g('lat_sw') && s.la <= g('lat_ne') && s.lo >= g('lon_sw') && s.lo <= g('lon_ne')).map(s => s.grezza) });
  }
  if (u.includes('aviationweather.gov')) return json(metar);
  if (u.includes('arpae.it')) {
    const f = amb.PONTE_FINTO_ARPAE || 'giu';
    if (f === 'giu') throw new Error('getaddrinfo ENOTFOUND dati-simc.arpae.it (rete finta)');
    if (f === '500') return new Response('guasto', { status: 500 });
    return new Response(fs.readFileSync(f));
  }
  throw new Error('rete finta: indirizzo non previsto ' + u.slice(0, 60));
};
process.on('exit', () => { console.log('[rete finta] richieste a Netatmo: ' + richiesteNetatmo); });

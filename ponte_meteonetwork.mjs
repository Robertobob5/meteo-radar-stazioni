/* ════════════════════════════════════════════════════════════════
   Meteo Radar · il lettore MeteoNetwork (ponte 4) — SPENTO

   Resta spento finché nei Secrets del repository non c'è METEONETWORK_TOKEN.
   Senza token non fa NESSUNA chiamata e non produce stazioni: dice solo
   perché è spento (si legge in indice.json → fontiRif.meteonetwork).

   Quello che si sa, verificato il 16 dicembre 2026 senza token:
   · l'API v3 sta su https://api.meteonetwork.it/v3/ e per le chiamate
     /v3/stations, /v3/data-realtime e /v3/data-daily risponde 401 e dice che
     un token v1/v2 (quelli che cominciano con «MT») NON vale per la v3;
   · la vecchia documentazione (https://api.meteonetwork.it/docs, WSDL) è
     marcata DEPRECATED.
   Quello che NON si sa (la documentazione della v3 non si è potuta leggere):
   la forma esatta della risposta, i limiti d'uso, la durata del token e la
   formula di attribuzione. Per questo, anche col token acceso, questo lettore
   per ora fa UNA SOLA chiamata di prova e annota in indice.json il codice di
   risposta e le chiavi della risposta: NON ne ricava stazioni finché la forma
   non è stata verificata da una persona con il token in mano.
   ════════════════════════════════════════════════════════════════ */

export const MN_URL = 'https://api.meteonetwork.it/v3/data-realtime';
export const MN_TEMPO_MAX_MS = 20000;
export const MN_ATTRIBUZIONE = 'Dati MeteoNetwork, CC BY 4.0, meteonetwork.it (formula esatta da confermare con la documentazione v3)';

/** Torna { attiva, stazioni, motivo, ... }. Non lancia mai. */
export async function leggiMeteoNetwork(amb = process.env, chiama = fetch) {
  const token = amb && amb.METEONETWORK_TOKEN ? String(amb.METEONETWORK_TOKEN) : '';
  if (!token) return { attiva: false, stazioni: [], motivo: 'spento: manca il segreto METEONETWORK_TOKEN' };
  try {
    const r = await chiama(MN_URL, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
                                     signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(MN_TEMPO_MAX_MS) : undefined });
    let chiavi = [];
    try { const j = await r.json(); chiavi = j && typeof j === 'object' ? Object.keys(j).slice(0, 12) : []; } catch (_) { /* non JSON */ }
    return { attiva: true, stazioni: [], http: r.status, chiavi,
             motivo: 'prova di connessione: la forma della risposta non è ancora verificata, nessuna stazione usata' };
  } catch (e) {
    return { attiva: true, stazioni: [], motivo: 'errore: ' + String(e && e.message || e).replace(/[A-Za-z0-9_\-]{32,}/g, '[TOLTO]').slice(0, 120) };
  }
}

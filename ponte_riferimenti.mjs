/* ════════════════════════════════════════════════════════════════
   Meteo Radar · STAZIONI DI RIFERIMENTO E PAGELLA (ponte 4)

   Un solo punto d'ingresso, `passoRiferimenti`, chiamato dal giro DOPO la
   reputazione e PRIMA di scrivere i file di sempre. Garanzie:

   · non cambia niente di quello che l'app v111 usa: non scrive mai in celle/,
     reputazione/, aeroporti.json; non tocca le liste che riceve (lavora su copie);
   · tutto dentro una protezione: un errore o il tempo massimo (60 s) non
     fermano né ritardano il resto del giro, e il motivo finisce in indice.json;
   · scrive SOLO file nuovi: riferimenti/<cella>.json, pagella/riepilogo.json,
     pagella/stazioni/<cella>.json, stato/pagella_attese.json;
   · le chiavi nuove di indice.json (riferimenti, celleRif, fontiRif,
     attribuzioneRif, pagella) vengono restituite a parte: il chiamante le
     aggiunge in coda, mai al posto di quelle di oggi;
   · nessuna chiamata a Netatmo.
   Spegnere tutto: PONTE_RIFERIMENTI=0.
   ════════════════════════════════════════════════════════════════ */

import fs from 'node:fs';
import path from 'node:path';
import { scaricaArpae, perFileRiferimenti, ARPAE_ATTRIBUZIONE } from './ponte_arpae.mjs';
import { leggiMeteoNetwork, MN_ATTRIBUZIONE } from './ponte_meteonetwork.mjs';
import { stimeDiAdesso, risolvi, leggiAttese, leggiRiepilogo, aggiornaRiepilogo, leggiStazioniPagella, aggiornaStazioni,
         stazioniPerCella, cellaDi, leggiJson, PAG_VERSIONE, FILE_ATTESE } from './ponte_pagella.mjs';
import { METODI_VECCHI } from './ponte_pagella_metodi.mjs';

export const TEMPO_MAX_RIF_MS = 60000;
export const CHIAVI_NUOVE = ['riferimenti', 'celleRif', 'fontiRif', 'attribuzioneRif', 'pagella'];

const finito = Number.isFinite;
const messaggio = e => String(e && e.message || e).replace(/[A-Za-z0-9_\-]{32,}/g, '[TOLTO]').slice(0, 200);

/** scrittura a due tempi: un file non resta mai a metà */
function scriviSicuro(file, dati) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  try { fs.writeFileSync(tmp, JSON.stringify(dati)); fs.renameSync(tmp, file); }
  catch (e) { try { fs.rmSync(tmp, { force: true }); } catch (_) {} throw e; }     /* disco pieno: niente .tmp lasciato sul ramo dati */
}

/** la reputazione già scritta da questo giro (reputazione/*.json): id → { f, s, q, v, n } */
export function leggiReputazioneRapida(radice) {
  const mappa = new Map();
  const cartella = path.join(radice, 'reputazione');
  let nomi = [];
  try { nomi = fs.readdirSync(cartella).filter(n => n.endsWith('.json')); } catch (_) { return mappa; }
  for (const n of nomi) {
    const j = leggiJson(path.join(cartella, n), null);
    if (!j || !j.stazioni) continue;
    for (const id of Object.keys(j.stazioni)) {
      const v = j.stazioni[id], pn = v.p && Array.isArray(v.p.notte) ? Number(v.p.notte[0]) : NaN;
      mappa.set(id, { f: Number.isFinite(Number(v.f)) && v.f !== null ? Number(v.f) : NaN, s: v.s === undefined ? NaN : Number(v.s),
                      q: Number(v.q), v: v.v, n: pn });
    }
  }
  return mappa;
}

const mediana = a => { const s = a.filter(finito).sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const perc = (a, p) => { const s = a.filter(finito).sort((x, y) => x - y); return s.length ? s[Math.floor(p * (s.length - 1))] : null; };

/**
 * Il passo completo. Torna SEMPRE { extra, durataMs } e non lancia mai.
 *   stazioni: le Netatmo del giro   aeroporti: i METAR del giro   radice: la cartella del ramo dati
 */
export async function passoRiferimenti(opz) {
  const { radice, adessoMs = Date.now(), chiama = fetch, registro = console, amb = process.env,
          orologio = Date.now, tempoMaxMs = TEMPO_MAX_RIF_MS, arpae = {} } = opz;
  const t0 = orologio();
  let scaduto = false, timer = null;
  const controlla = () => { if (scaduto || orologio() - t0 > tempoMaxMs) throw new Error('tempo scaduto'); };
  const precedente = leggiJson(path.join(radice, 'indice.json'), {}) || {};
  const prima = precedente.fontiRif && precedente.fontiRif.arpae ? precedente.fontiRif.arpae : {};

  const lavoro = (async () => {
    /* copie: il resto del giro non deve poter essere toccato da niente di quello che sta qui */
    const netatmo = (opz.stazioni || []).map(s => ({ id: s.id, la: s.la, lo: s.lo, alt: s.alt, t: s.t, um: s.um, ts: s.ts }));
    const aerop = (opz.aeroporti || []).map(a => Object.assign({}, a));
    const tsS = Math.floor(adessoMs / 1000);
    const fonti = {};

    /* 1 · ARPAE */
    let scarico = null, errArpae = null;
    try {
      scarico = await scaricaArpae(chiama, adessoMs, Object.assign({}, arpae, { controlla, tempoMs: Math.min(arpae.tempoMs || 30000, Math.max(1000, tempoMaxMs - 5000)) }));
    } catch (e) { errArpae = messaggio(e); }
    controlla();
    /* 2 · MeteoNetwork (spento senza token) */
    const mn = await leggiMeteoNetwork(amb, chiama);
    controlla();
    fonti.meteonetwork = { attiva: mn.attiva, stazioni: mn.stazioni.length, motivo: mn.motivo };
    if (mn.http !== undefined) fonti.meteonetwork.http = mn.http;
    if (mn.chiavi) fonti.meteonetwork.chiavi = mn.chiavi;

    let riferimenti = [], celle = null, lag = null;
    if (scarico) {
      riferimenti = perFileRiferimenti(scarico.stazioni, adessoMs);
      celle = {};
      for (const r of riferimenti) (celle[cellaDi(r.la, r.lo)] = celle[cellaDi(r.la, r.lo)] || []).push(r);
      const rit = riferimenti.map(r => r.ritardo);
      lag = { mediana: mediana(rit), p90: perc(rit, 0.9) };
      fonti.arpae = { ultimoSuccesso: adessoMs, stazioni: riferimenti.length, errore: null, righe: scarico.conti.righe, righeRotte: scarico.conti.rotte,
                      ritardoMedianoMin: lag.mediana, ritardoP90Min: lag.p90, reti: riferimenti.reduce((m, r) => (m[r.rete] = (m[r.rete] || 0) + 1, m), {}) };
    } else {
      fonti.arpae = { ultimoSuccesso: prima.ultimoSuccesso || null, stazioni: prima.stazioni || 0, errore: errArpae };
    }

    /* 3 · la pagella (solo se ARPAE ha risposto: senza la lettura vera non c'è niente da confrontare) */
    const pag = { attese: 0, nuoveStime: 0, risolte: 0, buttate: 0, confronti30g: null, errore: null };
    let scritture = null;
    if (scarico) {
      try {
        const rep = leggiReputazioneRapida(radice);
        const letture = new Map(scarico.stazioni.map(s => [s.id, s.letture.map(l => ({ ts: l.ts, t: l.t }))]));
        controlla();
        const { attese, usate } = leggiAttese(radice);
        const ris = risolvi(attese, letture, tsS, { usate });
        const nuove = stimeDiAdesso(riferimenti, netatmo, rep, aerop, tsS, controlla);
        controlla();
        const riepilogo = aggiornaRiepilogo(leggiRiepilogo(radice), ris.risolte, adessoMs);
        const memoria = aggiornaStazioni(leggiStazioniPagella(radice), ris.risolte, riferimenti, adessoMs);
        const filtroStaz = stazioniPerCella(memoria, adessoMs);
        const attFuori = ris.restano.concat(nuove);
        pag.attese = attFuori.length; pag.nuoveStime = nuove.length; pag.risolte = ris.risolte.length; pag.buttate = ris.buttate; pag.confronti30g = riepilogo.confronti;
        /* ponte 5 · quante stime nuove hanno la regola della v112 (solo nel registro: indice.json resta com'è) */
        const con112 = k => nuove.filter(a => Number.isFinite(a.s[k])).length, i0 = METODI_VECCHI.length;
        registro.log('  · pagella: ' + nuove.length + ' stime nuove, ' + ris.risolte.length + ' confronti; regola v112: U ' + con112(i0) + ', NB ' + con112(i0 + 1) + ', M ' + con112(i0 + 2));
        scritture = { riepilogo, filtroStaz, attese: { versione: PAG_VERSIONE, aggiornato: adessoMs, attese: attFuori, usate: [...ris.usate].sort() } };
      } catch (e) { pag.errore = messaggio(e); registro.log('  ⚠ pagella: ' + pag.errore + ' (celle, reputazione e aeroporti non ne risentono)'); }
    }
    controlla();

    /* 4 · le scritture, tutte insieme e in un attimo (se il tempo è scaduto, non si scrive niente) */
    if (scaduto) throw new Error('tempo scaduto');
    let celleRif;
    if (scarico) {
      const cartella = path.join(radice, 'riferimenti');
      fs.rmSync(cartella, { recursive: true, force: true });
      celleRif = {};
      for (const k of Object.keys(celle)) { scriviSicuro(path.join(cartella, k + '.json'), { aggiornato: adessoMs, attribuzione: ARPAE_ATTRIBUZIONE, stazioni: celle[k] }); celleRif[k] = celle[k].length; }
    } else {
      celleRif = precedente.celleRif || {};
    }
    if (scritture) {
      scriviSicuro(path.join(radice, 'pagella', 'riepilogo.json'), scritture.riepilogo);
      fs.rmSync(path.join(radice, 'pagella', 'stazioni'), { recursive: true, force: true });
      for (const k of Object.keys(scritture.filtroStaz)) scriviSicuro(path.join(radice, 'pagella', 'stazioni', k + '.json'), scritture.filtroStaz[k]);
      scriviSicuro(path.join(radice, ...FILE_ATTESE), scritture.attese);
    }
    const nStaz = scarico ? riferimenti.length : (precedente.riferimenti && precedente.riferimenti.stazioni) || 0;
    return {
      riferimenti: { aggiornato: scarico ? adessoMs : (precedente.riferimenti && precedente.riferimenti.aggiornato) || null, stazioni: nStaz, errore: errArpae },
      celleRif, fontiRif: fonti,
      attribuzioneRif: [ARPAE_ATTRIBUZIONE].concat(fonti.meteonetwork.attiva && fonti.meteonetwork.stazioni ? [MN_ATTRIBUZIONE] : []),
      pagella: pag
    };
  })();
  lavoro.catch(() => {});     /* se il tempo scade prima, il suo errore tardivo non deve diventare un crollo */

  try {
    const fine = new Promise((_, rifiuta) => { timer = setTimeout(() => { scaduto = true; rifiuta(new Error('tempo scaduto (' + Math.round(tempoMaxMs / 1000) + ' s)')); }, tempoMaxMs); });
    const extra = await Promise.race([lavoro, fine]);
    return { extra: pulisci(extra), durataMs: orologio() - t0 };
  } catch (e) {
    scaduto = true;
    const motivo = messaggio(e);
    registro.log('  ⚠ riferimenti: ' + motivo + ' (celle, reputazione e aeroporti non ne risentono)');
    return { extra: pulisci({
      riferimenti: { aggiornato: (precedente.riferimenti && precedente.riferimenti.aggiornato) || null, stazioni: (precedente.riferimenti && precedente.riferimenti.stazioni) || 0, errore: motivo },
      celleRif: precedente.celleRif || {},
      fontiRif: { arpae: { ultimoSuccesso: prima.ultimoSuccesso || null, stazioni: prima.stazioni || 0, errore: motivo }, meteonetwork: { attiva: false, motivo: 'non letta: ' + motivo } },
      attribuzioneRif: [ARPAE_ATTRIBUZIONE],
      pagella: { errore: motivo }
    }), durataMs: orologio() - t0 };
  } finally { if (timer) clearTimeout(timer); }
}

/** solo le chiavi nuove: niente può prendere il posto di una chiave di oggi */
export function pulisci(extra) {
  const fuori = {};
  for (const k of CHIAVI_NUOVE) if (extra && extra[k] !== undefined) fuori[k] = extra[k];
  return fuori;
}

/* LA PROVA DELLA REGOLA D'ORO: a ingressi fissi (Netatmo finto, orologio fermo) i file di oggi escono
   identici byte per byte con la parte nuova SPENTA, ACCESA e ROTTA (ARPAE muto, errore di rete, HTTP 500,
   file corrotto, file enorme, file fermo, tempo scaduto). In indice.json cambiano solo le chiavi nuove, in coda. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { giro } from '../ponte_stazioni.mjs';
import { CHIAVI_NUOVE } from '../ponte_riferimenti.mjs';

const ADESSO = Date.parse('2026-12-16T09:20:00Z');
const realeNow = Date.now;
const pezzo = fs.readFileSync(new URL('./arpae_pezzo.jsonl', import.meta.url), 'utf8');
const muto = { log() {} };

/* 120 stazioni Netatmo finte, sempre le stesse, attorno a Bologna */
function stazioniFinte() {
  const fuori = []; let seme = 12345;
  const rnd = () => (seme = (seme * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 120; i++) {
    const la = 44.2 + rnd() * 0.55, lo = 11.0 + rnd() * 0.9, t = 3 + rnd() * 4, ts = Math.floor(ADESSO / 1000) - 300 - Math.floor(rnd() * 900);
    const id = '70:ee:50:' + i.toString(16).padStart(2, '0') + ':00:01';
    fuori.push({ _id: id, place: { location: [lo, la], altitude: 20 + Math.floor(rnd() * 400), city: 'Finta ' + i },
      measures: { m1: { res: { [ts]: [t, 70 + Math.floor(rnd() * 25)] }, type: ['temperature', 'humidity'] } } });
  }
  return fuori;
}
const FINTE = stazioniFinte();

function netatmoFinto(arpae) {
  return async (url, opz = {}) => {
    const u = String(url);
    const json = (corpo, stato = 200) => new Response(JSON.stringify(corpo), { status: stato, headers: { 'content-type': 'application/json' } });
    if (u.includes('api.netatmo.com/oauth2/token')) return json({ access_token: 'tok-finto-0123456789', refresh_token: 'rin-finto-0123456789', expires_in: 10800 });
    if (u.includes('api.netatmo.com/api/getpublicdata')) {
      const q = new URL(u).searchParams, g = k => Number(q.get(k));
      return json({ body: FINTE.filter(s => s.place.location[1] >= g('lat_sw') && s.place.location[1] <= g('lat_ne') && s.place.location[0] >= g('lon_sw') && s.place.location[0] <= g('lon_ne')) });
    }
    if (u.includes('aviationweather.gov')) return json([{ icaoId: 'LIPE', name: 'Bologna/Marconi Arpt', lat: 44.531, lon: 11.297, temp: 5, dewp: 1, wdir: 220, wspd: 4, visib: '6+', elev: 37,
      obsTime: Math.floor(ADESSO / 1000) - 1800, rawOb: 'METAR LIPE 160850Z 22004KT CAVOK 05/01 Q1032', clouds: [] }]);
    if (u.includes('arpae.it')) return arpae(u, opz);
    throw new Error('rete non attesa: ' + u);
  };
}
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const tutti = d => { const o = []; const va = p => { for (const n of fs.readdirSync(p).sort()) { const f = path.join(p, n); fs.statSync(f).isDirectory() ? va(f) : o.push(path.relative(d, f)); } }; if (fs.existsSync(d)) va(d); return o; };

async function unGiro(nome, arpae, extraAmb = {}) {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'ident-' + nome + '-'));
  Date.now = () => ADESSO;                         /* orologio fermo: stessi ingressi, stessi byte */
  try {
    const amb = { NETATMO_CLIENT_ID: 'id-finto-123456', NETATMO_CLIENT_SECRET: 'segreto-finto-123456', NETATMO_REFRESH_TOKEN: 'rin-finto-0123456789', ...extraAmb };
    const r = await giro(amb, radice, netatmoFinto(arpae), muto, async () => {});
    return { radice, r };
  } finally { Date.now = realeNow; }
}
const OGGI = ['celle', 'reputazione', 'aeroporti.json', 'mattonelle.json', path.join('stato', 'chiamate.json'), path.join('stato', 'orario.json')];   /* i .enc no: hanno un IV casuale */
const impronta = radice => {
  const o = {};
  for (const f of tutti(radice)) if (OGGI.some(x => f === x || f.startsWith(x + path.sep))) o[f] = sha(path.join(radice, f));
  return o;
};
const indiceVecchio = radice => { const j = JSON.parse(fs.readFileSync(path.join(radice, 'indice.json'), 'utf8')); for (const k of CHIAVI_NUOVE) delete j[k]; return JSON.stringify(j); };

let base;
test('base: parte nuova SPENTA (PONTE_RIFERIMENTI=0) → nessun file nuovo, nessuna chiave nuova', async () => {
  base = await unGiro('spenta', () => { throw new Error('ARPAE non deve essere chiamato'); }, { PONTE_RIFERIMENTI: '0' });
  const file = tutti(base.radice);
  assert.ok(Object.keys(impronta(base.radice)).length >= 4, 'ci sono le celle e la reputazione: ' + file.length);
  assert.ok(!file.some(f => /^(riferimenti|pagella)/.test(f)) && !fs.existsSync(path.join(base.radice, 'stato', 'pagella_attese.json')));
  const indice = JSON.parse(fs.readFileSync(path.join(base.radice, 'indice.json'), 'utf8'));
  for (const k of CHIAVI_NUOVE) assert.ok(!(k in indice), k);
});

const arpaeBuono = async () => new Response(pezzo);
const scenari = [
  ['accesa', arpaeBuono, {}, null],
  ['arpae-rete-giu', async () => { throw new Error('getaddrinfo ENOTFOUND'); }, {}, /ENOTFOUND/],
  ['arpae-500', async () => new Response('guasto', { status: 500 }), {}, /HTTP 500/],
  ['arpae-corrotto', async () => new Response('{{{ non json\n'.repeat(80)), {}, /corrotto/],
  ['arpae-vuoto', async () => new Response(''), {}, /vuoto/],
  ['arpae-troppo-grande', async () => new Response('x'.repeat(41 * 1024 * 1024)), {}, /più grande/],
  ['arpae-fermo', async () => new Response(pezzo.split('\n').map(l => l.replace(/2026-12-16T0[89]:/g, '2026-12-16T03:')).join('\n')), {}, /non è aggiornato/],
  ['tempo-scaduto', () => new Promise(() => {}), { PONTE_RIFERIMENTI_MS: '1500' }, /tempo scaduto/]    /* ARPAE che non risponde MAI, neanche all'abort */
];
for (const [nome, arpae, amb, errore] of scenari) {
  test('parte nuova ' + nome.toUpperCase() + ': celle, reputazione, aeroporti e mattonelle identici byte per byte a quelli della base', async () => {
    const { radice } = await unGiro(nome, arpae, amb);
    assert.deepEqual(impronta(radice), impronta(base.radice), 'file di oggi diversi dalla base');
    assert.equal(indiceVecchio(radice), indiceVecchio(base.radice), 'indice.json: le chiavi di oggi sono cambiate');
    /* le chiavi nuove stanno IN CODA: il testo vecchio è un prefisso del nuovo */
    const nuovo = fs.readFileSync(path.join(radice, 'indice.json'), 'utf8'), vecchio = fs.readFileSync(path.join(base.radice, 'indice.json'), 'utf8');
    assert.ok(nuovo.startsWith(vecchio.slice(0, -1)), 'le chiavi nuove non sono in coda');
    const indice = JSON.parse(nuovo);
    assert.ok(indice.fontiRif && indice.fontiRif.arpae && indice.fontiRif.meteonetwork, 'fontiRif');
    if (errore) {
      assert.match(String(indice.fontiRif.arpae.errore || indice.riferimenti.errore), errore);
      assert.ok(!fs.existsSync(path.join(radice, 'riferimenti')) || tutti(path.join(radice, 'riferimenti')).length === 0, 'senza ARPAE nessun file di riferimenti nuovo');
    } else {
      assert.equal(indice.fontiRif.arpae.errore, null);
      assert.ok(indice.riferimenti.stazioni >= 6, 'stazioni ARPAE: ' + indice.riferimenti.stazioni);
      assert.ok(fs.existsSync(path.join(radice, 'riferimenti', '44_11.json')) && fs.existsSync(path.join(radice, 'pagella', 'riepilogo.json')) && fs.existsSync(path.join(radice, 'stato', 'pagella_attese.json')));
      const cella = JSON.parse(fs.readFileSync(path.join(radice, 'celle', tutti(path.join(radice, 'celle'))[0]), 'utf8'));
      assert.ok(cella.stazioni.every(s => !String(s.id).startsWith('arpae:')), 'nessun id arpae dentro celle/');
    }
    console.log('   ' + nome + ': ' + Object.keys(impronta(radice)).length + ' file di oggi identici' + (errore ? ' · motivo in indice: ' + String(indice.fontiRif.arpae.errore).slice(0, 60) : ' · stazioni ARPAE ' + indice.riferimenti.stazioni));
  });
}

test('una risposta ARPAE senza senso (oggetto strano che lancia) non ferma il giro', async () => {
  const { radice } = await unGiro('imprevisto', async () => ({ ok: true, body: 42, text: async () => { throw new Error('boom'); } }), {});
  assert.deepEqual(impronta(radice), impronta(base.radice));
});

test('nessuna chiamata a Netatmo in più: stesso numero di richieste con la parte nuova accesa e spenta', async () => {
  const conta = async (extra, arpae) => {
    let n = 0;
    const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'ident-conta-'));
    const f = netatmoFinto(arpae);
    Date.now = () => ADESSO;
    try {
      await giro({ NETATMO_CLIENT_ID: 'id-finto-123456', NETATMO_CLIENT_SECRET: 'segreto-finto-123456', NETATMO_REFRESH_TOKEN: 'rin-finto-0123456789', ...extra }, radice,
        (u, o) => { if (/api\.netatmo\.com/.test(String(u))) n++; return f(u, o); }, muto, async () => {});
    } finally { Date.now = realeNow; }
    return n;
  };
  const spenta = await conta({ PONTE_RIFERIMENTI: '0' }, arpaeBuono), accesa = await conta({}, arpaeBuono);
  assert.equal(accesa, spenta); assert.ok(spenta > 0);
  console.log('   richieste a Netatmo: ' + spenta + ' spenta, ' + accesa + ' accesa');
});

test('modulo nuovo con un ERRORE DI SINTASSI: il ponte parte lo stesso e i file di oggi sono identici alla base', async () => {
  /* si copia il programma del ponte in una cartella a parte, accanto a un ponte_riferimenti.mjs che non si può nemmeno leggere */
  const copia = fs.mkdtempSync(path.join(os.tmpdir(), 'ident-rotto-'));
  const qui = path.dirname(new URL(import.meta.url).pathname);
  fs.copyFileSync(path.join(qui, '..', 'ponte_stazioni.mjs'), path.join(copia, 'ponte_stazioni.mjs'));
  fs.writeFileSync(path.join(copia, 'ponte_riferimenti.mjs'), 'export const x = ;;; {{{ rotto\n');
  const { giro: giroRotto } = await import(path.join(copia, 'ponte_stazioni.mjs'));
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'ident-rotto-dati-'));
  Date.now = () => ADESSO;
  let r;
  try { r = await giroRotto({ NETATMO_CLIENT_ID: 'id-finto-123456', NETATMO_CLIENT_SECRET: 'segreto-finto-123456', NETATMO_REFRESH_TOKEN: 'rin-finto-0123456789' }, radice, netatmoFinto(arpaeBuono), muto, async () => {}); }
  finally { Date.now = realeNow; }
  assert.ok(r && r.stazioni > 0, 'il giro è andato a buon fine');
  assert.deepEqual(impronta(radice), impronta(base.radice));
  assert.equal(indiceVecchio(radice), indiceVecchio(base.radice));
  const indice = JSON.parse(fs.readFileSync(path.join(radice, 'indice.json'), 'utf8'));
  assert.match(String(indice.riferimenti && indice.riferimenti.errore), /Unexpected|SyntaxError|token|rotto/i);
  console.log('   modulo rotto: motivo in indice: ' + indice.riferimenti.errore.slice(0, 70));
});

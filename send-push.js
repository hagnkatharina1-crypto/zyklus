// Wird von GitHub Actions zu den Erinnerungszeiten gestartet und schickt die Tages-Benachrichtigung.
import webpush from 'web-push';
import { CYCLE_CONTENT as C } from '../docs/content.js';
import { makeCycle, parse, GOF } from '../docs/cycle.js';

const { FIREBASE_PROJECT_ID, FIREBASE_API_KEY, COUPLE_CODE, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, APP_URL, FORCE } = process.env;
for (const [k, v] of Object.entries({ FIREBASE_PROJECT_ID, FIREBASE_API_KEY, COUPLE_CODE, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, APP_URL })) {
  if (!v) { console.error(`Secret fehlt: ${k}`); process.exit(1); }
}
const force = FORCE === 'true';

// Uhrzeit in Deutschland/Italien (Sommer- und Winterzeit automatisch)
const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false })
  .formatToParts(new Date()).map(p => [p.type, p.value]));
const todayIso = `${parts.year}-${parts.month}-${parts.day}`;
const wd = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[parts.weekday];
const nowMin = (+parts.hour % 24) * 60 + +parts.minute;
// Mo–Do 17:45, Fr 15:00, Sa/So 11:00
const target = { 0: 660, 1: 1065, 2: 1065, 3: 1065, 4: 1065, 5: 900, 6: 660 }[wd];
const late = nowMin - target;
if (!force && (late < -10 || late > 150)) { console.log(`Nicht die richtige Uhrzeit (${parts.hour}:${parts.minute}), nichts zu tun.`); process.exit(0); }

const base = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/couples/${COUPLE_CODE}`;
const key = `key=${FIREBASE_API_KEY}`;
const fromFS = f => 'stringValue' in f ? f.stringValue : 'integerValue' in f ? +f.integerValue : 'doubleValue' in f ? f.doubleValue : 'booleanValue' in f ? f.booleanValue
  : 'arrayValue' in f ? (f.arrayValue.values || []).map(fromFS) : 'mapValue' in f ? Object.fromEntries(Object.entries(f.mapValue.fields || {}).map(([k, x]) => [k, fromFS(x)])) : null;
const docToObj = j => Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, fromFS(v)]));

const r = await fetch(`${base}?${key}`);
if (r.status === 404) { console.log('Noch keine Daten eingetragen.'); process.exit(0); }
if (!r.ok) { console.error('Firestore-Fehler', r.status, await r.text()); process.exit(1); }
const state = docToObj(await r.json());
if (!force && state.lastPush === todayIso) { console.log('Heute schon gesendet.'); process.exit(0); }

const Y = makeCycle(state, parse(todayIso));
const cd = Y.cdFor(Y.today), k = Y.phaseOf(cd);
const message = lang => {
  const U = C.UI[lang], ph = C.PH[lang][k], note = (state.note || '').trim();
  const title = `${lang === 'it' ? 'Oggi' : 'Heute'}: ${C.GROUPS[lang][GOF[k]].name}`;
  let body = `${U.dayOf(cd, Y.L)} · ${ph.name}. ${Y.dayNote(C.NOTES[lang], cd)}`;
  if (note) body += `\n${U.noteFrom}: ${note}`;
  else body += `\n${ph.emo.do[cd % ph.emo.do.length]}`;
  return JSON.stringify({ title, body });
};

webpush.setVapidDetails(APP_URL, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
const sr = await fetch(`${base}/subs?pageSize=50&${key}`);
const subs = sr.ok ? ((await sr.json()).documents || []) : [];
let sent = 0;
for (const doc of subs) {
  const s = docToObj(doc);
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, message(s.lang === 'de' ? 'de' : 'it'), { TTL: 6 * 3600 });
    sent++;
  } catch (e) {
    console.log('Senden fehlgeschlagen:', e.statusCode || e.message);
    if (e.statusCode === 404 || e.statusCode === 410) await fetch(`https://firestore.googleapis.com/v1/${doc.name}?${key}`, { method: 'DELETE' });
  }
}
await fetch(`${base}?updateMask.fieldPaths=lastPush&${key}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { lastPush: { stringValue: todayIso } } }) });
console.log(`Gesendet an ${sent} von ${subs.length} Geräten (Zyklustag ${cd}, Phase ${k}).`);

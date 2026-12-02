import { CYCLE_CONTENT as C } from './content.js';
import { ORDER, SUBS, GOF, CH, DEFAULTS, okDate, iso, parse, addD, days, makeCycle } from './cycle.js';

const CFG = window.ZYKLUS_CONFIG || {};
const X = {
  it: {
    gateT: 'Codice di coppia', gateLead: 'Inserisci una volta il codice che hai ricevuto. Resta salvato su questo telefono.', gateBtn: 'Apri', gateBad: 'Il codice non è valido (almeno 32 caratteri).',
    pushT: 'Notifiche', pushLead: 'Ricevi ogni giorno un avviso con la fase di oggi: lun–gio alle 17:45, venerdì alle 15:00, sabato e domenica alle 11:00.',
    pushBtn: 'Attiva le notifiche', pushTest: 'Notifica di prova', pushOn: 'Le notifiche sono attive su questo telefono.', pushOff: 'Le notifiche non sono ancora attive su questo telefono.',
    pushDenied: 'Le notifiche sono bloccate. Attivale nelle impostazioni del telefono per questa app.', pushErr: 'Attivazione non riuscita, riprova.',
    pushNoSupport: 'Questo browser non supporta le notifiche.', iosHint: 'iPhone: apri questa pagina in Safari, tocca Condividi (quadrato con freccia) e poi «Aggiungi alla schermata Home». Poi apri l\'app dall\'icona e attiva qui le notifiche.',
    installBtn: 'Installa l\'app', testTitle: 'Funziona!', testBody: 'Da ora riceverai qui i promemoria sul ciclo.',
    syncErr: 'Dati non raggiungibili. Controlla la connessione.', setupErr: 'L\'app non è ancora configurata (config.js).', codeChange: 'Cambia codice di coppia'
  },
  de: {
    gateT: 'Paar-Code', gateLead: 'Gib einmal den Code ein, den du bekommen hast. Er bleibt auf diesem Handy gespeichert.', gateBtn: 'Öffnen', gateBad: 'Der Code ist ungültig (mindestens 32 Zeichen).',
    pushT: 'Benachrichtigungen', pushLead: 'Jeden Tag eine Nachricht mit der heutigen Phase: Mo–Do um 17:45, freitags um 15:00, Sa und So um 11:00.',
    pushBtn: 'Benachrichtigungen einschalten', pushTest: 'Test-Benachrichtigung', pushOn: 'Benachrichtigungen sind auf diesem Handy aktiv.', pushOff: 'Benachrichtigungen sind auf diesem Handy noch nicht aktiv.',
    pushDenied: 'Benachrichtigungen sind blockiert. Schalte sie in den Handy-Einstellungen für diese App frei.', pushErr: 'Einschalten hat nicht geklappt, bitte nochmal versuchen.',
    pushNoSupport: 'Dieser Browser unterstützt keine Benachrichtigungen.', iosHint: 'iPhone: Diese Seite in Safari öffnen, auf Teilen (Quadrat mit Pfeil) tippen und „Zum Home-Bildschirm“ wählen. Dann die App über das Symbol öffnen und hier die Benachrichtigungen einschalten.',
    installBtn: 'App installieren', testTitle: 'Es funktioniert!', testBody: 'Ab jetzt kommen hier die Zyklus-Erinnerungen an.',
    syncErr: 'Daten nicht erreichbar. Bitte Internetverbindung prüfen.', setupErr: 'Die App ist noch nicht eingerichtet (config.js).', codeChange: 'Paar-Code ändern'
  }
};

let lang = 'it'; try { const l = localStorage.getItem('zyklus-lang'); if (l === 'de' || l === 'it') lang = l; } catch (_) {}
let code = ''; try { code = localStorage.getItem('zyklus-code') || ''; } catch (_) {}
const hashCode = (location.hash.match(/code=([A-Za-z0-9_-]{32,})/) || [])[1];
if (hashCode) { code = hashCode; try { localStorage.setItem('zyklus-code', code); } catch (_) {} history.replaceState(null, '', location.pathname); }

let ST = { ...DEFAULTS }, Y = null, tab = 0, sel = null, deferredInstall = null;
try { const c = JSON.parse(localStorage.getItem('zyklus-cache') || 'null'); if (c && Array.isArray(c.periods)) ST = { ...DEFAULTS, ...c }; } catch (_) {}

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); };
const U = () => C.UI[lang], XX = () => X[lang], P = k => C.PH[lang][k], G = k => C.GROUPS[lang][k], col = k => C.COLORS[GOF[k] || k];
const fmt = d => new Intl.DateTimeFormat(U().locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(d);

/* ---------- Firestore (REST) ---------- */
const docUrl = (path, extra = '') => `https://firestore.googleapis.com/v1/projects/${CFG.projectId}/databases/(default)/documents/couples/${code}${path}?key=${CFG.apiKey}${extra}`;
const toFS = v => v === null || v === undefined ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map(toFS) } }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFS(x)])) } } : { stringValue: String(v) };
const fromFS = f => 'stringValue' in f ? f.stringValue : 'integerValue' in f ? +f.integerValue : 'doubleValue' in f ? f.doubleValue : 'booleanValue' in f ? f.booleanValue
  : 'arrayValue' in f ? (f.arrayValue.values || []).map(fromFS) : 'mapValue' in f ? Object.fromEntries(Object.entries(f.mapValue.fields || {}).map(([k, x]) => [k, fromFS(x)])) : null;
const configured = () => CFG.projectId && CFG.apiKey && !/DEIN|YOUR/.test(CFG.projectId + CFG.apiKey);

async function load() {
  if (!configured() || !code) return;
  try {
    const r = await fetch(docUrl(''));
    if (r.status === 404) return;
    if (!r.ok) throw new Error(r.status);
    const j = await r.json(), d = Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, fromFS(v)]));
    ST = { len: +d.len || 26, ov: +d.ov || 13, note: String(d.note || ''), periods: (d.periods || []).filter(okDate), ovs: (d.ovs || []).filter(okDate) };
    try { localStorage.setItem('zyklus-cache', JSON.stringify(ST)); } catch (_) {}
    render(false);
  } catch (e) { msg(XX().syncErr); }
}
async function save() {
  ST.periods = [...new Set(ST.periods.filter(okDate))].sort().slice(-24);
  ST.ovs = [...new Set(ST.ovs.filter(okDate))].sort().slice(-24);
  const data = { len: ST.len, ov: ST.ov, note: ST.note || '', periods: ST.periods, ovs: ST.ovs };
  try { localStorage.setItem('zyklus-cache', JSON.stringify(data)); } catch (_) {}
  render();
  if (!configured()) return msg(XX().setupErr);
  msg(U().saving);
  try {
    const mask = Object.keys(data).map(k => '&updateMask.fieldPaths=' + k).join('');
    const r = await fetch(docUrl('', mask), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toFS(v)])) }) });
    if (!r.ok) throw new Error(r.status);
    msg(U().saved);
  } catch (e) { msg(U().err); }
}

/* ---------- Ansicht ---------- */
function ring(cd) {
  const L = Y.L, cx = 200, cy = 200, R = 168, r = 124, gap = .013; let s = '';
  const pt = (a, rr) => (cx + rr * Math.cos(a)).toFixed(1) + ' ' + (cy + rr * Math.sin(a)).toFixed(1);
  for (let i = 0; i < L; i++) {
    const a0 = (i / L) * 2 * Math.PI - Math.PI / 2 + gap, a1 = ((i + 1) / L) * 2 * Math.PI - Math.PI / 2 - gap, k = Y.phaseOf(i + 1), isT = i + 1 === Math.min(cd, L);
    s += `<path d="M${pt(a0, R)}A${R} ${R} 0 0 1 ${pt(a1, R)}L${pt(a1, r)}A${r} ${r} 0 0 0 ${pt(a0, r)}Z" fill="${col(k).c}" opacity="${isT ? 1 : .82}" stroke="${isT ? '#fff' : 'none'}" stroke-width="4"/>`;
    if (Y.fertile(i + 1)) { const am = ((i + .5) / L) * 2 * Math.PI - Math.PI / 2; s += `<circle cx="${cx + (r - 12) * Math.cos(am)}" cy="${cy + (r - 12) * Math.sin(am)}" r="${i + 1 === Y.O ? 6 : 4}" fill="#ffd34d"/>`; }
  }
  const am = ((Math.min(cd, L) - .5) / L) * 2 * Math.PI - Math.PI / 2;
  s += `<circle cx="${cx + (R + 15) * Math.cos(am)}" cy="${cy + (R + 15) * Math.sin(am)}" r="9" fill="#fff"/>`;
  s += `<text x="200" y="198" text-anchor="middle" fill="#fff" font-family="Sora" font-weight="700" font-size="68">${cd}</text><text x="200" y="230" text-anchor="middle" fill="#fff" opacity=".85" font-size="18" font-family="Nunito Sans">${esc(U().dayShort)} · ${L}</text>`;
  $('ring').innerHTML = `<svg viewBox="0 0 400 400" role="img" aria-label="${esc(U().dayOf(cd, L))}">${s}</svg>`;
}

function hero() {
  const u = U(), t = today(), cd = Y.cdFor(t), k = Y.phaseOf(cd), ph = P(k);
  document.documentElement.style.setProperty('--deep', col(k).deep);
  document.querySelector('meta[name=theme-color]').content = col(k).deep;
  document.documentElement.lang = lang;
  ring(cd);
  $('kicker').textContent = u.today + ', ' + fmt(t) + ' · ' + u.dayOf(cd, Y.L);
  $('title').textContent = G(GOF[k]).name; $('sub').textContent = SUBS[GOF[k]].length > 1 ? ph.name + ': ' + ph.short : ph.short;
  $('specialL').textContent = u.special; $('specialT').textContent = Y.dayNote(C.NOTES[lang], cd);
  const note = (ST.note || '').trim(); $('note').hidden = !note; $('noteL').textContent = u.noteFrom; $('noteT').textContent = note;
  $('needsL').textContent = u.needs;
  $('needs').innerHTML = ph.emo.do.slice(0, 3).map(x => `<li>${esc(x)}</li>`).join('');
  const per = Y.nextDateOf(1), fe = Y.fertile(cd) ? null : Y.nextDateOf(Y.O - 5);
  $('next').innerHTML = `<div>${u.until(days(t, per), esc(u.nextPeriod))}</div><div>${fe ? u.until(days(t, fe), esc(u.nextFert)) : u.inFert}</div>`;
  $('sampleNote').hidden = !Y.sample; $('sampleNote').textContent = u.sample;
  document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
  $('foot').innerHTML = esc(u.foot) + `<br><button class="btn ghost" data-act="code" style="margin-top:12px">${esc(XX().codeChange)}</button>`;
  document.title = lang === 'it' ? 'Il suo ciclo' : 'Ihr Zyklus';
}

function tabsBar() {
  $('tabbar').style.setProperty('--c', col(Y.phaseOf(Y.cdFor(today()))).c);
  $('tabs').innerHTML = U().tabs.map((n, i) => `<button role="tab" data-tab="${i}" aria-selected="${i === tab}">${esc(n)}</button>`).join('');
}
function chips() {
  const u = U(), tk = Y.phaseOf(Y.cdFor(today()));
  const g = GOF[sel], subs = SUBS[g].filter(s => Y.rangeOf(s));
  return `<div class="chips"><span>${esc(u.phase)}</span>${ORDER.map(k => `<button class="chip" data-g="${k}" style="--c:${col(k).c}" aria-pressed="${k === g}">${esc(G(k).name)}${k === GOF[tk] ? `<small>${esc(u.todayChip)}</small>` : ''}</button>`).join('')}</div>
  <div class="ph-head"><h2>${esc(G(g).name)}</h2><p>${esc(u.daysRange)} ${Y.rangeOf(g)} · ${esc(G(g).short)}</p></div>
  ${subs.length > 1 ? `<div class="subs" role="group" aria-label="${esc(u.subT)}">${subs.map(s => `<button data-ph="${s}" aria-pressed="${s === sel}"><b>${esc(u.dayShort)} ${Y.rangeOf(s)}${s === tk ? ` · ${esc(u.todayChip)}` : ''}</b>${esc(P(s).name)}</button>`).join('')}</div>` : ''}`;
}
const kurz = t => `<div class="kurz"><small>${esc(U().kurz)}</small>${esc(t)}</div>`;
const ul = a => '<ul>' + a.map(x => `<li>${esc(x)}</li>`).join('') + '</ul>';
const card = (h, body, cls = '') => `<div class="card ${cls}"><h3><i></i>${esc(h)}</h3>${body}</div>`;

function tabCycle() {
  const u = U(), x = XX(), t = today(), cd = Y.cdFor(t);
  const ws = Y.fertile(cd) ? addD(t, -(cd - (Y.O - 5))) : Y.nextDateOf(Y.O - 5), ovd = addD(ws, 5), per = Y.nextDateOf(1);
  let rows = ''; for (let i = 0; i < 7; i++) { const d = addD(ws, i), c = CH[String(i - 5)]; rows += `<div class="frow"><span class="d">${esc(fmt(d))} · ${Y.O - 5 + i}</span><span class="bar"><i style="width:${c / 33 * 100}%"></i></span><span class="v">${c}%</span></div>`; }
  const off = (t.getDay() + 6) % 7, st = addD(t, -off); let cal = u.wd.map(w => `<div class="wd">${w}</div>`).join('');
  for (let i = 0; i < 35; i++) { const d = addD(st, i), c = Y.cdFor(d), k = Y.phaseOf(c); cal += `<div class="day ${k === 'ov' ? 'dk' : ''} ${+d === +t ? 'today' : ''} ${Y.fertile(c) ? 'fe' : ''}" style="background:${col(k).c};opacity:${d < t ? .4 : 1}"><b>${d.getDate()}</b><span>${c}</span></div>`; }
  const ps = [...ST.periods].filter(okDate).sort().reverse(), os = [...ST.ovs].filter(okDate).sort().reverse();
  const tags = (a, type) => a.length ? `<div class="list">${a.map(v => `<span class="tag">${esc(fmt(parse(v)))} <button data-rm="${type}" data-d="${v}" aria-label="${esc(u.remove)}">×</button></span>`).join('')}</div>` : `<p class="hint">${esc(u.none)}</p>`;
  const pc = col(Y.phaseOf(cd)).c;
  return `<div class="grid" style="--c:${col('ov').c}">
   <div class="card"><h2 style="font-size:24px;margin-bottom:14px">${esc(u.fertT)}</h2>
    <div class="figs"><div>${esc(u.fertWin)}<b>${esc(fmt(ws))} – ${esc(fmt(addD(ws, 6)))}</b></div><div>${esc(u.ovExp)}<b>${esc(fmt(ovd))}</b></div><div style="--c:${col('p1').c}">${esc(u.nextPer)}<b>${esc(fmt(per))}</b></div></div>
    ${rows}<p class="hint">${esc(u.chartCap)}</p>
    <h3 style="font-size:16px;margin:14px 0 8px">${esc(u.signsT)}</h3>${ul(u.signs)}
    <p style="margin:14px 0 0;font-weight:700">${esc(u.notContra)}</p></div>
   <div class="card"><h2 style="font-size:24px">${esc(u.calT)}</h2><p class="hint">${esc(u.calLead)}</p><div class="cal">${cal}</div>
    <div class="legend">${ORDER.map(k => `<span style="--c:${col(k).c}">${esc(G(k).name)}</span>`).join('')}</div></div>
   <div class="card full" style="--c:${pc}"><h2 style="font-size:24px;margin-bottom:8px">${esc(x.pushT)}</h2><p class="hint">${esc(x.pushLead)}</p>
    <p class="status" id="pushStatus"></p>
    <div class="btns"><button class="btn" data-act="push" id="pushBtn">${esc(x.pushBtn)}</button><button class="btn ghost" data-act="test">${esc(x.pushTest)}</button>
     <button class="btn ghost" data-act="install" id="installBtn" hidden>${esc(x.installBtn)}</button></div>
    <p class="hint" id="iosHint" hidden>${esc(x.iosHint)}</p></div>
   <div class="card full" style="--c:${pc}"><h2 style="font-size:24px;margin-bottom:12px">${esc(u.logT)}</h2>
    <div class="grid">
     <div><form class="row" data-f="p"><label>${esc(u.perStart)}<input type="date" id="pIn" value="${iso(t)}" max="${iso(t)}"></label><button class="btn">${esc(u.add)}</button></form>
      <b style="font-size:14px">${esc(u.perList)}</b>${tags(ps, 'p')}</div>
     <div><form class="row" data-f="o"><label>${esc(u.ovOn)}<input type="date" id="oIn" value="${iso(t)}" max="${iso(t)}"></label><button class="btn">${esc(u.add)}</button></form><p class="hint">${esc(u.ovHint)}</p>
      <b style="font-size:14px">${esc(u.ovList)}</b>${tags(os, 'o')}</div>
    </div>
    <p class="hint" style="margin-top:14px">${esc(u.calc(Y.hasData, Y.L, Y.O))}</p>
    <form data-f="b"><h3 style="font-size:16px;margin-top:8px">${esc(u.basisT)}</h3><div class="basics">
     <label>${esc(u.lenL)}<input type="number" id="lenIn" min="21" max="40" value="${ST.len}"></label>
     <label>${esc(u.ovL)}<input type="number" id="ovIn" min="8" max="20" value="${ST.ov}"></label>
     <label class="full">${esc(u.noteL)}<textarea id="noteIn" rows="2" maxlength="280" placeholder="${esc(u.notePh)}">${esc(ST.note || '')}</textarea></label></div>
     <p style="margin-top:12px"><button class="btn">${esc(u.save)}</button></p></form>
    <p class="msg" id="msg"></p></div>
  </div>`;
}
function tabBody() {
  const u = U(), b = P(sel).body;
  return chips() + kurz(b.kurz) + `<div class="grid">${card(u.whatT, `<p>${esc(b.what)}</p>`)}${card(u.symT, ul(b.sym))}
  ${card(u.himT, `<p>${esc(b.him)}</p>`, 'full warn')}
  <div class="card full"><h3><i></i>${esc(u.hormT)}</h3><p class="hint">${esc(u.hormLead)}</p><div class="fig" id="hfig"></div>
  <div class="legend">${u.hn.map((n, i) => `<span style="--c:${['#d94f8a', '#7244aa', '#e0a100', '#3a8fb7'][i]}">${esc(n)}</span>`).join('')}</div></div></div>`;
}
function tabEmo() {
  const u = U(), e = P(sel).emo, q = a => `<ul class="quote">${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  return chips() + kurz(e.kurz) + `<div class="grid">${card(u.hormT2, `<p>${esc(e.horm)}</p>`)}${card(u.thT, q(e.thoughts))}
  ${card(u.doT, ul(e.do))}${card(u.sayT, q(e.say))}${card(u.avT, ul(e.avoid), 'full warn')}</div>`;
}
function tabFood() {
  const u = U(), f = P(sel).food, cd = Y.cdFor(today()), n = Y.phaseOf(cd) === sel ? cd : 0, pick = a => a[n % a.length];
  return chips() + kurz(f.kurz) + `<div class="card" style="margin-bottom:16px"><h3><i></i>${esc(u.todayT)}</h3><div class="g3">
   ${[f.F, f.M, f.S].map((a, i) => `<div class="meal"><small>${esc(u.meals[i])}</small><b>${esc(pick(a))}</b></div>`).join('')}</div></div>
  <div class="card" style="margin-bottom:16px"><h3><i></i>${esc(u.nutT)}</h3><div class="scroll"><table class="stack"><thead><tr>${u.nutH.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>
   ${f.nut.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="g3">${[f.F, f.M, f.S].map((a, i) => card(u.meals[i], ul(a))).join('')}</div>
  <div class="grid" style="margin-top:16px">${card(u.lessT, `<p>${esc(f.avoid)}</p>`)}${card(u.tipT, `<p>${esc(f.tip)}</p>`, 'warn')}</div>`;
}
function tabSport() {
  const u = U(), s = P(sel).sport;
  return chips() + kurz(s.kurz) + `<div class="card" style="margin-bottom:16px"><div class="scroll"><table class="stack"><thead><tr>${u.sportH.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>
   ${s.rows.map(r => `<tr><td>${esc(r[0])}</td><td><span class="pill ${r[1]}">${esc(u.r[r[1]])}</span></td><td>${esc(r[2])}</td></tr>`).join('')}</tbody></table></div></div>
   ${card(u.restT, `<p>${esc(s.rest)}</p>`, 'warn')}`;
}
function tabMass() {
  const u = U(), m = P(sel).mass;
  return chips() + `<div class="grid">${m.list.map(x => `<div class="card"><h3><i></i>${esc(x.n)}</h3><p class="hint">${esc(u.dur)}: ${esc(x.d)}</p><ol>${x.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>`).join('')}
  ${card(u.important, `<p>${esc(m.no)}</p>`, 'full warn')}</div>`;
}

function panel() {
  if (!sel) sel = Y.phaseOf(Y.cdFor(today()));
  $('panel').style.setProperty('--c', col(tab === 0 ? Y.phaseOf(Y.cdFor(today())) : sel).c);
  $('panel').innerHTML = [tabCycle, tabBody, tabEmo, tabFood, tabSport, tabMass][tab]();
  if (tab === 1) hormones();
  if (tab === 0) pushUI();
}
function render(full = true) {
  Y = makeCycle(ST, today()); hero(); tabsBar();
  const a = document.activeElement; if (!full && a && a.closest && a.closest('#panel form')) return;
  panel();
}

function hormones() {
  const el = $('hfig'); if (!el) return; const W = el.clientWidth, H = el.clientHeight; if (!W) return;
  const L = Y.L, o = Y.O, m = { l: 8, r: 8, t: 14, b: 30 }, g = (x, mu, s) => Math.exp(-((x - mu) ** 2) / (2 * s * s));
  const f = [d => .12 + .8 * g(d, o - 1, 2.4) + .35 * g(d, o + 7, 3.3), d => .04 + .85 * g(d, o + 7, 3.2), d => .04 + .95 * g(d, o, .9), d => .15 + .25 * g(d, 2, 3) + .4 * g(d, o, 1)], cs = ['#d94f8a', '#7244aa', '#e0a100', '#3a8fb7'];
  const Xp = d => m.l + (d - 1) / (L - 1) * (W - m.l - m.r), Yp = v => m.t + (1 - v) * (H - m.t - m.b); let s = '';
  for (let d = 1; d <= L; d++) s += `<rect x="${Xp(d) - (W - 16) / (L - 1) / 2}" y="${H - m.b + 8}" width="${(W - 16) / (L - 1)}" height="6" fill="${col(Y.phaseOf(d)).c}"/>`;
  f.forEach((fn, i) => { let p = ''; for (let d = 1; d <= L; d += .25) p += (p ? 'L' : 'M') + Xp(d).toFixed(1) + ' ' + Yp(Math.min(1, fn(d))).toFixed(1); s += `<path d="${p}" fill="none" stroke="${cs[i]}" stroke-width="3" stroke-linecap="round"/>`; });
  const cd = Math.min(Y.cdFor(today()), L); s += `<line x1="${Xp(cd)}" x2="${Xp(cd)}" y1="${m.t - 6}" y2="${H - m.b + 4}" stroke="currentColor" stroke-width="2" stroke-dasharray="4 4"/>`;
  s += `<text x="${Xp(1)}" y="${H - 1}">1</text><text x="${Xp(o)}" y="${H - 1}" text-anchor="middle">${esc(U().ovLbl)} ~${o}</text><text x="${Xp(L)}" y="${H - 1}" text-anchor="end">${L}</text>`;
  el.innerHTML = `<svg role="img" aria-label="${esc(U().hormT)}" style="color:var(--ink)">${s}</svg>`;
}
new ResizeObserver(() => { if (Y && tab === 1) hormones(); }).observe($('panel'));

const msg = t => { const e = $('msg'); if (e) e.textContent = t; };

/* ---------- Benachrichtigungen ---------- */
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64u = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
const ab2b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function pushUI() {
  const x = XX(), st = $('pushStatus'); if (!st) return;
  $('installBtn').hidden = !deferredInstall;
  $('iosHint').hidden = !(isIOS && !standalone);
  if (!pushSupported) { st.textContent = isIOS && !standalone ? x.pushOff : x.pushNoSupport; $('pushBtn').hidden = true; return; }
  if (Notification.permission === 'denied') { st.textContent = x.pushDenied; return; }
  try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); st.textContent = sub ? x.pushOn : x.pushOff; if (sub) storeSub(sub); }
  catch (_) { st.textContent = x.pushOff; }
}
async function storeSub(sub) {
  if (!configured() || !code) return;
  const j = sub.toJSON(), id = ab2b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(j.endpoint))).slice(0, 32);
  const data = { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, lang, updated: new Date().toISOString() };
  await fetch(docUrl('/subs/' + id), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toFS(v)])) }) });
}
async function enablePush() {
  const x = XX(), st = $('pushStatus');
  try {
    if (!pushSupported) { st.textContent = x.pushNoSupport; return; }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { st.textContent = x.pushDenied; return; }
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(CFG.vapidPublicKey) });
    await storeSub(sub);
    st.textContent = x.pushOn;
  } catch (e) { st.textContent = x.pushErr; }
}
async function testPush() {
  const x = XX();
  try {
    if (Notification.permission !== 'granted') await enablePush();
    if (Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(x.testTitle, { body: x.testBody, icon: 'icon-192.png', badge: 'icon-192.png', tag: 'zyklus-test' });
  } catch (_) { $('pushStatus').textContent = x.pushErr; }
}

/* ---------- Ereignisse ---------- */
document.addEventListener('click', e => {
  const lb = e.target.closest('.lang button'); if (lb) { lang = lb.dataset.lang; try { localStorage.setItem('zyklus-lang', lang); } catch (_) {} render(); gateText(); navigator.serviceWorker?.ready.then(r => r.pushManager.getSubscription()).then(s => s && storeSub(s)).catch(() => {}); return; }
  const tb = e.target.closest('[data-tab]'); if (tb) { tab = +tb.dataset.tab; render(); $('tabbar').scrollIntoView({ block: 'start' }); return; }
  const gc = e.target.closest('[data-g]'); if (gc) { const g = gc.dataset.g, tk = Y.phaseOf(Y.cdFor(today())); sel = GOF[tk] === g ? tk : (SUBS[g].find(s => Y.rangeOf(s)) || SUBS[g][0]); panel(); return; }
  const ch = e.target.closest('[data-ph]'); if (ch) { sel = ch.dataset.ph; panel(); return; }
  const rm = e.target.closest('[data-rm]'); if (rm) { const d = rm.dataset.d; if (rm.dataset.rm === 'p') ST.periods = ST.periods.filter(v => v !== d); else ST.ovs = ST.ovs.filter(v => v !== d); save(); return; }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'push') enablePush();
  if (act === 'test') testPush();
  if (act === 'install' && deferredInstall) { deferredInstall.prompt(); deferredInstall = null; $('installBtn').hidden = true; }
  if (act === 'code') { $('gate').hidden = false; $('gateIn').value = ''; }
});
document.addEventListener('submit', e => {
  const f = e.target.closest('form[data-f]'); if (!f) return; e.preventDefault(); const u = U(), k = f.dataset.f;
  if (k === 'p' || k === 'o') {
    const v = $(k === 'p' ? 'pIn' : 'oIn').value; if (!okDate(v)) return; if (parse(v) > today()) return msg(u.future);
    const arr = k === 'p' ? ST.periods : ST.ovs; if (arr.includes(v)) return msg(u.dup); arr.push(v); document.activeElement.blur(); save(); return;
  }
  ST.len = Math.min(40, Math.max(21, +$('lenIn').value || 26)); ST.ov = Math.min(20, Math.max(8, +$('ovIn').value || 13)); ST.note = $('noteIn').value.slice(0, 280);
  document.activeElement.blur(); save();
});
function gateText() { const x = XX(); $('gateT').textContent = x.gateT; $('gateLead').textContent = x.gateLead; $('gateBtn').textContent = x.gateBtn; }
$('gateForm').addEventListener('submit', e => {
  e.preventDefault(); const v = $('gateIn').value.trim().replace(/^.*code=/, '');
  if (!/^[A-Za-z0-9_-]{32,}$/.test(v)) { $('gateMsg').textContent = XX().gateBad; return; }
  code = v; try { localStorage.setItem('zyklus-code', code); } catch (_) {}
  $('gate').hidden = true; load();
});
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; const b = $('installBtn'); if (b) b.hidden = false; });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { render(false); load(); } });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(() => { if (tab === 0) pushUI(); }).catch(() => {});
gateText();
render();
if (!code) $('gate').hidden = false; else load();
setInterval(() => { if (document.visibilityState === 'visible') load(); }, 120000);

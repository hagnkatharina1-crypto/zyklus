// Gemeinsame Zyklus-Logik für die App (Browser) und den Benachrichtigungs-Versand (GitHub Actions).
export const ORDER = ['men', 'fol', 'ov', 'lut'];
export const SUBS = { men: ['p1', 'p2'], fol: ['hoch'], ov: ['ov'], lut: ['lutE', 'hunger', 'pms'] };
export const GOF = { p1: 'men', p2: 'men', hoch: 'fol', ov: 'ov', lutE: 'lut', hunger: 'lut', pms: 'lut', men: 'men', fol: 'fol', lut: 'lut' };
export const CH = { '-5': 10, '-4': 16, '-3': 14, '-2': 27, '-1': 31, '0': 33, '1': 3 };
export const DAY = 864e5;
export const okDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
export const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const days = (a, b) => Math.round((b - a) / DAY);
export const DEFAULTS = { len: 26, ov: 13, note: '', periods: [], ovs: [] };

export function makeCycle(ST, today) {
  const ps = [...new Set((ST.periods || []).filter(okDate))].sort();
  const diffs = [];
  for (let i = 1; i < ps.length; i++) { const x = days(parse(ps[i - 1]), parse(ps[i])); if (x >= 20 && x <= 40) diffs.push(x); }
  const last6 = diffs.slice(-6);
  let L = last6.length ? Math.round(last6.reduce((a, b) => a + b, 0) / last6.length) : (+ST.len || 26);
  L = Math.min(40, Math.max(21, L));
  const od = [];
  (ST.ovs || []).filter(okDate).forEach(o => {
    const o0 = parse(o); let best = null;
    ps.forEach(p => { if (parse(p) <= o0) best = p; });
    if (best) { const x = days(parse(best), o0) + 1; if (x >= 8 && x <= 20) od.push(x); }
  });
  let O = od.length ? Math.round(od.reduce((a, b) => a + b, 0) / od.length) : (+ST.ov || 13);
  O = Math.min(L - 8, Math.max(8, O));
  const last = ps.length ? parse(ps[ps.length - 1]) : addD(today, -8);
  const lutS = Math.max(O + 2, L - 9), painS = Math.max(lutS + 1, L - 6);
  const Y = { L, O, last, lutS, painS, today, sample: !ps.length, hasData: diffs.length > 0 || od.length > 0 };

  Y.phaseOf = d => {
    if (d > L) return 'pms'; if (d <= 2) return 'p1'; if (d <= 4) return 'p2';
    if (d >= O - 1 && d <= O + 1) return 'ov'; if (d < O - 1) return 'hoch'; if (d < lutS) return 'lutE'; if (d < painS) return 'hunger'; return 'pms';
  };
  Y.fertile = d => d >= O - 5 && d <= O + 1 && d <= L;
  Y.cdFor = date => {
    const diff = days(last, date);
    if (diff < 0) return ((diff % L) + L) % L + 1;
    if (diff < L) return diff + 1;
    const td = days(last, today);
    if (td >= L) { if (date <= today) return diff + 1; return (days(today, date) - 1) % L + 1; }
    return diff % L + 1;
  };
  Y.nextDateOf = target => { for (let i = 1; i <= 80; i++) { const d = addD(today, i); if (Y.cdFor(d) === target) return d; } return addD(today, 1); };
  Y.rangeOf = k => {
    const r = []; let s = null;
    for (let d = 1; d <= L + 1; d++) {
      const on = d <= L && (Y.phaseOf(d) === k || GOF[Y.phaseOf(d)] === k);
      if (on && s === null) s = d;
      if (!on && s !== null) { r.push(s === d - 1 ? '' + s : s + '–' + (d - 1)); s = null; }
    }
    return r.join(', ');
  };
  Y.dayNote = (N, cd) => {
    if (cd > L) return N.late; if (cd <= 5) return N[cd]; if (cd === O) return N.ovday;
    if (Y.fertile(cd) && cd < O) return N.fert(O - cd); if (cd === O + 1) return N.fertLast;
    if (cd === lutS) return N.lutS; if (cd === painS) return N.painS; if (cd === L) return N.last;
    const k = Y.phaseOf(cd); if (k === 'hoch') return N.hoch; if (k === 'lutE') return N.post; if (k === 'hunger') return N.lut; return N.pms;
  };
  return Y;
}

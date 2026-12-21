/* Statistik und Vergleich aus den Lochdaten. Offene eigene Runden zählen mit (nicht fürs Handicap). */
(function () {
  'use strict';
  const h = window.h;
  const pct = (a, b) => b ? Math.round(a / b * 1000) / 10 : null;
  const f1 = v => v == null ? '–' : (Math.round(v * 10) / 10).toFixed(1).replace('.', ',');
  const fp = v => v == null ? '–' : f1(v) + ' %';
  const DIR = { left: 'Links', right: 'Rechts', short: 'Kurz', long: 'Lang' };

  // rounds: [{id, played_on, course_name, holes:[{hole,par}] }], rows: hole_scores des Nutzers, clubs: {id:name}
  function compute(rounds, rows, clubs) {
    const byRound = {}; rows.forEach(r => { (byRound[r.round_id] = byRound[r.round_id] || []).push(r); });
    const o = { rounds: rounds.length, holes: 0, gross: [], putts: 0, puttRounds: 0, pen: 0, lost: 0, firN: 0, firHit: 0, firDir: { left: 0, right: 0, short: 0, long: 0 }, girN: 0, girHit: 0, girDir: { left: 0, right: 0, short: 0, long: 0 }, udN: 0, udHit: 0, puttsOnGir: 0, girHoles: 0, threePutt: 0, puttHoles: 0,
      byPar: { 3: [0, 0], 4: [0, 0], 5: [0, 0] }, dist: { eagle: 0, birdie: 0, par: 0, bogey: 0, double: 0 }, club: {}, trend: [] };
    rounds.forEach(rd => {
      const rs = byRound[rd.id] || [];
      if (rs.length !== 18) return;
      let g = 0, ps = 0;
      rs.forEach(s => {
        const par = (rd.holes.find(x => x.hole === s.hole_no) || {}).par; if (!par) return;
        const d = s.strokes - par;
        g += s.strokes; ps += s.putts; o.holes++;
        o.pen += s.penalties; o.lost += s.lost_balls; o.puttHoles++; if (s.putts >= 3) o.threePutt++;
        o.byPar[par][0] += d; o.byPar[par][1]++;
        if (d <= -2) o.dist.eagle++; else if (d === -1) o.dist.birdie++; else if (d === 0) o.dist.par++; else if (d === 1) o.dist.bogey++; else o.dist.double++;
        o.girN++; if (s.gir_hit) { o.girHit++; o.puttsOnGir += s.putts; o.girHoles++; }
        else { if (s.gir_miss) o.girDir[s.gir_miss]++; if (s.up_down != null) { o.udN++; if (s.up_down) o.udHit++; } }
        if (par >= 4 && s.fir) { o.firN++; if (s.fir === 'hit') o.firHit++; else o.firDir[s.fir]++; }
        if (s.tee_club_id) { const c = o.club[s.tee_club_id] = o.club[s.tee_club_id] || { n: 0, fN: 0, fHit: 0, d: 0 }; c.n++; c.d += d; if (par >= 4 && s.fir) { c.fN++; if (s.fir === 'hit') c.fHit++; } }
      });
      o.gross.push(g); o.puttRounds++; o.putts += ps;
      o.trend.push({ d: rd.played_on, g, name: rd.course_name });
    });
    const n = o.gross.length;
    return Object.assign(o, {
      n, avgGross: n ? o.gross.reduce((a, b) => a + b, 0) / n : null, bestGross: n ? Math.min(...o.gross) : null,
      firPct: pct(o.firHit, o.firN), girPct: pct(o.girHit, o.girN), udPct: pct(o.udHit, o.udN),
      puttsPerRound: n ? o.putts / n : null, puttsPerGir: o.girHoles ? o.puttsOnGir / o.girHoles : null, threePuttPct: pct(o.threePutt, o.puttHoles),
      penPerRound: n ? o.pen / n : null, lostPerRound: n ? o.lost / n : null,
      parAvg: [3, 4, 5].map(p => o.byPar[p][1] ? o.byPar[p][0] / o.byPar[p][1] : null)
    });
  }

  // Lädt Runden eines Nutzers nach Filter. scope: all | 1 | 5 | 10 | 20 | r:<id> | best8 | shared (opt.ids = Menge der Runden-IDs)
  // Fremde offene Runden sind per RLS unsichtbar (Admin sieht alles).
  async function load(sb, uid, scope, opt) {
    scope = scope || 'all'; opt = opt || {};
    const rr = await sb.from('rounds').select('id,played_on,status,course_name,holes,round_players!inner(user_id)').eq('round_players.user_id', uid).order('played_on', { ascending: false });
    if (rr.error) return { error: rr.error };
    const list = rr.data;
    let rounds = list;
    if (scope === 'shared') rounds = list.filter(x => opt.ids && opt.ids.has(x.id));
    else if (scope.startsWith('r:')) rounds = list.filter(x => x.id === scope.slice(2));
    else if (scope === 'best8') {
      const dd = await (opt.me === uid ? sb.from('my_differentials').select('played_on,differential,official,round_id,created_at') : sb.from('all_differentials').select('played_on,differential,official,round_id,created_at').eq('user_id', uid)).order('played_on').order('created_at');
      if (dd.error) return { error: dd.error };
      const off = dd.data.filter(x => x.official), o = window.GolfCore.indexFrom(off.map(x => Number(x.differential)));
      const ids = new Set(o ? o.usedIdx.map(i => off[i].round_id).filter(Boolean) : []);
      rounds = list.filter(x => ids.has(x.id));
    }
    else if (scope !== 'all') rounds = list.slice(0, Number(scope));
    if (!rounds.length) return { rounds: [], S: null, names: {}, list };
    const [hs, cl] = await Promise.all([
      sb.from('hole_scores').select('round_id,hole_no,strokes,putts,penalties,lost_balls,tee_club_id,fir,gir_hit,gir_miss,up_down').eq('user_id', uid).in('round_id', rounds.map(x => x.id)),
      sb.from('clubs').select('id,name').eq('user_id', uid)]);
    if (hs.error || cl.error) return { error: hs.error || cl.error };
    const names = {}; cl.data.forEach(c => { names[c.id] = c.name; });
    const S = compute(rounds, hs.data, names);
    S.openN = rounds.filter(x => x.status !== 'final' && (hs.data.filter(r => r.round_id === x.id).length === 18)).length;
    S.partial = rounds.length === 1 ? hs.data.length : 18;
    return { rounds, S, names, list };
  }

  const fmtD = s => { const [y, m, d] = s.split('-'); return d + '.' + m + '.' + y; };

  async function render(body, sb, me, scope, uid) {
    scope = scope || 'all'; uid = uid || me;
    const isPick = scope === 'pick' || scope.startsWith('r:');
    const opts = [['all', 'Alle'], ['20', 'Letzte 20'], ['10', 'Letzte 10'], ['5', 'Letzte 5'], ['1', 'Letzte Runde'], ['pick', 'Runde wählen']];
    const seg = h('div', { class: 'seg wrap' }, opts.map(([k, t]) =>
      h('button', { 'aria-selected': String(k === scope || (k === 'pick' && isPick)), on: { click: () => { body.replaceChildren(); render(body, sb, me, k, uid); } } }, t)));
    body.replaceChildren(seg);
    let L;
    if (scope === 'pick') {
      const all = await load(sb, uid, 'all');
      if (all.error) { body.append(h('p', { class: 'msg err' }, 'Laden fehlgeschlagen: ' + all.error.message)); return; }
      if (!all.list.length) { body.append(h('p', { class: 'muted' }, 'Noch keine Runden.')); return; }
      return render(body, sb, me, 'r:' + all.list[0].id, uid);
    }
    L = await load(sb, uid, scope);
    if (L.error) { body.append(h('p', { class: 'msg err' }, 'Laden fehlgeschlagen: ' + L.error.message)); return; }
    if (scope.startsWith('r:')) {
      const sel = h('select', { 'aria-label': 'Runde wählen' }, L.list.map(x => h('option', Object.assign({ value: x.id }, x.id === scope.slice(2) ? { selected: true } : {}), fmtD(x.played_on) + ' · ' + x.course_name)));
      sel.addEventListener('change', () => { body.replaceChildren(); render(body, sb, me, 'r:' + sel.value, uid); });
      body.append(h('div', { class: 'card' }, h('label', null, 'Runde', sel)));
    }
    if (!L.rounds.length) { body.append(h('div', { class: 'card tint' }, h('h3', null, 'Noch keine Runden'), h('p', { class: 'muted' }, 'Sobald eine Runde komplett erfasst ist (18 Löcher), erscheint sie hier.'))); return; }
    const S = L.S, names = L.names;
    if (!S.n) { body.append(h('p', { class: 'muted' }, scope.startsWith('r:') || scope === '1' ? 'Diese Runde ist noch nicht vollständig erfasst (' + S.partial + ' von 18 Löchern).' : 'Keine vollständig erfassten Runden (alle 18 Löcher nötig).')); return; }
    if (S.openN) body.append(h('p', { class: 'muted' }, S.openN + ' noch nicht finale Runde(n) zählen hier mit, fürs Handicap erst nach Freigabe.'));

    const tile = (l, v, s, c) => h('div', { class: 'tile ' + c }, h('div', { class: 'tl' }, l), h('div', { class: 'tv' }, v), h('div', { class: 'ts' }, s || ''));
    // Balken = echter Prozentwert (100 % = volle Breite). Bei 0 % kein Balken.
    const bar = (label, val, total) => {
      const p = total ? val / total * 100 : 0;
      const bt = h('div', { class: 'bt' });
      if (val > 0) { const f = h('div', { class: 'bf' }); f.style.width = Math.max(1.5, Math.round(p * 10) / 10) + '%'; bt.append(f); }   // per CSSOM: inline style-Attribute blockt die CSP
      return h('div', { class: 'bar' }, h('div', { class: 'bl' }, label), bt, h('div', { class: 'bv' }, val + '× · ' + f1(p) + ' %'));
    };
    const dirBars = (hit, dirs, total, hitLabel) => { const sum = Object.keys(DIR).reduce((a, k) => a + dirs[k], 0); const rest = total - hit - sum; return [bar(hitLabel, hit, total)].concat(Object.keys(DIR).map(k => bar(DIR[k], dirs[k], total)), rest > 0 ? [bar('Verfehlt, ohne Richtung', rest, total)] : []); };
    
    body.append(
      h('div', { class: 'tiles' },
        tile('Runden', String(S.n), 'Beste: ' + S.bestGross, 'blue'),
        tile('Ø Brutto', f1(S.avgGross), 'pro Runde', 'green'),
        tile('Fairways', fp(S.firPct), S.firHit + ' von ' + S.firN, 'orange'),
        tile('Grün in Regulation', fp(S.girPct), S.girHit + ' von ' + S.girN, 'purple'),
        tile('Up-and-Down', fp(S.udPct), S.udHit + ' von ' + S.udN, 'blue'),
        tile('Putts je Runde', f1(S.puttsPerRound), 'je GIR-Loch ' + f1(S.puttsPerGir), 'green'),
        tile('3 Putts und mehr', fp(S.threePuttPct), S.threePutt + ' Löcher', 'orange'),
        tile('Strafschläge', f1(S.penPerRound), 'je Runde · verlorene Bälle ' + f1(S.lostPerRound), 'purple')),
      h('div', { class: 'card' }, h('h3', null, 'Ergebnis nach Par'),
        h('div', { class: 'tiles three' }, [3, 4, 5].map((p, i) => h('div', { class: 'mini' }, h('div', { class: 'tl' }, 'Par ' + p), h('div', { class: 'tv sm' }, S.parAvg[i] == null ? '–' : (S.parAvg[i] > 0 ? '+' : '') + f1(S.parAvg[i])), h('div', { class: 'ts' }, 'Ø zu Par'))))),
      h('div', { class: 'card' }, h('h3', null, 'Verteilung der Löcher'),
        ...[['eagle', 'Eagle oder besser'], ['birdie', 'Birdie'], ['par', 'Par'], ['bogey', 'Bogey'], ['double', 'Doppelbogey+']].map(([k, t]) => bar(t, S.dist[k], S.holes))),
      h('div', { class: 'card' }, h('h3', null, 'Fairway (Par 4 und 5)'), h('p', { class: 'muted' }, 'Prozent aller erfassten Fairways. Par 3 zählt nicht mit.'), ...dirBars(S.firHit, S.firDir, S.firN, 'Getroffen')),
      h('div', { class: 'card' }, h('h3', null, 'Grün in Regulation (alle Löcher)'), h('p', { class: 'muted' }, 'Prozent aller Löcher, Par 3 eingeschlossen.'), ...dirBars(S.girHit, S.girDir, S.girN, 'Getroffen (GIR)')),
      clubCard(S, names),
      trendCard(S));
  }

  function clubCard(S, names) {
    const ids = Object.keys(S.club).sort((a, b) => S.club[b].n - S.club[a].n);
    const card = h('div', { class: 'card' }, h('h3', null, 'Abschlag nach Schläger'));
    if (!ids.length) { card.append(h('p', { class: 'muted' }, 'Noch keine Schläger beim Abschlag erfasst.')); return card; }
    card.append(h('div', { class: 'scroll' }, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Schläger'), h('th', null, 'Einsätze'), h('th', null, 'Fairway'), h('th', null, 'Ø zu Par'))),
      h('tbody', null, ids.map(id => { const c = S.club[id]; return h('tr', null, h('td', null, names[id] || '?'), h('td', null, String(c.n)), h('td', null, c.fN ? fp(pct(c.fHit, c.fN)) : '–'), h('td', null, (c.d / c.n > 0 ? '+' : '') + f1(c.d / c.n))); })))));
    return card;
  }

  function trendCard(S) {
    const card = h('div', { class: 'card' }, h('h3', null, 'Verlauf Brutto'));
    const t = S.trend.slice().sort((a, b) => a.d < b.d ? -1 : 1);
    if (t.length < 2) { card.append(h('p', { class: 'muted' }, 'Ab zwei Runden als Linie.')); return card; }
    const W = 320, H = 140, pad = 24, min = Math.min(...t.map(x => x.g)) - 2, max = Math.max(...t.map(x => x.g)) + 2;
    const X = i => pad + i * (W - 2 * pad) / (t.length - 1), Y = g => H - pad - (g - min) / (max - min) * (H - 2 * pad);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('class', 'trend'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Verlauf der Brutto-Ergebnisse');
    const pl = document.createElementNS(ns, 'polyline'); pl.setAttribute('points', t.map((x, i) => X(i) + ',' + Y(x.g)).join(' ')); pl.setAttribute('class', 'tline'); svg.append(pl);
    t.forEach((x, i) => { const c = document.createElementNS(ns, 'circle'); c.setAttribute('cx', X(i)); c.setAttribute('cy', Y(x.g)); c.setAttribute('r', 4); c.setAttribute('class', 'tdot'); const tt = document.createElementNS(ns, 'title'); tt.textContent = x.d + ': ' + x.g; c.append(tt); svg.append(c); });
    card.append(svg, h('div', { class: 'muted' }, 'Niedriger ist besser. Von ' + t[0].d + ' bis ' + t[t.length - 1].d + '.'));
    return card;
  }

  // Auswertung: Statistik | Vergleich
  async function renderEval(root, sb, me, uid, sub, picked) {
    uid = uid || me; sub = sub || 'statistik';
    const again = (k, p) => renderEval(root, sb, me, uid, k, p);
    const seg = h('div', { class: 'seg', role: 'tablist' }, [['statistik', 'Statistik'], ['vergleich', 'Vergleich']].map(([k, t]) =>
      h('button', { role: 'tab', 'aria-selected': String(k === sub), on: { click: () => again(k, picked) } }, t)));
    root.replaceChildren(h('h2', null, 'Analyse'), seg);
    const body = h('div', { class: 'stack' }); root.append(body);
    if (sub === 'statistik') return render(body, sb, me, 'all', uid);
    return compare(body, sb, me, uid, picked);
  }

  const CSCOPES = [['all', 'Alle'], ['best8', 'Beste 8 aus 20 (Handicap)'], ['5', 'Letzte 5'], ['10', 'Letzte 10'], ['20', 'Letzte 20'], ['shared', 'Nur zusammen gespielt']];
  async function compare(body, sb, me, uid, picked, cscope) {
    cscope = cscope || 'all';
    const pr = await sb.from('profiles').select('id,display_name').order('display_name');
    if (pr.error) { body.append(h('p', { class: 'msg err' }, pr.error.message)); return; }
    const sel = new Set(picked || [uid]); sel.add(uid);
    const redo = () => compare(body, sb, me, uid, [...sel], cscope);
    const chips = h('div', { class: 'chips' }, pr.data.map(p => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(sel.has(p.id)), on: { click: () => { if (p.id === uid) return; if (sel.has(p.id)) sel.delete(p.id); else sel.add(p.id); redo(); } } }, p.display_name + (p.id === uid ? ' (Ansicht)' : ''))));
    const scopeSel = h('select', { 'aria-label': 'Zeitraum' }, CSCOPES.map(([k, t]) => h('option', Object.assign({ value: k }, k === cscope ? { selected: true } : {}), t)));
    scopeSel.addEventListener('change', () => compare(body, sb, me, uid, [...sel], scopeSel.value));
    body.replaceChildren(h('div', { class: 'card' }, h('h3', null, 'Spieler vergleichen'), h('p', { class: 'muted' }, 'Wähle Mitspieler und Zeitraum. Fremde Daten: nur finale Runden.'), chips, h('label', null, 'Auswahl der Runden', scopeSel)));
    const ids = pr.data.filter(p => sel.has(p.id));
    const C = window.GolfCore;
    let shared = null;
    if (cscope === 'shared') {
      if (ids.length < 2) { body.append(h('p', { class: 'muted' }, 'Für "Nur zusammen gespielt" mindestens einen Mitspieler wählen.')); return; }
      const sets = await Promise.all(ids.map(async p => { const r = await sb.from('rounds').select('id,round_players!inner(user_id)').eq('round_players.user_id', p.id); return new Set((r.data || []).map(x => x.id)); }));
      shared = new Set([...sets[0]].filter(id => sets.every(st => st.has(id))));
      body.append(h('p', { class: 'muted' }, shared.size + ' gemeinsame Runde(n).'));
    }
    const cols = await Promise.all(ids.map(async p => {
      const [L, d] = await Promise.all([load(sb, p.id, cscope, { me, ids: shared }), sb.from('all_differentials').select('played_on,differential,official,created_at').eq('user_id', p.id).order('played_on').order('created_at')]);
      const diffs = d.error ? [] : d.data;
      const all = diffs.map(x => Number(x.differential)), off = diffs.filter(x => x.official).map(x => Number(x.differential));
      const o = C.indexFrom(off), v = C.indexFrom(all);
      return { p, S: L.S && L.S.n ? L.S : null, o, v, derr: d.error };
    }));
    if (cscope === 'best8') body.append(h('p', { class: 'muted' }, 'Es zählen die Runden, die in den besten 8 der letzten 20 vorgabewirksamen Runden liegen. golf.de-Einträge ohne App-Daten fehlen hier, weil es keine Lochdaten gibt.'));
    if (cols.some(c => c.derr)) body.append(h('p', { class: 'msg err' }, 'Handicap-Vergleich braucht migration-03.sql.'));
    const rows = [
      ['Index offiziell', c => c.o ? f1(c.o.index) : '–'], ['Index virtuell (8 aus 20)', c => c.v ? f1(c.v.index) : '–'],
      ['Runden', c => c.S ? String(c.S.n) : '–'], ['Beste Runde', c => c.S ? String(c.S.bestGross) : '–'], ['Ø Brutto', c => c.S ? f1(c.S.avgGross) : '–'],
      ['Fairways', c => c.S ? fp(c.S.firPct) : '–'], ['Grün in Regulation', c => c.S ? fp(c.S.girPct) : '–'], ['Up-and-Down', c => c.S ? fp(c.S.udPct) : '–'],
      ['Putts je Runde', c => c.S ? f1(c.S.puttsPerRound) : '–'], ['3 Putts und mehr', c => c.S ? fp(c.S.threePuttPct) : '–'], ['Strafschläge je Runde', c => c.S ? f1(c.S.penPerRound) : '–'],
      ['Ø Par 3', c => c.S ? sg(c.S.parAvg[0]) : '–'], ['Ø Par 4', c => c.S ? sg(c.S.parAvg[1]) : '–'], ['Ø Par 5', c => c.S ? sg(c.S.parAvg[2]) : '–']];
    body.append(h('div', { class: 'card' }, h('div', { class: 'scroll' }, h('table', { class: 'cmp' },
      h('thead', null, h('tr', null, h('th', null, ''), cols.map(c => h('th', null, c.p.display_name)))),
      h('tbody', null, rows.map(([l, f]) => h('tr', null, h('td', null, l), cols.map(c => h('td', null, f(c))))))))));
  }
  const sg = v => v == null ? '–' : (v > 0 ? '+' : '') + f1(v);

  window.ShotwiseStats = { render, compute, load, renderEval };
})();

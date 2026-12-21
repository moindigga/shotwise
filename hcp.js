/* Auswertung: Handicap (golf.de Scoring Record + App-Runden). Best 8 aus 20. */
(function () {
  'use strict';
  const h = window.h, C = window.GolfCore;
  const fmtDate = s => { const [y, m, d] = s.split('-'); return d + '.' + m + '.' + y; };
  const f1 = v => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',');

  async function render(root, sb, me, sub) {
    sub = sub || 'handicap';
    const seg = h('div', { class: 'seg', role: 'tablist' },
      [['handicap', 'Handicap'], ['statistik', 'Statistik']].map(([k, t]) => h('button', { role: 'tab', 'aria-selected': String(k === sub), on: { click: () => render(root, sb, me, k) } }, t)));
    root.replaceChildren(h('h2', null, 'Auswertung'), seg);
    const body = h('div', { class: 'stack' });
    root.append(body);
    if (sub === 'statistik') return stats(body, sb, me);
    return handicap(body, sb, me, () => render(root, sb, me, 'handicap'));
  }

  function stats(body, sb, me) { return window.ShotwiseStats.render(body, sb, me); }

  async function handicap(body, sb, me, again) {
    const [os, md, ix] = await Promise.all([
      sb.from('official_scores').select('id,played_on,differential,gross,format,tournament,club_no,holes,round_id,created_at').eq('user_id', me).order('played_on', { ascending: false }),
      sb.from('my_differentials').select('played_on,differential,official,source,round_id,created_at').order('played_on').order('created_at'),
      sb.from('official_index_reports').select('id,reported_on,hcp_index').eq('user_id', me).order('reported_on', { ascending: false }).limit(1)]);
    const err = os.error || md.error || ix.error;
    if (err) { body.append(h('p', { class: 'msg err' }, 'Laden fehlgeschlagen: ' + err.message)); return; }

    const all = md.data, off = all.filter(x => x.official);
    const dv = x => Number(x.differential);
    const v = C.indexFrom(all.map(dv));                    // Best 8 aus 20: golf.de + alle App-Runden
    const o = C.indexFrom(off.map(dv));                    // offiziell berechnet: nur vorgabewirksame Runden
    // Virtuell über alle getrackten Runden: Durchschnitt ALLER Differentials (golf.de + App, auch nicht wirksame), mindestens 3
    let allv = null;
    if (all.length >= 3) {
      const vals = all.map(dv);
      allv = { index: Math.min(54, Math.round(vals.reduce((a2, b2) => a2 + b2, 0) / vals.length * 10) / 10), n: vals.length };
    }
    const rep = ix.data[0];
    const dev = rep && o ? Math.round((o.index - Number(rep.hcp_index)) * 10) / 10 : null;

    // Markierung "zählt": Zeilen der letzten 20, die in den besten 8 des offiziellen Index liegen
    const usedKeys = new Set();
    if (o) o.usedIdx.forEach(i => { const x = off[i]; usedKeys.add(x.played_on + '|' + Number(x.differential) + '|' + x.source); });
    const last20Keys = new Set(off.slice(-20).map(x => x.played_on + '|' + Number(x.differential) + '|' + x.source));

    const tile = (label, val, sub, cls) => h('div', { class: 'tile ' + (cls || '') }, h('div', { class: 'tl' }, label), h('div', { class: 'tv' }, val), h('div', { class: 'ts' }, sub));
    // Hero: offizieller Index mit Verlauf der letzten 20 offiziellen Differentials (gefüllt = zählt)
    const ns = 'http://www.w3.org/2000/svg';
    const last = off.slice(-20), usedSet = new Set(o ? o.usedIdx.map(i => i - (off.length - last.length)) : []);
    const spark = document.createElementNS(ns, 'svg'); spark.setAttribute('viewBox', '0 0 320 72'); spark.setAttribute('class', 'spark'); spark.setAttribute('role', 'img'); spark.setAttribute('aria-label', 'Verlauf der letzten Differentials');
    if (last.length >= 2) {
      const vals = last.map(dv), mn = Math.min(...vals), mx = Math.max(...vals), rng = (mx - mn) || 1;
      const X = i => 8 + i * (304 / (last.length - 1)), Y = v => 64 - (mx - v) / rng * 0 - (v - mn) / rng * 54;
      const pl = document.createElementNS(ns, 'polyline'); pl.setAttribute('class', 'sl'); pl.setAttribute('points', vals.map((v, i) => X(i) + ',' + Y(v)).join(' ')); spark.append(pl);
      vals.forEach((v, i) => { const c = document.createElementNS(ns, 'circle'); c.setAttribute('cx', X(i)); c.setAttribute('cy', Y(v)); c.setAttribute('r', usedSet.has(i) ? 4.5 : 3.5); c.setAttribute('class', usedSet.has(i) ? 'sd1' : 'sd0'); const t = document.createElementNS(ns, 'title'); t.textContent = fmtDate(last[i].played_on) + ': ' + f1(v); c.append(t); spark.append(c); });
    }
    body.append(h('div', { class: 'hero' },
      h('div', { class: 'hl' }, 'Handicap-Index (offiziell berechnet)'),
      h('div', { class: 'hv' }, o ? f1(o.index) : '–'),
      h('div', { class: 'hs' }, o ? 'Best ' + o.k + ' aus ' + o.n + ' vorgabewirksamen Runden' + (rep ? ' · golf.de meldet ' + f1(Number(rep.hcp_index)) + ' (' + fmtDate(rep.reported_on) + ')' : '') : 'mindestens 3 Runden nötig'),
      last.length >= 2 ? spark : null));
    body.append(h('div', { class: 'tiles n3' },
      tile('Virtuell: Best 8 aus 20', v ? f1(v.index) : '–', v ? 'alle getrackten Runden, die letzten ' + v.n + ' zählen' : 'mindestens 3 Runden nötig', 'green'),
      tile('Virtuell: alle Runden', allv ? f1(allv.index) : '–', allv ? 'Durchschnitt aller ' + allv.n + ' getrackten Runden' : 'mindestens 3 Runden nötig', 'orange'),
      tile('Abweichung zu golf.de', dev == null ? '–' : (dev > 0 ? '+' : '') + f1(dev), dev == null ? 'golf.de-Index unten eintragen' : 'offiziell berechnet minus golf.de', 'purple')));

    const msg = h('p', { class: 'msg', role: 'status' });

    // Index eintragen
    const ixDate = h('input', { type: 'date', required: true, value: new Date().toISOString().slice(0, 10) });
    const ixVal = h('input', { type: 'text', inputmode: 'decimal', required: true, placeholder: '10,1' });
    const ixForm = h('form', { class: 'card' }, h('h3', null, 'Aktuellen golf.de-Index eintragen'),
      h('div', { class: 'grid2e' }, h('label', null, 'Stand', ixDate), h('label', null, 'Index', ixVal)),
      h('button', { type: 'submit', class: 'primary' }, 'Speichern'));
    ixForm.addEventListener('submit', async e => {
      e.preventDefault(); msg.className = 'msg'; msg.textContent = '';
      const n = Number(ixVal.value.trim().replace(',', '.'));
      if (!(n >= -10 && n <= 54)) { msg.className = 'msg err'; msg.textContent = 'Index zwischen -10 und 54.'; return; }
      const r = await sb.from('official_index_reports').upsert({ user_id: me, reported_on: ixDate.value, hcp_index: n }, { onConflict: 'user_id,reported_on' });
      if (r.error) { msg.className = 'msg err'; msg.textContent = 'Speichern fehlgeschlagen: ' + r.error.message; return; }
      again();
    });

    // Scoring-Record-Liste
    const list = h('ul', { class: 'list rec' });
    os.data.forEach((r, i) => {
      const key = r.played_on + '|' + Number(r.differential) + '|golfde';
      const counts = usedKeys.has(key);
      const del = h('button', { class: 'ghost danger', 'aria-label': 'Eintrag löschen' }, 'Löschen');
      let armed = false;
      del.addEventListener('click', async () => {
        if (!armed) { armed = true; del.textContent = 'Sicher?'; return; }
        const d = await sb.from('official_scores').delete().eq('id', r.id);
        if (d.error) { msg.className = 'msg err'; msg.textContent = d.error.message; } else again();
      });
      list.append(h('li', { class: counts ? 'counts' : (last20Keys.has(key) ? '' : 'old') },
        h('div', { class: 'grow' },
          h('div', { class: 'big' }, r.tournament || 'Runde'),
          h('div', { class: 'muted' }, [fmtDate(r.played_on), r.format === 'S' ? 'Stableford' : (r.format === 'Z' ? 'Zählspiel' : null), r.gross != null ? r.gross + ' Schläge' : null, counts ? 'zählt' : (last20Keys.has(key) ? null : 'außerhalb der letzten 20')].filter(Boolean).join(' · '))),
        h('div', { class: 'sd' }, f1(Number(r.differential)), h('small', null, ' SD')), del));
    });
    if (!os.data.length) list.append(h('li', { class: 'muted pad' }, 'Noch keine Einträge.'));

    // Eintrag hinzufügen
    const f = {
      date: h('input', { type: 'date', required: true }),
      name: h('input', { type: 'text', maxlength: 120, placeholder: 'Turnier oder Runde' }),
      art: h('select', null, h('option', { value: 'Z' }, 'Zählspiel'), h('option', { value: 'S' }, 'Stableford')),
      gbe: h('input', { type: 'text', inputmode: 'numeric', placeholder: '85' }),
      sd: h('input', { type: 'text', inputmode: 'decimal', required: true, placeholder: '10,2' })
    };
    const addForm = h('form', { class: 'card' }, h('h3', null, 'Eintrag aus golf.de hinzufügen'),
      h('label', null, 'Datum', f.date), h('label', null, 'Turnier', f.name),
      h('div', { class: 'grid3' }, h('label', null, 'Art', f.art), h('label', null, 'GBE', f.gbe), h('label', null, 'SD', f.sd)),
      h('button', { type: 'submit', class: 'primary' }, 'Hinzufügen'));
    addForm.addEventListener('submit', async e => {
      e.preventDefault(); msg.className = 'msg'; msg.textContent = '';
      const sd = Number(f.sd.value.trim().replace(',', '.')), gbe = f.gbe.value.trim() === '' ? null : Number(f.gbe.value);
      if (!(sd >= -10 && sd <= 60)) { msg.className = 'msg err'; msg.textContent = 'SD zwischen -10 und 60.'; return; }
      if (gbe != null && !(Number.isInteger(gbe) && gbe >= 18 && gbe <= 200)) { msg.className = 'msg err'; msg.textContent = 'GBE zwischen 18 und 200.'; return; }
      const r = await sb.from('official_scores').insert({ user_id: me, played_on: f.date.value, differential: sd, gross: gbe, format: f.art.value, tournament: f.name.value.trim() || null, holes: 18 });
      if (r.error) { msg.className = 'msg err'; msg.textContent = 'Speichern fehlgeschlagen: ' + r.error.message; return; }
      again();
    });

    body.append(
      h('div', { class: 'card' }, h('h3', null, 'Scoring Record'), h('p', { class: 'muted' }, 'Die golf.de-Zahl gilt. Die App rechnet Best 8 aus 20 daneben, inklusive App-Runden.'), list),
      ixForm, addForm, msg);
  }
  window.ShotwiseHcp = { render };
})();

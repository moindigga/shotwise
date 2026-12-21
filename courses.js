/* Plätze-Verwaltung (nur Admin). Alle Texte über textContent, kein innerHTML. */
(function () {
  'use strict';
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in (attrs || {})) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'on') for (const ev in attrs.on) e.addEventListener(ev, attrs.on[ev]);
      else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    }
    kids.flat().forEach(c => { if (c != null) e.append(c.nodeType ? c : document.createTextNode(c)); });
    return e;
  }
  window.h = h;

  async function render(root, sb) {
    if (window.ShotwiseNav) window.ShotwiseNav.clear();
    root.replaceChildren(h('h2', null, 'Plätze'));
    const msg = h('p', { class: 'msg', role: 'status' });
    const { data, error } = await sb.from('courses').select('id,name').order('name');
    if (error) { root.append(h('p', { class: 'msg err' }, 'Laden fehlgeschlagen: ' + error.message)); return; }
    const list = h('ul', { class: 'list' });
    data.forEach(c => list.append(h('li', null, h('button', { class: 'item', on: { click: () => edit(root, sb, c.id) } }, c.name, h('span', { class: 'muted' }, 'Bearbeiten')))));
    if (!data.length) list.append(h('li', { class: 'muted' }, 'Noch kein Platz angelegt.'));
    root.append(
      h('div', { class: 'card' }, list),
      h('button', { class: 'primary', on: { click: () => edit(root, sb, null) } }, 'Neuer Platz'),
      msg
    );
  }

  async function edit(root, sb, id) {
    let course = { name: '' }, tees = [], holes = [], dist = {};
    if (id) {
      const [c, t, ho] = await Promise.all([
        sb.from('courses').select('id,name').eq('id', id).single(),
        sb.from('course_tees').select('id,name,course_rating,slope').eq('course_id', id).order('name'),
        sb.from('course_holes').select('hole_no,par,stroke_index').eq('course_id', id).order('hole_no')
      ]);
      const err = c.error || t.error || ho.error;
      if (err) { root.replaceChildren(h('p', { class: 'msg err' }, 'Laden fehlgeschlagen: ' + err.message)); return; }
      course = c.data; tees = t.data; holes = ho.data;
      if (tees.length) {
        const d = await sb.from('course_hole_tees').select('tee_id,hole_no,distance_m').in('tee_id', tees.map(x => x.id));
        if (d.error) { root.replaceChildren(h('p', { class: 'msg err' }, 'Laden fehlgeschlagen: ' + d.error.message)); return; }
        d.data.forEach(x => { dist[x.tee_id + ':' + x.hole_no] = x.distance_m; });
      }
    }
    const H = {};
    for (let i = 1; i <= 18; i++) { const x = holes.find(q => q.hole_no === i); H[i] = { par: x ? x.par : '', si: x ? x.stroke_index : '' }; }
    // tees: lokale Kopie, new = ohne id
    const T = tees.map(t => ({ id: t.id, name: t.name, cr: String(t.course_rating), slope: String(t.slope) }));

    if (window.ShotwiseNav) window.ShotwiseNav.set(() => render(root, sb));
    const msg = h('p', { class: 'msg', role: 'status' });
    const nameIn = h('input', { type: 'text', maxlength: 80, value: course.name, required: true });
    const teeBox = h('div', { class: 'card' });
    const holeBox = h('div', { class: 'card' });
    const sum = h('div', { class: 'sum' });

    function drawTees() {
      teeBox.replaceChildren(h('h3', null, 'Tees'));
      T.forEach((t, i) => {
        teeBox.append(h('div', { class: 'tee-row' },
          h('label', null, 'Name', h('input', { type: 'text', maxlength: 40, value: t.name, on: { input: e => { t.name = e.target.value; }, change: () => drawHoles() } })),
          h('label', null, 'CR', h('input', { type: 'text', inputmode: 'decimal', value: t.cr, on: { input: e => { t.cr = e.target.value; } } })),
          h('label', null, 'Slope', h('input', { type: 'text', inputmode: 'numeric', value: t.slope, on: { input: e => { t.slope = e.target.value; } } })),
          h('button', { class: 'ghost danger', 'aria-label': 'Tee entfernen', on: { click: () => { T.splice(i, 1); drawTees(); drawHoles(); } } }, 'Entfernen')));
      });
      teeBox.append(h('button', { on: { click: () => { T.push({ id: null, name: '', cr: '', slope: '' }); drawTees(); drawHoles(); } } }, 'Tee hinzufügen'));
    }
    function updSum() {
      const par = Object.values(H).reduce((a, x) => a + (+x.par || 0), 0);
      const si = Object.values(H).map(x => +x.si).filter(Boolean);
      const dup = si.length !== new Set(si).size;
      sum.replaceChildren(h('span', null, 'Par gesamt: ' + par), h('span', { class: dup ? 'msg err' : '' }, dup ? 'HCP doppelt vergeben' : 'HCP ok: ' + si.length + '/18'));
    }
    function drawHoles() {
      const head = h('tr', null, h('th', null, 'Loch'), h('th', null, 'Par'), h('th', null, 'HCP'), T.map(t => h('th', null, (t.name || 'Tee') + ' (m)')));
      const tbody = h('tbody');
      for (let i = 1; i <= 18; i++) {
        tbody.append(h('tr', null,
          h('td', null, String(i)),
          h('td', null, h('input', { type: 'text', inputmode: 'numeric', maxlength: 1, 'aria-label': 'Par Loch ' + i, value: H[i].par, on: { input: e => { H[i].par = e.target.value; updSum(); } } })),
          h('td', null, h('input', { type: 'text', inputmode: 'numeric', maxlength: 2, 'aria-label': 'HCP Loch ' + i, value: H[i].si, on: { input: e => { H[i].si = e.target.value; updSum(); } } })),
          T.map((t, k) => h('td', null, h('input', { type: 'text', inputmode: 'numeric', maxlength: 3, 'aria-label': 'Distanz Loch ' + i + ' ' + (t.name || 'Tee'),
            value: t.d && t.d[i] != null ? t.d[i] : (t.id && dist[t.id + ':' + i] != null ? dist[t.id + ':' + i] : ''),
            on: { input: e => { (t.d = t.d || {})[i] = e.target.value; } } })))));
      }
      holeBox.replaceChildren(h('h3', null, 'Löcher'), h('div', { class: 'scroll' }, h('table', null, h('thead', null, head), tbody)), sum);
      updSum();
    }

    function validate() {
      const name = nameIn.value.trim();
      if (!name) return 'Platzname fehlt.';
      if (!T.length) return 'Mindestens ein Tee anlegen.';
      const names = new Set();
      for (const t of T) {
        const n = t.name.trim();
        if (!n) return 'Tee ohne Namen.';
        if (names.has(n.toLowerCase())) return 'Tee-Name doppelt: ' + n;
        names.add(n.toLowerCase());
        const cr = +String(t.cr).replace(',', '.'), sl = +t.slope;
        if (!(cr >= 50 && cr <= 90)) return 'CR bei ' + n + ' ungültig (50 bis 90).';
        if (!Number.isInteger(sl) || sl < 55 || sl > 155) return 'Slope bei ' + n + ' ungültig (55 bis 155).';
      }
      const sis = [];
      for (let i = 1; i <= 18; i++) {
        const p = +H[i].par, s = +H[i].si;
        if (![3, 4, 5, 6].includes(p)) return 'Loch ' + i + ': Par muss 3 bis 6 sein.';
        if (!Number.isInteger(s) || s < 1 || s > 18) return 'Loch ' + i + ': HCP muss 1 bis 18 sein.';
        sis.push(s);
        for (const t of T) {
          const d = t.d && t.d[i] != null ? t.d[i] : (t.id && dist[t.id + ':' + i] != null ? dist[t.id + ':' + i] : '');
          const dv = +d;
          if (!Number.isInteger(dv) || dv < 30 || dv > 700) return 'Loch ' + i + ' ' + t.name + ': Distanz 30 bis 700 m.';
        }
      }
      if (new Set(sis).size !== 18) return 'HCP 1 bis 18 muss je genau einmal vorkommen.';
      return null;
    }

    async function save(btn) {
      msg.className = 'msg'; msg.textContent = '';
      const bad = validate();
      if (bad) { msg.className = 'msg err'; msg.textContent = bad; return; }
      btn.disabled = true;
      try {
        let cid = id;
        const name = nameIn.value.trim();
        if (cid) { const r = await sb.from('courses').update({ name }).eq('id', cid); if (r.error) throw r.error; }
        else { const r = await sb.from('courses').insert({ name }).select('id').single(); if (r.error) throw r.error; cid = r.data.id; }
        const hr = await sb.from('course_holes').upsert(Object.keys(H).map(i => ({ course_id: cid, hole_no: +i, par: +H[i].par, stroke_index: +H[i].si })), { onConflict: 'course_id,hole_no' });
        if (hr.error) throw hr.error;
        const keep = T.filter(t => t.id).map(t => t.id);
        const old = tees.map(t => t.id).filter(x => !keep.includes(x));
        if (old.length) { const r = await sb.from('course_tees').delete().in('id', old); if (r.error) throw r.error; }
        for (const t of T) {
          const row = { course_id: cid, name: t.name.trim(), course_rating: +String(t.cr).replace(',', '.'), slope: +t.slope };
          if (t.id) { const r = await sb.from('course_tees').update(row).eq('id', t.id); if (r.error) throw r.error; }
          else { const r = await sb.from('course_tees').insert(row).select('id').single(); if (r.error) throw r.error; t.id = r.data.id; }
          const rows = [];
          for (let i = 1; i <= 18; i++) {
            const d = t.d && t.d[i] != null ? t.d[i] : dist[t.id + ':' + i];
            rows.push({ tee_id: t.id, hole_no: i, distance_m: +d });
          }
          const r = await sb.from('course_hole_tees').upsert(rows, { onConflict: 'tee_id,hole_no' });
          if (r.error) throw r.error;
        }
        await render(root, sb);
      } catch (e) {
        msg.className = 'msg err'; msg.textContent = 'Speichern fehlgeschlagen: ' + (e.message || e);
        btn.disabled = false;
      }
    }

    const saveBtn = h('button', { class: 'primary' }, 'Speichern');
    saveBtn.addEventListener('click', () => save(saveBtn));
    const delBtn = h('button', { class: 'danger' }, 'Platz löschen');
    let armed = false;
    delBtn.addEventListener('click', async () => {
      if (!armed) { armed = true; delBtn.textContent = 'Wirklich löschen?'; return; }
      const r = await sb.from('courses').delete().eq('id', id);
      if (r.error) { msg.className = 'msg err'; msg.textContent = 'Löschen fehlgeschlagen: ' + r.error.message; return; }
      render(root, sb);
    });

    drawTees(); drawHoles();
    root.replaceChildren(
      h('h2', null, id ? 'Platz bearbeiten' : 'Neuer Platz'),
      h('div', { class: 'card' }, h('label', null, 'Platzname', nameIn)),
      teeBox, holeBox,
      h('div', { class: 'row' }, h('button', { class: 'ghost', on: { click: () => render(root, sb) } }, 'Zurück'), id ? delBtn : null, saveBtn),
      msg
    );
  }
  window.ShotwiseCourses = { render };
})();

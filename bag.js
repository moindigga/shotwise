/* Bag und Yardage Book (privat je Nutzer fürs Yardage Book, Bag für alle lesbar). */
(function () {
  'use strict';
  const h = window.h;
  const num = v => { const s = String(v).trim().replace(',', '.'); return s === '' ? null : Number(s); };

  async function render(root, sb, me, sub) {
    sub = sub || 'bag';
    const seg = h('div', { class: 'seg', role: 'tablist' },
      ['bag', 'yardage', 'notizen'].map(k => h('button', { role: 'tab', 'aria-selected': String(k === sub), on: { click: () => render(root, sb, me, k) } }, k === 'bag' ? 'Bag' : k === 'yardage' ? 'Yardage Book' : 'Platznotizen')));
    root.replaceChildren(h('h2', null, 'Bag und Yardage Book'), seg);
    const body = h('div', { class: 'stack' });
    root.append(body);
    if (sub === 'bag') await bag(body, sb, me, () => render(root, sb, me, 'bag'));
    else if (sub === 'notizen') await notizen(body, sb, me);
    else await yardage(body, sb, me, () => render(root, sb, me, 'yardage'));
  }

  async function bag(body, sb, me, again) {
    const r = await sb.from('clubs').select('id,name,loft_deg,stock_carry_m,stock_total_m,sort,archived').eq('user_id', me).order('sort').order('name');
    if (r.error) { body.append(h('p', { class: 'msg err' }, 'Laden fehlgeschlagen: ' + r.error.message)); return; }
    const msg = h('p', { class: 'msg', role: 'status' });
    const active = r.data.filter(c => !c.archived), arch = r.data.filter(c => c.archived);
    const list = h('ul', { class: 'list' });
    active.forEach((c, i) => {
      const meta = [c.loft_deg != null ? c.loft_deg + '°' : null, c.stock_carry_m != null ? 'Carry ' + c.stock_carry_m + ' m' : null, c.stock_total_m != null ? 'Total ' + c.stock_total_m + ' m' : null].filter(Boolean).join(' · ');
      const edit = h('button', { class: 'ghost', on: { click: () => form(c) } }, 'Ändern');
      list.append(h('li', { class: 'club' }, h('div', null, h('div', { class: 'big' }, c.name), h('div', { class: 'muted' }, meta || 'Keine Werte')), edit));
    });
    if (!active.length) list.append(h('li', { class: 'muted pad' }, 'Noch keine Schläger. Unten anlegen.'));
    const box = h('div', { class: 'card' }, list);
    const formBox = h('div', { class: 'card' });
    body.append(box, formBox, msg);
    if (arch.length) body.append(h('div', { class: 'card' }, h('h3', null, 'Archiviert'), h('ul', { class: 'list' }, arch.map(c => h('li', { class: 'club' }, h('div', { class: 'big' }, c.name), h('button', { class: 'ghost', on: { click: async () => { const u = await sb.from('clubs').update({ archived: false }).eq('id', c.id); if (u.error) { msg.className = 'msg err'; msg.textContent = u.error.message; } else again(); } } }, 'Wiederherstellen'))))));

    function form(c) {
      const f = { name: h('input', { type: 'text', maxlength: 30, required: true, value: c ? c.name : '', placeholder: 'z. B. Eisen 7' }),
        loft: h('input', { type: 'text', inputmode: 'decimal', value: c && c.loft_deg != null ? c.loft_deg : '' }),
        carry: h('input', { type: 'text', inputmode: 'numeric', value: c && c.stock_carry_m != null ? c.stock_carry_m : '' }),
        total: h('input', { type: 'text', inputmode: 'numeric', value: c && c.stock_total_m != null ? c.stock_total_m : '' }) };
      const save = h('button', { type: 'submit', class: 'primary' }, 'Speichern');
      const fm = h('form', null,
        h('h3', null, c ? 'Schläger ändern' : 'Neuer Schläger'),
        h('label', null, 'Name', f.name),
        h('div', { class: 'grid3' }, h('label', null, 'Loft (°)', f.loft), h('label', null, 'Carry (m)', f.carry), h('label', null, 'Total (m)', f.total)),
        h('div', { class: 'row' }, c ? h('button', { type: 'button', class: 'danger', on: { click: async () => { const u = await sb.from('clubs').update({ archived: true }).eq('id', c.id); if (u.error) { msg.className = 'msg err'; msg.textContent = u.error.message; } else again(); } } }, 'Archivieren') : null, c ? h('button', { type: 'button', class: 'ghost', on: { click: () => form(null) } }, 'Abbrechen') : null, save));
      fm.addEventListener('submit', async e => {
        e.preventDefault(); msg.className = 'msg'; msg.textContent = '';
        const row = { name: f.name.value.trim(), loft_deg: num(f.loft.value), stock_carry_m: num(f.carry.value), stock_total_m: num(f.total.value) };
        for (const [k, lo, hi, nm] of [['loft_deg', 5, 70, 'Loft'], ['stock_carry_m', 10, 400, 'Carry'], ['stock_total_m', 10, 450, 'Total']]) {
          if (row[k] != null && !(row[k] >= lo && row[k] <= hi)) { msg.className = 'msg err'; msg.textContent = nm + ' ungültig (' + lo + ' bis ' + hi + ').'; return; }
        }
        if (!row.name) return;
        save.disabled = true;
        const res = c ? await sb.from('clubs').update(row).eq('id', c.id) : await sb.from('clubs').insert({ ...row, user_id: me, sort: active.length });
        if (res.error) { save.disabled = false; msg.className = 'msg err'; msg.textContent = res.error.code === '23505' ? 'Name gibt es schon.' : 'Speichern fehlgeschlagen: ' + res.error.message; return; }
        again();
      });
      formBox.replaceChildren(fm);
    }
    form(null);
  }

  // Persönliche Notizen je Platz, Tee und Loch (privat)
  async function notizen(body, sb, me, st) {
    st = st || {};
    const N = window.ShotwiseNotes;
    const cs = await sb.from('courses').select('id,name').order('name');
    if (cs.error) { body.append(h('p', { class: 'msg err' }, 'Laden fehlgeschlagen: ' + cs.error.message)); return; }
    if (!cs.data.length) { body.append(h('p', { class: 'muted' }, 'Es gibt noch keinen Platz.')); return; }
    const courseId = st.course && cs.data.some(c => c.id === st.course) ? st.course : cs.data[0].id;
    const [tl, hl, nt] = await Promise.all([
      sb.from('course_tees').select('id,name').eq('course_id', courseId).order('name'),
      sb.from('course_holes').select('hole_no,par,stroke_index').eq('course_id', courseId).order('hole_no'),
      N.load(sb, me, courseId)]);
    if (tl.error || hl.error) { body.append(h('p', { class: 'msg err' }, 'Laden fehlgeschlagen: ' + (tl.error || hl.error).message)); return; }
    if (nt.error) { body.append(h('div', { class: 'card' }, h('p', { class: 'muted' }, 'Platznotizen brauchen migration-05.sql in Supabase.'))); return; }
    const teeId = st.tee && tl.data.some(t => t.id === st.tee) ? st.tee : '';
    const cSel = h('select', null, cs.data.map(c => h('option', Object.assign({ value: c.id }, c.id === courseId ? { selected: true } : {}), c.name)));
    const tSel = h('select', null, h('option', Object.assign({ value: '' }, teeId === '' ? { selected: true } : {}), 'Alle Tees'), tl.data.map(t => h('option', Object.assign({ value: t.id }, t.id === teeId ? { selected: true } : {}), t.name)));
    const again = s => { body.replaceChildren(); notizen(body, sb, me, s); };
    cSel.addEventListener('change', () => again({ course: cSel.value }));
    tSel.addEventListener('change', () => again({ course: courseId, tee: tSel.value }));
    const msg = h('p', { class: 'msg', role: 'status' });
    const list = h('ul', { class: 'list notes' });
    hl.data.forEach(hd => {
      const cur = N.find(nt.rows, teeId || null, hd.hole_no), gen = teeId ? N.find(nt.rows, null, hd.hole_no) : null;
      const inp = h('input', { type: 'text', maxlength: 500, value: cur ? cur.body : '', placeholder: 'Notiz zu Loch ' + hd.hole_no });
      const st2 = h('span', { class: 'muted' });
      let t = null;
      const go = async () => { const x = await N.save(sb, me, nt.rows, courseId, teeId || null, hd.hole_no, inp.value); if (x && x.error) { msg.className = 'msg err'; msg.textContent = 'Speichern fehlgeschlagen: ' + x.error.message; } else { msg.textContent = ''; st2.textContent = 'Gespeichert'; } };
      inp.addEventListener('input', () => { st2.textContent = ''; clearTimeout(t); t = setTimeout(go, 700); });
      inp.addEventListener('blur', () => { clearTimeout(t); go(); });
      list.append(h('li', { class: 'noterow' }, h('div', { class: 'grow' }, h('div', { class: 'big' }, 'Loch ' + hd.hole_no, h('small', { class: 'muted' }, ' · Par ' + hd.par + ' · HCP ' + hd.stroke_index)), inp, gen ? h('div', { class: 'muted' }, 'Alle Tees: ' + gen.body) : null), st2));
    });
    body.append(h('div', { class: 'card' }, h('h3', null, 'Meine Notizen (privat)'), h('p', { class: 'muted' }, 'Erscheinen in der Runde beim jeweiligen Loch. "Alle Tees" gilt für jeden Abschlag.'), h('label', null, 'Platz', cSel), h('label', null, 'Abschlag', tSel)), h('div', { class: 'card' }, list), msg);
  }

  async function yardage(body, sb, me, again) {
    const [y, c] = await Promise.all([
      sb.from('yardage_entries').select('id,distance_m,swing,note,club_id').eq('user_id', me).order('distance_m'),
      sb.from('clubs').select('id,name').eq('user_id', me).eq('archived', false).order('sort').order('name')]);
    if (y.error || c.error) { body.append(h('p', { class: 'msg err' }, 'Laden fehlgeschlagen: ' + (y.error || c.error).message)); return; }
    const names = {}; c.data.forEach(x => { names[x.id] = x.name; });
    const msg = h('p', { class: 'msg', role: 'status' });
    const list = h('ul', { class: 'list' });
    y.data.forEach(e => {
      const del = h('button', { class: 'ghost danger', 'aria-label': 'Eintrag löschen' }, 'Löschen');
      let armed = false;
      del.addEventListener('click', async () => {
        if (!armed) { armed = true; del.textContent = 'Sicher?'; return; }
        const d = await sb.from('yardage_entries').delete().eq('id', e.id);
        if (d.error) { msg.className = 'msg err'; msg.textContent = d.error.message; } else again();
      });
      list.append(h('li', { class: 'yard' },
        h('div', { class: 'dist' }, e.distance_m, h('small', null, ' m')),
        h('div', { class: 'grow' }, h('div', { class: 'big' }, e.swing), h('div', { class: 'muted' }, [e.club_id ? names[e.club_id] : null, e.note].filter(Boolean).join(' · '))),
        del));
    });
    if (!y.data.length) list.append(h('li', { class: 'muted pad' }, 'Noch keine Einträge. Unten anlegen.'));
    const dist = h('input', { type: 'text', inputmode: 'numeric', required: true, placeholder: '50' });
    const swing = h('input', { type: 'text', maxlength: 30, required: true, placeholder: '9 Uhr' });
    const club = h('select', null, h('option', { value: '' }, 'Kein Schläger'), c.data.map(x => h('option', { value: x.id }, x.name)));
    const note = h('input', { type: 'text', maxlength: 200, placeholder: 'optional' });
    const save = h('button', { type: 'submit', class: 'primary' }, 'Hinzufügen');
    const fm = h('form', { class: 'card' }, h('h3', null, 'Neuer Eintrag'),
      h('div', { class: 'grid2' }, h('label', null, 'Distanz (m)', dist), h('label', null, 'Schwung', swing)),
      h('label', null, 'Schläger', club), h('label', null, 'Notiz', note), save);
    fm.addEventListener('submit', async e => {
      e.preventDefault(); msg.className = 'msg'; msg.textContent = '';
      const d = num(dist.value);
      if (!Number.isInteger(d) || d < 1 || d > 400) { msg.className = 'msg err'; msg.textContent = 'Distanz 1 bis 400 m.'; return; }
      save.disabled = true;
      const r = await sb.from('yardage_entries').insert({ user_id: me, distance_m: d, swing: swing.value.trim(), club_id: club.value || null, note: note.value.trim() || null });
      if (r.error) { save.disabled = false; msg.className = 'msg err'; msg.textContent = 'Speichern fehlgeschlagen: ' + r.error.message; return; }
      again();
    });
    // Hinweise (z. B. Wind): erscheinen oben in der Schnellansicht
    const nt = await sb.from('yardage_notes').select('id,body').eq('user_id', me).order('sort').order('created_at');
    const nlist = h('ul', { class: 'list' });
    if (nt.error) nlist.append(h('li', { class: 'muted pad' }, 'Hinweise brauchen migration-04.sql in Supabase.'));
    else {
      nt.data.forEach(x => {
        const d = h('button', { class: 'ghost danger', 'aria-label': 'Hinweis löschen' }, 'Löschen'); let armed = false;
        d.addEventListener('click', async () => { if (!armed) { armed = true; d.textContent = 'Sicher?'; return; } const r = await sb.from('yardage_notes').delete().eq('id', x.id); if (r.error) { msg.className = 'msg err'; msg.textContent = r.error.message; } else again(); });
        nlist.append(h('li', null, h('div', { class: 'grow' }, x.body), d));
      });
      if (!nt.data.length) nlist.append(h('li', { class: 'muted pad' }, 'Noch keine Hinweise.'));
    }
    const nin = h('input', { type: 'text', maxlength: 300, required: true, placeholder: 'z. B. Wind: Gegenwind 1 Schläger mehr' });
    const nform = h('form', { class: 'card' }, h('h3', null, 'Hinweise (Wind, Bedingungen)'), h('p', { class: 'muted' }, 'Stehen oben, wenn du das Yardage Book per Knopf ausklappst.'), nlist, h('label', null, 'Neuer Hinweis', nin), h('button', { type: 'submit', class: 'primary' }, 'Hinzufügen'));
    nform.addEventListener('submit', async e => {
      e.preventDefault(); const t = nin.value.trim(); if (!t) return;
      const r = await sb.from('yardage_notes').insert({ user_id: me, body: t });
      if (r.error) { msg.className = 'msg err'; msg.textContent = 'Speichern fehlgeschlagen: ' + r.error.message; return; }
      again();
    });
    body.append(nform, h('div', { class: 'card' }, h('p', { class: 'muted' }, 'Sortiert nach Distanz. Nur für dich sichtbar.'), list), fm, msg);
  }
  window.ShotwiseBag = { render };
})();

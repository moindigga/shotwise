/* Persönliche Lochnotizen je Platz und Tee (privat). Notiz ohne Tee gilt für alle Tees. */
(function () {
  'use strict';
  async function load(sb, me, courseId) {
    const r = await sb.from('hole_notes').select('id,tee_id,hole_no,body').eq('user_id', me).eq('course_id', courseId);
    return r.error ? { error: r.error, rows: [] } : { rows: r.data };
  }
  // Setzt, ändert oder löscht (leerer Text) genau eine Notiz. rows = lokale Liste, wird mitgepflegt.
  async function save(sb, me, rows, courseId, teeId, hole, text) {
    const t = (text || '').trim();
    const ex = rows.find(x => x.hole_no === hole && (x.tee_id || null) === (teeId || null));
    if (!t) {
      if (!ex) return {};
      const d = await sb.from('hole_notes').delete().eq('id', ex.id);
      if (!d.error) rows.splice(rows.indexOf(ex), 1);
      return d;
    }
    if (ex) {
      if (ex.body === t) return {};
      const u = await sb.from('hole_notes').update({ body: t, updated_at: new Date().toISOString() }).eq('id', ex.id);
      if (!u.error) ex.body = t;
      return u;
    }
    const i = await sb.from('hole_notes').insert({ user_id: me, course_id: courseId, tee_id: teeId || null, hole_no: hole, body: t }).select('id,tee_id,hole_no,body').single();
    if (!i.error && i.data) rows.push(i.data);
    return i;
  }
  const find = (rows, teeId, hole) => { const f = x => x.hole_no === hole && (x.tee_id || null) === (teeId || null); return rows.find(f) || null; };
  window.ShotwiseNotes = { load, save, find };
})();

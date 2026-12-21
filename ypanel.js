/* Yardage-Schnellansicht: ausklappbares Textfeld unter der Kopfzeile, nur lesen. */
(function () {
  'use strict';
  const h = window.h;
  function init(sb, getMe) {
    const btn = document.getElementById('yb'), panel = document.getElementById('ypanel');
    if (!btn || !panel) return;
    let open = false, seq = 0;
    const close = () => { open = false; panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.classList.remove('on'); };
    async function fill() {
      const me = getMe(), my = ++seq;
      panel.replaceChildren(h('p', { class: 'muted' }, 'Lade …'));
      const [y, n, c] = await Promise.all([
        sb.from('yardage_entries').select('distance_m,swing,note,club_id').eq('user_id', me).order('distance_m'),
        sb.from('yardage_notes').select('body,sort,created_at').eq('user_id', me).order('sort').order('created_at'),
        sb.from('clubs').select('id,name').eq('user_id', me)]);
      if (my !== seq) return;
      const names = {}; (c.data || []).forEach(x => { names[x.id] = x.name; });
      const kids = [];
      if (!n.error && n.data && n.data.length) {
        kids.push(h('div', { class: 'yn' }, n.data.map(x => h('div', null, '• ' + x.body))));
      }
      if (y.error) kids.push(h('p', { class: 'msg err' }, 'Laden fehlgeschlagen: ' + y.error.message));
      else if (!y.data.length) kids.push(h('p', { class: 'muted' }, 'Noch keine Einträge im Yardage Book (Tab Bag).'));
      else kids.push(h('div', { class: 'yl' }, y.data.map(e => h('div', { class: 'yr' },
        h('b', null, e.distance_m + ' m'), h('span', null, [e.swing, e.club_id ? names[e.club_id] : null, e.note].filter(Boolean).join(' · '))))));
      panel.replaceChildren(...kids);
    }
    btn.addEventListener('click', () => {
      if (open) { close(); return; }
      open = true; panel.hidden = false; btn.setAttribute('aria-expanded', 'true'); btn.classList.add('on'); fill();
    });
    window.ShotwisePanel = { close };
  }
  window.ShotwiseYPanel = { init };
})();

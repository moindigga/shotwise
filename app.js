(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const cfg = window.SHOTWISE_CONFIG;
  const sb = window.supabase.createClient(cfg.url, cfg.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
  const h = window.h;
  let me = null, isAdmin = false, tab = 'runde';

  // Zurück: Unterbildschirme melden ihre Rückkehr-Funktion. Button und Browser-Zurück (iPhone-Wischgeste) nutzen sie.
  const Nav = window.ShotwiseNav = {
    fn: null, pushed: false,
    set(fn) { this.fn = fn; $('back').hidden = false; if (!this.pushed) { history.pushState({ sw: 1 }, ''); this.pushed = true; } },
    clear() { this.fn = null; $('back').hidden = true; },
    back() { if (this.fn) { if (this.pushed) history.back(); else this.fn(); } }
  };
  $('back').addEventListener('click', () => Nav.back());
  window.addEventListener('popstate', () => { Nav.pushed = false; const f = Nav.fn; if (f) f(); });

  async function loadMe(session) {
    me = session.user.id;
    const r = await sb.from('profiles').select('display_name,is_admin').eq('id', me).single();
    $('who').textContent = (r.data && r.data.display_name) || 'Nutzer';
    isAdmin = !!(r.data && r.data.is_admin);
    $('tab-plaetze').hidden = !isAdmin;
    return r;
  }

  function placeholder(title, text) {
    return [h('h2', null, title), h('div', { class: 'card' }, h('p', { class: 'muted' }, text))];
  }

  async function profil(root) {
    const r = await sb.from('profiles').select('display_name').eq('id', me).single();
    const msg = h('p', { class: 'msg', role: 'status' });
    const inp = h('input', { type: 'text', maxlength: 40, required: true, value: r.data ? r.data.display_name : '' });
    const form = h('form', { class: 'card' },
      h('label', null, 'Anzeigename (sichtbar für Mitspieler)', inp),
      h('button', { type: 'submit', class: 'primary' }, 'Speichern'), msg);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const v = inp.value.trim();
      if (!v) return;
      const u = await sb.from('profiles').update({ display_name: v }).eq('id', me);
      msg.className = u.error ? 'msg err' : 'msg ok';
      msg.textContent = u.error ? 'Speichern fehlgeschlagen: ' + u.error.message : 'Gespeichert.';
      if (!u.error) $('who').textContent = v;
    });
    const out = h('button', { class: 'danger', on: { click: () => sb.auth.signOut() } }, 'Abmelden');
    const parts = [h('h2', null, 'Profil'), form, h('p', { class: 'muted' }, 'Rolle: ' + (isAdmin ? 'Admin' : 'Spieler'))];
    if (isAdmin) {
      const us = await sb.from('profiles').select('id,display_name,is_admin').order('display_name');
      const ul = h('ul', { class: 'list users' });
      (us.data || []).forEach(u => ul.append(h('li', null, h('button', { class: 'item rowitem', on: { click: () => userView(root, u) } },
        h('div', { class: 'avatar a' + (1 + (u.display_name.length % 5)) }, (u.display_name || '?').charAt(0).toUpperCase()),
        h('div', { class: 'grow' }, h('div', { class: 'big' }, u.display_name), h('div', { class: 'muted' }, u.is_admin ? 'Admin' : 'Spieler')),
        h('span', { class: 'muted' }, '›')))));
      parts.push(h('div', { class: 'card' }, h('h3', null, 'Alle Nutzer'), us.error ? h('p', { class: 'msg err' }, us.error.message) : ul, h('p', { class: 'muted' }, 'Tippen: Handicap und Auswertung dieses Nutzers ansehen.')));
    }
    parts.push(out);
    root.replaceChildren(...parts);
  }

  // Admin: Daten eines anderen Nutzers ansehen (nur lesen)
  function userView(root, u) {
    Nav.set(() => profil(root));
    const seg = h('div', { class: 'seg', role: 'tablist' });
    const box = h('div', { class: 'stack' });
    const show = k => {
      [...seg.children].forEach(b => b.setAttribute('aria-selected', String(b.dataset.k === k)));
      box.replaceChildren();
      if (k === 'handicap') window.ShotwiseHcp.render(box, sb, me, u.id); else window.ShotwiseStats.renderEval(box, sb, me, u.id);
    };
    [['handicap', 'Handicap'], ['auswertung', 'Analyse']].forEach(([k, t]) => seg.append(h('button', { role: 'tab', 'data-k': k, on: { click: () => show(k) } }, t)));
    root.replaceChildren(h('h2', null, 'Ansicht: ' + u.display_name), h('p', { class: 'muted' }, 'Nur lesen.'), seg, box);
    show('handicap');
  }

  let boot = true;
  async function go(t) {
    const first = boot; boot = false;
    Nav.clear();
    tab = (t === 'plaetze' && !isAdmin) ? 'runde' : t;
    document.querySelectorAll('.tabs button').forEach(b => {
      if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    // Jeder Aufruf bekommt einen frischen Container: späte Antworten älterer Aufrufe landen im abgehängten Container (kein Doppeln)
    const root = h('div', { class: 'viewroot' });
    $('view').replaceChildren(root);
    if (tab === 'plaetze') return window.ShotwiseCourses.render(root, sb);
    if (tab === 'profil') return profil(root);
    if (tab === 'runde') {
      // Nach Neuladen zurück in die zuletzt geöffnete Runde
      let last = null; if (first) { try { last = localStorage.getItem('sw-last-round'); } catch (_) {} }
      return window.ShotwiseRounds.render(root, sb, me, isAdmin, last ? { screen: 'round', id: last } : undefined);
    }
    boot = false;
    if (tab === 'handicap') return window.ShotwiseHcp.render(root, sb, me);
    if (tab === 'auswertung') return window.ShotwiseStats.renderEval(root, sb, me);
    if (tab === 'bag') return window.ShotwiseBag.render(root, sb, me);
  }

  async function show(session) {
    // Token-Erneuerung und doppelte Auth-Events dürfen die Ansicht nicht neu aufbauen (sonst gehen Eingaben verloren)
    if (session && me === session.user.id && !$('app').hidden) return;
    $('login').hidden = !!session;
    $('app').hidden = !session;
    if (session) { await loadMe(session); go(tab); }
    else { me = null; isAdmin = false; if (window.ShotwisePanel) window.ShotwisePanel.close(); $('view').replaceChildren(); }
  }

  window.ShotwiseYPanel.init(sb, () => me);
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => go(b.dataset.tab)));

  $('login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('login-btn'), msg = $('login-msg');
    msg.textContent = ''; btn.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value });
    btn.disabled = false;
    if (error) { msg.className = 'msg err'; msg.textContent = 'Anmeldung fehlgeschlagen. E-Mail oder Passwort prüfen.'; return; }
    $('password').value = '';
  });

  sb.auth.onAuthStateChange((_ev, session) => { setTimeout(() => show(session), 0); });
  sb.auth.getSession().then(({ data }) => show(data.session));
})();

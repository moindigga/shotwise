(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const cfg = window.SHOTWISE_CONFIG;
  const sb = window.supabase.createClient(cfg.url, cfg.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
  const h = window.h;
  let me = null, isAdmin = false, tab = 'runde';

  async function loadMe(session) {
    me = session.user.id;
    $('who').textContent = session.user.email;
    const r = await sb.from('profiles').select('display_name,is_admin').eq('id', me).single();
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
    });
    const out = h('button', { class: 'danger', on: { click: () => sb.auth.signOut() } }, 'Abmelden');
    root.replaceChildren(h('h2', null, 'Profil'), form, h('p', { class: 'muted' }, 'Rolle: ' + (isAdmin ? 'Admin' : 'Spieler')), out);
  }

  async function go(t) {
    tab = (t === 'plaetze' && !isAdmin) ? 'runde' : t;
    document.querySelectorAll('.tabs button').forEach(b => {
      if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    const root = $('view');
    root.replaceChildren();
    if (tab === 'plaetze') return window.ShotwiseCourses.render(root, sb);
    if (tab === 'profil') return profil(root);
    if (tab === 'runde') return root.replaceChildren(...placeholder('Runde', 'Kommt als Nächstes.'));
    if (tab === 'auswertung') return root.replaceChildren(...placeholder('Auswertung', 'Kommt nach den ersten Runden.'));
    if (tab === 'bag') return root.replaceChildren(...placeholder('Bag und Yardage Book', 'Kommt später.'));
  }

  async function show(session) {
    $('login').hidden = !!session;
    $('app').hidden = !session;
    if (session) { await loadMe(session); go(tab); }
    else { me = null; isAdmin = false; $('view').replaceChildren(); }
  }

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

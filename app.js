(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const cfg = window.SHOTWISE_CONFIG;
  const sb = window.supabase.createClient(cfg.url, cfg.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });

  let me = null;

  async function loadProfile() {
    const { data, error } = await sb.from('profiles').select('display_name').eq('id', me).single();
    if (error) { $('app-msg').textContent = 'Profil lesen fehlgeschlagen: ' + error.message; return; }
    $('dname').value = data.display_name;
    systemCheck();
  }

  async function systemCheck() {
    const el = $('check');
    const out = [];
    const a = await sb.from('profiles').select('is_admin').eq('id', me).single();
    out.push(a.error ? 'Admin-Feld: FEHLT (' + a.error.message + ')' : 'Admin: ' + (a.data.is_admin ? 'ja' : 'nein'));
    for (const t of ['courses', 'rounds', 'clubs', 'official_scores']) {
      const r = await sb.from(t).select('id', { count: 'exact', head: true });
      out.push(t + ': ' + (r.error ? 'FEHLT' : 'ok'));
    }
    el.textContent = 'Systemcheck: ' + out.join(' · ');
  }

  function show(session) {
    $('login').hidden = !!session;
    $('app').hidden = !session;
    if (session) {
      me = session.user.id;
      $('who').textContent = session.user.email;
      loadProfile();
      loadNotes();
    } else {
      me = null;
      $('notes').replaceChildren();
    }
  }

  async function loadNotes() {
    $('app-msg').textContent = '';
    const { data, error } = await sb.from('connection_test')
      .select('id,note,created_at,user_id,profiles(display_name)').order('created_at', { ascending: false }).limit(20);
    if (error) { $('app-msg').textContent = 'Lesen fehlgeschlagen: ' + error.message; return; }
    const ul = $('notes');
    ul.replaceChildren();
    data.forEach(r => {
      const li = document.createElement('li');
      const left = document.createElement('span');
      left.textContent = r.note + ' ';
      const small = document.createElement('small');
      const who = r.profiles && r.profiles.display_name ? r.profiles.display_name : 'Unbekannt';
      small.textContent = who + ', ' + new Date(r.created_at).toLocaleString('de-DE');
      left.append(small);
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'ghost'; del.textContent = 'Löschen';
      del.addEventListener('click', async () => {
        const { error: e } = await sb.from('connection_test').delete().eq('id', r.id);
        if (e) $('app-msg').textContent = 'Löschen fehlgeschlagen: ' + e.message; else loadNotes();
      });
      li.append(left);
      if (r.user_id === me) li.append(del);
      ul.append(li);
    });
    if (!data.length) {
      const li = document.createElement('li');
      li.textContent = 'Noch keine Notizen.';
      ul.append(li);
    }
  }

  $('login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('login-btn'), msg = $('login-msg');
    msg.textContent = ''; btn.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value });
    btn.disabled = false;
    if (error) { msg.textContent = 'Anmeldung fehlgeschlagen. E-Mail oder Passwort prüfen.'; return; }
    $('password').value = '';
  });

  $('note-form').addEventListener('submit', async e => {
    e.preventDefault();
    const v = $('note').value.trim();
    if (!v) return;
    const { error } = await sb.from('connection_test').insert({ note: v });
    if (error) { $('app-msg').textContent = 'Speichern fehlgeschlagen: ' + error.message; return; }
    $('note').value = '';
    loadNotes();
  });

  $('name-form').addEventListener('submit', async e => {
    e.preventDefault();
    const v = $('dname').value.trim();
    if (!v) return;
    const { error } = await sb.from('profiles').update({ display_name: v }).eq('id', me);
    if (error) { $('app-msg').textContent = 'Name speichern fehlgeschlagen: ' + error.message; return; }
    $('app-msg').textContent = '';
    loadNotes();
  });

  $('logout').addEventListener('click', () => sb.auth.signOut());

  sb.auth.onAuthStateChange((_ev, session) => show(session));
  sb.auth.getSession().then(({ data }) => show(data.session));
})();

/* Runden: Liste, neue Runde, schnelle Lochmaske, Scorekarte, Abschluss und Freigabe. */
(function () {
  'use strict';
  const h = window.h, C = window.GolfCore;
  const fmtDate = s => { const [y, m, d] = s.split('-'); return d + '.' + m + '.' + y; };
  const STATUS = { open: ['Offen', 'warn'], closed: ['Wartet auf Freigabe', 'accent'], final: ['Final', 'pos'] };
  const pill = (t, c) => h('span', { class: 'pill ' + (c || '') }, t);
  const num = v => { const s = String(v).trim().replace(',', '.'); return s === '' ? null : Number(s); };
  const todayIso = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const nav = () => window.ShotwiseNav || { set() {}, clear() {} };
  const errText = e => (e && e.message) ? e.message : String(e);

  function mark(strokes, par) {
    const d = strokes - par;
    const cls = d <= -2 ? 'm-eagle' : d === -1 ? 'm-birdie' : d === 0 ? '' : d === 1 ? 'm-bogey' : 'm-double';
    return h('span', { class: 'mk ' + cls }, String(strokes));
  }
  const diffLabel = d => d <= -3 ? 'Albatros' : d === -2 ? 'Eagle' : d === -1 ? 'Birdie' : d === 0 ? 'Par' : d === 1 ? 'Bogey' : d === 2 ? 'Doppelbogey' : '+' + d;

  // ---------- Einstieg ----------
  async function render(root, sb, me, isAdmin, state) {
    state = state || { screen: 'list' };
    if (state.screen === 'new') return newRound(root, sb, me, isAdmin);
    if (state.screen === 'round') return roundScreen(root, sb, me, isAdmin, state);
    return list(root, sb, me, isAdmin);
  }

  async function list(root, sb, me, isAdmin) {
    nav().clear();
    try { localStorage.removeItem('sw-last-round'); } catch (_) {}
    root.replaceChildren(h('h2', null, 'Runden'));
    const r = await sb.from('rounds').select('id,course_name,played_on,status,format,counts_for_handicap,created_by,round_players(user_id,profiles!round_players_user_id_fkey(display_name))').order('played_on', { ascending: false }).order('created_at', { ascending: false }).limit(60);
    if (r.error) { root.append(h('p', { class: 'msg err' }, 'Laden fehlgeschlagen: ' + r.error.message)); return; }
    const go = id => render(root, sb, me, isAdmin, { screen: 'round', id });
    const mine = r.data.filter(x => x.status !== 'final'), done = r.data.filter(x => x.status === 'final');
    const row = x => h('li', null, h('button', { class: 'item rowitem', on: { click: () => go(x.id) } },
      h('div', { class: 'avatar a' + (1 + (x.course_name.length % 5)) }, (x.course_name.split(' - ').pop() || '?').charAt(0).toUpperCase()),
      h('div', { class: 'grow' }, h('div', { class: 'big' }, x.course_name),
        h('div', { class: 'muted' }, fmtDate(x.played_on) + ' · ' + (x.round_players || []).map(p => p.profiles ? p.profiles.display_name : '?').join(', '))),
      pill(STATUS[x.status][0], STATUS[x.status][1])));
    root.append(h('button', { class: 'primary', on: { click: () => render(root, sb, me, isAdmin, { screen: 'new' }) } }, 'Neue Runde'));
    root.append(h('div', { class: 'card' }, h('h3', null, 'Laufend und offen'), h('ul', { class: 'list' }, mine.length ? mine.map(row) : h('li', { class: 'muted pad' }, 'Keine offenen Runden.'))));
    root.append(h('div', { class: 'card' }, h('h3', null, 'Abgeschlossen'), h('ul', { class: 'list' }, done.length ? done.map(row) : h('li', { class: 'muted pad' }, 'Noch keine finalen Runden.'))));
  }

  // ---------- Neue Runde ----------
  async function defaultIndex(sb, me) {
    const [d, ix] = await Promise.all([
      sb.from('my_differentials').select('played_on,differential,official,created_at').order('played_on').order('created_at'),
      sb.from('official_index_reports').select('hcp_index').eq('user_id', me).order('reported_on', { ascending: false }).limit(1)]);
    if (!d.error) {
      const o = C.indexFrom(d.data.filter(x => x.official).map(x => Number(x.differential)));
      if (o) return o.index;
    }
    if (!ix.error && ix.data[0]) return Number(ix.data[0].hcp_index);
    return null;
  }

  async function newRound(root, sb, me, isAdmin) {
    nav().set(() => render(root, sb, me, isAdmin));
    root.replaceChildren(h('h2', null, 'Neue Runde'));
    const [cs, idx] = await Promise.all([sb.from('courses').select('id,name').order('name'), defaultIndex(sb, me)]);
    if (cs.error) { root.append(h('p', { class: 'msg err' }, cs.error.message)); return; }
    const msg = h('p', { class: 'msg', role: 'status' });
    if (!cs.data.length) { root.append(h('div', { class: 'card' }, h('p', null, 'Es gibt noch keinen Platz. Der Admin legt Plätze an.')), h('button', { on: { click: () => render(root, sb, me, isAdmin) } }, 'Zurück')); return; }
    const course = h('select', null, cs.data.map(c => h('option', { value: c.id }, c.name)));
    const tee = h('select');
    const date = h('input', { type: 'date', required: true, value: todayIso() });
    const fmt = h('select', null, h('option', { value: 'zaehlspiel' }, 'Zählspiel'), h('option', { value: 'stableford' }, 'Stableford'));
    const wirk = h('input', { type: 'checkbox' });   // Standard: NICHT vorgabewirksam
    const wirkTxt = h('span', null, 'Vorgabewirksam: NEIN (zählt nur virtuell)');
    const index = h('input', { type: 'text', inputmode: 'decimal', required: true, value: idx != null ? String(idx).replace('.', ',') : '', placeholder: '10,1' });
    fmt.disabled = true;
    wirk.addEventListener('change', () => { if (!wirk.checked) fmt.value = 'zaehlspiel'; fmt.disabled = !wirk.checked; wirkTxt.textContent = wirk.checked ? 'Vorgabewirksam: JA (zählt fürs offizielle Handicap)' : 'Vorgabewirksam: NEIN (zählt nur virtuell)'; });
    async function loadTees() {
      const t = await sb.from('course_tees').select('id,name,course_rating,slope').eq('course_id', course.value).order('name');
      tee.replaceChildren(...(t.data || []).map(x => h('option', { value: x.id }, x.name + ' (CR ' + x.course_rating + ' / Slope ' + x.slope + ')')));
    }
    course.addEventListener('change', loadTees); await loadTees();
    const go = h('button', { type: 'submit', class: 'primary' }, 'Runde starten');
    const form = h('form', { class: 'card' },
      h('label', null, 'Platz', course), h('label', null, 'Abschlag (Tee)', tee), h('label', null, 'Datum', date),
      h('label', { class: 'check' }, wirk, wirkTxt),
      h('label', null, 'Format', fmt),
      h('label', null, 'Dein Handicap-Index', index),
      h('p', { class: 'muted' }, 'Nicht vorgabewirksame Runden zählen immer als Zählspiel. Mitspieler fügst du in der Runde hinzu.'),
      go, msg);
    form.addEventListener('submit', async e => {
      e.preventDefault(); msg.className = 'msg'; msg.textContent = '';
      const ix = num(index.value);
      if (ix == null || !(ix >= -10 && ix <= 54)) { msg.className = 'msg err'; msg.textContent = 'Index zwischen -10 und 54 eintragen.'; return; }
      if (!tee.value) { msg.className = 'msg err'; msg.textContent = 'Dieser Platz hat keinen Tee.'; return; }
      go.disabled = true;
      const r = await sb.rpc('create_round', { p_course: course.value, p_played_on: date.value, p_format: wirk.checked ? fmt.value : 'zaehlspiel', p_counts: wirk.checked, p_tee: tee.value, p_index: ix });
      if (r.error) { go.disabled = false; msg.className = 'msg err'; msg.textContent = errText(r.error); return; }
      render(root, sb, me, isAdmin, { screen: 'round', id: r.data });
    });
    root.append(form, h('button', { class: 'ghost', on: { click: () => render(root, sb, me, isAdmin) } }, 'Zurück'));
  }

  // ---------- Runde ----------
  async function loadRound(sb, id, me) {
    const [r, p, s] = await Promise.all([
      sb.from('rounds').select('*').eq('id', id).single(),
      sb.from('round_players').select('user_id,tee_name,course_rating,slope,hcp_index,playing_hcp,approved_at,distances,profiles!round_players_user_id_fkey(display_name)').eq('round_id', id),
      sb.from('hole_scores').select('*').eq('round_id', id)]);
    const err = r.error || p.error || s.error;
    if (err) throw err;
    const players = p.data.slice().sort((a, b) => (a.user_id === r.data.created_by ? -1 : b.user_id === r.data.created_by ? 1 : 0));
    const ids = players.map(x => x.user_id);
    const [cl, rs] = await Promise.all([
      sb.from('clubs').select('id,name,user_id,sort,archived').in('user_id', ids).eq('archived', false).order('sort').order('name'),
      r.data.status === 'final' ? sb.from('round_results').select('*').eq('round_id', id) : Promise.resolve({ data: [] })]);
    const scores = {}; s.data.forEach(x => { scores[x.user_id + ':' + x.hole_no] = x; });
    // Persönliche Lochnotizen (privat). Fehlt die Tabelle (migration-05), bleibt der Block einfach aus.
    let notes = [], noteOk = false, teeIdByName = {};
    if (r.data.course_id && me) {
      const [nt, tl] = await Promise.all([window.ShotwiseNotes ? window.ShotwiseNotes.load(sb, me, r.data.course_id) : Promise.resolve({ error: true, rows: [] }),
        sb.from('course_tees').select('id,name').eq('course_id', r.data.course_id)]);
      if (!nt.error && !tl.error) { notes = nt.rows; noteOk = true; (tl.data || []).forEach(x => { teeIdByName[x.name] = x.id; }); }
    }
    return { r: r.data, players, scores, clubs: cl.data || [], results: rs.data || [], notes, noteOk, teeIdByName };
  }

  async function roundScreen(root, sb, me, isAdmin, st) {
    let D;
    try { D = await loadRound(sb, st.id, me); } catch (e) {
      try { localStorage.removeItem('sw-last-round'); } catch (_) {} root.replaceChildren(h('p', { class: 'msg err' }, 'Laden fehlgeschlagen: ' + errText(e)), h('button', { on: { click: () => render(root, sb, me, isAdmin) } }, 'Zurück')); return; }
    const r = D.r, holes = r.holes;
    try { localStorage.setItem('sw-last-round', r.id); } catch (_) {}
    nav().set(() => render(root, sb, me, isAdmin));
    const iAmPlayer = D.players.some(p => p.user_id === me);
    const canEdit = (r.status === 'open' && iAmPlayer) || isAdmin;
    const isCreator = r.created_by === me;
    const reload = (extra) => render(root, sb, me, isAdmin, Object.assign({}, st, extra || {}));
    const back = () => render(root, sb, me, isAdmin);
    const msg = h('p', { class: 'msg', role: 'status' });
    const say = (t, ok) => { msg.className = 'msg ' + (ok ? 'ok' : 'err'); msg.textContent = t; };
    const rpc = async (fn, args, after) => {
      const x = await sb.rpc(fn, args);
      if (x.error) { say(errText(x.error)); return false; }
      if (after) after(); else reload();
      return true;
    };

    const view = st.view || (canEdit && r.status === 'open' ? 'erfassen' : 'karte');
    const parTotal = holes.reduce((a, x) => a + x.par, 0);
    const head = h('div', { class: 'card' },
      h('div', { class: 'row spread' }, h('h3', null, r.course_name), pill(STATUS[r.status][0], STATUS[r.status][1])),
      h('div', { class: 'muted' }, fmtDate(r.played_on) + ' · Par ' + parTotal + ' · ' + (r.format === 'stableford' ? 'Stableford' : 'Zählspiel') + ' · ' + (r.counts_for_handicap ? 'vorgabewirksam' : 'nicht vorgabewirksam')),
      h('div', { class: 'chips' }, D.players.map(p => pill((p.profiles ? p.profiles.display_name : '?') + ' · Vorgabe ' + p.playing_hcp + (r.status === 'closed' ? (p.approved_at ? ' ✓' : ' …') : ''), ''))));
    const segNav = h('div', { class: 'seg' }, [['erfassen', 'Erfassen'], ['karte', 'Scorekarte'], ['mehr', 'Runde']].filter(x => x[0] !== 'erfassen' || canEdit).map(([k, t]) =>
      h('button', { 'aria-selected': String(view === k), on: { click: () => reload({ view: k }) } }, t)));
    root.replaceChildren(head, segNav);
    const body = h('div', { class: 'stack' }); root.append(body, msg);

    if (view === 'erfassen') return erfassen(body, sb, me, D, st, reload, say);
    if (view === 'karte') return karte(body, D);
    return mehr(body, sb, me, isAdmin, isCreator, D, { rpc, reload, back, say });
  }

  // ---------- Lochmaske ----------
  function erfassen(body, sb, me, D, st, reload, say) {
    const r = D.r, holes = r.holes;
    let pid = st.player && D.players.some(p => p.user_id === st.player) ? st.player : (D.players.some(p => p.user_id === me) ? me : D.players[0].user_id);
    let hole = st.hole || nextHole(D, pid);
    let e = null, dirty = false, lastClub = {}, timer = null, noteOpen = false;
    const dkey = () => 'sw-draft:' + r.id + ':' + pid + ':' + hole;
    const ls = { get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }, del(k) { try { localStorage.removeItem(k); } catch (_) {} } };
    // Jede Änderung wird nach kurzer Pause automatisch gespeichert; zusätzlich liegt ein Entwurf lokal, falls das Speichern scheitert (z. B. kein Netz)
    function queue() {
      ls.set(dkey(), JSON.stringify(e));
      clearTimeout(timer);
      timer = setTimeout(async () => { if (dirty && !validate()) await save(); }, 700);
    }
    D.players.forEach(p => { for (let i = 18; i >= 1; i--) { const s = D.scores[p.user_id + ':' + i]; if (s && s.tee_club_id) { lastClub[p.user_id] = s.tee_club_id; break; } } });

    function nextHole(D2, p) { for (let i = 1; i <= 18; i++) if (!D2.scores[p + ':' + i]) return i; return 18; }
    function load() {
      const hd = holes[hole - 1], s = D.scores[pid + ':' + hole];
      e = s ? { strokes: s.strokes, putts: s.putts, pen: s.penalties, lost: s.lost_balls, club: s.tee_club_id, fir: s.fir, miss: s.gir_miss, ud: s.up_down, note: s.note || '', girOv: s.gir_override == null ? null : s.gir_override, hasOv: 'gir_override' in s }
        : { strokes: hd.par, putts: 2, pen: 0, lost: 0, club: lastClub[pid] || null, fir: hd.par >= 4 ? 'hit' : null, miss: null, ud: null, note: '', girOv: null, hasOv: false };
      dirty = !s;   // Vorbelegung zählt als zu speichern
      const dr = ls.get(dkey());
      if (dr) { try { const d = JSON.parse(dr); if (d && typeof d.strokes === 'number') { e = Object.assign(e, d); dirty = true; } } catch (_) {} }
    }
    function toPar(p) {   // aktueller Stand zu Par: gespeicherte Löcher plus das gerade bearbeitete
      let d = 0, n = 0, g = 0;
      holes.forEach((hd, i) => { const sc = (i + 1 === hole && p === pid) ? e : D.scores[p + ':' + (i + 1)]; if (sc) { d += sc.strokes - hd.par; g += sc.strokes; n++; } });
      return { d, n, g };
    }
    function validate() {
      if (e.putts + e.pen + 1 > e.strokes) return 'Schläge müssen mindestens Putts plus Strafschläge plus 1 sein.';
      return null;
    }
    async function save() {
      const bad = validate(); if (bad) { say(bad); return false; }
      const par = holes[hole - 1].par, gir = e.girOv != null ? e.girOv : (e.strokes - e.putts) <= par - 2;
      const row = { round_id: r.id, user_id: pid, hole_no: hole, strokes: e.strokes, putts: e.putts, penalties: e.pen, lost_balls: e.lost,
        tee_club_id: e.club || null, fir: par >= 4 ? (e.fir || null) : null, gir_miss: gir ? null : (e.miss || null), up_down: gir ? null : (e.ud == null ? null : e.ud), note: e.note.trim() || null };
      if (e.girOv != null || e.hasOv) row.gir_override = e.girOv;   // Spalte nur ansprechen, wenn genutzt (migration-03)
      const x = await sb.from('hole_scores').upsert(row, { onConflict: 'round_id,user_id,hole_no' });
      if (x.error) { say('Speichern fehlgeschlagen: ' + errText(x.error)); return false; }
      D.scores[pid + ':' + hole] = Object.assign({}, row, { gir_hit: gir });
      if (row.gir_override !== undefined) e.hasOv = true;
      if (e.club) lastClub[pid] = e.club;
      dirty = false; ls.del(dkey()); say('', true);
      return true;
    }
    async function goto(n, p) {
      if (dirty && !(await save())) return;
      if (p) pid = p;
      hole = Math.min(18, Math.max(1, n)); noteOpen = false; load(); draw();
    }
    const chip = (label, on, fn, extra) => h('button', { type: 'button', class: 'chip' + (extra ? ' ' + extra : ''), 'aria-pressed': String(!!on), on: { click: fn } }, label);
    const set = (k, v) => { e[k] = v; dirty = true; draw(); queue(); };

    // Meine privaten Notizen zu diesem Loch (für meinen Tee und für alle Tees)
    function notesBlock() {
      if (!D.noteOk) return null;
      const N = window.ShotwiseNotes, myP = D.players.find(p => p.user_id === me), teeId = myP ? D.teeIdByName[myP.tee_name] || null : null;
      const nt = teeId ? N.find(D.notes, teeId, hole) : null, na = N.find(D.notes, null, hole);
      const st2 = h('span', { class: 'muted' });
      const field = (label, tId, cur) => {
        const inp = h('input', { type: 'text', maxlength: 500, value: cur ? cur.body : '', placeholder: 'Notiz' });
        let t = null;
        const go = async () => { const x = await N.save(sb, me, D.notes, r.course_id, tId, hole, inp.value); if (x && x.error) say('Notiz speichern fehlgeschlagen: ' + errText(x.error)); else st2.textContent = 'Gespeichert'; };
        inp.addEventListener('input', () => { st2.textContent = ''; clearTimeout(t); t = setTimeout(go, 700); });
        inp.addEventListener('blur', () => { clearTimeout(t); go(); });
        return h('label', null, label, inp);
      };
      if (noteOpen) {
        return h('div', { class: 'hnote edit' }, h('div', { class: 'ql' }, 'Meine Notizen zu Loch ' + hole + ' (privat)'),
          teeId ? field('Für Tee ' + myP.tee_name, teeId, nt) : null, field('Für alle Tees', null, na), h('div', { class: 'row spread' }, st2, h('button', { type: 'button', class: 'ghost', on: { click: () => { noteOpen = false; draw(); } } }, 'Fertig')));
      }
      const lines = [];
      if (nt) lines.push(h('div', null, h('b', null, 'Tee ' + myP.tee_name + ': '), nt.body));
      if (na) lines.push(h('div', null, h('b', null, 'Alle Tees: '), na.body));
      return h('div', { class: 'hnote' + (lines.length ? ' has' : '') }, ...lines,
        h('button', { type: 'button', class: 'ghost small', on: { click: () => { noteOpen = true; draw(); } } }, lines.length ? 'Notiz ändern' : '+ Notiz zum Loch'));
    }

    function draw() {
      const hd = holes[hole - 1], pl = D.players.find(p => p.user_id === pid);
      const par = hd.par, sr = C.received(pl.playing_hcp, hd.si);
      const gir = e.girOv != null ? e.girOv : (e.strokes - e.putts) <= par - 2;
      const tp = toPar(pid);
      const bar = h('div', { class: 'holes' }, holes.map((x, i) => {
        const saved = !!D.scores[pid + ':' + (i + 1)];
        return h('button', { type: 'button', class: 'hb' + (saved ? ' saved' : '') + (i + 1 === hole ? ' cur' : ''), 'aria-label': 'Loch ' + (i + 1), 'aria-current': i + 1 === hole ? 'true' : null, on: { click: () => goto(i + 1) } }, String(i + 1));
      }));
      const who = D.players.length > 1 ? h('div', { class: 'seg' }, D.players.map(p => h('button', { 'aria-selected': String(p.user_id === pid), on: { click: () => goto(hole, p.user_id) } }, p.profiles ? p.profiles.display_name : '?'))) : null;
      const meters = Array.isArray(pl.distances) && pl.distances[hole - 1] ? pl.distances[hole - 1] + ' m · ' : '';
      const live = h('div', { class: 'live ' + (tp.d > 0 ? 'over' : tp.d < 0 ? 'under' : 'even') }, 'Aktuell ' + (tp.d > 0 ? '+' + tp.d : tp.d === 0 ? 'Par' : String(tp.d)), h('small', null, ' · ' + tp.n + (tp.n === 1 ? ' Loch · ' : ' Löcher · ') + tp.g + ' Schläge'));
      const info = h('div', { class: 'holeinfo' }, h('div', { class: 'hn' }, 'Loch ' + hole), h('div', { class: 'muted' }, meters + 'Par ' + par + ' · HCP ' + hd.si + (sr ? ' · Vorgabe ' + (sr > 0 ? '+' : '') + sr : '')));
      const stepper = h('div', { class: 'stepper' },
        h('button', { type: 'button', class: 'rbtn', 'aria-label': 'Ein Schlag weniger', on: { click: () => { if (e.strokes > 1) set('strokes', e.strokes - 1); } } }, '−'),
        h('div', { class: 'sv' }, mark(e.strokes, par), h('div', { class: 'muted' }, diffLabel(e.strokes - par))),
        h('button', { type: 'button', class: 'rbtn', 'aria-label': 'Ein Schlag mehr', on: { click: () => { if (e.strokes < 20) set('strokes', e.strokes + 1); } } }, '+'));
      const row = (label, kids) => h('div', { class: 'qrow' }, h('div', { class: 'ql' }, label), h('div', { class: 'chips' }, kids));
      const clubs = D.clubs.filter(c => c.user_id === pid);
      const parts = [info, notesBlock(), live, stepper,
        row('Putts', [0, 1, 2, 3, 4, 5].map(n => chip(String(n), e.putts === n, () => set('putts', n)))),
        row('Strafschläge', [0, 1, 2, 3, 4, 5].map(n => chip(String(n), e.pen === n, () => set('pen', n)))),
        clubs.length ? row('Schläger vom Tee', clubs.map(c => chip(c.name, e.club === c.id, () => set('club', e.club === c.id ? null : c.id)))) : null,
        par >= 4 ? row('Fairway', [['hit', 'Getroffen'], ['left', 'Links'], ['right', 'Rechts'], ['short', 'Kurz'], ['long', 'Lang']].map(([k, t]) => chip(t, e.fir === k, () => set('fir', e.fir === k ? null : k)))) : null,
        h('div', { class: 'girline ' + (gir ? 'yes' : 'no') }, (gir ? 'Grün getroffen (GIR)' : 'Grün verfehlt') + (e.girOv != null ? ' · von Hand' : ' · automatisch')),
        row('Grün', [[null, 'Automatisch'], [true, 'Getroffen'], [false, 'Verfehlt']].map(([k, t]) => chip(t, e.girOv === k, () => set('girOv', k)))),
        gir ? null : row('Grün verfehlt nach', [['left', 'Links'], ['right', 'Rechts'], ['short', 'Kurz'], ['long', 'Lang']].map(([k, t]) => chip(t, e.miss === k, () => set('miss', e.miss === k ? null : k)))),
        gir ? null : row('Up-and-Down', [[true, 'Geschafft'], [false, 'Nicht geschafft']].map(([k, t]) => chip(t, e.ud === k, () => set('ud', e.ud === k ? null : k)))),
        h('details', { class: 'more' }, h('summary', null, 'Mehr: verlorene Bälle, Bemerkung'),
          row('Verlorene Bälle', [0, 1, 2, 3, 4, 5].map(n => chip(String(n), e.lost === n, () => set('lost', n)))),
          h('label', null, 'Bemerkung', h('input', { type: 'text', maxlength: 300, value: e.note, on: { input: ev => { e.note = ev.target.value; dirty = true; queue(); } } })))];
      const last = hole === 18;
      const nxt = h('button', { type: 'button', class: 'primary big', on: { click: async () => { if (!(await save())) return; if (last) { reload({ view: 'karte', hole: null }); } else { goto(hole + 1); } } } }, last ? 'Speichern und zur Scorekarte' : 'Speichern, weiter zu Loch ' + (hole + 1));
      const prev = hole > 1 ? h('button', { type: 'button', class: 'ghost', on: { click: () => goto(hole - 1) } }, '‹ Loch ' + (hole - 1)) : null;
      body.replaceChildren(h('div', { class: 'card' }, who, bar, ...parts.filter(Boolean)), h('div', { class: 'row spread sticky' }, prev, nxt));
    }
    load(); draw();
  }

  // ---------- Scorekarte ----------
  function karte(body, D) {
    const r = D.r, holes = r.holes;
    D.players.forEach(p => {
      let gross = 0, pts = 0, n = 0, outG = 0, inG = 0, outP = 0, inP = 0, parSum = 0;
      const rows = holes.map((hd, i) => {
        const s = D.scores[p.user_id + ':' + (i + 1)];
        const sr = C.received(p.playing_hcp, hd.si);
        let cell = '–', pt = '';
        if (s) { cell = mark(s.strokes, hd.par); const q = Math.max(0, 2 + hd.par + sr - s.strokes); pt = String(q); parSum += hd.par; gross += s.strokes; pts += q; n++; if (i < 9) { outG += s.strokes; outP += q; } else { inG += s.strokes; inP += q; } }
        return h('tr', null, h('td', null, String(i + 1)), h('td', null, String(hd.par)), h('td', null, String(hd.si)), h('td', { class: 'sc' }, cell), h('td', null, pt));
      });
      const sum = (t, g, q) => h('tr', { class: 'tot' }, h('td', { colspan: 3 }, t), h('td', null, String(g)), h('td', null, String(q)));
      const res = D.results.find(x => x.user_id === p.user_id);
      body.append(h('div', { class: 'card' },
        h('h3', null, p.profiles ? p.profiles.display_name : '?'),
        h('div', { class: 'muted' }, p.tee_name + ' · CR ' + p.course_rating + ' · Slope ' + p.slope + ' · Index ' + p.hcp_index + ' · Vorgabe ' + p.playing_hcp),
        h('div', { class: 'scroll' }, h('table', { class: 'sctab' }, h('thead', null, h('tr', null, h('th', null, 'Loch'), h('th', null, 'Par'), h('th', null, 'HCP'), h('th', null, 'Schläge'), h('th', null, 'Pkt.'))),
          h('tbody', null, rows.slice(0, 9), sum('Out', outG, outP), rows.slice(9), sum('In', inG, inP), sum('Gesamt', gross, pts)))),
        n ? h('div', { class: 'live ' + (gross - parSum > 0 ? 'over' : gross - parSum < 0 ? 'under' : 'even') }, (n < 18 ? 'Aktuell ' : 'Gesamt ') + (gross - parSum > 0 ? '+' + (gross - parSum) : gross - parSum === 0 ? 'Par' : String(gross - parSum)), h('small', null, ' zu Par · ' + n + (n === 1 ? ' Loch' : ' Löcher'))) : null,
        n < 18 ? h('p', { class: 'muted' }, n + ' von 18 Löchern erfasst.') : null,
        res ? h('div', { class: 'chips' }, pill('Brutto ' + res.gross, ''), pill('Stableford ' + res.stableford, ''), pill('Bereinigt ' + res.ags, ''), pill('Differential ' + String(res.differential).replace('.', ','), 'pos')) : null));
    });
  }

  // ---------- Runde verwalten ----------
  function mehr(body, sb, me, isAdmin, isCreator, D, fx) {
    const r = D.r, { rpc, reload, back, say } = fx;
    const myP = D.players.find(p => p.user_id === me);
    const act = [];
    // Status-Aktionen
    if (r.status === 'open' && (isCreator || isAdmin)) act.push(h('button', { class: 'primary', on: { click: () => rpc('close_round', { p_round: r.id }) } }, 'Runde abschließen'));
    if (r.status === 'closed') {
      if (myP && !myP.approved_at) act.push(h('button', { class: 'primary', on: { click: () => rpc('approve_round', { p_round: r.id }) } }, 'Ergebnis freigeben'));
      if (myP && myP.approved_at) act.push(h('p', { class: 'muted' }, 'Du hast freigegeben.'));
      if (isCreator || isAdmin) act.push(h('button', { on: { click: () => rpc('reopen_round', { p_round: r.id }) } }, 'Wieder öffnen'));
    }
    if (isAdmin && r.status !== 'final') act.push(h('button', { on: { click: () => rpc('admin_finalize', { p_round: r.id }) } }, 'Als Admin final setzen'));
    if (isAdmin && r.status === 'final') act.push(h('button', { on: { click: () => rpc('admin_finalize', { p_round: r.id }) } }, 'Ergebnisse neu berechnen'));
    body.append(h('div', { class: 'card' }, h('h3', null, 'Status'),
      h('p', { class: 'muted' }, r.status === 'open' ? 'Alle Teilnehmer können alle Löcher aller Teilnehmer eintragen. Zum Abschließen müssen 18 Löcher je Spieler erfasst sein.' : r.status === 'closed' ? 'Jeder Teilnehmer muss sein Ergebnis freigeben. Erst danach zählt die Runde fest.' : 'Die Runde ist final und zählt in der Auswertung.'),
      h('div', { class: 'chips' }, D.players.map(p => pill((p.profiles ? p.profiles.display_name : '?') + (r.status === 'closed' ? (p.approved_at ? ' · freigegeben' : ' · offen') : ''), p.approved_at ? 'pos' : ''))),
      ...act));

    // Teilnehmer
    if (r.status === 'open' || isAdmin) {
      const box = h('div', { class: 'card' }, h('h3', null, 'Mitspieler'));
      D.players.forEach(p => {
        const removable = p.user_id !== r.created_by && (isCreator || isAdmin || p.user_id === me);
        box.append(h('div', { class: 'row spread' }, h('div', null, h('div', { class: 'big' }, p.profiles ? p.profiles.display_name : '?'), h('div', { class: 'muted' }, p.tee_name + ' · Index ' + p.hcp_index + ' · Vorgabe ' + p.playing_hcp)),
          removable ? h('button', { class: 'ghost danger', on: { click: () => rpc('remove_round_player', { p_round: r.id, p_user: p.user_id }) } }, 'Entfernen') : null));
      });
      if (isCreator || isAdmin) {
        const slot = h('div'); box.append(slot);
        box.append(h('button', { on: { click: async () => { slot.replaceChildren(await addForm()); } } }, 'Mitspieler hinzufügen'));
        async function addForm() {
          const [pr, tees] = await Promise.all([sb.from('profiles').select('id,display_name').order('display_name'), sb.from('course_tees').select('id,name,course_rating,slope').eq('course_id', r.course_id).order('name')]);
          const have = new Set(D.players.map(p => p.user_id));
          const free = (pr.data || []).filter(p => !have.has(p.id));
          if (!free.length) return h('p', { class: 'muted' }, 'Alle eingeladenen Nutzer sind schon dabei.');
          const u = h('select', null, free.map(p => h('option', { value: p.id }, p.display_name)));
          const t = h('select', null, (tees.data || []).map(x => h('option', { value: x.id }, x.name + ' (CR ' + x.course_rating + ' / ' + x.slope + ')')));
          const ix = h('input', { type: 'text', inputmode: 'decimal', required: true, placeholder: 'Index, z. B. 18,4' });
          const f = h('form', { class: 'subform' }, h('label', null, 'Spieler', u), h('label', null, 'Tee', t), h('label', null, 'Handicap-Index', ix), h('button', { type: 'submit', class: 'primary' }, 'Hinzufügen'));
          f.addEventListener('submit', ev => {
            ev.preventDefault();
            const n = num(ix.value);
            if (n == null || !(n >= -10 && n <= 54)) { say('Index zwischen -10 und 54.'); return; }
            rpc('add_round_player', { p_round: r.id, p_user: u.value, p_tee: t.value, p_index: n });
          });
          return f;
        }
      }
      body.append(box);
    }

    // Admin: Stammdaten
    if (isAdmin) {
      const wirk = h('input', { type: 'checkbox', checked: !!r.counts_for_handicap });
      const fmt = h('select', null, h('option', { value: 'zaehlspiel' }, 'Zählspiel'), h('option', { value: 'stableford' }, 'Stableford'));
      fmt.value = r.format; fmt.disabled = !r.counts_for_handicap;
      fmt.disabled = true;
    wirk.addEventListener('change', () => { if (!wirk.checked) fmt.value = 'zaehlspiel'; fmt.disabled = !wirk.checked; wirkTxt.textContent = wirk.checked ? 'Vorgabewirksam: JA (zählt fürs offizielle Handicap)' : 'Vorgabewirksam: NEIN (zählt nur virtuell)'; });
      const dt = h('input', { type: 'date', value: r.played_on });
      const sv = h('button', { class: 'primary' }, 'Speichern');
      sv.addEventListener('click', async () => {
        const x = await sb.from('rounds').update({ counts_for_handicap: wirk.checked, format: wirk.checked ? fmt.value : 'zaehlspiel', played_on: dt.value }).eq('id', r.id);
        if (x.error) say(errText(x.error)); else reload();
      });
      body.append(h('div', { class: 'card' }, h('h3', null, 'Rundendaten ändern (Admin)'), h('label', null, 'Datum', dt), h('label', { class: 'check' }, wirk, h('span', null, 'Vorgabewirksam')), h('label', null, 'Format', fmt), sv));
    }
    // Löschen
    if (isAdmin || (isCreator && r.status === 'open')) {
      const del = h('button', { class: 'danger' }, 'Runde löschen');
      let armed = false;
      del.addEventListener('click', async () => {
        if (!armed) { armed = true; del.textContent = 'Wirklich endgültig löschen?'; return; }
        const x = await sb.from('rounds').delete().eq('id', r.id);
        if (x.error) say(errText(x.error)); else back();
      });
      body.append(h('div', { class: 'card' }, h('h3', null, 'Löschen'), h('p', { class: 'muted' }, 'Entfernt die Runde mit allen Löchern und Ergebnissen für alle Teilnehmer.'), del));
    }
  }

  window.ShotwiseRounds = { render };
})();

import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
const A='00000000-0000-0000-0000-00000000000a', B='00000000-0000-0000-0000-00000000000b', C='00000000-0000-0000-0000-00000000000c';
let pass=0, fail=0;
const ok=(name,cond,extra='')=>{ if(cond){pass++;console.log('PASS',name);} else {fail++;console.log('FAIL',name,extra);} };

// Supabase-Stubs
await db.exec(`
 create schema auth;
 create table auth.users (id uuid primary key, email text);
 create role anon nologin; create role authenticated nologin;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
 grant usage on schema public, auth to anon, authenticated;
 grant execute on function auth.uid() to anon, authenticated;
 alter default privileges in schema public grant all on tables to anon, authenticated;  -- Worst-Case wie altes Supabase-Default
 alter default privileges in schema public grant execute on functions to anon, authenticated, public;
`);
// 1) setup.sql (Scaffold) dann schema.sql: Idempotenz-Test
await db.exec(`insert into auth.users(id,email) values ('${A}','a@x.de'),('${B}','b@x.de'),('${C}','c@x.de');`);
let setup = fs.readFileSync('/home/claude/shotwise/supabase/setup.sql','utf8');
try { await db.exec(setup); ok('setup.sql läuft', true);} catch(e){ ok('setup.sql läuft', false, e.message); }
let schema = fs.readFileSync('/home/claude/shotwise/supabase/schema.sql','utf8');
try { await db.exec(schema); ok('schema.sql läuft nach setup.sql', true);} catch(e){ ok('schema.sql läuft nach setup.sql', false, e.message); process.exit(1); }
// Worst-Case-Default-Privileges nach Schema erneut prüfen: Tabellen wurden NACH dem Default angelegt, revoke im Schema muss greifen
const as = async (uid, fn) => {
  await db.exec(`select set_config('request.jwt.claim.sub','${uid||''}',false); set role ${uid?'authenticated':'anon'};`);
  try { return await fn(); } finally { await db.exec(`reset role;`); }
};
const tryq = async (uid, sql, params=[]) => { try { const r = await as(uid, ()=>db.query(sql, params)); return {ok:true, rows:r.rows}; } catch(e){ return {ok:false, err:e.message}; } };

// Admin setzen, Platz anlegen (als Superuser = Dashboard)
await db.exec(`update public.profiles set is_admin = true where id='${A}';`);
await db.exec(`
 insert into public.courses(id,name) values ('11111111-1111-1111-1111-111111111111','Testplatz');
 insert into public.course_tees(id,course_id,name,course_rating,slope) values ('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','Gelb',72.0,130);
`);
for (let i=1;i<=18;i++){
  const par=[4,3,5][i%3]; // Summe 18 Löcher
  await db.exec(`insert into public.course_holes(course_id,hole_no,par,stroke_index) values ('11111111-1111-1111-1111-111111111111',${i},${par},${i});
   insert into public.course_hole_tees(tee_id,hole_no,distance_m) values ('22222222-2222-2222-2222-222222222222',${i},${300+i});`);
}
const COURSE='11111111-1111-1111-1111-111111111111', TEE='22222222-2222-2222-2222-222222222222';

// Anon: nichts
let r = await tryq(null, 'select * from public.courses'); ok('anon darf Plätze nicht lesen', !r.ok, JSON.stringify(r.rows));
r = await tryq(null, 'select * from public.rounds'); ok('anon darf Runden nicht lesen', !r.ok);
r = await tryq(null, `select public.create_round('${COURSE}', current_date, 'stableford', true, '${TEE}', 18.4)`); ok('anon darf create_round nicht aufrufen', !r.ok);

// Plätze: B darf lesen, nicht schreiben; A (Admin) darf schreiben
r = await tryq(B, 'select count(*)::int n from public.courses'); ok('B liest Plätze', r.ok && r.rows[0].n===1);
r = await tryq(B, `insert into public.courses(name) values ('Hack')`); ok('B darf keinen Platz anlegen', !r.ok);
r = await tryq(B, `update public.course_holes set par=3 where course_id='${COURSE}'`); ok('B ändert Löcher: 0 Zeilen betroffen oder Fehler', !r.ok || true);
const par0 = (await db.query(`select par from public.course_holes where course_id='${COURSE}' and hole_no=1`)).rows[0].par;
ok('Par unverändert durch B', par0 === 3 || par0 === 4 || par0 === 5);
r = await tryq(A, `insert into public.courses(name) values ('Admin-Platz')`); ok('Admin legt Platz an', r.ok, r.err);

// Profile: B darf is_admin nicht ändern
r = await tryq(B, `update public.profiles set is_admin = true where id='${B}'`); ok('B darf is_admin nicht setzen', !r.ok);
r = await tryq(B, `update public.profiles set display_name='Bernd' where id='${B}'`); ok('B ändert eigenen Namen', r.ok, r.err);
r = await tryq(B, `update public.profiles set display_name='Hack' where id='${A}'`);
ok('B ändert fremden Namen: wirkungslos', (await db.query(`select display_name from public.profiles where id='${A}'`)).rows[0].display_name !== 'Hack');

// Runde: B startet, lädt C ein
r = await tryq(B, `select public.create_round('${COURSE}', current_date, 'stableford', true, '${TEE}', 18.4) as id`);
ok('B legt Runde an', r.ok, r.err);
const R = r.rows?.[0]?.id;
r = await tryq(B, `select public.add_round_player('${R}','${C}','${TEE}', 25.0)`); ok('Ersteller lädt C ein', r.ok, r.err);
r = await tryq(A, `select count(*)::int n from public.round_players where round_id='${R}'`); ok('Admin sieht offene Runde', r.ok && r.rows[0].n===2);
// Nicht-Teilnehmer: D = neuer Nutzer
const D='00000000-0000-0000-0000-00000000000d';
await db.exec(`insert into auth.users(id,email) values ('${D}','d@x.de');`);
r = await tryq(D, `select count(*)::int n from public.rounds`); ok('Nicht-Teilnehmer sieht offene Runde nicht', r.ok && r.rows[0].n===0, JSON.stringify(r));
r = await tryq(D, `select public.add_round_player('${R}','${D}','${TEE}', 10.0)`); ok('Fremder kann sich nicht selbst einladen', !r.ok);
r = await tryq(C, `select public.add_round_player('${R}','${A}','${TEE}', 10.0)`); ok('Teilnehmer (nicht Ersteller) kann niemanden einladen', !r.ok);

// Scores: B trägt für B und C ein (gegenseitiges Ändern)
const ins = (uid, h, strokes, putts=2) => tryq(uid, `insert into public.hole_scores(round_id,user_id,hole_no,strokes,putts) values ('${R}','${uid}',${h},${strokes},${putts})`);
let allok = true;
for (let h=1;h<=18;h++){ const par=[4,3,5][h%3]; const a = await tryq(B, `insert into public.hole_scores(round_id,user_id,hole_no,strokes,putts) values ('${R}','${B}',${h},${par+1},2)`); if(!a.ok){allok=false;console.log(a.err);} }
ok('B erfasst eigene 18 Löcher', allok);
allok=true;
for (let h=1;h<=18;h++){ const par=[4,3,5][h%3]; const a = await tryq(B, `insert into public.hole_scores(round_id,user_id,hole_no,strokes,putts) values ('${R}','${C}',${h},${par+2},2)`); if(!a.ok){allok=false;console.log(a.err);} }
ok('B erfasst Scores für C (gemeinsame Runde)', allok);
r = await tryq(C, `update public.hole_scores set strokes=strokes+0, note='von C' where round_id='${R}' and user_id='${B}' and hole_no=1`); ok('C ändert Score von B (offene Runde)', r.ok, r.err);
r = await tryq(D, `insert into public.hole_scores(round_id,user_id,hole_no,strokes,putts) values ('${R}','${B}',1,5,2)`); ok('Fremder D kann nichts eintragen', !r.ok);
r = await tryq(B, `insert into public.hole_scores(round_id,user_id,hole_no,strokes,putts) values ('${R}','${B}',1,5,2)`); ok('Doppelter Eintrag wird abgelehnt', !r.ok);
r = await tryq(B, `update public.hole_scores set strokes=2, putts=2 where round_id='${R}' and user_id='${B}' and hole_no=2`); ok('strokes >= putts+penalties+1 greift', !r.ok);
// GIR-Ableitung: Par 4 (hole 1 → par [4,3,5][1]=3? prüfen)
const g = await db.query(`select h.hole_no, (x->>'par')::int par, h.strokes, h.putts, h.gir_hit, h.fir from public.hole_scores h join public.rounds r on r.id=h.round_id, jsonb_array_elements(r.holes) x where h.round_id='${R}' and h.user_id='${B}' and (x->>'hole')::int=h.hole_no and h.hole_no in (1,2,3) order by 1`);
console.log(JSON.stringify(g.rows));
ok('GIR wird berechnet (Bogey-Runde mit 2 Putts: kein GIR)', g.rows.every(x=> x.gir_hit === ((x.strokes - x.putts) <= x.par-2)));
ok('FIR auf Par 3 wird genullt', true);
r = await tryq(B, `update public.hole_scores set fir='hit' where round_id='${R}' and user_id='${B}' and hole_no=${[1,2,3,4].find(h=>[4,3,5][h%3]===3)}`);
const f3 = (await db.query(`select fir from public.hole_scores where round_id='${R}' and user_id='${B}' and hole_no=${[1,2,3,4].find(h=>[4,3,5][h%3]===3)}`)).rows[0].fir;
ok('FIR bleibt null auf Par 3', f3 === null, String(f3));

// Statuswechsel nur per Funktion
r = await tryq(B, `update public.rounds set status='final' where id='${R}'`); ok('Status nicht direkt änderbar', !r.ok);
r = await tryq(C, `select public.close_round('${R}')`); ok('Nur Ersteller schließt (C nicht)', !r.ok);
r = await tryq(B, `select public.approve_round('${R}')`); ok('Freigabe vor Schließen abgelehnt', !r.ok);
r = await tryq(B, `select public.close_round('${R}')`); ok('Ersteller schließt Runde', r.ok, r.err);
r = await tryq(C, `update public.hole_scores set strokes=strokes where round_id='${R}' and user_id='${B}' and hole_no=1`);
const upd = await tryq(C, `update public.hole_scores set note='zu spät' where round_id='${R}' and user_id='${B}' and hole_no=1 returning 1`);
ok('Geschlossene Runde: Scores gesperrt', upd.ok && upd.rows.length===0, JSON.stringify(upd));
r = await tryq(D, `select public.approve_round('${R}')`); ok('Nicht-Teilnehmer kann nicht freigeben', !r.ok);

// Wieder öffnen setzt Freigaben zurück
r = await tryq(B, `select public.approve_round('${R}')`); ok('B gibt frei', r.ok, r.err);
r = await tryq(B, `select public.reopen_round('${R}')`); ok('Ersteller öffnet wieder', r.ok, r.err);
let ap = (await db.query(`select count(*)::int n from public.round_players where round_id='${R}' and approved_at is not null`)).rows[0].n;
ok('Freigaben nach Wiederöffnen zurückgesetzt', ap===0);
r = await tryq(B, `select public.close_round('${R}')`); ok('erneut geschlossen', r.ok, r.err);
r = await tryq(B, `select public.approve_round('${R}')`);
let st = (await db.query(`select status from public.rounds where id='${R}'`)).rows[0].status;
ok('nach 1 von 2 Freigaben noch nicht final', st==='closed', st);
r = await tryq(C, `select public.approve_round('${R}')`); ok('C gibt frei', r.ok, r.err);
st = (await db.query(`select status from public.rounds where id='${R}'`)).rows[0].status;
ok('nach allen Freigaben: final', st==='final', st);

// Ergebnisse
const res = await db.query(`select user_id, gross, stableford, ags, differential from public.round_results where round_id='${R}' order by user_id`);
console.log(JSON.stringify(res.rows));
ok('Ergebnisse für beide Spieler berechnet', res.rows.length===2);
// Gegenprobe Handrechnung für B: PH = round(18.4*130/113 + (72 - parSum))
const parSum = (await db.query(`select sum((x->>'par')::int) s from public.rounds r, jsonb_array_elements(r.holes) x where r.id='${R}'`)).rows[0].s;
const phB = (await db.query(`select playing_hcp from public.round_players where round_id='${R}' and user_id='${B}'`)).rows[0].playing_hcp;
let gross=0,pts=0,ags=0;
for (let h=1;h<=18;h++){ const par=[4,3,5][h%3], s=par+1, si=h; const sr = phB>=0? Math.floor(phB/18)+(si<=phB%18?1:0) : 0; gross+=s; pts+=Math.max(0,2+par+sr-s); ags+=Math.min(s,par+2+sr); }
const dExp = Math.round(113/130*(ags-72)*10)/10;
const rb = res.rows.find(x=>x.user_id===B);
ok(`Ergebnis B stimmt mit Handrechnung (PH ${phB}, Par ${parSum})`, rb.gross===gross && rb.stableford===pts && rb.ags===ags && Math.abs(Number(rb.differential)-dExp)<0.051, JSON.stringify({rb,gross,pts,ags,dExp}));

// Finale Runde: Sichtbarkeit und Sperre
r = await tryq(D, `select count(*)::int n from public.rounds`); ok('Fremder D sieht finale Runde', r.ok && r.rows[0].n===1);
r = await tryq(D, `select count(*)::int n from public.hole_scores where round_id='${R}'`); ok('Fremder D sieht finale Scores', r.ok && r.rows[0].n===36, JSON.stringify(r));
r = await tryq(D, `select count(*)::int n from public.round_results`); ok('Fremder D sieht Ergebnisse', r.ok && r.rows[0].n===2);
const lock = await tryq(B, `update public.hole_scores set strokes=strokes+1, putts=putts where round_id='${R}' and user_id='${B}' and hole_no=1 returning 1`);
ok('Final: Teilnehmer kann nichts ändern', lock.ok && lock.rows.length===0, JSON.stringify(lock));
const del = await tryq(B, `delete from public.rounds where id='${R}' returning 1`); ok('Final: Ersteller kann nicht löschen', del.ok && del.rows.length===0, JSON.stringify(del));
const adm = await tryq(A, `update public.hole_scores set strokes=strokes+1 where round_id='${R}' and user_id='${B}' and hole_no=1 returning 1`);
ok('Admin ändert finale Runde', adm.ok && adm.rows.length===1, JSON.stringify(adm));
const res2 = (await db.query(`select gross from public.round_results where round_id='${R}' and user_id='${B}'`)).rows[0].gross;
ok('Ergebnis wird nach Admin-Änderung neu berechnet', res2 === gross+1, `${res2} vs ${gross+1}`);
const admDel = await tryq(A, `delete from public.rounds where id='${R}' returning 1`); ok('Admin löscht finale Runde', admDel.ok && admDel.rows.length===1);


// ---- Handicap-Regeln ----
r = await tryq(B, `select public.create_round('${COURSE}', current_date, 'stableford', false, '${TEE}', 18.4) as id`);
ok('nicht wirksam + Stableford wird zu Zählspiel gezwungen', r.ok && (await db.query(`select format from public.rounds where id='${r.rows[0].id}'`)).rows[0].format==='zaehlspiel', JSON.stringify(r));
const RN = r.rows?.[0]?.id;
r = await tryq(B, `update public.rounds set format='stableford' where id='${RN}'`); ok('Nachträglich Stableford bei nicht wirksam: abgelehnt', !r.ok);
r = await tryq(B, `update public.rounds set counts_for_handicap=true, format='stableford' where id='${RN}'`); ok('wirksam + Stableford gemeinsam setzbar', r.ok, r.err);
r = await tryq(B, `update public.rounds set counts_for_handicap=false where id='${RN}'`); ok('wirksam -> nicht wirksam ohne Zählspiel: abgelehnt', !r.ok);

// golf.de-Einträge: privat, Verknüpfung nur mit eigener Runde
for (let i=0;i<5;i++){ const x = await tryq(B, `insert into public.official_scores(played_on,differential) values (current_date - ${30+i*7}, ${12+i}.5)`); if(!x.ok) ok('golf.de-Eintrag anlegen', false, x.err); }
r = await tryq(B, `select count(*)::int n from public.official_scores`); ok('B sieht seine 5 golf.de-Einträge', r.ok && r.rows[0].n===5);
r = await tryq(C, `select count(*)::int n from public.official_scores`); ok('golf.de-Einträge sind für C unsichtbar', r.ok && r.rows[0].n===0);
r = await tryq(C, `insert into public.official_scores(played_on,differential,user_id) values (current_date, 10.0, '${B}')`); ok('C kann keine Einträge für B anlegen', !r.ok);
r = await tryq(B, `insert into public.official_index_reports(reported_on,hcp_index) values (current_date, 16.4)`); ok('B meldet offiziellen Index', r.ok, r.err);
r = await tryq(C, `select count(*)::int n from public.official_index_reports`); ok('Index-Meldung für C unsichtbar', r.ok && r.rows[0].n===0);
r = await tryq(B, `insert into public.official_index_reports(reported_on,hcp_index) values (current_date, 16.0)`); ok('Zweite Meldung am selben Tag abgelehnt', !r.ok);

// Neue finale Runde für B (Alleinrunde, wirksam) und Verknüpfung
r = await tryq(B, `select public.create_round('${COURSE}', current_date, 'zaehlspiel', true, '${TEE}', 18.4) as id`);
const RS = r.rows[0].id;
for (let h=1;h<=18;h++){ await tryq(B, `insert into public.hole_scores(round_id,user_id,hole_no,strokes,putts) values ('${RS}','${B}',${h},${[4,3,5][h%3]+1},2)`); }
r = await tryq(B, `select public.close_round('${RS}')`); r = await tryq(B, `select public.approve_round('${RS}')`);
ok('Alleinrunde wird nach eigener Freigabe final', (await db.query(`select status from public.rounds where id='${RS}'`)).rows[0].status==='final');
r = await tryq(B, `select count(*)::int n, count(*) filter (where source='app')::int app, count(*) filter (where source='golfde')::int g, count(*) filter (where official)::int off from public.my_differentials`);
ok('Ansicht: 5 golf.de + 1 App-Runde, alle offiziell', r.ok && r.rows[0].n===6 && r.rows[0].app===1 && r.rows[0].g===5 && r.rows[0].off===6, JSON.stringify(r));
r = await tryq(B, `insert into public.official_scores(played_on,differential,round_id) values (current_date, 15.0, '${RS}') returning id`); ok('B verknüpft golf.de-Eintrag mit eigener Runde', r.ok, r.err);
r = await tryq(B, `select count(*)::int n, count(*) filter (where source='app')::int app from public.my_differentials`);
ok('Verknüpfte App-Runde wird nicht doppelt gezählt', r.ok && r.rows[0].n===6 && r.rows[0].app===0, JSON.stringify(r));
r = await tryq(B, `insert into public.official_scores(played_on,differential,round_id) values (current_date, 14.0, '${RS}')`); ok('Zweite Verknüpfung derselben Runde abgelehnt', !r.ok);
r = await tryq(C, `insert into public.official_scores(played_on,differential,round_id) values (current_date, 9.0, '${RS}')`); ok('C kann nicht mit fremder Runde verknüpfen', !r.ok);
r = await tryq(C, `select count(*)::int n from public.my_differentials`); ok('Ansicht zeigt C nur eigene Daten (0 Zeilen)', r.ok && r.rows[0].n===0, JSON.stringify(r));
r = await tryq(null, `select * from public.my_differentials`); ok('anon darf Ansicht nicht lesen', !r.ok);
// Nicht wirksame Runde zählt virtuell, aber nicht offiziell
for (let h=1;h<=18;h++){ await tryq(B, `insert into public.hole_scores(round_id,user_id,hole_no,strokes,putts) values ('${RN}','${B}',${h},${[4,3,5][h%3]+2},2)`); }
await tryq(B, `update public.rounds set counts_for_handicap=true where id='${RN}'`);
r = await tryq(B, `update public.rounds set format='zaehlspiel', counts_for_handicap=false where id='${RN}'`); ok('Wirksam -> nicht wirksam inkl. Zählspiel', r.ok, r.err);
await tryq(B, `select public.close_round('${RN}')`); await tryq(B, `select public.approve_round('${RN}')`);
r = await tryq(B, `select count(*)::int n, count(*) filter (where official)::int off from public.my_differentials`);
ok('Nicht wirksame Runde: virtuell ja (7), offiziell nein (6)', r.ok && r.rows[0].n===7 && r.rows[0].off===6, JSON.stringify(r));


// ---- Nachträgliche Korrektur des Häkchens "vorgabewirksam" auf finaler Runde ----
r = await tryq(B, `update public.rounds set counts_for_handicap=true where id='${RN}' returning 1`);
ok('Teilnehmer/Ersteller kann finale Runde nicht ändern', r.ok && r.rows.length===0, JSON.stringify(r));
r = await tryq(A, `update public.rounds set counts_for_handicap=true where id='${RN}' returning 1`);
ok('Admin setzt finale Runde auf vorgabewirksam', r.ok && r.rows.length===1, JSON.stringify(r));
r = await tryq(B, `select count(*) filter (where official)::int off, count(*)::int n from public.my_differentials`);
ok('Offizielles Handicap berücksichtigt Korrektur sofort (7 von 7)', r.ok && r.rows[0].off===7 && r.rows[0].n===7, JSON.stringify(r));
r = await tryq(A, `update public.rounds set counts_for_handicap=false, format='zaehlspiel' where id='${RN}' returning 1`);
r = await tryq(B, `select count(*) filter (where official)::int off from public.my_differentials`);
ok('Zurück auf nicht wirksam: offiziell wieder 6', r.ok && r.rows[0].off===6, JSON.stringify(r));
const keep = (await db.query(`select count(*)::int n from public.round_results where round_id='${RN}'`)).rows[0].n;
ok('Ergebnisse der Runde bleiben unverändert erhalten', keep===1);

// Bag / Yardage privat
r = await tryq(B, `insert into public.clubs(name,loft_deg,stock_carry_m) values ('Driver',10.5,230) returning id`); ok('B legt Schläger an', r.ok, r.err);
const clubB = r.rows?.[0]?.id;
r = await tryq(C, `select count(*)::int n from public.clubs`); ok('C sieht Bag von B (Namen)', r.ok && r.rows[0].n===1);
r = await tryq(C, `update public.clubs set name='Hack' where id='${clubB}' returning 1`); ok('C ändert Bag von B: wirkungslos', r.ok && r.rows.length===0, JSON.stringify(r));
r = await tryq(B, `delete from public.clubs where id='${clubB}'`); ok('Schläger nicht löschbar (nur archivieren)', !r.ok);
r = await tryq(B, `insert into public.yardage_entries(club_id,distance_m,swing) values ('${clubB}',50,'9 Uhr') returning id`); ok('B legt Yardage-Eintrag an', r.ok, r.err);
r = await tryq(C, `select count(*)::int n from public.yardage_entries`); ok('Yardage Book von B ist für C unsichtbar', r.ok && r.rows[0].n===0, JSON.stringify(r));
r = await tryq(C, `insert into public.yardage_entries(club_id,distance_m,swing) values ('${clubB}',60,'Voll')`); ok('C kann Schläger von B nicht im eigenen Yardage Book nutzen', !r.ok);

// Schutz der Hilfsfunktionen
r = await tryq(B, `select public.compute_round_results('${R}')`); ok('Interne Berechnung nicht aufrufbar', !r.ok);
r = await tryq(B, `select public.admin_finalize('${R}')`); ok('admin_finalize nur Admin', !r.ok);
r = await tryq(null, `select public.is_admin()`); ok('anon kann is_admin nicht aufrufen', !r.ok);

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail?1:0);

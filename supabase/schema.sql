-- shotwise: Datenmodell v1 (ENTWURF zur Prüfung, noch nicht ausführen)
--
-- Regeln in Kurzform
--   Zugang        nur per Einladung (Registrierung in Supabase gesperrt)
--   Admin         profiles.is_admin = true (nur per SQL setzbar). Pflegt Plätze, darf alles ändern und löschen.
--   Plätze        alle Eingeladenen lesen, nur Admin schreibt
--   Runden        Statuswechsel NUR über Funktionen (create_round, close_round, reopen_round, approve_round)
--   Offene Runde  alle Teilnehmer erfassen und ändern die Scores aller Teilnehmer
--   Final         gesperrt. Entsteht automatisch, wenn alle Teilnehmer freigegeben haben. Ergebnisse berechnet die Datenbank.
--   Sichtbarkeit  offen/geschlossen: Teilnehmer + Admin. Final: alle Eingeladenen.
--   Bag           Name, Loft, Stock Meters für alle Eingeladenen lesbar (Mitspieler wählen den Schläger beim Mit-Erfassen)
--   Yardage Book  privat, nur der Besitzer
--   Handicap      nicht vorgabewirksam = immer Zählspiel. golf.de-Scoring-Record und Index-Meldungen: privat je Nutzer.
--                 Virtuell = alle Differentials (App + golf.de), offiziell = nur wirksame. Best 8 aus 20 rechnet die App.

------------------------------------------------------------
-- 1. Profile (idempotent: läuft auch, wenn setup.sql schon gelaufen ist)
------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  is_admin     boolean not null default false,
  created_at   timestamptz not null default now()
);
alter table public.profiles add column if not exists is_admin boolean not null default false;

alter table public.profiles enable row level security;
revoke all on public.profiles from anon;
revoke all on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;   -- is_admin bleibt für Nutzer gesperrt

drop policy if exists "Profile lesen (alle Eingeladenen)" on public.profiles;
create policy "Profile lesen (alle Eingeladenen)"
  on public.profiles for select to authenticated using (true);

drop policy if exists "eigenes Profil ändern" on public.profiles;
create policy "eigenes Profil ändern"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, 'Spieler ' || left(new.id::text, 4));
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

insert into public.profiles (id, display_name)
select id, 'Spieler ' || left(id::text, 4) from auth.users
on conflict (id) do nothing;

------------------------------------------------------------
-- 2. Plätze (nur Admin schreibt)
------------------------------------------------------------
create table public.courses (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);

create table public.course_tees (
  id            uuid primary key default gen_random_uuid(),
  course_id     uuid not null references public.courses (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 40),
  course_rating numeric(4,1) not null check (course_rating between 50 and 90),
  slope         smallint not null check (slope between 55 and 155),
  unique (course_id, name)
);

create table public.course_holes (
  course_id    uuid not null references public.courses (id) on delete cascade,
  hole_no      smallint not null check (hole_no between 1 and 18),
  par          smallint not null check (par between 3 and 6),
  stroke_index smallint not null check (stroke_index between 1 and 18),
  note         text check (char_length(note) <= 500),
  primary key (course_id, hole_no),
  unique (course_id, stroke_index) deferrable initially deferred
);

-- Entfernung je Loch und Tee (Meter)
create table public.course_hole_tees (
  tee_id     uuid not null references public.course_tees (id) on delete cascade,
  hole_no    smallint not null check (hole_no between 1 and 18),
  distance_m smallint not null check (distance_m between 30 and 700),
  primary key (tee_id, hole_no)
);

------------------------------------------------------------
-- 3. Bag und Yardage Book
------------------------------------------------------------
create table public.clubs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 30),
  loft_deg      numeric(4,1) check (loft_deg between 5 and 70),
  stock_carry_m smallint check (stock_carry_m between 10 and 400),
  stock_total_m smallint check (stock_total_m between 10 and 450),
  sort          smallint not null default 0,
  archived      boolean not null default false,   -- archivieren statt löschen, sonst brechen alte Runden
  created_at    timestamptz not null default now(),
  unique (user_id, name)
);

create table public.yardage_entries (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  club_id    uuid references public.clubs (id) on delete cascade,
  distance_m smallint not null check (distance_m between 1 and 400),
  swing      text not null check (char_length(swing) between 1 and 30),   -- z. B. '9 Uhr', 'Voll', '3/4'
  note       text check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create index yardage_entries_user_dist on public.yardage_entries (user_id, distance_m);

------------------------------------------------------------
-- 4. Runden
------------------------------------------------------------
create table public.rounds (
  id                  uuid primary key default gen_random_uuid(),
  created_by          uuid not null references public.profiles (id) on delete restrict,
  course_id           uuid references public.courses (id) on delete set null,
  course_name         text not null,
  holes               jsonb not null,   -- Kopie der Scorekarte: [{hole, par, si, note}]
  played_on           date not null,
  format              text not null check (format in ('zaehlspiel', 'stableford')),
  counts_for_handicap boolean not null default true,   -- vorgabewirksam
  status              text not null default 'open' check (status in ('open', 'closed', 'final')),
  note                text check (char_length(note) <= 500),
  created_at          timestamptz not null default now(),
  closed_at           timestamptz,
  finalized_at        timestamptz,
  check (counts_for_handicap or format = 'zaehlspiel')   -- nicht vorgabewirksam = immer Zählspiel
);
create index rounds_status_date on public.rounds (status, played_on desc);

create table public.round_players (
  round_id      uuid not null references public.rounds (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  tee_name      text not null,
  course_rating numeric(4,1) not null,
  slope         smallint not null,
  distances     jsonb not null default '[]',   -- Kopie: Meter je Loch
  hcp_index     numeric(4,1) not null check (hcp_index between -10 and 54),
  playing_hcp   smallint not null,
  added_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  approved_at   timestamptz,
  primary key (round_id, user_id)
);
create index round_players_user on public.round_players (user_id);

create table public.hole_scores (
  round_id    uuid not null,
  user_id     uuid not null,
  hole_no     smallint not null check (hole_no between 1 and 18),
  strokes     smallint not null check (strokes between 1 and 20),
  putts       smallint not null default 2 check (putts between 0 and 5),
  penalties   smallint not null default 0 check (penalties between 0 and 5),
  lost_balls  smallint not null default 0 check (lost_balls between 0 and 5),
  tee_club_id uuid references public.clubs (id) on delete set null,
  fir         text check (fir in ('hit', 'left', 'right', 'short', 'long')),       -- nur Par 4/5
  gir_hit     boolean not null default false,                                       -- wird berechnet
  gir_miss    text check (gir_miss in ('left', 'right', 'short', 'long')),         -- nur bei verfehltem GIR
  up_down     boolean,                                                              -- nur bei verfehltem GIR
  note        text check (char_length(note) <= 300),
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now(),
  primary key (round_id, user_id, hole_no),
  foreign key (round_id, user_id) references public.round_players (round_id, user_id) on delete cascade,
  check (strokes >= putts + penalties + 1)
);

create table public.round_results (
  round_id     uuid not null,
  user_id      uuid not null,
  gross        smallint not null,
  stableford   smallint not null,
  ags          smallint not null,      -- bereinigtes Brutto (Netto-Doppelbogey-Obergrenze)
  differential numeric(4,1) not null,  -- (113 / Slope) x (AGS - Course Rating), ohne PCC
  computed_at  timestamptz not null default now(),
  primary key (round_id, user_id),
  foreign key (round_id, user_id) references public.round_players (round_id, user_id) on delete cascade
);
create index round_results_user on public.round_results (user_id);

-- Offizielle Daten von golf.de (Scoring Record), per Hand erfasst. Privat je Nutzer.
create table public.official_scores (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  played_on    date not null,
  differential numeric(4,1) not null check (differential between -10 and 60),   -- Wert wie auf golf.de (inkl. PCC)
  round_id     uuid references public.rounds (id) on delete set null,            -- optional: gleiche Runde in der App
  course_name  text check (char_length(course_name) <= 80),
  gross        smallint check (gross between 18 and 200),
  stableford   smallint check (stableford between 0 and 80),
  note         text check (char_length(note) <= 200),
  created_at   timestamptz not null default now()
);
create unique index official_scores_round_uq on public.official_scores (user_id, round_id) where round_id is not null;
create index official_scores_user_date on public.official_scores (user_id, played_on desc);

-- Aktueller offizieller Handicap-Index laut golf.de, mit Datum (Verlauf bleibt erhalten)
create table public.official_index_reports (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  reported_on date not null,
  hcp_index   numeric(4,1) not null check (hcp_index between -10 and 54),
  created_at  timestamptz not null default now(),
  unique (user_id, reported_on)
);

-- Eigene Differentials aus App und golf.de in einer Liste (die App bildet daraus Best 8 aus 20)
--   official = true  -> zählt für das offizielle Handicap
--   alle Zeilen      -> zählen für das virtuelle Handicap
-- Eine App-Runde, die mit einem golf.de-Eintrag verknüpft ist, erscheint nur einmal (mit dem golf.de-Wert).
create or replace view public.my_differentials with (security_invoker = true) as
select rr.user_id, r.played_on, rr.differential, 'app'::text as source,
       r.counts_for_handicap as official, r.id as round_id, r.created_at
from public.round_results rr
join public.rounds r on r.id = rr.round_id
where rr.user_id = (select auth.uid())
  and not exists (select 1 from public.official_scores os
                  where os.round_id = rr.round_id and os.user_id = rr.user_id)
union all
select os.user_id, os.played_on, os.differential, 'golfde'::text, true, os.round_id, os.created_at
from public.official_scores os
where os.user_id = (select auth.uid());

------------------------------------------------------------
-- 5. Hilfsfunktionen (für die Regeln)
------------------------------------------------------------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = (select auth.uid())), false)
$$;

create or replace function public.is_participant(p_round uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.round_players rp
                 where rp.round_id = p_round and rp.user_id = (select auth.uid()))
$$;

create or replace function public.round_status(p_round uuid)
returns text language sql stable security definer set search_path = '' as $$
  select r.status from public.rounds r where r.id = p_round
$$;

create or replace function public.round_visible(p_round uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() or public.is_participant(p_round) or public.round_status(p_round) = 'final'
$$;

-- Vorgabeschläge auf einem Loch (Plus-Vorgaben geben Schläge zurück)
create or replace function public.strokes_received(ph int, si int)
returns int language sql immutable set search_path = '' as $$
  select case
    when ph >= 0 then ph / 18 + (case when si <= ph % 18 then 1 else 0 end)
    else -((-ph) / 18 + (case when si > 18 - ((-ph) % 18) then 1 else 0 end))
  end
$$;

------------------------------------------------------------
-- 6. Berechnung der Ergebnisse (nur intern)
------------------------------------------------------------
create or replace function public.compute_round_results(p_round uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.round_results where round_id = p_round;

  insert into public.round_results (round_id, user_id, gross, stableford, ags, differential)
  with per_hole as (
    select rp.round_id, rp.user_id, rp.slope, rp.course_rating,
           hs.strokes,
           (h.x->>'par')::int as par,
           public.strokes_received(rp.playing_hcp, (h.x->>'si')::int) as sr
    from public.round_players rp
    join public.rounds r on r.id = rp.round_id
    join public.hole_scores hs on hs.round_id = rp.round_id and hs.user_id = rp.user_id
    join lateral (
      select x from jsonb_array_elements(r.holes) x where (x->>'hole')::int = hs.hole_no
    ) h on true
    where rp.round_id = p_round
  ), agg as (
    select round_id, user_id, slope, course_rating,
           count(*) as n,
           sum(strokes) as gross,
           sum(greatest(0, 2 + par + sr - strokes)) as pts,
           sum(least(strokes, par + 2 + sr)) as ags
    from per_hole
    group by round_id, user_id, slope, course_rating
  )
  select round_id, user_id, gross, pts, ags,
         round(113.0 / slope * (ags - course_rating), 1)
  from agg
  where n = 18;
end;
$$;

create or replace function public.finalize_round_internal(p_round uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.rounds set status = 'final', finalized_at = now() where id = p_round;
  perform public.compute_round_results(p_round);
end;
$$;

------------------------------------------------------------
-- 7. Trigger auf hole_scores
------------------------------------------------------------
create or replace function public.hole_scores_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_par int; v_club_owner uuid;
begin
  select (x->>'par')::int into v_par
  from public.rounds r, jsonb_array_elements(r.holes) x
  where r.id = new.round_id and (x->>'hole')::int = new.hole_no;
  if v_par is null then
    raise exception 'Loch % gehört nicht zu dieser Runde', new.hole_no;
  end if;

  -- GIR: Grün mit höchstens Par minus 2 Schlägen erreicht (Strafschläge zählen mit)
  new.gir_hit := (new.strokes - new.putts) <= (v_par - 2);
  if new.gir_hit then
    new.gir_miss := null;
    new.up_down := null;
  end if;
  if v_par = 3 then
    new.fir := null;
  end if;

  if new.tee_club_id is not null then
    select user_id into v_club_owner from public.clubs where id = new.tee_club_id;
    if v_club_owner is distinct from new.user_id then
      raise exception 'Schläger gehört nicht zum Spieler';
    end if;
  end if;

  new.updated_by := (select auth.uid());
  new.updated_at := now();
  return new;
end;
$$;

create trigger hole_scores_before_write
  before insert or update on public.hole_scores
  for each row execute function public.hole_scores_before_write();

create or replace function public.hole_scores_after_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_round uuid := coalesce(new.round_id, old.round_id);
begin
  if public.round_status(v_round) = 'final' then
    perform public.compute_round_results(v_round);
  end if;
  return null;
end;
$$;

create trigger hole_scores_after_write
  after insert or update or delete on public.hole_scores
  for each row execute function public.hole_scores_after_write();

------------------------------------------------------------
-- 8. Funktionen für Statuswechsel und Teilnehmer (von der App aufrufbar)
------------------------------------------------------------
create or replace function public.add_round_player(p_round uuid, p_user uuid, p_tee uuid, p_index numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  r public.rounds%rowtype;
  t public.course_tees%rowtype;
  v_par int; v_ph int; v_dist jsonb; v_n int;
begin
  if v_uid is null then raise exception 'Nicht angemeldet'; end if;
  if p_index is null then raise exception 'HCP-Index fehlt'; end if;
  select * into r from public.rounds where id = p_round;
  if not found then raise exception 'Runde nicht gefunden'; end if;
  if r.status <> 'open' and not public.is_admin() then raise exception 'Runde ist nicht offen'; end if;
  if not (public.is_admin() or r.created_by = v_uid or (p_user = v_uid and public.is_participant(p_round))) then
    raise exception 'Keine Berechtigung';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'Nutzer unbekannt'; end if;
  select * into t from public.course_tees where id = p_tee and course_id = r.course_id;
  if not found then raise exception 'Tee gehört nicht zum Platz'; end if;
  select count(*) into v_n from public.round_players where round_id = p_round and user_id <> p_user;
  if v_n >= 5 then raise exception 'Maximal 6 Spieler pro Runde'; end if;

  select sum((x->>'par')::int) into v_par from jsonb_array_elements(r.holes) x;
  v_ph := round(p_index * t.slope / 113.0 + (t.course_rating - v_par));
  select coalesce(jsonb_agg(distance_m order by hole_no), '[]'::jsonb) into v_dist
    from public.course_hole_tees where tee_id = p_tee;

  insert into public.round_players
    (round_id, user_id, tee_name, course_rating, slope, distances, hcp_index, playing_hcp, added_by)
  values
    (p_round, p_user, t.name, t.course_rating, t.slope, v_dist, p_index, v_ph, v_uid)
  on conflict (round_id, user_id) do update set
    tee_name = excluded.tee_name, course_rating = excluded.course_rating, slope = excluded.slope,
    distances = excluded.distances, hcp_index = excluded.hcp_index, playing_hcp = excluded.playing_hcp,
    approved_at = null;
end;
$$;

create or replace function public.create_round(
  p_course uuid, p_played_on date, p_format text, p_counts boolean, p_tee uuid, p_index numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_round uuid; v_holes jsonb; v_name text;
begin
  if v_uid is null then raise exception 'Nicht angemeldet'; end if;
  select name into v_name from public.courses where id = p_course;
  if v_name is null then raise exception 'Platz nicht gefunden'; end if;
  select jsonb_agg(jsonb_build_object('hole', hole_no, 'par', par, 'si', stroke_index, 'note', note) order by hole_no)
    into v_holes from public.course_holes where course_id = p_course;
  if v_holes is null or jsonb_array_length(v_holes) <> 18 then
    raise exception 'Der Platz hat keine vollständige Scorekarte (18 Löcher)';
  end if;
  insert into public.rounds (created_by, course_id, course_name, holes, played_on, format, counts_for_handicap)
  values (v_uid, p_course, v_name, v_holes, p_played_on,
          case when coalesce(p_counts, true) then p_format else 'zaehlspiel' end,   -- nicht wirksam: immer Zählspiel
          coalesce(p_counts, true))
  returning id into v_round;
  perform public.add_round_player(v_round, v_uid, p_tee, p_index);
  return v_round;
end;
$$;

create or replace function public.remove_round_player(p_round uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); r public.rounds%rowtype;
begin
  select * into r from public.rounds where id = p_round;
  if not found then raise exception 'Runde nicht gefunden'; end if;
  if r.status <> 'open' and not public.is_admin() then raise exception 'Runde ist nicht offen'; end if;
  if not (public.is_admin() or r.created_by = v_uid or p_user = v_uid) then raise exception 'Keine Berechtigung'; end if;
  if p_user = r.created_by and not public.is_admin() then raise exception 'Der Ersteller kann nicht entfernt werden'; end if;
  delete from public.round_players where round_id = p_round and user_id = p_user;
end;
$$;

create or replace function public.close_round(p_round uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); r public.rounds%rowtype;
begin
  select * into r from public.rounds where id = p_round for update;
  if not found then raise exception 'Runde nicht gefunden'; end if;
  if not (public.is_admin() or r.created_by = v_uid) then raise exception 'Nur der Ersteller schließt die Runde'; end if;
  if r.status <> 'open' then raise exception 'Runde ist nicht offen'; end if;
  if exists (
    select 1 from public.round_players rp
    where rp.round_id = p_round
      and (select count(*) from public.hole_scores hs where hs.round_id = rp.round_id and hs.user_id = rp.user_id) <> 18
  ) then
    raise exception 'Nicht alle Löcher aller Teilnehmer sind erfasst';
  end if;
  update public.rounds set status = 'closed', closed_at = now() where id = p_round;
  update public.round_players set approved_at = null where round_id = p_round;
end;
$$;

create or replace function public.reopen_round(p_round uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); r public.rounds%rowtype;
begin
  select * into r from public.rounds where id = p_round for update;
  if not found then raise exception 'Runde nicht gefunden'; end if;
  if not (public.is_admin() or r.created_by = v_uid) then raise exception 'Nur der Ersteller öffnet die Runde wieder'; end if;
  if r.status <> 'closed' then raise exception 'Nur geschlossene Runden lassen sich wieder öffnen'; end if;
  update public.rounds set status = 'open', closed_at = null where id = p_round;
  update public.round_players set approved_at = null where round_id = p_round;
end;
$$;

create or replace function public.approve_round(p_round uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); r public.rounds%rowtype;
begin
  select * into r from public.rounds where id = p_round for update;
  if not found then raise exception 'Runde nicht gefunden'; end if;
  if r.status <> 'closed' then raise exception 'Die Runde ist nicht zur Freigabe geschlossen'; end if;
  update public.round_players set approved_at = now() where round_id = p_round and user_id = v_uid;
  if not found then raise exception 'Du bist kein Teilnehmer dieser Runde'; end if;
  if not exists (select 1 from public.round_players where round_id = p_round and approved_at is null) then
    perform public.finalize_round_internal(p_round);
  end if;
end;
$$;

-- Admin: Runde final setzen (z. B. wenn jemand nie freigibt) oder Ergebnisse neu berechnen
create or replace function public.admin_finalize(p_round uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Nur Admin'; end if;
  if not exists (select 1 from public.rounds where id = p_round) then raise exception 'Runde nicht gefunden'; end if;
  perform public.finalize_round_internal(p_round);
end;
$$;

------------------------------------------------------------
-- 9. Rechte auf Funktionen
------------------------------------------------------------
revoke execute on function
  public.is_admin(), public.is_participant(uuid), public.round_status(uuid), public.round_visible(uuid),
  public.strokes_received(int, int), public.compute_round_results(uuid), public.finalize_round_internal(uuid),
  public.hole_scores_before_write(), public.hole_scores_after_write(),
  public.add_round_player(uuid, uuid, uuid, numeric),
  public.create_round(uuid, date, text, boolean, uuid, numeric),
  public.remove_round_player(uuid, uuid), public.close_round(uuid), public.reopen_round(uuid),
  public.approve_round(uuid), public.admin_finalize(uuid)
  from public, anon, authenticated;

-- Nur diese darf die App (eingeloggt) aufrufen
grant execute on function
  public.is_admin(), public.is_participant(uuid), public.round_status(uuid), public.round_visible(uuid),
  public.strokes_received(int, int),
  public.add_round_player(uuid, uuid, uuid, numeric),
  public.create_round(uuid, date, text, boolean, uuid, numeric),
  public.remove_round_player(uuid, uuid), public.close_round(uuid), public.reopen_round(uuid),
  public.approve_round(uuid), public.admin_finalize(uuid)
  to authenticated;

------------------------------------------------------------
-- 10. Row Level Security
------------------------------------------------------------
alter table public.courses          enable row level security;
alter table public.course_tees      enable row level security;
alter table public.course_holes     enable row level security;
alter table public.course_hole_tees enable row level security;
alter table public.clubs            enable row level security;
alter table public.yardage_entries  enable row level security;
alter table public.rounds           enable row level security;
alter table public.round_players    enable row level security;
alter table public.hole_scores      enable row level security;
alter table public.round_results    enable row level security;
alter table public.official_scores  enable row level security;
alter table public.official_index_reports enable row level security;

revoke all on public.courses, public.course_tees, public.course_holes, public.course_hole_tees,
  public.clubs, public.yardage_entries, public.rounds, public.round_players,
  public.hole_scores, public.round_results, public.official_scores,
  public.official_index_reports, public.my_differentials from anon, authenticated;

-- Plätze: alle lesen, Admin schreibt
grant select, insert, update, delete on public.courses, public.course_tees,
  public.course_holes, public.course_hole_tees to authenticated;

create policy "Plätze lesen"            on public.courses          for select to authenticated using (true);
create policy "Plätze Admin schreibt"   on public.courses          for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Tees lesen"              on public.course_tees      for select to authenticated using (true);
create policy "Tees Admin schreibt"     on public.course_tees      for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Löcher lesen"            on public.course_holes     for select to authenticated using (true);
create policy "Löcher Admin schreibt"   on public.course_holes     for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Distanzen lesen"         on public.course_hole_tees for select to authenticated using (true);
create policy "Distanzen Admin schreibt" on public.course_hole_tees for all   to authenticated using (public.is_admin()) with check (public.is_admin());

-- Bag: alle lesen, nur Besitzer schreibt (kein Löschen, nur archivieren)
grant select, insert, update on public.clubs to authenticated;
create policy "Bag lesen"        on public.clubs for select to authenticated using (true);
create policy "Bag anlegen"      on public.clubs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Bag ändern"       on public.clubs for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Yardage Book: nur Besitzer
grant select, insert, update, delete on public.yardage_entries to authenticated;
create policy "Yardage eigene lesen" on public.yardage_entries for select to authenticated using ((select auth.uid()) = user_id);
create policy "Yardage eigene anlegen" on public.yardage_entries for insert to authenticated
  with check ((select auth.uid()) = user_id
    and (club_id is null or exists (select 1 from public.clubs c where c.id = club_id and c.user_id = (select auth.uid()))));
create policy "Yardage eigene ändern" on public.yardage_entries for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id
    and (club_id is null or exists (select 1 from public.clubs c where c.id = club_id and c.user_id = (select auth.uid()))));
create policy "Yardage eigene löschen" on public.yardage_entries for delete to authenticated using ((select auth.uid()) = user_id);

-- Runden: Anlegen nur per Funktion. Ändern: Stammdaten, solange offen (Ersteller) oder Admin
grant select, delete on public.rounds to authenticated;
grant update (played_on, format, counts_for_handicap, note) on public.rounds to authenticated;
create policy "Runden lesen" on public.rounds for select to authenticated using (public.round_visible(id));
create policy "Runden ändern" on public.rounds for update to authenticated
  using (public.is_admin() or (created_by = (select auth.uid()) and status = 'open'))
  with check (public.is_admin() or (created_by = (select auth.uid()) and status = 'open'));
create policy "Runden löschen" on public.rounds for delete to authenticated
  using (public.is_admin() or (created_by = (select auth.uid()) and status = 'open'));

-- Teilnehmer: lesen wie Runden. Ändern nur per Funktion.
grant select on public.round_players to authenticated;
create policy "Teilnehmer lesen" on public.round_players for select to authenticated using (public.round_visible(round_id));

-- Scores: lesen wie Runden. Schreiben: alle Teilnehmer, solange offen. Admin immer.
grant select, insert, update, delete on public.hole_scores to authenticated;
create policy "Scores lesen" on public.hole_scores for select to authenticated using (public.round_visible(round_id));
create policy "Scores anlegen" on public.hole_scores for insert to authenticated
  with check (public.is_admin() or (public.is_participant(round_id) and public.round_status(round_id) = 'open'));
create policy "Scores ändern" on public.hole_scores for update to authenticated
  using (public.is_admin() or (public.is_participant(round_id) and public.round_status(round_id) = 'open'))
  with check (public.is_admin() or (public.is_participant(round_id) and public.round_status(round_id) = 'open'));
create policy "Scores löschen" on public.hole_scores for delete to authenticated
  using (public.is_admin() or (public.is_participant(round_id) and public.round_status(round_id) = 'open'));

-- Ergebnisse: nur lesen, nur finale Runden (Admin alles). Schreiben nur die Datenbank.
grant select on public.round_results to authenticated;
create policy "Ergebnisse lesen" on public.round_results for select to authenticated
  using (public.round_status(round_id) = 'final' or public.is_admin());

-- golf.de-Daten: privat, nur der Besitzer. Verknüpfung nur mit Runden, an denen man selbst teilnimmt.
grant select, insert, update, delete on public.official_scores to authenticated;
create policy "golf.de-Scores lesen" on public.official_scores for select to authenticated using ((select auth.uid()) = user_id);
create policy "golf.de-Scores anlegen" on public.official_scores for insert to authenticated
  with check ((select auth.uid()) = user_id and (round_id is null or public.is_participant(round_id)));
create policy "golf.de-Scores ändern" on public.official_scores for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and (round_id is null or public.is_participant(round_id)));
create policy "golf.de-Scores löschen" on public.official_scores for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.official_index_reports to authenticated;
create policy "Index-Meldungen lesen"   on public.official_index_reports for select to authenticated using ((select auth.uid()) = user_id);
create policy "Index-Meldungen anlegen" on public.official_index_reports for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Index-Meldungen ändern"  on public.official_index_reports for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Index-Meldungen löschen" on public.official_index_reports for delete to authenticated using ((select auth.uid()) = user_id);

grant select on public.my_differentials to authenticated;

------------------------------------------------------------
-- 11. Dich zum Admin machen (E-Mail anpassen, danach einmal ausführen)
------------------------------------------------------------
-- update public.profiles set is_admin = true
-- where id = (select id from auth.users where email = 'DEINE@EMAIL.DE');

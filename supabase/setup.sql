-- shotwise, Schritt 1: Verbindungstest mit gemeinsamer Gruppe.
-- Im Supabase SQL Editor ausführen. Die Testtabelle wird später gelöscht.
-- Modell: Zugang nur per Einladung. Jeder Eingeladene LIEST alles, SCHREIBT und LÖSCHT nur Eigenes.

------------------------------------------------------------
-- 1. Profile (Anzeigename je Person)
------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  created_at   timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on public.profiles from anon;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

create policy "Profile lesen (alle Eingeladenen)"
  on public.profiles for select to authenticated
  using (true);

create policy "eigenes Profil ändern"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Beim Einladen/Anlegen eines Accounts automatisch ein Profil erzeugen.
-- Vorläufiger Name ohne E-Mail-Bestandteile; jeder ändert ihn in der App selbst.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, 'Spieler ' || left(new.id::text, 4));
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Profile für bereits bestehende Accounts (z. B. deinen eigenen) nachtragen.
insert into public.profiles (id, display_name)
select id, 'Spieler ' || left(id::text, 4) from auth.users
on conflict (id) do nothing;

------------------------------------------------------------
-- 2. Testtabelle
------------------------------------------------------------
create table public.connection_test (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  note       text not null check (char_length(note) between 1 and 200),
  created_at timestamptz not null default now()
);

alter table public.connection_test enable row level security;
revoke all on public.connection_test from anon;
grant select, insert, delete on public.connection_test to authenticated;

create policy "alle Eingeladenen lesen"
  on public.connection_test for select to authenticated
  using (true);

create policy "nur eigene Zeilen anlegen"
  on public.connection_test for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "nur eigene Zeilen löschen"
  on public.connection_test for delete to authenticated
  using ((select auth.uid()) = user_id);

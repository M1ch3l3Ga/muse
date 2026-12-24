-- M1: account solo su invito, profili e foto.

-- Persone ---------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_.]{3,24}$'),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 40),
  bio text not null default '' check (char_length(bio) <= 120),
  avatar_path text check (avatar_path like id::text || '/%'),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.app_invites (
  id uuid primary key default gen_random_uuid(),
  -- Solo l'impronta: chi legge il database non può ricostruire il link.
  code_hash bytea not null unique,
  created_by uuid references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  -- Vero solo per il primo invito, creato dal pannello di Supabase.
  makes_admin boolean not null default false
);

-- Funzioni --------------------------------------------------------------

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and is_admin)
$$;

create function public.hash_code(code text) returns bytea
language sql immutable set search_path = '' as $$
  select sha256(convert_to(code, 'UTF8'))
$$;

/** Dice alla pagina di iscrizione se può procedere. Senza un codice valido non rivela nulla. */
create function public.check_invite(code text, wanted_username text default null) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not exists (
      select 1 from public.app_invites
      where code_hash = public.hash_code(code) and used_at is null and expires_at > now()
    ) then 'invalid'
    when exists (select 1 from public.profiles where username = wanted_username) then 'username_taken'
    else 'ok'
  end
$$;

/** Crea un invito monouso e restituisce il codice, che non sarà più leggibile. */
create function public.create_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare
  code text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  -- Due inviti creati insieme non devono superare il limite.
  perform pg_advisory_xact_lock(hashtext('muse.invites'));
  if (select count(*) from public.profiles)
     + (select count(*) from public.app_invites where used_at is null and expires_at > now()) >= 6 then
    raise exception 'members_limit';
  end if;
  insert into public.app_invites (code_hash, created_by) values (public.hash_code(code), auth.uid());
  return code;
end
$$;

/** Ogni nuovo account consuma un invito. Se non è valido, l'account non viene creato. */
create function public.register_with_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  invite public.app_invites;
begin
  update public.app_invites set used_at = now()
  where code_hash = public.hash_code(new.raw_user_meta_data ->> 'invite')
    and used_at is null and expires_at > now()
  returning * into invite;
  if invite.id is null then
    raise exception 'invalid_invite';
  end if;
  insert into public.profiles (id, username, name, is_admin)
  values (new.id, new.raw_user_meta_data ->> 'username', new.raw_user_meta_data ->> 'name', invite.makes_admin);
  return new;
end
$$;

create trigger register_with_invite after insert on auth.users
for each row execute function public.register_with_invite();

-- Permessi: si parte da zero e si concede solo il necessario ------------

revoke all on public.profiles, public.app_invites from public, anon, authenticated;
revoke all on function public.is_admin(), public.hash_code(text), public.check_invite(text, text),
  public.create_invite(), public.register_with_invite() from public, anon, authenticated;

grant select, update (username, name, bio, avatar_path) on public.profiles to authenticated;
grant select (id, created_at, expires_at, used_at), delete on public.app_invites to authenticated;
grant execute on function public.is_admin(), public.create_invite() to authenticated;
grant execute on function public.check_invite(text, text) to anon, authenticated;

alter table public.profiles enable row level security;
alter table public.app_invites enable row level security;

-- In M2 si aggiungono gli amici e i membri dei gruppi.
create policy "vede il proprio profilo, l'amministratrice tutti" on public.profiles
  for select to authenticated using (id = (select auth.uid()) or (select public.is_admin()));
create policy "modifica solo il proprio profilo" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "l'amministratrice vede gli inviti" on public.app_invites
  for select to authenticated using ((select public.is_admin()));
create policy "l'amministratrice annulla gli inviti non usati" on public.app_invites
  for delete to authenticated using ((select public.is_admin()) and used_at is null);

-- Foto del profilo: archivio privato, una cartella per persona ----------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 524288, array['image/jpeg']);

create policy "vede la propria foto, l'amministratrice tutte" on storage.objects
  for select to authenticated using (
    bucket_id = 'avatars'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin()))
  );
create policy "carica solo nella propria cartella" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy "elimina solo dalla propria cartella" on storage.objects
  for delete to authenticated using (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text
  );

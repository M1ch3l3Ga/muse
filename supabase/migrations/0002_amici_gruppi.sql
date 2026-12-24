-- M2: amicizie, gruppi e un solo punto che decide chi vede che cosa.

-- Tra persone già invitate ci si può trovare: nome, username, foto e descrizione sono visibili a tutte.
drop policy "vede il proprio profilo, l'amministratrice tutti" on public.profiles;
create policy "chi è in MUSE vede i profili" on public.profiles for select to authenticated using (true);
drop policy "vede la propria foto, l'amministratrice tutte" on storage.objects;
create policy "chi è in MUSE vede le foto dei profili" on storage.objects
  for select to authenticated using (bucket_id = 'avatars');

-- Una sola riga per coppia, sempre nello stesso ordine.
create table public.friendships (
  a uuid not null references public.profiles on delete cascade,
  b uuid not null references public.profiles on delete cascade,
  requester uuid not null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (a, b),
  check (a < b),
  check (requester in (a, b))
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 40),
  description text not null default '' check (char_length(description) <= 120),
  photo_path text check (photo_path like id::text || '/%'),
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  role text not null default 'member' check (role in ('creator', 'admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create unique index one_creator on public.group_members (group_id) where role = 'creator';

create table public.group_invites (
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  invited_by uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- Ogni contenuto di MUSE ha qui la sua riga: chi lo possiede e chi può vederlo.
create table public.contents (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('song', 'recommendation')),
  owner uuid not null references public.profiles on delete cascade,
  visibility text not null check (visibility in ('private', 'friends', 'group', 'direct')),
  group_id uuid references public.groups on delete cascade,
  created_at timestamptz not null default now(),
  check ((visibility = 'group') = (group_id is not null))
);
create index contents_recent on public.contents (kind, created_at desc);

create table public.content_recipients (
  content_id uuid not null references public.contents on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  primary key (content_id, user_id)
);

create function public.are_friends(one uuid, other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships
    where a = least(one, other) and b = greatest(one, other) and accepted_at is not null
  )
$$;

-- Il ruolo di chi chiama; null se non fa parte del gruppo.
create function public.group_role(gid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select role from public.group_members where group_id = gid and user_id = auth.uid()
$$;

create function public.is_invited(gid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_invites where group_id = gid and user_id = auth.uid())
$$;

-- L'unica regola di visibilità. Nei gruppi conta solo farne parte adesso, anche per chi ha creato il contenuto.
create function public.can_view(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.contents c
    where c.id = cid and case c.visibility
      when 'group' then public.group_role(c.group_id) is not null
      when 'friends' then c.owner = auth.uid() or public.are_friends(c.owner, auth.uid())
      when 'direct' then c.owner = auth.uid() or exists (
        select 1 from public.content_recipients r where r.content_id = c.id and r.user_id = auth.uid())
      else c.owner = auth.uid()
    end
  )
$$;

create function public.is_owner(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.contents where id = cid and owner = auth.uid())
$$;

-- Chiede l'amicizia; se l'altra persona l'aveva già chiesta, la accetta.
create function public.request_friend(person uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null or person = me then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.friendships (a, b, requester) values (least(me, person), greatest(me, person), me)
  on conflict (a, b) do update set accepted_at = now()
    where friendships.accepted_at is null and friendships.requester <> me;
end
$$;

-- Accetta solo una richiesta che esiste ancora: se è stata ritirata non se ne crea una nuova.
create function public.accept_friend(person uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.friendships set accepted_at = now()
  where a = least(auth.uid(), person) and b = greatest(auth.uid(), person)
    and requester = person and accepted_at is null;
  if not found then
    raise exception 'request_gone';
  end if;
end
$$;

-- Rifiuta, ritira o toglie: in ogni caso la riga sparisce.
create function public.remove_friend(person uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.friendships where a = least(auth.uid(), person) and b = greatest(auth.uid(), person)
$$;

create function public.create_group(name text, description text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  gid uuid;
begin
  insert into public.groups (name, description) values (create_group.name, create_group.description) returning id into gid;
  insert into public.group_members (group_id, user_id, role) values (gid, auth.uid(), 'creator');
  return gid;
end
$$;

create function public.invite_to_group(gid uuid, person uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.group_role(gid) is null or public.group_role(gid) = 'member'
     or not public.are_friends(auth.uid(), person)
     or exists (select 1 from public.group_members m where m.group_id = gid and m.user_id = person) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.group_invites (group_id, user_id, invited_by) values (gid, person, auth.uid()) on conflict do nothing;
end
$$;

create function public.answer_group_invite(gid uuid, accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.group_invites where group_id = gid and user_id = auth.uid();
  if not found then
    raise exception 'request_gone';
  end if;
  if accept then
    insert into public.group_members (group_id, user_id) values (gid, auth.uid());
  end if;
end
$$;

-- Si esce da soli; chi ha creato il gruppo toglie chiunque, chi amministra solo i membri. Chi l'ha creato non esce: lo elimina.
create function public.remove_member(gid uuid, person uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mine text := public.group_role(gid);
  theirs text := (select m.role from public.group_members m where m.group_id = gid and m.user_id = person);
begin
  if mine is null or theirs is null or theirs = 'creator'
     or not (person = auth.uid() or mine = 'creator' or (mine = 'admin' and theirs = 'member')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from public.group_members m where m.group_id = gid and m.user_id = person;
end
$$;

create function public.set_group_admin(gid uuid, person uuid, is_admin boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.group_role(gid) is distinct from 'creator' or person = auth.uid() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.group_members m set role = case when set_group_admin.is_admin then 'admin' else 'member' end
  where m.group_id = gid and m.user_id = person;
end
$$;

-- Usata solo dalle altre funzioni: crea la riga di un contenuto dopo aver controllato i destinatari.
create function public.new_content(kind text, visibility text, in_group uuid, recipients uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  cid uuid;
begin
  if auth.uid() is null
     or (visibility = 'group' and public.group_role(in_group) is null)
     or (visibility = 'direct' and coalesce(cardinality(recipients), 0) = 0)
     or (visibility = 'direct' and exists (
       select 1 from unnest(recipients) p where p is null or not public.are_friends(auth.uid(), p))) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.contents (kind, owner, visibility, group_id)
  values (new_content.kind, auth.uid(), new_content.visibility, case when new_content.visibility = 'group' then in_group end)
  returning id into cid;
  if visibility = 'direct' then
    insert into public.content_recipients (content_id, user_id) select distinct cid, p from unnest(recipients) p;
  end if;
  return cid;
end
$$;

revoke all on public.friendships, public.groups, public.group_members, public.group_invites,
  public.contents, public.content_recipients from public, anon, authenticated;
revoke all on function public.are_friends(uuid, uuid), public.group_role(uuid), public.is_invited(uuid),
  public.can_view(uuid), public.is_owner(uuid), public.request_friend(uuid), public.accept_friend(uuid),
  public.remove_friend(uuid), public.create_group(text, text), public.invite_to_group(uuid, uuid),
  public.answer_group_invite(uuid, boolean), public.remove_member(uuid, uuid),
  public.set_group_admin(uuid, uuid, boolean), public.new_content(text, text, uuid, uuid[])
  from public, anon, authenticated;

grant select on public.friendships, public.group_members, public.content_recipients to authenticated;
grant select, delete, update (name, description, photo_path) on public.groups to authenticated;
grant select, delete on public.group_invites, public.contents to authenticated;
grant execute on function public.group_role(uuid), public.is_invited(uuid), public.can_view(uuid), public.is_owner(uuid),
  public.request_friend(uuid), public.accept_friend(uuid), public.remove_friend(uuid), public.create_group(text, text),
  public.invite_to_group(uuid, uuid), public.answer_group_invite(uuid, boolean), public.remove_member(uuid, uuid),
  public.set_group_admin(uuid, uuid, boolean) to authenticated;

alter table public.friendships enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_invites enable row level security;
alter table public.contents enable row level security;
alter table public.content_recipients enable row level security;

create policy "vede le proprie amicizie" on public.friendships
  for select to authenticated using ((select auth.uid()) in (a, b));

create policy "chi ne fa parte o è invitato vede il gruppo" on public.groups
  for select to authenticated using (public.group_role(id) is not null or public.is_invited(id));
create policy "chi amministra modifica il gruppo" on public.groups
  for update to authenticated using (public.group_role(id) in ('creator', 'admin'))
  with check (public.group_role(id) in ('creator', 'admin'));
create policy "chi l'ha creato elimina il gruppo" on public.groups
  for delete to authenticated using (public.group_role(id) = 'creator');

create policy "chi ne fa parte vede i membri" on public.group_members
  for select to authenticated using (public.group_role(group_id) is not null);

create policy "vede gli inviti ricevuti o del gruppo che amministra" on public.group_invites
  for select to authenticated using (user_id = (select auth.uid()) or public.group_role(group_id) in ('creator', 'admin'));
create policy "chi amministra ritira gli inviti" on public.group_invites
  for delete to authenticated using (public.group_role(group_id) in ('creator', 'admin'));

create policy "vede i contenuti propri e quelli permessi" on public.contents
  for select to authenticated using (owner = (select auth.uid()) or public.can_view(id));
create policy "elimina i propri contenuti" on public.contents
  for delete to authenticated using (owner = (select auth.uid()));

-- Chi riceve non vede gli altri destinatari.
create policy "vede i destinatari dei propri contenuti e se stesso" on public.content_recipients
  for select to authenticated using (user_id = (select auth.uid()) or public.is_owner(content_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('groups', 'groups', false, 524288, array['image/jpeg']);

-- "case" garantisce che la cartella venga letta come gruppo solo in questo archivio.
create policy "vede l'immagine dei propri gruppi" on storage.objects
  for select to authenticated using (
    case when bucket_id = 'groups' then public.group_role(((storage.foldername(name))[1])::uuid) is not null
      or public.is_invited(((storage.foldername(name))[1])::uuid) else false end);
create policy "chi amministra carica l'immagine del gruppo" on storage.objects
  for insert to authenticated with check (
    case when bucket_id = 'groups' then public.group_role(((storage.foldername(name))[1])::uuid) in ('creator', 'admin') else false end);
create policy "chi amministra elimina l'immagine del gruppo" on storage.objects
  for delete to authenticated using (
    case when bucket_id = 'groups' then public.group_role(((storage.foldername(name))[1])::uuid) in ('creator', 'admin') else false end);

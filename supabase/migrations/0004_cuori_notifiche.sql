-- M5: 💌, notifiche sul telefono e la base comune agli altri contenuti (destinatari, foto).

alter table public.contents drop constraint contents_kind_check;
alter table public.contents add constraint contents_kind_check
  check (kind in ('song', 'recommendation', 'heart', 'playlist', 'month', 'capsule', 'chain'));

-- La regola di visibilità vale per una persona qualsiasi: serve anche per decidere chi avvisare.
create function public.person_can_view(person uuid, cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.contents c
    where c.id = cid and case c.visibility
      when 'group' then exists (
        select 1 from public.group_members m where m.group_id = c.group_id and m.user_id = person)
      when 'friends' then c.owner = person or public.are_friends(c.owner, person)
      when 'direct' then c.owner = person or exists (
        select 1 from public.content_recipients r where r.content_id = c.id and r.user_id = person)
      else c.owner = person
    end
  )
$$;

create or replace function public.can_view(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.person_can_view(auth.uid(), cid)
$$;

-- Destinatari ------------------------------------------------------------

-- Usata solo dalle altre funzioni. Chi aveva già ricevuto il contenuto può restare anche se l'amicizia è finita.
create function public.check_audience(visibility text, in_group uuid, recipients uuid[], cid uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null
     or (visibility = 'group' and public.group_role(in_group) is null)
     or (visibility = 'direct' and coalesce(cardinality(recipients), 0) = 0)
     or (visibility = 'direct' and exists (
       select 1 from unnest(recipients) p where p is null or not (public.are_friends(auth.uid(), p)
         or exists (select 1 from public.content_recipients r where r.content_id = cid and r.user_id = p)))) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
end
$$;

create or replace function public.new_content(kind text, visibility text, in_group uuid, recipients uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  cid uuid;
begin
  perform public.check_audience(new_content.visibility, in_group, recipients);
  insert into public.contents (kind, owner, visibility, group_id)
  values (new_content.kind, auth.uid(), new_content.visibility, case when new_content.visibility = 'group' then in_group end)
  returning id into cid;
  if visibility = 'direct' then
    insert into public.content_recipients (content_id, user_id) select distinct cid, p from unnest(recipients) p;
  end if;
  return cid;
end
$$;

-- Usata solo dalle altre funzioni: controlla che sia di chi chiama, ne cambia i destinatari e la blocca fino alla fine.
create function public.change_content(cid uuid, kind text, visibility text, in_group uuid, recipients uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  target uuid := case when change_content.visibility = 'group' then in_group end;
begin
  perform 1 from public.contents c where c.id = cid and c.kind = change_content.kind and c.owner = auth.uid() for update;
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- Chi è uscito dal gruppo può ancora correggere il proprio contenuto senza cambiarne i destinatari.
  if not exists (select 1 from public.contents c where c.id = cid and c.visibility = 'group' and c.group_id = target) then
    perform public.check_audience(change_content.visibility, in_group, recipients, cid);
  end if;
  -- Ciò che era solo per sé e ora si condivide compare in Home come nuovo.
  update public.contents c set visibility = change_content.visibility, group_id = target,
    created_at = case when c.visibility = 'private' and change_content.visibility <> 'private' then now() else c.created_at end
  where c.id = cid;
  delete from public.content_recipients r
  where r.content_id = cid and (change_content.visibility <> 'direct' or r.user_id <> all (recipients));
  if change_content.visibility = 'direct' then
    insert into public.content_recipients (content_id, user_id) select distinct cid, p from unnest(recipients) p
    on conflict do nothing;
  end if;
end
$$;

-- Foto -------------------------------------------------------------------

-- Il file si carica prima, nella propria cartella; poi si lega al contenuto nella stessa operazione che lo salva.
create table public.photos (
  path text primary key,
  content_id uuid not null references public.contents on delete cascade,
  position smallint not null,
  unique (content_id, position)
);

create function public.set_photos(cid uuid, paths text[], most integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(cardinality(paths), 0) > most
     or exists (select 1 from unnest(paths) p where p is null or p not like auth.uid()::text || '/%') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from public.photos where content_id = cid;
  insert into public.photos (path, content_id, position)
  select p.path, cid, p.n from unnest(paths) with ordinality p (path, n);
end
$$;

-- Per ora ogni contenuto visibile si può aprire; con le capsule cambia solo questa funzione.
create function public.can_open(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_owner(cid) or public.can_view(cid)
$$;

create function public.can_see_photo(file text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select public.can_open(content_id) from public.photos where path = file),
    file like auth.uid()::text || '/%', false)
$$;

-- Elimina un proprio contenuto e restituisce i file da togliere, anche quando non si possono più leggere.
create function public.delete_content(cid uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  files text[] := array(select path from public.photos where content_id = cid);
begin
  delete from public.contents where id = cid and owner = auth.uid();
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return files;
end
$$;

-- 💌 ----------------------------------------------------------------------

create table public.hearts (
  content_id uuid primary key references public.contents on delete cascade,
  track_id text not null check (track_id ~ '^[A-Za-z0-9]{22}$'),
  reply_to uuid references public.hearts on delete set null
);

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('friend_request', 'friend_accepted', 'group_invite', 'group_joined', 'comment', 'recommendation', 'review',
    'heart', 'playlist_track', 'chain_link', 'capsule', 'capsule_opened'));
alter table public.notifications add column pushed_at timestamptz;

create function public.send_heart(track text, recipients uuid[], reply_to uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  cid uuid := public.new_content('heart', 'direct', null, recipients);
begin
  if send_heart.reply_to is not null and not exists (
    select 1 from public.hearts h join public.content_recipients r on r.content_id = h.content_id
    where h.content_id = send_heart.reply_to and r.user_id = auth.uid()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.hearts (content_id, track_id, reply_to) values (cid, track, send_heart.reply_to);
  insert into public.notifications (user_id, actor, kind, content_id)
  select r.user_id, auth.uid(), 'heart', cid from public.content_recipients r where r.content_id = cid;
  return cid;
end
$$;

-- Notifiche sul telefono -------------------------------------------------

-- Il server scriverà a questi indirizzi: si accettano solo i servizi dei browser.
create table public.push_subscriptions (
  endpoint text primary key check (char_length(endpoint) <= 1000 and endpoint ~
    '^https://(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/'),
  user_id uuid not null references public.profiles on delete cascade,
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  created_at timestamptz not null default now()
);

create table public.muted_topics (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  topic text not null check (topic in ('hearts', 'advice', 'comments', 'groups', 'capsules')),
  primary key (user_id, topic)
);

-- Un telefono avvisa solo chi lo sta usando: se cambia persona, l'iscrizione passa a lei.
create function public.save_push(endpoint text, p256dh text, auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (save_push.endpoint, auth.uid(), save_push.p256dh, save_push.auth)
  on conflict on constraint push_subscriptions_pkey do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end
$$;

create function public.remove_push(endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions s where s.endpoint = remove_push.endpoint and s.user_id = auth.uid()
$$;

-- Le amicizie si vedono solo nell'app: non hanno un argomento.
create function public.topic_of(kind text) returns text
language sql immutable set search_path = '' as $$
  select case
    when kind = 'heart' then 'hearts'
    when kind in ('recommendation', 'review') then 'advice'
    when kind = 'comment' then 'comments'
    when kind in ('group_invite', 'group_joined', 'playlist_track', 'chain_link') then 'groups'
    when kind in ('capsule', 'capsule_opened') then 'capsules'
  end
$$;

-- Il titolo di ciò di cui parla una notifica; playlist, catene e capsule si aggiungono con le loro tabelle.
create function public.content_title(cid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select null::text
$$;

-- Consegna una sola volta le notifiche in attesa. La chiama solo la funzione server "push".
create function public.claim_push()
returns table (kind text, actor uuid, actor_name text, content_id uuid, group_id uuid, title text, track_id text,
  endpoint text, p256dh text, auth text)
language sql security definer set search_path = '' as $$
  with claimed as (
    update public.notifications n set pushed_at = now()
    where n.pushed_at is null and n.read_at is null and n.created_at > now() - interval '1 hour'
    returning n.*
  )
  select n.kind, n.actor, p.name, n.content_id, n.group_id,
    coalesce((select g.name from public.groups g where g.id = n.group_id), public.content_title(n.content_id)),
    (select h.track_id from public.hearts h where h.content_id = n.content_id),
    s.endpoint, s.p256dh, s.auth
  from claimed n
  join public.profiles p on p.id = n.actor
  join public.push_subscriptions s on s.user_id = n.user_id
  where public.topic_of(n.kind) is not null and not exists (
    select 1 from public.muted_topics m where m.user_id = n.user_id and m.topic = public.topic_of(n.kind))
$$;

-- Permessi ---------------------------------------------------------------

revoke all on public.photos, public.hearts, public.push_subscriptions, public.muted_topics from public, anon, authenticated;
revoke all on function public.person_can_view(uuid, uuid), public.check_audience(text, uuid, uuid[], uuid),
  public.change_content(uuid, text, text, uuid, uuid[]), public.set_photos(uuid, text[], integer), public.can_open(uuid),
  public.can_see_photo(text), public.delete_content(uuid), public.send_heart(text, uuid[], uuid),
  public.save_push(text, text, text), public.remove_push(text), public.topic_of(text), public.content_title(uuid),
  public.claim_push() from public, anon, authenticated;

grant select on public.photos, public.hearts to authenticated;
grant select, delete, insert (topic) on public.muted_topics to authenticated;
grant select, delete on public.push_subscriptions to service_role;
grant execute on function public.can_open(uuid), public.can_see_photo(text), public.delete_content(uuid),
  public.send_heart(text, uuid[], uuid), public.save_push(text, text, text), public.remove_push(text) to authenticated;
grant execute on function public.claim_push() to service_role;

alter table public.photos enable row level security;
alter table public.hearts enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.muted_topics enable row level security;

create policy "vede le foto di ciò che può aprire" on public.photos
  for select to authenticated using (public.can_open(content_id));
create policy "vede 💌 mandati e ricevuti" on public.hearts
  for select to authenticated using (public.can_view(content_id));
create policy "sceglie solo i propri avvisi" on public.muted_topics
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 1048576, array['image/jpeg']);

create policy "vede le foto di ciò che può aprire" on storage.objects
  for select to authenticated using (case when bucket_id = 'photos' then public.can_see_photo(name) else false end);
create policy "carica foto solo nella propria cartella" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "elimina solo le proprie foto" on storage.objects
  for delete to authenticated using (
    bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

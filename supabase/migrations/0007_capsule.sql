-- M8: Sound Capsules. Prima della data si leggono solo titolo, mittente e giorno di apertura, anche per chi l'ha creata.

create table public.capsules (
  content_id uuid primary key references public.contents on delete cascade,
  title text not null check (title = btrim(title) and char_length(title) between 1 and 60),
  open_on date,
  announced_at timestamptz
);

-- Tutto il resto sta in tabelle a parte, così la regola di apertura non dipende da quali colonne si chiedono.
create table public.capsule_contents (
  content_id uuid primary key references public.capsules on delete cascade,
  description text not null default '' check (char_length(description) <= 500),
  occasion text not null default '' check (char_length(occasion) <= 60),
  letter text not null default '' check (char_length(letter) <= 5000)
);

create table public.capsule_tracks (
  content_id uuid not null references public.capsules on delete cascade,
  position smallint not null check (position between 1 and 10),
  track_id text not null check (track_id ~ '^[A-Za-z0-9]{22}$'),
  primary key (content_id, position),
  unique (content_id, track_id)
);

-- Vale la data del server, non quella del telefono. Da qui passano anche le foto.
create or replace function public.can_open(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (public.is_owner(cid) or public.can_view(cid))
    and not exists (select 1 from public.capsules where content_id = cid and open_on > public.today())
$$;

-- Usata solo dalle altre funzioni.
create function public.fill_capsule(cid uuid, description text, occasion text, letter text, tracks text[], photos text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(cardinality(tracks), 0) = 0 then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from public.capsule_contents c where c.content_id = cid;
  delete from public.capsule_tracks t where t.content_id = cid;
  insert into public.capsule_contents (content_id, description, occasion, letter)
  values (cid, btrim(fill_capsule.description), btrim(fill_capsule.occasion), btrim(fill_capsule.letter));
  insert into public.capsule_tracks (content_id, position, track_id)
  select cid, t.n, t.id from unnest(tracks) with ordinality t (id, n);
  perform public.set_photos(cid, fill_capsule.photos, 6);
end
$$;

create function public.create_capsule(title text, description text, occasion text, letter text, tracks text[], photos text[],
  open_on date, visibility text, in_group uuid default null, recipients uuid[] default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  cid uuid := public.new_content('capsule', visibility, in_group, recipients);
begin
  if create_capsule.open_on <= public.today() then
    raise exception 'date_passed';
  end if;
  insert into public.capsules (content_id, title, open_on) values (cid, btrim(create_capsule.title), create_capsule.open_on);
  perform public.fill_capsule(cid, create_capsule.description, create_capsule.occasion, create_capsule.letter,
    create_capsule.tracks, create_capsule.photos);
  insert into public.notifications (user_id, actor, kind, content_id)
  select r.user_id, auth.uid(), 'capsule', cid from public.content_recipients r where r.content_id = cid;
  return cid;
end
$$;

-- Solo da aperta: finché è chiusa, chi l'ha creata può cambiare la data o eliminarla.
create function public.update_capsule(cid uuid, title text, description text, occasion text, letter text, tracks text[], photos text[],
  visibility text, in_group uuid default null, recipients uuid[] default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  before uuid[] := array(select r.user_id from public.content_recipients r where r.content_id = cid);
begin
  if not public.can_open(cid) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform public.change_content(cid, 'capsule', visibility, in_group, recipients);
  update public.capsules c set title = btrim(update_capsule.title) where c.content_id = cid;
  perform public.fill_capsule(cid, update_capsule.description, update_capsule.occasion, update_capsule.letter,
    update_capsule.tracks, update_capsule.photos);
  insert into public.notifications (user_id, actor, kind, content_id)
  select r.user_id, auth.uid(), 'capsule', cid from public.content_recipients r
  where r.content_id = cid and r.user_id <> all (before);
end
$$;

create function public.reschedule_capsule(cid uuid, open_on date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if reschedule_capsule.open_on is null or reschedule_capsule.open_on <= public.today() then
    raise exception 'date_passed';
  end if;
  update public.capsules c set open_on = reschedule_capsule.open_on
  where c.content_id = cid and c.open_on > public.today() and public.is_owner(cid);
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
end
$$;

-- La chiama ogni mattina il server: avvisa chi ha creato la capsula, i destinatari e il gruppo.
create function public.announce_openings() returns void
language sql security definer set search_path = '' as $$
  with opened as (
    update public.capsules set announced_at = now()
    where open_on <= public.today() and announced_at is null
    returning content_id
  )
  insert into public.notifications (user_id, actor, kind, content_id)
  select p.id, c.owner, 'capsule_opened', c.id
  from opened o join public.contents c on c.id = o.content_id
  join public.profiles p on p.id = c.owner or (c.visibility in ('direct', 'group') and public.person_can_view(p.id, c.id))
$$;

create or replace function public.content_title(cid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select title from public.playlists where content_id = cid
  union all select title from public.capsules where content_id = cid
$$;

revoke all on public.capsules, public.capsule_contents, public.capsule_tracks from public, anon, authenticated;
revoke all on function public.fill_capsule(uuid, text, text, text, text[], text[]), public.announce_openings(),
  public.create_capsule(text, text, text, text, text[], text[], date, text, uuid, uuid[]),
  public.update_capsule(uuid, text, text, text, text, text[], text[], text, uuid, uuid[]),
  public.reschedule_capsule(uuid, date) from public, anon, authenticated;
grant select on public.capsules, public.capsule_contents, public.capsule_tracks to authenticated;
grant execute on function public.create_capsule(text, text, text, text, text[], text[], date, text, uuid, uuid[]),
  public.update_capsule(uuid, text, text, text, text, text[], text[], text, uuid, uuid[]),
  public.reschedule_capsule(uuid, date) to authenticated;

alter table public.capsules enable row level security;
alter table public.capsule_contents enable row level security;
alter table public.capsule_tracks enable row level security;
create policy "vede che la capsula esiste" on public.capsules
  for select to authenticated using (public.is_owner(content_id) or public.can_view(content_id));
create policy "legge la capsula solo da aperta" on public.capsule_contents
  for select to authenticated using (public.can_open(content_id));
create policy "vede le canzoni della capsula solo da aperta" on public.capsule_tracks
  for select to authenticated using (public.can_open(content_id));

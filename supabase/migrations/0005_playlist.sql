-- M6: playlist personali, condivise e collaborative, con la copia su Spotify.

create table public.playlists (
  content_id uuid primary key references public.contents on delete cascade,
  title text not null check (title = btrim(title) and char_length(title) between 1 and 60),
  description text not null default '' check (char_length(description) <= 160),
  collaborative boolean not null default false
);

create table public.playlist_tracks (
  id uuid primary key default gen_random_uuid(),
  content_id uuid not null references public.playlists on delete cascade,
  track_id text not null check (track_id ~ '^[A-Za-z0-9]{22}$'),
  position integer not null,
  added_by uuid not null references public.profiles on delete cascade,
  unique (content_id, track_id),
  unique (content_id, position) deferrable initially deferred
);

-- Una copia per persona. "tracks" è l'ordine trasferito: serve a dire se la playlist è cambiata da allora.
create table public.playlist_copies (
  content_id uuid not null references public.playlists on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  spotify_id text not null check (spotify_id ~ '^[A-Za-z0-9]{22}$'),
  is_public boolean not null,
  tracks text[] not null check (cardinality(tracks) <= 100),
  primary key (content_id, user_id)
);

-- Usata solo dalle altre funzioni: chi può modificare i brani. Blocca la playlist, così due modifiche non si sovrappongono.
create function public.lock_playlist(cid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.playlists p
  where p.content_id = cid and (public.is_owner(cid) or (p.collaborative and public.can_view(cid))) for update;
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
end
$$;

create function public.create_playlist(title text, description text, collaborative boolean, photos text[], visibility text,
  in_group uuid default null, recipients uuid[] default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  cid uuid := public.new_content('playlist', visibility, in_group, recipients);
begin
  insert into public.playlists (content_id, title, description, collaborative)
  values (cid, btrim(create_playlist.title), btrim(create_playlist.description),
    create_playlist.collaborative and visibility <> 'private');
  perform public.set_photos(cid, create_playlist.photos, 1);
  return cid;
end
$$;

create function public.update_playlist(cid uuid, title text, description text, collaborative boolean, photos text[], visibility text,
  in_group uuid default null, recipients uuid[] default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.change_content(cid, 'playlist', visibility, in_group, recipients);
  update public.playlists p set title = btrim(update_playlist.title), description = btrim(update_playlist.description),
    collaborative = update_playlist.collaborative and visibility <> 'private'
  where p.content_id = cid;
  perform public.set_photos(cid, update_playlist.photos, 1);
end
$$;

create function public.add_to_playlist(cid uuid, track text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_playlist(cid);
  if (select count(*) from public.playlist_tracks t where t.content_id = cid) >= 100 then
    raise exception 'playlist_full';
  end if;
  insert into public.playlist_tracks (content_id, track_id, position, added_by)
  select cid, track, coalesce(max(t.position), 0) + 1, auth.uid() from public.playlist_tracks t where t.content_id = cid;
end
$$;

-- Chi ha creato la playlist toglie tutto, gli altri solo ciò che hanno aggiunto.
create function public.remove_from_playlist(item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  cid uuid := (select content_id from public.playlist_tracks where id = item);
begin
  perform public.lock_playlist(cid);
  delete from public.playlist_tracks where id = item and (added_by = auth.uid() or public.is_owner(cid));
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
end
$$;

create function public.move_in_playlist(item uuid, up boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  one public.playlist_tracks;
  other public.playlist_tracks;
begin
  perform public.lock_playlist((select content_id from public.playlist_tracks where id = item));
  select * into one from public.playlist_tracks where id = item;
  select * into other from public.playlist_tracks t
  where t.content_id = one.content_id and case when up then t.position < one.position else t.position > one.position end
  order by abs(t.position - one.position) limit 1;
  if other.id is not null then
    update public.playlist_tracks set position = case when id = one.id then other.position else one.position end
    where id in (one.id, other.id);
  end if;
end
$$;

create function public.save_copy(cid uuid, spotify_id text, is_public boolean, tracks text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_owner(cid) or public.can_view(cid)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.playlist_copies (content_id, user_id, spotify_id, is_public, tracks)
  values (cid, auth.uid(), save_copy.spotify_id, save_copy.is_public, save_copy.tracks)
  on conflict on constraint playlist_copies_pkey do update
    set spotify_id = excluded.spotify_id, is_public = excluded.is_public, tracks = excluded.tracks;
end
$$;

create or replace function public.content_title(cid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select title from public.playlists where content_id = cid
$$;

-- Avvisa chi ha creato la playlist, una volta sola finché non guarda.
create function public.notify_playlist() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, actor, kind, content_id)
  select c.owner, new.added_by, 'playlist_track', c.id from public.contents c
  where c.id = new.content_id and c.owner <> new.added_by and public.person_can_view(c.owner, c.id)
    and not exists (select 1 from public.notifications n
      where n.user_id = c.owner and n.actor = new.added_by and n.kind = 'playlist_track' and n.content_id = c.id and n.read_at is null);
  return null;
end
$$;
create trigger notify_playlist after insert on public.playlist_tracks
for each row execute function public.notify_playlist();

revoke all on public.playlists, public.playlist_tracks, public.playlist_copies from public, anon, authenticated;
revoke all on function public.lock_playlist(uuid), public.notify_playlist(),
  public.create_playlist(text, text, boolean, text[], text, uuid, uuid[]),
  public.update_playlist(uuid, text, text, boolean, text[], text, uuid, uuid[]),
  public.add_to_playlist(uuid, text), public.remove_from_playlist(uuid), public.move_in_playlist(uuid, boolean),
  public.save_copy(uuid, text, boolean, text[]) from public, anon, authenticated;
grant select on public.playlists, public.playlist_tracks to authenticated;
grant select, delete on public.playlist_copies to authenticated;
grant execute on function public.create_playlist(text, text, boolean, text[], text, uuid, uuid[]),
  public.update_playlist(uuid, text, text, boolean, text[], text, uuid, uuid[]),
  public.add_to_playlist(uuid, text), public.remove_from_playlist(uuid), public.move_in_playlist(uuid, boolean),
  public.save_copy(uuid, text, boolean, text[]) to authenticated;

alter table public.playlists enable row level security;
alter table public.playlist_tracks enable row level security;
alter table public.playlist_copies enable row level security;

create policy "vede le playlist proprie e quelle permesse" on public.playlists
  for select to authenticated using (public.is_owner(content_id) or public.can_view(content_id));
-- Chi esce da un gruppo conserva della propria playlist solo i brani aggiunti da sé.
create policy "vede i brani delle playlist permesse" on public.playlist_tracks
  for select to authenticated using (
    public.can_view(content_id) or (added_by = (select auth.uid()) and public.is_owner(content_id)));
create policy "vede la propria copia e quelle apribili con il link" on public.playlist_copies
  for select to authenticated using (user_id = (select auth.uid()) or (is_public and public.can_view(content_id)));
create policy "dimentica la propria copia" on public.playlist_copies
  for delete to authenticated using (user_id = (select auth.uid()));

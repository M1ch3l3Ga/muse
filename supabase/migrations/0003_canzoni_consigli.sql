-- M3 e M4: canzoni condivise, commenti, consigli, recensioni e notifiche nell'app.

-- I dati Spotify non si conservano a tempo indeterminato: la funzione server li rinnova ed elimina quelli scaduti.
create table public.track_cache (
  track_id text primary key check (track_id ~ '^[A-Za-z0-9]{22}$'),
  title text not null,
  artist text not null,
  album text not null,
  cover_url text,
  expires_at timestamptz not null default now() + interval '1 day'
);

create table public.song_shares (
  content_id uuid primary key references public.contents on delete cascade,
  track_id text not null check (track_id ~ '^[A-Za-z0-9]{22}$'),
  message text not null default '' check (char_length(message) <= 280)
);

create table public.recommendations (
  content_id uuid primary key references public.contents on delete cascade,
  track_id text not null check (track_id ~ '^[A-Za-z0-9]{22}$'),
  message text not null default '' check (char_length(message) <= 280),
  tags text[] not null check (
    cardinality(tags) between 1 and 3
    and tags <@ array['Rilassante', 'Felice', 'Malinconica', 'Romantica', 'Energica', 'Nostalgica', 'Sognante', 'Grintosa',
      'Da festa', 'Da viaggio', 'Per concentrarsi', 'Per allenarsi', 'Per dormire']
  )
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  content_id uuid not null references public.song_shares on delete cascade,
  author uuid not null default auth.uid() references public.profiles on delete cascade,
  body text not null check (body = btrim(body) and char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index comments_by_content on public.comments (content_id, created_at);

create table public.reviews (
  content_id uuid not null references public.recommendations on delete cascade,
  author uuid not null references public.profiles on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  body text not null default '' check (char_length(body) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (content_id, author)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  actor uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('friend_request', 'friend_accepted', 'group_invite', 'group_joined', 'comment', 'recommendation', 'review')),
  content_id uuid references public.contents on delete cascade,
  group_id uuid references public.groups on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_by_user on public.notifications (user_id, created_at desc);

create function public.share_song(track text, message text, visibility text, in_group uuid default null, recipients uuid[] default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  cid uuid := public.new_content('song', visibility, in_group, recipients);
begin
  insert into public.song_shares (content_id, track_id, message) values (cid, track, btrim(share_song.message));
  return cid;
end
$$;

create function public.recommend_song(track text, message text, tags text[], recipients uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  cid uuid := public.new_content('recommendation', 'direct', null, recipients);
begin
  insert into public.recommendations (content_id, track_id, message, tags)
  values (cid, track, btrim(recommend_song.message), array(select distinct unnest(recommend_song.tags)));
  insert into public.notifications (user_id, actor, kind, content_id)
  select r.user_id, auth.uid(), 'recommendation', cid from public.content_recipients r where r.content_id = cid;
  return cid;
end
$$;

-- La recensione è di chi ha ricevuto il consiglio e arriva a chi l'ha mandato.
create function public.review_song(cid uuid, stars integer, body text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.content_recipients r where r.content_id = cid and r.user_id = auth.uid()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.reviews (content_id, author, stars, body)
  values (cid, auth.uid(), review_song.stars, btrim(review_song.body))
  on conflict (content_id, author) do update set stars = excluded.stars, body = excluded.body, updated_at = now();
end
$$;

-- Avvisa solo chi può ancora aprire ciò di cui si parla, e mai se stessi.
create function public.notify_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'friendships' then
    if tg_op = 'DELETE' then
      delete from public.notifications
      where kind in ('friend_request', 'friend_accepted')
        and ((user_id = old.a and actor = old.b) or (user_id = old.b and actor = old.a));
    elsif tg_op = 'INSERT' then
      insert into public.notifications (user_id, actor, kind)
      values (case when new.requester = new.a then new.b else new.a end, new.requester, 'friend_request');
    else
      insert into public.notifications (user_id, actor, kind)
      values (new.requester, case when new.requester = new.a then new.b else new.a end, 'friend_accepted');
    end if;
  elsif tg_table_name = 'group_invites' then
    if tg_op = 'DELETE' then
      delete from public.notifications where kind = 'group_invite' and user_id = old.user_id and group_id = old.group_id;
    else
      insert into public.notifications (user_id, actor, kind, group_id)
      values (new.user_id, new.invited_by, 'group_invite', new.group_id);
    end if;
  elsif tg_table_name = 'group_members' then
    insert into public.notifications (user_id, actor, kind, group_id)
    select m.user_id, new.user_id, 'group_joined', new.group_id
    from public.group_members m where m.group_id = new.group_id and m.role = 'creator' and m.user_id <> new.user_id;
  elsif tg_table_name = 'comments' then
    insert into public.notifications (user_id, actor, kind, content_id)
    select c.owner, new.author, 'comment', c.id from public.contents c
    where c.id = new.content_id and c.owner <> new.author
      and (c.visibility <> 'group' or exists (
        select 1 from public.group_members m where m.group_id = c.group_id and m.user_id = c.owner));
  elsif tg_table_name = 'reviews' then
    insert into public.notifications (user_id, actor, kind, content_id)
    select c.owner, new.author, 'review', c.id from public.contents c where c.id = new.content_id;
  end if;
  return null;
end
$$;

create trigger notify_friendships after insert or delete or update of accepted_at on public.friendships
for each row execute function public.notify_change();
create trigger notify_group_invites after insert or delete on public.group_invites
for each row execute function public.notify_change();
create trigger notify_group_members after insert on public.group_members
for each row execute function public.notify_change();
create trigger notify_comments after insert on public.comments
for each row execute function public.notify_change();
create trigger notify_reviews after insert on public.reviews
for each row execute function public.notify_change();

revoke all on public.track_cache, public.song_shares, public.recommendations, public.comments, public.reviews,
  public.notifications from public, anon, authenticated;
revoke all on function public.share_song(text, text, text, uuid, uuid[]), public.recommend_song(text, text, text[], uuid[]),
  public.review_song(uuid, integer, text), public.notify_change() from public, anon, authenticated;

grant select, insert, update, delete on public.track_cache to service_role;
grant select on public.song_shares, public.recommendations, public.reviews to authenticated;
grant select, delete, insert (content_id, body) on public.comments to authenticated;
grant select, update (read_at) on public.notifications to authenticated;
grant execute on function public.share_song(text, text, text, uuid, uuid[]), public.recommend_song(text, text, text[], uuid[]),
  public.review_song(uuid, integer, text) to authenticated;

alter table public.track_cache enable row level security;
alter table public.song_shares enable row level security;
alter table public.recommendations enable row level security;
alter table public.comments enable row level security;
alter table public.reviews enable row level security;
alter table public.notifications enable row level security;

create policy "vede le canzoni proprie e quelle permesse" on public.song_shares
  for select to authenticated using (public.is_owner(content_id) or public.can_view(content_id));
create policy "vede i consigli mandati e ricevuti" on public.recommendations
  for select to authenticated using (public.can_view(content_id));

create policy "vede i commenti di ciò che può vedere" on public.comments
  for select to authenticated using (public.can_view(content_id));
create policy "commenta ciò che può vedere" on public.comments
  for insert to authenticated with check (author = (select auth.uid()) and public.can_view(content_id));
create policy "elimina i propri commenti e quelli sotto le proprie canzoni" on public.comments
  for delete to authenticated using (author = (select auth.uid()) or public.is_owner(content_id));

create policy "la recensione la vedono chi la scrive e chi ha consigliato" on public.reviews
  for select to authenticated using (author = (select auth.uid()) or public.is_owner(content_id));

create policy "vede le proprie notifiche" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy "segna lette le proprie notifiche" on public.notifications
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

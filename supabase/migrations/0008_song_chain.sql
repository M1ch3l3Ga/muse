-- M9: Song Chain. Ogni anello si lega al precedente e dice perché.

create table public.song_chains (
  content_id uuid primary key references public.contents on delete cascade,
  title text not null check (title = btrim(title) and char_length(title) between 1 and 60),
  theme text not null default '' check (char_length(theme) <= 160)
);

create table public.chain_links (
  content_id uuid not null references public.song_chains on delete cascade,
  position integer not null check (position >= 1),
  author uuid not null references public.profiles on delete cascade,
  track_id text not null check (track_id ~ '^[A-Za-z0-9]{22}$'),
  reason text not null default '' check (char_length(reason) <= 280),
  created_at timestamptz not null default now(),
  primary key (content_id, position),
  unique (content_id, track_id),
  check (position = 1 or reason <> '')
);

create function public.create_chain(title text, theme text, track text, visibility text, in_group uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  cid uuid;
begin
  -- Una catena si costruisce insieme: non può essere solo per sé.
  if visibility not in ('friends', 'group') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  cid := public.new_content('chain', visibility, in_group, null);
  insert into public.song_chains (content_id, title, theme) values (cid, btrim(create_chain.title), btrim(create_chain.theme));
  insert into public.chain_links (content_id, position, author, track_id) values (cid, 1, auth.uid(), track);
  return cid;
end
$$;

-- "after" è l'ultimo anello visto da chi scrive: se nel frattempo ne è arrivato un altro, il motivo non varrebbe più.
create function public.add_link(cid uuid, track text, reason text, after integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  previous public.chain_links;
begin
  if not public.can_view(cid) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform 1 from public.song_chains c where c.content_id = cid for update;
  select * into previous from public.chain_links l where l.content_id = cid order by l.position desc limit 1;
  if previous.position is distinct from after then
    raise exception 'chain_moved';
  end if;
  -- Non si aggiunge due volte di seguito, tranne chi l'ha appena iniziata.
  if previous.author = auth.uid() and previous.position > 1 then
    raise exception 'not_your_turn';
  end if;
  insert into public.chain_links (content_id, position, author, track_id, reason)
  values (cid, previous.position + 1, auth.uid(), track, btrim(add_link.reason));
end
$$;

create or replace function public.content_title(cid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select title from public.playlists where content_id = cid
  union all select title from public.capsules where content_id = cid
  union all select title from public.song_chains where content_id = cid
$$;

-- Avvisa chi ha già partecipato e può ancora vedere la catena.
create function public.notify_chain() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, actor, kind, content_id)
  select distinct l.author, new.author, 'chain_link', new.content_id from public.chain_links l
  where l.content_id = new.content_id and l.author <> new.author and public.person_can_view(l.author, new.content_id);
  return null;
end
$$;
create trigger notify_chain after insert on public.chain_links
for each row execute function public.notify_chain();

revoke all on public.song_chains, public.chain_links from public, anon, authenticated;
revoke all on function public.create_chain(text, text, text, text, uuid), public.add_link(uuid, text, text, integer),
  public.notify_chain() from public, anon, authenticated;
grant select on public.song_chains, public.chain_links to authenticated;
grant execute on function public.create_chain(text, text, text, text, uuid), public.add_link(uuid, text, text, integer) to authenticated;

alter table public.song_chains enable row level security;
alter table public.chain_links enable row level security;
create policy "vede le catene proprie e quelle permesse" on public.song_chains
  for select to authenticated using (public.is_owner(content_id) or public.can_view(content_id));
create policy "vede gli anelli delle catene permesse" on public.chain_links
  for select to authenticated using (
    public.can_view(content_id) or (author = (select auth.uid()) and public.is_owner(content_id)));

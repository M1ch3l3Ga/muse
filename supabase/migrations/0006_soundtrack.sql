-- M7: The Soundtrack, da una a tre canzoni per ogni mese.

create function public.today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Europe/Rome')::date
$$;

create table public.soundtrack_months (
  content_id uuid primary key references public.contents on delete cascade,
  owner uuid not null references public.profiles on delete cascade,
  year smallint not null check (year >= 2000),
  month smallint not null check (month between 1 and 12),
  title text not null check (title = btrim(title) and char_length(title) between 1 and 60),
  description text not null default '' check (char_length(description) <= 1000),
  unique (owner, year, month)
);

create table public.month_tracks (
  content_id uuid not null references public.soundtrack_months on delete cascade,
  position smallint not null check (position between 1 and 3),
  track_id text not null check (track_id ~ '^[A-Za-z0-9]{22}$'),
  primary key (content_id, position),
  unique (content_id, track_id)
);

-- Crea il mese o lo sostituisce per intero.
create function public.save_month(year integer, month integer, title text, description text, tracks text[], photos text[],
  visibility text, in_group uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  cid uuid := (select m.content_id from public.soundtrack_months m
    where m.owner = auth.uid() and m.year = save_month.year and m.month = save_month.month);
begin
  if visibility = 'direct' or coalesce(cardinality(tracks), 0) = 0
     or save_month.year * 12 + save_month.month > extract(year from public.today()) * 12 + extract(month from public.today()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if cid is null then
    cid := public.new_content('month', visibility, in_group, null);
    insert into public.soundtrack_months (content_id, owner, year, month, title, description)
    values (cid, auth.uid(), save_month.year, save_month.month, btrim(save_month.title), btrim(save_month.description));
  else
    perform public.change_content(cid, 'month', visibility, in_group, null);
    update public.soundtrack_months m set title = btrim(save_month.title), description = btrim(save_month.description)
    where m.content_id = cid;
    delete from public.month_tracks t where t.content_id = cid;
  end if;
  insert into public.month_tracks (content_id, position, track_id)
  select cid, t.n, t.id from unnest(tracks) with ordinality t (id, n);
  perform public.set_photos(cid, save_month.photos, 1);
  return cid;
end
$$;

revoke all on public.soundtrack_months, public.month_tracks from public, anon, authenticated;
revoke all on function public.today(), public.save_month(integer, integer, text, text, text[], text[], text, uuid)
  from public, anon, authenticated;
grant select on public.soundtrack_months, public.month_tracks to authenticated;
grant execute on function public.today(), public.save_month(integer, integer, text, text, text[], text[], text, uuid) to authenticated;

alter table public.soundtrack_months enable row level security;
alter table public.month_tracks enable row level security;
create policy "vede i mesi propri e quelli permessi" on public.soundtrack_months
  for select to authenticated using (public.is_owner(content_id) or public.can_view(content_id));
create policy "vede le canzoni dei mesi permessi" on public.month_tracks
  for select to authenticated using (public.is_owner(content_id) or public.can_view(content_id));

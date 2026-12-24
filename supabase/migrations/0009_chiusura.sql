-- M10: pulizia delle foto senza uso e copia di sicurezza.

-- Le proprie foto che nessun contenuto usa più, per esempio dopo l'eliminazione di un gruppo.
-- Un giorno di margine: un file appena caricato potrebbe non essere ancora legato al suo contenuto.
create function public.unused_files() returns table (bucket text, path text)
language sql stable security definer set search_path = '' as $$
  select o.bucket_id, o.name from storage.objects o
  where (storage.foldername(o.name))[1] = auth.uid()::text and o.created_at < now() - interval '1 day'
    and case o.bucket_id
      when 'photos' then not exists (select 1 from public.photos p where p.path = o.name)
      when 'avatars' then not exists (select 1 from public.profiles p where p.avatar_path = o.name)
      else false
    end
$$;

-- Tutto ciò che serve a ricostruire MUSE, tranne password, telefoni iscritti, inviti e dati di Spotify.
-- Solo per la chiave segreta: contiene anche ciò che nell'app è privato.
create function public.export_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  tables jsonb := '{}';
  one text;
  content jsonb;
begin
  for one in
    select c.relname from pg_catalog.pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and c.relname not in ('track_cache', 'push_subscriptions', 'app_invites')
    order by c.relname
  loop
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]'') from public.%I t', one) into content;
    tables := tables || jsonb_build_object(one, content);
  end loop;
  return jsonb_build_object(
    'tables', tables,
    'accounts', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at)), '[]')
      from auth.users u join public.profiles p on p.id = u.id),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'path', o.name)), '[]')
      from storage.objects o where o.bucket_id in ('avatars', 'groups', 'photos')));
end
$$;

revoke all on function public.unused_files(), public.export_data() from public, anon, authenticated;
grant execute on function public.unused_files() to authenticated;
grant execute on function public.export_data() to service_role;

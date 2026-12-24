-- Da eseguire una volta nel SQL Editor, dopo le migrazioni e dopo aver pubblicato la funzione "push".
-- Sostituisci INDIRIZZO e CHIAVE con VITE_SUPABASE_URL e VITE_SUPABASE_KEY: sono valori pubblici, già presenti nell'app.
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- Sveglia la funzione "push" appena nasce una notifica. Non trasporta dati: la funzione legge da sé che cosa inviare.
create or replace function public.wake_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(
    url := 'INDIRIZZO/functions/v1/push',
    headers := '{"apikey": "CHIAVE", "Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb
  );
  return null;
end
$$;
revoke all on function public.wake_push() from public, anon, authenticated;
drop trigger if exists wake_push on public.notifications;
create trigger wake_push after insert on public.notifications
for each statement execute function public.wake_push();

-- Ogni mattina (7:00 UTC) avvisa delle capsule che si aprono oggi.
select cron.schedule('muse-capsule', '0 7 * * *', 'select public.announce_openings()');

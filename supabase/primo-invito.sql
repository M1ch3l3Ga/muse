-- Da eseguire una volta sola nel SQL Editor: crea l'invito di chi amministra MUSE.
-- Restituisce il codice da aggiungere all'indirizzo: .../muse/#/invito/<codice>
with code as (select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') as value),
     saved as (
       insert into public.app_invites (code_hash, makes_admin)
       select public.hash_code(value), true from code
       where not exists (select 1 from public.profiles where is_admin)
       returning id
     )
select value as codice from code, saved;

-- Every minute, Supabase calls /api/cron/bugs: it triages what is new and
-- groups the bugs that arrived at least 5 minutes ago, then sends one #dev
-- alert per critical bug topic. (Vercel's free plan runs crons once a day.)
--
-- Needs two secrets in the Vault (SQL editor, once):
--   select vault.create_secret('https://<your-app>.vercel.app', 'app_url');
--   select vault.create_secret('<the CRON_SECRET of the Vercel project>', 'cron_secret');
-- Without them the job does nothing.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create or replace function public.call_bugs_cron() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  app_url text;
  secret text;
begin
  select decrypted_secret into app_url from vault.decrypted_secrets where name = 'app_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'cron_secret';
  if app_url is null then
    return;
  end if;
  perform net.http_get(
    url := rtrim(app_url, '/') || '/api/cron/bugs',
    headers := jsonb_build_object('Authorization', 'Bearer ' || coalesce(secret, '')),
    timeout_milliseconds := 60000
  );
end;
$$;

revoke execute on function public.call_bugs_cron() from public, anon, authenticated;

select cron.schedule('bugs-every-minute', '* * * * *', 'select public.call_bugs_cron()');

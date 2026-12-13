-- KEDIP 010: backup otomatis harian (pg_cron + pg_net) dengan token sekali pakai. ADITIF.
-- Rollback: supabase/rollback/010_down.sql
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create table if not exists public.kedip_backup_triggers (
  token      uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);
alter table public.kedip_backup_triggers enable row level security;
revoke all on public.kedip_backup_triggers from anon, authenticated;

create or replace function public.kedip_trigger_backup() returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare t uuid; rid bigint;
begin
  delete from public.kedip_backup_triggers where created_at < now() - interval '1 day';
  insert into public.kedip_backup_triggers default values returning token into t;
  select net.http_post(
    url := 'https://hpdbzayvfccuqmolpwxu.supabase.co/functions/v1/backup-run',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-backup-token', t::text),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  ) into rid;
  return rid;
end $$;
revoke all on function public.kedip_trigger_backup() from public, anon, authenticated;

-- 02:00 WIB = 19:00 UTC
select cron.schedule('kedip-backup-harian', '0 19 * * *', $cron$select public.kedip_trigger_backup()$cron$);

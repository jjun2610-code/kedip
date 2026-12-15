-- Rollback 018: kembalikan batas per IP ke 100 dan lepas trigger.
drop trigger if exists kedip_auth_pw_clear on auth.users;
drop function if exists public.kedip_auth_pw_clear();
create or replace function public.kedip_login_begin(p_user text, p_ip text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n_pair int; n_ip int; n_user int; oldest timestamptz; last_at timestamptz; ra int;
begin
  perform pg_advisory_xact_lock(hashtextextended('login:' || p_user || ':' || p_ip, 0));
  if random() < 0.02 then delete from public.kedip_login_events where at < now() - interval '2 days'; end if;

  select count(*), min(at) into n_pair, oldest from public.kedip_login_events
   where uname = p_user and ip_h = p_ip and at > now() - interval '15 minutes';
  if n_pair >= 5 then
    ra := greatest(1, ceil(extract(epoch from (oldest + interval '15 minutes' - now())))::int);
    return jsonb_build_object('ok', false, 'retry_after', ra, 'reason', 'akun-ip');
  end if;

  select count(*), min(at) into n_ip, oldest from public.kedip_login_events
   where ip_h = p_ip and at > now() - interval '15 minutes';
  if n_ip >= 100 then
    ra := greatest(1, ceil(extract(epoch from (oldest + interval '15 minutes' - now())))::int);
    return jsonb_build_object('ok', false, 'retry_after', ra, 'reason', 'ip');
  end if;

  select count(*), max(at) into n_user, last_at from public.kedip_login_events
   where uname = p_user and at > now() - interval '60 minutes';
  if n_user >= 30 and last_at > now() - interval '60 seconds' then
    ra := greatest(1, ceil(extract(epoch from (last_at + interval '60 seconds' - now())))::int);
    return jsonb_build_object('ok', false, 'retry_after', ra, 'reason', 'akun-global');
  end if;

  -- catat SEBELUM sandi diperiksa (kunci advisory mencegah lonjakan paralel melewati batas)
  insert into public.kedip_login_events(uname, ip_h) values (p_user, p_ip);
  return jsonb_build_object('ok', true, 'remaining', greatest(0, 4 - n_pair));
end $$;

-- Kredensial gateway WhatsApp diisi Admin lewat aplikasi (tanpa menyentuh dashboard/database).
-- Disimpan di tabel yang TIDAK bisa dibaca klien (RLS aktif tanpa policy, hak tabel dicabut);
-- hanya Edge Function (service_role) yang membaca token. Token tidak pernah dikirim balik ke browser.
create table if not exists public.kedip_secrets (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.kedip_secrets enable row level security;
revoke all on public.kedip_secrets from anon, authenticated;

create or replace function public.kedip_wa_gateway_get() returns jsonb
language plpgsql security definer set search_path = public as $$
declare u text; t text;
begin
  if public.kedip_role() is distinct from 'ADMIN' then raise exception 'Hanya Admin'; end if;
  select value into u from public.kedip_secrets where key = 'WA_GATEWAY_URL';
  select value into t from public.kedip_secrets where key = 'WA_GATEWAY_TOKEN';
  return jsonb_build_object('url', coalesce(u,''), 'token_set', t is not null and t <> '',
    'token_hint', case when t is null or length(t) < 8 then null else '••••' || right(t, 3) end);
end $$;

-- p_token null/kosong = token lama dipertahankan; p_url kosong + p_clear = hapus semua
create or replace function public.kedip_wa_gateway_set(p_url text, p_token text, p_clear boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if public.kedip_role() is distinct from 'ADMIN' then raise exception 'Hanya Admin'; end if;
  if p_clear then
    delete from public.kedip_secrets where key in ('WA_GATEWAY_URL','WA_GATEWAY_TOKEN');
    insert into public.kedip_activity_logs(user_id, action, entity, detail) values (auth.uid(), 'WA_GATEWAY_HAPUS', 'kedip_secrets', '{}');
    return jsonb_build_object('ok', true);
  end if;
  p_url := trim(coalesce(p_url,'')); p_token := trim(coalesce(p_token,''));
  if p_url !~ '^https://[^\s]{4,255}$' then raise exception 'URL gateway harus diawali https://'; end if;
  if p_token <> '' then
    if length(p_token) < 8 or length(p_token) > 500 or p_token ~ '\s' then raise exception 'Token tidak valid'; end if;
    insert into public.kedip_secrets(key, value, updated_by) values ('WA_GATEWAY_TOKEN', p_token, auth.uid())
      on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  elsif not exists (select 1 from public.kedip_secrets where key = 'WA_GATEWAY_TOKEN') then
    raise exception 'Token wajib diisi';
  end if;
  insert into public.kedip_secrets(key, value, updated_by) values ('WA_GATEWAY_URL', p_url, auth.uid())
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  insert into public.kedip_activity_logs(user_id, action, entity, detail)
    values (auth.uid(), 'WA_GATEWAY_SIMPAN', 'kedip_secrets', jsonb_build_object('token_diubah', p_token <> ''));  -- token TIDAK dicatat
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.kedip_wa_gateway_get(), public.kedip_wa_gateway_set(text,text,boolean) from public, anon;
grant execute on function public.kedip_wa_gateway_get(), public.kedip_wa_gateway_set(text,text,boolean) to authenticated;

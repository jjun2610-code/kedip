revoke all on function public.kedip_audit_trg() from public, anon, authenticated;
alter function public.kedip_touch() set search_path = public;
alter function public.kedip_photo_owner(text) set search_path = public;

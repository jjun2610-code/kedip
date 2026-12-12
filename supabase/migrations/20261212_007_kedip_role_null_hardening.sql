-- Perbaikan: pengecekan peran yang menghasilkan NULL (akun tanpa peran efektif) tidak boleh lolos.
do $$
declare f text; d text; n text;
begin
  foreach f in array array['kedip_create_device','kedip_db_usage','kedip_delete_attendance','kedip_promote_apply','kedip_scan'] loop
    select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = f and p.pronamespace = 'public'::regnamespace;
    n := replace(replace(d, 'public.kedip_role() <> ''ADMIN''', 'coalesce(public.kedip_role(), '''') <> ''ADMIN'''),
                 'public.kedip_role() not in (', 'coalesce(public.kedip_role(), '''') not in (');
    if n = d then raise exception 'Tidak ada perubahan pada %', f; end if;
    execute n;
  end loop;
end $$;

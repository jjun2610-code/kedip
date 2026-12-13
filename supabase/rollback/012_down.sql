do $$
declare d text;
begin
  d := pg_get_functiondef('public.kedip__scan_core(text,text,uuid,uuid)'::regprocedure);
  d := replace(d, $a$'photo_path', st.photo_path, 'photo_file_id', st.photo_file_id$a$, $a$'photo_path', st.photo_path$a$);
  execute d;
end $$;

alter table public.kedip_settings drop column if exists stamp_file_id, drop column if exists signature_file_id, drop column if exists card_issue_date;
alter table public.kedip_students drop column if exists birth_date, drop column if exists birth_place;

-- Kartu pelajar: data yang belum ada. Tidak ada tabel baru; hanya kolom pada tabel yang sudah ada.
alter table public.kedip_students add column if not exists birth_place text check (birth_place is null or char_length(birth_place) <= 80);
alter table public.kedip_students add column if not exists birth_date date check (birth_date is null or (birth_date > date '1990-01-01' and birth_date <= current_date + 1));
alter table public.kedip_settings add column if not exists card_issue_date date;
alter table public.kedip_settings add column if not exists signature_file_id uuid references public.kedip_files(id) on delete set null;
alter table public.kedip_settings add column if not exists stamp_file_id uuid references public.kedip_files(id) on delete set null;

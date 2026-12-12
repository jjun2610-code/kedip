-- KEDIP 009: tandai backup yang sudah dirotasi (aditif). Rollback: alter table public.kedip_backups drop column rotated_at;
alter table public.kedip_backups add column if not exists rotated_at timestamptz;
create index if not exists kedip_backups_rotatable on public.kedip_backups (started_at desc) where kind = 'OTOMATIS' and status = 'BERHASIL' and rotated_at is null;

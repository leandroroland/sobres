-- Ingresos pasados de Cortly: se guardan solo como dato histórico (sin cuenta, no mueven saldos ni se cargan en la app).
alter table public.movimientos add column historico boolean not null default false;
alter table public.cortly_sync add column historico_importado_at timestamptz;
create index movimientos_user_historico on public.movimientos (user_id, historico, fecha);

alter table public.categorias add column orden int not null default 0;
alter table public.sobres add column orden int not null default 0;
alter table public.deudas add column legacy_id text, add column datos jsonb not null default '{}'::jsonb,
  add constraint deudas_user_legacy unique (user_id, legacy_id);
alter table public.cortly_sync alter column desde set default now();

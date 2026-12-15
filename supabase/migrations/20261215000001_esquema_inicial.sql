-- Sobres: esquema inicial. Cada fila pertenece a un usuario (auth.users) y RLS
-- limita todo a auth.uid(). El historial (movimientos) no se borra: se anula.

create table public.cuentas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  nombre text not null check (length(nombre) between 1 and 60),
  saldo_inicial numeric(14,2) not null default 0,
  orden int not null default 0,
  archivada_at timestamptz,
  legacy_id text,
  created_at timestamptz not null default now(),
  unique (user_id, legacy_id)
);

create table public.categorias (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  tipo text not null check (tipo in ('gasto','ingreso')),
  nombre text not null check (length(nombre) between 1 and 60),
  icon text,
  archivada_at timestamptz,
  legacy_id text,
  created_at timestamptz not null default now(),
  unique (user_id, legacy_id)
);

create table public.sobres (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  nombre text not null check (length(nombre) between 1 and 60),
  icon text,
  monto numeric(14,2) not null check (monto >= 0),
  fecha_objetivo date,
  recurrencia text not null default 'unica',
  dia_mes int check (dia_mes between 1 and 31),
  cuenta_id uuid references public.cuentas on delete set null,
  guardado numeric(14,2) not null default 0,
  estado text not null default 'activo',
  creado_en date not null default current_date,
  legacy_id text,
  datos jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, legacy_id)
);

-- Deudas: tarjetas de familiares, compras en cuotas, Go Cuotas, etc.
create table public.deudas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  nombre text not null check (length(nombre) between 1 and 80),
  acreedor text,                 -- ej: "Tarjeta mamá", "Hermano", "Go Cuotas"
  tipo text not null default 'cuotas' check (tipo in ('cuotas','tarjeta','prestamo','otro')),
  monto_total numeric(14,2) check (monto_total >= 0),
  monto_cuota numeric(14,2) not null check (monto_cuota >= 0),
  cuotas_total int check (cuotas_total > 0),
  cuotas_pagadas int not null default 0 check (cuotas_pagadas >= 0),
  dia_vencimiento int check (dia_vencimiento between 1 and 31),
  proximo_vencimiento date,
  estado text not null default 'activa' check (estado in ('activa','pagada','cancelada')),
  notas text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Historial completo de movimientos.
create table public.movimientos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  tipo text not null check (tipo in ('ingreso','gasto','transferencia','aporte','retiro_sobre','pago_sobre','pago_deuda','ajuste')),
  fecha date not null,
  hora time,
  monto numeric(14,2) not null,
  cuenta_id uuid references public.cuentas on delete set null,
  cuenta_destino_id uuid references public.cuentas on delete set null,
  categoria_id uuid references public.categorias on delete set null,
  sobre_id uuid references public.sobres on delete set null,
  deuda_id uuid references public.deudas on delete set null,
  descripcion text,
  metodo text,                         -- efectivo, transferencia, débito...
  origen text not null default 'manual' check (origen in ('manual','cortly','migracion')),
  origen_ref text,                      -- id externo (ej: pago de Cortly)
  datos jsonb not null default '{}'::jsonb,  -- nombres guardados, deuda, etc.
  anulado_at timestamptz,
  anulado_motivo text,
  created_at timestamptz not null default now(),
  unique (user_id, origen, origen_ref)
);
create index movimientos_user_fecha on public.movimientos (user_id, fecha desc);

create table public.ajustes (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  dias_ingreso int[] not null default '{2,3,4,5,6}',
  datos jsonb not null default '{}'::jsonb,
  migrado_local_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Configuración de la importación desde Cortly (la escribe el usuario, la usa la función).
create table public.cortly_sync (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  activo boolean not null default true,
  cuenta_efectivo_id uuid references public.cuentas on delete set null,
  cuenta_digital_id uuid references public.cuentas on delete set null,
  categoria_id uuid references public.categorias on delete set null,
  desde timestamptz,                    -- importar pagos desde esta fecha
  ultimo_pago_at timestamptz,
  ultima_corrida_at timestamptz,
  ultimo_error text
);

-- updated_at
create or replace function public.tocar_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger sobres_updated before update on public.sobres for each row execute function public.tocar_updated_at();
create trigger deudas_updated before update on public.deudas for each row execute function public.tocar_updated_at();
create trigger ajustes_updated before update on public.ajustes for each row execute function public.tocar_updated_at();

-- El historial sólo se puede anular, no editar montos ni borrar.
create or replace function public.movimientos_solo_anular() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.monto, new.tipo, new.fecha, new.origen, new.origen_ref, new.user_id)
     is distinct from (old.monto, old.tipo, old.fecha, old.origen, old.origen_ref, old.user_id) then
    raise exception 'Los movimientos no se editan: anulalo y cargá uno nuevo';
  end if;
  return new;
end $$;
create trigger movimientos_inmutables before update on public.movimientos
  for each row execute function public.movimientos_solo_anular();

-- Saldos calculados desde el historial.
create view public.cuentas_saldo with (security_invoker = true) as
select c.id, c.user_id, c.nombre, c.saldo_inicial,
  c.saldo_inicial + coalesce(sum(
    case
      when m.cuenta_id = c.id and m.tipo in ('ingreso','ajuste') then m.monto
      when m.cuenta_id = c.id then -m.monto
      when m.cuenta_destino_id = c.id and m.tipo in ('transferencia','aporte','retiro_sobre') then m.monto
      else 0 end), 0) as saldo
from public.cuentas c
left join public.movimientos m
  on m.user_id = c.user_id and m.anulado_at is null
 and (m.cuenta_id = c.id or m.cuenta_destino_id = c.id)
group by c.id;

-- RLS
alter table public.cuentas enable row level security;
alter table public.categorias enable row level security;
alter table public.sobres enable row level security;
alter table public.deudas enable row level security;
alter table public.movimientos enable row level security;
alter table public.ajustes enable row level security;
alter table public.cortly_sync enable row level security;

do $$
declare t text;
begin
  foreach t in array array['cuentas','categorias','sobres','deudas','ajustes','cortly_sync'] loop
    execute format('create policy "propio_select" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('create policy "propio_insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "propio_update" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "propio_delete" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- movimientos: sin delete.
create policy "propio_select" on public.movimientos for select to authenticated using ((select auth.uid()) = user_id);
create policy "propio_insert" on public.movimientos for insert to authenticated with check ((select auth.uid()) = user_id and origen <> 'cortly');
create policy "propio_update" on public.movimientos for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Índices para FKs
create index on public.sobres (cuenta_id);
create index on public.movimientos (cuenta_id);
create index on public.movimientos (cuenta_destino_id);
create index on public.movimientos (categoria_id);
create index on public.movimientos (sobre_id);
create index on public.movimientos (deuda_id);
create index on public.cortly_sync (cuenta_efectivo_id);
create index on public.cortly_sync (cuenta_digital_id);
create index on public.cortly_sync (categoria_id);

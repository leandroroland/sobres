-- Se aplica en el proyecto CORTLY (no en Sobres).
-- Expone, solo lectura, los pagos de un workspace a quien tenga el token.
-- No modifica ninguna tabla existente de Cortly.

create schema if not exists sobres_export;
revoke all on schema sobres_export from public, anon, authenticated;

create table sobres_export.tokens (
  token_hash text primary key,          -- sha256 hex del token
  workspace_id uuid not null references public.workspaces on delete cascade,
  descripcion text,
  created_at timestamptz not null default now(),
  revocado_at timestamptz
);
alter table sobres_export.tokens enable row level security;  -- sin políticas: nadie la lee por API

create or replace function public.sobres_pagos(
  p_token text,
  p_desde timestamptz default '-infinity',
  p_limite int default 500
) returns table (
  id uuid, sale_id uuid, kind text, reverses_payment_id uuid,
  amount numeric, tip_amount numeric, method_name text, method_type text,
  paid_at timestamptz, created_at timestamptz, client_name text, sale_kind text
)
language plpgsql stable security definer set search_path = '' as $$
declare v_ws uuid;
begin
  select t.workspace_id into v_ws
    from sobres_export.tokens t
   where t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and t.revocado_at is null;
  if v_ws is null then
    raise exception 'token inválido' using errcode = '28000';
  end if;
  return query
    select p.id, p.sale_id, p.kind, p.reverses_payment_id,
           p.amount, coalesce(p.tip_amount, 0), p.method_name, p.method_type,
           p.paid_at, p.created_at, s.client_name, s.kind
      from public.sale_payments p
      join public.sales s on s.id = p.sale_id
     where p.workspace_id = v_ws
       and p.created_at > p_desde
     order by p.created_at
     limit least(greatest(p_limite, 1), 1000);
end $$;

revoke all on function public.sobres_pagos(text, timestamptz, int) from public, authenticated;
grant execute on function public.sobres_pagos(text, timestamptz, int) to anon;

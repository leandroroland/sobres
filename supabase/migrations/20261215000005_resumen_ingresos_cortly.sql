-- Resumen diario de cobros de Cortly (históricos y nuevos), solo lectura. Respeta RLS (security_invoker).
create view public.cortly_ingresos_dia with (security_invoker = true) as
select user_id, fecha,
  count(*)::int as cortes,
  sum(monto) as total,
  sum(coalesce((datos->>'propina')::numeric, 0)) as propinas,
  sum(monto) filter (where datos->>'metodo_tipo' = 'cash') as efectivo,
  sum(monto) filter (where coalesce(datos->>'metodo_tipo','') <> 'cash') as digital
from public.movimientos
where origen = 'cortly' and anulado_at is null and tipo = 'ingreso'
group by user_id, fecha;

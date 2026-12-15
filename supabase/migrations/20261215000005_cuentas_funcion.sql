-- Función de cada cuenta: caja/efectivo del local, banco/billetera o reserva de sobres.
alter table public.cuentas add column if not exists funcion text
  check (funcion in ('efectivo','digital','reserva'));

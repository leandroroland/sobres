// Estado de prueba realista (datos inventados, no son los de Leandro).
module.exports = function SEED() {
  const ef = 'c_ef', mp = 'c_mp', rs = 'c_rs', rs2 = 'c_rs2';
  const mov = [];
  let n = 0;
  const id = () => 'm' + (++n);
  // Ingresos de la semana pasada y de este mes
  for (const [f, monto, c] of [['2026-12-02', 38000, ef], ['2026-12-03', 52000, mp], ['2026-12-04', 41000, ef], ['2026-12-05', 60000, mp],
    ['2026-12-09', 35000, ef], ['2026-12-10', 47000, mp], ['2026-12-11', 39000, ef], ['2026-12-12', 66000, mp]]) {
    mov.push({ id: id(), tipo: 'ingreso', fecha: f, hora: '19:30', catId: 'k_cortes', catNombre: 'Cortes', cuentaId: c, cuentaNombre: c === ef ? 'Efectivo' : 'Mercado Pago', monto });
  }
  mov.push({ id: id(), tipo: 'gasto', fecha: '2026-12-09', hora: '13:00', catId: 'k_comida', catNombre: 'Comida', cuentaId: ef, cuentaNombre: 'Efectivo', monto: 6000, descripcion: 'almuerzo' });
  mov.push({ id: id(), tipo: 'gasto', fecha: '2026-12-11', hora: '09:00', catId: 'k_nafta', catNombre: 'Nafta moto', cuentaId: mp, cuentaNombre: 'Mercado Pago', monto: 8000 });
  mov.push({ id: id(), tipo: 'aporte', fecha: '2026-12-12', hora: '20:00', sobreId: 's_alq', sobreNombre: 'Alquiler', origenCuentaId: mp, origenCuentaNombre: 'Mercado Pago', reservaCuentaId: rs, monto: 60000 });
  mov.push({ id: id(), tipo: 'aporte', fecha: '2026-12-12', hora: '20:01', sobreId: 's_cuch', sobreNombre: 'Cuchillas', origenCuentaId: ef, origenCuentaNombre: 'Efectivo', reservaCuentaId: rs, monto: 25000 });
  mov.push({ id: id(), tipo: 'aporte', fecha: '2026-12-05', hora: '20:00', sobreId: 's_resp', sobreNombre: 'Respaldo', origenCuentaId: mp, origenCuentaNombre: 'Mercado Pago', reservaCuentaId: rs, monto: 25000 });
  mov.push({ id: id(), tipo: 'transferencia', fecha: '2026-12-12', hora: '21:00', origenId: mp, origenNombre: 'Mercado Pago', destinoId: ef, destinoNombre: 'Efectivo', monto: 5000 });
  mov.push({ id: id(), tipo: 'ajuste', fecha: '2026-12-13', hora: '10:00', cuentaId: ef, cuentaNombre: 'Efectivo', monto: -1000, descripcion: 'faltante caja', saldoAntes: 0, saldoDespues: 0 });
  const ing = (c) => mov.filter(m => m.tipo === 'ingreso' && m.cuentaId === c).reduce((a, m) => a + m.monto, 0);
  const sal = {
    [ef]: ing(ef) - 6000 - 25000 + 5000 - 1000,
    [mp]: ing(mp) - 8000 - 60000 - 5000 - 25000,
  };
  return {
    diasIngreso: [2, 3, 4, 5, 6],
    cuentas: [
      { id: ef, nombre: 'Efectivo', saldo: sal[ef], funcion: 'efectivo' },
      { id: mp, nombre: 'Mercado Pago', saldo: sal[mp], funcion: 'digital' },
      { id: rs, nombre: 'Reserva', saldo: 110000, funcion: 'reserva' },
      { id: rs2, nombre: 'Reserva 2', saldo: 0, funcion: 'reserva' },
    ],
    categorias: [{ id: 'k_comida', nombre: 'Comida', icon: '🍔' }, { id: 'k_nafta', nombre: 'Nafta moto', icon: '⛽' }, { id: 'k_ins', nombre: 'Insumos', icon: '🧴' }],
    categoriasIngreso: [{ id: 'k_cortes', nombre: 'Cortes', icon: '✂️' }],
    sobres: [
      { id: 's_alq', nombre: 'Alquiler', icon: '🏠', monto: 300000, fechaObjetivo: '2027-01-10', recurrencia: 'mensual', cuentaId: rs, guardado: 60000, estado: 'activo', creadoEn: '2026-12-01', tipo: 'fijo' },
      { id: 's_cuch', nombre: 'Cuchillas', icon: '✂️', monto: 25000, fechaObjetivo: '2026-12-20', recurrencia: 'mensual', cuentaId: rs, guardado: 25000, estado: 'activo', creadoEn: '2026-12-01', tipo: 'operacion' },
      { id: 's_cuota', nombre: 'Máquina · cuota', icon: '💳', monto: 20000, fechaObjetivo: '2027-01-12', recurrencia: 'mensual', cuentaId: rs, guardado: 0, estado: 'activo', creadoEn: '2026-12-10', deudaId: 'd1', tipo: 'fijo' },
      { id: 's_resp', nombre: 'Respaldo', icon: '💰', monto: 100000, fechaObjetivo: '2027-03-31', recurrencia: 'unico', cuentaId: rs, guardado: 25000, estado: 'activo', creadoEn: '2026-12-01', tipo: 'respaldo' },
    ],
    deudas: [{ id: 'd1', nombre: 'Máquina', acreedor: 'Tarjeta mamá', tipo: 'cuotas', montoCuota: 20000, cuotasTotal: 6, cuotasPagadas: 0, montoTotal: 120000, diaVencimiento: 12, proximoVencimiento: '2027-01-12', cuentaId: rs, estado: 'activa', creadaEn: '2026-12-10' }],
    movimientos: mov,
    deficits: [], anulados: [], diasSinIngreso: [],
  };
};

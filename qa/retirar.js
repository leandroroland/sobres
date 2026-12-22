// Retirar plata de un sobre o de la cuota de una deuda: queda libre, la app avisa el efecto y se puede deshacer.
const { start } = require('./lib');
const SEED = require('./seed');
const assert = (ok, msg) => { if (!ok) { console.log('FALLA:', msg); process.exitCode = 1; } else console.log('ok  ', msg); };

(async () => {
  const h = await start({ outDir: process.env.OUT || './qa-out/retirar', time: '2026-12-22T13:00:00-03:00', dark: !!process.env.DARK });
  const p = h.page;
  const s = SEED();
  // Hoy entraron 40.000; la cuota de la deuda ya tiene 12.000 juntados.
  s.movimientos.push({ id: 'ing', tipo: 'ingreso', fecha: '2026-12-22', hora: '12:00', catId: 'k_cortes', catNombre: 'Cortes', cuentaId: 'c_ef', cuentaNombre: 'Efectivo', monto: 40000 });
  s.movimientos.push({ id: 'apc', tipo: 'aporte', fecha: '2026-12-15', hora: '20:00', sobreId: 's_cuota', sobreNombre: 'Máquina · cuota', origenCuentaId: 'c_mp', origenCuentaNombre: 'Mercado Pago', reservaCuentaId: 'c_rs', monto: 12000 });
  const cta = id => s.cuentas.find(c => c.id === id);
  cta('c_ef').saldo += 40000; cta('c_mp').saldo -= 12000; cta('c_rs').saldo += 12000;
  s.sobres.find(x => x.id === 's_cuota').guardado = 12000;
  await h.ev(x => localStorage.setItem('sobres_app_v2', JSON.stringify(x)), s); await h.reload();
  const calc = () => h.ev(() => { const g = gastarHoyCalc(), pl = planReparto(); return { ...g, pend: pendienteGuardarHoy(), arrastre: pl.arrastre, alq: sobreCalc(state.sobres.find(x => x.id === 's_alq')).minimoHoy }; });
  const sobre = async id => (await h.state()).sobres.find(x => x.id === id);
  const cuadra = async t => { const i = await h.invariants(); assert(i.length === 0, 'cuentas cuadran ' + t + ' ' + JSON.stringify(i)); };
  const a = await calc();

  // Sobre
  await h.tab('Plan');
  await h.snap('plan', true);
  assert(await p.$('[data-sobre="s_resp"] .retirar'), 'el botón Retirar está en los sobres con plata');
  await h.click('[data-sobre="s_alq"] .retirar');
  assert(await p.inputValue('#retirar-destino') === 'c_mp', 'propone volver a la cuenta del último aporte');
  await p.click('#retirar-rapidos .chip:has-text("La mitad")');
  assert(/por día de trabajo/.test(await p.textContent('#retirar-efecto')), 'dice cuánto más por día: ' + await p.textContent('#retirar-efecto'));
  assert(/30\.000/.test(await p.textContent('#retirar-btn')), 'el botón dice el monto');
  await h.snap('hoja-sobre');
  await p.click('#retirar-btn'); await p.waitForTimeout(300);
  await h.snap('aviso');
  const b = await calc();
  assert((await sobre('s_alq')).guardado === 30000, 'el sobre queda con la mitad');
  assert(b.retirado === 30000 && b.libre === a.libre + 30000, 'lo retirado queda disponible');
  assert(b.hoy === a.hoy && b.pend === a.pend && b.alq === a.alq, `hoy no se pide de vuelta (${a.pend} → ${b.pend})`);
  assert(b.arrastre === a.arrastre, `el reparto no propone volver a guardarlo (${a.arrastre} → ${b.arrastre})`);
  assert(b.previo === a.previo, 'no se mezcla con lo de días anteriores');
  await cuadra('después de retirar');
  await h.ev(() => abrirDisponible());
  assert(/Retirado de sobres hoy/.test(await p.textContent('#disp-body')), 'Disponible lo muestra');
  await h.snap('disponible'); await h.closeSheets();

  // Una emergencia de 30.000 se paga con lo retirado, no con lo de hoy.
  await h.ev(() => { const c = state.cuentas.find(x => x.id === 'c_mp'); c.saldo -= 30000;
    state.movimientos.push({ id: 'emer', tipo: 'gasto', fecha: todayStr(), hora: '13:05', catId: 'k_ins', catNombre: 'Insumos', cuentaId: 'c_mp', cuentaNombre: 'Mercado Pago', monto: 30000 }); save(); renderAll(); });
  const c = await calc();
  assert(c.hoy === a.hoy && c.retirado === 0 && c.previo === a.previo, 'el gasto sale de lo retirado');

  // Cuota de deuda, entera y más de lo que hay; Deshacer.
  await h.tab('Plan');
  await h.click('.deuda-card .retirar');
  assert(/Máquina/.test(await p.textContent('#retirar-titulo')), 'la hoja nombra la deuda');
  await p.fill('#retirar-monto', '99999');
  assert(/12\.000/.test(await p.textContent('#retirar-btn')) && /se retira eso/.test(await p.textContent('#retirar-efecto')), 'nunca retira más de lo que hay');
  await h.snap('hoja-deuda');
  await p.click('#retirar-btn'); await p.waitForTimeout(300);
  assert((await sobre('s_cuota')).guardado === 0 && !(await p.$('.deuda-card .retirar')), 'la cuota queda vacía y sin botón');
  await cuadra('después de retirar la cuota');
  await p.click('#toast .toast-accion'); await p.waitForTimeout(300);
  assert((await sobre('s_cuota')).guardado === 12000, 'Deshacer devuelve la plata');
  await cuadra('después de deshacer');

  // Desde ⋮, y cancelar "Eliminar" no deja el próximo retiro borrando el sobre.
  const opciones = async () => { await h.ev(() => abrirOpcionesSobre('s_resp')); await p.waitForTimeout(200); };
  await opciones(); await p.click('#sheet-sobre-opciones button:has-text("Eliminar")'); await p.waitForTimeout(200); await h.closeSheets();
  await opciones(); await p.click('#so-retirar-btn'); await p.waitForTimeout(200);
  await p.click('#retirar-rapidos .chip:has-text("Todo")'); await h.snap('respaldo');
  await p.click('#retirar-btn'); await p.waitForTimeout(300);
  assert((await sobre('s_resp'))?.guardado === 0, 'retirar todo vacía el sobre pero no lo elimina');
  await cuadra('al final');

  // Mañana sí se reparte lo que falta.
  await h.setTime('2026-12-23T11:00:00-03:00'); await h.reload();
  assert((await calc()).alq > a.alq, 'desde mañana pide un poco más');
  assert(h.errors.length === 0, 'sin errores JS ' + JSON.stringify(h.errors));
  await h.done();
})();

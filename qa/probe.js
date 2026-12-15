// Pruebas de bordes por función: arranca de un estado sembrado y prueba cada acción.
const { start } = require('./lib');
const SEED = require('./seed');
(async () => {
  const h = await start({ time: '2026-12-15T10:00:00-03:00', outDir: process.env.OUT || './qa-out/probe', dark: !!process.env.DARK });
  const { page } = h;
  const step = async (name, fn) => {
    try { await fn(); const inv = await h.invariants(); h.note(`OK  ${name}  toast="${await h.toast()}"${inv.length ? '  INV: ' + inv.join(' | ') : ''}`); }
    catch (e) { h.note(`ERR ${name}: ${e.message.split('\n')[0]}`); await h.closeSheets(); }
  };
  const seed = async () => { await h.ev(s => { localStorage.clear(); localStorage.setItem('sobres_app_v2', JSON.stringify(s)); }, SEED()); await h.reload(); };
  const S = async () => h.state();
  const cu = (s, n) => s.cuentas.find(c => c.nombre === n);
  const so = (s, n) => s.sobres.find(c => c.nombre === n && c.estado === 'activo');
  await seed();
  await h.snap('seed-home', true);

  await step('editar sobre cambiando su cuenta de reserva (¿mueve la plata?)', async () => {
    await h.click('.sobre-card:has-text("Alquiler") button[aria-label="Opciones del sobre"]');
    await h.click('#sheet-sobre-opciones button:has-text("Editar")');
    await h.select('#sb-cuenta', 'Reserva 2'); await h.click('#sb-submit-btn');
    const s = await S(); h.note(`   Reserva=${cu(s, 'Reserva').saldo} Reserva 2=${cu(s, 'Reserva 2').saldo} guardado=${so(s, 'Alquiler').guardado}`);
  });
  await seed();
  await step('retirar dinero de un sobre', async () => {
    await h.click('.sobre-card:has-text("Alquiler") button[aria-label="Opciones del sobre"]');
    await h.click('#so-retirar-btn'); await h.fill('#retirar-monto', 5000); await h.select('#retirar-destino', 'Efectivo');
    await h.click('#sheet-retirar button.primary');
  });
  await step('eliminar sobre con plata guardada', async () => {
    const a = await S();
    h.nextDialog(true);
    await h.click('.sobre-card:has-text("Cuchillas") button[aria-label="Opciones del sobre"]');
    await h.click('#sheet-sobre-opciones button:has-text("Eliminar")');
    h.note('   ' + await page.textContent('#retirar-info') + ' monto=' + await page.inputValue('#retirar-monto'));
    await h.select('#retirar-destino', 'Efectivo'); await h.click('#sheet-retirar button.primary');
    h.note('   sigue el sobre: ' + (await S()).sobres.some(x => x.nombre === 'Cuchillas'));
    const s = await S(); h.note(`   libre antes ${await h.ev(() => 0)} | Reserva antes ${cu(a, 'Reserva').saldo} después ${cu(s, 'Reserva').saldo}; disponibleLibre=${await h.ev(() => disponibleLibre())}`);
  });
  await seed();
  await step('pagar sobre completo (mensual se renueva)', async () => {
    await h.click('.sobre-card:has-text("Cuchillas") button:has-text("Pagar sobre")');
    const s = await S(); h.note('   ' + s.sobres.filter(x => x.nombre === 'Cuchillas').map(x => `${x.estado} ${x.guardado}/${x.monto} ${x.fechaObjetivo}`).join(' | '));
  });
  await step('anular el pago del sobre mensual (¿queda duplicado?)', async () => {
    await h.tab('Historial');
    const id = await h.ev(() => state.movimientos.find(m => m.tipo === 'pago_sobre').id);
    await h.click(`button[onclick="eliminarMovimiento('${id}')"]`); await h.fill('#an-motivo', 'prueba'); await h.click('#sheet-anular button.primary');
    const s = await S(); h.note('   ' + s.sobres.filter(x => x.nombre === 'Cuchillas').map(x => `${x.estado} ${x.guardado}/${x.monto} ${x.fechaObjetivo}`).join(' | '));
    await h.tab('Inicio');
  });
  await seed();
  await step('anular aporte', async () => {
    await h.tab('Historial');
    const id = await h.ev(() => state.movimientos.find(m => m.tipo === 'aporte').id);
    await h.click(`button[onclick="eliminarMovimiento('${id}')"]`); await h.fill('#an-motivo', 'prueba'); await h.click('#sheet-anular button.primary');
  });
  await step('anular transferencia', async () => {
    const id = await h.ev(() => state.movimientos.find(m => m.tipo === 'transferencia').id);
    await h.click(`button[onclick="eliminarMovimiento('${id}')"]`); await h.fill('#an-motivo', 'prueba'); await h.click('#sheet-anular button.primary');
  });
  await step('anular ajuste', async () => {
    const id = await h.ev(() => state.movimientos.find(m => m.tipo === 'ajuste').id);
    await h.click(`button[onclick="eliminarMovimiento('${id}')"]`); await h.fill('#an-motivo', 'prueba'); await h.click('#sheet-anular button.primary');
  });
  await step('ver anulados', async () => { await h.click('#hf-anulados-btn'); await h.snap('anulados', true); });
  await step('rango de fechas personalizado', async () => {
    await h.click('.chip[data-f="custom"]'); await h.fill('#hist-desde', '2026-12-01'); await page.dispatchEvent('#hist-desde', 'change');
    await h.fill('#hist-hasta', '2026-12-10'); await page.dispatchEvent('#hist-hasta', 'change');
    h.note('   ' + await page.textContent('#hist-resumen'));
    await h.click('.chip[data-f="todo"]');
  });
  await step('editar ingreso cambiando de cuenta', async () => {
    const s0 = await S();
    const id = await h.ev(() => state.movimientos.find(m => m.tipo === 'ingreso').id);
    await h.click(`button[onclick="abrirEditarMov('${id}')"]`); await h.select('#em-cuenta', 'Mercado Pago'); await h.click('#sheet-editar-mov button.primary');
    const s = await S(); h.note(`   Efectivo ${cu(s0, 'Efectivo').saldo}->${cu(s, 'Efectivo').saldo}  MP ${cu(s0, 'Mercado Pago').saldo}->${cu(s, 'Mercado Pago').saldo}`);
  });
  await step('editar gasto y ponerlo en cuenta de reserva (¿permitido?)', async () => {
    const id = await h.ev(() => state.movimientos.find(m => m.tipo === 'gasto').id);
    await h.click(`button[onclick="abrirEditarMov('${id}')"]`);
    const opts = await h.ev(() => [...document.querySelectorAll('#em-cuenta option')].map(o => o.textContent));
    h.note('   cuentas ofrecidas: ' + opts.join(', ')); await h.closeSheets();
  });
  await seed();
  await step('eliminar cuenta con movimientos', async () => {
    await h.tab('Cuentas'); h.nextDialog(true);
    await h.click('.acc-card:has-text("Mercado Pago")'); await h.click('#sheet-cuenta-detalle button:has-text("Eliminar")');
    const s = await S(); h.note(`   cuentas: ${s.cuentas.map(c => c.nombre).join(', ')}; movs que apuntan a cuenta borrada: ${s.movimientos.filter(m => m.cuentaId && !s.cuentas.some(c => c.id === m.cuentaId)).length}`);
  });
  await seed();
  await step('crear cuenta con saldo inicial (¿queda en historial?)', async () => {
    await h.tab('Cuentas'); await h.click('button:has-text("Añadir cuenta")');
    await h.fill('#cu-nombre', 'Ualá'); await h.fill('#cu-saldo', 7000); await h.click('#sheet-cuenta button.primary');
    const s = await S(); h.note('   movimientos de Ualá: ' + s.movimientos.filter(m => m.cuentaNombre === 'Ualá').length);
  });
  await step('transferir con monto mayor al saldo', async () => {
    await h.click('.acc-card:has-text("Ualá")'); await h.click('#sheet-cuenta-detalle button:has-text("Transferir")');
    await h.fill('#tr-monto', 999999); await h.click('#sheet-transferencia button.primary');
    const s = await S(); h.note('   Ualá saldo: ' + cu(s, 'Ualá').saldo);
  });
  await seed();
  await step('hoy no trabajo', async () => {
    await h.tab('Ajustes'); const a = await h.ev(() => minimoHoyTotal());
    await h.click('#hoy-no-trabajo-btn'); const b = await h.ev(() => minimoHoyTotal());
    h.note(`   mínimo hoy ${a} -> ${b}`); await h.click('#hoy-no-trabajo-btn');
  });
  await step('quitar todos los días de trabajo', async () => {
    for (const d of ['Mar', 'Mié', 'Jue', 'Vie', 'Sáb']) await h.click(`#dias-ingreso-picker button:text-is("${d}")`);
    await h.tab('Inicio'); await h.snap('sin-dias', false);
    h.note('   hero sub: ' + await page.textContent('#home-hoy-sub'));
    await h.tab('Ajustes'); for (const d of ['Mar', 'Mié', 'Jue', 'Vie', 'Sáb']) await h.click(`#dias-ingreso-picker button:text-is("${d}")`);
  });
  await step('importar archivo inválido', async () => {
    require('fs').writeFileSync('/tmp/bad.json', '{"hola":1}');
    await page.setInputFiles('#importar-input', '/tmp/bad.json'); await page.waitForTimeout(300);
  });
  await step('pagar última cuota de una deuda', async () => {
    await h.tab('Inicio');
    await h.ev(() => { const d = state.deudas[0]; d.cuotasPagadas = d.cuotasTotal - 1; const s = state.sobres.find(x => x.deudaId === d.id); const c = state.cuentas.find(x => x.id === s.cuentaId); c.saldo += s.monto - s.guardado; state.cuentas[0].saldo -= s.monto - s.guardado; state.movimientos.push({ id: 'seedap', tipo: 'aporte', fecha: todayStr(), sobreId: s.id, sobreNombre: s.nombre, origenCuentaId: state.cuentas[0].id, reservaCuentaId: s.cuentaId, monto: s.monto - s.guardado }); s.guardado = s.monto; save(); renderAll(); });
    await h.click('.deuda-card button:has-text("Pagar cuota")');
    const s = await S(); h.note('   deuda: ' + JSON.stringify(s.deudas.map(d => [d.nombre, d.estado, d.cuotasPagadas])) + ' sobres cuota activos: ' + s.sobres.filter(x => x.deudaId && x.estado === 'activo').length);
  });
  await seed();
  await step('pagar sobre que arrastra déficit (no debe sumar plata)', async () => {
    await h.ev(() => { const s = state.sobres.find(x => x.nombre === 'Alquiler'); const c = state.cuentas.find(x => x.id === s.cuentaId);
      c.saldo -= s.guardado; state.movimientos = state.movimientos.filter(m => m.sobreId !== s.id);
      s.guardado = -50000; s.deficitInicial = 50000; state.cuentas.find(x => x.nombre === 'Mercado Pago').saldo += 60000;
      state.movimientos = state.movimientos.map(m => m); save(); renderAll(); });
    const a = await S();
    await h.click('.sobre-card:has-text("Alquiler") button[aria-label="Opciones del sobre"]'); await h.closeSheets();
    await h.ev(() => pagarSobre(state.sobres.find(x => x.nombre === 'Alquiler' && x.estado === 'activo').id));
    h.note('   ' + await page.textContent('#df-info'));
    await h.click('#df-pendiente-btn');
    const s = await S(); h.note(`   Reserva ${cu(a, 'Reserva').saldo} -> ${cu(s, 'Reserva').saldo}; nuevo: ${s.sobres.filter(x => x.nombre === 'Alquiler').map(x => x.estado + ' ' + x.guardado).join(' | ')}`);
  });
  await step('anular ese pago con déficit', async () => {
    await h.tab('Historial');
    const id = await h.ev(() => state.movimientos.find(m => m.tipo === 'pago_sobre').id);
    await h.click(`button[onclick="eliminarMovimiento('${id}')"]`); await h.fill('#an-motivo', 'prueba'); await h.click('#sheet-anular button.primary');
    const s = await S(); h.note(`   ${s.sobres.filter(x => x.nombre === 'Alquiler').map(x => x.estado + ' ' + x.guardado).join(' | ')}`);
    await h.tab('Inicio');
  });
  await step('pagar cuota y anular (deuda vuelve atrás)', async () => {
    await h.ev(() => { const s = state.sobres.find(x => x.deudaId); s.guardado = 20000; state.cuentas.find(c => c.id === s.cuentaId).saldo += 20000;
      state.cuentas.find(c => c.nombre === 'Mercado Pago').saldo -= 20000;
      state.movimientos.push({ id: 'apq', tipo: 'aporte', fecha: todayStr(), hora: '10:00', sobreId: s.id, sobreNombre: s.nombre, origenCuentaId: 'c_mp', reservaCuentaId: s.cuentaId, monto: 20000 }); save(); renderAll(); });
    await h.click('.deuda-card button:has-text("Pagar cuota")');
    let s = await S(); h.note('   tras pagar: ' + JSON.stringify(s.deudas.map(d => [d.cuotasPagadas, d.proximoVencimiento])));
    await h.tab('Historial');
    const id = await h.ev(() => state.movimientos.find(m => m.tipo === 'pago_sobre').id);
    await h.click(`button[onclick="eliminarMovimiento('${id}')"]`); await h.fill('#an-motivo', 'prueba'); await h.click('#sheet-anular button.primary');
    s = await S(); h.note('   tras anular: ' + JSON.stringify(s.deudas.map(d => [d.cuotasPagadas, d.proximoVencimiento])) + ' sobres cuota: ' + s.sobres.filter(x => x.deudaId).map(x => x.estado + ' ' + x.guardado + ' ' + x.fechaObjetivo).join(' | '));
    await h.tab('Inicio');
  });
  await step('borrar todos los datos', async () => {
    await h.tab('Ajustes'); h.nextDialog(true); await h.click('button:has-text("Borrar todos")');
    const s = await S(); h.note(`   cuentas=${s.cuentas.length} movs=${s.movimientos.length} deficits=${JSON.stringify(s.deficits)} anulados=${(s.anulados || []).length} diasSinIngreso=${JSON.stringify(s.diasSinIngreso)}`);
  });
  h.note('ERRORES JS: ' + JSON.stringify(h.errors));
  require('fs').writeFileSync(h.outDir + '/log.txt', h.log.join('\n'));
  await h.done();
})();

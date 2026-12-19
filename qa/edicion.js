// Editar deudas y sobres, y cambiar de dónde salió un gasto, sin que los saldos dejen de cuadrar.
const { start } = require('./lib');
const SEED = require('./seed');
(async () => {
  const h = await start({ time: '2026-12-15T10:00:00-03:00', outDir: process.env.OUT || './qa-out/edicion', dark: !!process.env.DARK });
  const { page } = h;
  let fallas = 0;
  const step = async (name, fn) => {
    try { await fn(); const inv = await h.invariants(); if (inv.length) fallas++; h.note(`OK  ${name}  toast="${await h.toast()}"${inv.length ? '  INV: ' + inv.join(' | ') : ''}`); }
    catch (e) { fallas++; h.note(`ERR ${name}: ${e.message.split('\n')[0]}`); await h.closeSheets(); }
  };
  const check = (c, m) => { if (!c) throw new Error('FALLA: ' + m); };
  const S = () => h.state();
  const s0 = SEED();
  // La cuota de la máquina ya tiene 8.000 guardados.
  s0.sobres.find(s => s.id === 's_cuota').guardado = 8000;
  s0.cuentas.find(c => c.id === 'c_rs').saldo += 8000;
  s0.cuentas.find(c => c.id === 'c_mp').saldo -= 8000;
  s0.movimientos.push({ id: 'ap_cuota', tipo: 'aporte', fecha: '2026-12-14', hora: '20:00', sobreId: 's_cuota', sobreNombre: 'Máquina · cuota', origenCuentaId: 'c_mp', origenCuentaNombre: 'Mercado Pago', reservaCuentaId: 'c_rs', monto: 8000 });
  s0.sobres.push({ id: 's_ins', nombre: 'Insumos', icon: '🧴', monto: 40000, fechaObjetivo: '2026-12-31', recurrencia: 'mensual', cuentaId: 'c_rs2', guardado: 0, estado: 'activo', creadoEn: '2026-12-01', tipo: 'operacion', consumo: true, catId: 'k_ins', usadoCiclo: 0 });
  await h.ev(s => { localStorage.clear(); localStorage.setItem('sobres_app_v2', JSON.stringify(s)); }, s0);
  await h.reload();

  await step('editar deuda: cuota, cuotas, pagadas, vencimiento, categoría y cuenta', async () => {
    await h.click('.deuda-card:has-text("Máquina") button[aria-label="Opciones de la deuda"]'); await h.click('#sheet-deuda-opciones button:has-text("Editar")');
    check(await page.inputValue('#dd-nombre') === 'Máquina' && await page.inputValue('#dd-cuota') === '20000', 'no cargó los datos');
    await h.fill('#dd-nombre', 'Máquina Wahl'); await h.fill('#dd-monto-total', ''); await h.fill('#dd-total', 5); await h.fill('#dd-cuota', 22000);
    await h.fill('#dd-pagadas', 1); await h.fill('#dd-vence', '2027-01-15');
    await h.select('#dd-cat', 'k_ins'); await h.select('#dd-cuenta', 'Reserva 2');
    await h.click('#dd-submit-btn');
    const s = await S(), d = s.deudas.find(x => x.id === 'd1'), so = s.sobres.find(x => x.deudaId === 'd1' && x.estado === 'activo');
    check(d.nombre === 'Máquina Wahl' && d.montoCuota === 22000 && d.cuotasTotal === 5 && d.cuotasPagadas === 1 && d.proximoVencimiento === '2027-01-15' && d.catId === 'k_ins' && d.diaVencimiento === 15, JSON.stringify(d));
    check(so.monto === 22000 && so.fechaObjetivo === '2027-01-15' && so.cuentaId === 'c_rs2' && so.guardado === 8000 && so.nombre === 'Máquina Wahl · cuota', JSON.stringify(so));
    check(s.cuentas.find(c => c.id === 'c_rs2').saldo === 8000, 'la plata no se mudó');
    h.note('   ' + (await page.textContent('.deuda-card')).replace(/\s+/g, ' ').trim());
  });
  await step('editar deuda con tarjeta: la próxima cuota respeta las ya pagadas', async () => {
    await h.click('.deuda-card button[aria-label="Opciones de la deuda"]'); await h.click('#sheet-deuda-opciones button:has-text("Editar")');
    await page.evaluate(() => { document.getElementById('dd-tarjeta').open = true; }); await h.fill('#dd-compra', '2026-10-10'); await h.fill('#dd-cierre', 25); await h.fill('#dd-dia-vence', 5);
    await page.dispatchEvent('#dd-dia-vence', 'input');
    h.note('   ' + await page.textContent('#dd-preview') + ' → ' + await page.inputValue('#dd-vence'));
    check(await page.inputValue('#dd-vence') === '2026-12-05', 'esperaba 5/12 (primera 5/11 + 1 pagada)');
    await h.closeSheets();
  });
  await step('nueva deuda después de editar: el formulario vuelve a "nueva"', async () => {
    await h.menu('Deuda en cuotas');
    check(await page.textContent('#dd-titulo') === 'Nueva deuda en cuotas' && await page.inputValue('#dd-nombre') === '', 'quedó en modo edición');
    await h.closeSheets();
  });
  await step('editar sobre: cambiar monto, fecha y cuenta mueve la plata', async () => {
    await h.click('.sobre-card:has-text("Alquiler") button[aria-label="Opciones del sobre"]');
    await h.click('#sheet-sobre-opciones button:has-text("Editar")');
    await h.fill('#sb-monto', 320000); await h.fill('#sb-fecha-objetivo', '2027-01-12'); await h.select('#sb-cuenta', 'Reserva 2');
    await h.fill('#sb-gracia', 5);
    await h.click('#sb-submit-btn');
    const s = (await S()).sobres.find(x => x.id === 's_alq');
    check(s.monto === 320000 && s.cuentaId === 'c_rs2' && s.graciaDias === 5, JSON.stringify(s));
  });
  await step('un gasto ya cargado pasa a salir del sobre Insumos', async () => {
    await h.ev(() => { const c = state.cuentas.find(x => x.id === 'c_mp'); const s = state.sobres.find(x => x.id === 's_ins'); const r = state.cuentas.find(x => x.id === s.cuentaId);
      s.guardado = 30000; r.saldo += 30000; c.saldo -= 30000;
      state.movimientos.push({ id: 'ap_ins', tipo: 'aporte', fecha: '2026-12-15', hora: '08:00', sobreId: 's_ins', sobreNombre: 'Insumos', origenCuentaId: 'c_mp', reservaCuentaId: r.id, monto: 30000 });
      state.movimientos.push({ id: 'g_ins', tipo: 'gasto', fecha: '2026-12-15', hora: '09:00', catId: 'k_ins', catNombre: 'Insumos', cuentaId: 'c_ef', cuentaNombre: 'Efectivo', monto: 12000 });
      state.cuentas.find(x => x.id === 'c_ef').saldo -= 12000; save(); renderAll(); });
    const libre0 = await h.ev(() => disponibleLibre());
    await h.tab('Historial');
    await h.click(`[onclick="abrirEditarMov('g_ins')"]`);
    await h.select('#em-fuente', 's_ins'); await h.click('#sheet-editar-mov button.primary');
    const s = await S(), ins = s.sobres.find(x => x.id === 's_ins');
    const g = s.movimientos.find(m => m.reemplazaA === 'g_ins');
    check(g && g.sobreId === 's_ins' && g.retiroId && ins.guardado === 18000 && ins.usadoCiclo === 12000, JSON.stringify({ g, ins }));
    const libre = await h.ev(() => disponibleLibre());
    h.note(`   libre ${libre0} → ${libre} (vuelven los 12.000 que pagó el sobre)`);
    check(Math.abs(libre - libre0 - 12000) < 0.01, 'libre');
  });
  await step('corregir ese gasto enlazado: monto 15.000 y sigue del sobre', async () => {
    const id = await h.ev(() => state.movimientos.find(m => m.reemplazaA === 'g_ins').id);
    await h.click(`[onclick="abrirEditarMov('${id}')"]`);
    check(await page.inputValue('#em-fuente') === 's_ins', 'no muestra el sobre actual');
    await h.fill('#em-monto', 15000); await h.click('#sheet-editar-mov button.primary');
    const ins = (await S()).sobres.find(x => x.id === 's_ins');
    check(ins.guardado === 15000 && ins.usadoCiclo === 15000, JSON.stringify(ins));
  });
  await step('pasar el gasto Comida a cuotas: se anula al guardar la deuda', async () => {
    const id = await h.ev(() => state.movimientos.find(m => m.tipo === 'gasto' && m.catId === 'k_comida').id);
    const ef0 = (await S()).cuentas.find(c => c.id === 'c_ef').saldo;
    await h.click(`[onclick="abrirEditarMov('${id}')"]`);
    await h.select('#em-fuente', '__cuotas'); await h.click('#sheet-editar-mov button.primary');
    check((await h.openSheets()).includes('sheet-deuda'), 'no abrió la deuda');
    check(await page.inputValue('#dd-cat') === 'k_comida', 'categoría');
    await h.fill('#dd-cuota', 3000); await h.fill('#dd-total', 2); await h.fill('#dd-vence', '2027-01-10'); await h.select('#dd-cuenta', 'Reserva');
    await h.click('#dd-submit-btn');
    const s = await S();
    check(!s.movimientos.some(m => m.id === id) && s.anulados.some(m => m.id === id), 'el gasto no se anuló');
    check(s.cuentas.find(c => c.id === 'c_ef').saldo === ef0 + 6000, 'no volvió la plata');
    const d = s.deudas.find(x => x.compra && x.compra.monto === 6000);
    check(d && d.catId === 'k_comida', 'deuda sin compra');
    check((await h.openSheets()).length === 0, 'hojas abiertas');
    await h.tab('Inicio');
  });
  await h.snap('final', true);
  h.note(`\nFALLAS: ${fallas}  ERRORES JS: ${JSON.stringify(h.errors)}`);
  await h.done();
  process.exit(fallas || h.errors.length ? 1 : 0);
})();

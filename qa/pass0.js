// Pasada inicial: un barbero arranca de cero y usa todas las funciones.
const { start } = require('./lib');
(async () => {
  const h = await start({ time: '2026-12-15T10:00:00-03:00', outDir: '' + (process.env.OUT || "./qa-out/pass0") + '' });
  const { page } = h;
  const step = async (name, fn) => {
    try { await fn(); const inv = await h.invariants(); h.note(`OK  ${name}  toast="${await h.toast()}"${inv.length ? '  INV: ' + inv.join(' | ') : ''}`); }
    catch (e) { h.note(`ERR ${name}: ${e.message.split('\n')[0]}`); await h.closeSheets(); }
  };
  await h.snap('home-vacio', true);

  // Cuentas
  await step('crear cuenta Mercado Pago', async () => {
    await h.tab('Cuentas'); await h.click('button:has-text("Añadir cuenta")');
    await h.fill('#cu-nombre', 'Mercado Pago'); await h.fill('#cu-saldo', 50000); await h.select('#cu-funcion', 'digital');
    await h.click('#sheet-cuenta button.primary');
  });
  await step('crear cuenta Reserva Brubank', async () => {
    await h.click('button:has-text("Añadir cuenta")');
    await h.fill('#cu-nombre', 'Brubank reserva'); await h.fill('#cu-saldo', 0); await h.select('#cu-funcion', 'reserva');
    await h.click('#sheet-cuenta button.primary');
  });
  await step('ajustar saldo efectivo con motivo', async () => {
    await h.click('.acc-card:has-text("Efectivo")'); await h.click('#sheet-cuenta-detalle button:has-text("Editar cuenta")');
    await h.fill('#ec-saldo', 20000); await h.click('#sheet-editar-cuenta button.primary');
    h.note('   sin motivo -> ' + await h.toast());
    await h.fill('#ec-motivo', 'Conté la caja'); await h.click('#sheet-editar-cuenta button.primary');
  });
  await h.snap('cuentas', true);

  // Categorías
  for (const [t, n] of [['gasto', 'Comida'], ['gasto', 'Nafta moto'], ['gasto', 'Insumos'], ['ingreso', 'Cortes'], ['ingreso', 'Propinas']]) {
    await step(`categoría ${t} ${n}`, async () => {
      await h.menu(t === 'gasto' ? 'De gasto' : 'De ingreso');
      await h.fill('#cat-nombre', n); await h.click('#sheet-categoria button.primary');
    });
  }
  await h.tab('Inicio');

  // Ingresos
  await step('ingreso por keypad Cortes 45000 efectivo', async () => {
    await h.click('#seg-ingreso'); await h.click('.cat-card:has-text("Cortes")');
    for (const d of ['4', '5', '000']) await h.click(`#sheet-keypad button:text-is("${d}")`);
    await h.select('#kp-cuenta', 'Efectivo'); await h.click('#kp-confirm-btn');
  });
  await step('ingreso rápido 30000 a MP', async () => {
    await h.menu('Ingreso'); await h.select('#ic-cuenta', 'Mercado Pago'); await h.fill('#ic-monto', 30000);
    await h.click('#sheet-ingreso-cuenta button.primary');
  });

  // Sobres
  const sobres = [
    ['Alquiler', 'fijo', 300000, '2027-01-10', 'mensual'],
    ['Cuchillas', 'operacion', 40000, '2026-12-30', 'unico'],
    ['Local Necochea 1124', 'meta', 2000000, '2027-06-30', 'unico'],
    ['Fondo respaldo', 'respaldo', 100000, '2027-03-31', 'unico'],
  ];
  for (const [n, t, m, f, r] of sobres) {
    await step(`sobre ${n}`, async () => {
      await h.menu('Sobre');
      await h.fill('#sb-nombre', n); await h.select('#sb-tipo', t); await h.fill('#sb-monto', m);
      await h.fill('#sb-fecha-objetivo', f); await h.select('#sb-recurrencia', r); await h.select('#sb-cuenta', 'Brubank reserva');
      await h.click('#sb-submit-btn');
    });
  }
  await h.snap('home-con-sobres', true);

  await step('aportar mínimo sugerido a Alquiler', async () => {
    await h.click('.sobre-card:has-text("Alquiler") button:has-text("Aportar")');
    h.note('   info: ' + await page.textContent('#aportar-info') + ' | monto sugerido: ' + await page.inputValue('#aportar-monto'));
    await h.select('#aportar-origen', 'Efectivo'); await h.click('#sheet-aportar button.primary');
  });
  await step('aportar más que el saldo (debe fallar)', async () => {
    await h.click('.sobre-card:has-text("Cuchillas") button:has-text("Aportar")');
    await h.fill('#aportar-monto', 999999); await h.click('#sheet-aportar button.primary');
    h.note('   -> ' + await h.toast()); await h.closeSheets();
  });
  await step('aportar 20000 a Fondo respaldo desde MP', async () => {
    await h.click('.sobre-card:has-text("Fondo respaldo") button:has-text("Aportar")');
    await h.select('#aportar-origen', 'Mercado Pago'); await h.fill('#aportar-monto', 20000); await h.click('#sheet-aportar button.primary');
  });

  // Gastos
  await step('gasto keypad Comida 5000', async () => {
    await h.click('#seg-gasto'); await h.click('.cat-card:has-text("Comida")');
    for (const d of ['5', '000']) await h.click(`#sheet-keypad button:text-is("${d}")`);
    await h.fill('#kp-nota', 'almuerzo'); await h.click('#kp-confirm-btn');
  });
  await step('gasto suelto Insumos 12000 con nota', async () => {
    await h.menu('Gasto'); await h.select('#kp-cat', '');
    for (const d of ['1', '2', '000']) await h.click(`#sheet-keypad button:text-is("${d}")`);
    await h.select('#kp-cuenta', 'Mercado Pago'); await h.fill('#kp-nota', 'gel y talco'); await h.click('#kp-confirm-btn');
  });
  await step('gasto que deja la cuenta en negativo', async () => {
    await h.menu('Gasto');
    for (const d of ['5', '0', '0', '000']) await h.click(`#sheet-keypad button:text-is("${d}")`);
    await h.select('#kp-cuenta', 'Efectivo'); await h.click('#kp-confirm-btn');
    const s = await h.state(); h.note('   saldo Efectivo: ' + s.cuentas.find(c => c.nombre === 'Efectivo').saldo);
  });
  await step('anular ese gasto con motivo', async () => {
    await h.tab('Historial');
    const id = await h.ev(() => state.movimientos.find(m => m.monto === 500000).id);
    await h.anular(id);
    await h.click('#sheet-anular button.primary'); h.note('   sin motivo -> ' + await h.toast());
    await h.fill('#an-motivo', 'Me equivoqué de monto'); await h.click('#sheet-anular button.primary');
  });
  await h.tab('Inicio');

  // Deuda
  await step('deuda tarjeta mamá 6 cuotas', async () => {
    await h.menu('Deuda en cuotas');
    await h.fill('#dd-nombre', 'Máquina de corte'); await h.fill('#dd-acreedor', 'Tarjeta mamá');
    await page.evaluate(() => { document.getElementById('dd-tarjeta').open = true; }); await h.fill('#dd-compra', '2026-12-10'); await page.fill('#dd-cierre', '5'); await page.dispatchEvent('#dd-cierre', 'input');
    await page.fill('#dd-dia-vence', '12'); await page.dispatchEvent('#dd-dia-vence', 'input');
    await page.fill('#dd-monto-total', '120000'); await page.dispatchEvent('#dd-monto-total', 'input');
    await page.fill('#dd-total', '6'); await page.dispatchEvent('#dd-total', 'input');
    h.note('   preview: ' + await page.textContent('#dd-preview') + ' cuota=' + await page.inputValue('#dd-cuota') + ' vence=' + await page.inputValue('#dd-vence'));
    await h.select('#dd-cuenta', 'Brubank reserva'); await h.click('#sheet-deuda button.primary');
  });
  await step('deuda Go Cuotas sin tarjeta', async () => {
    await h.menu('Deuda en cuotas');
    await h.fill('#dd-nombre', 'Zapatillas'); await h.fill('#dd-acreedor', 'Go Cuotas'); await h.fill('#dd-cuota', 15000);
    await h.fill('#dd-total', 4); await h.fill('#dd-pagadas', 1); await h.fill('#dd-vence', '2026-12-20');
    await h.select('#dd-cuenta', 'Brubank reserva'); await h.click('#sheet-deuda button.primary');
  });
  await h.snap('home-con-deudas', true);

  // Transferencia
  await step('transferir MP -> Efectivo 10000', async () => {
    await h.tab('Cuentas'); await h.click('.acc-card:has-text("Mercado Pago")');
    await h.click('#sheet-cuenta-detalle button:has-text("Transferir")');
    await h.select('#tr-destino', 'Efectivo'); await h.fill('#tr-monto', 10000); await h.click('#sheet-transferencia button.primary');
  });
  await step('transferir a cuenta de reserva (¿debería permitirlo?)', async () => {
    await h.click('.acc-card:has-text("Mercado Pago")'); await h.click('#sheet-cuenta-detalle button:has-text("Transferir")');
    const ops = await h.ev(() => [...document.querySelectorAll('#tr-destino option')].map(o => o.textContent));
    h.note('   destinos ofrecidos: ' + ops.join(', ')); await h.closeSheets();
  });
  await h.snap('cuentas-2', true);

  // Historial
  await h.tab('Historial');
  await h.snap('historial', true);
  await step('filtros historial', async () => {
    await h.click('#hist-mas-filtros summary');
    await h.select('#hf-tipo', 'gasto'); h.note('   gastos: ' + await page.textContent('#hist-resumen'));
    await h.select('#hf-tipo', ''); await h.fill('#hf-texto', 'gel'); await page.dispatchEvent('#hf-texto', 'input');
    h.note('   texto gel: ' + await page.textContent('#hist-resumen'));
    await h.click('button:has-text("Limpiar filtros")'); await h.click('.chip[data-f="hoy"]'); h.note('   hoy: ' + await page.textContent('#hist-resumen'));
    await h.click('.chip[data-f="todo"]');
  });
  await step('editar gasto Comida a 6500', async () => {
    const id = await h.ev(() => state.movimientos.find(m => m.catNombre === 'Comida').id);
    await h.click(`[onclick="abrirEditarMov('${id}')"]`); await h.fill('#em-monto', 6500); await h.click('#sheet-editar-mov button.primary');
  });
  await step('exportar CSV', async () => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#hist-mas-exportar summary').then(() => page.click('button:has-text("CSV")'))]);
    const p = h.outDir + '/' + d.suggestedFilename(); await d.saveAs(p); h.note('   ' + p + '\n' + require('fs').readFileSync(p, 'utf8').split('\n').slice(0, 3).join('\n'));
  });
  await step('resumen texto', async () => { h.note('   ' + (await h.ev(() => resumenTexto())).replace(/\n/g, ' / ')); });

  // Calendario
  await h.tab('Inicio');
  await step('calendario sobre', async () => {
    await h.click('.sobre-card:has-text("Cuchillas") button[aria-label="Opciones del sobre"]'); await h.click('#sheet-sobre-opciones button:has-text("Ver calendario")'); await h.snap('calendario'); await h.closeSheets();
  });

  // Día siguiente / vencimientos
  await step('pasa al 2026-12-21 (lunes, sin ingreso)', async () => { await h.setTime('2026-12-21T10:00:00-03:00'); await h.reload(); });
  await h.snap('home-lunes', true);
  await step('pasa al 2027-01-11 (alquiler vencido)', async () => { await h.setTime('2027-01-11T10:00:00-03:00'); await h.reload(); });
  await h.snap('home-vencido', true);
  await step('pagar Alquiler vencido con déficit: cubrir con respaldo', async () => {
    await h.click('.sobre-card:has-text("Alquiler") button:has-text("Pagar igual")');
    h.note('   ' + await page.textContent('#df-info'));
    await h.click('#sheet-deficit button:has-text("fondo de respaldo")');
  });
  await h.snap('home-tras-pago', true);
  await step('extender fecha de Cuchillas vencido', async () => {
    h.nextDialog('2027-01-30'); await h.click('.sobre-card:has-text("Cuchillas") button:has-text("Extender")');
  });

  // Exportar / importar JSON completo
  await h.tab('Ajustes');
  await h.snap('ajustes', true);
  await step('export/import roundtrip', async () => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Exportar datos")')]);
    const p = h.outDir + '/backup.json'; await d.saveAs(p);
    const antes = await h.state();
    h.nextDialog(true); await page.setInputFiles('#importar-input', p); await page.waitForTimeout(500);
    const despues = await h.state();
    h.note('   igual tras importar: ' + (JSON.stringify(antes) === JSON.stringify(despues)));
  });
  await step('recarga conserva datos', async () => { const a = await h.state(); await h.reload(); h.note('   igual: ' + (JSON.stringify(a) === JSON.stringify(await h.state()))); });

  const s = await h.state();
  h.note('CUENTAS: ' + s.cuentas.map(c => `${c.nombre}=${c.saldo}`).join(', '));
  h.note('SOBRES: ' + s.sobres.map(x => `${x.nombre}[${x.estado}] ${x.guardado}/${x.monto} ${x.fechaObjetivo}`).join(' | '));
  h.note('DEUDAS: ' + (s.deudas || []).map(d => `${d.nombre} ${d.cuotasPagadas}/${d.cuotasTotal} prox ${d.proximoVencimiento}`).join(' | '));
  h.note('ERRORES JS: ' + JSON.stringify(h.errors));
  require('fs').writeFileSync(h.outDir + '/log.txt', h.log.join('\n'));
  await h.done();
})();

// Gastos enlazados a sobres y deudas, y gastos recurrentes (gracia, monto aproximado, consumo mensual).
const { start } = require('./lib');
const SEED = require('./seed');
(async () => {
  const h = await start({ time: '2026-12-15T10:00:00-03:00', outDir: process.env.OUT || './qa-out/recurrentes', dark: !!process.env.DARK });
  const { page } = h;
  let fallas = 0;
  const step = async (name, fn) => {
    try { await fn(); const inv = await h.invariants(); if (inv.length) fallas++; h.note(`OK  ${name}  toast="${await h.toast()}"${inv.length ? '  INV: ' + inv.join(' | ') : ''}`); }
    catch (e) { fallas++; h.note(`ERR ${name}: ${e.message.split('\n')[0]}`); await h.closeSheets(); }
  };
  const check = (cond, msg) => { if (!cond) throw new Error('FALLA: ' + msg); };
  const S = () => h.state();
  const so = (s, n) => s.sobres.find(c => c.nombre === n && c.estado === 'activo');
  const cu = (s, n) => s.cuentas.find(c => c.nombre === n);
  await h.ev(s => { localStorage.clear(); localStorage.setItem('sobres_app_v2', JSON.stringify(s)); }, SEED());
  await h.reload();

  const crearSobre = async ({ menu = 'Sobre', nombre, tipo, monto, fecha, rec, uso, cat, cada, gracia, estimado }) => {
    await h.menu(menu);
    await h.fill('#sb-nombre', nombre);
    if (tipo) await h.select('#sb-tipo', tipo);
    await h.fill('#sb-monto', monto); await h.fill('#sb-fecha-objetivo', fecha);
    if (uso) await h.select('#sb-uso', uso);
    if (rec) await h.select('#sb-recurrencia', rec);
    await h.select('#sb-cuenta', 'Reserva');
    if (cat) await h.select('#sb-cat', cat);
    if (cada) await h.fill('#sb-cada-dias', cada);
    if (gracia) await h.fill('#sb-gracia', gracia);
    if (estimado) await page.check('#sb-estimado');
    await h.click('#sb-submit-btn');
  };
  const teclear = async (n) => { for (const d of String(n)) await page.click(`#sheet-keypad .keypad button:text-is("${d}")`); };

  await step('crear Nafta: se va gastando, 30.000 por mes, categoría Nafta moto, cada 18 días', async () => {
    await crearSobre({ nombre: 'Nafta', tipo: 'operacion', monto: 30000, fecha: '2026-12-31', uso: 'consumo', cat: 'k_nafta', cada: 18 });
    const s = so(await S(), 'Nafta');
    check(s && s.consumo && s.recurrencia === 'mensual' && s.catId === 'k_nafta' && s.cadaDias === 18, JSON.stringify(s));
  });
  await step('aportar 15.000 a Nafta', async () => {
    await h.click('.sobre-card:has-text("Nafta") button:has-text("Aportar")');
    await h.fill('#aportar-monto', 15000); await h.select('#aportar-origen', 'Mercado Pago'); await h.click('#sheet-aportar button.primary');
  });
  let libreAntes;
  await step('cargar nafta 15.000 desde la categoría: sale del sobre solo', async () => {
    libreAntes = await h.ev(() => disponibleLibre());
    await h.click('.cat-card:has-text("Nafta moto")');
    const fuente = await page.inputValue('#kp-fuente');
    h.note('   sale de (auto): ' + await page.$eval('#kp-fuente', e => e.selectedOptions[0].textContent) + ' | ' + await page.textContent('#kp-fuente-hint'));
    await h.select('#kp-cuenta', 'Efectivo');
    await teclear(15000); await page.fill('#kp-nota', 'YPF'); await h.click('#kp-confirm-btn');
    const s = await S(), n = so(s, 'Nafta');
    const g = s.movimientos.find(m => m.tipo === 'gasto' && m.sobreId === n.id);
    const r = s.movimientos.find(m => m.id === g.retiroId);
    check(fuente === n.id, 'fuente no se preseleccionó');
    check(n.guardado === 0 && n.usadoCiclo === 15000, `guardado ${n.guardado} usado ${n.usadoCiclo}`);
    check(r && r.monto === 15000 && r.gastoId === g.id && g.descripcion === 'YPF', 'retiro/nota');
    const libre = await h.ev(() => disponibleLibre());
    check(Math.abs(libre - libreAntes) < 0.01, `libre cambió ${libreAntes} → ${libre}`);
    const c = await h.ev(id => sobreCalc(state.sobres.find(s => s.id === id)), n.id);
    h.note(`   libre igual (${libre}); Nafta falta ${c.faltante} (tope 30.000 - usado 15.000)`);
    check(c.faltante === 15000, 'faltante');
  });
  await h.snap('nafta-tras-carga', true);
  await step('segunda carga 20.000 con el sobre vacío: sale de la plata libre', async () => {
    await h.click('.sobre-card:has-text("Nafta") button:has-text("Registrar gasto")');
    await h.select('#kp-cuenta', 'Efectivo'); await teclear(20000); await h.click('#kp-confirm-btn');
    const n = so(await S(), 'Nafta');
    check(n.usadoCiclo === 35000, 'usado ' + n.usadoCiclo);
    h.note('   ' + await page.textContent('.sobre-card:has-text("Nafta") .consumo-row'));
  });
  await step('anular la primera carga: se anula también su retiro', async () => {
    await h.tab('Historial');
    await h.snap('historial-enlazado', true);
    const id = await h.ev(() => state.movimientos.find(m => m.tipo === 'gasto' && m.retiroId).id);
    const editable = await page.$(`[onclick="abrirEditarMov('${id}')"]`);
    check(editable, 'un gasto enlazado se puede corregir (anula y recarga enlazado)');
    await h.anular(id); await h.fill('#an-motivo', 'prueba'); await h.click('#sheet-anular button.primary');
    const s = await S(), n = so(s, 'Nafta');
    check(!s.movimientos.some(m => m.gastoId === id), 'el retiro sigue');
    check(s.anulados.filter(m => m.id === id || m.gastoId === id).length === 2, 'faltan anulados');
    check(n.guardado === 15000 && n.usadoCiclo === 20000, `guardado ${n.guardado} usado ${n.usadoCiclo}`);
    await h.tab('Inicio');
  });

  await step('gasto recurrente Internet 14.000, vence el 3, 7 días de gracia', async () => {
    await crearSobre({ menu: 'Sobre', rec: 'mensual', nombre: 'Internet móvil', monto: 14000, fecha: '2026-12-03', gracia: 7 });
    const s = so(await S(), 'Internet móvil');
    check(s.recurrencia === 'mensual' && s.graciaDias === 7 && !s.consumo, JSON.stringify(s));
    h.note('   aviso: ' + (await page.textContent('#home-avisos')).replace(/\s+/g, ' ').trim());
  });
  await step('monotributo con monto aproximado', async () => {
    await crearSobre({ menu: 'Sobre', rec: 'mensual', nombre: 'Monotributo', monto: 40000, fecha: '2026-12-20', estimado: true });
    check(so(await S(), 'Monotributo').estimado === true, 'estimado');
  });
  await step('el 8/12 Internet está en gracia', async () => {
    await h.setTime('2026-12-08T10:00:00-03:00'); await h.reload();
    const t = (await page.textContent('#home-avisos')).replace(/\s+/g, ' ');
    h.note('   ' + t.trim());
    check(/sigue andando hasta el/.test(t), 'no muestra gracia');
  });
  await h.snap('avisos-en-gracia');
  await step('el 15/12 pasó la gracia; pagar Internet desde el aviso con plata libre', async () => {
    await h.setTime('2026-12-15T10:00:00-03:00'); await h.reload();
    check(/pasó la gracia/.test(await page.textContent('#home-avisos')), 'no avisa corte');
    await h.click('#home-avisos .list-row:has-text("Internet")');
    check(await page.isVisible('#screen-plan.active'), 'el aviso no lleva a Plan');
    await page.waitForTimeout(400);
    await h.click('.sobre-card:has-text("Internet") button:has-text("Pagar")');
    h.note('   ' + await page.textContent('#df-info'));
    await h.click('#sheet-deficit button:has-text("Cubrir con esta cuenta")');
    const s = await S(), r = so(s, 'Internet móvil');
    check(r && r.fechaObjetivo === '2027-01-03' && r.graciaDias === 7, 'renovado sin gracia: ' + JSON.stringify(r));
  });
  await h.snap('tras-pagar-internet', true);
  await step('pagar Monotributo: confirma el monto real (35.000) y devuelve lo que sobró', async () => {
    await h.click('.sobre-card:has-text("Monotributo") button:has-text("Aportar")');
    await h.fill('#aportar-monto', 40000); await h.select('#aportar-origen', 'Mercado Pago'); await h.click('#sheet-aportar button.primary');
    h.nextDialog('35000');
    await h.click('.sobre-card:has-text("Monotributo") button:has-text("Pagar")');
    const s = await S(), r = so(s, 'Monotributo');
    const pago = s.movimientos.filter(m => m.tipo === 'pago_sobre' && m.sobreNombre === 'Monotributo').pop();
    check(pago.monto === 35000, 'pagó ' + pago.monto);
    check(r.monto === 35000 && r.estimado, 'el próximo arranca con el último monto real');
  });

  await step('compra en cuotas desde la categoría: crea la deuda enlazada', async () => {
    const n0 = (await S()).movimientos.length;
    await h.click('.cat-card:has-text("Comida")');
    await teclear(90000); await page.fill('#kp-nota', 'Freidora');
    await h.select('#kp-fuente', '__cuotas'); await h.click('#kp-confirm-btn');
    check((await h.openSheets()).includes('sheet-deuda'), 'no abrió la deuda');
    h.note(`   nombre=${await page.inputValue('#dd-nombre')} total=${await page.inputValue('#dd-monto-total')} compra=${await page.inputValue('#dd-compra')}`);
    await h.fill('#dd-acreedor', 'Tarjeta mamá'); await h.fill('#dd-cierre', 25); await h.fill('#dd-dia-vence', 5);
    await h.fill('#dd-total', 3); await page.dispatchEvent('#dd-total', 'input');
    await h.select('#dd-cuenta', 'Reserva'); await h.click('#sheet-deuda button.primary');
    const s = await S(), d = s.deudas.find(x => x.nombre === 'Freidora');
    check(d && d.compra && d.compra.monto === 90000 && d.catId === 'k_comida', JSON.stringify(d));
    check(s.movimientos.length === n0, 'no debería mover plata hoy');
    check((await h.openSheets()).length === 0, 'quedaron hojas abiertas');
    h.note('   ' + (await page.textContent('.deuda-card:has-text("Freidora")')).replace(/\s+/g, ' ').trim());
  });
  await h.snap('deuda-desde-gasto', true);
  await step('pagar la cuota de la Freidora queda enlazado a la deuda y su categoría', async () => {
    await h.ev(() => { const d = state.deudas.find(x => x.nombre === 'Freidora'); const s = sobreDeDeuda(d); const r = state.cuentas.find(c => c.id === s.cuentaId); const o = state.cuentas.find(c => c.nombre === 'Mercado Pago'); s.guardado += 30000; r.saldo += 30000; o.saldo -= 30000; state.movimientos.push({ id: uid(), tipo: 'aporte', fecha: todayStr(), hora: '11:00', sobreId: s.id, sobreNombre: s.nombre, origenCuentaId: o.id, reservaCuentaId: r.id, monto: 30000 }); save(); renderAll(); });
    await h.click('.deuda-card:has-text("Freidora") button:has-text("Pagar cuota")');
    const s = await S(), d = s.deudas.find(x => x.nombre === 'Freidora');
    const pago = s.movimientos.find(m => m.tipo === 'pago_sobre' && m.deudaId === d.id);
    check(pago && pago.catId === 'k_comida' && d.cuotasPagadas === 1, JSON.stringify(pago));
  });
  await step('fin de mes: Nafta se renueva sola y guarda lo que sobró', async () => {
    await h.setTime('2027-01-02T10:00:00-03:00'); await h.reload();
    const n = so(await S(), 'Nafta');
    check(n.fechaObjetivo === '2027-01-31' && n.usadoCiclo === 0 && n.guardado === 15000 && n.ciclos.length === 1, JSON.stringify(n));
    h.note('   ciclo anterior: ' + JSON.stringify(n.ciclos[0]));
  });
  await h.snap('enero', true);
  h.note(`\nFALLAS: ${fallas}  ERRORES JS: ${JSON.stringify(h.errors)}`);
  await h.done();
  process.exit(fallas || h.errors.length ? 1 : 0);
})();

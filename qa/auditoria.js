// Arreglos de la auditoría (dic 19): números del reparto, pagar con confirmación, sin avisos del navegador,
// un solo teclado para anotar, Stats honesto en el primer uso, deuda con ⋮, cuenta con sus movimientos.
const { start } = require('./lib');
const SEED = require('./seed');
const assert = (ok, msg) => { if (!ok) { console.log('FALLA:', msg); process.exitCode = 1; } else console.log('ok  ', msg); };

(async () => {
  const out = process.env.OUT || './qa-out/auditoria';
  // Primer uso: sin nada anotado.
  let h = await start({ outDir: out, time: '2026-12-19T13:00:00-03:00' });
  await h.ev(() => { window.confirm = window.prompt = window.alert = () => { throw new Error('aviso del navegador'); }; });
  await h.tab('Stats');
  const st0 = await h.page.textContent('#stats-body');
  assert(!/Llevás 1 día anotando/.test(st0) && /Todavía no anotaste gastos/.test(st0), 'Stats vacío no inventa días anotando');
  await h.tab('Inicio');
  assert(!/Poné el saldo de tus cuentas[\s\S]*✓/.test(await h.page.textContent('#home-empezar')) && (await h.page.$$('#home-empezar li.hecho')).length === 0, 'primeros pasos: las cuentas en $0 no cuentan como hechas');
  await h.done();

  // Sábado con ingreso.
  h = await start({ outDir: out, time: '2026-12-19T13:00:00-03:00' });
  const p = h.page;
  const s = SEED();
  s.movimientos.push({ id: 'ing19', tipo: 'ingreso', fecha: '2026-12-19', hora: '12:00', catId: 'k_cortes', catNombre: 'Cortes', cuentaId: 'c_ef', cuentaNombre: 'Efectivo', monto: 28000 });
  s.cuentas.find(c => c.id === 'c_ef').saldo += 28000;
  await h.ev(x => localStorage.setItem('sobres_app_v2', JSON.stringify(x)), s); await h.reload();
  await h.ev(() => { window.confirm = window.prompt = window.alert = () => { throw new Error('aviso del navegador'); }; });

  // 1. Reparto: "lo de hoy" es lo mismo que Guardar hoy; lo demás es adelanto.
  const r = await h.ev(() => { const pl = planReparto(); return { deHoy: pl.deHoy, adel: pl.adelantoTotal, pend: pendienteGuardarHoy() }; });
  assert(Math.abs(r.deHoy - r.pend) <= 1, `lo de hoy del reparto (${r.deHoy}) = Guardar hoy (${r.pend})`);
  const mini = await p.textContent('#home-reparto');
  assert(/Guardá \$/.test(mini) && /adelantar/.test(mini), 'la tarjeta dice "Guardá $X hoy" y aparte el adelanto');
  await h.snap('1-inicio');
  await p.click('#home-reparto .rm-btn'); await p.waitForSelector('#sheet-reparto-ok.open');
  const okTxt = await p.textContent('#reparto-ok-body');
  assert(/Lo de hoy/.test(okTxt) && /Adelantar con lo libre/.test(okTxt), 'la confirmación separa lo de hoy del adelanto');
  await p.uncheck('#reparto-ok-body .ok-queda input[type=checkbox]');
  const soloHoy = await p.textContent('#reparto-ok-body .ok-total b');
  assert(soloHoy.replace(/\D/g, '') == String(Math.round(r.deHoy)), `sin adelanto se aparta solo lo de hoy (${soloHoy})`);
  await h.snap('2-confirmar-solo-hoy');
  await h.closeSheets();

  // 2. Pagar sobre pide confirmación y deja Deshacer.
  await h.tab('Plan');
  const movs0 = (await h.state()).movimientos.length;
  h.nextDialog(false);
  await h.click('.sobre-card:has-text("Cuchillas") button:has-text("Pagar")');
  assert((await h.state()).movimientos.length === movs0, 'cancelar no paga');
  await p.click('.sobre-card:has-text("Cuchillas") button:has-text("Pagar")'); await p.waitForSelector('#sheet-confirmar.open');
  await h.snap('3-confirmar-pago');
  await p.click('#cf-ok'); await p.waitForTimeout(300);
  assert((await h.state()).movimientos.some(m => m.tipo === 'pago_sobre'), 'confirmar paga');
  assert(/Deshacer/.test(await h.toast()), 'el aviso del pago tiene Deshacer');
  await p.click('#toast .toast-accion'); await p.waitForTimeout(300);
  assert(!(await h.state()).movimientos.some(m => m.tipo === 'pago_sobre'), 'Deshacer devuelve el pago');
  assert((await h.invariants()).length === 0, 'cuentas cuadran después de deshacer el pago');

  // 3. Anotar desde + abre el mismo teclado con categoría elegible; un monto enorme pide confirmar.
  await h.tab('Inicio');
  await h.menu('Gasto');
  assert((await h.openSheets()).includes('sheet-keypad') && await p.isVisible('#kp-cat'), '+ → Gasto abre el teclado con categoría');
  await h.select('#kp-cat', 'k_ins');
  for (const d of ['3', '000', '000']) await p.click(`#sheet-keypad .keypad button:text-is("${d}")`);
  await p.click('#kp-confirm-btn'); await p.waitForSelector('#sheet-confirmar.open');
  assert(/¿Es correcto\?/.test(await p.textContent('#cf-titulo')), '3 millones piden confirmar el monto');
  await h.snap('4-monto-grande');
  await p.click('#cf-no'); await p.waitForTimeout(300);
  assert(!(await h.state()).movimientos.some(m => m.monto === 3000000), 'corregir no anota');
  await h.closeSheets();

  // 4. Mantener presionado: sin ✕ rojas.
  await h.ev(() => { catEditMode = true; renderHome(); });
  assert((await p.$$('.cat-del-badge')).length === 0, 'modo editar categorías sin ✕');
  await h.ev(() => { catEditMode = false; renderHome(); });

  // 5. Deuda: ⋮ con Editar y Eliminar.
  await h.tab('Plan');
  assert(!(await p.$('.deuda-card button[aria-label="Eliminar deuda"]')), 'la deuda no tiene ✕ suelta');
  await h.click('.deuda-card button[aria-label="Opciones de la deuda"]');
  assert((await h.openSheets()).includes('sheet-deuda-opciones'), '⋮ abre las opciones de la deuda');
  await h.snap('5-opciones-deuda');
  await h.closeSheets();

  // 6. Cuenta: muestra sus movimientos.
  await h.tab('Cuentas');
  await h.ev(() => { opcCuentaId = 'c_ef'; openSheet('sheet-cuenta-detalle'); });
  const cd = await p.textContent('#cd-movs');
  assert(/Últimos movimientos/.test(cd) && /Cortes/.test(cd), 'el detalle de la cuenta lista sus movimientos');
  await h.snap('6-detalle-cuenta');
  await h.closeSheets();

  // 7. Stats: dice desde cuándo cuenta y cuánto entró en todo el mes (lo de Movimientos).
  await h.tab('Stats');
  const st = await p.textContent('#stats-body');
  assert(/desde el 5 dic/.test(st) && /Entró en todo diciembre/.test(st), 'Stats explica la diferencia con Movimientos');
  assert(!/Guardás el/.test(st), 'con pocos días no dice "guardás el X%"');
  await h.snap('7-stats', true);

  // 8. Domingo: el reparto no pide guardar, solo ofrece adelantar.
  await h.setTime('2026-12-20T11:00:00-03:00'); await h.reload();
  const dom = await p.textContent('#home-reparto');
  assert(!/Guardá \$/.test(dom), 'en día libre no pide "Guardá" (' + dom.trim().replace(/\s+/g, ' ').slice(0, 80) + ')');
  await h.snap('8-domingo');

  assert(h.errors.length === 0, 'sin errores JS ' + JSON.stringify(h.errors));
  await h.done();
})();

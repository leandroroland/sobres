// Ronda dic 19: "para gastar hoy" del ingreso del día, reparto con confirmación, categorías editables,
// plan por vencimiento, meta lista con lo juntado, Stats + historial debajo de Stats.
const { start } = require('./lib');
const SEED = require('./seed');
const assert = (ok, msg) => { if (!ok) { console.log('FALLA:', msg); process.exitCode = 1; } else console.log('ok  ', msg); };

(async () => {
  const out = process.env.OUT || './qa-out/hoy';
  // Martes 15 a la noche: entró plata, quedan libres de ese día.
  const h = await start({ outDir: out, time: '2026-12-15T20:00:00-03:00' });
  const p = h.page;
  const s = SEED();
  s.movimientos.push({ id: 'ing15', tipo: 'ingreso', fecha: '2026-12-15', hora: '19:00', catId: 'k_cortes', catNombre: 'Cortes', cuentaId: 'c_mp', cuentaNombre: 'Mercado Pago', monto: 50000 });
  s.cuentas.find(c => c.id === 'c_mp').saldo += 50000;
  await h.ev(x => localStorage.setItem('sobres_app_v2', JSON.stringify(x)), s); await h.reload();
  const g1 = await h.ev(() => gastarHoyCalc());
  assert(g1.ingreso === 50000, `ingreso de hoy = 50.000 (${g1.ingreso})`);
  assert(g1.hoy === Math.max(0, 50000 - g1.pendiente), `para gastar hoy = ingreso − guardar hoy (${g1.hoy})`);
  assert(g1.previo + g1.hoy + g1.guardarDeHoy === Math.floor(g1.libre), 'hoy + previo + guardar de hoy = libre');
  await h.snap('1-hoy-con-ingreso');

  // Gasto de 10.000: baja lo de hoy, no lo de días anteriores.
  await h.ev(() => { const c = state.cuentas.find(x => x.id === 'c_ef'); c.saldo -= 10000; state.movimientos.push({ id: 'g1', tipo: 'gasto', fecha: todayStr(), hora: '20:10', catId: 'k_comida', catNombre: 'Comida', cuentaId: 'c_ef', cuentaNombre: 'Efectivo', monto: 10000 }); save(); renderAll(); });
  const g2 = await h.ev(() => gastarHoyCalc());
  assert(g2.hoy === g1.hoy - 10000, `gasto de 10.000 baja lo de hoy (${g1.hoy} → ${g2.hoy})`);
  assert(g2.previo === g1.previo, 'lo de días anteriores no cambia');

  // Pasó la medianoche: miércoles 16 sin ingreso. Lo de hoy es 0 y lo de ayer se muestra con la recomendación.
  await h.setTime('2026-12-16T00:30:00-03:00'); await h.reload();
  const g3 = await h.ev(() => gastarHoyCalc());
  assert(g3.hoy === 0, 'a las 00:30 sin ingreso, para gastar hoy = 0');
  assert(g3.previo === Math.floor(g3.libre), `todo lo libre aparece como de días anteriores (${g3.previo})`);
  assert(!(await p.$('#home-hoy-previo')), 'sin franja aparte: lo de antes está en Disponible');
  await h.snap('2-medianoche');
  await p.click('.disp-tap'); await p.waitForSelector('#sheet-disponible.open');
  const dispTxt = await p.textContent('#disp-body');
  assert(/De días anteriores/.test(dispTxt) && /usá esto/.test(dispTxt), 'tocar Disponible muestra lo de días anteriores y la recomendación');
  await h.snap('2b-disponible');
  await h.closeSheets();

  // Reparto: entra plata y se confirma antes de anotar.
  await h.ev(() => { const c = state.cuentas.find(x => x.id === 'c_mp'); c.saldo += 60000; state.movimientos.push({ id: 'ing16', tipo: 'ingreso', fecha: todayStr(), hora: '12:00', catId: 'k_cortes', catNombre: 'Cortes', cuentaId: 'c_mp', cuentaNombre: 'Mercado Pago', monto: 60000 }); state.cuentasInfo = { c_rs: { alias: 'lrb.reserva.prov' } }; save(); renderAll(); });
  const aportesAntes = (await h.state()).movimientos.filter(m => m.tipo === 'aporte').length;
  await h.click('.rm-btn');
  await p.waitForSelector('#sheet-reparto-ok.open');
  const txt = await p.textContent('#reparto-ok-body');
  assert(/→ Reserva/.test(txt), 'la confirmación dice a qué cuenta va');
  assert(/lrb\.reserva\.prov/.test(txt), 'muestra el alias de la cuenta destino');
  assert((await h.state()).movimientos.filter(m => m.tipo === 'aporte').length === aportesAntes, 'abrir la confirmación no anota nada');
  await h.snap('3-confirmar-reparto');
  // Sacar una línea
  const lineas = await p.$$('#reparto-ok-body .r-check input');
  if (lineas.length > 1){
    await p.click('#reparto-ok-body details.mas summary');
    await lineas[0].click(); await p.waitForTimeout(200);
  }
  const totalTxt = await p.textContent('#reparto-ok-body .ok-total b');
  await h.snap('4-sin-una-linea');
  await p.click('#reparto-ok-body .primary');
  await p.waitForTimeout(300);
  const st = await h.state();
  const nuevos = st.movimientos.filter(m => m.tipo === 'aporte').length - aportesAntes;
  assert(nuevos > 0, `confirmar anota los aportes (${nuevos}, total ${totalTxt})`);
  const inv = await h.invariants();
  assert(!inv.length, 'invariantes contables: ' + (inv.join('; ') || 'ok'));
  // Deshacer
  await p.click('#toast .toast-accion'); await p.waitForTimeout(300);
  assert((await h.state()).movimientos.filter(m => m.tipo === 'aporte').length === aportesAntes, 'Deshacer saca los aportes del reparto');
  assert(!(await h.invariants()).length, 'invariantes después de deshacer');

  // Categoría: editar nombre
  await h.tab('Inicio');
  await h.ev(() => { catEditMode = true; renderHome(); }); // en la app: mantener presionado
  await p.click('.cat-card[data-cat-id="k_comida"]', { force: true });
  await p.waitForSelector('#sheet-categoria.open');
  assert((await p.inputValue('#cat-nombre')) === 'Comida', 'la hoja de editar trae el nombre');
  await p.fill('#cat-nombre', 'Súper');
  await p.click('#sheet-categoria .primary'); await p.waitForTimeout(300);
  const cats = (await h.state()).categorias.map(c => c.nombre);
  assert(cats.includes('Súper') && !cats.includes('Comida'), 'la categoría quedó renombrada');
  await h.ev(() => exitCatEditMode());
  const ult = await p.textContent('#home-ultimos');
  assert(/Súper/.test(ult), 'los movimientos muestran el nombre nuevo');

  // Plan por vencimiento
  await h.tab('Plan');
  const fechas = await h.ev(() => itemsPorVencimiento().map(i => i.fecha));
  assert(fechas.every((f, i) => i === 0 || f >= fechas[i - 1]), 'plan ordenado por fecha: ' + fechas.join(', '));
  assert(await p.isVisible('#home-sobres [data-sobre]') && !(await p.isVisible('#home-deudas')), 'sobres y deudas en una sola lista');
  const cuch = await p.textContent('[data-sobre="s_cuch"]');
  assert(/juntaste \$25\.000/.test(cuch), 'sobre listo dice cuánto juntaste');
  await h.snap('5-plan-por-fecha', true);

  // Stats y movimientos
  await h.tab('Stats');
  assert(await p.isVisible('.st-hero'), 'Stats muestra el resultado del mes');
  await h.snap('6-stats', true);
  await p.click('.st-cat'); await p.waitForTimeout(500);
  assert(await p.isVisible('#screen-historial'), 'tocar una categoría abre sus movimientos');
  const filas = await p.$$eval('#historial-list .mov-row', els => els.length);
  assert(filas >= 1, `movimientos filtrados (${filas})`);
  assert(await p.getAttribute('.tab[data-screen="screen-stats"]', 'aria-current') === 'page', 'la pestaña Stats sigue marcada en Movimientos');
  await h.snap('7-movimientos');
  await p.click('#screen-historial .back-btn'); await p.waitForTimeout(500);
  assert(await p.isVisible('#screen-stats'), 'volver lleva a Stats');

  // Caso Leandro: Cortly trae todo el mes, pero empezó a anotar gastos hace 2 días.
  await h.ev(() => {
    state.movimientos = state.movimientos.filter(m => m.fecha >= '2026-12-15');
    statsCortly = []; for (let d = 1; d <= 16; d++){ const f = '2026-12-' + String(d).padStart(2, '0'); if (new Date(f + 'T12:00').getDay() !== 0) statsCortly.push({ fecha: f, total: 40000, cortes: 4 }); }
    for (let d = 1; d <= 30; d++) statsCortly.push({ fecha: '2026-11-' + String(d).padStart(2, '0'), total: 35000, cortes: 3 });
    statsCortly.sort((a, b) => a.fecha.localeCompare(b.fecha));
    statsMes = null; renderStats();
  });
  const neto = await p.textContent('.st-hero');
  const inicio = await h.ev(() => inicioUso());
  assert(inicio === '2026-12-15', 'inicio de uso = primer gasto/aporte (' + inicio + ')');
  assert(/cuando empezaste a anotar/.test(neto), 'Stats aclara que cuenta desde que empezaste a anotar');
  const entro = await h.ev(() => totalIngresos(recortar(rangoMes('2026-12'), inicioUso())));
  assert(entro === 80000, `entró solo desde el inicio (${entro}), no todo el mes de Cortly`);
  assert(!/▲|▼/.test(neto), 'sin comparación contra un mes sin gastos anotados');
  assert(/Cortly en todo diciembre/.test(neto) && /no se cuenta/.test(neto), 'muestra lo de Cortly del mes como referencia');
  await h.snap('8-stats-desde-inicio', true);
  await p.click('.st-nav .icon-redondo'); await p.waitForTimeout(300);
  const nov = await p.textContent('.st-hero');
  assert(/referencia/.test(nov) && !/Te quedó/.test(nov), 'noviembre: cobros de Cortly como referencia, sin "te quedó"');
  await h.snap('9-stats-mes-anterior', true);

  console.log('errores:', h.errors);
  if (h.errors.length) process.exitCode = 1;
  await h.done();
})();

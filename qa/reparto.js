// Reparto inteligente: pronóstico por día de la semana, cascada y botón Repartir.
const { start } = require('./lib');
const SEED = require('./seed');
(async () => {
  const h = await start({ time: '2026-12-15T20:00:00-03:00', outDir: process.env.OUT || './qa-out/reparto' });
  const { page } = h;
  const s0 = SEED();
  // 12 semanas de historial: sábados fuertes, martes flojos (como en Cortly).
  const base = { 2: 30000, 3: 36000, 4: 40000, 5: 40000, 6: 54000 };
  let n = 1000;
  for (let d = new Date('2026-09-22T12:00:00'); d < new Date('2026-12-01T12:00:00'); d.setDate(d.getDate() + 1)){
    const dow = d.getDay(); if (!base[dow]) continue;
    const f = d.toISOString().slice(0, 10);
    s0.movimientos.push({ id: 'h' + (++n), tipo: 'ingreso', fecha: f, hora: '19:00', catId: 'k_cortes', catNombre: 'Cortes', cuentaId: 'c_ef', cuentaNombre: 'Efectivo', monto: base[dow] });
    s0.cuentas.find(c => c.id === 'c_ef').saldo += base[dow];
  }
  // Hoy (martes) entró un día bueno.
  s0.movimientos.push({ id: 'hoy1', tipo: 'ingreso', fecha: '2026-12-15', hora: '19:00', catId: 'k_cortes', catNombre: 'Cortes', cuentaId: 'c_mp', cuentaNombre: 'Mercado Pago', monto: 60000 });
  s0.cuentas.find(c => c.id === 'c_mp').saldo += 60000;
  await h.ev(s => { localStorage.clear(); localStorage.setItem('sobres_app_v2', JSON.stringify(s)); }, s0);
  await h.reload();
  await page.waitForSelector('#home-reparto');
  const perfil = await h.ev(() => repartoPerfil && repartoPerfil.porDia.map(p => `${p.dow}:${p.promedio}/${p.esperado}/flojo ${p.diaFlojo}`).join('  '));
  h.note('perfil: ' + perfil);
  const plan = await h.ev(() => { const p = planReparto(); return { ...p, lineas: p.lineas.map(l => `${l.nombre}=${l.monto} (${l.nota})`) }; });
  h.note(`plan: ingreso=${plan.ingreso} esperado=${plan.esperadoHoy} extra=${plan.extra} fase=${plan.fase.n} libre=${plan.libre}`);
  plan.lineas.forEach(l => h.note('   ' + l));
  h.note('proyección: ' + JSON.stringify(await h.ev(() => proyeccionMes())) + ' precisión: ' + JSON.stringify(await h.ev(() => repartoPerfil.precision)));
  h.note('mínimos pesados: ' + await h.ev(() => state.sobres.filter(s => s.estado === 'activo').map(s => `${s.nombre}=${sobreCalc(s).minimoHoy}`).join(', ')) + ' | Guardar hoy=' + await h.ev(() => minimoHoyTotal()));
  h.note('vivir sin gastos suficientes: ' + JSON.stringify(await h.ev(() => vivirDelDia())));
  await h.ev(() => { for (let i = 1; i <= 20; i++){ const f = addDaysStr(todayStr(), -i); state.movimientos.push({ id: 'g' + i, tipo: 'gasto', fecha: f, hora: '12:00', catId: 'k_comida', catNombre: 'Comida', cuentaId: 'c_ef', cuentaNombre: 'Efectivo', monto: 10000 }); state.cuentas.find(c => c.id === 'c_ef').saldo -= 10000; } save(); renderAll(); });
  h.note('vivir aprendido: ' + JSON.stringify(await h.ev(() => vivirDelDia())));
  h.note('INV antes: ' + (await h.invariants()).join(' | '));
  await h.snap('reparto-card', true);
  await h.ev(() => { abrirReparto(); repartoMasAbierto = true; renderReparto(); });
  await h.fill('#reparto-vivir', 13000); await page.dispatchEvent('#reparto-vivir', 'change'); await page.waitForTimeout(200);
  const plan2 = await h.ev(() => planReparto().lineas.map(l => `${l.nombre}=${l.monto}`).join(', '));
  h.note('con estimado 13000: ' + plan2);
  const disp0 = await h.ev(() => disponibleLibre());
  await h.closeSheets();
  await h.click('#home-reparto button.primary'); await page.waitForSelector('#sheet-reparto-ok.open'); await page.click('#reparto-ok-body .primary'); await page.waitForTimeout(250);
  const disp1 = await h.ev(() => disponibleLibre());
  h.note(`toast="${await h.toast()}" libre ${disp0} -> ${disp1}`);
  h.note('INV después: ' + (await h.invariants()).join(' | '));
  const plan3 = await h.ev(() => { const p = planReparto(); return `inicial=${p.inicial} ya=${p.yaRepartido}`; });
  h.note('después de repartir: ' + plan3);
  await h.snap('reparto-hecho', true);
  // Entra otro corte después de repartir: solo se reparte lo nuevo.
  await h.ev(() => { const c = state.cuentas.find(x => x.id === 'c_ef'); c.saldo += 15000; state.movimientos.push({ id: 'hoy2', tipo: 'ingreso', fecha: todayStr(), hora: '20:30', catId: 'k_cortes', catNombre: 'Cortes', cuentaId: 'c_ef', cuentaNombre: 'Efectivo', monto: 15000 }); save(); renderAll(); });
  const plan4 = await h.ev(() => { const p = planReparto(); return `nuevo=${p.nuevo} inicial=${p.inicial} extra=${p.extra} libre=${p.libre} | ` + p.lineas.map(l => `${l.nombre}=${l.monto}`).join(', '); });
  h.note('segundo corte: ' + plan4);
  await h.click('#home-reparto button.primary'); await page.waitForSelector('#sheet-reparto-ok.open'); await page.click('#reparto-ok-body .primary'); await page.waitForTimeout(250);
  h.note(`toast="${await h.toast()}" INV: ` + (await h.invariants()).join(' | '));
  // Un gasto fijo vencido (internet) va primero y entero.
  await h.ev(() => { state.sobres.push({ id: 's_int', nombre: 'Internet', icon: '📶', monto: 14000, fechaObjetivo: '2026-12-03', recurrencia: 'mensual', cuentaId: 'c_rs', guardado: 0, estado: 'activo', creadoEn: '2026-11-03', tipo: 'fijo' });
    const c = state.cuentas.find(x => x.id === 'c_ef'); c.saldo += 20000; state.movimientos.push({ id: 'hoy3', tipo: 'ingreso', fecha: todayStr(), hora: '21:00', catId: 'k_cortes', catNombre: 'Cortes', cuentaId: 'c_ef', cuentaNombre: 'Efectivo', monto: 20000 }); save(); renderAll(); });
  h.note('vencido: ' + await h.ev(() => planReparto().lineas.map(l => `${l.nombre}=${l.monto} (${l.nota})`).join(', ')));
  // Sin ingreso hoy: no rompe.
  await h.setTime('2026-12-16T09:00:00-03:00'); await h.reload();
  h.note('mañana: ' + (await page.textContent('#home-reparto')).replace(/\s+/g, ' ').slice(0, 200));
  await h.done();
})();

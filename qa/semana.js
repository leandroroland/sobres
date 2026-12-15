// Uso repetido: 3 semanas de trabajo día por día, con cobros, aportes al mínimo, gastos y pagos.
const { start } = require('./lib');
const SEED = require('./seed');
(async () => {
  const h = await start({ time: '2026-12-15T09:00:00-03:00', outDir: process.env.OUT || './qa-out/semana' });
  const { page } = h;
  await h.ev(s => { localStorage.setItem('sobres_app_v2', JSON.stringify(s)); }, SEED()); await h.reload();
  const fail = [];
  let dia = new Date('2026-12-15T12:00:00-03:00');
  for (let i = 0; i < 21; i++) {
    const iso = dia.toISOString().slice(0, 10);
    await h.setTime(new Date(dia.getTime() - 3 * 3600e3 + 3 * 3600e3)); await h.reload();
    const trabaja = await h.ev(() => isIncomeDayToday());
    let linea = `${iso} ${trabaja ? 'trabaja' : 'libre  '}`;
    if (trabaja) {
      // 3 cobros por keypad en Cortes
      await h.click('#seg-ingreso');
      for (const m of ['12000', '15000', '9000']) {
        await h.click('.cat-card:has-text("Cortes")');
        for (const d of m.replace('000', '').split('')) await h.click(`#sheet-keypad button:text-is("${d}")`);
        await h.click('#sheet-keypad button:text-is("000")');
        await h.select('#kp-cuenta', i % 2 ? 'Mercado Pago' : 'Efectivo'); await h.click('#kp-confirm-btn');
      }
      await h.click('#seg-gasto');
      await h.click('.cat-card:has-text("Comida")'); for (const d of ['4', '000']) await h.click(`#sheet-keypad button:text-is("${d}")`); await h.click('#kp-confirm-btn');
      // aportar el mínimo sugerido a cada sobre y cuota
      const ids = await h.ev(() => state.sobres.filter(s => s.estado === 'activo' && sobreCalc(s).minimoHoy > 0 && !sobreCalc(s).cubiertoHoy).map(s => s.id));
      for (const id of ids) {
        await h.ev(id => abrirAportar(id), id); await page.waitForTimeout(150);
        if (!(await h.openSheets()).includes('sheet-aportar')) continue;
        // origen con más plata
        await h.ev(() => { const sel = document.getElementById('aportar-origen'); const best = cuentasIngreso().sort((a, b) => b.saldo - a.saldo)[0]; sel.value = best.id; });
        await h.click('#sheet-aportar button.primary');
        const t = await h.toast(); if (/insuficientes/.test(t)) { await h.closeSheets(); linea += ' [sin fondos]'; }
      }
      const pend = await h.ev(() => pendienteGuardarHoy());
      if (pend > 0.01) fail.push(`${iso}: después de aportar todo, falta guardar ${pend}`);
    }
    // pagar lo que esté listo
    const listos = await h.ev(() => state.sobres.filter(s => s.estado === 'activo' && s.guardado >= s.monto && s.fechaObjetivo <= addDaysStr(todayStr(), 2)).map(s => s.id));
    for (const id of listos) { await h.ev(id => pagarSobre(id), id); linea += ' [pagó]'; await h.closeSheets(); }
    const inv = await h.invariants(); if (inv.length) fail.push(`${iso}: ${inv.join(' | ')}`);
    const hero = await h.ev(() => ({ hoy: podesGastarHoy(), libre: disponibleLibre(), min: minimoHoyTotal(), sub: document.getElementById('home-hoy-sub').textContent }));
    linea += ` libre=${Math.round(hero.libre)} podés=${Math.round(hero.hoy)} min=${Math.round(hero.min)} · ${hero.sub}`;
    h.note(linea);
    dia = new Date(dia.getTime() + 86400e3);
  }
  await h.snap('home-final', true);
  await h.tab('Historial'); await h.snap('historial-final', true);
  const s = await h.state();
  h.note('SOBRES: ' + s.sobres.map(x => `${x.nombre}[${x.estado}] ${x.guardado}/${x.monto} ${x.fechaObjetivo}`).join(' | '));
  h.note('DEUDAS: ' + s.deudas.map(d => `${d.nombre} ${d.cuotasPagadas}/${d.cuotasTotal} ${d.proximoVencimiento}`).join(' | '));
  h.note('FALLAS: ' + JSON.stringify(fail, null, 1));
  h.note('ERRORES JS: ' + JSON.stringify(h.errors));
  await h.done();
})();

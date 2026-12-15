// Plan del mes con lo típico de cada día (cobros de Cortly simulados) y sugerencias de gastos que se repiten.
const { start } = require('./lib');
const SEED = require('./seed');
(async () => {
  const h = await start({ time: '2026-12-15T10:00:00-03:00', outDir: process.env.OUT || './qa-out/inteligente', dark: !!process.env.DARK });
  const { page } = h;
  let fallas = 0;
  const step = async (name, fn) => {
    try { await fn(); const inv = await h.invariants(); if (inv.length) fallas++; h.note(`OK  ${name}${inv.length ? '  INV: ' + inv.join(' | ') : ''}`); }
    catch (e) { fallas++; h.note(`ERR ${name}: ${e.message.split('\n')[0]}`); await h.closeSheets(); }
  };
  const check = (c, m) => { if (!c) throw new Error('FALLA: ' + m); };
  // Cobros inventados: martes flojos, sábados fuertes.
  const base = { 2: 25000, 3: 35000, 4: 33000, 5: 36000, 6: 45000 };
  const dias = [];
  for (let i = 1; i <= 120; i++) {
    const d = new Date(Date.UTC(2026, 11, 15 - i, 12));
    const dow = d.getUTCDay();
    if (base[dow]) dias.push([d.toISOString().slice(0, 10), base[dow] + (i % 3) * 2000]);
  }
  const s0 = SEED();
  for (const [f, m] of [['2026-11-20', 15000], ['2026-12-02', 14000], ['2026-12-12', 16000]])
    s0.movimientos.push({ id: 'n' + f, tipo: 'gasto', fecha: f, hora: '09:00', catId: 'k_nafta', catNombre: 'Nafta moto', cuentaId: 'c_ef', cuentaNombre: 'Efectivo', monto: m });
  s0.cuentas.find(c => c.id === 'c_ef').saldo -= 45000;
  await h.ev(([s, hist]) => { localStorage.clear(); localStorage.setItem('sobres_app_v2', JSON.stringify(s));
    localStorage.setItem('sobres_ingresos_hist_v1', JSON.stringify({ userId: 'x', leido: '2026-12-15', dias: hist })); }, [s0, dias]);
  await h.reload();

  await step('panel del día: un martes típico', async () => {
    const t = await page.textContent('#home-hoy-tipico');
    h.note('   ' + t);
    check(/martes típico entran \$2[57]/.test(t), t);
  });
  await step('plan hasta fin de mes', async () => {
    const t = (await page.textContent('#home-metricas')).replace(/\s+/g, ' ');
    h.note('   ' + t.slice(0, 600));
    check(/Plan hasta fin de mes/.test(t) && /Basado en \d+ días con cobros en Cortly/.test(t), 'falta el plan');
  });
  await step('sugiere sobre para Nafta y lo arma', async () => {
    const t = (await page.textContent('#home-metricas')).replace(/\s+/g, ' ');
    check(/Gastos que se repiten/.test(t) && /Nafta moto/.test(t), 'sin sugerencia');
    await h.click('#home-metricas button:has-text("Armar sobre")');
    h.note(`   monto=${await page.inputValue('#sb-monto')} cada=${await page.inputValue('#sb-cada-dias')} uso=${await page.inputValue('#sb-uso')} fecha=${await page.inputValue('#sb-fecha-objetivo')}`);
    await h.select('#sb-cuenta', 'Reserva'); await h.click('#sb-submit-btn');
    const s = (await h.state()).sobres.find(x => x.nombre === 'Nafta moto');
    check(s && s.consumo && s.catId === 'k_nafta' && s.recurrencia === 'mensual', JSON.stringify(s));
    check(!/Gastos que se repiten/.test(await page.textContent('#home-metricas')), 'sigue sugiriendo');
  });
  await h.snap('plan', true);
  h.note(`\nFALLAS: ${fallas}  ERRORES JS: ${JSON.stringify(h.errors)}`);
  await h.done();
  process.exit(fallas || h.errors.length ? 1 : 0);
})();

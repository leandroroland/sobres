// Anotar desde el inicio: gasto con nota, fila resaltada en Últimos, Deshacer desde el aviso y reparto en hoja.
const { start } = require('./lib');
const SEED = require('./seed');
(async () => {
  const h = await start({ time: '2026-12-15T10:00:00-03:00', outDir: process.env.OUT || './qa-out/anotar', dark: !!process.env.DARK });
  const { page } = h;
  let fallas = 0;
  const step = async (name, fn) => {
    try { await fn(); const inv = await h.invariants(); if (inv.length) fallas++; h.note(`OK  ${name}  toast="${await h.toast()}"${inv.length ? '  INV: ' + inv.join(' | ') : ''}`); }
    catch (e) { fallas++; h.note(`ERR ${name}: ${e.message.split('\n')[0]}`); await h.closeSheets(); }
  };
  const check = (c, m) => { if (!c) throw new Error('FALLA: ' + m); };
  await h.ev(s => { localStorage.clear(); localStorage.setItem('sobres_app_v2', JSON.stringify(s)); }, SEED());
  await h.reload();
  const saldoEf = async () => h.ev(() => state.cuentas.find(c => c.id === 'c_ef').saldo);

  await step('anotar gasto Comida 4500 con nota', async () => {
    const antes = await saldoEf();
    await h.click('.cat-card:has-text("Comida")');
    for (const d of '4500') await page.click(`#sheet-keypad .keypad button:text-is("${d}")`);
    await h.fill('#kp-nota', 'chino');
    await h.click('#kp-confirm-btn');
    check(await saldoEf() === antes - 4500, 'no bajó el saldo');
    check((await h.toast()).includes('Deshacer'), 'el aviso no ofrece deshacer');
    check(await page.isVisible('#home-ultimos .list-row.recien:has-text("chino")'), 'no aparece resaltado en Últimos');
    await h.snap('anotado');
  });
  await step('deshacer desde el aviso', async () => {
    const antes = await saldoEf();
    await page.click('#toast .toast-accion'); await page.waitForTimeout(300);
    check(await saldoEf() === antes + 4500, 'no volvió el saldo');
    const s = await h.state();
    check(!s.movimientos.some(m => m.descripcion === 'chino'), 'el gasto sigue');
    check(s.anulados.some(m => m.motivoAnulacion === 'Deshecho al anotar'), 'no quedó en anulados');
  });
  await step('reparto: hoja con el detalle y vuelve al inicio', async () => {
    await h.click('#home-reparto .rm-info');
    check(await page.isVisible('#sheet-reparto.open #reparto-sheet-body .reparto-titulo'), 'no abrió la hoja');
    await h.snap('reparto-hoja');
    await h.closeSheets();
  });
  await step('historial abre en Este mes', async () => {
    await h.tab('Historial');
    check((await page.textContent('#hist-resumen')).includes('Este mes'), 'no arranca en el mes');
  });
  console.log(`\nFALLAS: ${fallas}  ERRORES JS: ${JSON.stringify(h.errors)}`);
  await h.done();
})();

// Barra inferior: capturas de pantalla visible (no página entera) en cada pestaña, claro y oscuro,
// y chequeo de que la pastilla quede debajo de la pestaña activa.
const { chromium } = require('playwright');
const SEED = require('./seed');
(async () => {
  const out = process.env.OUT || './qa-out/barra';
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  let fallas = 0;
  for (const [modo, vw] of [['light', 390], ['dark', 360]]) {
    const ctx = await b.newContext({ viewport: { width: vw, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: modo, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
    await ctx.route(/supabase\.co/, r => r.abort());
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.clock.install({ time: new Date('2026-12-15T10:00:00-03:00') });
    await p.goto(process.env.BASE || 'http://localhost:8765/');
    await p.evaluate(s => localStorage.setItem('sobres_app_v2', JSON.stringify(s)), SEED()); await p.reload(); await p.waitForTimeout(600);
    for (const t of ['Inicio', 'Plan', 'Historial', 'Cuentas']) {
      await p.click(`.tab:has-text("${t}")`); await p.waitForTimeout(700);
      const d = await p.evaluate(() => { if (!document.querySelector('.tab-ind')) return 0;
        const ind = document.querySelector('.tab-ind').getBoundingClientRect();
        const tab = document.querySelector('.tab[aria-current="page"]').getBoundingClientRect();
        return Math.abs(ind.left - tab.left) + Math.abs(ind.width - tab.width);
      });
      if (d > 2) { fallas++; console.log('FALLA pastilla corrida en', t, d); }
      await p.screenshot({ path: `${out}/${modo}-${t}.png` });
    }
    await p.evaluate(() => window.scrollTo(0, 99999)); await p.waitForTimeout(400);
    if (!(await p.evaluate(() => document.querySelector('.tabbar').classList.contains('mini')))) { fallas++; console.log('FALLA la barra no se achica al bajar'); }
    await p.screenshot({ path: `${out}/${modo}-Cuentas-fondo.png` });
    await p.click('.tab:has-text("Historial")'); await p.waitForTimeout(500);
    await p.evaluate(() => window.scrollTo(0, 600)); await p.waitForTimeout(300);
    await p.evaluate(() => window.scrollTo(0, 400)); await p.waitForTimeout(400);
    if (await p.evaluate(() => document.querySelector('.tabbar').classList.contains('mini'))) { fallas++; console.log('FALLA la barra no vuelve al subir'); }
    console.log(modo, 'errores', errs);
    await ctx.close();
  }
  console.log('FALLAS:', fallas);
  await b.close();
})();

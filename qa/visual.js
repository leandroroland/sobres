// Revisión visual: modo oscuro, pantalla chica, cada hoja abierta y chequeos de accesibilidad.
const { chromium } = require('playwright');
const SEED = require('./seed');
(async () => {
  const out = process.env.OUT || './qa-out/visual';
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  for (const [modo, vw] of [['dark', 360], ['light', 390]]) {
    const ctx = await b.newContext({ viewport: { width: vw, height: 740 }, isMobile: true, hasTouch: true, colorScheme: modo, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
    await ctx.route(/supabase\.co/, r => r.abort());
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.clock.install({ time: new Date('2026-12-15T10:00:00-03:00') });
    await p.goto('http://localhost:8765/');
    await p.evaluate(s => localStorage.setItem('sobres_app_v2', JSON.stringify(s)), SEED()); await p.reload(); await p.waitForTimeout(500);
    const checks = await p.evaluate(() => {
      const r = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) r.push('scroll horizontal en la página: ' + document.documentElement.scrollWidth);
      document.querySelectorAll('input, select').forEach(el => {
        if (el.type === 'file' || el.type === 'hidden') return;
        const lab = el.labels && el.labels.length; const aria = el.getAttribute('aria-label');
        if (!lab && !aria) r.push('campo sin etiqueta asociada: #' + el.id);
      });
      document.querySelectorAll('button').forEach(el => { if (!el.textContent.trim() && !el.getAttribute('aria-label')) r.push('botón sin nombre: ' + el.outerHTML.slice(0, 80)); });
      document.querySelectorAll('button, .chip, .tab').forEach(el => { const rc = el.getBoundingClientRect(); if (rc.width && rc.height && rc.height < 32 && el.offsetParent) r.push(`botón chico (${Math.round(rc.width)}x${Math.round(rc.height)}): ${(el.getAttribute('aria-label') || el.textContent).trim().slice(0, 30)}`); });
      return r;
    });
    console.log(modo, vw, 'CHEQUEOS:', [...new Set(checks)].join('\n  '));
    await p.screenshot({ path: `${out}/${modo}-home.png`, fullPage: true });
    for (const [sheet, fn] of [['sheet-add-menu', 'openAddMenu()'], ['sheet-sobre', "editingSobreId=null; openSheet('sheet-sobre')"], ['sheet-deuda', "openSheet('sheet-add-menu'); abrirNuevaDeuda()"],
      ['sheet-keypad', "abrirCategoriaKeypad('gasto','k_comida')"], ['sheet-aportar', "abrirAportar('s_alq')"], ['sheet-deficit', "pagarSobre('s_alq')"], ['sheet-cuenta-detalle', "opcCuentaId='c_rs'; openSheet('sheet-cuenta-detalle')"], ['sheet-reparto-ok', 'abrirConfirmarReparto()'], ['sheet-categoria', "catEditMode=true; abrirCategoriaKeypad('gasto','k_comida'); catEditMode=false"]]) {
      await p.evaluate(f => eval(f), fn); await p.waitForTimeout(500);
      await p.screenshot({ path: `${out}/${modo}-${sheet}.png` });
      await p.evaluate(() => document.querySelectorAll('.sheet-overlay.open').forEach(el => closeSheet(el.id))); await p.waitForTimeout(300);
    }
    for (const t of ['Plan', 'Cuentas', 'Stats', 'Ajustes']) { if (t === 'Ajustes') await p.evaluate(() => showScreen('screen-ajustes')); else await p.click(`.tab:has-text("${t}")`); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/${modo}-${t}.png`, fullPage: true }); }
    console.log('errores', errs);
    await ctx.close();
  }
  await b.close();
})();

// Harness de QA para Sobres: Playwright headless, sin red a Supabase.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE || 'http://localhost:8765/';

async function start(opts = {}) {
  const outDir = opts.outDir || './qa-out';
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true,
    locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires',
    colorScheme: opts.dark ? 'dark' : 'light', acceptDownloads: true,
  });
  await ctx.route(/supabase\.co/, r => r.abort());
  const page = await ctx.newPage();
  const log = [];
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('dialog', async d => {
    log.push(`[dialog ${d.type()}] ${d.message()}`);
    const v = page._nextDialog;
    page._nextDialog = undefined;
    if (v === false) await d.dismiss();
    else await d.accept(typeof v === 'string' ? v : undefined);
  });
  if (opts.time) await page.clock.install({ time: new Date(opts.time) });
  await page.goto(BASE);
  await page.waitForLoadState('networkidle').catch(() => {});
  let shot = 0;
  const h = {
    page, ctx, browser, log, errors, outDir,
    async snap(name, full = false) {
      shot++;
      const f = path.join(outDir, `${String(shot).padStart(2, '0')}-${name}.png`);
      await page.waitForTimeout(450);
      await page.screenshot({ path: f, fullPage: full });
      return f;
    },
    note(s) { log.push(s); console.log(s); },
    async toast() { return (await page.textContent('#toast')) || ''; },
    async state() { return page.evaluate(() => JSON.parse(JSON.stringify(state))); },
    async ev(fn, arg) { return page.evaluate(fn, arg); },
    async tab(name) {
      // Ajustes no es pestaña: se abre con el engranaje del inicio.
      if (name === 'Ajustes') await page.evaluate(() => showScreen('screen-ajustes'));
      // Historial ("Movimientos") cuelga de Stats.
      else if (name === 'Historial') await page.evaluate(() => showScreen('screen-historial'));
      else await page.click(`.tab:has-text("${name}")`);
      await page.waitForTimeout(400);
    },
    async plus() { await page.click('.fab'); await page.waitForSelector('#sheet-add-menu.open'); },
    async menu(text) { await h.plus(); await page.click(`#sheet-add-menu button:has-text("${text}")`); await page.waitForTimeout(250); },
    async anular(id) {
      // Gastos/ingresos se anulan desde su hoja de corrección; el resto tiene ✕.
      if (await page.$(`[onclick="eliminarMovimiento('${id}')"]`)) await h.click(`[onclick="eliminarMovimiento('${id}')"]`);
      else { await h.click(`[onclick="abrirEditarMov('${id}')"]`); await page.click('#sheet-editar-mov .btn-link-peligro'); await page.waitForTimeout(300); }
    },
    async fill(sel, v) { await page.fill(sel, String(v)); },
    async select(sel, labelOrValue) {
      const ok = await page.evaluate(([s, v]) => {
        const el = document.querySelector(s);
        const o = [...el.options].find(o => o.value === v || o.textContent.trim().startsWith(v));
        if (!o) return false; el.value = o.value; el.dispatchEvent(new Event('change', { bubbles: true })); return true;
      }, [sel, labelOrValue]);
      if (!ok) throw new Error(`opción "${labelOrValue}" no encontrada en ${sel}`);
    },
    // Las confirmaciones ahora son una hoja de la app: se responden como antes con nextDialog (por defecto, Sí).
    async responderHoja() {
      await page.waitForTimeout(120);
      if (!(await page.$('#sheet-confirmar.open'))) return;
      const v = page._nextDialog; page._nextDialog = undefined;
      log.push('[hoja] ' + ((await page.textContent('#cf-titulo')) || '') + ' ' + ((await page.textContent('#cf-texto')) || ''));
      if (v === false) { await page.click('#cf-no'); return; }
      if (typeof v === 'string' && !(await page.$('#cf-campo[hidden]'))) await page.fill('#cf-input', v);
      await page.click('#cf-ok'); await page.waitForTimeout(250);
    },
    async click(sel) {
      // Si el botón está en otra pestaña (p. ej. sobres y deudas viven en Plan), ir a esa pestaña primero.
      // Si hay una copia visible (p. ej. el mismo movimiento en el inicio y en el historial), se usa esa.
      const visible = page.locator(sel + ' >> visible=true').first();
      if (await visible.count()){ await visible.click(); await page.waitForTimeout(200); await h.responderHoja(); return; }
      const loc = page.locator(sel).first();
      const pantalla = (await loc.count()) && await loc.evaluate(el => { const sc = el.closest('.screen'); return sc && !sc.classList.contains('active') ? sc.getAttribute('aria-label') : ''; });
      if (pantalla) await h.tab(pantalla);
      await page.click(sel); await page.waitForTimeout(200); await h.responderHoja();
    },
    async setTime(t) { await page.clock.setFixedTime(new Date(t)); },
    async reload() { await page.reload(); await page.waitForTimeout(400); },
    async closeSheets() { await page.evaluate(() => document.querySelectorAll('.sheet-overlay.open').forEach(el => closeSheet(el.id))); await page.waitForTimeout(250); },
    nextDialog(v) { page._nextDialog = v; },
    async openSheets() { return page.evaluate(() => [...document.querySelectorAll('.sheet-overlay.open')].map(e => e.id)); },
    // Invariantes contables: guardado de sobres vs. cuentas de reserva y movimientos.
    async invariants() {
      return page.evaluate(() => {
        const issues = [];
        const r2 = n => Math.round(n * 100) / 100;
        for (const s of state.sobres) {
          const movs = state.movimientos.filter(m => m.sobreId === s.id);
          const ap = movs.filter(m => m.tipo === 'aporte').reduce((a, m) => a + m.monto, 0);
          const ret = movs.filter(m => m.tipo === 'retiro_sobre').reduce((a, m) => a + m.monto, 0);
          const pag = movs.filter(m => m.tipo === 'pago_sobre').reduce((a, m) => a + m.monto, 0);
          const ini = s.deficitInicial ? -s.deficitInicial : 0;
          const esperado = r2(ini + ap - ret - (s.estado === 'pagado' ? 0 : pag));
          if (s.estado === 'activo' && Math.abs(esperado - s.guardado) > 0.01)
            issues.push(`sobre ${s.nombre}: guardado ${s.guardado} pero movimientos dan ${esperado}`);
        }
        for (const c of state.cuentas) {
          const sob = state.sobres.filter(s => s.cuentaId === c.id && s.estado === 'activo');
          if (sob.length) {
            const g = r2(sob.reduce((a, s) => a + Math.max(0, s.guardado), 0));
            if (Math.abs(g - c.saldo) > 0.01) issues.push(`reserva ${c.nombre}: saldo ${c.saldo} vs guardado en sobres ${g}`);
          }
          if (typeof efectoEnCuenta === 'function') {
            const e = r2(efectoEnCuenta(state.movimientos, c.id));
            if (Math.abs(e - c.saldo) > 0.01) issues.push(`cuenta ${c.nombre}: saldo ${c.saldo} pero el historial da ${e}`);
          }
          if (!isFinite(c.saldo)) issues.push(`cuenta ${c.nombre}: saldo no numérico ${c.saldo}`);
        }
        return issues;
      });
    },
    async done() { await browser.close(); },
  };
  return h;
}
module.exports = { start };

// Selector de íconos de categorías: gestos que no cierran la hoja, búsqueda, pestañas, borrador y sin conexión.
const { start } = require('./lib');
const SEED = require('./seed');
const assert = (ok, msg) => { if (!ok) { console.log('FALLA:', msg); process.exitCode = 1; } else console.log('ok  ', msg); };

(async () => {
  const h = await start({ outDir: process.env.OUT || './qa-out/iconos', dark: !!process.env.DARK });
  const p = h.page;
  await h.ev(x => localStorage.setItem('sobres_app_v2', JSON.stringify(x)), SEED()); await h.reload();
  const cdp = await h.ctx.newCDPSession(p);
  const gesto = async (x, y, dx, dy, ms = 8) => {
    const N = 10, t = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    await t('touchStart', [{ x, y }]);
    for (let i = 1; i <= N; i++) { await t('touchMove', [{ x: x + dx * i / N, y: y + dy * i / N }]); await p.waitForTimeout(ms); }
    await t('touchEnd', []); await p.waitForTimeout(450);
  };
  const abierta = async () => (await h.openSheets()).includes('sheet-categoria');
  const abrir = async () => { await h.menu('De gasto'); await p.waitForSelector('#cat-grupos button'); await p.waitForTimeout(600); };
  const elegido = () => p.textContent('#cat-elegido');
  const caja = async sel => p.locator(sel).boundingBox();

  // Gestos
  await abrir();
  await p.fill('#cat-nombre', 'Kiosco');
  assert(await elegido() === '🏪', 'el nombre sugiere el ícono: ' + await elegido());
  await h.snap('sugeridos');
  assert(!(await p.isVisible('#cat-eliminar')), 'al crear no aparece Eliminar');
  await p.click('#cat-grupos [data-g="0"]');
  const g = await caja('#cat-icons');
  for (const [n, dx, dy] of [['de costado', -200, 5], ['en diagonal', -180, 120], ['hacia abajo', 0, 150], ['hacia arriba', 0, -120], ['rápido hacia abajo', 0, 140]]) {
    await gesto(g.x + 220, g.y + (dy > 0 ? 20 : 160), dx, dy, n.startsWith('rápido') ? 1 : 8);
    assert(await abierta() && await p.inputValue('#cat-nombre') === 'Kiosco', `deslizar ${n} en los íconos no cierra`);
  }
  const t = await caja('#cat-titulo');
  await gesto(t.x + 200, t.y + 10, -180, 120);
  assert(await abierta(), 'una diagonal fuera de los íconos tampoco cierra');
  await gesto(t.x + 100, t.y + 5, 0, 200);
  assert(!(await abierta()), 'arrastrar el título hacia abajo sigue cerrando');

  // Borrador
  await abrir();
  assert(await p.inputValue('#cat-nombre') === 'Kiosco' && await elegido() === '🏪', 'al reabrir sigue lo cargado');

  // Búsqueda
  const alto = (await caja('#sheet-categoria .sheet')).height;
  const primeros = async q => { await p.fill('#cat-buscar', q); return p.$$eval('#cat-icons button', b => b.slice(0, 8).map(x => x.dataset.ic)); };
  for (const [q, ic] of [['pan', '🍞'], ['nafta', '⛽'], ['cafe', '☕'], ['café', '☕'], ['empanada', '🥟'], ['colectivo', '🚌'], ['mate', '🧉'], ['monotributo', '🧾'], ['barberia', '💈'], ['novia', '❤️'], ['cigarrillos', '🚬']]) {
    const r = await primeros(q); assert(r.includes(ic), `buscar “${q}” trae ${ic}: ${r.join('')}`);
  }
  await primeros('empanada'); await h.snap('buscar');
  assert(Math.abs((await caja('#sheet-categoria .sheet')).height - alto) < 1, 'la hoja no cambia de alto al buscar');
  assert((await primeros('zzzz')).length === 0 && /Nada/.test(await p.textContent('#cat-icons')), 'sin resultados lo dice');
  await primeros('mate'); await p.click('#cat-icons [data-ic="🧉"]');
  await p.fill('#cat-buscar', ''); await p.fill('#cat-nombre', 'Kiosco y mate');
  assert(await elegido() === '🧉', 'lo elegido a mano no lo pisa el nombre');
  await p.click('#sheet-categoria .primary'); await p.waitForTimeout(400);
  const c = (await h.state()).categorias.at(-1);
  assert(c.nombre === 'Kiosco y mate' && c.icon === '🧉', 'se crea con el ícono elegido');
  await abrir();
  assert(await p.inputValue('#cat-nombre') === '', 'después de crear arranca vacía');
  for (let i = 0; i < 7; i++) { await p.click(`#cat-grupos [data-g="${i}"]`); if (i < 2) await h.snap('grupo-' + i); }
  assert(await h.ev(() => document.documentElement.scrollWidth <= innerWidth), 'nada se sale de ancho');
  await h.closeSheets(); await p.waitForTimeout(300);

  // Editar: trae el ícono guardado y no toca el borrador
  await h.ev(() => { catEditMode = true; abrirCategoriaKeypad('gasto', state.categorias.at(-1).id); });
  await p.waitForTimeout(500);
  assert(await elegido() === '🧉' && await p.getAttribute('#cat-icons [data-ic="🧉"]', 'aria-pressed') === 'true', 'editar trae el ícono actual marcado');
  await h.snap('editar');
  await h.closeSheets(); await h.ev(() => exitCatEditMode());

  // Pantalla chica y teclado abierto (se simula el visualViewport)
  await p.setViewportSize({ width: 360, height: 640 }); await p.waitForTimeout(200);
  await abrir(); await h.snap('chica');
  const btn = await caja('#sheet-categoria .primary');
  assert(btn.y + btn.height <= 640, 'en 360×640 el botón queda a la vista');
  await h.ev(() => { const v = visualViewport; Object.defineProperty(v, 'height', { value: 380, configurable: true }); v.dispatchEvent(new Event('resize')); });
  await p.fill('#cat-buscar', 'pan'); await p.waitForTimeout(200);
  const g2 = await caja('#cat-icons');
  await h.snap('teclado');
  assert(g2.y + 46 < 380, `con el teclado abierto se ven resultados (${Math.round(g2.y)})`);

  // Sin la lista (sin conexión y sin copia): quedan los sugeridos
  await h.ctx.route(/iconos\.json/, r => r.abort());
  await h.ev(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); });
  await h.reload();
  await h.menu('De gasto'); await p.waitForTimeout(500);
  assert(await p.locator('#cat-icons button').count() > 20, 'sin la lista igual hay íconos para elegir');

  const err = h.errors.filter(e => !/supabase|ERR_FAILED|Failed to load/i.test(e));
  assert(!err.length, 'sin errores: ' + err.join(' | '));
  await h.browser.close();
})();

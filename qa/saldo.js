// Saldo a la vista al elegir cuenta: lo que dice la línea tiene que ser lo que queda después de anotar.
const { start } = require('./lib');
const SEED = require('./seed');
const assert = (ok, msg) => { if (!ok) { console.log('FALLA:', msg); process.exitCode = 1; } else console.log('ok  ', msg); };

(async () => {
  const h = await start({ outDir: process.env.OUT || './qa-out/saldo', time: '2026-12-15T10:00:00-03:00', dark: !!process.env.DARK });
  const p = h.page;
  await p.setViewportSize({ width: 360, height: 740 });
  const s0 = SEED(); s0.cuentas.find(c => c.id === 'c_mp').nombre = 'Naranja X';
  await h.ev(x => localStorage.setItem('sobres_app_v2', JSON.stringify(x)), s0); await h.reload();
  const linea = async id => { await p.waitForTimeout(60); return p.textContent('#' + id); };
  const mal = id => p.$eval('#' + id, e => e.classList.contains('mal'));
  const saldo = id => h.ev(i => fmt(state.cuentas.find(c => c.id === i).saldo), id);
  const teclas = async t => { for (const d of t) await p.click(`#sheet-keypad .keypad button:text-is("${d}")`); };
  const espera = async (id, texto, msg) => { const t = await linea(id); assert(t === texto, `${msg}: "${t}"${t === texto ? '' : ` (esperaba "${texto}")`}`); };
  const hoja = async f => { await h.closeSheets(); await p.waitForTimeout(150); await h.ev(x => { eval(x); }, f); await p.waitForTimeout(150); };

  // Gasto en el teclado
  await h.click('.cat-card:has-text("Comida")');
  await espera('kp-saldo', 'Efectivo: $126.000', 'al abrir, saldo de la primera cuenta');
  await h.select('#kp-cuenta', 'c_mp');
  await espera('kp-saldo', 'Naranja X: $127.000', 'al cambiar de cuenta, su saldo');
  assert(await p.textContent('#kp-cuenta-nombre') === 'Naranja X', 'el campo cerrado muestra el nombre');
  assert(await p.$eval('#sheet-keypad .sheet', e => e.scrollHeight <= e.clientHeight), 'el teclado entra entero en 740 px');
  await teclas('4500');
  await espera('kp-saldo', 'Naranja X: $127.000 · quedan $122.500', 'con el monto, lo que queda');
  await h.snap('gasto');
  await p.click('#sheet-keypad [aria-label="Borrar"]');
  await espera('kp-saldo', 'Naranja X: $127.000 · quedan $126.550', 'borrar una cifra actualiza');
  await h.click('#kp-confirm-btn');
  assert(await saldo('c_mp') === '$126.550', 'anotado, queda lo que decía');

  // Más de lo que hay: avisa y deja seguir
  await hoja("abrirCategoriaKeypad('gasto','k_comida')");
  await teclas('130000');
  await espera('kp-saldo', 'Efectivo: $126.000 · faltan $4.000', 'si no alcanza, cuánto falta');
  assert(await mal('kp-saldo'), 'y lo marca');
  await h.snap('no-alcanza');
  await h.click('#kp-confirm-btn');
  assert(await saldo('c_ef') === '-$4.000', 'igual se puede anotar');
  await p.click('#toast .toast-accion'); await p.waitForTimeout(300);
  assert(await saldo('c_ef') === '$126.000', 'deshecho');

  // Sale de un sobre
  await hoja("abrirCategoriaKeypad('gasto','k_comida')");
  await h.select('#kp-fuente', 's_cuch'); await teclas('4500');
  await espera('kp-saldo', 'Cuchillas: $25.000 · quedan $20.500', 'gasto desde un sobre');
  await teclas('0');
  await espera('kp-saldo', 'Cuchillas pone $25.000 y el resto sale de Efectivo: $126.000 · quedan $106.000', 'el sobre no alcanza');
  await h.snap('sobre-y-cuenta');
  await h.click('#kp-confirm-btn');
  assert(await saldo('c_ef') === '$106.000', 'anotado, la cuenta queda como decía');
  const g = await h.ev(() => state.movimientos.find(m => m.tipo === 'gasto' && m.sobreId === 's_cuch').id);

  // Corregir ese gasto
  await hoja(`abrirEditarMov('${g}')`);
  await espera('em-saldo', '', 'sin cambios, no repite nada');
  await p.fill('#em-monto', '30000');
  await espera('em-saldo', 'Quedan $121.000', 'corregir: solo la diferencia');
  await h.select('#em-fuente', '');
  await espera('em-saldo', 'Quedan $96.000', 'corregir sin el sobre');
  await h.snap('corregir');
  await p.evaluate(() => confirmarEditarMov()); await p.waitForTimeout(300);
  assert(await saldo('c_ef') === '$96.000', 'corregido, queda lo que decía');

  // En cuotas no sale plata; ingreso suma
  await hoja("abrirCategoriaKeypad('gasto','k_comida')");
  await h.select('#kp-fuente', '__cuotas');
  await espera('kp-saldo', '', 'en cuotas no muestra saldo');
  await hoja("abrirCategoriaKeypad('ingreso','k_cortes')"); await teclas('5000');
  await espera('kp-saldo', 'Efectivo: $96.000 · quedan $101.000', 'ingreso');

  // Sobres y deudas
  await hoja("abrirAportar('s_alq')");
  await p.fill('#aportar-monto', '1000');
  await espera('aportar-saldo', 'Quedan $95.000', 'aportar');
  assert(/Naranja X · \$126\.550/.test(await p.textContent('#aportar-origen')), 'la lista trae el saldo de cada cuenta');
  await h.snap('aportar');
  await hoja("pagarSobre('s_cuota')");
  await espera('df-cuenta-saldo', 'Quedan $76.000', 'pagar una cuota con faltante, desde la cuenta');
  await espera('df-respaldo-saldo', 'Quedan $5.000', 'y desde el respaldo');
  await h.snap('cuota');
  await hoja("opcCuentaId='c_ef'; openSheet('sheet-transferencia')");
  await p.fill('#tr-monto', '1000');
  await espera('tr-saldo', 'Efectivo: $96.000 · quedan $95.000', 'transferir muestra el origen');
  await h.snap('transferir');
  await h.closeSheets();

  const inv = await h.invariants(); assert(inv.length === 0, 'cuentas cuadran ' + JSON.stringify(inv));
  assert(h.errors.length === 0, 'sin errores JS ' + JSON.stringify(h.errors));
  await h.done();
})();

/* ---------- Saldo a la vista al elegir de dónde sale la plata ----------
 * - Las opciones de cuenta ya traen su saldo (opcionCuentaHTML, en app.js).
 * - Debajo del campo, una línea dice cómo queda con el monto escrito (en el teclado, también cuánto hay).
 *   Si no alcanza, avisa en ámbar; nunca bloquea.
 * No cambia datos. Se carga después de los módulos que llenan los formularios y antes de ui.js.
 */
(function(){
  const $ = id => document.getElementById(id);
  const val = id => ($(id) || {}).value || '';
  const num = id => Math.max(0, parseFloat(val(id)) || 0);
  const cuentaDe = id => state.cuentas.find(c => c.id === val(id));
  const sobreDe = id => state.sobres.find(s => s.id === val(id));
  const guardado = s => Math.max(0, s.guardado || 0);

  // "Efectivo: $84.000 · quedan $79.500"
  function linea(nombre, hay, sale){
    const queda = centavos(hay - sale);
    const base = `${nombre}: ${fmt(hay)}`;
    if (!sale) return { txt: base, mal: hay < 0 };
    return queda < 0 ? { txt: `${base} · faltan ${fmt(-queda)}`, mal: true } : { txt: `${base} · quedan ${fmt(queda)}` };
  }
  // Donde el selector ya muestra el saldo, la línea solo dice lo que cambia: "Quedan $79.500".
  function cambio(hay, sale){
    const queda = centavos(hay - sale);
    if (!sale) return null;
    return queda < 0 ? { txt: `Faltan ${fmt(-queda)}`, mal: true } : { txt: `Quedan ${fmt(queda)}` };
  }
  // Gasto: sale primero del sobre elegido y el resto de la cuenta.
  function deGasto(cuenta, fuente, monto){
    if (fuente === FUENTE_CUOTAS || !cuenta) return null;
    const s = state.sobres.find(x => x.id === fuente);
    if (!s) return linea(cuenta.nombre, cuenta.saldo, monto);
    const hay = guardado(s), resto = centavos(monto - hay);
    if (resto <= 0) return linea(s.nombre, hay, monto);
    const r = linea(cuenta.nombre, cuenta.saldo, resto);
    return { txt: `${s.nombre} pone ${fmt(hay)} y el resto sale de ${r.txt}`, mal: r.mal };
  }
  // Corregir un movimiento: el original se deshace, así que solo cuenta la diferencia.
  function deCorreccion(){
    const m = state.movimientos.find(x => x.id === editMovId), c = cuentaDe('em-cuenta');
    if (!m || !c) return null;
    const monto = num('em-monto'), signo = m.tipo === 'ingreso' ? 1 : -1;
    const fuente = m.tipo === 'gasto' ? val('em-fuente') : '';
    if (fuente === FUENTE_CUOTAS) return null;
    const s = state.sobres.find(x => x.id === fuente);
    const pone = s ? Math.min(monto, guardado(s) + (s.id === m.sobreId ? (m.sobreCubierto || 0) : 0)) : 0;
    const original = c.id === m.cuentaId ? signo * (m.monto - (m.sobreCubierto || 0)) : 0;
    const queda = centavos(c.saldo - original + signo * (monto - pone));
    if (!monto || Math.abs(queda - c.saldo) < 0.01) return null;
    return { txt: `${queda < 0 ? 'Queda en' : 'Quedan'} ${fmt(queda)}`, mal: queda < 0 };
  }
  function deIngreso(c, monto){
    return c && { txt: `${c.nombre}: ${fmt(c.saldo)}${monto ? ` · quedan ${fmt(c.saldo + monto)}` : ''}` };
  }
  function deTransferencia(){
    const c = state.cuentas.find(x => x.id === opcCuentaId);
    if (!c) return null;
    const libre = Math.max(0, saldoNoAsignado(c.id)), r = linea(c.nombre, libre, num('tr-monto'));
    if (libre < c.saldo - 0.005) r.txt = r.txt.replace(': ', ', sin contar sobres: ');
    return r;
  }

  // hoja → [id de la línea, campo después del que va, cálculo]
  const VISORES = {
    'sheet-keypad': [['kp-saldo', '.kp-opciones', () => {
      const monto = parseInt(kpValue || '0', 10);
      return kpMode === 'gasto' ? deGasto(cuentaDe('kp-cuenta'), val('kp-fuente'), monto) : deIngreso(cuentaDe('kp-cuenta'), monto);
    }]],
    'sheet-gasto': [['gasto-saldo', '#gasto-fuente', () => deGasto(cuentaDe('gasto-cuenta'), val('gasto-fuente'), num('gasto-monto'))]],
    'sheet-editar-mov': [['em-saldo', '#em-cuenta', deCorreccion]],
    'sheet-aportar': [['aportar-saldo', '#aportar-origen', () => { const c = cuentaDe('aportar-origen'); return c && cambio(c.saldo, num('aportar-monto')); }]],
    'sheet-deficit': [
      ['df-respaldo-saldo', '#df-respaldo', () => { const s = sobreDe('df-respaldo'); return s && cambio(guardado(s), num('df-monto')); }],
      ['df-cuenta-saldo', '#df-cuenta', () => { const c = cuentaDe('df-cuenta'); return c && cambio(c.saldo, num('df-monto')); }],
    ],
    'sheet-ingreso-cuenta': [['ic-saldo', '#ic-cuenta', () => { const c = cuentaDe('ic-cuenta'); return c && cambio(c.saldo, -num('ic-monto')); }]],
    'sheet-transferencia': [['tr-saldo', '#tr-titulo', deTransferencia]],
  };

  function actualizar(hojaId){
    for (const [id, , calc] of VISORES[hojaId]){
      const r = calc();
      $(id).textContent = r ? r.txt : '';
      $(id).classList.toggle('mal', !!(r && r.mal));
    }
    if (hojaId === 'sheet-keypad'){
      const sel = $('kp-cuenta');
      $('kp-cuenta-nombre').textContent = (cuentaDe('kp-cuenta') || {}).nombre || (sel.options[0] || {}).textContent || '';
    }
  }

  for (const [hojaId, visores] of Object.entries(VISORES)){
    const hoja = $(hojaId);
    for (const [id, despuesDe] of visores){
      const p = document.createElement('p');
      p.id = id; p.className = 'saldo-ver'; p.setAttribute('aria-live', 'polite');
      hoja.querySelector(despuesDe).after(p);
    }
    const ver = () => { if (hoja.classList.contains('open')) actualizar(hojaId); };
    hoja.addEventListener('input', ver);
    hoja.addEventListener('change', ver);
    // Teclas del teclado y atajos de monto. Va en .sheet porque ahí se corta la propagación del click.
    hoja.querySelector('.sheet').addEventListener('click', () => setTimeout(ver, 0));
    // Corre cuando ya terminó el código que abre la hoja y completa sus campos.
    new MutationObserver(ver).observe(hoja, { attributes: true, attributeFilter: ['class'] });
  }
})();

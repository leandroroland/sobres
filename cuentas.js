/* ---------- Cuentas por función, cuotas de tarjeta y ajustes auditables ----------
 * - Cada cuenta tiene una función: caja/efectivo del local, banco/billetera (transferencias,
 *   QR, débito) o reserva (plata comprometida en sobres). Las de reserva no cuentan como libres.
 * - Corregir el saldo a mano deja un movimiento "ajuste" con el motivo, el antes y el después.
 * - Deudas en cuotas con día de cierre y vencimiento de la tarjeta: la app calcula la primera
 *   cuota y muestra lo que ya está comprometido para el mes que viene.
 * Se carga después de app.js, deudas.js y sobres.js.
 */
const FUNCIONES_CUENTA = {
  efectivo: { label: 'Caja / efectivo', badge: 'efectivo' },
  digital:  { label: 'Banco / billetera', badge: 'digital' },
  reserva:  { label: 'Reserva', badge: 'reserva' },
};
function cuentaFuncion(c){
  if (!c) return 'efectivo';
  if (c.funcion && FUNCIONES_CUENTA[c.funcion]) return c.funcion;
  if (state.sobres.some(s => s.cuentaId === c.id && s.estado === 'activo')) return 'reserva';
  return /efectivo|caja/i.test(c.nombre) ? 'efectivo' : 'digital';
}
// Una cuenta es de reserva si se marcó así o si tiene sobres activos.
cuentaEsReserva = function(cuentaId){
  const c = state.cuentas.find(x => x.id === cuentaId);
  return (c && c.funcion === 'reserva') || state.sobres.some(s => s.cuentaId === cuentaId && s.estado === 'activo');
};

/* ---------- Formularios de cuenta ---------- */
const fillSheetExtrasCuentas = fillSheetExtras;
fillSheetExtras = function(id){
  fillSheetExtrasCuentas(id);
  if (id === 'sheet-cuenta'){
    document.getElementById('cu-funcion').value = 'digital';
  }
  if (id === 'sheet-editar-cuenta'){
    const c = state.cuentas.find(x => x.id === opcCuentaId);
    document.getElementById('ec-funcion').value = cuentaFuncion(c);
    document.getElementById('ec-motivo').value = '';
    document.getElementById('ec-saldo-actual').textContent = `Saldo actual: ${fmt(c.saldo)}`;
  }
  if (id === 'sheet-cuenta-detalle'){
    const c = state.cuentas.find(x => x.id === opcCuentaId);
    const comprometido = state.sobres.filter(s => s.cuentaId === c.id && s.estado === 'activo')
      .reduce((a, s) => a + Math.max(0, s.guardado), 0);
    document.getElementById('cd-tipo').textContent = cuentaEsReserva(c.id)
      ? (comprometido ? `Reserva · ${fmt(comprometido)} de sobres` : 'Reserva · sin sobres') : FUNCIONES_CUENTA[cuentaFuncion(c)].label;
    // A una reserva la plata entra aportando a un sobre, no como ingreso.
    const anotar = document.getElementById('cd-anotar');
    if (anotar) anotar.style.display = cuentaEsReserva(c.id) ? 'none' : '';
    // Últimos movimientos de esta cuenta (lo que explica su saldo).
    const movs = state.movimientos.filter(m => { const x = movCuentas(m); return x.mas === c.id || x.menos === c.id; })
      .sort((a, b) => (b.fecha + (b.hora || '')).localeCompare(a.fecha + (a.hora || ''))).slice(0, 8);
    const box = document.getElementById('cd-movs');
    if (box) box.innerHTML = movs.length ? `<h3 class="cd-movs-tit">Últimos movimientos</h3>
      <div class="cd-movs-lista">${movs.map(m => { const x = movCuentas(m); const v = (x.mas === c.id ? 1 : -1) * m.monto;
        return `<div class="disp-fila"><span>${escHtml(nombreMovCorto(m))}<small>${escHtml(diaLabel(m.fecha))}${m.hora ? ' · ' + escHtml(m.hora) : ''}</small></span><b style="color:${v > 0 ? 'var(--green)' : 'var(--text)'}">${v > 0 ? '+' : '−'}${fmt(Math.abs(v))}</b></div>`; }).join('')}</div>
      <button class="link-btn" onclick="verMovimientosCuenta('${c.id}')">Ver todos</button>` : '';
  }
};
function nombreMovCorto(m){
  if (m.tipo === 'gasto' || m.tipo === 'ingreso'){
    const list = m.tipo === 'gasto' ? state.categorias : state.categoriasIngreso;
    return ((list.find(x => x.id === m.catId) || {}).nombre) || m.catNombre || (m.tipo === 'gasto' ? 'Gasto' : 'Ingreso');
  }
  if (m.tipo === 'aporte') return 'A ' + (m.sobreNombre || 'un sobre');
  if (m.tipo === 'retiro_sobre') return 'De ' + (m.sobreNombre || 'un sobre');
  if (m.tipo === 'pago_sobre') return 'Pago de ' + (m.sobreNombre || 'sobre');
  if (m.tipo === 'transferencia') return 'Transferencia';
  if (m.tipo === 'ajuste') return m.inicial ? 'Saldo inicial' : 'Ajuste de saldo';
  return m.tipo;
}
function abrirGastoDeCuenta(cuentaId){
  document.getElementById('sheet-cuenta-detalle').classList.remove('open');
  abrirCategoriaKeypad('gasto', null);
  if (openSheetsCount > 1) openSheetsCount--;
  const sel = document.getElementById('kp-cuenta'); if (sel) sel.value = cuentaId;
}
function verMovimientosCuenta(cuentaId){
  closeSheet('sheet-cuenta-detalle');
  showScreen('screen-historial');
  if (typeof limpiarFiltrosHist === 'function') limpiarFiltrosHist();
  const f = document.getElementById('hf-cuenta');
  if (f){ if (typeof llenarFiltrosHistorial === 'function') llenarFiltrosHistorial(); f.value = cuentaId; }
  if (typeof setHistFilter === 'function') setHistFilter('todo');
  const d = document.getElementById('hist-mas-filtros'); if (d) d.open = true;
}
const crearCuentaBase = crearCuenta;
crearCuenta = function(){
  const funcion = document.getElementById('cu-funcion').value;
  const antes = new Set(state.cuentas.map(c => c.id));
  crearCuentaBase();
  const c = state.cuentas.find(x => !antes.has(x.id));
  if (c){
    c.funcion = funcion;
    // El saldo con el que arranca queda en el historial, así los saldos siempre se pueden reconstruir.
    if (Math.abs(c.saldo) >= 0.01){
      state.movimientos.push({ id: uid(), tipo: 'ajuste', fecha: todayStr(), hora: horaAhora(),
        cuentaId: c.id, cuentaNombre: c.nombre, monto: c.saldo, inicial: true, saldoAntes: 0, saldoDespues: c.saldo });
    }
    save(); renderAll();
  }
};

// Editar cuenta: el cambio de saldo queda como movimiento de ajuste con motivo.
confirmarEditarCuenta = function(){
  const nombre = document.getElementById('ec-nombre').value.trim();
  const saldoTxt = document.getElementById('ec-saldo').value;
  const motivo = document.getElementById('ec-motivo').value.trim();
  const funcion = document.getElementById('ec-funcion').value;
  if (!nombre){ toast('Poné un nombre'); return; }
  const c = state.cuentas.find(x => x.id === opcCuentaId);
  const nuevo = saldoTxt === '' ? c.saldo : Math.round(parseFloat(saldoTxt) * 100) / 100;
  const diff = Math.round((nuevo - c.saldo) * 100) / 100;
  if (Math.abs(diff) >= 0.01 && !motivo){ toast('Contá por qué cambia el saldo (queda en el historial)'); return; }
  c.nombre = nombre;
  c.funcion = funcion;
  if (Math.abs(diff) >= 0.01){
    const ahora = nowDatetimeLocal().split('T');
    state.movimientos.push({ id: uid(), tipo: 'ajuste', fecha: ahora[0], hora: ahora[1],
      cuentaId: c.id, cuentaNombre: c.nombre, monto: diff, descripcion: motivo,
      saldoAntes: c.saldo, saldoDespues: nuevo });
    c.saldo = nuevo;
  }
  save(); closeSheet('sheet-editar-cuenta'); renderAll();
  toast(Math.abs(diff) >= 0.01 ? `Ajuste de ${diff > 0 ? '+' : '-'}${fmt(Math.abs(diff))} registrado` : 'Cuenta actualizada');
};

/* ---------- Pantalla de cuentas: agrupadas por función ---------- */
renderCuentas = function(){
  const editSlot = document.getElementById('acc-edit-bar-slot');
  editSlot.innerHTML = cuentaEditMode
    ? `<div class="edit-bar"><span>Mantené presionado y arrastrá para reordenar</span><button onclick="exitCuentaEditMode()">Listo</button></div>` : '';
  const list = document.getElementById('cuentas-list');
  list.classList.toggle('reorder-mode', cuentaEditMode);
  const funcionDe = c => cuentaEsReserva(c.id) ? 'reserva' : cuentaFuncion(c);
  const totalTodo = state.cuentas.reduce((a, c) => a + c.saldo, 0);
  const enSobres = state.sobres.filter(s => s.estado === 'activo').reduce((a, s) => a + Math.max(0, s.guardado), 0);
  const libre = state.cuentas.filter(c => funcionDe(c) !== 'reserva').reduce((a, c) => a + c.saldo, 0);
  const pct = n => totalTodo > 0 ? Math.max(0, Math.min(100, n / totalTodo * 100)) : 0;
  const resumen = state.cuentas.length ? `<div class="card total-card">
    <span class="eyebrow">Tenés en total</span>
    <div class="total-val">${fmt(totalTodo)}</div>
    <div class="barra-partes" aria-hidden="true"><span style="width:${pct(libre)}%; background:var(--accent)"></span><span style="width:${pct(enSobres)}%; background:var(--kraft)"></span></div>
    <div class="leyenda">
      <span><i style="background:var(--accent)"></i>Para usar ${fmt(libre)}</span>
      <span><i style="background:var(--kraft)"></i>En sobres ${fmt(enSobres)}</span>
    </div>
  </div>` : `<div class="empty">Sumá tus cuentas (efectivo, Mercado Pago, banco) para que los saldos sean reales.</div>`;
  const ICON_F = { efectivo: '💵', digital: '📱', reserva: '🔒' };
  const tarjeta = c => {
    const f = funcionDe(c);
    const sobres = state.sobres.filter(s => s.cuentaId === c.id && s.estado === 'activo');
    const guardadoAca = sobres.reduce((a, s) => a + Math.max(0, s.guardado), 0);
    const sub = f === 'reserva'
      ? (sobres.length ? `${escHtml(sobres.map(s => s.nombre).join(', '))}` : 'Sin sobres')
      : FUNCIONES_CUENTA[f].label;
    const libreReserva = f === 'reserva' && sobres.length ? c.saldo - guardadoAca : 0;
    return `
    <button class="card acc-card" data-cuenta-id="${c.id}" onclick="abrirOpcionesCuenta('${c.id}')">
      <div class="card-top" style="margin-bottom:0">
        <div class="card-left">
          <div class="icon-box" style="background:var(--${f === 'reserva' ? 'purple' : colorFor(c.id)}-bg)">${ICON_F[f] || '💳'}</div>
          <div>
            <div class="card-name">${escHtml(c.nombre)}</div>
            <div class="card-sub">${sub}</div>
            ${Math.abs(libreReserva) >= 1 ? `<div class="card-sub" style="color:${libreReserva < 0 ? 'var(--red)' : 'var(--text-2)'}">${libreReserva < 0 ? `Faltan ${fmt(-libreReserva)} para cubrir los sobres` : `${fmt(libreReserva)} sin asignar a sobres`}</div>` : ''}
          </div>
        </div>
        <div class="acc-saldo">${fmt(c.saldo)}</div>
      </div>
    </button>`;
  };
  const grupo = (titulo, lista) => lista.length ? `<div class="grupo-titulo"><span>${titulo}</span><span>${fmt(lista.reduce((a, c) => a + c.saldo, 0))}</span></div>${lista.map(tarjeta).join('')}` : '';
  // En modo reordenar se muestra la lista plana para poder arrastrar en el orden real.
  list.innerHTML = resumen + (cuentaEditMode ? state.cuentas.map(tarjeta).join('')
    : grupo('Para el día', state.cuentas.filter(c => funcionDe(c) !== 'reserva')) + grupo('Reservas', state.cuentas.filter(c => funcionDe(c) === 'reserva')));
};

/* ---------- Cuotas de tarjeta: cierre, vencimiento y mes que viene ---------- */
// Primera cuota de una compra con tarjeta: si compraste después del cierre, entra en el resumen siguiente.
function primerVencimientoTarjeta(fechaCompra, diaCierre, diaVence){
  const [y, m, d] = fechaCompra.split('-').map(Number);
  const mesCierre = d <= diaCierre ? 0 : 1;               // cierre de este mes o del siguiente
  const base = `${y}-${String(m).padStart(2, '0')}-01`;
  const cierre = addMonthsStr(base, mesCierre, diaCierre);
  // El vencimiento es el primero con ese día que cae después del cierre.
  let vence = addMonthsStr(cierre.slice(0, 8) + '01', 0, diaVence);
  if (vence <= cierre) vence = addMonthsStr(cierre.slice(0, 8) + '01', 1, diaVence);
  return vence;
}
function actualizarPreviewTarjeta(){
  const compra = document.getElementById('dd-compra').value;
  const cierre = parseInt(document.getElementById('dd-cierre').value, 10);
  const vence = parseInt(document.getElementById('dd-dia-vence').value, 10);
  const total = parseFloat(document.getElementById('dd-monto-total').value);
  const cuotas = parseInt(document.getElementById('dd-total').value, 10);
  if (total > 0 && cuotas > 0) document.getElementById('dd-cuota').value = Math.round((total / cuotas) * 100) / 100;
  const out = document.getElementById('dd-preview');
  if (compra && cierre >= 1 && cierre <= 31 && vence >= 1 && vence <= 31){
    const primera = primerVencimientoTarjeta(compra, cierre, vence);
    document.getElementById('dd-vence').value = primera;
    out.textContent = `Primera cuota: vence el ${fechaCorta(primera)}.`;
  } else out.textContent = '';
}
const abrirNuevaDeudaBase = abrirNuevaDeuda;
abrirNuevaDeuda = function(){
  abrirNuevaDeudaBase();
  ['dd-compra', 'dd-cierre', 'dd-dia-vence', 'dd-monto-total'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('dd-preview').textContent = '';
  const tj = document.getElementById('dd-tarjeta'); if (tj) tj.open = false;
};
const guardarDeudaBase = guardarDeuda;
guardarDeuda = function(){
  actualizarPreviewTarjeta();
  const antes = new Set((state.deudas || []).map(d => d.id));
  const extra = {
    fechaCompra: document.getElementById('dd-compra').value || null,
    diaCierre: parseInt(document.getElementById('dd-cierre').value, 10) || null,
    montoTotalCompra: parseFloat(document.getElementById('dd-monto-total').value) || null,
  };
  guardarDeudaBase();
  const d = (state.deudas || []).find(x => !antes.has(x.id));
  if (d){
    Object.assign(d, extra);
    if (extra.montoTotalCompra) d.montoTotal = extra.montoTotalCompra;
    const s = sobreDeDeuda(d);
    if (s) s.tipo = 'fijo';
    save(); renderAll();
  }
};

// Vencimientos de cuotas que caen en un mes (YYYY-MM).
function cuotasDeDeudaEnMes(d, mes){
  if (d.estado !== 'activa' || !d.proximoVencimiento) return [];
  const restantes = d.cuotasTotal ? Math.max(0, d.cuotasTotal - (d.cuotasPagadas || 0)) : 24;
  const out = [];
  for (let k = 0; k < restantes; k++){
    const f = addMonthsStr(d.proximoVencimiento, k, d.diaVencimiento);
    if (f.slice(0, 7) === mes) out.push({ fecha: f, monto: d.montoCuota, n: (d.cuotasPagadas || 0) + k + 1 });
    if (f.slice(0, 7) > mes) break;
  }
  return out;
}
function mesSiguiente(){ return addMonthsStr(todayStr().slice(0, 8) + '01', 1).slice(0, 7); }
function comprometidoEnMes(mes){
  const porAcreedor = {};
  let cuotas = 0;
  for (const d of deudasActivas()){
    for (const c of cuotasDeDeudaEnMes(d, mes)){
      cuotas += c.monto;
      const k = d.acreedor || d.nombre;
      porAcreedor[k] = (porAcreedor[k] || 0) + c.monto;
    }
  }
  // Sobres mensuales (sin las cuotas, que ya se contaron arriba).
  const fijos = state.sobres.filter(s => s.estado === 'activo' && s.recurrencia === 'mensual' && !s.deudaId)
    .reduce((a, s) => a + s.monto, 0);
  return { cuotas, fijos, porAcreedor, total: cuotas + fijos };
}
function renderMesQueViene(){
  const box = document.getElementById('home-mes-que-viene');
  if (!box) return;
  const mes = mesSiguiente();
  const r = comprometidoEnMes(mes);
  if (r.total <= 0){ box.innerHTML = ''; return; }
  const meses = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const nombreMes = meses[Number(mes.slice(5, 7)) - 1];
  box.innerHTML = `<div class="card" style="margin-bottom:10px">
    <div class="card-top" style="margin-bottom:6px"><div class="card-name">Ya comprometido para ${nombreMes}</div><div style="font-weight:600; color:var(--red)">${fmt(r.total)}</div></div>
    <div class="faltante-row">Cuotas ${fmt(r.cuotas)} · Gastos fijos mensuales ${fmt(r.fijos)}</div>
    ${Object.entries(r.porAcreedor).map(([k, v]) => `<div class="progress-row"><span>${escHtml(k)}</span><span>${fmt(v)}</span></div>`).join('')}
  </div>`;
}
const renderAllCuentas = renderAll;
renderAll = function(){ renderAllCuentas(); renderMesQueViene(); };

renderAll();

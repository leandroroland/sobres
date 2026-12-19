/* ---------- Enlazar gastos a sobres y a deudas ----------
 * - "Sale de" en cada gasto: de la cuenta (plata libre), de un sobre, o en cuotas.
 * - De un sobre: lo que tenga el sobre pasa a la cuenta con la que pagaste (retiro enlazado)
 *   y el gasto queda marcado con ese sobre. Así "Podés gastar hoy" no lo cuenta dos veces
 *   y en el historial se ve en qué se fue cada sobre. Anular uno anula los dos.
 * - En cuotas: abre "Nueva deuda" con la compra ya cargada; la deuda guarda qué compraste
 *   (categoría, fecha, monto) y cada cuota que pagás queda enlazada a la deuda.
 * Se carga después de cuentas.js y ANTES de historial.js (que envuelve eliminarMovimiento).
 */
const FUENTE_CUOTAS = '__cuotas';

// Solo los mensuales: se renuevan solos cada mes con lo que sobró.
function esConsumo(s){ return !!(s && s.consumo && s.recurrencia === 'mensual'); }
// Sobres de los que puede salir un gasto: los que se van gastando y las reservas con plata.
// Las facturas y cuotas (sobres "se paga de una vez") se pagan con "Pagar" en su sobre.
function sobresParaGastar(){
  return state.sobres.filter(s => s.estado === 'activo' && !s.deudaId &&
    (esConsumo(s) || (sobreTipo(s) !== 'fijo' && s.guardado > 0)));
}
function sobreDeCategoria(catId){
  return catId ? state.sobres.find(s => s.estado === 'activo' && esConsumo(s) && s.catId === catId) : null;
}

/* ---------- Selector "Sale de" ---------- */
let fuentePreferida = null; // la elige "Registrar gasto" desde un sobre
function llenarFuentes(pref, catId){
  const sel = document.getElementById(pref + '-fuente');
  if (!sel) return;
  const sobres = sobresParaGastar();
  sel.innerHTML = `<option value="">Lo disponible</option>` +
    sobres.map(s => `<option value="${s.id}">Sobre ${escHtml(s.icon || '')} ${escHtml(s.nombre)} · tiene ${fmt(Math.max(0, s.guardado))}</option>`).join('') +
    `<option value="${FUENTE_CUOTAS}">En cuotas (tarjeta, Go Cuotas): crea la deuda</option>`;
  const auto = fuentePreferida || (sobreDeCategoria(catId) || {}).id || '';
  sel.value = [...sel.options].some(o => o.value === auto) ? auto : '';
  fuentePreferida = null;
  actualizarHintFuente(pref);
}
function actualizarHintFuente(pref){
  const sel = document.getElementById(pref + '-fuente');
  const hint = document.getElementById(pref + '-fuente-hint');
  if (!sel || !hint) return;
  const v = sel.value;
  const cuentaSel = document.getElementById(pref === 'kp' ? 'kp-cuenta' : 'gasto-cuenta');
  const cuenta = state.cuentas.find(c => c.id === cuentaSel.value);
  if (v === FUENTE_CUOTAS){
    hint.textContent = 'No sale plata hoy: se crea la deuda con sus cuotas y cada cuota se guarda en su sobre.';
  } else if (v){
    const s = state.sobres.find(x => x.id === v);
    hint.textContent = s ? `Lo que tenga ${s.nombre} (${fmt(Math.max(0, s.guardado))}) pasa a ${cuenta ? cuenta.nombre : 'la cuenta'} para pagarlo; si el gasto es mayor, el resto sale de tu plata libre.` : '';
  } else hint.textContent = '';
}

const fillSheetExtrasEnlaces = fillSheetExtras;
fillSheetExtras = function(id){
  fillSheetExtrasEnlaces(id);
  if (id === 'sheet-keypad') llenarFuentes('kp', kpMode === 'gasto' ? kpCatId : null);
  if (id === 'sheet-gasto') llenarFuentes('gasto', null);
};
// En el teclado, "Sale de" solo tiene sentido para gastos.
const abrirCategoriaKeypadEnlaces = abrirCategoriaKeypad;
abrirCategoriaKeypad = function(mode, catId){
  abrirCategoriaKeypadEnlaces(mode, catId);
  const ver = mode === 'gasto';
  ['kp-fuente', 'kp-fuente-hint'].forEach(i => { const el = document.getElementById(i); if (el) el.style.display = ver ? '' : 'none'; });
  const lbl = document.querySelector('label[for="kp-fuente"]'); if (lbl) lbl.style.display = ver ? '' : 'none';
  if (!ver) document.getElementById('kp-fuente').value = '';
};
// Cambiar la categoría del gasto suelto sugiere el sobre que la usa.
document.getElementById('gasto-cat-select')?.addEventListener('change', e => {
  const s = sobreDeCategoria(e.target.value);
  const sel = document.getElementById('gasto-fuente');
  if (s && sel && !sel.value){ sel.value = s.id; actualizarHintFuente('gasto'); }
});

/* ---------- Gasto que sale de un sobre ---------- */
let creditoSobre = 0;
const okSaldoNegativoEnlaces = okSaldoNegativo;
okSaldoNegativo = function(cuenta, monto, reintento){ return okSaldoNegativoEnlaces(cuenta, monto - creditoSobre, reintento); };

function vincularGastoASobre(g, s){
  const cubierto = centavos(Math.min(g.monto, Math.max(0, s.guardado)));
  g.sobreId = s.id; g.sobreNombre = s.nombre; g.sobreCubierto = cubierto; g.cicloSobre = s.fechaObjetivo;
  if (esConsumo(s)) s.usadoCiclo = centavos((s.usadoCiclo || 0) + g.monto);
  if (cubierto <= 0) return 0;
  const reserva = state.cuentas.find(c => c.id === s.cuentaId);
  const destino = state.cuentas.find(c => c.id === g.cuentaId);
  s.guardado = centavos(s.guardado - cubierto);
  if (reserva) reserva.saldo = centavos(reserva.saldo - cubierto);
  if (destino) destino.saldo = centavos(destino.saldo + cubierto);
  const r = { id: uid(), tipo: 'retiro_sobre', fecha: g.fecha, hora: g.hora, sobreId: s.id, sobreNombre: s.nombre,
    reservaCuentaId: s.cuentaId, destinoCuentaId: g.cuentaId, destinoCuentaNombre: destino ? destino.nombre : '',
    monto: cubierto, gastoId: g.id, descripcion: `Para pagar ${g.catNombre || 'un gasto'}` };
  g.retiroId = r.id;
  // El gasto va primero: así la nota del formulario queda en el gasto.
  const i = state.movimientos.indexOf(g);
  state.movimientos.splice(i + 1, 0, r);
  return cubierto;
}

function registrarDesdeFuente(pref, base){
  const sel = document.getElementById(pref + '-fuente');
  const fuente = sel ? sel.value : '';
  if (fuente === FUENTE_CUOTAS) return abrirDeudaDesdeGasto(pref);
  const s = fuente && state.sobres.find(x => x.id === fuente);
  if (!s) return base();
  const montoForm = pref === 'kp' ? parseInt(kpValue || '0', 10) : parseFloat(document.getElementById('gasto-monto').value);
  const antes = new Set(state.movimientos.map(m => m.id));
  creditoSobre = Math.min(montoForm || 0, Math.max(0, s.guardado));
  try { base(); } finally { creditoSobre = 0; }
  const g = state.movimientos.find(m => !antes.has(m.id) && m.tipo === 'gasto');
  if (!g) return;
  const cubierto = vincularGastoASobre(g, s);
  save(); renderAll();
  toast(cubierto >= g.monto ? `Gasto pagado con el sobre ${s.nombre}`
    : cubierto > 0 ? `${fmt(cubierto)} salieron del sobre ${s.nombre} y ${fmt(g.monto - cubierto)} de tu plata libre`
    : `El sobre ${s.nombre} estaba vacío: salió de tu plata libre`);
}
const kpConfirmEnlaces = kpConfirm;
kpConfirm = function(){
  if (kpMode !== 'gasto') return kpConfirmEnlaces();
  registrarDesdeFuente('kp', kpConfirmEnlaces);
};
const confirmarGastoEnlaces = confirmarGasto;
confirmarGasto = function(){ registrarDesdeFuente('gasto', confirmarGastoEnlaces); };

/* ---------- Gasto en cuotas: crea la deuda ---------- */
let compraPendiente = null;
function abrirDeudaDesdeGasto(pref){
  const esKp = pref === 'kp';
  const monto = esKp ? parseInt(kpValue || '0', 10) : parseFloat(document.getElementById('gasto-monto').value);
  if (!monto || monto <= 0){ toast('Ingresá un monto'); return; }
  const catId = esKp ? kpCatId : (document.getElementById('gasto-cat-select').value || null);
  const cat = catId ? state.categorias.find(c => c.id === catId) : null;
  const dt = document.getElementById(esKp ? 'kp-fecha' : 'gasto-fecha').value || nowDatetimeLocal();
  const notaEl = document.getElementById(esKp ? 'kp-nota' : 'gasto-nota');
  const nota = (notaEl?.value || '').trim();
  const [fecha, hora] = dt.split('T');
  const desde = esKp ? 'sheet-keypad' : 'sheet-gasto';
  abrirNuevaDeuda();                                    // limpia el formulario y muestra la hoja
  document.getElementById('sheet-add-menu').classList.remove('open');
  document.getElementById(desde).classList.remove('open'); // la hoja de deuda ocupa su lugar
  compraPendiente = { catId, catNombre: cat ? cat.nombre : '', monto, fecha, hora, nota };
  document.getElementById('dd-nombre').value = nota || (cat ? cat.nombre : '');
  document.getElementById('dd-monto-total').value = monto;
  document.getElementById('dd-compra').value = fecha;
  const tj = document.getElementById('dd-tarjeta'); if (tj) tj.open = true; // compra con fecha: casi siempre tarjeta
  if (notaEl) notaEl.value = '';
  actualizarPreviewTarjeta();
  toast('Completá las cuotas y la tarjeta');
}
const abrirNuevaDeudaEnlaces = abrirNuevaDeuda;
abrirNuevaDeuda = function(){ compraPendiente = null; abrirNuevaDeudaEnlaces(); };
const guardarDeudaEnlaces = guardarDeuda;
guardarDeuda = function(){
  const antes = new Set((state.deudas || []).map(d => d.id));
  const compra = compraPendiente;
  guardarDeudaEnlaces();
  const d = (state.deudas || []).find(x => !antes.has(x.id));
  if (!d) return;
  compraPendiente = null;
  if (compra){
    d.compra = compra; d.catId = compra.catId || null;
    if (!d.fechaCompra) d.fechaCompra = compra.fecha;
    save(); renderAll(); toast('Compra en cuotas registrada con su deuda');
  }
};

/* ---------- Cada cuota pagada queda enlazada a su deuda ---------- */
function enlazarPagosDeDeudas(){
  for (const m of state.movimientos){
    if (m.tipo !== 'pago_sobre' || m.deudaId) continue;
    const s = state.sobres.find(x => x.id === m.sobreId);
    if (!s || !s.deudaId) continue;
    m.deudaId = s.deudaId;
    const d = (state.deudas || []).find(x => x.id === s.deudaId);
    if (d && d.catId && !m.catId){ m.catId = d.catId; m.catNombre = (d.compra && d.compra.catNombre) || ''; }
  }
}
const saveEnlaces = save;
save = function(){ enlazarPagosDeDeudas(); if (typeof copiarDatosRecurrentes === 'function') copiarDatosRecurrentes(); saveEnlaces(); };

/* ---------- Anular un gasto enlazado anula también su retiro (y al revés) ---------- */
const eliminarMovimientoSinEnlaces = eliminarMovimiento;
eliminarMovimiento = function(movId){
  const m = state.movimientos.find(x => x.id === movId);
  eliminarMovimientoSinEnlaces(movId);
  if (!m || state.movimientos.some(x => x.id === movId)) return; // no se borró
  const parId = m.retiroId || m.gastoId;
  const par = parId && state.movimientos.find(x => x.id === parId);
  if (par){
    const conf = window.confirm;
    window.confirm = () => true;
    try { eliminarMovimientoSinEnlaces(parId); } finally { window.confirm = conf; }
    if (!state.movimientos.some(x => x.id === parId) && typeof anulados === 'function')
      anulados().push({ ...par, anuladoEn: new Date().toISOString(),
        motivoAnulacion: par.tipo === 'gasto' ? 'Anulado junto con su retiro del sobre' : 'Anulado junto con el gasto que pagaba' });
  }
  const gasto = m.tipo === 'gasto' ? m : (par && par.tipo === 'gasto' ? par : null);
  const s = gasto && gasto.sobreId && state.sobres.find(x => x.id === gasto.sobreId);
  if (s && esConsumo(s) && gasto.cicloSobre === s.fechaObjetivo) s.usadoCiclo = Math.max(0, centavos((s.usadoCiclo || 0) - gasto.monto));
  save(); renderAll();
};

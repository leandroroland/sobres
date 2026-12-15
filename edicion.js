/* ---------- Editar deudas, sobres y enlaces de gastos ----------
 * - Editar deuda (✎ en su tarjeta): nombre, a quién, cuota, cuotas, fechas, cuenta y categoría
 *   de la compra. Su sobre de cuota se actualiza solo; si cambia la cuenta, lo guardado se muda
 *   con una transferencia que queda en el historial.
 * - Editar un gasto permite cambiar de dónde salió: la cuenta, un sobre o pasarlo a cuotas.
 *   Como siempre, el original queda anulado y se carga la versión corregida.
 * Se carga después de recurrentes.js.
 */
let editingDeudaId = null;

function opcionesCategoriaGasto(sel, valor){
  sel.innerHTML = '<option value="">Sin categoría</option>' +
    state.categorias.map(c => `<option value="${c.id}">${escHtml(c.icon || '')} ${escHtml(c.nombre)}</option>`).join('');
  sel.value = valor && state.categorias.some(c => c.id === valor) ? valor : '';
}
function modoDeuda(editando){
  document.getElementById('dd-titulo').textContent = editando ? 'Editar deuda' : 'Nueva deuda en cuotas';
  document.getElementById('dd-submit-btn').textContent = editando ? 'Guardar cambios' : 'Agregar deuda';
  document.getElementById('dd-edit-hint').style.display = editando ? '' : 'none';
}

/* ---------- Alta: ahora también con categoría ---------- */
const abrirNuevaDeudaEdic = abrirNuevaDeuda;
abrirNuevaDeuda = function(){
  editingDeudaId = null;
  abrirNuevaDeudaEdic();
  modoDeuda(false);
  opcionesCategoriaGasto(document.getElementById('dd-cat'), null);
};
// Lo carga abrirDeudaDesdeGasto (enlaces.js) después de abrir: que la categoría del gasto quede elegida.
const abrirDeudaDesdeGastoEdic = abrirDeudaDesdeGasto;
abrirDeudaDesdeGasto = function(pref){
  abrirDeudaDesdeGastoEdic(pref);
  if (compraPendiente && compraPendiente.catId) document.getElementById('dd-cat').value = compraPendiente.catId;
};

/* ---------- Editar ---------- */
function abrirEditarDeuda(deudaId){
  const d = (state.deudas || []).find(x => x.id === deudaId);
  if (!d) return;
  editingDeudaId = d.id;
  const s = sobreDeDeuda(d);
  const sel = document.getElementById('dd-cuenta');
  sel.innerHTML = state.cuentas.map(c => `<option value="${c.id}">${escHtml(c.nombre)}</option>`).join('');
  sel.value = (s && s.cuentaId) || d.cuentaId || '';
  const val = (id, v) => { document.getElementById(id).value = v ?? ''; };
  val('dd-nombre', d.nombre); val('dd-acreedor', d.acreedor);
  val('dd-compra', d.fechaCompra); val('dd-cierre', d.diaCierre); val('dd-dia-vence', d.diaVencimiento);
  val('dd-monto-total', d.montoTotal); val('dd-cuota', d.montoCuota);
  val('dd-total', d.cuotasTotal); val('dd-pagadas', d.cuotasPagadas || 0); val('dd-vence', d.proximoVencimiento);
  opcionesCategoriaGasto(document.getElementById('dd-cat'), d.catId);
  document.getElementById('dd-preview').textContent = '';
  modoDeuda(true);
  openSheet('sheet-deuda');
}

// Editando, la fecha que importa es la de la próxima cuota (después de las ya pagadas).
const actualizarPreviewTarjetaEdic = actualizarPreviewTarjeta;
actualizarPreviewTarjeta = function(){
  const antes = document.getElementById('dd-vence').value;
  actualizarPreviewTarjetaEdic();
  if (!editingDeudaId) return;
  const primera = document.getElementById('dd-vence').value;
  if (!primera || primera === antes) return;
  const pagadas = parseInt(document.getElementById('dd-pagadas').value, 10) || 0;
  const dia = parseInt(document.getElementById('dd-dia-vence').value, 10) || Number(primera.slice(8, 10));
  const prox = addMonthsStr(primera, pagadas, dia);
  document.getElementById('dd-vence').value = prox;
  document.getElementById('dd-preview').textContent = `Primera cuota: ${fechaCorta(primera)}. Con ${pagadas} pagada${pagadas === 1 ? '' : 's'}, la próxima vence el ${fechaCorta(prox)}.`;
};

function moverSobreDeCuenta(s, cuentaId, motivo){
  const plata = Math.max(0, s.guardado || 0);
  if (s.cuentaId !== cuentaId && plata > 0){
    const vieja = state.cuentas.find(c => c.id === s.cuentaId);
    const nueva = state.cuentas.find(c => c.id === cuentaId);
    if (vieja) vieja.saldo = centavos(vieja.saldo - plata);
    if (nueva) nueva.saldo = centavos(nueva.saldo + plata);
    state.movimientos.push({ id: uid(), tipo: 'transferencia', fecha: todayStr(), hora: horaAhora(),
      origenId: s.cuentaId, origenNombre: vieja ? vieja.nombre : '', destinoId: cuentaId, destinoNombre: nueva ? nueva.nombre : '',
      monto: plata, descripcion: motivo });
  }
  s.cuentaId = cuentaId;
}

function guardarEdicionDeuda(){
  const d = (state.deudas || []).find(x => x.id === editingDeudaId);
  if (!d) return;
  const v = id => document.getElementById(id).value;
  const nombre = v('dd-nombre').trim(), acreedor = v('dd-acreedor').trim();
  const montoCuota = Math.round(parseFloat(v('dd-cuota')) * 100) / 100;
  const cuotasTotal = parseInt(v('dd-total'), 10) || null;
  const cuotasPagadas = parseInt(v('dd-pagadas'), 10) || 0;
  const proximo = v('dd-vence'), cuentaId = v('dd-cuenta');
  if (!nombre || !montoCuota || !proximo || !cuentaId){ toast('Completá nombre, cuota, vencimiento y cuenta'); return; }
  if (cuotasPagadas < 0){ toast('Las cuotas pagadas no pueden ser negativas'); return; }
  if (cuotasTotal && cuotasPagadas >= cuotasTotal){ toast('Si ya pagaste todas, pagá la última cuota o eliminá la deuda'); return; }
  const catId = v('dd-cat') || null;
  const cat = catId ? state.categorias.find(c => c.id === catId) : null;
  const total = parseFloat(v('dd-monto-total'));
  Object.assign(d, {
    nombre, acreedor, montoCuota, cuotasTotal, cuotasPagadas,
    montoTotal: total > 0 ? total : (cuotasTotal ? cuotasTotal * montoCuota : null),
    proximoVencimiento: proximo,
    diaVencimiento: Number(proximo.slice(8, 10)),
    fechaCompra: v('dd-compra') || null, diaCierre: parseInt(v('dd-cierre'), 10) || null,
    cuentaId, catId,
  });
  if (d.compra){ d.compra.catId = catId; d.compra.catNombre = cat ? cat.nombre : ''; }
  // El sobre de la cuota acompaña a la deuda.
  let s = sobreDeDeuda(d);
  if (!s){
    s = { id: uid(), icon: '💳', guardado: 0, estado: 'activo', creadoEn: todayStr(), recurrencia: 'mensual', deudaId: d.id, tipo: 'fijo', cuentaId };
    state.sobres.push(s);
  }
  moverSobreDeCuenta(s, cuentaId, `La cuota de ${nombre} cambió de cuenta`);
  if (s.fechaObjetivo !== proximo) delete s.diaMes;
  Object.assign(s, { nombre: `${nombre} · cuota`, monto: montoCuota, fechaObjetivo: proximo });
  editingDeudaId = null;
  save(); closeSheet('sheet-deuda'); renderAll(); toast('Deuda actualizada');
}

const guardarDeudaEdic = guardarDeuda;
guardarDeuda = function(){
  if (editingDeudaId) return guardarEdicionDeuda();
  const catId = document.getElementById('dd-cat').value || null;
  const compra = compraPendiente;
  const reemplaza = compra && compra.reemplazaGastoId;
  const antes = new Set((state.deudas || []).map(d => d.id));
  guardarDeudaEdic();
  const d = (state.deudas || []).find(x => !antes.has(x.id));
  if (!d) return;
  if (catId){
    d.catId = catId;
    if (d.compra){ d.compra.catId = catId; d.compra.catNombre = (state.categorias.find(c => c.id === catId) || {}).nombre || ''; }
  }
  // Un gasto ya cargado que pasó a cuotas: el original queda anulado.
  if (reemplaza && typeof revertirYAnular === 'function') revertirYAnular(reemplaza, 'Pasó a compra en cuotas');
  save(); renderAll();
  if (reemplaza) toast('El gasto pasó a compra en cuotas');
};

// Botón ✎ en la tarjeta de la deuda.
const deudaCardHTMLEdic = deudaCardHTML;
deudaCardHTML = function(d){
  return deudaCardHTMLEdic(d).replace(/(<button[^>]*aria-label="Eliminar deuda")/,
    `<button class="del-btn" onclick="abrirEditarDeuda('${d.id}')" aria-label="Editar">✎</button>$1`);
};

/* ---------- Editar un gasto: también de dónde salió ---------- */
editable = function(m){ return editableRec(m); };   // los enlazados también se corrigen
const abrirEditarMovEdic = abrirEditarMov;
abrirEditarMov = function(movId){
  abrirEditarMovEdic(movId);
  const m = state.movimientos.find(x => x.id === movId);
  const box = document.getElementById('em-fuente-box');
  if (!m || m.tipo !== 'gasto'){ box.style.display = 'none'; return; }
  box.style.display = '';
  const sel = document.getElementById('em-fuente');
  const sobres = sobresParaGastar();
  const actual = m.sobreId && state.sobres.find(s => s.id === m.sobreId && s.estado === 'activo');
  if (actual && !sobres.includes(actual)) sobres.unshift(actual);
  sel.innerHTML = `<option value="">La cuenta (plata libre)</option>` +
    sobres.map(s => {
      // Lo que tendría el sobre si se deshace este gasto.
      const tendria = Math.max(0, s.guardado) + (s.id === m.sobreId ? (m.sobreCubierto || 0) : 0);
      return `<option value="${s.id}">Sobre ${escHtml(s.icon || '')} ${escHtml(s.nombre)} · tendría ${fmt(tendria)}</option>`;
    }).join('') +
    `<option value="${FUENTE_CUOTAS}">En cuotas: pasarlo a una deuda</option>`;
  sel.value = actual ? actual.id : '';
};
const confirmarEditarMovEdic = confirmarEditarMov;
confirmarEditarMov = function(){
  const m = state.movimientos.find(x => x.id === editMovId);
  if (!m || m.tipo !== 'gasto') return confirmarEditarMovEdic();
  const fuente = document.getElementById('em-fuente').value;
  if (fuente === FUENTE_CUOTAS) return pasarGastoACuotas(m);
  const antes = new Set(state.movimientos.map(x => x.id));
  confirmarEditarMovEdic();
  const nuevo = state.movimientos.find(x => !antes.has(x.id) && x.reemplazaA === m.id && x.tipo === 'gasto');
  if (!nuevo) return;
  ['sobreId', 'sobreNombre', 'sobreCubierto', 'cicloSobre', 'retiroId'].forEach(k => delete nuevo[k]);
  const s = fuente && state.sobres.find(x => x.id === fuente);
  if (s) vincularGastoASobre(nuevo, s);
  save(); renderAll();
  if (s) toast(`Gasto corregido: sale del sobre ${s.nombre}`);
};
function pasarGastoACuotas(m){
  const monto = Math.round(parseFloat(document.getElementById('em-monto').value) * 100) / 100 || m.monto;
  const [fecha, hora] = (document.getElementById('em-fecha').value || `${m.fecha}T${m.hora || '12:00'}`).split('T');
  const catId = document.getElementById('em-cat').value || null;
  const nota = document.getElementById('em-nota').value.trim();
  const cat = catId ? state.categorias.find(c => c.id === catId) : null;
  abrirNuevaDeuda();
  document.getElementById('sheet-add-menu').classList.remove('open');
  document.getElementById('sheet-editar-mov').classList.remove('open'); // la deuda ocupa su lugar
  compraPendiente = { catId, catNombre: cat ? cat.nombre : '', monto, fecha, hora, nota, reemplazaGastoId: m.id };
  document.getElementById('dd-nombre').value = nota || (cat ? cat.nombre : '');
  document.getElementById('dd-monto-total').value = monto;
  document.getElementById('dd-compra').value = fecha;
  if (catId) document.getElementById('dd-cat').value = catId;
  actualizarPreviewTarjeta();
  toast('Completá las cuotas: el gasto se anula al guardar la deuda');
}

renderAll();

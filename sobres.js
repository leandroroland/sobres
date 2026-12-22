/* ---------- Sobres pensados para la barbería ----------
 * - Tipos de sobre: gastos fijos mensuales, reservas de operación, metas y fondo de respaldo.
 * - Días sin ingreso puntuales (feriados, vacaciones, días que no abrís): no cuentan para el mínimo.
 * - Mínimo de hoy honesto: lo que falta (sumando lo que ya aportaste hoy) dividido por los
 *   días de trabajo que quedan, y atraso visible contra el ritmo esperado.
 * - Pagar con déficit: cubrirlo con el fondo de respaldo, con plata libre, o dejarlo pendiente
 *   a la vista (en los mensuales pasa al mes siguiente).
 * Se carga después de app.js y deudas.js y envuelve algunas de sus funciones.
 */
const TIPOS_SOBRE = {
  fijo:      { label: 'Gastos fijos mensuales', hint: 'Alquiler, servicios, internet, monotributo, fondo con mamá' },
  operacion: { label: 'Reservas de operación',  hint: 'Insumos, cuchillas, productos de reventa, herramientas, moto' },
  meta:      { label: 'Metas',                  hint: 'Equipamiento, reformas, el local nuevo' },
  respaldo:  { label: 'Fondo de respaldo',      hint: 'Cubre déficits e imprevistos' },
};
const ORDEN_TIPOS = ['fijo', 'operacion', 'meta', 'respaldo'];

function sobreTipo(s){
  if (s.tipo && TIPOS_SOBRE[s.tipo]) return s.tipo;
  return (s.deudaId || s.recurrencia === 'mensual') ? 'fijo' : 'meta';
}
function centavos(n){ return Math.round(n * 100) / 100; }

/* ---------- Días sin ingreso puntuales ---------- */
function diasSinIngreso(){ return state.diasSinIngreso || (state.diasSinIngreso = []); }
function esDiaDeIngreso(fechaStr){
  const d = new Date(fechaStr + 'T00:00:00');
  return state.diasIngreso.includes(d.getDay()) && !diasSinIngreso().includes(fechaStr);
}
incomeDaysList = function(fromStr, toStr){
  const out = [];
  if (!fromStr || !toStr || toStr < fromStr) return out;
  for (let f = fromStr; f <= toStr; f = addDaysStr(f, 1)) if (esDiaDeIngreso(f)) out.push(f);
  return out;
};
isIncomeDayToday = function(){ return esDiaDeIngreso(todayStr()); };

/* ---------- Cálculo del sobre ---------- */
const sobreCalcBase = sobreCalc;
sobreCalc = function(sobre){
  const c = sobreCalcBase(sobre);
  const hoy = todayStr();
  c.tipo = sobreTipo(sobre);
  c.aportadoHoy = aportadoHoy(sobre.id);
  c.esperado = 0; c.atraso = 0;
  if (c.vencido || sobre.estado !== 'activo' || !sobre.fechaObjetivo) return c;
  // Mínimo de hoy: lo que faltaba al empezar el día, repartido en los días de trabajo que quedan (hoy incluido).
  if (c.diasRestantes > 0 && isIncomeDayToday()){
    // Lo que retirás hoy no se vuelve a pedir hoy: se reparte desde mañana.
    const faltabaAlEmpezar = Math.max(0, c.faltante + c.aportadoHoy - retiradoHoy(sobre.id));
    // En pesos enteros, redondeado para arriba: así "cubierto" es exacto y el último día cierra justo.
    c.minimoHoy = faltabaAlEmpezar > 0 ? Math.min(Math.ceil(faltabaAlEmpezar / c.diasRestantes - 0.005), Math.ceil(faltabaAlEmpezar)) : 0;
    c.cubiertoHoy = c.minimoHoy > 0 && c.aportadoHoy >= c.minimoHoy - 0.01;
  }
  // Ritmo: cuánto tendrías que tener guardado al cierre de ayer si hubieras ido parejo.
  const inicio = sobre.inicioCiclo || sobre.creadoEn;
  if (inicio && inicio < hoy){
    const total = countIncomeDays(inicio, sobre.fechaObjetivo);
    const pasados = countIncomeDays(inicio, addDaysStr(hoy, -1));
    const deficitInicial = sobre.deficitInicial || 0;
    if (total > 0){
      c.esperado = -deficitInicial + (sobre.monto + deficitInicial) * (pasados / total);
      const guardadoAlEmpezar = sobre.guardado - c.aportadoHoy + retiradoHoy(sobre.id);
      c.atraso = Math.max(0, centavos(c.esperado - guardadoAlEmpezar));
      // Lo que había que guardar por día si ibas parejo desde el principio. Si hoy el mínimo es más alto,
      // es porque hubo días sin aportar: eso es lo que se muestra (el atraso en sí no baja aunque cumplas).
      c.ritmoParejo = Math.ceil((sobre.monto + deficitInicial) / total);
    }
  }
  return c;
};

function minimoSubio(c){ return c.atraso > 0 && c.ritmoParejo && c.minimoHoy > c.ritmoParejo * 1.05 + 1; }

/* ---------- Formulario de sobre: tipo ---------- */
const fillSheetExtrasBase = fillSheetExtras;
fillSheetExtras = function(id){
  fillSheetExtrasBase(id);
  if (id === 'sheet-sobre'){
    const sel = document.getElementById('sb-tipo');
    const s = editingSobreId && state.sobres.find(x => x.id === editingSobreId);
    sel.value = s ? sobreTipo(s) : 'fijo';
    if (!s) document.getElementById('sb-recurrencia').value = 'mensual'; // fijo mensual por defecto
    actualizarHintTipo();
  }
};
function actualizarHintTipo(){
  const t = document.getElementById('sb-tipo').value;
  document.getElementById('sb-tipo-hint').textContent = TIPOS_SOBRE[t].hint;
}
const guardarSobreBase = guardarSobre;
guardarSobre = function(){
  const editando = editingSobreId;
  const tipo = document.getElementById('sb-tipo').value;
  const antes = new Set(state.sobres.map(s => s.id));
  guardarSobreBase();
  const s = editando ? state.sobres.find(x => x.id === editando) : state.sobres.find(x => !antes.has(x.id));
  if (s && TIPOS_SOBRE[tipo] && s.tipo !== tipo){ s.tipo = tipo; save(); renderAll(); }
};

/* ---------- Pagar: déficit cubierto, pendiente o arrastrado ---------- */
let deficitSobreId = null, deficitPendienteId = null;
function deficits(){ return state.deficits || (state.deficits = []); }
function sobresRespaldo(excluirId){
  return state.sobres.filter(s => s.estado === 'activo' && sobreTipo(s) === 'respaldo' && s.id !== excluirId && s.guardado > 0);
}

let pagarSobreConCuotas = pagarSobre; // ya incluye la lógica de deudas.js
pagarSobre = function(sobreId){
  const s = state.sobres.find(x => x.id === sobreId);
  if (!s) return;
  const falta = centavos(Math.max(0, s.monto - s.guardado));
  if (falta <= 0) return pagarSobreConCuotas(sobreId);
  deficitSobreId = sobreId; deficitPendienteId = null;
  abrirSheetDeficit(s.nombre, falta, s.recurrencia === 'mensual');
};

function abrirSheetDeficit(nombre, falta, mensual){
  document.getElementById('df-titulo').textContent = deficitPendienteId ? `Cubrir déficit · ${nombre}` : `Pagar ${nombre}`;
  document.getElementById('df-info').textContent = deficitPendienteId
    ? `Quedan ${fmt(falta)} sin cubrir.`
    : `Faltan ${fmt(falta)}. ¿De dónde salen?`;
  const resp = sobresRespaldo(deficitSobreId);
  document.getElementById('df-respaldo').innerHTML = resp.length
    ? resp.map(r => `<option value="${r.id}">${escHtml(r.nombre)} · ${fmt(r.guardado)}</option>`).join('')
    : '<option value="">No tenés un fondo de respaldo con plata</option>';
  const libres = cuentasIngreso();
  document.getElementById('df-cuenta').innerHTML = libres.length
    ? libres.map(c => `<option value="${c.id}">${escHtml(c.nombre)} · ${fmt(c.saldo)}</option>`).join('')
    : '<option value="">No hay cuentas de ingreso</option>';
  document.getElementById('df-monto').value = falta;
  document.getElementById('df-pendiente-btn').textContent = deficitPendienteId ? 'Dejarlo pendiente'
    : mensual ? 'Pagar y sumarlo al sobre del mes que viene' : 'Pagar y dejarlo como déficit pendiente';
  document.getElementById('df-respaldo-box').style.display = resp.length ? 'block' : 'none';
  openSheet('sheet-deficit');
}

function cubrirConRespaldo(respaldoId, monto, motivo){
  const r = state.sobres.find(x => x.id === respaldoId);
  const real = centavos(Math.min(monto, Math.max(0, r ? r.guardado : 0)));
  if (!r || real <= 0) return 0;
  r.guardado = centavos(r.guardado - real);
  const cta = state.cuentas.find(c => c.id === r.cuentaId);
  if (cta) cta.saldo = centavos(cta.saldo - real);
  state.movimientos.push({ id: uid(), tipo: 'pago_sobre', fecha: todayStr(), hora: nowDatetimeLocal().split('T')[1],
    sobreId: r.id, sobreNombre: r.nombre, reservaCuentaId: r.cuentaId, monto: real, descripcion: motivo });
  return real;
}
function cubrirConCuenta(cuentaId, monto, motivo){
  const c = state.cuentas.find(x => x.id === cuentaId);
  if (!c || monto <= 0) return 0;
  c.saldo = centavos(c.saldo - monto);
  state.movimientos.push({ id: uid(), tipo: 'gasto', fecha: todayStr(), hora: nowDatetimeLocal().split('T')[1],
    catId: null, catNombre: 'Déficit', cuentaId: c.id, cuentaNombre: c.nombre, monto, descripcion: motivo });
  return monto;
}

function confirmarDeficit(modo){
  const monto = centavos(parseFloat(document.getElementById('df-monto').value) || 0);
  const pend = deficitPendienteId && deficits().find(d => d.id === deficitPendienteId);
  const s = !pend && state.sobres.find(x => x.id === deficitSobreId);
  if (!pend && !s){ closeSheet('sheet-deficit'); return; }
  const nombre = pend ? pend.sobreNombre : s.nombre;
  const falta = pend ? pend.monto : centavos(Math.max(0, s.monto - s.guardado));
  const motivo = `Cubre déficit de ${nombre}`;
  let cubierto = 0;
  if (modo === 'respaldo'){
    const rid = document.getElementById('df-respaldo').value;
    if (!rid){ toast('Elegí el fondo de respaldo'); return; }
    cubierto = cubrirConRespaldo(rid, Math.min(monto, falta), motivo);
  } else if (modo === 'cuenta'){
    const cid = document.getElementById('df-cuenta').value;
    if (!cid){ toast('Elegí la cuenta'); return; }
    if (monto <= 0){ toast('Ingresá un monto'); return; }
    cubierto = cubrirConCuenta(cid, Math.min(monto, falta), motivo);
  }
  const resto = centavos(falta - cubierto);

  if (pend){
    pend.monto = resto;
    if (resto <= 0){ pend.estado = 'cubierto'; pend.cubiertoEn = todayStr(); }
    save(); closeSheet('sheet-deficit'); renderAll();
    toast(resto > 0 ? `Quedan ${fmt(resto)} de déficit pendiente` : 'Déficit cubierto');
    return;
  }

  closeSheet('sheet-deficit');
  const antes = new Set(state.sobres.map(x => x.id));
  const mensual = s.recurrencia === 'mensual';
  pagarSobreConCuotas(s.id); // registra el pago con lo guardado; en mensuales crea el sobre del mes que viene
  const renovado = state.sobres.find(x => !antes.has(x.id) && x.estado === 'activo');
  if (renovado){
    // El sobre nuevo arranca debiendo solo lo que no se cubrió.
    renovado.guardado = resto > 0 ? -resto : 0;
    renovado.tipo = sobreTipo(s);
    renovado.inicioCiclo = todayStr();
    if (resto > 0){ renovado.deficitInicial = resto; renovado.deficitDe = s.fechaObjetivo; }
    else { delete renovado.deficitInicial; delete renovado.deficitDe; }
  } else if (resto > 0){
    deficits().push({ id: uid(), sobreId: s.id, sobreNombre: s.nombre, monto: resto, montoOriginal: resto,
      fecha: todayStr(), vencia: s.fechaObjetivo, estado: 'pendiente' });
  }
  save(); renderAll();
  toast(resto <= 0 ? 'Pagado y déficit cubierto'
    : mensual && renovado ? `Pagado. ${fmt(resto)} pasan al sobre del mes que viene`
    : `Pagado. Queda un déficit pendiente de ${fmt(resto)}`);
}

function abrirCubrirPendiente(defId){
  const d = deficits().find(x => x.id === defId);
  if (!d) return;
  deficitPendienteId = defId; deficitSobreId = null;
  abrirSheetDeficit(d.sobreNombre, d.monto, false);
}

// Al pagar un sobre sin déficit, el mensual nuevo también conserva el tipo y arranca su ciclo hoy.
const pagarSobreSinDeficit = pagarSobreConCuotas;
pagarSobreConCuotas = function(sobreId){
  const s = state.sobres.find(x => x.id === sobreId);
  const antes = new Set(state.sobres.map(x => x.id));
  pagarSobreSinDeficit(sobreId);
  const renovado = state.sobres.find(x => !antes.has(x.id) && x.estado === 'activo');
  if (s && renovado){
    renovado.tipo = sobreTipo(s);
    renovado.inicioCiclo = todayStr();
    if (renovado.guardado < 0){ renovado.deficitInicial = -renovado.guardado; renovado.deficitDe = s.fechaObjetivo; }
    save(); renderAll();
  }
};

/* ---------- Inicio: sobres agrupados por tipo + déficits a la vista ---------- */
function deficitsVisibles(){
  const sueltos = deficits().filter(d => d.estado === 'pendiente' && d.monto > 0)
    .map(d => ({ id: d.id, nombre: d.sobreNombre, monto: d.monto, desde: d.vencia || d.fecha, arrastrado: false }));
  const arrastrados = state.sobres.filter(s => s.estado === 'activo' && s.guardado < 0)
    .map(s => ({ id: s.id, nombre: s.nombre, monto: -s.guardado, desde: s.deficitDe || '', arrastrado: true }));
  return [...sueltos, ...arrastrados];
}
function renderDeficits(){
  const box = document.getElementById('home-deficits');
  if (!box) return;
  const ds = deficitsVisibles();
  if (!ds.length){ box.innerHTML = ''; return; }
  const total = ds.reduce((a, d) => a + d.monto, 0);
  box.innerHTML = `<div class="card overdue" style="margin-bottom:10px">
    <div class="card-name" style="color:var(--red)">Déficit pendiente · ${fmt(total)}</div>
    ${ds.map(d => `<div class="list-row" style="padding:8px 0">
      <div><div class="l-name">${escHtml(d.nombre)}</div>
      <div class="l-sub">${d.arrastrado ? 'pasó al sobre de este ciclo' : 'sin cubrir'}${d.desde ? ' · venció el ' + fechaCorta(d.desde) : ''}</div></div>
      <div class="l-right"><span style="color:var(--red); font-weight:600">${fmt(d.monto)}</span>
      ${d.arrastrado ? '' : `<button style="padding:5px 10px; font-size:0.75rem" onclick="abrirCubrirPendiente('${d.id}')">Cubrir</button>`}</div>
    </div>`).join('')}
  </div>`;
}

function renderSobresAgrupados(){
  const box = document.getElementById('home-sobres');
  const activos = state.sobres.filter(s => s.estado === 'activo' && !s.deudaId);
  if (!box || !activos.length) return;
  box.innerHTML = ORDEN_TIPOS.map(t => {
    const lista = activos.filter(s => sobreTipo(s) === t);
    if (!lista.length) return '';
    const meta = lista.reduce((a, s) => a + s.monto, 0);
    const guardado = lista.reduce((a, s) => a + Math.max(0, s.guardado), 0);
    return `<div class="grupo-sobres">
      <div class="grupo-titulo"><span>${TIPOS_SOBRE[t].label}</span><span>${fmt(guardado)} de ${fmt(meta)}</span></div>
      ${lista.map(sobreCardHTML).join('')}
    </div>`;
  }).join('');
}

// Tarjeta: agrega atraso y días de trabajo que quedan.
const sobreCardHTMLBase = sobreCardHTML;
sobreCardHTML = function(sobre){
  let html = sobreCardHTMLBase(sobre);
  const c = sobreCalc(sobre);
  if (c.vencido || sobre.estado !== 'activo') return html;
  const partes = [];
  // Días de calendario (como en el resto de la app); el monto de "hoy" ya tiene en cuenta los días de trabajo.
  const dCal = sobre.fechaObjetivo ? diffDays(todayStr(), sobre.fechaObjetivo) : null;
  if (c.faltante > 0) partes.push(`Faltan ${fmt(c.faltante)}${dCal != null ? ` · vence en ${dCal} día${dCal === 1 ? '' : 's'}` : ''}`);
  if (c.faltante > 0 && c.diasRestantes === 0) partes.push('<span style="color:var(--amber)">no trabajás antes de que venza</span>');
  if (minimoSubio(c)) partes.push('<span style="color:var(--amber)">venís atrasado, hoy toca más</span>');
  if (sobre.guardado < 0) partes.push(`<span style="color:var(--red)">arrastra ${fmt(-sobre.guardado)} de déficit</span>`);
  return html.replace(/<div class="faltante-row">Falta [^<]*<\/div>/,
    partes.length ? `<div class="faltante-row">${partes.join(' · ')}</div>` : '');
};

const renderHomeBase = renderHome;
renderHome = function(){
  renderHomeBase();
  renderSobresAgrupados();
  renderDeficits();
};

/* ---------- Ajustes: días sin ingreso ---------- */
function renderDiasSinIngreso(){
  const box = document.getElementById('dias-sin-ingreso-list');
  if (!box) return;
  const hoy = todayStr();
  const lista = diasSinIngreso().filter(f => f >= addDaysStr(hoy, -31)).sort();
  box.innerHTML = lista.length ? lista.map(f => `<div class="list-row" style="padding:6px 0">
      <div class="l-name">${diaLabel(f)} <span class="l-sub">${f}</span></div>
      <button class="del-btn" onclick="quitarDiaSinIngreso('${f}')" aria-label="Quitar">✕</button></div>`).join('')
    : '<p class="helper">Ninguno cargado.</p>';
  const btnHoy = document.getElementById('hoy-no-trabajo-btn');
  if (btnHoy) btnHoy.textContent = diasSinIngreso().includes(hoy) ? 'Hoy sí trabajo' : 'Hoy no trabajo';
}
function agregarDiaSinIngreso(){
  const f = document.getElementById('dsi-fecha').value;
  if (!f){ toast('Elegí una fecha'); return; }
  if (!diasSinIngreso().includes(f)) diasSinIngreso().push(f);
  document.getElementById('dsi-fecha').value = '';
  save(); renderAll(); toast('Ese día no cuenta para el mínimo');
}
function quitarDiaSinIngreso(f){
  state.diasSinIngreso = diasSinIngreso().filter(x => x !== f);
  save(); renderAll();
}
function toggleHoyNoTrabajo(){
  const hoy = todayStr();
  if (diasSinIngreso().includes(hoy)) quitarDiaSinIngreso(hoy);
  else { diasSinIngreso().push(hoy); save(); renderAll(); toast('Hoy no cuenta: el mínimo se reparte en los días que quedan'); }
}
const renderAjustesBase = renderAjustes;
renderAjustes = function(){ renderAjustesBase(); renderDiasSinIngreso(); };

renderAll();

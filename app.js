/* ---------- Estado y storage ---------- */
const STORAGE_KEY = 'sobres_app_v2';
const ICONS = ['🏠','🛵','💇','🛒','🍔','⛽','📱','💳','🎓','🧴','🐾','✂️','🎵','🚗','💡','📦','☕','🍺','👕','🎮','📺','💊','🎁','🏥','🔧','🧾','🐶','💰'];
const COLOR_KEYS = ['blue','purple','amber','green','red'];

function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }
function todayStr(){ return new Date().toISOString().slice(0,10); }
function nowDatetimeLocal(){
  const d = new Date();
  const pad = n => String(n).padStart(2,'0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fmt(n){
  n = n || 0;
  return '$' + n.toLocaleString('es-AR', {minimumFractionDigits:2, maximumFractionDigits:2});
}
function colorFor(id){
  let h = 0; for (const c of id) h = (h*31 + c.charCodeAt(0)) % 997;
  return COLOR_KEYS[h % COLOR_KEYS.length];
}
function monthKey(dateStr){ return (dateStr||todayStr()).slice(0,7); }

function defaultState(){
  return {
    diasIngreso: [2,3,4,5,6], // martes(2) a sábado(6). 0=domingo,1=lunes
    cuentas: [{id: uid(), nombre: 'Efectivo', saldo: 0}],
    sobres: [],
    categorias: [],
    categoriasIngreso: [],
    movimientos: []
  };
}

let state = load();
function load(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const s = JSON.parse(raw);
    return Object.assign(defaultState(), s);
  }catch(e){ return defaultState(); }
}
function save(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

/* ---------- Cuentas: ingreso vs reserva (calculado, no guardado) ---------- */
function cuentaEsReserva(cuentaId){
  return state.sobres.some(s => s.cuentaId === cuentaId && s.estado === 'activo');
}
function cuentasIngreso(){ return state.cuentas.filter(c => !cuentaEsReserva(c.id)); }
function cuentasReserva(){ return state.cuentas.filter(c => cuentaEsReserva(c.id)); }

/* ---------- Fechas / cálculo de mínimo diario ---------- */
function countIncomeDays(fromStr, toStr){
  const from = new Date(fromStr + 'T00:00:00');
  const to = new Date(toStr + 'T00:00:00');
  if (to < from) return 0;
  let count = 0;
  const d = new Date(from);
  while (d <= to){
    if (state.diasIngreso.includes(d.getDay())) count++;
    d.setDate(d.getDate() + 1);
  }
  return count;
}
function isIncomeDayToday(){
  return state.diasIngreso.includes(new Date().getDay());
}
function aportadoHoy(sobreId){
  const hoy = todayStr();
  return state.movimientos
    .filter(m => m.tipo === 'aporte' && m.sobreId === sobreId && m.fecha === hoy)
    .reduce((a,m) => a + m.monto, 0);
}

function sobreCalc(sobre){
  const faltante = Math.max(0, sobre.monto - sobre.guardado);
  const hoy = todayStr();
  const vencido = sobre.fechaObjetivo < hoy && faltante > 0 && sobre.estado === 'activo';
  if (vencido){
    return {faltante, vencido: true, diasRestantes: 0, minimoHoy: 0, diasVencido: diffDays(sobre.fechaObjetivo, hoy), cubiertoHoy: false};
  }
  const diasRestantes = countIncomeDays(hoy, sobre.fechaObjetivo);
  const minimoHoy = (faltante > 0 && diasRestantes > 0 && isIncomeDayToday())
    ? faltante / diasRestantes : 0;
  const cubiertoHoy = minimoHoy > 0 && aportadoHoy(sobre.id) >= minimoHoy - 0.01;
  return {faltante, vencido: false, diasRestantes, minimoHoy, diasVencido: 0, cubiertoHoy};
}
function diffDays(a, b){
  const d1 = new Date(a + 'T00:00:00'), d2 = new Date(b + 'T00:00:00');
  return Math.round((d2 - d1) / 86400000);
}

/* ---------- Navegación de pantallas ---------- */
let catTab = 'gasto';
function showScreen(id){
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.screen === id));
  renderAll();
}
function setCatTab(tab){
  catTab = tab;
  document.getElementById('seg-gasto').classList.toggle('active', tab==='gasto');
  document.getElementById('seg-ingreso').classList.toggle('active', tab==='ingreso');
  renderHome();
}

/* ---------- Sheets + gestos nativos (botón atrás cierra el modal) ---------- */
let openSheetsCount = 0;
let fromPopstate = false;

function openSheet(id){
  fillSheetExtras(id);
  document.getElementById(id).classList.add('open');
  if (openSheetsCount === 0){
    history.pushState({modal:true}, '');
  }
  openSheetsCount++;
}
function showSheetOnly(id){
  fillSheetExtras(id);
  document.getElementById(id).classList.add('open');
}
function switchSheet(fromId, toId){
  document.getElementById(fromId).classList.remove('open');
  showSheetOnly(toId);
}
function closeSheet(id){
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('open');
  if (openSheetsCount > 0){
    openSheetsCount--;
    if (openSheetsCount === 0 && !fromPopstate){
      history.back();
    }
  }
}
function closeSheetBg(ev, id){ if (ev.target.id === id) closeSheet(id); }
function openAddMenu(){ openSheet('sheet-add-menu'); }

window.addEventListener('popstate', () => {
  fromPopstate = true;
  document.querySelectorAll('.sheet-overlay.open').forEach(el => el.classList.remove('open'));
  openSheetsCount = 0;
  setTimeout(() => { fromPopstate = false; }, 0);
});

function toast(msg){
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 1800);
}

/* ---------- Llenar cada sheet antes de mostrarlo ---------- */
let iconSelState = {};
let editingSobreId = null;
let opcSobreId = null;
let opcCuentaId = null;
let catCreateMode = 'gasto';
let gastoLibreCtx = {};

function fillSheetExtras(id){
  if (id === 'sheet-sobre'){
    const sel = document.getElementById('sb-cuenta');
    sel.innerHTML = state.cuentas.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('');
    if (editingSobreId){
      const s = state.sobres.find(x => x.id === editingSobreId);
      iconSelState['sb-icon-sel'] = s.icon;
      document.getElementById('sb-titulo').textContent = 'Editar sobre';
      document.getElementById('sb-submit-btn').textContent = 'Guardar cambios';
      document.getElementById('sb-nombre').value = s.nombre;
      document.getElementById('sb-monto').value = s.monto;
      document.getElementById('sb-fecha-objetivo').value = s.fechaObjetivo;
      document.getElementById('sb-recurrencia').value = s.recurrencia;
      sel.value = s.cuentaId;
    } else {
      iconSelState['sb-icon-sel'] = ICONS[0];
      document.getElementById('sb-titulo').textContent = 'Nuevo sobre';
      document.getElementById('sb-submit-btn').textContent = 'Crear sobre';
      document.getElementById('sb-nombre').value = '';
      document.getElementById('sb-monto').value = '';
      document.getElementById('sb-fecha-objetivo').value = '';
      document.getElementById('sb-recurrencia').value = 'unico';
    }
    buildIconPicker('sb-icons', 'sb-icon-sel');
  }
  if (id === 'sheet-categoria'){
    buildIconPicker('cat-icons', 'cat-icon-sel');
    iconSelState['cat-icon-sel'] = ICONS[0];
    buildIconPicker('cat-icons', 'cat-icon-sel');
    document.getElementById('cat-nombre').value = '';
    document.getElementById('cat-titulo').textContent = catCreateMode === 'gasto' ? 'Nueva categoría de gasto' : 'Nueva categoría de ingreso';
  }
  if (id === 'sheet-cuenta'){
    document.getElementById('cu-nombre').value = '';
    document.getElementById('cu-saldo').value = '';
  }
  if (id === 'sheet-editar-cuenta'){
    const c = state.cuentas.find(x => x.id === opcCuentaId);
    document.getElementById('ec-nombre').value = c.nombre;
    document.getElementById('ec-saldo').value = c.saldo;
  }
  if (id === 'sheet-transferencia'){
    const dest = state.cuentas.filter(c => c.id !== opcCuentaId);
    document.getElementById('tr-destino').innerHTML = dest.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('');
    document.getElementById('tr-monto').value = '';
    const origen = state.cuentas.find(c => c.id === opcCuentaId);
    document.getElementById('tr-titulo').textContent = 'Transferir desde ' + (origen ? origen.nombre : '');
  }
  if (id === 'sheet-ingreso-cuenta'){
    const opciones = cuentasIngreso();
    document.getElementById('ic-cuenta').innerHTML = opciones.length
      ? opciones.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('')
      : '<option value="">No hay cuentas de ingreso</option>';
    if (opcCuentaId) document.getElementById('ic-cuenta').value = opcCuentaId;
    document.getElementById('ic-monto').value = '';
  }
  if (id === 'sheet-cuenta-detalle'){
    const c = state.cuentas.find(x => x.id === opcCuentaId);
    document.getElementById('cd-nombre').textContent = c.nombre;
    document.getElementById('cd-saldo').textContent = fmt(c.saldo);
    document.getElementById('cd-tipo').textContent = cuentaEsReserva(c.id) ? 'Cuenta de reserva · Saldo actual' : 'Cuenta de ingreso · Saldo actual';
  }
  if (id === 'sheet-aportar'){
    const s = state.sobres.find(x => x.id === opcSobreId);
    const origenes = cuentasIngreso();
    document.getElementById('aportar-origen').innerHTML = origenes.length
      ? origenes.map(c => `<option value="${c.id}">${c.nombre} · ${fmt(c.saldo)}</option>`).join('')
      : '<option value="">Sin cuentas de ingreso disponibles</option>';
  }
  if (id === 'sheet-retirar'){
    const opciones = cuentasIngreso();
    document.getElementById('retirar-destino').innerHTML = opciones.length
      ? opciones.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('')
      : '<option value="">No hay cuentas de ingreso</option>';
  }
  if (id === 'sheet-gasto'){
    document.getElementById('gasto-monto').value = '';
    document.getElementById('gasto-cat-select').innerHTML = '<option value="">Sin categoría</option>' +
      state.categorias.map(c => `<option value="${c.id}">${c.icon} ${c.nombre}</option>`).join('');
    const cuentas = cuentasIngreso();
    document.getElementById('gasto-cuenta').innerHTML = cuentas.length
      ? cuentas.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('')
      : '<option value="">No hay cuentas de ingreso</option>';
    document.getElementById('gasto-fecha').value = nowDatetimeLocal();
  }
}
function buildIconPicker(containerId, key){
  iconSelState[key] = iconSelState[key] || ICONS[0];
  const el = document.getElementById(containerId);
  el.innerHTML = ICONS.map(ic =>
    `<button type="button" class="${ic===iconSelState[key]?'sel':''}" onclick="pickIcon('${containerId}','${key}','${ic}')">${ic}</button>`
  ).join('');
}
function pickIcon(containerId, key, ic){
  iconSelState[key] = ic;
  buildIconPicker(containerId, key);
}

/* ---------- Menu "+": entradas hacia cada flujo ---------- */
function abrirNuevoSobre(){ editingSobreId = null; switchSheet('sheet-add-menu', 'sheet-sobre'); }
function abrirNuevaCategoria(tipo){ catCreateMode = tipo; switchSheet('sheet-add-menu', 'sheet-categoria'); }
function abrirGastoLibre(){ switchSheet('sheet-add-menu', 'sheet-gasto'); }
function abrirIngresoRapido(){ opcCuentaId = null; switchSheet('sheet-add-menu', 'sheet-ingreso-cuenta'); }

/* ---------- Crear / editar sobre ---------- */
function guardarSobre(){
  const nombre = document.getElementById('sb-nombre').value.trim();
  const monto = parseFloat(document.getElementById('sb-monto').value);
  const fecha = document.getElementById('sb-fecha-objetivo').value;
  const recurrencia = document.getElementById('sb-recurrencia').value;
  const cuentaId = document.getElementById('sb-cuenta').value;
  if (!nombre || !monto || !fecha || !cuentaId){ toast('Completá todos los campos'); return; }
  const icon = iconSelState['sb-icon-sel'] || ICONS[0];
  if (editingSobreId){
    const s = state.sobres.find(x => x.id === editingSobreId);
    Object.assign(s, { nombre, icon, monto, fechaObjetivo: fecha, recurrencia, cuentaId });
    toast('Sobre actualizado');
  } else {
    state.sobres.push({
      id: uid(), nombre, icon, monto, fechaObjetivo: fecha, recurrencia, cuentaId,
      guardado: 0, estado: 'activo'
    });
    toast('Sobre creado');
  }
  editingSobreId = null;
  save(); closeSheet('sheet-sobre'); renderAll();
}

function abrirOpcionesSobre(sobreId){
  const s = state.sobres.find(x => x.id === sobreId);
  opcSobreId = sobreId;
  document.getElementById('so-titulo').textContent = s.nombre;
  document.getElementById('so-retirar-btn').style.display = s.guardado > 0 ? 'block' : 'none';
  openSheet('sheet-sobre-opciones');
}
function abrirEditarSobre(sobreId){ editingSobreId = sobreId; switchSheet('sheet-sobre-opciones', 'sheet-sobre'); }
function eliminarSobreConfirm(sobreId){
  const s = state.sobres.find(x => x.id === sobreId);
  if (!confirm(`¿Eliminar el sobre "${s.nombre}"? El dinero guardado queda libre en su cuenta, esto no se puede deshacer.`)) return;
  state.sobres = state.sobres.filter(x => x.id !== sobreId);
  save(); closeSheet('sheet-sobre-opciones'); renderAll(); toast('Sobre eliminado');
}
function abrirRetirarSobre(sobreId){
  opcSobreId = sobreId;
  const s = state.sobres.find(x => x.id === sobreId);
  document.getElementById('retirar-info').textContent = `Guardado actualmente: ${fmt(s.guardado)}`;
  document.getElementById('retirar-monto').value = '';
  switchSheet('sheet-sobre-opciones', 'sheet-retirar');
}
function confirmarRetiro(){
  const monto = parseFloat(document.getElementById('retirar-monto').value);
  const destinoId = document.getElementById('retirar-destino').value;
  if (!monto || monto <= 0){ toast('Ingresá un monto'); return; }
  if (!destinoId){ toast('Elegí a qué cuenta devolver el dinero'); return; }
  const s = state.sobres.find(x => x.id === opcSobreId);
  const real = Math.min(monto, Math.max(0, s.guardado));
  const reserva = state.cuentas.find(c => c.id === s.cuentaId);
  const destino = state.cuentas.find(c => c.id === destinoId);
  s.guardado -= real;
  if (reserva) reserva.saldo -= real;
  if (destino) destino.saldo += real;
  state.movimientos.push({
    id: uid(), tipo: 'retiro_sobre', fecha: todayStr(),
    sobreId: s.id, sobreNombre: s.nombre,
    reservaCuentaId: s.cuentaId, destinoCuentaId: destinoId, destinoCuentaNombre: destino ? destino.nombre : '',
    monto: real
  });
  save(); closeSheet('sheet-retirar'); renderAll(); toast('Dinero retirado del sobre');
}

/* ---------- Aportar a sobre ---------- */
function abrirAportar(sobreId){
  const sobre = state.sobres.find(s => s.id === sobreId);
  opcSobreId = sobreId;
  const origenes = cuentasIngreso();
  if (origenes.length === 0){
    toast('No tenés cuentas de ingreso con fondos para aportar. Agregá una cuenta o un ingreso primero.');
    return;
  }
  document.getElementById('aportar-titulo').textContent = 'Aportar a ' + sobre.nombre;
  const c = sobreCalc(sobre);
  if (c.vencido){
    document.getElementById('aportar-info').textContent = `Faltan ${fmt(c.faltante)} para completar el sobre · vencido`;
  } else if (c.cubiertoHoy){
    document.getElementById('aportar-info').textContent = `Ya cubriste el mínimo de hoy (${fmt(c.minimoHoy)}). Faltan ${fmt(c.faltante)} para completar el sobre.`;
  } else {
    document.getElementById('aportar-info').textContent = `Mínimo sugerido hoy: ${fmt(c.minimoHoy)} · faltan ${fmt(c.faltante)} para completar el sobre`;
  }
  document.getElementById('aportar-monto').value = (!c.vencido && !c.cubiertoHoy) ? (Math.round(c.minimoHoy) || '') : '';
  openSheet('sheet-aportar');
}
function confirmarAporte(){
  const monto = parseFloat(document.getElementById('aportar-monto').value);
  const origenId = document.getElementById('aportar-origen').value;
  if (!monto || monto <= 0){ toast('Ingresá un monto'); return; }
  if (!origenId){ toast('Elegí de qué cuenta sale el dinero'); return; }
  const origen = state.cuentas.find(c => c.id === origenId);
  if (origen.saldo < monto){ toast('Fondos insuficientes en esa cuenta'); return; }
  const sobre = state.sobres.find(s => s.id === opcSobreId);
  const antes = sobreCalc(sobre);
  const yaEstabaCubierto = antes.cubiertoHoy;
  sobre.guardado += monto;
  origen.saldo -= monto;
  const reserva = state.cuentas.find(c => c.id === sobre.cuentaId);
  if (reserva) reserva.saldo += monto;
  state.movimientos.push({
    id: uid(), tipo: 'aporte', fecha: todayStr(),
    sobreId: sobre.id, sobreNombre: sobre.nombre,
    origenCuentaId: origenId, origenCuentaNombre: origen.nombre,
    reservaCuentaId: sobre.cuentaId, monto
  });
  save(); closeSheet('sheet-aportar'); renderAll();
  const despues = sobreCalc(sobre);
  if (!yaEstabaCubierto && despues.cubiertoHoy){
    toast('✓ Mínimo de hoy cubierto en ' + sobre.nombre);
  } else {
    toast('Guardado en el sobre');
  }
}

/* ---------- Pagar / extender sobre ---------- */
function pagarSobre(sobreId){
  const sobre = state.sobres.find(s => s.id === sobreId);
  const pagado = sobre.guardado;
  const deuda = Math.max(0, sobre.monto - sobre.guardado);
  const cuenta = state.cuentas.find(c => c.id === sobre.cuentaId);
  if (cuenta) cuenta.saldo -= pagado;
  sobre.estado = 'pagado';
  state.movimientos.push({ id: uid(), fecha: todayStr(), tipo: 'pago_sobre', sobreId: sobre.id, sobreNombre: sobre.nombre, reservaCuentaId: sobre.cuentaId, monto: pagado, deuda });
  if (sobre.recurrencia === 'mensual'){
    const next = new Date(sobre.fechaObjetivo + 'T00:00:00');
    next.setMonth(next.getMonth() + 1);
    state.sobres.push({
      id: uid(), nombre: sobre.nombre, icon: sobre.icon, monto: sobre.monto,
      fechaObjetivo: next.toISOString().slice(0,10), recurrencia: 'mensual',
      cuentaId: sobre.cuentaId, guardado: deuda > 0 ? -deuda : 0, estado: 'activo'
    });
  }
  save(); renderAll();
  toast(deuda > 0 ? `Pagado con déficit de ${fmt(deuda)}` : 'Sobre pagado');
}
function extenderSobre(sobreId){
  const sobre = state.sobres.find(s => s.id === sobreId);
  const nueva = prompt('Nueva fecha objetivo (YYYY-MM-DD):', sobre.fechaObjetivo);
  if (!nueva) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nueva)){ toast('Formato de fecha inválido'); return; }
  sobre.fechaObjetivo = nueva;
  save(); renderAll(); toast('Fecha extendida');
}

/* ---------- Categorías (gasto e ingreso) ---------- */
function crearCategoria(){
  const nombre = document.getElementById('cat-nombre').value.trim();
  if (!nombre){ toast('Poné un nombre'); return; }
  const icon = iconSelState['cat-icon-sel'] || ICONS[0];
  if (catCreateMode === 'gasto'){
    state.categorias.push({ id: uid(), nombre, icon });
  } else {
    state.categoriasIngreso.push({ id: uid(), nombre, icon });
  }
  save(); closeSheet('sheet-categoria'); renderAll(); toast('Categoría creada');
}
function totalCategoria(tipo, catId){
  const mk = monthKey();
  return state.movimientos
    .filter(m => m.tipo === tipo && m.catId === catId && monthKey(m.fecha) === mk)
    .reduce((a,m) => a + m.monto, 0);
}

/* ---------- Teclado numérico rápido (gasto o ingreso por categoría) ---------- */
let kpMode = 'gasto', kpCatId = null, kpValue = '';
function abrirCategoriaKeypad(mode, catId){
  kpMode = mode; kpCatId = catId; kpValue = '';
  const list = mode === 'gasto' ? state.categorias : state.categoriasIngreso;
  const cat = list.find(c => c.id === catId);
  document.getElementById('kp-label').textContent = cat ? cat.nombre : '';
  document.getElementById('kp-display').textContent = fmt(0);
  const cuentas = cuentasIngreso();
  document.getElementById('kp-cuenta').innerHTML = cuentas.length
    ? cuentas.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('')
    : '<option value="">No hay cuentas de ingreso</option>';
  document.getElementById('kp-fecha').value = nowDatetimeLocal();
  document.getElementById('kp-confirm-btn').textContent = mode === 'gasto' ? 'Registrar gasto' : 'Registrar ingreso';
  openSheet('sheet-keypad');
}
function kpPress(d){
  if (kpValue === '0') kpValue = '';
  kpValue += d;
  if (kpValue.length > 9) kpValue = kpValue.slice(0,9);
  document.getElementById('kp-display').textContent = fmt(parseInt(kpValue || '0', 10));
}
function kpBackspace(){
  kpValue = kpValue.slice(0, -1);
  document.getElementById('kp-display').textContent = fmt(parseInt(kpValue || '0', 10));
}
function kpConfirm(){
  const monto = parseInt(kpValue || '0', 10);
  if (!monto || monto <= 0){ toast('Ingresá un monto'); return; }
  const cuentaId = document.getElementById('kp-cuenta').value;
  if (!cuentaId){ toast('No hay cuentas disponibles'); return; }
  const cuenta = state.cuentas.find(c => c.id === cuentaId);
  const dt = document.getElementById('kp-fecha').value || nowDatetimeLocal();
  const [fecha, hora] = dt.split('T');
  const list = kpMode === 'gasto' ? state.categorias : state.categoriasIngreso;
  const cat = list.find(c => c.id === kpCatId);
  if (kpMode === 'gasto'){
    cuenta.saldo -= monto;
    state.movimientos.push({ id: uid(), tipo: 'gasto', fecha, hora, catId: kpCatId, catNombre: cat ? cat.nombre : '', cuentaId, cuentaNombre: cuenta.nombre, monto });
  } else {
    cuenta.saldo += monto;
    state.movimientos.push({ id: uid(), tipo: 'ingreso', fecha, hora, catId: kpCatId, catNombre: cat ? cat.nombre : '', cuentaId, cuentaNombre: cuenta.nombre, monto });
  }
  save(); closeSheet('sheet-keypad'); renderAll();
  toast(kpMode === 'gasto' ? 'Gasto registrado' : 'Ingreso registrado');
}

/* ---------- Gasto suelto (desde el menú +) ---------- */
function confirmarGasto(){
  const monto = parseFloat(document.getElementById('gasto-monto').value);
  const catId = document.getElementById('gasto-cat-select').value || null;
  const cuentaId = document.getElementById('gasto-cuenta').value;
  const dt = document.getElementById('gasto-fecha').value || nowDatetimeLocal();
  if (!monto || monto <= 0){ toast('Ingresá un monto'); return; }
  if (!cuentaId){ toast('Elegí una cuenta'); return; }
  const [fecha, hora] = dt.split('T');
  const cuenta = state.cuentas.find(c => c.id === cuentaId);
  cuenta.saldo -= monto;
  const cat = catId ? state.categorias.find(c => c.id === catId) : null;
  state.movimientos.push({ id: uid(), tipo: 'gasto', fecha, hora, catId, catNombre: cat ? cat.nombre : '', cuentaId, cuentaNombre: cuenta.nombre, monto });
  save(); closeSheet('sheet-gasto'); renderAll(); toast('Gasto registrado');
}

/* ---------- Cuentas ---------- */
function crearCuenta(){
  const nombre = document.getElementById('cu-nombre').value.trim();
  const saldo = parseFloat(document.getElementById('cu-saldo').value) || 0;
  if (!nombre){ toast('Poné un nombre'); return; }
  state.cuentas.push({ id: uid(), nombre, saldo });
  save(); closeSheet('sheet-cuenta'); renderAll(); toast('Cuenta creada');
}
function abrirOpcionesCuenta(cuentaId){
  opcCuentaId = cuentaId;
  openSheet('sheet-cuenta-detalle');
}
function abrirIngresoCuenta(cuentaId){
  opcCuentaId = cuentaId;
  switchSheet('sheet-cuenta-detalle', 'sheet-ingreso-cuenta');
}
function confirmarIngresoCuenta(){
  const monto = parseFloat(document.getElementById('ic-monto').value);
  const cuentaId = document.getElementById('ic-cuenta').value;
  if (!monto || monto <= 0){ toast('Ingresá un monto'); return; }
  if (!cuentaId){ toast('Elegí una cuenta'); return; }
  const c = state.cuentas.find(x => x.id === cuentaId);
  c.saldo += monto;
  state.movimientos.push({ id: uid(), fecha: todayStr(), tipo: 'ingreso', cuentaId: c.id, cuentaNombre: c.nombre, monto });
  save(); closeSheet('sheet-ingreso-cuenta'); renderAll(); toast('Ingreso registrado');
}
function abrirTransferencia(cuentaId){
  if (state.cuentas.length < 2){ toast('Necesitás al menos 2 cuentas para transferir'); return; }
  opcCuentaId = cuentaId;
  switchSheet('sheet-cuenta-detalle', 'sheet-transferencia');
}
function confirmarTransferencia(){
  const monto = parseFloat(document.getElementById('tr-monto').value);
  const destinoId = document.getElementById('tr-destino').value;
  if (!monto || monto <= 0){ toast('Ingresá un monto'); return; }
  const origen = state.cuentas.find(c => c.id === opcCuentaId);
  const destino = state.cuentas.find(c => c.id === destinoId);
  if (!destino){ toast('Elegí una cuenta destino'); return; }
  origen.saldo -= monto;
  destino.saldo += monto;
  state.movimientos.push({ id: uid(), fecha: todayStr(), tipo: 'transferencia', origenId: origen.id, origenNombre: origen.nombre, destinoId: destino.id, destinoNombre: destino.nombre, monto });
  save(); closeSheet('sheet-transferencia'); renderAll(); toast('Transferencia realizada');
}
function abrirEditarCuenta(cuentaId){
  opcCuentaId = cuentaId;
  switchSheet('sheet-cuenta-detalle', 'sheet-editar-cuenta');
}
function confirmarEditarCuenta(){
  const nombre = document.getElementById('ec-nombre').value.trim();
  const saldo = parseFloat(document.getElementById('ec-saldo').value);
  if (!nombre){ toast('Poné un nombre'); return; }
  const c = state.cuentas.find(x => x.id === opcCuentaId);
  c.nombre = nombre;
  if (!isNaN(saldo)) c.saldo = saldo;
  save(); closeSheet('sheet-editar-cuenta'); renderAll(); toast('Cuenta actualizada');
}
function eliminarCuentaConfirm(cuentaId){
  if (state.cuentas.length <= 1){ toast('Tiene que quedar al menos una cuenta'); return; }
  const enUso = state.sobres.some(s => s.cuentaId === cuentaId && s.estado === 'activo');
  if (enUso){ toast('Esta cuenta tiene sobres activos, movelos antes de eliminarla'); return; }
  const c = state.cuentas.find(x => x.id === cuentaId);
  if (!confirm(`¿Eliminar la cuenta "${c.nombre}"? Esto no se puede deshacer.`)) return;
  state.cuentas = state.cuentas.filter(x => x.id !== cuentaId);
  save(); closeSheet('sheet-cuenta-detalle'); renderAll(); toast('Cuenta eliminada');
}

/* ---------- Eliminar movimiento del historial (deshace su efecto) ---------- */
function eliminarMovimiento(movId){
  const m = state.movimientos.find(x => x.id === movId);
  if (!m) return;
  if (!confirm('¿Eliminar este movimiento? Se deshace su efecto en cuentas y sobres.')) return;
  const cuenta = id => state.cuentas.find(c => c.id === id);
  const sobre = id => state.sobres.find(s => s.id === id);
  if (m.tipo === 'aporte'){
    const s = sobre(m.sobreId); if (s) s.guardado -= m.monto;
    const res = cuenta(m.reservaCuentaId); if (res) res.saldo -= m.monto;
    const ori = cuenta(m.origenCuentaId); if (ori) ori.saldo += m.monto;
  } else if (m.tipo === 'pago_sobre'){
    const s = sobre(m.sobreId);
    if (s){ s.estado = 'activo'; s.guardado += m.monto; }
    const res = cuenta(m.reservaCuentaId); if (res) res.saldo += m.monto;
  } else if (m.tipo === 'retiro_sobre'){
    const s = sobre(m.sobreId); if (s) s.guardado += m.monto;
    const res = cuenta(m.reservaCuentaId); if (res) res.saldo += m.monto;
    const dest = cuenta(m.destinoCuentaId); if (dest) dest.saldo -= m.monto;
  } else if (m.tipo === 'gasto'){
    const c = cuenta(m.cuentaId); if (c) c.saldo += m.monto;
  } else if (m.tipo === 'ingreso'){
    const c = cuenta(m.cuentaId); if (c) c.saldo -= m.monto;
  } else if (m.tipo === 'transferencia'){
    const o = cuenta(m.origenId); if (o) o.saldo += m.monto;
    const d = cuenta(m.destinoId); if (d) d.saldo -= m.monto;
  }
  state.movimientos = state.movimientos.filter(x => x.id !== movId);
  save(); renderAll(); toast('Movimiento eliminado');
}

/* ---------- Cálculos agregados ---------- */
function disponibleLibre(){ return cuentasIngreso().reduce((a,c) => a + c.saldo, 0); }
function totalGuardadoActivo(){
  return state.sobres.filter(s => s.estado === 'activo').reduce((a,s) => a + Math.max(0,s.guardado), 0);
}
function gastosDelMes(){
  const mk = monthKey();
  return state.movimientos
    .filter(m => (m.tipo === 'gasto' || m.tipo === 'pago_sobre') && monthKey(m.fecha) === mk)
    .reduce((a,m) => a + m.monto, 0);
}
function ingresosDelMes(){
  const mk = monthKey();
  return state.movimientos
    .filter(m => m.tipo === 'ingreso' && monthKey(m.fecha) === mk)
    .reduce((a,m) => a + m.monto, 0);
}
function minimoHoyTotal(){
  if (!isIncomeDayToday()) return 0;
  return state.sobres.filter(s => s.estado === 'activo')
    .reduce((a,s) => a + sobreCalc(s).minimoHoy, 0);
}

/* ---------- Render ---------- */
function renderAll(){
  renderHome();
  renderCuentas();
  renderHistorial();
  renderAjustes();
}

function sobreCardHTML(sobre){
  const c = sobreCalc(sobre);
  const pct = Math.min(100, Math.round((sobre.guardado / sobre.monto) * 100));
  const pctClamped = Math.max(0, pct);
  const color = colorFor(sobre.id);
  let badge, sub;
  if (c.vencido){
    badge = `<span class="badge overdue">vencido</span>`;
    sub = `<span style="color:var(--red)">Vencido hace ${c.diasVencido} día${c.diasVencido===1?'':'s'} · faltan ${fmt(c.faltante)}</span>`;
  } else {
    badge = `<span class="badge active">activo</span>`;
    sub = `Vence ${sobre.fechaObjetivo}${sobre.recurrencia==='mensual' ? ' · mensual' : ''}`;
  }
  const actions = c.vencido
    ? `<div class="card-actions">
         <button onclick="extenderSobre('${sobre.id}')">Extender fecha</button>
         <button onclick="pagarSobre('${sobre.id}')">Pagar igual</button>
       </div>`
    : `<div class="card-actions">
         <button onclick="abrirAportar('${sobre.id}')">${c.cubiertoHoy ? 'Aportar de más' : 'Aportar'}</button>
         ${sobre.guardado >= sobre.monto ? `<button class="primary" onclick="pagarSobre('${sobre.id}')">Pagar sobre</button>` : ''}
       </div>`;
  const faltanteLine = (!c.vencido && sobre.estado === 'activo' && c.faltante > 0)
    ? `<div class="faltante-row">Falta ${fmt(c.faltante)} para completar el sobre</div>` : '';
  return `
  <div class="card ${c.vencido ? 'overdue' : ''}">
    <div class="card-top">
      <div class="card-left">
        <div class="icon-box" style="background:var(--${color}-bg); color:var(--${color})">${sobre.icon}</div>
        <div>
          <div class="card-name">${sobre.nombre}</div>
          <div class="card-sub">${sub}</div>
        </div>
      </div>
      <div style="display:flex; align-items:center; gap:8px;">
        ${badge}
        <button style="padding:4px 8px; border:none; background:none; font-size:16px; color:var(--text-3);" onclick="abrirOpcionesSobre('${sobre.id}')" aria-label="Opciones del sobre">⋮</button>
      </div>
    </div>
    <div class="progress"><div class="fill ${c.vencido?'danger':''}" style="width:${pctClamped}%"></div></div>
    <div class="progress-row">
      <span>${fmt(sobre.guardado)} de ${fmt(sobre.monto)}</span>
      <span style="${c.cubiertoHoy ? 'color:var(--green); font-weight:500;' : ''}">${
        c.vencido ? '' :
        !isIncomeDayToday() ? 'hoy no hace falta' :
        c.cubiertoHoy ? '✓ mínimo de hoy cubierto' :
        'mín hoy ' + fmt(c.minimoHoy)
      }</span>
    </div>
    ${faltanteLine}
    ${actions}
  </div>`;
}

function renderHome(){
  document.getElementById('home-free').textContent = fmt(disponibleLibre());
  document.getElementById('home-gastos').textContent = fmt(gastosDelMes());
  document.getElementById('home-ingresos').textContent = fmt(ingresosDelMes());
  document.getElementById('home-min').textContent = fmt(minimoHoyTotal());
  document.getElementById('home-guardado').textContent = fmt(totalGuardadoActivo());

  const sobresHtml = state.sobres.filter(s => s.estado === 'activo');
  document.getElementById('home-sobres').innerHTML = sobresHtml.length
    ? sobresHtml.map(sobreCardHTML).join('')
    : `<div class="empty">Todavía no creaste ningún sobre.<br>Tocá + para armar el primero.</div>`;

  const list = catTab === 'gasto' ? state.categorias : state.categoriasIngreso;
  document.getElementById('home-categorias').innerHTML = list.length
    ? list.map(cat => {
        const color = colorFor(cat.id);
        const total = totalCategoria(catTab, cat.id);
        return `<button class="cat-card" onclick="abrirCategoriaKeypad('${catTab}','${cat.id}')">
          <div class="icon-box" style="background:var(--${color}-bg); color:var(--${color})">${cat.icon}</div>
          <div class="name">${cat.nombre}</div>
          <div class="amt">${fmt(total)} este mes</div>
        </button>`;
      }).join('')
    : `<div class="empty" style="grid-column:1/-1;">Sin categorías de ${catTab === 'gasto' ? 'gasto' : 'ingreso'} todavía.</div>`;
}

function renderCuentas(){
  document.getElementById('cuentas-list').innerHTML = state.cuentas.map(c => {
    const reserva = cuentaEsReserva(c.id);
    return `
    <button class="card" style="display:block; width:100%; text-align:left;" onclick="abrirOpcionesCuenta('${c.id}')">
      <div class="card-top" style="margin-bottom:0">
        <div>
          <div class="card-name">${c.nombre}</div>
          <span class="badge ${reserva ? 'reserva' : 'ingresobadge'}">${reserva ? 'reserva' : 'ingreso'}</span>
        </div>
        <div style="font-weight:600">${fmt(c.saldo)}</div>
      </div>
    </button>`;
  }).join('');
}

function renderHistorial(){
  const movs = [...state.movimientos].sort((a,b) => (b.fecha+((b.hora)||'')).localeCompare(a.fecha+((a.hora)||''))).slice(0,80);
  if (!movs.length){
    document.getElementById('historial-list').innerHTML = `<div class="empty">Todavía no hay movimientos.</div>`;
    return;
  }
  document.getElementById('historial-list').innerHTML = movs.map(m => {
    let nombre = '', signo = '', color = 'var(--text)';
    if (m.tipo === 'aporte'){
      nombre = 'Aporte · ' + (m.sobreNombre || (state.sobres.find(s => s.id === m.sobreId)||{}).nombre || 'sobre eliminado');
      signo = '+'; color = 'var(--blue)';
    } else if (m.tipo === 'pago_sobre'){
      nombre = 'Pago · ' + (m.sobreNombre || (state.sobres.find(s => s.id === m.sobreId)||{}).nombre || 'sobre eliminado');
      signo = '-'; color = 'var(--red)';
    } else if (m.tipo === 'retiro_sobre'){
      nombre = 'Retiro · ' + (m.sobreNombre || (state.sobres.find(s => s.id === m.sobreId)||{}).nombre || 'sobre eliminado');
      signo = '-'; color = 'var(--amber)';
    } else if (m.tipo === 'ingreso'){
      nombre = 'Ingreso' + (m.catNombre ? ' · ' + m.catNombre : '') + ' · ' + (m.cuentaNombre || 'cuenta');
      signo = '+'; color = 'var(--green)';
    } else if (m.tipo === 'transferencia'){
      nombre = `Transferencia · ${m.origenNombre || ''} → ${m.destinoNombre || ''}`;
      signo = ''; color = 'var(--text-2)';
    } else {
      nombre = (m.catNombre || (state.categorias.find(c => c.id === m.catId)||{}).nombre || 'Gasto suelto') + (m.cuentaNombre ? ' · ' + m.cuentaNombre : '');
      signo = '-'; color = 'var(--red)';
    }
    const fechaTxt = m.fecha + (m.hora ? ' · ' + m.hora : '');
    return `<div class="list-row">
      <div><div class="l-name">${nombre}</div><div class="l-sub">${fechaTxt}</div></div>
      <div class="l-right">
        <span style="color:${color}; font-weight:600">${signo}${fmt(m.monto)}</span>
        <button class="del-btn" onclick="eliminarMovimiento('${m.id}')" aria-label="Eliminar movimiento">✕</button>
      </div>
    </div>`;
  }).join('');
}

function renderAjustes(){
  const dias = [{n:0,l:'Dom'},{n:1,l:'Lun'},{n:2,l:'Mar'},{n:3,l:'Mié'},{n:4,l:'Jue'},{n:5,l:'Vie'},{n:6,l:'Sáb'}];
  document.getElementById('dias-ingreso-picker').innerHTML = dias.map(d =>
    `<button class="${state.diasIngreso.includes(d.n)?'sel':''}" onclick="toggleDiaIngreso(${d.n})">${d.l}</button>`
  ).join('');
}
function toggleDiaIngreso(n){
  const i = state.diasIngreso.indexOf(n);
  if (i >= 0) state.diasIngreso.splice(i,1); else state.diasIngreso.push(n);
  save(); renderAjustes(); renderHome();
}
function resetAll(){
  if (!confirm('¿Borrar todos los datos de la app? Esto no se puede deshacer.')) return;
  state = defaultState(); save(); renderAll(); toast('Datos borrados');
}

/* ---------- Init ---------- */
renderAll();
if ('serviceWorker' in navigator){
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(()=>{});
  });
}

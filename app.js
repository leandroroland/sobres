/* ---------- Estado y storage ---------- */
const STORAGE_KEY = 'sobres_app_v2';
const ICONS = ['🏠','🛵','💇','🛒','🍔','⛽','📱','💳','🎓','🧴','🐾','✂️','🎵','🚗','💡','📦','☕','🍺','👕','🎮','📺','💊','🎁','🏥','🔧','🧾','🐶','💰'];
const COLOR_KEYS = ['c1','c2','c3','c4','c5','c6'];

function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }
// Fecha local (no UTC) como 'YYYY-MM-DD'. toISOString() usa UTC y en Argentina
// después de las 21:00 devolvía el día siguiente.
function localDateStr(d){
  const pad = n => String(n).padStart(2,'0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
}
function todayStr(){ return localDateStr(new Date()); }
// Suma meses manteniendo el día pedido, pero limitado al último día del mes
// (31/1 -> 28/2 o 29/2, en vez de saltar a marzo).
function addMonthsClamped(dateStr, n, dia){
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, m - 1 + n, 1);
  const ultimo = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(dia || d, ultimo));
  return localDateStr(target);
}
function horaAhora(){ return nowDatetimeLocal().split('T')[1]; }
function nowDatetimeLocal(){
  const d = new Date();
  const pad = n => String(n).padStart(2,'0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fmt(n){
  n = n || 0;
  // Pesos enteros: los centavos no cambian ninguna decisión y hacen ruido (los montos guardados no se redondean).
  const r = Math.round(n);
  return (r < 0 ? '-$' : '$') + Math.abs(r).toLocaleString('es-AR', {maximumFractionDigits:0});
}
// '2026-12-30' -> '30 dic' (con año si no es el actual).
const MESES_CORTOS = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
function fechaCorta(f){
  if (!f) return '';
  const [y, m, d] = f.split('-').map(Number);
  return `${d} ${MESES_CORTOS[m - 1]}${String(y) !== todayStr().slice(0, 4) ? ' ' + y : ''}`;
}
// Ícono según el nombre, para no arrancar siempre con la casita.
const ICONO_POR_PALABRA = [
  [/alquiler|local|casa|expensa/i, '🏠'], [/luz|electric|gas|agua|servicio/i, '💡'], [/internet|wifi|celu|tel[eé]fono|plan/i, '📱'],
  [/s[uú]per|mercado(?! ?pago)/i, '🛒'], [/kiosco|almac[eé]n|despensa/i, '🏪'], [/delivery|pedidos ?ya|rappi/i, '🍕'],
  [/comida|almuerzo|cena|verduler/i, '🍔'], [/caf[eé]|merienda/i, '☕'], [/nafta|combustible|moto|auto|patente|seguro/i, '⛽'],
  [/cuchilla|navaja|tijera|m[aá]quina|herramienta/i, '✂️'], [/insumo|producto|gel|talco|shampoo|cera/i, '🧴'],
  [/corte|barba|barber/i, '💇'], [/propina/i, '🎁'], [/tarjeta|cuota|deuda|pr[eé]stamo/i, '💳'], [/monotributo|impuesto|afip|arca|ingresos brutos/i, '🧾'],
  [/salud|m[eé]dic|farmacia|remedio/i, '💊'], [/ropa|zapatilla/i, '👕'], [/perro|gato|mascota|veterin/i, '🐾'],
  [/ahorro|respaldo|fondo|emergencia|meta/i, '💰'], [/m[uú]sica|spotify/i, '🎵'], [/curso|estudio/i, '🎓'], [/regalo/i, '🎁'],
];
function iconoSugerido(nombre){
  const hit = ICONO_POR_PALABRA.find(([re]) => re.test(nombre || ''));
  return hit ? hit[1] : null;
}
const iconElegido = {};
function sugerirIcono(inputId, containerId, key){
  if (iconElegido[key]) return;
  const ic = iconoSugerido(document.getElementById(inputId).value);
  if (ic && ic !== iconSelState[key]){ iconSelState[key] = ic; buildIconPicker(containerId, key); }
}
function colorFor(id){
  let h = 0; for (const c of id) h = (h*31 + c.charCodeAt(0)) % 997;
  return COLOR_KEYS[h % COLOR_KEYS.length];
}
function monthKey(dateStr){ return (dateStr||todayStr()).slice(0,7); }
function addDaysStr(dateStr, n){
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return localDateStr(d);
}

function defaultState(){
  return {
    diasIngreso: [2,3,4,5,6],
    cuentas: [{id: uid(), nombre: 'Efectivo', saldo: 0}],
    sobres: [],
    categorias: [],
    categoriasIngreso: [],
    deudas: [],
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
function save(){
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (typeof cloudOnSave === 'function') cloudOnSave(); // cuenta online (cloud.js)
}
function escHtml(t){ return String(t ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

/* ---------- Cuentas: ingreso vs reserva (calculado) ---------- */
function cuentaEsReserva(cuentaId){
  return state.sobres.some(s => s.cuentaId === cuentaId && s.estado === 'activo');
}
function cuentaTieneSobres(cuentaId){ return state.sobres.some(s => s.cuentaId === cuentaId && s.estado === 'activo'); }
// Saldo que no está guardado en ningún sobre (lo único que se puede transferir).
function saldoNoAsignado(cuentaId){
  const c = state.cuentas.find(x => x.id === cuentaId);
  if (!c) return 0;
  const asignado = state.sobres.filter(s => s.cuentaId === cuentaId && s.estado === 'activo').reduce((a, s) => a + Math.max(0, s.guardado), 0);
  return Math.round((c.saldo - asignado) * 100) / 100;
}
// Gastar más de lo que hay en la cuenta se permite (la app puede estar desfasada), pero avisando.
// Si hace falta confirmar, se abre una hoja y la acción se repite sola al tocar "Sí" (reintento = nombre de la función global).
let saldoNegConfirmado = false;
function okSaldoNegativo(cuenta, monto, reintento){
  const queda = Math.round((cuenta.saldo - monto) * 100) / 100;
  if (queda >= 0 || cuenta.saldo - monto >= -0.005) return true;
  if (saldoNegConfirmado){ saldoNegConfirmado = false; return true; }
  confirmar(`${cuenta.nombre} tiene ${fmt(cuenta.saldo)}. Con este gasto queda en ${fmt(queda)}.`, { titulo: '¿Anotarlo igual?', ok: 'Sí, anotar' })
    .then(ok => { if (ok && reintento && typeof window[reintento] === 'function'){ saldoNegConfirmado = true; window[reintento](); } });
  return false;
}
// Un monto muy por encima de lo normal (un 000 de más) pide confirmación.
const MONTO_GRANDE = 2000000;
let montoGrandeConfirmado = false;
function okMontoGrande(monto, reintento){
  if (monto < MONTO_GRANDE) return true;
  if (montoGrandeConfirmado){ montoGrandeConfirmado = false; return true; }
  confirmar(`Vas a anotar ${fmt(monto)}. ¿Está bien el monto?`, { titulo: '¿Es correcto?', ok: 'Sí, es correcto', no: 'Corregir' })
    .then(ok => { if (ok && reintento && typeof window[reintento] === 'function'){ montoGrandeConfirmado = true; window[reintento](); } });
  return false;
}

/* ---------- Confirmar o pedir un dato con una hoja de la app (no con los avisos del navegador) ---------- */
let pedirResolver = null;
function pedir({ titulo = '', texto = '', ok = 'Aceptar', no = 'Cancelar', peligro = false, campo = null } = {}){
  if (pedirResolver) pedirResolver(null);
  document.getElementById('cf-titulo').textContent = titulo;
  const t = document.getElementById('cf-texto'); t.textContent = texto; t.hidden = !texto;
  const okB = document.getElementById('cf-ok');
  okB.textContent = ok; okB.className = peligro ? 'primary peligro-btn' : 'primary';
  document.getElementById('cf-no').textContent = no;
  const wrap = document.getElementById('cf-campo');
  const inp = document.getElementById('cf-input');
  wrap.hidden = !campo;
  if (campo){
    document.getElementById('cf-label').textContent = campo.label || '';
    inp.type = campo.tipo || 'text';
    inp.inputMode = campo.tipo === 'number' ? 'numeric' : '';
    inp.value = campo.valor != null ? campo.valor : '';
  }
  openSheet('sheet-confirmar');
  if (campo) setTimeout(() => inp.focus(), 50);
  return new Promise(res => { pedirResolver = res; });
}
function pedirResponder(si){
  const r = pedirResolver; pedirResolver = null;
  const campo = !document.getElementById('cf-campo').hidden;
  const v = document.getElementById('cf-input').value;
  if (document.getElementById('sheet-confirmar').classList.contains('open')) closeSheet('sheet-confirmar');
  if (r) r(si ? (campo ? v : true) : (campo ? null : false));
}
function confirmar(texto, opts = {}){ return pedir({ ...opts, texto }); }
// Cerrar la hoja de cualquier forma (atrás, fondo, arrastrar) cuenta como "Cancelar".
new MutationObserver(() => {
  const el = document.getElementById('sheet-confirmar');
  if (el && !el.classList.contains('open') && pedirResolver) pedirResponder(false);
}).observe(document.getElementById('sheet-confirmar'), { attributes: true, attributeFilter: ['class'] });
function cuentasIngreso(){ return state.cuentas.filter(c => !cuentaEsReserva(c.id)); }

/* ---------- Fechas / cálculo de mínimo diario ---------- */
function incomeDaysList(fromStr, toStr){
  const from = new Date(fromStr + 'T00:00:00');
  const to = new Date(toStr + 'T00:00:00');
  const out = [];
  if (to < from) return out;
  const d = new Date(from);
  while (d <= to){
    if (state.diasIngreso.includes(d.getDay())) out.push(localDateStr(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}
function countIncomeDays(fromStr, toStr){ return incomeDaysList(fromStr, toStr).length; }
function isIncomeDayToday(){ return state.diasIngreso.includes(new Date().getDay()); }
function aportadoHoy(sobreId){
  const hoy = todayStr();
  return state.movimientos
    .filter(m => m.tipo === 'aporte' && m.sobreId === sobreId && m.fecha === hoy)
    .reduce((a,m) => a + m.monto, 0);
}
// Lo que sacaste hoy de los sobres para usar (sin lo que ya salió pegado a un gasto de ese sobre).
function retiradoHoy(sobreId){
  const hoy = todayStr();
  return state.movimientos
    .filter(m => m.tipo === 'retiro_sobre' && !m.gastoId && m.fecha === hoy && (!sobreId || m.sobreId === sobreId))
    .reduce((a,m) => a + m.monto, 0);
}
function aportadoEnFecha(sobreId, fecha){
  return state.movimientos
    .filter(m => m.tipo === 'aporte' && m.sobreId === sobreId && m.fecha === fecha)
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
let catEditMode = false;
let cuentaEditMode = false;

function showScreen(id){
  catEditMode = false; cuentaEditMode = false;
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.screen === id || (t.dataset.sub || '').split(' ').includes(id)));
  renderAll();
}
function setCatTab(tab){
  catTab = tab; catEditMode = false;
  document.getElementById('seg-gasto').classList.toggle('active', tab==='gasto');
  document.getElementById('seg-ingreso').classList.toggle('active', tab==='ingreso');
  renderHome();
}
function exitCatEditMode(){ catEditMode = false; renderHome(); }
function exitCuentaEditMode(){ cuentaEditMode = false; renderCuentas(); }

/* ---------- Sheets + gestos (atrás / Esc / swipe cierran el modal) ---------- */
let openSheetsCount = 0;
let fromPopstate = false;

function openSheet(id){
  fillSheetExtras(id);
  document.getElementById(id).classList.add('open');
  if (openSheetsCount === 0) history.pushState({modal:true}, '');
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
    if (openSheetsCount === 0 && !fromPopstate) history.back();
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
document.addEventListener('keydown', e => {
  if (e.key === 'Escape'){
    const openEl = document.querySelector('.sheet-overlay.open');
    if (openEl) closeSheet(openEl.id);
  }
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

function fillSheetExtras(id){
  if (id === 'sheet-sobre'){
    const sel = document.getElementById('sb-cuenta');
    sel.innerHTML = state.cuentas.map(c => `<option value="${c.id}">${escHtml(c.nombre)}</option>`).join('');
    if (editingSobreId){
      const s = state.sobres.find(x => x.id === editingSobreId);
      iconSelState['sb-icon-sel'] = s.icon; iconElegido['sb-icon-sel'] = true;
      document.getElementById('sb-titulo').textContent = 'Editar sobre';
      document.getElementById('sb-submit-btn').textContent = 'Guardar cambios';
      document.getElementById('sb-nombre').value = s.nombre;
      document.getElementById('sb-monto').value = s.monto;
      document.getElementById('sb-fecha-objetivo').value = s.fechaObjetivo;
      document.getElementById('sb-recurrencia').value = s.recurrencia;
      sel.value = s.cuentaId;
    } else {
      iconSelState['sb-icon-sel'] = '📦'; iconElegido['sb-icon-sel'] = false;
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
    iconSelState['cat-icon-sel'] = '📦'; iconElegido['cat-icon-sel'] = false;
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
    // A una cuenta con sobres no se transfiere: esa plata se suma con "Aportar" a un sobre.
    const dest = state.cuentas.filter(c => c.id !== opcCuentaId && !cuentaTieneSobres(c.id));
    document.getElementById('tr-destino').innerHTML = dest.map(c => `<option value="${c.id}">${escHtml(c.nombre)}</option>`).join('');
    document.getElementById('tr-monto').value = '';
    const origen = state.cuentas.find(c => c.id === opcCuentaId);
    document.getElementById('tr-titulo').textContent = 'Transferir desde ' + (origen ? origen.nombre : '');
  }
  if (id === 'sheet-ingreso-cuenta'){
    const opciones = cuentasIngreso();
    document.getElementById('ic-cuenta').innerHTML = opciones.length
      ? opciones.map(c => `<option value="${c.id}">${escHtml(c.nombre)}</option>`).join('')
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
    const origenes = cuentasIngreso();
    document.getElementById('aportar-origen').innerHTML = origenes.length
      ? origenes.map(c => `<option value="${c.id}">${escHtml(c.nombre)} · ${fmt(c.saldo)}</option>`).join('')
      : '<option value="">Sin cuentas de ingreso disponibles</option>';
  }
  if (id === 'sheet-retirar'){
    const opciones = cuentasIngreso();
    document.getElementById('retirar-destino').innerHTML = opciones.length
      ? opciones.map(c => `<option value="${c.id}">${escHtml(c.nombre)}</option>`).join('')
      : '<option value="">No hay cuentas de ingreso</option>';
  }
  if (id === 'sheet-gasto'){
    document.getElementById('gasto-monto').value = '';
    document.getElementById('gasto-cat-select').innerHTML = '<option value="">Sin categoría</option>' +
      state.categorias.map(c => `<option value="${c.id}">${escHtml(c.icon)} ${escHtml(c.nombre)}</option>`).join('');
    const cuentas = cuentasIngreso();
    document.getElementById('gasto-cuenta').innerHTML = cuentas.length
      ? cuentas.map(c => `<option value="${c.id}">${escHtml(c.nombre)}</option>`).join('')
      : '<option value="">No hay cuentas de ingreso</option>';
    document.getElementById('gasto-fecha').value = nowDatetimeLocal();
  }
  if (id === 'sheet-calendario'){
    const sobre = state.sobres.find(s => s.id === opcSobreId);
    document.getElementById('cal-titulo').textContent = 'Calendario · ' + sobre.nombre;
    document.getElementById('cal-content').innerHTML = buildCalendarioHTML(sobre);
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
  iconSelState[key] = ic; iconElegido[key] = true;
  buildIconPicker(containerId, key);
}

/* ---------- Menu "+": entradas hacia cada flujo ---------- */
function abrirNuevoSobre(){ editingSobreId = null; switchSheet('sheet-add-menu', 'sheet-sobre'); }
function abrirNuevaCategoria(tipo){ catCreateMode = tipo; switchSheet('sheet-add-menu', 'sheet-categoria'); }
// Un solo camino para anotar un gasto: el teclado (desde + se elige la categoría ahí mismo).
function abrirGastoLibre(){
  // Pasa del menú al teclado sin tocar el historial del navegador (si no, "atrás" cerraría el teclado).
  document.getElementById('sheet-add-menu').classList.remove('open');
  abrirCategoriaKeypad('gasto', null);
  if (openSheetsCount > 1) openSheetsCount--;
}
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
    if (s.fechaObjetivo !== fecha) delete s.diaMes; // nueva fecha = nuevo día de renovación
    const plata = Math.max(0, s.guardado || 0);
    if (s.cuentaId !== cuentaId && plata > 0){
      // La plata del sobre se muda con él a la nueva cuenta de reserva (queda en el historial).
      const vieja = state.cuentas.find(c => c.id === s.cuentaId);
      const nueva = state.cuentas.find(c => c.id === cuentaId);
      if (vieja) vieja.saldo -= plata;
      if (nueva) nueva.saldo += plata;
      state.movimientos.push({ id: uid(), tipo: 'transferencia', fecha: todayStr(), hora: horaAhora(),
        origenId: s.cuentaId, origenNombre: vieja ? vieja.nombre : '', destinoId: cuentaId, destinoNombre: nueva ? nueva.nombre : '',
        monto: plata, descripcion: `El sobre ${nombre} cambió de cuenta` });
    }
    Object.assign(s, { nombre, icon, monto, fechaObjetivo: fecha, recurrencia, cuentaId });
    toast('Sobre actualizado');
  } else {
    state.sobres.push({
      id: uid(), nombre, icon, monto, fechaObjetivo: fecha, recurrencia, cuentaId,
      guardado: 0, estado: 'activo', creadoEn: todayStr()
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
let eliminarTrasRetiro = false;
function eliminarSobreConfirm(sobreId){
  const s = state.sobres.find(x => x.id === sobreId);
  if (s.guardado > 0.005){
    // La plata no puede quedar trabada en la reserva: primero vuelve a una cuenta de uso diario.
    abrirRetirarSobre(sobreId, true);
    return;
  }
  confirmar('No se puede deshacer.', { titulo: `¿Eliminar ${s.nombre}?`, ok: 'Eliminar', peligro: true }).then(ok => {
    if (!ok) return;
    state.sobres = state.sobres.filter(x => x.id !== sobreId);
    save(); closeSheet('sheet-sobre-opciones'); renderAll(); toast('Sobre eliminado');
  });
}
// Retirar lo guardado (de un sobre o de la cuota de una deuda): la app avisa el efecto pero nunca lo impide.
function abrirRetirarSobre(sobreId, paraEliminar){
  const s = state.sobres.find(x => x.id === sobreId);
  if (!s) return;
  if (!cuentasIngreso().length){ toast('Agregá una cuenta para el día: ahí vuelve la plata'); return; }
  eliminarTrasRetiro = !!paraEliminar;
  opcSobreId = sobreId;
  const abierta = ['sheet-sobre-opciones', 'sheet-deuda-opciones'].find(id => document.getElementById(id).classList.contains('open'));
  if (abierta) switchSheet(abierta, 'sheet-retirar'); else openSheet('sheet-retirar');
  const deuda = s.deudaId && (state.deudas || []).find(d => d.id === s.deudaId);
  document.getElementById('retirar-titulo').textContent = 'Retirar de ' + (deuda ? deuda.nombre : s.nombre);
  document.getElementById('retirar-info').textContent = paraEliminar
    ? `Antes de eliminar "${s.nombre}", elegí a qué cuenta vuelven los ${fmt(s.guardado)} guardados.`
    : `Hay ${fmt(s.guardado)} ${deuda ? 'para la próxima cuota' : 'guardados'}.`;
  // Vuelve, si se puede, a la cuenta de donde salió el último aporte.
  const ultimo = state.movimientos.filter(m => m.tipo === 'aporte' && m.sobreId === s.id).pop();
  if (ultimo && cuentasIngreso().some(c => c.id === ultimo.origenCuentaId)) document.getElementById('retirar-destino').value = ultimo.origenCuentaId;
  const chips = paraEliminar ? [] : [['Todo', 1], ['La mitad', 0.5]];
  document.getElementById('retirar-rapidos').innerHTML = chips.map(([t, p]) => {
    const v = p === 1 ? centavos(s.guardado) : Math.round(s.guardado * p);
    return `<button type="button" class="chip" onclick="ponerMontoRetiro(${v})">${t} · ${fmt(v)}</button>`;
  }).join('');
  ponerMontoRetiro(paraEliminar ? centavos(s.guardado) : '');
}
function ponerMontoRetiro(v){
  document.getElementById('retirar-monto').value = v;
  actualizarEfectoRetiro();
}
function montoRetiro(s){
  const monto = parseFloat(document.getElementById('retirar-monto').value);
  return monto > 0 ? centavos(Math.min(monto, Math.max(0, s.guardado))) : 0;
}
// Qué cambia si retirás: lo que va a faltar y cuánto más por día de trabajo (desde mañana).
function efectoRetiro(s, monto){
  const antes = sobreCalc(s).faltante;
  const falta = centavos(sobreCalc({ ...s, guardado: s.guardado - monto }).faltante);
  if (falta <= 0) return 'Igual te queda completo.';
  if (sobreTipo(s) === 'respaldo') return `Te quedan ${fmt(s.guardado - monto)} para imprevistos.`;
  const hoy = todayStr();
  if (!s.fechaObjetivo || s.fechaObjetivo < hoy) return `Ya venció: te van a faltar ${fmt(falta)}.`;
  const dias = countIncomeDays(addDaysStr(hoy, 1), s.fechaObjetivo);
  const base = `Te van a faltar ${fmt(falta)} para el ${fechaCorta(s.fechaObjetivo)}`;
  if (!dias) return `${base} y no te quedan días de trabajo antes.`;
  return `${base}: unos ${fmt(Math.ceil((falta - antes) / dias))} más por día de trabajo.`;
}
function actualizarEfectoRetiro(){
  const s = state.sobres.find(x => x.id === opcSobreId);
  if (!s) return;
  const pedido = parseFloat(document.getElementById('retirar-monto').value);
  const monto = montoRetiro(s);
  const tope = pedido > s.guardado + 0.005 ? `Hay ${fmt(s.guardado)}: se retira eso. ` : '';
  document.getElementById('retirar-efecto').textContent = monto > 0 && !eliminarTrasRetiro ? tope + efectoRetiro(s, monto) : '';
  document.getElementById('retirar-btn').textContent = monto > 0 ? `Retirar ${fmt(monto)}` : 'Retirar';
}
function confirmarRetiro(){
  const destinoId = document.getElementById('retirar-destino').value;
  const s = state.sobres.find(x => x.id === opcSobreId);
  if (!s) return;
  const real = montoRetiro(s);
  if (!real){ toast('Ingresá un monto'); return; }
  const destino = state.cuentas.find(c => c.id === destinoId);
  if (!destino){ toast('Elegí a qué cuenta vuelve la plata'); return; }
  const reserva = state.cuentas.find(c => c.id === s.cuentaId);
  s.guardado = centavos(s.guardado - real);
  if (reserva) reserva.saldo = centavos(reserva.saldo - real);
  destino.saldo = centavos(destino.saldo + real);
  const mov = {
    id: uid(), tipo: 'retiro_sobre', fecha: todayStr(),
    sobreId: s.id, sobreNombre: s.nombre,
    reservaCuentaId: s.cuentaId, destinoCuentaId: destinoId, destinoCuentaNombre: destino.nombre,
    monto: real, hora: horaAhora()
  };
  state.movimientos.push(mov);
  const eliminar = eliminarTrasRetiro && s.guardado <= 0.005;
  eliminarTrasRetiro = false;
  if (eliminar) state.sobres = state.sobres.filter(x => x.id !== s.id);
  save(); closeSheet('sheet-retirar'); renderAll();
  if (eliminar){ toast(`Sobre eliminado. ${fmt(real)} volvieron a ${destino.nombre}`); return; }
  toast(`${fmt(real)} ahora en ${destino.nombre}`, { label: 'Deshacer', fn: () => {
    if (!revertirYAnular(mov.id, 'Deshecho al retirar')) return;
    save(); renderAll(); toast('Retiro deshecho');
  } });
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
    document.getElementById('aportar-info').textContent = `Vencido · faltan ${fmt(c.faltante)}`;
  } else if (c.cubiertoHoy){
    document.getElementById('aportar-info').textContent = `✓ Hoy cubierto · faltan ${fmt(c.faltante)}`;
  } else {
    const yaHoy = aportadoHoy(sobre.id);
    document.getElementById('aportar-info').textContent = `Hoy ${fmt(c.minimoHoy)}${yaHoy > 0 ? ` (ya pusiste ${fmt(yaHoy)})` : ''} · faltan ${fmt(c.faltante)}`;
  }
  // Sugiere lo que falta para cubrir el mínimo de hoy, no el mínimo entero.
  const sugerido = Math.max(0, Math.ceil(c.minimoHoy - aportadoHoy(sobre.id) - 0.005));
  document.getElementById('aportar-monto').value = (!c.vencido && !c.cubiertoHoy && sugerido > 0) ? sugerido : '';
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
    id: uid(), tipo: 'aporte', fecha: todayStr(), hora: horaAhora(),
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
  // Lo que sale de la reserva es lo guardado (nunca un monto negativo si el sobre arrastraba déficit).
  const pagado = Math.max(0, sobre.guardado);
  const deuda = Math.max(0, sobre.monto - sobre.guardado);
  const cuenta = state.cuentas.find(c => c.id === sobre.cuentaId);
  if (cuenta) cuenta.saldo -= pagado;
  sobre.estado = 'pagado';
  const mov = { id: uid(), fecha: todayStr(), hora: horaAhora(), tipo: 'pago_sobre', sobreId: sobre.id, sobreNombre: sobre.nombre, reservaCuentaId: sobre.cuentaId, monto: pagado, deuda, guardadoAntes: sobre.guardado };
  state.movimientos.push(mov);
  sobre.guardado = 0; // el sobre queda vacío: la plata ya salió
  if (sobre.recurrencia === 'mensual'){
    // diaMes guarda el día original (ej. 31) para que después de febrero vuelva a 31/3.
    const diaMes = sobre.diaMes || Number(sobre.fechaObjetivo.slice(8,10));
    mov.renovadoId = uid();
    state.sobres.push({
      id: mov.renovadoId, nombre: sobre.nombre, icon: sobre.icon, monto: sobre.monto,
      fechaObjetivo: addMonthsClamped(sobre.fechaObjetivo, 1, diaMes), diaMes, recurrencia: 'mensual',
      cuentaId: sobre.cuentaId, guardado: deuda > 0 ? -deuda : 0, estado: 'activo', creadoEn: todayStr()
    });
  }
  save(); renderAll();
  toast(deuda > 0 ? `Pagado con déficit de ${fmt(deuda)}` : 'Sobre pagado');
}
// Pagar pide confirmación (un toque de más no saca plata) y deja Deshacer.
function pedirPagarSobre(sobreId){
  const s = state.sobres.find(x => x.id === sobreId);
  if (!s) return;
  const falta = Math.max(0, s.monto - s.guardado);
  // Con faltante o monto aproximado, las hojas propias de esos casos ya preguntan.
  if (falta > 0.005 || (s.estimado && !s.deudaId)) return pagarSobre(sobreId);
  const res = state.cuentas.find(c => c.id === s.cuentaId);
  confirmar(`Salen ${fmt(Math.max(0, s.guardado))} de ${res ? res.nombre : 'la reserva'}.`, { titulo: `¿Pagar ${s.nombre}?`, ok: 'Sí, pagar' }).then(ok => {
    if (!ok) return;
    const antes = new Set(state.movimientos.map(m => m.id));
    pagarSobre(sobreId);
    const nuevos = state.movimientos.filter(m => !antes.has(m.id) && ['pago_sobre', 'retiro_sobre'].includes(m.tipo)).map(m => m.id);
    if (!nuevos.length) return;
    toast(`Pagaste ${s.nombre}`, { label: 'Deshacer', fn: () => {
      nuevos.slice().reverse().forEach(id => revertirYAnular(id, 'Deshecho al pagar'));
      save(); renderAll(); toast('Pago deshecho');
    } });
  });
}
function extenderSobre(sobreId){
  const sobre = state.sobres.find(s => s.id === sobreId);
  pedir({ titulo: `Nueva fecha para ${sobre.nombre}`, ok: 'Cambiar fecha', campo: { label: 'Para cuándo', tipo: 'date', valor: sobre.fechaObjetivo } }).then(nueva => {
    if (!nueva) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nueva)){ toast('Elegí una fecha'); return; }
    sobre.fechaObjetivo = nueva;
    delete sobre.diaMes; // la próxima renovación toma el día de la fecha extendida
    save(); renderAll(); toast('Fecha cambiada');
  });
}

/* ---------- Calendario de sobre (pasado / hoy / futuro) ---------- */
function diaLabel(fecha){
  const hoy = todayStr();
  if (fecha === hoy) return 'Hoy';
  const ayer = addDaysStr(hoy, -1);
  if (fecha === ayer) return 'Ayer';
  const manana = addDaysStr(hoy, 1);
  if (fecha === manana) return 'Mañana';
  const d = new Date(fecha + 'T00:00:00');
  const dias = ['dom','lun','mar','mié','jue','vie','sáb'];
  const meses = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  return `${dias[d.getDay()]} ${d.getDate()} ${meses[d.getMonth()]}`;
}
function buildCalendarioHTML(sobre){
  const hoy = todayStr();
  const c = sobreCalc(sobre);
  let html = `<div class="helper" style="margin-bottom:10px;">${fmt(sobre.guardado)} guardado de ${fmt(sobre.monto)} · falta ${fmt(c.faltante)}</div>`;

  const inicio = sobre.creadoEn || null;
  if (inicio && inicio < hoy){
    const pasados = incomeDaysList(inicio, addDaysStr(hoy, -1));
    if (pasados.length){
      html += `<div class="cal-section-title">Días pasados</div>`;
      html += pasados.map(f => {
        const monto = aportadoEnFecha(sobre.id, f);
        const ok = monto > 0;
        return `<div class="cal-row cal-past ${ok ? '' : 'cal-miss'}"><span>${diaLabel(f)}</span><span>${ok ? '✓ ' + fmt(monto) : 'sin aporte'}</span></div>`;
      }).join('');
    }
  }

  html += `<div class="cal-section-title">Hoy</div>`;
  if (!isIncomeDayToday()){
    html += `<div class="cal-row cal-today"><span>Hoy</span><span>No es día de ingreso</span></div>`;
  } else if (c.vencido){
    html += `<div class="cal-row cal-today" style="background:var(--red-bg); border-color:var(--red-border); color:var(--red);"><span>Hoy</span><span>Vencido</span></div>`;
  } else {
    html += `<div class="cal-row cal-today"><span>Hoy</span><span>${c.cubiertoHoy ? '✓ cubierto' : 'mín ' + fmt(c.minimoHoy)}</span></div>`;
  }

  if (!c.vencido && sobre.fechaObjetivo > hoy){
    const futuros = incomeDaysList(addDaysStr(hoy, 1), sobre.fechaObjetivo);
    if (futuros.length){
      html += `<div class="cal-section-title">Próximos (estimado)</div>`;
      html += futuros.map(f => `<div class="cal-row cal-future"><span>${diaLabel(f)}</span><span>~ ${fmt(c.minimoHoy)}</span></div>`).join('');
      html += `<div class="helper" style="margin-top:6px;">El monto estimado se recalcula solo cada día según lo que ya hayas guardado.</div>`;
    }
  }
  return html;
}
function abrirCalendarioSobre(sobreId){ opcSobreId = sobreId; openSheet('sheet-calendario'); }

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
function eliminarCategoriaConfirm(tipo, catId){
  const list = tipo === 'gasto' ? state.categorias : state.categoriasIngreso;
  const cat = list.find(c => c.id === catId);
  if (!cat) return;
  confirmar('Lo ya anotado queda en el historial, sin esta categoría.', { titulo: `¿Eliminar ${cat.nombre}?`, ok: 'Eliminar', peligro: true }).then(ok => {
    if (!ok) return;
    if (tipo === 'gasto') state.categorias = state.categorias.filter(c => c.id !== catId);
    else state.categoriasIngreso = state.categoriasIngreso.filter(c => c.id !== catId);
    save(); renderHome(); toast('Categoría eliminada');
  });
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
  if (catEditMode) return;
  kpMode = mode; kpCatId = catId; kpValue = '';
  const list = mode === 'gasto' ? state.categorias : state.categoriasIngreso;
  const cat = list.find(c => c.id === catId);
  // Sin categoría (desde + o desde un sobre): se elige en el mismo teclado.
  const lbl = document.getElementById('kp-label'), selCat = document.getElementById('kp-cat');
  lbl.textContent = cat ? cat.nombre : '';
  lbl.hidden = !cat;
  selCat.hidden = !!cat;
  if (!cat) selCat.innerHTML = `<option value="">${mode === 'gasto' ? 'Gasto sin categoría' : 'Ingreso sin categoría'}</option>` + list.map(c => `<option value="${escHtml(c.id)}">${escHtml(c.icon || '')} ${escHtml(c.nombre)}</option>`).join('');
  document.getElementById('kp-display').textContent = fmt(0);
  const cuentas = cuentasIngreso();
  document.getElementById('kp-cuenta').innerHTML = cuentas.length
    ? cuentas.map(c => `<option value="${c.id}">${escHtml(c.nombre)}</option>`).join('')
    : '<option value="">No hay cuentas de ingreso</option>';
  document.getElementById('kp-fecha').value = nowDatetimeLocal();
  document.getElementById('kp-confirm-btn').textContent = mode === 'gasto' ? 'Registrar gasto' : 'Registrar ingreso';
  openSheet('sheet-keypad');
}
function kpPress(d){
  if (kpValue === '0') kpValue = '';
  kpValue += d;
  if (kpValue.length > 8) kpValue = kpValue.slice(0,8);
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
  if (!okMontoGrande(monto, 'kpConfirm')) return;
  if (kpMode === 'gasto' && !okSaldoNegativo(cuenta, monto, 'kpConfirm')) return;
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
  if (!okMontoGrande(monto, 'confirmarGasto')) return;
  if (!okSaldoNegativo(cuenta, monto, 'confirmarGasto')) return;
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
  if (cuentaEditMode) return;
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
  state.movimientos.push({ id: uid(), fecha: todayStr(), hora: horaAhora(), tipo: 'ingreso', cuentaId: c.id, cuentaNombre: c.nombre, monto });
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
  const disponible = saldoNoAsignado(origen.id);
  if (monto > disponible + 0.005){
    toast(disponible < origen.saldo - 0.005
      ? `Solo podés mover ${fmt(Math.max(0, disponible))}: el resto está guardado en sobres`
      : 'Fondos insuficientes en esa cuenta');
    return;
  }
  origen.saldo -= monto;
  destino.saldo += monto;
  state.movimientos.push({ id: uid(), fecha: todayStr(), hora: horaAhora(), tipo: 'transferencia', origenId: origen.id, origenNombre: origen.nombre, destinoId: destino.id, destinoNombre: destino.nombre, monto });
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
  if (Math.abs(c.saldo) >= 0.01){ toast(`Tiene ${fmt(c.saldo)}. Transferí o corregí el saldo a $0 antes de eliminarla`); return; }
  confirmar('Sus movimientos quedan en el historial.', { titulo: `¿Eliminar ${c.nombre}?`, ok: 'Eliminar', peligro: true }).then(ok => {
    if (!ok) return;
    state.cuentas = state.cuentas.filter(x => x.id !== cuentaId);
    save(); closeSheet('sheet-cuenta-detalle'); renderAll(); toast('Cuenta eliminada');
  });
}

/* ---------- Eliminar movimiento del historial (deshace su efecto) ---------- */
function eliminarMovimiento(movId){
  const m = state.movimientos.find(x => x.id === movId);
  if (!m) return;
  // La confirmación (con motivo) la hace la hoja de anular de historial.js.
  const cuenta = id => state.cuentas.find(c => c.id === id);
  const sobre = id => state.sobres.find(s => s.id === id);
  if (m.tipo === 'aporte'){
    const s = sobre(m.sobreId); if (s) s.guardado -= m.monto;
    const res = cuenta(m.reservaCuentaId); if (res) res.saldo -= m.monto;
    const ori = cuenta(m.origenCuentaId); if (ori) ori.saldo += m.monto;
  } else if (m.tipo === 'pago_sobre'){
    const s = sobre(m.sobreId);
    if (s && s.estado === 'pagado'){
      const ren = m.renovadoId ? sobre(m.renovadoId) : null;
      if (ren){
        const usado = state.movimientos.some(x => x.sobreId === ren.id);
        if (usado){ toast(`Ya hay movimientos en el ${ren.nombre} del mes siguiente. Anulalos primero.`); return; }
        state.sobres = state.sobres.filter(x => x.id !== ren.id);
      }
      if (state.deficits) state.deficits = state.deficits.filter(d => !(d.sobreId === s.id && d.estado === 'pendiente'));
      const deu = s.deudaId && (state.deudas || []).find(d => d.id === s.deudaId);
      if (deu){
        deu.cuotasPagadas = Math.max(0, (deu.cuotasPagadas || 0) - 1);
        deu.proximoVencimiento = s.fechaObjetivo;
        deu.estado = 'activa';
      }
      s.estado = 'activo';
      s.guardado = m.guardadoAntes !== undefined ? m.guardadoAntes : (s.guardado || 0) + m.monto;
    } else if (s){ s.guardado += m.monto; }
    const res = cuenta(m.reservaCuentaId); if (res) res.saldo += m.monto;
  } else if (m.tipo === 'retiro_sobre'){
    const s = sobre(m.sobreId); if (s) s.guardado += m.monto;
    const res = cuenta(m.reservaCuentaId); if (res) res.saldo += m.monto;
    const dest = cuenta(m.destinoCuentaId); if (dest) dest.saldo -= m.monto;
  } else if (m.tipo === 'gasto'){
    const c = cuenta(m.cuentaId); if (c) c.saldo += m.monto;
  } else if (m.tipo === 'ingreso'){
    const c = cuenta(m.cuentaId); if (c) c.saldo -= m.monto;
  } else if (m.tipo === 'ajuste'){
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

function botonRetirar(s){ return s.guardado > 0.005 ? `<button class="retirar" onclick="abrirRetirarSobre('${s.id}')">Retirar</button>` : ''; }
function sobreCardHTML(sobre){
  const c = sobreCalc(sobre);
  const pct = Math.min(100, Math.round((sobre.guardado / sobre.monto) * 100));
  const pctClamped = Math.max(0, pct);
  const color = colorFor(sobre.id);
  let badge, sub;
  if (c.vencido){
    badge = `<span class="badge overdue">vencido</span>`;
    sub = `<span style="color:var(--red)">Venció hace ${c.diasVencido} día${c.diasVencido===1?'':'s'}</span>`;
  } else {
    badge = `<span class="badge active">activo</span>`;
    sub = `${fechaCorta(sobre.fechaObjetivo)}${sobre.recurrencia==='mensual' ? ' · mensual' : ''}`;
  }
  const actions = c.vencido
    ? `<div class="card-actions">
         ${botonRetirar(sobre)}
         <button onclick="extenderSobre('${sobre.id}')">Extender</button>
         <button onclick="pedirPagarSobre('${sobre.id}')">Pagar igual</button>
       </div>`
    : `<div class="card-actions">
         ${botonRetirar(sobre)}
         ${sobre.guardado >= sobre.monto ? `<button class="primary" onclick="pedirPagarSobre('${sobre.id}')">Pagar sobre</button>`
           : `<button onclick="abrirAportar('${sobre.id}')">${c.cubiertoHoy ? 'Aportar de más' : 'Aportar'}</button>`}
       </div>`;
  const faltanteLine = (!c.vencido && sobre.estado === 'activo' && c.faltante > 0)
    ? `<div class="faltante-row">Falta ${fmt(c.faltante)} para completar el sobre</div>` : '';
  return `
  <div class="card sobre-card sobre-flap ${c.vencido ? 'overdue' : ''}" data-sobre="${sobre.id}">
    <div class="card-top">
      <div class="card-left">
        <div class="icon-box" style="background:var(--${color}-bg); color:var(--${color})">${escHtml(sobre.icon)}</div>
        <div>
          <div class="card-name">${escHtml(sobre.nombre)}</div>
          <div class="card-sub">${sub}</div>
        </div>
      </div>
      <div style="display:flex; align-items:center; gap:4px;">
        ${badge}
        <button style="padding:4px 7px; border:none; background:none; font-size:0.9375rem; color:var(--text-3);" onclick="abrirCalendarioSobre('${sobre.id}')" aria-label="Calendario del sobre">📅</button>
        <button style="padding:4px 7px; border:none; background:none; font-size:1rem; color:var(--text-3);" onclick="abrirOpcionesSobre('${sobre.id}')" aria-label="Opciones del sobre">⋮</button>
      </div>
    </div>
    <div class="progress"><div class="fill ${c.vencido?'danger':''}" style="width:${pctClamped}%"></div></div>
    <div class="progress-row">
      <span><b>${fmt(sobre.guardado)}</b> de ${fmt(sobre.monto)}</span>
      <span style="${c.cubiertoHoy ? 'color:var(--green); font-weight:500;' : ''}">${
        c.vencido ? '' :
        c.faltante <= 0 ? '<span style="color:var(--green)">✓ completo</span>' :
        !isIncomeDayToday() ? 'hoy no' :
        c.cubiertoHoy ? '✓ hoy cubierto' :
        'hoy ' + fmt(c.minimoHoy)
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

  const sobresHtml = state.sobres.filter(s => s.estado === 'activo' && !s.deudaId); // las cuotas se ven en Deudas
  document.getElementById('home-sobres').innerHTML = sobresHtml.length
    ? sobresHtml.map(sobreCardHTML).join('')
    : `<div class="empty">Todavía no creaste ningún sobre.<br>Tocá + para armar el primero.</div>`;

  const editSlot = document.getElementById('cat-edit-bar-slot');
  editSlot.innerHTML = catEditMode
    ? `<div class="edit-bar"><span>Tocá una para cambiarla o eliminarla. Arrastrá para ordenar.</span><button onclick="exitCatEditMode()">Listo</button></div>` : '';

  const list = catTab === 'gasto' ? state.categorias : state.categoriasIngreso;
  const grid = document.getElementById('home-categorias');
  grid.classList.toggle('reorder-mode', catEditMode);
  grid.innerHTML = list.length
    ? list.map(cat => {
        const color = colorFor(cat.id);
        const total = totalCategoria(catTab, cat.id);
        return `<button class="cat-card" data-cat-id="${cat.id}" onclick="abrirCategoriaKeypad('${catTab}','${cat.id}')">
          <div class="icon-box" style="background:var(--${color}-bg); color:var(--${color})">${escHtml(cat.icon)}</div>
          <div class="name">${escHtml(cat.nombre)}</div>
          <div class="amt">${total > 0 ? `${fmt(total)} <span>en ${MESES_CORTOS[new Date().getMonth()]}</span>` : '&nbsp;'}</div>
        </button>`;
      }).join('')
    : `<div class="empty" style="grid-column:1/-1;">Sin categorías de ${catTab === 'gasto' ? 'gasto' : 'ingreso'} todavía.</div>`;
}

function renderCuentas(){
  const editSlot = document.getElementById('acc-edit-bar-slot');
  editSlot.innerHTML = cuentaEditMode
    ? `<div class="edit-bar"><span>Mantené presionado y arrastrá para reordenar</span><button onclick="exitCuentaEditMode()">Listo</button></div>` : '';
  const list = document.getElementById('cuentas-list');
  list.classList.toggle('reorder-mode', cuentaEditMode);
  list.innerHTML = state.cuentas.map(c => {
    const reserva = cuentaEsReserva(c.id);
    return `
    <button class="card acc-card" data-cuenta-id="${c.id}" style="display:block; width:100%; text-align:left;" onclick="abrirOpcionesCuenta('${c.id}')">
      <div class="card-top" style="margin-bottom:0">
        <div>
          <div class="card-name">${escHtml(c.nombre)}</div>
          <span class="badge ${reserva ? 'reserva' : 'ingresobadge'}">${reserva ? 'reserva' : 'ingreso'}</span>
        </div>
        <div style="font-weight:600">${fmt(c.saldo)}</div>
      </div>
    </button>`;
  }).join('');
}

/* ---------- Historial: filtros + agrupado por día ---------- */
let histFilter = 'mes'; // el historial abre en el mes: es el resumen que antes estaba en el inicio
function setHistFilter(f){
  histFilter = f;
  document.getElementById('hist-range').style.display = 'none';
  updateHistChips();
  renderHistorial();
}
function toggleHistRango(){
  const el = document.getElementById('hist-range');
  const show = el.style.display !== 'flex';
  el.style.display = show ? 'flex' : 'none';
  if (show){ histFilter = 'custom'; updateHistChips(); renderHistorial(); }
}
function applyHistRange(){ histFilter = 'custom'; updateHistChips(); renderHistorial(); }
function updateHistChips(){
  document.querySelectorAll('#hist-filters .chip').forEach(b => b.classList.toggle('active', b.dataset.f === histFilter));
}
function montoSigno(m){
  if (m.tipo === 'ingreso') return m.monto;
  // Aportes, retiros y transferencias mueven plata entre tus cuentas: no es plata que entra o sale.
  if (m.tipo === 'transferencia' || m.tipo === 'aporte' || m.tipo === 'retiro_sobre') return 0;
  if (m.tipo === 'ajuste') return m.inicial ? 0 : m.monto; // el saldo inicial no es plata que entró ese día
  return -m.monto;
}
function movimientosFiltrados(){
  const hoy = todayStr();
  let desde = null, hasta = null;
  if (histFilter === 'hoy'){ desde = hoy; hasta = hoy; }
  else if (histFilter === '7d'){ desde = addDaysStr(hoy, -6); hasta = hoy; }
  else if (histFilter === 'mes'){ desde = hoy.slice(0,7) + '-01'; hasta = hoy; }
  else if (histFilter === 'custom'){
    desde = document.getElementById('hist-desde').value || null;
    hasta = document.getElementById('hist-hasta').value || null;
  }
  const orden = new Map(state.movimientos.map((m, i) => [m.id, i]));
  return state.movimientos
    .filter(m => (!desde || m.fecha >= desde) && (!hasta || m.fecha <= hasta))
    .sort((a,b) => (b.fecha+(b.hora||'')).localeCompare(a.fecha+(a.hora||'')) || orden.get(b.id) - orden.get(a.id));
}
// Ícono de la fila: el de la categoría o el sobre; si no hay, uno por tipo.
function movIcono(m){
  const sob = m.sobreId && state.sobres.find(x => x.id === m.sobreId);
  const cat = m.catId && [...state.categorias, ...state.categoriasIngreso].find(c => c.id === m.catId);
  if ((m.tipo === 'aporte' || m.tipo === 'pago_sobre' || m.tipo === 'retiro_sobre') && sob) return { txt: escHtml(sob.icon || '✉️'), color: colorFor(sob.id) };
  if (cat) return { txt: escHtml(cat.icon || '•'), color: colorFor(cat.id) };
  const porTipo = { ingreso: ['↓', 'green'], gasto: ['↑', 'red'], transferencia: ['⇄', 'c1'], ajuste: ['±', 'c3'], aporte: ['✉️', 'purple'], pago_sobre: ['✉️', 'purple'], retiro_sobre: ['✉️', 'purple'] };
  const [txt, color] = porTipo[m.tipo] || ['•', 'c3'];
  return { txt, color };
}
function movRowHTML(m){
  // Nombre corto (qué) y debajo dónde y cuándo: se lee de un vistazo.
  let nombre = '', donde = '', signo = '', color = 'var(--text)';
  const sobreNom = () => m.sobreNombre || (state.sobres.find(s => s.id === m.sobreId)||{}).nombre || 'sobre eliminado';
  if (m.tipo === 'aporte'){
    nombre = 'Guardado en ' + sobreNom(); donde = m.origenCuentaNombre ? 'desde ' + m.origenCuentaNombre : '';
    signo = ''; color = 'var(--text-2)';
  } else if (m.tipo === 'pago_sobre'){
    nombre = 'Pago de ' + sobreNom();
    signo = '-'; color = 'var(--red)';
  } else if (m.tipo === 'retiro_sobre'){
    nombre = 'Sacado de ' + sobreNom(); donde = m.destinoCuentaNombre ? 'a ' + m.destinoCuentaNombre : '';
    signo = ''; color = 'var(--text-2)';
  } else if (m.tipo === 'ingreso'){
    nombre = ((state.categoriasIngreso.find(c => c.id === m.catId) || {}).nombre) || m.catNombre || 'Ingreso'; donde = [m.origen === 'cortly' ? 'Cortly' : '', m.cuentaNombre].filter(Boolean).join(' · ');
    signo = '+'; color = 'var(--green)';
  } else if (m.tipo === 'ajuste'){
    nombre = m.inicial ? 'Saldo inicial' : 'Ajuste de saldo'; donde = m.cuentaNombre || '';
    signo = m.monto >= 0 ? '+' : '-'; color = 'var(--text-2)';
  } else if (m.tipo === 'transferencia'){
    nombre = 'Transferencia'; donde = `${m.origenNombre || ''} → ${m.destinoNombre || ''}`;
    signo = ''; color = 'var(--text-2)';
  } else {
    nombre = (state.categorias.find(c => c.id === m.catId)||{}).nombre || m.catNombre || 'Gasto'; donde = m.cuentaNombre || '';
    signo = '-'; color = 'var(--red)';
  }
  nombre = escHtml(nombre);
  const horaTxt = [escHtml(donde), m.hora, m.descripcion ? escHtml(m.descripcion) : '', m.metodo ? escHtml(m.metodo) : ''].filter(Boolean).join(' · ');
  const ic = movIcono(m);
  return `<div class="list-row mov-row">
    <div class="mov-main"><span class="icon-box mov-ic" aria-hidden="true" style="background:var(--${ic.color}-bg); color:var(--${ic.color})">${ic.txt}</span><div class="mov-txt"><div class="l-name">${nombre}</div><div class="l-sub">${horaTxt}</div></div></div>
    <div class="l-right">
      <span style="color:${color}; font-weight:600">${signo}${fmt(Math.abs(m.monto))}</span>
      <button class="del-btn" onclick="eliminarMovimiento('${m.id}')" aria-label="Eliminar movimiento">✕</button>
    </div>
  </div>`;
}
function renderHistorial(){
  const movs = movimientosFiltrados();
  if (!movs.length){
    document.getElementById('historial-list').innerHTML = `<div class="empty">No hay movimientos en este período.</div>`;
    return;
  }
  let html = '';
  let curDate = null, block = [];
  const flush = () => {
    if (!curDate) return;
    const net = block.reduce((a,m) => a + montoSigno(m), 0);
    const netColor = net > 0 ? 'var(--green)' : (net < 0 ? 'var(--red)' : 'var(--text-3)');
    const netTxt = net === 0 ? '' : (net > 0 ? '+' : '-') + fmt(Math.abs(net));
    html += `<div class="day-block">
      <div class="day-header"><span>${diaLabel(curDate)}</span><span style="color:${netColor}">${netTxt}</span></div>
      ${block.map(movRowHTML).join('')}
    </div>`;
  };
  movs.forEach(m => {
    if (m.fecha !== curDate){ flush(); curDate = m.fecha; block = []; }
    block.push(m);
  });
  flush();
  document.getElementById('historial-list').innerHTML = html;
}

function renderAjustes(){
  const dias = [{n:0,l:'Dom'},{n:1,l:'Lun'},{n:2,l:'Mar'},{n:3,l:'Mié'},{n:4,l:'Jue'},{n:5,l:'Vie'},{n:6,l:'Sáb'}];
  document.getElementById('dias-ingreso-picker').innerHTML = dias.map(d =>
    `<button class="${state.diasIngreso.includes(d.n)?'sel':''}" onclick="toggleDiaIngreso(${d.n})">${d.l}</button>`
  ).join('');
  if (typeof renderCloud === 'function') renderCloud();
}
function toggleDiaIngreso(n){
  const i = state.diasIngreso.indexOf(n);
  if (i >= 0) state.diasIngreso.splice(i,1); else state.diasIngreso.push(n);
  save(); renderAjustes(); renderHome();
}
function resetAll(){
  confirmar('Se borra todo lo de este teléfono. No se puede deshacer. Antes podés exportar una copia.', { titulo: '¿Borrar todos los datos?', ok: 'Borrar todo', peligro: true }).then(ok => {
    if (!ok) return;
    state = defaultState(); save(); renderAll(); toast('Datos borrados');
  });
}

/* ---------- Exportar / importar ---------- */
function exportarDatos(){
  const d = new Date();
  const pad = n => String(n).padStart(2,'0');
  const fecha = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  const payload = { app: 'sobres', storageKey: STORAGE_KEY, exportadoEn: d.toISOString(), data: state };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `sobres-backup-${fecha}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Datos exportados');
}
function datosValidos(d){
  return d && typeof d === 'object' && !Array.isArray(d) &&
    ['cuentas','sobres','movimientos'].every(k => Array.isArray(d[k]));
}
function importarDatos(input){
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let parsed;
    try { parsed = JSON.parse(reader.result); }
    catch(e){ toast('El archivo no es un JSON válido'); return; }
    // Acepta el formato exportado ({app, data}) o el estado crudo de localStorage
    const data = (parsed && parsed.app === 'sobres' && parsed.data) ? parsed.data : parsed;
    if (!datosValidos(data)){ toast('El archivo no tiene datos de Sobres'); return; }
    const resumen = `${data.cuentas.length} cuentas, ${data.sobres.length} sobres y ${data.movimientos.length} movimientos`;
    confirmar(`Reemplaza todo lo que hay ahora por ${resumen}. No se puede deshacer.`, { titulo: '¿Importar este archivo?', ok: 'Importar', peligro: true }).then(ok => {
      if (!ok) return;
      state = Object.assign(defaultState(), data);
      if (!state.cuentas.length) state.cuentas = defaultState().cuentas;
      save(); renderAll(); toast('Datos importados');
    });
  };
  reader.onerror = () => toast('No se pudo leer el archivo');
  reader.readAsText(file);
}

/* ---------- Reordenar con press-and-hold (mouse y touch, vía Pointer Events) ---------- */
function setupReorder(containerId, itemSelector, idAttr, getArray, onEnterEdit, onChanged){
  const container = document.getElementById(containerId);
  if (!container) return;
  let timer = null, dragging = false, startX = 0, startY = 0, draggedId = null, pointerId = null;

  function onMove(e){
    if (e.pointerId !== pointerId) return;
    if (!dragging) return;
    e.preventDefault();
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const overItem = el && el.closest(itemSelector);
    if (overItem){
      const overId = overItem.getAttribute(idAttr);
      if (overId && overId !== draggedId){
        const arr = getArray();
        const fromIdx = arr.findIndex(x => x.id === draggedId);
        const toIdx = arr.findIndex(x => x.id === overId);
        if (fromIdx > -1 && toIdx > -1){
          const [moved] = arr.splice(fromIdx, 1);
          arr.splice(toIdx, 0, moved);
          onChanged();
        }
      }
    }
  }
  function onUp(e){
    if (e.pointerId !== pointerId) return;
    if (timer){ clearTimeout(timer); timer = null; }
    if (dragging){ dragging = false; save(); }
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  }
  container.addEventListener('pointerdown', e => {
    const item = e.target.closest(itemSelector);
    if (!item) return;
    if (e.target.closest('.cat-del-badge')) return;
    startX = e.clientX; startY = e.clientY; pointerId = e.pointerId;
    draggedId = item.getAttribute(idAttr);
    timer = setTimeout(() => {
      dragging = true;
      onEnterEdit();
      if (navigator.vibrate) navigator.vibrate(15);
      window.addEventListener('pointermove', onMove, {passive:false});
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    }, 450);
  });
  container.addEventListener('pointermove', e => {
    if (timer && !dragging){
      if (Math.abs(e.clientX-startX) > 10 || Math.abs(e.clientY-startY) > 10){
        clearTimeout(timer); timer = null;
      }
    }
  });
  container.addEventListener('pointerup', () => { if (timer){ clearTimeout(timer); timer = null; } });
  container.addEventListener('pointercancel', () => { if (timer){ clearTimeout(timer); timer = null; } });
}

/* ---------- Cerrar sheets con swipe hacia abajo (gesto nativo mobile) ---------- */
// Solo cierra si el gesto arranca claramente hacia abajo. Deslizar de costado, o dentro de una
// lista con scroll propio (los íconos), nunca mueve ni cierra la hoja.
function tieneScrollPropio(el, sheetEl){
  for (; el && el !== sheetEl; el = el.parentElement){
    if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true;
  }
  return false;
}
function attachSwipeToClose(){
  document.querySelectorAll('.sheet-overlay .sheet').forEach(sheetEl => {
    // fase: null = sin gesto · 'espera' = todavía no se sabe la dirección · 'arrastre' = baja la hoja
    let fase = null, startX = 0, startY = 0, lastY = 0, lastT = 0, velocity = 0;
    const reset = () => { sheetEl.style.transition = ''; sheetEl.style.transform = ''; };
    const volver = () => {
      sheetEl.style.transition = 'transform 360ms cubic-bezier(0.16, 1, 0.3, 1)';
      sheetEl.style.transform = '';
      setTimeout(reset, 380);
    };
    const soltar = () => { if (fase === 'arrastre') volver(); fase = null; };
    sheetEl.addEventListener('touchstart', e => {
      if (e.touches.length > 1){ soltar(); return; }
      if (sheetEl.scrollTop > 0 || tieneScrollPropio(e.target, sheetEl)){ fase = null; return; }
      startX = e.touches[0].clientX; startY = lastY = e.touches[0].clientY;
      lastT = e.timeStamp; velocity = 0; fase = 'espera';
    }, {passive:true});
    sheetEl.addEventListener('touchmove', e => {
      if (!fase) return;
      const y = e.touches[0].clientY;
      const dx = e.touches[0].clientX - startX, dy = y - startY;
      if (fase === 'espera'){
        if (Math.hypot(dx, dy) < 10) return;
        if (dy <= Math.abs(dx) * 1.5){ fase = null; return; }
        fase = 'arrastre';
      }
      const dt = Math.max(1, e.timeStamp - lastT);
      velocity = (y - lastY) / dt; lastY = y; lastT = e.timeStamp;
      sheetEl.style.transition = 'none';
      sheetEl.style.transform = `translateY(${Math.max(0, dy)}px)`;
    }, {passive:true});
    sheetEl.addEventListener('touchcancel', soltar);
    sheetEl.addEventListener('touchend', e => {
      if (fase !== 'arrastre'){ fase = null; return; }
      const dy = e.changedTouches[0].clientY - startY;
      // Se cierra si se arrastró lejos o con un gesto rápido hacia abajo.
      if (dy > 110 || (dy > 50 && velocity > 0.5)){
        fase = null;
        const overlay = sheetEl.closest('.sheet-overlay');
        sheetEl.style.transition = 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)';
        sheetEl.style.transform = 'translateY(100%)';
        if (overlay) closeSheet(overlay.id);
        setTimeout(reset, 340);
      } else soltar();
    });
  });
}

/* ---------- Init ---------- */
document.querySelectorAll('.sheet-overlay .sheet').forEach(sheetEl => {
  if (!sheetEl.querySelector('.sheet-handle')){
    const h = document.createElement('div');
    h.className = 'sheet-handle';
    sheetEl.insertBefore(h, sheetEl.firstChild);
  }
});
attachSwipeToClose();
setupReorder('home-categorias', '.cat-card', 'data-cat-id',
  () => (catTab === 'gasto' ? state.categorias : state.categoriasIngreso),
  () => { catEditMode = true; renderHome(); },
  () => renderHome());
setupReorder('cuentas-list', '.acc-card', 'data-cuenta-id',
  () => state.cuentas,
  () => { cuentaEditMode = true; renderCuentas(); },
  () => renderCuentas());

renderAll();
if ('serviceWorker' in navigator){
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(()=>{});
  });
}

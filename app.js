/* ---------- Estado y storage ---------- */
const STORAGE_KEY = 'sobres_app_v1';
const ICONS = ['🏠','🛵','💇','🛒','🍔','⛽','📱','💳','🎓','🧴','🐾','✂️','🎵','🚗','💡','📦'];
const COLOR_KEYS = ['blue','purple','amber','green','red'];

function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }
function todayStr(){ return new Date().toISOString().slice(0,10); }
function fmt(n){ n = Math.round(n||0); return '$' + n.toLocaleString('es-AR'); }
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

function sobreCalc(sobre){
  const faltante = Math.max(0, sobre.monto - sobre.guardado);
  const hoy = todayStr();
  const vencido = sobre.fechaObjetivo < hoy && faltante > 0 && sobre.estado === 'activo';
  if (vencido){
    return {faltante, vencido: true, diasRestantes: 0, minimoHoy: 0, diasVencido: diffDays(sobre.fechaObjetivo, hoy)};
  }
  const diasRestantes = countIncomeDays(hoy, sobre.fechaObjetivo);
  const minimoHoy = (faltante > 0 && diasRestantes > 0 && isIncomeDayToday())
    ? faltante / diasRestantes : 0;
  return {faltante, vencido: false, diasRestantes, minimoHoy, diasVencido: 0};
}
function diffDays(a, b){
  const d1 = new Date(a + 'T00:00:00'), d2 = new Date(b + 'T00:00:00');
  return Math.round((d2 - d1) / 86400000);
}

/* ---------- Navegación ---------- */
function showScreen(id){
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.screen === id));
  renderAll();
}
function openSheet(id){
  fillSheetExtras(id);
  document.getElementById(id).classList.add('open');
}
function closeSheet(id){ document.getElementById(id).classList.remove('open'); }
function closeSheetBg(ev, id){ if (ev.target.id === id) closeSheet(id); }
function openAddMenu(){ openSheet('sheet-add-menu'); }

function toast(msg){
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 1600);
}

function fillSheetExtras(id){
  if (id === 'sheet-sobre'){
    buildIconPicker('sb-icons', 'sb-icon-sel');
    const sel = document.getElementById('sb-cuenta');
    sel.innerHTML = state.cuentas.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('');
    document.getElementById('sb-nombre').value = '';
    document.getElementById('sb-monto').value = '';
    document.getElementById('sb-fecha-objetivo').value = '';
  }
  if (id === 'sheet-categoria'){
    buildIconPicker('cat-icons', 'cat-icon-sel');
    document.getElementById('cat-nombre').value = '';
  }
  if (id === 'sheet-cuenta'){
    document.getElementById('cu-nombre').value = '';
    document.getElementById('cu-saldo').value = '';
  }
}
let iconSelState = {};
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

/* ---------- Crear entidades ---------- */
function crearSobre(){
  const nombre = document.getElementById('sb-nombre').value.trim();
  const monto = parseFloat(document.getElementById('sb-monto').value);
  const fecha = document.getElementById('sb-fecha-objetivo').value;
  const recurrencia = document.getElementById('sb-recurrencia').value;
  const cuentaId = document.getElementById('sb-cuenta').value;
  if (!nombre || !monto || !fecha || !cuentaId){ toast('Completá todos los campos'); return; }
  state.sobres.push({
    id: uid(), nombre, icon: iconSelState['sb-icon-sel'] || ICONS[0],
    monto, fechaObjetivo: fecha, recurrencia, cuentaId,
    guardado: 0, estado: 'activo'
  });
  save(); closeSheet('sheet-sobre'); renderAll(); toast('Sobre creado');
}
function crearCategoria(){
  const nombre = document.getElementById('cat-nombre').value.trim();
  if (!nombre){ toast('Poné un nombre'); return; }
  state.categorias.push({ id: uid(), nombre, icon: iconSelState['cat-icon-sel'] || ICONS[0] });
  save(); closeSheet('sheet-categoria'); renderAll(); toast('Categoría creada');
}
function crearCuenta(){
  const nombre = document.getElementById('cu-nombre').value.trim();
  const saldo = parseFloat(document.getElementById('cu-saldo').value) || 0;
  if (!nombre){ toast('Poné un nombre'); return; }
  state.cuentas.push({ id: uid(), nombre, saldo });
  save(); closeSheet('sheet-cuenta'); renderAll(); toast('Cuenta creada');
}

/* ---------- Aportar a sobre ---------- */
let aportarCtx = null;
function abrirAportar(sobreId){
  const sobre = state.sobres.find(s => s.id === sobreId);
  aportarCtx = sobreId;
  document.getElementById('aportar-titulo').textContent = 'Aportar a ' + sobre.nombre;
  const c = sobreCalc(sobre);
  document.getElementById('aportar-info').textContent = c.vencido
    ? `Faltan ${fmt(c.faltante)} · sobre vencido`
    : `Mínimo sugerido hoy: ${fmt(c.minimoHoy)} · faltan ${fmt(c.faltante)} en total`;
  document.getElementById('aportar-monto').value = c.vencido ? '' : Math.round(c.minimoHoy) || '';
  openSheet('sheet-aportar');
}
function confirmarAporte(){
  const monto = parseFloat(document.getElementById('aportar-monto').value);
  if (!monto || monto <= 0){ toast('Ingresá un monto'); return; }
  const sobre = state.sobres.find(s => s.id === aportarCtx);
  sobre.guardado += monto;
  const cuenta = state.cuentas.find(c => c.id === sobre.cuentaId);
  if (cuenta) cuenta.saldo += monto;
  state.movimientos.push({ id: uid(), fecha: todayStr(), tipo: 'aporte', sobreId: sobre.id, monto });
  save(); closeSheet('sheet-aportar'); renderAll(); toast('Guardado en el sobre');
}

/* ---------- Pagar / extender sobre ---------- */
function pagarSobre(sobreId){
  const sobre = state.sobres.find(s => s.id === sobreId);
  const pagado = sobre.guardado;
  const deuda = Math.max(0, sobre.monto - sobre.guardado);
  const cuenta = state.cuentas.find(c => c.id === sobre.cuentaId);
  if (cuenta) cuenta.saldo -= pagado;
  sobre.estado = 'pagado';
  state.movimientos.push({ id: uid(), fecha: todayStr(), tipo: 'pago_sobre', sobreId: sobre.id, monto: pagado, deuda });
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

/* ---------- Gastos ---------- */
let gastoCtx = null;
function abrirGastoCategoria(catId){
  gastoCtx = { tipo: 'categoria', id: catId };
  const cat = state.categorias.find(c => c.id === catId);
  document.getElementById('gasto-titulo').textContent = 'Gasto en ' + cat.nombre;
  document.getElementById('gasto-monto').value = '';
  document.getElementById('gasto-cat-label').style.display = 'none';
  document.getElementById('gasto-cat-select').style.display = 'none';
  openSheet('sheet-gasto');
}
function openGastoLibre(){
  gastoCtx = { tipo: 'libre' };
  document.getElementById('gasto-titulo').textContent = 'Registrar gasto suelto';
  document.getElementById('gasto-monto').value = '';
  const sel = document.getElementById('gasto-cat-select');
  sel.innerHTML = '<option value="">Sin categoría</option>' +
    state.categorias.map(c => `<option value="${c.id}">${c.icon} ${c.nombre}</option>`).join('');
  document.getElementById('gasto-cat-label').style.display = 'block';
  document.getElementById('gasto-cat-select').style.display = 'block';
  openSheet('sheet-gasto');
}
function confirmarGasto(){
  const monto = parseFloat(document.getElementById('gasto-monto').value);
  if (!monto || monto <= 0){ toast('Ingresá un monto'); return; }
  let catId = null;
  if (gastoCtx.tipo === 'categoria') catId = gastoCtx.id;
  else catId = document.getElementById('gasto-cat-select').value || null;
  const cuenta = state.cuentas[0];
  if (cuenta) cuenta.saldo -= monto;
  state.movimientos.push({ id: uid(), fecha: todayStr(), tipo: 'gasto', catId, monto });
  save(); closeSheet('sheet-gasto'); renderAll(); toast('Gasto registrado');
}

/* ---------- Cálculos agregados ---------- */
function totalCuentas(){ return state.cuentas.reduce((a,c) => a + c.saldo, 0); }
function totalGuardadoActivo(){
  return state.sobres.filter(s => s.estado === 'activo').reduce((a,s) => a + Math.max(0,s.guardado), 0);
}
function disponibleLibre(){ return totalCuentas() - totalGuardadoActivo(); }
function gastosDelMes(){
  const mk = monthKey();
  return state.movimientos
    .filter(m => (m.tipo === 'gasto' || m.tipo === 'pago_sobre') && monthKey(m.fecha) === mk)
    .reduce((a,m) => a + m.monto, 0);
}
function totalCategoria(catId){
  const mk = monthKey();
  return state.movimientos
    .filter(m => m.tipo === 'gasto' && m.catId === catId && monthKey(m.fecha) === mk)
    .reduce((a,m) => a + m.monto, 0);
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
  const pct = Math.min(100, Math.round((sobre.guardado / sobre.monto) * 100)) ;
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
         <button onclick="abrirAportar('${sobre.id}')">Aportar</button>
         ${sobre.guardado >= sobre.monto ? `<button class="primary" onclick="pagarSobre('${sobre.id}')">Pagar sobre</button>` : ''}
       </div>`;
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
      ${badge}
    </div>
    <div class="progress"><div class="fill ${c.vencido?'danger':''}" style="width:${pctClamped}%"></div></div>
    <div class="progress-row">
      <span>${fmt(sobre.guardado)} de ${fmt(sobre.monto)}</span>
      <span>${c.vencido ? '' : (isIncomeDayToday() ? 'mín hoy ' + fmt(c.minimoHoy) : 'hoy no hace falta')}</span>
    </div>
    ${actions}
  </div>`;
}

function renderHome(){
  document.getElementById('home-free').textContent = fmt(disponibleLibre());
  document.getElementById('home-gastos').textContent = fmt(gastosDelMes());
  document.getElementById('home-ingresos').textContent = fmt(totalGuardadoActivo());
  document.querySelector('.summary-card:nth-child(2) .lbl').textContent = 'Guardado en sobres';

  const activos = state.sobres.filter(s => s.estado === 'activo');
  const minCard = document.getElementById('min-today-card');
  if (!isIncomeDayToday()){
    minCard.classList.add('rest');
    document.getElementById('min-today-label').textContent = 'Hoy no es día de ingreso';
    document.getElementById('min-today-amt').textContent = fmt(0);
    document.getElementById('min-today-sub').textContent = 'Podés aportar igual si tenés sobrante';
  } else {
    minCard.classList.remove('rest');
    const totalMin = activos.reduce((a,s) => a + sobreCalc(s).minimoHoy, 0);
    document.getElementById('min-today-label').textContent = 'Mínimo a guardar hoy';
    document.getElementById('min-today-amt').textContent = fmt(totalMin);
    const nActivos = activos.filter(s => !sobreCalc(s).vencido).length;
    document.getElementById('min-today-sub').textContent = nActivos > 0
      ? `Repartido entre ${nActivos} sobre${nActivos===1?'':'s'} activo${nActivos===1?'':'s'}`
      : 'Sin sobres activos';
  }

  const sobresHtml = state.sobres.filter(s => s.estado === 'activo');
  document.getElementById('home-sobres').innerHTML = sobresHtml.length
    ? sobresHtml.map(sobreCardHTML).join('')
    : `<div class="empty">Todavía no creaste ningún sobre.<br>Tocá + para armar el primero.</div>`;

  document.getElementById('home-categorias').innerHTML = state.categorias.length
    ? state.categorias.map(cat => {
        const color = colorFor(cat.id);
        return `<button class="cat-card" onclick="abrirGastoCategoria('${cat.id}')">
          <div class="icon-box" style="background:var(--${color}-bg); color:var(--${color})">${cat.icon}</div>
          <div class="name">${cat.nombre}</div>
          <div class="amt">${fmt(totalCategoria(cat.id))} este mes</div>
        </button>`;
      }).join('')
    : `<div class="empty" style="grid-column:1/-1;">Sin categorías todavía.</div>`;
}

function renderCuentas(){
  document.getElementById('cuentas-list').innerHTML = state.cuentas.map(c => `
    <div class="card">
      <div class="card-top" style="margin-bottom:0">
        <div class="card-name">${c.nombre}</div>
        <div style="font-weight:600">${fmt(c.saldo)}</div>
      </div>
    </div>`).join('');
}

function renderHistorial(){
  const movs = [...state.movimientos].sort((a,b) => b.fecha.localeCompare(a.fecha)).slice(0,60);
  if (!movs.length){
    document.getElementById('historial-list').innerHTML = `<div class="empty">Todavía no hay movimientos.</div>`;
    return;
  }
  document.getElementById('historial-list').innerHTML = movs.map(m => {
    let nombre = '', signo = '', color = 'var(--text)';
    if (m.tipo === 'aporte'){
      const s = state.sobres.find(s => s.id === m.sobreId);
      nombre = 'Aporte · ' + (s ? s.nombre : 'sobre'); signo = '+'; color = 'var(--blue)';
    } else if (m.tipo === 'pago_sobre'){
      const s = state.sobres.find(s => s.id === m.sobreId);
      nombre = 'Pago · ' + (s ? s.nombre : 'sobre'); signo = '-'; color = 'var(--red)';
    } else {
      const cat = state.categorias.find(c => c.id === m.catId);
      nombre = cat ? cat.nombre : 'Gasto suelto'; signo = '-'; color = 'var(--red)';
    }
    return `<div class="list-row">
      <div><div class="l-name">${nombre}</div><div class="l-sub">${m.fecha}</div></div>
      <div style="color:${color}; font-weight:600">${signo}${fmt(m.monto)}</div>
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

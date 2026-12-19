/* Pulido de experiencia (revisión UX dic 2026).
 * Se carga después de reparto.js y antes de ui.js. Solo arma resúmenes y ordena dónde va cada cosa:
 * - Inicio: lo del día (cuánto gastar, qué pagar ya, repartir, anotar) y un resumen de sobres que lleva a Plan.
 * - Plan: tu camino (fases), estado de los sobres, sobres, deudas y cómo viene el mes.
 */

/* ---------- Próximos vencimientos (sobres y cuotas) ---------- */
function proximosVencimientos(dias){
  return state.sobres.filter(s => s.estado === 'activo' && !esConsumo(s) && s.fechaObjetivo)
    .map(s => ({ s, v: vencimiento(s), falta: Math.max(0, s.monto - Math.max(0, s.guardado)) }))
    .filter(x => x.v && x.v.dias <= dias)
    .sort((a, b) => a.v.dias - b.v.dias);
}

function estadoSobres(){
  const activos = state.sobres.filter(s => s.estado === 'activo' && !esConsumo(s));
  let alDia = 0, atrasados = 0, vencidos = 0, meta = 0, guardado = 0;
  activos.forEach(s => {
    const c = sobreCalc(s);
    meta += s.monto; guardado += Math.max(0, s.guardado);
    if (c.vencido) vencidos++;
    else if (c.faltante > 0 && c.minimoHoy > 0 && !c.cubiertoHoy) atrasados++;
    else alDia++;
  });
  return { total: activos.length, alDia, atrasados, vencidos, meta, guardado, falta: Math.max(0, meta - guardado) };
}

/* ---------- Inicio: tarjeta que resume el plan ---------- */
function renderHomePlanResumen(){
  const box = document.getElementById('home-plan-resumen');
  if (!box) return;
  const e = estadoSobres();
  if (!e.total){
    if (document.querySelector('#home-empezar .empezar-card')){ box.innerHTML = ''; return; } // ya está en primeros pasos
    box.innerHTML = `<button class="card link-card" onclick="openAddMenu()">
      <span class="link-txt"><b>Armá tu primer sobre</b><small>Alquiler, cuotas, nafta: te digo cuánto guardar cada día.</small></span>
      <svg class="ic-svg" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-plus"/></svg></button>`;
    return;
  }
  // Con sobres armados, el inicio no repite Plan: los avisos y el reparto ya dicen lo urgente.
  box.innerHTML = ''; return;
  const pct = e.meta ? Math.min(100, Math.round(e.guardado / e.meta * 100)) : 0;
  const prox = proximosVencimientos(30).filter(x => x.v.dias > 3).slice(0, 3); // los de 0-3 días ya están arriba en avisos
  const estado = e.vencidos ? `<span style="color:var(--red)">${e.vencidos} vencido${e.vencidos === 1 ? '' : 's'}</span>`
    : e.atrasados ? `${e.atrasados} esperan el aporte de hoy` : 'todo al día';
  box.innerHTML = `<h2 class="section-title">Sobres</h2>
  <button class="card link-card plan-mini" onclick="showScreen('screen-plan')" aria-label="Ver sobres y deudas en Plan">
    <span class="plan-mini-top">
      <span><b>${fmt(e.guardado)}</b> <small>de ${fmt(e.meta)}</small></span>
      <svg class="ic-svg chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </span>
    <span class="progress"><span class="fill" style="width:${pct}%"></span></span>
    <span class="plan-mini-sub">${e.total} sobre${e.total === 1 ? '' : 's'} · ${estado}</span>
    ${prox.length ? `<span class="plan-mini-lista">${prox.map(({ s, v, falta }) => `<span class="pm-fila">
        <span class="pm-ic" aria-hidden="true">${escHtml(s.icon || '')}</span>
        <span class="pm-nombre">${escHtml(s.nombre)}<small>${fechaCorta(s.fechaObjetivo)} · ${v.dias} días</small></span>
        <span class="pm-monto">${falta > 0 ? 'faltan ' + fmt(falta) : '<span style="color:var(--green)">✓ listo</span>'}</span>
      </span>`).join('')}</span>` : ''}
  </button>`;
}

/* ---------- Plan: camino + números del mes arriba ---------- */
function renderPlanResumen(){
  const box = document.getElementById('plan-resumen');
  if (!box) return;
  const e = estadoSobres();
  const deudaTotal = (typeof deudasActivas === 'function' ? deudasActivas() : []).reduce((a, d) => a + (deudaPendiente(d) || 0), 0);
  const camino = typeof faseCardHTML === 'function' && (e.total || deudaTotal) ? faseCardHTML() : '';
  box.innerHTML = camino + `<div class="stat-row">
    <div class="stat"><span class="lbl">En sobres</span><span class="val" style="color:var(--kraft)">${fmt(e.guardado)}</span></div>
    <div class="stat"><span class="lbl">Falta juntar</span><span class="val">${fmt(e.falta)}</span></div>
    <div class="stat"><span class="lbl">Deudas</span><span class="val">${fmt(deudaTotal)}</span></div>
  </div>`;
}

/* ---------- Inicio: lo último que anotaste (confirma que quedó y deja corregir rápido) ---------- */
function renderUltimos(){
  const box = document.getElementById('home-ultimos');
  if (!box) return;
  const hoy = todayStr();
  const ult = state.movimientos.filter(m => m.tipo === 'gasto' || m.tipo === 'ingreso')
    .sort((a, b) => (b.fecha + (b.hora || '')).localeCompare(a.fecha + (a.hora || ''))).slice(0, 3);
  if (!ult.length){ box.innerHTML = ''; return; }
  const hoyMovs = state.movimientos.filter(m => m.fecha === hoy);
  const entro = hoyMovs.filter(m => m.tipo === 'ingreso').reduce((a, m) => a + m.monto, 0);
  const salio = hoyMovs.filter(m => m.tipo === 'gasto' || m.tipo === 'pago_sobre').reduce((a, m) => a + m.monto, 0);
  box.innerHTML = `<h2 class="section-title">Últimos <button class="link-btn" onclick="showScreen('screen-historial')">Ver todo</button></h2>
  <div class="card ultimos-card">
    <div class="hoy-resumen"><span>Hoy</span><span>${[entro ? `entró <b style="color:var(--green)">${fmt(entro)}</b>` : '', salio ? `salió <b style="color:var(--red)">${fmt(salio)}</b>` : ''].filter(Boolean).join(' · ') || 'nada anotado todavía'}</span></div>
    ${ult.map((m, i) => (m.fecha !== hoy && m.fecha !== (ult[i-1] || {fecha: hoy}).fecha ? `<div class="dia-sep">${diaLabel(m.fecha)}</div>` : '') + (editable(m) ? movRowHTML(m) : movRowHTML(m).replace('<div class="list-row mov-row">', `<div class="list-row mov-row tocable" role="button" tabindex="0" onclick="eliminarMovimiento('${m.id}')">`))).join('')}
  </div>`;
}


const renderAllPulido = renderAll;
renderAll = function(){
  renderAllPulido();
  renderHomePlanResumen();
  renderPlanResumen();
  renderUltimos();
};
const renderHomePulido = renderHome;
renderHome = function(){ renderHomePulido(); renderHomePlanResumen(); renderUltimos(); };
// Un render completo al cargar: así el panel de arriba usa las reglas finales (reparto.js cambia
// qué cuenta como "guardar hoy") y no queda con el número calculado por un módulo anterior.
renderAll();

/* ---------- Teclado: la fecha queda plegada ("ahora") salvo que la cambies ---------- */
function kpFechaTxt(){
  const v = document.getElementById('kp-fecha')?.value;
  const el = document.getElementById('kp-fecha-txt');
  if (!el) return;
  if (!v){ el.textContent = 'ahora'; return; }
  const [f, h] = v.split('T');
  el.textContent = f === todayStr() ? `hoy ${h}` : `${fechaCorta(f)} ${h}`;
}
const abrirCategoriaKeypadPulido = abrirCategoriaKeypad;
abrirCategoriaKeypad = function(){
  abrirCategoriaKeypadPulido.apply(this, arguments);
  const d = document.getElementById('kp-mas-fecha'); if (d) d.open = false;
  const el = document.getElementById('kp-fecha-txt'); if (el) el.textContent = 'ahora';
};

/* ---------- Encabezado del inicio: qué día es y si la nube/Cortly está al día ---------- */
const DIAS_LARGOS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function renderHomeTop(){
  const f = document.getElementById('home-fecha');
  if (f){
    const d = new Date(todayStr() + 'T12:00:00');
    f.textContent = `${DIAS_LARGOS[d.getDay()]} ${d.getDate()} de ${MESES_LARGOS[d.getMonth()]}${isIncomeDayToday() ? '' : ' · no trabajás'}`;
  }
  const b = document.getElementById('home-sync');
  if (!b) return;
  const st = typeof cloudStatus !== 'undefined' ? cloudStatus : { estado: 'local' };
  const logueado = typeof cloudUser !== 'undefined' && cloudUser;
  const [txt, cls, aria] = !logueado ? ['Sin nube', 'local', 'Sin cuenta online: tocá para entrar y guardar en la nube']
    : st.estado === 'ok' ? [`Al día${st.detalle ? ' · ' + st.detalle : ''}`, 'ok', 'Sincronizado con la nube y Cortly']
    : st.estado === 'sincronizando' ? ['Sincronizando…', 'sync', 'Sincronizando']
    : st.estado === 'error' ? ['Sin sincronizar', 'error', 'No se pudo sincronizar: tocá para ver el detalle']
    : ['Conectando…', 'sync', 'Conectando con la nube'];
  b.className = 'sync-pill ' + cls;
  b.textContent = txt;
  b.setAttribute('aria-label', aria);
}
if (typeof setCloudStatus === 'function'){
  const setCloudStatusPulido = setCloudStatus;
  setCloudStatus = function(){ setCloudStatusPulido.apply(this, arguments); renderHomeTop(); };
}
const renderAllTop = renderAll;
renderAll = function(){ renderAllTop(); renderHomeTop(); };
renderHomeTop();

/* ---------- Anotar: "Deshacer" en el aviso y la fila nueva resaltada ---------- */
let recienAnotado = null;
function marcarRecien(){
  if (!recienAnotado) return;
  const b = document.querySelector(`#home-ultimos [onclick*="'${recienAnotado}'"]`);
  const fila = b && b.closest('.list-row');
  if (fila) fila.classList.add('recien');
  recienAnotado = null;
}
['kpConfirm', 'confirmarGasto', 'confirmarIngresoCuenta'].forEach(nombre => {
  const base = window[nombre];
  if (typeof base !== 'function') return;
  window[nombre] = function(){
    const antes = new Set(state.movimientos.map(m => m.id));
    const r = base.apply(this, arguments);
    const nuevo = state.movimientos.filter(m => !antes.has(m.id) && (m.tipo === 'gasto' || m.tipo === 'ingreso')).pop();
    if (nuevo){
      recienAnotado = nuevo.id; renderUltimos(); marcarRecien();
      toast(`${nuevo.tipo === 'gasto' ? 'Gasto' : 'Ingreso'} de ${fmt(nuevo.monto)} anotado`, { label: 'Deshacer', fn: () => {
        if (!state.movimientos.some(m => m.id === nuevo.id)) return;
        revertirYAnular(nuevo.id, 'Deshecho al anotar');
        save(); renderAll(); toast('Listo, no quedó anotado');
      } });
    }
    return r;
  };
});

/* ---------- Primeros pasos: la app vacía dice qué hacer, en orden ---------- */
function renderEmpezar(){
  const box = document.getElementById('home-empezar');
  if (!box) return;
  const logueado = typeof cloudUser !== 'undefined' && cloudUser;
  const pasos = [
    { ok: state.cuentas.some(c => Math.abs(c.saldo) >= 1) || state.movimientos.length > 0, txt: 'Poné el saldo de tus cuentas', sub: 'Efectivo, Mercado Pago, banco: con el saldo de hoy', fn: "showScreen('screen-cuentas')" },
    { ok: state.categorias.length > 0, txt: 'Creá tus categorías de gasto', sub: 'Súper, kiosco, nafta: las que usás todos los días', fn: "abrirNuevaCategoria('gasto')" },
    { ok: state.sobres.some(x => x.estado === 'activo') || (state.deudas || []).length > 0, txt: 'Armá tu primer sobre o deuda', sub: 'Alquiler, internet, cuotas: te digo cuánto guardar por día', fn: 'abrirNuevoSobre()' },
    { ok: !!logueado, txt: 'Conectá tu cuenta online', sub: 'Guarda todo en la nube y trae tus cobros de Cortly', fn: "showScreen('screen-ajustes')" },
  ];
  if (pasos.slice(0, 3).every(p => p.ok)){ box.innerHTML = ''; return; }
  const hechos = pasos.filter(p => p.ok).length;
  box.innerHTML = `<div class="card empezar-card">
    <div class="reparto-head"><span class="eyebrow">Primeros pasos</span><span class="eyebrow">${hechos} de ${pasos.length}</span></div>
    <ol class="pasos">${pasos.map(p => `<li class="${p.ok ? 'hecho' : ''}">
      <button onclick="${p.fn}" ${p.ok ? 'disabled' : ''}>
        <span class="paso-check" aria-hidden="true">${p.ok ? '✓' : ''}</span>
        <span class="paso-txt">${p.txt}<small>${p.sub}</small></span>
      </button></li>`).join('')}</ol>
  </div>`;
}
const renderHomeEmpezar = renderHome;
renderHome = function(){
  renderHomeEmpezar();
  renderEmpezar();
  renderHomePlanResumen();
  // Sin categorías: el lugar vacío ya es el botón para crear la primera.
  const grid = document.getElementById('home-categorias');
  const vacio = grid && grid.querySelector('.empty');
  if (vacio) vacio.outerHTML = `<button class="empty empty-btn" style="grid-column:1/-1" onclick="abrirNuevaCategoria('${catTab}')">+ Crear categoría de ${catTab === 'gasto' ? 'gasto' : 'ingreso'}</button>`;
};
renderHome();

/* Al abrir una hoja (p. ej. el teclado para anotar otro) el aviso se va: no tapa los botones. */
const openSheetPulido = openSheet;
openSheet = function(){
  document.getElementById('toast')?.classList.remove('show');
  return openSheetPulido.apply(this, arguments);
};

/* ---------- Aportar: montos de un toque (lo de hoy / todo lo que falta) ---------- */
const abrirAportarPulido = abrirAportar;
abrirAportar = function(sobreId){
  abrirAportarPulido.apply(this, arguments);
  const s = state.sobres.find(x => x.id === sobreId);
  const input = document.getElementById('aportar-monto');
  if (!s || !input) return;
  const c = sobreCalc(s);
  const hoy = Math.max(0, Math.ceil(c.minimoHoy - aportadoHoy(s.id) - 0.005));
  const falta = Math.ceil(c.faltante);
  const opciones = [hoy > 0 && ['Lo de hoy', hoy], falta > 0 && falta !== hoy && ['Todo lo que falta', falta]].filter(Boolean);
  let box = document.getElementById('aportar-rapidos');
  if (!box){ box = document.createElement('div'); box.id = 'aportar-rapidos'; box.className = 'rapidos'; input.after(box); }
  box.innerHTML = opciones.map(([t, v]) => `<button type="button" class="chip" onclick="document.getElementById('aportar-monto').value=${v}">${t} · ${fmt(v)}</button>`).join('');
};

/* ---------- Tema: Automático / Claro / Oscuro (se guarda en este celular) ---------- */
function setTema(t){
  try { localStorage.setItem('sobres_tema', t); } catch (e) {}
  aplicarTema();
}
function aplicarTema(){
  let t = 'sistema';
  try { t = localStorage.getItem('sobres_tema') || 'sistema'; } catch (e) {}
  const root = document.documentElement;
  if (t === 'claro' || t === 'oscuro') root.dataset.tema = t; else delete root.dataset.tema;
  document.querySelectorAll('#tema-picker .seg').forEach(b => {
    const on = b.dataset.tema === t;
    b.classList.toggle('active', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  const oscuro = t === 'oscuro' || (t === 'sistema' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => { m.content = oscuro ? '#151310' : '#f6f5f4'; m.removeAttribute('media'); });
}
aplicarTema();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', aplicarTema);

/* Filas tocables: Enter / espacio las abren como un botón */
document.addEventListener('keydown', e => {
  const el = e.target;
  if ((e.key === 'Enter' || e.key === ' ') && el.classList && el.classList.contains('tocable') && el.getAttribute('role') === 'button'){
    e.preventDefault(); el.click();
  }
});

/* ---------- Íconos: el elegido queda a la vista en la tira, y se anuncia como elegido ---------- */
const buildIconPickerPulido = buildIconPicker;
buildIconPicker = function(containerId, key){
  const prev = document.getElementById(containerId);
  const scroll = prev ? prev.scrollLeft : 0;
  buildIconPickerPulido.apply(this, arguments);
  const el = document.getElementById(containerId);
  if (!el) return;
  el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.classList.contains('sel') ? 'true' : 'false'));
  if (!el.classList.contains('icon-picker-fila')) return;
  el.scrollLeft = scroll;
  const mostrarElegido = () => {
    const sel = el.querySelector('.sel');
    if (sel && el.clientWidth && (sel.offsetLeft < el.scrollLeft || sel.offsetLeft + sel.offsetWidth > el.scrollLeft + el.clientWidth))
      el.scrollLeft = sel.offsetLeft - 8;
  };
  mostrarElegido();
  requestAnimationFrame(() => requestAnimationFrame(mostrarElegido)); // si la hoja recién se abre
};

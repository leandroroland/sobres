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
    box.innerHTML = `<button class="card link-card" onclick="openAddMenu()">
      <span class="link-txt"><b>Armá tu primer sobre</b><small>Alquiler, cuotas, nafta: te digo cuánto guardar cada día.</small></span>
      <svg class="ic-svg" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-plus"/></svg></button>`;
    return;
  }
  const pct = e.meta ? Math.min(100, Math.round(e.guardado / e.meta * 100)) : 0;
  const prox = proximosVencimientos(30).filter(x => x.v.dias > 3).slice(0, 3); // los de 0-3 días ya están arriba en avisos
  const estado = e.vencidos ? `<span style="color:var(--red)">${e.vencidos} vencido${e.vencidos === 1 ? '' : 's'}</span>`
    : e.atrasados ? `${e.atrasados} esperando el aporte de hoy` : 'todo al día';
  box.innerHTML = `<h2 class="section-title">Sobres</h2>
  <button class="card link-card plan-mini" onclick="showScreen('screen-plan')" aria-label="Ver sobres y deudas en Plan">
    <span class="plan-mini-top">
      <span><b>${fmt(e.guardado)}</b> <small>guardado de ${fmt(e.meta)}</small></span>
      <svg class="ic-svg chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </span>
    <span class="progress"><span class="fill" style="width:${pct}%"></span></span>
    <span class="plan-mini-sub">${e.total} sobre${e.total === 1 ? '' : 's'} · ${estado}</span>
    ${prox.length ? `<span class="plan-mini-lista">${prox.map(({ s, v, falta }) => `<span class="pm-fila">
        <span class="pm-ic" aria-hidden="true">${escHtml(s.icon || '')}</span>
        <span class="pm-nombre">${escHtml(s.nombre)}<small>${fechaCorta(s.fechaObjetivo)} · en ${v.dias} días</small></span>
        <span class="pm-monto">${falta > 0 ? 'faltan ' + fmt(falta) : '<span style="color:var(--green)">listo</span>'}</span>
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
    <div class="stat"><span class="lbl">Deudas</span><span class="val" style="color:${deudaTotal ? 'var(--red)' : 'var(--text)'}">${fmt(deudaTotal)}</span></div>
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
  box.innerHTML = `<h2 class="section-title">Últimos movimientos <button class="link-btn" onclick="showScreen('screen-historial')">Ver todo</button></h2>
  <div class="card ultimos-card">
    <div class="hoy-resumen"><span>Hoy</span><span><b style="color:var(--green)">+${fmt(entro).slice(1)}</b> · <b style="color:var(--red)">-${fmt(salio).slice(1)}</b></span></div>
    ${ult.map(m => movRowHTML(m)).join('')}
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
renderHomePlanResumen();
renderPlanResumen();
renderUltimos();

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
  const [txt, cls, aria] = !logueado ? ['Solo en este celular', 'local', 'Sin cuenta online: tocá para entrar y guardar en la nube']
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

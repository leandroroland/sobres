/* Ronda dic 19 (pedido de Leandro). Se carga después de pulido.js y antes de stats.js / ui.js.
 * - "Para gastar hoy" sale del ingreso del día; lo libre de días anteriores se muestra aparte, con la
 *   recomendación de usarlo primero.
 * - Editar nombre e ícono de una categoría (gasto o ingreso).
 * - Plan ordenado por vencimiento (sobres y deudas juntos), con la vista por tipo a un toque.
 * - Sobre o meta completa: "✓ listo" dice cuánto juntaste.
 * - Reparto de hoy: antes de anotar, una hoja de confirmación dice cuánto va a cada lugar, desde qué
 *   cuenta y a qué cuenta/banco (con alias o CBU si lo cargaste), y se puede sacar una línea.
 */

/* ---------- Para gastar hoy ---------- */
function gastarHoyCalc(){
  const hoy = todayStr();
  const movs = state.movimientos.filter(m => m.fecha === hoy && !m.anulado);
  // Lo que entró hoy a tus cuentas del día.
  const ingreso = movs.filter(m => m.tipo === 'ingreso' && esCuentaLibre(m.cuentaId)).reduce((a, m) => a + m.monto, 0);
  // Lo que ya salió hoy de esas cuentas: gastos (los que salen de un sobre no cuentan: ya estaban guardados) y aportes.
  const gastado = Math.max(0, gastadoLibreHoy() - retiradoHoy());
  const retirado = retiradoSinGastar();
  const aportado = movs.filter(m => m.tipo === 'aporte' && esCuentaLibre(m.origenCuentaId)).reduce((a, m) => a + m.monto, 0);
  const libre = disponibleLibre();
  const pendiente = pendienteGuardarHoy();
  const queda = ingreso - gastado - aportado;              // lo de hoy que sigue en tus cuentas
  const guardarDeHoy = Math.min(pendiente, Math.max(0, queda)); // lo que falta guardar sale de lo de hoy
  const hoyLibre = Math.max(0, Math.min(queda - pendiente, libre));
  // Lo de días anteriores: lo libre que no es de hoy ni está apartado para los sobres de hoy.
  const previo = Math.max(0, Math.floor(libre - hoyLibre - guardarDeHoy - retirado));
  return { ingreso, gastado, aportado, retirado: Math.floor(retirado), pendiente, guardarDeHoy, hoy: Math.floor(hoyLibre), previo, libre };
}
// Lo que muestra el panel: lo de hoy. (El resto de la app que usa podesGastarHoy también.)
podesGastarHoy = function(){ return gastarHoyCalc().hoy; };

function diasDeVivir(monto){
  const vd = typeof vivirDelDia === 'function' ? vivirDelDia().monto : 0;
  return vd > 0 ? monto / vd : null;
}
function textoDias(d){
  if (d == null) return '';
  if (d < 1) return 'menos de un día de vivir';
  const r = Math.floor(d);
  return `${r} día${r === 1 ? '' : 's'} de vivir`;
}

// Qué hacer con lo de días anteriores: gastarlo antes que lo de hoy; si el plan todavía tiene que cubrir
// lo que vence (fases 1-2), lo que no uses va al reparto.
function consejoPrevio(g){
  const fase = typeof faseActual === 'function' ? faseActual(state.sobres.filter(s => s.estado === 'activo')).n : 4;
  const base = g.ingreso <= 0 ? 'Si hoy necesitás gastar, usá esto' : 'Si te falta para hoy, usá esto';
  return fase <= 2 ? `${base}. Lo que no uses lo podés adelantar en el reparto.` : base + '.';
}
const renderDeudasHoy = renderDeudas;
renderDeudas = function(){
  renderDeudasHoy.apply(this, arguments);
  const el = document.getElementById('home-hoy');
  if (!el) return;
  const g = gastarHoyCalc();
  const lbl = document.getElementById('home-hoy-lbl');
  if (lbl) lbl.textContent = 'Para gastar hoy';
  el.textContent = fmt(g.hoy);
  el.classList.remove('negativo');
  const sub = document.getElementById('home-hoy-sub');
  const trabaja = isIncomeDayToday();
  sub.classList.remove('ok');
  sub.innerHTML = g.ingreso <= 0
    ? (trabaja ? 'Todavía no entró plata hoy' : 'Hoy no trabajás')
    : `De los <b>${fmt(g.ingreso)}</b> que entraron hoy${g.pendiente > 0 ? ', sin lo que va a sobres' : ''}`;
  // Lo de días anteriores ya no va en una franja: está dentro de "Disponible" (tocar abre el detalle).
  document.getElementById('home-hoy-previo')?.remove();
};

/* ---------- Categorías: tocar en modo edición = cambiar nombre e ícono ---------- */
let catEditandoId = null;
function abrirEditarCategoria(tipo, catId){
  const list = tipo === 'gasto' ? state.categorias : state.categoriasIngreso;
  const cat = list.find(c => c.id === catId);
  if (!cat) return;
  catCreateMode = tipo; catEditandoId = catId;
  openSheet('sheet-categoria');
}
const abrirCategoriaKeypadHoy = abrirCategoriaKeypad;
abrirCategoriaKeypad = function(mode, catId){
  if (catEditMode) return abrirEditarCategoria(mode, catId);
  return abrirCategoriaKeypadHoy.apply(this, arguments);
};
const abrirNuevaCategoriaHoy = abrirNuevaCategoria;
abrirNuevaCategoria = function(){ catEditandoId = null; return abrirNuevaCategoriaHoy.apply(this, arguments); };

const fillSheetExtrasHoy = fillSheetExtras;
fillSheetExtras = function(id){
  fillSheetExtrasHoy.apply(this, arguments);
  if (id === 'sheet-categoria'){
    const list = catCreateMode === 'gasto' ? state.categorias : state.categoriasIngreso;
    const cat = catEditandoId && list.find(c => c.id === catEditandoId);
    const btn = document.querySelector('#sheet-categoria .primary');
    let del = document.getElementById('cat-eliminar');
    if (!del){
      del = document.createElement('button');
      del.id = 'cat-eliminar'; del.className = 'btn-link-peligro'; del.textContent = 'Eliminar categoría';
      del.onclick = () => { const id = catEditandoId; closeSheet('sheet-categoria'); eliminarCategoriaConfirm(catCreateMode, id); };
      btn.after(del);
    }
    if (cat){
      document.getElementById('cat-titulo').textContent = 'Editar categoría';
      document.getElementById('cat-nombre').value = cat.nombre;
      iconSelState['cat-icon-sel'] = cat.icon || '📦'; iconElegido['cat-icon-sel'] = true;
      buildIconPicker('cat-icons', 'cat-icon-sel');
      btn.textContent = 'Guardar';
      del.hidden = false;
    } else {
      catEditandoId = null;
      btn.textContent = 'Crear categoría';
      del.hidden = true;
    }
  }
  if (id === 'sheet-editar-cuenta'){
    const inp = document.getElementById('ec-alias');
    if (inp) inp.value = (cuentaInfo(opcCuentaId).alias || '');
  }
};
const crearCategoriaHoy = crearCategoria;
crearCategoria = function(){
  if (!catEditandoId) return crearCategoriaHoy.apply(this, arguments);
  const list = catCreateMode === 'gasto' ? state.categorias : state.categoriasIngreso;
  const cat = list.find(c => c.id === catEditandoId);
  const nombre = document.getElementById('cat-nombre').value.trim();
  if (!nombre){ toast('Poné un nombre'); return; }
  if (cat){
    cat.nombre = nombre;
    cat.icon = iconSelState['cat-icon-sel'] || cat.icon;
  }
  catEditandoId = null;
  save(); closeSheet('sheet-categoria'); renderAll(); toast('Categoría actualizada');
};

/* ---------- Cuentas: alias o CBU (para saber a dónde transferir en el reparto) ---------- */
function cuentaInfo(id){ return (state.cuentasInfo && state.cuentasInfo[id]) || {}; }
const confirmarEditarCuentaHoy = confirmarEditarCuenta;
confirmarEditarCuenta = function(){
  const id = opcCuentaId;
  const alias = (document.getElementById('ec-alias')?.value || '').trim().slice(0, 60);
  const prev = cuentaInfo(id).alias || '';
  if (alias !== prev){
    state.cuentasInfo = state.cuentasInfo || {};
    if (alias) state.cuentasInfo[id] = { ...cuentaInfo(id), alias };
    else delete state.cuentasInfo[id];
  }
  return confirmarEditarCuentaHoy.apply(this, arguments);
};

/* ---------- Sobre completo: cuánto juntaste ---------- */
const sobreCardHTMLHoy = sobreCardHTML;
sobreCardHTML = function(sobre){
  let html = sobreCardHTMLHoy(sobre);
  const c = sobreCalc(sobre);
  if (!c.vencido && c.faltante <= 0 && sobre.estado === 'activo'){
    html = html.replace('<span style="color:var(--green)">✓ completo</span>',
      `<span style="color:var(--green)">✓ listo</span>`);
  }
  return html;
};

/* ---------- Plan: por vencimiento (sobres y deudas juntos) o por tipo ---------- */
let planOrden = (() => { try { return localStorage.getItem('sobres_plan_orden') || 'fecha'; } catch { return 'fecha'; } })();
function setPlanOrden(o){
  planOrden = o;
  try { localStorage.setItem('sobres_plan_orden', o); } catch {}
  renderAll();
}
const MESES_PLAN = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
function itemsPorVencimiento(){
  const hoy = todayStr();
  const sobres = state.sobres.filter(s => s.estado === 'activo' && !s.deudaId).map(s => {
    const c = sobreCalc(s);
    return { tipo: 'sobre', s, fecha: s.fechaObjetivo || '9999-12-31', vencido: c.vencido, falta: Math.max(0, c.faltante) };
  });
  const deudas = (typeof deudasActivas === 'function' ? deudasActivas() : []).map(d => {
    const cs = sobreDeDeuda(d);
    const falta = cs ? Math.max(0, sobreCalc(cs).faltante) : (d.montoCuota || 0);
    return { tipo: 'deuda', d, fecha: d.proximoVencimiento || '9999-12-31', vencido: (d.proximoVencimiento || '9999') < hoy, falta };
  });
  return [...sobres, ...deudas].sort((a, b) => (b.vencido - a.vencido) || a.fecha.localeCompare(b.fecha));
}
function renderPlanPorFecha(){
  const box = document.getElementById('home-sobres');
  if (!box) return;
  const items = itemsPorVencimiento();
  if (!items.length) return; // queda el vacío de siempre
  const hoy = todayStr();
  const grupos = [];
  for (const it of items){
    const clave = it.vencido ? 'vencido' : it.fecha === '9999-12-31' ? 'sin' : it.fecha <= addDaysStr(hoy, 7) ? 'semana' : it.fecha.slice(0, 7);
    let g = grupos.find(x => x.clave === clave);
    if (!g){
      const titulo = clave === 'vencido' ? 'Vencido' : clave === 'sin' ? 'Sin fecha' : clave === 'semana' ? 'Esta semana'
        : MESES_PLAN[Number(clave.slice(5, 7)) - 1] + (clave.slice(0, 4) !== hoy.slice(0, 4) ? ' ' + clave.slice(0, 4) : '');
      g = { clave, titulo, items: [], falta: 0 }; grupos.push(g);
    }
    g.items.push(it); g.falta += it.falta;
  }
  box.innerHTML = grupos.map(g => `<div class="grupo-sobres grupo-fecha${g.clave === 'vencido' ? ' es-vencido' : ''}">
    <div class="grupo-titulo"><span>${g.titulo}</span><span>${g.falta > 0 ? 'faltan ' + fmt(g.falta) : '✓ cubierto'}</span></div>
    ${g.items.map(it => it.tipo === 'sobre' ? sobreCardHTML(it.s) : deudaCardHTML(it.d)).join('')}
  </div>`).join('');
}
function renderPlanOrdenControl(){
  const tit = document.getElementById('plan-sobres-titulo');
  if (!tit) return;
  const hayAlgo = state.sobres.some(s => s.estado === 'activo') || (state.deudas || []).some(d => d.estado === 'activa');
  tit.classList.add('plan-titulo-orden');
  tit.innerHTML = `<span>${planOrden === 'fecha' ? 'Vencimientos' : 'Sobres'}</span>${hayAlgo ? `<span class="seg-control mini orden-ctrl" role="radiogroup" aria-label="Ordenar por">
    <button class="seg seg-1${planOrden === 'fecha' ? ' active' : ''}" role="radio" aria-checked="${planOrden === 'fecha'}" onclick="setPlanOrden('fecha')">Fecha</button>
    <button class="seg seg-2${planOrden === 'tipo' ? ' active' : ''}" role="radio" aria-checked="${planOrden === 'tipo'}" onclick="setPlanOrden('tipo')">Tipo</button>
  </span>` : ''}`;
  document.getElementById('screen-plan')?.classList.toggle('plan-por-fecha', planOrden === 'fecha' && hayAlgo);
}
const renderHomePlanOrden = renderHome;
renderHome = function(){
  renderHomePlanOrden.apply(this, arguments);
  renderPlanOrdenControl();
  if (planOrden === 'fecha') renderPlanPorFecha();
};

/* ---------- Reparto: confirmar antes de anotar ---------- */
let repartoBorrador = null; // { plan, fuera:Set(sobreId) }
function prioridadOrigen(c){ const f = typeof cuentaFuncion === 'function' ? cuentaFuncion(c) : c.funcion; return f === 'digital' ? 0 : 1; }
// Arma las transferencias: por cada cuenta destino, desde una sola cuenta si alcanza (primero billeteras/bancos,
// después el efectivo); si no alcanza ninguna sola, se reparte entre varias. Devuelve aportes por sobre y por origen.
function armarTransferencias(lineas){
  const saldos = new Map(cuentasIngreso().filter(c => c.saldo > 0).map(c => [c.id, c.saldo]));
  const porDestino = new Map();
  for (const l of lineas){
    const s = state.sobres.find(x => x.id === l.sobreId);
    if (!s) continue;
    const g = porDestino.get(s.cuentaId) || { destinoId: s.cuentaId, total: 0, lineas: [] };
    g.total += l.monto; g.lineas.push({ ...l, sobre: s }); porDestino.set(s.cuentaId, g);
  }
  const rutas = new Map(); // origen→destino
  const aportes = [];
  for (const g of porDestino.values()){
    const orden = () => [...saldos.entries()].filter(([, v]) => v > 0.005)
      .map(([id, v]) => ({ c: state.cuentas.find(x => x.id === id), v }))
      .sort((a, b) => (a.c.id === g.destinoId ? -1 : b.c.id === g.destinoId ? 1 : 0) || prioridadOrigen(a.c) - prioridadOrigen(b.c) || b.v - a.v);
    for (const l of g.lineas){
      let falta = l.monto;
      while (falta > 0.005){
        const ops = orden();
        if (!ops.length) break;
        const una = ops.find(o => o.v >= falta) || ops[0];
        // Si ya hay una ruta hacia este destino con saldo, se sigue usando esa (menos transferencias).
        const yaUsada = ops.find(o => rutas.has(o.c.id + '>' + g.destinoId) && o.v >= falta);
        const o = yaUsada || una;
        const monto = Math.min(falta, o.v);
        saldos.set(o.c.id, o.v - monto);
        const k = o.c.id + '>' + g.destinoId;
        const r = rutas.get(k) || { origenId: o.c.id, destinoId: g.destinoId, total: 0, lineas: [] };
        r.total += monto; r.lineas.push({ sobreId: l.sobreId, nombre: l.nombre, icon: l.icon, nota: l.nota, monto });
        rutas.set(k, r);
        aportes.push({ sobreId: l.sobreId, origenId: o.c.id, monto });
        falta -= monto;
      }
    }
  }
  return { rutas: [...rutas.values()], aportes };
}

function abrirConfirmarReparto(){
  const plan = planReparto();
  // El adelanto (lo que sobra y adelanta vencimientos) es opcional: viene marcado los días de trabajo, no los libres.
  repartoBorrador = { plan, fuera: new Set(), adelantar: plan.trabajaHoy || !plan.deHoy };
  if (document.getElementById('sheet-reparto')?.classList.contains('open')) switchSheet('sheet-reparto', 'sheet-reparto-ok');
  else openSheet('sheet-reparto-ok');
  renderConfirmarReparto();
}
function toggleLineaReparto(sobreId){
  if (!repartoBorrador) return;
  const f = repartoBorrador.fuera;
  f.has(sobreId) ? f.delete(sobreId) : f.add(sobreId);
  renderConfirmarReparto();
}
function toggleAdelanto(){ if (!repartoBorrador) return; repartoBorrador.adelantar = !repartoBorrador.adelantar; renderConfirmarReparto(); }
// Las líneas que van: sin adelanto, cada sobre lleva solo lo de hoy.
// En la hoja ya se ve si es adelanto (casilla): la línea solo dice cuándo vence.
function notaCorta(nota){ return (nota || '').split(' · ').filter(t => !/^adelanto/.test(t)).join(' · '); }
function lineasDelBorrador(){
  const { plan, fuera, adelantar } = repartoBorrador;
  return plan.lineas.filter(l => l.sobreId && l.monto > 0)
    .map(l => adelantar ? l : { ...l, monto: l.monto - (l.adelanto || 0), nota: (l.nota || '').split(' · ').filter(t => !/adelanto|reserva del mes|colchón|^meta$/.test(t)).join(' · ') })
    .filter(l => l.monto > 0 && !fuera.has(l.sobreId));
}
function copiarAlias(cuentaId){
  const alias = cuentaInfo(cuentaId).alias || '';
  if (!alias) return;
  const ok = () => toast('Alias copiado');
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(alias).then(ok).catch(() => toast(alias));
  else toast(alias);
}
function renderConfirmarReparto(){
  const box = document.getElementById('reparto-ok-body');
  if (!box || !repartoBorrador) return;
  const { plan, fuera } = repartoBorrador;
  const todas = plan.lineas.filter(l => l.sobreId && l.monto > 0);
  const elegidas = lineasDelBorrador();
  const { rutas } = armarTransferencias(elegidas);
  const total = elegidas.reduce((a, l) => a + l.monto, 0);
  const sacado = todas.reduce((a, l) => a + l.monto, 0) - total;
  const deHoyEleg = elegidas.reduce((a, l) => { const o = todas.find(x => x.sobreId === l.sobreId); return a + Math.min(l.monto, o.monto - (o.adelanto || 0)); }, 0);
  const vivir = plan.lineas.filter(l => l.clave === 'vivir').reduce((a, l) => a + l.monto, 0);
  const nom = id => escHtml((state.cuentas.find(c => c.id === id) || {}).nombre || 'cuenta');
  const fn = id => { const c = state.cuentas.find(x => x.id === id); return typeof cuentaFuncion === 'function' ? cuentaFuncion(c) : (c || {}).funcion; };
  // Qué hacer (verbo) arriba, de dónde a dónde abajo.
  const verbo = r => r.origenId === r.destinoId ? 'Apartá' : fn(r.origenId) === 'efectivo' ? 'Separá en efectivo' : 'Transferí';
  const ruta = r => r.origenId === r.destinoId ? `Queda en ${nom(r.origenId)}` : `${nom(r.origenId)} → ${nom(r.destinoId)}`;
  const origenTxt = plan.ingreso > 0 ? `De los ${fmt(plan.ingreso)} que entraron hoy${plan.arrastre > 0 ? ` y ${fmt(plan.arrastre)} de días anteriores` : ''}`
    : plan.inicial > 0 ? `De ${fmt(plan.inicial)} que quedaron libres de días anteriores` : '';
  const rutasHTML = rutas.map((r, i) => {
    const alias = cuentaInfo(r.destinoId).alias;
    return `<div class="ruta">
      <div class="ruta-head">
        <span class="ruta-n" aria-hidden="true">${i + 1}</span>
        <span class="ruta-txt"><b>${verbo(r)}</b><small>${ruta(r)}</small></span>
        <span class="ruta-monto">${fmt(r.total)}</span>
      </div>
      ${r.origenId !== r.destinoId && fn(r.origenId) !== 'efectivo' ? (alias
        ? `<button class="ruta-alias" onclick="copiarAlias('${r.destinoId}')" aria-label="Copiar alias ${escHtml(alias)}"><span>Alias/CBU</span><b>${escHtml(alias)}</b><span class="ra-copiar">Copiar</span></button>`
        : `<button class="ruta-alias vacio" onclick="closeSheet('sheet-reparto-ok'); opcCuentaId='${r.destinoId}'; showScreen('screen-cuentas'); openSheet('sheet-editar-cuenta')">+ Cargar alias o CBU de ${nom(r.destinoId)}</button>`) : ''}
      <div class="ruta-lineas">${r.lineas.map(l => `<div class="r-linea"><span class="r-ic" aria-hidden="true">${escHtml(l.icon || '•')}</span><span class="r-txt">${escHtml(l.nombre)}${notaCorta(l.nota) ? `<small>${escHtml(notaCorta(l.nota))}</small>` : ''}</span><span class="r-monto">${fmt(l.monto)}</span></div>`).join('')}</div>
    </div>`;
  }).join('');
  const sacadasHTML = todas.length > 1 || fuera.size ? `<details class="mas" ${fuera.size ? 'open' : ''}>
      <summary>Elegir qué sobres van hoy</summary>
      <div class="r-elegir">${todas.map(l => `<label class="r-check"><input type="checkbox" ${fuera.has(l.sobreId) ? '' : 'checked'} onchange="toggleLineaReparto('${l.sobreId}')"><span>${escHtml(l.icon || '')} ${escHtml(l.nombre)}</span><b>${fmt(l.monto)}</b></label>`).join('')}</div>
    </details>` : '';
  box.innerHTML = `
    <p class="helper" style="margin-top:0">${origenTxt}</p>
    <div class="ok-total"><span>Apartás</span><b>${fmt(total)}</b></div>
    <div class="ok-queda" style="margin-top:0">
      <div><span>Lo de hoy</span><b>${fmt(deHoyEleg)}</b></div>
      ${plan.adelantoTotal > 0 ? `<label class="r-check"><input type="checkbox" ${repartoBorrador.adelantar ? 'checked' : ''} onchange="toggleAdelanto()"><span>Adelantar con lo libre</span><b>${fmt(plan.adelantoTotal)}</b></label>` : ''}
    </div>
    ${rutas.length ? `<div class="rutas">${rutasHTML}</div>` : '<p class="reparto-bajada">No queda nada para apartar hoy.</p>'}
    ${plan.delColchon > 0 ? `<div class="ruta"><div class="ruta-head"><span class="ruta-n" aria-hidden="true">🛟</span><span class="ruta-txt"><b>Colchón → ${nom((cuentasIngreso()[0] || {}).id)}</b><small>Día flojo: para vivir hoy</small></span><span class="ruta-monto">${fmt(plan.delColchon)}</span></div></div>` : ''}
    <div class="ok-queda">
      ${vivir > 0 ? `<div><span>Queda para vivir hoy</span><b>${fmt(vivir)}</b></div>` : ''}
      <div><span>Queda libre</span><b style="color:var(--green)">${fmt(plan.libre + sacado)}</b></div>
    </div>
    ${sacadasHTML}
    <button class="primary" style="width:100%; margin-top:14px" onclick="confirmarReparto()" ${total <= 0 && !(plan.delColchon > 0) ? 'disabled' : ''}>${total > 0 ? `Listo, anotar ${fmt(total)}` : plan.delColchon > 0 ? `Usar ${fmt(plan.delColchon)} del colchón` : 'Nada para anotar'}</button>
    <p class="helper" style="text-align:center">Hacé las transferencias en tu banco o billetera; acá queda anotado en el historial.</p>
    <button class="ghost" style="width:100%" onclick="closeSheet('sheet-reparto-ok')">Ahora no</button>`;
}
function confirmarReparto(){
  if (!repartoBorrador) return;
  const { plan, fuera } = repartoBorrador;
  const elegidas = lineasDelBorrador();
  const { aportes } = armarTransferencias(elegidas);
  const nuevos = [];
  let total = 0;
  const sobresTocados = new Set();
  for (const a of aportes){
    const sobre = state.sobres.find(s => s.id === a.sobreId);
    const origen = state.cuentas.find(c => c.id === a.origenId);
    if (!sobre || !origen) continue;
    sobre.guardado += a.monto;
    origen.saldo -= a.monto;
    const reserva = state.cuentas.find(c => c.id === sobre.cuentaId);
    if (reserva) reserva.saldo += a.monto;
    const m = { id: uid(), tipo: 'aporte', fecha: todayStr(), hora: horaAhora(), sobreId: sobre.id, sobreNombre: sobre.nombre,
      origenCuentaId: origen.id, origenCuentaNombre: origen.nombre, reservaCuentaId: sobre.cuentaId, monto: a.monto, reparto: true };
    state.movimientos.push(m); nuevos.push(m.id);
    total += a.monto; sobresTocados.add(sobre.id);
  }
  const usado = plan.delColchon ? usarColchonParaVivir(plan.delColchon) : 0;
  repartoConfig().ultimo = { fecha: plan.hoy, ingreso: plan.ingreso, vivir: plan.vivir };
  repartoBorrador = null;
  save(); closeSheet('sheet-reparto-ok'); renderAll();
  if (!total && usado){ toast(`Pasaron ${fmt(usado)} del colchón para vivir hoy`); return; }
  if (!total){ toast('Listo: lo de hoy queda libre'); return; }
  toast(`Anotado: ${fmt(total)} en ${sobresTocados.size} sobre${sobresTocados.size === 1 ? '' : 's'}`, { label: 'Deshacer', fn: () => {
    nuevos.slice().reverse().forEach(id => revertirYAnular(id, 'Deshecho al repartir'));
    repartoConfig().ultimo = null;
    save(); renderAll(); toast('Reparto deshecho');
  } });
}
// Todos los botones "Repartir" (inicio y hoja del reparto) abren la confirmación.
repartirHoy = function(){ abrirConfirmarReparto(); };

// Un render completo al cargar, con las reglas de este módulo.
renderAll();

/* ---------- Disponible: tocar muestra de dónde sale ---------- */
function abrirDisponible(){ renderDisponible(); openSheet('sheet-disponible'); }
function renderDisponible(){
  const box = document.getElementById('disp-body');
  if (!box) return;
  const g = gastarHoyCalc();
  const dias = textoDias(diasDeVivir(g.previo));
  const cuentas = cuentasIngreso().filter(c => Math.abs(c.saldo) >= 1);
  const fila = (t, v, sub, color) => `<div class="disp-fila"><span>${t}${sub ? `<small>${sub}</small>` : ''}</span><b${color ? ` style="color:${color}"` : ''}>${fmt(v)}</b></div>`;
  box.innerHTML = `<p class="helper" style="margin-top:0">Lo que tenés en tus cuentas del día, sin contar lo guardado en sobres.</p>
    <div class="disp-total">${fmt(g.libre)}</div>
    <div class="disp-lista">
      ${fila('Para gastar hoy', g.hoy, g.ingreso > 0 ? `de los ${fmt(g.ingreso)} que entraron hoy` : 'hoy todavía no entró plata')}
      ${g.guardarDeHoy > 0 ? fila('Para guardar hoy', g.guardarDeHoy, 'lo que falta aportar a los sobres', 'var(--kraft)') : ''}
      ${g.retirado > 0 ? fila('Retirado de sobres hoy', g.retirado, '', 'var(--green)') : ''}
      ${fila('De días anteriores', g.previo, dias ? 'alcanza para ' + dias : '', g.previo > 0 ? 'var(--green)' : '')}
    </div>
    ${g.previo > 0 ? `<p class="disp-consejo">${consejoPrevio(g)}</p>` : ''}
    ${cuentas.length ? `<h3 class="disp-sub">Dónde está</h3><div class="disp-lista">${cuentas.map(c => fila(escHtml(c.nombre), c.saldo)).join('')}</div>` : ''}
    <button class="ghost" style="width:100%; margin-top:14px" onclick="closeSheet('sheet-disponible')">Cerrar</button>`;
}

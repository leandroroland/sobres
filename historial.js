/* ---------- Historial auditable, exportación y métricas honestas ----------
 * - Filtros combinables: rango de fechas + tipo + cuenta + categoría + texto.
 * - Anular un movimiento pide motivo: revierte saldos y queda como anulado (se puede ver).
 * - Editar un gasto o ingreso = anular el original y cargar uno nuevo, enlazados.
 * - Exportar lo filtrado en CSV, JSON o un resumen de texto para copiar o compartir.
 * - Inicio: disponible libre real, ritmo del mes y días críticos, sin redondear.
 * Se carga después de app.js, deudas.js, sobres.js y cuentas.js.
 */
const TIPOS_MOV = {
  ingreso: 'Ingreso', gasto: 'Gasto', aporte: 'Aporte a sobre', transferencia: 'Transferencia',
  pago_sobre: 'Pago de sobre', retiro_sobre: 'Retiro de sobre', ajuste: 'Ajuste', pago_deuda: 'Pago de deuda',
};
let histVerAnulados = false;
function anulados(){ return state.anulados || (state.anulados = []); }
function cuentasDeMov(m){
  return [m.cuentaId, m.origenId, m.destinoId, m.origenCuentaId, m.reservaCuentaId, m.destinoCuentaId].filter(Boolean);
}
function nombreCuenta(id){ return (state.cuentas.find(c => c.id === id) || {}).nombre || ''; }
function nombreCategoria(m){
  // El nombre de hoy de la categoría (si la renombraste); si ya no existe, el que tenía al anotarlo.
  const c = [...state.categorias, ...state.categoriasIngreso].find(x => x.id === m.catId);
  return c ? c.nombre : (m.catNombre || '');
}
function nombreSobre(m){ return m.sobreNombre || (state.sobres.find(s => s.id === m.sobreId) || {}).nombre || ''; }

/* ---------- Filtros ---------- */
function llenarFiltrosHistorial(){
  const selCuenta = document.getElementById('hf-cuenta');
  const selCat = document.getElementById('hf-cat');
  if (!selCuenta) return;
  const vc = selCuenta.value, vk = selCat.value;
  selCuenta.innerHTML = '<option value="">Todas las cuentas</option>' +
    state.cuentas.map(c => `<option value="${c.id}">${escHtml(c.nombre)}</option>`).join('');
  selCat.innerHTML = '<option value="">Todas las categorías</option>' +
    state.categorias.map(c => `<option value="${c.id}">${escHtml(c.icon || '')} ${escHtml(c.nombre)}</option>`).join('') +
    state.categoriasIngreso.map(c => `<option value="${c.id}">${escHtml(c.icon || '')} ${escHtml(c.nombre)} (ingreso)</option>`).join('');
  selCuenta.value = state.cuentas.some(c => c.id === vc) ? vc : '';
  selCat.value = vk && selCat.querySelector(`option[value="${CSS.escape(vk)}"]`) ? vk : '';
}
function filtrosExtra(){
  return {
    tipo: document.getElementById('hf-tipo')?.value || '',
    cuenta: document.getElementById('hf-cuenta')?.value || '',
    cat: document.getElementById('hf-cat')?.value || '',
    texto: (document.getElementById('hf-texto')?.value || '').trim().toLowerCase(),
  };
}
function pasaFiltros(m, f){
  if (f.tipo && m.tipo !== f.tipo) return false;
  if (f.cuenta && !cuentasDeMov(m).includes(f.cuenta)) return false;
  if (f.cat && m.catId !== f.cat) return false;
  if (f.texto){
    const txt = [m.descripcion, nombreCategoria(m), nombreSobre(m), m.cuentaNombre, m.metodo, m.motivoAnulacion]
      .filter(Boolean).join(' ').toLowerCase();
    if (!txt.includes(f.texto)) return false;
  }
  return true;
}
const movimientosFiltradosBase = movimientosFiltrados;
movimientosFiltrados = function(){
  const f = filtrosExtra();
  return movimientosFiltradosBase().filter(m => pasaFiltros(m, f));
};
function anuladosFiltrados(){
  const viejo = state.movimientos;
  state.movimientos = anulados();
  try { return movimientosFiltrados(); } finally { state.movimientos = viejo; }
}
function aplicarFiltrosHist(){ renderHistorial(); }
function limpiarFiltrosHist(){
  ['hf-tipo', 'hf-cuenta', 'hf-cat', 'hf-texto'].forEach(id => document.getElementById(id).value = '');
  renderHistorial();
}
function toggleVerAnulados(){ histVerAnulados = !histVerAnulados; renderHistorial(); }

/* ---------- Filas: editar / anular ---------- */
function editable(m){ return (m.tipo === 'gasto' || m.tipo === 'ingreso') && m.origen !== 'cortly'; }
const movRowHTMLBase = movRowHTML;
movRowHTML = function(m){
  // Misma fila de siempre, con botón de editar (gastos e ingresos) y ✕ que anula.
  // Gastos e ingresos: tocás la fila y se abre para corregir o anular (sin iconos sueltos).
  // El resto (aportes, transferencias, ajustes, Cortly): ✕ que anula.
  if (editable(m)) return movRowHTMLBase(m)
    .replace('<div class="list-row mov-row">', `<div class="list-row mov-row tocable" role="button" tabindex="0" aria-label="Editar movimiento" onclick="abrirEditarMov('${m.id}')">`)
    .replace(/<button class="del-btn"[^>]*>✕<\/button>/, '');
  return movRowHTMLBase(m).replace(/<button class="del-btn"[^>]*>✕<\/button>/,
    `<button class="del-btn" onclick="eliminarMovimiento('${m.id}')" aria-label="Anular">✕</button>`);
};
function filaAnuladaHTML(m){
  return `<div class="list-row" style="opacity:.55">
    <div><div class="l-name" style="text-decoration:line-through">${escHtml(TIPOS_MOV[m.tipo] || m.tipo)} · ${escHtml(nombreCategoria(m) || nombreSobre(m) || m.cuentaNombre || '')}</div>
    <div class="l-sub">Anulado ${escHtml((m.anuladoEn || '').slice(0, 10))}${m.motivoAnulacion ? ' · ' + escHtml(m.motivoAnulacion) : ''}</div></div>
    <div class="l-right"><span style="text-decoration:line-through">${fmt(Math.abs(m.monto))}</span></div>
  </div>`;
}

const renderHistorialBase = renderHistorial;
renderHistorial = function(){
  llenarFiltrosHistorial();
  renderHistorialBase();
  const movs = movimientosFiltrados();
  const ing = movs.filter(m => m.tipo === 'ingreso').reduce((a, m) => a + m.monto, 0);
  const gas = movs.filter(m => m.tipo === 'gasto' || m.tipo === 'pago_sobre' || m.tipo === 'pago_deuda').reduce((a, m) => a + m.monto, 0);
  const res = document.getElementById('hist-resumen');
  if (res) res.innerHTML = movs.length ? `<div class="stat-row">
      <div class="stat"><span class="lbl">Entró</span><span class="val" style="color:var(--green)">${fmt(ing)}</span></div>
      <div class="stat"><span class="lbl">Salió</span><span class="val" style="color:var(--red)">${fmt(gas)}</span></div>
      <div class="stat"><span class="lbl">Neto</span><span class="val">${fmt(ing - gas)}</span></div>
    </div><p class="helper">${({ hoy: 'Hoy', '7d': 'Últimos 7 días', mes: 'Este mes', todo: 'Todo', custom: 'En esas fechas' })[histFilter] || ''} · ${movs.length} movimiento${movs.length === 1 ? '' : 's'} · sin contar aportes ni transferencias</p>` : '';
  const nAct = ['hf-tipo', 'hf-cuenta', 'hf-cat', 'hf-texto'].filter(id => { const el = document.getElementById(id); return el && el.value; }).length;
  const cnt = document.getElementById('hf-cuenta-activos');
  if (cnt) cnt.textContent = nAct ? `· ${nAct} activo${nAct === 1 ? '' : 's'}` : '';
  const btn = document.getElementById('hf-anulados-btn');
  const an = anuladosFiltrados();
  if (btn){ btn.textContent = histVerAnulados ? 'Ocultar anulados' : `Ver anulados (${an.length})`; btn.style.display = an.length ? '' : 'none'; }
  if (histVerAnulados && an.length){
    document.getElementById('historial-list').insertAdjacentHTML('beforeend',
      `<div class="day-block"><div class="day-header"><span>Anulados</span><span></span></div>${an.map(filaAnuladaHTML).join('')}</div>`);
  }
};

/* ---------- Anular con motivo ---------- */
let anularMovId = null;
const eliminarMovimientoBase = eliminarMovimiento;
eliminarMovimiento = function(movId){
  const m = state.movimientos.find(x => x.id === movId);
  if (!m) return;
  anularMovId = movId;
  document.getElementById('an-info').textContent =
    `${TIPOS_MOV[m.tipo] || m.tipo} de ${fmt(Math.abs(m.monto))} del ${m.fecha}. Se revierte su efecto en cuentas y sobres, y queda en el historial como anulado.`;
  document.getElementById('an-motivo').value = '';
  openSheet('sheet-anular');
};
function revertirYAnular(movId, motivo){
  const m = state.movimientos.find(x => x.id === movId);
  if (!m) return null;
  const confirmOriginal = window.confirm;
  window.confirm = () => true; // la confirmación ya se hizo en la hoja de anular
  try { eliminarMovimientoBase(movId); } finally { window.confirm = confirmOriginal; }
  if (state.movimientos.some(x => x.id === movId)) return null;
  anulados().push({ ...m, anuladoEn: new Date().toISOString(), motivoAnulacion: motivo });
  return m;
}
function confirmarAnular(){
  const motivo = document.getElementById('an-motivo').value.trim();
  if (!motivo){ toast('Contá por qué lo anulás'); return; }
  revertirYAnular(anularMovId, motivo);
  save(); closeSheet('sheet-anular'); renderAll(); toast('Movimiento anulado');
}

/* ---------- Editar gasto / ingreso ---------- */
let editMovId = null;
function abrirEditarMov(movId){
  const m = state.movimientos.find(x => x.id === movId);
  if (!m || !editable(m)) return;
  editMovId = movId;
  const cats = m.tipo === 'gasto' ? state.categorias : state.categoriasIngreso;
  document.getElementById('em-titulo').textContent = m.tipo === 'gasto' ? 'Editar gasto' : 'Editar ingreso';
  document.getElementById('em-monto').value = m.monto;
  document.getElementById('em-fecha').value = `${m.fecha}T${(m.hora || '12:00').slice(0, 5)}`;
  document.getElementById('em-cuenta').innerHTML = state.cuentas.filter(c => c.id === m.cuentaId || !cuentaEsReserva(c.id)).map(c => `<option value="${c.id}">${escHtml(c.nombre)}</option>`).join('');
  document.getElementById('em-cuenta').value = m.cuentaId;
  document.getElementById('em-cat').innerHTML = '<option value="">Sin categoría</option>' +
    cats.map(c => `<option value="${c.id}">${escHtml(c.icon || '')} ${escHtml(c.nombre)}</option>`).join('');
  document.getElementById('em-cat').value = m.catId || '';
  document.getElementById('em-nota').value = m.descripcion || '';
  openSheet('sheet-editar-mov');
}
function confirmarEditarMov(){
  const m = state.movimientos.find(x => x.id === editMovId);
  if (!m) return;
  const monto = Math.round(parseFloat(document.getElementById('em-monto').value) * 100) / 100;
  const [fecha, hora] = (document.getElementById('em-fecha').value || '').split('T');
  const cuentaId = document.getElementById('em-cuenta').value;
  const catId = document.getElementById('em-cat').value || null;
  const nota = document.getElementById('em-nota').value.trim();
  if (!monto || monto <= 0 || !fecha){ toast('Revisá monto y fecha'); return; }
  const cuenta = state.cuentas.find(c => c.id === cuentaId);
  if (!cuenta){ toast('Elegí una cuenta'); return; }
  const nuevo = { ...m, id: uid(), fecha, hora, monto, cuentaId, cuentaNombre: cuenta.nombre, catId,
    catNombre: catId ? nombreCategoria({ catId }) : '', descripcion: nota, reemplazaA: m.id };
  delete nuevo.origen; delete nuevo.origen_ref;
  if (!revertirYAnular(m.id, 'Editado: se cargó la versión corregida')) return;
  cuenta.saldo = Math.round((cuenta.saldo + (m.tipo === 'ingreso' ? monto : -monto)) * 100) / 100;
  state.movimientos.push(nuevo);
  save(); closeSheet('sheet-editar-mov'); renderAll(); toast('Movimiento corregido');
}

/* ---------- Nota en gastos e ingresos nuevos ---------- */
function agregarNotaAlUltimo(inputId, antes){
  const nota = (document.getElementById(inputId)?.value || '').trim();
  const nuevo = state.movimientos.find(m => !antes.has(m.id));
  if (nuevo && nota){ nuevo.descripcion = nota; save(); renderAll(); }
  if (document.getElementById(inputId)) document.getElementById(inputId).value = '';
}
const confirmarGastoBase = confirmarGasto;
confirmarGasto = function(){
  const antes = new Set(state.movimientos.map(m => m.id));
  confirmarGastoBase(); agregarNotaAlUltimo('gasto-nota', antes);
};
const kpConfirmBase = kpConfirm;
kpConfirm = function(){
  const antes = new Set(state.movimientos.map(m => m.id));
  kpConfirmBase(); agregarNotaAlUltimo('kp-nota', antes);
};

/* ---------- Exportar lo filtrado ---------- */
function filaExport(m){
  const c = typeof movCuentas === 'function' ? movCuentas(m) : { origen: m.cuentaId, destino: null };
  return {
    id: m.id, fecha: m.fecha, hora: m.hora || '', timestamp: `${m.fecha}T${(m.hora || '00:00').slice(0, 5)}`,
    tipo: m.tipo, tipo_texto: TIPOS_MOV[m.tipo] || m.tipo,
    monto: m.monto, efecto: typeof montoSigno === 'function' ? montoSigno(m) : m.monto,
    cuenta: nombreCuenta(c.origen) || m.cuentaNombre || '', cuenta_destino: nombreCuenta(c.destino) || '',
    sobre: nombreSobre(m), categoria: nombreCategoria(m), nota: m.descripcion || '',
    metodo: m.metodo || '', origen: m.origen || 'manual',
  };
}
function descargar(nombre, contenido, tipo){
  const blob = new Blob([contenido], { type: tipo });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function sufijoExport(){
  const movs = movimientosFiltrados();
  if (!movs.length) return todayStr();
  const fechas = movs.map(m => m.fecha).sort();
  return `${fechas[0]}_a_${fechas[fechas.length - 1]}`;
}
function exportarCSV(){
  const filas = movimientosFiltrados().map(filaExport);
  if (!filas.length){ toast('No hay movimientos para exportar'); return; }
  const cols = Object.keys(filas[0]);
  const celda = v => {
    if (typeof v === 'number') return String(v).replace('.', ',');   // Excel en español
    const s = String(v ?? '');
    return /[";\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s;
  };
  const csv = '﻿' + [cols.join(';'), ...filas.map(f => cols.map(k => celda(f[k])).join(';'))].join('\r\n');
  descargar(`sobres_movimientos_${sufijoExport()}.csv`, csv, 'text/csv;charset=utf-8');
}
function exportarJSONMovs(){
  const filas = movimientosFiltrados().map(filaExport);
  if (!filas.length){ toast('No hay movimientos para exportar'); return; }
  const doc = { app: 'sobres', tipo: 'movimientos', exportadoEn: new Date().toISOString(), filtros: filtrosExtra(), movimientos: filas };
  descargar(`sobres_movimientos_${sufijoExport()}.json`, JSON.stringify(doc, null, 2), 'application/json');
}
function resumenTexto(){
  const movs = movimientosFiltrados();
  const suma = t => movs.filter(m => t.includes(m.tipo)).reduce((a, m) => a + m.monto, 0);
  const ing = suma(['ingreso']), gas = suma(['gasto', 'pago_sobre', 'pago_deuda']), apo = suma(['aporte']);
  const porCat = {};
  movs.filter(m => m.tipo === 'gasto').forEach(m => { const k = nombreCategoria(m) || 'Sin categoría'; porCat[k] = (porCat[k] || 0) + m.monto; });
  const top = Object.entries(porCat).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const fechas = movs.map(m => m.fecha).sort();
  const lineas = [
    `Sobres · ${fechas.length ? `${fechas[0]} al ${fechas[fechas.length - 1]}` : 'sin movimientos'}`,
    `Ingresos: ${fmt(ing)}`, `Gastos y pagos: ${fmt(gas)}`, `Neto: ${fmt(ing - gas)}`, `Guardado en sobres: ${fmt(apo)}`,
  ];
  if (top.length){ lineas.push('Gastos por categoría:'); top.forEach(([k, v]) => lineas.push(`- ${k}: ${fmt(v)}`)); }
  const m = metricas();
  lineas.push(`Libre hoy: ${fmt(m.libre)}`);
  if (m.proyeccion != null) lineas.push(`Próximos 30 días: ${m.proyeccion < 0 ? 'faltarían' : 'sobrarían'} ${fmt(Math.abs(m.proyeccion))} al ritmo actual`);
  return lineas.join('\n');
}
async function compartirResumen(){
  const txt = resumenTexto();
  try {
    if (navigator.share) { await navigator.share({ text: txt }); return; }
    await navigator.clipboard.writeText(txt); toast('Resumen copiado');
  } catch (e){
    if (e && e.name === 'AbortError') return;
    try { await navigator.clipboard.writeText(txt); toast('Resumen copiado'); } catch (_) { prompt('Copiá el resumen:', txt); }
  }
}

/* ---------- Métricas honestas ---------- */
function metricas(){
  const hoy = todayStr(), en30 = addDaysStr(hoy, 30), mk = monthKey(hoy);
  const libre = disponibleLibre();
  const activos = state.sobres.filter(s => s.estado === 'activo');
  // Lo que todavía falta juntar para lo que vence en los próximos 30 días (incluye vencidos).
  const faltaSobres = activos.filter(s => s.fechaObjetivo && s.fechaObjetivo <= en30)
    .reduce((a, s) => a + Math.max(0, s.monto - s.guardado), 0);
  const faltaDeficits = (state.deficits || []).filter(d => d.estado === 'pendiente').reduce((a, d) => a + d.monto, 0);
  const libreReal = libre - faltaSobres - faltaDeficits;
  // Primer día con datos: antes de eso no hubo días "trabajados" en la app.
  const primerDia = state.movimientos.reduce((a, m) => (m.fecha && (!a || m.fecha < a)) ? m.fecha : a, null) || hoy;
  // Ritmo de las últimas 4 semanas: lo que te queda por día trabajado (ingresos − gastos del día a día).
  const desdeRitmo = [addDaysStr(hoy, -27), primerDia].sort()[1];
  const enRitmo = state.movimientos.filter(m => m.fecha >= desdeRitmo && m.fecha <= hoy);
  const ingRitmo = enRitmo.filter(m => m.tipo === 'ingreso').reduce((a, m) => a + m.monto, 0);
  const gasRitmo = enRitmo.filter(m => m.tipo === 'gasto' && m.catNombre !== 'Déficit').reduce((a, m) => a + m.monto, 0);
  const hayIngresoHoy = enRitmo.some(m => m.tipo === 'ingreso' && m.fecha === hoy);
  const diasRitmo = countIncomeDays(desdeRitmo, hayIngresoHoy ? hoy : addDaysStr(hoy, -1));
  const netoPorDia = diasRitmo ? (ingRitmo - gasRitmo) / diasRitmo : 0;
  const diasProx = countIncomeDays(hayIngresoHoy ? addDaysStr(hoy, 1) : hoy, en30);
  const proyeccion = diasRitmo >= 3 ? libre + netoPorDia * diasProx - faltaSobres - faltaDeficits : null;

  const movsMes = state.movimientos.filter(m => monthKey(m.fecha) === mk);
  const ingMes = movsMes.filter(m => m.tipo === 'ingreso').reduce((a, m) => a + m.monto, 0);
  const gasMes = movsMes.filter(m => ['gasto', 'pago_sobre', 'pago_deuda'].includes(m.tipo)).reduce((a, m) => a + m.monto, 0);
  const inicioMes = mk + '-01', finMes = addDaysStr(addMonthsStr(inicioMes, 1), -1);
  const diasTrabajados = countIncomeDays([inicioMes, primerDia].sort()[1], hoy);
  const diasQuedan = countIncomeDays(addDaysStr(hoy, 1), finMes);
  const promedioDiario = diasTrabajados ? ingMes / diasTrabajados : 0;
  const delMes = activos.filter(s => s.fechaObjetivo && s.fechaObjetivo <= finMes);
  const metaMes = delMes.reduce((a, s) => a + s.monto, 0);
  const guardadoMes = delMes.reduce((a, s) => a + Math.max(0, s.guardado), 0);
  const cobertura = metaMes ? guardadoMes / metaMes : null;

  // Días críticos: vencimientos de los próximos 30 días con plata faltante.
  const porDia = {};
  activos.filter(s => s.fechaObjetivo && s.fechaObjetivo <= en30).forEach(s => {
    const falta = Math.max(0, s.monto - s.guardado);
    if (falta <= 0) return;
    (porDia[s.fechaObjetivo] = porDia[s.fechaObjetivo] || []).push({ nombre: s.nombre, falta });
  });
  let acumulado = 0;
  const criticos = Object.keys(porDia).sort().map(f => {
    const falta = porDia[f].reduce((a, x) => a + x.falta, 0);
    acumulado += falta;
    const dias = f < hoy ? 0 : countIncomeDays(hoy, f);
    const porDiaNecesario = dias ? falta / dias : falta;
    const nivel = f < hoy ? 'vencido' : (acumulado > libre && (dias === 0 || porDiaNecesario > promedioDiario)) ? 'critico'
      : (promedioDiario && porDiaNecesario > promedioDiario) ? 'ajustado' : 'ok';
    return { fecha: f, items: porDia[f], falta, dias, porDiaNecesario, nivel };
  });
  return { libre, faltaSobres, faltaDeficits, libreReal, netoPorDia, diasRitmo, diasProx, proyeccion, ingMes, gasMes, diasTrabajados, diasQuedan, promedioDiario, metaMes, guardadoMes, cobertura, criticos };
}
function renderMetricas(){
  const box = document.getElementById('home-metricas');
  if (!box) return;
  const m = metricas();
  const color = { vencido: 'var(--red)', critico: 'var(--red)', ajustado: 'var(--amber)', ok: 'var(--text-2)' };
  const etiqueta = { vencido: 'vencido', critico: 'crítico', ajustado: 'ajustado', ok: 'en camino' };
  const formula = `${fmt(m.libre)} libre hoy + ${fmt(m.netoPorDia)} netos por día de trabajo × ${m.diasProx} días − ${fmt(m.faltaSobres)} que falta juntar${m.faltaDeficits ? ` − ${fmt(m.faltaDeficits)} de déficit` : ''}. Ritmo de tus últimos ${m.diasRitmo} días de trabajo.`;
  box.innerHTML = `
  <div class="card mes-card">
    <span class="eyebrow">Próximos 30 días</span>
    ${m.proyeccion == null
      ? `<div class="mes-val">${fmt(m.faltaSobres + m.faltaDeficits)} <small>por juntar</small></div>
         <p class="mes-sub">Con 3 días de trabajo cargados te digo si alcanza.</p>`
      : `<div class="mes-val" style="color:${m.proyeccion < 0 ? 'var(--red)' : 'var(--green)'}">${m.proyeccion < 0 ? 'Faltarían ' : 'Sobrarían '}${fmt(Math.abs(m.proyeccion))}</div>
         <details class="mas"><summary>Cómo lo calculo</summary><div class="mas-cuerpo"><p>${formula}</p></div></details>`}
  </div>
  <div class="stat-row">
    <div class="stat"><span class="lbl">Neto del mes</span><span class="val">${fmt(m.ingMes - m.gasMes)}</span></div>
    <div class="stat"><span class="lbl">Por día</span><span class="val">${fmt(m.promedioDiario)}</span></div>
    <div class="stat"><span class="lbl">Sobres del mes</span><span class="val">${m.cobertura == null ? '—' : Math.round(m.cobertura * 100) + '%'}</span></div>
  </div>
  <p class="helper" style="margin:0 0 var(--s3)">${m.diasTrabajados} de ${m.diasTrabajados + m.diasQuedan} días de trabajo del mes</p>
  ${m.criticos.length ? `<div class="card mes-card">
    <span class="eyebrow">Vencimientos con faltante</span>
    ${m.criticos.map(c => `<div class="venc-fila">
      <span class="vf-txt">${escHtml(c.items.map(i => i.nombre).join(', '))}<small>${diaLabel(c.fecha)}${c.nivel === 'vencido' ? '' : ` · ${fmt(c.porDiaNecesario)}/día`}</small></span>
      <span class="vf-monto">${fmt(c.falta)}<small style="color:${color[c.nivel]}">${etiqueta[c.nivel]}</small></span></div>`).join('')}
  </div>` : ''}`;
}
const renderHomeHist = renderHome;
renderHome = function(){ renderHomeHist(); renderMetricas(); };

renderAll();

function anularDesdeEditar(){
  // Pasa de una hoja a la otra sin cerrar el historial del navegador (si no, el "atrás" cerraría la nueva).
  const id = editMovId;
  document.getElementById('sheet-editar-mov').classList.remove('open');
  if (openSheetsCount > 0) openSheetsCount--;
  if (id) eliminarMovimiento(id);
}

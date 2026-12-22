/* ---------- Gastos recurrentes ----------
 * No es un concepto nuevo: un gasto recurrente es un sobre mensual con algunos datos más.
 * - Se paga de una vez (internet, monotributo, alquiler): vencimiento, días de gracia
 *   (el servicio sigue andando unos días después de vencer) y monto aproximado que se
 *   confirma al pagar.
 * - Se va gastando (nafta, insumos): tope por mes, categoría que lo usa y cada cuántos días
 *   se gasta. Los gastos de esa categoría salen del sobre; a fin de mes se renueva solo y lo
 *   que sobró queda para el mes siguiente.
 * - Sugerencias: categorías que se repiten (3+ gastos en 60 días) sin sobre → "Armar sobre".
 * - Avisos arriba del inicio (y en el celular, si los activás) de lo vencido o por vencer.
 * Se carga después de historial.js.
 */
const REC_CAMPOS = ['consumo', 'catId', 'cadaDias', 'graciaDias', 'estimado'];

/* ---------- Formulario de sobre ---------- */
function actualizarUsoSobre(){
  const consumo = document.getElementById('sb-uso').value === 'consumo';
  document.getElementById('sb-consumo-box').style.display = consumo ? '' : 'none';
  document.getElementById('sb-pago-box').style.display = consumo ? 'none' : '';
  if (consumo) document.getElementById('sb-recurrencia').value = 'mensual'; // se renueva cada mes
}
document.getElementById('sb-tipo')?.addEventListener('change', e => {
  if (editingSobreId) return;
  // Un gasto fijo se repite cada mes; una meta o el respaldo se juntan una vez.
  if (e.target.value === 'fijo') document.getElementById('sb-recurrencia').value = 'mensual';
  if (e.target.value === 'meta' || e.target.value === 'respaldo') document.getElementById('sb-recurrencia').value = 'unico';
  document.getElementById('sb-uso').value = e.target.value === 'operacion' ? 'consumo' : 'pago';
  actualizarUsoSobre();
});
const fillSheetExtrasRec = fillSheetExtras;
fillSheetExtras = function(id){
  fillSheetExtrasRec(id);
  if (id !== 'sheet-sobre') return;
  const s = editingSobreId && state.sobres.find(x => x.id === editingSobreId);
  document.getElementById('sb-cat').innerHTML = '<option value="">Ninguna</option>' +
    state.categorias.map(c => `<option value="${c.id}">${escHtml(c.icon || '')} ${escHtml(c.nombre)}</option>`).join('');
  document.getElementById('sb-uso').value = s ? (s.consumo ? 'consumo' : 'pago') : (document.getElementById('sb-tipo').value === 'operacion' ? 'consumo' : 'pago');
  document.getElementById('sb-cat').value = (s && s.catId) || '';
  document.getElementById('sb-cada-dias').value = (s && s.cadaDias) || '';
  document.getElementById('sb-gracia').value = (s && s.graciaDias) || '';
  document.getElementById('sb-estimado').checked = !!(s && s.estimado);
  actualizarUsoSobre();
};
function abrirGastoRecurrente(){
  editingSobreId = null;
  switchSheet('sheet-add-menu', 'sheet-sobre');
  document.getElementById('sb-titulo').textContent = 'Gasto recurrente';
  document.getElementById('sb-tipo').value = 'fijo';
  document.getElementById('sb-recurrencia').value = 'mensual';
  document.getElementById('sb-uso').value = 'pago';
  actualizarHintTipo(); actualizarUsoSobre();
}
const guardarSobreRec = guardarSobre;
guardarSobre = function(){
  const editando = editingSobreId;
  const consumo = document.getElementById('sb-uso').value === 'consumo';
  const datos = consumo
    ? { consumo: true, catId: document.getElementById('sb-cat').value || null,
        cadaDias: parseInt(document.getElementById('sb-cada-dias').value, 10) || null, graciaDias: null, estimado: false }
    : { consumo: false, catId: null, cadaDias: null,
        graciaDias: parseInt(document.getElementById('sb-gracia').value, 10) || null, estimado: document.getElementById('sb-estimado').checked };
  const antes = new Set(state.sobres.map(s => s.id));
  guardarSobreRec();
  const s = editando ? state.sobres.find(x => x.id === editando) : state.sobres.find(x => !antes.has(x.id));
  if (!s) return;
  if (datos.catId){
    const otro = state.sobres.find(x => x.id !== s.id && x.estado === 'activo' && x.consumo && x.catId === datos.catId);
    if (otro) otro.catId = null; // una categoría sale de un solo sobre
  }
  Object.assign(s, datos);
  if (consumo && s.usadoCiclo === undefined) s.usadoCiclo = 0;
  save(); renderAll();
};
// Al pagar un sobre mensual se crea el del mes siguiente: que herede estos datos.
function copiarDatosRecurrentes(){
  for (const m of state.movimientos){
    if (m.tipo !== 'pago_sobre' || !m.renovadoId) continue;
    const o = state.sobres.find(x => x.id === m.sobreId), r = state.sobres.find(x => x.id === m.renovadoId);
    if (!o || !r) continue;
    for (const k of REC_CAMPOS) if (r[k] === undefined && o[k] !== undefined) r[k] = o[k];
  }
}

/* ---------- Sobres que se van gastando ---------- */
// Lo gastado en el mes cuenta como cubierto: no hay que volver a guardarlo.
const sobreCalcRec = sobreCalc;
sobreCalc = function(s){
  if (!esConsumo(s) || !s.usadoCiclo) return sobreCalcRec(s);
  const c = sobreCalcRec({ ...s, guardado: s.guardado + s.usadoCiclo });
  c.usado = s.usadoCiclo;
  return c;
};
// Pasada la fecha, el sobre arranca otro mes: lo que sobró queda guardado.
function renovarConsumos(){
  const hoy = todayStr();
  let cambio = false;
  for (const s of state.sobres){
    if (s.estado !== 'activo' || !esConsumo(s) || s.recurrencia !== 'mensual' || !s.fechaObjetivo) continue;
    while (s.fechaObjetivo < hoy){
      const dia = s.diaMes || Number(s.fechaObjetivo.slice(8, 10));
      s.ciclos = [...(s.ciclos || []), { hasta: s.fechaObjetivo, tope: s.monto, usado: s.usadoCiclo || 0 }].slice(-12);
      s.inicioCiclo = addDaysStr(s.fechaObjetivo, 1);
      s.fechaObjetivo = addMonthsClamped(s.fechaObjetivo, 1, dia);
      s.diaMes = dia;
      s.usadoCiclo = 0;
      cambio = true;
    }
  }
  return cambio;
}
function gastosDelCiclo(s){
  return state.movimientos.filter(m => m.tipo === 'gasto' && m.sobreId === s.id && m.cicloSobre === s.fechaObjetivo)
    .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
}
function registrarGastoDeSobre(sobreId){
  const s = state.sobres.find(x => x.id === sobreId);
  if (!s) return;
  fuentePreferida = s.id;
  if (s.catId && state.categorias.some(c => c.id === s.catId)) abrirCategoriaKeypad('gasto', s.catId);
  else abrirCategoriaKeypad('gasto', null);
}

/* ---------- Vencimientos y días de gracia ---------- */
function vencimiento(s){
  if (!s || s.estado !== 'activo' || esConsumo(s) || !s.fechaObjetivo) return null;
  const hoy = todayStr();
  const dias = diffDays(hoy, s.fechaObjetivo);       // negativo = vencido
  const v = { dias, vencido: dias < 0, gracia: s.graciaDias || 0 };
  if (v.vencido && v.gracia){
    v.corte = addDaysStr(s.fechaObjetivo, v.gracia);
    v.diasParaCorte = diffDays(hoy, v.corte);
    v.enGracia = v.diasParaCorte >= 0;
  }
  return v;
}
function textoVencimiento(s, v){
  const pl = n => `${n} día${n === 1 ? '' : 's'}`;
  if (!v.vencido) return v.dias === 0 ? 'vence hoy' : v.dias === 1 ? 'vence mañana' : `vence en ${pl(v.dias)} (${fechaCorta(s.fechaObjetivo)})`;
  const base = `venció el ${fechaCorta(s.fechaObjetivo)}`;
  if (v.enGracia) return `${base} · ${v.diasParaCorte === 0 ? 'hoy es el último día antes del corte' : `sigue andando hasta el ${fechaCorta(v.corte)} (${pl(v.diasParaCorte)})`}`;
  if (v.gracia) return `${base} · pasó la gracia el ${fechaCorta(v.corte)}: puede estar cortado`;
  return `${base} (hace ${pl(-v.dias)})`;
}
function colorVencimiento(v){ return v.vencido && !v.enGracia ? 'var(--red)' : (v.vencido || v.dias <= 1) ? 'var(--amber)' : 'var(--text-2)'; }

/* ---------- Pagar: confirmar el monto aproximado ---------- */
const pagarSobreRec = pagarSobre;
let montoRealOk = null; // el sobre al que ya se le confirmó el monto real
pagarSobre = function(sobreId){
  const s = state.sobres.find(x => x.id === sobreId);
  if (s && s.estimado && !s.deudaId && montoRealOk !== sobreId){
    pedir({ titulo: `¿Cuánto vino ${s.nombre}?`, texto: `Era aproximado: ${fmt(s.monto)}.`, ok: 'Pagar', campo: { label: 'Monto real', tipo: 'number', valor: String(s.monto) } }).then(txt => {
      if (txt === null) return;
      const real = Math.round(parseFloat(String(txt).replace(/\./g, '').replace(',', '.')) * 100) / 100;
      if (!real || real <= 0){ toast('Ingresá el monto real'); return; }
      s.monto = real; s.montoConfirmadoEn = todayStr();
      const sobra = centavos(s.guardado - real);
      const destino = cuentasIngreso()[0];
      if (sobra > 0 && destino){
        // Lo guardado de más vuelve a la plata libre antes de pagar.
        s.guardado = real;
        const reserva = state.cuentas.find(c => c.id === s.cuentaId);
        if (reserva) reserva.saldo = centavos(reserva.saldo - sobra);
        destino.saldo = centavos(destino.saldo + sobra);
        state.movimientos.push({ id: uid(), tipo: 'retiro_sobre', fecha: todayStr(), hora: horaAhora(), sobreId: s.id, sobreNombre: s.nombre,
          reservaCuentaId: s.cuentaId, destinoCuentaId: destino.id, destinoCuentaNombre: destino.nombre, monto: sobra,
          descripcion: 'Sobró: el monto real fue menor al aproximado' });
      }
      save();
      montoRealOk = sobreId;
      try { pagarSobre(sobreId); } finally { montoRealOk = null; }
    });
    return;
  }
  pagarSobreRec(sobreId);
};

/* ---------- Tarjetas ---------- */
const sobreCardHTMLRec = sobreCardHTML;
sobreCardHTML = function(s){
  let html = sobreCardHTMLRec(s);
  if (s.estado !== 'activo') return html;
  if (esConsumo(s)){
    const gastos = gastosDelCiclo(s);
    const usado = s.usadoCiclo || 0;
    const partes = [`Usaste ${fmt(usado)} de ${fmt(s.monto)} este mes`];
    if (gastos.length) partes.push(`${gastos.length} ${gastos.length === 1 ? 'vez' : 'veces'}`);
    if (s.cadaDias && gastos.length){
      const prox = addDaysStr(gastos[gastos.length - 1].fecha, s.cadaDias);
      partes.push(`próximo ≈ ${fechaCorta(prox)}`);
    }
    if (usado > s.monto) partes.push(`<span style="color:var(--red)">te pasaste ${fmt(usado - s.monto)}</span>`);
    const sub = `Se renueva el ${fechaCorta(s.fechaObjetivo)}${s.catId ? ' · ' + escHtml((state.categorias.find(c => c.id === s.catId) || {}).nombre || '') : ''}`;
    const c = sobreCalc(s);
    html = html.replace(/<div class="card-sub">[\s\S]*?<\/div>/, `<div class="card-sub">${sub}</div>`)
      .replace(/<div class="card-actions">[\s\S]*?<\/div>/, `<div class="consumo-row faltante-row">${partes.join(' · ')}</div>
       <div class="card-actions">
         ${botonRetirar(s)}
         ${c.faltante > 0 ? `<button onclick="abrirAportar('${s.id}')">${c.cubiertoHoy ? 'Aportar de más' : 'Aportar'}</button>` : ''}
         <button onclick="registrarGastoDeSobre('${s.id}')">Registrar gasto</button>
       </div>`);
    return html;
  }
  const v = vencimiento(s);
  const extras = [];
  if (s.estimado) extras.push('monto aproximado');
  if (v && (v.vencido || v.dias <= 3)) extras.unshift(`<span style="color:${colorVencimiento(v)}">${textoVencimiento(s, v)}</span>`);
  else if (s.graciaDias) extras.push(`${s.graciaDias} días de gracia`);
  if (extras.length) html = html.replace(/(<div class="card-sub">[\s\S]*?<\/div>)/, `$1<div class="card-sub">${extras.join(' · ')}</div>`);
  // Completo pero sin pagar después del vencimiento: que se note.
  if (v && v.vencido && !sobreCalc(s).vencido) html = html.replace('class="card sobre-card sobre-flap ', 'class="card sobre-card sobre-flap overdue ');
  return html;
};
const deudaCardHTMLRec = deudaCardHTML;
deudaCardHTML = function(d){
  const html = deudaCardHTMLRec(d);
  if (!d.compra) return html;
  const k = d.compra;
  const txt = ['Compra del ' + fechaCorta(k.fecha), k.catNombre, fmt(k.monto), k.nota].filter(Boolean).map(escHtml).join(' · ');
  return html.replace(/(<div class="card-sub">[\s\S]*?<\/div>)/, `$1<div class="card-sub">${txt}</div>`);
};

/* ---------- Historial ---------- */
// Un gasto enlazado se corrige anulándolo y cargándolo de nuevo (así el sobre queda bien).
const editableRec = editable;
editable = function(m){ return editableRec(m) && !m.sobreId && !m.retiroId; };
const movRowHTMLRec = movRowHTML;
movRowHTML = function(m){
  const html = movRowHTMLRec(m);
  let extra = '';
  if (m.tipo === 'gasto' && m.sobreNombre) extra = `del sobre ${escHtml(m.sobreNombre)}`;
  if (m.tipo === 'pago_sobre' && m.deudaId){
    const d = (state.deudas || []).find(x => x.id === m.deudaId);
    if (d) extra = `cuota de ${escHtml(d.nombre)}`;
  }
  return extra ? html.replace('<div class="l-sub">', `<div class="l-sub">${extra} · `) : html;
};

/* ---------- Avisos ---------- */
function avisosVencimiento(){
  return state.sobres.filter(s => s.estado === 'activo' && !esConsumo(s))
    .map(s => ({ s, v: vencimiento(s) }))
    .filter(x => x.v && x.v.dias <= 3)
    .sort((a, b) => a.v.dias - b.v.dias);
}
function renderAvisos(){
  const box = document.getElementById('home-avisos');
  if (!box) return;
  const lista = avisosVencimiento();
  const urgente = lista.some(x => x.v.vencido);
  // Punto en la pestaña Plan cuando algo ya venció
  const tabPlan = document.querySelector('.tab[data-screen="screen-plan"]');
  if (tabPlan){ tabPlan.classList.toggle('alerta', urgente); tabPlan.setAttribute('aria-label', urgente ? 'Plan, hay algo vencido' : 'Plan'); }
  if (!lista.length){ box.innerHTML = ''; return; }
  box.innerHTML = `<div class="card ${lista.some(x => x.v.vencido && !x.v.enGracia) ? 'overdue' : ''}" style="margin-bottom:10px">
    <div class="card-name" style="color:${urgente ? 'var(--red)' : 'var(--text)'}">${urgente ? 'Para pagar ya' : 'Vence pronto'}</div>
    ${lista.map(({ s, v }) => {
      const falta = Math.max(0, s.monto - Math.max(0, s.guardado));
      return `<div class="list-row aviso-row tocable" role="button" tabindex="0" onclick="irASobre('${s.id}')">
        <div><div class="l-name">${escHtml(s.icon || '')} ${escHtml(s.nombre)}</div>
        <div class="l-sub" style="color:${colorVencimiento(v)}">${textoVencimiento(s, v)}</div>
        <div class="l-sub">${s.estimado ? '≈ ' : ''}${fmt(s.monto)}${falta > 0 ? ` · en el sobre ${fmt(Math.max(0, s.guardado))}, faltan ${fmt(falta)}` : ' · ya está guardado'}</div></div>
        <div class="l-right"><span class="ir-chev" aria-hidden="true"></span></div>
      </div>`;
    }).join('')}
  </div>`;
}

const AVISO_KEY = 'sobres_aviso_dia';
function renderAvisosAjustes(){
  const btn = document.getElementById('avisos-btn'), txt = document.getElementById('avisos-estado');
  if (!btn) return;
  if (!('Notification' in window)){ btn.style.display = 'none'; txt.textContent = 'Este navegador no permite avisos: los ves en el inicio.'; return; }
  const p = Notification.permission;
  btn.style.display = p === 'default' ? '' : 'none';
  if (p === 'granted') txt.textContent = '✓ Activados: te aviso si algo vence hoy, mañana o ya venció.';
  if (p === 'denied') txt.textContent = 'Bloqueados: habilitalos en los permisos del navegador.';
}
function activarAvisos(){
  if (!('Notification' in window)) return toast('Este navegador no permite avisos');
  Notification.requestPermission().then(p => {
    renderAvisosAjustes();
    if (p === 'granted'){ localStorage.removeItem(AVISO_KEY); avisarSiHaceFalta(); toast('Avisos activados'); }
  });
}
function avisarSiHaceFalta(){
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const hoy = todayStr();
  if (localStorage.getItem(AVISO_KEY) === hoy) return;
  const urgentes = avisosVencimiento().filter(x => x.v.dias <= 1);
  if (!urgentes.length) return;
  localStorage.setItem(AVISO_KEY, hoy);
  const body = urgentes.map(({ s, v }) => `${s.nombre}: ${textoVencimiento(s, v)}`).join('\n');
  const opts = { body, icon: 'icon-192.png', badge: 'icon-192.png', tag: 'vencimientos' };
  if (navigator.serviceWorker && navigator.serviceWorker.controller)
    navigator.serviceWorker.ready.then(r => r.showNotification('Sobres · vencimientos', opts)).catch(() => {});
  else try { new Notification('Sobres · vencimientos', opts); } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') avisarSiHaceFalta(); });

/* ---------- Gastos que se repiten y todavía no tienen sobre ---------- */
function sugerenciasRecurrentes(){
  const hoy = todayStr(), desde = addDaysStr(hoy, -60);
  const out = [];
  for (const cat of state.categorias){
    if (sobreDeCategoria(cat.id)) continue;
    const gs = state.movimientos.filter(m => m.tipo === 'gasto' && m.catId === cat.id && m.fecha >= desde).sort((a, b) => a.fecha.localeCompare(b.fecha));
    if (gs.length < 3) continue;
    const intervalos = gs.slice(1).map((g, i) => diffDays(gs[i].fecha, g.fecha)).filter(d => d > 0);
    const cada = Math.round(mediana(intervalos)) || null;
    const porVez = Math.round(mediana(gs.map(g => g.monto)) / 500) * 500;
    const veces = cada ? Math.max(1, Math.ceil(30 / cada)) : gs.length / 2;
    const porMes = Math.round(porVez * veces / 1000) * 1000;
    out.push({ cat, n: gs.length, cada, porVez, porMes });
  }
  return out.sort((a, b) => b.porMes - a.porMes).slice(0, 3);
}
function crearSobreSugerido(catId){
  const sug = sugerenciasRecurrentes().find(x => x.cat.id === catId);
  if (!sug) return;
  editingSobreId = null;
  openSheet('sheet-sobre');
  document.getElementById('sb-titulo').textContent = 'Gasto recurrente';
  document.getElementById('sb-nombre').value = sug.cat.nombre;
  iconSelState['sb-icon-sel'] = sug.cat.icon || '📦'; iconElegido['sb-icon-sel'] = true; buildIconPicker('sb-icons', 'sb-icon-sel');
  document.getElementById('sb-tipo').value = 'operacion'; actualizarHintTipo();
  document.getElementById('sb-monto').value = sug.porMes;
  document.getElementById('sb-fecha-objetivo').value = addDaysStr(addMonthsStr(monthKey(todayStr()) + '-01', 1), -1);
  document.getElementById('sb-uso').value = 'consumo'; actualizarUsoSobre();
  document.getElementById('sb-cat').value = sug.cat.id;
  if (sug.cada) document.getElementById('sb-cada-dias').value = sug.cada;
}

function mediana(xs){
  if (!xs.length) return 0;
  const a = [...xs].sort((x, y) => x - y), k = Math.floor(a.length / 2);
  return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2;
}
const renderMetricasRec = renderMetricas;
renderMetricas = function(){
  renderMetricasRec();
  const box = document.getElementById('home-metricas');
  const sugs = sugerenciasRecurrentes();
  if (!box || !sugs.length) return;
  box.insertAdjacentHTML('afterbegin', `<div class="summary-card" style="margin-bottom:10px">
      <div class="lbl">Gastos que se repiten</div>
      ${sugs.map(s => `<div class="list-row" style="padding:8px 0">
        <div><div class="l-name">${escHtml(s.cat.icon || '')} ${escHtml(s.cat.nombre)}</div>
        <div class="l-sub">${s.n} veces en 60 días · ≈ ${fmt(s.porVez)}${s.cada ? ` cada ${s.cada} días` : ''} · ≈ ${fmt(s.porMes)} por mes</div></div>
        <div class="l-right"><button style="padding:6px 12px; font-size:0.8125rem" onclick="crearSobreSugerido('${s.cat.id}')">Armar sobre</button></div>
      </div>`).join('')}
    </div>`);
};

const renderAllRec = renderAll;
renderAll = function(){
  if (renovarConsumos()) save();
  renderAllRec();
  renderAvisos();
  renderAvisosAjustes();
};
renderAll();
setTimeout(avisarSiHaceFalta, 1500);

/* Un aviso lleva a su sobre (o a su deuda, si es una cuota) en Plan: ahí se aporta o se paga. */
function irASobre(sobreId){
  const s = state.sobres.find(x => x.id === sobreId);
  if (!s) return;
  Promise.resolve(showScreen('screen-plan')).then(() => {
    const el = document.querySelector(s.deudaId ? `[data-deuda="${s.deudaId}"]` : `[data-sobre="${sobreId}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    el.classList.remove('resaltar'); void el.offsetWidth; el.classList.add('resaltar');
  });
}

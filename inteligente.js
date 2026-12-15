/* ---------- Plan inteligente con tus datos ----------
 * Usa los cobros de Cortly (también los históricos, que no tocan saldos) para saber cuánto
 * entra un día típico según el día de la semana, y con eso:
 * - en el panel del día: si lo que hay que guardar hoy es razonable para un día así;
 * - "Plan del mes": cuánto se espera que entre hasta fin de mes, cuánto ya está comprometido
 *   (sobres y cuotas) y cómo repartir un día típico de trabajo;
 * - sugerencias de gastos que se repiten y todavía no tienen sobre.
 * Si no hay sesión, usa los ingresos cargados en la app. Se carga después de cortly-hist.js.
 */
const HIST_KEY = 'sobres_ingresos_hist_v1';
const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const VENTANA_DIAS = 180;

function cacheHist(){ try { return JSON.parse(localStorage.getItem(HIST_KEY)) || null; } catch (e) { return null; } }
let histLeyendo = false, histFalloEn = 0;
async function actualizarHistIngresos(){
  if (histLeyendo || Date.now() - histFalloEn < 600000 || typeof cloudUser === 'undefined' || !cloudUser || !sb) return;
  const c = cacheHist();
  if (c && c.userId === cloudUser.id && c.leido === todayStr()) return;
  const desde = addDaysStr(todayStr(), -VENTANA_DIAS);
  histLeyendo = true;
  let res;
  try { res = await sb.from('cortly_ingresos_dia').select('fecha, total').gte('fecha', desde).order('fecha'); }
  finally { histLeyendo = false; }
  const { data, error } = res || {};
  if (error || !data){ histFalloEn = Date.now(); return; }
  localStorage.setItem(HIST_KEY, JSON.stringify({ userId: cloudUser.id, leido: todayStr(),
    dias: data.map(d => [d.fecha, Number(d.total)]) }));
  renderAll();
}

// Ingreso por día trabajado: Cortly (histórico + nuevo) si hay, si no lo cargado en la app.
function ingresosPorDia(){
  const hoy = todayStr(), desde = addDaysStr(hoy, -VENTANA_DIAS);
  const c = cacheHist();
  const porDia = {};
  if (c && c.dias && c.dias.length) c.dias.forEach(([f, t]) => { if (f >= desde && f < hoy) porDia[f] = t; });
  else state.movimientos.filter(m => m.tipo === 'ingreso' && m.fecha >= desde && m.fecha < hoy)
    .forEach(m => { porDia[m.fecha] = (porDia[m.fecha] || 0) + m.monto; });
  return { porDia, fuente: c && c.dias && c.dias.length ? 'Cortly' : 'la app' };
}
function mediana(xs){
  if (!xs.length) return 0;
  const a = [...xs].sort((x, y) => x - y), k = Math.floor(a.length / 2);
  return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2;
}
// Lo típico de cada día de la semana (mediana: no se infla por un sábado excepcional).
function diaTipico(){
  const { porDia, fuente } = ingresosPorDia();
  const fechas = Object.keys(porDia).filter(f => porDia[f] > 0);
  const porDow = Array.from({ length: 7 }, () => []);
  fechas.forEach(f => porDow[new Date(f + 'T00:00:00').getDay()].push(porDia[f]));
  const general = mediana(fechas.map(f => porDia[f]));
  const tipico = porDow.map(xs => xs.length >= 4 ? mediana(xs) : general);
  return { tipico, general, dias: fechas.length, desde: fechas.sort()[0], fuente };
}
function esperadoEntre(desde, hasta, t){
  return incomeDaysList(desde, hasta).reduce((a, f) => a + t.tipico[new Date(f + 'T00:00:00').getDay()], 0);
}

/* ---------- Panel del día ---------- */
function renderDiaTipico(){
  const el = document.getElementById('home-hoy-tipico');
  if (!el) return;
  const t = diaTipico();
  if (t.dias < 8 || !isIncomeDayToday()){ el.textContent = ''; return; }
  const dow = new Date().getDay();
  const tip = Math.round(t.tipico[dow]);
  const guardar = pendienteGuardarHoy() + state.sobres.filter(s => s.estado === 'activo').reduce((a, s) => a + aportadoHoy(s.id), 0);
  const pct = tip ? Math.round(guardar / tip * 100) : 0;
  el.textContent = `Un ${DIAS_SEMANA[dow]} típico entran ${fmt(tip)}` + (guardar > 0 ? `: guardar hoy es el ${pct}%${pct > 60 ? ', más de lo habitual' : ''}.` : '.');
}

/* ---------- Plan del mes ---------- */
function planDelMes(){
  const t = diaTipico();
  const hoy = todayStr(), mk = monthKey(hoy);
  const finMes = addDaysStr(addMonthsStr(mk + '-01', 1), -1);
  const yaEntroHoy = state.movimientos.some(m => m.tipo === 'ingreso' && m.fecha === hoy);
  const esperado = esperadoEntre(yaEntroHoy ? addDaysStr(hoy, 1) : hoy, finMes, t);
  const diasQuedan = countIncomeDays(yaEntroHoy ? addDaysStr(hoy, 1) : hoy, finMes);
  const activos = state.sobres.filter(s => s.estado === 'activo');
  const falta = s => Math.max(0, sobreCalc(s).faltante);
  const faltaMes = activos.filter(s => s.fechaObjetivo && s.fechaObjetivo <= finMes).reduce((a, s) => a + falta(s), 0);
  // Lo que vence después pero ya hay que ir juntando: el mínimo de cada día hasta fin de mes.
  const ritmoDespues = activos.filter(s => s.fechaObjetivo && s.fechaObjetivo > finMes).reduce((a, s) => {
    const dias = countIncomeDays(hoy, s.fechaObjetivo);
    return a + (dias ? falta(s) / dias * diasQuedan : 0);
  }, 0);
  const deficits = (state.deficits || []).filter(d => d.estado === 'pendiente').reduce((a, d) => a + d.monto, 0);
  const comprometido = faltaMes + ritmoDespues + deficits;
  // Gastos del día a día (los que no salen de un sobre): ritmo de las últimas 4 semanas cargadas.
  const desde = addDaysStr(hoy, -28);
  const primer = state.movimientos.reduce((a, m) => (m.fecha && (!a || m.fecha < a)) ? m.fecha : a, null) || hoy;
  const diasObs = Math.max(7, diffDays([desde, primer].sort()[1], hoy));
  const gastosObs = state.movimientos.filter(m => m.tipo === 'gasto' && !m.sobreId && m.fecha >= desde && m.fecha < hoy).reduce((a, m) => a + m.monto, 0);
  const gastoDiaADia = gastosObs ? gastosObs / diasObs * (diffDays(hoy, finMes) + 1) : 0;
  const libreEsperado = esperado - comprometido - gastoDiaADia;
  const porDia = diasQuedan ? comprometido / diasQuedan : 0;
  const diaProm = diasQuedan ? esperado / diasQuedan : t.general;
  return { t, gastoDiaADia, esperado, diasQuedan, faltaMes, ritmoDespues, deficits, comprometido, libreEsperado, porDia, diaProm };
}

/* ---------- Gastos que se repiten sin sobre ---------- */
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

const renderMetricasIntel = renderMetricas;
renderMetricas = function(){
  renderMetricasIntel();
  actualizarHistIngresos(); // una vez por día, cuando hay sesión
  const box = document.getElementById('home-metricas');
  if (!box) return;
  const p = planDelMes();
  const sugs = sugerenciasRecurrentes();
  let html = '';
  if (p.t.dias >= 8 && p.diasQuedan > 0){
    const libreDia = p.diaProm - p.porDia;
    const ahorro = Math.max(0, Math.round(libreDia * 0.2 / 100) * 100);
    const pct = p.diaProm ? Math.round(p.porDia / p.diaProm * 100) : 0;
    html += `<div class="summary-card" style="margin-bottom:10px">
      <div class="lbl">Plan hasta fin de mes</div>
      <div class="val" style="color:${p.libreEsperado < 0 ? 'var(--red)' : 'var(--text)'}">${p.libreEsperado < 0 ? 'No alcanza por ' : 'Quedarían libres '}${fmt(Math.abs(Math.round(p.libreEsperado)))}</div>
      <div class="lbl" style="margin-top:4px">Se espera que entren ${fmt(Math.round(p.esperado))} en ${p.diasQuedan} días de trabajo y hay ${fmt(Math.round(p.comprometido))} comprometidos en sobres y cuotas${p.deficits ? ' (con déficit pendiente)' : ''}${p.gastoDiaADia ? `, y unos ${fmt(Math.round(p.gastoDiaADia))} de gastos del día a día al ritmo de lo que cargaste` : '. Todavía no hay gastos del día a día cargados, así que no están descontados'}.</div>
      <div class="progress-row" style="margin-top:8px"><span>De un día típico (${fmt(Math.round(p.diaProm))})</span><span>${pct}% comprometido</span></div>
      <div class="lbl">${libreDia > 0
        ? `Guardá ${fmt(Math.ceil(p.porDia))} para sobres y cuotas; de los ${fmt(Math.round(libreDia))} que quedan, sugerencia: ${fmt(ahorro)} al respaldo o una meta y el resto para el día a día.`
        : `Un día típico no cubre lo comprometido: conviene mover fechas, bajar montos o usar el respaldo.`}</div>
      <div class="lbl" style="margin-top:4px; color:var(--text-3)">Basado en ${p.t.dias} días con cobros en ${p.t.fuente} desde ${fechaCorta(p.t.desde)} (lo típico de cada día de la semana).</div>
    </div>`;
  }
  if (sugs.length){
    html += `<div class="summary-card" style="margin-bottom:10px">
      <div class="lbl">Gastos que se repiten</div>
      ${sugs.map(s => `<div class="list-row" style="padding:8px 0">
        <div><div class="l-name">${escHtml(s.cat.icon || '')} ${escHtml(s.cat.nombre)}</div>
        <div class="l-sub">${s.n} veces en 60 días · ≈ ${fmt(s.porVez)}${s.cada ? ` cada ${s.cada} días` : ''} · ≈ ${fmt(s.porMes)} por mes</div></div>
        <div class="l-right"><button style="padding:6px 12px; font-size:13px" onclick="crearSobreSugerido('${s.cat.id}')">Armar sobre</button></div>
      </div>`).join('')}
    </div>`;
  }
  box.insertAdjacentHTML('afterbegin', html);
};
const renderDeudasIntel = renderDeudas;
renderDeudas = function(){ renderDeudasIntel(); renderDiaTipico(); };

renderAll();

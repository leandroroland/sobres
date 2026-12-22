/* ---------- Reparto inteligente del ingreso del día ----------
 * 1. Pronóstico: cuánto se espera cobrar cada día de la semana, aprendido del historial
 *    (cobros de Cortly, incluidos los históricos, o los ingresos cargados en la app).
 *    Pesa más lo reciente y la chance de no tener cortes ese día.
 * 2. Cascada: lo que entró hoy se reparte en orden de prioridad, no por porcentajes fijos:
 *    vivir hoy → vencimientos (fijos y cuotas, por fecha) → reservas de operación →
 *    colchón con lo que entró de más → adelantar vencimientos → metas → libre.
 *    Lo que pide cada sobre se reparte según cuánto se espera cobrar cada día que queda
 *    (un sábado aporta más que un martes), no parejo.
 * 3. Repartir: un toque hace los aportes normales (movimientos 'aporte'), auditables en el historial.
 * Solo lee la base: el perfil se guarda en este dispositivo (localStorage) y se recalcula una vez por día.
 * Se carga después de los demás módulos de funciones y antes de ui.js.
 */
const REPARTO_PERFIL_KEY = 'sobres_perfil_ingresos';
let REPARTO_SEMANAS = 12;          // ventana del pronóstico
let REPARTO_VIDA_MEDIA = 8;          // semanas: lo de hace 8 semanas pesa la mitad que lo de esta
let REPARTO_TOPE_PRECIO = 1;         // ajuste por suba de precios: apagado, contra el historial real sobreestimaba
let repartoPerfil = null;
let repartoCargando = false;
try { repartoPerfil = JSON.parse(localStorage.getItem(REPARTO_PERFIL_KEY) || 'null'); } catch { repartoPerfil = null; }

/* ---------- Pronóstico ---------- */
function repartoConfig(){ return state.reparto || (state.reparto = { vivirDiario: 0 }); }

// dias: [{ fecha:'YYYY-MM-DD', total, cortes }] — un registro por día con cobros.
function tramoDelMes(fecha){ const d = Number(fecha.slice(8, 10)); return d <= 10 ? 0 : d <= 20 ? 1 : 2; }
function calcularPerfilIngresos(dias, hoyStr){
  const hoy = hoyStr || todayStr();
  const desde = addDaysStr(hoy, -7 * REPARTO_SEMANAS);
  const ventana = dias.filter(d => d.fecha >= desde && d.fecha < hoy && d.total > 0);
  const porFecha = new Map(ventana.map(d => [d.fecha, d]));
  const dows = Array.from({ length: 7 }, () => ({ sumaPeso: 0, sumaMonto: 0, trabajados: 0, posibles: 0, montos: [] }));
  // Cada fecha de la ventana cuenta como posible, salvo los días sin ingreso marcados a propósito
  // (vacaciones, feriados): así un domingo que trabajás de vez en cuando pesa poco.
  for (let f = desde; f < hoy; f = addDaysStr(f, 1)){
    const dow = new Date(f + 'T00:00:00').getDay();
    const d = porFecha.get(f);
    if (!d && (state.diasSinIngreso || []).includes(f)) continue;
    const peso = Math.pow(0.5, diffDays(f, hoy) / (7 * REPARTO_VIDA_MEDIA));
    const b = dows[dow];
    b.posibles += peso;
    if (d){ b.trabajados += peso; b.sumaPeso += peso; b.sumaMonto += peso * d.total; b.montos.push(d.total); }
  }
  const todos = ventana.map(d => d.total).sort((a, b) => a - b);
  const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  const promGeneral = todos.length ? todos.reduce((a, b) => a + b, 0) / todos.length : 0;
  // Suba de precios: ticket de las últimas 2 semanas contra el de toda la ventana (entre 1 y 1,25).
  const ticket = arr => { const c = arr.reduce((a, d) => a + (d.cortes || 1), 0); return c ? arr.reduce((a, d) => a + d.total, 0) / c : 0; };
  const recientes = ventana.filter(d => d.fecha >= addDaysStr(hoy, -14));
  const tVentana = ticket(ventana), tReciente = ticket(recientes);
  const factorPrecio = (recientes.length >= 3 && tVentana > 0) ? Math.min(REPARTO_TOPE_PRECIO, Math.max(1, tReciente / tVentana)) : 1;
  const porDia = dows.map((b, dow) => {
    const promedio = b.sumaPeso ? b.sumaMonto / b.sumaPeso : promGeneral;
    const probTrabajo = b.posibles ? b.trabajados / b.posibles : (state.diasIngreso.includes(dow) ? 0.8 : 0);
    const diaFlojo = b.montos.length >= 5 ? pct(b.montos, 0.2) : pct(todos, 0.2);
    return {
      dow, muestras: b.montos.length,
      promedio: Math.round(promedio * factorPrecio),               // si trabajás ese día
      esperado: Math.round(promedio * probTrabajo * factorPrecio), // contando la chance de no tener cortes
      diaFlojo: Math.round(diaFlojo * factorPrecio),
      probTrabajo,
    };
  });
  // Tendencia: promedio de los últimos 3 meses completos contra los 3 anteriores.
  const meses = {};
  for (const d of dias) if (d.fecha < hoy.slice(0, 7) + '-01') meses[d.fecha.slice(0, 7)] = (meses[d.fecha.slice(0, 7)] || 0) + d.total;
  const lista = Object.keys(meses).sort().map(k => meses[k]);
  let crecimientoMensual = null;
  if (lista.length >= 6){
    const ult = lista.slice(-3).reduce((a, b) => a + b, 0) / 3, ant = lista.slice(-6, -3).reduce((a, b) => a + b, 0) / 3;
    if (ant > 0) crecimientoMensual = Math.pow(ult / ant, 1 / 3) - 1;
  }
  // Quincena: por día del calendario, cuánto entra del 1 al 10, del 11 al 20 y del 21 a fin de mes
  // (en tu historial, a principio de mes la gente cobra y entra bastante más). Últimos 6 meses completos.
  const finVentanaMes = hoy.slice(0, 7) + '-01', inicioMes = addDaysStr(finVentanaMes, -183);
  const porFechaTodo = new Map(dias.map(d => [d.fecha, d.total]));
  const tramos = [0, 0, 0], diasTramo = [0, 0, 0];
  for (let f = inicioMes; f < finVentanaMes; f = addDaysStr(f, 1)){
    const t = tramoDelMes(f); tramos[t] += porFechaTodo.get(f) || 0; diasTramo[t]++;
  }
  const promTramo = tramos.map((t, i) => diasTramo[i] ? t / diasTramo[i] : 0);
  const promTodo = tramos.reduce((a, b) => a + b, 0) / Math.max(1, diasTramo.reduce((a, b) => a + b, 0));
  const usarTramos = dias.some(d => d.fecha < addDaysStr(finVentanaMes, -90)) && promTodo > 0;
  const factorTramo = usarTramos ? promTramo.map(x => Math.min(1.4, Math.max(0.6, x / promTodo))) : [1, 1, 1];
  return { calculadoEl: hoy, diasUsados: ventana.length, factorPrecio, crecimientoMensual, porDia, factorTramo,
    mesPromedio: lista.length ? Math.round(lista.slice(-6).reduce((a, b) => a + b, 0) / Math.min(6, lista.length)) : null };
}

// Qué tan bien le pega: pronóstico armado hace 4 semanas contra lo que entró de verdad en esas 4 semanas.
function evaluarPronostico(dias, hoy){
  const desde = addDaysStr(hoy, -28);
  if (!dias.some(d => d.fecha < addDaysStr(desde, -28))) return { precision: null };
  const viejo = calcularPerfilIngresos(dias, desde);
  let pred = 0, real = 0;
  for (let f = desde; f < hoy; f = addDaysStr(f, 1)){
    pred += esperadoConPerfil(viejo, f);
  }
  for (const d of dias) if (d.fecha >= desde && d.fecha < hoy) real += d.total;
  return { precision: { pred: Math.round(pred), real: Math.round(real), error: real ? Math.abs(pred - real) / real : null } };
}

// Proyección del mes: lo que ya entró + lo que se espera los días de trabajo que quedan.
function proyeccionMes(){
  if (!repartoPerfil || !repartoPerfil.diasUsados) return null;
  const hoy = todayStr();
  const fin = addDaysStr(addMonthsClamped(hoy.slice(0, 7) + '-01', 1, 1), -1);
  const ingresoHoy = ingresoDeHoy(hoy);
  let resto = 0;
  for (let f = addDaysStr(hoy, ingresoHoy > 0 ? 1 : 0); f <= fin; f = addDaysStr(f, 1)){
    if (!(state.diasSinIngreso || []).includes(f)) resto += esperadoConPerfil(repartoPerfil, f);
  }
  const yaEntro = (repartoPerfil.mesHastaAyer || 0) + ingresoHoy;
  return { yaEntro, resto: Math.round(resto), total: Math.round(yaEntro + resto) };
}

/* ---------- Piso para vivir: tu estimado de partida + lo que gastás de verdad ----------
 * Arranca del número que pongas (ej. lo que sacaste de tus resúmenes) y se va corriendo hacia tus gastos
 * reales del día a día: últimas 4 semanas, sin los que salen de un sobre o de una deuda, por día de trabajo.
 * Con 1 semana de gastos lo real pesa 25%; con 4 semanas, 100%. Sin estimado, aprende solo desde la semana 1.
 */
function vivirSugerido(){
  const hoy = todayStr(), desde = addDaysStr(hoy, -28);
  const gastos = state.movimientos.filter(m => m.tipo === 'gasto' && !m.anulado && !m.sobreId && !m.deudaId && m.fecha < hoy);
  if (!gastos.length) return null;
  const primero = gastos.reduce((a, m) => m.fecha < a ? m.fecha : a, hoy);
  const inicio = primero > desde ? primero : desde;
  const diasCon = diffDays(inicio, hoy);
  if (diasCon < 7) return null;
  const total = gastos.filter(m => m.fecha >= inicio).reduce((a, m) => a + m.monto, 0);
  const dias = incomeDaysList(inicio, addDaysStr(hoy, -1)).length;
  return dias ? { monto: total / dias, peso: Math.min(1, diasCon / 28) } : null;
}
function vivirDelDia(){
  const base = repartoConfig().vivirDiario || 0;
  const real = vivirSugerido();
  const red = n => Math.round(n / 500) * 500;
  if (!real) return { monto: base, base, peso: 0, fuente: base ? 'estimado' : 'nada' };
  if (!base) return { monto: red(real.monto), base, peso: 1, real: red(real.monto), fuente: 'aprendido' };
  return { monto: red(base * (1 - real.peso) + real.monto * real.peso), base, peso: real.peso, real: red(real.monto), fuente: 'mezcla' };
}

function diasDesdeMovimientos(){
  const m = new Map();
  for (const x of state.movimientos){
    if (x.tipo !== 'ingreso' || x.anulado) continue;
    const d = m.get(x.fecha) || { fecha: x.fecha, total: 0, cortes: 0 };
    d.total += x.monto; d.cortes += 1; m.set(x.fecha, d);
  }
  return [...m.values()];
}

async function cargarPerfilIngresos(forzar){
  const hoy = todayStr();
  if (!repartoPerfil){
    try { repartoPerfil = JSON.parse(localStorage.getItem(REPARTO_PERFIL_KEY) || 'null'); } catch { repartoPerfil = null; }
  }
  if (!forzar && repartoPerfil && repartoPerfil.calculadoEl === hoy && repartoPerfil.fuente === (typeof cloudUser !== 'undefined' && cloudUser ? 'cortly' : 'local')) return repartoPerfil;
  let dias = null, fuente = 'local';
  if (typeof cloudUser !== 'undefined' && cloudUser && typeof sb !== 'undefined' && sb && !repartoCargando){
    repartoCargando = true;
    try {
      const { data, error } = await sb.from('cortly_ingresos_dia').select('fecha, cortes, total')
        .gte('fecha', addDaysStr(hoy, -400)).order('fecha', { ascending: true }).limit(5000);
      if (!error && data && data.length){ dias = data.map(d => ({ fecha: d.fecha, total: Number(d.total), cortes: Number(d.cortes) })); fuente = 'cortly'; }
    } catch { /* sin conexión: uso lo local */ }
    repartoCargando = false;
  }
  if (!dias) dias = diasDesdeMovimientos();
  repartoPerfil = { ...calcularPerfilIngresos(dias, hoy), fuente, ...evaluarPronostico(dias, hoy) };
  repartoPerfil.mesHastaAyer = dias.filter(d => d.fecha >= hoy.slice(0, 7) + '-01' && d.fecha < hoy).reduce((a, d) => a + d.total, 0);
  try { localStorage.setItem(REPARTO_PERFIL_KEY, JSON.stringify(repartoPerfil)); } catch {}
  return repartoPerfil;
}

// Lo que se espera cobrar una fecha: día de la semana × parte del mes. Se puede pasar otro perfil (para probarlo hacia atrás).
function esperadoConPerfil(perfil, fecha){
  const p = perfil && perfil.porDia[new Date(fecha + 'T00:00:00').getDay()];
  if (!p) return 0;
  const ft = perfil.factorTramo ? perfil.factorTramo[tramoDelMes(fecha)] : 1;
  return Math.round(p.esperado * ft);
}
function esperadoEnFecha(fecha){
  const e = esperadoConPerfil(repartoPerfil, fecha);
  if (e > 0) return e;
  // Día de trabajo sin historial (ej. uno nuevo): pesa como el promedio de los días que sí tienen.
  const con = repartoPerfil ? repartoPerfil.porDia.filter(p => p.esperado > 0) : [];
  return con.length ? con.reduce((a, p) => a + p.esperado, 0) / con.length : 1;
}

/* ---------- Mínimo de hoy pesado por día de la semana ----------
 * Reemplaza el mínimo parejo: lo que falta × (lo que se espera cobrar hoy / lo que se espera en los
 * días de trabajo que quedan). Así un sábado pide más y un martes menos, y el total igual cierra a tiempo.
 * Se aplica a las tarjetas, a "Guardar hoy" y al reparto. Sin historial queda el cálculo parejo.
 */
function parteDeHoy(hoy, hasta){
  const dias = incomeDaysList(hoy, hasta);
  if (!dias.includes(hoy)) return null;
  const total = dias.reduce((a, f) => a + esperadoEnFecha(f), 0);
  return { parte: total > 0 ? esperadoEnFecha(hoy) / total : 1 / dias.length, dias: dias.length };
}
// Lo que vence en 7 días o menos se junta para el día de trabajo anterior: queda un día de margen por si ese día no entra nada.
const REPARTO_PRONTO_DIAS = 7;
function fechaLimite(fechaObjetivo, hoy){
  if (diffDays(hoy, fechaObjetivo) > REPARTO_PRONTO_DIAS) return fechaObjetivo;
  const dias = incomeDaysList(hoy, addDaysStr(fechaObjetivo, -1));
  return dias.length ? dias[dias.length - 1] : fechaObjetivo;
}
function vencePronto(s, hoy){ return s.fechaObjetivo && s.fechaObjetivo >= hoy && diffDays(hoy, s.fechaObjetivo) <= REPARTO_PRONTO_DIAS; }
const sobreCalcReparto = sobreCalc;
sobreCalc = function(sobre){
  const c = sobreCalcReparto(sobre);
  if (!repartoPerfil || !repartoPerfil.diasUsados || c.vencido || !(c.minimoHoy > 0) || !sobre.fechaObjetivo) return c;
  const hoy = todayStr();
  const p = parteDeHoy(hoy, fechaLimite(sobre.fechaObjetivo, hoy));
  if (!p) return c;
  const ap = c.aportadoHoy != null ? c.aportadoHoy : aportadoHoy(sobre.id);
  const faltabaAlEmpezar = Math.max(0, c.faltante + ap - retiradoHoy(sobre.id));
  const parejo = faltabaAlEmpezar / p.dias;
  c.minimoHoy = Math.min(Math.ceil(faltabaAlEmpezar * p.parte - 0.005), Math.ceil(faltabaAlEmpezar));
  c.cubiertoHoy = c.minimoHoy > 0 && ap >= c.minimoHoy - 0.01;
  // El aviso de "el mínimo subió por días sin aportar" compara contra el ritmo de hoy, no contra el parejo.
  if (c.ritmoParejo && parejo > 0) c.ritmoParejo = Math.ceil(c.ritmoParejo * (faltabaAlEmpezar * p.parte) / parejo);
  return c;
};

// "Guardar hoy" suma lo que pide cada compromiso; el colchón y las metas se llenan con lo que sobra.
minimoHoyTotal = function(){
  if (!isIncomeDayToday()) return 0;
  return state.sobres.filter(s => s.estado === 'activo' && ['fijo', 'operacion'].includes(sobreTipo(s)))
    .reduce((a, s) => a + (sobreCalc(s).minimoHoy || 0), 0);
};

/* ---------- Cascada ---------- */
function pedidoPonderado(sobre, hoy){
  const c = sobreCalc(sobre);
  if (c.faltante <= 0) return { pedido: 0, c };
  if (c.vencido || !sobre.fechaObjetivo || sobre.fechaObjetivo < hoy) return { pedido: c.faltante, c, urgente: true };
  return { pedido: Math.max(0, Math.ceil((c.minimoHoy || 0) - aportadoHoy(sobre.id) - 0.005)), c };
}

function ingresoDeHoy(hoy){
  return state.movimientos.filter(m => m.tipo === 'ingreso' && m.fecha === hoy && !m.anulado).reduce((a, m) => a + m.monto, 0);
}

/* Orden del reparto (el plan de Leandro):
 * 1. Lo vencido, entero.
 * 2. Lo que vence en 7 días o menos: su parte de hoy, para tenerlo un día antes.
 * 3. Vivir hoy (si hoy entró menos, se completa con el colchón de vida).
 * 4. El resto de los fijos, cuotas y reservas de operación: su parte de hoy.
 * 5. Según la fase:
 *    - Cubrir el mes (hay algo que vence en 30 días sin juntar): todo lo que sobra adelanta eso, por fecha.
 *    - Colchón de vida (5 días de vivir, tu peor racha de días flojos): la mitad al colchón,
 *      la mitad a reservas del mes que viene; nada queda libre hasta tenerlo.
 *    - Reservas y metas: la mitad adelanta lo que viene, un cuarto a metas y un cuarto libre.
 */
const REPARTO_DIAS_COLCHON = 5;
function metaColchon(){ return REPARTO_DIAS_COLCHON * (vivirDelDia().monto || 0); }
function colchonVida(activos){ return (activos || state.sobres.filter(s => s.estado === 'activo')).find(x => sobreTipo(x) === 'respaldo'); }

function esCuentaLibre(id){ return cuentasIngreso().some(c => c.id === id); }
// Los gastos del día consumen primero lo que retiraste hoy de los sobres (para eso lo sacaste).
function gastadoLibreHoy(){
  const hoy = todayStr();
  return state.movimientos.filter(m => m.tipo === 'gasto' && m.fecha === hoy && !m.anulado && !m.sobreId && esCuentaLibre(m.cuentaId)).reduce((a, m) => a + m.monto, 0);
}
function retiradoSinGastar(){ return Math.max(0, Math.min(retiradoHoy() - gastadoLibreHoy(), disponibleLibre())); }

function planReparto(){
  const hoy = todayStr();
  const cfg = repartoConfig();
  const ingreso = ingresoDeHoy(hoy);
  const yaRepartido = state.movimientos.filter(m => m.tipo === 'aporte' && m.fecha === hoy).reduce((a, m) => a + m.monto, 0);
  // Si ya repartiste hoy, solo se reparte lo que entró después (y lo apartado para vivir no se vuelve a pedir).
  const previo = (cfg.ultimo && cfg.ultimo.fecha === hoy) ? cfg.ultimo : { ingreso: 0, vivir: 0 };
  const nuevo = Math.max(0, ingreso - previo.ingreso);
  // Se reparte lo nuevo que todavía no fue a sobres, sin pasarse de la plata libre real.
  const libreReal = disponibleLibre();
  const base = Math.max(0, Math.min(nuevo - (previo.ingreso ? 0 : yaRepartido), libreReal));
  // Plata de días anteriores que quedó sin repartir: mientras falte cubrir algo o el colchón, también entra,
  // dejando siempre un día de vivir en tus cuentas.
  const vdPrevio = vivirDelDia();
  // Lo que retiraste hoy de un sobre es para usarlo: el reparto no propone volver a guardarlo.
  const arrastre = Math.max(0, libreReal - base - Math.max(vdPrevio.monto, 0) - retiradoSinGastar());
  const usarArrastre = faseActual(state.sobres.filter(s => s.estado === 'activo')).n <= 3;
  let resto = base + (usarArrastre ? arrastre : 0);
  const inicial = resto;
  const lineas = [];
  const tomar = (monto) => { const m = Math.max(0, Math.min(resto, Math.floor(monto))); resto -= m; return m; };
  const activos = state.sobres.filter(s => s.estado === 'activo');
  const porFecha = (a, b) => (a.fechaObjetivo || '9999').localeCompare(b.fechaObjetivo || '9999');
  const aportes = new Map();
  // Cada aporte se marca como "de hoy" (lo que pide el ritmo diario, igual que Guardar hoy) o "adelanto" (lo que sobra y adelanta vencimientos).
  const trabajaHoy = isIncomeDayToday();
  const sumar = (s, monto, nota, adelanto) => { if (monto <= 0) return; const l = aportes.get(s.id) || { sobre: s, monto: 0, adelanto: 0, notas: [] }; l.monto += monto; if (adelanto || !trabajaHoy) l.adelanto += monto; if (nota) l.notas.push(nota); aportes.set(s.id, l); };
  const faltaDe = s => Math.max(0, sobreCalc(s).faltante - (aportes.get(s.id)?.monto || 0));
  const comprometibles = activos.filter(x => ['fijo', 'operacion'].includes(sobreTipo(x)));
  const notaVence = (s) => s.fechaObjetivo ? `vence ${fechaCorta(s.fechaObjetivo)}` : '';

  // 1. Vencido, entero.
  const vencidos = comprometibles.filter(x => x.fechaObjetivo && x.fechaObjetivo < hoy && sobreCalc(x).faltante > 0).sort(porFecha);
  for (const s of vencidos){ const l0 = aportes.get(s.id); sumar(s, tomar(faltaDe(s)), 'vencido: pagalo cuanto antes'); const l = aportes.get(s.id); if (l && !trabajaHoy) l.adelanto = l0 ? l0.adelanto : 0; }
  // 2. Lo que vence pronto.
  const prontos = comprometibles.filter(x => !vencidos.includes(x) && vencePronto(x, hoy)).sort(porFecha);
  for (const s of prontos){ const { pedido, c } = pedidoPonderado(s, hoy); sumar(s, tomar(pedido), notaVence(s) + ' · lo junto un día antes'); }
  // 3. Vivir hoy.
  const vd = vivirDelDia();
  const necesitaVivir = Math.max(0, vd.monto - Math.max(gastadoHoy(hoy), previo.vivir || 0));
  const vivir = tomar(necesitaVivir);
  const colchon = colchonVida(activos);
  // Día flojo: si con lo de hoy y lo que tenés libre no llega para vivir, el colchón completa.
  const libreFuera = Math.max(0, libreReal - inicial);
  const faltaVivir = Math.max(0, necesitaVivir - vivir - libreFuera);
  const delColchon = (faltaVivir > 0 && colchon && colchon.guardado > 0) ? Math.min(faltaVivir, Math.floor(colchon.guardado)) : 0;
  if (vd.monto) lineas.push({ clave: 'vivir', nombre: 'Para vivir hoy', monto: vivir, nota: (vd.fuente === 'estimado' ? `tu estimado: ${fmt(vd.monto)} por día` : `${fmt(vd.monto)} por día, ${vd.fuente === 'aprendido' ? 'según tus gastos' : `${Math.round(vd.peso * 100)}% según tus gastos`}`) + (delColchon ? ` · ${fmt(delColchon)} salen del colchón de vida` : '') });
  // 4. Resto de los compromisos: su parte de hoy.
  for (const s of comprometibles.filter(x => !vencidos.includes(x) && !prontos.includes(x)).sort(porFecha)){
    const { pedido } = pedidoPonderado(s, hoy); sumar(s, tomar(pedido), notaVence(s));
  }
  // 5. Lo que sobra, según la fase.
  const fase = faseActual(activos, aportes);
  const delMes = comprometibles.filter(x => x.fechaObjetivo && x.fechaObjetivo <= addDaysStr(hoy, 30)).sort(porFecha);
  const siguientes = comprometibles.filter(x => x.fechaObjetivo && x.fechaObjetivo > addDaysStr(hoy, 30) && x.fechaObjetivo <= addDaysStr(hoy, 60)).sort(porFecha);
  const adelantar = (lista, tope, nota) => { let q = Math.min(resto, Math.floor(tope)); for (const s of lista){ if (q <= 0) break; const m = tomar(Math.min(faltaDe(s), q)); q -= m; sumar(s, m, nota, true); } };
  let sinColchon = false;
  if (fase.n <= 2){
    adelantar(delMes, resto, 'adelanto para cubrir el mes');
  } else if (fase.n === 3){
    const total = resto;
    if (colchon){ const m = tomar(Math.min(Math.max(0, metaColchon() - colchon.guardado), total / 2)); sumar(colchon, m, 'colchón de vida', true); }
    else sinColchon = true;
    adelantar(siguientes, resto, 'reserva del mes que viene');
    if (colchon) { const m = tomar(Math.max(0, metaColchon() - colchon.guardado - (aportes.get(colchon.id)?.monto || 0))); sumar(colchon, m, 'colchón de vida', true); }
  } else {
    const total = resto;
    adelantar(siguientes, total / 2, 'reserva del mes que viene');
    for (const s of activos.filter(x => sobreTipo(x) === 'meta').sort(porFecha)){ const m = tomar(Math.min(faltaDe(s), Math.max(0, total / 4))); sumar(s, m, 'meta', true); }
  }
  for (const l of aportes.values()) lineas.push({ clave: l.sobre.id, sobreId: l.sobre.id, nombre: l.sobre.nombre, icon: l.sobre.icon, monto: l.monto, adelanto: Math.min(l.adelanto, l.monto), nota: [...new Set(l.notas)].filter(Boolean).join(' · ') });
  const deHoy = lineas.filter(l => l.sobreId).reduce((a, l) => a + l.monto - (l.adelanto || 0), 0);
  const adelantoTotal = lineas.filter(l => l.sobreId).reduce((a, l) => a + (l.adelanto || 0), 0);
  return { hoy, ingreso, nuevo, previo, vivir: vivir + delColchon + (previo.vivir || 0), delColchon, yaRepartido, inicial, arrastre: usarArrastre ? arrastre : 0, lineas, libre: resto, sinColchon, fase, deHoy, adelantoTotal, trabajaHoy };
}

function gastadoHoy(hoy){
  return state.movimientos.filter(m => m.tipo === 'gasto' && m.fecha === hoy && !m.anulado).reduce((a, m) => a + m.monto, 0);
}

// Fases del plan: 1 poner al día lo vencido, 2 cubrir lo que vence en 30 días, 3 colchón de vida, 4 reservas y metas.
function faseActual(activos, aportes){
  const hoy = todayStr();
  const extra = id => (aportes && aportes.get(id)?.monto) || 0;
  const comp = activos.filter(x => ['fijo', 'operacion'].includes(sobreTipo(x)));
  const vencido = comp.filter(x => x.fechaObjetivo && x.fechaObjetivo < hoy && sobreCalc(x).faltante - extra(x.id) > 0);
  const deficits = typeof deficitsVisibles === 'function' ? deficitsVisibles() : [];
  if (vencido.length || deficits.length){
    const falta = vencido.reduce((a, x) => a + sobreCalc(x).faltante - extra(x.id), 0) + deficits.reduce((a, d) => a + d.monto, 0);
    return { n: 1, nombre: 'Poner al día', meta: `Falta ${fmt(falta)} de lo vencido` };
  }
  const delMes = comp.filter(x => x.fechaObjetivo && x.fechaObjetivo <= addDaysStr(hoy, 30));
  const faltaMes = delMes.reduce((a, x) => a + Math.max(0, sobreCalc(x).faltante - extra(x.id)), 0);
  const totalMes = delMes.reduce((a, x) => a + x.monto, 0);
  if (faltaMes > 0) return { n: 2, nombre: 'Cubrir el mes', meta: `Para lo que vence en 30 días tenés ${fmt(totalMes - faltaMes)} de ${fmt(totalMes)}`, progreso: totalMes ? 1 - faltaMes / totalMes : 0 };
  const colchon = colchonVida(activos);
  const meta = metaColchon();
  const tiene = colchon ? Math.max(0, colchon.guardado) + extra(colchon.id) : 0;
  if (meta > 0 && tiene < meta) return { n: 3, nombre: 'Colchón de vida', meta: `Colchón para días flojos: ${fmt(tiene)} de ${fmt(meta)} (${REPARTO_DIAS_COLCHON} días de vivir)`, progreso: tiene / meta };
  return { n: 4, nombre: 'Reservas y metas', meta: 'El mes está cubierto y tenés colchón: lo que sobra va a lo que viene, a metas y una parte libre' };
}

/* ---------- Colchón de vida ---------- */
function crearColchonVida(){
  if (colchonVida()) return;
  const reserva = state.cuentas.find(c => typeof cuentaEsReserva === 'function' && cuentaEsReserva(c.id));
  if (!reserva){ toast('Necesitás una cuenta de reserva para guardar el colchón'); return; }
  state.sobres.push({ id: uid(), nombre: 'Colchón de vida', icon: '🛟', monto: metaColchon() || 80000, fechaObjetivo: addDaysStr(todayStr(), 60),
    recurrencia: 'unico', cuentaId: reserva.id, guardado: 0, estado: 'activo', creadoEn: todayStr(), tipo: 'respaldo' });
  save(); renderAll(); toast(`Colchón de vida creado en ${reserva.nombre}`);
}
// Día flojo: pasa del colchón a tus cuentas lo que falta para vivir hoy (queda como retiro en el historial).
function usarColchonParaVivir(monto){
  const s = colchonVida();
  const destino = cuentasIngreso()[0];
  if (!s || !destino || monto <= 0) return 0;
  const real = Math.min(monto, Math.max(0, s.guardado));
  s.guardado -= real;
  const reserva = state.cuentas.find(c => c.id === s.cuentaId);
  if (reserva) reserva.saldo -= real;
  destino.saldo += real;
  state.movimientos.push({ id: uid(), tipo: 'retiro_sobre', fecha: todayStr(), hora: horaAhora(), sobreId: s.id, sobreNombre: s.nombre,
    reservaCuentaId: s.cuentaId, destinoCuentaId: destino.id, destinoCuentaNombre: destino.nombre, monto: real, reparto: true, motivo: 'día flojo: para vivir' });
  return real;
}

// "Podés gastar hoy" descuenta lo que pide cada compromiso hoy. El colchón y las metas se llenan con lo que
// sobra, y los adelantos son sugerencias del reparto, no obligación.
pendienteGuardarHoy = function(){
  if (!isIncomeDayToday()) return 0;
  return state.sobres.filter(s => s.estado === 'activo' && ['fijo', 'operacion'].includes(sobreTipo(s)))
    .reduce((a, s) => a + Math.max(0, (sobreCalc(s).minimoHoy || 0) - aportadoHoy(s.id)), 0);
};

/* ---------- Repartir: hace los aportes ---------- */
function origenParaAporte(monto){
  // La cuenta de ingreso con más plata que alcance; si ninguna alcanza sola, la de más saldo.
  const cs = cuentasIngreso().filter(c => c.saldo > 0).sort((a, b) => b.saldo - a.saldo);
  return cs.find(c => c.saldo >= monto) || cs[0] || null;
}

function repartirHoy(){
  const plan = planReparto();
  let hechos = 0, total = 0;
  for (const l of plan.lineas){
    if (!l.sobreId || l.monto <= 0) continue;
    const sobre = state.sobres.find(s => s.id === l.sobreId);
    let falta = l.monto;
    while (falta > 0.005){
      const origen = origenParaAporte(falta);
      if (!origen) break;
      const monto = Math.min(falta, origen.saldo);
      sobre.guardado += monto;
      origen.saldo -= monto;
      const reserva = state.cuentas.find(c => c.id === sobre.cuentaId);
      if (reserva) reserva.saldo += monto;
      state.movimientos.push({
        id: uid(), tipo: 'aporte', fecha: todayStr(), hora: horaAhora(),
        sobreId: sobre.id, sobreNombre: sobre.nombre,
        origenCuentaId: origen.id, origenCuentaNombre: origen.nombre,
        reservaCuentaId: sobre.cuentaId, monto, reparto: true
      });
      falta -= monto; total += monto;
    }
    hechos++;
  }
  const usado = plan.delColchon ? usarColchonParaVivir(plan.delColchon) : 0;
  repartoConfig().ultimo = { fecha: plan.hoy, ingreso: plan.ingreso, vivir: plan.vivir };
  if (usado && !hechos){ save(); renderAll(); toast(`Pasaron ${fmt(usado)} del colchón para vivir hoy`); return; }
  if (!hechos){ save(); renderAll(); toast('Listo: lo de hoy queda libre'); return; }
  save(); renderAll();
  toast(`Repartido: ${fmt(total)} en ${hechos} sobre${hechos === 1 ? '' : 's'}`);
}

function guardarVivirDiario(){
  const v = Math.max(0, Math.round(Number(document.getElementById('reparto-vivir').value) || 0));
  repartoConfig().vivirDiario = v;
  save(); renderAll();
  toast(v ? `Punto de partida: ${fmt(v)} por día de trabajo` : 'Se va a calcular solo con tus gastos');
}

/* ---------- Pantalla ---------- */
let repartoMasAbierto = false; // el plegable sigue abierto aunque se vuelva a dibujar
const NOMBRES_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
function renderReparto(){
  let box = document.getElementById('home-reparto');
  if (!box){
    const ancla = document.getElementById('home-ultimos');
    if (!ancla) return;
    box = document.createElement('section');
    box.id = 'home-reparto';
    box.setAttribute('aria-label', 'Reparto de hoy');
    ancla.parentNode.insertBefore(box, ancla);
  }
  const fuenteEsperada = (typeof cloudUser !== 'undefined' && cloudUser) ? 'cortly' : 'local';
  if (!repartoCargando && (!repartoPerfil || repartoPerfil.calculadoEl !== todayStr() || repartoPerfil.fuente !== fuenteEsperada)){
    cargarPerfilIngresos().then(p => { if (p && p.fuente === fuenteEsperada) renderReparto(); }).catch(() => {});
  }
  const plan = planReparto();
  const cfg = repartoConfig();
  const hoy = plan.hoy;
  const pd = repartoPerfil && repartoPerfil.porDia[new Date(hoy + 'T00:00:00').getDay()];
  const pronostico = pd && pd.muestras
    ? `Un ${NOMBRES_DIA[pd.dow]} normal cobrás ${fmt(pd.promedio)}; uno flojo, ${fmt(pd.diaFlojo)}.`
    : 'Cuando haya historial de cobros te muestro cuánto se espera hoy.';
  const fase = plan.fase;
  const proy = proyeccionMes();
  const prec = repartoPerfil && repartoPerfil.precision;
  const vd = vivirDelDia();
  const colchon = colchonVida();
  const botonColchon = plan.delColchon > 0 ? `<button class="primary" style="width:100%; margin-top:10px" onclick="repartirHoy()">Usar ${fmt(plan.delColchon)} del colchón para vivir hoy</button>` : '';
  let cuerpo;
  if (plan.ingreso <= 0 && plan.inicial <= 0){
    cuerpo = `<p class="reparto-bajada">Cuando entre plata te digo cómo repartirla.${plan.delColchon ? ' Si hoy es flojo, el colchón de vida te cubre.' : ''}</p>` + botonColchon;
  } else if (plan.inicial <= 0){
    cuerpo = `<p class="reparto-bajada">${plan.yaRepartido > 0 ? `Ya repartiste lo de hoy (${fmt(plan.yaRepartido)} a sobres).` : 'Lo de hoy ya no está libre en tus cuentas.'} Si entra más, te aviso cómo repartirlo.</p>` + botonColchon;
  } else {
    const aSobres = plan.lineas.filter(l => l.sobreId).reduce((a, l) => a + l.monto, 0);
    cuerpo = plan.lineas.filter(l => l.monto > 0 || l.clave === 'vivir').map(l => `<div class="r-linea">
        <span class="r-ic" aria-hidden="true">${l.icon ? escHtml(l.icon) : '•'}</span>
        <span class="r-txt">${escHtml(l.nombre)}${l.nota ? `<small>${escHtml(l.nota)}</small>` : ''}</span>
        <span class="r-monto">${fmt(l.monto)}</span></div>`).join('')
      + `<div class="r-linea r-total"><span class="r-ic" aria-hidden="true"></span><span class="r-txt">Libre para gastar</span><span class="r-monto">${fmt(plan.libre)}</span></div>`
      + `<button class="primary" style="width:100%; margin-top:10px" onclick="repartirHoy()">${aSobres > 0 ? 'Repartir ' + fmt(aSobres) + ' a sobres' + (plan.delColchon ? ' y usar el colchón' : '') : plan.delColchon ? `Usar ${fmt(plan.delColchon)} del colchón para vivir hoy` : 'Listo, queda libre'}</button>`;
  }
  const titulo = plan.ingreso > 0 ? `Hoy entraron ${fmt(plan.ingreso)}`
    : plan.inicial > 0 ? `Tenés ${fmt(plan.inicial)} libres para repartir`
    : 'Hoy todavía no entró nada';
  const bajada = plan.ingreso > 0 && plan.arrastre > 0 && plan.inicial > 0 ? `Más ${fmt(plan.arrastre)} que quedaron libres de días anteriores.`
    : plan.ingreso <= 0 && plan.inicial > 0 ? 'Quedaron libres de días anteriores. Te dejo un día de vivir y reparto el resto.'
    : '';
  const vivirInput = `<div class="reparto-vivir">
      <label for="reparto-vivir">Para vivir por día de trabajo</label>
      <input id="reparto-vivir" type="number" inputmode="numeric" min="0" step="500" value="${cfg.vivirDiario || ''}" placeholder="Ej: 16000" onchange="guardarVivirDiario()">
    </div>
    <p class="helper">${vd.fuente === 'nada' ? 'Poné un estimado o cargá gastos: con 1 semana de gastos empiezo a calcularlo.'
      : vd.fuente === 'estimado' ? 'Es tu estimado. Cuando cargues 1 semana de gastos lo ajusto con lo real.'
      : vd.fuente === 'aprendido' ? `Calculado con tus gastos: ${fmt(vd.monto)} por día de trabajo.`
      : `Uso ${fmt(vd.monto)}: tu estimado ${fmt(vd.base)} y tus gastos reales ${fmt(vd.real)} (lo real pesa ${Math.round(vd.peso * 100)}%).`}</p>`;
  const detalle = [
    `<p>${pronostico}</p>`,
    proy ? `<div class="progress-row"><span>Este mes cerrarías cerca de</span><span><b>${fmt(proy.total)}</b></span></div>
      <p>${fmt(proy.yaEntro)} ya entraron + ${fmt(proy.resto)} esperados${repartoPerfil.crecimientoMensual != null ? ` · venís ${repartoPerfil.crecimientoMensual >= 0 ? 'creciendo' : 'bajando'} ${Math.abs(Math.round(repartoPerfil.crecimientoMensual * 100))}% por mes` : ''}.</p>` : '',
    prec && prec.error != null ? `<p>Últimas 4 semanas: esperaba ${fmt(prec.pred)} y entraron ${fmt(prec.real)} (${Math.round(prec.error * 100)}% de diferencia).</p>` : '',
    `<p>Orden: primero lo vencido, después lo que vence en 7 días, lo de vivir y el resto según la fase.</p>`,
    vd.fuente !== 'nada' ? vivirInput : '',
  ].join('');
  // Detalle completo en una hoja; en el inicio, una sola tarjeta con lo esencial y el botón.
  const cuerpoHoja = document.getElementById('reparto-sheet-body');
  if (cuerpoHoja) cuerpoHoja.innerHTML = `<div class="reparto-card">
    <div class="reparto-head">
      <span class="eyebrow">${escHtml(fechaCorta(hoy))}</span>
      <button class="fase-chip" onclick="closeSheet('sheet-reparto'); showScreen('screen-plan')" aria-label="Fase ${fase.n} de 4: ${escHtml(fase.nombre)}. Ver el plan">Fase ${fase.n} · ${escHtml(fase.nombre)}</button>
    </div>
    <div class="reparto-titulo">${titulo}</div>
    ${bajada ? `<p class="reparto-bajada">${bajada}</p>` : ''}
    <div class="reparto-lineas">${cuerpo}</div>
    ${vd.fuente === 'nada' ? vivirInput : ''}
    <details class="mas" ${repartoMasAbierto ? 'open' : ''} ontoggle="repartoMasAbierto = this.open">
      <summary>Cómo lo calculo</summary>
      <div class="mas-cuerpo">${detalle}</div>
    </details>
  </div>`;
  const aSobres = plan.inicial > 0 ? plan.lineas.filter(l => l.sobreId).reduce((a, l) => a + l.monto, 0) : 0;
  const vivirHoy = plan.lineas.filter(l => l.clave === 'vivir').reduce((a, l) => a + l.monto, 0);
  const destinos = plan.lineas.filter(l => l.sobreId && l.monto > 0).map(l => l.nombre);
  const deHoy = plan.inicial > 0 ? plan.deHoy : 0;
  const adel = plan.inicial > 0 ? plan.adelantoTotal : 0;
  const miniTitulo = deHoy > 0 ? `Guardá ${fmt(deHoy)} hoy`
    : adel > 0 ? `Podés adelantar ${fmt(adel)}`
    : plan.delColchon > 0 ? `Usá ${fmt(plan.delColchon)} del colchón`
    : plan.yaRepartido > 0 ? 'Ya guardaste lo de hoy'
    : plan.ingreso > 0 ? `Entraron ${fmt(plan.ingreso)}: queda libre`
    : 'Todavía no entró nada hoy';
  const miniSub = deHoy > 0 && adel > 0 ? `Y podés adelantar ${fmt(adel)} de lo libre`
    : deHoy > 0 ? `${escHtml(destinos.slice(0, 2).join(', '))}${destinos.length > 2 ? ` y ${destinos.length - 2} más` : ''}`
    : adel > 0 ? (plan.trabajaHoy ? 'Opcional: lo libre adelanta lo que vence' : 'Hoy no trabajás: es opcional')
    : vd.fuente === 'nada' ? 'Poné cuánto necesitás por día para vivir'
    : `Fase ${fase.n} · ${escHtml(fase.nombre)}`;
  const accion = aSobres > 0 || plan.delColchon > 0;
  box.innerHTML = `<div class="card reparto-mini${accion ? ' con-accion' : ''}">
    <button class="rm-info" onclick="abrirReparto()" aria-label="Ver el reparto de hoy">
      <span class="eyebrow">Reparto de hoy</span>
      <span class="rm-titulo">${miniTitulo}</span>
      <span class="rm-sub">${miniSub}</span>
    </button>
    ${accion ? `<button class="${deHoy > 0 || plan.delColchon > 0 ? 'primary' : 'ghost'} rm-btn" onclick="repartirHoy()">${deHoy > 0 ? 'Guardar' : aSobres > 0 ? 'Adelantar' : 'Usar'}</button>`
      : `<svg class="ic-svg chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`}
  </div>`;
}
function abrirReparto(){ renderReparto(); openSheet('sheet-reparto'); }
const repartirHoyHoja = repartirHoy;
repartirHoy = function(){
  if (document.getElementById('sheet-reparto')?.classList.contains('open')) closeSheet('sheet-reparto');
  return repartirHoyHoja.apply(this, arguments);
};

/* La fase es el camino largo: vive en Plan, no en el reparto del día. */
function faseCardHTML(){
  const plan = planReparto();
  const fase = plan.fase;
  const colchon = colchonVida();
  const pasos = ['Poner al día', 'Cubrir el mes', 'Colchón de vida', 'Reservas y metas'];
  return `<div class="card camino-card">
    <div class="reparto-head"><span class="eyebrow">Tu camino</span><span class="eyebrow">Fase ${fase.n} de 4</span></div>
    <ol class="camino" aria-label="Fases">
      ${pasos.map((p, i) => `<li class="${i + 1 < fase.n ? 'hecho' : i + 1 === fase.n ? 'actual' : ''}"${i + 1 === fase.n ? ' aria-current="step"' : ''}><span class="dot" aria-hidden="true"></span><span>${p}</span></li>`).join('')}
    </ol>
    <p class="camino-meta">${escHtml(fase.meta)}</p>
    ${fase.progreso != null ? `<div class="progress" role="progressbar" aria-label="Avance de la fase" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(fase.progreso * 100)}"><div class="fill" style="width:${Math.round(Math.min(1, fase.progreso) * 100)}%"></div></div>` : ''}
    ${fase.n >= 3 && !colchon ? `<button style="width:100%; margin-top:8px" onclick="crearColchonVida()">Crear colchón de vida (${fmt(metaColchon())})</button>` : ''}
  </div>`;
}

const renderHomeReparto = renderHome;
renderHome = function(){
  renderHomeReparto();
  renderReparto();
};
renderReparto();

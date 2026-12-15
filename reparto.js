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
const REPARTO_COLCHON_PARTE = 0.5;   // del extra sobre lo esperado, cuánto va al colchón
let REPARTO_TOPE_PRECIO = 1;         // ajuste por suba de precios: apagado, contra el historial real sobreestimaba
let repartoPerfil = null;
let repartoCargando = false;
try { repartoPerfil = JSON.parse(localStorage.getItem(REPARTO_PERFIL_KEY) || 'null'); } catch { repartoPerfil = null; }

/* ---------- Pronóstico ---------- */
function repartoConfig(){ return state.reparto || (state.reparto = { vivirDiario: 0 }); }

// dias: [{ fecha:'YYYY-MM-DD', total, cortes }] — un registro por día con cobros.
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
  return { calculadoEl: hoy, diasUsados: ventana.length, factorPrecio, crecimientoMensual, porDia,
    mesPromedio: lista.length ? Math.round(lista.slice(-6).reduce((a, b) => a + b, 0) / Math.min(6, lista.length)) : null };
}

// Qué tan bien le pega: pronóstico armado hace 4 semanas contra lo que entró de verdad en esas 4 semanas.
function evaluarPronostico(dias, hoy){
  const desde = addDaysStr(hoy, -28);
  if (!dias.some(d => d.fecha < addDaysStr(desde, -28))) return { precision: null };
  const viejo = calcularPerfilIngresos(dias, desde);
  let pred = 0, real = 0;
  for (let f = desde; f < hoy; f = addDaysStr(f, 1)){
    pred += viejo.porDia[new Date(f + 'T00:00:00').getDay()].esperado;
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
    if (!(state.diasSinIngreso || []).includes(f)) resto += repartoPerfil.porDia[new Date(f + 'T00:00:00').getDay()].esperado;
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

function esperadoEnFecha(fecha){
  const dow = new Date(fecha + 'T00:00:00').getDay();
  const p = repartoPerfil && repartoPerfil.porDia[dow];
  return p && p.esperado > 0 ? p.esperado : 1; // sin historial: todos los días pesan igual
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
const sobreCalcReparto = sobreCalc;
sobreCalc = function(sobre){
  const c = sobreCalcReparto(sobre);
  if (!repartoPerfil || !repartoPerfil.diasUsados || c.vencido || !(c.minimoHoy > 0) || !sobre.fechaObjetivo) return c;
  const hoy = todayStr();
  const p = parteDeHoy(hoy, sobre.fechaObjetivo);
  if (!p || p.dias < 2) return c;
  const ap = c.aportadoHoy != null ? c.aportadoHoy : aportadoHoy(sobre.id);
  const faltabaAlEmpezar = c.faltante + ap;
  const parejo = faltabaAlEmpezar / p.dias;
  c.minimoHoy = Math.min(Math.ceil(faltabaAlEmpezar * p.parte - 0.005), Math.ceil(faltabaAlEmpezar));
  c.cubiertoHoy = c.minimoHoy > 0 && ap >= c.minimoHoy - 0.01;
  // El aviso de "el mínimo subió por días sin aportar" compara contra el ritmo de hoy, no contra el parejo.
  if (c.ritmoParejo && parejo > 0) c.ritmoParejo = Math.ceil(c.ritmoParejo * (faltabaAlEmpezar * p.parte) / parejo);
  return c;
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

function planReparto(){
  const hoy = todayStr();
  const cfg = repartoConfig();
  const ingreso = ingresoDeHoy(hoy);
  const yaRepartido = state.movimientos.filter(m => m.tipo === 'aporte' && m.fecha === hoy).reduce((a, m) => a + m.monto, 0);
  // Si ya repartiste hoy, solo se reparte lo que entró después (y lo apartado para vivir no se vuelve a pedir).
  const previo = (cfg.ultimo && cfg.ultimo.fecha === hoy) ? cfg.ultimo : { ingreso: 0, vivir: 0, libre: 0 };
  const nuevo = Math.max(0, ingreso - previo.ingreso);
  // Se reparte lo nuevo que todavía no fue a sobres, sin pasarse de la plata libre real.
  let resto = Math.max(0, Math.min(nuevo - (previo.ingreso ? 0 : yaRepartido), disponibleLibre()));
  const inicial = resto;
  const lineas = [];
  const tomar = (monto) => { const m = Math.max(0, Math.min(resto, Math.floor(monto))); resto -= m; return m; };
  const activos = state.sobres.filter(s => s.estado === 'activo');
  const porFecha = (a, b) => (a.fechaObjetivo || '9999').localeCompare(b.fechaObjetivo || '9999');

  // 1. Vivir hoy: se aparta (queda libre en tu cuenta, no va a un sobre).
  const vd = vivirDelDia();
  const vivir = tomar(Math.max(0, vd.monto - Math.max(gastadoHoy(hoy), previo.vivir || 0)));
  if (vd.monto) lineas.push({ clave: 'vivir', nombre: 'Para vivir hoy', monto: vivir, nota: vd.fuente === 'estimado' ? `tu estimado: ${fmt(vd.monto)} por día` : `${fmt(vd.monto)} por día, ${vd.fuente === 'aprendido' ? 'según tus gastos' : `${Math.round(vd.peso * 100)}% según tus gastos`}` });

  // 2 y 3. Vencimientos (fijos y cuotas) y reservas de operación, por fecha.
  const aportes = new Map();
  const sumar = (s, monto, nota) => { if (monto <= 0) return; const l = aportes.get(s.id) || { sobre: s, monto: 0, notas: [] }; l.monto += monto; if (nota) l.notas.push(nota); aportes.set(s.id, l); };
  // Primero lo vencido (ej. internet cortado o por cortarse): se cubre entero apenas se pueda.
  const vencidos = activos.filter(x => sobreTipo(x) !== 'meta' && sobreTipo(x) !== 'respaldo' && x.fechaObjetivo && x.fechaObjetivo < hoy && sobreCalc(x).faltante > 0).sort(porFecha);
  for (const s of vencidos) sumar(s, tomar(sobreCalc(s).faltante), 'vencido: pagalo cuanto antes');
  for (const tipo of ['fijo', 'operacion']){
    for (const s of activos.filter(x => sobreTipo(x) === tipo && !vencidos.includes(x)).sort(porFecha)){
      const { pedido, c, urgente } = pedidoPonderado(s, hoy);
      sumar(s, tomar(pedido), urgente ? 'vencido' : (c.diasRestantes ? `vence en ${c.diasRestantes} día${c.diasRestantes === 1 ? '' : 's'} de trabajo` : ''));
    }
  }
  // 4. Colchón: la mitad de lo que entró por encima de lo esperado para hoy.
  const esperadoHoy = repartoPerfil ? (repartoPerfil.porDia[new Date(hoy + 'T00:00:00').getDay()].promedio || 0) : 0;
  const extra = esperadoHoy ? Math.max(0, ingreso - esperadoHoy) - Math.max(0, previo.ingreso - esperadoHoy) : 0;
  const respaldo = activos.find(x => sobreTipo(x) === 'respaldo');
  let sinColchon = false;
  if (respaldo){
    const base = pedidoPonderado(respaldo, hoy).pedido;
    const conExtra = extra * REPARTO_COLCHON_PARTE;
    sumar(respaldo, tomar(Math.max(base, conExtra)), conExtra > base ? 'día mejor que lo normal' : 'colchón');
  } else if (extra > 0) sinColchon = true;
  // 5. Adelantar vencimientos de los próximos 14 días con el otro pedazo del extra.
  let paraAdelantar = Math.min(resto, Math.floor(extra * (1 - REPARTO_COLCHON_PARTE)));
  for (const s of activos.filter(x => sobreTipo(x) === 'fijo' && x.fechaObjetivo && x.fechaObjetivo <= addDaysStr(hoy, 14)).sort(porFecha)){
    if (paraAdelantar <= 0) break;
    const falta = Math.max(0, s.monto - s.guardado - (aportes.get(s.id)?.monto || 0));
    const m = tomar(Math.min(falta, paraAdelantar)); paraAdelantar -= m;
    sumar(s, m, 'adelanto');
  }
  // 6. Metas: solo si ningún gasto fijo viene atrasado.
  const hayAtraso = activos.some(x => sobreTipo(x) === 'fijo' && (sobreCalc(x).vencido || (sobreCalc(x).atraso || 0) > 0));
  if (!hayAtraso){
    for (const s of activos.filter(x => sobreTipo(x) === 'meta').sort(porFecha)) sumar(s, tomar(pedidoPonderado(s, hoy).pedido), 'meta');
  }
  for (const l of aportes.values()) lineas.push({ clave: l.sobre.id, sobreId: l.sobre.id, nombre: l.sobre.nombre, icon: l.sobre.icon, monto: l.monto, nota: [...new Set(l.notas)].filter(Boolean).join(' · ') });
  return { hoy, ingreso, nuevo, previo, vivir: vivir + (previo.vivir || 0), yaRepartido, inicial, lineas, libre: resto, esperadoHoy, extra, sinColchon, hayAtraso, fase: faseActual(activos) };
}

function gastadoHoy(hoy){
  return state.movimientos.filter(m => m.tipo === 'gasto' && m.fecha === hoy && !m.anulado).reduce((a, m) => a + m.monto, 0);
}

// Fase 1: hay vencidos, atrasos o déficits. Fase 2: armar colchón (1 mes de fijos). Fase 3: deudas grandes y metas.
function faseActual(activos){
  const fijos = activos.filter(x => sobreTipo(x) === 'fijo');
  const problemas = fijos.some(x => { const c = sobreCalc(x); return c.vencido || (c.atraso || 0) > 0; }) || (typeof deficitsVisibles === 'function' ? deficitsVisibles().length > 0 : false);
  if (problemas) return { n: 1, nombre: 'Apagar incendios', meta: 'Poner al día lo que vence' };
  const mensual = fijos.reduce((a, s) => a + s.monto, 0);
  const respaldo = activos.find(x => sobreTipo(x) === 'respaldo');
  const guardado = respaldo ? Math.max(0, respaldo.guardado) : 0;
  if (guardado < mensual) return { n: 2, nombre: 'Colchón', meta: `Juntar un mes de fijos en el fondo de respaldo: ${fmt(guardado)} de ${fmt(mensual)}`, progreso: mensual ? guardado / mensual : 0 };
  return { n: 3, nombre: 'Deudas grandes y metas', meta: 'Lo que entra de más va a deudas grandes y metas' };
}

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
  repartoConfig().ultimo = { fecha: plan.hoy, ingreso: plan.ingreso, vivir: plan.vivir };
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
const NOMBRES_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
function renderReparto(){
  let box = document.getElementById('home-reparto');
  if (!box){
    const ancla = document.querySelector('#screen-home .seg-control');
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
  let cuerpo;
  if (plan.ingreso <= 0){
    cuerpo = `<div class="lbl" style="margin-top:6px">Todavía no entró nada hoy. Cuando entre, te digo cómo repartirlo.</div>`;
  } else if (plan.inicial <= 0){
    cuerpo = `<div class="lbl" style="margin-top:6px">${plan.yaRepartido > 0 ? `Ya repartiste lo de hoy (${fmt(plan.yaRepartido)} a sobres).` : 'Lo de hoy ya no está libre en tus cuentas.'} Si entra más, te aviso cómo repartirlo.</div>`;
  } else {
    cuerpo = plan.lineas.filter(l => l.monto > 0 || l.clave === 'vivir').map(l => `<div class="progress-row">
        <span>${l.icon ? escHtml(l.icon) + ' ' : ''}${escHtml(l.nombre)}${l.nota ? `<br><small style="color:var(--text-3)">${escHtml(l.nota)}</small>` : ''}</span>
        <span>${fmt(l.monto)}</span></div>`).join('')
      + `<div class="progress-row"><span><b>Libre para gastar</b></span><span><b>${fmt(plan.libre)}</b></span></div>`
      + (plan.sinColchon ? `<div class="lbl" style="margin-top:6px">Hoy entró ${fmt(plan.extra)} más de lo normal. Creá un sobre de tipo “Fondo de respaldo” y la mitad de los días buenos va ahí.</div>` : '')
      + `<button class="primary" style="width:100%; margin-top:10px" onclick="repartirHoy()">${plan.lineas.some(l => l.sobreId && l.monto > 0) ? 'Repartir ' + fmt(plan.lineas.filter(l => l.sobreId).reduce((a, l) => a + l.monto, 0)) + ' a sobres' : 'Listo, queda libre'}</button>`;
  }
  box.innerHTML = `<div class="summary-card" style="margin-bottom:10px">
    <div class="lbl">Reparto de hoy · Fase ${fase.n}: ${escHtml(fase.nombre)}</div>
    <div class="val" style="color:var(--green)">${plan.ingreso > 0 ? 'Hoy entraron ' + fmt(plan.ingreso) : 'Hoy no entró nada'}</div>
    <div class="lbl" style="margin-top:2px">${pronostico}</div>
    ${cuerpo}
    ${proy ? `<div class="progress-row" style="margin-top:8px"><span>Este mes cerrarías cerca de</span><span><b>${fmt(proy.total)}</b></span></div>
    <div class="lbl">${fmt(proy.yaEntro)} ya entraron + ${fmt(proy.resto)} esperados${repartoPerfil.crecimientoMensual != null ? ` · venís ${repartoPerfil.crecimientoMensual >= 0 ? 'creciendo' : 'bajando'} ${Math.abs(Math.round(repartoPerfil.crecimientoMensual * 100))}% por mes` : ''}</div>` : ''}
    ${prec && prec.error != null ? `<div class="lbl" style="margin-top:4px">Últimas 4 semanas: esperaba ${fmt(prec.pred)}, entraron ${fmt(prec.real)} (${Math.round(prec.error * 100)}% de diferencia).</div>` : ''}
    <div class="lbl" style="margin-top:8px">${escHtml(fase.meta)}</div>
    <div class="progress-row" style="margin-top:8px; align-items:center">
      <label for="reparto-vivir" class="lbl">Para vivir por día de trabajo (tu estimado)</label>
      <span><input id="reparto-vivir" type="number" inputmode="numeric" min="0" step="500" value="${cfg.vivirDiario || ''}" placeholder="0" style="width:110px" onchange="guardarVivirDiario()"></span>
    </div>
    <div class="lbl">${vd.fuente === 'nada' ? 'Poné un estimado o cargá gastos: con 1 semana de gastos empiezo a calcularlo.'
      : vd.fuente === 'estimado' ? 'Cuando cargues 1 semana de gastos lo empiezo a ajustar con lo real.'
      : vd.fuente === 'aprendido' ? `Calculado con tus gastos: ${fmt(vd.monto)} por día de trabajo.`
      : `Usando ${fmt(vd.monto)}: tu estimado ${fmt(vd.base)} y tus gastos reales ${fmt(vd.real)} (lo real pesa ${Math.round(vd.peso * 100)}%).`}</div>
  </div>`;
}

const renderHomeReparto = renderHome;
renderHome = function(){
  renderHomeReparto();
  renderReparto();
};
renderReparto();

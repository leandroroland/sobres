/* ---------- Reparto inteligente del ingreso del día ----------
 * 1. Pronóstico: cuánto se espera cobrar cada día de la semana, aprendido del historial
 *    (cobros de Cortly, incluidos los históricos, o los ingresos cargados en la app).
 *    Pesa más lo reciente y ajusta por suba de precios (ticket promedio reciente).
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
const REPARTO_SEMANAS = 12;          // ventana del pronóstico
const REPARTO_VIDA_MEDIA = 4;        // semanas: lo de hace 4 semanas pesa la mitad que lo de esta
const REPARTO_COLCHON_PARTE = 0.5;   // del extra sobre lo esperado, cuánto va al colchón
let repartoPerfil = null;
let repartoCargando = false;

/* ---------- Pronóstico ---------- */
function repartoConfig(){ return state.reparto || (state.reparto = { vivirDiario: 0 }); }

// dias: [{ fecha:'YYYY-MM-DD', total, cortes }] — un registro por día con cobros.
function calcularPerfilIngresos(dias, hoyStr){
  const hoy = hoyStr || todayStr();
  const desde = addDaysStr(hoy, -7 * REPARTO_SEMANAS);
  const ventana = dias.filter(d => d.fecha >= desde && d.fecha < hoy && d.total > 0);
  const porFecha = new Map(ventana.map(d => [d.fecha, d]));
  const dows = Array.from({ length: 7 }, () => ({ sumaPeso: 0, sumaMonto: 0, trabajados: 0, posibles: 0, montos: [] }));
  // Días posibles: cada fecha de la ventana que es día de ingreso (o que tuvo cobros aunque no lo sea).
  for (let f = desde; f < hoy; f = addDaysStr(f, 1)){
    const dow = new Date(f + 'T00:00:00').getDay();
    const d = porFecha.get(f);
    const esDia = state.diasIngreso.includes(dow) && !(state.diasSinIngreso || []).includes(f);
    if (!esDia && !d) continue;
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
  const factorPrecio = (recientes.length >= 3 && tVentana > 0) ? Math.min(1.25, Math.max(1, tReciente / tVentana)) : 1;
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
  repartoPerfil = { ...calcularPerfilIngresos(dias, hoy), fuente };
  try { localStorage.setItem(REPARTO_PERFIL_KEY, JSON.stringify(repartoPerfil)); } catch {}
  return repartoPerfil;
}

function esperadoEnFecha(fecha){
  const dow = new Date(fecha + 'T00:00:00').getDay();
  const p = repartoPerfil && repartoPerfil.porDia[dow];
  return p && p.esperado > 0 ? p.esperado : 1; // sin historial: todos los días pesan igual
}

/* ---------- Cascada ---------- */
// Lo que le toca hoy a un sobre: lo que le falta × (peso de hoy / suma de pesos de los días de trabajo que quedan).
function pedidoPonderado(sobre, hoy){
  const c = sobreCalc(sobre);
  const faltabaAlEmpezar = Math.max(0, sobre.monto - (sobre.guardado - aportadoHoy(sobre.id)));
  if (faltabaAlEmpezar <= 0) return { pedido: 0, c };
  if (c.vencido || !sobre.fechaObjetivo || sobre.fechaObjetivo < hoy) return { pedido: c.faltante, c, urgente: true };
  const dias = incomeDaysList(hoy, sobre.fechaObjetivo);
  if (!dias.includes(hoy)) return { pedido: 0, c };
  const total = dias.reduce((a, f) => a + esperadoEnFecha(f), 0);
  const parte = total > 0 ? esperadoEnFecha(hoy) / total : 1;
  const objetivo = Math.min(faltabaAlEmpezar, Math.ceil(faltabaAlEmpezar * parte - 0.005));
  return { pedido: Math.max(0, objetivo - aportadoHoy(sobre.id)), c };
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
  const vivir = tomar(Math.max(0, (cfg.vivirDiario || 0) - Math.max(gastadoHoy(hoy), previo.vivir || 0)));
  if (cfg.vivirDiario) lineas.push({ clave: 'vivir', nombre: 'Para vivir hoy', monto: vivir, nota: `piso de ${fmt(cfg.vivirDiario)} por día` });

  // 2 y 3. Vencimientos (fijos y cuotas) y reservas de operación, por fecha.
  const aportes = new Map();
  const sumar = (s, monto, nota) => { if (monto <= 0) return; const l = aportes.get(s.id) || { sobre: s, monto: 0, notas: [] }; l.monto += monto; if (nota) l.notas.push(nota); aportes.set(s.id, l); };
  for (const tipo of ['fijo', 'operacion']){
    for (const s of activos.filter(x => sobreTipo(x) === tipo).sort(porFecha)){
      const { pedido, c, urgente } = pedidoPonderado(s, hoy);
      sumar(s, tomar(pedido), urgente ? 'vencido' : (c.diasRestantes ? `vence en ${c.diasRestantes} día${c.diasRestantes === 1 ? '' : 's'} de trabajo` : ''));
    }
  }
  // 4. Colchón: la mitad de lo que entró por encima de lo esperado para hoy.
  const esperadoHoy = repartoPerfil ? (repartoPerfil.porDia[new Date(hoy + 'T00:00:00').getDay()].promedio || 0) : 0;
  const extra = esperadoHoy ? Math.max(0, ingreso - esperadoHoy) - Math.max(0, previo.ingreso - esperadoHoy) : 0;
  const respaldo = activos.find(x => sobreTipo(x) === 'respaldo');
  let sinColchon = false;
  if (extra > 0){
    if (respaldo) sumar(respaldo, tomar(extra * REPARTO_COLCHON_PARTE), 'día mejor que lo normal');
    else sinColchon = true;
  }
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
  toast(v ? `Para vivir: ${fmt(v)} por día` : 'Sin piso para vivir');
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
    <div class="lbl" style="margin-top:8px">${escHtml(fase.meta)}</div>
    <div class="progress-row" style="margin-top:8px; align-items:center">
      <label for="reparto-vivir" class="lbl">Para vivir por día</label>
      <span><input id="reparto-vivir" type="number" inputmode="numeric" min="0" step="500" value="${cfg.vivirDiario || ''}" placeholder="0" style="width:110px" onchange="guardarVivirDiario()"></span>
    </div>
  </div>`;
}

const renderHomeReparto = renderHome;
renderHome = function(){
  renderHomeReparto();
  renderReparto();
};
renderReparto();

/* Stats: para qué sirve cada número (dic 2026).
 * La app existe para que un barbero con ingreso diario variable sepa cuánto gastar, junte a tiempo lo fijo
 * y salga de deudas. Por eso Stats responde, del mes elegido:
 *  1. ¿Me quedó plata? (entró − salió, tasa de ahorro, contra el mes anterior al mismo día)
 *  2. ¿Gasto más de lo que me propuse por día? (ritmo del día a día contra "para vivir" y cierre del mes)
 *  3. ¿En qué se va? (categorías, cambio contra el mes anterior, lo que más se repite)
 *  4. ¿Cuándo entra? (promedio por día de la semana, días trabajados, por día trabajado)
 *  5. ¿Qué tan firme estoy? (días que te cubre lo que tenés sin cobrar, compromisos fijos vs ingreso, deudas)
 * Los ingresos usan Cortly (con historial) cuando hay sesión; los gastos son los anotados en Sobres.
 * Historial vive debajo de Stats: botón "Movimientos" arriba, y cada categoría lleva a sus movimientos.
 */
let statsMes = null;               // 'YYYY-MM' elegido
let statsCortly = null;            // [{fecha,total,cortes}] de cortly_ingresos_dia
let statsCortlyCargando = false;
let statsDiaSel = null;            // día de la semana tocado en el gráfico

function statsCargarCortly(){
  if (statsCortly || statsCortlyCargando) return;
  if (typeof cloudUser === 'undefined' || !cloudUser || typeof sb === 'undefined' || !sb) return;
  statsCortlyCargando = true;
  sb.from('cortly_ingresos_dia').select('fecha, cortes, total').gte('fecha', addDaysStr(todayStr(), -400)).order('fecha', { ascending: true }).limit(5000)
    .then(({ data, error }) => {
      statsCortlyCargando = false;
      if (error || !data) return;
      statsCortly = data.map(d => ({ fecha: d.fecha, total: Number(d.total), cortes: Number(d.cortes) }));
      if (document.getElementById('screen-stats')?.classList.contains('active')) renderStats();
    }, () => { statsCortlyCargando = false; });
}

/* ---------- Datos ---------- */
function mesDe(f){ return f.slice(0, 7); }
function finDeMes(mk){ return addDaysStr(addMonthsClamped(mk + '-01', 1, 1), -1); }
function mesAnterior(mk){ return addMonthsClamped(mk + '-01', -1, 1).slice(0, 7); }
function nombreMes(mk, corto){ const m = Number(mk.slice(5, 7)) - 1; return corto ? MESES_CORTOS[m] : MESES_PLAN[m].toLowerCase(); }
// Rango del mes: si es el mes en curso, hasta hoy. Para comparar, el mes anterior hasta el mismo día.
function rangoMes(mk){
  const hoy = todayStr();
  const fin = mk === mesDe(hoy) ? hoy : finDeMes(mk);
  return { desde: mk + '-01', hasta: fin, enCurso: mk === mesDe(hoy) };
}
function rangoComparable(mk){
  const r = rangoMes(mk), ant = mesAnterior(mk);
  if (!r.enCurso) return { desde: ant + '-01', hasta: finDeMes(ant) };
  const dia = Math.min(Number(r.hasta.slice(8, 10)), Number(finDeMes(ant).slice(8, 10)));
  return { desde: ant + '-01', hasta: ant + '-' + String(dia).padStart(2, '0') };
}
// Desde cuándo usás Sobres: el primer movimiento que no es un cobro (los cobros de Cortly traen historial
// de antes). Lo que se compara entró/salió arranca ahí: antes no hay gastos anotados.
function yaAnota(){ return state.movimientos.some(m => !m.anulado && m.tipo !== 'ingreso'); }
function inicioUso(){
  const fechas = state.movimientos.filter(m => !m.anulado && m.tipo !== 'ingreso').map(m => m.fecha).sort();
  if (fechas.length) return fechas[0];
  const todas = state.movimientos.map(m => m.fecha).sort();
  return todas[0] || todayStr();
}
function recortar(r, inicio){ return { ...r, desde: r.desde < inicio ? inicio : r.desde, recortado: r.desde < inicio }; }
function movsEn(r){ return state.movimientos.filter(m => !m.anulado && m.fecha >= r.desde && m.fecha <= r.hasta); }
function usaCortly(){ return !!(statsCortly && statsCortly.length); }
function ingresosDias(r){
  // Por día: Cortly si hay; si no, los ingresos anotados.
  if (usaCortly()) return statsCortly.filter(d => d.fecha >= r.desde && d.fecha <= r.hasta);
  const m = new Map();
  for (const x of movsEn(r)) if (x.tipo === 'ingreso'){ m.set(x.fecha, (m.get(x.fecha) || 0) + x.monto); }
  return [...m.entries()].map(([fecha, total]) => ({ fecha, total }));
}
function totalIngresos(r){ return ingresosDias(r).reduce((a, d) => a + d.total, 0); }
function salidas(r){ return movsEn(r).filter(m => m.tipo === 'gasto' || m.tipo === 'pago_sobre'); }
function totalSalidas(r){ return salidas(r).reduce((a, m) => a + m.monto, 0); }
function catActual(m){
  if (m.tipo === 'pago_sobre') return { id: 'sobre:' + (m.sobreId || ''), nombre: m.sobreNombre || 'Pago de sobre', icon: (state.sobres.find(s => s.id === m.sobreId) || {}).icon || '✉️', sobre: true };
  const c = m.catId && state.categorias.find(x => x.id === m.catId);
  if (c) return { id: c.id, nombre: c.nombre, icon: c.icon };
  return { id: m.catId || 'sin', nombre: m.catNombre || 'Sin categoría', icon: '•' };
}
function porCategoria(r){
  const g = new Map();
  for (const m of salidas(r)){
    const c = catActual(m);
    const x = g.get(c.id) || { ...c, total: 0, veces: 0 };
    x.total += m.monto; x.veces++; g.set(c.id, x);
  }
  return [...g.values()].sort((a, b) => b.total - a.total);
}
// Día a día: gastos que no salen de un sobre ni de una deuda (lo que cubre "para vivir").
function gastoDiaADia(r){ return movsEn(r).filter(m => m.tipo === 'gasto' && !m.sobreId && !m.deudaId).reduce((a, m) => a + m.monto, 0); }
function pct(a, b){ return b ? Math.round((a - b) / b * 100) : null; }

/* ---------- Render ---------- */
function deltaHTML(p, bueno){
  // bueno: 'sube' si subir es bueno (ingresos), 'baja' si bajar es bueno (gastos)
  if (p == null || !isFinite(p)) return '';
  if (p === 0) return '<span class="delta">= igual</span>';
  const mejor = (p > 0) === (bueno === 'sube');
  return `<span class="delta ${mejor ? 'bien' : 'mal'}">${p > 0 ? '▲' : '▼'} ${Math.abs(p)}%</span>`;
}
function statsNavMes(n){
  const hoy = mesDe(todayStr());
  const nuevo = addMonthsClamped((statsMes || hoy) + '-01', n, 1).slice(0, 7);
  if (nuevo > hoy) return;
  statsMes = nuevo; statsDiaSel = null; renderStats();
}
let historialConFiltro = false;
function verMovimientosCategoria(catId, desde, hasta){
  historialConFiltro = true;
  showScreen('screen-historial');
  limpiarFiltrosHist();
  document.getElementById('hist-desde').value = desde;
  document.getElementById('hist-hasta').value = hasta;
  document.getElementById('hist-range').style.display = 'flex';
  if (catId.startsWith('sobre:')){ document.getElementById('hf-tipo').value = 'pago_sobre'; }
  else { llenarFiltrosHistorial(); document.getElementById('hf-cat').value = catId === 'sin' ? '' : catId; document.getElementById('hf-tipo').value = 'gasto'; }
  applyHistRange();
  const d = document.getElementById('hist-mas-filtros'); if (d) d.open = true;
}

function renderStats(){
  const box = document.getElementById('stats-body');
  if (!box) return;
  statsCargarCortly();
  const hoy = todayStr();
  const mk = statsMes || mesDe(hoy);
  const inicio = inicioUso();
  const rMes = rangoMes(mk);
  const antesDeUsar = rMes.hasta < inicio;        // mes entero antes de empezar a anotar
  const r = recortar(rMes, inicio);
  const rcBase = rangoComparable(mk);
  const comparable = rcBase.desde >= inicio;      // solo se compara con un período que también tenga todo anotado
  const rc = comparable ? rcBase : { desde: '9999-12-31', hasta: '9999-12-31' };
  const entro = antesDeUsar ? totalIngresos(rMes) : totalIngresos(r), salio = antesDeUsar ? 0 : totalSalidas(r), neto = entro - salio;
  const entroAnt = totalIngresos(rc), salioAnt = totalSalidas(rc);
  const hayGastosAnt = comparable && salidas(rc).length > 0;
  const diasUso = diffDays(inicio, todayStr()) + 1;
  // El % solo si hay gastos anotados en al menos la mitad de los días trabajados: si no, sonaría mejor de lo que es.
  const diasConGasto = new Set(salidas(r).map(m => m.fecha)).size;
  const constante = diasConGasto >= Math.max(1, incomeDaysList(r.desde, r.hasta).length) / 2;
  const tasa = entro > 0 && diasUso >= 14 && constante ? Math.round(neto / entro * 100) : null;
  const fechaIni = `${Number(inicio.slice(8, 10))} ${MESES_CORTOS[Number(inicio.slice(5, 7)) - 1]}`;
  const totalMesTodo = totalIngresos(rMes);
  const nomAnt = nombreMes(mesAnterior(mk), true);
  const comparaTxt = r.enCurso ? `vs ${nomAnt} al día ${Number(rc.hasta.slice(8, 10))}` : `vs ${nomAnt}`;

  // 1. Resultado del mes
  const resultado = !yaAnota() ? `<section class="card st-hero" aria-label="Resultado del mes">
    <span class="eyebrow">Todavía no anotaste gastos</span>
    <p class="st-sub">Cuando anotes el primero, acá vas a ver cuánto te queda cada mes.</p>
    ${totalMesTodo > 0 ? `<div class="st-ref"><span>Cobros de ${nombreMes(mk)}<small>solo de referencia</small></span><b>${fmt(totalMesTodo)}</b></div>` : ''}
  </section>` : antesDeUsar ? `<section class="card st-hero" aria-label="Resultado del mes">
    <span class="eyebrow">Cobros de Cortly · referencia</span>
    <div class="st-neto st-neto-ref">${fmt(entro)}</div>
    <p class="st-sub">Se muestran para tener datos, pero no se cuentan: este mes es de antes de que empezaras a anotar gastos (${Number(inicio.slice(8, 10))} ${MESES_CORTOS[Number(inicio.slice(5, 7)) - 1]}), así que no hay cuánto te quedó.</p>
  </section>` : `<section class="card st-hero" aria-label="Resultado del mes">
    <span class="eyebrow">${neto >= 0 ? 'Te quedó' : 'Gastaste de más'}</span>
    <div class="st-neto" style="color:${neto >= 0 ? 'var(--green)' : 'var(--red)'}">${neto < 0 ? '−' : ''}${fmt(Math.abs(neto))}</div>
    <p class="st-sub">${entro <= 0 ? 'Todavía no entró plata en este período' : neto < 0 ? 'Salió más de lo que entró' : tasa != null ? `Te quedó el <b>${tasa}%</b> de lo que entró` : 'Lo que entró menos lo que anotaste que salió'}</p>
    <dl class="st-dos">
      <div><dt>Entró${r.recortado ? ` desde el ${fechaIni}` : ''}</dt><dd>${fmt(entro)}</dd>${deltaHTML(pct(entro, entroAnt), 'sube')}</div>
      <div><dt>Salió</dt><dd>${fmt(salio)}</dd>${hayGastosAnt ? deltaHTML(pct(salio, salioAnt), 'baja') : ''}</div>
    </dl>
    ${r.recortado && totalMesTodo > entro ? `<div class="st-ref"><span>Entró en todo ${nombreMes(mk)}<small>con lo de antes del ${fechaIni}, que no cuenta</small></span><b>${fmt(totalMesTodo)}</b></div>` : ''}
    ${diasUso < 14 && yaAnota() ? `<p class="st-aviso">Llevás ${diasUso} día${diasUso === 1 ? '' : 's'} anotando: tomalo como referencia, se afina con las semanas.</p>` : ''}
    ${hayGastosAnt ? `<p class="st-nota">${[hayGastosAnt ? comparaTxt : ''].filter(Boolean).join(' · ')}${usaCortly() && !r.recortado ? ' · cobros de Cortly' : ''}</p>` : ''}
  </section>`;

  // 2. Ritmo del día a día
  const vd = typeof vivirDelDia === 'function' ? vivirDelDia() : { monto: 0 };
  const diasTrab = Math.max(1, incomeDaysList(r.desde, r.hasta).length);
  const diasMes = Math.max(1, incomeDaysList(mk + '-01', finDeMes(mk)).length);
  const dad = gastoDiaADia(r);
  const porDia = dad / diasTrab;
  const cierre = r.enCurso ? Math.round(porDia * diasMes) : dad;
  const meta = vd.monto || 0;
  const usoPct = meta ? Math.min(150, Math.round(porDia / meta * 100)) : null;
  const ritmo = dad > 0 && !antesDeUsar ? `<section aria-labelledby="st-ritmo"><h2 class="section-title" id="st-ritmo">Día a día</h2>
    <div class="card">
      <div class="st-fila"><span>Gastás por día de trabajo</span><b>${fmt(porDia)}</b></div>
      ${meta ? `<div class="st-meter${usoPct > 100 ? ' pasado' : ''}" role="img" aria-label="${usoPct}% de tu meta para vivir"><span style="width:${Math.min(100, usoPct)}%"></span></div>
      <div class="st-fila chica"><span>Tu meta para vivir: ${fmt(meta)}</span><span style="color:${usoPct > 100 ? 'var(--red)' : 'var(--green)'}">${usoPct > 100 ? `te pasás ${fmt(porDia - meta)}` : `te sobran ${fmt(meta - porDia)}`}</span></div>` : ''}
      ${r.enCurso ? `<div class="st-fila borde"><span>A este ritmo gastás en el mes</span><b>${fmt(cierre)}</b></div>` : ''}
    </div></section>` : '';

  // 3. En qué se va
  const cats = porCategoria(r);
  const catsAnt = new Map(porCategoria(rc).map(c => [c.id, c.total]));
  const maxCat = cats.length ? cats[0].total : 0;
  const frecuente = cats.filter(c => !c.sobre).slice().sort((a, b) => b.veces - a.veces)[0];
  const enQue = antesDeUsar ? '' : cats.length ? `<section aria-labelledby="st-cats"><h2 class="section-title" id="st-cats">En qué se va</h2>
    <div class="card st-cats">
      ${cats.slice(0, 8).map(c => {
        const ant = catsAnt.get(c.id);
        return `<button class="st-cat" onclick="verMovimientosCategoria('${escHtml(c.id)}','${r.desde}','${r.hasta}')" aria-label="${escHtml(c.nombre)}: ${fmt(c.total)}, ${Math.round(c.total / salio * 100)}% de lo que salió. Ver movimientos">
          <span class="st-cat-top"><span class="st-cat-n">${escHtml(c.icon || '')} ${escHtml(c.nombre)}</span><span class="st-cat-v"><b>${fmt(c.total)}</b> <small>${Math.round(c.total / salio * 100)}%</small></span></span>
          <span class="st-bar"><span style="width:${Math.max(2, Math.round(c.total / maxCat * 100))}%;background:var(--${COLOR_KEYS.includes(c.color) ? c.color : colorFor(String(c.id))})"></span></span>
          ${ant != null && hayGastosAnt ? `<span class="st-cat-sub">${c.veces} ${c.veces === 1 ? 'vez' : 'veces'} · ${deltaHTML(pct(c.total, ant), 'baja')} ${comparaTxt}</span>` : `<span class="st-cat-sub">${c.veces} ${c.veces === 1 ? 'vez' : 'veces'}</span>`}
        </button>`;
      }).join('')}
      ${cats.length > 8 ? `<p class="st-nota">Y ${cats.length - 8} más por ${fmt(cats.slice(8).reduce((a, c) => a + c.total, 0))}</p>` : ''}
    </div>
    ${frecuente && frecuente.veces >= 3 ? `<div class="card st-tip"><span class="eyebrow">Lo que más se repite</span>
      <div><b>${escHtml(frecuente.icon || '')} ${escHtml(frecuente.nombre)}</b> · ${frecuente.veces} veces · ${fmt(frecuente.total)}</div>
      <small>Promedio ${fmt(frecuente.total / frecuente.veces)} cada vez. Bajarlo ${fmt(Math.round(frecuente.total / frecuente.veces * 0.2 / 100) * 100)} por vez son ${fmt(Math.round(frecuente.total * 0.2 / 100) * 100)} al mes.</small></div>` : ''}
    </section>` : `<section><h2 class="section-title">En qué se va</h2><div class="empty">Sin gastos anotados en ${nombreMes(mk)}.</div></section>`;

  // 4. Cuándo entra (últimas 12 semanas hasta el fin del rango)
  const ventana = { desde: addDaysStr(r.hasta, -83), hasta: r.hasta };
  const dias = ingresosDias(ventana);
  const porDow = [0, 1, 2, 3, 4, 5, 6].map(dow => {
    const xs = dias.filter(d => new Date(d.fecha + 'T00:00:00').getDay() === dow && d.total > 0);
    return { dow, n: xs.length, prom: xs.length ? xs.reduce((a, d) => a + d.total, 0) / xs.length : 0 };
  });
  const orden = [1, 2, 3, 4, 5, 6, 0].map(i => porDow[i]).filter(d => d.n || state.diasIngreso.includes(d.dow));
  const maxDow = Math.max(1, ...orden.map(d => d.prom));
  const mejor = orden.reduce((a, d) => d.prom > (a ? a.prom : 0) ? d : a, null);
  // Los cobros sí tienen historial (Cortly): esta parte usa el mes entero.
  const diasMesIng = ingresosDias(rMes).filter(d => d.total > 0);
  const porDiaTrab = diasMesIng.length ? diasMesIng.reduce((a, d) => a + d.total, 0) / diasMesIng.length : 0;
  const diasTrabMes = Math.max(1, incomeDaysList(rMes.desde, rMes.hasta).length);
  const LETRA = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'];
  const sel = statsDiaSel != null ? porDow[statsDiaSel] : mejor;
  const cuando = dias.length >= 3 ? `<section aria-labelledby="st-cuando"><h2 class="section-title" id="st-cuando">Cuándo entra</h2>
    <div class="card">
      <div class="st-dos chico">
        <div><dt>Por día trabajado</dt><dd>${fmt(porDiaTrab)}</dd></div>
        <div><dt>Días con cobros</dt><dd>${diasMesIng.length}${diasMesIng.length <= diasTrabMes ? ` <small>de ${diasTrabMes}</small>` : ''}</dd></div>
      </div>
      <div class="st-cols" role="group" aria-label="Promedio por día de la semana, últimas 12 semanas">
        ${orden.map(d => `<button class="st-col${sel && sel.dow === d.dow ? ' sel' : ''}" onclick="statsDiaSel=${d.dow}; renderStats()" aria-label="${NOMBRES_DIA[d.dow]}: ${fmt(d.prom)} promedio">
          <span class="st-col-bar"><span style="height:${Math.max(3, Math.round(d.prom / maxDow * 100))}%"></span></span>
          <span class="st-col-l">${LETRA[d.dow]}</span></button>`).join('')}
      </div>
      ${sel ? `<p class="st-cap"><b>${NOMBRES_DIA[sel.dow][0].toUpperCase() + NOMBRES_DIA[sel.dow].slice(1)}</b>: ${fmt(sel.prom)} promedio${sel === mejor ? ' · tu mejor día' : ''}${sel.n ? ` · ${sel.n} días` : ''}</p>` : ''}
    </div></section>` : '';

  // 5. Últimos meses: entró vs salió (tocar un mes lo elige)
  const meses = [];
  for (let i = 5; i >= 0; i--) meses.push(addMonthsClamped(mesDe(hoy) + '-01', -i, 1).slice(0, 7));
  const serie = meses.map(m => { const rr = rangoMes(m); const rc2 = recortar(rr, inicio); const total = totalIngresos(rr);
    const contado = rr.hasta < inicio ? 0 : totalIngresos(rc2);
    return { mk: m, entro: total, contado, ref: total - contado, salio: totalSalidas(rr), conGastos: salidas(rr).length > 0 }; })
    .filter((x, i, arr) => x.entro > 0 || x.conGastos || arr.slice(0, i).some(y => y.entro > 0 || y.conGastos));
  const maxS = Math.max(1, ...serie.flatMap(x => [x.entro, x.salio]));
  const tendencia = serie.length >= 2 ? `<section aria-labelledby="st-meses"><h2 class="section-title" id="st-meses">Últimos meses</h2>
    <div class="card">
      <div class="st-leyenda" aria-hidden="true"><span><i class="ent"></i>Entró</span>${serie.some(x => x.ref > 0) ? '<span><i class="ref"></i>Cortly, referencia</span>' : ''}<span><i class="sal"></i>Salió</span></div>
      <div class="st-meses">
        ${serie.map(x => `<button class="st-mes${x.mk === mk ? ' sel' : ''}" onclick="statsMes='${x.mk}'; statsDiaSel=null; renderStats()" aria-label="${nombreMes(x.mk)}: entró ${fmt(x.contado)}${x.ref ? ` y ${fmt(x.ref)} de Cortly de referencia` : ''}, salió ${x.conGastos ? fmt(x.salio) : 'sin datos'}">
          <span class="st-mes-bars"><span class="ent-col"><span class="ent-ref" style="height:${Math.round(x.ref / maxS * 100)}%"></span><span class="ent" style="height:${Math.round(x.contado / maxS * 100)}%"></span></span><span class="sal${x.conGastos ? '' : ' sin'}" style="height:${x.conGastos ? Math.max(2, Math.round(x.salio / maxS * 100)) : 2}%"></span></span>
          <span class="st-col-l">${nombreMes(x.mk, true)}</span></button>`).join('')}
      </div>
      ${serie.some(x => x.mk <= mesDe(inicio)) ? `<p class="st-nota">Entró y salió cuentan desde que empezaste a anotar (${Number(inicio.slice(8, 10))} ${MESES_CORTOS[Number(inicio.slice(5, 7)) - 1]}); lo anterior de Cortly se ve rayado, solo de referencia.</p>` : ''}
    </div></section>` : '';

  // 6. Qué tan firme estás (siempre con lo de hoy)
  const colchon = typeof colchonVida === 'function' ? colchonVida() : null;
  const respaldo = state.sobres.filter(s => s.estado === 'activo' && sobreTipo(s) === 'respaldo').reduce((a, s) => a + Math.max(0, s.guardado), 0);
  const cubre = meta ? (disponibleLibre() + respaldo) / meta : null;
  const fijosMes = state.sobres.filter(s => s.estado === 'activo' && s.recurrencia === 'mensual' && ['fijo', 'operacion'].includes(sobreTipo(s))).reduce((a, s) => a + s.monto, 0);
  const mesesIng = [1, 2, 3].map(i => totalIngresos(rangoMes(addMonthsClamped(mesDe(hoy) + '-01', -i, 1).slice(0, 7)))).filter(x => x > 0);
  const ingMedio = mesesIng.length ? mesesIng.reduce((a, b) => a + b, 0) / mesesIng.length : (r.enCurso && diasTrab ? entro / diasTrab * diasMes : entro);
  const carga = ingMedio > 0 && fijosMes > 0 ? Math.round(fijosMes / ingMedio * 100) : null;
  const deudas = typeof deudasActivas === 'function' ? deudasActivas() : [];
  const deudaTotal = deudas.reduce((a, d) => a + (deudaPendiente(d) || 0), 0);
  const mesesDeuda = deudas.reduce((a, d) => Math.max(a, cuotasRestantes(d) || 0), 0);
  const semaforo = v => v == null ? '' : v <= 35 ? 'bien' : v <= 50 ? 'ojo' : 'mal';
  const salud = `<section aria-labelledby="st-salud"><h2 class="section-title" id="st-salud">Qué tan firme estás</h2>
    <div class="st-tiles">
      <div class="card st-tile ${cubre == null ? '' : cubre >= 5 ? 'bien' : cubre >= 2 ? 'ojo' : 'mal'}"><span class="lbl">Sin cobrar te alcanza</span><b>${cubre == null ? '—' : textoDias(cubre).replace(' de vivir', '')}</b><small>${cubre == null ? 'Poné cuánto necesitás por día en el reparto' : `libre${respaldo ? ' + colchón' : ''}, a ${fmt(meta)} por día`}</small></div>
      <div class="card st-tile ${semaforo(carga)}"><span class="lbl">Fijos del mes</span><b>${carga == null ? '—' : carga + '%'}</b><small>${carga == null ? (fijosMes ? 'falta ver cuánto entra' : 'sin sobres fijos todavía') : `${fmt(fijosMes)} de ${fmt(ingMedio)} que entra por mes`}</small></div>
      <div class="card st-tile ${deudaTotal ? 'ojo' : 'bien'}"><span class="lbl">Deudas</span><b>${fmt(deudaTotal)}</b><small>${deudaTotal ? `terminás en ${mesesDeuda} ${mesesDeuda === 1 ? 'mes' : 'meses'}` : 'sin deudas cargadas'}</small></div>
    </div>
    <details class="mas"><summary>Cómo leerlo</summary><div class="mas-cuerpo">
      <p><b>Sin cobrar te alcanza</b>: cuántos días de vivir cubre lo libre más el colchón si un día no entra nada. Apuntá a 5 o más.</p>
      <p><b>Fijos del mes</b>: lo que se va sí o sí (sobres mensuales fijos y de trabajo) sobre lo que entra en promedio. Hasta 35% está bien; más de 50% aprieta.</p>
      <p><b>Deudas</b>: lo que queda de cuotas; el plazo es la deuda más larga.</p>
    </div></details>
  </section>`;

  // 7. Metas cumplidas
  const metasListas = state.sobres.filter(s => sobreTipo(s) === 'meta' && (s.estado === 'pagado' || (s.estado === 'activo' && s.guardado >= s.monto)));
  const logros = metasListas.length ? `<section aria-labelledby="st-logros"><h2 class="section-title" id="st-logros">Metas cumplidas</h2>
    <div class="card">${metasListas.map(s => `<div class="st-fila"><span>${escHtml(s.icon || '')} ${escHtml(s.nombre)}</span><b style="color:var(--green)">✓ ${fmt(s.estado === 'pagado' ? s.monto : s.guardado)}</b></div>`).join('')}</div></section>` : '';

  const esHoy = mk === mesDe(hoy);
  box.innerHTML = `<div class="st-nav" role="group" aria-label="Mes">
      <button class="icon-redondo" onclick="statsNavMes(-1)" aria-label="Mes anterior"><svg class="ic-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <span class="st-nav-mes">${nombreMes(mk)[0].toUpperCase() + nombreMes(mk).slice(1)}${mk.slice(0, 4) !== hoy.slice(0, 4) ? ' ' + mk.slice(0, 4) : ''}</span>
      <button class="icon-redondo" onclick="statsNavMes(1)" aria-label="Mes siguiente" ${esHoy ? 'disabled' : ''}><svg class="ic-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    </div>
    ${resultado}${ritmo}${enQue}${cuando}${tendencia}${salud}${logros}`;
}

const renderAllStats = renderAll;
renderAll = function(){
  renderAllStats.apply(this, arguments);
  if (document.getElementById('screen-stats')?.classList.contains('active')) renderStats();
};

/* ---------- Historial debajo de Stats: vuelve a donde estabas ---------- */
let historialVolverA = 'screen-stats';
const showScreenStats = showScreen;
showScreen = function(id){
  const actual = document.querySelector('.screen.active');
  if (id === 'screen-historial' && actual && actual.id !== 'screen-historial'){
    historialVolverA = actual.id;
    // Desde "Movimientos" o "Ver todo" abre limpio en el mes; desde una categoría, con su filtro.
    if (!historialConFiltro && typeof limpiarFiltrosHist === 'function'){ ['hf-tipo', 'hf-cuenta', 'hf-cat', 'hf-texto'].forEach(x => { const el = document.getElementById(x); if (el) el.value = ''; }); setHistFilter('mes'); }
    historialConFiltro = false;
  }
  return showScreenStats.apply(this, arguments);
};
function volverDeHistorial(){ showScreen(historialVolverA || 'screen-stats'); }

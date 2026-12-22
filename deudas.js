/* ---------- Deudas en cuotas (tarjetas de familiares, Go Cuotas, etc.) ----------
 * Cada deuda activa tiene un sobre mensual vinculado (sobre.deudaId) por el valor
 * de la cuota y con fecha en el próximo vencimiento. Así la app te pide guardar
 * de a poco cada día de ingreso, igual que con cualquier sobre.
 * Al pagar ese sobre se suma una cuota pagada; con la última, la deuda se cierra.
 */
function deudasActivas(){ return (state.deudas || []).filter(d => d.estado === 'activa'); }
function cuotasRestantes(d){ return d.cuotasTotal ? Math.max(0, d.cuotasTotal - (d.cuotasPagadas || 0)) : null; }
function deudaPendiente(d){ const r = cuotasRestantes(d); return r == null ? null : r * (d.montoCuota || 0); }
function sobreDeDeuda(d){ return state.sobres.find(s => s.deudaId === d.id && s.estado === 'activo'); }

function addMonthsStr(fecha, n, diaPreferido){
  const [y, m, d] = fecha.split('-').map(Number);
  const dia = diaPreferido || d;
  const total = (m - 1) + n;
  const ny = y + Math.floor(total / 12), nm = ((total % 12) + 12) % 12;
  const ultimo = new Date(ny, nm + 1, 0).getDate();
  const pad = x => String(x).padStart(2, '0');
  return `${ny}-${pad(nm + 1)}-${pad(Math.min(dia, ultimo))}`;
}

/* Lo que podés gastar hoy: plata libre menos lo que todavía falta guardar hoy en los sobres. */
function pendienteGuardarHoy(){
  if (!isIncomeDayToday()) return 0;
  return state.sobres.filter(s => s.estado === 'activo').reduce((a, s) => {
    const c = sobreCalc(s);
    return a + Math.max(0, c.minimoHoy - aportadoHoy(s.id));
  }, 0);
}
function podesGastarHoy(){ return Math.max(0, disponibleLibre() - pendienteGuardarHoy()); }

/* ---------- Alta ---------- */
function abrirNuevaDeuda(){
  const sel = document.getElementById('dd-cuenta');
  sel.innerHTML = state.cuentas.map(c => `<option value="${c.id}">${escHtml(c.nombre)}</option>`).join('');
  const reserva = state.cuentas.find(c => cuentaEsReserva(c.id));
  if (reserva) sel.value = reserva.id;
  ['dd-nombre','dd-acreedor','dd-cuota','dd-total','dd-pagadas','dd-vence'].forEach(id => document.getElementById(id).value = '');
  switchSheet('sheet-add-menu', 'sheet-deuda');
}
function guardarDeuda(){
  const nombre = document.getElementById('dd-nombre').value.trim();
  const acreedor = document.getElementById('dd-acreedor').value.trim();
  const montoCuota = parseFloat(document.getElementById('dd-cuota').value);
  const cuotasTotal = parseInt(document.getElementById('dd-total').value, 10) || null;
  const cuotasPagadas = parseInt(document.getElementById('dd-pagadas').value, 10) || 0;
  const proximo = document.getElementById('dd-vence').value;
  const cuentaId = document.getElementById('dd-cuenta').value;
  if (!nombre || !montoCuota || !proximo || !cuentaId){ toast('Completá nombre, cuota, vencimiento y cuenta'); return; }
  if (cuotasTotal && cuotasPagadas >= cuotasTotal){ toast('Las cuotas pagadas no pueden ser todas'); return; }
  const deuda = {
    id: uid(), nombre, acreedor, tipo: 'cuotas', montoCuota, cuotasTotal, cuotasPagadas,
    montoTotal: cuotasTotal ? cuotasTotal * montoCuota : null,
    diaVencimiento: Number(proximo.slice(8, 10)), proximoVencimiento: proximo,
    cuentaId, estado: 'activa', creadaEn: todayStr(),
  };
  state.deudas = state.deudas || [];
  state.deudas.push(deuda);
  state.sobres.push({
    id: uid(), nombre: `${nombre} · cuota`, icon: '💳', monto: montoCuota, fechaObjetivo: proximo,
    recurrencia: 'mensual', cuentaId, guardado: 0, estado: 'activo', creadoEn: todayStr(), deudaId: deuda.id,
  });
  save(); closeSheet('sheet-deuda'); renderAll(); toast('Deuda agregada con su sobre de cuota');
}

// ⋮ de la deuda: editar o eliminar (eliminar no queda suelto en la tarjeta).
let opcDeudaId = null;
function abrirOpcionesDeuda(deudaId){
  const d = (state.deudas || []).find(x => x.id === deudaId);
  if (!d) return;
  opcDeudaId = deudaId;
  document.getElementById('do-titulo').textContent = d.nombre;
  openSheet('sheet-deuda-opciones');
}
// Pasa de una hoja a la otra sin tocar el historial del navegador (si no, "atrás" cerraría la nueva).
function abrirEditarDeudaDesdeOpciones(){
  document.getElementById('sheet-deuda-opciones').classList.remove('open');
  abrirEditarDeuda(opcDeudaId);
  if (openSheetsCount > 1) openSheetsCount--;
}
function eliminarDeudaConfirm(deudaId){
  const d = state.deudas.find(x => x.id === deudaId);
  if (!d) return;
  confirmar('Si su sobre está vacío, también se elimina.', { titulo: `¿Eliminar ${d.nombre}?`, ok: 'Eliminar', peligro: true }).then(ok => {
    if (!ok) return;
    d.estado = 'cancelada';
    const s = sobreDeDeuda(d);
    if (s && s.guardado <= 0) state.sobres = state.sobres.filter(x => x.id !== s.id);
    else if (s) delete s.deudaId;
    state.deudas = state.deudas.filter(x => x.id !== deudaId);
    closeSheet('sheet-deuda-opciones'); save(); renderAll(); toast('Deuda eliminada');
  });
}

/* ---------- Pagar la cuota (envuelve pagarSobre de app.js) ---------- */
const pagarSobreOriginal = pagarSobre;
pagarSobre = function(sobreId){
  const sobre = state.sobres.find(s => s.id === sobreId);
  const deuda = sobre && sobre.deudaId && (state.deudas || []).find(d => d.id === sobre.deudaId);
  const antes = new Set(state.sobres.map(s => s.id));
  pagarSobreOriginal(sobreId);
  if (!deuda || sobre.estado !== 'pagado') return;
  deuda.cuotasPagadas = (deuda.cuotasPagadas || 0) + 1;
  deuda.proximoVencimiento = addMonthsStr(deuda.proximoVencimiento, 1, deuda.diaVencimiento);
  const renovado = state.sobres.find(s => !antes.has(s.id));
  const termino = deuda.cuotasTotal && deuda.cuotasPagadas >= deuda.cuotasTotal;
  if (termino){
    deuda.estado = 'pagada';
    if (renovado && renovado.guardado >= 0) state.sobres = state.sobres.filter(s => s.id !== renovado.id);
    toast(`🎉 Terminaste de pagar ${deuda.nombre}`);
  } else if (renovado){
    renovado.deudaId = deuda.id;
    renovado.fechaObjetivo = deuda.proximoVencimiento;
    delete renovado.diaMes;
  }
  save(); renderAll();
};

/* ---------- Pantalla de inicio ---------- */
function deudaCardHTML(d){
  const rest = cuotasRestantes(d);
  const pend = deudaPendiente(d);
  const s = sobreDeDeuda(d);
  const dias = diffDays(todayStr(), d.proximoVencimiento);
  const vence = dias < 0 ? `<span style="color:var(--red)">venció hace ${-dias} día${dias === -1 ? '' : 's'}</span>`
    : dias === 0 ? '<span style="color:var(--amber)">vence hoy</span>' : `vence ${fechaCorta(d.proximoVencimiento)}`;
  // La cuota del mes es un sobre: acá se ve y se le aporta, sin repetirla en la lista de sobres.
  let cuota = '';
  if (s){
    const c = sobreCalc(s);
    const pct = Math.max(0, Math.min(100, Math.round((s.guardado / s.monto) * 100)));
    const estadoHoy = c.vencido ? '' : !isIncomeDayToday() ? 'hoy no hace falta'
      : c.cubiertoHoy ? '<span style="color:var(--green)">✓ hoy cubierto</span>' : c.minimoHoy > 0 ? 'hoy ' + fmt(c.minimoHoy) : '';
    const extra = [];
    if (typeof minimoSubio === "function" && minimoSubio(c)) extra.push('<span style="color:var(--amber)">venís atrasado, hoy toca más</span>');
    if (s.guardado < 0) extra.push(`<span style="color:var(--red)">arrastra ${fmt(-s.guardado)} de déficit</span>`);
    const lista = s.guardado >= s.monto;
    cuota = `<div class="cuota-mes">
      <div class="progress-row"><span>Cuota: <b>${fmt(Math.max(0, s.guardado))}</b> de ${fmt(s.monto)}</span><span>${estadoHoy}</span></div>
      <div class="progress"><div class="fill ${c.vencido ? 'danger' : ''}" style="width:${pct}%"></div></div>
      ${extra.length ? `<div class="faltante-row">${extra.join(' · ')}</div>` : ''}
      <div class="card-actions">
        ${botonRetirar(s)}
        ${c.vencido || lista ? '' : `<button onclick="abrirAportar('${s.id}')">${c.cubiertoHoy ? 'Aportar de más' : 'Aportar'}</button>`}
        ${lista ? `<button class="primary" onclick="pedirPagarSobre('${s.id}')">Pagar cuota</button>` : c.vencido ? `<button onclick="abrirAportar('${s.id}')">Aportar</button><button onclick="pedirPagarSobre('${s.id}')">Pagar igual</button>` : ''}
      </div>
    </div>`;
  }
  return `
  <div class="card deuda-card" data-deuda="${d.id}">
    <div class="card-top">
      <div class="card-left">
        <div class="icon-box" style="background:var(--red-bg); color:var(--red)">💳</div>
        <div>
          <div class="card-name">${escHtml(d.nombre)}</div>
          <div class="card-sub">${d.acreedor ? escHtml(d.acreedor) + ' · ' : ''}${vence}</div>
        </div>
      </div>
      <button onclick="abrirOpcionesDeuda('${d.id}')" aria-label="Opciones de la deuda">⋮</button>
    </div>
    ${d.cuotasTotal ? `<div class="faltante-row" style="margin-top:0">${d.cuotasPagadas || 0} de ${d.cuotasTotal} cuotas · quedan ${fmt(pend)}</div>` : ''}
    ${cuota}
  </div>`;
}
function renderDeudas(){
  const box = document.getElementById('home-deudas');
  const tit = document.getElementById('home-deudas-titulo');
  if (!box) return;
  const ds = deudasActivas().sort((a, b) => a.proximoVencimiento.localeCompare(b.proximoVencimiento));
  const total = ds.reduce((a, d) => a + (deudaPendiente(d) || 0), 0);
  tit.textContent = ds.length ? `Deudas · ${fmt(total)} pendiente` : 'Deudas';
  box.innerHTML = ds.length ? ds.map(deudaCardHTML).join('')
    : `<div class="empty">Sin deudas. Tocá + → Deuda en cuotas para sumar una tarjeta o Go Cuotas.</div>`;
  const hoy = document.getElementById('home-hoy');
  if (hoy){
    const pend = pendienteGuardarHoy();
    hoy.textContent = fmt(podesGastarHoy());
    const haySobres = state.sobres.some(x => x.estado === 'activo');
    const sub = document.getElementById('home-hoy-sub');
    const meta = minimoHoyTotal();
    sub.classList.toggle('ok', haySobres && pend <= 0 && meta > 0 && isIncomeDayToday());
    sub.innerHTML = !haySobres ? 'Sin sobres todavía'
      : !isIncomeDayToday() ? 'Hoy no trabajás'
      : pend > 0 ? 'Libre menos lo que falta guardar hoy'
      : meta > 0 ? '✓ Hoy ya guardaste lo tuyo' : 'Hoy no hace falta guardar';
    // Barra fina: cuánto del "guardar hoy" ya está hecho.
    const meter = document.getElementById('home-hoy-meter');
    if (meter){
      meter.hidden = !(haySobres && meta > 0 && isIncomeDayToday());
      meter.firstElementChild.style.width = meta > 0 ? Math.round(Math.max(0, Math.min(1, 1 - pend / meta)) * 100) + '%' : '0';
    }
    hoy.classList.toggle('negativo', podesGastarHoy() < 0);
    const minEl = document.getElementById('home-min');
    if (minEl) minEl.textContent = !isIncomeDayToday() || meta <= 0 ? '—' : pend > 0 ? fmt(pend) : '✓ listo';
  }
}
const renderAllOriginal = renderAll;
renderAll = function(){ renderAllOriginal(); renderDeudas(); };
renderDeudas();

/* ---------- Ingresos de Cortly por mes y por día (solo lectura) ----------
 * Lee la vista cortly_ingresos_dia de Supabase: incluye los cobros históricos
 * (anteriores a activar Cortly) y los nuevos. No toca saldos ni sobres.
 */
let cortlyHistDias = [];
let cortlyHistMesAbierto = null;
const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];

async function abrirCortlyHist(){
  openSheet('sheet-cortly-hist');
  const box = document.getElementById('ch-contenido');
  if (!cloudUser){ box.innerHTML = `<div class="empty">Iniciá sesión para ver tus ingresos de Cortly.</div>`; return; }
  box.innerHTML = `<div class="empty">Cargando…</div>`;
  const { data, error } = await sb.from('cortly_ingresos_dia').select('fecha, cortes, total, propinas, efectivo, digital').order('fecha', { ascending: false }).limit(5000);
  if (error){ box.innerHTML = `<div class="empty">No se pudo cargar: ${escHtml(error.message)}</div>`; return; }
  cortlyHistDias = data.map(d => ({ ...d, total: Number(d.total), propinas: Number(d.propinas || 0), efectivo: Number(d.efectivo || 0), digital: Number(d.digital || 0) }));
  cortlyHistMesAbierto = cortlyHistDias.length ? cortlyHistDias[0].fecha.slice(0, 7) : null;
  renderCortlyHist();
}
function toggleCortlyMes(mk){ cortlyHistMesAbierto = cortlyHistMesAbierto === mk ? null : mk; renderCortlyHist(); }

function renderCortlyHist(){
  const box = document.getElementById('ch-contenido');
  if (!cortlyHistDias.length){
    box.innerHTML = `<div class="empty">Todavía no hay cobros. Se cargan cuando activás Ingresos de Cortly.</div>`;
    return;
  }
  const meses = {};
  for (const d of cortlyHistDias){
    const mk = d.fecha.slice(0, 7);
    const m = meses[mk] ||= { mk, dias: [], total: 0, cortes: 0, propinas: 0, efectivo: 0, digital: 0 };
    m.dias.push(d); m.total += d.total; m.cortes += d.cortes; m.propinas += d.propinas; m.efectivo += d.efectivo; m.digital += d.digital;
  }
  const lista = Object.values(meses).sort((a, b) => b.mk.localeCompare(a.mk));
  const totalAnio = lista.filter(m => m.mk.startsWith(todayStr().slice(0, 4))).reduce((a, m) => a + m.total, 0);
  let html = `<p class="helper" style="margin-top:0">Total ${todayStr().slice(0, 4)}: <b>${fmt(totalAnio)}</b> · no afecta tus saldos</p>`;
  for (const m of lista){
    const [y, mo] = m.mk.split('-');
    const abierto = cortlyHistMesAbierto === m.mk;
    const promedio = m.total / m.dias.length;
    html += `<div class="day-block">
      <div class="list-row" style="cursor:pointer" onclick="toggleCortlyMes('${m.mk}')">
        <div>
          <div class="l-name">${abierto ? '▾' : '▸'} ${MESES[Number(mo) - 1].replace(/^./, c => c.toUpperCase())} ${y}</div>
          <div class="l-sub">${m.cortes} cortes · ${m.dias.length} días trabajados · promedio ${fmt(promedio)} por día</div>
          <div class="l-sub">Efectivo ${fmt(m.efectivo)} · Digital ${fmt(m.digital)}${m.propinas ? ' · Propinas ' + fmt(m.propinas) : ''}</div>
        </div>
        <div class="l-right"><span style="color:var(--green); font-weight:600">${fmt(m.total)}</span></div>
      </div>
      ${abierto ? m.dias.map(d => `
        <div class="list-row" style="padding-left:14px">
          <div><div class="l-name" style="font-weight:400">${diaLabel(d.fecha)}</div>
            <div class="l-sub">${d.cortes} corte${d.cortes === 1 ? '' : 's'} · Ef ${fmt(d.efectivo)} · Dig ${fmt(d.digital)}</div></div>
          <div class="l-right"><span>${fmt(d.total)}</span></div>
        </div>`).join('') : ''}
    </div>`;
  }
  box.innerHTML = html;
}

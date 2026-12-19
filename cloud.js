/* ---------- Cuenta online (Supabase) ----------
 * La app sigue funcionando igual con localStorage. Si iniciás sesión:
 * - Cada save() compara el estado con la última versión sincronizada y sube
 *   solo las diferencias (cuentas, categorías, sobres, deudas, movimientos).
 * - Borrar un movimiento en la app lo ANULA en la nube: el historial no se pierde.
 * - Después de subir, baja todo de la nube (ahí también llegan los cobros de Cortly).
 * - La primera vez, si la nube está vacía, sube lo que hay en el teléfono.
 */
const SB_URL = 'https://qsauayznayzxeaapstio.supabase.co';
const SB_KEY = 'sb_publishable_Wy_Vfb46w7SH3PKrLkDcHw_Qvsg6OG8'; // clave pública, protegida por RLS
const CLOUD_KEY = 'sobres_cloud_v1';
// Partes del estado que no tienen tabla propia: viajan en ajustes.datos.
const AJUSTES_EXTRA = ['diasSinIngreso', 'deficits', 'reparto', 'cuentasInfo'];
function ajustesExtra(){ const d = {}; AJUSTES_EXTRA.forEach(k => { if (state[k] !== undefined) d[k] = state[k]; }); return d; }

const sb = (typeof supabase !== 'undefined') ? supabase.createClient(SB_URL, SB_KEY) : null;
let cloudUser = null;
let cloud = loadCloud();
let cloudSyncing = false, cloudDirty = false, cloudTimer = null, localChanges = 0;
let cloudStatus = { estado: 'local', detalle: '' };

function loadCloud(){
  try { return JSON.parse(localStorage.getItem(CLOUD_KEY)) || null; } catch(e){ return null; }
}
function saveCloud(){ localStorage.setItem(CLOUD_KEY, JSON.stringify(cloud)); }
function emptyCloud(userId){
  return { userId, snapshot: null, ids: { cuentas:{}, categorias:{}, sobres:{}, deudas:{}, mov:{} } };
}
function clone(x){ return JSON.parse(JSON.stringify(x)); }
function setCloudStatus(estado, detalle){
  cloudStatus = { estado, detalle: detalle || '' };
  if (typeof renderCloud === 'function') renderCloud();
}

/* ---------- Mapeos ---------- */
// Qué cuenta resta (origen) y cuál suma (destino) cada tipo de movimiento.
function movCuentas(m){
  switch (m.tipo){
    case 'ingreso': case 'ajuste': return { mas: m.cuentaId, menos: null, origen: m.cuentaId, destino: null };
    case 'gasto': case 'pago_deuda': return { mas: null, menos: m.cuentaId, origen: m.cuentaId, destino: null };
    case 'transferencia': return { mas: m.destinoId, menos: m.origenId, origen: m.origenId, destino: m.destinoId };
    case 'aporte': return { mas: m.reservaCuentaId, menos: m.origenCuentaId, origen: m.origenCuentaId, destino: m.reservaCuentaId };
    case 'retiro_sobre': return { mas: m.destinoCuentaId, menos: m.reservaCuentaId, origen: m.reservaCuentaId, destino: m.destinoCuentaId };
    case 'pago_sobre': return { mas: null, menos: m.reservaCuentaId, origen: m.reservaCuentaId, destino: null };
    default: return { mas: null, menos: null, origen: null, destino: null };
  }
}
function efectoEnCuenta(movs, cuentaId){
  let t = 0;
  for (const m of movs){
    const c = movCuentas(m);
    if (c.mas === cuentaId) t += m.monto;
    if (c.menos === cuentaId) t -= m.monto;
  }
  return t;
}
function invertir(map){ const r = {}; for (const k in map) r[map[k]] = k; return r; }

function movToRow(m, origen){
  const ids = cloud.ids, c = movCuentas(m);
  return {
    user_id: cloudUser.id,
    tipo: m.tipo, fecha: m.fecha, hora: m.hora || null, monto: m.monto,
    cuenta_id: ids.cuentas[c.origen] || null,
    cuenta_destino_id: ids.cuentas[c.destino] || null,
    categoria_id: ids.categorias[m.catId] || null,
    sobre_id: ids.sobres[m.sobreId] || null,
    deuda_id: ids.deudas[m.deudaId] || null,
    descripcion: m.descripcion || null,
    origen, origen_ref: m.id,
    datos: { app: m },
  };
}
function sobreToRow(s, orden){
  return {
    user_id: cloudUser.id, legacy_id: s.id, nombre: s.nombre, icon: s.icon || null,
    monto: s.monto || 0, fecha_objetivo: s.fechaObjetivo || null, recurrencia: s.recurrencia || 'unica',
    dia_mes: s.diaMes || null, cuenta_id: cloud.ids.cuentas[s.cuentaId] || null,
    guardado: s.guardado || 0, estado: s.estado || 'activo', creado_en: s.creadoEn || todayStr(),
    orden, datos: { app: s },
  };
}
function deudaToRow(d){
  return {
    user_id: cloudUser.id, legacy_id: d.id, nombre: d.nombre, acreedor: d.acreedor || null,
    tipo: d.tipo || 'cuotas', monto_total: d.montoTotal ?? null, monto_cuota: d.montoCuota || 0,
    cuotas_total: d.cuotasTotal || null, cuotas_pagadas: d.cuotasPagadas || 0,
    dia_vencimiento: d.diaVencimiento || null, proximo_vencimiento: d.proximoVencimiento || null,
    estado: d.estado || 'activa', notas: d.notas || null, datos: { app: d },
  };
}

/* ---------- Subir cambios ---------- */
async function q(promise){
  const { data, error } = await promise;
  if (error) throw new Error(error.message);
  return data;
}

async function cloudPush(){
  const S = cloud.snapshot;                 // última versión sincronizada (null = primera vez)
  const ids = cloud.ids;
  const uid_ = cloudUser.id;
  const antes = S || { cuentas: [], categorias: [], categoriasIngreso: [], sobres: [], deudas: [], movimientos: [] };
  const movIdsAntes = new Set(antes.movimientos.map(m => m.id));
  const movIdsAhora = new Set(state.movimientos.map(m => m.id));
  const nuevosMov = state.movimientos.filter(m => !movIdsAntes.has(m.id));
  const borradosMov = antes.movimientos.filter(m => !movIdsAhora.has(m.id));

  // Saldos tocados a mano (sin movimiento): se registran como "ajuste" para que el historial cierre.
  if (S){
    for (const c of state.cuentas){
      const prev = antes.cuentas.find(x => x.id === c.id);
      if (!prev) continue;
      const esperado = prev.saldo + efectoEnCuenta(nuevosMov, c.id) - efectoEnCuenta(borradosMov, c.id);
      const diff = Math.round((c.saldo - esperado) * 100) / 100;
      if (Math.abs(diff) >= 0.01){
        const m = { id: uid(), tipo: 'ajuste', fecha: todayStr(), hora: nowDatetimeLocal().split('T')[1],
                    cuentaId: c.id, cuentaNombre: c.nombre, monto: diff };
        state.movimientos.push(m); nuevosMov.push(m);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      }
    }
  }

  // Cuentas
  const cuentasPrev = Object.fromEntries(antes.cuentas.map((c,i) => [c.id, { ...c, orden: i }]));
  for (const [i, c] of state.cuentas.entries()){
    if (!ids.cuentas[c.id]){
      const saldoInicial = Math.round((c.saldo - efectoEnCuenta(state.movimientos, c.id)) * 100) / 100;
      const row = await q(sb.from('cuentas').upsert({ user_id: uid_, legacy_id: c.id, nombre: c.nombre, funcion: c.funcion || null, orden: i, saldo_inicial: saldoInicial, archivada_at: null },
        { onConflict: 'user_id,legacy_id' }).select('id').single());
      ids.cuentas[c.id] = row.id;
    } else {
      const p = cuentasPrev[c.id];
      if (!p || p.nombre !== c.nombre || p.orden !== i || (p.funcion || null) !== (c.funcion || null))
        await q(sb.from('cuentas').update({ nombre: c.nombre, funcion: c.funcion || null, orden: i, archivada_at: null }).eq('id', ids.cuentas[c.id]));
    }
  }
  for (const c of antes.cuentas){
    if (!state.cuentas.some(x => x.id === c.id) && ids.cuentas[c.id])
      await q(sb.from('cuentas').update({ archivada_at: new Date().toISOString() }).eq('id', ids.cuentas[c.id]));
  }

  // Categorías (gasto e ingreso)
  const cats = [
    ...state.categorias.map((c,i) => ({ ...c, tipo: 'gasto', orden: i })),
    ...state.categoriasIngreso.map((c,i) => ({ ...c, tipo: 'ingreso', orden: i })),
  ];
  const catsPrev = [
    ...antes.categorias.map((c,i) => ({ ...c, tipo: 'gasto', orden: i })),
    ...(antes.categoriasIngreso || []).map((c,i) => ({ ...c, tipo: 'ingreso', orden: i })),
  ];
  const catsCambiadas = cats.filter(c => {
    const p = catsPrev.find(x => x.id === c.id);
    return !ids.categorias[c.id] || !p || p.nombre !== c.nombre || p.icon !== c.icon || p.orden !== c.orden;
  });
  if (catsCambiadas.length){
    const rows = await q(sb.from('categorias').upsert(catsCambiadas.map(c => ({
      user_id: uid_, legacy_id: c.id, tipo: c.tipo, nombre: c.nombre, icon: c.icon || null, orden: c.orden, archivada_at: null,
    })), { onConflict: 'user_id,legacy_id' }).select('id, legacy_id'));
    rows.forEach(r => { ids.categorias[r.legacy_id] = r.id; });
  }
  const catsBorradas = catsPrev.filter(c => !cats.some(x => x.id === c.id) && ids.categorias[c.id]);
  if (catsBorradas.length)
    await q(sb.from('categorias').update({ archivada_at: new Date().toISOString() }).in('id', catsBorradas.map(c => ids.categorias[c.id])));

  // Sobres
  const sobresCambiados = state.sobres.map((s,i) => [s,i]).filter(([s,i]) => {
    const p = antes.sobres.findIndex(x => x.id === s.id);
    return !ids.sobres[s.id] || p !== i || JSON.stringify(antes.sobres[p]) !== JSON.stringify(s);
  });
  if (sobresCambiados.length){
    const rows = await q(sb.from('sobres').upsert(sobresCambiados.map(([s,i]) => sobreToRow(s, i)),
      { onConflict: 'user_id,legacy_id' }).select('id, legacy_id'));
    rows.forEach(r => { ids.sobres[r.legacy_id] = r.id; });
  }
  const sobresBorrados = antes.sobres.filter(s => !state.sobres.some(x => x.id === s.id) && ids.sobres[s.id]);
  if (sobresBorrados.length){
    await q(sb.from('sobres').delete().in('id', sobresBorrados.map(s => ids.sobres[s.id])));
    sobresBorrados.forEach(s => delete ids.sobres[s.id]);
  }

  // Deudas
  const deudas = state.deudas || [], deudasPrev = antes.deudas || [];
  const deudasCambiadas = deudas.filter(d => !ids.deudas[d.id] ||
    JSON.stringify(deudasPrev.find(x => x.id === d.id)) !== JSON.stringify(d));
  if (deudasCambiadas.length){
    const rows = await q(sb.from('deudas').upsert(deudasCambiadas.map(deudaToRow),
      { onConflict: 'user_id,legacy_id' }).select('id, legacy_id'));
    rows.forEach(r => { ids.deudas[r.legacy_id] = r.id; });
  }
  const deudasBorradas = deudasPrev.filter(d => !deudas.some(x => x.id === d.id) && ids.deudas[d.id]);
  if (deudasBorradas.length){
    await q(sb.from('deudas').update({ estado: 'cancelada' }).in('id', deudasBorradas.map(d => ids.deudas[d.id])));
  }

  // Movimientos nuevos
  if (nuevosMov.length){
    const origen = S ? 'manual' : 'migracion';
    const rows = await q(sb.from('movimientos').upsert(nuevosMov.map(m => movToRow(m, origen)),
      { onConflict: 'user_id,origen,origen_ref', ignoreDuplicates: true }).select('id, origen_ref'));
    rows.forEach(r => { ids.mov[r.origen_ref] = r.id; });
  }
  // Movimientos borrados en la app → anulados en la nube
  // (con el motivo que se cargó al anular, si hay)
  for (const m of borradosMov){
    if (!ids.mov[m.id]) continue;
    const a = (state.anulados || []).find(x => x.id === m.id);
    await q(sb.from('movimientos').update({ anulado_at: a?.anuladoEn || new Date().toISOString(),
      anulado_motivo: a?.motivoAnulacion || 'Eliminado desde la app' }).eq('id', ids.mov[m.id]));
  }

  // Ajustes
  await q(sb.from('ajustes').upsert({ user_id: uid_, dias_ingreso: state.diasIngreso, datos: ajustesExtra(),
    ...(S ? {} : { migrado_local_at: new Date().toISOString() }) }, { onConflict: 'user_id' }));

  cloud.snapshot = clone(state);
  saveCloud();
}

/* ---------- Bajar todo de la nube ---------- */
async function cloudPull(){
  const [cuentas, saldos, categorias, sobres, deudas, movs, ajustes, anuladosRows] = await Promise.all([
    q(sb.from('cuentas').select('*').is('archivada_at', null).order('orden')),
    q(sb.from('cuentas_saldo').select('id, saldo')),
    q(sb.from('categorias').select('*').is('archivada_at', null).order('orden')),
    q(sb.from('sobres').select('*').order('orden')),
    q(sb.from('deudas').select('*').neq('estado', 'cancelada').order('created_at')),
    q(sb.from('movimientos').select('*').is('anulado_at', null).eq('historico', false).order('fecha').order('hora').limit(20000)),
    q(sb.from('ajustes').select('*').maybeSingle()),
    q(sb.from('movimientos').select('*').not('anulado_at', 'is', null).order('anulado_at', { ascending: false }).limit(1000)),
  ]);
  const ids = { cuentas:{}, categorias:{}, sobres:{}, deudas:{}, mov:{} };
  const appId = (r) => r.legacy_id || r.id;
  cuentas.forEach(r => ids.cuentas[appId(r)] = r.id);
  categorias.forEach(r => ids.categorias[appId(r)] = r.id);
  sobres.forEach(r => ids.sobres[appId(r)] = r.id);
  deudas.forEach(r => ids.deudas[appId(r)] = r.id);
  const cuentaApp = invertir(ids.cuentas), catApp = invertir(ids.categorias), sobreApp = invertir(ids.sobres), deudaApp = invertir(ids.deudas);
  const saldoDe = Object.fromEntries(saldos.map(s => [s.id, Number(s.saldo)]));
  const nombreCuenta = Object.fromEntries(cuentas.map(c => [c.id, c.nombre]));
  const nombreCat = Object.fromEntries(categorias.map(c => [c.id, c.nombre]));

  const nuevo = defaultState();
  nuevo.cuentas = cuentas.map(r => ({ id: appId(r), nombre: r.nombre, saldo: saldoDe[r.id] ?? Number(r.saldo_inicial),
    ...(r.funcion ? { funcion: r.funcion } : {}) }));
  nuevo.categorias = categorias.filter(r => r.tipo === 'gasto').map(r => ({ id: appId(r), nombre: r.nombre, icon: r.icon }));
  nuevo.categoriasIngreso = categorias.filter(r => r.tipo === 'ingreso').map(r => ({ id: appId(r), nombre: r.nombre, icon: r.icon }));
  nuevo.sobres = sobres.map(r => {
    const s = { ...(r.datos?.app || {}) };
    Object.assign(s, {
      id: appId(r), nombre: r.nombre, icon: r.icon, monto: Number(r.monto), fechaObjetivo: r.fecha_objetivo,
      recurrencia: r.recurrencia, cuentaId: cuentaApp[r.cuenta_id] || null, guardado: Number(r.guardado),
      estado: r.estado, creadoEn: r.creado_en,
    });
    if (r.dia_mes) s.diaMes = r.dia_mes; else delete s.diaMes;
    return s;
  });
  nuevo.deudas = deudas.map(r => ({
    ...(r.datos?.app || {}),
    id: appId(r), nombre: r.nombre, acreedor: r.acreedor, tipo: r.tipo,
    montoTotal: r.monto_total == null ? null : Number(r.monto_total), montoCuota: Number(r.monto_cuota),
    cuotasTotal: r.cuotas_total, cuotasPagadas: r.cuotas_pagadas, diaVencimiento: r.dia_vencimiento,
    proximoVencimiento: r.proximo_vencimiento, estado: r.estado, notas: r.notas,
  }));
  nuevo.movimientos = movs.map(r => {
    const id = r.origen === 'cortly' ? r.id : (r.origen_ref || r.id);
    ids.mov[id] = r.id;
    if (r.datos?.app) return { ...r.datos.app, id };
    // Movimientos creados fuera de la app (ej: cobros de Cortly)
    return {
      id, tipo: r.tipo, fecha: r.fecha, hora: r.hora ? r.hora.slice(0,5) : '',
      cuentaId: cuentaApp[r.cuenta_id] || null, cuentaNombre: nombreCuenta[r.cuenta_id] || '',
      catId: catApp[r.categoria_id] || null, catNombre: nombreCat[r.categoria_id] || '',
      sobreId: sobreApp[r.sobre_id] || null, deudaId: deudaApp[r.deuda_id] || null,
      monto: Number(r.monto), descripcion: r.descripcion || '', metodo: r.metodo || '', origen: r.origen,
    };
  });
  nuevo.anulados = anuladosRows.map(r => ({
    ...(r.datos?.app || { tipo: r.tipo, fecha: r.fecha, hora: r.hora ? r.hora.slice(0,5) : '', monto: Number(r.monto),
      descripcion: r.descripcion || '', origen: r.origen, cuentaNombre: nombreCuenta[r.cuenta_id] || '' }),
    id: r.origen === 'cortly' ? r.id : (r.origen_ref || r.id),
    anuladoEn: r.anulado_at, motivoAnulacion: r.anulado_motivo || '',
  }));
  if (ajustes?.dias_ingreso) nuevo.diasIngreso = ajustes.dias_ingreso;
  AJUSTES_EXTRA.forEach(k => { if (ajustes?.datos && ajustes.datos[k] !== undefined) nuevo[k] = ajustes.datos[k]; });
  return { nuevo, ids };
}

/* ---------- Ciclo de sincronización ---------- */
async function cloudSync(){
  if (!sb || !cloudUser) return;
  if (cloudSyncing){ cloudDirty = true; return; }
  cloudSyncing = true; cloudDirty = false;
  setCloudStatus('sincronizando');
  try {
    if (!cloud || cloud.userId !== cloudUser.id) cloud = emptyCloud(cloudUser.id);

    if (!cloud.snapshot){
      // Primera vez en este dispositivo. Copia de seguridad de lo local, por las dudas.
      if (!localStorage.getItem('sobres_backup_antes_nube'))
        localStorage.setItem('sobres_backup_antes_nube', JSON.stringify({ fecha: new Date().toISOString(), state }));
      // ¿Ya se subieron datos a esta cuenta desde algún dispositivo? (se marca al final de una subida completa)
      const aj = await q(sb.from('ajustes').select('migrado_local_at').maybeSingle());
      if (!aj?.migrado_local_at){
        await cloudPush(); // migración: sube lo que hay en el teléfono (se puede reintentar sin duplicar)
      }
      // si ya había datos en la nube, la nube manda y se baja abajo
    } else {
      await cloudPush();
    }

    const cambiosAntes = localChanges;
    const { nuevo, ids } = await cloudPull();
    if (localChanges !== cambiosAntes || cloudDirty){
      cloudDirty = true; // hubo cambios mientras bajaba: se vuelve a sincronizar
    } else {
      state = nuevo;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      cloud.ids = ids;
      cloud.snapshot = clone(state);
      saveCloud();
      renderAll();
      if (document.getElementById('screen-ajustes')?.classList.contains('active')) renderAjustes();
    }
    setCloudStatus('ok', new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }));
  } catch (e){
    console.error('Sync', e);
    setCloudStatus('error', navigator.onLine ? (e.message || String(e)) : 'Sin conexión, se reintenta solo');
  } finally {
    cloudSyncing = false;
    if (cloudDirty) setTimeout(cloudSync, 500);
  }
}
function cloudOnSave(){
  localChanges++;
  if (!cloudUser) return;
  clearTimeout(cloudTimer);
  cloudTimer = setTimeout(cloudSync, 800);
}

/* ---------- Sesión ---------- */
async function cloudInit(){
  if (!sb){ setCloudStatus('local', 'Sin conexión al servicio'); return; }
  sb.auth.onAuthStateChange((evento, session) => {
    const antes = cloudUser?.id;
    cloudUser = session?.user || null;
    if (cloudUser && cloudUser.id !== antes) setTimeout(cloudSync, 0);
    if (!cloudUser) setCloudStatus('local');
    if (typeof renderCloud === 'function') renderCloud();
  });
  window.addEventListener('online', () => cloudSync());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) cloudSync(); });
  setInterval(() => { if (!document.hidden) cloudSync(); }, 5 * 60 * 1000);
}

async function cloudEntrar(crear){
  const email = document.getElementById('cl-email').value.trim();
  const password = document.getElementById('cl-pass').value;
  if (!email || password.length < 8){ toast('Ingresá tu mail y una contraseña de 8+ caracteres'); return; }
  const btns = document.querySelectorAll('#cloud-box button'); btns.forEach(b => b.disabled = true);
  try {
    if (crear){
      const { data, error } = await sb.auth.signUp({ email, password,
        options: { emailRedirectTo: location.origin + location.pathname } });
      if (error) throw error;
      if (!data.session) toast('Te mandamos un mail para confirmar la cuenta. Confirmala y después entrá.');
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      toast('Sesión iniciada, sincronizando…');
    }
  } catch (e){
    toast(traducirError(e.message));
  } finally { btns.forEach(b => b.disabled = false); }
}
function traducirError(msg){
  if (/Invalid login/i.test(msg)) return 'Mail o contraseña incorrectos';
  if (/not confirmed/i.test(msg)) return 'Falta confirmar el mail (revisá tu correo)';
  if (/already registered/i.test(msg)) return 'Ese mail ya tiene cuenta, tocá Entrar';
  return msg;
}
async function cloudSalir(){
  if (!(await confirmar('Tus datos quedan en la nube y en este teléfono.', { titulo: '¿Cerrar sesión?', ok: 'Cerrar sesión' }))) return;
  await sb.auth.signOut();
  cloud = null; localStorage.removeItem(CLOUD_KEY);
  renderCloud();
}

/* ---------- Ingresos de Cortly ---------- */
async function cortlyCargarConfig(){
  if (!cloudUser) return null;
  const { data } = await sb.from('cortly_sync').select('*').maybeSingle();
  return data;
}
async function cortlyGuardar(){
  const ids = cloud?.ids?.cuentas || {};
  const ef = document.getElementById('co-efectivo').value;
  const dg = document.getElementById('co-digital').value;
  const cat = document.getElementById('co-cat').value;
  const activo = document.getElementById('co-activo').checked;
  if (!ids[ef] || !ids[dg]){ toast('Esperá a que termine de sincronizar y probá de nuevo'); return; }
  try {
    await q(sb.from('cortly_sync').upsert({
      user_id: cloudUser.id, activo,
      cuenta_efectivo_id: ids[ef], cuenta_digital_id: ids[dg],
      categoria_id: (cloud.ids.categorias || {})[cat] || null,
    }, { onConflict: 'user_id' }));
    toast(activo ? 'Listo: los cobros de Cortly van a entrar solos' : 'Importación de Cortly pausada');
    if (activo) await cortlySincronizarAhora();
    renderCloud();
  } catch (e){ toast(e.message); }
}
async function cortlySincronizarAhora(){
  setCloudStatus('sincronizando', 'Trayendo cobros de Cortly…');
  const { data, error } = await sb.functions.invoke('cortly-sync', { body: {} });
  if (error){ setCloudStatus('error', 'Cortly: ' + error.message); return; }
  const r = data?.resultados?.[0];
  if (r && !r.ok) setCloudStatus('error', 'Cortly: ' + r.error);
  else if (r) toast((r.importados ? `${r.importados} cobro(s) nuevos de Cortly` : 'No hay cobros nuevos en Cortly')
    + (r.historicos ? ` · ${r.historicos} cobros anteriores guardados como historial` : ''));
  await cloudSync();
}

/* ---------- Pantalla (en Ajustes) ---------- */
async function renderCloud(){
  const box = document.getElementById('cloud-box');
  if (!box) return;
  if (!sb){ box.innerHTML = `<p class="helper">No se pudo cargar el servicio online.</p>`; return; }
  if (!cloudUser){
    box.innerHTML = `
      <p class="helper">Respaldo en la nube y cobros de Cortly automáticos.</p>
      <label for="cl-email" style="margin-top:10px">Mail</label><input id="cl-email" type="email" autocomplete="email">
      <label for="cl-pass">Contraseña</label><input id="cl-pass" type="password" autocomplete="current-password">
      <div style="display:flex; gap:8px; margin-top:14px">
        <button class="primary" style="flex:1" onclick="cloudEntrar(false)">Entrar</button>
        <button class="ghost" style="flex:1" onclick="cloudEntrar(true)">Crear cuenta</button>
      </div>`;
    return;
  }
  const est0 = cloudStatus.estado === 'ok' ? `✓ Sincronizado ${cloudStatus.detalle}`
    : cloudStatus.estado === 'sincronizando' ? `Sincronizando… ${cloudStatus.detalle}`
    : cloudStatus.estado === 'error' ? `⚠ ${cloudStatus.detalle}` : '';
  const est = escHtml(est0);
  const opt = (list, sel) => list.map(x => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${x.icon ? escHtml(x.icon) + ' ' : ''}${escHtml(x.nombre)}</option>`).join('');
  const cfg = await cortlyCargarConfig();
  const ids = cloud?.ids || { cuentas:{}, categorias:{} };
  const cuentaApp = invertir(ids.cuentas || {}), catApp = invertir(ids.categorias || {});
  const selEf = cfg ? cuentaApp[cfg.cuenta_efectivo_id] : (state.cuentas[0] || {}).id;
  const selDg = cfg ? cuentaApp[cfg.cuenta_digital_id] : (state.cuentas[1] || state.cuentas[0] || {}).id;
  const selCat = cfg ? catApp[cfg.categoria_id] : null;
  const ultima = cfg?.ultima_corrida_at ? new Date(cfg.ultima_corrida_at).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : 'todavía no';
  box.innerHTML = `
    <div class="ajuste-fila" style="margin-top:-6px"><span><b style="color:var(--text)">${escHtml(cloudUser.email)}</b><br><small>${est}</small></span></div>
    <div style="display:flex; gap:8px">
      <button class="ghost" style="flex:1" onclick="cloudSync()">Sincronizar</button>
      <button class="ghost" style="flex:1" onclick="cloudSalir()">Cerrar sesión</button>
    </div>
    <details class="mas" ${cfg ? '' : 'open'}>
    <summary>Cobros de Cortly${cfg ? (cfg.activo ? ' · activos' : ' · pausados') : ''}</summary>
    <p class="helper" style="margin-top:0">Cada cobro entra solo como ingreso (cada 15 min). Los fiados, cuando te los pagan. Lo anterior queda como historial.</p>
    <label>Cobros en efectivo van a</label><select id="co-efectivo">${opt(state.cuentas, selEf)}</select>
    <label>Transferencias, débito y QR van a</label><select id="co-digital">${opt(state.cuentas, selDg)}</select>
    <label>Categoría de ingreso (opcional)</label><select id="co-cat"><option value="">Sin categoría</option>${opt(state.categoriasIngreso, selCat)}</select>
    <label style="display:flex; align-items:center; gap:8px"><input type="checkbox" id="co-activo" style="width:auto" ${!cfg || cfg.activo ? 'checked' : ''}> Importar automáticamente</label>
    <button class="primary" style="width:100%; margin-top:10px" onclick="cortlyGuardar()">${cfg ? 'Guardar' : 'Activar'}</button>
    ${cfg ? `<button class="ghost" style="width:100%; margin-top:8px" onclick="cortlySincronizarAhora()">Traer cobros ahora</button>
    <button class="ghost" style="width:100%; margin-top:8px" onclick="abrirCortlyHist()">Ver ingresos por mes y por día</button>
    <p class="helper">Última revisión: ${ultima}${cfg.ultimo_error ? ' · ⚠ ' + escHtml(cfg.ultimo_error) : ''}</p>` : ''}
    </details>`;
}

cloudInit();

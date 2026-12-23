/* =====================================================================
   Sobres · selector de íconos de categorías
   Grilla vertical con pestañas y búsqueda. Los íconos son emojis (texto), así
   se guardan y sincronizan igual que siempre y salen también en los <select>.
   La lista (iconos.json) se arma con tools/iconos.js.
   ===================================================================== */
(function(){
  const KEY = 'cat-icon-sel';
  const $ = id => document.getElementById(id);
  let datos = null, pidiendo = null;
  let grupo = -1; // -1 = sugeridos

  const normal = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const palabras = t => normal(t).split(/[^a-z0-9ñ]+/).filter(Boolean);

  function cargar(){
    if (datos) return Promise.resolve();
    if (!pidiendo){
      pidiendo = fetch('./iconos.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(j => {
        datos = j.grupos.map(g => ({ ...g, iconos: g.iconos.map(([ic, label, extra]) => ({ ic, label, nombre: palabras(label), claves: extra.split(' ') })) }));
      }).catch(() => {}).finally(() => { pidiendo = null; }); // sin conexión quedan los sugeridos; se reintenta al reabrir
    }
    return pidiendo;
  }

  /* Cada palabra buscada tiene que ser el comienzo de alguna del ícono; gana la coincidencia exacta. */
  function buscar(texto){
    const q = palabras(texto);
    if (!q.length || !datos) return [];
    const hallados = [];
    datos.forEach(g => g.iconos.forEach(i => {
      let puntos = 0;
      for (const w of q){
        const p = i.claves.includes(w) || i.nombre.includes(w) ? 3 : [...i.nombre, ...i.claves].some(k => k.startsWith(w)) ? 1 : 0;
        if (!p) return;
        puntos += p + (i.nombre[0] === w ? 1 : 0);
      }
      hallados.push({ i, puntos });
    }));
    return hallados.sort((a, b) => b.puntos - a.puntos).map(h => h.i);
  }
  // Para el nombre de la categoría: alguna palabra entera (o su singular) tiene que coincidir.
  function porNombre(nombre){
    const vistos = new Map();
    palabras(nombre).filter(w => w.length > 2).forEach(w => {
      const formas = [w, w.replace(/s$/, ''), w.replace(/es$/, '')];
      buscar(formas[1]).concat(buscar(formas[2])).filter(i => formas.some(f => i.claves.includes(f) || i.nombre.includes(f))).forEach(i => vistos.set(i.ic, i));
    });
    return [...vistos.values()];
  }
  const etiqueta = ic => {
    for (const g of datos || []){ const i = g.iconos.find(x => x.ic === ic); if (i) return i.label; }
    return ic;
  };

  function sugeridos(){
    const sel = iconSelState[KEY];
    const deNombre = porNombre($('cat-nombre').value).slice(0, 12).map(i => i.ic);
    return [...new Set([sel, ...deNombre, '🛒', '🏪', '🍕', ...ICONS])].filter(Boolean);
  }
  function pintarElegido(){
    const sel = iconSelState[KEY];
    $('cat-elegido').textContent = sel || '';
    $('cat-icons').querySelectorAll('button').forEach(b => {
      const es = b.dataset.ic === sel;
      b.classList.toggle('sel', es); b.setAttribute('aria-pressed', es);
    });
  }
  function pintar(){
    const texto = $('cat-buscar').value.trim();
    const grilla = $('cat-icons');
    let lista;
    if (texto) lista = buscar(texto).slice(0, 120).map(i => i.ic);
    else if (grupo >= 0 && datos) lista = datos[grupo].iconos.map(i => i.ic);
    else lista = sugeridos();
    grilla.innerHTML = lista.length
      ? lista.map(ic => `<button type="button" data-ic="${escHtml(ic)}" aria-label="${escHtml(etiqueta(ic))}">${escHtml(ic)}</button>`).join('')
      : `<p>${datos ? 'Nada con ese nombre' : 'Sin conexión, probá después'}</p>`;
    grilla.scrollTop = 0;
    const tabs = $('cat-grupos');
    tabs.hidden = !!texto || !datos;
    if (datos) tabs.innerHTML = [{ nombre: 'Sugeridos', icono: '⭐' }, ...datos].map((g, n) =>
      `<button type="button" data-g="${n - 1}" class="${n - 1 === grupo ? 'sel' : ''}" aria-pressed="${n - 1 === grupo}" aria-label="${escHtml(g.nombre)}">${g.icono}</button>`).join('');
    pintarElegido();
  }

  const buildIconPickerBase = buildIconPicker;
  buildIconPicker = function(containerId){
    if (containerId !== 'cat-icons') return buildIconPickerBase.apply(this, arguments);
    pintar();
  };
  const sugerirIconoBase = sugerirIcono;
  sugerirIcono = function(inputId, containerId, key){
    if (key !== KEY) return sugerirIconoBase.apply(this, arguments);
    const nombre = $('cat-nombre').value;
    if (!iconElegido[KEY]){
      const mejor = porNombre(nombre)[0];
      iconSelState[KEY] = iconoSugerido(nombre) || (mejor && mejor.ic) || '📦';
    }
    if (grupo < 0 && !$('cat-buscar').value.trim()) pintar(); else pintarElegido();
    anotarBorrador();
  };

  $('cat-icons').addEventListener('click', e => {
    const b = e.target.closest('button[data-ic]');
    if (!b) return;
    iconSelState[KEY] = b.dataset.ic; iconElegido[KEY] = true;
    pintarElegido(); anotarBorrador();
  });
  $('cat-grupos').addEventListener('click', e => {
    const b = e.target.closest('button[data-g]');
    if (b){ grupo = Number(b.dataset.g); pintar(); }
  });
  $('cat-buscar').addEventListener('input', () => {
    if (datos) pintar(); else cargar().then(pintar);
  });
  $('cat-buscar').addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); e.target.blur(); } });

  /* ---------- Borrador: si la hoja se cierra sin crear (atrás, toque afuera), al reabrir sigue lo cargado ---------- */
  const BORRADOR_MS = 5 * 60 * 1000;
  let borrador = null;
  function anotarBorrador(){
    if (catEditandoId) return;
    const nombre = $('cat-nombre').value;
    borrador = nombre.trim() || iconElegido[KEY]
      ? { tipo: catCreateMode, nombre, icon: iconSelState[KEY], elegido: !!iconElegido[KEY], ts: Date.now() } : null;
  }
  const fillSheetExtrasBase = fillSheetExtras;
  fillSheetExtras = function(id){
    if (id === 'sheet-categoria'){ $('cat-buscar').value = ''; grupo = -1; }
    fillSheetExtrasBase.apply(this, arguments);
    if (id !== 'sheet-categoria') return;
    if (!catEditandoId && borrador && borrador.tipo === catCreateMode && Date.now() - borrador.ts < BORRADOR_MS){
      $('cat-nombre').value = borrador.nombre;
      iconSelState[KEY] = borrador.icon; iconElegido[KEY] = borrador.elegido;
    }
    pintar(); // con el nombre ya puesto
    if (!datos) cargar().then(() => { if (datos && $(id).classList.contains('open')) pintar(); });
  };
  const crearCategoriaBase = crearCategoria;
  crearCategoria = function(){
    const creando = !catEditandoId && $('cat-nombre').value.trim();
    crearCategoriaBase.apply(this, arguments);
    if (creando) borrador = null;
  };

  /* ---------- Teclado del celular: la hoja sube para que los resultados no queden tapados ---------- */
  const vv = window.visualViewport;
  if (vv){
    const ajustar = () => {
      const hoja = $('sheet-categoria');
      const abierto = vv.scale === 1 && window.innerHeight - vv.height > 120;
      hoja.classList.toggle('con-teclado', abierto);
      hoja.style.setProperty('--teclado', Math.max(0, window.innerHeight - vv.height - vv.offsetTop) + 'px');
      hoja.style.setProperty('--visible', vv.height + 'px');
    };
    vv.addEventListener('resize', ajustar);
    vv.addEventListener('scroll', ajustar);
  }
})();

/* =====================================================================
   Sobres · capa de interfaz (se carga al final)
   Accesibilidad de las hojas, transiciones entre pantallas, monto del día
   animado y pequeños detalles táctiles. No cambia datos ni cálculos.
   ===================================================================== */
(function(){
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const vibrar = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch(_){} };

  /* ---------- Hojas: diálogo accesible, foco y fondo inerte ---------- */
  const fondo = () => [...document.querySelectorAll('.screen, .chrome-fixed')];
  let focoAnterior = null;

  document.querySelectorAll('.sheet-overlay').forEach((ov, i) => {
    const sheet = ov.querySelector('.sheet');
    if (!sheet) return;
    const h2 = sheet.querySelector('h2');
    if (h2 && !h2.id) h2.id = 'sheet-title-' + i;
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    if (h2) sheet.setAttribute('aria-labelledby', h2.id);
    else sheet.setAttribute('aria-label', 'Detalle');
    sheet.tabIndex = -1;
  });

  function syncHojas(){
    const abiertas = document.querySelectorAll('.sheet-overlay.open');
    const hayAbierta = abiertas.length > 0;
    fondo().forEach(el => { el.inert = hayAbierta; });
    document.documentElement.classList.toggle('sheet-open', hayAbierta);
    if (hayAbierta){
      const top = abiertas[abiertas.length - 1].querySelector('.sheet');
      if (top && !top.contains(document.activeElement)){
        if (!focoAnterior) focoAnterior = document.activeElement;
        top.scrollTop = 0;
        top.focus({ preventScroll: true });
      }
    } else if (focoAnterior){
      const f = focoAnterior; focoAnterior = null;
      if (document.contains(f) && typeof f.focus === 'function') f.focus({ preventScroll: true });
    }
  }
  const obs = new MutationObserver(syncHojas);
  document.querySelectorAll('.sheet-overlay').forEach(ov => obs.observe(ov, { attributes: true, attributeFilter: ['class'] }));

  /* ---------- Etiquetas: cada <label> apunta a su campo (lectores de pantalla y tocar la etiqueta) ---------- */
  document.querySelectorAll('label:not([for])').forEach(lab => {
    let el = lab.nextElementSibling;
    while (el && !el.matches('input, select, textarea') && !el.matches('label')) el = el.nextElementSibling;
    if (el && el.id && el.matches('input, select, textarea')) lab.htmlFor = el.id;
  });

  /* ---------- Barra: una pastilla marca la pestaña activa y se desliza entre ellas ---------- */
  function moverIndicador(id){
    const ind = document.querySelector('.tab-ind');
    const bar = document.querySelector('.tabbar');
    const tab = document.querySelector(`.tab[data-screen="${id}"]`) || [...document.querySelectorAll('.tab[data-sub]')].find(t => t.dataset.sub.split(' ').includes(id));
    if (!ind || !bar) return;
    if (!tab){ ind.style.opacity = '0'; return; }
    const b = bar.getBoundingClientRect(), r = tab.getBoundingClientRect();
    ind.style.opacity = '1';
    ind.style.width = r.width + 'px';
    ind.style.transform = `translateX(${r.left - b.left}px)`;
  }
  window.addEventListener('resize', () => moverIndicador((document.querySelector('.screen.active') || {}).id));
  document.fonts && document.fonts.ready.then(() => moverIndicador((document.querySelector('.screen.active') || {}).id));

  /* Al bajar, la barra se achica (solo íconos); al subir o llegar arriba, vuelve entera. */
  let ultimoY = window.scrollY;
  window.addEventListener('scroll', () => {
    const y = window.scrollY, bar = document.querySelector('.tabbar');
    if (!bar) return;
    if (y < 80 || y < ultimoY - 6) bar.classList.remove('mini');
    else if (y > ultimoY + 6) bar.classList.add('mini');
    if (Math.abs(y - ultimoY) > 6) ultimoY = y;
  }, { passive: true });

  /* ---------- Cambio de pantalla con View Transitions ---------- */
  function marcarTabs(id){
    document.querySelectorAll('.tab').forEach(t => {
      if (t.dataset.screen === id || (t.dataset.sub || '').split(' ').includes(id)) t.setAttribute('aria-current', 'page');
      else t.removeAttribute('aria-current');
    });
    moverIndicador(id);
  }
  function entrar(id){
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('entering');
    setTimeout(() => el.classList.remove('entering'), 700);
  }
  const showScreenBase = window.showScreen;
  window.showScreen = function(id){
    const actual = document.querySelector('.screen.active');
    if (actual && actual.id === id){
      window.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      return;
    }
    const cambiar = () => { showScreenBase(id); window.scrollTo(0, 0); marcarTabs(id); entrar(id); };
    if (document.startViewTransition && !reduceMotion.matches) return document.startViewTransition(cambiar).updateCallbackDone;
    cambiar();
    return Promise.resolve();
  };
  marcarTabs((document.querySelector('.screen.active') || {}).id);
  entrar('screen-home');

  /* ---------- Pestañas Gastos / Ingresos ---------- */
  function marcarSeg(){
    ['seg-gasto', 'seg-ingreso'].forEach(id => {
      const b = document.getElementById(id);
      if (b) b.setAttribute('aria-selected', b.classList.contains('active') ? 'true' : 'false');
    });
  }
  if (typeof window.setCatTab === 'function'){
    const base = window.setCatTab;
    window.setCatTab = function(t){ base(t); marcarSeg(); };
  }
  marcarSeg();

  /* ---------- Monto del día: centavos chicos y conteo animado ---------- */
  const hero = document.getElementById('home-hoy');
  let valorMostrado = null, anim = null;
  const parse = txt => {
    const n = Number(String(txt).replace(/[^\d,\-]/g, '').replace(',', '.'));
    return isFinite(n) ? n : 0;
  };
  function pintar(n){
    const [ent, dec] = fmt(Math.round(n)).split(',');
    hero.innerHTML = dec ? `${ent}<span class="cents">,${dec}</span>` : ent;
  }
  function actualizarHero(){
    if (!hero) return;
    const destino = parse(hero.textContent);
    if (anim) cancelAnimationFrame(anim);
    const desde = valorMostrado;
    valorMostrado = destino;
    if (desde === null || desde === destino || reduceMotion.matches || document.hidden){ pintar(destino); return; }
    const t0 = performance.now(), dur = 650;
    const paso = t => {
      const p = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(2, -10 * p); // expo out
      pintar(p >= 1 ? destino : desde + (destino - desde) * e);
      if (p < 1) anim = requestAnimationFrame(paso);
    };
    pintar(desde);
    anim = requestAnimationFrame(paso);
  }
  if (typeof window.renderDeudas === 'function'){
    const base = window.renderDeudas;
    window.renderDeudas = function(){ base.apply(this, arguments); actualizarHero(); };
  }
  actualizarHero();

  /* ---------- Toques: vibración corta en acciones clave (Android) ---------- */
  ['kpConfirm', 'confirmarAporte', 'confirmarGasto', 'confirmarIngresoCuenta', 'confirmarTransferencia'].forEach(nombre => {
    const base = window[nombre];
    if (typeof base !== 'function') return;
    window[nombre] = function(){ vibrar(12); return base.apply(this, arguments); };
  });
  if (typeof window.kpPress === 'function'){
    const base = window.kpPress;
    window.kpPress = function(){ vibrar(4); return base.apply(this, arguments); };
  }

  /* ---------- Filas tocables (role="button" que no son <button>): Enter y Espacio también las abren ---------- */
  document.addEventListener('keydown', e => {
    const el = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && el && el.getAttribute && el.getAttribute('role') === 'button' && el.tagName !== 'BUTTON'){
      e.preventDefault(); el.click();
    }
  });

  /* ---------- Aviso: reinicia el temporizador si llegan varios seguidos ---------- */
  if (typeof window.toast === 'function'){
    let timer = null;
    // toast(msg, { label, fn }): con acción (p. ej. Deshacer) queda 5 s y se puede tocar.
    window.toast = function(msg, accion){
      const t = document.getElementById('toast');
      if (!t) return;
      t.textContent = msg;
      t.classList.toggle('con-accion', !!accion);
      if (accion){
        const b = document.createElement('button');
        b.className = 'toast-accion'; b.textContent = accion.label;
        b.onclick = () => { clearTimeout(timer); t.classList.remove('show'); accion.fn(); };
        t.append(b);
      }
      t.classList.remove('show');
      void t.offsetWidth; // reinicia la transición
      t.classList.add('show');
      clearTimeout(timer);
      timer = setTimeout(() => t.classList.remove('show'), accion ? 5000 : 2200);
    };
  }
})();

/* ---------- Montos legibles: debajo del campo se ve "$12.000" mientras escribís ---------- */
(function(){
  const IDS = ['sb-monto', 'dd-cuota', 'dd-monto-total', 'cu-saldo', 'aportar-monto', 'gasto-monto', 'df-monto', 'em-monto', 'retirar-monto', 'ic-monto', 'tr-monto', 'ec-saldo'];
  const SIN_SIGNO = ['sb-monto', 'dd-cuota', 'dd-monto-total', 'aportar-monto', 'gasto-monto', 'df-monto', 'em-monto', 'retirar-monto', 'ic-monto', 'tr-monto'];
  function eco(inp){
    let s = inp.nextElementSibling;
    if (!s || !s.classList.contains('eco-monto')){
      s = document.createElement('small'); s.className = 'eco-monto'; s.setAttribute('aria-hidden', 'true');
      inp.after(s);
    }
    const v = Number(inp.value);
    s.textContent = inp.value !== '' && Number.isFinite(v) && Math.abs(v) >= 1000 ? fmt(v) : '';
  }
  function todos(){ IDS.forEach(id => { const el = document.getElementById(id); if (el) eco(el); }); }
  IDS.forEach(id => {
    const el = document.getElementById(id); if (!el) return;
    if (SIN_SIGNO.includes(id) && !el.hasAttribute('inputmode')) el.setAttribute('inputmode', 'numeric');
    el.addEventListener('input', () => eco(el));
  });
  // Valores puestos desde el código (al abrir una hoja o tocar un atajo) también se ven.
  if (typeof openSheet === 'function'){
    const base = openSheet;
    window.openSheet = openSheet = function(...a){ const r = base.apply(this, a); requestAnimationFrame(todos); return r; };
  }
  document.addEventListener('click', e => { if (e.target.closest('.sheet')) setTimeout(todos, 0); });
  todos();
})();

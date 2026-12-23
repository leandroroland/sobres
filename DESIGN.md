# Sistema de diseño de Sobres

Todo vive en `design.css` (tokens + componentes) y `ui.js` (comportamiento de interfaz). Las plantillas JS usan solo clases y tokens de acá; no agregues colores sueltos.

## Idea
Una herramienta de uso diario, rápida con una mano. La interfaz desaparece en la tarea; el único gesto propio es **la solapa del sobre**: dos líneas finas en V arriba de cada tarjeta de sobre.

**Minimalista (dic 2026):** pocas palabras, un número que manda por bloque, superficies sin borde (una sola familia de tarjetas), color solo para significado (verde entra, rojo sale o vencido, ámbar aviso, madera = sobres, índigo = acción). El panel del día no tiene fondo de color: número grande sobre el fondo, una línea de estado y una barra fina de lo guardado hoy.

## Tema
Claro u oscuro según el sistema (`color-scheme: light dark` + `light-dark()`): de día en el local con luz fuerte, de noche en casa. Colores en OKLCH.

| Token | Uso |
|---|---|
| `--bg`, `--surface`, `--surface-2`, `--surface-3` | Fondo, tarjetas, controles, presionado |
| `--border`, `--border-strong` | Bordes (las tarjetas usan borde, no sombra) |
| `--text`, `--text-2`, `--text-3` | Texto principal, secundario, terciario (≥4.5:1) |
| `--accent` (+ `-bg`, `-border`, `--on-accent`) | Tinta índigo: acción principal, selección, foco |
| `--green` | Ingresos · `--red` gastos/vencido · `--amber` atraso/aviso |
| `--purple` / `--kraft` | Plata guardada en sobres (papel madera) |
| `--blue` | Alias de `--accent` |
| `--c1`…`--c6` (+ `-bg`) | Tintes de categorías (no semánticos, por `colorFor`) |

## Tipografía
Fuente del sistema, números tabulares en toda la app. Escala: 11 · 12 · 13 · 15 · 17 · 21 · 28 · 42 px (`--fs-2xs` … `--fs-3xl`). Pesos 400 / 520 / 620 / 700. Inputs a 16 px para que iOS no haga zoom.

## Espacio y forma
Base 4 px (`--s1` … `--s10`). Radios: 8 · 10 · 14 · 20 · 26 px y pastilla. Objetivo táctil mínimo 44 px (`--touch`).

## Componentes
Botón (`primary`, `ghost`, normal), input/select, chip, tarjeta (`.card`, `.sobre-card`), resumen (`.summary-card`), badge, barra de progreso, fila de lista, hoja inferior (`.sheet`), menú de agregar (`.add-menu`), teclado (`.keypad`), barra inferior (`.tabbar`), botón flotante (`.fab`), aviso (`.toast`). Íconos: sprite SVG en `index.html` (`<use href="#i-…">`), trazo 1.9; los botones de ícono que generan las plantillas se dibujan con máscaras SVG según su `aria-label`.

## Movimiento
- Curvas: `--ease-out` (expo), `--ease-spring` (`linear()`), duraciones 120 / 200 / 320 / 480 ms.
- Hojas: entran con resorte y salen rápido (`@starting-style` + `transition-behavior: allow-discrete`); se cierran arrastrando hacia abajo, con velocidad.
- Pantallas: View Transitions (fundido + 8 px), la barra inferior queda fija.
- El monto del día cuenta hasta el valor nuevo; las barras de los sobres se llenan al entrar a la pantalla.
- `prefers-reduced-motion` apaga todo.

## Accesibilidad
Hojas con `role="dialog"`, foco al abrir y vuelta al cerrar, fondo `inert`. Pestañas con `aria-current`, aviso con `role="status"`, zoom habilitado, foco visible con anillo índigo.

## Dónde va cada cosa (revisión UX, dic 2026)
- **Inicio** = anotar. En este orden: fecha y estado de la nube → “Podés gastar hoy” (compacto) → Primeros pasos (solo si falta configurar) → **Anotar** (Gastos/Ingresos, fichas de 3 por fila) → “Para pagar ya / Vence pronto” → Reparto de hoy en una línea con su botón (el detalle se abre en una hoja) → Últimos movimientos (lo de hoy y los 3 últimos) → resumen de Sobres que lleva a Plan.
- Después de anotar: aviso con **Deshacer** (5 s; anula con motivo “Deshecho al anotar”) y la fila nueva resaltada en Últimos.
- **Este mes** vive en Historial, que abre en el mes con Entró / Salió / Neto.
- **Plan** = lo que se planifica: Tu camino (fases 1–4), En sobres / Falta juntar / Deudas, sobres por tipo, deudas, cómo viene el mes.
- **Barra de abajo** (dic 19): Inicio · Plan · **+** (centro, abre Añadir) · Stats · Cuentas. Historial pasó a llamarse **Movimientos** y cuelga de Stats (botón arriba a la derecha, flecha ← para volver); también se abre desde “Ver todo” en Últimos y tocando una categoría en Stats (ya filtrado). La pestaña Stats queda marcada mientras estás en Movimientos. Es una pastilla flotante (separada del borde, desenfoque detrás); una pastilla de color marca la pestaña activa y se desliza entre pestañas; al bajar se achica a solo íconos y vuelve al subir; Plan lleva un punto rojo si algo ya venció. Probada en `qa/barra.js`.
- **Avisos (Vence pronto / Para pagar ya)**: la fila entera lleva a su sobre o deuda en Plan, que destella una vez. Ahí se aporta o se paga; el aviso no paga solo.
- **Panel de arriba** (dic 19): “Para gastar hoy” sale **solo del ingreso del día**: lo que entró hoy − lo gastado hoy − lo aportado hoy − lo que falta guardar hoy. Sin ingreso queda en $0. Lo libre de días anteriores ya no tiene franja propia (Leandro, dic 19): el primer dato de la fila pasa a llamarse **Disponible** (con un ⓘ) y al tocarlo abre una hoja con Para gastar hoy / Para guardar hoy / De días anteriores (y cuántos días de vivir cubre), la recomendación de usarlo primero y en qué cuenta está. Antes: “Podés gastar hoy” = Libre − Guardar hoy (lo que falta). Debajo: “Libre menos lo que falta guardar hoy”, “✓ Hoy ya guardaste lo tuyo” solo si había algo para guardar, “Hoy no hace falta guardar” o “Hoy no trabajás”.
- **Formularios**: campos cortos de a dos por fila (`.fila-2`), etiquetas de 1–3 palabras con `for`, íconos en una tira horizontal (`.icon-picker-fila`). Ajustes no es pestaña: se abre con el engranaje arriba a la derecha del inicio (y el estado de la nube al lado) y vuelve con ←.
- **Ajustes** en grupos con título chico: Apariencia (Automático / Claro / Oscuro, guardado en `sobres_tema`, `data-tema` en `<html>`), Cuenta y Cortly, Trabajo (días, “hoy no trabajo”, feriados plegados), Avisos, Tus datos (exportar, importar, borrar en rojo al final).
- **Tarjeta de arriba**: ocupa el 100%; Libre / En sobres / Guardar hoy en 3 columnas iguales, con la barrita de avance debajo de Guardar hoy.
- **Historial**: el período siempre a la vista; Filtros y Exportar plegados; totales Entró / Salió / Neto; cada fila con el ícono de su categoría o sobre. Gastos e ingresos: se toca la fila para corregir y desde ahí se anula (sin ✎ ni ✕ sueltos); el resto (aportes, transferencias, Cortly) tiene ✕.
- Las tarjetas de sobre no llevan la solapa en V (se leía como línea suelta).
- **Cuentas**: total arriba (para usar vs. en sobres), agrupadas en Para el día y Reservas.
- Lo que explica un cálculo va en un plegable `details.mas` (“Cómo lo calculo”), no en la tarjeta.
- Montos en pesos enteros (`fmt` redondea solo al mostrar).
- El teclado entra entero en una pantalla de 740 px: cuenta y “sale de” en una fila, nota visible, fecha plegada en “ahora”.

### Reglas de texto
- Un dato por línea, con el número primero o en negrita: “Faltan $240.000 · 20 días de trabajo”, “hoy $12.000”, “0 de 6 cuotas · quedan $120.000”.
- La explicación de un cálculo va plegada (“Cómo lo calculo”), nunca en la tarjeta.
- Movimientos: nombre corto (qué) y abajo dónde · hora · nota.
- Menú Añadir agrupado: Anotar (Gasto, Ingreso) → Planificar (Sobre, Gasto recurrente, Deuda) → Categorías.

## Ronda dic 19
- **Categorías**: mantener presionado (sin botón Editar: Leandro ya lo sabe) → tocar una categoría abre su hoja para cambiar nombre e ícono, con Eliminar abajo. Los movimientos muestran siempre el nombre actual de la categoría.
- **Plan**: “Vencimientos” con control Fecha · Tipo (se guarda en `sobres_plan_orden`). Por fecha mezcla sobres y deudas, agrupados en Vencido · Esta semana · mes, con lo que falta de cada grupo.
- **Sobre completo**: “✓ listo · juntaste $X”.
- **Reparto**: “Repartir” nunca anota directo; abre **Confirmá el reparto**: cuánto apartás, una tarjeta numerada por transferencia (Transferí / Separá en efectivo / Apartá, origen → destino, alias o CBU con Copiar, y los sobres que van), qué queda para vivir y libre, “Elegir qué sobres van hoy” (casillas) y “Listo, anotar $X”. Después, aviso con Deshacer. El alias/CBU se carga en Editar cuenta (`state.cuentasInfo`, viaja en ajustes.datos).
- **Stats** (`stats.js`): todo lo que compara entró/salió arranca el día que empezaste a anotar (primer movimiento que no es un cobro); los cobros importados de Cortly se **ven pero no se cuentan** (Leandro): en el mes en curso una fila punteada “Cortly en todo diciembre · solo de referencia”, los meses anteriores muestran “Cobros de Cortly · referencia” en gris sin “te quedó”, y en Últimos meses lo de antes de anotar va rayado (leyenda “Cortly, referencia”) sobre lo contado en verde lleno; no compara contra un mes sin gastos anotados; con menos de 14 días avisa que es referencia. Mes con ‹ ›; Te quedó (neto, % que guardás, entró/salió con ▲▼ contra el mes anterior al mismo día); Día a día (gasto por día de trabajo vs. meta para vivir, cierre del mes); En qué se va (barras por categoría, tocar = movimientos; lo que más se repite y cuánto ahorrás bajándolo 20%); Cuándo entra (por día trabajado, promedio por día de la semana, 12 semanas); Últimos meses (entró verde / salió rojo, tocar elige el mes); Qué tan firme estás (días que te cubre lo libre + colchón, fijos del mes / ingreso medio con semáforo, deudas y plazo); Metas cumplidas. Ingresos de Cortly cuando hay sesión.

## Ronda dic 19 · auditoría
- **Reparto = Guardar hoy + adelanto.** La tarjeta del inicio dice “Guardá $X hoy” (el mismo número que Guardar hoy) y aparte “Y podés adelantar $Y de lo libre”. En la confirmación, “Lo de hoy” y una casilla “Adelantar con lo libre” (marcada los días de trabajo, desmarcada los días libres). Un día que no trabajás la tarjeta solo ofrece adelantar (botón gris, opcional).
- **Confirmar con hojas de la app**, nunca `confirm/prompt/alert`: `confirmar(texto, {titulo, ok, peligro})` y `pedir({titulo, campo})` devuelven una promesa (`#sheet-confirmar`, va última en el DOM para quedar arriba). Para funciones envueltas por otros módulos (kpConfirm, confirmarGasto) se usa reintento: la función devuelve sin tocar nada, abre la hoja y, si tocás Sí, se vuelve a llamar sola.
- **Pagar** un sobre o cuota pregunta “¿Pagar X? Salen $Y de Z” y deja Deshacer.
- **Montos**: el teclado acepta hasta 8 cifras; desde $2.000.000 pide confirmar.
- **Un solo teclado para anotar**: + → Gasto abre el mismo teclado, con la categoría elegible arriba.
- **Pasar de una hoja a otra**: no usar `closeSheet` + `openSheet` (el “atrás” del navegador cierra la nueva). Sacar `open` a la primera, abrir la segunda y restar uno a `openSheetsCount`.
- **Sin ✕ sueltas**: categorías se eliminan desde su hoja; deudas tienen ⋮ (Editar / Eliminar); aportes, transferencias y ajustes se tocan para anular (con motivo).
- **Días**: en tarjetas y reparto, días de calendario (“vence en 22 días”, “vence 10 ene”); el monto de “hoy” ya considera los días de trabajo.
- **Texto en rem** (`--fs-*` y todo `font-size`): sigue el tamaño de letra del celular.
- **Íconos**: app = sobre crema con solapa y sello índigo, un billete verde y otro sobre lila detrás, sobre fondo índigo en degradé (`icon-*.png` “any”, `icon-maskable-*.png` con margen para Android, `apple-touch-icon.png`, `favicon.svg`). Se regeneran con `python3 tools/icono.py`. Ajustes = engranaje. Menú +: Gasto ↑ rojo, Ingreso ↓ verde. Títulos de grupo en minúscula normal (sin mayúsculas espaciadas), sin brillo en el +.
- **Inicio** ya no repite el resumen de Sobres (está en Plan). **Plan**: “Cómo viene el mes” muestra Próximos 30 días; lo demás va plegado en “Más del mes”.
- **Stats**: “Entró desde el 5 dic” y la fila “Entró en todo diciembre” (lo que muestra Movimientos). El % que te quedó solo aparece con 14 días anotando y gastos en al menos la mitad de los días trabajados. Días de la semana con dos letras (Ma, Mi).
- **Cuenta**: el detalle muestra sus últimos 8 movimientos, “Anotar gasto / Anotar ingreso” y “Ver todos” (Movimientos filtrado).
- Probado en `qa/auditoria.js`.

## Ronda dic 19 · diseño
- **Título + control en la misma fila** (Anotar · Gasto/Ingreso): el título va con `margin:0` dentro de `.anotar-head` y la fila centra en vertical. No darle margen por id al título.
- **Bordes**: títulos de grupo (Ajustes, Plan) alineados con el borde de las tarjetas (16 px), sin sangría extra.
- **Sobre nuevo**: “Gasto fijo mensual” arranca con “Se repite: Todos los meses”; Meta y Fondo de respaldo pasan a “Una sola vez”.
- **Reparto**: si la plata sale de Efectivo no se ofrece alias/CBU; cada línea solo dice cuándo vence (si es adelanto ya lo dice la casilla).
- **Montos legibles**: bajo cada campo de plata se ve “$12.000” mientras escribís (`.eco-monto`, en ui.js).
- **Stats**: barras de “En qué se va” con el color de la categoría (rojo solo es error o salida puntual); “A este ritmo gastás en el mes”; “Fijos del mes” sin “$0 de $0” cuando falta información.
- **Textos cortos**: “✓ listo” (el monto ya está al lado), “venís atrasado, hoy toca más”, “Faltan $X. ¿De dónde salen?”, anular muestra la fecha como “13 dic”. “Limpiar filtros” solo aparece si hay algo filtrado.

## Retirar (dic 22)
- **Retirar** está en cada tarjeta de sobre y de deuda que tenga plata guardada (gris, más callado que Aportar o Pagar) y en el ⋮ del sobre. En una deuda saca lo juntado para la próxima cuota; las cuotas ya pagadas no se tocan.
- La hoja avisa el efecto en una línea (“Te van a faltar $X para el 10 ene: unos $Y más por día de trabajo”) y **nunca lo impide**. Vuelve por defecto a la cuenta del último aporte. Después, aviso con Deshacer.
- Lo retirado hoy es para usar: no sube el “guardar hoy”, el reparto no propone volver a guardarlo y los gastos del día lo consumen primero. Se ve en Disponible como “Retirado de sobres hoy”. Desde el día siguiente, lo que falta se reparte en los días de trabajo que quedan.
- Probado en `qa/retirar.js`.

## Saldo a la vista (dic 23)
- Todo selector de cuenta muestra el saldo en cada opción (`opcionCuentaHTML`): gasto, aportar, retirar, transferir, déficit, sobre, deuda y corregir un movimiento.
- Debajo, una línea (`.saldo-ver`, en `saldo.js`) dice cómo queda con el monto escrito: “Quedan $X”, o “Faltan $X” en ámbar. Avisa, no bloquea.
- En el teclado el campo es angosto: cerrado muestra solo el nombre y la línea trae todo (“Naranja X: $84.000 · quedan $79.500”). Si el gasto sale de un sobre, muestra el saldo del sobre y cuánto sale de la cuenta si no alcanza.
- Pagar un sobre o cuota dice cuánto sale y cuánto queda en la reserva.
- Probado en `qa/saldo.js`.

## Íconos de categorías (dic 23)
- **Selector** (`iconos.js`): ícono elegido al lado del nombre, buscador en español, pestañas y una grilla que se desliza hacia abajo (nunca de costado: en Android choca con el gesto “atrás”). ⭐ = sugeridos según el nombre y los de siempre.
- **Biblioteca**: `iconos.json`, unos mil emojis de emojibase (MIT) con palabras de acá (bondi, nafta, birra). Se arma con `tools/iconos.js`. Son emojis y no SVG porque el ícono se guarda como texto, se sincroniza igual y sale también en los `<select>`. Hasta Emoji 13, para que se vean en Android viejos.
- **Cerrar hojas deslizando**: solo si el gesto arranca claramente hacia abajo y fuera de una lista con scroll propio.
- **Borrador**: si la hoja de categoría nueva se cierra sin crear, al reabrirla en los 5 minutos siguientes sigue lo cargado.
- Probado en `qa/iconos.js`.

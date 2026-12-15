# Sistema de diseño de Sobres

Todo vive en `design.css` (tokens + componentes) y `ui.js` (comportamiento de interfaz). Las plantillas JS usan solo clases y tokens de acá; no agregues colores sueltos.

## Idea
Una herramienta de uso diario, rápida con una mano. La interfaz desaparece en la tarea; el único gesto propio es **la solapa del sobre**: dos líneas finas en V arriba del panel del día y de cada tarjeta de sobre.

## Tema
Claro u oscuro según el sistema (`color-scheme: light dark` + `light-dark()`): de día en el local con luz fuerte, de noche en casa. Colores en OKLCH.

| Token | Uso |
|---|---|
| `--bg`, `--surface`, `--surface-2`, `--surface-3` | Fondo, tarjetas, controles, presionado |
| `--border`, `--border-strong` | Bordes (las tarjetas usan borde, no sombra) |
| `--text`, `--text-2`, `--text-3` | Texto principal, secundario, terciario (≥4.5:1) |
| `--accent` (+ `-bg`, `-border`, `--on-accent`) | Tinta índigo: acción principal, selección, foco |
| `--hero-*` | Panel “Podés gastar hoy” |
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

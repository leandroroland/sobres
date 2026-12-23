# QA de Sobres

Pruebas con Playwright sobre la app real, con datos inventados (`seed.js`) y Supabase bloqueado.

```
python3 -m http.server 8765 &
node qa/<script>.js        # OUT=carpeta para las capturas
```

| Script | Qué prueba |
|---|---|
| `anotar.js` | Anotar desde el inicio, Deshacer, Últimos movimientos, hoja del reparto, Historial en Este mes |
| `pass0.js` | Recorrido completo: cuentas, gastos, sobres, deudas, historial, exportar/importar |
| `probe.js` | Casos borde: anular, retirar, eliminar, días sin trabajo |
| `semana.js` | Una semana de uso; el pendiente de hoy llega a 0 |
| `recurrentes.js`, `sugerencias.js` | Gastos que se repiten y sobres de consumo |
| `edicion.js` | Editar deudas, sobres y de dónde salió un gasto |
| `reparto.js` | Reparto del ingreso del día, fases y pronóstico |
| `hoy.js` | Para gastar hoy (ingreso del día, medianoche), confirmar reparto, editar categoría, plan por fecha, Stats → Movimientos |
| `auditoria.js` | Arreglos de la auditoría: reparto = Guardar hoy + adelanto, pagar con confirmación y Deshacer, hojas propias, un solo teclado, Stats honesto, deuda con ⋮, cuenta con movimientos |
| `retirar.js` | Retirar de un sobre o de la cuota de una deuda: queda libre, efecto, Deshacer (DARK=1 para oscuro) |
| `saldo.js` | Saldo de la cuenta o sobre elegido en cada hoja, y que coincida con lo que queda después de anotar (DARK=1 para oscuro) |
| `iconos.js` | Selector de íconos de categorías: gestos que no cierran la hoja, búsqueda, pestañas, borrador, teclado, sin conexión |
| `visual.js` | Capturas claro/oscuro y chequeos de accesibilidad |

`lib.js` → `h.click(sel)` usa la copia visible del botón o cambia a la pestaña donde está.
Invariante: el saldo de cada cuenta cuadra con sus movimientos.

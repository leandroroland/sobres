# Sobres

## Qué es
App web instalable (PWA) para ordenar las finanzas personales de Leandro, barbero dueño de LRB Studio. Es un presupuesto por sobres: cada gasto fijo, cuota o meta tiene su sobre con monto y fecha, y la app calcula cuánto guardar cada día de trabajo y cuánto queda libre para gastar.

## Quién la usa y dónde
- Una sola persona, todos los días, desde el celular.
- Entre corte y corte en el local (luz fuerte, una mano, poco tiempo) y a la noche en casa para revisar el día.
- Los ingresos llegan solos desde Cortly (la app de turnos y cobros del local); también se cargan a mano.

## Trabajos principales
1. Saber de un vistazo **cuánto puede gastar hoy** sin comprometer sobres ni cuotas.
2. Registrar un gasto o ingreso en segundos (categoría → teclado → listo).
3. Aportar a los sobres y ver si va al día, atrasado o vencido.
4. Seguir las deudas en cuotas (tarjetas de la familia, Go Cuotas) y lo comprometido para el mes que viene.
5. Revisar y corregir el historial sin perder trazabilidad (anular, no borrar).

## Principios de producto
- Métricas honestas: los déficits y atrasos quedan a la vista, nunca se esconden.
- Historial auditable y exportable (CSV/JSON).
- Español rioplatense, pesos argentinos, fechas locales.
- Funciona sin conexión; la nube (Supabase) es respaldo y sincronización.

## Restricciones técnicas
- Vanilla JS sin build: `index.html`, `design.css`, módulos `.js` que envuelven funciones globales.
- Mobile-first, ancho máximo 480 px; en pantallas grandes se muestra como un teléfono centrado.

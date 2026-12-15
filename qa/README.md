# Pruebas de uso (QA)

Scripts de Playwright que usan la app como un barbero, con datos inventados y **sin conectarse a Supabase** (las llamadas a `supabase.co` se bloquean).

```
python3 -m http.server 8765        # en la raíz del repo
node qa/pass0.js    # recorrido completo desde cero (cuentas, categorías, sobres, deudas, historial, export/import)
node qa/probe.js    # bordes de cada función (editar, anular, eliminar, transferir, pagar con déficit)
node qa/semana.js   # 3 semanas de uso día por día
node qa/recurrentes.js  # gastos desde un sobre, compras en cuotas, gracia, monto aproximado y nafta mensual
node qa/inteligente.js  # plan del mes con lo típico de cada día y gastos que se repiten
node qa/visual.js   # modo oscuro, 360 px, cada hoja abierta y chequeos de accesibilidad
```

Después de cada paso se controla que el saldo de cada cuenta sea igual al que da el historial, y que lo guardado en cada sobre coincida con sus aportes, retiros y pagos. Las capturas quedan en `qa-out/`.

---
paths:
  - "services/resumenPublico*.js"
  - "controllers/resumenPublicoController.js"
  - "tests/resumen-publico-*"
---
# El resumen público

Antes de cambiarlo, leé `docs/temas/resumen-publico.md`.

- La respuesta es un contrato: la lee un aparato que no se actualiza solo. Sumar un campo no lo rompe; cambiar el nombre, el tipo o el sentido de uno obliga a subir `VERSION_DEL_RESUMEN`.
- Es pública: nada de áreas, de contactos ni de usuarios. Sus consultas no leen esas tablas.
- De Mi espacio salen solo los eventos Laboral, con su título entero, aunque tengan una sola persona elegida: es una decisión del usuario, no se recorta. Nunca su detalle, quién lo creó ni con quién, ni un evento personal.
- Sin la tabla de feriados no se llama a `datoQuincenaEnMiEspacio`: estimaría con los 9 fijos.
- No copia reglas: llama a `estadoDelDataset`, `tasaDeActualizacion` y `calendarioCon`.
- Sin la tabla de feriados, `es_dia_habil` va en `null`, nunca en `true`, y los 9 fijos no se entregan como si fueran el calendario.
- El cuerpo no lleva la hora del pedido: la marca tiene que ser la misma entre dos pedidos iguales. Las horas de la agenda son la de un evento y la del mail.

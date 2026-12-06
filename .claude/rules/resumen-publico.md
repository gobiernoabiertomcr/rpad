---
paths:
  - "services/resumenPublico*.js"
  - "controllers/resumenPublicoController.js"
  - "tests/resumen-publico-*"
---
# El resumen público

Antes de cambiarlo, leé `docs/temas/resumen-publico.md`.

- La respuesta es un contrato: la lee un aparato que no se actualiza solo. Sumar un campo no lo rompe; cambiar el nombre, el tipo o el sentido de uno obliga a subir `VERSION_DEL_RESUMEN`.
- Es pública: nada de áreas, de contactos ni de personas. Sus consultas no leen esas tablas.
- No copia reglas: llama a `estadoDelDataset`, `tasaDeActualizacion` y `calendarioCon`.
- Sin la tabla de feriados, `es_dia_habil` va en `null`, nunca en `true`, y los 9 fijos no se entregan como si fueran el calendario.
- El cuerpo no lleva la hora: la marca tiene que ser la misma entre dos pedidos iguales.

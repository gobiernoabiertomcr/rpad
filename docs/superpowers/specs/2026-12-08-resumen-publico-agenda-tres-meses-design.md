# El resumen público: la agenda trae tres meses

Fecha: 08/12/2026.
**Estado: aprobado por el usuario el 08/12/2026** (pedido suyo a la sesión del firmware, confirmado con una pregunta).

Cambia `docs/superpowers/specs/2026-12-08-resumen-publico-agenda-design.md`, sección 5.1 y 5.4.

## Por qué

En el aparato, la pantalla de la agenda deja pasar de mes.
Con dos meses se termina en el siguiente; el usuario quiere uno más.

## Qué cambia

- `agenda.meses` son **tres**, siempre: el de hoy y los dos siguientes, con la misma forma (`mes`, `titulo`, `primer_lunes`, `semanas`).
- `agenda.hasta` es el viernes de la última fila del tercer mes.
  `feriados`, `eventos` y `dato_quincena` cubren ese rango, de lunes a viernes.
- **El dato de la quincena pide ocho fechas en vez de cinco.**
  `datoQuincenaEnMiEspacio` devuelve hasta 5 (`CUANTAS_EN_MI_ESPACIO`), que son unas diez semanas: en el tercer mes faltarían una o dos salidas, y la pantalla mostraría que no sale un día en que sí sale.
  La función suma un parámetro opcional, `cuantas`, que por defecto es `CUANTAS_EN_MI_ESPACIO`: Mi espacio no cambia.
  El resumen la llama con 8 (`FECHAS_DEL_DATO_EN_LA_AGENDA`): tres meses de grilla son a lo sumo quince semanas desde hoy, con una edición cada dos.

## Qué no cambia

- `version` sigue en `1`: la forma es la misma, con un elemento más en una lista.
  El firmware en uso toma los dos primeros meses si llegan tres (lo dice su sesión, por el código y sin test): se puede desplegar primero el RPAD.
- El tope de 60 eventos y `eventos_completos`.
- Lo demás de la respuesta, campo por campo.
- La agenda de Mi espacio: las mismas cinco fechas.
- Sin SQL.

## Caminos considerados

1. **Tres meses y ocho fechas del dato de la quincena** (elegido por el usuario).
2. Tres meses con las cinco fechas de hoy. Más simple, pero el tercer mes quedaría incompleto sin avisar.
3. Un parámetro en la ruta para pedir cuántos meses. La respuesta dejaría de ser una sola para todos y la marca dependería del pedido.

## Dónde se toca

- `services/resumenPublicoReglas.js`: `MESES_DE_LA_AGENDA = 3`, `FECHAS_DEL_DATO_EN_LA_AGENDA = 8` y `mesesDeLaAgenda`.
- `services/resumenPublicoDatos.js`: pasa `cuantas` a `datoQuincenaEnMiEspacio`.
- `services/datoQuincenaCorreoReglas.js`: el parámetro `cuantas`.
- Sus tests, `docs/temas/resumen-publico.md` y un renglón en `docs/temas/dato-quincena-correo.md`.

El kit lleva los tres archivos de código, contra `df0dd7d`.

## Lo que tienen que probar los tests

- `mesesDeLaAgenda`: tres meses, con `hasta` en el último viernes del tercero; el paso de año (con hoy en noviembre y en diciembre).
- Un evento, un feriado y una fecha del dato de la quincena del tercer mes salen; los de después de `hasta`, no.
- `datoQuincenaEnMiEspacio`: sin `cuantas`, las cinco de siempre; con 8, ocho, y las cinco primeras son las mismas.
- En la ruta, con el envío prendido, la última fecha del dato de la quincena queda a menos de tres semanas de `hasta`.
- Lo anterior de la respuesta no cambia.

## Tamaño

Sin eventos, la respuesta ronda los 3 KB: un mes más de feriados y hasta tres fechas más del dato de la quincena.
Con el tope de eventos lleno, lo mismo que antes más ese kilobyte.

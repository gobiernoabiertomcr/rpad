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
- **El dato de la quincena sigue con las fechas de Mi espacio, ni una más.**
  `datoQuincenaEnMiEspacio` devuelve hasta 5 (`CUANTAS_EN_MI_ESPACIO`), que son unas diez semanas: en el tercer mes pueden faltar una o dos salidas, y alguna más si una edición quedó esperando su corrida.
  Después de la última fecha de la lista no se sabe: que un día no figure no quiere decir que ese día no salga.
  Se llegó a implementar un parámetro para pedir ocho; el usuario lo descartó antes del merge: «Circunscribete a lo que ya se muestra en Mi Agenda».
  La función no se toca.

## Qué no cambia

- `version` sigue en `1`: la forma es la misma, con un elemento más en una lista.
  El firmware en uso toma los dos primeros meses si llegan tres (lo dice su sesión, por el código y sin test): se puede desplegar primero el RPAD.
- El tope de 60 eventos y `eventos_completos`.
- Lo demás de la respuesta, campo por campo.
- La agenda de Mi espacio y su función, `datoQuincenaEnMiEspacio`.
- Sin SQL.

## Caminos considerados

1. **Tres meses con las cinco fechas del dato de la quincena de Mi espacio** (elegido por el usuario). El tercer mes puede no mostrar todas las salidas; queda escrito en el documento del tema.
2. Tres meses y ocho fechas del dato de la quincena, con un parámetro nuevo en la función de Mi espacio. Elegido primero y descartado después por el usuario: la agenda del resumen muestra lo mismo que Mi espacio.
3. Un parámetro en la ruta para pedir cuántos meses. La respuesta dejaría de ser una sola para todos y la marca dependería del pedido.

## Dónde se toca

- `services/resumenPublicoReglas.js`: `MESES_DE_LA_AGENDA = 3` y `mesesDeLaAgenda`.
- `controllers/resumenPublicoController.js`: su comentario de cabecera.
- Sus tests y `docs/temas/resumen-publico.md`.

El kit lleva esos dos archivos de código, contra `df0dd7d`.

## Lo que tienen que probar los tests

- `mesesDeLaAgenda`: tres meses, con `hasta` en el último viernes del tercero; el paso de año (con hoy en noviembre y en diciembre).
- Un evento, un feriado y una fecha del dato de la quincena del tercer mes salen; los de después de `hasta`, no.
- En la ruta, con el envío prendido, las fechas del dato de la quincena son cinco a lo sumo.
- Lo anterior de la respuesta no cambia.

## Tamaño

Sin eventos, la respuesta ronda los 3 KB: un mes más de feriados y, a veces, una fecha más del dato de la quincena.
Con el tope de eventos lleno, lo mismo que antes más ese kilobyte.

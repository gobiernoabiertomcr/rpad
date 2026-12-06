# El resumen público

`GET /api/resumen-publico`: una ruta sin sesión que devuelve en una sola respuesta chica, ya calculado con las reglas del servidor, lo que una pantalla chica necesita del RPAD.
La lee un aparato de escritorio con una pantalla de 240 × 320; la ruta no lo nombra y sirve para cualquier otra pantalla.

Historia y motivos, en la spec:
- `docs/superpowers/specs/2026-12-06-resumen-publico-design.md`

## Archivos

- `controllers/resumenPublicoController.js`: `verResumenPublico`.
- `services/resumenPublicoReglas.js`: puro, recibe hoy. `estadoDelResumen`, `feriadosDelResumen`, `loQueFalta`, `tipoDeNovedad`, `novedadesDelResumen`, `marcaDe` y `resumenPublico`.
- `services/resumenPublicoDatos.js`: `leerLoDelResumen`, tres consultas y la lectura de los feriados.
- `middleware/rateLimit.js`: `limiteResumenPublico`.
- `tests/resumen-publico-reglas.test.js` y `tests/resumen-publico-api.test.js`.

## Qué es y qué no

- Pública, solo GET, sin sesión ni clave: no mira la sesión, y con una que no sirve responde igual.
- No devuelve nada de áreas, de contactos ni de personas: sus consultas no leen esas tablas.
  Tampoco quién propuso o aprobó un cambio.
- No copia ninguna regla: el estado es `estadoDelDataset`, la tasa es `tasaDeActualizacion` y el día hábil es `calendarioCon`.
  `tests/resumen-publico-api.test.js` compara sus totales con los de `GET /api/datasets/estadisticas`.
- No lleva la hora en el cuerpo, a propósito: haría cambiar la marca en cada pedido.
  Quien la necesita la toma del encabezado `Date`.
- No tiene pantalla ni estilo, y no escribe en la base.
- `GET /api/feriados` sigue con sesión: esta ruta no la reemplaza ni entrega el calendario completo.

## La respuesta

`{ success: true, data }`, con `data` en este orden: `marca`, `version`, `hoy`, `feriados`, `estado`, `vencimientos`, `novedades` y `novedades_hoy`.
Es un contrato: lo lee un aparato que no se actualiza solo.
Sumar un campo no lo rompe; cambiar el nombre, el tipo o el sentido de uno obliga a subir `VERSION_DEL_RESUMEN`.

- `marca`: los primeros 12 caracteres del SHA-256 del resto de `data`.
  Cambia con cualquier dato, también al cambiar el día, y no entre dos pedidos iguales.
- `version`: `1`.
- `hoy`: `fecha` (`hoyArgentina`), `dia_semana`, `es_dia_habil` y `feriado` (el nombre del feriado de hoy, caiga el día que caiga, o `null`).
- `feriados`: `disponible` y `proximo`, el primer feriado que rige después de hoy y cae de lunes a viernes, del año de hoy o del siguiente: `fecha`, `dia_semana`, `nombre`, `tipo`, `dias`, `texto` («Falta 1 día», «Faltan N días»), `antes` y `despues`.
  `antes` y `despues` son las palabras de `texto` por separado, para una pantalla que dibuja el número aparte.
  Un feriado de sábado o domingo no es «el próximo» (decisión del usuario): la pantalla cuenta lo que falta para un día sin trabajo.
- `estado`: `tasa`, `vencidos` (`atrasado` y `sin-respuesta` juntos), `proximos`, `actualizados`, `eventuales`, `sin_fecha` y `total`.
  Los cinco estados suman el total.
- `vencimientos`: `proximos` (una fila por fecha, de la más cercana a la más lejana: `fecha`, `dias`, `cantidad`), `vencidos` (`cantidad`, `mas_reciente` y `dias`; sin vencidos, los dos últimos en `null`), `vencen_en_7_dias` y `vencieron_en_7_dias`.
  Sin títulos.
- `novedades`: las cinco últimas entre altas y cargas de los datasets activos: `clave`, `tipo`, `texto`, `titulo`, `fecha` y `registrada_el`.
- `novedades_hoy`: cuántas de las de la lista se registraron hoy, de 0 a 5.

## Los feriados

- La tabla se lee una sola vez por pedido (`filasDeFeriados`): de esas filas salen el calendario y la lista con nombres (`feriadosDelAnio`).
- Si la tabla no se puede leer, la ruta responde 200 con todo lo demás, `feriados` es `{ disponible: false, proximo: null }`, y `hoy.es_dia_habil` y `hoy.feriado` van en `null`.
  Nunca `true`: quien lee no puede tomar un asueto por día hábil.
  No usa `leerCalendario`, a propósito: ese cae a los 9 fijos, y acá los 9 fijos no se entregan como si fueran el calendario.
- Con dos feriados el mismo día sale el primero de la lista de `feriadosDelAnio` que rige: el fijo, si uno lo es; si no, por nombre.
- El próximo es `proximoFeriadoEnSemana` (`services/feriadosReglas.js`), la misma regla de «Hoy y mañana» de Mi espacio (`proximoFeriadoDe`): no se copia.

## Las novedades

- Un alta es un dataset activo; una carga, una fila de `historial_actualizaciones` de un dataset activo.
- «Registrada» es el momento en que el RPAD se enteró: el `created_at` del dataset o el de la fila del historial, que se insertan al aprobarse el cambio.
  Son TIMESTAMP: se leen con `UNIX_TIMESTAMP` y su día es el de Argentina.
- Se ordenan por ese instante, no por la fecha de la carga en el portal (decisión del usuario): lo último que entró queda primero.
  A igual instante, primero las cargas y, dentro de cada una, la de id más alto.
- `fecha` es el día de la carga en el portal; en un alta, el día en que se registró.
- `clave` es `alta-<id del dataset>` o `carga-<id de la fila>`: no cambia.
- `titulo` va entero: lo recorta quien lo muestra, que es quien sabe cuánto entra.
  Un título tiene hasta 200 caracteres: con cinco largos la respuesta pasa los 2 KB.
- Los textos: «Dataset nuevo», «Carga» y «Se puso al día» (`TEXTOS_DE_NOVEDAD`).

### «Se puso al día»

`tipoDeNovedad`: una carga lo es cuando guarda el vencimiento que cumplió, la carga en el portal es posterior a ese vencimiento y la próxima que dejó no es anterior al día en que se registró.
Si no, es `carga`.

- Se compara con el día de la carga y no con el de la aprobación, a propósito: si el área cargó a tiempo y el cambio se aprobó después del vencimiento, no corresponde decir que se puso al día.
- Una fila del historial sin `vencimiento` (las anteriores a octubre de 2026 y las de un eventual) es siempre `carga`.
- Una edición que corrige una sola fecha, una reprogramación, un paso a Eventual y una baja no dejan fila en el historial: no salen.
- Una corrección posterior no reescribe el historial: la novedad sigue con las fechas del registro original.

## Errores y límite

- Si falla la lectura de los datasets o de las novedades: 500 con «Error al obtener el resumen»; el error completo, solo en la consola.
- `limiteResumenPublico`: 30 pedidos cada 15 minutos por IP; pasado, 429 con «Demasiados pedidos. Probá de nuevo en unos minutos.».
  El aparato pide cada 15 minutos.
- No se cuenta con el 304: quien lee pide la respuesta entera y compara `marca`.

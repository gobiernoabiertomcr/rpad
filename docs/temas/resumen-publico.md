# El resumen público

`GET /api/resumen-publico`: una ruta sin sesión que devuelve en una sola respuesta chica, ya calculado con las reglas del servidor, lo que una pantalla chica necesita del RPAD.
La lee un aparato de escritorio con una pantalla de 480 × 320; la ruta no lo nombra y sirve para cualquier otra pantalla.

Historia y motivos, en las specs:
- `docs/superpowers/specs/2026-12-06-resumen-publico-design.md`
- `docs/superpowers/specs/2026-12-08-resumen-publico-agenda-design.md` (la agenda)
- `docs/superpowers/specs/2026-12-08-resumen-publico-agenda-tres-meses-design.md` (los tres meses)

## Archivos

- `controllers/resumenPublicoController.js`: `verResumenPublico`.
- `services/resumenPublicoReglas.js`: puro, recibe hoy. `estadoDelResumen`, `feriadosDelResumen`, `loQueFalta`, `tipoDeNovedad`, `novedadesDelResumen`, `mesesDeLaAgenda`, `agendaDelResumen`, `marcaDe` y `resumenPublico`.
- `services/resumenPublicoDatos.js`: `leerLoDelResumen`, cuatro consultas, la lectura de los feriados y la del dato de la quincena.
- `middleware/rateLimit.js`: `limiteResumenPublico`.
- `tests/resumen-publico-reglas.test.js` y `tests/resumen-publico-api.test.js`.

## Qué es y qué no

- Pública, solo GET, sin sesión ni clave: no mira la sesión, y con una que no sirve responde igual.
- No devuelve nada de áreas, de contactos ni de usuarios: sus consultas no leen esas tablas.
  Tampoco quién propuso o aprobó un cambio.
- De Mi espacio salen solo los eventos Laboral, con su día, sus horas y su título entero.
  **Un Laboral es público, también si se cargó con una sola persona elegida** (decisión del usuario, 08/12/2026: «es público si es laboral, aunque sea de una sola persona»).
  El título es texto libre y puede nombrar a quien sea: sale tal cual.
  No se recorta a los de «Todos» ni se saca el título: se evaluó una ruta con clave y una sin título, y el usuario las descartó.
  Nunca salen su detalle, quién lo creó ni con quién es, ni un Personal (Privado) o (Público) de nadie.
- No copia ninguna regla: el estado es `estadoDelDataset`, la tasa es `tasaDeActualizacion` y el día hábil es `calendarioCon`.
  `tests/resumen-publico-api.test.js` compara sus totales con los de `GET /api/datasets/estadisticas`.
- No lleva la hora en el cuerpo, a propósito: haría cambiar la marca en cada pedido.
  Quien la necesita la toma del encabezado `Date`.
- No tiene pantalla ni estilo, y no escribe en la base.
- `GET /api/feriados` sigue con sesión: esta ruta no la reemplaza ni entrega el calendario completo.

## La respuesta

`{ success: true, data }`, con `data` en este orden: `marca`, `version`, `hoy`, `feriados`, `estado`, `vencimientos`, `novedades`, `novedades_hoy` y `agenda`.
Es un contrato: lo lee un aparato que no se actualiza solo.
Sumar un campo no lo rompe; cambiar el nombre, el tipo o el sentido de uno obliga a subir `VERSION_DEL_RESUMEN`.

- `marca`: los primeros 12 caracteres del SHA-256 del resto de `data`.
  Cambia con cualquier dato, también al cambiar el día, y no entre dos pedidos iguales.
  Con una edición del dato de la quincena esperando su corrida cambia también a las 8:05 y a las 14:00: la hora que anuncia `agenda.dato_quincena` pasa a la de la corrida siguiente.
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
- `agenda`: tres meses de lunes a viernes, con sus feriados, sus eventos Laboral y las fechas del dato de la quincena (ver «La agenda»).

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

## La agenda

`agenda` es `{ desde, hasta, meses, feriados, eventos, eventos_completos, dato_quincena }`: lo que muestra el mes de la agenda de Mi espacio, sin lo personal.
Todo cae entre `desde` y `hasta`, de lunes a viernes.

- `meses` (`mesesDeLaAgenda`): tres, siempre (`MESES_DE_LA_AGENDA`), el de hoy y los dos siguientes, para que quien lee pase de mes sin pedir nada.
  Cada uno: `mes`, `titulo` («Marzo 2031»), `primer_lunes` (el lunes de la primera fila, que puede ser del mes anterior) y `semanas` (4 o 5 filas seguidas).
  `desde` es el `primer_lunes` del primer mes y `hasta`, el viernes de la última fila del tercero.
- Las filas son las del mes de Mi espacio sin «Sábado y domingo»: no va una semana cuyos lunes a viernes son todos de otro mes.
  Esa regla vive en la página (`semanasDelMes` de `public/js/mi-espacio.js`); la del servidor está atada a ella, mes por mes, por un test de paridad.
- `feriados`: `fecha` y `nombre`, los de `itemsDeFeriados`, con las filas que el pedido ya leyó.
  Con dos nombres distintos el mismo día van los dos.
  Sin la tabla, `null`.
- `eventos`: los Laboral activos (`activo = 1`, `compartido = 1`, `publico = 0`, con `para_todos` en 0 o en 1): `clave` (`evento-<id>`), `fecha`, `desde`, `hasta` (`null` si no tiene), `horario` («10:00» o «10:00 a 11:30») y `titulo`, entero.
  Por fecha, por hora de inicio y por id.
  Uno de sábado o de domingo no sale: la grilla no tiene esas columnas.
  Uno cuyo creador ya no está sale igual: la consulta no se une con `usuarios`.
- Hasta 60 (`TOPE_DE_EVENTOS`), los primeros en ese orden; `eventos_completos` es `false` si había más.
  Un título se cuenta en caracteres, no en bytes: con el tope lleno de títulos de 150 la respuesta ronda los 26 KB con acentos y puede llegar a unos 45 KB con emojis.
  Sin eventos ronda los 3 KB.
- `dato_quincena`: las fechas de `datoQuincenaEnMiEspacio` que caen en el rango: `fecha`, `hora`, `texto` («Sale el dato de la quincena» o «Salió…») y `detalle`.
  `hora` es cualquier 'HH:MM': «08:05» o «14:00» en una que va a salir, y el minuto real del envío en una que ya salió.
  Una lista vacía es «ninguna» (el envío apagado, o ninguna en el rango); `null` es «no se sabe».
  Son las de la agenda de Mi espacio, hasta cinco (`CUANTAS_EN_MI_ESPACIO`), que cubren unas diez semanas: en el tercer mes pueden no estar todas las salidas.
  Es a propósito (decisión del usuario, 08/12/2026): la agenda del resumen muestra lo mismo que Mi espacio y la función no se toca para darle más.
  Después de la última fecha de la lista no se sabe: que un día no figure no quiere decir que ese día no salga.
- **Sin la tabla de feriados no se llama a `datoQuincenaEnMiEspacio`**, y `dato_quincena` es `null`.
  Acá la tabla caída llega como filas en `null`, y `calendarioCon(null)` arma un calendario con los 9 fijos y sin error: la función no cortaría y saldrían fechas estimadas con los 9 fijos.
  En Mi espacio no pasa, porque ahí la lectura de los feriados tira antes.
- La marca cubre también la agenda: cargar, cambiar o borrar un Laboral la cambia.
- La hora del pedido no va en el cuerpo: las horas de la agenda son la de un evento y la del mail.

## Errores y límite

- Si falla la lectura de los datasets, de las novedades o de los eventos: 500 con «Error al obtener el resumen»; el error completo, solo en la consola.
- La lectura del dato de la quincena va aislada, como en Mi espacio: si falla, `dato_quincena` es `null`, el error va a la consola y la ruta responde igual.
- `limiteResumenPublico`: 30 pedidos cada 15 minutos por IP; pasado, 429 con «Demasiados pedidos. Probá de nuevo en unos minutos.».
  El aparato pide cada 15 minutos.
- No se cuenta con el 304: quien lee pide la respuesta entera y compara `marca`.

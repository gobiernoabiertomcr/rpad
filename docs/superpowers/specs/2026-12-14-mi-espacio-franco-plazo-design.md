# Mi espacio: el plazo nuevo del franco compensatorio de planta

Fecha: 14/12/2026. Decisiones del usuario del 14/12/2026 (dos rondas). **Estado: aprobada por el usuario el 14/12/2026, con los textos de la sección 8.**
Va a producción el miércoles 16/12/2026 a la tarde.
Los ejemplos son inventados (Andrea, de planta permanente, con 7 horas extras al 100 % el 07/10/2026).
Cambia la regla de `2026-10-26-mi-espacio-licencias-y-horas-design.md`, 3.5 («se usa solo en el mes que está dos meses después»), y la frase del franco de `2026-10-27-mi-espacio-licencia-word-design.md` («dos meses antes del día del franco»).

## 1. Por qué

En planta, cada 7 horas extras al 100 % de un mes M dan un franco compensatorio.
Hoy Mi espacio lo deja usar solo en M+2: el de octubre, del 1 al 31 de diciembre.
La regla que rige es otra: el aviso del franco se da dentro de M+2 y el día del franco va del 1 de M+2 al último día de M+3.
Con la regla de hoy, quien está de licencia la segunda quincena de diciembre tiene que tomar su franco de octubre antes, o pasa a «no utilizado previamente».
Con la regla que rige lo avisa en diciembre y lo toma en enero.

## 2. Lo que decidió el usuario

1. **La regla.** El aviso se da dentro de M+2 y el día va del 1 de M+2 al último día de M+3.
   Octubre: aviso en diciembre, día del 01/12 al 31/01. Febrero: aviso en abril, día del 01/04 al 31/05.
2. **Avisar es cargar.** En el RPAD, avisar es cargar el franco en Mi espacio; la nota en Word sale con la fecha del último guardado, como hoy.
3. **De qué mes son las horas lo decide el mes en que se carga.** Un franco cargado en el mes N es de las horas de N−2.
4. **Fuera de M+2 no se carga uno de M: frena.** En enero ya no se carga un franco de octubre.
5. **Lo no cargado al terminar M+2** pasa a «no utilizado previamente», como hoy: acumulado del año, vuelve a cero el 1/1, solo con uso autorizado.
6. **Corregir.** Un franco cargado en M+2 se corrige después, por ejemplo en M+3, mientras el día quede en su ventana, y sigue siendo de las horas de M.
7. **Para todas las horas, sin fecha de corte.** Contrato no cambia. El uso autorizado no cambia.
8. **Alcance justo:** sin selector de mes ni componentes nuevos de interfaz; el servidor decide.

## 3. Objetivos, no-objetivos y antiobjetivos

**Objetivos.**
- Que un franco cargado en M+2 pueda tener su día en M+2 o en M+3.
- Que cada franco sepa de qué mes son sus horas, y que la cuenta, los textos y la nota digan ese mismo mes.
- Que cada texto diga las dos fechas sin mezclarlas: hasta cuándo se carga y hasta cuándo se usa.

**No-objetivos.**
- Elegir a mano de qué mes es un franco.
- Cambiar contrato (horas a favor del mes siguiente, horas acumuladas), el uso autorizado, la agenda, el paso a Configuración o la fecha de la nota.
- Mover los francos ya vencidos o reabrir meses que terminaron.

**Antiobjetivos.**
- Que la nota diga un mes y la cuenta descuente otro.
- Que un franco cambie de mes por una carga o una corrección posterior.
- Que contrato cambie: comparte `mesesTrabajados` y la clave `mes_de_uso` con planta.
- Que algo diga «tarde», «atraso», «demora» o «perdiste»: lo que no se cargó es «no utilizado previamente».
- Que el navegador decida el mes: el cuerpo de «Cargar licencia» no cambia y una pestaña con la página anterior manda el mismo.

## 4. La regla, en fechas

| Horas de (M) | Se carga en (M+2) | El día va del … al … | Sin cargar, pasa a no utilizado el |
|---|---|---|---|
| octubre de 2026 | diciembre de 2026 | 01/12/2026 al 31/01/2027 | 01/01/2027 (del año 2026) |
| noviembre de 2026 | enero de 2027 | 01/01/2027 al 28/02/2027 | 01/02/2027 (del año 2027) |
| febrero de 2027 | abril de 2027 | 01/04/2027 al 31/05/2027 | 01/05/2027 (del año 2027) |

Se carga cualquier día de M+2, también un sábado, un domingo o un feriado: cuenta el hoy argentino del servidor.
El día del franco es un día hábil de la ventana, como hoy, y puede ser uno que ya pasó (un franco tomado se registra después: decisión 7.2 de la spec de vacaciones en la carga).

## 5. El dato: `mes_horas`

- Columna nueva `mi_espacio_licencias.mes_horas char(7) DEFAULT NULL`, después de `horas_acumuladas`: el mes de las horas, `'AAAA-MM'`.
- La escribe solo el servidor.
  Al crear un franco (un `POST`, o un `PUT` que cambia el tipo a franco): el mes del hoy argentino menos dos.
  Al corregir un franco que sigue siendo franco: la que tenía; si tenía NULL, el respaldo de su fecha guardada, que queda escrito (si no, mover el día a otro mes le cambiaría el mes de las horas).
  En cualquier otro tipo, NULL (también en un franco que pasa a otro tipo).
- Un `mes_horas` que llegue en el cuerpo no se lee.
- Un franco con NULL se lee con el respaldo mes(`desde`) − 2, que es la regla de hoy.
  En producción no hay ninguno; puede haberlos en tests y los deja el código anterior si se vuelve atrás.
- Una sola función lo resuelve, `mesHorasDe(fila)` de `services/miEspacioReglas.js`: la usan la cuenta, los textos, el Resumen y la nota.

## 6. Las cuentas

### 6.1 `francosDe`

Sigue dando una fila por mes trabajado, con las claves de hoy y dos más:
`{ mes_trabajado, horas, francos, mes_de_uso, cargar_hasta, usar_hasta, usos, disponibles, no_utilizados, ultimo_dia_habil, termino }`.

- `mes_de_uso` sigue siendo M+2 y **no se renombra**: ahora es el mes en que se carga, y el primero en que se usa.
  Motivo: la clave la comparten las filas de contrato (`horasAFavorDe`, por `mesesTrabajados`) y la leen `noUtilizadasDe`, `calcular` (los años), `avisosDeVencimiento`, `delMesDeUso`, las pastillas y las fixtures; renombrarla toca contrato y decenas de tests sin cambiar nada de lo que ve la persona.
- `cargar_hasta`: el último día de M+2, `'AAAA-MM-DD'`. `usar_hasta`: el último día de M+3.
- `usos`: las filas `franco` cuyo `mesHorasDe` es M, una por día que descuenta (`diasQueDescuentan`, como hoy: un franco en un día que pasó a feriado no se usó), `{ id, fecha }`, por fecha.
  La fecha puede ser de M+2 o de M+3.
- `termino`, `disponibles` y `no_utilizados`, con la cuenta de hoy: mientras M+2 no terminó, `disponibles` es francos − usos; después, 0, y lo que quedó pasa a `no_utilizados`.
- `ultimo_dia_habil` queda como está (el de M+2).

`mesesTrabajados` **no se toca**: `francosDe` le pasa los usos agrupados por M+2 (el mes de las horas de cada fila más dos), no por el mes de su día.
Con el respaldo, una fila sin `mes_horas` cae en el mes de su día: lo mismo que hoy.
Contrato sigue agrupando por el mes del día (`usosPorMes`).

### 6.2 Lo que sale de ahí sin tocar código

- `noUtilizadasDe`: lee `no_utilizados` y el año de `mes_de_uso`. El año sigue siendo el de M+2: lo de octubre de 2026 sin cargar es del 2026 y vuelve a cero el 01/01/2027; lo de noviembre es del 2027.
- `calcular`: los años de `noUtilizadas` salen igual. Las filas de `francos` traen las dos claves nuevas.
- El uso autorizado de planta: igual (un franco entero de lo no utilizado de su año, lo más viejo primero).

### 6.3 `faltantesDe`

Un mes con más usos que francos da el faltante de hoy, por el mes de las horas: clave `franco:<mes_trabajado>`, `campo: 'desde'`, la misma medida.
`texto` y `mensaje`, en la sección 8.
`mensajeDeLaCarga` no cambia: para un franco devuelve el `mensaje` del faltante.

### 6.4 Los días libres

`diasLibresDelFranco(fila, ocupadas, feriados)`: los días libres (`diasLibresEntre`) del 1 de `mes_de_uso` a `usar_hasta`, también los que ya pasaron.
Es la única cuenta del día libre de un franco: la usan el aviso de la carga, «Vence pronto» y el email.
`diasLibresDelMes` queda para las horas a favor de contrato.

### 6.5 `avisosDeLaCarga`, `textoDeLoQueQueda` y `avisosDeVencimiento`

- El aviso de la carga: un mes con `disponibles` que tenía algún día libre en toda su ventana y con la carga ninguno.
- Lo que queda: la fila del cálculo se busca por `mesHorasDe(fila)`, no por el mes de su día.
- El email: la fila con `mes_de_uso` igual al mes de hoy, en **el mismo tramo de hoy** (desde 5 días hábiles antes del último día hábil de M+2 hasta ese día), con la **misma clave** `franco-<M+2>` (entra en `mi_espacio_avisos` sin cambios).
  Sin ningún día libre en toda la ventana no se nombra.

## 7. La validación

En `validarLicencia`, después de los controles de las fechas (`unDia`) y antes de los días hábiles, solo para `tipo: 'franco'`:

1. **El mes de las horas.** Una carga nueva, o una corrección que cambia el tipo a franco: mes(hoy) − 2.
   Una corrección de un franco: `mesHorasDe` de la fila guardada.
2. **La ventana.** El día tiene que estar entre el 1 de M+2 y el último día de M+3; si no, error en `desde` con `textoVentanaDelFranco`.
   En una carga nueva M+2 es el mes de hoy: la ventana va del 1 del mes de hoy al último día del mes siguiente.
3. `datos` suma `mes_horas`, **solo en un franco** (en los demás tipos la clave no está y el controlador guarda NULL).

Lo que frena, con la regla de siempre (`problemaDeLaCarga`: un faltante nuevo o más grande):

- **Sin francos de N−2** (el mes no tiene, o ya se cargaron todos): error en `desde` con `textoSinFranco`.
  Así frena enero para octubre: el franco nuevo es de noviembre, y si noviembre no tiene, no se guarda.
- **Corregir un franco** nunca suma un uso a su mes: no lo frena ningún faltante de francos.
  Si después de cargarlo se borraron horas extras, el faltante avisa en ámbar y no frena la corrección ni otras cargas («el sistema no frena licencias por lo que cambió después»).
- **Sacar el tipo franco** a una fila la deja sin mes: el franco vuelve a `disponibles` si M+2 no terminó; si terminó, a no utilizado.
- `rangoDeFechas` no cambia y se controla antes: la ventana de una carga nueva siempre queda adentro.
- Un día que ya pasó dentro de la ventana se guarda.

## 8. Los textos (hoy → nuevo)

Ejemplo: hoy es el martes 15/12/2026 y Andrea tiene 1 franco por las horas de octubre.
«De octubre» es siempre el mes de las horas, el mismo que dice la nota.
Dos verbos, siempre los mismos: el franco **se carga** hasta el último día de M+2 y **se usa** hasta el último día de M+3.

| Dónde | Hoy | Nuevo |
|---|---|---|
| Vence pronto, título | «1 franco compensatorio de diciembre» | «1 franco compensatorio de octubre» |
| Vence pronto, línea | «Vence el jueves 31/12, en 16 días.» | «Cargalo hasta el jueves 31/12, en 16 días. Se usa hasta el 31/01/2027.» |
| Vence pronto, sin días libres | «No te quedan días libres este mes para usarlo.» | «No te quedan días libres hasta el 31/01/2027 para usarlo.» |
| Email de vencimiento | «Tenés 1 franco compensatorio para usar en diciembre: el último día hábil es el jueves 31/12.» | «Tenés 1 franco compensatorio de octubre sin cargar: cargalo hasta el jueves 31/12. Se usa hasta el 31/01/2027.» |
| Pastilla del mes que se carga | «1 · Diciembre · Hasta el jueves 31/12» | «1 · Octubre · Cargalo hasta el 31/12» |
| Pastilla del mes siguiente | «1 · Enero · Por las horas de noviembre» | «1 · Noviembre · Se carga en enero» |
| Pastilla del mes en curso | «1 · Febrero · Diciembre sigue sumando» | «1 · Diciembre · Sigue sumando» |
| Pastilla gris, de un solo mes | «1 · Agosto · No utilizado previamente» | «1 · Junio · No utilizado previamente» |
| Opción Franco de «Cargar licencia» | «1 para diciembre» / «Ninguno para usar» | «1 de octubre · se usa hasta el 31/01» / «Ninguno para cargar este mes» |
| El cálculo (día 20/01/2027) | «Usás el franco de enero, por las horas extras de noviembre. Es el día entero.» | «Usás el franco por las horas extras de octubre. Es el día entero.» |
| Aviso de la carga | «Tu franco de diciembre se queda sin días libres: vence el 31/12/2026.» | «Tu franco de octubre se queda sin días libres: se usa hasta el 31/01/2027.» |
| Faltante, en el Resumen | «Revisá tus francos de diciembre de 2026: cargaste 2 y corresponde 1.» | «Revisá tus francos de octubre de 2026: cargaste 2 y corresponde 1.» |
| Error: sin francos | «En diciembre de 2026 no tenés francos para usar.» | «No tenés francos de octubre de 2026 para cargar. En diciembre se cargan solo los de octubre.» |
| Error: el día fuera de la ventana | (no existe) | «El día de un franco de octubre tiene que ser del 01/12/2026 al 31/01/2027.» |
| Tabla, «Para usar en» | «Diciembre 2026» | «Diciembre 2026 y enero 2027» (el encabezado no cambia) |
| Tabla, situación antes de M+2 | «Disponible desde el 01/12» | «Se carga en diciembre» |
| Tabla, situación en M+2 | «1 para usar hasta el 31/12» | «1 para cargar hasta el 31/12» |
| Tabla, con uno usado | «1 usado el 23/12 · 1 para usar hasta el 31/12» | «1 usado el 20/01 · 1 para cargar hasta el 31/12» |
| Debajo de la tabla | «Solo las horas extras al 100%. Cada 7 horas de un mes dan un franco compensatorio, que se usa dos meses después, en ese mes.» | «Solo las horas extras al 100%. Cada 7 horas de un mes dan un franco compensatorio. Se carga dos meses después, dentro de ese mes, y se usa en ese mes o en el siguiente: los de octubre se cargan en diciembre y se usan hasta el 31 de enero.» |
| Suma de «Cargar horas extras» | «3,5 horas. En octubre llevás 14 horas: 2 francos compensatorios para usar en diciembre.» | «3,5 horas. En octubre llevás 14 horas: 2 francos compensatorios para cargar en diciembre.» |
| Lista de licencias, debajo del franco | (nada) | «Por las horas extras de octubre de 2026.» |
| Confirmación del borrado, con M+2 terminado | (nada) | «Si lo borrás, no se puede volver a cargar: el plazo para cargarlo fue hasta el 31/12/2026. Para cambiar el día, corregilo.» |
| Nota en Word | «… correspondiente a las horas extras realizadas en noviembre de 2026, el día miércoles 20 de enero de 2027.» | «… correspondiente a las horas extras realizadas en octubre de 2026, el día miércoles 20 de enero de 2027.» |

Lo que no cambia de texto: «Cargarlo» y «Cargarlos», «Todos usados», «El mes sigue sumando», «No llega a 7 horas: no genera franco», «No utilizado previamente» y todo lo del uso autorizado.

Detalle de cada uno:

- **Vence pronto** (`venceProntoDe`): la fila con `mes_de_uso` igual al mes de hoy y `disponibles` > 0.
  La fecha de la entrada (y el talón) es `cargar_hasta`, el último día del mes, no el último hábil: es hasta cuando el servidor lo deja cargar.
  Por eso nunca dice «Venció»: el día siguiente la fila ya terminó y sale de la lista.
  La línea es propia del franco (`textoDelFrancoPorCargar`); las horas a favor, la franquicia y la licencia siguen con «Vence el …».
  Según los días que faltan: «Cargalo hasta el jueves 31/12, en 16 días.», «Cargalo hasta mañana.» y «Cargalo hoy.»; con más de uno, «Cargalos …» y «Se usan hasta el …».
  Sin ningún día libre en toda la ventana (`diasLibresDelFranco`), sin el botón y con `sin_dias_libres` («usarlo» o «usarlos»).
- **El email**: con más de uno, «Tenés 2 francos compensatorios de octubre sin cargar: cargalos hasta el jueves 31/12. Se usan hasta el 31/01/2027.».
- **Las pastillas** (`pastillasDe`, planta): las mismas tres filas de hoy (`mes_de_uso` de este mes a dos más, con francos), pero el rótulo es el mes de las horas.
  Los estados no cambian: `vence` (se carga este mes y queda alguno; con más de uno, «Cargalos hasta el 31/12»), `disponible` (se carga el mes que viene, o «Todos usados») y `pendiente`.
  La gris (`previoDe`) dice el mes de las horas cuando viene de uno solo; si no, «Francos de 2026», como hoy.
- **La opción Franco** (`quedaDelTipo`): solo la fila que se carga este mes; con más de uno, «2 de octubre · se usan hasta el 31/01».
  Hoy ofrece el primer mes desde este con francos; con la regla nueva lo de los meses que vienen todavía no se carga.
- **Los errores**: `textoSinFranco(mes)` y `textoVentanaDelFranco(mes)` reciben el mes de las horas y arman las fechas con `mesMas`.
  En enero, cargar un franco con noviembre sin francos dice «No tenés francos de noviembre de 2026 para cargar. En enero se cargan solo los de noviembre.».
- **La tabla** (`tablaDeHorasExtras`, planta): `uso_texto` es los dos meses de la ventana, cada uno con su año («Abril 2027 y mayo 2027»); sin francos, «—».
- **La suma de «Cargar horas extras»** (`textoDeLaSuma`) sigue en el navegador: avisa mientras se escribe, sin pedido.
  Nombra solo el mes en que se carga, con una constante `MESES_HASTA_EL_FRANCO` copiada de las reglas y atada por un test de paridad (hoy el +2 está escrito a mano y sin test).
  No calcula ventanas ni decide nada: el servidor valida igual.
- **La lista de licencias** (`filaDeLicencia`): un franco de la modalidad dice de qué mes son sus horas en `de_licencias_texto`, que la página ya imprime en la fila y en el segundo paso.
- **La confirmación del borrado**: la fila de un franco suma `borrar_aviso`, con texto solo si su M+2 ya terminó, y `textoDeConfirmacion` lo agrega al final.
  En enero, borrar un franco de octubre y cargarlo de nuevo no sirve: el nuevo sería de noviembre.
- **La nota** (`CUERPOS.franco`): el mismo texto; el mes sale de `mesHorasDe(licencia)`.

## 9. Lo que no cambia

- Contrato: las horas a favor del mes siguiente, las horas acumuladas, sus textos, su email (`horas-AAAA-MM`) y su aviso de la carga.
- El uso autorizado, y lo no utilizado previamente por año.
- La agenda («tu franco compensatorio»), «Hoy no están» y el paso a Configuración (un franco sigue siendo de día entero).
- La fecha de la nota: el día del último guardado. Un franco de octubre corregido en enero sale con fecha de enero y sigue diciendo octubre, como toda licencia corregida.
- `mi_espacio_avisos` y sus claves. El tramo y la corrida del email.
- El cuerpo de los pedidos, las rutas y las respuestas (`filasDeLicencias` suma una clave en las filas de franco).
- `rangoDeFechas`, `mesesTrabajados`, `usosPorMes`, `noUtilizadasDe`, `calcular`, `mensajeDeLaCarga` y `problemaDeLaCarga`.

## 10. El código

- `services/miEspacioReglas.js`: `mesHorasDe`, `ventanaDelFranco(mes)` → `{ desde, cargar_hasta, usar_hasta }` y `diasLibresDelFranco` (exportadas); `francosDe`; `faltantesDe`; `validarLicencia`; `textoDeLoQueQueda`; `avisosDeLaCarga`; `avisosDeVencimiento`; `textoSinFranco`, `textoVentanaDelFranco`, `textoDelFrancoSinDiasLibres` y `textoDelFranco`.
- `services/miEspacioResumen.js`: `venceProntoDe`, `pastilla` y `previoDe`, `quedaDelTipo`, `situacionDeLosFrancos`, `uso_texto` y `filaDeLicencia`.
- `services/miEspacioDatos.js`: `COLUMNAS_LICENCIA_MIA` y `aLicencia` suman `mes_horas` (`'AAAA-MM'` o null).
- `controllers/miEspacioController.js`: el `INSERT` y el `UPDATE` escriben `datos.mes_horas ?? null`.
- `services/miEspacioNota.js`: `CUERPOS.franco` recibe el mes de las horas.
- `public/js/mi-espacio.js`: `NOTA_DE_LOS_FRANCOS`, `textoDeLaSuma` con su constante y `textoDeConfirmacion`; `public/mi-espacio.html`, solo el `?v=`.
- No se tocan `miEspacioAvisos.js`, `miEspacioNotaWord.js`, `emailTemplates.js`, las rutas ni el CSS.

## 11. Base y despliegue

- `database/updates/migracion-mi-espacio-franco-plazo.sql`: `SET NAMES utf8mb4;` y `ALTER TABLE mi_espacio_licencias ADD COLUMN IF NOT EXISTS mes_horas char(7) DEFAULT NULL AFTER horas_acumuladas;`.
  Aditiva y repetible, sin `UPDATE`: no carga datos (lo ya cargado se lee con el respaldo) y así no mueve `updated_at`, que es la fecha de las notas.
  Verificación comentada: `SHOW COLUMNS FROM mi_espacio_licencias LIKE 'mes_horas';`, 1 fila (`char(7)`, YES, NULL).
  Va después de `migracion-mi-espacio-horas-acumuladas.sql` y **antes** del código, obligatoria: `estadosDe` lee la columna y sin ella todo Mi espacio da 500 y la corrida de la mañana anota el error.
- `database/updates/rollback-mi-espacio-franco-plazo.sql`: `DROP COLUMN IF EXISTS`, después de volver a los archivos anteriores y Restart.
  Se pierde de qué mes son las horas de cada franco: los que tienen el día en M+3 pasan a contarse con la regla anterior (de M+1) y pueden dejar un faltante ámbar, que no frena nada.
  Su cabecera trae la consulta para listarlos antes.
- `database/schema.sql`: la columna, en su lugar.
- **El código anterior con la columna**: anda (nombra sus columnas, no la lee); un franco nuevo queda en NULL y se lee con el respaldo.
  **El código nuevo sin la columna**: 500 en todo Mi espacio.
- `docs/temas/despliegue.md`: la fila 44 de la tabla y el pendiente con fecha. `docs/temas/base-de-datos.md`: su sección.
- `mi-espacio.js` cambia: su `?v=` en `mi-espacio.html` y `VERSION_MI_ESPACIO` de `tests/paginas.test.js` pasan de `20261235` a `20261236`.
- El kit, contra `a3ccda5`: el SQL, siete archivos y Restart; el 16/12 después de las 14:00 y fuera de las medias horas (por ejemplo, 15:10).
  Sin Tarea Cron nueva ni «Run NPM Install».

## 12. Tests

- Puros: `mi-espacio-reglas`, `mi-espacio-resumen`, `mi-espacio-nota`, `mi-espacio-nota-word`, `mi-espacio-frontend`, `paginas`, `email-diseno` y `documentos`.
- Con base: `schema` (la migración y su vuelta atrás, y la columna en la base del `.env`), `mi-espacio-api` (el `POST` escribe el mes, el `PUT` no lo cambia, el cuerpo no manda) y `mi-espacio-avisos` (el texto del email y el tramo).
- Los tests de contrato no se tocan: si alguno cambia, algo se rompió.
- La suite completa antes y después.

## 13. La prueba pedida (fuera del repo)

En una copia de la base (con otro nombre, con la migración corrida), con el reloj de Node en el 15/12/2026 (`mock.timers`, llamando al controlador directo) y sin envíos.
La persona carga su franco con día miércoles 20/01/2027 y baja la nota.
`updated_at` lo pone la base con su reloj, no el de Node: en la copia se lleva al 15/12/2026 antes de bajar la nota.
Entrega en `~/Desktop/RPAD-franco-plazo/`: el Word y lo que muestra Mi espacio.

Lo que tiene que mostrar (con Andrea; el día 20/01/2027 sin otra licencia cargada):

- **Antes de cargar.** Vence pronto: «1 franco compensatorio de octubre», «Cargalo hasta el jueves 31/12, en 16 días. Se usa hasta el 31/01/2027.» y «Cargarlo».
  El resto: «1 · Octubre · Cargalo hasta el 31/12».
  Horas extras 2026: Octubre 2026, 7 h, 1 franco, «Diciembre 2026 y enero 2027», «1 para cargar hasta el 31/12».
  La opción Franco: «1 de octubre · se usa hasta el 31/01».
- **El cálculo:** «1 día hábil» y «Usás el franco por las horas extras de octubre. Es el día entero.».
- **Al guardar:** 201; en la base, `mes_horas = '2026-10'`; el segundo paso dice «Está en la lista de 2027.».
- **La nota:** fecha del 15 de diciembre de 2026 y «… el usufructo del franco compensatorio correspondiente a las horas extras realizadas en octubre de 2026, el día miércoles 20 de enero de 2027.».
- **Después.** Vence pronto ya no lo trae; «0 · Octubre · Todos usados»; la tabla, «Todos usados»; la lista de 2027, el franco del 20/01/2027, «Próxima», «Por las horas extras de octubre de 2026.».
- **Con el reloj en el 05/01/2027.** Corregirlo al 22/01/2027 da 200, sigue en `'2026-10'` y la nota sigue diciendo octubre.
  Corregirlo al 01/02/2027 da 400: «El día de un franco de octubre tiene que ser del 01/12/2026 al 31/01/2027.».
  Cargar otro franco da 400: «No tenés francos de noviembre de 2026 para cargar. En enero se cargan solo los de noviembre.».

## 14. Documentos

Se escribe lo vigente, un renglón por oración, sin «pasó a».

- `docs/temas/mi-espacio.md`: la regla del franco (carga en M+2, día hasta M+3, `mes_horas` y `mesHorasDe`), las claves de `francosDe`, la validación, `diasLibresDelFranco`, el aviso de la carga, `vence_pronto`, las pastillas, la tabla, la suma de «Cargar horas extras» y la paridad nueva.
  Pesa 55 KB de 60: se reemplazan oraciones, no se suman párrafos.
- `docs/temas/mi-espacio-paso-y-avisos.md`: el renglón del franco en el email y cuándo no se nombra.
- `docs/temas/mi-espacio-nota-word.md`: de dónde sale el mes de las horas de un franco.
- `docs/temas/base-de-datos.md`: la columna en la lista de `mi_espacio_licencias` y la sección «El mes de las horas de un franco».
- `docs/temas/despliegue.md`: la fila 44 y el pendiente con fecha.
- `CLAUDE.md` y `.claude/rules/`: no cambian (no nace un tema).

## 15. Límites sabidos

- **Borrar en M+3.** Un franco de octubre borrado en enero pasa a no utilizado de 2026, que ya volvió a cero. La confirmación lo dice; el cambio de día se hace con «Editar».
- **Cambiar el tipo en M+3.** Pasar un franco de octubre a otro tipo en enero tiene el mismo efecto y el cálculo no lo avisa.
- **El cambio de mes a medianoche.** Un cálculo pedido el 31/12 a las 23:59 y guardado el 01/01 se guarda como de noviembre, o no se guarda: el servidor decide al guardar, y la nota dice el mes guardado.
- **La nota corregida.** Sale con la fecha de la corrección: por sí sola no muestra que el aviso fue en M+2.
- **Editar en M+3.** La opción Franco del formulario dice lo del mes de hoy («Ninguno para cargar este mes»); el cálculo dice el mes correcto.
- **Anular en Configuración en M+3.** Si administración anula en enero la licencia que creó un franco de octubre, la fila de Mi espacio se da de baja sin el aviso de `borrar_aviso`, con el mismo efecto que borrarlo (revisión final, 1).
- **Un feriado sobre el día en M+3.** Un asueto cargado en enero sobre el día de un franco de octubre hace que no cuente (pasa a no utilizado de 2026) y ni la fila ni el Resumen lo dicen; corregirlo a otro día de su ventana lo vuelve a contar (revisión final, 2).
- **Guardar sin cambios un franco sin `mes_horas`.** Escribe el respaldo, mueve `updated_at` y la nota sale con la fecha de ese guardado; en producción no había ningún franco cargado (revisión final, 4).

## Decisiones mías (para revisar)

1. `mes_de_uso` no se renombra; se suman `cargar_hasta` y `usar_hasta` (6.1).
2. La fecha que se muestra para cargar es el último día de M+2, no el último hábil: es lo que el servidor acepta y lo que dijo el usuario («al 31/12»). El tramo del email sigue atado a los días hábiles.
3. Al corregir un franco con NULL, el servidor deja escrito el respaldo (sección 5).
4. `datos.mes_horas` solo en un franco: los `deepEqual` de los demás tipos no cambian.
5. Las pastillas y «Vence pronto» nombran el mes de las horas, no el mes en que se carga.
6. La opción Franco ofrece solo lo que se carga este mes.
7. `textoDeLaSuma` sigue en el navegador, con paridad nueva.
8. Dos textos de más, sin componentes nuevos: «Por las horas extras de …» en la lista y el aviso en la confirmación del borrado. Se pueden sacar sin tocar el resto.
9. Sin documento nuevo en `docs/temas/`.

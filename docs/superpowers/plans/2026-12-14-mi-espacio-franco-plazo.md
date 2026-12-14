# Mi espacio: el plazo nuevo del franco compensatorio — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que un franco de planta se cargue dentro de M+2 y su día pueda ir del 1 de M+2 al último día de M+3, sabiendo siempre de qué mes son sus horas.

**Architecture:** una columna nueva, `mi_espacio_licencias.mes_horas` (`'AAAA-MM'`), que escribe solo el servidor al crear un franco (el mes de hoy menos dos) y que una corrección no cambia.
Las reglas siguen puras: `mesHorasDe(fila)` es la única fuente del mes de las horas (con el respaldo mes(`desde`) − 2 para una fila con NULL), `francosDe` agrupa los usos por ese mes y suma `cargar_hasta` y `usar_hasta`, y `validarLicencia` controla la ventana.
El Resumen, el email y la nota leen eso; la página solo cambia dos textos propios y su versión.

**Tech Stack:** Node 22, Express 4, MariaDB 10.6+ (mysql2/promise), vanilla JS, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-14-mi-espacio-franco-plazo-design.md`. El executor la lee entera: los textos están en su sección 8.

## Global Constraints

- **Contrato no cambia.** `mesesTrabajados`, `usosPorMes`, `horasAFavorDe`, `acumuladasDe`, `noUtilizadasDe`, `calcular`, `mensajeDeLaCarga`, `problemaDeLaCarga` y `rangoDeFechas` no se tocan. Si un test de contrato deja de pasar, se arregla el código, no el test.
- **`mes_de_uso` no se renombra** (sigue siendo M+2).
- **Los textos, al pie de la letra**, los de la sección 8 de la spec. Lenguaje neutro: nunca «tarde», «atraso», «demora» ni «perdiste».
- **El servidor decide el mes.** El cuerpo de los pedidos no cambia y un `mes_horas` que llegue no se lee.
- Las reglas, sin pool ni `Date` local: hoy por parámetro. Ninguna tira.
- Migración aditiva, repetible, sin `UPDATE`, **antes** del código, con rollback.
- `VERSION_MI_ESPACIO` y el `?v=` de `mi-espacio.js` pasan de `20261235` a `20261236`.
- Nombres de prueba inventados (repo público): ninguno de la tabla `usuarios`, ninguna cifra de producción.
- **Tests con base:** hay una sola suite por contenedor y nunca `docker compose` desde el worktree. Cada subagente corre solo los tests puros de su tarea con `node --test tests/<archivo>.test.js`; los que usan la base (`schema`, `mi-espacio-api`, `mi-espacio-avisos`) y `npm test` los corre la coordinadora.
- Commit y push de la rama al terminar cada tarea (cortes de luz). Mensajes en español, con la línea `Co-Authored-By`.
- Cada día que un test elija tiene que ser hábil con los feriados de su fixture (`SIN_FERIADOS` son los 9 fijos): si uno de los de acá no lo es, se toma el hábil siguiente y se ajusta el texto esperado.

## Review Focus

1. **Un franco no cambia de mes.** Un `PUT` que mueve el día de diciembre a enero deja `mes_horas` igual; uno sobre una fila con NULL deja escrito el respaldo de la fecha guardada, no el de la nueva (Task 2 y Task 5).
2. **El cuerpo no manda.** `mes_horas: '2026-01'` en el `POST` o en el `PUT` no cambia nada (Task 2 y Task 5).
3. **El cruce de año.** Octubre → 01/12/2026 al 31/01/2027; noviembre → 01/01 al 28/02/2027; lo de octubre sin cargar es no utilizado de 2026 y lo de noviembre, de 2027 (Task 2).
4. **La nota y la cuenta dicen el mismo mes:** las dos por `mesHorasDe` (Task 2 y Task 6).
5. **Lo que cambió después no frena.** Con las horas extras borradas después de cargar el franco, el faltante avisa y la corrección del franco y otras cargas se guardan (Task 2).
6. **Los días libres son de toda la ventana:** vacaciones que tapan todo diciembre no dejan al franco de octubre sin días si enero tiene alguno (Task 3 y Task 4).
7. **La migración no mueve `updated_at`** (Task 1).

## File Structure

- `database/updates/migracion-mi-espacio-franco-plazo.sql` y `rollback-mi-espacio-franco-plazo.sql` (nuevos); `database/schema.sql`.
- `services/miEspacioReglas.js`: el mes de las horas, la cuenta, la validación, los faltantes, los avisos y sus textos.
- `services/miEspacioResumen.js`: «Vence pronto», las pastillas, la opción, la tabla y la fila de la lista.
- `services/miEspacioDatos.js` y `controllers/miEspacioController.js`: leen y escriben la columna.
- `services/miEspacioNota.js`: el mes de la nota.
- `public/js/mi-espacio.js` y `public/mi-espacio.html`: dos textos, la confirmación del borrado y la versión.
- `docs/temas/`: `mi-espacio.md`, `mi-espacio-paso-y-avisos.md`, `mi-espacio-nota-word.md`, `base-de-datos.md` y `despliegue.md`.

---

### Task 1: la migración y `schema.sql`

**Modelo:** Sonnet, esfuerzo alto.

**Files:**
- Create: `database/updates/migracion-mi-espacio-franco-plazo.sql`, `database/updates/rollback-mi-espacio-franco-plazo.sql`
- Modify: `database/schema.sql` (`mes_horas` después de `horas_acumuladas`)
- Test: `tests/schema.test.js`

Modelo de los dos archivos y de sus tests: `migracion-mi-espacio-horas-acumuladas.sql`, su rollback y el `describe('migracion-mi-espacio-horas-acumuladas.sql')`.

- [ ] **Step 1: tests que fallan** en `tests/schema.test.js`:
  - en la lista de columnas esperadas de `mi_espacio_licencias`, después de `horas_acumuladas`: `'mi_espacio_licencias.mes_horas char(7) null=YES default=NULL key='`;
  - un `describe('migracion-mi-espacio-franco-plazo.sql')` con la base `rpad_schema_mi_espacio_franco_plazo_test`, copiando los seis tests del modelo: se pega tal cual (dos sentencias: `SET NAMES utf8mb4` y `ALTER TABLE \`mi_espacio_licencias\` ADD COLUMN IF NOT EXISTS \`mes_horas\` char(7) DEFAULT NULL AFTER \`horas_acumuladas\``, sin `UPDATE`, `DROP`, `RENAME` ni `CHECK`); las cabeceras (la spec, «Solo agrega», «el código anterior sigue funcionando», «queda en NULL», «ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-horas-acumuladas.sql», «Es obligatoria», `estadosDe`, «Se puede volver a correr», «Para deshacer», el `SHOW COLUMNS … LIKE 'mes_horas'`); el rollback solo saca la columna; la columna está en `schema.sql` y en la base del `.env`, justo después de `horas_acumuladas`; desde la estructura de main deja la de `schema.sql`, se repite, y dos francos cargados antes (sin nombrar la columna) quedan con NULL **y con el mismo `updated_at`**; el rollback deja la estructura de main y las licencias.
- [ ] **Step 2:** escribir los dos SQL y `schema.sql`.
  La cabecera de la migración dice además que no carga datos para no mover `updated_at` (la fecha de las notas) y que un franco con NULL se lee con el mes de su día menos dos.
  La del rollback dice qué se pierde (de qué mes son las horas de cada franco: los que tienen el día en M+3 pasan a contarse con la regla anterior y pueden dejar un aviso ámbar, que no frena nada) y trae, comentada, la consulta para listarlos antes: `SELECT id, usuario_id, desde, mes_horas FROM mi_espacio_licencias WHERE tipo = 'franco' AND activo = 1 AND mes_horas IS NOT NULL AND mes_horas <> DATE_FORMAT(DATE_SUB(desde, INTERVAL 2 MONTH), '%Y-%m');`.
- [ ] **Step 3 (coordinadora, paso explícito):** correr la migración en la base local del `.env`, sin Docker Compose: `mysql -h 127.0.0.1 -P 3307 -u USUARIO -p NOMBRE_BASE < database/updates/migracion-mi-espacio-franco-plazo.sql`, y verificar con `SHOW COLUMNS FROM mi_espacio_licencias LIKE 'mes_horas';` (1 fila).
  Sin esto, `tests/schema.test.js` y `tests/permisos.test.js` fallan en la suite, y con el código de la Task 5 todo Mi espacio da 500 en local.
- [ ] **Step 4 (coordinadora):** `node --test tests/schema.test.js`, con la suite del contenedor libre.
- [ ] **Step 5:** commit `feat(mi-espacio): la columna mes_horas de un franco (migración y schema)`.

### Task 2: las reglas — el mes de las horas, la cuenta y la validación

**Modelo:** Opus, esfuerzo extra.

**Files:**
- Modify: `services/miEspacioReglas.js`
- Test: `tests/mi-espacio-reglas.test.js`

**Interfaces (produce):**
- `export const mesHorasDe = (fila)` → `'AAAA-MM'` o null: de una fila `franco`, su `mes_horas` si es un mes; si no, `mesMas(mes de desde, -MESES_HASTA_EL_FRANCO)`; otro tipo o sin fecha, null.
- `export const ventanaDelFranco = (mes)` → `{ desde, cargar_hasta, usar_hasta }` (el 1 de M+2, el último día de M+2 y el último de M+3) o null.
- `export const textoVentanaDelFranco = (mes)` → «El día de un franco de octubre tiene que ser del 01/12/2026 al 31/01/2027.».
- `textoSinFranco(mes)`, con el mes de las horas → «No tenés francos de octubre de 2026 para cargar. En diciembre se cargan solo los de octubre.».
- `francosDe` → cada fila suma `cargar_hasta` y `usar_hasta` (después de `mes_de_uso`); `usos`, por `mesHorasDe`.
- `faltantesDe` → clave `franco:<mes_trabajado>`, `texto` y `mensaje` con el mes de las horas.
- `validarLicencia` → en un franco, `datos.mes_horas`; en los demás tipos, sin la clave.

- [ ] **Step 1: tests que fallan.** Los que hoy fijan la regla y cambian:
  - `describe('los francos compensatorios (planta)')`: en `'PLANTA a hoy'` y en `'un franco en un mes sin francos también va, para que se vea que sobra'`, los `deepEqual` suman las dos claves (agosto: `cargar_hasta: '2026-10-31'`, `usar_hasta: '2026-11-30'`; junio: `'2026-08-31'` y `'2026-09-30'`; septiembre: `'2026-11-30'` y `'2026-12-31'`; diciembre: `'2027-02-28'` y `'2027-03-31'`). `'los ejemplos del usuario'`, `'con los feriados: …'`, `'más usos que francos: ninguno disponible'` y `'solo en planta, y solo las filas franco'` siguen verdes sin tocarlos: una fila sin `mes_horas` cae donde caía.
  - `'los francos de más, en su mes de uso'` pasa a `'los francos de más, en el mes de sus horas'`: clave `'franco:2026-09'`, texto «Revisá tus francos de septiembre de 2026: cargaste 2 y corresponde 1.», mensaje «No tenés francos de septiembre de 2026 para cargar. En noviembre se cargan solo los de septiembre.»; los otros dos, «Revisá tus francos de diciembre de 2026: cargaste 1 y no corresponde ninguno.» y «Revisá tus francos de agosto de 2026: cargaste 3 y corresponden 2.».
  - `'el orden: las vacaciones, los topes, los francos y los usos'` y `'un franco en un mes sin francos'`: la clave y el mes del texto.
  - `'las horas extras, los francos, las horas a favor y lo no utilizado con entradas raras'`: sumar `mes_horas` con basura (`'2026-13'`, `7`, `{}`, `''`): se lee el respaldo y nada tira.
  - `'PLANTA a hoy: el reparto, los topes, los francos y lo no utilizado, sin faltantes'` y `'PLANTA: el franco de junio, sin usar en agosto'`: verdes; si comparan filas enteras, las dos claves.
- [ ] **Step 2: tests nuevos**, en un `describe('el plazo del franco: se carga en M+2 y se usa hasta M+3')`, con `PLANTA` (hoy 26/10/2026) salvo que diga otra cosa:
  - `mesHorasDe`: con `mes_horas: '2026-08'` y `desde: '2026-11-16'` → `'2026-08'`; sin la clave o con null → `'2026-09'`; `desde: '2027-01-20'` sin la clave → `'2026-11'`; otro tipo → null.
  - `ventanaDelFranco`: `'2026-10'` → `{ desde: '2026-12-01', cargar_hasta: '2026-12-31', usar_hasta: '2027-01-31' }`; `'2026-11'` → hasta `'2027-02-28'`; `'2027-12'` → `'2028-02-01'`, `'2028-02-29'` y `'2028-03-31'`; `'x'` → null.
  - `francosDe` con un franco `{ id: 9, desde: '2026-11-16', mes_horas: '2026-08' }` y hoy 26/10: agosto tiene los usos 5 y 9 y `disponibles` 0; septiembre, ningún uso y `disponibles` 1. El mismo sin `mes_horas`: es de septiembre.
  - Una carga nueva con hoy 26/10 (`evaluarLicencia`, `tipo: 'franco'`): `desde: '2026-11-16'` → sin error y `datos.mes_horas === '2026-08'`; `'2026-10-05'` (ya pasó) → sin error; `'2026-12-01'` y `'2026-09-30'` → error en `desde`, «El día de un franco de agosto tiene que ser del 01/10/2026 al 30/11/2026.»; con `mes_horas: '2026-01'` en la entrada → igual que sin ella.
  - Sin francos para cargar: con agosto ya en dos usos, otra carga → error en `desde`, «No tenés francos de agosto de 2026 para cargar. En octubre se cargan solo los de agosto.».
  - El mes siguiente: con hoy 02/11/2026, una carga nueva del 16/11 → `mes_horas` `'2026-09'`; el de agosto sin usar ya es `no_utilizados` 1.
  - La corrección: con el franco 9 (`mes_horas: '2026-08'`, `desde: '2026-10-27'`) y hoy 10/11/2026, corregirlo (`editadaId: 9`) al 17/11 → sin error y `datos.mes_horas === '2026-08'`; al 01/12 → el error de la ventana de agosto. Corregir el franco 5 de la fixture (sin `mes_horas`, del 23/10) al 17/11 con hoy 10/11 → `'2026-08'`, no `'2026-09'`.
  - El tipo: corregir la médica (id 2) a franco con hoy 26/10 y `desde: '2026-10-27'` → `'2026-08'`; corregir el franco 5 a `medica` → `datos` sin la clave `mes_horas`. Una carga de otro tipo → `datos` sin la clave.
  - El cruce de año: un estado de planta con 7 h el 07/10/2026 y arranque anterior; hoy 15/12/2026, franco del 20/01/2027 → sin error, `'2026-10'`; del 01/02/2027 → «El día de un franco de octubre tiene que ser del 01/12/2026 al 31/01/2027.». Con hoy 05/01/2027 y sin franco cargado: octubre tiene `termino` true y `no_utilizados` 1, `calcular(…).noUtilizadas[2026].quedan === 1` y `[2027].quedan === 0`; una carga nueva del 20/01 → «No tenés francos de noviembre de 2026 para cargar. En enero se cargan solo los de noviembre.».
  - Lo que cambió después: con el franco 9 de agosto cargado y las horas de agosto sacadas del estado, `calcular(…).faltantes` trae `franco:2026-08`, corregir el franco 9 a otro día de su ventana no da error, y unas vacaciones nuevas tampoco.
- [ ] **Step 3:** `node --test tests/mi-espacio-reglas.test.js` → fallan los nuevos y los cambiados.
- [ ] **Step 4:** implementar.
  - `francosDe`: los usos, en un Map por M+2 (`mesMas(mesHorasDe(fila), MESES_HASTA_EL_FRANCO)`), cada día de `diasQueDescuentan`, ordenados con `compararUsos`; ese Map va a `mesesTrabajados` tal cual. `cargar_hasta` y `usar_hasta`, de `ventanaDelFranco(mes_trabajado)`.
  - `validarLicencia`: después de `unDia` y antes de contar los días hábiles, solo en `franco`: el mes (la fila guardada de `editadaId`, si es un franco, da `mesHorasDe`; si no, `mesMas(hoy.slice(0, 7), -MESES_HASTA_EL_FRANCO)`), la ventana (`rechazo('desde', textoVentanaDelFranco(mes))`) y, al final, `mes_horas` en `datos`.
  - `faltantesDe`: la clave y los textos con `mes.mes_trabajado` (con `esMes`).
  - Los comentarios de la cabecera del archivo, de `francosDe`, de `validarLicencia` y de `faltantesDe`, al día.
- [ ] **Step 5:** `node --test tests/mi-espacio-reglas.test.js` → pueden quedar rojos solo los de la Task 3 (lo que queda, el aviso de la carga y el email); anotarlos en el commit.
- [ ] **Step 6:** commit `feat(mi-espacio): el franco se carga en M+2 y se usa hasta M+3 (las reglas)`.

### Task 3: las reglas — lo que queda, el aviso de la carga y el email

**Modelo:** Opus, esfuerzo extra.

**Files:**
- Modify: `services/miEspacioReglas.js`, `tests/emails-fixtures.js` (el texto de muestra del franco)
- Test: `tests/mi-espacio-reglas.test.js`, `tests/email-diseno.test.js`

**Interfaces (produce):**
- `export const diasLibresDelFranco = (fila, ocupadas, feriados)`: `diasLibresEntre` del 1 de `fila.mes_de_uso` a `fila.usar_hasta`; con una fila que no sirve, 0.
- `textoDelFrancoSinDiasLibres(cantidad, mes, usarHasta)` → «Tu franco de octubre se queda sin días libres: se usa hasta el 31/01/2027.» / «Tus 2 francos de octubre se quedan sin días libres: se usan hasta el 31/01/2027.».
- El renglón del email → «Tenés 1 franco compensatorio de octubre sin cargar: cargalo hasta el jueves 31/12. Se usa hasta el 31/01/2027.» / «Tenés 2 francos compensatorios de octubre sin cargar: cargalos hasta el jueves 31/12. Se usan hasta el 31/01/2027.».
- `queda_texto` de un franco → «Usás el franco por las horas extras de octubre. Es el día entero.».

- [ ] **Step 1: tests que cambian.**
  - `'lo que queda, después de esta carga'`: el franco dice «Usás el franco por las horas extras de agosto. Es el día entero.»; sumar el del 20/01/2027 con hoy 15/12/2026 (octubre).
  - `'diasLibresDelMes: el mes entero, también los días que ya pasaron (spec 2026-10-28, 3.7 y 7.2)'`: queda, para contrato; al lado, uno de `diasLibresDelFranco` (toda la ventana, también lo que ya pasó; un mes entero tapado y el otro con un día libre → 1 o más; los dos tapados → 0).
  - `'el franco de un mes que se queda sin días libres, con el último día del mes'`: el franco de octubre con vacaciones del 01/12 al 31/12 **no** avisa; con vacaciones del 01/12/2026 al 31/01/2027 avisa «Tu franco de octubre se queda sin días libres: se usa hasta el 31/01/2027.».
  - `'… y el franco que la carga usa no se queda sin días: lo que queda es lo que avisa'` y `'cada aviso en su orden: las vacaciones, el franco, la franquicia y las otras cargas'`: los textos nuevos y la ventana entera.
  - `'PLANTA: el franco de octubre sale del 23/10 al 30/10, el último día hábil del mes'`: mismas fechas y la misma clave `franco-2026-10`; el texto, «Tenés 1 franco compensatorio de agosto sin cargar: cargalo hasta el sábado 31/10. Se usa hasta el 30/11/2026.».
  - `'PLANTA: los días de la licencia 2024 salen desde el primer día hábil de diciembre'`: las claves no cambian; los textos de los francos, sí.
  - `describe('el franco o las horas a favor sin ningún día libre en su mes (spec 2026-10-28, 3.7)')`: `'el 23/12, con vacaciones que tapan todo diciembre, el email no nombra el franco'` pasa a tapar diciembre y enero; con solo diciembre tapado, lo nombra. `'un día libre del mes que ya pasó alcanza: …'`, igual con la ventana. Los de las horas a favor de contrato no se tocan.
  - `'nada tira'`: con filas de francos sin `usar_hasta`.
- [ ] **Step 2:** `tests/emails-fixtures.js`: el aviso de muestra `franco-2026-10` con el texto nuevo (agosto, 31/10, 30/11/2026).
- [ ] **Step 3:** `node --test tests/mi-espacio-reglas.test.js tests/email-diseno.test.js` → fallan los cambiados.
- [ ] **Step 4:** implementar `diasLibresDelFranco`, `textoDeLoQueQueda` (la fila del cálculo, por `mes_trabajado === mesHorasDe(fila)`), `avisosDeLaCarga` (los francos con `diasLibresDelFranco`; las horas a favor siguen con `diasLibresDelMes`), `avisosDeVencimiento` (la fila de `mes_de_uso` igual al mes de hoy, el tramo y la clave de siempre, `diasLibresDelFranco` con `ocupadas`) y los tres textos. Comentarios al día.
- [ ] **Step 5:** `node --test tests/mi-espacio-reglas.test.js tests/email-diseno.test.js` → todo verde.
- [ ] **Step 6:** commit `feat(mi-espacio): el aviso de la carga y el email del franco, con su ventana`.

### Task 4: el Resumen

**Modelo:** Sonnet, esfuerzo alto.

**Files:**
- Modify: `services/miEspacioResumen.js`
- Test: `tests/mi-espacio-resumen.test.js`

**Interfaces:**
- Consume: `mesHorasDe`, `diasLibresDelFranco` y las filas de `francosDe` (Task 2 y Task 3).
- Produce: los textos de la sección 8 de la spec; en `filaDeLicencia`, un franco de la modalidad trae `de_licencias_texto` («Por las horas extras de octubre de 2026.») y la clave `borrar_aviso` (el texto de la spec si su M+2 ya terminó; si no, `''`). Las filas de otros tipos no llevan `borrar_aviso`.

- [ ] **Step 1: tests que cambian** (con `PLANTA`, hoy 26/10/2026):
  - `'Vence pronto: el franco de octubre, las horas de franquicia y los días de la licencia 2024, por fecha, cada uno con su línea'`: `{ fecha: '2026-10-31', dia: '31', mes: 'oct', titulo: '1 franco compensatorio de agosto', texto: 'Cargalo hasta el sábado 31/10, en 5 días. Se usa hasta el 30/11/2026.', accion: { texto: 'Cargarlo', tipo: 'franco' } }`.
  - `'Vence pronto con dos francos sin usar: en plural'`: «2 francos compensatorios de …», «Cargalos hasta … Se usan hasta ….».
  - `'Vence pronto según los días corridos que faltan: mañana, hoy y ya pasó, en singular o en plural'`: el franco, «Cargalo hasta mañana. Se usa hasta el ….» y «Cargalo hoy. Se usa hasta el ….»; el franco no tiene «ya pasó» (las horas a favor de contrato, sí, como hoy).
  - `'el franco de octubre ya usado no está en Vence pronto'`, `'el 30/09 no trae …'` y `'Vence pronto: el 30/09 no; el 01/10 sí, y la marca de la pestaña'`: solo los textos del franco, si los comparan.
  - `describe('Vence pronto sin días libres en el mes (spec 2026-10-28, 3.7)')`: `'con vacaciones que tapan todo diciembre, el franco sigue, sin el botón y con por qué'` pasa a tapar diciembre y enero, con «No te quedan días libres hasta el 31/01/2027 para usarlo.»; con solo diciembre tapado, tiene el botón. `'un día libre del mes, aunque ya pasó, alcanza …'`, `'ese día no cuenta si es feriado o lo ocupa otra licencia …'` y `'con dos francos, «usarlos»'`, con la ventana entera.
  - `'las pastillas: los francos de este mes a dos más, y lo no utilizado'`: `[{ numero: '1', mes: 'Agosto', nota: 'Cargalo hasta el 31/10', estado: 'vence' }, { numero: '1', mes: 'Septiembre', nota: 'Se carga en noviembre', estado: 'disponible' }, { numero: '1', mes: 'Octubre', nota: 'Sigue sumando', estado: 'pendiente' }]` y `previo: { numero: '1', titulo: 'Junio', nota: 'No utilizado previamente' }`.
  - `'una pastilla del mes con todo usado, y un mes sin francos que no va'`: «Todos usados», con el rótulo del mes de las horas.
  - `'los tipos de «Cargar licencia», con lo que queda, sin el uso autorizado'` y `'el franco de la opción: el primer mes con francos para usar'` (pasa a `'el franco de la opción: solo lo que se carga este mes'`): «1 de agosto · se usa hasta el 30/11», «2 de agosto · se usan hasta el 30/11» y «Ninguno para cargar este mes» (también cuando solo el mes que viene tiene francos).
  - `'los faltantes, con su texto neutro'`: el mes de las horas.
  - `'los meses trabajados, del más nuevo al más viejo, con los textos de la maqueta'`: `uso_texto` «Diciembre 2026 y enero 2027», «Noviembre 2026 y diciembre 2026», «Octubre 2026 y noviembre 2026», «—» y «Agosto 2026 y septiembre 2026»; la situación de septiembre, «Se carga en noviembre», y la de agosto, «1 usado el 23/10 · 1 para cargar hasta el 31/10».
  - `'cuando termina el mes de uso, y todos usados'` y `'un mes trabajado sin horas (solo un uso de más) no va en la tabla'`: verdes; ajustar solo si comparan `uso_texto`.
  - Las filas de la lista de `PLANTA` (el `deepEqual` de las filas): el franco del 23/10 suma `de_licencias_texto: 'Por las horas extras de agosto de 2026.'` y `borrar_aviso: ''`.
- [ ] **Step 2: tests nuevos:** con hoy 05/01/2027 y un franco del 20/01/2027 con `mes_horas: '2026-10'`, su fila dice «Por las horas extras de octubre de 2026.» y `borrar_aviso` es «Si lo borrás, no se puede volver a cargar: el plazo para cargarlo fue hasta el 31/12/2026. Para cambiar el día, corregilo.»; con hoy 15/12/2026, `''`. Un franco fuera de la modalidad no lleva ninguno de los dos textos.
- [ ] **Step 3:** `node --test tests/mi-espacio-resumen.test.js` → fallan los cambiados.
- [ ] **Step 4:** implementar: `textoDelFrancoPorCargar` y `venceProntoDe` (la fecha es `cargar_hasta`; contrato sigue con `textoDeLoQueVence` y `diasLibresDelMes`), `textoSinDiasLibres` (la rama del franco recibe `usar_hasta`), `pastilla` y `previoDe` (la rama de planta), `quedaDelTipo`, `situacionDeLosFrancos`, `uso_texto` y `filaDeLicencia`.
- [ ] **Step 5:** `node --test tests/mi-espacio-resumen.test.js tests/mi-espacio-reglas.test.js tests/email-diseno.test.js` → verde (`emailTemplates.js` importa del Resumen por las reglas de los eventos).
- [ ] **Step 6:** commit `feat(mi-espacio): el Resumen y la tabla con el plazo nuevo del franco`.

### Task 5: la base — `estadosDe` y el controlador

**Modelo:** Sonnet, esfuerzo alto.

**Files:**
- Modify: `services/miEspacioDatos.js` (`COLUMNAS_LICENCIA_MIA`, `aLicencia`), `controllers/miEspacioController.js` (el `INSERT` de `cargarLicenciaMia` y el `UPDATE` de `corregirLicenciaMia`)
- Test: `tests/mi-espacio-api.test.js`

- [ ] **Step 1: tests** en `tests/mi-espacio-api.test.js`:
  - cambia `'borrar unas horas extras deja un faltante, sin frenar (corregirlas, tampoco)'`: el faltante dice el mes de las horas (`mesEnFrase(mesMas(mesDeUso, -2))`);
  - nuevos, con el reloj de verdad y fechas relativas a hoy (7 horas extras en el mes de hoy menos dos, por SQL): un `POST` de franco con un día hábil del mes de hoy o del siguiente → 201 y `mes_horas` es el mes de hoy menos dos; con `mes_horas: '2020-01'` en el cuerpo → lo mismo; un `PUT` que lo mueve a otro día de su ventana → 200 y el mismo `mes_horas`; un `PUT` que lo pasa a `medica` → `mes_horas` NULL; un `POST` de otro tipo → NULL; un `POST` con el día dos meses después → 400 en `desde`; un segundo franco → 400 «No tenés francos de …»;
  - nuevos, con el controlador directo y `mock.timers` (como los de la línea 3376): hoy 15/12/2026, franco del 20/01/2027 con 7 h el 07/10/2026 → 201, `'2026-10'`, y `GET …/nota` dice «realizadas en octubre de 2026, el día miércoles 20 de enero de 2027.»; hoy 05/01/2027, `PUT` al 22/01 → 200 y `'2026-10'`; `PUT` al 01/02 → 400; un franco cargado por SQL sin `mes_horas` y corregido a otro mes → queda escrito el respaldo de la fecha vieja.
- [ ] **Step 2:** implementar: `mes_horas` en la lista de columnas y en `aLicencia` (`fila.mes_horas ?? null`); el `INSERT` y el `UPDATE` escriben `datos.mes_horas ?? null` (unos días restituidos y los demás tipos, NULL). Comentarios al día.
- [ ] **Step 3 (coordinadora):** `node --test tests/mi-espacio-api.test.js tests/permisos.test.js`, con la migración ya corrida en la base local (Task 1, Step 3).
- [ ] **Step 4:** commit `feat(mi-espacio): la carga de un franco guarda el mes de sus horas`.

### Task 6: la nota

**Modelo:** Opus, esfuerzo extra.

**Files:**
- Modify: `services/miEspacioNota.js` (`CUERPOS.franco`, `notaDeLicencia` y el comentario de `mesDeLasHorasExtras`)
- Test: `tests/mi-espacio-nota.test.js`, `tests/mi-espacio-nota-word.test.js`

- [ ] **Step 1: tests.**
  - `'franco: las horas extras de dos meses antes, también cruzando el año'` pasa a `'franco: el mes de sus horas; sin él, dos meses antes de su día'`: los dos casos de hoy quedan (sin `mes_horas`) y se suman `{ desde: '2027-01-20', mes_horas: '2026-10' }` → «… realizadas en octubre de 2026, el día miércoles 20 de enero de 2027.», `{ desde: '2026-12-14', mes_horas: '2026-10' }` → igual que hoy, y un `mes_horas` que no es un mes (`'2026-13'`, `''`, `7`) → el respaldo.
  - `'las salidas no cambian el franco ni los demás tipos'` y `'un franco en un día que pasó a feriado sigue teniendo nota: no cuenta días'`: verdes sin tocarlos.
  - `tests/mi-espacio-nota-word.test.js`: un franco con `mes_horas` da en el Word el mismo renglón que la hoja.
- [ ] **Step 2:** `node --test tests/mi-espacio-nota.test.js tests/mi-espacio-nota-word.test.js` → fallan los nuevos.
- [ ] **Step 3:** implementar: `notaDeLicencia` le pasa a `CUERPOS[tipo]` el mes de `mesHorasDe(licencia)` y `CUERPOS.franco` lo escribe con `mesEnFrase`; el texto no cambia. `leerLaNota` no se toca (la licencia ya trae `mes_horas` por `aLicencia`).
- [ ] **Step 4:** `node --test tests/mi-espacio-nota.test.js tests/mi-espacio-nota-word.test.js tests/notas-word.test.js` → verde.
- [ ] **Step 5:** commit `feat(mi-espacio): la nota del franco dice el mes de sus horas`.

### Task 7: la página

**Modelo:** Sonnet, esfuerzo alto.

**Files:**
- Modify: `public/js/mi-espacio.js` (`NOTA_DE_LOS_FRANCOS`, `MESES_HASTA_EL_FRANCO`, `textoDeLaSuma`, `textoDeConfirmacion` y sus comentarios), `public/mi-espacio.html` (el `?v=`), `tests/paginas.test.js` (`VERSION_MI_ESPACIO` y su comentario)
- Test: `tests/mi-espacio-frontend.test.js`, `tests/paginas.test.js`

- [ ] **Step 1: tests.**
  - `'la suma de las horas extras: lo del día y lo que lleva el mes, con lo que da'` y `'«Cargar horas extras»: la suma mientras se escribe, el POST y, al guardar, la pestaña y el Resumen'`: «… para cargar en diciembre.» (y julio, octubre) en lugar de «para usar en».
  - `'cada mensaje copiado de MENSAJES_MI_ESPACIO es el del servidor, y las constantes también'`: suma `assert.equal(M.MESES_HASTA_EL_FRANCO, MESES_HASTA_EL_FRANCO)`.
  - `'planta: la tabla de francos, mes por mes, con los textos del servidor'`: la nota de debajo, la nueva; las filas de muestra, con los textos nuevos del servidor.
  - nuevo: `textoDeConfirmacion` con `borrar_aviso` lo agrega al final, después de «También se anula en Configuración → Licencias.» si está; sin la clave o con `''`, lo de hoy.
  - Las fixtures de «Vence pronto», las pastillas y el cálculo (`'«Vence pronto»: un aside …'`, `'los francos o las horas a favor, mes por mes, en una línea: …'`, `'el cálculo: cada aviso del servidor …'`, `'«Vence pronto» sin días libres: …'`): la página imprime lo que llega; se actualizan los textos de muestra a los nuevos, sin cambiar lo que prueban.
  - `tests/paginas.test.js`: `VERSION_MI_ESPACIO = '20261236'`.
- [ ] **Step 2:** `node --test tests/mi-espacio-frontend.test.js tests/paginas.test.js` → fallan los cambiados.
- [ ] **Step 3:** implementar. Antes, comprobar que `20261236` nunca se sirvió con otro contenido: `git log --oneline -S'mi-espacio.js?v=20261236' -- public/mi-espacio.html` no da nada; si da, el próximo libre.
- [ ] **Step 4:** `node --test tests/mi-espacio-frontend.test.js tests/paginas.test.js` → verde.
- [ ] **Step 5:** commit `feat(mi-espacio): la página con los textos del plazo nuevo del franco`.

### Task 8: el email, contra la base

**Modelo:** Sonnet, esfuerzo alto.

**Files:**
- Test: `tests/mi-espacio-avisos.test.js` (no cambia ningún archivo de `services/`: el texto sale de las reglas)

- [ ] **Step 1:** `FRANCO_DE_OCTUBRE` pasa a «Tenés 1 franco compensatorio de agosto sin cargar: cargalo hasta el sábado 31/10. Se usa hasta el 30/11/2026.» y `FRANCO_DE_ABRIL` a «Tenés 1 franco compensatorio de febrero sin cargar: cargalo hasta el viernes 30/04. Se usa hasta el 31/05/2027.» (con las horas de su fixture; si son de otro mes, el que corresponda).
  `'el franco sin ningún día libre en su mes no se nombra (spec 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.7)'`: las licencias tapan los dos meses de la ventana; con solo el primero tapado, sale.
  `'el tramo: el 22/10 no manda nada, el 23/10 manda un email a su casilla y el 26/10 no lo repite'` y los demás, sin cambios: el tramo y la clave son los de siempre.
- [ ] **Step 2 (coordinadora):** `node --test tests/mi-espacio-avisos.test.js`.
- [ ] **Step 3:** commit `test(mi-espacio): el email de vencimiento con el texto nuevo del franco`.

### Task 9: los documentos

**Modelo:** Sonnet, esfuerzo alto.

**Files:**
- Modify: `docs/temas/mi-espacio.md`, `docs/temas/mi-espacio-paso-y-avisos.md`, `docs/temas/mi-espacio-nota-word.md`, `docs/temas/base-de-datos.md`, `docs/temas/despliegue.md`
- Test: `tests/documentos.test.js`

- [ ] **Step 1:** lo que dice la sección 14 de la spec, reemplazando oraciones (un renglón por oración, lo vigente, sin «pasó a» ni «desde la entrega»):
  - `mi-espacio.md` (pesa 55 KB de 60: no puede crecer más de 3 KB): la regla de las horas extras de planta, `francosDe` con sus claves, `mes_horas` y `mesHorasDe`, la validación de la ventana, `diasLibresDelFranco`, el aviso de la carga, `vence_pronto` (la línea propia del franco y `cargar_hasta`), las pastillas, la tabla, la fila con «Por las horas extras de …» y `borrar_aviso`, la suma de «Cargar horas extras» y `MESES_HASTA_EL_FRANCO` entre las copias con paridad;
  - `mi-espacio-paso-y-avisos.md`: el renglón del franco en el email y que no se nombra sin días libres en toda su ventana;
  - `mi-espacio-nota-word.md`: el mes de las horas de un franco sale de `mes_horas` (`mesHorasDe`), con su respaldo;
  - `base-de-datos.md`: `mes_horas` en la lista de columnas y una sección «El mes de las horas de un franco» (qué es, quién la escribe, el respaldo, la migración obligatoria y antes del código, el código anterior con la columna, el rollback y lo que se pierde), con el modelo de «Las horas acumuladas»;
  - `despliegue.md`: la fila 44 (`migracion-mi-espacio-franco-plazo.sql`, su rollback y «Se pierde de qué mes son las horas de cada franco (listarlos antes con la consulta de su cabecera). Si el código nuevo ya salió, antes los archivos anteriores y Restart») y, en «Pendientes con fecha», «Antes del jueves 17/12/2026: el plazo nuevo del franco de planta, con SQL».
- [ ] **Step 2:** `node --test tests/documentos.test.js` → verde (los topes de 60 KB por documento y 600 caracteres por renglón).
- [ ] **Step 3:** commit `docs(mi-espacio): el plazo nuevo del franco`.

### Cierre

- [ ] **Coordinadora:** `npm test` completo, con la migración corrida en la base local → el resultado de antes de empezar más los tests nuevos.
- [ ] **Revisión final con Fable 5.2, esfuerzo alto**, sobre el diff de la rama contra `a3ccda5`, con el Review Focus; cada hallazgo real, arreglado con su test.
- [ ] **La prueba pedida** (sección 13 de la spec), fuera del repo: una copia de la base con otro nombre y la migración corrida, el controlador directo con `mock.timers` en el 15/12/2026, `updated_at` llevado al 15/12 en la copia, sin envíos; entrega en `~/Desktop/RPAD-franco-plazo/`.
- [ ] Merge en main y push.
- [ ] **Kit** `~/rpad-kits/RPAD-deploy-mi-espacio-franco-plazo` contra `a3ccda5`: `sql/01-migracion-mi-espacio-franco-plazo.sql`, siete archivos (`services/miEspacioReglas.js`, `services/miEspacioResumen.js`, `services/miEspacioDatos.js`, `services/miEspacioNota.js`, `controllers/miEspacioController.js`, `public/js/mi-espacio.js` y `public/mi-espacio.html`), la vuelta atrás con su rollback y `VERIFICACION.txt`.
  `PASOS.txt`: comprobar `mi-espacio.js?v=20261235`, respaldo, el SQL con su verificación, los archivos, Restart, Ctrl+F5 y mirar; el 16/12 después de las 14:00 y fuera de las medias horas.

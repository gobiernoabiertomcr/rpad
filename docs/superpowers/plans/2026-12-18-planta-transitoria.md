# La planta transitoria — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que el RPAD tenga el vínculo «Planta transitoria» (en Mi espacio, modalidad 'planta'), con su renglón propio en las notas y con las horas de franquicia de cada año configurables por la persona, 42 si nadie las cambia.

**Architecture:** un valor nuevo al final del enum `usuarios.vinculo` y una columna nueva, `mi_espacio_anios.horas_franquicia` (NULL es 42), en una sola migración aditiva.
Mi espacio sigue mirando solo la modalidad: el vínculo nuevo entra por `MODALIDAD_DEL_VINCULO` y `TEXTO_MODALIDAD`, juntos, y nada más de sus reglas lo nombra.
El tope de la franquicia deja de ser el 42 fijo y sale de un solo lugar, `topeDe('franquicia', anio, anios)`, que lee la fila de ese año sin heredar; todo lo que cuenta la franquicia ya pasa por ahí o pasa a hacerlo.
En las notas, el dato de contrato sigue viajando como el booleano `contratado`, sin cambios, y a su lado viaja un segundo booleano, `transitoria`: los textos salen de `cargoEnTexto` y `renglonesDeFirma`, que eligen el renglón.

**Tech Stack:** Node 22, Express 4, MariaDB 10.6+ (mysql2/promise), vanilla JS, PDFKit, docx, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-18-planta-transitoria-design.md`.
El executor la lee entera, con su maqueta (`docs/superpowers/specs/2026-12-18-planta-transitoria-mockups/`: lo nuevo está marcado «MAQUETA» en `js/mi-espacio.js`, `mi-espacio.html` y `js/api.js`; sus cifras son inventadas y no van a ningún test).
Si el plan y la spec no coinciden, manda la spec y se avisa.

## Global Constraints

- **Repositorio público.** Ningún nombre real, email real ni dato de producción, tampoco en tests, comentarios, SQL, documentos ni commits. Las personas de los ejemplos son las inventadas que ya están en cada archivo de test (`tests/fixtures/mi-espacio-casos.js`: Laura Gómez, Sofía Paz, Julieta Ferreyra; «Persona Titular», «Persona Autorizada», «Persona Editora» en los de las notas; Paula Benítez y Rocío Ibarra en los del Word). Nada sobre licencias reales de nadie.
- **Los textos, al pie de la letra:**
  - el vínculo: `planta_transitoria`, «Planta transitoria»; el select, en este orden: Sin dato, Planta permanente, Planta transitoria, Planta política, Contrato (sin designación formal);
  - `sinModalidad`: «Pedile a administración que cargue tu modalidad (planta permanente, planta transitoria, planta política o contrato) en Configuración → Usuarios.»;
  - el renglón de la firma: «Personal de planta transitoria, cumpliendo funciones de»; en un párrafo: «personal de planta transitoria, cumpliendo funciones de {cargo}»;
  - el grupo del modal: «Franquicia {año}», «Horas que te corresponden» y la ayuda «42 horas por año. Si Recursos Humanos te asignó otra cantidad para este año (por ejemplo, porque empezaste en planta durante el año), escribila.»;
  - el error del campo: `horasFranquicia`, «Escribí un número entero de 1 a 42.» (el de la maqueta aprobada; va con sus vecinos «Escribí un número de 0 a N.» y «Escribí las horas de a media hora.»).
- **Lenguaje neutro** (nunca «tardanza», «demora», «atraso», «sin respuesta», «sin entregar» ni «no mandó»); «de» + «el» es «del» y «a» + «el» es «al».
- **Lo de contrato no cambia de salida.** Los tests que hoy fijan «Personal contratado, cumpliendo funciones de» y «personal contratado, cumpliendo funciones de» siguen verdes sin tocar su texto. Lo único que cambia en tests que ya están es la forma de un objeto (una clave nueva en `false` o `null`) o una lista que suma el valor nuevo: cada tarea los nombra. Si deja de pasar un test que la tarea no nombra, se arregla el código, no el test, o se para y se avisa.
- **No se tocan:** `Utils.textoCargo`, `public/js/usuarios.js`, `controllers/usuariosController.js`, `controllers/authController.js`, `routes/index.js`, `auth.js`, `main.js`, `services/miEspacioNotaWord.js`, `services/notasDigitalesPdf.js`, `services/notasDigitalesWord.js`, `services/miEspacioPaso.js`, `services/miEspacioAvisos.js`, `services/emailTemplates.js`, `services/licencias*.js`, ni `TOPES`, `MODALIDADES`, `TIPOS_POR_MODALIDAD`, `anioVigente`, `fueraDeLaModalidad`, `tieneSaldoInicial`. Si una tarea parece necesitar uno de estos, se para y se pregunta.
  `services/miEspacioResumen.js` se toca solo en la Task 3, para el singular de la franquicia en `tanqueDeTope` y el comentario que nombra los vínculos; en `services/notasDigitalesPdf.js` y `services/miEspacioNotaWord.js` los comentarios que dicen «renglón del personal contratado» quedan como están, a propósito (el estilo `contratado` es el de los dos renglones: lo dice `notas-digitales.md`).
- **Las firmas de las funciones compartidas no cambian:** `topeDe(tipo, anio, anios)`, `cargoEnTexto(objeto)` y `renglonesDeFirma(objeto)` reciben lo mismo; las dos últimas leen además la clave `transitoria` del objeto (lo que falta se lee `false`). La única firma que crece es `muestraDeFirma(nombre, cargo, contratado, transitoria = false)` de `perfil.js`, con un cuarto parámetro optativo, para que sus llamadas de hoy sigan valiendo.
- **El 0 es un valor:** `??`, nunca `||`. Lo que no llega no pisa: un `PUT /anio` sin `horas_franquicia` (una pestaña con la página anterior) deja la guardada como estaba.
- **Las reglas son puras:** sin pool ni `Date` local, hoy por parámetro. Ninguna tira.
- **El servidor manda.** Las copias del navegador son cinco, atadas por paridad: `MENSAJES_FORMULARIOS.horasFranquicia`, `TOPE_DE_FRANQUICIA` y `camposConLoElegido` de la página de Mi espacio, `Utils.textoVinculo` (con `TEXTO_MODALIDAD`) y `RENGLON_FIRMA_TRANSITORIA` de `perfil.js`.
- **Lo ya enviado no cambia:** una nota guardada (`pdf`, `html`, `anexo_pdf`) no se regenera; una nota nueva o una reiteración sale con el vínculo del día.
- **La migración,** una sola (`database/updates/migracion-planta-transitoria.sql`), aditiva, repetible, sin `USE`, sin `CHECK` y sin `UPDATE`; su vuelta atrás no mueve `updated_at`. Va antes que el código, y las dos cosas van también en `database/schema.sql`.
- **La base local `datospublicos_mcr_rpad` es compartida y de solo lectura para esta rama.** La migración la corre la coordinadora (Task 1, Step 6); ningún implementador la corre. Con ella puesta, `tests/schema.test.js` de los otros worktrees falla hasta el merge: la coordinadora elige el momento. Nunca `docker compose` desde el worktree, nunca `down -v`.
- **Tests.** Cada implementador corre solo los archivos puros de su tarea, con `node --test tests/<archivo>.test.js`. Los que usan la base (`schema`, `permisos`, `usuarios-panel`, `mi-espacio-api`, `notas-licencias`, `notas-auditoria`, `auditoria-datos`, `notas-firma-digital-motor`, `notas-motor`, `notas-digitales-word`: este último levanta un servidor y crea su base) y `npm test` los corre la sesión, con el contenedor libre: una sola suite por contenedor. Ningún test nuevo llama a `/api/cron/*`: se llama al servicio con un hoy fijo.
- **Versiones** (el más alto en uso es `20261244`; antes de usar cada una, `grep -rn '<número>' public tests` no da nada; si da, el siguiente libre):
  - `VERSION` (`auth.js`, `main.js` y `api.js`): `20261204` → `20261245`, en la Task 2. `perfil.js` y `admin.js` también llevan hoy `20261204` con su propia constante: se reemplaza solo en `js/auth.js?v=`, `js/main.js?v=` y `js/api.js?v=`, nunca con un reemplazo global del número.
  - `VERSION_MI_ESPACIO`: `20261237` → `20261246`, en la Task 5.
  - `VERSION_PERFIL`: `20261204` → `20261247`, en la Task 7.
- **Estilos y páginas:** ninguna clase ni id empieza con `ad-`; `<script src="js/X.js…"></script>` a secas; en Mi espacio, sin `maxlength`, y estilos solo con los tokens `--sg-*`.
- **Modelos:** cada tarea dice el suyo y por qué. Cada una se revisa con Fable 5.2, esfuerzo alto, antes de pasar a la siguiente.
- **Commits** chicos, uno por tarea (más los arreglos de su revisión), en español, con el formato del repo y la línea `Co-Authored-By` del modelo que implementó. `git push` de la rama `claude/planta-transitoria-79b51e` después de cada tarea (cortes de luz).
- **`.claude/rules/` no cambia** (es ruta protegida); solo la tocaría el plan B de la Task 8, en un paso de la sesión.
- Los números de renglón de este plan y del escaneo cambian; los nombres de las funciones y de los tests, no: se busca por nombre.

## Review Focus

Lo que la spec implica y sus secciones no nombran como test; cada uno tiene el suyo en la tarea que dice.

1. **Un select sin la opción borra el vínculo.** Si `configuracion.html` no tiene una `<option>` por cada valor de `VINCULOS`, abrir a esa persona y guardar manda `vinculo: null`: cada valor de la lista tiene su opción (Task 2).
2. **Un número raro en la base no deja la franquicia sin tope.** El código lee un tope de 0 o menos como «sin tope»: un `horas_franquicia` de 0, negativo, de más de 42 o no entero (puesto por SQL) se lee 42 (Task 3).
3. **La pestaña con la página anterior.** Un `PUT /anio` sin `horas_franquicia` sobre un año con 21 guardadas las deja en 21; sobre un año sin fila, la crea con NULL (Task 4).
4. **Bajar el número por debajo de lo usado.** El `PUT` se guarda, el Resumen sale (el tanque en 0 «de N horas», nunca negativo), queda el aviso ámbar y una franquicia nueva de ese año no se puede cargar; lo demás se carga (Task 3 y Task 4).
5. **El renglón largo en el PDF.** «Personal de planta transitoria, cumpliendo funciones de» mide unos 196 pt en 8 pt y la firma tiene 200: entra en una línea, con una firma y con dos, y el cierre sigue entero en la última hoja (Task 6).
6. **El arranque de otro año.** Con el arranque en 2026 y el modal abierto en 2027, el máximo de «Horas de franquicia» de «Para arrancar» es el de 2026, no el número que se escribe para 2027 (Task 3 y Task 5).

## File Structure

- `database/updates/migracion-planta-transitoria.sql` y `rollback-planta-transitoria.sql` (nuevos); `database/schema.sql`.
- `services/usuariosReglas.js`: `VINCULOS`.
- `services/miEspacioReglas.js`: el vínculo (las dos tablas y el mensaje), el tope de la franquicia por año, el campo del saldo inicial, `validarAnio` y su mensaje.
- `services/miEspacioDatos.js` y `controllers/miEspacioController.js`: leen y escriben la columna.
- `services/notasDigitalesContenido.js`: los dos renglones, `marcasDelVinculo`, `renglonDeFirmaDe`, `cargoEnTexto`, `renglonesDeFirma`, la firma de la nota y «Propuesto por».
- `services/firmasService.js`, `services/notasDigitalesFirmas.js`, `services/notasDigitales.js`, `services/auditoriaService.js`: llevan `transitoria` al lado de `contratado`.
- `services/miEspacioNota.js`: la firma y el párrafo del encargo de la nota de licencia.
- `public/js/api.js` (`Utils.textoVinculo`), `public/configuracion.html` (el select), `public/js/mi-espacio.js` y `public/mi-espacio.html` (el grupo), `public/js/perfil.js` (la muestra) y los `?v=` de las páginas.
- `docs/temas/`: los de la sección «Documentos» de la spec.

El orden no es libre: la migración va primero (desde la Task 4, `estadosDe` lee la columna); la Task 4 consume las reglas de la Task 3 y la Task 5, la API de la Task 4; la Task 7 consume lo que exporta la Task 6.
Las Tasks 6 y 7 no dependen de las Tasks 3 a 5.

---

### Task 1: el vínculo nace — la migración, `schema.sql` y las listas del servidor

**Modelo:** Opus, esfuerzo alto (migración y reglas).
**Leer antes:** la spec, `CLAUDE.md` y `docs/temas/base-de-datos.md` y `docs/temas/despliegue.md` (un subagente no recibe `.claude/rules/`).

**Files:**
- Create: `database/updates/migracion-planta-transitoria.sql`, `database/updates/rollback-planta-transitoria.sql`
- Modify: `database/schema.sql`; `services/usuariosReglas.js` (`VINCULOS`); `services/miEspacioReglas.js` (`MODALIDAD_DEL_VINCULO`, `TEXTO_MODALIDAD`, `MENSAJES_MI_ESPACIO.sinModalidad`)
- Test: `tests/schema.test.js`, `tests/usuarios-reglas.test.js`, `tests/usuarios-panel.test.js`, `tests/mi-espacio-reglas.test.js`, `tests/mi-espacio-resumen.test.js`, `tests/mi-espacio-api.test.js`

**Interfaces (produce):**
- El enum `usuarios.vinculo`: `enum('planta_permanente','planta_politica','contrato','planta_transitoria') DEFAULT NULL`.
- La columna `mi_espacio_anios.horas_franquicia tinyint(4) DEFAULT NULL`, después de `estudios`.
- `VINCULOS = ['planta_permanente', 'planta_politica', 'contrato', 'planta_transitoria']`, en el orden del enum.
- `modalidadDe('planta_transitoria') === 'planta'` y `TEXTO_MODALIDAD.planta_transitoria === 'Planta transitoria'`.
- Al terminar esta tarea la columna existe y nadie la lee todavía (Task 4).

Moldes: `migracion-mi-espacio-maternidad.sql` y su rollback (el `MODIFY` con la lista entera, la columna con `IF NOT EXISTS`, las filas que pasan a otro valor sin mover `updated_at`, las cabeceras); en `tests/schema.test.js`, `describe('migracion-mi-espacio-maternidad.sql')` y, para un enum de `usuarios`, `describe('rollback-notas-dgmit.sql')`.

- [ ] **Step 1: tests del esquema que fallan** (`tests/schema.test.js`):
  - En `'usuarios admite el rol superadmin, contraseña nula, cargo, vínculo, …'`: `"usuarios.vinculo enum('planta_permanente','planta_politica','contrato','planta_transitoria') null=YES default=NULL key="`. Arriba, dos constantes (`VINCULO` y `VINCULO_ANTES`, con tres valores), como `TIPO_DE_LICENCIA*`.
  - En la lista exacta de `'Mi espacio: seis tablas con sus columnas, claves y FK'`, después de `mi_espacio_anios.estudios`: `'mi_espacio_anios.horas_franquicia tinyint(4) null=YES default=NULL key='`.
  - En `describe('migracion-mi-espacio.sql')`, que vuelve a crear `mi_espacio_anios` sin la columna: sus dos cadenas («desde la estructura de main…» y la del rollback, donde vuelve a migrar) corren además `migracion-planta-transitoria.sql`, después de `MIGRACION_MATERNIDAD`. Ningún otro bloque recrea esa tabla. `TOTAL_DE_TABLAS` no cambia.
  - Nuevo, con el molde de `'el tipo de una licencia de Mi espacio: el enum de schema.sql es TIPOS_LICENCIA…'`: el enum de `usuarios.vinculo` de `schema.sql` es `VINCULOS` de `services/usuariosReglas.js`, en su orden, y `VINCULO` dice lo mismo.
  - Un `describe('migracion-planta-transitoria.sql')` nuevo, con la base `rpad_schema_planta_transitoria_test`:
    - la migración se pega tal cual: exactamente tres sentencias, en este orden (`SET NAMES utf8mb4`; ``ALTER TABLE `usuarios` MODIFY `vinculo` enum('planta_permanente','planta_politica','contrato','planta_transitoria') DEFAULT NULL``; ``ALTER TABLE `mi_espacio_anios` ADD COLUMN IF NOT EXISTS `horas_franquicia` tinyint(4) DEFAULT NULL AFTER `estudios` ``), sin `USE`, `DELIMITER`, `CHECK`, `UPDATE`, `DROP` ni `RENAME`;
    - su cabecera dice: la spec; «Solo agrega»; «el código anterior sigue funcionando» (no conoce el vínculo nuevo, lo rechaza con 400 y nunca guarda `'planta_transitoria'`; no lee la columna); «al final de la lista»; «Lo valida la API, sin CHECK»; «No carga datos» (el vínculo de cada persona se cambia en Configuración → Usuarios, después del código y con la página recargada); «ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-maternidad.sql»; «Es obligatoria», con `estadosDe` (sin la columna, todo Mi espacio da error); «Se puede volver a correr»; «Para deshacer: rollback-planta-transitoria.sql»; y las dos verificaciones comentadas (`SHOW COLUMNS FROM usuarios LIKE 'vinculo'` y `SHOW COLUMNS FROM mi_espacio_anios LIKE 'horas_franquicia'`);
    - el rollback son exactamente cuatro sentencias, en este orden: `SET NAMES utf8mb4`; ``UPDATE `usuarios` SET `vinculo` = 'planta_permanente', `updated_at` = `updated_at` WHERE `vinculo` = 'planta_transitoria'``; el `MODIFY` con los tres valores de antes y `DEFAULT NULL`; ``ALTER TABLE `mi_espacio_anios` DROP COLUMN IF EXISTS `horas_franquicia` ``;
    - su cabecera dice: el orden (archivos anteriores y Restart primero); que hace falta si alguien ya tiene el vínculo nuevo (con el código anterior queda sin modalidad en Mi espacio, y guardarla en Configuración le deja el vínculo vacío); que esas personas pasan a planta permanente, la misma modalidad, sin cambiar `updated_at`, y que el vínculo anterior de cada una no se recupera (el historial conserva `planta_transitoria` y el código anterior lo muestra vacío); que se pierden las horas de franquicia de cada año (vuelven a 42); que va antes que `rollback-mi-espacio.sql` y que `rollback-usuarios-superadmin.sql`; «Se puede volver a correr». Trae las dos consultas que solo cuentan (`SELECT COUNT(*) FROM usuarios WHERE vinculo = 'planta_transitoria'` y `SELECT COUNT(*) FROM mi_espacio_anios WHERE horas_franquicia IS NOT NULL`) y ningún `SELECT` que liste personas (`SELECT id`, `username`, `nombre_completo`, `usuario_id`);
    - la columna está en `schema.sql` y en la base del `.env`, justo después de `estudios`, y el enum de las dos termina en `'planta_transitoria'`;
    - desde la estructura de main (el enum de tres y sin la columna) la migración deja la de `schema.sql` (columnas, claves e índices de `usuarios` y de `mi_espacio_anios`) y se repite sin cambiar nada; una persona de cada vínculo de antes y una sin vínculo, con un `updated_at` puesto a mano en el pasado, y una fila de `mi_espacio_anios` cargada antes quedan con su vínculo, **con el mismo `updated_at`** y con `horas_franquicia` NULL;
    - el rollback, con una persona `planta_transitoria` (con su `updated_at` en el pasado), una de contrato, una sin vínculo y una fila de `mi_espacio_anios` con 21: la primera queda `planta_permanente` con el mismo `updated_at`, las otras dos como estaban, el enum en tres valores y sin la columna; se repite sin error; y la migración de nuevo deja la estructura de `schema.sql`, con esa persona en `planta_permanente`.
- [ ] **Step 2: tests puros que fallan.**
  - `tests/usuarios-reglas.test.js`: `VINCULOS` exacto (`deepEqual`); `validarDatosUsuario` acepta `vinculo: 'planta_transitoria'` y lo devuelve tal cual; `'otro'` sigue dando el error en `vinculo`.
  - `tests/mi-espacio-reglas.test.js`: en `'las modalidades salen del vínculo, y su texto también'`, `modalidadDe('planta_transitoria') === 'planta'` y `TEXTO_MODALIDAD` con sus cuatro claves (`planta_transitoria: 'Planta transitoria'`); nuevo, en ese mismo test: `Object.keys(TEXTO_MODALIDAD).sort()` es `[...VINCULOS].sort()` y cada vínculo de `VINCULOS` da una modalidad de `MODALIDADES` (así ninguna de las dos tablas queda atrás). En `'MENSAJES_MI_ESPACIO, tal cual'`, el `sinModalidad` nuevo.
  - `tests/mi-espacio-resumen.test.js`, en `'el encabezado: el día de la semana con mayúscula…'`: `resumenDel(PLANTA, { persona: { ...PLANTA.persona, vinculo: 'planta_transitoria' } })` tiene `modalidad` deepEqual `{ clave: 'planta', texto: 'Planta transitoria' }` y `titular.encabezado === 'Lunes 26 de octubre, planta transitoria'`; sus `tanques`, `pastillas`, `tipos` y `vence_pronto` son iguales (`deepEqual`) a los de `resumenDel(PLANTA)`. Sin arranque, el encabezado de la bienvenida (`sin_saldos`) también termina en «, planta transitoria».
- [ ] **Step 3: tests con base que fallan** (los corre la sesión, Step 7).
  - `tests/usuarios-panel.test.js`, con el molde de `'guarda los cambios y los deja en el historial con el valor anterior y el nuevo'`: un `PUT /usuarios/:id` con `vinculo: 'planta_transitoria'` → 200, la base lo guarda y el historial tiene `campos.vinculo` deepEqual `{ antes: <el de antes>, despues: 'planta_transitoria' }`; con el molde de `'no le llega … ni por cambios de datos'`, ese cambio no le manda ningún aviso al superadmin.
  - `tests/mi-espacio-api.test.js`: una persona pasada a `planta_transitoria` por SQL recibe en `GET /mi-espacio/resumen` `modalidad` deepEqual `{ clave: 'planta', texto: 'Planta transitoria' }`, y, ya lista para cargar (el ayudante `listoParaCargar` del archivo), un `POST` de una franquicia válida le da 201 (los tipos de planta).
- [ ] **Step 4:** `node --test tests/usuarios-reglas.test.js tests/mi-espacio-reglas.test.js tests/mi-espacio-resumen.test.js` → fallan los nuevos y los cambiados.
- [ ] **Step 5: escribir los dos SQL, `schema.sql` y las tres listas.**
  `MODALIDAD_DEL_VINCULO` y `TEXTO_MODALIDAD` van en el mismo commit: uno sin el otro da 500 en el Resumen (`minuscula(undefined)`); sus comentarios, al día.
  `node --test` de los tres archivos del Step 4 → verde. Commit `feat(usuarios): el vínculo planta transitoria (migración, schema, VINCULOS y la modalidad de Mi espacio)` y push.
- [ ] **Step 6 (coordinadora): correr la migración en la base local compartida y dar el OK.**
  La sesión le pasa la ruta del archivo en esta rama; la corre ella en `datospublicos_mcr_rpad` y verifica con las dos consultas comentadas (el `vinculo` termina en `'planta_transitoria'`; `horas_franquicia`, 1 fila, `tinyint(4)`, YES, NULL).
  Hace falta antes de correr cualquier test que lea la base del `.env` (`tests/schema.test.js` y `tests/permisos.test.js`) y, desde la Task 4, antes de todo test de Mi espacio con base: sin la columna, todo Mi espacio da 500 en local.
- [ ] **Step 7 (sesión, con el contenedor libre):** de a uno, `node --test tests/schema.test.js`, `tests/permisos.test.js`, `tests/usuarios-panel.test.js` y `tests/mi-espacio-api.test.js` → verde. Un arreglo va en su commit.

### Task 2: el vínculo en las pantallas — `Utils.textoVinculo` y el select de Configuración

**Modelo:** Opus, esfuerzo alto (es el formulario de Usuarios: un select sin la opción borra un dato al guardar).
**Leer antes:** la spec, `CLAUDE.md` y `docs/temas/configuracion.md` y `docs/temas/frontend.md` (un subagente no recibe `.claude/rules/`).

**Files:**
- Modify: `public/js/api.js` (`Utils.textoVinculo`); `public/configuracion.html` (el select `#u-vinculo`); las 16 páginas de `public/` que cargan `auth.js`, `main.js` o `api.js` (solo el `?v=` de esos tres); `tests/paginas.test.js` (`VERSION` y su comentario); `tests/proyectos-frontend.test.js` (la lista de scripts de `proyectos.html`, con los valores escritos)
- Test: `tests/frontend-utils.test.js`, `tests/paginas.test.js`, `tests/proyectos-frontend.test.js`

**Interfaces:**
- Consumes: `VINCULOS` y `TEXTO_MODALIDAD` (Task 1).
- Produces: `Utils.textoVinculo('planta_transitoria') === 'Planta transitoria'`; `<option value="planta_transitoria">Planta transitoria</option>` entre la de planta permanente y la de planta política.

`Utils.textoCargo` no cambia: el cargo de la planta transitoria se ve solo, como el de la planta permanente.
`usuarios.js` no cambia: la lista, el historial («Vínculo: Contrato → Planta transitoria») y Mi perfil ya leen `Utils.textoVinculo`.

- [ ] **Step 1: tests que fallan.**
  - `tests/frontend-utils.test.js`, en `'texto del vínculo'`: `Utils.textoVinculo('planta_transitoria') === 'Planta transitoria'`; nuevo: para cada vínculo de `VINCULOS`, `Utils.textoVinculo(v) === TEXTO_MODALIDAD[v]` (la paridad que hoy no existe), y para `null`, `''` y `'otro'`, `''`. En `'el cargo de alguien con contrato…'`: `Utils.textoCargo('Analista de Datos', 'planta_transitoria') === 'Analista de Datos'`.
  - `tests/paginas.test.js`: `VERSION = '20261245'`. Nuevo (Review Focus 1), leyendo `configuracion.html`: las `<option>` de `#u-vinculo` son, en este orden, `['', 'Sin dato']`, `['planta_permanente', 'Planta permanente']`, `['planta_transitoria', 'Planta transitoria']`, `['planta_politica', 'Planta política']` y `['contrato', 'Contrato (sin designación formal)']`; y sus valores, sin el vacío, son los de `VINCULOS` (ordenados), que se importa de `services/usuariosReglas.js`.
  - `tests/proyectos-frontend.test.js`: la lista de scripts, con `?v=20261245` en `auth.js`, `main.js` y `api.js`.
- [ ] **Step 2:** `node --test tests/frontend-utils.test.js tests/paginas.test.js tests/proyectos-frontend.test.js` → fallan los nuevos y los cambiados.
- [ ] **Step 3: implementar.** El mapa de `textoVinculo`, la opción y los 46 `?v=` (`auth.js` en 16 páginas, `main.js` y `api.js` en 15), reemplazando solo en esos tres scripts: `perfil.js?v=20261204` y los dos de `admin.html` quedan como están.
- [ ] **Step 4:** los tres archivos → verde, y `node --test tests/usuarios-frontend.test.js tests/perfil-frontend.test.js` siguen verdes. Commit `feat(configuracion): «Planta transitoria» en el vínculo de Usuarios y en su texto` y push.

### Task 3: las reglas — las horas de franquicia de cada año

**Modelo:** Opus, esfuerzo alto (reglas).
**Leer antes:** la spec, `CLAUDE.md` y `docs/temas/mi-espacio.md` y `docs/temas/mi-espacio-paso-y-avisos.md` (un subagente no recibe `.claude/rules/`).

**Files:**
- Modify: `services/miEspacioReglas.js`; `services/miEspacioResumen.js` (solo el singular de `tanqueDeTope` y el comentario de los vínculos)
- Test: `tests/mi-espacio-reglas.test.js`, `tests/mi-espacio-resumen.test.js`

**Interfaces (produce, todo en `services/miEspacioReglas.js`):**
- `topeDe('franquicia', anio, anios) → number`: las `horas_franquicia` de la fila de **ese** año de `anios`, si son un entero de 1 a `TOPES.franquicia` (un número como texto sirve, por `numeroDe`); sin fila, con NULL o con cualquier otra cosa, `TOPES.franquicia`. No usa `anioVigente`: no se hereda. Los demás tipos, como hoy.
- Las filas de `estado.anios` pueden traer `horas_franquicia` (número o null; la trae la Task 4). Una fila sin la clave se lee como NULL.
- `franquiciaQueVence`: `quedan` es `topeDe('franquicia', anio de hoy, estado.anios)` menos lo usado.
- `camposDelSaldoInicial`: el `maximo` del campo `franquicias` es `topeDe('franquicia', anio del arranque, anios)`.
- `MENSAJES_MI_ESPACIO.horasFranquicia = 'Escribí un número entero de 1 a 42.'`, después de `estudios`.
- `validarAnio(anio, entrada, hoy)`: después de los estudios, si `entrada.horas_franquicia !== undefined`, tiene que ser un entero de 1 a `TOPES.franquicia` (`numeroDe`: un número como texto sirve); si no, `rechazo('horas_franquicia', MENSAJES_MI_ESPACIO.horasFranquicia)`. `datos` lleva la clave `horas_franquicia` **solo si llegó**: sin ella, `datos` es el de hoy, `{ anio, dias_vacaciones, estudios }`.

Decisión del plan (la spec no la ordena): un `null` explícito no es «no llegó», es un valor que no sirve (400); la página manda siempre un número o no manda la clave.
`anioVigente` sigue devolviendo `{ anio, dias_vacaciones, estudios }`, sin las horas: por eso `topeDe` busca la fila por su cuenta.
`usoDeLosTopes`, `faltantesDe`, `textoDeLoQueQueda`, `avisosDeVencimiento` y el Resumen (`tanqueDeTope`, `quedaDelTipo`, «Vence pronto») ya leen `topeDe` o `calculo.franquicia`, y sus tests de abajo lo prueban.
**El singular** (un tope de 1 hora, que hoy no puede pasar): `TOPE_EN_TEXTO.franquicia` dice «la hora de franquicia» con 1 («Con esta licencia pasarías la hora de franquicia de 2027.»), `textoDeLoQueQueda` dice «de 1 hora de franquicia» y `tanqueDeTope` de `miEspacioResumen.js`, `de: 'de 1 hora'` y el `aria` con «de 1 hora»; con cualquier otro tope, exactamente lo de hoy.

- [ ] **Step 1: tests de las reglas que fallan,** en un `describe('las horas de franquicia de cada año (spec 2026-12-18-planta-transitoria)')` de `tests/mi-espacio-reglas.test.js`, con `PLANTA` (hoy 26/10/2026; lleva 17 horas usadas en 2026, las de su saldo inicial) y un ayudante `conHorasDelAnio(n)` que devuelve su estado con `anios: [{ anio: 2026, dias_vacaciones: 20, estudios: 'universitario', horas_franquicia: n }]`:
  - **El tope.** `topeDe('franquicia', 2026, [])` → 42; con la fila en 21 → 21; con `null` y sin la clave → 42; con `'21'` → 21. **No se hereda:** con la fila de 2025 en 21 y sin fila de 2026, `topeDe('franquicia', 2026, …)` → 42, mientras `anioVigente` sigue dando los días de 2025 y su resultado no tiene la clave `horas_franquicia`. `topeDe('medica', …)`, `'familiar'` y `'estudios'`, como hoy.
  - **(Review Focus 2)** Con `0`, `-5`, `43`, `7.5`, `'x'`, `{}`, `[]` y `true` en la fila → 42.
  - **Lo usado contra el tope.** `usoDeLosTopes(conHorasDelAnio(30), …)` trae `{ tipo: 'franquicia', anio: 2026, usados: 17, tope: 30 }`.
  - **Lo que vence.** `franquiciaQueVence(conHorasDelAnio(30), …)` → `quedan: 13`; con `conHorasDelAnio(10)` → `{ quedan: 0, perdidas: 0, disponibles: 0 }`. Con hoy `'2027-02-01'` y solo la fila de 2026 en 21 → `quedan: 42`; con una fila de 2027 en 21 → `quedan: 21`.
  - **Una carga** (con el molde de los tests que hoy esperan «Con esta licencia pasarías las 42 horas de franquicia de 2026.» y «Te quedan 23 de 42 horas de franquicia.»), una franquicia nueva en un día hábil libre: con `conHorasDelAnio(30)` y 7 horas → sin error y `vista.queda_texto === 'Te quedan 6 de 30 horas de franquicia.'`; con `conHorasDelAnio(21)` y 4 horas → `'Te quedan 0 de 21 horas de franquicia.'`; con `conHorasDelAnio(21)` y 7 horas → `error` deepEqual `{ campo: 'horas', mensaje: 'Con esta licencia pasarías las 21 horas de franquicia de 2026.' }`.
  - **(Review Focus 4)** `calcular(conHorasDelAnio(10), …).faltantes` trae `{ clave: 'tope:franquicia:2026', campo: 'horas', medida: 17, texto: 'Revisá tus franquicias de 2026: suman 17 horas y el tope es 10.', mensaje: 'Con esta licencia pasarías las 10 horas de franquicia de 2026.' }`; con ese estado, unas vacaciones nuevas y una médica nueva se evalúan sin error, y una franquicia nueva de 2026 da el error del tope.
  - **El email.** En `describe('las horas de franquicia (spec 2026-10-28, 3.6)')` de `avisosDeVencimiento`, con su ayudante `conSaldo(20)` y la fila de 2026 en 30: el 01/12/2026 avisa `{ clave: 'franquicia-2026', texto: 'Tenés 10 horas de franquicia: vencen el 31/12/2026.' }`.
  - **Contrato.** `calcular` y `avisosDeVencimiento` de `CONTRATO` dan lo mismo (`deepEqual`) con `horas_franquicia: 21` en su fila del año y sin ella.
  - **El saldo inicial.** En `describe('«Mis vacaciones y saldos»: los campos del saldo inicial')`: `camposDelSaldoInicial(conHorasDelAnio(30))` tiene el campo `franquicias` con `maximo: 30` (lo demás del campo, igual); **(Review Focus 6)** con el arranque en 2026, la fila de 2026 sin horas y una de 2027 en 21, `maximo: 42`. `validarSaldoInicial` con `franquicias: 31` sobre los campos de `conHorasDelAnio(30)` → `{ campo: 'franquicias', mensaje: 'Escribí un número de 0 a 30.' }`.
  - **`validarAnio`.** Con `{ dias_vacaciones: 20, estudios: null, horas_franquicia: 21 }` → `datos` deepEqual `{ anio: 2026, dias_vacaciones: 20, estudios: null, horas_franquicia: 21 }`; con `'21'` → 21; con 1 y con 42, sin error. Sin la clave → `datos` deepEqual `{ anio: 2026, dias_vacaciones: 20, estudios: null }` (`Object.hasOwn(datos, 'horas_franquicia') === false`). Con `0`, `43`, `-1`, `7.5`, `''`, `'x'`, `null`, `[]`, `{}` y `true` → `error` deepEqual `{ campo: 'horas_franquicia', mensaje: 'Escribí un número entero de 1 a 42.' }` y `datos: null`. El orden: con los días mal y las horas mal → `dias_vacaciones`; con los estudios mal y las horas mal → `estudios`. Los cuatro tests de `describe('validarAnio')` que ya están siguen verdes sin tocarlos.
  - **Los textos.** En `'MENSAJES_MI_ESPACIO, tal cual'`, `horasFranquicia`; nuevo: ese mensaje contiene `String(TOPES.franquicia)`. `'los días, los topes y los largos'` no cambia (`TOPES` sigue en 42).
  - **El singular.** Con `conHorasDelAnio(1)` y sin nada usado en ese año (un estado sin saldo inicial de franquicia), una franquicia de 1 hora → `vista.queda_texto === 'Te quedan 0 de 1 hora de franquicia.'`; de 2 horas → `error.mensaje === 'Con esta licencia pasarías la hora de franquicia de 2026.'`; y en el Resumen (Step 2), el tanque trae `de: 'de 1 hora'` y un `aria` que termina en «de 1 hora. Ver tus licencias».
  - En `describe('nada tira')`: `topeDe('franquicia', valor, valor)` y `validarAnio` con `horas_franquicia: valor`, con los valores raros de ese bloque.
- [ ] **Step 2: tests del Resumen que fallan** (`tests/mi-espacio-resumen.test.js`; de `miEspacioResumen.js` solo cambia el singular de `tanqueDeTope` y el comentario de los vínculos), con `resumenDel(PLANTA, { estado: <el de conHorasDelAnio> })`:
  - con 30: `tanques.otros[0]` deepEqual `{ clave: 'franquicia', nombre: 'Franquicias', numero: '13', unidad: 'horas', de: 'de 30 horas', valor: 13, total: 30, vence: false, pestana: 'licencias', aria: 'Franquicias: quedan 13 de 30 horas. Ver tus licencias', perdidas_texto: '' }`; la opción de «Cargar licencia» de la franquicia, `queda_texto: 'Quedan 13 h de 30'`; y en `vence_pronto`, el título `'13 horas de franquicia'`;
  - **(Review Focus 4)** con 10: nada tira, el tanque tiene `numero: '0'`, `valor: 0`, `total: 10` y `de: 'de 10 horas'`, y `faltantes` trae el texto «Revisá tus franquicias de 2026: suman 17 horas y el tope es 10.»;
  - sin la clave en la fila, los tests de hoy («de 42 horas», «Quedan 25 h de 42») siguen verdes sin tocarlos.
- [ ] **Step 3:** `node --test tests/mi-espacio-reglas.test.js tests/mi-espacio-resumen.test.js` → fallan los nuevos y los cambiados.
- [ ] **Step 4: implementar.** `topeDe`, con una función interna que busca la fila del año; `franquiciaQueVence` y `camposDelSaldoInicial` llaman a `topeDe` en lugar de leer `TOPES.franquicia`; `validarAnio` y el mensaje. Los comentarios de `TOPES`, `topeDe`, `franquiciaQueVence`, `camposDelSaldoInicial` y `validarAnio` dicen lo vigente (el 42 es lo que vale sin otra cifra).
- [ ] **Step 5:** los dos archivos → verde, y `node --test tests/mi-espacio-frontend.test.js` sigue verde (usa las reglas reales). Commit `feat(mi-espacio): las horas de franquicia de cada año (el tope, lo que vence, el saldo inicial y validarAnio)` y push.

### Task 4: la API — leer y guardar las horas del año

**Modelo:** Opus, esfuerzo alto (API que escribe en la base).
**Leer antes:** la spec, `CLAUDE.md` y `docs/temas/mi-espacio.md` (un subagente no recibe `.claude/rules/`).

**Files:**
- Modify: `services/miEspacioDatos.js` (`estadosDe`: la consulta de `mi_espacio_anios`), `controllers/miEspacioController.js` (`verAnio`, `guardarAnio`)
- Test: `tests/mi-espacio-api.test.js`, `tests/permisos.test.js` (no cambia: se corre)

**Interfaces:**
- Consumes: `topeDe('franquicia', …)` y `validarAnio` con `horas_franquicia` (Task 3); la columna (Task 1, con la migración corrida).
- Produces:
  - cada fila de `estado.anios`: `{ anio, dias_vacaciones, estudios, horas_franquicia }`, con `horas_franquicia` número o `null` (`numeroONulo`);
  - `GET /mi-espacio/anio/:anio` suma `horas_franquicia: topeDe('franquicia', anio, estado.anios)`: siempre un número, el del año pedido (42 sin fila o con NULL), en cualquier modalidad;
  - `PUT /mi-espacio/anio/:anio`: con `horas_franquicia` en `datos`, el upsert la escribe (`INSERT` y `ON DUPLICATE KEY UPDATE`); sin ella, corre la consulta de hoy, que no nombra la columna (una fila nueva queda en NULL y una que ya está conserva la suya). `data` es `datos`, tal cual.

Decisión del plan: el `PUT` guarda el número también a una persona de contrato (la spec dice que ahí no se usa; no hace falta frenarlo y `validarAnio` no conoce la modalidad).
Molde de las dos consultas: `UPSERT_DE_LA_SALIDA` y `UPSERT_DE_LA_SALIDA_CON_LA_MARCA`, del mismo controlador.

- [ ] **Step 1: tests que fallan** (`tests/mi-espacio-api.test.js`; los corre la sesión). El ayudante `conAnio` suma un quinto parámetro optativo, las horas (por defecto, NULL), `anioGuardadoDe` no cambia (su `deepEqual` de hoy, `[[ANIO, 25, null]]`, sigue verde) y un ayudante nuevo, `horasGuardadasDe(usuarioId, anio)`, lee solo `horas_franquicia` (o `undefined` sin fila).
  - **Los tests congelados que cambian** (es la forma nueva, no un cambio de regla): los `deepEqual` de `GET /mi-espacio/anio/…` suman `horas_franquicia: 42`; el de `'estadoDe: solo lo activo de la persona…'`, `horas_franquicia: null` en su fila de `anios`.
  - **Leer.** Sin fila → `horas_franquicia: 42`; con la fila en NULL → 42; con 21 → 21; el año siguiente, sin fila, con el de hoy en 21 → 42 y `heredado: true` (los días se heredan, las horas no).
  - **Guardar.** `PUT` con `{ dias_vacaciones: 20, estudios: null, horas_franquicia: 21 }` → 200, `data` deepEqual `{ anio: ANIO, dias_vacaciones: 20, estudios: null, horas_franquicia: 21 }`, `message: 'Días del año guardados.'` y 21 en la base; con `'21'` → 21.
  - **(Review Focus 3)** Después, `PUT` con `{ dias_vacaciones: 25, estudios: null }` → 200, `data` sin la clave, y la base tiene 25 días **y 21 horas**. Sobre un año sin fila, ese mismo cuerpo crea la fila con NULL.
  - **Lo que no sirve.** Con `0`, `43`, `7.5`, `'x'`, `''` y `null` → 400 `rechazo(MENSAJES_MI_ESPACIO.horasFranquicia, 'horas_franquicia')` y la fila queda como estaba (tampoco se guardan los días de ese pedido). Con los días mal y las horas mal → 400 en `dias_vacaciones`. Sin vínculo → el 400 de `sinModalidad`, como hoy.
  - **El Resumen y el saldo.** Con 21 guardadas, el arranque en `ANIO` y un saldo de franquicias de 5: `GET /mi-espacio/resumen` tiene el tanque de la franquicia con `total: 21` y `de: 'de 21 horas'`; `GET /mi-espacio/saldo-inicial` trae el campo `franquicias` con `maximo: 21`; y `PUT /mi-espacio/saldo-inicial` con `franquicias: 22` (y los demás campos bien) → 400 en `franquicias`, con `textoSaldo(21)`.
  - **(Review Focus 4)** Con un saldo de franquicias de 30 guardado, `PUT /anio` con 21 → 200; `GET /mi-espacio/resumen` → 200 y algún faltante dice «Revisá tus franquicias de {ANIO}: suman 30 horas y el tope es 21.»; un `POST` de una médica válida → 201, y el de una franquicia de ese año → 400 en `horas`.
  - **Contrato.** La persona de contrato del archivo: `PUT` con 21 → 200 y queda guardado; su `GET /mi-espacio/resumen` es igual (`deepEqual`) antes y después.
- [ ] **Step 2: implementar.** La consulta de `estadosDe` suma la columna; `verAnio` y `guardarAnio`, lo de Interfaces, con sus comentarios de ruta al día.
- [ ] **Step 3:** `node --test tests/mi-espacio-reglas.test.js tests/mi-espacio-resumen.test.js` siguen verdes. Commit `feat(mi-espacio): la API lee y guarda las horas de franquicia del año` y push.
- [ ] **Step 4 (sesión, con el contenedor libre y la migración ya corrida):** de a uno, `node --test tests/mi-espacio-api.test.js`, `tests/mi-espacio-avisos.test.js` y `tests/permisos.test.js` → verde.

### Task 5: la página — «Franquicia {año}» en «Mis vacaciones y saldos»

**Modelo:** Opus, esfuerzo alto (formulario).
**Leer antes:** la spec, `CLAUDE.md` y `docs/temas/mi-espacio.md` y `docs/temas/frontend.md` (un subagente no recibe `.claude/rules/`).

**Files:**
- Modify: `public/js/mi-espacio.js`, `public/mi-espacio.html` (el grupo y el `?v=`), `tests/paginas.test.js` (`VERSION_MI_ESPACIO` y su comentario)
- Test: `tests/mi-espacio-frontend.test.js`, `tests/paginas.test.js`

**Interfaces:**
- Consumes: `GET /mi-espacio/anio/:anio` con `horas_franquicia`; `PUT` que la acepta; `GET /mi-espacio/saldo-inicial`, que ya trae `modalidad` (Task 4).
- Produces (en `mi-espacio.js`):
  - `MENSAJES_FORMULARIOS.horasFranquicia` (copia del servidor) y `TOPE_DE_FRANQUICIA = 42` (copia de `TOPES.franquicia`);
  - `horasDeFranquiciaEscritas(texto) → number | null` (pura): el entero de 1 a `TOPE_DE_FRANQUICIA` que dice el texto (con `numeroDelCampo`), o null;
  - `camposConLoElegido(campos, { anio, dias, estudios, franquicia })`: con `franquicia` entero y el saldo del año del modal, el `maximo` del campo `franquicias` es ese número; sin él (null o ausente), como hoy;
  - `FORMULARIOS.saldos.campos.horas_franquicia = 'ms-horas-franquicia'`.
- En el HTML, el `fieldset` `#ms-franquicia` de la maqueta (`mi-espacio.html`, marcado «MAQUETA»), **sin** su clase `mq-nuevo` ni su comentario: entre el `fieldset` `#ms-estudios` y el de «Para arrancar», oculto de entrada, con la leyenda `#ms-franquicia-rotulo`, el rótulo «Horas que te corresponden», `<input type="text" inputmode="numeric" class="form-input" id="ms-horas-franquicia" autocomplete="off" aria-describedby="ms-horas-franquicia-ayuda ms-horas-franquicia-error">`, `#ms-horas-franquicia-error` y la ayuda `#ms-horas-franquicia-ayuda`, con el texto de Global Constraints.

El molde es la maqueta aprobada (`js/mi-espacio.js`, siete marcas), con dos cambios: el 42 escrito pasa a `TOPE_DE_FRANQUICIA`, y lo que decide si lo escrito sirve es la función pura.

- [ ] **Step 1: tests que fallan** (`tests/mi-espacio-frontend.test.js`):
  - **Las paridades.** `M.TOPE_DE_FRANQUICIA === TOPES.franquicia`; `'cada mensaje copiado de MENSAJES_MI_ESPACIO es el del servidor…'` ata solo `horasFranquicia`. Nuevo: para `'1'`, `'42'`, `' 12 '`, `'21,0'`, `'0'`, `'43'`, `'7,5'`, `'7.5'`, `'-3'`, `''` y `'x'`, `horasDeFranquiciaEscritas(texto) === null` si y solo si `validarAnio(2026, { dias_vacaciones: 20, estudios: null, horas_franquicia: numeroDelCampo(texto) }, HOY)` da error en `horas_franquicia` (`numeroDelCampo` es el de la página: `''` da null y `'x'`, NaN); y cuando no es null, es el `datos.horas_franquicia` del servidor.
  - **`camposConLoElegido`.** El test que ya recorre modalidades, arranques, días y estudios suma `franquicia` (1, 21 y 42): lo que da la página es `camposDelSaldoInicial` con `horas_franquicia` en la fila de 2026. Con `franquicia: null`, lo de hoy. **(Review Focus 6)** Con los campos de un arranque de otro año, `franquicia: 21` no cambia nada.
  - **El grupo, en planta.** Con `GET /anio/2026` que trae `horas_franquicia: 30` y `saldo.modalidad: 'planta'`: `#ms-franquicia` a la vista, entre los estudios y «Para arrancar»; la leyenda dice «Franquicia 2026»; el campo, `'30'`. Con una respuesta sin la clave (el servidor de antes), `'42'`.
  - **En contrato** (`saldo.modalidad: 'contrato'`): `#ms-franquicia` oculto, y el `PUT /anio` sale deepEqual `{ dias_vacaciones, estudios }`, sin la clave.
  - **El máximo de «Para arrancar».** Al escribir `21` (evento `input`), el campo `#ms-campo-franquicias` pasa a tener ese máximo y lo ya escrito en los demás campos del saldo sigue ahí; con `25` escrito en ese saldo, «Guardar» lo marca con «Escribí un número de 0 a 21.» y no sale ningún `PUT`.
  - **Lo que no sirve.** Con `0`, `43`, `7,5`, vacío y `x`: «Guardar» marca `#ms-horas-franquicia` (`aria-invalid` y `#ms-horas-franquicia-error` con «Escribí un número entero de 1 a 42.»), no sale ningún `PUT` y el foco va al primer campo con error, en el orden días, estudios, franquicia y saldos.
  - **«Guardar».** Con `21`, el `PUT /anio/2026` sale deepEqual `{ dias_vacaciones: 20, estudios: 'universitario', horas_franquicia: 21 }`, antes que el del saldo. **El test congelado que cambia:** `'«Mis vacaciones y saldos»: se abre con su botón, guarda el año y después el saldo…'` espera ese cuerpo con `horas_franquicia: 42`; los demás que comparan el cuerpo de ese `PUT` en planta, lo mismo.
  - **El 400 del servidor.** Un `PUT /anio` que responde 400 con `campo: 'horas_franquicia'`: el mensaje del servidor va debajo del campo, el modal queda abierto y «Guardar» vuelve a estar habilitado.
  - `tests/paginas.test.js`: `VERSION_MI_ESPACIO = '20261246'`; nuevo: en `mi-espacio.html`, `id="ms-franquicia"` va después de `id="ms-estudios"` y antes de `id="ms-campos"`, el campo no lleva `maxlength` y la ayuda es la de Global Constraints, exacta.
- [ ] **Step 2:** `node --test tests/mi-espacio-frontend.test.js tests/paginas.test.js` → fallan los nuevos y los cambiados.
- [ ] **Step 3: implementar,** con la maqueta al lado: `abrirSaldos` muestra el grupo solo con `saldo.modalidad === 'planta'` y lo llena; `pintarCamposDelSaldo` le pasa lo escrito a `camposConLoElegido`; el `input` del campo llama a `alElegirEnLosSaldos`; `guardarSaldos` valida y suma la clave al `PUT` solo con el grupo a la vista. Los comentarios de `camposConLoElegido` y de `guardarSaldos`, al día.
- [ ] **Step 4:** los dos archivos → verde. Commit `feat(mi-espacio): las horas de franquicia del año en «Mis vacaciones y saldos»` y push.

### Task 6: el renglón en las Notas Digitales y en la nota de auditoría

**Modelo:** Opus, esfuerzo alto (lo que sale en notas y en el PDF).
**Leer antes:** la spec, `CLAUDE.md` y `docs/temas/notas-digitales.md` y `docs/temas/auditoria.md` (un subagente no recibe `.claude/rules/`).

**Files:**
- Modify: `services/notasDigitalesContenido.js`, `services/firmasService.js` (`firmaDeUsuario`), `services/notasDigitalesFirmas.js` (`firmaParaNota` y la firma de Correos), `services/notasDigitales.js` (`datosDeAutorizacion`), `services/auditoriaService.js` (`cambiosConCanal`)
- Test: `tests/notas-contenido.test.js`, `tests/notas-pdf.test.js`, `tests/notas-digitales-word.test.js`, `tests/notas-licencias.test.js`, `tests/notas-auditoria.test.js`, `tests/auditoria-datos.test.js`, `tests/notas-firma-digital-motor.test.js`

**Interfaces (produce, de `services/notasDigitalesContenido.js`):**
- `RENGLON_FIRMA_CONTRATADO`, sin cambios, y `RENGLON_FIRMA_TRANSITORIA = 'Personal de planta transitoria, cumpliendo funciones de'`.
- `marcasDelVinculo(vinculo) → { contratado: boolean, transitoria: boolean }`: `'contrato'` → la primera; `'planta_transitoria'` → la segunda; cualquier otra cosa, las dos en `false`.
- `renglonDeFirmaDe({ contratado, transitoria }) → string | null`: el renglón de contrato, el de la planta transitoria o null (con las dos marcas, el de contrato).
- `cargoEnTexto({ cargo, contratado, transitoria }) → string`: «personal contratado, cumpliendo funciones de {cargo}», «personal de planta transitoria, cumpliendo funciones de {cargo}» o el cargo solo.
- `renglonesDeFirma({ nombre, cargo, contratado, transitoria })`: el renglón del medio es el de `renglonDeFirmaDe`, **con `tipo: 'contratado'` en los dos casos**.
- La firma de una nota (`nota.firma` y su `presentante`) y los datos de la autorización suman `transitoria`, al lado de `contratado`; cada cambio de `cambiosConCanal` suma `usuario_transitoria`, al lado de `usuario_contratado`.

**Por qué un segundo booleano:** `contratado` sigue viajando igual por los seis lugares que hoy lo llevan, así que nada de lo que sale para contrato cambia y sus tests lo siguen probando sin tocarlos; la planta transitoria suma una clave paralela en esos mismos lugares.
**Por qué el `tipo` no cambia de nombre:** `tipo` elige la letra del renglón (`LETRA_FIRMA` del PDF, `RENGLON_FIRMA_HTML`), que es la misma para los dos; renombrarlo obligaría a tocar el PDF sin cambiar nada de lo que se ve. El comentario de `renglonesDeFirma` lo dice.
`notasDigitalesPdf.js` y `notasDigitalesWord.js` no se tocan: el PDF dibuja lo que le da `renglonesDeFirma` y el Word reconoce la firma por su bloque, no por su texto.

En las dos consultas, al lado de la marca de contrato: `(u.vinculo <=> 'planta_transitoria') AS transitoria` en `firmaDeUsuario` y `… AS usuario_transitoria` en `cambiosConCanal`, leídas como `Number(…) === 1`.

- [ ] **Step 1: tests puros que fallan.**
  - `tests/notas-contenido.test.js`, en un `describe('personal de planta transitoria (spec 2026-12-18-planta-transitoria)')`, con los moldes de `describe('personal contratado …')`:
    - las dos constantes, exactas, y cada frase de párrafo es su renglón con la inicial en minúscula;
    - `marcasDelVinculo`: `'contrato'`, `'planta_transitoria'`, y las dos en `false` con `'planta_permanente'`, `'planta_politica'`, `null`, `undefined`, `''`, `'otro'` y `3`;
    - `cargoEnTexto({ cargo: 'Cargo Autorizado', transitoria: true })` → `'personal de planta transitoria, cumpliendo funciones de Cargo Autorizado'`; con las dos marcas, el de contrato; sin ninguna, el cargo;
    - `renglonesDeFirma({ nombre: 'Persona Titular', cargo: 'Cargo Titular', transitoria: true })` deepEqual `[{ texto: 'Persona Titular', tipo: 'nombre' }, { texto: RENGLON_FIRMA_TRANSITORIA, tipo: 'contratado' }, { texto: 'Cargo Titular', tipo: 'cargo' }]`;
    - la leyenda con la persona autorizada de planta transitoria: «Nota presentada por Persona Autorizada, personal de planta transitoria, cumpliendo funciones de Cargo Autorizado, a cargo de la presentación de las Notas Digitales durante la licencia de Persona Titular, Cargo Titular, …»; con el titular también, las dos frases;
    - el párrafo del aviso de la víspera empieza con «Asimismo, autorizo expresamente a Persona Autorizada, personal de planta transitoria, cumpliendo funciones de Cargo Autorizado, a presentar las Notas Digitales» y la nota de autorización, con «Por medio de la presente autorizo expresamente a Persona Autorizada, personal de planta transitoria, cumpliendo funciones de Cargo Autorizado, a presentar»;
    - `renderHtml` de una nota con las dos firmas trae `<b>Persona Autorizada</b><br><span style="font-size:11px">Personal de planta transitoria, cumpliendo funciones de</span><br><span style="font-size:14px">Cargo Autorizado</span>`, una sola vez; `renderTexto`, `Persona Autorizada\n${RENGLON_FIRMA_TRANSITORIA}\nCargo Autorizado`;
    - «Propuesto por»: con `usuario_transitoria: true`, «Persona Editora, personal de planta transitoria, cumpliendo funciones de Cargo de Prueba» en la tabla, en `renderHtml` y en `renderTexto`; sin cargo, solo el nombre.
    - **Los tests congelados que cambian** (la forma nueva): los cuatro `deepEqual` de `nota().firma` suman `transitoria: false` (también en su `presentante`); la firma de Correos nunca la lleva en `true`.
  - `tests/notas-pdf.test.js`, en un `describe('renderPdf: personal de planta transitoria en la firma')`, con los ayudantes del bloque del personal contratado (`unica`, `centro`, `abajo`, `arriba`) y una `firmasTransitorias({ titular, autorizada })`:
    - **(Review Focus 5)** `anchoDe(RENGLON_FIRMA_TRANSITORIA, 8, 'Helvetica') < 200`, y en el PDF el renglón es una sola línea (`unica` lo encuentra entero), en Helvetica de 8 pt, entre el nombre y el cargo, centrado en su firma: con una sola firma (la de la derecha) y con dos (la de la persona autorizada, a la izquierda);
    - con 1 a 30 datasets, el cierre (remitente, firmas con el renglón, leyenda y línea CC) queda entero en la última hoja: con una firma, con la autorizada y con las dos de planta transitoria;
    - las dos firmas siguen alineadas (nombre con nombre, la leyenda debajo de la más alta), con el molde de `'las dos firmas siguen alineadas…'`.
    Si el renglón no entra en una línea, no se cambia la letra ni el ancho: se para y se avisa.
  - `tests/notas-digitales-word.test.js`: una nota con quien presenta de planta transitoria (`transitoria: true`) se reconoce (sin 422), el Word no tiene `RENGLON_FIRMA_TRANSITORIA` (la firma no se dibuja) y la leyenda dice «personal de planta transitoria, cumpliendo funciones de Cargo Presentante». Los bloques de las notas de cada época siguen verdes.
- [ ] **Step 2: tests con base que fallan** (los corre la sesión, Step 5), con el servicio y fechas fijas, como sus vecinos:
  - `tests/notas-licencias.test.js`, un `describe('persona autorizada de planta transitoria')` con el molde de `describe('persona autorizada contratada …')`: la víspera, el párrafo del aviso la presenta con la frase nueva y la firma del titular, de planta, sale como siempre; la nota de autorización, lo mismo; durante la licencia, `[firma.titular.transitoria, firma.presentante.transitoria]` es `[false, true]`, su firma lleva el renglón nuevo y la leyenda, la frase. **Lo ya enviado no cambia:** con una nota ya generada con la persona autorizada de contrato, pasarla a `planta_transitoria` y generar la del día siguiente deja el `html` y el `pdf` de la primera byte a byte iguales, y la nueva sale con la frase nueva.
  - `tests/notas-auditoria.test.js`, con el molde de `'si quien propuso (y firma) es personal contratado…'`: «Propuesto por» y la firma, con el renglón nuevo, y la última hoja del PDF lo trae.
  - `tests/auditoria-datos.test.js`, con el molde de `'dice si quien propuso es personal contratado…'`: `[c.usuario_contratado, c.usuario_transitoria]` de una persona de contrato, una de planta transitoria y una de planta permanente son `[true, false]`, `[false, true]` y `[false, false]`.
  - **Los tests congelados que cambian:** `DATOS_DE_AUTORIZACION` de `tests/notas-licencias.test.js` y la `autorizacion` de `tests/notas-firma-digital-motor.test.js` suman `transitoria: false`.
- [ ] **Step 3:** `node --test tests/notas-contenido.test.js tests/notas-pdf.test.js` → fallan los nuevos y los cambiados (`tests/notas-digitales-word.test.js` usa la base: lo corre la sesión en el Step 5).
- [ ] **Step 4: implementar** lo de Interfaces. `firmaDeLaNota`, `firmaParaNota` y `datosDeAutorizacion` leen la marca con `Boolean(…)`, como `contratado`. Los comentarios que hoy dicen «personal contratado» nombran los dos renglones.
  Los dos archivos del Step 3 → verde, y `node --test tests/mi-espacio-nota.test.js tests/mi-espacio-nota-word.test.js tests/perfil-frontend.test.js` siguen verdes. Commit `feat(notas): el renglón de la planta transitoria en la firma, la autorización, la leyenda y «Propuesto por»` y push.
- [ ] **Step 5 (sesión, con el contenedor libre):** de a uno, `node --test` de `tests/notas-digitales-word.test.js` primero (`.claude/rules/notas-digitales.md` lo pide al cambiar lo que arma `renderHtml`), `tests/notas-licencias.test.js`, `tests/notas-auditoria.test.js`, `tests/auditoria-datos.test.js`, `tests/notas-firma-digital-motor.test.js` y `tests/notas-motor.test.js` → verde.

### Task 7: la nota de licencia (vista y Word) y la muestra de Mi perfil

**Modelo:** Opus, esfuerzo alto (lo que sale en una nota).
**Leer antes:** la spec, `CLAUDE.md` y `docs/temas/mi-espacio-nota-word.md` y `docs/temas/frontend.md` (un subagente no recibe `.claude/rules/`).

**Files:**
- Modify: `services/miEspacioNota.js` (`firmaDe`, `textoDelEncargo` y su `import`), `public/js/perfil.js`, `public/perfil.html` (el `?v=` de `perfil.js`), `tests/paginas.test.js` (`VERSION_PERFIL` y su comentario)
- Test: `tests/mi-espacio-nota.test.js`, `tests/mi-espacio-nota-word.test.js`, `tests/perfil-frontend.test.js`, `tests/paginas.test.js`, `tests/mi-espacio-api.test.js`

**Interfaces:**
- Consumes: `marcasDelVinculo`, `renglonDeFirmaDe`, `cargoEnTexto` y `RENGLON_FIRMA_TRANSITORIA` (Task 6).
- Produces:
  - `firmaDe({ nombre, cargo, vinculo })`: con cargo, el renglón chico es `renglonDeFirmaDe(marcasDelVinculo(vinculo))`, si hay; sin cargo, solo el nombre, con cualquier vínculo;
  - `textoDelEncargo`: `cargoEnTexto({ cargo, ...marcasDelVinculo(encargo.vinculo) })`;
  - en `perfil.js`: la copia `RENGLON_FIRMA_TRANSITORIA`, `perfilTransitoria` (la pone `cargarPerfil` con `user.vinculo === 'planta_transitoria'`) y `muestraDeFirma(nombre, cargo, contratado, transitoria = false)`.

`services/miEspacioNotaWord.js` no se toca: dibuja cada renglón de la firma como un párrafo, y el nuevo, más largo que el ancho de la firma en Arial 9, se parte solo en dos líneas (decisión del usuario, 18/12/2026).

- [ ] **Step 1: tests puros que fallan.**
  - `tests/mi-espacio-nota.test.js`, con los moldes de `'la firma de un contratado: el renglón chico en el medio'` y `'de un contratado: «personal contratado, cumpliendo funciones de»…'`:
    - la firma de una persona de planta transitoria con cargo: el nombre, `{ texto: 'Personal de planta transitoria, cumpliendo funciones de', chico: true }` y el cargo; sin cargo, solo el nombre; planta permanente, planta política y sin vínculo, como hoy;
    - la vista: `<p class="chico">Personal de planta transitoria, cumpliendo funciones de</p>` entre el nombre y el cargo;
    - el encargo: «Asimismo, con el objetivo de mantener el correcto flujo de trabajo, durante mi licencia Paula Benítez, personal de planta transitoria, cumpliendo funciones de Analista de Datos, se encargará de las tareas de la Dirección a mi cargo.»; sin cargo, solo el nombre y sin comas;
    - la nota de un pedido de restitución firma igual (molde: `'la firma de un contratado y sin cargo, como la nota de una licencia'`).
  - `tests/mi-espacio-nota-word.test.js`, con una persona nueva al lado de `CONTRATADA`, `TRANSITORIA = { nombre: 'Rocío Ibarra', cargo: 'Analista de Datos', vinculo: 'planta_transitoria' }`:
    - los últimos párrafos del Word son `['______________________________', 'Rocío Ibarra', 'Personal de planta transitoria, cumpliendo funciones de', 'Analista de Datos']`;
    - el renglón es **un solo párrafo**, en 9 pt, con la misma alineación y la misma sangría que el del contratado (las propiedades de los dos párrafos son iguales: cambia solo el texto);
    - los tres recorridos de personas del archivo (`PLANTA`, `CONTRATADA`, `SIN_CARGO`, `SIN_VINCULO`) suman `TRANSITORIA`, como firmante y como encargo.
  - `tests/perfil-frontend.test.js`:
    - `muestraDeFirma('Nombre Apellido', 'Cargo de Prueba', false, true)` da los tres renglones, con `['firma-muestra-chico', 'Personal de planta transitoria, cumpliendo funciones de']` en el medio; con `(…, true, true)`, el de contrato; con tres argumentos, lo de hoy;
    - la copia `RENGLON_FIRMA_TRANSITORIA` de la página es la del servidor (molde: `'el renglón de la muestra es el de las notas'`);
    - `'la vista previa sale para todos, según el vínculo del perfil…'` suma `'planta_transitoria'` a su recorrido y compara con `muestraDeFirma(…, vinculo === 'contrato', vinculo === 'planta_transitoria')`.
  - `tests/paginas.test.js`: `VERSION_PERFIL = '20261247'`.
- [ ] **Step 2: tests con base que fallan** (`tests/mi-espacio-api.test.js`; los corre la sesión), con los moldes de `'un contratado firma con el renglón del personal contratado; sin cargo, solo el nombre…'` y de `'un contratado: «personal contratado, cumpliendo funciones de»; sin cargo, solo el nombre'`: una persona pasada a `planta_transitoria` por SQL, con cargo, tiene el renglón nuevo en `GET …/:id/nota` y en el XML de `GET …/:id/word`; sin cargo, no; y como persona a cargo de la licencia de otra, el párrafo del encargo lleva la frase nueva.
- [ ] **Step 3:** `node --test tests/mi-espacio-nota.test.js tests/mi-espacio-nota-word.test.js tests/perfil-frontend.test.js tests/paginas.test.js` → fallan los nuevos y los cambiados.
- [ ] **Step 4: implementar.** Los comentarios de `firmaDe`, de `textoDelEncargo` y de la muestra de `perfil.js`, al día. `git diff --stat` no muestra `services/miEspacioNotaWord.js`.
  Los cuatro archivos → verde. Commit `feat(mi-espacio): el renglón de la planta transitoria en la nota de licencia y en la muestra de Mi perfil` y push.
- [ ] **Step 5 (sesión, con el contenedor libre):** `node --test tests/mi-espacio-api.test.js` → verde.

### Task 8: los documentos

**Modelo:** Sonnet, esfuerzo alto (texto; ninguna regla nueva).

**Files:**
- Modify: `docs/temas/mi-espacio.md`, `mi-espacio-nota-word.md`, `mi-espacio-maternidad.md`, `mi-espacio-paso-y-avisos.md`, `configuracion.md`, `notas-digitales.md`, `auditoria.md`, `base-de-datos.md`, `despliegue.md`; `README.md`
- Test: `tests/documentos.test.js`

Se escribe lo vigente, un renglón por oración, sin «pasó a» ni «desde la entrega», sin listas de lo que cubre cada test y sin ningún nombre real.
`CLAUDE.md`, `docs/temas/frontend.md` y `.claude/rules/` no cambian (no nace un tema ni una regla transversal, y las versiones no se escriben con su número).

- [ ] **Step 1: lo que deja de ser cierto,** reemplazando oraciones:
  - `mi-espacio.md` (58.173 bytes de 61.440: le quedan 3.267; que crezca **menos de 3 KB**): los vínculos de cada modalidad y el mensaje sin modalidad; el tope de la franquicia (`topeDe('franquicia', …)`: la fila de ese año, sin heredar, o 42; un número fuera de 1 a 42 se lee 42, y por qué); `franquiciaQueVence` y el campo del saldo inicial; el `PUT /anio` (`horas_franquicia` optativa: sin ella, la guardada no cambia) y el `GET`; el grupo «Franquicia {año}» del modal, solo en planta, y que el máximo de «Para arrancar» lo sigue.
    Las decisiones que alguien podría «arreglar» de buena fe van con su motivo: las horas no se heredan (un año reducido no pasa al siguiente) y bajar el número por debajo de lo usado avisa y no frena.
  - `mi-espacio-maternidad.md`: la oración «no hay planta transitoria en el sistema» pasa a decir que la planta transitoria es modalidad planta y tiene la maternidad.
  - `mi-espacio-paso-y-avisos.md`: el email de vencimiento de la franquicia cuenta con las horas del año.
  - `mi-espacio-nota-word.md`: la firma y el párrafo del encargo, con los dos renglones (`renglonDeFirmaDe`, `marcasDelVinculo`); el renglón de la planta transitoria se parte en dos líneas en el Word, a propósito, sin tocar el diseño de la firma.
  - `notas-digitales.md`: los dos renglones y sus frases, `transitoria` al lado de `contratado`, por qué el `tipo` del renglón sigue llamándose `contratado`, y que en 8 pt el renglón nuevo entra justo en una línea del ancho de la firma.
  - `auditoria.md`: un renglón, «Propuesto por» presenta el vínculo de quien propuso con el vínculo del día (`docs/temas/notas-digitales.md`).
  - `configuracion.md`: los cuatro vínculos y el orden del select; una pestaña abierta desde antes de un despliegue que suma un vínculo no tiene la opción y, al guardar, deja el vínculo vacío.
  - `base-de-datos.md` (56.843 bytes de 61.440: le quedan 4.597; **menos de 4 KB**): una sección «La planta transitoria», con el valor del enum, la columna (NULL es 42), la migración y lo que hace su vuelta atrás.
  - `despliegue.md`: la fila 46 (`migracion-planta-transitoria.sql`, su rollback y lo que se pierde; va antes que el código: sin ella, todo Mi espacio da 500; se corre primero que `rollback-mi-espacio-maternidad.sql`, `rollback-mi-espacio.sql` y `rollback-usuarios-superadmin.sql`), en **600 caracteres o menos**; y un pendiente con fecha: antes de febrero de 2027, esta entrega desplegada, y el día 1 del mes del pase, el vínculo de cada persona en Configuración → Usuarios, con la página recargada, después de comprobar con una consulta que solo cuenta que esas personas no tienen un uso autorizado de contrato de exactamente 7 horas (sección «El día del pase» y «Lo que no cambia» de la spec).
  - `README.md`: las tres oraciones que nombran los vínculos (la del panel de usuarios, «La modalidad…» y la de Mi cuenta → Mi espacio).
- [ ] **Step 2:** `node --test tests/documentos.test.js` → verde (60 KB por documento, 600 caracteres por renglón).
  **Si `mi-espacio.md` no entra** (plan B, sin perder nada): todo lo de la franquicia de ese documento (lo de hoy y lo nuevo) se muda entero a un documento nuevo, `docs/temas/mi-espacio-franquicia.md`, con un puntero de un renglón donde estaba; en el mismo commit, su fila en «El mapa» de `CLAUDE.md`; y, en un paso aparte de la sesión (ruta protegida), su fila en la tabla de `.claude/rules/mi-espacio.md`.
- [ ] **Step 3:** commit `docs: la planta transitoria y las horas de franquicia de cada año` y push.

### Cierre (sesión principal)

- [ ] **La suite completa,** con el contenedor libre y la migración corrida en la base local: `npm test` → el resultado de antes de empezar más los tests nuevos, sin ninguno salteado.
- [ ] **La simulación de las notas** (la hace la sesión, fuera del repo, sin envíos reales; la copia, con el permiso de la coordinadora):
  1. una copia de la base compartida, `rpad_sim_planta_transitoria_<fecha>`, con la migración corrida, y el servidor de la rama apuntando a ella, con el correo a Mailpit;
  2. en la copia, pasar a `planta_transitoria` a una persona con firma cargada y con cargo, y dejarla como persona autorizada de una licencia del firmante y como quien propuso un cambio pendiente;
  3. antes de armar nada, guardar el sha256 del `pdf` y del `html` de las notas ya enviadas de la copia;
  4. armar, con hoy fijo y por los servicios (no por `/api/cron/*`): el aviso de la víspera y la nota de autorización, una nota durante la licencia (las dos firmas y la leyenda), la nota de auditoría y, desde Mi espacio, la nota de licencia en Word de esa persona y la de otra que la tenga a cargo;
  5. revisar el renglón en cada pieza (en el PDF, en una línea; en el Word, en dos, con la firma en su lugar), que la misma prueba con una persona de contrato sale como hoy, y que los sha256 del paso 3 no cambiaron;
  6. mirar en la copia Configuración → Usuarios (el select, la lista y el historial), Mi perfil (el vínculo y la muestra) y «Mis vacaciones y saldos» de esa persona, con otra cifra de franquicia;
  7. borrar la copia. Nada de esa prueba va al repo ni a este plan.
- [ ] **Revisión final de la rama con Fable 5.2, esfuerzo alto,** sobre el diff contra `388da2e`, con el Review Focus y la spec; cada hallazgo real, arreglado con su test.
- [ ] **Merge en main con squash y push.**
- [ ] **El kit** `~/rpad-kits/RPAD-deploy-planta-transitoria/`, contra main `388da2e` (en producción desde el 18/12/2026), con la migración en `sql/`, su rollback en `vuelta-atras/` y, en `PASOS.txt`, la migración antes del código, el aviso de no cambiar ningún vínculo hasta recargar Configuración después del Restart, y la consulta que cuenta los usos autorizados de 7 horas de quienes pasan.

## Cobertura de la spec

| Spec | Tarea |
|---|---|
| La base | 1; los documentos, en la 8 |
| Configuración y el vínculo | 1 (`VINCULOS`) y 2 (el select y `Utils.textoVinculo`) |
| Mi espacio: el vínculo | 1 |
| Mi espacio: las horas de franquicia de cada año | 3 (reglas), 4 (API) y 5 (página) |
| Las notas y el Word | 6 (Notas Digitales y auditoría) y 7 (nota de licencia y Mi perfil) |
| Documentos | 8 |
| Lo que no cambia, a propósito | Global Constraints («No se tocan») y los tests de contrato que siguen verdes |
| El día del pase | 8 (`despliegue.md` y `configuracion.md`) y el kit |
| Lo que decidí yo (para revisar) | 2 (el orden del select y el cargo solo), 3 y 4 (de 1 a 42, NULL es 42, `horas_franquicia`) |
| Lo que no sé | el `sql_mode` no cambia el plan: la vuelta atrás pasa las filas antes de achicar el enum (Task 1) |

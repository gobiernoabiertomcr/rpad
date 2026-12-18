# Mi espacio: la licencia por maternidad — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que la licencia por maternidad se cargue desde «Cargar licencia» con la fecha probable de parto: el servidor dice desde cuándo puede empezar (45 días corridos antes) y pone el «Hasta» (180 días corridos), y ni el tipo ni la fecha probable salen del panel de su dueña.

**Architecture:** un tipo nuevo (`'maternidad'`, al final del enum) y una columna nueva (`mi_espacio_licencias.fecha_parto`, NULL en los demás tipos).
La regla vive en un solo lugar, `services/miEspacioReglas.js`: un validador propio (`validarMaternidad`, que `validadorDe` elige por el tipo, como elige `validarRestituidos`) y su vista (`vistaDeMaternidad`).
No hay rutas nuevas: la fecha probable viaja en el cuerpo del cálculo, del alta y de la corrección, y el cálculo suma `ayuda_desde` solo en una maternidad.
La página imprime lo que manda el servidor (la ventana, el «Hasta», los días) y no resta ni suma días; las dos extraordinarias van detrás de un enlace que el servidor marca opción por opción.
La privacidad se hereda (nada de la sección 10 de la spec necesita código nuevo) y se prueba camino por camino.

**Tech Stack:** Node 22, Express 4, MariaDB 10.6+ (mysql2/promise), vanilla JS, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-18-mi-espacio-licencia-maternidad-design.md`.
El executor la lee entera: los textos exactos están en su sección 6 y este plan no los repite todos.
Si el plan y la spec no coinciden, manda la spec y se avisa.

## Global Constraints

- **Repositorio público.** Ningún nombre real ni dato de producción, tampoco en tests, comentarios, SQL ni commits. Las personas de los ejemplos son las de la spec (Laura Gómez, Sofía Paz, Carla Inés Benítez) y las inventadas que ya están en cada archivo de test; las fechas, las de la spec (fecha probable 15/04/2027, inicio 01/03/2027, fin 27/08/2027) o armadas sobre ellas. En los tests con el reloj de verdad, fechas relativas a hoy (`q(n)`, `dia(n)`).
- **Los textos, al pie de la letra,** los de la sección 6 de la spec. Lenguaje neutro: nunca «tardanza», «demora», «atraso», «sin respuesta», «sin entregar» ni «no mandó». «de» + «el» es «del».
- **El servidor manda (Ruling 19).** La página no resta los 45 días ni suma los 180, y no tiene escrito ningún nombre de tipo. Las únicas copias nuevas en la página son `MENSAJES_FORMULARIOS.maternidadEmpezada` y `'maternidad'` en `TIPOS_CON_PERSONA_A_CARGO`, las dos atadas por paridad.
- **`fecha_parto` nunca va en una URL ni en una query,** ni en un log, ni en un email. La nombran solo `services/miEspacioDatos.js` (en `COLUMNAS_LICENCIA_MIA` y `aLicencia`), `services/miEspacioReglas.js`, `services/miEspacioResumen.js`, `services/miEspacioNota.js` y `controllers/miEspacioController.js`.
- **No se tocan:** `miEspacioPaso.js`, `licenciasOficialesService.js`, `licenciasReglas.js`, `miEspacioAvisos.js`, `emailTemplates.js`, `miEspacioNotaWord.js`, las reglas y los datos de eventos salvo `FRASE_DE_LA_LICENCIA`, las Notas Digitales, el resumen público, `usuarios.js`, `routes/index.js`, `auth.js`, `main.js` ni `api.js`. Tampoco `TOPES`, `TIPOS_CON_TOPE`, `TIPOS_CON_SALDO`, `TIPOS_CON_RESTITUIBLES`, `TIPOS_CON_FOTO`, `TIPOS_DE_UN_DIA`, `TIPOS_POR_HORAS`, `ORDEN_DE_LOS_FILTROS`, `AVISO_DEL_PASO`, `efectoEnNotas` ni el texto de `autorizadoSoloVacaciones`. Si una tarea parece necesitar uno de estos, se para y se pregunta.
- **El 0 es un valor:** `datos.fecha_parto ?? null`, nunca `||`.
- **Las reglas son puras:** sin pool ni `Date` local, hoy por parámetro, días corridos con `sumarDias` y `diasEntre` de `services/notasDigitalesCalendario.js`. Ninguna tira.
- **La migración,** aditiva, repetible, sin `USE`, sin `CHECK` y sin `UPDATE`; su vuelta atrás no mueve `updated_at` (la fecha de las notas). Va antes que el código.
- **La versión:** `mi-espacio.js?v=` y `VERSION_MI_ESPACIO` pasan de `20261236` a `20261237`, una sola vez en la rama, en la primera tarea que toca `mi-espacio.js` (Task 2). Si otra entrega la subió antes, el número siguiente. `VERSION` no cambia.
- **Estilos:** solo en el `<style>` de `mi-espacio.html`, con los tokens `--sg-*`; ninguna clase ni id empieza con `ad-`; `<script src="js/X.js…"></script>` a secas.
- **Tests.** Cada subagente corre solo los archivos puros de su tarea, con `node --test tests/<archivo>.test.js`. Los que usan la base (`schema`, `mi-espacio-api`, `mi-espacio-eventos-api`, `mi-espacio-avisos`, `mi-espacio-eventos-diario`, `feriados-api`, `permisos`, `resumen-publico-api` y el nuevo de privacidad) y `npm test` los corre la sesión principal, después de pedirle **CONTENEDOR LIBRE** a la coordinadora: una sola suite por contenedor. Nunca `docker compose` desde el worktree, nunca `down -v`.
- **La base local `datospublicos_mcr_rpad` es de solo lectura para esta sesión.** La migración la corre la coordinadora (Task 1, Step 7). Nadie de esta rama escribe ahí.
- **Si un test que ya existe deja de pasar y la tarea no lo nombra,** se arregla el código, no el test, o se para y se avisa.
- **Modelos:** cada tarea dice el suyo. La revisa Fable 5.2 con esfuerzo alto antes de pasar a la siguiente.
- **Commits** chicos, uno por tarea (más los arreglos de su revisión), en español, con el formato del repo (`feat(mi-espacio): …`, `test(mi-espacio): …`, `docs(mi-espacio): …`), terminados en `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. `git push` de la rama `claude/mi-espacio-licencia-maternidad-53954c` después de cada tarea (cortes de luz).
- **`.claude/rules/` es ruta protegida:** sus dos escrituras van juntas, en un paso de la sesión principal (Task 8, Step 4), nunca en un subagente.
- Los números de renglón de este plan y de los informes del escaneo cambian; las listas y los nombres de los tests, no: se busca por nombre.

## Review Focus

Lo que la spec implica y sus tests de la sección 12 no nombran; cada uno tiene su test en la tarea que dice.

1. **La carga tardía.** Una maternidad que se carga cuando ya empezó (inicio anterior a hoy, dentro de la ventana) se guarda, pasa a Configuración como una licencia en curso y, desde ese momento, su inicio queda fijo; una creada así tampoco se borra (Task 5).
2. **El día del inicio.** Con el inicio guardado igual a hoy ya es «empezada»; con el inicio mañana, todavía se corrige libre (Task 3).
3. **Una fila sin fecha probable.** Una maternidad con `fecha_parto` NULL (cargada por SQL, o de una copia restaurada) no rompe la lista, el Resumen ni la agenda; su nota da el 500 de mensaje fijo y al corregirla el campo abre vacío (Task 1 y Task 5).
4. **El cálculo solo con la fecha probable no se traga otros errores.** Sin «Desde» y sin arranque, o sin «Desde» al corregir otra licencia, el error sigue saliendo (Task 5).
5. **La ventana a la vista.** En la página, la ayuda de «Desde» sobrevive a un error de «Desde» y a un repintado de los campos; al salir de «Maternidad» se va; una respuesta vieja del cálculo no la escribe ni deja un «Hasta» que no es del «Desde» de la pantalla (Task 7).

## File Structure

- `database/updates/migracion-mi-espacio-maternidad.sql` y `rollback-mi-espacio-maternidad.sql` (nuevos); `database/schema.sql`.
- `services/miEspacioReglas.js`: las listas, las dos constantes, la ventana, el «Hasta», el validador, la vista, los textos y los dos mensajes.
- `services/miEspacioResumen.js`: las opciones de «Cargar licencia» (orden, marca y texto del enlace) y la fila de la lista.
- `services/miEspacioDatos.js` y `controllers/miEspacioController.js`: leen y escriben la columna; el cálculo suma `ayuda_desde`.
- `services/miEspacioNota.js`: el cuerpo y el nombre del archivo. `services/miEspacioEventosReglas.js`: la frase del mes.
- `public/js/mi-espacio.js` y `public/mi-espacio.html`: el enlace, el campo, la ventana, el «Hasta», la lista y la versión.
- `tests/mi-espacio-maternidad-privacidad.test.js` (nuevo, con base) y `tests/mi-espacio-fecha-parto.test.js` (nuevo, puro).
- `docs/temas/mi-espacio-maternidad.md` (nuevo) y los documentos de la sección 13 de la spec.

El orden de las tareas no es libre: `tests/schema.test.js` ata el enum de `schema.sql` a `TIPOS_LICENCIA`, y `TIPOS_LICENCIA` arrastra `NOMBRES_TIPO`, `CUERPOS`, `NOMBRES_DEL_ARCHIVO` y `FRASE_DE_LA_LICENCIA` (Task 1, todo junto).
`TIPOS_POR_MODALIDAD` cambia lo que devuelve `tiposDe`, y los tests de la página usan las opciones reales del Resumen: por eso el enlace de la página va antes (Task 2, sin marcas todavía no cambia nada) y la regla va con las opciones (Task 3).

---

### Task 1: el tipo nace — la migración, `schema.sql` y las listas que lo nombran, con su nota y su frase

**Modelo:** Opus.

**Files:**
- Create: `database/updates/migracion-mi-espacio-maternidad.sql`, `database/updates/rollback-mi-espacio-maternidad.sql`
- Modify: `database/schema.sql`; `services/miEspacioReglas.js` (`TIPOS_LICENCIA`, `NOMBRES_TIPO`, `TIPOS_DE_DIA_ENTERO`); `services/miEspacioNota.js` (`NOMBRES_DEL_ARCHIVO`, `CUERPOS`, `notaDeLicencia`); `services/miEspacioEventosReglas.js` (`FRASE_DE_LA_LICENCIA`)
- Test: `tests/schema.test.js`, `tests/mi-espacio-reglas.test.js`, `tests/mi-espacio-nota.test.js`, `tests/mi-espacio-nota-word.test.js`, `tests/mi-espacio-eventos-reglas.test.js`

**Interfaces:**
- Produces: `'maternidad'` en `TIPOS_LICENCIA` (al final) y en el enum; `NOMBRES_TIPO.maternidad === 'Maternidad'`; `esDiaEntero({ tipo: 'maternidad' }) === true`; la columna `fecha_parto date DEFAULT NULL` después de `mes_horas`; `notaDeLicencia(licencia, opciones)` lee `licencia.fecha_parto`.
- Al terminar esta tarea el tipo existe y tiene nota, pero no se puede cargar: no está en `TIPOS_POR_MODALIDAD` (Task 3).

Moldes: `migracion-mi-espacio-restituciones.sql` y su rollback (el `MODIFY` con la lista entera; las filas que pasan a otro tipo sin mover `updated_at`); `migracion-mi-espacio-franco-plazo.sql` (la columna); en `tests/schema.test.js`, `describe('migracion-mi-espacio-restituciones.sql')` y `describe('migracion-mi-espacio-franco-plazo.sql')`.

- [ ] **Step 1: tests del esquema que fallan** (`tests/schema.test.js`):
  - `TIPO_DE_LICENCIA` con once valores (`…,'restituidos','maternidad'`); una constante nueva con los diez de antes para armar «la estructura de main»; su comentario, al día.
  - En la lista exacta de `mi_espacio_licencias`, después de `mes_horas`: `'mi_espacio_licencias.fecha_parto date null=YES default=NULL key='`.
  - Las tres cadenas que comparan contra `schema.sql` corren además `migracion-mi-espacio-maternidad.sql`: en el bloque de `migracion-feriados.sql` y en el de `migracion-mi-espacio-restituciones.sql` (también en su prueba del rollback, donde vuelve a migrar), después de la de restituciones; en el de `migracion-mi-espacio.sql`, que recrea la tabla y corre restituciones → acumuladas → franco-plazo, **después de `MIGRACION_FRANCO_PLAZO`** (`AFTER mes_horas` antes de esa daría «Unknown column 'mes_horas'»). `TOTAL_DE_TABLAS` no cambia.
  - Los bloques de las horas acumuladas y del franco sacan y vuelven a poner su columna: se corren tal cual; si alguno compara una lista que nombra las columnas vecinas, se actualiza esa lista.
  - Un `describe('migracion-mi-espacio-maternidad.sql')` nuevo, con la base `rpad_schema_mi_espacio_maternidad_test`:
    - la migración se pega tal cual: exactamente tres sentencias, las de la sección 11.1 de la spec (`SET NAMES utf8mb4`; el `MODIFY` con los once valores y `NOT NULL`; `ADD COLUMN IF NOT EXISTS \`fecha_parto\` date DEFAULT NULL AFTER \`mes_horas\``), sin `USE`, `DELIMITER`, `CHECK`, `UPDATE`, `DROP` ni `RENAME`;
    - las cabeceras: la spec, «Solo agrega», «el código anterior sigue funcionando», «nunca guarda 'maternidad'», «al final de la lista», «Lo valida la API, sin CHECK», «No carga datos», `updated_at`, «ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-franco-plazo.sql», «Es obligatoria», `estadosDe`, «Se puede volver a correr», «Para deshacer», y las dos verificaciones comentadas (`SHOW COLUMNS … LIKE 'tipo'` y `… LIKE 'fecha_parto'`);
    - el rollback son exactamente tres sentencias, en este orden: `UPDATE \`mi_espacio_licencias\` SET \`tipo\` = 'medica_extraordinaria', \`updated_at\` = \`updated_at\` WHERE \`tipo\` = 'maternidad'`, el `MODIFY` con los diez de antes y `DROP COLUMN IF EXISTS \`fecha_parto\``; su cabecera dice el orden (archivos anteriores y Restart primero), lo que se pierde y «Se puede volver a correr», trae `SELECT COUNT(*) FROM mi_espacio_licencias WHERE tipo = 'maternidad'` y no trae ningún `SELECT` que liste (`SELECT id`, `usuario_id`, `desde`);
    - la columna está en `schema.sql` y en la base del `.env`, justo después de `mes_horas`, y el enum de las dos termina en `'maternidad'`;
    - desde la estructura de main (enum de diez, sin la columna) la migración deja la de `schema.sql`, se repite sin cambiar nada, y dos licencias cargadas antes quedan con `fecha_parto` NULL **y con el mismo `updated_at`**;
    - el rollback, con una fila `maternidad` con su `fecha_parto` y un `updated_at` puesto a mano en el pasado: la fila queda en `medica_extraordinaria` con el mismo `updated_at`, el enum en diez y sin la columna; se repite sin error; y la migración de nuevo deja la estructura de `schema.sql`.
- [ ] **Step 2: tests puros que fallan.**
  - `tests/mi-espacio-reglas.test.js`: en `'los tipos de licencia, los de cada modalidad y sus nombres'`, `TIPOS_LICENCIA` suma `'maternidad'` al final y `NOMBRES_TIPO`, `maternidad: 'Maternidad'` (`TIPOS_POR_MODALIDAD` todavía no cambia); en `'esDiaEntero: los de días enteros, y los de horas con 7'`, la lista fija suma `'maternidad'`.
  - `tests/mi-espacio-nota.test.js`:
    - `'los nueve tipos con nota…'` pasa a «los diez», con `'maternidad'` al final; `'el nombre de cada tipo en el archivo'` suma `maternidad: 'Maternidad'`;
    - `'cada tipo con nota arma su nota y su nombre'`: la licencia de cada vuelta suma `fecha_parto` (la misma fecha que su `desde`);
    - nuevo, el cuerpo exacto: `{ tipo: 'maternidad', desde: '2027-03-01', hasta: '2027-08-27', horas: null, fecha_parto: '2027-04-15' }` → `nota.cuerpo === 'Me dirijo a Ud. a fin de solicitarle tenga a bien autorizar licencia por maternidad por ciento ochenta (180) días corridos, a partir del día lunes 1 de marzo de 2027, conforme al certificado médico que adjunto, con fecha probable de parto el día jueves 15 de abril de 2027.'` y `nota.nombre === 'Nota de licencia - Maternidad - 2027-03-01.docx'`;
    - nuevo, un inicio en sábado (el primer sábado de esa ventana, con su «Hasta» 179 días después): el cuerpo dice «a partir del día sábado …», el `desde`, no el lunes siguiente; con un feriado de la tabla en el `desde`, lo mismo; nunca `sinDiasHabiles`;
    - nuevo, los días son los de la fila: con `hasta` igual a `desde`, «por un (1) día corrido»;
    - nuevo (Review Focus 3), sin una fecha probable que sirva (ausente, `null`, `''`, `'2027-02-30'`, `7`): `{ error: 'error' }`, sin tirar;
    - nuevo, el encargo: con `encargo: { nombre: 'Carla Inés Benítez', cargo: 'Coordinadora de Estadística', vinculo: 'planta_permanente' }`, `nota.encargo === 'Asimismo, con el objetivo de mantener el correcto flujo de trabajo, durante mi licencia Carla Inés Benítez, Coordinadora de Estadística, se encargará de las tareas de la Dirección a mi cargo.'`.
  - `tests/mi-espacio-nota-word.test.js`: `LICENCIAS` suma `maternidad` (los datos del cuerpo exacto); el Word da el mismo renglón que la hoja.
  - `tests/mi-espacio-eventos-reglas.test.js`: `'cada tipo con su nombre y su artículo (FRASE_DE_LA_LICENCIA, congelada)'` suma `maternidad: 'tu licencia por maternidad'`; nuevo: `fraseDelMes` de `'2027-05'` con una maternidad del 01/03 al 27/08/2027 da `'Tu licencia por maternidad del 1 al 31.'`.
- [ ] **Step 3:** `node --test tests/mi-espacio-reglas.test.js tests/mi-espacio-nota.test.js tests/mi-espacio-nota-word.test.js tests/mi-espacio-eventos-reglas.test.js` → fallan los nuevos y los cambiados.
- [ ] **Step 4: escribir los dos SQL y `schema.sql`** (el enum de once y la columna después de `mes_horas`), con las cabeceras del Step 1.
- [ ] **Step 5: implementar las listas, la nota y la frase.**
  - `TIPOS_LICENCIA` (al final), `NOMBRES_TIPO`, `TIPOS_DE_DIA_ENTERO` y `FRASE_DE_LA_LICENCIA`, con sus comentarios al día.
  - `NOMBRES_DEL_ARCHIVO.maternidad = 'Maternidad'`.
  - `CUERPOS.maternidad = ({ desde, hasta, fechaParto }) => string | null`: `null` si `fechaParto` no es una fecha o si los días no se pueden escribir. Los días son `diasEntre(desde, hasta) + 1`, con una función local al lado de `textoDeDias` que dice «un (1) día corrido» o «ciento ochenta (180) días corridos» (con `enLetras`). «a partir del día» es el `desde` con `conElDia`, nunca `cuandoEmpieza`.
  - `notaDeLicencia` le pasa a `CUERPOS[tipo]` también `hasta` y `fechaParto: licencia.fecha_parto`. La maternidad no entra en `TIPOS_DE_DIAS`.
- [ ] **Step 6:** los cuatro archivos del Step 3 → verde. Commit `feat(mi-espacio): el tipo maternidad nace (migración, schema, listas, nota y frase del mes)` y push.
- [ ] **Step 7 (sesión principal): pedir a la coordinadora que corra la migración y esperar su OK.**
  Se le pasa la ruta del archivo en esta rama; la corre ella en `datospublicos_mcr_rpad` y verifica con las dos consultas comentadas (el `tipo` termina en `'maternidad'`; `fecha_parto`, 1 fila, `date`, YES, NULL).
  Sin ese OK no se corre ningún test que toque la base: `tests/schema.test.js` y `tests/permisos.test.js` fallan, y desde la Task 5 todo Mi espacio da 500 en local.
- [ ] **Step 8 (sesión principal, con CONTENEDOR LIBRE):** de a uno, `node --test tests/schema.test.js`, `node --test tests/feriados-api.test.js` (inserta una carga de cada tipo) y `node --test tests/permisos.test.js` → verde. Un arreglo va en su commit.

### Task 2: la página — las extraordinarias detrás de un enlace

**Modelo:** Opus.

**Files:**
- Modify: `public/js/mi-espacio.js` (`opcionesDeLicencia`, `abrirLicencia`, los eventos de `#ml-tipos`), `public/mi-espacio.html` (el botón, su estilo y el `?v=`), `tests/paginas.test.js` (`VERSION_MI_ESPACIO` y su comentario)
- Test: `tests/mi-espacio-frontend.test.js`, `tests/paginas.test.js`

**Interfaces:**
- Consumes (del servidor, que llega en la Task 3): cada opción extraordinaria de `resumen.tipos` trae `extraordinaria: true`, y `resumen.otras_licencias_texto` es el texto del enlace (`''` si no hay).
- Produces:
  - `opcionesDeEntrada(opciones, { nueva, elegido, textoDelEnlace }) → { visibles, otras }`: en una carga nueva con `textoDelEnlace` con texto y un `elegido` que no es una extraordinaria, `visibles` son las opciones sin la marca y `otras`, las marcadas, cada grupo en su orden; en cualquier otro caso, `visibles` son todas y `otras`, `[]`. Nunca se esconde una opción sin un enlace que la traiga.
  - `opcionesDeLicencia(tipos, fila, valores)`: al corregir una maternidad devuelve solo la suya (`{ tipo, nombre: fila.tipo_nombre, queda_texto: '' }`), como en los días restituidos; al corregir cualquier otra, saca también `'maternidad'`.
  - En el HTML, `<button type="button" class="sg-link me-otras" id="ml-otras" hidden></button>` dentro del `fieldset` `#ml-tipos`, después de `#ml-tipos-opciones` y antes de `#ml-tipos-error`; su texto lo pone la página con `textContent`.

Con el servidor de hoy (sin marcas ni texto) nada cambia: los tests que ya están siguen verdes sin tocarlos.

- [ ] **Step 1: tests que fallan** (`tests/mi-espacio-frontend.test.js`), con una fixture armada a mano y rotulada como inventada: las opciones de `resumenDel(PLANTA).tipos` con la médica extraordinaria al final y marcada, más `{ tipo: 'maternidad', nombre: 'Maternidad', queda_texto: '180 días corridos', ayuda_hasta: 'Mi espacio pone el «Hasta»: son 180 días corridos.', extraordinaria: true }`, y `otras_licencias_texto: 'Otras licencias: médica extraordinaria y maternidad'`.
  - `opcionesDeEntrada`: nueva → `visibles` sin las dos y `otras` con las dos, en ese orden; sin texto del enlace (`''`, ausente) → todas y `[]`; sin ninguna marcada → todas y `[]`; con `elegido: 'maternidad'` → todas y `[]`; `nueva: false` → todas y `[]`.
  - `opcionesDeLicencia`: al corregir una médica extraordinaria, las comunes y la suya, sin «Maternidad»; al corregir una maternidad, solo la suya, con el nombre de la fila; al corregir unas vacaciones, sin «Maternidad».
  - En el DOM, una carga nueva: `#ml-tipos-opciones` es `htmlDeTiposDeLicencia` de las visibles; `#ml-otras` a la vista, con el texto del servidor escapado (un texto con `<b>` no arma marcado); es un `button` con `type="button"`, sin `aria-expanded`, después del grupo y antes del error.
  - Al tocarlo: los radios de las extraordinarias quedan al final de la misma grilla, con `name="ml-tipo"`; el botón queda oculto; el foco está en el primero de los nuevos, sin `checked`; un radio que ya estaba elegido sigue elegido (no se volvió a dibujar); nada se anuncia en `#me-anuncio`.
  - Al cerrar y abrir de nuevo «Cargar licencia», vuelve a estar el enlace.
  - Al corregir: todas las de `opcionesDeLicencia`, sin enlace.
  - `tests/paginas.test.js`: `VERSION_MI_ESPACIO = '20261237'`.
- [ ] **Step 2:** `node --test tests/mi-espacio-frontend.test.js tests/paginas.test.js` → fallan los nuevos.
- [ ] **Step 3: implementar.**
  - Antes, `git log --oneline -S'mi-espacio.js?v=20261237' -- public/mi-espacio.html` no da nada; si da, el próximo libre.
  - Las extraordinarias se suman con `insertAdjacentHTML('beforeend', htmlDeTiposDeLicencia(otras, ''))`, no con `innerHTML +=`, que volvería a dibujar lo elegido. Si el DOM de los tests no lo tiene, se le suma al doble de prueba.
  - El estilo `.me-otras` (el margen de arriba), en el `<style>`, con tokens `--sg-*`.
- [ ] **Step 4:** los dos archivos → verde. Commit `feat(mi-espacio): las licencias extraordinarias, detrás de un enlace en «Cargar licencia»` y push.

### Task 3: la regla de la carga y las opciones del Resumen

**Modelo:** Opus.

**Files:**
- Modify: `services/miEspacioReglas.js`, `services/miEspacioResumen.js` (`tiposDe`, `quedaDelTipo`, `resumenDe`)
- Test: `tests/mi-espacio-reglas.test.js`, `tests/mi-espacio-resumen.test.js`, `tests/mi-espacio-frontend.test.js` (solo lo que usa las opciones reales del Resumen)

**Interfaces (produce, todo exportado de `services/miEspacioReglas.js`):**
- `DIAS_DE_MATERNIDAD = 180`, `DIAS_ANTES_DEL_PARTO = 45`, `TIPOS_EXTRAORDINARIOS = ['medica_extraordinaria', 'maternidad']` (congelada).
- `TIPOS_POR_MODALIDAD`: `'maternidad'` justo después de `'medica_extraordinaria'`, en `planta` y en `contrato`.
- `ventanaDeMaternidad(fechaParto) → { desde, hasta } | null`: `sumarDias(fechaParto, -45)` y `fechaParto`.
- `hastaDeMaternidad(desde) → 'AAAA-MM-DD' | null`: `sumarDias(desde, 179)`.
- `textoDeLosDiasCorridos(dias) → string`: «180 días corridos» («1 día corrido»).
- `textoDeLaVentanaDeMaternidad(fechaParto)`, `textoMaternidadAntes(fechaParto)`, `textoMaternidadDespues(fechaParto)` y `TEXTO_DEL_HASTA_DE_MATERNIDAD`: los de la sección 6 de la spec, con los números de las dos constantes; lo que no es una fecha da `''`.
- `MENSAJES_MI_ESPACIO.maternidadFija` y `.maternidadEmpezada`.
- `validarMaternidad(entrada, contexto) → { datos, error }`, con `contexto = { hoy, estado, editadaId }`; `datos` es `{ tipo: 'maternidad', desde, hasta, horas: null, mostrar, nota, fecha_parto }`.
- `ayudaDesdeDeMaternidad(entrada, hoy) → string`: el texto de la ventana si `entrada.tipo === 'maternidad'` y su `fecha_parto` pasa el control 2; si no, `''`.
- `sinDesdeDeMaternidad(entrada) → boolean`: `tipo === 'maternidad'` y `desde` ausente, `null` o `''`.
- `evaluarLicencia`: en una maternidad, `vista` es `{ dias_habiles, texto_dias, texto_reparto: '', queda_texto: '', antes_del_arranque: false, texto_antes_del_arranque: '', avisos, hasta }`.
- De `services/miEspacioResumen.js`: `tipos` con las comunes primero y las extraordinarias al final, estas con `extraordinaria: true`; la de maternidad, `{ tipo, nombre: 'Maternidad', queda_texto: '180 días corridos', ayuda_hasta: TEXTO_DEL_HASTA_DE_MATERNIDAD, extraordinaria: true }`; y `otras_licencias_texto` en el Resumen (después de `tipos`).

**Los controles de `validarMaternidad`, en este orden** (sección 5.2 de la spec):
1. el tipo entre los de la modalidad; si no, `tipo` en `tipo`;
2. `fecha_parto`: una fecha (`fecha`) del primer día de `rangoDeFechas(hoy)` a 45 días después del último (`textoRango` con esas dos fechas), las dos en `fecha_parto`; sin un hoy válido, `fecha` en `fecha_parto`;
3. `desde`: una fecha (`fecha`); **si la fila guardada (`editadaId`) es una maternidad cuyo inicio es hoy o anterior y el «Desde» es otro, `maternidadEmpezada`**; dentro del rango (`textoRango`); dentro de la ventana (`textoMaternidadAntes` o `textoMaternidadDespues`); todos en `desde`;
4. el «Hasta» es `hastaDeMaternidad(desde)`: el que llega no se lee y no se controla contra el rango;
5. la nota, recortada, de hasta 200 caracteres con `Array.from` (`nota`);
6. la superposición (`primeraFechaEnComun`, `textoSuperpuesta`, en `desde`).

Decisión del plan (la spec no la ordena): «ya empezó» va antes que el rango y la ventana, así una maternidad empezada dice lo mismo con cualquier «Desde» nuevo.
La ventana se mira siempre, también con el «Desde» sin cambiar: por eso la fecha probable de una empezada se corrige solo mientras su ventana contenga el inicio guardado.

**`validadorDe`:** manda el tipo guardado. Una maternidad guardada con otro tipo en la entrada, o cualquier otra guardada con `tipo: 'maternidad'`, da `maternidadFija` en `tipo`; una de días restituidos guardada sigue dando `restituidosFijo`, también hacia maternidad.

**`validarLicencia`:** rechaza `'maternidad'` con `tipo` en `tipo` (`MENSAJES_MI_ESPACIO.tipo`), igual que `'restituidos'` (la misma condición), porque es el validador por defecto de `evaluarLaCarga` y lo usa `alcanceDeLaCarga`: sin esto aceptaría una maternidad sin fecha probable y con «Hasta» libre. Su test va en el Step 1: `validarLicencia({ tipo: 'maternidad', desde: INICIO, hasta: FIN }, …)` → `{ datos: null, error: { campo: 'tipo', mensaje: 'Elegí el tipo de licencia.' } }` (la forma de `rechazo`).

- [ ] **Step 1: tests de la regla que fallan,** en un `describe('la licencia por maternidad (spec 2026-12-18-mi-espacio-licencia-maternidad, 5)')` de `tests/mi-espacio-reglas.test.js`, con `PLANTA` y `HOY` (26/10/2026: el rango va del 01/01/2024 al 31/12/2027), `PARTO = '2027-04-15'`, `INICIO = '2027-03-01'` y `FIN = '2027-08-27'`:
  - **Las listas y los textos.** `TIPOS_POR_MODALIDAD` exacto (en `'los tipos de licencia, los de cada modalidad y sus nombres'`); `TIPOS_EXTRAORDINARIOS`; las dos constantes; en `'MENSAJES_MI_ESPACIO, tal cual'`, `maternidadFija: 'La licencia por maternidad no cambia de tipo.'` y `maternidadEmpezada: 'Ya empezó: la licencia por maternidad no se puede mover.'`; los cuatro textos con fecha y `TEXTO_DEL_HASTA_DE_MATERNIDAD`, exactos, con los ejemplos de la tabla de la sección 6.
  - **La ventana.** `ventanaDeMaternidad(PARTO)` → `{ desde: '2027-03-01', hasta: '2027-04-15' }`; `'2028-02-29'` → `{ desde: '2028-01-15', hasta: '2028-02-29' }`; `'2028-02-14'` → `{ desde: '2027-12-31', hasta: '2028-02-14' }` (cruza el año); lo que no es una fecha (`null`, `''`, `'2027-02-30'`, `20270415`, `[]`, `{}`) → `null`.
  - **El «Hasta».** `hastaDeMaternidad(INICIO) === FIN` y `diasEntre(INICIO, FIN) + 1 === 180`.
  - **Una carga.** `evaluarLicencia` con `{ tipo: 'maternidad', fecha_parto: PARTO, desde: INICIO, hasta: '2027-03-05', nota: '  ' }` → `error: null`; `datos` deepEqual `{ tipo: 'maternidad', desde: INICIO, hasta: FIN, horas: null, mostrar: 1, nota: null, fecha_parto: PARTO }` (el «Hasta» del cuerpo no cuenta); `vista.hasta === FIN`, `vista.texto_dias === '180 días corridos: del lunes 01/03/2027 al viernes 27/08/2027'`, `texto_reparto`, `queda_texto` y `texto_antes_del_arranque` vacíos, `dias_habiles` igual a `diasHabilesDe(INICIO, FIN, feriados).length`. Con un feriado de la tabla adentro (el día siguiente al inicio), `datos.hasta` y `texto_dias` son los mismos.
  - **Los bordes.** `desde` el 01/03/2027 y el 15/04/2027, sin error; el día anterior al primero → `{ campo: 'desde', mensaje: 'La licencia por maternidad puede empezar desde el 01/03/2027: 45 días antes de la fecha probable de parto.' }`; el siguiente al último → `{ campo: 'desde', mensaje: 'La licencia por maternidad puede empezar hasta el 15/04/2027: la fecha probable de parto.' }`. Con un error, `datos` y `vista` son `null`.
  - **El orden y el campo.** Una `fecha_parto` que no es un texto de un día que existe (`15`, `null`, `[]`, `{}`, `'2027-02-30'`, ausente), también con el «Desde» mal → `{ campo: 'fecha_parto', mensaje: 'Elegí una fecha válida.' }`; `'2023-12-31'` y `'2028-02-15'` → `{ campo: 'fecha_parto', mensaje: 'La fecha tiene que ser del 01/01/2024 al 14/02/2028.' }`; sin «Desde» → `fecha` en `desde`; con `fecha_parto: '2028-02-14'` y `desde: '2028-01-01'` → `{ campo: 'desde', mensaje: 'La fecha tiene que ser del 01/01/2024 al 31/12/2027.' }`; una nota de 201 caracteres junto con una licencia superpuesta → `nota`. Con `validarMaternidad` directo y una modalidad que no existe → `tipo` en `tipo`. Sin modalidad o sin arranque, por `evaluarLicencia` → `campo: null`.
  - **El rango (decisión 13).** `fecha_parto: '2028-02-14'` y `desde: '2027-12-31'` → sin error, con un `datos.hasta` posterior al 31/12/2027 e igual a `sumarDias('2027-12-31', 179)`.
  - **La superposición.** Con una licencia que termina antes del inicio y otra que empieza después del fin, sin error; con una adentro → `textoSuperpuesta` de su primer día, en `desde`; con una que empieza el 27/08/2027 → `'Ya tenés una licencia cargada el 27/08/2027: corregí la que ya está.'`. Dos con la misma fecha probable chocan con cualquier inicio de la ventana (la guardada el 01/03 y otra el 15/04 → el 15/04/2027).
  - **El tipo fijo.** Corregir la médica de la fixture (id 2) a maternidad, y una maternidad guardada a `medica_extraordinaria` y a `restituidos` → `{ campo: 'tipo', mensaje: 'La licencia por maternidad no cambia de tipo.' }`, con `vista: null`; unos días restituidos guardados a maternidad → `restituidosFijo`. `'restituidosFijo: una carga de días restituidos no cambia de tipo, y ninguna otra pasa a serlo'` sigue verde.
  - **La corrección, sin empezar** (una maternidad guardada con id 50, `INICIO`, `FIN` y `PARTO`; hoy `HOY`): los mismos datos → los mismos `datos`; otra fecha probable cuya ventana contiene el inicio → sin error, con la fecha nueva; otra cuya ventana no lo contiene → `textoMaternidadAntes` de la fecha nueva, en `desde`; otro inicio de la ventana → su «Hasta» 179 días después; no choca consigo misma.
  - **La corrección, empezada** (Review Focus 2). Con hoy igual al inicio guardado, otro «Desde» → `{ campo: 'desde', mensaje: 'Ya empezó: la licencia por maternidad no se puede mover.' }`; con hoy el día anterior, el mismo cambio no da error. Con hoy posterior: el mismo «Desde» con otra nota y otro «Mostrar» → sin error y el mismo «Hasta»; otra fecha probable cuya ventana contiene el inicio → sin error; otra que no → el error de la ventana; un «Desde» nuevo fuera del rango o de la ventana → `maternidadEmpezada` (gana). Lo mismo, una por una, con la fila creada (`oficial: 'creada'`), unida, sin pasar (`sin_pasar` con texto) y en `CONTRATO` (la lectora).
  - **Sin tope.** `calcular` con la maternidad tiene los mismos `faltantes` que sin ella. Con una copia de `PLANTA` sin sus vacaciones de noviembre, una maternidad con inicio `HOY` y fecha probable 45 días después: `error: null`, `vista.avisos` no vacía, igual (`deepEqual`) a los avisos de una médica extraordinaria con las mismas fechas, y alguno empieza con «Con esta licencia perdés ». Si no son iguales es un hallazgo: se para y se avisa.
  - **La ayuda del cálculo.** `ayudaDesdeDeMaternidad({ tipo: 'maternidad', fecha_parto: PARTO }, HOY)` → el texto de la ventana, exacto; con otro tipo, con una fecha que no pasa el control 2 o sin hoy → `''`. `sinDesdeDeMaternidad`: `true` sin la clave, con `null` y con `''`; `false` con una fecha, con `'  '` y en otro tipo.
- [ ] **Step 2: tests del Resumen que fallan** (`tests/mi-espacio-resumen.test.js`):
  - `'los tipos de «Cargar licencia», con lo que queda, sin el uso autorizado'`: las seis comunes como hoy, sin la clave `extraordinaria`, y después `{ tipo: 'medica_extraordinaria', nombre: 'Médica extraordinaria', queda_texto: 'Sin tope', extraordinaria: true }` y la de maternidad de Interfaces.
  - `'los tipos de contrato: horas a favor en lugar de franquicia y franco'`: `['maternidad', '180 días corridos']` al final, y `['medica_extraordinaria', 'Sin tope']` después de las horas a favor.
  - `'las opciones de «Cargar licencia»: una por grupo por restituir del caso A, justo después de las vacaciones'`: `['vacaciones', 'restituidos', 'franquicia', 'medica', 'familiar', 'franco', 'medica_extraordinaria', 'maternidad']`.
  - `'arriba: la modalidad, el año, el día y quién mira'`: `Object.keys` suma `'otras_licencias_texto'` después de `'tipos'`.
  - Nuevo: `otras_licencias_texto === 'Otras licencias: médica extraordinaria y maternidad'` en planta y en contrato; sin modalidad y sin arranque, `''`.
- [ ] **Step 3:** `node --test tests/mi-espacio-reglas.test.js tests/mi-espacio-resumen.test.js` → fallan los nuevos y los cambiados.
- [ ] **Step 4: implementar las reglas.**
  - `validarMaternidad` va al lado de `validarRestituidos`; su envoltorio para `evaluarLaCarga`, al lado de `validarComoRestituidos`. El control 2 es una función interna que usan el validador y `ayudaDesdeDeMaternidad`.
  - `vistaDeMaternidad`, con los parámetros de `vistaDeRestituidos`: `texto_dias` es `textoDeLosDiasCorridos(diasEntre(desde, hasta) + 1)`, dos puntos y «del {diaYFecha(desde)} al {diaYFecha(hasta)}», sin punto final; `avisos`, los de `avisosDeLaCarga` (con un error, `[]`); `hasta`, el de la fila.
  - `evaluarLicencia` elige la vista por el tipo. `avisosDeLaCarga`, `problemaDeLaCarga` y `calcular` no se tocan.
  - Los comentarios de `TIPOS_POR_MODALIDAD`, `validadorDe` y `evaluarLicencia`, al día.
- [ ] **Step 5: implementar las opciones.**
  - `tiposDe`: primero las que no están en `TIPOS_EXTRAORDINARIOS`, en el orden de `TIPOS_POR_MODALIDAD` (con los días restituidos después de las vacaciones, como hoy); al final las extraordinarias, en ese mismo orden, con `extraordinaria: true`.
  - `quedaDelTipo('maternidad')` es `textoDeLosDiasCorridos(DIAS_DE_MATERNIDAD)`.
  - `otras_licencias_texto` se arma con los nombres de las opciones marcadas, con la inicial en minúscula y `enLista`: «Otras licencias: » y los nombres. En el objeto base del Resumen vale `''`.
  - `resumen.extraordinaria`, el texto de la médica extraordinaria en «El resto», no cambia.
- [ ] **Step 6: los tests de la página que usan las opciones reales.** En `tests/mi-espacio-frontend.test.js`, sin tocar `mi-espacio.js`:
  - la fixture a mano de la Task 2 pasa a ser el Resumen real (`resumenDel(PLANTA)`), y un test nuevo comprueba que es igual a lo que la Task 2 inventó;
  - `'los tipos: radios grandes con lo que queda de cada uno, sin el uso autorizado'` y `'htmlDeTiposDeLicencia: la opción de cada grupo, con data-grupo, elegida la del grupo elegido (la de la maqueta)'`: el orden nuevo de lo que llega;
  - `'«Cargar licencia»: los tipos del Resumen, el foco al tipo y, al cerrar, de vuelta al botón'` y los demás que comparan `#ml-tipos-opciones` con `RESUMEN_DE_PLANTA.tipos`: ahora, con las visibles de `opcionesDeEntrada`;
  - los que eligen la médica extraordinaria en una carga nueva tocan antes el enlace.
- [ ] **Step 7:** `node --test tests/mi-espacio-reglas.test.js tests/mi-espacio-resumen.test.js tests/mi-espacio-frontend.test.js` → verde. Commit `feat(mi-espacio): la regla de la licencia por maternidad y las opciones de «Cargar licencia»` y push.

### Task 4: el paso a Configuración — persona a cargo y la que ya empezó

**Modelo:** Opus.

**Files:**
- Modify: `services/miEspacioReglas.js` (`TIPOS_CON_PERSONA_A_CARGO`, `pasoDeLaCorreccion`), `public/js/mi-espacio.js` (solo la copia `TIPOS_CON_PERSONA_A_CARGO` y su comentario)
- Test: `tests/mi-espacio-reglas.test.js`, `tests/mi-espacio-frontend.test.js`

**Interfaces:**
- Consumes: `MENSAJES_MI_ESPACIO.maternidadEmpezada` (Task 3).
- Produces: `dejaPersonaACargo('maternidad') === true`, en el servidor y en la página; `pasoDeLaCorreccion` responde `maternidadEmpezada` donde hoy responde `soloHasta` o `restituidosEmpezados`.

- [ ] **Step 1: tests que fallan.**
  - `tests/mi-espacio-reglas.test.js`:
    - `'los tipos que dejan persona a cargo del firmante titular: …'`: la lista es `['vacaciones', 'restituidos', 'maternidad']`;
    - `pasoDeLaCarga` con una maternidad del 01/03 al 27/08/2027: una administradora → `{ accion: 'crear' }` (180 días entran en los 365 de Configuración); una lectora → `{ accion: 'nada' }`;
    - `pasoPrevistoDe` con la firmante titular (`soyTitular: true`) y esa fila: `pasa: true`, `firmante.puede_autorizar === true` y `avisos` sin `AVISO_SIN_PERSONA_A_CARGO`;
    - `pasoDeLaCorreccion` directo (con el vínculo en estado `'creada'`: una que administración tocó es `'creada_cambiada'` y responde `'nada'` antes), con el molde de `'unos días restituidos que ya pasaron a Configuración y ya empezaron no se mueven: restituidosEmpezados, en desde'`: una creada cuya licencia de Configuración empezó hoy o antes y cuya fila de Mi espacio se corrige con otro «Desde» → `{ error: { campo: 'desde', mensaje: MENSAJES_MI_ESPACIO.maternidadEmpezada } }`; con la de Configuración terminada → `fechasFijas`; sin cambiar las fechas y con otra persona a cargo → `{ accion: 'cambiar' }`.
  - `tests/mi-espacio-frontend.test.js`: `'TIPOS_CON_PERSONA_A_CARGO y dejaPersonaACargo son los del servidor…'` recorre `TIPOS_LICENCIA` y queda verde con la copia; su título suma la maternidad.
- [ ] **Step 2:** `node --test tests/mi-espacio-reglas.test.js tests/mi-espacio-frontend.test.js` → fallan los cambiados.
- [ ] **Step 3: implementar.** Las dos listas y sus comentarios; en `pasoDeLaCorreccion`, la clave del «ya empezó» sale del tipo de la fila (`restituidos`, `maternidad` o el resto). `autorizadoDelPedido`, `pasoPrevistoDe` y la página ya leen `dejaPersonaACargo`: no se tocan.
- [ ] **Step 4:** los dos archivos → verde. Commit `feat(mi-espacio): la maternidad deja persona a cargo y, empezada en Configuración, no se mueve` y push.

### Task 5: la API — leer, guardar y calcular

**Modelo:** Opus.

**Files:**
- Modify: `services/miEspacioDatos.js` (`COLUMNAS_LICENCIA_MIA`, `aLicencia`), `controllers/miEspacioController.js` (`calcularLicencia`, el `INSERT` de `cargarLicenciaMia`, el `UPDATE` de `corregirLicenciaMia`), `services/miEspacioResumen.js` (`textoDeLaCantidad`, `filaDeLicencia`)
- Test: `tests/mi-espacio-resumen.test.js`, `tests/mi-espacio-api.test.js`, `tests/permisos.test.js` (no cambia: se corre)

**Interfaces:**
- Consumes: `validarMaternidad` por `evaluarLicencia`, `ayudaDesdeDeMaternidad`, `sinDesdeDeMaternidad`, `textoDeLosDiasCorridos` (Task 3).
- Produces:
  - `aLicencia` suma `fecha_parto` (`'AAAA-MM-DD'` o `null`), leída con `DATE_FORMAT(fecha_parto, '%Y-%m-%d')`;
  - el `INSERT` y el `UPDATE` escriben `datos.fecha_parto ?? null`, después de `mes_horas`;
  - `POST /mi-espacio/licencias/calculo` con `tipo: 'maternidad'` responde `{ error, vista, paso, ayuda_desde }`; con otro tipo, sin la clave;
  - la fila de una maternidad en `GET /mi-espacio/licencias` y en `…/:id/nota` suma `fecha_parto`, con `cantidad_texto: '180 días corridos'` y `de_licencias_texto: ''`; las demás filas no llevan la clave.

**El cálculo** (decisión del plan sobre lo que la spec deja abierto en su sección 16): el controlador calcula `ayuda_desde` con `ayudaDesdeDeMaternidad(entrada, hoy)` y la suma a las dos respuestas, solo si `entrada.tipo === 'maternidad'`.
Cuando `sinDesdeDeMaternidad(entrada)` y el error de `evaluar` tiene `campo: 'desde'`, responde `error: null` (con `vista: null` y `paso: null`): la persona todavía no escribió el inicio.
Cualquier otro error sale como siempre.
El `POST` y el `PUT` no cambian de camino: sin «Desde» dan el 400 de `validarMaternidad`.

- [ ] **Step 1: tests puros que fallan** (`tests/mi-espacio-resumen.test.js`), con `PLANTA` más una maternidad del 01/03 al 27/08/2027 con `fecha_parto: '2027-04-15'`:
  - la fila en la lista de 2027: `tipo_nombre: 'Maternidad'`, `fechas_texto: '01/03 al 27/08/2027'`, `cantidad_texto: '180 días corridos'`, `de_licencias_texto: ''`, `fecha_parto: '2027-04-15'`, `proxima: true` y `mostrar_texto: 'Tus compañeros ven «Laura no está».'`; las demás filas no tienen la clave `fecha_parto`;
  - el filtro `{ tipo: 'maternidad', nombre: 'Maternidad', cantidad: 1 }` es el último, después de «Usos autorizados» si lo hay;
  - el Resumen no suma nada: `tanques`, `vence_pronto`, `pastillas` y `extraordinaria` son iguales con la maternidad y sin ella;
  - el Resumen nunca trae la fecha probable: en `JSON.stringify(resumenDe(…))` de su dueña no están `'2027-04-15'` ni `fecha_parto`;
  - (Review Focus 3) con `fecha_parto: null`, la fila sale con `fecha_parto: null` y nada tira en `filasDeLicencias`, `filaDeUnaLicencia` ni `resumenDe`.
- [ ] **Step 2: tests de la API que fallan,** en un `describe('la licencia por maternidad')` de `tests/mi-espacio-api.test.js`, con el reloj de verdad: `PARTO = q(13)`, `DESDE = q(0)`, `HASTA = sumarDias(DESDE, 179)`. El ayudante `conLicencia` suma la columna `fecha_parto` (por defecto `null`).
  - **El test congelado que cambia:** «estadoDe: solo lo activo de la persona…» compara cada licencia con `deepEqual` por su ayudante `licencia`: ese ayudante suma `fecha_parto: null` (es la forma nueva de `aLicencia`, no un cambio de regla).
  - **El cálculo.** Solo con la fecha probable (sin `desde`, con `desde: ''` y con `desde: null`) → 200 y `data` deepEqual `{ error: null, vista: null, paso: null, ayuda_desde: textoDeLaVentanaDeMaternidad(PARTO) }`. Con el inicio → `error: null`, `vista.hasta === HASTA`, `vista.texto_dias` con «180 días corridos: del … al …» de esas dos fechas, `paso.pasa === true` para la administradora y la misma `ayuda_desde`. Con el inicio un día después de `PARTO` → `error` deepEqual `{ campo: 'desde', mensaje: textoMaternidadDespues(PARTO) }`, `vista: null`, `paso: null` y la ventana en `ayuda_desde`. Con una fecha probable que no es un texto (`15`, `null`, `[]`, `{}`, `'2027-02-30'`) → `error.campo === 'fecha_parto'`, `error.mensaje === MENSAJES_MI_ESPACIO.fecha` y `ayuda_desde: ''`. Con `tipo: 'vacaciones'` y una `fecha_parto` en el cuerpo → `!Object.hasOwn(data, 'ayuda_desde')`.
  - **(Review Focus 4)** Sin arranque y sin «Desde» → `error` deepEqual `{ campo: null, mensaje: MENSAJES_MI_ESPACIO.sinArranque }`. Con el `id` de una médica guardada, `tipo: 'maternidad'` y sin «Desde» → `error.campo === 'tipo'` y `error.mensaje === MENSAJES_MI_ESPACIO.maternidadFija`.
  - **El `POST`.** Con `hasta: q(3)` en el cuerpo → 201 y `message: 'Licencia cargada.'`; en la base, `tipo` `'maternidad'`, `hasta` es `HASTA` y `fecha_parto` es `PARTO`. `GET /mi-espacio/licencias` del año de `DESDE` trae la fila con `fecha_parto === PARTO` (el texto exacto, no una fecha con hora). Sin «Desde» → 400 `rechazo(MENSAJES_MI_ESPACIO.fecha, 'desde')`; sin `fecha_parto` → 400 con `campo: 'fecha_parto'`; una segunda con la misma fecha probable → 400 en `desde`, `textoSuperpuesta`. Un `POST` de una médica con `fecha_parto` en el cuerpo → 201 y `fecha_parto` NULL.
  - **El `PUT`.** Otra fecha probable y otro inicio de su ventana → 200, `message: 'Licencia corregida.'` y las tres fechas nuevas en la base. Un `PUT` de unas vacaciones con `fecha_parto` en el cuerpo → la columna queda en NULL. Hacia otro tipo → 400 `maternidadFija` en `tipo`.
  - **El paso.** La maternidad de la administradora crea una fila en `usuarios_licencias` con `DESDE` y `HASTA`, y Mailpit no recibe ningún mensaje. La de la colaboradora de contrato (con `listoParaCargar`) no crea ninguna y se guarda con `mostrar` 0.
  - **La firmante titular.** Con el armado de `'el firmante titular deja a alguien a cargo de sus vacaciones: la de Configuración lo lleva, con la hora'`: el cálculo trae `paso.firmante.puede_autorizar === true`; el `POST` con `autorizado_id` → 201 y la de Configuración lo lleva; `GET …/:id/nota` trae en `html` «Asimismo, con el objetivo de mantener el correcto flujo de trabajo, durante mi licencia », el nombre y el cargo de la persona a cargo y «se encargará de las tareas de la Dirección a mi cargo.».
  - **Lectora y de contrato** (al lector del archivo, que no tiene vínculo, se le pone `contrato` por SQL en ese test). La carga, la fila de la lista y la nota: `GET …/:id/nota` → 200 con «licencia por maternidad por ciento ochenta (180) días corridos, a partir del día » y «con fecha probable de parto el día »; `GET …/:id/word` → 200 y el `Content-Disposition` con `Nota de licencia - Maternidad - ${DESDE}.docx`.
  - **(Review Focus 1) La carga tardía.** `desde: dia(-3)` y `fecha_parto: dia(10)` → 201, y la fila de `usuarios_licencias` empieza `dia(-3)`. Un `PUT` con `desde: dia(-2)` → 400 `rechazo(MENSAJES_MI_ESPACIO.maternidadEmpezada, 'desde')`; con el mismo `desde` y otra nota → 200; `DELETE` → 409 con `MENSAJES_MI_ESPACIO.yaEmpezo`.
  - **(Review Focus 3) Sin fecha probable.** Una fila puesta por SQL con `fecha_parto` NULL: `GET /mi-espacio/licencias`, `/mi-espacio/resumen` y `/mi-espacio/eventos` → 200; `GET …/:id/nota` → 500 con `{ success: false, error: MENSAJES_NOTA.error }`.
- [ ] **Step 3:** `node --test tests/mi-espacio-resumen.test.js` → fallan los nuevos.
- [ ] **Step 4: implementar.** `textoDeLaCantidad` responde `textoDeLosDiasCorridos(diasEntre(desde, hasta) + 1)` en una maternidad, antes de contar días hábiles. `filaDeLicencia` suma `fecha_parto` solo en ese tipo (lo que no es una fecha, `null`). El controlador, lo de «El cálculo» de arriba, con su comentario de la ruta al día.
- [ ] **Step 5:** `node --test tests/mi-espacio-resumen.test.js tests/mi-espacio-reglas.test.js` → verde. Commit `feat(mi-espacio): la API guarda y devuelve la fecha probable de parto, y el cálculo dice la ventana` y push.
- [ ] **Step 6 (sesión principal, con CONTENEDOR LIBRE y la migración ya corrida):** de a uno, `node --test tests/mi-espacio-api.test.js` y `node --test tests/permisos.test.js` → verde.

### Task 6: la privacidad, camino por camino

**Modelo:** Opus.

Es el corazón de la entrega: cada camino de la sección 12.1 de la spec tiene su test, y cada test tiene una comprobación de que la licencia sí está en la respuesta (sus fechas), para que no pase en vacío.
No cambia ningún archivo de producción: si un test de acá falla, es un hallazgo; se para, se avisa a la sesión principal y el arreglo va con su test.

**Files:**
- Create: `tests/mi-espacio-maternidad-privacidad.test.js` (con base: `rpad_test_mi_espacio_maternidad_privacidad`), `tests/mi-espacio-fecha-parto.test.js` (puro)
- Modify: `tests/mi-espacio-api.test.js`, `tests/mi-espacio-eventos-api.test.js`, `tests/mi-espacio-eventos-reglas.test.js`, `tests/mi-espacio-avisos.test.js`, `tests/mi-espacio-eventos-diario-reglas.test.js`, `tests/mi-espacio-eventos-diario.test.js`

**El caso** (inventado; el armado, el de `tests/mi-espacio-api.test.js`: base propia, `crearUsuariosPrueba`, sus `PERSONAS`, `listoParaCargar` y `dia`):
la administradora `adminA` carga por la API una maternidad con «Mostrar» marcada, y mira `adminB`, otra persona de administración.
`DESDE = dia(-5)`, ya pasado: la licencia está en curso hoy, cualquiera sea el día en que corra el test; `HASTA = sumarDias(DESDE, 179)`.
`PARTO` es el primer domingo desde `dia(14)` cuyo `MM-DD` no está en `FERIADOS_FIJOS` (`services/notasDigitalesCalendario.js`; si cae en uno, el domingo siguiente): está dentro de la ventana, no es un día hábil, no es hoy ni mañana, ni el inicio, el fin o la vuelta; así ninguna respuesta lo trae por otro motivo.
La nota de la carga es `'Certificado entregado'`.

**Lo que no puede aparecer,** en una función `sinRastro(valor, donde)` que recibe un objeto (lo pasa por `JSON.stringify`) o un texto:
- `/maternidad/i`;
- `/\bparto\b/i`, como palabra entera: la clave `texto_reparto` la contiene y es de otra cosa;
- `fecha_parto`;
- `PARTO` (`'AAAA-MM-DD'`) y su `dd/mm`;
- `'Certificado'`.

Donde la spec pide recorrer los tipos, se suma `[...TIPOS_LICENCIA, ...Object.values(NOMBRES_TIPO)]`.

- [ ] **Step 1: `tests/mi-espacio-maternidad-privacidad.test.js`,** un `it` por camino (entre paréntesis, su número en la sección 12.1 de la spec; el 5, el 6 y el 11 van en los Steps 4, 5 y 2):
  1. **Configuración → Licencias (1).** Como `adminB`: `GET /usuarios/licencias`, `GET /usuarios/licencias?incluir_pasadas=1`, `GET /usuarios` y `GET /usuarios/:id` de `adminA`, con su historial → 200; en las cuatro, la licencia de `adminA` está con `desde === DESDE` y `hasta === HASTA`; `sinRastro` de cada cuerpo; ninguna fila de licencia tiene una clave `tipo`. En la base, la fila de `usuarios_licencias` de `adminA` es una sola, sus columnas no incluyen `tipo` ni `fecha_parto`, y `sinRastro` de la fila y del `detalle` de sus filas de `usuarios_auditoria`.
  2. **«Hoy no están» (2).** `GET /mi-espacio/ausentes` de `adminB`, con un rango que incluye hoy → un ausente de `adminA` con `desde === DESDE` y `hasta === HASTA`, `Object.keys` igual a `['nombre', 'desde', 'hasta', 'vuelve', 'texto', 'vuelve_texto']`; `sinRastro` y los tipos. `hoy_y_manana` del Resumen de `adminB`: las mismas seis claves en cada ausente de `ausentes_hoy` y `ausentes_manana`, `sinRastro` y los tipos sobre esas dos listas (qué día es hoy lo resuelve el molde de ese archivo).
  3. **La agenda (3).** `GET /mi-espacio/eventos` de `adminB`, con un rango que no incluye `PARTO` (de hoy a `dia(6)`): `licencias` es `[]`; `ausentes` trae a `adminA` con las seis claves de `itemDeAusencia` (`nombre`, `desde`, `hasta`, `texto`, `hasta_texto`, `dias`); `sinRastro` y los tipos sobre `ausentes`, `companeros_por_dia`, `licencias` y `frase_del_mes`. La de `adminA`: `licencias` tiene un ítem con `texto: 'Maternidad'`, y en toda su respuesta no están `PARTO`, su `dd/mm`, `fecha_parto` ni `/\bparto\b/i`.
  4. **Los eventos ajenos (4).** `adminA` crea, durante la licencia, un Personal (Público) y un Laboral con `adminB`: en la agenda de `adminB` están los dos, con las mismas claves que los de una persona sin licencia, y `sinRastro` de los dos.
  5. **El resumen público (7).** `GET /resumen-publico` sin sesión → 200 y `sinRastro` del cuerpo entero (un solo pedido: tiene límite).
  6. **Lo ajeno da 404 (9).** Como `adminB`, sobre el id de la maternidad: `PUT` con un cuerpo válido de maternidad, `DELETE`, `GET …/nota` y `GET …/word` → 404 con el mismo cuerpo que un id que no existe (`{ success: false, error: MENSAJES_MI_ESPACIO.noEncontrada }`), y la fila en la base no cambió (`desde`, `hasta`, `fecha_parto`, `activo`).
  7. **Correos → Estado, el dato de la quincena y el firmante (10).** Como `adminB`: `GET /notificaciones/notas-digitales/estado` y `GET /dato-quincena/correo` → 200 y `sinRastro`; donde la respuesta nombre a `adminA`, de su licencia hay solo fechas. `GET /mi-espacio/firmante` con `adminB` como firmante titular y `adminA` con su firma cargada (el armado del describe del firmante de `tests/mi-espacio-api.test.js`): `adminA` trae su licencia con `DESDE` y `HASTA`, y `sinRastro`.
  8. **El log de un 500 (8).** Con el disparador de `'un error inesperado al guardar: 500 con su mensaje, y en la consola solo la pila (ni el tipo ni la nota)'` y `controlador.cargarLicenciaMia` con el cuerpo de una maternidad: 500 con `{ success: false, error: 'Error al cargar la licencia' }`; `console.error` se llamó una vez, con el mensaje fijo y un texto que dice «Falla simulada». En ese texto no están `INSERT`, `'maternidad'` entre comillas simples (como lo arma mysql2), `PARTO` ni `'Certificado'`. No se busca la palabra suelta: la pila trae la ruta del worktree, que puede llamarse como la rama.
- [ ] **Step 2: `tests/mi-espacio-fecha-parto.test.js`,** puro, con el molde de `tests/calendario-unico.test.js` (lee los archivos como texto, desde la raíz del repo):
  - los `.js` de `services/`, `controllers/` y `middleware/` que contienen `fecha_parto` son exactamente (`deepEqual`, ordenados) `controllers/miEspacioController.js`, `services/miEspacioDatos.js`, `services/miEspacioNota.js`, `services/miEspacioReglas.js` y `services/miEspacioResumen.js`;
  - en `services/miEspacioDatos.js`, sin contar los comentarios, todas sus apariciones están entre `const COLUMNAS_LICENCIA_MIA` y el final de `aLicencia`;
  - `routes/index.js` no la nombra, y ningún archivo de `public/js/` salvo `mi-espacio.js` la nombra (en esta tarea, ninguno: `mi-espacio.js` la suma en la Task 7).
- [ ] **Step 3: los tests de palabras que ya están pasan a recorrer las listas** (`[...TIPOS_LICENCIA, ...Object.values(NOMBRES_TIPO)]`, más las palabras de las notas de cada caso), en lugar de enumerar `medica` y `vacaciones` a mano:
  - `tests/mi-espacio-api.test.js`: `'el tipo no sale: cada ausente trae solo el nombre, las fechas, la vuelta y sus textos (antiobjetivo)'`;
  - `tests/mi-espacio-eventos-api.test.js`: los dos de `'lo demás de la agenda'` que buscan `medica` y `vacaciones` en `ausentes` y en `companeros_por_dia` (las claves `usuario_id` y `vuelve` siguen en la lista);
  - `tests/mi-espacio-eventos-reglas.test.js`: el de `itemDeAusencia` con sus seis claves.
  - El del log de `tests/mi-espacio-api.test.js` no cambia: lo cubre el camino 8.
- [ ] **Step 4: el email de vencimiento** (`tests/mi-espacio-avisos.test.js`, con un hoy fijo y llamando al servicio, con el molde de `'de licencia ese día: con una de Configuración el 23/10, sale el 26/10; con una médica de Mi espacio, lo mismo'`). El ayudante `licenciaDeMiEspacio` suma `fecha_parto`.
  Una persona con algo por vencer y una maternidad de Mi espacio que empieza después del primer día del tramo: el día anterior a la licencia le sale el email, y su HTML pasa `sinRastro` (con la fecha probable de ese caso); un día de la licencia, `enviados` no la cuenta y su casilla no recibe nada.
  Los días se eligen entre los de la fixture del archivo; si el primer día no tiene nada para nombrar, se toma otro que sí.
- [ ] **Step 5: el aviso diario.**
  - `tests/mi-espacio-eventos-diario-reglas.test.js`: `mailDeLaPersona` de un jefe, con un Público de una persona de su gente → el asunto, el texto y el HTML pasan `sinRastro`; la función no recibe licencias.
  - `tests/mi-espacio-eventos-diario.test.js`, con el molde de `'no manda: sin nada, sin email válido, desactivado o de licencia oficial; y la cadena sigue'`: la dueña tiene la maternidad en Mi espacio y su licencia en `usuarios_licencias`, y un Público con aviso por mail; con el servicio y un hoy fijo, a ella no le sale y al jefe le llega el nombre corto y el texto corto, y el HTML de ese mail pasa `sinRastro`.
- [ ] **Step 6:** `node --test tests/mi-espacio-fecha-parto.test.js tests/mi-espacio-eventos-reglas.test.js tests/mi-espacio-eventos-diario-reglas.test.js` → verde. Commit `test(mi-espacio): la privacidad de la licencia por maternidad, camino por camino` y push.
- [ ] **Step 7 (sesión principal, con CONTENEDOR LIBRE):** de a uno, `node --test` de `tests/mi-espacio-maternidad-privacidad.test.js`, `tests/mi-espacio-api.test.js`, `tests/mi-espacio-eventos-api.test.js`, `tests/mi-espacio-avisos.test.js` y `tests/mi-espacio-eventos-diario.test.js` → verde.

### Task 7: la página — el campo, la ventana, el «Hasta» y la lista

**Modelo:** Opus.

**Files:**
- Modify: `public/js/mi-espacio.js`, `public/mi-espacio.html` (el campo y su estilo; el `?v=` ya está en `20261237`)
- Test: `tests/mi-espacio-frontend.test.js`, `tests/paginas.test.js`

**Interfaces:**
- Consumes: el cálculo con `ayuda_desde` y `vista.hasta`, la fila con `fecha_parto` (Task 5); la opción con `ayuda_hasta` (Task 3); `MENSAJES_MI_ESPACIO.maternidadEmpezada`.
- Produces (en `mi-espacio.js`):
  - `valoresDeLicencia` suma `fecha_parto` (la de la fila en una maternidad; si no, `''`);
  - `erroresDeLicencia`: en una maternidad, `fecha_parto` y `desde` tienen que ser fechas (`MENSAJES_FORMULARIOS.fecha`) y no mira «Hasta»;
  - `cuerpoDeLicencia`: en una maternidad, `{ tipo, fecha_parto, desde, mostrar, nota }`, sin `hasta`, y `autorizado_id` con las reglas de siempre;
  - `sePideElCalculo(valores, errores) → boolean`: en una maternidad, sin error de `tipo` ni de `fecha_parto` y con «Desde» vacío o bien escrito; en los demás tipos, lo de hoy (ningún error de tipo, fechas ni horas);
  - `notaDeLasLicencias(licencias) → string`: `NOTA_DE_LAS_LICENCIAS` y, si alguna fila del año es una maternidad, « La licencia por maternidad, en días corridos.»;
  - `CLASE_DEL_TIPO.maternidad = 'violeta'`, `MENSAJES_FORMULARIOS.maternidadEmpezada` y `FORMULARIOS.licencia.campos.fecha_parto = 'ml-parto'`.
- En el HTML, entre el `fieldset` de «Tipo» y `.me-fila-campos`: un `div.form-group.me-parto#ml-grupo-parto` oculto, con el rótulo «Fecha probable de parto», `<input type="date" class="form-input" id="ml-parto" aria-describedby="ml-parto-ayuda ml-parto-error">` (sin `min`, `max` ni `maxlength`), `#ml-parto-ayuda` («La del certificado médico.») y `#ml-parto-error`.

- [ ] **Step 1: tests que fallan** (`tests/mi-espacio-frontend.test.js`):
  - **Los tests congelados que cambian:** los dos que comparan la forma exacta de `valoresDeLicencia` (buscalos por `valoresDeLicencia(` con `deepEqual`; hoy cerca de los renglones 3445 y 12296) suman `fecha_parto: ''` (es la forma nueva, no un cambio de regla).
  - **Lo puro.** `valoresDeLicencia` de una fila de maternidad (con su `fecha_parto`) y de otra (`''`). `erroresDeLicencia`: sin fecha probable → `{ fecha_parto: 'Elegí una fecha válida.' }` y, sin «Desde», también `desde`; con las dos fechas, `{}` aunque «Hasta» esté vacío. `cuerpoDeLicencia`: `Object.keys` igual a `['tipo', 'fecha_parto', 'desde', 'mostrar', 'nota']`; con la firmante titular, también `autorizado_id`; en otro tipo, sin `fecha_parto` aunque el valor esté. `sePideElCalculo`: en una maternidad con la fecha probable y «Desde» vacío, `true`; sin fecha probable, `false`; en unas vacaciones con «Desde» vacío, `false`.
  - **El campo.** Con «Maternidad» elegida, `#ml-grupo-parto` a la vista, entre los tipos y las fechas; con otro tipo, oculto y `fecha_parto` no viaja. Un error del servidor con `campo: 'fecha_parto'` va a `#ml-parto-error`.
  - **Recién elegida.** Sin fecha probable no se pide nada; «Hasta» es de solo lectura, con la clase `me-auto`, descripto por `#ml-hasta-ayuda`, que dice la `ayuda_hasta` de la opción.
  - **Con la fecha probable.** 300 ms después del cambio sale un `POST /mi-espacio/licencias/calculo` con `{ tipo: 'maternidad', fecha_parto, desde: '', … }`, y `ayuda_desde` queda en `#ml-fechas-ayuda`, escapada (un texto con `<b>` no arma marcado); nada se anuncia en `#me-anuncio`.
  - **Con el inicio.** `vista.hasta` queda en `#ml-hasta` y `texto_dias` en el recuadro, en negrita y con su punto; cada aviso, en ámbar. Sin vista, o si el cálculo no llegó, «Hasta» queda vacío. Al cambiar la fecha probable o «Desde», «Hasta» se vacía hasta la respuesta; al salir de «Maternidad», también.
  - **Un inicio fuera de la ventana.** El error del servidor va debajo de «Desde», sin llevarse el foco, y la ventana sigue a la vista.
  - **(Review Focus 5)** La ventana sigue después de otro repintado de los campos (un cambio de «Mostrar» o de la nota); al pasar a otro tipo, `#ml-fechas-ayuda` deja de decirla; una respuesta del cálculo que llega después de cambiar de tipo, o después de un pedido más nuevo, no escribe la ventana ni el «Hasta».
  - **«Guardar».** Con «Desde» vacío lo marca con `MENSAJES_FORMULARIOS.fecha` y no guarda; con todo bien, el `POST` va sin `hasta`.
  - **Al corregir.** El campo abre con la `fecha_parto` de la fila; la `ayuda_hasta` se busca en `pagina.resumen.tipos`, porque la opción propia de `opcionesDeLicencia` no la trae; con `solo_hasta` en la fila, `ayudaDeLasFechasDe` dice `maternidadEmpezada` y gana sobre la ventana; con `fechas_fijas`, `fechasFijas`. Una fila con `fecha_parto: null` abre con el campo vacío (Review Focus 3).
  - **La firmante titular.** «Autorizo a presentar las Notas Digitales a:» aparece con el paso, como en las vacaciones; «Mostrar a mis compañeros», a administración.
  - **La lista.** `'la insignia de los días restituidos es azul…'`: el mapa entero suma `maternidad: 'violeta'`. La fila y el segundo paso llevan la insignia violeta con «Maternidad». El pie: sin ninguna maternidad en el año, el de hoy; con una, también con otro filtro elegido, suma «La licencia por maternidad, en días corridos.».
  - **Las paridades.** `'cada mensaje copiado de MENSAJES_MI_ESPACIO es el del servidor, y las constantes también'` ata sola `maternidadEmpezada`. En `'esDeDiaEntero: las de horas, solo con la jornada entera; …'`, la lista fija que se compara con el servidor suma `'maternidad'`.
  - `tests/paginas.test.js`: los controles de siempre (sin `ad-`, sin nada de afuera, `<script>` a secas) siguen verdes; el comentario de `VERSION_MI_ESPACIO` nombra esta entrega.
- [ ] **Step 2:** `node --test tests/mi-espacio-frontend.test.js tests/paginas.test.js` → fallan los nuevos.
- [ ] **Step 3: implementar.**
  - La ventana se guarda en el estado del formulario (`formulario.ayudaDeMaternidad`) y la escribe `pintarCamposDelTipo`, con este orden: la ayuda de una creada que ya empezó o terminó, la de la maternidad, la de los días restituidos. `pintarCalculo` la actualiza con `ayuda_desde`, después de descartar una respuesta vieja.
  - El «Hasta» que pone Mi espacio (de solo lectura, `me-auto`, su `aria-describedby`, `vista.hasta`, vaciarse al cambiar) pasa a valer para los días restituidos y para la maternidad, por una sola función que dice si el tipo es de esos.
  - `pedirCalculo` decide con `sePideElCalculo`. Los cambios de `#ml-parto` (`input` y `change`) vacían «Hasta» y llaman a `programarCalculo`.
  - `valoresDelFormulario` lee `#ml-parto` solo en una maternidad; `abrirLicencia` lo llena.
  - El estilo `.me-parto` (media columna; entera en pantallas angostas), en el `<style>`, con tokens `--sg-*`.
- [ ] **Step 4:** los dos archivos → verde. Commit `feat(mi-espacio): la fecha probable de parto, la ventana y el «Hasta» en «Cargar licencia»` y push.

### Task 8: los documentos

**Modelo:** Sonnet.

**Files:**
- Create: `docs/temas/mi-espacio-maternidad.md`
- Modify: `CLAUDE.md`, `docs/temas/mi-espacio.md`, `docs/temas/mi-espacio-paso-y-avisos.md`, `docs/temas/mi-espacio-nota-word.md`, `docs/temas/base-de-datos.md`, `docs/temas/despliegue.md`
- Modify (sesión principal, Step 4): `.claude/rules/mi-espacio.md`, `.claude/rules/migraciones.md`
- Test: `tests/documentos.test.js`

Se escribe lo vigente, un renglón por oración, sin «pasó a» ni «desde la entrega», sin listas de lo que cubre cada test y sin ningún nombre real.
`docs/temas/configuracion.md` y `docs/temas/frontend.md` no cambian.

- [ ] **Step 1: el documento nuevo y el mapa,** en el mismo commit (`tests/documentos.test.js` pide que cada documento esté en «El mapa»).
  - `docs/temas/mi-espacio-maternidad.md`: la regla (la ventana, el «Hasta», los controles en su orden, la corrección, el tipo fijo, las listas), la API (cómo viaja `fecha_parto`, `ayuda_desde`, el cálculo solo con la fecha probable), la página (el campo, la ventana, el enlace de las extraordinarias y por qué las marca el servidor), la nota, quién ve qué, los límites sabidos de la sección 15 de la spec y la sección Archivos. Las decisiones que alguien podría «arreglar» de buena fe van con su motivo: «ya empezó» antes que la ventana, el «Hasta» que puede pasar del rango, la vuelta atrás a `medica_extraordinaria`.
  - `CLAUDE.md`: en «El mapa», la fila «Mi espacio: licencia por maternidad, las extraordinarias de «Cargar licencia»» → `mi-espacio-maternidad.md`. Nada más.
- [ ] **Step 2: lo que deja de ser cierto,** reemplazando oraciones y apuntando al documento nuevo:
  - `mi-espacio.md` (57,8 KB de 60: no puede crecer más de 3 KB): los tipos de cada modalidad y las opciones de «Cargar licencia»;
  - `mi-espacio-paso-y-avisos.md`: la maternidad entre las ausencias de día entero;
  - `mi-espacio-nota-word.md`: el cuerpo, y que es el único que dice el «Desde» y días corridos;
  - `base-de-datos.md` (le quedan unos 4 KB): la columna y el valor del enum, en pocos renglones, con el puntero;
  - `despliegue.md`: la fila 45 (`migracion-mi-espacio-maternidad.sql`, su rollback y lo que se pierde: la fecha probable, y la nota de esas filas pasa a decir «licencia médica extraordinaria»), y los dos avisos de la sección 11.3 de la spec (después de esta migración no se vuelve a correr `migracion-mi-espacio-restituciones.sql`; `rollback-mi-espacio-restituciones.sql` no se corre con la maternidad puesta: antes va `rollback-mi-espacio-maternidad.sql`).
- [ ] **Step 3:** `node --test tests/documentos.test.js` → verde (60 KB por documento, 30 KB `CLAUDE.md`, 600 caracteres por renglón). Commit `docs(mi-espacio): la licencia por maternidad` y push.
- [ ] **Step 4 (sesión principal; ruta protegida, las dos escrituras juntas):**
  - `.claude/rules/mi-espacio.md`: la fila «La licencia por maternidad, las extraordinarias de «Cargar licencia»» → `mi-espacio-maternidad.md`, y `NOMBRES_TIPO` y `CLASE_DEL_TIPO` en el renglón de lo que lleva un tipo de licencia nuevo;
  - `.claude/rules/migraciones.md`: un renglón, «Después de `migracion-mi-espacio-maternidad.sql` no se vuelve a correr `migracion-mi-espacio-restituciones.sql`, y `rollback-mi-espacio-restituciones.sql` va después de `rollback-mi-espacio-maternidad.sql`: fijan el tipo sin `maternidad`.».
  - `node --test tests/documentos.test.js` → verde (4 KB por regla). Commit `docs(reglas): la licencia por maternidad en las reglas por ruta` y push.

### Cierre (sesión principal)

- [ ] **La suite completa,** con CONTENEDOR LIBRE y la migración corrida en la base local: `npm test` → el resultado de antes de empezar más los tests nuevos, sin ninguno salteado.
- [ ] **Revisión final de la rama con Fable 5.2, esfuerzo alto,** sobre el diff contra `9c27150`, con el Review Focus y la sección 12.1 de la spec; cada hallazgo real, arreglado con su test.
- [ ] **La prueba de punta a punta,** fuera del repo: en una copia temporal de la base (`rpad_sim_licencia_maternidad_*`, con la migración corrida y borrada al terminar), sin envíos reales, con el caso que está en una nota privada fuera del repositorio. Nada de esa prueba va al repo ni a este plan.
- [ ] **Merge en main con squash y push.**
- [ ] **El kit** `~/rpad-kits/RPAD-deploy-mi-espacio-licencia-maternidad/`, contra main `9c27150` (el usuario confirma el commit desplegado antes de armarlo):
  - `sql/` con la migración; `archivos-mi-espacio-licencia-maternidad/` y su zip, **sin carpeta raíz**, con lo que da `git diff --name-only 9c27150..main` sin `tests/`, `docs/`, `database/`, `CLAUDE.md`, `README.md`, `.claude/` ni `.gitignore` (se esperan ocho: `services/miEspacioReglas.js`, `miEspacioResumen.js`, `miEspacioDatos.js`, `miEspacioNota.js`, `miEspacioEventosReglas.js`, `controllers/miEspacioController.js`, `public/js/mi-espacio.js` y `public/mi-espacio.html`); `vuelta-atras/` con los archivos anteriores, su zip y el rollback; `VERIFICACION.txt` con el sha256 de cada archivo contra `git show`.
  - `PASOS.txt`: paso 0, comprobar por GET que producción sirve `mi-espacio.js?v=20261236` (si no, parar); el respaldo; **la migración en phpMyAdmin antes del código,** con sus dos verificaciones; los archivos; Restart; mirar sin guardar nada, tampoco una maternidad de prueba; al día siguiente, Correos → Estado. Sin Tarea Cron nueva ni «Run NPM Install».
  - La ventana: fuera de 8:05–14:00 y de los minutos :00 y :30; no los viernes a las 10:00 ni a las 11:30, ni los lunes a la mañana.
  - Si algo sale mal: primero los archivos anteriores y Restart (el código anterior anda con la migración puesta); después, y solo si ya se cargó alguna maternidad (la consulta que cuenta, de la cabecera), el rollback.

## Cobertura de la spec

| Spec | Tarea |
|---|---|
| 5.1 a 5.4, 5.6 y 5.7: la ventana, el «Hasta», la validación, la corrección, el tipo fijo, los días corridos, lo que avisa | 3 |
| 5.5: las listas | 1 (`TIPOS_LICENCIA`, `NOMBRES_TIPO`, día entero), 3 (modalidad, extraordinarias), 4 (persona a cargo) |
| 6: los textos | 3 (reglas), 1 (nota, frase, archivo), 7 (HTML y pie de la lista) |
| 7: la API | 5; 7.5, en la 6 |
| 8.3: el enlace | 2 (página) y 3 (servidor) |
| 8.1, 8.2, 8.4 y 8.5 | 7; la versión, en la 2 |
| 9: la nota | 1; por la API, en la 5 |
| 10 y 12.1: quién ve qué | 6 |
| 11: la base y el despliegue | 1, 8 y el Cierre |
| 12.2 a 12.6 | 3 y 4; 5; 1 y 5; 2 y 7; 1 |
| 13: los documentos | 8 |

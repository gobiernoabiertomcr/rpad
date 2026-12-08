# La agenda en el resumen público: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `GET /api/resumen-publico` suma el bloque `agenda`: dos meses de lunes a viernes con los feriados, los eventos Laboral de Mi espacio y las fechas del dato de la quincena.

**Architecture:** Las reglas puras de `services/resumenPublicoReglas.js` arman el bloque con lo que ya leyó `services/resumenPublicoDatos.js`; el controlador solo pasa `hoy` y `ahora`. No se copia ninguna regla: los feriados salen de `itemsDeFeriados`, el dato de la quincena de `datoQuincenaEnMiEspacio`, y las semanas quedan atadas a `semanasDelMes` de la página por un test de paridad.

**Tech Stack:** Node.js 22, Express, MariaDB (mysql2/promise), `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-08-resumen-publico-agenda-design.md`

## Global Constraints

- No se corre ningún test sin el turno de contenedor de la sesión coordinadora: una sola suite por contenedor.
- Nunca `docker compose` desde un worktree; nunca `down -v`.
- El worktree no trae `.env` ni `node_modules`: se copia el `.env` del repo principal (con `RPAD_TESTS_DB_LOCAL=1`) y se enlaza `node_modules`. Nunca `git add -A`: los commits nombran sus archivos.
- Nunca se llama a `/api/cron/*` ni a `/api/notificaciones/ejecutar`.
- Repositorio público: en tests, docs y ejemplos, ningún nombre real ni dato de producción. Todo inventado.
- `version` sigue en `1`. Ningún campo que ya existía cambia de nombre, de tipo ni de valor.
- El cuerpo no lleva la hora del pedido.
- Sin migración, sin pantalla, sin cambios en `public/`.
- Un Laboral es `activo = 1 AND compartido = 1 AND publico = 0`, con `para_todos` en 0 o en 1 (spec, sección 3). No se recorta a «Todos» ni se saca el título.
- De un evento salen solo `clave`, `fecha`, `desde`, `hasta`, `horario` y `titulo`. La consulta no trae el detalle ni se une con `usuarios`.
- `TOPE_DE_EVENTOS = 60`.
- Un renglón por oración en los documentos; se escribe lo vigente, sin historia.
- Suite completa antes de empezar y después de terminar; la revisión final de la rama, con Fable 5.2 y esfuerzo alto.

## Review Focus

1. Un Laboral cuyo creador ya no existe (`creado_por` en NULL) o está inactivo: tiene que salir igual. Test en la Tarea 3.
2. Un Laboral en un día de un mes vecino que la grilla muestra (el lunes 30/11 en la de diciembre): sale; uno del lunes siguiente a `hasta`: no sale. Test en la Tarea 2.
3. Una fecha del dato de la quincena posterior a `hasta` (la función devuelve hasta 5): no sale. Una «Salió…» con una hora como «08:06»: sale con esa hora. Test en la Tarea 2.
4. Un título con comillas, un emoji y 150 caracteres: sale idéntico, y la marca es la misma en dos pedidos. Test en la Tarea 3.
5. Un feriado de sábado dentro del rango: no sale; dos feriados con nombres distintos el mismo día hábil: salen los dos. Test en la Tarea 2.

---

### Task 1: Los meses y el rango

**Files:**
- Modify: `services/resumenPublicoReglas.js`
- Test: `tests/resumen-publico-reglas.test.js`

**Interfaces:**
- Produces: `mesesDeLaAgenda(hoy: 'AAAA-MM-DD') → { desde, hasta, meses: [{ mes, titulo, primer_lunes, semanas }, { … }] }`.
  `desde` es el `primer_lunes` del primer mes; `hasta`, el viernes de la última fila del segundo.

- [ ] **Step 1: Escribir los tests que fallan**, en un `describe('mesesDeLaAgenda (spec, 5.1)')`:

```js
it('marzo de 2031 empieza un sábado: su primera fila es la del lunes 3', () => {
  assert.deepEqual(mesesDeLaAgenda('2031-03-09'), {
    desde: '2031-03-03', hasta: '2031-05-02',
    meses: [
      { mes: '2031-03', titulo: 'Marzo 2031', primer_lunes: '2031-03-03', semanas: 5 },
      { mes: '2031-04', titulo: 'Abril 2031', primer_lunes: '2031-03-31', semanas: 5 }
    ]
  });
});
it('el 31/12 da diciembre y enero', () => {
  assert.deepEqual(mesesDeLaAgenda('2026-12-31').meses.map((m) => m.mes), ['2026-12', '2027-01']);
});
it('febrero de 2027 tiene cuatro filas', () => {
  assert.equal(mesesDeLaAgenda('2027-02-10').meses[0].semanas, 4);
});
```

  Y el de paridad: para cada mes de 2026 a 2028, `primer_lunes` y `semanas` del primer mes de `mesesDeLaAgenda('<mes>-15')` son la fecha del primer día de la primera fila y la cantidad de filas de `semanasDelMes('<mes>')` de `public/js/mi-espacio.js`, cargado en un `vm` como lo hace `tests/mi-espacio-frontend.test.js` (`cargar`).

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `node --test tests/resumen-publico-reglas.test.js`
Expected: FAIL, `mesesDeLaAgenda` no existe.

- [ ] **Step 3: Implementar `mesesDeLaAgenda` en `services/resumenPublicoReglas.js`**

La regla: de lunes a viernes, sin las semanas cuyos lunes a viernes son todos de otro mes.
`titulo` es `nombreDelMes(mes)` (`services/miEspacioReglas.js`) con mayúscula inicial, un espacio y el año.
Las fechas, con `sumarDias` y `diaDeLaSemana`, sin `Date` local.

- [ ] **Step 4: Correrlos y ver que pasan**

Run: `node --test tests/resumen-publico-reglas.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add services/resumenPublicoReglas.js tests/resumen-publico-reglas.test.js
git commit -m "feat(resumen-publico): los dos meses de la agenda, de lunes a viernes, con las semanas de Mi espacio"
```

### Task 2: El bloque `agenda`

**Files:**
- Modify: `services/resumenPublicoReglas.js`
- Test: `tests/resumen-publico-reglas.test.js`

**Interfaces:**
- Consumes: `mesesDeLaAgenda(hoy)`.
- Produces:
  - `TOPE_DE_EVENTOS = 60`.
  - `agendaDelResumen({ hoy, feriados, eventos, datoQuincena }) → { desde, hasta, meses, feriados, eventos, eventos_completos, dato_quincena }`.
    `feriados`: las filas de `filasDeFeriados` o `null`.
    `eventos`: `[{ id, fecha, desde, hasta, titulo }]`, con `hasta` en `null` o 'HH:MM'.
    `datoQuincena`: la lista de `datoQuincenaEnMiEspacio` (`[{ fecha, hora, nombre, detalle, … }]`) o `null`.
  - `resumenPublico({ hoy, datasets, feriados, altas, cargas, eventos, datoQuincena })`: suma `agenda` al final de los datos, antes de calcular la marca.

- [ ] **Step 1: Escribir los tests que fallan**, en un `describe('agendaDelResumen (spec, 5.2 a 5.4)')`, con `HOY = '2026-12-06'` (la grilla va del 30/11/2026 al 29/01/2027):

  - Un evento da `{ clave: 'evento-12', fecha, desde: '10:00', hasta: '11:30', horario: '10:00 a 11:30', titulo }`; sin `hasta`, `hasta: null` y `horario: '10:00'`.
  - Orden por fecha, `desde` e id, con ids que no siguen el orden de las fechas.
  - Sale el del lunes 30/11/2026; no salen el del sábado 05/12/2026 ni el del lunes 01/02/2027.
  - Con 61 eventos: 60 en la lista, los primeros del orden, y `eventos_completos: false`; con 60, `true`.
  - Feriados: con una fila de sábado y dos filas de nombres distintos el mismo miércoles, salen las dos del miércoles como `{ fecha, nombre }` y ninguna del sábado; `assert.deepEqual` contra `itemsDeFeriados(filas, desde, hasta)` filtrado a lunes a viernes y sin `texto`.
  - Con `feriados: null`: `agenda.feriados === null` y los eventos salen igual.
  - Dato de la quincena: de `[{ fecha: '2026-12-21', hora: '08:06', nombre: 'Salió el dato de la quincena', detalle: 'Edición del lunes 21/12.', texto: 'Dato de la quincena', titulo: '…' }, { fecha: '2027-02-01', … }]` sale solo la primera, como `{ fecha, hora: '08:06', texto: 'Salió el dato de la quincena', detalle }`.
  - Con `datoQuincena: null`, `dato_quincena === null`; con `[]`, `[]`.
  - `resumenPublico`: `Object.keys(data)` termina en `'agenda'`; sin `agenda`, los demás campos son `deepEqual` a los de antes; la marca cambia al cambiar el título de un evento y no entre dos llamadas iguales.
  - Lo que no es una lista en `eventos` cuenta como ninguno.

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `node --test tests/resumen-publico-reglas.test.js`
Expected: FAIL, `agendaDelResumen` no existe.

- [ ] **Step 3: Implementar `TOPE_DE_EVENTOS`, `agendaDelResumen` y el cambio de `resumenPublico`**

Los feriados, con `itemsDeFeriados` de `services/miEspacioEventosReglas.js`.
`horario`: si `miEspacioEventosReglas.js` ya exporta una función que arme exactamente «10:00» y «10:00 a 11:30», se llama; si no, se escribe acá.
`agendaDelResumen` no llama a `datoQuincenaEnMiEspacio`: recibe la lista hecha.

- [ ] **Step 4: Correrlos y ver que pasan**

Run: `node --test tests/resumen-publico-reglas.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add services/resumenPublicoReglas.js tests/resumen-publico-reglas.test.js
git commit -m "feat(resumen-publico): el bloque agenda con los feriados, los eventos Laboral y el dato de la quincena"
```

### Task 3: Las lecturas y la ruta

**Files:**
- Modify: `services/resumenPublicoDatos.js`
- Modify: `controllers/resumenPublicoController.js`
- Test: `tests/resumen-publico-api.test.js`

**Interfaces:**
- Consumes: `mesesDeLaAgenda`, `TOPE_DE_EVENTOS`, `resumenPublico` (Tareas 1 y 2); `datoQuincenaEnMiEspacio`, `leerConfig`, `ultimaRegularConSuCorreo`, `calendarioCon`.
- Produces: `leerLoDelResumen({ hoy, ahora }, conexion = pool) → { datasets, feriados, altas, cargas, eventos, datoQuincena }`.
  `ahora` es 'AAAA-MM-DD HH:MM:SS' de `ahoraArgentina()`.

- [ ] **Step 1: Escribir los tests que fallan** en `tests/resumen-publico-api.test.js`

  En el `before`, con `query`, sobre la base propia del test: dos usuarios inventados y eventos en `mi_espacio_eventos` con fechas relativas a `HOY`, dentro de la grilla de `mesesDeLaAgenda(HOY)` y en días de lunes a viernes:

  - un Laboral «Todos» (`compartido 1, para_todos 1`), con `detalle` «Detalle reservado del resumen»;
  - un Laboral con una persona elegida (`compartido 1, para_todos 0`, y su fila en `mi_espacio_evento_personas`);
  - un Laboral con `creado_por` en NULL;
  - un Laboral con el título `Reunión "de prueba" 📅 ` seguido de letras hasta los 150 caracteres;
  - un Privado, un Público para todos (`publico 1, publico_todos 1`, con `texto_publico`), un Público con personas, un Laboral con `activo 0` y un Laboral en sábado.

  Los tests:

  - `agenda.eventos` trae las claves de los cuatro Laboral activos de lunes a viernes, y ninguna otra.
  - El cuerpo entero, como texto, no contiene «Detalle reservado del resumen», el título del Privado, el título ni el `texto_publico` de los Públicos, ni el `nombre_completo`, el `username` ni el `email` de los dos usuarios.
  - El título de 150 caracteres sale idéntico, y la marca es la misma en dos pedidos seguidos.
  - `agenda.meses`, `desde` y `hasta` son los de `mesesDeLaAgenda(HOY)`.
  - Después de `UPDATE mi_espacio_eventos SET titulo = …` la marca cambia.
  - El dato de la quincena: con `dato_quincena_correo_config.envio_activo` en 1 y sin ninguna edición regular, `agenda.dato_quincena` es `deepEqual` a lo que da `datoQuincenaEnMiEspacio` con las mismas filas de feriados, recortado al rango y con los cuatro campos; con `envio_activo` en 0, `[]`.
  - Con `RENAME TABLE dato_quincena_correo_config`: 200 y `agenda.dato_quincena === null` (y se renombra de vuelta en un `finally`).
  - En el test que ya renombra la tabla de feriados: además, `agenda.feriados === null`, `agenda.dato_quincena === null` y `agenda.eventos` con sus cuatro claves.
  - Con `RENAME TABLE mi_espacio_eventos`: 500 con «Error al obtener el resumen», sin el texto del error de la base.
  - El test «pesa menos de 4 KB» pasa a dos: con `UPDATE mi_espacio_eventos SET activo = 0` (y vuelta atrás), menos de 4096; con 60 Laboral de títulos de 150 caracteres con tildes, menos de 32768.

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `node --test tests/resumen-publico-api.test.js`
Expected: FAIL, `agenda` es `undefined`.

- [ ] **Step 3: Implementar las lecturas en `services/resumenPublicoDatos.js`**

  - `leerLoDelResumen({ hoy, ahora }, conexion = pool)`.
  - La consulta de los eventos, con el rango de `mesesDeLaAgenda(hoy)`:

```sql
SELECT e.id, DATE_FORMAT(e.fecha, '%Y-%m-%d') AS fecha,
       TIME_FORMAT(e.desde, '%H:%i') AS desde, TIME_FORMAT(e.hasta, '%H:%i') AS hasta, e.titulo
  FROM mi_espacio_eventos e
 WHERE e.activo = 1 AND e.compartido = 1 AND e.publico = 0
   AND e.fecha BETWEEN ? AND ? AND WEEKDAY(e.fecha) < 5
 ORDER BY e.fecha, e.desde, e.id
 LIMIT 61
```

  El `LIMIT` es `TOPE_DE_EVENTOS + 1`: la fila de más es la que hace `eventos_completos` falso.
  Si esta lectura falla, tira (500).
  - El dato de la quincena, aislado en una función propia: si las filas de feriados no son una lista, devuelve `null` **sin llamar** a `datoQuincenaEnMiEspacio`; si no, lee `leerConfig(conexion)` y `ultimaRegularConSuCorreo(conexion)` y devuelve `datoQuincenaEnMiEspacio({ envioActivo, ultima, ahora, calendario: calendarioCon(filas), filasDeFeriados: filas })`; ante cualquier error, `console.error` con un texto fijo y `null`.

- [ ] **Step 4: Pasar `hoy` y `ahora` desde `controllers/resumenPublicoController.js`**

`ahora` es `ahoraArgentina()` y `hoy`, sus primeros 10 caracteres: un solo instante para los dos.
El comentario de cabecera del controlador y los de los dos servicios dejan de decir «nada de personas» y dicen lo de la sección 3 de la spec.

- [ ] **Step 5: Correr los tests de la ruta y los que la rodean**

Run: `node --test tests/resumen-publico-api.test.js tests/resumen-publico-reglas.test.js tests/permisos.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add services/resumenPublicoDatos.js controllers/resumenPublicoController.js tests/resumen-publico-api.test.js
git commit -m "feat(resumen-publico): GET /api/resumen-publico devuelve la agenda"
```

### Task 4: Los documentos y el cierre

**Files:**
- Modify: `docs/temas/resumen-publico.md`
- Modify: `docs/temas/mi-espacio-agenda.md`
- Modify: `docs/temas/dato-quincena-correo.md`
- Modify: `CLAUDE.md`
- Modify: `.claude/rules/resumen-publico.md` (ruta protegida: la escritura pide permiso al usuario)

- [ ] **Step 1: `docs/temas/resumen-publico.md`**

  - La pantalla es de 480 × 320.
  - «Qué es y qué no»: el renglón de las personas pasa a decir que no lee áreas, contactos ni usuarios, y que el título de un Laboral sale entero, con la decisión del usuario del 08/12/2026 y su motivo (spec, sección 3).
  - `data` termina en `agenda`; una sección «La agenda» con los meses, los feriados, los eventos, el tope, el dato de la quincena, los dos `null` y por qué sin la tabla de feriados no se llama a `datoQuincenaEnMiEspacio`.
  - «Errores y límite»: la lectura de los eventos da 500; la del dato de la quincena, no.
  - «Archivos»: las funciones nuevas.

- [ ] **Step 2: Un renglón en cada uno de los otros dos temas**

`mi-espacio-agenda.md`, en «Quién ve y quién cambia»: el título, el día y la hora de un Laboral salen también por `GET /api/resumen-publico`, sin sesión, por decisión del usuario; el detalle y las personas, no.
`dato-quincena-correo.md`, en «En la agenda de Mi espacio»: las mismas fechas salen por el resumen público, y ahí la tabla de feriados caída se corta antes de llamar a la función.

- [ ] **Step 3: `CLAUDE.md` y la regla**

La fila del mapa del resumen público suma «y la agenda».
En `.claude/rules/resumen-publico.md`, el renglón «Es pública: nada de áreas, de contactos ni de personas…» pasa a: no lee áreas, contactos ni usuarios; de Mi espacio, solo los eventos Laboral, con su título entero y nunca su detalle, quién lo creó ni con quién.

- [ ] **Step 4: Los topes de los documentos**

Run: `node --test tests/documentos.test.js`
Expected: PASS. Si un tope molesta, se parte el documento, no se sube el tope.

- [ ] **Step 5: Commit**

```bash
git add docs/temas/resumen-publico.md docs/temas/mi-espacio-agenda.md docs/temas/dato-quincena-correo.md CLAUDE.md .claude/rules/resumen-publico.md
git commit -m "docs(resumen-publico): la agenda y la decisión de que un Laboral es público"
```

- [ ] **Step 6: La suite completa**

Run: `npm test`
Expected: 0 fallas, con más tests que en la corrida de antes de empezar.

- [ ] **Step 7: El cierre del proceso**

La revisión de la rama con Fable 5.2 y esfuerzo alto, sus arreglos, el squash a `main` con push, y el kit `RPAD-deploy-resumen-publico-agenda` contra `855609a`: `services/resumenPublicoReglas.js`, `services/resumenPublicoDatos.js` y `controllers/resumenPublicoController.js`, sin SQL, con su `PASOS.txt`, su vuelta atrás y `control-kit.py`.

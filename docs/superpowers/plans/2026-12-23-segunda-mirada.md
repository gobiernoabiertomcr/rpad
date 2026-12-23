# Segunda mirada: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que un segundo agente mande solo, cada lunes de edición, propuestas de notas y de datasets nuevos, y que se lean al lado de las de Datito sin cambiar nada de lo que hoy hace Datito.

**Architecture:** una ruta propia con su clave valida un JSON chico y lo guarda en una tabla propia, unida a la edición solo por la fecha. Las reglas son puras (`segundaMiradaReglas.js`) y las consultas van aparte (`segundaMiradaDatos.js`). La página pide lo de Segunda mirada con un segundo pedido y lo dibuja al lado; el correo suma un renglón y Correos → Estado, dos alertas. Cada lectura de Segunda mirada que falla se queda en ella: lo de Datito sigue igual.

**Tech Stack:** Node 22 (ES Modules), Express 4, MariaDB 10.6 con mysql2/promise, vanilla JS, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-23-segunda-mirada-design.md` (leerla entera antes de empezar). Fuera del repo, en `~/rpad-notas/dato-quincena-segunda-fuente/`: la maqueta aprobada (`maqueta/web/`, la opción A; lo que cambia está en `maqueta-fuente.js`), el escaneo del código (`escaneo/`) y la corrida de prueba (`corrida-1/`).

## Antes de empezar

El código no empieza hasta tener las tres cosas:

1. el piloto en la nube corrido y aprobado por el usuario (spec, Etapa 0);
2. el TURNO DE CÓDIGO de la coordinadora;
3. `origin/main` traído a la rama con `git fetch origin && git merge origin/main`.

Si del piloto sale un cambio del contrato, primero se corrigen la spec y este plan.

## Global Constraints

- Leer antes de tocar: `CLAUDE.md`, `docs/temas/dato-quincena.md`, `dato-quincena-contrato.md`, `dato-quincena-correo.md`, `dato-quincena-principal-equipo.md`, `base-de-datos.md`, `frontend.md`.
- **Nada de Datito cambia**: ni su contrato, ni sus mensajes, ni las respuestas de sus rutas. `tests/fixtures/dato-quincena-respuestas.json`, `tests/fixtures/dato-quincena-antes-de-v1-4.json` y `tests/dato-quincena-resguardo.test.js` no se tocan: si uno falla, está mal el código nuevo.
- Los tests de Datito que ya existen tampoco se tocan, salvo los que este plan nombra.
- Repositorio público: ningún nombre real, email ni dato de producción en código, tests, documentos o commits. Las propuestas de la corrida de prueba no se copian al repo. La clave, nunca en el repo, en la consola ni en el chat.
- El servidor arma los textos y la página los imprime con `esc` (un número, con `String`). «Datito» sale de `NOMBRE_DEL_BOT` y «Segunda mirada», de `NOMBRE_DE_LA_SEGUNDA`: ninguno se escribe a mano en un texto.
- Horas con `ahoraArgentina()` y `hoyArgentina()`; `recibida_at` se lee con `UNIX_TIMESTAMP` y se muestra con `horaArgentina`. Un solo calendario por pedido, el de `leerCalendario()`; la caída es `calendario.error !== null`.
- SQL con `?`. Las reglas puras no usan pool ni `Date` local.
- Un pedazo de `metadata` se pide como texto, `CAST(JSON_EXTRACT(…) AS CHAR)`, y se lee con `JSON.parse`: sin el `CAST`, mysql2 lo da como objeto en la base local y puede darlo como texto en otra versión de MariaDB. Sobre un JSON roto o de otra forma, da NULL y no un error (probado en la base local).
- Los tests de la API vacían `segunda_mirada_entregas` antes de cada caso. El POST acepta una sola fecha por día: toda entrega de otra fecha se carga por SQL, con fechas fijas (`cargarEntrega(fecha, cambios)`, en los fixtures).
- Un 500 dice un mensaje fijo; en la consola, solo `code` y `message`. Lo recibido no va nunca a la consola.
- Lenguaje neutro: nunca «no mandó», «demora» ni «atraso».
- Ninguna clase ni id empieza con `ad-`. Foco visible, 4,5:1 y el color nunca es lo único que distingue.
- `dato-quincena.js?v=20261239` pasa a `20261240`, con `VERSION_DATO_QUINCENA` de `tests/paginas.test.js`, una sola vez (Task 8).
- Entorno: `export PATH=/opt/homebrew/opt/node@22/bin:$PATH`. Nunca `docker compose` desde el worktree.
- **Turno del contenedor.** Los tests puros se corren cuando sea: `segunda-mirada-reglas`, `segunda-mirada-frontend`, `dato-quincena-reglas`, `dato-quincena-frontend`, `dato-quincena-resguardo`, `paginas` y `documentos`. Los que usan la base (`schema`, `permisos`, `segunda-mirada-api`, `segunda-mirada-correo`, `dato-quincena-api`, `dato-quincena-correo`) van solo con «CONTENEDOR LIBRE», y antes la coordinadora corre la migración 47 en la base local. La suite completa, antes de la Task 1 y en la Task 10.
- Cada tarea termina con commit por ruta y push de la rama.

## Review Focus

Lo que la spec no nombra y es más probable que moleste a alguien:

1. **Segunda mirada no falla: se cuelga.** La edición de Datito se dibuja igual, a más tardar 5 segundos después de llegar, con el renglón de que no se pudo leer. Task 8.
2. **La nube reintenta y llegan dos POST iguales a la vez.** Uno da 201 y el otro 200, con el mismo `id` y una sola fila. Task 3.
3. **La dirección del dataset escrita de otra forma** (barra al final, `?`, `/resource/…`, mayúsculas). La coincidencia con Datito se encuentra igual. Task 4.
4. **Una dirección escrita a mano o vieja** (`&mirada=D`, `&mirada=a`, `&propuesta=2&mirada=B`, `?fecha=2026-13-40`). Abre algo que existe o dice que no existe, y nunca queda en blanco. Tasks 8 y 9.
5. **Votar desde General con una de Segunda mirada elegida en Propuestas.** La edición se vuelve a dibujar, y al volver a Propuestas sigue la misma, con los dos grupos. Task 8.

## Archivos

| Archivo | Qué tiene |
|---|---|
| `services/segundaMiradaReglas.js` (nuevo) | El contrato, la fecha, la clave, el recibo, las coincidencias y todos los textos. Puro |
| `services/segundaMiradaDatos.js` (nuevo) | Todas las consultas a `segunda_mirada_entregas` |
| `controllers/segundaMiradaController.js` (nuevo) | El POST y las dos lecturas |
| `middleware/auth.js`, `middleware/rateLimit.js`, `routes/index.js` | La clave, el límite y las tres rutas |
| `services/datoQuincenaReglas.js` | Exporta los validadores y `propuestaDelDetalle`; dos parámetros optativos nuevos |
| `services/datoQuincenaCorreo.js`, `datoQuincenaCorreoReglas.js`, `emailTemplates.js` | El renglón del correo |
| `controllers/notasDigitalesController.js` | Las dos alertas en `verEstado` |
| `public/js/dato-quincena.js`, `public/dato-quincena.html` | La página |

---

### Task 1: La base

**Files:**
- Create: `database/updates/migracion-segunda-mirada.sql`, `database/updates/rollback-segunda-mirada.sql`
- Modify: `database/schema.sql` (al final), `docs/temas/base-de-datos.md` (la tabla y 67 → 68), `docs/temas/despliegue.md` (fila 47)
- Test: `tests/schema.test.js`

**Interfaces:**
- Produces: la tabla `segunda_mirada_entregas`.

```sql
CREATE TABLE IF NOT EXISTS `segunda_mirada_entregas` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `fecha_edicion` date NOT NULL,
  `metadata` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `huella` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `recibida_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `en_el_correo_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_segunda_mirada_fecha` (`fecha_edicion`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

- [ ] **Step 1: El test que falla.** En `tests/schema.test.js`, `TOTAL_DE_TABLAS = 68` y un `describe('migracion-segunda-mirada.sql')` con la forma del de `migracion-dato-quincena-principal-equipo.sql`:
  - la tabla de la migración es igual a la de `schema.sql` (columnas, índices, juego de caracteres);
  - correrla dos veces no da error ni borra una fila cargada;
  - dos filas con la misma `fecha_edicion` dan `ER_DUP_ENTRY`;
  - el `rollback` borra solo esa tabla, también corrido dos veces, y una edición de `dato_quincena_ediciones` de la misma fecha sigue estando;
  - ninguno de los dos archivos lleva `USE` ni `CHECK`, y la cabecera del `rollback` nombra a `migracion-segunda-mirada.sql`.
- [ ] **Step 2:** `node --test tests/schema.test.js` → falla porque no existe `migracion-segunda-mirada.sql`.
- [ ] **Step 3:** Escribir la migración con la cabecera de siempre (spec, qué agrega, ORDEN: después de `migracion-planta-transitoria.sql` y antes del código, cómo se deshace) y, al pie, comentada, la verificación `SHOW TABLES LIKE 'segunda_mirada%';` → 1 fila. El `rollback`, un `DROP TABLE IF EXISTS`. El mismo `CREATE TABLE` en `schema.sql`.
- [ ] **Step 4:** Documentar. En `base-de-datos.md`, la tabla y por qué no tiene clave foránea ni el prefijo `dato_quincena_`: corto, que al documento le quedan 3.300 bytes de sus 60 KB, y sin citar todavía el documento de la Task 10, que no existe. En `despliegue.md`, la fila 47: «Se pierden las entregas de Segunda mirada (exportar la tabla antes si hace falta). Si el código nuevo ya salió, antes los archivos anteriores y Restart».
- [ ] **Step 5:** Commit `feat(dato-quincena): la tabla de las entregas de Segunda mirada` y push, y pedirle a la coordinadora que corra la migración en la base local: `schema.test.js` compara `schema.sql` con la base del `.env`.
- [ ] **Step 6:** Con la migración corrida, `node --test tests/schema.test.js tests/documentos.test.js` → pasan. Si hubo que corregir algo, otro commit.

---

### Task 2: El contrato

**Files:**
- Create: `services/segundaMiradaReglas.js`, `tests/segunda-mirada-fixtures.js`, `tests/segunda-mirada-reglas.test.js`
- Modify: `services/datoQuincenaReglas.js`

**Interfaces:**
- Consumes: de `datoQuincenaCorreoReglas.js`, `PRIMERA_EDICION`, `CADENCIA`, `estaVigente`.
- Produces, en `datoQuincenaReglas.js`:
  - pasan a exportarse, sin cambios: `esObjeto`, `objeto`, `lista`, `igual`, `instante`, `direccion`, `fecha`, `propuesta`, `propuestasDatasets`, `DATASET`, `DATASET_DEL_PORTAL`;
  - `juntarErrores(mensajes = MENSAJES_VALIDACION)`, exportada: la tabla de mensajes es optativa y las llamadas de hoy no cambian.
- Produces, en `segundaMiradaReglas.js`:
  - `NOMBRE_DE_LA_SEGUNDA = 'Segunda mirada'`, `TOPE_DE_LA_ENTREGA = 256 * 1024`
  - `MENSAJES_DE_LA_ENTREGA` (congelado: `{ ...MENSAJES_VALIDACION, …los de abajo }`)
  - `ultimoLunesDeEdicion(hoy: 'AAAA-MM-DD'): 'AAAA-MM-DD' | null`
  - `validarEntrega(valor, { hoy, soloVerificar = false }): { campo, mensaje }[]`
  - `soloVerificarDe(query): { valido: boolean, solo: boolean }`
  - `huellaDeLaClave(propia, laDeDatito): string | null`
  - `slugDelPortal(url): string | null`: el tramo que sigue a `DATASET_DEL_PORTAL`, hasta `/`, `?` o `#`, en minúsculas; vacío o de otro sitio, null
- Produces, en `tests/segunda-mirada-fixtures.js`: `LUNES_DE_PRUEBA = '2026-12-21'`, `propuestaDeSegundaMirada(orden, cambios = {})`, `entregaDePrueba(cambios = {})` (tres propuestas, un dataset nuevo) y, desde la Task 3, `cargarEntrega(fecha, cambios)` por SQL. Todo inventado, con `dataset.url` en `https://datos.comodoro.gov.ar/dataset/prueba-…`.

Los mensajes propios, que reemplazan o suman a los de Datito sin tocar los suyos:

| Clave | Texto |
|---|---|
| `edicion` | La entrega tiene que ser un objeto JSON. |
| `sobra` | Esta clave no está en el formato de la entrega. |
| `sobraOtra` | Trae una clave que no está en el formato de la entrega. |
| `fechaEdicion` | La fecha tiene que ser la del último lunes de edición: cada 14 días desde el 09/11/2026, de hoy o de hasta 13 días atrás. |
| `propuestas` | La entrega tiene que traer de 1 a 3 propuestas. |
| `etiqueta` | La única etiqueta posible es Validar. |
| `repeticion` | La repetición no va: sin la clave o en null. |
| `urlDelPortal` | Tiene que ser la dirección de un dataset del portal: https://datos.comodoro.gov.ar/dataset/ y su nombre. |

Decisiones:
- En la grilla hay un solo lunes vigente por día, porque la cadencia es 14 y la vigencia, de hoy a 13 días atrás. Por eso alcanza con una función: `fecha_edicion` vale si es igual a `ultimoLunesDeEdicion(hoy)`. Un test ata las dos constantes.
- La forma de cada propuesta es `{ ...propuesta(valor, indice), etiquetas, dataset, repeticion? }`, con esos tres validadores propios: la forma de Datito no se copia. La dirección vale si es válida y `slugDelPortal` no da null.
- `soloVerificarDe`: sin la clave, `{ valido: true, solo: false }`; `'1'`, `{ valido: true, solo: true }`; otra cosa, también una lista, `{ valido: false, solo: false }`.
- `huellaDeLaClave`: null si `propia` no son 64 hexadecimales o si es la de Datito sin mirar mayúsculas; si no, `propia`.

- [ ] **Step 1: Los tests que fallan**, en `tests/segunda-mirada-reglas.test.js`:

```js
it('ultimoLunesDeEdicion: la grilla fija, con el cambio de año', () => {
  for (const [hoy, lunes] of [
    ['2026-11-08', null], ['2026-11-09', '2026-11-09'], ['2026-11-22', '2026-11-09'], ['2026-11-23', '2026-11-23'],
    ['2026-12-28', '2026-12-21'], ['2027-01-03', '2026-12-21'], ['2027-01-04', '2027-01-04'], ['2027-01-17', '2027-01-04']
  ]) assert.equal(ultimoLunesDeEdicion(hoy), lunes, hoy);
});
it('el último lunes de la grilla está siempre vigente y el anterior, nunca', () => { /* 60 días seguidos, con estaVigente */ });
it('una entrega válida no tiene errores', () => {
  assert.deepEqual(validarEntrega(entregaDePrueba(), { hoy: '2026-12-23' }), []);
});
```

  Y un ítem por renglón, cada uno con su `{ campo, mensaje }` exacto:
  - cada una de las cinco claves que falta, y una que sobra (`agente`);
  - lo que no es un objeto: `[]` y `null`, un solo error con `campo: ''`;
  - `schema_version: '1.1'`; `generado_at: null`;
  - `fecha_edicion`: `2026-12-28` (lunes que no toca), `2026-12-07` (vencida), `2027-01-04` (futura) y `2026-02-30`, con hoy `2026-12-28`;
  - con `soloVerificar: true`, `2026-12-28` pasa y `2026-02-30` da el mensaje `fecha`;
  - 0 y 4 propuestas; 4 datasets; `propuestas_datasets: []` pasa;
  - `etiquetas`: `['Principal']`, `['Agenda']`, `['Efemeride']`, `['Repite']`, y `['Validar', 'Validar']` con el mensaje de etiqueta repetida; `[]` pasa;
  - `repeticion`: null pasa; un objeto válido de Datito da su error;
  - `dataset.url`: `https://otro.ejemplo.test/dataset/x`, `http://datos.comodoro.gov.ar/dataset/x` y `https://datos.comodoro.gov.ar/dataset/` sin nombre;
  - valor Bajo con riesgo Alto da el mensaje de la matriz de Datito;
  - 60 errores devuelven 50;
  - ningún mensaje de `MENSAJES_DE_LA_ENTREGA` que puede dar la validación contiene «Datito».

```js
it('slugDelPortal: el mismo dataset escrito de cinco formas (Review Focus 3)', () => {
  const base = 'https://datos.comodoro.gov.ar/dataset/';
  for (const cola of ['prueba-a', 'prueba-a/', 'prueba-a?x=1', 'prueba-a/resource/9f', 'Prueba-A#recursos']) {
    assert.equal(slugDelPortal(base + cola), 'prueba-a', cola);
  }
  for (const url of [base, 'https://otro.ejemplo.test/dataset/prueba-a', null]) assert.equal(slugDelPortal(url), null);
});
```

  `soloVerificarDe` con `{}`, `'1'`, `''`, `'true'`, `'0'` y `['1', '1']`; `huellaDeLaClave` con vacía, `undefined`, 63 caracteres, la de Datito, la de Datito en mayúsculas y una propia.
- [ ] **Step 2:** `node --test tests/segunda-mirada-reglas.test.js` → falla por el módulo que no existe.
- [ ] **Step 3:** Implementar. En `datoQuincenaReglas.js`, solo `export` y el parámetro de `juntarErrores`.
- [ ] **Step 4:** `node --test tests/segunda-mirada-reglas.test.js tests/dato-quincena-reglas.test.js tests/dato-quincena-resguardo.test.js` → pasan.
- [ ] **Step 5:** Control fuera del repo, sin copiar nada: `validarEntrega` sobre `corrida-1/repo/entregas/piloto-2027-01-04.json` con hoy `2027-01-04`, y sobre la entrega del piloto en la nube con su fecha → `[]` en las dos.
- [ ] **Step 6:** Commit `feat(dato-quincena): el contrato de Segunda mirada` y push.

---

### Task 3: El POST

**Files:**
- Create: `services/segundaMiradaDatos.js`, `controllers/segundaMiradaController.js`, `tests/segunda-mirada-api.test.js`
- Modify: `middleware/rateLimit.js`, `middleware/auth.js`, `routes/index.js`, `services/segundaMiradaReglas.js`, `.env.example`, `tests/segunda-mirada-reglas.test.js`

**Interfaces:**
- Consumes: Task 2; `estadoDelToken`, `sha256`, `horaArgentina` (`datoQuincenaReglas.js`); `responderAntesDeLeer` (`config/upload.js`).
- Produces:
  - `limiteSegundaMirada` (`rateLimit.js`): 20 por hora, instancia propia, el 429 de `limiteDatoQuincena` con su renglón de consola propio.
  - `claveDeSegundaMirada(req, res, next)` (`auth.js`): `estadoDelToken(req.headers.authorization, huellaDeLaClave(process.env.SEGUNDA_MIRADA_TOKEN_SHA256, process.env.DATO_QUINCENA_TOKEN_SHA256))`.
  - `guardarEntrega({ fecha_edicion, metadataTexto, huella }): Promise<{ estado: 'creada' | 'repetida' | 'conflicto', id }>`
  - `leerReciboDeLaEntrega(id): Promise<{ id, fecha_edicion, huella, recibida_ts, propuestas, propuestas_datasets } | null>`, con las cantidades por `JSON_LENGTH`.
  - `reciboDeLaEntrega(fila, repetida)` (reglas): `{ id, fecha_edicion, huella, recibida_at, propuestas, propuestas_datasets, repetida }`, con `recibida_at` como la del recibo de Datito (`horaArgentina(…).iso`).
  - `recibirEntrega(req, res)` (controlador).
  - `POST /dato-quincena/segunda-mirada`: `limiteSegundaMirada, claveDeSegundaMirada, recibirEntrega`.

Los textos de las respuestas:

| Estado | `error` |
|---|---|
| 400 | `solo_verificar` va una sola vez y con el valor 1. |
| 401 | Falta la clave de Segunda mirada o no es válida. |
| 409 | Ya hay una entrega del 21/12/2026 con otro contenido. No se cambió nada. |
| 413 | La entrega supera el tamaño permitido (256 KB). |
| 415 | La entrega tiene que llegar como application/json. |
| 422 | La entrega tiene errores. (con `errores`) |
| 500 | No se pudo guardar la entrega. |
| 503 | La recepción de Segunda mirada no está habilitada. |

Decisiones:
- `solo_verificar` se mira después de la clave y antes del tipo de contenido.
- El tamaño (en bytes, `Buffer.byteLength`) y la huella salen de `JSON.stringify(req.body)`, y ese mismo texto se guarda.
- Un cuerpo que no es JSON no lo leyó nadie: 429, 401, 503, 400 y 415 se responden con `responderAntesDeLeer`.
- `guardarEntrega` es un solo `INSERT`, sin transacción. Con `ER_DUP_ENTRY` lee la huella de esa fecha y compara.
- Un renglón de consola por pedido: `Segunda mirada: 2026-12-21 201`, `Segunda mirada: 422 (la entrega tiene errores)`, `Segunda mirada: 200 (solo verificar)`. La fecha se escribe solo si pasó la validación.

- [ ] **Step 1: Los tests que fallan**, en `tests/segunda-mirada-api.test.js`, con base propia (`crearBaseDePrueba('rpad_test_segunda_mirada_api')`) y cuatro servidores: con las dos huellas distintas, con la propia en `''` (explícita, para no heredar la del `.env`), con la propia mal formada y con la propia igual a la de Datito en mayúsculas. Cada envío, desde una dirección inventada distinta (`X-Forwarded-For`), como `dato-quincena-api.test.js`. La fecha de las entregas sale de `ultimoLunesDeEdicion(hoyArgentina())`.
  - `201: el recibo, la fila guardada y ninguna otra tabla cambiada`: `metadata` es `JSON.stringify` de lo enviado, `en_el_correo_at` es null, y la cuenta de todas las tablas `dato_quincena_*`, `datasets` y `notificaciones_log` es la de antes.
  - `200 al repetirla, también con otros espacios en el JSON`: mismo `id`, `huella` y `recibida_at`, `repetida: true`.
  - `409 con otro contenido, y queda la primera`; lo mismo con las claves en otro orden.
  - `dos iguales a la vez: 201 y 200, el mismo id y una sola fila` (Review Focus 2).
  - `solo_verificar=1: 200, no guarda y no mira la fecha de edición ni si ya hay una`: `data` es `{ verificada: true, guardada: false }`; con errores, 422; con la entrega ya guardada y otro contenido, 200.
  - `solo_verificar mal escrita: 400 y nada guardado`: `=true`, `=`, `=0` y repetida.
  - `401 sin clave, con otra, con la de Datito y con el JWT de un admin`; `503 en los tres servidores apagados`, y en el de la clave repetida el POST de Datito sigue dando 201.
  - `415 con text/plain, con un multipart y sin cuerpo`; `413 con 131.073 «ñ»`, que en caracteres entran y en bytes no; `400 con un JSON roto` y con `__proto__`, con el texto de `middleware/cuerpo.js`.
  - `422 con los errores de la validación`, hasta 50.
  - `429 en el pedido 21, con Retry-After`, y el POST de Datito desde esa misma dirección sigue contestando.
  - `la consola no muestra la clave ni lo recibido`: en la salida del servidor no aparecen ni la clave ni el título de una propuesta, y cada pedido dejó su renglón «Segunda mirada:».

  En `segunda-mirada-reglas.test.js`, `reciboDeLaEntrega`.
- [ ] **Step 2:** Correrlos → fallan con 404.
- [ ] **Step 3:** Implementar, y sumar a `.env.example`, debajo de la de Datito: `# Segunda mirada: el SHA-256 (64 hex) de su clave, nunca la clave; vacía o igual a la de Datito, su recepción está apagada (503)` y `SEGUNDA_MIRADA_TOKEN_SHA256=`.
- [ ] **Step 4:** `node --test tests/segunda-mirada-reglas.test.js tests/segunda-mirada-api.test.js tests/dato-quincena-api.test.js tests/errores-del-cuerpo.test.js` → pasan.
- [ ] **Step 5:** Commit `feat(dato-quincena): la ruta que recibe las entregas de Segunda mirada` y push.

---

### Task 4: La lectura de una entrega y sus coincidencias

**Files:**
- Modify: `services/segundaMiradaReglas.js`, `services/segundaMiradaDatos.js`, `controllers/segundaMiradaController.js`, `routes/index.js`, `services/datoQuincenaReglas.js`
- Create: `tests/fixtures/segunda-mirada-respuestas.json`
- Test: `tests/segunda-mirada-reglas.test.js`, `tests/segunda-mirada-api.test.js`, `tests/permisos.test.js`

**Interfaces:**
- Produces, en `datoQuincenaReglas.js` (sin los parámetros nuevos, la salida es la de hoy):
  - `propuestaDelDetalle(propuesta, enlaces, fechaDeLaEdicion, previas, rotulo = \`Propuesta ${propuesta.orden}\`)`, exportada
  - `propuestasDatasetsDelDetalle(edicion, { desde = 0 } = {})`: `numero` y `numero_texto` suman `desde`
- Produces, en `segundaMiradaReglas.js`:
  - `LETRAS = ['A', 'B', 'C']`
  - `coincidenciasDe({ propuestas, fecha, usados }): Map<orden, Coincidencia>`
  - `entregaDelDetalle({ fila, entrega, coincidencias, enlaces })`: la respuesta de abajo. `enlaces` es el `Map` orden → id que ya espera `propuestaDelDetalle`: lo arma el controlador con los `rpad_id` de la entrega que están en `datasetsActivos`
- Produces, en `segundaMiradaDatos.js`:
  - `leerEntregaDeLaEdicion(edicionId): Promise<{ existe: boolean, fila: Fila | null }>` y `leerEntregaDeLaFecha(fecha): Promise<Fila | null>`, con `Fila = { fecha_edicion, metadata, recibida_ts, edicion: { id, propuestas, propuestas_datasets } | null }`. `edicion` es la regular de esa fecha, con sus cantidades por `JSON_LENGTH` (`propuestas_datasets` null si no trae la clave)
  - `datasetsUsadosSinFallar(hasta): Promise<{ edicion_id, fecha_edicion, datasets: { rpad_id, ckan_slug, url }[] }[] | null>`: las regulares hasta esa fecha inclusive, con una consulta (`$.propuestas[*].dataset`; la posición en la lista da el orden). Si falla, un renglón en la consola y null
  - `datasetsActivos(ids): Promise<Set<number>>`
- Produces: `GET /dato-quincena/segunda-mirada/entrega`, `authMiddleware`, `verEntrega`.

La respuesta:

```js
{
  fecha: '2026-12-21', fecha_texto: 'Lunes 21 de diciembre de 2026',
  edicion_id: 31,                 // la regular de esa fecha, o null
  nombre: 'Segunda mirada',
  cartel: null,                   // sin edición: el cartel de la spec, «De esta fecha está solo lo de Segunda mirada: …»
  llegada: 'Llegó al RPAD el 21/12/2026 a las 05:31.',   // textoDeLlegada
  propuestas: [{ letra: 'A', ...propuestaDelDetalle(…, 'Propuesta A'), coincidencia: null }],
  propuestas_datasets: [{ numero: 2, numero_texto: 'Dataset nuevo 2', … }],   // las suyas, numeradas después de las de Datito
  matriz_de_prioridad: matrizDePrioridad(),            // null solo si datasets_nuevos es null
  cantidades: { propuestas: 7, datasets_nuevos: 2 },   // las dos fuentes juntas; datasets_nuevos null si ninguna trae nada que mostrar
  aviso: 'Segunda mirada trajo 3 propuestas.', ver: 'Ver la propuesta A'
}
// Coincidencia:
{ misma_fecha: true, marca: 'También la trae Datito', texto: 'Usa el mismo dataset que la propuesta 2 de Datito.',
  enlace: 'Ver la de Datito', edicion_id: 31, propuesta: 2 }
{ misma_fecha: false, marca: 'Dataset del 23/11', texto: 'Datito usó este dataset en la edición del 23/11/2026.',
  enlace: 'Ver la de Datito', edicion_id: 27, propuesta: 1 }
```

Decisiones:
- `datasets_nuevos`: null si Datito no trae la clave y Segunda mirada trae `[]`; si no, la suma. Así la pestaña no aparece vacía por culpa de Segunda mirada.
- El orden para elegir una coincidencia: la misma fecha, después la más nueva, después el `orden` más bajo. Dos `rpad_id` null no coinciden.
- El slug de Datito es su `ckan_slug` o, si falta, `slugDelPortal(url)`. Los dos se comparan en minúsculas.
- Los pedidos: `edicion` que no pasa `idPositivo` o no existe, 404 «No existe esa edición.»; un piloto o una sin entrega, 200 con `data: null`. `fecha` mal escrita o sin entrega, 404 «No existe esa entrega.»; sin ninguno de los dos, o con los dos, también «No existe esa entrega.». Un error de la base, 500 «Error al obtener lo de Segunda mirada».

- [ ] **Step 1: Los tests que fallan.** En `segunda-mirada-reglas.test.js`:
  - `coincidenciasDe`: por `rpad_id`; por slug con `rpad_id` null, también con la dirección escrita de las cinco formas de la Task 2 (Review Focus 3); con `ckan_slug` null en Datito y la dirección del portal; la misma fecha le gana a una anterior; de dos anteriores, la más nueva; dos en la misma edición, el `orden` más bajo; una posterior no cuenta; un `null` en el lugar de un dataset no cuenta ni corre el `orden` de los demás; ninguna, Map vacío; `usados: null`, Map vacío.
  - `entregaDelDetalle` contra `tests/fixtures/segunda-mirada-respuestas.json`, con cuatro respuestas que después lee la página: `con_edicion` (Datito con 4 propuestas y 1 dataset, Segunda mirada con 3 y 1, una coincidencia de cada clase), `sin_datasets` (Datito sin la clave, `[]`: `datasets_nuevos` null), `datasets_solo_de_la_segunda` (Datito sin la clave: numerados desde 1 y con matriz) y `suelta` (sin edición, con el cartel). Las propuestas del fixture traen `<b>` y `&` en un título, para los tests de la página.
  - `propuestaDelDetalle` y `propuestasDatasetsDelDetalle` sin los parámetros nuevos dan lo mismo que hoy (lo cubren `dato-quincena-reglas` y el resguardo, sin tocarlos).

  En `segunda-mirada-api.test.js`:
  - la entrega llega antes que la edición, después y sin ella: `edicion_id` y `cartel` en cada caso;
  - un piloto de la misma fecha no cuenta como edición, y pedida por el `id` del piloto da `data: null`;
  - una edición con **una sola** propuesta entra en las coincidencias (con un solo resultado, la consulta sigue dando una lista);
  - `id_enlace` solo si el dataset existe y está activo;
  - una edición anterior con la `metadata` rota por SQL, o con `{"propuestas":5}`, no cuenta: las marcas de las demás siguen y no hay nada en la consola;
  - `datasetsUsadosSinFallar`, llamada con la tabla renombrada, da null y un renglón en la consola;
  - los 404 y el `data: null` de arriba; sin sesión, 401;
  - `GET /dato-quincena/ediciones/:id` de esa edición da lo mismo, byte por byte, antes y después de que llegue la entrega.

  En `permisos.test.js`, `/dato-quincena/segunda-mirada/entrega?fecha=1999-01-04` en `LECTURAS_DEL_DATO_QUINCENA` (404, «No existe esa entrega.») y entre las rutas que sin sesión dan 401.
- [ ] **Step 2:** Correrlos → fallan.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `node --test tests/segunda-mirada-*.test.js tests/dato-quincena-reglas.test.js tests/dato-quincena-resguardo.test.js tests/dato-quincena-api.test.js tests/permisos.test.js` → pasan.
- [ ] **Step 5:** Commit `feat(dato-quincena): la lectura de una entrega de Segunda mirada, con sus coincidencias` y push.

---

### Task 5: Lo que necesita la lista

**Files:**
- Modify: `services/segundaMiradaReglas.js`, `services/segundaMiradaDatos.js`, `controllers/segundaMiradaController.js`, `routes/index.js`, `tests/fixtures/segunda-mirada-respuestas.json`
- Test: `tests/segunda-mirada-reglas.test.js`, `tests/segunda-mirada-api.test.js`, `tests/permisos.test.js`

**Interfaces:**
- Consumes: `anioDeLaLista`, `fechaLarga`, `textoDeCantidad` y `partesDeLaFecha` (`datoQuincenaReglas.js`; la última pasa a exportarse).
- Produces:
  - `leerEntregasDeLaLista(anio: number | null): Promise<{ anio, esElMasReciente, ediciones: { id, fecha_edicion }[], entregas: { fecha_edicion, edicion_id, propuestas, titulo }[] }>`. `ediciones`, todas las del año en el orden de la lista (fecha e `id` descendentes); `titulo`, el de la primera propuesta (`JSON_VALUE`)
  - `entregasDeLaLista(lectura): { renglones, sueltas }`
  - `GET /dato-quincena/segunda-mirada?anio=AAAA`, `authMiddleware`, `listarEntregas`; `anio` inválido, 400 «El año no es válido.»

```js
{ anio: 2026,
  renglones: [{ edicion_id: 31, texto: 'y 3 propuestas de Segunda mirada' }],   // «y 1 propuesta de…»
  sueltas: [{ fecha: '2027-01-04', fecha_texto: 'Lunes 4 de enero de 2027', fecha_partes: { dia, fecha, anio },
    marca: 'Segunda mirada', titulo: 'El título de la A', cantidad: '3 propuestas',
    estado: 'Todavía sin la edición de Datito', antes_de: 31 }] }
```

Decisiones:
- `antes_de` es el `id` de la primera edición de la lista con fecha igual o anterior a la de la suelta; null si va al final. Con un piloto de la misma fecha, queda antes que el piloto.
- Salen las sueltas del año pedido y, si ese año es el más reciente con ediciones, también las posteriores a su última edición. Sin ninguna edición archivada, `anio` es null y salen todas.
- Las sueltas van de la más nueva a la más vieja.

- [ ] **Step 1: Los tests que fallan.** El fixture suma `lista` y `lista_sin_ediciones`.
  - En las reglas: el singular y el plural; `antes_de` en el medio, al final y con el piloto del mismo día; sin ediciones, salen todas con `antes_de: null`.
  - En la API: una suelta del año siguiente al más reciente sale con ese año, y deja de salir ahí cuando el año siguiente tiene su primera edición; la suelta desaparece y aparece su renglón cuando llega la edición regular; un piloto no la saca; una regular de Datito con otra fecha (22/12) deja suelta la del 21/12, que es lo que acepta la spec; un título con comillas y barra invertida sale igual; `anio=abc` da 400; `GET /dato-quincena/ediciones` da lo mismo antes y después de cargar las entregas.
  - En `permisos.test.js`, `/dato-quincena/segunda-mirada` al lado de `/dato-quincena/ediciones` en sus tres listas (renglones 198, 356 y 460).
- [ ] **Step 2:** Correrlos → fallan. **Step 3:** Implementar.
- [ ] **Step 4:** `node --test tests/segunda-mirada-*.test.js tests/permisos.test.js` → pasan.
- [ ] **Step 5:** Commit `feat(dato-quincena): las entregas de Segunda mirada para la lista` y push.

---

### Task 6: El renglón del correo

**Files:**
- Modify: `services/segundaMiradaDatos.js`, `services/segundaMiradaReglas.js`, `services/datoQuincenaCorreo.js`, `services/datoQuincenaCorreoReglas.js`, `services/emailTemplates.js`
- Create: `tests/segunda-mirada-correo.test.js`
- Test: `tests/segunda-mirada-reglas.test.js`

**Interfaces:**
- Produces:
  - `anotarEnElCorreo(edicionId, ahora): Promise<void>`: el `UPDATE` de la entrega de la fecha de esa edición regular, con `en_el_correo_at IS NULL`
  - `propuestasEnElCorreo(edicionId): Promise<number | null>`: la cantidad, solo con la marca puesta y la edición regular
  - `renglonDelCorreo({ cantidad, edicionId }): { antes, enlace, despues, url }`: `'Además, en el RPAD hay '`, `'3 propuestas de Segunda mirada'`, `'.'`, y `${RPAD_URL}/dato-quincena.html?id=31&vista=propuestas&mirada=A`
  - `modeloDelMail({ …, segunda = null })`: suma la clave `segunda_mirada` solo si no es null
- `prepararLaEdicion` devuelve además `segunda` (el renglón o null), que `mailPara` pasa al modelo: así la corrida, el reintento, el reenvío y la prueba usan lo mismo.

Decisiones:
- El renglón va entre las propuestas de Datito y las de datasets nuevos. En el HTML, `antes`, el enlace subrayado y `despues`, en un párrafo con la letra del cuerpo; en el texto plano, la frase y la dirección en el renglón de abajo.
- En `correr`, `anotarEnElCorreo(mandar, ahora)` es lo primero adentro de `if (armado === 'armada')`: así también queda anotada si algo de ese bloque falla y el envío sigue a las 14:00. Con su `try`: si falla, un renglón en la consola y nada en `nota.problemas`, porque no es una falla del envío y no tiene que dar una alerta.
- La lectura, en `prepararLaEdicion`, con su `try`: si falla, `segunda: null`.

- [ ] **Step 1: Los tests que fallan.** En las reglas: `renglonDelCorreo` con 1 y con 3; el mail del modelo sin `segunda` es igual, byte por byte, al de hoy; con ella, una sola inserción en el HTML y otra en el texto, en su lugar, y el `&` de la dirección escapado. En `segunda-mirada-correo.test.js`, con base propia, `ejecutarCorreoDelDatoQuincena` con fechas fijas y un `enviar` que guarda lo que recibe (como `dato-quincena-correo.test.js`):
  - `sin entrega, el mail es el de siempre`;
  - `la entrega estaba antes: el primer envío, el reintento de las 14:00, un reenvío y una prueba llevan el mismo renglón` (el primero falla para una persona; se compara el párrafo del renglón, porque el saludo lleva el nombre de cada una);
  - `la entrega llega entre las 8:05 y las 14:00: nadie recibe el renglón`, y `en_el_correo_at` sigue en null;
  - `la prueba de un piloto de la misma fecha no lo lleva`;
  - `la prueba antes de la primera corrida no lo lleva, y una edición no enviada que se reenvía a mano tampoco`;
  - `sin la tabla (DROP TABLE en la base de prueba), el correo sale igual y la corrida no queda con errores`;
  - `en_el_correo_at se escribe una sola vez`.
- [ ] **Step 2:** Correrlos → fallan. **Step 3:** Implementar.
- [ ] **Step 4:** `node --test tests/segunda-mirada-*.test.js tests/dato-quincena-resguardo.test.js tests/dato-quincena-correo-reglas.test.js tests/dato-quincena-correo.test.js tests/email-diseno.test.js` → pasan, sin tocar los que ya estaban.
- [ ] **Step 5:** Commit `feat(dato-quincena): el correo dice que hay propuestas de Segunda mirada` y push.

---

### Task 7: Las alertas de Correos → Estado

**Files:**
- Modify: `services/segundaMiradaReglas.js`, `services/segundaMiradaDatos.js`, `controllers/notasDigitalesController.js`
- Test: `tests/segunda-mirada-reglas.test.js`, `tests/segunda-mirada-api.test.js`

**Interfaces:**
- Produces:
  - `leerParaLasAlertas(lunes): Promise<{ hayEdicion, hayEntrega, huboAlguna }>`: la edición, solo regular; `huboAlguna`, una entrega de una fecha anterior a ese lunes
  - `alertasDeLasPropuestas({ ahora, calendario, envioActivo, recepcion, hayEdicion, hayEntrega, huboAlguna }): Alerta[]`, con `Alerta = { tipo, nivel: 'advertencia', mensaje }` y los tipos `falta-edicion-de-datito` y `falta-entrega-de-segunda-mirada`
  - `alertasDeLasFuentes({ calendario, ahora = ahoraArgentina() }): Promise<Alerta[]>`, en `segundaMiradaDatos.js`: lee lo que hace falta y llama a la regla. Nunca tira: si algo falla, `[]` y un renglón en la consola

Los mensajes son los de la spec («Todavía no está archivada la edición de Datito del lunes 04/01/2027.», con «Hay propuestas de Segunda mirada para leer en El dato de la quincena.» si hay entrega, y «Todavía no llegaron las propuestas de Segunda mirada del lunes 04/01/2027.»).

Decisiones:
- Las dos aparecen desde `${calendario.proximoDiaHabil(lunes)} 08:05:00` y se van solas a los 14 días, cuando `ultimoLunesDeEdicion` pasa al siguiente. Con `calendario.error !== null` no sale ninguna: sin feriados no se sabe la hora.
- En `verEstado`, `alertasDeLasFuentes({ calendario })` va en el `Promise.all`.
- `tests/dato-quincena-correo.test.js` (1083 a 1108) llama a `verEstado` con la hora real, y no se toca. Mira que ninguna alerta tenga un `tipo` que empiece con `dato-quincena` y que la última sea la del correo: por eso los tipos nuevos no llevan ese prefijo y sus alertas van **antes** que las del dato de la quincena.

- [ ] **Step 1: Los tests que fallan.** En las reglas, con `calendarioCon` y feriados inventados:
  - lunes hábil 04/01/2027: nada a las `08:04:59`, la alerta a las `08:05:00`, todavía el 17/01 a las `23:59:59` y nada el 18/01 a las `08:04:59`;
  - lunes 23/11/2026 feriado: aparece el 24/11 a las 8:05;
  - la de Datito: no con `hayEdicion`, ni con `envioActivo: false`, ni con el calendario caído; con `hayEntrega`, las dos oraciones;
  - la de Segunda mirada: no con `recepcion: false`, ni sin `huboAlguna`, ni con `hayEntrega`; sí con el envío apagado;
  - antes del 09/11/2026, ninguna; ningún mensaje dice «no mandó», «demora» ni «atraso».

  En `segunda-mirada-api.test.js`:
  - `alertasDeLasFuentes` con `ahora` y calendario fijos, sobre la base: sale la de Datito; con un piloto de esa fecha sigue; con la regular ya no; con una entrega anterior y la recepción prendida, sale la otra;
  - con la tabla de Segunda mirada renombrada, `[]`, un renglón en la consola, y `GET /notificaciones/notas-digitales/estado` responde 200 con lo de siempre;
  - ese mismo GET trae lo que da `alertasDeLasFuentes` llamada justo antes o justo después (una de las dos, por si el pedido cruza las 8:05).
- [ ] **Step 2:** Correrlos → fallan. **Step 3:** Implementar.
- [ ] **Step 4:** `node --test tests/segunda-mirada-*.test.js tests/dato-quincena-correo.test.js tests/notas-api.test.js tests/feriados-en-notas.test.js` → pasan.
- [ ] **Step 5:** Commit `feat(correos): el Estado avisa si falta la edición o la entrega del lunes` y push.

---

### Task 8: La página, la edición con las dos

**Files:**
- Modify: `public/js/dato-quincena.js`, `public/dato-quincena.html`, `tests/paginas.test.js` (la versión), `tests/dato-quincena-frontend.test.js` (solo lo de abajo)
- Create: `tests/segunda-mirada-frontend.test.js` (el mismo armado en un `vm` que `dato-quincena-frontend.test.js`, con las respuestas de los dos fixtures y su propia página falsa, que sí anota los pedidos de Segunda mirada)

En `dato-quincena-frontend.test.js` cambian dos cosas, y ninguna afirmación sobre Datito:
- `paginaFalsa` contesta «sin entrega» a lo que empiece con `/dato-quincena/segunda-mirada`, antes de `responder` y sin anotarlo en `pedidos`: `data: null` en `/entrega` y `{ anio: null, renglones: [], sueltas: [] }` en la lista;
- las 10 comparaciones enteras de `estadoDeLaUrl` suman `mirada: null` acá y `fecha: null` en la Task 9.

**Interfaces:**
- Consumes: la respuesta de la Task 4.
- Produces, en la página:
  - constantes `NOMBRE_DE_LA_SEGUNDA` y `LETRAS_DQ` (atadas por paridad a las del servidor), `ESPERA_DE_LA_SEGUNDA = 5000`;
  - `estadoDeLaUrl` suma `mirada: 'A' | 'B' | 'C' | null` y `urlDeEstado` la escribe: `?id=31&vista=propuestas&mirada=A`. Con `mirada`, no va `&propuesta=`;
  - `miradaElegida(segunda, letra): letra | null` (null si la entrega no la tiene);
  - parámetros optativos al final, que sin ellos dan el HTML de hoy: `pestanasDeLaEdicion(detalle, segunda)`, `vistaElegida(detalle, vista, segunda)`, `htmlDelDetalle(detalle, { …, segunda = null, mirada = null, sinLeer = false })`;
  - `pedirLaSegundaDq(ruta): Promise<{ datos, sinLeer }>`: nunca rechaza. `data: null` es «sin entrega»; un error, o una respuesta con otra forma, `sinLeer: true`;
  - `vistaDatoQuincena` suma `segunda`, `sinLeer` y `mirada`.

Los textos de la página: los títulos de los grupos, «De Datito» y «Segunda mirada»; la marca de origen, «De Segunda mirada»; la falla, «No se pudo leer lo de Segunda mirada. Lo de Datito está completo.»; el diálogo, «Se vota entre las propuestas de Datito. Las de Segunda mirada no entran.».

Decisiones:
- Los dos pedidos salen juntos y se dibuja una sola vez. Si lo de Segunda mirada no llegó 5 segundos después de lo de Datito, se dibuja sin él, con el renglón de la falla, y lo que llegue más tarde no se usa. El reloj se arma solo si falta esa respuesta y se limpia con `globalThis.clearTimeout?.()`: el `vm` de los tests no lo tiene.
- El renglón de la falla va debajo del encabezado de la hoja, arriba de los paneles, y se ve en las tres pestañas.
- El segundo grupo es otra lista `<ol>` adentro del mismo `<nav class="dq-indice">`, cada una con su título (`aria-labelledby`). Sus botones llevan `data-ver-mirada="A"`; los de Datito no cambian.
- En el teléfono, cada `<ol>` es su propia fila que corre de costado: `correrLaFilaHastaDq` ya busca el `ol` del renglón elegido.
- `htmlDePropuesta` se reusa con `principales: null` y `votacion: null` y una opción nueva para la marca de origen y la coincidencia.
- `htmlDelPaso` hoy escribe siempre `data-ver-propuesta` con el `orden`, y las de Segunda mirada también tienen `orden` de 1 a 3: para ellas escribe `data-ver-mirada` con la letra. Si no, «Siguiente» de la A abre la 2 de Datito.
- «Ver la de Datito» es un botón `data-ver-propuesta` si es de la misma edición y un enlace a `?id=…&vista=propuestas&propuesta=…` si es de una anterior.
- Elegir una de Datito pone `mirada` en null, y al revés. Las principales, la votación y «Tu orden» leen solo `detalle.propuestas`.
- Los números de las pestañas y la matriz salen de `segunda` cuando hay entrega; en Datasets nuevos, cada uno con su marca de origen («De Datito» o «De Segunda mirada») solo si hay entrega.
- En General, `aviso` con el botón `ver` arriba del aviso de los datasets nuevos, que sigue hablando solo de los de Datito.
- El renglón del diálogo es un `<p id="dq-voto-fuentes" hidden>` en el HTML, se llena con `textContent` y se suma al `aria-describedby`. El código tolera que no esté, como en la página falsa de Datito.
- Los estilos, en `dato-quincena.html`, sobre los de la maqueta: `dq-indice-grupo`, `dq-et-fuente`, `dq-im-coincide`, `dq-coincide`, `dq-aviso-fuente`.

- [ ] **Step 1: Los tests que fallan.** Lo puro:
  - sin entrega, `htmlDelDetalle` da el mismo HTML con y sin las opciones nuevas en null;
  - los dos grupos en orden, con 1 a 4 y A a C; `aria-current` en una sola; los pasos de la B son `data-ver-mirada="A"` y `"C"`, sin ningún `data-ver-propuesta`; la A no tiene «Anterior» ni la C, «Siguiente»;
  - una de Segunda mirada no tiene `data-votar` con la votación abierta y `puede_votar: true`;
  - las pestañas dicen 7 y 2, y con `datasets_solo_de_la_segunda` aparece Datasets nuevos;
  - la coincidencia de cada clase, en el índice y adentro, con su botón o su enlace;
  - `<b>` y `&` escapados en el índice, la propuesta, los pasos y los datasets; una fuente `javascript:` sale como texto;
  - la dirección (Review Focus 4): `mirada=D`, `mirada=a` y `mirada=` dan null y abren la principal; `propuesta=2&mirada=B` abre la B; `mirada=B` sin entrega abre la principal y la dirección se reescribe sin ella; ida y vuelta de `urlDeEstado`.

  Con el DOM de prueba:
  - lo de Segunda mirada da 500: la edición se ve entera, con el renglón de la falla;
  - **no contesta** (Review Focus 1): con el reloj de prueba, a los 4.999 ms sigue esperando, a los 5.000 se dibuja, y una respuesta posterior no cambia nada;
  - contesta después de que se pidió otra edición: no se dibuja sobre la nueva;
  - votar desde General con la B elegida (Review Focus 5): después de guardar, en Propuestas sigue la B, con los dos grupos, y el PUT llevó solo los `orden` de Datito; lo mismo cuando la votación ya cerró y la edición se vuelve a dibujar sola;
  - el diálogo muestra el renglón solo si hay entrega;
  - «Ver la propuesta A» de General lleva a Propuestas, en la A, con el foco en su título.
- [ ] **Step 2:** `node --test tests/segunda-mirada-frontend.test.js` → falla. **Step 3:** Implementar y subir la versión.
- [ ] **Step 4:** `node --test tests/segunda-mirada-frontend.test.js tests/dato-quincena-frontend.test.js tests/paginas.test.js` → pasan.
- [ ] **Step 5:** Commit `feat(dato-quincena): la edición muestra también las propuestas de Segunda mirada` y push.

---

### Task 9: La página, la lista y la fecha sin Datito

**Files:**
- Modify: `public/js/dato-quincena.js`, `public/dato-quincena.html`, `tests/dato-quincena-frontend.test.js` (la bajada y `fecha: null` en las 10 comparaciones)
- Test: `tests/segunda-mirada-frontend.test.js`

**Interfaces:**
- Consumes: las respuestas de las Tasks 4 y 5; `pedirLaSegundaDq` y las opciones de la Task 8.
- Produces:
  - `estadoDeLaUrl` suma `fecha: 'AAAA-MM-DD' | null` (solo la forma) y `urlDeEstado` la escribe: `?fecha=2027-01-04`, con `&vista=datasets` o `&mirada=B` si hace falta. Propuestas, que es la que abre sola, no se escribe. Con `id`, `fecha` no va;
  - `edicionesConLasSueltas(ediciones, sueltas): item[]` (cada suelta, delante de la edición `antes_de` o al final);
  - `htmlDeLaLista(datos, pagina, { segunda = null, sinLeer = false } = {})`;
  - `htmlDeLaSuelta(segunda, { vista, mirada })` y `cargarSueltaDq(fecha, { vista, mirada })`.

La bajada: «Las propuestas de comunicación que arman Datito y Segunda mirada cada dos lunes, tal como llegaron. Son internas: guardarlas acá no las aprueba ni las publica. El RPAD manda por correo las de Datito a las personas de la lista.»

Decisiones:
- La página se corta después de intercalar las sueltas, también en `dibujarListaDq`, que hoy acota la pedida con las ediciones solas: si no, la página 2 no se alcanza. «Ediciones de 2026: N» sigue siendo `datos.ediciones.length`; «Mostrando 1–18 de 27» cuenta tarjetas.
- La tarjeta suelta lleva la marca donde iría el número y, al pie, `estado` con el reloj. Su enlace, `?fecha=…`.
- `?fecha=` pide solo la entrega. Con `edicion_id`, reemplaza la dirección por la de esa edición, en Propuestas y con la misma `mirada` (la A si no había), y la carga. Un 404 o una fecha con otra forma, «No existe esa edición.»; otro error, el estado de error.
- La hoja suelta lleva como título del documento el de una edición, con `fecha_texto`. Tiene el cartel, Propuestas con solo el grupo de Segunda mirada y Datasets nuevos si hay. Sin General, infografía, votación ni caja del correo, y sin pedir ninguna de esas cosas.
- `elegirVistaDq` y el teclado de las pestañas hoy piden `detalle`: pasan a andar también con la suelta.

- [ ] **Step 1: Los tests que fallan.**
  - `edicionesConLasSueltas`: antes, en el medio y al final; sin sueltas, la misma lista;
  - el renglón de la tarjeta, y la tarjeta suelta con su enlace, su marca y su estado, sin número;
  - 18 ediciones y una suelta: dos páginas y «Ediciones de 2026: 18»; con el DOM, «Siguiente» muestra la tarjeta 19 y la dirección queda en `&pagina=2`, y entrar con `&pagina=2` muestra lo mismo;
  - sin ediciones y con una suelta, se ve la tarjeta y no el cartel de lista vacía; sin nada, el cartel de siempre;
  - la lista de Segunda mirada da 500 o no contesta: las ediciones se ven igual, con el renglón;
  - `?fecha=2027-01-04`: el cartel, sin pestaña General y sin pedir la infografía ni la caja del correo, también para un admin;
  - `?fecha=` de una que ya tiene edición: la dirección queda en `?id=31&vista=propuestas&mirada=A` y se carga esa edición;
  - `?fecha=2026-13-40`, `?fecha=hoy` y una sin entrega: «No existe esa edición.» (Review Focus 4);
  - `#correo` junto a `?fecha=` vuelve a la misma fecha al volver a Ediciones;
  - `<b>` escapado en el título de la tarjeta suelta; la bajada nombra a las dos.
- [ ] **Step 2:** Correrlos → fallan. **Step 3:** Implementar.
- [ ] **Step 4:** `node --test tests/segunda-mirada-frontend.test.js tests/dato-quincena-frontend.test.js tests/paginas.test.js` → pasan.
- [ ] **Step 5:** Commit `feat(dato-quincena): la lista y la fecha que tiene solo lo de Segunda mirada` y push.

---

### Task 10: Documentos, revisión y kit

**Files:**
- Create: `docs/temas/dato-quincena-segunda-mirada.md`
- Modify: `CLAUDE.md`, `docs/temas/dato-quincena.md`, `docs/temas/dato-quincena-correo.md`, `docs/temas/frontend.md` (si cambia algo de lo que dice), `.claude/rules/dato-quincena.md` (pide permiso: si no hay quien lo dé, queda anotado y no frena lo demás)

- [ ] **Step 1: Los documentos.**
  - El nuevo: qué es, archivos, contrato con sus respuestas, la grilla de los lunes, `solo_verificar`, la clave y cómo se apaga, la tabla, las lecturas, las coincidencias, la página, el renglón del correo, las alertas y qué falla sin frenar a Datito. Lo vigente, un renglón por oración, sin lo que era antes.
  - `CLAUDE.md`: la fila en «El mapa», `SEGUNDA_MIRADA_TOKEN_SHA256` en las variables, el límite de 20 por hora en Seguridad y `tokenDelDatoQuincena`/`claveDeSegundaMirada` en Estructura.
  - `dato-quincena.md`, `dato-quincena-correo.md` y `base-de-datos.md`: un renglón cada uno, con el puntero.
  - La regla: los globs `services/segundaMirada*.js`, `controllers/segundaMiradaController.js`, `tests/segunda-mirada-*` y `database/updates/*segunda-mirada.sql`, y el puntero al documento nuevo.
- [ ] **Step 2:** `node --test tests/documentos.test.js` → pasa (`CLAUDE.md`, hasta 30 KB).
- [ ] **Step 3: En el navegador**, con el servidor local sobre una copia `rpad_sim_segunda_fuente_*` y entregas inventadas, a 1280 y a 375 de ancho, contra la maqueta: la edición con las dos, una coincidencia de cada clase, los datasets juntos, la lista con una suelta, la fecha suelta, el diálogo del voto y el teclado. El mail, en Mailpit, con el renglón y sin él. Al terminar, borrar la copia.
- [ ] **Step 4:** La suite completa (`npm test`) con CONTENEDOR LIBRE → igual que la corrida de antes de la Task 1, más los tests nuevos.
- [ ] **Step 5:** Revisión de la rama entera con **Fable 5.2 y esfuerzo alto**. Lo que encuentre se comprueba en el código antes de corregirlo.
- [ ] **Step 6:** Revisar el diff contra `origin/main`: ningún nombre real, email, clave ni cifra de producción. Commit `docs(dato-quincena): Segunda mirada` y push. Con todo bien, merge en `main` (squash) y push, como siempre.
- [ ] **Step 7: El kit**, `~/rpad-kits/RPAD-deploy-dato-quincena-segunda-fuente/`, contra lo que esté en producción ese día, con la forma de `RPAD-deploy-notas-leyenda-y-dos-tablas` (el zip, sin carpeta raíz) y la migración. `PASOS.txt`, en dos partes:
  1. **Desplegar apagada**: respaldo, la 47 en phpMyAdmin con su verificación, los archivos, Restart, y controlar que la lista, una edición y Correos → Estado se ven como antes (lo único distinto, la bajada) y que el POST sin clave da 503.
  2. **Prenderla**, cuando el usuario quiera: generar la clave en su Mac con el comando del documento de Datito, cargar la huella en Setup Node.js App, Restart, pegar la clave en los secretos de red de su tarea y probar con `solo_verificar=1` (200). Cómo apagarla y la vuelta atrás: los archivos anteriores, Restart y después el `rollback`.

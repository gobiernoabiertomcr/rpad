# Datito en Datasets, entrega 1: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** sumar a Datasets y al detalle de cada dataset un panel «Consultale a Datito» que, con Claude Haiku 5.5, encuentra el dataset y lee las filas del archivo del portal, con límites, registro mínimo y una pestaña Configuración → Datito.

**Architecture:** un servicio puro (`datitoReglas.js`) con la validación, el buscador, los cupos y los textos; servicios de datos, archivos, catálogo y modelo con dependencias inyectables; una orquestación (`datito.js`) que el controlador llama.
El navegador tiene un script propio (`public/js/datito.js`) que arma el panel en contenedores fijos del HTML, y la pestaña de Configuración su script (`datito-config.js`).
Nada de Datito toca `datasets.js` ni `dataset-detail.js`.

**Tech Stack:** Node 22, Express 4 (ES Modules), mysql2/promise, `@anthropic-ai/sdk` (nuevo), `exceljs` (nuevo), `jszip` (declarado), `node:test`, vanilla JS.

**Spec:** `docs/superpowers/specs/2026-11-30-datito-en-datasets-design.md` (aprobada el 30/11/2026). Cada tarea se lee junto con la sección de la spec que cita.

## Global Constraints

- Leer antes de tocar: `CLAUDE.md` y, según lo que se toque, `docs/temas/frontend.md`, `configuracion.md`, `base-de-datos.md` y `despliegue.md`, más `.claude/rules/` (un subagente en otro worktree no las recibe: van en su brief).
- Modelo `claude-haiku-5-5` por defecto (variable `DATITO_MODELO`), esfuerzo bajo, salida de forma fija, 15 s por llamada, sin reintentos. Los parámetros exactos del SDK salen de la skill `claude-api` (`typescript/claude-api/README.md` y `tool-use.md`, «structured outputs»): **nunca de memoria**.
- Sin `ANTHROPIC_API_KEY`, Datito no está disponible para nadie. La clave nunca va al repo, a un test, a un log ni al chat: los tests usan el valor inventado `clave-de-prueba` y un doble de la API.
- Base del portal: `DATITO_PORTAL_URL`, por defecto `https://datos.comodoro.gov.ar`. Solo se baja lo de ese esquema y host.
- Límites por defecto: 10 por hora por persona, 60 por hora por conexión, 500 por día en el sitio; rangos 1–100, 1–1.000 y 1–10.000.
- Pregunta de 1 a 300 caracteres y respuesta de memoria de hasta 700, contados con `Array.from` sobre el texto sin los espacios de los extremos; memoria de 0 a 3 turnos.
- Lectura: 3 MB bajados, 15 MB descomprimidos, 20.000 filas, celdas de hasta 200 caracteres y hasta 30 columnas hacia el modelo; 10 s; una lectura por vez (`GET_LOCK('rpad_datito_lectura', 5)`); caché de 24 h.
- Formatos legibles: `CSV`, `XLSX` y `GEOJSON` (este último, suelto o dentro de un zip). Por defecto, el legible con la fecha de carga más nueva.
- Fechas de negocio con `hoyArgentina()` y `ahoraArgentina()` (`services/notasDigitalesCalendario.js`); horas de reloj de Argentina; antigüedades en SQL.
- Respuestas `{ success, data?, error? }`; un 500 con mensaje fijo por operación; un id inválido o inexistente, 404 en JSON.
- Textos del navegador escapados con `Utils.escapeHtml`; enlaces solo `https://`; nada con prefijo `ad-`; scripts con `<script src>` a secas; nada de afuera salvo Google Fonts.
- Lenguaje neutro en toda frase propia (nunca «tardanza», «demora», «atraso», «sin respuesta», «sin entregar», «no mandó»); «de el» → «del».
- Repo público: archivos de prueba con nombres y cifras inventados; ningún dato de producción.
- Cada tarea termina con su commit; la suite completa al final de cada tarea que toque la base (una suite por contenedor: pedirle «CONTENEDOR LIBRE» a la coordinadora).

## Review Focus

- La memoria trae un `dataset_id` que ya no está activo o no existe: se descarta sin error y la pregunta sigue (test en la Tarea 3).
- El portal nunca respondió y no hay catálogo guardado: Datito busca solo con el RPAD y un `filas` pasa a `dataset` sin archivo (test en la Tarea 7).
- La pregunta a las 23:40: el cupo vuelve a las «00:00» y el del sitio se reinicia con la fecha nueva (test en la Tarea 2).
- Un XLSX con la primera fila vacía o con encabezados repetidos o vacíos: las columnas se llaman `columna_N` y no se pierden filas (test en la Tarea 4).
- Doble Enter o dos clics en enviar: un solo pedido, el botón deshabilitado hasta la respuesta (test en la Tarea 8).

---

### Task 1: Las tablas

Spec: sección 8. Modelo: Opus (migración).

**Files:**
- Create: `database/updates/migracion-datito.sql`, `database/updates/rollback-datito.sql`
- Modify: `database/schema.sql` (al final), `tests/schema.test.js` (`TOTAL_DE_TABLAS` 59 → 66, un `describe` nuevo), `docs/temas/base-de-datos.md` (la cuenta y un puntero a `datito.md`)

**Interfaces:**
- Produces: las tablas y columnas de abajo, que usan las Tareas 5, 6 y 7.

| Tabla | Columnas (orden) | Claves |
|---|---|---|
| `datito_config` | `id TINYINT` = 1, `estado ENUM('apagado','piloto','publico') NOT NULL DEFAULT 'apagado'`, `limite_persona_hora SMALLINT NOT NULL DEFAULT 10`, `limite_conexion_hora SMALLINT NOT NULL DEFAULT 60`, `limite_sitio_dia INT NOT NULL DEFAULT 500`, `limpieza_at DATETIME NULL`, `catalogo_at DATETIME NULL`, `cambiado_por INT NULL`, `cambiado_at DATETIME NULL` | PK `id`; FK `cambiado_por` → `usuarios(id)` `ON DELETE SET NULL` |
| `datito_cupos` | `tipo ENUM('persona','conexion','sitio','voto')`, `clave CHAR(64)`, `ventana VARCHAR(13)` (`AAAA-MM-DD HH` o `AAAA-MM-DD`), `cantidad INT NOT NULL DEFAULT 0`, `creado_at DATETIME NOT NULL` | PK (`tipo`,`clave`,`ventana`); índice `creado_at` |
| `datito_uso` | `fecha DATE`, `preguntas`, `llamadas`, `redactadas`, `errores`, `archivos_no_leidos`, `votos_si`, `tokens_entrada`, `tokens_salida`, `tokens_cache_escritura`, `tokens_cache_lectura` (todos `INT NOT NULL DEFAULT 0`, los tokens `BIGINT`) | PK `fecha` |
| `datito_fallidas` | `id INT AUTO_INCREMENT`, `creada_at DATETIME NOT NULL`, `pregunta VARCHAR(600) NOT NULL` (la pregunta tapada puede pasar los 300 caracteres de la API), `motivo ENUM('no_esta','sin_filas','cuenta','no_sirvio') NOT NULL`, `dataset_id INT NULL` | PK `id`; índice `creada_at`; FK `dataset_id` → `datasets(id)` `ON DELETE SET NULL` |
| `datito_mostrados` | `fecha DATE`, `dataset_id INT`, `veces INT NOT NULL DEFAULT 0` | PK (`fecha`,`dataset_id`); FK → `datasets(id)` `ON DELETE CASCADE` |
| `datito_catalogo` | `slug VARCHAR(120)`, `datos MEDIUMTEXT NOT NULL` (JSON), `leido_at DATETIME NOT NULL` | PK `slug` |
| `datito_archivos` | `recurso_id VARCHAR(64)`, `url VARCHAR(1000) NOT NULL`, `columnas TEXT NOT NULL` (JSON), `filas MEDIUMBLOB NOT NULL` (JSON con gzip), `bytes INT NOT NULL`, `leido_at DATETIME NOT NULL` | PK `recurso_id` |

- [ ] **Step 1: Escribir los tests de `tests/schema.test.js`.** `TOTAL_DE_TABLAS = 66`; un `describe('las tablas de Datito', …)` con un `it` por tabla que compara columnas, tipos, defaults, claves y FK con la tabla de arriba (patrón de los `it` de `dato_quincena_correo_config`); la fila 1 de `datito_config` con `estado = 'apagado'` y los límites 10, 60 y 500; la migración pegable en phpMyAdmin (sin `USE`, `DELIMITER`, `DROP`, `RENAME` ni `CHECK`), repetible (correrla dos veces en una base de prueba no falla ni pisa un `estado` ya cambiado) y su rollback que borra las siete.
- [ ] **Step 2: Correr `node --test tests/schema.test.js`** — esperado: falla por `TOTAL_DE_TABLAS` y las tablas que faltan.
- [ ] **Step 3: Escribir la migración** con la cabecera de siempre (título, spec, «Solo agrega», «ORDEN: correr ANTES de subir el código nuevo, después de `migracion-mi-espacio-evento-aviso-por-mail.sql`», «Se puede volver a correr», «Para deshacer: rollback-datito.sql»), `SET NAMES utf8mb4;`, `CREATE TABLE IF NOT EXISTS`, `INSERT IGNORE INTO datito_config (id) VALUES (1);` y la consulta de verificación comentada. El rollback: `DROP TABLE IF EXISTS` de las siete, en orden de FK, con su cabecera («se pierde lo guardado: exportarlo antes; antes, los archivos anteriores y Restart»). Las mismas tablas al final de `schema.sql`.
- [ ] **Step 4: Pedirle a la coordinadora que corra la migración en la base compartida**, con respaldo, y esperar su confirmación y «CONTENEDOR LIBRE».
- [ ] **Step 5: Correr `node --test tests/schema.test.js`** — esperado: PASS.
- [ ] **Step 6: `base-de-datos.md`**: la cuenta pasa a 66 y un renglón «Datito: siete tablas, descriptas en `datito.md`» (el detalle no va ahí: el documento está cerca del tope de 60 KB).
- [ ] **Step 7: Commit** `feat(datito): las tablas de Datito`.

### Task 2: Reglas puras: pedido, datos personales, cupos, gasto, marcas y textos

Spec: secciones 2.2, 2.4, 4, 5 y 6. Modelo: Opus (reglas).

**Files:**
- Create: `services/datitoReglas.js`, `tests/datito-reglas.test.js`

**Interfaces:**
- Produces (todas puras; sin pool ni `Date`; `ahora` es `'AAAA-MM-DD HH:MM:SS'` de Argentina):
  - `ESTADOS = ['apagado','piloto','publico']`, `LIMITES_POR_DEFECTO = { persona_hora: 10, conexion_hora: 60, sitio_dia: 500 }`, `RANGOS = { persona_hora: [1,100], conexion_hora: [1,1000], sitio_dia: [1,10000] }`, `TOPES_DEL_PEDIDO = { pregunta: 300, respuesta: 700, memoria: 3 }`.
  - `validarPedido(cuerpo) → { ok: true, pedido: { pregunta, memoria, datasetId, persona } } | { ok: false, campo, mensaje }`.
  - `validarCambioDeConfig(cuerpo) → { ok: true, cambios: { estado?, limites? } } | { ok: false, campo, mensaje }` (una clave que no llega no se cambia; `estado` de `ESTADOS`; límites enteros en `RANGOS`).
  - `disponible({ estado, hayClave, esAdmin }) → boolean`.
  - `taparDatosPersonales(texto) → string` (con `'[dato tapado]'`).
  - `ventanaDeHora(ahora) → 'AAAA-MM-DD HH'`, `ventanaDeDia(ahora) → 'AAAA-MM-DD'`, `vueltaA(ahora) → 'HH:00'`.
  - `hashDe(texto, secreto) → string` (HMAC-SHA256 en hex, 64 caracteres).
  - `firmarRespuesta({ ahora, datasetId, pregunta }, secreto) → string` y `verificarRespuesta({ marca, pregunta, ahora, secreto }) → { ok: true, datasetId, clave } | { ok: false }` (vale 2 h; `clave` = hash de la marca, para el voto único).
  - `PRECIOS_POR_MILLON = { entrada: 0.10, salida: 0.50, cache_escritura: 0.125, cache_lectura: 0.01 }` y `gastoEstimado(uso) → number` (USD, sin redondear).
  - `TEXTOS` y `textoDe(clave, datos) → string`, con las claves `no_esta`, `no_esta_alcance`, `publicar`, `fuera_de_tema`, `cuenta`, `sin_contexto`, `respaldo`, `no_disponible`, `archivo_no_legible` (`{ nombre }`), `cupo_persona` (`{ limite, hora }`), `cupo_conexion` (`{ hora }`), `cupo_sitio`, `quedan` (`{ n }`), copiados **textualmente** de la spec 1 y 2.4.

- [ ] **Step 1: Escribir los tests.** Entre ellos:

```js
assert.equal(taparDatosPersonales('mi dni es 30.123.456 y mi cuil 20-30123456-7'), 'mi dni es [dato tapado] y mi cuil [dato tapado]');
assert.equal(taparDatosPersonales('escribime a nadie@ejemplo.com o al (0297) 444-5555'), 'escribime a [dato tapado] o al [dato tapado]');
assert.equal(taparDatosPersonales('pasajeros en 2025, línea 9, el 13/11/2026'), 'pasajeros en 2025, línea 9, el 13/11/2026');
assert.equal(vueltaA('2026-11-30 15:20:00'), '16:00');
assert.equal(vueltaA('2026-11-30 23:40:00'), '00:00');
assert.equal(ventanaDeDia('2026-11-30 23:59:59'), '2026-11-30');
assert.deepEqual(validarPedido({ pregunta: '  ', persona: 'a'.repeat(32) }), { ok: false, campo: 'pregunta', mensaje: textoExacto });
assert.equal(validarPedido({ pregunta: '😀'.repeat(300), persona: 'a'.repeat(32) }).ok, true);   // 300 con Array.from
assert.equal(validarPedido({ pregunta: '😀'.repeat(301), persona: 'a'.repeat(32) }).ok, false);
assert.equal(validarPedido({ pregunta: 'hola', persona: 'a'.repeat(32), memoria: [{}, {}, {}, {}] }).campo, 'memoria');
assert.equal(disponible({ estado: 'piloto', hayClave: true, esAdmin: false }), false);
assert.equal(disponible({ estado: 'publico', hayClave: false, esAdmin: true }), false);
assert.equal(gastoEstimado({ tokens_entrada: 1_000_000, tokens_salida: 1_000_000 }), 0.6);
// una marca vale 2 h y solo con su pregunta
const marca = firmarRespuesta({ ahora: '2026-11-30 10:00:00', datasetId: 52, pregunta: 'x' }, 's');
assert.equal(verificarRespuesta({ marca, pregunta: 'x', ahora: '2026-11-30 11:59:00', secreto: 's' }).datasetId, 52);
assert.equal(verificarRespuesta({ marca, pregunta: 'y', ahora: '2026-11-30 10:01:00', secreto: 's' }).ok, false);
assert.equal(verificarRespuesta({ marca, pregunta: 'x', ahora: '2026-11-30 12:01:00', secreto: 's' }).ok, false);
assert.equal(textoDe('cupo_persona', { limite: 10, hora: '16:00' }), 'Llegaste a las 10 preguntas de esta hora. Datito vuelve a las 16:00. Mientras tanto, el buscador de Datasets sigue andando.');
```

Además: cada texto de `TEXTOS` exacto; `validarPedido` con tipos equivocados en cada campo, `dataset_id` no entero o no positivo, `persona` que no es hex de 32; `validarCambioDeConfig` con un estado desconocido, un límite fuera de rango y un cuerpo vacío (sin cambios); `hashDe` determinístico y de 64 caracteres.
- [ ] **Step 2: Correr `node --test tests/datito-reglas.test.js`** — esperado: FAIL (no existe el módulo).
- [ ] **Step 3: Implementar `services/datitoReglas.js`** con las firmas de arriba. HMAC con `node:crypto` (`createHmac('sha256', secreto)`). La marca es `base64url(JSON {h: ahora, d: datasetId, p: hashDe(pregunta)})` + `.` + firma; la verificación compara con `timingSafeEqual` y mide las 2 h con `ahora` (texto) sin `Date` local: convertir las dos marcas a minutos con aritmética de fechas propia o pasar `ahoraMs` (decisión del implementador, documentada en un comentario).
- [ ] **Step 4: Correr el test** — esperado: PASS.
- [ ] **Step 5: Commit** `feat(datito): reglas del pedido, datos personales, cupos y textos`.

### Task 3: Reglas puras: buscador, candidatos, archivo, filas y salidas del modelo

Spec: secciones 2.3 (pasos 4 a 7) y 3. Modelo: Opus (reglas).

**Files:**
- Modify: `services/datitoReglas.js`
- Create: `tests/datito-buscador.test.js`, `tests/fixtures/datito/catalogo.json` (catálogo inventado de 12 datasets, con recursos)

**Interfaces:**
- Consumes: nada de otras tareas.
- Produces:
  - Un dataset del catálogo: `{ id, slug, titulo, descripcion, area, area_superior, estado, temas: [], ultima_actualizacion, datos_al, proxima_actualizacion, url_portal, etiquetas: [], grupos: [], recursos: [{ id, nombre, formato, url, cargado, columnas: [] }] }`.
  - `SINONIMOS` (la lista de la prueba de viabilidad, ver Step 3), `armarIndice(catalogo) → indice`, `buscar(indice, texto, n = 5) → [{ id, puntaje }]` (ordenados; puntaje ≥ `UMBRAL` = 3).
  - `candidatos({ indice, catalogo, pregunta, memoria, datasetId }) → number[]`: con `datasetId`, solo ese; si no, los `dataset_id` de la memoria que existen en el catálogo (sin repetir, en orden) y después los de `buscar(…, 5)`, sin repetir, hasta 8.
  - `FORMATOS_LEGIBLES = ['CSV','XLSX','GEOJSON']`, `elegirArchivo(recursos, recursoId = null) → recurso | null` (con `recursoId`, ese si es legible; si no, el legible de `cargado` más nuevo).
  - `buscarFilas({ columnas, filas }, textos, tope = 20) → [{ indice, fila }]` (normaliza sin tildes ni mayúsculas; primero las que tienen todos los textos, después las que tienen alguno; en el orden del archivo).
  - `ESQUEMA_ELEGIR` y `ESQUEMA_REDACTAR` (JSON Schema de las salidas de la spec 2.3) y `validarEleccion(salida, { candidatos, catalogo }) → { ok: true, eleccion: { tipo, datasetId, recursoId, buscar, usaMemoria } } | { ok: false }`, `validarRedaccion(salida, cantidadDeFilas) → { ok: true, texto, filas } | { ok: false }`.

- [ ] **Step 1: Escribir los tests** con el catálogo inventado: preguntas con su dataset esperado (por ejemplo «¿Cuántas líneas de colectivo hay?» → el de líneas de transporte, por el sinónimo; «hoteles» → el de hotelería, por el prefijo), un «no está» que no pasa el umbral, `candidatos` con memoria (el id de la memoria primero, aunque el buscador no lo traiga), con un id de memoria que no está en el catálogo (se descarta), con alcance (solo ese) y el tope de 8; `elegirArchivo` (el más nuevo, uno pedido que no es legible, un dataset sin legibles → `null`); `buscarFilas` («todas» antes que «alguna», el tope de 20, tildes); `validarEleccion` con un id fuera de los candidatos, un recurso de otro dataset, un tipo desconocido, `buscar` con más de 5 textos o de más de 60 caracteres y un JSON incompleto, todos `{ ok: false }`; `validarRedaccion` con un texto de más de 700 caracteres o un índice de fila inexistente.
- [ ] **Step 2: Correr `node --test tests/datito-buscador.test.js`** — esperado: FAIL.
- [ ] **Step 3: Implementar.** El algoritmo del buscador es el de la maqueta, que dio 23 de 30 sin sinónimos y 28 de 30 con ellos y los ajustes: `~/rpad-notas/datito-publico/maqueta-datasets/web/js/buscador-maqueta.js` (fuera del repo; leerlo, no copiar los datos), con la referencia `~/rpad-notas/datito-publico/maqueta/referencia-bm25.py` (normalización, palabras vacías, recorte de plurales y vocal final, pesos título ×3, etiquetas ×2, grupos, descripción y nombres de recursos ×1; prefijo de rescate desde 5 letras a mitad de peso; sinónimos). Los esquemas, cerrados (`additionalProperties: false`, todos los campos `required`), compatibles con la salida de forma fija de la API (verificar con la skill `claude-api`).
- [ ] **Step 4: Correr el test** — esperado: PASS.
- [ ] **Step 5: Commit** `feat(datito): buscador, candidatos, archivo, filas y salidas del modelo`.

### Task 4: Bajar y leer los archivos del portal

Spec: sección 3. Modelo: Opus (pedidos salientes y topes).

**Files:**
- Create: `services/datitoArchivos.js`, `tests/datito-archivos.test.js`, `tests/fixtures/datito/` (CSV en UTF-8 con BOM, en Windows-1252, con punto y coma y con comillas; GeoJSON; los XLSX y zips se arman en el test con `exceljs` y `jszip`)
- Modify: `package.json` (`exceljs` y `jszip` en `dependencies`; `npm install`)

**Interfaces:**
- Produces:
  - `TOPES_DE_LECTURA = { bajado: 3 * 1024 * 1024, descomprimido: 15 * 1024 * 1024, filas: 20000, celda: 200, columnas: 30, tiempo: 10000 }`.
  - `class ArchivoNoLegible extends Error` con `motivo` (`'tamano'`, `'tiempo'`, `'host'`, `'formato'`, `'roto'`).
  - `bajarArchivo(url, { base, fetch = globalThis.fetch }) → Promise<Buffer>`: rechaza con `'host'` si el esquema o el host no son los de `base`; `redirect: 'manual'` y sigue a mano hasta 3 redirecciones solo dentro del mismo host; corta al pasar `bajado` (`'tamano'`); `AbortSignal.timeout(10000)` (`'tiempo'`).
  - `leerArchivo({ formato }, buffer) → Promise<{ columnas: string[], filas: string[][] }>`: despacha a `leerCsv(buffer)`, `leerXlsx(buffer)` (todas las hojas: la primera columna es `hoja`; fechas como `AAAA-MM-DD`; números como texto) y `leerGeojson(buffer)` (si el buffer es un zip, junta los `.geojson` de adentro; `properties` sin geometría); encabezados vacíos o repetidos → `columna_N`; celdas cortadas a 200; corta en 20.000 filas o 15 MB descomprimidos (`'tamano'`).

- [ ] **Step 1: Escribir los tests** con `fetch` simulado (patrón de `tests/andino.test.js`, con su `AbortSignal.timeout` real de plazo corto): host ajeno no llega a llamar a `fetch`; una redirección a otro host da `'host'`; 3 MB + 1 byte da `'tamano'`; el tiempo da `'tiempo'`. Lectura: los cuatro CSV dan las mismas columnas y filas; un XLSX de dos hojas con una fecha y un número; un XLSX con la primera fila vacía y encabezados repetidos; un GeoJSON suelto y uno dentro de un zip con dos `.geojson`; un zip de shapefile (sin `.geojson`) da `'formato'`; un CSV de 20.001 filas se corta en 20.000 y uno de más de 15 MB da `'tamano'`.
- [ ] **Step 2: Correr `node --test tests/datito-archivos.test.js`** — esperado: FAIL.
- [ ] **Step 3: Implementar.** CSV con un lector propio (RFC 4180; detecta UTF-8 con o sin BOM y si no es UTF-8 válido decodifica como `windows-1252` con `TextDecoder`; separador por conteo en la primera línea entre `,`, `;` y tabulación). XLSX con el lector por partes de `exceljs` (`stream.xlsx.WorkbookReader`), sin cargar el libro entero. Zips con `jszip`, controlando el tamaño descomprimido antes de leer cada entrada.
- [ ] **Step 4: Correr el test** — esperado: PASS.
- [ ] **Step 5: Commit** `feat(datito): bajar y leer CSV, XLSX y GeoJSON del portal`.

### Task 5: Datos: configuración, cupos, uso, registro, caché y candados

Spec: secciones 3 (caché), 4, 6 y 7. Modelo: Opus (escribe en la base).

**Files:**
- Create: `services/datitoDatos.js`, `tests/datito-datos.test.js` (base `rpad_test_datito_datos`)

**Interfaces:**
- Consumes: las tablas de la Tarea 1; `ventanaDeHora`, `ventanaDeDia` y `hashDe` de la Tarea 2.
- Produces (todas reciben `ahora` cuando escriben una fecha; ninguna usa `NOW()` para una fecha guardada):
  - `leerConfig() → { estado, limites: { persona_hora, conexion_hora, sitio_dia }, limpiezaAt, catalogoAt, cambiadoPor, cambiadoAt }` (sin la fila: `estado: 'apagado'` y los límites por defecto).
  - `guardarConfig(cambios, usuarioId, ahora)`.
  - `usarCupos(cupos, ahora) → { ok: true } | { ok: false, tipo }`, con `cupos = [{ tipo, clave, ventana, limite }]`: en una transacción, lee los tres con `FOR UPDATE`; si alguno está en su límite, no suma nada y devuelve su `tipo`; si no, suma 1 a los tres.
  - `marcarVoto(clave, ahora) → boolean` (true la primera vez; una fila `tipo='voto'` en `datito_cupos`).
  - `sumarUso(fecha, campos)` (suma los campos dados de `datito_uso`), `guardarFallida({ pregunta, motivo, datasetId }, ahora)`, `sumarMostrado(fecha, datasetId)`.
  - `resumen(hoy) → { mes, mesAnterior, masConsultados: [{ dataset_id, titulo, veces }], fallidas: [{ id, creada, pregunta, motivo, dataset_id, titulo }] }` (`mes` y `mesAnterior` con las columnas de `datito_uso` sumadas; los consultados de 30 días; las fallidas de 90 días, más nuevas primero).
  - `borrarFallida(id) → boolean`.
  - `limpiarSiToca(ahora) → boolean`: si `limpieza_at` es de hace menos de 1 h, nada; si no, borra fallidas de más de 90 días, cupos de más de 2 días, la caché de más de 24 h, y anota `limpieza_at`. Antigüedades en SQL (`TIMESTAMPDIFF` contra un `ahora` pasado como parámetro).
  - `leerArchivoGuardado(recursoId, ahora) → { columnas, filas } | null` (con menos de 24 h), `guardarArchivo(recursoId, url, tabla, ahora)` (filas en JSON con `gzip` de `node:zlib`).
  - `leerCatalogoGuardado() → { paquetes: [], leidoAt } `, `guardarCatalogo(paquetes, ahora)` (reemplaza todo en una transacción y anota `catalogo_at`).
  - `conCandado(nombre, espera, fn) → { ocupado: true } | { ocupado: false, resultado }` (`GET_LOCK(?, espera)` en una conexión propia; patrón de `conBloqueo` de `services/notasDigitales.js`).

- [ ] **Step 1: Escribir los tests** contra la base de prueba: la config por defecto y un cambio que anota quién y cuándo; `usarCupos` que deja pasar 10 y frena la 11.ª con `tipo: 'persona'` sin sumar a las otras dos; el voto único; `resumen` con un mes, el anterior, los 30 días y los 90; `limpiarSiToca` con un `ahora` fijo (borra lo vencido, respeta lo de 89 días, no vuelve a correr antes de 1 h); la caché de archivos ida y vuelta y su vencimiento; `conCandado` ocupado desde otra conexión.
- [ ] **Step 2: Correr `node --test tests/datito-datos.test.js`** — esperado: FAIL.
- [ ] **Step 3: Implementar** con consultas parametrizadas y transacciones donde se dijo.
- [ ] **Step 4: Correr el test** — esperado: PASS.
- [ ] **Step 5: Commit** `feat(datito): configuración, cupos, uso, registro y caché`.

### Task 6: El modelo: las dos llamadas a Claude

Spec: sección 2.5. Modelo: Opus.

**Files:**
- Create: `services/datitoModelo.js`, `tests/datito-modelo.test.js`, `tests/dobles/anthropic.js`
- Modify: `package.json` (`@anthropic-ai/sdk`; `npm install`)

**Interfaces:**
- Consumes: `ESQUEMA_ELEGIR`, `ESQUEMA_REDACTAR` de la Tarea 3.
- Produces:
  - `class ModeloNoDisponible extends Error` con `motivo` (`'tiempo'`, `'proveedor'`, `'tope'`, `'negativa'`, `'formato'`).
  - `crearModelo({ apiKey, modelo = 'claude-haiku-5-5', baseURL }) → { elegir(entrada) → Promise<{ salida, uso }>, redactar(entrada) → Promise<{ salida, uso }> }`, con `uso = { tokens_entrada, tokens_salida, tokens_cache_escritura, tokens_cache_lectura }`.
  - `entrada` de `elegir`: `{ pregunta, memoria, candidatos }` (candidatos ya recortados a lo que la spec 2.3.5 dice); de `redactar`: `{ pregunta, memoria, dataset, archivo, columnas, filas }`.
  - `REGLAS_ELEGIR` y `REGLAS_REDACTAR`: el texto de sistema, con las reglas de la spec 2.5 y lo que el modelo tiene que devolver.
  - `tests/dobles/anthropic.js`: `iniciarDobleDeAnthropic() → Promise<{ url, pedidos: [], responder(fn), cerrar() }>`, un servidor HTTP local que contesta `POST /v1/messages` con lo que devuelva `fn(pedido)` (un mensaje con la salida en JSON y `usage`, un error HTTP, una espera larga o `stop_reason: 'refusal'`).

- [ ] **Step 1: Cargar la skill `claude-api`** y leer `typescript/claude-api/README.md`, `tool-use.md` («structured outputs») y `shared/error-codes.md`: el modelo, el esfuerzo bajo, la salida de forma fija, el tope de salida, el tiempo límite por pedido (`timeout`, sin reintentos: `maxRetries: 0`), cómo llega la salida, `stop_reason` y las clases de error del SDK.
- [ ] **Step 2: Escribir los tests** contra el doble: `elegir` manda el modelo, el esfuerzo bajo, el esquema y las reglas, y devuelve la salida parseada y el uso; lo mismo con `redactar`; las preguntas y filas van como datos del mensaje del usuario, no en las reglas; un 529/500 da `'proveedor'`; el 400 «You have reached your specified … API usage limits» da `'tope'`; una espera de más de 15 s (con un plazo de prueba corto) da `'tiempo'`; `stop_reason: 'refusal'` da `'negativa'`; un JSON roto da `'formato'`; se llama una sola vez (sin reintentos).
- [ ] **Step 3: Correr `node --test tests/datito-modelo.test.js`** — esperado: FAIL.
- [ ] **Step 4: Implementar** con el SDK oficial (`new Anthropic({ apiKey, baseURL, timeout: 15000, maxRetries: 0 })`; los nombres exactos de los parámetros, los de la skill).
- [ ] **Step 5: Correr el test** — esperado: PASS.
- [ ] **Step 6: Commit** `feat(datito): las dos llamadas a Claude Haiku`.

### Task 7: La orquestación, el catálogo, las rutas y la API

Spec: secciones 2, 3 (catálogo), 4, 6 y 7. Modelo: Opus (API que escribe en la base, permisos).

**Files:**
- Create: `services/datitoCatalogo.js`, `services/datito.js`, `controllers/datitoController.js`, `tests/datito-api.test.js` (base `rpad_test_datito_api`), `tests/dobles/portal.js`
- Modify: `routes/index.js`, `middleware/rateLimit.js` (`limiteDatito`), `tests/permisos.test.js` (`RUTAS_SOLO_ADMIN` y las públicas), `.env.example`

**Interfaces:**
- Consumes: Tareas 2 a 6.
- Produces:
  - `catalogoDeDatito({ ahora, base, fetch }) → Promise<{ catalogo, indice }>`: los datasets activos del RPAD unidos por slug con `leerCatalogoGuardado()`; si `catalogo_at` tiene más de 24 h, refresca con un `package_search?rows=1000` dentro de `conCandado('rpad_datito_catalogo', 0, …)` (ocupado o con error: usa lo guardado; sin nada guardado, los datasets sin recursos).
  - `responderPregunta({ pedido, esAdmin, ip, ahora }, deps) → Promise<{ status, cuerpo }>`, con `deps = { datos, catalogo, archivos, modelo, secreto, hayClave }` (la configuración la lee de `datos.leerConfig()`): el recorrido de la spec 2.3, pasos 1 a 9, con los textos de `textoDe` y el cuerpo 200 `{ tipo, texto, redactado_por_ia, sigue_con, dataset, archivo, filas, parecidos, cupo, respuesta_id }`.
  - `registrarVoto({ respuesta_id, pregunta, util, ahora }, deps) → Promise<{ status, cuerpo }>`.
  - Rutas:

```js
router.get('/datito/estado', sesionOpcional, estadoDeDatito);
router.post('/datito/preguntar', limiteDatito, sesionOpcional, preguntarADatito);
router.post('/datito/sirvio', limiteDatito, votarRespuesta);
router.get('/datito/config', authMiddleware, adminOnly, leerConfigDeDatito);
router.put('/datito/config', authMiddleware, adminOnly, cambiarConfigDeDatito);
router.delete('/datito/fallidas/:id', authMiddleware, adminOnly, borrarFallidaDeDatito);
```

  - `limiteDatito`: express-rate-limit, 30 por minuto por IP, `handler` con `{ success: false, error }` y 429.
  - `GET /datito/estado` → `{ disponible, limites? }`; `GET /datito/config` → `{ estado, limites, hay_clave, cambiado_por, cambiado_at, resumen }` (nunca la clave).
  - Cada controlador de `/datito/*` llama a `limpiarSiToca(ahoraArgentina())` sin esperar su resultado para responder, y un error de la limpieza solo va a la consola.
  - `dataset_id` del alcance inexistente o inactivo: 404 `'No existe ese dataset.'`; `DELETE` con un id inválido o inexistente: 404 `'No existe esa pregunta.'`.

- [ ] **Step 1: Escribir los tests de API** con `iniciarServidor({ env: { DB_NAME, ANTHROPIC_API_KEY: 'clave-de-prueba', ANTHROPIC_BASE_URL: doble.url, DATITO_PORTAL_URL: portal.url } })`, un servidor sin `ANTHROPIC_API_KEY` y `tests/dobles/portal.js` (`iniciarPortalFalso({ paquetes, archivos }) → { url, pedidos, cerrar }`, que contesta `package_search` y sirve los archivos inventados). Casos: todos los de la spec 10 «API», más los del Review Focus de esta tarea (el portal que nunca respondió y sin catálogo guardado: un `filas` pasa a `dataset` sin archivo). Verificar en la base lo guardado (la fallida tapada, ninguna fila para `fuera_de_tema`, los mostrados, el uso con los tokens del doble) y en el doble que la pregunta de más no llegó.
- [ ] **Step 2: Sumar las rutas a `tests/permisos.test.js`**: las tres de configuración en `RUTAS_SOLO_ADMIN`; las públicas, en la lista que corresponda, con su resultado sin sesión.
- [ ] **Step 3: Correr `node --test tests/datito-api.test.js`** (con «CONTENEDOR LIBRE») — esperado: FAIL.
- [ ] **Step 4: Implementar** `datitoCatalogo.js`, `datito.js`, el controlador (mensajes fijos de 500 por operación), `limiteDatito` y las rutas. `ip` = `req.ip` (ya con `trust proxy`); `secreto` = `JWT_SECRET`; `hayClave` = `Boolean(process.env.ANTHROPIC_API_KEY)` leído en cada pedido. `.env.example`: `ANTHROPIC_API_KEY=` (vacía, con el comentario «la carga el usuario; sin ella Datito está apagado»), `DATITO_MODELO=` y `DATITO_PORTAL_URL=` comentadas.
- [ ] **Step 5: Correr `node --test tests/datito-api.test.js tests/permisos.test.js`** — esperado: PASS.
- [ ] **Step 6: Commit** `feat(datito): la API de Datito`.

### Task 8: El panel en Datasets y en el detalle

Spec: sección 1 completa y la forma A de la maqueta (`~/rpad-notas/datito-publico/maqueta-datasets/web/`, fuera del repo: `js/datito-maqueta.js` y `css/datito-maqueta.css` como referencia visual; las capturas en `maqueta-datasets/capturas/A-*`). Modelo: Opus (formulario).

**Files:**
- Create: `public/js/datito.js`, `public/css/datito.css`, `public/img/datito-logo.svg` (copia de `~/Downloads/datito.svg`, el logo del usuario), `public/img/datito-logo-recortado.svg` (el mismo, con `viewBox="74 12 1102 460"`), `tests/datito-frontend.test.js`
- Modify: `public/datasets.html` (el `<link>` de `css/datito.css`, el `<script>` de `js/datito.js` después de `api.js`, y los contenedores: `#datito-llamado` debajo de `.herramientas`, `#datito-vacio` dentro de `#empty-state`, ocultos), `public/dataset.html` (el `<link>`, el `<script>` y `#datito-detalle` dentro de `#dataset-cabeza`), `tests/paginas.test.js` (`VERSION_DATITO` y `VERSION_DATITO_CSS`, y el par de cada página en la lista de scripts)

**Interfaces:**
- Consumes: la API de la Tarea 7.
- Produces (puras, sin DOM; en un `vm` con el `api.js` real):
  - `htmlDeRespuesta(respuesta) → string` (la tarjeta de la spec 1 «Cada respuesta», con «Redactado con inteligencia artificial» solo si `redactado_por_ia`, «Sigo con» si `sigue_con`, el dataset, el archivo, las filas y «¿Te sirvió?»);
  - `htmlDeFilas({ columnas, filas }) → string`;
  - `htmlDeBienvenida({ alcance }) → string` (sin preguntas armadas);
  - `textoDelCupo({ quedan, limite, vuelve_a }) → string | null` (null antes de la 8.ª);
  - `memoriaParaEnviar(turnos) → [{ pregunta, respuesta, dataset_id }]` (los últimos 3, recortados a los topes);
  - `ISOTIPO` (el SVG en línea del globo con el gráfico, sacado del logo);
  - `TEXTOS_DEL_PANEL`: la bienvenida, los avisos fijos y el de «Cómo usamos tus preguntas», copiados **textualmente** de la spec 1 y 6 (el de privacidad lo revisa el usuario antes de desplegar).

- [ ] **Step 1: Escribir los tests** en el `vm` (patrón de `tests/publico-frontend.test.js`): el script se carga sin DOM; cada función de arriba con su HTML esperado; el escapado de todo texto del servidor (también `title` y `aria-label`); los enlaces que no son `https://` no salen; `htmlDeBienvenida` no tiene botones de preguntas; `textoDelCupo` con 7, 8 y 10 usadas; `memoriaParaEnviar` con 5 turnos. Y con un DOM falso mínimo: dos envíos seguidos mandan un solo pedido y el botón queda deshabilitado hasta la respuesta (Review Focus). En `paginas.test.js`: los dos scripts y la hoja con su versión, una sola vez, el script después de `api.js`, y sin `ad-`.
- [ ] **Step 2: Correr `node --test tests/datito-frontend.test.js tests/paginas.test.js`** — esperado: FAIL.
- [ ] **Step 3: Implementar** `datito.js` (al cargarse solo declara y engancha `DOMContentLoaded`; pide `GET /api/datito/estado` con `fetch` propio y el JWT si hay sesión; sin `disponible` no dibuja nada; el id de persona en `localStorage` con `try/catch`; el diálogo, el foco, Esc, `aria-live`, el cupo y la memoria; en el detalle toma el `id` de la dirección y el título de `#dataset-titulo`; «Ir al buscador» cierra y enfoca `#search`) y `datito.css` (tokens de `main.css` y `publico.css`, prefijo `dt-`, 390 px sin scroll horizontal, `prefers-reduced-motion`).
- [ ] **Step 4: Correr los tests** — esperado: PASS.
- [ ] **Step 5: Mirarlo en el navegador** con el servidor local apuntando a los dobles (estado `publico` puesto a mano en la base de prueba): Datasets cerrado y abierto, una respuesta con filas, el límite, el detalle; a 1280 y a 390 px. Comparar con las capturas de la maqueta.
- [ ] **Step 6: Commit** `feat(datito): el panel en Datasets y en el detalle`.

### Task 9: La pestaña Configuración → Datito

Spec: sección 7. Modelo: Opus (formulario y permisos).

**Files:**
- Create: `public/js/datito-config.js`, `tests/datito-config-frontend.test.js`
- Modify: `public/configuracion.html` (la quinta pestaña `data-vista="datito"`, `#vista-datito` y sus estilos en el `<style>` de la página; el `<script>` de `datito-config.js` después de `feriados.js`), `public/js/usuarios.js` (`VISTAS` suma `'datito'`; `mostrarVista('datito')` llama a `cargarDatito()` si existe), `tests/paginas.test.js` (`VERSION_DATITO_CONFIG`; sube `VERSION_PANTALLAS` y su `?v=`)

**Interfaces:**
- Consumes: `GET/PUT /api/datito/config` y `DELETE /api/datito/fallidas/:id` (Tarea 7).
- Produces (puras): `htmlDelEstado(config) → string`, `htmlDelResumen(resumen) → string` (con «Estimado, sin impuestos. El gasto real está en la Consola de Anthropic.»), `htmlDeFallidas(fallidas) → string`, `leerLimites(valores) → { ok, limites } | { ok: false, campo, mensaje }` (la copia mínima de los rangos, atada por un test de paridad con `RANGOS` del servidor); `cargarDatito()` (DOM).

- [ ] **Step 1: Escribir los tests** en el `vm`: cada HTML con sus textos de la spec 7, «La clave de la API está cargada» y «Falta la clave…», un `no_esta` con dataset («No estaba en <dataset>»), el escapado, `leerLimites` en los bordes de cada rango, la paridad con `RANGOS`; en `paginas.test.js`, la pestaña nueva, el script y las versiones.
- [ ] **Step 2: Correr `node --test tests/datito-config-frontend.test.js tests/paginas.test.js`** — esperado: FAIL.
- [ ] **Step 3: Implementar.** Guardar deshabilita su botón hasta la respuesta; el cuerpo del PUT manda solo lo que cambió; «Borrar» pide confirmación y borra en el momento; los errores con `showToast` (escapados por quien llama).
- [ ] **Step 4: Correr los tests** — esperado: PASS.
- [ ] **Step 5: Mirarlo en el navegador** como admin, como editor (la ve) y sin sesión (no entra a Configuración).
- [ ] **Step 6: Commit** `feat(datito): la pestaña Configuración → Datito`.

### Task 10: Los documentos

Spec: sección 9 («Documentos»). Modelo: Sonnet.

**Files:**
- Create: `docs/temas/datito.md`, `.claude/rules/datito.md` (ruta protegida: pide permiso)
- Modify: `CLAUDE.md` (fila del mapa, variables `ANTHROPIC_API_KEY`, `DATITO_MODELO` y `DATITO_PORTAL_URL`, y la estructura), `docs/temas/frontend.md` (la hoja propia y los dos scripts), `docs/temas/configuracion.md` (la pestaña, con puntero), `docs/temas/despliegue.md` (fila 42 con `migracion-datito.sql` / `rollback-datito.sql` y su cuarta columna; «Run NPM Install»; la variable), `docs/temas/base-de-datos.md` (si la Tarea 1 no lo dejó)

- [ ] **Step 1: Escribir `docs/temas/datito.md`**: lo vigente, un renglón por oración, con «Archivos», las siete tablas (el detalle que no entró en `base-de-datos.md`), el recorrido, los límites con su motivo, lo que se guarda y el borrado, la pestaña, las variables y los tests. Sin historia de entregas.
- [ ] **Step 2: Sumar la regla** `.claude/rules/datito.md` con los globs `services/datito*.js`, `controllers/datitoController.js`, `public/js/datito*.js` y `public/css/datito.css`, que manda a leer `docs/temas/datito.md`.
- [ ] **Step 3: Correr `node --test tests/documentos.test.js`** — esperado: PASS (topes de tamaño y de renglón; `CLAUDE.md` está en 26 KB de 30).
- [ ] **Step 4: Commit** `docs(datito): el tema Datito`.

### Task 11: La prueba con Haiku de verdad y el cierre

Modelo: Opus para la prueba; Fable 5.2 en esfuerzo alto para la revisión de la rama.

- [ ] **Step 1: La suite completa** (`npm test`, con «CONTENEDOR LIBRE») — esperado: todo en verde, con la cuenta de tests de main más los nuevos.
- [ ] **Step 2: La prueba a mano** con la clave de «Datito pruebas», que el usuario carga en el `.env` local (nunca por el chat): el servidor local con `DATITO_PORTAL_URL` por defecto (el portal real, solo GET), el estado en `piloto` y una sesión de administración; las 8 preguntas de la maqueta, anotando cada respuesta, los tokens y el gasto estimado en `~/rpad-notas/datito-publico/prueba-haiku.md` (sin nombres de personas en la nota). Si alguna respuesta inventa, ajustar las reglas del modelo (Tarea 6) y repetir.
- [ ] **Step 3: La revisión final de toda la rama con Fable 5.2, esfuerzo alto**; corregir lo que encuentre y volver a revisar.
- [ ] **Step 4: Merge en main y push** si todo da bien; el kit `~/rpad-kits/RPAD-deploy-datito-en-datasets/` contra el último commit desplegado (99f74ab o el de la fila), con `PASOS.txt`: la migración, los archivos, «Run NPM Install», la variable `ANTHROPIC_API_KEY` (la carga el usuario), Restart, fuera de los horarios de las corridas, y prender Piloto desde Configuración → Datito.

# Datito en Datasets, entrega 2: las fichas de los archivos y las cuentas — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que Datito responda cuentas (contar, sumar, promediar, el mayor y el menor, por categoría y porcentaje) sobre los archivos con ficha revisada, con la cifra puesta por el código y «Cómo lo calculé», y una pestaña Configuración → «Fichas de Datito» donde administración revisa la ficha de cada archivo.

**Architecture:** dos módulos puros nuevos, `services/datitoFichas.js` (la forma de un archivo, el borrador, validar la ficha, las tablas, la vista, el hermano y el gemelo) y `services/datitoCuentas.js` (leer números, filtrar, calcular, validar el plan y la frase, formatear y armar «Cómo lo calculé»).
La orquestación (`services/datito.js`) suma el recorrido de una cuenta (la segunda llamada pasa a ser `plantear`) y abrir o guardar una ficha; `datitoModelo.js` suma `plantear` y `proponer`.
El navegador: `public/js/datito.js` dibuja la cuenta; `public/js/datito-config.js` suma el renglón «Cuentas» y dos renglones de «El mes»; `public/js/datito-fichas.js` (nuevo) arma la sexta pestaña.

**Tech Stack:** Node 22, Express 4 (ES Modules), mysql2/promise, `@anthropic-ai/sdk` 1.13.0 (ya instalado), `node:test`, vanilla JS. Sin dependencias nuevas.

**Spec:** `docs/superpowers/specs/2026-12-01-datito-fichas-y-cuentas-design.md` (aprobada el 01/12/2026). Cada tarea se lee junto con la sección de la spec que cita. El contrato de la entrega 1 sigue en `docs/temas/datito.md`.

## Global Constraints

- Leer antes de tocar: `CLAUDE.md`, `docs/temas/datito.md`, `.claude/rules/datito.md` y, según lo que se toque, `docs/temas/frontend.md`, `configuracion.md`, `base-de-datos.md` y `despliegue.md`. Un subagente en otro worktree no recibe `.claude/rules/`: van en su brief.
- No romper nada de lo implementado: la suite completa (`npm test`, ~4 min, en segundo plano) antes y después de cada tarea que toque la base o la API; compatibilidad hacia atrás (una pestaña con la página anterior manda el cuerpo de antes; lo nuevo solo se activa con el `true` literal).
- Una sola suite por contenedor; nunca `docker compose` desde un worktree; nunca `down -v`. La base compartida `datospublicos_mcr_rpad` es de solo lectura: la migración la corre la coordinadora (`local_e7d7604b-f7e1-46e9-9f36-ba3f80b7ac0b`, por SendMessage) con respaldo.
- Las cifras las calcula siempre el código; el modelo elige y escribe la frase con huecos. Ninguna cifra, fecha ni nombre de fila sale del modelo.
- El servidor arma todos los textos de una respuesta y de la pestaña (`texto`, `textos`, `cupo.aviso`, `cuenta.como`, los motivos, la vista de la ficha): el navegador los imprime tal cual, escapados con `Utils.escapeHtml` (un número con `String`).
- Los tests nunca llaman a la API real ni al portal real: `clave-de-prueba`, el doble `tests/dobles/anthropic.js` y el portal falso `tests/dobles/portal.js`. Los archivos de prueba son inventados, con nombres y cifras inventados (repo público).
- Los topes de lectura de `services/datitoArchivos.js` no cambian.
- Las cuentas nacen apagadas (`datito_config.cuentas = 'apagadas'`).
- Topes que fija la spec: hasta 10 grupos; hasta 5 filtros de hasta 10 valores; hasta 40 valores por Categoría (de hasta 60 caracteres) hacia `plantear`; 3 ejemplos por columna hacia `proponer`; frase de hasta 300 caracteres; textos de la ficha de hasta 120 («Qué es», 200; aclaración, 300), contados con `Array.from`; hasta 10 reglas por tabla; control automático: más de 1 de cada 10 filas con dato sin número → «Para revisar».
- Cifras en es-AR: punto de miles, coma decimal; porcentajes con un decimal y « %»; lo demás hasta 2 decimales sin ceros de más; montos redondeados a centavos.
- Fechas de negocio con `hoyArgentina()` / `ahoraArgentina()`; antigüedades en SQL; sin `Date` local en las reglas puras.
- Respuestas `{ success, data?, error? }`; un 500 con mensaje fijo por operación; un id inválido o inexistente, 404 en JSON.
- Lenguaje neutro (nunca «tardanza», «demora», «atraso», «sin respuesta», «sin entregar», «no mandó»); «de el» → «del»; rioplatense con «vos».
- Navegador: `<script src>` a secas; cada `?v=` subido con su constante de `tests/paginas.test.js` (el número siguiente al más alto, **20261242**); ningún nombre de clase o id con `ad-`; prefijos `dt-` (panel), `dc-` (Datito en Configuración), `df-` (lo que arma `datito-fichas.js`); foco visible, 4,5:1, el color nunca es lo único que distingue, `prefers-reduced-motion`.
- Repo público: antes de cada commit, buscar en el diff las palabras de los usernames y nombres de la tabla `usuarios` de la base local; ningún dato ni cifra de producción.
- Cada tarea termina con su commit y push de la rama (cortes de luz).

## Review Focus

- Un XLSX de una hoja y su CSV gemelo: la misma forma (la columna fija `hoja` no cuenta, el nombre de la hoja no se compara), y la cuenta se hace con el XLSX revisado aunque el modelo eligiera el CSV (tests en las Tareas 3 y 7).
- Un valor de filtro escrito distinto del archivo («Policía » contra «policia», «SI» contra «Si»): entra igual; uno que no está en la columna da «ninguna fila cumple», no un plan inválido (test en la Tarea 4).
- El portal reemplaza el archivo mientras alguien revisa la ficha: el PUT con la forma vieja da 409 y no guarda (test en la Tarea 8).
- El plan nombra una columna de otra tabla, con otras mayúsculas o que no existe: plan inválido → el respaldo, un error más, y nada se calcula (tests en las Tareas 4 y 7).
- Números escritos de todas las formas en un CSV: «1.234» con formato `coma` es 1234 y con `punto` es 1,234; «$ 1.234,56», «12,5%», «-1.234,5», «−5» (signo menos), « 7 » (espacios) y «1.234.567» (dos puntos con formato `punto`: sin número) (test en la Tarea 4).

---

### Task 1: Las tablas

Spec: sección 6.1. Modelo: Opus, esfuerzo extra (migración).

**Files:**
- Create: `database/updates/migracion-datito-cuentas.sql`, `database/updates/rollback-datito-cuentas.sql`
- Modify: `database/schema.sql` (al final, junto a las de Datito), `tests/schema.test.js` (`TOTAL_DE_TABLAS` 66 → 67 y lo de abajo), `docs/temas/base-de-datos.md` (la cuenta a 67 y el puntero), `docs/temas/despliegue.md` (la fila 43 de la tabla de migraciones)

**Interfaces:**
- Produces:

| Tabla | Cambio |
|---|---|
| `datito_fichas` (nueva) | `recurso_id VARCHAR(64) NOT NULL` PK; `dataset_id INT NOT NULL` FK → `datasets(id)` `ON DELETE CASCADE`, con índice; `estado ENUM('sin_revisar','para_revisar','revisada') NOT NULL DEFAULT 'sin_revisar'`; `motivo VARCHAR(300) NULL`; `ficha MEDIUMTEXT NOT NULL` (JSON); `forma TEXT NOT NULL` (JSON); `propuesta_ia TINYINT(1) NOT NULL DEFAULT 0`; `copiada_de VARCHAR(64) NULL`; `revisada_por INT NULL` y `cambiada_por INT NULL` FK → `usuarios(id)` `ON DELETE SET NULL`; `revisada_at DATETIME NULL`; `cambiada_at DATETIME NULL`; `creada_at DATETIME NOT NULL` |
| `datito_config` | `cuentas ENUM('apagadas','piloto','publicas') NOT NULL DEFAULT 'apagadas'`, después de `estado` |
| `datito_uso` | `cuentas INT NOT NULL DEFAULT 0` y `cuentas_sin_ficha INT NOT NULL DEFAULT 0`, después de `votos_si` |
| `datito_fallidas` | `recurso_id VARCHAR(64) NULL`, después de `dataset_id`, con índice (las pedidas se cuentan por archivo) |

- [ ] **Step 1: Escribir los tests de `tests/schema.test.js`.** `TOTAL_DE_TABLAS = 67`; en el `describe` de las tablas de Datito, un `it` por cambio (columnas, tipos, defaults, claves, FK, índices), con el patrón de los `it` existentes; la fila 1 de `datito_config` con `cuentas = 'apagadas'`; la migración pegable en phpMyAdmin (sin `USE`, `DELIMITER`, `DROP`, `RENAME` ni `CHECK`), repetible (dos corridas en una base de prueba no fallan ni pisan un `cuentas` ya cambiado: los `ADD COLUMN IF NOT EXISTS` y `CREATE TABLE IF NOT EXISTS` de MariaDB) y el rollback que deja todo como en e631510.
- [ ] **Step 2: Correr `node --test tests/schema.test.js`** — esperado: FAIL (falta la tabla y las columnas).
- [ ] **Step 3: Escribir la migración** con la cabecera de siempre (título, spec, «Solo agrega», «ORDEN: correr ANTES de subir el código nuevo, después de `migracion-datito.sql`», «Se puede volver a correr», «Para deshacer: rollback-datito-cuentas.sql»), `SET NAMES utf8mb4;`, y la consulta de verificación comentada. El rollback: `DROP TABLE IF EXISTS datito_fichas` y los `DROP COLUMN IF EXISTS` (y el índice) de las tres tablas, con su cabecera («se pierden las fichas: exportarlas antes; antes, los archivos anteriores y Restart»). Lo mismo en `schema.sql`.
- [ ] **Step 4: Pedirle a la coordinadora que corra la migración en la base compartida**, con respaldo; esperar su confirmación y «CONTENEDOR LIBRE».
- [ ] **Step 5: Correr `node --test tests/schema.test.js`** y la suite completa — esperado: PASS.
- [ ] **Step 6: Los documentos de la tarea**: `base-de-datos.md` (67 tablas; «Datito: ocho tablas, descriptas en `datito.md` y `datito-cuentas.md`») y la fila 43 de `despliegue.md` (la migración, sin «Run NPM Install»: no hay paquetes nuevos; las cuentas nacen apagadas).
- [ ] **Step 7: Commit** `feat(datito): las tablas de las fichas y las cuentas`.

### Task 2: El lector, la caché y el desempate

Spec: sección 7. Modelo: Opus, esfuerzo extra (el lector cuida la memoria del hosting).

**Files:**
- Modify: `services/datitoArchivos.js`, `services/datitoDatos.js` (`guardarArchivo`, `leerArchivoGuardado`), `services/datitoReglas.js` (`elegirArchivo`), `services/datito.js` (`masNuevoPrimero`)
- Test: `tests/datito-archivos.test.js`, `tests/datito-datos.test.js`, `tests/datito-buscador.test.js`, `tests/datito-api.test.js` (el orden de los archivos de un candidato)

**Interfaces:**
- Produces:
  - `leerArchivo(recurso, buffer)` y los tres lectores devuelven `{ columnas, filas, cortado, cortado_filas, cortado_columnas, fuentes }`: `cortado === (cortado_filas || cortado_columnas)`; `fuentes` es `[{ nombre: string|null, columnas: string[] }]`, una por hoja de un XLSX, por `.geojson` de un zip y una sola (`nombre: null`) para un CSV o un GeoJSON suelto, con los nombres de columna como quedaron en la tabla (sin la fija), en el orden en que aparecen.
  - Un zip de GeoJSON suma la columna fija `capa` (primera, como `hoja` en un XLSX) con el nombre del archivo de adentro sin carpetas; el nombre `capa` queda reservado como `hoja` (un encabezado así pasa a `columna_N`). Un GeoJSON suelto no la tiene.
  - `VERSION_DE_LA_CACHE = 2` en `datitoDatos.js`: `guardarArchivo` la guarda dentro de lo comprimido (`{ version, filas, cortado_filas, cortado_columnas, fuentes }`) y `leerArchivoGuardado` devuelve null si la versión no es 2 (una fila de antes se vuelve a leer). Devuelve la forma completa del lector.
  - `elegirArchivo(recursos, recursoId)` y `masNuevoPrimero`: con el mismo `cargado`, el año más nuevo del nombre (`/(?<!\d)(19|20)\d\d(?!\d)/g`, el mayor; sin año, el más viejo); con el mismo, el orden del portal. Exportar `anioDelNombre(nombre) → number|null` de `datitoReglas.js`.
- [ ] **Step 1: Escribir los tests.** Lector: un CSV da `fuentes: [{ nombre: null, columnas }]` y los dos cortados en false; uno de 20.001 filas da `cortado_filas: true`, `cortado_columnas: false`; uno de 31 columnas con dato da lo contrario; un XLSX de dos hojas con columnas distintas da sus dos fuentes; un zip con dos `.geojson` da `capa` en cada fila y dos fuentes; un `.geojson` con una propiedad llamada `capa` la pasa a `columna_N`. Caché: guardar y leer devuelve lo mismo, con `fuentes`; una fila escrita sin `version` (con el formato de hoy) da null. Desempate:

```js
const r = (id, nombre, cargado, formato = 'XLSX') => ({ id, nombre, cargado, formato, url: 'u', columnas: [] });
assert.equal(elegirArchivo([r('a', 'Consulados 2021 - Listado', '2025-03-10'), r('b', 'Consulados 2025 - Listado', '2025-03-10')]).id, 'b');
assert.equal(elegirArchivo([r('x', 'Paradas 2023', '2025-09-28', 'XLSX'), r('c', 'Paradas 2023', '2025-09-28', 'CSV')]).id, 'x');
assert.equal(elegirArchivo([r('v', 'Listado 2026', '2025-01-01'), r('n', 'Listado 2020', '2025-06-01')]).id, 'n'); // el día manda
assert.equal(anioDelNombre('Elecciones 1995 y 2023'), 2023);
assert.equal(anioDelNombre('Código 120250'), null);
```

- [ ] **Step 2: Correr los cuatro archivos de test** — esperado: FAIL.
- [ ] **Step 3: Implementar.** `nuevaTabla` lleva los dos cortados por separado y `fuentes`; `leerGeojson` registra cada capa con `capa` como fija. `buscarFilas` y la llamada 2 de `filas` no cambian: `capa` es una columna más.
- [ ] **Step 4: Correr los tests** y la suite completa — esperado: PASS (los tests de la entrega 1 que comparan `{ columnas, filas, cortado }` se actualizan a la forma nueva, sin cambiar lo que comprueban).
- [ ] **Step 5: Commit** `feat(datito): el lector separa los cortes, nombra las capas y cuenta sus fuentes; desempate por el año del nombre`.

### Task 3: Las fichas (puro)

Spec: secciones 2 y 6.2. Modelo: Opus, esfuerzo extra (reglas).

**Files:**
- Create: `services/datitoFichas.js`, `tests/datito-fichas.test.js`, `tests/fixtures/datito/fichas/` (tablas inventadas en JSON con la forma de los archivos reales: una serie `AAAA-MM`; un plantel con 14 fechas de corte y 5 jurisdicciones; un libro con «Aviso», «Ingresos» con `nivel` y «Total general», tres hojas de gastos con las mismas columnas, un consolidado y «Diccionario»; un zip con 3 capas por línea y una que las junta; un listado con «Si»/«SI», `id`, `latitud`, `telefono`)

**Interfaces:**
- Consumes: la tabla de la Tarea 2 (`{ columnas, filas, fuentes, … }`).
- Produces (todas puras):
  - `forma = { hojas: [{ nombre: string|null, columnas: string[] }] }`; `formaDe(tabla) → forma` (de `tabla.fuentes`); `mismaForma(a, b) → boolean` (misma cantidad de hojas, cada una en su lugar con las mismas columnas en el mismo orden; los nombres no se comparan); `motivoDelCambio(antes, ahora) → string` («Cambió: columna nueva X; ya no está Y; hoja nueva Z», con «y N cambios más» pasados 3; hasta 300 caracteres).
  - La ficha, `version: 1`:

```js
{
  version: 1,
  entran: [0, 2],                       // los lugares de las hojas que entran, en forma.hojas
  tablas: [{
    hojas: [0],                         // hojas que entran con las mismas columnas
    cada_fila: { una, varias, origen },  // origen: 'ia' | null
    se_cuenta: { tipo: 'filas' | 'distintos', columna: string|null, una, varias, origen },
    columna_nombre: string|null,
    fecha: null | { tipo: 'columna', columna } | { tipo: 'anio_mes', anio, mes: string|null },
    reglas: [{ columna, condicion: 'es' | 'no_es' | 'contiene' | 'vacia', valor }],
    columnas: [{ nombre, tipo: 'texto'|'categoria'|'numero'|'fecha'|'codigo',
                 se_suma: 'si'|'no_fechas'|'no_promedio'|null, unidad: string|null, unidad_origen: 'ia'|null,
                 formato: 'punto'|'coma'|null, se_filtra_siempre: boolean,
                 que_es: string|null, que_es_origen: 'ia'|'diccionario'|null }],
    aclaracion: string|null
  }]
}
```

  - `agruparTablas(forma, entran) → number[][]` (las hojas que entran con las mismas columnas, en el orden de la forma).
  - `armarBorrador({ tabla, forma }) → ficha` (sin IA; spec 2.2).
  - `aplicarPropuesta(ficha, propuesta) → ficha`: copia `cada_fila`, `se_cuenta` (una y varias), `que_es` y `unidad` de la salida validada de `proponer` (Tarea 6) con `origen: 'ia'`, solo donde el borrador tiene el valor por defecto.
  - `TOPES_DE_LA_FICHA = { texto: 120, que_es: 200, aclaracion: 300, reglas: 10 }` y `MENSAJES_DE_LA_FICHA` (un mensaje fijo por error de campo); `validarFicha(cuerpo, forma) → { ok: true, ficha } | { ok: false, errores: [{ campo, mensaje }] }` (`campo` como `tablas.0.columnas.3.unidad`). Normaliza: recorta, `''` → null.
  - `limpiarOrigenes(ficha) → ficha` (al marcarla revisada).
  - `vistaDeLaFicha({ tabla, forma, ficha }) → { hojas: [{ nombre, filas, columnas: [{ nombre, ejemplos: string[3], valores: [{ valor, cantidad }] }] }], avisos: string[] }` (los valores, hasta 40, juntados sin tildes ni mayúsculas, con el más frecuente de sus escrituras; el aviso de una hoja que repite a otras, spec 2.1).
  - `fichaParaPlantear({ tabla, ficha }) → objeto` (spec 3.4; las fechas con su primero y su último).
  - `fichaParaProponer({ tabla, ficha }) → objeto` (spec 3.5: 3 ejemplos por columna).
  - `hermanoParaCopiar({ recurso, forma, fichas }) → { recurso_id, ficha } | null` (`fichas`: las revisadas del mismo dataset con su `forma` y su `cargado`; la de carga más nueva con la misma forma).
  - `esGemelo(a, b) → boolean` (mismo nombre sin tildes, mayúsculas ni espacios de más, otro formato).
- [ ] **Step 1: Escribir los tests** sobre las tablas inventadas: el borrador de cada una (tipos: `anio`, `id`, `latitud`, `telefono` como Código; `pasajeros_totales` Número que se suma; las hojas «Aviso» y «Diccionario» fuera; la regla `nivel contiene total`; en el zip, solo entra la capa que junta; los «Qué es» del Diccionario con `que_es_origen: 'diccionario'`; un CSV con «1.234,56» da `formato: 'coma'`); `agruparTablas` con las tres hojas de gastos en una tabla y el consolidado en otra si entran; `mismaForma` con el gemelo (verdadero), con la hoja renombrada «2026» → «2027» (verdadero) y con una columna nueva (falso, y su motivo); `validarFicha` en cada borde (121 caracteres; 11 reglas; una columna que no está en su tabla; una hoja fuera de la forma; dos tablas con la misma hoja; un `tipo` fuera de la lista: un error por campo, con el mensaje fijo); `hermanoParaCopiar` con dos hermanos de la misma forma (el más nuevo) y con ninguno; `esGemelo`.
- [ ] **Step 2: Correr `node --test tests/datito-fichas.test.js`** — esperado: FAIL.
- [ ] **Step 3: Implementar** con las firmas de arriba. Sin pool ni `Date`.
- [ ] **Step 4: Correr el test** — esperado: PASS.
- [ ] **Step 5: Commit** `feat(datito): la ficha de un archivo: forma, borrador y validación`.

### Task 4: Las cuentas (puro)

Spec: secciones 3.3 y 3.4 (la validación) y 5. Modelo: Opus, esfuerzo extra (reglas).

**Files:**
- Create: `services/datitoCuentas.js`, `tests/datito-cuentas.test.js`

**Interfaces:**
- Consumes: la ficha y `fichaParaPlantear` de la Tarea 3; la tabla de la Tarea 2.
- Produces (todas puras):
  - `OPERACIONES = ['contar','sumar','promediar','mayor','menor','porcentaje']`, `TOPES_DE_LA_CUENTA = { grupos: 10, filtros: 5, valores: 10, frase: 300 }`, `UMBRAL_SIN_NUMERO = 0.1`.
  - `plan = { tabla, operacion, columna, agrupar_por, filtros: [{ columna, valores }], fecha: { anio, mes } | null, porcentaje_de: { columna, valores } | null, frase }` (la salida de `plantear`).
  - `ESQUEMA_PLANTEAR` (objeto cerrado, todos los campos en `required`, sin topes de largo: van en la descripción; verificarlo con `problemasDelEsquema` de `tests/datito-buscador.test.js`).
  - `validarPlan(salida, ficha) → { ok: true, plan } | { ok: false }` (spec 3.4; la columna `hoja` o `capa` vale como Categoría en una tabla de varias hojas).
  - `validarFrase(frase, { pregunta, plan }) → boolean` (huecos permitidos: `{resultado}` obligatorio salvo por categoría, `{fecha}`, `{fila}`; los números sueltos solo si están en la pregunta o en los valores de los filtros).
  - `leerNumero(texto, formato) → { valor: number } | 'sin_dato' | 'sin_numero'` (`''` y `'-'` son `'sin_dato'`).
  - `calcularCuenta({ tabla, ficha, plan }) → resultado`, donde `resultado` es uno de:
    - `{ tipo: 'numero', valor, fila: string|null, fecha: string|null, n?, m?, filas }`
    - `{ tipo: 'grupos', grupos: [{ nombre, valor }], resto: { cantidad, valor } | null, fecha: string|null, filas }`
    - `{ tipo: 'ninguna', filas }`
    - `{ tipo: 'falta_filtro', columna, valores: string[] }` (hasta 5)
    - `{ tipo: 'para_revisar', motivo }` (el control automático)
    - con `filas = { total, entraron, por_regla, sin_dato, sin_numero }`.
  - `formatearCifra(valor, { unidad, porcentaje }) → string`.
  - `armarCuenta({ resultado, plan, ficha, recurso, revisadaAt, pregunta }) → { texto, redactadoPorIa, cuenta: { resultado, grupos, resto, como, abierto } }` (spec 1 y 5; la frase del modelo llena si `validarFrase` la acepta, si no la del código; `como` en el orden de la spec 1).
- [ ] **Step 1: Escribir los tests.** Entre ellos, con tablas chicas armadas en el test:

```js
assert.deepEqual(leerNumero('1.234,56', 'coma'), { valor: 1234.56 });
assert.deepEqual(leerNumero('1.234', 'coma'), { valor: 1234 });
assert.deepEqual(leerNumero('1.234', 'punto'), { valor: 1.234 });
assert.deepEqual(leerNumero('$ 1.234,56', 'coma'), { valor: 1234.56 });
assert.deepEqual(leerNumero('12,5%', 'coma'), { valor: 12.5 });
assert.deepEqual(leerNumero('−5', 'punto'), { valor: -5 });
assert.equal(leerNumero('-', 'coma'), 'sin_dato');
assert.equal(leerNumero('1.234.567', 'punto'), 'sin_numero');
assert.equal(formatearCifra(574212, { unidad: 'pasajeros' }), '574.212 pasajeros');
assert.equal(formatearCifra(34.4615, { porcentaje: true }), '34,5 %');
assert.equal(formatearCifra(67641189185.379997, { unidad: 'pesos' }), '67.641.189.185,38 pesos');
assert.equal(validarFrase('Pasaron {resultado} en 2025.', { pregunta: '¿pasajeros en 2025?', plan }), true);
assert.equal(validarFrase('Pasaron 574.212 pasajeros.', { pregunta: '¿pasajeros en 2025?', plan }), false);
```

  Además: contar filas y distintos (43 recorridos, 24 líneas inventadas); sumar con filtro de año en `AAAA-MM`, en `dd/mm/aaaa` y en columnas `anio` + `mes`; una columna `no_fechas` sin filtro (la fecha más nueva, nombrada) y con filtro de año (la última de ese año, nunca dos cortes); una `no_promedio` (sumar inválido en `validarPlan`, promediar válido y «promedio simple» en `como`); mayor y menor con la fila que los nombra y con empate; por categoría con 12 grupos (10 y el resto) y filas sin valor; porcentaje sobre las filas con dato («336 de 975 con dato» con datos inventados); «Se filtra siempre» sin valor en `contar` (grupos) y en `mayor` (`falta_filtro`); filtros sin tildes ni mayúsculas; un valor inexistente (`ninguna`); las reglas de la ficha (las filas «Total» no entran); el control en su borde (1 de 10 sin número sale y lo dice; 2 de 10, `para_revisar`); `validarPlan` con una columna de otra tabla, en otras mayúsculas o inexistente, una operación que el tipo no admite, un hueco desconocido (todo `{ ok: false }`); `armarCuenta` con la frase del modelo y con la del código, `abierto` solo en `ninguna`, `como` sin el nombre de quien revisó.
- [ ] **Step 2: Correr `node --test tests/datito-cuentas.test.js`** — esperado: FAIL.
- [ ] **Step 3: Implementar.** Una pasada sobre `tabla.filas` sin cambiarlas (las comparten las preguntas en curso); comparar con `paraComparar` de `datitoReglas.js`; los montos con la unidad «pesos» o un `formato` de dos decimales se redondean a centavos.
- [ ] **Step 4: Correr el test** — esperado: PASS.
- [ ] **Step 5: Commit** `feat(datito): las cuentas, calculadas por el código`.

### Task 5: Los datos, la configuración y los textos

Spec: secciones 1 (textos), 3.1, 4.2 y 6. Modelo: Opus, esfuerzo extra (escribe en la base).

**Files:**
- Modify: `services/datitoDatos.js`, `services/datitoReglas.js`
- Test: `tests/datito-datos.test.js`, `tests/datito-reglas.test.js`

**Interfaces:**
- Produces:
  - `datitoReglas.js`: exporta `paraComparar` (hoy interna: la usan las cuentas y las fichas); `ESTADOS_DE_CUENTAS = ['apagadas','piloto','publicas']`; `validarCambioDeConfig` acepta `cuentas?` (de esa lista; una pestaña vieja que no lo manda no lo toca); `cuentasDisponibles({ estado, cuentas, hayClave, esAdmin }) → boolean` (spec 3.1, solo con `disponible(...) === true`); `TEXTOS` suma `sin_ficha`, `ninguna_fila`, `archivo_grande`, `falta_filtro` (`{ columna, valores }`) con el texto exacto de la spec 1 y 3.3; el texto `cuenta` no cambia.
  - `datitoDatos.js`: `leerConfig` suma `cuentas` (un valor fuera de la lista es `'apagadas'`); `guardarConfig` guarda `cuentas`; `COLUMNAS_DE_USO` suma `cuentas` y `cuentas_sin_ficha`; `guardarFallida({ pregunta, motivo, datasetId, recursoId = null }, ahora)`; `resumen` suma los dos contadores en `mes` y `mes_anterior` y `recurso_id` en cada fallida;
    `leerFicha(recursoId) → { recurso_id, dataset_id, estado, motivo, ficha, forma, propuesta_ia, copiada_de, revisada_por, revisada_por_nombre, revisada_at, cambiada_at } | null` (los JSON leídos con cuidado: uno roto es null);
    `fichasDelDataset(datasetId) → [{ recurso_id, estado, ficha, forma }]`;
    `crearFicha({ recursoId, datasetId, ficha, forma, estado, motivo, copiadaDe }, ahora) → boolean` (`INSERT IGNORE`: false si ya había una);
    `guardarFicha({ recursoId, ficha, forma, revisada, usuarioId }, ahora)` (con `revisada`: `estado = 'revisada'`, `revisada_por`, `revisada_at`, `motivo = NULL`; sin: `'sin_revisar'`, `motivo = NULL`; siempre `cambiada_por/at`);
    `marcarParaRevisar(recursoId, motivo, ahora)` (solo si estaba `revisada` o `sin_revisar`);
    `guardarPropuesta(recursoId, ficha)` (pone `propuesta_ia = 1`);
    `estadosDeLasFichas() → Map(recurso_id → { estado, motivo, revisada_at })`;
    `pedidasPorArchivo(ahora) → Map(recurso_id → cantidad)` (las `cuenta` de `datito_fallidas` de los últimos 90 días, medido en SQL).
- [ ] **Step 1: Escribir los tests** contra la base propia de cada archivo (el patrón de `tests/datito-datos.test.js`): `cuentas` por defecto, guardado y con un valor fuera del enum; el uso con los dos contadores; una fallida con su archivo; crear una ficha dos veces (la segunda, false, sin pisar); guardar con y sin `revisada` (estados, quién, cuándo, el motivo borrado); `marcarParaRevisar` con su motivo y que no toca una ya `para_revisar`; las pedidas de 90 días (una de hace 91 no cuenta); `cuentasDisponibles` en cada combinación de la spec 3.1; `validarCambioDeConfig({ cuentas: 'publicas' })` y con un valor desconocido; los textos nuevos, exactos.
- [ ] **Step 2: Correr los dos tests** — esperado: FAIL.
- [ ] **Step 3: Implementar** con SQL parametrizado; las horas con `ahora`.
- [ ] **Step 4: Correr los tests** y la suite completa — esperado: PASS.
- [ ] **Step 5: Commit** `feat(datito): las fichas, las cuentas y sus contadores en la base`.

### Task 6: Las llamadas `plantear` y `proponer`

Spec: secciones 3.4 y 3.5. Modelo: Opus, esfuerzo extra (lo que se le manda al modelo y sus reglas).

**Files:**
- Modify: `services/datitoModelo.js`, `services/datitoReglas.js` (`ESQUEMA_PROPONER` y `validarPropuesta`), `tests/dobles/anthropic.js` (si hace falta para distinguir llamadas)
- Test: `tests/datito-modelo.test.js`, `tests/datito-buscador.test.js` (los esquemas nuevos con `problemasDelEsquema`)

**Interfaces:**
- Consumes: `ESQUEMA_PLANTEAR` (Tarea 4), `fichaParaPlantear` y `fichaParaProponer` (Tarea 3).
- Produces:
  - `crearModelo(...)` devuelve además `plantear({ pregunta, memoria, dataset, archivo, ficha }) → { salida, uso }` y `proponer({ dataset, archivo, ficha }) → { salida, uso }`, con `REGLAS_PLANTEAR` y `REGLAS_PROPONER`; `TOPES_DE_SALIDA = { elegir: 1024, redactar: 2048, plantear: 2048, proponer: 2048 }`; mismo esfuerzo, tiempo y errores que las otras dos.
  - `REGLAS_ELEGIR` suma la regla de `cuentas: true` (spec 3.2, paso 1), sin cambiar las demás.
  - `ESQUEMA_PROPONER` y `validarPropuesta(salida, ficha) → { ok: true, propuesta } | { ok: false }` (hojas y columnas que existen; los largos de la ficha).
- [ ] **Step 1: Escribir los tests** contra el doble: los parámetros de cada llamada (modelo, `max_tokens`, `output_config` con el esfuerzo y el esquema, el `system`), el mensaje con sus etiquetas y los datos escapados (`<` y `>`), una negativa y una salida cortada (`ModeloNoDisponible` con su motivo y su uso), la regla nueva de elegir; `validarPropuesta` con una columna que no está y con un texto de 121 caracteres.
- [ ] **Step 2: Correr los tests** — esperado: FAIL.
- [ ] **Step 3: Implementar.** Los parámetros del SDK salen de la skill `claude-api`, nunca de memoria. Las reglas de `plantear` empiezan como las de redactar (Datito, los datos son datos, `REGLAS_PARA_TODA_LA_CHARLA`, rioplatense, lenguaje neutro) y suman las de la spec 3.4; las de `proponer`, que escribe nombres cortos y en castellano para una pantalla de administración.
- [ ] **Step 4: Correr los tests** — esperado: PASS.
- [ ] **Step 5: Commit** `feat(datito): las llamadas para plantear una cuenta y proponer una ficha`.

### Task 7: El recorrido de una cuenta

Spec: secciones 3.1, 3.2, 3.6 y 5. Modelo: Opus, esfuerzo extra (API que escribe en la base).

**Files:**
- Modify: `services/datito.js`, `controllers/datitoController.js` (`estadoDeDatito` suma `cuentas`; `preguntarADatito` pasa lo que haga falta)
- Test: `tests/datito-api.test.js` (y `tests/dobles/portal.js` si hace falta)

**Interfaces:**
- Consumes: Tareas 2 a 6.
- Produces:
  - `GET /api/datito/estado` suma `cuentas: true|false` para quien mira (`cuentasDisponibles`).
  - La respuesta de `/preguntar` suma `cuenta` (null salvo en una cuenta que salió o en `ninguna`), con la forma de la spec 5.
  - Dentro de `services/datito.js`, `tablaConFicha(recurso, dataset, ahora, deps) → { tabla, recurso, ficha } | { sinFicha: true } | null` (lee la tabla, arma el borrador, copia del hermano, usa el gemelo, compara la forma y marca «Para revisar»), que también usa la Tarea 8.
- [ ] **Step 1: Escribir los tests** de punta a punta con el portal falso y el doble (archivos inventados): cada operación con su respuesta (`tipo: 'cuenta'`, `redactado_por_ia`, `texto` con la cifra, `cuenta.como`, `archivo` leído, `filas: null`); la frase inválida (frase del código, `redactado_por_ia: false`); sin ficha (texto `sin_ficha`, borrador creado, fallida `cuenta` con `recurso_id`, `cuentas_sin_ficha` + 1, sin la llamada 2); con un hermano revisado (copia «Para revisar», sin calcular); con el gemelo revisado (calcula con él y lo muestra); la forma cambiada (pasa a «Para revisar» y responde sin ficha); el archivo cortado por filas (`archivo_grande`); el plan inválido (respaldo, `errores` + 1); `ninguna` (`cuenta.abierto: true`); `falta_filtro`; el control automático (la ficha pasa a «Para revisar»); las cuentas apagadas y en piloto sin sesión (el texto de hoy, como la entrega 1); en piloto con sesión de administración (calcula); la cuenta que sale no se guarda en `datito_fallidas` y suma `cuentas`; la regla `cuentas: true` llega a elegir solo con la ficha revisada y las cuentas disponibles; `GET /estado` con `cuentas`.
- [ ] **Step 2: Correr `node --test tests/datito-api.test.js`** — esperado: FAIL.
- [ ] **Step 3: Implementar.** La cuenta se calcula con la tabla de `tablaDe` (sin cambiarla, sin retenerla); la ficha se lee una vez por pregunta; las escrituras de fichas (crear, marcar) que fallen no convierten en 500 una respuesta ya pagada (como `guardarFallida`).
- [ ] **Step 4: Correr el test** y la suite completa — esperado: PASS (lo de la entrega 1 sigue igual con las cuentas apagadas).
- [ ] **Step 5: Commit** `feat(datito): Datito hace cuentas con los archivos revisados`.

### Task 8: La API de las fichas

Spec: sección 4.3. Modelo: Opus, esfuerzo extra (permisos y API que escribe en la base).

**Files:**
- Modify: `services/datito.js` (`listarFichas`, `abrirFicha`, `guardarFichaDeDatito`), `controllers/datitoController.js`, `routes/index.js`
- Create: `tests/datito-fichas-api.test.js`

**Interfaces:**
- Consumes: Tareas 3, 5, 6 y `tablaConFicha` de la Tarea 7.
- Produces (todas con `authMiddleware` y `adminOnly`):
  - `GET /api/datito/fichas` → `{ archivos: [{ recurso_id, nombre, formato, dataset_id, dataset_titulo, cargado, estado, motivo, pedidas, revisada_at }], cantidades: { pedidas_sin_ficha, para_revisar, revisadas, todas } }` (`estado`: `sin_ficha`, `sin_revisar`, `para_revisar` o `revisada`; ordenado por pedidas y después por dataset y archivo).
  - `POST /api/datito/fichas/:recurso_id/abrir` → `{ recurso_id, nombre, formato, dataset_titulo, cargado, filas, ficha, forma, vista, estado, motivo, revisada_por, revisada_at, propuesta_ia, aviso_ia }` (`aviso_ia`: el texto fijo si no se pudo proponer, o null).
  - `PUT /api/datito/fichas/:recurso_id` con `{ ficha, forma, revisada }` → la ficha guardada como en abrir; 400 con `errores` (el formato de `erroresDelCuerpo`); 409 «El archivo cambió en el portal: volvé a abrir la ficha.»; 404 en JSON para un recurso que no es un archivo legible de un dataset activo.
  - El archivo que no se puede leer: 200 con `vista: null`, `ficha: null` y el texto fijo, sin escribir.
  - La llamada `proponer` suma su uso al día (`llamadas`, tokens) y no cuenta cupos; sin la clave, o si falla, `aviso_ia` y el borrador sin propuesta (se vuelve a intentar al abrirla de nuevo).
- [ ] **Step 1: Escribir los tests** con servidores propios y base propia: sin sesión 401; lector y colaborador 403; editor, admin y superadmin 200; la lista con sus estados y pedidas; abrir la primera vez (borrador, propuesta con `origen: 'ia'`, uso del día con la llamada), la segunda (no vuelve a llamar), sin clave (`aviso_ia`), con la propuesta inválida; abrir con la forma cambiada (pasa a «Para revisar» con su motivo); guardar sin marcar y marcando (estados, quién, cuándo, los orígenes limpios); el 400 por campo; el 409 con la forma vieja; el 404 con un id inexistente, uno de otro formato y uno de un dataset inactivo; con Datito apagado, la pestaña igual anda.
- [ ] **Step 2: Correr `node --test tests/datito-fichas-api.test.js`** — esperado: FAIL.
- [ ] **Step 3: Implementar** las tres funciones del servicio, los tres controladores y las rutas, junto a las de Datito.
- [ ] **Step 4: Correr el test**, `tests/permisos.test.js` (ninguna ruta nueva escribe en la base compartida desde ahí) y la suite completa — esperado: PASS.
- [ ] **Step 5: Commit** `feat(datito): la API de las fichas de los archivos`.

### Task 9: El panel con las cuentas

Spec: sección 1. Modelo: Sonnet, esfuerzo alto (dibujo de una respuesta que ya arma el servidor: sin formularios ni reglas).

**Files:**
- Modify: `public/js/datito.js`, `public/css/datito.css`, `public/datasets.html` y `public/dataset.html` (`?v=20261242` en los dos), `tests/paginas.test.js` (`VERSION_DATITO` y `VERSION_DATITO_CSS` → `'20261242'`)
- Test: `tests/datito-frontend.test.js`

**Interfaces:**
- Consumes: `GET /estado` con `cuentas` y la respuesta con `cuenta` (Tarea 7).
- Produces: `htmlDeLaCuenta(cuenta) → string` (pura: el destacado de `cuenta.destacado` —la cifra grande, la unidad al lado y el detalle debajo, como la variante 3 de la maqueta—, la tabla de grupos a la vista y «Cómo lo calculé» en un `<details>` cerrado, abierto con `cuenta.abierto === true`), llamada desde `htmlDeRespuesta` después de la frase; `htmlDeBienvenida({ cuentas })` con el renglón de la calculadora solo con `cuentas === true`.
- [ ] **Step 1: Escribir los tests** en el `vm`: la bienvenida con `cuentas: true` («Cuentas con los archivos revisados: sumar, promediar, contar y comparar», el ícono nuevo) y sin (el renglón de hoy); la tarjeta de una cuenta (frase, «Cómo lo calculé» cerrado con sus renglones, «Archivo leído», sin «Filas del archivo»); `abierto`; los grupos con el resto; todo texto escapado (un `<script>` en un rótulo, un valor y un nombre de grupo); una respuesta sin `cuenta` queda idéntica a hoy; lenguaje neutro en los textos nuevos del panel; «Cómo usamos tus preguntas» con el texto nuevo de la spec 1 (el test que hoy lo ata a la sección 6 de la spec de la entrega 1 pasa a leerlo de la spec 2026-12-01, entre «»).
- [ ] **Step 2: Correr `node --test tests/datito-frontend.test.js`** — esperado: FAIL.
- [ ] **Step 3: Implementar** como la variante 3 de la maqueta (`~/rpad-notas/datito-fichas-y-cuentas/maqueta/web/js/datito.js`, lo marcado «MAQUETA: nuevo», y las capturas `P-*-v3-*`): en el teléfono, los grupos en una línea cada uno, sin la lista de `.dt-tabla`.
- [ ] **Step 4: Correr el test y `tests/paginas.test.js`** — esperado: PASS.
- [ ] **Step 5: Commit** `feat(datito): la respuesta con la cuenta y «Cómo lo calculé»`.

### Task 10: Datito en Configuración: el renglón «Cuentas» y «El mes»

Spec: sección 4.2. Modelo: Opus, esfuerzo extra (formulario).

**Files:**
- Modify: `public/js/datito-config.js`, `public/configuracion.html` (`?v=20261242`), `tests/paginas.test.js` (`VERSION_DATITO_CONFIG` → `'20261242'`)
- Test: `tests/datito-config-frontend.test.js`

**Interfaces:**
- Consumes: `GET/PUT /api/datito/config` con `cuentas` y el `resumen` con los dos contadores y `recurso_id` (Tarea 5).
- Produces: el grupo de radios «Cuentas» en `htmlDelEstado` (ids `dc-cuentas-<valor>`), que `cambiosDeDatito` manda solo si cambió; dos filas en `FILAS_DEL_MES_DATITO`; «Lo que falló» con el nombre del archivo cuando la fallida lo trae (del `resumen`).
- [ ] **Step 1: Escribir los tests** en el `vm`: el renglón con los tres valores, el elegido y la ayuda; «Guardar» manda `cuentas` solo si cambió (y no lo manda si no); con Datito en Piloto y las cuentas Públicas, la nota «valen como Piloto»; las dos filas de «El mes»; los textos nuevos escapados.
- [ ] **Step 2: Correr el test** — esperado: FAIL.
- [ ] **Step 3: Implementar** con los patrones de la pestaña (piezas puras, eventos delegados en `#vista-datito`, `#datito-anuncio`).
- [ ] **Step 4: Correr el test y `tests/paginas.test.js`** — esperado: PASS.
- [ ] **Step 5: Commit** `feat(datito): el interruptor de las cuentas en Configuración`.

### Task 11: La pestaña «Fichas de Datito»

Spec: sección 4.1. Modelo: Opus, esfuerzo extra (formulario).

**Files:**
- Create: `public/js/datito-fichas.js`, `tests/datito-fichas-frontend.test.js`
- Modify: `public/configuracion.html` (la sexta pestaña `data-vista="fichas"`, `#vista-fichas` con sus contenedores fijos, los estilos `.df-*` en el `<style>`, el script `js/datito-fichas.js?v=20261242` al final, después de `datito-config.js`, y el `<meta description>` con «fichas de Datito»), `public/js/usuarios.js` (`VISTAS` con `'fichas'`; `mostrarVista` llama a `cargarFichas`), `tests/paginas.test.js` (`VERSION_PANTALLAS` → `'20261242'`, `VERSION_DATITO_FICHAS = '20261242'`, la lista de scripts, las seis pestañas, los ids de la vista y la descripción)

**Interfaces:**
- Consumes: la API de la Tarea 8.
- Produces: `cargarFichas()` (la llama `usuarios.js`); piezas puras `htmlDeLaListaDeFichas(lista, filtro, busqueda)`, `htmlDeLaFicha(abierta)`, `leerLaFicha(formulario, abierta) → ficha` y `agruparTablasDf(forma, entran)` (copia de `agruparTablas`, atada por un test de paridad), y `TOPES_DE_LA_FICHA_DF` / `MENSAJES_DE_LA_FICHA_DF` (atados por paridad con los de la Tarea 3).
- [ ] **Step 1: Escribir los tests** en el `vm`: la lista con los cuatro filtros y sus cantidades, el buscador sin tildes, los estados con texto (no solo color); la ficha de una tabla y de varias (pestañas por tabla), los valores de las categorías, «Así lo dice Datito», «Propuesto por IA» y «Del Diccionario del archivo», el aviso de «Guardar» en una ficha revisada; Guardar y Marcar revisada (el cuerpo con `forma` y el `true` literal, el botón deshabilitado hasta la respuesta), los errores por campo de un 400, el 409, el foco al guardar y al volver en el teléfono; la paridad de los topes, los mensajes y el agrupado; los nombres de nivel superior no se repiten con los de los otros ocho scripts de la página.
- [ ] **Step 2: Correr el test** — esperado: FAIL.
- [ ] **Step 3: Implementar** como la dirección B de la maqueta (`maqueta/capturas/B-*`, `maqueta/web/configuracion.html?dir=B#fichas`): la lista a la izquierda y la ficha a la derecha; en el teléfono, la lista y la ficha con «Volver», y la pestaña activa traída a la vista en la barra. Contadores con `Array.from`, sin `maxlength`.
- [ ] **Step 4: Correr el test, `tests/paginas.test.js` y la suite completa** — esperado: PASS.
- [ ] **Step 5: Commit** `feat(datito): la pestaña Fichas de Datito en Configuración`.

### Task 12: Los documentos

Spec: sección 8 (documentos). Modelo: Sonnet, esfuerzo alto (documentación contrastada con el código).

**Files:**
- Create: `docs/temas/datito-cuentas.md` (las fichas, las cuentas, la pestaña, la API, las tablas nuevas y las decisiones con su motivo, contrastado con el código)
- Modify: `docs/temas/datito.md` (punteros donde cambia: el tipo `cuenta`, `cortado`, `capa`, el desempate, el uso, las fallidas, «Cómo usamos tus preguntas»), `docs/temas/configuracion.md` (la sexta pestaña, con el puntero), `docs/temas/frontend.md` (el script nuevo de Configuración y las versiones), `CLAUDE.md` (una fila en «El mapa»), `.claude/rules/datito.md` (el puntero a `datito-cuentas.md` y los globs de `datitoCuentas.js`, `datitoFichas.js`, `datito-fichas.js` y `tests/datito-fichas-*`: ruta protegida, se pide permiso)
- [ ] **Step 1: Escribir los documentos** con las reglas de «Cómo se documenta» de `CLAUDE.md` (lo vigente, un renglón por oración, la decisión con su motivo).
- [ ] **Step 2: Correr `node --test tests/documentos.test.js`** — esperado: PASS (topes de 60 KB por documento, 30 KB de `CLAUDE.md`, 4 KB por regla, renglones de hasta 600 caracteres, punteros).
- [ ] **Step 3: Commit** `docs(datito): las fichas y las cuentas`.

### Task 13: La prueba con Haiku real y el cierre

Spec: secciones 9 (la prueba) y 10. Lo hace la sesión, no un subagente.

- [ ] **Step 1: La prueba con Haiku real** en una copia propia de la base (nunca la compartida), con la clave de pruebas del `.env` de la carpeta principal (`env -u ANTHROPIC_BASE_URL node --env-file=…`, sin imprimirla): fichas revisadas para 5 a 8 archivos reales (pasajeros, empleados, paradas, colectivos, ejecución, castraciones), con la propuesta de nombres; al menos 10 preguntas de cuentas cuyo resultado se compara con un script aparte que no usa el código del RPAD. Informe en `~/rpad-notas/datito-fichas-y-cuentas/prueba-haiku.md`, con el gasto sin redondear para abajo. Lo que falle vuelve como corrección (Opus) antes de seguir.
- [ ] **Step 2: La revisión de toda la rama con Fable 5.2, esfuerzo alto**, y las correcciones (Opus).
- [ ] **Step 3: Traer main a la rama, la suite completa en verde, y el control de nombres del diff.**
- [ ] **Step 4: Merge (squash) y push a main.**
- [ ] **Step 5: El kit** `~/rpad-kits/RPAD-deploy-datito-fichas-y-cuentas/` contra e631510: la migración, los archivos (sin carpeta raíz en el zip), `PASOS.txt` con la comprobación previa, la ventana (fuera de las 8:05, las 14:00, los :00 y :30, los viernes 10:00 y 11:30 y los lunes a la mañana) y la vuelta atrás. Nunca desplegar.

## Por qué cada modelo

- Opus, esfuerzo extra: 1 (migración), 2 (el lector cuida la memoria del hosting), 3 y 4 (reglas), 5 (escribe en la base), 6 (lo que se le manda al modelo), 7 y 8 (API que escribe en la base y permisos), 10 y 11 (formularios). Las revisiones de cada tarea y las correcciones, también Opus con esfuerzo extra.
- Sonnet, esfuerzo alto: 9 (dibujo de una respuesta que arma el servidor) y 12 (documentos).
- Fable 5.2, esfuerzo alto: la revisión de toda la rama.

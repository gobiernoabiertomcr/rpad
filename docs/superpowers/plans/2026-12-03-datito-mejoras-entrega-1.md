# Datito: el período de los archivos y mejoras de la entrega 1 — Plan de implementación

> **Para quien ejecuta:** SUB-SKILL REQUERIDA: superpowers:subagent-driven-development (elegida por el usuario). Los pasos usan casillas (`- [ ]`).

**Objetivo:** que Datito lea el archivo del período más nuevo (y que la persona pueda pedir otro), responda mejor con plurales, abreviaturas y salidas apenas pasadas, muestre la tarjeta reordenada (variante C) y deje en Configuración → Datito qué archivo se leyó, qué se buscó y qué archivos no se pudieron leer.

**Arquitectura:** las reglas nuevas son puras y viven en `services/datitoReglas.js` (hoy por parámetro); `services/datito.js` las usa en el recorrido; `services/datitoDatos.js` y `services/datitoCatalogo.js` suman lo que se guarda y la caché que mira la URL; el panel (`public/js/datito.js`, `public/css/datito.css`) y la pestaña (`public/js/datito-config.js`) imprimen lo que arma el servidor.
Una migración aditiva (`database/updates/migracion-mejoras-datito.sql`) suma columnas a `datito_fallidas` y la tabla `datito_archivos_fallidos`.

**Tecnología:** Node.js 22, Express 4, ES modules, MariaDB 10.6 (mysql2/promise), vanilla JS; tests con `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-03-datito-mejoras-entrega-1-design.md` (leerla entera antes de cada tarea). Referencia visual: `~/rpad-notas/datito-mejoras-e1/maqueta/` (`LEEME.md`, `capturas/P-*-C-*`, `C-02-no-leidos`, `C-04-lo-que-fallo`; el CSS nuevo al final de `web/css/datito.css` y en `scripts/config-nuevo.css`). La maqueta es la referencia visual, no el código.

## Restricciones globales

- Leer antes `CLAUDE.md`, `.claude/rules/datito.md`, `.claude/rules/frontend.md` y `docs/temas/datito.md`.
- La clave de la API nunca va al repo, a un log, al chat ni a una respuesta. Ningún test llama a la API real ni al portal real.
- Repo público: ningún nombre real de persona, ni en tests, ejemplos ni comentarios. Los datos de prueba son inventados.
- Nunca `docker compose` desde el worktree; nunca `down -v`. Una sola suite por contenedor: la suite completa se corre con el turno que da la coordinadora (`local_e7d7604b-f7e1-46e9-9f36-ba3f80b7ac0b`).
- El servidor arma todos los textos de una respuesta; el panel los imprime escapados (`Utils.escapeHtml`, también en `title` y `aria-label`; un número con `String`).
- El modelo elige y redacta; las filas, los enlaces, las fechas y las cifras los pone el código.
- Las reglas puras no usan pool ni `Date` local: reciben hoy por parámetro (`hoyArgentina()` en el servicio).
- SQL siempre con `?`. Sin `CHECK` en la base: valida la API. El 0 es un valor (`??`, nunca `||`).
- Frontend: clases e ids con `dt-` (panel) y `dc-` (Configuración); ninguno empieza con `ad-`; `<script src>` a secas; foco visible, 4,5:1, el color nunca es lo único que distingue, `prefers-reduced-motion` sin movimiento; a 390 px sin desplazamiento de costado.
- Versiones: `datito.js`, `datito.css` y `datito-config.js` pasan a `?v=20261244` (el próximo libre: el 20261242 ya se sirvió con otro contenido), en los HTML y en `tests/paginas.test.js` (`VERSION_DATITO`, `VERSION_DATITO_CSS`, `VERSION_DATITO_CONFIG`), con el comentario de por qué.
- Lenguaje neutro (nunca «tardanza», «demora», «atraso», «sin respuesta», «sin entregar», «no mandó»); «de el» es «del».
- Cada tarea termina con su commit (`git commit` en la rama `claude/datito-mejoras-e1`) y `git push`.
- Textos fijos, tal cual:
  - `TEXTOS.archivo_ocupado`: «Estoy leyendo otro archivo en este momento. Probá de nuevo en unos segundos.»
  - `TEXTOS.no_esta_archivo`: «No encontré ese dato en este archivo.»
  - `MENSAJE_SIN_ARCHIVO`: «No existe ese archivo en este dataset.»
  - `MENSAJES_DEL_PEDIDO.recurso_id`: «El archivo pedido no es válido.»
  - Privacidad: reemplazar «guardamos tu pregunta durante 90 días para saber qué datos faltan en el portal» por «guardamos tu pregunta, el archivo que leyó y lo que buscó en él durante 90 días para saber qué datos faltan en el portal».
  - La regla de `recurso_id` para el modelo: «Los archivos de cada candidato van del más nuevo al más viejo. "recurso_id": null, salvo que la pregunta pida un año o un período que está en otro archivo, o un dato de otra tabla del dataset (otro nombre de archivo). Con null se lee el primero.»

## Foco de la revisión

Lo que la spec implica y ningún test de tarea cubriría solo; cada uno tiene su test en la tarea dueña:
1. Una pestaña con la página de antes: memoria sin `recurso_id` y votos con marcas de dos claves siguen andando (Tarea 5 y Tarea 8).
2. Un catálogo guardado antes del despliegue (recursos sin `modificado`): la caché compara solo la URL y nada se rompe (Tarea 6).
3. «Buscar en este» con un archivo que salió del catálogo entre un turno y otro: 404 «No existe ese archivo en este dataset.», sin contar el cupo, y el panel lo muestra como aviso sin romper el hilo (Tareas 7 y 10).
4. El archivo de la respuesta más allá de los 8 primeros del dataset: igual aparece marcado en `archivos_del_dataset` (Tarea 2).
5. Un doble clic en un botón de archivo manda un solo pedido (Tarea 10).

---

### Task 1: Migración, esquema y lo que se guarda en la base

**Modelo:** Opus (migración y base: lista fija del proceso).

**Archivos:**
- Crear: `database/updates/migracion-mejoras-datito.sql`, `database/updates/rollback-mejoras-datito.sql`
- Modificar: `database/schema.sql` (bloque de Datito), `services/datitoDatos.js`
- Tests: `tests/datito-datos.test.js`, `tests/schema.test.js` (si fija columnas o tablas de Datito)

**Interfaces:**
- Produce: `RESPUESTAS_DE_DATITO` (en `services/datitoReglas.js`, exportada, `Object.freeze(['filas','sin_filas','dataset','sin_archivo','no_legible','no_esta','cuenta','sin_contexto','respaldo'])`); `MOTIVOS_DE_ARCHIVO = Object.freeze(['tamano','tiempo','formato','roto','host'])` en `datitoDatos.js`.
- Produce: `guardarFallida({ pregunta, motivo, datasetId = null, archivo = null, buscado = null, respuesta = null }, ahora)` con `archivo` `{ nombre, formato, url }` o null y `buscado` lista de textos o null.
- Produce: `sumarArchivoFallido({ recursoId, motivo, datasetId, nombre, formato, url }, ahora) → Promise<void>`.
- Produce: `resumen(hoy)` suma a cada fallida `archivo`, `formato`, `url`, `buscado` (lista, `[]` si null) y `respuesta` (o null), y devuelve además `archivosFallidos: [{ recurso_id, motivo, dataset_id, titulo, nombre, formato, url, veces, ultima }]`.

- [ ] **Paso 1: la migración y su vuelta atrás.**
  `migracion-mejoras-datito.sql`, aditiva y repetible, sin `USE`:
  ```sql
  ALTER TABLE datito_fallidas
    ADD COLUMN IF NOT EXISTS archivo VARCHAR(255) NULL,
    ADD COLUMN IF NOT EXISTS formato VARCHAR(20) NULL,
    ADD COLUMN IF NOT EXISTS url VARCHAR(1000) NULL,
    ADD COLUMN IF NOT EXISTS buscado TEXT NULL,
    ADD COLUMN IF NOT EXISTS respuesta VARCHAR(20) NULL;
  CREATE TABLE IF NOT EXISTS datito_archivos_fallidos (
    recurso_id VARCHAR(64) NOT NULL,
    motivo VARCHAR(10) NOT NULL,
    dataset_id INT(11) NULL,
    nombre VARCHAR(255) NOT NULL DEFAULT '',
    formato VARCHAR(20) NOT NULL DEFAULT '',
    url VARCHAR(1000) NOT NULL DEFAULT '',
    veces INT(11) NOT NULL DEFAULT 1,
    ultima_at DATETIME NOT NULL,
    PRIMARY KEY (recurso_id, motivo),
    KEY fk_datito_archivos_fallidos_dataset (dataset_id),
    CONSTRAINT fk_datito_archivos_fallidos_dataset FOREIGN KEY (dataset_id) REFERENCES datasets (id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  ```
  La vuelta atrás: `DROP TABLE IF EXISTS datito_archivos_fallidos;` y `ALTER TABLE datito_fallidas DROP COLUMN IF EXISTS …` de las cinco. Lo mismo en `database/schema.sql`, con el estilo de las otras tablas de Datito.
- [ ] **Paso 2: los tests que fallan** en `tests/datito-datos.test.js`:
  - `guardarFallida guarda el archivo, lo buscado y la respuesta`: con `archivo: { nombre: 'Directores 2026', formato: 'CSV', url: 'https://datos.comodoro.gov.ar/a.csv' }`, `buscado: ['plazas inventadas', 'directora']`, `respuesta: null` → la fila tiene esos valores y `buscado` guardado como JSON.
  - `guardarFallida rechaza una respuesta que no es de RESPUESTAS_DE_DATITO` (TypeError) y `un buscado que no es una lista de textos`.
  - `sumarArchivoFallido suma veces por recurso y motivo`: dos llamadas iguales → `veces = 2` y `ultima_at` la segunda; otro motivo → otra fila; un motivo fuera de `MOTIVOS_DE_ARCHIVO` → TypeError; recorta nombre a 255, formato a 20, URL a 1000 (Array.from).
  - `resumen devuelve los archivos fallidos de los últimos 90 días, por veces y por la última vez` (hasta 100) y las fallidas con `archivo`, `formato`, `url`, `buscado` (`[]` si null) y `respuesta`.
  - `limpiarSiToca borra los archivos fallidos de más de 90 días sin fallar`.
- [ ] **Paso 3: correr** `node --test tests/datito-datos.test.js` → FALLAN (columnas y funciones que no existen).
- [ ] **Paso 4: implementar** en `services/datitoDatos.js` lo de Interfaces. El controlador pasa `resumen.fallidas` tal cual a `GET /api/datito/config`: si un test de `tests/datito-api.test.js` compara esas filas enteras, sumarle en esta tarea los campos nuevos (`archivo`, `formato`, `url` y `respuesta` null; `buscado` `[]`) (`buscado` se guarda con `JSON.stringify`; se lee con `JSON.parse` tolerante: un JSON roto o que no es una lista de textos da `[]`). `resumen` ordena `archivosFallidos` por `veces DESC, ultima_at DESC, recurso_id`, con `LEFT JOIN datasets` para `titulo`, ventana de 90 días como `VENTANA_DE_FALLIDAS`. `limpiarSiToca` suma `DELETE FROM datito_archivos_fallidos WHERE ultima_at < CAST(? AS DATETIME) - INTERVAL 90 DAY`.
- [ ] **Paso 5: correr** `node --test tests/datito-datos.test.js` → PASAN.
- [ ] **Paso 6: la base compartida.** Mandarle a la coordinadora (SendMessage a `local_e7d7604b-f7e1-46e9-9f36-ba3f80b7ac0b`) que corra `database/updates/migracion-mejoras-datito.sql` en la base local compartida (`rpad-db`), con su respaldo: `tests/schema.test.js` y `tests/permisos.test.js` la leen. Seguir con las tareas siguientes sin esperar; la suite completa (Tarea 13) espera esa migración.
- [ ] **Paso 7: commit y push.**

### Task 2: El período, el orden, la tabla y los archivos del dataset (reglas puras)

**Modelo:** Opus (reglas).

**Archivos:**
- Modificar: `services/datitoReglas.js`
- Tests: `tests/datito-reglas.test.js`; actualizar los que fijan el orden por carga en `tests/datito-buscador.test.js` (250 y 259-273)

**Interfaces:**
- Produce:
  - `aniosDelNombre(nombre: string, hoy: 'AAAA-MM-DD') → number[]`: los 19xx y 20xx sin cifra pegada, de 1900 al año de `hoy` más uno, sin repetir, de menor a mayor.
  - `periodoDe(recurso, hoy) → { anio: number, mes: number|null } | null`.
  - `compararPeriodos(a, b) → number`: >0 si `a` es más nuevo, <0 si es más viejo, 0 si empatan (null es el más viejo; mismo año y uno sin mes, empatan).
  - `ordenDeArchivos(hoy) → (a, b) => number`: el más nuevo primero (período, después `cargado` como texto, después 0).
  - `elegirArchivo(recursos, { recursoId = null, hoy })` (reemplaza la firma vieja): el pedido si es legible; si no, el primero de los legibles en `ordenDeArchivos(hoy)`; sin legibles, null.
  - `tablaDelNombre(nombre) → string`.
  - `aniosPedidos(texto) → number[]`: los 19xx/20xx de un texto.
  - `archivosDelDataset(recursos, { esteId = null, hoy, tope = 8 }) → [{ id, nombre, formatos: string[], cargado, rotulo, este }]`.
- `masNuevoPrimero` y `anioDelNombre` se quedan hasta la Tarea 7 (`paraElegir` todavía usa el primero); la Tarea 7 los saca.
- Para no dejar el recorrido roto: la llamada de `services/datito.js` (`elegirArchivo(dataset.recursos, eleccion.recursoId)`) pasa en esta tarea a `elegirArchivo(dataset.recursos, { recursoId: eleccion.recursoId, hoy })`, con el `hoy` que ya tiene `recorrer`.

- [ ] **Paso 1: los tests que fallan** (en `tests/datito-reglas.test.js`, hoy fijo `'2026-12-03'`):
  - `aniosDelNombre`: «Directores Generales 2026» → [2026]; «Serie 2019-2025» y «2019 - 2025» → [2019, 2025]; «Ordenanza 2034» → []; «Presupuesto 2027» → [2027]; «120250» → []; «1947-2022» → [1947, 2022].
  - `periodoDe`: «Ejecución presupuestaria 2026 - Al 30/09» → `{ anio: 2026, mes: 9 }`; «… al 30/09/2025» → `{ anio: 2025, mes: 9 }`; «Consumo enero 2026» → `{ anio: 2026, mes: 1 }`; «setiembre 2025» → mes 9; «enero a marzo 2026» (dos meses) → `{ anio: 2026, mes: null }`; «Distancias» con `cargado: '2025-09-29'` → `{ anio: 2025, mes: null }`; sin año y sin `cargado` → null; «al 31/13» → sin mes.
  - `compararPeriodos`: 2026 > 2025; 2026-09 > 2026-06; 2026-09 vs 2026 sin mes → 0; null < cualquier período.
  - `ordenDeArchivos`: el caso de agua potable (anual): «… 2023» CSV cargado 2025-12-18 va después de «… 2024» XLSX y CSV cargados 2025-09-26; «2026 - Al 30/09» antes de «2024 - Egresos»; con el mismo período, el `cargado` más nuevo; con todo igual, el orden de entrada.
  - `tablaDelNombre`: «Funcionarios Públicos 2024 - Listado» === «Funcionarios Públicos 2025 - Listado»; «Paradas de transporte público 2021 - Listado» === «Paradas de Transporte Público 2021 - Listado»; «Sucursales Correo Argentino 2021 - Listado» !== «Sucursales de correo postal 2026 - Listado»; «Ejecución presupuestaria 2026 - Al 30/09» === «Ejecución presupuestaria 2025 - Al 30/06».
  - `archivosDelDataset`:
    - Directores (XLSX y CSV 2026, XLSX y CSV 2025) con `esteId` el XLSX 2026 → dos renglones: `{ rotulo: '2026', formatos: ['XLSX','CSV'], este: true, id: <XLSX 2026> }` y `{ rotulo: '2025', este: false }`; `cargado` de cada uno, el más nuevo de sus gemelos.
    - Sucursales (tres tablas) → rótulos «Puntos de Entrega Postal 2026», «Sucursales de correo postal 2026» y «Sucursales Correo Argentino 2021» (sin «- Listado»).
    - Un solo renglón (Distancias, XLSX y CSV) → `[]`.
    - `esteId: null` → ninguno con `este: true`.
    - 10 tablas distintas con el `esteId` en la décima → 8 renglones y el de `esteId` entre ellos (reemplaza al octavo).
    - Un rango solo: «Serie 2014-2025» y «Serie 2010-2013» de la misma tabla → rótulos «2014-2025» y «2010-2013»; «2026 - Al 30/09» → «2026 al 30/09».
- [ ] **Paso 2: correr** `node --test tests/datito-reglas.test.js` → FALLAN.
- [ ] **Paso 3: implementar** en `services/datitoReglas.js`.
  - El mes: `/\bal\s+(\d{1,2})\/(\d{1,2})(?:\/((?:19|20)\d\d))?\b/i` (mes de 1 a 12; un año ahí también cuenta como año) y los nombres de mes (enero…diciembre y «setiembre»), sin tildes ni mayúsculas; cuenta solo si el nombre dice exactamente un mes.
  - `tablaDelNombre`: `sinTildes`, sacar el «al DD/MM(/AAAA)», los rangos (`AAAA\s*[-–]\s*AAAA`), los años sueltos y los meses, después todo lo que no es `[a-z0-9 ]`, y juntar los espacios.
  - `rotulo`: si todos los renglones tienen la misma `tablaDelNombre`, el texto del período (`'2026'`, `'2014-2025'` para dos años o más —el menor y el mayor—, `'2026 al 30/09'` con el «al» tal como lo dice el nombre, `'enero 2026'` con un mes escrito; sin año en el nombre, el nombre); si no, el nombre sin `/\s*-\s*listado\s*$/i`.
  - Los gemelos: el mismo nombre con `sinTildes`, sin mayúsculas y con los espacios juntados.
- [ ] **Paso 4: actualizar** los tests de `tests/datito-buscador.test.js` que fijan `elegirArchivo` (250, 259-273 y los demás que lo llamen) a la firma nueva y al orden de la regla nueva, con un comentario que diga que el período manda. Los de `masNuevoPrimero` y `anioDelNombre` quedan hasta la Tarea 7, que los borra junto con las funciones.
- [ ] **Paso 5: correr** `node --test tests/datito-reglas.test.js tests/datito-buscador.test.js` → PASAN.
- [ ] **Paso 6: commit y push.**

### Task 3: El control del servidor (regla pura)

**Modelo:** Opus (reglas).

**Archivos:**
- Modificar: `services/datitoReglas.js`
- Tests: `tests/datito-reglas.test.js`

**Interfaces:**
- Consume: Tarea 2 (`ordenDeArchivos`, `periodoDe`, `compararPeriodos`, `tablaDelNombre`, `aniosDelNombre`, `aniosPedidos`, `esLegible`).
- Produce: `archivoQueSeLee({ recursos, recursoId = null, deLaPersona = false, datasetId, pregunta, memoria = [], usaMemoria = false, hoy }) → { recurso: object|null, corregido: boolean }`.
  `memoria` son los turnos `{ pregunta, respuesta, dataset_id, recurso_id }` del pedido (la más nueva al final).

- [ ] **Paso 1: los tests que fallan** (`describe('archivoQueSeLee')`, datos inventados con los nombres de archivo reales del portal):
  - el modelo pide el 2025 de Directores y la pregunta no nombra años → el XLSX 2026, `corregido: true`;
  - la pregunta dice «en 2025» → el 2025, `corregido: false`;
  - pide «Serie 2014-2020» y la pregunta dice «2019» → se respeta (2019 está entre 2014 y 2020);
  - pide «Sucursales Correo Argentino 2021» (otra tabla que las 2026) → se respeta;
  - `recursoId` null → el primero en `ordenDeArchivos`;
  - `deLaPersona: true` con el 2025 → el 2025, `corregido: false`;
  - `usaMemoria: true`, sin pedido, y el turno más nuevo de la memoria con ese dataset trae el `recurso_id` del 2025 → el 2025;
  - `usaMemoria: true`, pide el 2025, y la pregunta más nueva de la memoria decía «2025» → el 2025;
  - `usaMemoria: false` con esa misma memoria → el 2026 corregido;
  - un `recurso_id` de la memoria que no es legible de ese dataset → se ignora;
  - un archivo sin año pedido («Distancias», cargado 2025) con otro «Distancias 2026» de la misma tabla → el 2026.
- [ ] **Paso 2: correr** → FALLAN.
- [ ] **Paso 3: implementar** con este orden (lo que la spec, sección 2, decide):
  1. `legibles` = los legibles en `ordenDeArchivos(hoy)`; sin legibles → `{ recurso: null, corregido: false }`.
  2. Con `deLaPersona`: el pedido (o null si no está), sin corregir.
  3. `delTurno` = el `recurso_id` del turno más nuevo de la memoria con `dataset_id === datasetId`, si es legible de este dataset.
  4. Sin `recursoId`: con `usaMemoria` y `delTurno`, ese; si no, `legibles[0]`. Sin corregir.
  5. `elegido` = el pedido entre los legibles (si no está, `legibles[0]` sin corregir). Con `usaMemoria` y `elegido` igual a `delTurno`, se respeta.
  6. Los años pedidos: `aniosPedidos(pregunta)` y, con `usaMemoria`, los de la pregunta del turno más nuevo de la memoria. Si alguno está entre el menor y el mayor de `aniosDelNombre(elegido.nombre, hoy)` (o es el año de `cargado` si el nombre no tiene años), se respeta.
  7. Si no: el primero de `legibles` con la misma `tablaDelNombre` y un período mayor que el de `elegido` (`compararPeriodos > 0`), `corregido: true`; si no hay, `elegido`.
- [ ] **Paso 4: correr** → PASAN. **Paso 5: commit y push.**

### Task 4: Las filas con plurales, abreviaturas y peso (regla pura)

**Modelo:** Opus (reglas y costo del proceso).

**Archivos:**
- Modificar: `services/datitoReglas.js` (`buscarFilas`)
- Tests: `tests/datito-reglas.test.js` (o el archivo donde están hoy los de `buscarFilas`)

**Interfaces:**
- Produce: `buscarFilas(tabla, textos, tope = 20)` con la misma firma y la misma salida `[{ indice, fila }]`, en el orden nuevo; `ABREVIATURAS` exportada (`Object.freeze`, clave la abreviatura sin punto, valor la lista de palabras sin tildes).

- [ ] **Paso 1: medir hoy.** Con la versión de main, un script en el scratchpad (fuera del repo) arma una tabla de 20.000 filas por 30 columnas de 20 caracteres y mide `buscarFilas` con dos textos sin ninguna coincidencia y con coincidencia en todas las filas. Anotar los dos tiempos en el reporte de la tarea.
- [ ] **Paso 2: los tests que fallan:**
  - `["farmacias"]` encuentra «Farmacia Central»; `["director"]` encuentra «Dir. Gral. de Plazas»; `["general"]` encuentra «Gral.»; `["avenida libertador"]` encuentra «Av. Libertador»; `["barrio pueyrredon"]` encuentra «Bº Pueyrredón»; `["numero 8"]` encuentra «N° 8»;
  - `["parques y paseos", "director"]`: «Dirección General de Parques, Paseos y Espacios Verdes» con «Director» tiene los dos; el «y» no se exige;
  - un texto que está entero dentro de una celda sigue valiendo («0412» en «Res. 0412/26»);
  - el orden: con 40 filas de «Director» y una de «Coordinador» de «Parques Inventados», `["parques inventados", "director"]` con tope 2 trae primero las filas con los dos textos y, después, la de «Parques Inventados» antes que las de «Director» (el texto más raro pesa más); con el mismo peso, el orden del archivo;
  - sin textos o solo vacíos → `[]`, como hoy;
  - el peor caso (20.000 × 30, con y sin coincidencias) tarda menos de un techo fijado en el test: el doble del más lento de lo medido en el Paso 1 con la versión nueva, redondeado hacia arriba a 100 ms, y nunca más de 1.500 ms.
- [ ] **Paso 3: correr** → FALLAN.
- [ ] **Paso 4: implementar** (spec, sección 3):
  - Antes de partir en palabras, en cada celda ya normalizada (`paraComparar`): «nº», «n°» y «nro» → «numero»; «bº» y «b°» → «barrio».
  - Palabras de un texto: `[a-z0-9]+`, sin las vacías de las filas (`a al de del el en la las lo los y o e u con por para sin`).
  - Dos palabras son iguales si su `recortar` es igual, o si una es una abreviatura de `ABREVIATURAS` y la otra (recortada) es una de sus palabras (recortadas). La lista mínima: `dir` (direccion, director, directora), `gral` (general), `sec` y `secr` (secretaria, secretario), `subsec` (subsecretaria, subsecretario), `av` y `avda` (avenida), `dr` y `dra` (doctor, doctora), `ing` (ingeniero, ingeniera), `lic` (licenciado, licenciada), `prof` (profesor, profesora), `coord` (coordinacion, coordinador, coordinadora), `depto` y `dpto` (departamento), `adm` y `admin` (administracion), `mun` y `munic` (municipal, municipalidad), `pcia` y `prov` (provincia, provincial), `gob` (gobierno).
  - Un texto está en una celda si la celda contiene el texto entero, o si cada palabra del texto es igual a alguna palabra de la celda. El filtro barato: si la celda no contiene el texto, ni el `recortar` de ninguna de sus palabras, ni ninguna abreviatura de ellas, no se parte en palabras.
  - El peso de un texto: `Math.log(1 + filas / filasQueLoTienen)`. El orden: primero las filas con todos los textos; después, por la suma de pesos, de mayor a menor; con el mismo, por `indice`. Se recorre todo el archivo y se guarda solo `{ indice, máscara }` de las que tienen alguno.
- [ ] **Paso 5: correr** → PASAN. **Paso 6: commit y push** (con los tiempos en el mensaje del commit o en el reporte).

### Task 5: El pedido, la marca, los textos, el buscador y la tolerancia con las salidas del modelo (reglas puras)

**Modelo:** Opus (reglas y lo que entra a la API).

**Archivos:**
- Modificar: `services/datitoReglas.js`
- Tests: `tests/datito-reglas.test.js`, `tests/datito-buscador.test.js`

Los ids cortos de los archivos, la regla nueva de `recurso_id` y la descripción del esquema van en la Tarea 7, junto con `paraElegir`: cambiarlos acá dejaría el recorrido roto hasta esa tarea.

**Interfaces:**
- Produce:
  - `validarPedido(cuerpo)` → `pedido` suma `recursoId` (string de 1 a 64 o null) y cada turno de `memoria` suma `recurso_id` (string de 1 a 64 o null). `recurso_id` sin `dataset_id`, o que no es un string de 1 a 64, → `{ ok: false, campo: 'recurso_id', mensaje: MENSAJES_DEL_PEDIDO.recurso_id }`. Un `recurso_id` de turno mal → el rechazo de `memoria` de siempre.
  - `firmarRespuesta({ ahora, datasetId, pregunta, respuesta = null, recursoId = null }, secreto)`: la carga pasa a `{ h, d, t, r }` siempre (t de `RESPUESTAS_DE_DATITO` o null; r string de 1 a 64 o null).
  - `verificarRespuesta(...)` acepta cargas de dos claves `{ h, d }` (las de antes) o de cuatro `{ h, d, t, r }`, y devuelve `{ ok: true, datasetId, respuesta, recursoId, clave }` (`respuesta` y `recursoId` null en una marca de antes).
  - `TEXTOS.archivo_ocupado` y `TEXTOS.no_esta_archivo` (texto de las Restricciones globales).
  - `validarEleccion(salida, contexto)` con la misma firma, tolerante con `buscar` y con un `recurso_id` que no es de ese dataset (pasa a null).
  - `validarRedaccion(salida, cantidadDeFilas)` tolerante.
  - El buscador: sinónimos por la palabra recortada, vacías nuevas, nombres de archivo una vez por nombre.

- [ ] **Paso 1: los tests que fallan:**
  - `validarPedido`: con `dataset_id` y `recurso_id: 'rec-1'` → `pedido.recursoId === 'rec-1'`; sin `dataset_id` → campo `recurso_id`; `''`, 65 caracteres, un número → campo `recurso_id`; memoria con `recurso_id: 'rec-1'` y con `null` → pasa; con `5` → campo `memoria`; un cuerpo de antes (sin nada de eso) → `recursoId: null` y turnos con `recurso_id: null`.
  - La marca: una firmada con `respuesta: 'sin_filas', recursoId: 'rec-1'` verifica con esos valores; una de antes (armada a mano con `{ h, d }` y firmada como antes) verifica con `respuesta: null, recursoId: null`; una carga con `t: 'otra'`, con 3 claves o con `r` de 65 → `{ ok: false }`; la carga no lleva nada derivado de la pregunta.
  - `validarEleccion`: más de 5 textos → los 5 primeros; un texto de 70 caracteres → cortado en la última palabra entera antes de los 60 (o en 60 si no hay espacio); textos que no son string o vacíos → afuera; un `recurso_id` que no es de ese dataset → `recursoId: null` y `ok: true` (hoy da `{ ok: false }`: actualizar ese test); `dataset_id` fuera de los candidatos, tipo desconocido o JSON roto → `{ ok: false }` como hoy.
  - `validarRedaccion`: `filas: [3, 3, 99, 1]` con 4 filas → `[3, 1]`; 12 índices válidos → los 10 primeros; `texto` de 701 → `{ ok: false }`.
  - El buscador: «¿Cuánto sale una multa?» trae el dataset de infracciones del índice de prueba; «¿Cuánto cobran?» trae el de escala salarial; «¿Quiénes son los funcionarios?» no usa «quienes» ni «son»; un dataset con 8 archivos gemelos no queda por debajo de uno igual con 2 (el largo del documento cuenta cada nombre una vez).
- [ ] **Paso 2: correr** `node --test tests/datito-reglas.test.js tests/datito-buscador.test.js` → FALLAN.
- [ ] **Paso 3: implementar.**
  - Vacías nuevas: `municipalidad muni quienes son listado lista informacion archivo archivos dataset datasets`; `esUtil` mira la palabra y su `recortar`.
  - `SINONIMOS` se buscan por `recortar(palabra)` (un `Map` armado una vez con `recortar(clave)`), también en `palabrasQueFaltan`.
  - `textoDelDataset`: los nombres de los recursos sin repetir (por `sinTildes` y espacios juntados).
- [ ] **Paso 4: el juego de preguntas** (fuera del repo, en `~/rpad-notas/datito-mejoras-e1/buscador/`): unas 30 preguntas (las de los tests del buscador, «¿Quién es el director general de Modernización e Investigación Territorial?», «¿Cuántos pasajeros pasaron por el aeropuerto en 2025?» y las de la maqueta), corridas con el `buscar` de main y el nuevo sobre un catálogo armado con `scratchpad/portal/package_search.json` (la ruta está en `~/rpad-notas/datito-mejoras-e1/portal-periodos.md`) y los datasets de la base local (solo SELECT). Anotar en `~/rpad-notas/datito-mejoras-e1/buscador/comparacion.md` las que cambian de primer resultado, y explicarlas en el reporte. Si alguna empeora, frenar y avisar.
- [ ] **Paso 5: correr** → PASAN (y los demás tests de esos tres archivos, actualizados solo donde la regla nueva lo explica). **Paso 6: commit y push.**

### Task 6: El catálogo con la hora de cada archivo, la caché que mira la URL y el catálogo al día

**Modelo:** Opus (base y lectura).

**Archivos:**
- Modificar: `services/datitoCatalogo.js`, `services/datitoDatos.js`
- Tests: `tests/datito-datos.test.js`, `tests/datito-api.test.js` (los del catálogo, con el servicio y un `ahora` fijo)

**Interfaces:**
- Produce:
  - Cada recurso del catálogo suma `modificado`: `'AAAA-MM-DD HH:MM:SS'` de Argentina de `last_modified` (o `created`), o null; `paqueteGuardado` lo valida con ese formato o lo deja null.
  - `selloDelArchivo(recursoId, ahora, { url, modificado = null })` y `leerArchivoGuardado(recursoId, ahora, { url, modificado = null })`: valen solo con la misma `url` y, si `modificado` no es null, con `leido_at >= modificado`.
  - `leerCatalogoGuardado(ahora)`: `vencido` también si `UNIX_TIMESTAMP(MAX(datasets.updated_at))`, pasado con `ahoraArgentina(new Date(segundos * 1000))`, es posterior a `catalogo_at`.
  - `archivoGuardado(datasetId, recursoId) → Promise<{ nombre, formato, url } | null>` en `datitoCatalogo.js`: el `url_dataset` del dataset, su slug (`slugDe`), la fila de `datito_catalogo` y el recurso; sin pedir nada al portal.

- [ ] **Paso 1: los tests que fallan:**
  - `recortarPaquete` con `last_modified: '2026-11-13T17:11:16.123456'` → `modificado: '2026-11-13 14:11:16'`; sin `last_modified` y con `created` → la de `created`; sin ninguno → null.
  - La caché: guardada con `url A` → con `url B` no vale (sello null, tabla null); con `modificado` posterior a `leido_at` no vale; con `modificado` null y la misma URL, vale (un catálogo guardado antes del despliegue).
  - `leerCatalogoGuardado`: con `catalogo_at` de hace una hora y un `UPDATE datasets SET titulo = …` después → `vencido: true`; sin cambios → `false`; el cálculo pasa por `UNIX_TIMESTAMP` (el test pone `updated_at` con un valor fijo y compara con `catalogo_at` en hora argentina).
  - `archivoGuardado`: con el catálogo guardado → `{ nombre, formato, url }`; un recurso o un dataset que no está → null.
  - En `tests/datito-api.test.js`: con el catálogo leído, aprobar un cambio (o actualizar `datasets` a mano en la base de prueba) hace que la próxima pregunta (servicio, `ahora` fijo) vuelva a pedir `package_search` al portal falso; sin cambio, no.
- [ ] **Paso 2: correr** → FALLAN.
- [ ] **Paso 3: implementar** (las consultas con `?`; la condición de la URL y de `modificado` en el `WHERE`). Quien llama a `selloDelArchivo` y `leerArchivoGuardado` en `services/datito.js` pasa `{ url: recurso.url, modificado: recurso.modificado ?? null }` (esa línea va acá, para no dejar el recorrido roto).
- [ ] **Paso 4: correr** → PASAN. **Paso 5: commit y push.**

### Task 7: El recorrido: los ids cortos, el control, «Buscar en este», los archivos del dataset, la lectura ocupada y el respaldo

**Modelo:** Opus (la API pública).

**Archivos:**
- Modificar: `services/datito.js`, `controllers/datitoController.js`, `services/datitoReglas.js` (`validarEleccion`, `ESQUEMA_ELEGIR`; sacar `masNuevoPrimero` y `anioDelNombre`), `services/datitoModelo.js` (`REGLAS_ELEGIR`)
- Tests: `tests/datito-api.test.js`, `tests/datito-buscador.test.js` (los de `validarEleccion`), `tests/datito-modelo.test.js`

**Interfaces:**
- Consume: Tareas 2, 3, 5 y 6.
- Produce:
  - `validarEleccion(salida, { candidatos, archivos })`: `archivos` es `Map<datasetId, string[]>` con los ids reales de los archivos mostrados a ese candidato, en orden; el `recurso_id` de la salida es el id corto (`'1'` a `'8'`) y sale traducido en `eleccion.recursoId`; uno que no es de esa lista, null (`ok: true`).
  - `REGLAS_ELEGIR` con la regla nueva de `recurso_id` (texto de las Restricciones globales) y, en `buscar`, «sin abreviar»; `ESQUEMA_ELEGIR.properties.recurso_id.description`: «El id corto ("1" a "8") de uno de los archivos de ese dataset, o null para el primero.».
  - La respuesta 200 suma `archivo.id` y `archivos_del_dataset` (siempre presente: `[]` cuando no van), con la forma de `archivosDelDataset`.
  - `MENSAJE_SIN_ARCHIVO` exportado; 404 `{ success: false, error: MENSAJE_SIN_ARCHIVO }`.
  - `tablaDe` (interna) resuelve `{ tabla }` o `{ falla }` con `falla` uno de `'tamano' | 'tiempo' | 'formato' | 'roto' | 'host' | 'ocupada' | 'error'`; `fallidos` guarda `{ ahora, motivo }` y una falla reciente devuelve su motivo.
  - Interno para la Tarea 8: en cada salida del recorrido se sabe la clave de `RESPUESTAS_DE_DATITO` y el recurso de la respuesta.

- [ ] **Paso 1: los tests que fallan** (con el doble y el portal falso; sumar al portal falso un dataset inventado con «Planilla inventada 2026» y «Planilla inventada 2025», XLSX y CSV, el 2026 cargado antes que el 2025):
  - **El caso real:** el modelo pide el id corto del 2025 sin año en la pregunta → se lee el 2026 (lo dice `archivo.nombre`), y el doble recibió a elegir los archivos en el orden nuevo con ids `'1'`, `'2'`…; con «¿… en 2025?» → el 2025.
  - **Ids cortos:** a elegir van `{ id: '1', nombre, formato, cargado, columnas? }`; la salida `recurso_id: '2'` lee el segundo; `'9'` lee el primero sin contar error.
  - **`archivos_del_dataset`:** en `filas` con el leído marcado; en «No pude abrir el archivo…» con el que falló marcado; en `dataset`, `cuenta`, `no_esta`, `fuera_de_tema`, `sin_contexto` y el respaldo, `[]`; con más de 8 tablas y la leída novena, igual aparece marcada.
  - **«Buscar en este»:** `{ pregunta, memoria, dataset_id, recurso_id, persona }` lee ese archivo aunque sea el viejo, y el modelo recibe un solo candidato con un solo archivo (`id: '1'`); cuenta el cupo; con el modelo diciendo `dataset` igual lee el archivo; con `no_esta` → texto `no_esta_archivo`, sin parecidos, `textos` todos null y `archivos_del_dataset` con ese marcado; un `recurso_id` que no es legible de ese dataset → 404 `MENSAJE_SIN_ARCHIVO`, sin contar el cupo y sin llamar al modelo (el catálogo se carga antes de los cupos y el recorrido lo reusa).
  - **La memoria:** un turno con el `recurso_id` del 2025 y `usa_memoria: true` sin pedir archivo → lee el 2025; la memoria que va al modelo no lleva `recurso_id`.
  - **La lectura ocupada** (servicio, con el candado tomado en otra conexión): `tipo: 'dataset'`, texto `archivo_ocupado`, `respuesta_id: null`, `archivos_del_dataset` sin ninguno marcado, y `archivos_no_leidos` no suma.
  - **El respaldo:** con dos datasets en la memoria y una salida de elegir rota, `parecidos` son los del buscador para la pregunta (el de la pregunta primero); con alcance, solo ese.
  - `validarEleccion` con ids cortos: `recurso_id: '2'` con 3 archivos mostrados → el segundo id real; `'3'` con 2 → null y `ok: true`.
  - Borrar los tests de `masNuevoPrimero` y `anioDelNombre` (las funciones se van; los cubren los de `ordenDeArchivos` y `aniosDelNombre`).
  - `REGLAS_ELEGIR` y la descripción del esquema con los textos de Interfaces (`tests/datito-modelo.test.js`).
  - Actualizar los tests de `tests/datito-api.test.js` que fijan los ids reales a elegir (1291-1317 y los de `eleccion({ recurso_id: 'rec-…' })`) a los ids cortos y al orden nuevo.
- [ ] **Paso 2: correr** `node --test tests/datito-api.test.js tests/datito-buscador.test.js tests/datito-modelo.test.js` → FALLAN.
- [ ] **Paso 3: implementar** en `services/datito.js`:
  - `paraElegir(dataset, { hoy, soloRecursoId = null })` arma los archivos con `ordenDeArchivos(hoy)`, los ids cortos y devuelve también la lista de ids reales para `validarEleccion`.
  - Con `pedido.recursoId`: candidatos `[pedido.datasetId]`, un solo archivo, y `archivoQueSeLee({ deLaPersona: true })`; `dataset` se trata como `filas`.
  - Sin él: `archivoQueSeLee` con lo que pidió el modelo, la pregunta tapada, la memoria del pedido y `usaMemoria`.
  - `responder` suma `archivosDelDataset` (con `esteId` del recurso de la respuesta, null en la ocupada).
  - En `responderPregunta`, con `pedido.recursoId`: cargar el catálogo antes de la barrera y de los cupos, mirar que el recurso sea legible de ese dataset (si no, el 404) y pasarlo a `recorrer` para no cargarlo dos veces.
  - El respaldo: `[primero, ...(pedido.datasetId !== null ? [pedido.datasetId] : buscar(indice, pregunta, TOPES_DE_PARECIDOS.respaldo).map((r) => r.id))]`, sin repetir, hasta 3.
  - `'error'` (lo inesperado) sigue como hoy: «No pude abrir…» y `archivos_no_leidos`.
- [ ] **Paso 4: correr** `node --test tests/datito-api.test.js tests/datito-buscador.test.js tests/datito-modelo.test.js tests/datito-reglas.test.js` → PASAN (y ningún archivo importa ya `masNuevoPrimero` ni `anioDelNombre`). **Paso 5: commit y push.**

### Task 8: Lo que se guarda: lo buscado, el archivo, los archivos fallidos, el voto y la API de Configuración

**Modelo:** Opus (API que escribe en la base).

**Archivos:**
- Modificar: `services/datito.js`, `controllers/datitoController.js`
- Tests: `tests/datito-api.test.js`

**Interfaces:**
- Consume: Tareas 1, 5, 6 y 7.
- Produce: `GET /api/datito/config` → `resumen.fallidas[]` suma `archivo`, `formato`, `url`, `buscado`, `respuesta`; `resumen.archivos_fallidos[]` con `{ recurso_id, motivo, dataset_id, titulo, nombre, formato, url, veces, ultima }`. `registrarVoto({ … }, { datos, secreto, catalogo })` con `catalogo.archivo(datasetId, recursoId)` (el `archivoGuardado` de la Tarea 6).

- [ ] **Paso 1: los tests que fallan:**
  - `sin_filas` guarda `archivo`, `formato`, `url` y `buscado` (los textos, tapados: un texto con un teléfono queda con «[dato tapado]»).
  - `no_esta` con un archivo de la persona guarda el archivo.
  - Cada archivo que no se lee (`tamano`, `tiempo`, `formato`, `roto`, `host`) suma en `datito_archivos_fallidos`, también cuando responde desde la memoria de 15 minutos; la ocupada y `'error'`, no.
  - La marca lleva la clave de respuesta: `filas`, `sin_filas` (cero filas encontradas), `dataset`, `sin_archivo`, `no_legible`, `no_esta`, `cuenta`, `sin_contexto`, `respaldo`; un «No» guarda `respuesta` y, si hubo archivo, su nombre, formato y URL del catálogo guardado.
  - **Una marca de antes** (armada con `{ h, d }`) sigue sirviendo para votar: guarda `no_sirvio` sin archivo ni respuesta.
  - `GET /api/datito/config` (admin) trae los campos nuevos y `archivos_fallidos`; un lector, 403 como hoy.
- [ ] **Paso 2: correr** → FALLAN.
- [ ] **Paso 3: implementar.** `guardarFallida` de `services/datito.js` pasa los campos nuevos; `buscado` = los textos de la elección con `taparDatosPersonales`; `sumarArchivoFallido` va en un `try` como `guardarFallida` (una falla al anotarlo no rompe la respuesta). El controlador suma `catalogo: { archivo: archivoGuardado }` a las dependencias del voto y los campos nuevos a la configuración, en snake_case.
- [ ] **Paso 4: correr** → PASAN. **Paso 5: commit y push.**

### Task 9: La tarjeta reordenada (variante C): HTML puro y CSS

**Modelo:** Opus (pantalla pública, accesibilidad).

**Archivos:**
- Modificar: `public/js/datito.js` (las funciones puras de la tarjeta y `TEXTOS_DEL_PANEL`), `public/css/datito.css`
- Tests: `tests/datito-frontend.test.js`

**Interfaces:**
- Consume: la forma de la respuesta de la Tarea 7 (`archivo.id`, `archivos_del_dataset`).
- Produce:
  - `htmlDeFilas(datos)`: lista «columna, valor» (`<dl class="dt-fila">` por fila), de 1 a 3 abiertas bajo «Fila del archivo» o «Filas del archivo» (rótulo chico); con más de 3, `<details class="dt-filas">` con «Filas del archivo (N)»; sin celdas vacías (null, undefined o solo espacios).
  - `datitoFuente({ dataset, archivo, archivos })`: el título del dataset enlazado a `datitoFicha(dataset.url_ficha)`; si `archivos.length > 1`, los botones `<button type="button" class="dt-chip" …>` con `datitoEsc(rotulo)`: el de `este` con `aria-pressed="true"`, el tilde y sin acción; los otros con `aria-pressed="false"`, `data-dt="buscar-en"`, `data-recurso="<id escapado>"`, la lupa y un `aria-label` «Buscar en este: <nombre> (<formatos>)»; la línea «<formato>, cargado en el portal el dd/mm/aaaa» del archivo; «Abrir el archivo» (solo `https://`), «Ver en el portal» (solo `https://`) y la insignia (`Utils.getEstadoClase`/`getEstadoTexto`). Sin área ni fecha del dataset.
  - `datitoPieDeTarjeta({ ia, conVoto })`: «Redactado con IA» (solo con `ia === true`) y `datitoSirvio()` (solo con marca).
  - `htmlDeRespuesta(r)` en el orden de la spec, sección 7; `datitoCabeza` sin la píldora de IA; los parecidos, `publicar` y `soltar`, como hoy.
  - `TEXTOS_DEL_PANEL.privacidad` con la frase nueva (Restricciones globales).

- [ ] **Paso 1: los tests que fallan** (en el `vm`, con respuestas armadas):
  - una fila → lista abierta bajo «Fila del archivo», sin `<table>`; 4 filas → `<details>` con «Filas del archivo (4)»; una celda `''` o `'  '` no se lista;
  - la fuente de Directores (2 renglones) → dos `.dt-chip`, el marcado con `aria-pressed="true"` sin `data-dt`, el otro con `data-dt="buscar-en"` y `data-recurso`; un solo renglón (`archivos_del_dataset: []`) → sin chips;
  - «XLSX, cargado en el portal el 13/11/2026» (fecha cortada como texto, sin `Utils.formatDate`);
  - sin «Archivo leído», «Sale de este dataset» ni el área del dataset; un solo «cargado en el portal»;
  - «Redactado con IA» solo con `redactado_por_ia: true`; sin `respuesta_id` no hay «¿Te sirvió?»;
  - escapes: un `rotulo`, `nombre`, `formato` o `id` con `<img onerror>` o comillas sale escapado en el texto, en `data-recurso` y en `aria-label`; una URL `http://` o `javascript:` no se enlaza;
  - el texto de privacidad nuevo.
- [ ] **Paso 2: correr** `node --test tests/datito-frontend.test.js` → FALLAN.
- [ ] **Paso 3: implementar** las funciones y el CSS siguiendo la maqueta (C): sacar de `web/css/datito.css` de la maqueta lo de la variante C, con los tokens del sitio; nada de A ni B. Borrar los estilos que quedan sin uso (`.dt-archivo`, `.dt-ia` y los de la tabla) solo si nada más los usa.
- [ ] **Paso 4: correr** → PASAN. **Paso 5: commit y push.**

### Task 10: «Buscar en este», la memoria con el archivo y el pie compacto

**Modelo:** Opus (flujo del panel y accesibilidad).

**Archivos:**
- Modificar: `public/js/datito.js`, `public/css/datito.css`, `public/datasets.html` y `public/dataset.html` (solo los `?v=`), `tests/paginas.test.js` (las dos constantes)
- Tests: `tests/datito-frontend.test.js`

**Interfaces:**
- Consume: Tarea 9.
- Produce:
  - `cuerpoDelPedido({ pregunta, turnos, alcance = null, persona, archivo = null })`: con `archivo` `{ dataset_id, recurso_id }`, manda esos dos (en lugar del alcance).
  - `memoriaParaEnviar(turnos)` suma `recurso_id` (string de 1 a 64, o null).
  - `htmlDePregunta(pregunta, { en = null })`: con `en`, «En: <nombre>» dentro del globo, escapado.
  - `datitoBuscarEn(boton)` (DOM): la pregunta y el dataset del turno de ese botón, el recurso de `data-recurso`, el nombre del renglón; deshabilita los botones de esa tarjeta; con `ocupado` o `trabado`, nada; manda, suma el turno y muestra la respuesta como una pregunta escrita (mismos errores, cupo y espera); al terminar, vuelve a habilitar los botones si la tarjeta sigue.
  - Cada turno guardado suma `recurso_id: datos.archivo?.id ?? null` y la lista `archivos_del_dataset` de su respuesta (para el nombre de «En:»).
  - El pie: la memoria en una línea chica arriba del campo; debajo, «No escribas datos personales.» con «Cómo usamos tus preguntas» y, en otro renglón, «Datito puede equivocarse: mirá siempre el dataset.»; debajo de 768 px, con `:focus-within` en el campo, se pliega solo ese último renglón.

- [ ] **Paso 1: los tests que fallan:**
  - `cuerpoDelPedido` con `archivo` → `{ pregunta, memoria, dataset_id, recurso_id, persona }`; sin `archivo` → como hoy (con alcance, `dataset_id`).
  - `memoriaParaEnviar` con `recurso_id` válido, vacío, de 65 y numérico (los dos últimos → null).
  - `htmlDePregunta` con `en` escapado.
  - El flujo en el `vm` con el DOM de prueba que ya usa el archivo: un clic en `buscar-en` hace un solo `POST /datito/preguntar` con el cuerpo de arriba aunque se haga dos veces seguidas; el turno nuevo muestra «En: …»; un 404 con `MENSAJE_SIN_ARCHIVO` se muestra como aviso, el hilo sigue y los botones vuelven; con el campo trabado por el límite, el clic no manda nada.
  - El HTML del pie (el orden y que «No escribas datos personales.» no tiene la clase que se pliega).
- [ ] **Paso 2: correr** → FALLAN.
- [ ] **Paso 3: implementar**, con el clic delegado en `datitoAlHacerClic` (`case 'buscar-en'`), y el CSS del pie de la maqueta. Subir `datito.js` y `datito.css` a `?v=20261244` en los dos HTML y en `tests/paginas.test.js`.
- [ ] **Paso 4: correr** `node --test tests/datito-frontend.test.js tests/paginas.test.js tests/publico.test.js` → PASAN. **Paso 5: commit y push.**

### Task 11: Configuración → Datito: el detalle de lo que falló y los archivos que no se pudieron leer

**Modelo:** Sonnet, esfuerzo alto (pantalla de administración que solo imprime; sin formularios nuevos).

**Archivos:**
- Modificar: `public/js/datito-config.js`, `public/configuracion.html` (el contenedor de la tarjeta nueva, la bajada de «Lo que falló», el CSS en su `<style>` y el `?v=20261244` de `datito-config.js`), `tests/paginas.test.js` (`VERSION_DATITO_CONFIG`)
- Tests: `tests/datito-config-frontend.test.js`

**Interfaces:**
- Consume: la API de la Tarea 8.
- Produce: `MOTIVOS_DE_ARCHIVO_DATITO` y `RESPUESTAS_DE_DATITO_CONFIG` (mapas con los textos de la spec, sección 6), `htmlDeArchivosFallidos(lista)`, y `htmlDeFallidaDatito` con el detalle.

- [ ] **Paso 1: los tests que fallan:**
  - `sin_filas` con archivo → «Archivo leído:» con el enlace (solo `https://`, otra pestaña) y «(XLSX)», y «Buscó:» con cada texto entre comillas; sin archivo → como hoy;
  - `no_sirvio` con `respuesta: 'filas'` → «Respondió con filas del archivo» (los nueve textos, uno por clave); una clave desconocida → no se muestra;
  - `htmlDeArchivosFallidos` con tres renglones → la tabla con archivo enlazado, dataset, motivo en palabras (los cinco), veces y última vez («dd/mm/aaaa hh:mm»), en el orden que llega; vacía → «No hubo archivos que no se pudieran leer en los últimos 90 días.»; «N archivos» arriba;
  - escapes en todo lo que llega; un nombre de variable de nivel superior que no se repite con los otros siete scripts de la página.
- [ ] **Paso 2: correr** → FALLAN.
- [ ] **Paso 3: implementar** como en la maqueta (`C-02-no-leidos`, `C-04-lo-que-fallo`, `scripts/config-nuevo.css`): la tarjeta entre «Los más consultados» y «Lo que falló»; su bajada «Los archivos del portal que Datito no pudo abrir en los últimos 90 días, para pedirle al área que los vuelva a publicar.»; la bajada de «Lo que falló» suma «con el archivo que leyó y lo que buscó en él»; a 640 px o menos las dos tablas se apilan.
- [ ] **Paso 4: correr** `node --test tests/datito-config-frontend.test.js tests/paginas.test.js` → PASAN. **Paso 5: commit y push.**

### Task 12: El contrato y el despliegue en los documentos

**Modelo:** Sonnet, esfuerzo alto.

**Archivos:**
- Modificar: `docs/temas/datito.md`, `docs/temas/despliegue.md`
- Tests: `tests/documentos.test.js` (topes: 60 KB por documento, 600 caracteres por renglón)

- [ ] **Paso 1:** `docs/temas/datito.md` con lo vigente (sin «pasó a» ni historia; un renglón por oración; la decisión con su motivo donde alguien podría «arreglarla»): el período y el orden («Los archivos»), el control del servidor y los ids cortos (paso 5), «Buscar en este» y `archivos_del_dataset` (pasos y la respuesta), las filas por palabra con abreviaturas y peso (paso 6), la elección y la redacción tolerantes, el respaldo, la caché con la URL y `modificado`, el catálogo al día por `datasets.updated_at`, la lectura ocupada, lo que se guarda (las columnas nuevas, `respuesta`, `datito_archivos_fallidos`, la marca de cuatro claves y que la de dos sigue valiendo), «Cómo usamos tus preguntas», la tarjeta C y el pie, Configuración (el detalle y la tarjeta nueva) y la migración en «Las siete tablas» (pasan a ser ocho). La spec nueva en «Historia y motivos».
- [ ] **Paso 2:** `docs/temas/despliegue.md`: la fila de `migracion-mejoras-datito.sql` (antes que el código, repetible, su vuelta atrás) en el orden de migraciones.
- [ ] **Paso 3: correr** `node --test tests/documentos.test.js` → PASA. **Paso 4: commit y push.**

### Task 13: La suite, la prueba con Haiku de verdad, la revisión final, el merge y el kit

- [ ] **Paso 1:** confirmar con la coordinadora que la base compartida tiene la migración (Tarea 1, Paso 6) y pedir el turno de la suite. Correr `npm test` completo: todo en verde, salvo fallas que ya estaban en main (comparar con la suite de main si aparece alguna).
- [ ] **Paso 2 (solo con el OK del usuario, que se pide en ese momento con el costo estimado):** la prueba con Haiku real, como en `~/rpad-notas/datito-fichas-y-cuentas/prueba-haiku.md`: una copia propia de la base, la clave de pruebas del `.env` sin mostrarla, el portal real solo con GET, el servidor local en un puerto libre y el panel en el navegador. Preguntas: el caso de Directores Generales (y «¿y en 2025?»), «Buscar en este» en Funcionarios, una con plurales («farmacias de turno»), «¿Cuánto sale una multa?» y una que no esté. Anotar en `~/rpad-notas/datito-mejoras-e1/prueba-haiku.md` respuestas, archivos leídos, capturas de la tarjeta C y el gasto (de la pestaña). Ningún nombre real al chat ni a las notas.
- [ ] **Paso 3:** la revisión final de toda la rama con Fable 5.2, esfuerzo alto (`model: "fable"`, `effort: "high"`), con la spec, el plan y el diff contra cb63ce3. Corregir lo que encuentre (Opus) y volver a pedir la revisión hasta que quede limpia.
- [ ] **Paso 4:** traer main a la rama, la suite completa otra vez en verde, squash a main con un mensaje que resuma la entrega y push (sin pedir OK si todo está en verde: regla del usuario). No borrar la rama remota sin el sí del usuario.
- [ ] **Paso 5:** el kit `~/rpad-kits/RPAD-deploy-datito-mejoras-e1/` contra cb63ce3 (lo desplegado): `PASOS.txt` (comprobación previa: `datito.js?v=20261243`, `datito.css?v=20261240`, `datito-config.js?v=20261241`; la migración en phpMyAdmin primero; los archivos; Restart; fuera del horario de los crons), los archivos cambiados con su ruta, la vuelta atrás (los de cb63ce3 y `rollback-mejoras-datito.sql`) y el zip sin carpeta raíz. Verificarlo con `~/rpad-notas/control-kit.py` contra el diff. Nunca desplegar.
- [ ] **Paso 6:** la nota de cierre en la carpeta de notas compartida y en `~/rpad-notas/datito-mejoras-e1/cierre.md`, y el reporte a la coordinadora (empieza con `TODO EN VERDE` o `FRENADO`).

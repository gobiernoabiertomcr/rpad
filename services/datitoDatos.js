/**
 * Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, secciones 3, 4, 6 y 7, y spec
 * 2026-12-03-datito-mejoras-entrega-1, secciones 6 y 8): las consultas de las ocho tablas de Datito, parametrizadas. Las reglas
 * y los textos están en `services/datitoReglas.js`.
 *
 * - Las horas se escriben con el `ahora` que llega (texto 'AAAA-MM-DD HH:MM:SS' de `ahoraArgentina()`), nunca con NOW() (en el
 *   Docker local da UTC), y se leen como texto con DATE_FORMAT (el pool no tiene `dateStrings`). Las fechas son 'AAAA-MM-DD'.
 *   La única hora de otra tabla, `datasets.updated_at` (un TIMESTAMP, que pone la base), se lee con UNIX_TIMESTAMP y se pasa a
 *   hora argentina con ahoraArgentina.
 * - Las antigüedades se miden en la base, contra ese `ahora` pasado como parámetro (`CAST(? AS DATETIME) - INTERVAL …`, que
 *   usa los índices de las horas, o TIMESTAMPDIFF).
 * - Los nombres de columna que se arman (la configuración y el uso) salen de listas fijas de acá, nunca de lo que llega.
 * - Las claves de los cupos y del voto son hashes (HMAC) que arma quien llama: acá no llegan la IP ni el identificador.
 * - Lo que devuelven va en camelCase; la API lo pasa a snake_case. Las filas del resumen ya van con los nombres de la API.
 * - Un argumento que la API no dejaría pasar (un estado, un límite, un cupo, un campo o una hora mal armados) es un error del
 *   que llama: TypeError, sin escribir nada. Lo que no entra en la caché (un archivo enorme) no es un error: no se guarda.
 *   Una tabla de más de 16 MB en JSON, sí: TablaMuyGrande (no se guarda ni se usa).
 */
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import pool from '../config/database.js';
import { ESTADOS, LIMITES_POR_DEFECTO, RANGOS, RESPUESTAS_DE_DATITO, ventanaDeDia } from './datitoReglas.js';
import { ahoraArgentina } from './notasDigitalesCalendario.js';

const comprimir = promisify(zlib.gzip);
const descomprimir = promisify(zlib.gunzip);

const AHORA = /^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/;
const FECHA = /^[0-9]{4}-(0[1-9]|1[0-2])-[0-9]{2}$/;

const exigirAhora = (ahora) => {
  if (typeof ahora !== 'string' || !AHORA.test(ahora)) throw new TypeError('La hora no tiene la forma AAAA-MM-DD HH:MM:SS');
};
const exigirFecha = (fecha) => {
  if (typeof fecha !== 'string' || !FECHA.test(fecha)) throw new TypeError('La fecha no tiene la forma AAAA-MM-DD');
};
const esIdPositivo = (valor) => Number.isSafeInteger(valor) && valor > 0;
const textoDe1A = (valor, tope) => typeof valor === 'string' && valor.length >= 1 && valor.length <= tope;
// Un texto cortado en `tope` caracteres, contados con Array.from (un emoji es uno, como en la base)
const cortado = (texto, tope) => Array.from(texto).slice(0, tope).join('');

// =====================================================
// La configuración (spec 7): la fila 1 de datito_config
// =====================================================

// Cada límite de la API y su columna
const COLUMNAS_DE_LIMITES = Object.freeze({
  persona_hora: 'limite_persona_hora', conexion_hora: 'limite_conexion_hora', sitio_dia: 'limite_sitio_dia'
});

/**
 * La configuración: `{ estado, limites: { persona_hora, conexion_hora, sitio_dia }, limpiezaAt, catalogoAt, cambiadoPor,
 * cambiadoPorNombre, cambiadoAt }`, con las horas en texto 'AAAA-MM-DD HH:MM:SS' o null, `cambiadoPor` el id de quien la
 * cambió (null si nadie, o si se borró su usuario) y `cambiadoPorNombre` su nombre, para mostrarlo. Sin la fila, apagado y los
 * límites por defecto: ante la duda, Datito no responde. Un estado que la base guardó vacío (un valor de fuera del enum, sin
 * modo estricto) también es apagado.
 */
export const leerConfig = async () => {
  const [[fila]] = await pool.query(
    `SELECT c.estado, c.limite_persona_hora, c.limite_conexion_hora, c.limite_sitio_dia,
            DATE_FORMAT(c.limpieza_at, '%Y-%m-%d %H:%i:%s') AS limpieza_at,
            DATE_FORMAT(c.catalogo_at, '%Y-%m-%d %H:%i:%s') AS catalogo_at,
            c.cambiado_por, u.nombre_completo AS cambiado_por_nombre,
            DATE_FORMAT(c.cambiado_at, '%Y-%m-%d %H:%i:%s') AS cambiado_at
     FROM datito_config c LEFT JOIN usuarios u ON u.id = c.cambiado_por
     WHERE c.id = 1`
  );
  if (fila === undefined) {
    return {
      estado: 'apagado', limites: { ...LIMITES_POR_DEFECTO }, limpiezaAt: null, catalogoAt: null,
      cambiadoPor: null, cambiadoPorNombre: null, cambiadoAt: null
    };
  }
  return {
    estado: ESTADOS.includes(fila.estado) ? fila.estado : 'apagado',
    limites: Object.fromEntries(Object.entries(COLUMNAS_DE_LIMITES).map(([clave, columna]) => [clave, Number(fila[columna])])),
    limpiezaAt: fila.limpieza_at ?? null,
    catalogoAt: fila.catalogo_at ?? null,
    cambiadoPor: fila.cambiado_por === null ? null : Number(fila.cambiado_por),
    cambiadoPorNombre: fila.cambiado_por_nombre ?? null,
    cambiadoAt: fila.cambiado_at ?? null
  };
};

/**
 * Guarda un cambio de la configuración, el `cambios` de `validarCambioDeConfig`: `{ estado?, limites?: { persona_hora?,
 * conexion_hora?, sitio_dia? } }`. Lo que no llega no se toca; si cambia algo, anota quién (`usuarioId`) y cuándo (`ahora`).
 * Un cambio vacío no escribe nada, ni quién ni cuándo (Ruling 12), y resuelve false; si escribió, true. Sin la fila, la crea
 * con lo demás por defecto. Un estado o un límite que la API no deja pasar es TypeError, sin escribir.
 */
export const guardarConfig = async (cambios, usuarioId, ahora) => {
  exigirAhora(ahora);
  if (!(usuarioId === null || esIdPositivo(usuarioId))) throw new TypeError('Quien cambia la configuración no es válido');
  const columnas = [];
  const valores = [];
  if (cambios?.estado !== undefined) {
    if (!ESTADOS.includes(cambios.estado)) throw new TypeError('El estado de Datito no es válido');
    columnas.push('estado');
    valores.push(cambios.estado);
  }
  const limites = cambios?.limites ?? {};
  for (const [clave, columna] of Object.entries(COLUMNAS_DE_LIMITES)) {
    if (!Object.hasOwn(limites, clave)) continue;
    const valor = limites[clave];
    const [desde, hasta] = RANGOS[clave];
    if (!Number.isInteger(valor) || valor < desde || valor > hasta) throw new TypeError(`El límite ${clave} no es válido`);
    columnas.push(columna);
    valores.push(valor);
  }
  if (columnas.length === 0) return false;
  columnas.push('cambiado_por', 'cambiado_at');
  valores.push(usuarioId, ahora);
  await pool.query(
    `INSERT INTO datito_config (id, ${columnas.join(', ')}) VALUES (1, ${columnas.map(() => '?').join(', ')})
     ON DUPLICATE KEY UPDATE ${columnas.map((columna) => `${columna} = VALUES(${columna})`).join(', ')}`,
    valores
  );
  return true;
};

// =====================================================
// Los cupos (spec 4) y el voto de «¿Te sirvió?» (spec 6): datito_cupos
// =====================================================

// La clave del cupo del sitio: uno solo para todos, por día. Es un texto fijo y no un hash (no hay nada que esconder) y no
// puede coincidir con la clave de una persona o una conexión, que son 64 caracteres hexadecimales
export const CLAVE_DEL_SITIO = 'sitio';

// En el orden del enum de la base, que es el de la clave primaria
const TIPOS_DE_CUPO = Object.freeze(['persona', 'conexion', 'sitio']);
const VENTANA = /^[0-9]{4}-[0-9]{2}-[0-9]{2}( [0-9]{2})?$/;

const exigirCupo = (cupo) => {
  const { tipo, clave, ventana, limite } = cupo ?? {};
  if (!TIPOS_DE_CUPO.includes(tipo) || !textoDe1A(clave, 64) || typeof ventana !== 'string' || !VENTANA.test(ventana)
    || !Number.isSafeInteger(limite) || limite < 0) {
    throw new TypeError('Un cupo de Datito no es válido');
  }
};

// El orden de la clave primaria (tipo, clave, ventana): todos los pedidos toman las filas en el mismo orden y no se cruzan
const enOrden = (cupos) => [...cupos].sort((a, b) => TIPOS_DE_CUPO.indexOf(a.tipo) - TIPOS_DE_CUPO.indexOf(b.tipo)
  || (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0)
  || (a.ventana < b.ventana ? -1 : a.ventana > b.ventana ? 1 : 0));

/**
 * Cuenta una pregunta en sus cupos (spec 4): `cupos = [{ tipo, clave, ventana, limite }]`, con `tipo` 'persona', 'conexion'
 * o 'sitio', `clave` el hash (o CLAVE_DEL_SITIO), `ventana` la de `ventanaDeHora` o `ventanaDeDia` y `limite` el de la
 * configuración. En una transacción lee todos con FOR UPDATE: si alguno ya llegó a su límite, no suma a ninguno y devuelve
 * `{ ok: false, tipo, usadas }`, con el primero de la lista que llegó; si no, suma 1 a todos y devuelve `{ ok: true, usadas }`.
 * `usadas` es la cantidad de cada tipo después de contar (`{ persona: 3, conexion: 3, sitio: 41 }`): con ella la API arma
 * «te quedan». Dos pedidos al mismo tiempo nunca pasan de un límite.
 * Las filas que faltan nacen en 0, con `creado_at` en `ahora`, antes de la transacción (y quedan así si se frena): el FOR
 * UPDATE toma filas que ya existen, sin el bloqueo del hueco que, entre dos pedidos de una hora nueva, termina en un deadlock.
 */
export const usarCupos = async (cupos, ahora) => {
  exigirAhora(ahora);
  if (!Array.isArray(cupos)) throw new TypeError('Los cupos de Datito no son una lista');
  cupos.forEach(exigirCupo);
  if (cupos.length === 0) return { ok: true, usadas: {} };
  const ordenados = enOrden(cupos);
  const conexion = await pool.getConnection();
  try {
    await conexion.query(
      'INSERT IGNORE INTO datito_cupos (tipo, clave, ventana, cantidad, creado_at) VALUES ?',
      [ordenados.map(({ tipo, clave, ventana }) => [tipo, clave, ventana, 0, ahora])]
    );
    await conexion.beginTransaction();
    try {
      const cantidades = new Map();
      for (const cupo of ordenados) {
        const [[fila]] = await conexion.query(
          'SELECT cantidad FROM datito_cupos WHERE tipo = ? AND clave = ? AND ventana = ? FOR UPDATE',
          [cupo.tipo, cupo.clave, cupo.ventana]
        );
        cantidades.set(cupo, Number(fila?.cantidad ?? 0));
      }
      const usadas = (suma) => Object.fromEntries(cupos.map((cupo) => [cupo.tipo, cantidades.get(cupo) + suma]));
      const lleno = cupos.find((cupo) => cantidades.get(cupo) >= cupo.limite);
      if (lleno !== undefined) {
        await conexion.rollback();
        return { ok: false, tipo: lleno.tipo, usadas: usadas(0) };
      }
      for (const { tipo, clave, ventana } of ordenados) {
        // Si la fila se hubiera borrado en el medio, nace con esta pregunta
        await conexion.query(
          `INSERT INTO datito_cupos (tipo, clave, ventana, cantidad, creado_at) VALUES (?, ?, ?, 1, ?)
           ON DUPLICATE KEY UPDATE cantidad = cantidad + 1`,
          [tipo, clave, ventana, ahora]
        );
      }
      await conexion.commit();
      return { ok: true, usadas: usadas(1) };
    } catch (error) {
      await conexion.rollback();
      throw error;
    }
  } finally {
    conexion.release();
  }
};

/**
 * Anota el voto de una respuesta (spec 6): una fila `tipo = 'voto'` con `clave` (el hash de la marca, de
 * `verificarRespuesta`) y la ventana del día de `ahora`. Resuelve true la primera vez y false si esa marca ya votó.
 * La marca vale 2 horas y puede cruzar la medianoche: una marca que votó ayer tampoco vota hoy (se mira en todas las
 * ventanas). Dos votos de la misma marca al mismo tiempo los frena la clave primaria; solo dos votos al mismo tiempo justo en
 * la medianoche (uno con la fecha de cada día) podrían pasar los dos: se acepta, es un contador de «Sí» y no un cupo.
 */
export const marcarVoto = async (clave, ahora) => {
  exigirAhora(ahora);
  if (!textoDe1A(clave, 64)) throw new TypeError('La clave del voto no es válida');
  const [[yaVoto]] = await pool.query("SELECT 1 AS si FROM datito_cupos WHERE tipo = 'voto' AND clave = ? LIMIT 1", [clave]);
  if (yaVoto !== undefined) return false;
  const [resultado] = await pool.query(
    "INSERT IGNORE INTO datito_cupos (tipo, clave, ventana, cantidad, creado_at) VALUES ('voto', ?, ?, 1, ?)",
    [clave, ventanaDeDia(ahora), ahora]
  );
  return resultado.affectedRows === 1;
};

// =====================================================
// El uso, lo mostrado y lo que falló (spec 4 y 6)
// =====================================================

// Las columnas de datito_uso que se suman, en el orden de la tabla
export const COLUMNAS_DE_USO = Object.freeze([
  'preguntas', 'llamadas', 'redactadas', 'errores', 'archivos_no_leidos', 'votos_si',
  'tokens_entrada', 'tokens_salida', 'tokens_cache_escritura', 'tokens_cache_lectura'
]);

/**
 * Suma al uso del día `fecha` ('AAAA-MM-DD') los campos dados (`{ preguntas: 1, tokens_entrada: 1234 }`), con los nombres de
 * COLUMNAS_DE_USO; los demás quedan como estaban. Sin campos, nada. Un campo desconocido o un valor que no es un entero de 0 en
 * adelante es TypeError, sin escribir.
 */
export const sumarUso = async (fecha, campos) => {
  exigirFecha(fecha);
  if (campos === null || typeof campos !== 'object' || Array.isArray(campos)) throw new TypeError('El uso no es un objeto');
  for (const [clave, valor] of Object.entries(campos)) {
    if (!COLUMNAS_DE_USO.includes(clave) || !Number.isSafeInteger(valor) || valor < 0) {
      throw new TypeError(`El campo de uso ${clave} no es válido`);
    }
  }
  const columnas = COLUMNAS_DE_USO.filter((columna) => Object.hasOwn(campos, columna));
  if (columnas.length === 0) return;
  await pool.query(
    `INSERT INTO datito_uso (fecha, ${columnas.join(', ')}) VALUES (?, ${columnas.map(() => '?').join(', ')})
     ON DUPLICATE KEY UPDATE ${columnas.map((columna) => `${columna} = ${columna} + VALUES(${columna})`).join(', ')}`,
    [fecha, ...columnas.map((columna) => campos[columna])]
  );
};

// Los motivos de datito_fallidas
export const MOTIVOS_DE_FALLIDA = Object.freeze(['no_esta', 'sin_filas', 'cuenta', 'no_sirvio']);
// El largo de la columna `pregunta`: la pregunta tiene hasta 300 caracteres, pero tapar los datos personales la puede alargar
const LARGO_DE_LA_PREGUNTA = 600;
// Los largos de las columnas del archivo, en datito_fallidas y en datito_archivos_fallidos (spec 2026-12-03, 6)
const LARGOS_DEL_ARCHIVO = Object.freeze({ nombre: 255, formato: 20, url: 1000 });

const esListaDeTextos = (valor) => Array.isArray(valor) && valor.every((texto) => typeof texto === 'string');
const sonTextos = (...valores) => valores.every((valor) => typeof valor === 'string');

/**
 * Guarda lo que falló (spec 6): la pregunta (ya tapada por quien llama; cortada en 600 caracteres, contados con Array.from),
 * el motivo, de MOTIVOS_DE_FALLIDA, y el dataset, si hay (un id o null). La hora es `ahora`. Resuelve el id de la fila.
 * Con las mejoras de la entrega 1 (spec 2026-12-03, 6), también, si hay:
 * - `archivo`, el archivo leído, `{ nombre, formato, url }` (tres textos, cortados en 255, 20 y 1000 caracteres): la URL se
 *   guarda con la fila, así el enlace sigue aunque el catálogo cambie;
 * - `buscado`, los textos que se buscaron en él (una lista de textos, ya tapados por quien llama), guardada en JSON;
 * - `respuesta`, qué respondió Datito, una clave de RESPUESTAS_DE_DATITO.
 * Sin ellos (null), NULL. Uno mal armado es TypeError, sin escribir.
 */
export const guardarFallida = async ({ pregunta, motivo, datasetId = null, archivo = null, buscado = null, respuesta = null } = {},
  ahora) => {
  exigirAhora(ahora);
  if (typeof pregunta !== 'string' || !MOTIVOS_DE_FALLIDA.includes(motivo) || !(datasetId === null || esIdPositivo(datasetId))
    || !(archivo === null || sonTextos(archivo?.nombre, archivo?.formato, archivo?.url))
    || !(buscado === null || esListaDeTextos(buscado)) || !(respuesta === null || RESPUESTAS_DE_DATITO.includes(respuesta))) {
    throw new TypeError('Lo que falló no es válido');
  }
  const [resultado] = await pool.query(
    `INSERT INTO datito_fallidas (creada_at, pregunta, motivo, dataset_id, archivo, formato, url, buscado, respuesta)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      ahora, cortado(pregunta, LARGO_DE_LA_PREGUNTA), motivo, datasetId,
      archivo === null ? null : cortado(archivo.nombre, LARGOS_DEL_ARCHIVO.nombre),
      archivo === null ? null : cortado(archivo.formato, LARGOS_DEL_ARCHIVO.formato),
      archivo === null ? null : cortado(archivo.url, LARGOS_DEL_ARCHIVO.url),
      buscado === null ? null : JSON.stringify(buscado),
      respuesta
    ]
  );
  return resultado.insertId;
};

// Los motivos de la lectura de un archivo que no se pudo leer (spec 2026-12-03, 6), los de services/datitoArchivos.js tal cual
export const MOTIVOS_DE_ARCHIVO = Object.freeze(['tamano', 'tiempo', 'formato', 'roto', 'host']);

/**
 * Suma 1 a las veces que no se pudo leer un archivo del portal por un motivo (spec 2026-12-03, 6): una fila por `recursoId` (el id
 * del recurso, de 1 a 64 caracteres) y `motivo` (de MOTIVOS_DE_ARCHIVO), con el dataset (un id o null), el nombre, el formato y la
 * URL (textos, cortados en 255, 20 y 1000 caracteres) y la última vez, `ahora`. La primera vez nace con 1; las siguientes suman 1
 * y dejan la hora, el dataset, el nombre, el formato y la URL de esa vez (los del catálogo de ese momento). Uno mal armado es
 * TypeError, sin escribir.
 */
export const sumarArchivoFallido = async ({ recursoId, motivo, datasetId = null, nombre, formato, url } = {}, ahora) => {
  exigirAhora(ahora);
  if (!textoDe1A(recursoId, 64) || !MOTIVOS_DE_ARCHIVO.includes(motivo) || !(datasetId === null || esIdPositivo(datasetId))
    || !sonTextos(nombre, formato, url)) {
    throw new TypeError('El archivo que no se pudo leer no es válido');
  }
  await pool.query(
    `INSERT INTO datito_archivos_fallidos (recurso_id, motivo, dataset_id, nombre, formato, url, veces, ultima_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)
     ON DUPLICATE KEY UPDATE veces = veces + 1, ultima_at = VALUES(ultima_at), dataset_id = VALUES(dataset_id),
       nombre = VALUES(nombre), formato = VALUES(formato), url = VALUES(url)`,
    [
      recursoId, motivo, datasetId, cortado(nombre, LARGOS_DEL_ARCHIVO.nombre), cortado(formato, LARGOS_DEL_ARCHIVO.formato),
      cortado(url, LARGOS_DEL_ARCHIVO.url), ahora
    ]
  );
};

/** Suma 1 a las veces que se mostró un dataset el día `fecha` ('AAAA-MM-DD'). */
export const sumarMostrado = async (fecha, datasetId) => {
  exigirFecha(fecha);
  if (!esIdPositivo(datasetId)) throw new TypeError('El dataset mostrado no es válido');
  await pool.query(
    'INSERT INTO datito_mostrados (fecha, dataset_id, veces) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE veces = veces + 1',
    [fecha, datasetId]
  );
};

/** Borra una fila de lo que falló (borrado real, spec 7). Resuelve true si estaba; un id que no es un entero positivo, false. */
export const borrarFallida = async (id) => {
  if (!esIdPositivo(id)) return false;
  const [resultado] = await pool.query('DELETE FROM datito_fallidas WHERE id = ?', [id]);
  return resultado.affectedRows === 1;
};

// =====================================================
// El resumen de Configuración → Datito (spec 7)
// =====================================================

// El primer día de un mes, en texto
const primeroDe = (anio, mes) => `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-01`;

// El primer día del mes anterior, de este y del siguiente al de `hoy`, con aritmética sobre el texto (sin Date)
const limitesDeLosMeses = (hoy) => {
  const anio = Number(hoy.slice(0, 4));
  const mes = Number(hoy.slice(5, 7));
  return {
    anterior: mes === 1 ? primeroDe(anio - 1, 12) : primeroDe(anio, mes - 1),
    este: primeroDe(anio, mes),
    siguiente: mes === 12 ? primeroDe(anio + 1, 1) : primeroDe(anio, mes + 1)
  };
};

// Las fallidas que devuelve el resumen, las más nuevas (Ruling 27)
export const TOPE_DE_FALLIDAS = 500;
// Los 90 días de lo que falló, para la lista y para el total: desde las 00:00 del día de hace 90 días hasta el fin de hoy (los
// dos `?` son hoy). Texto fijo, sin nada de lo que llega
const VENTANA_DE_FALLIDAS = 'f.creada_at >= CAST(? AS DATE) - INTERVAL 90 DAY AND f.creada_at < CAST(? AS DATE) + INTERVAL 1 DAY';
// Los archivos que no se pudieron leer que devuelve el resumen, los de más veces (spec 2026-12-03, 6)
export const TOPE_DE_ARCHIVOS_FALLIDOS = 100;
// Los mismos 90 días, por la última vez que falló cada archivo (los dos `?` son hoy)
const VENTANA_DE_ARCHIVOS_FALLIDOS =
  'a.ultima_at >= CAST(? AS DATE) - INTERVAL 90 DAY AND a.ultima_at < CAST(? AS DATE) + INTERVAL 1 DAY';

// Lo buscado guardado (JSON), como lista de textos: si está roto o no es una lista de textos, ninguno
const buscadoDe = (json) => {
  if (json === null) return [];
  try {
    const lista = JSON.parse(json);
    return esListaDeTextos(lista) ? lista : [];
  } catch {
    return [];
  }
};

const SUMAS_DE_USO = COLUMNAS_DE_USO.map((columna) => `COALESCE(SUM(${columna}), 0) AS ${columna}`).join(', ');

// Las columnas de datito_uso sumadas entre `desde` (incluido) y `hasta` (excluido), como números (SUM llega como texto)
const usoEntre = async (desde, hasta) => {
  const [[fila]] = await pool.query(`SELECT ${SUMAS_DE_USO} FROM datito_uso WHERE fecha >= ? AND fecha < ?`, [desde, hasta]);
  return Object.fromEntries(COLUMNAS_DE_USO.map((columna) => [columna, Number(fila[columna])]));
};

/**
 * Lo que muestra Configuración → Datito, a `hoy` ('AAAA-MM-DD'):
 * - `mes` y `mesAnterior`: las columnas de datito_uso (COLUMNAS_DE_USO) sumadas en el mes calendario de hoy y en el anterior;
 * - `masConsultados`: `[{ dataset_id, titulo, veces }]`, los datasets mostrados en los últimos 30 días (hoy y los 29 de antes),
 *   de más a menos veces (y por título);
 * - `fallidas`: `[{ id, creada, pregunta, motivo, dataset_id, titulo, archivo, formato, url, buscado, respuesta }]`, lo que
 *   falló desde el día de hace 90 días, más nuevas primero, con `creada` 'AAAA-MM-DD HH:MM:SS', el título del dataset o null,
 *   el archivo leído (`archivo`, su nombre, `formato` y `url`, o null), lo buscado (una lista de textos; [] si no hay o lo
 *   guardado no se puede leer como tal) y la respuesta (una clave de RESPUESTAS_DE_DATITO o null); hasta TOPE_DE_FALLIDAS
 *   (Ruling 27: con el sitio en su límite serían unas 45.000), y `fallidasTotal`, cuántas hay en esos 90 días, para decir que
 *   hay más;
 * - `archivosFallidos`: `[{ recurso_id, motivo, dataset_id, titulo, nombre, formato, url, veces, ultima }]`, los archivos que no
 *   se pudieron leer cuya última vez fue en esos 90 días, de más a menos veces y, con las mismas, la última vez más nueva
 *   primero, con `ultima` 'AAAA-MM-DD HH:MM:SS' y el título del dataset o null; hasta TOPE_DE_ARCHIVOS_FALLIDOS.
 * El gasto estimado no va acá: lo suma la API (`gastoEstimado`).
 */
export const resumen = async (hoy) => {
  exigirFecha(hoy);
  const meses = limitesDeLosMeses(hoy);
  const [mes, mesAnterior] = await Promise.all([usoEntre(meses.este, meses.siguiente), usoEntre(meses.anterior, meses.este)]);
  const [consultados] = await pool.query(
    `SELECT m.dataset_id, d.titulo, SUM(m.veces) AS veces
     FROM datito_mostrados m JOIN datasets d ON d.id = m.dataset_id
     WHERE m.fecha > CAST(? AS DATE) - INTERVAL 30 DAY AND m.fecha <= CAST(? AS DATE)
     GROUP BY m.dataset_id, d.titulo
     ORDER BY veces DESC, d.titulo, m.dataset_id`,
    [hoy, hoy]
  );
  const [fallidas] = await pool.query(
    `SELECT f.id, DATE_FORMAT(f.creada_at, '%Y-%m-%d %H:%i:%s') AS creada, f.pregunta, f.motivo, f.dataset_id, d.titulo,
            f.archivo, f.formato, f.url, f.buscado, f.respuesta
     FROM datito_fallidas f LEFT JOIN datasets d ON d.id = f.dataset_id
     WHERE ${VENTANA_DE_FALLIDAS}
     ORDER BY f.creada_at DESC, f.id DESC
     LIMIT ?`,
    [hoy, hoy, TOPE_DE_FALLIDAS]
  );
  const [[{ total }]] = await pool.query(
    `SELECT COUNT(*) AS total FROM datito_fallidas f WHERE ${VENTANA_DE_FALLIDAS}`, [hoy, hoy]
  );
  const [archivosFallidos] = await pool.query(
    `SELECT a.recurso_id, a.motivo, a.dataset_id, d.titulo, a.nombre, a.formato, a.url, a.veces,
            DATE_FORMAT(a.ultima_at, '%Y-%m-%d %H:%i:%s') AS ultima
     FROM datito_archivos_fallidos a LEFT JOIN datasets d ON d.id = a.dataset_id
     WHERE ${VENTANA_DE_ARCHIVOS_FALLIDOS}
     ORDER BY a.veces DESC, a.ultima_at DESC, a.recurso_id, a.motivo
     LIMIT ?`,
    [hoy, hoy, TOPE_DE_ARCHIVOS_FALLIDOS]
  );
  return {
    mes,
    mesAnterior,
    masConsultados: consultados.map(({ dataset_id, titulo, veces }) => ({
      dataset_id: Number(dataset_id), titulo, veces: Number(veces)
    })),
    fallidas: fallidas.map((fila) => ({
      id: Number(fila.id), creada: fila.creada, pregunta: fila.pregunta, motivo: fila.motivo,
      dataset_id: fila.dataset_id === null ? null : Number(fila.dataset_id), titulo: fila.titulo ?? null,
      archivo: fila.archivo ?? null, formato: fila.formato ?? null, url: fila.url ?? null, buscado: buscadoDe(fila.buscado),
      respuesta: fila.respuesta ?? null
    })),
    fallidasTotal: Number(total),
    archivosFallidos: archivosFallidos.map((fila) => ({
      recurso_id: fila.recurso_id, motivo: fila.motivo, dataset_id: fila.dataset_id === null ? null : Number(fila.dataset_id),
      titulo: fila.titulo ?? null, nombre: fila.nombre, formato: fila.formato, url: fila.url, veces: Number(fila.veces),
      ultima: fila.ultima
    }))
  };
};

// =====================================================
// La limpieza (spec 6): a demanda, a lo sumo una vez por hora
// =====================================================

/**
 * Si la última limpieza (`limpieza_at`) fue hace menos de 1 h, no hace nada y resuelve false. Si no, anota `ahora` y borra lo
 * de datito_fallidas de más de 90 días, lo de datito_cupos (cupos y votos) de más de 2 días, la caché de los archivos de más
 * de 24 h y los archivos que no se pudieron leer que llevan más de 90 días sin fallar, y resuelve true. El catálogo no se
 * borra: se reemplaza al leerlo de nuevo.
 * La toma el UPDATE que anota la hora: con dos pedidos juntos, limpia uno solo. Una hora anotada en el futuro (un reloj que
 * volvió atrás) no la frena. Sin la fila, la crea (apagada, con los límites por defecto) y limpia.
 */
export const limpiarSiToca = async (ahora) => {
  exigirAhora(ahora);
  const [tomada] = await pool.query(
    `UPDATE datito_config SET limpieza_at = ?
     WHERE id = 1 AND (limpieza_at IS NULL OR TIMESTAMPDIFF(SECOND, limpieza_at, ?) NOT BETWEEN 0 AND 3599)`,
    [ahora, ahora]
  );
  if (tomada.affectedRows !== 1) {
    // Si la fila está, se limpió hace menos de 1 h: el INSERT no hace nada
    const [creada] = await pool.query('INSERT IGNORE INTO datito_config (id, limpieza_at) VALUES (1, ?)', [ahora]);
    if (creada.affectedRows !== 1) return false;
  }
  await pool.query('DELETE FROM datito_fallidas WHERE creada_at < CAST(? AS DATETIME) - INTERVAL 90 DAY', [ahora]);
  await pool.query('DELETE FROM datito_cupos WHERE creado_at < CAST(? AS DATETIME) - INTERVAL 2 DAY', [ahora]);
  await pool.query('DELETE FROM datito_archivos WHERE leido_at < CAST(? AS DATETIME) - INTERVAL 24 HOUR', [ahora]);
  await pool.query('DELETE FROM datito_archivos_fallidos WHERE ultima_at < CAST(? AS DATETIME) - INTERVAL 90 DAY', [ahora]);
  return true;
};

// =====================================================
// La caché de los archivos (spec 3): datito_archivos
// =====================================================

// Lo más que se guarda de las filas comprimidas (Ruling 30): el pedido entero tiene que entrar en el `max_allowed_packet` por
// defecto de MariaDB (16 MB), y `query()` de mysql2 manda un Buffer como texto X'…' en hexadecimal, que ocupa el doble: 4 MB
// comprimidos son unos 8 MB de pedido. Con más, el servidor corta la conexión. Un archivo que no entra no se guarda y se
// vuelve a leer del portal (la caché es un ahorro, no hace falta)
export const TOPE_DE_LA_CACHE = 4 * 1024 * 1024;
// Lo más que ocupa el JSON de las filas, sin comprimir (Ruling 60): el hosting tiene 1 GB para toda la cuenta, y 4 MB
// comprimidos pueden ser más de 100 MB de JSON (textos largos repetidos), que JSON.parse multiplica. Una tabla más grande no
// se guarda ni se usa, y una guardada que lo pasa no se termina de descomprimir
export const TOPE_DE_LA_TABLA = 16 * 1024 * 1024;
// Lo más que entra en `columnas` (TEXT)
const TOPE_DE_LAS_COLUMNAS = 65535;

/** La tabla de un archivo pasa los 16 MB en JSON (TOPE_DE_LA_TABLA): no se guarda ni se usa. El mensaje es fijo. */
export class TablaMuyGrande extends Error {
  constructor() {
    super('La tabla del archivo es más grande de lo que se puede usar.');
    this.name = 'TablaMuyGrande';
  }
}

// Lo que vale de la caché: lo leído hace menos de 24 h, medido en la base contra `ahora` (los dos `?` son `ahora`)
const LECTURA_VIGENTE = 'leido_at > CAST(? AS DATETIME) - INTERVAL 24 HOUR AND leido_at <= CAST(? AS DATETIME)';
// Y del mismo archivo que el del catálogo (spec 2026-12-03-datito-mejoras-entrega-1, sección 8): un archivo reemplazado en el
// portal no se sirve de la caché. La misma URL, comparada tal cual (la columna es utf8mb4_unicode_ci, que no distingue
// mayúsculas ni tildes), y, si el catálogo dice cuándo se cargó el archivo (`modificado`), una lectura de esa hora en adelante.
// Un catálogo guardado antes, sin `modificado`, compara solo la URL. Los `?` son la URL y `modificado` dos veces
const DEL_MISMO_ARCHIVO = 'url COLLATE utf8mb4_bin = ? AND (? IS NULL OR leido_at >= CAST(? AS DATETIME))';

// Los `?` de DEL_MISMO_ARCHIVO para el archivo del catálogo `{ url, modificado }` (`modificado`, 'AAAA-MM-DD HH:MM:SS' de
// Argentina o null), o null si su URL no entra en la tabla (guardarArchivo no la habría guardado: la caché no vale). Un
// `modificado` posterior a `ahora` (el reloj del portal adelantado) se toma como null hasta que `ahora` llega a él: si no, ninguna
// lectura le alcanzaría y el archivo se bajaría en cada pregunta. Sin el archivo, o con un `modificado` mal armado, es un error
// del que llama: TypeError
const delMismoArchivo = (archivo, ahora) => {
  if (archivo === null || typeof archivo !== 'object') throw new TypeError('El archivo del catálogo no es válido');
  const { url, modificado = null } = archivo;
  if (modificado !== null && (typeof modificado !== 'string' || !AHORA.test(modificado))) {
    throw new TypeError('La hora de carga del archivo no tiene la forma AAAA-MM-DD HH:MM:SS');
  }
  // Las dos con la forma 'AAAA-MM-DD HH:MM:SS': se comparan como texto
  const vigente = modificado !== null && modificado <= ahora ? modificado : null;
  return textoDe1A(url, 1000) ? [url, vigente, vigente] : null;
};

/**
 * La tabla guardada de un recurso del portal, `{ columnas, filas, cortado }` como la devolvió `leerArchivo`, si se leyó hace
 * menos de 24 h (medido en la base contra `ahora`) y es del mismo archivo que `archivo` (`{ url, modificado = null }`, el
 * recurso del catálogo: la misma URL y, con un `modificado` no posterior a `ahora`, una lectura de esa hora en adelante); si no
 * está, venció, tiene una hora posterior a `ahora`, es de otro archivo, está rota o pasa TOPE_DE_LA_TABLA al descomprimirla (se
 * corta ahí, sin terminar), null.
 */
export const leerArchivoGuardado = async (recursoId, ahora, archivo) => {
  exigirAhora(ahora);
  const mismoArchivo = delMismoArchivo(archivo, ahora);
  if (!textoDe1A(recursoId, 64) || mismoArchivo === null) return null;
  const [[fila]] = await pool.query(
    `SELECT columnas, filas FROM datito_archivos WHERE recurso_id = ? AND ${LECTURA_VIGENTE} AND ${DEL_MISMO_ARCHIVO}`,
    [recursoId, ahora, ahora, ...mismoArchivo]
  );
  if (fila === undefined) return null;
  try {
    const columnas = JSON.parse(fila.columnas);
    const json = await descomprimir(fila.filas, { maxOutputLength: TOPE_DE_LA_TABLA });
    const { filas, cortado } = JSON.parse(json.toString('utf8'));
    if (!Array.isArray(columnas) || !Array.isArray(filas)) return null;
    return { columnas, filas, cortado: cortado === true };
  } catch {
    return null;
  }
};

/**
 * El sello de la tabla guardada de un recurso: la hora de su lectura ('AAAA-MM-DD HH:MM:SS'), si vale para `archivo` (como en
 * leerArchivoGuardado); si no, null. Sin traer las filas: con él, la memoria del proceso sabe si su copia sigue siendo la de la
 * caché (Ruling 60).
 */
export const selloDelArchivo = async (recursoId, ahora, archivo) => {
  exigirAhora(ahora);
  const mismoArchivo = delMismoArchivo(archivo, ahora);
  if (!textoDe1A(recursoId, 64) || mismoArchivo === null) return null;
  const [[fila]] = await pool.query(
    `SELECT DATE_FORMAT(leido_at, '%Y-%m-%d %H:%i:%s') AS leido_at FROM datito_archivos
     WHERE recurso_id = ? AND ${LECTURA_VIGENTE} AND ${DEL_MISMO_ARCHIVO}`,
    [recursoId, ahora, ahora, ...mismoArchivo]
  );
  return fila?.leido_at ?? null;
};

/**
 * Guarda la tabla leída de un recurso (`{ columnas, filas, cortado }`), con su URL y la hora `ahora`, en lugar de la anterior:
 * las columnas en JSON y `{ filas, cortado }` en JSON comprimido con gzip; `bytes` es el tamaño de lo comprimido. Si ese JSON
 * pasa TOPE_DE_LA_TABLA, rechaza con TablaMuyGrande, sin escribir (se mide primero). Resuelve true si la guardó; false si no
 * entra en la tabla (un id de más de 64 caracteres, una URL de más de 1000, las columnas de más de 64 KB o lo comprimido de
 * más de TOPE_DE_LA_CACHE), sin escribir.
 */
export const guardarArchivo = async (recursoId, url, tabla, ahora) => {
  exigirAhora(ahora);
  if (!Array.isArray(tabla?.columnas) || !Array.isArray(tabla?.filas)) throw new TypeError('La tabla del archivo no es válida');
  const json = JSON.stringify({ filas: tabla.filas, cortado: tabla.cortado === true });
  if (Buffer.byteLength(json) > TOPE_DE_LA_TABLA) throw new TablaMuyGrande();
  if (!textoDe1A(recursoId, 64) || !textoDe1A(url, 1000)) return false;
  const columnas = JSON.stringify(tabla.columnas);
  if (Buffer.byteLength(columnas) > TOPE_DE_LAS_COLUMNAS) return false;
  const filas = await comprimir(Buffer.from(json, 'utf8'));
  if (filas.length > TOPE_DE_LA_CACHE) return false;
  await pool.query(
    `INSERT INTO datito_archivos (recurso_id, url, columnas, filas, bytes, leido_at) VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE url = VALUES(url), columnas = VALUES(columnas), filas = VALUES(filas), bytes = VALUES(bytes),
       leido_at = VALUES(leido_at)`,
    [recursoId, url, columnas, filas, filas.length, ahora]
  );
  return true;
};

// =====================================================
// El catálogo del portal (spec 3): datito_catalogo y datito_config.catalogo_at
// =====================================================

// Los segundos UNIX de un 'AAAA-MM-DD HH:MM:SS' de Argentina, que no tiene horario de verano: -03:00 fijo
const segundosDeArgentina = (hora) => Date.parse(`${hora.replace(' ', 'T')}-03:00`) / 1000;

// Si el último cambio de un dataset (`cambio_ts`, los segundos UNIX de MAX(datasets.updated_at) entre los que no pasan `ahora`,
// o null sin ninguno) es posterior a la lectura del catálogo (`leido_at`, en hora argentina) y no posterior a `ahora`.
// `updated_at` es un TIMESTAMP: su texto está en la zona de la sesión (UTC en el Docker local), así que se compara su instante,
// pasado a hora argentina. A la misma hora de la lectura no es posterior. Un cambio «en el futuro» (el reloj de la base
// adelantado respecto del de la app, o uno que volvió atrás) no cuenta hasta que `ahora` llega a él: si no, cada pregunta
// volvería a pedir el catálogo al portal (hasta 10 s cada vez) mientras dure la diferencia. Por eso el MAX deja afuera los
// posteriores a `ahora`: si no, uno taparía el cambio de verdad de otro dataset
const cambioPosterior = ({ cambio_ts: cambio, leido_at: leidoAt }, ahora) => {
  const segundos = cambio === null ? NaN : Number(cambio);
  if (!Number.isFinite(segundos) || leidoAt === null) return false;
  const hora = ahoraArgentina(new Date(segundos * 1000));
  return hora > leidoAt && hora <= ahora;
};

/**
 * Los metadatos del portal guardados: `{ paquetes, leidoAt }`, los paquetes (cada uno, el objeto que se guardó) por slug, y la
 * hora de la última lectura (`datito_config.catalogo_at`, texto o null). Una fila rota se saltea.
 * Con `ahora`, suma `vencido`: true si nunca se leyó, si la lectura tiene 24 h o más (o una hora posterior a `ahora`), medido
 * en la base, o si un dataset del RPAD cambió después de la lectura y no después de `ahora` (spec
 * 2026-12-03-datito-mejoras-entrega-1, sección 8): el último `datasets.updated_at`, que la base pone al día en cada cambio
 * aprobado, suele ser un archivo nuevo en el portal. aprobarCambio es el único que escribe en datasets, y no se le suma nada por
 * Datito.
 */
export const leerCatalogoGuardado = async (ahora) => {
  const conVencimiento = ahora !== undefined;
  if (conVencimiento) exigirAhora(ahora);
  const [[config]] = await pool.query(
    `SELECT DATE_FORMAT(catalogo_at, '%Y-%m-%d %H:%i:%s') AS leido_at,
            (catalogo_at IS NULL OR TIMESTAMPDIFF(SECOND, catalogo_at, ?) NOT BETWEEN 0 AND 86399) AS vencido,
            (SELECT UNIX_TIMESTAMP(MAX(updated_at)) FROM datasets WHERE UNIX_TIMESTAMP(updated_at) <= ?) AS cambio_ts
     FROM datito_config WHERE id = 1`,
    [conVencimiento ? ahora : null, conVencimiento ? segundosDeArgentina(ahora) : null]
  );
  const [filas] = await pool.query('SELECT datos FROM datito_catalogo ORDER BY slug');
  const paquetes = [];
  for (const { datos } of filas) {
    try {
      const paquete = JSON.parse(datos);
      if (paquete !== null && typeof paquete === 'object' && !Array.isArray(paquete)) paquetes.push(paquete);
    } catch {
      // Rota: se saltea
    }
  }
  const resultado = { paquetes, leidoAt: config?.leido_at ?? null };
  if (conVencimiento) resultado.vencido = config === undefined || Number(config.vencido) === 1 || cambioPosterior(config, ahora);
  return resultado;
};

/**
 * Reemplaza todo el catálogo guardado por `paquetes` (los de `package_search` del portal, enteros o recortados por quien
 * llama), uno por fila con su slug (`name`, el final de la URL del dataset en el portal) y la hora `ahora`, y anota `ahora` en
 * `datito_config.catalogo_at`, en una transacción: si algo falla, queda lo de antes. Un paquete sin un `name` de 1 a 120
 * caracteres se saltea; uno repetido queda una vez, el último. Resuelve cuántos guardó.
 */
export const guardarCatalogo = async (paquetes, ahora) => {
  exigirAhora(ahora);
  if (!Array.isArray(paquetes)) throw new TypeError('El catálogo no es una lista');
  const porSlug = new Map();
  for (const paquete of paquetes) {
    if (textoDe1A(paquete?.name, 120)) porSlug.set(paquete.name, JSON.stringify(paquete));
  }
  const conexion = await pool.getConnection();
  try {
    await conexion.beginTransaction();
    try {
      await conexion.query('DELETE FROM datito_catalogo');
      for (const [slug, datos] of porSlug) {
        // Dos slugs que la base toma por iguales (mayúsculas): queda el último
        await conexion.query(
          `INSERT INTO datito_catalogo (slug, datos, leido_at) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE datos = VALUES(datos), leido_at = VALUES(leido_at)`,
          [slug, datos, ahora]
        );
      }
      await conexion.query(
        'INSERT INTO datito_config (id, catalogo_at) VALUES (1, ?) ON DUPLICATE KEY UPDATE catalogo_at = VALUES(catalogo_at)',
        [ahora]
      );
      await conexion.commit();
    } catch (error) {
      await conexion.rollback();
      throw error;
    }
  } finally {
    conexion.release();
  }
  return porSlug.size;
};

// =====================================================
// Los candados (spec 3): el del catálogo y el de la lectura
// =====================================================

/**
 * Corre `fn` con el candado `nombre` (GET_LOCK, de toda la instancia de la base) tomado en una conexión propia, esperándolo
 * hasta `espera` segundos: `{ ocupado: true }` si no lo consiguió (sin correr `fn`), o `{ ocupado: false, resultado }`. Lo
 * suelta siempre, también si `fn` tira (el error sale igual). Patrón de `conBloqueo` (services/notasDigitales.js).
 */
export const conCandado = async (nombre, espera, fn) => {
  if (!textoDe1A(nombre, 64) || !Number.isFinite(espera) || espera < 0 || typeof fn !== 'function') {
    throw new TypeError('El candado de Datito no es válido');
  }
  const conexion = await pool.getConnection();
  let descartar = false;
  try {
    const [[{ candado }]] = await conexion.query('SELECT GET_LOCK(?, ?) AS candado', [nombre, espera]);
    // GET_LOCK devuelve 1 si lo tomó, 0 si venció la espera y NULL ante un error
    if (Number(candado) !== 1) return { ocupado: true };
    try {
      return { ocupado: false, resultado: await fn() };
    } finally {
      try {
        await conexion.query('SELECT RELEASE_LOCK(?)', [nombre]);
      } catch (error) {
        // No tapa el resultado ni el error de fn. Sin RELEASE_LOCK la conexión se cierra: al terminar la sesión, la base suelta
        // el candado igual
        console.error(`⚠️ No se pudo soltar el candado ${nombre}:`, error.message);
        descartar = true;
      }
    }
  } finally {
    if (descartar) conexion.destroy();
    else conexion.release();
  }
};

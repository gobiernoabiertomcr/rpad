/**
 * Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, secciones 3, 4, 6 y 7): las consultas de las siete tablas
 * de Datito, parametrizadas. Las reglas y los textos están en `services/datitoReglas.js`.
 * La entrega 2 (spec 2026-12-01-datito-fichas-y-cuentas, 3.1, 4.2 y 6) suma las cuentas de la configuración, sus dos
 * contadores del uso, el archivo de lo que falló, la octava tabla (las fichas de los archivos, `datito_fichas`) y las pedidas
 * por archivo. Una ficha cuya forma no entra (Ruling 6) o de más de 16 MB no se guarda: crearFicha resuelve false, y
 * guardarFicha y guardarPropuesta tiran TypeError.
 *
 * - Las horas se escriben con el `ahora` que llega (texto 'AAAA-MM-DD HH:MM:SS' de `ahoraArgentina()`), nunca con NOW() (en el
 *   Docker local da UTC), y se leen como texto con DATE_FORMAT (el pool no tiene `dateStrings`). Las fechas son 'AAAA-MM-DD'.
 * - Las antigüedades se miden en la base, contra ese `ahora` pasado como parámetro (`CAST(? AS DATETIME) - INTERVAL …`, que
 *   usa los índices de las horas, o TIMESTAMPDIFF).
 * - Los nombres de columna que se arman (la configuración y el uso) salen de listas fijas de acá, nunca de lo que llega.
 * - Las claves de los cupos y del voto son hashes (HMAC) que arma quien llama: acá no llegan la IP ni el identificador.
 * - Lo que devuelven va en camelCase; la API lo pasa a snake_case. Las filas del resumen y las fichas ya van con los nombres de
 *   la API.
 * - Un argumento que la API no dejaría pasar (un estado, un límite, un cupo, un campo o una hora mal armados) es un error del
 *   que llama: TypeError, sin escribir nada. Lo que no entra en la caché (un archivo enorme) no es un error: no se guarda.
 *   Una tabla de más de 16 MB en JSON, sí: TablaMuyGrande (no se guarda ni se usa).
 */
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import pool from '../config/database.js';
import { ESTADOS, ESTADOS_DE_CUENTAS, LIMITES_POR_DEFECTO, RANGOS, ventanaDeDia } from './datitoReglas.js';
import { formaQueEntra, TOPE_DEL_MOTIVO } from './datitoFichas.js';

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

// =====================================================
// La configuración (spec 7): la fila 1 de datito_config
// =====================================================

// Cada límite de la API y su columna
const COLUMNAS_DE_LIMITES = Object.freeze({
  persona_hora: 'limite_persona_hora', conexion_hora: 'limite_conexion_hora', sitio_dia: 'limite_sitio_dia'
});

/**
 * La configuración: `{ estado, cuentas, limites: { persona_hora, conexion_hora, sitio_dia }, limpiezaAt, catalogoAt,
 * cambiadoPor, cambiadoPorNombre, cambiadoAt }`, con las horas en texto 'AAAA-MM-DD HH:MM:SS' o null, `cambiadoPor` el id de
 * quien la cambió (null si nadie, o si se borró su usuario) y `cambiadoPorNombre` su nombre, para mostrarlo. Sin la fila,
 * apagado, las cuentas apagadas y los límites por defecto: ante la duda, Datito no responde. Un estado o unas cuentas que la
 * base guardó vacíos (un valor de fuera del enum, sin modo estricto) también son apagado y apagadas.
 */
export const leerConfig = async () => {
  const [[fila]] = await pool.query(
    `SELECT c.estado, c.cuentas, c.limite_persona_hora, c.limite_conexion_hora, c.limite_sitio_dia,
            DATE_FORMAT(c.limpieza_at, '%Y-%m-%d %H:%i:%s') AS limpieza_at,
            DATE_FORMAT(c.catalogo_at, '%Y-%m-%d %H:%i:%s') AS catalogo_at,
            c.cambiado_por, u.nombre_completo AS cambiado_por_nombre,
            DATE_FORMAT(c.cambiado_at, '%Y-%m-%d %H:%i:%s') AS cambiado_at
     FROM datito_config c LEFT JOIN usuarios u ON u.id = c.cambiado_por
     WHERE c.id = 1`
  );
  if (fila === undefined) {
    return {
      estado: 'apagado', cuentas: 'apagadas', limites: { ...LIMITES_POR_DEFECTO }, limpiezaAt: null, catalogoAt: null,
      cambiadoPor: null, cambiadoPorNombre: null, cambiadoAt: null
    };
  }
  return {
    estado: ESTADOS.includes(fila.estado) ? fila.estado : 'apagado',
    cuentas: ESTADOS_DE_CUENTAS.includes(fila.cuentas) ? fila.cuentas : 'apagadas',
    limites: Object.fromEntries(Object.entries(COLUMNAS_DE_LIMITES).map(([clave, columna]) => [clave, Number(fila[columna])])),
    limpiezaAt: fila.limpieza_at ?? null,
    catalogoAt: fila.catalogo_at ?? null,
    cambiadoPor: fila.cambiado_por === null ? null : Number(fila.cambiado_por),
    cambiadoPorNombre: fila.cambiado_por_nombre ?? null,
    cambiadoAt: fila.cambiado_at ?? null
  };
};

/**
 * Guarda un cambio de la configuración, el `cambios` de `validarCambioDeConfig`: `{ estado?, cuentas?, limites?: {
 * persona_hora?, conexion_hora?, sitio_dia? } }`. Lo que no llega no se toca; si cambia algo, anota quién (`usuarioId`) y
 * cuándo (`ahora`). Un cambio vacío no escribe nada, ni quién ni cuándo (Ruling 12), y resuelve false; si escribió, true. Sin
 * la fila, la crea con lo demás por defecto. Un estado, unas cuentas o un límite que la API no deja pasar es TypeError, sin
 * escribir.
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
  if (cambios?.cuentas !== undefined) {
    if (!ESTADOS_DE_CUENTAS.includes(cambios.cuentas)) throw new TypeError('Las cuentas de Datito no son válidas');
    columnas.push('cuentas');
    valores.push(cambios.cuentas);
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
// (`cuentas`: las cuentas hechas; `cuentas_sin_ficha`: las pedidas sobre un archivo sin ficha revisada)
export const COLUMNAS_DE_USO = Object.freeze([
  'preguntas', 'llamadas', 'redactadas', 'errores', 'archivos_no_leidos', 'votos_si', 'cuentas', 'cuentas_sin_ficha',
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

/**
 * Guarda lo que falló (spec 6): la pregunta (ya tapada por quien llama; cortada en 600 caracteres, contados con Array.from),
 * el motivo, de MOTIVOS_DE_FALLIDA, el dataset, si hay (un id o null), y el archivo de una cuenta, si hay (el id del recurso
 * del portal o null: con él se cuentan las pedidas, spec 2026-12-01, 4.1). La hora es `ahora`. Resuelve el id de la fila.
 */
export const guardarFallida = async ({ pregunta, motivo, datasetId = null, recursoId = null } = {}, ahora) => {
  exigirAhora(ahora);
  if (typeof pregunta !== 'string' || !MOTIVOS_DE_FALLIDA.includes(motivo) || !(datasetId === null || esIdPositivo(datasetId))
    || !(recursoId === null || textoDe1A(recursoId, 64))) {
    throw new TypeError('Lo que falló no es válido');
  }
  const [resultado] = await pool.query(
    'INSERT INTO datito_fallidas (creada_at, pregunta, motivo, dataset_id, recurso_id) VALUES (?, ?, ?, ?, ?)',
    [ahora, Array.from(pregunta).slice(0, LARGO_DE_LA_PREGUNTA).join(''), motivo, datasetId, recursoId]
  );
  return resultado.insertId;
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

const SUMAS_DE_USO = COLUMNAS_DE_USO.map((columna) => `COALESCE(SUM(${columna}), 0) AS ${columna}`).join(', ');

// Las columnas de datito_uso sumadas entre `desde` (incluido) y `hasta` (excluido), como números (SUM llega como texto)
const usoEntre = async (desde, hasta) => {
  const [[fila]] = await pool.query(`SELECT ${SUMAS_DE_USO} FROM datito_uso WHERE fecha >= ? AND fecha < ?`, [desde, hasta]);
  return Object.fromEntries(COLUMNAS_DE_USO.map((columna) => [columna, Number(fila[columna])]));
};

/**
 * Lo que muestra Configuración → Datito, a `hoy` ('AAAA-MM-DD'):
 * - `mes` y `mesAnterior`: las columnas de datito_uso (COLUMNAS_DE_USO, también las dos de las cuentas) sumadas en el mes
 *   calendario de hoy y en el anterior;
 * - `masConsultados`: `[{ dataset_id, titulo, veces }]`, los datasets mostrados en los últimos 30 días (hoy y los 29 de antes),
 *   de más a menos veces (y por título);
 * - `fallidas`: `[{ id, creada, pregunta, motivo, dataset_id, recurso_id, titulo }]`, lo que falló desde el día de hace 90 días,
 *   más nuevas primero, con `creada` 'AAAA-MM-DD HH:MM:SS', el archivo de una cuenta o null y el título del dataset o null
 *   (el nombre del archivo no está en la base: lo suma la API con el catálogo); hasta TOPE_DE_FALLIDAS (Ruling 27: con el
 *   sitio en su límite serían unas 45.000), y `fallidasTotal`, cuántas hay en esos 90 días, para decir que hay más.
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
    `SELECT f.id, DATE_FORMAT(f.creada_at, '%Y-%m-%d %H:%i:%s') AS creada, f.pregunta, f.motivo, f.dataset_id, f.recurso_id, d.titulo
     FROM datito_fallidas f LEFT JOIN datasets d ON d.id = f.dataset_id
     WHERE ${VENTANA_DE_FALLIDAS}
     ORDER BY f.creada_at DESC, f.id DESC
     LIMIT ?`,
    [hoy, hoy, TOPE_DE_FALLIDAS]
  );
  const [[{ total }]] = await pool.query(
    `SELECT COUNT(*) AS total FROM datito_fallidas f WHERE ${VENTANA_DE_FALLIDAS}`, [hoy, hoy]
  );
  return {
    mes,
    mesAnterior,
    masConsultados: consultados.map(({ dataset_id, titulo, veces }) => ({
      dataset_id: Number(dataset_id), titulo, veces: Number(veces)
    })),
    fallidas: fallidas.map(({ id, creada, pregunta, motivo, dataset_id, recurso_id, titulo }) => ({
      id: Number(id), creada, pregunta, motivo, dataset_id: dataset_id === null ? null : Number(dataset_id),
      recurso_id: recurso_id ?? null, titulo: titulo ?? null
    })),
    fallidasTotal: Number(total)
  };
};

// =====================================================
// Las fichas de los archivos (spec 2026-12-01-datito-fichas-y-cuentas, 2.3, 2.4 y 6): datito_fichas
// =====================================================

// Los estados de una ficha, en el orden del enum de la base. Solo `revisada` suma
export const ESTADOS_DE_FICHA = Object.freeze(['sin_revisar', 'para_revisar', 'revisada']);
// Con los que nace una ficha: el borrador, o la copia de un hermano. Revisada, nunca: eso lo marca una persona (guardarFicha),
// con quién y cuándo
const ESTADOS_AL_CREAR = Object.freeze(['sin_revisar', 'para_revisar']);
// Lo más que entra en `ficha`, un MEDIUMTEXT (16 MB menos 1 byte), en bytes de UTF-8. Una ficha validada ocupa unos pocos KB:
// el tope es el de la columna, y no se manda a la base algo que no entra
export const TOPE_DE_LA_FICHA = 16 * 1024 * 1024 - 1;

const esObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
// `motivo` es un varchar(300): TOPE_DEL_MOTIVO caracteres, contados con Array.from como los cuenta la base
const esMotivo = (motivo) => typeof motivo === 'string' && motivo !== '' && Array.from(motivo).length <= TOPE_DEL_MOTIVO;
// El JSON de una ficha, si entra en su columna; si no, null
const jsonDeLaFicha = (ficha) => {
  const json = JSON.stringify(ficha);
  return Buffer.byteLength(json) <= TOPE_DE_LA_FICHA ? json : null;
};
// Un JSON guardado que tiene que ser un objeto (la ficha, la forma): uno roto, o que no es un objeto, es null
const objetoDe = (texto) => {
  try {
    const valor = JSON.parse(texto);
    return esObjeto(valor) ? valor : null;
  } catch {
    return null;
  }
};
// Un estado que la base guardó vacío (un valor de fuera del enum, sin modo estricto) es sin revisar: no suma
const estadoDeFicha = (estado) => (ESTADOS_DE_FICHA.includes(estado) ? estado : 'sin_revisar');

/**
 * La ficha de un recurso del portal: `{ recurso_id, dataset_id, estado, motivo, ficha, forma, propuesta_ia, copiada_de,
 * revisada_por, revisada_por_nombre, revisada_at, cambiada_por, cambiada_at }`, con la ficha y la forma leídas del JSON (una
 * rota, o que no es un objeto, es null), `propuesta_ia` un booleano, `revisada_por` el id de quien la revisó (null si nadie, o
 * si se borró su usuario) y su nombre, `cambiada_por` el id de quien la guardó por última vez desde la pestaña (null si nadie:
 * con él, la IA ya no propone, Ruling 20) y las horas en texto 'AAAA-MM-DD HH:MM:SS' o null. Sin ficha, o con un id que no es
 * un texto de 1 a 64 caracteres, null.
 */
export const leerFicha = async (recursoId) => {
  if (!textoDe1A(recursoId, 64)) return null;
  const [[fila]] = await pool.query(
    `SELECT f.recurso_id, f.dataset_id, f.estado, f.motivo, f.ficha, f.forma, f.propuesta_ia, f.copiada_de, f.revisada_por,
            u.nombre_completo AS revisada_por_nombre, f.cambiada_por,
            DATE_FORMAT(f.revisada_at, '%Y-%m-%d %H:%i:%s') AS revisada_at,
            DATE_FORMAT(f.cambiada_at, '%Y-%m-%d %H:%i:%s') AS cambiada_at
     FROM datito_fichas f LEFT JOIN usuarios u ON u.id = f.revisada_por
     WHERE f.recurso_id = ?`,
    [recursoId]
  );
  if (fila === undefined) return null;
  return {
    recurso_id: fila.recurso_id,
    dataset_id: Number(fila.dataset_id),
    estado: estadoDeFicha(fila.estado),
    motivo: fila.motivo ?? null,
    ficha: objetoDe(fila.ficha),
    forma: objetoDe(fila.forma),
    propuesta_ia: Number(fila.propuesta_ia) === 1,
    copiada_de: fila.copiada_de ?? null,
    revisada_por: fila.revisada_por === null ? null : Number(fila.revisada_por),
    revisada_por_nombre: fila.revisada_por === null ? null : (fila.revisada_por_nombre ?? null),
    revisada_at: fila.revisada_at ?? null,
    cambiada_por: fila.cambiada_por === null ? null : Number(fila.cambiada_por),
    cambiada_at: fila.cambiada_at ?? null
  };
};

/**
 * Las fichas de un dataset, `[{ recurso_id, estado, ficha, forma }]`, por recurso, con los JSON leídos como en leerFicha: para
 * buscar el hermano que se copia y el gemelo (spec 2.4 y 3.2); el nombre, el formato y la fecha de carga de cada archivo los
 * suma quien llama, del catálogo. Un id que no es un entero positivo, ninguna.
 */
export const fichasDelDataset = async (datasetId) => {
  if (!esIdPositivo(datasetId)) return [];
  const [filas] = await pool.query(
    'SELECT recurso_id, estado, ficha, forma FROM datito_fichas WHERE dataset_id = ? ORDER BY recurso_id', [datasetId]
  );
  return filas.map(({ recurso_id, estado, ficha, forma }) => ({
    recurso_id, estado: estadoDeFicha(estado), ficha: objetoDe(ficha), forma: objetoDe(forma)
  }));
};

/**
 * Crea la ficha de un recurso del portal con la hora `ahora`: el borrador (`estado` 'sin_revisar', sin motivo, por defecto) o
 * la copia de un hermano ('para_revisar', con su `motivo` y el recurso de `copiadaDe`). Si ya había una, no la pisa (INSERT
 * IGNORE, que también saltea un dataset que ya no está) y resuelve false; si la creó, true.
 * Una forma que no entra (`formaQueEntra`, Ruling 6) o una ficha de más de TOPE_DE_LA_FICHA en JSON no se guardan: false,
 * sin escribir. Lo que la API no dejaría pasar es TypeError, sin escribir: un recurso o un dataset mal, una ficha o una forma
 * que no son objetos, un estado que no es de ESTADOS_AL_CREAR (una ficha nunca nace revisada), «Para revisar» sin un motivo
 * de 1 a 300 caracteres o «Sin revisar» con motivo, y un `copiadaDe` que no es null ni un texto de 1 a 64 caracteres.
 */
export const crearFicha = async (
  { recursoId, datasetId, ficha, forma, estado = 'sin_revisar', motivo = null, copiadaDe = null } = {}, ahora
) => {
  exigirAhora(ahora);
  const motivoBien = estado === 'para_revisar' ? esMotivo(motivo) : motivo === null;
  if (!textoDe1A(recursoId, 64) || !esIdPositivo(datasetId) || !esObjeto(ficha) || !esObjeto(forma) || !Array.isArray(forma.hojas)
    || !ESTADOS_AL_CREAR.includes(estado) || !motivoBien || !(copiadaDe === null || textoDe1A(copiadaDe, 64))) {
    throw new TypeError('La ficha de Datito no es válida');
  }
  if (!formaQueEntra(forma)) return false;
  const json = jsonDeLaFicha(ficha);
  if (json === null) return false;
  const [resultado] = await pool.query(
    `INSERT IGNORE INTO datito_fichas (recurso_id, dataset_id, estado, motivo, ficha, forma, copiada_de, creada_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [recursoId, datasetId, estado, motivo, json, JSON.stringify(forma), copiadaDe, ahora]
  );
  return resultado.affectedRows === 1;
};

/**
 * Guarda una ficha desde la pestaña (spec 2.3 y 4.3), con la forma del archivo que dio «abrir»: con `revisada` (solo el true
 * literal) queda 'revisada' con quién (`usuarioId`) y cuándo (`ahora`); si no, 'sin_revisar' (también si estaba revisada: deja
 * de sumar hasta que alguien la marque), y quién y cuándo la revisó no cambian. Las dos borran el motivo y anotan quién y
 * cuándo la cambió. Resuelve true si la ficha estaba; sin ficha, false y no la crea.
 * Una forma que no entra (Ruling 6), una ficha de más de TOPE_DE_LA_FICHA en JSON o un argumento que la API no dejaría pasar
 * (un recurso mal, una ficha que no es un objeto, una persona que no es un id) es TypeError, sin escribir.
 */
export const guardarFicha = async ({ recursoId, ficha, forma, revisada, usuarioId } = {}, ahora) => {
  exigirAhora(ahora);
  if (!textoDe1A(recursoId, 64) || !esIdPositivo(usuarioId) || !esObjeto(ficha) || !formaQueEntra(forma)) {
    throw new TypeError('La ficha de Datito no es válida');
  }
  const json = jsonDeLaFicha(ficha);
  if (json === null) throw new TypeError('La ficha de Datito es más grande de lo que entra en la base');
  const [resultado] = revisada === true
    ? await pool.query(
      `UPDATE datito_fichas SET ficha = ?, forma = ?, estado = 'revisada', motivo = NULL, revisada_por = ?, revisada_at = ?,
         cambiada_por = ?, cambiada_at = ?
       WHERE recurso_id = ?`,
      [json, JSON.stringify(forma), usuarioId, ahora, usuarioId, ahora, recursoId]
    )
    : await pool.query(
      `UPDATE datito_fichas SET ficha = ?, forma = ?, estado = 'sin_revisar', motivo = NULL, cambiada_por = ?, cambiada_at = ?
       WHERE recurso_id = ?`,
      [json, JSON.stringify(forma), usuarioId, ahora, recursoId]
    );
  return resultado.affectedRows === 1;
};

/**
 * Pasa una ficha a «Para revisar» con su `motivo` (el de motivoDelCambio, el de la copia o el del control automático, de 1 a
 * 300 caracteres): solo si estaba revisada o sin revisar y, con `forma` (la que leyó quien llama en leerFicha y comparó con
 * la del archivo), solo si la guardada sigue siendo esa (Ruling 31, 6: una ficha que alguien acaba de guardar con la forma
 * nueva no vuelve a «Para revisar» con un motivo viejo; se compara el JSON byte por byte). Con `forma` null (la guardada no se
 * pudo leer) no se compara. Una que ya estaba para revisar conserva su primer motivo. La cambió el sistema: `cambiada_at` es
 * `ahora`; `cambiada_por` queda como estaba (Ruling 20, M1: dice si una persona la guardó alguna vez, y con eso una propuesta
 * de la IA que llega tarde no pisa su «Guardar»); quién y cuándo la revisó no cambian. Resuelve true si la pasó; false si no
 * había ficha, ya estaba para revisar o tiene otra forma. Un recurso, un motivo o una forma mal (ni una forma ni null) es
 * TypeError, sin escribir.
 */
export const marcarParaRevisar = async (recursoId, motivo, ahora, forma) => {
  exigirAhora(ahora);
  if (!textoDe1A(recursoId, 64) || !esMotivo(motivo) || !(forma === null || (esObjeto(forma) && Array.isArray(forma.hojas)))) {
    throw new TypeError('El motivo para revisar la ficha no es válido');
  }
  const conLaForma = forma === null ? '' : ' AND forma COLLATE utf8mb4_bin = ?';
  const [resultado] = await pool.query(
    `UPDATE datito_fichas SET estado = 'para_revisar', motivo = ?, cambiada_at = ?
     WHERE recurso_id = ? AND estado IN ('revisada', 'sin_revisar')${conLaForma}`,
    [motivo, ahora, recursoId, ...(forma === null ? [] : [JSON.stringify(forma)])]
  );
  return resultado.affectedRows === 1;
};

/**
 * Guarda la ficha con lo que propuso Haiku (spec 2.2: `aplicarPropuesta` sobre el borrador) y pone `propuesta_ia`; no toca el
 * estado ni quién la cambió. Solo una vez y solo sobre el borrador del código: si la ficha ya tiene una propuesta, alguien la
 * marcó revisada o la guardó desde la pestaña mientras se esperaba al modelo (`cambiada_por`, Ruling 20, M1), o es la copia de
 * un hermano (`copiada_de`, M2: sus nombres ya los revisó una persona), no la pisa (una revisada con nombres que nadie miró
 * sumaría). Resuelve true si la guardó; false si no había ficha o no correspondía. Un recurso mal, una ficha que no es un
 * objeto o de más de TOPE_DE_LA_FICHA en JSON es TypeError, sin escribir.
 */
export const guardarPropuesta = async (recursoId, ficha) => {
  if (!textoDe1A(recursoId, 64) || !esObjeto(ficha)) throw new TypeError('La propuesta de la ficha de Datito no es válida');
  const json = jsonDeLaFicha(ficha);
  if (json === null) throw new TypeError('La ficha de Datito es más grande de lo que entra en la base');
  const [resultado] = await pool.query(
    `UPDATE datito_fichas SET ficha = ?, propuesta_ia = 1
     WHERE recurso_id = ? AND propuesta_ia = 0 AND estado <> 'revisada' AND cambiada_por IS NULL AND copiada_de IS NULL`,
    [json, recursoId]
  );
  return resultado.affectedRows === 1;
};

/**
 * El estado de cada archivo con ficha, para la lista de la pestaña (spec 4.1): `Map(recurso_id → { estado, motivo,
 * revisada_at })`, con la hora en texto o null. Sin leer las fichas.
 */
export const estadosDeLasFichas = async () => {
  const [filas] = await pool.query(
    "SELECT recurso_id, estado, motivo, DATE_FORMAT(revisada_at, '%Y-%m-%d %H:%i:%s') AS revisada_at FROM datito_fichas"
  );
  return new Map(filas.map(({ recurso_id, estado, motivo, revisada_at }) => [
    recurso_id, { estado: estadoDeFicha(estado), motivo: motivo ?? null, revisada_at: revisada_at ?? null }
  ]));
};

/**
 * Las pedidas de cada archivo (spec 4.1): `Map(recurso_id → cantidad)`, las cuentas que fallaron (`motivo = 'cuenta'`) con su
 * archivo, en los mismos 90 días que «Lo que falló» (desde el día de hace 90 días hasta el fin del de `ahora`, medido en la
 * base): si alguien borra una de esa lista, deja de contar. Las de antes de las fichas no tienen archivo y no cuentan.
 */
export const pedidasPorArchivo = async (ahora) => {
  exigirAhora(ahora);
  const [filas] = await pool.query(
    `SELECT f.recurso_id, COUNT(*) AS pedidas FROM datito_fallidas f
     WHERE f.motivo = 'cuenta' AND f.recurso_id IS NOT NULL AND ${VENTANA_DE_FALLIDAS}
     GROUP BY f.recurso_id`,
    [ahora, ahora]
  );
  return new Map(filas.map(({ recurso_id, pedidas }) => [recurso_id, Number(pedidas)]));
};

// =====================================================
// La limpieza (spec 6): a demanda, a lo sumo una vez por hora
// =====================================================

/**
 * Si la última limpieza (`limpieza_at`) fue hace menos de 1 h, no hace nada y resuelve false. Si no, anota `ahora` y borra lo
 * de datito_fallidas de más de 90 días, lo de datito_cupos (cupos y votos) de más de 2 días y la caché de los archivos de más
 * de 24 h, y resuelve true. El catálogo no se borra: se reemplaza al leerlo de nuevo.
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
// La versión de lo que se guarda comprimido (spec 2026-12-01-datito-fichas-y-cuentas, sección 7): una fila de otra versión, o
// de la entrega 1 (sin versión, sin los dos cortes ni las fuentes), no se usa y el archivo se vuelve a leer (a las 24 h se
// borra igual). Se sube cuando cambia la forma de la tabla que devuelve leerArchivo
export const VERSION_DE_LA_CACHE = 2;

/** La tabla de un archivo pasa los 16 MB en JSON (TOPE_DE_LA_TABLA): no se guarda ni se usa. El mensaje es fijo. */
export class TablaMuyGrande extends Error {
  constructor() {
    super('La tabla del archivo es más grande de lo que se puede usar.');
    this.name = 'TablaMuyGrande';
  }
}

// Lo que vale de la caché: lo leído hace menos de 24 h, medido en la base contra `ahora` (los dos `?` son `ahora`)
const LECTURA_VIGENTE = 'leido_at > CAST(? AS DATETIME) - INTERVAL 24 HOUR AND leido_at <= CAST(? AS DATETIME)';

// Una fuente (una hoja, una capa) con la forma de leerArchivo, o con la que se guarda: un nombre (o null) y una lista
const esFuente = (fuente) => fuente !== null && typeof fuente === 'object' && Array.isArray(fuente.columnas)
  && (fuente.nombre === null || typeof fuente.nombre === 'string');

// Las fuentes se guardan con cada columna por su posición en `columnas`, no por su nombre: el JSON repetiría los nombres en
// cada fuente (un XLSX de menos de 3 MB con 7.000 hojas y los mismos 29 encabezados largos da 40 MB de JSON, que no se
// guardaría), y JSON.parse armaría una copia de cada nombre por fuente. null si una fuente no tiene la forma de leerArchivo
// o nombra una columna que la tabla no tiene
const fuentesConPosiciones = (fuentes, columnas) => {
  const posiciones = new Map(columnas.map((nombre, i) => [nombre, i]));
  const guardadas = [];
  for (const fuente of fuentes) {
    if (!esFuente(fuente)) return null;
    const lugares = fuente.columnas.map((nombre) => posiciones.get(nombre));
    if (lugares.includes(undefined)) return null;
    guardadas.push({ nombre: fuente.nombre, columnas: lugares });
  }
  return guardadas;
};

// Las fuentes guardadas, con sus columnas de nuevo por nombre: los mismos textos de `columnas` (una sola copia). null si
// alguna no tiene la forma que se guarda o una posición no es de la tabla
const fuentesConNombres = (guardadas, columnas) => {
  if (!Array.isArray(guardadas)) return null;
  const fuentes = [];
  for (const fuente of guardadas) {
    if (!esFuente(fuente)) return null;
    const nombres = fuente.columnas.map((lugar) => (Number.isInteger(lugar) && lugar >= 0 ? columnas[lugar] : undefined));
    if (nombres.some((nombre) => typeof nombre !== 'string')) return null;
    fuentes.push({ nombre: fuente.nombre, columnas: nombres });
  }
  return fuentes;
};

/**
 * La tabla guardada de un recurso del portal, `{ columnas, filas, cortado, cortado_filas, cortado_columnas, fuentes }` como la
 * devolvió `leerArchivo` (`cortado`, armado con los dos cortes), si se leyó hace menos de 24 h (medido en la base contra
 * `ahora`); si no está, venció, tiene una hora posterior a `ahora`, es de otra versión (VERSION_DE_LA_CACHE), está rota o
 * pasa TOPE_DE_LA_TABLA al descomprimirla (se corta ahí, sin terminar), null.
 */
export const leerArchivoGuardado = async (recursoId, ahora) => {
  exigirAhora(ahora);
  if (!textoDe1A(recursoId, 64)) return null;
  const [[fila]] = await pool.query(
    `SELECT columnas, filas FROM datito_archivos WHERE recurso_id = ? AND ${LECTURA_VIGENTE}`, [recursoId, ahora, ahora]
  );
  if (fila === undefined) return null;
  try {
    const columnas = JSON.parse(fila.columnas);
    const json = await descomprimir(fila.filas, { maxOutputLength: TOPE_DE_LA_TABLA });
    const guardada = JSON.parse(json.toString('utf8'));
    const { version, filas } = guardada;
    if (version !== VERSION_DE_LA_CACHE || !Array.isArray(columnas) || !Array.isArray(filas)) return null;
    const fuentes = fuentesConNombres(guardada.fuentes, columnas);
    if (fuentes === null) return null;
    const porFilas = guardada.cortado_filas === true;
    const porColumnas = guardada.cortado_columnas === true;
    return { columnas, filas, cortado: porFilas || porColumnas, cortado_filas: porFilas, cortado_columnas: porColumnas, fuentes };
  } catch {
    return null;
  }
};

/**
 * El sello de la tabla guardada de un recurso: la hora de su lectura ('AAAA-MM-DD HH:MM:SS'), si vale (como en
 * leerArchivoGuardado); si no, null. Sin traer las filas: con él, la memoria del proceso sabe si su copia sigue siendo la de la
 * caché (Ruling 60).
 */
export const selloDelArchivo = async (recursoId, ahora) => {
  exigirAhora(ahora);
  if (!textoDe1A(recursoId, 64)) return null;
  const [[fila]] = await pool.query(
    `SELECT DATE_FORMAT(leido_at, '%Y-%m-%d %H:%i:%s') AS leido_at FROM datito_archivos WHERE recurso_id = ? AND ${LECTURA_VIGENTE}`,
    [recursoId, ahora, ahora]
  );
  return fila?.leido_at ?? null;
};

/**
 * Guarda la tabla leída de un recurso (la de `leerArchivo`), con su URL y la hora `ahora`, en lugar de la anterior: las
 * columnas en JSON y `{ version, filas, cortado_filas, cortado_columnas, fuentes }` en JSON comprimido con gzip (un corte que
 * no viene es false; `cortado` no se guarda: sale de los dos; las columnas de cada fuente, por su posición en `columnas`);
 * `bytes` es el tamaño de lo comprimido. Sin columnas, filas o fuentes en listas, o con una fuente que nombra una columna que
 * la tabla no tiene, TypeError. Si ese JSON pasa TOPE_DE_LA_TABLA, rechaza con TablaMuyGrande, sin escribir (se mide
 * primero). Resuelve true si la guardó; false si no entra en la tabla (un id de más de 64 caracteres, una URL de más de 1000,
 * las columnas de más de 64 KB o lo comprimido de más de TOPE_DE_LA_CACHE), sin escribir.
 */
export const guardarArchivo = async (recursoId, url, tabla, ahora) => {
  exigirAhora(ahora);
  const fuentes = Array.isArray(tabla?.columnas) && Array.isArray(tabla?.filas) && Array.isArray(tabla?.fuentes)
    ? fuentesConPosiciones(tabla.fuentes, tabla.columnas) : null;
  if (fuentes === null) throw new TypeError('La tabla del archivo no es válida');
  const json = JSON.stringify({
    version: VERSION_DE_LA_CACHE, filas: tabla.filas, cortado_filas: tabla.cortado_filas === true,
    cortado_columnas: tabla.cortado_columnas === true, fuentes
  });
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

/**
 * Los metadatos del portal guardados: `{ paquetes, leidoAt }`, los paquetes (cada uno, el objeto que se guardó) por slug, y la
 * hora de la última lectura (`datito_config.catalogo_at`, texto o null). Una fila rota se saltea.
 * Con `ahora`, suma `vencido`: true si nunca se leyó o si la lectura tiene 24 h o más (o una hora posterior a `ahora`), medido
 * en la base.
 */
export const leerCatalogoGuardado = async (ahora) => {
  const conVencimiento = ahora !== undefined;
  if (conVencimiento) exigirAhora(ahora);
  const [[config]] = await pool.query(
    `SELECT DATE_FORMAT(catalogo_at, '%Y-%m-%d %H:%i:%s') AS leido_at,
            (catalogo_at IS NULL OR TIMESTAMPDIFF(SECOND, catalogo_at, ?) NOT BETWEEN 0 AND 86399) AS vencido
     FROM datito_config WHERE id = 1`,
    [conVencimiento ? ahora : null]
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
  if (conVencimiento) resultado.vencido = config === undefined || Number(config.vencido) === 1;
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

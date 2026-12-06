// El resumen público (spec 2026-12-06-resumen-publico, 5): lo que lee GET /api/resumen-publico, para que las reglas
// (services/resumenPublicoReglas.js) lo armen. Solo lee, y solo lo que puede salir sin sesión: de un dataset, las tres columnas
// que hacen al estado y el título; de un área o de una persona, nada.
// Las fechas salen como 'AAAA-MM-DD' (DATE_FORMAT) y los TIMESTAMP, que están en UTC, como segundos UNIX: su día es el de
// Argentina (hoyArgentina del instante).
import pool from '../config/database.js';
import { hoyArgentina } from './notasDigitalesCalendario.js';
import { filasDeFeriados } from './feriadosDatos.js';
import { TOPE_DE_NOVEDADES } from './resumenPublicoReglas.js';

// Los datasets activos, con lo que pide estadoDelDataset
const SELECT_DATASETS = `
  SELECT DATE_FORMAT(d.proxima_actualizacion, '%Y-%m-%d') AS proxima, f.meses AS meses, d.tipo_gestion
    FROM datasets d
    LEFT JOIN frecuencias f ON f.id = d.frecuencia_id
   WHERE d.activo = TRUE`;

// Las últimas altas: el dataset se inserta al aprobarse su alta, así que created_at es el momento en que se registró
const SELECT_ALTAS = `
  SELECT d.id, d.titulo, UNIX_TIMESTAMP(d.created_at) AS registrada_ts
    FROM datasets d
   WHERE d.activo = TRUE AND d.created_at IS NOT NULL
   ORDER BY d.created_at DESC, d.id DESC
   LIMIT ${TOPE_DE_NOVEDADES}`;

// Las últimas cargas: la fila del historial se inserta al aprobarse el registro de una actualización, con la carga en el
// portal, el vencimiento que cumplió y la próxima que dejó. Las de un dataset dado de baja no salen
const SELECT_CARGAS = `
  SELECT h.id, d.titulo,
         DATE_FORMAT(h.fecha_actualizacion, '%Y-%m-%d') AS carga,
         DATE_FORMAT(h.vencimiento, '%Y-%m-%d') AS vencimiento,
         DATE_FORMAT(h.proxima_nueva, '%Y-%m-%d') AS proxima_nueva,
         UNIX_TIMESTAMP(h.created_at) AS registrada_ts
    FROM historial_actualizaciones h
    JOIN datasets d ON d.id = h.dataset_id
   WHERE d.activo = TRUE AND h.created_at IS NOT NULL
   ORDER BY h.created_at DESC, h.id DESC
   LIMIT ${TOPE_DE_NOVEDADES}`;

// El instante en que se registró (segundos UNIX) y su día en Argentina
const conRegistro = ({ registrada_ts: segundos, ...resto }) => {
  const orden = Number(segundos);
  return { ...resto, orden, registrada_el: hoyArgentina(new Date(orden * 1000)) };
};

// Las filas de los feriados, o null si la tabla no se puede leer: el resumen sale igual, sin el día hábil ni el próximo
// feriado (spec, 4.3). El error completo, solo en la consola
const feriadosONada = async (conexion) => {
  try {
    return await filasDeFeriados(conexion);
  } catch (error) {
    console.error('Resumen público: no se pudieron leer los feriados; sale sin el día hábil ni el próximo feriado.', error);
    return null;
  }
};

/**
 * Lo que necesita resumenPublico: { datasets, feriados, altas, cargas }. La tabla de feriados se lee una sola vez; si falla,
 * feriados es null y lo demás sale igual. Si falla otra lectura, tira. `conexion`: el pool, o una conexión.
 */
export const leerLoDelResumen = async (conexion = pool) => {
  const [datasets] = await conexion.query(SELECT_DATASETS);
  const [altas] = await conexion.query(SELECT_ALTAS);
  const [cargas] = await conexion.query(SELECT_CARGAS);
  const feriados = await feriadosONada(conexion);
  return { datasets, feriados, altas: altas.map(conRegistro), cargas: cargas.map(conRegistro) };
};

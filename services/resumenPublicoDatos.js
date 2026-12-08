// El resumen público (spec 2026-12-06-resumen-publico, 5, y 2026-12-08-resumen-publico-agenda): lo que lee
// GET /api/resumen-publico, para que las reglas (services/resumenPublicoReglas.js) lo armen. Solo lee, y solo lo que puede salir
// sin sesión: de un dataset, las tres columnas que hacen al estado y el título; de un área, de un contacto o de un usuario, nada.
// De Mi espacio, solo los eventos Laboral, con su día, sus horas y su título: un Laboral es público por decisión del usuario
// (spec de la agenda, 3). Su detalle, quién lo creó y con quién es no se leen.
// Las fechas salen como 'AAAA-MM-DD' (DATE_FORMAT) y los TIMESTAMP, que están en UTC, como segundos UNIX: su día es el de
// Argentina (hoyArgentina del instante).
import pool from '../config/database.js';
import { hoyArgentina } from './notasDigitalesCalendario.js';
import { filasDeFeriados } from './feriadosDatos.js';
import { calendarioCon } from './feriadosReglas.js';
import { datoQuincenaEnMiEspacio } from './datoQuincenaCorreoReglas.js';
import { leerConfig, ultimaRegularConSuCorreo } from './datoQuincenaCorreoDatos.js';
import { TOPE_DE_NOVEDADES, TOPE_DE_EVENTOS, FECHAS_DEL_DATO_EN_LA_AGENDA, mesesDeLaAgenda } from './resumenPublicoReglas.js';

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

// Los eventos Laboral activos de la grilla de la agenda, de lunes a viernes (WEEKDAY: 0 es lunes), por fecha, hora de inicio e
// id. Un Laboral es compartido = 1 con publico = 0, con personas elegidas o para todos: no se recorta a los de «Todos». No se
// une con usuarios: uno cuyo creador ya no está sale igual. Uno más que el tope, para saber si había más
const SELECT_EVENTOS = `
  SELECT e.id, DATE_FORMAT(e.fecha, '%Y-%m-%d') AS fecha,
         TIME_FORMAT(e.desde, '%H:%i') AS desde, TIME_FORMAT(e.hasta, '%H:%i') AS hasta, e.titulo
    FROM mi_espacio_eventos e
   WHERE e.activo = 1 AND e.compartido = 1 AND e.publico = 0
     AND e.fecha BETWEEN ? AND ? AND WEEKDAY(e.fecha) < 5
   ORDER BY e.fecha, e.desde, e.id
   LIMIT ${TOPE_DE_EVENTOS + 1}`;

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
 * Las fechas del dato de la quincena, las de la agenda de Mi espacio (datoQuincenaEnMiEspacio), o null si no se puede saber
 * (spec de la agenda, 5.4). Aislado, como datoQuincenaDelListado en Mi espacio: si la lectura o el armado fallan, null, el error
 * a la consola y el resumen sale igual.
 * Sin las filas de los feriados no se llama a la función: calendarioCon(null) arma un calendario con los 9 fijos y sin error, y
 * saldrían fechas estimadas con los 9 fijos. En Mi espacio no pasa, porque ahí la lectura de los feriados tira antes.
 */
const datoQuincenaONada = async ({ ahora, feriados }, conexion) => {
  if (!Array.isArray(feriados)) return null;
  try {
    const [{ envioActivo }, ultima] = await Promise.all([leerConfig(conexion), ultimaRegularConSuCorreo(conexion)]);
    // Más fechas que las cinco de Mi espacio: la agenda del resumen cubre tres meses
    return datoQuincenaEnMiEspacio({
      envioActivo, ultima, ahora, calendario: calendarioCon(feriados), filasDeFeriados: feriados,
      cuantas: FECHAS_DEL_DATO_EN_LA_AGENDA
    });
  } catch (error) {
    console.error('Resumen público: no se pudo leer el dato de la quincena; la agenda sale sin sus fechas.', error);
    return null;
  }
};

/**
 * Lo que necesita resumenPublico: { datasets, feriados, altas, cargas, eventos, datoQuincena }. `hoy` ('AAAA-MM-DD') da el rango
 * de la agenda y `ahora` ('AAAA-MM-DD HH:MM:SS', hora argentina), el momento para el dato de la quincena. La tabla de feriados se
 * lee una sola vez; si falla, feriados es null y lo demás sale igual. El dato de la quincena también va aislado (null). Si falla
 * otra lectura, la de los eventos incluida, tira. `conexion`: el pool, o una conexión.
 */
export const leerLoDelResumen = async ({ hoy, ahora }, conexion = pool) => {
  const { desde, hasta } = mesesDeLaAgenda(hoy);
  const [datasets] = await conexion.query(SELECT_DATASETS);
  const [altas] = await conexion.query(SELECT_ALTAS);
  const [cargas] = await conexion.query(SELECT_CARGAS);
  const [eventos] = await conexion.query(SELECT_EVENTOS, [desde, hasta]);
  const feriados = await feriadosONada(conexion);
  const datoQuincena = await datoQuincenaONada({ ahora, feriados }, conexion);
  return { datasets, feriados, altas: altas.map(conRegistro), cargas: cargas.map(conRegistro), eventos, datoQuincena };
};

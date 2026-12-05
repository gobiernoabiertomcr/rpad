/**
 * «Registrar actualización» (spec 2026-10-24-metricas-y-reportes, sección 4): las reglas del registro, puras (sin pool ni
 * Date; ninguna depende del reloj).
 *
 * El origen de los datos, solo en gestión externa: 'area' (los entregó el área) o 'fuente_publica' (Datos Públicos los
 * obtuvo de una fuente pública: el digesto, el Boletín Oficial, la web de Vialidad…). En gestión interna no se pregunta:
 * siempre entregan la DGMIT y la DIT. Viaja en el cambio (`datos_nuevos.origen_datos`) junto con `recibido_el`.
 *
 * La edición que registra una actualización (spec 2026-12-04-editar-cargado-en-el-portal, 4.1, 4.4 y 4.5): cuándo una
 * edición del formulario cuenta como «Registrar actualización», el freno de la carga anterior a la guardada y qué campos de
 * la ficha cambian además en un registro (el cambio mixto), con la comparación del valor anterior con el nuevo que usa
 * también la nota de auditoría (valorComparable).
 */

import { textoRequiereNota } from './requiereNotaReglas.js';
import { formatoCorto } from './notasDigitalesCalendario.js';

export const ORIGENES_DATOS = Object.freeze(['area', 'fuente_publica']);

// Las opciones del modal «¿Quién entregó los datos?»
export const OPCIONES_ORIGEN = Object.freeze({
  area: 'Los entregó el área',
  fuente_publica: 'Los obtuvo Datos Públicos de una fuente pública'
});

// El texto corto: la comparación de Mi Perfil y el detalle del movimiento del Seguimiento
export const TEXTO_ORIGEN = Object.freeze({
  area: 'Los entregó el área',
  fuente_publica: 'Fuente pública'
});

// Lo que responde el servidor (y copia el formulario del navegador) cuando falta la fecha o, en externa, el origen
export const MENSAJE_FALTA_RECIBIDO = 'Indicá cuándo se recibieron los datos.';
export const MENSAJE_FALTA_ORIGEN = 'Indicá quién entregó los datos.';

// Una edición del formulario que cambia a la vez «Cargado en el portal» y la próxima: eso es registrar una actualización
export const MENSAJE_EDICION_REGISTRA = 'Para registrar una actualización, usá «Registrar actualización».';

/**
 * Lo que llegó en el pedido, como 'area', 'fuente_publica' o null (sin dato: null, undefined y ''). Cualquier otro valor tira
 * TypeError (el controlador responde 400), como normalizarRequiereNota.
 */
export const normalizarOrigen = (valor) => {
  if (valor === undefined || valor === null || valor === '') return null;
  if (ORIGENES_DATOS.includes(valor)) return valor;
  throw new TypeError("origen_datos tiene que ser 'area', 'fuente_publica' o vacío");
};

/**
 * El origen que el modal trae elegido (se puede cambiar): la fuente pública en un externo con «Requiere nota DGMIT: No»; si
 * no, ninguno. Ojo: el 0 es un valor y se compara con ===.
 */
export const origenSugerido = ({ tipo_gestion, requiere_nota } = {}) =>
  (tipo_gestion === 'externa' && requiere_nota === 0 ? 'fuente_publica' : null);

// Cómo se llama la fecha: «Obtenido el» si los datos salieron de una fuente pública; si no, «Recibido el»
export const rotuloDeLaFecha = (origen) => (origen === 'fuente_publica' ? 'Obtenido el' : 'Recibido el');

/**
 * El texto con que se muestra el origen (TEXTO_ORIGEN) o sinDato (por defecto, la raya). Nunca tira: un valor que no es un
 * origen cuenta como sin dato.
 */
export const textoOrigen = (valor, sinDato = '—') =>
  (ORIGENES_DATOS.includes(valor) ? TEXTO_ORIGEN[valor] : sinDato);

// Una fecha final con valor: ni undefined (no llegó y no hay guardada), ni null, ni '' (se vació)
const conValor = (valor) => valor !== undefined && valor !== null && valor !== '';

/**
 * Qué hace una edición del formulario con «Cargado en el portal» y la próxima (spec 2026-12-04, 4.1). cambiaCarga y
 * cambiaProxima: si cambian contra lo guardado, por el día; cargaFinal y proximaFinal: lo que llega o, si no llega, lo
 * guardado; pide: el registra_actualizacion del pedido.
 * - 'edicion': no cambian las dos; una edición como siempre (también corregir una sola fecha hacia atrás).
 * - 'registro': cambian las dos, las dos quedan con valor y el pedido trae el true literal: se valida y se guarda como un
 *   registro de actualización.
 * - 'rechazo': cambian las dos pero falta el true literal (la pestaña con la página anterior manda el cuerpo de antes, sin
 *   la recepción ni el origen; 'true' o 1 tampoco valen) o una de las dos queda vacía (vaciar la carga o pasar a Eventual no
 *   es una carga nueva): el 400 MENSAJE_EDICION_REGISTRA de siempre.
 */
export const caminoDeLaEdicion = ({ cambiaCarga, cambiaProxima, cargaFinal, proximaFinal, pide } = {}) => {
  if (!(cambiaCarga && cambiaProxima)) return 'edicion';
  return conValor(cargaFinal) && conValor(proximaFinal) && pide === true ? 'registro' : 'rechazo';
};

/**
 * Una carga anterior a la guardada armaría un ciclo que cierra antes de empezar (spec 2026-12-04, 4.4): la frenan la edición
 * que registra y «Registrar actualización», con este mensaje (el navegador tiene su copia, atada por un test de paridad).
 * ultima: la carga guardada, 'AAAA-MM-DD'.
 */
export const mensajeCargaAnterior = (ultima) =>
  `La fecha de carga en el portal no puede ser anterior a la última carga (${formatoCorto(ultima)})`;

/**
 * Los campos de la ficha (spec 2026-12-04, 4.5): los que guarda una edición menos las tres fechas. Un registro del modal no
 * los trae; uno hecho por la edición, sí, y si alguno cambia es un cambio mixto.
 */
export const CAMPOS_DE_LA_FICHA = Object.freeze(['titulo', 'descripcion', 'area_id', 'frecuencia_id', 'tema_principal_id',
  'tema_secundario_id', 'url_dataset', 'observaciones', 'que_se_solicita', 'tipo_pedido', 'tipo_gestion', 'requiere_nota',
  'formatos']);

// El tipo de un cambio mixto en los emails (recordatorio de las 14:00 y aviso sin auditor), la nota de auditoría y el Libro
// de Correos, que de un registro sin otros cambios dicen «Actualización»
export const ROTULO_ACTUALIZACION_CON_OTROS = 'Actualización, con otros cambios';

// Las fechas del dataset: se comparan por el día y la nota de auditoría las muestra dd/mm/aaaa
export const CAMPOS_DE_FECHA = Object.freeze(['datos_al', 'ultima_actualizacion', 'recibido_el', 'proxima_actualizacion']);

// Lo vacío: null, undefined, un texto en blanco o una lista sin elementos (el 0 y el false no lo son)
export const valorVacio = (valor) =>
  valor === null || valor === undefined || String(valor).trim() === '' || (Array.isArray(valor) && valor.length === 0);
const esObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);

// La comparación del valor anterior con el nuevo, una sola: la usan el detalle de una modificación en la nota de auditoría
// (services/notasDigitalesContenido.js la importa) y otrosCambiosDelRegistro. Así, si la nota muestra la fila de un campo,
// Mi Perfil, los emails y el Libro dicen que el registro trae otros cambios. Vive acá porque la nota importa estas reglas
// para el cambio mixto, y este módulo solo importa hojas (al revés sería un ciclo).
// «Requiere nota DGMIT» por su texto (1, '1' y true son Sí; 0, '0' y false, No: el 0 es un valor), lo vacío igual a null,
// los formatos (ids o { id }) sin orden, las fechas por el día (al proponer un cambio, las fechas guardadas pueden llegar con
// hora, "2026-03-15T03:00:00.000Z": el día es el de los primeros 10 caracteres con Node en hora argentina o en UTC) y lo
// demás como texto (3 y '3' son lo mismo)
export const valorComparable = (campo, valor) => {
  if (campo === 'requiere_nota') return textoRequiereNota(valor, '');
  if (valorVacio(valor)) return '';
  if (campo === 'formatos') {
    return (Array.isArray(valor) ? valor : [valor])
      .map(formato => Number(esObjeto(formato) ? formato.id : formato))
      .sort((a, b) => a - b)
      .join(',');
  }
  if (CAMPOS_DE_FECHA.includes(campo)) return String(valor).slice(0, 10);
  return String(valor);
};

/**
 * Los campos de la ficha que cambian en un registro de actualización (spec 2026-12-04, 4.5), en el orden de
 * CAMPOS_DE_LA_FICHA: los que llegan en datos_nuevos (Object.hasOwn) y difieren de datos_anteriores. Solo un cambio editar
 * con el true literal de registro_actualizacion es un registro; de cualquier otro, []. Recibe los datos ya parseados y nunca
 * tira: sin datos_nuevos o sin datos_anteriores no hay contra qué comparar, y un registro siempre los guarda a los dos.
 */
export const otrosCambiosDelRegistro = (cambio) => {
  const nuevos = cambio?.datos_nuevos;
  const anteriores = cambio?.datos_anteriores;
  if (cambio?.tipo_cambio !== 'editar' || !esObjeto(nuevos) || !esObjeto(anteriores)) return [];
  if (nuevos.registro_actualizacion !== true) return [];
  return CAMPOS_DE_LA_FICHA.filter(campo =>
    Object.hasOwn(nuevos, campo) && valorComparable(campo, anteriores[campo]) !== valorComparable(campo, nuevos[campo]));
};

// Un cambio mixto: un registro en el que además cambia algún campo de la ficha. Un registro sin otros cambios se ve como
// siempre, venga del modal o de la edición
export const esCambioMixto = (cambio) => otrosCambiosDelRegistro(cambio).length > 0;

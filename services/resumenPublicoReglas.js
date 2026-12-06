// El resumen público (spec 2026-12-06-resumen-publico): lo que devuelve GET /api/resumen-publico, para una pantalla chica que
// no tiene sesión. Todo es puro: recibe hoy ('AAAA-MM-DD', hoyArgentina) y las filas ya leídas (services/resumenPublicoDatos.js),
// y no copia ninguna regla: el estado es estadoDelDataset, la tasa es tasaDeActualizacion y el día hábil es calendarioCon.
// No sale nada de áreas ni de personas: las filas que recibe ya no lo traen.
import { createHash } from 'crypto';
import { diasEntre, esFechaIso } from './notasDigitalesCalendario.js';
import { estadoDelDataset, tasaDeActualizacion } from './fechasDatasetReglas.js';
import { calendarioCon, diaDeLaSemana, feriadosDelAnio } from './feriadosReglas.js';

// El número del contrato: sube si cambia la forma de la respuesta
export const VERSION_DEL_RESUMEN = 1;
// Cuántas novedades salen
export const TOPE_DE_NOVEDADES = 5;
// «En 7 días»: los que vencen de hoy a 7 días y los que vencieron en los últimos 7
const DIAS_CERCA = 7;

export const TEXTOS_DE_NOVEDAD = Object.freeze({ alta: 'Dataset nuevo', carga: 'Carga', se_puso_al_dia: 'Se puso al día' });

const FIN_DE_SEMANA = Object.freeze(['sábado', 'domingo']);

/**
 * Los totales y los vencimientos (spec, 4.4 y 4.5). datasets: los activos, [{ proxima, meses, tipo_gestion }], con la próxima
 * como 'AAAA-MM-DD' o null y la frecuencia en meses (null es eventual). Una que no es una lista cuenta como ninguno.
 * - estado: { tasa, vencidos, proximos, actualizados, eventuales, sin_fecha, total }; vencidos son 'atrasado' y
 *   'sin-respuesta' juntos, y la tasa es la de la portada (0 si no queda ninguno con vencimiento).
 * - vencimientos: { proximos: [{ fecha, dias, cantidad }] por fecha, de la más cercana a la más lejana;
 *   vencidos: { cantidad, mas_reciente, dias } (dias: hace cuántos; null los dos sin vencidos); vencen_en_7_dias;
 *   vencieron_en_7_dias }.
 */
export const estadoDelResumen = (datasets, hoy) => {
  const cuenta = { vencidos: 0, proximos: 0, actualizados: 0, eventuales: 0, sin_fecha: 0 };
  const porFecha = new Map();
  let masReciente = null;
  let vencenCerca = 0;
  let vencieronCerca = 0;
  const lista = Array.isArray(datasets) ? datasets : [];

  for (const fila of lista) {
    const { estado, dias } = estadoDelDataset({
      proxima: fila?.proxima, meses: fila?.meses ?? null, tipoGestion: fila?.tipo_gestion, hoy
    });
    if (estado === 'actualizado') cuenta.actualizados++;
    else if (estado === 'eventual') cuenta.eventuales++;
    else if (estado === 'sin-fecha') cuenta.sin_fecha++;
    else if (estado === 'proximo') {
      cuenta.proximos++;
      const grupo = porFecha.get(fila.proxima) ?? { fecha: fila.proxima, dias, cantidad: 0 };
      grupo.cantidad++;
      porFecha.set(fila.proxima, grupo);
      if (dias <= DIAS_CERCA) vencenCerca++;
    } else {
      // 'atrasado' o 'sin-respuesta': en pantalla son lo mismo
      cuenta.vencidos++;
      if (masReciente === null || fila.proxima > masReciente) masReciente = fila.proxima;
      if (-dias <= DIAS_CERCA) vencieronCerca++;
    }
  }

  return {
    estado: {
      tasa: tasaDeActualizacion({
        alDia: cuenta.actualizados + cuenta.proximos, total: lista.length, eventuales: cuenta.eventuales
      }) ?? 0,
      vencidos: cuenta.vencidos,
      proximos: cuenta.proximos,
      actualizados: cuenta.actualizados,
      eventuales: cuenta.eventuales,
      sin_fecha: cuenta.sin_fecha,
      total: lista.length
    },
    vencimientos: {
      proximos: [...porFecha.values()].sort((a, b) => (a.fecha < b.fecha ? -1 : 1)),
      vencidos: {
        cantidad: cuenta.vencidos,
        mas_reciente: masReciente,
        dias: masReciente === null ? null : diasEntre(masReciente, hoy)
      },
      vencen_en_7_dias: vencenCerca,
      vencieron_en_7_dias: vencieronCerca
    }
  };
};

/**
 * Lo que falta para un feriado, con el plural hecho (spec, 4.3): { texto, antes, despues }. antes y despues son las palabras
 * de texto por separado, para una pantalla que dibuja el número aparte.
 */
export const loQueFalta = (dias) => {
  const antes = dias === 1 ? 'Falta' : 'Faltan';
  const despues = dias === 1 ? 'día' : 'días';
  return { texto: `${antes} ${dias} ${despues}`, antes, despues };
};

/**
 * El día de hoy y el próximo feriado (spec, 4.2 y 4.3). filas: las de filasDeFeriados, o null si la tabla no se pudo leer.
 * Devuelve { hoy: { fecha, dia_semana, es_dia_habil, feriado }, feriados: { disponible, proximo } }.
 * - Con la tabla: es_dia_habil sale de calendarioCon (el calendario único); feriado, el nombre del que rige hoy, caiga el día
 *   que caiga, o null; proximo, el primero que rige después de hoy y cae de lunes a viernes, del año de hoy o del siguiente:
 *   { fecha, dia_semana, nombre, tipo, dias, texto, antes, despues }, o null si no hay.
 * - Sin la tabla: es_dia_habil y feriado en null (nunca true: nadie toma un asueto por día hábil), disponible en false y
 *   proximo en null. Los 9 fijos no se entregan como si fueran el calendario.
 */
export const feriadosDelResumen = (filas, hoy) => {
  const delDia = { fecha: hoy, dia_semana: diaDeLaSemana(hoy) };
  if (!Array.isArray(filas)) {
    return {
      hoy: { ...delDia, es_dia_habil: null, feriado: null },
      feriados: { disponible: false, proximo: null }
    };
  }

  const anio = Number(hoy.slice(0, 4));
  const queRigen = [...feriadosDelAnio(filas, anio), ...feriadosDelAnio(filas, anio + 1)].filter((f) => f.rige);
  const deHoy = queRigen.find((f) => f.fecha === hoy);
  const siguiente = queRigen.find((f) => f.fecha > hoy && !FIN_DE_SEMANA.includes(f.dia_semana));
  const dias = siguiente ? diasEntre(hoy, siguiente.fecha) : null;

  return {
    hoy: { ...delDia, es_dia_habil: calendarioCon(filas).esDiaHabil(hoy), feriado: deHoy ? deHoy.nombre : null },
    feriados: {
      disponible: true,
      proximo: siguiente
        ? {
          fecha: siguiente.fecha, dia_semana: siguiente.dia_semana, nombre: siguiente.nombre, tipo: siguiente.tipo,
          dias, ...loQueFalta(dias)
        }
        : null
    }
  };
};

/**
 * El tipo de una carga (spec, 4.6): 'se_puso_al_dia' si guarda el vencimiento que cumplió, la carga en el portal es posterior
 * a ese vencimiento y la próxima que dejó no es anterior al día en que se registró; si no, 'carga'. Se compara con el día de la
 * carga, no con el de la aprobación: quien cargó a tiempo no «se puso al día» porque el cambio se aprobó después.
 */
export const tipoDeNovedad = ({ carga, vencimiento, proxima_nueva: proximaNueva, registrada_el: registradaEl } = {}) => {
  const todas = [carga, vencimiento, proximaNueva, registradaEl].every(esFechaIso);
  return todas && carga > vencimiento && proximaNueva >= registradaEl ? 'se_puso_al_dia' : 'carga';
};

// De la registrada más tarde a la más vieja; a igual instante, primero las cargas y, dentro de cada una, la de id más alto
const porRegistro = (a, b) => (b.orden - a.orden) || (a.esAlta - b.esAlta) || (b.id - a.id);

/**
 * Las novedades (spec, 4.6). altas: [{ id, titulo, registrada_el, orden }], una por dataset; cargas: [{ id, titulo, carga,
 * vencimiento, proxima_nueva, registrada_el, orden }], una por fila del historial. orden: el instante en que se registró
 * (segundos UNIX); registrada_el, su día en Argentina.
 * Devuelve { novedades, novedades_hoy }: las TOPE_DE_NOVEDADES últimas, cada una { clave, tipo, texto, titulo, fecha,
 * registrada_el } (fecha: el día de la carga en el portal o, en un alta, el del registro), y cuántas de ellas son de hoy.
 */
export const novedadesDelResumen = ({ altas, cargas, hoy } = {}) => {
  const deAltas = (Array.isArray(altas) ? altas : []).map((a) => ({
    orden: Number(a.orden), esAlta: 1, id: Number(a.id),
    novedad: {
      clave: `alta-${a.id}`, tipo: 'alta', texto: TEXTOS_DE_NOVEDAD.alta, titulo: String(a.titulo ?? ''),
      fecha: a.registrada_el, registrada_el: a.registrada_el
    }
  }));
  const deCargas = (Array.isArray(cargas) ? cargas : []).map((c) => {
    const tipo = tipoDeNovedad(c);
    return {
      orden: Number(c.orden), esAlta: 0, id: Number(c.id),
      novedad: {
        clave: `carga-${c.id}`, tipo, texto: TEXTOS_DE_NOVEDAD[tipo], titulo: String(c.titulo ?? ''),
        fecha: c.carga, registrada_el: c.registrada_el
      }
    };
  });
  const novedades = [...deAltas, ...deCargas].sort(porRegistro).slice(0, TOPE_DE_NOVEDADES).map((n) => n.novedad);
  return { novedades, novedades_hoy: novedades.filter((n) => n.registrada_el === hoy).length };
};

/**
 * La marca de la respuesta (spec, 4.1): los primeros 12 caracteres del SHA-256 de los datos, serializados con JSON.stringify.
 * Cambia cuando cambia cualquier dato (también al cambiar el día) y no entre dos pedidos iguales.
 */
export const marcaDe = (datos) => createHash('sha256').update(JSON.stringify(datos)).digest('hex').slice(0, 12);

/**
 * Los datos de GET /api/resumen-publico (spec, 4): { marca, version, hoy, feriados, estado, vencimientos, novedades,
 * novedades_hoy }, con la marca primera. Recibe lo de leerLoDelResumen y hoy.
 */
export const resumenPublico = ({ hoy, datasets, feriados, altas, cargas }) => {
  const datos = {
    version: VERSION_DEL_RESUMEN,
    ...feriadosDelResumen(feriados, hoy),
    ...estadoDelResumen(datasets, hoy),
    ...novedadesDelResumen({ altas, cargas, hoy })
  };
  return { marca: marcaDe(datos), ...datos };
};

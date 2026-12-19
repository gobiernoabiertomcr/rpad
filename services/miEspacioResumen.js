/**
 * Mi espacio (spec 2026-10-26-mi-espacio-licencias-y-horas, secciones 3.9, 7 y 8): el panel como datos. De lo cargado (el
 * `Estado`), su `Calculo` (`calcular` de services/miEspacioReglas.js), hoy y los feriados salen el Resumen «Titular»
 * (`resumenDe`; spec 2026-10-27-mi-espacio-resumen, sección 4: la frase de la banda, lo que vence en una línea y la médica
 * extraordinaria corta), la lista de licencias de un año (`filasDeLicencias`; la fila de una sola, `filaDeUnaLicencia`, para
 * la nota de una licencia: spec 2026-10-27-mi-espacio-licencia-word, sección 5), las tablas de horas extras
 * (`tablaDeHorasExtras`; en contrato, el día por día sale de las salidas) y la planilla de un mes de contrato
 * (`planillaDelMes`; spec 2026-10-27-mi-espacio-horas, sección 8), con todos sus números y sus textos: la página los imprime
 * tal cual y no recalcula nada (Ruling 19). También el próximo feriado de «Hoy y mañana» (`proximoFeriadoDe`) y, desde la spec
 * 2026-10-28-mi-espacio-licencia-anulada (2.2, 2.3 y sección 3), lo que en Configuración quedó distinto, para revisar
 * (`paraRevisarDe`), las licencias de otros años que la lista no tiene (`otrosAniosDe`) y en qué lista quedó una licencia
 * (`textoDeLaListaDe`). Desde la spec 2026-10-31-mi-espacio-dias-restituidos (5, 7 y 9), los días que restituye un asueto
 * cargado después de unas vacaciones: el aviso de cada grupo por restituir (entre la banda y «El resto»), su oración en la
 * bajada, «Vence pronto», sus opciones de «Cargar licencia», el «Revisá…» de lo ya pedido, la línea de cada grupo en la fila
 * de su carga y lo que dice el segundo paso de un pedido (`textoDeLaRestitucionHecha` y, de su carga,
 * `vacacionesDeLaRestitucion`), con los grupos que arma `restitucionesDe` en el cálculo y los textos de las reglas.
 *
 * Puras (sin pool ni Date local: las fechas son texto 'AAAA-MM-DD' y los meses, 'AAAA-MM'). Ninguna función tira: una
 * entrada rara da null, '', '—', una lista vacía o un objeto vacío. Todo número va como número y todo texto, como texto
 * plano: escaparlo le toca a quien lo dibuja. Nada dice «perdiste»: lo que no se usó a tiempo es «no utilizado
 * previamente» (spec, antiobjetivos), salvo «Perdés …» de las vacaciones al final de la bajada (decisión del usuario,
 * 27/10/2026: spec 2026-10-27-mi-espacio-dias-de-vacaciones, 2.6) y el de las horas de franquicia debajo de «Franquicias»
 * (spec 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.6).
 */
import { diaDeLaSemana, feriadosDelAnio, esDiaHabilCon, proximoFeriadoEnSemana } from './feriadosReglas.js';
import { diasEntre, esFechaIso, formatoCorto, sumarDias } from './notasDigitalesCalendario.js';
import { esAdmin, esAuditor } from './usuariosReglas.js';
import {
  MENSAJES_MI_ESPACIO, MODALIDADES, TEXTO_MODALIDAD, TIPOS_LICENCIA, TIPOS_POR_MODALIDAD, NOMBRES_TIPO, JORNADA,
  numeroTexto, mesEnFrase, nombreDelMes, diaYMes, enLista, modalidadDe, mesMas, topeDe, diasQueDescuentan, esDiaEntero,
  fueraDeLaModalidad, tieneSaldoInicial, horasDe, textoSinNoUtilizadas, rangoDeFechas, horaSalidaValida, tipoDeDia,
  horasDeLaSalida, enDiasDeFranco, textoDeLaSumaDelMes, licenciaDeDiaEnteroEn, mesDeLaPlanilla, textoDePerdidos, fechasEnLaFrase,
  diasLibresDelMes, porHabilitarDe, textoDeLosDiasHabiles, MESES_HASTA_LAS_HORAS, mesDeLaSalida, horasPorMesDeSalidas,
  repartoDelMes, textoDeLoQueSeMueve, diasDeLaCarga, fechasDeLosAsuetos, textoDelAvisoDeRestitucion,
  textoDelBotonDeRestitucion, textoDeLaFilaDeRestitucion, bajadaDeRestituciones, tituloDeRestitucionQueVence,
  DIAS_DEL_AVISO_DE_RESTITUCION, textoDeLaAyudaDeRestituidos, textoDelHastaDeRestituidos, TIPOS_CON_RESTITUIBLES,
  horasAcumuladasDe, horasDelMesDe, nombreCorto, mesHorasDe, ventanaDelFranco, diasLibresDelFranco,
  TIPOS_EXTRAORDINARIOS, DIAS_DE_MATERNIDAD, textoDeLosDiasCorridos, TEXTO_DEL_HASTA_DE_MATERNIDAD
} from './miEspacioReglas.js';

// Los dos formatos que ya estaban en las reglas: el panel los usa sin copiarlos
export { numeroTexto, mesEnFrase };

const MESES_CORTOS = Object.freeze(['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']);

const esObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const listaDe = (valor) => (Array.isArray(valor) ? valor : []);
const textoDe = (valor) => (typeof valor === 'string' ? valor : '');
// Un número de un cálculo o de la base (el '8.0' de un DECIMAL); lo que no es un número finito, 0
const cantidadDe = (valor) => {
  const numero = typeof valor === 'number' ? valor : (typeof valor === 'string' && valor.trim() !== '' ? Number(valor) : NaN);
  return Number.isFinite(numero) ? numero : 0;
};
// Un id como número (el de la base llega como número; el de un pedido, como texto): lo que no es ninguno de los dos, NaN
const idDe = (valor) => (typeof valor === 'number' || typeof valor === 'string' ? Number(valor) : NaN);
const anioDe = (fecha) => Number(fecha.slice(0, 4));
// El año de la lista o de la tabla: un entero de cuatro cifras, o un texto de cuatro cifras (el de la dirección); si no, null
const anioPedido = (valor) => {
  const anio = typeof valor === 'string' && /^\d{4}$/.test(valor) ? Number(valor) : valor;
  return Number.isInteger(anio) && anio >= 1000 && anio <= 9998 ? anio : null;
};
const compararTexto = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const mayuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);
const minuscula = (texto) => texto.charAt(0).toLowerCase() + texto.slice(1);
// '1 día', '3 días', '1,5 horas': la cantidad con su unidad, en singular solo con 1
const conUnidad = (cantidad, una, varias) => `${numeroTexto(cantidad)} ${cantidad === 1 ? una : varias}`;
const fechaCorta = (fecha) => (esFechaIso(fecha) ? formatoCorto(fecha) : '—');
// '1/1/2027': el día de una habilitación, sin ceros, como en las reglas de las mitades
const fechaSinCeros = (fecha) => `${Number(fecha.slice(8, 10))}/${Number(fecha.slice(5, 7))}/${fecha.slice(0, 4)}`;

// Los formatos de fechas y meses (`diaDeLaSemana` da el día en minúscula y con tilde: 'miércoles'). Lo que no es una fecha o
// un mes da la raya
const abreviado = (fecha) => mayuscula(diaDeLaSemana(fecha).slice(0, 3));
// 'Vie 23/10/2026'
export const diaCorto = (fecha) => (esFechaIso(fecha) ? `${abreviado(fecha)} ${formatoCorto(fecha)}` : '—');
// 'Jue 22/10': el de cada día de horas extras, sin el año
const diaCortoSinAnio = (fecha) => (esFechaIso(fecha) ? `${abreviado(fecha)} ${diaYMes(fecha)}` : '—');
// 'viernes 30/10'
export const diaLargo = (fecha) => (esFechaIso(fecha) ? `${diaDeLaSemana(fecha)} ${diaYMes(fecha)}` : '—');
// 'Octubre 2026'
export const mesTitulo = (mes) => {
  const nombre = nombreDelMes(mes);
  return nombre === '—' ? '—' : `${mayuscula(nombre)} ${mes.slice(0, 4)}`;
};

// Cómo se muestra la modalidad: el texto del vínculo (Planta permanente, Planta transitoria, Planta política o Contrato) si es
// el de la modalidad
const textoDeLaModalidad = (vinculo, modalidad) =>
  (modalidadDe(vinculo) === modalidad ? TEXTO_MODALIDAD[vinculo] : mayuscula(modalidad));

// Las ordinarias del reparto, con su año
const ordinariasDel = (cuenta) => listaDe(esObjeto(cuenta.reparto) ? cuenta.reparto.ordinarias : [])
  .filter((ordinaria) => esObjeto(ordinaria) && Number.isInteger(ordinaria.anio));
// La fila de los francos o de las horas a favor de un mes de uso, o null
const delMesDeUso = (lista, mes) => listaDe(lista).find((fila) => esObjeto(fila) && fila.mes_de_uso === mes) ?? null;
// Lo que suma un tipo con tope en un año (`usoDeLosTopes`), o 0
const usadosDe = (cuenta, tipo, anio) => cantidadDe(listaDe(cuenta.topes)
  .find((uso) => esObjeto(uso) && uso.tipo === tipo && uso.anio === anio)?.usados);
// Las horas acumuladas de contrato (`acumuladasDe`: spec 2026-11-03-mi-espacio-horas-acumuladas, 4), o un objeto vacío
const acumuladasDel = (cuenta) => (esObjeto(cuenta.acumuladas) ? cuenta.acumuladas : {});
// Lo que queda de ellas, nunca menos de 0 (un cambio posterior que deja la cuenta en negativo es un faltante, no un número)
const quedanAcumuladas = (cuenta) => Math.max(0, cantidadDe(acumuladasDel(cuenta).quedan));

// Lo no utilizado previamente de un año (`noUtilizadasDe`, solo planta), o null
const noUtilizadasDel = (cuenta, anio) => (esObjeto(cuenta.noUtilizadas) && Object.hasOwn(cuenta.noUtilizadas, anio)
  && esObjeto(cuenta.noUtilizadas[anio]) ? cuenta.noUtilizadas[anio] : null);

// Los días restituidos (spec 2026-10-31-mi-espacio-dias-restituidos, 5, 7 y 9): lo que ve la persona de los grupos de
// `restitucionesDe` (`calculo.restituciones`), con los textos de las reglas
const SITUACIONES_DE_RESTITUCION = Object.freeze(['por_restituir', 'pedida', 'cargada', 'perdida']);
const CASOS_DE_RESTITUCION = Object.freeze(['tomar', 'restituir']);

/**
 * Los grupos del cálculo que se pueden mostrar (`calculo.restituciones`, en el orden de `restitucionesDe`): con su clave, una
 * situación y un caso conocidos, sus días y su año enteros (los días, desde 1), su carga (un id positivo), su tanda (desde
 * 0) y su plazo. Un cálculo de antes, sin la clave, o con algo que no es una lista, [].
 */
const gruposDeRestitucion = (cuenta) => listaDe(cuenta.restituciones).filter((grupo) => esObjeto(grupo)
  && typeof grupo.clave === 'string' && SITUACIONES_DE_RESTITUCION.includes(grupo.situacion)
  && CASOS_DE_RESTITUCION.includes(grupo.caso) && Number.isInteger(grupo.dias) && grupo.dias > 0
  && Number.isInteger(grupo.anio) && Number.isInteger(grupo.licencia_id) && grupo.licencia_id > 0
  && Number.isInteger(grupo.tanda) && grupo.tanda >= 0 && esFechaIso(grupo.plazo));
const porRestituir = (grupos) => grupos.filter((grupo) => grupo.situacion === 'por_restituir');

// Lo que se manda para cargar o pedir los días de un grupo: `{ licencia_id, anio, tanda }`, el grupo como lo recibe la API
const restitucionDe = ({ licencia_id: licenciaId, anio, tanda }) => ({ licencia_id: licenciaId, anio, tanda });

/**
 * El botón que resuelve un grupo por restituir, en su aviso, en «Vence pronto» y en la línea de la fila: `{ texto, tipo,
 * grupo, restitucion }`, con el texto de las reglas («Cargar los días restituidos», «Cargar el día restituido» o «Pedir la
 * restitución»), `tipo` 'restituidos' (caso A: abre «Cargar licencia» con ese grupo) o 'restitucion' (caso B: abre «Pedir la
 * restitución»), la clave del grupo y su restitución.
 */
const accionDeRestitucion = (grupo) => ({
  texto: textoDelBotonDeRestitucion(grupo), tipo: grupo.caso === 'tomar' ? 'restituidos' : 'restitucion', grupo: grupo.clave,
  restitucion: restitucionDe(grupo)
});

// «Vence pronto» (spec, 3.9; la línea de cada cosa, spec 2026-10-27-mi-espacio-resumen, 4.1)
// Desde qué día del año se avisan la licencia y las horas de franquicia que vencen el 31/12 (en «Vence pronto» y, la
// licencia, en ámbar en la bajada: spec 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.5)
const AVISO_DE_LA_LICENCIA = '10-01';

// La línea de lo que vence, según los días corridos de hoy a su fecha: «Vence el viernes 30/10, en 4 días.», «Vence mañana.»,
// «Vence hoy.» o, si ya pasó (las horas a favor del mes después de su último día hábil, que siguen en la lista hasta que
// termina el mes), «Venció el viernes 30/10.». En singular solo con una cantidad de 1 (1 hora o 1 día; el franco tiene la suya);
// si no, «Vencen» y «Vencieron». «Venció» es neutro, como «vence»: nunca «perdiste»
const textoDeLoQueVence = (fecha, cantidad, hoy) => {
  const una = cantidad === 1;
  const faltan = diasEntre(hoy, fecha);
  if (faltan < 0) return `${una ? 'Venció' : 'Vencieron'} el ${diaLargo(fecha)}.`;
  const vence = una ? 'Vence' : 'Vencen';
  if (faltan === 0) return `${vence} hoy.`;
  if (faltan === 1) return `${vence} mañana.`;
  return `${vence} el ${diaLargo(fecha)}, en ${faltan} días.`;
};

// La línea de un franco por cargar, según los días corridos de hoy a su último día de carga (`cargar_hasta`, el último día del
// mes: hasta ahí el servidor lo deja cargar; spec 2026-12-14-mi-espacio-franco-plazo, 8): «Cargalo hasta el jueves 31/12, en 16
// días. Se usa hasta el 31/01/2027.», «Cargalo hasta mañana. …» o «Cargalo hoy. …»; con más de uno, «Cargalos … Se usan
// hasta el …». Nunca «Venció»: el día siguiente la fila ya terminó y sale de la lista
const textoDelFrancoPorCargar = (cargarHasta, usarHasta, cantidad, hoy) => {
  const una = cantidad === 1;
  const faltan = diasEntre(hoy, cargarHasta);
  const cargalo = una ? 'Cargalo' : 'Cargalos';
  const cuando = faltan <= 0 ? 'hoy' : faltan === 1 ? 'hasta mañana' : `hasta el ${diaLargo(cargarHasta)}, en ${faltan} días`;
  return `${cargalo} ${cuando}. ${una ? 'Se usa' : 'Se usan'} hasta el ${fechaCorta(usarHasta)}.`;
};

// Una cosa de «Vence pronto»: `{ fecha, dia, mes, titulo, texto, accion }` (el día y el mes, del talón; `accion`, el botón que
// la resuelve: `{ texto, tipo }` y, la de un grupo de días restituidos, también `grupo` y `restitucion`). El franco trae su
// propia línea en `texto`; las demás, la de `textoDeLoQueVence`
const cosaQueVence = ({ fecha, cantidad, titulo, accion, texto }, hoy) => ({
  fecha, dia: String(Number(fecha.slice(8, 10))), mes: MESES_CORTOS[Number(fecha.slice(5, 7)) - 1], titulo,
  texto: texto ?? textoDeLoQueVence(fecha, cantidad, hoy), accion
});

// Por qué un franco o unas horas a favor no tienen botón: ningún día libre en todo su mes (las horas a favor) o en toda su
// ventana (el franco, hasta `usarHasta`; spec 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.7, y 2026-12-14-mi-espacio-
// franco-plazo, 8). El pronombre concuerda como el botón: «usarlo» (1 franco), «usarlos», «usarla» (1 hora) y «usarlas»
const textoSinDiasLibres = (planta, cantidad, usarHasta) => {
  const pronombre = planta ? (cantidad === 1 ? 'lo' : 'los') : (cantidad === 1 ? 'la' : 'las');
  const cuando = planta ? `hasta el ${fechaCorta(usarHasta)}` : 'este mes';
  return `No te quedan días libres ${cuando} para usar${pronombre}.`;
};

/**
 * Lo que vence pronto, por fecha: el franco (en planta) o las horas a favor (en contrato) del mes en curso que siguen sin
 * usar. El franco, con el mes de sus horas («1 franco compensatorio de octubre») y su último día de carga, el último día del
 * mes (`cargar_hasta`), con hasta cuándo se usa (`textoDelFrancoPorCargar`); las horas a favor, en su último día hábil (hasta
 * que termina el mes: una licencia ya pasada se puede cargar igual). Y, desde el 1/10,
 * en planta, las horas de franquicia del año que todavía entran en algún día libre («22 horas de franquicia», con
 * «Cargar franquicia»: los `disponibles` de `franquiciaQueVence`, sin las perdidas; spec
 * 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.6) y los días disponibles de la licencia ordinaria que vence el 31/12 de
 * este año, en ese orden. El franco sin ningún día libre en toda su ventana (`diasLibresDelFranco`) o las horas a favor sin
 * ninguno en todo su mes (`diasLibresDelMes`, también los días que ya pasaron, con todas las licencias del estado, de cualquier
 * tipo y de cualquier modalidad; spec 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.7 y 7.2, y 2026-12-14-mi-espacio-franco-
 * plazo, 6.4) siguen, sin el botón (`accion` null) y con por qué en `sin_dias_libres`, la única cosa que suma esa clave: «No te
 * quedan días libres hasta el 31/01/2027 para usarlo.» o, en contrato, «… este mes …». Al final (spec
 * 2026-10-31-mi-espacio-dias-restituidos, 5 y 9), cada grupo de días por restituir en los últimos 30 días corridos antes de
 * su plazo (`DIAS_DEL_AVISO_DE_RESTITUCION`, hasta el plazo inclusive), en su plazo: «2 días restituidos de la 2024» o «2
 * días para restituir a la 2025», «Vencen el viernes 30/04, en 29 días.», con el botón de su aviso (`accionDeRestitucion`).
 * Todo por fecha (con la misma, en este orden).
 */
const venceProntoDe = ({ modalidad, hoy, mes, cuenta, datos, feriados }, grupos) => {
  const lista = [];
  const planta = modalidad === 'planta';
  const delMes = delMesDeUso(planta ? cuenta.francos : cuenta.horasAFavor, mes);
  const quedan = cantidadDe(delMes?.disponibles);
  const fechaDelMes = planta ? delMes?.cargar_hasta : delMes?.ultimo_dia_habil;
  if (quedan > 0 && esFechaIso(fechaDelMes)) {
    const titulo = planta
      ? `${conUnidad(quedan, 'franco compensatorio', 'francos compensatorios')} de ${nombreDelMes(delMes.mes_trabajado)}`
      : `${conUnidad(quedan, 'hora', 'horas')} a favor de ${nombreDelMes(mes)}`;
    const ocupadas = listaDe(datos.licencias);
    const sinDiasLibres = (planta ? diasLibresDelFranco(delMes, ocupadas, feriados) : diasLibresDelMes(mes, ocupadas, feriados)) === 0;
    let accion = null;
    if (!sinDiasLibres) {
      accion = planta
        ? { texto: quedan === 1 ? 'Cargarlo' : 'Cargarlos', tipo: 'franco' }
        : { texto: quedan === 1 ? 'Usarla' : 'Usarlas', tipo: 'horas_a_favor' };
    }
    const texto = planta ? textoDelFrancoPorCargar(fechaDelMes, delMes.usar_hasta, quedan, hoy) : undefined;
    const cosa = cosaQueVence({ fecha: fechaDelMes, cantidad: quedan, titulo, accion, texto }, hoy);
    lista.push(sinDiasLibres ? { ...cosa, sin_dias_libres: textoSinDiasLibres(planta, quedan, delMes.usar_hasta) } : cosa);
  }

  const anio = hoy.slice(0, 4);
  const finDelAnio = `${anio}-12-31`;
  if (hoy >= `${anio}-${AVISO_DE_LA_LICENCIA}`) {
    const horas = planta && esObjeto(cuenta.franquicia) ? cantidadDe(cuenta.franquicia.disponibles) : 0;
    if (horas > 0) {
      lista.push(cosaQueVence({
        fecha: finDelAnio, cantidad: horas, titulo: `${conUnidad(horas, 'hora', 'horas')} de franquicia`,
        accion: { texto: 'Cargar franquicia', tipo: 'franquicia' }
      }, hoy));
    }
    const vieja = ordinariasDel(cuenta).find((ordinaria) =>
      ordinaria.vence === finDelAnio && cantidadDe(ordinaria.disponibles) > 0);
    if (vieja !== undefined) {
      const dias = cantidadDe(vieja.disponibles);
      lista.push(cosaQueVence({
        fecha: finDelAnio, cantidad: dias, titulo: `${conUnidad(dias, 'día', 'días')} de la licencia ${vieja.anio}`,
        accion: { texto: 'Cargar vacaciones', tipo: 'vacaciones' }
      }, hoy));
    }
  }

  for (const grupo of porRestituir(grupos)) {
    const faltan = diasEntre(hoy, grupo.plazo);
    if (!(faltan >= 0 && faltan <= DIAS_DEL_AVISO_DE_RESTITUCION)) continue;
    lista.push(cosaQueVence({
      fecha: grupo.plazo, cantidad: grupo.dias, titulo: tituloDeRestitucionQueVence(grupo), accion: accionDeRestitucion(grupo)
    }, hoy));
  }
  return lista.sort((a, b) => compararTexto(a.fecha, b.fecha));
};

/**
 * Los meses ('AAAA-MM') de los días de vacaciones cargados a futuro que suma la capa `cargadas`: los que descuentan después
 * de hoy, salen de alguna licencia (sin los que quedaron sin cubrir) y de una de los años hasta el de hoy, las que muestra la
 * regla (spec 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.9). De qué licencia sale cada día de una carga se lee de su
 * `porFila`, en orden: dentro de una carga el reparto nunca vuelve a una licencia más vieja (sigue con la que empezó y,
 * cuando se le terminan, toma la más vieja con días ese día; una más vieja ya no gana días, porque todas sus mitades se
 * habilitan antes que la primera de una más nueva), así que sus días cubiertos van, en orden, de la licencia más vieja de
 * `porFila` a la más nueva. Sin `porFila`, ningún mes.
 */
const mesesCargados = ({ hoy, anio, datos, cuenta, feriados }) => {
  const reparto = esObjeto(cuenta.reparto) ? cuenta.reparto : {};
  const sinCubrir = reparto.sinCubrir instanceof Map ? reparto.sinCubrir : new Map();
  const porFila = reparto.porFila instanceof Map ? reparto.porFila : new Map();
  const meses = new Set();
  for (const fila of listaDe(datos.licencias)) {
    if (!esObjeto(fila) || fila.tipo !== 'vacaciones') continue;
    const sinDias = listaDe(sinCubrir.get(idDe(fila.id)));
    const partes = listaDe(porFila.get(idDe(fila.id)))
      .filter((parte) => esObjeto(parte) && Number.isInteger(parte.anio))
      .map((parte) => ({ anio: parte.anio, quedan: cantidadDe(parte.dias) }))
      .sort((a, b) => a.anio - b.anio);
    let actual = 0;
    for (const dia of diasQueDescuentan(fila, datos, feriados)) {
      if (sinDias.includes(dia)) continue;
      while (actual < partes.length && !(partes[actual].quedan > 0)) actual++;
      if (actual === partes.length) break;
      partes[actual].quedan -= 1;
      if (dia > hoy && partes[actual].anio <= anio) meses.add(dia.slice(0, 7));
    }
  }
  return [...meses].sort(compararTexto);
};

// Los meses de lo cargado, agrupados por año (spec 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.9): «para noviembre y
// diciembre», «para enero y febrero de 2027» o «para diciembre y para enero y febrero de 2027» (el año, solo si no es el de
// hoy). Recibe los meses en orden
const paraLosMeses = (meses, anio) => {
  const porAnio = new Map();
  for (const mes of meses) {
    const delAnio = anioDe(mes);
    if (!porAnio.has(delAnio)) porAnio.set(delAnio, []);
    porAnio.get(delAnio).push(nombreDelMes(mes));
  }
  return enLista([...porAnio].map(([delAnio, nombres]) =>
    `para ${enLista(nombres)}${delAnio === anio ? '' : ` de ${delAnio}`}`));
};

// Los días de vacaciones disponibles, el número de la frase del Resumen: los de las licencias hasta el año de hoy (`anio`), las
// que muestra la regla (`ordinariasDe` llega hasta la del año siguiente, sin nada habilitado)
const diasDisponibles = (cuenta, anio) => ordinariasDel(cuenta).filter((ordinaria) => ordinaria.anio <= anio)
  .reduce((suma, ordinaria) => suma + Math.max(0, cantidadDe(ordinaria.disponibles)), 0);

/**
 * El tanque de vacaciones: `{ numero, unidad, pie, capacidad, aria, capas }`. Las capas van de abajo hacia arriba: las
 * licencias con días disponibles (la que vence este año, `vence`; las demás alternan `tinta` y `medio`; la nota es su
 * vencimiento o «La primera mitad» si la segunda todavía no se habilitó), lo cargado a futuro (`cargadas`) y lo que todavía
 * no se habilita (`por_habilitar`), estas dos si no son 0. Las licencias de los años que vienen (`ordinariasDe` llega hasta
 * la del año siguiente, sin nada habilitado) no están en el tanque, ni lo cargado de ellas (spec
 * 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.9: «cargados» cuenta solo lo de las licencias que muestra). La capacidad es
 * la suma de las capas.
 */
const tanqueDeVacaciones = (panel) => {
  const { hoy, anio } = panel;
  const finDelAnio = `${hoy.slice(0, 4)}-12-31`;
  const ordinarias = ordinariasDel(panel.cuenta);
  const hastaEsteAnio = ordinarias.filter((ordinaria) => ordinaria.anio <= anio);
  const conDias = hastaEsteAnio.filter((ordinaria) => cantidadDe(ordinaria.disponibles) > 0);

  let alternadas = 0;
  const capas = conDias.map((ordinaria) => {
    let clase = 'vence';
    if (ordinaria.vence !== finDelAnio) clase = alternadas++ % 2 === 0 ? 'tinta' : 'medio';
    const nota = cantidadDe(ordinaria.habilitado) < cantidadDe(ordinaria.total)
      ? 'La primera mitad' : `Vence el ${fechaCorta(ordinaria.vence)}`;
    return { clase, n: cantidadDe(ordinaria.disponibles), nombre: `Licencia ${ordinaria.anio}`, nota };
  });

  // Solo lo cargado de las licencias que muestra la regla (spec 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.9)
  const cargados = hastaEsteAnio.reduce((suma, ordinaria) => suma + Math.max(0, cantidadDe(ordinaria.cargados)), 0);
  if (cargados > 0) {
    // Los meses agrupados por año: «Cargados para diciembre y para enero y febrero de 2027»
    const meses = mesesCargados(panel);
    const cargadosPara = cargados === 1 ? 'Cargado' : 'Cargados';
    capas.push({
      clase: 'cargadas', n: cargados, nombre: 'Cargados',
      nota: meses.length === 0 ? cargadosPara : `${cargadosPara} ${paraLosMeses(meses, anio)}`
    });
  }

  const porHabilitar = hastaEsteAnio.reduce((suma, ordinaria) => suma + Math.max(0, cantidadDe(ordinaria.por_habilitar)), 0);
  if (porHabilitar > 0) {
    // Las fechas, de la misma cuenta que la opción del tipo (`porHabilitarDe`; spec
    // 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.1): una mitad que ya está asignada entera a una carga no se nombra
    const fechas = [...new Set(porHabilitarDe(hastaEsteAnio, hoy).map(({ fecha }) => fecha))];
    const seHabilitan = porHabilitar === 1 ? 'Se habilita' : 'Se habilitan';
    capas.push({
      clase: 'por_habilitar', n: porHabilitar, nombre: 'Todavía no',
      nota: fechas.length === 0
        ? seHabilitan : `${seHabilitan} ${enLista(fechas.map((fecha) => `el ${fechaSinCeros(fecha)}`))}`
    });
  }

  const numero = diasDisponibles(panel.cuenta, anio);
  return {
    numero,
    unidad: numero === 1 ? 'día' : 'días',
    pie: conDias.length === 0 ? 'Sin días disponibles' : `de ${conUnidad(conDias.length, 'licencia', 'licencias')}`,
    capacidad: capas.reduce((suma, capa) => suma + capa.n, 0),
    aria: `Vacaciones: ${conUnidad(numero, 'día hábil disponible', 'días hábiles disponibles')}. Ver tus licencias`,
    capas
  };
};

// La banda «Titular» (spec 2026-10-27-mi-espacio-resumen, 4.2)

/**
 * La bajada de la frase: una oración `{ texto, vence }` por cada capa del tanque de vacaciones que explica la regla, en este
 * orden y solo las que hay: la licencia que vence en el año (desde el 1/10, como «Vence pronto», «3 vencen el jueves 31/12.»,
 * con `vence`: en ámbar en la página; antes, «12 vencen el 31/12/2027.», sin `vence`: spec
 * 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.5), lo cargado a futuro («5 ya están cargados para noviembre.», «34 ya
 * están cargados para diciembre y para enero y febrero de 2027.») y lo que todavía no se habilita («Otros 10 se habilitan el
 * 1/1/2027.»; sin «Otros» si la frase no tiene días). Los días son los de cada capa y los meses y las fechas, los de su nota,
 * que dice lo mismo con mayúscula («Cargados para noviembre», «Se habilitan el 1/1/2027»): no se vuelven a calcular. La capa
 * `vence` es la de la licencia que vence el 31/12 de este año. En singular solo con 1. Al final, si algo se pierde, el texto
 * de `textoDePerdidos` («Perdés 2 de la 2024 (vencen el 31/12/2026).», `vence`: spec 2026-10-27-mi-espacio-dias-de-vacaciones,
 * 2.6), que no es una capa: esos días ya no se pueden usar. Sin ninguna, [].
 * La oración de lo cargado suma `anio`, el de la lista de Licencias a la que lleva (spec 2026-10-28-mi-espacio-licencia-anulada,
 * 2.3 y 3.5): el año del primer mes con días cargados (`anioCargado`, que da quien la llama), o null si no se sabe; las demás
 * no lo llevan. Después de «Perdés …», las de los días por restituir (`bajadaDeRestituciones` de los `grupos`; spec
 * 2026-10-31-mi-espacio-dias-restituidos, 5 y 9: «Además, 2 restituidos de la 2024: empezá a tomarlos a más tardar el viernes
 * 30/04.», con `vence` los últimos 30 días antes del plazo). Esos días no suman a la frase (decisión 17).
 */
const bajadaDe = ({ numero, capas }, { hoy, perdidos, anioCargado, grupos }) => {
  const capa = (clase) => capas.find((una) => una.clase === clase);
  const bajada = [];
  const vence = capa('vence');
  if (vence !== undefined) {
    const vencen = vence.n === 1 ? 'vence' : 'vencen';
    const finDelAnio = `${hoy.slice(0, 4)}-12-31`;
    // Desde el 1/10, como «Vence pronto»: en ámbar y con el día de la semana; antes, en el color de la frase y con el año
    const desdeElAviso = hoy >= `${hoy.slice(0, 4)}-${AVISO_DE_LA_LICENCIA}`;
    const cuando = desdeElAviso ? diaLargo(finDelAnio) : fechaCorta(finDelAnio);
    bajada.push({ texto: `${numeroTexto(vence.n)} ${vencen} el ${cuando}.`, vence: desdeElAviso });
  }
  const cargadas = capa('cargadas');
  if (cargadas !== undefined) {
    const estan = cargadas.n === 1 ? 'ya está' : 'ya están';
    bajada.push({ texto: `${numeroTexto(cargadas.n)} ${estan} ${minuscula(cargadas.nota)}.`, vence: false, anio: anioCargado });
  }
  const porHabilitar = capa('por_habilitar');
  if (porHabilitar !== undefined) {
    let otros = '';
    if (numero > 0) otros = porHabilitar.n === 1 ? 'Otro ' : 'Otros ';
    bajada.push({ texto: `${otros}${numeroTexto(porHabilitar.n)} ${minuscula(porHabilitar.nota)}.`, vence: false });
  }
  if (perdidos !== '') bajada.push({ texto: perdidos, vence: true });
  return [...bajada, ...bajadaDeRestituciones(grupos, hoy)];
};

// La frase partida alrededor de los días de vacaciones disponibles, `[antes, cifra, despues]`: «Te quedan», '33' y «días de
// vacaciones»; con 1, «Te queda», '1' y «día de vacaciones»; con 0, «No te quedan días de vacaciones», '' y ''
const fraseDeLosDias = (numero) => {
  if (numero === 1) return ['Te queda', '1', 'día de vacaciones'];
  if (numero > 0) return ['Te quedan', numeroTexto(numero), 'días de vacaciones'];
  return ['No te quedan días de vacaciones', '', ''];
};

// El día y la modalidad, arriba de la frase y de la bienvenida: «Lunes 26 de octubre, planta permanente»
const encabezadoDelDia = (hoy, modalidad) => `${mayuscula(diaDeLaSemana(hoy))} ${Number(hoy.slice(8, 10))} de `
  + `${nombreDelMes(hoy.slice(0, 7))}, ${minuscula(modalidad.texto)}`;

/**
 * La frase de la banda: `{ encabezado, antes, cifra, despues, bajada }`. `encabezado` es el día de hoy sin el año y la
 * modalidad en minúscula («Lunes 26 de octubre, planta permanente»); `antes`, `cifra` y `despues`, la frase partida alrededor
 * de los días de vacaciones disponibles (los del tanque): «Te quedan», '33' y «días de vacaciones»; con 1, «Te queda», '1' y
 * «día de vacaciones»; con 0, «No te quedan días de vacaciones», '' y '' (la página no dibuja el número). La bajada suma al
 * final lo que se pierde de las ordinarias del reparto (`textoDePerdidos`), en la oración de lo cargado, el año del primer
 * mes con días cargados (`mesesCargados`, solo si hay algo cargado), y las oraciones de los días por restituir (`grupos`).
 */
const titularDe = (panel, modalidad, vacaciones, grupos) => {
  const { hoy, cuenta } = panel;
  const { numero } = vacaciones;
  const [primerMes] = vacaciones.capas.some((capa) => capa.clase === 'cargadas') ? mesesCargados(panel) : [];
  const [antes, cifra, despues] = fraseDeLosDias(numero);
  return {
    encabezado: encabezadoDelDia(hoy, modalidad),
    antes,
    cifra,
    despues,
    bajada: bajadaDe(vacaciones, {
      hoy, perdidos: textoDePerdidos(ordinariasDel(cuenta)), anioCargado: primerMes === undefined ? null : anioDe(primerMes),
      grupos
    })
  };
};

// Los demás tanques (spec, sección 8)
const NOMBRES_DE_LOS_TANQUES = Object.freeze({
  franquicia: 'Franquicias', estudios: 'Estudios', medica: 'Atención médica', familiar: 'Grupo familiar'
});

// Las horas de franquicia que ya no entran en los días libres que quedan hasta el 31/12 (las `perdidas` de
// `franquiciaQueVence`; spec 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.6), debajo de «Franquicias» en «El resto», en
// ámbar: «Perdés 8 horas (vencen el 31/12/2026).» («1 hora … vence»). Sin ninguna, ''
const textoDeLasHorasQuePerdes = ({ anio, cuenta }) => {
  const perdidas = esObjeto(cuenta.franquicia) ? cantidadDe(cuenta.franquicia.perdidas) : 0;
  if (perdidas <= 0) return '';
  return `Perdés ${conUnidad(perdidas, 'hora', 'horas')} (${perdidas === 1 ? 'vence' : 'vencen'} el `
    + `${fechaCorta(`${anio}-12-31`)}).`;
};

// El de un tipo con tope del año (`topeDe`): lo que queda de las horas de franquicia del año (42 sin otra cifra; con 1, «de 1
// hora»), de los días de estudios de la carrera y de los 25 días de atención médica y de grupo familiar. El de la franquicia
// suma `perdidas_texto` (las horas que se pierden, o ''): lo que queda es lo de siempre, con las que se pierden adentro
const tanqueDeTope = (tipo, panel) => {
  const { anio, datos, cuenta } = panel;
  const total = cantidadDe(topeDe(tipo, anio, datos.anios));
  const valor = Math.max(0, total - usadosDe(cuenta, tipo, anio));
  const [una, varias] = tipo === 'franquicia' ? ['hora', 'horas'] : ['día', 'días'];
  const nombre = NOMBRES_DE_LOS_TANQUES[tipo];
  const deTotal = `de ${numeroTexto(total)} ${total === 1 ? una : varias}`;
  return {
    clave: tipo, nombre, numero: numeroTexto(valor), unidad: valor === 1 ? una : varias,
    de: deTotal, valor, total, vence: false, pestana: 'licencias',
    aria: `${nombre}: ${valor === 1 ? 'queda' : 'quedan'} ${numeroTexto(valor)} ${deTotal}. Ver tus licencias`,
    ...(tipo === 'franquicia' ? { perdidas_texto: textoDeLasHorasQuePerdes(panel) } : {})
  };
};

// El de contrato en lugar de las franquicias: las horas a favor de este mes, en ámbar si quedan (vencen al final del mes)
const tanqueDeHoras = ({ mes, cuenta }) => {
  const delMes = delMesDeUso(cuenta.horasAFavor, mes);
  const valor = cantidadDe(delMes?.disponibles);
  const total = cantidadDe(delMes?.a_favor);
  const enElMes = `en ${nombreDelMes(mes)}`;
  return {
    clave: 'horas_a_favor', nombre: 'Horas a favor', numero: numeroTexto(valor), unidad: valor === 1 ? 'hora' : 'horas',
    de: `de ${numeroTexto(total)} ${enElMes}`, valor, total, vence: valor > 0, pestana: 'horas',
    aria: `Horas a favor: ${valor === 1 ? 'queda' : 'quedan'} ${numeroTexto(valor)} de ${numeroTexto(total)} horas `
      + `${enElMes}. Ver tus horas extras`
  };
};

// Con «No estudio» en el año, la licencia por estudios no tiene tope: no hay tanque ni se ofrece el tipo
const estudiaEsteAnio = ({ anio, datos }) => topeDe('estudios', anio, datos.anios) !== null;

const otrosTanques = (panel) => [
  panel.modalidad === 'planta' ? tanqueDeTope('franquicia', panel) : tanqueDeHoras(panel),
  ...(estudiaEsteAnio(panel) ? [tanqueDeTope('estudios', panel)] : []),
  tanqueDeTope('medica', panel),
  tanqueDeTope('familiar', panel)
];

// Una pastilla: el franco o las horas a favor de un mes de uso. `pendiente` si su mes trabajado todavía suma, `vence` si es
// el del mes en curso y le queda algo, y si no, `disponible`. Un franco lleva el mes de sus horas (el mismo que dice la
// nota; spec 2026-12-14-mi-espacio-franco-plazo, 8): «1 · Octubre · Cargalo hasta el 31/12», «1 · Noviembre · Se carga en
// enero», «1 · Diciembre · Sigue sumando»; las horas a favor, el mes en que se usan
const pastilla = (fila, planta, mes) => {
  const quedan = cantidadDe(fila.disponibles);
  const trabajado = textoDe(fila.mes_trabajado);
  const base = { numero: numeroTexto(quedan), mes: mayuscula(nombreDelMes(planta ? trabajado : fila.mes_de_uso)) };
  if (trabajado >= mes) {
    return { ...base, nota: planta ? 'Sigue sumando' : `${mayuscula(nombreDelMes(trabajado))} sigue sumando`, estado: 'pendiente' };
  }
  if (fila.mes_de_uso !== mes) {
    const nota = planta ? `Se carga en ${nombreDelMes(fila.mes_de_uso)}` : `Por las horas de ${nombreDelMes(trabajado)}`;
    return { ...base, nota, estado: 'disponible' };
  }
  if (quedan === 0) return { ...base, nota: planta ? 'Todos usados' : 'Todas usadas', estado: 'disponible' };
  if (planta) return { ...base, nota: `${quedan === 1 ? 'Cargalo' : 'Cargalos'} hasta el ${diaYMes(fila.cargar_hasta)}`, estado: 'vence' };
  return { ...base, nota: `De ${numeroTexto(cantidadDe(fila.a_favor))}, hasta el ${diaLargo(fila.ultimo_dia_habil)}`, estado: 'vence' };
};

// En gris al final de las pastillas. En planta, lo no utilizado previamente de este año: el mes de las horas del que viene si
// es uno solo, o el año. En contrato, las horas acumuladas, sin años (spec 2026-11-03-mi-espacio-horas-acumuladas, 10): «1,5 · Horas
// acumuladas · De meses anteriores» («1 · Hora acumulada»)
const previoDe = (planta, anio, cuenta) => {
  if (!planta) {
    const quedan = quedanAcumuladas(cuenta);
    if (quedan <= 0) return null;
    return {
      numero: numeroTexto(quedan), titulo: quedan === 1 ? 'Hora acumulada' : 'Horas acumuladas', nota: 'De meses anteriores'
    };
  }
  const delAnio = noUtilizadasDel(cuenta, anio);
  const quedan = cantidadDe(delAnio?.quedan);
  if (quedan <= 0) return null;
  const meses = listaDe(delAnio.meses).filter((mes) => esObjeto(mes) && cantidadDe(mes.quedan) > 0);
  const delSaldo = esObjeto(delAnio.saldo) && cantidadDe(delAnio.saldo.quedan) > 0;
  const titulo = !delSaldo && meses.length === 1
    ? mayuscula(nombreDelMes(meses[0].mes_trabajado)) : `Francos de ${anio}`;
  return { numero: numeroTexto(quedan), titulo, nota: quedan === 1 ? 'No utilizado previamente' : 'No utilizados previamente' };
};

/**
 * Las pastillas de debajo de los tanques: `{ titulo, meses: [{ numero, mes, nota, estado }], previo }`. En planta, los
 * francos que se cargan de este mes a dos más, los que tienen alguno, cada uno con el mes de sus horas; en contrato, las horas a favor de este mes y
 * del siguiente, las que tienen alguna. `previo` es lo no utilizado previamente del año (en contrato, las horas acumuladas),
 * o null.
 */
const pastillasDe = ({ modalidad, mes, anio, cuenta }) => {
  const planta = modalidad === 'planta';
  const lista = listaDe(planta ? cuenta.francos : cuenta.horasAFavor).filter(esObjeto);
  const meses = (planta ? [0, 1, 2] : [0, 1])
    .map((cuantos) => lista.find((fila) => fila.mes_de_uso === mesMas(mes, cuantos)))
    .filter((fila) => fila !== undefined && cantidadDe(planta ? fila.francos : fila.a_favor) > 0)
    .map((fila) => pastilla(fila, planta, mes));
  return { titulo: planta ? 'Francos compensatorios' : 'Horas a favor', meses, previo: previoDe(planta, anio, cuenta) };
};

// La médica extraordinaria, en una línea corta (spec 2026-10-27-mi-espacio-resumen, 4.3)
const textoDeLaExtraordinaria = ({ anio, cuenta }) => {
  const usados = usadosDe(cuenta, 'medica_extraordinaria', anio);
  const enElAnio = usados > 0 ? `Usaste ${conUnidad(usados, 'día', 'días')} en ${anio}.` : `No usaste en ${anio}.`;
  return `Atención médica extraordinaria: sin tope. ${enElAnio}`;
};

// Los nombres de las opciones de «Cargar licencia» (los de la maqueta)
const NOMBRES_DE_LAS_OPCIONES = Object.freeze({ ...NOMBRES_TIPO, familiar: 'Grupo familiar' });

// Lo primero que se habilita después de hoy de las licencias hasta el año de hoy, las que muestra la regla, y no está
// asignado a ninguna carga (`porHabilitarDe`; spec 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.1): «10 más el 1/1», con
// la fecha corta, sin el año (con dos fechas, la primera). Sin nada por habilitar, ''
const textoDeLoQueSeHabilita = ({ hoy, anio, cuenta }) => {
  const entradas = porHabilitarDe(ordinariasDel(cuenta).filter((ordinaria) => ordinaria.anio <= anio), hoy);
  if (entradas.length === 0) return '';
  const [{ fecha }] = entradas;
  const dias = entradas.filter((entrada) => entrada.fecha === fecha).reduce((suma, entrada) => suma + entrada.dias, 0);
  return `${numeroTexto(dias)} más el ${Number(fecha.slice(8, 10))}/${Number(fecha.slice(5, 7))}`;
};

// Lo que queda de cada tipo, debajo de su opción: «33 disponibles» (con lo que se habilita después, «45 disponibles · 10
// más el 1/1»), «Quedan 25 h de 42», «Quedan 9 de 15», «Sin tope», «1 de octubre · se usa hasta el 31/01» (los francos que se
// cargan este mes, con el mes de sus horas y hasta cuándo se usan; sin ninguno, «Ninguno para cargar este mes») y «Quedan 1,5 h en octubre» (con horas acumuladas, «Quedan 1,5 h en octubre · 6,5 acumuladas»: spec
// 2026-11-03-mi-espacio-horas-acumuladas, 5). La maternidad no tiene tope ni saldo: sus días, «180 días corridos» (spec
// 2026-12-18-mi-espacio-licencia-maternidad, 6)
const quedaDelTipo = (tipo, panel, tanques) => {
  if (tipo === 'vacaciones') {
    const disponibles = conUnidad(tanques.vacaciones.numero, 'disponible', 'disponibles');
    const despues = textoDeLoQueSeHabilita(panel);
    return despues === '' ? disponibles : `${disponibles} · ${despues}`;
  }
  if (tipo === 'medica_extraordinaria') return 'Sin tope';
  if (tipo === 'maternidad') return textoDeLosDiasCorridos(DIAS_DE_MATERNIDAD);
  if (tipo === 'franco') {
    const conFrancos = delMesDeUso(panel.cuenta.francos, panel.mes);
    const quedan = cantidadDe(conFrancos?.disponibles);
    if (quedan <= 0) return 'Ninguno para cargar este mes';
    return `${numeroTexto(quedan)} de ${nombreDelMes(conFrancos.mes_trabajado)} · `
      + `${quedan === 1 ? 'se usa' : 'se usan'} hasta el ${diaYMes(conFrancos.usar_hasta)}`;
  }
  const tanque = tanques.otros.find((otro) => otro.clave === tipo);
  if (tanque === undefined) return '';
  const queda = tanque.valor === 1 ? 'Queda' : 'Quedan';
  if (tipo === 'horas_a_favor') {
    const delMes = `${queda} ${tanque.numero} h en ${nombreDelMes(panel.mes)}`;
    const acumuladas = quedanAcumuladas(panel.cuenta);
    return acumuladas > 0 ? `${delMes} · ${conUnidad(acumuladas, 'acumulada', 'acumuladas')}` : delMes;
  }
  return `${queda} ${tanque.numero}${tipo === 'franquicia' ? ' h' : ''} de ${numeroTexto(tanque.total)}`;
};

// Lo que dice debajo de la opción de un grupo: «2 de la 2024 · empezar hasta el 30/04» (de un día, «1 de la 2024 · tomarlo
// hasta el 30/04»), con el año del plazo si no es el de hoy, como la bajada («… hasta el 30/04/2027», el día del asueto)
const quedaDeLosRestituidos = (grupo, hoy) => `${numeroTexto(grupo.dias)} de la ${grupo.anio} · `
  + `${grupo.dias === 1 ? 'tomarlo' : 'empezar'} hasta el `
  + (anioDe(grupo.plazo) === anioDe(hoy) ? diaYMes(grupo.plazo) : formatoCorto(grupo.plazo));

// De qué carga es un grupo, para dos opciones que dirían lo mismo: «de las vacaciones del 11/12/2026 al 08/01/2027» (en la
// recursión, «de los días restituidos del …»); sin sus fechas, ''
const deQueCarga = ({ carga }) => {
  if (!esObjeto(carga) || !esFechaIso(carga.desde) || !esFechaIso(carga.hasta)) return '';
  const cual = carga.tipo === 'restituidos' ? 'de los días restituidos' : 'de las vacaciones';
  return `${cual} del ${fechasDeUnaFrase(carga.desde, carga.hasta)}`;
};

/**
 * Las opciones de «Días restituidos» de «Cargar licencia» (spec 2026-10-31-mi-espacio-dias-restituidos, 7 y 9): una por
 * cada grupo por restituir del caso A, `{ tipo: 'restituidos', grupo, restitucion, nombre, queda_texto, dias, ayuda_desde,
 * ayuda_hasta }`, con la clave del grupo y su restitución (lo que se manda al guardar), sus días, lo que dice debajo de la
 * opción (`quedaDeLosRestituidos`: «2 de la 2024 · empezar hasta el 30/04») y las ayudas de «Desde» y del «Hasta», que pone
 * Mi espacio (`textoDeLaAyudaDeRestituidos` y `textoDelHastaDeRestituidos`). Si dos opciones dirían lo mismo (dos cargas con
 * un grupo de la misma licencia, los mismos días y el mismo plazo), cada una suma de qué carga es: «… · de las vacaciones
 * del 21/12 al 24/12/2026».
 */
const opcionesDeRestituidos = ({ hoy, feriados }, grupos) => {
  const delCasoA = porRestituir(grupos).filter((grupo) => grupo.caso === 'tomar');
  const quedas = delCasoA.map((grupo) => quedaDeLosRestituidos(grupo, hoy));
  return delCasoA.map((grupo, indice) => {
    const queda = quedas[indice];
    const repetida = quedas.indexOf(queda) !== quedas.lastIndexOf(queda) && deQueCarga(grupo) !== '';
    return {
      tipo: 'restituidos', grupo: grupo.clave, restitucion: restitucionDe(grupo), nombre: NOMBRES_DE_LAS_OPCIONES.restituidos,
      queda_texto: repetida ? `${queda} · ${deQueCarga(grupo)}` : queda,
      dias: grupo.dias, ayuda_desde: textoDeLaAyudaDeRestituidos(grupo, feriados),
      ayuda_hasta: textoDelHastaDeRestituidos(grupo.dias)
    };
  });
};

// Las opciones de «Cargar licencia»: los tipos de la modalidad, sin el uso autorizado (tiene su propio formulario), sin los
// días restituidos como un tipo más (se ofrecen uno por cada grupo por restituir del caso A, justo después de las
// vacaciones: `opcionesDeRestituidos`; spec 2026-10-31-mi-espacio-dias-restituidos, 7) ni, con «No estudio», los estudios.
// Primero las comunes, en el orden de `TIPOS_POR_MODALIDAD`, y al final las extraordinarias (`TIPOS_EXTRAORDINARIOS`), en ese
// mismo orden y con `extraordinaria: true`: la página las deja detrás del enlace de `otras_licencias_texto` (spec
// 2026-12-18-mi-espacio-licencia-maternidad, 8.3). La de la maternidad suma la ayuda del «Hasta», que pone Mi espacio
// (`ayuda_hasta`, como las de los días restituidos)
const NO_SE_OFRECEN = Object.freeze(['uso_autorizado', 'restituidos']);
const tiposDe = (panel, tanques, grupos) => {
  const delTipo = (tipo) => ({ tipo, nombre: NOMBRES_DE_LAS_OPCIONES[tipo], queda_texto: quedaDelTipo(tipo, panel, tanques) });
  const ofrecidos = TIPOS_POR_MODALIDAD[panel.modalidad]
    .filter((tipo) => !NO_SE_OFRECEN.includes(tipo) && (tipo !== 'estudios' || estudiaEsteAnio(panel)));
  const comunes = ofrecidos.filter((tipo) => !TIPOS_EXTRAORDINARIOS.includes(tipo)).flatMap((tipo) =>
    (tipo === 'vacaciones' ? [delTipo(tipo), ...opcionesDeRestituidos(panel, grupos)] : [delTipo(tipo)]));
  const extraordinarias = ofrecidos.filter((tipo) => TIPOS_EXTRAORDINARIOS.includes(tipo)).map((tipo) => (tipo === 'maternidad'
    ? { ...delTipo(tipo), ayuda_hasta: TEXTO_DEL_HASTA_DE_MATERNIDAD, extraordinaria: true }
    : { ...delTipo(tipo), extraordinaria: true }));
  return [...comunes, ...extraordinarias];
};

// El texto del enlace que suma las extraordinarias a «Cargar licencia» (spec 2026-12-18-mi-espacio-licencia-maternidad, 6 y
// 8.3): «Otras licencias: médica extraordinaria y maternidad», con los nombres de las opciones marcadas, con la inicial en
// minúscula. Sin ninguna, '' (y la página no muestra el enlace)
const textoDeLasOtrasLicencias = (tipos) => {
  const nombres = tipos.filter((opcion) => opcion.extraordinaria === true)
    .map(({ nombre }) => `${nombre.slice(0, 1).toLowerCase()}${nombre.slice(1)}`);
  return nombres.length === 0 ? '' : `Otras licencias: ${enLista(nombres)}`;
};

/**
 * Los avisos de los días por restituir, entre la banda y «El resto de AAAA» (spec 2026-10-31-mi-espacio-dias-restituidos, 5
 * y 9; decisión 9 de la sección 3): uno por grupo por restituir, `{ clave, texto, accion }`, con el texto de las reglas
 * (`textoDelAvisoDeRestitucion`, que cambia con hoy en el caso A) y el botón que lo resuelve (`accionDeRestitucion`). No es
 * un faltante: no frena nada ni prende la marca (la prende «Vence pronto»).
 */
const avisosDeRestitucion = (grupos, hoy) => porRestituir(grupos).map((grupo) => ({
  clave: grupo.clave, texto: textoDelAvisoDeRestitucion(grupo, hoy), accion: accionDeRestitucion(grupo)
}));

// La licencia activa del estado con ese id, o undefined
const licenciaActiva = (datos, id) => listaDe(datos.licencias).find((fila) => esObjeto(fila) && idDe(fila.id) === id);

/**
 * El «Revisá tus días restituidos…» de lo ya pedido (spec 2026-10-31-mi-espacio-dias-restituidos, 4 y 17.6), con la forma
 * de `paraRevisarDe`: `{ licencia_id, anio, texto, enlace }`, uno por grupo pedido o cargado con `revisar` (el de las reglas,
 * que no lo pone en un pedido del caso B pasado el plazo), con la licencia que hay que revisar en `licencia_id` y el año y el
 * enlace de sus fechas («Ver en Licencias de 2026»; si no dice desde cuándo, null y ''). Esa licencia es su carga (las
 * vacaciones de las que salen, también si siguen activas con otro tipo: el texto las nombra), salvo en uno cargado cuya carga
 * ya no está activa (decisión del controlador, por la revisión de la Task 7): ahí, la de los días restituidos (`carga_id`).
 * Uno pedido suma `restitucion_id`, `puede_borrar` (hasta el plazo inclusive) y `anio_de_origen` (la licencia a la que
 * volvieron los días): si su carga ya no está, su fila tampoco, y la
 * página dibuja la nota en Word y «Borrar el pedido» al lado del «Revisá…». Los repetidos (el mismo texto y el mismo año: dos
 * grupos de las mismas vacaciones que ya no están) van una vez, salvo los de un pedido, que traen su nota y su borrado.
 * Tampoco es un faltante.
 */
const paraRevisarDeRestituciones = (grupos, { datos, hoy }) => {
  const vistos = new Set();
  return grupos
    .filter((grupo) => (grupo.situacion === 'pedida' || grupo.situacion === 'cargada') && typeof grupo.revisar === 'string'
      && grupo.revisar !== '')
    .map((grupo) => {
      // Su carga, si sigue activa; si no, en uno cargado, la de los días restituidos. Unas vacaciones corregidas a otro tipo
      // siguen activas (el texto las nombra): la fila, con sus fechas de hoy
      const suCarga = licenciaActiva(datos, grupo.licencia_id);
      const deOtroTipo = esObjeto(suCarga) && !TIPOS_CON_RESTITUIBLES.includes(suCarga.tipo) && esFechaIso(suCarga.desde);
      const cargada = grupo.situacion === 'cargada' && !esObjeto(suCarga) ? licenciaActiva(datos, grupo.carga_id) : undefined;
      let [licenciaId, desde] = [grupo.licencia_id, esObjeto(grupo.carga) ? grupo.carga.desde : null];
      if (deOtroTipo) desde = suCarga.desde;
      else if (esObjeto(cargada) && esFechaIso(cargada.desde)) [licenciaId, desde] = [grupo.carga_id, cargada.desde];
      const anio = esFechaIso(desde) ? anioDe(desde) : null;
      const entrada = {
        licencia_id: licenciaId, anio, texto: grupo.revisar, enlace: anio === null ? '' : `Ver en Licencias de ${anio}`
      };
      if (grupo.situacion !== 'pedida') return entrada;
      const pedida = Number.isInteger(grupo.restitucion_id);
      return {
        ...entrada, restitucion_id: pedida ? grupo.restitucion_id : null, puede_borrar: pedida && hoy <= grupo.plazo,
        anio_de_origen: grupo.anio
      };
    })
    .filter((entrada) => {
      const clave = `${entrada.anio}|${entrada.texto}`;
      const repetida = vistos.has(clave);
      vistos.add(clave);
      return Object.hasOwn(entrada, 'restitucion_id') || !repetida;
    });
};

// Sin el saldo inicial solo se usan la Agenda y el Resumen con la bienvenida: el servidor sigue frenando las cargas y la página lo
// explica con estos textos, en lugar de lo que no se puede usar (spec 2026-11-04-mi-espacio-sin-saldos; decisión del usuario,
// 04/11/2026, para no tocar las reglas)
const TEXTO_DE_LA_BIENVENIDA = 'Para usar todas las funcionalidades de Mi espacio, primero tenés que cargar tus saldos. Mientras tanto, '
  + 'podés usar la Agenda.';
const TEXTO_SIN_SALDOS_LICENCIAS = 'Para usar Licencias, primero tenés que cargar tus saldos.';
const TEXTO_SIN_SALDOS_HORAS = 'Para usar Horas extras, primero tenés que cargar tus saldos.';

// Con una modalidad válida y sin arranque
const faltanLosSaldos = (datos) => MODALIDADES.includes(datos.modalidad) && !esFechaIso(datos.arranque);

// La bienvenida del Resumen: el día y la modalidad, «Hola, Laura» (el primer nombre: sin compararlo con nadie, porque se lo dice a
// la persona misma; sin un nombre, «Hola») y el texto. `modalidad` es la del Resumen, `{ clave, texto }`
const bienvenidaDe = (hoy, persona, modalidad) => {
  const nombre = nombreCorto({ id: persona.id, nombre: persona.nombre_completo }, []);
  return {
    encabezado: encabezadoDelDia(hoy, modalidad), saludo: nombre === '' ? 'Hola' : `Hola, ${nombre}`, texto: TEXTO_DE_LA_BIENVENIDA
  };
};

/**
 * El Resumen «Titular» (spec, secciones 3.9 y 8, y spec 2026-10-27-mi-espacio-resumen, sección 4), todo lo de
 * `GET /api/mi-espacio/resumen`. Recibe `{ persona, estado, calculo, hoy, feriados, hoyYManana, vinculos }`: `persona` es
 * `{ id, nombre_completo, rol, vinculo }`, `calculo` el de `calcular` con ese hoy y esos feriados, `hoyYManana` lo que arma
 * quien lo llama (`{ ausentes_hoy, ausentes_manana, proximo_feriado, eventos }`), que va tal cual, y `vinculos`, los de
 * `vinculosDe` (services/miEspacioPaso.js: un Map del id de cada fila a lo que dice de Configuración, con su `revision`).
 * Devuelve `{ modalidad: { clave, texto } | null, anio, al_texto, mensaje, abrir_saldos, persona: { nombre, ve_companeros,
 * audita, es_superadmin }, marca, vence_pronto, faltantes, para_revisar, tanques: { vacaciones, otros } | null, titular,
 * restituciones, pastillas, extraordinaria, tipos, otras_licencias_texto, hoy_y_manana }`:
 * - sin modalidad, `mensaje` es `sinModalidad` y no hay nada que mostrar ni cargar;
 * - con modalidad y sin arranque, `mensaje` es `sinArranque` y `abrir_saldos` es true (no se puede cargar nada hasta completar
 *   «Mis vacaciones y saldos») y, con un hoy válido, llega además `sin_saldos`, la bienvenida del Resumen (`bienvenidaDe`, spec
 *   2026-11-04-mi-espacio-sin-saldos, 5): la clave solo va en este caso;
 * - si no, `marca` dice si hay algo en `vence_pronto` (cada cosa `{ fecha, dia, mes, titulo, texto, accion }`, con su línea en
 *   `texto`: «Vence el viernes 30/10, en 4 días.», y la del franco, «Cargalo hasta el jueves 31/12, en 16 días. Se usa hasta
 *   el 31/01/2027.»; un franco sin ningún día libre en su ventana o unas horas a favor sin ninguno en su mes, con `accion`
 *   null y además `sin_dias_libres`), `faltantes` son los textos de `faltantesDe` y, al final, los de
 *   `avisosDeSalidas` (las salidas de la planilla de contrato que dejaron de cerrar), `para_revisar` lo que en Configuración
 *   quedó distinto (`paraRevisarDe`, con los vínculos; [] en los dos casos de arriba o sin vínculos: no es un faltante ni
 *   prende la marca), `titular` es la frase de la banda (`{ encabezado, antes, cifra, despues, bajada: [{ texto, vence }] }`,
 *   con `anio` en la oración de lo cargado; null sin tanques), `extraordinaria` la línea corta de la médica extraordinaria,
 *   `tipos`, las opciones de «Cargar licencia» con lo que queda de cada una (las comunes y, al final, las extraordinarias,
 *   con `extraordinaria: true`), y `otras_licencias_texto`, el texto del enlace que las suma («Otras licencias: médica
 *   extraordinaria y maternidad»; spec 2026-12-18-mi-espacio-licencia-maternidad, 8.3; '' sin modalidad o sin arranque).
 * - Los días restituidos (spec 2026-10-31-mi-espacio-dias-restituidos, 5, 7 y 9), de los grupos de `calculo.restituciones`
 *   (los de `restitucionesDe`; un cálculo de antes, sin ellos, se ve igual que antes): `restituciones` son los avisos de los
 *   grupos por restituir, `[{ clave, texto, accion: { texto, tipo: 'restituidos' | 'restitucion', grupo, restitucion: {
 *   licencia_id, anio, tanda } } }]`, que la página pone entre la banda y «El resto»; `para_revisar` suma, después de lo de
 *   Configuración, el «Revisá tus días restituidos…» de cada grupo ya pedido o cargado que cambió (uno pedido, con lo que
 *   hace falta para su nota y para borrarlo: `paraRevisarDeRestituciones`); la bajada suma sus
 *   oraciones al final; `vence_pronto`, los de los últimos 30 días antes del plazo (con la misma `accion`: prenden la marca); y
 *   `tipos`, después de las vacaciones, una opción por grupo por restituir del caso A (`opcionesDeRestituidos`). Sin modalidad
 *   o sin arranque, nada de esto. Ningún grupo es un faltante: nada frena una carga.
 * `ve_companeros` es `esAdmin` (los compañeros son administración: spec, sección 7) y `audita`, `esAuditor`.
 */
export const resumenDe = (entrada) => {
  const { persona, estado, calculo, hoy, feriados, hoyYManana, vinculos } = esObjeto(entrada) ? entrada : {};
  const quien = esObjeto(persona) ? persona : {};
  const datos = esObjeto(estado) ? estado : {};
  const modalidad = MODALIDADES.includes(datos.modalidad) ? datos.modalidad : null;
  const deHoy = esFechaIso(hoy) ? hoy : null;

  const resumen = {
    modalidad: modalidad === null ? null : { clave: modalidad, texto: textoDeLaModalidad(quien.vinculo, modalidad) },
    anio: deHoy === null ? null : anioDe(deHoy),
    al_texto: deHoy === null ? '' : `Al ${diaDeLaSemana(deHoy)} ${formatoCorto(deHoy)}`,
    mensaje: null,
    abrir_saldos: false,
    persona: {
      nombre: textoDe(quien.nombre_completo), ve_companeros: esAdmin(quien.rol), audita: esAuditor(quien.rol),
      es_superadmin: quien.rol === 'superadmin'
    },
    marca: false,
    vence_pronto: [],
    faltantes: [],
    para_revisar: [],
    tanques: null,
    titular: null,
    restituciones: [],
    pastillas: null,
    extraordinaria: null,
    tipos: [],
    otras_licencias_texto: '',
    hoy_y_manana: esObjeto(hoyYManana) ? { ...hoyYManana } : { ausentes_hoy: [], ausentes_manana: [], proximo_feriado: null }
  };
  if (modalidad === null) return { ...resumen, mensaje: MENSAJES_MI_ESPACIO.sinModalidad };
  if (!esFechaIso(datos.arranque)) {
    const sinArranque = { ...resumen, mensaje: MENSAJES_MI_ESPACIO.sinArranque, abrir_saldos: true };
    return deHoy === null ? sinArranque : { ...sinArranque, sin_saldos: bienvenidaDe(deHoy, quien, resumen.modalidad) };
  }
  if (deHoy === null) return resumen;

  const panel = {
    modalidad, hoy: deHoy, anio: anioDe(deHoy), mes: deHoy.slice(0, 7), datos,
    cuenta: esObjeto(calculo) ? calculo : {}, feriados
  };
  const grupos = gruposDeRestitucion(panel.cuenta);
  const vencePronto = venceProntoDe(panel, grupos);
  const tanques = { vacaciones: tanqueDeVacaciones(panel), otros: otrosTanques(panel) };
  const tipos = tiposDe(panel, tanques, grupos);
  return {
    ...resumen,
    marca: vencePronto.length > 0,
    vence_pronto: vencePronto,
    faltantes: [...listaDe(panel.cuenta.faltantes), ...listaDe(panel.cuenta.avisosDeSalidas)]
      .filter((faltante) => esObjeto(faltante) && typeof faltante.texto === 'string').map((faltante) => faltante.texto),
    para_revisar: [...paraRevisarDe(datos, vinculos), ...paraRevisarDeRestituciones(grupos, { datos, hoy: deHoy })],
    tanques,
    titular: titularDe(panel, resumen.modalidad, tanques.vacaciones, grupos),
    restituciones: avisosDeRestitucion(grupos, deHoy),
    pastillas: pastillasDe(panel),
    extraordinaria: textoDeLaExtraordinaria(panel),
    tipos,
    otras_licencias_texto: textoDeLasOtrasLicencias(tipos)
  };
};

/**
 * Lo que dice el segundo paso de «Pedir la restitución» (spec 2026-10-31-mi-espacio-dias-restituidos, 9), con el grupo ya
 * pedido (el de `calculo.restituciones`, con el cálculo de después del pedido): «Los 2 días volvieron a tu licencia 2025: te
 * quedan 23 días de vacaciones.» (de un día, «El día volvió …»), con el número de la frase del Resumen (`diasDisponibles`: «te
 * queda 1 día de vacaciones» y, con 0, «no te quedan días de vacaciones»). Lo que no es un grupo con sus días (desde 1) y su
 * año enteros, o sin un hoy que sirva, ''. Nunca tira.
 */
export const textoDeLaRestitucionHecha = (grupo, calculo, hoy) => {
  if (!esObjeto(grupo) || !Number.isInteger(grupo.dias) || grupo.dias < 1 || !Number.isInteger(grupo.anio)
    || !esFechaIso(hoy)) return '';
  const volvieron = grupo.dias === 1 ? 'El día volvió' : `Los ${numeroTexto(grupo.dias)} días volvieron`;
  const quedan = fraseDeLosDias(diasDisponibles(esObjeto(calculo) ? calculo : {}, anioDe(hoy)))
    .filter((parte) => parte !== '').join(' ');
  return `${volvieron} a tu licencia ${grupo.anio}: ${minuscula(quedan)}.`;
};

/**
 * La carga de la que salen los días de un pedido de restitución, para el segundo paso de «Pedir la restitución» (spec
 * 2026-10-31-mi-espacio-dias-restituidos, 9): `{ tipo_nombre, fechas_texto }`, con el nombre de su tipo y sus fechas como en
 * la lista («Vacaciones» y «11/12/2026 al 08/01/2027»). La carga es la del pedido guardado (`pedido.licencia`, la de
 * `estado.restituciones`, también si está dada de baja). Sin una carga con un tipo de `NOMBRES_TIPO` y sus fechas, los dos
 * vacíos. Nunca tira.
 */
export const vacacionesDeLaRestitucion = (pedido) => {
  const { tipo, desde, hasta } = esObjeto(pedido) && esObjeto(pedido.licencia) ? pedido.licencia : {};
  if (typeof tipo !== 'string' || !Object.hasOwn(NOMBRES_TIPO, tipo) || !esFechaIso(desde) || !esFechaIso(hasta)
    || hasta < desde) return { tipo_nombre: '', fechas_texto: '' };
  return { tipo_nombre: NOMBRES_TIPO[tipo], fechas_texto: textoDeLasFechas(desde, hasta) };
};

// La lista de licencias (spec, sección 8). Los filtros, con los nombres de NOMBRES_TIPO (los días restituidos, «Días
// restituidos») y algunos en plural
const NOMBRES_DE_LOS_FILTROS = Object.freeze({
  ...NOMBRES_TIPO, franquicia: 'Franquicias', franco: 'Francos', uso_autorizado: 'Usos autorizados',
  familiar: 'Grupo familiar'
});
// Su orden: el de TIPOS_LICENCIA, con los días restituidos justo después de las vacaciones, como en TIPOS_POR_MODALIDAD (en
// TIPOS_LICENCIA van al final, como en el enum de la base)
const ORDEN_DE_LOS_FILTROS = Object.freeze(TIPOS_LICENCIA.filter((tipo) => tipo !== 'restituidos')
  .flatMap((tipo) => (tipo === 'vacaciones' ? [tipo, 'restituidos'] : [tipo])));
const TEXTO_FUERA_DE_LA_MODALIDAD = 'No corresponde a tu modalidad actual: no cuenta.';
const TEXTO_ANTES_DEL_SALDO = 'Antes del saldo inicial: no descuenta';

// Los años del selector: de dos antes del arranque (o de hoy, sin arranque) al siguiente al de hoy
const aniosDelSelector = (arranque, hoy) => {
  if (hoy === null) return [];
  const anios = [];
  for (let anio = anioDe(esFechaIso(arranque) ? arranque : hoy) - 2; anio <= anioDe(hoy) + 1; anio++) anios.push(anio);
  return anios;
};

// '03/11 al 09/11/2026', '28/12/2026 al 05/01/2027' o, de un día, 'Vie 23/10/2026'
const textoDeLasFechas = (desde, hasta) => {
  if (desde === hasta) return diaCorto(desde);
  return `${desde.slice(0, 4) === hasta.slice(0, 4) ? diaYMes(desde) : formatoCorto(desde)} al ${formatoCorto(hasta)}`;
};

// '5 días hábiles de 7 corridos' (la forma del cálculo de «Cargar licencia», `textoDeLosDiasHabiles`: spec
// 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.9), '2 días hábiles', '1 día' (un franco o un uso autorizado de planta, que
// es un franco), '2 horas' o '7 horas, el día entero'. Los días son los de la carga, con sus días restituibles (`diasDeLaCarga`:
// unas vacaciones siguen diciendo los días que se pidieron; spec 2026-10-31-mi-espacio-dias-restituidos, 4). Un solo día que
// no es hábil (un feriado cargado después, que no se restituye), como antes: '1 día corrido, 0 hábiles'. La licencia por
// maternidad, en días corridos, los de la fila: '180 días corridos' (spec 2026-12-18-mi-espacio-licencia-maternidad, 5.6)
const textoDeLaCantidad = (fila, horas, { datos, modalidad, fuera, feriados }) => {
  const { tipo, desde, hasta } = fila;
  const enHoras = tipo === 'franquicia' || tipo === 'horas_a_favor'
    || (tipo === 'uso_autorizado' && (modalidad !== 'planta' || fuera));
  if (enHoras) {
    if (horas === null) return '';
    return horas === JORNADA ? `${numeroTexto(horas)} horas, el día entero` : conUnidad(horas, 'hora', 'horas');
  }
  if (tipo === 'franco' || tipo === 'uso_autorizado') return '1 día';
  if (tipo === 'maternidad') return textoDeLosDiasCorridos(diasEntre(desde, hasta) + 1);
  const habiles = diasDeLaCarga(fila, datos, feriados).length;
  const corridos = diasEntre(desde, hasta) + 1;
  if (corridos === 1 && habiles !== 1) return `1 día corrido, ${conUnidad(habiles, 'hábil', 'hábiles')}`;
  return textoDeLosDiasHabiles(habiles, corridos);
};

// De qué licencia salen unas vacaciones: 'De la licencia 2024.' o 'De las licencias 2024 (3 días) y 2025 (2 días).'; sin
// días que salgan de alguna, ''
const textoDeLasLicencias = (reparto, id) => {
  const porFila = esObjeto(reparto) && reparto.porFila instanceof Map ? reparto.porFila : new Map();
  const partes = listaDe(porFila.get(idDe(id))).filter((parte) => esObjeto(parte) && Number.isInteger(parte.anio));
  if (partes.length === 0) return '';
  if (partes.length === 1) return `De la licencia ${partes[0].anio}.`;
  return `De las licencias ${enLista(partes.map(({ anio, dias }) =>
    `${anio} (${conUnidad(cantidadDe(dias), 'día', 'días')})`))}.`;
};

// De dónde salen las horas de una carga de horas a favor con horas acumuladas (spec 2026-11-03-mi-espacio-horas-acumuladas,
// 10): «6,5 de noviembre y 0,5 acumuladas.» (con el mes de su fecha, el de uso; «1 acumulada.») o, sin horas del mes, «Todas
// acumuladas.», con su punto, como los demás textos de `de_licencias_texto` (la página los pone uno detrás del otro). Sin
// parte acumulada, '' (como antes)
const textoDeLasAcumuladasDeLaCarga = (fila) => {
  const acumuladas = horasAcumuladasDe(fila);
  if (acumuladas <= 0) return '';
  const delMes = horasDelMesDe(fila);
  if (delMes <= 0) return 'Todas acumuladas.';
  return `${numeroTexto(delMes)} de ${nombreDelMes(fila.desde.slice(0, 7))} y ${conUnidad(acumuladas, 'acumulada', 'acumuladas')}.`;
};

// De qué mes son las horas de un franco, en su fila y en el segundo paso (`mesHorasDe`: el mismo mes que dice la nota y descuenta
// la cuenta; spec 2026-12-14-mi-espacio-franco-plazo, 8): «Por las horas extras de octubre de 2026.», con su punto, como los
// demás textos de `de_licencias_texto`. Sin un mes, ''
const textoDeLasHorasDelFranco = (fila) => {
  const mes = mesHorasDe(fila);
  return mes === null ? '' : `Por las horas extras de ${mesEnFrase(mes)}.`;
};

// Lo que se avisa al confirmar el borrado de un franco cuyo mes de carga ya terminó: el franco nuevo sería de otro mes, así que
// borrarlo no deja volver a cargarlo (spec 2026-12-14-mi-espacio-franco-plazo, 8). Mientras se puede cargar, o sin hoy, ''
const textoDeBorrarUnFranco = (fila, hoy) => {
  const mes = mesHorasDe(fila);
  const ventana = mes === null ? null : ventanaDelFranco(mes);
  if (ventana === null || hoy === null || hoy <= ventana.cargar_hasta) return '';
  return `Si lo borrás, no se puede volver a cargar: el plazo para cargarlo fue hasta el ${formatoCorto(ventana.cargar_hasta)}. `
    + 'Para cambiar el día, corregilo.';
};

// Los días restituidos en la lista (spec 2026-10-31-mi-espacio-dias-restituidos, 9)

/**
 * La línea de un grupo debajo de la fila de su carga: `{ texto, aviso, accion, restitucion_id, puede_borrar, anio }`, con el
 * texto de las reglas según su situación (`textoDeLaFilaDeRestitucion`; uno cargado, con las fechas de su carga de días
 * restituidos) y `anio`, su licencia de origen. Por restituir: `aviso` (en ámbar, con ▲) y el botón de su aviso
 * (`accionDeRestitucion`). Pedida: su `restitucion_id` (para la nota en Word y para borrar el pedido) y `puede_borrar`, hasta
 * el plazo inclusive. Cargada y perdida: solo el texto, en gris.
 */
const lineaDeRestitucion = (grupo, { datos, hoy }) => {
  const esperando = grupo.situacion === 'por_restituir';
  const pedida = grupo.situacion === 'pedida' && Number.isInteger(grupo.restitucion_id);
  const cargada = grupo.situacion === 'cargada'
    ? listaDe(datos.licencias).find((otra) => esObjeto(otra) && idDe(otra.id) === grupo.carga_id) : undefined;
  return {
    texto: textoDeLaFilaDeRestitucion(grupo, cargada),
    aviso: esperando,
    accion: esperando ? accionDeRestitucion(grupo) : null,
    restitucion_id: pedida ? grupo.restitucion_id : null,
    puede_borrar: pedida && hoy !== null && hoy <= grupo.plazo,
    anio: grupo.anio
  };
};

// De qué licencia son unos días restituidos, en lugar del reparto (no salen de ninguna): «Restituidos de la licencia 2024
// por los asuetos del 24/12 y el 31/12/2026.» o, de un día, «Restituido de la licencia 2024 por el asueto del 24/12/2026.»
const textoDeLosRestituidos = (grupo) => {
  const fechas = listaDe(grupo.fechas).filter(esFechaIso);
  const asuetos = fechas.length === 0 ? ''
    : ` por ${fechas.length === 1 ? 'el asueto' : 'los asuetos'} del ${fechasDeLosAsuetos(fechas, { conMes: true })}`;
  return `${grupo.dias === 1 ? 'Restituido' : 'Restituidos'} de la licencia ${grupo.anio}${asuetos}.`;
};

/**
 * Una fila de la lista. Lo de Configuración sale del vínculo de la fila (Task 10: `{ configuracion: { texto, insignia } |
 * null, puede_borrar, solo_hasta, fechas_fijas, en_configuracion }`); sin vínculo, null, true, false, false y null.
 * `en_configuracion` (`{ licencia_id, autorizado_id }`, solo de una creada) es lo que necesita el formulario para corregirla:
 * la persona a cargo que ya tiene y el id de su licencia de Configuración (la lista es siempre la de su dueño). «Tus
 * compañeros ven…» va solo para administración (`esAdmin`: los únicos que tienen la casilla), con «Mostrar», en una ausencia
 * de día entero que todavía no terminó, con el nombre como lo ven los demás (`persona.nombre_corto`, el de `contextoDe`;
 * sin él, el nombre completo).
 * Los días restituidos (spec 2026-10-31-mi-espacio-dias-restituidos, 9): una fila de vacaciones o de días restituidos suma
 * `restituciones`, la línea de cada grupo de esa carga (`lineaDeRestitucion`, en el orden de los grupos; sin ninguno, []).
 * Una de días restituidos, con su grupo cargado, dice de qué licencia son en `de_licencias_texto` (`textoDeLosRestituidos`) y
 * suma `restituidos`, `{ grupo, ayuda_desde, ayuda_hasta, dias }` (`grupo`, la clave de su grupo), lo que necesita el
 * formulario para corregirla (sin su grupo, null). Las demás filas no llevan esas claves.
 * El franco (spec 2026-12-14-mi-espacio-franco-plazo, 8): una fila de franco de la modalidad dice de qué mes son sus horas en
 * `de_licencias_texto` (`textoDeLasHorasDelFranco`) y suma `borrar_aviso`, lo que la página agrega a la confirmación del
 * borrado cuando su mes de carga ya terminó (`textoDeBorrarUnFranco`; si no, ''); fuera de la modalidad, '' en las dos.
 * Las horas a favor (spec 2026-11-03-mi-espacio-horas-acumuladas, 10): una carga de horas a favor suma `horas_acumuladas`, su
 * parte acumulada (0 sin ella: `horasAcumuladasDe`), para que el formulario la corrija con los dos campos, y, con una parte
 * acumulada, dice de dónde salen sus horas en `de_licencias_texto` (`textoDeLasAcumuladasDeLaCarga`). Solo esa clave de más.
 * La licencia por maternidad (spec 2026-12-18-mi-espacio-licencia-maternidad, 7.4): su fila suma `fecha_parto`, la fecha
 * probable de parto 'AAAA-MM-DD' (lo que no es una fecha, null), para que el formulario la corrija; `de_licencias_texto` va
 * vacío (la fecha probable no se escribe en la fila). La lista es siempre la de su dueña: ninguna otra lectura la trae.
 */
const filaDeLicencia = (fila, contexto) => {
  const { datos, cuenta, hoy, persona, vinculos, feriados, grupos } = contexto;
  const { tipo, desde, hasta } = fila;
  const { modalidad, arranque } = datos;
  const fuera = fueraDeLaModalidad(fila, modalidad);
  const antes = esFechaIso(arranque) && tieneSaldoInicial(tipo, modalidad) && desde < arranque
    && diasQueDescuentan(fila, datos, feriados).length === 0;
  const horas = typeof fila.horas === 'number' || typeof fila.horas === 'string' ? cantidadDe(fila.horas) : null;
  const mostrar = ![0, '0', false].includes(fila.mostrar);
  const id = idDe(fila.id);
  const vinculo = vinculos.get(id);
  const conVinculo = esObjeto(vinculo);
  const configuracion = conVinculo && esObjeto(vinculo.configuracion) ? vinculo.configuracion : null;
  const cargado = tipo === 'restituidos'
    ? grupos.find((grupo) => grupo.situacion === 'cargada' && grupo.carga_id === id) : undefined;
  let deLicencias = '';
  if (tipo === 'vacaciones') deLicencias = textoDeLasLicencias(cuenta.reparto, fila.id);
  else if (cargado !== undefined) deLicencias = textoDeLosRestituidos(cargado);
  else if (tipo === 'horas_a_favor') deLicencias = textoDeLasAcumuladasDeLaCarga(fila);
  else if (tipo === 'franco' && !fuera) deLicencias = textoDeLasHorasDelFranco(fila);
  return {
    id: fila.id ?? null,
    tipo,
    tipo_nombre: NOMBRES_TIPO[tipo],
    desde,
    hasta,
    horas,
    fechas_texto: textoDeLasFechas(desde, hasta),
    cantidad_texto: textoDeLaCantidad(fila, horas, { datos, modalidad, fuera, feriados }),
    proxima: hoy !== null && desde > hoy,
    de_licencias_texto: deLicencias,
    antes_del_arranque: antes,
    fuera_de_la_modalidad: fuera,
    no_cuenta_texto: fuera ? TEXTO_FUERA_DE_LA_MODALIDAD : (antes ? TEXTO_ANTES_DEL_SALDO : ''),
    nota: typeof fila.nota === 'string' && fila.nota.trim() !== '' ? fila.nota : null,
    mostrar,
    mostrar_texto: esAdmin(persona.rol) && mostrar && esDiaEntero(fila) && hoy !== null && hasta >= hoy
      ? `Tus compañeros ven «${textoDe(persona.nombre_corto ?? persona.nombre_completo)} no está».` : '',
    configuracion: configuracion === null ? null : {
      texto: textoDe(configuracion.texto),
      insignia: typeof configuracion.insignia === 'string' ? configuracion.insignia : null
    },
    puede_borrar: !conVinculo || vinculo.puede_borrar !== false,
    solo_hasta: conVinculo && vinculo.solo_hasta === true,
    fechas_fijas: conVinculo && vinculo.fechas_fijas === true,
    en_configuracion: conVinculo && esObjeto(vinculo.en_configuracion) ? {
      licencia_id: vinculo.en_configuracion.licencia_id ?? null, autorizado_id: vinculo.en_configuracion.autorizado_id ?? null
    } : null,
    ...(TIPOS_CON_RESTITUIBLES.includes(tipo) ? {
      restituciones: grupos.filter((grupo) => grupo.licencia_id === id).map((grupo) => lineaDeRestitucion(grupo, contexto))
    } : {}),
    ...(tipo === 'horas_a_favor' ? { horas_acumuladas: horasAcumuladasDe(fila) } : {}),
    ...(tipo === 'franco' ? { borrar_aviso: fuera ? '' : textoDeBorrarUnFranco(fila, hoy) } : {}),
    ...(tipo === 'maternidad' ? { fecha_parto: esFechaIso(fila.fecha_parto) ? fila.fecha_parto : null } : {}),
    ...(tipo === 'restituidos' ? {
      restituidos: cargado === undefined ? null : {
        grupo: cargado.clave, ayuda_desde: textoDeLaAyudaDeRestituidos(cargado, feriados),
        ayuda_hasta: textoDelHastaDeRestituidos(cargado.dias), dias: cargado.dias
      }
    } : {})
  };
};

// Lo que ya se había usado en el año del arranque, en el orden del modal; el primero en días lleva la unidad: «6 días de
// estudios, 3 de atención médica»
const USADOS_EN_DIAS = Object.freeze([
  ['estudios', 'de estudios'], ['medica', 'de atención médica'], ['familiar', 'de atención del grupo familiar']
]);

/**
 * El saldo inicial al final de la lista del año del arranque (en los demás años, null): `{ fecha, titulo, cargado_texto,
 * texto }`. El texto dice lo que quedaba de cada licencia ordinaria, lo que ya se había usado en el año (en planta, las
 * franquicias) y, en contrato, las horas acumuladas («Tenías 1,5 horas acumuladas.»); lo que es 0 no se nombra.
 */
const saldoInicialDe = ({ arranque, modalidad, saldos }, anio) => {
  if (!esFechaIso(arranque) || anioDe(arranque) !== anio) return null;
  const filas = listaDe(saldos).filter(esObjeto);
  const cantidad = (concepto) => cantidadDe(filas.find((fila) =>
    fila.concepto === concepto && cantidadDe(fila.anio) === anio)?.cantidad);

  const vacaciones = filas.filter((fila) => fila.concepto === 'vacaciones' && cantidadDe(fila.cantidad) > 0)
    .map((fila) => ({ anio: cantidadDe(fila.anio), dias: cantidadDe(fila.cantidad) }))
    .sort((a, b) => a.anio - b.anio);
  const partes = vacaciones.map(({ anio: delAnio, dias }, i) =>
    (i === 0 ? `${conUnidad(dias, 'día', 'días')} de la licencia ${delAnio}` : `${numeroTexto(dias)} de la ${delAnio}`));
  const quedaba = vacaciones.length === 1 && vacaciones[0].dias === 1 ? 'quedaba' : 'quedaban';
  let texto = 'Antes de empezar con Mi espacio: de vacaciones, '
    + (partes.length === 0 ? 'no te quedaba ningún día.' : `${quedaba} ${enLista(partes)}.`);

  const usados = [];
  const franquicias = modalidad === 'planta' ? cantidad('franquicias') : 0;
  if (franquicias > 0) usados.push(`${conUnidad(franquicias, 'hora', 'horas')} de franquicia`);
  let enDias = 0;
  for (const [concepto, deQue] of USADOS_EN_DIAS) {
    const dias = cantidad(concepto);
    if (dias <= 0) continue;
    usados.push(`${enDias++ === 0 ? conUnidad(dias, 'día', 'días') : numeroTexto(dias)} ${deQue}`);
  }
  if (usados.length > 0) texto += ` En ${anio} ya habías usado ${enLista(usados)}.`;
  const horas = modalidad === 'contrato' ? cantidad('horas_no_utilizadas') : 0;
  if (horas > 0) texto += ` Tenías ${conUnidad(horas, 'hora acumulada', 'horas acumuladas')}.`;

  return { fecha: arranque, titulo: `Saldo inicial ${anio}`, cargado_texto: `Cargado el ${formatoCorto(arranque)}`, texto };
};

// Una licencia que la lista puede mostrar: de un tipo conocido y con sus fechas en orden
const esFilaDeLaLista = (fila) => esObjeto(fila) && TIPOS_LICENCIA.includes(fila.tipo) && esFechaIso(fila.desde)
  && esFechaIso(fila.hasta) && fila.desde <= fila.hasta;

// Lo que quedó distinto en Configuración, para revisar (spec 2026-10-28-mi-espacio-licencia-anulada, 2.2, 3.1, 3.2 y 3.5)

// Las fechas de una licencia a mitad de frase, después de «del»: las de su fila en la lista («04/01 al 15/01/2027») o, de un
// día (ruling de la revisión final: a mitad de frase, «Lun 16/11/2026» se lee mal), con el día de la semana en minúscula
// («lunes 16/11/2026»)
const fechasDeUnaFrase = (desde, hasta) =>
  (desde === hasta ? `${diaDeLaSemana(desde)} ${formatoCorto(desde)}` : textoDeLasFechas(desde, hasta));

// El texto de una, con las fechas de su fila en la lista (`fechasDeUnaFrase`) y, en una fecha cambiada o una unida sin
// cubrir, las de la `revision` (sin decir quién la cambió: pudo ser la misma persona), con «el» si son de un día («el 18/11»,
// `fechasEnLaFrase`: «del 18/11 al 18/11» se lee mal). Un motivo desconocido, null
const textoParaRevisar = (fila, { motivo, desde, hasta }) => {
  const fechas = fechasDeUnaFrase(fila.desde, fila.hasta);
  if (motivo === 'fechas') {
    return `Revisá tu licencia del ${fechas}: en Configuración quedó ${fechasEnLaFrase(desde, hasta)}.`;
  }
  if (motivo === 'anulada') return `Revisá tu licencia del ${fechas}: se anuló en Configuración y acá sigue contando.`;
  if (motivo === 'sin_cubrir') {
    return `Revisá tu licencia del ${fechas}: ya no está cubierta en Configuración ${fechasEnLaFrase(desde, hasta)}.`;
  }
  return null;
};

/**
 * Lo que el Resumen avisa para revisar, con el aviso ámbar de los faltantes, sin ser uno (nunca frena una carga ni una
 * corrección): `[{ licencia_id, anio, texto, enlace }]`, una por licencia del estado (las activas) que la lista puede mostrar
 * y cuya `revision` en `vinculos` (el Map de `vinculosDeLaLista`, del id de cada fila) no es null, por `desde` y después por
 * id. `anio` es el año de su `desde`, el de la lista de Licencias a la que lleva `enlace` («Ver en Licencias de 2027»).
 * Con vínculos que no son un Map, [].
 */
export const paraRevisarDe = (estado, vinculos) => {
  if (!(vinculos instanceof Map)) return [];
  const datos = esObjeto(estado) ? estado : {};
  return listaDe(datos.licencias)
    .filter((fila) => esFilaDeLaLista(fila) && Number.isInteger(idDe(fila.id)))
    .map((fila) => {
      const vinculo = vinculos.get(idDe(fila.id));
      const revision = esObjeto(vinculo) && esObjeto(vinculo.revision) ? vinculo.revision : null;
      return { fila, texto: revision === null ? null : textoParaRevisar(fila, revision) };
    })
    .filter(({ texto }) => texto !== null)
    .sort((a, b) => compararTexto(a.fila.desde, b.fila.desde) || idDe(a.fila.id) - idDe(b.fila.id))
    .map(({ fila, texto }) => {
      const anio = anioDe(fila.desde);
      return { licencia_id: idDe(fila.id), anio, texto, enlace: `Ver en Licencias de ${anio}` };
    });
};

// Lo que necesita filaDeLicencia, igual para la lista y para una sola licencia (`hoy`, ya validado: una fecha o null; `grupos`,
// los de los días restituidos que se pueden mostrar)
const contextoDeLasFilas = (datos, calculo, { hoy, persona, vinculos, feriados }) => {
  const cuenta = esObjeto(calculo) ? calculo : {};
  return {
    datos, cuenta, hoy, persona: esObjeto(persona) ? persona : {}, vinculos: vinculos instanceof Map ? vinculos : new Map(),
    feriados, grupos: gruposDeRestitucion(cuenta)
  };
};

// Si una licencia toca un año (una que cruza el 31/12 toca los dos)
const tocaElAnio = (fila, anio) => fila.desde <= `${anio}-12-31` && fila.hasta >= `${anio}-01-01`;

/**
 * Las licencias de otros años que la lista del año que se muestra no tiene (spec 2026-10-28-mi-espacio-licencia-anulada, 2.3
 * y 3.4): `[{ anio, cantidad, texto }]`, por año («También tenés 1 licencia cargada en 2027.», «… 2 licencias cargadas …»).
 * Cuenta las que la lista puede mostrar (también un uso autorizado y lo de la otra modalidad: lo que mostraría la lista de
 * ese año) que no tocan el año que se muestra y que todavía no terminaron (`hasta` hoy o después: lo terminado es historia),
 * cada una en el año de su `desde`, si ese año está en el selector (`anios`). Una que cruza el año ya está en la lista que se
 * ve. Las opciones son `{ anio, anios, hoy }`; sin un año que se muestre o sin un hoy que sirva, [].
 */
export const otrosAniosDe = (licencias, opciones) => {
  const { anio, anios, hoy } = esObjeto(opciones) ? opciones : {};
  const elAnio = anioPedido(anio);
  if (elAnio === null || !esFechaIso(hoy)) return [];
  const delSelector = listaDe(anios);
  const porAnio = new Map();
  for (const fila of listaDe(licencias)) {
    if (!esFilaDeLaLista(fila) || tocaElAnio(fila, elAnio) || fila.hasta < hoy) continue;
    const deSuDesde = anioDe(fila.desde);
    if (delSelector.includes(deSuDesde)) porAnio.set(deSuDesde, (porAnio.get(deSuDesde) ?? 0) + 1);
  }
  return [...porAnio.entries()].sort(([a], [b]) => a - b).map(([otro, cantidad]) => ({
    anio: otro, cantidad,
    texto: cantidad === 1
      ? `También tenés ${cantidad} licencia cargada en ${otro}.` : `También tenés ${cantidad} licencias cargadas en ${otro}.`
  }));
};

/**
 * La pestaña Licencias de un año (`GET /api/mi-espacio/licencias?anio=`): `{ anio, anios, filtros, licencias,
 * saldo_inicial, otros_anios }`. Las opciones son `{ anio, hoy, persona, vinculos, feriados }` (`anio`, un entero o un texto
 * de cuatro cifras; si no sirve, el de hoy; `feriados`, el Set del cálculo, para contar los días hábiles de cada fila).
 * - `anios`: los del selector, de dos antes del arranque al siguiente al de hoy.
 * - `filtros`: «Todas» y cada tipo con filas en el año, con su cantidad, en plural donde hace falta (Franquicias, Francos,
 *   Usos autorizados, Grupo familiar), en el orden de `ORDEN_DE_LOS_FILTROS` (los días restituidos, después de las vacaciones).
 * - `licencias`: las que tocan el año (una que cruza el 31/12 va en los dos), de la más nueva a la más vieja. Lo anterior al
 *   arranque en un tipo con saldo inicial va con `antes_del_arranque` y lo que no corresponde a la modalidad, con
 *   `fuera_de_la_modalidad` (Review Focus 1): las dos se ven en gris, con su motivo en `no_cuenta_texto`. Una de vacaciones o
 *   de días restituidos suma `restituciones`, la línea de cada grupo de días por restituir de esa carga, y una de días
 *   restituidos, de qué licencia son y `restituidos` (spec 2026-10-31-mi-espacio-dias-restituidos, 9: ver `filaDeLicencia`).
 * - `otros_anios`: las de otros años del selector que todavía no terminaron (`otrosAniosDe`), para ir a esos años.
 * - `sin_saldos`: `{ texto }`, solo con modalidad y sin arranque (spec 2026-11-04-mi-espacio-sin-saldos, 5): la página muestra ese
 *   aviso en lugar de la lista.
 */
export const filasDeLicencias = (estado, calculo, opciones) => {
  const datos = esObjeto(estado) ? estado : {};
  const { anio, hoy, persona, vinculos, feriados } = esObjeto(opciones) ? opciones : {};
  const deHoy = esFechaIso(hoy) ? hoy : null;
  const elAnio = anioPedido(anio) ?? (deHoy === null ? null : anioDe(deHoy));
  const anios = aniosDelSelector(datos.arranque, deHoy);
  if (elAnio === null) {
    return {
      anio: null, anios, filtros: [{ tipo: 'todas', nombre: 'Todas', cantidad: 0 }], licencias: [], saldo_inicial: null,
      otros_anios: []
    };
  }

  const delAnio = listaDe(datos.licencias)
    .filter((fila) => esFilaDeLaLista(fila) && tocaElAnio(fila, elAnio))
    .sort((a, b) => compararTexto(b.desde, a.desde) || compararTexto(b.hasta, a.hasta)
      || cantidadDe(idDe(b.id)) - cantidadDe(idDe(a.id)));

  const contexto = contextoDeLasFilas(datos, calculo, { hoy: deHoy, persona, vinculos, feriados });
  const filtros = ORDEN_DE_LOS_FILTROS
    .map((tipo) => ({
      tipo, nombre: NOMBRES_DE_LOS_FILTROS[tipo], cantidad: delAnio.filter((fila) => fila.tipo === tipo).length
    }))
    .filter((filtro) => filtro.cantidad > 0);
  const lista = {
    anio: elAnio,
    anios,
    filtros: [{ tipo: 'todas', nombre: 'Todas', cantidad: delAnio.length }, ...filtros],
    licencias: delAnio.map((fila) => filaDeLicencia(fila, contexto)),
    saldo_inicial: saldoInicialDe(datos, elAnio),
    otros_anios: otrosAniosDe(datos.licencias, { anio: elAnio, anios, hoy: deHoy })
  };
  return faltanLosSaldos(datos) ? { ...lista, sin_saldos: { texto: TEXTO_SIN_SALDOS_LICENCIAS } } : lista;
};

/**
 * La fila de la lista de una sola licencia, la de `id` (spec 2026-10-27-mi-espacio-licencia-word, sección 5: el segundo paso
 * de «Cargar licencia» la muestra con `GET …/licencias/:id/nota`, sin depender del año que muestra la lista). Es la misma de
 * `filasDeLicencias`, con el mismo contexto: las opciones son `{ id, hoy, persona, vinculos, feriados }`, sin el año (la fila
 * no depende de él). Con una persona sin modalidad, la fila sale igual (la lista no la muestra, pero la nota se arma). null si
 * el estado no tiene esa licencia, o si es una que la lista no mostraría (un tipo o unas fechas que no sirven).
 */
export const filaDeUnaLicencia = (estado, calculo, opciones) => {
  const datos = esObjeto(estado) ? estado : {};
  const { id, hoy, persona, vinculos, feriados } = esObjeto(opciones) ? opciones : {};
  const buscado = idDe(id);
  const fila = listaDe(datos.licencias).find((licencia) => esFilaDeLaLista(licencia) && idDe(licencia.id) === buscado);
  if (fila === undefined) return null;
  return filaDeLicencia(fila,
    contextoDeLasFilas(datos, calculo, { hoy: esFechaIso(hoy) ? hoy : null, persona, vinculos, feriados }));
};

/**
 * En qué lista de Licencias quedó una licencia, para el segundo paso de «Cargar licencia» (spec
 * 2026-10-28-mi-espacio-licencia-anulada, 2.3): «Está en la lista de 2027.» si el año de su `desde` no es el de hoy; si es
 * el mismo (o si algo no es una fecha), null.
 */
export const textoDeLaListaDe = (desde, hoy) => {
  if (!esFechaIso(desde) || !esFechaIso(hoy)) return null;
  const anio = anioDe(desde);
  return anio === anioDe(hoy) ? null : `Está en la lista de ${anio}.`;
};

// Las tablas de horas extras (spec, sección 8)

// La situación de un mes trabajado, `[estado, texto]`: el estado es para el color. En planta, «Se carga en noviembre» dice el
// mes en que se cargan (el de uso), «1 para cargar hasta el 31/10» el último día de carga, y un mes con francos usados y sin
// usar los dice los dos (spec 2026-12-14-mi-espacio-franco-plazo, 8)
const situacionDeLosFrancos = (fila, francos, mesDeHoy) => {
  if (fila.mes_trabajado >= mesDeHoy) return ['sumando', 'El mes sigue sumando'];
  if (francos === 0) return ['sin_franco', 'No llega a 7 horas: no genera franco'];
  const mesDeUso = textoDe(fila.mes_de_uso);
  if (mesDeUso > mesDeHoy) {
    return ['proximo', `Se carga en ${nombreDelMes(mesDeUso)}`];
  }
  const usos = listaDe(fila.usos).filter((uso) => esObjeto(uso) && esFechaIso(uso.fecha));
  const cuando = enLista(usos.map((uso) => `el ${diaYMes(uso.fecha)}`));
  const usados = usos.length === 0 ? null : `${usos.length} ${usos.length === 1 ? 'usado' : 'usados'} ${cuando}`;
  if (mesDeUso === mesDeHoy) {
    const quedan = cantidadDe(fila.disponibles);
    if (quedan === 0) return ['usados', 'Todos usados'];
    const paraCargar = `${numeroTexto(quedan)} para cargar hasta el ${diaYMes(fila.cargar_hasta)}`;
    return ['en_uso', usados === null ? paraCargar : `${usados} · ${paraCargar}`];
  }
  const sinUsar = cantidadDe(fila.no_utilizados);
  if (sinUsar === 0) return ['usados', 'Todos usados'];
  const noUtilizados = sinUsar === 1 ? 'no utilizado previamente' : 'no utilizados previamente';
  return ['no_utilizado', usados === null ? mayuscula(noUtilizados) : `${usados} · ${numeroTexto(sinUsar)} ${noUtilizados}`];
};

// Los dos meses en que va el día de un franco, cada uno con su año: «Diciembre 2026 y enero 2027»
const mesesDeUsoDelFranco = (mesDeUso) => {
  const siguiente = mesMas(mesDeUso, 1);
  return siguiente === null ? mesTitulo(mesDeUso) : `${mesTitulo(mesDeUso)} y ${minuscula(mesTitulo(siguiente))}`;
};

// En contrato, un mes trabajado que ya terminó sin horas ni usos (sus salidas no llegan a media hora o pasaron todas al mes
// anterior: spec 2026-10-30-mi-espacio-horas-mes-anterior, sección 5) no tiene horas a favor, ni usadas ni sin usar
const situacionDeLasHoras = (fila, mesDeHoy) => {
  if (fila.mes_trabajado >= mesDeHoy) return ['sumando', 'El mes sigue sumando'];
  if (cantidadDe(fila.horas) === 0 && cantidadDe(fila.usadas) === 0) return ['sin_horas', 'Sin horas a favor'];
  if (textoDe(fila.mes_de_uso) >= mesDeHoy) {
    const quedan = cantidadDe(fila.disponibles);
    if (quedan === 0) return ['usadas', 'Todas usadas'];
    return ['en_uso', `${numeroTexto(quedan)} h para usar hasta el ${diaYMes(fila.ultimo_dia_habil)}`];
  }
  const sinUsar = cantidadDe(fila.no_utilizadas);
  if (sinUsar === 0) return ['usadas', 'Todas usadas'];
  if (fila.antes_del_arranque === true) return ['antes_del_arranque', 'Antes del saldo inicial: está en el saldo'];
  // Lo que quedó sin usar pasó a las horas acumuladas (spec 2026-11-03-mi-espacio-horas-acumuladas, 10)
  return ['no_utilizadas', `${numeroTexto(sinUsar)} h ${sinUsar === 1 ? 'pasó' : 'pasaron'} a acumuladas`];
};

// El uso autorizado de planta (spec, 3.5 y 3.6): se puede registrar si queda algún franco no utilizado previamente en el año
const usoAutorizadoDe = (anio, cuenta) => {
  const quedan = cantidadDe(noUtilizadasDel(cuenta, anio)?.quedan);
  if (quedan <= 0) return { puede: false, texto: textoSinNoUtilizadas('planta', anio, 0) };
  return {
    puede: true,
    texto: `Tenés ${conUnidad(quedan, 'franco no utilizado', 'francos no utilizados')} previamente en ${anio}. `
      + `Si te autorizan a ${quedan === 1 ? 'tomarlo' : 'tomarlos'}, registrá un uso autorizado.`
  };
};

// Lo que dice debajo de la tarjeta de las horas acumuladas, con su botón si quedan
const TEXTO_PARA_USAR_ACUMULADAS = 'Si te autorizan a tomarlas, sumalas en «Cargar licencia», con las horas a favor del mes o '
  + 'solas: se descuentan primero las más viejas.';

/**
 * «Horas acumuladas» de contrato (spec 2026-11-03-mi-espacio-horas-acumuladas, 10; la clave de la tabla sigue siendo
 * `no_utilizadas`): `{ titulo, total_texto, filas, nota, uso_autorizado: { puede, texto } }`, con lo que queda de cada mes,
 * del más nuevo al más viejo, y del saldo inicial, de cualquier año (`acumuladasDe`, la cuenta de hoy: no depende del año de
 * la tabla). Sin nada que quede, «0 horas» y `puede` false: nunca un número negativo.
 */
const acumuladasDeLaTabla = (cuenta) => {
  const acumuladas = acumuladasDel(cuenta);
  const filas = listaDe(acumuladas.meses).filter((mes) => esObjeto(mes) && cantidadDe(mes.quedan) > 0)
    .sort((a, b) => compararTexto(textoDe(b.mes_de_uso), textoDe(a.mes_de_uso)))
    .map((mes) => ({
      titulo: mesTitulo(mes.mes_de_uso), texto: conUnidad(cantidadDe(mes.quedan), 'hora', 'horas'),
      detalle: `de las extras de ${nombreDelMes(mes.mes_trabajado)}`
    }));
  const delSaldo = esObjeto(acumuladas.saldo) ? cantidadDe(acumuladas.saldo.quedan) : 0;
  if (delSaldo > 0) filas.push({ titulo: 'Del saldo inicial', texto: conUnidad(delSaldo, 'hora', 'horas'), detalle: '' });
  const quedan = quedanAcumuladas(cuenta);
  return {
    titulo: 'Horas acumuladas',
    total_texto: conUnidad(quedan, 'hora', 'horas'),
    filas,
    nota: 'No vencen: quedan hasta que las uses.',
    uso_autorizado: quedan > 0
      ? { puede: true, texto: TEXTO_PARA_USAR_ACUMULADAS } : { puede: false, texto: 'No tenés horas acumuladas.' }
  };
};

// Lo que comparten el día por día de contrato y la planilla (spec 2026-10-27-mi-espacio-horas, secciones 4, 5 y 8)

// Una salida que cuenta como cargada: con una fecha y una salida válidas (lo demás no es una salida)
const esSalida = (fila) => esObjeto(fila) && esFechaIso(fila.fecha) && horaSalidaValida(fila.salida);
// Las horas de un día: '1,5 h', '0' (no llega a media hora) o '' (sin horas que contar: sin salida, o un día que no es hábil
// sin la entrada)
const textoDeLasHorasDelDia = (horas) => {
  if (horas === null) return '';
  return horas === 0 ? '0' : `${numeroTexto(horas)} h`;
};
// La nota de una fila, o null si no tiene
const notaDe = (fila) => (typeof fila.nota === 'string' && fila.nota.trim() !== '' ? fila.nota : null);
// 'Sábado' o 'Domingo' (también si ese día además es feriado), o null
const nombreDelFinde = (fecha) => {
  const dia = diaDeLaSemana(fecha);
  if (dia === 'sábado') return 'Sábado';
  return dia === 'domingo' ? 'Domingo' : null;
};
// El aviso de cada salida que dejó de cerrar, por fecha: el `aviso` de los `avisosDeSalidas` del cálculo
const avisosPorFecha = (cuenta) => new Map(listaDe(cuenta.avisosDeSalidas)
  .filter((aviso) => esObjeto(aviso) && esFechaIso(aviso.fecha) && typeof aviso.aviso === 'string')
  .map((aviso) => [aviso.fecha, aviso.aviso]));

// El día por día de planta: las horas extras del año, de la más nueva a la más vieja, con desde y hasta para corregirlas, y
// lo que suma cada mes
const diasDeLasHorasExtras = (datos, delAnio) => {
  const diasPorMes = {};
  const totales = {};
  const horasExtras = listaDe(datos.horasExtras)
    .filter((fila) => esObjeto(fila) && esFechaIso(fila.fecha) && fila.fecha.startsWith(delAnio)
      && horasDe(fila.desde, fila.hasta) !== null)
    .sort((a, b) => compararTexto(b.fecha, a.fecha) || compararTexto(b.desde, a.desde)
      || cantidadDe(idDe(b.id)) - cantidadDe(idDe(a.id)));
  const horasDelMes = new Map();
  for (const fila of horasExtras) {
    const mes = fila.fecha.slice(0, 7);
    const horas = horasDe(fila.desde, fila.hasta);
    if (!Object.hasOwn(diasPorMes, mes)) diasPorMes[mes] = [];
    diasPorMes[mes].push({
      id: fila.id ?? null, fecha: fila.fecha, fecha_texto: diaCortoSinAnio(fila.fecha), desde: fila.desde, hasta: fila.hasta,
      horario: `${fila.desde} a ${fila.hasta}`, horas_texto: conUnidad(horas, 'hora', 'horas'), nota: notaDe(fila)
    });
    horasDelMes.set(mes, (horasDelMes.get(mes) ?? 0) + horas);
  }
  for (const [mes, horas] of horasDelMes) totales[mes] = conUnidad(horas, 'hora', 'horas');
  return { diasPorMes, totales };
};

/**
 * El día por día de contrato (spec 2026-10-27-mi-espacio-horas, sección 5): las salidas del año, de la más nueva a la más
 * vieja, cada una `{ id, fecha, fecha_texto, tipo_texto, horario, entrada_texto, horas, horas_texto, cero, nota, aviso,
 * suma_a }`:
 * - `tipo_texto`: 'Feriado', 'Sábado', 'Domingo' o '' (un día hábil); `horario`: en un día hábil, 'Salida 16:20' (y la
 *   entrada, que no cuenta, en `entrada_texto`: 'Entrada 08:02'); en uno que no lo es, 'De 09:21 a 12:10' (sin la entrada,
 *   'Salida 19:00': la que pasó a ser feriado, que no suma);
 * - `horas` (`horasDeLaSalida`, o null) con su texto (`textoDeLasHorasDelDia`) y `cero` si dan 0 (en gris);
 * - `aviso`: el de la salida que dejó de cerrar (`avisosDeSalidas` del cálculo), o null;
 * - `suma_a`: con el tilde «Sumar a {mes anterior}» (spec 2026-10-30-mi-espacio-horas-mes-anterior, sección 5), 'Suma a
 *   enero' (el mes al que van sus horas, `mesDeLaSalida`); sin él, ''.
 * Al final de cada mes van además, por fecha, los días tildados del mes siguiente que suman a él (también los de enero del año
 * siguiente, que suman a diciembre: se toman las salidas cuya fecha o cuyo mes de las horas es del año), con la misma forma
 * salvo `tipo_texto` 'De febrero' (en lugar de 'Feriado', 'Sábado' o 'Domingo'), `suma_a` '' y, solo ellos, `de_otro_mes:
 * true`; en su propio mes siguen como cualquier día, con su `suma_a`. Y lo que suma cada mes con el tilde, el mismo número de
 * las horas a favor (`horasPorMesDeSalidas`: '16 horas'; lo que no suma, como 0).
 */
const diasDeLasSalidas = (datos, delAnio, feriados, avisos) => {
  const delAnioQue = (mes) => typeof mes === 'string' && mes.startsWith(delAnio);
  const salidas = listaDe(datos.salidas)
    .filter((fila) => esSalida(fila) && (fila.fecha.startsWith(delAnio) || delAnioQue(mesDeLaSalida(fila))))
    .sort((a, b) => compararTexto(b.fecha, a.fecha) || cantidadDe(idDe(b.id)) - cantidadDe(idDe(a.id)));
  const propios = new Map();
  const deOtroMes = new Map();
  const sumarA = (mapa, mes, dia) => {
    if (!mapa.has(mes)) mapa.set(mes, []);
    mapa.get(mes).push(dia);
  };
  for (const fila of salidas) {
    const { fecha, salida } = fila;
    const mes = fecha.slice(0, 7);
    const alQueSuma = mesDeLaSalida(fila);
    const tipo = tipoDeDia(fecha, feriados);
    const entrada = horaSalidaValida(fila.entrada) ? fila.entrada : null;
    const horas = horasDeLaSalida(fila, feriados);
    let tipoTexto = '';
    if (tipo === 'feriado') tipoTexto = 'Feriado';
    else if (tipo === 'finde') tipoTexto = nombreDelFinde(fecha);
    const dia = {
      id: fila.id ?? null, fecha, fecha_texto: diaCortoSinAnio(fecha), tipo_texto: tipoTexto,
      horario: tipo !== 'habil' && entrada !== null ? `De ${entrada} a ${salida}` : `Salida ${salida}`,
      entrada_texto: tipo === 'habil' && entrada !== null ? `Entrada ${entrada}` : '',
      horas, horas_texto: textoDeLasHorasDelDia(horas), cero: horas === 0, nota: notaDe(fila), aviso: avisos.get(fecha) ?? null,
      suma_a: alQueSuma === mes ? '' : `Suma a ${nombreDelMes(alQueSuma)}`
    };
    if (mes.startsWith(delAnio)) sumarA(propios, mes, dia);
    if (alQueSuma !== mes && delAnioQue(alQueSuma)) {
      sumarA(deOtroMes, alQueSuma, { ...dia, tipo_texto: `De ${nombreDelMes(mes)}`, suma_a: '', de_otro_mes: true });
    }
  }
  // Los meses, del más nuevo al más viejo (uno puede tener solo días del mes siguiente)
  const meses = [...new Set([...propios.keys(), ...deOtroMes.keys()])].sort((a, b) => compararTexto(b, a));
  const horasPorMes = horasPorMesDeSalidas(datos.salidas, feriados);
  const diasPorMes = {};
  const totales = {};
  for (const mes of meses) {
    // Los del mes siguiente, por fecha: al revés de como vinieron
    diasPorMes[mes] = [...(propios.get(mes) ?? []), ...(deOtroMes.get(mes) ?? []).reverse()];
    totales[mes] = conUnidad(horasPorMes.get(mes) ?? 0, 'hora', 'horas');
  }
  return { diasPorMes, totales };
};

// Lo que suman unos días de `repartoDelMes` (null como 0)
const horasDeLosDias = (dias) => dias.reduce((suma, dia) => suma + (dia.horas ?? 0), 0);

/**
 * De dónde salen las horas de un mes trabajado de contrato (spec 2026-10-30-mi-espacio-horas-mes-anterior, sección 5), con
 * `repartoDelMes`: lo que entra del mes siguiente, «5,5 h + 1,5 h de febrero» (sin horas propias, «1,5 h de febrero»), y lo que
 * se va al anterior, «1,5 h suman a enero» («suma» con 1 h); si pasan las dos cosas, separadas por « · ». Sin nada que se
 * mueva, ''.
 */
const textoDeDondeSalenLasHoras = (mes, salidas, feriados) => {
  const { propias, entran, van } = repartoDelMes(salidas, mes, feriados);
  const partes = [];
  const queEntran = horasDeLosDias(entran);
  if (queEntran > 0) {
    const delSiguiente = `${numeroTexto(queEntran)} h de ${nombreDelMes(mesMas(mes, 1))}`;
    partes.push(propias > 0 ? `${numeroTexto(propias)} h + ${delSiguiente}` : delSiguiente);
  }
  const queVan = horasDeLosDias(van);
  if (queVan > 0) {
    partes.push(`${numeroTexto(queVan)} h ${queVan === 1 ? 'suma' : 'suman'} a ${nombreDelMes(mesMas(mes, -1))}`);
  }
  return partes.join(' · ');
};

/**
 * Los meses trabajados del año con alguna salida (por su fecha) que no están en `trabajados` (los que tienen horas a favor):
 * en la tabla de contrato, un mes con salidas tiene siempre su fila, aunque sume 0 o todas sus horas pasen al mes anterior
 * (spec 2026-10-30-mi-espacio-horas-mes-anterior, sección 5: así sus días se ven y se editan desde la pestaña). Cada uno, su
 * fila de las horas a favor del cálculo (con 0 horas, si su mes de uso tiene usos de más) o, si no hay, una con 0 horas, su
 * mes de uso y ningún uso. Solo la tabla: las horas a favor siguen sin un mes que suma 0.
 */
const mesesConSalidasSinHoras = (datos, cuenta, delAnio, trabajados) => {
  const yaEstan = new Set(trabajados.map((fila) => fila.mes_trabajado));
  const meses = new Set(listaDe(datos.salidas).filter((fila) => esSalida(fila) && fila.fecha.startsWith(delAnio))
    .map((fila) => fila.fecha.slice(0, 7)));
  return [...meses].filter((mes) => !yaEstan.has(mes)).map((mes) => listaDe(cuenta.horasAFavor)
    .find((fila) => esObjeto(fila) && fila.mes_trabajado === mes)
    ?? { mes_trabajado: mes, horas: 0, mes_de_uso: mesMas(mes, MESES_HASTA_LAS_HORAS), usos: [], usadas: 0 });
};

/**
 * La pestaña Horas extras de un año (`GET /api/mi-espacio/horas-extras?anio=`). Las opciones son `{ anio, hoy, feriados }`
 * (`anio`, como en `filasDeLicencias`). Todas llevan `{ modalidad, anio, anios, meses, dias_por_mes, totales_por_mes,
 * mes_en_curso }`: `meses` son los meses trabajados del año con horas (uno sin horas, que está en el cálculo solo porque su
 * mes de uso tiene usos, no va: ese uso de más ya es un faltante; en contrato, sí, si tiene salidas: ver abajo), del más nuevo
 * al más viejo, cada uno con `estado` (para el color de su situación) y `situacion`; `dias_por_mes`, los días de cada mes, del
 * más nuevo al más viejo; `totales_por_mes`, las horas de cada mes ('10,5 horas'); y `mes_en_curso`, el de hoy si es de ese año
 * (si no, null).
 * - En planta, cada mes es `{ mes, mes_texto, horas_texto, dias_texto, francos, uso_texto, estado, situacion }` (`uso_texto`,
 *   los dos meses de la ventana de sus francos, «Diciembre 2026 y enero 2027»; `situacion`, «Se carga en diciembre» o «1 para
 *   cargar hasta el 31/12»), más `uso_autorizado: { puede, texto }`; los días son sus horas extras (`{ id, fecha, fecha_texto, desde, hasta, horario,
 *   horas_texto, nota }`: desde y hasta, para corregirlas).
 * - En contrato, `{ mes, mes_texto, horas_texto, horas_detalle, a_favor_texto, a_favor_detalle, usadas_texto, usadas_detalle,
 *   estado, situacion }` (`a_favor_detalle`: las horas del mes en días de franco, «2 días de franco y 4 horas», `enDiasDeFranco`),
 *   más `no_utilizadas: { titulo, total_texto, filas: [{ titulo, texto, detalle }], nota, uso_autorizado }`, las horas
 *   acumuladas (`acumuladasDeLaTabla`: no dependen del año); los días son sus salidas de la
 *   planilla (`diasDeLasSalidas`: contrato no lee las horas extras de planta). Desde el tilde «Sumar a {mes anterior}» (spec
 *   2026-10-30-mi-espacio-horas-mes-anterior, sección 5), las horas de un mes son las que suma con él (las horas a favor) y
 *   `horas_detalle` dice de dónde salen cuando algo se mueve («5,5 h + 1,5 h de febrero», «1,5 h de febrero», «1,5 h suman a
 *   enero» o las dos cosas, separadas por « · »; si no, ''). Las filas son los meses con horas a favor y, además, los meses
 *   del año con alguna salida (por su fecha), aunque sumen 0 o todas sus horas pasen al anterior: con 0 horas, el mes de uso
 *   sin detalle y «Usadas» como siempre; su situación, «El mes sigue sumando» mientras el mes no terminó y, después, sin horas
 *   ni usos, `sin_horas`, «Sin horas a favor» (con usos de más, la de siempre). El día por día suma, en cada día tildado,
 *   `suma_a` («Suma a enero») y, al final de cada mes, los días tildados del mes siguiente que suman a él («De febrero»); el
 *   total de cada mes es el de su fila.
 * Con modalidad y sin arranque, suma `sin_saldos`: `{ texto }` (spec 2026-11-04-mi-espacio-sin-saldos, 5): la página muestra ese
 * aviso en lugar de la tabla. Sin modalidad, `modalidad` es null y lo demás va vacío.
 */
export const tablaDeHorasExtras = (estado, calculo, opciones) => {
  const datos = esObjeto(estado) ? estado : {};
  const cuenta = esObjeto(calculo) ? calculo : {};
  const { anio, hoy, feriados } = esObjeto(opciones) ? opciones : {};
  const deHoy = esFechaIso(hoy) ? hoy : null;
  const elAnio = anioPedido(anio) ?? (deHoy === null ? null : anioDe(deHoy));
  const modalidad = MODALIDADES.includes(datos.modalidad) && deHoy !== null && elAnio !== null ? datos.modalidad : null;
  const tabla = {
    modalidad,
    anio: elAnio,
    anios: aniosDelSelector(datos.arranque, deHoy),
    meses: [],
    dias_por_mes: {},
    totales_por_mes: {},
    mes_en_curso: deHoy !== null && anioDe(deHoy) === elAnio ? deHoy.slice(0, 7) : null
  };
  if (modalidad === null) return tabla;
  if (faltanLosSaldos(datos)) tabla.sin_saldos = { texto: TEXTO_SIN_SALDOS_HORAS };

  const delAnio = `${elAnio}-`;
  const { diasPorMes, totales } = modalidad === 'planta'
    ? diasDeLasHorasExtras(datos, delAnio) : diasDeLasSalidas(datos, delAnio, feriados, avisosPorFecha(cuenta));
  tabla.dias_por_mes = diasPorMes;
  tabla.totales_por_mes = totales;
  const diasDelMes = (mes) => new Set(listaDe(tabla.dias_por_mes[mes]).map((dia) => dia.fecha)).size;

  const mesDeHoy = deHoy.slice(0, 7);
  const trabajados = listaDe(modalidad === 'planta' ? cuenta.francos : cuenta.horasAFavor)
    .filter((fila) => esObjeto(fila) && typeof fila.mes_trabajado === 'string' && fila.mes_trabajado.startsWith(delAnio)
      && cantidadDe(fila.horas) > 0)
    .sort((a, b) => compararTexto(b.mes_trabajado, a.mes_trabajado));

  if (modalidad === 'planta') {
    tabla.meses = trabajados.map((fila) => {
      const francos = cantidadDe(fila.francos);
      const [estadoDelMes, situacion] = situacionDeLosFrancos(fila, francos, mesDeHoy);
      return {
        mes: fila.mes_trabajado, mes_texto: mesTitulo(fila.mes_trabajado),
        horas_texto: `${numeroTexto(cantidadDe(fila.horas))} h`,
        dias_texto: conUnidad(diasDelMes(fila.mes_trabajado), 'día', 'días'), francos,
        uso_texto: francos > 0 ? mesesDeUsoDelFranco(fila.mes_de_uso) : '—', estado: estadoDelMes, situacion
      };
    });
    return { ...tabla, uso_autorizado: usoAutorizadoDe(elAnio, cuenta) };
  }

  tabla.meses = [...trabajados, ...mesesConSalidasSinHoras(datos, cuenta, delAnio, trabajados)]
    .sort((a, b) => compararTexto(b.mes_trabajado, a.mes_trabajado))
    .map((fila) => {
      const usos = listaDe(fila.usos).filter((uso) => esObjeto(uso) && esFechaIso(uso.fecha));
      const usadas = cantidadDe(fila.usadas);
      const [estadoDelMes, situacion] = situacionDeLasHoras(fila, mesDeHoy);
      return {
        mes: fila.mes_trabajado, mes_texto: mesTitulo(fila.mes_trabajado),
        horas_texto: `${numeroTexto(cantidadDe(fila.horas))} h`,
        horas_detalle: textoDeDondeSalenLasHoras(fila.mes_trabajado, datos.salidas, feriados),
        a_favor_texto: mesTitulo(fila.mes_de_uso), a_favor_detalle: enDiasDeFranco(cantidadDe(fila.horas)),
        usadas_texto: usadas > 0 ? `${numeroTexto(usadas)} h` : '—',
        usadas_detalle: usos.map((uso) => `${diaYMes(uso.fecha)}: ${numeroTexto(cantidadDe(uso.horas))} h`).join(' · '),
        estado: estadoDelMes, situacion
      };
    });
  return { ...tabla, no_utilizadas: acumuladasDeLaTabla(cuenta) };
};

// La planilla de contrato (spec 2026-10-27-mi-espacio-horas, secciones 3, 4 y 8)

// Las licencias por horas que, sin ser el día entero, se ven en el día (y se carga igual): las horas a favor y el uso
// autorizado de contrato
const POR_HORAS_EN_LA_PLANILLA = Object.freeze(['horas_a_favor', 'uso_autorizado']);
// Un feriado del que no llegó el nombre (el Set y las filas salen de la misma tabla: no debería pasar)
const FERIADO_SIN_NOMBRE = 'Feriado';

// Lo que dice el día de una licencia: el día entero con el nombre de su tipo, el mismo de la insignia de la fila en la lista
// de licencias de la persona (`NOMBRES_TIPO`: es su panel, el tipo se ve; «Estudios», «Atención del grupo familiar»), o, en
// las de horas, «Horas a favor, el día entero» y «Uso autorizado, el día entero»; o unas horas («2 h a favor», «Uso
// autorizado, 3 h»)
const textoDeLaLicenciaDelDia = (fila, entera) => {
  const horas = numeroTexto(cantidadDe(fila.horas));
  if (fila.tipo === 'horas_a_favor') return entera ? 'Horas a favor, el día entero' : `${horas} h a favor`;
  if (fila.tipo === 'uso_autorizado') return entera ? 'Uso autorizado, el día entero' : `Uso autorizado, ${horas} h`;
  return NOMBRES_TIPO[fila.tipo] ?? '';
};

/**
 * La licencia de Mi espacio de un día de la planilla, `{ texto, entera }`, o null: la de día entero (`licenciaDeDiaEnteroEn`:
 * de la modalidad y en un día hábil; también una anterior al arranque), con `entera: true` (no se cargan horas), o, en un día
 * hábil, unas horas a favor o un uso autorizado de menos de 7 horas de la modalidad, con `entera: false` (se carga normal).
 */
const licenciaDelDia = (datos, fecha, feriados) => {
  const entera = licenciaDeDiaEnteroEn(datos, fecha, feriados);
  if (entera !== null) return { texto: textoDeLaLicenciaDelDia(entera, true), entera: true };
  if (!esDiaHabilCon(fecha, feriados)) return null;
  const deHoras = listaDe(datos.licencias).find((fila) => esObjeto(fila) && POR_HORAS_EN_LA_PLANILLA.includes(fila.tipo)
    && esFechaIso(fila.desde) && esFechaIso(fila.hasta) && fila.desde <= fecha && fecha <= fila.hasta
    && cantidadDe(fila.horas) > 0 && !fueraDeLaModalidad(fila, datos.modalidad));
  return deHoras === undefined ? null : { texto: textoDeLaLicenciaDelDia(deHoras, false), entera: false };
};

// El nombre de cada feriado del año que rige, por fecha: los 9 fijos y los de la tabla (`feriadosDelAnio`). Con dos el mismo
// día, el primero de esa lista (el fijo antes que los de la tabla y, entre ellos, por nombre)
const nombresDeLosFeriados = (filas, anio) => {
  const nombres = new Map();
  for (const feriado of feriadosDelAnio(filas, anio)) {
    if (feriado.rige && !nombres.has(feriado.fecha)) nombres.set(feriado.fecha, feriado.nombre);
  }
  return nombres;
};

// Las salidas de un mes de la planilla, por fecha (la primera de cada día: la base tiene una por persona y día)
const salidasDelMes = (datos, mes) => {
  const salidas = new Map();
  for (const fila of listaDe(datos.salidas)) {
    if (esSalida(fila) && fila.fecha.startsWith(`${mes}-`) && !salidas.has(fila.fecha)) salidas.set(fila.fecha, fila);
  }
  return salidas;
};

// Un día de la planilla, con la forma de la spec (sección 8), con `salidas` las de su mes y `nombres`, los feriados de su año
const diaDeLaPlanilla = (fecha, { datos, hoy, feriados, salidas, avisos, nombres }) => {
  const tipo = tipoDeDia(fecha, feriados);
  const fila = salidas.get(fecha) ?? null;
  const horas = fila === null ? null : horasDeLaSalida(fila, feriados);
  return {
    fecha,
    fecha_texto: diaCortoSinAnio(fecha),
    fecha_larga: diaLargo(fecha),
    tipo,
    feriado: tipo === 'feriado' ? (nombres.get(fecha) || FERIADO_SIN_NOMBRE) : null,
    finde_texto: nombreDelFinde(fecha),
    licencia: licenciaDelDia(datos, fecha, feriados),
    futuro: fecha > hoy,
    hoy: fecha === hoy,
    entrada: fila !== null && horaSalidaValida(fila.entrada) ? fila.entrada : null,
    salida: fila === null ? null : fila.salida,
    nota: fila === null ? null : notaDe(fila),
    al_mes_anterior: fila !== null && fila.al_mes_anterior === true,
    horas,
    horas_texto: textoDeLasHorasDelDia(horas),
    aviso: fila === null ? null : (avisos.get(fecha) ?? null)
  };
};

/**
 * La planilla de un mes de contrato (`GET /api/mi-espacio/salidas?mes=`; spec 2026-10-27-mi-espacio-horas, sección 8). Las
 * opciones son `{ mes, hoy, feriados, filasFeriados }`: el mes, como lo lee `mesDeLaPlanilla` (sin mes, el de hoy); los
 * feriados, el Set del cálculo, y sus filas, para los nombres. Devuelve `{ modalidad: 'contrato', mes, mes_texto, hoy,
 * anterior, siguiente, sumar_a, dias, fines_de_semana, entran, suma }`:
 * - `anterior` y `siguiente`, los meses vecinos, o null en el primer mes de `rangoDeFechas` y en el de hoy (no se va a un mes
 *   que todavía no llegó);
 * - `sumar_a`: el nombre del mes anterior, en minúscula y sin año ('enero'), el del tilde «Sumar a enero» (spec
 *   2026-10-30-mi-espacio-horas-mes-anterior, sección 4), en todos los meses (también en el primero del rango);
 * - `dias`: los días de lunes a viernes del mes (los hábiles y los feriados, también los que todavía no llegaron) y los
 *   sábados y domingos con una salida, por fecha; `fines_de_semana`: los demás sábados y domingos hasta hoy, para «Sumar el
 *   día». Un sábado o un domingo que además es feriado va con `tipo: 'feriado'` y su nombre. Cada día es `{ fecha,
 *   fecha_texto, fecha_larga, tipo: 'habil' | 'feriado' | 'finde', feriado, finde_texto, licencia: { texto, entera } | null,
 *   futuro, hoy, entrada, salida, nota, al_mes_anterior, horas, horas_texto, aviso }` (`al_mes_anterior`, el tilde, solo con
 *   una salida: sin ella, false; `horas`, las de `horasDeLaSalida`, o null, también en un día tildado; `horas_texto`, '1,5 h',
 *   '0' o ''; `aviso`, el de `avisosDeSalidas` del cálculo, o null);
 * - `entran`: los días tildados del mes siguiente, que suman a este, por fecha, con la misma forma de un día (con las salidas
 *   y los nombres de los feriados de su mes: los de diciembre reciben de enero del año siguiente); si el mes siguiente todavía
 *   no llegó (`siguiente` null), [];
 * - `suma`: `{ horas, cifra, texto, detalle }`, lo que suma el mes con el tilde (`repartoDelMes`: sus días sin tildar más los
 *   tildados del mes siguiente, las mismas horas de `horasPorMesDeSalidas`, que dan las horas a favor), su número ('18',
 *   '10,5'), la frase de la banda (`textoDeLaSumaDelMes`) y su segunda línea (`textoDeLoQueSeMueve`: «Incluye 1,5 h de
 *   febrero.», «1,5 h del martes 02/02 suman a enero.», o '').
 * Fuera de contrato, con un mes que no sirve o sin un hoy válido, null.
 */
export const planillaDelMes = (estado, calculo, opciones) => {
  const datos = esObjeto(estado) ? estado : {};
  const { mes, hoy, feriados, filasFeriados } = esObjeto(opciones) ? opciones : {};
  if (datos.modalidad !== 'contrato') return null;
  const elMes = mesDeLaPlanilla(mes, hoy);
  if (elMes === null) return null;

  const avisos = avisosPorFecha(esObjeto(calculo) ? calculo : {});
  const contextoDelMes = (delMes) => ({
    datos, hoy, feriados, salidas: salidasDelMes(datos, delMes), avisos,
    nombres: nombresDeLosFeriados(filasFeriados, anioDe(delMes))
  });
  const contexto = contextoDelMes(elMes);
  const dias = [];
  const finesDeSemana = [];
  for (let fecha = `${elMes}-01`; esFechaIso(fecha) && fecha.startsWith(`${elMes}-`); fecha = sumarDias(fecha, 1)) {
    if (nombreDelFinde(fecha) === null || contexto.salidas.has(fecha)) dias.push(diaDeLaPlanilla(fecha, contexto));
    else if (fecha <= hoy) finesDeSemana.push(diaDeLaPlanilla(fecha, contexto));
  }

  const siguiente = elMes === hoy.slice(0, 7) ? null : mesMas(elMes, 1);
  let entran = [];
  if (siguiente !== null) {
    const delSiguiente = contextoDelMes(siguiente);
    entran = [...delSiguiente.salidas.values()].filter((fila) => fila.al_mes_anterior === true)
      .map((fila) => fila.fecha).sort(compararTexto).map((fecha) => diaDeLaPlanilla(fecha, delSiguiente));
  }
  const reparto = repartoDelMes(datos.salidas, elMes, feriados);
  const horas = reparto.propias + horasDeLosDias(reparto.entran);
  return {
    modalidad: 'contrato',
    mes: elMes,
    mes_texto: mesTitulo(elMes),
    hoy,
    anterior: elMes === rangoDeFechas(hoy).desde.slice(0, 7) ? null : mesMas(elMes, -1),
    siguiente,
    sumar_a: nombreDelMes(mesMas(elMes, -1)),
    dias,
    fines_de_semana: finesDeSemana,
    entran,
    suma: {
      horas, cifra: numeroTexto(horas), texto: textoDeLaSumaDelMes(elMes, horas, hoy),
      detalle: textoDeLoQueSeMueve(elMes, reparto.entran, reparto.van)
    }
  };
};

/**
 * El próximo feriado de «Hoy y mañana»: el de `proximoFeriadoEnSemana` (el primero después de hoy que rige y cae de lunes a
 * viernes, de este año o del siguiente). `{ fecha, cuando: 'Lunes 23/11', nombre }`, o null sin un hoy válido o si no hay.
 */
export const proximoFeriadoDe = (filasFeriados, hoy) => {
  const proximo = proximoFeriadoEnSemana(filasFeriados, hoy);
  return proximo === null ? null : { fecha: proximo.fecha, cuando: mayuscula(diaLargo(proximo.fecha)), nombre: proximo.nombre };
};

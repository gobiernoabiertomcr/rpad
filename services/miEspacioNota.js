/**
 * Mi espacio, la nota de licencia (spec 2026-10-27-mi-espacio-licencia-word, secciones 2 y 4): la nota en papel que cada
 * persona le presenta al Director General de Modernización e Investigación Territorial para pedir una licencia, armada con lo
 * que la licencia tiene al pedirla. Pura (sin pool ni Date local: las fechas son texto 'AAAA-MM-DD' y la fecha de la nota
 * llega por parámetro, el día de la última vez que se guardó la licencia). Ninguna función tira error: una entrada rara da
 * `{ error }` (`notaDeLicencia`) o '' (los textos y la hoja).
 *
 * La nota se arma una sola vez como estructura (`notaDeLicencia`) y de ahí salen la vista del segundo paso (`htmlDeLaNota`,
 * escapada acá mismo) y el Word (`services/miEspacioNotaWord.js`): la vista y el Word no pueden decir cosas distintas.
 * Los días se cuentan en días hábiles con los feriados (`diasHabilesDe` de `services/feriadosReglas.js`, con el Set de
 * `contextoDe`), como la lista: «a partir del día» es el primer día hábil, y con uno solo va «el día», en singular. La
 * licencia por maternidad (spec 2026-12-18-mi-espacio-licencia-maternidad, 9) es la excepción: dice sus días corridos (los de
 * la fila, del «Desde» al «Hasta») y «a partir del día» es su «Desde», aunque no sea hábil.
 *
 * `notaDeLicencia` da `{ nota }` o `{ error }`, con `error` una clave de `MENSAJES_NOTA`: 'sinNota' (el uso autorizado o un
 * tipo que no tiene nota), 'sinDiasHabiles' (una licencia de días sin ningún día hábil: un feriado cargado después cayó
 * sobre ella) o 'error' (una licencia, una fecha o una persona que no sirven: no puede salir de la base).
 *
 * Los días restituidos por un asueto (spec 2026-10-31-mi-espacio-dias-restituidos, 12): unas vacaciones y una carga de días
 * restituidos suman a sus días hábiles sus días restituibles (`restituibles`, los de `restituiblesDe`), así la nota sigue
 * diciendo los días que se pidieron aunque después un asueto caiga en ellas; la carga de los días restituidos (la nota A)
 * dice además de qué licencia salen y por qué asuetos (`restitucion`), y el pedido de restitución (la nota B) tiene su propia
 * nota, `notaDeRestitucion`, con la misma estructura (así `htmlDeLaNota` y el Word no cambian).
 *
 * Quien se encarga de las tareas (spec 2026-11-25-mi-espacio-nota-licencia-encargo): si la licencia tiene persona a cargo en
 * Configuración, la nota suma un párrafo que la nombra (`encargo`). No dice que la persona queda a cargo (el «a mi cargo» del
 * final es del titular): ni un contratado ni la planta transitoria pueden quedar a cargo de una Dirección (decisión del usuario).
 */
import { diasHabilesDe, diaDeLaSemana } from './feriadosReglas.js';
import { esFechaIso, formatoCorto, formatoLargo, diasEntre } from './notasDigitalesCalendario.js';
import { marcasDelVinculo, renglonDeFirmaDe, cargoEnTexto, escapeHtml } from './notasDigitalesContenido.js';
import {
  TIPOS_LICENCIA, MESES_HASTA_LAS_HORAS, mesMas, mesEnFrase, nombreDelMes, horasDeLaSalida, TIPOS_CON_RESTITUIBLES,
  horasAcumuladasDe, mesHorasDe
} from './miEspacioReglas.js';

// Los tipos que tienen nota: todos menos el uso autorizado (decisión del usuario, «por ahora»), en el orden de TIPOS_LICENCIA
// (con los días restituidos y la maternidad al final: spec 2026-10-31-mi-espacio-dias-restituidos, 12, y spec
// 2026-12-18-mi-espacio-licencia-maternidad, 9)
export const TIPOS_CON_NOTA = Object.freeze(TIPOS_LICENCIA.filter((tipo) => tipo !== 'uso_autorizado'));

// Cómo se nombra cada tipo en el archivo: «Nota de licencia - <tipo> - <desde>.docx»
export const NOMBRES_DEL_ARCHIVO = Object.freeze({
  vacaciones: 'Licencia anual ordinaria', franquicia: 'Franquicia', estudios: 'Estudios', medica: 'Atención médica',
  familiar: 'Atención del grupo familiar', medica_extraordinaria: 'Médica extraordinaria', franco: 'Franco compensatorio',
  horas_a_favor: 'Horas a favor', restituidos: 'Días restituidos', maternidad: 'Maternidad'
});

// Los mensajes de las rutas, por la clave del error de notaDeLicencia (sinNota es un 404, sinDiasHabiles un 409 y error un 500)
export const MENSAJES_NOTA = Object.freeze({
  sinNota: 'Esta licencia no tiene nota.',
  sinDiasHabiles: 'Entre esas fechas ya no hay ningún día hábil: corregí la licencia para bajar la nota.',
  error: 'Error al armar la nota'
});

// Lo fijo de la nota (sin nombres de personas: si cambia la autoridad o el cargo, se cambia acá)
const LUGAR = 'Comodoro Rivadavia';
const DESTINATARIO = Object.freeze(['Al Señor Director General de', 'Modernización e Investigación Territorial']);
const SD = `S${' '.repeat(15)}/${' '.repeat(15)}D`;
const SALUDO = 'De mi mayor consideración:';
const PIDO = 'Me dirijo a Ud. a fin de solicitarle tenga a bien autorizar ';
const CIERRE = 'Sin otro particular, saludo a Ud. atentamente.';
// El párrafo de quien se encarga de las tareas, antes y después del nombre y el cargo (texto del usuario, 25/11/2026)
const ASIMISMO = 'Asimismo, con el objetivo de mantener el correcto flujo de trabajo, durante mi licencia ';
const LAS_TAREAS = 'se encargará de las tareas de la Dirección a mi cargo.';
// La línea sobre la que se firma: la misma en la vista y en el Word (services/miEspacioNotaWord.js la importa de acá)
export const LINEA_DE_LA_FIRMA = '_'.repeat(30);

const esObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const listaDe = (valor) => (Array.isArray(valor) ? valor : []);
// Un texto recortado; lo que no es un texto, ''
const textoDe = (valor) => (typeof valor === 'string' ? valor.trim() : '');

// Los números en letras, de 1 a 999 (con 0 a 29 en una palabra)
const HASTA_VEINTINUEVE = Object.freeze([
  '', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce',
  'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés',
  'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'
]);
const DECENAS = Object.freeze(['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa']);
const CENTENAS = Object.freeze([
  '', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos',
  'novecientos'
]);
const menorQueCien = (n) =>
  (n < 30 ? HASTA_VEINTINUEVE[n] : DECENAS[Math.floor(n / 10)] + (n % 10 ? ` y ${HASTA_VEINTINUEVE[n % 10]}` : ''));

/**
 * Un número entero de 1 a 999 en letras, para ir delante de un sustantivo: el «uno» del final es «un» con uno masculino
 * (días: «un», «veintiún», «ciento un») y «una» con uno femenino (horas: «una», «veintiuna»); las centenas concuerdan
 * («doscientas»). `genero`: 'm' (o cualquier otro valor) o 'f'. Fuera de 1 a 999, o lo que no es un entero, ''.
 */
export const enLetras = (n, genero = 'm') => {
  if (!Number.isInteger(n) || n < 1 || n > 999) return '';
  if (n === 100) return 'cien';
  const femenino = genero === 'f';
  const centena = CENTENAS[Math.floor(n / 100)];
  const partes = [femenino ? centena.replace(/os$/, 'as') : centena, menorQueCien(n % 100)].filter(Boolean);
  const texto = partes.join(' ');
  if (femenino) return texto.replace(/uno$/, 'una');
  return texto.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');
};

// Unas horas de a media hora, de 0,5 a 999,5; lo demás no
const sonHoras = (horas) => typeof horas === 'number' && Number.isInteger(horas * 2) && horas > 0 && horas < 1000;

/**
 * Las horas en letras y en números: «una (1) hora», «tres (3) horas», «media hora (0,5)», «una hora y media (1,5)», «dos horas
 * y media (2,5)». Lo que no son horas de a media hora (de 0,5 a 999,5), ''.
 */
export const textoDeHoras = (horas) => {
  if (!sonHoras(horas)) return '';
  const enteras = Math.floor(horas);
  const numero = String(horas).replace('.', ',');
  const palabra = enteras === 1 ? 'hora' : 'horas';
  if (enteras === horas) return `${enLetras(enteras, 'f')} (${numero}) ${palabra}`;
  if (enteras === 0) return `media hora (${numero})`;
  return `${enLetras(enteras, 'f')} ${palabra} y media (${numero})`;
};

// «correspondiente» concuerda con la palabra que dice textoDeHoras: «hora» en 0,5, 1 y 1,5, y «horas» desde 2
const correspondientesALasHoras = (horas) => (Math.floor(horas) >= 2 ? 'correspondientes' : 'correspondiente');

// Una cantidad de días hábiles: «un (1) día hábil», «nueve (9) días hábiles» ('' si pasa de 999)
const textoDeDias = (n) => {
  const letras = enLetras(n, 'm');
  if (!letras) return '';
  return `${letras} (${n}) ${n === 1 ? 'día hábil' : 'días hábiles'}`;
};

// Una cantidad de días corridos, la de la licencia por maternidad: «un (1) día corrido», «ciento ochenta (180) días corridos»
// ('' si pasa de 999)
const textoDeDiasCorridos = (n) => {
  const letras = enLetras(n, 'm');
  if (!letras) return '';
  return `${letras} (${n}) ${n === 1 ? 'día corrido' : 'días corridos'}`;
};

// «martes 3 de noviembre de 2026»
const conElDia = (fecha) => `${diaDeLaSemana(fecha)} ${formatoLargo(fecha)}`;

// Desde cuándo: con un solo día hábil, ese día; con más, el primero
const cuandoEmpieza = (dias) =>
  (dias.length === 1 ? `el día ${conElDia(dias[0])}` : `a partir del día ${conElDia(dias[0])}`);

// El mes de las horas extras de cada tipo: el de un franco es el de sus horas, `mesHorasDe` de miEspacioReglas.js (su
// `mes_horas`; sin él, dos meses antes de su día: spec 2026-12-14-mi-espacio-franco-plazo, 5), la misma cuenta que descuenta;
// el de unas horas a favor, el mes anterior al de su día (MESES_HASTA_LAS_HORAS), que su cuerpo cuenta aparte

// Los días tildados «Sumar a {mes anterior}» de un mes 'AAAA-MM' que dan horas (spec 2026-10-30-mi-espacio-horas-mes-anterior,
// 7): sus horas cuentan en el mes anterior, el de las horas extras de la nota. Las salidas son las de `estado.salidas`; la
// marca es solo el `true` literal, y un día que da 0 o null (`horasDeLaSalida`, con los feriados) no se nombra. Las fechas,
// sin repetir y en orden; con lo que no es una lista, ninguna
const diasSumadosDe = (salidas, mes, feriados) => [...new Set(listaDe(salidas)
  .filter((fila) => esObjeto(fila) && fila.al_mes_anterior === true && esFechaIso(fila.fecha)
    && fila.fecha.slice(0, 7) === mes && horasDeLaSalida(fila, feriados) > 0)
  .map((fila) => fila.fecha))].sort();

// Los días sumados de un mismo mes, con el mes y el año una sola vez, al final: «las del martes 2 de febrero de 2027», «las
// del martes 2 y el miércoles 3 de febrero de 2027», «las del lunes 1, el martes 2 y el miércoles 3 de febrero de 2027»
const textoDeLosDiasSumados = (fechas, mes) => {
  const dias = fechas.map((fecha) => `${diaDeLaSemana(fecha)} ${Number(fecha.slice(8))}`);
  const lista = dias.length === 1 ? dias[0] : `${dias.slice(0, -1).join(', el ')} y el ${dias.at(-1)}`;
  return `las del ${lista} de ${mesEnFrase(mes)}`;
};

// Unas fechas de asuetos, por fecha y sin repetir (lo que no es una fecha no va)
const fechasDeAsuetos = (fechas) => [...new Set(listaDe(fechas).filter(esFechaIso))].sort();
// Los nombres unidos con «, » y « y »: «a», «a y b», «a, b y c»
const unidos = (partes) => (partes.length <= 1 ? partes.join('') : `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`);

/**
 * Los asuetos que restituye una nota, para seguir a «por el asueto» o «a los asuetos» (spec
 * 2026-10-31-mi-espacio-dias-restituidos, 12), por fecha y sin repetir (lo que no es una fecha no va): cada día con el de la
 * semana, los de un mismo mes juntos con su mes y el año al final de cada año: «de los días jueves 24 y jueves 31 de diciembre
 * de 2026», «de los días miércoles 24, viernes 26 y miércoles 31 de diciembre de 2025 y viernes 2 de enero de 2026», «de los
 * días lunes 30 de noviembre y jueves 24 de diciembre de 2026». Uno solo: «del día jueves 24 de diciembre de 2026». Sin
 * ninguno, o con lo que no es una lista, ''.
 */
export const textoDeLosAsuetos = (fechas) => {
  const lista = fechasDeAsuetos(fechas);
  if (lista.length === 0) return '';
  // Los meses, en orden, con sus días: «jueves 24 y jueves 31 de diciembre», y el año si el mes que sigue es de otro año
  const meses = [];
  for (const fecha of lista) {
    const mes = fecha.slice(0, 7);
    if (meses.at(-1)?.mes !== mes) meses.push({ mes, dias: [] });
    meses.at(-1).dias.push(`${diaDeLaSemana(fecha)} ${Number(fecha.slice(8))}`);
  }
  const partes = meses.map(({ mes, dias }, indice) => {
    const conAnio = meses[indice + 1]?.mes.slice(0, 4) !== mes.slice(0, 4);
    return `${unidos(dias)} de ${conAnio ? mesEnFrase(mes) : nombreDelMes(mes)}`;
  });
  return `${lista.length === 1 ? 'del día' : 'de los días'} ${unidos(partes)}`;
};

// Un año de una licencia ordinaria, el que se escribe en «mi licencia anual ordinaria 2024»: un entero de cuatro cifras
const esAnioDeLicencia = (anio) => Number.isInteger(anio) && anio >= 1000 && anio <= 9999;

// «licencia por examen por dos (2) días hábiles, a partir del día …»
const porDias = (licencia, dias) => {
  const cantidad = textoDeDias(dias.length);
  return cantidad ? `${licencia} por ${cantidad}, ${cuandoEmpieza(dias)}.` : null;
};

// Lo que sigue a PIDO en cada tipo. Los de días reciben los días hábiles de la licencia (al menos uno); los de un día (la
// franquicia, el franco y las horas a favor) dicen su día, el desde, sin contar días. Las horas a favor reciben además las
// salidas de la planilla y los feriados, para nombrar los días sumados al mes de sus horas; la maternidad, el hasta y la fecha
// probable de parto. null si algo no se puede escribir
const CUERPOS = Object.freeze({
  vacaciones: ({ dias }) => {
    const cantidad = textoDeDias(dias.length);
    if (!cantidad) return null;
    const correspondientes = dias.length === 1 ? 'correspondiente' : 'correspondientes';
    return `el usufructo de ${cantidad} ${correspondientes} a mi licencia anual ordinaria, ${cuandoEmpieza(dias)}.`;
  },
  franquicia: ({ desde, horas }) => {
    const texto = textoDeHoras(horas);
    return texto ? `el usufructo de ${texto} de franquicia para trámites personales el día ${conElDia(desde)}.` : null;
  },
  estudios: ({ dias }) => porDias('licencia por examen', dias),
  medica: ({ dias }) => porDias('licencia por atención médica', dias),
  familiar: ({ dias }) => porDias('licencia por atención del grupo familiar', dias),
  medica_extraordinaria: ({ dias }) => porDias('licencia médica extraordinaria', dias),
  // El mes de sus horas, el de `mesHorasDe` (un franco cargado en diciembre para enero es de octubre): «… realizadas en octubre
  // de 2026, el día miércoles 20 de enero de 2027.»
  franco: ({ desde, mesHoras }) => (mesHoras
    ? 'el usufructo del franco compensatorio correspondiente a las horas extras realizadas en '
      + `${mesEnFrase(mesHoras)}, el día ${conElDia(desde)}.`
    : null),
  // El día va primero, en todas (spec 2026-10-30-mi-espacio-horas-mes-anterior, 7, la variante C que eligió el usuario), y
  // los días tildados del mes siguiente al de las horas (el de la licencia), entre paréntesis antes del punto: «… realizadas
  // en enero de 2027 (incluidas las del martes 2 de febrero de 2027, sumadas a enero).»
  // Con horas acumuladas de contrato (spec 2026-11-03-mi-espacio-horas-acumuladas, 9; `acumuladas`, la parte de `horas` que
  // sale de ellas, la de `horasAcumuladasDe`): con las dos, el total y, después de dos puntos, la parte del mes (con su
  // «correspondiente(s)» y el paréntesis de hoy) y la acumulada: «… siete (7) horas a favor el día viernes 6 de noviembre de
  // 2026: seis horas y media (6,5) correspondientes a las horas extras realizadas en octubre de 2026 y media hora (0,5) de
  // horas extras no usufructuadas de meses anteriores.»; solo acumuladas, sin mes ni paréntesis: «… una hora y media (1,5) de horas
  // extras no usufructuadas de meses anteriores el día lunes 9 de noviembre de 2026.» Sin acumuladas, el texto de antes
  horas_a_favor: ({ desde, horas, acumuladas, salidas, feriados }) => {
    const texto = textoDeHoras(horas);
    const mesDeLasHoras = mesMas(desde.slice(0, 7), -MESES_HASTA_LAS_HORAS);
    if (!texto || mesDeLasHoras === null) return null;
    const deAntes = acumuladas > 0 ? textoDeHoras(acumuladas) : '';
    if (acumuladas > 0 && !deAntes) return null;
    const acumuladasDeAntes = `${deAntes} de horas extras no usufructuadas de meses anteriores`;
    const delMes = horas - acumuladas;
    if (delMes <= 0) return `el usufructo de ${acumuladasDeAntes} el día ${conElDia(desde)}.`;
    const mesDeLaLicencia = mesMas(mesDeLasHoras, 1);
    const sumados = diasSumadosDe(salidas, mesDeLaLicencia, feriados);
    const incluidas = sumados.length === 0 ? ''
      : ` (incluidas ${textoDeLosDiasSumados(sumados, mesDeLaLicencia)}, sumadas a ${nombreDelMes(mesDeLasHoras)})`;
    const realizadas = `a las horas extras realizadas en ${mesEnFrase(mesDeLasHoras)}${incluidas}`;
    if (!deAntes) {
      return `el usufructo de ${texto} a favor el día ${conElDia(desde)}, ${correspondientesALasHoras(horas)} ${realizadas}.`;
    }
    const textoDelMes = textoDeHoras(delMes);
    if (!textoDelMes) return null;
    return `el usufructo de ${texto} a favor el día ${conElDia(desde)}: ${textoDelMes} `
      + `${correspondientesALasHoras(delMes)} ${realizadas} y ${acumuladasDeAntes}.`;
  },
  // La nota A (spec 2026-10-31-mi-espacio-dias-restituidos, 12): los días de la carga, de qué licencia salen y por qué asuetos
  // (`restitucion`, ya controlada). «restituido(s)» concuerda con los días y «el asueto … declarado» o «los asuetos …
  // declarados», con los asuetos, declarados durante la carga de la que salen: «mis vacaciones» o, en la recursión (el asueto
  // cayó en una carga de días restituidos), «mis días restituidos», como el aviso y el email
  restituidos: ({ dias, restitucion }) => {
    const cantidad = textoDeDias(dias.length);
    if (!cantidad) return null;
    const unAsueto = restitucion.fechas.length === 1;
    const durante = restitucion.durante === 'restituidos' ? 'mis días restituidos' : 'mis vacaciones';
    return `el usufructo de ${cantidad} de mi licencia anual ordinaria ${restitucion.anio}, `
      + `${dias.length === 1 ? 'restituido' : 'restituidos'} por ${unAsueto ? 'el asueto' : 'los asuetos'} `
      + `${textoDeLosAsuetos(restitucion.fechas)}, ${unAsueto ? 'declarado' : 'declarados'} durante ${durante}, `
      + `${cuandoEmpieza(dias)}.`;
  },
  // La licencia por maternidad (spec 2026-12-18-mi-espacio-licencia-maternidad, 9): sus días corridos, los de la fila (del
  // «Desde» al «Hasta», los dos incluidos), y «a partir del día» con su «Desde», aunque caiga un sábado, un domingo o un
  // feriado (no el primer día hábil: no cuenta días hábiles). Sin una fecha probable de parto que sea una fecha, null
  maternidad: ({ desde, hasta, fechaParto }) => {
    if (!esFechaIso(fechaParto)) return null;
    const cantidad = textoDeDiasCorridos(diasEntre(desde, hasta) + 1);
    if (!cantidad) return null;
    return `licencia por maternidad por ${cantidad}, a partir del día ${conElDia(desde)}, conforme al certificado médico que `
      + `adjunto, con fecha probable de parto el día ${conElDia(fechaParto)}.`;
  }
});
// Los tipos que cuentan días hábiles; el resto es de un día, salvo la maternidad, que dice sus días corridos (no está acá:
// nunca da sinDiasHabiles)
const TIPOS_DE_DIAS = Object.freeze(['vacaciones', 'estudios', 'medica', 'familiar', 'medica_extraordinaria', 'restituidos']);

// Los días de una licencia de días: sus días hábiles con los feriados y, en las vacaciones y los días restituidos
// (`TIPOS_CON_RESTITUIBLES` de miEspacioReglas.js), sus días restituibles que caen dentro de sus fechas, que cuentan como
// hábiles. Por fecha y sin repetir
const diasDeLaLicencia = ({ tipo, desde, hasta }, feriados, restituibles) => {
  const habiles = diasHabilesDe(desde, hasta, feriados);
  if (!TIPOS_CON_RESTITUIBLES.includes(tipo)) return habiles;
  const suyos = listaDe(restituibles).filter((fecha) => esFechaIso(fecha) && fecha >= desde && fecha <= hasta);
  return suyos.length === 0 ? habiles : [...new Set([...habiles, ...suyos])].sort();
};

// Los asuetos que restituye una carga de días restituidos (`{ anio, fechas, durante }`), controlados: el año de cuatro cifras y
// al menos una fecha (las demás no van); si no sirven, null. `durante`, el tipo de la carga de la que salen los días: 'restituidos'
// en la recursión; cualquier otro valor, o ninguno, 'vacaciones'
const restitucionDe = (restitucion) => {
  if (!esObjeto(restitucion) || !esAnioDeLicencia(restitucion.anio)) return null;
  const fechas = fechasDeAsuetos(restitucion.fechas);
  const durante = restitucion.durante === 'restituidos' ? 'restituidos' : 'vacaciones';
  return fechas.length === 0 ? null : { anio: restitucion.anio, fechas, durante };
};

// La firma, de arriba abajo: el nombre, el renglón chico de un contratado o de la planta transitoria (el de las Notas
// Digitales: `renglonDeFirmaDe` con las marcas del vínculo) y el cargo. Sin cargo, solo el nombre, con cualquier vínculo:
// «cumpliendo funciones de» necesita un cargo. Sin vínculo, como planta. En el Word el renglón es un párrafo más; el de la planta
// transitoria, más ancho que la firma, Word lo parte solo en dos líneas (decisión del usuario, 18/12/2026)
const firmaDe = ({ nombre, cargo, vinculo }) => {
  if (!cargo) return [{ texto: nombre, chico: false }];
  const renglon = renglonDeFirmaDe(marcasDelVinculo(vinculo));
  return [
    { texto: nombre, chico: false },
    ...(renglon ? [{ texto: renglon, chico: true }] : []),
    { texto: cargo, chico: false }
  ];
};

// El párrafo de quien se encarga de las tareas: `encargo` = { nombre, cargo, vinculo }, la persona a cargo de la licencia en
// Configuración. El cargo de un contratado o de la planta transitoria, como en las Notas Digitales (`cargoEnTexto` con las
// marcas del vínculo); sin cargo, solo el nombre y sin comas («cumpliendo funciones de» necesita un cargo). «se encargará» es
// neutro: el sistema no sabe el género. Sin persona, o con una que no sirve (no es un objeto, o sin nombre), null: la nota sale
// sin el párrafo
const textoDelEncargo = (encargo) => {
  if (!esObjeto(encargo)) return null;
  const nombre = textoDe(encargo.nombre);
  if (!nombre) return null;
  const cargo = textoDe(encargo.cargo);
  if (!cargo) return `${ASIMISMO}${nombre} ${LAS_TAREAS}`;
  return `${ASIMISMO}${nombre}, ${cargoEnTexto({ cargo, ...marcasDelVinculo(encargo.vinculo) })}, ${LAS_TAREAS}`;
};

// La nota armada, con lo fijo, el cuerpo (lo que sigue a PIDO), el párrafo de quien se encarga de las tareas (o null) y el
// nombre del archivo: la misma estructura para la nota de una licencia y la de una restitución
const notaCon = ({ fecha, persona, nombre, cuerpo, encargo = null, archivo }) => ({
  nota: {
    fecha: `${LUGAR}, ${formatoLargo(fecha)}`,
    destinatario: [...DESTINATARIO],
    sd: SD,
    saludo: SALUDO,
    cuerpo: `${PIDO}${cuerpo}`,
    encargo,
    cierre: CIERRE,
    firma: firmaDe({ nombre, cargo: textoDe(persona.cargo), vinculo: persona.vinculo }),
    nombre: archivo
  }
});

/**
 * La nota de una licencia: `licencia` = { tipo, desde, hasta, horas, horas_acumuladas, fecha_parto } (las de
 * `estado.licencias`, con las horas como número; `horas_acumuladas`, solo en las horas a favor, la parte que sale de las
 * acumuladas: spec 2026-11-03-mi-espacio-horas-acumuladas, 9; `fecha_parto`, solo en la maternidad, la fecha probable de parto
 * 'AAAA-MM-DD', sin la cual da `{ error: 'error' }`: spec 2026-12-18-mi-espacio-licencia-maternidad, 9), y en las opciones,
 * `fecha` = 'AAAA-MM-DD' (el día de la última vez que se guardó la licencia), `persona` = { nombre, cargo, vinculo },
 * `feriados`, el Set de `contextoDe` (lo que no es un Set cuenta solo los 9 fijos), y `salidas`, opcional, las de
 * `estado.salidas` (sin ellas, ninguna): solo las usan las horas a favor, para nombrar los días tildados
 * «Sumar a {mes anterior}» (spec 2026-10-30-mi-espacio-horas-mes-anterior, 7). Los días restituidos por un asueto (spec
 * 2026-10-31-mi-espacio-dias-restituidos, 12) suman dos opciones: `restituibles`, opcional, los días restituibles de la
 * licencia (los de `restituiblesDe`; sin ellos, ninguno), que en las vacaciones y en los días restituidos cuentan como
 * hábiles (así las vacaciones siguen diciendo los días que se pidieron); y `restitucion` = { anio, fechas, durante }, la
 * licencia de la que salen, los asuetos que restituye y el tipo de la carga en la que cayeron (`durante`: 'restituidos' en la
 * recursión, «declarados durante mis días restituidos»; sin él, o con otro valor, «durante mis vacaciones»), que necesita la
 * carga de los días restituidos (la nota A; sin ella, o con un año o unas fechas que no sirven, `{ error: 'error' }`) y los
 * demás tipos no miran. `encargo`, opcional, = { nombre, cargo, vinculo }: la persona a cargo de la licencia en Configuración
 * (spec 2026-11-25-mi-espacio-nota-licencia-encargo), en cualquier tipo; sin ella, o con una que no sirve, la nota sale sin
 * el párrafo y nunca da error por esto.
 * Da `{ nota }`, con `nota` = { fecha, destinatario: [string, string], sd, saludo, cuerpo, encargo, cierre, firma:
 * [{ texto, chico }], nombre } (`encargo`, el párrafo de quien se encarga de las tareas o null; `nombre`, el del archivo:
 * «Nota de licencia - Licencia anual ordinaria - 2026-11-16.docx», con el desde), o `{ error }` con una clave de
 * MENSAJES_NOTA. Nunca tira.
 */
export const notaDeLicencia = (licencia, opciones) => {
  if (!esObjeto(licencia)) return { error: 'error' };
  const { tipo, desde, hasta, horas } = licencia;
  if (!TIPOS_CON_NOTA.includes(tipo)) return { error: 'sinNota' };
  const { fecha, persona, feriados, salidas, restituibles, restitucion: asuetos, encargo } = esObjeto(opciones) ? opciones : {};
  if (!esFechaIso(fecha) || !esFechaIso(desde) || !esFechaIso(hasta) || hasta < desde || !esObjeto(persona)) {
    return { error: 'error' };
  }
  const nombre = textoDe(persona.nombre);
  if (!nombre) return { error: 'error' };
  const restitucion = tipo === 'restituidos' ? restitucionDe(asuetos) : null;
  if (tipo === 'restituidos' && restitucion === null) return { error: 'error' };
  const dias = TIPOS_DE_DIAS.includes(tipo) ? diasDeLaLicencia({ tipo, desde, hasta }, feriados, restituibles) : [];
  if (TIPOS_DE_DIAS.includes(tipo) && dias.length === 0) return { error: 'sinDiasHabiles' };
  // La parte acumulada de unas horas a favor (en los demás tipos, 0): la de miEspacioReglas.js, nunca más que `horas`
  const acumuladas = horasAcumuladasDe(licencia);
  // El mes de las horas de un franco (en los demás tipos, null): el mismo que descuenta la cuenta
  const mesHoras = mesHorasDe(licencia);
  const cuerpo = CUERPOS[tipo]({
    desde, hasta, horas, acumuladas, mesHoras, dias, salidas: listaDe(salidas), feriados, restitucion,
    fechaParto: licencia.fecha_parto
  });
  if (cuerpo === null) return { error: 'error' };
  const archivo = `Nota de licencia - ${NOMBRES_DEL_ARCHIVO[tipo]} - ${desde}.docx`;
  return notaCon({ fecha, persona, nombre, cuerpo, encargo: textoDelEncargo(encargo), archivo });
};

/**
 * La nota de un pedido de restitución (la nota B, spec 2026-10-31-mi-espacio-dias-restituidos, 12): `pedido` = { anio, dias,
 * fechas } (la licencia a la que vuelven los días, cuántos son —el entero guardado en el pedido, de 1 a 999— y los asuetos
 * que los restituyen), y en las opciones, `fecha` = 'AAAA-MM-DD' (el día del pedido) y `persona` = { nombre, cargo, vinculo }.
 * Da `{ nota }`, con la misma estructura que `notaDeLicencia` (así `htmlDeLaNota` y el Word no cambian; `encargo`, siempre
 * null: un pedido no es una licencia) y `nombre` «Nota de
 * restitución - Licencia 2025 - 2027-04-01.docx» (con el día del pedido), o `{ error: 'error' }` con un pedido, una fecha o
 * una persona que no sirven. «correspondiente(s)» concuerda con los días y «al asueto … declarado» o «a los asuetos …
 * declarados», con los asuetos. Nunca tira.
 */
export const notaDeRestitucion = (pedido, opciones) => {
  const restitucion = esObjeto(pedido) ? restitucionDe(pedido) : null;
  const { fecha, persona } = esObjeto(opciones) ? opciones : {};
  if (restitucion === null || !esFechaIso(fecha) || !esObjeto(persona)) return { error: 'error' };
  const cantidad = textoDeDias(pedido.dias);
  const nombre = textoDe(persona.nombre);
  if (!cantidad || !nombre) return { error: 'error' };
  const unAsueto = restitucion.fechas.length === 1;
  const cuerpo = `la restitución a mi licencia anual ordinaria ${restitucion.anio} de ${cantidad}, `
    + `${pedido.dias === 1 ? 'correspondiente' : 'correspondientes'} ${unAsueto ? 'al asueto' : 'a los asuetos'} `
    + `${textoDeLosAsuetos(restitucion.fechas)}, ${unAsueto ? 'declarado' : 'declarados'} durante mis vacaciones.`;
  const archivo = `Nota de restitución - Licencia ${restitucion.anio} - ${fecha}.docx`;
  return notaCon({ fecha, persona, nombre, cuerpo, archivo });
};

// Un renglón de la hoja, con el texto escapado; los vacíos son `<p></p>` (la hoja les da el alto de un renglón)
const renglon = (texto, clase = '') => `<p${clase ? ` class="${clase}"` : ''}>${escapeHtml(texto)}</p>`;
const vacios = (cuantos) => '<p></p>'.repeat(cuantos);

/**
 * La hoja de la nota para la vista del segundo paso, con todo texto escapado: la fecha a la derecha y dos renglones vacíos;
 * el destinatario, el «S / D» y uno vacío; el saludo y uno vacío; el cuerpo, con sangría y justificado, y uno vacío; si hay
 * quien se encargue de las tareas (`encargo`, un texto no vacío), su párrafo, como el cuerpo, y uno vacío; el
 * cierre, con sangría, y cuatro vacíos; y la firma (la línea, el nombre, el renglón chico y el cargo). Las clases (`me-hoja`,
 * `me-hoja-texto`, `derecha`, `sangria`, `justificado`, `sd`, `firma` y `chico`) las dibuja el `<style>` de
 * mi-espacio.html. Con lo que no es una nota, ''.
 */
export const htmlDeLaNota = (nota) => {
  if (!esObjeto(nota)) return '';
  const firma = listaDe(nota.firma)
    .map((linea) => (esObjeto(linea) ? renglon(linea.texto, linea.chico === true ? 'chico' : '') : '')).join('');
  return '<div class="me-hoja"><div class="me-hoja-texto">'
    + renglon(nota.fecha, 'derecha') + vacios(2)
    + listaDe(nota.destinatario).map((linea) => renglon(linea)).join('') + renglon(nota.sd, 'sd') + vacios(1)
    + renglon(nota.saludo) + vacios(1)
    + renglon(nota.cuerpo, 'sangria justificado') + vacios(1)
    + (textoDe(nota.encargo) ? renglon(nota.encargo, 'sangria justificado') + vacios(1) : '')
    + renglon(nota.cierre, 'sangria') + vacios(4)
    + `<div class="firma">${renglon(LINEA_DE_LA_FIRMA)}${firma}</div>`
    + '</div></div>';
};

// El renglón que va arriba de la nota en el segundo paso, con la fecha de la nota; con lo que no es una fecha, ''
export const aclaracionDeLaNota = (fecha) => (esFechaIso(fecha)
  ? `Lleva la fecha del ${formatoCorto(fecha)}, la última vez que guardaste un cambio en la licencia. `
    + 'Se baja en Word, para imprimir y firmar.'
  : '');

// El de la nota de una restitución, con el día del pedido (spec 2026-10-31-mi-espacio-dias-restituidos, 9); con lo que no es
// una fecha, ''
export const aclaracionDeLaRestitucion = (fecha) => (esFechaIso(fecha)
  ? `Lleva la fecha del ${formatoCorto(fecha)}, el día en que pediste la restitución. Se baja en Word, para imprimir y firmar.`
  : '');

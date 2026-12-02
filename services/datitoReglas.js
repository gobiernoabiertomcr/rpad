/**
 * Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets): las reglas puras, sin pool ni Date local. `ahora` llega
 * como texto 'AAAA-MM-DD HH:MM:SS' en hora de Argentina (`ahoraArgentina()` en el servidor, uno fijo en los tests).
 *
 * - El pedido de POST /api/datito/preguntar (2.2) y el cambio de PUT /api/datito/config (7): `{ ok: true, … }` o el primer
 *   error, `{ ok: false, campo, mensaje }`, con un mensaje fijo que no repite lo que llegó. No tiran con ninguna entrada.
 * - Cuándo está disponible (2.1) y cuándo lo están las cuentas (spec 2026-12-01-datito-fichas-y-cuentas, 3.1), tapar los
 *   datos personales (5), las ventanas de los cupos y la hora de vuelta (4), los hashes y la marca firmada de «¿Te sirvió?»
 *   (6), el gasto estimado (4) y los textos fijos del servidor (1 y 2.4).
 * - El buscador y los candidatos (2.3, paso 4), el archivo legible (3), la búsqueda en las filas (2.3, paso 6) y los esquemas
 *   y la validación de las dos salidas del modelo (2.3, pasos 5 y 7). Las fechas de carga son texto 'AAAA-MM-DD'.
 * - De la entrega 2 (spec 2026-12-01-datito-fichas-y-cuentas, 3.5): el esquema y la validación de la propuesta de `proponer`,
 *   con los largos de la ficha (TOPES_DE_LA_FICHA). El plan de `plantear` se valida en datitoCuentas.js.
 *
 * Los textos de TEXTOS están copiados tal cual de la spec: si cambian, cambian acá y en sus tests.
 */
import crypto from 'node:crypto';

export const ESTADOS = Object.freeze(['apagado', 'piloto', 'publico']);
// El interruptor propio de las cuentas (spec 2026-12-01-datito-fichas-y-cuentas, 3.1), en el orden del enum de la base. Nace
// apagado
export const ESTADOS_DE_CUENTAS = Object.freeze(['apagadas', 'piloto', 'publicas']);
export const LIMITES_POR_DEFECTO = Object.freeze({ persona_hora: 10, conexion_hora: 60, sitio_dia: 500 });
// Los rangos de cada límite, en el orden en que se validan (Configuración → Datito los copia, atados por un test de paridad)
export const RANGOS = Object.freeze({
  persona_hora: Object.freeze([1, 100]), conexion_hora: Object.freeze([1, 1000]), sitio_dia: Object.freeze([1, 10000])
});
// Caracteres de la pregunta y de la respuesta de un turno (contados con Array.from, sin los espacios de los extremos) y turnos
// de la memoria
export const TOPES_DEL_PEDIDO = Object.freeze({ pregunta: 300, respuesta: 700, memoria: 3 });

export const MENSAJES_DEL_PEDIDO = Object.freeze({
  pregunta: 'Escribí una pregunta de hasta 300 caracteres.',
  memoria: 'La conversación anterior no tiene un formato válido.',
  dataset_id: 'El dataset no es válido.',
  persona: 'Falta el identificador del navegador.'
});

// El 429 de las barreras en memoria: la de limiteDatito (30 pedidos por minuto por IP) y la de las preguntas en curso de un
// proceso (Ruling 60). No lleva `codigo`: no es un cupo, y el panel no lo toma como el límite
export const MENSAJE_DE_LA_BARRERA = 'Demasiados pedidos. Probá de nuevo en un minuto.';

// Un entero con el punto de los miles, como en la spec (1.000, 10.000), sin depender del ICU del servidor
const conMiles = (numero) => String(numero).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export const MENSAJES_DE_LA_CONFIG = Object.freeze({
  estado: 'El estado tiene que ser Apagado, Piloto o Público.',
  cuentas: 'Las cuentas tienen que ser Apagadas, Piloto o Públicas.',
  limites: 'Los límites no tienen un formato válido.',
  ...Object.fromEntries(Object.entries(RANGOS).map(([clave, [desde, hasta]]) =>
    [clave, `El límite tiene que ser un número entero entre ${conMiles(desde)} y ${conMiles(hasta)}.`]))
});

const esObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);

// Solo las claves propias: nada heredado de un prototipo
const leer = (objeto, clave) => (esObjeto(objeto) && Object.hasOwn(objeto, clave) ? objeto[clave] : undefined);

// Un texto recortado de 1 a `tope` caracteres (contados con Array.from, como el varchar de la base), o null
const textoEntre1Y = (valor, tope) => {
  if (typeof valor !== 'string') return null;
  const texto = valor.trim();
  const largo = Array.from(texto).length;
  return largo >= 1 && largo <= tope ? texto : null;
};

// Un entero positivo de JSON: un número, nunca un texto ('52' es un tipo mal)
const esEnteroPositivo = (valor) => Number.isSafeInteger(valor) && valor > 0;

const PERSONA = /^[0-9a-f]{32}$/;

const rechazo = (campo, mensaje) => ({ ok: false, campo, mensaje });

// Un turno de la memoria, `{ pregunta, respuesta, dataset_id }`, o null si está mal. Sale solo con esas tres claves; un
// dataset_id que no llegó es null (el navegador lo puede perder: JSON.stringify saca una clave con undefined)
const turnoDeMemoria = (valor) => {
  if (!esObjeto(valor)) return null;
  const pregunta = textoEntre1Y(leer(valor, 'pregunta'), TOPES_DEL_PEDIDO.pregunta);
  const respuesta = textoEntre1Y(leer(valor, 'respuesta'), TOPES_DEL_PEDIDO.respuesta);
  const datasetId = leer(valor, 'dataset_id') ?? null;
  if (pregunta === null || respuesta === null || (datasetId !== null && !esEnteroPositivo(datasetId))) return null;
  return { pregunta, respuesta, dataset_id: datasetId };
};

/**
 * El cuerpo de POST /api/datito/preguntar (spec 2.2), con las claves de la API: `pregunta`, `memoria` (lista de 0 a 3 turnos
 * `{ pregunta, respuesta, dataset_id }`), `dataset_id` (el alcance, opcional) y `persona`. Valida en ese orden y da el primer
 * error. Devuelve `{ ok: true, pedido: { pregunta, memoria, datasetId, persona } }`: los textos recortados; `memoria`, una lista
 * (vacía si no llegó o llegó null) de turnos `{ pregunta, respuesta, dataset_id }`, que quedan con las claves de la API porque
 * así los recibe el modelo y así los lee el buscador; `datasetId`, un entero positivo o null.
 * Que el dataset del alcance exista y esté activo lo mira el controlador (404); esto solo mira el tipo (400).
 */
export const validarPedido = (cuerpo) => {
  const pregunta = textoEntre1Y(leer(cuerpo, 'pregunta'), TOPES_DEL_PEDIDO.pregunta);
  if (pregunta === null) return rechazo('pregunta', MENSAJES_DEL_PEDIDO.pregunta);

  const memoriaRecibida = leer(cuerpo, 'memoria') ?? [];
  if (!Array.isArray(memoriaRecibida) || memoriaRecibida.length > TOPES_DEL_PEDIDO.memoria) {
    return rechazo('memoria', MENSAJES_DEL_PEDIDO.memoria);
  }
  const memoria = memoriaRecibida.map(turnoDeMemoria);
  if (memoria.includes(null)) return rechazo('memoria', MENSAJES_DEL_PEDIDO.memoria);

  const datasetId = leer(cuerpo, 'dataset_id') ?? null;
  if (datasetId !== null && !esEnteroPositivo(datasetId)) return rechazo('dataset_id', MENSAJES_DEL_PEDIDO.dataset_id);

  const persona = leer(cuerpo, 'persona');
  if (typeof persona !== 'string' || !PERSONA.test(persona)) return rechazo('persona', MENSAJES_DEL_PEDIDO.persona);

  return { ok: true, pedido: { pregunta, memoria, datasetId, persona } };
};

/**
 * El cuerpo de PUT /api/datito/config (spec 7): `{ estado?, cuentas?, limites?: { persona_hora?, conexion_hora?, sitio_dia? } }`,
 * con la misma forma que devuelve el GET. Una clave que no llega no se cambia (tampoco cada límite por separado); una que llega
 * con null u otro tipo es un error. Devuelve `{ ok: true, cambios }` con solo lo que llegó: `cambios.estado`, de ESTADOS;
 * `cambios.cuentas`, de ESTADOS_DE_CUENTAS (spec 2026-12-01, 4.2: la pestaña de la entrega 1 no las manda y no las toca); y
 * `cambios.limites`, enteros en RANGOS (sin la clave si no llegó ninguno). Lo que no es un objeto, o las claves de más, no
 * cambian nada. Valida en ese orden; el campo de un límite mal es su clave ('persona_hora').
 */
export const validarCambioDeConfig = (cuerpo) => {
  const cambios = {};
  if (leer(cuerpo, 'estado') !== undefined) {
    const estado = leer(cuerpo, 'estado');
    if (!ESTADOS.includes(estado)) return rechazo('estado', MENSAJES_DE_LA_CONFIG.estado);
    cambios.estado = estado;
  }
  if (leer(cuerpo, 'cuentas') !== undefined) {
    const cuentas = leer(cuerpo, 'cuentas');
    if (!ESTADOS_DE_CUENTAS.includes(cuentas)) return rechazo('cuentas', MENSAJES_DE_LA_CONFIG.cuentas);
    cambios.cuentas = cuentas;
  }
  if (leer(cuerpo, 'limites') !== undefined) {
    const limitesRecibidos = leer(cuerpo, 'limites');
    if (!esObjeto(limitesRecibidos)) return rechazo('limites', MENSAJES_DE_LA_CONFIG.limites);
    const limites = {};
    for (const [clave, [desde, hasta]] of Object.entries(RANGOS)) {
      const valor = leer(limitesRecibidos, clave);
      if (valor === undefined) continue;
      if (!Number.isInteger(valor) || valor < desde || valor > hasta) return rechazo(clave, MENSAJES_DE_LA_CONFIG[clave]);
      limites[clave] = valor;
    }
    if (Object.keys(limites).length > 0) cambios.limites = limites;
  }
  return { ok: true, cambios };
};

/**
 * Si Datito está disponible para quien mira (spec 2.1): nunca sin la clave de la API; en `publico`, para todos; en `piloto`,
 * solo para una sesión de administración; apagado (o un estado desconocido), para nadie. Solo el true literal cuenta.
 */
export const disponible = ({ estado, hayClave, esAdmin } = {}) => {
  if (hayClave !== true) return false;
  if (estado === 'publico') return true;
  return estado === 'piloto' && esAdmin === true;
};

/**
 * Si las cuentas están disponibles para quien mira (spec 2026-12-01-datito-fichas-y-cuentas, 3.1): solo si Datito lo está
 * (`disponible`) y, además, las cuentas están en `publicas`, o en `piloto` con una sesión de administración. Con Datito en
 * piloto y las cuentas en públicas valen como piloto: Datito ya es solo para administración. Unas cuentas desconocidas son
 * apagadas; solo el true literal cuenta.
 */
export const cuentasDisponibles = ({ estado, cuentas, hayClave, esAdmin } = {}) => {
  if (disponible({ estado, hayClave, esAdmin }) !== true) return false;
  return cuentas === 'publicas' || (cuentas === 'piloto' && esAdmin === true);
};

// Datos personales (spec 5)

export const TAPADO = '[dato tapado]';

// Un correo: algo@dominio.tld, con un dominio de nivel superior de 2 o más letras (no se come el punto final de una oración)
const CORREO = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu;
// Una tira de números unidos por espacios (también el duro), puntos, guiones (también los largos, – y —, que pone el corrector
// de un teléfono) o paréntesis (de 1 a 3 de esos caracteres entre grupo y grupo), con el + o el paréntesis de adelante y el
// paréntesis de atrás, que se tapan solo si son del número. La barra no une: 13/11/2026 son tres números chicos
const TIRA = /(\+?\(?)([0-9]+(?:[ \t .\-–—()]{1,3}[0-9]+)*)(\)?)/g;
const ANIO = /^(19|20)[0-9]{2}$/;
const FECHA_DIA_PRIMERO = /^([0-9]{1,2})([-.])([0-9]{1,2})\2[0-9]{4}$/;
const FECHA_ANIO_PRIMERO = /^[0-9]{4}([-.])([0-9]{1,2})\1([0-9]{1,2})$/;
const MINIMO_DE_DIGITOS = 7;

const esDiaYMes = (dia, mes) => Number(dia) >= 1 && Number(dia) <= 31 && Number(mes) >= 1 && Number(mes) <= 12;

// 13-11-2026, 13.11.2026 o 2026-11-13
const esFecha = (tramo) => {
  const diaPrimero = tramo.match(FECHA_DIA_PRIMERO);
  if (diaPrimero) return esDiaYMes(diaPrimero[1], diaPrimero[3]);
  const anioPrimero = tramo.match(FECHA_ANIO_PRIMERO);
  return Boolean(anioPrimero) && esDiaYMes(anioPrimero[3], anioPrimero[2]);
};

const grupos = (tramo) => tramo.split(/[^0-9]+/);

// Se tapa un tramo de 7 o más dígitos, salvo una fecha o una lista de años (2020-2025)
const seTapa = (tramo) => tramo.replace(/[^0-9]/g, '').length >= MINIMO_DE_DIGITOS && !esFecha(tramo)
  && !grupos(tramo).every((grupo) => ANIO.test(grupo));

// Paréntesis que abren menos los que cierran
const balance = (texto) => (texto.match(/\(/g) ?? []).length - (texto.match(/\)/g) ?? []).length;

// Los tramos de una tira, alternados con sus separadores: los años que la abren se separan por un espacio del resto ('en 2025
// 444 personas' son dos números, y '2025 30123456' tapa solo el segundo). Solo los del principio: un teléfono puede terminar en
// algo que parece un año ('297 444 2025') y se tapa entero
const tramosDe = (nucleo) => {
  const partes = nucleo.split(/([^0-9]+)/);
  const tramos = [];
  let actual = partes[0];
  for (let i = 1; i < partes.length; i += 2) {
    const [anterior, separador, siguiente] = [partes[i - 1], partes[i], partes[i + 1]];
    // actual === anterior: el tramo, hasta acá, es solo ese grupo (el primero de la tira o uno que sigue a años ya separados)
    if (/\s/.test(separador) && actual === anterior && ANIO.test(anterior)) {
      tramos.push(actual, separador);
      actual = siguiente;
    } else {
      actual += separador + siguiente;
    }
  }
  tramos.push(actual);
  return tramos;
};

const taparTira = (tira, prefijo, nucleo, sufijo) => {
  const tramos = tramosDe(nucleo);
  const ultimo = tramos.length - 1;
  return tramos.map((tramo, i) => {
    const adelante = i === 0 ? prefijo : '';
    const atras = i === ultimo ? sufijo : '';
    if (i % 2 === 1 || !seTapa(tramo)) return adelante + tramo + atras;
    // El + va con el número; el paréntesis de adelante, solo si el número cierra uno sin abrirlo ('(0297) 444-5555'); el de
    // atrás, solo si el número (con lo de adelante) abre uno sin cerrarlo. Si no, quedan afuera: '(444-5555)' da '([dato tapado])'
    const queda = adelante.includes('(') && balance(tramo) >= 0 ? adelante : '';
    const tapado = (queda === '' ? adelante : '') + tramo;
    const cierra = atras === ')' && balance(tapado) > 0;
    return queda + TAPADO + (cierra ? '' : atras);
  }).join('');
};

/**
 * Tapa con '[dato tapado]' (spec 5) los correos y los números de 7 o más dígitos, con o sin puntos, guiones (cortos o largos),
 * espacios o paréntesis: el DNI (7 u 8), el CUIL y el CUIT (11), los teléfonos (8 o más) y cualquier otro. Un año, un número de línea,
 * una fecha (13/11/2026, 13-11-2026, 2026-11-13) o una lista de años (2020-2025) no se tapan. Volver a tapar lo tapado no
 * cambia nada. Lo que no es un texto da ''.
 */
export const taparDatosPersonales = (texto) => {
  if (typeof texto !== 'string') return '';
  return texto.replace(CORREO, TAPADO).replace(TIRA, taparTira);
};

// Ventanas de los cupos (spec 4): la hora del reloj de Argentina, de :00 a :59, y el día de Argentina

export const ventanaDeHora = (ahora) => ahora.slice(0, 13);
export const ventanaDeDia = (ahora) => ahora.slice(0, 10);

// La hora en punto en que vuelve el cupo de la hora: la siguiente ('23:40' → '00:00')
export const vueltaA = (ahora) => `${String((Number(ahora.slice(11, 13)) + 1) % 24).padStart(2, '0')}:00`;

// HMAC-SHA256 en hex (64 caracteres): los hashes de la persona y de la conexión (con JWT_SECRET) y los de la marca
export const hashDe = (texto, secreto) => crypto.createHmac('sha256', secreto).update(texto).digest('hex');

// La marca de «¿Te sirvió?» (spec 6)

const VIGENCIA_DE_LA_MARCA = 2 * 60 * 60;
const AHORA = /^([0-9]{4})-([0-9]{2})-([0-9]{2}) ([0-9]{2}):([0-9]{2}):([0-9]{2})$/;
const MARCA = /^([A-Za-z0-9_-]{1,400})\.([0-9a-f]{64})$/;

// Los segundos de un 'AAAA-MM-DD HH:MM:SS' que existe, o null. Date.UTC sobre las partes del texto es aritmética de
// calendario: no lee el reloj ni la zona de la máquina. Las dos horas que se restan son de Argentina, que no tiene horario de
// verano, así que la resta da los segundos reales. Que el texto vuelva igual descarta un 31/11 o un 24:00:00
const segundosDe = (ahora) => {
  const partes = typeof ahora === 'string' ? ahora.match(AHORA) : null;
  if (!partes) return null;
  const [anio, mes, dia, hora, minuto, segundo] = partes.slice(1).map(Number);
  const milisegundos = Date.UTC(anio, mes - 1, dia, hora, minuto, segundo);
  if (new Date(milisegundos).toISOString().slice(0, 19).replace('T', ' ') !== ahora) return null;
  return milisegundos / 1000;
};

// La pregunta se recorta y se tapa acá, en las dos puntas: da lo mismo pasar la original o la ya tapada (tapar es idempotente)
const preguntaNormalizada = (pregunta) => taparDatosPersonales(pregunta.trim());

// Dominios separados con el mismo secreto: JWT_SECRET firma los JWT de las sesiones (HS256), así que un HMAC sin prefijo de un
// texto que elige el cliente sería un oráculo de firmas. La firma de la marca es el HMAC de «marca:» + la carga + «.» + el HMAC
// de «pregunta:» + la pregunta: cubre la pregunta sin llevarla (Ruling 45: la marca no lleva ningún hash de un texto del
// cliente). La clave del voto, «voto:» + la marca. Nadie tiene que sacar los prefijos
const hashDeLaPregunta = (pregunta, secreto) => hashDe(`pregunta:${preguntaNormalizada(pregunta)}`, secreto);
const firmaDe = (carga, pregunta, secreto) => hashDe(`marca:${carga}.${hashDeLaPregunta(pregunta, secreto)}`, secreto);

const igualesEnTiempoConstante = (a, b) => crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));

/**
 * La marca firmada de una respuesta (spec 6), que /preguntar devuelve como `respuesta_id`: base64url del JSON
 * `{ h: ahora, d: datasetId }`, un punto y la firma (HMAC con el secreto, JWT_SECRET) de la carga y de la pregunta recortada y
 * tapada. Lleva la hora y el dataset (o null): ni la pregunta ni un hash de ella (Ruling 45).
 */
export const firmarRespuesta = ({ ahora, datasetId, pregunta }, secreto) => {
  const carga = Buffer.from(JSON.stringify({ h: ahora, d: datasetId ?? null })).toString('base64url');
  return `${carga}.${firmaDe(carga, pregunta, secreto)}`;
};

// La carga de una marca ya firmada, o null si no tiene la forma de firmarRespuesta: exactamente la hora y el dataset
const leerCarga = (carga) => {
  let datos;
  try {
    datos = JSON.parse(Buffer.from(carga, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!esObjeto(datos) || Object.keys(datos).length !== 2) return null;
  const { h, d } = datos;
  if (segundosDe(h) === null || !Object.hasOwn(datos, 'd') || !(d === null || esEnteroPositivo(d))) return null;
  return { h, d };
};

/**
 * Verifica la marca de «¿Te sirvió?» (spec 6): la firma, recalculada con la pregunta que llega (recortada y tapada, como al
 * firmar) y comparada a tiempo constante; la forma de la carga; y que `ahora` esté entre la hora de la marca y 2 horas
 * después, justas. Devuelve `{ ok: true, datasetId, clave }`, con `clave` el hash de la marca para el voto único, o
 * `{ ok: false }`. Nunca tira.
 */
export const verificarRespuesta = ({ marca, pregunta, ahora, secreto } = {}) => {
  const partes = typeof marca === 'string' ? marca.match(MARCA) : null;
  if (!partes || typeof pregunta !== 'string' || typeof secreto !== 'string') return { ok: false };
  const [, carga, firma] = partes;
  if (!igualesEnTiempoConstante(firmaDe(carga, pregunta, secreto), firma)) return { ok: false };
  const datos = leerCarga(carga);
  if (datos === null) return { ok: false };
  const ahoraEnSegundos = segundosDe(ahora);
  if (ahoraEnSegundos === null) return { ok: false };
  const pasaron = ahoraEnSegundos - segundosDe(datos.h);
  if (pasaron < 0 || pasaron > VIGENCIA_DE_LA_MARCA) return { ok: false };
  return { ok: true, datasetId: datos.d, clave: hashDe(`voto:${marca}`, secreto) };
};

// El gasto (spec 4): los precios de Claude Haiku 5.5, en USD por millón de tokens

export const PRECIOS_POR_MILLON = Object.freeze({ entrada: 0.10, salida: 0.50, cache_escritura: 0.125, cache_lectura: 0.01 });

// Los tokens de un campo: las sumas de la base llegan como texto; lo que falta o no es un número, 0
const tokens = (uso, clave) => {
  const valor = Number(leer(uso, clave) ?? 0);
  return Number.isFinite(valor) ? valor : 0;
};

/**
 * El gasto estimado en USD, sin redondear ni impuestos, de un uso con las columnas de `datito_uso` (`tokens_entrada`,
 * `tokens_salida`, `tokens_cache_escritura` y `tokens_cache_lectura`).
 */
export const gastoEstimado = (uso) => (tokens(uso, 'tokens_entrada') * PRECIOS_POR_MILLON.entrada
  + tokens(uso, 'tokens_salida') * PRECIOS_POR_MILLON.salida
  + tokens(uso, 'tokens_cache_escritura') * PRECIOS_POR_MILLON.cache_escritura
  + tokens(uso, 'tokens_cache_lectura') * PRECIOS_POR_MILLON.cache_lectura) / 1_000_000;

// Los textos fijos (spec 1 y 2.4): los arma el servidor, nunca el modelo

// 'a las 16:00', pero 'a la 01:00'
const aLaHora = (hora) => `${String(hora).startsWith('01:') ? 'a la' : 'a las'} ${hora}`;
// 'A', 'A o B', 'A, B o C'
const listaConO = (lista) => (lista.length < 2 ? lista.join('') : `${lista.slice(0, -1).join(', ')} o ${lista.at(-1)}`);

// Cada texto, tal cual la spec. Los que llevan datos son funciones: el singular de una pregunta y de la una lo arma el servidor
export const TEXTOS = Object.freeze({
  no_esta: 'No encontré ese dato en el portal.',
  no_esta_alcance: 'No encontré ese dato en este dataset.',
  publicar: '¿Querés que se publique? Contale al equipo de Datos Públicos qué dato te falta.',
  fuera_de_tema: 'Con eso no te puedo ayudar. No tomo reclamos ni trámites: para eso están los canales de atención de la '
    + 'Municipalidad. Te puedo decir en qué dataset está un dato y qué dicen sus archivos.',
  cuenta: 'Todavía no hago cuentas: eso llega pronto. Te muestro el dataset y su archivo para que la hagas.',
  sin_contexto: 'Me falta una parte de la pregunta. Me acuerdo solo de las últimas 3 preguntas mientras esto esté abierto: '
    + 'preguntame de nuevo con todas las palabras.',
  respaldo: 'Esto es lo que encontré, sin poder leerlo en detalle:',
  no_disponible: 'Datito no puede responder ahora. Probá más tarde o usá el buscador de Datasets.',
  archivo_no_legible: ({ nombre }) => `No pude abrir el archivo «${nombre}»: es muy grande o el portal no respondió. `
    + 'Te dejo el enlace para bajarlo.',
  // Un dataset sin ningún archivo legible (Ruling 11): «archivo no legible» nombra un archivo que acá no hay
  sin_archivo: 'Este dataset no tiene un archivo que yo pueda abrir. Te dejo el enlace al portal.',
  // Lo que acompaña a un no_esta (Ruling 40): el título de los parecidos (con alcance, se buscaron en todo el portal) y el
  // botón que suelta el alcance
  parecidos: 'Lo más parecido',
  parecidos_en_el_portal: 'Lo más parecido en el portal',
  soltar: 'Preguntar de cualquier cosa',
  cupo_persona: ({ limite, hora }) => `Llegaste ${Number(limite) === 1 ? 'a la única pregunta' : `a las ${limite} preguntas`} `
    + `de esta hora. Datito vuelve ${aLaHora(hora)}. Mientras tanto, el buscador de Datasets sigue andando.`,
  cupo_conexion: ({ hora }) => `Desde esta conexión ya se hicieron muchas preguntas en esta hora. Probá ${aLaHora(hora)}.`,
  cupo_sitio: 'Datito ya respondió muchas preguntas hoy. Volvé mañana.',
  quedan: ({ n }) => (Number(n) === 1 ? 'Te queda 1 pregunta en esta hora.' : `Te quedan ${n} preguntas en esta hora.`),
  // Las cuentas (spec 2026-12-01-datito-fichas-y-cuentas, sección 1): sin ficha revisada, ninguna fila que cumpla, un archivo
  // cortado por filas y una columna que «se filtra siempre» sin un valor en la pregunta (los valores los da la cuenta)
  sin_ficha: 'Todavía no puedo hacer cuentas con este archivo: falta revisarlo. Te muestro el dataset y su archivo.',
  ninguna_fila: 'No encontré filas que cumplan eso en este archivo.',
  archivo_grande: 'Este archivo es más grande de lo que puedo sumar entero. Te muestro el dataset y su archivo.',
  falta_filtro: ({ columna, valores }) => {
    const lista = (Array.isArray(valores) ? valores : []).map(String);
    const nombrados = lista.length > 5 ? `${lista.slice(0, 5).join(', ')}, entre otros` : listaConO(lista);
    return `Para esa cuenta necesito saber ${columna ?? ''}.${nombrados === '' ? '' : ` Puede ser: ${nombrados}.`}`;
  }
});

/**
 * El texto fijo de una clave de TEXTOS, con sus datos: `archivo_no_legible` ({ nombre }), `cupo_persona` ({ limite, hora }),
 * `cupo_conexion` ({ hora }), `quedan` ({ n }) y `falta_filtro` ({ columna, valores }: nombra hasta 5 valores y, con más,
 * «entre otros»). Una clave que no existe tira: es un error del código, no de quien pregunta.
 */
export const textoDe = (clave, datos = {}) => {
  if (!Object.hasOwn(TEXTOS, clave)) throw new Error(`Datito no tiene el texto «${clave}»`);
  const texto = TEXTOS[clave];
  return typeof texto === 'function' ? texto(datos ?? {}) : texto;
};

// El buscador (spec 2.3, paso 4): el BM25 que se midió en la prueba de viabilidad (23 de 30 preguntas sin sinónimos; 28 de 30
// con los sinónimos, el prefijo y el desempate), pasado de la maqueta. Los pesos por campo se dan repitiendo el texto: título
// ×3, etiquetas ×2 y grupos, descripción y nombres de los recursos ×1. Las palabras de la pregunta se normalizan, se sacan las
// vacías y se recortan igual que las del catálogo. Todo va en Map y Set: una palabra como «constructor» no lee el prototipo

// Las palabras vacías de la prueba de viabilidad, tal cual
const VACIAS = new Set(('a al algo como con cual cuales cuando cuanta cuantas cuanto cuantos de del donde el en es esta estan '
  + 'este hay la las lo los me mi mis o para por puedo que quien se ser sobre su sus un una uno unos y ya ver veo dato datos '
  + 'consultar consulto saber busco buscar tienen tiene hace ciudad comodoro rivadavia municipio municipal municipales').split(' '));

/**
 * Los sinónimos de la prueba de viabilidad (armados a mano: es una lista optimista, que se ajusta con lo que falla). La clave
 * es una palabra de la pregunta ya normalizada; el valor, las palabras que suma a la búsqueda, que pasan por el mismo recorte.
 * Viven en el código, no en la base (spec, no objetivos).
 */
export const SINONIMOS = Object.freeze({
  colectivo: 'transporte publico', colectivos: 'transporte publico', bondi: 'transporte publico paradas',
  omnibus: 'transporte publico', intendente: 'funcionarios intendencia', salita: 'centros salud', plata: 'presupuesto gasto',
  cobra: 'escala salarial sueldos', gana: 'escala salarial sueldos', sueldo: 'escala salarial', multas: 'infracciones',
  accidentes: 'siniestros', habitantes: 'poblacion', plazas: 'espacios verdes', reciclar: 'residuos reciclaje',
  licitaciones: 'contrataciones obra', comisarias: 'seguridad fuerzas', cajeros: 'sucursales bancarias',
  discapacidad: 'movilidad reducida', castrar: 'castraciones', perro: 'animales', turistas: 'turismo', gano: 'resultados',
  instituciones: 'clubes', deportivas: 'deportes infraestructura deportiva'
});

// Por debajo, un dataset no se parece lo suficiente a la pregunta
export const UMBRAL = 3;

// Cuántos trae el buscador para los candidatos, cuántos candidatos van al modelo y cuántas filas se buscan en el archivo
export const TOPES_DE_LA_BUSQUEDA = Object.freeze({ delBuscador: 5, candidatos: 8, filas: 20 });
// Los turnos de la memoria que dan candidatos: los mismos que acepta el pedido
const TOPES_DE_LA_MEMORIA = TOPES_DEL_PEDIDO.memoria;

const K1 = 1.2;
const B = 0.75;
// El prefijo de rescate: una palabra de la pregunta de 5 letras o más (ya recortada) que no está en ningún dataset busca las
// del índice que empiezan con ella, a mitad de peso («hotel» y «hoteles» encuentran «hotelería»)
const PREFIJO_DESDE = 5;
const PESO_DEL_PREFIJO = 0.5;
// La palabra que falta: desde 3 letras («gas»), y no falta si el índice tiene una raíz de 4 letras o más con la que empieza
// («gastan» y «gast», de «gasto»)
const FALTA_DESDE = 3;
const RAIZ_DESDE = 4;
// Verbos y palabras comunes que no se nombran como lo que falta (para buscar siguen contando). Es un parche de la maqueta: sin
// él, «cuántos turistas vienen» decía que faltaba «vienen»
const NO_SE_NOMBRAN = new Set(('abre abren anda andan cobran cuesta cuestan cierra cierran existe existen funciona funcionan '
  + 'gasta gastan ir llega llegan pasa pasan puede pueden queda quedan sale salen tener tengo va van viene vienen vino usa usan '
  + 'encuentro encontrar conseguir consigo mirar bajar descargar informacion listado lista cantidad total').split(' '));

// Las marcas que deja la descomposición NFD (tildes, diéresis, la virgulilla de la ñ)
const MARCAS = /[\u0300-\u036f]/g;

// Minúsculas y sin tildes (la ñ queda n), sin tirar con lo que no es un texto
const sinTildes = (texto) => String(texto ?? '').toLowerCase().normalize('NFD').replace(MARCAS, '');

// Las palabras de un texto: [a-z0-9]+, en minúsculas y sin tildes
const palabrasDe = (texto) => sinTildes(texto).match(/[a-z0-9]+/g) ?? [];

// El recorte de la prueba: el plural y la vocal final
const recortar = (palabra) => {
  let p = palabra;
  if (p.length > 4 && p.endsWith('es')) p = p.slice(0, -2);
  else if (p.length > 3 && p.endsWith('s')) p = p.slice(0, -1);
  if (p.length > 4 && 'aoe'.includes(p.at(-1))) p = p.slice(0, -1);
  return p;
};

const esUtil = (palabra) => !VACIAS.has(palabra) && palabra.length > 1;

// Los términos de un texto: sin las palabras vacías ni las de una letra, recortados
const terminosDe = (texto) => palabrasDe(texto).filter(esUtil).map(recortar);

const esSinonimo = (palabra) => Object.hasOwn(SINONIMOS, palabra);

// Solo los textos de una lista (las etiquetas y los grupos son textos; lo demás no se indexa)
const textosDe = (lista) => (Array.isArray(lista) ? lista.filter((x) => typeof x === 'string') : []);
const soloTexto = (valor) => (typeof valor === 'string' ? valor : '');

// El texto de un dataset con los pesos por campo
const textoDelDataset = (dataset) => {
  const titulo = soloTexto(dataset.titulo);
  const etiquetas = textosDe(dataset.etiquetas).join(', ');
  const recursos = (Array.isArray(dataset.recursos) ? dataset.recursos : []).map((r) => soloTexto(esObjeto(r) ? r.nombre : ''));
  return [titulo, titulo, titulo, etiquetas, etiquetas, textosDe(dataset.grupos).join(', '), soloTexto(dataset.descripcion),
    ...recursos].join(' ');
};

/**
 * El índice del buscador sobre el catálogo (spec 3): `{ docs: [{ id, titulo, largo, tf: Map }], df: Map, n, promedio,
 * vocabulario }`. Puro: se arma de nuevo con cada catálogo. Lo que no es un dataset (sin un objeto) se saltea.
 */
export const armarIndice = (catalogo) => {
  const docs = (Array.isArray(catalogo) ? catalogo : []).filter(esObjeto).map((dataset) => {
    const terminos = terminosDe(textoDelDataset(dataset));
    const tf = new Map();
    for (const t of terminos) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { id: dataset.id, titulo: soloTexto(dataset.titulo), largo: terminos.length, tf };
  });
  const df = new Map();
  for (const doc of docs) for (const t of doc.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const total = docs.reduce((suma, doc) => suma + doc.largo, 0);
  return { docs, df, n: docs.length, promedio: docs.length > 0 ? total / docs.length : 0, vocabulario: [...df.keys()] };
};

// Las palabras del índice que empiezan con el término, solo si el término no está en ningún dataset (si está, manda él)
const porPrefijo = (indice, termino) => (termino.length < PREFIJO_DESDE || indice.df.has(termino)
  ? [] : indice.vocabulario.filter((v) => v.startsWith(termino)));

// ¿Hay en el índice una palabra de RAIZ_DESDE letras o más, más corta que el término, con la que el término empiece?
const tieneRaiz = (indice, termino) => indice.vocabulario
  .some((v) => v.length >= RAIZ_DESDE && v.length < termino.length && termino.startsWith(v));

const puntajeDe = (indice, doc, termino, peso) => {
  const f = doc.tf.get(termino);
  if (!f) return 0;
  const df = indice.df.get(termino);
  const idf = Math.log(1 + (indice.n - df + 0.5) / (df + 0.5));
  const largo = indice.promedio > 0 ? doc.largo / indice.promedio : 1;
  return peso * idf * f * (K1 + 1) / (f + K1 * (1 - B + B * largo));
};

// Un índice que no salió de armarIndice se lee como vacío
const indiceUsable = (indice) => (esObjeto(indice) && Array.isArray(indice.docs) && indice.df instanceof Map
  ? indice : armarIndice([]));

/**
 * Los datasets que más se parecen al texto (spec 2.3, paso 4): `[{ id, puntaje }]`, de mayor a menor, solo los que llegan a
 * UMBRAL, hasta `n`. Suma los términos de los sinónimos y, para las palabras de la pregunta (no las de un sinónimo, que con
 * «público» traían «publicidad»), el prefijo de rescate. A igual puntaje, por título.
 */
export const buscar = (indice, texto, n = TOPES_DE_LA_BUSQUEDA.delBuscador) => {
  const usable = indiceUsable(indice);
  const palabras = palabrasDe(typeof texto === 'string' ? texto : '');
  const terminos = palabras.filter(esUtil).map(recortar);
  const deSinonimos = palabras.filter(esSinonimo).flatMap((p) => terminosDe(SINONIMOS[p]));
  const unicos = new Set([...terminos, ...deSinonimos]);
  if (unicos.size === 0) return [];

  const conPeso = [...unicos].map((t) => [t, 1]);
  const porPrefijos = new Set();
  for (const t of terminos) {
    for (const v of porPrefijo(usable, t)) {
      if (!unicos.has(v) && !porPrefijos.has(v)) {
        porPrefijos.add(v);
        conPeso.push([v, PESO_DEL_PREFIJO]);
      }
    }
  }

  return usable.docs
    .map((doc) => ({ doc, puntaje: conPeso.reduce((suma, [t, peso]) => suma + puntajeDe(usable, doc, t, peso), 0) }))
    .filter((r) => r.puntaje >= UMBRAL)
    .sort((a, b) => b.puntaje - a.puntaje || a.doc.titulo.localeCompare(b.doc.titulo, 'es') || a.doc.id - b.doc.id)
    .slice(0, Math.max(0, n))
    .map((r) => ({ id: r.doc.id, puntaje: r.puntaje }));
};

/**
 * Las palabras de la pregunta que no están en ningún dataset (como las escribió la persona, en minúsculas y sin tildes, sin
 * repetir): ni enteras, ni por prefijo, ni por una raíz del índice. No se nombran las vacías, las de menos de 3 letras, los
 * números, las que cubre un sinónimo ni las de NO_SE_NOMBRAN. En la maqueta daba el caso «no está»; acá es una pista: quien
 * decide `no_esta` es el modelo.
 */
export const palabrasQueFaltan = (indice, texto) => {
  const usable = indiceUsable(indice);
  const faltan = [];
  for (const p of palabrasDe(typeof texto === 'string' ? texto : '').filter(esUtil)) {
    if (p.length < FALTA_DESDE || /^[0-9]+$/.test(p) || NO_SE_NOMBRAN.has(p) || esSinonimo(p)) continue;
    const t = recortar(p);
    if (usable.df.has(t) || porPrefijo(usable, t).length > 0 || tieneRaiz(usable, t)) continue;
    if (!faltan.includes(p)) faltan.push(p);
  }
  return faltan;
};

/**
 * Los candidatos que van al modelo (spec 2.3, paso 4), ids de datasets sin repetir. Con alcance (`datasetId`), solo ese, si
 * está en el catálogo. Si no, los `dataset_id` de la memoria que están en el catálogo, en su orden (así una repregunta encuentra
 * el dataset de la charla aunque el buscador no lo traiga), y después los del buscador (hasta 5), hasta 8 en total.
 */
export const candidatos = (opciones) => {
  const { indice, catalogo, pregunta, memoria, datasetId } = opciones ?? {};
  const existen = new Set((Array.isArray(catalogo) ? catalogo : []).filter(esObjeto).map((d) => d.id));
  if (datasetId !== null && datasetId !== undefined) return existen.has(datasetId) ? [datasetId] : [];
  // Los 3 turnos de la memoria (Ruling 19): un pedido válido no trae más, pero esto no depende de eso
  const deLaMemoria = (Array.isArray(memoria) ? memoria.slice(0, TOPES_DE_LA_MEMORIA) : []).map((turno) => leer(turno, 'dataset_id'))
    .filter((id) => id !== null && id !== undefined && existen.has(id));
  const delBuscador = buscar(indice, pregunta, TOPES_DE_LA_BUSQUEDA.delBuscador).map((r) => r.id);
  return [...new Set([...deLaMemoria, ...delBuscador])].slice(0, TOPES_DE_LA_BUSQUEDA.candidatos);
};

// El archivo (spec 3)

// Los formatos que el RPAD sabe leer. Un GeoJSON puede venir dentro de un zip: lo resuelve la lectura
export const FORMATOS_LEGIBLES = Object.freeze(['CSV', 'XLSX', 'GEOJSON']);

// Si un recurso del catálogo tiene un formato legible (sin importar mayúsculas ni espacios)
export const esLegible = (recurso) => esObjeto(recurso)
  && FORMATOS_LEGIBLES.includes(String(recurso.formato ?? '').trim().toUpperCase());

/**
 * El nombre de un archivo del catálogo para mostrarlo (la pestaña de las fichas, «Lo que falló»): el del portal o, si no
 * tiene (Ruling 44 de la entrega 1), su formato («CSV»); null si no tiene ninguno de los dos.
 */
export const nombreDelArchivo = (recurso) => {
  if (!esObjeto(recurso)) return null;
  const deTexto = (valor) => (typeof valor === 'string' ? valor.trim() : '');
  return deTexto(recurso.nombre) || deTexto(recurso.formato) || null;
};

// Un año en el nombre de un archivo: 19xx o 20xx, sin otra cifra pegada (el «2025» de «120250» no es un año)
const ANIOS_DEL_NOMBRE = /(?<!\d)(19|20)\d\d(?!\d)/g;

/** El año más nuevo que dice el nombre de un archivo («Elecciones 1995 y 2023», 2023), o null si no dice ninguno. */
export const anioDelNombre = (nombre) => {
  if (typeof nombre !== 'string') return null;
  let mayor = null;
  for (const [anio] of nombre.matchAll(ANIOS_DEL_NOMBRE)) mayor = Math.max(mayor ?? 0, Number(anio));
  return mayor;
};

// La fecha de carga para ordenar: sin fecha, la más vieja
const fechaDeCarga = (recurso) => (typeof recurso.cargado === 'string' ? recurso.cargado : '');

/**
 * El orden de los archivos de un dataset, el más nuevo primero (spec 2026-12-01-datito-fichas-y-cuentas, sección 7), para
 * `sort` (que es estable): por el día de carga en el portal (`cargado`, 'AAAA-MM-DD', comparado como texto; sin fecha, el más
 * viejo); con el mismo día, por el año más nuevo que dice el nombre (sin año, el más viejo); con el mismo, 0: el orden del
 * portal. La hora de carga no sirve: el portal sube el CSV gemelo segundos después del XLSX, y una tarde subió el listado 2021
 * de Consulados después del de 2025.
 */
export const masNuevoPrimero = (a, b) => {
  const cargaA = fechaDeCarga(a);
  const cargaB = fechaDeCarga(b);
  if (cargaA !== cargaB) return cargaA > cargaB ? -1 : 1;
  return (anioDelNombre(b.nombre) ?? 0) - (anioDelNombre(a.nombre) ?? 0);
};

/**
 * El archivo que se lee de un dataset (spec 3): con `recursoId`, ese, si está entre los recursos y es legible; si no, el
 * legible más nuevo según masNuevoPrimero (el día de carga y, con el mismo día, el año del nombre; con el mismo, el
 * primero). Sin legibles, null: no se prueba con otro.
 */
export const elegirArchivo = (recursos, recursoId = null) => {
  const legibles = (Array.isArray(recursos) ? recursos : []).filter(esLegible);
  if (recursoId !== null && recursoId !== undefined) {
    const pedido = legibles.find((r) => r.id === recursoId);
    if (pedido) return pedido;
  }
  return legibles.reduce((elegido, r) => (elegido === null || masNuevoPrimero(r, elegido) < 0 ? r : elegido), null);
};

// Las filas (spec 2.3, paso 6)

// Para comparar: sin tildes, en minúsculas y con los espacios juntados. Se hace con cada celda de hasta 20.000 filas por 30
// columnas en cada pregunta: lo que ya está en ASCII y sin espacios de más se saltea la normalización, que es lo caro. Las
// fichas (datitoFichas.js) lo usan para juntar los valores y comparar nombres
const CON_TILDES = /[^\x00-\x7f]/;
const ESPACIOS_DE_MAS = /\s\s|[^\S ]|^ | $/;
export const paraComparar = (texto) => {
  const minusculas = String(texto ?? '').toLowerCase();
  const sinMarcas = CON_TILDES.test(minusculas) ? minusculas.normalize('NFD').replace(MARCAS, '') : minusculas;
  return ESPACIOS_DE_MAS.test(sinMarcas) ? sinMarcas.replace(/\s+/g, ' ').trim() : sinMarcas;
};

/**
 * Las filas del archivo que contienen los textos de `buscar` (spec 2.3, paso 6): `[{ indice, fila }]`, con `indice` la
 * posición de la fila en `tabla.filas`. Sin tildes ni mayúsculas; cada texto se busca dentro de una celda. Primero las que
 * tienen todos los textos y después las que tienen alguno, cada grupo en el orden del archivo, hasta `tope`. Sin textos
 * (o solo vacíos), ninguna: un texto vacío estaría en todas.
 */
export const buscarFilas = (tabla, textos, tope = TOPES_DE_LA_BUSQUEDA.filas) => {
  const buscados = [...new Set((Array.isArray(textos) ? textos : []).filter((t) => typeof t === 'string').map(paraComparar))]
    .filter((t) => t !== '');
  const filas = esObjeto(tabla) && Array.isArray(tabla.filas) ? tabla.filas : [];
  const maximo = Math.max(0, tope);
  if (buscados.length === 0 || maximo === 0) return [];
  const todas = [];
  const alguna = [];
  for (let indice = 0; indice < filas.length && todas.length < maximo; indice++) {
    const fila = filas[indice];
    const celdas = (Array.isArray(fila) ? fila : []).map(paraComparar);
    const cuantos = buscados.filter((t) => celdas.some((celda) => celda.includes(t))).length;
    if (cuantos === buscados.length) todas.push({ indice, fila });
    else if (cuantos > 0 && alguna.length < maximo) alguna.push({ indice, fila });
  }
  return [...todas, ...alguna].slice(0, maximo);
};

// Las salidas del modelo (spec 2.3, pasos 5 y 7)

export const TIPOS_DE_ELECCION = Object.freeze(['filas', 'dataset', 'no_esta', 'fuera_de_tema', 'cuenta', 'sin_contexto']);
// Los tipos que muestran un dataset, y los que buscan en sus filas (cuenta lee el archivo para mostrarlo)
const TIPOS_CON_DATASET = new Set(['filas', 'dataset', 'cuenta']);
const TIPOS_QUE_BUSCAN = new Set(['filas', 'cuenta']);

export const TOPES_DE_LAS_SALIDAS = Object.freeze({ buscar: 5, largoDeBuscar: 60, texto: 700, filas: 10 });

const congelar = (valor) => {
  if (valor !== null && typeof valor === 'object') {
    for (const sub of Object.values(valor)) congelar(sub);
    Object.freeze(valor);
  }
  return valor;
};

// Los esquemas van a la salida de forma fija de la API (output_config.format, de tipo json_schema), que acepta objetos
// cerrados (additionalProperties: false, con todos los campos en required), enum, anyOf y null, y no acepta los topes de
// largo ni de cantidad (maxLength, maxItems, minimum…): los topes van en la descripción y los controla el servidor al
// validar (skill claude-api, «JSON Schema Limitations»)
export const ESQUEMA_ELEGIR = congelar({
  type: 'object',
  properties: {
    tipo: { type: 'string', enum: [...TIPOS_DE_ELECCION], description: 'Qué clase de respuesta corresponde.' },
    dataset_id: {
      anyOf: [{ type: 'integer' }, { type: 'null' }],
      description: 'El id de uno de los datasets candidatos, o null si ninguno sirve.'
    },
    recurso_id: {
      anyOf: [{ type: 'string' }, { type: 'null' }],
      description: 'El id de uno de los archivos de ese dataset, o null para el más nuevo.'
    },
    buscar: {
      type: 'array',
      items: { type: 'string' },
      description: `De 0 a ${TOPES_DE_LAS_SALIDAS.buscar} textos cortos, de hasta ${TOPES_DE_LAS_SALIDAS.largoDeBuscar} `
        + 'caracteres cada uno, para buscar en las filas del archivo.'
    },
    usa_memoria: { type: 'boolean', description: 'Si la pregunta se entendió por la charla anterior.' }
  },
  required: ['tipo', 'dataset_id', 'recurso_id', 'buscar', 'usa_memoria'],
  additionalProperties: false
});

export const ESQUEMA_REDACTAR = congelar({
  type: 'object',
  properties: {
    texto: { type: 'string', description: `La respuesta, de hasta ${TOPES_DE_LAS_SALIDAS.texto} caracteres.` },
    filas: {
      type: 'array',
      items: { type: 'integer' },
      description: `Los índices de las filas recibidas que usó la respuesta, hasta ${TOPES_DE_LAS_SALIDAS.filas}.`
    }
  },
  required: ['texto', 'filas'],
  additionalProperties: false
});

// Los largos de los textos de una ficha, en caracteres (Array.from, como la pestaña), y las reglas de «Filas que no entran» por
// tabla (spec 2026-12-01-datito-fichas-y-cuentas, 6.2). Viven acá y datitoFichas.js los vuelve a exportar: validarPropuesta
// los usa, y este archivo no importa de datitoFichas.js, que importa de acá (sin un import circular)
export const TOPES_DE_LA_FICHA = Object.freeze({ texto: 120, que_es: 200, aclaracion: 300, reglas: 10 });

// El singular y el plural de «Cada fila es» o de «Qué se cuenta» (spec 2.1, puntos 2 y 3)
const nombresDelEsquema = (description) => ({
  type: 'object',
  properties: {
    una: {
      type: 'string',
      description: `En singular y con el artículo («una línea de colectivo»), de hasta ${TOPES_DE_LA_FICHA.texto} caracteres.`
    },
    varias: {
      type: 'string',
      description: `En plural y sin artículo («líneas de colectivo»), de hasta ${TOPES_DE_LA_FICHA.texto} caracteres.`
    }
  },
  required: ['una', 'varias'],
  additionalProperties: false,
  description
});

// La propuesta de `proponer` (spec 2026-12-01-datito-fichas-y-cuentas, 3.5, por tablas: Ruling 1), en el orden de las tablas
// de la ficha. Solo los nombres: los tipos, las reglas y las hojas los deduce el código
export const ESQUEMA_PROPONER = congelar({
  type: 'object',
  properties: {
    tablas: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          cada_fila: nombresDelEsquema('Qué es cada fila de la tabla.'),
          se_cuenta: nombresDelEsquema('Lo que se cuenta al contar las filas de la tabla.'),
          columnas: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                nombre: { type: 'string', description: 'El nombre exacto de una columna de la tabla.' },
                que_es: {
                  anyOf: [{ type: 'string' }, { type: 'null' }],
                  description: `Qué dato tiene la columna, en una sola línea de hasta ${TOPES_DE_LA_FICHA.que_es} caracteres, `
                    + 'o null si no se puede saber.'
                },
                unidad: {
                  anyOf: [{ type: 'string' }, { type: 'null' }],
                  description: `La unidad de una columna de números («pesos», «pasajeros»), de hasta ${TOPES_DE_LA_FICHA.texto} `
                    + 'caracteres, o null si no es una columna de números o los datos no la dejan clara.'
                }
              },
              required: ['nombre', 'que_es', 'unidad'],
              additionalProperties: false
            },
            description: 'Las columnas de la tabla, cada una una sola vez.'
          }
        },
        required: ['cada_fila', 'se_cuenta', 'columnas'],
        additionalProperties: false
      },
      description: 'Una por cada tabla de la ficha, en el mismo orden.'
    }
  },
  required: ['tablas'],
  additionalProperties: false
});

// Un objeto con exactamente esas claves, propias
const conClaves = (valor, claves) => esObjeto(valor) && Object.keys(valor).length === claves.length
  && claves.every((clave) => Object.hasOwn(valor, clave));

// La salida como objeto: la ya leída, o el texto JSON leído acá. Con las claves exactas del esquema (cerrado), o null
const salidaCon = (salida, claves) => {
  let valor = salida;
  if (typeof valor === 'string') {
    try {
      valor = JSON.parse(valor);
    } catch {
      return null;
    }
  }
  return conClaves(valor, claves) ? valor : null;
};

// Los textos de buscar, recortados y sin los vacíos, o null si no es una lista de hasta 5 textos de hasta 60 caracteres
const textosDeBuscar = (buscar) => {
  if (!Array.isArray(buscar) || buscar.length > TOPES_DE_LAS_SALIDAS.buscar) return null;
  if (!buscar.every((t) => typeof t === 'string')) return null;
  const recortados = buscar.map((t) => t.trim());
  if (recortados.some((t) => Array.from(t).length > TOPES_DE_LAS_SALIDAS.largoDeBuscar)) return null;
  return recortados.filter((t) => t !== '');
};

// Un objeto nuevo en cada rechazo (Ruling 19): quien lo recibe lo puede cambiar sin tocar el de otro
const noSirve = () => ({ ok: false });

/**
 * La salida de la llamada 1 (elegir, spec 2.3, paso 5), ya leída o como texto JSON. No se usa (`{ ok: false }`, y se responde
 * con el respaldo) si no tiene exactamente las claves del esquema, si el tipo es desconocido, si `dataset_id` no está entre
 * los candidatos, si `recurso_id` no es un archivo de ese dataset (puede no ser legible: elegirArchivo toma el más nuevo), si
 * `buscar` no son hasta 5 textos de hasta 60 caracteres o si `usa_memoria` no es un booleano; tampoco `filas`, `dataset` o
 * `cuenta` sin un dataset. Un `recurso_id` vacío ("") es null. Devuelve
 * `{ ok: true, eleccion: { tipo, datasetId, recursoId, buscar, usaMemoria } }`:
 * `no_esta`, `fuera_de_tema` y `sin_contexto` salen sin dataset ni archivo, y `buscar` queda solo en `filas` y `cuenta`.
 * Nunca tira.
 */
export const validarEleccion = (salida, contexto) => {
  const { candidatos: ids, catalogo } = contexto ?? {};
  const valor = salidaCon(salida, ESQUEMA_ELEGIR.required);
  if (valor === null) return noSirve();
  const { tipo, dataset_id: datasetId, usa_memoria: usaMemoria } = valor;
  // Un "" del modelo es «ninguno en particular»: el más nuevo (Ruling 19)
  const recursoId = valor.recurso_id === '' ? null : valor.recurso_id;
  if (!TIPOS_DE_ELECCION.includes(tipo) || typeof usaMemoria !== 'boolean') return noSirve();
  const buscar = textosDeBuscar(valor.buscar);
  if (buscar === null) return noSirve();

  if (datasetId !== null && !(Number.isSafeInteger(datasetId) && Array.isArray(ids) && ids.includes(datasetId))) return noSirve();
  if (datasetId === null && TIPOS_CON_DATASET.has(tipo)) return noSirve();
  if (recursoId !== null) {
    if (typeof recursoId !== 'string' || datasetId === null) return noSirve();
    const dataset = (Array.isArray(catalogo) ? catalogo : []).find((d) => esObjeto(d) && d.id === datasetId);
    const recursos = esObjeto(dataset) && Array.isArray(dataset.recursos) ? dataset.recursos : [];
    if (!recursos.some((r) => esObjeto(r) && r.id === recursoId)) return noSirve();
  }

  const conDataset = TIPOS_CON_DATASET.has(tipo);
  return {
    ok: true,
    eleccion: {
      tipo,
      datasetId: conDataset ? datasetId : null,
      recursoId: conDataset ? recursoId : null,
      buscar: TIPOS_QUE_BUSCAN.has(tipo) ? buscar : [],
      usaMemoria
    }
  };
};

/**
 * La salida de la llamada 2 (redactar, spec 2.3, paso 7), ya leída o como texto JSON, con `cantidadDeFilas` las filas que
 * recibió el modelo. No se usa si no tiene exactamente `texto` y `filas`, si el texto (recortado) está vacío o pasa de 700
 * caracteres (con Array.from), o si `filas` no son hasta 10 enteros entre 0 y cantidadDeFilas - 1. Devuelve
 * `{ ok: true, texto, filas }`, con el texto recortado y los índices sin repetir, en su orden. Nunca tira.
 */
export const validarRedaccion = (salida, cantidadDeFilas) => {
  const valor = salidaCon(salida, ESQUEMA_REDACTAR.required);
  if (valor === null || typeof valor.texto !== 'string') return noSirve();
  const texto = valor.texto.trim();
  if (texto === '' || Array.from(texto).length > TOPES_DE_LAS_SALIDAS.texto) return noSirve();
  const { filas } = valor;
  const cantidad = Number.isSafeInteger(cantidadDeFilas) ? cantidadDeFilas : 0;
  if (!Array.isArray(filas) || filas.length > TOPES_DE_LAS_SALIDAS.filas) return noSirve();
  if (!filas.every((i) => Number.isSafeInteger(i) && i >= 0 && i < cantidad)) return noSirve();
  return { ok: true, texto, filas: [...new Set(filas)] };
};

// La propuesta de `proponer` (spec 2026-12-01-datito-fichas-y-cuentas, 3.5)

// Un texto de la propuesta en una línea (los espacios y los saltos juntados en uno) y sin los espacios de los extremos: vacío
// es null. undefined si no es un texto (o null, donde puede serlo) o pasa de `tope` caracteres (Array.from)
const textoDeLaPropuesta = (valor, tope, puedeSerNull) => {
  if (valor === null && puedeSerNull) return null;
  if (typeof valor !== 'string') return undefined;
  const enUnaLinea = valor.replace(/\s+/g, ' ').trim();
  if (Array.from(enUnaLinea).length > tope) return undefined;
  return enUnaLinea === '' ? null : enUnaLinea;
};

// El singular y el plural, o undefined
const nombresDeLaPropuesta = (valor) => {
  if (!conClaves(valor, ESQUEMA_PROPONER.properties.tablas.items.properties.cada_fila.required)) return undefined;
  const una = textoDeLaPropuesta(valor.una, TOPES_DE_LA_FICHA.texto, false);
  const varias = textoDeLaPropuesta(valor.varias, TOPES_DE_LA_FICHA.texto, false);
  return una === undefined || varias === undefined ? undefined : { una, varias };
};

// Los nombres de las columnas de una tabla de la ficha (la guardada o la de fichaParaProponer); una tabla rara no tiene
const columnasDeLaTabla = (tabla) => new Set((esObjeto(tabla) && Array.isArray(tabla.columnas) ? tabla.columnas : [])
  .filter((columna) => esObjeto(columna) && typeof columna.nombre === 'string')
  .map((columna) => columna.nombre));

// Las columnas propuestas para una tabla, o undefined: cada una de la tabla, con su nombre exacto, una sola vez
const columnasPropuestas = (columnas, deLaTabla) => {
  if (!Array.isArray(columnas)) return undefined;
  const claves = ESQUEMA_PROPONER.properties.tablas.items.properties.columnas.items.required;
  const puestas = new Set();
  const validadas = [];
  for (const columna of columnas) {
    if (!conClaves(columna, claves) || typeof columna.nombre !== 'string') return undefined;
    if (!deLaTabla.has(columna.nombre) || puestas.has(columna.nombre)) return undefined;
    puestas.add(columna.nombre);
    const queEs = textoDeLaPropuesta(columna.que_es, TOPES_DE_LA_FICHA.que_es, true);
    const unidad = textoDeLaPropuesta(columna.unidad, TOPES_DE_LA_FICHA.texto, true);
    if (queEs === undefined || unidad === undefined) return undefined;
    validadas.push({ nombre: columna.nombre, que_es: queEs, unidad });
  }
  return validadas;
};

/**
 * La salida de `proponer` (spec 2026-12-01-datito-fichas-y-cuentas, 3.5, y Ruling 1), ya leída o como texto JSON, contra la
 * ficha a la que se le propone: la guardada o la de `fichaParaProponer` (de las dos se leen solo sus `tablas` y, de cada
 * una, los nombres de sus `columnas`). No se usa (`{ ok: false }`) si no tiene exactamente la forma de ESQUEMA_PROPONER, en
 * todos sus niveles; si no trae una tabla por cada tabla de la ficha; si nombra una columna que no está en su tabla, con su
 * nombre exacto, o la repite; o si un texto pasa de su largo (TOPES_DE_LA_FICHA: los nombres y la unidad, 120 caracteres;
 * «Qué es», 200; con Array.from, en una línea y sin los espacios de los extremos). Una columna que no viene queda como está.
 * Devuelve `{ ok: true, propuesta }`, una copia con esa forma, los textos en una línea y recortados, y un texto vacío como
 * null (aplicarPropuesta no copia un vacío). Nunca tira.
 */
export const validarPropuesta = (salida, ficha) => {
  const valor = salidaCon(salida, ESQUEMA_PROPONER.required);
  if (valor === null || !Array.isArray(valor.tablas) || !esObjeto(ficha) || !Array.isArray(ficha.tablas)) return noSirve();
  if (valor.tablas.length !== ficha.tablas.length) return noSirve();
  const claves = ESQUEMA_PROPONER.properties.tablas.items.required;
  const tablas = [];
  for (const [t, tabla] of valor.tablas.entries()) {
    if (!conClaves(tabla, claves)) return noSirve();
    const cadaFila = nombresDeLaPropuesta(tabla.cada_fila);
    const seCuenta = nombresDeLaPropuesta(tabla.se_cuenta);
    const columnas = columnasPropuestas(tabla.columnas, columnasDeLaTabla(ficha.tablas[t]));
    if (cadaFila === undefined || seCuenta === undefined || columnas === undefined) return noSirve();
    tablas.push({ cada_fila: cadaFila, se_cuenta: seCuenta, columnas });
  }
  return { ok: true, propuesta: { tablas } };
};

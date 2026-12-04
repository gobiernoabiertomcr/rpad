/**
 * Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets): las reglas puras, sin pool ni Date local. `ahora` llega
 * como texto 'AAAA-MM-DD HH:MM:SS' en hora de Argentina (`ahoraArgentina()` en el servidor, uno fijo en los tests).
 *
 * - El pedido de POST /api/datito/preguntar (2.2) y el cambio de PUT /api/datito/config (7): `{ ok: true, … }` o el primer
 *   error, `{ ok: false, campo, mensaje }`, con un mensaje fijo que no repite lo que llegó. No tiran con ninguna entrada.
 * - Cuándo está disponible (2.1), tapar los datos personales (5), las ventanas de los cupos y la hora de vuelta (4), los
 *   hashes y la marca firmada de «¿Te sirvió?» (6), el gasto estimado (4) y los textos fijos del servidor (1 y 2.4).
 * - El buscador y los candidatos (2.3, paso 4), el archivo legible (3), la búsqueda en las filas (2.3, paso 6) y los esquemas
 *   y la validación de las dos salidas del modelo (2.3, pasos 5 y 7). Las fechas de carga son texto 'AAAA-MM-DD'.
 *
 * Los textos de TEXTOS están copiados tal cual de la spec: si cambian, cambian acá y en sus tests.
 */
import crypto from 'node:crypto';

export const ESTADOS = Object.freeze(['apagado', 'piloto', 'publico']);
export const LIMITES_POR_DEFECTO = Object.freeze({ persona_hora: 10, conexion_hora: 60, sitio_dia: 500 });
// Los rangos de cada límite, en el orden en que se validan (Configuración → Datito los copia, atados por un test de paridad)
export const RANGOS = Object.freeze({
  persona_hora: Object.freeze([1, 100]), conexion_hora: Object.freeze([1, 1000]), sitio_dia: Object.freeze([1, 10000])
});
// Caracteres de la pregunta y de la respuesta de un turno (contados con Array.from, sin los espacios de los extremos) y turnos
// de la memoria
export const TOPES_DEL_PEDIDO = Object.freeze({ pregunta: 300, respuesta: 700, memoria: 3 });
// Los caracteres del id de un archivo del portal (contados con Array.from): el varchar(64) de la caché
const TOPE_DEL_RECURSO = 64;

export const MENSAJES_DEL_PEDIDO = Object.freeze({
  pregunta: 'Escribí una pregunta de hasta 300 caracteres.',
  memoria: 'La conversación anterior no tiene un formato válido.',
  dataset_id: 'El dataset no es válido.',
  recurso_id: 'El archivo pedido no es válido.',
  persona: 'Falta el identificador del navegador.'
});

// El 429 de las barreras en memoria: la de limiteDatito (30 pedidos por minuto por IP) y la de las preguntas en curso de un
// proceso (Ruling 60). No lleva `codigo`: no es un cupo, y el panel no lo toma como el límite
export const MENSAJE_DE_LA_BARRERA = 'Demasiados pedidos. Probá de nuevo en un minuto.';

// Un entero con el punto de los miles, como en la spec (1.000, 10.000), sin depender del ICU del servidor
const conMiles = (numero) => String(numero).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export const MENSAJES_DE_LA_CONFIG = Object.freeze({
  estado: 'El estado tiene que ser Apagado, Piloto o Público.',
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

// El id de un archivo del portal: un texto de 1 a 64 caracteres (contados con Array.from), tal cual, sin recortar: se compara
// con los ids del catálogo, que no traen espacios
const esIdDeRecurso = (valor) => typeof valor === 'string' && valor.length > 0 && Array.from(valor).length <= TOPE_DEL_RECURSO;

const PERSONA = /^[0-9a-f]{32}$/;

const rechazo = (campo, mensaje) => ({ ok: false, campo, mensaje });

// Un turno de la memoria, `{ pregunta, respuesta, dataset_id, recurso_id }`, o null si está mal. Sale solo con esas cuatro
// claves; un dataset_id o un recurso_id que no llegó es null (el navegador lo puede perder: JSON.stringify saca una clave con
// undefined; y una pestaña con la página de antes no manda recurso_id). recurso_id es el archivo que leyó esa respuesta
const turnoDeMemoria = (valor) => {
  if (!esObjeto(valor)) return null;
  const pregunta = textoEntre1Y(leer(valor, 'pregunta'), TOPES_DEL_PEDIDO.pregunta);
  const respuesta = textoEntre1Y(leer(valor, 'respuesta'), TOPES_DEL_PEDIDO.respuesta);
  const datasetId = leer(valor, 'dataset_id') ?? null;
  const recursoId = leer(valor, 'recurso_id') ?? null;
  if (pregunta === null || respuesta === null || (datasetId !== null && !esEnteroPositivo(datasetId))) return null;
  if (recursoId !== null && !esIdDeRecurso(recursoId)) return null;
  return { pregunta, respuesta, dataset_id: datasetId, recurso_id: recursoId };
};

/**
 * El cuerpo de POST /api/datito/preguntar (spec 2.2 y spec 2026-12-03-datito-mejoras-entrega-1, sección 5), con las claves de
 * la API: `pregunta`, `memoria` (lista de 0 a 3 turnos `{ pregunta, respuesta, dataset_id, recurso_id }`), `dataset_id` (el
 * alcance, opcional), `recurso_id` (el archivo de «Buscar en este», opcional y solo con `dataset_id`) y `persona`. Valida en
 * ese orden y da el primer error. Devuelve `{ ok: true, pedido: { pregunta, memoria, datasetId, recursoId, persona } }`: los
 * textos recortados; `memoria`, una lista (vacía si no llegó o llegó null) de turnos `{ pregunta, respuesta, dataset_id,
 * recurso_id }`, que quedan con las claves de la API porque así los lee el buscador y así recibe el modelo los tres primeros;
 * `datasetId`, un entero positivo o null; `recursoId` y el `recurso_id` de cada turno, un texto de 1 a 64 caracteres o null.
 * Un cuerpo de la página de antes, sin `recurso_id`, sigue valiendo.
 * Que el dataset del alcance exista y esté activo, y que el archivo sea legible de ese dataset, lo mira el recorrido (404);
 * esto solo mira el tipo (400).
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

  // Un archivo pedido es siempre de un dataset: sin dataset_id no hay dónde buscarlo
  const recursoId = leer(cuerpo, 'recurso_id') ?? null;
  if (recursoId !== null && (datasetId === null || !esIdDeRecurso(recursoId))) {
    return rechazo('recurso_id', MENSAJES_DEL_PEDIDO.recurso_id);
  }

  const persona = leer(cuerpo, 'persona');
  if (typeof persona !== 'string' || !PERSONA.test(persona)) return rechazo('persona', MENSAJES_DEL_PEDIDO.persona);

  return { ok: true, pedido: { pregunta, memoria, datasetId, recursoId, persona } };
};

/**
 * El cuerpo de PUT /api/datito/config (spec 7): `{ estado?, limites?: { persona_hora?, conexion_hora?, sitio_dia? } }`, con
 * la misma forma que devuelve el GET. Una clave que no llega no se cambia (tampoco cada límite por separado); una que llega
 * con null u otro tipo es un error. Devuelve `{ ok: true, cambios }` con solo lo que llegó: `cambios.estado`, de ESTADOS, y
 * `cambios.limites`, enteros en RANGOS (sin la clave si no llegó ninguno). Lo que no es un objeto, o las claves de más, no
 * cambian nada. El campo de un límite mal es su clave ('persona_hora').
 */
export const validarCambioDeConfig = (cuerpo) => {
  const cambios = {};
  if (leer(cuerpo, 'estado') !== undefined) {
    const estado = leer(cuerpo, 'estado');
    if (!ESTADOS.includes(estado)) return rechazo('estado', MENSAJES_DE_LA_CONFIG.estado);
    cambios.estado = estado;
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

// Qué respondió Datito (spec 2026-12-03-datito-mejoras-entrega-1, 6): `datito_fallidas.respuesta` lo guarda en la que no sirvió.
// Es un contrato: queda en la base, así que una clave no se cambia ni se saca
export const RESPUESTAS_DE_DATITO = Object.freeze([
  'filas', 'sin_filas', 'dataset', 'sin_archivo', 'no_legible', 'no_esta', 'cuenta', 'sin_contexto', 'respaldo'
]);

// La marca de «¿Te sirvió?» (spec 6)

const VIGENCIA_DE_LA_MARCA = 2 * 60 * 60;
const AHORA = /^([0-9]{4})-([0-9]{2})-([0-9]{2}) ([0-9]{2}):([0-9]{2}):([0-9]{2})$/;
// La carga, en base64url, hasta 700 caracteres: la más larga, con el dataset de 16 cifras, «sin_contexto» y un archivo de 64
// caracteres que el JSON escapa («\u0001», 6 bytes cada uno), son 458 bytes, unos 611 caracteres
const MARCA = /^([A-Za-z0-9_-]{1,700})\.([0-9a-f]{64})$/;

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

// Qué respondió Datito y el archivo de la respuesta, como van en la carga: de RESPUESTAS_DE_DATITO y un id de 1 a 64
// caracteres, o null
const esRespuestaDeDatito = (valor) => RESPUESTAS_DE_DATITO.includes(valor);
const respuestaDeLaCarga = (valor) => (esRespuestaDeDatito(valor) ? valor : null);
const recursoDeLaCarga = (valor) => (esIdDeRecurso(valor) ? valor : null);

/**
 * La marca firmada de una respuesta (spec 6 y spec 2026-12-03-datito-mejoras-entrega-1, sección 6), que /preguntar devuelve
 * como `respuesta_id`: base64url del JSON `{ h: ahora, d: datasetId, t: respuesta, r: recursoId }`, un punto y la firma (HMAC
 * con el secreto, JWT_SECRET) de la carga y de la pregunta recortada y tapada. Lleva la hora, el dataset (o null), qué
 * respondió Datito (una clave de RESPUESTAS_DE_DATITO, o null) y el id del archivo leído (o null): ni la pregunta ni un hash
 * de ella (Ruling 45). Una respuesta o un archivo que no tienen esa forma van como null, así la marca siempre se verifica.
 */
export const firmarRespuesta = ({ ahora, datasetId, pregunta, respuesta = null, recursoId = null }, secreto) => {
  const datos = { h: ahora, d: datasetId ?? null, t: respuestaDeLaCarga(respuesta), r: recursoDeLaCarga(recursoId) };
  const carga = Buffer.from(JSON.stringify(datos)).toString('base64url');
  return `${carga}.${firmaDe(carga, pregunta, secreto)}`;
};

// La carga de una marca ya firmada, o null si no tiene la forma de firmarRespuesta: exactamente la hora, el dataset, la
// respuesta y el archivo, o exactamente la hora y el dataset (una marca de antes, que una pestaña abierta puede seguir
// votando: va sin respuesta ni archivo)
const leerCarga = (carga) => {
  let datos;
  try {
    datos = JSON.parse(Buffer.from(carga, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!esObjeto(datos)) return null;
  const claves = Object.keys(datos);
  const deAntes = claves.length === 2;
  if (!deAntes && claves.length !== 4) return null;
  if (!['h', 'd', ...(deAntes ? [] : ['t', 'r'])].every((clave) => Object.hasOwn(datos, clave))) return null;
  const { h, d } = datos;
  if (segundosDe(h) === null || !(d === null || esEnteroPositivo(d))) return null;
  if (deAntes) return { h, d, t: null, r: null };
  const { t, r } = datos;
  if (!(t === null || esRespuestaDeDatito(t)) || !(r === null || esIdDeRecurso(r))) return null;
  return { h, d, t, r };
};

/**
 * Verifica la marca de «¿Te sirvió?» (spec 6): la firma, recalculada con la pregunta que llega (recortada y tapada, como al
 * firmar) y comparada a tiempo constante; la forma de la carga (la de cuatro claves o la de antes, de dos); y que `ahora` esté
 * entre la hora de la marca y 2 horas después, justas. Devuelve `{ ok: true, datasetId, respuesta, recursoId, clave }`, con
 * `respuesta` y `recursoId` null en una marca de antes y `clave` el hash de la marca para el voto único, o `{ ok: false }`.
 * Nunca tira.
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
  return { ok: true, datasetId: datos.d, respuesta: datos.t, recursoId: datos.r, clave: hashDe(`voto:${marca}`, secreto) };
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

// Cada texto, tal cual la spec. Los que llevan datos son funciones: el singular de una pregunta y de la una lo arma el servidor
export const TEXTOS = Object.freeze({
  no_esta: 'No encontré ese dato en el portal.',
  no_esta_alcance: 'No encontré ese dato en este dataset.',
  publicar: '¿Querés que se publique? Contale al equipo de Datos Públicos qué dato te falta.',
  fuera_de_tema: 'Con eso no te puedo ayudar. No tomo reclamos ni trámites: para eso están los canales de atención de la '
    + 'Municipalidad. Te puedo decir en qué dataset está un dato y qué dicen sus archivos.',
  // El de cuenta no sigue la spec: Datito no promete cuentas (decisión del usuario)
  cuenta: 'No hago cuentas. Te muestro el dataset y su archivo para que la hagas.',
  sin_contexto: 'Me falta una parte de la pregunta. Me acuerdo solo de las últimas 3 preguntas mientras esto esté abierto: '
    + 'preguntame de nuevo con todas las palabras.',
  respaldo: 'Esto es lo que encontré, sin poder leerlo en detalle:',
  // La lectura de otro archivo ocupa el lugar (spec 2026-12-03-datito-mejoras-entrega-1, sección 8): es de ese momento
  archivo_ocupado: 'Estoy leyendo otro archivo en este momento. Probá de nuevo en unos segundos.',
  // El no_esta de «Buscar en este» (spec 2026-12-03-datito-mejoras-entrega-1, sección 5): se buscó en un archivo
  no_esta_archivo: 'No encontré ese dato en este archivo.',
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
  quedan: ({ n }) => (Number(n) === 1 ? 'Te queda 1 pregunta en esta hora.' : `Te quedan ${n} preguntas en esta hora.`)
});

/**
 * El texto fijo de una clave de TEXTOS, con sus datos: `archivo_no_legible` ({ nombre }), `cupo_persona` ({ limite, hora }),
 * `cupo_conexion` ({ hora }) y `quedan` ({ n }). Una clave que no existe tira: es un error del código, no de quien pregunta.
 */
export const textoDe = (clave, datos = {}) => {
  if (!Object.hasOwn(TEXTOS, clave)) throw new Error(`Datito no tiene el texto «${clave}»`);
  const texto = TEXTOS[clave];
  return typeof texto === 'function' ? texto(datos ?? {}) : texto;
};

// El buscador (spec 2.3, paso 4): el BM25 que se midió en la prueba de viabilidad (23 de 30 preguntas sin sinónimos; 28 de 30
// con los sinónimos, el prefijo y el desempate), pasado de la maqueta. Los pesos por campo se dan repitiendo el texto: título
// ×3, etiquetas ×2 y grupos, descripción y nombres de los recursos ×1 (cada nombre una vez). Las palabras de la pregunta se
// normalizan, se sacan las vacías y se recortan igual que las del catálogo. Todo va en Map y Set: una palabra como
// «constructor» no lee el prototipo

// Las palabras vacías: las de la prueba de viabilidad, las que están en casi todos los datasets o en casi todas las preguntas
// («municipalidad», «listado», «archivo», «dataset») y las de «¿Quiénes son…?» (spec 2026-12-03-datito-mejoras-entrega-1, 4)
const VACIAS = new Set(('a al algo como con cual cuales cuando cuanta cuantas cuanto cuantos de del donde el en es esta estan '
  + 'este hay la las lo los me mi mis o para por puedo que quien se ser sobre su sus un una uno unos y ya ver veo dato datos '
  + 'consultar consulto saber busco buscar tienen tiene hace ciudad comodoro rivadavia municipio municipal municipales '
  + 'municipalidad muni quienes son listado lista informacion archivo archivos dataset datasets').split(' '));

/**
 * Los sinónimos de la prueba de viabilidad (armados a mano: es una lista optimista, que se ajusta con lo que falla). La clave
 * es una palabra de la pregunta ya normalizada, que se busca por sus formas de número («multa» y «multas» son la misma, y
 * «cobran», «cobra»); el valor, las palabras que suma a la búsqueda, que pasan por el recorte del índice. Viven en el código,
 * no en la base (spec, no objetivos).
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

// Dos nombres de archivo son el mismo si lo son sin tildes ni mayúsculas y con los espacios juntados: así se reconocen los
// gemelos (el XLSX y el CSV que sube el portal) y así el índice cuenta cada nombre una vez
const claveDeGemelos = (nombre) => sinTildes(nombre).replace(/\s+/g, ' ').trim();

// El recorte de la prueba: el plural y la vocal final
const recortar = (palabra) => {
  let p = palabra;
  if (p.length > 4 && p.endsWith('es')) p = p.slice(0, -2);
  else if (p.length > 3 && p.endsWith('s')) p = p.slice(0, -1);
  if (p.length > 4 && 'aoe'.includes(p.at(-1))) p = p.slice(0, -1);
  return p;
};

// Un verbo en plural («cobran», «ganan», «hacen»)
const VERBO_EN_PLURAL = /^[a-z]{3,}[ae]n$/;

/**
 * Las formas de número de una palabra ya normalizada (spec 2026-12-03-datito-mejoras-entrega-1, sección 4): ella misma, sin
 * la «s» del final (con más de 3 letras), sin el «es» del final (con más de 4) y, si es un verbo en plural, sin la «n».
 * Deciden los sinónimos y las vacías. No es el recorte de la vocal final, que junta palabras distintas: «plazo» con «plazas»,
 * «cobro» con «cobra», «platos» con «plata».
 */
const formasDeNumero = (palabra) => {
  const formas = [palabra];
  if (palabra.length > 3 && palabra.endsWith('s')) formas.push(palabra.slice(0, -1));
  if (palabra.length > 4 && palabra.endsWith('es')) formas.push(palabra.slice(0, -2));
  if (VERBO_EN_PLURAL.test(palabra)) formas.push(palabra.slice(0, -1));
  return formas;
};

// Una palabra también es vacía si lo es alguna de sus formas de número («quienes» es «quien»; «listados», «listado»)
const esUtil = (palabra) => palabra.length > 1 && !formasDeNumero(palabra).some((forma) => VACIAS.has(forma));

// Los términos de un texto: sin las palabras vacías ni las de una letra, recortados
const terminosDe = (texto) => palabrasDe(texto).filter(esUtil).map(recortar);

// Las palabras de dos o más listas de sinónimos, sin repetir
const juntarSinonimos = (listas) => [...new Set(listas.join(' ').split(' '))].join(' ');

// SINONIMOS por cada forma de número de su clave, armado una vez («multas» queda también como «multa»). Si dos claves
// comparten una forma («colectivo» y «colectivos»), esa forma junta las palabras de las dos
const SINONIMOS_POR_FORMA = new Map();
for (const [clave, palabras] of Object.entries(SINONIMOS)) {
  for (const forma of formasDeNumero(clave)) {
    const antes = SINONIMOS_POR_FORMA.get(forma);
    SINONIMOS_POR_FORMA.set(forma, antes === undefined ? palabras : juntarSinonimos([antes, palabras]));
  }
}

// Las palabras que suman los sinónimos de una palabra ya normalizada, o undefined: los de cada clave con alguna forma de
// número en común con ella («cobran» y «cobra», «multa» y «multas»)
const sinonimoDe = (palabra) => {
  const encontrados = formasDeNumero(palabra).map((forma) => SINONIMOS_POR_FORMA.get(forma)).filter((s) => s !== undefined);
  return encontrados.length === 0 ? undefined : juntarSinonimos(encontrados);
};

const esSinonimo = (palabra) => sinonimoDe(palabra) !== undefined;

// Solo los textos de una lista (las etiquetas y los grupos son textos; lo demás no se indexa)
const textosDe = (lista) => (Array.isArray(lista) ? lista.filter((x) => typeof x === 'string') : []);
const soloTexto = (valor) => (typeof valor === 'string' ? valor : '');

// El texto de un dataset con los pesos por campo. Cada nombre de archivo va una vez (claveDeGemelos): los gemelos XLSX y CSV
// repetían el texto y alargaban el dataset, que con el largo del BM25 quedaba por debajo de uno igual con menos archivos
const textoDelDataset = (dataset) => {
  const titulo = soloTexto(dataset.titulo);
  const etiquetas = textosDe(dataset.etiquetas).join(', ');
  const nombres = new Map();
  for (const recurso of Array.isArray(dataset.recursos) ? dataset.recursos : []) {
    const nombre = soloTexto(esObjeto(recurso) ? recurso.nombre : '');
    const clave = claveDeGemelos(nombre);
    if (!nombres.has(clave)) nombres.set(clave, nombre);
  }
  return [titulo, titulo, titulo, etiquetas, etiquetas, textosDe(dataset.grupos).join(', '), soloTexto(dataset.descripcion),
    ...nombres.values()].join(' ');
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
 * UMBRAL, hasta `n`. Suma los términos de los sinónimos (por sus formas de número) y, para las palabras de la pregunta (no
 * las de un sinónimo, que con «público» traían «publicidad»), el prefijo de rescate. A igual puntaje, por título.
 */
export const buscar = (indice, texto, n = TOPES_DE_LA_BUSQUEDA.delBuscador) => {
  const usable = indiceUsable(indice);
  const palabras = palabrasDe(typeof texto === 'string' ? texto : '');
  const terminos = palabras.filter(esUtil).map(recortar);
  const deSinonimos = palabras.filter(esSinonimo).flatMap((p) => terminosDe(sinonimoDe(p)));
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

// Un año en el nombre de un archivo: 19xx o 20xx, sin otra cifra pegada (el «2025» de «120250» no es un año)
const ANIOS_DEL_NOMBRE = /(?<!\d)(19|20)\d\d(?!\d)/g;

// La fecha de carga para ordenar ('AAAA-MM-DD', comparada como texto): sin fecha, la más vieja. La hora de carga no sirve: el
// portal sube el CSV gemelo segundos después del XLSX
const fechaDeCarga = (recurso) => (esObjeto(recurso) && typeof recurso.cargado === 'string' ? recurso.cargado : '');

// El período de un archivo (spec 2026-12-03, sección 1). `hoy` es 'AAAA-MM-DD' (`hoyArgentina()` en el servicio)

// «al DD/MM» o «al DD/MM/AAAA» (el año de ahí lo toman los años del nombre), los rangos de años y los nombres de los meses,
// sobre el nombre ya sin tildes ni mayúsculas
const AL_DIA = /\bal\s+(\d{1,2})\/(\d{1,2})(?:\/((?:19|20)\d\d))?\b/gi;
const RANGO_DE_ANIOS = /(?<!\d)(?:19|20)\d\d\s*[-–]\s*(?:19|20)\d\d(?!\d)/g;
const NOMBRE_DE_MES = /\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\b/g;
const MESES = Object.freeze(['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre',
  'noviembre', 'diciembre']);
const numeroDeMes = (nombre) => (nombre === 'setiembre' ? 9 : MESES.indexOf(nombre) + 1);
const CARGADO = /^((?:19|20)\d\d)-\d\d-\d\d$/;

// Los 19xx y 20xx de un texto, sin otra cifra pegada, sin repetir y de menor a mayor
const aniosDe = (texto) => (typeof texto === 'string'
  ? [...new Set([...texto.matchAll(ANIOS_DEL_NOMBRE)].map(([anio]) => Number(anio)))].sort((a, b) => a - b) : []);

/**
 * Los años que dice el nombre de un archivo: los 19xx y 20xx sin otra cifra pegada, de 1900 al año de `hoy` más uno, sin
 * repetir y de menor a mayor. Un año mayor no cuenta: «Presupuesto 2027» en diciembre de 2026 sí, «Ordenanza 2034» no.
 */
export const aniosDelNombre = (nombre, hoy) => {
  const tope = Number(String(hoy ?? '').slice(0, 4)) + 1;
  return aniosDe(nombre).filter((anio) => anio <= tope);
};

/** Los años que nombra un texto (la pregunta): los 19xx y 20xx sin otra cifra pegada, sin tope, sin repetir y de menor a mayor. */
export const aniosPedidos = (texto) => aniosDe(texto);

/**
 * El mes que dice un nombre, si dice uno solo: `{ mes, texto, despues }` (el primero que lo dice), o null con ninguno o con dos
 * meses distintos. Cuentan «al DD/MM(/AAAA)» con el mes de 1 a 12 (`texto` «al 30/09», tal como lo dice el nombre, y va después
 * del año en el rótulo) y los nombres de los meses, también «setiembre» (`texto` el mes, antes del año).
 */
const mesDelNombre = (nombre) => {
  const texto = sinTildes(nombre);
  const meses = [
    ...[...texto.matchAll(AL_DIA)].filter(([, , mes]) => Number(mes) >= 1 && Number(mes) <= 12)
      .map(([, dia, mes]) => ({ mes: Number(mes), texto: `al ${dia}/${mes}`, despues: true })),
    ...[...texto.matchAll(NOMBRE_DE_MES)].map(([mes]) => ({ mes: numeroDeMes(mes), texto: mes, despues: false }))
  ];
  return new Set(meses.map((m) => m.mes)).size === 1 ? meses[0] : null;
};

/**
 * El período de un archivo: `{ anio, mes }`, con el año más nuevo de los que dice el nombre («Serie 2019-2025», 2025) y el
 * mes si el nombre dice uno solo («2026 - Al 30/09», septiembre); con dos meses o más, solo el año. Sin un año que cuente, el
 * año de la fecha de carga, sin mes (aunque el nombre diga un mes); sin fecha de carga tampoco, null: el más viejo.
 */
export const periodoDe = (recurso, hoy) => {
  if (!esObjeto(recurso)) return null;
  const nombre = soloTexto(recurso.nombre);
  const anios = aniosDelNombre(nombre, hoy);
  if (anios.length === 0) {
    const carga = CARGADO.exec(soloTexto(recurso.cargado));
    return carga ? { anio: Number(carga[1]), mes: null } : null;
  }
  return { anio: anios.at(-1), mes: mesDelNombre(nombre)?.mes ?? null };
};

/**
 * Compara dos períodos: más de 0 si `a` es más nuevo, menos de 0 si es más viejo, 0 si empatan. Sin período, el más viejo.
 * Con el mismo año, el mes solo decide si los dos lo tienen: contra un «2026» a secas, «2026 al 30/09» empata y decide la carga.
 */
export const compararPeriodos = (a, b) => {
  if (!esObjeto(a) || !esObjeto(b)) return (esObjeto(a) ? 1 : 0) - (esObjeto(b) ? 1 : 0);
  if (a.anio !== b.anio) return a.anio - b.anio;
  return Number.isInteger(a.mes) && Number.isInteger(b.mes) ? a.mes - b.mes : 0;
};

/**
 * El orden de los archivos de un dataset, el más nuevo primero, para `sort` (que es estable): el período; con el mismo, el
 * día de carga en el portal (`cargado`, comparado como texto; sin fecha, el más viejo); con el mismo, 0: el orden del portal.
 * El período va antes que la carga porque el portal a veces vuelve a subir el archivo de un año viejo después del nuevo
 * (agua potable: el CSV 2023 subido después de los 2024).
 * No es un orden total, y no puede serlo con la regla del usuario (contra un «2026» a secas decide la carga): con «2026 - Al
 * 30/09», «2026» y «2026 - Al 30/06» cargados en ese orden hay un ciclo. Ningún dataset del portal lo tiene hoy; si pasa, el
 * orden es el que da el sort con el orden del portal. Por eso todo sale de una sola lista, `legiblesEnOrden`: el archivo que se
 * lee, los que ve el modelo y los botones del panel, nunca de otra comparación.
 */
export const ordenDeArchivos = (hoy) => (a, b) => {
  const porPeriodo = compararPeriodos(periodoDe(b, hoy), periodoDe(a, hoy));
  if (porPeriodo !== 0) return porPeriodo;
  const cargaA = fechaDeCarga(a);
  const cargaB = fechaDeCarga(b);
  if (cargaA === cargaB) return 0;
  return cargaA > cargaB ? -1 : 1;
};

/** Los recursos legibles de un dataset en `ordenDeArchivos(hoy)`: la única lista de la que sale cualquier primero. */
export const legiblesEnOrden = (recursos, hoy) => (Array.isArray(recursos) ? recursos : []).filter(esLegible)
  .sort(ordenDeArchivos(hoy));

/**
 * Un archivo de un dataset, sin el control del servidor ni la memoria: con `recursoId`, ese, si está entre los recursos y es
 * legible; si no, el primero de `legiblesEnOrden` (el mismo primer renglón de archivosDelDataset). Sin legibles, null: no se
 * prueba con otro. El recorrido de una pregunta usa archivoQueSeLee.
 */
export const elegirArchivo = (recursos, opciones) => {
  const { recursoId = null, hoy } = opciones ?? {};
  const legibles = legiblesEnOrden(recursos, hoy);
  if (recursoId !== null) {
    const pedido = legibles.find((r) => r.id === recursoId);
    if (pedido) return pedido;
  }
  return legibles[0] ?? null;
};

/**
 * La tabla de un archivo según su nombre (spec 2026-12-03, sección 2): en minúsculas, sin tildes, sin lo que dice el período
 * («al DD/MM» con o sin año, los rangos de años, los años y los meses), sin signos y con los espacios juntados.
 * «Funcionarios Públicos 2024 - Listado» y «… 2025 - Listado» son la misma tabla; «Sucursales Correo Argentino 2021» y
 * «Sucursales de correo postal 2026», no. Los años se sacan todos, sin el tope de `aniosDelNombre`: no recibe hoy.
 */
export const tablaDelNombre = (nombre) => sinTildes(nombre)
  .replace(AL_DIA, ' ')
  .replace(RANGO_DE_ANIOS, ' ')
  .replace(ANIOS_DEL_NOMBRE, ' ')
  .replace(NOMBRE_DE_MES, ' ')
  .replace(/[^a-z0-9 ]/g, ' ')
  .replace(/ +/g, ' ')
  .trim();

// El archivo que se lee (spec 2026-12-03, sección 2)

// Un recurso sin nombre en el portal se nombra por su formato («CSV»), como en «No pude abrir el archivo…» (Ruling 44)
const nombreDe = (recurso) => (soloTexto(recurso.nombre) !== '' ? recurso.nombre : soloTexto(recurso.formato));

// El legible de la lista con ese id, o null; un id null no busca
const legibleCon = (legibles, id) => (id === null || id === undefined ? null : legibles.find((r) => r.id === id) ?? null);

// Los años que cubre un archivo, `[menor, mayor]` de los de su nombre; sin años en el nombre, el de su período (el de carga);
// sin carga tampoco, null
const aniosQueCubre = (recurso, hoy) => {
  const anios = aniosDelNombre(recurso.nombre, hoy);
  if (anios.length > 0) return [anios[0], anios.at(-1)];
  const periodo = periodoDe(recurso, hoy);
  return periodo === null ? null : [periodo.anio, periodo.anio];
};

// Si alguno de los años está entre el menor y el mayor de los que cubre el archivo
const cubreAlguno = (recurso, anios, hoy) => {
  const cubre = aniosQueCubre(recurso, hoy);
  return cubre !== null && anios.some((anio) => anio >= cubre[0] && anio <= cubre[1]);
};

// La red del servidor sin un archivo pedido por el modelo: por cada grupo de años, en orden (los de la pregunta, y después los
// de la pregunta más nueva de la memoria), si el archivo por defecto cubre alguno, ese; si no, el primero de los legibles de su
// misma tabla que cubre alguno, corregido; si ninguno lo cubre, el grupo siguiente. Sin grupos que decidan, el de por defecto
const porLosAnios = (legibles, porDefecto, gruposDeAnios, hoy) => {
  const tabla = tablaDelNombre(porDefecto.nombre);
  for (const anios of gruposDeAnios) {
    if (anios.length === 0) continue;
    if (cubreAlguno(porDefecto, anios, hoy)) break;
    const delAnio = legibles.find((r) => tablaDelNombre(r.nombre) === tabla && cubreAlguno(r, anios, hoy));
    if (delAnio) return { recurso: delAnio, corregido: true };
  }
  return { recurso: porDefecto, corregido: false };
};

/**
 * El archivo que se lee de un dataset (spec 2026-12-03, sección 2): `{ recurso, corregido }`, con `recurso` uno de los legibles
 * de `recursos` o null, y `corregido` true si el servidor cambió el archivo por defecto o el que pidió el modelo.
 * - Sin legibles, null.
 * - Con `deLaPersona` («Buscar en este»), el pedido, nunca otro; si no es un legible de este dataset, null.
 * - El del turno: el `recurso_id` del turno más nuevo de `memoria` con este `datasetId`, si es un legible de este dataset.
 * - Sin `recursoId`, el archivo por defecto es, con `usaMemoria`, el del turno; si no, o si no hay, el primero de
 *   `legiblesEnOrden`. La red: si la pregunta nombra un año que ese no cubre (entre el menor y el mayor de su nombre; sin años
 *   en el nombre, su año de carga) y un legible de su misma `tablaDelNombre` sí, va el primero de esos, corregido. Con
 *   `usaMemoria` y sin el archivo del turno, cuentan después los años de la pregunta más nueva de la memoria (los de la pregunta
 *   mandan); con el archivo del turno, solo los de la pregunta: la repregunta sigue en él. Así una pregunta sobre un año viejo
 *   no depende solo de que el modelo pida el archivo.
 * - Con `recursoId`: ese (si no es legible, el primero, sin corregir). Se respeta si es el del turno o su gemelo (el mismo
 *   nombre en otro formato: para la persona es el mismo archivo), con `usaMemoria`, o si la pregunta (y, con `usaMemoria`, la
 *   pregunta más nueva de la memoria) nombra un año que cubre. Si no, va el primero de `legiblesEnOrden` de la misma
 *   `tablaDelNombre` con un período más nuevo, si hay: el modelo solo consigue un archivo viejo de una tabla si la pregunta
 *   (con `usaMemoria`, también la más nueva de la memoria) nombra ese año, o, con `usaMemoria`, si es el archivo de la
 *   respuesta anterior o su gemelo.
 * `memoria` son los turnos `{ pregunta, respuesta, dataset_id, recurso_id }`, el más nuevo al final; un turno sin
 * `recurso_id` (una pestaña con la página de antes) no trae archivo. `deLaPersona` y `usaMemoria` cuentan solo con el true
 * literal. Nunca tira.
 */
export const archivoQueSeLee = (opciones) => {
  const {
    recursos, recursoId = null, deLaPersona = false, datasetId = null, pregunta, memoria = [], usaMemoria = false, hoy
  } = opciones ?? {};
  const legibles = legiblesEnOrden(recursos, hoy);
  if (legibles.length === 0) return { recurso: null, corregido: false };
  if (deLaPersona === true) return { recurso: legibleCon(legibles, recursoId), corregido: false };

  const conMemoria = usaMemoria === true;
  const turnos = (Array.isArray(memoria) ? memoria : []).filter(esObjeto);
  // Un dataset null no es un dataset: un turno sin dataset_id no trae su archivo
  const turnoDelDataset = datasetId === null ? undefined : turnos.findLast((t) => t.dataset_id === datasetId);
  const delTurno = legibleCon(legibles, turnoDelDataset?.recurso_id ?? null);
  const aniosDeLaPregunta = aniosPedidos(pregunta);
  const aniosDeLaMemoria = conMemoria ? aniosPedidos(turnos.at(-1)?.pregunta) : [];

  if (recursoId === null) {
    // Con el archivo del turno, la repregunta sigue en él: solo cuentan los años de la pregunta actual (los de la memoria son de
    // la respuesta anterior, o de otro dataset). Sin él, también los de la pregunta más nueva de la memoria
    const delTurnoQueSigue = conMemoria ? delTurno : null;
    const grupos = delTurnoQueSigue === null ? [aniosDeLaPregunta, aniosDeLaMemoria] : [aniosDeLaPregunta];
    return porLosAnios(legibles, delTurnoQueSigue ?? legibles[0], grupos, hoy);
  }
  const elegido = legibleCon(legibles, recursoId);
  if (elegido === null) return { recurso: legibles[0], corregido: false };
  const esDelTurno = delTurno !== null && claveDeGemelos(nombreDe(elegido)) === claveDeGemelos(nombreDe(delTurno));
  if (conMemoria && esDelTurno) return { recurso: elegido, corregido: false };
  if (cubreAlguno(elegido, [...aniosDeLaPregunta, ...aniosDeLaMemoria], hoy)) return { recurso: elegido, corregido: false };

  const tabla = tablaDelNombre(elegido.nombre);
  const periodo = periodoDe(elegido, hoy);
  const masNuevo = legibles.find((r) => tablaDelNombre(r.nombre) === tabla && compararPeriodos(periodoDe(r, hoy), periodo) > 0);
  return masNuevo ? { recurso: masNuevo, corregido: true } : { recurso: elegido, corregido: false };
};

// Los archivos del dataset de una respuesta (spec 2026-12-03, sección 5)

const TOPE_DE_ARCHIVOS = 8;
const LISTADO_AL_FINAL = /\s*-\s*listado\s*$/i;

// El rótulo con una sola tabla: el período tal como lo dice el nombre («2026», «2014-2025» con el menor y el mayor de dos años o
// más, «2026 al 30/09», «enero 2026»); sin un año que cuente en el nombre, el nombre
const rotuloDelPeriodo = (nombre, hoy) => {
  const anios = aniosDelNombre(nombre, hoy);
  if (anios.length === 0) return nombre.replace(LISTADO_AL_FINAL, '');
  const deLosAnios = anios.length === 1 ? String(anios[0]) : `${anios[0]}-${anios.at(-1)}`;
  const mes = mesDelNombre(nombre);
  if (mes === null) return deLosAnios;
  return mes.despues ? `${deLosAnios} ${mes.texto}` : `${mes.texto} ${deLosAnios}`;
};

/**
 * Los archivos legibles del dataset para elegir otro (spec 2026-12-03, sección 5): `[{ id, nombre, formatos, cargado, rotulo,
 * este }]`, uno por renglón en `ordenDeArchivos(hoy)`, hasta `tope`; con un renglón o ninguno, la lista va vacía.
 * - Los gemelos van en un renglón: `formatos` en el orden, `cargado` el más nuevo e `id` el que se lee (el leído, si es uno de
 *   ellos; si no, el primero de `legiblesEnOrden` entre ellos).
 * - `este` marca el renglón de `esteId` (el leído o el que no se pudo abrir); si queda más allá del tope, reemplaza al último.
 * - `rotulo`: con todos los renglones de la misma tabla, el período tal como lo dice el nombre; con tablas distintas, o si dos
 *   períodos darían el mismo rótulo (dos botones iguales no dejan elegir), el nombre sin un «- Listado» final.
 */
export const archivosDelDataset = (recursos, opciones) => {
  const { esteId = null, hoy, tope = TOPE_DE_ARCHIVOS } = opciones ?? {};
  const legibles = legiblesEnOrden(recursos, hoy);
  // Un Map: un nombre como «constructor» no lee el prototipo
  const porNombre = new Map();
  for (const recurso of legibles) {
    const clave = claveDeGemelos(nombreDe(recurso));
    if (!porNombre.has(clave)) porNombre.set(clave, []);
    porNombre.get(clave).push(recurso);
  }
  const grupos = [...porNombre.values()];
  if (grupos.length < 2) return [];

  const nombres = grupos.map((gemelos) => nombreDe(gemelos[0]));
  const delPeriodo = new Set(nombres.map(tablaDelNombre)).size === 1 ? nombres.map((nombre) => rotuloDelPeriodo(nombre, hoy)) : [];
  const rotulos = new Set(delPeriodo).size === grupos.length ? delPeriodo
    : nombres.map((nombre) => nombre.replace(LISTADO_AL_FINAL, ''));
  const renglones = grupos.map((gemelos, i) => {
    const leido = esteId !== null ? gemelos.find((r) => r.id === esteId) : undefined;
    const cargados = gemelos.map(fechaDeCarga).filter((c) => c !== '').sort();
    return {
      id: (leido ?? gemelos[0]).id,
      nombre: nombres[i],
      formatos: [...new Set(gemelos.map((r) => soloTexto(r.formato)))],
      cargado: cargados.at(-1) ?? null,
      rotulo: rotulos[i],
      este: leido !== undefined
    };
  });

  const primeros = renglones.slice(0, Math.max(0, tope));
  const marcado = renglones.findIndex((r) => r.este);
  if (marcado >= primeros.length && primeros.length > 0) primeros[primeros.length - 1] = renglones[marcado];
  return primeros;
};

// Las filas (spec 2.3, paso 6, y spec 2026-12-03-datito-mejoras-entrega-1, sección 3)

// Para comparar: sin tildes, en minúsculas y con los espacios juntados. Se hace con cada celda de hasta 20.000 filas por 30
// columnas en cada pregunta: lo que ya está en ASCII y sin espacios de más se saltea la normalización, que es lo caro
const CON_TILDES = /[^\x00-\x7f]/;
const ESPACIOS_DE_MAS = /\s\s|[^\S ]|^ | $/;
const paraComparar = (texto) => {
  const minusculas = String(texto ?? '').toLowerCase();
  const sinMarcas = CON_TILDES.test(minusculas) ? minusculas.normalize('NFD').replace(MARCAS, '') : minusculas;
  return ESPACIOS_DE_MAS.test(sinMarcas) ? sinMarcas.replace(/\s+/g, ' ').trim() : sinMarcas;
};

/**
 * Las abreviaturas de las celdas (spec 2026-12-03-datito-mejoras-entrega-1, sección 3): la clave es la abreviatura sin punto
 * y en minúsculas; el valor, las palabras que puede ser, sin tildes. Una abreviatura es igual a una palabra si el recorte de
 * la palabra es el de una de las suyas («Dir.» es «dirección», «director» y «directores»). Viven en el código, como los
 * sinónimos.
 */
export const ABREVIATURAS = Object.freeze(Object.fromEntries(Object.entries({
  dir: ['direccion', 'director', 'directora'],
  gral: ['general'],
  sec: ['secretaria', 'secretario'],
  secr: ['secretaria', 'secretario'],
  subsec: ['subsecretaria', 'subsecretario'],
  av: ['avenida'],
  avda: ['avenida'],
  dr: ['doctor', 'doctora'],
  dra: ['doctor', 'doctora'],
  ing: ['ingeniero', 'ingeniera'],
  lic: ['licenciado', 'licenciada'],
  prof: ['profesor', 'profesora'],
  coord: ['coordinacion', 'coordinador', 'coordinadora'],
  depto: ['departamento'],
  dpto: ['departamento'],
  adm: ['administracion'],
  admin: ['administracion'],
  mun: ['municipal', 'municipalidad'],
  munic: ['municipal', 'municipalidad'],
  pcia: ['provincia', 'provincial'],
  prov: ['provincia', 'provincial'],
  gob: ['gobierno']
}).map(([abreviatura, palabras]) => [abreviatura, Object.freeze(palabras)])));

// Lo que abrevia cada una, ya recortado. En un Map: una celda que dice «constructor» no lee el prototipo
const RECORTES_DE_LA_ABREVIATURA = new Map(Object.entries(ABREVIATURAS)
  .map(([abreviatura, palabras]) => [abreviatura, new Set(palabras.map(recortar))]));

// Las palabras vacías de las filas: no se exigen («parques y paseos» está en «Parques, Paseos y Espacios Verdes»). No son
// las del buscador: en una celda, «hay», «total» o «ciudad» pueden ser justo lo que se busca
const VACIAS_DE_LAS_FILAS = new Set('a al de del el en la las lo los y o e u con por para sin'.split(' '));

// «Nº 8», «N° 8» y «Nro. 8» son «numero 8»; «Bº» y «B°», «barrio». Se cambian en la celda y en el texto, ya pasados por
// paraComparar, antes de partirlos en palabras (el texto entero se sigue buscando sin cambiar); el espacio que se suma parte
// «nº8» en dos palabras. `origenes` es lo que el filtro barato busca en la celda sin cambiar
const SIGLAS = [
  { patron: /\bn(?:[º°]|ro(?![a-z]))/g, palabra: 'numero', origenes: ['nº', 'n°', 'nro'] },
  { patron: /\bb[º°]/g, palabra: 'barrio', origenes: ['bº', 'b°'] }
];
const PUEDE_TENER_SIGLAS = /[º°]|nro/;
const sinSiglas = (texto) => (PUEDE_TENER_SIGLAS.test(texto)
  ? SIGLAS.reduce((cambiado, { patron, palabra }) => cambiado.replace(patron, `${palabra} `), texto)
  : texto);

const PALABRA_DE_LA_FILA = /[a-z0-9]+/g;
// Las palabras de una celda o de un texto ya pasados por paraComparar: [a-z0-9]+, sin las vacías de las filas
const palabrasDeLaFila = (texto) => (sinSiglas(texto).match(PALABRA_DE_LA_FILA) ?? [])
  .filter((palabra) => !VACIAS_DE_LAS_FILAS.has(palabra));

// Los textos de una búsqueda y las palabras de cada texto se marcan con un bit de un entero: hasta 30. El modelo manda hasta
// 5 textos de hasta 60 caracteres (TOPES_DE_LAS_SALIDAS), que no llegan a 30 palabras
const BITS = 30;

// Un texto, listo para comparar: el texto entero y sus palabras sin repetir, con la marca de tenerlas todas. Sin palabras
// (solo vacías) o con más de 30, vale solo el texto entero
const prepararTexto = (entero) => {
  const unicas = [...new Set(palabrasDeLaFila(entero))];
  const palabras = unicas.length <= BITS ? unicas : [];
  return { entero, palabras, todas: 2 ** palabras.length - 1 };
};

/**
 * A qué palabras de los textos vale una palabra de una celda: `porRecorte` va del recorte de la palabra de la celda, y
 * `porAbreviatura`, de una abreviatura de la celda, a una lista con las marcas de las palabras de cada texto. Una palabra de
 * un texto vale por su recorte, por los de lo que abrevia (si es una abreviatura) y por las abreviaturas de su recorte.
 */
const clavesDeLosTextos = (textos) => {
  const porRecorte = new Map();
  const porAbreviatura = new Map();
  const marcar = (mapa, clave, t, k) => {
    if (!mapa.has(clave)) mapa.set(clave, new Array(textos.length).fill(0));
    mapa.get(clave)[t] |= 1 << k;
  };
  textos.forEach(({ palabras }, t) => palabras.forEach((palabra, k) => {
    const recorte = recortar(palabra);
    marcar(porRecorte, recorte, t, k);
    for (const suyo of RECORTES_DE_LA_ABREVIATURA.get(palabra) ?? []) marcar(porRecorte, suyo, t, k);
    for (const [abreviatura, recortes] of RECORTES_DE_LA_ABREVIATURA) {
      if (recortes.has(recorte)) marcar(porAbreviatura, abreviatura, t, k);
    }
  }));
  return { porRecorte, porAbreviatura };
};

const escaparParaRegExp = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const EMPIEZA_CON_LETRA = /^[a-z]/;

/**
 * El filtro barato: una celda que no lo cumple no se parte en palabras. Pide un texto entero en cualquier lugar, el recorte
 * de una palabra al empezar una palabra de la celda, una abreviatura como palabra entera o, si se busca «numero» o «barrio»,
 * lo que se cambia por ellos. Un recorte que empieza con un número va en cualquier lugar: en «nro8», el 8 empieza una
 * palabra recién al cambiar la sigla. Es una sola expresión regular: con un includes por aguja, cinco textos de 60
 * caracteres tardaban casi el triple, y una aguja corta suelta («dir») dejaba pasar celdas al azar («dire…»).
 */
const filtroDe = (textos, { porRecorte, porAbreviatura }) => {
  const recortes = [...porRecorte.keys()];
  const sueltas = new Set([...textos.map((texto) => texto.entero), ...recortes.filter((r) => !EMPIEZA_CON_LETRA.test(r))]);
  for (const { palabra, origenes } of SIGLAS) {
    if (porRecorte.has(recortar(palabra))) for (const origen of origenes) sueltas.add(origen);
  }
  const alEmpezar = recortes.filter((r) => EMPIEZA_CON_LETRA.test(r));
  const partes = [...sueltas].map(escaparParaRegExp);
  if (alEmpezar.length > 0) partes.push(`(?<![a-z0-9])(?:${alEmpezar.join('|')})`);
  if (porAbreviatura.size > 0) partes.push(`(?<![a-z0-9])(?:${[...porAbreviatura.keys()].join('|')})(?![a-z0-9])`);
  return new RegExp(partes.join('|'));
};

// Los textos que están en una celda ya pasada por paraComparar, de los que todavía no estaban en la fila (`yaEstan`), como
// máscara: el texto entero dentro de la celda o cada una de sus palabras igual a una de la celda. Se parte si hace falta
const textosEnLaCelda = (celda, textos, claves, yaEstan) => {
  let estan = 0;
  let porPalabras = 0;
  for (let t = 0; t < textos.length; t++) {
    const bit = 1 << t;
    if (yaEstan & bit) continue;
    if (celda.includes(textos[t].entero)) estan |= bit;
    else if (textos[t].palabras.length > 0) porPalabras |= bit;
  }
  if (porPalabras === 0) return estan;
  const marcas = new Array(textos.length).fill(0);
  for (const palabra of sinSiglas(celda).match(PALABRA_DE_LA_FILA) ?? []) {
    if (VACIAS_DE_LAS_FILAS.has(palabra)) continue;
    const delRecorte = claves.porRecorte.get(recortar(palabra));
    const deLaAbreviatura = claves.porAbreviatura.get(palabra);
    if (delRecorte === undefined && deLaAbreviatura === undefined) continue;
    for (let t = 0; t < textos.length; t++) marcas[t] |= (delRecorte?.[t] ?? 0) | (deLaAbreviatura?.[t] ?? 0);
  }
  for (let t = 0; t < textos.length; t++) {
    if ((porPalabras & (1 << t)) && marcas[t] === textos[t].todas) estan |= 1 << t;
  }
  return estan;
};

// Los textos que están en una fila, como máscara: deja de mirar celdas cuando ya están todos
const textosEnLaFila = (fila, textos, claves, filtro, todos) => {
  if (!Array.isArray(fila)) return 0;
  let estan = 0;
  for (let c = 0; c < fila.length && estan !== todos; c++) {
    const celda = paraComparar(fila[c]);
    if (filtro.test(celda)) estan |= textosEnLaCelda(celda, textos, claves, estan);
  }
  return estan;
};

// Los índices en orden, hasta `maximo`: primero la máscara con todos los textos; después, por la suma de los pesos de sus
// textos, de mayor a menor, con el peso de un texto Math.log(1 + filas / filasQueLoTienen); con el mismo lugar, el índice
const indicesEnOrden = (porMascara, cuantosTextos, totalDeFilas, maximo) => {
  const todos = 2 ** cuantosTextos - 1;
  const pesos = Array.from({ length: cuantosTextos }, (_, t) => {
    let conElTexto = 0;
    for (const [mascara, indices] of porMascara) if (mascara & (1 << t)) conElTexto += indices.length;
    return conElTexto > 0 ? Math.log(1 + totalDeFilas / conElTexto) : 0;
  });
  const grupos = [...porMascara].map(([mascara, indices]) => ({
    todos: mascara === todos,
    peso: pesos.reduce((suma, peso, t) => (mascara & (1 << t) ? suma + peso : suma), 0),
    indices
  })).sort((a, b) => (b.todos - a.todos) || (b.peso - a.peso));
  const elegidos = [];
  for (let i = 0; i < grupos.length && elegidos.length < maximo;) {
    let j = i + 1;
    while (j < grupos.length && grupos[j].todos === grupos[i].todos && grupos[j].peso === grupos[i].peso) j++;
    // Las máscaras con el mismo lugar (dos textos con el mismo peso) se mezclan en el orden del archivo
    const indices = j - i === 1 ? grupos[i].indices : grupos.slice(i, j).flatMap((g) => g.indices).sort((a, b) => a - b);
    for (let k = 0; k < indices.length && elegidos.length < maximo; k++) elegidos.push(indices[k]);
    i = j;
  }
  return elegidos;
};

/**
 * Las filas del archivo que tienen los textos de `buscar` (spec 2.3, paso 6, y spec 2026-12-03-datito-mejoras-entrega-1,
 * sección 3): `[{ indice, fila }]`, con `indice` la posición de la fila en `tabla.filas`. Sin tildes ni mayúsculas, un texto
 * está en una fila si una celda lo tiene entero (números y códigos) o tiene cada una de sus palabras, sin las
 * vacías, con el recorte del plural y la vocal final y con las abreviaturas. Primero las que tienen todos los textos;
 * después, el texto más raro pesa más; con el mismo peso, el orden del archivo; hasta `tope`. Sin textos (o solo vacíos),
 * ninguna: un texto vacío estaría en todas. Pasados los 30 textos, los demás no se buscan.
 * Ordenar obliga a recorrer todo el archivo: de cada fila con algún texto se guarda solo su índice, por la máscara de los
 * textos que tiene. El costo con 20.000 filas por 30 columnas está medido en tests/datito-buscador.test.js.
 */
export const buscarFilas = (tabla, textos, tope = TOPES_DE_LA_BUSQUEDA.filas) => {
  const enteros = [...new Set((Array.isArray(textos) ? textos : []).filter((t) => typeof t === 'string').map(paraComparar))]
    .filter((t) => t !== '').slice(0, BITS);
  const filas = esObjeto(tabla) && Array.isArray(tabla.filas) ? tabla.filas : [];
  // Un tope con decimales vale su parte entera; NaN no trae ninguna
  const maximo = Math.max(0, Math.floor(tope));
  if (enteros.length === 0 || !(maximo > 0)) return [];
  const buscados = enteros.map(prepararTexto);
  const claves = clavesDeLosTextos(buscados);
  const filtro = filtroDe(buscados, claves);
  const todos = 2 ** buscados.length - 1;

  const porMascara = new Map();
  for (let indice = 0; indice < filas.length; indice++) {
    const mascara = textosEnLaFila(filas[indice], buscados, claves, filtro, todos);
    if (mascara === 0) continue;
    const indices = porMascara.get(mascara);
    if (indices) indices.push(indice);
    else porMascara.set(mascara, [indice]);
  }
  return indicesEnOrden(porMascara, buscados.length, filas.length, maximo)
    .map((indice) => ({ indice, fila: filas[indice] }));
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
      description: 'El id corto ("1" a "8") de uno de los archivos de ese dataset, o null para el primero.'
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
  if (!esObjeto(valor)) return null;
  const propias = Object.keys(valor);
  return propias.length === claves.length && claves.every((clave) => Object.hasOwn(valor, clave)) ? valor : null;
};

const ESPACIO = /\s/;

// Un texto de buscar ya recortado, hasta 60 caracteres (contados con Array.from): uno más largo se corta en la última palabra
// entera antes de los 60 (si el carácter 61 es un espacio, los 60 son palabras enteras); sin espacios, en los 60
const hastaElLargoDeBuscar = (texto) => {
  const letras = Array.from(texto);
  const tope = TOPES_DE_LAS_SALIDAS.largoDeBuscar;
  if (letras.length <= tope) return texto;
  const primeras = letras.slice(0, tope);
  if (ESPACIO.test(letras[tope])) return primeras.join('').trim();
  const ultimoEspacio = primeras.findLastIndex((letra) => ESPACIO.test(letra));
  return (ultimoEspacio > 0 ? primeras.slice(0, ultimoEspacio) : primeras).join('').trim();
};

// Los textos de buscar (spec 2026-12-03-datito-mejoras-entrega-1, sección 4): los que no son texto o quedan vacíos, afuera;
// los demás, recortados y hasta 60 caracteres; de más de 5, los 5 primeros. Null si no es una lista: es otra forma de salida
const textosDeBuscar = (buscar) => {
  if (!Array.isArray(buscar)) return null;
  return buscar.filter((t) => typeof t === 'string').map((t) => hastaElLargoDeBuscar(t.trim())).filter((t) => t !== '')
    .slice(0, TOPES_DE_LAS_SALIDAS.buscar);
};

// Un objeto nuevo en cada rechazo (Ruling 19): quien lo recibe lo puede cambiar sin tocar el de otro
const noSirve = () => ({ ok: false });

// El id corto de un archivo (spec 2026-12-03-datito-mejoras-entrega-1, sección 2): su lugar, desde "1", entre los que se le
// mostraron al modelo de ese candidato. Va en vez del id del portal: son unos 25 tokens menos por archivo y no se copia mal
const ID_CORTO = /^[1-9][0-9]*$/;

// El id del portal del archivo que el modelo pidió por su id corto, o null si no es uno de los `mostrados` (los ids del portal
// de los archivos de ese candidato, en el orden en que fueron al modelo): un lugar que no existe, el id del portal, "" o lo
// que no es un texto
const recursoDelIdCorto = (idCorto, mostrados) => {
  if (typeof idCorto !== 'string' || !ID_CORTO.test(idCorto) || !Array.isArray(mostrados)) return null;
  const recursoId = mostrados[Number(idCorto) - 1];
  return typeof recursoId === 'string' && recursoId !== '' ? recursoId : null;
};

/**
 * La salida de la llamada 1 (elegir, spec 2.3, paso 5, y spec 2026-12-03-datito-mejoras-entrega-1, secciones 2 y 4), ya leída
 * o como texto JSON, con `contexto = { candidatos, archivos }`: los ids de los datasets candidatos y, por cada uno, los ids del
 * portal de los archivos que se le mostraron al modelo, en ese orden (`Map<datasetId, string[]>`). No se usa (`{ ok: false }`,
 * y se responde con el respaldo) si no tiene exactamente las claves del esquema, si el tipo es desconocido, si `dataset_id` no
 * está entre los candidatos, si `buscar` no es una lista o si `usa_memoria` no es un booleano; tampoco `filas`, `dataset` o
 * `cuenta` sin un dataset. Lo apenas pasado se recorta en vez de tirar una buena elección: de `buscar`, los textos que no son
 * texto o quedan vacíos se sacan, uno de más de 60 caracteres se corta en la última palabra entera y de más de 5 quedan los 5
 * primeros; un `recurso_id` que no es uno de los ids cortos de ese candidato es null (se lee el primero de legiblesEnOrden).
 * Devuelve `{ ok: true, eleccion: { tipo, datasetId, recursoId, buscar, usaMemoria } }`, con `recursoId` ya traducido al id del
 * portal: `no_esta`, `fuera_de_tema` y `sin_contexto` salen sin dataset ni archivo, y `buscar` queda solo en `filas` y `cuenta`.
 * Nunca tira.
 */
export const validarEleccion = (salida, contexto) => {
  const { candidatos: ids, archivos } = contexto ?? {};
  const valor = salidaCon(salida, ESQUEMA_ELEGIR.required);
  if (valor === null) return noSirve();
  const { tipo, dataset_id: datasetId, usa_memoria: usaMemoria } = valor;
  if (!TIPOS_DE_ELECCION.includes(tipo) || typeof usaMemoria !== 'boolean') return noSirve();
  const buscar = textosDeBuscar(valor.buscar);
  if (buscar === null) return noSirve();

  if (datasetId !== null && !(Number.isSafeInteger(datasetId) && Array.isArray(ids) && ids.includes(datasetId))) return noSirve();
  if (datasetId === null && TIPOS_CON_DATASET.has(tipo)) return noSirve();
  // Un archivo que no es uno de los mostrados a ese candidato es «ninguno en particular»
  const mostrados = datasetId !== null && archivos instanceof Map ? archivos.get(datasetId) : null;
  const recursoId = recursoDelIdCorto(valor.recurso_id, mostrados);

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
 * La salida de la llamada 2 (redactar, spec 2.3, paso 7, y spec 2026-12-03-datito-mejoras-entrega-1, sección 4), ya leída o
 * como texto JSON, con `cantidadDeFilas` las filas que recibió el modelo. No se usa si no tiene exactamente `texto` y `filas`,
 * si el texto (recortado) está vacío o pasa de 700 caracteres (con Array.from), o si `filas` no es una lista. De `filas`, los
 * índices repetidos, los que no son un entero entre 0 y cantidadDeFilas - 1 y los de más se descartan: quedan los 10 primeros
 * válidos, sin repetir y en su orden. Devuelve `{ ok: true, texto, filas }`, con el texto recortado. Nunca tira.
 */
export const validarRedaccion = (salida, cantidadDeFilas) => {
  const valor = salidaCon(salida, ESQUEMA_REDACTAR.required);
  if (valor === null || typeof valor.texto !== 'string') return noSirve();
  const texto = valor.texto.trim();
  if (texto === '' || Array.from(texto).length > TOPES_DE_LAS_SALIDAS.texto) return noSirve();
  if (!Array.isArray(valor.filas)) return noSirve();
  const cantidad = Number.isSafeInteger(cantidadDeFilas) ? cantidadDeFilas : 0;
  const filas = [];
  for (const indice of valor.filas) {
    if (filas.length === TOPES_DE_LAS_SALIDAS.filas) break;
    if (Number.isSafeInteger(indice) && indice >= 0 && indice < cantidad && !filas.includes(indice)) filas.push(indice);
  }
  return { ok: true, texto, filas };
};

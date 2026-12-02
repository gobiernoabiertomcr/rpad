/**
 * Datito en Datasets, entrega 2 (spec 2026-12-01-datito-fichas-y-cuentas, secciones 1, 3.3, 3.4 y 5): las cuentas, puras (sin
 * pool, sin Date, sin red). La cifra la pone siempre el código, nunca el modelo: `plantear` (la llamada 2) solo elige la
 * operación, la columna, los filtros y una frase con huecos.
 *
 * - `validarPlan`: la salida de `plantear` contra la ficha revisada (spec 3.4). Un plan inválido es el respaldo de siempre.
 * - `calcularCuenta`: una pasada sobre las filas de la tabla, sin cambiarlas (las comparten las preguntas en curso) y sin
 *   guardarlas: solo los contadores de la cuenta.
 * - `validarFrase` y `armarCuenta`: la frase del modelo, con los huecos llenos por el código, o la del código; el destacado
 *   (la cifra grande, su unidad y la línea de abajo) y «Cómo lo calculé», que arma el servidor y el panel imprime tal cual
 *   (spec 1 y 5).
 *
 * Los números se leen en datitoNumeros.js (Ruling 7); las reglas de «Filas que no entran», la columna fija y las fechas, en
 * datitoFichas.js: una sola regla para la ficha y para las cuentas.
 *
 * Decisiones con su motivo, que se podrían «arreglar» de buena fe:
 * - Con una columna «No: es un valor de cada fecha», la cuenta usa solo las filas de la fecha más nueva de las que quedan
 *   después de los filtros (con «en 2025», el último corte de 2025): sumar el plantel de 14 cortes daría 14 veces el plantel.
 *   Pasa cuando la columna de la cuenta es así y, en contar y porcentaje (que no tienen columna), cuando la tabla tiene una
 *   columna así y una fecha. Sumar otra columna de esa tabla («altas», que sí se suma) no se restringe. El corte es el más
 *   nuevo con un valor que se lee en la columna de la cuenta: un último corte todo en «-» no deja la cuenta sin filas.
 * - El control automático de los números mira la columna de la cuenta en toda la tabla (las filas que pasan las reglas),
 *   no solo en las filas de la pregunta (Ruling 14): manda a revisar el archivo entero, y una pregunta de 4 filas con una
 *   sin número no puede hacerlo.
 * - `formatoDelArchivo` es obligatorio y el formato de los números de la ficha vale solo en un CSV (Ruling 10): una celda
 *   numérica de un XLSX o un GeoJSON llega con punto decimal. Uno que guarda los números como texto con punto de miles
 *   («12.345», ninguno con punto decimal) va a revisar (Ruling 41): leído con punto daría mil veces menos. Las sumas van con
 *   suma compensada (Neumaier): los montos salen al centavo.
 * - El resultado suma `hojas` (las hojas o capas de la tabla, para «Cómo lo calculé»), `valores_encontrados` (los valores
 *   de los filtros que están en las filas de la cuenta: solo esos habilitan sus números en la frase), `en_el_archivo` y, en
 *   una cuenta por categoría,
 *   `columna` (la que agrupó, que puede ser una que «se filtra siempre»): `armarCuenta` no recibe la tabla.
 * - Con una fecha tomada, la frase del modelo tiene que nombrarla con `{fecha}`; si no, va la del código.
 * - El total de una cuenta por categoría (el destacado) es el de la misma cuenta sin agrupar, no siempre la suma de los
 *   grupos: al contar distintos, los distintos de todas las filas (una línea pasa por varios barrios: 2, 2 y 1 son 3, y el
 *   destacado dice «sin repetir»); al promediar, el promedio de todas las filas, nunca el de los promedios (15, 35 y 50 de
 *   promedio en grupos de 2, 2 y 1 filas dan 30, no 33,33). Repartida por una columna «Se filtra siempre» con más de un
 *   valor, no hay total ni destacado (Ruling 21): la ficha dice que esos valores no se juntan, y queda solo la tabla.
 * - Una columna «Se filtra siempre» con dos o más valores en el plan va como sin valor, pero solo con esos (Ruling 22): la
 *   cuenta por cada uno, sin total; con otra operación o agrupando por otra columna, falta el filtro. Si no, «¿votos para
 *   intendente y concejal?» sumaría los dos cargos.
 * - `falta_filtro` trae hasta 10 valores (los más frecuentes): el texto nombra 5 y, con más, dice «entre otros» (Ruling 12).
 * - El modelo escribe la frase sin conocer el resultado (Rulings 25 y 26): la frase no nombra un mes que el plan no tomó (sin
 *   mes, la cuenta es de todo el año) ni, en una cuenta por categoría, ningún grupo, de todos los que hay y no solo de los 10
 *   que se muestran («el barrio con más pasajeros fue …» lo inventaría). Con dos o más grupos, tampoco uno que sea el valor
 *   de un filtro, ni, con uno solo, el encontrado de un filtro de varios valores (Ruling 27): una comparación («A tuvo más
 *   que B») la hace el código. Tampoco dice «hoy», «ahora», «actualmente» ni «en la actualidad» sin un corte de fecha: sin
 *   él, la cuenta es de todas las fechas (Ruling 27). Si lo hace, va la frase del código, que nombra el período del plan
 *   («en 2024», «en marzo de 2024») para no perder lo que se preguntó.
 * - La frase tampoco repite la unidad después de `{resultado}` (Ruling 39) ni nombra un valor de una Categoría que la cuenta
 *   no filtró (Ruling 42: «En el barrio Centro hay {resultado}.» con las paradas de todo el archivo). Con un filtro que
 *   coincide a medias va siempre la del código, con un aviso (A5) que distingue el valor que no figura en el archivo del que
 *   está pero no tiene filas que cumplan lo demás (otro filtro, el período o el corte): decir «no figura» de un valor que
 *   figura sería falso. La del modelo se escribió para todos.
 * - Contar con una pregunta que nombra la unidad de un Número que se suma, y no lo que se cuenta, es un plan inválido (A1):
 *   «¿Cuántas castraciones…?» contaba los registros. Mejor sin cifra que con la de otra cosa.
 * - El detalle del destacado dice los valores de los filtros como figuran en el archivo y, sin filtros ni fecha, «en todo el
 *   archivo» (A4 y A6): la frase del modelo puede afirmar un filtro que el plan no tiene, y el destacado es lo que se ve.
 */
import { paraComparar, textoDe } from './datitoReglas.js';
import { formaDe, filtroDeLasReglas, columnaFijaDe, claveDeFecha, claveDeAnioMes, TOPE_DEL_MOTIVO } from './datitoFichas.js';
import { tieneDato, leerNumero, limpiarNumero, PUNTO_DE_MILES, SOLO_CON_PUNTO } from './datitoNumeros.js';

export { leerNumero };

export const OPERACIONES = Object.freeze(['contar', 'sumar', 'promediar', 'mayor', 'menor', 'porcentaje']);
export const TOPES_DE_LA_CUENTA = Object.freeze({ grupos: 10, filtros: 5, valores: 10, frase: 300 });
// El control automático (spec 3.3): más de 1 de cada 10 filas con dato de la columna de la cuenta que no se leen como número
export const UMBRAL_SIN_NUMERO = 0.1;
// El largo de un valor de un filtro (Array.from), como los valores que ve `plantear` (spec 3.4): lo escribe el modelo y se
// publica en «Filtros»
const LARGO_DE_UN_VALOR = 60;
// Un año escrito en una frase: cuatro cifras de 1900 a 2099
const UN_ANIO = /^(19|20)\d{2}$/;

// Las operaciones que leen una columna Número, y las que pueden ir por categoría
const CON_NUMERO = new Set(['sumar', 'promediar', 'mayor', 'menor']);
const AGRUPAN = new Set(['contar', 'sumar', 'promediar']);
// Un filtro por valor va en una Categoría, un Texto o un Código (spec 3.3); la fecha, en `fecha`
const SE_FILTRAN = new Set(['categoria', 'texto', 'codigo']);
const CLAVES_DEL_PLAN = Object.freeze(['tabla', 'operacion', 'columna', 'agrupar_por', 'filtros', 'fecha', 'porcentaje_de', 'frase']);
const CLAVES_DEL_FILTRO = Object.freeze(['columna', 'valores']);
const CLAVES_DE_LA_FECHA = Object.freeze(['anio', 'mes']);
const HUECO = /\{(resultado|fecha|fila)\}/g;
const NUMERO = /\d+(?:[.,]\d+)*/g;
const CONDICIONES = Object.freeze({ es: 'es', no_es: 'no es', contiene: 'contiene', vacia: 'está vacía' });
// Los meses en palabras, para la línea de abajo del destacado («en marzo de 2025»)
const MESES = Object.freeze(['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre',
  'noviembre', 'diciembre']);
// Los meses que puede escribir una frase del modelo, también «setiembre», con su número (Ruling 25)
const MES_EN_PALABRAS = new Map([...MESES.map((mes, i) => [mes, i + 1]), ['setiembre', 9]]);

const esObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const caracteres = (texto) => Array.from(texto).length;
const conClaves = (valor, claves) => esObjeto(valor) && Object.keys(valor).length === claves.length
  && claves.every((clave) => Object.hasOwn(valor, clave));
// Un objeto nuevo en cada rechazo: quien lo recibe lo puede cambiar sin tocar el de otro
const noSirve = () => ({ ok: false });
// 'A', 'A o B', 'A, B o C' (y con «y»)
const lista = (textos, conector) => (textos.length < 2
  ? textos.join('')
  : `${textos.slice(0, -1).join(', ')} ${conector} ${textos.at(-1)}`);
const conMayuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

const congelar = (valor) => {
  if (valor !== null && typeof valor === 'object') {
    for (const sub of Object.values(valor)) congelar(sub);
    Object.freeze(valor);
  }
  return valor;
};

// ---------------------------------------------------------------------------------------------------------------------
// El esquema de `plantear` (spec 3.4). Como los de datitoReglas.js: objetos cerrados, todo en required, y los topes en la
// descripción (la salida de forma fija de la API no acepta maxLength ni maxItems): los controla validarPlan

const filtroDelEsquema = (description) => ({
  type: 'object',
  properties: {
    columna: { type: 'string', description: 'El nombre exacto de una columna de la tabla.' },
    valores: {
      type: 'array',
      items: { type: 'string' },
      description: `Los valores, escritos como figuran en la ficha, de hasta ${LARGO_DE_UN_VALOR} caracteres cada uno.`
    }
  },
  required: [...CLAVES_DEL_FILTRO],
  additionalProperties: false,
  description
});

export const ESQUEMA_PLANTEAR = congelar({
  type: 'object',
  properties: {
    tabla: { type: 'integer', description: 'El número de la tabla de la ficha sobre la que va la cuenta (0 si hay una sola).' },
    operacion: {
      type: 'string',
      enum: [...OPERACIONES],
      description: 'contar (las filas, o los valores distintos de lo que se cuenta), sumar, promediar, mayor, menor o '
        + 'porcentaje (las filas que cumplen porcentaje_de, sobre las que tienen dato en esa columna).'
    },
    columna: {
      anyOf: [{ type: 'string' }, { type: 'null' }],
      description: 'La columna Número de la cuenta para sumar, promediar, mayor o menor; null para contar y porcentaje.'
    },
    agrupar_por: {
      anyOf: [{ type: 'string' }, { type: 'null' }],
      description: `Una columna Categoría para contar, sumar o promediar por cada uno de sus valores (los `
        + `${TOPES_DE_LA_CUENTA.grupos} con más), o null.`
    },
    filtros: {
      type: 'array',
      items: filtroDelEsquema('Un filtro por valor: las filas cuya columna es alguno de los valores.'),
      description: `Hasta ${TOPES_DE_LA_CUENTA.filtros} filtros por valor, cada uno con una columna Categoría, Texto o Código y `
        + `de 1 a ${TOPES_DE_LA_CUENTA.valores} valores. La fecha no va acá: va en fecha.`
    },
    fecha: {
      anyOf: [{
        type: 'object',
        properties: {
          anio: { type: 'integer', description: 'El año, de cuatro cifras.' },
          mes: { anyOf: [{ type: 'integer' }, { type: 'null' }], description: 'El mes, de 1 a 12, o null para todo el año.' }
        },
        required: [...CLAVES_DE_LA_FECHA],
        additionalProperties: false
      }, { type: 'null' }],
      description: 'El año (y el mes) de la fecha o el período de la tabla, o null si la pregunta no lo dice.'
    },
    porcentaje_de: {
      anyOf: [filtroDelEsquema('Las filas que se cuentan para el porcentaje.'), { type: 'null' }],
      description: 'Para porcentaje: el filtro de las filas que se cuentan; null en las otras operaciones.'
    },
    frase: {
      type: 'string',
      description: `La respuesta, de hasta ${TOPES_DE_LA_CUENTA.frase} caracteres, sin ninguna cifra ni fecha del resultado: `
        + '{resultado} (obligatorio, salvo al agrupar, donde no va) lo llena el código con la cifra; {fecha}, con la fecha '
        + 'que se tomó; {fila}, con lo que nombra la fila del mayor o el menor.'
    }
  },
  required: [...CLAVES_DEL_PLAN],
  additionalProperties: false
});

// ---------------------------------------------------------------------------------------------------------------------
// Las columnas de una tabla de la ficha

// Las columnas de una tabla de la ficha por su nombre y, en una tabla de varias hojas, la columna fija (`hoja` o `capa`)
// como una Categoría más (spec 3.4), si la tabla no tiene ya una columna con ese nombre
const columnasDe = (tabla, columnaFija) => {
  const columnas = new Map();
  for (const columna of Array.isArray(tabla.columnas) ? tabla.columnas : []) {
    if (esObjeto(columna) && typeof columna.nombre === 'string' && !columnas.has(columna.nombre)) columnas.set(columna.nombre, columna);
  }
  const variasHojas = Array.isArray(tabla.hojas) && tabla.hojas.length > 1;
  if (['hoja', 'capa'].includes(columnaFija) && variasHojas && !columnas.has(columnaFija)) {
    columnas.set(columnaFija, { nombre: columnaFija, tipo: 'categoria', se_filtra_siempre: false });
  }
  return columnas;
};

/**
 * La columna que obliga a tomar solo la fecha más nueva (spec 3.3), o null: la de la cuenta, si es «No: es un valor de cada
 * fecha»; en contar y porcentaje, la primera así de la tabla, si la tabla tiene una fecha (sin fecha, se cuentan las filas).
 */
const columnaPorFecha = (tabla, plan) => {
  const columnas = columnasDe(tabla, null);
  if (CON_NUMERO.has(plan.operacion)) {
    const deLaCuenta = columnas.get(plan.columna);
    return deLaCuenta?.tipo === 'numero' && deLaCuenta.se_suma === 'no_fechas' ? deLaCuenta.nombre : null;
  }
  if (!esObjeto(tabla.fecha)) return null;
  return [...columnas.values()].find((columna) => columna.tipo === 'numero' && columna.se_suma === 'no_fechas')?.nombre ?? null;
};

// ---------------------------------------------------------------------------------------------------------------------
// El plan (spec 3.4)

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

// Un filtro `{ columna, valores }` de una columna que se filtra, con 1 a 10 valores de texto de hasta 60 caracteres,
// recortados; o null
const filtroDe = (filtro, columnas) => {
  if (!conClaves(filtro, CLAVES_DEL_FILTRO) || typeof filtro.columna !== 'string') return null;
  if (!SE_FILTRAN.has(columnas.get(filtro.columna)?.tipo)) return null;
  const { valores } = filtro;
  if (!Array.isArray(valores) || valores.length === 0 || valores.length > TOPES_DE_LA_CUENTA.valores) return null;
  if (!valores.every((valor) => typeof valor === 'string' && valor.trim() !== '')) return null;
  const recortados = valores.map((valor) => valor.trim());
  if (recortados.some((valor) => caracteres(valor) > LARGO_DE_UN_VALOR)) return null;
  return { columna: filtro.columna, valores: recortados };
};

// La fecha del plan: null, `{ anio, mes }` (un año de 4 cifras, un mes de 1 a 12 o null) sobre la fecha de la tabla (con un
// mes, la tabla tiene que poder leerlo: una columna de fecha o una de mes), o undefined si no sirve
const fechaDe = (fecha, deLaTabla) => {
  if (fecha === null) return null;
  if (!conClaves(fecha, CLAVES_DE_LA_FECHA) || !esObjeto(deLaTabla)) return undefined;
  const { anio, mes } = fecha;
  if (!Number.isSafeInteger(anio) || anio < 1000 || anio > 9999) return undefined;
  if (mes !== null && !(Number.isSafeInteger(mes) && mes >= 1 && mes <= 12)) return undefined;
  if (mes !== null && deLaTabla.tipo === 'anio_mes' && !deLaTabla.mes) return undefined;
  return { anio, mes };
};

// Los huecos de la frase son los conocidos y no quedan llaves sueltas
const soloHuecosConocidos = (frase) => !/[{}]/.test(frase.replace(HUECO, ''));

// Las palabras de un texto, sin tildes ni mayúsculas («Barrio Ñandú» → barrio, nandu)
const palabrasDe = (texto) => paraComparar(texto).split(/[^a-z0-9]+/).filter(Boolean);
// La misma palabra en singular o en plural simple (una «s» o «es» final): mes y meses, castración y castraciones. El plural
// solo con palabras de tres letras o más: «m» no es «mes»
const mismaPalabra = (a, b) => a === b
  || (Math.min(a.length, b.length) > 2 && (`${a}s` === b || `${b}s` === a || `${a}es` === b || `${b}es` === a));
const ARTICULOS = new Set(['el', 'la', 'los', 'las', 'lo', 'un', 'una', 'unos', 'unas']);
// Las palabras de un nombre sin los artículos del principio («las obras de pavimento» → obras, de, pavimento)
const sinArticulos = (nombre) => {
  const palabras = typeof nombre === 'string' ? palabrasDe(nombre) : [];
  let desde = 0;
  while (desde < palabras.length - 1 && ARTICULOS.has(palabras[desde])) desde++;
  return palabras.slice(desde);
};
// La primera palabra de un nombre, sin artículo, o null
const primeraPalabraDe = (nombre) => sinArticulos(nombre)[0] ?? null;
// Si el texto nombra el nombre entero (una unidad: «metros cuadrados») como palabras seguidas, sin tildes ni mayúsculas y en
// singular o en plural simple
const nombraElNombre = (texto, nombre) => {
  const palabras = palabrasDe(texto);
  const buscadas = sinArticulos(nombre);
  if (buscadas.length === 0) return false;
  for (let i = 0; i + buscadas.length <= palabras.length; i++) {
    if (buscadas.every((buscada, j) => mismaPalabra(palabras[i + j], buscada))) return true;
  }
  return false;
};
// Si el texto nombra la primera palabra del nombre, sin artículo (lo que se cuenta: «obras de pavimento» se nombra con «obras»)
const nombraLaPrimeraPalabra = (texto, nombre) => {
  const primera = primeraPalabraDe(nombre);
  return primera !== null && palabrasDe(texto).some((palabra) => mismaPalabra(palabra, primera));
};

/**
 * Si contar cuenta filas donde la pregunta pide lo que mide una columna (A1, la prueba con Haiku real: «¿Cuántas castraciones
 * se hicieron?» contó los registros mensuales en vez de sumar las castraciones): la pregunta nombra la unidad de una columna
 * Número de la tabla que se suma («Sí» o «No: es un valor de cada fecha») y no nombra la primera palabra de lo que se cuenta ni
 * de lo que es cada fila. Las unidades de una o dos letras («m», «kg») no se miran: «m» y «mes» se confundirían. Sin la
 * pregunta no se puede saber: no frena.
 */
const cuentaFilasEnVezDeSumar = (pregunta, tabla, columnas) => {
  if (typeof pregunta !== 'string' || pregunta.trim() === '') return false;
  const nombraUnaUnidad = [...columnas.values()].some((columna) => columna.tipo === 'numero'
    && ['si', 'no_fechas'].includes(columna.se_suma) && typeof columna.unidad === 'string'
    && caracteres(columna.unidad.trim()) > 2 && nombraElNombre(pregunta, columna.unidad));
  if (!nombraUnaUnidad) return false;
  const nombres = [tabla.se_cuenta, tabla.cada_fila].filter(esObjeto).flatMap(({ una, varias }) => [una, varias]);
  return !nombres.some((nombre) => nombraLaPrimeraPalabra(pregunta, nombre));
};

/**
 * La salida de `plantear`, ya leída o como texto JSON, contra la ficha revisada. `columnaFija` es la de la tabla leída
 * (`columnaFijaDe(tabla)`): la hoja o la capa vale como Categoría en una tabla de la ficha con varias hojas. No sirve
 * (`{ ok: false }`) si no tiene exactamente las claves del esquema, si la tabla no está en la ficha, si la operación no es
 * una de OPERACIONES o si alguna columna no está en esa tabla, con su nombre exacto, o su tipo no admite lo que se pide:
 * - sumar, una columna Número que se suma entre filas o que es un valor de cada fecha (un promedio o un porcentaje, no);
 *   promediar, el mayor y el menor, cualquier Número;
 * - contar y porcentaje, sin columna (en contar vale la de «Qué se cuenta», y queda null);
 * - agrupar, por una Categoría, solo al contar, sumar o promediar;
 * - hasta 5 filtros por valor, en una Categoría, un Texto o un Código, con 1 a 10 valores de texto de hasta 60 caracteres;
 * - la fecha, sobre la fecha o el período de la tabla; el porcentaje lleva su filtro, y las otras operaciones no;
 * - la frase, un texto sin huecos desconocidos (lo demás de la frase lo mira `validarFrase`: una frase mala con un plan
 *   bueno da la frase del código, no el respaldo);
 * - contar no sirve si `pregunta` nombra la unidad (de tres letras o más) de una columna Número de la tabla que se suma y no
 *   nombra la primera palabra de lo que se cuenta ni de lo que es cada fila (A1: «¿Cuántas castraciones…?» se suma, no se
 *   cuenta); sin la pregunta no se mira.
 * Un valor de un filtro que no está en la columna no invalida el plan: da «ninguna fila». Devuelve
 * `{ ok: true, plan }` con los textos recortados. Nunca tira.
 */
export const validarPlan = (salida, ficha, { columnaFija = null, pregunta = null } = {}) => {
  const valor = salidaCon(salida, CLAVES_DEL_PLAN);
  if (valor === null || !esObjeto(ficha) || !Array.isArray(ficha.tablas)) return noSirve();
  const { tabla: numero, operacion } = valor;
  if (!Number.isSafeInteger(numero) || numero < 0 || numero >= ficha.tablas.length || !esObjeto(ficha.tablas[numero])) return noSirve();
  if (!OPERACIONES.includes(operacion)) return noSirve();
  const tabla = ficha.tablas[numero];
  const columnas = columnasDe(tabla, columnaFija);

  let { columna } = valor;
  if (CON_NUMERO.has(operacion)) {
    const deLaCuenta = typeof columna === 'string' ? columnas.get(columna) : undefined;
    if (deLaCuenta?.tipo !== 'numero') return noSirve();
    if (operacion === 'sumar' && !['si', 'no_fechas'].includes(deLaCuenta.se_suma)) return noSirve();
  } else if (columna !== null) {
    const seCuenta = esObjeto(tabla.se_cuenta) ? tabla.se_cuenta : {};
    if (!(operacion === 'contar' && seCuenta.tipo === 'distintos' && columna === seCuenta.columna)) return noSirve();
    columna = null;
  }

  const agruparPor = valor.agrupar_por;
  if (agruparPor !== null) {
    if (!AGRUPAN.has(operacion) || typeof agruparPor !== 'string' || columnas.get(agruparPor)?.tipo !== 'categoria') return noSirve();
  }

  if (!Array.isArray(valor.filtros) || valor.filtros.length > TOPES_DE_LA_CUENTA.filtros) return noSirve();
  const filtros = valor.filtros.map((filtro) => filtroDe(filtro, columnas));
  if (filtros.includes(null)) return noSirve();

  const fecha = fechaDe(valor.fecha, tabla.fecha);
  if (fecha === undefined) return noSirve();

  let porcentajeDe = null;
  if (operacion === 'porcentaje') {
    porcentajeDe = filtroDe(valor.porcentaje_de, columnas);
    if (porcentajeDe === null) return noSirve();
  } else if (valor.porcentaje_de !== null) return noSirve();

  if (typeof valor.frase !== 'string' || !soloHuecosConocidos(valor.frase)) return noSirve();
  if (operacion === 'contar' && cuentaFilasEnVezDeSumar(pregunta, tabla, columnas)) return noSirve();
  return {
    ok: true,
    plan: {
      tabla: numero, operacion, columna, agrupar_por: agruparPor, filtros, fecha, porcentaje_de: porcentajeDe, frase: valor.frase.trim()
    }
  };
};

// Un texto como sus palabras entre espacios, para buscar una secuencia de palabras enteras sin tildes ni mayúsculas
const enPalabras = (texto) => ` ${palabrasDe(texto).join(' ')} `;
// Un texto en palabras sin las apariciones de cada uno de esos textos, como palabras enteras
const sinLosTextos = (texto, textos) => {
  let queda = enPalabras(texto);
  for (const otro of textos) {
    const palabras = enPalabras(otro);
    if (palabras.trim() === '') continue;
    while (queda.includes(palabras)) queda = queda.replace(palabras, ' ');
  }
  return queda;
};

// Lo que puede seguir a {resultado} (Ruling 39): el final, la puntuación o uno de estos conectores. La cifra ya lleva su
// unidad o lo que se cuenta: «{resultado} pasajeros» saldría «1.234 pasajeros pasajeros» (7 de 12 frases en la prueba con
// Haiku real)
const CONECTORES = new Set(['de', 'del', 'en', 'por', 'entre', 'con', 'al', 'a', 'y', 'o', 'que', 'para', 'sobre', 'desde',
  'hasta', 'segun', 'durante', 'sin']);
const RESULTADO = '{resultado}';
// Tampoco la unidad detrás de puntuación, conectores o artículos: «{resultado} de pasajeros», «{resultado} (pasajeros)».
// `unidad` es lo que la cifra ya lleva: la unidad de la columna o, al contar, el plural de «Qué se cuenta»
const sigueBienAlResultado = (frase, unidad) => {
  const deLaUnidad = primeraPalabraDe(unidad);
  for (let desde = frase.indexOf(RESULTADO); desde !== -1; desde = frase.indexOf(RESULTADO, desde + 1)) {
    const resto = frase.slice(desde + RESULTADO.length).trimStart();
    const palabra = /^[\p{L}\p{N}]+/u.exec(resto);
    if (palabra !== null ? !CONECTORES.has(paraComparar(palabra[0])) : resto.startsWith('{')) return false;
    if (deLaUnidad === null) continue;
    const siguiente = palabrasDe(resto).find((otra) => !CONECTORES.has(otra) && !ARTICULOS.has(otra));
    if (siguiente !== undefined && mismaPalabra(siguiente, deLaUnidad)) return false;
  }
  return true;
};

// Los números escritos en esos textos («2025», «1.234,5», el 7 de «Línea 7»)
const numerosDe = (textos) => new Set(textos.filter((texto) => typeof texto === 'string').flatMap((texto) => texto.match(NUMERO) ?? []));

/**
 * La frase de `plantear` se usa si es un texto de hasta 300 caracteres (Array.from) con solo los huecos `{resultado}`,
 * `{fecha}` y `{fila}`: `{resultado}` está, salvo en una cuenta por categoría (donde no se puede llenar: no va); `{fila}`,
 * solo en el mayor y el menor; y cada número suelto de la frase está en la pregunta, en los valores de los filtros o es el
 * año del plan (un año de la pregunta, «en 2025», sí; una cifra copiada, no). Un año de la frase (cuatro cifras de 1900 a
 * 2099) es, con un año en el plan, ese año: la pregunta puede nombrar otro («comparado con 2024») que la cuenta no usó; y,
 * sin año en el plan, uno de los valores de los filtros (Ruling 17): si el modelo olvidó el filtro de la fecha, el total de
 * todos los años no puede salir como el de 2024. El mes del plan no habilita números. Un mes en palabras (sin tildes ni
 * mayúsculas, también «setiembre») es solo el del plan: sin mes en el plan la cuenta es de todo el año (Ruling 25). Antes de
 * buscarlo se saca de la frase cada valor de los filtros, entero (es un nombre: «25 de Mayo», que no habilita «mayo» suelto),
 * y no cuentan las palabras de la columna de la cuenta (una tabla ancha suma la columna «Marzo») (Ruling 26). Lo que sigue a
 * `{resultado}` es el final, la puntuación o un conector (de, en, por, entre, con, y, que…), y la primera palabra que no es
 * un conector ni un artículo no es la de `unidad` (lo que la cifra ya lleva): «{resultado} pasajeros» o «{resultado} de
 * pasajeros» la repetirían (Ruling 39). `armarCuenta` le pasa solo los valores de los filtros que están en las filas de la
 * cuenta y mira si los huecos se pueden llenar con el resultado. Nunca tira.
 */
export const validarFrase = (frase, { pregunta, plan, unidad = null } = {}) => {
  if (typeof frase !== 'string') return false;
  const recortada = frase.trim();
  if (recortada === '' || caracteres(recortada) > TOPES_DE_LA_CUENTA.frase || !soloHuecosConocidos(recortada)) return false;
  if (!sigueBienAlResultado(recortada, unidad)) return false;
  const deLaCuenta = esObjeto(plan) ? plan : {};
  const huecos = new Set(Array.from(recortada.matchAll(HUECO), ([, hueco]) => hueco));
  const porCategoria = typeof deLaCuenta.agrupar_por === 'string';
  if (huecos.has('resultado') === porCategoria) return false;
  if (huecos.has('fila') && !['mayor', 'menor'].includes(deLaCuenta.operacion)) return false;
  const filtros = [...(Array.isArray(deLaCuenta.filtros) ? deLaCuenta.filtros : []), deLaCuenta.porcentaje_de].filter(esObjeto);
  const anio = esObjeto(deLaCuenta.fecha) && Number.isSafeInteger(deLaCuenta.fecha.anio) ? String(deLaCuenta.fecha.anio) : null;
  const valores = filtros.flatMap((filtro) => (Array.isArray(filtro.valores) ? filtro.valores : []))
    .filter((valor) => typeof valor === 'string');
  const deLosFiltros = numerosDe(valores);
  const permitidos = new Set([...numerosDe([pregunta]), ...deLosFiltros, ...(anio === null ? [] : [anio])]);
  const esUnAnioPermitido = (numero) => !UN_ANIO.test(numero) || (anio === null ? deLosFiltros.has(numero) : numero === anio);
  const sinHuecos = recortada.replace(HUECO, ' ');
  if (![...numerosDe([sinHuecos])].every((numero) => permitidos.has(numero) && esUnAnioPermitido(numero))) return false;
  const mes = esObjeto(deLaCuenta.fecha) && Number.isSafeInteger(deLaCuenta.fecha.mes) ? deLaCuenta.fecha.mes : null;
  const deLaColumna = new Set(typeof deLaCuenta.columna === 'string' ? palabrasDe(deLaCuenta.columna) : []);
  return sinLosTextos(sinHuecos, valores).split(' ').filter(Boolean)
    .every((palabra) => !MES_EN_PALABRAS.has(palabra) || MES_EN_PALABRAS.get(palabra) === mes || deLaColumna.has(palabra));
};

// ---------------------------------------------------------------------------------------------------------------------
// El cálculo (spec 3.3)

const paraRevisar = (motivo) => ({ tipo: 'para_revisar', motivo });

// Un AAAA-MM-DD se escribe dd/mm/aaaa; cualquier otra forma, tal cual figura en el archivo (spec 1)
const textoDeFecha = (texto) => {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : texto;
};

// La fila que nombra el resultado (el mayor o el menor): un AAAA-MM exacto, con el mes en palabras («2018-07» → «julio de
// 2018», A3); lo demás, como `textoDeFecha`
const UN_ANIO_Y_MES = /^(\d{4})-(0[1-9]|1[0-2])$/;
const textoDeLaFila = (texto) => {
  const partes = UN_ANIO_Y_MES.exec(texto);
  return partes ? `${MESES[Number(partes[2]) - 1]} de ${partes[1]}` : textoDeFecha(texto);
};

// La fecha de cada fila según la de la tabla: `clave` ('AAAA-MM-DD', 'AAAA-MM' o 'AAAA', que se ordena como texto, o null) y
// `texto` (como figura en el archivo; con las columnas de año y de mes, la clave). null si la tabla no tiene fecha
const fechaDeLasFilas = (fecha, indices) => {
  if (!esObjeto(fecha)) return null;
  if (fecha.tipo === 'columna') {
    const indice = indices.get(fecha.columna);
    return { clave: (fila) => claveDeFecha(fila[indice]), texto: (fila) => fila[indice] };
  }
  if (fecha.tipo === 'anio_mes') {
    const iAnio = indices.get(fecha.anio);
    const iMes = fecha.mes ? indices.get(fecha.mes) : undefined;
    const sinMes = !fecha.mes;
    return { clave: (fila) => claveDeAnioMes(fila[iAnio], sinMes ? undefined : (fila[iMes] ?? null)), texto: (fila, clave) => clave };
  }
  return null;
};

// Las escrituras de un valor que se juntó sin tildes ni mayúsculas: se muestra la más frecuente (con empate, la primera)
const anotar = (escrituras, celda) => escrituras.set(celda, (escrituras.get(celda) ?? 0) + 1);
// Un valor de un filtro encontrado en una fila: su clave (sin tildes ni mayúsculas) con las escrituras de la celda
const anotarEncontrado = (encontrados, clave, celda) => {
  let escrituras = encontrados.get(clave);
  if (escrituras === undefined) {
    escrituras = new Map();
    encontrados.set(clave, escrituras);
  }
  anotar(escrituras, celda);
};
const laMasFrecuente = (escrituras) => {
  let mejor = null;
  let veces = 0;
  for (const [escritura, cantidad] of escrituras) {
    if (cantidad > veces) [mejor, veces] = [escritura, cantidad];
  }
  return mejor;
};

// El nombre de la fila del mayor o el menor: los dos primeros y, si empatan más, «y N más»
const nombreDelEmpate = (empatadas, nombres) => {
  if (nombres.length === 0) return null;
  const nombrados = nombres.map(textoDeLaFila);
  if (empatadas <= nombrados.length) return lista(nombrados, 'y');
  return `${nombrados.join(', ')} y ${empatadas - nombrados.length} más`;
};

// La suma compensada de Neumaier: con 20.000 montos de hasta mil millones, la suma de a uno se corre unos centavos
const sumarCompensado = (bolsa, valor) => {
  const suma = bolsa.suma + valor;
  bolsa.compensacion += Math.abs(bolsa.suma) >= Math.abs(valor) ? (bolsa.suma - suma) + valor : (valor - suma) + bolsa.suma;
  bolsa.suma = suma;
};
const sumaDe = (bolsa) => bolsa.suma + bolsa.compensacion;
const nuevaBolsa = () => ({ cuenta: 0, suma: 0, compensacion: 0, distintos: new Set() });

// Los valores de un filtro en el archivo (A4 y A5, y la re-revisión), en el orden del plan y sin repetir un valor escrito de dos
// formas («Cargo 1» y «CARGO 1»): `encontrados`, los que están en las filas que entraron en la cuenta (después de los otros
// filtros, del período y del corte), como figuran en el archivo (la escritura más frecuente); `no_figuran`, los que no están en
// la columna en ninguna fila que entra por las reglas, como los escribió el plan; y `sin_filas`, los que están en la columna
// pero no en las filas de la cuenta, como figuran en el archivo
const enElArchivo = (columna, valores, enLaColumna, enLaCuenta) => {
  const delPlan = new Map();
  for (const valor of valores) {
    const clave = paraComparar(valor);
    if (!delPlan.has(clave)) delPlan.set(clave, valor);
  }
  const claves = [...delPlan.keys()];
  return {
    columna,
    encontrados: claves.filter((clave) => enLaCuenta.has(clave)).map((clave) => laMasFrecuente(enLaCuenta.get(clave))),
    no_figuran: claves.filter((clave) => !enLaColumna.has(clave)).map((clave) => delPlan.get(clave)),
    sin_filas: claves.filter((clave) => enLaColumna.has(clave) && !enLaCuenta.has(clave))
      .map((clave) => laMasFrecuente(enLaColumna.get(clave)))
  };
};

// El motivo de los números con punto de miles guardados como texto (Ruling 41), sin punto final y dentro del tope: un nombre
// de columna muy largo se corta
const FIN_DEL_MOTIVO_DE_MILES = ' tiene números con punto de miles guardados como texto: hay que corregir el archivo';
const motivoDeMiles = (columna) => {
  const lugar = TOPE_DEL_MOTIVO - caracteres(FIN_DEL_MOTIVO_DE_MILES);
  const nombre = caracteres(columna) > lugar ? `${Array.from(columna).slice(0, lugar - 1).join('')}…` : columna;
  return `${nombre}${FIN_DEL_MOTIVO_DE_MILES}`;
};

/**
 * La cuenta del `plan` (ya validado con `validarPlan` contra esta `ficha`) sobre la `tabla` del lector, en una pasada y sin
 * cambiar sus filas. `formatoDelArchivo` es el formato del portal ('CSV', 'XLSX' o 'GEOJSON'), obligatorio: el formato de
 * los números de la ficha vale solo en un CSV, y sin saberlo un CSV con coma decimal se leería mil veces más chico. Entran
 * las filas de las hojas de la tabla, menos las de sus reglas («Filas que no entran»), que cumplen los filtros por valor (sin
 * tildes, mayúsculas ni espacios de más) y el año o el mes. Las sumas y los promedios van con suma compensada. Devuelve uno de:
 * - `{ tipo: 'numero', valor, fila, fecha, filas, hojas, valores_encontrados, en_el_archivo, corte_con_dato }` (y `n` y `m`
 *   en el porcentaje: las que cumplen y las que tienen dato); `fila`, lo que nombra la fila del mayor o el menor (un AAAA-MM,
 *   con el mes en palabras: A3); `fecha`, la fecha más nueva que se tomó (ya escrita), o null; `corte_con_dato`, true si esa
 *   no es la más nueva de las filas que cumplen porque las más nuevas no tienen un valor que se lea («la más nueva con dato»);
 * - `{ tipo: 'grupos', columna, total, grupos: [{ nombre, valor }], resto: { cantidad, valor } | null, todos_los_grupos,
 *   fecha, filas, hojas, valores_encontrados, en_el_archivo, corte_con_dato }`: `todos_los_grupos`, los nombres de todos
 *   los grupos, sin
 *   tildes ni mayúsculas, para que armarCuenta mire si la frase nombra alguno (Ruling 26); de mayor a menor, hasta 10 grupos
 *   (con empate, en el orden del archivo) y el resto en uno (sin valor al promediar); `total`, la cuenta de todos los grupos
 *   juntos, para el destacado: la de la misma
 *   cuenta sin agrupar (los distintos de todas las filas; al promediar, el promedio de todas las filas). Repartida por una
 *   columna «Se filtra siempre» con más de un valor, `total` y el valor del resto son null: esos valores no se juntan;
 * - `{ tipo: 'ninguna', filas, hojas }`: ninguna fila entró;
 * - `{ tipo: 'falta_filtro', columna, valores }`: una columna «Se filtra siempre» sin un solo valor (ni un filtro ni el del
 *   porcentaje con uno; con dos o más, como sin valor pero solo con esos: Ruling 22), con hasta 10 valores;
 * - `{ tipo: 'para_revisar', motivo }`: la ficha no alcanza para esta cuenta (un CSV sin el formato de los números, una
 *   columna que no se suma entre fechas sin la fecha de la tabla) o el control automático de los números (Ruling 14: la
 *   columna de la cuenta en todas las filas de la tabla que pasan las reglas, sin los filtros ni el corte de la fecha, porque
 *   manda a revisar el archivo entero); fuera de un CSV, en esas mismas filas, alguna celda de la columna de la cuenta con
 *   punto de miles («12.345») y ninguna con punto decimal («7.5») (Ruling 41: un XLSX o un GeoJSON que guarda los números
 *   como texto). Los motivos van sin punto final, como «Cambió: …» (Ruling 13).
 * `filas`: `{ total, entraron, por_regla, sin_dato, sin_numero }` (las que faltan para el total no cumplieron los filtros o
 * son de otra fecha); `hojas`: `{ columna: 'hoja' | 'capa', nombres }` o null (un CSV o un GeoJSON suelto);
 * `valores_encontrados`: los valores de los filtros (y del porcentaje), como los escribió el plan, que están en las filas que
 * entraron en la cuenta (después de los filtros, del período y del corte de la fecha, que no depende del orden de las filas):
 * solo esos habilitan sus números en la frase. `en_el_archivo`: `{ filtros: [{ columna, encontrados, no_figuran, sin_filas }],
 * porcentaje_de }` (el del porcentaje con la misma forma, o null): `encontrados`, los de las filas de la cuenta, como figuran
 * en el archivo; `no_figuran`, los que no están en la columna en ninguna fila que entra por las reglas, como los escribió el
 * plan; `sin_filas`, los que están en la columna pero no en las filas de la cuenta, como figuran en el archivo. Para el
 * destacado (A4) y el aviso de un filtro que coincide a medias (A5).
 * Con una columna que no se suma entre fechas, el corte es la fecha más nueva de las filas que tienen un valor que se lee en
 * la columna de la cuenta (al contar, de las filas que cumplen): un último corte todo en «-» no deja la cuenta sin filas.
 * Tira un TypeError sin la tabla, sin la tabla de la ficha que nombra el plan o sin `formatoDelArchivo`: es un error del
 * código, no de quien pregunta.
 */
export const calcularCuenta = ({ tabla, ficha, plan, formatoDelArchivo } = {}) => {
  const definicion = ficha?.tablas?.[plan?.tabla];
  if (!esObjeto(tabla) || !Array.isArray(tabla.filas) || !Array.isArray(tabla.columnas) || !esObjeto(definicion)) {
    throw new TypeError('Datito: la cuenta no tiene una tabla y su ficha');
  }
  if (typeof formatoDelArchivo !== 'string' || formatoDelArchivo.trim() === '') {
    throw new TypeError('Datito: la cuenta no sabe el formato del archivo');
  }
  const fija = columnaFijaDe(tabla);
  const columnas = columnasDe(definicion, fija);
  const indices = new Map();
  tabla.columnas.forEach((nombre, indice) => {
    if (!indices.has(nombre)) indices.set(nombre, indice);
  });
  const { hojas: deLaForma } = formaDe(tabla);
  const lugares = (Array.isArray(definicion.hojas) ? definicion.hojas : [])
    .filter((lugar) => Number.isInteger(lugar) && lugar >= 0 && lugar < deLaForma.length);
  const nombresDeHojas = lugares.map((lugar) => deLaForma[lugar].nombre);
  const hojas = fija === null ? null : { columna: fija, nombres: nombresDeHojas };
  const { operacion } = plan;

  // Lo que la ficha tiene que decir para esta cuenta
  let formato = 'punto';
  const esCsv = formatoDelArchivo.trim().toUpperCase() === 'CSV';
  if (CON_NUMERO.has(operacion) && esCsv) {
    const deLaCuenta = columnas.get(plan.columna);
    if (!deLaCuenta?.formato) return paraRevisar(`Falta elegir el formato de los números de ${plan.columna}`);
    formato = deLaCuenta.formato;
  }
  const porFecha = columnaPorFecha(definicion, plan);
  if (porFecha !== null && !esObjeto(definicion.fecha)) {
    return paraRevisar(`Falta elegir la fecha o el período: ${porFecha} no se suma entre fechas`);
  }

  // «Se filtra siempre» sin un solo valor (sin ninguno, o con dos o más: Ruling 22): contar, sumar o promediar van por cada
  // valor (solo los del filtro, si los hay); lo demás pide el valor. Un filtro, o el del porcentaje, con un solo valor (sin
  // tildes ni mayúsculas: «Cargo 1» y «CARGO 1» son uno) es su valor
  const conUnValor = new Set([...plan.filtros, ...(operacion === 'porcentaje' ? [plan.porcentaje_de] : [])]
    .filter(({ valores }) => new Set(valores.map(paraComparar)).size === 1)
    .map(({ columna }) => columna));
  const sinValor = [...columnas.values()].filter((columna) => columna.tipo === 'categoria' && columna.se_filtra_siempre === true
    && !conUnValor.has(columna.nombre) && columna.nombre !== plan.agrupar_por);
  let agruparPor = plan.agrupar_por;
  let faltaFiltro = null;
  if (sinValor.length === 1 && AGRUPAN.has(operacion) && agruparPor === null) agruparPor = sinValor[0].nombre;
  else if (sinValor.length > 0) faltaFiltro = sinValor[0].nombre;

  // Las filas que entran. `celdas` guarda, de la fila que se mira, la celda de cada filtro ya normalizada
  const deLaTabla = fija === null ? null : new Set(nombresDeHojas);
  const entraPorLasReglas = filtroDeLasReglas(definicion.reglas, tabla.columnas);
  // `enLaColumna`: la clave de cada valor del filtro que está en la columna, en alguna fila que entra por las reglas (antes de
  // los otros filtros, del período y del corte), con las escrituras de sus celdas. Los que están en las filas que entraron en
  // la cuenta se anotan en el acumulado (`encontrados`), que vuelve a empezar con un corte más nuevo
  const filtros = plan.filtros.map(({ columna, valores }) => ({
    indice: indices.get(columna), valores: new Set(valores.map(paraComparar)), enLaColumna: new Map()
  }));
  const celdas = new Array(filtros.length);
  const anotarLaColumna = (fila) => {
    for (let i = 0; i < filtros.length; i++) {
      celdas[i] = paraComparar(fila[filtros[i].indice]);
      if (filtros[i].valores.has(celdas[i])) anotarEncontrado(filtros[i].enLaColumna, celdas[i], fila[filtros[i].indice]);
    }
  };
  const cumpleLosFiltros = () => {
    for (let i = 0; i < filtros.length; i++) if (!filtros[i].valores.has(celdas[i])) return false;
    return true;
  };
  const fecha = fechaDeLasFilas(definicion.fecha, indices);
  const delPeriodo = plan.fecha === null ? null : (fila) => {
    const clave = fecha === null ? null : fecha.clave(fila);
    if (clave === null || clave.slice(0, 4) !== String(plan.fecha.anio)) return false;
    return plan.fecha.mes === null || (clave.length >= 7 && Number(clave.slice(5, 7)) === plan.fecha.mes);
  };

  // Lo que lee cada operación
  const distintos = operacion === 'contar' && definicion.se_cuenta?.tipo === 'distintos';
  const iCuenta = distintos ? indices.get(definicion.se_cuenta.columna) : undefined;
  const iNumero = CON_NUMERO.has(operacion) ? indices.get(plan.columna) : undefined;
  const iPorcentaje = operacion === 'porcentaje' ? indices.get(plan.porcentaje_de.columna) : undefined;
  const delPorcentaje = operacion === 'porcentaje' ? new Set(plan.porcentaje_de.valores.map(paraComparar)) : null;
  const porcentajeEnLaColumna = new Map();
  const iGrupo = agruparPor === null ? undefined : indices.get(agruparPor);
  const iNombre = definicion.columna_nombre ? indices.get(definicion.columna_nombre) : undefined;
  const iFalta = faltaFiltro === null ? undefined : indices.get(faltaFiltro);
  const esMejor = operacion === 'mayor' ? (valor, mejor) => valor > mejor : (valor, mejor) => valor < mejor;

  // Por qué una fila que cumple los filtros no entra en la cuenta: 'sin_dato' (sin el grupo, o sin dato en la columna de la
  // cuenta), 'sin_numero', o null si entra. `leido` es el número ya leído de la columna de la cuenta
  const porQueNoEntra = (fila, leido) => {
    if (iGrupo !== undefined && !tieneDato(fila[iGrupo])) return 'sin_dato';
    if (CON_NUMERO.has(operacion)) return typeof leido === 'string' ? leido : null;
    if (distintos && !tieneDato(fila[iCuenta])) return 'sin_dato';
    if (operacion === 'porcentaje' && !tieneDato(fila[iPorcentaje])) return 'sin_dato';
    return null;
  };
  // La fila tiene un valor que se lee en la columna de la cuenta (al contar, toda fila que cumple): elige el corte
  const seLee = (fila, leido) => {
    if (CON_NUMERO.has(operacion)) return typeof leido !== 'string';
    if (operacion === 'porcentaje') return tieneDato(fila[iPorcentaje]);
    return true;
  };

  // Lo que se junta de las filas que entran: se vuelve a empezar cuando aparece una fecha más nueva (spec 3.3). Las filas de
  // una fecha más nueva que todavía no tiene un valor que se lea esperan en `pendientes`, por si esa fecha pasa a ser el corte
  const nuevoAcumulado = () => ({
    ...nuevaBolsa(), entraron: 0, sin_dato: 0, sin_numero: 0, mejor: null, empatadas: 0, nombres: [], grupos: new Map(),
    n: 0, m: 0, clave: null, texto: null, encontrados: filtros.map(() => new Map()), delPorcentaje: new Map()
  });
  let acumulado = nuevoAcumulado();
  const pendientes = new Map();
  let total = 0;
  let porRegla = 0;
  let pasaron = 0;
  // El control automático, en toda la tabla (Ruling 14)
  let conDatoEnLaTabla = 0;
  let sinNumeroEnLaTabla = 0;
  // Fuera de un CSV, los números con punto de miles guardados como texto (Ruling 41): un XLSX o un GeoJSON los deja como
  // texto, y leídos con punto decimal darían mil veces menos sin que el control lo note
  const mirarMiles = CON_NUMERO.has(operacion) && !esCsv;
  let conPuntoDeMiles = 0;
  let conPuntoDecimal = 0;
  const valoresQueFaltan = new Map();

  const sumarFila = (fila, leido) => {
    acumulado.entraron++;
    // Los valores de los filtros que están en las filas que entraron en la cuenta (después del período y del corte)
    for (let i = 0; i < filtros.length; i++) anotarEncontrado(acumulado.encontrados[i], celdas[i], fila[filtros[i].indice]);
    let bolsa = acumulado;
    if (iGrupo !== undefined) {
      const grupo = fila[iGrupo];
      const deGrupo = paraComparar(grupo);
      bolsa = acumulado.grupos.get(deGrupo);
      if (bolsa === undefined) {
        bolsa = { ...nuevaBolsa(), escrituras: new Map() };
        acumulado.grupos.set(deGrupo, bolsa);
      }
      anotar(bolsa.escrituras, grupo);
    }
    bolsa.cuenta++;
    if (distintos) bolsa.distintos.add(paraComparar(fila[iCuenta]));
    else if (operacion === 'sumar' || operacion === 'promediar') sumarCompensado(bolsa, leido.valor);
    else if (operacion === 'porcentaje') {
      const clave = paraComparar(fila[iPorcentaje]);
      acumulado.m++;
      if (delPorcentaje.has(clave)) {
        acumulado.n++;
        anotarEncontrado(acumulado.delPorcentaje, clave, fila[iPorcentaje]);
      }
    } else if (operacion === 'mayor' || operacion === 'menor') {
      const { valor } = leido;
      const nombre = iNombre !== undefined && tieneDato(fila[iNombre]) ? fila[iNombre] : null;
      if (acumulado.mejor === null || esMejor(valor, acumulado.mejor)) {
        Object.assign(acumulado, { mejor: valor, empatadas: 1, nombres: nombre === null ? [] : [nombre] });
      } else if (valor === acumulado.mejor) {
        acumulado.empatadas++;
        if (nombre !== null && acumulado.nombres.length < 2) acumulado.nombres.push(nombre);
      }
    }
  };

  for (const fila of tabla.filas) {
    if (!Array.isArray(fila) || (deLaTabla !== null && !deLaTabla.has(fila[0]))) continue;
    total++;
    if (!entraPorLasReglas(fila)) {
      porRegla++;
      continue;
    }
    const leido = CON_NUMERO.has(operacion) ? leerNumero(fila[iNumero], formato) : null;
    if (leido !== null && leido !== 'sin_dato') {
      conDatoEnLaTabla++;
      if (leido === 'sin_numero') sinNumeroEnLaTabla++;
      if (mirarMiles) {
        const limpio = limpiarNumero(fila[iNumero]);
        if (PUNTO_DE_MILES.test(limpio)) conPuntoDeMiles++;
        else if (SOLO_CON_PUNTO.test(limpio)) conPuntoDecimal++;
      }
    }
    // Los valores de los filtros y del porcentaje que están en la columna, antes de lo demás
    anotarLaColumna(fila);
    if (delPorcentaje !== null) {
      const clave = paraComparar(fila[iPorcentaje]);
      if (delPorcentaje.has(clave)) anotarEncontrado(porcentajeEnLaColumna, clave, fila[iPorcentaje]);
    }
    if (!cumpleLosFiltros()) continue;
    if (delPeriodo !== null && !delPeriodo(fila)) continue;
    if (faltaFiltro !== null) {
      pasaron++;
      const celda = fila[iFalta];
      if (tieneDato(celda)) {
        const clave = paraComparar(celda);
        const valor = valoresQueFaltan.get(clave) ?? { escrituras: new Map(), cuenta: 0 };
        valor.cuenta++;
        anotar(valor.escrituras, celda);
        valoresQueFaltan.set(clave, valor);
      }
      continue;
    }
    const motivo = porQueNoEntra(fila, leido);
    if (porFecha !== null) {
      const clave = fecha.clave(fila);
      if (clave === null || (acumulado.clave !== null && clave < acumulado.clave)) continue;
      if (acumulado.clave === null || clave > acumulado.clave) {
        if (!seLee(fila, leido)) {
          const pendiente = pendientes.get(clave) ?? { sin_dato: 0, sin_numero: 0, texto: fecha.texto(fila, clave) };
          pendiente[motivo]++;
          pendientes.set(clave, pendiente);
          continue;
        }
        const pendiente = pendientes.get(clave);
        pendientes.delete(clave);
        acumulado = nuevoAcumulado();
        Object.assign(acumulado, { clave, texto: fecha.texto(fila, clave), ...(pendiente && { sin_dato: pendiente.sin_dato, sin_numero: pendiente.sin_numero }) });
      }
    }
    if (motivo !== null) acumulado[motivo]++;
    else sumarFila(fila, leido);
  }

  // Sin ninguna fecha con un valor que se lea, las filas que no se leen son las de la más nueva
  if (porFecha !== null && acumulado.clave === null && pendientes.size > 0) {
    const [, masNueva] = [...pendientes].reduce((mejor, otra) => (otra[0] > mejor[0] ? otra : mejor));
    Object.assign(acumulado, { sin_dato: masNueva.sin_dato, sin_numero: masNueva.sin_numero });
  }
  // Alguno con punto de miles y ninguno con punto decimal (la regla de `formatoDe` del borrador): la cuenta no sale y la ficha
  // va a revisar, como con el control automático
  if (conPuntoDeMiles > 0 && conPuntoDecimal === 0) return paraRevisar(motivoDeMiles(plan.columna));
  // El control automático (Ruling 14): más de 1 de cada 10 filas con dato de la tabla que no se leen como número; la cuenta
  // no sale y la ficha va a revisar
  if (conDatoEnLaTabla > 0 && sinNumeroEnLaTabla / conDatoEnLaTabla > UMBRAL_SIN_NUMERO) {
    return paraRevisar(`Muchas filas de ${plan.columna} no se leen como número`);
  }
  const filas = {
    total, entraron: acumulado.entraron, por_regla: porRegla, sin_dato: acumulado.sin_dato, sin_numero: acumulado.sin_numero
  };
  if (faltaFiltro !== null) {
    if (pasaron === 0) return { tipo: 'ninguna', filas, hojas };
    const valores = [...valoresQueFaltan.values()].sort((a, b) => b.cuenta - a.cuenta).slice(0, TOPES_DE_LA_CUENTA.valores)
      .map((valor) => laMasFrecuente(valor.escrituras));
    return { tipo: 'falta_filtro', columna: faltaFiltro, valores };
  }
  if (acumulado.entraron === 0) return { tipo: 'ninguna', filas, hojas };
  const fechaTomada = porFecha === null ? null : textoDeFecha(acumulado.texto);
  // El corte no es la fecha más nueva: las más nuevas no tienen un valor que se lea (quedaron en `pendientes`)
  const corteConDato = porFecha !== null && [...pendientes.keys()].some((clave) => clave > acumulado.clave);
  // Los valores que están en las filas que entraron en la cuenta: el corte es el mismo cualquiera sea el orden de las filas
  const valoresEncontrados = [
    ...plan.filtros.flatMap(({ valores }, i) => valores.filter((valor) => acumulado.encontrados[i].has(paraComparar(valor)))),
    ...(operacion === 'porcentaje' ? plan.porcentaje_de.valores.filter((valor) => acumulado.delPorcentaje.has(paraComparar(valor))) : [])
  ];
  const enElArchivoDeLaCuenta = {
    filtros: plan.filtros.map(({ columna, valores }, i) => enElArchivo(columna, valores, filtros[i].enLaColumna, acumulado.encontrados[i])),
    porcentaje_de: operacion === 'porcentaje'
      ? enElArchivo(plan.porcentaje_de.columna, plan.porcentaje_de.valores, porcentajeEnLaColumna, acumulado.delPorcentaje)
      : null
  };

  const valorDe = (bolsa) => {
    if (distintos) return bolsa.distintos.size;
    if (operacion === 'sumar') return sumaDe(bolsa);
    if (operacion === 'promediar') return sumaDe(bolsa) / bolsa.cuenta;
    return bolsa.cuenta;
  };
  // La cuenta de varios grupos juntos: los distintos de todos, la suma de las cuentas o de las sumas (compensada) y, al
  // promediar, el promedio de todas sus filas
  const deVarias = (bolsas) => {
    if (distintos) return new Set(bolsas.flatMap((bolsa) => [...bolsa.distintos])).size;
    if (operacion === 'contar') return bolsas.reduce((suma, bolsa) => suma + bolsa.cuenta, 0);
    const junta = nuevaBolsa();
    for (const bolsa of bolsas) {
      sumarCompensado(junta, bolsa.suma);
      sumarCompensado(junta, bolsa.compensacion);
      junta.cuenta += bolsa.cuenta;
    }
    return operacion === 'sumar' ? sumaDe(junta) : sumaDe(junta) / junta.cuenta;
  };
  if (agruparPor !== null) {
    const ordenados = [...acumulado.grupos.values()].map((bolsa) => ({ bolsa, valor: valorDe(bolsa) }))
      .sort((a, b) => b.valor - a.valor);
    const otros = ordenados.slice(TOPES_DE_LA_CUENTA.grupos);
    // Repartida por una columna «Se filtra siempre» con más de un valor, los valores no se juntan (Ruling 21): sin total
    // y sin el valor del resto
    const sinTotal = columnas.get(agruparPor)?.se_filtra_siempre === true && ordenados.length > 1;
    const resto = otros.length === 0 ? null : {
      cantidad: otros.length, valor: operacion === 'promediar' || sinTotal ? null : deVarias(otros.map(({ bolsa }) => bolsa))
    };
    return {
      tipo: 'grupos',
      columna: agruparPor,
      total: sinTotal ? null : deVarias(ordenados.map(({ bolsa }) => bolsa)),
      grupos: ordenados.slice(0, TOPES_DE_LA_CUENTA.grupos).map(({ bolsa, valor }) => ({ nombre: laMasFrecuente(bolsa.escrituras), valor })),
      resto,
      // Las claves de los grupos ya están sin tildes ni mayúsculas (paraComparar)
      todos_los_grupos: [...acumulado.grupos.keys()],
      fecha: fechaTomada,
      filas,
      hojas,
      valores_encontrados: valoresEncontrados,
      en_el_archivo: enElArchivoDeLaCuenta,
      corte_con_dato: corteConDato
    };
  }
  if (operacion === 'porcentaje') {
    return {
      tipo: 'numero', valor: (acumulado.n / acumulado.m) * 100, fila: null, fecha: fechaTomada, n: acumulado.n, m: acumulado.m,
      filas, hojas, valores_encontrados: valoresEncontrados, en_el_archivo: enElArchivoDeLaCuenta, corte_con_dato: corteConDato
    };
  }
  const deUnaFila = operacion === 'mayor' || operacion === 'menor';
  return {
    tipo: 'numero',
    valor: deUnaFila ? acumulado.mejor : valorDe(acumulado),
    fila: deUnaFila ? nombreDelEmpate(acumulado.empatadas, acumulado.nombres) : null,
    fecha: fechaTomada,
    filas,
    hojas,
    valores_encontrados: valoresEncontrados,
    en_el_archivo: enElArchivoDeLaCuenta,
    corte_con_dato: corteConDato
  };
};

// ---------------------------------------------------------------------------------------------------------------------
// Las cifras (spec 1): punto de miles y coma decimal

// Redondeo decimal (1.005 da 1.01): se corre la coma en el texto del número, no se multiplica
const redondear = (valor, decimales) => {
  const absoluto = Math.abs(valor);
  const corrido = Number(`${absoluto}e${decimales}`);
  const redondeado = Number.isFinite(corrido) ? Number(`${Math.round(corrido)}e-${decimales}`) : Number(absoluto.toFixed(decimales));
  return valor < 0 ? -redondeado : redondeado;
};

const conMiles = (entero) => entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// El número escrito: con `fijos`, siempre esos decimales; si no, sin los ceros de más
const escribir = (valor, decimales, fijos) => {
  const redondeado = redondear(valor, decimales);
  const [entero, decimal = ''] = Math.abs(redondeado).toFixed(decimales).split('.');
  const parteDecimal = fijos ? decimal : decimal.replace(/0+$/, '');
  return `${redondeado < 0 ? '-' : ''}${conMiles(entero)}${parteDecimal === '' ? '' : `,${parteDecimal}`}`;
};

const esDePesos = (unidad) => typeof unidad === 'string' && /(^|[^a-z])pesos([^a-z]|$)|\$/.test(paraComparar(unidad));

// La cifra sin la unidad: un porcentaje con un decimal; un monto en pesos a centavos (con dos decimales si los tiene); lo
// demás, hasta 2 decimales sin ceros de más
const cifraSola = (valor, { unidad = null, porcentaje = false } = {}) => {
  if (porcentaje) return escribir(valor, 1, true);
  const centavos = esDePesos(unidad) && !Number.isInteger(redondear(valor, 2));
  return escribir(valor, 2, centavos);
};

/**
 * Una cifra en es-AR (spec 1): punto de miles y coma decimal, con la unidad después («574.212 pasajeros»); un porcentaje,
 * con un decimal y « %» («34,5 %»); un monto en pesos, a centavos («67.641.189.185,38 pesos»); lo demás, hasta 2 decimales,
 * sin ceros de más.
 */
export const formatearCifra = (valor, opciones = {}) => {
  const { unidad = null, porcentaje = false } = esObjeto(opciones) ? opciones : {};
  const cifra = cifraSola(valor, { unidad, porcentaje });
  if (porcentaje) return `${cifra} %`;
  return typeof unidad === 'string' && unidad.trim() !== '' ? `${cifra} ${unidad.trim()}` : cifra;
};

// ---------------------------------------------------------------------------------------------------------------------
// La respuesta (spec 1 y 5)

// Lo que se cuenta: «una línea de colectivo» o «24 líneas de colectivo», con los nombres de la ficha
const contado = (cantidad, seCuenta) => (cantidad === 1 ? seCuenta.una : `${formatearCifra(cantidad)} ${seCuenta.varias}`);

const reglasEnTexto = (reglas) => reglas.filter(esObjeto)
  .map(({ columna, condicion, valor }) => `${columna} ${CONDICIONES[condicion] ?? condicion}${condicion === 'vacia' ? '' : ` ${valor}`}`)
  .join('; ');

const nombreDeLaFecha = (fecha) => {
  if (!esObjeto(fecha)) return 'la fecha';
  if (fecha.tipo === 'columna') return fecha.columna;
  return fecha.mes ? `${fecha.anio} y ${fecha.mes}` : fecha.anio;
};

const periodoDe = (fecha) => (fecha === null ? null : `${fecha.anio}${fecha.mes === null ? '' : `-${String(fecha.mes).padStart(2, '0')}`}`);

const archivoEnTexto = (recurso) => {
  const { nombre, formato, cargado } = esObjeto(recurso) ? recurso : {};
  const delPortal = typeof cargado === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(cargado)
    ? `, cargado en el portal el ${textoDeFecha(cargado)}`
    : '';
  return `«${nombre ?? ''}»${formato ? ` (${formato})` : ''}${delPortal}`;
};

// Los valores de los filtros en el archivo (`en_el_archivo` de calcularCuenta), en el lugar de cada filtro del plan; null en
// el lugar de uno que no tiene esa forma. Un resultado sin ellos (ninguna fila) no tiene ninguno
const enElArchivoDe = (resultado) => {
  const deLaCuenta = esObjeto(resultado) && esObjeto(resultado.en_el_archivo) ? resultado.en_el_archivo : {};
  const sirve = (filtro) => esObjeto(filtro) && ['encontrados', 'no_figuran', 'sin_filas'].every((clave) => Array.isArray(filtro[clave]));
  return {
    filtros: Array.isArray(deLaCuenta.filtros) ? deLaCuenta.filtros.map((filtro) => (sirve(filtro) ? filtro : null)) : [],
    porcentaje_de: sirve(deLaCuenta.porcentaje_de) ? deLaCuenta.porcentaje_de : null
  };
};

// Los valores de un filtro que faltan en la cuenta, en palabras (A5 y la re-revisión): «Km 3 no figura en el archivo» (no está
// en la columna) y «Droguería no tiene filas que cumplan lo demás» (está, pero no con los otros filtros, el período o el corte),
// cada caso con sus plurales
const loQueFalta = ({ no_figuran: noFiguran, sin_filas: sinFilas }) => [
  ...(noFiguran.length > 0 ? [`${lista(noFiguran, 'y')} ${noFiguran.length === 1 ? 'no figura' : 'no figuran'} en el archivo`] : []),
  ...(sinFilas.length > 0
    ? [`${lista(sinFilas, 'y')} ${sinFilas.length === 1 ? 'no tiene' : 'no tienen'} filas que cumplan lo demás`]
    : [])
];
// La marca de «Filtros» y de «Cuenta»: « (Km 3 no figura en el archivo)», con los dos casos separados por «; »
const marcaDeLosQueFaltan = (filtro) => {
  const casos = filtro === null || filtro === undefined ? [] : loQueFalta(filtro);
  return casos.length > 0 ? ` (${casos.join('; ')})` : '';
};

/**
 * El aviso de una cuenta que salió con un filtro que coincide a medias (A5): por cada filtro (y el del porcentaje) con algún
 * valor que falta, una oración por caso, «Km 3 no figura en el archivo: la cuenta es solo de Centro.» y «Droguería no tiene
 * filas que cumplan lo demás: la cuenta es solo de Farmacia.», uno detrás del otro; null si todos están en la cuenta. Los que
 * no figuran van como los escribió el plan; los demás, como figuran en el archivo. Un porcentaje sin ningún valor en la cuenta
 * (0 de M) termina cada oración en el punto: no hay de qué es la cuenta.
 */
const avisoDe = (resultado) => {
  const { filtros, porcentaje_de: delPorcentaje } = enElArchivoDe(resultado);
  const textos = [...filtros, delPorcentaje].filter((filtro) => filtro !== null).flatMap((filtro) => {
    const solo = filtro.encontrados.length > 0 ? `: la cuenta es solo de ${lista(filtro.encontrados, 'y')}.` : '.';
    return loQueFalta(filtro).map((caso) => `${caso}${solo}`);
  });
  return textos.length > 0 ? textos.join(' ') : null;
};

const fichaEnTexto = (revisadaAt) => {
  const partes = typeof revisadaAt === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(revisadaAt) : null;
  return partes ? `Ficha revisada el ${partes[3]}/${partes[2]}/${partes[1]}` : 'Ficha revisada';
};

// «Cuenta»: lo que se hizo, en palabras («Sumé pasajeros_totales»), o lo que se iba a hacer si ninguna fila entró
const cuentaEnTexto = ({ resultado, plan, definicion, agruparPor }) => {
  const hecho = resultado.tipo !== 'ninguna';
  const verbo = (enPasado, enInfinitivo, resto) => `${hecho ? enPasado : `Iba a ${enInfinitivo}`} ${resto}`;
  const seCuenta = esObjeto(definicion.se_cuenta) ? definicion.se_cuenta : {};
  let texto;
  let despues = '';
  switch (plan.operacion) {
    case 'contar':
      texto = verbo('Conté', 'contar', seCuenta.tipo === 'distintos' ? `los valores distintos de ${seCuenta.columna}` : 'las filas');
      break;
    case 'sumar':
      texto = verbo('Sumé', 'sumar', plan.columna);
      break;
    case 'promediar':
      texto = verbo('Promedié', 'promediar', plan.columna);
      despues = ': promedio simple de los valores de cada fila';
      break;
    case 'mayor':
    case 'menor':
      texto = verbo('Busqué', 'buscar', `el ${plan.operacion} ${plan.columna}`);
      if (definicion.columna_nombre) despues = `; la fila la nombra ${definicion.columna_nombre}`;
      break;
    default: {
      const { columna, valores } = plan.porcentaje_de;
      const marca = marcaDeLosQueFaltan(enElArchivoDe(resultado).porcentaje_de);
      texto = verbo('Conté', 'contar', `las filas con ${columna} ${lista(valores, 'o')}${marca}`);
      despues = hecho ? `: ${formatearCifra(resultado.n)} de ${formatearCifra(resultado.m)} con dato en ${columna}`
        : `, sobre las que tienen dato en ${columna}`;
    }
  }
  if (agruparPor !== null) {
    texto += ` por ${agruparPor}`;
    if (resultado.resto) texto += ` (los ${TOPES_DE_LA_CUENTA.grupos} con más)`;
    // Repartida por una columna «Se filtra siempre»: sin valor en la pregunta, o con dos o más, que no se juntan (Ruling 22)
    if (agruparPor !== plan.agrupar_por) {
      const conValores = plan.filtros.some((filtro) => filtro.columna === agruparPor);
      texto += conValores
        ? ` (${agruparPor} se filtra siempre: esos valores no se juntan)`
        : ` (${agruparPor} se filtra siempre y la pregunta no dice cuál)`;
    }
  }
  return texto + despues;
};

// «Filtros»: cada filtro por valor (con los valores que no están en el archivo marcados, A5) y la fecha (el año o el mes, o
// la más nueva de lo que no se suma entre fechas)
const filtrosEnTexto = ({ resultado, plan, definicion }) => {
  const { filtros: enElArchivo } = enElArchivoDe(resultado);
  const partes = plan.filtros.map(({ columna, valores }, i) => (
    `${columna}: ${lista(valores, 'o')}${marcaDeLosQueFaltan(enElArchivo[i])}`
  ));
  const deLaFecha = nombreDeLaFecha(definicion.fecha);
  const periodo = periodoDe(plan.fecha);
  const porFecha = columnaPorFecha(definicion, plan);
  if (porFecha !== null && typeof resultado.fecha === 'string') {
    // «con dato»: la fecha más nueva no tenía un valor que se lea y se tomó la anterior
    const conDato = resultado.corte_con_dato === true ? ' con dato' : '';
    partes.push(periodo === null
      ? `${deLaFecha}: la más nueva${conDato}, ${resultado.fecha} (${porFecha} no se suma entre fechas y la pregunta no dice otra)`
      : `${deLaFecha}: la más nueva de ${periodo}${conDato}, ${resultado.fecha} (${porFecha} no se suma entre fechas)`);
  } else if (periodo !== null) partes.push(`${deLaFecha}: ${periodo}`);
  return partes.length > 0 ? partes.join('; ') : 'Ninguno';
};

// «Filas»: cuántas entraron de cuántas y, de las que quedaron afuera, cuántas y por qué
const filasEnTexto = ({ resultado, plan, definicion, agruparPor }) => {
  const { total, entraron, por_regla: porRegla, sin_dato: sinDato, sin_numero: sinNumero } = resultado.filas;
  const n = (cantidad) => formatearCifra(cantidad);
  if (total > 0 && entraron === total) return total === 1 ? 'Entró la única fila.' : `Entraron las ${n(total)}; ninguna quedó afuera.`;
  let inicio;
  if (total === 0) inicio = 'La tabla no tiene filas.';
  else if (entraron === 0) inicio = total === 1 ? 'No entró la única fila.' : `No entró ninguna de las ${n(total)}.`;
  else inicio = entraron === 1 ? `Entró 1 de ${n(total)}.` : `Entraron ${n(entraron)} de ${n(total)}.`;

  const porFecha = columnaPorFecha(definicion, plan) !== null;
  const conFiltros = plan.filtros.length > 0 || plan.fecha !== null;
  const afuera = total - porRegla - entraron - sinDato - sinNumero;
  const reglas = Array.isArray(definicion.reglas) ? definicion.reglas : [];
  const conDato = [...new Set([
    agruparPor,
    plan.operacion === 'contar' && definicion.se_cuenta?.tipo === 'distintos' ? definicion.se_cuenta.columna : null,
    CON_NUMERO.has(plan.operacion) ? plan.columna : null,
    plan.operacion === 'porcentaje' ? plan.porcentaje_de.columna : null
  ].filter((columna) => typeof columna === 'string'))];
  const motivos = [];
  if (afuera > 0) {
    let porque = 'por los filtros';
    if (porFecha) porque = conFiltros ? 'por los filtros o por ser de otra fecha' : 'por ser de otra fecha';
    motivos.push([afuera, porque]);
  }
  if (porRegla > 0) motivos.push([porRegla, `por ${reglas.length === 1 ? 'la regla' : 'las reglas'} de la ficha (${reglasEnTexto(reglas)})`]);
  if (sinDato > 0) motivos.push([sinDato, `sin dato en ${conDato.join(' o en ')}`]);
  if (sinNumero > 0) motivos.push([sinNumero, 'sin número']);
  if (motivos.length === 0) return inicio;
  const [[primera, porQue], ...otros] = motivos;
  const dichos = [`${n(primera)} ${primera === 1 ? 'quedó' : 'quedaron'} afuera ${porQue}`, ...otros.map(([cantidad, por]) => `${n(cantidad)} ${por}`)];
  return `${inicio} ${lista(dichos, 'y')}.`;
};

// «Cómo lo calculé» (spec 1), en su orden: archivo, hoja o capa, cuenta, filtros, filas, aclaración y ficha (sin quién la
// revisó: es la página pública)
const comoLoCalcule = (datos) => {
  const { resultado, definicion, recurso, revisadaAt } = datos;
  const como = [{ rotulo: 'Archivo', texto: archivoEnTexto(recurso) }];
  if (esObjeto(resultado.hojas)) {
    const { columna, nombres } = resultado.hojas;
    const rotulo = columna === 'capa' ? 'Capa' : 'Hoja';
    como.push({ rotulo: nombres.length > 1 ? `${rotulo}s` : rotulo, texto: nombres.join(', ') });
  }
  como.push(
    { rotulo: 'Cuenta', texto: cuentaEnTexto(datos) },
    { rotulo: 'Filtros', texto: filtrosEnTexto(datos) },
    { rotulo: 'Filas', texto: filasEnTexto(datos) }
  );
  if (typeof definicion.aclaracion === 'string' && definicion.aclaracion !== '') como.push({ rotulo: 'Aclaración', texto: definicion.aclaracion });
  como.push({ rotulo: 'Ficha', texto: fichaEnTexto(revisadaAt) });
  return como;
};

// El singular de la ficha sin su artículo «un» o «una», para ir al lado de una cifra («una línea de colectivo» → «línea de
// colectivo»). «Uno» no es un artículo: «uno de los barrios» queda como está
const sinArticulo = (texto) => String(texto ?? '').replace(/^(un|una)\s+/i, '');

/**
 * El destacado de una cuenta que salió (spec 5): `{ cifra, unidad, detalle }`, todo del código, de la ficha y del archivo,
 * nada del modelo (ni la frase, ni los valores de los filtros como los escribió). `cifra`, la cifra sola (en una cuenta por
 * categoría, el total de todos los grupos); `unidad`, al contar el plural de «Qué se cuenta» (con 1, el singular sin el
 * artículo), en las otras la unidad de la columna, y en el porcentaje null; `detalle`, unido por «, »: los valores
 * encontrados de cada filtro, como figuran en el archivo (los de uno, con «o»; sin el filtro de la columna que agrupa, que
 * muestran los grupos, ni el del porcentaje, que dice la frase: A4), «sin repetir» en los distintos por categoría, el período
 * del plan, el corte de lo que no se suma entre fechas, «N de M con dato», las filas de los valores distintos, la fila del
 * mayor o el menor, o los grupos; y, sin filtros, fecha, corte ni fila, «en todo el archivo» al final (A6: solos, la cifra
 * y su unidad se leen como el total del archivo, y así lo es). null en una cuenta por categoría sin total.
 */
const destacadoDe = ({ resultado, plan, definicion, columnas }) => {
  // Sin total (una columna «Se filtra siempre» con más de un valor), sin destacado: queda la tabla de los grupos
  if (resultado.tipo === 'grupos' && resultado.total === null) return null;
  const valor = resultado.tipo === 'grupos' ? resultado.total : resultado.valor;
  const deLaColumna = columnas.get(plan.columna)?.unidad ?? null;
  let cifra = cifraSola(valor, { unidad: deLaColumna });
  let unidad = deLaColumna;
  if (plan.operacion === 'porcentaje') {
    cifra = formatearCifra(valor, { porcentaje: true });
    unidad = null;
  } else if (plan.operacion === 'contar') unidad = valor === 1 ? sinArticulo(definicion.se_cuenta.una) : definicion.se_cuenta.varias;

  const detalle = [];
  // Lo que filtró la cuenta, como figura en el archivo: si no, «53 establecimientos» se lee como el total del archivo (A4)
  enElArchivoDe(resultado).filtros.forEach((filtro) => {
    if (filtro === null || filtro.encontrados.length === 0) return;
    if (resultado.tipo === 'grupos' && filtro.columna === resultado.columna) return;
    detalle.push(lista(filtro.encontrados, 'o'));
  });
  // Los distintos de todas las filas no son la suma de los grupos: un mismo valor puede estar en varios
  if (resultado.tipo === 'grupos' && plan.operacion === 'contar' && definicion.se_cuenta?.tipo === 'distintos') detalle.push('sin repetir');
  if (plan.fecha !== null) detalle.push(periodoDelPlan(plan.fecha));
  if (typeof resultado.fecha === 'string') detalle.push(`al ${resultado.fecha}`);
  if (resultado.tipo === 'grupos') {
    const cantidad = resultado.grupos.length + (resultado.resto?.cantidad ?? 0);
    detalle.push(`en ${formatearCifra(cantidad)} ${cantidad === 1 ? 'grupo' : 'grupos'} por ${resultado.columna}`);
  } else if (plan.operacion === 'porcentaje') {
    detalle.push(`${formatearCifra(resultado.n)} de ${formatearCifra(resultado.m)} con dato`);
  } else if (plan.operacion === 'contar' && definicion.se_cuenta?.tipo === 'distintos') {
    const { entraron } = resultado.filas;
    detalle.push(entraron === 1 ? `en ${definicion.cada_fila.una}` : `en ${formatearCifra(entraron)} ${definicion.cada_fila.varias}`);
  } else if (typeof resultado.fila === 'string') detalle.push(`en ${resultado.fila}`);
  const deTodoElArchivo = plan.filtros.length === 0 && plan.fecha === null && typeof resultado.fecha !== 'string'
    && typeof resultado.fila !== 'string';
  if (deTodoElArchivo) detalle.push('en todo el archivo');
  return { cifra, unidad, detalle: detalle.length > 0 ? detalle.join(', ') : null };
};

// La cifra del resultado, con lo que se cuenta o la unidad de la columna
const cifraDelResultado = ({ resultado, plan, definicion, columnas }) => {
  if (plan.operacion === 'contar') return contado(resultado.valor, definicion.se_cuenta);
  if (plan.operacion === 'porcentaje') return formatearCifra(resultado.valor, { porcentaje: true });
  return formatearCifra(resultado.valor, { unidad: columnas.get(plan.columna)?.unidad ?? null });
};

// Los nombres de grupo que no se buscan en la frase: los de una letra y estas palabras comunes, que una frase usa sin nombrar
// un grupo («de mayor a menor» con las categorías A, B y C; «en este período» con la zona Este) (Ruling 26)
const PALABRAS_COMUNES = new Set(['a', 'e', 'o', 'y', 'de', 'la', 'el', 'en', 'este', 'no', 'si']);

// Si la frase de una cuenta por categoría nombra un grupo (Rulings 25, 26 y 27): el modelo la escribe sin conocer el
// resultado, y «el barrio con más pasajeros fue …» lo inventaría. Se miran todos los grupos (`nombres`), no solo los 10 que
// se muestran, como figuran y como los muestra la tabla (una fecha, dd/mm/aaaa). Con un solo grupo se pueden nombrar los
// `nombrables` (el valor encontrado de un filtro de un solo valor en la columna que agrupa); con dos o más, ninguno: «A tuvo
// más que B» es una comparación, y la hace el código. Un filtro de dos valores con uno solo en las filas deja un grupo, y
// la frase lo compararía con el que no está
const nombraUnGrupo = (frase, nombres, nombrables) => {
  const deLosFiltros = new Set(nombres.length > 1 ? [] : nombrables.map(enPalabras));
  const texto = enPalabras(frase.replace(HUECO, ' '));
  return nombres.some((nombre) => [String(nombre), textoDeFecha(String(nombre))].some((escrito) => {
    const palabras = enPalabras(escrito);
    const juntas = palabras.trim();
    return juntas.length > 1 && !PALABRAS_COMUNES.has(juntas) && !deLosFiltros.has(palabras) && texto.includes(palabras);
  }));
};

// Lo que dice que la cuenta es de hoy: solo con un corte de fecha (lo que no se suma entre fechas toma lo más nuevo); sin él,
// la cuenta es de todas las fechas (Rulings 27 y 46). Palabras enteras, sin tildes ni mayúsculas, fuera de los valores de los
// filtros
const DE_HOY = Object.freeze([' hoy ', ' ahora ', ' actualmente ', ' en la actualidad ', ' actual ', ' actuales ', ' vigente ',
  ' vigentes ']);
const diceHoy = (frase, valores) => {
  const texto = sinLosTextos(frase.replace(HUECO, ' '), valores);
  return DE_HOY.some((palabras) => texto.includes(palabras));
};

// Los valores de las Categorías de la tabla del plan que vio `plantear` (los de `fichaParaPlantear`, con la hoja o la capa):
// los únicos que el modelo pudo copiar en la frase sin que vinieran de la pregunta
const valoresVistos = (paraPlantear, numero) => {
  const tablas = esObjeto(paraPlantear) && Array.isArray(paraPlantear.tablas) ? paraPlantear.tablas : [];
  const tabla = tablas.find((otra) => esObjeto(otra) && otra.tabla === numero);
  return (esObjeto(tabla) && Array.isArray(tabla.columnas) ? tabla.columnas : [])
    .filter((columna) => esObjeto(columna) && columna.tipo === 'categoria' && Array.isArray(columna.valores))
    .flatMap((columna) => columna.valores.filter((valor) => typeof valor === 'string'));
};

/**
 * Si la frase nombra un valor de una Categoría de la tabla que la cuenta no filtró (Ruling 42): «En el barrio Centro hay
 * {resultado}.» con un plan sin filtros publicaría las paradas de todo el archivo como las de Centro. Se miran los valores que
 * vio `plantear`, como palabras enteras sin tildes ni mayúsculas, con las mismas excepciones que los grupos (los de una letra
 * y PALABRAS_COMUNES), después de sacar de la frase los valores de los filtros y del porcentaje, y el año y el mes del plan
 * (una hoja que se llama «2025» no es un filtro de más si el plan tomó 2025).
 */
const nombraOtroValor = ({ frase, plan, paraPlantear }) => {
  const vistos = valoresVistos(paraPlantear, plan.tabla);
  if (vistos.length === 0) return false;
  const delPlan = [...plan.filtros, plan.porcentaje_de].filter(esObjeto).flatMap(({ valores }) => valores);
  if (esObjeto(plan.fecha)) {
    delPlan.push(String(plan.fecha.anio));
    if (Number.isSafeInteger(plan.fecha.mes)) delPlan.push(MESES[plan.fecha.mes - 1]);
  }
  const texto = sinLosTextos(frase.replace(HUECO, ' '), delPlan);
  return vistos.some((valor) => {
    const palabras = enPalabras(valor);
    const juntas = palabras.trim();
    return juntas.length > 1 && !PALABRAS_COMUNES.has(juntas) && texto.includes(palabras);
  });
};

// El período del plan, como lo nombra una frase: «en 2024», «en marzo de 2024», o '' sin fecha en el plan
const periodoDelPlan = (fecha) => (esObjeto(fecha)
  ? `en ${fecha.mes === null ? '' : `${MESES[fecha.mes - 1]} de `}${fecha.anio}`
  : '');

// La frase del código cuando la del modelo no sirve (spec 3.4): «Son 24 líneas de colectivo.», «La suma de X en 2024 da Y.»,
// con el período del plan, si tiene: es lo que se preguntó (Ruling 26)
const fraseDelCodigo = ({ resultado, plan, definicion, cifra, agruparPor }) => {
  const conFecha = resultado.fecha ? `, con los datos del ${resultado.fecha}` : '';
  const periodo = plan.fecha === null ? '' : ` ${periodoDelPlan(plan.fecha)}`;
  if (resultado.tipo === 'grupos') {
    let base = `El promedio de ${plan.columna} por ${agruparPor}`;
    if (plan.operacion === 'contar') base = `${conMayuscula(definicion.se_cuenta.varias)} por ${agruparPor}`;
    else if (plan.operacion === 'sumar') base = `La suma de ${plan.columna} por ${agruparPor}`;
    const cuantos = resultado.resto ? ` (los ${TOPES_DE_LA_CUENTA.grupos} con más)` : '';
    return `${base}${periodo}, de mayor a menor${cuantos}${conFecha}:`;
  }
  switch (plan.operacion) {
    case 'contar':
      return `${resultado.valor === 1 ? 'Es' : 'Son'} ${cifra}${periodo}${conFecha}.`;
    case 'sumar':
      return `La suma de ${plan.columna}${periodo} da ${cifra}${conFecha}.`;
    case 'promediar':
      return `El promedio de ${plan.columna}${periodo} da ${cifra}${conFecha}.`;
    case 'mayor':
    case 'menor':
      return `El ${plan.operacion} valor de ${plan.columna}${periodo} es ${cifra}${resultado.fila ? `, en ${resultado.fila}` : ''}`
        + `${conFecha}.`;
    default:
      return `Da ${cifra}: ${formatearCifra(resultado.n)} de ${formatearCifra(resultado.m)} ${definicion.cada_fila.varias} `
        + `con dato en ${plan.porcentaje_de.columna}${periodo}${conFecha}.`;
  }
};

// Los nombres de todos los grupos de un resultado (`todos_los_grupos`); un resultado armado sin ellos, los que se muestran
const nombresDeLosGrupos = (resultado) => (Array.isArray(resultado.todos_los_grupos)
  ? resultado.todos_los_grupos
  : resultado.grupos.map(({ nombre }) => nombre));

/**
 * La respuesta de una cuenta (spec 1 y 5): `{ texto, redactadoPorIa, cuenta }`, con `cuenta` como la de `/preguntar`:
 * `{ resultado, aviso, destacado, grupos, resto, como, abierto }`, todo texto ya armado (sin escapar: lo escapa el panel).
 * - La frase del modelo, con los huecos llenos por el código, si `validarFrase` la acepta (con solo los valores de los filtros
 *   que están en alguna fila: un valor que no coincidió no habilita sus números) y el resultado tiene con qué llenarlos
 *   (`{fecha}` solo si se tomó una fecha; `{fila}`, si la fila tiene nombre); con una fecha tomada (lo que no se suma entre
 *   fechas), la frase tiene que nombrarla con `{fecha}` (spec 3.3: «la respuesta la nombra»); y, por categoría, la frase no
 *   nombra ningún grupo (de todos los que hay; con uno solo, el valor encontrado de un filtro de un solo valor en la columna
 *   que agrupa sí: Rulings 25, 26 y 27); sin un corte de fecha, la frase no dice «hoy» ni sus parecidos (Rulings 27 y 46); y
 *   no nombra un valor de una Categoría que vio `plantear` (`paraPlantear`, la ficha de `fichaParaPlantear`) y la cuenta no
 *   filtró (Ruling 42; sin `paraPlantear` no se mira). Si no, la del código, con `redactadoPorIa: false`, que nombra el
 *   período del plan. Una cuenta por cada valor de una columna que «se filtra siempre» va siempre con la del código, y
 *   también una con un filtro que coincide a medias (A5).
 * - `aviso`: con un filtro (o el del porcentaje) que tiene algún valor que no está en el archivo, el texto que lo dice
 *   (`avisoDe`), que el panel imprime debajo de la frase; null en todo lo demás.
 * - El destacado (`destacadoDe`): la cifra grande, su unidad y la línea de abajo; null en «ninguna fila» y en una cuenta
 *   repartida por una columna «Se filtra siempre» con más de un valor (Ruling 21: sin total, queda solo la tabla).
 * - `grupos` y `resto` como texto; `resto.texto`, el renglón debajo de la tabla: «Y 2 más, que suman 8 paradas.» («Y 1 más,
 *   que suma …») o, sin valor (al promediar o con una columna «Se filtra siempre»), «Y 2 más.» (A2).
 * - Ninguna fila: el texto fijo `ninguna_fila`, con «Cómo lo calculé» abierto (`abierto: true`).
 * - Falta el filtro: el texto fijo `falta_filtro`, sin cuenta; un resultado `para_revisar` (que no debería llegar: la ficha va
 *   a revisar antes), el de `sin_ficha`.
 * `recurso` es el archivo leído (`{ nombre, formato, cargado }`) y `revisadaAt`, cuándo se revisó la ficha ('AAAA-MM-DD…').
 */
export const armarCuenta = ({ resultado, plan, ficha, recurso, revisadaAt, pregunta, paraPlantear = null } = {}) => {
  if (resultado?.tipo === 'falta_filtro') {
    return { texto: textoDe('falta_filtro', { columna: resultado.columna, valores: resultado.valores }), redactadoPorIa: false, cuenta: null };
  }
  if (!['numero', 'grupos', 'ninguna'].includes(resultado?.tipo)) return { texto: textoDe('sin_ficha'), redactadoPorIa: false, cuenta: null };
  const definicion = ficha.tablas[plan.tabla];
  const agruparPor = resultado.tipo === 'grupos' ? resultado.columna : plan.agrupar_por;
  const datos = { resultado, plan, definicion, recurso, revisadaAt, agruparPor, columnas: columnasDe(definicion, null) };
  const como = comoLoCalcule(datos);
  if (resultado.tipo === 'ninguna') {
    return {
      texto: textoDe('ninguna_fila'),
      redactadoPorIa: false,
      cuenta: { resultado: null, aviso: null, destacado: null, grupos: null, resto: null, como, abierto: true }
    };
  }

  let cifra = null;
  let grupos = null;
  let resto = null;
  if (resultado.tipo === 'numero') cifra = cifraDelResultado(datos);
  else {
    const unidad = datos.columnas.get(plan.columna)?.unidad ?? null;
    let encabezado = `promedio de ${plan.columna}`;
    if (plan.operacion === 'contar') encabezado = definicion.se_cuenta.varias;
    else if (plan.operacion === 'sumar') encabezado = unidad ?? plan.columna;
    grupos = {
      columna: resultado.columna,
      valor: encabezado,
      filas: resultado.grupos.map(({ nombre, valor }) => ({ nombre: textoDeFecha(nombre), valor: cifraSola(valor, { unidad }) }))
    };
    if (resultado.resto) {
      const { cantidad, valor } = resultado.resto;
      let total = null;
      if (valor !== null) total = plan.operacion === 'contar' ? contado(valor, definicion.se_cuenta) : formatearCifra(valor, { unidad });
      const otros = formatearCifra(cantidad);
      // El renglón que imprime el panel debajo de la tabla (spec 5; A2): «que suman», y no «en total», que se leía como el
      // total del archivo
      const suman = cantidad === 1 ? 'que suma' : 'que suman';
      resto = { cantidad: otros, valor: total, texto: total === null ? `Y ${otros} más.` : `Y ${otros} más, ${suman} ${total}.` };
    }
  }

  const huecos = { resultado: cifra, fecha: resultado.fecha, fila: resultado.fila ?? null };
  // Solo los valores de los filtros que están en alguna fila habilitan sus números en la frase
  const encontrados = new Set(Array.isArray(resultado.valores_encontrados) ? resultado.valores_encontrados : []);
  const soloEncontrados = (filtro) => ({ ...filtro, valores: filtro.valores.filter((valor) => encontrados.has(valor)) });
  const planDeLaFrase = {
    ...plan,
    filtros: plan.filtros.map(soloEncontrados),
    porcentaje_de: plan.porcentaje_de === null ? null : soloEncontrados(plan.porcentaje_de)
  };
  const usados = Array.from(String(plan.frase).matchAll(HUECO), ([, hueco]) => hueco);
  const valoresDeLaFrase = [...planDeLaFrase.filtros, planDeLaFrase.porcentaje_de].filter(esObjeto)
    .flatMap(({ valores }) => valores);
  // Con un solo grupo, el valor encontrado de un filtro de un solo valor en la columna que agrupa (Ruling 27)
  const nombrables = plan.filtros
    .filter(({ columna, valores }) => columna === plan.agrupar_por && valores.length === 1)
    .flatMap(({ valores }) => valores.filter((valor) => encontrados.has(valor)));
  // Un filtro que coincide a medias (un valor que no figura o que no tiene filas con lo demás): la frase del modelo se escribió
  // para todos sus valores (A5)
  const aviso = avisoDe(resultado);
  // Lo que la cifra ya lleva: la unidad de la columna o, al contar, el plural de «Qué se cuenta» (Ruling 39)
  let unidadDeLaCifra = null;
  if (plan.operacion === 'contar') unidadDeLaCifra = definicion.se_cuenta?.varias ?? null;
  else if (CON_NUMERO.has(plan.operacion)) unidadDeLaCifra = datos.columnas.get(plan.columna)?.unidad ?? null;
  const delModelo = aviso === null && (resultado.tipo === 'numero' || resultado.columna === plan.agrupar_por)
    && validarFrase(plan.frase, { pregunta, plan: planDeLaFrase, unidad: unidadDeLaCifra })
    && usados.every((hueco) => typeof huecos[hueco] === 'string')
    && (resultado.fecha === null || usados.includes('fecha'))
    && !(typeof resultado.fecha !== 'string' && diceHoy(plan.frase, valoresDeLaFrase))
    && !(resultado.tipo === 'grupos' && nombraUnGrupo(plan.frase, nombresDeLosGrupos(resultado), nombrables))
    && !nombraOtroValor({ frase: plan.frase, plan, paraPlantear });
  const texto = delModelo
    ? plan.frase.trim().replace(HUECO, (_, hueco) => huecos[hueco])
    : fraseDelCodigo({ ...datos, cifra });
  return {
    texto,
    redactadoPorIa: delModelo,
    cuenta: { resultado: cifra, aviso, destacado: destacadoDe(datos), grupos, resto, como, abierto: false }
  };
};

/**
 * Datito en Datasets, entrega 2 (spec 2026-12-01-datito-fichas-y-cuentas, secciones 2, 3.4, 3.5, 4.1 y 6.2): la ficha de un
 * archivo, pura (sin pool, sin Date, sin red). Ninguna función tira: una entrada rara da una forma sin hojas, un borrador
 * vacío, los errores de sus campos, null o false.
 *
 * - La forma: las hojas (o capas) del archivo, en su orden, cada una con sus columnas, sin la fija (`hoja` o `capa`). Sale de
 *   `tabla.fuentes` del lector, sin las hojas abiertas pero vacías (Ruling 4). Dos formas son la misma si tienen la misma
 *   cantidad de hojas y cada una, en su lugar, las mismas columnas en el mismo orden: los nombres de las hojas no se comparan
 *   (el gemelo CSV de un XLSX, la hoja «2026» que pasa a «2027»), salvo los de las que tienen las mismas columnas que otra hoja
 *   (Ruling 35: entre ellas, solo el nombre dice cuál es cuál). Un archivo de más de 30 hojas o con una forma de más de
 *   60.000 bytes no puede tener ficha (`formaQueEntra`, Ruling 6).
 * - La ficha (`version: 1`) nombra las hojas por su lugar en la forma. Las que entran y tienen las mismas columnas forman una
 *   tabla (`agruparTablas`), con sus nombres, su fecha, sus reglas y sus columnas.
 * - El borrador lo arma el código, con heurísticas explicadas donde están (spec 11: las elige el implementador); la persona lo
 *   revisa. Haiku propone los nombres aparte (`aplicarPropuesta`, con la salida ya validada de `proponer`).
 * - Lo que ve la pestaña (`vistaDeLaFicha`), las filas que entran por las reglas de una tabla (`filtroDeLasReglas`) y lo que
 *   va a las llamadas al modelo (`fichaParaPlantear`, `fichaParaProponer`), solo con esas filas.
 * - El hermano de un recurso nuevo (`hermanoParaCopiar`) y el gemelo de otro formato (`esGemelo`).
 *
 * Se recorren las filas de a una columna por vez y sin cambiarlas (la tabla la comparten las preguntas en curso): una tabla
 * de 20.000 filas por 30 columnas no arma nada del tamaño de la tabla.
 * La pestaña (public/js/datito-fichas.js) copia TOPES_DE_LA_FICHA, MENSAJES_DE_LA_FICHA y agruparTablas, atados por tests de
 * paridad: si cambia uno acá, cambia allá.
 */
import { paraComparar, masNuevoPrimero, TOPES_DE_LA_FICHA } from './datitoReglas.js';
import { tieneDato, limpiarNumero, leerNumero, SOLO_CON_COMA, SOLO_CON_PUNTO, PUNTO_DE_MILES } from './datitoNumeros.js';

export const VERSION_DE_LA_FICHA = 1;
export const TIPOS_DE_COLUMNA = Object.freeze(['texto', 'categoria', 'numero', 'fecha', 'codigo']);
export const SE_SUMA = Object.freeze(['si', 'no_fechas', 'no_promedio']);
export const FORMATOS = Object.freeze(['punto', 'coma']);
export const CONDICIONES = Object.freeze(['es', 'no_es', 'contiene', 'vacia']);
export const TIPOS_DE_CUENTA = Object.freeze(['filas', 'distintos']);
export const TIPOS_DE_FECHA = Object.freeze(['columna', 'anio_mes']);
const ORIGENES = Object.freeze(['ia']);
const ORIGENES_DEL_QUE_ES = Object.freeze(['ia', 'diccionario']);

// Los largos, en caracteres (Array.from, como la pestaña), y las reglas de «Filas que no entran» por tabla. Se definen en
// datitoReglas.js, que los usa para validar la propuesta de `proponer` y no puede importar de acá (este archivo importa de
// allá): se exportan también desde acá, que es donde los buscan la pestaña y sus tests
export { TOPES_DE_LA_FICHA };

export const MENSAJES_DE_LA_FICHA = Object.freeze({
  ficha: 'La ficha no tiene un formato válido.',
  version: 'La ficha no es de una versión que se pueda leer.',
  dato: 'El dato no tiene un formato válido.',
  entran: 'Elegí al menos una hoja que entre en las cuentas.',
  hoja: 'La hoja no está en el archivo.',
  hoja_repetida: 'La hoja está repetida.',
  tablas: 'Las tablas no coinciden con las hojas que entran.',
  columna: 'La columna no está en su tabla.',
  columna_repetida: 'La columna está repetida.',
  faltan_columnas: 'Faltan columnas de la tabla.',
  opcion: 'Elegí una opción de la lista.',
  falta: 'Completá este dato.',
  texto: `Hasta ${TOPES_DE_LA_FICHA.texto} caracteres.`,
  que_es: `Hasta ${TOPES_DE_LA_FICHA.que_es} caracteres.`,
  aclaracion: `Hasta ${TOPES_DE_LA_FICHA.aclaracion} caracteres.`,
  reglas: `Hasta ${TOPES_DE_LA_FICHA.reglas} reglas por tabla.`,
  fecha_columna: 'La fecha tiene que ser una columna de Fecha o período.',
  fecha_codigo: 'El año y el mes tienen que ser columnas de Código.',
  // La forma que manda el PUT (la que dio «abrir»): sin ella no se sabe contra qué archivo se revisó
  forma: 'La forma del archivo no tiene un formato válido: volvé a abrir la ficha.',
  // Solo para marcarla revisada (faltasParaMarcarRevisada): sin marcarla, se guarda igual
  formato_falta: 'Para marcarla revisada, elegí el formato de los números.',
  fecha_falta: 'Para marcarla revisada, elegí la fecha o el período: hay columnas que no se suman entre fechas.'
});

// Sin la propuesta de Haiku, cada fila y lo que se cuenta se dicen así (spec 2.2)
const UNA_FILA = Object.freeze({ una: 'una fila', varias: 'filas' });
// Los valores de una columna que ven la pestaña y `plantear` (spec 3.4 y 4.1), y el largo de los que van a `plantear`
const TOPE_DE_VALORES = 40;
const LARGO_PARA_PLANTEAR = 60;
const TOPE_DE_EJEMPLOS = 3;
// El largo de `datito_fichas.motivo` (varchar(300)), en caracteres: la única fuente (la usan datitoDatos.js y datito.js)
export const TOPE_DEL_MOTIVO = 300;
const CAMBIOS_QUE_SE_NOMBRAN = 3;

const COLUMNAS_FIJAS = Object.freeze(['hoja', 'capa']);
// Lo que `plantear` lee de la columna fija, que en una tabla de varias hojas es una Categoría más (spec 3.4)
const QUE_ES_DE_LA_FIJA = Object.freeze({ hoja: 'La hoja del archivo de cada fila.', capa: 'La capa del archivo de cada fila.' });

const esObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const caracteres = (texto) => Array.from(texto).length;
const cortar = (texto, tope) => Array.from(texto).slice(0, tope).join('');
// Las palabras de un nombre de columna o de hoja, sin tildes ni mayúsculas («Descripción del campo» → descripcion, del, campo)
const palabrasDe = (nombre) => paraComparar(nombre).split(/[^a-z0-9]+/).filter(Boolean);
const claveDeNombre = (nombre) => palabrasDe(nombre).join('_');
const lugarValido = (lugar, hojas) => Number.isInteger(lugar) && lugar >= 0 && lugar < hojas.length;

// ---------------------------------------------------------------------------------------------------------------------
// La forma

const esHoja = (hoja) => esObjeto(hoja) && (hoja.nombre === null || typeof hoja.nombre === 'string')
  && Array.isArray(hoja.columnas) && hoja.columnas.every((columna) => typeof columna === 'string');

/** La forma de una tabla del lector: `{ hojas: [{ nombre, columnas }] }`, sin las fuentes vacías (Ruling 4). Una copia. */
export const formaDe = (tabla) => {
  const fuentes = esObjeto(tabla) && Array.isArray(tabla.fuentes) ? tabla.fuentes : [];
  return {
    hojas: fuentes.filter((fuente) => esHoja(fuente) && fuente.columnas.length > 0)
      .map((fuente) => ({ nombre: fuente.nombre, columnas: [...fuente.columnas] }))
  };
};

/** Si un valor tiene la forma de una forma (`{ hojas: [{ nombre: texto o null, columnas: [texto] }] }`), sin mirar su tamaño. */
export const esForma = (forma) => esObjeto(forma) && Array.isArray(forma.hojas) && forma.hojas.every(esHoja);

// Lo más que puede tener la forma de un archivo con ficha (Ruling 6): la forma se guarda en `datito_fichas.forma`, un TEXT de
// 64 KB, y el libro más grande del portal tiene 7 hojas. Los bytes son los del JSON en UTF-8, como lo guarda la base
export const TOPES_DE_LA_FORMA = Object.freeze({ bytes: 60000, hojas: 30 });

/**
 * Si un archivo con esta forma puede tener ficha (Ruling 6): hasta 30 hojas y hasta 60.000 bytes en JSON (TOPES_DE_LA_FORMA).
 * Lo que no es una forma (`{ hojas: [{ nombre, columnas }] }`) no entra. Una forma sin hojas sí: que la ficha tenga una hoja
 * que entra lo mira validarFicha.
 */
export const formaQueEntra = (forma) => esObjeto(forma) && Array.isArray(forma.hojas)
  && forma.hojas.length <= TOPES_DE_LA_FORMA.hojas && forma.hojas.every(esHoja)
  && new TextEncoder().encode(JSON.stringify(forma)).length <= TOPES_DE_LA_FORMA.bytes;

// Las hojas de una forma que puede llegar de afuera (el cuerpo del PUT): una hoja sin la forma esperada queda sin columnas,
// en su lugar, para que los lugares de la ficha sigan siendo los mismos
const hojasDe = (forma) => (esObjeto(forma) && Array.isArray(forma.hojas)
  ? forma.hojas.map((hoja) => (esHoja(hoja) ? hoja : { nombre: null, columnas: [] }))
  : []);

const mismasColumnas = (a, b) => a.length === b.length && a.every((columna, i) => columna === b[i]);

// Los lugares de las hojas cuyas columnas (en cualquier orden: las que agruparTablas junta en una tabla) se repiten en otra hoja
// de la misma lista
const repetidas = (hojas) => {
  const claves = hojas.map((hoja) => JSON.stringify([...hoja.columnas].sort()));
  return new Set(claves.flatMap((clave, lugar) => (claves.indexOf(clave) !== claves.lastIndexOf(clave) ? [lugar] : [])));
};

/**
 * La misma cantidad de hojas y cada una, en su lugar, con las mismas columnas en el mismo orden; los nombres no se comparan,
 * salvo los de las hojas cuyas columnas se repiten en otra hoja de la forma (spec 6.2 y Ruling 35): entre Gastos_A, Gastos_B y
 * Gastos_Total, con las mismas columnas, un cambio de orden haría sumar por el lugar una hoja que no es.
 */
export const mismaForma = (a, b) => {
  if (!esObjeto(a) || !esObjeto(b) || !Array.isArray(a.hojas) || !Array.isArray(b.hojas) || a.hojas.length !== b.hojas.length) {
    return false;
  }
  const columnasIguales = a.hojas.every((hoja, i) => esHoja(hoja) && esHoja(b.hojas[i])
    && mismasColumnas(hoja.columnas, b.hojas[i].columnas));
  // Con las mismas columnas en cada lugar, las que se repiten son las mismas en las dos formas
  return columnasIguales && [...repetidas(a.hojas)].every((lugar) => a.hojas[lugar].nombre === b.hojas[lugar].nombre);
};

/**
 * Lo que cambió entre las hojas que repiten sus columnas (Ruling 44), con sus nombres como conjuntos y no por lugar: «hoja Y
 * ahora se llama Z» solo en un mismo lugar, si Y ya no está en el archivo y Z no estaba (uno a uno); después, «hoja nueva Z»,
 * «ya no está la hoja Y» y, si las que siguen están en otro orden entre ellas, «las hojas cambiaron de lugar». Por lugar decía
 * «hoja 2026 ahora se llama 2027» de un libro que sumó 2027 y sacó 2024. `antes` y `hoy` son `[{ hoja, lugar }]`.
 */
const cambiosDeNombre = (antes, hoy, { nombresDeAntes, nombresDeHoy, nombreDe }) => {
  const cambios = [];
  const renombradas = new Set();
  for (const { hoja, lugar } of antes) {
    const actual = hoy.find((otra) => otra.lugar === lugar);
    if (actual !== undefined && !nombresDeHoy.has(hoja.nombre) && !nombresDeAntes.has(actual.hoja.nombre)) {
      cambios.push(`hoja ${nombreDe(hoja, lugar)} ahora se llama ${nombreDe(actual.hoja, lugar)}`);
      renombradas.add(lugar);
    }
  }
  const quedanAntes = antes.filter(({ lugar }) => !renombradas.has(lugar));
  const quedanHoy = hoy.filter(({ lugar }) => !renombradas.has(lugar));
  for (const { hoja, lugar } of quedanHoy) {
    if (!nombresDeAntes.has(hoja.nombre)) cambios.push(`hoja nueva ${nombreDe(hoja, lugar)}`);
  }
  for (const { hoja, lugar } of quedanAntes) {
    if (!nombresDeHoy.has(hoja.nombre)) cambios.push(`ya no está la hoja ${nombreDe(hoja, lugar)}`);
  }
  const ordenAntes = quedanAntes.filter(({ hoja }) => nombresDeHoy.has(hoja.nombre)).map(({ hoja }) => hoja.nombre);
  const ordenHoy = quedanHoy.filter(({ hoja }) => nombresDeAntes.has(hoja.nombre)).map(({ hoja }) => hoja.nombre);
  if (JSON.stringify(ordenAntes) !== JSON.stringify(ordenHoy)) cambios.push('las hojas cambiaron de lugar');
  return cambios;
};

/**
 * El motivo de «Para revisar» cuando la forma cambió (spec 2.3): «Cambió: columna nueva X; ya no está Y; hoja nueva Z», por
 * hoja en su lugar, con el nombre de la hoja de hoy si el archivo tiene varias; las hojas con las mismas columnas que otra
 * (Ruling 35) que cambiaron de nombre en su lugar, y las de más o de menos que repiten sus columnas, se comparan por sus
 * nombres (`cambiosDeNombre`, Ruling 44); pasados 3 cambios, «y N cambios más»; hasta 300 caracteres. Solo se llama con dos
 * formas distintas.
 */
export const motivoDelCambio = (antes, ahora) => {
  const viejas = hojasDe(antes);
  const nuevas = hojasDe(ahora);
  const conHoja = Math.max(viejas.length, nuevas.length) > 1;
  const nombreDe = (hoja, i) => hoja.nombre ?? `número ${i + 1}`;
  const repetidasAntes = repetidas(viejas);
  const repetidasHoy = repetidas(nuevas);
  const cambios = [];
  // Las hojas que repiten sus columnas y cambiaron de nombre en su lugar, o que son de más o de menos: van por sus nombres
  const deNombreAntes = [];
  const deNombreHoy = [];
  for (let i = 0; i < Math.min(viejas.length, nuevas.length); i++) {
    const repetida = repetidasAntes.has(i) || repetidasHoy.has(i);
    if (repetida && viejas[i].nombre !== nuevas[i].nombre && mismasColumnas(viejas[i].columnas, nuevas[i].columnas)) {
      deNombreAntes.push({ hoja: viejas[i], lugar: i });
      deNombreHoy.push({ hoja: nuevas[i], lugar: i });
      continue;
    }
    const en = conHoja ? ` en ${nombreDe(nuevas[i], i)}` : '';
    const estaban = new Set(viejas[i].columnas);
    const estan = new Set(nuevas[i].columnas);
    const nuevasColumnas = nuevas[i].columnas.filter((columna) => !estaban.has(columna));
    const quitadas = viejas[i].columnas.filter((columna) => !estan.has(columna));
    for (const columna of nuevasColumnas) cambios.push(`columna nueva ${columna}${en}`);
    for (const columna of quitadas) cambios.push(`ya no está ${columna}${en}`);
    if (nuevasColumnas.length === 0 && quitadas.length === 0 && !mismasColumnas(viejas[i].columnas, nuevas[i].columnas)) {
      cambios.push(`las columnas están en otro orden${en}`);
    }
  }
  const sueltasHoy = [];
  const sueltasAntes = [];
  for (let i = viejas.length; i < nuevas.length; i++) {
    if (repetidasHoy.has(i)) deNombreHoy.push({ hoja: nuevas[i], lugar: i });
    else sueltasHoy.push(i);
  }
  for (let i = nuevas.length; i < viejas.length; i++) {
    if (repetidasAntes.has(i)) deNombreAntes.push({ hoja: viejas[i], lugar: i });
    else sueltasAntes.push(i);
  }
  cambios.push(...cambiosDeNombre(deNombreAntes, deNombreHoy, {
    nombresDeAntes: new Set(viejas.map((hoja) => hoja.nombre)), nombresDeHoy: new Set(nuevas.map((hoja) => hoja.nombre)), nombreDe
  }));
  for (const i of sueltasHoy) cambios.push(`hoja nueva ${nombreDe(nuevas[i], i)}`);
  for (const i of sueltasAntes) cambios.push(`ya no está la hoja ${nombreDe(viejas[i], i)}`);
  if (cambios.length === 0) return 'Cambió la forma del archivo';
  const nombrados = cambios.slice(0, CAMBIOS_QUE_SE_NOMBRAN);
  const resto = cambios.length - nombrados.length;
  if (resto > 0) nombrados.push(`y ${resto} ${resto === 1 ? 'cambio más' : 'cambios más'}`);
  const motivo = `Cambió: ${nombrados.join('; ')}`;
  return caracteres(motivo) > TOPE_DEL_MOTIVO ? `${cortar(motivo, TOPE_DEL_MOTIVO - 1)}…` : motivo;
};

/**
 * Las tablas de las hojas que entran (spec 2.1): las que tienen las mismas columnas, en cualquier orden (el lector junta las
 * filas por el nombre de la columna), van juntas. Las tablas en el orden de su primera hoja en la forma y cada una con sus
 * hojas en orden; los lugares repetidos o que no están en la forma no se cuentan.
 */
export const agruparTablas = (forma, entran) => {
  const hojas = hojasDe(forma);
  const lugares = new Set((Array.isArray(entran) ? entran : []).filter((lugar) => lugarValido(lugar, hojas)));
  const porColumnas = new Map();
  const tablas = [];
  for (let lugar = 0; lugar < hojas.length; lugar++) {
    if (!lugares.has(lugar)) continue;
    const clave = JSON.stringify([...hojas[lugar].columnas].sort());
    let tabla = porColumnas.get(clave);
    if (tabla === undefined) {
      tabla = [];
      porColumnas.set(clave, tabla);
      tablas.push(tabla);
    }
    tabla.push(lugar);
  }
  return tablas;
};

// ---------------------------------------------------------------------------------------------------------------------
// La tabla leída

/**
 * La columna de la hoja de cada fila de una tabla del lector: 'hoja' en un XLSX, 'capa' en un zip de GeoJSON, o null en un
 * CSV o un GeoJSON suelto (una fuente sin nombre: ahí una columna puede llamarse `capa`). Es la primera columna de la tabla.
 * Exportada: las cuentas la usan como una Categoría en una tabla de varias hojas (spec 3.4).
 */
export const columnaFijaDe = (tabla) => {
  if (!esObjeto(tabla) || !Array.isArray(tabla.columnas)) return null;
  const fuentes = Array.isArray(tabla.fuentes) ? tabla.fuentes : [];
  const primera = tabla.columnas[0];
  return COLUMNAS_FIJAS.includes(primera) && fuentes.some((fuente) => esObjeto(fuente) && typeof fuente.nombre === 'string')
    ? primera
    : null;
};

// Lo que se usa de una tabla del lector, o null si no lo es; `fija`, su columna fija (columnaFijaDe)
const leerTabla = (tabla) => {
  if (!esObjeto(tabla) || !Array.isArray(tabla.columnas) || !Array.isArray(tabla.filas)) return null;
  const fija = columnaFijaDe(tabla);
  const indices = new Map();
  tabla.columnas.forEach((columna, indice) => {
    if (typeof columna === 'string' && !indices.has(columna)) indices.set(columna, indice);
  });
  return { filas: tabla.filas, fija, indices };
};

// Las filas de cada hoja de la forma, por el nombre de su hoja en la columna fija; sin columna fija, todas son de la única
// hoja. Dos capas con el mismo nombre (en carpetas distintas) dan sus filas a la primera: el portal no tiene casos así
// (Ruling 5). Son las mismas filas de la tabla, no copias
const filasPorHoja = (leida, hojas) => {
  const porHoja = hojas.map(() => []);
  if (hojas.length === 0) return porHoja;
  const lugares = new Map();
  hojas.forEach((hoja, lugar) => {
    if (hoja.nombre !== null && !lugares.has(hoja.nombre)) lugares.set(hoja.nombre, lugar);
  });
  for (const fila of leida.filas) {
    if (!Array.isArray(fila)) continue;
    const lugar = leida.fija === null ? 0 : lugares.get(fila[0]);
    if (lugar !== undefined) porHoja[lugar].push(fila);
  }
  return porHoja;
};

const filasDeLasHojas = (porHoja, lugares) => lugares.flatMap((lugar) => porHoja[lugar]);

// Los lugares de una tabla de la ficha que están en la forma
const lugaresDe = (tabla, hojas) => (Array.isArray(tabla.hojas) ? tabla.hojas : []).filter((lugar) => lugarValido(lugar, hojas));

/**
 * Los valores de una columna en esas filas, juntados sin tildes, mayúsculas ni espacios de más, cada uno con la escritura
 * más frecuente (con empate, la primera del archivo) y su cantidad, de más a menos frecuente (con empate, en el orden del
 * archivo), sin los más largos que `largo`. Primero se cuentan las escrituras exactas: así se normaliza cada escritura una
 * vez y no cada celda.
 */
const valoresDe = (filas, indice, largo = Infinity) => {
  const exactos = new Map();
  for (const fila of filas) {
    const valor = fila[indice];
    if (tieneDato(valor)) exactos.set(valor, (exactos.get(valor) ?? 0) + 1);
  }
  const grupos = new Map();
  for (const [valor, cantidad] of exactos) {
    const clave = paraComparar(valor);
    const grupo = grupos.get(clave);
    if (grupo === undefined) grupos.set(clave, { valor, cantidad, mejor: cantidad });
    else {
      grupo.cantidad += cantidad;
      if (cantidad > grupo.mejor) Object.assign(grupo, { valor, mejor: cantidad });
    }
  }
  return [...grupos.values()]
    .filter((grupo) => caracteres(grupo.valor) <= largo)
    .sort((a, b) => b.cantidad - a.cantidad)
    .slice(0, TOPE_DE_VALORES)
    .map(({ valor, cantidad }) => ({ valor, cantidad }));
};

// Los primeros 3 valores con dato distintos, como están escritos y en el orden del archivo
const ejemplosDe = (filas, indice) => {
  const ejemplos = [];
  if (indice === undefined) return ejemplos;
  for (const fila of filas) {
    const valor = fila[indice];
    if (tieneDato(valor) && !ejemplos.includes(valor)) ejemplos.push(valor);
    if (ejemplos.length === TOPE_DE_EJEMPLOS) break;
  }
  return ejemplos;
};

// ---------------------------------------------------------------------------------------------------------------------
// Fechas y números, para el borrador

// Las formas de fecha del portal (spec 2.2; el lector ya pasa las de Excel a AAAA-MM-DD). La clave se ordena como texto:
// AAAA-MM-DD y AAAA-MM tal cual, dd/mm/aaaa dada vuelta. null si no es una fecha: un MM/AAAA («05/2026», el boletín
// oficial) o un año suelto no lo son. Exportada: las cuentas filtran por año y toman la fecha más nueva con ella (spec 3.3)
const AAAA_MM_DD = /^(\d{4})-(\d{2})-(\d{2})$/;
const AAAA_MM = /^(\d{4})-(\d{2})$/;
const DD_MM_AAAA = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const esMes = (texto) => Number(texto) >= 1 && Number(texto) <= 12;
const esDia = (texto) => Number(texto) >= 1 && Number(texto) <= 31;
export const claveDeFecha = (texto) => {
  if (typeof texto !== 'string') return null;
  let partes = AAAA_MM_DD.exec(texto);
  if (partes) return esMes(partes[2]) && esDia(partes[3]) ? texto : null;
  partes = AAAA_MM.exec(texto);
  if (partes) return esMes(partes[2]) ? texto : null;
  partes = DD_MM_AAAA.exec(texto);
  if (!partes || !esMes(partes[2]) || !esDia(partes[1])) return null;
  return `${partes[3]}-${partes[2].padStart(2, '0')}-${partes[1].padStart(2, '0')}`;
};

/**
 * La clave de las columnas de año y de mes de una fila (spec 2.1, punto 7): 'AAAA' o 'AAAA-MM', que se ordena como texto, o
 * null si no se leen. `mes` undefined: la tabla no tiene columna de mes. Exportada: la usan las cuentas.
 */
export const claveDeAnioMes = (anio, mes) => {
  if (typeof anio !== 'string' || !/^\d{4}$/.test(anio)) return null;
  if (mes === undefined) return anio;
  if (typeof mes !== 'string' || !/^\d{1,2}$/.test(mes) || !esMes(mes)) return null;
  return `${anio}-${mes.padStart(2, '0')}`;
};

// Los números se leen con datitoNumeros.js, la regla de las cuentas (Ruling 7)

// El formato de los números de una columna de un CSV (spec 2.1, punto 6): coma si hay más valores que solo se leen con coma
// que valores que solo se leen con punto. Si ninguno decide y hay valores como «12.345», coma: son miles con punto (un CSV
// del portal escribe «1.234.567,89»), y leídos con punto darían mil veces menos sin que el control de las cuentas lo note,
// porque todos se leen. Si no, punto
const formatoDe = (filas, indice) => {
  let coma = 0;
  let punto = 0;
  let conMiles = 0;
  for (const fila of filas) {
    const valor = fila[indice];
    if (!tieneDato(valor)) continue;
    const limpio = limpiarNumero(valor);
    if (SOLO_CON_COMA.test(limpio)) coma++;
    else if (PUNTO_DE_MILES.test(limpio)) conMiles++;
    else if (SOLO_CON_PUNTO.test(limpio)) punto++;
  }
  if (coma === 0 && punto === 0) return conMiles > 0 ? 'coma' : 'punto';
  return coma > punto ? 'coma' : 'punto';
};

// ---------------------------------------------------------------------------------------------------------------------
// El borrador (spec 2.2)

// «Casi todas sus celdas con dato» (spec 2.2): 9 de cada 10, el mismo borde que el control automático de las cuentas (más de
// 1 de cada 10 que no se lee manda la ficha a «Para revisar»)
const CASI_TODAS = Object.freeze({ de: 10, son: 9 });
const casiTodas = (cuantas, de) => cuantas * CASI_TODAS.de >= de * CASI_TODAS.son;
// Más valores distintos que estos no son una Categoría (y se dejan de juntar)
const MAXIMO_DE_CATEGORIAS = 100;
const POCAS_CATEGORIAS = 10;
// Un entero de largo fijo desde este largo es un Código (un CUIT, un CUE, un DNI); más corto, puede ser una medida que cae
// siempre en las mismas cifras (pasajeros de 5 cifras)
const LARGO_DE_UN_CODIGO = 8;

// Un Código por su nombre, aunque sus valores parezcan números: identificadores, contactos, coordenadas y la altura de la
// calle, en cualquier palabra del nombre (`aeropuerto_id`, `cod_jurisdiccion`), y el año y el mes, solo como primera palabra
// (`anio`, `anio_censo`; `ejecucion_del_anio` es un monto). Relevamiento del 01/12: 41 de 52 archivos tienen columnas así
const NOMBRES_DE_CODIGO = new Set(['id', 'fid', 'gid', 'objectid', 'cuit', 'cuil', 'dni', 'cue', 'codigo', 'cod', 'nro', 'cp',
  'telefono', 'telefonos', 'tel', 'celular', 'fax', 'latitud', 'longitud', 'lat', 'lng', 'lon', 'altura']);
const NOMBRES_DEL_ANIO = new Set(['anio', 'ano', 'ejercicio']);
const esDelPeriodo = (palabras) => NOMBRES_DEL_ANIO.has(palabras[0]) || palabras[0] === 'mes';
// Un Código por su nombre solo si sus valores se leen como números (una `zona` Norte/Sur es una Categoría): lugares
// catastrales, rutas, pisos y el «número de» algo que no es una cantidad (`numero_lista`, no `numero_de_casos`)
const NOMBRES_DE_CODIGO_SI_ES_NUMERO = new Set(['zona', 'circunscripcion', 'sector', 'manzana', 'parcela', 'seccion', 'ruta',
  'piso']);
const esNumeroDeAlgo = (palabras) => ['numero', 'num'].includes(palabras[0]) && palabras[1] !== 'de';
// Un Número que no se suma por su nombre: porcentajes, promedios, tasas e índices («No: es un promedio o un porcentaje»)
const NOMBRES_DE_PROMEDIO = new Set(['porcentaje', 'porc', 'pct', 'promedio', 'prom', 'media', 'mediana', 'tasa', 'indice',
  'ratio', 'tmda']);
// La columna que nombra cada fila: un Texto que se llama así; si no hay, la columna de la fecha («el mes con más pasajeros»)
const NOMBRES_DE_LA_FILA = new Set(['nombre', 'denominacion', 'razon', 'titulo', 'name']);
// Una hoja de texto por su nombre (spec 2.1, punto 1: «Aviso», «Diccionario», «control»…)
const HOJAS_DE_TEXTO = new Set(['aviso', 'avisos', 'diccionario', 'control', 'leeme', 'readme', 'instrucciones', 'metadatos',
  'portada', 'caratula', 'indice', 'notas', 'fuentes', 'referencias']);
// Una fila de total o de subtotal («Total general», «Totales», «Subtotal», «TOTAL GENERAL»), no «Totalmente»
const DICE_TOTAL = /(^|[^a-z])(sub)?total(es)?([^a-z]|$)/;

// Lo que el borrador mira de una columna en esas filas, de una pasada
const analizar = (filas, indice, formato) => {
  const datos = { conDato: 0, fechas: 0, numeros: 0, enteros: 0, ceroAdelante: false, largos: new Set(), distintos: new Set() };
  if (indice === undefined) return datos;
  for (const fila of filas) {
    const valor = fila[indice];
    if (!tieneDato(valor)) continue;
    datos.conDato++;
    if (claveDeFecha(valor) !== null) datos.fechas++;
    if (leerNumero(valor, formato) !== 'sin_numero') {
      datos.numeros++;
      if (/^\d+$/.test(valor)) {
        datos.enteros++;
        datos.largos.add(valor.length);
      }
      if (/^0\d/.test(valor)) datos.ceroAdelante = true;
    }
    if (datos.distintos.size <= MAXIMO_DE_CATEGORIAS) datos.distintos.add(paraComparar(valor));
  }
  return datos;
};

/**
 * El tipo de una columna en el borrador, en este orden:
 * 1. Código, por su nombre (NOMBRES_DE_CODIGO, o el año o el mes como primera palabra).
 * 2. Texto, si no tiene ningún dato.
 * 3. Fecha o período, si casi todas sus celdas con dato son AAAA-MM-DD, AAAA-MM o dd/mm/aaaa.
 * 4. Si casi todas se leen como número: Código si su nombre lo dice (NOMBRES_DE_CODIGO_SI_ES_NUMERO), si alguno empieza con
 *    un cero («01», «01.1») o si son todos enteros del mismo largo, de 8 cifras o más; si no, Número.
 * 5. Categoría si tiene hasta 100 valores distintos y cada uno se repite, en promedio, dos veces o más (o, en una tabla
 *    chica, hasta 10 valores distintos con alguno repetido: los sentidos de 7 recorridos); si no, Texto (nombres,
 *    direcciones).
 */
const tipoDe = (nombre, datos) => {
  const palabras = palabrasDe(nombre);
  if (palabras.some((palabra) => NOMBRES_DE_CODIGO.has(palabra)) || esDelPeriodo(palabras)) return 'codigo';
  if (datos.conDato === 0) return 'texto';
  if (casiTodas(datos.fechas, datos.conDato)) return 'fecha';
  if (casiTodas(datos.numeros, datos.conDato)) {
    const porNombre = palabras.some((palabra) => NOMBRES_DE_CODIGO_SI_ES_NUMERO.has(palabra)) || esNumeroDeAlgo(palabras);
    const largoFijo = datos.numeros > 1 && datos.enteros === datos.numeros && datos.largos.size === 1
      && [...datos.largos][0] >= LARGO_DE_UN_CODIGO;
    return porNombre || datos.ceroAdelante || largoFijo ? 'codigo' : 'numero';
  }
  const distintos = datos.distintos.size;
  const esCategoria = distintos <= MAXIMO_DE_CATEGORIAS
    && (distintos * 2 <= datos.conDato || (distintos < datos.conDato && distintos <= POCAS_CATEGORIAS));
  return esCategoria ? 'categoria' : 'texto';
};

// El formato de los números de una columna. Solo cuenta en un CSV: las cuentas lo aplican solo cuando el archivo es un CSV,
// porque los números de un XLSX o de un GeoJSON llegan siempre con punto decimal. En una tabla sin columna fija (un CSV o un
// GeoJSON suelto, que el borrador no distingue) se deduce de sus valores, y en un GeoJSON suelto queda solo como dato; en
// un XLSX o un zip de GeoJSON es null
const formatoDeLaColumna = (leida, filas, indice) => (leida.fija === null && indice !== undefined
  ? formatoDe(filas, indice)
  : null);

const tipoEnLasFilas = (leida, filas, nombre) => {
  const indice = leida.indices.get(nombre);
  const formato = formatoDeLaColumna(leida, filas, indice);
  return { indice, formato, tipo: tipoDe(nombre, analizar(filas, indice, formato ?? 'punto')) };
};

// Los lugares de un grupo de hojas con las mismas columnas (al menos tres) que tienen tantas filas como las otras juntas:
// pueden estar repitiéndolas (la capa de todas las líneas de colectivo, un consolidado)
const lasQueJuntan = (grupo, porHoja) => {
  if (grupo.length < 3) return [];
  const total = grupo.reduce((suma, lugar) => suma + porHoja[lugar].length, 0);
  return grupo.filter((lugar) => porHoja[lugar].length > 0 && porHoja[lugar].length * 2 === total);
};

/**
 * Las hojas que entran en el borrador (spec 2.1, punto 1):
 * - afuera las de texto por su nombre (HOJAS_DE_TEXTO) y las que no tienen ninguna fila;
 * - en un libro, si alguna de las que quedan tiene una columna Número, afuera las que no tienen ninguna (Proveedores, dos
 *   hojas de un listado sin números, entran las dos). En un zip no: una capa de una sola línea tiene `linea` toda en números;
 * - en un zip de GeoJSON, de cada grupo de capas con las mismas columnas, solo la que junta a las otras, si la hay
 *   (colectivos: la de todas las líneas, no las de cada línea). En un libro no: con una hoja que repite a otras, la persona
 *   elige, y la pestaña avisa;
 * - si no queda ninguna, la de más filas: una ficha tiene al menos una hoja que entra.
 */
const hojasQueEntran = (leida, hojas, porHoja) => {
  const candidatas = [];
  for (let lugar = 0; lugar < hojas.length; lugar++) {
    const { nombre } = hojas[lugar];
    const deTexto = nombre !== null && palabrasDe(nombre).some((palabra) => HOJAS_DE_TEXTO.has(palabra));
    if (!deTexto && porHoja[lugar].length > 0) candidatas.push(lugar);
  }
  const conNumeros = leida.fija !== 'hoja' ? [] : candidatas.filter((lugar) => hojas[lugar].columnas
    .some((nombre) => tipoEnLasFilas(leida, porHoja[lugar], nombre).tipo === 'numero'));
  let entran = conNumeros.length > 0 ? conNumeros : candidatas;
  if (leida.fija === 'capa') {
    entran = agruparTablas({ hojas }, entran)
      .flatMap((grupo) => {
        const junta = lasQueJuntan(grupo, porHoja);
        return junta.length > 0 ? [junta[0]] : grupo;
      })
      .sort((a, b) => a - b);
  }
  if (entran.length === 0 && hojas.length > 0) {
    entran = [hojas.reduce((mayor, _, lugar) => (porHoja[lugar].length > porHoja[mayor].length ? lugar : mayor), 0)];
  }
  return entran;
};

/**
 * El diccionario del archivo (spec 2.2): la primera hoja que se llama «Diccionario», con una columna del campo, una de la
 * descripción y, si la tiene, una de la hoja del campo. Como el lector renombra «hoja» (es su columna fija) a `columna_N`, la
 * de la hoja se busca por su nombre o, si no, por sus valores: la otra columna con más nombres de hojas del archivo.
 * Devuelve `(lugares, nombre) → descripción | null`: primero el campo en una de esas hojas, después un campo sin hoja; todo
 * sin tildes ni mayúsculas. Sin diccionario, null.
 */
const NOMBRES_DEL_CAMPO = new Set(['campo', 'columna', 'variable', 'atributo', 'field', 'nombre_campo', 'nombre_del_campo',
  'nombre_de_campo', 'nombre_columna', 'nombre_de_la_columna']);
const NOMBRES_DE_LA_DESCRIPCION = new Set(['descripcion', 'definicion', 'detalle', 'significado', 'description',
  'descripcion_del_campo']);
const NOMBRES_DE_LA_HOJA = new Set(['hoja', 'tabla', 'pestana', 'sheet', 'nombre_hoja', 'nombre_de_la_hoja']);

const diccionarioDe = (leida, hojas, porHoja) => {
  const lugar = hojas.findIndex((hoja) => hoja.nombre !== null && palabrasDe(hoja.nombre).includes('diccionario'));
  if (lugar < 0) return null;
  const { columnas } = hojas[lugar];
  const filas = porHoja[lugar];
  const conNombre = (nombres) => columnas.find((columna) => nombres.has(claveDeNombre(columna)));
  const campo = conNombre(NOMBRES_DEL_CAMPO);
  const descripcion = conNombre(NOMBRES_DE_LA_DESCRIPCION);
  if (campo === undefined || descripcion === undefined) return null;
  const deLasHojas = new Set(hojas.filter((hoja) => hoja.nombre !== null).map((hoja) => paraComparar(hoja.nombre)));
  let hoja = conNombre(NOMBRES_DE_LA_HOJA);
  if (hoja === undefined) {
    let mejor = 0;
    for (const otra of columnas) {
      if (otra === campo || otra === descripcion) continue;
      const indice = leida.indices.get(otra);
      const cuantas = filas.filter((fila) => tieneDato(fila[indice]) && deLasHojas.has(paraComparar(fila[indice]))).length;
      if (cuantas > mejor) [hoja, mejor] = [otra, cuantas];
    }
  }
  const iCampo = leida.indices.get(campo);
  const iDescripcion = leida.indices.get(descripcion);
  const iHoja = hoja === undefined ? undefined : leida.indices.get(hoja);
  const porHojaYCampo = new Map();
  const porCampo = new Map();
  for (const fila of filas) {
    const [suCampo, suDescripcion] = [fila[iCampo], fila[iDescripcion]];
    if (!tieneDato(suCampo) || !tieneDato(suDescripcion)) continue;
    const suHoja = iHoja === undefined ? '' : fila[iHoja];
    const clave = tieneDato(suHoja) ? `${paraComparar(suHoja)}\u0000${paraComparar(suCampo)}` : paraComparar(suCampo);
    const destino = tieneDato(suHoja) ? porHojaYCampo : porCampo;
    if (!destino.has(clave)) destino.set(clave, suDescripcion);
  }
  return (lugares, nombre) => {
    for (const lugarDeLaHoja of lugares) {
      const encontrada = porHojaYCampo.get(`${paraComparar(hojas[lugarDeLaHoja].nombre)}\u0000${paraComparar(nombre)}`);
      if (encontrada !== undefined) return encontrada;
    }
    return porCampo.get(paraComparar(nombre)) ?? null;
  };
};

// Los valores distintos de una columna son más de uno (se corta en el segundo)
const masDeUnValor = (filas, indice) => {
  let primero = null;
  for (const fila of filas) {
    const valor = fila[indice];
    if (!tieneDato(valor)) continue;
    if (primero === null) primero = valor;
    else if (valor !== primero) return true;
  }
  return false;
};

// Alguna fila con dato de la columna dice total o subtotal, y no todas
const conAlgunTotal = (filas, indice) => {
  if (indice === undefined) return false;
  let conDato = 0;
  let deTotal = 0;
  for (const fila of filas) {
    const valor = fila[indice];
    if (!tieneDato(valor)) continue;
    conDato++;
    if (DICE_TOTAL.test(paraComparar(valor))) deTotal++;
  }
  return deTotal > 0 && deTotal < conDato;
};

/**
 * Una tabla del borrador:
 * - la fecha: la primera columna de Fecha o período; si no hay, la de año (y la de mes) entre los Códigos;
 * - en un Número, «se suma» es «No: es un promedio o un porcentaje» por su nombre (NOMBRES_DE_PROMEDIO) y «No: es un valor
 *   de cada fecha» si la fecha de la tabla es una fecha de corte (su nombre dice «corte») con más de un valor (el plantel);
 *   si no, «Sí»;
 * - una regla «[columna] contiene total» por cada Categoría o Texto que tiene alguna fila de total o subtotal y no todas;
 * - la columna que nombra cada fila (NOMBRES_DE_LA_FILA), y los «Qué es» del diccionario del archivo, si lo trae.
 */
const tablaDelBorrador = (leida, hojas, porHoja, lugares, diccionario) => {
  const filas = filasDeLasHojas(porHoja, lugares);
  const analizadas = hojas[lugares[0]].columnas.map((nombre) => ({ nombre, ...tipoEnLasFilas(leida, filas, nombre) }));
  const conPalabra = (tipo, nombres) => analizadas
    .find((columna) => columna.tipo === tipo && palabrasDe(columna.nombre).some((palabra) => nombres.has(palabra)));
  const deFecha = analizadas.find((columna) => columna.tipo === 'fecha');
  const primeraPalabra = (nombres) => analizadas
    .find((columna) => columna.tipo === 'codigo' && nombres.has(palabrasDe(columna.nombre)[0]));
  const anio = primeraPalabra(NOMBRES_DEL_ANIO);
  const mes = primeraPalabra(new Set(['mes']));
  let fecha = null;
  if (deFecha !== undefined) fecha = { tipo: 'columna', columna: deFecha.nombre };
  else if (anio !== undefined) fecha = { tipo: 'anio_mes', anio: anio.nombre, mes: mes?.nombre ?? null };
  const deCorte = deFecha !== undefined && palabrasDe(deFecha.nombre).includes('corte') && masDeUnValor(filas, deFecha.indice);
  const queNombra = conPalabra('texto', NOMBRES_DE_LA_FILA);
  const reglas = analizadas
    .filter(({ tipo, indice }) => (tipo === 'categoria' || tipo === 'texto') && conAlgunTotal(filas, indice))
    .slice(0, TOPES_DE_LA_FICHA.reglas)
    .map(({ nombre }) => ({ columna: nombre, condicion: 'contiene', valor: 'total' }));
  const columnas = analizadas.map(({ nombre, tipo, formato }) => {
    const palabras = palabrasDe(nombre);
    let seSuma = null;
    if (tipo === 'numero') {
      if (palabras.some((palabra) => NOMBRES_DE_PROMEDIO.has(palabra))) seSuma = 'no_promedio';
      else seSuma = deCorte ? 'no_fechas' : 'si';
    }
    const delDiccionario = diccionario === null ? null : diccionario(lugares, nombre);
    return {
      nombre, tipo, se_suma: seSuma, unidad: null, unidad_origen: null, formato: tipo === 'numero' ? formato : null,
      se_filtra_siempre: false,
      que_es: delDiccionario === null ? null : cortar(delDiccionario.trim(), TOPES_DE_LA_FICHA.que_es),
      que_es_origen: delDiccionario === null ? null : 'diccionario'
    };
  });
  return {
    hojas: lugares,
    cada_fila: { ...UNA_FILA, origen: null },
    se_cuenta: { tipo: 'filas', columna: null, ...UNA_FILA, origen: null },
    columna_nombre: queNombra?.nombre ?? (fecha?.tipo === 'columna' ? fecha.columna : null),
    fecha,
    reglas,
    columnas,
    aclaracion: null
  };
};

/**
 * El borrador de la ficha, sin IA (spec 2.2): las hojas que entran, sus tablas y, por tabla, lo que se deduce del archivo.
 * Ya es una ficha válida (`validarFicha` la devuelve igual). `forma` tiene que ser `formaDe(tabla)` del archivo leído ahora
 * (las filas se reparten en las hojas por su nombre); sin `forma`, la saca de la tabla. Con `entran` (una lista de lugares de
 * la forma: los que no están se descartan), esas son las hojas que entran, en lugar de las que elige el código: así arma
 * `adaptarFicha` las tablas de las hojas que eligió la persona.
 */
export const armarBorrador = (entrada) => {
  const { tabla, forma, entran: pedidas } = esObjeto(entrada) ? entrada : {};
  const leida = leerTabla(tabla);
  const hojas = leida === null ? [] : hojasDe(forma === undefined ? formaDe(tabla) : forma);
  if (hojas.length === 0) return { version: VERSION_DE_LA_FICHA, entran: [], tablas: [] };
  const porHoja = filasPorHoja(leida, hojas);
  const entran = Array.isArray(pedidas)
    ? [...new Set(pedidas.filter((lugar) => lugarValido(lugar, hojas)))].sort((a, b) => a - b)
    : hojasQueEntran(leida, hojas, porHoja);
  const diccionario = diccionarioDe(leida, hojas, porHoja);
  return {
    version: VERSION_DE_LA_FICHA,
    entran,
    tablas: agruparTablas({ hojas }, entran).map((lugares) => tablaDelBorrador(leida, hojas, porHoja, lugares, diccionario))
  };
};

// ---------------------------------------------------------------------------------------------------------------------
// La propuesta de Haiku y la revisión

const esPorDefecto = (nombres) => esObjeto(nombres) && nombres.una === UNA_FILA.una && nombres.varias === UNA_FILA.varias;
const textoPropuesto = (valor) => (typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : null);
const nombresPropuestos = (valor) => {
  const una = textoPropuesto(valor?.una);
  const varias = textoPropuesto(valor?.varias);
  return una !== null && varias !== null ? { una, varias } : null;
};

/**
 * Copia la propuesta de `proponer` (Ruling 1: `{ tablas: [{ cada_fila, se_cuenta, columnas: [{ nombre, que_es, unidad }] }] }`,
 * en el orden de `ficha.tablas`, ya validada) solo donde la ficha tiene el valor por defecto: los nombres de la fila y de lo
 * que se cuenta si siguen en «una fila» / «filas», un «Qué es» vacío y la unidad vacía de un Número. Lo copiado lleva la
 * marca de la IA. Devuelve otra ficha.
 */
export const aplicarPropuesta = (ficha, propuesta) => {
  if (!esObjeto(ficha) || !Array.isArray(ficha.tablas)) return ficha;
  const conPropuesta = structuredClone(ficha);
  const propuestas = esObjeto(propuesta) && Array.isArray(propuesta.tablas) ? propuesta.tablas : [];
  conPropuesta.tablas.forEach((tabla, t) => {
    const deLaTabla = propuestas[t];
    if (!esObjeto(tabla) || !esObjeto(deLaTabla)) return;
    const cadaFila = nombresPropuestos(deLaTabla.cada_fila);
    if (cadaFila !== null && esPorDefecto(tabla.cada_fila)) tabla.cada_fila = { ...cadaFila, origen: 'ia' };
    const seCuenta = nombresPropuestos(deLaTabla.se_cuenta);
    if (seCuenta !== null && esPorDefecto(tabla.se_cuenta)) tabla.se_cuenta = { ...tabla.se_cuenta, ...seCuenta, origen: 'ia' };
    const porNombre = new Map((Array.isArray(deLaTabla.columnas) ? deLaTabla.columnas : [])
      .filter(esObjeto).map((columna) => [columna.nombre, columna]));
    for (const columna of Array.isArray(tabla.columnas) ? tabla.columnas : []) {
      const propuestaDeLaColumna = esObjeto(columna) ? porNombre.get(columna.nombre) : undefined;
      if (propuestaDeLaColumna === undefined) continue;
      const queEs = textoPropuesto(propuestaDeLaColumna.que_es);
      if (queEs !== null && columna.que_es === null) Object.assign(columna, { que_es: queEs, que_es_origen: 'ia' });
      const unidad = textoPropuesto(propuestaDeLaColumna.unidad);
      if (unidad !== null && columna.tipo === 'numero' && columna.unidad === null) {
        Object.assign(columna, { unidad, unidad_origen: 'ia' });
      }
    }
  });
  return conPropuesta;
};

/**
 * La ficha al marcarla revisada: sin las marcas de la IA. La del diccionario queda: no es una propuesta que espera revisión,
 * dice de dónde salió el texto. Devuelve otra ficha.
 */
export const limpiarOrigenes = (ficha) => {
  if (!esObjeto(ficha) || !Array.isArray(ficha.tablas)) return ficha;
  const limpia = structuredClone(ficha);
  for (const tabla of limpia.tablas) {
    if (!esObjeto(tabla)) continue;
    if (esObjeto(tabla.cada_fila)) tabla.cada_fila.origen = null;
    if (esObjeto(tabla.se_cuenta)) tabla.se_cuenta.origen = null;
    for (const columna of Array.isArray(tabla.columnas) ? tabla.columnas : []) {
      if (!esObjeto(columna)) continue;
      columna.unidad_origen = null;
      if (columna.que_es_origen === 'ia') columna.que_es_origen = null;
    }
  }
  return limpia;
};

// ---------------------------------------------------------------------------------------------------------------------
// La validación (spec 6.2)

/**
 * Lo que comparten las partes de la validación: las hojas de la forma, los errores (uno por campo: el primero que aparece)
 * y la lectura de cada clase de valor, que suma su error y devuelve el valor normalizado (o null). `hojasBien` pasa a false
 * con una hoja mal puesta: así no se mira si las tablas son las de las hojas que entran, un error que sobraría.
 */
const nuevoValidador = (hojas) => {
  const errores = [];
  const conError = new Set();
  const v = { hojas, errores, hojasBien: true };
  v.error = (campo, clave) => {
    if (conError.has(campo)) return;
    conError.add(campo);
    errores.push({ campo, mensaje: MENSAJES_DE_LA_FICHA[clave] });
  };
  // Un texto recortado, o null si no viene o está vacío (un error si es obligatorio)
  v.texto = (valor, campo, tope, clave, obligatorio = false) => {
    if (valor !== undefined && valor !== null && typeof valor !== 'string') {
      v.error(campo, 'dato');
      return null;
    }
    const recortado = (valor ?? '').trim();
    if (recortado === '') {
      if (obligatorio) v.error(campo, 'falta');
      return null;
    }
    if (caracteres(recortado) > tope) v.error(campo, clave);
    return recortado;
  };
  // Un valor de la lista; sin valor, null (un error si es obligatorio)
  v.opcion = (valor, lista, campo, obligatoria = false) => {
    if (valor === undefined || valor === null) {
      if (obligatoria) v.error(campo, 'opcion');
      return null;
    }
    if (lista.includes(valor)) return valor;
    v.error(campo, 'opcion');
    return null;
  };
  // El nombre de una columna de la tabla (`nombres` null: la tabla no tiene hojas que se puedan leer y no se sabe cuáles son)
  v.columna = (valor, campo, nombres, obligatoria = false) => {
    if (valor === undefined || valor === null || valor === '') {
      if (obligatoria) v.error(campo, 'falta');
      return null;
    }
    if (typeof valor !== 'string') v.error(campo, 'dato');
    else if (nombres !== null && !nombres.has(valor)) v.error(campo, 'columna');
    else return valor;
    return null;
  };
  // El singular y el plural de «cada fila es» o de «qué se cuenta», con su marca
  v.nombres = (valor, campo) => ({
    una: v.texto(valor.una, `${campo}.una`, TOPES_DE_LA_FICHA.texto, 'texto', true),
    varias: v.texto(valor.varias, `${campo}.varias`, TOPES_DE_LA_FICHA.texto, 'texto', true),
    origen: v.opcion(valor.origen, ORIGENES, `${campo}.origen`)
  });
  // Suma un lugar a `lista` si está en la forma y no en `usadas`; si no, el error de ese campo
  v.lugar = (lugar, campo, lista, usadas) => {
    if (!lugarValido(lugar, hojas)) v.error(campo, 'hoja');
    else if (usadas.has(lugar)) v.error(campo, 'hoja_repetida');
    else {
      usadas.add(lugar);
      lista.push(lugar);
      return;
    }
    v.hojasBien = false;
  };
  return v;
};

// La fecha de una tabla (spec 2.1, punto 7): una columna de Fecha o período, o la de año (y la de mes, si la hay), que son
// Códigos. El tipo es el que la ficha da a esa columna (`tipos`); si la ficha no la tiene, ya hay otro error y no se mira
const validarFecha = (v, fecha, campo, nombres, tipos) => {
  if (fecha === undefined || fecha === null) return null;
  if (!esObjeto(fecha)) {
    v.error(campo, 'dato');
    return null;
  }
  const delTipo = (valor, deLaColumna, tipo, clave, obligatoria) => {
    const columna = v.columna(valor, deLaColumna, nombres, obligatoria);
    if (columna === null || !tipos.has(columna) || tipos.get(columna) === tipo) return columna;
    v.error(deLaColumna, clave);
    return null;
  };
  const tipo = v.opcion(fecha.tipo, TIPOS_DE_FECHA, `${campo}.tipo`, true);
  if (tipo === 'columna') return { tipo, columna: delTipo(fecha.columna, `${campo}.columna`, 'fecha', 'fecha_columna', true) };
  if (tipo === 'anio_mes') {
    const anio = delTipo(fecha.anio, `${campo}.anio`, 'codigo', 'fecha_codigo', true);
    return { tipo, anio, mes: delTipo(fecha.mes, `${campo}.mes`, 'codigo', 'fecha_codigo', false) };
  }
  return null;
};

const validarReglas = (v, reglas, campo, nombres) => {
  if (reglas === undefined || reglas === null) return [];
  if (!Array.isArray(reglas)) {
    v.error(campo, 'dato');
    return [];
  }
  if (reglas.length > TOPES_DE_LA_FICHA.reglas) v.error(campo, 'reglas');
  return reglas.map((regla, r) => {
    const deLaRegla = `${campo}.${r}`;
    if (!esObjeto(regla)) {
      v.error(deLaRegla, 'dato');
      return null;
    }
    const columna = v.columna(regla.columna, `${deLaRegla}.columna`, nombres, true);
    const condicion = v.opcion(regla.condicion, CONDICIONES, `${deLaRegla}.condicion`, true);
    // «Está vacía» no lleva valor
    const valor = condicion === 'vacia'
      ? null
      : v.texto(regla.valor, `${deLaRegla}.valor`, TOPES_DE_LA_FICHA.texto, 'texto', true);
    return { columna, condicion, valor };
  });
};

// Una columna: lo que va con su tipo (la unidad, si se suma y el formato, solo en un Número; «se filtra siempre», solo en
// una Categoría y con el true literal) y, sin «Qué es» o sin unidad, sin su marca
const validarColumna = (v, columna, campo) => {
  const tipo = v.opcion(columna.tipo, TIPOS_DE_COLUMNA, `${campo}.tipo`, true);
  const esNumero = tipo === 'numero';
  const seSuma = esNumero ? v.opcion(columna.se_suma, SE_SUMA, `${campo}.se_suma`, true) : null;
  const unidad = esNumero ? v.texto(columna.unidad, `${campo}.unidad`, TOPES_DE_LA_FICHA.texto, 'texto') : null;
  const unidadOrigen = esNumero ? v.opcion(columna.unidad_origen, ORIGENES, `${campo}.unidad_origen`) : null;
  const formato = esNumero ? v.opcion(columna.formato, FORMATOS, `${campo}.formato`) : null;
  const queEs = v.texto(columna.que_es, `${campo}.que_es`, TOPES_DE_LA_FICHA.que_es, 'que_es');
  const queEsOrigen = v.opcion(columna.que_es_origen, ORIGENES_DEL_QUE_ES, `${campo}.que_es_origen`);
  return {
    nombre: columna.nombre,
    tipo,
    se_suma: seSuma,
    unidad,
    unidad_origen: unidad === null ? null : unidadOrigen,
    formato,
    se_filtra_siempre: tipo === 'categoria' && columna.se_filtra_siempre === true,
    que_es: queEs,
    que_es_origen: queEs === null ? null : queEsOrigen
  };
};

// Las columnas de una tabla: cada una de la tabla y una sola vez, y ninguna de la tabla sin poner
const validarColumnas = (v, columnas, campo, nombres) => {
  if (!Array.isArray(columnas)) {
    v.error(campo, 'dato');
    return [];
  }
  const puestas = new Set();
  const validadas = columnas.map((columna, c) => {
    const deLaColumna = `${campo}.${c}`;
    if (!esObjeto(columna)) {
      v.error(deLaColumna, 'dato');
      return null;
    }
    if (typeof columna.nombre !== 'string') v.error(`${deLaColumna}.nombre`, 'dato');
    else if (nombres !== null && !nombres.has(columna.nombre)) v.error(`${deLaColumna}.nombre`, 'columna');
    else if (puestas.has(columna.nombre)) v.error(`${deLaColumna}.nombre`, 'columna_repetida');
    else puestas.add(columna.nombre);
    return validarColumna(v, columna, deLaColumna);
  });
  if (nombres !== null && [...nombres].some((nombre) => !puestas.has(nombre))) v.error(campo, 'faltan_columnas');
  return validadas;
};

// Una tabla, en el orden de sus errores: las hojas, cada fila es, qué se cuenta, la columna que nombra cada fila, la fecha,
// las reglas, las columnas y la aclaración. Sus columnas son las de su primera hoja (las de una tabla son las mismas)
const validarTabla = (v, tabla, campo, usadas) => {
  if (!esObjeto(tabla)) {
    v.error(campo, 'dato');
    v.hojasBien = false;
    return null;
  }
  const lugares = [];
  if (Array.isArray(tabla.hojas)) tabla.hojas.forEach((lugar, k) => v.lugar(lugar, `${campo}.hojas.${k}`, lugares, usadas));
  else {
    v.error(`${campo}.hojas`, 'dato');
    v.hojasBien = false;
  }
  lugares.sort((a, b) => a - b);
  const nombres = lugares.length > 0 ? new Set(v.hojas[lugares[0]].columnas) : null;
  let cadaFila = null;
  if (esObjeto(tabla.cada_fila)) cadaFila = v.nombres(tabla.cada_fila, `${campo}.cada_fila`);
  else v.error(`${campo}.cada_fila`, 'dato');
  let seCuenta = null;
  if (esObjeto(tabla.se_cuenta)) {
    const tipo = v.opcion(tabla.se_cuenta.tipo, TIPOS_DE_CUENTA, `${campo}.se_cuenta.tipo`, true);
    // La columna, solo para contar los valores distintos
    const columna = tipo === 'distintos' ? v.columna(tabla.se_cuenta.columna, `${campo}.se_cuenta.columna`, nombres, true) : null;
    seCuenta = { tipo, columna, ...v.nombres(tabla.se_cuenta, `${campo}.se_cuenta`) };
  } else v.error(`${campo}.se_cuenta`, 'dato');
  const columnaNombre = v.columna(tabla.columna_nombre, `${campo}.columna_nombre`, nombres);
  // Los tipos que la ficha da a sus columnas (los que se pueden leer; sus errores salen con las columnas), para la fecha
  const tipos = new Map();
  for (const columna of Array.isArray(tabla.columnas) ? tabla.columnas : []) {
    const seLee = esObjeto(columna) && typeof columna.nombre === 'string' && TIPOS_DE_COLUMNA.includes(columna.tipo);
    if (seLee && !tipos.has(columna.nombre)) tipos.set(columna.nombre, columna.tipo);
  }
  const fecha = validarFecha(v, tabla.fecha, `${campo}.fecha`, nombres, tipos);
  const reglas = validarReglas(v, tabla.reglas, `${campo}.reglas`, nombres);
  const columnas = validarColumnas(v, tabla.columnas, `${campo}.columnas`, nombres);
  const aclaracion = v.texto(tabla.aclaracion, `${campo}.aclaracion`, TOPES_DE_LA_FICHA.aclaracion, 'aclaracion');
  return {
    hojas: lugares, cada_fila: cadaFila, se_cuenta: seCuenta, columna_nombre: columnaNombre, fecha, reglas, columnas, aclaracion
  };
};

/**
 * Valida el cuerpo de una ficha contra la forma del archivo (la que dio «abrir»). `{ ok: true, ficha }` con la ficha
 * normalizada (los textos recortados, vacío es null, las hojas que entran en orden, solo las claves de la ficha y, en cada
 * columna, solo lo que va con su tipo), o `{ ok: false, errores: [{ campo, mensaje }] }`, un error por campo, con
 * `campo` como `tablas.0.columnas.3.unidad` y un mensaje fijo de MENSAJES_DE_LA_FICHA. Pide:
 * - la versión 1; al menos una hoja que entra, cada una en la forma y sin repetir;
 * - tablas con hojas de la forma, cada hoja en una sola, y que sean las de `agruparTablas` (se mira solo si las hojas
 *   están bien);
 * - cada columna nombrada, en su tabla; cada columna de la tabla, una vez; los tipos y opciones, de sus listas;
 * - los textos de hasta 120 caracteres («Qué es», 200; la aclaración, 300) y hasta 10 reglas por tabla.
 */
export const validarFicha = (cuerpo, forma) => {
  if (!esObjeto(cuerpo)) return { ok: false, errores: [{ campo: 'ficha', mensaje: MENSAJES_DE_LA_FICHA.ficha }] };
  const v = nuevoValidador(hojasDe(forma));
  if (cuerpo.version !== VERSION_DE_LA_FICHA) v.error('version', 'version');
  const entran = [];
  if (Array.isArray(cuerpo.entran) && cuerpo.entran.length > 0) {
    const vistas = new Set();
    cuerpo.entran.forEach((lugar, k) => v.lugar(lugar, `entran.${k}`, entran, vistas));
  } else {
    v.error('entran', 'entran');
    v.hojasBien = false;
  }
  let tablas = [];
  if (Array.isArray(cuerpo.tablas)) {
    const usadas = new Set();
    tablas = cuerpo.tablas.map((tabla, t) => validarTabla(v, tabla, `tablas.${t}`, usadas));
  } else {
    v.error('tablas', 'dato');
    v.hojasBien = false;
  }
  entran.sort((a, b) => a - b);
  if (v.hojasBien) {
    const esperadas = agruparTablas({ hojas: v.hojas }, entran);
    const iguales = esperadas.length === tablas.length && esperadas.every((grupo, t) => mismasColumnas(grupo, tablas[t].hojas));
    if (!iguales) v.error('tablas', 'tablas');
  }
  if (v.errores.length > 0) return { ok: false, errores: v.errores };
  return { ok: true, ficha: { version: VERSION_DE_LA_FICHA, entran, tablas } };
};

// ---------------------------------------------------------------------------------------------------------------------
// La ficha de un archivo que cambió y lo que falta para marcarla revisada (spec 2.4 y 4.3)

// Si la fecha de una tabla (la de validarFicha: null, una columna, o el año y el mes) nombra columnas que están, con su tipo
// (`tipos`: el de cada columna de la tabla)
const fechaQueCierra = (fecha, tipos) => {
  if (fecha === null) return true;
  if (!esObjeto(fecha)) return false;
  if (fecha.tipo === 'columna') return tipos.get(fecha.columna) === 'fecha';
  return fecha.tipo === 'anio_mes' && tipos.get(fecha.anio) === 'codigo'
    && ((fecha.mes ?? null) === null || tipos.get(fecha.mes) === 'codigo');
};

// Una tabla del borrador de hoy con lo que decía la tabla de la ficha anterior que sigue sirviendo: los nombres de cada fila,
// la aclaración, lo de cada columna que sigue estando (entera: su tipo, si se suma, su unidad…), las reglas de columnas que
// siguen, y la columna que nombra cada fila, la de los distintos y la fecha si sus columnas siguen (con su tipo, la fecha). Lo
// demás, del borrador
const tablaAdaptada = (vieja, nueva) => {
  const nombres = new Set(nueva.columnas.map((columna) => columna.nombre));
  const sigue = (nombre) => typeof nombre === 'string' && nombres.has(nombre);
  const deAntes = new Map((Array.isArray(vieja.columnas) ? vieja.columnas : [])
    .filter((columna) => esObjeto(columna) && sigue(columna.nombre))
    .map((columna) => [columna.nombre, columna]));
  const columnas = nueva.columnas.map((columna) => (deAntes.has(columna.nombre)
    ? { ...columna, ...structuredClone(deAntes.get(columna.nombre)) }
    : columna));
  const tipos = new Map(columnas.map((columna) => [columna.nombre, columna.tipo]));
  const seCuenta = esObjeto(vieja.se_cuenta) && (vieja.se_cuenta.tipo !== 'distintos' || sigue(vieja.se_cuenta.columna))
    ? structuredClone(vieja.se_cuenta)
    : nueva.se_cuenta;
  const columnaNombre = vieja.columna_nombre ?? null;
  const fecha = [vieja.fecha ?? null, nueva.fecha].find((una) => fechaQueCierra(una, tipos)) ?? null;
  return {
    ...nueva,
    cada_fila: esObjeto(vieja.cada_fila) ? structuredClone(vieja.cada_fila) : nueva.cada_fila,
    se_cuenta: seCuenta,
    columna_nombre: columnaNombre === null || sigue(columnaNombre) ? columnaNombre : nueva.columna_nombre,
    fecha: structuredClone(fecha),
    reglas: (Array.isArray(vieja.reglas) ? vieja.reglas : [])
      .filter((regla) => esObjeto(regla) && sigue(regla.columna)).map((regla) => structuredClone(regla)),
    columnas,
    aclaracion: vieja.aclaracion ?? null
  };
};

// Si dos hojas tienen alguna columna en común
const algunaEnComun = (una, otra) => una.columnas.some((columna) => otra.columnas.includes(columna));

// Qué hoja de antes es cada hoja de hoy (Rulings 34 y 35), por sus lugares en las dos formas:
// - `iguales` (Map lugar de hoy → lugar de antes): la misma hoja sin cambios, con el mismo nombre y las mismas columnas en el
//   mismo orden, en cualquier lugar (una hoja nueva adelante, o una que ya no está, corre a las demás) o, si no, con las
//   mismas columnas cuando hay una sola así de cada lado entre las que faltan (una hoja renombrada);
// - `paraLosNombres`, de las que quedan, solo para tomar los nombres de su tabla: la del mismo nombre (una sola de cada lado:
//   la misma hoja con otras columnas; en un CSV, la única fuente, sin nombre) si tiene alguna columna en común con la de antes
//   (si no, la hoja ya es otra cosa); y, si al final queda una sola sin reconocer de cada lado con alguna columna en común, esa
//   (un XLSX de una hoja con el nombre del año que suma una columna).
// Las demás no son ninguna.
const parejasDeHojas = (antes, hoy) => {
  const iguales = new Map();
  const tomadas = new Set();
  hoy.forEach((hoja, lugar) => {
    const deAntes = antes.findIndex((vieja, otro) => !tomadas.has(otro) && vieja.nombre === hoja.nombre
      && mismasColumnas(vieja.columnas, hoja.columnas));
    if (deAntes === -1) return;
    iguales.set(lugar, deAntes);
    tomadas.add(deAntes);
  });
  const sueltasDeHoy = hoy.map((_, lugar) => lugar).filter((lugar) => !iguales.has(lugar));
  const sueltasDeAntes = antes.map((_, lugar) => lugar).filter((lugar) => !tomadas.has(lugar));
  const unaSola = (lista, condicion) => {
    const encontradas = lista.filter(condicion);
    return encontradas.length === 1 ? encontradas[0] : null;
  };
  for (const lugar of sueltasDeHoy) {
    const columnas = (otra) => mismasColumnas(otra.columnas, hoy[lugar].columnas);
    const deAntes = unaSola(sueltasDeAntes, (otro) => columnas(antes[otro]));
    if (deAntes !== null && unaSola(sueltasDeHoy, (otro) => columnas(hoy[otro])) === lugar) {
      iguales.set(lugar, deAntes);
      tomadas.add(deAntes);
    }
  }
  const paraLosNombres = new Map();
  const restantesDeHoy = sueltasDeHoy.filter((lugar) => !iguales.has(lugar));
  const restantesDeAntes = sueltasDeAntes.filter((lugar) => !tomadas.has(lugar));
  for (const lugar of restantesDeHoy) {
    const nombre = (otra) => otra.nombre === hoy[lugar].nombre;
    const deAntes = unaSola(restantesDeAntes, (otro) => nombre(antes[otro]));
    if (deAntes !== null && unaSola(restantesDeHoy, (otro) => nombre(hoy[otro])) === lugar
      && algunaEnComun(antes[deAntes], hoy[lugar])) {
      paraLosNombres.set(lugar, deAntes);
    }
  }
  const nombradas = new Set(paraLosNombres.values());
  const ultimaDeHoy = restantesDeHoy.filter((lugar) => !paraLosNombres.has(lugar));
  const ultimaDeAntes = restantesDeAntes.filter((lugar) => !nombradas.has(lugar));
  if (ultimaDeHoy.length === 1 && ultimaDeAntes.length === 1 && algunaEnComun(antes[ultimaDeAntes[0]], hoy[ultimaDeHoy[0]])) {
    paraLosNombres.set(ultimaDeHoy[0], ultimaDeAntes[0]);
  }
  return { iguales, paraLosNombres };
};

/**
 * La ficha para revisar un archivo cuya forma cambió (spec 2.4): la anterior (`ficha`, guardada con `formaAnterior`) nombra
 * columnas que pueden ya no estar y no nombra las nuevas, así que no se puede guardar contra la forma de hoy (`forma` =
 * `formaDe(tabla)`, la tabla leída hoy). Se arma sobre el borrador del archivo de hoy, con cada hoja de hoy reconocida entre
 * las de antes por su nombre y sus columnas, en cualquier lugar (`parejasDeHojas`, Rulings 31 y 34):
 * - las hojas que entran: la que es la misma hoja sin cambios entra o no como la dejó la persona (si sacó una hoja que repite
 *   a otras, ni un cambio en otra hoja ni una hoja nueva adelante la vuelven a meter, y una ficha revisada no suma dos veces);
 *   las demás (cambiaron o no se reconocen), como el borrador. Si así no entra ninguna, las del borrador;
 * - cada tabla de hoy toma lo que sigue sirviendo (`tablaAdaptada`) de la tabla anterior de una de sus hojas: primero de una
 *   que es la misma sin cambios y, si no hay, de una que es la misma con otras columnas (`paraLosNombres`: un CSV que suma
 *   una columna conserva sus nombres). Nunca de la tabla del mismo lugar: una hoja que se separa de su grupo toma los nombres
 *   del suyo. Sin ninguna, lo del borrador.
 * Devuelve la ficha validada contra `forma` o, si algo no cierra, la armada: sus errores salen al guardarla, en campos que ya
 * son los del archivo de hoy. Sin una ficha anterior con tablas, el borrador. No cambia lo que recibe.
 */
export const adaptarFicha = ({ ficha, formaAnterior, tabla, forma } = {}) => {
  const delCodigo = armarBorrador({ tabla, forma });
  const viejas = esObjeto(ficha) && Array.isArray(ficha.tablas) ? ficha.tablas.filter(esObjeto) : [];
  if (viejas.length === 0) return delCodigo;
  const hojas = hojasDe(forma);
  const { iguales, paraLosNombres } = parejasDeHojas(hojasDe(formaAnterior), hojas);
  const entranAntes = new Set(Array.isArray(ficha.entran) ? ficha.entran : []);
  const entranDelCodigo = new Set(delCodigo.entran);
  let entran = hojas.map((_, lugar) => lugar)
    .filter((lugar) => (iguales.has(lugar) ? entranAntes.has(iguales.get(lugar)) : entranDelCodigo.has(lugar)));
  if (entran.length === 0) entran = delCodigo.entran;
  const borrador = mismasColumnas(entran, delCodigo.entran) ? delCodigo : armarBorrador({ tabla, forma, entran });
  // La tabla anterior de la hoja de antes `lugar`, o undefined si esa hoja no entraba
  const tablaDe = (lugar) => viejas.find((una) => Array.isArray(una.hojas) && una.hojas.includes(lugar));
  const anteriorDe = (nueva) => {
    for (const parejas of [iguales, paraLosNombres]) {
      for (const lugar of nueva.hojas) {
        const vieja = parejas.has(lugar) ? tablaDe(parejas.get(lugar)) : undefined;
        if (vieja !== undefined) return vieja;
      }
    }
    return null;
  };
  const tablas = borrador.tablas.map((nueva) => {
    const vieja = anteriorDe(nueva);
    return vieja === null ? structuredClone(nueva) : tablaAdaptada(vieja, structuredClone(nueva));
  });
  const adaptada = { ...structuredClone(borrador), tablas };
  const validada = validarFicha(adaptada, forma);
  return validada.ok ? validada.ficha : adaptada;
};

/**
 * Lo que le falta a una ficha ya validada para marcarla revisada (Rulings 11 y 16 de la entrega 2), con `formato` el del
 * archivo: por tabla, la fecha o el período si alguna columna no se suma entre fechas (sin ella no hay una fecha más nueva que
 * tomar, y cada cuenta la volvería a mandar a revisar) y, solo en un CSV (Ruling 10), el formato de los números de cada
 * Número (sin él, las cuentas sobre esa columna van a «Para revisar»). `[{ campo, mensaje }]`, en el orden de validarFicha,
 * con los mensajes de MENSAJES_DE_LA_FICHA; vacío si no falta nada. Sin marcarla, la ficha se guarda igual.
 */
export const faltasParaMarcarRevisada = (ficha, formato) => {
  const errores = [];
  const esCsv = typeof formato === 'string' && formato.trim().toUpperCase() === 'CSV';
  const tablas = esObjeto(ficha) && Array.isArray(ficha.tablas) ? ficha.tablas : [];
  tablas.forEach((tabla, t) => {
    const columnas = esObjeto(tabla) && Array.isArray(tabla.columnas) ? tabla.columnas : [];
    const esNumero = (columna) => esObjeto(columna) && columna.tipo === 'numero';
    if (columnas.some((columna) => esNumero(columna) && columna.se_suma === 'no_fechas') && (tabla.fecha ?? null) === null) {
      errores.push({ campo: `tablas.${t}.fecha`, mensaje: MENSAJES_DE_LA_FICHA.fecha_falta });
    }
    if (!esCsv) return;
    columnas.forEach((columna, c) => {
      if (esNumero(columna) && (columna.formato ?? null) === null) {
        errores.push({ campo: `tablas.${t}.columnas.${c}.formato`, mensaje: MENSAJES_DE_LA_FICHA.formato_falta });
      }
    });
  });
  return errores;
};

// ---------------------------------------------------------------------------------------------------------------------
// La pestaña y el modelo

/**
 * Lo que la pestaña imprime de cada hoja (o capa) de la forma, también de las que no entran (spec 4.1 y 4.3): su nombre, sus
 * filas y, por columna, 3 ejemplos y hasta 40 valores juntados sin tildes ni mayúsculas con su cantidad. `avisos`: las hojas
 * que entran y tienen tantas filas como las otras de su tabla juntas (spec 2.1). Muestra todas las filas, también las que
 * no entran por las reglas: con ellas se escriben las reglas. `forma` tiene que ser `formaDe(tabla)` del archivo leído ahora
 * (las filas se reparten en las hojas por su nombre); sin `forma`, la saca de la tabla.
 */
export const vistaDeLaFicha = (entrada) => {
  const { tabla, forma, ficha } = esObjeto(entrada) ? entrada : {};
  const leida = leerTabla(tabla);
  if (leida === null) return { hojas: [], avisos: [] };
  const hojas = hojasDe(forma === undefined ? formaDe(tabla) : forma);
  const porHoja = filasPorHoja(leida, hojas);
  const palabra = leida.fija === 'capa' ? 'capa' : 'hoja';
  const avisos = agruparTablas({ hojas }, esObjeto(ficha) ? ficha.entran : [])
    .flatMap((grupo) => lasQueJuntan(grupo, porHoja))
    .map((lugar) => `La ${palabra} «${hojas[lugar].nombre}» tiene tantas filas como las otras de su tabla juntas: `
      + 'puede estar repitiéndolas.');
  return {
    hojas: hojas.map((hoja, lugar) => ({
      nombre: hoja.nombre,
      filas: porHoja[lugar].length,
      columnas: hoja.columnas.map((nombre) => {
        const indice = leida.indices.get(nombre);
        return {
          nombre,
          ejemplos: ejemplosDe(porHoja[lugar], indice),
          valores: indice === undefined ? [] : valoresDe(porHoja[lugar], indice)
        };
      })
    })),
    avisos
  };
};

// La primera y la última fecha de una columna, como figuran en el archivo
const extremosDeFecha = (filas, indice) => {
  let primera = null;
  let ultima = null;
  if (indice !== undefined) {
    for (const fila of filas) {
      const clave = claveDeFecha(fila[indice]);
      if (clave === null) continue;
      if (primera === null || clave < primera.clave) primera = { clave, texto: fila[indice] };
      if (ultima === null || clave > ultima.clave) ultima = { clave, texto: fila[indice] };
    }
  }
  return { primera: primera?.texto ?? null, ultima: ultima?.texto ?? null };
};

// El primer y el último año (y mes) de las columnas de año y de mes: 'AAAA' o 'AAAA-MM'. Con columna de mes, solo cuentan
// las filas con un año y un mes que se leen
const extremosDeAnioMes = (filas, iAnio, iMes) => {
  let primera = null;
  let ultima = null;
  if (iAnio !== undefined) {
    for (const fila of filas) {
      const clave = claveDeAnioMes(fila[iAnio], iMes === undefined ? undefined : (fila[iMes] ?? null));
      if (clave === null) continue;
      if (primera === null || clave < primera) primera = clave;
      if (ultima === null || clave > ultima) ultima = clave;
    }
  }
  return { primera, ultima };
};

const fechaParaPlantear = (fecha, filas, leida) => {
  if (!esObjeto(fecha)) return null;
  if (fecha.tipo === 'columna') {
    return { tipo: 'columna', columna: fecha.columna, ...extremosDeFecha(filas, leida.indices.get(fecha.columna)) };
  }
  if (fecha.tipo === 'anio_mes') {
    const iMes = fecha.mes === null ? undefined : leida.indices.get(fecha.mes);
    const extremos = extremosDeAnioMes(filas, leida.indices.get(fecha.anio), iMes);
    return { tipo: 'anio_mes', anio: fecha.anio, mes: fecha.mes ?? null, ...extremos };
  }
  return null;
};

const columnaParaPlantear = (columna, filas, leida) => {
  const indice = leida.indices.get(columna.nombre);
  const base = { nombre: columna.nombre, tipo: columna.tipo, que_es: columna.que_es ?? null };
  if (columna.tipo === 'numero') return { ...base, unidad: columna.unidad ?? null, se_suma: columna.se_suma ?? null };
  if (columna.tipo === 'categoria') {
    const valores = indice === undefined ? [] : valoresDe(filas, indice, LARGO_PARA_PLANTEAR).map(({ valor }) => valor);
    return { ...base, se_filtra_siempre: columna.se_filtra_siempre === true, valores };
  }
  if (columna.tipo === 'fecha') return { ...base, ...extremosDeFecha(filas, indice) };
  return base;
};

/**
 * Las filas que entran por las reglas de una tabla («Filas que no entran», spec 2.1, punto 5): una fila que cumple alguna
 * regla no entra. «es» y «no es» comparan la celda entera y «contiene» busca el valor dentro de ella, las tres sin tildes,
 * mayúsculas ni espacios de más; «está vacía» es sin dato (vacío o «-»). Una regla rara, sin valor o de una columna que la
 * tabla no tiene no se aplica. Devuelve `(fila) => boolean` para las filas del lector, con `columnas` las de su tabla.
 * Exportada: es la única definición de esas reglas.
 */
export const filtroDeLasReglas = (reglas, columnas) => {
  const indices = new Map();
  (Array.isArray(columnas) ? columnas : []).forEach((columna, indice) => {
    if (typeof columna === 'string' && !indices.has(columna)) indices.set(columna, indice);
  });
  const aplicables = (Array.isArray(reglas) ? reglas : [])
    .filter((regla) => esObjeto(regla) && indices.has(regla.columna) && CONDICIONES.includes(regla.condicion)
      && (regla.condicion === 'vacia' || (typeof regla.valor === 'string' && paraComparar(regla.valor) !== '')))
    .map((regla) => ({
      indice: indices.get(regla.columna),
      condicion: regla.condicion,
      valor: regla.condicion === 'vacia' ? '' : paraComparar(regla.valor)
    }));
  if (aplicables.length === 0) return () => true;
  return (fila) => !aplicables.some(({ indice, condicion, valor }) => {
    const celda = fila[indice];
    if (condicion === 'vacia') return !tieneDato(celda);
    const texto = paraComparar(celda);
    if (condicion === 'es') return texto === valor;
    if (condicion === 'no_es') return texto !== valor;
    return texto.includes(valor);
  });
};

// Lo común de las dos llamadas: la tabla leída, las hojas de su forma, las filas de cada tabla que entran por sus reglas
// (las que no entran no llegan al modelo: ni sus valores, ni sus fechas, ni sus ejemplos) y las tablas de la ficha (una
// tabla rara queda vacía, en su lugar: la propuesta y el plan nombran las tablas por su número)
const paraElModelo = (entrada) => {
  const { tabla, ficha } = esObjeto(entrada) ? entrada : {};
  const leida = leerTabla(tabla);
  if (leida === null || !esObjeto(ficha) || !Array.isArray(ficha.tablas)) return null;
  const { hojas } = formaDe(tabla);
  const porHoja = filasPorHoja(leida, hojas);
  return ficha.tablas.map((cruda) => {
    const deLaFicha = esObjeto(cruda) ? cruda : {};
    const lugares = lugaresDe(deLaFicha, hojas);
    return {
      leida,
      deLaFicha,
      columnas: (Array.isArray(deLaFicha.columnas) ? deLaFicha.columnas : []).filter(esObjeto),
      filas: filasDeLasHojas(porHoja, lugares).filter(filtroDeLasReglas(deLaFicha.reglas, tabla.columnas)),
      nombres: leida.fija === null ? null : lugares.map((lugar) => hojas[lugar].nombre)
    };
  });
};

/**
 * La ficha recortada para `plantear` (spec 3.4): por tabla, su número, sus hojas, cada fila es, qué se cuenta, la columna que
 * nombra cada fila, la fecha (con su primera y su última) y, por columna, el nombre, el tipo y «Qué es»; en un Número, su
 * unidad y si se suma; en una Categoría, si se filtra siempre y hasta 40 valores (de hasta 60 caracteres); en una Fecha, la
 * primera y la última. En una tabla de varias hojas, la hoja (o la capa) va primero, como una Categoría con sus nombres.
 * Los valores y las fechas salen de las filas que entran por las reglas de la tabla (`filtroDeLasReglas`).
 */
export const fichaParaPlantear = (entrada) => {
  const tablas = paraElModelo(entrada);
  if (tablas === null) return { tablas: [] };
  return {
    tablas: tablas.map(({ leida, deLaFicha, columnas, filas, nombres }, numero) => {
      const paraPlantear = columnas.map((columna) => columnaParaPlantear(columna, filas, leida));
      if (nombres !== null && nombres.length > 1) {
        paraPlantear.unshift({
          nombre: leida.fija, tipo: 'categoria', que_es: QUE_ES_DE_LA_FIJA[leida.fija], se_filtra_siempre: false, valores: nombres
        });
      }
      return {
        tabla: numero,
        hojas: nombres,
        cada_fila: { una: deLaFicha.cada_fila?.una ?? null, varias: deLaFicha.cada_fila?.varias ?? null },
        se_cuenta: {
          tipo: deLaFicha.se_cuenta?.tipo ?? null,
          columna: deLaFicha.se_cuenta?.columna ?? null,
          una: deLaFicha.se_cuenta?.una ?? null,
          varias: deLaFicha.se_cuenta?.varias ?? null
        },
        columna_nombre: deLaFicha.columna_nombre ?? null,
        fecha: fechaParaPlantear(deLaFicha.fecha, filas, leida),
        columnas: paraPlantear
      };
    })
  };
};

/** Lo que va a `proponer` (spec 3.5): por tabla, sus hojas y sus columnas con el tipo y 3 ejemplos. */
export const fichaParaProponer = (entrada) => {
  const tablas = paraElModelo(entrada);
  if (tablas === null) return { tablas: [] };
  return {
    tablas: tablas.map(({ leida, columnas, filas, nombres }) => ({
      hojas: nombres,
      columnas: columnas.map((columna) => ({
        nombre: columna.nombre, tipo: columna.tipo, ejemplos: ejemplosDe(filas, leida.indices.get(columna.nombre))
      }))
    }))
  };
};

// ---------------------------------------------------------------------------------------------------------------------
// El hermano y el gemelo (spec 2.4 y 3.2)

const nombreDelRecurso = (recurso) => (esObjeto(recurso) && typeof recurso.nombre === 'string'
  ? paraComparar(recurso.nombre)
  : '');
const formatoDelRecurso = (recurso) => (esObjeto(recurso) && typeof recurso.formato === 'string'
  ? recurso.formato.trim().toUpperCase()
  : '');

// Una copia de la ficha sin el formato de los números de ninguna columna
const sinFormatos = (ficha) => {
  if (!Array.isArray(ficha.tablas)) return ficha;
  const copia = structuredClone(ficha);
  for (const tabla of copia.tablas) {
    for (const columna of esObjeto(tabla) && Array.isArray(tabla.columnas) ? tabla.columnas : []) {
      if (esObjeto(columna)) columna.formato = null;
    }
  }
  return copia;
};

/**
 * La ficha que se copia a un recurso nuevo (spec 2.4): de `fichas` (las revisadas del mismo dataset, con su `forma`, su
 * `cargado` y su `formato`; una con otro `estado` no cuenta), la de otro recurso con la misma forma y la carga más nueva, con
 * el desempate del catálogo (masNuevoPrimero: con la misma fecha, el año más nuevo del nombre; si no, la primera). null si
 * no hay. El formato de los números de cada columna viaja solo entre dos archivos del mismo formato (un CSV con «1.234,56»
 * no le dice nada a un XLSX): si no, o sin saber los dos formatos, queda en null.
 */
export const hermanoParaCopiar = (entrada) => {
  const { recurso, forma, fichas } = esObjeto(entrada) ? entrada : {};
  const propio = esObjeto(recurso) ? recurso.id : undefined;
  const elegida = (Array.isArray(fichas) ? fichas : [])
    .filter((otra) => esObjeto(otra) && otra.recurso_id !== propio && (otra.estado === undefined || otra.estado === 'revisada')
      && esObjeto(otra.ficha) && mismaForma(otra.forma, forma))
    .reduce((mejor, otra) => (mejor === null || masNuevoPrimero(otra, mejor) < 0 ? otra : mejor), null);
  if (elegida === null) return null;
  const formato = formatoDelRecurso(recurso);
  const mismoFormato = formato !== '' && formato === formatoDelRecurso(elegida);
  return { recurso_id: elegida.recurso_id, ficha: mismoFormato ? elegida.ficha : sinFormatos(elegida.ficha) };
};

// «Copiada de <archivo>: revisala y marcala» (spec 2.3), sin punto final, como los demás motivos
const ANTES_DEL_HERMANO = 'Copiada de ';
const DESPUES_DEL_HERMANO = ': revisala y marcala';

/**
 * El motivo de «Para revisar» de una ficha copiada de un hermano (spec 2.3 y 2.4): «Copiada de <nombre>: revisala y marcala»,
 * con el nombre del archivo del hermano (`{ nombre, formato }`, del catálogo) cortado para que el motivo entre en
 * TOPE_DEL_MOTIVO. Un archivo sin nombre en el portal se nombra por su formato («CSV»), como en «archivo no legible».
 */
export const motivoDeLaCopia = (hermano) => {
  const deTexto = (valor) => (typeof valor === 'string' ? valor.trim() : '');
  const nombre = esObjeto(hermano) ? deTexto(hermano.nombre) || deTexto(hermano.formato) : '';
  const lugar = TOPE_DEL_MOTIVO - caracteres(ANTES_DEL_HERMANO) - caracteres(DESPUES_DEL_HERMANO);
  return `${ANTES_DEL_HERMANO}${caracteres(nombre) > lugar ? `${cortar(nombre, lugar - 1)}…` : nombre}${DESPUES_DEL_HERMANO}`;
};

/** El mismo nombre sin tildes, mayúsculas ni espacios de más, en otro formato (el CSV y el XLSX de un listado). */
export const esGemelo = (a, b) => {
  const nombre = nombreDelRecurso(a);
  const [formatoA, formatoB] = [formatoDelRecurso(a), formatoDelRecurso(b)];
  return nombre !== '' && nombre === nombreDelRecurso(b) && formatoA !== '' && formatoB !== '' && formatoA !== formatoB;
};

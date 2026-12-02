/**
 * Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, sección 3): bajar un archivo del portal y leer sus filas.
 * Entrega 2 (spec 2026-12-01-datito-fichas-y-cuentas, sección 7): los dos cortes por separado, las fuentes y la columna `capa`.
 *
 * - `bajarArchivo(url, { base, fetch })`: solo del esquema y el host de la base del portal, con las redirecciones seguidas a
 *   mano (hasta 3, sin salir de ese host), un tiempo límite para todo el pedido y los bytes contados mientras llegan.
 * - `leerArchivo({ formato }, buffer)`: CSV, XLSX o GeoJSON (suelto o en un zip), según el formato del portal, en una tabla
 *   `{ columnas, filas, cortado, cortado_filas, cortado_columnas, fuentes }` de textos. Encabezados vacíos o repetidos,
 *   `columna_N` (N, su posición); celdas sin los espacios de los extremos y cortadas en 200 caracteres; hasta 30 columnas (las
 *   que el modelo puede recibir y en las que se busca) y 20.000 filas: lo que sigue no se lee y no es un error, pero
 *   `cortado_filas` (pudo quedar una fila afuera) o `cortado_columnas` (quedó una columna con datos afuera) lo dicen, y
 *   `cortado`, cualquiera de los dos.
 *   `fuentes` son las hojas de un XLSX o los .geojson de un zip (un CSV o un GeoJSON suelto, una sola, con `nombre: null`):
 *   `[{ nombre, columnas }]`, con las columnas que cada una sumó a la tabla, sin la fija (`hoja` o `capa`), en el orden en que
 *   aparecen. Las fichas (la forma de un archivo) salen de ahí.
 * - Lo que no se puede bajar o leer termina en `ArchivoNoLegible`, con su motivo: 'host', 'tamano', 'tiempo', 'formato' o
 *   'roto'. Su mensaje es fijo; el error de abajo va en `cause`, solo para la consola.
 *
 * La memoria: el hosting tiene 1 GB para toda la cuenta y una caída tumba al RPAD. Cada tope está porque un archivo chico
 * puede ocupar cientos de MB al leerlo.
 * - Bajado: hasta 3 MB. Descomprimido: hasta 15 MB entre todas las entradas de un zip que se leen (5 MB si son GeoJSON),
 *   controlado antes de abrir cada una (lo que declara el zip) y mientras se descomprime (lo que sale de verdad, por si el
 *   zip miente).
 * - El CSV se recorre de a una fila y se deja de leer en la 20.000. De cada fila se separan 30 campos: el resto se recorre,
 *   respetando las comillas, sin guardarlo; y de cada campo se guardan hasta 800 caracteres (una fila de 3 MB con un millón
 *   de campos, o un campo de 3 MB, no se copian).
 * - El GeoJSON se lee de a un archivo, entero, con JSON.parse, que arma un objeto por cada { y una lista por cada [: un
 *   archivo de 5 MB de `{},` ocuparía cientos de MB. Por eso, antes, se cuentan: más de 500.000, 'tamano'.
 * - El XLSX se lee por partes con el lector de exceljs, de a una fila y sin el libro entero en memoria. El zip lo abre jszip y
 *   no exceljs: exceljs guarda en un archivo temporal toda hoja que llega antes que sus textos (Excel las guarda así), corta
 *   las letras con tilde que caen entre dos partes y no deja contar lo descomprimido. Por eso se le pasan las partes ya
 *   descomprimidas y como texto, en el orden que necesita, a los métodos internos del lector de exceljs 4.4: si una versión
 *   nueva los cambia, fallan los tests de XLSX.
 * - exceljs ocupa unos 30 MB al cargarse: se carga recién con el primer XLSX. jszip, con el primer zip. Ninguno de los dos se
 *   importa al arrancar: este archivo llega a routes/index.js, y un despliegue a medias (sin «Run NPM Install») no puede
 *   tumbar el RPAD (Ruling 61). Si no se pueden cargar, el archivo no se puede leer ('roto').
 * - `fuentes` no crece con los datos: una por hoja o capa abierta, cada una con a lo sumo las 30 columnas de la tabla, y esos
 *   nombres son los mismos textos de la tabla (no una copia por fuente).
 */
import { posix } from 'node:path';
import { Readable } from 'node:stream';

export const TOPES_DE_LECTURA = Object.freeze({
  bajado: 3 * 1024 * 1024,
  descomprimido: 15 * 1024 * 1024,
  // Lo descomprimido de un GeoJSON (suelto o todos los de un zip): JSON.parse lo multiplica
  geojson: 5 * 1024 * 1024,
  filas: 20000,
  celda: 200,
  columnas: 30,
  tiempo: 10000
});

// Las { y [ de un GeoJSON (también las de adentro de los textos: contar de más no molesta), cada una un objeto o una lista
const LLAVES_DEL_GEOJSON = 500000;
// Lo que se guarda de un campo de un CSV: lo que `limpiar` necesita para dejar 200 caracteres
const TOPE_DEL_CAMPO = 4 * TOPES_DE_LECTURA.celda;

const MENSAJES = Object.freeze({
  host: 'El archivo no está en el portal de datos abiertos.',
  tamano: 'El archivo es más grande de lo que se puede leer.',
  tiempo: 'El portal no terminó de mandar el archivo a tiempo.',
  formato: 'El archivo no tiene un formato que se pueda leer.',
  roto: 'El archivo no se pudo leer.'
});

export class ArchivoNoLegible extends Error {
  constructor(motivo, opciones) {
    super(MENSAJES[motivo] ?? MENSAJES.roto, opciones);
    this.name = 'ArchivoNoLegible';
    this.motivo = motivo;
  }
}

const esObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);

// ---------------------------------------------------------------------------------------------------------------------
// Bajar

const REDIRECCIONES = 3;
const ES_REDIRECCION = new Set([301, 302, 303, 307, 308]);

const aUrl = (texto, relativaA) => {
  try {
    return new URL(texto, relativaA);
  } catch {
    return null;
  }
};

// La base del portal, si es una URL http o https; si no, null (y no se baja nada)
const origenDe = (base) => {
  const url = typeof base === 'string' || base instanceof URL ? aUrl(base) : null;
  return url !== null && (url.protocol === 'https:' || url.protocol === 'http:') ? url : null;
};

// El mismo esquema y el mismo host (con su puerto) que la base, y sin usuario ni clave
const dentroDe = (url, origen) => url !== null && origen !== null && url.protocol === origen.protocol
  && url.host === origen.host && url.username === '' && url.password === '';

// Suelta una respuesta que no se va a leer (una redirección, un error), para que no quede la conexión tomada
const descartar = (respuesta) => {
  respuesta.body?.cancel().catch(() => {});
};

// El cuerpo, contado mientras llega: el Content-Length puede faltar o mentir
const leerCuerpo = async (respuesta, senal) => {
  const declarado = Number(respuesta.headers.get('content-length'));
  if (Number.isFinite(declarado) && declarado > TOPES_DE_LECTURA.bajado) {
    descartar(respuesta);
    throw new ArchivoNoLegible('tamano');
  }
  if (!respuesta.body) return Buffer.alloc(0);
  const lector = respuesta.body.getReader();
  // Si vence el tiempo con una lectura esperando, la lectura termina (vacía o con el error del signal)
  const alVencer = () => { lector.cancel(senal.reason).catch(() => {}); };
  senal.addEventListener('abort', alVencer, { once: true });
  const partes = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await lector.read();
      if (senal.aborted) throw new ArchivoNoLegible('tiempo');
      if (done) break;
      total += value.byteLength;
      if (total > TOPES_DE_LECTURA.bajado) {
        lector.cancel().catch(() => {});
        throw new ArchivoNoLegible('tamano');
      }
      partes.push(value);
    }
  } finally {
    senal.removeEventListener('abort', alVencer);
  }
  return Buffer.concat(partes, total);
};

/**
 * Baja un archivo del portal. Rechaza con 'host' (sin llamar a `fetch`) lo que no tenga el esquema y el host de `base`; sigue a
 * mano hasta 3 redirecciones, cada una dentro de ese host ('host' si sale, 'roto' si son más); 'tamano' al pasar los 3 MB;
 * 'tiempo' a los 10 s del primer pedido; 'roto' con un status de error o la red caída.
 */
export const bajarArchivo = async (url, { base, fetch: pedir = globalThis.fetch } = {}) => {
  const origen = origenDe(base);
  let actual = typeof url === 'string' ? aUrl(url) : null;
  if (!dentroDe(actual, origen)) throw new ArchivoNoLegible('host');
  const senal = AbortSignal.timeout(TOPES_DE_LECTURA.tiempo);
  try {
    for (let redirecciones = 0; ; redirecciones++) {
      const respuesta = await pedir(actual.href, { redirect: 'manual', signal: senal });
      if (ES_REDIRECCION.has(respuesta.status)) {
        descartar(respuesta);
        const destino = respuesta.headers.get('location');
        if (redirecciones >= REDIRECCIONES || !destino) throw new ArchivoNoLegible('roto');
        actual = aUrl(destino, actual);
        if (!dentroDe(actual, origen)) throw new ArchivoNoLegible('host');
        continue;
      }
      if (!respuesta.ok) {
        descartar(respuesta);
        throw new ArchivoNoLegible('roto');
      }
      return await leerCuerpo(respuesta, senal);
    }
  } catch (error) {
    if (error instanceof ArchivoNoLegible) throw error;
    throw new ArchivoNoLegible(senal.aborted ? 'tiempo' : 'roto', { cause: error });
  }
};

// ---------------------------------------------------------------------------------------------------------------------
// La tabla

// Una celda o un encabezado: sin los espacios de los extremos, con los saltos de línea como \n y hasta 200 caracteres
// (contados como Array.from, no como unidades de UTF-16). Un texto enorme se recorta antes, para no copiarlo entero
const limpiar = (valor) => {
  let texto = (typeof valor === 'string' ? valor : String(valor ?? '')).trimStart();
  if (texto.length > 4 * TOPES_DE_LECTURA.celda) texto = texto.slice(0, 4 * TOPES_DE_LECTURA.celda);
  if (texto.includes('\r')) texto = texto.replace(/\r\n?/g, '\n');
  texto = texto.trimEnd();
  // 200 caracteres ocupan hasta 400 unidades: si la de la punta es media letra, queda fuera de las 200
  if (texto.length > TOPES_DE_LECTURA.celda) {
    texto = Array.from(texto.slice(0, 2 * TOPES_DE_LECTURA.celda)).slice(0, TOPES_DE_LECTURA.celda).join('').trimEnd();
  }
  return texto;
};

/**
 * Los nombres de las columnas de una fuente (un CSV, una hoja), de su fila de encabezados: `celdas` son los `[posición, texto]`
 * con algo, de la 1 en adelante (hasta la 30: los lectores no separan más). Un encabezado vacío o repetido (o reservado, como
 * `hoja`) pasa a `columna_N`, con N su posición (y `_2`, `_3`… si ese nombre ya está). `nombre(posición)` da también el de
 * una columna que el encabezado no tiene; pasada la 30, null: nunca se arma un nombre que no entra.
 */
const nuevoEncabezado = (celdas, reservados = []) => {
  const usados = new Set(reservados);
  const porPosicion = new Map();
  for (const [posicion, texto] of celdas) {
    if (posicion <= TOPES_DE_LECTURA.columnas && !usados.has(texto)) {
      usados.add(texto);
      porPosicion.set(posicion, texto);
    }
  }
  const nombre = (posicion) => {
    if (posicion > TOPES_DE_LECTURA.columnas) return null;
    if (!porPosicion.has(posicion)) {
      let generado = `columna_${posicion}`;
      for (let n = 2; usados.has(generado); n++) generado = `columna_${posicion}_${n}`;
      usados.add(generado);
      porPosicion.set(posicion, generado);
    }
    return porPosicion.get(posicion);
  };
  // Hasta la última posición con encabezado, sin pasar las que entran en la tabla (una celda suelta muy a la derecha no
  // arma miles de columnas)
  const ultima = Math.min(celdas.length > 0 ? celdas[celdas.length - 1][0] : 0, TOPES_DE_LECTURA.columnas);
  const nombres = [];
  for (let posicion = 1; posicion <= ultima; posicion++) nombres.push(nombre(posicion));
  return { nombres, nombre };
};

/**
 * La tabla que se arma de a una fila, juntando fuentes por el nombre de la columna (las hojas de un libro, los .geojson de un
 * zip). `fijas` son las columnas del principio (`hoja`, `capa`). Una columna nueva entra mientras haya lugar (30); sus celdas,
 * si no, se dejan. Una fila sin ningún dato fuera de las fijas no entra, salvo con `siempre` (un elemento de un GeoJSON es una
 * fila aunque no tenga properties).
 * Cada fuente empieza con `nuevaFuente(nombre)`, antes de leerla, y anota las columnas de la tabla que usa (por su encabezado
 * o por sus celdas), sin las fijas, una vez cada una y en el orden en que aparecen.
 * Dos cortes, por separado: `cortado_filas`, si pudo quedar una fila afuera (una fila después de la 20.000, o lo que el lector
 * marque con `marcarCortadaPorFilas`), y `cortado_columnas`, si un encabezado o una celda con dato no tuvo lugar entre las 30
 * columnas (o lo que marque con `marcarCortadaPorColumnas`). `cortado` es cualquiera de los dos.
 */
const nuevaTabla = (fijas = []) => {
  const columnas = [...fijas];
  const indices = new Map(columnas.map((nombre, i) => [nombre, i]));
  const esFija = new Set(fijas);
  const filas = [];
  const fuentes = [];
  // La fuente que se está leyendo, con los índices de las columnas que ya anotó
  let actual = null;
  let cortadoFilas = false;
  let cortadoColumnas = false;
  const indiceDe = (nombre) => {
    let indice = indices.get(nombre);
    if (indice === undefined) {
      if (columnas.length >= TOPES_DE_LECTURA.columnas) return -1;
      indice = columnas.length;
      indices.set(nombre, indice);
      columnas.push(nombre);
    }
    // El nombre de la tabla, no el que llegó: las fuentes comparten los textos de la tabla
    if (actual !== null && !esFija.has(nombre) && !actual.usadas.has(indice)) {
      actual.usadas.add(indice);
      actual.fuente.columnas.push(columnas[indice]);
    }
    return indice;
  };
  const llena = () => filas.length >= TOPES_DE_LECTURA.filas;
  return {
    llena,
    marcarCortadaPorFilas: () => { cortadoFilas = true; },
    marcarCortadaPorColumnas: () => { cortadoColumnas = true; },
    nuevaFuente: (nombre) => {
      const fuente = { nombre, columnas: [] };
      fuentes.push(fuente);
      actual = { fuente, usadas: new Set() };
    },
    registrar: (nombres) => {
      for (const nombre of nombres) if (indiceDe(nombre) < 0) cortadoColumnas = true;
    },
    // Suma una fila de pares [nombre, texto] (un iterable: no hace falta armar la lista entera). false si la tabla ya estaba
    // llena: el lector deja de leer
    agregar: (pares, { siempre = false } = {}) => {
      if (llena()) {
        cortadoFilas = true;
        return false;
      }
      const fila = [];
      let datos = 0;
      for (const [nombre, texto] of pares) {
        const indice = nombre === null ? -1 : indiceDe(nombre);
        if (indice < 0) {
          if (texto !== '') cortadoColumnas = true;
          continue;
        }
        fila[indice] = texto;
        if (texto !== '' && !esFija.has(nombre)) datos++;
      }
      if (datos > 0 || siempre) filas.push(fila);
      return true;
    },
    resultado: () => {
      for (const fila of filas) {
        for (let i = 0; i < columnas.length; i++) fila[i] ??= '';
      }
      return {
        columnas, filas, cortado: cortadoFilas || cortadoColumnas, cortado_filas: cortadoFilas, cortado_columnas: cortadoColumnas,
        fuentes
      };
    }
  };
};

// ---------------------------------------------------------------------------------------------------------------------
// Los bytes y el texto

const comoBytes = (entrada) => {
  if (Buffer.isBuffer(entrada)) return entrada;
  if (entrada instanceof Uint8Array) return Buffer.from(entrada.buffer, entrada.byteOffset, entrada.byteLength);
  throw new ArchivoNoLegible('roto');
};

// Lo que no es un ArchivoNoLegible, al leer, es un archivo que no se pudo leer
const conMotivo = (leer) => async (entrada) => {
  try {
    return await leer(entrada);
  } catch (error) {
    if (error instanceof ArchivoNoLegible) throw error;
    throw new ArchivoNoLegible('roto', { cause: error });
  }
};

const UTF8_ESTRICTO = new TextDecoder('utf-8', { fatal: true });
// Windows-1252 de 0x80 a 0x9F; lo demás coincide con Latin-1. A mano, para no depender del ICU del servidor: los cinco que
// 1252 no define quedan como en Latin-1, igual que en el TextDecoder del navegador
const DE_0X80_A_0X9F = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F'
  + '\u0090‘’“”•–—˜™š›œ\u009DžŸ';
const BOM_UTF8 = Buffer.from([0xef, 0xbb, 0xbf]);

// UTF-8 (con o sin BOM, que se saca) y, si no es UTF-8 válido, Windows-1252
const aTexto = (bytes) => {
  try {
    return UTF8_ESTRICTO.decode(bytes);
  } catch {
    const sinBom = bytes.subarray(0, 3).equals(BOM_UTF8) ? bytes.subarray(3) : bytes;
    return sinBom.toString('latin1').replace(/[\x80-\x9f]/g, (letra) => DE_0X80_A_0X9F[letra.charCodeAt(0) - 0x80]);
  }
};

// ---------------------------------------------------------------------------------------------------------------------
// CSV

const SEPARADORES = Object.freeze([',', ';', '\t']);

// El separador: el que más aparece en la primera línea, sin contar lo que está entre comillas; si no hay ninguno, la coma
const separadorDe = (texto, desde) => {
  const cuenta = new Map(SEPARADORES.map((separador) => [separador, 0]));
  let entreComillas = false;
  for (let i = desde; i < texto.length; i++) {
    const letra = texto[i];
    if (letra === '"') entreComillas = !entreComillas;
    else if (!entreComillas && (letra === '\n' || letra === '\r')) break;
    else if (!entreComillas && cuenta.has(letra)) cuenta.set(letra, cuenta.get(letra) + 1);
  }
  return SEPARADORES.reduce((mejor, separador) => (cuenta.get(separador) > cuenta.get(mejor) ? separador : mejor));
};

// Hasta el próximo separador o fin de línea
const finDelCampo = (texto, desde, separador) => {
  let i = desde;
  while (i < texto.length && texto[i] !== separador && texto[i] !== '\n' && texto[i] !== '\r') i++;
  return i;
};

/**
 * Las filas de un CSV (RFC 4180), de a una, como `{ valores, cortada }`: un campo entre comillas puede tener separadores,
 * saltos de línea y comillas dobladas. Fin de línea CRLF, LF o CR. Con tolerancia: lo que sigue a unas comillas de cierre se
 * suma al campo, y unas comillas sin cerrar toman lo que queda del archivo.
 * La memoria: `valores` tiene hasta 30 campos, cada uno de hasta 800 caracteres. El resto de la fila se recorre con las
 * mismas reglas (las comillas siguen mandando) sin guardarlo, y `cortada` dice si tenía algún dato.
 * Exportada para los tests.
 */
export function* filasCsv(texto, separador, desde = 0) {
  let i = desde;
  let campo = '';
  // Suma al campo lo de [inicio, fin) mientras no pase el tope: lo de más se recorre pero no se copia
  const sumar = (inicio, fin) => {
    const resto = TOPE_DEL_CAMPO - campo.length;
    if (resto > 0 && fin > inicio) campo += texto.slice(inicio, Math.min(fin, inicio + resto));
  };
  const recorrer = () => {};
  // Un campo desde `i`, que queda en el separador, el fin de línea o el fin del texto. Sin `guardar`, solo lo recorre
  const leerCampo = (guardar) => {
    campo = '';
    const agregar = guardar ? sumar : recorrer;
    if (texto[i] === '"') {
      let tramo = i + 1;
      for (;;) {
        const comillas = texto.indexOf('"', tramo);
        if (comillas === -1) {
          agregar(tramo, texto.length);
          i = texto.length;
          break;
        }
        if (texto[comillas + 1] === '"') {
          agregar(tramo, comillas + 1);
          tramo = comillas + 2;
          continue;
        }
        agregar(tramo, comillas);
        i = comillas + 1;
        break;
      }
    }
    const fin = finDelCampo(texto, i, separador);
    agregar(i, fin);
    i = fin;
  };
  while (i < texto.length) {
    const valores = [];
    let cortada = false;
    for (;;) {
      if (valores.length < TOPES_DE_LECTURA.columnas) {
        leerCampo(true);
        valores.push(campo);
      } else {
        // Pasada la 30, alcanza con saber si hay algún dato: hasta encontrarlo se mira cada campo (cortado a 800)
        leerCampo(!cortada);
        if (!cortada && limpiar(campo) !== '') cortada = true;
      }
      if (texto[i] !== separador) break;
      i++;
    }
    campo = '';
    if (texto[i] === '\r') i++;
    if (texto[i] === '\n') i++;
    yield { valores, cortada };
  }
}

// Los [posición, texto] de las celdas con algo, de la 1 en adelante (los huecos de una lista se saltean)
const conDato = (valores) => {
  const celdas = [];
  valores.forEach((valor, i) => {
    const texto = limpiar(valor);
    if (texto !== '') celdas.push([i + 1, texto]);
  });
  return celdas;
};

/**
 * Un CSV en UTF-8 (con o sin BOM) o Windows-1252, separado por coma, punto y coma o tabulación. La primera fila con algo es
 * la de los encabezados; las filas vacías no cuentan. Un archivo con bytes en cero no es texto: 'formato'.
 */
export const leerCsv = conMotivo(async (entrada) => {
  const bytes = comoBytes(entrada);
  if (bytes.length > TOPES_DE_LECTURA.descomprimido) throw new ArchivoNoLegible('tamano');
  if (bytes.includes(0)) throw new ArchivoNoLegible('formato');
  const texto = aTexto(bytes);
  let desde = 0;
  while (desde < texto.length && (texto[desde] === '\r' || texto[desde] === '\n')) desde++;
  const tabla = nuevaTabla();
  tabla.nuevaFuente(null);
  let encabezado = null;
  for (const { valores, cortada } of filasCsv(texto, separadorDe(texto, desde), desde)) {
    const celdas = conDato(valores);
    if (celdas.length > 0 && encabezado === null) {
      encabezado = nuevoEncabezado(celdas);
      tabla.registrar(encabezado.nombres);
    } else if (celdas.length > 0 && !tabla.agregar(celdas.map(([posicion, celda]) => [encabezado.nombre(posicion), celda]))) {
      break;
    }
    if (cortada) tabla.marcarCortadaPorColumnas();
  }
  return tabla.resultado();
});

// ---------------------------------------------------------------------------------------------------------------------
// Zips

const esZip = (bytes) => bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b
  && ((bytes[2] === 3 && bytes[3] === 4) || (bytes[2] === 5 && bytes[3] === 6) || (bytes[2] === 7 && bytes[3] === 8));

let jszip = null;
const cargarJszip = async () => {
  jszip ??= (await import('jszip')).default;
  return jszip;
};

const abrirZip = async (bytes) => {
  try {
    return await (await cargarJszip()).loadAsync(bytes);
  } catch (error) {
    throw new ArchivoNoLegible('roto', { cause: error });
  }
};

// Lo que una entrada dice que ocupa descomprimida (un campo interno de jszip 3: sin él, cuenta solo lo que sale)
const declarado = (entrada) => {
  const tamano = entrada._data?.uncompressedSize;
  return Number.isSafeInteger(tamano) && tamano > 0 ? tamano : 0;
};

/**
 * Las partes descomprimidas de una entrada de un zip (Uint8Array), de a una y contadas contra el tope de lo descomprimido
 * (`presupuesto.tope`), que comparten todas las entradas de un archivo (`presupuesto.usados`): 'tamano' antes de abrirla si
 * lo que declara no entra, y mientras se descomprime apenas lo pasa (lo de más se tira sin guardarlo).
 */
const nuevoPresupuesto = (tope) => ({ usados: 0, tope });

async function* partesDe(entrada, presupuesto) {
  if (presupuesto.usados + declarado(entrada) > presupuesto.tope) throw new ArchivoNoLegible('tamano');
  const flujo = entrada.internalStream('uint8array');
  const cola = [];
  let terminado = false;
  let falla = null;
  let avisar = null;
  const despertar = () => {
    const aviso = avisar;
    avisar = null;
    aviso?.();
  };
  // jszip descomprime de a 16 KB y puede mandar varias partes seguidas antes de frenar: cada una se cuenta al llegar
  flujo.on('data', (parte) => {
    if (falla) return;
    presupuesto.usados += parte.length;
    if (presupuesto.usados > presupuesto.tope) {
      falla = new ArchivoNoLegible('tamano');
      cola.length = 0;
    } else {
      cola.push(parte);
    }
    flujo.pause();
    despertar();
  });
  flujo.on('error', (error) => {
    falla ??= error;
    despertar();
  });
  flujo.on('end', () => {
    terminado = true;
    despertar();
  });
  try {
    for (;;) {
      if (falla) throw falla;
      if (cola.length > 0) {
        yield cola.shift();
        continue;
      }
      if (terminado) return;
      const espera = new Promise((resolver) => { avisar = resolver; });
      flujo.resume();
      await espera;
    }
  } finally {
    flujo.pause();
  }
}

// Una entrada de un zip como texto UTF-8, de a partes, sin cortar una letra entre dos partes
async function* textoDe(entrada, presupuesto) {
  const decodificador = new TextDecoder('utf-8');
  for await (const parte of partesDe(entrada, presupuesto)) {
    const texto = decodificador.decode(parte, { stream: true });
    if (texto !== '') yield texto;
  }
  const resto = decodificador.decode();
  if (resto !== '') yield resto;
}

const juntar = async (partes) => {
  const lista = [];
  for await (const parte of partes) lista.push(parte);
  return Buffer.concat(lista);
};

// ---------------------------------------------------------------------------------------------------------------------
// XLSX

const COLUMNA_HOJA = 'hoja';
const OPCIONES_DEL_LECTOR = Object.freeze({
  worksheets: 'emit', sharedStrings: 'cache', hyperlinks: 'ignore', styles: 'cache', entries: 'ignore'
});
const DIA = 24 * 60 * 60 * 1000;

let excel = null;
const cargarExceljs = async () => {
  excel ??= (await import('exceljs')).default;
  return excel;
};

// El mismo criterio de exceljs para saber si un formato de número es de fecha u hora (lib/utils/utils.js, isDateFmt)
const esFormatoDeFecha = (formato) => typeof formato === 'string'
  && /[ymdhMsb]+/.test(formato.replace(/\[[^\]]*]/g, '').replace(/"[^"]*"/g, ''));

// Un número de serie de Excel como fecha, con la misma cuenta que exceljs (utils.excelToDate)
const deSerie = (serie, fecha1904) => new Date(Math.round((serie - 25569 + (fecha1904 ? 1462 : 0)) * DIA));

const dos = (numero) => String(numero).padStart(2, '0');

// Una fecha de exceljs (en UTC) como 'AAAA-MM-DD'; una hora sola (el día 0 de Excel), como 'HH:MM' o 'HH:MM:SS'
const textoDeFecha = (fecha, fecha1904) => {
  const ms = fecha.getTime();
  if (!Number.isFinite(ms)) return '';
  const diaCero = fecha1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  if (ms >= diaCero && ms < diaCero + DIA) {
    const segundos = fecha.getUTCSeconds();
    return `${dos(fecha.getUTCHours())}:${dos(fecha.getUTCMinutes())}${segundos > 0 ? `:${dos(segundos)}` : ''}`;
  }
  const anio = fecha.getUTCFullYear();
  if (anio < 1 || anio > 9999) return '';
  return `${String(anio).padStart(4, '0')}-${dos(fecha.getUTCMonth() + 1)}-${dos(fecha.getUTCDate())}`;
};

// El valor de una celda de exceljs como texto: los números tal cual, las fechas como AAAA-MM-DD, de una fórmula su resultado
const textoDeCelda = (valor, formato, fecha1904) => {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'string') return valor;
  if (typeof valor === 'number') return Number.isFinite(valor) ? String(valor) : '';
  if (typeof valor === 'boolean') return String(valor);
  if (valor instanceof Date) return textoDeFecha(valor, fecha1904);
  if (!esObjeto(valor)) return '';
  if (Array.isArray(valor.richText)) return valor.richText.map((tramo) => (typeof tramo?.text === 'string' ? tramo.text : '')).join('');
  if ('formula' in valor || 'sharedFormula' in valor) {
    const { result } = valor;
    // exceljs pasa a fecha el valor de una celda con formato de fecha, pero no el resultado de una fórmula
    if (typeof result === 'number' && Number.isFinite(result) && esFormatoDeFecha(formato)) {
      return textoDeFecha(deSerie(result, fecha1904), fecha1904);
    }
    return esObjeto(result) ? '' : textoDeCelda(result, formato, fecha1904);
  }
  if ('error' in valor) return typeof valor.error === 'string' ? valor.error : '';
  if ('text' in valor) return esObjeto(valor.text) || typeof valor.text === 'string' ? textoDeCelda(valor.text, formato, fecha1904) : '';
  return '';
};

// Las hojas del libro en el orden de las pestañas, con la entrada del zip de cada una (las de gráficos no son tablas)
const hojasDe = (libro) => {
  const relaciones = Array.isArray(libro.workbookRels) ? libro.workbookRels : [];
  const hojas = Array.isArray(libro.model?.sheets) ? libro.model.sheets : [];
  return hojas.flatMap((hoja, i) => {
    const relacion = relaciones.find((r) => r?.Id === hoja?.rId);
    if (!relacion || !String(relacion.Type ?? '').endsWith('/worksheet')) return [];
    const destino = String(relacion.Target ?? '');
    const ruta = destino.startsWith('/') ? posix.normalize(destino.slice(1)) : posix.join('xl', destino);
    return [{ nombre: limpiar(hoja.name) || `Hoja ${i + 1}`, ruta, numero: /(\d+)\.xml$/.exec(ruta)?.[1] ?? String(i + 1) }];
  });
};

// Recorre un generador hasta el final (los textos compartidos, con 'cache', se guardan en el lector y no se emiten)
const agotar = async (iterable) => {
  const iterador = iterable[Symbol.asyncIterator]();
  while (!(await iterador.next()).done);
};

// Una hoja, de a una fila: la primera con algo es la de los encabezados. Como en el CSV, de cada fila se toman las primeras
// 30 posiciones; de las demás solo se mira si tienen algún dato, para marcar la tabla cortada. false si la tabla se llenó
const leerHoja = async (libro, hoja, partes, tabla, fecha1904) => {
  const [evento] = libro._parseWorksheet(partes, hoja.numero);
  if (!evento) return true;
  let encabezado = null;
  for await (const fila of evento.value) {
    const valores = [];
    let cortada = false;
    fila.eachCell((celda, posicion) => {
      const texto = textoDeCelda(celda.value, celda.numFmt, fecha1904);
      if (posicion <= TOPES_DE_LECTURA.columnas) valores[posicion - 1] = texto;
      else if (!cortada && limpiar(texto) !== '') cortada = true;
    });
    if (cortada) tabla.marcarCortadaPorColumnas();
    const celdas = conDato(valores);
    if (celdas.length > 0 && encabezado === null) {
      encabezado = nuevoEncabezado(celdas, [COLUMNA_HOJA]);
      tabla.registrar(encabezado.nombres);
    } else if (celdas.length > 0) {
      const pares = [[COLUMNA_HOJA, hoja.nombre], ...celdas.map(([posicion, celda]) => [encabezado.nombre(posicion), celda])];
      if (!tabla.agregar(pares)) return false;
    }
  }
  return true;
};

/**
 * Un XLSX: todas las hojas, en el orden de las pestañas, y cada fila con el nombre de su hoja en la primera columna, `hoja`.
 * Cada hoja que se abre es una fuente, también una vacía (sin columnas); las que quedan sin abrir con la tabla llena, no.
 * Las fechas, como AAAA-MM-DD; los números, como texto, tal cual. Algo que no es un zip (un XLS viejo): 'formato'.
 */
export const leerXlsx = conMotivo(async (entrada) => {
  const bytes = comoBytes(entrada);
  if (bytes.length > TOPES_DE_LECTURA.descomprimido) throw new ArchivoNoLegible('tamano');
  if (!esZip(bytes)) throw new ArchivoNoLegible('formato');
  const zip = await abrirZip(bytes);
  const relaciones = zip.file('xl/_rels/workbook.xml.rels');
  const libroXml = zip.file('xl/workbook.xml');
  if (!relaciones || !libroXml) throw new ArchivoNoLegible('roto');
  const ExcelJS = await cargarExceljs();
  const libro = new ExcelJS.stream.xlsx.WorkbookReader(null, { ...OPCIONES_DEL_LECTOR });
  const presupuesto = nuevoPresupuesto(TOPES_DE_LECTURA.descomprimido);
  const comoFlujo = (archivo) => Readable.from(textoDe(archivo, presupuesto));
  // Primero lo que las hojas necesitan: las relaciones, el libro, los estilos (las fechas) y los textos compartidos
  await libro._parseRels(comoFlujo(relaciones));
  await libro._parseWorkbook(comoFlujo(libroXml));
  const estilos = zip.file('xl/styles.xml');
  if (estilos) await libro._parseStyles(comoFlujo(estilos));
  const textos = zip.file('xl/sharedStrings.xml');
  if (textos) {
    await agotar(libro._parseSharedStrings(comoFlujo(textos)));
    // Cada texto compartido, limpio y cortado una sola vez: las celdas que lo usan comparten ese texto, en vez de una copia
    // cortada por celda (un texto largo repetido en miles de celdas no multiplica la memoria)
    if (Array.isArray(libro.sharedStrings)) libro.sharedStrings = libro.sharedStrings.map((valor) => limpiar(textoDeCelda(valor)));
  }
  const fecha1904 = Boolean(libro.properties?.model?.date1904);
  const tabla = nuevaTabla([COLUMNA_HOJA]);
  for (const hoja of hojasDe(libro)) {
    // Llena, con hojas sin leer: puede haber más filas (si esas hojas estuvieran vacías, `cortado_filas` sobra)
    if (tabla.llena()) {
      tabla.marcarCortadaPorFilas();
      break;
    }
    const archivo = zip.file(hoja.ruta);
    if (!archivo) continue;
    tabla.nuevaFuente(hoja.nombre);
    if (!(await leerHoja(libro, hoja, textoDe(archivo, presupuesto), tabla, fecha1904))) break;
  }
  return tabla.resultado();
});

// ---------------------------------------------------------------------------------------------------------------------
// GeoJSON

const COLUMNA_CAPA = 'capa';

const textoDePropiedad = (valor) => {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'string') return limpiar(valor);
  if (typeof valor === 'object') return limpiar(JSON.stringify(valor));
  return limpiar(String(valor));
};

// Si los bytes tienen más { y [ de las que se dejan armar a JSON.parse (cuenta lineal, y corta apenas pasa el tope)
const demasiadasLlaves = (bytes) => {
  let llaves = 0;
  for (let i = 0; i < bytes.length; i++) {
    if ((bytes[i] === 0x7b || bytes[i] === 0x5b) && ++llaves > LLAVES_DEL_GEOJSON) return true;
  }
  return false;
};

// Los [nombre, texto] de las properties de un elemento, de a uno: un elemento con 400.000 claves no arma 400.000 pares juntos.
// Con `capa` (en un zip), primero la columna fija con su nombre, y una property que se llama como ella pasa a `columna_N`
// (N, su posición), como `hoja` en un XLSX; una sin nombre, también
function* paresDe(propiedades, capa) {
  if (capa !== null) yield [COLUMNA_CAPA, capa];
  if (!esObjeto(propiedades)) return;
  let posicion = 0;
  for (const clave in propiedades) {
    if (!Object.hasOwn(propiedades, clave)) continue;
    posicion++;
    const nombre = limpiar(clave);
    const reservado = nombre === '' || (capa !== null && nombre === COLUMNA_CAPA);
    yield [reservado ? `columna_${posicion}` : nombre, textoDePropiedad(propiedades[clave])];
  }
}

// Las properties de cada elemento de un GeoJSON (FeatureCollection o un Feature solo), sin la geometría; en un zip, con el
// nombre de su capa. false si la tabla se llenó
const agregarGeojson = (tabla, bytes, capa = null) => {
  if (demasiadasLlaves(bytes)) throw new ArchivoNoLegible('tamano');
  let datos;
  try {
    datos = JSON.parse(aTexto(bytes));
  } catch (error) {
    throw new ArchivoNoLegible('roto', { cause: error });
  }
  let elementos = null;
  if (esObjeto(datos) && datos.type === 'FeatureCollection' && Array.isArray(datos.features)) elementos = datos.features;
  else if (esObjeto(datos) && datos.type === 'Feature') elementos = [datos];
  if (elementos === null) throw new ArchivoNoLegible('formato');
  for (const elemento of elementos) {
    if (!tabla.agregar(paresDe(esObjeto(elemento) ? elemento.properties : null, capa), { siempre: true })) return false;
  }
  return true;
};

// Un .geojson de un zip, sin carpetas ni lo que agrega macOS (__MACOSX/, ._nombre)
const esCapa = (entrada) => !entrada.dir && /\.geojson$/i.test(entrada.name)
  && !entrada.name.split('/').includes('__MACOSX') && !posix.basename(entrada.name).startsWith('._');

/**
 * Un GeoJSON: las properties de cada elemento, sin la geometría. Si es un zip, junta los .geojson de adentro, de a uno, y
 * cada fila lleva en la primera columna, `capa`, el nombre de su archivo sin carpetas (como `hoja` en un XLSX); cada uno que
 * se abre es una fuente. Un GeoJSON suelto no tiene esa columna. Un zip sin ningún .geojson (un shapefile): 'formato'. Un
 * JSON roto: 'roto'; un JSON que no es un GeoJSON: 'formato'.
 * Hasta 5 MB de GeoJSON (suelto o todos los del zip) y 500.000 { y [ en cada archivo: más, 'tamano'.
 */
export const leerGeojson = conMotivo(async (entrada) => {
  const bytes = comoBytes(entrada);
  const enZip = esZip(bytes);
  if (bytes.length > (enZip ? TOPES_DE_LECTURA.descomprimido : TOPES_DE_LECTURA.geojson)) throw new ArchivoNoLegible('tamano');
  if (!enZip) {
    const tabla = nuevaTabla();
    tabla.nuevaFuente(null);
    agregarGeojson(tabla, bytes);
    return tabla.resultado();
  }
  const capas = Object.values((await abrirZip(bytes)).files).filter(esCapa);
  if (capas.length === 0) throw new ArchivoNoLegible('formato');
  const tabla = nuevaTabla([COLUMNA_CAPA]);
  const presupuesto = nuevoPresupuesto(TOPES_DE_LECTURA.geojson);
  for (const capa of capas) {
    // Llena, con .geojson sin leer: puede haber más filas (si esos archivos estuvieran vacíos, `cortado_filas` sobra)
    if (tabla.llena()) {
      tabla.marcarCortadaPorFilas();
      break;
    }
    // Una sola copia del nombre, que comparten todas las filas de la capa
    const nombre = limpiar(posix.basename(capa.name));
    tabla.nuevaFuente(nombre);
    if (!agregarGeojson(tabla, await juntar(partesDe(capa, presupuesto)), nombre)) break;
  }
  return tabla.resultado();
});

// ---------------------------------------------------------------------------------------------------------------------

const LECTORES = Object.freeze({ CSV: leerCsv, XLSX: leerXlsx, GEOJSON: leerGeojson });

/**
 * Lee un archivo bajado según el formato de su recurso en el portal (CSV, XLSX o GEOJSON, sin importar mayúsculas ni
 * espacios): `{ columnas, filas, cortado, cortado_filas, cortado_columnas, fuentes }`, todo texto. `cortado_filas` es true si
 * se dejó de leer en la fila 20.000 (o quedaron hojas o capas sin abrir), `cortado_columnas` si quedaron columnas con datos
 * fuera de las 30, y `cortado`, si alguno de los dos. Otro formato: 'formato'.
 */
export const leerArchivo = async (recurso, buffer) => {
  const formato = String((esObjeto(recurso) ? recurso.formato : '') ?? '').trim().toUpperCase();
  if (!Object.hasOwn(LECTORES, formato)) throw new ArchivoNoLegible('formato');
  return LECTORES[formato](buffer);
};

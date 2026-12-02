/**
 * Datito en Datasets (specs 2026-11-30-datito-en-datasets, 2.3, 4 y 6, y 2026-12-01-datito-fichas-y-cuentas, 2, 3.1, 3.2, 3.5,
 * 4.3 y 5): el recorrido de una pregunta, el de una cuenta, el voto de «¿Te sirvió?» y las fichas de Configuración (listar,
 * abrir y guardar). Las reglas están en datitoReglas.js; las tablas, en
 * datitoDatos.js; el catálogo, en datitoCatalogo.js; los archivos, en datitoArchivos.js; las fichas, en datitoFichas.js; las
 * cuentas, en datitoCuentas.js; las llamadas, en datitoModelo.js. Todo eso llega en `deps`, así los tests lo cambian:
 * - `datos`: las funciones de datitoDatos.js (la configuración la lee de acá);
 * - `catalogo`: `{ cargar() → { catalogo, indice }, existe(id) → boolean }`;
 * - `archivos`: `{ bajar(url) → Buffer, leer(recurso, buffer) → tabla }`, con la tabla de leerArchivo (`{ columnas, filas,
 *   cortado, cortado_filas, cortado_columnas, fuentes }`);
 * - `modelo`: `{ elegir, redactar, plantear, proponer }` de crearModelo, o null sin la clave;
 * - `secreto`: JWT_SECRET (los hashes de la persona y de la conexión, y la marca);
 * - `hayClave`: si está ANTHROPIC_API_KEY.
 * Devuelven `{ status, cuerpo }`: el controlador solo los manda.
 *
 * El servidor manda: el dataset, el archivo, las filas, los parecidos y el cupo salen del RPAD, del catálogo y del archivo; del
 * modelo, solo la elección (validada) y la frase. En una cuenta, del modelo sale el plan (validado contra la ficha revisada) y
 * una frase con huecos: la cifra la calcula y la escribe siempre el código. Los datos personales se tapan antes del modelo y
 * antes de guardar. No se guardan la IP, el identificador del navegador (solo sus hashes, en los cupos), la memoria ni las
 * preguntas fuera de tema.
 */
import {
  disponible, cuentasDisponibles, taparDatosPersonales, ventanaDeHora, ventanaDeDia, vueltaA, hashDe, firmarRespuesta,
  verificarRespuesta, textoDe, candidatos as candidatosDe, buscar, esLegible, elegirArchivo, masNuevoPrimero, buscarFilas,
  validarEleccion, validarRedaccion, validarPropuesta, nombreDelArchivo, TOPES_DEL_PEDIDO, MENSAJE_DE_LA_BARRERA
} from './datitoReglas.js';
import { CLAVE_DEL_SITIO, TablaMuyGrande } from './datitoDatos.js';
import { ModeloNoDisponible } from './datitoModelo.js';
import { ArchivoNoLegible } from './datitoArchivos.js';
import {
  formaDe, formaQueEntra, mismaForma, motivoDelCambio, motivoDeLaCopia, armarBorrador, hermanoParaCopiar, esGemelo, columnaFijaDe,
  fichaParaPlantear, fichaParaProponer, aplicarPropuesta, limpiarOrigenes, validarFicha, adaptarFicha, faltasParaMarcarRevisada,
  vistaDeLaFicha, esForma, TOPE_DEL_MOTIVO, MENSAJES_DE_LA_FICHA
} from './datitoFichas.js';
import { validarPlan, calcularCuenta, armarCuenta } from './datitoCuentas.js';

export const MENSAJE_SIN_DATASET = 'No existe ese dataset.';
export const MENSAJE_DEL_VOTO = 'Esa respuesta ya no se puede votar.';
// Una lectura de un archivo del portal por vez, en toda la instancia de la base: el hosting tiene 1 GB para toda la cuenta
export const CANDADO_DE_LECTURA = 'rpad_datito_lectura';
export const ESPERA_DE_LECTURA = 5;
// Lo que cuida la memoria del proceso (Rulings 60 y 64): las preguntas en curso a la vez (más, el 429 de la barrera, sin contar
// cupo), las tablas que se recuerdan (cada una, a lo sumo TOPE_DE_LA_TABLA en JSON), cuánto se recuerda una tabla sin usarla y
// cuánto un archivo que no se pudo leer (en segundos, medidos con `ahora`)
export const PREGUNTAS_EN_CURSO = 6;
export const TABLAS_EN_MEMORIA = 2;
export const TABLA_OCIOSA_MS = 5 * 60 * 1000;
export const ESPERA_TRAS_UN_ARCHIVO_FALLIDO = 15 * 60;
// Los parecidos de un no_esta y los datasets del respaldo
const TOPES_DE_PARECIDOS = Object.freeze({ no_esta: 2, respaldo: 3 });
// Lo que va al modelo de la descripción de un dataset: alcanza para entenderlo sin gastar de más
const TOPE_DE_LA_DESCRIPCION = 1000;
// Lo que va al modelo de los archivos de cada candidato (Ruling 65): los 8 legibles más nuevos, con los nombres de archivo y de
// columna cortados en 120 caracteres. Sin eso, la primera llamada crece con lo que tenga el portal (hoy, hasta 16 archivos de 13
// columnas en un dataset)
const ARCHIVOS_POR_CANDIDATO = 8;
const TOPE_DE_UN_NOMBRE = 120;

// El estado de un dataset en texto, para el modelo. Atrasado y sin respuesta son «Vencido»: el lenguaje neutro (el atraso
// muchas veces no depende del área), como en el archivo del dato de la quincena
const TEXTO_DEL_ESTADO = Object.freeze({
  actualizado: 'Actualizado', proximo: 'Próximo a vencer', atrasado: 'Vencido', 'sin-respuesta': 'Vencido',
  'sin-fecha': 'Sin fecha', eventual: 'Eventual'
});

/** El cuerpo de «no disponible» (spec 2.4): 503 al preguntar, y el mismo texto en un 500 del controlador. */
export const CUERPO_NO_DISPONIBLE = Object.freeze({ success: false, codigo: 'no_disponible', error: textoDe('no_disponible') });
const noDisponible = () => ({ status: 503, cuerpo: { ...CUERPO_NO_DISPONIBLE } });

const cortar = (texto, tope) => Array.from(typeof texto === 'string' ? texto : '').slice(0, tope).join('');
const sumar = (uso, campo, cantidad = 1) => { uso[campo] = (uso[campo] ?? 0) + cantidad; };

// Los tokens de una llamada, sumados al uso del pedido. Solo enteros de 0 en adelante (datito_uso no acepta otra cosa)
const CAMPOS_DE_TOKENS = Object.freeze(['tokens_entrada', 'tokens_salida', 'tokens_cache_escritura', 'tokens_cache_lectura']);
const sumarTokens = (uso, tokens) => {
  for (const campo of CAMPOS_DE_TOKENS) {
    const valor = tokens?.[campo];
    if (Number.isSafeInteger(valor) && valor > 0) sumar(uso, campo, valor);
  }
};

// El uso del pedido, al final: si no se puede anotar, la respuesta sale igual
const anotarUso = async (datos, fecha, uso) => {
  try {
    await datos.sumarUso(fecha, uso);
  } catch (error) {
    console.error('Datito: no se pudo anotar el uso del día.', error?.code ?? '', error?.message ?? '');
  }
};

// Si un archivo tiene la ficha revisada, según los estados leídos para esta pregunta (`estadosDeLasFichas`; null con las
// cuentas no disponibles para quien mira: ninguno)
const conFichaRevisada = (recurso, estados) => estados?.get(recurso.id)?.estado === 'revisada';

// Un candidato para elegir (spec 2.3, paso 5; Ruling 34): solo lo que dice la spec, con los archivos legibles (los más nuevos
// primero, en el orden en que elige elegirArchivo: masNuevoPrimero). Sin el área que lo publica, como el buscador: el modelo
// la tomaba por el tema del dataset (docs/temas/datito.md, «El recorrido de una pregunta», paso 5). Redactar sí la recibe
// (paraRedactar). Con las cuentas disponibles para quien mira, el archivo con la ficha revisada lleva `cuentas: true` (spec
// 2026-12-01, 3.2, paso 1): el modelo lo prefiere para una cuenta
const paraElegir = (dataset, estados) => ({
  id: dataset.id,
  titulo: dataset.titulo,
  descripcion: cortar(dataset.descripcion, TOPE_DE_LA_DESCRIPCION),
  etiquetas: dataset.etiquetas,
  archivos: dataset.recursos.filter(esLegible).sort(masNuevoPrimero).slice(0, ARCHIVOS_POR_CANDIDATO).map((recurso) => ({
    id: recurso.id,
    nombre: cortar(recurso.nombre, TOPE_DE_UN_NOMBRE),
    formato: recurso.formato,
    cargado: recurso.cargado,
    ...(recurso.columnas.length > 0 ? { columnas: recurso.columnas.map((columna) => cortar(columna, TOPE_DE_UN_NOMBRE)) } : {}),
    ...(conFichaRevisada(recurso, estados) ? { cuentas: true } : {})
  }))
});

// El dataset para redactar (spec 2.3, paso 7): título, descripción (Ruling 37), área, fechas y estado en texto
const paraRedactar = (dataset) => ({
  titulo: dataset.titulo,
  descripcion: cortar(dataset.descripcion, TOPE_DE_LA_DESCRIPCION),
  area: dataset.area,
  cargado_en_el_portal: dataset.ultima_actualizacion,
  datos_al: dataset.datos_al,
  proxima_actualizacion: dataset.proxima_actualizacion,
  estado: TEXTO_DEL_ESTADO[dataset.estado] ?? 'Sin dato'
});

// Lo que sale en la respuesta (Ruling 4): del RPAD y del catálogo, nunca del modelo
const urlDeLaFicha = (id) => `dataset.html?id=${id}`;
const datasetDeLaRespuesta = (dataset) => ({
  id: dataset.id,
  titulo: dataset.titulo,
  area: dataset.area,
  area_superior: dataset.area_superior,
  estado: dataset.estado,
  ultima_actualizacion: dataset.ultima_actualizacion,
  url_portal: dataset.url_portal,
  url_ficha: urlDeLaFicha(dataset.id)
});
const archivoDeLaRespuesta = (recurso) => ({ nombre: recurso.nombre, formato: recurso.formato, cargado: recurso.cargado, url: recurso.url });
const parecidoDe = (dataset) => ({
  id: dataset.id, titulo: dataset.titulo, area: dataset.area, url_portal: dataset.url_portal, url_ficha: urlDeLaFicha(dataset.id)
});

// Una llamada al modelo: la cuenta, con sus tokens. `{ salida }`, o `{ motivo }` si el modelo no dio una respuesta (una
// negativa o una salida que no sirve también se cobran: Ruling 34)
const llamar = async (llamada, uso) => {
  sumar(uso, 'llamadas');
  try {
    const { salida, uso: tokens } = await llamada();
    sumarTokens(uso, tokens);
    return { salida };
  } catch (error) {
    if (!(error instanceof ModeloNoDisponible)) throw error;
    sumar(uso, 'errores');
    if (error.uso !== null) sumarTokens(uso, error.uso);
    console.warn(`Datito: el modelo no dio una respuesta que se pueda usar (${error.motivo}).`);
    return { motivo: error.motivo };
  }
};

// La memoria del proceso (Ruling 60): una sola copia leída de cada archivo. Las tablas que se recuerdan (las últimas
// TABLAS_EN_MEMORIA usadas, cada una con el sello de su fila en la caché de la base: si la fila cambió, venció o se borró, la
// copia no sirve) y se sueltan tras TABLA_OCIOSA_MS sin uso; las lecturas en curso, una promesa por recurso, que esperan todas
// las preguntas sobre ese archivo sin pedir el candado; y los archivos que no se pudieron leer (Ruling 64), con el `ahora` de la
// falla. Nada de esto sale de este proceso: con Passenger, cada proceso tiene la suya
const tablas = new Map();
const lecturasEnCurso = new Map();
const fallidos = new Map();
// Las tablas leídas que quedaron en la caché de la base: las únicas que una cuenta puede volver a pedir después de plantear
// sin bajar el archivo otra vez (Ruling 30). Es un conjunto débil: no retiene ninguna
const tablasGuardadas = new WeakSet();

const soltarTabla = (recursoId) => {
  const recordada = tablas.get(recursoId);
  if (recordada === undefined) return;
  clearTimeout(recordada.reloj);
  tablas.delete(recursoId);
};

// La pone (o la vuelve a poner) como la más nueva, con su reloj de nuevo en cero; la más vieja de más se suelta
const recordarTabla = (recursoId, tabla, sello) => {
  soltarTabla(recursoId);
  const reloj = setTimeout(() => soltarTabla(recursoId), TABLA_OCIOSA_MS);
  reloj.unref?.();
  tablas.set(recursoId, { tabla, sello, reloj });
  while (tablas.size > TABLAS_EN_MEMORIA) soltarTabla(tablas.keys().next().value);
};

// Los segundos de un 'AAAA-MM-DD HH:MM:SS', como cuenta de calendario (no mira el reloj ni la zona de la máquina)
const segundosDe = (ahora) => Date.parse(`${ahora.replace(' ', 'T')}Z`) / 1000;
const pasaronDesde = (antes, ahora) => segundosDe(ahora) - segundosDe(antes);

// Un archivo que no se pudo leer hace menos de 15 minutos: no se vuelve a bajar (Ruling 64). Un `ahora` anterior a la falla
// (un reloj que volvió atrás) no cuenta
const fallaReciente = (recursoId, ahora) => {
  const falla = fallidos.get(recursoId);
  if (falla === undefined) return false;
  const pasaron = pasaronDesde(falla, ahora);
  if (pasaron >= 0 && pasaron < ESPERA_TRAS_UN_ARCHIVO_FALLIDO) return true;
  fallidos.delete(recursoId);
  return false;
};

// Los motivos del archivo mismo, que se recuerdan; 'host' es de la URL y la lectura ocupada, de ese momento
const MOTIVOS_QUE_SE_RECUERDAN = new Set(['tamano', 'tiempo', 'formato', 'roto']);
const recordarFalla = (recursoId, ahora) => {
  for (const [id, falla] of fallidos) if (!(pasaronDesde(falla, ahora) < ESPERA_TRAS_UN_ARCHIVO_FALLIDO)) fallidos.delete(id);
  fallidos.set(recursoId, ahora);
};

/** Para los tests: olvida las tablas y los archivos fallidos de este proceso (no corta las lecturas en curso). */
export const olvidarLecturas = () => {
  for (const recursoId of [...tablas.keys()]) soltarTabla(recursoId);
  fallidos.clear();
};

// Si en este proceso ya hay un pedido esperando el candado de la lectura (Ruling 43): uno solo espera, los demás responden
// «archivo no legible» enseguida, sin tomar una conexión del pool por 5 s (el pool es de 10 para todo el RPAD). Las preguntas
// sobre el mismo archivo no cuentan: esperan su lectura en curso (Ruling 60)
let hayQuienEspereLaLectura = false;

// Baja y lee el archivo con el candado tomado y lo guarda en la caché: `{ tabla, sello }`, con el sello de la fila guardada
// (null si no se pudo guardar: la caché es un ahorro, Ruling 31). Una tabla de más de TOPE_DE_LA_TABLA en JSON no se usa
const bajarYLeer = async (recurso, ahora, { datos, archivos }) => {
  const tabla = await archivos.leer(recurso, await archivos.bajar(recurso.url));
  try {
    return { tabla, sello: (await datos.guardarArchivo(recurso.id, recurso.url, tabla, ahora)) ? ahora : null };
  } catch (error) {
    if (error instanceof TablaMuyGrande) throw new ArchivoNoLegible('tamano', { cause: error });
    console.error('Datito: no se pudo guardar el archivo en la caché.', error?.code ?? '', error?.message ?? '');
    return { tabla, sello: null };
  }
};

// La tabla guardada de un recurso, si la caché de la base la tiene: la copia de la memoria, si es de esa misma fila; si no, la
// de la base. `{ tabla, sello }` o null
const deLaCache = async (recurso, ahora, datos) => {
  const sello = await datos.selloDelArchivo(recurso.id, ahora);
  if (sello === null) return null;
  const recordada = tablas.get(recurso.id);
  if (recordada?.sello === sello) return { tabla: recordada.tabla, sello };
  const tabla = await datos.leerArchivoGuardado(recurso.id, ahora);
  return tabla === null ? null : { tabla, sello };
};

// La lectura de un archivo (una por recurso a la vez): la de la memoria o la caché o, si no está, la bajada y leída (de a una
// lectura por vez en toda la base, esperando el candado hasta 5 s). null si no se pudo: pasa un tope, vence el tiempo, está
// roto, la lectura sigue ocupada (o ya hay otro pedido de este proceso esperándola) o falló algo más. Nunca rechaza. No se
// prueba con un archivo más viejo. Una tabla que quedó en la caché de la base queda también en la memoria
const leerTabla = async (recurso, ahora, deps) => {
  const { datos } = deps;
  let esperoYo = false;
  const dejarDeEsperar = () => {
    if (esperoYo) {
      esperoYo = false;
      hayQuienEspereLaLectura = false;
    }
  };
  try {
    let leida = await deLaCache(recurso, ahora, datos);
    if (leida === null) {
      if (hayQuienEspereLaLectura) {
        console.warn('Datito: otra pregunta ya espera la lectura de archivos.');
        return null;
      }
      hayQuienEspereLaLectura = true;
      esperoYo = true;
      const lectura = await datos.conCandado(CANDADO_DE_LECTURA, ESPERA_DE_LECTURA, async () => {
        // Con el candado tomado ya no espera: otro pedido puede ponerse a esperar
        dejarDeEsperar();
        // Quien tenía el candado pudo haber leído este mismo archivo
        return (await deLaCache(recurso, ahora, datos)) ?? bajarYLeer(recurso, ahora, deps);
      });
      if (lectura.ocupado) {
        console.warn('Datito: la lectura de archivos siguió ocupada.');
        return null;
      }
      leida = lectura.resultado;
    }
    if (leida.sello === null) soltarTabla(recurso.id);
    else {
      recordarTabla(recurso.id, leida.tabla, leida.sello);
      tablasGuardadas.add(leida.tabla);
    }
    return leida.tabla;
  } catch (error) {
    if (error instanceof ArchivoNoLegible) {
      console.warn(`Datito: no se pudo leer un archivo del portal (${error.motivo}).`);
      if (MOTIVOS_QUE_SE_RECUERDAN.has(error.motivo)) recordarFalla(recurso.id, ahora);
    } else {
      console.error('Datito: error al leer un archivo del portal.', error?.code ?? '', error?.message ?? '');
    }
    return null;
  } finally {
    dejarDeEsperar();
  }
};

// La tabla de un archivo para una pregunta: si falló hace poco, null sin bajarlo (Ruling 64); si ya hay una lectura en curso de
// ese recurso en este proceso, la misma (Ruling 60)
const tablaDe = (recurso, ahora, deps) => {
  if (fallaReciente(recurso.id, ahora)) {
    console.warn('Datito: ese archivo no se pudo leer hace poco.');
    return Promise.resolve(null);
  }
  let lectura = lecturasEnCurso.get(recurso.id);
  if (lectura === undefined) {
    lectura = leerTabla(recurso, ahora, deps).finally(() => lecturasEnCurso.delete(recurso.id));
    lecturasEnCurso.set(recurso.id, lectura);
  }
  return lectura;
};

// La tabla de un archivo que esta pregunta ya leyó, sin bajarlo nunca (Ruling 30): la de la memoria del proceso o la de la
// caché de la base; null si ya no está en ninguna de las dos (la caché venció o se vació) o si la base falla. Así una cuenta,
// que vuelve a pedir la tabla después de plantear, no suma una segunda bajada a los 60 s del panel. No espera una lectura en
// curso de ese archivo: puede ser una bajada
const tablaYaLeida = async (recurso, ahora, { datos }) => {
  try {
    const leida = await deLaCache(recurso, ahora, datos);
    if (leida === null) {
      console.warn('Datito: el archivo de una cuenta ya no está en la caché.');
      return null;
    }
    recordarTabla(recurso.id, leida.tabla, leida.sello);
    tablasGuardadas.add(leida.tabla);
    return leida.tabla;
  } catch (error) {
    console.error('Datito: error al volver a leer un archivo de la caché.', error?.code ?? '', error?.message ?? '');
    return null;
  }
};

// Lo que una pregunta usa de un archivo: sus columnas y las filas que contienen los textos de `buscar`, o null si no se pudo
// leer. Nunca la tabla entera: así no queda tomada mientras se redacta (Ruling 60)
const buscarEnElArchivo = async (recurso, textos, ahora, deps) => {
  const tabla = await tablaDe(recurso, ahora, deps);
  if (tabla === null) return null;
  return { columnas: tabla.columnas, encontradas: buscarFilas(tabla, textos) };
};

// Lo que falló, sin romper la respuesta (Ruling 44): la respuesta ya se pagó, y no guardarla es menos grave que un 500
const guardarFallida = async (datos, fallida, ahora) => {
  try {
    await datos.guardarFallida(fallida, ahora);
  } catch (error) {
    console.error('Datito: no se pudo guardar lo que falló.', error?.code ?? '', error?.message ?? '');
  }
};

// ---------------------------------------------------------------------------------------------------------------------
// Las fichas en el recorrido de una cuenta (spec 2026-12-01-datito-fichas-y-cuentas, 2.3, 2.4 y 3.2, paso 4)

// El largo de `recurso_id` en datito_fichas y en datito_fallidas
const LARGO_DEL_RECURSO = 64;

const SIN_FICHA = Object.freeze({ sinFicha: true });
const GRANDE = Object.freeze({ grande: true });

// El id de un archivo para guardarlo (la pedida de una cuenta): uno más largo que la columna no se guarda, y la pregunta sí
const idParaGuardar = (recurso) => (recurso !== null && recurso.id.length <= LARGO_DEL_RECURSO ? recurso.id : null);

// Los estados de las fichas, una lectura por pregunta (para la marca `cuentas: true` al elegir y para el gemelo). Si no se
// pueden leer, la pregunta sigue sin las marcas: son una ayuda para elegir, y si una cuenta suma lo decide `leerFicha`
const estadosDeLasFichas = async (datos) => {
  try {
    return await datos.estadosDeLasFichas();
  } catch (error) {
    console.error('Datito: no se pudieron leer los estados de las fichas.', error?.code ?? '', error?.message ?? '');
    return new Map();
  }
};

// La forma guardada de una ficha, para comparar al pasarla a «Para revisar» (Ruling 34, 2): una que no es una forma (sin `hojas`,
// rota) es null, como una que no se pudo leer: nunca un TypeError
const formaGuardada = (fila) => (esForma(fila.forma) ? fila.forma : null);

// Las escrituras de fichas del recorrido público (crear, pasar a «Para revisar») no convierten en 500 una respuesta ya pagada,
// como guardarFallida: si fallan, la respuesta es la misma («sin ficha») y la próxima pregunta lo vuelve a intentar. `forma` es
// la de la ficha que se leyó (`fila.forma`): si mientras tanto alguien la guardó con otra, no se toca (Ruling 31, 6)
const pasarARevisar = async (datos, { recursoId, motivo, forma }, ahora) => {
  try {
    await datos.marcarParaRevisar(recursoId, cortar(motivo, TOPE_DEL_MOTIVO), ahora, forma);
  } catch (error) {
    console.error('Datito: no se pudo pasar una ficha a «Para revisar».', error?.code ?? '', error?.message ?? '');
  }
};

// La copia de la ficha de un hermano para un CSV (Ruling 11): cada Número que quedó sin el formato de sus números (el hermano
// es un XLSX, que no lo lleva) toma el del borrador de este archivo, que lo deduce de sus celdas. Otra ficha: no cambia la leída
const conLosFormatosDelBorrador = (ficha, borrador) => {
  const formatos = new Map();
  for (const tabla of borrador.tablas) {
    for (const { nombre, tipo, formato } of tabla.columnas) {
      if (tipo === 'numero' && formato !== null && !formatos.has(nombre)) formatos.set(nombre, formato);
    }
  }
  const copia = structuredClone(ficha);
  for (const tabla of Array.isArray(copia.tablas) ? copia.tablas : []) {
    for (const columna of Array.isArray(tabla?.columnas) ? tabla.columnas : []) {
      if (columna?.tipo === 'numero' && (columna.formato ?? null) === null) columna.formato = formatos.get(columna.nombre) ?? null;
    }
  }
  return copia;
};

// La ficha de un archivo que no tenía (spec 2.2 y 2.4), con la tabla recién leída, como la recibe `crearFicha`: si un archivo
// del mismo dataset, de los que hoy están en el catálogo, tiene la ficha revisada y la misma forma, su copia, «Para revisar» (un
// clic de administración y suma); si no, el borrador del código, «Sin revisar». Sin llamar al modelo: los nombres los propone
// Haiku al abrirla en Configuración. Quien llama ya miró que la forma entre en una ficha (Ruling 6), que tenga alguna hoja con
// columnas y que el id entre en la columna. Una lectura de la base que falla, tira
const fichaNuevaDe = async ({ recurso, dataset, tabla, forma }, datos) => {
  const delCatalogo = new Map(dataset.recursos.filter(esLegible).map((otro) => [otro.id, otro]));
  const fichas = (await datos.fichasDelDataset(dataset.id))
    .filter((ficha) => delCatalogo.has(ficha.recurso_id))
    .map((ficha) => {
      const { nombre, formato, cargado } = delCatalogo.get(ficha.recurso_id);
      return { ...ficha, nombre, formato, cargado };
    });
  const nueva = { recursoId: recurso.id, datasetId: dataset.id, forma };
  const hermano = hermanoParaCopiar({ recurso, forma, fichas });
  if (hermano === null) return { ...nueva, ficha: armarBorrador({ tabla, forma }) };
  const esCsv = recurso.formato.trim().toUpperCase() === 'CSV';
  return {
    ...nueva,
    ficha: esCsv ? conLosFormatosDelBorrador(hermano.ficha, armarBorrador({ tabla, forma })) : hermano.ficha,
    estado: 'para_revisar',
    motivo: motivoDeLaCopia(delCatalogo.get(hermano.recurso_id)),
    copiadaDe: hermano.recurso_id
  };
};

// La ficha de un archivo que no tenía, en el recorrido de una cuenta (`fichaNuevaDe`). No se crea para un archivo cuya forma
// no entra en una ficha (Ruling 6), sin ninguna hoja con columnas o con un id más largo que la columna. Nunca tira
const crearLaFicha = async ({ recurso, dataset, tabla, forma }, ahora, datos) => {
  if (!formaQueEntra(forma) || forma.hojas.length === 0 || recurso.id.length > LARGO_DEL_RECURSO) return;
  try {
    await datos.crearFicha(await fichaNuevaDe({ recurso, dataset, tabla, forma }, datos), ahora);
  } catch (error) {
    console.error('Datito: no se pudo crear la ficha de un archivo.', error?.code ?? '', error?.message ?? '');
  }
};

// El archivo con el que se hace una cuenta, decidido antes de leer (Ruling 24): el que eligió el modelo o, si no tiene la
// ficha revisada, su gemelo revisado (el mismo nombre en otro formato: el CSV y el XLSX de un listado; con varios, el más
// nuevo). Nunca los dos: dos lecturas en un pedido no entran en los 60 s del panel. Un gemelo cargado en el portal antes que
// el elegido no se usa (Ruling 43): un XLSX que no se actualizó junto con su CSV daría la cifra del mes anterior; sigue el
// elegido, que sin ficha revisada no suma. El mismo día vale (el portal sube los dos juntos)
const cargaDe = (recurso) => (typeof recurso.cargado === 'string' ? recurso.cargado : '');
const archivoDeLaCuenta = (recurso, dataset, estados) => {
  if (conFichaRevisada(recurso, estados)) return recurso;
  const gemelos = dataset.recursos
    .filter((otro) => esLegible(otro) && esGemelo(recurso, otro) && conFichaRevisada(otro, estados)
      && cargaDe(otro) >= cargaDe(recurso))
    .sort(masNuevoPrimero);
  return gemelos[0] ?? recurso;
};

/**
 * La tabla de un archivo con su ficha revisada (spec 2026-12-01, 3.2, pasos 3 a 5). Lee una sola tabla y, de la base, una sola
 * ficha: la de ese archivo (el gemelo lo elige antes quien llama, con `archivoDeLaCuenta`).
 * - `{ tabla, recurso, ficha }`: la tabla leída (la de `tablaDe`: la comparten las preguntas en curso, no se cambia ni se
 *   guarda), el archivo y la fila de `leerFicha`, revisada y con la forma del archivo de hoy;
 * - `{ sinFicha: true }`: ese archivo no suma. Sin ficha, se crea el borrador o la copia de un hermano (`crearLaFicha`); con
 *   una cuya forma ya no es la del archivo (spec 2.4), pasa a «Para revisar» con el motivo (una que ya lo estaba conserva el
 *   suyo); sin revisar o para revisar, queda como está;
 * - `{ grande: true }`: el archivo se cortó por filas (más de 20.000) y no se puede sumar entero. Se mira antes que la ficha:
 *   no se le crea una (nunca sumaría) ni se toca la que tenga;
 * - null: el archivo no se pudo leer (como en una pregunta con filas).
 * Las escrituras que fallan van a la consola y no cambian la respuesta; una lectura de la ficha que falla, tira.
 */
const tablaConFicha = async (recurso, dataset, ahora, deps) => {
  const { datos } = deps;
  const tabla = await tablaDe(recurso, ahora, deps);
  if (tabla === null) return null;
  if (tabla.cortado_filas) return GRANDE;
  const forma = formaDe(tabla);
  const fila = await datos.leerFicha(recurso.id);
  if (fila === null) {
    await crearLaFicha({ recurso, dataset, tabla, forma }, ahora, datos);
    return SIN_FICHA;
  }
  if (!mismaForma(fila.forma, forma)) {
    if (fila.estado !== 'para_revisar') {
      const motivo = motivoDelCambio(fila.forma, forma);
      await pasarARevisar(datos, { recursoId: recurso.id, motivo, forma: formaGuardada(fila) }, ahora);
    }
    return SIN_FICHA;
  }
  const sirve = fila.estado === 'revisada' && fila.ficha !== null && Array.isArray(fila.ficha.tablas);
  return sirve ? { tabla, recurso, ficha: fila } : SIN_FICHA;
};

// Lo que una cuenta se lleva de la tabla antes de plantear (Ruling 29): la fila de la ficha revisada, la ficha recortada para
// el modelo y la columna fija, nunca la tabla, que así no queda tomada mientras se espera al modelo (como una pregunta con
// filas se queda solo con las que encontró: Ruling 60). O lo que devolvió `tablaConFicha` cuando el archivo no suma. Una
// tabla que no quedó en la caché (no entró, o no se pudo guardar) no se va a poder volver a pedir sin bajar el archivo
// (Ruling 30): es null, como un archivo que no se pudo leer, antes de pagar la llamada
const antesDePlantear = async (recurso, dataset, ahora, deps) => {
  const leida = await tablaConFicha(recurso, dataset, ahora, deps);
  if (leida === null || leida.sinFicha === true || leida.grande === true) return leida;
  const { tabla, ficha: fila } = leida;
  if (!tablasGuardadas.has(tabla)) {
    console.warn('Datito: el archivo de una cuenta no quedó en la caché.');
    return null;
  }
  return { fila, paraPlantear: fichaParaPlantear({ tabla, ficha: fila.ficha }), columnaFija: columnaFijaDe(tabla) };
};

// La cuenta de un plan ya validado, con la tabla vuelta a pedir (Ruling 29) sin bajar el archivo (`tablaYaLeida`, Ruling 30):
// casi siempre la misma, de la memoria del proceso o de la caché. Entre las dos lecturas pudo cambiar (venció la caché y otra
// pregunta leyó un archivo que el portal reemplazó): por eso se vuelve a mirar que esté, que no esté cortada por filas y que
// su forma siga siendo la de la ficha. La cuenta se hace sin un await después de recibir la tabla, que no sale de acá:
// `{ resultado }` (el de calcularCuenta), `{ grande: true }`, `{ cambio }` (el motivo, si la forma ya no es la de la ficha) o
// null si ya no está
const calcularConLaTabla = async ({ recurso, fila, plan }, ahora, deps) => {
  const tabla = await tablaYaLeida(recurso, ahora, deps);
  if (tabla === null) return null;
  if (tabla.cortado_filas) return GRANDE;
  const forma = formaDe(tabla);
  if (!mismaForma(fila.forma, forma)) return { cambio: motivoDelCambio(fila.forma, forma) };
  // El formato de los números es el del archivo leído, no el del que eligió el modelo (Ruling 10)
  return { resultado: calcularCuenta({ tabla, ficha: fila.ficha, plan, formatoDelArchivo: recurso.formato }) };
};

/**
 * El recorrido de una cuenta (spec 2026-12-01, 3.2, pasos 2 a 8), con el dataset y el archivo que eligió el modelo (`recurso`,
 * o null si el dataset no tiene un archivo legible). `estados` son los estados de las fichas, o null con las cuentas no
 * disponibles para quien mira; `memoria`, la que va al modelo; `salidas`, las respuestas que arma `recorrer`.
 * - Sin las cuentas: el archivo se lee solo para mostrarlo y va el texto «Todavía no hago cuentas…». No se lee ninguna ficha.
 * - Con ellas: se lee un solo archivo, el elegido o su gemelo revisado (`archivoDeLaCuenta`), que es el que se muestra (también
 *   si no se pudo leer). Cortado por filas, su texto fijo; sin ficha revisada, el suyo, con el archivo que eligió el modelo, y
 *   `cuentas_sin_ficha` + 1; si no, la llamada 2 es plantear: el plan se valida contra la ficha y la pregunta (uno inválido da
 *   el respaldo y un error más, como una elección inválida), la cuenta la calcula el código (`calcularConLaTabla`) y la
 *   respuesta la arma `armarCuenta`, con la ficha que vio plantear (para la frase que nombra un filtro que no está). Si el
 *   control automático de los números manda la ficha a revisar (Ruling 14 y 41), o la forma del archivo cambió mientras se
 *   planteaba, se marca y se responde como sin ficha.
 * - Lo que se cuenta y lo que se guarda (Ruling 28): `cuentas` + 1 cuando hubo ficha revisada y cálculo (un número, los grupos,
 *   «ninguna fila» o «falta el filtro»). La pregunta se guarda en `datito_fallidas` como `cuenta` siempre, salvo que la cuenta
 *   salga (un número o los grupos), también si algo tira: con el archivo que eligió el modelo o, cuando se usó una ficha
 *   revisada y la cuenta no salió, o el archivo es muy grande, con el archivo leído (el gemelo, si se usó).
 * La tabla no queda tomada mientras se plantea (Ruling 29) y después no se vuelve a bajar el archivo (Ruling 30): si ya no
 * está en la memoria ni en la caché, «archivo no legible». El resultado crudo de `calcularCuenta` (puede traer los nombres de
 * miles de grupos) no sale de acá: ni a la respuesta ni a la base.
 */
const recorrerCuenta = async ({ pregunta, memoria, dataset, recurso, estados, hoy, ahora, uso, salidas }, deps) => {
  const { datos, modelo } = deps;
  const { responder, respaldo, sinSalida, sinArchivo, noLegible } = salidas;
  const fijo = (clave, archivo) => responder({ tipo: 'cuenta', texto: textoDe(clave), archivo });
  let salio = false;
  let pedida = recurso;
  // Sin ficha revisada: la pedida es del archivo que eligió el modelo, que es el que se muestra (Ruling 28)
  const sinFicha = () => {
    pedida = recurso;
    sumar(uso, 'cuentas_sin_ficha');
    return fijo('sin_ficha', recurso);
  };
  try {
    if (recurso === null) return await sinArchivo();
    if (estados === null) {
      // El archivo se lee solo para mostrarlo, con el texto «Todavía no hago cuentas…»
      const sePudoLeer = (await tablaDe(recurso, ahora, deps)) !== null;
      return await (sePudoLeer ? fijo('cuenta', recurso) : noLegible(recurso));
    }

    const leido = archivoDeLaCuenta(recurso, dataset, estados);
    const grande = () => {
      pedida = leido;
      return fijo('archivo_grande', leido);
    };
    const antes = await antesDePlantear(leido, dataset, ahora, deps);
    if (antes === null) return await noLegible(leido);
    if (antes.sinFicha === true) return await sinFicha();
    if (antes.grande === true) return await grande();
    const { fila, paraPlantear, columnaFija } = antes;
    const { ficha } = fila;
    pedida = leido;

    // Llamada 2: plantear, en lugar de redactar, con la ficha recortada y los valores de las categorías sacados de la tabla
    const planteada = await llamar(() => modelo.plantear({
      pregunta, hoy, memoria, dataset: paraRedactar(dataset), archivo: { nombre: leido.nombre, cargado: leido.cargado },
      ficha: paraPlantear
    }), uso);
    if (planteada.motivo !== undefined) return await sinSalida(planteada.motivo, dataset.id);
    const validado = validarPlan(planteada.salida, ficha, { columnaFija, pregunta });
    if (!validado.ok) {
      sumar(uso, 'errores');
      return await respaldo(dataset.id);
    }
    const { plan } = validado;

    const calculada = await calcularConLaTabla({ recurso: leido, fila, plan }, ahora, deps);
    if (calculada === null) return await noLegible(leido);
    if (calculada.grande === true) return await grande();
    // La forma cambió mientras se planteaba, o el control automático de los números (Ruling 14): la ficha va a revisar
    const motivo = calculada.cambio ?? (calculada.resultado.tipo === 'para_revisar' ? calculada.resultado.motivo : null);
    if (motivo !== null) {
      await pasarARevisar(datos, { recursoId: leido.id, motivo, forma: formaGuardada(fila) }, ahora);
      return await sinFicha();
    }
    const { resultado } = calculada;
    sumar(uso, 'cuentas');
    const { texto, redactadoPorIa, cuenta } = armarCuenta({
      resultado, plan, ficha, recurso: leido, revisadaAt: fila.revisada_at, pregunta, paraPlantear
    });
    const respuesta = await responder({ tipo: 'cuenta', texto, redactadoPorIa, cuenta, archivo: leido });
    salio = resultado.tipo === 'numero' || resultado.tipo === 'grupos';
    return respuesta;
  } finally {
    if (!salio) {
      await guardarFallida(datos, { pregunta, motivo: 'cuenta', datasetId: dataset.id, recursoId: idParaGuardar(pedida) }, ahora);
    }
  }
};

// Los textos que acompañan a la respuesta (Ruling 40): null si no van
const SIN_TEXTOS = Object.freeze({ publicar: null, parecidos: null, soltar: null });

// El aviso del cupo de la persona: «Te quedan N preguntas en esta hora.» cuando quedan 1 o 2 (desde la 8.ª de 10, con cualquier
// límite: Ruling 41); con la última ya usada, el mismo texto del 429, con la hora de vuelta (Ruling 46); con más, null
const AVISO_DESDE = 2;
const avisoDelCupo = ({ quedan, limite, vuelve_a: hora }) => {
  if (quedan === 0) return textoDe('cupo_persona', { limite, hora });
  return quedan <= AVISO_DESDE ? textoDe('quedan', { n: quedan }) : null;
};

const cupoLleno = (tipo, limites, ahora) => {
  const vuelveA = tipo === 'sitio' ? null : vueltaA(ahora);
  let error = textoDe('cupo_sitio');
  if (tipo === 'persona') error = textoDe('cupo_persona', { limite: limites.persona_hora, hora: vuelveA });
  if (tipo === 'conexion') error = textoDe('cupo_conexion', { hora: vuelveA });
  return { status: 429, cuerpo: { success: false, codigo: `cupo_${tipo}`, vuelve_a: vuelveA, error } };
};

// Los pasos 3 a 9 de la spec 2.3, con la pregunta ya aceptada y contada. `conCuentas`: si las cuentas están disponibles para
// quien mira (spec 2026-12-01, 3.1)
const recorrer = async ({ pedido, ahora, cupo, uso, conCuentas }, deps) => {
  const { datos, modelo, secreto } = deps;
  const hoy = ventanaDeDia(ahora);
  const pregunta = taparDatosPersonales(pedido.pregunta);
  const memoria = pedido.memoria.map((turno) => ({
    pregunta: taparDatosPersonales(turno.pregunta), respuesta: taparDatosPersonales(turno.respuesta), dataset_id: turno.dataset_id
  }));
  const { catalogo, indice } = await deps.catalogo.cargar();
  const porId = new Map(catalogo.map((dataset) => [dataset.id, dataset]));
  const ids = candidatosDe({ indice, catalogo, pregunta, memoria, datasetId: pedido.datasetId });
  // La memoria que va al modelo (Ruling 57): cada turno con el título de su dataset, del catálogo, si existe. Una respuesta de
  // texto fijo («Todavía no hago cuentas…») no dice de qué se habló: el título sí
  const memoriaDelModelo = memoria.map((turno) => {
    const delTurno = turno.dataset_id === null ? undefined : porId.get(turno.dataset_id);
    return delTurno === undefined ? turno : { ...turno, dataset_titulo: delTurno.titulo };
  });

  // Toda respuesta 200 tiene la misma forma (Ruling 4). La marca de «¿Te sirvió?» lleva el dataset mostrado (o el del alcance,
  // en un no_esta); fuera de tema no tiene: un «No» guardaría lo que no se guarda. Un dataset mostrado se cuenta. `cuenta` es
  // la de armarCuenta, y null en todo lo que no es una cuenta que salió o «ninguna fila» (spec 2026-12-01, 5)
  const responder = async ({
    tipo, texto, redactadoPorIa = false, dataset = null, archivo = null, filas = null, cuenta = null, parecidos = [],
    textos = SIN_TEXTOS, sigueCon = null, conMarca = true, datasetDeLaMarca = dataset?.id ?? null
  }) => {
    if (dataset !== null) {
      try {
        await datos.sumarMostrado(hoy, dataset.id);
      } catch (error) {
        console.error('Datito: no se pudo contar el dataset mostrado.', error?.code ?? '', error?.message ?? '');
      }
    }
    return {
      status: 200,
      cuerpo: {
        success: true,
        data: {
          tipo,
          texto,
          redactado_por_ia: redactadoPorIa,
          sigue_con: sigueCon,
          dataset: dataset === null ? null : datasetDeLaRespuesta(dataset),
          archivo: archivo === null ? null : archivoDeLaRespuesta(archivo),
          filas,
          cuenta,
          parecidos: parecidos.map(parecidoDe),
          textos: { ...textos },
          cupo,
          respuesta_id: conMarca ? firmarRespuesta({ ahora, datasetId: datasetDeLaMarca, pregunta: pedido.pregunta }, secreto) : null
        }
      }
    };
  };

  // El respaldo (spec 2.4): hasta 3 candidatos, con el dataset elegido primero si lo hay. Sin ninguno, no hay nada que mostrar
  const respaldo = (primero = null) => {
    const lista = [...new Set([...(primero === null ? [] : [primero]), ...ids])]
      .map((id) => porId.get(id)).filter(Boolean).slice(0, TOPES_DE_PARECIDOS.respaldo);
    if (lista.length === 0) return noDisponible();
    return responder({ tipo: 'respaldo', texto: textoDe('respaldo'), parecidos: lista });
  };
  // Lo que se responde cuando una llamada no dio una salida: una salida rota o cortada, el respaldo; lo demás, no disponible
  const sinSalida = (motivo, primero) => (motivo === 'formato' ? respaldo(primero) : noDisponible());

  // Llamada 1: elegir. Las fichas se miran solo con las cuentas disponibles para quien mira (spec 2026-12-01, 3.1)
  const estados = conCuentas ? await estadosDeLasFichas(datos) : null;
  const elegida = await llamar(() => modelo.elegir({
    pregunta, memoria: memoriaDelModelo, candidatos: ids.map((id) => paraElegir(porId.get(id), estados))
  }), uso);
  if (elegida.motivo !== undefined) return sinSalida(elegida.motivo, null);
  const validada = validarEleccion(elegida.salida, { candidatos: ids, catalogo });
  if (!validada.ok) {
    sumar(uso, 'errores');
    return respaldo();
  }
  const { eleccion } = validada;

  if (eleccion.tipo === 'fuera_de_tema') return responder({ tipo: 'fuera_de_tema', texto: textoDe('fuera_de_tema'), conMarca: false });
  if (eleccion.tipo === 'sin_contexto') return responder({ tipo: 'sin_contexto', texto: textoDe('sin_contexto') });
  if (eleccion.tipo === 'no_esta') {
    // Con alcance se buscó en un dataset: los parecidos son de todo el portal, sin ese, se guarda con él y se ofrece soltarlo;
    // sin alcance, se ofrece pedir que se publique (spec 2.4)
    const conAlcance = pedido.datasetId !== null;
    await guardarFallida(datos, { pregunta, motivo: 'no_esta', datasetId: pedido.datasetId }, ahora);
    const parecidos = buscar(indice, pregunta, TOPES_DE_PARECIDOS.no_esta + 1).map((r) => r.id)
      .filter((id) => id !== pedido.datasetId).slice(0, TOPES_DE_PARECIDOS.no_esta).map((id) => porId.get(id)).filter(Boolean);
    let tituloDeLosParecidos = null;
    if (parecidos.length > 0) tituloDeLosParecidos = textoDe(conAlcance ? 'parecidos_en_el_portal' : 'parecidos');
    return responder({
      tipo: 'no_esta', texto: textoDe(conAlcance ? 'no_esta_alcance' : 'no_esta'), parecidos, datasetDeLaMarca: pedido.datasetId,
      textos: {
        publicar: conAlcance ? null : textoDe('publicar'), parecidos: tituloDeLosParecidos, soltar: conAlcance ? textoDe('soltar') : null
      }
    });
  }

  // dataset, filas y cuenta: con un dataset de los candidatos
  const dataset = porId.get(eleccion.datasetId);
  const recurso = elegirArchivo(dataset.recursos, eleccion.recursoId);
  const sigueCon = eleccion.usaMemoria && memoria.some((turno) => turno.dataset_id === dataset.id) ? dataset.titulo : null;
  const delDataset = { dataset, sigueCon };

  // filas y cuenta leen el archivo (spec 2.3, paso 6). Si no se puede, pasan a dataset con su texto fijo, sin la llamada 2, y se
  // cuenta como archivo no leído (no es una falla: no va a lo que falló)
  const sinArchivo = () => {
    sumar(uso, 'archivos_no_leidos');
    return responder({ tipo: 'dataset', texto: textoDe('sin_archivo'), ...delDataset });
  };
  const noLegible = (archivo) => {
    sumar(uso, 'archivos_no_leidos');
    // Un recurso sin nombre en el portal se nombra por su formato («CSV»): Ruling 44
    const nombre = archivo.nombre !== '' ? archivo.nombre : archivo.formato;
    return responder({ tipo: 'dataset', texto: textoDe('archivo_no_legible', { nombre }), archivo, ...delDataset });
  };

  if (eleccion.tipo === 'cuenta') {
    return recorrerCuenta({
      pregunta, memoria: memoriaDelModelo, dataset, recurso, estados, hoy, ahora, uso,
      salidas: { responder: (respuesta) => responder({ ...respuesta, ...delDataset }), respaldo, sinSalida, sinArchivo, noLegible }
    }, deps);
  }

  // Llamada 2 (redactar), con el archivo leído o null
  const redactar = async ({ archivo, columnas, filas }) => {
    const redactada = await llamar(() => modelo.redactar({
      pregunta, memoria: memoriaDelModelo, dataset: paraRedactar(dataset), archivo, columnas, filas
    }), uso);
    if (redactada.motivo !== undefined) return { respuesta: sinSalida(redactada.motivo, dataset.id) };
    const redaccion = validarRedaccion(redactada.salida, filas.length);
    if (!redaccion.ok) {
      sumar(uso, 'errores');
      return { respuesta: respaldo(dataset.id) };
    }
    sumar(uso, 'redactadas');
    return { redaccion };
  };

  if (eleccion.tipo === 'dataset') {
    // Sin leer el archivo: la frase sale de lo que dice el dataset, y el archivo más nuevo se ofrece para bajar
    const { respuesta, redaccion } = await redactar({ archivo: null, columnas: [], filas: [] });
    if (respuesta !== undefined) return respuesta;
    return responder({ tipo: 'dataset', texto: redaccion.texto, redactadoPorIa: true, archivo: recurso, ...delDataset });
  }

  if (recurso === null) return sinArchivo();
  const delArchivo = await buscarEnElArchivo(recurso, eleccion.buscar, ahora, deps);
  if (delArchivo === null) return noLegible(recurso);

  const { columnas, encontradas } = delArchivo;
  if (encontradas.length === 0) await guardarFallida(datos, { pregunta, motivo: 'sin_filas', datasetId: dataset.id }, ahora);
  const { respuesta, redaccion } = await redactar({
    archivo: { nombre: recurso.nombre, cargado: recurso.cargado }, columnas, filas: encontradas
  });
  if (respuesta !== undefined) return respuesta;
  // Las filas que el modelo dijo que usó, copiadas del archivo por el servidor
  const usadas = redaccion.filas.map((indice) => encontradas[indice].fila);
  return responder({
    tipo: 'filas', texto: redaccion.texto, redactadoPorIa: true, archivo: recurso,
    filas: usadas.length > 0 ? { columnas, filas: usadas } : null, ...delDataset
  });
};

// Los pasos 2 a 9, con la pregunta ya disponible y dentro del tope de preguntas en curso
const contarYRecorrer = async ({ pedido, ip, ahora, config, conCuentas }, deps) => {
  const { datos, secreto } = deps;
  // Los hashes llevan un prefijo por tipo: el mismo secreto firma las sesiones (ver la marca en datitoReglas.js). `ip` llega
  // como la clave de la barrera (una IPv6, por su /56: Ruling 42). Con varios cupos llenos responde el primero de la lista: el
  // del sitio antes que los de la hora, porque hasta mañana no hay nada que esperar (Ruling 44)
  const hora = ventanaDeHora(ahora);
  const cupos = await datos.usarCupos([
    { tipo: 'sitio', clave: CLAVE_DEL_SITIO, ventana: ventanaDeDia(ahora), limite: config.limites.sitio_dia },
    { tipo: 'persona', clave: hashDe(`persona:${pedido.persona}`, secreto), ventana: hora, limite: config.limites.persona_hora },
    { tipo: 'conexion', clave: hashDe(`conexion:${String(ip ?? '')}`, secreto), ventana: hora, limite: config.limites.conexion_hora }
  ], ahora);
  if (!cupos.ok) return cupoLleno(cupos.tipo, config.limites, ahora);

  const cupo = {
    quedan: Math.max(0, config.limites.persona_hora - (cupos.usadas.persona ?? 0)),
    limite: config.limites.persona_hora,
    vuelve_a: vueltaA(ahora)
  };
  cupo.aviso = avisoDelCupo(cupo);
  const uso = { preguntas: 1 };
  try {
    return await recorrer({ pedido, ahora, cupo, uso, conCuentas }, deps);
  } catch (error) {
    sumar(uso, 'errores');
    throw error;
  } finally {
    await anotarUso(datos, ventanaDeDia(ahora), uso);
  }
};

// Las preguntas que este proceso está respondiendo ahora (Ruling 60)
let preguntasEnCurso = 0;

/**
 * POST /api/datito/preguntar, con el pedido ya validado (`validarPedido`: `{ pregunta, memoria, datasetId, persona }`), si quien
 * pregunta es administración, la clave de su conexión (`ip`: la de la barrera, con una IPv6 por su /56, Ruling 42) y `ahora`
 * ('AAAA-MM-DD HH:MM:SS' de Argentina). El recorrido de la spec 2.3:
 * 1. disponible (si no, 503 `no_disponible`); el alcance tiene que ser un dataset activo (si no, 404); con PREGUNTAS_EN_CURSO
 *    preguntas ya en curso en este proceso, 429 con MENSAJE_DE_LA_BARRERA, sin `codigo` y sin contar cupo (Ruling 60);
 * 2. los tres cupos (si alguno se pasó, 429 con `codigo` y `vuelve_a`, sin llamar al modelo; si no, se cuenta la pregunta);
 * 3 a 8. tapar, candidatos, elegir, leer el archivo, redactar y responder 200 `{ tipo, texto, redactado_por_ia, sigue_con,
 *    dataset, archivo, filas, cuenta, parecidos, textos: { publicar, parecidos, soltar }, cupo: { quedan, limite, vuelve_a,
 *    aviso }, respuesta_id }`; una falla del modelo, 503 `no_disponible`. Una pregunta de tipo `cuenta` sigue por
 *    `recorrerCuenta`: con las cuentas disponibles para quien mira (`cuentasDisponibles`, con el mismo `esAdmin`) y la ficha
 *    del archivo revisada, la llamada 2 es plantear y `cuenta` trae `{ resultado, destacado, grupos, resto, como, abierto }`
 *    (spec 2026-12-01, 5), con `archivo` el que se leyó y `filas` en null; en todo lo demás, `cuenta` es null;
 * 9. el uso del día (también si algo falla), lo mostrado y lo que falló.
 * Un error inesperado tira (el controlador responde 500), con el uso anotado.
 */
export const responderPregunta = async ({ pedido, esAdmin, ip, ahora }, deps) => {
  const { datos, catalogo, modelo, hayClave } = deps;
  const config = await datos.leerConfig();
  const quienMira = { estado: config.estado, hayClave, esAdmin };
  if (!disponible(quienMira) || !modelo) return noDisponible();
  // Las cuentas tienen su propio interruptor (spec 2026-12-01, 3.1): sin ellas, a una cuenta se responde «Todavía no hago
  // cuentas…»
  const conCuentas = cuentasDisponibles({ ...quienMira, cuentas: config.cuentas });
  if (pedido.datasetId !== null && !(await catalogo.existe(pedido.datasetId))) {
    return { status: 404, cuerpo: { success: false, error: MENSAJE_SIN_DATASET } };
  }

  // Lo que una pregunta ocupa (el pool, la memoria, el modelo) se cuida también por proceso: el hosting tiene 1 GB para toda la
  // cuenta. Contar y sumar van juntos, sin un await en el medio
  if (preguntasEnCurso >= PREGUNTAS_EN_CURSO) return { status: 429, cuerpo: { success: false, error: MENSAJE_DE_LA_BARRERA } };
  preguntasEnCurso++;
  try {
    return await contarYRecorrer({ pedido, ip, ahora, config, conCuentas }, deps);
  } finally {
    preguntasEnCurso--;
  }
};

// La pregunta de un voto: un texto de 1 a 300 caracteres, como al preguntar (con más, no puede ser la de una marca)
const esPregunta = (valor) => {
  if (typeof valor !== 'string') return false;
  const largo = Array.from(valor.trim()).length;
  return largo >= 1 && largo <= TOPES_DEL_PEDIDO.pregunta;
};

/**
 * POST /api/datito/sirvio (spec 6): `{ respuesta_id, pregunta, util }`, con `ahora` y `deps = { datos, secreto }`. Sin una marca
 * válida (firmada, de hace 2 horas o menos y de esa misma pregunta) o sin `util` booleano, 400 y nada guardado: nadie escribe
 * texto libre en «Lo que falló». Un voto por respuesta: el segundo responde `{ contado: false }` y no suma. Con `util` true suma
 * al contador del día; con false, guarda la pregunta tapada como no_sirvio, con el dataset de la marca. No cuenta para los cupos.
 */
export const registrarVoto = async ({ respuesta_id: marca, pregunta, util, ahora }, { datos, secreto }) => {
  const rechazo = { status: 400, cuerpo: { success: false, error: MENSAJE_DEL_VOTO } };
  if (typeof util !== 'boolean' || !esPregunta(pregunta)) return rechazo;
  const verificada = verificarRespuesta({ marca, pregunta, ahora, secreto });
  if (!verificada.ok) return rechazo;
  if (!(await datos.marcarVoto(verificada.clave, ahora))) return { status: 200, cuerpo: { success: true, data: { contado: false } } };
  if (util) await datos.sumarUso(ventanaDeDia(ahora), { votos_si: 1 });
  else {
    await datos.guardarFallida({
      pregunta: taparDatosPersonales(pregunta.trim()), motivo: 'no_sirvio', datasetId: verificada.datasetId
    }, ahora);
  }
  return { status: 200, cuerpo: { success: true, data: { contado: true } } };
};

// ---------------------------------------------------------------------------------------------------------------------
// Configuración → «Fichas de Datito» (spec 2026-12-01-datito-fichas-y-cuentas, 2.2 a 2.4, 3.5, 4.1 y 4.3). Son de
// administración: andan con Datito apagado (sin la propuesta de los nombres: apagado es ninguna llamada al modelo); sin la
// clave, la ficha se abre igual, sin la propuesta. Las tres reciben `deps` sin `modelo`: abrir lo pide con
// `deps.cargarModelo()` (el modelo, o null sin la clave o sin el SDK) solo cuando va a llamar a `proponer`, que es cuando se
// carga el SDK

/** Los textos fijos de la pestaña de las fichas, que la pestaña imprime tal cual. */
export const TEXTOS_DE_LAS_FICHAS = Object.freeze({
  no_existe: 'No existe ese archivo.',
  no_legible: 'No se pudo abrir el archivo: es muy grande, está roto o el portal no respondió. Probá de nuevo más tarde.',
  grande: 'Este archivo tiene más filas de las que Datito puede leer: no se puede sumar entero, así que no lleva ficha.',
  sin_columnas: 'Este archivo no tiene columnas con datos: no lleva ficha.',
  no_entra: 'Este archivo tiene demasiadas hojas o columnas para armar su ficha.',
  sin_propuesta: 'No se pudieron proponer los nombres: completalos a mano.',
  apagado: 'Con Datito apagado no se proponen los nombres: completalos a mano.',
  cambio: 'El archivo cambió en el portal: volvé a abrir la ficha.',
  sin_ficha: 'La ficha no está: volvé a abrirla.',
  no_se_guarda: 'No se pudo abrir el archivo para guardar la ficha. Probá de nuevo más tarde.'
});

const rechazoDeLaFicha = (status, clave) => ({ status, cuerpo: { success: false, error: TEXTOS_DE_LAS_FICHAS[clave] } });

// Un archivo que puede tener ficha: legible y con un id que entra en datito_fichas.recurso_id
const puedeTenerFicha = (recurso) => esLegible(recurso) && recurso.id.length <= LARGO_DEL_RECURSO;

// El archivo de un `recurso_id` en el catálogo (que solo tiene los datasets activos), con su dataset: `{ dataset, recurso }`, o
// null si no es un archivo que pueda tener ficha (no existe, no es legible, su dataset no está activo o el id no entra)
const archivoDelCatalogo = (catalogo, recursoId) => {
  if (typeof recursoId !== 'string' || recursoId === '' || recursoId.length > LARGO_DEL_RECURSO) return null;
  for (const dataset of catalogo) {
    const recurso = dataset.recursos.find((otro) => otro.id === recursoId && puedeTenerFicha(otro));
    if (recurso !== undefined) return { dataset, recurso };
  }
  return null;
};

const sirveLaFicha = (ficha) => ficha !== null && typeof ficha === 'object' && Array.isArray(ficha.tablas);

// El archivo de una ficha, leído como en una pregunta (la memoria del proceso, la caché, el candado de lectura: `tablaDe`):
// `{ tabla, forma }`, o `{ aviso }` con la clave del texto de lo que impide que tenga ficha: no se pudo leer, se cortó por filas
// (nunca sumaría), no tiene columnas o su forma no entra en una ficha (Ruling 6)
const leerParaLaFicha = async (recurso, ahora, deps) => {
  const tabla = await tablaDe(recurso, ahora, deps);
  if (tabla === null) return { aviso: 'no_legible' };
  if (tabla.cortado_filas) return { aviso: 'grande' };
  const forma = formaDe(tabla);
  if (forma.hojas.length === 0) return { aviso: 'sin_columnas' };
  if (!formaQueEntra(forma)) return { aviso: 'no_entra' };
  return { tabla, forma };
};

// La ficha que se edita: la guardada, si es de la forma de hoy; si no (la forma cambió, o el JSON guardado no se puede leer),
// la armada sobre el borrador del archivo de hoy con lo que la guardada decía de lo que sigue (`adaptarFicha`). Esa no se
// guarda: la guarda una persona con «Guardar» o «Marcar revisada»
const fichaParaEditar = (fila, tabla, forma) => (mismaForma(fila.forma, forma) && sirveLaFicha(fila.ficha)
  ? fila.ficha
  : adaptarFicha({ ficha: fila.ficha, formaAnterior: formaGuardada(fila), tabla, forma }));

// Si toca pedirle los nombres a Haiku (spec 2.2 y Ruling 20): solo para el borrador del código como lo dejó el código, con la
// forma de hoy: sin una propuesta, sin revisar, que no es la copia de un hermano (M2) y que nadie guardó desde la pestaña (M1).
// Así no se paga una llamada que guardarPropuesta no aplicaría
const tocaProponer = (fila, forma) => !fila.propuesta_ia && fila.estado !== 'revisada' && fila.copiada_de === null
  && fila.cambiada_por === null && mismaForma(fila.forma, forma) && sirveLaFicha(fila.ficha);

// La respuesta de abrir y de guardar (spec 4.3): el archivo, la ficha para editar, la forma de hoy (la que vuelve en el PUT),
// la vista y el estado, con quién la revisó por su nombre; `aviso` (lo que impide que tenga ficha: sin ficha, forma ni vista) y
// `aviso_ia` (no se pudieron proponer los nombres), textos fijos o null
const fichaAbierta = ({
  dataset, recurso, fila = null, ficha = null, forma = null, vista = null, filas = null, aviso = null, avisoIa = null
}) => ({
  status: 200,
  cuerpo: {
    success: true,
    data: {
      recurso_id: recurso.id,
      nombre: nombreDelArchivo(recurso),
      formato: recurso.formato,
      dataset_id: dataset.id,
      dataset_titulo: dataset.titulo,
      cargado: recurso.cargado,
      filas,
      ficha,
      forma,
      vista,
      estado: fila?.estado ?? 'sin_ficha',
      motivo: fila?.motivo ?? null,
      revisada_por: fila?.revisada_por_nombre ?? null,
      revisada_at: fila?.revisada_at ?? null,
      propuesta_ia: fila?.propuesta_ia ?? false,
      aviso: aviso === null ? null : TEXTOS_DE_LAS_FICHAS[aviso],
      aviso_ia: avisoIa
    }
  }
});

// Lo que abrir prepara con la tabla leída, sin quedarse con ella (como una cuenta antes de plantear, Ruling 29: la tabla no se
// retiene mientras se espera a la IA): crea la ficha que falta (el borrador o la copia de un hermano, spec 2.2 y 2.4), pasa a
// «Para revisar» la que tiene otra forma (spec 2.4; una que ya lo estaba conserva su motivo) y devuelve la fila, la ficha para
// editar, la forma, la vista, las filas leídas y, si toca pedir los nombres, lo que va a `proponer`; o `{ aviso }`, sin
// escribir nada. A diferencia del recorrido de una cuenta, acá una escritura que falla tira (el 500 de abrir)
const prepararLaFicha = async ({ dataset, recurso }, ahora, deps) => {
  const { datos } = deps;
  const leida = await leerParaLaFicha(recurso, ahora, deps);
  if (leida.aviso !== undefined) return leida;
  const { tabla, forma } = leida;
  let fila = await datos.leerFicha(recurso.id);
  if (fila === null) {
    // false si otra pestaña la creó a la vez: se lee la suya
    await datos.crearFicha(await fichaNuevaDe({ recurso, dataset, tabla, forma }, datos), ahora);
    fila = await datos.leerFicha(recurso.id);
    if (fila === null) throw new Error('La ficha recién creada no se pudo leer');
  } else if (!mismaForma(fila.forma, forma) && fila.estado !== 'para_revisar') {
    const motivo = cortar(motivoDelCambio(fila.forma, forma), TOPE_DEL_MOTIVO);
    await datos.marcarParaRevisar(recurso.id, motivo, ahora, formaGuardada(fila));
    fila = (await datos.leerFicha(recurso.id)) ?? fila;
  }
  const ficha = fichaParaEditar(fila, tabla, forma);
  return {
    fila,
    ficha,
    forma,
    filas: tabla.filas.length,
    vista: vistaDeLaFicha({ tabla, forma, ficha }),
    paraProponer: tocaProponer(fila, forma) ? fichaParaProponer({ tabla, ficha: fila.ficha }) : null
  };
};

// La llamada para proponer los nombres (spec 3.5), con el modelo ya cargado: con el título y la descripción del dataset, el
// nombre del archivo y, de cada tabla, sus columnas con 3 ejemplos (`paraProponer`). Suma su llamada, sus tokens y, si falla o
// su salida no sirve, un error al uso del día; no cuenta cupos. La propuesta validada contra la ficha (`validarPropuesta`), o
// null si falla o no sirve. Nunca tira
const proponerNombres = async ({ dataset, recurso, ficha, paraProponer, ahora }, { datos, modelo }) => {
  const uso = {};
  try {
    const propuesta = await llamar(() => modelo.proponer({
      dataset: { titulo: dataset.titulo, descripcion: cortar(dataset.descripcion, TOPE_DE_LA_DESCRIPCION) },
      archivo: { nombre: nombreDelArchivo(recurso) },
      ficha: paraProponer
    }), uso);
    if (propuesta.motivo !== undefined) return null;
    const validada = validarPropuesta(propuesta.salida, ficha);
    if (validada.ok) return validada.propuesta;
    sumar(uso, 'errores');
    console.warn('Datito: la propuesta de los nombres de una ficha no sirve.');
    return null;
  } catch (error) {
    sumar(uso, 'errores');
    console.error('Datito: error al proponer los nombres de una ficha.', error?.code ?? '', error?.message ?? '');
    return null;
  } finally {
    await anotarUso(datos, ventanaDeDia(ahora), uso);
  }
};

/**
 * GET /api/datito/fichas (spec 4.1 y 4.3), con `ahora`: todos los archivos legibles de los datasets activos del catálogo (los
 * que pueden tener ficha) `{ archivos: [{ recurso_id, nombre, formato, dataset_id, dataset_titulo, cargado, estado, motivo,
 * pedidas, revisada_at }], cantidades: { pedidas_sin_ficha, para_revisar, revisadas, todas } }`. `nombre` es el del portal o su
 * formato; `estado`, `sin_ficha`, `sin_revisar`, `para_revisar` o `revisada`; `pedidas`, las cuentas de los últimos 90 días
 * sobre ese archivo (pedidasPorArchivo). Ordenados por pedidas (más primero) y después por el título del dataset y el nombre
 * del archivo. «Pedidas sin ficha»: los que no están revisados y tienen al menos una pedida. Lee el catálogo (como una
 * pregunta: el guardado, o el del portal si venció) y la base; ningún archivo.
 */
export const listarFichas = async ({ ahora }, deps) => {
  const { datos } = deps;
  const { catalogo } = await deps.catalogo.cargar();
  const [estados, pedidas] = await Promise.all([datos.estadosDeLasFichas(), datos.pedidasPorArchivo(ahora)]);
  const vistos = new Set();
  const archivos = [];
  for (const dataset of catalogo) {
    for (const recurso of dataset.recursos) {
      if (!puedeTenerFicha(recurso) || vistos.has(recurso.id)) continue;
      vistos.add(recurso.id);
      const ficha = estados.get(recurso.id);
      archivos.push({
        recurso_id: recurso.id,
        nombre: nombreDelArchivo(recurso),
        formato: recurso.formato,
        dataset_id: dataset.id,
        dataset_titulo: dataset.titulo,
        cargado: recurso.cargado,
        estado: ficha?.estado ?? 'sin_ficha',
        motivo: ficha?.motivo ?? null,
        pedidas: pedidas.get(recurso.id) ?? 0,
        revisada_at: ficha?.revisada_at ?? null
      });
    }
  }
  const comparar = new Intl.Collator('es').compare;
  archivos.sort((a, b) => b.pedidas - a.pedidas || comparar(a.dataset_titulo, b.dataset_titulo) || a.dataset_id - b.dataset_id
    || comparar(a.nombre, b.nombre) || comparar(a.recurso_id, b.recurso_id));
  const cuantos = (condicion) => archivos.filter(condicion).length;
  return {
    status: 200,
    cuerpo: {
      success: true,
      data: {
        archivos,
        cantidades: {
          pedidas_sin_ficha: cuantos((archivo) => archivo.estado !== 'revisada' && archivo.pedidas > 0),
          para_revisar: cuantos((archivo) => archivo.estado === 'para_revisar'),
          revisadas: cuantos((archivo) => archivo.estado === 'revisada'),
          todas: archivos.length
        }
      }
    }
  };
};

/**
 * POST /api/datito/fichas/:recurso_id/abrir (spec 4.3), con `ahora`. Lee el archivo como una pregunta; sin ficha, crea el
 * borrador (o la copia de un hermano revisado, «Para revisar»); con una de otra forma, la pasa a «Para revisar» con su motivo y
 * devuelve la ficha armada sobre la forma de hoy (`adaptarFicha`, sin guardarla); y, para el borrador del código sin propuesta
 * (`tocaProponer`), le pide los nombres a Haiku una vez y los guarda con la marca de la IA. Responde 200 `{ recurso_id, nombre,
 * formato, dataset_id, dataset_titulo, cargado, filas, ficha, forma, vista, estado, motivo, revisada_por, revisada_at,
 * propuesta_ia, aviso, aviso_ia }`:
 * - `vista`, la de vistaDeLaFicha; `revisada_por`, el nombre; `aviso_ia`, si tocaba proponer y no se hizo, «Con Datito
 *   apagado…» (apagado no llama al modelo) o «No se pudieron proponer…» (sin la clave, una falla o una salida que no sirve);
 *   se vuelve a intentar al abrirla de nuevo; si no, null;
 * - un archivo que no se puede leer, cortado por filas, sin columnas o cuya forma no entra en una ficha: `filas`, `ficha`,
 *   `forma` y `vista` en null y `aviso` con su texto, sin escribir nada (el estado, el de la base).
 * 404 si `recursoId` no es un archivo legible de un dataset activo. Un error inesperado tira.
 */
export const abrirFicha = async ({ recursoId, ahora }, deps) => {
  const { datos } = deps;
  const { catalogo } = await deps.catalogo.cargar();
  const archivo = archivoDelCatalogo(catalogo, recursoId);
  if (archivo === null) return rechazoDeLaFicha(404, 'no_existe');
  const preparada = await prepararLaFicha(archivo, ahora, deps);
  if (preparada.aviso !== undefined) {
    return fichaAbierta({ ...archivo, fila: await datos.leerFicha(archivo.recurso.id), aviso: preparada.aviso });
  }
  const { paraProponer, ...lista } = preparada;
  if (paraProponer === null) return fichaAbierta({ ...archivo, ...lista });
  if ((await datos.leerConfig()).estado === 'apagado') {
    return fichaAbierta({ ...archivo, ...lista, avisoIa: TEXTOS_DE_LAS_FICHAS.apagado });
  }
  const modelo = await deps.cargarModelo();
  const propuesta = modelo === null
    ? null
    : await proponerNombres({ ...archivo, ficha: lista.fila.ficha, paraProponer, ahora }, { datos, modelo });
  if (propuesta === null) return fichaAbierta({ ...archivo, ...lista, avisoIa: TEXTOS_DE_LAS_FICHAS.sin_propuesta });
  // false: no se aplicó (mientras se esperaba al modelo alguien la guardó, la marcó o ya la propuso otra pestaña): se muestra la
  // que quedó
  await datos.guardarPropuesta(archivo.recurso.id, aplicarPropuesta(lista.fila.ficha, propuesta));
  const fila = (await datos.leerFicha(archivo.recurso.id)) ?? lista.fila;
  const ficha = mismaForma(fila.forma, lista.forma) && sirveLaFicha(fila.ficha) ? fila.ficha : lista.ficha;
  return fichaAbierta({ ...archivo, ...lista, fila, ficha });
};

// Una propiedad propia del cuerpo del PUT (nada heredado)
const delCuerpo = (cuerpo, clave) => (cuerpo !== null && typeof cuerpo === 'object' && !Array.isArray(cuerpo)
  && Object.hasOwn(cuerpo, clave) ? cuerpo[clave] : undefined);

/**
 * PUT /api/datito/fichas/:recurso_id (spec 2.3, 4.3 y 6.2): `cuerpo` es `{ ficha, forma, revisada }`, con la `forma` que dio
 * abrir; `usuarioId`, quien guarda. En orden, y sin escribir nada si rechaza:
 * - 404 si `recursoId` no es un archivo legible de un dataset activo;
 * - `{ status: 400, errores: [{ campo: 'forma', mensaje }] }` si `forma` no tiene la forma de una forma (falta, es null, un
 *   texto, o el cuerpo no es un objeto), antes de leer el archivo;
 * - vuelve a leer el archivo: 503 si no se puede y 409 con su texto si el archivo no puede tener ficha (cortado por filas, sin
 *   columnas o con una forma que no entra: el cuerpo está bien, el archivo no);
 * - 409 «El archivo cambió en el portal…» si `forma` no es la del archivo de hoy (se compara la forma, no la hora de lectura);
 * - `{ status: 400, errores: [{ campo, mensaje }] }` si la ficha no es válida contra la forma de hoy (validarFicha) o, con
 *   `revisada`, si le falta algo para marcarla (faltasParaMarcarRevisada: Rulings 11 y 16). El controlador suma el `error`;
 * - 409 «La ficha no está…» si el archivo no tiene ficha (nunca se abrió).
 * Si no, la guarda con la forma del archivo de hoy, nunca la del cliente (Ruling 20, M3): con `revisada` (solo el true
 * literal), «Revisada» con quién y cuándo y sin las marcas de la IA (limpiarOrigenes); si no, «Sin revisar». Responde 200 como
 * abrir, sin `aviso` ni `aviso_ia`. Un error inesperado tira.
 */
export const guardarFichaDeDatito = async ({ recursoId, cuerpo, usuarioId, ahora }, deps) => {
  const { datos } = deps;
  const { catalogo } = await deps.catalogo.cargar();
  const archivo = archivoDelCatalogo(catalogo, recursoId);
  if (archivo === null) return rechazoDeLaFicha(404, 'no_existe');
  const formaQueDioAbrir = delCuerpo(cuerpo, 'forma');
  if (!esForma(formaQueDioAbrir)) return { status: 400, errores: [{ campo: 'forma', mensaje: MENSAJES_DE_LA_FICHA.forma }] };
  const { recurso } = archivo;
  const leida = await leerParaLaFicha(recurso, ahora, deps);
  if (leida.aviso === 'no_legible') return rechazoDeLaFicha(503, 'no_se_guarda');
  if (leida.aviso !== undefined) return rechazoDeLaFicha(409, leida.aviso);
  const { tabla, forma } = leida;
  if (!mismaForma(formaQueDioAbrir, forma)) return rechazoDeLaFicha(409, 'cambio');
  const revisada = delCuerpo(cuerpo, 'revisada') === true;
  const validada = validarFicha(delCuerpo(cuerpo, 'ficha'), forma);
  let errores = validada.ok ? [] : validada.errores;
  if (validada.ok && revisada) errores = faltasParaMarcarRevisada(validada.ficha, recurso.formato);
  if (errores.length > 0) return { status: 400, errores };
  const ficha = revisada ? limpiarOrigenes(validada.ficha) : validada.ficha;
  if (!(await datos.guardarFicha({ recursoId: recurso.id, ficha, forma, revisada, usuarioId }, ahora))) {
    return rechazoDeLaFicha(409, 'sin_ficha');
  }
  const fila = await datos.leerFicha(recurso.id);
  return fichaAbierta({
    ...archivo, fila, ficha, forma, filas: tabla.filas.length, vista: vistaDeLaFicha({ tabla, forma, ficha })
  });
};

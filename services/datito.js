/**
 * Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, 2.3, 4 y 6, y spec 2026-12-03-datito-mejoras-entrega-1, 2,
 * 4, 5 y 8): el recorrido de una pregunta y el voto de «¿Te sirvió?». Las reglas están en datitoReglas.js; las tablas, en
 * datitoDatos.js; el catálogo, en datitoCatalogo.js; los archivos, en datitoArchivos.js; las dos llamadas, en datitoModelo.js.
 * Todo eso llega en `deps`, así los tests lo cambian:
 * - `datos`: las funciones de datitoDatos.js (la configuración la lee de acá);
 * - `catalogo`: `{ cargar() → { catalogo, indice }, existe(id) → boolean }` al preguntar, y `{ archivo(datasetId, recursoId) }` al
 *   votar (el archivo del catálogo guardado);
 * - `archivos`: `{ bajar(url) → Buffer, leer(recurso, buffer) → { columnas, filas, cortado } }`;
 * - `modelo`: `{ elegir, redactar }` de crearModelo, o null sin la clave;
 * - `secreto`: JWT_SECRET (los hashes de la persona y de la conexión, y la marca);
 * - `hayClave`: si está ANTHROPIC_API_KEY.
 * Devuelven `{ status, cuerpo }`: el controlador solo los manda.
 *
 * El servidor manda: el dataset, el archivo, las filas, los parecidos y el cupo salen del RPAD, del catálogo y del archivo; del
 * modelo, solo la elección (validada) y la frase. El archivo que se lee lo decide `archivoQueSeLee`: el que pidió la persona
 * («Buscar en este») nunca se cambia, y el que pidió el modelo se cambia por el más nuevo de su tabla salvo que la pregunta
 * nombre su año. Los datos personales se tapan antes del modelo y antes de guardar. No se guardan la IP, el identificador del
 * navegador (solo sus hashes, en los cupos), la memoria ni las preguntas fuera de tema.
 */
import {
  disponible, taparDatosPersonales, ventanaDeHora, ventanaDeDia, vueltaA, hashDe, firmarRespuesta, verificarRespuesta, textoDe,
  candidatos as candidatosDe, buscar, legiblesEnOrden, archivoQueSeLee, archivosDelDataset, buscarFilas, validarEleccion,
  validarRedaccion, TOPES_DEL_PEDIDO, MENSAJE_DE_LA_BARRERA
} from './datitoReglas.js';
import { CLAVE_DEL_SITIO, MOTIVOS_DE_ARCHIVO, TablaMuyGrande } from './datitoDatos.js';
import { ModeloNoDisponible } from './datitoModelo.js';
import { ArchivoNoLegible } from './datitoArchivos.js';

export const MENSAJE_SIN_DATASET = 'No existe ese dataset.';
// El archivo de «Buscar en este» no es un legible de ese dataset en el catálogo (pudo salir entre un turno y otro)
export const MENSAJE_SIN_ARCHIVO = 'No existe ese archivo en este dataset.';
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
// Lo que va al modelo de los archivos de cada candidato (Ruling 65): los 8 primeros de legiblesEnOrden, con los nombres de
// archivo y de columna cortados en 120 caracteres. Sin eso, la primera llamada crece con lo que tenga el portal (hoy, hasta 16
// archivos de 13 columnas en un dataset)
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

// Un candidato para elegir (spec 2.3, paso 5; Ruling 34): `{ candidato, mostrados }`. `candidato` es lo que va al modelo, solo
// lo que dice la spec, con los archivos de legiblesEnOrden (el primero es el que se lee si el modelo no pide otro) y un id
// corto por archivo, su lugar desde "1", en vez del id del portal; `mostrados`, los ids del portal de esos archivos, en ese
// orden, para que validarEleccion traduzca el que pida. Con `soloRecursoId` («Buscar en este»), solo ese archivo. Sin el área
// que lo publica, como el buscador: el modelo la tomaba por el tema del dataset (docs/temas/datito.md, «El recorrido de una
// pregunta», paso 5). Redactar sí la recibe (paraRedactar)
const paraElegir = (dataset, { hoy, soloRecursoId = null }) => {
  const legibles = legiblesEnOrden(dataset.recursos, hoy);
  const archivos = soloRecursoId === null ? legibles.slice(0, ARCHIVOS_POR_CANDIDATO)
    : legibles.filter((recurso) => recurso.id === soloRecursoId).slice(0, 1);
  return {
    candidato: {
      id: dataset.id,
      titulo: dataset.titulo,
      descripcion: cortar(dataset.descripcion, TOPE_DE_LA_DESCRIPCION),
      etiquetas: dataset.etiquetas,
      archivos: archivos.map((recurso, lugar) => ({
        id: String(lugar + 1),
        nombre: cortar(recurso.nombre, TOPE_DE_UN_NOMBRE),
        formato: recurso.formato,
        cargado: recurso.cargado,
        ...(recurso.columnas.length > 0 ? { columnas: recurso.columnas.map((columna) => cortar(columna, TOPE_DE_UN_NOMBRE)) } : {})
      }))
    },
    mostrados: archivos.map((recurso) => recurso.id)
  };
};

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
// El archivo lleva su id del portal: el panel lo guarda en la memoria del turno y lo manda en «Buscar en este»
const archivoDeLaRespuesta = (recurso) => ({
  id: recurso.id, nombre: recurso.nombre, formato: recurso.formato, cargado: recurso.cargado, url: recurso.url
});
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
// las preguntas sobre ese archivo sin pedir el candado; y los archivos que no se pudieron leer (Ruling 64), con el `ahora` y el
// motivo de la falla. Nada de esto sale de este proceso: con Passenger, cada proceso tiene la suya
const tablas = new Map();
const lecturasEnCurso = new Map();
const fallidos = new Map();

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

// El motivo de un archivo que no se pudo leer hace menos de 15 minutos, que no se vuelve a bajar (Ruling 64), o null. Un `ahora`
// anterior a la falla (un reloj que volvió atrás) no cuenta
const fallaReciente = (recursoId, ahora) => {
  const falla = fallidos.get(recursoId);
  if (falla === undefined) return null;
  const pasaron = pasaronDesde(falla.ahora, ahora);
  if (pasaron >= 0 && pasaron < ESPERA_TRAS_UN_ARCHIVO_FALLIDO) return falla.motivo;
  fallidos.delete(recursoId);
  return null;
};

// Por qué no se pudo leer un archivo: los motivos de la lectura (los de ArchivoNoLegible, que datito_archivos_fallidos guarda
// tal cual), 'ocupada' (la lectura de otro archivo ocupa el lugar) y 'error' (lo inesperado). Se recuerdan los del archivo
// mismo; 'host' es de la URL, y la lectura ocupada y lo inesperado, de ese momento
const MOTIVOS_DE_LA_LECTURA = new Set(MOTIVOS_DE_ARCHIVO);
const MOTIVOS_QUE_SE_RECUERDAN = new Set(['tamano', 'tiempo', 'formato', 'roto']);
const recordarFalla = (recursoId, ahora, motivo) => {
  for (const [id, falla] of fallidos) if (!(pasaronDesde(falla.ahora, ahora) < ESPERA_TRAS_UN_ARCHIVO_FALLIDO)) fallidos.delete(id);
  fallidos.set(recursoId, { ahora, motivo });
};

/** Para los tests: olvida las tablas y los archivos fallidos de este proceso (no corta las lecturas en curso). */
export const olvidarLecturas = () => {
  for (const recursoId of [...tablas.keys()]) soltarTabla(recursoId);
  fallidos.clear();
};

// Si en este proceso ya hay un pedido esperando el candado de la lectura (Ruling 43): uno solo espera, los demás responden que
// la lectura está ocupada enseguida, sin tomar una conexión del pool por 5 s (el pool es de 10 para todo el RPAD). Las preguntas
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

// La tabla guardada de un recurso, si la caché de la base la tiene del mismo archivo que el catálogo (la misma URL y, si se
// sabe, leída después de su carga en el portal: spec 2026-12-03-datito-mejoras-entrega-1, sección 8): la copia de la memoria,
// si es de esa misma fila; si no, la de la base. `{ tabla, sello }` o null
const deLaCache = async (recurso, ahora, datos) => {
  const delCatalogo = { url: recurso.url, modificado: recurso.modificado ?? null };
  const sello = await datos.selloDelArchivo(recurso.id, ahora, delCatalogo);
  if (sello === null) return null;
  const recordada = tablas.get(recurso.id);
  if (recordada?.sello === sello) return { tabla: recordada.tabla, sello };
  const tabla = await datos.leerArchivoGuardado(recurso.id, ahora, delCatalogo);
  return tabla === null ? null : { tabla, sello };
};

// La lectura de un archivo (una por recurso a la vez): la de la memoria o la caché o, si no está, la bajada y leída (de a una
// lectura por vez en toda la base, esperando el candado hasta 5 s). `{ tabla }`, o `{ falla }` si no se pudo: el motivo de la
// lectura (pasa un tope, vence el tiempo, está roto, no es del portal), 'ocupada' (la lectura sigue ocupada, o ya hay otro
// pedido de este proceso esperándola) o 'error' (falló algo más). Nunca rechaza. No se prueba con un archivo más viejo. Una
// tabla que quedó en la caché de la base queda también en la memoria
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
        return { falla: 'ocupada' };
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
        return { falla: 'ocupada' };
      }
      leida = lectura.resultado;
    }
    if (leida.sello === null) soltarTabla(recurso.id);
    else recordarTabla(recurso.id, leida.tabla, leida.sello);
    return { tabla: leida.tabla };
  } catch (error) {
    if (error instanceof ArchivoNoLegible) {
      // Un motivo que no es de la lista se toma como un archivo roto, como hace ArchivoNoLegible con su mensaje
      const motivo = MOTIVOS_DE_LA_LECTURA.has(error.motivo) ? error.motivo : 'roto';
      console.warn(`Datito: no se pudo leer un archivo del portal (${motivo}).`);
      if (MOTIVOS_QUE_SE_RECUERDAN.has(motivo)) recordarFalla(recurso.id, ahora, motivo);
      return { falla: motivo };
    }
    console.error('Datito: error al leer un archivo del portal.', error?.code ?? '', error?.message ?? '');
    return { falla: 'error' };
  } finally {
    dejarDeEsperar();
  }
};

// La tabla de un archivo para una pregunta, `{ tabla }` o `{ falla }`: si falló hace poco, su motivo sin bajarlo (Ruling 64);
// si ya hay una lectura en curso de ese recurso en este proceso, la misma (Ruling 60)
const tablaDe = (recurso, ahora, deps) => {
  const falla = fallaReciente(recurso.id, ahora);
  if (falla !== null) {
    console.warn('Datito: ese archivo no se pudo leer hace poco.');
    return Promise.resolve({ falla });
  }
  let lectura = lecturasEnCurso.get(recurso.id);
  if (lectura === undefined) {
    lectura = leerTabla(recurso, ahora, deps).finally(() => lecturasEnCurso.delete(recurso.id));
    lecturasEnCurso.set(recurso.id, lectura);
  }
  return lectura;
};

// Lo que una pregunta usa de un archivo: sus columnas y las filas que tienen los textos de `buscar`, o `{ falla }` si no se
// pudo leer. Nunca la tabla entera: así no queda tomada mientras se redacta (Ruling 60)
const buscarEnElArchivo = async (recurso, textos, ahora, deps) => {
  const { tabla, falla } = await tablaDe(recurso, ahora, deps);
  if (falla !== undefined) return { falla };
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

// Lo que se guarda de un archivo del catálogo (spec 2026-12-03-datito-mejoras-entrega-1, sección 6): el nombre, el formato y la
// URL de ese momento, así el enlace sigue aunque el catálogo cambie. Null sin archivo
const archivoParaGuardar = (recurso) => (recurso === null ? null
  : { nombre: recurso.nombre ?? '', formato: recurso.formato ?? '', url: recurso.url ?? '' });

// Un archivo que no se pudo leer, en datito_archivos_fallidos (spec 2026-12-03, sección 6), también cuando el motivo sale de la
// memoria de 15 minutos. Solo los motivos de la lectura: la lectura ocupada y lo inesperado no son del archivo. Como lo que
// falló, sin romper la respuesta
const anotarArchivoFallido = async (datos, { recurso, datasetId, motivo }, ahora) => {
  if (!MOTIVOS_DE_LA_LECTURA.has(motivo)) return;
  try {
    await datos.sumarArchivoFallido({ recursoId: recurso.id, motivo, datasetId, ...archivoParaGuardar(recurso) }, ahora);
  } catch (error) {
    console.error('Datito: no se pudo anotar el archivo que no se pudo leer.', error?.code ?? '', error?.message ?? '');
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

// El archivo de «Buscar en este» (spec 2026-12-03-datito-mejoras-entrega-1, sección 5), si es un legible de ese dataset en el
// catálogo, o null: la misma regla con la que después se lo lee
const archivoDeLaPersona = (catalogo, { datasetId, recursoId }, hoy) => {
  const dataset = catalogo.find((d) => d.id === datasetId);
  return dataset === undefined ? null : archivoQueSeLee({ recursos: dataset.recursos, recursoId, deLaPersona: true, hoy }).recurso;
};

// Los pasos 3 a 9 de la spec 2.3, con la pregunta ya aceptada y contada. `cargado` es el catálogo que responderPregunta ya
// cargó para mirar el archivo de «Buscar en este» (null: se carga acá)
const recorrer = async ({ pedido, ahora, cupo, uso, cargado = null }, deps) => {
  const { datos, modelo, secreto } = deps;
  const hoy = ventanaDeDia(ahora);
  const pregunta = taparDatosPersonales(pedido.pregunta);
  // La memoria del pedido, con el archivo que leyó cada respuesta (null en una pestaña con la página de antes): la mira el
  // servidor para seguir en ese archivo. Al buscador y al modelo va sin él: el archivo no lo elige el modelo
  const memoriaDelPedido = pedido.memoria.map((turno) => ({
    pregunta: taparDatosPersonales(turno.pregunta), respuesta: taparDatosPersonales(turno.respuesta), dataset_id: turno.dataset_id,
    recurso_id: turno.recurso_id ?? null
  }));
  const memoria = memoriaDelPedido.map(({ recurso_id: _archivo, ...turno }) => turno);
  const { catalogo, indice } = cargado ?? await deps.catalogo.cargar();
  const porId = new Map(catalogo.map((dataset) => [dataset.id, dataset]));
  const ids = candidatosDe({ indice, catalogo, pregunta, memoria, datasetId: pedido.datasetId });
  // La memoria que va al modelo (Ruling 57): cada turno con el título de su dataset, del catálogo, si existe. Una respuesta de
  // texto fijo («No hago cuentas…») no dice de qué se habló: el título sí
  const memoriaDelModelo = memoria.map((turno) => {
    const delTurno = turno.dataset_id === null ? undefined : porId.get(turno.dataset_id);
    return delTurno === undefined ? turno : { ...turno, dataset_titulo: delTurno.titulo };
  });

  // «Buscar en este» (spec 2026-12-03, sección 5): el archivo que eligió la persona. responderPregunta ya miró, con este mismo
  // catálogo, que es un legible de ese dataset
  const recursoDeLaPersona = pedido.recursoId ?? null;
  const deLaPersona = recursoDeLaPersona !== null;
  // El archivo de un dataset para esta pregunta (spec 2026-12-03, sección 2), o null si el dataset no tiene un legible: el de
  // la persona, nunca otro; si no, el que pidió el modelo (el servidor lo cambia por el más nuevo de su tabla, salvo que la
  // pregunta nombre su año) o, sin pedido, el de la respuesta anterior en una repregunta o el primero de legiblesEnOrden (el
  // servidor lo cambia por el de su tabla que cubre el año que nombra la pregunta, si ese no lo cubre)
  const archivoPara = (dataset, eleccion) => archivoQueSeLee({
    recursos: dataset.recursos, recursoId: deLaPersona ? recursoDeLaPersona : eleccion.recursoId, deLaPersona,
    datasetId: dataset.id, pregunta, memoria: memoriaDelPedido, usaMemoria: eleccion.usaMemoria, hoy
  }).recurso;

  // Toda respuesta 200 tiene la misma forma (Ruling 4). `clave` es qué respondió Datito, una de RESPUESTAS_DE_DATITO: va
  // firmada en la marca de «¿Te sirvió?», con el dataset mostrado (o el del alcance, en un no_esta) y el archivo leído (el de la
  // respuesta: el que se leyó, el que no se pudo abrir o en el que buscó la persona; en `dataset` no se leyó ninguno, y el que se
  // ofrece para bajar no va). Un «No» guarda los dos (spec 2026-12-03, sección 6). Sin clave (null) no hay marca: fuera de tema
  // (un «No» guardaría lo que no se guarda) y la lectura ocupada (es de ese momento, no del dato). `archivos` son los del
  // dataset para elegir otro (archivosDelDataset), en las respuestas que los llevan. Un dataset mostrado se cuenta
  const responder = async ({
    tipo, clave, texto, redactadoPorIa = false, dataset = null, archivo = null, archivos = [], filas = null, parecidos = [],
    textos = SIN_TEXTOS, sigueCon = null, datasetDeLaMarca = dataset?.id ?? null, archivoDeLaMarca = archivo?.id ?? null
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
          archivos_del_dataset: archivos,
          filas,
          parecidos: parecidos.map(parecidoDe),
          textos: { ...textos },
          cupo,
          respuesta_id: clave === null ? null : firmarRespuesta({
            ahora, datasetId: datasetDeLaMarca, pregunta: pedido.pregunta, respuesta: clave, recursoId: archivoDeLaMarca
          }, secreto)
        }
      }
    };
  };

  // El respaldo (spec 2.4 y spec 2026-12-03, sección 4): hasta 3 datasets, con el elegido primero si lo hay y después los del
  // buscador para la pregunta (con alcance, solo ese). Los de la memoria no van: fueron candidatos, pero la pregunta no los
  // trae. Sin ninguno, no hay nada que mostrar
  const respaldo = (primero = null) => {
    const deLaPregunta = pedido.datasetId !== null ? [pedido.datasetId]
      : buscar(indice, pregunta, TOPES_DE_PARECIDOS.respaldo).map((r) => r.id);
    const lista = [...new Set([...(primero === null ? [] : [primero]), ...deLaPregunta])]
      .map((id) => porId.get(id)).filter(Boolean).slice(0, TOPES_DE_PARECIDOS.respaldo);
    if (lista.length === 0) return noDisponible();
    return responder({ tipo: 'respaldo', clave: 'respaldo', texto: textoDe('respaldo'), parecidos: lista });
  };
  // Lo que se responde cuando una llamada no dio una salida: una salida rota o cortada, el respaldo; lo demás, no disponible
  const sinSalida = (motivo, primero) => (motivo === 'formato' ? respaldo(primero) : noDisponible());

  // Llamada 1: elegir. Con «Buscar en este», el único candidato va con ese solo archivo. El modelo pide un archivo por su id
  // corto, que validarEleccion traduce con los mostrados a cada candidato
  const paraElModelo = ids.map((id) => paraElegir(porId.get(id), { hoy, soloRecursoId: recursoDeLaPersona }));
  const elegida = await llamar(() => modelo.elegir({
    pregunta, memoria: memoriaDelModelo, candidatos: paraElModelo.map(({ candidato }) => candidato)
  }), uso);
  if (elegida.motivo !== undefined) return sinSalida(elegida.motivo, null);
  const validada = validarEleccion(elegida.salida, {
    candidatos: ids, archivos: new Map(ids.map((id, lugar) => [id, paraElModelo[lugar].mostrados]))
  });
  if (!validada.ok) {
    sumar(uso, 'errores');
    return respaldo();
  }
  const { eleccion } = validada;

  if (eleccion.tipo === 'fuera_de_tema') return responder({ tipo: 'fuera_de_tema', clave: null, texto: textoDe('fuera_de_tema') });
  if (eleccion.tipo === 'sin_contexto') {
    return responder({ tipo: 'sin_contexto', clave: 'sin_contexto', texto: textoDe('sin_contexto') });
  }
  if (eleccion.tipo === 'no_esta' && deLaPersona) {
    // Se buscó en un archivo (spec 2026-12-03, sección 5): va con el dataset, ese archivo y los demás para elegir otro. Sin
    // parecidos, «¿Querés que se publique?» ni «Preguntar de cualquier cosa»: no se buscó en todo el dataset ni en el portal
    const dataset = porId.get(pedido.datasetId);
    const recurso = archivoPara(dataset, eleccion);
    await guardarFallida(datos, { pregunta, motivo: 'no_esta', datasetId: dataset.id, archivo: archivoParaGuardar(recurso) }, ahora);
    return responder({
      tipo: 'no_esta', clave: 'no_esta', texto: textoDe('no_esta_archivo'), dataset, archivo: recurso,
      archivos: archivosDelDataset(dataset.recursos, { esteId: recurso.id, hoy })
    });
  }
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
      tipo: 'no_esta', clave: 'no_esta', texto: textoDe(conAlcance ? 'no_esta_alcance' : 'no_esta'), parecidos,
      datasetDeLaMarca: pedido.datasetId,
      textos: {
        publicar: conAlcance ? null : textoDe('publicar'), parecidos: tituloDeLosParecidos, soltar: conAlcance ? textoDe('soltar') : null
      }
    });
  }

  // dataset, filas y cuenta: con un dataset de los candidatos. Si la persona pidió buscar en un archivo, un `dataset` se trata
  // como `filas`: se lee ese archivo (spec 2026-12-03, sección 5)
  const dataset = porId.get(eleccion.datasetId);
  const recurso = archivoPara(dataset, eleccion);
  const tipo = deLaPersona && eleccion.tipo === 'dataset' ? 'filas' : eleccion.tipo;
  const sigueCon = eleccion.usaMemoria && memoria.some((turno) => turno.dataset_id === dataset.id) ? dataset.titulo : null;
  const delDataset = { dataset, sigueCon };
  // Con el archivo de la respuesta van los del dataset, para elegir otro (spec 2026-12-03, sección 5): `marcado` es el de esta
  // respuesta (el leído, o el que no se pudo abrir), o null si no va ninguno marcado
  const conSusArchivos = (marcado) => ({
    ...delDataset, archivo: recurso, archivos: archivosDelDataset(dataset.recursos, { esteId: marcado?.id ?? null, hoy })
  });
  // Una cuenta se guarda siempre, aunque el archivo no se pueda leer: mide cuántas cuentas se piden
  if (tipo === 'cuenta') await guardarFallida(datos, { pregunta, motivo: 'cuenta', datasetId: dataset.id }, ahora);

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

  if (tipo === 'dataset') {
    // Sin leer el archivo: la frase sale de lo que dice el dataset, y su archivo se ofrece para bajar. Sin los otros archivos
    const { respuesta, redaccion } = await redactar({ archivo: null, columnas: [], filas: [] });
    if (respuesta !== undefined) return respuesta;
    return responder({
      tipo: 'dataset', clave: 'dataset', texto: redaccion.texto, redactadoPorIa: true, archivo: recurso, archivoDeLaMarca: null,
      ...delDataset
    });
  }

  // filas y cuenta leen el archivo (spec 2.3, paso 6). Si no se puede, pasan a dataset con su texto fijo, sin la llamada 2, y se
  // cuenta como archivo no leído (no es una falla: no va a lo que falló)
  if (recurso === null) {
    sumar(uso, 'archivos_no_leidos');
    return responder({ tipo: 'dataset', clave: 'sin_archivo', texto: textoDe('sin_archivo'), ...delDataset });
  }
  const delArchivo = await buscarEnElArchivo(recurso, eleccion.buscar, ahora, deps);
  if (delArchivo.falla === 'ocupada') {
    // La lectura de otro archivo ocupa el lugar (spec 2026-12-03, sección 8): es de ese momento, no del archivo. No cuenta como
    // archivo no leído y va sin marca, con el archivo para bajar y los del dataset sin ninguno marcado
    return responder({ tipo: 'dataset', clave: null, texto: textoDe('archivo_ocupado'), ...conSusArchivos(null) });
  }
  if (delArchivo.falla !== undefined) {
    sumar(uso, 'archivos_no_leidos');
    await anotarArchivoFallido(datos, { recurso, datasetId: dataset.id, motivo: delArchivo.falla }, ahora);
    // Un recurso sin nombre en el portal se nombra por su formato («CSV»): Ruling 44
    const nombre = recurso.nombre !== '' ? recurso.nombre : recurso.formato;
    return responder({
      tipo: 'dataset', clave: 'no_legible', texto: textoDe('archivo_no_legible', { nombre }), ...conSusArchivos(recurso)
    });
  }
  // La cuenta muestra el archivo que leyó, sin los otros
  if (tipo === 'cuenta') {
    return responder({ tipo: 'cuenta', clave: 'cuenta', texto: textoDe('cuenta'), archivo: recurso, ...delDataset });
  }

  const { columnas, encontradas } = delArchivo;
  if (encontradas.length === 0) {
    // Con el archivo leído y lo que se buscó en él, con el mismo tapado que la pregunta (spec 2026-12-03, sección 6)
    await guardarFallida(datos, {
      pregunta, motivo: 'sin_filas', datasetId: dataset.id, archivo: archivoParaGuardar(recurso),
      buscado: eleccion.buscar.map(taparDatosPersonales)
    }, ahora);
  }
  const { respuesta, redaccion } = await redactar({
    archivo: { nombre: recurso.nombre, cargado: recurso.cargado }, columnas, filas: encontradas
  });
  if (respuesta !== undefined) return respuesta;
  // Las filas que el modelo dijo que usó, copiadas del archivo por el servidor. La clave de la marca sale de las que muestra la
  // tarjeta: con filas encontradas y ninguna usada, un «No» es sobre una respuesta sin filas
  const usadas = redaccion.filas.map((indice) => encontradas[indice].fila);
  return responder({
    tipo: 'filas', clave: usadas.length > 0 ? 'filas' : 'sin_filas', texto: redaccion.texto, redactadoPorIa: true,
    filas: usadas.length > 0 ? { columnas, filas: usadas } : null, ...conSusArchivos(recurso)
  });
};

// Los pasos 2 a 9, con la pregunta ya disponible y dentro del tope de preguntas en curso
const contarYRecorrer = async ({ pedido, ip, ahora, config, cargado }, deps) => {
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
    return await recorrer({ pedido, ahora, cupo, uso, cargado }, deps);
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
 * POST /api/datito/preguntar, con el pedido ya validado (`validarPedido`: `{ pregunta, memoria, datasetId, recursoId, persona }`),
 * si quien pregunta es administración, la clave de su conexión (`ip`: la de la barrera, con una IPv6 por su /56, Ruling 42) y
 * `ahora` ('AAAA-MM-DD HH:MM:SS' de Argentina). El recorrido de la spec 2.3:
 * 1. disponible (si no, 503 `no_disponible`); el alcance tiene que ser un dataset activo (si no, 404); con PREGUNTAS_EN_CURSO
 *    preguntas ya en curso en este proceso, 429 con MENSAJE_DE_LA_BARRERA, sin `codigo` y sin contar cupo (Ruling 60); con
 *    `recursoId` («Buscar en este»), ese archivo tiene que ser un legible de ese dataset en el catálogo (si no, 404 con
 *    MENSAJE_SIN_ARCHIVO, sin contar cupo);
 * 2. los tres cupos (si alguno se pasó, 429 con `codigo` y `vuelve_a`, sin llamar al modelo; si no, se cuenta la pregunta);
 * 3 a 8. tapar, candidatos, elegir, leer el archivo, redactar y responder 200 `{ tipo, texto, redactado_por_ia, sigue_con,
 *    dataset, archivo: { id, nombre, formato, cargado, url }, archivos_del_dataset (los de archivosDelDataset, o []), filas,
 *    parecidos, textos: { publicar, parecidos, soltar }, cupo: { quedan, limite, vuelve_a, aviso }, respuesta_id }`; una falla
 *    del modelo, 503 `no_disponible`;
 * 9. el uso del día (también si algo falla), lo mostrado y lo que falló.
 * Un error inesperado tira (el controlador responde 500), con el uso anotado si la pregunta ya se había contado.
 */
export const responderPregunta = async ({ pedido, esAdmin, ip, ahora }, deps) => {
  const { datos, catalogo, modelo, hayClave } = deps;
  const config = await datos.leerConfig();
  if (!disponible({ estado: config.estado, hayClave, esAdmin }) || !modelo) return noDisponible();
  if (pedido.datasetId !== null && !(await catalogo.existe(pedido.datasetId))) {
    return { status: 404, cuerpo: { success: false, error: MENSAJE_SIN_DATASET } };
  }

  // Lo que una pregunta ocupa (el pool, la memoria, el modelo) se cuida también por proceso: el hosting tiene 1 GB para toda la
  // cuenta. Contar y sumar van juntos, sin un await en el medio
  if (preguntasEnCurso >= PREGUNTAS_EN_CURSO) return { status: 429, cuerpo: { success: false, error: MENSAJE_DE_LA_BARRERA } };
  preguntasEnCurso++;
  try {
    // «Buscar en este»: el archivo pudo salir del catálogo entre un turno y otro, y eso se responde sin contar la pregunta.
    // Para mirarlo, el catálogo se carga antes de los cupos, y el recorrido lo reusa. Se carga dentro del tope de preguntas en
    // curso, no antes: ocupa el pool y la memoria como el resto del recorrido
    let cargado = null;
    if ((pedido.recursoId ?? null) !== null) {
      cargado = await catalogo.cargar();
      if (archivoDeLaPersona(cargado.catalogo, pedido, ventanaDeDia(ahora)) === null) {
        return { status: 404, cuerpo: { success: false, error: MENSAJE_SIN_ARCHIVO } };
      }
    }
    return await contarYRecorrer({ pedido, ip, ahora, config, cargado }, deps);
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

// El archivo de la marca de un «No» (spec 2026-12-03-datito-mejoras-entrega-1, sección 6), del catálogo guardado
// (`catalogo.archivo`, el archivoGuardado de datitoCatalogo.js): `{ nombre, formato, url }`, o null si la marca no lleva dataset
// o archivo (una marca de antes, o una respuesta sin archivo leído), si el catálogo guardado ya no lo tiene (un dataset dado de
// baja) o si no se pudo leer. Sin el archivo, el voto se guarda igual: con lo respondido alcanza para saber qué falló
const archivoDelVoto = async (catalogo, { datasetId, recursoId }) => {
  if (datasetId === null || recursoId === null) return null;
  try {
    return archivoParaGuardar(await catalogo.archivo(datasetId, recursoId));
  } catch (error) {
    console.error('Datito: no se pudo leer el archivo del voto en el catálogo.', error?.code ?? '', error?.message ?? '');
    return null;
  }
};

/**
 * POST /api/datito/sirvio (spec 6): `{ respuesta_id, pregunta, util }`, con `ahora` y `deps = { datos, secreto, catalogo }`
 * (`catalogo.archivo(datasetId, recursoId)`: el archivoGuardado de datitoCatalogo.js). Sin una marca válida (firmada, de hace 2
 * horas o menos y de esa misma pregunta) o sin `util` booleano, 400 y nada guardado: nadie escribe texto libre en «Lo que
 * falló». Un voto por respuesta: el segundo responde `{ contado: false }` y no suma. Con `util` true suma al contador del día;
 * con false, guarda la pregunta tapada como no_sirvio, con el dataset de la marca, qué respondió Datito y el nombre, el formato
 * y la URL del archivo leído, del catálogo guardado (spec 2026-12-03-datito-mejoras-entrega-1, sección 6). Una marca de antes
 * (solo la hora y el dataset), sin respuesta ni archivo. No cuenta para los cupos.
 */
export const registrarVoto = async ({ respuesta_id: marca, pregunta, util, ahora }, { datos, secreto, catalogo }) => {
  const rechazo = { status: 400, cuerpo: { success: false, error: MENSAJE_DEL_VOTO } };
  if (typeof util !== 'boolean' || !esPregunta(pregunta)) return rechazo;
  const verificada = verificarRespuesta({ marca, pregunta, ahora, secreto });
  if (!verificada.ok) return rechazo;
  if (!(await datos.marcarVoto(verificada.clave, ahora))) return { status: 200, cuerpo: { success: true, data: { contado: false } } };
  if (util) await datos.sumarUso(ventanaDeDia(ahora), { votos_si: 1 });
  else {
    await datos.guardarFallida({
      pregunta: taparDatosPersonales(pregunta.trim()), motivo: 'no_sirvio', datasetId: verificada.datasetId,
      archivo: await archivoDelVoto(catalogo, verificada), respuesta: verificada.respuesta
    }, ahora);
  }
  return { status: 200, cuerpo: { success: true, data: { contado: true } } };
};

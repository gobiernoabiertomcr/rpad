/**
 * Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, sección 3, y spec 2026-12-03-datito-mejoras-entrega-1,
 * secciones 6 y 8): el catálogo sobre el que busca y elige Datito.
 *
 * - Los datasets activos del RPAD (título, descripción, área, temas, estado y fechas), unidos por el slug de `url_dataset`
 *   (lo que sigue a /dataset/) con los metadatos del portal: etiquetas, grupos y recursos (id, nombre, formato, URL, fecha y
 *   hora de carga y columnas de `attributesDescription`). La forma de cada dataset es la que usan las reglas (datitoReglas.js).
 * - Los metadatos salen de un solo `package_search?rows=1000` y se guardan recortados en `datito_catalogo`. Se leen de nuevo
 *   cuando tienen 24 h o más, o cuando un dataset del RPAD cambió después de leerlos (`datasets.updated_at`: un cambio aprobado
 *   suele ser un archivo nuevo en el portal; uno con una hora posterior a `ahora` espera a que llegue), de a uno por vez (el
 *   candado `rpad_datito_catalogo`, sin esperar: si está ocupado, se usa lo guardado). Si el portal falla (también si devuelve 0 paquetes: Ruling 28), se usa lo guardado y no se
 *   vuelve a probar en este proceso hasta 5 minutos después, para que con el portal caído no espere cada pregunta su tiempo
 *   límite. Sin nada guardado, los datasets van sin recursos: Datito busca con los campos del RPAD y no puede leer filas.
 * - La carga de un recurso es su `last_modified` (o `created`), que CKAN guarda en UTC, pasada a la hora de Argentina: con un
 *   archivo reemplazado, la última carga. `cargado` es su fecha ('AAAA-MM-DD'), para el orden y el período; `modificado`, la
 *   hora completa ('AAAA-MM-DD HH:MM:SS'), para que la caché no sirva un archivo leído antes de reemplazarlo. Un catálogo
 *   guardado antes de `modificado` no lo tiene: va en null, y la caché compara solo la URL.
 * - El estado de cada dataset es el de siempre (`estadoDelDataset`), con el hoy de `ahora`.
 */
import pool from '../config/database.js';
import { ahoraArgentina, esFechaIso } from './notasDigitalesCalendario.js';
import { estadoDelDataset } from './fechasDatasetReglas.js';
import { armarIndice } from './datitoReglas.js';
import { leerCatalogoGuardado, guardarCatalogo, conCandado } from './datitoDatos.js';

export const PORTAL_POR_DEFECTO = 'https://datos.comodoro.gov.ar';
export const CANDADO_DEL_CATALOGO = 'rpad_datito_catalogo';
// El tiempo límite del pedido al portal (como el lector del portal de Gestión de Datasets) y lo más que se lee de su respuesta:
// los 81 datasets de hoy son unos 750 KB
export const TIEMPO_DEL_CATALOGO = 10000;
export const TOPE_DEL_CATALOGO = 10 * 1024 * 1024;
// Después de una falla del portal, cuánto se espera para volver a probar (en segundos)
export const ESPERA_TRAS_UNA_FALLA = 300;
// Lo que se guarda de cada recurso: las columnas que puede recibir el modelo
const TOPE_DE_COLUMNAS = 30;

// La base del portal: DATITO_PORTAL_URL, o la del portal de la Municipalidad
export const basePortal = () => {
  const valor = process.env.DATITO_PORTAL_URL;
  return typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : PORTAL_POR_DEFECTO;
};

const esObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const texto = (valor) => (typeof valor === 'string' ? valor.trim() : '');
const textos = (lista) => (Array.isArray(lista) ? lista.filter((x) => typeof x === 'string') : []);

/**
 * El slug de una URL de dataset del portal: lo que sigue a /dataset/ en su camino, en minúsculas; null si no tiene esa forma.
 * No mira el host: el RPAD guarda las URL del portal de la Municipalidad y los tests apuntan a otro.
 */
export const slugDe = (url) => {
  if (typeof url !== 'string' || url.trim() === '') return null;
  let camino;
  try {
    camino = new URL(url.trim()).pathname;
  } catch {
    return null;
  }
  const partes = camino.match(/^\/dataset\/([^/]+)\/?$/);
  if (!partes) return null;
  try {
    return decodeURIComponent(partes[1]).toLowerCase();
  } catch {
    return null;
  }
};

// La hora de Argentina ('AAAA-MM-DD HH:MM:SS', sin las fracciones de segundo) de una hora de CKAN, que viene en UTC sin zona
// ('2026-03-02T01:30:00.000000'); null si no es una hora
const FECHA_DE_CKAN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?(Z|[+-][0-9]{2}:[0-9]{2})?$/;
const horaDeCarga = (valor) => {
  if (typeof valor !== 'string' || !FECHA_DE_CKAN.test(valor)) return null;
  const conZona = /(Z|[+-][0-9]{2}:[0-9]{2})$/.test(valor) ? valor : `${valor}Z`;
  const momento = new Date(conZona);
  return Number.isNaN(momento.getTime()) ? null : ahoraArgentina(momento);
};

// Una hora 'AAAA-MM-DD HH:MM:SS' de un día que existe: la forma de `modificado`
const HORA = /^([0-9]{4}-[0-9]{2}-[0-9]{2}) ([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]$/;
const esHora = (valor) => typeof valor === 'string' && HORA.test(valor) && esFechaIso(valor.slice(0, 10));

// Las columnas de un recurso: los `title` de `attributesDescription`, que Andino manda como texto JSON (o ya como lista)
const columnasDe = (atributos) => {
  let lista = atributos;
  if (typeof lista === 'string') {
    try {
      lista = JSON.parse(lista);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(lista)) return [];
  return lista.map((atributo) => texto(esObjeto(atributo) ? atributo.title : '')).filter((t) => t !== '').slice(0, TOPE_DE_COLUMNAS);
};

/**
 * Un paquete de `package_search`, recortado a lo que usa Datito: `{ name, etiquetas, grupos, recursos: [{ id, nombre, formato,
 * url, cargado, modificado, columnas }] }`, con `cargado` y `modificado` la fecha y la hora de Argentina de `last_modified` (o,
 * sin ella, de `created`), o null. null si no tiene un `name`. Un recurso sin id o sin URL se saltea.
 */
export const recortarPaquete = (paquete) => {
  if (!esObjeto(paquete) || texto(paquete.name) === '') return null;
  const etiquetas = (Array.isArray(paquete.tags) ? paquete.tags : [])
    .map((etiqueta) => texto(esObjeto(etiqueta) ? etiqueta.display_name || etiqueta.name : '')).filter((t) => t !== '');
  const grupos = (Array.isArray(paquete.groups) ? paquete.groups : [])
    .map((grupo) => texto(esObjeto(grupo) ? grupo.title || grupo.display_name || grupo.name : '')).filter((t) => t !== '');
  const recursos = (Array.isArray(paquete.resources) ? paquete.resources : []).filter(esObjeto).map((recurso) => {
    const modificado = horaDeCarga(recurso.last_modified) ?? horaDeCarga(recurso.created);
    return {
      id: typeof recurso.id === 'string' || typeof recurso.id === 'number' ? String(recurso.id).trim() : '',
      nombre: texto(recurso.name),
      formato: texto(recurso.format),
      url: texto(recurso.url),
      cargado: modificado === null ? null : modificado.slice(0, 10),
      modificado,
      columnas: columnasDe(recurso.attributesDescription)
    };
  }).filter((recurso) => recurso.id !== '' && recurso.url !== '');
  return { name: texto(paquete.name), etiquetas, grupos, recursos };
};

// Un paquete guardado (ya recortado), revisado campo por campo: lo de la base también se lee con cuidado. Un `modificado` que
// falta (un catálogo guardado antes) o no tiene la forma de una hora va en null
const paqueteGuardado = (paquete) => {
  if (!esObjeto(paquete) || texto(paquete.name) === '') return null;
  return {
    name: texto(paquete.name),
    etiquetas: textos(paquete.etiquetas),
    grupos: textos(paquete.grupos),
    recursos: (Array.isArray(paquete.recursos) ? paquete.recursos : []).filter(esObjeto).map((recurso) => ({
      id: texto(recurso.id),
      nombre: texto(recurso.nombre),
      formato: texto(recurso.formato),
      url: texto(recurso.url),
      cargado: esFechaIso(recurso.cargado) ? recurso.cargado : null,
      modificado: esHora(recurso.modificado) ? recurso.modificado : null,
      columnas: textos(recurso.columnas).slice(0, TOPE_DE_COLUMNAS)
    })).filter((recurso) => recurso.id !== '' && recurso.url !== '')
  };
};

// La respuesta del portal, leída hasta TOPE_DEL_CATALOGO bytes y con su tiempo límite para todo el pedido. Sin seguir
// redirecciones (Ruling 66): como al bajar un archivo, el pedido no sale de la base del portal; una redirección es una falla
const leerDelPortal = async (url, pedir) => {
  const senal = AbortSignal.timeout(TIEMPO_DEL_CATALOGO);
  const respuesta = await pedir(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'RPAD-MCR Datito' }, redirect: 'error', signal: senal
  });
  if (!respuesta.ok) {
    respuesta.body?.cancel().catch(() => {});
    throw new Error(`El portal respondió ${respuesta.status}`);
  }
  const declarado = Number(respuesta.headers.get('content-length'));
  if (Number.isFinite(declarado) && declarado > TOPE_DEL_CATALOGO) {
    respuesta.body?.cancel().catch(() => {});
    throw new Error('El catálogo del portal pasa el tope');
  }
  if (!respuesta.body) return null;
  const lector = respuesta.body.getReader();
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > TOPE_DEL_CATALOGO) {
      lector.cancel().catch(() => {});
      throw new Error('El catálogo del portal pasa el tope');
    }
    partes.push(value);
  }
  return JSON.parse(Buffer.concat(partes, total).toString('utf8'));
};

// Lee el catálogo del portal y lo guarda. Una respuesta sin la forma de CKAN, o con 0 paquetes, es una falla (Ruling 28): tira
// sin tocar lo guardado
const leerYGuardar = async ({ ahora, base, pedir }) => {
  const raiz = base.endsWith('/') ? base : `${base}/`;
  const url = new URL('api/3/action/package_search?rows=1000', raiz).href;
  const datos = await leerDelPortal(url, pedir);
  const resultados = esObjeto(datos) && datos.success === true && esObjeto(datos.result) && Array.isArray(datos.result.results)
    ? datos.result.results : null;
  if (resultados === null) throw new Error('El portal no devolvió un catálogo');
  const paquetes = resultados.map(recortarPaquete).filter((paquete) => paquete !== null);
  if (paquetes.length === 0) throw new Error('El portal no devolvió ningún dataset');
  await guardarCatalogo(paquetes, ahora);
  return paquetes;
};

// La última falla del portal en este proceso (un `ahora`), para no volver a probar enseguida
let ultimaFalla = null;

// Los segundos de un 'AAAA-MM-DD HH:MM:SS', como cuenta de calendario (el texto se lee como UTC: no mira el reloj ni la zona
// de la máquina)
const segundosDe = (ahora) => Date.parse(`${ahora.replace(' ', 'T')}Z`) / 1000;
const fallaReciente = (ahora) => {
  if (ultimaFalla === null) return false;
  const pasaron = segundosDe(ahora) - segundosDe(ultimaFalla);
  return pasaron >= 0 && pasaron < ESPERA_TRAS_UNA_FALLA;
};

// Los datasets activos del RPAD, con lo que el catálogo necesita
const datasetsDelRpad = async (hoy) => {
  const [filas] = await pool.query(
    `SELECT d.id, d.titulo, d.descripcion, d.url_dataset, d.tipo_gestion,
            a.nombre AS area, a.area_superior, tp.nombre AS tema_principal, ts.nombre AS tema_secundario, f.meses,
            DATE_FORMAT(d.ultima_actualizacion, '%Y-%m-%d') AS ultima_actualizacion,
            DATE_FORMAT(d.datos_al, '%Y-%m-%d') AS datos_al,
            DATE_FORMAT(d.proxima_actualizacion, '%Y-%m-%d') AS proxima_actualizacion
     FROM datasets d
     LEFT JOIN areas a ON a.id = d.area_id
     LEFT JOIN temas tp ON tp.id = d.tema_principal_id
     LEFT JOIN temas ts ON ts.id = d.tema_secundario_id
     LEFT JOIN frecuencias f ON f.id = d.frecuencia_id
     WHERE d.activo = TRUE
     ORDER BY d.id`
  );
  const fecha = (valor) => (esFechaIso(valor) ? valor : null);
  return filas.map((fila) => ({
    id: Number(fila.id),
    slug: slugDe(fila.url_dataset),
    titulo: fila.titulo,
    descripcion: fila.descripcion ?? '',
    area: fila.area ?? null,
    area_superior: fila.area_superior ?? null,
    estado: estadoDelDataset({
      proxima: fecha(fila.proxima_actualizacion), meses: fila.meses ?? null, tipoGestion: fila.tipo_gestion, hoy
    }).estado,
    temas: [fila.tema_principal, fila.tema_secundario].filter((tema) => typeof tema === 'string' && tema !== ''),
    ultima_actualizacion: fecha(fila.ultima_actualizacion),
    datos_al: fecha(fila.datos_al),
    proxima_actualizacion: fecha(fila.proxima_actualizacion),
    url_portal: typeof fila.url_dataset === 'string' && fila.url_dataset.trim() !== '' ? fila.url_dataset.trim() : null
  }));
};

/** Si un dataset existe y está activo (el alcance del detalle: si no, 404). */
export const datasetActivo = async (id) => {
  const [filas] = await pool.query('SELECT 1 AS si FROM datasets WHERE id = ? AND activo = TRUE', [id]);
  return filas.length > 0;
};

/**
 * Un archivo del catálogo guardado, para el voto de «¿Te sirvió?» (spec 2026-12-03-datito-mejoras-entrega-1, sección 6): el
 * recurso `recursoId` del dataset `datasetId`, `{ nombre, formato, url }`, o null si el dataset no existe, está dado de baja o
 * no tiene una URL del portal (como en el catálogo de Datito), si su paquete no está guardado o si no tiene ese recurso.
 * Lee solo la base (el `url_dataset` del dataset, su slug y la fila de `datito_catalogo`): nunca pide nada al portal ni arma el
 * catálogo entero.
 */
export const archivoGuardado = async (datasetId, recursoId) => {
  if (!Number.isSafeInteger(datasetId) || datasetId <= 0 || typeof recursoId !== 'string' || recursoId === '') return null;
  const [[dataset]] = await pool.query('SELECT url_dataset FROM datasets WHERE id = ? AND activo = TRUE', [datasetId]);
  const slug = slugDe(dataset?.url_dataset);
  if (slug === null) return null;
  // La clave de datito_catalogo no distingue mayúsculas ni tildes: el paquete se confirma como en catalogoDeDatito
  const [filas] = await pool.query('SELECT datos FROM datito_catalogo WHERE slug = ?', [slug]);
  for (const { datos } of filas) {
    let paquete;
    try {
      paquete = paqueteGuardado(JSON.parse(datos));
    } catch {
      continue;
    }
    if (paquete === null || paquete.name.toLowerCase() !== slug) continue;
    const recurso = paquete.recursos.find((r) => r.id === recursoId);
    if (recurso !== undefined) return { nombre: recurso.nombre, formato: recurso.formato, url: recurso.url };
  }
  return null;
};

/**
 * El catálogo de Datito a `ahora` ('AAAA-MM-DD HH:MM:SS' de Argentina): `{ catalogo, indice }`, con `catalogo` los datasets
 * activos del RPAD (`{ id, slug, titulo, descripcion, area, area_superior, estado, temas, ultima_actualizacion, datos_al,
 * proxima_actualizacion, url_portal, etiquetas, grupos, recursos }`, sin etiquetas, grupos ni recursos si su slug no está en el
 * portal; cada recurso, `{ id, nombre, formato, url, cargado, modificado, columnas }`) y `indice` el del buscador. `base` es
 * la del portal; `fetch`, para los tests. Una falla del portal no tira: se usa lo guardado. Una de la base sí.
 */
export const catalogoDeDatito = async ({ ahora, base = basePortal(), fetch: pedir = globalThis.fetch } = {}) => {
  const [datasets, guardado] = await Promise.all([datasetsDelRpad(ahora.slice(0, 10)), leerCatalogoGuardado(ahora)]);
  let paquetes = guardado.paquetes;
  if (guardado.vencido && !fallaReciente(ahora)) {
    try {
      const lectura = await conCandado(CANDADO_DEL_CATALOGO, 0, () => leerYGuardar({ ahora, base, pedir }));
      if (!lectura.ocupado) {
        paquetes = lectura.resultado;
        ultimaFalla = null;
      }
    } catch (error) {
      ultimaFalla = ahora;
      console.error('Datito: no se pudo leer el catálogo del portal; sigue con el guardado.', error?.code ?? '', error?.message ?? '');
    }
  }

  const porSlug = new Map();
  for (const paquete of paquetes.map(paqueteGuardado)) {
    if (paquete !== null) porSlug.set(paquete.name.toLowerCase(), paquete);
  }
  const catalogo = datasets.map((dataset) => {
    const paquete = dataset.slug === null ? undefined : porSlug.get(dataset.slug);
    return {
      ...dataset,
      etiquetas: paquete?.etiquetas ?? [],
      grupos: paquete?.grupos ?? [],
      recursos: paquete?.recursos ?? []
    };
  });
  return { catalogo, indice: armarIndice(catalogo) };
};

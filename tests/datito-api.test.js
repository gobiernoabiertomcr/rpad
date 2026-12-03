// Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, secciones 2, 3, 4, 6, 7 y 10): la API de Datito de punta a
// punta (controllers/datitoController.js, services/datito.js y services/datitoCatalogo.js), contra una base de prueba propia
// (rpad_test_datito_api), la app real, el doble de la API de Anthropic (tests/dobles/anthropic.js) y un portal falso
// (tests/dobles/portal.js).
//
// Ningún test llama a la API real ni al portal real (Ruling 10): todo servidor arranca con ANTHROPIC_API_KEY = 'clave-de-prueba'
// y DATITO_ANTHROPIC_BASE_URL en el doble (el de «sin clave», sin la clave: iniciarServidor la pone vacía, que dotenv no pisa), y
// este proceso pisa las dos variables antes de arrancar nada. ANTHROPIC_BASE_URL apunta a un puerto cerrado: el controlador no
// la lee (Ruling 59). Los datasets, las personas, los archivos y las cifras son inventados.
//
// Tres servidores sobre la misma base: el principal; uno sin la clave; y uno con el portal en un puerto cerrado (el portal que
// nunca respondió, del Review Focus). Cada pedido sale de una IP propia (X-Forwarded-For, con trust proxy) para que la barrera
// de 30 pedidos por minuto y el cupo por conexión no crucen tests. Lo que necesita un ahora fijo o un tiempo límite corto (el
// catálogo, el vencimiento de la marca, el tiempo límite del modelo y del archivo) se prueba llamando al servicio.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import { crearBaseDePrueba, iniciarServidor, crearCliente, crearUsuariosPrueba, cerrarDb, query, db } from './helpers.js';
import { iniciarDobleDeAnthropic, CLAVE_DE_PRUEBA, mensaje, errorHttp, despuesDe } from './dobles/anthropic.js';
import { iniciarPortalFalso } from './dobles/portal.js';
import {
  textoDe, vueltaA, firmarRespuesta, gastoEstimado, armarIndice, MENSAJES_DEL_PEDIDO, MENSAJES_DE_LA_CONFIG
} from '../services/datitoReglas.js';
import { ahoraArgentina, hoyArgentina, sumarDias } from '../services/notasDigitalesCalendario.js';
import { crearModelo } from '../services/datitoModelo.js';
import { ArchivoNoLegible } from '../services/datitoArchivos.js';

const NO_DISPONIBLE = Object.freeze({ success: false, codigo: 'no_disponible', error: textoDe('no_disponible') });
const NO_EXISTE_EL_DATASET = Object.freeze({ success: false, error: 'No existe ese dataset.' });
const NO_EXISTE_LA_PREGUNTA = Object.freeze({ success: false, error: 'No existe esa pregunta.' });
const VOTO_RECHAZADO = Object.freeze({ success: false, error: 'Esa respuesta ya no se puede votar.' });
const COLUMNAS_DE_USO = ['preguntas', 'llamadas', 'redactadas', 'errores', 'archivos_no_leidos', 'votos_si', 'tokens_entrada',
  'tokens_salida', 'tokens_cache_escritura', 'tokens_cache_lectura'];
const USO_CERO = Object.freeze(Object.fromEntries(COLUMNAS_DE_USO.map((columna) => [columna, 0])));
const usoCon = (cambios) => ({ ...USO_CERO, ...cambios });
// Lo que cuesta cada llamada en el doble: 1200 de entrada y 80 de salida, con la caché en null (Ruling 31)
const TOKENS = (llamadas) => ({ tokens_entrada: 1200 * llamadas, tokens_salida: 80 * llamadas });

// =====================================================
// Los datos inventados
// =====================================================
const AREAS = Object.freeze({
  pruebas: { nombre: 'Dirección de Pruebas Inventada', superior: 'Secretaría Inventada' },
  movilidad: { nombre: 'Dirección de Movilidad Inventada', superior: null }
});
const FIJOS = Object.freeze({
  directores: {
    titulo: 'Directores generales inventados', area: 'pruebas', slug: 'directores-inventados',
    descripcion: 'Nómina inventada de directoras y directores generales, con su área y su cargo.'
  },
  paradas: {
    titulo: 'Paradas de colectivo inventadas', area: 'movilidad', slug: 'paradas-inventadas',
    descripcion: 'Ubicación inventada de las paradas del transporte urbano.'
  },
  hoteles: { titulo: 'Hoteles inventados', area: 'pruebas', slug: 'hoteles-inventados', descripcion: 'Establecimientos hoteleros inventados.' },
  escuelas: { titulo: 'Escuelas inventadas', area: 'pruebas', slug: 'escuelas-inventadas', descripcion: 'Escuelas inventadas por barrio.' },
  ferias: { titulo: 'Ferias inventadas', area: 'pruebas', slug: 'ferias-inventadas', descripcion: 'Ferias dadas de baja.', activo: 0 },
  presupuesto: { titulo: 'Presupuesto inventado', area: 'pruebas', slug: null, descripcion: 'Gastos inventados, sin enlace al portal.' }
});
const urlDelPortal = (slug) => (slug === null ? null : `https://datos.comodoro.gov.ar/dataset/${slug}`);

const CSV_DIRECTORES = 'nombre,cargo,area,observacion\n'
  + 'Fulana Inventada,Directora General,Plazas Inventadas,Subr.\n'
  + 'Mengano Ficticio,Director General,Veredas Ficticias,\n'
  + 'Zutana Prueba,Directora General,Parques Inventados,Jub.\n';
const FILA_FULANA = ['Fulana Inventada', 'Directora General', 'Plazas Inventadas', 'Subr.'];
const FILA_ZUTANA = ['Zutana Prueba', 'Directora General', 'Parques Inventados', 'Jub.'];
const COLUMNAS_DIRECTORES = ['nombre', 'cargo', 'area', 'observacion'];
const GEOJSON_PARADAS = JSON.stringify({
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { parada: 'Parada Inventada 1', calle: 'Calle Falsa 123' }, geometry: { type: 'Point', coordinates: [1, 2] } },
    { type: 'Feature', properties: { parada: 'Parada Inventada 2', calle: 'Av. Siempreviva 742' }, geometry: { type: 'Point', coordinates: [3, 4] } }
  ]
});

const ARCHIVOS = Object.freeze({
  '/archivos/directores-2026.csv': CSV_DIRECTORES,
  '/archivos/directores-2025.csv': 'nombre,cargo\nPersona Vieja Inventada,Director\n',
  '/archivos/paradas.geojson': GEOJSON_PARADAS,
  '/archivos/paradas-2021.csv': 'parada,calle\nParada Vieja,Calle Falsa 1\n',
  '/archivos/escuelas-grande.csv': Buffer.alloc(3 * 1024 * 1024 + 1, 'a'),
  '/archivos/escuelas-rota.csv': { estado: 500, cuerpo: 'error del portal falso' },
  '/archivos/escuelas.csv': 'escuela,barrio\nEscuela Inventada 1,Barrio Ficticio\n'
});

// Los paquetes del portal falso (package_search de CKAN): uno de más, que no está en el RPAD, y el de un dataset dado de baja.
// Las fechas de CKAN están en UTC: 2026-03-02 01:30 UTC es el 01/03 a las 22:30 en Argentina
const PAQUETES = (url) => [
  {
    name: 'directores-inventados', title: 'Directores', tags: [{ name: 'funcionarios', display_name: 'funcionarios' }],
    groups: [{ name: 'gobierno', title: 'Gobierno inventado' }],
    resources: [
      {
        id: 'rec-dir-2026', name: 'Directores 2026', format: 'CSV', url: `${url}/archivos/directores-2026.csv`,
        created: '2026-03-02T01:30:00.000000', last_modified: null,
        attributesDescription: JSON.stringify(COLUMNAS_DIRECTORES.map((title) => ({ title, description: 'Inventada.', type: 'string' })))
      },
      {
        id: 'rec-dir-2025', name: 'Directores 2025', format: 'CSV', url: `${url}/archivos/directores-2025.csv`,
        created: '2025-03-01T12:00:00.000000', attributesDescription: '[]'
      },
      { id: 'rec-dir-pdf', name: 'Organigrama', format: 'PDF', url: `${url}/archivos/organigrama.pdf`, created: '2026-06-01T12:00:00' }
    ]
  },
  {
    name: 'paradas-inventadas', tags: [{ name: 'paradas', display_name: 'paradas' }], groups: [],
    resources: [
      { id: 'rec-par-geo', name: 'Paradas 2026', format: 'GeoJSON', url: `${url}/archivos/paradas.geojson`, created: '2026-05-01T12:00:00' },
      { id: 'rec-par-csv', name: 'Paradas 2021', format: 'CSV', url: `${url}/archivos/paradas-2021.csv`, created: '2021-05-01T12:00:00' }
    ]
  },
  {
    name: 'hoteles-inventados', tags: [], groups: [],
    resources: [{ id: 'rec-hot-pdf', name: 'Hoteles', format: 'PDF', url: `${url}/archivos/hoteles.pdf`, created: '2026-01-01T12:00:00' }]
  },
  {
    name: 'escuelas-inventadas', tags: [], groups: [],
    resources: [
      { id: 'rec-esc-grande', name: 'Escuelas grande', format: 'CSV', url: `${url}/archivos/escuelas-grande.csv`, created: '2026-09-01T12:00:00' },
      { id: 'rec-esc-rota', name: 'Escuelas rota', format: 'CSV', url: `${url}/archivos/escuelas-rota.csv`, created: '2026-08-01T12:00:00' },
      { id: 'rec-esc-ok', name: 'Escuelas 2026', format: 'CSV', url: `${url}/archivos/escuelas.csv`, created: '2026-01-01T12:00:00' },
      { id: 'rec-esc-sin-nombre', name: '', format: 'CSV', url: `${url}/archivos/escuelas-rota.csv`, created: '2025-01-01T12:00:00' }
    ]
  },
  {
    name: 'ferias-inventadas', tags: [], groups: [],
    resources: [{ id: 'rec-fer', name: 'Ferias', format: 'CSV', url: `${url}/archivos/ferias.csv`, created: '2026-01-01T12:00:00' }]
  },
  { name: 'solo-en-el-portal', tags: [], groups: [], resources: [] }
];

const SALIDA_REDACTAR = Object.freeze({ texto: 'La directora general de Plazas Inventadas es Fulana Inventada («Subr.»).', filas: [0] });
const PREGUNTA_DIRECTORA = '¿Quién es la directora general de Plazas Inventadas?';

let base, dbReal, doble, portal, servidor, sinClave, sinPortal, api, apiSinClave, apiSinPortal, usuarios;
let datos, servicio, catalogo, archivosDelPortal, pool;
const D = {};

// Un puerto donde no escucha nada: el portal que nunca respondió
const puertoCerrado = () => new Promise((resolver, rechazar) => {
  const sonda = net.createServer();
  sonda.once('error', rechazar);
  sonda.listen(0, '127.0.0.1', () => {
    const { port } = sonda.address();
    sonda.close(() => resolver(port));
  });
});

before(async () => {
  dbReal = process.env.DB_NAME;
  base = await crearBaseDePrueba('rpad_test_datito_api');
  process.env.DB_NAME = base.nombre;
  doble = await iniciarDobleDeAnthropic();
  // Este proceso nunca usa la clave del .env: la pisa antes de arrancar nada (Ruling 10)
  process.env.ANTHROPIC_API_KEY = CLAVE_DE_PRUEBA;
  process.env.DATITO_ANTHROPIC_BASE_URL = doble.url;
  portal = await iniciarPortalFalso({ paquetes: PAQUETES, archivos: ARCHIVOS });
  const comun = {
    DB_NAME: base.nombre, ANTHROPIC_API_KEY: CLAVE_DE_PRUEBA, DATITO_ANTHROPIC_BASE_URL: doble.url, DATITO_PORTAL_URL: portal.url,
    // La que ponen algunas herramientas en el entorno: si el controlador o el SDK la leyeran, ninguna pregunta llegaría al doble
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${await puertoCerrado()}`
  };
  // Sin la clave: iniciarServidor no pasa la de este proceso ni la del .env (Ruling 68)
  const { ANTHROPIC_API_KEY: _clave, ...sinLaClave } = comun;
  [servidor, sinClave, sinPortal] = await Promise.all([
    iniciarServidor({ env: comun }),
    iniciarServidor({ env: sinLaClave }),
    iniciarServidor({ env: { ...comun, DATITO_PORTAL_URL: `http://127.0.0.1:${await puertoCerrado()}` } })
  ]);
  api = crearCliente(servidor.url);
  apiSinClave = crearCliente(sinClave.url);
  apiSinPortal = crearCliente(sinPortal.url);
  usuarios = await crearUsuariosPrueba(api, {
    admin: 'admin', editor: 'editor', superadmin: 'superadmin', lector: 'lector', colaborador: 'colaborador'
  });

  const areaId = {};
  for (const [clave, { nombre, superior }] of Object.entries(AREAS)) {
    areaId[clave] = (await query('INSERT INTO areas (nombre, area_superior) VALUES (?, ?)', [nombre, superior])).insertId;
  }
  for (const [clave, fijo] of Object.entries(FIJOS)) {
    D[clave] = (await query(
      `INSERT INTO datasets (titulo, descripcion, area_id, frecuencia_id, ultima_actualizacion, datos_al, proxima_actualizacion,
         tema_principal_id, url_dataset, activo)
       VALUES (?, ?, ?, 1, '2026-03-01', '2026-02-28', '2030-12-31', 1, ?, ?)`,
      [fijo.titulo, fijo.descripcion, areaId[fijo.area], urlDelPortal(fijo.slug), fijo.activo ?? 1]
    )).insertId;
  }
  // Relleno, sin palabras en común con las preguntas: con pocos datasets ningún puntaje del buscador llega al umbral
  for (let i = 1; i <= 10; i++) {
    await query(
      `INSERT INTO datasets (titulo, descripcion, area_id, frecuencia_id, proxima_actualizacion, tema_principal_id)
       VALUES (?, 'Texto de relleno sin relación con las preguntas.', ?, 1, '2030-12-31', 1)`,
      [`Archivo de relleno ${i}`, areaId.movilidad]
    );
  }

  // Los servicios usan el pool: se importan después de apuntar DB_NAME a la base de prueba
  datos = await import('../services/datitoDatos.js');
  servicio = await import('../services/datito.js');
  catalogo = await import('../services/datitoCatalogo.js');
  archivosDelPortal = await import('../services/datitoArchivos.js');
  pool = (await import('../config/database.js')).default;
});

after(async () => {
  await pool?.end();
  await cerrarDb();
  await Promise.all([servidor?.detener(), sinClave?.detener(), sinPortal?.detener()]);
  await Promise.all([doble?.cerrar(), portal?.cerrar()]);
  if (dbReal === undefined) delete process.env.DB_NAME;
  else process.env.DB_NAME = dbReal;
  await base?.borrar();
});

beforeEach(async () => {
  for (const tabla of ['datito_cupos', 'datito_uso', 'datito_fallidas', 'datito_mostrados', 'datito_archivos', 'datito_catalogo']) {
    await query(`DELETE FROM ${tabla}`);
  }
  // Publico, con los límites por defecto, sin catálogo leído y con la limpieza recién hecha (no corre en el medio de un test)
  await query(
    `UPDATE datito_config SET estado = 'publico', limite_persona_hora = 10, limite_conexion_hora = 60, limite_sitio_dia = 500,
       catalogo_at = NULL, cambiado_por = NULL, cambiado_at = NULL, limpieza_at = ? WHERE id = 1`,
    [ahoraArgentina()]
  );
  doble.pedidos.length = 0;
  doble.responder(() => errorHttp(500, 'api_error', 'Este test no preparó una respuesta.'));
  portal.pedidos.length = 0;
  portal.cambiar({ paquetes: PAQUETES, archivos: ARCHIVOS });
  // Las tablas y los archivos fallidos que recuerda este proceso (los de responderPregunta, con un ahora fijo)
  servicio.olvidarLecturas();
});

// =====================================================
// Ayudas
// =====================================================
let ips = 0;
const otraIp = () => { ips += 1; return `10.77.${Math.floor(ips / 250)}.${(ips % 250) + 1}`; };
const nuevaPersona = () => crypto.randomBytes(16).toString('hex');

const preguntar = (cuerpo, { cliente = api, token, ip = otraIp() } = {}) => cliente.post(
  '/datito/preguntar', { persona: nuevaPersona(), ...cuerpo }, { token, headers: { 'X-Forwarded-For': ip } }
);
const votar = (cuerpo) => api.post('/datito/sirvio', cuerpo, { headers: { 'X-Forwarded-For': otraIp() } });

// El doble contesta según la llamada: la de elegir lleva el esquema con `tipo`. Cada respuesta es una salida (se manda como
// mensaje), una respuesta ya armada ({ estado, cuerpo }) o una función del pedido que devuelve una de las dos
const esElegir = (pedido) => Boolean(pedido.output_config?.format?.schema?.required?.includes('tipo'));
const responder = ({ elegir, redactar = SALIDA_REDACTAR }) => doble.responder((pedido) => {
  const preparada = esElegir(pedido) ? elegir : redactar;
  const valor = typeof preparada === 'function' ? preparada(pedido) : preparada;
  return valor !== null && typeof valor === 'object' && Object.hasOwn(valor, 'estado') ? valor : mensaje(valor);
});
const eleccion = (cambios) => ({ tipo: 'filas', dataset_id: D.directores, recurso_id: null, buscar: [], usa_memoria: false, ...cambios });

// Lo que llegó al doble: el mensaje del usuario y lo que va entre cada etiqueta
const contenido = (pedido) => {
  const { content } = pedido.messages[0];
  return typeof content === 'string' ? content : content.map((bloque) => bloque.text).join('');
};
const entre = (pedido, etiqueta) => contenido(pedido).match(new RegExp(`<${etiqueta}>\\n([\\s\\S]*?)\\n</${etiqueta}>`))[1];
const renglonesDe = (pedido, etiqueta) => entre(pedido, etiqueta).split('\n').filter((renglon) => renglon !== '').map((r) => JSON.parse(r));
const datoDe = (pedido, etiqueta) => JSON.parse(entre(pedido, etiqueta));

const usoDeHoy = async () => {
  const [fila] = await query('SELECT * FROM datito_uso WHERE fecha = ?', [hoyArgentina()]);
  return fila === undefined ? null : Object.fromEntries(COLUMNAS_DE_USO.map((columna) => [columna, Number(fila[columna])]));
};
const fallidas = () => query('SELECT pregunta, motivo, dataset_id FROM datito_fallidas ORDER BY id');
const mostrados = async () => (await query('SELECT dataset_id, veces FROM datito_mostrados ORDER BY dataset_id'))
  .map(({ dataset_id, veces }) => ({ dataset_id: Number(dataset_id), veces: Number(veces) }));
const contarCupos = async () => Number((await query("SELECT COUNT(*) AS n FROM datito_cupos WHERE tipo <> 'voto'"))[0].n);

const datasetDe = (clave) => ({
  id: D[clave], titulo: FIJOS[clave].titulo, area: AREAS[FIJOS[clave].area].nombre, area_superior: AREAS[FIJOS[clave].area].superior,
  estado: 'actualizado', ultima_actualizacion: '2026-03-01', url_portal: urlDelPortal(FIJOS[clave].slug),
  url_ficha: `dataset.html?id=${D[clave]}`
});
const parecidoDe = (clave) => ({
  id: D[clave], titulo: FIJOS[clave].titulo, area: AREAS[FIJOS[clave].area].nombre, url_portal: urlDelPortal(FIJOS[clave].slug),
  url_ficha: `dataset.html?id=${D[clave]}`
});
const archivoDe = (nombre, formato, cargado, ruta) => ({ nombre, formato, cargado, url: `${portal.url}${ruta}` });
const ARCHIVO_DIRECTORES = () => archivoDe('Directores 2026', 'CSV', '2026-03-01', '/archivos/directores-2026.csv');

// La respuesta sin la marca ni la hora de vuelta (que dependen del reloj): las dos se controlan aparte
const MARCA = /^[A-Za-z0-9_-]+\.[0-9a-f]{64}$/;
const horas = () => vueltaA(ahoraArgentina());
const sinReloj = (data, horasPosibles) => {
  const { respuesta_id: respuestaId, cupo, ...resto } = data;
  assert.ok(respuestaId === null || MARCA.test(respuestaId), String(respuestaId));
  assert.ok(horasPosibles.includes(cupo.vuelve_a), cupo.vuelve_a);
  return { ...resto, cupo: { quedan: cupo.quedan, limite: cupo.limite, aviso: cupo.aviso } };
};
// Los textos que acompañan a una respuesta, cuando no va ninguno (Ruling 40)
const SIN_TEXTOS = Object.freeze({ publicar: null, parecidos: null, soltar: null });
// Pregunta y devuelve la respuesta, con las horas de vuelta posibles (antes y después del pedido)
const preguntarYLeer = async (cuerpo, opciones) => {
  const antes = horas();
  const res = await preguntar(cuerpo, opciones);
  return { res, horas: [antes, horas()] };
};

// =====================================================
// Las preguntas
// =====================================================
describe('una pregunta con filas', () => {
  it('el dataset, el archivo y las filas los pone el servidor; el modelo solo elige y redacta', async () => {
    responder({ elegir: eleccion({ buscar: ['plazas inventadas'] }) });
    const { res, horas: posibles } = await preguntarYLeer({ pregunta: PREGUNTA_DIRECTORA });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.success, true);
    assert.deepEqual(sinReloj(res.body.data, posibles), {
      tipo: 'filas', texto: SALIDA_REDACTAR.texto, redactado_por_ia: true, sigue_con: null,
      dataset: datasetDe('directores'), archivo: ARCHIVO_DIRECTORES(),
      filas: { columnas: COLUMNAS_DIRECTORES, filas: [FILA_FULANA] }, parecidos: [], textos: SIN_TEXTOS,
      cupo: { quedan: 9, limite: 10, aviso: null }
    });
    assert.match(res.body.data.respuesta_id, MARCA);

    // Las dos llamadas. A elegir, los candidatos recortados a lo de la spec 2.3, paso 5 (Ruling 34), sin el área: solo los
    // archivos legibles, con las columnas cuando se conocen
    assert.equal(doble.pedidos.length, 2);
    const [elegir, redactar] = doble.pedidos;
    assert.equal(datoDe(elegir, 'pregunta'), PREGUNTA_DIRECTORA);
    const candidatos = renglonesDe(elegir, 'candidatos');
    assert.deepEqual(candidatos[0], {
      id: D.directores, titulo: FIJOS.directores.titulo, descripcion: FIJOS.directores.descripcion, etiquetas: ['funcionarios'],
      archivos: [
        { id: 'rec-dir-2026', nombre: 'Directores 2026', formato: 'CSV', cargado: '2026-03-01', columnas: COLUMNAS_DIRECTORES },
        { id: 'rec-dir-2025', nombre: 'Directores 2025', formato: 'CSV', cargado: '2025-03-01' }
      ]
    });
    // Sin el área que lo publica: el modelo la tomaba por el tema del dataset (docs/temas/datito.md)
    for (const candidato of candidatos) {
      assert.deepEqual(Object.keys(candidato).sort(), ['archivos', 'descripcion', 'etiquetas', 'id', 'titulo']);
    }
    // A redactar, el dataset con su descripción y el estado en texto (Ruling 37), el archivo leído y las filas encontradas
    assert.deepEqual(datoDe(redactar, 'dataset'), {
      titulo: FIJOS.directores.titulo, descripcion: FIJOS.directores.descripcion, area: AREAS.pruebas.nombre,
      cargado_en_el_portal: '2026-03-01', datos_al: '2026-02-28', proxima_actualizacion: '2030-12-31', estado: 'Actualizado'
    });
    assert.deepEqual(datoDe(redactar, 'archivo'), { nombre: 'Directores 2026', cargado: '2026-03-01' });
    assert.deepEqual(datoDe(redactar, 'columnas'), COLUMNAS_DIRECTORES);
    assert.deepEqual(renglonesDe(redactar, 'filas'), [{ n: 0, valores: FILA_FULANA }]);

    // En la base: el uso con los tokens del doble, el dataset mostrado, la caché del archivo y el catálogo; nada en lo que falló
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 2, redactadas: 1, ...TOKENS(2) }));
    assert.deepEqual(await mostrados(), [{ dataset_id: D.directores, veces: 1 }]);
    assert.deepEqual(await fallidas(), []);
    assert.deepEqual((await query('SELECT recurso_id FROM datito_archivos')).map((f) => f.recurso_id), ['rec-dir-2026']);
    assert.equal(Number((await query('SELECT COUNT(*) AS n FROM datito_catalogo'))[0].n), 6, 'los seis paquetes del portal');
  });

  it('la segunda pregunta no vuelve a pedir el catálogo ni el archivo: los toma de la base', async () => {
    responder({ elegir: eleccion({ buscar: ['parques inventados'] }), redactar: { texto: 'Es Zutana Prueba («Jub.»).', filas: [0] } });
    assert.equal((await preguntar({ pregunta: PREGUNTA_DIRECTORA })).status, 200);
    const segunda = await preguntar({ pregunta: '¿Quién es la directora general de Parques Inventados?' });
    assert.equal(segunda.status, 200, JSON.stringify(segunda.body));
    assert.deepEqual(segunda.body.data.filas, { columnas: COLUMNAS_DIRECTORES, filas: [FILA_ZUTANA] });
    assert.equal(portal.pedidos.filter((ruta) => ruta.startsWith('/api/3/action/package_search')).length, 1);
    assert.deepEqual(portal.pedidos.filter((ruta) => ruta.startsWith('/archivos/')), ['/archivos/directores-2026.csv']);
    assert.equal(portal.pedidos[0], '/api/3/action/package_search?rows=1000');
  });

  it('una repregunta encuentra el dataset de la memoria aunque el buscador no lo traiga, y dice «Sigo con»', async () => {
    responder({
      elegir: eleccion({ buscar: ['parques inventados'], usa_memoria: true }),
      redactar: { texto: 'La de Parques Inventados es Zutana Prueba («Jub.»).', filas: [0] }
    });
    const memoria = [{ pregunta: PREGUNTA_DIRECTORA, respuesta: SALIDA_REDACTAR.texto, dataset_id: D.directores }];
    const res = await preguntar({ pregunta: '¿Y la de Parques?', memoria });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.tipo, 'filas');
    assert.equal(res.body.data.sigue_con, FIJOS.directores.titulo);
    assert.deepEqual(res.body.data.filas, { columnas: COLUMNAS_DIRECTORES, filas: [FILA_ZUTANA] });
    const [elegir, redactar] = doble.pedidos;
    assert.equal(renglonesDe(elegir, 'candidatos')[0].id, D.directores, 'el de la memoria va primero');
    // Cada turno, con el título de su dataset, del catálogo (Ruling 57)
    const conTitulo = [{ ...memoria[0], dataset_titulo: FIJOS.directores.titulo }];
    assert.deepEqual(renglonesDe(elegir, 'memoria'), conTitulo);
    assert.deepEqual(renglonesDe(redactar, 'memoria'), conTitulo);
  });

  it('la memoria va al modelo de la más vieja a la más nueva, con el título del dataset de cada turno solo si existe (Ruling 57)', async () => {
    responder({ elegir: eleccion({ tipo: 'sin_contexto', dataset_id: null }) });
    const memoria = [
      { pregunta: '¿Dónde están las paradas?', respuesta: 'En el dataset de paradas.', dataset_id: D.paradas },
      { pregunta: 'Hola', respuesta: textoDe('fuera_de_tema'), dataset_id: null },
      { pregunta: '¿Y las ferias?', respuesta: 'Están en un dataset dado de baja.', dataset_id: D.ferias }
    ];
    const res = await preguntar({ pregunta: '¿Y el otro?', memoria });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(renglonesDe(doble.pedidos[0], 'memoria'), [
      { ...memoria[0], dataset_titulo: FIJOS.paradas.titulo }, memoria[1], memoria[2]
    ]);
  });

  it('«Sigo con» solo si el dataset es de la memoria: con usa_memoria y otro dataset, null', async () => {
    responder({ elegir: eleccion({ buscar: ['plazas inventadas'], usa_memoria: true }) });
    const memoria = [{ pregunta: '¿Dónde están las paradas?', respuesta: 'En el dataset de paradas.', dataset_id: D.paradas }];
    const res = await preguntar({ pregunta: PREGUNTA_DIRECTORA, memoria });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(renglonesDe(doble.pedidos[0], 'candidatos').map((c) => c.id), [D.paradas, D.directores]);
    assert.equal(res.body.data.tipo, 'filas');
    assert.equal(res.body.data.sigue_con, null);
  });

  it('sin filas encontradas, la frase lo dice: se guarda como sin_filas, con el dataset', async () => {
    responder({ elegir: eleccion({ buscar: ['nadie inventado'] }), redactar: { texto: 'No encontré esa persona en el archivo.', filas: [] } });
    const res = await preguntar({ pregunta: '¿Quién dirige Nadie Inventado?', dataset_id: D.directores });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.tipo, 'filas');
    assert.equal(res.body.data.filas, null);
    assert.deepEqual(res.body.data.archivo, ARCHIVO_DIRECTORES());
    assert.deepEqual(renglonesDe(doble.pedidos[1], 'filas'), []);
    assert.deepEqual(await fallidas(), [{ pregunta: '¿Quién dirige Nadie Inventado?', motivo: 'sin_filas', dataset_id: D.directores }]);
  });
});

describe('el archivo que no se puede leer', () => {
  const casos = [
    ['es más grande que el tope', 'rec-esc-grande', 'Escuelas grande'],
    ['el portal da un error', 'rec-esc-rota', 'Escuelas rota']
  ];
  for (const [caso, recurso, nombre] of casos) {
    it(`${caso}: da el dataset con «archivo no legible», sin la llamada 2`, async () => {
      responder({ elegir: eleccion({ dataset_id: D.escuelas, recurso_id: recurso, buscar: ['barrio'] }) });
      const res = await preguntar({ pregunta: '¿Qué escuelas hay en Barrio Ficticio?', dataset_id: D.escuelas });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const { data } = res.body;
      assert.equal(data.tipo, 'dataset');
      assert.equal(data.texto, textoDe('archivo_no_legible', { nombre }));
      assert.equal(data.redactado_por_ia, false);
      assert.deepEqual(data.dataset, datasetDe('escuelas'));
      assert.equal(data.archivo.nombre, nombre);
      assert.equal(data.filas, null);
      assert.equal(doble.pedidos.length, 1);
      assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 1, archivos_no_leidos: 1, ...TOKENS(1) }));
      assert.deepEqual(await fallidas(), [], 'no es una falla del portal');
      assert.deepEqual(await query('SELECT recurso_id FROM datito_archivos'), []);
    });
  }

  it('la lectura está ocupada más de 5 s: también «archivo no legible»', async () => {
    const conexion = await db().getConnection();
    try {
      const [[{ tomado }]] = await conexion.query("SELECT GET_LOCK('rpad_datito_lectura', 0) AS tomado");
      assert.equal(Number(tomado), 1);
      responder({ elegir: eleccion({ dataset_id: D.escuelas, recurso_id: 'rec-esc-ok', buscar: ['barrio'] }) });
      const res = await preguntar({ pregunta: '¿Qué escuelas hay en Barrio Ficticio?', dataset_id: D.escuelas });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.data.texto, textoDe('archivo_no_legible', { nombre: 'Escuelas 2026' }));
      assert.equal(doble.pedidos.length, 1);
      assert.ok(!portal.pedidos.includes('/archivos/escuelas.csv'), 'no se bajó');
    } finally {
      await conexion.query("SELECT RELEASE_LOCK('rpad_datito_lectura')");
      conexion.release();
    }
  });

  it('un archivo sin nombre en el portal se nombra por su formato (Ruling 44)', async () => {
    responder({ elegir: eleccion({ dataset_id: D.escuelas, recurso_id: 'rec-esc-sin-nombre', buscar: ['barrio'] }) });
    const res = await preguntar({ pregunta: '¿Qué escuelas hay en Barrio Ficticio?', dataset_id: D.escuelas });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.texto,
      'No pude abrir el archivo «CSV»: es muy grande o el portal no respondió. Te dejo el enlace para bajarlo.');
  });

  it('con la lectura ocupada, espera un solo pedido por proceso: el de otro archivo responde enseguida (Ruling 43)', async () => {
    // El catálogo ya leído: dos pedidos juntos sin nada guardado lo leerían uno (el otro, con el candado del catálogo ocupado,
    // seguiría sin recursos)
    responder({ elegir: eleccion({ tipo: 'fuera_de_tema', dataset_id: null }) });
    assert.equal((await preguntar({ pregunta: 'Hola' })).status, 200);
    const conexion = await db().getConnection();
    try {
      await conexion.query("SELECT GET_LOCK('rpad_datito_lectura', 0)");
      // Dos archivos distintos: con el mismo, la segunda pregunta espera la lectura de la primera (Ruling 60)
      responder({
        elegir: (pedido) => (renglonesDe(pedido, 'candidatos')[0].id === D.escuelas
          ? eleccion({ dataset_id: D.escuelas, recurso_id: 'rec-esc-ok', buscar: ['barrio'] })
          : eleccion({ dataset_id: D.paradas, recurso_id: 'rec-par-csv', buscar: ['calle'] }))
      });
      const medir = async (pregunta, datasetId) => {
        const desde = Date.now();
        const res = await preguntar({ pregunta, dataset_id: datasetId });
        return { res, ms: Date.now() - desde };
      };
      const [una, otra] = await Promise.all([
        medir('¿Qué escuelas hay en Barrio Ficticio?', D.escuelas), medir('¿Qué paradas hay en Calle Falsa?', D.paradas)
      ]);
      const [rapida, lenta] = una.ms < otra.ms ? [una, otra] : [otra, una];
      assert.ok(rapida.ms < 2500, `la que no espera tardó ${rapida.ms} ms`);
      assert.ok(lenta.ms >= 4500, `la que espera tardó ${lenta.ms} ms`);
      assert.equal(una.res.status, 200, JSON.stringify(una.res.body));
      assert.equal(una.res.body.data.texto, textoDe('archivo_no_legible', { nombre: 'Escuelas 2026' }));
      assert.equal(otra.res.status, 200, JSON.stringify(otra.res.body));
      assert.equal(otra.res.body.data.texto, textoDe('archivo_no_legible', { nombre: 'Paradas 2021' }));
      assert.ok(!portal.pedidos.includes('/archivos/escuelas.csv'));
      assert.ok(!portal.pedidos.includes('/archivos/paradas-2021.csv'));
    } finally {
      await conexion.query("SELECT RELEASE_LOCK('rpad_datito_lectura')");
      conexion.release();
    }
  });

  it('un dataset sin ningún archivo legible: el texto propio, sin archivo (Ruling 11)', async () => {
    responder({ elegir: eleccion({ dataset_id: D.hoteles, buscar: ['centro'] }) });
    const res = await preguntar({ pregunta: '¿Qué hoteles hay en el centro?', dataset_id: D.hoteles });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.equal(data.tipo, 'dataset');
    assert.equal(data.texto, 'Este dataset no tiene un archivo que yo pueda abrir. Te dejo el enlace al portal.');
    assert.deepEqual(data.dataset, datasetDe('hoteles'));
    assert.equal(data.archivo, null);
    assert.equal(doble.pedidos.length, 1);
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 1, archivos_no_leidos: 1, ...TOKENS(1) }));
  });
});

describe('los otros tipos', () => {
  it('no_esta con alcance: «en este dataset», los parecidos de todo el portal y se guarda con ese dataset', async () => {
    responder({ elegir: eleccion({ tipo: 'no_esta', dataset_id: null }) });
    // La pregunta nombra también el dataset del alcance: el buscador lo trae, y no va entre los parecidos
    const { res, horas: posibles } = await preguntarYLeer({
      pregunta: '¿Qué paradas de colectivo usan los directores generales?', dataset_id: D.directores
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(sinReloj(res.body.data, posibles), {
      tipo: 'no_esta', texto: 'No encontré ese dato en este dataset.', redactado_por_ia: false, sigue_con: null, dataset: null,
      archivo: null, filas: null, parecidos: [parecidoDe('paradas')],
      textos: { publicar: null, parecidos: 'Lo más parecido en el portal', soltar: 'Preguntar de cualquier cosa' },
      cupo: { quedan: 9, limite: 10, aviso: null }
    });
    assert.deepEqual(renglonesDe(doble.pedidos[0], 'candidatos').map((c) => c.id), [D.directores], 'con alcance, solo ese');
    assert.deepEqual(await fallidas(), [
      { pregunta: '¿Qué paradas de colectivo usan los directores generales?', motivo: 'no_esta', dataset_id: D.directores }
    ]);
    assert.deepEqual(await mostrados(), []);
  });

  it('no_esta sin alcance: los datos personales se tapan antes del modelo y antes de guardar', async () => {
    responder({ elegir: eleccion({ tipo: 'no_esta', dataset_id: null }) });
    const res = await preguntar({ pregunta: 'Mi DNI es 30.123.456: ¿dónde hay paradas de colectivo?' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.texto, 'No encontré ese dato en el portal.');
    assert.ok(res.body.data.parecidos.length <= 2);
    assert.deepEqual(res.body.data.parecidos[0], parecidoDe('paradas'));
    assert.deepEqual(res.body.data.textos, {
      publicar: '¿Querés que se publique? Contale al equipo de Datos Públicos qué dato te falta.', parecidos: 'Lo más parecido',
      soltar: null
    });
    assert.equal(datoDe(doble.pedidos[0], 'pregunta'), 'Mi DNI es [dato tapado]: ¿dónde hay paradas de colectivo?');
    assert.ok(!JSON.stringify(doble.pedidos).includes('30.123.456'));
    assert.deepEqual(await fallidas(), [
      { pregunta: 'Mi DNI es [dato tapado]: ¿dónde hay paradas de colectivo?', motivo: 'no_esta', dataset_id: null }
    ]);
  });

  it('no_esta sin parecidos: sin el título de los parecidos, con «¿Querés que se publique?»', async () => {
    responder({ elegir: eleccion({ tipo: 'no_esta', dataset_id: null }) });
    const res = await preguntar({ pregunta: '¿Cuántas farmacias de turno hay hoy?' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.data.parecidos, []);
    assert.deepEqual(res.body.data.textos, { publicar: textoDe('publicar'), parecidos: null, soltar: null });
  });

  it('dataset: redacta sin archivo leído y muestra el archivo más nuevo para bajar', async () => {
    responder({
      elegir: eleccion({ tipo: 'dataset', dataset_id: D.paradas }),
      redactar: { texto: 'Las paradas están en el dataset Paradas de colectivo inventadas.', filas: [] }
    });
    const { res, horas: posibles } = await preguntarYLeer({ pregunta: '¿Dónde están las paradas de colectivo?' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(sinReloj(res.body.data, posibles), {
      tipo: 'dataset', texto: 'Las paradas están en el dataset Paradas de colectivo inventadas.', redactado_por_ia: true,
      sigue_con: null, dataset: datasetDe('paradas'), archivo: archivoDe('Paradas 2026', 'GeoJSON', '2026-05-01', '/archivos/paradas.geojson'),
      filas: null, parecidos: [], textos: SIN_TEXTOS, cupo: { quedan: 9, limite: 10, aviso: null }
    });
    assert.equal(datoDe(doble.pedidos[1], 'archivo'), null);
    assert.ok(!portal.pedidos.some((ruta) => ruta.startsWith('/archivos/')), 'no se bajó nada');
    assert.deepEqual(await mostrados(), [{ dataset_id: D.paradas, veces: 1 }]);
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 2, redactadas: 1, ...TOKENS(2) }));
  });

  it('fuera_de_tema: el texto fijo, sin marca para votar y sin guardar la pregunta', async () => {
    responder({ elegir: eleccion({ tipo: 'fuera_de_tema', dataset_id: null }) });
    const res = await preguntar({ pregunta: 'Quiero hacer un reclamo por el bache de mi cuadra.' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.equal(data.tipo, 'fuera_de_tema');
    assert.equal(data.texto, textoDe('fuera_de_tema'));
    assert.equal(data.respuesta_id, null);
    assert.equal(data.dataset, null);
    assert.deepEqual(await fallidas(), []);
    assert.deepEqual(await mostrados(), []);
    assert.equal(doble.pedidos.length, 1);
  });

  it('cuenta: lee el archivo para mostrarlo, el texto fijo y se guarda como cuenta', async () => {
    responder({ elegir: eleccion({ tipo: 'cuenta', buscar: ['directora'] }) });
    const res = await preguntar({ pregunta: '¿Cuántas directoras generales hay?', dataset_id: D.directores });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.equal(data.tipo, 'cuenta');
    assert.equal(data.texto, textoDe('cuenta'));
    assert.equal(data.redactado_por_ia, false);
    assert.deepEqual(data.dataset, datasetDe('directores'));
    assert.deepEqual(data.archivo, ARCHIVO_DIRECTORES());
    assert.equal(data.filas, null);
    assert.ok(portal.pedidos.includes('/archivos/directores-2026.csv'));
    assert.equal(doble.pedidos.length, 1);
    assert.deepEqual(await fallidas(), [{ pregunta: '¿Cuántas directoras generales hay?', motivo: 'cuenta', dataset_id: D.directores }]);
  });

  it('sin_contexto: el texto fijo, sin guardar', async () => {
    responder({ elegir: eleccion({ tipo: 'sin_contexto', dataset_id: null }) });
    const res = await preguntar({ pregunta: '¿Y el de Tránsito?' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.tipo, 'sin_contexto');
    assert.equal(res.body.data.texto, textoDe('sin_contexto'));
    assert.deepEqual(await fallidas(), []);
  });
});

describe('el respaldo', () => {
  it('una elección inválida (un dataset fuera de los candidatos) da el respaldo con hasta 3 candidatos, y suma un error', async () => {
    responder({ elegir: eleccion({ dataset_id: D.hoteles }) });
    const res = await preguntar({ pregunta: PREGUNTA_DIRECTORA });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.equal(data.tipo, 'respaldo');
    assert.equal(data.texto, textoDe('respaldo'));
    assert.equal(data.redactado_por_ia, false);
    assert.equal(data.dataset, null);
    assert.ok(data.parecidos.length >= 1 && data.parecidos.length <= 3);
    assert.deepEqual(data.parecidos[0], parecidoDe('directores'));
    assert.ok(!renglonesDe(doble.pedidos[0], 'candidatos').some((c) => c.id === D.hoteles), 'el elegido no era candidato');
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 1, errores: 1, ...TOKENS(1) }));
  });

  it('un JSON roto del modelo, también', async () => {
    responder({ elegir: mensaje('{"tipo":"filas","dataset_id":') });
    const res = await preguntar({ pregunta: PREGUNTA_DIRECTORA });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.tipo, 'respaldo');
    assert.deepEqual((await usoDeHoy()).errores, 1);
  });

  it('una salida rota en la redacción de un dataset (formato) también da el respaldo, con el elegido primero', async () => {
    responder({ elegir: eleccion({ tipo: 'dataset' }), redactar: mensaje('{"texto": "cortada') });
    const res = await preguntar({ pregunta: '¿Qué paradas de colectivo usan los directores generales?' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.tipo, 'respaldo');
    assert.equal(res.body.data.dataset, null);
    assert.deepEqual(res.body.data.parecidos, [parecidoDe('directores'), parecidoDe('paradas')]);
    assert.deepEqual(res.body.data.textos, SIN_TEXTOS);
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 2, errores: 1, ...TOKENS(2) }));
    assert.deepEqual(await mostrados(), [], 'el respaldo no cuenta como mostrado');
  });

  it('una redacción inválida (una fila que no existe) da el respaldo con el dataset elegido primero', async () => {
    // El buscador trae primero las paradas: el elegido (los directores) igual va primero
    responder({ elegir: eleccion({ buscar: ['directora'] }), redactar: { texto: 'Es Fulana.', filas: [7] } });
    const res = await preguntar({ pregunta: '¿Qué paradas de colectivo usan los directores generales?' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(renglonesDe(doble.pedidos[0], 'candidatos').map((c) => c.id), [D.paradas, D.directores]);
    assert.equal(res.body.data.tipo, 'respaldo');
    assert.deepEqual(res.body.data.parecidos, [parecidoDe('directores'), parecidoDe('paradas')]);
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 2, errores: 1, ...TOKENS(2) }));
  });
});

describe('las fallas del modelo dan «no disponible» y suman un error', () => {
  const fallas = [
    ['un 500 del proveedor', () => errorHttp(500, 'api_error', 'Falla inventada.'), 0],
    ['el 400 del tope de gasto de la Consola', () => errorHttp(400, 'invalid_request_error',
      'You have reached your specified workspace API usage limits.'), 0],
    ['una negativa (también se cobra)', () => mensaje('', { stop_reason: 'refusal', contenido: [] }), 1]
  ];
  for (const [caso, respuesta, cobradas] of fallas) {
    it(caso, async () => {
      responder({ elegir: respuesta });
      const res = await preguntar({ pregunta: PREGUNTA_DIRECTORA });
      assert.equal(res.status, 503, JSON.stringify(res.body));
      assert.deepEqual(res.body, NO_DISPONIBLE);
      assert.equal(doble.pedidos.length, 1, 'sin reintentos');
      assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 1, errores: 1, ...TOKENS(cobradas) }));
    });
  }
});

describe('un error inesperado', () => {
  it('500 con el cuerpo fijo de «no disponible», y el uso anotado con el error', async () => {
    // Sin la tabla de frecuencias, el catálogo no se puede leer
    await query('RENAME TABLE frecuencias TO frecuencias_apartada');
    try {
      responder({ elegir: eleccion({ tipo: 'fuera_de_tema', dataset_id: null }) });
      const res = await preguntar({ pregunta: PREGUNTA_DIRECTORA });
      assert.equal(res.status, 500);
      assert.deepEqual(res.body, NO_DISPONIBLE);
    } finally {
      await query('RENAME TABLE frecuencias_apartada TO frecuencias');
    }
    assert.equal(doble.pedidos.length, 0);
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, errores: 1 }));
  });
});

describe('un despliegue a medias: el código nuevo sin «Run NPM Install» (Ruling 61)', () => {
  let aMedias;
  before(async () => {
    aMedias = await iniciarServidor({
      env: {
        DB_NAME: base.nombre, ANTHROPIC_API_KEY: CLAVE_DE_PRUEBA, DATITO_ANTHROPIC_BASE_URL: doble.url, DATITO_PORTAL_URL: portal.url,
        NODE_OPTIONS: `--import=${new URL('./dobles/sin-dependencias.js', import.meta.url).href}`
      }
    });
  });
  after(async () => { await aMedias?.detener(); });

  it('sin el SDK, exceljs ni jszip, el RPAD arranca y anda; Datito dice «no disponible» sin contar la pregunta', async () => {
    const cliente = crearCliente(aMedias.url);
    assert.equal((await cliente.get('/areas')).status, 200, 'el resto del RPAD');
    assert.equal((await cliente.get('/datito/estado')).status, 200);
    const res = await preguntar({ pregunta: PREGUNTA_DIRECTORA }, { cliente });
    assert.equal(res.status, 503, JSON.stringify(res.body));
    assert.deepEqual(res.body, NO_DISPONIBLE);
    assert.equal(await contarCupos(), 0, 'sin contar cupo');
    assert.equal(doble.pedidos.length, 0);
    assert.match(aMedias.logs(), /no se pudo cargar el SDK de Anthropic/);
  });
});

describe('cuándo está disponible', () => {
  const ESTADO_PUBLICO = { disponible: true, limites: { persona_hora: 10, conexion_hora: 60, sitio_dia: 500 } };
  const estado = async (cliente, token) => {
    const res = await cliente.get('/datito/estado', { token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.success, true);
    return res.body.data;
  };

  it('apagado: 503 sin llamar al modelo ni contar la pregunta, y /estado dice que no', async () => {
    await query("UPDATE datito_config SET estado = 'apagado' WHERE id = 1");
    const res = await preguntar({ pregunta: PREGUNTA_DIRECTORA });
    assert.equal(res.status, 503);
    assert.deepEqual(res.body, NO_DISPONIBLE);
    assert.equal(doble.pedidos.length, 0);
    assert.equal(await contarCupos(), 0);
    assert.deepEqual(await estado(api), { disponible: false });
    assert.deepEqual(await estado(api, usuarios.admin.token), { disponible: false });
  });

  it('piloto: solo una sesión de administración (también el editor); sin sesión o con un lector, 503', async () => {
    await query("UPDATE datito_config SET estado = 'piloto' WHERE id = 1");
    responder({ elegir: eleccion({ tipo: 'fuera_de_tema', dataset_id: null }) });
    assert.deepEqual((await preguntar({ pregunta: 'Hola' })).body, NO_DISPONIBLE);
    assert.deepEqual((await preguntar({ pregunta: 'Hola' }, { token: usuarios.lector.token })).body, NO_DISPONIBLE);
    assert.deepEqual((await preguntar({ pregunta: 'Hola' }, { token: usuarios.colaborador.token })).body, NO_DISPONIBLE);
    assert.equal(doble.pedidos.length, 0);
    for (const clave of ['admin', 'editor', 'superadmin']) {
      const res = await preguntar({ pregunta: 'Hola' }, { token: usuarios[clave].token });
      assert.equal(res.status, 200, `${clave}: ${JSON.stringify(res.body)}`);
    }
    assert.deepEqual(await estado(api), { disponible: false });
    assert.deepEqual(await estado(api, usuarios.lector.token), { disponible: false });
    assert.deepEqual(await estado(api, usuarios.admin.token), ESTADO_PUBLICO);
  });

  it('publico: para todos, con los límites vigentes en /estado', async () => {
    await query('UPDATE datito_config SET limite_persona_hora = 7 WHERE id = 1');
    assert.deepEqual(await estado(api), { disponible: true, limites: { persona_hora: 7, conexion_hora: 60, sitio_dia: 500 } });
  });

  it('sin la clave de la API: no está para nadie, aunque esté en publico', async () => {
    const res = await preguntar({ pregunta: PREGUNTA_DIRECTORA }, { cliente: apiSinClave, token: usuarios.admin.token });
    assert.equal(res.status, 503);
    assert.deepEqual(res.body, NO_DISPONIBLE);
    assert.equal(doble.pedidos.length, 0);
    assert.deepEqual(await estado(apiSinClave), { disponible: false });
    assert.deepEqual(await estado(apiSinClave, usuarios.admin.token), { disponible: false });
  });
});

describe('el pedido', () => {
  it('un dataset_id que no existe o está dado de baja: 404, sin contar la pregunta', async () => {
    for (const id of [999999, D.ferias]) {
      const res = await preguntar({ pregunta: PREGUNTA_DIRECTORA, dataset_id: id });
      assert.equal(res.status, 404, String(id));
      assert.deepEqual(res.body, NO_EXISTE_EL_DATASET);
    }
    assert.equal(await contarCupos(), 0);
    assert.equal(doble.pedidos.length, 0);
  });

  it('un tipo o un tope mal: 400 con un mensaje fijo, sin llamar al modelo', async () => {
    const turno = { pregunta: 'Algo', respuesta: 'Algo más', dataset_id: null };
    const casos = [
      [{ pregunta: '' }, 'pregunta'],
      [{ pregunta: 'x'.repeat(301) }, 'pregunta'],
      [{ pregunta: 'Hola', memoria: [turno, turno, turno, turno] }, 'memoria'],
      [{ pregunta: 'Hola', dataset_id: String(D.directores) }, 'dataset_id'],
      [{ pregunta: 'Hola', persona: 'no-es-hex' }, 'persona']
    ];
    for (const [cuerpo, campo] of casos) {
      const res = await preguntar(cuerpo);
      assert.equal(res.status, 400, JSON.stringify(cuerpo));
      assert.deepEqual(res.body, { success: false, error: MENSAJES_DEL_PEDIDO[campo], campo });
    }
    assert.equal(doble.pedidos.length, 0);
    assert.equal(await contarCupos(), 0);
  });
});

describe('los tres cupos', () => {
  const FUERA = () => responder({ elegir: eleccion({ tipo: 'fuera_de_tema', dataset_id: null }) });

  it('por persona: 429 con vuelve_a, el texto del límite vigente, y la pregunta de más no llega al doble', async () => {
    await query('UPDATE datito_config SET limite_persona_hora = 2 WHERE id = 1');
    FUERA();
    const persona = nuevaPersona();
    const primera = await preguntar({ pregunta: 'Hola', persona });
    assert.deepEqual([primera.body.data.cupo.quedan, primera.body.data.cupo.limite], [1, 2]);
    assert.equal((await preguntar({ pregunta: 'Hola', persona })).body.data.cupo.quedan, 0);
    const antes = horas();
    const res = await preguntar({ pregunta: 'Hola', persona });
    const despues = horas();
    assert.equal(res.status, 429);
    const hora = [antes, despues].includes(res.body.vuelve_a) ? res.body.vuelve_a : antes;
    assert.deepEqual(res.body, {
      success: false, codigo: 'cupo_persona', vuelve_a: hora, error: textoDe('cupo_persona', { limite: 2, hora })
    });
    assert.equal(doble.pedidos.length, 2);
    assert.equal((await usoDeHoy()).preguntas, 2);
  });

  it('por conexión: personas distintas desde la misma IP', async () => {
    await query('UPDATE datito_config SET limite_conexion_hora = 2 WHERE id = 1');
    FUERA();
    const ip = otraIp();
    for (let i = 0; i < 2; i++) assert.equal((await preguntar({ pregunta: 'Hola' }, { ip })).status, 200);
    const res = await preguntar({ pregunta: 'Hola' }, { ip });
    assert.equal(res.status, 429);
    assert.equal(res.body.codigo, 'cupo_conexion');
    assert.equal(res.body.error, textoDe('cupo_conexion', { hora: res.body.vuelve_a }));
    assert.match(res.body.vuelve_a, /^[0-9]{2}:00$/);
    assert.equal(doble.pedidos.length, 2);
  });

  it('por conexión, una IPv6 cuenta por su /56: dos direcciones de la misma red comparten el cupo (Ruling 42)', async () => {
    await query('UPDATE datito_config SET limite_conexion_hora = 2 WHERE id = 1');
    FUERA();
    assert.equal((await preguntar({ pregunta: 'Hola' }, { ip: '2001:db8:77:100::1' })).status, 200);
    assert.equal((await preguntar({ pregunta: 'Hola' }, { ip: '2001:db8:77:1ff::2' })).status, 200);
    const res = await preguntar({ pregunta: 'Hola' }, { ip: '2001:db8:77:1aa::3' });
    assert.equal(res.status, 429);
    assert.equal(res.body.codigo, 'cupo_conexion');
    assert.equal((await preguntar({ pregunta: 'Hola' }, { ip: '2001:db8:77:200::1' })).status, 200, 'otra /56');
  });

  it('con la persona y el sitio llenos, responde el del sitio (Ruling 44)', async () => {
    await query('UPDATE datito_config SET limite_persona_hora = 1, limite_sitio_dia = 1 WHERE id = 1');
    FUERA();
    const persona = nuevaPersona();
    assert.equal((await preguntar({ pregunta: 'Hola', persona })).status, 200);
    const res = await preguntar({ pregunta: 'Hola', persona });
    assert.equal(res.status, 429);
    assert.deepEqual(res.body, { success: false, codigo: 'cupo_sitio', vuelve_a: null, error: textoDe('cupo_sitio') });
  });

  it('en el sitio: 429 sin hora de vuelta', async () => {
    await query('UPDATE datito_config SET limite_sitio_dia = 2 WHERE id = 1');
    FUERA();
    for (let i = 0; i < 2; i++) assert.equal((await preguntar({ pregunta: 'Hola' })).status, 200);
    const res = await preguntar({ pregunta: 'Hola' });
    assert.equal(res.status, 429);
    assert.deepEqual(res.body, { success: false, codigo: 'cupo_sitio', vuelve_a: null, error: textoDe('cupo_sitio') });
    assert.equal(doble.pedidos.length, 2);
  });
});

describe('la barrera en memoria (limiteDatito)', () => {
  it('30 pedidos por minuto por IP entre /preguntar y /sirvio; el siguiente, 429; /estado no pasa por ella', async () => {
    const ip = otraIp();
    const desde = (ruta, otra = ip) => api.post(ruta, {}, { headers: { 'X-Forwarded-For': otra } });
    for (let i = 0; i < 15; i++) {
      assert.equal((await desde('/datito/sirvio')).status, 400);
      assert.equal((await desde('/datito/preguntar')).status, 400);
    }
    const res = await desde('/datito/sirvio');
    assert.equal(res.status, 429);
    assert.deepEqual(res.body, { success: false, error: 'Demasiados pedidos. Probá de nuevo en un minuto.' });
    assert.equal((await desde('/datito/preguntar')).status, 429);
    assert.equal((await desde('/datito/sirvio', otraIp())).status, 400, 'otra IP sigue');
    assert.equal((await api.get('/datito/estado', { headers: { 'X-Forwarded-For': ip } })).status, 200);
    assert.equal(doble.pedidos.length, 0);
  });
});

describe('¿Te sirvió?', () => {
  const PREGUNTA = 'Soy el 20-30123456-3: ¿quién dirige Plazas Inventadas?';
  const unaRespuesta = async () => {
    responder({ elegir: eleccion({ buscar: ['plazas inventadas'] }) });
    const res = await preguntar({ pregunta: PREGUNTA, dataset_id: D.directores });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.tipo, 'filas');
    return res.body.data.respuesta_id;
  };

  it('Sí suma al contador del día; el segundo voto de la misma respuesta no cuenta', async () => {
    const respuestaId = await unaRespuesta();
    const res = await votar({ respuesta_id: respuestaId, pregunta: PREGUNTA, util: true });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, { success: true, data: { contado: true } });
    assert.equal((await usoDeHoy()).votos_si, 1);
    const otra = await votar({ respuesta_id: respuestaId, pregunta: PREGUNTA, util: false });
    assert.deepEqual(otra.body, { success: true, data: { contado: false } });
    assert.equal((await usoDeHoy()).votos_si, 1);
    assert.deepEqual(await fallidas(), []);
  });

  it('No guarda la pregunta tapada como no_sirvio, con el dataset de la marca', async () => {
    const respuestaId = await unaRespuesta();
    const res = await votar({ respuesta_id: respuestaId, pregunta: PREGUNTA, util: false });
    assert.deepEqual(res.body, { success: true, data: { contado: true } });
    assert.deepEqual(await fallidas(), [
      { pregunta: 'Soy el [dato tapado]: ¿quién dirige Plazas Inventadas?', motivo: 'no_sirvio', dataset_id: D.directores }
    ]);
    assert.equal((await usoDeHoy()).votos_si, 0);
  });

  it('sin marca, con una marca ajena o vencida, con otra pregunta o sin util: 400 y nada guardado', async () => {
    const respuestaId = await unaRespuesta();
    const hace3Horas = ahoraArgentina(new Date(Date.now() - 3 * 60 * 60 * 1000));
    const casos = [
      { pregunta: PREGUNTA, util: false },
      { respuesta_id: 'no-es-una-marca', pregunta: PREGUNTA, util: false },
      { respuesta_id: firmarRespuesta({ ahora: ahoraArgentina(), datasetId: D.directores, pregunta: PREGUNTA }, 'otro-secreto'),
        pregunta: PREGUNTA, util: false },
      { respuesta_id: firmarRespuesta({ ahora: hace3Horas, datasetId: D.directores, pregunta: PREGUNTA }, process.env.JWT_SECRET),
        pregunta: PREGUNTA, util: false },
      { respuesta_id: respuestaId, pregunta: 'Otra pregunta que nadie hizo', util: false },
      { respuesta_id: respuestaId, pregunta: PREGUNTA, util: 'no' },
      { respuesta_id: respuestaId, pregunta: PREGUNTA }
    ];
    for (const cuerpo of casos) {
      const res = await votar(cuerpo);
      assert.equal(res.status, 400, JSON.stringify(cuerpo));
      assert.deepEqual(res.body, VOTO_RECHAZADO);
    }
    assert.deepEqual(await fallidas(), []);
    assert.equal(Number((await query("SELECT COUNT(*) AS n FROM datito_cupos WHERE tipo = 'voto'"))[0].n), 0);
    // La marca buena sigue sirviendo
    assert.equal((await votar({ respuesta_id: respuestaId, pregunta: PREGUNTA, util: true })).body.data.contado, true);
  });
});

describe('la configuración', () => {
  const COMPLETA = (cambios = {}) => ({
    estado: 'publico', limites: { persona_hora: 10, conexion_hora: 60, sitio_dia: 500 }, hay_clave: true, cambiado_por: null,
    cambiado_at: null, ...cambios
  });
  const leerConfig = (token = usuarios.admin.token, cliente = api) => cliente.get('/datito/config', { token });
  const primeroDelMesAnterior = (hoy) => {
    const [anio, mes] = hoy.split('-').map(Number);
    return mes === 1 ? `${anio - 1}-12-01` : `${anio}-${String(mes - 1).padStart(2, '0')}-01`;
  };

  it('GET: el estado, los límites, si hay clave (nunca la clave) y el resumen con el gasto estimado', async () => {
    const hoy = hoyArgentina();
    const mes = usoCon({ preguntas: 5, llamadas: 8, redactadas: 3, errores: 1, archivos_no_leidos: 1, votos_si: 2,
      tokens_entrada: 10000, tokens_salida: 2000, tokens_cache_escritura: 100, tokens_cache_lectura: 50 });
    const anterior = usoCon({ preguntas: 2, llamadas: 3, tokens_entrada: 3000, tokens_salida: 500 });
    for (const [fecha, uso] of [[hoy, mes], [primeroDelMesAnterior(hoy), anterior]]) {
      await query(`INSERT INTO datito_uso (fecha, ${COLUMNAS_DE_USO.join(', ')}) VALUES (?, ${COLUMNAS_DE_USO.map(() => '?').join(', ')})`,
        [fecha, ...COLUMNAS_DE_USO.map((columna) => uso[columna])]);
    }
    await query('INSERT INTO datito_mostrados (fecha, dataset_id, veces) VALUES (?, ?, 3), (?, ?, 1)', [hoy, D.directores, hoy, D.paradas]);
    const ahora = ahoraArgentina();
    const sinDataset = (await query("INSERT INTO datito_fallidas (creada_at, pregunta, motivo) VALUES (?, '¿Dónde hay ferias inventadas?', 'no_esta')",
      [ahora])).insertId;
    const conDataset = (await query("INSERT INTO datito_fallidas (creada_at, pregunta, motivo, dataset_id) VALUES (?, '¿Quién es Nadie?', 'sin_filas', ?)",
      [ahora, D.directores])).insertId;

    const res = await leerConfig();
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, {
      success: true,
      data: COMPLETA({
        resumen: {
          mes: { ...mes, gasto: gastoEstimado(mes) },
          mes_anterior: { ...anterior, gasto: gastoEstimado(anterior) },
          mas_consultados: [
            { dataset_id: D.directores, titulo: FIJOS.directores.titulo, veces: 3 },
            { dataset_id: D.paradas, titulo: FIJOS.paradas.titulo, veces: 1 }
          ],
          fallidas: [
            { id: conDataset, creada: ahora, pregunta: '¿Quién es Nadie?', motivo: 'sin_filas', dataset_id: D.directores, titulo: FIJOS.directores.titulo },
            { id: sinDataset, creada: ahora, pregunta: '¿Dónde hay ferias inventadas?', motivo: 'no_esta', dataset_id: null, titulo: null }
          ],
          fallidas_total: 2
        }
      })
    });
    assert.ok(!JSON.stringify(res.body).includes(CLAVE_DE_PRUEBA), 'nunca la clave');
  });

  it('GET sin la clave en el servidor: hay_clave false', async () => {
    const res = await leerConfig(usuarios.admin.token, apiSinClave);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.hay_clave, false);
  });

  it('PUT: cambia el estado y los límites que llegan, y anota quién y cuándo', async () => {
    const res = await api.put('/datito/config', { estado: 'piloto', limites: { persona_hora: 20 } }, { token: usuarios.admin.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { resumen, cambiado_at: cambiadoAt, ...resto } = res.body.data;
    assert.deepEqual(resto, {
      estado: 'piloto', limites: { persona_hora: 20, conexion_hora: 60, sitio_dia: 500 }, hay_clave: true, cambiado_por: 'Test admin'
    });
    assert.match(cambiadoAt, /^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/);
    assert.ok(resumen && typeof resumen === 'object');
    const [fila] = await query('SELECT estado, limite_persona_hora, cambiado_por FROM datito_config WHERE id = 1');
    assert.deepEqual([fila.estado, Number(fila.limite_persona_hora), Number(fila.cambiado_por)], ['piloto', 20, usuarios.admin.id]);
    // El editor también
    const delEditor = await api.put('/datito/config', { limites: { sitio_dia: 1000 } }, { token: usuarios.editor.token });
    assert.equal(delEditor.status, 200);
    assert.equal(delEditor.body.data.cambiado_por, 'Test editor');
    assert.deepEqual(delEditor.body.data.limites, { persona_hora: 20, conexion_hora: 60, sitio_dia: 1000 });
  });

  it('PUT con un valor mal: 400 con su mensaje y su campo, sin escribir', async () => {
    const casos = [
      [{ estado: 'prendido' }, 'estado'],
      [{ limites: { sitio_dia: 0 } }, 'sitio_dia'],
      [{ limites: { persona_hora: 101 } }, 'persona_hora'],
      [{ limites: [] }, 'limites']
    ];
    for (const [cuerpo, campo] of casos) {
      const res = await api.put('/datito/config', cuerpo, { token: usuarios.admin.token });
      assert.equal(res.status, 400, JSON.stringify(cuerpo));
      assert.deepEqual(res.body, { success: false, error: MENSAJES_DE_LA_CONFIG[campo], campo });
    }
    const [fila] = await query('SELECT estado, cambiado_por, cambiado_at FROM datito_config WHERE id = 1');
    assert.deepEqual([fila.estado, fila.cambiado_por, fila.cambiado_at], ['publico', null, null]);
  });

  it('PUT vacío: 200 con la configuración vigente, sin anotar quién ni cuándo (Ruling 12)', async () => {
    const res = await api.put('/datito/config', {}, { token: usuarios.admin.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { resumen, ...resto } = res.body.data;
    assert.deepEqual(resto, COMPLETA());
    const [fila] = await query('SELECT cambiado_por, cambiado_at FROM datito_config WHERE id = 1');
    assert.deepEqual([fila.cambiado_por, fila.cambiado_at], [null, null]);
  });

  it('DELETE de lo que falló: borra; un id inválido o que no existe, 404', async () => {
    const { insertId: id } = await query("INSERT INTO datito_fallidas (creada_at, pregunta, motivo) VALUES (?, 'Algo inventado', 'no_esta')",
      [ahoraArgentina()]);
    const res = await api.delete(`/datito/fallidas/${id}`, { token: usuarios.admin.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, { success: true, data: { id } });
    assert.deepEqual(await fallidas(), []);
    for (const ruta of [`/datito/fallidas/${id}`, '/datito/fallidas/abc', '/datito/fallidas/0', '/datito/fallidas/1.5']) {
      const otra = await api.delete(ruta, { token: usuarios.admin.token });
      assert.equal(otra.status, 404, ruta);
      assert.deepEqual(otra.body, NO_EXISTE_LA_PREGUNTA);
    }
  });

  it('los permisos: el lector y el colaborador 403; sin sesión 401; el superadmin y el editor entran', async () => {
    const rutas = [['GET', '/datito/config'], ['PUT', '/datito/config'], ['DELETE', '/datito/fallidas/1']];
    const pedir = (metodo, ruta, token) => (metodo === 'GET' ? api.get(ruta, { token })
      : metodo === 'PUT' ? api.put(ruta, {}, { token }) : api.delete(ruta, { token }));
    for (const [metodo, ruta] of rutas) {
      assert.equal((await pedir(metodo, ruta, usuarios.lector.token)).status, 403, `${metodo} ${ruta}`);
      assert.equal((await pedir(metodo, ruta, usuarios.colaborador.token)).status, 403, `${metodo} ${ruta}`);
      assert.equal((await pedir(metodo, ruta)).status, 401, `${metodo} ${ruta}`);
    }
    assert.equal((await leerConfig(usuarios.superadmin.token)).status, 200);
    assert.equal((await leerConfig(usuarios.editor.token)).status, 200);
  });
});

describe('la limpieza a demanda', () => {
  it('GET /datito/estado la dispara: borra lo de más de 90 días, los cupos de más de 2 días y la caché vencida', async () => {
    const hoy = hoyArgentina();
    const viejo = `${sumarDias(hoy, -91)} 10:00:00`;
    const reciente = ahoraArgentina();
    await query("INSERT INTO datito_fallidas (creada_at, pregunta, motivo) VALUES (?, 'Vieja', 'no_esta'), (?, 'Nueva', 'no_esta')",
      [viejo, reciente]);
    await query(
      `INSERT INTO datito_cupos (tipo, clave, ventana, cantidad, creado_at) VALUES
         ('persona', 'viejo', '2000-01-01 10', 1, ?), ('persona', 'nuevo', '2000-01-01 11', 1, ?)`,
      [`${sumarDias(hoy, -3)} 10:00:00`, reciente]
    );
    await query(
      "INSERT INTO datito_archivos (recurso_id, url, columnas, filas, bytes, leido_at) VALUES ('viejo', 'u', '[]', '', 0, ?), ('nuevo', 'u', '[]', '', 0, ?)",
      [`${sumarDias(hoy, -2)} 10:00:00`, reciente]
    );
    await query('UPDATE datito_config SET estado = ?, limpieza_at = NULL WHERE id = 1', ['apagado']);

    const res = await api.get('/datito/estado');
    assert.equal(res.status, 200);
    // No se espera para responder: se mira hasta que termine
    let quedan;
    for (let intento = 0; intento < 50; intento++) {
      quedan = {
        fallidas: (await query('SELECT pregunta FROM datito_fallidas')).map((f) => f.pregunta),
        cupos: (await query('SELECT clave FROM datito_cupos')).map((f) => f.clave),
        archivos: (await query('SELECT recurso_id FROM datito_archivos')).map((f) => f.recurso_id)
      };
      if (quedan.fallidas.length === 1 && quedan.cupos.length === 1 && quedan.archivos.length === 1) break;
      await new Promise((resolver) => setTimeout(resolver, 100));
    }
    assert.deepEqual(quedan, { fallidas: ['Nueva'], cupos: ['nuevo'], archivos: ['nuevo'] });
    const [{ limpieza_at: limpiezaAt }] = await query('SELECT limpieza_at FROM datito_config WHERE id = 1');
    assert.notEqual(limpiezaAt, null);
  });
});

describe('el portal que nunca respondió y sin catálogo guardado (Review Focus)', () => {
  it('Datito busca solo con el RPAD y un filas pasa a dataset sin archivo', async () => {
    responder({ elegir: eleccion({ buscar: ['plazas inventadas'] }) });
    const res = await preguntar({ pregunta: PREGUNTA_DIRECTORA }, { cliente: apiSinPortal });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.equal(data.tipo, 'dataset');
    assert.equal(data.texto, textoDe('sin_archivo'));
    assert.deepEqual(data.dataset, datasetDe('directores'));
    assert.equal(data.archivo, null);
    assert.equal(doble.pedidos.length, 1);
    const [elegir] = doble.pedidos;
    assert.deepEqual(renglonesDe(elegir, 'candidatos')[0].archivos, [], 'sin recursos');
    assert.equal(renglonesDe(elegir, 'candidatos')[0].id, D.directores, 'el buscador lo encuentra con los campos del RPAD');
    assert.equal(Number((await query('SELECT COUNT(*) AS n FROM datito_catalogo'))[0].n), 0);
    assert.equal((await query('SELECT catalogo_at FROM datito_config WHERE id = 1'))[0].catalogo_at, null);
  });
});

// =====================================================
// Los servicios, con un ahora fijo
// =====================================================
const AHORA = '2026-11-30 10:00:00';
const SECRETO = 'secreto-de-prueba';
const depsDePrueba = ({ ahora = AHORA, ...cambios } = {}) => ({
  datos,
  catalogo: {
    cargar: () => catalogo.catalogoDeDatito({ ahora, base: portal.url }),
    existe: catalogo.datasetActivo
  },
  archivos: {
    bajar: (url) => archivosDelPortal.bajarArchivo(url, { base: portal.url }),
    leer: archivosDelPortal.leerArchivo
  },
  modelo: crearModelo({ apiKey: CLAVE_DE_PRUEBA, baseURL: doble.url, tiempoLimite: 150 }),
  secreto: SECRETO,
  hayClave: true,
  ...cambios
});
const pedidoDe = (cambios = {}) => ({ pregunta: PREGUNTA_DIRECTORA, memoria: [], datasetId: null, persona: nuevaPersona(), ...cambios });
const usoDel = async (fecha) => {
  const [fila] = await query('SELECT * FROM datito_uso WHERE fecha = ?', [fecha]);
  return fila === undefined ? null : Object.fromEntries(COLUMNAS_DE_USO.map((columna) => [columna, Number(fila[columna])]));
};

describe('responderPregunta, con un ahora fijo', () => {
  it('el tiempo límite del modelo: «no disponible» y un error', async () => {
    responder({ elegir: () => despuesDe(1000, mensaje(eleccion())) });
    const { status, cuerpo } = await servicio.responderPregunta({ pedido: pedidoDe(), esAdmin: false, ip: '192.0.2.1', ahora: AHORA },
      depsDePrueba());
    assert.equal(status, 503);
    assert.deepEqual(cuerpo, NO_DISPONIBLE);
    assert.deepEqual(await usoDel('2026-11-30'), usoCon({ preguntas: 1, llamadas: 1, errores: 1 }));
  });

  it('el tiempo límite al bajar el archivo: «archivo no legible», sin la llamada 2', async () => {
    responder({ elegir: eleccion({ buscar: ['plazas inventadas'] }) });
    const deps = depsDePrueba();
    deps.archivos = { ...deps.archivos, bajar: async () => { throw new ArchivoNoLegible('tiempo'); } };
    const { status, cuerpo } = await servicio.responderPregunta({
      pedido: pedidoDe({ datasetId: D.directores }), esAdmin: false, ip: '192.0.2.2', ahora: AHORA
    }, deps);
    assert.equal(status, 200);
    assert.equal(cuerpo.data.tipo, 'dataset');
    assert.equal(cuerpo.data.texto, textoDe('archivo_no_legible', { nombre: 'Directores 2026' }));
    assert.equal(doble.pedidos.length, 1);
    assert.equal((await usoDel('2026-11-30')).archivos_no_leidos, 1);
  });

  it('un fallo al guardar la caché no rompe la respuesta (Ruling 31)', async () => {
    responder({ elegir: eleccion({ buscar: ['plazas inventadas'] }) });
    const deps = depsDePrueba();
    deps.datos = { ...datos, guardarArchivo: async () => { throw new Error('la caché se cayó'); } };
    const { status, cuerpo } = await servicio.responderPregunta({
      pedido: pedidoDe({ datasetId: D.directores }), esAdmin: false, ip: '192.0.2.3', ahora: AHORA
    }, deps);
    assert.equal(status, 200);
    assert.deepEqual(cuerpo.data.filas, { columnas: COLUMNAS_DIRECTORES, filas: [FILA_FULANA] });
  });

  it('el aviso del cupo: cuando quedan 2 o 1, y con la última, el del límite con la hora de vuelta (Rulings 41 y 46)', async () => {
    responder({ elegir: eleccion({ tipo: 'fuera_de_tema', dataset_id: null }) });
    const avisos = async (veces) => {
      const persona = nuevaPersona();
      const lista = [];
      for (let i = 0; i < veces; i++) {
        const { status, cuerpo } = await servicio.responderPregunta({
          pedido: pedidoDe({ persona }), esAdmin: false, ip: '192.0.2.10', ahora: AHORA
        }, depsDePrueba());
        assert.equal(status, 200);
        lista.push(cuerpo.data.cupo.aviso);
      }
      return lista;
    };
    // AHORA es 2026-11-30 10:00:00: el cupo vuelve a las 11:00
    assert.deepEqual(await avisos(10), [null, null, null, null, null, null, null,
      'Te quedan 2 preguntas en esta hora.', 'Te queda 1 pregunta en esta hora.',
      'Llegaste a las 10 preguntas de esta hora. Datito vuelve a las 11:00. Mientras tanto, el buscador de Datasets sigue andando.']);
    await query('UPDATE datito_config SET limite_persona_hora = 2 WHERE id = 1');
    assert.deepEqual(await avisos(2), ['Te queda 1 pregunta en esta hora.',
      'Llegaste a las 2 preguntas de esta hora. Datito vuelve a las 11:00. Mientras tanto, el buscador de Datasets sigue andando.']);
  });

  it('si no se puede contar el dataset mostrado ni guardar lo que falló, la respuesta sale igual (Ruling 44)', async () => {
    const deps = depsDePrueba();
    const falla = async () => { throw new Error('la base se cayó'); };
    deps.datos = { ...datos, sumarMostrado: falla, guardarFallida: falla };
    responder({ elegir: eleccion({ buscar: ['nadie inventado'] }), redactar: { texto: 'No encontré esa persona.', filas: [] } });
    const conFilas = await servicio.responderPregunta({
      pedido: pedidoDe({ datasetId: D.directores }), esAdmin: false, ip: '192.0.2.11', ahora: AHORA
    }, deps);
    assert.equal(conFilas.status, 200, JSON.stringify(conFilas.cuerpo));
    assert.equal(conFilas.cuerpo.data.texto, 'No encontré esa persona.');
    responder({ elegir: eleccion({ tipo: 'no_esta', dataset_id: null }) });
    const noEsta = await servicio.responderPregunta({ pedido: pedidoDe(), esAdmin: false, ip: '192.0.2.11', ahora: AHORA }, deps);
    assert.equal(noEsta.status, 200, JSON.stringify(noEsta.cuerpo));
    assert.equal(noEsta.cuerpo.data.tipo, 'no_esta');
    assert.deepEqual(await fallidas(), []);
    assert.deepEqual(await mostrados(), []);
    assert.equal((await usoDel('2026-11-30')).errores, 0, 'no es un error del modelo');
  });

  it('la pregunta a las 23:40: el cupo de la persona vuelve a las 00:00', async () => {
    responder({ elegir: eleccion({ tipo: 'fuera_de_tema', dataset_id: null }) });
    const { status, cuerpo } = await servicio.responderPregunta({
      pedido: pedidoDe(), esAdmin: false, ip: '192.0.2.4', ahora: '2026-11-30 23:40:00'
    }, depsDePrueba({ ahora: '2026-11-30 23:40:00' }));
    assert.equal(status, 200);
    assert.deepEqual(cuerpo.data.cupo, { quedan: 9, limite: 10, vuelve_a: '00:00', aviso: null });
  });
});

describe('lo que va al modelo para elegir (Ruling 65)', () => {
  it('a cada candidato, sus 8 archivos legibles más nuevos, con los nombres de archivo y de columna cortados en 120', async () => {
    responder({ elegir: eleccion({ tipo: 'fuera_de_tema', dataset_id: null }) });
    const largo = (letra) => `${letra}${'ñ'.repeat(130)}`;
    const cortado = (letra) => `${letra}${'ñ'.repeat(119)}`;
    const recurso = (i, cambios = {}) => ({
      id: `rec-${i}`, nombre: `Archivo ${i}`, formato: 'CSV', url: `${portal.url}/archivos/${i}.csv`,
      cargado: `2026-01-${String(10 + i)}`, columnas: [], ...cambios
    });
    const dataset = {
      id: 9001, titulo: 'Dataset de muchos archivos inventado', area: AREAS.pruebas.nombre, area_superior: null, descripcion: 'Inventado.',
      estado: 'actualizado', etiquetas: [], grupos: [], temas: [], ultima_actualizacion: null, datos_al: null, proxima_actualizacion: null,
      url_portal: null,
      recursos: [
        recurso(0, { cargado: null }), recurso(1), recurso(2), recurso(3), recurso(4), recurso(5), recurso(6), recurso(7),
        recurso(8, { columnas: [largo('C'), 'corta'] }), recurso(9, { nombre: largo('A') }),
        // Más nuevo, pero no legible: no cuenta
        recurso(10, { formato: 'PDF', cargado: '2026-12-31' })
      ]
    };
    const deps = depsDePrueba({ catalogo: { cargar: async () => ({ catalogo: [dataset], indice: armarIndice([dataset]) }), existe: async () => true } });
    const memoria = [{ pregunta: '¿Qué archivos hay?', respuesta: 'Muchos.', dataset_id: 9001 }];
    const { status } = await servicio.responderPregunta({
      pedido: pedidoDe({ pregunta: '¿Y el otro?', memoria }), esAdmin: false, ip: '192.0.2.60', ahora: AHORA
    }, deps);
    assert.equal(status, 200);
    const [candidato] = renglonesDe(doble.pedidos[0], 'candidatos');
    assert.deepEqual(candidato.archivos.map((archivo) => archivo.id), ['rec-9', 'rec-8', 'rec-7', 'rec-6', 'rec-5', 'rec-4', 'rec-3', 'rec-2']);
    assert.equal(candidato.archivos[0].nombre, cortado('A'));
    assert.deepEqual(candidato.archivos[1].columnas, [cortado('C'), 'corta']);
    assert.equal(candidato.archivos[2].nombre, 'Archivo 7');
  });

  it('a igual día de carga, primero el año más nuevo del nombre; con el mismo, el orden del portal (como elegirArchivo)', async () => {
    responder({ elegir: eleccion({ tipo: 'fuera_de_tema', dataset_id: null }) });
    // Un Consulados inventado: el listado más viejo, primero en el portal; y los gemelos XLSX y CSV del mismo día
    const recurso = (id, nombre, formato, cargado) => ({
      id, nombre, formato, cargado, url: `${portal.url}/archivos/${id}`, columnas: []
    });
    const dataset = {
      id: 9002, titulo: 'Consulados inventados', area: AREAS.pruebas.nombre, area_superior: null, descripcion: 'Inventado.',
      estado: 'actualizado', etiquetas: [], grupos: [], temas: [], ultima_actualizacion: null, datos_al: null, proxima_actualizacion: null,
      url_portal: null,
      recursos: [
        recurso('rec-2021', 'Consulados 2021 - Listado', 'XLSX', '2025-03-10'),
        recurso('rec-2025', 'Consulados 2025 - Listado', 'XLSX', '2025-03-10'),
        recurso('rec-2025-csv', 'Consulados 2025 - Listado', 'CSV', '2025-03-10'),
        recurso('rec-sin-anio', 'Consulados', 'CSV', '2025-03-10'),
        recurso('rec-viejo', 'Consulados 2026', 'CSV', '2024-01-01')
      ]
    };
    const deps = depsDePrueba({ catalogo: { cargar: async () => ({ catalogo: [dataset], indice: armarIndice([dataset]) }), existe: async () => true } });
    const memoria = [{ pregunta: '¿Qué consulados hay?', respuesta: 'Varios.', dataset_id: 9002 }];
    const { status } = await servicio.responderPregunta({
      pedido: pedidoDe({ pregunta: '¿Y el otro?', memoria }), esAdmin: false, ip: '192.0.2.61', ahora: AHORA
    }, deps);
    assert.equal(status, 200);
    const [candidato] = renglonesDe(doble.pedidos[0], 'candidatos');
    assert.deepEqual(candidato.archivos.map((archivo) => archivo.id), ['rec-2025', 'rec-2025-csv', 'rec-2021', 'rec-sin-anio', 'rec-viejo']);
  });
});

describe('registrarVoto, con un ahora fijo', () => {
  it('la marca vale 2 horas justas', async () => {
    const marca = firmarRespuesta({ ahora: AHORA, datasetId: null, pregunta: 'Hola' }, SECRETO);
    const vencida = await servicio.registrarVoto({ respuesta_id: marca, pregunta: 'Hola', util: true, ahora: '2026-11-30 12:00:01' },
      { datos, secreto: SECRETO });
    assert.deepEqual(vencida, { status: 400, cuerpo: VOTO_RECHAZADO });
    const justa = await servicio.registrarVoto({ respuesta_id: marca, pregunta: 'Hola', util: true, ahora: '2026-11-30 12:00:00' },
      { datos, secreto: SECRETO });
    assert.deepEqual(justa, { status: 200, cuerpo: { success: true, data: { contado: true } } });
    assert.equal((await usoDel('2026-11-30')).votos_si, 1);
  });
});

describe('los archivos en la memoria del proceso (Rulings 60 y 64)', () => {
  const pausa = (ms) => new Promise((listo) => setTimeout(listo, ms));
  const DIRECTORA = Object.freeze({ columnas: COLUMNAS_DIRECTORES, filas: [FILA_FULANA] });
  let ips40 = 0;
  const preguntarConDeps = (deps, { ahora = AHORA, ...cambios } = {}) => servicio.responderPregunta({
    pedido: pedidoDe({ datasetId: D.directores, ...cambios }), esAdmin: false, ip: `198.51.100.${(ips40++ % 250) + 1}`, ahora
  }, deps);
  // bajar, contado y con una espera: así las preguntas de un test se cruzan
  const conBajadasContadas = (deps, { espera = 0, falla = null } = {}) => {
    const cuenta = { bajadas: 0 };
    deps.archivos = {
      ...deps.archivos,
      bajar: async (url) => {
        cuenta.bajadas++;
        await pausa(espera);
        if (falla) throw new ArchivoNoLegible(falla);
        return archivosDelPortal.bajarArchivo(url, { base: portal.url });
      }
    };
    return cuenta;
  };

  it('cinco preguntas juntas sobre un archivo de la caché comparten una sola lectura, y la siguiente ni la pide', async () => {
    responder({ elegir: eleccion({ buscar: ['plazas inventadas'] }) });
    assert.equal((await preguntarConDeps(depsDePrueba())).status, 200);
    assert.deepEqual((await query('SELECT recurso_id FROM datito_archivos')).map((f) => f.recurso_id), ['rec-dir-2026']);
    // Sin la memoria del proceso: lo guardado está solo en la base
    servicio.olvidarLecturas();
    const deps = depsDePrueba();
    const cuenta = conBajadasContadas(deps);
    let lecturas = 0;
    deps.datos = {
      ...datos,
      leerArchivoGuardado: async (...argumentos) => {
        lecturas++;
        await pausa(200);
        return datos.leerArchivoGuardado(...argumentos);
      }
    };
    const respuestas = await Promise.all(Array.from({ length: 5 }, () => preguntarConDeps(deps)));
    for (const { status, cuerpo } of respuestas) {
      assert.equal(status, 200, JSON.stringify(cuerpo));
      assert.deepEqual(cuerpo.data.filas, DIRECTORA);
    }
    assert.equal(lecturas, 1, 'una sola tabla descomprimida y leída');
    const otra = await preguntarConDeps(deps);
    assert.deepEqual(otra.cuerpo.data.filas, DIRECTORA);
    assert.equal(lecturas, 1, 'la sexta usa la tabla de la memoria');
    assert.equal(cuenta.bajadas, 0);
  });

  it('tres preguntas juntas sobre un archivo que no está en la caché: una sola bajada y ninguna se queda sin respuesta', async () => {
    responder({ elegir: eleccion({ buscar: ['plazas inventadas'] }) });
    // El catálogo ya leído: con el candado del catálogo ocupado por una, las otras seguirían sin recursos
    await catalogo.catalogoDeDatito({ ahora: AHORA, base: portal.url });
    const deps = depsDePrueba();
    const cuenta = conBajadasContadas(deps, { espera: 300 });
    const respuestas = await Promise.all(Array.from({ length: 3 }, () => preguntarConDeps(deps)));
    for (const { status, cuerpo } of respuestas) {
      assert.equal(status, 200, JSON.stringify(cuerpo));
      assert.equal(cuerpo.data.tipo, 'filas');
      assert.deepEqual(cuerpo.data.filas, DIRECTORA);
    }
    assert.equal(cuenta.bajadas, 1);
  });

  it('una tabla de más de 16 MB en JSON: «archivo no legible», no queda en la caché y no se vuelve a bajar', async () => {
    responder({ elegir: eleccion({ buscar: ['plazas inventadas'] }) });
    const deps = depsDePrueba();
    const cuenta = conBajadasContadas(deps);
    // Celdas iguales: chica comprimida, grande en JSON
    deps.archivos.leer = async () => ({
      columnas: ['Dato'], filas: Array.from({ length: Math.ceil(datos.TOPE_DE_LA_TABLA / 200) }, () => ['x'.repeat(200)]), cortado: false
    });
    for (const ahora of [AHORA, '2026-11-30 10:14:59']) {
      const { status, cuerpo } = await preguntarConDeps(deps, { ahora });
      assert.equal(status, 200, JSON.stringify(cuerpo));
      assert.equal(cuerpo.data.tipo, 'dataset');
      assert.equal(cuerpo.data.texto, textoDe('archivo_no_legible', { nombre: 'Directores 2026' }));
      assert.equal(cuerpo.data.filas, null);
    }
    assert.equal(cuenta.bajadas, 1, 'la segunda no lo baja de nuevo');
    assert.deepEqual(await query('SELECT recurso_id FROM datito_archivos'), []);
    assert.equal((await usoDel('2026-11-30')).archivos_no_leidos, 2);
    assert.equal(doble.pedidos.length, 2, 'sin la llamada 2');
  });

  it('un archivo que no se pudo leer no se vuelve a bajar por 15 minutos; lo demás, sí', async () => {
    responder({ elegir: eleccion({ buscar: ['plazas inventadas'] }) });
    const deps = depsDePrueba();
    const cuenta = conBajadasContadas(deps, { falla: 'roto' });
    for (const ahora of [AHORA, '2026-11-30 10:14:59']) {
      const { cuerpo } = await preguntarConDeps(deps, { ahora });
      assert.equal(cuerpo.data.texto, textoDe('archivo_no_legible', { nombre: 'Directores 2026' }));
    }
    assert.equal(cuenta.bajadas, 1);
    // A los 15 minutos se prueba de nuevo, y esta vez se puede leer
    const buenas = depsDePrueba();
    const otraCuenta = conBajadasContadas(buenas);
    const { cuerpo } = await preguntarConDeps(buenas, { ahora: '2026-11-30 10:15:00' });
    assert.deepEqual(cuerpo.data.filas, DIRECTORA);
    assert.equal(otraCuenta.bajadas, 1);
    // Cada motivo del archivo se recuerda
    await query('DELETE FROM datito_archivos');
    for (const motivo of ['tamano', 'tiempo', 'formato']) {
      servicio.olvidarLecturas();
      const conFalla = depsDePrueba();
      const deEsta = conBajadasContadas(conFalla, { falla: motivo });
      await preguntarConDeps(conFalla, { ahora: '2026-11-30 11:00:00' });
      await preguntarConDeps(conFalla, { ahora: '2026-11-30 11:00:00' });
      assert.equal(deEsta.bajadas, 1, motivo);
    }
  });

  it('la 7.ª pregunta en curso en el proceso da el 429 de la barrera, sin código y sin contar cupo', async () => {
    let soltar;
    const compuerta = new Promise((listo) => { soltar = listo; });
    let adentro = 0;
    let avisar;
    const seisAdentro = new Promise((listo) => { avisar = listo; });
    let cupos = 0;
    const deps = depsDePrueba();
    deps.datos = { ...datos, usarCupos: async (...argumentos) => { cupos++; return datos.usarCupos(...argumentos); } };
    deps.modelo = {
      elegir: async () => {
        if (++adentro === 6) avisar();
        await compuerta;
        return { salida: eleccion({ tipo: 'fuera_de_tema', dataset_id: null }), uso: {} };
      },
      redactar: async () => { throw new Error('no se redacta'); }
    };
    const preguntarSinAlcance = () => servicio.responderPregunta({
      pedido: pedidoDe(), esAdmin: false, ip: `198.51.100.${(ips40++ % 250) + 1}`, ahora: AHORA
    }, deps);
    const seis = Array.from({ length: 6 }, preguntarSinAlcance);
    try {
      await seisAdentro;
      const septima = await Promise.race([preguntarSinAlcance(), pausa(3000).then(() => 'colgada')]);
      assert.deepEqual(septima, { status: 429, cuerpo: { success: false, error: 'Demasiados pedidos. Probá de nuevo en un minuto.' } });
      assert.equal(cupos, 6, 'la séptima no cuenta');
    } finally {
      soltar();
    }
    for (const { status } of await Promise.all(seis)) assert.equal(status, 200);
    // Con las seis respondidas, la siguiente pasa
    assert.equal((await preguntarSinAlcance()).status, 200);
    assert.equal(cupos, 7);
  });
});

describe('el catálogo', () => {
  const contarBusquedas = () => portal.pedidos.filter((ruta) => ruta.startsWith('/api/3/action/package_search')).length;

  it('une los datasets activos del RPAD con el portal por el slug; las fechas de carga, en hora de Argentina', async () => {
    const { catalogo: lista, indice } = await catalogo.catalogoDeDatito({ ahora: AHORA, base: portal.url });
    const porId = new Map(lista.map((d) => [d.id, d]));
    assert.ok(!porId.has(D.ferias), 'el dado de baja no está');
    assert.equal(lista.length, 15, 'cinco activos y diez de relleno');
    assert.deepEqual(porId.get(D.directores), {
      id: D.directores, slug: 'directores-inventados', titulo: FIJOS.directores.titulo, descripcion: FIJOS.directores.descripcion,
      area: AREAS.pruebas.nombre, area_superior: AREAS.pruebas.superior, estado: 'actualizado', temas: ['Economía y Finanzas'],
      ultima_actualizacion: '2026-03-01', datos_al: '2026-02-28', proxima_actualizacion: '2030-12-31',
      url_portal: urlDelPortal('directores-inventados'), etiquetas: ['funcionarios'], grupos: ['Gobierno inventado'],
      recursos: [
        { id: 'rec-dir-2026', nombre: 'Directores 2026', formato: 'CSV', url: `${portal.url}/archivos/directores-2026.csv`,
          cargado: '2026-03-01', columnas: COLUMNAS_DIRECTORES },
        { id: 'rec-dir-2025', nombre: 'Directores 2025', formato: 'CSV', url: `${portal.url}/archivos/directores-2025.csv`,
          cargado: '2025-03-01', columnas: [] },
        { id: 'rec-dir-pdf', nombre: 'Organigrama', formato: 'PDF', url: `${portal.url}/archivos/organigrama.pdf`,
          cargado: '2026-06-01', columnas: [] }
      ]
    });
    assert.deepEqual(porId.get(D.presupuesto).recursos, [], 'sin enlace al portal, sin recursos');
    assert.equal(porId.get(D.presupuesto).slug, null);
    assert.equal(indice.n, 15);
  });

  it('se lee del portal una vez cada 24 h', async () => {
    await catalogo.catalogoDeDatito({ ahora: '2026-11-30 08:00:00', base: portal.url });
    await catalogo.catalogoDeDatito({ ahora: '2026-12-01 07:59:59', base: portal.url });
    assert.equal(contarBusquedas(), 1);
    await catalogo.catalogoDeDatito({ ahora: '2026-12-01 08:00:00', base: portal.url });
    assert.equal(contarBusquedas(), 2);
  });

  it('0 paquetes es una falla: no reemplaza lo guardado (Ruling 28)', async () => {
    await catalogo.catalogoDeDatito({ ahora: '2026-10-01 08:00:00', base: portal.url });
    portal.cambiar({ paquetes: [] });
    const { catalogo: lista } = await catalogo.catalogoDeDatito({ ahora: '2026-10-02 09:00:00', base: portal.url });
    assert.equal(lista.find((d) => d.id === D.directores).recursos.length, 3, 'sigue con lo guardado');
    assert.equal(Number((await query('SELECT COUNT(*) AS n FROM datito_catalogo'))[0].n), 6);
  });

  it('con el portal caído usa lo guardado y no vuelve a probar hasta 5 minutos después', async () => {
    await catalogo.catalogoDeDatito({ ahora: '2026-09-01 08:00:00', base: portal.url });
    portal.cambiar({ paquetes: null });
    const { catalogo: lista } = await catalogo.catalogoDeDatito({ ahora: '2026-09-02 09:00:00', base: portal.url });
    assert.equal(lista.find((d) => d.id === D.directores).recursos.length, 3);
    assert.equal(contarBusquedas(), 2);
    await catalogo.catalogoDeDatito({ ahora: '2026-09-02 09:04:59', base: portal.url });
    assert.equal(contarBusquedas(), 2, 'dentro de los 5 minutos no prueba');
    portal.cambiar({ paquetes: PAQUETES });
    await catalogo.catalogoDeDatito({ ahora: '2026-09-02 09:05:00', base: portal.url });
    assert.equal(contarBusquedas(), 3);
    assert.equal((await query("SELECT DATE_FORMAT(catalogo_at, '%Y-%m-%d %H:%i:%s') AS a FROM datito_config WHERE id = 1"))[0].a,
      '2026-09-02 09:05:00');
  });

  it('con el candado tomado por otro, no lo pide: usa lo guardado (sin nada, los datasets sin recursos)', async () => {
    const conexion = await db().getConnection();
    try {
      await conexion.query("SELECT GET_LOCK('rpad_datito_catalogo', 0)");
      const { catalogo: lista } = await catalogo.catalogoDeDatito({ ahora: '2026-08-01 08:00:00', base: portal.url });
      assert.equal(contarBusquedas(), 0);
      assert.ok(lista.every((d) => d.recursos.length === 0));
      assert.equal(lista.length, 15);
    } finally {
      await conexion.query("SELECT RELEASE_LOCK('rpad_datito_catalogo')");
      conexion.release();
    }
  });

  it('no sigue redirecciones: un portal que redirige cuenta como falla y se usa lo guardado (Ruling 66)', async () => {
    const redirige = http.createServer((req, res) => {
      res.writeHead(302, { location: `${portal.url}${req.url}` });
      res.end();
    });
    await new Promise((listo) => redirige.listen(0, '127.0.0.1', listo));
    try {
      const { catalogo: lista } = await catalogo.catalogoDeDatito({
        ahora: '2026-06-01 08:00:00', base: `http://127.0.0.1:${redirige.address().port}`
      });
      assert.equal(contarBusquedas(), 0, 'el pedido no llegó al destino de la redirección');
      assert.ok(lista.every((d) => d.recursos.length === 0), 'sin nada guardado, sin recursos');
      assert.equal(Number((await query('SELECT COUNT(*) AS n FROM datito_catalogo'))[0].n), 0);
    } finally {
      redirige.closeAllConnections();
      await new Promise((listo) => redirige.close(listo));
    }
  });
});

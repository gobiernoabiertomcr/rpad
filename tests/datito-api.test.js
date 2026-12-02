// Datito en Datasets (specs 2026-11-30-datito-en-datasets, secciones 2, 3, 4, 6, 7 y 10, y 2026-12-01-datito-fichas-y-cuentas,
// secciones 3.1, 3.2 y 5: el recorrido de una cuenta, al final): la API de Datito de punta a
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
import ExcelJS from 'exceljs';
import { crearBaseDePrueba, iniciarServidor, crearCliente, crearUsuariosPrueba, cerrarDb, query, db } from './helpers.js';
import { iniciarDobleDeAnthropic, CLAVE_DE_PRUEBA, mensaje, errorHttp, despuesDe } from './dobles/anthropic.js';
import { iniciarPortalFalso } from './dobles/portal.js';
import {
  textoDe, vueltaA, firmarRespuesta, gastoEstimado, armarIndice, MENSAJES_DEL_PEDIDO, MENSAJES_DE_LA_CONFIG
} from '../services/datitoReglas.js';
import { ahoraArgentina, hoyArgentina, sumarDias } from '../services/notasDigitalesCalendario.js';
import { crearModelo } from '../services/datitoModelo.js';
import { validarFicha, armarBorrador, formaDe, columnaFijaDe, fichaParaPlantear } from '../services/datitoFichas.js';
import { validarPlan, calcularCuenta, armarCuenta } from '../services/datitoCuentas.js';
import { ArchivoNoLegible } from '../services/datitoArchivos.js';

const NO_DISPONIBLE = Object.freeze({ success: false, codigo: 'no_disponible', error: textoDe('no_disponible') });
const NO_EXISTE_EL_DATASET = Object.freeze({ success: false, error: 'No existe ese dataset.' });
const NO_EXISTE_LA_PREGUNTA = Object.freeze({ success: false, error: 'No existe esa pregunta.' });
const VOTO_RECHAZADO = Object.freeze({ success: false, error: 'Esa respuesta ya no se puede votar.' });
const COLUMNAS_DE_USO = ['preguntas', 'llamadas', 'redactadas', 'errores', 'archivos_no_leidos', 'votos_si', 'cuentas',
  'cuentas_sin_ficha', 'tokens_entrada', 'tokens_salida', 'tokens_cache_escritura', 'tokens_cache_lectura'];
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
  for (const tabla of ['datito_cupos', 'datito_uso', 'datito_fallidas', 'datito_mostrados', 'datito_archivos', 'datito_catalogo',
    'datito_fichas']) {
    await query(`DELETE FROM ${tabla}`);
  }
  // Publico, con los límites por defecto, sin catálogo leído y con la limpieza recién hecha (no corre en el medio de un test)
  await query(
    `UPDATE datito_config SET estado = 'publico', cuentas = 'apagadas', limite_persona_hora = 10, limite_conexion_hora = 60, limite_sitio_dia = 500,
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

// El doble contesta según la llamada: la de elegir lleva el esquema con `tipo` y la de plantear (la llamada 2 de una cuenta), con
// `operacion`. Cada respuesta es una salida (se manda como mensaje), una respuesta ya armada ({ estado, cuerpo }) o una función
// del pedido que devuelve una de las dos. Sin `plantear`, una cuenta que llegue a la llamada 2 recibe un 500 del doble
const pideEnElEsquema = (pedido, clave) => Boolean(pedido.output_config?.format?.schema?.required?.includes(clave));
const esElegir = (pedido) => pideEnElEsquema(pedido, 'tipo');
const esPlantear = (pedido) => pideEnElEsquema(pedido, 'operacion');
const SIN_PLANTEAR = () => errorHttp(500, 'api_error', 'Este test no preparó un plan.');
const responder = ({ elegir, redactar = SALIDA_REDACTAR, plantear = SIN_PLANTEAR }) => doble.responder((pedido) => {
  let preparada = redactar;
  if (esElegir(pedido)) preparada = elegir;
  else if (esPlantear(pedido)) preparada = plantear;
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
const fallidasConArchivo = () => query('SELECT pregunta, motivo, dataset_id, recurso_id FROM datito_fallidas ORDER BY id');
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
      filas: { columnas: COLUMNAS_DIRECTORES, filas: [FILA_FULANA] }, cuenta: null, parecidos: [], textos: SIN_TEXTOS,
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
      archivo: null, filas: null, cuenta: null, parecidos: [parecidoDe('paradas')],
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
      filas: null, cuenta: null, parecidos: [], textos: SIN_TEXTOS, cupo: { quedan: 9, limite: 10, aviso: null }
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

  it('cuenta, con las cuentas apagadas: lee el archivo para mostrarlo, el texto fijo y se guarda como cuenta, con su archivo', async () => {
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
    assert.equal(data.cuenta, null);
    assert.ok(portal.pedidos.includes('/archivos/directores-2026.csv'));
    assert.equal(doble.pedidos.length, 1);
    assert.deepEqual(await fallidasConArchivo(), [
      { pregunta: '¿Cuántas directoras generales hay?', motivo: 'cuenta', dataset_id: D.directores, recurso_id: 'rec-dir-2026' }
    ]);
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
  const ESTADO_PUBLICO = { disponible: true, limites: { persona_hora: 10, conexion_hora: 60, sitio_dia: 500 }, cuentas: false };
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
    assert.deepEqual(await estado(api), { disponible: true, limites: { persona_hora: 7, conexion_hora: 60, sitio_dia: 500 }, cuentas: false });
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
    estado: 'publico', cuentas: 'apagadas', limites: { persona_hora: 10, conexion_hora: 60, sitio_dia: 500 }, hay_clave: true, cambiado_por: null,
    cambiado_at: null, ...cambios
  });
  const leerConfig = (token = usuarios.admin.token, cliente = api) => cliente.get('/datito/config', { token });
  const primeroDelMesAnterior = (hoy) => {
    const [anio, mes] = hoy.split('-').map(Number);
    return mes === 1 ? `${anio - 1}-12-01` : `${anio}-${String(mes - 1).padStart(2, '0')}-01`;
  };

  it('GET: el estado, los límites, si hay clave (nunca la clave) y el resumen con el gasto estimado', async () => {
    const hoy = hoyArgentina();
    const mes = usoCon({ preguntas: 5, llamadas: 8, redactadas: 3, errores: 1, archivos_no_leidos: 1, votos_si: 2, cuentas: 4,
      cuentas_sin_ficha: 6, tokens_entrada: 10000, tokens_salida: 2000, tokens_cache_escritura: 100, tokens_cache_lectura: 50 });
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
    const cuenta = (await query(
      "INSERT INTO datito_fallidas (creada_at, pregunta, motivo, dataset_id, recurso_id) VALUES (?, '¿Cuántos directores hay?', 'cuenta', ?, 'rec-dir-2026')",
      [ahora, D.directores]
    )).insertId;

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
          // El nombre del archivo sale del catálogo guardado (Ruling 2 de la entrega 2): acá no hay ninguno, y no se pide al portal
          fallidas: [
            { id: cuenta, creada: ahora, pregunta: '¿Cuántos directores hay?', motivo: 'cuenta', dataset_id: D.directores,
              recurso_id: 'rec-dir-2026', titulo: FIJOS.directores.titulo, archivo: null },
            { id: conDataset, creada: ahora, pregunta: '¿Quién es Nadie?', motivo: 'sin_filas', dataset_id: D.directores, recurso_id: null,
              titulo: FIJOS.directores.titulo, archivo: null },
            { id: sinDataset, creada: ahora, pregunta: '¿Dónde hay ferias inventadas?', motivo: 'no_esta', dataset_id: null, recurso_id: null,
              titulo: null, archivo: null }
          ],
          fallidas_total: 3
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
      estado: 'piloto', cuentas: 'apagadas', limites: { persona_hora: 20, conexion_hora: 60, sitio_dia: 500 }, hay_clave: true,
      cambiado_por: 'Test admin'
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

  it('PUT con las cuentas (spec 2026-12-01, 4.2): las cambia y anota quién y cuándo; una pestaña vieja, sin ellas, no las toca', async () => {
    const res = await api.put('/datito/config', { cuentas: 'piloto' }, { token: usuarios.admin.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.cuentas, 'piloto');
    assert.equal(res.body.data.estado, 'publico');
    assert.equal(res.body.data.cambiado_por, 'Test admin');
    const [fila] = await query('SELECT estado, cuentas, cambiado_por FROM datito_config WHERE id = 1');
    assert.deepEqual([fila.estado, fila.cuentas, Number(fila.cambiado_por)], ['publico', 'piloto', usuarios.admin.id]);
    // El GET las devuelve
    assert.equal((await leerConfig()).body.data.cuentas, 'piloto');

    // La pestaña de la entrega 1 manda el estado y los límites, sin las cuentas
    const vieja = await api.put('/datito/config', { estado: 'piloto', limites: { persona_hora: 12 } }, { token: usuarios.editor.token });
    assert.equal(vieja.status, 200, JSON.stringify(vieja.body));
    assert.deepEqual([vieja.body.data.estado, vieja.body.data.cuentas, vieja.body.data.limites.persona_hora], ['piloto', 'piloto', 12]);

    const publicas = await api.put('/datito/config', { cuentas: 'publicas' }, { token: usuarios.superadmin.token });
    assert.equal(publicas.status, 200);
    assert.equal(publicas.body.data.cuentas, 'publicas');
  });

  it('PUT con un valor mal: 400 con su mensaje y su campo, sin escribir', async () => {
    const casos = [
      [{ estado: 'prendido' }, 'estado'],
      [{ cuentas: 'prendidas' }, 'cuentas'],
      [{ cuentas: null }, 'cuentas'],
      [{ estado: 'piloto', cuentas: 'publico' }, 'cuentas'],
      [{ limites: { sitio_dia: 0 } }, 'sitio_dia'],
      [{ limites: { persona_hora: 101 } }, 'persona_hora'],
      [{ limites: [] }, 'limites']
    ];
    for (const [cuerpo, campo] of casos) {
      const res = await api.put('/datito/config', cuerpo, { token: usuarios.admin.token });
      assert.equal(res.status, 400, JSON.stringify(cuerpo));
      assert.deepEqual(res.body, { success: false, error: MENSAJES_DE_LA_CONFIG[campo], campo });
    }
    const [fila] = await query('SELECT estado, cuentas, cambiado_por, cambiado_at FROM datito_config WHERE id = 1');
    assert.deepEqual([fila.estado, fila.cuentas, fila.cambiado_por, fila.cambiado_at], ['publico', 'apagadas', null, null]);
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

  it('a igual día de carga, primero el año más nuevo del nombre; con el mismo, el orden del portal (spec 2026-12-01, 7)', async () => {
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
      columnas: ['Dato'], filas: Array.from({ length: Math.ceil(datos.TOPE_DE_LA_TABLA / 200) }, () => ['x'.repeat(200)]),
      cortado: false, cortado_filas: false, cortado_columnas: false, fuentes: [{ nombre: null, columnas: ['Dato'] }]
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

// =====================================================
// Las cuentas (spec 2026-12-01-datito-fichas-y-cuentas, secciones 3.1, 3.2 y 5)
// =====================================================
// Las subidas de pasajeros por parada, inventadas: 6 registros de 3 paradas. A mano: en 2025 subieron 1200 + 800 + 1500 + 700 +
// 300 = 4500; el promedio de los 6 es 5500 / 6 = 916,67; el mayor, 1500 (Parada Inventada 1) y el menor, 300 (Parada Inventada
// 3); con refugio, 3 de los 5 que tienen dato (60 %); por zona, Norte 3700 y Sur 1800
const COLUMNAS_SUBIDAS = ['periodo', 'parada', 'zona', 'pasajeros', 'con_refugio'];
const FILAS_SUBIDAS = [
  ['2025-01', 'Parada Inventada 1', 'Norte', 1200, 'Si'], ['2025-01', 'Parada Inventada 2', 'Sur', 800, 'No'],
  ['2025-02', 'Parada Inventada 1', 'Norte', 1500, 'Si'], ['2025-02', 'Parada Inventada 2', 'Sur', 700, 'No'],
  ['2025-02', 'Parada Inventada 3', 'Sur', 300, '-'], ['2026-01', 'Parada Inventada 1', 'Norte', 1000, 'Si']
];
const csvDe = (columnas, filas) => `${[columnas, ...filas].map((fila) => fila.join(',')).join('\n')}\n`;
const CSV_SUBIDAS = csvDe(COLUMNAS_SUBIDAS, FILAS_SUBIDAS);
// La forma de un CSV (una fuente sin nombre) y la de un XLSX de una hoja: la misma, porque los nombres de las hojas no se comparan
const FORMA_CSV = Object.freeze({ hojas: [{ nombre: null, columnas: COLUMNAS_SUBIDAS }] });
const FORMA_XLSX = Object.freeze({ hojas: [{ nombre: 'subidas', columnas: COLUMNAS_SUBIDAS }] });
const xlsxDeSubidas = async () => {
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet('subidas');
  hoja.addRow(COLUMNAS_SUBIDAS);
  for (const fila of FILAS_SUBIDAS) hoja.addRow(fila);
  return Buffer.from(await libro.xlsx.writeBuffer());
};

// La ficha de las subidas, como la deja la pestaña: validada contra la forma. `columnas` cambia lo de una columna por su nombre
const columnaDeFicha = (nombre, tipo, cambios = {}) => ({
  nombre, tipo, se_suma: null, unidad: null, unidad_origen: null, formato: null, se_filtra_siempre: false, que_es: null,
  que_es_origen: null, ...cambios
});
const fichaDeSubidas = ({ forma = FORMA_CSV, columnas = {} } = {}) => {
  const delArchivo = new Set(forma.hojas[0].columnas);
  const validada = validarFicha({
    version: 1,
    entran: [0],
    tablas: [{
      hojas: [0],
      cada_fila: { una: 'un registro', varias: 'registros', origen: null },
      se_cuenta: { tipo: 'distintos', columna: 'parada', una: 'una parada', varias: 'paradas', origen: null },
      columna_nombre: 'parada',
      fecha: { tipo: 'columna', columna: 'periodo' },
      reglas: [],
      columnas: [
        columnaDeFicha('periodo', 'fecha'), columnaDeFicha('parada', 'categoria'), columnaDeFicha('zona', 'categoria', columnas.zona),
        columnaDeFicha('pasajeros', 'numero', { se_suma: 'si', unidad: 'pasajeros', formato: 'punto', ...columnas.pasajeros }),
        columnaDeFicha('con_refugio', 'categoria')
      ].filter((columna) => delArchivo.has(columna.nombre)),
      aclaracion: 'Datos inventados para las pruebas.'
    }]
  }, forma);
  assert.ok(validada.ok, JSON.stringify(validada.errores));
  return validada.ficha;
};

// Los archivos del dataset de las paradas, para cada caso: el portal falso los sirve y el catálogo los trae (cargados el 02/05)
const SUBIDAS_CSV = Object.freeze({ id: 'rec-sub-csv', name: 'Subidas por parada 2025', format: 'CSV', ruta: '/archivos/subidas-2025.csv' });
const SUBIDAS_XLSX = Object.freeze({ id: 'rec-sub-xlsx', name: 'Subidas por parada 2025', format: 'XLSX', ruta: '/archivos/subidas-2025.xlsx' });
const SUBIDAS_2024 = Object.freeze({ id: 'rec-sub-2024', name: 'Subidas por parada 2024', format: 'XLSX', ruta: '/archivos/subidas-2024.xlsx' });
const conArchivos = (recursos, archivos) => portal.cambiar({
  paquetes: (url) => [{
    name: 'paradas-inventadas', tags: [], groups: [],
    resources: recursos.map(({ ruta, created = '2026-05-02T12:00:00', ...recurso }) => ({ ...recurso, created, url: `${url}${ruta}` }))
  }],
  archivos
});
const archivoDeSubidas = ({ name, format, ruta }) => archivoDe(name, format, '2026-05-02', ruta);

const REVISADA_AT = '2026-11-28 09:30:00';
const guardarFichaDePrueba = (recursoId, { ficha = fichaDeSubidas(), forma = FORMA_CSV, estado = 'revisada', motivo = null } = {}) => query(
  `INSERT INTO datito_fichas (recurso_id, dataset_id, estado, motivo, ficha, forma, revisada_por, revisada_at, creada_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, '2026-11-27 08:00:00')`,
  [recursoId, D.paradas, estado, motivo, JSON.stringify(ficha), JSON.stringify(forma),
    estado === 'revisada' ? usuarios.admin.id : null, estado === 'revisada' ? REVISADA_AT : null]
);
const fichasGuardadas = async () => (await query(
  `SELECT recurso_id, dataset_id, estado, motivo, ficha, forma, propuesta_ia, copiada_de,
          DATE_FORMAT(revisada_at, '%Y-%m-%d %H:%i:%s') AS revisada_at
   FROM datito_fichas ORDER BY recurso_id`
)).map((fila) => ({ ...fila, dataset_id: Number(fila.dataset_id), propuesta_ia: Number(fila.propuesta_ia), ficha: JSON.parse(fila.ficha), forma: JSON.parse(fila.forma) }));
const ponerCuentas = (cuentas, estado = 'publico') => query('UPDATE datito_config SET cuentas = ?, estado = ? WHERE id = 1', [cuentas, estado]);

// La salida de plantear y la elección de una cuenta sobre las paradas
const plan = (cambios = {}) => ({
  tabla: 0, operacion: 'contar', columna: null, agrupar_por: null, filtros: [], fecha: null, porcentaje_de: null,
  frase: 'Hay {resultado}.', ...cambios
});
const SUMAR_2025 = Object.freeze(plan({
  operacion: 'sumar', columna: 'pasajeros', fecha: { anio: 2025, mes: null }, frase: 'En 2025 subieron {resultado}.'
}));
const PREGUNTA_2025 = '¿Cuántos pasajeros subieron en 2025?';
const cuentaDe = (cambios = {}) => eleccion({ tipo: 'cuenta', dataset_id: D.paradas, ...cambios });
const preguntarCuenta = (pregunta, opciones) => preguntarYLeer({ pregunta, dataset_id: D.paradas }, opciones);
const fallidaDe = (pregunta, recursoId) => ({ pregunta, motivo: 'cuenta', dataset_id: D.paradas, recurso_id: recursoId });
const SIN_FICHA = textoDe('sin_ficha');
const COMO_FIJO = Object.freeze({
  archivo: { rotulo: 'Archivo', texto: '«Subidas por parada 2025» (CSV), cargado en el portal el 02/05/2026' },
  aclaracion: { rotulo: 'Aclaración', texto: 'Datos inventados para las pruebas.' },
  ficha: { rotulo: 'Ficha', texto: 'Ficha revisada el 28/11/2026' }
});

// Lo mismo que hace el servidor, con las piezas puras: la tabla leída del archivo, el plan validado contra la ficha, la cuenta
// y su respuesta. Así la API se compara entera con lo que arman las cuentas (con el archivo, el formato y la fecha de revisión)
const cuentaEsperada = async ({ archivo = CSV_SUBIDAS, recurso = SUBIDAS_CSV, ficha = fichaDeSubidas(), salida, pregunta }) => {
  const tabla = await archivosDelPortal.leerArchivo({ formato: recurso.format }, Buffer.from(archivo));
  const validado = validarPlan(salida, ficha, { columnaFija: columnaFijaDe(tabla), pregunta });
  assert.ok(validado.ok, 'el plan de la prueba tiene que ser válido');
  const resultado = calcularCuenta({ tabla, ficha, plan: validado.plan, formatoDelArchivo: recurso.format });
  return armarCuenta({
    resultado, plan: validado.plan, ficha, recurso: { nombre: recurso.name, formato: recurso.format, cargado: '2026-05-02' },
    revisadaAt: REVISADA_AT, pregunta, paraPlantear: fichaParaPlantear({ tabla, ficha })
  });
};

describe('una cuenta, de punta a punta', () => {
  beforeEach(async () => {
    await ponerCuentas('publicas');
    conArchivos([SUBIDAS_CSV], { [SUBIDAS_CSV.ruta]: CSV_SUBIDAS });
  });

  it('contar: la cifra y «Cómo lo calculé» los pone el código; el modelo elige y plantea, y la cuenta que sale no se guarda', async () => {
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    responder({ elegir: cuentaDe(), plantear: plan() });
    const hoyAntes = hoyArgentina();
    const { res, horas: posibles } = await preguntarCuenta('¿Cuántas paradas hay?');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(sinReloj(res.body.data, posibles), {
      tipo: 'cuenta', texto: 'Hay 3 paradas.', redactado_por_ia: true, sigue_con: null,
      dataset: datasetDe('paradas'), archivo: archivoDeSubidas(SUBIDAS_CSV), filas: null,
      cuenta: {
        resultado: '3 paradas',
        aviso: null,
        destacado: { cifra: '3', unidad: 'paradas', detalle: 'en 6 registros, en todo el archivo' },
        grupos: null,
        resto: null,
        como: [
          COMO_FIJO.archivo,
          { rotulo: 'Cuenta', texto: 'Conté los valores distintos de parada' },
          { rotulo: 'Filtros', texto: 'Ninguno' },
          { rotulo: 'Filas', texto: 'Entraron las 6; ninguna quedó afuera.' },
          COMO_FIJO.aclaracion,
          COMO_FIJO.ficha
        ],
        abierto: false
      },
      parecidos: [], textos: SIN_TEXTOS, cupo: { quedan: 9, limite: 10, aviso: null }
    });
    assert.match(res.body.data.respuesta_id, MARCA);

    // Las dos llamadas: a elegir, el archivo con ficha revisada lleva "cuentas": true; la segunda es plantear, no redactar
    assert.equal(doble.pedidos.length, 2);
    const [elegir, plantear] = doble.pedidos;
    assert.deepEqual(renglonesDe(elegir, 'candidatos')[0].archivos, [
      { id: SUBIDAS_CSV.id, nombre: SUBIDAS_CSV.name, formato: 'CSV', cargado: '2026-05-02', cuentas: true }
    ]);
    assert.ok(esPlantear(plantear));
    assert.equal(datoDe(plantear, 'pregunta'), '¿Cuántas paradas hay?');
    assert.ok([hoyAntes, hoyArgentina()].includes(datoDe(plantear, 'hoy')), 'hoy, la fecha de Argentina');
    assert.equal(datoDe(plantear, 'dataset').titulo, FIJOS.paradas.titulo);
    assert.deepEqual(datoDe(plantear, 'archivo'), { nombre: SUBIDAS_CSV.name, cargado: '2026-05-02' });
    // La ficha recortada (fichaParaPlantear), con los valores de las categorías y el rango de la fecha, sacados del archivo
    const [tabla, ...otras] = renglonesDe(plantear, 'ficha');
    assert.deepEqual(otras, []);
    assert.equal(tabla.tabla, 0);
    assert.deepEqual(tabla.se_cuenta, { tipo: 'distintos', columna: 'parada', una: 'una parada', varias: 'paradas' });
    assert.deepEqual(tabla.fecha, { tipo: 'columna', columna: 'periodo', primera: '2025-01', ultima: '2026-01' });
    assert.deepEqual(tabla.columnas.map((columna) => columna.nombre), COLUMNAS_SUBIDAS);
    assert.deepEqual(tabla.columnas[2].valores, ['Norte', 'Sur']);

    // En la base: la cuenta contada, nada en lo que falló (las que salen no se guardan) y la ficha, como estaba
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 2, cuentas: 1, ...TOKENS(2) }));
    assert.deepEqual(await fallidasConArchivo(), []);
    assert.deepEqual(await mostrados(), [{ dataset_id: D.paradas, veces: 1 }]);
    const [ficha] = await fichasGuardadas();
    assert.equal(ficha.estado, 'revisada');
    assert.equal(ficha.revisada_at, REVISADA_AT);
  });

  const OPERACIONES_DE_PRUEBA = [
    {
      caso: 'sumar, con un año', pregunta: PREGUNTA_2025, salida: SUMAR_2025,
      texto: 'En 2025 subieron 4.500 pasajeros.', resultado: '4.500 pasajeros',
      destacado: { cifra: '4.500', unidad: 'pasajeros', detalle: 'en 2025' }
    },
    {
      caso: 'promediar', pregunta: '¿Cuál es el promedio de pasajeros?',
      salida: plan({ operacion: 'promediar', columna: 'pasajeros', frase: 'En promedio subieron {resultado} por registro.' }),
      texto: 'En promedio subieron 916,67 pasajeros por registro.', resultado: '916,67 pasajeros',
      destacado: { cifra: '916,67', unidad: 'pasajeros', detalle: 'en todo el archivo' }
    },
    {
      caso: 'el mayor', pregunta: '¿Qué parada tuvo más pasajeros?',
      salida: plan({ operacion: 'mayor', columna: 'pasajeros', frase: 'La parada con más subidas fue {fila}, con {resultado}.' }),
      texto: 'La parada con más subidas fue Parada Inventada 1, con 1.500 pasajeros.', resultado: '1.500 pasajeros',
      destacado: { cifra: '1.500', unidad: 'pasajeros', detalle: 'en Parada Inventada 1' }
    },
    {
      caso: 'el menor', pregunta: '¿Qué parada tuvo menos pasajeros?',
      salida: plan({ operacion: 'menor', columna: 'pasajeros', frase: 'La que menos tuvo fue {fila}, con {resultado}.' }),
      texto: 'La que menos tuvo fue Parada Inventada 3, con 300 pasajeros.', resultado: '300 pasajeros',
      destacado: { cifra: '300', unidad: 'pasajeros', detalle: 'en Parada Inventada 3' }
    },
    {
      caso: 'porcentaje', pregunta: '¿Qué porcentaje tiene refugio?',
      salida: plan({
        operacion: 'porcentaje', porcentaje_de: { columna: 'con_refugio', valores: ['Si'] }, frase: 'Tiene refugio el {resultado} de los registros.'
      }),
      texto: 'Tiene refugio el 60,0 % de los registros.', resultado: '60,0 %',
      destacado: { cifra: '60,0 %', unidad: null, detalle: '3 de 5 con dato, en todo el archivo' }
    },
    {
      caso: 'por categoría', pregunta: '¿Cuántos pasajeros hubo por zona?',
      salida: plan({
        operacion: 'sumar', columna: 'pasajeros', agrupar_por: 'zona', frase: 'Estos son los pasajeros por zona, de mayor a menor:'
      }),
      texto: 'Estos son los pasajeros por zona, de mayor a menor:', resultado: null,
      destacado: { cifra: '5.500', unidad: 'pasajeros', detalle: 'en 2 grupos por zona, en todo el archivo' },
      grupos: { columna: 'zona', valor: 'pasajeros', filas: [{ nombre: 'Norte', valor: '3.700' }, { nombre: 'Sur', valor: '1.800' }] }
    }
  ];
  for (const { caso, pregunta, salida, texto, resultado, destacado, grupos = null } of OPERACIONES_DE_PRUEBA) {
    it(`${caso}: la frase del modelo con la cifra del código, el destacado y la cuenta entera como la arman las cuentas`, async () => {
      await guardarFichaDePrueba(SUBIDAS_CSV.id);
      responder({ elegir: cuentaDe(), plantear: salida });
      const { res } = await preguntarCuenta(pregunta);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const { data } = res.body;
      assert.equal(data.tipo, 'cuenta');
      assert.equal(data.texto, texto);
      assert.equal(data.redactado_por_ia, true);
      assert.deepEqual(data.archivo, archivoDeSubidas(SUBIDAS_CSV));
      assert.equal(data.filas, null);
      assert.equal(data.cuenta.resultado, resultado);
      assert.deepEqual(data.cuenta.destacado, destacado);
      assert.deepEqual(data.cuenta.grupos, grupos);
      assert.equal(data.cuenta.abierto, false);
      assert.deepEqual(data.cuenta.como.at(0), COMO_FIJO.archivo);
      assert.deepEqual(data.cuenta.como.at(-1), COMO_FIJO.ficha);
      // Entera, igual a la de las piezas puras: nada del resultado crudo (los nombres de todos los grupos) llega a la respuesta
      const esperada = await cuentaEsperada({ salida, pregunta });
      assert.deepEqual(data.cuenta, esperada.cuenta);
      assert.deepEqual(Object.keys(data.cuenta), ['resultado', 'aviso', 'destacado', 'grupos', 'resto', 'como', 'abierto']);
      assert.equal(data.cuenta.aviso, null);
      assert.equal((await usoDeHoy()).cuentas, 1);
      assert.deepEqual(await fallidasConArchivo(), []);
    });
  }

  it('un filtro que coincide a medias (A5): la frase del código y el aviso en la cuenta; la frase que nombra un filtro que el plan no tiene (Ruling 42), la del código', async () => {
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    const pregunta = '¿Cuántas paradas hay entre Norte y Oeste?';
    const salida = plan({ filtros: [{ columna: 'zona', valores: ['Norte', 'Oeste'] }], frase: 'Entre Norte y Oeste hay {resultado}.' });
    responder({ elegir: cuentaDe(), plantear: salida });
    const { res } = await preguntarCuenta(pregunta);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.deepEqual([data.texto, data.redactado_por_ia], ['Es una parada.', false]);
    assert.equal(data.cuenta.aviso, 'Oeste no figura en el archivo: la cuenta es solo de Norte.');
    assert.deepEqual(data.cuenta.destacado, { cifra: '1', unidad: 'parada', detalle: 'Norte, en 3 registros' });
    assert.deepEqual(data.cuenta.como.find(({ rotulo }) => rotulo === 'Filtros'),
      { rotulo: 'Filtros', texto: 'zona: Norte o Oeste (Oeste no figura en el archivo)' });
    assert.deepEqual(data.cuenta, (await cuentaEsperada({ salida, pregunta })).cuenta);
    // La ficha que vio plantear llega a armarCuenta: «la zona Norte» sin el filtro no sale en la frase del modelo
    responder({ elegir: cuentaDe(), plantear: plan({ frase: 'En la zona Norte hay {resultado}.' }) });
    const sinFiltro = (await preguntarCuenta('¿Cuántas paradas hay en la zona Norte?')).res.body.data;
    assert.deepEqual([sinFiltro.texto, sinFiltro.redactado_por_ia, sinFiltro.cuenta.aviso], ['Son 3 paradas.', false, null]);
    responder({ elegir: cuentaDe(), plantear: plan({ filtros: [{ columna: 'zona', valores: ['Norte'] }], frase: 'En la zona Norte hay {resultado}.' }) });
    const conFiltro = (await preguntarCuenta('¿Cuántas paradas hay en la zona Norte?')).res.body.data;
    assert.deepEqual([conFiltro.texto, conFiltro.redactado_por_ia], ['En la zona Norte hay una parada.', true]);
  });

  it('una frase inválida con un plan válido: la cuenta sale con la frase del código y redactado_por_ia false', async () => {
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    // Un número que no está en la pregunta: una cifra escrita por el modelo
    responder({ elegir: cuentaDe(), plantear: plan({ frase: 'Son 99 en total: {resultado}.' }) });
    const { res } = await preguntarCuenta('¿Cuántas paradas hay?');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.tipo, 'cuenta');
    assert.equal(res.body.data.texto, 'Son 3 paradas.');
    assert.equal(res.body.data.redactado_por_ia, false);
    assert.equal(res.body.data.cuenta.resultado, '3 paradas');
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 2, cuentas: 1, ...TOKENS(2) }));
    assert.deepEqual(await fallidasConArchivo(), []);
  });

  it('una repregunta de una cuenta: «Sigo con» y la memoria, con el título del dataset, llega a plantear', async () => {
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    responder({ elegir: cuentaDe({ usa_memoria: true }), plantear: SUMAR_2025 });
    const memoria = [{ pregunta: '¿Cuántas paradas hay?', respuesta: 'Hay 3 paradas.', dataset_id: D.paradas }];
    const res = await preguntar({ pregunta: '¿Y cuántos pasajeros subieron en 2025?', memoria });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.tipo, 'cuenta');
    assert.equal(res.body.data.sigue_con, FIJOS.paradas.titulo);
    assert.equal(res.body.data.texto, 'En 2025 subieron 4.500 pasajeros.');
    assert.deepEqual(renglonesDe(doble.pedidos[1], 'memoria'), [{ ...memoria[0], dataset_titulo: FIJOS.paradas.titulo }]);
  });

  it('un libro de dos hojas: la hoja vale como una Categoría del plan (la columna fija llega a validarlo) y «Cómo lo calculé» las nombra', async () => {
    // A mano: en la hoja «sur», 800 + 700 + 300 = 1800
    const libro = new ExcelJS.Workbook();
    for (const zona of ['Norte', 'Sur']) {
      const hoja = libro.addWorksheet(zona.toLowerCase());
      hoja.addRow(COLUMNAS_SUBIDAS);
      for (const fila of FILAS_SUBIDAS.filter((deLaZona) => deLaZona[2] === zona)) hoja.addRow(fila);
    }
    const bytes = Buffer.from(await libro.xlsx.writeBuffer());
    conArchivos([SUBIDAS_XLSX], { [SUBIDAS_XLSX.ruta]: bytes });
    const forma = { hojas: [{ nombre: 'norte', columnas: COLUMNAS_SUBIDAS }, { nombre: 'sur', columnas: COLUMNAS_SUBIDAS }] };
    const deUnaHoja = fichaDeSubidas({ forma: FORMA_XLSX, columnas: { pasajeros: { formato: null } } });
    const validada = validarFicha({ ...deUnaHoja, entran: [0, 1], tablas: [{ ...deUnaHoja.tablas[0], hojas: [0, 1] }] }, forma);
    assert.ok(validada.ok, JSON.stringify(validada.errores));
    await guardarFichaDePrueba(SUBIDAS_XLSX.id, { ficha: validada.ficha, forma });
    const salida = plan({
      operacion: 'sumar', columna: 'pasajeros', filtros: [{ columna: 'hoja', valores: ['sur'] }], frase: 'En esa hoja subieron {resultado}.'
    });
    const pregunta = '¿Cuántos pasajeros subieron en la hoja sur?';
    responder({ elegir: cuentaDe(), plantear: salida });
    const { res } = await preguntarCuenta(pregunta);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.equal(data.tipo, 'cuenta');
    assert.equal(data.texto, 'En esa hoja subieron 1.800 pasajeros.');
    assert.deepEqual(data.archivo, archivoDeSubidas(SUBIDAS_XLSX));
    assert.deepEqual(data.cuenta.como.slice(0, 2), [
      { rotulo: 'Archivo', texto: '«Subidas por parada 2025» (XLSX), cargado en el portal el 02/05/2026' },
      { rotulo: 'Hojas', texto: 'norte, sur' }
    ]);
    assert.deepEqual(data.cuenta, (await cuentaEsperada({ archivo: bytes, recurso: SUBIDAS_XLSX, ficha: validada.ficha, salida, pregunta })).cuenta);
    // A plantear, la hoja va primero, como una Categoría con los nombres de las hojas
    assert.deepEqual(renglonesDe(doble.pedidos[1], 'ficha')[0].columnas[0].valores, ['norte', 'sur']);
  });

  it('ninguna fila cumple: el texto fijo con «Cómo lo calculé» abierto; suma a las cuentas y se guarda con su archivo', async () => {
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    const pregunta = '¿Cuántas paradas hay en la zona Oeste?';
    responder({ elegir: cuentaDe(), plantear: plan({ filtros: [{ columna: 'zona', valores: ['Oeste'] }], frase: 'En la zona Oeste hay {resultado}.' }) });
    const { res } = await preguntarCuenta(pregunta);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.equal(data.tipo, 'cuenta');
    assert.equal(data.texto, 'No encontré filas que cumplan eso en este archivo.');
    assert.equal(data.redactado_por_ia, false);
    assert.deepEqual(data.archivo, archivoDeSubidas(SUBIDAS_CSV));
    assert.equal(data.cuenta.abierto, true);
    assert.equal(data.cuenta.resultado, null);
    assert.equal(data.cuenta.destacado, null);
    assert.deepEqual(data.cuenta.como.find(({ rotulo }) => rotulo === 'Filtros'), { rotulo: 'Filtros', texto: 'zona: Oeste' });
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 2, cuentas: 1, ...TOKENS(2) }));
    assert.deepEqual(await fallidasConArchivo(), [fallidaDe(pregunta, SUBIDAS_CSV.id)]);
  });

  it('falta el valor de una columna que «se filtra siempre»: el texto que lo pide, sin cuenta; suma a las cuentas y se guarda', async () => {
    await guardarFichaDePrueba(SUBIDAS_CSV.id, { ficha: fichaDeSubidas({ columnas: { zona: { se_filtra_siempre: true } } }) });
    const pregunta = '¿Qué parada tuvo más pasajeros?';
    responder({ elegir: cuentaDe(), plantear: plan({ operacion: 'mayor', columna: 'pasajeros', frase: 'Fue {fila}, con {resultado}.' }) });
    const { res } = await preguntarCuenta(pregunta);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.equal(data.tipo, 'cuenta');
    assert.equal(data.texto, 'Para esa cuenta necesito saber zona. Puede ser: Norte o Sur.');
    assert.equal(data.redactado_por_ia, false);
    assert.equal(data.cuenta, null);
    assert.deepEqual(data.archivo, archivoDeSubidas(SUBIDAS_CSV));
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 2, cuentas: 1, ...TOKENS(2) }));
    assert.deepEqual(await fallidasConArchivo(), [fallidaDe(pregunta, SUBIDAS_CSV.id)]);
  });

  for (const [caso, salida] of [
    ['una columna que no existe', plan({ operacion: 'sumar', columna: 'pasajeros_totales' })],
    ['una columna con otras mayúsculas', plan({ operacion: 'sumar', columna: 'Pasajeros' })],
    ['un JSON sin la operación', { tabla: 0, frase: 'Hay {resultado}.' }],
    // La pregunta llega a validarPlan: pide pasajeros (la unidad de una columna que se suma) y no paradas ni registros (A1)
    ['contar donde la pregunta pide lo que mide una columna que se suma', plan({ fecha: { anio: 2025, mes: null }, frase: 'En 2025 hubo {resultado}.' })]
  ]) {
    it(`un plan inválido (${caso}): el respaldo con el dataset primero y un error más; nada se calcula y se guarda como cuenta`, async () => {
      await guardarFichaDePrueba(SUBIDAS_CSV.id);
      responder({ elegir: cuentaDe(), plantear: salida });
      const { res } = await preguntarCuenta(PREGUNTA_2025);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const { data } = res.body;
      assert.equal(data.tipo, 'respaldo');
      assert.equal(data.texto, textoDe('respaldo'));
      assert.equal(data.cuenta, null);
      assert.equal(data.archivo, null);
      assert.deepEqual(data.parecidos, [parecidoDe('paradas')]);
      assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 2, errores: 1, ...TOKENS(2) }));
      assert.deepEqual(await fallidasConArchivo(), [fallidaDe(PREGUNTA_2025, SUBIDAS_CSV.id)]);
      assert.equal((await fichasGuardadas())[0].estado, 'revisada');
    });
  }

  it('si el modelo no responde al plantear: «no disponible», un error más y la pregunta guardada como cuenta', async () => {
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    responder({ elegir: cuentaDe() });
    const res = await preguntar({ pregunta: PREGUNTA_2025, dataset_id: D.paradas });
    assert.equal(res.status, 503);
    assert.deepEqual(res.body, NO_DISPONIBLE);
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 2, errores: 1, ...TOKENS(1) }));
    assert.deepEqual(await fallidasConArchivo(), [fallidaDe(PREGUNTA_2025, SUBIDAS_CSV.id)]);
  });

  it('el archivo cortado por filas (más de 20.000): el texto fijo, sin la llamada 2 y sin sumar a las cuentas', async () => {
    const grande = csvDe(['n', 'valor'], Array.from({ length: 20001 }, (_, n) => [n, 5]));
    conArchivos([SUBIDAS_CSV], { [SUBIDAS_CSV.ruta]: grande });
    const forma = { hojas: [{ nombre: null, columnas: ['n', 'valor'] }] };
    const borrador = armarBorrador({ tabla: await archivosDelPortal.leerArchivo({ formato: 'CSV' }, Buffer.from(grande)) });
    await guardarFichaDePrueba(SUBIDAS_CSV.id, { ficha: borrador, forma });
    responder({ elegir: cuentaDe() });
    const pregunta = '¿Cuánto suman los valores?';
    const { res } = await preguntarCuenta(pregunta);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.equal(data.tipo, 'cuenta');
    assert.equal(data.texto, 'Este archivo es más grande de lo que puedo sumar entero. Te muestro el dataset y su archivo.');
    assert.equal(data.redactado_por_ia, false);
    assert.equal(data.cuenta, null);
    assert.deepEqual(data.dataset, datasetDe('paradas'));
    assert.deepEqual(data.archivo, archivoDeSubidas(SUBIDAS_CSV));
    assert.equal(doble.pedidos.length, 1);
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 1, ...TOKENS(1) }));
    assert.deepEqual(await fallidasConArchivo(), [fallidaDe(pregunta, SUBIDAS_CSV.id)]);
    assert.equal((await fichasGuardadas())[0].estado, 'revisada');

    // Sin ficha, lo mismo: a un archivo cortado no se le arma el borrador (nunca sumaría)
    await query('DELETE FROM datito_fichas');
    const sinFicha = await preguntarCuenta(pregunta);
    assert.equal(sinFicha.res.body.data.texto, textoDe('archivo_grande'));
    assert.equal(doble.pedidos.length, 2, 'sin la llamada 2');
    assert.deepEqual(await fichasGuardadas(), []);
    const uso = await usoDeHoy();
    assert.deepEqual([uso.cuentas, uso.cuentas_sin_ficha], [0, 0]);
  });

  it('si la ficha no se puede leer de la base: 500 con «no disponible», el uso anotado con el error y la pregunta guardada', async () => {
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    responder({ elegir: cuentaDe(), plantear: SUMAR_2025 });
    // Sin esta columna, leerFicha falla y la lista de los estados (que no la lee) no
    await query('ALTER TABLE datito_fichas CHANGE copiada_de copiada_de_apartada VARCHAR(64) NULL');
    try {
      const res = await preguntar({ pregunta: PREGUNTA_2025, dataset_id: D.paradas });
      assert.equal(res.status, 500, JSON.stringify(res.body));
      assert.deepEqual(res.body, NO_DISPONIBLE);
      assert.equal(doble.pedidos.length, 1, 'sin la llamada 2');
      assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 1, errores: 1, ...TOKENS(1) }));
      assert.deepEqual(await fallidasConArchivo(), [fallidaDe(PREGUNTA_2025, SUBIDAS_CSV.id)]);
    } finally {
      await query('ALTER TABLE datito_fichas CHANGE copiada_de_apartada copiada_de VARCHAR(64) NULL');
    }
  });

  it('el archivo que no se puede leer: «archivo no legible», como siempre, y se guarda como cuenta con su archivo', async () => {
    // Con un recurso propio: el servidor recuerda por 15 minutos el archivo que no pudo leer
    const rota = { ...SUBIDAS_CSV, id: 'rec-sub-rota', ruta: '/archivos/subidas-rota.csv' };
    await guardarFichaDePrueba(rota.id);
    conArchivos([rota], { [rota.ruta]: { estado: 500, cuerpo: 'error del portal falso' } });
    responder({ elegir: cuentaDe() });
    const { res } = await preguntarCuenta(PREGUNTA_2025);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.tipo, 'dataset');
    assert.equal(res.body.data.texto, textoDe('archivo_no_legible', { nombre: rota.name }));
    assert.deepEqual(res.body.data.archivo, archivoDeSubidas(rota));
    assert.equal(res.body.data.cuenta, null);
    assert.equal(doble.pedidos.length, 1);
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 1, archivos_no_leidos: 1, ...TOKENS(1) }));
    assert.deepEqual(await fallidasConArchivo(), [fallidaDe(PREGUNTA_2025, rota.id)]);
  });
});

describe('una cuenta sobre un archivo sin ficha revisada', () => {
  beforeEach(async () => {
    await ponerCuentas('publicas');
    conArchivos([SUBIDAS_CSV], { [SUBIDAS_CSV.ruta]: CSV_SUBIDAS });
  });
  // Lo que se responde sin ficha revisada: el texto fijo, el dataset y el archivo que eligió el modelo, sin cuenta
  const esSinFicha = (res, recurso = SUBIDAS_CSV) => {
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.equal(data.tipo, 'cuenta');
    assert.equal(data.texto, SIN_FICHA);
    assert.equal(data.redactado_por_ia, false);
    assert.equal(data.cuenta, null);
    assert.equal(data.filas, null);
    assert.deepEqual(data.dataset, datasetDe('paradas'));
    assert.deepEqual(data.archivo, archivoDeSubidas(recurso));
  };

  it('sin ficha: el texto fijo, el borrador creado sin llamar al modelo, la pedida con su archivo y cuentas_sin_ficha + 1', async () => {
    responder({ elegir: cuentaDe() });
    const { res } = await preguntarCuenta(PREGUNTA_2025);
    esSinFicha(res);
    assert.equal(doble.pedidos.length, 1, 'sin la llamada 2 y sin proponer nombres');
    assert.ok(!Object.hasOwn(renglonesDe(doble.pedidos[0], 'candidatos')[0].archivos[0], 'cuentas'));
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 1, cuentas_sin_ficha: 1, ...TOKENS(1) }));
    assert.deepEqual(await fallidasConArchivo(), [fallidaDe(PREGUNTA_2025, SUBIDAS_CSV.id)]);
    // El borrador del código, con la forma del archivo de hoy
    const tabla = await archivosDelPortal.leerArchivo({ formato: 'CSV' }, Buffer.from(CSV_SUBIDAS));
    const borrador = armarBorrador({ tabla });
    assert.equal(borrador.tablas[0].se_cuenta.varias, 'filas');
    assert.equal(borrador.tablas[0].columnas[3].formato, 'punto');
    assert.deepEqual(await fichasGuardadas(), [{
      recurso_id: SUBIDAS_CSV.id, dataset_id: D.paradas, estado: 'sin_revisar', motivo: null, ficha: borrador, forma: FORMA_CSV,
      propuesta_ia: 0, copiada_de: null, revisada_at: null
    }]);

    // La segunda pedida no pisa el borrador y sigue sin la llamada 2
    await query("UPDATE datito_fichas SET creada_at = '2026-01-01 00:00:00'");
    esSinFicha((await preguntarCuenta(PREGUNTA_2025)).res);
    assert.equal(doble.pedidos.length, 2);
    assert.equal((await query("SELECT DATE_FORMAT(creada_at, '%Y-%m-%d') AS creada FROM datito_fichas"))[0].creada, '2026-01-01');
    assert.equal((await usoDeHoy()).cuentas_sin_ficha, 2);
    assert.equal((await fallidasConArchivo()).length, 2);
  });

  for (const [estado, motivo] of [['sin_revisar', null], ['para_revisar', 'Copiada de Subidas por parada 2024: revisala y marcala']]) {
    it(`con la ficha «${estado}»: no suma, sin la llamada 2, y la ficha queda como estaba`, async () => {
      await guardarFichaDePrueba(SUBIDAS_CSV.id, { estado, motivo });
      responder({ elegir: cuentaDe() });
      esSinFicha((await preguntarCuenta(PREGUNTA_2025)).res);
      assert.equal(doble.pedidos.length, 1);
      assert.ok(!Object.hasOwn(renglonesDe(doble.pedidos[0], 'candidatos')[0].archivos[0], 'cuentas'));
      assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 1, cuentas_sin_ficha: 1, ...TOKENS(1) }));
      assert.deepEqual(await fallidasConArchivo(), [fallidaDe(PREGUNTA_2025, SUBIDAS_CSV.id)]);
      const [ficha] = await fichasGuardadas();
      assert.deepEqual([ficha.estado, ficha.motivo], [estado, motivo]);
    });
  }

  it('con un hermano revisado de la misma forma: se copia su ficha «Para revisar», con el formato de los números del CSV, sin calcular', async () => {
    // El de 2024 es un XLSX revisado (sus números no llevan formato); el de 2025, un CSV sin ficha. No son gemelos: otro nombre.
    // El archivo del hermano no está en el portal falso: no se lee
    conArchivos([SUBIDAS_CSV, { ...SUBIDAS_2024, created: '2025-05-02T12:00:00' }], { [SUBIDAS_CSV.ruta]: CSV_SUBIDAS });
    const delHermano = fichaDeSubidas({ forma: FORMA_XLSX, columnas: { pasajeros: { formato: null } } });
    await guardarFichaDePrueba(SUBIDAS_2024.id, { ficha: delHermano, forma: FORMA_XLSX });
    responder({ elegir: cuentaDe({ recurso_id: SUBIDAS_CSV.id }) });
    esSinFicha((await preguntarCuenta(PREGUNTA_2025)).res);
    assert.equal(doble.pedidos.length, 1);
    assert.deepEqual(portal.pedidos.filter((ruta) => ruta.startsWith('/archivos/')), [SUBIDAS_CSV.ruta]);
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 1, cuentas_sin_ficha: 1, ...TOKENS(1) }));
    assert.deepEqual(await fallidasConArchivo(), [fallidaDe(PREGUNTA_2025, SUBIDAS_CSV.id)]);
    const [hermano, copia] = await fichasGuardadas();
    assert.deepEqual([hermano.recurso_id, hermano.estado], [SUBIDAS_2024.id, 'revisada']);
    // La copia: los nombres del hermano, la forma del archivo de hoy y, en el Número sin formato, el del borrador del CSV (Ruling 11)
    assert.deepEqual(copia, {
      recurso_id: SUBIDAS_CSV.id, dataset_id: D.paradas, estado: 'para_revisar',
      motivo: 'Copiada de Subidas por parada 2024: revisala y marcala',
      ficha: fichaDeSubidas({ columnas: { pasajeros: { formato: 'punto' } } }), forma: FORMA_CSV,
      propuesta_ia: 0, copiada_de: SUBIDAS_2024.id, revisada_at: null
    });
    assert.equal(copia.ficha.tablas[0].se_cuenta.varias, 'paradas');
  });

  it('con un hermano CSV revisado: el formato de sus números viaja con la copia (no lo pisa el del borrador)', async () => {
    const hermanoCsv = { ...SUBIDAS_2024, format: 'CSV', created: '2025-05-02T12:00:00' };
    conArchivos([SUBIDAS_CSV, hermanoCsv], { [SUBIDAS_CSV.ruta]: CSV_SUBIDAS });
    await guardarFichaDePrueba(SUBIDAS_2024.id, { ficha: fichaDeSubidas({ columnas: { pasajeros: { formato: 'coma' } } }) });
    responder({ elegir: cuentaDe({ recurso_id: SUBIDAS_CSV.id }) });
    esSinFicha((await preguntarCuenta(PREGUNTA_2025)).res);
    const copia = (await fichasGuardadas()).find((ficha) => ficha.recurso_id === SUBIDAS_CSV.id);
    assert.equal(copia.estado, 'para_revisar');
    assert.equal(copia.ficha.tablas[0].columnas[3].formato, 'coma');
  });

  it('un hermano revisado que ya no está en el catálogo no se copia: se arma el borrador', async () => {
    await guardarFichaDePrueba('rec-sub-que-se-fue');
    responder({ elegir: cuentaDe() });
    esSinFicha((await preguntarCuenta(PREGUNTA_2025)).res);
    const nueva = (await fichasGuardadas()).find((ficha) => ficha.recurso_id === SUBIDAS_CSV.id);
    assert.deepEqual([nueva.estado, nueva.motivo, nueva.copiada_de], ['sin_revisar', null, null]);
    assert.equal(nueva.ficha.tablas[0].se_cuenta.varias, 'filas', 'el borrador, no los nombres del hermano');
  });

  it('la forma cambió (una columna nueva): la ficha revisada pasa a «Para revisar» con el motivo y ese archivo no suma', async () => {
    // La ficha se revisó cuando el archivo no traía con_refugio
    const formaVieja = { hojas: [{ nombre: null, columnas: COLUMNAS_SUBIDAS.slice(0, 4) }] };
    await guardarFichaDePrueba(SUBIDAS_CSV.id, { ficha: fichaDeSubidas({ forma: formaVieja }), forma: formaVieja });
    responder({ elegir: cuentaDe(), plantear: SUMAR_2025 });
    esSinFicha((await preguntarCuenta(PREGUNTA_2025)).res);
    assert.equal(doble.pedidos.length, 1, 'sin la llamada 2');
    assert.ok(renglonesDe(doble.pedidos[0], 'candidatos')[0].archivos[0].cuentas, 'al elegir todavía figuraba revisada');
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 1, cuentas_sin_ficha: 1, ...TOKENS(1) }));
    assert.deepEqual(await fallidasConArchivo(), [fallidaDe(PREGUNTA_2025, SUBIDAS_CSV.id)]);
    const [ficha] = await fichasGuardadas();
    assert.deepEqual([ficha.estado, ficha.motivo], ['para_revisar', 'Cambió: columna nueva con_refugio']);
    assert.deepEqual(ficha.forma, formaVieja, 'la forma revisada no se pisa: la pestaña muestra qué cambió');
    assert.equal(ficha.revisada_at, REVISADA_AT);

    // La pedida siguiente: sigue sin sumar, ya sin la marca al elegir, y el motivo no cambia
    esSinFicha((await preguntarCuenta(PREGUNTA_2025)).res);
    assert.equal(doble.pedidos.length, 2);
    assert.ok(!Object.hasOwn(renglonesDe(doble.pedidos[1], 'candidatos')[0].archivos[0], 'cuentas'));
    assert.equal((await fichasGuardadas())[0].motivo, 'Cambió: columna nueva con_refugio');
  });

  it('el control automático (más de 1 de cada 10 no se lee como número): la ficha pasa a «Para revisar» y se responde como sin ficha', async () => {
    const conTexto = csvDe(COLUMNAS_SUBIDAS, [
      ['2025-01', 'Parada Inventada 1', 'Norte', 1200, 'Si'], ['2025-01', 'Parada Inventada 2', 'Sur', 'muchos', 'No'],
      ['2025-02', 'Parada Inventada 1', 'Norte', 's/d', 'Si']
    ]);
    conArchivos([SUBIDAS_CSV], { [SUBIDAS_CSV.ruta]: conTexto });
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    responder({ elegir: cuentaDe(), plantear: SUMAR_2025 });
    esSinFicha((await preguntarCuenta(PREGUNTA_2025)).res);
    assert.equal(doble.pedidos.length, 2, 'el plan se pidió: el control es de la cuenta');
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 2, cuentas_sin_ficha: 1, ...TOKENS(2) }));
    assert.deepEqual(await fallidasConArchivo(), [fallidaDe(PREGUNTA_2025, SUBIDAS_CSV.id)]);
    const [ficha] = await fichasGuardadas();
    assert.deepEqual([ficha.estado, ficha.motivo], ['para_revisar', 'Muchas filas de pasajeros no se leen como número']);
  });
});

describe('una cuenta con el gemelo (Ruling 24 y Review Focus)', () => {
  beforeEach(() => ponerCuentas('publicas'));

  it('el modelo eligió el CSV sin ficha y su XLSX gemelo está revisado: se lee solo el XLSX, se calcula con él y es el que se muestra', async () => {
    conArchivos([SUBIDAS_CSV, SUBIDAS_XLSX], { [SUBIDAS_CSV.ruta]: CSV_SUBIDAS, [SUBIDAS_XLSX.ruta]: await xlsxDeSubidas() });
    const ficha = fichaDeSubidas({ forma: FORMA_XLSX, columnas: { pasajeros: { formato: null } } });
    await guardarFichaDePrueba(SUBIDAS_XLSX.id, { ficha, forma: FORMA_XLSX });
    responder({ elegir: cuentaDe({ recurso_id: SUBIDAS_CSV.id }), plantear: SUMAR_2025 });
    const { res } = await preguntarCuenta(PREGUNTA_2025);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.equal(data.tipo, 'cuenta');
    assert.equal(data.texto, 'En 2025 subieron 4.500 pasajeros.');
    assert.deepEqual(data.archivo, archivoDeSubidas(SUBIDAS_XLSX));
    assert.deepEqual(data.cuenta.como.slice(0, 2), [
      { rotulo: 'Archivo', texto: '«Subidas por parada 2025» (XLSX), cargado en el portal el 02/05/2026' },
      { rotulo: 'Hoja', texto: 'subidas' }
    ]);
    // Una sola lectura por pedido: el CSV no se baja, y no se le arma un borrador
    assert.deepEqual(portal.pedidos.filter((ruta) => ruta.startsWith('/archivos/')), [SUBIDAS_XLSX.ruta]);
    assert.deepEqual((await fichasGuardadas()).map((guardada) => guardada.recurso_id), [SUBIDAS_XLSX.id]);
    // Al elegir, la marca va solo en el revisado; a plantear, el archivo leído
    const [elegir, plantear] = doble.pedidos;
    assert.deepEqual(renglonesDe(elegir, 'candidatos')[0].archivos.map(({ id, cuentas }) => [id, cuentas]),
      [[SUBIDAS_CSV.id, undefined], [SUBIDAS_XLSX.id, true]]);
    assert.deepEqual(datoDe(plantear, 'archivo'), { nombre: SUBIDAS_XLSX.name, cargado: '2026-05-02' });
    assert.deepEqual(renglonesDe(plantear, 'ficha')[0].hojas, ['subidas']);
    assert.deepEqual(await usoDeHoy(), usoCon({ preguntas: 1, llamadas: 2, cuentas: 1, ...TOKENS(2) }));
    assert.deepEqual(await fallidasConArchivo(), []);
  });

  it('el modelo eligió el XLSX sin ficha y su CSV gemelo está revisado: los números se leen con el formato del CSV leído (Ruling 10)', async () => {
    // El CSV escribe «1.200,50»: con el formato del archivo elegido (un XLSX, con punto) no se leería. El XLSX no está en el portal
    // falso: si se pidiera, daría 404. A mano: 1200,50 + 800,25 = 2000,75 en 2025
    const conComa = 'periodo,parada,zona,pasajeros,con_refugio\n2025-01,Parada Inventada 1,Norte,"1.200,50",Si\n'
      + '2025-02,Parada Inventada 2,Sur,"800,25",No\n2026-01,Parada Inventada 1,Norte,"1.000",Si\n';
    conArchivos([SUBIDAS_XLSX, SUBIDAS_CSV], { [SUBIDAS_CSV.ruta]: conComa });
    const ficha = fichaDeSubidas({ columnas: { pasajeros: { formato: 'coma' } } });
    await guardarFichaDePrueba(SUBIDAS_CSV.id, { ficha });
    responder({ elegir: cuentaDe({ recurso_id: SUBIDAS_XLSX.id }), plantear: SUMAR_2025 });
    const { res } = await preguntarCuenta(PREGUNTA_2025);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.equal(data.tipo, 'cuenta');
    assert.equal(data.texto, 'En 2025 subieron 2.000,75 pasajeros.');
    assert.deepEqual(data.cuenta.destacado, { cifra: '2.000,75', unidad: 'pasajeros', detalle: 'en 2025' });
    assert.deepEqual(data.archivo, archivoDeSubidas(SUBIDAS_CSV));
    assert.deepEqual(data.cuenta, (await cuentaEsperada({ archivo: conComa, ficha, salida: SUMAR_2025, pregunta: PREGUNTA_2025 })).cuenta);
    assert.deepEqual(portal.pedidos.filter((ruta) => ruta.startsWith('/archivos/')), [SUBIDAS_CSV.ruta]);
    assert.equal((await fichasGuardadas())[0].estado, 'revisada');
  });

  it('con varios gemelos revisados se lee el de carga más nueva, aunque no sea el primero del portal', async () => {
    // El GeoJSON gemelo, más viejo y primero en el portal, no está en el portal falso: si se pidiera, daría 404
    const geojson = { id: 'rec-sub-geo', name: SUBIDAS_CSV.name, format: 'GeoJSON', ruta: '/archivos/subidas-2025.geojson', created: '2026-04-01T12:00:00' };
    conArchivos([geojson, SUBIDAS_CSV, SUBIDAS_XLSX], { [SUBIDAS_CSV.ruta]: CSV_SUBIDAS, [SUBIDAS_XLSX.ruta]: await xlsxDeSubidas() });
    await guardarFichaDePrueba(geojson.id);
    await guardarFichaDePrueba(SUBIDAS_XLSX.id, { ficha: fichaDeSubidas({ forma: FORMA_XLSX, columnas: { pasajeros: { formato: null } } }), forma: FORMA_XLSX });
    responder({ elegir: cuentaDe({ recurso_id: SUBIDAS_CSV.id }), plantear: SUMAR_2025 });
    const { res } = await preguntarCuenta(PREGUNTA_2025);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.texto, 'En 2025 subieron 4.500 pasajeros.');
    assert.deepEqual(res.body.data.archivo, archivoDeSubidas(SUBIDAS_XLSX));
    assert.deepEqual(portal.pedidos.filter((ruta) => ruta.startsWith('/archivos/')), [SUBIDAS_XLSX.ruta]);
  });

  it('un gemelo revisado cargado antes que el elegido no se usa: se lee el elegido, que sin ficha no suma (Ruling 43)', async () => {
    // Un XLSX que no se actualizó junto con su CSV daría la cifra de antes. El XLSX no está en el portal falso: si se pidiera, daría 404
    const viejo = { ...SUBIDAS_XLSX, created: '2026-03-01T12:00:00' };
    conArchivos([SUBIDAS_CSV, viejo], { [SUBIDAS_CSV.ruta]: CSV_SUBIDAS });
    await guardarFichaDePrueba(SUBIDAS_XLSX.id, { ficha: fichaDeSubidas({ forma: FORMA_XLSX, columnas: { pasajeros: { formato: null } } }), forma: FORMA_XLSX });
    responder({ elegir: cuentaDe({ recurso_id: SUBIDAS_CSV.id }), plantear: SUMAR_2025 });
    const { res } = await preguntarCuenta(PREGUNTA_2025);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.texto, SIN_FICHA);
    assert.equal(res.body.data.cuenta, null);
    assert.deepEqual(res.body.data.archivo, archivoDeSubidas(SUBIDAS_CSV));
    assert.deepEqual(portal.pedidos.filter((ruta) => ruta.startsWith('/archivos/')), [SUBIDAS_CSV.ruta]);
    assert.equal(doble.pedidos.length, 1, 'sin plantear');
    // El mismo día, sí (el portal sube los dos juntos): lo prueban los casos de arriba
  });

  it('sin un gemelo revisado se lee el que eligió el modelo: otro nombre, o el mismo formato, no es un gemelo', async () => {
    // El de 2024 está revisado pero no es gemelo (otro nombre): el CSV elegido se lee, y sin ficha no suma (se copia la del hermano)
    conArchivos([SUBIDAS_CSV, SUBIDAS_2024], { [SUBIDAS_CSV.ruta]: CSV_SUBIDAS });
    await guardarFichaDePrueba(SUBIDAS_2024.id, { ficha: fichaDeSubidas({ forma: FORMA_XLSX, columnas: { pasajeros: { formato: null } } }), forma: FORMA_XLSX });
    responder({ elegir: cuentaDe({ recurso_id: SUBIDAS_CSV.id }), plantear: SUMAR_2025 });
    const { res } = await preguntarCuenta(PREGUNTA_2025);
    assert.equal(res.body.data.texto, SIN_FICHA);
    assert.deepEqual(res.body.data.archivo, archivoDeSubidas(SUBIDAS_CSV));
    assert.deepEqual(portal.pedidos.filter((ruta) => ruta.startsWith('/archivos/')), [SUBIDAS_CSV.ruta]);
  });

  it('el gemelo revisado cambió de forma: no se prueba con el otro archivo; pasa a «Para revisar» y se responde sin ficha, con el archivo elegido', async () => {
    conArchivos([SUBIDAS_CSV, SUBIDAS_XLSX], { [SUBIDAS_CSV.ruta]: CSV_SUBIDAS, [SUBIDAS_XLSX.ruta]: await xlsxDeSubidas() });
    const formaVieja = { hojas: [{ nombre: 'subidas', columnas: COLUMNAS_SUBIDAS.slice(0, 4) }] };
    await guardarFichaDePrueba(SUBIDAS_XLSX.id, { ficha: fichaDeSubidas({ forma: formaVieja, columnas: { pasajeros: { formato: null } } }), forma: formaVieja });
    responder({ elegir: cuentaDe({ recurso_id: SUBIDAS_CSV.id }), plantear: SUMAR_2025 });
    const { res } = await preguntarCuenta(PREGUNTA_2025);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.texto, SIN_FICHA);
    assert.equal(res.body.data.cuenta, null);
    assert.deepEqual(res.body.data.archivo, archivoDeSubidas(SUBIDAS_CSV));
    assert.deepEqual(portal.pedidos.filter((ruta) => ruta.startsWith('/archivos/')), [SUBIDAS_XLSX.ruta]);
    assert.equal(doble.pedidos.length, 1);
    const guardadas = await fichasGuardadas();
    assert.deepEqual(guardadas.map(({ recurso_id: id, estado, motivo }) => [id, estado, motivo]),
      [[SUBIDAS_XLSX.id, 'para_revisar', 'Cambió: columna nueva con_refugio']]);
    // La pedida queda en el archivo que eligió el modelo (Ruling 28)
    assert.deepEqual(await fallidasConArchivo(), [fallidaDe(PREGUNTA_2025, SUBIDAS_CSV.id)]);
    assert.equal((await usoDeHoy()).cuentas_sin_ficha, 1);
  });
});

describe('cuándo están disponibles las cuentas (spec 3.1)', () => {
  const estado = async (token) => (await api.get('/datito/estado', { token })).body.data;
  const LIMITES = { persona_hora: 10, conexion_hora: 60, sitio_dia: 500 };
  beforeEach(async () => {
    conArchivos([SUBIDAS_CSV], { [SUBIDAS_CSV.ruta]: CSV_SUBIDAS });
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    responder({ elegir: cuentaDe(), plantear: SUMAR_2025 });
  });
  // Como en la entrega 1: el texto de hoy, el archivo leído solo para mostrarlo, sin la marca al elegir y sin tocar las fichas
  const esComoLaEntrega1 = async (res) => {
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.equal(data.tipo, 'cuenta');
    assert.equal(data.texto, 'Todavía no hago cuentas: eso llega pronto. Te muestro el dataset y su archivo para que la hagas.');
    assert.equal(data.redactado_por_ia, false);
    assert.equal(data.cuenta, null);
    assert.deepEqual(data.archivo, archivoDeSubidas(SUBIDAS_CSV));
    assert.ok(doble.pedidos.every(esElegir), 'sin la llamada 2');
    assert.ok(!Object.hasOwn(renglonesDe(doble.pedidos.at(-1), 'candidatos')[0].archivos[0], 'cuentas'));
    const uso = await usoDeHoy();
    assert.deepEqual([uso.cuentas, uso.cuentas_sin_ficha], [0, 0]);
  };

  it('apagadas (como nacen): el texto de hoy aunque haya una ficha revisada, y la pregunta guardada con su archivo', async () => {
    const { res } = await preguntarCuenta(PREGUNTA_2025);
    await esComoLaEntrega1(res);
    await esComoLaEntrega1((await preguntarCuenta(PREGUNTA_2025, { token: usuarios.admin.token })).res);
    assert.deepEqual(await fallidasConArchivo(), [fallidaDe(PREGUNTA_2025, SUBIDAS_CSV.id), fallidaDe(PREGUNTA_2025, SUBIDAS_CSV.id)]);
    assert.deepEqual(await estado(), { disponible: true, limites: LIMITES, cuentas: false });
    assert.deepEqual(await estado(usuarios.admin.token), { disponible: true, limites: LIMITES, cuentas: false });
  });

  it('apagadas y sin ficha: tampoco se arma el borrador', async () => {
    await query('DELETE FROM datito_fichas');
    await esComoLaEntrega1((await preguntarCuenta(PREGUNTA_2025)).res);
    assert.deepEqual(await fichasGuardadas(), []);
  });

  it('en piloto: sin sesión, con un lector o con un colaborador, el texto de hoy; con administración, la cuenta', async () => {
    await ponerCuentas('piloto');
    await esComoLaEntrega1((await preguntarCuenta(PREGUNTA_2025)).res);
    await esComoLaEntrega1((await preguntarCuenta(PREGUNTA_2025, { token: usuarios.lector.token })).res);
    await esComoLaEntrega1((await preguntarCuenta(PREGUNTA_2025, { token: usuarios.colaborador.token })).res);
    assert.equal((await fallidasConArchivo()).length, 3);
    for (const clave of ['admin', 'editor', 'superadmin']) {
      const { res } = await preguntarCuenta(PREGUNTA_2025, { token: usuarios[clave].token });
      assert.equal(res.status, 200, `${clave}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.data.texto, 'En 2025 subieron 4.500 pasajeros.', clave);
      assert.equal(res.body.data.cuenta.resultado, '4.500 pasajeros', clave);
      assert.ok(renglonesDe(doble.pedidos.at(-2), 'candidatos')[0].archivos[0].cuentas, clave);
    }
    assert.equal((await usoDeHoy()).cuentas, 3);
    assert.equal((await fallidasConArchivo()).length, 3, 'las que salen no se guardan');
    assert.deepEqual(await estado(), { disponible: true, limites: LIMITES, cuentas: false });
    assert.deepEqual(await estado(usuarios.lector.token), { disponible: true, limites: LIMITES, cuentas: false });
    assert.deepEqual(await estado(usuarios.colaborador.token), { disponible: true, limites: LIMITES, cuentas: false });
    assert.deepEqual(await estado(usuarios.editor.token), { disponible: true, limites: LIMITES, cuentas: true });
    assert.deepEqual(await estado(usuarios.admin.token), { disponible: true, limites: LIMITES, cuentas: true });
  });

  it('públicas: para todos; con Datito en piloto valen como piloto (y sin Datito, /estado no dice nada de las cuentas)', async () => {
    await ponerCuentas('publicas');
    const { res } = await preguntarCuenta(PREGUNTA_2025);
    assert.equal(res.body.data.cuenta.resultado, '4.500 pasajeros');
    assert.deepEqual(await estado(), { disponible: true, limites: LIMITES, cuentas: true });

    await ponerCuentas('publicas', 'piloto');
    assert.deepEqual(await estado(), { disponible: false });
    assert.deepEqual(await estado(usuarios.lector.token), { disponible: false });
    assert.deepEqual(await estado(usuarios.admin.token), { disponible: true, limites: LIMITES, cuentas: true });
    assert.deepEqual((await preguntar({ pregunta: PREGUNTA_2025, dataset_id: D.paradas })).body, NO_DISPONIBLE);
    const conSesion = await preguntarCuenta(PREGUNTA_2025, { token: usuarios.admin.token });
    assert.equal(conSesion.res.body.data.cuenta.resultado, '4.500 pasajeros');

    await ponerCuentas('publicas', 'apagado');
    assert.deepEqual(await estado(usuarios.admin.token), { disponible: false });
  });

  it('sin la clave de la API, /estado no ofrece las cuentas aunque estén en públicas', async () => {
    await ponerCuentas('publicas');
    assert.deepEqual((await apiSinClave.get('/datito/estado', { token: usuarios.admin.token })).body.data, { disponible: false });
  });
});

describe('las cuentas, llamando al servicio con un ahora fijo', () => {
  const congelar = (tabla) => {
    for (const fila of tabla.filas) Object.freeze(fila);
    for (const fuente of tabla.fuentes) Object.freeze(fuente.columnas);
    Object.freeze(tabla.filas);
    Object.freeze(tabla.columnas);
    Object.freeze(tabla.fuentes);
    return Object.freeze(tabla);
  };
  let ipsDeCuentas = 0;
  const preguntarAlServicio = (deps, { esAdmin = false, ...cambios } = {}) => servicio.responderPregunta({
    pedido: pedidoDe({ pregunta: PREGUNTA_2025, datasetId: D.paradas, ...cambios }), esAdmin, ip: `203.0.113.${(ipsDeCuentas++ % 250) + 1}`,
    ahora: AHORA
  }, deps);
  const fallidasDelServicio = () => query('SELECT motivo, recurso_id FROM datito_fallidas ORDER BY id');
  beforeEach(async () => {
    await ponerCuentas('publicas');
    conArchivos([SUBIDAS_CSV], { [SUBIDAS_CSV.ruta]: CSV_SUBIDAS });
  });

  it('a plantear le llega el hoy de la pregunta, y la tabla, que comparten las preguntas en curso, no se cambia', async () => {
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    responder({ elegir: cuentaDe(), plantear: SUMAR_2025 });
    const deps = depsDePrueba();
    // La tabla congelada: si la cuenta (o la ficha para plantear) la cambiara, tiraría
    deps.archivos = { ...deps.archivos, leer: async (recurso, buffer) => congelar(await archivosDelPortal.leerArchivo(recurso, buffer)) };
    for (const _vez of [1, 2]) {
      const { status, cuerpo } = await preguntarAlServicio(deps);
      assert.equal(status, 200, JSON.stringify(cuerpo));
      assert.equal(cuerpo.data.texto, 'En 2025 subieron 4.500 pasajeros.');
      assert.equal(datoDe(doble.pedidos.at(-1), 'hoy'), '2026-11-30');
    }
    assert.deepEqual(await usoDel('2026-11-30'), usoCon({ preguntas: 2, llamadas: 4, cuentas: 2, ...TOKENS(4) }));
    assert.deepEqual(await fallidasDelServicio(), []);
  });

  it('si no se puede crear el borrador, la respuesta sale igual: sin ficha', async () => {
    responder({ elegir: cuentaDe() });
    const falla = async () => { throw new Error('la base se cayó'); };
    for (const rotas of [{ crearFicha: falla }, { fichasDelDataset: falla }]) {
      const { status, cuerpo } = await preguntarAlServicio(depsDePrueba({ datos: { ...datos, ...rotas } }));
      assert.equal(status, 200, JSON.stringify(cuerpo));
      assert.equal(cuerpo.data.texto, SIN_FICHA);
    }
    assert.deepEqual(await fichasGuardadas(), []);
    assert.equal((await usoDel('2026-11-30')).errores, 0, 'no es un error del modelo');
  });

  it('si no se puede pasar la ficha a «Para revisar» (la forma cambió o el control), la respuesta sale igual y nada se calcula', async () => {
    const falla = async () => { throw new Error('la base se cayó'); };
    const deps = depsDePrueba({ datos: { ...datos, marcarParaRevisar: falla } });
    // La forma cambió
    const formaVieja = { hojas: [{ nombre: null, columnas: COLUMNAS_SUBIDAS.slice(0, 4) }] };
    await guardarFichaDePrueba(SUBIDAS_CSV.id, { ficha: fichaDeSubidas({ forma: formaVieja }), forma: formaVieja });
    responder({ elegir: cuentaDe(), plantear: SUMAR_2025 });
    const cambiada = await preguntarAlServicio(deps);
    assert.equal(cambiada.status, 200, JSON.stringify(cambiada.cuerpo));
    assert.equal(cambiada.cuerpo.data.texto, SIN_FICHA);
    assert.equal(doble.pedidos.length, 1);
    // El control automático
    await query('DELETE FROM datito_fichas');
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    servicio.olvidarLecturas();
    await query('DELETE FROM datito_archivos');
    conArchivos([SUBIDAS_CSV], { [SUBIDAS_CSV.ruta]: csvDe(COLUMNAS_SUBIDAS, [['2025-01', 'P1', 'Norte', 'muchos', 'Si'], ['2025-02', 'P2', 'Sur', 7, 'No']]) });
    const delControl = await preguntarAlServicio(deps);
    assert.equal(delControl.status, 200, JSON.stringify(delControl.cuerpo));
    assert.equal(delControl.cuerpo.data.texto, SIN_FICHA);
    assert.equal(delControl.cuerpo.data.cuenta, null);
    assert.equal((await fichasGuardadas())[0].estado, 'revisada', 'no se pudo marcar: la próxima pregunta lo vuelve a intentar');
    assert.equal((await usoDel('2026-11-30')).cuentas_sin_ficha, 2);
  });

  it('un archivo cuya forma no entra en una ficha (más de 30 hojas, Ruling 6): sin ficha, y no se crea nada', async () => {
    responder({ elegir: cuentaDe() });
    const deps = depsDePrueba();
    const hojas = Array.from({ length: 31 }, (_, n) => `hoja ${n + 1}`);
    deps.archivos = {
      ...deps.archivos,
      leer: async () => ({
        columnas: ['hoja', 'valor'], filas: hojas.map((hoja) => [hoja, '1']), cortado: false, cortado_filas: false, cortado_columnas: false,
        fuentes: hojas.map((nombre) => ({ nombre, columnas: ['valor'] }))
      })
    };
    const { status, cuerpo } = await preguntarAlServicio(deps);
    assert.equal(status, 200, JSON.stringify(cuerpo));
    assert.equal(cuerpo.data.texto, SIN_FICHA);
    assert.deepEqual(await fichasGuardadas(), []);
    assert.deepEqual(await fallidasDelServicio(), [{ motivo: 'cuenta', recurso_id: SUBIDAS_CSV.id }]);
    assert.equal((await usoDel('2026-11-30')).cuentas_sin_ficha, 1);
  });

  it('el gemelo revisado no se puede leer: «archivo no legible» con el archivo que se intentó, sin probar con el que eligió el modelo', async () => {
    conArchivos([SUBIDAS_CSV, SUBIDAS_XLSX], { [SUBIDAS_CSV.ruta]: CSV_SUBIDAS });
    await guardarFichaDePrueba(SUBIDAS_XLSX.id, { ficha: fichaDeSubidas({ forma: FORMA_XLSX, columnas: { pasajeros: { formato: null } } }), forma: FORMA_XLSX });
    responder({ elegir: cuentaDe({ recurso_id: SUBIDAS_CSV.id }), plantear: SUMAR_2025 });
    const { status, cuerpo } = await preguntarAlServicio(depsDePrueba());
    assert.equal(status, 200, JSON.stringify(cuerpo));
    assert.equal(cuerpo.data.tipo, 'dataset');
    assert.equal(cuerpo.data.texto, textoDe('archivo_no_legible', { nombre: SUBIDAS_XLSX.name }));
    assert.deepEqual(cuerpo.data.archivo, archivoDeSubidas(SUBIDAS_XLSX), 'el enlace es el del archivo que no se pudo abrir');
    assert.deepEqual(portal.pedidos.filter((ruta) => ruta.startsWith('/archivos/')), [SUBIDAS_XLSX.ruta]);
    assert.equal(doble.pedidos.length, 1);
    assert.deepEqual(await fallidasDelServicio(), [{ motivo: 'cuenta', recurso_id: SUBIDAS_CSV.id }]);
  });

  // La tabla no queda tomada mientras se plantea (Ruling 29): después de la llamada se vuelve a pedir, a la memoria del proceso
  // o a la caché de la base, sin bajar nunca el archivo (Ruling 30). `antes` corre cuando el pedido de plantear ya salió hacia
  // el modelo, entre las dos lecturas
  const conAlgoAlPlantear = (antes) => {
    const modelo = crearModelo({ apiKey: CLAVE_DE_PRUEBA, baseURL: doble.url, tiempoLimite: 150 });
    return { ...modelo, plantear: async (entrada) => { await antes(); return modelo.plantear(entrada); } };
  };
  // Como si la caché hubiera vencido y otra pregunta hubiera leído lo que el portal tiene ahora en ese recurso: la fila de la
  // caché pasa a tener otra tabla, y la copia de la memoria de este proceso ya no está
  const reemplazarEnLaCache = async (archivo) => {
    servicio.olvidarLecturas();
    await query('DELETE FROM datito_archivos');
    const tabla = await archivosDelPortal.leerArchivo({ formato: 'CSV' }, Buffer.from(archivo));
    assert.equal(await datos.guardarArchivo(SUBIDAS_CSV.id, `${portal.url}${SUBIDAS_CSV.ruta}`, tabla, AHORA), true);
  };
  const vaciarLaCache = async () => {
    servicio.olvidarLecturas();
    await query('DELETE FROM datito_archivos');
  };
  const bajadasDeSubidas = () => portal.pedidos.filter((ruta) => ruta === SUBIDAS_CSV.ruta).length;

  it('la tabla se soltó de la memoria mientras se planteaba: la cuenta sale igual, releída de la caché y sin volver a bajar el archivo', async () => {
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    responder({ elegir: cuentaDe(), plantear: SUMAR_2025 });
    let soltar = false;
    let leidasDeLaCache = 0;
    const deps = depsDePrueba({
      modelo: conAlgoAlPlantear(() => { if (soltar) servicio.olvidarLecturas(); }),
      datos: { ...datos, leerArchivoGuardado: async (...argumentos) => { leidasDeLaCache++; return datos.leerArchivoGuardado(...argumentos); } }
    });
    // Sin soltarla: después de plantear es la misma tabla de la memoria del proceso, sin leer la caché
    const recordada = await preguntarAlServicio(deps);
    assert.equal(recordada.cuerpo.data.texto, 'En 2025 subieron 4.500 pasajeros.');
    assert.equal(leidasDeLaCache, 0);
    // Soltada mientras se plantea (otras dos preguntas usaron otros archivos, o pasaron 5 minutos): se lee de la caché
    soltar = true;
    const releida = await preguntarAlServicio(deps);
    assert.equal(releida.status, 200, JSON.stringify(releida.cuerpo));
    assert.equal(releida.cuerpo.data.texto, 'En 2025 subieron 4.500 pasajeros.');
    assert.deepEqual(releida.cuerpo.data.cuenta.destacado, { cifra: '4.500', unidad: 'pasajeros', detalle: 'en 2025' });
    assert.equal(leidasDeLaCache, 1);
    assert.equal(bajadasDeSubidas(), 1, 'el archivo se bajó una sola vez');
    assert.deepEqual(await usoDel('2026-11-30'), usoCon({ preguntas: 2, llamadas: 4, cuentas: 2, ...TOKENS(4) }));
  });

  it('la caché se vació mientras se planteaba (Ruling 30): «no pude abrir el archivo», sin bajarlo otra vez y sin calcular nada', async () => {
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    responder({ elegir: cuentaDe(), plantear: SUMAR_2025 });
    const { status, cuerpo } = await preguntarAlServicio(depsDePrueba({ modelo: conAlgoAlPlantear(vaciarLaCache) }));
    assert.equal(status, 200, JSON.stringify(cuerpo));
    assert.equal(cuerpo.data.tipo, 'dataset');
    assert.equal(cuerpo.data.texto, textoDe('archivo_no_legible', { nombre: SUBIDAS_CSV.name }));
    assert.deepEqual(cuerpo.data.archivo, archivoDeSubidas(SUBIDAS_CSV));
    assert.equal(cuerpo.data.cuenta, null);
    assert.equal(bajadasDeSubidas(), 1, 'la segunda vez no se le pide el archivo al portal');
    assert.equal((await query('SELECT COUNT(*) AS n FROM datito_archivos'))[0].n, 0);
    assert.equal((await fichasGuardadas())[0].estado, 'revisada');
    assert.deepEqual(await usoDel('2026-11-30'), usoCon({ preguntas: 1, llamadas: 2, archivos_no_leidos: 1, ...TOKENS(2) }));
    assert.deepEqual(await fallidasDelServicio(), [{ motivo: 'cuenta', recurso_id: SUBIDAS_CSV.id }]);
    // La pregunta siguiente lo baja de nuevo (no quedó recordado como un archivo que falla) y la cuenta sale
    const siguiente = await preguntarAlServicio(depsDePrueba());
    assert.equal(siguiente.cuerpo.data.texto, 'En 2025 subieron 4.500 pasajeros.');
    assert.equal(bajadasDeSubidas(), 2);
  });

  it('una tabla que no quedó en la caché no se va a poder volver a pedir: «no pude abrir el archivo» antes de pagar la llamada 2', async () => {
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    responder({ elegir: cuentaDe(), plantear: SUMAR_2025 });
    for (const guardarArchivo of [async () => false, async () => { throw new Error('la caché se cayó'); }]) {
      const { status, cuerpo } = await preguntarAlServicio(depsDePrueba({ datos: { ...datos, guardarArchivo } }));
      assert.equal(status, 200, JSON.stringify(cuerpo));
      assert.equal(cuerpo.data.tipo, 'dataset');
      assert.equal(cuerpo.data.texto, textoDe('archivo_no_legible', { nombre: SUBIDAS_CSV.name }));
    }
    assert.ok(doble.pedidos.every(esElegir), 'sin la llamada 2');
    assert.deepEqual(await usoDel('2026-11-30'), usoCon({ preguntas: 2, llamadas: 2, archivos_no_leidos: 2, ...TOKENS(2) }));
    assert.equal((await fichasGuardadas())[0].estado, 'revisada');
  });

  it('la forma del archivo cambió mientras se planteaba: nada se calcula, la ficha pasa a «Para revisar» y se responde sin ficha', async () => {
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    responder({ elegir: cuentaDe(), plantear: SUMAR_2025 });
    const conOtraColumna = csvDe([...COLUMNAS_SUBIDAS, 'observacion'], FILAS_SUBIDAS.map((fila) => [...fila, 'Inventada']));
    const { status, cuerpo } = await preguntarAlServicio(depsDePrueba({ modelo: conAlgoAlPlantear(() => reemplazarEnLaCache(conOtraColumna)) }));
    assert.equal(status, 200, JSON.stringify(cuerpo));
    assert.equal(cuerpo.data.tipo, 'cuenta');
    assert.equal(cuerpo.data.texto, SIN_FICHA);
    assert.equal(cuerpo.data.cuenta, null);
    assert.equal(bajadasDeSubidas(), 1);
    const [ficha] = await fichasGuardadas();
    assert.deepEqual([ficha.estado, ficha.motivo], ['para_revisar', 'Cambió: columna nueva observacion']);
    assert.deepEqual(await usoDel('2026-11-30'), usoCon({ preguntas: 1, llamadas: 2, cuentas_sin_ficha: 1, ...TOKENS(2) }));
    assert.deepEqual(await fallidasDelServicio(), [{ motivo: 'cuenta', recurso_id: SUBIDAS_CSV.id }]);
  });

  it('el archivo pasó a estar cortado por filas mientras se planteaba: su texto, y nada se calcula', async () => {
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    responder({ elegir: cuentaDe(), plantear: SUMAR_2025 });
    // Con la misma forma y más de 20.000 filas
    const grande = csvDe(COLUMNAS_SUBIDAS, Array.from({ length: 20001 }, (_, n) => ['2025-01', `Parada Inventada ${n}`, 'Norte', 1, 'Si']));
    const { status, cuerpo } = await preguntarAlServicio(depsDePrueba({ modelo: conAlgoAlPlantear(() => reemplazarEnLaCache(grande)) }));
    assert.equal(status, 200, JSON.stringify(cuerpo));
    assert.equal(cuerpo.data.tipo, 'cuenta');
    assert.equal(cuerpo.data.texto, textoDe('archivo_grande'));
    assert.equal(cuerpo.data.cuenta, null);
    assert.equal(bajadasDeSubidas(), 1);
    assert.equal((await fichasGuardadas())[0].estado, 'revisada');
    assert.deepEqual(await usoDel('2026-11-30'), usoCon({ preguntas: 1, llamadas: 2, ...TOKENS(2) }));
    assert.deepEqual(await fallidasDelServicio(), [{ motivo: 'cuenta', recurso_id: SUBIDAS_CSV.id }]);
  });

  it('sin ficha, la tabla tampoco se cambia: el borrador y la copia del hermano se arman sobre la tabla congelada', async () => {
    conArchivos([SUBIDAS_CSV, { ...SUBIDAS_2024, created: '2025-05-02T12:00:00' }], { [SUBIDAS_CSV.ruta]: CSV_SUBIDAS });
    responder({ elegir: cuentaDe({ recurso_id: SUBIDAS_CSV.id }) });
    const deps = depsDePrueba();
    deps.archivos = { ...deps.archivos, leer: async (recurso, buffer) => congelar(await archivosDelPortal.leerArchivo(recurso, buffer)) };
    // El borrador
    const conBorrador = await preguntarAlServicio(deps);
    assert.equal(conBorrador.status, 200, JSON.stringify(conBorrador.cuerpo));
    assert.equal(conBorrador.cuerpo.data.texto, SIN_FICHA);
    assert.deepEqual((await fichasGuardadas()).map(({ recurso_id: id, estado }) => [id, estado]), [[SUBIDAS_CSV.id, 'sin_revisar']]);
    // La copia del hermano, con el formato de los números del borrador del CSV (Ruling 11)
    await query('DELETE FROM datito_fichas');
    await guardarFichaDePrueba(SUBIDAS_2024.id, { ficha: fichaDeSubidas({ forma: FORMA_XLSX, columnas: { pasajeros: { formato: null } } }), forma: FORMA_XLSX });
    const conCopia = await preguntarAlServicio(deps);
    assert.equal(conCopia.status, 200, JSON.stringify(conCopia.cuerpo));
    assert.equal(conCopia.cuerpo.data.texto, SIN_FICHA);
    const copia = (await fichasGuardadas()).find((ficha) => ficha.recurso_id === SUBIDAS_CSV.id);
    assert.deepEqual([copia.estado, copia.copiada_de, copia.ficha.tablas[0].columnas[3].formato], ['para_revisar', SUBIDAS_2024.id, 'punto']);
    assert.equal((await usoDel('2026-11-30')).errores, 0);
  });

  it('si no se pueden leer los estados de las fichas, la pregunta sigue sin las marcas al elegir (y la cuenta sale igual)', async () => {
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    responder({ elegir: cuentaDe(), plantear: SUMAR_2025 });
    const deps = depsDePrueba({ datos: { ...datos, estadosDeLasFichas: async () => { throw new Error('la base se cayó'); } } });
    const { status, cuerpo } = await preguntarAlServicio(deps);
    assert.equal(status, 200, JSON.stringify(cuerpo));
    assert.ok(!Object.hasOwn(renglonesDe(doble.pedidos[0], 'candidatos')[0].archivos[0], 'cuentas'));
    assert.equal(cuerpo.data.cuenta.resultado, '4.500 pasajeros');
  });

  it('con las cuentas no disponibles no se leen las fichas: ni los estados ni la del archivo', async () => {
    await ponerCuentas('piloto');
    await guardarFichaDePrueba(SUBIDAS_CSV.id);
    responder({ elegir: cuentaDe(), plantear: SUMAR_2025 });
    const noSeLee = async () => { throw new Error('con las cuentas no disponibles, las fichas no se leen'); };
    const deps = depsDePrueba({
      datos: { ...datos, estadosDeLasFichas: noSeLee, leerFicha: noSeLee, fichasDelDataset: noSeLee, crearFicha: noSeLee, marcarParaRevisar: noSeLee }
    });
    const sinSesion = await preguntarAlServicio(deps);
    assert.equal(sinSesion.status, 200, JSON.stringify(sinSesion.cuerpo));
    assert.equal(sinSesion.cuerpo.data.texto, textoDe('cuenta'));
    assert.equal(sinSesion.cuerpo.data.cuenta, null);
    assert.deepEqual(await fallidasDelServicio(), [{ motivo: 'cuenta', recurso_id: SUBIDAS_CSV.id }]);
    // Con una sesión de administración, sí (con los datos de verdad)
    const conSesion = await preguntarAlServicio(depsDePrueba(), { esAdmin: true });
    assert.equal(conSesion.cuerpo.data.cuenta.resultado, '4.500 pasajeros');
  });
});

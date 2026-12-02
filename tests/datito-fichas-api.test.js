// Datito en Datasets, entrega 2 (spec 2026-12-01-datito-fichas-y-cuentas, secciones 2, 3.5, 4.1, 4.3 y 6): la API de las fichas
// de los archivos (GET /api/datito/fichas, POST /api/datito/fichas/:recurso_id/abrir y PUT /api/datito/fichas/:recurso_id) y el
// nombre del archivo en «Lo que falló» de GET /api/datito/config (Ruling 2), de punta a punta: la app real, una base de prueba
// propia (rpad_test_datito_fichas_api), el doble de la API de Anthropic (tests/dobles/anthropic.js) y un portal falso
// (tests/dobles/portal.js).
//
// Ningún test llama a la API real ni al portal real: el servidor principal arranca con ANTHROPIC_API_KEY = 'clave-de-prueba' y
// DATITO_ANTHROPIC_BASE_URL en el doble, y el de «sin clave», sin la clave (iniciarServidor la pone vacía, que dotenv no pisa).
// Este proceso pisa las dos variables antes de arrancar nada. Los datasets, las personas, los archivos y las cifras son
// inventados. Cada servidor recuerda en su proceso los archivos que no pudo leer (15 minutos): el archivo roto se usa solo para
// eso.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import ExcelJS from 'exceljs';
import { crearBaseDePrueba, iniciarServidor, crearCliente, crearUsuariosPrueba, cerrarDb, query } from './helpers.js';
import { iniciarDobleDeAnthropic, CLAVE_DE_PRUEBA, mensaje, errorHttp } from './dobles/anthropic.js';
import { iniciarPortalFalso } from './dobles/portal.js';
import { ahoraArgentina, hoyArgentina } from '../services/notasDigitalesCalendario.js';
import {
  formaDe, armarBorrador, aplicarPropuesta, validarFicha, limpiarOrigenes, vistaDeLaFicha, fichaParaProponer, adaptarFicha,
  MENSAJES_DE_LA_FICHA
} from '../services/datitoFichas.js';
import { validarPropuesta } from '../services/datitoReglas.js';
import { MENSAJES_DEL_CUERPO } from '../middleware/cuerpo.js';

// Los textos fijos de la pestaña, tal cual
const TEXTOS = Object.freeze({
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
const NO_EXISTE = Object.freeze({ success: false, error: TEXTOS.no_existe });
const COLUMNAS_DE_USO = ['preguntas', 'llamadas', 'redactadas', 'errores', 'archivos_no_leidos', 'votos_si', 'cuentas',
  'cuentas_sin_ficha', 'tokens_entrada', 'tokens_salida', 'tokens_cache_escritura', 'tokens_cache_lectura'];
const USO_CERO = Object.freeze(Object.fromEntries(COLUMNAS_DE_USO.map((columna) => [columna, 0])));
const usoCon = (cambios) => ({ ...USO_CERO, ...cambios });
// Lo que cuesta cada llamada en el doble: 1200 de entrada y 80 de salida, con la caché en null
const UNA_LLAMADA = Object.freeze({ llamadas: 1, tokens_entrada: 1200, tokens_salida: 80 });
const HORA = /^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/;

// =====================================================
// Los datos inventados
// =====================================================
const FIJOS = Object.freeze({
  pasajeros: { titulo: 'Pasajeros inventados', slug: 'pasajeros-inventados', descripcion: 'Pasajeros inventados por línea y por mes.' },
  plantel: { titulo: 'Plantel inventado', slug: 'plantel-inventado', descripcion: 'Agentes inventados por área.' },
  ferias: { titulo: 'Ferias inventadas', slug: 'ferias-inventadas', descripcion: 'Ferias dadas de baja.', activo: 0 }
});
const D = {};

const COLUMNAS = ['periodo', 'linea', 'pasajeros'];
const FILAS = [
  ['2026-01', 'Línea Inventada 1', '1200'], ['2026-01', 'Línea Inventada 2', '800'],
  ['2026-02', 'Línea Inventada 1', '1500'], ['2026-02', 'Línea Inventada 2', '700']
];
const csvDe = (columnas, filas) => `${[columnas, ...filas].map((fila) => fila.join(',')).join('\n')}\n`;
const CSV_2026 = csvDe(COLUMNAS, FILAS);
const CSV_2025 = csvDe(COLUMNAS, FILAS.map(([periodo, ...resto]) => [periodo.replace('2026', '2025'), ...resto]));
// El mismo archivo, con una columna nueva: la forma cambió
const CSV_CON_BOLETOS = csvDe([...COLUMNAS, 'boletos'], FILAS.map((fila) => [...fila, '10']));
const FORMA = Object.freeze({ hojas: [{ nombre: null, columnas: COLUMNAS }] });
const FORMA_CON_BOLETOS = Object.freeze({ hojas: [{ nombre: null, columnas: [...COLUMNAS, 'boletos'] }] });
// Más filas de las que lee el lector (20.000): cortado por filas
const CSV_GRANDE = `viaje,pasajeros\n${Array.from({ length: 20001 }, (_, i) => `${i},1`).join('\n')}\n`;

// Un libro de 31 hojas con datos: su forma no entra en una ficha (Ruling 6)
const libroDe31Hojas = async () => {
  const libro = new ExcelJS.Workbook();
  for (let i = 1; i <= 31; i++) {
    const hoja = libro.addWorksheet(`Hoja ${i}`);
    hoja.addRow(['dato']);
    hoja.addRow([i]);
  }
  return Buffer.from(await libro.xlsx.writeBuffer());
};

// Un libro inventado: cada hoja, `[nombre, columnas, filas]`
const libroDe = async (hojas) => {
  const libro = new ExcelJS.Workbook();
  for (const [nombre, columnas, filas] of hojas) {
    const hoja = libro.addWorksheet(nombre);
    hoja.addRow(columnas);
    for (const fila of filas) hoja.addRow(fila);
  }
  return Buffer.from(await libro.xlsx.writeBuffer());
};

let ARCHIVOS;
const RECURSOS = Object.freeze({
  r2026: { id: 'rec-pas-2026', name: 'Pasajeros 2026', format: 'CSV', ruta: '/archivos/pasajeros-2026.csv', created: '2026-05-02T12:00:00' },
  r2025: { id: 'rec-pas-2025', name: 'Pasajeros 2025', format: 'CSV', ruta: '/archivos/pasajeros-2025.csv', created: '2025-05-02T12:00:00' },
  pdf: { id: 'rec-pas-pdf', name: 'Informe', format: 'PDF', ruta: '/archivos/informe.pdf', created: '2026-05-02T12:00:00' },
  rota: { id: 'rec-pas-rota', name: 'Pasajeros rota', format: 'CSV', ruta: '/archivos/rota.csv', created: '2024-01-01T12:00:00' },
  grande: { id: 'rec-pas-grande', name: 'Pasajeros por viaje', format: 'CSV', ruta: '/archivos/viajes.csv', created: '2024-02-01T12:00:00' },
  hojas: { id: 'rec-pas-hojas', name: 'Libro de 31 hojas', format: 'XLSX', ruta: '/archivos/libro.xlsx', created: '2024-03-01T12:00:00' },
  plantel: { id: 'rec-pla-xlsx', name: 'Plantel 2026', format: 'XLSX', ruta: '/archivos/plantel.xlsx', created: '2026-03-01T12:00:00' },
  sedes: { id: 'rec-pla-geo', name: 'Sedes', format: 'GeoJSON', ruta: '/archivos/sedes.geojson', created: '2026-02-01T12:00:00' },
  sinNombre: { id: 'rec-pla-sin-nombre', name: '', format: 'CSV', ruta: '/archivos/sin-nombre.csv', created: '2026-01-01T12:00:00' },
  ferias: { id: 'rec-fer', name: 'Ferias', format: 'CSV', ruta: '/archivos/ferias.csv', created: '2026-01-01T12:00:00' },
  soloEnElPortal: { id: 'rec-solo', name: 'Solo en el portal', format: 'CSV', ruta: '/archivos/solo.csv', created: '2026-01-01T12:00:00' }
});
const recursosDe = (url, lista) => lista.map(({ ruta, ...recurso }) => ({ ...recurso, url: `${url}${ruta}` }));
const PAQUETES = (url) => [
  {
    name: 'pasajeros-inventados', tags: [], groups: [],
    resources: recursosDe(url, [RECURSOS.r2026, RECURSOS.r2025, RECURSOS.pdf, RECURSOS.rota, RECURSOS.grande, RECURSOS.hojas])
  },
  { name: 'plantel-inventado', tags: [], groups: [], resources: recursosDe(url, [RECURSOS.plantel, RECURSOS.sedes, RECURSOS.sinNombre]) },
  { name: 'ferias-inventadas', tags: [], groups: [], resources: recursosDe(url, [RECURSOS.ferias]) },
  { name: 'solo-en-el-portal', tags: [], groups: [], resources: recursosDe(url, [RECURSOS.soloEnElPortal]) }
];

// La propuesta de Haiku para la ficha de los pasajeros (por tablas: Ruling 1)
const PROPUESTA = Object.freeze({
  tablas: [{
    cada_fila: { una: 'un registro mensual', varias: 'registros mensuales' },
    se_cuenta: { una: 'un registro mensual', varias: 'registros mensuales' },
    columnas: [
      { nombre: 'periodo', que_es: 'El mes del registro.', unidad: null },
      { nombre: 'linea', que_es: 'La línea de colectivo.', unidad: null },
      { nombre: 'pasajeros', que_es: 'Los pasajeros que subieron en el mes.', unidad: 'pasajeros' }
    ]
  }]
});

let base, dbReal, doble, portal, servidor, sinClave, api, apiSinClave, usuarios, pool, archivos, servicio, datos;

before(async () => {
  dbReal = process.env.DB_NAME;
  base = await crearBaseDePrueba('rpad_test_datito_fichas_api');
  process.env.DB_NAME = base.nombre;
  doble = await iniciarDobleDeAnthropic();
  // Este proceso nunca usa la clave del .env: la pisa antes de arrancar nada
  process.env.ANTHROPIC_API_KEY = CLAVE_DE_PRUEBA;
  process.env.DATITO_ANTHROPIC_BASE_URL = doble.url;
  ARCHIVOS = Object.freeze({
    [RECURSOS.r2026.ruta]: CSV_2026,
    [RECURSOS.r2025.ruta]: CSV_2025,
    [RECURSOS.rota.ruta]: { estado: 500, cuerpo: 'error del portal falso' },
    [RECURSOS.grande.ruta]: CSV_GRANDE,
    [RECURSOS.hojas.ruta]: await libroDe31Hojas(),
    [RECURSOS.ferias.ruta]: CSV_2026,
    [RECURSOS.soloEnElPortal.ruta]: CSV_2026
  });
  portal = await iniciarPortalFalso({ paquetes: PAQUETES, archivos: ARCHIVOS });
  const comun = { DB_NAME: base.nombre, ANTHROPIC_API_KEY: CLAVE_DE_PRUEBA, DATITO_ANTHROPIC_BASE_URL: doble.url, DATITO_PORTAL_URL: portal.url };
  const { ANTHROPIC_API_KEY: _clave, ...sinLaClave } = comun;
  [servidor, sinClave] = await Promise.all([iniciarServidor({ env: comun }), iniciarServidor({ env: sinLaClave })]);
  api = crearCliente(servidor.url);
  apiSinClave = crearCliente(sinClave.url);
  usuarios = await crearUsuariosPrueba(api, {
    admin: 'admin', editor: 'editor', superadmin: 'superadmin', lector: 'lector', colaborador: 'colaborador'
  });

  const areaId = (await query("INSERT INTO areas (nombre) VALUES ('Dirección de Pruebas Inventada')")).insertId;
  for (const [clave, fijo] of Object.entries(FIJOS)) {
    D[clave] = (await query(
      `INSERT INTO datasets (titulo, descripcion, area_id, frecuencia_id, proxima_actualizacion, tema_principal_id, url_dataset, activo)
       VALUES (?, ?, ?, 1, '2030-12-31', 1, ?, ?)`,
      [fijo.titulo, fijo.descripcion, areaId, `https://datos.comodoro.gov.ar/dataset/${fijo.slug}`, fijo.activo ?? 1]
    )).insertId;
  }
  // Los servicios usan el pool: se importan después de apuntar DB_NAME a la base de prueba
  pool = (await import('../config/database.js')).default;
  archivos = await import('../services/datitoArchivos.js');
  servicio = await import('../services/datito.js');
  datos = await import('../services/datitoDatos.js');
});

after(async () => {
  await pool?.end();
  await cerrarDb();
  await Promise.all([servidor?.detener(), sinClave?.detener()]);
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
  // Público, sin catálogo leído y con la limpieza recién hecha (no corre en el medio de un test)
  await query(
    `UPDATE datito_config SET estado = 'publico', cuentas = 'apagadas', catalogo_at = NULL, cambiado_por = NULL, cambiado_at = NULL,
       limpieza_at = ? WHERE id = 1`,
    [ahoraArgentina()]
  );
  doble.pedidos.length = 0;
  doble.responder(() => mensaje(PROPUESTA));
  portal.pedidos.length = 0;
  portal.cambiar({ paquetes: PAQUETES, archivos: ARCHIVOS });
});

// =====================================================
// Ayudas
// =====================================================
const enLaRuta = (recursoId) => encodeURIComponent(recursoId);
const listar = (token = usuarios.admin.token, cliente = api) => cliente.get('/datito/fichas', { token });
const abrir = (recursoId, { token = usuarios.admin.token, cliente = api } = {}) => cliente.post(`/datito/fichas/${enLaRuta(recursoId)}/abrir`,
  {}, { token });
const guardar = (recursoId, cuerpo, { token = usuarios.admin.token, cliente = api } = {}) => cliente.put(`/datito/fichas/${enLaRuta(recursoId)}`,
  cuerpo, { token });
const abrirBien = async (recursoId, opciones) => {
  const res = await abrir(recursoId, opciones);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.data;
};

const usoDeHoy = async () => {
  const [fila] = await query('SELECT * FROM datito_uso WHERE fecha = ?', [hoyArgentina()]);
  return fila === undefined ? null : Object.fromEntries(COLUMNAS_DE_USO.map((columna) => [columna, Number(fila[columna])]));
};
const fichaGuardada = async (recursoId) => {
  const [fila] = await query(
    `SELECT recurso_id, dataset_id, estado, motivo, ficha, forma, propuesta_ia, copiada_de, revisada_por, cambiada_por,
            DATE_FORMAT(revisada_at, '%Y-%m-%d %H:%i:%s') AS revisada_at, DATE_FORMAT(cambiada_at, '%Y-%m-%d %H:%i:%s') AS cambiada_at
     FROM datito_fichas WHERE recurso_id = ?`,
    [recursoId]
  );
  if (fila === undefined) return null;
  return {
    ...fila, dataset_id: Number(fila.dataset_id), propuesta_ia: Number(fila.propuesta_ia), ficha: JSON.parse(fila.ficha),
    forma: JSON.parse(fila.forma), revisada_por: fila.revisada_por === null ? null : Number(fila.revisada_por),
    cambiada_por: fila.cambiada_por === null ? null : Number(fila.cambiada_por)
  };
};
const cantidadDeFichas = async () => Number((await query('SELECT COUNT(*) AS n FROM datito_fichas'))[0].n);
const ponerFicha = (recursoId, { datasetId = D.pasajeros, ficha, forma = FORMA, estado = 'revisada', motivo = null } = {}) => query(
  `INSERT INTO datito_fichas (recurso_id, dataset_id, estado, motivo, ficha, forma, revisada_por, revisada_at, creada_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, '2026-11-27 08:00:00')`,
  [recursoId, datasetId, estado, motivo, JSON.stringify(ficha), JSON.stringify(forma),
    estado === 'revisada' ? usuarios.admin.id : null, estado === 'revisada' ? '2026-11-28 09:30:00' : null]
);
const ponerEstado = (estado) => query('UPDATE datito_config SET estado = ? WHERE id = 1', [estado]);
// Corre `fn` con una columna de datito_fichas renombrada (una consulta que la nombra falla) y la devuelve siempre
const conUnaColumnaApartada = async (columna, tipo, fn) => {
  await query(`ALTER TABLE datito_fichas CHANGE ${columna} ${columna}_apartada ${tipo}`);
  try {
    await fn();
  } finally {
    await query(`ALTER TABLE datito_fichas CHANGE ${columna}_apartada ${columna} ${tipo}`);
  }
};
// El portal sirve otro contenido para un archivo; la caché de la base se vacía, así el servidor lo vuelve a bajar
const cambiarArchivo = async (ruta, contenido) => {
  portal.cambiar({ archivos: { ...ARCHIVOS, [ruta]: contenido } });
  await query('DELETE FROM datito_archivos');
};

// Lo que hace el servidor, con las piezas puras: la tabla leída, su forma y su borrador
const leido = async (contenido = CSV_2026, formato = 'CSV') => {
  const tabla = await archivos.leerArchivo({ formato }, Buffer.from(contenido));
  const forma = formaDe(tabla);
  return { tabla, forma, borrador: armarBorrador({ tabla, forma }) };
};
const conLaPropuesta = (ficha) => {
  const validada = validarPropuesta(PROPUESTA, ficha);
  assert.ok(validada.ok);
  return aplicarPropuesta(ficha, validada.propuesta);
};
// La ficha validada, como la deja la pestaña
const valida = (ficha, forma = FORMA) => {
  const validada = validarFicha(ficha, forma);
  assert.ok(validada.ok, JSON.stringify(validada.errores));
  return validada.ficha;
};
// La ficha de los pasajeros revisada, con sus nombres
const fichaRevisada = async () => {
  const { borrador } = await leido();
  const ficha = structuredClone(borrador);
  ficha.tablas[0].cada_fila = { una: 'un registro', varias: 'registros', origen: null };
  ficha.tablas[0].aclaracion = 'Datos inventados para las pruebas.';
  ficha.tablas[0].columnas[2].unidad = 'pasajeros';
  return valida(ficha);
};

// La respuesta de abrir y de guardar para los pasajeros 2026, con lo que cambia en cada caso
const ENCABEZADO_2026 = () => ({
  recurso_id: 'rec-pas-2026', nombre: 'Pasajeros 2026', formato: 'CSV', dataset_id: D.pasajeros, dataset_titulo: FIJOS.pasajeros.titulo,
  cargado: '2026-05-02'
});
const abierta = async ({ ficha, contenido = CSV_2026, ...cambios }) => {
  const { tabla, forma } = await leido(contenido);
  return {
    ...ENCABEZADO_2026(), filas: tabla.filas.length, ficha, forma, vista: vistaDeLaFicha({ tabla, forma, ficha }), estado: 'sin_revisar',
    motivo: null, revisada_por: null, revisada_at: null, propuesta_ia: false, aviso: null, aviso_ia: null, ...cambios
  };
};

// Lo que llegó al doble: lo que va entre cada etiqueta del mensaje
const contenido = (pedido) => {
  const { content } = pedido.messages[0];
  return typeof content === 'string' ? content : content.map((bloque) => bloque.text).join('');
};
const entre = (pedido, etiqueta) => contenido(pedido).match(new RegExp(`<${etiqueta}>\\n([\\s\\S]*?)\\n</${etiqueta}>`))[1];
const esProponer = (pedido) => Boolean(pedido.output_config?.format?.schema?.required?.includes('tablas'));

// =====================================================
// Los permisos (spec 4.3: authMiddleware y adminOnly)
// =====================================================
describe('los permisos', () => {
  const LAS_TRES = (recursoId = 'rec-pas-2026') => [
    ['GET', '/datito/fichas'], ['POST', `/datito/fichas/${recursoId}/abrir`], ['PUT', `/datito/fichas/${recursoId}`]
  ];
  const pedir = (metodo, ruta, token) => {
    if (metodo === 'GET') return api.get(ruta, { token });
    return metodo === 'POST' ? api.post(ruta, {}, { token }) : api.put(ruta, { ficha: {}, forma: FORMA }, { token });
  };

  it('sin sesión, 401; el lector y el colaborador, 403; y nada se lee ni se escribe', async () => {
    for (const [metodo, ruta] of LAS_TRES()) {
      assert.equal((await pedir(metodo, ruta)).status, 401, `${metodo} ${ruta}`);
      for (const rol of ['lector', 'colaborador']) {
        const res = await pedir(metodo, ruta, usuarios[rol].token);
        assert.equal(res.status, 403, `${rol}: ${metodo} ${ruta}`);
        assert.equal(res.body.success, false);
      }
    }
    assert.equal(await cantidadDeFichas(), 0);
    assert.deepEqual(portal.pedidos, []);
    assert.deepEqual(doble.pedidos, []);
  });

  it('el editor, el admin y el superadmin: 200 en las tres', async () => {
    for (const rol of ['editor', 'admin', 'superadmin']) {
      const { token } = usuarios[rol];
      assert.equal((await listar(token)).status, 200, rol);
      const ficha = await abrirBien('rec-pas-2026', { token });
      const res = await guardar('rec-pas-2026', { ficha: ficha.ficha, forma: ficha.forma }, { token });
      assert.equal(res.status, 200, `${rol}: ${JSON.stringify(res.body)}`);
    }
  });
});

// =====================================================
// La lista (spec 4.1 y 4.3)
// =====================================================
describe('GET /api/datito/fichas', () => {
  const fallida = (recursoId, motivo = 'cuenta', dias = 0) => query(
    `INSERT INTO datito_fallidas (creada_at, pregunta, motivo, dataset_id, recurso_id)
     VALUES (CAST(? AS DATETIME) - INTERVAL ? DAY, '¿Cuántos pasajeros inventados hay?', ?, ?, ?)`,
    [ahoraArgentina(), dias, motivo, D.pasajeros, recursoId]
  );

  it('los archivos legibles de los datasets activos, con su estado, su motivo y sus pedidas de 90 días, y las cantidades', async () => {
    const ficha = await fichaRevisada();
    await ponerFicha('rec-pas-2025', { ficha });
    await ponerFicha('rec-pla-xlsx', { datasetId: D.plantel, ficha, estado: 'para_revisar', motivo: 'Cambió: columna nueva boletos' });
    await ponerFicha('rec-pla-geo', { datasetId: D.plantel, ficha, estado: 'sin_revisar' });
    for (let i = 0; i < 3; i++) await fallida('rec-pas-2025');
    for (let i = 0; i < 2; i++) await fallida('rec-pas-2026');
    await fallida('rec-pla-xlsx');
    // No cuentan: una de hace 91 días, una que no es una cuenta, una sin archivo y la de un archivo que no es legible
    await fallida('rec-pas-hojas', 'cuenta', 91);
    await fallida('rec-pas-hojas', 'sin_filas');
    await fallida(null);
    await fallida('rec-pas-pdf');
    // Con Datito apagado, la pestaña igual anda: es de administración
    await ponerEstado('apagado');

    const res = await listar();
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const archivo = (recurso, dataset, cargado, cambios = {}) => ({
      recurso_id: recurso.id, nombre: recurso.name === '' ? recurso.format : recurso.name, formato: recurso.format,
      dataset_id: D[dataset], dataset_titulo: FIJOS[dataset].titulo, cargado, estado: 'sin_ficha', motivo: null, pedidas: 0, revisada_at: null,
      ...cambios
    });
    assert.deepEqual(res.body, {
      success: true,
      data: {
        // Por pedidas y después por dataset y archivo; sin el PDF, sin el dataset dado de baja y sin el que no está en el RPAD
        archivos: [
          archivo(RECURSOS.r2025, 'pasajeros', '2025-05-02', { estado: 'revisada', pedidas: 3, revisada_at: '2026-11-28 09:30:00' }),
          archivo(RECURSOS.r2026, 'pasajeros', '2026-05-02', { pedidas: 2 }),
          archivo(RECURSOS.plantel, 'plantel', '2026-03-01', { estado: 'para_revisar', motivo: 'Cambió: columna nueva boletos', pedidas: 1 }),
          archivo(RECURSOS.hojas, 'pasajeros', '2024-03-01'),
          archivo(RECURSOS.grande, 'pasajeros', '2024-02-01'),
          archivo(RECURSOS.rota, 'pasajeros', '2024-01-01'),
          // Sin nombre en el portal, se nombra por su formato
          archivo(RECURSOS.sinNombre, 'plantel', '2026-01-01'),
          archivo(RECURSOS.sedes, 'plantel', '2026-02-01', { estado: 'sin_revisar' })
        ],
        // «Pedidas sin ficha»: sin revisar del todo y con al menos una pedida
        cantidades: { pedidas_sin_ficha: 2, para_revisar: 1, revisadas: 1, todas: 8 }
      }
    });
    // Solo la lista: ningún archivo se bajó ni se llamó al modelo
    assert.deepEqual(portal.pedidos.filter((pedido) => pedido.startsWith('/archivos/')), []);
    assert.deepEqual(doble.pedidos, []);
  });

  it('un error inesperado: 500 con el mensaje fijo, sin nada de la base', async () => {
    await conUnaColumnaApartada('motivo', 'VARCHAR(300) NULL', async () => {
      const res = await listar();
      assert.equal(res.status, 500);
      assert.deepEqual(res.body, { success: false, error: 'Error al obtener las fichas de Datito' });
    });
  });

  it('sin nada guardado, todos sin ficha', async () => {
    const { data } = (await listar(usuarios.editor.token)).body;
    assert.equal(data.archivos.length, 8);
    assert.ok(data.archivos.every((archivo) => archivo.estado === 'sin_ficha' && archivo.pedidas === 0));
    assert.deepEqual(data.cantidades, { pedidas_sin_ficha: 0, para_revisar: 0, revisadas: 0, todas: 8 });
  });
});

// =====================================================
// Abrir (spec 2.2, 2.4, 3.5 y 4.3)
// =====================================================
describe('POST /api/datito/fichas/:recurso_id/abrir', () => {
  it('la primera vez: arma el borrador, Haiku propone los nombres (con la marca de la IA) y su llamada suma al uso del día', async () => {
    const data = await abrirBien('rec-pas-2026');
    const { tabla, borrador } = await leido();
    const conPropuesta = conLaPropuesta(borrador);
    assert.equal(conPropuesta.tablas[0].cada_fila.origen, 'ia');
    assert.deepEqual(data, await abierta({ ficha: conPropuesta, propuesta_ia: true }));

    // Una sola llamada, proponer, con el dataset, el archivo y 3 ejemplos por columna
    assert.equal(doble.pedidos.length, 1);
    const [pedido] = doble.pedidos;
    assert.ok(esProponer(pedido));
    assert.deepEqual(JSON.parse(entre(pedido, 'dataset')), { titulo: FIJOS.pasajeros.titulo, descripcion: FIJOS.pasajeros.descripcion });
    assert.deepEqual(JSON.parse(entre(pedido, 'archivo')), { nombre: 'Pasajeros 2026' });
    assert.deepEqual(entre(pedido, 'ficha').split('\n').map((renglon) => JSON.parse(renglon)),
      fichaParaProponer({ tabla, ficha: borrador }).tablas);

    // En la base: la ficha con la propuesta y la forma de hoy; el uso del día sin preguntas ni cupos
    const guardada = await fichaGuardada('rec-pas-2026');
    assert.deepEqual({ ...guardada, cambiada_at: null }, {
      recurso_id: 'rec-pas-2026', dataset_id: D.pasajeros, estado: 'sin_revisar', motivo: null, ficha: conPropuesta, forma: FORMA,
      propuesta_ia: 1, copiada_de: null, revisada_por: null, cambiada_por: null, revisada_at: null, cambiada_at: null
    });
    assert.deepEqual(await usoDeHoy(), usoCon(UNA_LLAMADA));
    assert.equal(Number((await query('SELECT COUNT(*) AS n FROM datito_cupos'))[0].n), 0);
  });

  it('la segunda vez no vuelve a llamar: la ficha es la guardada', async () => {
    const primera = await abrirBien('rec-pas-2026');
    const segunda = await abrirBien('rec-pas-2026');
    assert.deepEqual(segunda, primera);
    assert.equal(doble.pedidos.length, 1);
    assert.deepEqual(await usoDeHoy(), usoCon(UNA_LLAMADA));
  });

  it('sin la clave: el borrador sin nombres y el aviso; al abrirla de nuevo con la clave, propone', async () => {
    const data = await abrirBien('rec-pas-2026', { cliente: apiSinClave });
    const { borrador } = await leido();
    assert.deepEqual(data, await abierta({ ficha: borrador, aviso_ia: TEXTOS.sin_propuesta }));
    assert.deepEqual(doble.pedidos, []);
    assert.equal(await usoDeHoy(), null);

    const conClave = await abrirBien('rec-pas-2026');
    assert.deepEqual(conClave, await abierta({ ficha: conLaPropuesta(borrador), propuesta_ia: true }));
    assert.equal(doble.pedidos.length, 1);
  });

  it('una propuesta inválida: el borrador sin nombres y el aviso; suma la llamada y un error, y se vuelve a intentar', async () => {
    const mala = structuredClone(PROPUESTA);
    mala.tablas[0].columnas[0].nombre = 'no_existe';
    doble.responder(() => mensaje(mala));
    const data = await abrirBien('rec-pas-2026');
    const { borrador } = await leido();
    assert.deepEqual(data, await abierta({ ficha: borrador, aviso_ia: TEXTOS.sin_propuesta }));
    assert.deepEqual(await usoDeHoy(), usoCon({ ...UNA_LLAMADA, errores: 1 }));
    assert.equal((await fichaGuardada('rec-pas-2026')).propuesta_ia, 0);

    doble.responder(() => mensaje(PROPUESTA));
    assert.equal((await abrirBien('rec-pas-2026')).propuesta_ia, true);
    assert.equal(doble.pedidos.length, 2);
  });

  it('si el modelo falla: el borrador sin nombres y el aviso, con la llamada y el error en el uso del día', async () => {
    doble.responder(() => errorHttp(500, 'api_error', 'Falla inventada del doble.'));
    const data = await abrirBien('rec-pas-2026');
    const { borrador } = await leido();
    assert.deepEqual(data, await abierta({ ficha: borrador, aviso_ia: TEXTOS.sin_propuesta }));
    assert.deepEqual(await usoDeHoy(), usoCon({ llamadas: 1, errores: 1 }));
  });

  it('después de un «Guardar» de una persona, la IA ya no propone (Ruling 20, M1)', async () => {
    const sinNombres = await abrirBien('rec-pas-2026', { cliente: apiSinClave });
    const res = await guardar('rec-pas-2026', { ficha: sinNombres.ficha, forma: sinNombres.forma });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const data = await abrirBien('rec-pas-2026');
    assert.deepEqual(doble.pedidos, []);
    assert.equal(data.aviso_ia, null);
    assert.equal(data.propuesta_ia, false);
    assert.deepEqual(data.ficha, sinNombres.ficha);
  });

  it('un archivo nuevo con la forma de un hermano revisado: la copia «Para revisar», sin llamar a la IA (Ruling 20, M2)', async () => {
    const ficha = await fichaRevisada();
    await ponerFicha('rec-pas-2025', { ficha });
    const data = await abrirBien('rec-pas-2026');
    assert.deepEqual(data, await abierta({
      ficha, estado: 'para_revisar', motivo: 'Copiada de Pasajeros 2025: revisala y marcala'
    }));
    assert.deepEqual(doble.pedidos, []);
    const guardada = await fichaGuardada('rec-pas-2026');
    assert.deepEqual([guardada.estado, guardada.copiada_de, guardada.propuesta_ia], ['para_revisar', 'rec-pas-2025', 0]);
  });

  it('la forma cambió: pasa a «Para revisar» con su motivo y devuelve la ficha sobre la forma de hoy, sin guardarla', async () => {
    const ficha = await fichaRevisada();
    await ponerFicha('rec-pas-2026', { ficha });
    await cambiarArchivo(RECURSOS.r2026.ruta, CSV_CON_BOLETOS);
    const data = await abrirBien('rec-pas-2026');
    const hoy = await leido(CSV_CON_BOLETOS);
    const adaptada = adaptarFicha({ ficha, formaAnterior: FORMA, tabla: hoy.tabla, forma: hoy.forma });
    assert.deepEqual(adaptada.tablas[0].columnas.map((columna) => columna.nombre), [...COLUMNAS, 'boletos']);
    assert.equal(adaptada.tablas[0].aclaracion, 'Datos inventados para las pruebas.');
    assert.deepEqual(data, await abierta({
      contenido: CSV_CON_BOLETOS, ficha: adaptada, estado: 'para_revisar', motivo: 'Cambió: columna nueva boletos',
      revisada_por: 'Test admin', revisada_at: '2026-11-28 09:30:00'
    }));
    assert.deepEqual(doble.pedidos, []);
    // En la base, la ficha y la forma de antes: abrir no la guarda
    const guardada = await fichaGuardada('rec-pas-2026');
    assert.deepEqual([guardada.estado, guardada.motivo, guardada.ficha, guardada.forma],
      ['para_revisar', 'Cambió: columna nueva boletos', ficha, FORMA]);

    // Con la ficha que dio abrir y la forma de hoy, se marca revisada
    const res = await guardar('rec-pas-2026', { ficha: data.ficha, forma: data.forma, revisada: true });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.estado, 'revisada');
    assert.deepEqual((await fichaGuardada('rec-pas-2026')).forma, FORMA_CON_BOLETOS);
  });

  it('un libro: la persona sacó una hoja y otra cambió; la que sacó sigue afuera en la ficha que se devuelve (Ruling 31, 1)', async () => {
    const INGRESOS = [['Tasas inventadas', 100], ['Multas inventadas', 50]];
    const hojas = (conObservacion) => [
      ['Ingresos', ['concepto', 'monto', ...(conObservacion ? ['observacion'] : [])],
        INGRESOS.map((fila) => [...fila, ...(conObservacion ? ['Sin observaciones'] : [])])],
      ['Gastos', ['partida', 'monto'], [['Personal inventado', 80], ['Obras inventadas', 40]]],
      ['Consolidado', ['jurisdiccion', 'monto'], [['Ejecutivo inventado', 120]]]
    ];
    const antes = await leido(await libroDe(hojas(false)), 'XLSX');
    assert.deepEqual(antes.borrador.entran, [0, 1, 2], 'el borrador deja entrar a las tres');
    assert.deepEqual(antes.borrador.tablas.map((tabla) => tabla.hojas), [[0], [1], [2]]);
    // La persona sacó Consolidado (repite a las otras) y le puso nombre a lo de Gastos
    const ficha = structuredClone(antes.borrador);
    ficha.entran = [0, 1];
    ficha.tablas = ficha.tablas.slice(0, 2);
    ficha.tablas[1].cada_fila = { una: 'un gasto', varias: 'gastos', origen: null };
    await ponerFicha('rec-libro', { ficha: valida(ficha, antes.forma), forma: antes.forma });
    // Hoy Ingresos suma una columna
    const recurso = { id: 'rec-libro', name: 'Ejecución inventada', format: 'XLSX', ruta: '/archivos/ejecucion.xlsx', created: '2026-06-01T12:00:00' };
    portal.cambiar({
      paquetes: (url) => PAQUETES(url).map((paquete) => (paquete.name === 'pasajeros-inventados'
        ? { ...paquete, resources: [...paquete.resources, ...recursosDe(url, [recurso])] }
        : paquete)),
      archivos: { ...ARCHIVOS, [recurso.ruta]: await libroDe(hojas(true)) }
    });
    const data = await abrirBien('rec-libro');
    assert.equal(data.estado, 'para_revisar');
    assert.equal(data.motivo, 'Cambió: columna nueva observacion en Ingresos');
    assert.deepEqual(data.ficha.entran, [0, 1]);
    assert.deepEqual(data.ficha.tablas.map((tabla) => tabla.hojas), [[0], [1]]);
    assert.deepEqual(data.ficha.tablas[1].cada_fila, { una: 'un gasto', varias: 'gastos', origen: null });
    assert.ok(validarFicha(data.ficha, data.forma).ok);
    assert.deepEqual(doble.pedidos, []);
  });

  it('una forma guardada que no es una forma se toma como null: abrir y una cuenta la pasan a «Para revisar», sin 500 (Ruling 34, 2)', async () => {
    const ficha = await fichaRevisada();
    for (const forma of [{}, { hojas: 'x' }]) {
      await query('DELETE FROM datito_fichas');
      await ponerFicha('rec-pas-2026', { ficha, forma });
      const data = await abrirBien('rec-pas-2026');
      assert.deepEqual([data.estado, data.motivo], ['para_revisar', 'Cambió: hoja nueva número 1'], JSON.stringify(forma));
      assert.ok(validarFicha(data.ficha, data.forma).ok, 'la ficha para editar es de la forma de hoy');
    }

    // En el recorrido público de una cuenta, también: la ficha no suma y pasa a «Para revisar»
    await query('DELETE FROM datito_fichas');
    await ponerFicha('rec-pas-2026', { ficha, forma: {} });
    await query("UPDATE datito_config SET cuentas = 'publicas' WHERE id = 1");
    const eleccion = { tipo: 'cuenta', dataset_id: D.pasajeros, recurso_id: 'rec-pas-2026', buscar: [], usa_memoria: false };
    doble.responder((pedido) => (pedido.output_config?.format?.schema?.required?.includes('tipo')
      ? mensaje(eleccion)
      : errorHttp(500, 'api_error', 'Este test no prepara otra llamada.')));
    const res = await api.post('/datito/preguntar', {
      pregunta: '¿Cuántos pasajeros inventados hubo?', dataset_id: D.pasajeros, persona: crypto.randomBytes(16).toString('hex')
    }, { headers: { 'X-Forwarded-For': '10.88.0.1' } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.texto, 'Todavía no puedo hacer cuentas con este archivo: falta revisarlo. Te muestro el dataset y su archivo.');
    const guardada = await fichaGuardada('rec-pas-2026');
    assert.deepEqual([guardada.estado, guardada.motivo], ['para_revisar', 'Cambió: hoja nueva número 1']);
  });

  it('un libro con tres hojas de las mismas columnas que el portal reordena: deja de sumar y pasa a «Para revisar» (Ruling 35)', async () => {
    const P = ['partida', 'gastado'];
    const hoja = (nombre, base) => [nombre, P, [['Personal inventado', base], ['Obras inventadas', base / 2]]];
    const [A, B, T] = [hoja('Gastos_A', 80), hoja('Gastos_B', 60), hoja('Gastos_Total', 140)];
    // La persona dejó afuera Gastos_Total, que repite a las otras dos, y la marcó revisada
    const antes = await leido(await libroDe([A, B, T]), 'XLSX');
    const ficha = armarBorrador({ tabla: antes.tabla, forma: antes.forma, entran: [0, 1] });
    ficha.tablas[0].cada_fila = { una: 'un gasto', varias: 'gastos', origen: null };
    ficha.tablas[0].columnas[1].unidad = 'pesos';
    await ponerFicha('rec-gastos', { ficha: valida(ficha, antes.forma), forma: antes.forma });
    // Hoy el portal trae las tres en otro orden: por lugar, entrarían Gastos_Total y Gastos_A
    const recurso = { id: 'rec-gastos', name: 'Gastos inventados', format: 'XLSX', ruta: '/archivos/gastos.xlsx', created: '2026-06-01T12:00:00' };
    portal.cambiar({
      paquetes: (url) => PAQUETES(url).map((paquete) => (paquete.name === 'pasajeros-inventados'
        ? { ...paquete, resources: [...paquete.resources, ...recursosDe(url, [recurso])] }
        : paquete)),
      archivos: { ...ARCHIVOS, [recurso.ruta]: await libroDe([T, A, B]) }
    });
    const MOTIVO = 'Cambió: las hojas cambiaron de lugar';

    // Una cuenta sobre ese archivo no suma: responde sin ficha y la pasa a «Para revisar» (la base compara la forma guardada)
    await query("UPDATE datito_config SET cuentas = 'publicas' WHERE id = 1");
    const eleccion = { tipo: 'cuenta', dataset_id: D.pasajeros, recurso_id: 'rec-gastos', buscar: [], usa_memoria: false };
    doble.responder((pedido) => (pedido.output_config?.format?.schema?.required?.includes('tipo')
      ? mensaje(eleccion)
      : errorHttp(500, 'api_error', 'Este test no prepara otra llamada.')));
    const res = await api.post('/datito/preguntar', {
      pregunta: '¿Cuánto se gastó en personal inventado?', dataset_id: D.pasajeros, persona: crypto.randomBytes(16).toString('hex')
    }, { headers: { 'X-Forwarded-For': '10.88.0.2' } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.texto, 'Todavía no puedo hacer cuentas con este archivo: falta revisarlo. Te muestro el dataset y su archivo.');
    assert.equal(doble.pedidos.length, 1, 'sin plantear');
    const guardada = await fichaGuardada('rec-gastos');
    assert.deepEqual([guardada.estado, guardada.motivo], ['para_revisar', MOTIVO]);

    // Abrirla: la ficha sobre la forma de hoy, con Gastos_Total afuera (reconocida por su nombre) y los nombres de la persona
    const data = await abrirBien('rec-gastos');
    assert.deepEqual([data.estado, data.motivo], ['para_revisar', MOTIVO]);
    assert.deepEqual(data.forma.hojas.map((h) => h.nombre), ['Gastos_Total', 'Gastos_A', 'Gastos_B']);
    assert.deepEqual(data.ficha.entran, [1, 2]);
    assert.deepEqual(data.ficha.tablas.map((tabla) => [tabla.hojas, tabla.cada_fila.una, tabla.columnas[1].unidad]), [[[1, 2], 'un gasto', 'pesos']]);
    // Y se marca revisada con la forma de hoy
    const marcada = await guardar('rec-gastos', { ficha: data.ficha, forma: data.forma, revisada: true });
    assert.equal(marcada.status, 200, JSON.stringify(marcada.body));
    assert.equal(marcada.body.data.estado, 'revisada');
  });

  it('el archivo que no se puede leer: 200 sin ficha ni vista, con el texto fijo, sin escribir nada', async () => {
    const res = await abrir('rec-pas-rota');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, {
      success: true,
      data: {
        recurso_id: 'rec-pas-rota', nombre: 'Pasajeros rota', formato: 'CSV', dataset_id: D.pasajeros, dataset_titulo: FIJOS.pasajeros.titulo,
        cargado: '2024-01-01', filas: null, ficha: null, forma: null, vista: null, estado: 'sin_ficha', motivo: null, revisada_por: null,
        revisada_at: null, propuesta_ia: false, aviso: TEXTOS.no_legible, aviso_ia: null
      }
    });
    assert.equal(await cantidadDeFichas(), 0);
    assert.equal(await usoDeHoy(), null);
    assert.deepEqual(doble.pedidos, []);
  });

  it('un archivo cortado por filas o con una forma que no entra en una ficha (Ruling 6): el texto fijo, sin escribir nada', async () => {
    for (const [recurso, aviso, cargado] of [[RECURSOS.grande, TEXTOS.grande, '2024-02-01'], [RECURSOS.hojas, TEXTOS.no_entra, '2024-03-01']]) {
      const data = await abrirBien(recurso.id);
      assert.deepEqual(data, {
        recurso_id: recurso.id, nombre: recurso.name, formato: recurso.format, dataset_id: D.pasajeros, dataset_titulo: FIJOS.pasajeros.titulo,
        cargado, filas: null, ficha: null, forma: null, vista: null, estado: 'sin_ficha', motivo: null, revisada_por: null, revisada_at: null,
        propuesta_ia: false, aviso, aviso_ia: null
      });
    }
    assert.equal(await cantidadDeFichas(), 0);
    assert.deepEqual(doble.pedidos, []);
  });

  it('404 en JSON para lo que no es un archivo legible de un dataset activo, sin leer ni escribir nada', async () => {
    for (const recursoId of ['rec-que-no-existe', 'rec-pas-pdf', 'rec-fer', 'rec-solo', 'x'.repeat(65)]) {
      const res = await abrir(recursoId);
      assert.equal(res.status, 404, recursoId);
      assert.deepEqual(res.body, NO_EXISTE);
    }
    assert.equal(await cantidadDeFichas(), 0);
    assert.deepEqual(portal.pedidos.filter((pedido) => pedido.startsWith('/archivos/')), []);
  });

  it('con Datito apagado la pestaña igual anda, sin llamar al modelo: el borrador y el aviso; prendido, propone (Ruling 31, 5)', async () => {
    await ponerEstado('apagado');
    const data = await abrirBien('rec-pas-2026');
    const { borrador } = await leido();
    assert.deepEqual(data, await abierta({ ficha: borrador, aviso_ia: TEXTOS.apagado }));
    assert.deepEqual(doble.pedidos, []);
    assert.equal(await usoDeHoy(), null);

    await ponerEstado('piloto');
    assert.equal((await abrirBien('rec-pas-2026')).propuesta_ia, true);
    assert.equal(doble.pedidos.length, 1);
  });

  it('una ficha revisada con la forma de hoy se abre como está, sin llamar a Haiku', async () => {
    const ficha = await fichaRevisada();
    await ponerFicha('rec-pas-2026', { ficha });
    const data = await abrirBien('rec-pas-2026');
    assert.deepEqual(data, await abierta({
      ficha, estado: 'revisada', revisada_por: 'Test admin', revisada_at: '2026-11-28 09:30:00'
    }));
    assert.deepEqual(doble.pedidos, []);
    assert.equal(await usoDeHoy(), null);
  });

  it('un error inesperado: 500 con el mensaje fijo, sin nada de la base', async () => {
    // Sin esta columna, leer la ficha falla
    await conUnaColumnaApartada('copiada_de', 'VARCHAR(64) NULL', async () => {
      const res = await abrir('rec-pas-2026');
      assert.equal(res.status, 500);
      assert.deepEqual(res.body, { success: false, error: 'Error al abrir la ficha' });
    });
  });
});

// =====================================================
// Guardar (spec 2.3, 4.3 y 6.2)
// =====================================================
describe('PUT /api/datito/fichas/:recurso_id', () => {
  it('sin marcar: «Sin revisar», con las marcas de la IA, y anota quién y cuándo la cambió; responde como abrir', async () => {
    const antes = await abrirBien('rec-pas-2026');
    const ficha = structuredClone(antes.ficha);
    ficha.tablas[0].aclaracion = '  Datos inventados para las pruebas.  ';
    const res = await guardar('rec-pas-2026', { ficha, forma: antes.forma });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const esperada = valida(ficha);
    assert.equal(esperada.tablas[0].aclaracion, 'Datos inventados para las pruebas.');
    assert.equal(esperada.tablas[0].cada_fila.origen, 'ia');
    assert.deepEqual(res.body, { success: true, data: await abierta({ ficha: esperada, propuesta_ia: true }) });
    const guardada = await fichaGuardada('rec-pas-2026');
    assert.deepEqual([guardada.estado, guardada.ficha, guardada.forma, guardada.cambiada_por], ['sin_revisar', esperada, FORMA, usuarios.admin.id]);
    assert.match(guardada.cambiada_at, HORA);
    assert.equal(doble.pedidos.length, 1, 'guardar no llama a la IA');
  });

  it('marcando revisada (el true literal): «Revisada» con quién y cuándo, sin las marcas de la IA; «Guardar» después la deja sin revisar', async () => {
    const antes = await abrirBien('rec-pas-2026');
    const res = await guardar('rec-pas-2026', { ficha: antes.ficha, forma: antes.forma, revisada: true }, { token: usuarios.editor.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const limpia = limpiarOrigenes(valida(antes.ficha));
    assert.equal(limpia.tablas[0].cada_fila.origen, null);
    assert.equal(limpia.tablas[0].cada_fila.una, 'un registro mensual');
    const { revisada_at: revisadaAt, ...resto } = res.body.data;
    assert.match(revisadaAt, HORA);
    const { revisada_at: _hora, ...esperada } = await abierta({
      ficha: limpia, estado: 'revisada', revisada_por: 'Test editor', propuesta_ia: true
    });
    assert.deepEqual(resto, esperada);
    const guardada = await fichaGuardada('rec-pas-2026');
    assert.deepEqual([guardada.estado, guardada.revisada_por, guardada.revisada_at, guardada.ficha],
      ['revisada', usuarios.editor.id, revisadaAt, limpia]);

    // Solo el true literal la marca; y guardar sin marcar la deja sin revisar, con quién y cuándo la revisaron
    for (const revisada of ['true', 1, null, undefined]) {
      const sinMarcar = await guardar('rec-pas-2026', { ficha: limpia, forma: FORMA, revisada });
      assert.equal(sinMarcar.status, 200, String(revisada));
      assert.deepEqual([sinMarcar.body.data.estado, sinMarcar.body.data.revisada_por, sinMarcar.body.data.revisada_at],
        ['sin_revisar', 'Test editor', revisadaAt], String(revisada));
    }
  });

  it('una ficha que no es válida: 400 con los errores por campo, sin escribir', async () => {
    const antes = await abrirBien('rec-pas-2026');
    const guardadaAntes = await fichaGuardada('rec-pas-2026');
    const larga = structuredClone(antes.ficha);
    larga.tablas[0].columnas[2].unidad = 'p'.repeat(121);
    larga.tablas[0].columnas[1].tipo = 'otro';
    for (const [ficha, errores] of [
      [larga, [
        { campo: 'tablas.0.columnas.1.tipo', mensaje: MENSAJES_DE_LA_FICHA.opcion },
        { campo: 'tablas.0.columnas.2.unidad', mensaje: MENSAJES_DE_LA_FICHA.texto }
      ]],
      [undefined, [{ campo: 'ficha', mensaje: MENSAJES_DE_LA_FICHA.ficha }]],
      ['ficha', [{ campo: 'ficha', mensaje: MENSAJES_DE_LA_FICHA.ficha }]]
    ]) {
      for (const revisada of [true, false]) {
        const res = await guardar('rec-pas-2026', { ficha, forma: antes.forma, revisada });
        assert.equal(res.status, 400, JSON.stringify(res.body));
        assert.deepEqual(res.body, { success: false, error: MENSAJES_DEL_CUERPO[400], errores });
      }
    }
    assert.deepEqual(await fichaGuardada('rec-pas-2026'), guardadaAntes);
  });

  it('para marcarla revisada, un CSV con un Número sin el formato de sus números no se acepta (Ruling 11); sin marcarla, sí', async () => {
    const antes = await abrirBien('rec-pas-2026');
    const ficha = structuredClone(antes.ficha);
    ficha.tablas[0].columnas[2].formato = null;
    const res = await guardar('rec-pas-2026', { ficha, forma: antes.forma, revisada: true });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body, {
      success: false, error: MENSAJES_DEL_CUERPO[400],
      errores: [{ campo: 'tablas.0.columnas.2.formato', mensaje: MENSAJES_DE_LA_FICHA.formato_falta }]
    });
    assert.equal((await fichaGuardada('rec-pas-2026')).estado, 'sin_revisar');
    assert.equal((await fichaGuardada('rec-pas-2026')).cambiada_por, null);

    const sinMarcar = await guardar('rec-pas-2026', { ficha, forma: antes.forma });
    assert.equal(sinMarcar.status, 200);
    assert.equal(sinMarcar.body.data.ficha.tablas[0].columnas[2].formato, null);
  });

  it('para marcarla revisada, una columna que no se suma entre fechas pide la fecha o el período (Ruling 16); sin marcarla, no', async () => {
    const antes = await abrirBien('rec-pas-2026');
    const ficha = structuredClone(antes.ficha);
    ficha.tablas[0].columnas[2].se_suma = 'no_fechas';
    ficha.tablas[0].fecha = null;
    const res = await guardar('rec-pas-2026', { ficha, forma: antes.forma, revisada: true });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body.errores, [{ campo: 'tablas.0.fecha', mensaje: MENSAJES_DE_LA_FICHA.fecha_falta }]);
    assert.equal((await guardar('rec-pas-2026', { ficha, forma: antes.forma, revisada: false })).status, 200);
    assert.equal((await fichaGuardada('rec-pas-2026')).estado, 'sin_revisar');
  });

  it('409 si el archivo cambió en el portal mientras se revisaba, sin escribir', async () => {
    const antes = await abrirBien('rec-pas-2026');
    const guardadaAntes = await fichaGuardada('rec-pas-2026');
    await cambiarArchivo(RECURSOS.r2026.ruta, CSV_CON_BOLETOS);
    for (const forma of [antes.forma, { hojas: [] }, { hojas: [{ nombre: null, columnas: ['otra'] }] }]) {
      const res = await guardar('rec-pas-2026', { ficha: antes.ficha, forma, revisada: true });
      assert.equal(res.status, 409, JSON.stringify(res.body));
      assert.deepEqual(res.body, { success: false, error: TEXTOS.cambio });
    }
    assert.deepEqual(await fichaGuardada('rec-pas-2026'), guardadaAntes);
  });

  it('sin una forma bien armada (falta, null, un texto, o el cuerpo no es un objeto): 400 en `forma`, sin leer el archivo (Ruling 31, 2)', async () => {
    const antes = await abrirBien('rec-pas-2026');
    const guardadaAntes = await fichaGuardada('rec-pas-2026');
    // La caché vacía: si el PUT leyera el archivo, lo volvería a bajar del portal
    await query('DELETE FROM datito_archivos');
    portal.pedidos.length = 0;
    const ERROR_DE_LA_FORMA = { success: false, error: MENSAJES_DEL_CUERPO[400], errores: [{ campo: 'forma', mensaje: MENSAJES_DE_LA_FICHA.forma }] };
    assert.equal(MENSAJES_DE_LA_FICHA.forma, 'La forma del archivo no tiene un formato válido: volvé a abrir la ficha.');
    for (const cuerpo of [
      { ficha: antes.ficha, revisada: true }, { ficha: antes.ficha, forma: null }, { ficha: antes.ficha, forma: 'forma' },
      { ficha: antes.ficha, forma: { hojas: 'x' } }, { ficha: antes.ficha, forma: { hojas: [{ nombre: 5, columnas: [] }] } },
      [antes.ficha, antes.forma]
    ]) {
      const res = await guardar('rec-pas-2026', cuerpo);
      assert.equal(res.status, 400, JSON.stringify(cuerpo).slice(0, 80));
      assert.deepEqual(res.body, ERROR_DE_LA_FORMA);
    }
    assert.deepEqual(portal.pedidos.filter((pedido) => pedido.startsWith('/archivos/')), []);
    assert.deepEqual(await fichaGuardada('rec-pas-2026'), guardadaAntes);
  });

  it('guarda la forma del archivo de hoy, nunca la que manda el cliente (Ruling 20, M3)', async () => {
    const antes = await abrirBien('rec-pas-2026');
    // Los nombres de las hojas no se comparan: esta forma es la misma, y no se guarda
    const delCliente = { hojas: [{ nombre: 'Una hoja inventada', columnas: COLUMNAS }], otra: 'cosa' };
    const res = await guardar('rec-pas-2026', { ficha: antes.ficha, forma: delCliente, revisada: true });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.data.forma, FORMA);
    assert.deepEqual((await fichaGuardada('rec-pas-2026')).forma, FORMA);
  });

  it('un archivo que nunca se abrió no tiene ficha: 409, sin crearla', async () => {
    const { borrador, forma } = await leido();
    const res = await guardar('rec-pas-2026', { ficha: borrador, forma });
    assert.equal(res.status, 409);
    assert.deepEqual(res.body, { success: false, error: TEXTOS.sin_ficha });
    assert.equal(await cantidadDeFichas(), 0);
  });

  it('el archivo que no se puede leer, 503; el cortado por filas y el que no entra en una ficha, 409 con su texto; sin escribir', async () => {
    const { borrador, forma } = await leido();
    for (const [recursoId, status, error] of [
      ['rec-pas-rota', 503, TEXTOS.no_se_guarda], ['rec-pas-grande', 409, TEXTOS.grande], ['rec-pas-hojas', 409, TEXTOS.no_entra]
    ]) {
      const res = await guardar(recursoId, { ficha: borrador, forma, revisada: true });
      assert.equal(res.status, status, recursoId);
      assert.deepEqual(res.body, { success: false, error }, recursoId);
    }
    assert.equal(await cantidadDeFichas(), 0);
  });

  it('404 en JSON para lo que no es un archivo legible de un dataset activo', async () => {
    const { borrador, forma } = await leido();
    for (const recursoId of ['rec-que-no-existe', 'rec-pas-pdf', 'rec-fer', 'rec-solo', 'x'.repeat(65)]) {
      const res = await guardar(recursoId, { ficha: borrador, forma, revisada: true });
      assert.equal(res.status, 404, recursoId);
      assert.deepEqual(res.body, NO_EXISTE);
    }
    assert.equal(await cantidadDeFichas(), 0);
  });

  it('un error inesperado: 500 con el mensaje fijo, sin nada de la base', async () => {
    const antes = await abrirBien('rec-pas-2026');
    await conUnaColumnaApartada('motivo', 'VARCHAR(300) NULL', async () => {
      const res = await guardar('rec-pas-2026', { ficha: antes.ficha, forma: antes.forma, revisada: true });
      assert.equal(res.status, 500);
      assert.deepEqual(res.body, { success: false, error: 'Error al guardar la ficha' });
    });
    assert.equal((await fichaGuardada('rec-pas-2026')).estado, 'sin_revisar');
  });

  it('con Datito apagado, guardar igual anda', async () => {
    const antes = await abrirBien('rec-pas-2026');
    await ponerEstado('apagado');
    const res = await guardar('rec-pas-2026', { ficha: antes.ficha, forma: antes.forma, revisada: true });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.estado, 'revisada');
  });
});

// =====================================================
// «Lo que falló» con el nombre del archivo (Ruling 2)
// =====================================================
describe('GET /api/datito/config: el nombre del archivo de cada fallida, del catálogo guardado', () => {
  it('con el catálogo guardado, el nombre (o el formato, sin nombre); sin archivo o fuera del catálogo, null; sin pedir el portal', async () => {
    const ahora = ahoraArgentina();
    const fallida = async (recursoId, motivo = 'cuenta') => (await query(
      "INSERT INTO datito_fallidas (creada_at, pregunta, motivo, dataset_id, recurso_id) VALUES (?, '¿Cuántos hay?', ?, ?, ?)",
      [ahora, motivo, D.pasajeros, recursoId]
    )).insertId;
    const ids = {
      conNombre: await fallida('rec-pas-2026'), sinNombre: await fallida('rec-pla-sin-nombre'), fuera: await fallida('rec-que-ya-no-esta'),
      sinArchivo: await fallida(null, 'sin_filas')
    };
    // La lista guarda el catálogo del portal; después, aunque esté vencido, la configuración no lo vuelve a pedir
    assert.equal((await listar()).status, 200);
    await query("UPDATE datito_config SET catalogo_at = '2020-01-01 00:00:00' WHERE id = 1");
    portal.pedidos.length = 0;

    const res = await api.get('/datito/config', { token: usuarios.admin.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const porId = new Map(res.body.data.resumen.fallidas.map((f) => [f.id, f.archivo]));
    assert.deepEqual(Object.fromEntries(Object.entries(ids).map(([clave, id]) => [clave, porId.get(id)])), {
      conNombre: 'Pasajeros 2026', sinNombre: 'CSV', fuera: null, sinArchivo: null
    });
    assert.deepEqual(portal.pedidos, []);
  });
});

// =====================================================
// Llamando al servicio, con el lector cambiado
// =====================================================
describe('abrir y guardar, llamando al servicio', () => {
  it('un archivo sin columnas con datos no lleva ficha: abrir da el texto fijo y guardar, 409; sin escribir nada', async () => {
    const recurso = {
      id: 'rec-vacio', nombre: 'Capa vacía inventada', formato: 'GeoJSON', url: `${portal.url}/archivos/vacio.geojson`, cargado: '2026-01-01',
      columnas: []
    };
    const dataset = { id: D.pasajeros, titulo: FIJOS.pasajeros.titulo, descripcion: FIJOS.pasajeros.descripcion, recursos: [recurso] };
    const vacia = { columnas: [], filas: [], cortado: false, cortado_filas: false, cortado_columnas: false, fuentes: [{ nombre: null, columnas: [] }] };
    const deps = {
      datos,
      catalogo: { cargar: async () => ({ catalogo: [dataset], indice: null }), existe: async () => true },
      archivos: { bajar: async () => Buffer.from('{}'), leer: async () => vacia },
      cargarModelo: async () => assert.fail('sin columnas no se propone nada')
    };
    const ahora = ahoraArgentina();
    try {
      const abierta = await servicio.abrirFicha({ recursoId: 'rec-vacio', ahora }, deps);
      assert.deepEqual(abierta, {
        status: 200,
        cuerpo: {
          success: true,
          data: {
            recurso_id: 'rec-vacio', nombre: 'Capa vacía inventada', formato: 'GeoJSON', dataset_id: D.pasajeros,
            dataset_titulo: FIJOS.pasajeros.titulo, cargado: '2026-01-01', filas: null, ficha: null, forma: null, vista: null,
            estado: 'sin_ficha', motivo: null, revisada_por: null, revisada_at: null, propuesta_ia: false, aviso: TEXTOS.sin_columnas,
            aviso_ia: null
          }
        }
      });
      const { borrador, forma } = await leido();
      const guardada = await servicio.guardarFichaDeDatito(
        { recursoId: 'rec-vacio', cuerpo: { ficha: borrador, forma, revisada: true }, usuarioId: usuarios.admin.id, ahora }, deps
      );
      assert.deepEqual(guardada, { status: 409, cuerpo: { success: false, error: TEXTOS.sin_columnas } });
      assert.equal(await cantidadDeFichas(), 0);
    } finally {
      servicio.olvidarLecturas();
    }
  });

  // Ruling 31, 5: el modelo (y con él el SDK) se pide solo cuando se va a llamar a proponer
  it('el modelo se pide solo cuando abrir va a proponer: no con una ficha que no lo necesita ni con Datito apagado', async () => {
    const recurso = {
      id: 'rec-servicio', nombre: 'Pasajeros del servicio', formato: 'CSV', url: `${portal.url}/archivos/servicio.csv`, cargado: '2026-05-02',
      columnas: []
    };
    const dataset = { id: D.pasajeros, titulo: FIJOS.pasajeros.titulo, descripcion: FIJOS.pasajeros.descripcion, recursos: [recurso] };
    let pedidos = 0;
    const propuestas = [];
    const deps = {
      datos,
      catalogo: { cargar: async () => ({ catalogo: [dataset], indice: null }), existe: async () => true },
      archivos: { bajar: async () => Buffer.from(CSV_2026), leer: (r, buffer) => archivos.leerArchivo(r, buffer) },
      cargarModelo: async () => {
        pedidos += 1;
        return {
          proponer: async (entrada) => {
            propuestas.push(entrada);
            return { salida: PROPUESTA, uso: { tokens_entrada: 10, tokens_salida: 5, tokens_cache_escritura: 0, tokens_cache_lectura: 0 } };
          }
        };
      }
    };
    const ahora = ahoraArgentina();
    try {
      // Apagado: el borrador se crea, sin pedir el modelo
      await ponerEstado('apagado');
      const apagado = await servicio.abrirFicha({ recursoId: 'rec-servicio', ahora }, deps);
      assert.equal(apagado.cuerpo.data.aviso_ia, TEXTOS.apagado);
      assert.equal(pedidos, 0);
      // Prendido: lo pide una vez y propone
      await ponerEstado('publico');
      const conPropuesta = await servicio.abrirFicha({ recursoId: 'rec-servicio', ahora }, deps);
      assert.deepEqual([pedidos, propuestas.length, conPropuesta.cuerpo.data.propuesta_ia], [1, 1, true]);
      // Ya propuesta, y después revisada: no lo vuelve a pedir
      await servicio.abrirFicha({ recursoId: 'rec-servicio', ahora }, deps);
      const { ficha, forma } = conPropuesta.cuerpo.data;
      const revisada = await servicio.guardarFichaDeDatito(
        { recursoId: 'rec-servicio', cuerpo: { ficha, forma, revisada: true }, usuarioId: usuarios.admin.id, ahora }, deps
      );
      assert.equal(revisada.cuerpo.data.estado, 'revisada');
      await servicio.abrirFicha({ recursoId: 'rec-servicio', ahora }, deps);
      assert.equal(pedidos, 1);
      // La llamada suma al uso del día (las del modelo de verdad: lo de `llamar`)
      assert.deepEqual(await usoDeHoy(), usoCon({ llamadas: 1, tokens_entrada: 10, tokens_salida: 5 }));
    } finally {
      servicio.olvidarLecturas();
    }
  });
});

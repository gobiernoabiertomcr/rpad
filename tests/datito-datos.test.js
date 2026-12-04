// Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, secciones 3, 4, 6 y 7, y spec
// 2026-12-03-datito-mejoras-entrega-1, secciones 6 y 8): las consultas de las tablas de Datito (services/datitoDatos.js),
// contra una base de prueba propia y con un `ahora` fijo: la configuración, los cupos, el voto único, el uso, lo mostrado, lo que
// falló (con el archivo leído, lo buscado y la respuesta), los archivos que no se pudieron leer, el resumen, la limpieza, la
// caché de los archivos (que vale con la misma URL y una lectura posterior a la carga en el portal), el catálogo guardado (que
// vence también con un dataset cambiado después de leerlo) y el candado.
// Los datasets, las personas, las preguntas, los archivos, las filas y las claves son inventados.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { crearBaseDePrueba, cerrarDb, query, db } from './helpers.js';
import { asegurarBaseDePrueba, crearDataset } from './notas-fixtures.js';
import { LIMITES_POR_DEFECTO, RESPUESTAS_DE_DATITO, hashDe, ventanaDeHora, ventanaDeDia } from '../services/datitoReglas.js';
import { ahoraArgentina } from '../services/notasDigitalesCalendario.js';

const TABLAS = ['datito_cupos', 'datito_uso', 'datito_fallidas', 'datito_mostrados', 'datito_catalogo', 'datito_archivos',
  'datito_archivos_fallidos', 'datito_config'];
const SECRETO = 'secreto-de-prueba';
const AHORA = '2026-11-30 12:00:00';

let base, dbReal, datos, pool;

before(async () => {
  dbReal = process.env.DB_NAME;
  base = await crearBaseDePrueba('rpad_test_datito_datos');
  process.env.DB_NAME = base.nombre;
  // Usan el pool: se importan después de apuntar DB_NAME a la base de prueba
  datos = await import('../services/datitoDatos.js');
  pool = (await import('../config/database.js')).default;
});

after(async () => {
  await pool?.end();
  await cerrarDb();
  // borrar() rechaza la base que está en DB_NAME: se restaura la real antes de borrar la de prueba
  if (dbReal === undefined) delete process.env.DB_NAME;
  else process.env.DB_NAME = dbReal;
  await base?.borrar();
});

beforeEach(async () => {
  await asegurarBaseDePrueba();
  for (const tabla of TABLAS) await query(`DELETE FROM ${tabla}`);
  // La fila que siembran la migración y schema.sql
  await query('INSERT INTO datito_config (id) VALUES (1)');
});

const sufijo = () => crypto.randomBytes(3).toString('hex');

const crearUsuario = async (nombre = 'Prueba Datito') => {
  const clave = sufijo();
  const resultado = await query(
    "INSERT INTO usuarios (username, password_hash, nombre_completo, email, rol, activo) VALUES (?, 'x', ?, ?, 'admin', 1)",
    [`t_datito_${clave}`, nombre, `t_datito_${clave}@rpad.test`]
  );
  return resultado.insertId;
};

const CONFIG_POR_DEFECTO = Object.freeze({
  estado: 'apagado', limites: { ...LIMITES_POR_DEFECTO }, limpiezaAt: null, catalogoAt: null,
  cambiadoPor: null, cambiadoPorNombre: null, cambiadoAt: null
});

describe('la configuración', () => {
  it('la fila de la migración: apagado, los límites por defecto y nadie la cambió', async () => {
    assert.deepEqual(await datos.leerConfig(), CONFIG_POR_DEFECTO);
  });

  it('sin la fila: apagado y los límites por defecto', async () => {
    await query('DELETE FROM datito_config');
    assert.deepEqual(await datos.leerConfig(), CONFIG_POR_DEFECTO);
  });

  it('un cambio anota quién y cuándo; lo que no llega no se toca', async () => {
    const una = await crearUsuario('Una Inventada');
    const otra = await crearUsuario('Otra Ficticia');
    assert.equal(await datos.guardarConfig({ estado: 'piloto', limites: { persona_hora: 5 } }, una, '2026-11-30 10:15:00'), true);
    assert.deepEqual(await datos.leerConfig(), {
      ...CONFIG_POR_DEFECTO, estado: 'piloto', limites: { persona_hora: 5, conexion_hora: 60, sitio_dia: 500 },
      cambiadoPor: una, cambiadoPorNombre: 'Una Inventada', cambiadoAt: '2026-11-30 10:15:00'
    });

    assert.equal(
      await datos.guardarConfig({ limites: { conexion_hora: 1000, sitio_dia: 10000 } }, otra, '2026-11-30 11:00:00'), true
    );
    assert.deepEqual(await datos.leerConfig(), {
      ...CONFIG_POR_DEFECTO, estado: 'piloto', limites: { persona_hora: 5, conexion_hora: 1000, sitio_dia: 10000 },
      cambiadoPor: otra, cambiadoPorNombre: 'Otra Ficticia', cambiadoAt: '2026-11-30 11:00:00'
    });

    assert.equal(await datos.guardarConfig({ estado: 'publico' }, una, '2026-11-30 11:30:00'), true);
    const config = await datos.leerConfig();
    assert.equal(config.estado, 'publico');
    assert.deepEqual(config.limites, { persona_hora: 5, conexion_hora: 1000, sitio_dia: 10000 });
    assert.equal(config.cambiadoPor, una);
    assert.equal(config.cambiadoAt, '2026-11-30 11:30:00');
  });

  it('un cambio vacío no escribe nada: ni quién ni cuándo', async () => {
    const una = await crearUsuario();
    assert.equal(await datos.guardarConfig({}, una, AHORA), false);
    assert.equal(await datos.guardarConfig({ limites: {} }, una, AHORA), false);
    assert.deepEqual(await datos.leerConfig(), CONFIG_POR_DEFECTO);
  });

  it('sin la fila, un cambio la crea con lo demás por defecto', async () => {
    await query('DELETE FROM datito_config');
    const una = await crearUsuario();
    assert.equal(await datos.guardarConfig({ limites: { sitio_dia: 42 } }, una, AHORA), true);
    assert.deepEqual(await datos.leerConfig(), {
      ...CONFIG_POR_DEFECTO, limites: { persona_hora: 10, conexion_hora: 60, sitio_dia: 42 },
      cambiadoPor: una, cambiadoPorNombre: 'Prueba Datito', cambiadoAt: AHORA
    });
  });

  it('un valor que la API no deja pasar no se escribe', async () => {
    const una = await crearUsuario();
    await assert.rejects(datos.guardarConfig({ estado: 'prendido' }, una, AHORA), TypeError);
    await assert.rejects(datos.guardarConfig({ limites: { persona_hora: '5' } }, una, AHORA), TypeError);
    await assert.rejects(datos.guardarConfig({ limites: { persona_hora: 0 } }, una, AHORA), TypeError);
    assert.deepEqual(await datos.leerConfig(), CONFIG_POR_DEFECTO);
  });

  it('un estado que la base guardó vacío (sin modo estricto) se lee como apagado', async () => {
    const conexion = await db().getConnection();
    try {
      await conexion.query("SET SESSION sql_mode = ''");
      await conexion.query("UPDATE datito_config SET estado = 'prendido' WHERE id = 1");
    } finally {
      conexion.destroy();
    }
    assert.deepEqual(await query('SELECT estado FROM datito_config WHERE id = 1'), [{ estado: '' }]);
    assert.equal((await datos.leerConfig()).estado, 'apagado');
  });
});

// Los tres cupos de un pedido, armados como los arma la API: la persona y la conexión por hora, con su hash, y el sitio por día
const cuposDe = ({ persona = 'a'.repeat(32), ip = '203.0.113.7', ahora = AHORA, limites = LIMITES_POR_DEFECTO } = {}) => [
  { tipo: 'persona', clave: hashDe(`persona:${persona}`, SECRETO), ventana: ventanaDeHora(ahora), limite: limites.persona_hora },
  { tipo: 'conexion', clave: hashDe(`conexion:${ip}`, SECRETO), ventana: ventanaDeHora(ahora), limite: limites.conexion_hora },
  { tipo: 'sitio', clave: datos.CLAVE_DEL_SITIO, ventana: ventanaDeDia(ahora), limite: limites.sitio_dia }
];

// La cantidad de cada cupo de `cupos` (0 si no tiene fila)
const cantidadesDe = async (cupos) => {
  const resultado = {};
  for (const { tipo, clave, ventana } of cupos) {
    const [fila] = await query('SELECT cantidad FROM datito_cupos WHERE tipo = ? AND clave = ? AND ventana = ?',
      [tipo, clave, ventana]);
    resultado[tipo] = Number(fila?.cantidad ?? 0);
  }
  return resultado;
};

describe('los cupos', () => {
  it('la clave del sitio entra en CHAR(64)', () => {
    assert.equal(typeof datos.CLAVE_DEL_SITIO, 'string');
    assert.ok(datos.CLAVE_DEL_SITIO.length >= 1 && datos.CLAVE_DEL_SITIO.length <= 64);
  });

  it('deja pasar 10 y frena la 11.ª por la persona, sin sumar a la conexión ni al sitio', async () => {
    for (let i = 1; i <= 10; i++) {
      const ahora = `2026-11-30 15:${String(i).padStart(2, '0')}:00`;
      assert.deepEqual(await datos.usarCupos(cuposDe({ ahora }), ahora),
        { ok: true, usadas: { persona: i, conexion: i, sitio: i } }, `pregunta ${i}`);
    }
    // Las tres filas nacen con la primera pregunta: su creado_at es esa hora
    const filas = await query(
      "SELECT tipo, ventana, DATE_FORMAT(creado_at, '%Y-%m-%d %H:%i:%s') AS creado_at FROM datito_cupos ORDER BY tipo"
    );
    assert.deepEqual(filas.map((f) => ({ ...f })), [
      { tipo: 'persona', ventana: '2026-11-30 15', creado_at: '2026-11-30 15:01:00' },
      { tipo: 'conexion', ventana: '2026-11-30 15', creado_at: '2026-11-30 15:01:00' },
      { tipo: 'sitio', ventana: '2026-11-30', creado_at: '2026-11-30 15:01:00' }
    ]);

    const ahora = '2026-11-30 15:45:00';
    assert.deepEqual(await datos.usarCupos(cuposDe({ ahora }), ahora),
      { ok: false, tipo: 'persona', usadas: { persona: 10, conexion: 10, sitio: 10 } });
    assert.deepEqual(await cantidadesDe(cuposDe({ ahora })), { persona: 10, conexion: 10, sitio: 10 });

    // Otra persona desde la misma conexión sigue
    assert.deepEqual(await datos.usarCupos(cuposDe({ persona: 'b'.repeat(32), ahora }), ahora),
      { ok: true, usadas: { persona: 1, conexion: 11, sitio: 11 } });

    // En la hora siguiente, la misma persona vuelve a tener su cupo; el del sitio sigue contando el día
    const despues = '2026-11-30 16:00:00';
    assert.deepEqual(await datos.usarCupos(cuposDe({ ahora: despues }), despues),
      { ok: true, usadas: { persona: 1, conexion: 1, sitio: 12 } });
  });

  it('la conexión y el sitio frenan con su tipo, sin sumar a los otros', async () => {
    const limites = { persona_hora: 10, conexion_hora: 2, sitio_dia: 3 };
    for (const persona of ['1'.repeat(32), '2'.repeat(32)]) {
      assert.equal((await datos.usarCupos(cuposDe({ persona, limites }), AHORA)).ok, true);
    }
    const tercera = cuposDe({ persona: '3'.repeat(32), limites });
    assert.deepEqual(await datos.usarCupos(tercera, AHORA),
      { ok: false, tipo: 'conexion', usadas: { persona: 0, conexion: 2, sitio: 2 } });
    assert.deepEqual(await cantidadesDe(tercera), { persona: 0, conexion: 2, sitio: 2 });

    // Desde otra conexión pasa una más y el sitio llega a su límite
    assert.equal((await datos.usarCupos(cuposDe({ persona: '3'.repeat(32), ip: '198.51.100.20', limites }), AHORA)).ok, true);
    const cuarta = cuposDe({ persona: '4'.repeat(32), ip: '192.0.2.99', limites });
    assert.deepEqual(await datos.usarCupos(cuarta, AHORA),
      { ok: false, tipo: 'sitio', usadas: { persona: 0, conexion: 0, sitio: 3 } });
    assert.deepEqual(await cantidadesDe(cuarta), { persona: 0, conexion: 0, sitio: 3 });
  });

  it('con varios en su límite, devuelve el primero de la lista', async () => {
    const limites = { persona_hora: 1, conexion_hora: 1, sitio_dia: 1 };
    assert.equal((await datos.usarCupos(cuposDe({ limites }), AHORA)).ok, true);
    assert.equal((await datos.usarCupos(cuposDe({ limites }), AHORA)).tipo, 'persona');
    assert.equal((await datos.usarCupos(cuposDe({ limites }).reverse(), AHORA)).tipo, 'sitio');
  });

  it('pedidos al mismo tiempo: nunca pasan más que el límite', async () => {
    const resultados = await Promise.all(Array.from({ length: 25 }, () => datos.usarCupos(cuposDe(), AHORA)));
    assert.equal(resultados.filter((r) => r.ok).length, 10);
    assert.ok(resultados.filter((r) => !r.ok).every((r) => r.tipo === 'persona'));
    assert.deepEqual(await cantidadesDe(cuposDe()), { persona: 10, conexion: 10, sitio: 10 });
  });

  it('aunque cada pedido tarde entre leer y sumar, los que llegan juntos al límite no lo pasan (FOR UPDATE)', async () => {
    for (let i = 0; i < 8; i++) assert.equal((await datos.usarCupos(cuposDe(), AHORA)).ok, true);
    // Cada conexión que el servicio pide al pool espera 30 ms después de leer un cupo: sin el bloqueo de la fila, los seis
    // leerían 8 y pasarían todos
    const pedirConexion = pool.getConnection;
    const eraPropia = Object.hasOwn(pool, 'getConnection');
    pool.getConnection = async function () {
      const conexion = await pedirConexion.call(this);
      const consultar = conexion.query.bind(conexion);
      conexion.query = async (sql, ...resto) => {
        const resultado = await consultar(sql, ...resto);
        if (typeof sql === 'string' && sql.startsWith('SELECT cantidad FROM datito_cupos')) {
          await new Promise((resolve) => { setTimeout(resolve, 30); });
        }
        return resultado;
      };
      return conexion;
    };
    let resultados;
    try {
      resultados = await Promise.all(Array.from({ length: 6 }, () => datos.usarCupos(cuposDe(), AHORA)));
    } finally {
      if (eraPropia) pool.getConnection = pedirConexion;
      else delete pool.getConnection;
    }
    assert.equal(resultados.filter((r) => r.ok).length, 2);
    assert.deepEqual(resultados.filter((r) => !r.ok).map((r) => r.tipo), ['persona', 'persona', 'persona', 'persona']);
    assert.deepEqual(await cantidadesDe(cuposDe()), { persona: 10, conexion: 10, sitio: 10 });
  });

  it('un cupo mal armado no escribe nada', async () => {
    const bien = cuposDe();
    const malos = [
      [{ ...bien[0], limite: undefined }, bien[1], bien[2]],
      [{ ...bien[0], tipo: 'voto' }, bien[1], bien[2]],
      [{ ...bien[0], clave: '' }, bien[1], bien[2]],
      [{ ...bien[0], clave: 'x'.repeat(65) }, bien[1], bien[2]],
      [bien[0], { ...bien[1], ventana: 15 }, bien[2]]
    ];
    for (const cupos of malos) await assert.rejects(datos.usarCupos(cupos, AHORA), TypeError);
    assert.deepEqual(await query('SELECT * FROM datito_cupos'), []);
  });
});

describe('el voto de «¿Te sirvió?»', () => {
  const clave = hashDe('marca:inventada', SECRETO);

  it('una sola vez por marca; otra marca vota', async () => {
    assert.equal(await datos.marcarVoto(clave, AHORA), true);
    assert.equal(await datos.marcarVoto(clave, '2026-11-30 12:30:00'), false);
    assert.equal(await datos.marcarVoto(hashDe('marca:otra', SECRETO), AHORA), true);
    const filas = await query(
      `SELECT tipo, ventana, cantidad, DATE_FORMAT(creado_at, '%Y-%m-%d %H:%i:%s') AS creado_at
       FROM datito_cupos WHERE clave = ?`, [clave]
    );
    assert.deepEqual(filas.map((f) => ({ ...f })), [{ tipo: 'voto', ventana: '2026-11-30', cantidad: 1, creado_at: AHORA }]);
  });

  it('la marca vale 2 horas y puede cruzar la medianoche: al día siguiente tampoco vota de nuevo', async () => {
    assert.equal(await datos.marcarVoto(clave, '2026-11-30 23:30:00'), true);
    assert.equal(await datos.marcarVoto(clave, '2026-12-01 00:30:00'), false);
    assert.equal((await query("SELECT COUNT(*) AS n FROM datito_cupos WHERE tipo = 'voto'"))[0].n, 1);
  });

  it('el voto no es un cupo: no suma a los de la persona', async () => {
    await datos.marcarVoto(clave, AHORA);
    assert.deepEqual(await datos.usarCupos(cuposDe(), AHORA), { ok: true, usadas: { persona: 1, conexion: 1, sitio: 1 } });
  });

  it('una clave mal armada no escribe nada', async () => {
    await assert.rejects(datos.marcarVoto('', AHORA), TypeError);
    await assert.rejects(datos.marcarVoto('x'.repeat(65), AHORA), TypeError);
    assert.deepEqual(await query('SELECT * FROM datito_cupos'), []);
  });
});

const USO_EN_CERO = Object.freeze({
  preguntas: 0, llamadas: 0, redactadas: 0, errores: 0, archivos_no_leidos: 0, votos_si: 0,
  tokens_entrada: 0, tokens_salida: 0, tokens_cache_escritura: 0, tokens_cache_lectura: 0
});

describe('el uso del día', () => {
  it('suma los campos dados y deja los demás como estaban', async () => {
    await datos.sumarUso('2026-11-30', { preguntas: 1, llamadas: 2, tokens_entrada: 1500, tokens_salida: 120 });
    await datos.sumarUso('2026-11-30', { preguntas: 1, llamadas: 1, redactadas: 1, tokens_entrada: 900 });
    await datos.sumarUso('2026-11-30', { votos_si: 1 });
    const [fila] = await query('SELECT * FROM datito_uso WHERE fecha = ?', ['2026-11-30']);
    const { fecha, ...columnas } = fila;
    assert.ok(fecha);
    assert.deepEqual(Object.fromEntries(Object.entries(columnas).map(([k, v]) => [k, Number(v)])), {
      ...USO_EN_CERO, preguntas: 2, llamadas: 3, redactadas: 1, votos_si: 1, tokens_entrada: 2400, tokens_salida: 120
    });
  });

  it('sin campos no escribe nada; un campo desconocido o un valor que no es un entero de 0 en adelante, tampoco', async () => {
    await datos.sumarUso('2026-11-30', {});
    for (const campos of [{ fecha: 1 }, { preguntas: -1 }, { preguntas: 1.5 }, { preguntas: '1' }, { preguntas: 1, otra: 2 }]) {
      await assert.rejects(datos.sumarUso('2026-11-30', campos), TypeError, JSON.stringify(campos));
    }
    assert.deepEqual(await query('SELECT * FROM datito_uso'), []);
  });
});

describe('lo mostrado y lo que falló', () => {
  it('sumarMostrado cuenta las veces de cada dataset por día', async () => {
    const uno = await crearDataset({ titulo: 'Arbolado inventado' });
    await datos.sumarMostrado('2026-11-30', uno);
    await datos.sumarMostrado('2026-11-30', uno);
    await datos.sumarMostrado('2026-11-29', uno);
    const filas = await query("SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, veces FROM datito_mostrados ORDER BY fecha");
    assert.deepEqual(filas.map((f) => ({ ...f })), [{ fecha: '2026-11-29', veces: 1 }, { fecha: '2026-11-30', veces: 2 }]);
  });

  it('guardarFallida anota la hora, la pregunta, el motivo y el dataset, si hay', async () => {
    const uno = await crearDataset({ titulo: 'Presupuesto inventado' });
    const id = await datos.guardarFallida({ pregunta: '¿Cuántos árboles hay en la plaza?', motivo: 'no_esta', datasetId: null }, AHORA);
    const otro = await datos.guardarFallida({ pregunta: '¿Cuánto se gastó?', motivo: 'cuenta', datasetId: uno }, AHORA);
    assert.ok(Number.isInteger(id) && id > 0);
    const filas = await query(
      `SELECT id, DATE_FORMAT(creada_at, '%Y-%m-%d %H:%i:%s') AS creada_at, pregunta, motivo, dataset_id
       FROM datito_fallidas ORDER BY id`
    );
    assert.deepEqual(filas.map((f) => ({ ...f })), [
      { id, creada_at: AHORA, pregunta: '¿Cuántos árboles hay en la plaza?', motivo: 'no_esta', dataset_id: null },
      { id: otro, creada_at: AHORA, pregunta: '¿Cuánto se gastó?', motivo: 'cuenta', dataset_id: uno }
    ]);
  });

  it('una pregunta de más de 600 caracteres se guarda cortada; un motivo desconocido no se guarda', async () => {
    const larga = `${'ñ'.repeat(599)}😀😀`;
    await datos.guardarFallida({ pregunta: larga, motivo: 'sin_filas' }, AHORA);
    const [{ pregunta }] = await query('SELECT pregunta FROM datito_fallidas');
    assert.equal(pregunta, `${'ñ'.repeat(599)}😀`);
    await assert.rejects(datos.guardarFallida({ pregunta: 'Otra', motivo: 'fuera_de_tema' }, AHORA), TypeError);
    assert.equal((await query('SELECT COUNT(*) AS n FROM datito_fallidas'))[0].n, 1);
  });

  it('borrarFallida borra una y dice si estaba', async () => {
    const id = await datos.guardarFallida({ pregunta: '¿Dónde hay wifi libre?', motivo: 'no_sirvio' }, AHORA);
    assert.equal(await datos.borrarFallida(id), true);
    assert.equal(await datos.borrarFallida(id), false);
    for (const malo of [0, -1, 1.5, 'abc', null, undefined]) assert.equal(await datos.borrarFallida(malo), false);
  });

  it('guardarFallida guarda el archivo, lo buscado y la respuesta', async () => {
    const uno = await crearDataset({ titulo: 'Directores inventados' });
    const archivo = { nombre: 'Directores 2026', formato: 'CSV', url: 'https://datos.comodoro.gov.ar/a.csv' };
    const conBusqueda = await datos.guardarFallida({
      pregunta: '¿Quién dirige las plazas inventadas?', motivo: 'sin_filas', datasetId: uno, archivo,
      buscado: ['plazas inventadas', 'directora'], respuesta: null
    }, AHORA);
    const conRespuesta = await datos.guardarFallida(
      { pregunta: '¿Cuántas plazas inventadas hay?', motivo: 'no_sirvio', datasetId: uno, archivo, respuesta: 'filas' }, AHORA
    );
    // Sin los campos nuevos, como antes: todo en NULL
    const sinNada = await datos.guardarFallida({ pregunta: '¿Dónde hay ferias inventadas?', motivo: 'no_esta' }, AHORA);
    const filas = await query('SELECT id, archivo, formato, url, buscado, respuesta FROM datito_fallidas ORDER BY id');
    assert.deepEqual(filas.map((f) => ({ ...f })), [
      { id: conBusqueda, archivo: 'Directores 2026', formato: 'CSV', url: 'https://datos.comodoro.gov.ar/a.csv',
        buscado: JSON.stringify(['plazas inventadas', 'directora']), respuesta: null },
      { id: conRespuesta, archivo: 'Directores 2026', formato: 'CSV', url: 'https://datos.comodoro.gov.ar/a.csv', buscado: null,
        respuesta: 'filas' },
      { id: sinNada, archivo: null, formato: null, url: null, buscado: null, respuesta: null }
    ]);
    assert.deepEqual(JSON.parse(filas[0].buscado), ['plazas inventadas', 'directora']);
  });

  it('guardarFallida corta el nombre del archivo en 255, el formato en 20 y la URL en 1000 (contados con Array.from)', async () => {
    const url = `https://datos.test/${'ñ'.repeat(1000)}`;
    await datos.guardarFallida({
      pregunta: '¿Qué dice el archivo largo?', motivo: 'sin_filas',
      archivo: { nombre: '😀'.repeat(256), formato: 'X'.repeat(21), url }, buscado: []
    }, AHORA);
    const [fila] = await query('SELECT archivo, formato, url, buscado FROM datito_fallidas');
    assert.deepEqual({ ...fila }, {
      archivo: '😀'.repeat(255), formato: 'X'.repeat(20), url: Array.from(url).slice(0, 1000).join(''), buscado: '[]'
    });
  });

  it('guardarFallida rechaza una respuesta que no es de RESPUESTAS_DE_DATITO, un buscado que no es una lista de textos y un archivo mal armado', async () => {
    // Un contrato: la clave queda en la base
    assert.deepEqual(RESPUESTAS_DE_DATITO,
      ['filas', 'sin_filas', 'dataset', 'sin_archivo', 'no_legible', 'no_esta', 'cuenta', 'sin_contexto', 'respaldo']);
    assert.ok(Object.isFrozen(RESPUESTAS_DE_DATITO));
    const base = { pregunta: '¿Cuántas plazas inventadas hay?', motivo: 'no_sirvio' };
    for (const respuesta of ['otra', '', 'FILAS', 1, false, ['filas']]) {
      await assert.rejects(datos.guardarFallida({ ...base, respuesta }, AHORA), TypeError, JSON.stringify(respuesta));
    }
    for (const buscado of ['plazas', [1], ['plazas', null], { 0: 'plazas' }, 0]) {
      await assert.rejects(datos.guardarFallida({ ...base, buscado }, AHORA), TypeError, JSON.stringify(buscado));
    }
    const url = 'https://datos.comodoro.gov.ar/a.csv';
    for (const archivo of ['Directores 2026', [], { nombre: 'Directores 2026', formato: 'CSV' },
      { nombre: 1, formato: 'CSV', url }, { nombre: 'Directores 2026', formato: null, url }]) {
      await assert.rejects(datos.guardarFallida({ ...base, archivo }, AHORA), TypeError, JSON.stringify(archivo));
    }
    assert.equal((await query('SELECT COUNT(*) AS n FROM datito_fallidas'))[0].n, 0);

    // Cada clave de RESPUESTAS_DE_DATITO, sí
    for (const respuesta of RESPUESTAS_DE_DATITO) await datos.guardarFallida({ ...base, respuesta }, AHORA);
    const filas = await query('SELECT respuesta FROM datito_fallidas ORDER BY id');
    assert.deepEqual(filas.map((f) => f.respuesta), [...RESPUESTAS_DE_DATITO]);
  });
});

describe('los archivos que no se pudieron leer', () => {
  const ARCHIVO = Object.freeze({
    recursoId: 'rec-directores-2026', nombre: 'Directores 2026', formato: 'CSV', url: 'https://datos.comodoro.gov.ar/a.csv'
  });
  const archivosFallidos = async () => (await query(
    `SELECT recurso_id, motivo, dataset_id, nombre, formato, url, veces, DATE_FORMAT(ultima_at, '%Y-%m-%d %H:%i:%s') AS ultima_at
     FROM datito_archivos_fallidos ORDER BY recurso_id, motivo`
  )).map((f) => ({ ...f }));

  it('los motivos son los de la lectura, tal cual', () => {
    assert.deepEqual(datos.MOTIVOS_DE_ARCHIVO, ['tamano', 'tiempo', 'formato', 'roto', 'host']);
    assert.ok(Object.isFrozen(datos.MOTIVOS_DE_ARCHIVO));
  });

  it('sumarArchivoFallido suma veces por recurso y motivo', async () => {
    const uno = await crearDataset({ titulo: 'Directores inventados' });
    await datos.sumarArchivoFallido({ ...ARCHIVO, motivo: 'tamano', datasetId: uno }, AHORA);
    await datos.sumarArchivoFallido({ ...ARCHIVO, motivo: 'tamano', datasetId: uno }, '2026-11-30 12:05:00');
    // Otro motivo del mismo archivo: otra fila
    await datos.sumarArchivoFallido({ ...ARCHIVO, motivo: 'tiempo', datasetId: uno }, '2026-11-30 12:10:00');
    const fila = { recurso_id: ARCHIVO.recursoId, dataset_id: uno, nombre: 'Directores 2026', formato: 'CSV', url: ARCHIVO.url };
    assert.deepEqual(await archivosFallidos(), [
      { ...fila, motivo: 'tamano', veces: 2, ultima_at: '2026-11-30 12:05:00' },
      { ...fila, motivo: 'tiempo', veces: 1, ultima_at: '2026-11-30 12:10:00' }
    ]);
  });

  it('la última vez deja el nombre, el formato y la URL de ese momento; sin dataset, NULL', async () => {
    await datos.sumarArchivoFallido({ ...ARCHIVO, motivo: 'host', datasetId: null }, AHORA);
    const reemplazado = { nombre: 'Directores 2026 (corregido)', formato: 'XLSX', url: 'https://datos.comodoro.gov.ar/b.xlsx' };
    await datos.sumarArchivoFallido({ ...ARCHIVO, ...reemplazado, motivo: 'host', datasetId: null }, '2026-11-30 13:00:00');
    assert.deepEqual(await archivosFallidos(), [{
      recurso_id: ARCHIVO.recursoId, motivo: 'host', dataset_id: null, ...reemplazado, veces: 2, ultima_at: '2026-11-30 13:00:00'
    }]);
  });

  it('recorta el nombre a 255, el formato a 20 y la URL a 1000 (contados con Array.from)', async () => {
    const url = `https://datos.test/${'ñ'.repeat(1000)}`;
    await datos.sumarArchivoFallido(
      { recursoId: 'rec-largo', motivo: 'roto', datasetId: null, nombre: '😀'.repeat(256), formato: 'X'.repeat(21), url }, AHORA
    );
    const [fila] = await archivosFallidos();
    assert.equal(fila.nombre, '😀'.repeat(255));
    assert.equal(fila.formato, 'X'.repeat(20));
    assert.equal(fila.url, Array.from(url).slice(0, 1000).join(''));
  });

  it('un motivo fuera de MOTIVOS_DE_ARCHIVO, o un recurso, un dataset, un texto o una hora mal armados, no escriben nada', async () => {
    const bien = { ...ARCHIVO, motivo: 'tamano', datasetId: null };
    const malos = [
      ...['ocupado', 'TAMANO', '', undefined, 1].map((motivo) => ({ ...bien, motivo })),
      ...['', 'x'.repeat(65), 5, null].map((recursoId) => ({ ...bien, recursoId })),
      ...[0, -1, 1.5, '3'].map((datasetId) => ({ ...bien, datasetId })),
      { ...bien, nombre: null }, { ...bien, formato: undefined }, { ...bien, url: 7 }
    ];
    for (const malo of malos) await assert.rejects(datos.sumarArchivoFallido(malo, AHORA), TypeError, JSON.stringify(malo));
    await assert.rejects(datos.sumarArchivoFallido(bien, '2026-11-30'), TypeError);
    assert.deepEqual(await archivosFallidos(), []);
  });
});

describe('el resumen de Configuración → Datito', () => {
  it('el mes de hoy y el anterior, con cada columna sumada', async () => {
    await datos.sumarUso('2026-11-01', { preguntas: 3, redactadas: 2, tokens_entrada: 1000, tokens_cache_lectura: 50 });
    await datos.sumarUso('2026-11-30', { preguntas: 4, errores: 1, archivos_no_leidos: 2, tokens_salida: 70 });
    await datos.sumarUso('2026-10-01', { preguntas: 10, llamadas: 20, votos_si: 3 });
    await datos.sumarUso('2026-10-31', { preguntas: 1, tokens_cache_escritura: 9 });
    // Fuera de los dos meses
    await datos.sumarUso('2026-09-30', { preguntas: 100 });
    await datos.sumarUso('2026-12-01', { preguntas: 100 });

    const { mes, mesAnterior } = await datos.resumen('2026-11-30');
    assert.deepEqual(mes, {
      ...USO_EN_CERO, preguntas: 7, redactadas: 2, errores: 1, archivos_no_leidos: 2, tokens_entrada: 1000, tokens_salida: 70,
      tokens_cache_lectura: 50
    });
    assert.deepEqual(mesAnterior, { ...USO_EN_CERO, preguntas: 11, llamadas: 20, votos_si: 3, tokens_cache_escritura: 9 });
  });

  it('en enero, el anterior es diciembre del año pasado; sin uso, todo en cero', async () => {
    await datos.sumarUso('2026-12-31', { preguntas: 5 });
    await datos.sumarUso('2027-01-01', { preguntas: 2 });
    const enero = await datos.resumen('2027-01-10');
    assert.deepEqual(enero.mes, { ...USO_EN_CERO, preguntas: 2 });
    assert.deepEqual(enero.mesAnterior, { ...USO_EN_CERO, preguntas: 5 });

    const vacio = await datos.resumen('2026-06-15');
    assert.deepEqual(vacio, {
      mes: USO_EN_CERO, mesAnterior: USO_EN_CERO, masConsultados: [], fallidas: [], fallidasTotal: 0, archivosFallidos: []
    });
  });

  it('los más consultados: los últimos 30 días, de más a menos veces, con el título', async () => {
    const arbolado = await crearDataset({ titulo: 'Arbolado inventado' });
    const becas = await crearDataset({ titulo: 'Becas inventadas' });
    const cloacas = await crearDataset({ titulo: 'Cloacas inventadas' });
    const mostrar = async (fecha, id, veces) => { for (let i = 0; i < veces; i++) await datos.sumarMostrado(fecha, id); };
    await mostrar('2026-11-30', becas, 2);
    await mostrar('2026-11-01', becas, 1);
    await mostrar('2026-11-15', arbolado, 3);
    await mostrar('2026-11-20', cloacas, 1);
    // Fuera de los 30 días (el 31/10 es el día 31 hacia atrás) y del futuro
    await mostrar('2026-10-31', cloacas, 9);
    await mostrar('2026-12-01', cloacas, 9);

    const { masConsultados } = await datos.resumen('2026-11-30');
    assert.deepEqual(masConsultados, [
      { dataset_id: arbolado, titulo: 'Arbolado inventado', veces: 3 },
      { dataset_id: becas, titulo: 'Becas inventadas', veces: 3 },
      { dataset_id: cloacas, titulo: 'Cloacas inventadas', veces: 1 }
    ]);
  });

  it('lo que falló: los últimos 90 días, más nuevas primero, con el título del dataset o null', async () => {
    const uno = await crearDataset({ titulo: 'Licencias comerciales inventadas' });
    const fallida = (creada, pregunta, motivo, datasetId = null) => query(
      'INSERT INTO datito_fallidas (creada_at, pregunta, motivo, dataset_id) VALUES (?, ?, ?, ?)',
      [creada, pregunta, motivo, datasetId]
    ).then((r) => r.insertId);
    const vieja = await fallida('2026-09-01 00:00:00', '¿Cuántos kioscos hay?', 'no_esta');
    const media = await fallida('2026-11-15 09:30:00', '¿Cuánto suman las licencias?', 'cuenta', uno);
    const nueva = await fallida('2026-11-30 11:59:00', '¿Dónde está el punto limpio?', 'no_sirvio');
    // Fuera de los 90 días
    await fallida('2026-08-31 23:59:59', '¿Qué pasó en agosto?', 'no_esta');

    const { fallidas, fallidasTotal } = await datos.resumen('2026-11-30');
    // Sin archivo, búsqueda ni respuesta
    const sinLoNuevo = { archivo: null, formato: null, url: null, buscado: [], respuesta: null };
    assert.deepEqual(fallidas, [
      { id: nueva, creada: '2026-11-30 11:59:00', pregunta: '¿Dónde está el punto limpio?', motivo: 'no_sirvio', dataset_id: null,
        titulo: null, ...sinLoNuevo },
      { id: media, creada: '2026-11-15 09:30:00', pregunta: '¿Cuánto suman las licencias?', motivo: 'cuenta', dataset_id: uno,
        titulo: 'Licencias comerciales inventadas', ...sinLoNuevo },
      { id: vieja, creada: '2026-09-01 00:00:00', pregunta: '¿Cuántos kioscos hay?', motivo: 'no_esta', dataset_id: null,
        titulo: null, ...sinLoNuevo }
    ]);
    assert.equal(fallidasTotal, 3);
  });

  it('lo que falló trae el archivo, lo buscado (una lista; [] si no hay o no se puede leer) y la respuesta', async () => {
    const archivo = { nombre: 'Directores 2026', formato: 'CSV', url: 'https://datos.comodoro.gov.ar/a.csv' };
    const conBusqueda = await datos.guardarFallida({
      pregunta: '¿Quién dirige las plazas inventadas?', motivo: 'sin_filas', archivo, buscado: ['plazas inventadas', 'directora']
    }, '2026-11-30 11:00:00');
    const voto = await datos.guardarFallida(
      { pregunta: '¿Cuántas plazas inventadas hay?', motivo: 'no_sirvio', archivo, respuesta: 'filas' }, '2026-11-30 10:00:00'
    );
    // Lo buscado guardado que no es una lista de textos (roto, un objeto, null o con un número) se lee como ninguno
    const conBuscado = (hora, buscado) => query(
      "INSERT INTO datito_fallidas (creada_at, pregunta, motivo, buscado) VALUES (?, 'Inventada', 'sin_filas', ?)", [hora, buscado]
    ).then((r) => r.insertId);
    const rotos = [
      await conBuscado('2026-11-30 09:00:00', '["plazas"'),
      await conBuscado('2026-11-30 08:00:00', '{"0":"plazas"}'),
      await conBuscado('2026-11-30 07:00:00', 'null'),
      await conBuscado('2026-11-30 06:00:00', '["plazas",3]')
    ];
    const { fallidas } = await datos.resumen('2026-11-30');
    const loNuevo = (f) => ({ id: f.id, archivo: f.archivo, formato: f.formato, url: f.url, buscado: f.buscado, respuesta: f.respuesta });
    const leido = { archivo: 'Directores 2026', formato: 'CSV', url: 'https://datos.comodoro.gov.ar/a.csv' };
    assert.deepEqual(fallidas.map(loNuevo), [
      { id: conBusqueda, ...leido, buscado: ['plazas inventadas', 'directora'], respuesta: null },
      { id: voto, ...leido, buscado: [], respuesta: 'filas' },
      ...rotos.map((id) => ({ id, archivo: null, formato: null, url: null, buscado: [], respuesta: null }))
    ]);
  });

  // Una fila de los archivos que no se pudieron leer, con las veces y la última vez que se piden
  const archivoFallido = (recursoId, motivo, veces, ultima, datasetId = null) => query(
    `INSERT INTO datito_archivos_fallidos (recurso_id, motivo, dataset_id, nombre, formato, url, veces, ultima_at)
     VALUES (?, ?, ?, ?, 'CSV', ?, ?, ?)`,
    [recursoId, motivo, datasetId, `Archivo ${recursoId}`, `https://datos.test/${recursoId}.csv`, veces, ultima]
  );

  it('los archivos que no se pudieron leer: los últimos 90 días, por veces y, con las mismas, la última vez más nueva', async () => {
    const uno = await crearDataset({ titulo: 'Directores inventados' });
    await archivoFallido('rec-a', 'tamano', 3, '2026-11-20 10:00:00', uno);
    await archivoFallido('rec-b', 'host', 3, '2026-11-29 08:00:00');
    // El día de hace 90 días, a las 00:00: entra
    await archivoFallido('rec-c', 'roto', 5, '2026-09-01 00:00:00', uno);
    await archivoFallido('rec-a', 'tiempo', 1, '2026-11-30 11:59:00', uno);
    // Con las mismas veces y la misma hora, por el recurso
    await archivoFallido('rec-e', 'formato', 1, '2026-11-30 11:59:00');
    // Fuera de los 90 días (aunque tenga más veces) y del futuro
    await archivoFallido('rec-viejo', 'tamano', 9, '2026-08-31 23:59:59', uno);
    await archivoFallido('rec-futuro', 'tamano', 9, '2026-12-01 00:00:00', uno);

    const { archivosFallidos } = await datos.resumen('2026-11-30');
    const fila = (recursoId, motivo, veces, ultima, datasetId = null) => ({
      recurso_id: recursoId, motivo, dataset_id: datasetId, titulo: datasetId === null ? null : 'Directores inventados',
      nombre: `Archivo ${recursoId}`, formato: 'CSV', url: `https://datos.test/${recursoId}.csv`, veces, ultima
    });
    assert.deepEqual(archivosFallidos, [
      fila('rec-c', 'roto', 5, '2026-09-01 00:00:00', uno),
      fila('rec-b', 'host', 3, '2026-11-29 08:00:00'),
      fila('rec-a', 'tamano', 3, '2026-11-20 10:00:00', uno),
      fila('rec-a', 'tiempo', 1, '2026-11-30 11:59:00', uno),
      fila('rec-e', 'formato', 1, '2026-11-30 11:59:00')
    ]);
  });

  it('los archivos que no se pudieron leer: hasta 100, los de más veces', async () => {
    assert.equal(datos.TOPE_DE_ARCHIVOS_FALLIDOS, 100);
    const filas = Array.from({ length: 101 }, (_, i) => [
      `rec-${String(i).padStart(3, '0')}`, 'tamano', null, 'Archivo inventado', 'CSV', 'https://datos.test/a.csv', i + 1, AHORA
    ]);
    await query('INSERT INTO datito_archivos_fallidos (recurso_id, motivo, dataset_id, nombre, formato, url, veces, ultima_at) VALUES ?',
      [filas]);
    const { archivosFallidos } = await datos.resumen('2026-11-30');
    assert.equal(archivosFallidos.length, 100);
    assert.deepEqual(archivosFallidos.map((a) => a.veces), Array.from({ length: 100 }, (_, i) => 101 - i));
  });

  it('lo que falló: hasta 500, las más nuevas, con el total de los 90 días', async () => {
    assert.equal(datos.TOPE_DE_FALLIDAS, 500);
    // 501 en los 90 días, una por minuto del 20/11 (la 0, a las 00:00, es la más vieja), y una de antes de los 90 días
    const hora = (i) => `2026-11-20 ${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00`;
    const filas = Array.from({ length: 501 }, (_, i) => [hora(i), `Pregunta inventada ${i}`, 'no_esta']);
    filas.push(['2026-08-01 10:00:00', 'Pregunta vieja', 'no_esta']);
    await query('INSERT INTO datito_fallidas (creada_at, pregunta, motivo) VALUES ?', [filas]);

    const { fallidas, fallidasTotal } = await datos.resumen('2026-11-30');
    assert.equal(fallidasTotal, 501);
    assert.equal(fallidas.length, 500);
    assert.deepEqual(fallidas.map((f) => f.creada), Array.from({ length: 500 }, (_, i) => hora(500 - i)));
    assert.equal(fallidas[0].pregunta, 'Pregunta inventada 500');
    assert.equal(fallidas.at(-1).pregunta, 'Pregunta inventada 1');
  });

  it('un hoy que no es AAAA-MM-DD no consulta nada', async () => {
    await assert.rejects(datos.resumen('30/11/2026'), TypeError);
    await assert.rejects(datos.resumen(undefined), TypeError);
  });
});

// Una fila de cada tabla que se limpia, con la hora que se pide
const conHora = {
  fallida: (creada) => query("INSERT INTO datito_fallidas (creada_at, pregunta, motivo) VALUES (?, 'Inventada', 'no_esta')",
    [creada]).then((r) => r.insertId),
  cupo: (creado) => query("INSERT INTO datito_cupos (tipo, clave, ventana, cantidad, creado_at) VALUES ('persona', ?, ?, 1, ?)",
    [hashDe(creado, SECRETO), creado.slice(0, 13), creado]),
  archivo: (leido) => query(
    "INSERT INTO datito_archivos (recurso_id, url, columnas, filas, bytes, leido_at) VALUES (?, 'https://datos.test/a.csv', '[]', '', 0, ?)",
    [`rec-${leido.replace(/\D/g, '')}`, leido]
  )
};

const quedan = async () => ({
  fallidas: (await query("SELECT DATE_FORMAT(creada_at, '%Y-%m-%d %H:%i:%s') AS h FROM datito_fallidas ORDER BY creada_at"))
    .map((f) => f.h),
  cupos: (await query("SELECT DATE_FORMAT(creado_at, '%Y-%m-%d %H:%i:%s') AS h FROM datito_cupos ORDER BY creado_at"))
    .map((f) => f.h),
  archivos: (await query("SELECT DATE_FORMAT(leido_at, '%Y-%m-%d %H:%i:%s') AS h FROM datito_archivos ORDER BY leido_at"))
    .map((f) => f.h)
});

describe('la limpieza', () => {
  it('borra lo vencido, respeta lo de 89 días, anota la hora y no vuelve a correr antes de 1 h', async () => {
    // Fallidas: 91 días, 90 días y un segundo (se borran), 90 justos y 89 (quedan)
    for (const h of ['2026-08-31 12:00:00', '2026-09-01 11:59:59', '2026-09-01 12:00:00', '2026-09-02 12:00:00']) {
      await conHora.fallida(h);
    }
    // Cupos: 2 días y un segundo (se borra), 2 días justos y 1 día (quedan)
    for (const h of ['2026-11-28 11:59:59', '2026-11-28 12:00:00', '2026-11-29 12:00:00']) await conHora.cupo(h);
    // Caché: 24 h y un segundo (se borra), 24 h justas y 23 h (quedan)
    for (const h of ['2026-11-29 11:59:59', '2026-11-29 12:00:00', '2026-11-30 01:00:00']) await conHora.archivo(h);
    await datos.guardarCatalogo([{ name: 'catalogo-viejo' }], '2026-01-01 00:00:00');

    assert.equal(await datos.limpiarSiToca(AHORA), true);
    assert.deepEqual(await quedan(), {
      fallidas: ['2026-09-01 12:00:00', '2026-09-02 12:00:00'],
      cupos: ['2026-11-28 12:00:00', '2026-11-29 12:00:00'],
      archivos: ['2026-11-29 12:00:00', '2026-11-30 01:00:00']
    });
    assert.equal((await datos.leerConfig()).limpiezaAt, AHORA);
    // El catálogo no se limpia: se reemplaza al leerlo de nuevo
    assert.equal((await datos.leerCatalogoGuardado()).paquetes.length, 1);

    // Antes de la hora no corre, aunque haya algo vencido
    assert.equal(await datos.limpiarSiToca('2026-11-30 12:59:59'), false);
    assert.deepEqual((await quedan()).fallidas, ['2026-09-01 12:00:00', '2026-09-02 12:00:00']);
    assert.equal((await datos.leerConfig()).limpiezaAt, AHORA);

    // A la hora, sí: lo de 90 días justos ya pasó los 90
    assert.equal(await datos.limpiarSiToca('2026-11-30 13:00:00'), true);
    assert.deepEqual((await quedan()).fallidas, ['2026-09-02 12:00:00']);
    assert.equal((await datos.leerConfig()).limpiezaAt, '2026-11-30 13:00:00');
  });

  it('dos pedidos a la vez: limpia uno solo', async () => {
    const resultados = await Promise.all([datos.limpiarSiToca(AHORA), datos.limpiarSiToca(AHORA), datos.limpiarSiToca(AHORA)]);
    assert.deepEqual(resultados.filter(Boolean).length, 1);
  });

  it('una limpieza anotada en el futuro no la frena', async () => {
    await query("UPDATE datito_config SET limpieza_at = '2026-12-05 00:00:00' WHERE id = 1");
    await conHora.fallida('2026-08-01 00:00:00');
    assert.equal(await datos.limpiarSiToca(AHORA), true);
    assert.deepEqual((await quedan()).fallidas, []);
    assert.equal((await datos.leerConfig()).limpiezaAt, AHORA);
  });

  it('limpiarSiToca borra los archivos fallidos de más de 90 días sin fallar', async () => {
    // 90 días y un segundo sin fallar (se borra), 90 justos y 89 (quedan)
    for (const [recurso, ultima] of [['rec-1', '2026-09-01 11:59:59'], ['rec-2', '2026-09-01 12:00:00'], ['rec-3', '2026-09-02 12:00:00']]) {
      await query(
        "INSERT INTO datito_archivos_fallidos (recurso_id, motivo, veces, ultima_at) VALUES (?, 'tamano', 4, ?)", [recurso, ultima]
      );
    }
    assert.equal(await datos.limpiarSiToca(AHORA), true);
    const filas = await query('SELECT recurso_id FROM datito_archivos_fallidos ORDER BY recurso_id');
    assert.deepEqual(filas.map((f) => f.recurso_id), ['rec-2', 'rec-3']);
  });

  it('sin la fila de la configuración también limpia, y la deja apagada', async () => {
    await query('DELETE FROM datito_config');
    await conHora.fallida('2026-08-01 00:00:00');
    assert.equal(await datos.limpiarSiToca(AHORA), true);
    assert.deepEqual((await quedan()).fallidas, []);
    assert.deepEqual(await datos.leerConfig(), { ...CONFIG_POR_DEFECTO, limpiezaAt: AHORA });
    assert.equal(await datos.limpiarSiToca('2026-11-30 12:30:00'), false);
  });
});

describe('la caché de los archivos', () => {
  const URL = 'https://datos.comodoro.gov.ar/dataset/inventado/resource/rec-1/download/autoridades.csv';
  // El archivo del catálogo, como lo pasa quien lee: su URL y, de un catálogo guardado antes del despliegue, sin `modificado`
  const DEL_CATALOGO = Object.freeze({ url: URL });
  const TABLA = Object.freeze({
    columnas: ['Nombre', 'Cargo', 'Observación'],
    filas: [['Ana Inventada', 'Directora General', 'Subr.'], ['Beto Ficticio', 'Jefe de Departamento', '😀 ñandú']],
    cortado: true
  });

  it('ida y vuelta: columnas en JSON, filas en JSON con gzip, el tamaño y la hora', async () => {
    assert.equal(await datos.guardarArchivo('rec-1', URL, TABLA, AHORA), true);
    assert.deepEqual(await datos.leerArchivoGuardado('rec-1', AHORA, DEL_CATALOGO), TABLA);

    const [fila] = await query(
      "SELECT url, columnas, filas, bytes, DATE_FORMAT(leido_at, '%Y-%m-%d %H:%i:%s') AS leido_at FROM datito_archivos WHERE recurso_id = ?",
      ['rec-1']
    );
    assert.equal(fila.url, URL);
    assert.deepEqual(JSON.parse(fila.columnas), TABLA.columnas);
    assert.ok(Buffer.isBuffer(fila.filas));
    assert.deepEqual([...fila.filas.subarray(0, 2)], [0x1f, 0x8b], 'gzip');
    assert.deepEqual(JSON.parse(gunzipSync(fila.filas).toString('utf8')), { filas: TABLA.filas, cortado: true });
    assert.equal(fila.bytes, fila.filas.length);
    assert.equal(fila.leido_at, AHORA);
  });

  it('vale menos de 24 h; lo que no está, null', async () => {
    await datos.guardarArchivo('rec-1', URL, TABLA, AHORA);
    assert.deepEqual(await datos.leerArchivoGuardado('rec-1', '2026-12-01 11:59:59', DEL_CATALOGO), TABLA);
    assert.equal(await datos.leerArchivoGuardado('rec-1', '2026-12-01 12:00:00', DEL_CATALOGO), null);
    assert.equal(await datos.leerArchivoGuardado('rec-2', AHORA, DEL_CATALOGO), null);
    // Una lectura anotada después de `ahora` (un reloj que volvió atrás) no se usa
    assert.equal(await datos.leerArchivoGuardado('rec-1', '2026-11-30 11:59:59', DEL_CATALOGO), null);
  });

  it('guardar de nuevo reemplaza la lectura anterior', async () => {
    await datos.guardarArchivo('rec-1', URL, TABLA, AHORA);
    const otra = { columnas: ['Barrio'], filas: [['Centro inventado']], cortado: false };
    await datos.guardarArchivo('rec-1', `${URL}?v=2`, otra, '2026-12-01 11:00:00');
    assert.deepEqual(await datos.leerArchivoGuardado('rec-1', '2026-12-02 10:59:59', { url: `${URL}?v=2` }), otra);
    assert.equal((await query('SELECT COUNT(*) AS n FROM datito_archivos'))[0].n, 1);
  });

  it('sin `cortado`, se guarda como false', async () => {
    await datos.guardarArchivo('rec-1', URL, { columnas: ['A'], filas: [['1']] }, AHORA);
    assert.deepEqual(await datos.leerArchivoGuardado('rec-1', AHORA, DEL_CATALOGO), { columnas: ['A'], filas: [['1']], cortado: false });
  });

  it('una fila guardada rota se lee como si no estuviera', async () => {
    await query(
      "INSERT INTO datito_archivos (recurso_id, url, columnas, filas, bytes, leido_at) VALUES ('rec-roto', ?, '[\"A\"]', 'no es gzip', 10, ?)",
      [URL, AHORA]
    );
    assert.equal(await datos.leerArchivoGuardado('rec-roto', AHORA, DEL_CATALOGO), null);
  });

  // Spec 2026-12-03-datito-mejoras-entrega-1, sección 8: un archivo reemplazado en el portal no se sirve de la caché
  it('vale solo con la misma URL, comparada tal cual (la columna no distingue mayúsculas): con otra, ni el sello ni la tabla', async () => {
    await datos.guardarArchivo('rec-1', URL, TABLA, AHORA);
    for (const otra of [`${URL}?v=2`, URL.replace('autoridades', 'Autoridades'), 'https://datos.comodoro.gov.ar/otro.csv']) {
      assert.equal(await datos.selloDelArchivo('rec-1', AHORA, { url: otra }), null, otra);
      assert.equal(await datos.leerArchivoGuardado('rec-1', AHORA, { url: otra }), null, otra);
    }
    assert.equal(await datos.selloDelArchivo('rec-1', AHORA, DEL_CATALOGO), AHORA);
    assert.deepEqual(await datos.leerArchivoGuardado('rec-1', AHORA, DEL_CATALOGO), TABLA);
  });

  it('con `modificado`, vale solo una lectura de esa hora en adelante; sin él (un catálogo de antes), solo se mira la URL', async () => {
    await datos.guardarArchivo('rec-1', URL, TABLA, AHORA);
    // Cargado en el portal después de la lectura: la caché tiene el archivo de antes
    const despues = { url: URL, modificado: '2026-11-30 12:00:01' };
    assert.equal(await datos.selloDelArchivo('rec-1', '2026-11-30 13:00:00', despues), null);
    assert.equal(await datos.leerArchivoGuardado('rec-1', '2026-11-30 13:00:00', despues), null);
    for (const modificado of [AHORA, '2026-11-30 11:59:59', '2026-03-01 22:30:00', null, undefined]) {
      const archivo = modificado === undefined ? { url: URL } : { url: URL, modificado };
      assert.equal(await datos.selloDelArchivo('rec-1', '2026-11-30 13:00:00', archivo), AHORA, String(modificado));
      assert.deepEqual(await datos.leerArchivoGuardado('rec-1', '2026-11-30 13:00:00', archivo), TABLA, String(modificado));
    }
    // Con la misma URL y otra lectura, posterior a la carga, vale de nuevo
    await datos.guardarArchivo('rec-1', URL, TABLA, '2026-11-30 12:30:00');
    assert.equal(await datos.selloDelArchivo('rec-1', '2026-11-30 13:00:00', despues), '2026-11-30 12:30:00');
  });

  it('un `modificado` posterior a `ahora` (el reloj del portal adelantado) se toma como null: si no, el archivo se bajaría en cada pregunta', async () => {
    await datos.guardarArchivo('rec-1', URL, TABLA, AHORA);
    const adelantado = { url: URL, modificado: '2026-11-30 13:00:00' };
    assert.equal(await datos.selloDelArchivo('rec-1', '2026-11-30 12:30:00', adelantado), AHORA);
    assert.deepEqual(await datos.leerArchivoGuardado('rec-1', '2026-11-30 12:30:00', adelantado), TABLA);
    // Cuando `ahora` llega a esa hora, vale de nuevo: la lectura de las 12:00 es de antes de la carga
    assert.equal(await datos.selloDelArchivo('rec-1', '2026-11-30 13:00:00', adelantado), null);
    assert.equal(await datos.leerArchivoGuardado('rec-1', '2026-11-30 13:00:00', adelantado), null);
  });

  it('una URL que no entra en la tabla no vale; un `modificado` mal armado, o sin el archivo del catálogo, es un error del que llama', async () => {
    await datos.guardarArchivo('rec-1', URL, TABLA, AHORA);
    for (const url of ['', `${URL}${'x'.repeat(1000)}`, null, undefined, 7]) {
      assert.equal(await datos.selloDelArchivo('rec-1', AHORA, { url }), null, String(url));
      assert.equal(await datos.leerArchivoGuardado('rec-1', AHORA, { url }), null, String(url));
    }
    for (const modificado of ['2026-11-30', '2026-11-30T12:00:00', '', 0]) {
      await assert.rejects(datos.selloDelArchivo('rec-1', AHORA, { url: URL, modificado }), TypeError, String(modificado));
      await assert.rejects(datos.leerArchivoGuardado('rec-1', AHORA, { url: URL, modificado }), TypeError, String(modificado));
    }
    for (const archivo of [undefined, null, URL]) {
      await assert.rejects(datos.selloDelArchivo('rec-1', AHORA, archivo), TypeError, String(archivo));
      await assert.rejects(datos.leerArchivoGuardado('rec-1', AHORA, archivo), TypeError, String(archivo));
    }
  });

  it('lo que no entra en la tabla no se guarda', async () => {
    assert.equal(await datos.guardarArchivo('x'.repeat(65), URL, TABLA, AHORA), false);
    assert.equal(await datos.guardarArchivo('rec-1', `${URL}${'x'.repeat(1000)}`, TABLA, AHORA), false);
    assert.deepEqual(await query('SELECT * FROM datito_archivos'), []);
  });

  it('columnas de más de 64 KB en JSON no se guardan', async () => {
    const columnas = Array.from({ length: 400 }, (_, i) => `columna ${i} ${'x'.repeat(190)}`);
    assert.ok(Buffer.byteLength(JSON.stringify(columnas)) > 65535);
    assert.equal(await datos.guardarArchivo('rec-1', URL, { columnas, filas: [], cortado: false }, AHORA), false);
    assert.deepEqual(await query('SELECT * FROM datito_archivos'), []);
  });

  // Celdas de 200 caracteres al azar (base64): casi no se comprimen
  const filasAlAzar = (cantidad) => {
    const texto = crypto.randomBytes(cantidad * 150).toString('base64');
    return Array.from({ length: cantidad }, (_, i) => [texto.slice(i * 200, (i + 1) * 200)]);
  };
  const comprimidas = (filas) => gzipSync(Buffer.from(JSON.stringify({ filas, cortado: false }))).length;

  it('el tope de lo comprimido es 4 MB: por encima no manda nada a la base', async () => {
    assert.equal(datos.TOPE_DE_LA_CACHE, 4 * 1024 * 1024);
    const filas = filasAlAzar(35000);
    assert.ok(comprimidas(filas) > datos.TOPE_DE_LA_CACHE, `comprimidas: ${comprimidas(filas)}`);
    assert.equal(await datos.guardarArchivo('rec-1', URL, { columnas: ['Dato'], filas, cortado: false }, AHORA), false);
    assert.deepEqual(await query('SELECT * FROM datito_archivos'), []);
  });

  it('justo debajo del tope se guarda y se lee: el pedido, con el doble en hexadecimal, entra en la base', async () => {
    const filas = filasAlAzar(25000);
    const tamano = comprimidas(filas);
    assert.ok(tamano > 3.5 * 1024 * 1024 && tamano <= datos.TOPE_DE_LA_CACHE, `comprimidas: ${tamano}`);
    const tabla = { columnas: ['Dato'], filas, cortado: false };
    assert.equal(await datos.guardarArchivo('rec-1', URL, tabla, AHORA), true);
    assert.deepEqual(await datos.leerArchivoGuardado('rec-1', AHORA, DEL_CATALOGO), tabla);
  });

  // Celdas iguales: lo comprimido es chico, lo que pesa es el JSON (Ruling 60). Cada fila ocupa 205 bytes con su coma
  const filasDeJson = (bytes) => Array.from({ length: Math.floor(bytes / 205) }, () => ['x'.repeat(200)]);
  const json = (filas) => Buffer.byteLength(JSON.stringify({ filas, cortado: false }));

  it('una tabla de más de 16 MB en JSON no se guarda ni se usa: TablaMuyGrande, sin escribir (Ruling 60)', async () => {
    assert.equal(datos.TOPE_DE_LA_TABLA, 16 * 1024 * 1024);
    const filas = filasDeJson(datos.TOPE_DE_LA_TABLA + 1024);
    assert.ok(json(filas) > datos.TOPE_DE_LA_TABLA && comprimidas(filas) < datos.TOPE_DE_LA_CACHE);
    await assert.rejects(datos.guardarArchivo('rec-1', URL, { columnas: ['Dato'], filas, cortado: false }, AHORA), datos.TablaMuyGrande);
    // Aunque el recurso o la URL no entren en la tabla: el tope se mide primero
    await assert.rejects(datos.guardarArchivo('x'.repeat(65), URL, { columnas: ['Dato'], filas, cortado: false }, AHORA), datos.TablaMuyGrande);
    assert.deepEqual(await query('SELECT * FROM datito_archivos'), []);
    // Justo en el tope, sí
    const justas = filasDeJson(datos.TOPE_DE_LA_TABLA - 4096);
    assert.ok(json(justas) <= datos.TOPE_DE_LA_TABLA);
    assert.equal(await datos.guardarArchivo('rec-1', URL, { columnas: ['Dato'], filas: justas, cortado: false }, AHORA), true);
  });

  it('una fila guardada que pasa los 16 MB al descomprimirla se lee como si no estuviera (Ruling 60)', async () => {
    const filas = filasDeJson(datos.TOPE_DE_LA_TABLA + 1024);
    await query(
      "INSERT INTO datito_archivos (recurso_id, url, columnas, filas, bytes, leido_at) VALUES ('rec-grande', ?, '[\"Dato\"]', ?, 1, ?)",
      [URL, gzipSync(Buffer.from(JSON.stringify({ filas, cortado: false }))), AHORA]
    );
    assert.equal(await datos.leerArchivoGuardado('rec-grande', AHORA, DEL_CATALOGO), null);
  });

  it('el sello de un archivo guardado: la hora de su lectura, si vale; si no, null (Ruling 60)', async () => {
    assert.equal(await datos.selloDelArchivo('rec-1', AHORA, DEL_CATALOGO), null);
    await datos.guardarArchivo('rec-1', URL, TABLA, AHORA);
    assert.equal(await datos.selloDelArchivo('rec-1', AHORA, DEL_CATALOGO), AHORA);
    assert.equal(await datos.selloDelArchivo('rec-1', '2026-12-01 11:59:59', DEL_CATALOGO), AHORA);
    assert.equal(await datos.selloDelArchivo('rec-1', '2026-12-01 12:00:00', DEL_CATALOGO), null, 'vencido');
    assert.equal(await datos.selloDelArchivo('rec-1', '2026-11-30 11:59:59', DEL_CATALOGO), null, 'con una hora posterior');
    await datos.guardarArchivo('rec-1', URL, TABLA, '2026-11-30 13:00:00');
    assert.equal(await datos.selloDelArchivo('rec-1', '2026-11-30 13:00:00', DEL_CATALOGO), '2026-11-30 13:00:00', 'otra lectura, otro sello');
    assert.equal(await datos.selloDelArchivo('x'.repeat(65), AHORA, DEL_CATALOGO), null);
  });
});

describe('el catálogo guardado', () => {
  const PAQUETES = [
    { name: 'presupuesto-inventado', title: 'Presupuesto inventado', tags: [{ name: 'gastos' }],
      resources: [{ id: 'rec-9', format: 'CSV', url: 'https://datos.test/p.csv' }] },
    { name: 'arbolado-inventado', title: 'Arbolado inventado', tags: [], resources: [] }
  ];
  // `datasets.updated_at` es un TIMESTAMP (un instante): se escribe con FROM_UNIXTIME, que no depende de la zona de la sesión
  const segundosDeArgentina = (hora) => Date.parse(`${hora.replace(' ', 'T')}-03:00`) / 1000;
  const cambiado = (hora, id) => (id === undefined
    ? query('UPDATE datasets SET updated_at = FROM_UNIXTIME(?)', [segundosDeArgentina(hora)])
    : query('UPDATE datasets SET updated_at = FROM_UNIXTIME(?) WHERE id = ?', [segundosDeArgentina(hora), id]));
  // Los datasets de otros tests, cambiados antes de todas las horas de este bloque
  beforeEach(() => cambiado('2026-01-01 00:00:00'));

  it('sin nada guardado: ninguno, sin hora y vencido', async () => {
    assert.deepEqual(await datos.leerCatalogoGuardado(), { paquetes: [], leidoAt: null });
    assert.deepEqual(await datos.leerCatalogoGuardado(AHORA), { paquetes: [], leidoAt: null, vencido: true });
  });

  it('guarda cada paquete por su slug y anota la hora en la configuración', async () => {
    assert.equal(await datos.guardarCatalogo(PAQUETES, AHORA), 2);
    assert.deepEqual(await datos.leerCatalogoGuardado(), { paquetes: [PAQUETES[1], PAQUETES[0]], leidoAt: AHORA });
    assert.equal((await datos.leerConfig()).catalogoAt, AHORA);
    const filas = await query("SELECT slug, DATE_FORMAT(leido_at, '%Y-%m-%d %H:%i:%s') AS leido_at FROM datito_catalogo ORDER BY slug");
    assert.deepEqual(filas.map((f) => ({ ...f })), [
      { slug: 'arbolado-inventado', leido_at: AHORA }, { slug: 'presupuesto-inventado', leido_at: AHORA }
    ]);
  });

  it('reemplaza todo lo anterior; un paquete sin slug se saltea y uno repetido queda una vez', async () => {
    await datos.guardarCatalogo(PAQUETES, AHORA);
    const nuevo = { name: 'arbolado-inventado', title: 'Arbolado inventado 2026', resources: [] };
    assert.equal(await datos.guardarCatalogo([{ title: 'Sin slug' }, { name: '' }, { ...nuevo, title: 'Viejo' }, nuevo],
      '2026-12-01 08:00:00'), 1);
    assert.deepEqual(await datos.leerCatalogoGuardado(), { paquetes: [nuevo], leidoAt: '2026-12-01 08:00:00' });
  });

  it('con una lista vacía queda vacío, con la hora anotada', async () => {
    await datos.guardarCatalogo(PAQUETES, AHORA);
    assert.equal(await datos.guardarCatalogo([], '2026-12-01 08:00:00'), 0);
    assert.deepEqual(await datos.leerCatalogoGuardado(), { paquetes: [], leidoAt: '2026-12-01 08:00:00' });
  });

  it('con `ahora`, dice si venció: a las 24 h, medido en la base', async () => {
    await datos.guardarCatalogo(PAQUETES, AHORA);
    assert.equal((await datos.leerCatalogoGuardado('2026-12-01 11:59:59')).vencido, false);
    assert.equal((await datos.leerCatalogoGuardado('2026-12-01 12:00:00')).vencido, true);
    // Una hora anotada en el futuro no deja el catálogo fijo para siempre
    assert.equal((await datos.leerCatalogoGuardado('2026-11-29 12:00:00')).vencido, true);
  });

  // Spec 2026-12-03-datito-mejoras-entrega-1, sección 8: el catálogo al día
  it('vence también si un dataset cambió después de la lectura: su hora, pasada a hora argentina con UNIX_TIMESTAMP', async () => {
    const id = await crearDataset({});
    const deBaja = await crearDataset({ activo: 0 });
    await cambiado('2026-01-01 00:00:00');
    await datos.guardarCatalogo(PAQUETES, '2026-11-30 11:00:00');
    // Las 10:30 de Argentina son las 13:30 en UTC: leída sin pasarla a hora argentina (en una base en UTC), vencería. `ahora` es
    // las 14:00, así esa lectura equivocada tampoco queda después de `ahora`
    const ahora = '2026-11-30 14:00:00';
    await cambiado('2026-11-30 10:30:00', id);
    assert.equal((await datos.leerCatalogoGuardado(ahora)).vencido, false, 'antes de la lectura');
    await cambiado('2026-11-30 11:00:00', id);
    assert.equal((await datos.leerCatalogoGuardado(ahora)).vencido, false, 'a la misma hora de la lectura no es posterior');
    await cambiado('2026-11-30 11:00:01', id);
    assert.equal((await datos.leerCatalogoGuardado(ahora)).vencido, true, 'después de la lectura');
    // Cuenta el último cambio de todos, también el de un dataset dado de baja (un «eliminar» aprobado)
    await cambiado('2026-11-30 10:00:00', id);
    await cambiado('2026-11-30 11:30:00', deBaja);
    assert.equal((await datos.leerCatalogoGuardado(ahora)).vencido, true, 'dado de baja');
    // Sin `ahora`, sin vencido, como siempre
    assert.deepEqual(await datos.leerCatalogoGuardado(), { paquetes: [PAQUETES[1], PAQUETES[0]], leidoAt: '2026-11-30 11:00:00' });
  });

  it('un cambio con una hora posterior a `ahora` (el reloj de la base adelantado) no cuenta hasta que `ahora` llega a él', async () => {
    const id = await crearDataset({});
    await cambiado('2026-01-01 00:00:00');
    await datos.guardarCatalogo(PAQUETES, '2026-11-30 11:00:00');
    // Una hora después de AHORA: sin el tope, cada pregunta volvería a pedir el catálogo mientras dure la diferencia
    await cambiado('2026-11-30 13:00:00', id);
    assert.equal((await datos.leerCatalogoGuardado(AHORA)).vencido, false, 'una hora después de ahora');
    assert.equal((await datos.leerCatalogoGuardado('2026-11-30 12:59:59')).vencido, false, 'un segundo antes');
    assert.equal((await datos.leerCatalogoGuardado('2026-11-30 13:00:00')).vencido, true, 'ahora llegó');
    assert.equal((await datos.leerCatalogoGuardado('2026-11-30 13:00:01')).vencido, true, 'ahora lo pasó');
  });

  it('un cambio con una hora posterior a `ahora` no tapa el cambio de verdad de otro dataset después de la lectura', async () => {
    const adelantado = await crearDataset({});
    const otro = await crearDataset({});
    await cambiado('2026-01-01 00:00:00');
    await datos.guardarCatalogo(PAQUETES, '2026-11-30 11:00:00');
    await cambiado('2026-11-30 13:00:00', adelantado);
    assert.equal((await datos.leerCatalogoGuardado(AHORA)).vencido, false, 'solo el de la hora posterior');
    // El MAX de todos sería las 13:00, posterior a `ahora`: sin mirar solo los que no pasan `ahora`, este cambio no contaría
    await cambiado('2026-11-30 11:30:00', otro);
    assert.equal((await datos.leerCatalogoGuardado(AHORA)).vencido, true, 'el otro cambió después de la lectura');
  });

  it('un cambio de verdad (el ON UPDATE de la base) después de la lectura lo vence; sin cambios, no', async () => {
    const id = await crearDataset({});
    const hace = (segundos) => ahoraArgentina(new Date(Date.now() - segundos * 1000));
    // `ahora` con un minuto de margen: el reloj del Docker y el de Node pueden diferir en unos segundos, y un cambio posterior a
    // `ahora` no cuenta
    const enUnMinuto = () => hace(-60);
    await cambiado(hace(7200));
    await datos.guardarCatalogo(PAQUETES, hace(3600));
    assert.equal((await datos.leerCatalogoGuardado(enUnMinuto())).vencido, false, 'sin cambios');
    await query('UPDATE datasets SET titulo = ? WHERE id = ?', [`Dataset cambiado ${sufijo()}`, id]);
    assert.equal((await datos.leerCatalogoGuardado(enUnMinuto())).vencido, true, 'con un cambio después');
  });

  it('una fila rota se saltea', async () => {
    await datos.guardarCatalogo(PAQUETES, AHORA);
    await query("UPDATE datito_catalogo SET datos = '{roto' WHERE slug = 'arbolado-inventado'");
    assert.deepEqual((await datos.leerCatalogoGuardado()).paquetes, [PAQUETES[0]]);
  });

  it('si algo falla al guardar, queda lo de antes, con su hora', async () => {
    await datos.guardarCatalogo(PAQUETES, AHORA);
    // Un trigger de la base de prueba rechaza el segundo paquete: el primero ya se escribió y el anterior ya se borró
    await query('DROP TRIGGER IF EXISTS falla_simulada_datito');
    await query(`CREATE TRIGGER falla_simulada_datito BEFORE INSERT ON datito_catalogo FOR EACH ROW
      BEGIN
        IF NEW.slug = 'falla' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Falla simulada'; END IF;
      END`);
    try {
      await assert.rejects(datos.guardarCatalogo([{ name: 'nuevo' }, { name: 'falla' }], '2026-12-01 08:00:00'),
        /Falla simulada/);
    } finally {
      await query('DROP TRIGGER IF EXISTS falla_simulada_datito');
    }
    assert.deepEqual(await datos.leerCatalogoGuardado(), { paquetes: [PAQUETES[1], PAQUETES[0]], leidoAt: AHORA });
  });
});

describe('conCandado', () => {
  const nombre = () => `rpad_test_datito_${sufijo()}`;
  const libre = async (candado) => Number((await query('SELECT IS_FREE_LOCK(?) AS libre', [candado]))[0].libre) === 1;

  it('libre: corre la función, devuelve su resultado y lo suelta', async () => {
    const candado = nombre();
    let tomadoAdentro = null;
    const resultado = await datos.conCandado(candado, 0, async () => {
      tomadoAdentro = !(await libre(candado));
      return { leidas: 3 };
    });
    assert.deepEqual(resultado, { ocupado: false, resultado: { leidas: 3 } });
    assert.equal(tomadoAdentro, true);
    assert.equal(await libre(candado), true);
  });

  it('ocupado desde otra conexión: no corre la función', async () => {
    const candado = nombre();
    const otra = await db().getConnection();
    try {
      const [[{ tomado }]] = await otra.query('SELECT GET_LOCK(?, 0) AS tomado', [candado]);
      assert.equal(Number(tomado), 1);
      let corrio = false;
      assert.deepEqual(await datos.conCandado(candado, 0, async () => { corrio = true; }), { ocupado: true });
      assert.equal(corrio, false);
    } finally {
      await otra.query('SELECT RELEASE_LOCK(?)', [candado]);
      otra.release();
    }
  });

  it('espera los segundos que se le piden a que lo suelten', async () => {
    const candado = nombre();
    const otra = await db().getConnection();
    try {
      await otra.query('SELECT GET_LOCK(?, 0)', [candado]);
      const soltar = new Promise((resolve) => {
        setTimeout(() => otra.query('SELECT RELEASE_LOCK(?)', [candado]).then(resolve), 300);
      });
      const resultado = await datos.conCandado(candado, 5, async () => 'leído');
      await soltar;
      assert.deepEqual(resultado, { ocupado: false, resultado: 'leído' });
    } finally {
      otra.release();
    }
  });

  it('si la función tira, el error sale y el candado queda libre', async () => {
    const candado = nombre();
    await assert.rejects(datos.conCandado(candado, 0, async () => { throw new Error('se cayó la lectura'); }),
      /se cayó la lectura/);
    assert.equal(await libre(candado), true);
  });
});

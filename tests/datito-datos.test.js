// Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, secciones 3, 4, 6 y 7): las consultas de las tablas de
// Datito (services/datitoDatos.js), contra una base de prueba propia y con un `ahora` fijo: la configuración, los cupos, el voto
// único, el uso, lo mostrado, lo que falló, el resumen, la limpieza, la caché de los archivos, el catálogo guardado y el candado.
// La entrega 2 (spec 2026-12-01-datito-fichas-y-cuentas, 3.1, 4.2 y 6) suma las cuentas de la configuración, sus dos contadores,
// el archivo de lo que falló, las fichas y las pedidas por archivo.
// Los datasets, las personas, las preguntas, las filas, las fichas y las claves son inventados.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { crearBaseDePrueba, cerrarDb, query, db } from './helpers.js';
import { asegurarBaseDePrueba, crearDataset } from './notas-fixtures.js';
import { LIMITES_POR_DEFECTO, hashDe, ventanaDeHora, ventanaDeDia } from '../services/datitoReglas.js';

const TABLAS = ['datito_fichas', 'datito_cupos', 'datito_uso', 'datito_fallidas', 'datito_mostrados', 'datito_catalogo', 'datito_archivos',
  'datito_config'];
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
  estado: 'apagado', cuentas: 'apagadas', limites: { ...LIMITES_POR_DEFECTO }, limpiezaAt: null, catalogoAt: null,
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

  it('las cuentas (spec 2026-12-01, 3.1): nacen apagadas; se guardan con quién y cuándo, y lo que no llega no las toca', async () => {
    const una = await crearUsuario('Una Inventada');
    assert.equal(await datos.guardarConfig({ cuentas: 'piloto' }, una, '2026-11-30 10:15:00'), true);
    assert.deepEqual(await datos.leerConfig(), {
      ...CONFIG_POR_DEFECTO, cuentas: 'piloto', cambiadoPor: una, cambiadoPorNombre: 'Una Inventada', cambiadoAt: '2026-11-30 10:15:00'
    });
    // Una pestaña vieja manda el estado y los límites, sin las cuentas: quedan como estaban
    assert.equal(await datos.guardarConfig({ estado: 'publico', limites: { persona_hora: 5 } }, una, '2026-11-30 11:00:00'), true);
    const config = await datos.leerConfig();
    assert.deepEqual([config.estado, config.cuentas, config.limites.persona_hora], ['publico', 'piloto', 5]);
    assert.equal(await datos.guardarConfig({ estado: 'piloto', cuentas: 'publicas' }, una, AHORA), true);
    assert.deepEqual((await query('SELECT estado, cuentas FROM datito_config WHERE id = 1')).map((f) => ({ ...f })),
      [{ estado: 'piloto', cuentas: 'publicas' }]);
  });

  it('unas cuentas que la API no deja pasar no se escriben', async () => {
    const una = await crearUsuario();
    for (const cuentas of ['prendidas', 'publico', 'Publicas', '', null, 1]) {
      await assert.rejects(datos.guardarConfig({ cuentas }, una, AHORA), TypeError, String(cuentas));
    }
    await assert.rejects(datos.guardarConfig({ estado: 'publico', cuentas: 'prendidas' }, una, AHORA), TypeError);
    assert.deepEqual(await datos.leerConfig(), CONFIG_POR_DEFECTO);
  });

  it('unas cuentas que la base guardó vacías (sin modo estricto) se leen como apagadas', async () => {
    const conexion = await db().getConnection();
    try {
      await conexion.query("SET SESSION sql_mode = ''");
      await conexion.query("UPDATE datito_config SET cuentas = 'prendidas' WHERE id = 1");
    } finally {
      conexion.destroy();
    }
    assert.deepEqual(await query('SELECT cuentas FROM datito_config WHERE id = 1'), [{ cuentas: '' }]);
    assert.equal((await datos.leerConfig()).cuentas, 'apagadas');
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
  preguntas: 0, llamadas: 0, redactadas: 0, errores: 0, archivos_no_leidos: 0, votos_si: 0, cuentas: 0, cuentas_sin_ficha: 0,
  tokens_entrada: 0, tokens_salida: 0, tokens_cache_escritura: 0, tokens_cache_lectura: 0
});

describe('el uso del día', () => {
  it('suma los campos dados y deja los demás como estaban', async () => {
    await datos.sumarUso('2026-11-30', { preguntas: 1, llamadas: 2, tokens_entrada: 1500, tokens_salida: 120 });
    await datos.sumarUso('2026-11-30', { preguntas: 1, llamadas: 1, redactadas: 1, tokens_entrada: 900 });
    await datos.sumarUso('2026-11-30', { votos_si: 1 });
    await datos.sumarUso('2026-11-30', { cuentas: 1 });
    await datos.sumarUso('2026-11-30', { cuentas: 1, cuentas_sin_ficha: 2 });
    const [fila] = await query('SELECT * FROM datito_uso WHERE fecha = ?', ['2026-11-30']);
    const { fecha, ...columnas } = fila;
    assert.ok(fecha);
    // La fila entera: COLUMNAS_DE_USO son todas las columnas de la tabla
    assert.deepEqual(Object.fromEntries(Object.entries(columnas).map(([k, v]) => [k, Number(v)])), {
      ...USO_EN_CERO, preguntas: 2, llamadas: 3, redactadas: 1, votos_si: 1, cuentas: 2, cuentas_sin_ficha: 2, tokens_entrada: 2400,
      tokens_salida: 120
    });
    assert.deepEqual(datos.COLUMNAS_DE_USO, [
      'preguntas', 'llamadas', 'redactadas', 'errores', 'archivos_no_leidos', 'votos_si', 'cuentas', 'cuentas_sin_ficha',
      'tokens_entrada', 'tokens_salida', 'tokens_cache_escritura', 'tokens_cache_lectura'
    ]);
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
    // Sin archivo: lo que falló antes de las cuentas, y lo que no es una cuenta
    assert.deepEqual((await query('SELECT recurso_id FROM datito_fallidas')).map((f) => f.recurso_id), [null, null]);
  });

  it('guardarFallida de una cuenta anota también su archivo (spec 2026-12-01, 3.2); uno que no entra no se guarda', async () => {
    const uno = await crearDataset({ titulo: 'Pasajeros inventados' });
    const id = await datos.guardarFallida(
      { pregunta: '¿Cuántos pasajeros hubo?', motivo: 'cuenta', datasetId: uno, recursoId: 'rec-pasajeros-2026' }, AHORA
    );
    assert.deepEqual((await query('SELECT motivo, dataset_id, recurso_id FROM datito_fallidas WHERE id = ?', [id])).map((f) => ({ ...f })),
      [{ motivo: 'cuenta', dataset_id: uno, recurso_id: 'rec-pasajeros-2026' }]);
    for (const recursoId of ['', 'x'.repeat(65), 5, {}]) {
      await assert.rejects(datos.guardarFallida({ pregunta: 'Otra', motivo: 'cuenta', datasetId: uno, recursoId }, AHORA), TypeError,
        JSON.stringify(recursoId));
    }
    assert.equal((await query('SELECT COUNT(*) AS n FROM datito_fallidas'))[0].n, 1);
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
});

describe('el resumen de Configuración → Datito', () => {
  it('el mes de hoy y el anterior, con cada columna sumada', async () => {
    await datos.sumarUso('2026-11-01', { preguntas: 3, redactadas: 2, tokens_entrada: 1000, tokens_cache_lectura: 50 });
    await datos.sumarUso('2026-11-30', { preguntas: 4, errores: 1, archivos_no_leidos: 2, tokens_salida: 70, cuentas: 3 });
    await datos.sumarUso('2026-10-01', { preguntas: 10, llamadas: 20, votos_si: 3 });
    await datos.sumarUso('2026-10-31', { preguntas: 1, tokens_cache_escritura: 9, cuentas_sin_ficha: 4 });
    // Fuera de los dos meses
    await datos.sumarUso('2026-09-30', { preguntas: 100 });
    await datos.sumarUso('2026-12-01', { preguntas: 100 });

    const { mes, mesAnterior } = await datos.resumen('2026-11-30');
    assert.deepEqual(mes, {
      ...USO_EN_CERO, preguntas: 7, redactadas: 2, errores: 1, archivos_no_leidos: 2, cuentas: 3, tokens_entrada: 1000, tokens_salida: 70,
      tokens_cache_lectura: 50
    });
    assert.deepEqual(mesAnterior, {
      ...USO_EN_CERO, preguntas: 11, llamadas: 20, votos_si: 3, cuentas_sin_ficha: 4, tokens_cache_escritura: 9
    });
  });

  it('en enero, el anterior es diciembre del año pasado; sin uso, todo en cero', async () => {
    await datos.sumarUso('2026-12-31', { preguntas: 5 });
    await datos.sumarUso('2027-01-01', { preguntas: 2 });
    const enero = await datos.resumen('2027-01-10');
    assert.deepEqual(enero.mes, { ...USO_EN_CERO, preguntas: 2 });
    assert.deepEqual(enero.mesAnterior, { ...USO_EN_CERO, preguntas: 5 });

    const vacio = await datos.resumen('2026-06-15');
    assert.deepEqual(vacio, { mes: USO_EN_CERO, mesAnterior: USO_EN_CERO, masConsultados: [], fallidas: [], fallidasTotal: 0 });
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

  it('lo que falló: los últimos 90 días, más nuevas primero, con el título del dataset o null y el archivo de una cuenta', async () => {
    const uno = await crearDataset({ titulo: 'Licencias comerciales inventadas' });
    const fallida = (creada, pregunta, motivo, datasetId = null, recursoId = null) => query(
      'INSERT INTO datito_fallidas (creada_at, pregunta, motivo, dataset_id, recurso_id) VALUES (?, ?, ?, ?, ?)',
      [creada, pregunta, motivo, datasetId, recursoId]
    ).then((r) => r.insertId);
    const vieja = await fallida('2026-09-01 00:00:00', '¿Cuántos kioscos hay?', 'no_esta');
    const media = await fallida('2026-11-15 09:30:00', '¿Cuánto suman las licencias?', 'cuenta', uno, 'rec-licencias-2026');
    const nueva = await fallida('2026-11-30 11:59:00', '¿Dónde está el punto limpio?', 'no_sirvio');
    // Fuera de los 90 días
    await fallida('2026-08-31 23:59:59', '¿Qué pasó en agosto?', 'no_esta');

    const { fallidas, fallidasTotal } = await datos.resumen('2026-11-30');
    assert.deepEqual(fallidas, [
      { id: nueva, creada: '2026-11-30 11:59:00', pregunta: '¿Dónde está el punto limpio?', motivo: 'no_sirvio', dataset_id: null,
        recurso_id: null, titulo: null },
      { id: media, creada: '2026-11-15 09:30:00', pregunta: '¿Cuánto suman las licencias?', motivo: 'cuenta', dataset_id: uno,
        recurso_id: 'rec-licencias-2026', titulo: 'Licencias comerciales inventadas' },
      { id: vieja, creada: '2026-09-01 00:00:00', pregunta: '¿Cuántos kioscos hay?', motivo: 'no_esta', dataset_id: null,
        recurso_id: null, titulo: null }
    ]);
    assert.equal(fallidasTotal, 3);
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
  // Como la devuelve leerArchivo: un libro de dos hojas, cortado solo por las columnas
  const TABLA = Object.freeze({
    columnas: ['hoja', 'Nombre', 'Cargo', 'Observación'],
    filas: [['Planta', 'Ana Inventada', 'Directora General', 'Subr.'], ['Contratos', 'Beto Ficticio', '', '😀 ñandú']],
    cortado: true,
    cortado_filas: false,
    cortado_columnas: true,
    fuentes: [{ nombre: 'Planta', columnas: ['Nombre', 'Cargo', 'Observación'] }, { nombre: 'Contratos', columnas: ['Nombre', 'Observación'] }]
  });
  // Una tabla de una sola fuente, sin cortes
  const tablaDe = (columnas, filas) => ({
    columnas, filas, cortado: false, cortado_filas: false, cortado_columnas: false, fuentes: [{ nombre: null, columnas }]
  });

  it('ida y vuelta: columnas en JSON; la versión, las filas, los dos cortes y las fuentes en JSON con gzip; el tamaño y la hora', async () => {
    assert.equal(datos.VERSION_DE_LA_CACHE, 2);
    assert.equal(await datos.guardarArchivo('rec-1', URL, TABLA, AHORA), true);
    assert.deepEqual(await datos.leerArchivoGuardado('rec-1', AHORA), TABLA);

    const [fila] = await query(
      "SELECT url, columnas, filas, bytes, DATE_FORMAT(leido_at, '%Y-%m-%d %H:%i:%s') AS leido_at FROM datito_archivos WHERE recurso_id = ?",
      ['rec-1']
    );
    assert.equal(fila.url, URL);
    assert.deepEqual(JSON.parse(fila.columnas), TABLA.columnas);
    assert.ok(Buffer.isBuffer(fila.filas));
    assert.deepEqual([...fila.filas.subarray(0, 2)], [0x1f, 0x8b], 'gzip');
    // Las columnas de cada fuente, por su posición en `columnas`: el JSON no repite los nombres en cada fuente
    assert.deepEqual(JSON.parse(gunzipSync(fila.filas).toString('utf8')), {
      version: 2, filas: TABLA.filas, cortado_filas: false, cortado_columnas: true,
      fuentes: [{ nombre: 'Planta', columnas: [1, 2, 3] }, { nombre: 'Contratos', columnas: [1, 3] }]
    });
    assert.equal(fila.bytes, fila.filas.length);
    assert.equal(fila.leido_at, AHORA);
  });

  it('vale menos de 24 h; lo que no está, null', async () => {
    await datos.guardarArchivo('rec-1', URL, TABLA, AHORA);
    assert.deepEqual(await datos.leerArchivoGuardado('rec-1', '2026-12-01 11:59:59'), TABLA);
    assert.equal(await datos.leerArchivoGuardado('rec-1', '2026-12-01 12:00:00'), null);
    assert.equal(await datos.leerArchivoGuardado('rec-2', AHORA), null);
    // Una lectura anotada después de `ahora` (un reloj que volvió atrás) no se usa
    assert.equal(await datos.leerArchivoGuardado('rec-1', '2026-11-30 11:59:59'), null);
  });

  it('guardar de nuevo reemplaza la lectura anterior', async () => {
    await datos.guardarArchivo('rec-1', URL, TABLA, AHORA);
    const otra = tablaDe(['Barrio'], [['Centro inventado']]);
    await datos.guardarArchivo('rec-1', `${URL}?v=2`, otra, '2026-12-01 11:00:00');
    assert.deepEqual(await datos.leerArchivoGuardado('rec-1', '2026-12-02 10:59:59'), otra);
    assert.equal((await query('SELECT COUNT(*) AS n FROM datito_archivos'))[0].n, 1);
  });

  it('sin los cortes, se guardan como false; `cortado` se arma con los dos al leer', async () => {
    const fuentes = [{ nombre: null, columnas: ['A'] }];
    await datos.guardarArchivo('rec-1', URL, { columnas: ['A'], filas: [['1']], fuentes }, AHORA);
    assert.deepEqual(await datos.leerArchivoGuardado('rec-1', AHORA), tablaDe(['A'], [['1']]));
    await datos.guardarArchivo('rec-2', URL, { columnas: ['A'], filas: [['1']], cortado_filas: true, fuentes }, AHORA);
    assert.deepEqual(await datos.leerArchivoGuardado('rec-2', AHORA), {
      ...tablaDe(['A'], [['1']]), cortado: true, cortado_filas: true
    });
  });

  it('una tabla sin fuentes, o con una fuente que no es de esa tabla, es un error de quien llama: TypeError, sin escribir', async () => {
    await assert.rejects(datos.guardarArchivo('rec-1', URL, { columnas: ['A'], filas: [['1']], cortado: false }, AHORA), TypeError);
    const conFuentes = (fuentes) => datos.guardarArchivo('rec-1', URL, { ...tablaDe(['A'], [['1']]), fuentes }, AHORA);
    for (const fuentes of ['A', [null], [{ nombre: 1, columnas: ['A'] }], [{ nombre: null }], [{ nombre: null, columnas: ['B'] }]]) {
      await assert.rejects(conFuentes(fuentes), TypeError, JSON.stringify(fuentes));
    }
    assert.deepEqual(await query('SELECT * FROM datito_archivos'), []);
  });

  it('una fila guardada con otra versión, o sin versión (la de la entrega 1), se lee como si no estuviera', async () => {
    const guardar = (recursoId, contenido) => query(
      "INSERT INTO datito_archivos (recurso_id, url, columnas, filas, bytes, leido_at) VALUES (?, ?, '[\"A\"]', ?, 1, ?)",
      [recursoId, URL, gzipSync(Buffer.from(JSON.stringify(contenido))), AHORA]
    );
    await guardar('rec-entrega-1', { filas: [['1']], cortado: false });
    await guardar('rec-version-1', { version: 1, filas: [['1']], cortado_filas: false, cortado_columnas: false, fuentes: [] });
    await guardar('rec-version-3', { version: 3, filas: [['1']], cortado_filas: false, cortado_columnas: false, fuentes: [] });
    await guardar('rec-version-texto', { version: '2', filas: [['1']], cortado_filas: false, cortado_columnas: false, fuentes: [] });
    await guardar('rec-sin-fuentes', { version: 2, filas: [['1']], cortado_filas: false, cortado_columnas: false });
    // Las columnas de una fuente van por su posición en `columnas` (['A']): una que no está, o que no es una posición, no sirve
    const conFuentes = (fuentes) => ({ version: 2, filas: [['1']], cortado_filas: false, cortado_columnas: false, fuentes });
    await guardar('rec-fuera', conFuentes([{ nombre: null, columnas: [1] }]));
    await guardar('rec-por-nombre', conFuentes([{ nombre: null, columnas: ['A'] }]));
    await guardar('rec-fuente-rota', conFuentes([{ nombre: 7, columnas: [0] }]));
    const malas = ['rec-entrega-1', 'rec-version-1', 'rec-version-3', 'rec-version-texto', 'rec-sin-fuentes', 'rec-fuera', 'rec-por-nombre',
      'rec-fuente-rota'];
    for (const recursoId of malas) assert.equal(await datos.leerArchivoGuardado(recursoId, AHORA), null, recursoId);
    await guardar('rec-bien', conFuentes([{ nombre: null, columnas: [0] }]));
    assert.deepEqual(await datos.leerArchivoGuardado('rec-bien', AHORA), tablaDe(['A'], [['1']]));
  });

  it('una fila guardada rota se lee como si no estuviera', async () => {
    await query(
      "INSERT INTO datito_archivos (recurso_id, url, columnas, filas, bytes, leido_at) VALUES ('rec-roto', ?, '[\"A\"]', 'no es gzip', 10, ?)",
      [URL, AHORA]
    );
    assert.equal(await datos.leerArchivoGuardado('rec-roto', AHORA), null);
  });

  it('lo que no entra en la tabla no se guarda', async () => {
    assert.equal(await datos.guardarArchivo('x'.repeat(65), URL, TABLA, AHORA), false);
    assert.equal(await datos.guardarArchivo('rec-1', `${URL}${'x'.repeat(1000)}`, TABLA, AHORA), false);
    assert.deepEqual(await query('SELECT * FROM datito_archivos'), []);
  });

  it('columnas de más de 64 KB en JSON no se guardan', async () => {
    const columnas = Array.from({ length: 400 }, (_, i) => `columna ${i} ${'x'.repeat(190)}`);
    assert.ok(Buffer.byteLength(JSON.stringify(columnas)) > 65535);
    assert.equal(await datos.guardarArchivo('rec-1', URL, tablaDe(columnas, []), AHORA), false);
    assert.deepEqual(await query('SELECT * FROM datito_archivos'), []);
  });

  // Celdas de 200 caracteres al azar (base64): casi no se comprimen
  const filasAlAzar = (cantidad) => {
    const texto = crypto.randomBytes(cantidad * 150).toString('base64');
    return Array.from({ length: cantidad }, (_, i) => [texto.slice(i * 200, (i + 1) * 200)]);
  };
  // Lo que se guarda comprimido, como lo arma guardarArchivo
  const guardado = (filas) => JSON.stringify({
    version: 2, filas, cortado_filas: false, cortado_columnas: false, fuentes: [{ nombre: null, columnas: [0] }]
  });
  const comprimidas = (filas) => gzipSync(Buffer.from(guardado(filas))).length;

  it('el tope de lo comprimido es 4 MB: por encima no manda nada a la base', async () => {
    assert.equal(datos.TOPE_DE_LA_CACHE, 4 * 1024 * 1024);
    const filas = filasAlAzar(35000);
    assert.ok(comprimidas(filas) > datos.TOPE_DE_LA_CACHE, `comprimidas: ${comprimidas(filas)}`);
    assert.equal(await datos.guardarArchivo('rec-1', URL, tablaDe(['Dato'], filas), AHORA), false);
    assert.deepEqual(await query('SELECT * FROM datito_archivos'), []);
  });

  it('justo debajo del tope se guarda y se lee: el pedido, con el doble en hexadecimal, entra en la base', async () => {
    const filas = filasAlAzar(25000);
    const tamano = comprimidas(filas);
    assert.ok(tamano > 3.5 * 1024 * 1024 && tamano <= datos.TOPE_DE_LA_CACHE, `comprimidas: ${tamano}`);
    const tabla = tablaDe(['Dato'], filas);
    assert.equal(await datos.guardarArchivo('rec-1', URL, tabla, AHORA), true);
    assert.deepEqual(await datos.leerArchivoGuardado('rec-1', AHORA), tabla);
  });

  // Celdas iguales: lo comprimido es chico, lo que pesa es el JSON (Ruling 60). Cada fila ocupa 205 bytes con su coma
  const filasDeJson = (bytes) => Array.from({ length: Math.floor(bytes / 205) }, () => ['x'.repeat(200)]);
  const json = (filas) => Buffer.byteLength(guardado(filas));

  it('una tabla de más de 16 MB en JSON no se guarda ni se usa: TablaMuyGrande, sin escribir (Ruling 60)', async () => {
    assert.equal(datos.TOPE_DE_LA_TABLA, 16 * 1024 * 1024);
    const filas = filasDeJson(datos.TOPE_DE_LA_TABLA + 1024);
    assert.ok(json(filas) > datos.TOPE_DE_LA_TABLA && comprimidas(filas) < datos.TOPE_DE_LA_CACHE);
    await assert.rejects(datos.guardarArchivo('rec-1', URL, tablaDe(['Dato'], filas), AHORA), datos.TablaMuyGrande);
    // Aunque el recurso o la URL no entren en la tabla: el tope se mide primero
    await assert.rejects(datos.guardarArchivo('x'.repeat(65), URL, tablaDe(['Dato'], filas), AHORA), datos.TablaMuyGrande);
    assert.deepEqual(await query('SELECT * FROM datito_archivos'), []);
    // Justo en el tope, sí
    const justas = filasDeJson(datos.TOPE_DE_LA_TABLA - 4096);
    assert.ok(json(justas) <= datos.TOPE_DE_LA_TABLA);
    assert.equal(await datos.guardarArchivo('rec-1', URL, tablaDe(['Dato'], justas), AHORA), true);
  });

  it('las fuentes no repiten los nombres de las columnas: un libro de 7.000 hojas con los mismos 29 encabezados largos se guarda', async () => {
    // Un XLSX así ocupa menos de 3 MB (los encabezados son textos compartidos); con los nombres en cada fuente, el JSON pasaría
    // los 16 MB y el archivo no se podría usar
    const columnas = ['hoja', ...Array.from({ length: 29 }, (_, i) => `${i} ${'x'.repeat(190)}`)];
    const fuentes = Array.from({ length: 7000 }, (_, i) => ({ nombre: `Hoja ${i + 1}`, columnas: columnas.slice(1) }));
    assert.ok(Buffer.byteLength(JSON.stringify(fuentes)) > datos.TOPE_DE_LA_TABLA);
    const tabla = { columnas, filas: [], cortado: false, cortado_filas: false, cortado_columnas: false, fuentes };
    assert.equal(await datos.guardarArchivo('rec-1', URL, tabla, AHORA), true);
    assert.deepEqual(await datos.leerArchivoGuardado('rec-1', AHORA), tabla);
  });

  it('una fila guardada que pasa los 16 MB al descomprimirla se lee como si no estuviera (Ruling 60)', async () => {
    const filas = filasDeJson(datos.TOPE_DE_LA_TABLA + 1024);
    await query(
      "INSERT INTO datito_archivos (recurso_id, url, columnas, filas, bytes, leido_at) VALUES ('rec-grande', ?, '[\"Dato\"]', ?, 1, ?)",
      [URL, gzipSync(Buffer.from(guardado(filas))), AHORA]
    );
    assert.equal(await datos.leerArchivoGuardado('rec-grande', AHORA), null);
  });

  it('el sello de un archivo guardado: la hora de su lectura, si vale; si no, null (Ruling 60)', async () => {
    assert.equal(await datos.selloDelArchivo('rec-1', AHORA), null);
    await datos.guardarArchivo('rec-1', URL, TABLA, AHORA);
    assert.equal(await datos.selloDelArchivo('rec-1', AHORA), AHORA);
    assert.equal(await datos.selloDelArchivo('rec-1', '2026-12-01 11:59:59'), AHORA);
    assert.equal(await datos.selloDelArchivo('rec-1', '2026-12-01 12:00:00'), null, 'vencido');
    assert.equal(await datos.selloDelArchivo('rec-1', '2026-11-30 11:59:59'), null, 'con una hora posterior');
    await datos.guardarArchivo('rec-1', URL, TABLA, '2026-11-30 13:00:00');
    assert.equal(await datos.selloDelArchivo('rec-1', '2026-11-30 13:00:00'), '2026-11-30 13:00:00', 'otra lectura, otro sello');
    assert.equal(await datos.selloDelArchivo('x'.repeat(65), AHORA), null);
  });
});

describe('el catálogo guardado', () => {
  const PAQUETES = [
    { name: 'presupuesto-inventado', title: 'Presupuesto inventado', tags: [{ name: 'gastos' }],
      resources: [{ id: 'rec-9', format: 'CSV', url: 'https://datos.test/p.csv' }] },
    { name: 'arbolado-inventado', title: 'Arbolado inventado', tags: [], resources: [] }
  ];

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

// =====================================================
// Las fichas (spec 2026-12-01-datito-fichas-y-cuentas, 2.3, 2.4 y 6): datito_fichas
// =====================================================

// Una forma y una ficha inventadas, con la forma de las de services/datitoFichas.js (esta capa no las valida: guarda lo que llega)
const FORMA = Object.freeze({ hojas: [{ nombre: null, columnas: ['anio', 'barrio', 'pasajeros'] }] });
const FICHA = Object.freeze({ version: 1, entran: [0], tablas: [{ hojas: [0], aclaracion: 'Las cifras son inventadas.' }] });
const OTRA_FORMA = Object.freeze({ hojas: [{ nombre: 'Datos', columnas: ['anio', 'barrio', 'pasajeros', 'linea'] }] });
const OTRA_FICHA = Object.freeze({ version: 1, entran: [0], tablas: [{ hojas: [0], aclaracion: 'Otra aclaración inventada.' }] });
const COPIADA = 'Copiada de Pasajeros inventados 2025: revisala y marcala';
// Lo que no entra (Ruling 6): una forma de 31 hojas, una de más de 60.000 bytes en JSON y una ficha de más de lo que entra en
// un MEDIUMTEXT (16 MB)
const FORMA_DE_31_HOJAS = Object.freeze({ hojas: Array.from({ length: 31 }, (_, i) => ({ nombre: `Hoja ${i + 1}`, columnas: ['a'] })) });
const FORMA_LARGA = Object.freeze({ hojas: [{ nombre: null, columnas: ['x'.repeat(60001)] }] });
const FICHA_ENORME = Object.freeze({ version: 1, entran: [0], tablas: [], relleno: 'x'.repeat(16 * 1024 * 1024) });

describe('las fichas', () => {
  let dataset;
  beforeEach(async () => {
    dataset = await crearDataset({ titulo: 'Pasajeros inventados' });
  });

  const RECURSO = 'rec-pasajeros-2026';
  const crear = (cambios = {}, ahora = AHORA) => datos.crearFicha(
    { recursoId: RECURSO, datasetId: dataset, ficha: FICHA, forma: FORMA, ...cambios }, ahora
  );
  // Lo que devuelve leerFicha de un borrador recién creado
  const borrador = (cambios = {}) => ({
    recurso_id: RECURSO, dataset_id: dataset, estado: 'sin_revisar', motivo: null, ficha: FICHA, forma: FORMA, propuesta_ia: false,
    copiada_de: null, revisada_por: null, revisada_por_nombre: null, revisada_at: null, cambiada_por: null, cambiada_at: null,
    ...cambios
  });
  const cambiadaPor = async (recursoId = RECURSO) => (await query('SELECT cambiada_por FROM datito_fichas WHERE recurso_id = ?',
    [recursoId]))[0].cambiada_por;
  const cantidad = async () => Number((await query('SELECT COUNT(*) AS n FROM datito_fichas'))[0].n);

  it('crearFicha: un borrador sin revisar, con su hora; leerFicha lo devuelve entero, con los JSON leídos', async () => {
    assert.equal(await crear(), true);
    assert.deepEqual(await datos.leerFicha(RECURSO), borrador());
    const [fila] = await query(
      "SELECT DATE_FORMAT(creada_at, '%Y-%m-%d %H:%i:%s') AS creada_at, cambiada_por, ficha, forma FROM datito_fichas"
    );
    assert.deepEqual({ ...fila }, {
      creada_at: AHORA, cambiada_por: null, ficha: JSON.stringify(FICHA), forma: JSON.stringify(FORMA)
    });
  });

  it('crearFicha dos veces: la segunda resuelve false y no pisa la primera', async () => {
    assert.equal(await crear(), true);
    assert.equal(await crear({ ficha: OTRA_FICHA, forma: OTRA_FORMA, estado: 'para_revisar', motivo: COPIADA, copiadaDe: 'rec-2025' },
      '2026-11-30 13:00:00'), false);
    assert.deepEqual(await datos.leerFicha(RECURSO), borrador());
    assert.equal(await cantidad(), 1);
  });

  it('crearFicha de un dataset que ya no está: false, sin escribir (INSERT IGNORE también saltea la clave foránea)', async () => {
    const [{ maximo }] = await query('SELECT MAX(id) AS maximo FROM datasets');
    assert.equal(await crear({ datasetId: Number(maximo) + 1000 }), false);
    assert.equal(await cantidad(), 0);
  });

  it('crearFicha copiada de un hermano: «Para revisar», con su motivo y de dónde se copió', async () => {
    assert.equal(await crear({ estado: 'para_revisar', motivo: COPIADA, copiadaDe: 'rec-pasajeros-2025' }), true);
    assert.deepEqual(await datos.leerFicha(RECURSO), borrador({
      estado: 'para_revisar', motivo: COPIADA, copiada_de: 'rec-pasajeros-2025'
    }));
  });

  it('crearFicha: lo que la API no deja pasar es TypeError, sin escribir (tampoco una ficha que nace revisada)', async () => {
    const malos = [
      { recursoId: '' }, { recursoId: 'x'.repeat(65) }, { recursoId: 5 },
      { datasetId: 0 }, { datasetId: String(dataset) }, { datasetId: null },
      { ficha: null }, { ficha: [] }, { ficha: 'ficha' },
      { forma: null }, { forma: {} }, { forma: { hojas: 'x' } },
      // Revisada solo con quién y cuándo: la marca guardarFicha
      { estado: 'revisada' }, { estado: 'otro' }, { estado: null },
      // «Para revisar» siempre con su motivo; «Sin revisar», sin
      { estado: 'para_revisar' }, { estado: 'para_revisar', motivo: '' }, { estado: 'sin_revisar', motivo: COPIADA },
      { estado: 'para_revisar', motivo: 'x'.repeat(301) }, { estado: 'para_revisar', motivo: 5 },
      { copiadaDe: '' }, { copiadaDe: 'x'.repeat(65) }, { copiadaDe: 7 }
    ];
    for (const cambios of malos) await assert.rejects(crear(cambios), TypeError, JSON.stringify(cambios));
    await assert.rejects(crear({}, '30/11/2026'), TypeError);
    assert.equal(await cantidad(), 0);
  });

  it('crearFicha: una forma que no entra (Ruling 6) o una ficha de más de 16 MB no se guardan: false, sin escribir', async () => {
    assert.equal(await crear({ forma: FORMA_DE_31_HOJAS }), false);
    assert.equal(await crear({ forma: FORMA_LARGA }), false);
    // Una hoja mal armada tampoco es una forma que entre
    assert.equal(await crear({ forma: { hojas: [null] } }), false);
    assert.equal(await crear({ ficha: FICHA_ENORME }), false);
    assert.equal(await cantidad(), 0);
  });

  it('guardarFicha marcando revisada: quién y cuándo, sin el motivo; la ficha y la forma nuevas', async () => {
    const una = await crearUsuario('Una Inventada');
    await crear({ estado: 'para_revisar', motivo: COPIADA, copiadaDe: 'rec-pasajeros-2025' });
    assert.equal(await datos.guardarFicha(
      { recursoId: RECURSO, ficha: OTRA_FICHA, forma: OTRA_FORMA, revisada: true, usuarioId: una }, '2026-11-30 13:00:00'
    ), true);
    assert.deepEqual(await datos.leerFicha(RECURSO), borrador({
      estado: 'revisada', ficha: OTRA_FICHA, forma: OTRA_FORMA, copiada_de: 'rec-pasajeros-2025', revisada_por: una,
      revisada_por_nombre: 'Una Inventada', revisada_at: '2026-11-30 13:00:00', cambiada_por: una, cambiada_at: '2026-11-30 13:00:00'
    }));
    assert.equal(await cambiadaPor(), una);
  });

  it('guardarFicha sin marcar: queda sin revisar, también si estaba revisada; quién y cuándo la revisó no cambian', async () => {
    const una = await crearUsuario('Una Inventada');
    const otra = await crearUsuario('Otra Ficticia');
    await crear();
    await datos.guardarFicha({ recursoId: RECURSO, ficha: FICHA, forma: FORMA, revisada: true, usuarioId: una }, '2026-11-30 13:00:00');
    assert.equal(await datos.guardarFicha(
      { recursoId: RECURSO, ficha: OTRA_FICHA, forma: OTRA_FORMA, revisada: false, usuarioId: otra }, '2026-11-30 14:00:00'
    ), true);
    assert.deepEqual(await datos.leerFicha(RECURSO), borrador({
      ficha: OTRA_FICHA, forma: OTRA_FORMA, revisada_por: una, revisada_por_nombre: 'Una Inventada', revisada_at: '2026-11-30 13:00:00',
      cambiada_por: otra, cambiada_at: '2026-11-30 14:00:00'
    }));
    assert.equal(await cambiadaPor(), otra);

    // Solo el true literal la marca revisada; y guardar sin marcar también borra el motivo de una para revisar
    await datos.marcarParaRevisar(RECURSO, 'Cambió: columna nueva linea', '2026-11-30 15:00:00', OTRA_FORMA);
    for (const revisada of ['true', 1, undefined, null]) {
      await datos.guardarFicha({ recursoId: RECURSO, ficha: FICHA, forma: FORMA, revisada, usuarioId: otra }, '2026-11-30 16:00:00');
      const leida = await datos.leerFicha(RECURSO);
      assert.deepEqual([leida.estado, leida.motivo, leida.revisada_at], ['sin_revisar', null, '2026-11-30 13:00:00'], String(revisada));
    }
  });

  it('guardarFicha de un archivo sin ficha resuelve false y no la crea', async () => {
    const una = await crearUsuario();
    assert.equal(await datos.guardarFicha({ recursoId: RECURSO, ficha: FICHA, forma: FORMA, revisada: true, usuarioId: una }, AHORA),
      false);
    assert.equal(await cantidad(), 0);
  });

  it('guardarFicha: una forma que no entra, una ficha de más de 16 MB o un argumento mal: TypeError, sin escribir', async () => {
    const una = await crearUsuario();
    await crear();
    const guardar = (cambios, ahora = AHORA) => datos.guardarFicha(
      { recursoId: RECURSO, ficha: OTRA_FICHA, forma: OTRA_FORMA, revisada: true, usuarioId: una, ...cambios }, ahora
    );
    const malos = [
      { forma: FORMA_DE_31_HOJAS }, { forma: FORMA_LARGA }, { forma: null }, { forma: { hojas: [null] } }, { ficha: FICHA_ENORME },
      { ficha: null }, { ficha: [] }, { usuarioId: null }, { usuarioId: 0 }, { usuarioId: String(una) },
      { recursoId: '' }, { recursoId: 'x'.repeat(65) }
    ];
    for (const cambios of malos) await assert.rejects(guardar(cambios), TypeError, JSON.stringify(cambios).slice(0, 80));
    await assert.rejects(guardar({}, '2026-11-30'), TypeError);
    assert.deepEqual(await datos.leerFicha(RECURSO), borrador());
  });

  it('marcarParaRevisar: una sin revisar o revisada pasa a «Para revisar» con su motivo; una que ya estaba no cambia', async () => {
    const una = await crearUsuario('Una Inventada');
    await crear();
    assert.equal(await datos.marcarParaRevisar(RECURSO, 'Cambió: columna nueva linea', '2026-11-30 13:00:00', FORMA), true);
    assert.deepEqual(await datos.leerFicha(RECURSO), borrador({
      estado: 'para_revisar', motivo: 'Cambió: columna nueva linea', cambiada_at: '2026-11-30 13:00:00'
    }));
    // La que ya estaba para revisar conserva su primer motivo
    assert.equal(await datos.marcarParaRevisar(RECURSO, 'Muchas filas de pasajeros no se leen como número', '2026-11-30 14:00:00',
      FORMA), false);
    assert.deepEqual(await datos.leerFicha(RECURSO), borrador({
      estado: 'para_revisar', motivo: 'Cambió: columna nueva linea', cambiada_at: '2026-11-30 13:00:00'
    }));

    // Una revisada deja de sumar; quién y cuándo la revisó quedan, y quién la cambió por última vez también (Ruling 20, M1): así una
    // propuesta de la IA que llega tarde sigue sin pisar lo que guardó una persona
    await datos.guardarFicha({ recursoId: RECURSO, ficha: FICHA, forma: FORMA, revisada: true, usuarioId: una }, '2026-11-30 15:00:00');
    assert.equal(await cambiadaPor(), una);
    const motivo = '😀'.repeat(300);
    assert.equal(await datos.marcarParaRevisar(RECURSO, motivo, '2026-11-30 16:00:00', FORMA), true);
    assert.deepEqual(await datos.leerFicha(RECURSO), borrador({
      estado: 'para_revisar', motivo, revisada_por: una, revisada_por_nombre: 'Una Inventada', revisada_at: '2026-11-30 15:00:00',
      cambiada_por: una, cambiada_at: '2026-11-30 16:00:00'
    }));
    assert.equal(await cambiadaPor(), una);

    assert.equal(await datos.marcarParaRevisar('rec-sin-ficha', 'Cambió: hoja nueva Notas', AHORA, FORMA), false);
    assert.equal(await cantidad(), 1);
  });

  it('marcarParaRevisar: un motivo o una forma que no sirven (ni una forma ni null), TypeError sin escribir', async () => {
    await crear();
    for (const motivo of ['', 'x'.repeat(301), null, undefined, 5]) {
      await assert.rejects(datos.marcarParaRevisar(RECURSO, motivo, AHORA, FORMA), TypeError, String(motivo));
    }
    await assert.rejects(datos.marcarParaRevisar(RECURSO, 'Cambió: hoja nueva Notas', '30/11/2026', FORMA), TypeError);
    await assert.rejects(datos.marcarParaRevisar('', 'Cambió: hoja nueva Notas', AHORA, FORMA), TypeError);
    for (const forma of [undefined, 'forma', {}, [], { hojas: 'x' }]) {
      await assert.rejects(datos.marcarParaRevisar(RECURSO, 'Cambió: hoja nueva Notas', AHORA, forma), TypeError, JSON.stringify(forma));
    }
    assert.deepEqual(await datos.leerFicha(RECURSO), borrador());
  });

  it('marcarParaRevisar con la forma que se leyó: si la guardada ya es otra (la guardó una persona), no la toca (Ruling 31, 6)', async () => {
    const una = await crearUsuario('Una Inventada');
    await crear();
    // Mientras una pregunta comparaba con FORMA, alguien la marcó revisada con la forma nueva
    await datos.guardarFicha(
      { recursoId: RECURSO, ficha: OTRA_FICHA, forma: OTRA_FORMA, revisada: true, usuarioId: una }, '2026-11-30 13:00:00'
    );
    const revisada = await datos.leerFicha(RECURSO);
    assert.equal(await datos.marcarParaRevisar(RECURSO, 'Cambió: ya no está linea', '2026-11-30 13:00:05', FORMA), false);
    assert.deepEqual(await datos.leerFicha(RECURSO), revisada);
    // La misma forma, con otras mayúsculas o tildes en una columna, es otra forma (se compara byte por byte)
    const conMayusculas = { hojas: [{ nombre: 'Datos', columnas: ['anio', 'barrio', 'pasajeros', 'Línea'] }] };
    await datos.guardarFicha(
      { recursoId: RECURSO, ficha: OTRA_FICHA, forma: conMayusculas, revisada: true, usuarioId: una }, '2026-11-30 14:00:00'
    );
    assert.equal(await datos.marcarParaRevisar(RECURSO, 'Cambió: columna nueva linea', '2026-11-30 14:00:05', OTRA_FORMA), false);
    assert.equal((await datos.leerFicha(RECURSO)).estado, 'revisada');
    // Con la forma guardada, sí; y con null (la guardada no se pudo leer) no se compara
    assert.equal(await datos.marcarParaRevisar(RECURSO, 'Cambió: columna nueva Línea', '2026-11-30 15:00:00', conMayusculas), true);
    await crear({ recursoId: 'rec-otro' });
    assert.equal(await datos.marcarParaRevisar('rec-otro', 'Cambió: hoja nueva Notas', '2026-11-30 15:00:00', null), true);
  });

  it('guardarPropuesta: la ficha con lo que propuso la IA, sin tocar el estado ni quién la cambió', async () => {
    await crear({ estado: 'para_revisar', motivo: COPIADA });
    assert.equal(await datos.guardarPropuesta(RECURSO, OTRA_FICHA), true);
    assert.deepEqual(await datos.leerFicha(RECURSO), borrador({
      estado: 'para_revisar', motivo: COPIADA, ficha: OTRA_FICHA, propuesta_ia: true
    }));
    assert.equal(await datos.guardarPropuesta('rec-sin-ficha', OTRA_FICHA), false);
    for (const [recursoId, ficha] of [[RECURSO, null], [RECURSO, []], [RECURSO, FICHA_ENORME], ['', OTRA_FICHA], [5, OTRA_FICHA]]) {
      await assert.rejects(datos.guardarPropuesta(recursoId, ficha), TypeError);
    }
    assert.equal((await datos.leerFicha(RECURSO)).ficha.tablas[0].aclaracion, 'Otra aclaración inventada.');
    assert.equal(await cantidad(), 1);
  });

  it('guardarPropuesta: una sola vez, y nunca sobre una revisada (la marcaron mientras se esperaba al modelo)', async () => {
    const una = await crearUsuario();
    await crear();
    assert.equal(await datos.guardarPropuesta(RECURSO, OTRA_FICHA), true);
    // Una segunda propuesta (dos pestañas que abrieron la ficha a la vez) no pisa la primera
    assert.equal(await datos.guardarPropuesta(RECURSO, FICHA), false);
    assert.deepEqual((await datos.leerFicha(RECURSO)).ficha, OTRA_FICHA);

    await crear({ recursoId: 'rec-revisada' });
    await datos.guardarFicha({ recursoId: 'rec-revisada', ficha: FICHA, forma: FORMA, revisada: true, usuarioId: una }, AHORA);
    assert.equal(await datos.guardarPropuesta('rec-revisada', OTRA_FICHA), false);
    const revisada = await datos.leerFicha('rec-revisada');
    assert.deepEqual([revisada.estado, revisada.propuesta_ia, revisada.ficha], ['revisada', false, FICHA]);
  });

  it('guardarPropuesta: nunca después de un «Guardar» de una persona, tampoco si después pasó a «Para revisar» (Ruling 20, M1)', async () => {
    const una = await crearUsuario();
    await crear();
    await datos.guardarFicha({ recursoId: RECURSO, ficha: FICHA, forma: FORMA, revisada: false, usuarioId: una }, AHORA);
    assert.equal(await datos.guardarPropuesta(RECURSO, OTRA_FICHA), false);
    await datos.marcarParaRevisar(RECURSO, 'Cambió: columna nueva linea', '2026-11-30 13:00:00', FORMA);
    assert.equal(await datos.guardarPropuesta(RECURSO, OTRA_FICHA), false);
    const leida = await datos.leerFicha(RECURSO);
    assert.deepEqual([leida.estado, leida.propuesta_ia, leida.ficha, leida.cambiada_por], ['para_revisar', false, FICHA, una]);
  });

  it('guardarPropuesta: nunca sobre una ficha copiada de un hermano (Ruling 20, M2)', async () => {
    await crear({ estado: 'para_revisar', motivo: COPIADA, copiadaDe: 'rec-pasajeros-2025' });
    assert.equal(await datos.guardarPropuesta(RECURSO, OTRA_FICHA), false);
    assert.deepEqual(await datos.leerFicha(RECURSO), borrador({
      estado: 'para_revisar', motivo: COPIADA, copiada_de: 'rec-pasajeros-2025'
    }));
  });

  it('leerFicha: un archivo sin ficha o un id que no sirve, null', async () => {
    await crear();
    for (const recursoId of ['rec-sin-ficha', '', 'x'.repeat(65), null, undefined, 5]) {
      assert.equal(await datos.leerFicha(recursoId), null, String(recursoId));
    }
  });

  it('leerFicha: un JSON roto, o que no es un objeto, es null; lo demás se lee igual', async () => {
    await crear();
    await query("UPDATE datito_fichas SET ficha = '{roto', forma = '[1, 2]'");
    assert.deepEqual(await datos.leerFicha(RECURSO), borrador({ ficha: null, forma: null }));
    await query("UPDATE datito_fichas SET ficha = '5', forma = 'null'");
    assert.deepEqual(await datos.leerFicha(RECURSO), borrador({ ficha: null, forma: null }));
  });

  it('leerFicha: un estado que la base guardó vacío (sin modo estricto) es sin revisar: no suma', async () => {
    await crear();
    const conexion = await db().getConnection();
    try {
      await conexion.query("SET SESSION sql_mode = ''");
      await conexion.query("UPDATE datito_fichas SET estado = 'aprobada'");
    } finally {
      conexion.destroy();
    }
    assert.deepEqual(await query('SELECT estado FROM datito_fichas'), [{ estado: '' }]);
    assert.equal((await datos.leerFicha(RECURSO)).estado, 'sin_revisar');
    assert.equal((await datos.fichasDelDataset(dataset))[0].estado, 'sin_revisar');
    assert.equal((await datos.estadosDeLasFichas()).get(RECURSO).estado, 'sin_revisar');
  });

  it('leerFicha: si se borra la persona que la revisó, queda sin quién (la FK pasa a NULL) y con cuándo', async () => {
    const una = await crearUsuario('Una Inventada');
    await crear();
    await datos.guardarFicha({ recursoId: RECURSO, ficha: FICHA, forma: FORMA, revisada: true, usuarioId: una }, AHORA);
    await query('DELETE FROM usuarios WHERE id = ?', [una]);
    const leida = await datos.leerFicha(RECURSO);
    assert.deepEqual([leida.estado, leida.revisada_por, leida.revisada_por_nombre, leida.revisada_at], ['revisada', null, null, AHORA]);
  });

  it('fichasDelDataset: las de ese dataset, por recurso, con los JSON leídos (uno roto, null)', async () => {
    const otro = await crearDataset({ titulo: 'Paradas inventadas' });
    await crear({ recursoId: 'rec-b' });
    await crear({ recursoId: 'rec-a', ficha: OTRA_FICHA, forma: OTRA_FORMA, estado: 'para_revisar', motivo: COPIADA });
    await crear({ recursoId: 'rec-de-otro', datasetId: otro });
    await query("UPDATE datito_fichas SET forma = '{roto' WHERE recurso_id = 'rec-b'");
    assert.deepEqual(await datos.fichasDelDataset(dataset), [
      { recurso_id: 'rec-a', estado: 'para_revisar', ficha: OTRA_FICHA, forma: OTRA_FORMA },
      { recurso_id: 'rec-b', estado: 'sin_revisar', ficha: FICHA, forma: null }
    ]);
    assert.deepEqual(await datos.fichasDelDataset(otro), [{ recurso_id: 'rec-de-otro', estado: 'sin_revisar', ficha: FICHA, forma: FORMA }]);
    for (const malo of [0, -1, 1.5, '1', null, undefined]) assert.deepEqual(await datos.fichasDelDataset(malo), [], String(malo));
  });

  it('estadosDeLasFichas: de cada archivo con ficha, el estado, el motivo y cuándo se revisó', async () => {
    const una = await crearUsuario();
    assert.deepEqual(await datos.estadosDeLasFichas(), new Map());
    await crear({ recursoId: 'rec-a' });
    await crear({ recursoId: 'rec-b', estado: 'para_revisar', motivo: COPIADA });
    await crear({ recursoId: 'rec-c' });
    await datos.guardarFicha({ recursoId: 'rec-c', ficha: FICHA, forma: FORMA, revisada: true, usuarioId: una }, '2026-11-28 09:30:00');
    assert.deepEqual(await datos.estadosDeLasFichas(), new Map([
      ['rec-a', { estado: 'sin_revisar', motivo: null, revisada_at: null }],
      ['rec-b', { estado: 'para_revisar', motivo: COPIADA, revisada_at: null }],
      ['rec-c', { estado: 'revisada', motivo: null, revisada_at: '2026-11-28 09:30:00' }]
    ]));
  });
});

describe('las pedidas por archivo (spec 2026-12-01, 4.1)', () => {
  const fallida = (creada, motivo, recursoId) => query(
    "INSERT INTO datito_fallidas (creada_at, pregunta, motivo, recurso_id) VALUES (?, '¿Cuántos pasajeros hubo?', ?, ?)",
    [creada, motivo, recursoId]
  ).then((r) => r.insertId);

  it('las cuentas que fallaron de cada archivo en los 90 días de «Lo que falló», medidos en la base', async () => {
    await fallida('2026-11-30 11:00:00', 'cuenta', 'rec-a');
    // El día de hace 90 días entra entero; el de hace 91 y lo de mañana, no
    await fallida('2026-09-01 00:00:00', 'cuenta', 'rec-a');
    await fallida('2026-08-31 23:59:59', 'cuenta', 'rec-a');
    await fallida('2026-12-01 00:00:00', 'cuenta', 'rec-a');
    await fallida('2026-11-15 10:00:00', 'cuenta', 'rec-b');
    await fallida('2026-11-16 10:00:00', 'cuenta', 'rec-b');
    // Otro motivo o una cuenta sin archivo (de antes de las fichas) no cuentan
    await fallida('2026-11-15 10:00:00', 'no_sirvio', 'rec-b');
    await fallida('2026-11-15 10:00:00', 'cuenta', null);
    const pedidas = await datos.pedidasPorArchivo(AHORA);
    assert.ok(pedidas instanceof Map);
    assert.deepEqual(pedidas, new Map([['rec-a', 2], ['rec-b', 2]]));
  });

  it('una que se borra de «Lo que falló» deja de contar; sin ninguna, nada; un ahora mal, TypeError', async () => {
    const id = await fallida('2026-11-30 11:00:00', 'cuenta', 'rec-a');
    await fallida('2026-11-29 11:00:00', 'cuenta', 'rec-a');
    assert.deepEqual(await datos.pedidasPorArchivo(AHORA), new Map([['rec-a', 2]]));
    await datos.borrarFallida(id);
    assert.deepEqual(await datos.pedidasPorArchivo(AHORA), new Map([['rec-a', 1]]));
    await query('DELETE FROM datito_fallidas');
    assert.deepEqual(await datos.pedidasPorArchivo(AHORA), new Map());
    await assert.rejects(datos.pedidasPorArchivo('2026-11-30'), TypeError);
  });
});

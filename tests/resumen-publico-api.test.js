// El resumen público (spec 2026-12-06-resumen-publico): GET /api/resumen-publico contra una base de prueba propia, con un set
// controlado. El servidor usa el hoy real (hoyArgentina): todas las fechas salen de hoy. Los datos son inventados.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { crearBaseDePrueba, iniciarServidor, crearCliente, cerrarDb, query } from './helpers.js';
import { crearArea, crearDataset } from './notas-fixtures.js';
import { diasEntre, hoyArgentina, sumarDias } from '../services/notasDigitalesCalendario.js';
import { sumarMeses, vencimientoDelMes } from '../services/fechasDatasetReglas.js';
import { NOMBRES_DE_LOS_FIJOS } from '../services/feriadosReglas.js';
import { loQueFalta, marcaDe } from '../services/resumenPublicoReglas.js';

const HOY = hoyArgentina();
const AHORA = Math.floor(Date.now() / 1000);
const DIA = 86400;

// Los 9 fijos, escritos a mano, y el día de la semana con Date.UTC: el oráculo no usa el calendario del servidor
const FIJOS = ['01-01', '03-24', '04-02', '05-01', '05-25', '06-20', '07-09', '12-08', '12-25'];
const diaUtc = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const esDeSemana = (iso) => diaUtc(iso) !== 0 && diaUtc(iso) !== 6;
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// El primer día de lunes a viernes después de hoy: ahí va el feriado de la tabla
const FERIADO = (() => {
  let dia = sumarDias(HOY, 1);
  while (!esDeSemana(dia)) dia = sumarDias(dia, 1);
  return dia;
})();
const NOMBRE_FERIADO = 'Feriado de prueba del resumen';

const NOMBRE_AREA = 'Área Reservada del Resumen';
const CONTACTO = {
  email_principal: 'reservado@rpad.test', telefono_area: '2970000001', nombre_contacto: 'Persona Reservada',
  email_contacto: 'persona.reservada@rpad.test', telefono_contacto: '2970000002'
};

// Diez activos y dos de baja. Los próximos no usan el fin del mes actual ni el del siguiente (ver tests/estados-api.test.js):
// vencen en 30 días (dos, la misma fecha) y en 3 días. registrada: hace cuántos días se dio de alta. El de id más bajo (act1)
// es el alta más nueva: ordenar por id no da lo mismo que ordenar por el momento del registro
const enMeses = (n) => sumarMeses(vencimientoDelMes(HOY), n);
const SET = [
  { clave: 'act1', frecuencia: 'Anualmente', gestion: 'externa', vencimiento: enMeses(12), registrada: 4 },
  { clave: 'act2', frecuencia: 'Trimestralmente', gestion: 'interna', vencimiento: enMeses(3), registrada: 399 },
  { clave: 'prox1', frecuencia: 'Mensualmente', gestion: 'interna', vencimiento: sumarDias(HOY, 30), registrada: 398 },
  { clave: 'prox2', frecuencia: 'Mensualmente', gestion: 'externa', vencimiento: sumarDias(HOY, 30), registrada: 397 },
  { clave: 'prox3', frecuencia: 'Mensualmente', gestion: 'externa', vencimiento: sumarDias(HOY, 3), registrada: 396 },
  { clave: 'atras1', frecuencia: 'Mensualmente', gestion: 'interna', vencimiento: sumarDias(HOY, -2), registrada: 395 },
  { clave: 'sinresp1', frecuencia: 'Mensualmente', gestion: 'externa', vencimiento: sumarDias(HOY, -40), registrada: 394 },
  { clave: 'sinfecha1', frecuencia: 'Mensualmente', gestion: 'externa', vencimiento: null, registrada: 393 },
  { clave: 'ev1', frecuencia: 'Eventual', gestion: 'externa', vencimiento: null, registrada: 392 },
  // La segunda alta más nueva: hace 5 días
  { clave: 'nuevo', frecuencia: 'Eventual', gestion: 'interna', vencimiento: null, registrada: 5 },
  // De baja: ni cuentan ni salen, aunque su alta y su carga sean las más nuevas
  { clave: 'baja1', frecuencia: 'Mensualmente', gestion: 'externa', vencimiento: sumarDias(HOY, -5), registrada: 1, activo: 0 },
  { clave: 'baja2', frecuencia: 'Eventual', gestion: 'externa', vencimiento: null, registrada: 2, activo: 0 }
];
const titulo = (clave) => `Dataset del resumen ${clave}`;
const tsHace = (dias, segundos = 0) => AHORA - dias * DIA - segundos;
const diaDe = (ts) => hoyArgentina(new Date(ts * 1000));

// Las cargas del historial, en el orden en que se insertan: siete de datasets activos (más que el tope de cinco) y una de uno
// dado de baja. El orden de los ids, el de la fecha de la carga y el del registro son los tres distintos: la última que se
// inserta (el id más alto) es la que se registró hace más tiempo, y la que se registró hoy tiene la carga más vieja
const CARGAS = [
  // De un dataset dado de baja: no sale
  { clave: 'c-baja', dataset: 'baja1', ts: tsHace(0, 30), carga: HOY, vencimiento: sumarDias(HOY, -5), proxima: sumarDias(HOY, 25) },
  // Cargó hace 40 días, se registró hoy (hace un minuto); a tiempo: carga
  { clave: 'c-hoy', dataset: 'prox1', ts: tsHace(0, 60), carga: sumarDias(HOY, -40), vencimiento: sumarDias(HOY, -1), proxima: sumarDias(HOY, 30) },
  // Cargó después del vencimiento y quedó sin vencer: se puso al día
  { clave: 'c-aldia', dataset: 'act1', ts: tsHace(3), carga: sumarDias(HOY, -3), vencimiento: sumarDias(HOY, -100), proxima: enMeses(12), conUsuario: true },
  // Sin el vencimiento (una fila de la forma vieja): carga
  { clave: 'c-vieja', dataset: 'act2', ts: tsHace(8), carga: sumarDias(HOY, -8), vencimiento: null, proxima: null },
  // Las que quedan fuera de las cinco
  { clave: 'c-fuera1', dataset: 'prox2', ts: tsHace(20), carga: sumarDias(HOY, -20), vencimiento: sumarDias(HOY, 10), proxima: sumarDias(HOY, 30) },
  { clave: 'c-fuera2', dataset: 'prox3', ts: tsHace(25), carga: sumarDias(HOY, -25), vencimiento: sumarDias(HOY, -20), proxima: sumarDias(HOY, 3) },
  { clave: 'c-fuera3', dataset: 'ev1', ts: tsHace(30), carga: sumarDias(HOY, -30), vencimiento: null, proxima: null },
  { clave: 'c-antigua', dataset: 'act2', ts: tsHace(300), carga: sumarDias(HOY, -300), vencimiento: null, proxima: null }
];

// Quien propuso una carga: su nombre, su usuario y su email no salen
const PERSONA = { username: 'reservada.resumen', nombre_completo: 'Persona Del Historial', email: 'historial.reservado@rpad.test' };

let base, servidor, api, dbReal;
const ids = {};
const idsCarga = {};
let ipes = 0;
// Cada grupo de pedidos sale de su propia IP: el límite es por IP y no se cruzan
const otraIp = () => { ipes += 1; return { headers: { 'X-Forwarded-For': `198.51.100.${ipes}` } }; };

before(async () => {
  dbReal = process.env.DB_NAME;
  base = await crearBaseDePrueba('rpad_test_resumen_publico');
  process.env.DB_NAME = base.nombre;
  servidor = await iniciarServidor({ env: { DB_NAME: base.nombre } });
  api = crearCliente(servidor.url);

  const areaId = await crearArea({ nombre: NOMBRE_AREA, ...CONTACTO });
  for (const { clave, registrada, ...resto } of SET) {
    ids[clave] = await crearDataset({ titulo: titulo(clave), areaId, ...resto });
    await query('UPDATE datasets SET created_at = FROM_UNIXTIME(?) WHERE id = ?', [tsHace(registrada), ids[clave]]);
  }
  const persona = await query(
    "INSERT INTO usuarios (username, nombre_completo, email, rol) VALUES (?, ?, ?, 'admin')",
    [PERSONA.username, PERSONA.nombre_completo, PERSONA.email]
  );
  for (const c of CARGAS) {
    const resultado = await query(
      `INSERT INTO historial_actualizaciones (dataset_id, fecha_actualizacion, vencimiento, proxima_nueva, created_at, usuario_id, notas)
       VALUES (?, ?, ?, ?, FROM_UNIXTIME(?), ?, ?)`,
      [ids[c.dataset], c.carga, c.vencimiento, c.proxima, c.ts, c.conUsuario ? persona.insertId : null,
        c.conUsuario ? 'Nota interna reservada del historial' : null]
    );
    idsCarga[c.clave] = resultado.insertId;
  }
  await query("INSERT INTO feriados (fecha, nombre, tipo, se_repite, activo) VALUES (?, ?, 'municipal', 0, 1)", [FERIADO, NOMBRE_FERIADO]);
});

after(async () => {
  await cerrarDb();
  await servidor?.detener();
  if (dbReal === undefined) delete process.env.DB_NAME;
  else process.env.DB_NAME = dbReal;
  await base?.borrar();
});

const resumen = async (opciones = otraIp()) => api.get('/resumen-publico', opciones);

describe('GET /api/resumen-publico: sin sesión', () => {
  it('responde 200 en JSON, con Content-Length y la forma { success, data }', async () => {
    const res = await resumen();
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /application\/json/);
    assert.match(res.headers.get('content-length') ?? '', /^\d+$/);
    assert.equal(res.body.success, true);
    assert.deepEqual(Object.keys(res.body.data),
      ['marca', 'version', 'hoy', 'feriados', 'estado', 'vencimientos', 'novedades', 'novedades_hoy']);
    assert.equal(res.body.data.version, 1);
  });

  it('una sesión que no sirve no cambia nada: la ruta no mira la sesión', async () => {
    const res = await api.get('/resumen-publico', { ...otraIp(), token: 'no-es-un-token' });
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
  });

  it('pesa menos de 4 KB', async () => {
    const res = await resumen();
    assert.ok(Number(res.headers.get('content-length')) < 4096, res.headers.get('content-length'));
  });
});

describe('GET /api/resumen-publico: los datasets', () => {
  it('da los totales del set, sin los dados de baja', async () => {
    const { estado } = (await resumen()).body.data;
    assert.deepEqual(estado, { tasa: 63, vencidos: 2, proximos: 3, actualizados: 2, eventuales: 2, sin_fecha: 1, total: 10 });
  });

  it('da los mismos totales y la misma tasa que GET /api/datasets/estadisticas', async () => {
    const { estado } = (await resumen()).body.data;
    const portada = (await api.get('/datasets/estadisticas')).body.data;
    assert.equal(estado.tasa, portada.tasaActualizacion);
    assert.equal(estado.vencidos, portada.totalVencidos);
    assert.equal(estado.vencidos, portada.atrasados + portada.sinRespuesta);
    assert.equal(estado.proximos, portada.proximos);
    assert.equal(estado.actualizados, portada.actualizados);
    assert.equal(estado.eventuales, portada.eventuales);
    assert.equal(estado.sin_fecha, portada.sinFecha);
    assert.equal(estado.total, portada.total);
  });

  it('agrupa los próximos por fecha y da el vencido más reciente y los de 7 días', async () => {
    const { vencimientos } = (await resumen()).body.data;
    assert.deepEqual(vencimientos, {
      proximos: [
        { fecha: sumarDias(HOY, 3), dias: 3, cantidad: 1 },
        { fecha: sumarDias(HOY, 30), dias: 30, cantidad: 2 }
      ],
      vencidos: { cantidad: 2, mas_reciente: sumarDias(HOY, -2), dias: 2 },
      vencen_en_7_dias: 1,
      vencieron_en_7_dias: 1
    });
  });
});

describe('GET /api/resumen-publico: hoy y los feriados', () => {
  it('dice la fecha de hoy, su día de la semana, si es hábil y si es feriado', async () => {
    const { hoy } = (await resumen()).body.data;
    const fijo = FIJOS.includes(HOY.slice(5));
    assert.deepEqual(hoy, {
      fecha: HOY,
      dia_semana: DIAS[diaUtc(HOY)],
      es_dia_habil: esDeSemana(HOY) && !fijo,
      feriado: fijo ? NOMBRES_DE_LOS_FIJOS[HOY.slice(5)] : null
    });
  });

  it('el próximo feriado es el de la tabla, con los días que faltan y el texto armado', async () => {
    const { feriados } = (await resumen()).body.data;
    const dias = diasEntre(HOY, FERIADO);
    const fijo = FIJOS.includes(FERIADO.slice(5));
    assert.deepEqual(feriados, {
      disponible: true,
      proximo: {
        fecha: FERIADO,
        dia_semana: DIAS[diaUtc(FERIADO)],
        // Si ese día además es uno de los 9 fijos, el fijo va primero
        nombre: fijo ? NOMBRES_DE_LOS_FIJOS[FERIADO.slice(5)] : NOMBRE_FERIADO,
        tipo: fijo ? 'fijo' : 'municipal',
        dias,
        ...loQueFalta(dias)
      }
    });
  });
});

describe('GET /api/resumen-publico: las novedades', () => {
  it('da las cinco últimas, por el momento en que se registraron, con su tipo', async () => {
    const { novedades } = (await resumen()).body.data;
    const carga = (clave, tipo, texto) => {
      const c = CARGAS.find((una) => una.clave === clave);
      return { clave: `carga-${idsCarga[clave]}`, tipo, texto, titulo: titulo(c.dataset), fecha: c.carga, registrada_el: diaDe(c.ts) };
    };
    const alta = (clave, dias) => ({
      clave: `alta-${ids[clave]}`, tipo: 'alta', texto: 'Dataset nuevo', titulo: titulo(clave), fecha: diaDe(tsHace(dias)), registrada_el: diaDe(tsHace(dias))
    });
    assert.deepEqual(novedades, [
      carga('c-hoy', 'carga', 'Carga'),
      carga('c-aldia', 'se_puso_al_dia', 'Se puso al día'),
      alta('act1', 4),
      alta('nuevo', 5),
      carga('c-vieja', 'carga', 'Carga')
    ]);
    // La de hoy va primera aunque su carga en el portal sea la más vieja de las cinco
    assert.equal(novedades[0].fecha, sumarDias(HOY, -40));
  });

  it('novedades_hoy cuenta las que se registraron hoy', async () => {
    const { hoy, novedades, novedades_hoy: deHoy } = (await resumen()).body.data;
    assert.equal(deHoy, novedades.filter((n) => n.registrada_el === hoy.fecha).length);
    // La de hace un minuto es de hoy, salvo en el primer minuto del día
    if (diaDe(tsHace(0, 60)) === hoy.fecha) assert.equal(deHoy, 1);
  });

  it('no sale nada de un dataset dado de baja', async () => {
    const texto = JSON.stringify((await resumen()).body);
    assert.equal(texto.includes(titulo('baja1')), false);
    assert.equal(texto.includes(titulo('baja2')), false);
  });
});

describe('GET /api/resumen-publico: lo que no sale', () => {
  it('no trae el área, sus datos de contacto, quién propuso una carga ni sus notas', async () => {
    const texto = JSON.stringify((await resumen()).body);
    for (const reservado of [NOMBRE_AREA, ...Object.values(CONTACTO), ...Object.values(PERSONA), 'Nota interna reservada']) {
      assert.equal(texto.includes(reservado), false, reservado);
    }
    for (const clave of ['area', 'email', 'telefono', 'contacto', 'usuario', 'revisor', 'notas', 'hora']) {
      assert.equal(texto.includes(`"${clave}`), false, clave);
    }
  });
});

describe('GET /api/resumen-publico: la marca', () => {
  it('es la del resto de los datos y no cambia entre dos pedidos iguales', async () => {
    const una = (await resumen()).body.data;
    const otra = (await resumen()).body.data;
    const { marca, ...resto } = una;
    assert.match(marca, /^[0-9a-f]{12}$/);
    assert.equal(marca, marcaDe(resto));
    if (una.hoy.fecha === otra.hoy.fecha) assert.equal(otra.marca, marca);
  });

  it('cambia cuando cambia un dato', async () => {
    const antes = (await resumen()).body.data;
    await query('UPDATE datasets SET proxima_actualizacion = ? WHERE id = ?', [sumarDias(HOY, 4), ids.prox3]);
    try {
      const despues = (await resumen()).body.data;
      assert.notEqual(despues.marca, antes.marca);
      assert.equal(despues.vencimientos.proximos[0].dias, 4);
    } finally {
      await query('UPDATE datasets SET proxima_actualizacion = ? WHERE id = ?', [sumarDias(HOY, 3), ids.prox3]);
    }
  });
});

describe('GET /api/resumen-publico: cuando algo no se puede leer', () => {
  it('sin la tabla de feriados responde 200 con lo demás, y el día hábil en null', async () => {
    await query('RENAME TABLE feriados TO feriados_caida');
    try {
      const res = await resumen();
      assert.equal(res.status, 200);
      const { hoy, feriados, estado, novedades } = res.body.data;
      assert.deepEqual(feriados, { disponible: false, proximo: null });
      assert.equal(hoy.fecha, HOY);
      assert.equal(hoy.es_dia_habil, null);
      assert.equal(hoy.feriado, null);
      assert.equal(estado.total, 10);
      assert.equal(novedades.length, 5);
      assert.match(servidor.logs(), /Resumen público: no se pudieron leer los feriados/);
    } finally {
      await query('RENAME TABLE feriados_caida TO feriados');
    }
    assert.equal((await resumen()).body.data.feriados.disponible, true);
  });

  it('sin el historial responde 500 con un texto fijo, sin el error de la base', async () => {
    await query('RENAME TABLE historial_actualizaciones TO historial_caida');
    try {
      const res = await resumen();
      assert.equal(res.status, 500);
      assert.deepEqual(res.body, { success: false, error: 'Error al obtener el resumen' });
    } finally {
      await query('RENAME TABLE historial_caida TO historial_actualizaciones');
    }
    assert.equal((await resumen()).status, 200);
  });
});

describe('GET /api/resumen-publico: el límite de pedidos', () => {
  it('30 pedidos de una IP pasan, el 31 da 429 y otra IP sigue pasando', async () => {
    const ip = otraIp();
    for (let i = 1; i <= 30; i++) {
      assert.equal((await resumen(ip)).status, 200, `pedido ${i}`);
    }
    const res = await resumen(ip);
    assert.equal(res.status, 429);
    assert.deepEqual(res.body, { success: false, error: 'Demasiados pedidos. Probá de nuevo en unos minutos.' });
    assert.equal((await resumen()).status, 200);
  });
});

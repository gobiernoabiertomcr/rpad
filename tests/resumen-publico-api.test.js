// El resumen público (spec 2026-12-06-resumen-publico): GET /api/resumen-publico contra una base de prueba propia, con un set
// controlado. El servidor usa el hoy real (hoyArgentina): todas las fechas salen de hoy. Los datos son inventados.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { crearBaseDePrueba, iniciarServidor, crearCliente, cerrarDb, query } from './helpers.js';
import { crearArea, crearDataset } from './notas-fixtures.js';
import { diasEntre, hoyArgentina, sumarDias } from '../services/notasDigitalesCalendario.js';
import { sumarMeses, vencimientoDelMes } from '../services/fechasDatasetReglas.js';
import { NOMBRES_DE_LOS_FIJOS } from '../services/feriadosReglas.js';
import { loQueFalta, marcaDe, mesesDeLaAgenda, TOPE_DE_EVENTOS } from '../services/resumenPublicoReglas.js';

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

// La agenda (spec 2026-12-08-resumen-publico-agenda): la grilla de hoy, sus días de lunes a viernes y los eventos de Mi espacio.
// Salen los Laboral activos de lunes a viernes; lo demás no. Se insertan en un orden que no es el de las fechas
const { desde: DESDE, hasta: HASTA } = mesesDeLaAgenda(HOY);
const DIAS_DE_LA_GRILLA = (() => {
  const dias = [];
  for (let dia = DESDE; dia <= HASTA; dia = sumarDias(dia, 1)) if (esDeSemana(dia)) dias.push(dia);
  return dias;
})();
const TITULO_LARGO = (() => {
  const inicio = 'Reunión "de prueba" 📅 ';
  return inicio + 'ñ'.repeat(150 - Array.from(inicio).length);
})();
const DETALLE_RESERVADO = 'Detalle reservado del resumen';
const CREADORA = { username: 'creadora.resumen', nombre_completo: 'Creadora Del Evento', email: 'creadora.reservada@rpad.test' };
const INVITADA = { username: 'invitada.resumen', nombre_completo: 'Invitada Al Evento', email: 'invitada.reservada@rpad.test' };
const laboral = { compartido: 1, para_todos: 0, publico: 0, publico_todos: 0 };
const EVENTOS = [
  { clave: 'largo', titulo: TITULO_LARGO, fecha: DIAS_DE_LA_GRILLA[20], desde: '11:00', hasta: '12:00', ...laboral, para_todos: 1 },
  { clave: 'todos', titulo: 'Laboral para todos del resumen', fecha: DIAS_DE_LA_GRILLA[12], desde: '10:00', hasta: '11:30',
    ...laboral, para_todos: 1, detalle: DETALLE_RESERVADO },
  { clave: 'elegida', titulo: 'Laboral con una persona del resumen', fecha: DIAS_DE_LA_GRILLA[12], desde: '09:00', hasta: null,
    ...laboral, invitada: true, detalle: DETALLE_RESERVADO },
  { clave: 'sinCreador', titulo: 'Laboral sin creador del resumen', fecha: DIAS_DE_LA_GRILLA[2], desde: '08:30', hasta: '09:00',
    ...laboral, para_todos: 1, sinCreador: true },
  { clave: 'privado', titulo: 'Privado reservado del resumen', fecha: DIAS_DE_LA_GRILLA[12], desde: '10:00', hasta: null,
    compartido: 0, para_todos: 0, publico: 0, publico_todos: 0 },
  { clave: 'publicoTodos', titulo: 'Público reservado del resumen', fecha: DIAS_DE_LA_GRILLA[12], desde: '10:00', hasta: null,
    compartido: 0, para_todos: 0, publico: 1, publico_todos: 1, texto_publico: 'Texto público reservado' },
  { clave: 'publicoElegidas', titulo: 'Público con personas reservado', fecha: DIAS_DE_LA_GRILLA[12], desde: '10:00', hasta: null,
    compartido: 0, para_todos: 0, publico: 1, publico_todos: 0, texto_publico: 'Otro texto público reservado', invitada: true },
  // Una fila que la página no guarda nunca (compartida y pública a la vez): si existiera, tampoco sale
  { clave: 'mixto', titulo: 'Mixto reservado del resumen', fecha: DIAS_DE_LA_GRILLA[12], desde: '10:00', hasta: null,
    compartido: 1, para_todos: 1, publico: 1, publico_todos: 1, texto_publico: 'Texto mixto reservado' },
  { clave: 'baja', titulo: 'Laboral dado de baja del resumen', fecha: DIAS_DE_LA_GRILLA[12], desde: '10:00', hasta: null,
    ...laboral, para_todos: 1, activo: 0 },
  { clave: 'sabado', titulo: 'Laboral de sábado del resumen', fecha: sumarDias(DESDE, 5), desde: '10:00', hasta: null,
    ...laboral, para_todos: 1 },
  { clave: 'ultimoDia', titulo: 'Laboral del último día de la grilla del resumen', fecha: DIAS_DE_LA_GRILLA.at(-1), desde: '16:00',
    hasta: null, ...laboral, para_todos: 1 },
  { clave: 'fuera', titulo: 'Laboral fuera del rango del resumen', fecha: sumarDias(HASTA, 3), desde: '10:00', hasta: null,
    ...laboral, para_todos: 1 }
];
// Los que salen, en el orden en que tienen que salir: por fecha, por hora de inicio y por id
const LOS_QUE_SALEN = ['sinCreador', 'elegida', 'todos', 'largo', 'ultimoDia'];
const idsEvento = {};
const prenderElDato = (activo) => query(
  'INSERT INTO dato_quincena_correo_config (id, envio_activo) VALUES (1, ?) ON DUPLICATE KEY UPDATE envio_activo = VALUES(envio_activo)',
  [activo]
);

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

  const creadora = await query(
    "INSERT INTO usuarios (username, nombre_completo, email, rol) VALUES (?, ?, ?, 'editor')",
    [CREADORA.username, CREADORA.nombre_completo, CREADORA.email]
  );
  const invitada = await query(
    "INSERT INTO usuarios (username, nombre_completo, email, rol) VALUES (?, ?, ?, 'lector')",
    [INVITADA.username, INVITADA.nombre_completo, INVITADA.email]
  );
  for (const e of EVENTOS) {
    const resultado = await query(
      `INSERT INTO mi_espacio_eventos
         (creado_por, titulo, detalle, fecha, desde, hasta, compartido, para_todos, publico, publico_todos, texto_publico, activo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [e.sinCreador ? null : creadora.insertId, e.titulo, e.detalle ?? null, e.fecha, e.desde, e.hasta, e.compartido, e.para_todos,
        e.publico, e.publico_todos, e.texto_publico ?? null, e.activo ?? 1]
    );
    idsEvento[e.clave] = resultado.insertId;
    if (e.invitada) {
      await query('INSERT INTO mi_espacio_evento_personas (evento_id, usuario_id) VALUES (?, ?)', [resultado.insertId, invitada.insertId]);
    }
  }
  // Quien creó los eventos se desactiva: sus Laboral siguen saliendo, como siguen en Mi espacio para sus invitados
  await query('UPDATE usuarios SET activo = 0 WHERE id = ?', [creadora.insertId]);
  await prenderElDato(0);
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
      ['marca', 'version', 'hoy', 'feriados', 'estado', 'vencimientos', 'novedades', 'novedades_hoy', 'agenda']);
    assert.equal(res.body.data.version, 1);
  });

  it('una sesión que no sirve no cambia nada: la ruta no mira la sesión', async () => {
    const res = await api.get('/resumen-publico', { ...otraIp(), token: 'no-es-un-token' });
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
  });

  it('sin ningún evento pesa menos de 4 KB', async () => {
    await query('UPDATE mi_espacio_eventos SET activo = 2 WHERE activo = 1');
    try {
      const res = await resumen();
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.data.agenda.eventos, []);
      assert.ok(Number(res.headers.get('content-length')) < 4096, res.headers.get('content-length'));
    } finally {
      await query('UPDATE mi_espacio_eventos SET activo = 1 WHERE activo = 2');
    }
  });

  it('con el tope de eventos lleno de títulos largos pesa menos de 32 KB, y dice que no están todos', async () => {
    const titulo = `Tope del resumen ${'á'.repeat(133)}`;
    assert.equal(Array.from(titulo).length, 150);
    for (let i = 0; i < TOPE_DE_EVENTOS; i++) {
      await query(
        "INSERT INTO mi_espacio_eventos (creado_por, titulo, fecha, desde, hasta, compartido, para_todos) VALUES (NULL, ?, ?, '07:00', '07:30', 1, 1)",
        [titulo, DESDE]
      );
    }
    try {
      const res = await resumen();
      const { agenda } = res.body.data;
      assert.equal(agenda.eventos.length, TOPE_DE_EVENTOS);
      assert.equal(agenda.eventos_completos, false);
      assert.ok(agenda.eventos.every((e) => e.titulo === titulo));
      assert.ok(Number(res.headers.get('content-length')) < 32768, res.headers.get('content-length'));
    } finally {
      await query('DELETE FROM mi_espacio_eventos WHERE titulo = ?', [titulo]);
    }
    assert.equal((await resumen()).body.data.agenda.eventos_completos, true);
  });

  it('con los eventos del set pesa menos de 4 KB', async () => {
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
    for (const clave of ['area', 'email', 'telefono', 'contacto', 'usuario', 'revisor', 'notas', 'creado', 'persona']) {
      assert.equal(texto.includes(`"${clave}`), false, clave);
    }
  });

  it('la hora del pedido no va: las únicas horas son las de la agenda', async () => {
    const { agenda, ...resto } = (await resumen()).body.data;
    assert.equal(JSON.stringify(resto).includes('"hora'), false);
    assert.ok(agenda.eventos.length > 0);
  });
});

describe('GET /api/resumen-publico: la agenda', () => {
  it('trae los tres meses y el rango de mesesDeLaAgenda, al final de la respuesta', async () => {
    const { data } = (await resumen()).body;
    assert.equal(Object.keys(data).at(-1), 'agenda');
    assert.deepEqual(Object.keys(data.agenda), ['desde', 'hasta', 'meses', 'feriados', 'eventos', 'eventos_completos', 'dato_quincena']);
    const { desde, hasta, meses } = data.agenda;
    assert.deepEqual({ desde, hasta, meses }, mesesDeLaAgenda(HOY));
    assert.equal(meses.length, 3);
    assert.equal(meses[0].mes, HOY.slice(0, 7));
    assert.equal(data.version, 1);
  });

  it('salen los Laboral activos de lunes a viernes, también el de una sola persona, los de una creadora desactivada y el que quedó sin creador, en su orden', async () => {
    const { eventos, eventos_completos: completos } = (await resumen()).body.data.agenda;
    assert.deepEqual(eventos.map((e) => e.clave), LOS_QUE_SALEN.map((clave) => `evento-${idsEvento[clave]}`));
    assert.equal(completos, true);
    assert.deepEqual(eventos[1], {
      clave: `evento-${idsEvento.elegida}`, fecha: DIAS_DE_LA_GRILLA[12], desde: '09:00', hasta: null, horario: '09:00',
      titulo: 'Laboral con una persona del resumen'
    });
    assert.deepEqual(eventos[2], {
      clave: `evento-${idsEvento.todos}`, fecha: DIAS_DE_LA_GRILLA[12], desde: '10:00', hasta: '11:30', horario: '10:00 a 11:30',
      titulo: 'Laboral para todos del resumen'
    });
  });

  it('un título con comillas, un emoji y 150 caracteres sale idéntico', async () => {
    const { eventos } = (await resumen()).body.data.agenda;
    const largo = eventos.find((e) => e.clave === `evento-${idsEvento.largo}`);
    assert.equal(largo.titulo, TITULO_LARGO);
    assert.equal(Array.from(largo.titulo).length, 150);
  });

  it('no salen un Privado, un Público, un Laboral de baja, uno de sábado ni uno fuera del rango, ni nada de las personas', async () => {
    const texto = JSON.stringify((await resumen()).body);
    const reservados = [
      DETALLE_RESERVADO, 'Privado reservado', 'Público reservado', 'Texto público reservado', 'Público con personas',
      'Otro texto público', 'Mixto reservado', 'Texto mixto', 'dado de baja', 'de sábado', 'fuera del rango', ...Object.values(CREADORA), ...Object.values(INVITADA),
      'Creadora', 'Invitada'
    ];
    for (const reservado of reservados) assert.equal(texto.includes(reservado), false, reservado);
    for (const clave of ['para_todos', 'compartido', 'publico', 'recordatorio']) {
      assert.equal(texto.includes(clave), false, clave);
    }
  });

  it('los feriados son los del rango, de lunes a viernes, con el de la tabla', async () => {
    const { feriados } = (await resumen()).body.data.agenda;
    assert.ok(feriados.some((f) => f.fecha === FERIADO && f.nombre === NOMBRE_FERIADO));
    for (const f of feriados) {
      assert.deepEqual(Object.keys(f), ['fecha', 'nombre']);
      assert.ok(f.fecha >= DESDE && f.fecha <= HASTA && esDeSemana(f.fecha), f.fecha);
    }
    const fijos = DIAS_DE_LA_GRILLA.filter((dia) => FIJOS.includes(dia.slice(5)));
    for (const dia of fijos) assert.ok(feriados.some((f) => f.fecha === dia && f.nombre === NOMBRES_DE_LOS_FIJOS[dia.slice(5)]), dia);
    assert.deepEqual(feriados.map((f) => f.fecha), feriados.map((f) => f.fecha).sort());
  });

  it('la marca cambia al cambiar el título de un Laboral, y vuelve con él', async () => {
    const antes = (await resumen()).body.data;
    await query('UPDATE mi_espacio_eventos SET titulo = ? WHERE id = ?', ['Laboral para todos del resumen, cambiado', idsEvento.todos]);
    try {
      const despues = (await resumen()).body.data;
      assert.notEqual(despues.marca, antes.marca);
      assert.equal(despues.agenda.eventos[2].titulo, 'Laboral para todos del resumen, cambiado');
    } finally {
      await query('UPDATE mi_espacio_eventos SET titulo = ? WHERE id = ?', ['Laboral para todos del resumen', idsEvento.todos]);
    }
    const otra = (await resumen()).body.data;
    if (otra.hoy.fecha === antes.hoy.fecha) assert.equal(otra.marca, antes.marca);
  });

  it('el dato de la quincena: con el envío apagado, ninguna; prendido, las fechas del rango con su hora y su texto', async () => {
    assert.deepEqual((await resumen()).body.data.agenda.dato_quincena, []);
    await prenderElDato(1);
    try {
      const { dato_quincena: fechas } = (await resumen()).body.data.agenda;
      assert.ok(fechas.length > 0);
      for (const item of fechas) {
        assert.deepEqual(Object.keys(item), ['fecha', 'hora', 'texto', 'detalle']);
        assert.ok(item.fecha >= HOY && item.fecha <= HASTA && esDeSemana(item.fecha), item.fecha);
        assert.match(item.hora, /^\d{2}:\d{2}$/);
        assert.match(item.texto, /^(Sale|Salió) el dato de la quincena$/);
        assert.match(item.detalle, /^Edición del /);
      }
      assert.deepEqual(fechas.map((f) => f.fecha), fechas.map((f) => f.fecha).sort());
      // Llegan hasta el final del tercer mes: sale cada dos semanas, así que la última queda a menos de tres de «hasta»
      assert.ok(diasEntre(fechas.at(-1).fecha, HASTA) < 21, `${fechas.at(-1).fecha} contra ${HASTA}`);
      assert.ok(fechas.length >= 5, String(fechas.length));
    } finally {
      await prenderElDato(0);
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
      // La agenda: sin feriados y sin saber del dato de la quincena (no se estima con los 9 fijos), con sus eventos
      const { agenda } = res.body.data;
      assert.equal(agenda.feriados, null);
      assert.equal(agenda.dato_quincena, null);
      assert.equal(agenda.eventos.length, LOS_QUE_SALEN.length);
      assert.equal(agenda.meses.length, 3);
    } finally {
      await query('RENAME TABLE feriados_caida TO feriados');
    }
    assert.equal((await resumen()).body.data.feriados.disponible, true);
  });

  it('sin la tabla de feriados no se estima el dato de la quincena, aunque el envío esté prendido', async () => {
    await prenderElDato(1);
    await query('RENAME TABLE feriados TO feriados_caida');
    try {
      assert.equal((await resumen()).body.data.agenda.dato_quincena, null);
    } finally {
      await query('RENAME TABLE feriados_caida TO feriados');
      await prenderElDato(0);
    }
  });

  it('si no se puede leer lo del dato de la quincena, responde 200 con esa parte en null y lo demás', async () => {
    await query('RENAME TABLE dato_quincena_correo_config TO dato_quincena_config_caida');
    try {
      const res = await resumen();
      assert.equal(res.status, 200);
      assert.equal(res.body.data.agenda.dato_quincena, null);
      assert.equal(res.body.data.agenda.eventos.length, LOS_QUE_SALEN.length);
      assert.ok(Array.isArray(res.body.data.agenda.feriados));
      assert.match(servidor.logs(), /Resumen público: no se pudo leer el dato de la quincena/);
    } finally {
      await query('RENAME TABLE dato_quincena_config_caida TO dato_quincena_correo_config');
    }
    assert.deepEqual((await resumen()).body.data.agenda.dato_quincena, []);
  });

  it('sin la tabla de los eventos responde 500 con un texto fijo, sin el error de la base', async () => {
    await query('RENAME TABLE mi_espacio_eventos TO mi_espacio_eventos_caida');
    try {
      const res = await resumen();
      assert.equal(res.status, 500);
      assert.deepEqual(res.body, { success: false, error: 'Error al obtener el resumen' });
    } finally {
      await query('RENAME TABLE mi_espacio_eventos_caida TO mi_espacio_eventos');
    }
    assert.equal((await resumen()).status, 200);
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

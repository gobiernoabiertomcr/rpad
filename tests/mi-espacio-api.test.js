// Mi espacio (spec 2026-10-26-mi-espacio-licencias-y-horas, secciones 5, 10 y 11): la API, contra una base de prueba propia.
// Todas las rutas trabajan sobre la persona de la sesión: lo de otra nunca se ve, salvo «Hoy no están» (sección 7: quién no
// está, sin el tipo) y lo que necesita el campo del firmante titular (sección 6). Sin modalidad (sin vínculo cargado), las
// lecturas responden 200 con `modalidad: null` y el mensaje que lo dice. Lo que llega de la base como texto (los DECIMAL, los
// TIME y las fechas) sale como número, 'HH:MM' y 'AAAA-MM-DD' (Review Focus 2). La lectura (services/miEspacioDatos.js) se
// prueba también directo. La API usa la fecha real: las fechas de los tests se arman desde hoy.
import { describe, it, before, after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  crearBaseDePrueba, iniciarServidor, crearCliente, crearUsuariosPrueba, limpiarDatosPrueba, cerrarDb, query, mailpit
} from './helpers.js';
import { asegurarBaseDePrueba } from './notas-fixtures.js';
import {
  hoyArgentina, sumarDias, esDiaHabil, FERIADOS_FIJOS, proximoDiaHabil, diaHabilAnterior, formatoCorto, formatoLargo,
  sumarDiasHabiles, ultimoDiaHabilHasta, diasEntre
} from '../services/notasDigitalesCalendario.js';
import {
  MENSAJES_MI_ESPACIO, DIAS_VACACIONES, camposDelSaldoInicial, textoDeLasMitades, textoSuperpuesta, textoTope,
  textoHorarioSuperpuesto, textoSaldo, mesMas, mesEnFrase,
  textoSinNoUtilizadas, textoAutorizadaDelFirmante, AVISO_DEL_PASO, AVISO_DEL_PASO_SUPERADMIN, AVISO_NOTAS_DE_HOY,
  AVISO_SIN_PERSONA_A_CARGO, textoSuperpuestaConConfiguracion, textoNoPaso, textoYaNoCubierta, textoEnConfiguracion,
  textoUnida, textoSigueEnConfiguracion, TEXTO_TAMBIEN_EN_CONFIGURACION, TEXTO_NO_SE_COPIA,
  TEXTO_ANULADA_EN_CONFIGURACION, TEXTO_NO_DIA_ENTERO, textoRevisalaEnConfiguracion, textoDesdeDeLosRestituidos,
  textoSinHorasAFavor, textoQuedanAcumuladas, nombreDelMes, textoSinFranco, textoVentanaDelFranco,
  textoDeLaVentanaDeMaternidad, textoMaternidadDespues, TIPOS_LICENCIA, NOMBRES_TIPO
} from '../services/miEspacioReglas.js';
import { MENSAJES_NOTA } from '../services/miEspacioNota.js';
import { diaDeLaSemana } from '../services/feriadosReglas.js';

let base, servidor, api, usuarios, dbReal, emailSoloA, datos, pool, firmas, controlador;
const hoy = hoyArgentina();
const ANIO = Number(hoy.slice(0, 4));
const dia = (n) => sumarDias(hoy, n);
// Las licencias se arman sobre dos semanas sin feriados (el primer lunes desde dentro de 7 días cuyos diez días de semana son
// hábiles), para que los días hábiles no dependan de la fecha real: q(0) es ese lunes, q(4) el viernes, q(5) y q(6) el fin de
// semana, q(7) el lunes siguiente. Vale mientras la tabla `feriados` está vacía (el beforeEach la vacía)
const LUNES = (() => {
  const esLunes = (fecha) => new Date(`${fecha}T12:00:00Z`).getUTCDay() === 1;
  const habiles = (lunes) => [0, 1, 2, 3, 4, 7, 8, 9, 10, 11].every(n => esDiaHabil(sumarDias(lunes, n)));
  let lunes = dia(7);
  while (!esLunes(lunes) || !habiles(lunes)) lunes = sumarDias(lunes, 1);
  return lunes;
})();
const q = (n) => sumarDias(LUNES, n);
const ANIO_Q = Number(LUNES.slice(0, 4));

// Las personas (inventadas, las de las maquetas): el rol, el nombre y el vínculo, puesto por SQL. El lector no tiene vínculo
const PERSONAS = Object.freeze({
  superadmin: ['superadmin', 'Diego Fernández', 'planta_politica'],
  adminA: ['admin', 'Laura Gómez', 'planta_permanente'],
  adminB: ['admin', 'Martín Ríos', 'planta_permanente'],
  editor: ['editor', 'Carla Benítez', 'contrato'],
  lector: ['lector', 'Sofía Paz', null],
  colab: ['colaborador', 'Persona de Prueba', 'contrato']
});

before(async () => {
  dbReal = process.env.DB_NAME;
  base = await crearBaseDePrueba('rpad_test_mi_espacio_api');
  process.env.DB_NAME = base.nombre;
  servidor = await iniciarServidor({ env: { DB_NAME: base.nombre } });
  api = crearCliente(servidor.url);
  usuarios = await crearUsuariosPrueba(api, Object.fromEntries(Object.entries(PERSONAS).map(([clave, [rol]]) => [clave, rol])));
  for (const [clave, [, nombre, vinculo]] of Object.entries(PERSONAS)) {
    await query('UPDATE usuarios SET nombre_completo = ?, vinculo = ? WHERE id = ?', [nombre, vinculo, usuarios[clave].id]);
  }
  // Usan el pool: se importan después de apuntar DB_NAME a la base de prueba (firmaParaFecha, el de las Notas Digitales, para
  // ver cómo salen las notas con las licencias que pasaron a Configuración). Nada de acá manda emails: igual, sin barrera
  emailSoloA = process.env.EMAIL_SOLO_A;
  process.env.EMAIL_SOLO_A = '';
  datos = await import('../services/miEspacioDatos.js');
  firmas = await import('../services/notasDigitalesFirmas.js');
  controlador = await import('../controllers/miEspacioController.js');
  pool = (await import('../config/database.js')).default;
});

after(async () => {
  await limpiarDatosPrueba(usuarios);
  await pool?.end();
  await cerrarDb();
  await servidor?.detener();
  if (emailSoloA === undefined) delete process.env.EMAIL_SOLO_A;
  else process.env.EMAIL_SOLO_A = emailSoloA;
  // borrar() rechaza la base que está en DB_NAME: se restaura la real antes de borrar la de prueba
  if (dbReal === undefined) delete process.env.DB_NAME;
  else process.env.DB_NAME = dbReal;
  await base?.borrar();
});

beforeEach(async () => {
  await asegurarBaseDePrueba();
  // La foto y los pedidos de los días restituidos van antes que las licencias a las que apuntan
  for (const tabla of [
    'mi_espacio_restituibles', 'mi_espacio_restituciones',
    'mi_espacio_licencias', 'mi_espacio_horas_extras', 'mi_espacio_salidas', 'mi_espacio_saldos', 'mi_espacio_anios',
    'mi_espacio_arranque', 'mi_espacio_avisos', 'usuarios_licencias', 'feriados'
  ]) {
    await query(`DELETE FROM ${tabla}`);
  }
});

const como = (clave) => ({ token: usuarios[clave].token });

// Lo que cargó una persona, por SQL: los números y las horas como los escribiría cualquiera ('7.5', '8.0', '19:00:00')
const conArranque = (clave, fecha) =>
  query('INSERT INTO mi_espacio_arranque (usuario_id, fecha) VALUES (?, ?)', [usuarios[clave].id, fecha]);
// `horas`: las horas de franquicia de ese año (spec 2026-12-18-planta-transitoria); sin ellas, NULL (las 42)
const conAnio = (clave, anio, dias, estudios = null, horas = null) => query(
  'INSERT INTO mi_espacio_anios (usuario_id, anio, dias_vacaciones, estudios, horas_franquicia) VALUES (?, ?, ?, ?, ?)',
  [usuarios[clave].id, anio, dias, estudios, horas]
);
const conSaldo = (clave, concepto, anio, cantidad) => query(
  'INSERT INTO mi_espacio_saldos (usuario_id, concepto, anio, cantidad) VALUES (?, ?, ?, ?)',
  [usuarios[clave].id, concepto, anio, cantidad]
);
// `horas_acumuladas`: la parte de `horas` que sale de las horas acumuladas de contrato (spec
// 2026-11-03-mi-espacio-horas-acumuladas, 6); sin ella, NULL. `fecha_parto`: la fecha probable de parto de una maternidad
// (spec 2026-12-18-mi-espacio-licencia-maternidad, 7); sin ella, NULL
const conLicencia = async (clave, {
  tipo, desde, hasta = desde, horas = null, horas_acumuladas = null, nota = null, activo = 1, mostrar = 1, fecha_parto = null
}) =>
  (await query(
    `INSERT INTO mi_espacio_licencias (usuario_id, tipo, desde, hasta, horas, horas_acumuladas, fecha_parto, nota, activo,
       mostrar)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [usuarios[clave].id, tipo, desde, hasta, horas, horas_acumuladas, fecha_parto, nota, activo, mostrar]
  )).insertId;
const conHorasExtras = async (clave, { fecha, desde, hasta, nota = null, activo = 1 }) => (await query(
  'INSERT INTO mi_espacio_horas_extras (usuario_id, fecha, desde, hasta, nota, activo) VALUES (?, ?, ?, ?, ?, ?)',
  [usuarios[clave].id, fecha, desde, hasta, nota, activo]
)).insertId;
// Una salida de la planilla de contrato (spec 2026-10-27-mi-espacio-horas, 6): la entrada puede faltar (NULL); con
// `al_mes_anterior` en 1, el tilde «Sumar a {mes anterior}» (spec 2026-10-30-mi-espacio-horas-mes-anterior, 8)
const conSalida = async (clave, { fecha, entrada = null, salida, nota = null, activo = 1, al_mes_anterior = 0 }) => (await query(
  'INSERT INTO mi_espacio_salidas (usuario_id, fecha, entrada, salida, nota, al_mes_anterior, activo) VALUES (?, ?, ?, ?, ?, ?, ?)',
  [usuarios[clave].id, fecha, entrada, salida, nota, al_mes_anterior, activo]
)).insertId;
const conFeriado = async ({ fecha, nombre, se_repite = 0 }) => (await query(
  "INSERT INTO feriados (fecha, nombre, tipo, se_repite) VALUES (?, ?, 'nacional', ?)", [fecha, nombre, se_repite]
)).insertId;
// La foto de un día por restituir (spec 2026-10-31-mi-espacio-dias-restituidos, 6): `tanda` y `restitucion_id`, NULL mientras
// ningún pedido la selló ni la pidió
const conRestituible = async ({ licencia_id, feriado_id, fecha, tanda = null, restitucion_id = null }) => (await query(
  'INSERT INTO mi_espacio_restituibles (licencia_id, feriado_id, fecha, tanda, restitucion_id) VALUES (?, ?, ?, ?, ?)',
  [licencia_id, feriado_id, fecha, tanda, restitucion_id]
)).insertId;
// Un pedido de restitución: caso 'tomar' (con la carga de los días restituidos en `carga_id`) o 'restituir'
const conRestitucion = async (clave, {
  licencia_id, anio, caso, dias, primer_asueto, tanda, fecha, carga_id = null, activo = 1
}) => (await query(
  `INSERT INTO mi_espacio_restituciones (usuario_id, licencia_id, anio, caso, dias, primer_asueto, tanda, fecha, carga_id, activo)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [usuarios[clave].id, licencia_id, anio, caso, dias, primer_asueto, tanda, fecha, carga_id, activo]
)).insertId;

// Ninguna fecha llega como un Date de la base (el '2026-11-02T03:00:00.000Z' de JSON), en ningún nivel de la respuesta
const sinFechasConHora = (valor, camino = 'data') => {
  if (typeof valor === 'string') assert.doesNotMatch(valor, /\d{4}-\d{2}-\d{2}T\d{2}:/, camino);
  if (valor !== null && typeof valor === 'object') {
    for (const [clave, otro] of Object.entries(valor)) sinFechasConHora(otro, `${camino}.${clave}`);
  }
};
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

// Las cinco lecturas, con el año de hoy
const LECTURAS = ['/mi-espacio/resumen', '/mi-espacio/licencias', '/mi-espacio/horas-extras', `/mi-espacio/anio/${ANIO}`,
  '/mi-espacio/saldo-inicial'];

describe('sin vínculo', () => {
  for (const ruta of LECTURAS) {
    it(`el lector sin vínculo recibe 200 con modalidad null y el mensaje en GET ${ruta}`, async () => {
      const res = await api.get(ruta, como('lector'));
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.success, true);
      assert.equal(res.body.data.modalidad, null);
      assert.equal(res.body.data.mensaje, MENSAJES_MI_ESPACIO.sinModalidad);
    });
  }
});

describe('lo que llega de la base (Review Focus 2)', () => {
  it('los DECIMAL salen como números, los TIME como HH:MM y las fechas como AAAA-MM-DD', async () => {
    await conArranque('adminA', hoy);
    await conAnio('adminA', ANIO, 20);
    await conSaldo('adminA', 'franquicias', ANIO, '8.0');
    const franquicia = await conLicencia('adminA', { tipo: 'franquicia', desde: q(1), horas: '7.5' });
    await conHorasExtras('adminA', { fecha: q(2), desde: '19:00:00', hasta: '22:00:00' });

    const lista = await api.get(`/mi-espacio/licencias?anio=${ANIO_Q}`, como('adminA'));
    assert.equal(lista.status, 200, JSON.stringify(lista.body));
    assert.equal(lista.body.data.anio, ANIO_Q);
    const [fila] = lista.body.data.licencias;
    assert.equal(fila.id, franquicia);
    assert.strictEqual(fila.horas, 7.5);
    assert.equal(fila.cantidad_texto, '7,5 horas');
    assert.deepEqual([fila.desde, fila.hasta], [q(1), q(1)]);

    const tabla = await api.get(`/mi-espacio/horas-extras?anio=${ANIO_Q}`, como('adminA'));
    assert.equal(tabla.status, 200, JSON.stringify(tabla.body));
    const [extra] = tabla.body.data.dias_por_mes[q(2).slice(0, 7)];
    assert.equal(extra.horario, '19:00 a 22:00');
    assert.equal(extra.horas_texto, '3 horas');
    assert.equal(extra.fecha, q(2));

    const saldo = await api.get('/mi-espacio/saldo-inicial', como('adminA'));
    assert.equal(saldo.status, 200, JSON.stringify(saldo.body));
    assert.equal(saldo.body.data.arranque, hoy);
    assert.strictEqual(saldo.body.data.campos.find(campo => campo.clave === 'franquicias').valor, 8);

    // Las 42 horas de franquicia del año, menos las 8 del saldo y las 7,5 de la franquicia si es de este año
    const resumen = await api.get('/mi-espacio/resumen', como('adminA'));
    assert.equal(resumen.status, 200, JSON.stringify(resumen.body));
    const tanque = resumen.body.data.tanques.otros.find(otro => otro.clave === 'franquicia');
    assert.strictEqual(tanque.valor, ANIO_Q === ANIO ? 26.5 : 34);

    for (const res of [lista, tabla, saldo, resumen]) sinFechasConHora(res.body.data);
    for (const licencia of lista.body.data.licencias) assert.match(licencia.desde, FECHA);
  });
});

describe('lo que llega de la base: las salidas de la planilla (spec 2026-10-27-mi-espacio-horas, 6 y 7)', () => {
  it('una salida sin entrada llega como { entrada: null, salida: HH:MM }, la fecha como AAAA-MM-DD, y la dada de baja no llega',
    async () => {
      // Cargadas fuera de orden: salen por fecha, no por id
      const conEntrada = await conSalida('editor', { fecha: q(5), entrada: '09:21:00', salida: '12:10:00', nota: 'Inventario' });
      const id = await conSalida('editor', { fecha: q(1), salida: '16:46:00' });
      await conSalida('editor', { fecha: q(2), entrada: '08:00:00', salida: '17:00:00', activo: 0 });

      const estado = (await datos.estadosDe([usuarios.editor.id])).get(usuarios.editor.id);
      // Los ids, números; la nota que falta, null; sin tildar, al_mes_anterior en false
      assert.deepEqual(estado.salidas, [
        { id, fecha: q(1), entrada: null, salida: '16:46', nota: null, al_mes_anterior: false },
        { id: conEntrada, fecha: q(5), entrada: '09:21', salida: '12:10', nota: 'Inventario', al_mes_anterior: false }
      ]);
      for (const fila of estado.salidas) {
        assert.strictEqual(typeof fila.id, 'number');
        assert.match(fila.fecha, FECHA);
      }
      sinFechasConHora(estado.salidas, 'salidas');
    });

  // El tilde «Sumar a {mes anterior}» (spec 2026-10-30-mi-espacio-horas-mes-anterior, 8): un tinyint en la base, un booleano
  // en el estado (las reglas leen solo el `true` literal)
  it('al_mes_anterior llega como booleano: true en una salida guardada con 1, false en una con 0', async () => {
    const tildada = await conSalida('editor', { fecha: q(1), salida: '16:20:00', al_mes_anterior: 1 });
    const sinTildar = await conSalida('editor', { fecha: q(2), salida: '15:50:00', al_mes_anterior: 0 });
    for (const estado of [
      (await datos.estadosDe([usuarios.editor.id])).get(usuarios.editor.id), await datos.estadoDe(usuarios.editor.id)
    ]) {
      assert.deepEqual(estado.salidas.map(fila => [fila.id, fila.al_mes_anterior]), [[tildada, true], [sinTildar, false]]);
      for (const fila of estado.salidas) assert.strictEqual(typeof fila.al_mes_anterior, 'boolean');
    }
  });
});

describe('lo ajeno no se ve', () => {
  it('las licencias y las horas extras de adminB no aparecen en las de adminA', async () => {
    const propia = await conLicencia('adminA', { tipo: 'medica', desde: q(0), hasta: q(1) });
    await conLicencia('adminB', { tipo: 'medica', desde: q(2), hasta: q(3) });
    await conLicencia('adminB', { tipo: 'familiar', desde: q(7) });
    await conHorasExtras('adminB', { fecha: q(2), desde: '19:00:00', hasta: '22:00:00' });

    const lista = await api.get(`/mi-espacio/licencias?anio=${ANIO_Q}`, como('adminA'));
    assert.equal(lista.status, 200, JSON.stringify(lista.body));
    assert.deepEqual(lista.body.data.licencias.map(fila => fila.id), [propia]);

    const tabla = await api.get(`/mi-espacio/horas-extras?anio=${ANIO_Q}`, como('adminA'));
    assert.equal(tabla.status, 200, JSON.stringify(tabla.body));
    assert.deepEqual(tabla.body.data.dias_por_mes, {});

    // Y adminB ve las suyas
    const deB = await api.get(`/mi-espacio/licencias?anio=${ANIO_Q}`, como('adminB'));
    assert.equal(deB.body.data.licencias.length, 2);
  });

  it('una licencia dada de baja no aparece', async () => {
    await conLicencia('adminA', { tipo: 'medica', desde: q(0), activo: 0 });
    const lista = await api.get(`/mi-espacio/licencias?anio=${ANIO_Q}`, como('adminA'));
    assert.deepEqual(lista.body.data.licencias, []);
  });

  it('los años y el saldo inicial de adminB no cambian lo que lee adminA en /saldo-inicial y /anio', async () => {
    await conArranque('adminA', `${ANIO}-01-15`);
    await conAnio('adminA', ANIO, 20);
    await conSaldo('adminA', 'vacaciones', ANIO - 1, '4.0');
    const leer = async () => {
      const lecturas = [];
      for (const ruta of ['/mi-espacio/saldo-inicial', `/mi-espacio/anio/${ANIO}`, `/mi-espacio/anio/${ANIO + 1}`,
        `/mi-espacio/anio/${ANIO - 1}`]) {
        const res = await api.get(ruta, como('adminA'));
        assert.equal(res.status, 200, `${ruta} ${JSON.stringify(res.body)}`);
        lecturas.push(res.body.data);
      }
      return lecturas;
    };
    const antes = await leer();

    // adminB con otro arranque, otros días y estudios (también de un año anterior, que adminA heredaría) y otros saldos
    await conArranque('adminB', `${ANIO}-03-02`);
    await conAnio('adminB', ANIO - 1, 30, 'universitario');
    await conAnio('adminB', ANIO, 25, 'secundario');
    await conAnio('adminB', ANIO + 1, 10);
    for (const [concepto, anio, cantidad] of [['vacaciones', ANIO - 1, '12.0'], ['vacaciones', ANIO - 2, '3.0'],
      ['franquicias', ANIO, '8.0'], ['medica', ANIO, '5.0'], ['familiar', ANIO, '2.0'], ['estudios', ANIO, '1.0']]) {
      await conSaldo('adminB', concepto, anio, cantidad);
    }
    const despues = await leer();
    assert.deepEqual(despues, antes);

    const [saldo, delAnio, siguiente, anterior] = despues;
    assert.equal(saldo.arranque, `${ANIO}-01-15`);
    assert.deepEqual(saldo.campos.filter(campo => campo.valor !== null).map(campo => [campo.clave, campo.valor]),
      [[`vacaciones-${ANIO - 1}`, 4]]);
    assert.deepEqual([delAnio.dias_vacaciones, delAnio.estudios, delAnio.heredado], [20, null, false]);
    assert.deepEqual([siguiente.dias_vacaciones, siguiente.heredado], [20, true]);
    assert.deepEqual([anterior.dias_vacaciones, anterior.estudios, anterior.texto_mitades], [null, null, null]);
  });
});

describe('el saldo inicial', () => {
  it('sin arranque, los campos se arman con hoy y sin valores', async () => {
    await conAnio('adminA', ANIO, 20, 'secundario');
    const res = await api.get('/mi-espacio/saldo-inicial', como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const esperados = camposDelSaldoInicial({
      modalidad: 'planta', arranque: hoy, anios: [{ anio: ANIO, dias_vacaciones: 20, estudios: 'secundario' }]
    });
    assert.ok(esperados.some(campo => campo.clave === 'estudios'));
    assert.deepEqual(res.body.data, {
      arranque: null, modalidad: 'planta', campos: esperados.map(campo => ({ ...campo, valor: null }))
    });
  });

  it('con arranque, cada campo trae lo guardado, en contrato con las horas no utilizadas', async () => {
    const arranque = `${ANIO}-01-15`;
    await conArranque('editor', arranque);
    await conSaldo('editor', 'vacaciones', ANIO - 1, '12.0');
    await conSaldo('editor', 'horas_no_utilizadas', ANIO, '2.5');
    const res = await api.get('/mi-espacio/saldo-inicial', como('editor'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.deepEqual([data.arranque, data.modalidad], [arranque, 'contrato']);
    const valores = Object.fromEntries(data.campos.map(campo => [campo.clave, campo.valor]));
    assert.deepEqual(valores, {
      [`vacaciones-${ANIO - 2}`]: null, [`vacaciones-${ANIO - 1}`]: 12, medica: null, familiar: null, horas_no_utilizadas: 2.5
    });
  });
});

describe('el año', () => {
  const TEXTO_CON_20 = (anio) => `Se habilitan en dos mitades: 10 el 1/7/${anio} y 10 el 1/1/${anio + 1} (con 15, 8 y 7; con 25, `
    + '13 y 12). Cada licencia vence el 31/12 de dos años después.';
  // Un texto por cada valor de DIAS_VACACIONES, para que el modal muestre el del botón elegido sin recalcular. Con el arranque
  // de la persona o, sin arranque, con hoy, como los campos del saldo inicial (spec 2026-10-28-mi-espacio-vacaciones-en-la-carga,
  // 3.8)
  const textosDelAnio = (anio, arranque = hoy) =>
    Object.fromEntries(DIAS_VACACIONES.map(dias => [String(dias), textoDeLasMitades(anio, dias, { arranque })]));

  it('los días y los estudios del año, con las mitades', async () => {
    // Con el arranque antes del 1/7, el texto de siempre
    await conArranque('adminA', '2026-03-10');
    await conAnio('adminA', 2026, 20, 'universitario');
    const res = await api.get('/mi-espacio/anio/2026', como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.data, {
      anio: 2026, dias_vacaciones: 20, estudios: 'universitario', heredado: false, horas_franquicia: 42,
      texto_mitades: 'Se habilitan en dos mitades: 10 el 1/7/2026 y 10 el 1/1/2027 (con 15, 8 y 7; con 25, 13 y 12). Cada '
        + 'licencia vence el 31/12 de dos años después.',
      textos_mitades: textosDelAnio(2026, '2026-03-10')
    });
    assert.deepEqual(Object.keys(res.body.data.textos_mitades), ['10', '15', '20', '25', '30']);
    assert.equal(res.body.data.textos_mitades['20'], res.body.data.texto_mitades);
    assert.match(res.body.data.textos_mitades['25'], /^Se habilitan en dos mitades: 13 el 1\/7\/2026 y 12 el 1\/1\/2027 \(/);
  });

  it('sin los de ese año, los del anterior más cercano, heredados; con un número impar, la primera mitad es la mayor', async () => {
    await conAnio('adminA', 2024, 15, 'secundario');
    await conAnio('adminA', 2025, 20);
    const res = await api.get('/mi-espacio/anio/2027', como('adminA'));
    assert.deepEqual(res.body.data, {
      anio: 2027, dias_vacaciones: 20, estudios: null, heredado: true, horas_franquicia: 42,
      texto_mitades: TEXTO_CON_20(2027), textos_mitades: textosDelAnio(2027)
    });
    const impar = await api.get('/mi-espacio/anio/2024', como('adminA'));
    assert.equal(impar.body.data.heredado, false);
    assert.match(impar.body.data.texto_mitades, /^Se habilitan en dos mitades: 8 el 1\/7\/2024 y 7 el 1\/1\/2025 \(/);
  });

  it('sin ningún año elegido, sin días, estudios ni texto de las mitades, pero con el de cada botón', async () => {
    const res = await api.get(`/mi-espacio/anio/${ANIO}`, como('adminA'));
    assert.deepEqual(res.body.data, {
      anio: ANIO, dias_vacaciones: null, estudios: null, heredado: false, horas_franquicia: 42, texto_mitades: null,
      textos_mitades: textosDelAnio(ANIO)
    });
    // Sin arranque, con hoy: desde el 1/7, la primera mitad de este año es lo que se pone en «De la AAAA»
    assert.equal(res.body.data.textos_mitades['20'], hoy >= `${ANIO}-07-01`
      ? `La primera mitad es lo que pongas en «De la ${ANIO}», más abajo. El 1/1/${ANIO + 1} se habilitan 10.`
      : TEXTO_CON_20(ANIO));
  });

  // En el año del arranque, con el arranque desde el 1/7, la primera mitad es el saldo que se escribe en «De la AAAA» (spec
  // 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.8): el texto lo dice sin número; los demás años, como siempre
  it('en el año del arranque, desde el 1/7, la primera mitad es lo que se pone en «De la AAAA»', async () => {
    await conArranque('adminA', '2026-10-27');
    await conAnio('adminA', 2026, 15);
    const res = await api.get('/mi-espacio/anio/2026', como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.texto_mitades,
      'La primera mitad es lo que pongas en «De la 2026», más abajo. El 1/1/2027 se habilitan 7.');
    assert.deepEqual(res.body.data.textos_mitades, textosDelAnio(2026, '2026-10-27'));
    assert.equal(res.body.data.textos_mitades['20'],
      'La primera mitad es lo que pongas en «De la 2026», más abajo. El 1/1/2027 se habilitan 10.');
    const siguiente = await api.get('/mi-espacio/anio/2027', como('adminA'));
    assert.equal(siguiente.body.data.textos_mitades['20'], TEXTO_CON_20(2027));
  });

  // Las horas de franquicia del año pedido (spec 2026-12-18-planta-transitoria): las de su fila, sin heredar; sin fila o con
  // NULL, 42. Siempre un número, en cualquier modalidad
  it('horas_franquicia: la de la fila del año pedido; sin fila o con NULL, 42; el año siguiente no la hereda', async () => {
    const horasDel = async (clave, anio) => {
      const res = await api.get(`/mi-espacio/anio/${anio}`, como(clave));
      assert.equal(res.status, 200, JSON.stringify(res.body));
      return res.body.data;
    };
    // Sin fila
    assert.equal((await horasDel('adminA', ANIO)).horas_franquicia, 42);
    // Con la fila en NULL
    await conAnio('adminA', ANIO, 20);
    assert.equal((await horasDel('adminA', ANIO)).horas_franquicia, 42);
    // Con 21
    await conAnio('adminB', ANIO, 20, null, 21);
    const delAnio = await horasDel('adminB', ANIO);
    assert.deepEqual([delAnio.horas_franquicia, delAnio.heredado], [21, false]);
    // El año siguiente, sin fila: los días se heredan, las horas no
    const siguiente = await horasDel('adminB', ANIO + 1);
    assert.deepEqual([siguiente.dias_vacaciones, siguiente.heredado, siguiente.horas_franquicia], [20, true, 42]);
    // En contrato también llega, con la de su fila
    await conAnio('editor', ANIO, 20, null, 30);
    assert.equal((await horasDel('editor', ANIO)).horas_franquicia, 30);
  });
});

describe('el Resumen', () => {
  it('sin arranque, pide «Mis vacaciones y saldos»', async () => {
    const res = await api.get('/mi-espacio/resumen', como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.deepEqual(data.modalidad, { clave: 'planta', texto: 'Planta permanente' });
    assert.equal(data.mensaje, MENSAJES_MI_ESPACIO.sinArranque);
    assert.equal(data.abrir_saldos, true);
    assert.deepEqual(data.persona, { nombre: 'Laura Gómez', ve_companeros: true, audita: true, es_superadmin: false });
  });

  // Spec 2026-11-04-mi-espacio-sin-saldos, 4 y 5: la bienvenida y los avisos son datos; el servidor sigue frenando las cargas
  it('sin arranque, la bienvenida y los avisos de las dos pestañas, y una carga sigue frenada', async () => {
    const resumen = await api.get('/mi-espacio/resumen', como('adminA'));
    assert.equal(resumen.body.data.sin_saldos.saludo, 'Hola, Laura');
    const licencias = await api.get('/mi-espacio/licencias', como('adminA'));
    assert.deepEqual(licencias.body.data.sin_saldos, { texto: 'Para usar Licencias, primero tenés que cargar tus saldos.' });
    const horas = await api.get('/mi-espacio/horas-extras', como('adminA'));
    assert.deepEqual(horas.body.data.sin_saldos, { texto: 'Para usar Horas extras, primero tenés que cargar tus saldos.' });
    const carga = await api.post('/mi-espacio/licencias', { tipo: 'medica', desde: '2027-03-01', hasta: '2027-03-01' }, como('adminA'));
    assert.equal(carga.status, 400);
    assert.deepEqual(carga.body, rechazo(MENSAJES_MI_ESPACIO.sinArranque, null));
  });

  it('con arranque, los tanques; «Hoy y mañana», sin ausentes y con el próximo feriado de la tabla', async () => {
    await conArranque('editor', hoy);
    await conAnio('editor', ANIO, 20);
    // El primer día hábil después de hoy es feriado de la tabla; si antes hay un fijo de lunes a viernes, el próximo es ese
    let proximo = sumarDias(hoy, 1);
    const esFijo = (fecha) => FERIADOS_FIJOS.includes(fecha.slice(5));
    const esFinDeSemana = (fecha) => [0, 6].includes(new Date(`${fecha}T12:00:00Z`).getUTCDay());
    while (esFinDeSemana(proximo)) proximo = sumarDias(proximo, 1);
    const deLaTabla = !esFijo(proximo);
    if (deLaTabla) await conFeriado({ fecha: proximo, nombre: 'Feriado de prueba' });

    const res = await api.get('/mi-espacio/resumen', como('editor'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { data } = res.body;
    assert.deepEqual(data.modalidad, { clave: 'contrato', texto: 'Contrato' });
    assert.equal(data.mensaje, null);
    assert.equal(data.anio, ANIO);
    assert.ok(data.tanques.vacaciones);
    assert.deepEqual(data.tanques.otros.map(otro => otro.clave), ['horas_a_favor', 'medica', 'familiar']);
    assert.deepEqual(data.hoy_y_manana.ausentes_hoy, []);
    assert.deepEqual(data.hoy_y_manana.ausentes_manana, []);
    assert.equal(data.hoy_y_manana.proximo_feriado.fecha, proximo);
    if (deLaTabla) assert.equal(data.hoy_y_manana.proximo_feriado.nombre, 'Feriado de prueba');
  });
});

describe('el año pedido', () => {
  for (const anio of ['abc', '1999', '2101', '2026.5', ' 2026']) {
    it(`?anio=${anio} da 400 en anio`, async () => {
      for (const ruta of ['/mi-espacio/licencias', '/mi-espacio/horas-extras']) {
        const res = await api.get(`${ruta}?anio=${encodeURIComponent(anio)}`, como('adminA'));
        assert.equal(res.status, 400, ruta);
        assert.deepEqual(res.body, { success: false, error: MENSAJES_MI_ESPACIO.anio, campo: 'anio' }, ruta);
      }
    });
  }

  it('/anio/abc y /anio/1999 dan 400 en anio, también sin vínculo', async () => {
    for (const [anio, clave] of [['abc', 'adminA'], ['1999', 'adminA'], ['abc', 'lector']]) {
      const res = await api.get(`/mi-espacio/anio/${anio}`, como(clave));
      assert.equal(res.status, 400, `${anio} ${clave}`);
      assert.equal(res.body.campo, 'anio');
      assert.equal(res.body.error, MENSAJES_MI_ESPACIO.anio);
    }
  });

  it('los bordes, 2000 y 2100, sirven', async () => {
    for (const anio of [2000, 2100]) {
      const res = await api.get(`/mi-espacio/licencias?anio=${anio}`, como('adminA'));
      assert.equal(res.status, 200, String(anio));
      assert.equal(res.body.data.anio, anio);
    }
  });
});

// Las licencias de una persona como quedaron en la base, también las dadas de baja
const guardadasDe = (clave) => query(
  `SELECT id, tipo, DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta, horas, mostrar, nota,
     activo
   FROM mi_espacio_licencias WHERE usuario_id = ? ORDER BY id`,
  [usuarios[clave].id]
);
// Lo mínimo para cargar: el arranque y los días del año (sin arranque, toda carga da sinArranque)
const listoParaCargar = async (clave, arranque = hoy) => {
  await conArranque(clave, arranque);
  await conAnio(clave, Number(arranque.slice(0, 4)), 20);
};
const rechazo = (error, campo) => ({ success: false, error, campo });
const NO_ENCONTRADA = { success: false, error: MENSAJES_MI_ESPACIO.noEncontrada };

describe('cargar una licencia', () => {
  it('alta y lista: la médica de adminA queda en GET /licencias, con sus días hábiles', async () => {
    await listoParaCargar('adminA');
    const res = await api.post('/mi-espacio/licencias', { tipo: 'medica', desde: q(0), hasta: q(2), nota: '  Turno  ' },
      como('adminA'));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual(Object.keys(res.body).sort(), ['data', 'message', 'success']);
    assert.equal(res.body.success, true);
    assert.equal(res.body.message, 'Licencia cargada.');
    const { id } = res.body.data;
    assert.ok(Number.isInteger(id) && id > 0);

    const lista = await api.get(`/mi-espacio/licencias?anio=${ANIO_Q}`, como('adminA'));
    assert.equal(lista.status, 200, JSON.stringify(lista.body));
    const [fila] = lista.body.data.licencias;
    assert.deepEqual([fila.id, fila.tipo, fila.desde, fila.hasta, fila.nota], [id, 'medica', q(0), q(2), 'Turno']);
    assert.equal(fila.cantidad_texto, '3 días hábiles');

    const [guardada] = await guardadasDe('adminA');
    assert.deepEqual({ ...guardada, mostrar: Number(guardada.mostrar), activo: Number(guardada.activo) },
      { id, tipo: 'medica', desde: q(0), hasta: q(2), horas: null, mostrar: 1, nota: 'Turno', activo: 1 });
  });

  it('una franquicia guarda sus horas; un día de un solo día toma el desde como hasta', async () => {
    await listoParaCargar('adminA');
    const res = await api.post('/mi-espacio/licencias', { tipo: 'franquicia', desde: q(1), horas: 3 }, como('adminA'));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const [guardada] = await guardadasDe('adminA');
    assert.deepEqual([guardada.desde, guardada.hasta, Number(guardada.horas)], [q(1), q(1), 3]);
  });

  it('cada 400 con su campo, y ninguna fila guardada', async () => {
    await listoParaCargar('adminA');
    const casos = [
      [{ tipo: 'otro', desde: q(0), hasta: q(0) }, rechazo(MENSAJES_MI_ESPACIO.tipo, 'tipo')],
      [{ tipo: 'medica', desde: '2026-02-30', hasta: q(0) }, rechazo(MENSAJES_MI_ESPACIO.fecha, 'desde')],
      [{ tipo: 'medica', desde: q(5), hasta: q(6) }, rechazo(MENSAJES_MI_ESPACIO.sinDiasHabiles, 'desde')],
      [{ tipo: 'franquicia', desde: q(0), horas: 2.5 }, rechazo(MENSAJES_MI_ESPACIO.horasEnteras, 'horas')],
      [{ tipo: 'medica', desde: q(0), hasta: q(0), nota: 'x'.repeat(201) }, rechazo(MENSAJES_MI_ESPACIO.nota, 'nota')],
      // Las horas a favor no son de planta
      [{ tipo: 'horas_a_favor', desde: q(0), horas: 1 }, rechazo(MENSAJES_MI_ESPACIO.tipo, 'tipo')],
      // El uso autorizado va por la misma ruta (desde su formulario): el tipo pasa, y en planta es un franco que sale de lo no
      // utilizado previamente, que no hay
      [{ tipo: 'uso_autorizado', desde: q(0) }, rechazo(textoSinNoUtilizadas('planta', ANIO_Q, 0), 'desde')]
    ];
    for (const [cuerpo, esperado] of casos) {
      const res = await api.post('/mi-espacio/licencias', cuerpo, como('adminA'));
      assert.equal(res.status, 400, JSON.stringify(cuerpo));
      assert.deepEqual(res.body, esperado, JSON.stringify(cuerpo));
    }
    // Con 200 caracteres (contados con Array.from: un emoji es uno), sí
    const largo = await api.post('/mi-espacio/licencias',
      { tipo: 'medica', desde: q(0), hasta: q(0), nota: '😀'.repeat(200) }, como('adminA'));
    assert.equal(largo.status, 201, JSON.stringify(largo.body));
    assert.equal((await guardadasDe('adminA')).length, 1);
  });

  it('sin arranque, 400 con campo null; sin vínculo, también, con sinModalidad', async () => {
    await conAnio('adminA', ANIO, 20);
    const sinArranque = await api.post('/mi-espacio/licencias', { tipo: 'medica', desde: q(0), hasta: q(0) }, como('adminA'));
    assert.equal(sinArranque.status, 400);
    assert.deepEqual(sinArranque.body, rechazo(MENSAJES_MI_ESPACIO.sinArranque, null));

    const sinVinculo = await api.post('/mi-espacio/licencias', { tipo: 'medica', desde: q(0), hasta: q(0) }, como('lector'));
    assert.equal(sinVinculo.status, 400);
    assert.deepEqual(sinVinculo.body, rechazo(MENSAJES_MI_ESPACIO.sinModalidad, null));
    assert.equal((await guardadasDe('adminA')).length + (await guardadasDe('lector')).length, 0);
  });

  it('el tope frena una carga nueva: con 24 días de atención médica en el saldo, una de 2 días no se guarda', async () => {
    // El arranque en el año de las fechas de los tests, para que el saldo cuente en ese año
    await listoParaCargar('adminA', `${ANIO_Q}-01-01`);
    await conSaldo('adminA', 'medica', ANIO_Q, '24.0');
    const dos = await api.post('/mi-espacio/licencias', { tipo: 'medica', desde: q(0), hasta: q(1) }, como('adminA'));
    assert.equal(dos.status, 400);
    assert.deepEqual(dos.body, rechazo(textoTope('medica', ANIO_Q), 'desde'));
    assert.equal(dos.body.error, `Con esta licencia pasarías los 25 días de atención médica de ${ANIO_Q}.`);
    assert.equal((await guardadasDe('adminA')).length, 0);

    // Una de un día llega justo al tope
    const una = await api.post('/mi-espacio/licencias', { tipo: 'medica', desde: q(0), hasta: q(0) }, como('adminA'));
    assert.equal(una.status, 201, JSON.stringify(una.body));
  });

  it('una superpuesta no se guarda', async () => {
    await listoParaCargar('adminA');
    await conLicencia('adminA', { tipo: 'medica', desde: q(0), hasta: q(2) });
    const res = await api.post('/mi-espacio/licencias', { tipo: 'familiar', desde: q(2), hasta: q(3) }, como('adminA'));
    assert.equal(res.status, 400);
    assert.deepEqual(res.body, rechazo(textoSuperpuesta(q(2)), 'desde'));
    assert.equal((await guardadasDe('adminA')).length, 1);
    // La de otra persona no choca
    await listoParaCargar('adminB');
    const deB = await api.post('/mi-espacio/licencias', { tipo: 'familiar', desde: q(2), hasta: q(3) }, como('adminB'));
    assert.equal(deB.status, 201, JSON.stringify(deB.body));
  });

  it('dos POST simultáneos que se superponen guardan uno solo (Review Focus 3)', async () => {
    await listoParaCargar('adminA');
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      await query('DELETE FROM mi_espacio_licencias');
      const cuerpos = [
        { tipo: 'medica', desde: q(0), hasta: q(2) },
        { tipo: 'medica', desde: q(0), hasta: q(2) },
        { tipo: 'familiar', desde: q(1), hasta: q(3) }
      ];
      const respuestas = await Promise.all(cuerpos.map(cuerpo => api.post('/mi-espacio/licencias', cuerpo, como('adminA'))));
      const estados = respuestas.map(res => res.status).sort();
      assert.deepEqual(estados, [201, 400, 400], JSON.stringify(respuestas.map(res => res.body)));
      for (const res of respuestas.filter(otra => otra.status === 400)) {
        assert.equal(res.body.campo, 'desde');
        assert.match(res.body.error, /^Ya tenés una licencia cargada el /);
      }
      assert.equal((await guardadasDe('adminA')).length, 1, `vuelta ${vuelta}`);
    }
  });

  it('lo anterior al arranque se guarda y no descuenta', async () => {
    await listoParaCargar('adminA', q(7));
    const tanqueMedico = async () => {
      const res = await api.get('/mi-espacio/resumen', como('adminA'));
      assert.equal(res.status, 200, JSON.stringify(res.body));
      return res.body.data.tanques.otros.find(otro => otro.clave === 'medica').valor;
    };
    const antes = await tanqueMedico();
    assert.equal(antes, 25);

    const res = await api.post('/mi-espacio/licencias', { tipo: 'medica', desde: q(0), hasta: q(0) }, como('adminA'));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(await tanqueMedico(), 25);
    const lista = await api.get(`/mi-espacio/licencias?anio=${ANIO_Q}`, como('adminA'));
    const [fila] = lista.body.data.licencias;
    assert.deepEqual([fila.id, fila.antes_del_arranque], [res.body.data.id, true]);

    // Desde el arranque, sí descuenta (en el tanque del año de hoy, si las fechas de los tests son de este año)
    const desde = await api.post('/mi-espacio/licencias', { tipo: 'medica', desde: q(7), hasta: q(7) }, como('adminA'));
    assert.equal(desde.status, 201, JSON.stringify(desde.body));
    assert.equal(await tanqueMedico(), ANIO_Q === ANIO ? 24 : 25);
  });

  it('un error inesperado al guardar: 500 con su mensaje, y en la consola solo la pila (ni el tipo ni la nota)', async () => {
    // mysql2 le agrega al error la consulta armada con sus valores: el tipo y la nota de la licencia no pueden ir al log
    await listoParaCargar('colab');
    await query('DROP TRIGGER IF EXISTS falla_simulada_mi_espacio');
    await query(`CREATE TRIGGER falla_simulada_mi_espacio BEFORE INSERT ON mi_espacio_licencias FOR EACH ROW
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Falla simulada'`);
    const log = mock.method(console, 'error', () => {});
    const respuesta = { status(codigo) { this.codigo = codigo; return this; }, json(cuerpo) { this.cuerpo = cuerpo; } };
    try {
      const pedido = {
        user: { userId: usuarios.colab.id }, body: { tipo: 'medica', desde: q(0), hasta: q(1), nota: 'Turno con el cardiólogo' }
      };
      await controlador.cargarLicenciaMia(pedido, respuesta);
    } finally {
      log.mock.restore();
      await query('DROP TRIGGER IF EXISTS falla_simulada_mi_espacio');
    }
    assert.equal(respuesta.codigo, 500);
    assert.deepEqual(respuesta.cuerpo, { success: false, error: 'Error al cargar la licencia' });
    assert.equal(log.mock.callCount(), 1);
    const [mensaje, detalle] = log.mock.calls[0].arguments;
    assert.equal(mensaje, 'Error al cargar la licencia:');
    assert.equal(typeof detalle, 'string');
    assert.match(detalle, /Falla simulada/);
    assert.ok(!/cardi[oó]logo|medica|INSERT/i.test(detalle), detalle);
    assert.deepEqual(await query('SELECT id FROM mi_espacio_licencias WHERE usuario_id = ?', [usuarios.colab.id]), []);
  });
});

// La planta transitoria (spec 2026-12-18-planta-transitoria): en Mi espacio es planta, con su propio texto
describe('la planta transitoria', () => {
  it('el Resumen dice «Planta transitoria» con la modalidad planta, y una franquicia se carga como en la planta permanente', async () => {
    await query('UPDATE usuarios SET vinculo = ? WHERE id = ?', ['planta_transitoria', usuarios.adminB.id]);
    try {
      const resumen = await api.get('/mi-espacio/resumen', como('adminB'));
      assert.equal(resumen.status, 200, JSON.stringify(resumen.body));
      assert.deepEqual(resumen.body.data.modalidad, { clave: 'planta', texto: 'Planta transitoria' });
      await listoParaCargar('adminB');
      const res = await api.post('/mi-espacio/licencias', { tipo: 'franquicia', desde: q(1), horas: 3 }, como('adminB'));
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.deepEqual((await guardadasDe('adminB')).map(fila => [fila.tipo, Number(fila.horas)]), [['franquicia', 3]]);
    } finally {
      await query('UPDATE usuarios SET vinculo = ? WHERE id = ?', [PERSONAS.adminB[2], usuarios.adminB.id]);
    }
  });
});

describe('mostrar a mis compañeros', () => {
  it('administración guarda lo que eligió: con false, 0; sin el campo, 1', async () => {
    await listoParaCargar('editor');
    const no = await api.post('/mi-espacio/licencias', { tipo: 'medica', desde: q(0), hasta: q(0), mostrar: false },
      como('editor'));
    const si = await api.post('/mi-espacio/licencias', { tipo: 'medica', desde: q(1), hasta: q(1) }, como('editor'));
    assert.deepEqual([no.status, si.status], [201, 201]);
    assert.deepEqual((await guardadasDe('editor')).map(fila => Number(fila.mostrar)), [0, 1]);
  });

  it('el lector no guarda mostrar: su licencia queda con 0, también al corregirla; el colaborador, igual', async () => {
    await query('UPDATE usuarios SET vinculo = ? WHERE id = ?', ['contrato', usuarios.lector.id]);
    try {
      await listoParaCargar('lector');
      const res = await api.post('/mi-espacio/licencias', { tipo: 'medica', desde: q(0), hasta: q(0), mostrar: true },
        como('lector'));
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const corregida = await api.put(`/mi-espacio/licencias/${res.body.data.id}`,
        { tipo: 'medica', desde: q(0), hasta: q(1), mostrar: 1 }, como('lector'));
      assert.equal(corregida.status, 200, JSON.stringify(corregida.body));
      assert.deepEqual((await guardadasDe('lector')).map(fila => [fila.hasta, Number(fila.mostrar)]), [[q(1), 0]]);
    } finally {
      await query('UPDATE usuarios SET vinculo = NULL WHERE id = ?', [usuarios.lector.id]);
    }

    await listoParaCargar('colab');
    const deColab = await api.post('/mi-espacio/licencias', { tipo: 'medica', desde: q(0), hasta: q(0) }, como('colab'));
    assert.equal(deColab.status, 201, JSON.stringify(deColab.body));
    assert.deepEqual((await guardadasDe('colab')).map(fila => Number(fila.mostrar)), [0]);
  });
});

describe('el cálculo previo', () => {
  // Lo que el cálculo de unas vacaciones dice que se habilita después de hoy y hasta su «Hasta» (spec
  // 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.1), en las de este describe, que no tocan la licencia del año: con los 20
  // días por año de `listoParaCargar`, sus mitades son de 10, el 1/7 (si todavía no llegó: si no, la primera mitad es el saldo
  // del arranque) y el 1/1 del año siguiente. Sin ninguna en el medio, ''
  const habilitacionesHasta = (hasta) => {
    const fechas = [`${ANIO}-07-01`, `${ANIO + 1}-01-01`].filter((fecha) => hoy < fecha && fecha <= hasta);
    const sinCeros = (fecha) => `${Number(fecha.slice(8, 10))}/${Number(fecha.slice(5, 7))}/${fecha.slice(0, 4)}`;
    if (fechas.length === 0) return '';
    const despues = fechas.length > 1 ? ` y el ${sinCeros(fechas[1])}, 10 de la ${ANIO}` : '';
    return ` El ${sinCeros(fechas[0])} se habilitan 10 más de la ${ANIO}${despues}.`;
  };

  it('el cálculo no guarda: unas vacaciones dan de qué licencia salen y lo que queda', async () => {
    await listoParaCargar('adminA');
    await conSaldo('adminA', 'vacaciones', ANIO - 1, '10.0');
    const res = await api.post('/mi-espacio/licencias/calculo', { tipo: 'vacaciones', desde: q(0), hasta: q(4) },
      como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(Object.keys(res.body).sort(), ['data', 'success']);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.error, null);
    const { vista } = res.body.data;
    assert.equal(vista.dias_habiles, 5);
    assert.equal(vista.texto_dias, '5 días hábiles');
    assert.equal(vista.texto_reparto, `Salen de la licencia ${ANIO - 1}, la más vieja. Te quedan 5 días, todos de la `
      + `${ANIO - 1}.${habilitacionesHasta(q(4))}`);
    assert.equal(vista.antes_del_arranque, false);
    assert.equal((await guardadasDe('adminA')).length, 0);
  });

  it('unas vacaciones desde el último día hábil del año siguen en enero con la licencia que vence ese año (spec '
    + '2026-10-27-mi-espacio-dias-de-vacaciones)', async (t) => {
    // 5 días hábiles, 1 en diciembre y 4 en enero (sin feriados de la tabla: el beforeEach la vacía). La más vieja vence el
    // 31/12 y se empezó a usar ese año: da sus 3 días, también los de enero, y los otros 2 salen de la siguiente
    const desde = diaHabilAnterior(`${ANIO + 1}-01-01`);
    // Después del último día hábil del año (un 30 o 31/12 de fin de semana, como en 2028), ese día sería anterior al arranque,
    // que es hoy, y no descontaría
    if (desde < hoy) return t.skip('hoy es posterior al último día hábil del año');
    await listoParaCargar('adminA');
    await conSaldo('adminA', 'vacaciones', ANIO - 2, '3.0');
    await conSaldo('adminA', 'vacaciones', ANIO - 1, '10.0');
    let hasta = proximoDiaHabil(`${ANIO + 1}-01-01`);
    for (let n = 1; n < 4; n++) hasta = proximoDiaHabil(sumarDias(hasta, 1));
    const res = await api.post('/mi-espacio/licencias/calculo', { tipo: 'vacaciones', desde, hasta }, como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.error, null);
    assert.equal(res.body.data.vista.dias_habiles, 5);
    // Cruza el 1/1: la segunda mitad de la licencia del año, que esta carga no usa, se nombra (spec
    // 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.1)
    assert.equal(res.body.data.vista.texto_reparto, `Salen de las licencias ${ANIO - 2} (3 días) y ${ANIO - 1} (2 días), las `
      + `más viejas. Te quedan 8 días, todos de la ${ANIO - 1}.${habilitacionesHasta(hasta)}`);
    assert.ok(res.body.data.vista.texto_reparto.includes(`1/1/${ANIO + 1}`));
  });

  it('con un error, 200 y el error en data, con su campo', async () => {
    await listoParaCargar('adminA');
    const res = await api.post('/mi-espacio/licencias/calculo', { tipo: 'otro', desde: q(0) }, como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, {
      success: true, data: { error: { campo: 'tipo', mensaje: MENSAJES_MI_ESPACIO.tipo }, vista: null, paso: null }
    });
    const sinArranque = await api.post('/mi-espacio/licencias/calculo', { tipo: 'medica', desde: q(0) }, como('adminB'));
    assert.deepEqual(sinArranque.body.data.error, { campo: null, mensaje: MENSAJES_MI_ESPACIO.sinArranque });
    // El tope: el error y lo que quedaría
    await conSaldo('adminA', 'medica', ANIO, '25.0');
    if (ANIO_Q === ANIO) {
      const tope = await api.post('/mi-espacio/licencias/calculo', { tipo: 'medica', desde: q(0), hasta: q(0) },
        como('adminA'));
      assert.deepEqual(tope.body.data.error, { campo: 'desde', mensaje: textoTope('medica', ANIO) });
      assert.equal(tope.body.data.vista.texto_dias, '1 día hábil');
    }
    assert.equal((await guardadasDe('adminA')).length, 0);
  });

  it('con el id de la que se corrige, no choca consigo misma; el de otra persona no cambia nada', async () => {
    await listoParaCargar('adminA');
    const propia = await conLicencia('adminA', { tipo: 'medica', desde: q(0), hasta: q(2) });
    const ajena = await conLicencia('adminB', { tipo: 'medica', desde: q(0), hasta: q(2) });
    const cuerpo = { tipo: 'medica', desde: q(1), hasta: q(3) };
    const conLaPropia = await api.post('/mi-espacio/licencias/calculo', { ...cuerpo, id: propia }, como('adminA'));
    assert.equal(conLaPropia.body.data.error, null);
    assert.equal(conLaPropia.body.data.vista.texto_dias, '3 días hábiles');
    for (const id of [undefined, ajena, 'abc']) {
      const res = await api.post('/mi-espacio/licencias/calculo', { ...cuerpo, id }, como('adminA'));
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual(res.body.data.error, { campo: 'desde', mensaje: textoSuperpuesta(q(1)) }, String(id));
    }
  });
});

// Lo que se ve al cargar una licencia (spec 2026-10-28-mi-espacio-vacaciones-en-la-carga), de punta a punta: el cálculo de
// «Cargar licencia» y el guardado por HTTP, con la fecha real (los casos se arman desde hoy), y el Resumen de un día fijo,
// con el controlador llamado directo (mock.timers: el servidor de prueba no tiene el reloj falso). La regla no cambia: solo lo
// que dicen el cálculo, los errores y el Resumen
describe('las vacaciones al cargar una licencia (spec 2026-10-28-mi-espacio-vacaciones-en-la-carga)', () => {
  // «1/1» o «1/7», sin ceros ni año (el de la opción del tipo); con el año, el de las oraciones del cálculo
  const diaYMesSinCeros = (fecha) => `${Number(fecha.slice(8, 10))}/${Number(fecha.slice(5, 7))}`;
  // La próxima mitad de 10 días de la licencia del año (con los 20 de `listoParaCargar`): la del 1/7 si todavía no llegó y, si
  // no, la del 1/1 del año siguiente (desde el 1/7, el arranque es hoy y la primera mitad es la del saldo, que acá es 0)
  const PROXIMA_MITAD = hoy < `${ANIO}-07-01` ? `${ANIO}-07-01` : `${ANIO + 1}-01-01`;

  it('3.1 y 3.3: el cálculo dice lo que se habilita y hasta dónde llega; con ese «Hasta» guarda y con un día más, 400 en hasta',
    async () => {
      // adminA (de planta permanente): 20 días de la licencia del año anterior y ninguno de la de dos años antes. Las 42
      // horas de franquicia del año, ya usadas: así ninguna carga le hace perder horas (los avisos de la carga quedan vacíos)
      await listoParaCargar('adminA');
      await conSaldo('adminA', 'vacaciones', ANIO - 1, '20.0');
      await conSaldo('adminA', 'franquicias', ANIO, '42.0');
      // El desde, 10 días hábiles antes de la próxima mitad (si eso ya pasó, el primer día hábil después de hoy): con 20 días,
      // la carga cruza la mitad sin quedarse sin días. Usa los 20 de la licencia del año anterior hasta su 20° día hábil, y
      // con los 10 de la mitad llega al 30°: el «Hasta» más lejano es el día antes del 31° (los sábados, domingos y feriados
      // que siguen al 30° también entran)
      let desde = PROXIMA_MITAD;
      for (let n = 0; n < 10; n++) desde = diaHabilAnterior(desde);
      if (desde <= hoy) desde = proximoDiaHabil(sumarDias(hoy, 1));
      const hasta = sumarDiasHabiles(desde, 19);
      const alcance = sumarDias(sumarDiasHabiles(desde, 30), -1);
      const unDiaMas = sumarDias(alcance, 1);
      const corridos = (fin) => diasEntre(desde, fin) + 1;

      // La opción «Vacaciones» del tipo (el Resumen): lo de hoy y lo primero que se habilita, sin el año
      const resumen = await api.get('/mi-espacio/resumen', como('adminA'));
      assert.equal(resumen.status, 200, JSON.stringify(resumen.body));
      assert.equal(resumen.body.data.tipos.find(opcion => opcion.tipo === 'vacaciones').queda_texto,
        `20 disponibles · 10 más el ${diaYMesSinCeros(PROXIMA_MITAD)}`);

      // Hasta el 20° día hábil: hoy no le queda nada, pero puede seguir con lo que se habilita después
      const calculo = await api.post('/mi-espacio/licencias/calculo', { tipo: 'vacaciones', desde, hasta }, como('adminA'));
      assert.equal(calculo.status, 200, JSON.stringify(calculo.body));
      assert.equal(calculo.body.data.error, null);
      const { vista } = calculo.body.data;
      assert.equal(vista.texto_dias, `20 días hábiles de ${corridos(hasta)} corridos`);
      assert.equal(vista.texto_reparto, `Salen de la licencia ${ANIO - 1}, la más vieja. No te quedan días disponibles hoy. `
        + `El ${diaYMesSinCeros(PROXIMA_MITAD)}/${PROXIMA_MITAD.slice(0, 4)} se habilitan 10 más de la ${ANIO}: esta licencia `
        + `puede llegar hasta el ${formatoCorto(alcance)}.`);
      assert.deepEqual(vista.avisos, []);

      // Un día más que el alcance: el error va en «Hasta» y dice hasta dónde llega; el cálculo muestra solo los días
      const mensaje = `No te alcanzan los días habilitados: esta licencia puede llegar hasta el ${formatoCorto(alcance)}.`;
      const deMas = await api.post('/mi-espacio/licencias/calculo', { tipo: 'vacaciones', desde, hasta: unDiaMas },
        como('adminA'));
      assert.equal(deMas.status, 200, JSON.stringify(deMas.body));
      assert.deepEqual(deMas.body.data.error, { campo: 'hasta', mensaje });
      assert.equal(deMas.body.data.paso, null);
      assert.equal(deMas.body.data.vista.texto_dias, `31 días hábiles de ${corridos(unDiaMas)} corridos`);
      assert.equal(deMas.body.data.vista.texto_reparto, '');
      assert.deepEqual(deMas.body.data.vista.avisos, []);
      const noGuarda = await api.post('/mi-espacio/licencias', { tipo: 'vacaciones', desde, hasta: unDiaMas }, como('adminA'));
      assert.equal(noGuarda.status, 400, JSON.stringify(noGuarda.body));
      assert.deepEqual(noGuarda.body, rechazo(mensaje, 'hasta'));
      assert.equal((await guardadasDe('adminA')).length, 0);

      // Con el alcance como «Hasta», se guarda: el número de la pantalla es exactamente el que se puede guardar
      const guarda = await api.post('/mi-espacio/licencias', { tipo: 'vacaciones', desde, hasta: alcance }, como('adminA'));
      assert.equal(guarda.status, 201, JSON.stringify(guarda.body));
      const guardadas = await guardadasDe('adminA');
      assert.deepEqual(guardadas.map(fila => [fila.id, fila.tipo, fila.desde, fila.hasta]),
        [[guarda.body.data.id, 'vacaciones', desde, alcance]]);
    });

  it('3.2: una atención médica que deja sin días libres hasta el 31/12 dice lo que hace perder, y se guarda igual',
    async (t) => {
      // Los dos últimos días hábiles del año: la médica los ocupa. Lo que queda del año antes de ellos ya está ocupado por una
      // atención médica extraordinaria (sin tope), así que sin la médica quedan dos días libres y con ella, ninguno
      const ultimo = ultimoDiaHabilHasta(`${ANIO}-12-31`);
      const anteultimo = diaHabilAnterior(ultimo);
      if (anteultimo < hoy) return t.skip('hoy es posterior al anteúltimo día hábil del año');
      await listoParaCargar('adminA');
      // 3 días de la licencia de dos años antes, que vence el 31/12 de este año, y ninguna hora de franquicia usada
      await conSaldo('adminA', 'vacaciones', ANIO - 2, '3.0');
      if (hoy < anteultimo) {
        await conLicencia('adminA', { tipo: 'medica_extraordinaria', desde: hoy, hasta: sumarDias(anteultimo, -1) });
      }
      const cuerpo = { tipo: 'medica', desde: anteultimo, hasta: `${ANIO}-12-31` };
      const corridos = diasEntre(anteultimo, `${ANIO}-12-31`) + 1;

      const calculo = await api.post('/mi-espacio/licencias/calculo', cuerpo, como('adminA'));
      assert.equal(calculo.status, 200, JSON.stringify(calculo.body));
      assert.equal(calculo.body.data.error, null);
      const { vista } = calculo.body.data;
      assert.equal(vista.texto_dias, corridos === 2 ? '2 días hábiles' : `2 días hábiles de ${corridos} corridos`);
      assert.equal(vista.queda_texto, 'Te quedan 23 de 25.');
      assert.equal(vista.texto_reparto, '');
      // La diferencia, no el total: los 3 días de vacaciones y las horas de franquicia de esos dos días (2 × 7)
      assert.deepEqual(vista.avisos, [
        `Con esta licencia perdés 3 de la ${ANIO - 2} (vencen el 31/12/${ANIO}).`,
        `Con esta licencia perdés 14 horas de franquicia (vencen el 31/12/${ANIO}).`
      ]);

      // Un aviso nunca frena: se guarda
      const res = await api.post('/mi-espacio/licencias', cuerpo, como('adminA'));
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const medica = (await guardadasDe('adminA')).find(fila => fila.id === res.body.data.id);
      assert.deepEqual([medica.tipo, medica.desde, medica.hasta], ['medica', anteultimo, `${ANIO}-12-31`]);
    });

  it('3.6: la franquicia en «Vence pronto» desde el 1/10, con su botón; las que se pierden, debajo de «Franquicias»',
    async () => {
      // adminA, con 20 horas de franquicia de 2026 usadas en el saldo inicial: le quedan 22
      await conArranque('adminA', '2026-08-03');
      await conAnio('adminA', 2026, 20);
      await conSaldo('adminA', 'franquicias', 2026, '20.0');
      // El Resumen de un momento fijo (12:00 de Argentina), del controlador
      const resumenDel = async (momento) => {
        const respuesta = { status(codigo) { this.codigo = codigo; return this; }, json(cuerpo) { this.cuerpo = cuerpo; } };
        mock.timers.enable({ apis: ['Date'], now: new Date(momento) });
        try {
          await controlador.verResumen({ user: { userId: usuarios.adminA.id, rol: 'admin' } }, respuesta);
        } finally {
          mock.timers.reset();
        }
        assert.equal(respuesta.codigo, 200, JSON.stringify(respuesta.cuerpo));
        return respuesta.cuerpo.data;
      };
      const franquicia = (data) => data.tanques.otros.find(otro => otro.clave === 'franquicia');
      const cargarFranquicia = { texto: 'Cargar franquicia', tipo: 'franquicia' };

      // El 30/09, todavía no
      const antes = await resumenDel('2026-09-30T15:00:00Z');
      assert.deepEqual(antes.vence_pronto, []);
      assert.equal(antes.marca, false);

      // El 1/10, con «Vencen el jueves 31/12, en 91 días.» y «Cargar franquicia»
      const desde = await resumenDel('2026-10-01T15:00:00Z');
      assert.deepEqual(desde.vence_pronto, [{
        fecha: '2026-12-31', dia: '31', mes: 'dic', titulo: '22 horas de franquicia',
        texto: 'Vencen el jueves 31/12, en 91 días.', accion: cargarFranquicia
      }]);
      assert.equal(desde.marca, true);
      assert.equal(franquicia(desde).perdidas_texto, '');

      // El martes 29/12 quedan tres días libres (29, 30 y 31): entran 21 horas y 1 se pierde. «Vence pronto» y el número
      // de «El resto» siguen con lo de siempre (22), y debajo, «Perdés 1 hora»
      const alFinal = await resumenDel('2026-12-29T15:00:00Z');
      assert.deepEqual(alFinal.vence_pronto, [{
        fecha: '2026-12-31', dia: '31', mes: 'dic', titulo: '21 horas de franquicia',
        texto: 'Vencen el jueves 31/12, en 2 días.', accion: cargarFranquicia
      }]);
      assert.equal(franquicia(alFinal).valor, 22);
      assert.equal(franquicia(alFinal).perdidas_texto, 'Perdés 1 hora (vence el 31/12/2026).');
    });
});

describe('corregir y borrar una licencia', () => {
  it('corregir cambia la fila y responde sin avisos', async () => {
    await listoParaCargar('adminA');
    const id = await conLicencia('adminA', { tipo: 'medica', desde: q(0), hasta: q(2), nota: 'Antes' });
    const res = await api.put(`/mi-espacio/licencias/${id}`, { tipo: 'familiar', desde: q(1), hasta: q(3), nota: 'Después' },
      como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, { success: true, data: { id }, message: 'Licencia corregida.', avisos: [] });
    const [guardada] = await guardadasDe('adminA');
    assert.deepEqual([guardada.id, guardada.tipo, guardada.desde, guardada.hasta, guardada.nota],
      [id, 'familiar', q(1), q(3), 'Después']);
  });

  it('una corrección que no cierra no cambia nada: 400 con su campo', async () => {
    await listoParaCargar('adminA');
    const id = await conLicencia('adminA', { tipo: 'medica', desde: q(0), hasta: q(2) });
    await conLicencia('adminA', { tipo: 'familiar', desde: q(7), hasta: q(8) });
    for (const [cuerpo, esperado] of [
      [{ tipo: 'otro', desde: q(0), hasta: q(2) }, rechazo(MENSAJES_MI_ESPACIO.tipo, 'tipo')],
      [{ tipo: 'medica', desde: q(0), hasta: q(7) }, rechazo(textoSuperpuesta(q(7)), 'desde')]
    ]) {
      const res = await api.put(`/mi-espacio/licencias/${id}`, cuerpo, como('adminA'));
      assert.equal(res.status, 400, JSON.stringify(cuerpo));
      assert.deepEqual(res.body, esperado);
    }
    const [guardada] = await guardadasDe('adminA');
    assert.deepEqual([guardada.tipo, guardada.desde, guardada.hasta], ['medica', q(0), q(2)]);
  });

  it('lo ajeno es 404: el PUT y el DELETE de adminA sobre una de adminB, un id que no sirve, uno que no existe y una dada de baja',
    async () => {
      await listoParaCargar('adminA');
      const ajena = await conLicencia('adminB', { tipo: 'medica', desde: q(0), hasta: q(2) });
      const dadaDeBaja = await conLicencia('adminA', { tipo: 'medica', desde: q(7), activo: 0 });
      const cuerpo = { tipo: 'familiar', desde: q(0), hasta: q(0) };
      for (const id of [ajena, 'abc', '1e3', '0', '-1', '1.5', 999999, dadaDeBaja]) {
        const corregir = await api.put(`/mi-espacio/licencias/${id}`, cuerpo, como('adminA'));
        assert.equal(corregir.status, 404, `PUT ${id}`);
        assert.deepEqual(corregir.body, NO_ENCONTRADA, `PUT ${id}`);
        const borrar = await api.delete(`/mi-espacio/licencias/${id}`, como('adminA'));
        assert.equal(borrar.status, 404, `DELETE ${id}`);
        assert.deepEqual(borrar.body, NO_ENCONTRADA, `DELETE ${id}`);
      }
      // El 404 va antes que la validación: con un cuerpo que no sirve, también
      const invalida = await api.put(`/mi-espacio/licencias/${ajena}`, { tipo: 'otro' }, como('adminA'));
      assert.equal(invalida.status, 404);
      const [deB] = await guardadasDe('adminB');
      assert.deepEqual([deB.tipo, deB.desde, deB.hasta, Number(deB.activo)], ['medica', q(0), q(2), 1]);
      assert.equal(Number((await guardadasDe('adminA'))[0].activo), 0);
    });

  it('borrar es baja lógica: la fila queda con activo = 0 y deja de verse', async () => {
    await listoParaCargar('adminA');
    const id = await conLicencia('adminA', { tipo: 'medica', desde: q(0), hasta: q(2) });
    const res = await api.delete(`/mi-espacio/licencias/${id}`, como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, { success: true, message: 'Licencia borrada.' });
    const [guardada] = await guardadasDe('adminA');
    assert.deepEqual([guardada.id, Number(guardada.activo)], [id, 0]);
    const lista = await api.get(`/mi-espacio/licencias?anio=${ANIO_Q}`, como('adminA'));
    assert.deepEqual(lista.body.data.licencias, []);
    // Ya dada de baja: 404, y sus días quedan libres
    assert.equal((await api.delete(`/mi-espacio/licencias/${id}`, como('adminA'))).status, 404);
    const otra = await api.post('/mi-espacio/licencias', { tipo: 'familiar', desde: q(0), hasta: q(2) }, como('adminA'));
    assert.equal(otra.status, 201, JSON.stringify(otra.body));
  });
});

// El paso a Configuración → Licencias (spec, sección 6): las ausencias de día entero de quien puede tener licencia pasan a
// usuarios_licencias en la misma transacción, solo con las fechas, con la persona como actor y sin el aviso al superadmin
// La firma con imagen (sin ella no se puede autorizar a nadie: autorizables) y el firmante titular de las Notas Digitales
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64');
const conFirma = (clave) => query(
  "INSERT INTO usuarios_firmas (usuario_id, nombre, cargo, imagen, mime) VALUES (?, 'Firma', 'Cargo', ?, 'image/png')",
  [usuarios[clave].id, PNG]
);
const comoTitular = (clave) => query('UPDATE notas_digitales_config SET firmante_usuario_id = ?', [usuarios[clave].id]);

describe('el paso a Configuración', () => {
  beforeEach(async () => {
    await query("DELETE FROM usuarios_auditoria WHERE accion IN ('licencia_cargada', 'licencia_editada', 'licencia_anulada')");
    await query('DELETE FROM usuarios_firmas');
    await query('UPDATE notas_digitales_config SET firmante_usuario_id = NULL');
  });

  // Para cargar vacaciones: el arranque, el año y 20 días de la licencia del año anterior
  const listoParaVacaciones = async (clave) => {
    await listoParaCargar(clave);
    await conSaldo(clave, 'vacaciones', ANIO - 1, '20.0');
  };
  // Las licencias de Configuración de una persona, y sus filas de Mi espacio con el vínculo
  const deConfiguracion = (clave) => query(
    `SELECT id, usuario_id, DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta, autorizado_id,
       autorizado_at, nota_autorizacion_id, anulada, creado_por, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at
     FROM usuarios_licencias WHERE usuario_id = ? ORDER BY desde, id`,
    [usuarios[clave].id]
  );
  const vinculosDe = (clave) => query(
    `SELECT id, tipo, DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta, licencia_oficial_id,
       oficial, sin_pasar, activo
     FROM mi_espacio_licencias WHERE usuario_id = ? ORDER BY id`,
    [usuarios[clave].id]
  );
  const vinculoDe = ({ licencia_oficial_id: oficialId, oficial, sin_pasar: sinPasar }) => [oficialId, oficial, sinPasar];
  const historialDe = (clave, accion) => query(
    'SELECT actor_id, detalle FROM usuarios_auditoria WHERE usuario_id = ? AND accion = ? ORDER BY id', [usuarios[clave].id, accion]
  );
  // Una licencia que cargó administración en Configuración
  const deAdministracion = async (clave, desde, hasta) => (await query(
    'INSERT INTO usuarios_licencias (usuario_id, desde, hasta, creado_por) VALUES (?, ?, ?, ?)',
    [usuarios[clave].id, desde, hasta, usuarios.adminB.id]
  )).insertId;
  const cargarMia = (clave, cuerpo) => api.post('/mi-espacio/licencias', cuerpo, como(clave));
  const corregirMia = (clave, id, cuerpo) => api.put(`/mi-espacio/licencias/${id}`, cuerpo, como(clave));
  const calcularMia = (clave, cuerpo) => api.post('/mi-espacio/licencias/calculo', cuerpo, como(clave));
  // La fila de la lista de un año (sin año, el de las fechas de los tests)
  const filaDeLaLista = async (clave, id, anio = ANIO_Q) => {
    const res = await api.get(`/mi-espacio/licencias?anio=${anio}`, como(clave));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.data.licencias.find((fila) => fila.id === id);
  };
  // El Resumen de una persona
  const elResumen = async (clave) => {
    const res = await api.get('/mi-espacio/resumen', como(clave));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.data;
  };
  // Lo que el Resumen avisa para revisar de una licencia (spec 2026-10-28-mi-espacio-licencia-anulada, 2.2, 3.1 y 3.2), con
  // las fechas de su fila en la lista (las de q(), del mismo año: «03/11 al 09/11/2026»)
  const paraRevisar = (id, texto, anio = ANIO_Q) => ({ licencia_id: id, anio, texto, enlace: `Ver en Licencias de ${anio}` });
  const fechasDeQ = (desde, hasta) => `${diaYMes(desde)} al ${formatoCorto(hasta)}`;
  // El lector, con vínculo para poder cargar (sin él, todo da sinModalidad)
  const conLectorConVinculo = async (prueba) => {
    await query('UPDATE usuarios SET vinculo = ? WHERE id = ?', ['contrato', usuarios.lector.id]);
    try {
      await prueba();
    } finally {
      await query("UPDATE usuarios SET vinculo = NULL, rol = 'lector' WHERE id = ?", [usuarios.lector.id]);
    }
  };

  it('alta: unas vacaciones pasan a Configuración, cargadas por la misma persona, con su historial y sin ningún email', async () => {
    await mailpit.vaciar();
    await listoParaVacaciones('adminA');
    const res = await cargarMia('adminA', { tipo: 'vacaciones', desde: q(0), hasta: q(4) });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual(Object.keys(res.body).sort(), ['data', 'message', 'success']);

    const oficiales = await deConfiguracion('adminA');
    assert.equal(oficiales.length, 1);
    const [oficial] = oficiales;
    assert.deepEqual([oficial.usuario_id, oficial.creado_por, oficial.desde, oficial.hasta, oficial.autorizado_id, oficial.anulada],
      [usuarios.adminA.id, usuarios.adminA.id, q(0), q(4), null, 0]);
    const [mia] = await vinculosDe('adminA');
    assert.deepEqual(vinculoDe(mia), [oficial.id, 'creada', null]);
    const [cargada] = await historialDe('adminA', 'licencia_cargada');
    assert.equal(cargada.actor_id, usuarios.adminA.id);

    const fila = await filaDeLaLista('adminA', res.body.data.id);
    assert.deepEqual(fila.configuracion, { texto: TEXTO_TAMBIEN_EN_CONFIGURACION, insignia: 'creada' });
    assert.deepEqual([fila.puede_borrar, fila.solo_hasta, fila.fechas_fijas], [true, false, false]);

    // La del superadmin también pasa, y tampoco sale el aviso al superadmin (el cambio es suyo)
    await listoParaVacaciones('superadmin');
    const delSuperadmin = await cargarMia('superadmin', { tipo: 'vacaciones', desde: q(7), hasta: q(8) });
    assert.equal(delSuperadmin.status, 201, JSON.stringify(delSuperadmin.body));
    assert.deepEqual((await deConfiguracion('superadmin')).map((l) => [l.desde, l.hasta, l.creado_por]),
      [[q(7), q(8), usuarios.superadmin.id]]);
    await new Promise((listo) => setTimeout(listo, 500));
    assert.deepEqual(await mailpit.mensajes(), []);
  });

  it('no pasa: lo del lector, una franquicia de menos de 7 horas y lo ya terminado', async () => {
    await conLectorConVinculo(async () => {
      await listoParaCargar('lector');
      const delLector = await cargarMia('lector', { tipo: 'medica', desde: q(0), hasta: q(1) });
      assert.equal(delLector.status, 201, JSON.stringify(delLector.body));
      assert.deepEqual(await deConfiguracion('lector'), []);
      assert.equal((await filaDeLaLista('lector', delLector.body.data.id)).configuracion, null);
    });

    await listoParaCargar('adminA');
    const tres = await cargarMia('adminA', { tipo: 'franquicia', desde: q(1), horas: 3 });
    const siete = await cargarMia('adminA', { tipo: 'franquicia', desde: q(2), horas: 7 });
    const terminada = await cargarMia('adminA', { tipo: 'medica', desde: dia(-10), hasta: dia(-6) });
    assert.deepEqual([tres.status, siete.status, terminada.status], [201, 201, 201]);
    assert.deepEqual((await deConfiguracion('adminA')).map((l) => [l.desde, l.hasta]), [[q(2), q(2)]]);
    assert.deepEqual((await filaDeLaLista('adminA', tres.body.data.id)).configuracion,
      { texto: TEXTO_NO_DIA_ENTERO, insignia: 'aviso' });
    assert.deepEqual((await filaDeLaLista('adminA', siete.body.data.id)).configuracion,
      { texto: TEXTO_TAMBIEN_EN_CONFIGURACION, insignia: 'creada' });
    assert.equal((await filaDeLaLista('adminA', terminada.body.data.id, ANIO)).configuracion, null);
  });

  it('cubierta por una de administración queda unida; superpuesta en parte, se guarda sin pasar', async () => {
    await listoParaCargar('adminA');
    const deAdmin = await deAdministracion('adminA', q(0), q(9));
    const unida = await cargarMia('adminA', { tipo: 'medica', desde: q(2), hasta: q(3) });
    assert.equal(unida.status, 201, JSON.stringify(unida.body));
    assert.equal((await deConfiguracion('adminA')).length, 1);
    assert.deepEqual(vinculoDe((await vinculosDe('adminA'))[0]), [deAdmin, 'unida', null]);
    assert.deepEqual((await filaDeLaLista('adminA', unida.body.data.id)).configuracion,
      { texto: textoUnida(q(0), q(9)), insignia: 'unida' });

    const superpuesta = await cargarMia('adminA', { tipo: 'medica', desde: q(8), hasta: q(11) });
    assert.equal(superpuesta.status, 201, JSON.stringify(superpuesta.body));
    const guardada = (await vinculosDe('adminA')).find((fila) => fila.id === superpuesta.body.data.id);
    assert.deepEqual(vinculoDe(guardada), [null, null, textoSuperpuestaConConfiguracion(q(0), q(9))]);
    assert.match(guardada.sin_pasar,
      /^Se superpone con una licencia de Configuración del \d{2}\/\d{2} al \d{2}\/\d{2}: revisala con administración$/);
    assert.deepEqual((await filaDeLaLista('adminA', superpuesta.body.data.id)).configuracion,
      { texto: textoNoPaso(guardada.sin_pasar), insignia: 'aviso' });
    // Ninguna de las dos creó otra licencia en Configuración
    assert.equal((await deConfiguracion('adminA')).length, 1);
    assert.deepEqual(await historialDe('adminA', 'licencia_cargada'), []);
  });

  it('corregir antes de empezar: las fechas mueven la de Configuración; el tipo, la nota o «Mostrar», no', async () => {
    await listoParaCargar('adminA');
    const { body } = await cargarMia('adminA', { tipo: 'medica', desde: q(0), hasta: q(2) });
    const { id } = body.data;
    const [antes] = await deConfiguracion('adminA');
    // Como si ya hubiera salido la nota de autorización, y con una fecha vieja para ver si se escribe
    await query("UPDATE usuarios_licencias SET nota_autorizacion_id = 999, updated_at = '2020-01-01 00:00:00' WHERE id = ?",
      [antes.id]);

    const sinFechas = await corregirMia('adminA', id, { tipo: 'familiar', desde: q(0), hasta: q(2), nota: 'Turno', mostrar: false });
    assert.equal(sinFechas.status, 200, JSON.stringify(sinFechas.body));
    assert.deepEqual(sinFechas.body.avisos, []);
    const [igual] = await deConfiguracion('adminA');
    assert.deepEqual([igual.updated_at, igual.nota_autorizacion_id, igual.desde, igual.hasta],
      ['2020-01-01 00:00:00', 999, q(0), q(2)]);
    assert.deepEqual(await historialDe('adminA', 'licencia_editada'), []);

    const conFechas = await corregirMia('adminA', id, { tipo: 'familiar', desde: q(1), hasta: q(3) });
    assert.equal(conFechas.status, 200, JSON.stringify(conFechas.body));
    const [movida] = await deConfiguracion('adminA');
    assert.deepEqual([movida.id, movida.desde, movida.hasta, movida.nota_autorizacion_id], [antes.id, q(1), q(3), null]);
    const [editada] = await historialDe('adminA', 'licencia_editada');
    assert.equal(editada.actor_id, usuarios.adminA.id);
    assert.deepEqual((await filaDeLaLista('adminA', id)).configuracion,
      { texto: TEXTO_TAMBIEN_EN_CONFIGURACION, insignia: 'creada' });
  });

  it('cruza el arranque y ya empezó: pasa; el desde queda fijo, el hasta se copia y no se puede borrar (Review Focus 4)',
    async () => {
      await listoParaCargar('adminA');
      const res = await cargarMia('adminA', { tipo: 'medica', desde: dia(-3), hasta: dia(3) });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.deepEqual((await deConfiguracion('adminA')).map((l) => [l.desde, l.hasta]), [[dia(-3), dia(3)]]);
      const { id } = res.body.data;
      const fila = await filaDeLaLista('adminA', id, ANIO);
      assert.deepEqual([fila.puede_borrar, fila.solo_hasta, fila.fechas_fijas], [false, true, false]);

      const otroDesde = await corregirMia('adminA', id, { tipo: 'medica', desde: dia(-2), hasta: dia(3) });
      assert.equal(otroDesde.status, 400);
      assert.deepEqual(otroDesde.body, { success: false, error: MENSAJES_MI_ESPACIO.soloHasta, campo: 'desde' });
      assert.deepEqual((await vinculosDe('adminA')).map((l) => [l.desde, l.hasta]), [[dia(-3), dia(3)]]);

      const otroHasta = await corregirMia('adminA', id, { tipo: 'medica', desde: dia(-3), hasta: dia(5) });
      assert.equal(otroHasta.status, 200, JSON.stringify(otroHasta.body));
      assert.deepEqual((await deConfiguracion('adminA')).map((l) => [l.desde, l.hasta]), [[dia(-3), dia(5)]]);

      const borrar = await api.delete(`/mi-espacio/licencias/${id}`, como('adminA'));
      assert.equal(borrar.status, 409);
      assert.deepEqual(borrar.body, { success: false, error: 'Ya empezó: no se puede borrar', campo: null });
      assert.equal(Number((await vinculosDe('adminA'))[0].activo), 1);
      assert.equal((await deConfiguracion('adminA'))[0].anulada, 0);
    });

  it('borrar una que todavía no empezó anula la de Configuración', async () => {
    await listoParaCargar('adminA');
    const { body } = await cargarMia('adminA', { tipo: 'medica', desde: q(0), hasta: q(1) });
    const res = await api.delete(`/mi-espacio/licencias/${body.data.id}`, como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, { success: true, message: 'Licencia borrada.' });
    assert.equal((await deConfiguracion('adminA'))[0].anulada, 1);
    const [anulada] = await historialDe('adminA', 'licencia_anulada');
    assert.equal(anulada.actor_id, usuarios.adminA.id);
    assert.equal(Number((await vinculosDe('adminA'))[0].activo), 0);
  });

  // Anular en Configuración una licencia que creó Mi espacio da de baja también esa fila, en la misma transacción, la anule
  // quien la anule (spec 2026-10-28-mi-espacio-licencia-anulada, 2.1): después nadie la ve
  const ANULADA = 'Licencia anulada';
  const ANULADA_Y_BORRADA = 'Licencia anulada. También se borró de Mi espacio.';
  const ANULADA_Y_QUEDA = 'Licencia anulada. En Mi espacio ya había empezado: queda allá para que la persona la revise.';
  const anularEnConfiguracion = (oficialId, clave) => api.post(`/usuarios/licencias/${oficialId}/anular`, {}, como(clave));

  for (const [quien, cual] of [['adminB', 'otra persona'], ['adminA', 'la misma']]) {
    it(`anularla en Configuración la borra de Mi espacio (la anula ${cual})`, async () => {
      await listoParaVacaciones('adminA');
      const cifra = async () => {
        const res = await api.get('/mi-espacio/resumen', como('adminA'));
        assert.equal(res.status, 200, JSON.stringify(res.body));
        return res.body.data.titular.cifra;
      };
      const enLaAgenda = async () => {
        const res = await api.get(`/mi-espacio/eventos?desde=${q(0)}&hasta=${q(4)}`, como('adminA'));
        assert.equal(res.status, 200, JSON.stringify(res.body));
        return res.body.data.licencias.map((licencia) => licencia.id);
      };
      const comoCompanera = async () => {
        const res = await api.get(`/mi-espacio/ausentes?desde=${q(0)}&hasta=${q(4)}`, como('adminB'));
        assert.equal(res.status, 200, JSON.stringify(res.body));
        return res.body.data.ausentes.map((ausente) => ausente.nombre);
      };
      // Cuántas licencias de Mi espacio incluiría un feriado el miércoles de esas fechas (Configuración → Feriados,
      // `licenciasQueIncluyen`): la tabla `feriados` está vacía, así que ese día es hábil
      const conUnFeriado = async () => {
        const res = await api.get(`/feriados/afectadas?fecha=${q(2)}`, como('adminB'));
        assert.equal(res.status, 200, JSON.stringify(res.body));
        return res.body.data.licencias_afectadas;
      };
      const antes = await cifra();
      const { body } = await cargarMia('adminA', { tipo: 'vacaciones', desde: q(0), hasta: q(4) });
      const { id } = body.data;
      assert.notEqual(await cifra(), antes, 'cargadas a futuro, ya descuentan');
      assert.deepEqual(await enLaAgenda(), [id]);
      assert.deepEqual(await comoCompanera(), ['Laura']);
      assert.equal(await conUnFeriado(), 1);
      const [oficial] = await deConfiguracion('adminA');

      const anular = await anularEnConfiguracion(oficial.id, quien);
      assert.equal(anular.status, 200, JSON.stringify(anular.body));
      assert.equal(anular.body.message, ANULADA_Y_BORRADA);
      // La insignia «Cargada desde Mi espacio» se apaga con la baja
      assert.equal(anular.body.data.desde_mi_espacio, false);
      assert.equal((await deConfiguracion('adminA'))[0].anulada, 1);
      assert.equal(Number((await vinculosDe('adminA'))[0].activo), 0);
      assert.equal(await filaDeLaLista('adminA', id), undefined);
      assert.deepEqual(await enLaAgenda(), []);
      assert.deepEqual(await comoCompanera(), []);
      assert.equal(await conUnFeriado(), 0);
      assert.equal(await cifra(), antes);
    });
  }

  it('una corrección o un borrado de Mi espacio después de la anulación da 404 (Review Focus 1)', async () => {
    await listoParaCargar('adminA');
    const { body } = await cargarMia('adminA', { tipo: 'medica', desde: q(0), hasta: q(2) });
    const [oficial] = await deConfiguracion('adminA');
    assert.equal((await anularEnConfiguracion(oficial.id, 'adminB')).status, 200);

    // Como con la pestaña de Mi espacio abierta desde antes de la anulación
    const corregir = await corregirMia('adminA', body.data.id, { tipo: 'medica', desde: q(1), hasta: q(3) });
    assert.equal(corregir.status, 404, JSON.stringify(corregir.body));
    assert.deepEqual(corregir.body, NO_ENCONTRADA);
    const borrar = await api.delete(`/mi-espacio/licencias/${body.data.id}`, como('adminA'));
    assert.equal(borrar.status, 404, JSON.stringify(borrar.body));
    assert.deepEqual(borrar.body, NO_ENCONTRADA);
    // Nada revivió: ni la fila de Mi espacio ni la de Configuración
    assert.deepEqual((await vinculosDe('adminA')).map((fila) => [fila.desde, fila.hasta, Number(fila.activo)]),
      [[q(0), q(2), 0]]);
    assert.deepEqual((await deConfiguracion('adminA')).map((l) => [l.id, l.desde, l.hasta, l.anulada]),
      [[oficial.id, q(0), q(2), 1]]);
  });

  it('la anulación que no se puede no toca Mi espacio (Review Focus 3)', async () => {
    await listoParaCargar('adminA');
    const { body } = await cargarMia('adminA', { tipo: 'medica', desde: dia(-3), hasta: dia(3) });
    assert.equal(body.success, true, JSON.stringify(body));
    const [oficial] = await deConfiguracion('adminA');
    const anular = await anularEnConfiguracion(oficial.id, 'adminB');
    assert.equal(anular.status, 409, JSON.stringify(anular.body));
    assert.equal((await deConfiguracion('adminA'))[0].anulada, 0);
    assert.equal(Number((await vinculosDe('adminA'))[0].activo), 1);
  });

  it('si en Mi espacio ya empezó, queda para que la persona la revise (spec, 3b)', async () => {
    await listoParaCargar('adminA');
    const { body } = await cargarMia('adminA', { tipo: 'medica', desde: dia(-3), hasta: dia(3) });
    const { id } = body.data;
    const [oficial] = await deConfiguracion('adminA');
    // En Configuración se corrió el inicio para más adelante: Configuración la deja anular, pero en Mi espacio ya pasaron días
    await query('UPDATE usuarios_licencias SET desde = ? WHERE id = ?', [dia(1), oficial.id]);
    const anular = await anularEnConfiguracion(oficial.id, 'adminB');
    assert.equal(anular.status, 200, JSON.stringify(anular.body));
    assert.equal(anular.body.message, ANULADA_Y_QUEDA);
    assert.equal(anular.body.data.desde_mi_espacio, true);
    assert.equal(Number((await vinculosDe('adminA'))[0].activo), 1);
    const anioDeLaFila = Number(dia(-3).slice(0, 4));
    const fila = await filaDeLaLista('adminA', id, anioDeLaFila);
    assert.deepEqual(fila.configuracion, { texto: TEXTO_ANULADA_EN_CONFIGURACION, insignia: 'aviso' });
    // El Resumen la avisa para revisar, con el año de la fila
    assert.deepEqual((await elResumen('adminA')).para_revisar, [paraRevisar(id,
      `Revisá tu licencia del ${fila.fechas_texto}: se anuló en Configuración y acá sigue contando.`, anioDeLaFila)]);

    // La persona decide: la corrige o la borra, sin tocar Configuración
    const enConfiguracion = await deConfiguracion('adminA');
    const corregir = await corregirMia('adminA', id, { tipo: 'medica', desde: dia(-3), hasta: dia(4) });
    assert.equal(corregir.status, 200, JSON.stringify(corregir.body));
    assert.deepEqual(await deConfiguracion('adminA'), enConfiguracion);
    const borrar = await api.delete(`/mi-espacio/licencias/${id}`, como('adminA'));
    assert.equal(borrar.status, 200, JSON.stringify(borrar.body));
    assert.deepEqual(await deConfiguracion('adminA'), enConfiguracion);
  });

  it('una unida no se toca: se anula la de Configuración y la fila de Mi espacio sigue (Review Focus 2)', async () => {
    await listoParaCargar('adminB');
    const deAdmin = await deAdministracion('adminB', q(0), q(9));
    const unida = await cargarMia('adminB', { tipo: 'medica', desde: q(2), hasta: q(3) });
    assert.equal(unida.status, 201, JSON.stringify(unida.body));
    const anular = await anularEnConfiguracion(deAdmin, 'adminA');
    assert.equal(anular.status, 200, JSON.stringify(anular.body));
    assert.equal(anular.body.message, ANULADA);
    assert.equal(anular.body.data.desde_mi_espacio, false);
    const [fila] = await vinculosDe('adminB');
    assert.deepEqual([...vinculoDe(fila), Number(fila.activo)], [deAdmin, 'unida', null, 1]);
  });

  it('con una creada y una unida que la apuntan, solo se da de baja la creada (Review Focus 2)', async () => {
    await listoParaCargar('adminA');
    const creada = await cargarMia('adminA', { tipo: 'medica', desde: q(0), hasta: q(2) });
    const [oficial] = await deConfiguracion('adminA');
    // Otra persona la estira en Configuración, y una licencia cargada después dentro de esas fechas queda unida a ella
    const estirar = await api.put(`/usuarios/licencias/${oficial.id}`, { desde: q(0), hasta: q(9) }, como('adminB'));
    assert.equal(estirar.status, 200, JSON.stringify(estirar.body));
    const unida = await cargarMia('adminA', { tipo: 'familiar', desde: q(7), hasta: q(8) });
    assert.equal(unida.status, 201, JSON.stringify(unida.body));
    assert.deepEqual((await vinculosDe('adminA')).map((fila) => [fila.id, fila.licencia_oficial_id, fila.oficial]),
      [[creada.body.data.id, oficial.id, 'creada'], [unida.body.data.id, oficial.id, 'unida']]);

    const anular = await anularEnConfiguracion(oficial.id, 'adminB');
    assert.equal(anular.status, 200, JSON.stringify(anular.body));
    assert.equal(anular.body.message, ANULADA_Y_BORRADA);
    assert.equal(anular.body.data.desde_mi_espacio, false);
    assert.deepEqual((await vinculosDe('adminA')).map((fila) => [fila.id, Number(fila.activo)]),
      [[creada.body.data.id, 0], [unida.body.data.id, 1]]);
  });

  it('bajaPorLaAnulacion: solo las creadas activas de esa licencia que no empezaron, en la transacción de quien llama',
    async () => {
      const { bajaPorLaAnulacion } = await import('../services/miEspacioPaso.js');
      const licencia = await deAdministracion('adminA', dia(-1), q(4));
      const otra = await deAdministracion('adminA', q(7), q(8));
      const fila = async (desde, licenciaOficialId, oficial, activo = 1) => (await query(
        `INSERT INTO mi_espacio_licencias (usuario_id, tipo, desde, hasta, licencia_oficial_id, oficial, activo)
         VALUES (?, 'medica', ?, ?, ?, ?, ?)`,
        [usuarios.adminA.id, desde, desde, licenciaOficialId, oficial, activo]
      )).insertId;
      const futura = await fila(q(0), licencia, 'creada');
      const deHoy = await fila(hoy, licencia, 'creada');
      const empezada = await fila(dia(-1), licencia, 'creada');
      const unida = await fila(q(1), licencia, 'unida');
      const dadaDeBaja = await fila(q(2), licencia, 'creada', 0);
      const deOtra = await fila(q(7), otra, 'creada');
      const activas = async () => (await vinculosDe('adminA')).map((cada) => [cada.id, Number(cada.activo)]);
      const comoEstaban = [[futura, 1], [deHoy, 1], [empezada, 1], [unida, 1], [dadaDeBaja, 0], [deOtra, 1]];
      // Como el controlador: la baja en una transacción abierta, que después se confirma o se deshace (si algo tira, se
      // deshace: una conexión que vuelve al pool con la transacción abierta les daría datos viejos a los tests que siguen)
      const enTransaccion = async (alTerminar) => {
        const conexion = await pool.getConnection();
        try {
          await conexion.beginTransaction();
          const resultado = await bajaPorLaAnulacion(conexion, { licenciaOficialId: licencia, hoy });
          await conexion[alTerminar]();
          return resultado;
        } catch (error) {
          await conexion.rollback();
          throw error;
        } finally {
          conexion.release();
        }
      };

      // Si la anulación se deshace, Mi espacio queda como estaba
      assert.deepEqual(await enTransaccion('rollback'), { borradas: 2, quedan: 1 });
      assert.deepEqual(await activas(), comoEstaban);
      assert.deepEqual(await enTransaccion('commit'), { borradas: 2, quedan: 1 });
      assert.deepEqual(await activas(), [[futura, 0], [deHoy, 0], [empezada, 1], [unida, 1], [dadaDeBaja, 0], [deOtra, 1]]);
      // Otra vez no da de baja nada más
      assert.deepEqual(await enTransaccion('commit'), { borradas: 0, quedan: 1 });
    });

  it('administración le cambia las fechas: la fila dice dónde quedó y lo que se corrige acá ya no se copia', async () => {
    await listoParaCargar('adminA');
    const { body } = await cargarMia('adminA', { tipo: 'medica', desde: q(0), hasta: q(2) });
    const [oficial] = await deConfiguracion('adminA');
    const cambio = await api.put(`/usuarios/licencias/${oficial.id}`, { desde: q(1), hasta: q(4) }, como('adminB'));
    assert.equal(cambio.status, 200, JSON.stringify(cambio.body));
    const { configuracion } = await filaDeLaLista('adminA', body.data.id);
    assert.ok(configuracion.texto.startsWith(textoEnConfiguracion(q(1), q(4))), configuracion.texto);
    assert.deepEqual(configuracion, { texto: `${textoEnConfiguracion(q(1), q(4))} ${TEXTO_NO_SE_COPIA}`, insignia: 'aviso' });
    // El Resumen también lo avisa, con las fechas de Configuración
    const enConfiguracion = `en Configuración quedó del ${diaYMes(q(1))} al ${diaYMes(q(4))}.`;
    assert.deepEqual((await elResumen('adminA')).para_revisar,
      [paraRevisar(body.data.id, `Revisá tu licencia del ${fechasDeQ(q(0), q(2))}: ${enConfiguracion}`)]);

    const res = await corregirMia('adminA', body.data.id, { tipo: 'medica', desde: q(0), hasta: q(1) });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.avisos, [TEXTO_NO_SE_COPIA]);
    assert.deepEqual((await deConfiguracion('adminA')).map((l) => [l.desde, l.hasta]), [[q(1), q(4)]]);
    // Lo corregido acá no se copió: sigue para revisar, con las fechas nuevas de Mi espacio
    assert.deepEqual((await elResumen('adminA')).para_revisar,
      [paraRevisar(body.data.id, `Revisá tu licencia del ${fechasDeQ(q(0), q(1))}: ${enConfiguracion}`)]);
  });

  it('la licencia de Configuración quedó con otras fechas sin que la cambie otra persona: la fila y el Resumen lo avisan, sin '
    + 'frenar nada, hasta que vuelven a coincidir (spec 2026-10-28-mi-espacio-licencia-anulada, 2.2 y 3.3)', async () => {
    await listoParaCargar('adminA');
    const { body } = await cargarMia('adminA', { tipo: 'medica', desde: q(0), hasta: q(4) });
    const { id } = body.data;
    const [oficial] = await deConfiguracion('adminA');
    // Como si la misma persona la hubiera acortado en Configuración: sin un historial de otra persona
    await query('UPDATE usuarios_licencias SET hasta = ? WHERE id = ?', [q(2), oficial.id]);
    assert.deepEqual(await historialDe('adminA', 'licencia_editada'), []);
    assert.deepEqual((await filaDeLaLista('adminA', id)).configuracion,
      { texto: textoRevisalaEnConfiguracion(q(0), q(2)), insignia: 'aviso' });
    const resumen = await elResumen('adminA');
    assert.deepEqual(resumen.para_revisar, [paraRevisar(id,
      `Revisá tu licencia del ${fechasDeQ(q(0), q(4))}: en Configuración quedó del ${diaYMes(q(0))} al ${diaYMes(q(2))}.`)]);
    // No es un faltante: no frena una carga ni una corrección
    assert.deepEqual(resumen.faltantes, []);
    const otra = await cargarMia('adminA', { tipo: 'familiar', desde: q(7), hasta: q(8) });
    assert.equal(otra.status, 201, JSON.stringify(otra.body));

    // Se arregla corrigiendo la de Mi espacio a las fechas de Configuración, que no cambia
    const corregir = await corregirMia('adminA', id, { tipo: 'medica', desde: q(0), hasta: q(2) });
    assert.equal(corregir.status, 200, JSON.stringify(corregir.body));
    assert.deepEqual((await elResumen('adminA')).para_revisar, []);
    assert.deepEqual((await filaDeLaLista('adminA', id)).configuracion,
      { texto: TEXTO_TAMBIEN_EN_CONFIGURACION, insignia: 'creada' });
    const despues = await deConfiguracion('adminA');
    assert.deepEqual(despues.map((l) => [l.desde, l.hasta, l.anulada]), [[q(0), q(2), 0], [q(7), q(8), 0]]);
    assert.equal(despues[0].id, oficial.id);
  });

  // Antes de `para_revisar`, el Resumen no leía las tablas de Configuración: leer los vínculos va aislado, como los eventos de
  // «Hoy y mañana». La tabla se renombra en la base de prueba, como en el test de los eventos
  it('aislado: si leer los vínculos con Configuración falla, el Resumen sale igual, sin nada para revisar', async () => {
    await listoParaCargar('adminA');
    const { body } = await cargarMia('adminA', { tipo: 'medica', desde: q(0), hasta: q(4) });
    const [oficial] = await deConfiguracion('adminA');
    await query('UPDATE usuarios_licencias SET hasta = ? WHERE id = ?', [q(2), oficial.id]);
    const conTodo = await elResumen('adminA');
    assert.deepEqual(conTodo.para_revisar.map((cada) => cada.licencia_id), [body.data.id]);
    await query('RENAME TABLE usuarios_licencias TO usuarios_licencias_falla_simulada');
    try {
      const res = await api.get('/mi-espacio/resumen', como('adminA'));
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual(res.body.data.para_revisar, []);
      // Lo demás sale igual
      assert.deepEqual({ ...res.body.data, para_revisar: conTodo.para_revisar }, conTodo);
    } finally {
      await query('RENAME TABLE usuarios_licencias_falla_simulada TO usuarios_licencias');
    }
    assert.deepEqual((await elResumen('adminA')).para_revisar, conTodo.para_revisar);
  });

  it('administración acorta la que cubría una unida: ya no está cubierta', async () => {
    await listoParaCargar('adminA');
    const deAdmin = await deAdministracion('adminA', q(0), q(9));
    const { body } = await cargarMia('adminA', { tipo: 'medica', desde: q(2), hasta: q(3) });
    const cambio = await api.put(`/usuarios/licencias/${deAdmin}`, { desde: q(0), hasta: q(2) }, como('adminB'));
    assert.equal(cambio.status, 200, JSON.stringify(cambio.body));
    assert.deepEqual((await filaDeLaLista('adminA', body.data.id)).configuracion,
      { texto: textoYaNoCubierta(q(3), q(3)), insignia: 'aviso' });
    // Un solo día fuera: «el 13/11», no «del 13/11 al 13/11» (la fila sigue con el texto de siempre)
    assert.deepEqual((await elResumen('adminA')).para_revisar, [paraRevisar(body.data.id,
      `Revisá tu licencia del ${fechasDeQ(q(2), q(3))}: ya no está cubierta en Configuración el ${diaYMes(q(3))}.`)]);
  });

  it('la franquicia de 7 horas que pasa a 3, antes de empezar: la de Configuración se anula y el vínculo queda vacío', async () => {
    await listoParaCargar('adminA');
    const { body } = await cargarMia('adminA', { tipo: 'franquicia', desde: q(1), horas: 7 });
    const res = await corregirMia('adminA', body.data.id, { tipo: 'franquicia', desde: q(1), horas: 3 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal((await deConfiguracion('adminA'))[0].anulada, 1);
    assert.deepEqual(vinculoDe((await vinculosDe('adminA'))[0]), [null, null, null]);
    // Anular la de Configuración desde una corrección de Mi espacio no borra la fila (spec 2026-10-28-mi-espacio-licencia-anulada,
    // 2.1: la baja va solo en la anulación de Configuración)
    assert.equal(Number((await vinculosDe('adminA'))[0].activo), 1);
    assert.deepEqual((await filaDeLaLista('adminA', body.data.id)).configuracion,
      { texto: TEXTO_NO_DIA_ENTERO, insignia: 'aviso' });
  });

  it('la franquicia de 7 horas que pasa a 3, si ya empezó: la de Configuración queda y la fila lo dice', async () => {
    // Las dos filas por SQL: el paso solo crea las que terminan hoy o después
    await listoParaCargar('adminA');
    const ayer = diaHabilAnterior(hoy);
    const oficial = await deAdministracion('adminA', ayer, ayer);
    const { insertId: id } = await query(
      `INSERT INTO mi_espacio_licencias (usuario_id, tipo, desde, hasta, horas, licencia_oficial_id, oficial)
       VALUES (?, 'franquicia', ?, ?, '7.0', ?, 'creada')`,
      [usuarios.adminA.id, ayer, ayer, oficial]
    );
    const res = await corregirMia('adminA', id, { tipo: 'franquicia', desde: ayer, horas: 3 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal((await deConfiguracion('adminA'))[0].anulada, 0);
    assert.deepEqual(vinculoDe((await vinculosDe('adminA'))[0]), [oficial, 'creada', null]);
    assert.deepEqual((await filaDeLaLista('adminA', id, Number(ayer.slice(0, 4)))).configuracion,
      { texto: textoSigueEnConfiguracion(ayer, ayer), insignia: 'aviso' });
  });

  it('el rol del momento: lo del lector no pasa; si pasa a admin, aparece en Configuración recién al corregirla', async () => {
    await conLectorConVinculo(async () => {
      await listoParaCargar('lector');
      const { body } = await cargarMia('lector', { tipo: 'medica', desde: q(0), hasta: q(1) });
      assert.deepEqual(await deConfiguracion('lector'), []);
      await query("UPDATE usuarios SET rol = 'admin' WHERE id = ?", [usuarios.lector.id]);
      // Cambiar el rol no mueve nada solo
      assert.deepEqual(await deConfiguracion('lector'), []);
      const res = await corregirMia('lector', body.data.id, { tipo: 'medica', desde: q(0), hasta: q(1), nota: 'Ahora sí' });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual((await deConfiguracion('lector')).map((l) => [l.desde, l.hasta, l.creado_por]),
        [[q(0), q(1), usuarios.lector.id]]);
      assert.equal((await vinculosDe('lector'))[0].oficial, 'creada');
    });
  });

  it('el firmante titular deja a alguien a cargo de sus vacaciones: la de Configuración lo lleva, con la hora', async () => {
    await comoTitular('adminB');
    await conFirma('adminA');
    await listoParaVacaciones('adminB');
    const res = await cargarMia('adminB', { tipo: 'vacaciones', desde: q(0), hasta: q(4), autorizado_id: usuarios.adminA.id });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const [oficial] = await deConfiguracion('adminB');
    assert.equal(oficial.autorizado_id, usuarios.adminA.id);
    assert.notEqual(oficial.autorizado_at, null);
    // Una persona que no es el titular no puede dejar a nadie a cargo (lo controla Configuración), y no se guarda nada
    await listoParaVacaciones('adminA');
    await conFirma('editor');
    const deOtra = await cargarMia('adminA', { tipo: 'vacaciones', desde: q(7), hasta: q(8), autorizado_id: usuarios.editor.id });
    assert.equal(deOtra.status, 400, JSON.stringify(deOtra.body));
    assert.deepEqual(deOtra.body, {
      success: false, error: 'Solo la licencia del firmante titular de las notas lleva una persona autorizada.', campo: 'autorizado_id'
    });
    assert.deepEqual([await vinculosDe('adminA'), await deConfiguracion('adminA')], [[], []]);
  });

  it('el caso del usuario: vacaciones con persona a cargo y una médica sin nadie dan dos licencias, y así salen las notas',
    async () => {
      await comoTitular('adminB');
      await conFirma('adminA');
      await listoParaVacaciones('adminB');
      const vacaciones = await cargarMia('adminB',
        { tipo: 'vacaciones', desde: q(0), hasta: q(8), autorizado_id: usuarios.adminA.id });
      const medica = await cargarMia('adminB', { tipo: 'medica', desde: q(9), hasta: q(10) });
      assert.deepEqual([vacaciones.status, medica.status], [201, 201], JSON.stringify([vacaciones.body, medica.body]));
      assert.deepEqual((await deConfiguracion('adminB')).map((l) => [l.desde, l.hasta, l.autorizado_id]),
        [[q(0), q(8), usuarios.adminA.id], [q(9), q(10), null]]);
      const config = { firmante_usuario_id: usuarios.adminB.id };
      assert.equal((await firmas.firmaParaFecha(config, q(3))).modo, 'autorizado');
      assert.equal((await firmas.firmaParaFecha(config, q(9))).modo, 'sin_autorizado');
    });

  it('solo las vacaciones dejan persona a cargo: en otro tipo, 400 en autorizado_id; sin el campo, pasa sin nadie', async () => {
    await comoTitular('adminB');
    await conFirma('adminA');
    await listoParaCargar('adminB');
    const sinVacaciones = { success: false, error: MENSAJES_MI_ESPACIO.autorizadoSoloVacaciones, campo: 'autorizado_id' };
    for (const cuerpo of [{ tipo: 'medica', desde: q(0), hasta: q(1) }, { tipo: 'franquicia', desde: q(2), horas: 7 }]) {
      const conPersona = await cargarMia('adminB', { ...cuerpo, autorizado_id: usuarios.adminA.id });
      assert.equal(conPersona.status, 400, JSON.stringify(cuerpo));
      assert.deepEqual(conPersona.body, sinVacaciones);
      assert.deepEqual([await vinculosDe('adminB'), await deConfiguracion('adminB')], [[], []]);
    }
    // Los días restituidos son vacaciones (spec 2026-10-31-mi-espacio-dias-restituidos, 7): la persona a cargo no se rechaza.
    // La carga sí, en el tipo: «Días restituidos» se carga con el grupo que restituye (`restitucion`), y sin él da
    // `restitucionInvalida`, antes de llegar a Configuración (con el grupo, ver «los días restituidos»)
    const restituidos = await cargarMia('adminB',
      { tipo: 'restituidos', desde: q(0), hasta: q(1), autorizado_id: usuarios.adminA.id });
    assert.equal(restituidos.status, 400);
    assert.deepEqual(restituidos.body, rechazo(MENSAJES_MI_ESPACIO.restitucionInvalida, 'tipo'));
    assert.deepEqual([await vinculosDe('adminB'), await deConfiguracion('adminB')], [[], []]);
    const medica = await cargarMia('adminB', { tipo: 'medica', desde: q(0), hasta: q(1) });
    const franquicia = await cargarMia('adminB', { tipo: 'franquicia', desde: q(2), horas: 7 });
    assert.deepEqual([medica.status, franquicia.status], [201, 201]);
    assert.deepEqual((await deConfiguracion('adminB')).map((l) => [l.desde, l.hasta, l.autorizado_id]),
      [[q(0), q(1), null], [q(2), q(2), null]]);
    // Al corregir, igual; null (nadie) sí se acepta
    const corregida = await corregirMia('adminB', medica.body.data.id,
      { tipo: 'medica', desde: q(0), hasta: q(1), autorizado_id: usuarios.adminA.id });
    assert.equal(corregida.status, 400);
    assert.deepEqual(corregida.body, sinVacaciones);
    const sinNadie = await corregirMia('adminB', medica.body.data.id, { tipo: 'medica', desde: q(0), hasta: q(1), autorizado_id: null });
    assert.equal(sinNadie.status, 200, JSON.stringify(sinNadie.body));
  });

  it('el cálculo previo dice qué pasa: al titular, las notas de hoy, la víspera y si queda alguien a cargo', async () => {
    await comoTitular('adminB');
    await listoParaVacaciones('adminB');
    const deHoy = await calcularMia('adminB', { tipo: 'vacaciones', desde: hoy, hasta: dia(4) });
    assert.equal(deHoy.status, 200, JSON.stringify(deHoy.body));
    assert.equal(deHoy.body.data.error, null);
    // Hoy no salió ninguna nota con su firma: no se le dice que las notas de hoy ya salieron
    assert.deepEqual(deHoy.body.data.paso, {
      pasa: true, avisos: [AVISO_DEL_PASO],
      firmante: {
        soy_titular: true, puede_autorizar: true, vispera: diaHabilAnterior(hoy), sin_anticipo: false, sin_dias_habiles: false,
        notas_de_hoy: false
      },
      sin_pasar_previsto: null
    });
    const medica = await calcularMia('adminB', { tipo: 'medica', desde: q(0), hasta: q(1) });
    assert.deepEqual(medica.body.data.paso.avisos, [AVISO_DEL_PASO, AVISO_SIN_PERSONA_A_CARGO]);
    assert.equal(medica.body.data.paso.firmante.puede_autorizar, false);
    const vacaciones = await calcularMia('adminB', { tipo: 'vacaciones', desde: q(0), hasta: q(4) });
    assert.deepEqual(vacaciones.body.data.paso.avisos, [AVISO_DEL_PASO]);
    assert.deepEqual(vacaciones.body.data.paso.firmante, {
      soy_titular: true, puede_autorizar: true, vispera: diaHabilAnterior(q(0)), sin_anticipo: false, sin_dias_habiles: false,
      notas_de_hoy: false
    });

    await listoParaVacaciones('superadmin');
    const delSuperadmin = await calcularMia('superadmin', { tipo: 'vacaciones', desde: q(0), hasta: q(4) });
    assert.deepEqual(delSuperadmin.body.data.paso,
      { pasa: true, avisos: [AVISO_DEL_PASO, AVISO_DEL_PASO_SUPERADMIN], firmante: null, sin_pasar_previsto: null });

    await conLectorConVinculo(async () => {
      await listoParaCargar('lector');
      const delLector = await calcularMia('lector', { tipo: 'medica', desde: q(0), hasta: q(1) });
      assert.deepEqual(delLector.body.data.paso, { pasa: false, avisos: [], firmante: null, sin_pasar_previsto: null });
    });

    // Una de administración que la cubre: no pasa, y dice dónde está
    await listoParaCargar('adminA');
    await deAdministracion('adminA', q(0), q(9));
    const cubierta = await calcularMia('adminA', { tipo: 'medica', desde: q(2), hasta: q(3) });
    assert.deepEqual(cubierta.body.data.paso,
      { pasa: false, avisos: [], firmante: null, sin_pasar_previsto: textoUnida(q(0), q(9)) });
    // Nada se guardó
    assert.deepEqual([await vinculosDe('adminB'), await deConfiguracion('adminB')], [[], []]);
  });

  // Spec 2026-10-27-feriados-en-notas, 4: «Las notas de hoy ya salieron a las 8:15 con tu firma.» solo si hoy salió alguna nota
  // (no de prueba, en cualquier estado) firmada por el titular
  it('AVISO_NOTAS_DE_HOY solo si hoy salieron notas con tu firma', async () => {
    await comoTitular('adminB');
    await listoParaVacaciones('adminB');
    const nota = (fecha, { firmante = usuarios.adminB.id, esPrueba = 0, estado = 'fallida' } = {}) => query(
      `INSERT INTO notas_digitales (tipo, gestion, fecha, es_prueba, asunto, para, html, texto, pdf, estado, firmante_id)
       VALUES ('aviso', 'interna', ?, ?, 'Nota de prueba', 'prueba@rpad.test', '', '', '', ?, ?)`,
      [fecha, esPrueba, estado, firmante]
    );
    const deHoy = async () => (await calcularMia('adminB', { tipo: 'vacaciones', desde: hoy, hasta: dia(4) })).body.data.paso;
    const conAviso = (paso) => [paso.avisos.includes(AVISO_NOTAS_DE_HOY), paso.firmante.notas_de_hoy];
    try {
      // Una de ayer, una de prueba de hoy y una de hoy con otra firma no cuentan
      await nota(dia(-1));
      await nota(hoy, { esPrueba: 1 });
      await nota(hoy, { firmante: usuarios.adminA.id });
      await nota(hoy, { firmante: null });
      assert.deepEqual(conAviso(await deHoy()), [false, false]);
      // Una de hoy con su firma, aunque haya fallado: sí
      await nota(hoy);
      const paso = await deHoy();
      assert.deepEqual(conAviso(paso), [true, true]);
      assert.deepEqual(paso.avisos, [AVISO_DEL_PASO, AVISO_NOTAS_DE_HOY]);
      // Una que empieza después de hoy, nunca
      const futura = (await calcularMia('adminB', { tipo: 'vacaciones', desde: q(0), hasta: q(4) })).body.data.paso;
      assert.deepEqual(conAviso(futura), [false, false]);
      // La lectura misma
      assert.equal(await datos.notasDeHoyDelTitular(usuarios.adminB.id, hoy), true);
      assert.equal(await datos.notasDeHoyDelTitular(usuarios.adminB.id, dia(-2)), false);
      assert.equal(await datos.notasDeHoyDelTitular(usuarios.superadmin.id, hoy), false);
    } finally {
      await query('DELETE FROM notas_digitales');
    }
  });

  it('las vacaciones del titular con persona a cargo, lejos: cambiar el tipo le saca la persona a cargo', async () => {
    await comoTitular('adminB');
    await conFirma('adminA');
    await listoParaVacaciones('adminB');
    const { body } = await cargarMia('adminB', { tipo: 'vacaciones', desde: q(0), hasta: q(4), autorizado_id: usuarios.adminA.id });
    const aMedica = { tipo: 'medica', desde: q(0), hasta: q(4) };
    const calculo = await calcularMia('adminB', { ...aMedica, id: body.data.id });
    assert.equal(calculo.body.data.error, null);
    assert.ok(calculo.body.data.paso.avisos.includes(AVISO_SIN_PERSONA_A_CARGO), JSON.stringify(calculo.body.data.paso));

    const res = await corregirMia('adminB', body.data.id, aMedica);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const [oficial] = await deConfiguracion('adminB');
    assert.deepEqual([oficial.desde, oficial.hasta, oficial.autorizado_id, oficial.autorizado_at], [q(0), q(4), null, null]);
    assert.equal((await historialDe('adminB', 'licencia_editada')).length, 1);
  });

  // El formulario precarga la persona a cargo y manda autorizado_id solo si se cambió (Ruling de la Task 17): sin la clave, la
  // corrección conserva la de Configuración
  it('el titular corrige el hasta de sus vacaciones sin mandar autorizado_id: la persona a cargo sigue', async () => {
    await comoTitular('adminB');
    await conFirma('adminA');
    await listoParaVacaciones('adminB');
    const { body } = await cargarMia('adminB', { tipo: 'vacaciones', desde: q(0), hasta: q(4), autorizado_id: usuarios.adminA.id });
    assert.ok(body.success, JSON.stringify(body));
    const [antes] = await deConfiguracion('adminB');
    // La lista le da al formulario la persona a cargo y el id de la licencia de Configuración
    assert.deepEqual((await filaDeLaLista('adminB', body.data.id)).en_configuracion,
      { licencia_id: antes.id, autorizado_id: usuarios.adminA.id });

    const res = await corregirMia('adminB', body.data.id, { tipo: 'vacaciones', desde: q(0), hasta: q(8) });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const [despues] = await deConfiguracion('adminB');
    assert.deepEqual([despues.id, despues.desde, despues.hasta, despues.autorizado_id], [antes.id, q(0), q(8), usuarios.adminA.id]);
    assert.deepEqual(despues.autorizado_at, antes.autorizado_at);
    // Una creada sin persona a cargo: el id de Configuración, sin nadie
    await listoParaCargar('adminA');
    const medica = await cargarMia('adminA', { tipo: 'medica', desde: q(0), hasta: q(1) });
    const [deAdminA] = await deConfiguracion('adminA');
    assert.deepEqual((await filaDeLaLista('adminA', medica.body.data.id)).en_configuracion,
      { licencia_id: deAdminA.id, autorizado_id: null });
  });

  it('las vacaciones del titular con persona a cargo que empiezan el próximo día hábil: el tipo queda fijo', async () => {
    await comoTitular('adminB');
    await conFirma('adminA');
    await listoParaVacaciones('adminB');
    const pronto = proximoDiaHabil(sumarDias(hoy, 1));
    const fechas = { desde: pronto, hasta: sumarDias(pronto, 2) };
    const { body } = await cargarMia('adminB', { tipo: 'vacaciones', ...fechas, autorizado_id: usuarios.adminA.id });
    assert.ok(body.success, JSON.stringify(body));
    const antes = [await vinculosDe('adminB'), await deConfiguracion('adminB')];

    const res = await corregirMia('adminB', body.data.id, { tipo: 'medica', ...fechas });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body, { success: false, error: MENSAJES_MI_ESPACIO.tipoFijo, campo: 'tipo' });
    assert.deepEqual([await vinculosDe('adminB'), await deConfiguracion('adminB')], antes);
    const calculo = await calcularMia('adminB', { tipo: 'medica', ...fechas, id: body.data.id });
    assert.deepEqual(calculo.body.data.error, { campo: 'tipo', mensaje: MENSAJES_MI_ESPACIO.tipoFijo });
    // Siguen siendo vacaciones: se corrigen
    const nota = await corregirMia('adminB', body.data.id, { tipo: 'vacaciones', ...fechas, nota: 'Viaje' });
    assert.equal(nota.status, 200, JSON.stringify(nota.body));
  });

  it('sin persona a cargo, o de otra persona, unas vacaciones cambian de tipo cualquier día, sin tocar Configuración', async () => {
    await comoTitular('adminB');
    const pronto = proximoDiaHabil(sumarDias(hoy, 1));
    const fechas = { desde: pronto, hasta: sumarDias(pronto, 2) };
    for (const clave of ['adminB', 'adminA']) {
      await listoParaVacaciones(clave);
      const { body } = await cargarMia(clave, { tipo: 'vacaciones', ...fechas });
      assert.ok(body.success, JSON.stringify(body));
      const antes = await deConfiguracion(clave);
      const res = await corregirMia(clave, body.data.id, { tipo: 'medica', ...fechas });
      assert.equal(res.status, 200, `${clave}: ${JSON.stringify(res.body)}`);
      assert.deepEqual(await deConfiguracion(clave), antes);
      assert.deepEqual(await historialDe(clave, 'licencia_editada'), []);
    }
  });

  // Decisión del usuario (27/10/2026): la persona autorizada del firmante puede tomarse licencia aunque no le quede ningún día
  // hábil de la del firmante. Pasa a Configuración como cualquier otra: esos días no se presentan Notas Digitales
  it('la persona autorizada que se queda sin días: se guarda y pasa a Configuración, también al corregirla', async () => {
    await comoTitular('adminB');
    await conFirma('adminA');
    await listoParaVacaciones('adminB');
    await listoParaCargar('adminA');
    const delTitular = await cargarMia('adminB',
      { tipo: 'vacaciones', desde: q(0), hasta: q(4), autorizado_id: usuarios.adminA.id });
    assert.equal(delTitular.status, 201, JSON.stringify(delTitular.body));
    const delFirmante = await deConfiguracion('adminB');

    const sinDias = await cargarMia('adminA', { tipo: 'medica', desde: q(0), hasta: q(4) });
    assert.equal(sinDias.status, 201, JSON.stringify(sinDias.body));
    assert.deepEqual((await deConfiguracion('adminA')).map((l) => [l.desde, l.hasta]), [[q(0), q(4)]]);
    assert.deepEqual(vinculoDe((await vinculosDe('adminA'))[0]).slice(1), ['creada', null]);

    // Corregirla a algunos días y de vuelta a todos: Configuración la sigue
    const algunos = await corregirMia('adminA', sinDias.body.data.id, { tipo: 'medica', desde: q(1), hasta: q(2) });
    assert.equal(algunos.status, 200, JSON.stringify(algunos.body));
    assert.deepEqual((await deConfiguracion('adminA')).map((l) => [l.desde, l.hasta]), [[q(1), q(2)]]);
    const todos = await corregirMia('adminA', sinDias.body.data.id, { tipo: 'medica', desde: q(0), hasta: q(4) });
    assert.equal(todos.status, 200, JSON.stringify(todos.body));
    assert.deepEqual((await deConfiguracion('adminA')).map((l) => [l.desde, l.hasta]), [[q(0), q(4)]]);
    assert.deepEqual(vinculoDe((await vinculosDe('adminA'))[0]).slice(1), ['creada', null]);
    // La del firmante no cambia: sigue con ella a cargo
    assert.deepEqual(await deConfiguracion('adminB'), delFirmante);
  });

  // El control de la persona a cargo corre solo cuando se la elige o se la cambia (ruling de la Task 17c): con ella de licencia
  // todos los días, el titular igual corrige las fechas de sus vacaciones
  it('el titular corrige sus vacaciones con la persona a cargo de licencia todos esos días: se guarda y la persona sigue', async () => {
    await comoTitular('adminB');
    await conFirma('adminA');
    await listoParaVacaciones('adminB');
    await listoParaCargar('adminA');
    const { body } = await cargarMia('adminB', { tipo: 'vacaciones', desde: q(0), hasta: q(4), autorizado_id: usuarios.adminA.id });
    assert.ok(body.success, JSON.stringify(body));
    assert.equal((await cargarMia('adminA', { tipo: 'medica', desde: q(0), hasta: q(9) })).status, 201);
    assert.deepEqual((await deConfiguracion('adminA')).map((l) => [l.desde, l.hasta]), [[q(0), q(9)]]);

    const res = await corregirMia('adminB', body.data.id, { tipo: 'vacaciones', desde: q(0), hasta: q(8) });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const [despues] = await deConfiguracion('adminB');
    assert.deepEqual([despues.desde, despues.hasta, despues.autorizado_id], [q(0), q(8), usuarios.adminA.id]);
    // Elegirla de nuevo sí se controla: sacarla y volver a ponerla da el 409 en el campo, sin guardar nada
    const sinNadie = await corregirMia('adminB', body.data.id, { tipo: 'vacaciones', desde: q(0), hasta: q(8), autorizado_id: null });
    assert.equal(sinNadie.status, 200, JSON.stringify(sinNadie.body));
    const antes = [await vinculosDe('adminB'), await deConfiguracion('adminB')];
    const elegida = await corregirMia('adminB', body.data.id,
      { tipo: 'vacaciones', desde: q(0), hasta: q(8), autorizado_id: usuarios.adminA.id });
    assert.equal(elegida.status, 409);
    assert.equal(elegida.body.campo, 'autorizado_id');
    assert.deepEqual([await vinculosDe('adminB'), await deConfiguracion('adminB')], antes);
  });

  // Decisión del usuario (27/10/2026): a la persona autorizada, el cálculo previo le dice, sin frenarla, que los días que no
  // esté no se presentan notas: una línea por cada licencia del firmante (sin anular, que no terminó) con la que se pisa
  it('el cálculo previo se lo avisa a la persona autorizada del firmante, una línea por licencia que se pisa', async () => {
    await comoTitular('adminB');
    await listoParaCargar('adminA');
    await listoParaCargar('editor');
    const delFirmante = (desde, hasta, autorizado, anulada = 0) => query(
      'INSERT INTO usuarios_licencias (usuario_id, desde, hasta, autorizado_id, autorizado_at, anulada) VALUES (?, ?, ?, ?, ?, ?)',
      [usuarios.adminB.id, desde, hasta, usuarios[autorizado].id, `${hoy} 10:00:00`, anulada]
    );
    await delFirmante(q(0), q(4), 'adminA');
    await delFirmante(q(7), q(8), 'adminA');
    await delFirmante(q(9), q(9), 'adminA', 1);
    await delFirmante(q(11), q(11), 'editor');
    // Una de otra persona que no es el firmante titular, con ella como autorizada (de antes de un cambio de titular)
    await query('INSERT INTO usuarios_licencias (usuario_id, desde, hasta, autorizado_id) VALUES (?, ?, ?, ?)',
      [usuarios.superadmin.id, q(10), q(10), usuarios.adminA.id]);
    const avisos = async (clave, fechas) => {
      const res = await calcularMia(clave, { tipo: 'medica', ...fechas });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      return res.body.data.paso.avisos;
    };

    assert.deepEqual(await avisos('adminA', { desde: q(0), hasta: q(4) }),
      [AVISO_DEL_PASO, textoAutorizadaDelFirmante(q(0), q(4))]);
    assert.deepEqual(await avisos('adminA', { desde: q(3), hasta: q(8) }),
      [AVISO_DEL_PASO, textoAutorizadaDelFirmante(q(0), q(4)), textoAutorizadaDelFirmante(q(7), q(8))]);
    // Sin pisarse, con una anulada o con la de quien no es el firmante titular, nada
    assert.deepEqual(await avisos('adminA', { desde: q(9), hasta: q(9) }), [AVISO_DEL_PASO]);
    assert.deepEqual(await avisos('adminA', { desde: q(10), hasta: q(10) }), [AVISO_DEL_PASO]);
    // Quien no es la persona autorizada de esa licencia, tampoco
    assert.deepEqual(await avisos('editor', { desde: q(0), hasta: q(4) }), [AVISO_DEL_PASO]);
    assert.deepEqual(await avisos('editor', { desde: q(11), hasta: q(11) }), [AVISO_DEL_PASO, textoAutorizadaDelFirmante(q(11), q(11))]);

    // Al corregir una que ya pasó a Configuración, con las fechas corregidas
    const { body } = await cargarMia('adminA', { tipo: 'medica', desde: q(9), hasta: q(10) });
    assert.ok(body.success, JSON.stringify(body));
    assert.deepEqual(await avisos('adminA', { desde: q(4), hasta: q(10), id: body.data.id }),
      [AVISO_DEL_PASO, textoAutorizadaDelFirmante(q(0), q(4)), textoAutorizadaDelFirmante(q(7), q(8))]);
    // Se guarda igual
    const corregida = await corregirMia('adminA', body.data.id, { tipo: 'medica', desde: q(4), hasta: q(10) });
    assert.equal(corregida.status, 200, JSON.stringify(corregida.body));
    assert.deepEqual((await deConfiguracion('adminA')).map((l) => [l.desde, l.hasta]), [[q(4), q(10)]]);
  });

  it('otro rechazo de Configuración se guarda igual, sin pasar y con el motivo', async () => {
    await listoParaCargar('adminA');
    const desde = sumarDias(hoy, -300);
    const res = await cargarMia('adminA', { tipo: 'medica_extraordinaria', desde, hasta: sumarDias(desde, 365) });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual(vinculoDe((await vinculosDe('adminA'))[0]), [null, null, 'La licencia puede durar como máximo 365 días']);
    assert.deepEqual(await deConfiguracion('adminA'), []);
    assert.deepEqual((await filaDeLaLista('adminA', res.body.data.id, ANIO)).configuracion,
      { texto: textoNoPaso('La licencia puede durar como máximo 365 días'), insignia: 'aviso' });
  });

  it('una creada cuya copia no pasó y cuya licencia de Configuración ya terminó: la nota, el tipo y «Mostrar» se corrigen igual',
    async () => {
      // Las dos filas por SQL: la de Configuración terminó, y la de Mi espacio quedó con otro hasta y el motivo
      await listoParaCargar('adminA');
      const motivo = 'La fecha de fin tiene que ser ayer o posterior, y no anterior al inicio';
      const oficial = await deAdministracion('adminA', dia(-10), dia(-6));
      await query('UPDATE usuarios_licencias SET creado_por = ? WHERE id = ?', [usuarios.adminA.id, oficial]);
      const { insertId: id } = await query(
        `INSERT INTO mi_espacio_licencias (usuario_id, tipo, desde, hasta, licencia_oficial_id, oficial, sin_pasar)
         VALUES (?, 'medica', ?, ?, ?, 'creada', ?)`,
        [usuarios.adminA.id, dia(-10), dia(-7), oficial, motivo]
      );
      const antes = await deConfiguracion('adminA');
      const delAnio = Number(dia(-10).slice(0, 4));
      const esperada = {
        configuracion: { texto: `${textoEnConfiguracion(dia(-10), dia(-6))} ${textoNoPaso(motivo)}`, insignia: 'aviso' },
        puede_borrar: false, solo_hasta: false, fechas_fijas: true
      };
      const comoQueda = async () => {
        const { configuracion, puede_borrar: puedeBorrar, solo_hasta: soloHasta, fechas_fijas: fechasFijas } =
          await filaDeLaLista('adminA', id, delAnio);
        return { configuracion, puede_borrar: puedeBorrar, solo_hasta: soloHasta, fechas_fijas: fechasFijas };
      };
      assert.deepEqual(await comoQueda(), esperada);

      for (const cambio of [{ nota: 'Turno' }, { tipo: 'familiar' }, { tipo: 'familiar', mostrar: false }]) {
        const res = await corregirMia('adminA', id, { tipo: 'medica', desde: dia(-10), hasta: dia(-7), ...cambio });
        assert.equal(res.status, 200, `${JSON.stringify(cambio)}: ${JSON.stringify(res.body)}`);
        assert.deepEqual(res.body.avisos, []);
      }
      assert.deepEqual(await deConfiguracion('adminA'), antes);
      assert.deepEqual(vinculoDe((await vinculosDe('adminA'))[0]), [oficial, 'creada', motivo]);
      assert.deepEqual(await comoQueda(), esperada);
      // Otras fechas, no: ya terminó
      const otras = await corregirMia('adminA', id, { tipo: 'familiar', desde: dia(-10), hasta: dia(-8) });
      assert.equal(otras.status, 400);
      assert.deepEqual(otras.body, { success: false, error: MENSAJES_MI_ESPACIO.fechasFijas, campo: 'hasta' });
      // Las de Configuración, sí: vuelve a estar al día
      const alDia = await corregirMia('adminA', id, { tipo: 'familiar', desde: dia(-10), hasta: dia(-6) });
      assert.equal(alDia.status, 200, JSON.stringify(alDia.body));
      assert.deepEqual(vinculoDe((await vinculosDe('adminA'))[0]), [oficial, 'creada', null]);
      assert.deepEqual(await deConfiguracion('adminA'), antes);
    });

  it('una creada que empieza hoy: el desde queda fijo, el hasta se copia y todavía se puede borrar', async () => {
    await listoParaCargar('adminA');
    const { body } = await cargarMia('adminA', { tipo: 'medica', desde: hoy, hasta: dia(4) });
    assert.ok(body.success, JSON.stringify(body));
    const { id } = body.data;
    const fila = await filaDeLaLista('adminA', id, ANIO);
    assert.deepEqual([fila.puede_borrar, fila.solo_hasta, fila.fechas_fijas], [true, true, false]);

    const otroDesde = await corregirMia('adminA', id, { tipo: 'medica', desde: dia(1), hasta: dia(4) });
    assert.equal(otroDesde.status, 400);
    assert.deepEqual(otroDesde.body, { success: false, error: MENSAJES_MI_ESPACIO.soloHasta, campo: 'desde' });
    const otroHasta = await corregirMia('adminA', id, { tipo: 'medica', desde: hoy, hasta: dia(5) });
    assert.equal(otroHasta.status, 200, JSON.stringify(otroHasta.body));
    assert.deepEqual((await deConfiguracion('adminA')).map((l) => [l.desde, l.hasta, l.anulada]), [[hoy, dia(5), 0]]);
    assert.deepEqual(vinculoDe((await vinculosDe('adminA'))[0])[2], null);

    const borrar = await api.delete(`/mi-espacio/licencias/${id}`, como('adminA'));
    assert.equal(borrar.status, 200, JSON.stringify(borrar.body));
    assert.equal((await deConfiguracion('adminA'))[0].anulada, 1);
  });

  it('una creada que todavía no empezó, corregida toda al pasado: se anula en Configuración', async () => {
    await listoParaCargar('adminA');
    const { body } = await cargarMia('adminA', { tipo: 'medica', desde: q(0), hasta: q(2) });
    const res = await corregirMia('adminA', body.data.id, { tipo: 'medica', desde: dia(-10), hasta: dia(-8) });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal((await deConfiguracion('adminA'))[0].anulada, 1);
    assert.deepEqual(vinculoDe((await vinculosDe('adminA'))[0]), [null, null, null]);
    const [anulada] = await historialDe('adminA', 'licencia_anulada');
    assert.equal(anulada.actor_id, usuarios.adminA.id);
    assert.equal((await filaDeLaLista('adminA', body.data.id, Number(dia(-10).slice(0, 4)))).configuracion, null);
  });

  it('un rol que cambia entre la lectura previa y el bloqueo: la transacción vuelve a empezar con todos bloqueados', async () => {
    // El controlador en este proceso, con el pool de la base de prueba: la primera conexión que pide la transacción llega
    // después de que el lector pasó a admin, así que con lo leído bajo el bloqueo tiene que empezar de nuevo
    await conLectorConVinculo(async () => {
      await listoParaCargar('lector');
      const pedirConexion = pool.getConnection;
      const propia = Object.hasOwn(pool, 'getConnection');
      const primeras = [];
      let liberadas = 0;
      pool.getConnection = async function conRolCambiado() {
        if (primeras.length === 0) await query("UPDATE usuarios SET rol = 'admin' WHERE id = ?", [usuarios.lector.id]);
        const conexion = await pedirConexion.call(pool);
        const indice = primeras.length;
        primeras.push(null);
        const consultar = conexion.query.bind(conexion);
        conexion.query = (sql, ...resto) => {
          primeras[indice] ??= sql;
          return consultar(sql, ...resto);
        };
        const liberar = conexion.release.bind(conexion);
        conexion.release = () => {
          liberadas += 1;
          return liberar();
        };
        return conexion;
      };
      const respuesta = { status(codigo) { this.codigo = codigo; return this; }, json(cuerpo) { this.cuerpo = cuerpo; } };
      try {
        const pedido = { user: { userId: usuarios.lector.id }, body: { tipo: 'medica', desde: q(0), hasta: q(1) } };
        await controlador.cargarLicenciaMia(pedido, respuesta);
      } finally {
        if (propia) pool.getConnection = pedirConexion;
        else delete pool.getConnection;
      }
      assert.equal(respuesta.codigo, 201, JSON.stringify(respuesta.cuerpo));
      assert.equal(primeras.length, 2);
      assert.match(primeras[0], /WHERE id = \? FOR UPDATE/);
      assert.match(primeras[1], /ORDER BY id FOR UPDATE/);
      assert.equal(liberadas, 2);
      // Con el rol leído bajo el bloqueo, pasó a Configuración
      assert.deepEqual((await deConfiguracion('lector')).map((l) => [l.desde, l.hasta]), [[q(0), q(1)]]);
      assert.equal((await vinculosDe('lector')).length, 1);
    });
  });

  it('el doble envío: dos POST simultáneos iguales dejan una sola fila en cada tabla (Review Focus 3)', async () => {
    await listoParaVacaciones('adminA');
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      await query('DELETE FROM mi_espacio_licencias');
      await query('DELETE FROM usuarios_licencias');
      const cuerpo = { tipo: 'vacaciones', desde: q(0), hasta: q(4) };
      const respuestas = await Promise.all([cargarMia('adminA', cuerpo), cargarMia('adminA', cuerpo)]);
      assert.deepEqual(respuestas.map((res) => res.status).sort(), [201, 400], JSON.stringify(respuestas.map((res) => res.body)));
      const mias = await vinculosDe('adminA');
      const oficiales = await deConfiguracion('adminA');
      assert.deepEqual([mias.length, oficiales.length], [1, 1], `vuelta ${vuelta}`);
      assert.equal(mias[0].licencia_oficial_id, oficiales[0].id);
    }
  });
});

// Las horas extras (spec, 3.7 y 3.10) y «Mis vacaciones y saldos» (sección 4): nunca tocan Configuración
const NO_ENCONTRADAS = { success: false, error: MENSAJES_MI_ESPACIO.noEncontradas };
// Las horas extras de una persona como quedaron en la base, también las dadas de baja (los TIME, cortados a 'HH:MM')
const horasGuardadasDe = async (clave) => (await query(
  `SELECT id, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, TIME_FORMAT(desde, '%H:%i') AS desde,
     TIME_FORMAT(hasta, '%H:%i') AS hasta, nota, activo
   FROM mi_espacio_horas_extras WHERE usuario_id = ? ORDER BY id`,
  [usuarios[clave].id]
)).map(fila => ({ ...fila, activo: Number(fila.activo) }));
// Los faltantes del Resumen (los textos)
const faltantesDe = async (clave) => {
  const res = await api.get('/mi-espacio/resumen', como(clave));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.data.faltantes;
};

describe('las horas extras', () => {
  it('un POST el sábado de 22:00 a 01:30 da 201 y GET /horas-extras lo cuenta en su mes con 3,5 horas; corregirlas da 200',
    async () => {
      await listoParaCargar('adminA');
      const res = await api.post('/mi-espacio/horas-extras', { fecha: q(5), desde: '22:00', hasta: '01:30', nota: '  Evento  ' },
        como('adminA'));
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.deepEqual(Object.keys(res.body).sort(), ['data', 'message', 'success']);
      assert.equal(res.body.success, true);
      assert.equal(res.body.message, 'Horas extras cargadas.');
      const { id } = res.body.data;
      assert.ok(Number.isInteger(id) && id > 0);
      assert.deepEqual(await horasGuardadasDe('adminA'),
        [{ id, fecha: q(5), desde: '22:00', hasta: '01:30', nota: 'Evento', activo: 1 }]);

      // Pasa la medianoche: cuenta entera en el mes del día en que empezó
      const mes = q(5).slice(0, 7);
      const tabla = await api.get(`/mi-espacio/horas-extras?anio=${mes.slice(0, 4)}`, como('adminA'));
      assert.equal(tabla.status, 200, JSON.stringify(tabla.body));
      assert.equal(tabla.body.data.totales_por_mes[mes], '3,5 horas');
      const [fila] = tabla.body.data.dias_por_mes[mes];
      assert.deepEqual([fila.id, fila.fecha, fila.horario, fila.horas_texto, fila.nota],
        [id, q(5), '22:00 a 01:30', '3,5 horas', 'Evento']);

      // Corregirlas: no chocan consigo mismas, y sin nota queda null
      const corregida = await api.put(`/mi-espacio/horas-extras/${id}`, { fecha: q(5), desde: '21:00', hasta: '01:30' },
        como('adminA'));
      assert.equal(corregida.status, 200, JSON.stringify(corregida.body));
      assert.deepEqual(corregida.body, { success: true, data: { id }, message: 'Horas extras corregidas.' });
      assert.deepEqual(await horasGuardadasDe('adminA'),
        [{ id, fecha: q(5), desde: '21:00', hasta: '01:30', nota: null, activo: 1 }]);
    });

  it('una superpuesta y un horario que no es de a media hora dan 400 en desde; cada 400 con su campo y nada guardado',
    async () => {
      await listoParaCargar('adminA');
      const primera = await conHorasExtras('adminA', { fecha: q(5), desde: '22:00:00', hasta: '01:30:00' });
      const casos = [
        [{ fecha: q(5), desde: '21:00', hasta: '22:30' }, rechazo(textoHorarioSuperpuesto('22:00', '01:30'), 'desde')],
        [{ fecha: q(5), desde: '10:15', hasta: '11:00' }, rechazo(MENSAJES_MI_ESPACIO.horario, 'desde')],
        [{ fecha: '2026-02-30', desde: '10:00', hasta: '11:00' }, rechazo(MENSAJES_MI_ESPACIO.fecha, 'fecha')],
        [{ fecha: q(5), desde: '10:00', hasta: '11:00', nota: 'x'.repeat(201) }, rechazo(MENSAJES_MI_ESPACIO.nota, 'nota')]
      ];
      assert.equal(casos[0][1].error, 'Se superpone con las horas extras de 22:00 a 01:30 de ese día.');
      for (const [cuerpo, esperado] of casos) {
        const res = await api.post('/mi-espacio/horas-extras', cuerpo, como('adminA'));
        assert.equal(res.status, 400, JSON.stringify(cuerpo));
        assert.deepEqual(res.body, esperado, JSON.stringify(cuerpo));
      }
      // La corrección de otras del mismo día también choca
      const otra = await conHorasExtras('adminA', { fecha: q(5), desde: '10:00:00', hasta: '12:00:00' });
      const corregida = await api.put(`/mi-espacio/horas-extras/${otra}`, { fecha: q(5), desde: '20:00', hasta: '23:00' },
        como('adminA'));
      assert.equal(corregida.status, 400);
      assert.deepEqual(corregida.body, rechazo(textoHorarioSuperpuesto('22:00', '01:30'), 'desde'));
      assert.deepEqual((await horasGuardadasDe('adminA')).map(fila => [fila.id, fila.desde, fila.hasta]),
        [[primera, '22:00', '01:30'], [otra, '10:00', '12:00']]);
      // Las de otra persona no chocan
      await listoParaCargar('adminB');
      const deB = await api.post('/mi-espacio/horas-extras', { fecha: q(5), desde: '22:00', hasta: '01:30' }, como('adminB'));
      assert.equal(deB.status, 201, JSON.stringify(deB.body));
    });

  it('cargar y corregir piden la modalidad y el arranque (campo null); borrar no los pide', async () => {
    await conAnio('adminA', ANIO, 20);
    const cuerpo = { fecha: q(5), desde: '10:00', hasta: '12:00' };
    const sinArranque = await api.post('/mi-espacio/horas-extras', cuerpo, como('adminA'));
    assert.equal(sinArranque.status, 400);
    assert.deepEqual(sinArranque.body, rechazo(MENSAJES_MI_ESPACIO.sinArranque, null));
    const sinVinculo = await api.post('/mi-espacio/horas-extras', cuerpo, como('lector'));
    assert.equal(sinVinculo.status, 400);
    assert.deepEqual(sinVinculo.body, rechazo(MENSAJES_MI_ESPACIO.sinModalidad, null));
    assert.equal((await horasGuardadasDe('adminA')).length + (await horasGuardadasDe('lector')).length, 0);

    const deA = await conHorasExtras('adminA', { fecha: q(5), desde: '19:00:00', hasta: '22:00:00' });
    const delLector = await conHorasExtras('lector', { fecha: q(5), desde: '19:00:00', hasta: '22:00:00' });
    for (const [clave, id, mensaje] of [['adminA', deA, MENSAJES_MI_ESPACIO.sinArranque],
      ['lector', delLector, MENSAJES_MI_ESPACIO.sinModalidad]]) {
      const corregir = await api.put(`/mi-espacio/horas-extras/${id}`, cuerpo, como(clave));
      assert.equal(corregir.status, 400, clave);
      assert.deepEqual(corregir.body, rechazo(mensaje, null), clave);
      const borrar = await api.delete(`/mi-espacio/horas-extras/${id}`, como(clave));
      assert.equal(borrar.status, 200, `${clave} ${JSON.stringify(borrar.body)}`);
      assert.deepEqual((await horasGuardadasDe(clave)).map(fila => [fila.desde, fila.activo]), [['19:00', 0]], clave);
    }
  });

  it('lo ajeno es 404: el PUT y el DELETE sobre unas de adminB, un id que no sirve, uno que no existe y unas dadas de baja',
    async () => {
      await listoParaCargar('adminA');
      const ajenas = await conHorasExtras('adminB', { fecha: q(5), desde: '10:00:00', hasta: '12:00:00' });
      const dadasDeBaja = await conHorasExtras('adminA', { fecha: q(6), desde: '10:00:00', hasta: '12:00:00', activo: 0 });
      const cuerpo = { fecha: q(5), desde: '14:00', hasta: '15:00' };
      for (const id of [ajenas, 'abc', '1e3', '0', '-1', '1.5', 999999, dadasDeBaja]) {
        const corregir = await api.put(`/mi-espacio/horas-extras/${id}`, cuerpo, como('adminA'));
        assert.equal(corregir.status, 404, `PUT ${id}`);
        assert.deepEqual(corregir.body, NO_ENCONTRADAS, `PUT ${id}`);
        const borrar = await api.delete(`/mi-espacio/horas-extras/${id}`, como('adminA'));
        assert.equal(borrar.status, 404, `DELETE ${id}`);
        assert.deepEqual(borrar.body, NO_ENCONTRADAS, `DELETE ${id}`);
      }
      // El 404 va antes que la validación: con un cuerpo que no sirve, también
      const invalida = await api.put(`/mi-espacio/horas-extras/${ajenas}`, { fecha: 'x' }, como('adminA'));
      assert.equal(invalida.status, 404);
      assert.deepEqual((await horasGuardadasDe('adminB')).map(fila => [fila.fecha, fila.desde, fila.hasta, fila.activo]),
        [[q(5), '10:00', '12:00', 1]]);
      assert.deepEqual((await horasGuardadasDe('adminA')).map(fila => [fila.id, fila.activo]), [[dadasDeBaja, 0]]);
    });

  it('borrar unas horas extras deja un faltante, sin frenar (corregirlas, tampoco)', async () => {
    await listoParaCargar('adminA');
    // El franco del lunes q(0), cargado sin el mes de sus horas, sale de las 7 horas extras de dos meses antes (el respaldo de
    // mesHorasDe); el faltante dice el mes de las horas (spec 2026-12-14-mi-espacio-franco-plazo, 6.3)
    const mesDeUso = q(0).slice(0, 7);
    const trabajado = `${mesMas(mesDeUso, -2)}-10`;
    const id = await conHorasExtras('adminA', { fecha: trabajado, desde: '14:00:00', hasta: '21:00:00' });
    await conLicencia('adminA', { tipo: 'franco', desde: q(0) });
    assert.deepEqual(await faltantesDe('adminA'), []);
    const faltante = `Revisá tus francos de ${mesEnFrase(mesMas(mesDeUso, -2))}: cargaste 1 y no corresponde ninguno.`;

    const corregida = await api.put(`/mi-espacio/horas-extras/${id}`, { fecha: trabajado, desde: '14:00', hasta: '20:00' },
      como('adminA'));
    assert.equal(corregida.status, 200, JSON.stringify(corregida.body));
    assert.deepEqual(await faltantesDe('adminA'), [faltante]);
    const devuelta = await api.put(`/mi-espacio/horas-extras/${id}`, { fecha: trabajado, desde: '14:00', hasta: '21:00' },
      como('adminA'));
    assert.equal(devuelta.status, 200, JSON.stringify(devuelta.body));
    assert.deepEqual(await faltantesDe('adminA'), []);

    const res = await api.delete(`/mi-espacio/horas-extras/${id}`, como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, { success: true, message: 'Horas extras borradas.' });
    assert.deepEqual(await faltantesDe('adminA'), [faltante]);
    // Baja lógica: la fila queda con activo = 0 y deja de verse; ya dada de baja, 404
    assert.deepEqual((await horasGuardadasDe('adminA')).map(fila => [fila.id, fila.activo]), [[id, 0]]);
    const tabla = await api.get(`/mi-espacio/horas-extras?anio=${trabajado.slice(0, 4)}`, como('adminA'));
    assert.deepEqual(tabla.body.data.dias_por_mes, {});
    assert.equal((await api.delete(`/mi-espacio/horas-extras/${id}`, como('adminA'))).status, 404);
  });

  it('el doble envío: dos POST simultáneos que se superponen guardan uno solo (Review Focus 3)', async () => {
    await listoParaCargar('adminA');
    const cuerpos = [{ fecha: q(5), desde: '19:00', hasta: '22:00' }, { fecha: q(5), desde: '20:00', hasta: '23:00' }];
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      await query('DELETE FROM mi_espacio_horas_extras');
      const respuestas = await Promise.all(cuerpos.map(cuerpo => api.post('/mi-espacio/horas-extras', cuerpo, como('adminA'))));
      assert.deepEqual(respuestas.map(res => res.status).sort(), [201, 400], JSON.stringify(respuestas.map(res => res.body)));
      const guardadas = await horasGuardadasDe('adminA');
      assert.equal(guardadas.length, 1, `vuelta ${vuelta}`);
      // La que quedó es la del 201, y la otra choca con ella
      const [guardada] = guardadas;
      const ganadora = respuestas.findIndex(res => res.status === 201);
      assert.deepEqual([guardada.id, guardada.desde, guardada.hasta],
        [respuestas[ganadora].body.data.id, cuerpos[ganadora].desde, cuerpos[ganadora].hasta]);
      assert.deepEqual(respuestas[1 - ganadora].body, rechazo(textoHorarioSuperpuesto(guardada.desde, guardada.hasta), 'desde'));
    }
  });
});

describe('guardar el año', () => {
  const anioGuardadoDe = async (clave) => (await query(
    'SELECT anio, dias_vacaciones, estudios FROM mi_espacio_anios WHERE usuario_id = ? ORDER BY anio', [usuarios[clave].id]
  )).map(fila => [Number(fila.anio), Number(fila.dias_vacaciones), fila.estudios]);

  it('PUT /anio con 15 y secundario, y después GET; guardarlo de nuevo cambia la misma fila', async () => {
    const res = await api.put(`/mi-espacio/anio/${ANIO}`, { dias_vacaciones: 15, estudios: 'secundario' }, como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, {
      success: true, data: { anio: ANIO, dias_vacaciones: 15, estudios: 'secundario' }, message: 'Días del año guardados.'
    });
    const leido = await api.get(`/mi-espacio/anio/${ANIO}`, como('adminA'));
    assert.equal(leido.status, 200, JSON.stringify(leido.body));
    assert.deepEqual([leido.body.data.dias_vacaciones, leido.body.data.estudios, leido.body.data.heredado],
      [15, 'secundario', false]);

    // Un número como texto y «No estudio» (null): la misma fila
    const otra = await api.put(`/mi-espacio/anio/${ANIO}`, { dias_vacaciones: '25', estudios: null }, como('adminA'));
    assert.equal(otra.status, 200, JSON.stringify(otra.body));
    assert.deepEqual(otra.body.data, { anio: ANIO, dias_vacaciones: 25, estudios: null });
    assert.deepEqual(await anioGuardadoDe('adminA'), [[ANIO, 25, null]]);
  });

  // Solo las horas de franquicia de la fila de ese año (spec 2026-12-18-planta-transitoria): null con la fila en NULL y
  // undefined sin fila
  const horasDeFranquiciaGuardadasDe = async (usuarioId, anio) => {
    const [fila] = await query('SELECT horas_franquicia FROM mi_espacio_anios WHERE usuario_id = ? AND anio = ?',
      [usuarioId, anio]);
    return fila === undefined ? undefined : (fila.horas_franquicia === null ? null : Number(fila.horas_franquicia));
  };

  it('PUT /anio con horas_franquicia las guarda (también como texto) y responde lo validado', async () => {
    const res = await api.put(`/mi-espacio/anio/${ANIO}`, { dias_vacaciones: 20, estudios: null, horas_franquicia: 21 },
      como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.data, { anio: ANIO, dias_vacaciones: 20, estudios: null, horas_franquicia: 21 });
    assert.equal(res.body.message, 'Días del año guardados.');
    assert.equal(await horasDeFranquiciaGuardadasDe(usuarios.adminA.id, ANIO), 21);
    const leido = await api.get(`/mi-espacio/anio/${ANIO}`, como('adminA'));
    assert.equal(leido.body.data.horas_franquicia, 21);

    // Como texto, en otro año (una fila nueva)
    const texto = await api.put(`/mi-espacio/anio/${ANIO + 1}`, { dias_vacaciones: 20, estudios: null, horas_franquicia: '21' },
      como('adminA'));
    assert.equal(texto.status, 200, JSON.stringify(texto.body));
    assert.equal(texto.body.data.horas_franquicia, 21);
    assert.equal(await horasDeFranquiciaGuardadasDe(usuarios.adminA.id, ANIO + 1), 21);
  });

  // Review Focus 3: una pestaña con la página anterior manda solo los días y los estudios
  it('un PUT sin horas_franquicia deja las guardadas; sobre un año sin fila, la crea con NULL', async () => {
    const primero = await api.put(`/mi-espacio/anio/${ANIO}`, { dias_vacaciones: 20, estudios: null, horas_franquicia: 21 },
      como('adminA'));
    assert.equal(primero.status, 200, JSON.stringify(primero.body));

    const viejo = await api.put(`/mi-espacio/anio/${ANIO}`, { dias_vacaciones: 25, estudios: null }, como('adminA'));
    assert.equal(viejo.status, 200, JSON.stringify(viejo.body));
    assert.deepEqual(viejo.body.data, { anio: ANIO, dias_vacaciones: 25, estudios: null });
    assert.equal(Object.hasOwn(viejo.body.data, 'horas_franquicia'), false);
    assert.deepEqual(await anioGuardadoDe('adminA'), [[ANIO, 25, null]]);
    assert.equal(await horasDeFranquiciaGuardadasDe(usuarios.adminA.id, ANIO), 21);

    assert.equal(await horasDeFranquiciaGuardadasDe(usuarios.adminA.id, ANIO - 1), undefined);
    const nuevo = await api.put(`/mi-espacio/anio/${ANIO - 1}`, { dias_vacaciones: 25, estudios: null }, como('adminA'));
    assert.equal(nuevo.status, 200, JSON.stringify(nuevo.body));
    assert.equal(await horasDeFranquiciaGuardadasDe(usuarios.adminA.id, ANIO - 1), null);
    assert.deepEqual(await anioGuardadoDe('adminA'), [[ANIO - 1, 25, null], [ANIO, 25, null]]);
  });

  it('horas_franquicia que no sirven: 400 en su campo y la fila como estaba; los días van antes; sin vínculo, sinModalidad',
    async () => {
      await conAnio('adminA', ANIO, 20, null, 21);
      for (const mala of [0, 43, 7.5, 'x', '', null]) {
        const res = await api.put(`/mi-espacio/anio/${ANIO}`, { dias_vacaciones: 25, estudios: null, horas_franquicia: mala },
          como('adminA'));
        assert.equal(res.status, 400, JSON.stringify(mala));
        assert.deepEqual(res.body, rechazo(MENSAJES_MI_ESPACIO.horasFranquicia, 'horas_franquicia'), JSON.stringify(mala));
      }
      assert.equal(MENSAJES_MI_ESPACIO.horasFranquicia, 'Escribí un número entero de 1 a 42.');
      // Los días mal y las horas mal: el error es el de los días
      const dosMal = await api.put(`/mi-espacio/anio/${ANIO}`, { dias_vacaciones: 12, estudios: null, horas_franquicia: 0 },
        como('adminA'));
      assert.equal(dosMal.status, 400);
      assert.deepEqual(dosMal.body, rechazo(MENSAJES_MI_ESPACIO.diasVacaciones, 'dias_vacaciones'));
      // Ni los días ni las horas de esos pedidos se guardaron
      assert.deepEqual(await anioGuardadoDe('adminA'), [[ANIO, 20, null]]);
      assert.equal(await horasDeFranquiciaGuardadasDe(usuarios.adminA.id, ANIO), 21);

      const sinVinculo = await api.put(`/mi-espacio/anio/${ANIO}`, { dias_vacaciones: 20, estudios: null, horas_franquicia: 21 },
        como('lector'));
      assert.equal(sinVinculo.status, 400);
      assert.deepEqual(sinVinculo.body, rechazo(MENSAJES_MI_ESPACIO.sinModalidad, null));
      assert.equal(await horasDeFranquiciaGuardadasDe(usuarios.lector.id, ANIO), undefined);
    });

  it('con 21 guardadas: el tanque de la franquicia es de 21 y «Horas de franquicia» de «Para arrancar» llega hasta 21',
    async () => {
      const arranque = `${ANIO}-01-15`;
      await conArranque('adminA', arranque);
      await conAnio('adminA', ANIO, 20, null, 21);
      await conSaldo('adminA', 'franquicias', ANIO, '5.0');

      const resumen = await api.get('/mi-espacio/resumen', como('adminA'));
      assert.equal(resumen.status, 200, JSON.stringify(resumen.body));
      const tanque = resumen.body.data.tanques.otros.find(otro => otro.clave === 'franquicia');
      assert.deepEqual([tanque.total, tanque.de, tanque.valor], [21, 'de 21 horas', 16]);

      const saldo = await api.get('/mi-espacio/saldo-inicial', como('adminA'));
      assert.equal(saldo.status, 200, JSON.stringify(saldo.body));
      const campo = saldo.body.data.campos.find(otro => otro.clave === 'franquicias');
      assert.deepEqual([campo.maximo, campo.valor], [21, 5]);

      const campos = camposDelSaldoInicial({
        modalidad: 'planta', arranque, anios: [{ anio: ANIO, dias_vacaciones: 20, estudios: null, horas_franquicia: 21 }]
      });
      const saldos = { ...Object.fromEntries(campos.map(otro => [otro.clave, 0])), franquicias: 22 };
      const res = await api.put('/mi-espacio/saldo-inicial', { saldos }, como('adminA'));
      assert.equal(res.status, 400, JSON.stringify(res.body));
      assert.deepEqual(res.body, rechazo(textoSaldo(21), 'franquicias'));
    });

  // Review Focus 4: bajar las horas por debajo de lo usado se guarda; queda el faltante, y frena solo una franquicia de ese año
  it('bajar las horas por debajo de lo usado: 200, el faltante en el Resumen y ninguna franquicia más de ese año', async () => {
    await listoParaCargar('adminA', `${ANIO}-01-15`);
    await conSaldo('adminA', 'franquicias', ANIO, '30.0');
    const res = await api.put(`/mi-espacio/anio/${ANIO}`, { dias_vacaciones: 20, estudios: null, horas_franquicia: 21 },
      como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));

    const resumen = await api.get('/mi-espacio/resumen', como('adminA'));
    assert.equal(resumen.status, 200, JSON.stringify(resumen.body));
    assert.ok(resumen.body.data.faltantes.includes(`Revisá tus franquicias de ${ANIO}: suman 30 horas y el tope es 21.`),
      JSON.stringify(resumen.body.data.faltantes));
    const tanque = resumen.body.data.tanques.otros.find(otro => otro.clave === 'franquicia');
    assert.deepEqual([tanque.valor, tanque.de], [0, 'de 21 horas']);

    // Dos días hábiles del año, después del arranque: una médica sí se carga; una franquicia de ese año, no
    const habiles = [];
    for (let fecha = `${ANIO}-03-02`; habiles.length < 2; fecha = sumarDias(fecha, 1)) {
      if (esDiaHabil(fecha)) habiles.push(fecha);
    }
    const medica = await api.post('/mi-espacio/licencias', { tipo: 'medica', desde: habiles[0], hasta: habiles[0] },
      como('adminA'));
    assert.equal(medica.status, 201, JSON.stringify(medica.body));
    const franquicia = await api.post('/mi-espacio/licencias', { tipo: 'franquicia', desde: habiles[1], horas: 1 },
      como('adminA'));
    assert.equal(franquicia.status, 400, JSON.stringify(franquicia.body));
    assert.deepEqual(franquicia.body, rechazo(textoTope('franquicia', ANIO, 21), 'horas'));
  });

  it('contrato: el PUT con horas_franquicia las guarda y el Resumen no cambia', async () => {
    await listoParaCargar('editor', `${ANIO}-01-15`);
    const antes = await api.get('/mi-espacio/resumen', como('editor'));
    assert.equal(antes.status, 200, JSON.stringify(antes.body));
    const res = await api.put(`/mi-espacio/anio/${ANIO}`, { dias_vacaciones: 20, estudios: null, horas_franquicia: 21 },
      como('editor'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(await horasDeFranquiciaGuardadasDe(usuarios.editor.id, ANIO), 21);
    const despues = await api.get('/mi-espacio/resumen', como('editor'));
    assert.equal(despues.status, 200, JSON.stringify(despues.body));
    assert.deepEqual(despues.body, antes.body);
  });

  it('cada 400 con su campo y nada guardado; el año va antes que nada, también sin vínculo', async () => {
    const casos = [
      [ANIO, { dias_vacaciones: 12, estudios: null }, rechazo(MENSAJES_MI_ESPACIO.diasVacaciones, 'dias_vacaciones')],
      [ANIO, { dias_vacaciones: 15, estudios: 'otro' }, rechazo(MENSAJES_MI_ESPACIO.estudios, 'estudios')],
      [ANIO, { dias_vacaciones: 15 }, rechazo(MENSAJES_MI_ESPACIO.estudios, 'estudios')],
      [ANIO + 2, { dias_vacaciones: 15, estudios: null }, rechazo(MENSAJES_MI_ESPACIO.anio, 'anio')],
      ['abc', { dias_vacaciones: 15, estudios: null }, rechazo(MENSAJES_MI_ESPACIO.anio, 'anio')]
    ];
    for (const [anio, cuerpo, esperado] of casos) {
      const res = await api.put(`/mi-espacio/anio/${anio}`, cuerpo, como('adminA'));
      assert.equal(res.status, 400, `${anio} ${JSON.stringify(cuerpo)}`);
      assert.deepEqual(res.body, esperado, `${anio} ${JSON.stringify(cuerpo)}`);
    }
    const sinVinculo = await api.put(`/mi-espacio/anio/${ANIO}`, { dias_vacaciones: 15, estudios: null }, como('lector'));
    assert.equal(sinVinculo.status, 400);
    assert.deepEqual(sinVinculo.body, rechazo(MENSAJES_MI_ESPACIO.sinModalidad, null));
    const anioSinVinculo = await api.put('/mi-espacio/anio/abc', { dias_vacaciones: 15, estudios: null }, como('lector'));
    assert.deepEqual(anioSinVinculo.body, rechazo(MENSAJES_MI_ESPACIO.anio, 'anio'));
    assert.deepEqual([...await anioGuardadoDe('adminA'), ...await anioGuardadoDe('lector')], []);
  });

  it('bajar los días no se frena: deja un faltante en el Resumen', async () => {
    await listoParaCargar('adminA', `${ANIO}-01-15`);
    // Diez días hábiles de agosto, cubiertos por la primera mitad de la licencia del año (10 de 20, el 1/7)
    const habiles = [];
    for (let fecha = `${ANIO}-08-01`; habiles.length < 10; fecha = sumarDias(fecha, 1)) {
      if (esDiaHabil(fecha)) habiles.push(fecha);
    }
    await conLicencia('adminA', { tipo: 'vacaciones', desde: habiles[0], hasta: habiles[9] });
    assert.deepEqual(await faltantesDe('adminA'), []);

    // Con 10 días, la primera mitad es de 5: los otros 5 quedan sin cubrir
    const res = await api.put(`/mi-espacio/anio/${ANIO}`, { dias_vacaciones: 10, estudios: null }, como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(await faltantesDe('adminA'),
      [`Revisá tus vacaciones: para el ${formatoCorto(habiles[5])} faltan 5 días habilitados.`]);
  });
});

describe('guardar el saldo inicial', () => {
  const arranqueDe = async (clave) => (await query(
    "SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha FROM mi_espacio_arranque WHERE usuario_id = ?", [usuarios[clave].id]
  )).map(fila => fila.fecha);
  // [concepto, anio, cantidad], por concepto y año
  const ordenados = (filas) => [...filas].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]));
  const saldosDe = async (clave) => ordenados((await query(
    'SELECT concepto, anio, cantidad FROM mi_espacio_saldos WHERE usuario_id = ?', [usuarios[clave].id]
  )).map(fila => [fila.concepto, Number(fila.anio), Number(fila.cantidad)]));
  // Los campos de planta con 20 días en el año de hoy y el arranque de hoy
  const camposDePlanta = () => camposDelSaldoInicial({
    modalidad: 'planta', arranque: hoy, anios: [{ anio: ANIO, dias_vacaciones: 20, estudios: null }]
  });

  it('el primer PUT crea el arranque con hoy y guarda un saldo por campo', async () => {
    await conAnio('adminA', ANIO, 20);
    const campos = camposDePlanta();
    const saldos = Object.fromEntries(campos.map((campo, i) => [campo.clave, Math.min(campo.maximo, i + 1)]));
    const res = await api.put('/mi-espacio/saldo-inicial', { saldos }, como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, { success: true, data: { arranque: hoy }, message: 'Saldo inicial guardado.' });
    assert.deepEqual(await arranqueDe('adminA'), [hoy]);
    assert.deepEqual(await saldosDe('adminA'),
      ordenados(campos.map(campo => [campo.concepto, campo.anio, saldos[campo.clave]])));

    const leido = await api.get('/mi-espacio/saldo-inicial', como('adminA'));
    assert.equal(leido.body.data.arranque, hoy);
    assert.deepEqual(Object.fromEntries(leido.body.data.campos.map(campo => [campo.clave, campo.valor])), saldos);
  });

  it('una corrección cambia los valores y no la fecha: reemplaza todas las filas', async () => {
    const arranque = `${ANIO}-01-15`;
    await conArranque('editor', arranque);
    await conAnio('editor', ANIO, 20);
    await conSaldo('editor', 'vacaciones', ANIO - 1, '12.0');
    // Una fila que ya no es un campo: se borra
    await conSaldo('editor', 'vacaciones', ANIO - 5, '3.0');
    const campos = camposDelSaldoInicial({
      modalidad: 'contrato', arranque, anios: [{ anio: ANIO, dias_vacaciones: 20, estudios: null }]
    });
    assert.ok(campos.some(campo => campo.clave === 'horas_no_utilizadas'));
    // Lo que no es un campo no se guarda
    const saldos = { ...Object.fromEntries(campos.map(campo => [campo.clave, 0])), horas_no_utilizadas: '6.5', otra: 9 };
    const res = await api.put('/mi-espacio/saldo-inicial', { saldos }, como('editor'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.data, { arranque });
    assert.deepEqual(await arranqueDe('editor'), [arranque]);
    assert.deepEqual(await saldosDe('editor'), ordenados(campos.map(campo =>
      [campo.concepto, campo.anio, campo.clave === 'horas_no_utilizadas' ? 6.5 : 0])));
  });

  it('una clave que falta o que no sirve da 400 con su clave, y no guarda nada', async () => {
    await conAnio('adminA', ANIO, 20);
    const campos = camposDePlanta();
    const completos = Object.fromEntries(campos.map(campo => [campo.clave, 0]));
    const { medica, ...sinMedica } = completos;
    assert.equal(medica, 0);
    const casos = [
      [{ saldos: sinMedica }, rechazo(textoSaldo(25), 'medica')],
      [{ saldos: { ...completos, franquicias: 43 } }, rechazo(textoSaldo(42), 'franquicias')],
      // Un campo con ayuda (spec 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.8): su error es la ayuda
      [{}, rechazo(campos[0].ayuda, campos[0].clave)]
    ];
    // La licencia de este año, desde el 1/7 (antes, su campo no va)
    if (campos.some(campo => campo.clave === `vacaciones-${ANIO}`)) {
      casos.push([{ saldos: { ...completos, [`vacaciones-${ANIO}`]: 11 } },
        rechazo(`De 0 a 10: lo que se habilitó de la ${ANIO} hasta hoy.`, `vacaciones-${ANIO}`)]);
    }
    assert.equal(casos[0][1].error, 'Escribí un número de 0 a 25.');
    assert.equal(casos[2][1].error, 'De 0 a 30, el máximo de una licencia.');
    for (const [cuerpo, esperado] of casos) {
      const res = await api.put('/mi-espacio/saldo-inicial', cuerpo, como('adminA'));
      assert.equal(res.status, 400, JSON.stringify(cuerpo));
      assert.deepEqual(res.body, esperado, JSON.stringify(cuerpo));
    }
    assert.deepEqual([await arranqueDe('adminA'), await saldosDe('adminA')], [[], []]);
  });

  it('sin el año del arranque cargado da 400 en dias_vacaciones; con el arranque guardado, cuenta el de su año', async () => {
    const saldos = Object.fromEntries(camposDePlanta().map(campo => [campo.clave, 0]));
    const esperado = rechazo(MENSAJES_MI_ESPACIO.diasVacaciones, 'dias_vacaciones');
    const sinNinguno = await api.put('/mi-espacio/saldo-inicial', { saldos }, como('adminA'));
    assert.equal(sinNinguno.status, 400);
    assert.deepEqual(sinNinguno.body, esperado);
    // El de un año anterior, que valdría heredado, no alcanza: tiene que estar el del arranque
    await conAnio('adminA', ANIO - 1, 20);
    const conElAnterior = await api.put('/mi-espacio/saldo-inicial', { saldos }, como('adminA'));
    assert.deepEqual(conElAnterior.body, esperado);
    assert.deepEqual([await arranqueDe('adminA'), await saldosDe('adminA')], [[], []]);

    // Con el arranque guardado en el año anterior, alcanza con ese año (los campos, con ese arranque)
    const arranque = `${ANIO - 1}-03-10`;
    await conArranque('adminA', arranque);
    const campos = camposDelSaldoInicial({
      modalidad: 'planta', arranque, anios: [{ anio: ANIO - 1, dias_vacaciones: 20, estudios: null }]
    });
    const res = await api.put('/mi-espacio/saldo-inicial',
      { saldos: Object.fromEntries(campos.map(campo => [campo.clave, 1])) }, como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.data, { arranque });
    assert.deepEqual(await saldosDe('adminA'), ordenados(campos.map(campo => [campo.concepto, campo.anio, 1])));
  });

  it('el lector sin vínculo recibe 400 sinModalidad, y no se guarda nada', async () => {
    const res = await api.put('/mi-espacio/saldo-inicial', { saldos: {} }, como('lector'));
    assert.equal(res.status, 400);
    assert.deepEqual(res.body, rechazo(MENSAJES_MI_ESPACIO.sinModalidad, null));
    assert.deepEqual([await arranqueDe('lector'), await saldosDe('lector')], [[], []]);
  });

  it('el doble envío: dos PUT simultáneos dan 200 y dejan un solo arranque y un saldo por campo (Review Focus 3)', async () => {
    await conAnio('adminA', ANIO, 20);
    const campos = camposDePlanta();
    const saldos = Object.fromEntries(campos.map(campo => [campo.clave, 1]));
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      await query('DELETE FROM mi_espacio_saldos');
      await query('DELETE FROM mi_espacio_arranque');
      const respuestas = await Promise.all([0, 1].map(() => api.put('/mi-espacio/saldo-inicial', { saldos }, como('adminA'))));
      assert.deepEqual(respuestas.map(res => res.status), [200, 200], JSON.stringify(respuestas.map(res => res.body)));
      for (const res of respuestas) assert.deepEqual(res.body.data, { arranque: hoy });
      assert.deepEqual(await arranqueDe('adminA'), [hoy], `vuelta ${vuelta}`);
      assert.deepEqual(await saldosDe('adminA'), ordenados(campos.map(campo => [campo.concepto, campo.anio, 1])), `vuelta ${vuelta}`);
    }
  });
});

// «Hoy no están» (spec, sección 7): lo que ven los compañeros (administración) de las ausencias de día entero de los demás,
// sin el tipo, la nota ni un id
const DIAS_DE_LA_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const diaYMes = (fecha) => `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`;
const vueltaTexto = (fecha) => `Vuelve el ${DIAS_DE_LA_SEMANA[new Date(`${fecha}T12:00:00Z`).getUTCDay()]} ${diaYMes(fecha)}`;
const ausente = (nombre, desde, hasta, vuelve) =>
  ({ nombre, desde, hasta, vuelve, texto: `${nombre} no está`, vuelve_texto: vueltaTexto(vuelve) });
const CLAVES_DEL_AUSENTE = ['nombre', 'desde', 'hasta', 'vuelve', 'texto', 'vuelve_texto'];

describe('«Hoy no están»', () => {
  const ausentes = (clave, desde, hasta) => api.get(`/mi-espacio/ausentes?desde=${desde}&hasta=${hasta}`, como(clave));

  it('el tipo no sale: cada ausente trae solo el nombre, las fechas, la vuelta y sus textos (antiobjetivo)', async () => {
    assert.equal(vueltaTexto(q(7)), `Vuelve el lunes ${diaYMes(q(7))}`);
    // Unas vacaciones y una médica seguidas (separadas solo por el fin de semana): una sola ausencia
    await conLicencia('adminB', { tipo: 'vacaciones', desde: q(0), hasta: q(4), nota: 'Viaje a la costa' });
    await conLicencia('adminB', { tipo: 'medica', desde: q(7), hasta: q(8), nota: 'Turno con la doctora' });
    const res = await ausentes('adminA', q(0), q(4));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, {
      success: true, data: { puede_ver: true, ausentes: [ausente('Martín', q(0), q(8), q(9))] }
    });
    for (const cada of res.body.data.ausentes) assert.deepEqual(Object.keys(cada), CLAVES_DEL_AUSENTE);
    // Ningún tipo, por su clave ni por su nombre (así el próximo tipo entra solo), ni «médica» suelta, ni las palabras de las
    // notas; en minúsculas, el texto y la palabra («atención médica» o «Familiar» también se ven)
    const texto = JSON.stringify(res.body).toLowerCase();
    for (const nada of [...TIPOS_LICENCIA, ...Object.values(NOMBRES_TIPO), 'médica', 'Viaje', 'Turno']) {
      assert.ok(!texto.includes(nada.toLowerCase()), nada);
    }

    // Pedida solo por el último día, se ve entera: desde el primer día y con su vuelta
    const delFinal = await ausentes('adminA', q(8), q(8));
    assert.deepEqual(delFinal.body.data.ausentes, [ausente('Martín', q(0), q(8), q(9))]);
    // Y fuera de ella, nadie
    const despues = await ausentes('adminA', q(9), q(11));
    assert.deepEqual(despues.body.data, { puede_ver: true, ausentes: [] });
  });

  it('solo administración: el lector y el colaborador no ven a nadie; de los demás, lo de día entero que se muestra',
    async () => {
      // Lo que se ve: una médica de adminB y la franquicia de 7 horas del superadmin (el '7.0' del DECIMAL)
      await conLicencia('adminB', { tipo: 'medica', desde: q(1) });
      await conLicencia('superadmin', { tipo: 'franquicia', desde: q(2), horas: '7.0' });
      // Lo que no: las del lector y el colaborador (aunque digan mostrar = 1), la de adminB con mostrar = 0, la franquicia
      // de 3 horas del editor, una dada de baja y una fuera del rango
      await conLicencia('lector', { tipo: 'medica', desde: q(1) });
      await conLicencia('colab', { tipo: 'medica', desde: q(1) });
      await conLicencia('adminB', { tipo: 'familiar', desde: q(3), mostrar: 0 });
      await conLicencia('editor', { tipo: 'franquicia', desde: q(2), horas: '3.0' });
      await conLicencia('editor', { tipo: 'medica', desde: q(3), activo: 0 });
      await conLicencia('editor', { tipo: 'medica', desde: q(9) });
      // La de quien mira no la ve él; la ven los demás
      await conLicencia('adminA', { tipo: 'medica', desde: q(1) });

      const deA = await ausentes('adminA', q(0), q(4));
      assert.equal(deA.status, 200, JSON.stringify(deA.body));
      assert.deepEqual(deA.body.data, { puede_ver: true, ausentes: [
        ausente('Martín', q(1), q(1), q(2)), ausente('Diego', q(2), q(2), q(3))
      ] });
      const delEditor = await ausentes('editor', q(0), q(4));
      assert.deepEqual(delEditor.body.data.ausentes, [
        ausente('Laura', q(1), q(1), q(2)), ausente('Martín', q(1), q(1), q(2)),
        ausente('Diego', q(2), q(2), q(3))
      ]);
      for (const clave of ['lector', 'colab']) {
        const res = await ausentes(clave, q(0), q(4));
        assert.equal(res.status, 200, clave);
        assert.deepEqual(res.body, { success: true, data: { puede_ver: false, ausentes: [] } }, clave);
      }

      // Una persona dada de baja, o que dejó de ser de administración, no se ve
      try {
        await query('UPDATE usuarios SET activo = 0 WHERE id = ?', [usuarios.superadmin.id]);
        await query("UPDATE usuarios SET rol = 'lector' WHERE id = ?", [usuarios.adminB.id]);
        const sinEllos = await ausentes('adminA', q(0), q(4));
        assert.deepEqual(sinEllos.body.data, { puede_ver: true, ausentes: [] });
      } finally {
        await query('UPDATE usuarios SET activo = 1 WHERE id = ?', [usuarios.superadmin.id]);
        await query("UPDATE usuarios SET rol = 'admin' WHERE id = ?", [usuarios.adminB.id]);
      }
    });

  it('la vuelta saltea un feriado de la tabla, y dos ausencias separadas solo por él son una', async () => {
    await conLicencia('adminB', { tipo: 'medica', desde: q(0), hasta: q(1) });
    const sinFeriado = await ausentes('adminA', q(0), q(1));
    assert.deepEqual(sinFeriado.body.data.ausentes, [ausente('Martín', q(0), q(1), q(2))]);

    await conFeriado({ fecha: q(2), nombre: 'Feriado de prueba' });
    const conElFeriado = await ausentes('adminA', q(0), q(1));
    assert.deepEqual(conElFeriado.body.data.ausentes, [ausente('Martín', q(0), q(1), q(3))]);
    assert.equal(conElFeriado.body.data.ausentes[0].vuelve_texto, `Vuelve el jueves ${diaYMes(q(3))}`);

    await conLicencia('adminB', { tipo: 'familiar', desde: q(3) });
    const unidas = await ausentes('adminA', q(0), q(1));
    assert.deepEqual(unidas.body.data.ausentes, [ausente('Martín', q(0), q(3), q(4))]);
  });

  it('el rango: hasta 93 días; con más, o con fechas que no sirven, 400 en fechas, también para el lector', async () => {
    const justo = await ausentes('adminA', q(0), sumarDias(q(0), 92));
    assert.equal(justo.status, 200, JSON.stringify(justo.body));
    const RANGO = rechazo('Elegí un rango de hasta 93 días.', 'fechas');
    const FECHA = rechazo(MENSAJES_MI_ESPACIO.fecha, 'fechas');
    const casos = [
      [`desde=${q(0)}&hasta=${sumarDias(q(0), 93)}`, RANGO],
      [`desde=${q(1)}&hasta=${q(0)}`, FECHA],
      [`desde=abc&hasta=${q(0)}`, FECHA],
      [`desde=${q(0)}&hasta=2026-02-30`, FECHA],
      [`desde=${q(0)}`, FECHA],
      ['', FECHA],
      [`desde=${q(0)}&desde=${q(1)}&hasta=${q(2)}`, FECHA],
      ['desde=1999-12-30&hasta=1999-12-31', FECHA]
    ];
    for (const clave of ['adminA', 'lector']) {
      for (const [consulta, esperado] of casos) {
        const res = await api.get(`/mi-espacio/ausentes?${consulta}`, como(clave));
        assert.equal(res.status, 400, `${clave} ${consulta}`);
        assert.deepEqual(res.body, esperado, `${clave} ${consulta}`);
      }
    }
  });

  // Decisión del usuario (27/10/2026): «Hoy no están» y «Mañana no están», por separado
  it('el Resumen: «Hoy y mañana» trae a los que no están hoy y, aparte, a los que empiezan mañana, para quien puede verlos',
    async () => {
      // De hoy a pasado mañana: solo en hoy, con su vuelta
      await conLicencia('adminB', { tipo: 'medica', desde: hoy, hasta: dia(2), nota: 'Turno con la doctora' });
      // Empieza mañana: solo en mañana
      await conLicencia('superadmin', { tipo: 'familiar', desde: dia(1) });
      // Ya volvió: no está
      await conLicencia('editor', { tipo: 'medica', desde: dia(-3), hasta: dia(-1) });
      const res = await api.get('/mi-espacio/resumen', como('adminA'));
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const { hoy_y_manana: hoyYManana } = res.body.data;
      assert.deepEqual(Object.keys(hoyYManana), ['ausentes_hoy', 'ausentes_manana', 'proximo_feriado', 'eventos']);
      assert.deepEqual(hoyYManana.ausentes_hoy, [ausente('Martín', hoy, dia(2), proximoDiaHabil(dia(3)))]);
      assert.deepEqual(hoyYManana.ausentes_manana, [ausente('Diego', dia(1), dia(1), proximoDiaHabil(dia(2)))]);
      for (const cada of [...hoyYManana.ausentes_hoy, ...hoyYManana.ausentes_manana]) {
        assert.deepEqual(Object.keys(cada), CLAVES_DEL_AUSENTE);
      }
      const texto = JSON.stringify(hoyYManana);
      for (const nada of ['medica', 'familiar', 'Turno']) assert.ok(!texto.includes(nada), nada);
      const delLector = await api.get('/mi-espacio/resumen', como('lector'));
      assert.equal(delLector.status, 200, JSON.stringify(delLector.body));
      assert.deepEqual(delLector.body.data.hoy_y_manana.ausentes_hoy, []);
      assert.deepEqual(delLector.body.data.hoy_y_manana.ausentes_manana, []);
    });
});

// El nombre de los compañeros (spec 2026-10-28-mi-espacio-agenda-onda, 5.1): el primer nombre, con la inicial del último
// apellido si otra persona de la administración activa tiene el mismo. Con su propia administración (inventada): las
// personas de administración del archivo se desactivan mientras tanto (la editora del archivo también es una Carla B.)
describe('el nombre corto de los compañeros', () => {
  const NOMBRES = Object.freeze({
    andrea: ['admin', 'Andrea Paula Molina'],
    carlaB: ['editor', 'Carla Inés Benítez'],
    carlaR: ['editor', 'Carla Ríos'],
    julian: ['admin', 'Julián Esteban Ferreyra']
  });
  const DEL_ARCHIVO = ['superadmin', 'adminA', 'adminB', 'editor'];
  let companeros;
  const de = (clave) => ({ token: companeros[clave].token });
  const ausenciaDe = (clave, desde, hasta = desde) => query(
    "INSERT INTO mi_espacio_licencias (usuario_id, tipo, desde, hasta, mostrar) VALUES (?, 'medica', ?, ?, 1)",
    [companeros[clave].id, desde, hasta]
  );
  const activa = (clave, activo) => query('UPDATE usuarios SET activo = ? WHERE id = ?', [activo, companeros[clave].id]);

  before(async () => {
    companeros = await crearUsuariosPrueba(api, Object.fromEntries(Object.entries(NOMBRES).map(([clave, [rol]]) => [clave, rol])));
    for (const [clave, [, nombre]] of Object.entries(NOMBRES)) {
      await query("UPDATE usuarios SET nombre_completo = ?, vinculo = 'planta_permanente' WHERE id = ?",
        [nombre, companeros[clave].id]);
    }
    await query('UPDATE usuarios SET activo = 0 WHERE id IN (?)', [DEL_ARCHIVO.map(clave => usuarios[clave].id)]);
  });

  after(async () => {
    await query('UPDATE usuarios SET activo = 1 WHERE id IN (?)', [DEL_ARCHIVO.map(clave => usuarios[clave].id)]);
    if (companeros) await limpiarDatosPrueba(companeros);
  });

  it('administracionActiva: solo las personas activas de superadmin, admin y editor, con el id y el nombre, por id', async () => {
    // El lector y el colaborador del archivo están activos, y las personas de administración del archivo, desactivadas
    const esperada = Object.keys(NOMBRES).map(clave => ({ id: companeros[clave].id, nombre: NOMBRES[clave][1] }))
      .sort((a, b) => a.id - b.id);
    assert.deepEqual(await datos.administracionActiva(), esperada);
    try {
      await activa('carlaR', 0);
      assert.deepEqual(await datos.administracionActiva(), esperada.filter(persona => persona.id !== companeros.carlaR.id));
    } finally {
      await activa('carlaR', 1);
    }
  });

  it('contextoDe suma la administración activa y el nombre corto de la persona; sin persona, null', async () => {
    const contexto = await datos.contextoDe(companeros.carlaB.id, hoy);
    assert.equal(contexto.persona.nombre_completo, 'Carla Inés Benítez');
    assert.equal(contexto.persona.nombre_corto, 'Carla B.');
    assert.deepEqual(contexto.administracion, await datos.administracionActiva());
    assert.equal((await datos.contextoDe(companeros.andrea.id, hoy)).persona.nombre_corto, 'Andrea');
    assert.equal((await datos.contextoDe(999999, hoy)).persona, null);
  });

  it('«Hoy no están»: «Carla B.» y «Carla R.»; con Carla Ríos desactivada, «Carla»', async () => {
    await ausenciaDe('carlaB', q(0), q(1));
    await ausenciaDe('carlaR', q(2));
    const res = await api.get(`/mi-espacio/ausentes?desde=${q(0)}&hasta=${q(4)}`, de('andrea'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.data, {
      puede_ver: true, ausentes: [ausente('Carla B.', q(0), q(1), q(2)), ausente('Carla R.', q(2), q(2), q(3))]
    });
    assert.equal(res.body.data.ausentes[0].texto, 'Carla B. no está');
    try {
      await activa('carlaR', 0);
      const sinElla = await api.get(`/mi-espacio/ausentes?desde=${q(0)}&hasta=${q(4)}`, de('andrea'));
      assert.deepEqual(sinElla.body.data, { puede_ver: true, ausentes: [ausente('Carla', q(0), q(1), q(2))] });
      assert.equal(sinElla.body.data.ausentes[0].texto, 'Carla no está');
    } finally {
      await activa('carlaR', 1);
    }
  });

  it('el Resumen: «Hoy y mañana» con el nombre corto; el encabezado sigue con el nombre completo', async () => {
    await ausenciaDe('carlaB', hoy);
    await ausenciaDe('carlaR', dia(1));
    const res = await api.get('/mi-espacio/resumen', de('andrea'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { hoy_y_manana: hoyYManana, persona } = res.body.data;
    assert.equal(hoyYManana.ausentes_hoy[0].texto, 'Carla B. no está');
    assert.deepEqual(hoyYManana.ausentes_hoy.map(cada => cada.nombre), ['Carla B.']);
    assert.deepEqual(hoyYManana.ausentes_manana.map(cada => cada.texto), ['Carla R. no está']);
    assert.equal(persona.nombre, 'Andrea Paula Molina');
  });

  it('la fila de una licencia: «Tus compañeros ven «Julián no está».», y la de una Carla, con su inicial', async () => {
    const deJulian = await ausenciaDe('julian', q(0), q(1));
    const res = await api.get(`/mi-espacio/licencias?anio=${ANIO_Q}`, de('julian'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const fila = res.body.data.licencias.find(cada => cada.id === deJulian.insertId);
    assert.equal(fila.mostrar_texto, 'Tus compañeros ven «Julián no está».');

    const deCarla = await ausenciaDe('carlaB', q(0), q(1));
    const deElla = await api.get(`/mi-espacio/licencias?anio=${ANIO_Q}`, de('carlaB'));
    assert.equal(deElla.status, 200, JSON.stringify(deElla.body));
    assert.equal(deElla.body.data.licencias.find(cada => cada.id === deCarla.insertId).mostrar_texto,
      'Tus compañeros ven «Carla B. no está».');
  });
});

// Lo que necesita el campo «Autorizo a presentar las Notas Digitales a:» (spec, sección 6): al firmante titular, lo mismo
// que le da GET /usuarios/licencias a Configuración
describe('los datos del campo del firmante', () => {
  beforeEach(async () => {
    await query('DELETE FROM usuarios_firmas');
    await query('UPDATE notas_digitales_config SET firmante_usuario_id = NULL');
  });

  it('el titular recibe las personas que puede autorizar con sus licencias, como en Configuración; los demás, soy_titular false',
    async () => {
      await comoTitular('adminA');
      for (const clave of ['adminA', 'adminB', 'editor']) await conFirma(clave);
      // Una licencia de Configuración de adminB: el formulario avisa si se superpone con la del titular
      await query('INSERT INTO usuarios_licencias (usuario_id, desde, hasta, creado_por) VALUES (?, ?, ?, ?)',
        [usuarios.adminB.id, q(0), q(4), usuarios.adminB.id]);

      const res = await api.get('/mi-espacio/firmante', como('adminA'));
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const { data } = res.body;
      assert.deepEqual(Object.keys(data), ['soy_titular', 'hoy', 'autorizables']);
      assert.deepEqual([data.soy_titular, data.hoy], [true, hoy]);
      // Por nombre: Carla Benítez (el editor, sin licencias) y Martín Ríos
      assert.deepEqual(data.autorizables.map(persona => persona.id), [usuarios.editor.id, usuarios.adminB.id]);
      assert.deepEqual(data.autorizables[0].ausencias, []);
      assert.deepEqual(data.autorizables[1], {
        id: usuarios.adminB.id, nombre_completo: 'Martín Ríos', licencias: [{ desde: q(0), hasta: q(4) }],
        ausencias: [{ desde: q(0), hasta: q(4), vuelve: q(7) }]
      });
      const deConfiguracion = await api.get('/usuarios/licencias', como('adminA'));
      assert.equal(deConfiguracion.status, 200, JSON.stringify(deConfiguracion.body));
      assert.deepEqual(data.autorizables, deConfiguracion.body.data.autorizables);

      for (const clave of ['adminB', 'superadmin', 'lector', 'colab']) {
        const otro = await api.get('/mi-espacio/firmante', como(clave));
        assert.equal(otro.status, 200, clave);
        assert.deepEqual(otro.body, { success: true, data: { soy_titular: false } }, clave);
      }
    });

  it('sin firmante titular elegido, nadie lo es', async () => {
    await conFirma('adminB');
    const res = await api.get('/mi-espacio/firmante', como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.data, { soy_titular: false });
  });
});

describe('la lectura (services/miEspacioDatos.js)', () => {
  it('estadoDe: solo lo activo de la persona, con los números, las fechas y las horas de la base convertidos', async () => {
    await conArranque('adminA', hoy);
    await conAnio('adminA', ANIO, 20, 'universitario');
    await conSaldo('adminA', 'franquicias', ANIO, '8.0');
    await conSaldo('adminA', 'vacaciones', ANIO - 1, '15.0');
    const franquicia = await conLicencia('adminA', { tipo: 'franquicia', desde: q(1), horas: '7.5', nota: 'Trámite' });
    const medica = await conLicencia('adminA', { tipo: 'medica', desde: q(2), hasta: q(3) });
    await conLicencia('adminA', { tipo: 'familiar', desde: q(7), activo: 0 });
    await conLicencia('adminB', { tipo: 'familiar', desde: q(8) });
    const extra = await conHorasExtras('adminA', { fecha: q(2), desde: '19:00:00', hasta: '22:30:00' });
    await conHorasExtras('adminA', { fecha: q(3), desde: '19:00:00', hasta: '22:00:00', activo: 0 });
    // Las salidas de la planilla se leen para cualquier modalidad: las reglas eligen cuáles cuentan
    const salida = await conSalida('adminA', { fecha: q(0), entrada: '08:02:00', salida: '16:20:00', nota: 'Cierre' });
    await conSalida('adminA', { fecha: q(1), salida: '17:00:00', activo: 0 });
    await conSalida('adminB', { fecha: q(0), salida: '16:00:00' });

    const estado = await datos.estadoDe(usuarios.adminA.id);
    const licencia = (id, tipo, desde, hasta, horas, nota = null, horas_acumuladas = null) => ({
      id, tipo, desde, hasta, horas, horas_acumuladas, mes_horas: null, fecha_parto: null, mostrar: 1, nota,
      licencia_oficial_id: null, oficial: null, sin_pasar: null
    });
    assert.deepEqual(estado, {
      modalidad: 'planta',
      arranque: hoy,
      anios: [{ anio: ANIO, dias_vacaciones: 20, estudios: 'universitario', horas_franquicia: null }],
      saldos: [
        { concepto: 'vacaciones', anio: ANIO - 1, cantidad: 15 },
        { concepto: 'franquicias', anio: ANIO, cantidad: 8 }
      ],
      licencias: [licencia(franquicia, 'franquicia', q(1), q(1), 7.5, 'Trámite'), licencia(medica, 'medica', q(2), q(3), null)],
      horasExtras: [{ id: extra, fecha: q(2), desde: '19:00', hasta: '22:30', nota: null }],
      salidas: [{ id: salida, fecha: q(0), entrada: '08:02', salida: '16:20', nota: 'Cierre', al_mes_anterior: false }],
      restituibles: [],
      restituciones: []
    });
  });

  it('estadoDe: las horas acumuladas de una carga de horas a favor llegan como número (0,5); las demás, null', async () => {
    await conArranque('adminB', hoy);
    const conAcumuladas = await conLicencia('adminB', { tipo: 'horas_a_favor', desde: q(1), horas: '7.0', horas_acumuladas: '0.5' });
    const sinAcumuladas = await conLicencia('adminB', { tipo: 'horas_a_favor', desde: q(2), horas: '3.0' });
    const estado = await datos.estadoDe(usuarios.adminB.id);
    assert.deepEqual(estado.licencias.map(fila => [fila.id, fila.horas, fila.horas_acumuladas]),
      [[conAcumuladas, 7, 0.5], [sinAcumuladas, 3, null]]);
    assert.strictEqual(typeof estado.licencias[0].horas_acumuladas, 'number');
    // Y por lote, igual
    const lote = await datos.estadosDe([usuarios.adminB.id]);
    assert.deepEqual(lote.get(usuarios.adminB.id).licencias.map(fila => fila.horas_acumuladas), [0.5, null]);
  });

  it('estadoDe: sin nada cargado ni vínculo, un estado vacío; de un id que no existe, también', async () => {
    const vacio = {
      modalidad: null, arranque: null, anios: [], saldos: [], licencias: [], horasExtras: [], salidas: [], restituibles: [],
      restituciones: []
    };
    assert.deepEqual(await datos.estadoDe(usuarios.lector.id), vacio);
    assert.deepEqual(await datos.estadoDe(999999), vacio);
  });

  it('estadosDe: varias personas en lote, cada una con lo suyo', async () => {
    await conArranque('adminB', hoy);
    await conLicencia('adminA', { tipo: 'medica', desde: q(0) });
    await conLicencia('adminB', { tipo: 'familiar', desde: q(1) });
    await conHorasExtras('editor', { fecha: q(2), desde: '08:00:00', hasta: '10:00:00' });
    await conSalida('editor', { fecha: q(3), salida: '16:46:00' });
    await conSalida('colab', { fecha: q(3), salida: '17:30:00' });

    const estados = await datos.estadosDe([usuarios.adminA.id, usuarios.adminB.id, usuarios.editor.id, 999999]);
    assert.deepEqual([...estados.keys()].sort((a, b) => a - b),
      [usuarios.adminA.id, usuarios.adminB.id, usuarios.editor.id].sort((a, b) => a - b));
    assert.deepEqual(estados.get(usuarios.adminA.id).licencias.map(fila => fila.tipo), ['medica']);
    assert.deepEqual([estados.get(usuarios.adminB.id).arranque, estados.get(usuarios.adminB.id).licencias.map(fila => fila.tipo)],
      [hoy, ['familiar']]);
    assert.equal(estados.get(usuarios.editor.id).modalidad, 'contrato');
    assert.deepEqual(estados.get(usuarios.editor.id).horasExtras.map(fila => [fila.desde, fila.hasta]), [['08:00', '10:00']]);
    // Las salidas de cada persona, solo las suyas (las del colaborador, que no se pidió, no están en ninguna)
    assert.deepEqual(estados.get(usuarios.editor.id).salidas.map(fila => [fila.fecha, fila.salida]), [[q(3), '16:46']]);
    assert.deepEqual(estados.get(usuarios.adminA.id).salidas, []);
    assert.deepEqual(estados.get(usuarios.adminB.id).salidas, []);
    assert.equal((await datos.estadosDe([])).size, 0);
  });

  // Los días restituidos (spec 2026-10-31-mi-espacio-dias-restituidos, 6): la foto de las cargas de la persona, activas o no,
  // y todos sus pedidos, activos o no (las tandas cuentan los dos), cada uno con la carga de la que sale aunque esté dada de
  // baja. Las fechas, inventadas: las de la maqueta (vacaciones del 11/12/2026 al 08/01/2027 y asuetos el 24 y el 31/12)
  describe('la foto y los pedidos de los días restituidos', () => {
    // Lo de una persona: unas vacaciones con dos días en la foto (el del 24/12 pedido y sellado, el del 31/12 abierto), la
    // carga de los días restituidos de ese pedido y unas vacaciones de 2025 dadas de baja, con su día en la foto y su pedido
    // dado de baja (un pedido borrado deja sus filas sin restitucion_id, con su tanda). Cargadas fuera de orden: la foto sale
    // por carga y fecha, y los pedidos por carga e id
    const conLoDeLosRestituidos = async (clave) => {
      const asueto24 = await conFeriado({ fecha: '2026-12-24', nombre: 'Asueto de prueba' });
      const asueto31 = await conFeriado({ fecha: '2026-12-31', nombre: 'Asueto de prueba' });
      const asuetoViejo = await conFeriado({ fecha: '2025-12-24', nombre: 'Asueto de prueba' });
      const vacaciones = await conLicencia(clave, { tipo: 'vacaciones', desde: '2026-12-11', hasta: '2027-01-08' });
      const restituidos = await conLicencia(clave, { tipo: 'restituidos', desde: '2027-04-12', hasta: '2027-04-12' });
      const borradas = await conLicencia(clave, { tipo: 'vacaciones', desde: '2025-12-22', hasta: '2026-01-09', activo: 0 });
      const borrado = await conRestitucion(clave, {
        licencia_id: borradas, anio: 2024, caso: 'restituir', dias: 1, primer_asueto: '2025-12-24', tanda: 0,
        fecha: '2026-03-02', activo: 0
      });
      const pedido = await conRestitucion(clave, {
        licencia_id: vacaciones, anio: 2024, caso: 'tomar', dias: 1, primer_asueto: '2026-12-24', tanda: 0,
        fecha: '2027-04-01', carga_id: restituidos
      });
      const abierto = await conRestituible({ licencia_id: vacaciones, feriado_id: asueto31, fecha: '2026-12-31' });
      const pedidoDia = await conRestituible({
        licencia_id: vacaciones, feriado_id: asueto24, fecha: '2026-12-24', tanda: 0, restitucion_id: pedido
      });
      const viejo = await conRestituible({ licencia_id: borradas, feriado_id: asuetoViejo, fecha: '2025-12-24', tanda: 0 });
      return {
        restituibles: [
          { id: pedidoDia, licencia_id: vacaciones, feriado_id: asueto24, fecha: '2026-12-24', tanda: 0, restitucion_id: pedido },
          { id: abierto, licencia_id: vacaciones, feriado_id: asueto31, fecha: '2026-12-31', tanda: null, restitucion_id: null },
          { id: viejo, licencia_id: borradas, feriado_id: asuetoViejo, fecha: '2025-12-24', tanda: 0, restitucion_id: null }
        ],
        restituciones: [
          {
            id: pedido, licencia_id: vacaciones, anio: 2024, caso: 'tomar', dias: 1, primer_asueto: '2026-12-24', tanda: 0,
            fecha: '2027-04-01', carga_id: restituidos, activo: 1,
            licencia: { tipo: 'vacaciones', desde: '2026-12-11', hasta: '2027-01-08', activo: 1 }
          },
          {
            id: borrado, licencia_id: borradas, anio: 2024, caso: 'restituir', dias: 1, primer_asueto: '2025-12-24', tanda: 0,
            fecha: '2026-03-02', carga_id: null, activo: 0,
            licencia: { tipo: 'vacaciones', desde: '2025-12-22', hasta: '2026-01-09', activo: 0 }
          }
        ]
      };
    };

    it('estadoDe: la foto y los pedidos, con los números como números, las fechas como AAAA-MM-DD y null donde corresponde',
      async () => {
        const esperado = await conLoDeLosRestituidos('adminA');
        const estado = await datos.estadoDe(usuarios.adminA.id);
        assert.deepEqual(estado.restituibles, esperado.restituibles);
        assert.deepEqual(estado.restituciones, esperado.restituciones);
        for (const fila of estado.restituibles) {
          for (const clave of ['id', 'licencia_id', 'feriado_id']) assert.strictEqual(typeof fila[clave], 'number', clave);
          assert.match(fila.fecha, FECHA);
        }
        for (const pedido of estado.restituciones) {
          for (const clave of ['id', 'licencia_id', 'anio', 'dias', 'tanda', 'activo']) {
            assert.strictEqual(typeof pedido[clave], 'number', clave);
          }
          for (const fecha of [pedido.primer_asueto, pedido.fecha, pedido.licencia.desde, pedido.licencia.hasta]) {
            assert.match(fecha, FECHA);
          }
          assert.strictEqual(typeof pedido.licencia.activo, 'number');
        }
        sinFechasConHora(estado.restituibles, 'restituibles');
        sinFechasConHora(estado.restituciones, 'restituciones');
        // Las licencias del estado siguen siendo solo las activas: la carga de los días restituidos, sí; las dadas de baja, no
        assert.deepEqual(estado.licencias.map(fila => fila.tipo), ['vacaciones', 'restituidos']);
      });

    it('estadosDe: en lote, cada persona con su foto y sus pedidos; sin nada, las dos listas vacías', async () => {
      const deA = await conLoDeLosRestituidos('adminA');
      const deB = await conLoDeLosRestituidos('adminB');
      const estados = await datos.estadosDe([usuarios.adminA.id, usuarios.adminB.id, usuarios.editor.id]);
      assert.deepEqual(
        [estados.get(usuarios.adminA.id).restituibles, estados.get(usuarios.adminA.id).restituciones],
        [deA.restituibles, deA.restituciones]
      );
      assert.deepEqual(
        [estados.get(usuarios.adminB.id).restituibles, estados.get(usuarios.adminB.id).restituciones],
        [deB.restituibles, deB.restituciones]
      );
      assert.deepEqual(
        [estados.get(usuarios.editor.id).restituibles, estados.get(usuarios.editor.id).restituciones], [[], []]
      );
      // El lote y el de una persona dan lo mismo
      const soloA = await datos.estadoDe(usuarios.adminA.id);
      assert.deepEqual([soloA.restituibles, soloA.restituciones], [deA.restituibles, deA.restituciones]);
    });
  });

  it('personaDe: las columnas de la persona, o null', async () => {
    assert.deepEqual(await datos.personaDe(usuarios.editor.id), {
      id: usuarios.editor.id, nombre_completo: 'Carla Benítez', rol: 'editor', vinculo: 'contrato',
      email: usuarios.editor.email, activo: 1
    });
    assert.equal(await datos.personaDe(999999), null);
  });

  it('feriadosPara: de tres años antes (o lo más viejo cargado) a dos años después (o lo más nuevo)', async () => {
    await conFeriado({ fecha: '2001-03-10', nombre: 'Feriado de prueba', se_repite: 1 });
    const enElAnio = (anio) => `${anio}-03-10`;
    const solos = await datos.feriadosPara([await datos.estadoDe(usuarios.adminA.id)], hoy);
    assert.ok(solos.has(enElAnio(ANIO - 3)) && solos.has(enElAnio(ANIO + 2)) && solos.has(`${ANIO - 3}-01-01`));
    assert.ok(!solos.has(enElAnio(ANIO - 4)) && !solos.has(enElAnio(ANIO + 3)));

    // Con una licencia vieja de una persona y unas horas extras lejanas de otra, el rango llega hasta ellas
    await conLicencia('adminA', { tipo: 'medica', desde: `${ANIO - 6}-05-04` });
    await conHorasExtras('adminB', { fecha: `${ANIO + 5}-05-04`, desde: '19:00:00', hasta: '20:00:00' });
    const estados = await datos.estadosDe([usuarios.adminA.id, usuarios.adminB.id]);
    for (const deLosEstados of [estados, [...estados.values()]]) {
      const conAmbas = await datos.feriadosPara(deLosEstados, hoy);
      assert.ok(conAmbas.has(enElAnio(ANIO - 6)) && conAmbas.has(enElAnio(ANIO + 5)));
      assert.ok(!conAmbas.has(enElAnio(ANIO - 7)) && !conAmbas.has(enElAnio(ANIO + 6)));
    }

    // Con las filas ya leídas no vuelve a leer: las que recibe son las que cuentan
    const sinLaTabla = await datos.feriadosPara([], hoy, []);
    assert.ok(sinLaTabla.has(`${ANIO}-12-25`) && !sinLaTabla.has(enElAnio(ANIO)));
  });

  it('feriadosPara: las salidas de la planilla de contrato también estiran el rango (spec 2026-10-27-mi-espacio-horas, 7)',
    async () => {
      await conFeriado({ fecha: '2001-03-10', nombre: 'Feriado de prueba', se_repite: 1 });
      const enElAnio = (anio) => `${anio}-03-10`;
      await conSalida('editor', { fecha: `${ANIO - 6}-05-04`, salida: '16:46:00' });
      await conSalida('editor', { fecha: `${ANIO + 5}-05-04`, entrada: '09:00:00', salida: '13:00:00' });
      // Una dada de baja no cuenta: no está en el estado
      await conSalida('editor', { fecha: `${ANIO + 8}-05-04`, salida: '16:00:00', activo: 0 });
      const feriados = await datos.feriadosPara([await datos.estadoDe(usuarios.editor.id)], hoy);
      assert.ok(feriados.has(enElAnio(ANIO - 6)) && feriados.has(enElAnio(ANIO + 5)));
      assert.ok(!feriados.has(enElAnio(ANIO - 7)) && !feriados.has(enElAnio(ANIO + 6)));
    });

  it('ausenciasVisibles: las filas de día entero que se muestran, de administración activa, sin quien mira y sin el tipo',
    async () => {
      await conLicencia('adminB', { tipo: 'vacaciones', desde: q(0), hasta: q(4), nota: 'Viaje' });
      await conLicencia('superadmin', { tipo: 'uso_autorizado', desde: q(1), horas: '7.0' });
      await conLicencia('superadmin', { tipo: 'horas_a_favor', desde: q(2), horas: '6.5' });
      await conLicencia('adminA', { tipo: 'medica', desde: q(1) });
      await conLicencia('lector', { tipo: 'medica', desde: q(1) });
      await conLicencia('editor', { tipo: 'medica', desde: q(7) });
      const filas = await datos.ausenciasVisibles(q(1), q(4), { excluir: usuarios.adminA.id });
      assert.deepEqual(filas, [
        { usuario_id: usuarios.adminB.id, nombre: 'Martín Ríos', desde: q(0), hasta: q(4) },
        { usuario_id: usuarios.superadmin.id, nombre: 'Diego Fernández', desde: q(1), hasta: q(1) }
      ]);
      // Sin excluir a nadie, también la de adminA
      const todas = await datos.ausenciasVisibles(q(1), q(1));
      assert.deepEqual(todas.map(fila => fila.nombre), ['Martín Ríos', 'Diego Fernández', 'Laura Gómez']);
    });

  it('contextoDe: la persona, lo que cargó, los feriados (con sus filas) y el cálculo', async () => {
    await conArranque('adminA', hoy);
    await conAnio('adminA', ANIO, 20);
    await conFeriado({ fecha: q(9), nombre: 'Feriado de prueba' });
    await conLicencia('adminA', { tipo: 'medica', desde: q(7), hasta: q(11) });
    const contexto = await datos.contextoDe(usuarios.adminA.id, hoy);
    assert.equal(contexto.persona.nombre_completo, 'Laura Gómez');
    assert.equal(contexto.estado.modalidad, 'planta');
    assert.ok(contexto.feriados instanceof Set && contexto.feriados.has(q(9)));
    assert.ok(contexto.filasFeriados.some(fila => fila.fecha === q(9)));
    // Cinco días de semana con un feriado en el medio: 4 días hábiles de atención médica (q(7) a q(11) nunca cruzan el año: el
    // 1/1 no es hábil)
    const medica = contexto.calculo.topes.find(uso => uso.tipo === 'medica');
    assert.deepEqual([medica.anio, medica.usados], [Number(q(7).slice(0, 4)), 4]);
  });
});

// La nota de una licencia (spec 2026-10-27-mi-espacio-licencia-word, secciones 2, 4 y 5): GET …/licencias/:id/nota (la fila
// de la lista, la hoja de la vista, la fecha y la aclaración) y GET …/licencias/:id/word (el .docx). Se arma en el momento,
// con lo que hay en la base al pedirla; la fecha es el día argentino de la última vez que se guardó la licencia
// (`updated_at`, un TIMESTAMP que la base guarda en UTC: Review Focus 1). Los errores, por la clave de notaDeLicencia: el uso
// autorizado, 404; una licencia de días sin ningún día hábil, 409; una que no arma una nota, 500 con el mensaje fijo
const TIPO_WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const SIN_NOTA = { success: false, error: MENSAJES_NOTA.sinNota };
const SIN_DIAS_HABILES = { success: false, error: MENSAJES_NOTA.sinDiasHabiles };
const ERROR_DE_LA_NOTA = { success: false, error: MENSAJES_NOTA.error };
const RENGLON_DEL_CONTRATADO = 'Personal contratado, cumpliendo funciones de';
const RENGLON_DE_LA_TRANSITORIA = 'Personal de planta transitoria, cumpliendo funciones de';

describe('la nota de una licencia', () => {
  beforeEach(async () => {
    await query("DELETE FROM usuarios_auditoria WHERE accion IN ('licencia_cargada', 'licencia_editada', 'licencia_anulada')");
    await query('DELETE FROM usuarios_firmas');
    await query('UPDATE notas_digitales_config SET firmante_usuario_id = NULL');
  });

  // Para cargar vacaciones: el arranque, el año y 20 días de la licencia del año anterior
  const listoParaVacaciones = async (clave) => {
    await listoParaCargar(clave);
    await conSaldo(clave, 'vacaciones', ANIO - 1, '20.0');
  };
  const cargarMia = (clave, cuerpo) => api.post('/mi-espacio/licencias', cuerpo, como(clave));
  const verNota = (clave, id) => api.get(`/mi-espacio/licencias/${id}/nota`, como(clave));
  const bajarWord = (clave, id) => api.get(`/mi-espacio/licencias/${id}/word`, como(clave));
  const lasDos = async (clave, id) => [await verNota(clave, id), await bajarWord(clave, id)];
  // El XML del cuerpo del Word (cada renglón de la nota es un solo run: los textos se leen enteros)
  const textoDelWord = async (buffer) => (await JSZip.loadAsync(buffer)).file('word/document.xml').async('string');
  // El updated_at de una licencia, puesto en un instante ('2026-10-28T01:30:00Z'), por SQL
  const guardadaEl = (id, instante) =>
    query('UPDATE mi_espacio_licencias SET updated_at = FROM_UNIXTIME(?) WHERE id = ?', [Date.parse(instante) / 1000, id]);
  // El cargo de una persona por SQL, mientras corre la prueba (los usuarios de prueba no tienen)
  const conCargo = async (clave, cargo, prueba) => {
    await query('UPDATE usuarios SET cargo = ? WHERE id = ?', [cargo, usuarios[clave].id]);
    try {
      await prueba();
    } finally {
      await query('UPDATE usuarios SET cargo = NULL WHERE id = ?', [usuarios[clave].id]);
    }
  };
  // La persona con otro vínculo, puesto por SQL, durante la prueba; después, el suyo de PERSONAS
  const conVinculo = async (clave, vinculo, prueba) => {
    await query('UPDATE usuarios SET vinculo = ? WHERE id = ?', [vinculo, usuarios[clave].id]);
    try {
      await prueba();
    } finally {
      await query('UPDATE usuarios SET vinculo = ? WHERE id = ?', [PERSONAS[clave][2], usuarios[clave].id]);
    }
  };

  it('GET …/nota: la fila de la lista, la hoja, la fecha de hoy y la aclaración; la nota de la licencia no va', async () => {
    await listoParaVacaciones('adminA');
    const carga = await cargarMia('adminA', { tipo: 'vacaciones', desde: q(0), hasta: q(4), nota: 'Turno con el dentista' });
    assert.equal(carga.status, 201, JSON.stringify(carga.body));
    const { id } = carga.body.data;

    const res = await verNota('adminA', id);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.success, true);
    assert.deepEqual(Object.keys(res.body.data).sort(), ['aclaracion', 'fecha', 'fila', 'html', 'lista']);
    const { fila, html, fecha, aclaracion, lista: enLaLista } = res.body.data;
    assert.equal(fila.id, id);
    // En qué lista quedó: solo si no es la del año de hoy
    assert.equal(enLaLista, ANIO_Q === ANIO ? null : `Está en la lista de ${ANIO_Q}.`);
    // La fila es la de la lista: el mismo armado, con Configuración y todo
    const lista = await api.get(`/mi-espacio/licencias?anio=${ANIO_Q}`, como('adminA'));
    assert.deepEqual(fila, lista.body.data.licencias.find((otra) => otra.id === id));
    assert.equal(fecha, hoy);
    assert.ok(html.includes('cinco (5) días hábiles'), html);
    assert.ok(html.includes('Laura Gómez'), html);
    assert.ok(!html.includes('dentista'), html);
    assert.ok(aclaracion.startsWith(`Lleva la fecha del ${formatoCorto(hoy)}`), aclaracion);
    sinFechasConHora(res.body.data);
  });

  it('GET …/nota dice en qué lista quedó una del año que viene; de una del año en curso, null (spec '
    + '2026-10-28-mi-espacio-licencia-anulada, 2.3)', async () => {
    await listoParaCargar('adminA');
    const delAnioQueViene = await conLicencia('adminA', { tipo: 'medica', desde: proximoDiaHabil(`${ANIO + 1}-03-01`) });
    const deEsteAnio = await conLicencia('adminA', { tipo: 'medica', desde: proximoDiaHabil(`${ANIO}-01-02`) });
    const queViene = await verNota('adminA', delAnioQueViene);
    assert.equal(queViene.status, 200, JSON.stringify(queViene.body));
    assert.equal(queViene.body.data.lista, `Está en la lista de ${ANIO + 1}.`);
    const deEste = await verNota('adminA', deEsteAnio);
    assert.equal(deEste.status, 200, JSON.stringify(deEste.body));
    assert.equal(deEste.body.data.lista, null);
  });

  it('GET /mi-espacio/licencias sin año: la lista del año en curso dice las de otros años que no terminaron (spec '
    + '2026-10-28-mi-espacio-licencia-anulada, 2.3 y 3.4)', async () => {
    await listoParaCargar('adminA');
    await conLicencia('adminA', { tipo: 'medica', desde: proximoDiaHabil(`${ANIO + 1}-03-01`) });
    // Una de otro año que ya terminó es historia, y una dada de baja no está
    await conLicencia('adminA', { tipo: 'medica', desde: proximoDiaHabil(`${ANIO - 1}-03-01`) });
    await conLicencia('adminA', { tipo: 'familiar', desde: proximoDiaHabil(`${ANIO + 1}-04-01`), activo: 0 });
    const res = await api.get('/mi-espacio/licencias', como('adminA'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.anio, ANIO);
    assert.deepEqual(res.body.data.otros_anios,
      [{ anio: ANIO + 1, cantidad: 1, texto: `También tenés 1 licencia cargada en ${ANIO + 1}.` }]);
    // Desde el año que viene, la del año que pasó ya terminó: no se anuncia
    const delQueViene = await api.get(`/mi-espacio/licencias?anio=${ANIO + 1}`, como('adminA'));
    assert.equal(delQueViene.status, 200, JSON.stringify(delQueViene.body));
    assert.deepEqual(delQueViene.body.data.otros_anios, []);
  });

  it('GET …/word: el .docx de Word con su nombre, que se abre y dice lo mismo, sin la nota de la licencia', async () => {
    await listoParaVacaciones('adminA');
    const carga = await cargarMia('adminA', { tipo: 'vacaciones', desde: q(0), hasta: q(4), nota: 'Turno con el dentista' });
    assert.equal(carga.status, 201, JSON.stringify(carga.body));

    const res = await bajarWord('adminA', carga.body.data.id);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), TIPO_WORD);
    assert.equal(res.headers.get('content-disposition'),
      `attachment; filename="Nota de licencia - Licencia anual ordinaria - ${q(0)}.docx"; `
      + `filename*=UTF-8''Nota%20de%20licencia%20-%20Licencia%20anual%20ordinaria%20-%20${q(0)}.docx`);
    assert.ok(Buffer.isBuffer(res.body));
    const xml = await textoDelWord(res.body);
    assert.ok(xml.includes('cinco (5) días hábiles'));
    assert.ok(xml.includes('Laura Gómez'));
    assert.ok(!xml.includes('dentista'));
  });

  it('la fecha es el día argentino del último guardado (a las 22:30, ese día); una corrección sin cambios no la mueve',
    async () => {
      await listoParaVacaciones('adminA');
      const cuerpo = { tipo: 'vacaciones', desde: q(0), hasta: q(4) };
      const carga = await cargarMia('adminA', cuerpo);
      assert.equal(carga.status, 201, JSON.stringify(carga.body));
      const { id } = carga.body.data;

      // El 28/10/2026 a la 01:30 en UTC son las 22:30 del 27/10 en Argentina: la nota no sale con el día siguiente
      await guardadaEl(id, '2026-10-28T01:30:00Z');
      const tarde = await verNota('adminA', id);
      assert.equal(tarde.status, 200, JSON.stringify(tarde.body));
      assert.equal(tarde.body.data.fecha, '2026-10-27');
      assert.ok(tarde.body.data.aclaracion.startsWith('Lleva la fecha del 27/10/2026,'), tarde.body.data.aclaracion);
      assert.ok(tarde.body.data.html.includes('Comodoro Rivadavia, 27 de octubre de 2026'), tarde.body.data.html);

      // Una corrección con los mismos datos no es una corrección: la fecha sigue
      await guardadaEl(id, '2025-06-10T15:00:00Z');
      const igual = await api.put(`/mi-espacio/licencias/${id}`, cuerpo, como('adminA'));
      assert.equal(igual.status, 200, JSON.stringify(igual.body));
      assert.equal((await verNota('adminA', id)).body.data.fecha, '2025-06-10');

      // Una con cambios la lleva a hoy, y la nota sale con lo nuevo
      const corregida = await api.put(`/mi-espacio/licencias/${id}`, { ...cuerpo, hasta: q(3) }, como('adminA'));
      assert.equal(corregida.status, 200, JSON.stringify(corregida.body));
      const nueva = await verNota('adminA', id);
      assert.equal(nueva.body.data.fecha, hoy);
      assert.ok(nueva.body.data.html.includes('cuatro (4) días hábiles'), nueva.body.data.html);
    });

  it('lo ajeno es 404 en las dos: de otra persona, dada de baja, un id que no sirve y uno que no existe', async () => {
    await listoParaVacaciones('adminA');
    const carga = await cargarMia('adminA', { tipo: 'vacaciones', desde: q(0), hasta: q(4) });
    assert.equal(carga.status, 201, JSON.stringify(carga.body));
    const { id } = carga.body.data;
    const otra = await cargarMia('adminA', { tipo: 'medica', desde: q(7), hasta: q(7) });
    assert.equal(otra.status, 201, JSON.stringify(otra.body));
    const borrada = otra.body.data.id;
    assert.equal((await api.delete(`/mi-espacio/licencias/${borrada}`, como('adminA'))).status, 200);

    for (const [clave, pedida] of [
      ['adminB', id], ['adminA', borrada], ['adminA', 'abc'], ['adminA', '0'], ['adminA', '-3'], ['adminA', '1.5'],
      ['adminA', '1e3'], ['adminA', 999999]
    ]) {
      for (const res of await lasDos(clave, pedida)) {
        assert.equal(res.status, 404, `${clave} ${pedida}`);
        assert.deepEqual(res.body, NO_ENCONTRADA, `${clave} ${pedida}`);
      }
    }
    // La suya, adminA la sigue bajando
    assert.deepEqual((await lasDos('adminA', id)).map((res) => res.status), [200, 200]);
  });

  it('el uso autorizado no tiene nota: 404 con su mensaje en las dos', async () => {
    const id = await conLicencia('editor', { tipo: 'uso_autorizado', desde: q(1), horas: '7.0' });
    for (const res of await lasDos('editor', id)) {
      assert.equal(res.status, 404);
      assert.deepEqual(res.body, SIN_NOTA);
    }
  });

  it('una licencia de días sin ningún día hábil (el fin de semana, por SQL, o un feriado cargado después): 409 en las dos',
    async () => {
      const finDeSemana = await conLicencia('adminA', { tipo: 'estudios', desde: q(5), hasta: q(6) });
      const enUnFeriado = await conLicencia('adminA', { tipo: 'medica', desde: q(2), hasta: q(2) });
      await conFeriado({ fecha: q(2), nombre: 'Feriado de prueba' });
      for (const id of [finDeSemana, enUnFeriado]) {
        for (const res of await lasDos('adminA', id)) {
          assert.equal(res.status, 409, `${id}`);
          assert.deepEqual(res.body, SIN_DIAS_HABILES);
        }
      }
    });

  it('los feriados cuentan: unas vacaciones que empiezan en un feriado dicen sus días hábiles y el primero', async () => {
    const id = await conLicencia('adminA', { tipo: 'vacaciones', desde: q(0), hasta: q(4) });
    await conFeriado({ fecha: q(0), nombre: 'Feriado de prueba' });
    const res = await verNota('adminA', id);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    // q(1) es el martes
    const desde = `a partir del día martes ${formatoLargo(q(1))}.`;
    assert.ok(res.body.data.html.includes(`cuatro (4) días hábiles correspondientes a mi licencia anual ordinaria, ${desde}`),
      res.body.data.html);
  });

  it('una licencia que no arma una nota (una persona sin nombre, por SQL): 500 con el mensaje fijo en las dos', async () => {
    const id = await conLicencia('colab', { tipo: 'medica', desde: q(0), hasta: q(1) });
    await query("UPDATE usuarios SET nombre_completo = '' WHERE id = ?", [usuarios.colab.id]);
    try {
      for (const res of await lasDos('colab', id)) {
        assert.equal(res.status, 500);
        assert.deepEqual(res.body, ERROR_DE_LA_NOTA);
      }
    } finally {
      await query('UPDATE usuarios SET nombre_completo = ? WHERE id = ?', [PERSONAS.colab[1], usuarios.colab.id]);
    }
  });

  it('sin modalidad, el lector arma la nota igual (la lista no la muestra); su firma no lleva el renglón del contratado',
    async () => {
      await conCargo('lector', 'Asistente de prueba', async () => {
        const id = await conLicencia('lector', { tipo: 'medica', desde: q(0), hasta: q(1) });
        const lista = await api.get(`/mi-espacio/licencias?anio=${ANIO_Q}`, como('lector'));
        assert.equal(lista.body.data.modalidad, null);

        const res = await verNota('lector', id);
        assert.equal(res.status, 200, JSON.stringify(res.body));
        assert.equal(res.body.data.fila.id, id);
        const { html } = res.body.data;
        assert.ok(html.includes('licencia por atención médica por dos (2) días hábiles'), html);
        assert.ok(html.includes('Sofía Paz') && html.includes('Asistente de prueba'), html);
        assert.ok(!html.includes(RENGLON_DEL_CONTRATADO), html);
      });
    });

  it('un lector baja la suya en Word', async () => {
    const id = await conLicencia('lector', { tipo: 'familiar', desde: q(2) });
    const res = await bajarWord('lector', id);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), TIPO_WORD);
    assert.ok((await textoDelWord(res.body)).includes('Sofía Paz'));
  });

  it('un contratado firma con el renglón del personal contratado; sin cargo, solo el nombre (leídos al armar la nota)',
    async () => {
      const id = await conLicencia('editor', { tipo: 'familiar', desde: q(2) });
      const sinCargo = await verNota('editor', id);
      assert.equal(sinCargo.status, 200, JSON.stringify(sinCargo.body));
      assert.ok(sinCargo.body.data.html.includes('Carla Benítez'), sinCargo.body.data.html);
      assert.ok(!sinCargo.body.data.html.includes(RENGLON_DEL_CONTRATADO), sinCargo.body.data.html);

      await conCargo('editor', 'Analista de prueba', async () => {
        const res = await verNota('editor', id);
        assert.equal(res.status, 200, JSON.stringify(res.body));
        assert.ok(res.body.data.html.includes(RENGLON_DEL_CONTRATADO), res.body.data.html);
        assert.ok(res.body.data.html.includes('Analista de prueba'), res.body.data.html);
        const xml = await textoDelWord((await bajarWord('editor', id)).body);
        assert.ok(xml.includes(RENGLON_DEL_CONTRATADO) && xml.includes('Analista de prueba'));
      });
    });

  // La planta transitoria (spec 2026-12-18-planta-transitoria): su renglón, como el del contratado
  it('la planta transitoria firma con su renglón; sin cargo, solo el nombre (leídos al armar la nota)', async () => {
    const id = await conLicencia('lector', { tipo: 'familiar', desde: q(2) });
    await conVinculo('lector', 'planta_transitoria', async () => {
      const sinCargo = await verNota('lector', id);
      assert.equal(sinCargo.status, 200, JSON.stringify(sinCargo.body));
      assert.ok(sinCargo.body.data.html.includes('Sofía Paz'), sinCargo.body.data.html);
      assert.ok(!sinCargo.body.data.html.includes('cumpliendo funciones de'), sinCargo.body.data.html);
      assert.ok(!(await textoDelWord((await bajarWord('lector', id)).body)).includes('cumpliendo funciones de'));

      await conCargo('lector', 'Analista de prueba', async () => {
        const res = await verNota('lector', id);
        assert.equal(res.status, 200, JSON.stringify(res.body));
        assert.ok(res.body.data.html.includes(`<p>Sofía Paz</p><p class="chico">${RENGLON_DE_LA_TRANSITORIA}</p>`
          + '<p>Analista de prueba</p>'), res.body.data.html);
        const xml = await textoDelWord((await bajarWord('lector', id)).body);
        assert.ok(xml.includes(RENGLON_DE_LA_TRANSITORIA) && xml.includes('Analista de prueba'));
        assert.ok(!xml.includes(RENGLON_DEL_CONTRATADO));
      });
    });
  });

  // Spec 2026-10-30-mi-espacio-horas-mes-anterior, 7. Inventado: la persona de contrato, con unas horas a favor del viernes
  // 05/02/2027 y dos salidas de febrero: la del martes 02/02 (16:20, 1,5 h), tildada «Sumar a enero», y la del miércoles 03/02,
  // sin tildar
  it('horas a favor: el día primero y la salida tildada «Sumar a enero» entre paréntesis, en la hoja y en el Word', async () => {
    const id = await conLicencia('editor', { tipo: 'horas_a_favor', desde: '2027-02-05', horas: '7.0' });
    await conSalida('editor', { fecha: '2027-02-02', salida: '16:20:00', al_mes_anterior: 1 });
    await conSalida('editor', { fecha: '2027-02-03', salida: '15:50:00' });
    const cuerpo = 'el usufructo de siete (7) horas a favor el día viernes 5 de febrero de 2027, correspondientes a las horas '
      + 'extras realizadas en enero de 2027 (incluidas las del martes 2 de febrero de 2027, sumadas a enero).';

    const res = await verNota('editor', id);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(res.body.data.html.includes(cuerpo), res.body.data.html);
    const word = await bajarWord('editor', id);
    assert.equal(word.status, 200);
    assert.ok((await textoDelWord(word.body)).includes(cuerpo));

    // Sin el tilde, sin paréntesis: el día sigue primero
    await query('UPDATE mi_espacio_salidas SET al_mes_anterior = 0 WHERE usuario_id = ?', [usuarios.editor.id]);
    const sinTilde = await verNota('editor', id);
    assert.equal(sinTilde.status, 200, JSON.stringify(sinTilde.body));
    assert.ok(sinTilde.body.data.html.includes('el usufructo de siete (7) horas a favor el día viernes 5 de febrero de 2027, '
      + 'correspondientes a las horas extras realizadas en enero de 2027.'), sinTilde.body.data.html);
  });

  it('datosDeLaNota: el día argentino del guardado y la firma; de otra persona, dada de baja o con un id que no sirve, null',
    async () => {
      const id = await conLicencia('editor', { tipo: 'medica', desde: q(0) });
      await guardadaEl(id, '2026-10-28T01:30:00Z');
      assert.deepEqual(await datos.datosDeLaNota(usuarios.editor.id, id),
        { guardada: '2026-10-27', nombre: 'Carla Benítez', cargo: null, vinculo: 'contrato', encargo: null });
      const dadaDeBaja = await conLicencia('editor', { tipo: 'medica', desde: q(1), activo: 0 });
      for (const [usuario, licencia] of [
        [usuarios.adminA.id, id], [usuarios.editor.id, dadaDeBaja], [usuarios.editor.id, 'abc'], ['abc', id],
        [usuarios.editor.id, 999999]
      ]) {
        assert.equal(await datos.datosDeLaNota(usuario, licencia), null, `${usuario} ${licencia}`);
      }
    });

  // Quien se encarga de las tareas (spec 2026-11-25-mi-espacio-nota-licencia-encargo): la persona a cargo que el titular eligió,
  // guardada en Configuración, sale en un párrafo aparte de la nota, en la hoja y en el Word
  describe('quien se encarga de las tareas', () => {
    const ASIMISMO = 'Asimismo, con el objetivo de mantener el correcto flujo de trabajo, durante mi licencia ';
    const LAS_TAREAS = 'se encargará de las tareas de la Dirección a mi cargo.';
    // Las vacaciones de adminB, el titular, con `autorizado` a cargo (la clave de la persona, o null para nadie)
    const vacacionesDelTitular = async (autorizado) => {
      await comoTitular('adminB');
      if (autorizado) await conFirma(autorizado);
      await listoParaVacaciones('adminB');
      const carga = await cargarMia('adminB',
        { tipo: 'vacaciones', desde: q(0), hasta: q(4), autorizado_id: autorizado ? usuarios[autorizado].id : null });
      assert.equal(carga.status, 201, JSON.stringify(carga.body));
      return carga.body.data.id;
    };
    const laDeConfiguracion = (cambios, valores) =>
      query(`UPDATE usuarios_licencias SET ${cambios} WHERE usuario_id = ?`, [...valores, usuarios.adminB.id]);

    it('de planta, con su cargo: el párrafo después del cuerpo, en la hoja y en el Word', async () => {
      await conCargo('adminA', 'Coordinadora de Sistemas', async () => {
        const id = await vacacionesDelTitular('adminA');
        const parrafo = `${ASIMISMO}Laura Gómez, Coordinadora de Sistemas, ${LAS_TAREAS}`;
        const [nota, word] = await lasDos('adminB', id);
        assert.equal(nota.status, 200, JSON.stringify(nota.body));
        assert.ok(nota.body.data.html.includes(`</p><p></p><p class="sangria justificado">${parrafo}</p><p></p>`
          + '<p class="sangria">Sin otro particular'), nota.body.data.html);
        assert.equal(word.status, 200);
        assert.ok((await textoDelWord(word.body)).includes(parrafo));
      });
    });

    it('un contratado: «personal contratado, cumpliendo funciones de»; sin cargo, solo el nombre', async () => {
      const id = await vacacionesDelTitular('editor');
      const sinCargo = await verNota('adminB', id);
      assert.equal(sinCargo.status, 200, JSON.stringify(sinCargo.body));
      assert.ok(sinCargo.body.data.html.includes(`${ASIMISMO}Carla Benítez ${LAS_TAREAS}`), sinCargo.body.data.html);
      await conCargo('editor', 'Analista de Datos', async () => {
        const parrafo = `${ASIMISMO}Carla Benítez, personal contratado, cumpliendo funciones de Analista de Datos, ${LAS_TAREAS}`;
        const [nota, word] = await lasDos('adminB', id);
        assert.ok(nota.body.data.html.includes(parrafo), nota.body.data.html);
        assert.ok((await textoDelWord(word.body)).includes(parrafo));
      });
    });

    it('la planta transitoria: «personal de planta transitoria, cumpliendo funciones de»; sin cargo, solo el nombre', async () => {
      const id = await vacacionesDelTitular('editor');
      await conVinculo('editor', 'planta_transitoria', async () => {
        const sinCargo = await verNota('adminB', id);
        assert.equal(sinCargo.status, 200, JSON.stringify(sinCargo.body));
        assert.ok(sinCargo.body.data.html.includes(`${ASIMISMO}Carla Benítez ${LAS_TAREAS}`), sinCargo.body.data.html);
        await conCargo('editor', 'Analista de Datos', async () => {
          const parrafo =
            `${ASIMISMO}Carla Benítez, personal de planta transitoria, cumpliendo funciones de Analista de Datos, ${LAS_TAREAS}`;
          const [nota, word] = await lasDos('adminB', id);
          assert.ok(nota.body.data.html.includes(parrafo), nota.body.data.html);
          assert.ok((await textoDelWord(word.body)).includes(parrafo));
        });
      });
    });

    // Sin el párrafo: la hoja y el Word no dicen «Asimismo»
    const sinElParrafo = async (id) => {
      const [nota, word] = await lasDos('adminB', id);
      assert.equal(nota.status, 200, JSON.stringify(nota.body));
      assert.ok(!nota.body.data.html.includes('Asimismo'), nota.body.data.html);
      assert.equal(word.status, 200);
      assert.ok(!(await textoDelWord(word.body)).includes('Asimismo'));
    };

    it('sin persona a cargo («Nadie»), la nota sale sin el párrafo', async () => {
      await sinElParrafo(await vacacionesDelTitular(null));
    });

    it('si se quita la persona o se anula la licencia de Configuración, la nota sale sin el párrafo', async () => {
      const id = await vacacionesDelTitular('adminA');
      assert.ok((await verNota('adminB', id)).body.data.html.includes(ASIMISMO));
      await laDeConfiguracion('autorizado_id = NULL, autorizado_at = NULL', []);
      await sinElParrafo(id);
      await laDeConfiguracion('autorizado_id = ?, autorizado_at = NOW()', [usuarios.adminA.id]);
      assert.ok((await verNota('adminB', id)).body.data.html.includes(ASIMISMO));
      await laDeConfiguracion('anulada = 1', []);
      await sinElParrafo(id);
    });

    it('la fecha: el día más nuevo entre el último guardado y la elección de la persona, tal cual en hora argentina', async () => {
      const id = await vacacionesDelTitular('adminA');
      await guardadaEl(id, '2026-11-20T15:00:00Z');
      // Elegida (o cambiada) el 01/12 a las 22:30 hora argentina: ese día, no el siguiente
      await laDeConfiguracion('autorizado_at = ?', ['2026-12-01 22:30:00']);
      const [nota, word] = await lasDos('adminB', id);
      assert.equal(nota.status, 200, JSON.stringify(nota.body));
      assert.equal(nota.body.data.fecha, '2026-12-01');
      assert.ok(nota.body.data.aclaracion.startsWith('Lleva la fecha del 01/12/2026,'), nota.body.data.aclaracion);
      assert.ok((await textoDelWord(word.body)).includes('Comodoro Rivadavia, 1 de diciembre de 2026'));
      // A la madrugada: el DATETIME no se pasa de UTC a hora argentina (el 01/12 a la 01:30 no es el 30/11)
      await laDeConfiguracion('autorizado_at = ?', ['2026-12-01 01:30:00']);
      assert.equal((await verNota('adminB', id)).body.data.fecha, '2026-12-01');
      // Elegida antes del último guardado: el del guardado
      await laDeConfiguracion('autorizado_at = ?', ['2026-11-10 09:00:00']);
      assert.equal((await verNota('adminB', id)).body.data.fecha, '2026-11-20');
    });

    it('corregir solo la persona desde Mi espacio no mueve el guardado, y la nota sale con el día del cambio', async () => {
      const id = await vacacionesDelTitular('adminA');
      await guardadaEl(id, '2026-11-20T15:00:00Z');
      await laDeConfiguracion('autorizado_at = ?', ['2026-11-20 12:00:00']);
      await conFirma('editor');
      const correccion = await api.put(`/mi-espacio/licencias/${id}`,
        { tipo: 'vacaciones', desde: q(0), hasta: q(4), autorizado_id: usuarios.editor.id }, como('adminB'));
      assert.equal(correccion.status, 200, JSON.stringify(correccion.body));
      // El guardado de Mi espacio sigue en el 20/11: la corrección escribió los mismos valores
      const [{ guardada_ts: guardadaTs }] =
        await query('SELECT UNIX_TIMESTAMP(updated_at) AS guardada_ts FROM mi_espacio_licencias WHERE id = ?', [id]);
      assert.equal(Number(guardadaTs), Date.parse('2026-11-20T15:00:00Z') / 1000);
      const nota = await verNota('adminB', id);
      assert.equal(nota.status, 200, JSON.stringify(nota.body));
      assert.equal(nota.body.data.fecha, hoy);
      assert.ok(nota.body.data.html.includes(`${ASIMISMO}Carla Benítez ${LAS_TAREAS}`), nota.body.data.html);
    });

    it('datosDeLaNota: la persona de la licencia de Configuración enlazada, de la misma persona y sin anular', async () => {
      const id = await vacacionesDelTitular('adminA');
      await guardadaEl(id, '2026-11-20T15:00:00Z');
      await laDeConfiguracion('autorizado_at = ?', ['2026-11-10 09:00:00']);
      assert.deepEqual(await datos.datosDeLaNota(usuarios.adminB.id, id), {
        guardada: '2026-11-20', nombre: 'Martín Ríos', cargo: null, vinculo: 'planta_permanente',
        encargo: { nombre: 'Laura Gómez', cargo: null, vinculo: 'planta_permanente' }
      });
      // Una licencia de Configuración de otra persona no cuenta (no pasa: el enlace es siempre de la misma)
      await laDeConfiguracion('usuario_id = ?', [usuarios.adminA.id]);
      assert.equal((await datos.datosDeLaNota(usuarios.adminB.id, id)).encargo, null);
    });
  });
});

// Los días restituidos por un asueto (spec 2026-10-31-mi-espacio-dias-restituidos, 4, 8, 11 y 12): la carga del caso A
// («Días restituidos»), su corrección, su borrado, su nota y la anulación en Configuración. El caso es el de Julieta Ferreyra
// (inventado, spec 5; acá, adminA): planta permanente, arranque el lunes 02/11/2026, 20 días por año y un saldo de 19 de la
// 2024, 15 de la 2025 y 10 de la 2026, con vacaciones del viernes 11/12/2026 al viernes 08/01/2027 (19 días hábiles, todos de
// la 2024) cargadas antes de los asuetos del jueves 24 y del jueves 31/12/2026, que administración carga por POST /feriados:
// así la foto se saca de verdad. Los dos días por restituir son de la 2024, que vence antes del plazo (el 30/04/2027): caso A.
// Lo de Mi espacio va por el controlador, en un día fijo (mock.timers: el servidor de prueba no tiene el reloj falso; casi
// todo, el lunes 11/01/2027, cuando vuelve); la nota y el Word, que no dependen de hoy, por HTTP
describe('los días restituidos', () => {
  let licencias;
  before(async () => {
    licencias = await import('../controllers/licenciasController.js');
  });
  beforeEach(async () => {
    await query("DELETE FROM usuarios_auditoria WHERE accion IN ('licencia_cargada', 'licencia_editada', 'licencia_anulada')");
    await query('DELETE FROM usuarios_firmas');
    await query('UPDATE notas_digitales_config SET firmante_usuario_id = NULL');
  });

  // El lunes en que vuelve de las vacaciones, el plazo de los dos días y el primer día hábil después del plazo
  const VUELVE = '2027-01-11';
  const PLAZO = '2027-04-30';
  const DESPUES_DEL_PLAZO = '2027-05-03';
  const ASUETOS = ['2026-12-24', '2026-12-31'];

  // Las vacaciones de Julieta en `clave`, con su arranque, sus días de 2026 y su saldo, todavía sin los asuetos. Con
  // `variante: 'B'`, 20 de la 2025 y nada de la 2024: los asuetos caen en la 2025, que vence después del plazo (caso B).
  // Devuelve el id de las vacaciones
  const conVacaciones = async (clave = 'adminA', variante = 'A') => {
    await conArranque(clave, '2026-11-02');
    await conAnio(clave, 2026, 20);
    if (variante === 'A') await conSaldo(clave, 'vacaciones', 2024, '19.0');
    await conSaldo(clave, 'vacaciones', 2025, variante === 'A' ? '15.0' : '20.0');
    await conSaldo(clave, 'vacaciones', 2026, '10.0');
    return conLicencia(clave, { tipo: 'vacaciones', desde: '2026-12-11', hasta: '2027-01-08' });
  };
  // Los dos asuetos, cargados por administración en Configuración → Feriados (sacan la foto de las vacaciones ya cargadas)
  const conLosAsuetos = async () => {
    for (const fecha of ASUETOS) {
      const res = await api.post('/feriados', { fecha, nombre: 'Asueto', tipo: 'no_laborable', se_repite: false }, como('adminB'));
      assert.equal(res.status, 201, JSON.stringify(res.body));
    }
  };
  const elCaso = async () => {
    const vacaciones = await conVacaciones();
    await conLosAsuetos();
    return vacaciones;
  };

  // Una ruta de un controlador como la pide `clave`: { status, body } (con res.json a secas, como el de Configuración, 200)
  const llamar = async (accion, { clave = 'adminA', body = {}, params = {}, query: consulta = {} } = {}) => {
    const respuesta = { status(codigo) { this.codigo = codigo; return this; }, json(cuerpo) { this.cuerpo = cuerpo; } };
    await accion({ user: { userId: usuarios[clave].id, rol: PERSONAS[clave][0] }, body, params, query: consulta }, respuesta);
    return { status: respuesta.codigo ?? 200, body: respuesta.cuerpo };
  };
  // Lo que se hace en un día fijo, a las 12:00 de Argentina
  const enElDia = async (fecha, trabajo) => {
    mock.timers.enable({ apis: ['Date'], now: new Date(`${fecha}T15:00:00Z`) });
    try {
      return await trabajo();
    } finally {
      mock.timers.reset();
    }
  };
  const calcularEl = (fecha, body, opciones = {}) =>
    enElDia(fecha, () => llamar(controlador.calcularLicencia, { ...opciones, body }));
  const cargarEl = (fecha, body, opciones = {}) =>
    enElDia(fecha, () => llamar(controlador.cargarLicenciaMia, { ...opciones, body }));
  const corregirEl = (fecha, id, body, opciones = {}) =>
    enElDia(fecha, () => llamar(controlador.corregirLicenciaMia, { ...opciones, body, params: { id: String(id) } }));
  const borrarEl = (fecha, id, opciones = {}) =>
    enElDia(fecha, () => llamar(controlador.borrarLicenciaMia, { ...opciones, params: { id: String(id) } }));
  const verNota = (clave, id) => api.get(`/mi-espacio/licencias/${id}/nota`, como(clave));
  const bajarWord = (clave, id) => api.get(`/mi-espacio/licencias/${id}/word`, como(clave));
  const textoDelWord = async (buffer) => (await JSZip.loadAsync(buffer)).file('word/document.xml').async('string');

  // El cuerpo de la carga de los dos días restituidos de la 2024 (la tanda 0 de las vacaciones), desde el lunes 12/04/2027
  const cuerpoA = (vacaciones, cambios = {}) => ({
    tipo: 'restituidos', restitucion: { licencia_id: vacaciones, anio: 2024, tanda: 0 }, desde: '2027-04-12', ...cambios
  });
  // Los pedidos de restitución de una persona y la foto de una carga, por id y por fecha
  const losPedidos = (clave = 'adminA') => query(
    `SELECT id, licencia_id, anio, caso, dias, DATE_FORMAT(primer_asueto, '%Y-%m-%d') AS primer_asueto, tanda,
       DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, carga_id, activo
     FROM mi_espacio_restituciones WHERE usuario_id = ? ORDER BY id`,
    [usuarios[clave].id]
  );
  const laFoto = (licenciaId) => query(
    `SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, tanda, restitucion_id FROM mi_espacio_restituibles
     WHERE licencia_id = ? ORDER BY fecha`,
    [licenciaId]
  );
  const abierta = (restitucionId = null, tanda = null) =>
    ASUETOS.map((fecha) => ({ fecha, tanda, restitucion_id: restitucionId }));
  // Las licencias de Configuración de una persona
  const deConfiguracion = (clave = 'adminA') => query(
    `SELECT id, DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta, autorizado_id, autorizado_at,
       anulada, creado_por
     FROM usuarios_licencias WHERE usuario_id = ? ORDER BY desde, id`,
    [usuarios[clave].id]
  );
  // La carga de Mi espacio con su vínculo con Configuración
  const laCarga = async (id) => (await query(
    `SELECT tipo, DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta, mostrar, nota,
       licencia_oficial_id, oficial, activo
     FROM mi_espacio_licencias WHERE id = ?`,
    [id]
  ))[0];
  // Los grupos de la persona en un día (los de `calcular`, con lo que hay en la base)
  const losGrupos = async (clave, fecha) => (await datos.contextoDe(usuarios[clave].id, fecha)).calculo.restituciones;
  // Lo que importa de un grupo
  const resumenDelGrupo = (grupo) => ({
    clave: grupo.clave, situacion: grupo.situacion, caso: grupo.caso, dias: grupo.dias, fechas: grupo.fechas,
    plazo: grupo.plazo, restitucion_id: grupo.restitucion_id, carga_id: grupo.carga_id
  });
  const porRestituir = (vacaciones) => ({
    clave: `${vacaciones}-2024-0`, situacion: 'por_restituir', caso: 'tomar', dias: 2, fechas: ASUETOS, plazo: PLAZO,
    restitucion_id: null, carga_id: null
  });

  it('el cálculo y el alta desde el 12/04/2027: el «Hasta» lo pone el servidor, y en la misma transacción el pedido «tomar» '
    + 'con la foto enlazada y la carga en Configuración, con la insignia', async () => {
    const vacaciones = await elCaso();
    assert.deepEqual((await losGrupos('adminA', VUELVE)).map(resumenDelGrupo), [porRestituir(vacaciones)]);

    // El cálculo: los 2 días, su texto y el «Hasta», sin guardar nada
    const calculo = await calcularEl(VUELVE, cuerpoA(vacaciones));
    assert.equal(calculo.status, 200, JSON.stringify(calculo.body));
    const { error, vista, paso } = calculo.body.data;
    assert.equal(error, null);
    assert.deepEqual(vista, {
      dias_habiles: 2, texto_dias: '2 días hábiles',
      texto_reparto: 'Son los días restituidos de la licencia 2024, por los asuetos del 24/12 y el 31/12/2026.',
      queda_texto: '', antes_del_arranque: false, texto_antes_del_arranque: '', avisos: [], hasta: '2027-04-13'
    });
    // Pasa a Configuración como unas vacaciones
    assert.equal(paso.pasa, true, JSON.stringify(paso));
    assert.ok(paso.avisos.includes(AVISO_DEL_PASO), JSON.stringify(paso.avisos));
    assert.deepEqual([await losPedidos(), await deConfiguracion()], [[], []]);

    // El alta: el «Hasta» que llega no cuenta
    const alta = await cargarEl(VUELVE, cuerpoA(vacaciones, { hasta: '2027-04-30', nota: 'Con la nota firmada' }));
    assert.equal(alta.status, 201, JSON.stringify(alta.body));
    const { id } = alta.body.data;
    assert.deepEqual(alta.body, { success: true, data: { id }, message: 'Licencia cargada.' });
    const [oficial] = await deConfiguracion();
    assert.deepEqual(await laCarga(id), {
      tipo: 'restituidos', desde: '2027-04-12', hasta: '2027-04-13', mostrar: 1, nota: 'Con la nota firmada',
      licencia_oficial_id: oficial.id, oficial: 'creada', activo: 1
    });
    // El pedido, del día de la carga, con la tanda y el primer asueto del grupo; la foto, sellada y enlazada
    const pedidos = await losPedidos();
    assert.equal(pedidos.length, 1);
    assert.deepEqual(pedidos, [{
      id: pedidos[0].id, licencia_id: vacaciones, anio: 2024, caso: 'tomar', dias: 2, primer_asueto: '2026-12-24', tanda: 0,
      fecha: VUELVE, carga_id: id, activo: 1
    }]);
    assert.deepEqual(await laFoto(vacaciones), abierta(pedidos[0].id, 0));
    // Configuración: las fechas, sin persona a cargo, y la insignia «Cargada desde Mi espacio»
    assert.deepEqual([oficial.desde, oficial.hasta, oficial.anulada, oficial.creado_por, oficial.autorizado_id],
      ['2027-04-12', '2027-04-13', 0, usuarios.adminA.id, null]);
    const lista = await api.get('/usuarios/licencias?incluir_pasadas=1', como('adminB'));
    assert.equal(lista.status, 200, JSON.stringify(lista.body));
    assert.equal(lista.body.data.licencias.find((licencia) => licencia.id === oficial.id).desde_mi_espacio, true);
    // El grupo, cargado
    assert.deepEqual((await losGrupos('adminA', VUELVE)).map(resumenDelGrupo), [{
      ...porRestituir(vacaciones), situacion: 'cargada', restitucion_id: pedidos[0].id, carga_id: id
    }]);
  });

  it('los 400, cada uno con su campo, sin guardar nada: un grupo que no sirve, del caso B o perdido, «Desde» fuera de lo '
    + 'que se puede y la superposición', async () => {
    // Julieta y, con la variante B, adminB: las dos vacaciones antes de los asuetos
    const vacaciones = await conVacaciones('adminA');
    const deB = await conVacaciones('adminB', 'B');
    await conLosAsuetos();
    await conLicencia('adminA', { tipo: 'medica', desde: '2027-04-13' });
    const fueraDeLoQueSePuede = rechazo(textoDesdeDeLosRestituidos('2027-01-11', PLAZO), 'desde');
    const sinRestitucion = { tipo: 'restituidos', desde: '2027-04-12' };
    const casos = [
      [VUELVE, 'adminA', sinRestitucion, rechazo(MENSAJES_MI_ESPACIO.restitucionInvalida, 'tipo')],
      [VUELVE, 'adminA', cuerpoA(vacaciones, { restitucion: 'la 2024' }),
        rechazo(MENSAJES_MI_ESPACIO.restitucionInvalida, 'tipo')],
      [VUELVE, 'adminA', cuerpoA(vacaciones, { restitucion: { licencia_id: vacaciones, anio: 2025, tanda: 0 } }),
        rechazo(MENSAJES_MI_ESPACIO.grupoNoPorRestituir, 'tipo')],
      [VUELVE, 'adminB', cuerpoA(deB, { restitucion: { licencia_id: deB, anio: 2025, tanda: 0 } }),
        rechazo(MENSAJES_MI_ESPACIO.grupoEsParaRestituir, 'tipo')],
      // Pasado el plazo, los días están perdidos: no se cargan
      [DESPUES_DEL_PLAZO, 'adminA', cuerpoA(vacaciones, { desde: DESPUES_DEL_PLAZO }),
        rechazo(MENSAJES_MI_ESPACIO.grupoNoPorRestituir, 'tipo')],
      // El último día de las vacaciones, el sábado que sigue y el día después del plazo
      [VUELVE, 'adminA', cuerpoA(vacaciones, { desde: '2027-01-08' }), fueraDeLoQueSePuede],
      [VUELVE, 'adminA', cuerpoA(vacaciones, { desde: '2027-01-09' }), fueraDeLoQueSePuede],
      [VUELVE, 'adminA', cuerpoA(vacaciones, { desde: DESPUES_DEL_PLAZO }), fueraDeLoQueSePuede],
      [VUELVE, 'adminA', cuerpoA(vacaciones, { desde: 'mañana' }), rechazo(MENSAJES_MI_ESPACIO.fecha, 'desde')],
      // La médica del martes 13/04
      [VUELVE, 'adminA', cuerpoA(vacaciones), rechazo(textoSuperpuesta('2027-04-13'), 'desde')]
    ];
    for (const [fecha, clave, cuerpo, esperado] of casos) {
      const res = await cargarEl(fecha, cuerpo, { clave });
      assert.equal(res.status, 400, `${fecha} ${JSON.stringify(cuerpo)}: ${JSON.stringify(res.body)}`);
      assert.deepEqual(res.body, esperado, `${fecha} ${JSON.stringify(cuerpo)}`);
      // El cálculo dice lo mismo, con 200
      const calculo = await calcularEl(fecha, cuerpo, { clave });
      assert.equal(calculo.status, 200);
      assert.deepEqual(calculo.body.data.error, { campo: esperado.campo, mensaje: esperado.error }, JSON.stringify(cuerpo));
    }
    // Nada quedó: ni cargas de días restituidos, ni pedidos, ni Configuración, y la foto sigue abierta
    for (const clave of ['adminA', 'adminB']) {
      assert.deepEqual((await guardadasDe(clave)).filter((fila) => fila.tipo === 'restituidos'), [], clave);
      assert.deepEqual([await losPedidos(clave), await deConfiguracion(clave)], [[], []], clave);
    }
    assert.deepEqual(await laFoto(vacaciones), abierta());
    assert.deepEqual(await laFoto(deB), abierta());
  });

  it('dos altas a la vez del mismo grupo dejan una sola carga y un solo pedido: la segunda da 400', async () => {
    const vacaciones = await elCaso();
    const respuestas = await enElDia(VUELVE, () => Promise.all([
      llamar(controlador.cargarLicenciaMia, { body: cuerpoA(vacaciones) }),
      llamar(controlador.cargarLicenciaMia, { body: cuerpoA(vacaciones, { desde: '2027-04-19' }) })
    ]));
    assert.deepEqual(respuestas.map((res) => res.status).sort(), [201, 400], JSON.stringify(respuestas.map((res) => res.body)));
    const segunda = respuestas.find((res) => res.status === 400);
    assert.deepEqual(segunda.body, rechazo(MENSAJES_MI_ESPACIO.grupoNoPorRestituir, 'tipo'));
    const { id } = respuestas.find((res) => res.status === 201).body.data;
    assert.deepEqual((await guardadasDe('adminA')).filter((fila) => fila.tipo === 'restituidos').map((fila) => fila.id), [id]);
    const pedidos = await losPedidos();
    assert.deepEqual(pedidos.map((pedido) => [pedido.carga_id, pedido.activo]), [[id, 1]]);
    assert.equal((await deConfiguracion()).length, 1);
  });

  it('corregir: el servidor vuelve a poner el «Hasta» desde el «Desde» nuevo, con la nota y «Mostrar»; el pedido no cambia',
    async () => {
      const vacaciones = await elCaso();
      const { body } = await cargarEl(VUELVE, cuerpoA(vacaciones));
      const { id } = body.data;
      const pedidos = await losPedidos();

      // Del jueves 15/04 al viernes 16/04: el «Hasta» que llega no cuenta, y la restitución tampoco (es la de la carga)
      const corregida = await corregirEl(VUELVE, id, {
        tipo: 'restituidos', desde: '2027-04-15', hasta: '2027-04-12', nota: 'Otra nota', mostrar: false,
        restitucion: { licencia_id: vacaciones, anio: 2025, tanda: 7 }
      });
      assert.equal(corregida.status, 200, JSON.stringify(corregida.body));
      assert.equal(corregida.body.message, 'Licencia corregida.');
      const carga = await laCarga(id);
      assert.deepEqual([carga.tipo, carga.desde, carga.hasta, carga.nota, carga.mostrar, carga.oficial, carga.activo],
        ['restituidos', '2027-04-15', '2027-04-16', 'Otra nota', 0, 'creada', 1]);
      assert.deepEqual(await losPedidos(), pedidos);
      assert.deepEqual(await laFoto(vacaciones), abierta(pedidos[0].id, 0));
      // Configuración la sigue: todavía no empezó
      assert.deepEqual((await deConfiguracion()).map((oficial) => [oficial.desde, oficial.hasta, oficial.anulada]),
        [['2027-04-15', '2027-04-16', 0]]);

      // Desde un viernes, el «Hasta» es el lunes; el cálculo de una corrección dice el suyo
      const calculo = await calcularEl(VUELVE, { id, tipo: 'restituidos', desde: '2027-04-23' });
      assert.equal(calculo.status, 200, JSON.stringify(calculo.body));
      assert.equal(calculo.body.data.error, null);
      assert.equal(calculo.body.data.vista.hasta, '2027-04-26');
      const delViernes = await corregirEl(VUELVE, id, { tipo: 'restituidos', desde: '2027-04-23' });
      assert.equal(delViernes.status, 200, JSON.stringify(delViernes.body));
      assert.deepEqual([(await laCarga(id)).desde, (await laCarga(id)).hasta], ['2027-04-23', '2027-04-26']);

      // Fuera de lo que se puede: el 400 de siempre, y nada cambia
      const tarde = await corregirEl(VUELVE, id, { tipo: 'restituidos', desde: DESPUES_DEL_PLAZO });
      assert.equal(tarde.status, 400, JSON.stringify(tarde.body));
      assert.deepEqual(tarde.body, rechazo(textoDesdeDeLosRestituidos('2027-01-11', PLAZO), 'desde'));
      assert.deepEqual([(await laCarga(id)).desde, (await laCarga(id)).hasta], ['2027-04-23', '2027-04-26']);
      assert.deepEqual(await losPedidos(), pedidos);
    });

  it('los días restituidos no cambian de tipo, y ninguna otra carga pasa a serlo (restituidosFijo, en tipo)', async () => {
    const vacaciones = await elCaso();
    const { body } = await cargarEl(VUELVE, cuerpoA(vacaciones));
    const { id } = body.data;
    const fijo = rechazo(MENSAJES_MI_ESPACIO.restituidosFijo, 'tipo');
    const casos = [
      [id, { tipo: 'vacaciones', desde: '2027-04-12', hasta: '2027-04-13' }],
      [vacaciones, cuerpoA(vacaciones, { desde: '2026-12-11' })]
    ];
    for (const [licencia, cuerpo] of casos) {
      const res = await corregirEl(VUELVE, licencia, cuerpo);
      assert.equal(res.status, 400, JSON.stringify(res.body));
      assert.deepEqual(res.body, fijo);
      const calculo = await calcularEl(VUELVE, { ...cuerpo, id: licencia });
      assert.deepEqual(calculo.body.data, { error: { campo: 'tipo', mensaje: fijo.error }, vista: null, paso: null });
    }
    assert.deepEqual([(await laCarga(id)).tipo, (await laCarga(vacaciones)).tipo], ['restituidos', 'vacaciones']);
  });

  it('borrar antes del plazo da de baja la carga y suelta su pedido: los días vuelven a estar por restituir, con su plazo, '
    + 'y se pueden volver a cargar', async () => {
    const vacaciones = await elCaso();
    const { body } = await cargarEl(VUELVE, cuerpoA(vacaciones));
    const { id } = body.data;
    const [pedido] = await losPedidos();

    const borrar = await borrarEl(VUELVE, id);
    assert.equal(borrar.status, 200, JSON.stringify(borrar.body));
    assert.deepEqual(borrar.body, { success: true, message: 'Licencia borrada.' });
    assert.equal((await laCarga(id)).activo, 0);
    assert.deepEqual((await losPedidos()).map((cada) => [cada.id, cada.activo]), [[pedido.id, 0]]);
    // La foto queda sin pedido, con su tanda; la de Configuración, anulada
    assert.deepEqual(await laFoto(vacaciones), abierta(null, 0));
    assert.deepEqual((await deConfiguracion()).map((oficial) => oficial.anulada), [1]);
    assert.deepEqual((await losGrupos('adminA', VUELVE)).map(resumenDelGrupo), [porRestituir(vacaciones)]);
    // El Resumen vuelve a avisar
    const resumen = await enElDia(VUELVE, () => llamar(controlador.verResumen));
    assert.equal(resumen.status, 200, JSON.stringify(resumen.body));
    assert.deepEqual(resumen.body.data.restituciones.map((aviso) => aviso.accion), [{
      texto: 'Cargar los días restituidos', tipo: 'restituidos', grupo: `${vacaciones}-2024-0`,
      restitucion: { licencia_id: vacaciones, anio: 2024, tanda: 0 }
    }]);

    // Otra vez: otro pedido, de la misma tanda
    const otra = await cargarEl(VUELVE, cuerpoA(vacaciones));
    assert.equal(otra.status, 201, JSON.stringify(otra.body));
    const pedidos = await losPedidos();
    assert.deepEqual(pedidos.map((cada) => [cada.tanda, cada.carga_id, cada.activo]), [[0, id, 0], [0, otra.body.data.id, 1]]);
    assert.deepEqual(await laFoto(vacaciones), abierta(pedidos[1].id, 0));
  });

  it('después del plazo: una creada que ya empezó no se borra (409, el pedido queda); una que no pasó a Configuración se '
    + 'borra y los días quedan perdidos', async () => {
    // Julieta y el colaborador, con el mismo caso: lo del colaborador no pasa a Configuración porque su rol no puede tener
    // licencia (`puedeTenerLicencia`)
    const vacaciones = await conVacaciones('adminA');
    const deColab = await conVacaciones('colab');
    await conLosAsuetos();
    const deJulieta = await cargarEl(VUELVE, cuerpoA(vacaciones));
    const delColab = await cargarEl(VUELVE, cuerpoA(deColab), { clave: 'colab' });
    assert.deepEqual([deJulieta.status, delColab.status], [201, 201], JSON.stringify([deJulieta.body, delColab.body]));
    assert.equal((await laCarga(delColab.body.data.id)).oficial, null);

    const noSeBorra = await borrarEl(DESPUES_DEL_PLAZO, deJulieta.body.data.id);
    assert.equal(noSeBorra.status, 409, JSON.stringify(noSeBorra.body));
    assert.deepEqual(noSeBorra.body, rechazo(MENSAJES_MI_ESPACIO.yaEmpezo, null));
    assert.deepEqual((await losPedidos()).map((pedido) => pedido.activo), [1]);
    assert.deepEqual((await losGrupos('adminA', DESPUES_DEL_PLAZO)).map((grupo) => grupo.situacion), ['cargada']);

    const seBorra = await borrarEl(DESPUES_DEL_PLAZO, delColab.body.data.id, { clave: 'colab' });
    assert.equal(seBorra.status, 200, JSON.stringify(seBorra.body));
    assert.deepEqual((await losPedidos('colab')).map((pedido) => pedido.activo), [0]);
    assert.deepEqual((await losGrupos('colab', DESPUES_DEL_PLAZO)).map(resumenDelGrupo),
      [{ ...porRestituir(deColab), situacion: 'perdida' }]);
  });

  it('la nota A y su Word salen con el pedido guardado (también sin modalidad); las vacaciones siguen con sus 19 días',
    async () => {
      const vacaciones = await elCaso();
      const { body } = await cargarEl(VUELVE, cuerpoA(vacaciones));
      const { id } = body.data;
      const cuerpo = 'el usufructo de dos (2) días hábiles de mi licencia anual ordinaria 2024, restituidos por los asuetos de '
        + 'los días jueves 24 y jueves 31 de diciembre de 2026, declarados durante mis vacaciones, a partir del día lunes 12 de '
        + 'abril de 2027.';

      const nota = await verNota('adminA', id);
      assert.equal(nota.status, 200, JSON.stringify(nota.body));
      assert.ok(nota.body.data.html.includes(cuerpo), nota.body.data.html);
      assert.deepEqual([nota.body.data.fila.id, nota.body.data.fila.tipo], [id, 'restituidos']);
      const word = await bajarWord('adminA', id);
      assert.equal(word.status, 200);
      assert.equal(word.headers.get('content-type'), TIPO_WORD);
      assert.ok(word.headers.get('content-disposition')
        .endsWith(`filename*=UTF-8''${encodeURIComponent('Nota de licencia - Días restituidos - 2027-04-12.docx')}`),
      word.headers.get('content-disposition'));
      assert.ok((await textoDelWord(word.body)).includes(cuerpo));

      // Las vacaciones conservan sus días: los asuetos cargados después cuentan como hábiles (Review Focus 1)
      const deLasVacaciones = await verNota('adminA', vacaciones);
      assert.equal(deLasVacaciones.status, 200, JSON.stringify(deLasVacaciones.body));
      assert.ok(deLasVacaciones.body.data.html.includes('el usufructo de diecinueve (19) días hábiles correspondientes'),
        deLasVacaciones.body.data.html);
      assert.ok((await textoDelWord((await bajarWord('adminA', vacaciones)).body)).includes('diecinueve (19) días hábiles'));

      // Sin modalidad no hay grupos (calcular no los arma), pero la nota se apoya en el pedido guardado
      await query('UPDATE usuarios SET vinculo = NULL WHERE id = ?', [usuarios.adminA.id]);
      try {
        const sinModalidad = await verNota('adminA', id);
        assert.equal(sinModalidad.status, 200, JSON.stringify(sinModalidad.body));
        assert.ok(sinModalidad.body.data.html.includes(cuerpo), sinModalidad.body.data.html);
        assert.ok((await textoDelWord((await bajarWord('adminA', id)).body)).includes(cuerpo));
      } finally {
        await query('UPDATE usuarios SET vinculo = ? WHERE id = ?', ['planta_permanente', usuarios.adminA.id]);
      }
    });

  it('lo ajeno da 404, y el grupo de otra persona es uno que no está para restituir', async () => {
    const vacaciones = await elCaso();
    await conArranque('adminB', '2026-11-02');
    await conAnio('adminB', 2026, 20);
    // Mientras el grupo de Julieta está por restituir, adminB no lo puede cargar: para ella no existe
    const deOtra = await cargarEl(VUELVE, cuerpoA(vacaciones), { clave: 'adminB' });
    assert.equal(deOtra.status, 400, JSON.stringify(deOtra.body));
    assert.deepEqual(deOtra.body, rechazo(MENSAJES_MI_ESPACIO.grupoNoPorRestituir, 'tipo'));
    assert.deepEqual([await losPedidos('adminB'), await losPedidos('adminA')], [[], []]);

    const { body } = await cargarEl(VUELVE, cuerpoA(vacaciones));
    const { id } = body.data;
    const corregir = await corregirEl(VUELVE, id, { tipo: 'restituidos', desde: '2027-04-15' }, { clave: 'adminB' });
    const borrar = await borrarEl(VUELVE, id, { clave: 'adminB' });
    const nota = await verNota('adminB', id);
    const word = await bajarWord('adminB', id);
    for (const res of [corregir, borrar, nota, word]) {
      assert.equal(res.status, 404, JSON.stringify(res.body));
      assert.deepEqual(res.body, NO_ENCONTRADA);
    }
    assert.deepEqual([(await laCarga(id)).desde, (await laCarga(id)).activo], ['2027-04-12', 1]);
    assert.deepEqual((await losPedidos()).map((pedido) => pedido.activo), [1]);
  });

  it('el firmante titular deja a alguien a cargo de sus días restituidos, como de unas vacaciones', async () => {
    await comoTitular('adminA');
    await conFirma('adminB');
    const vacaciones = await elCaso();
    const calculo = await calcularEl(VUELVE, cuerpoA(vacaciones));
    assert.equal(calculo.status, 200, JSON.stringify(calculo.body));
    assert.equal(calculo.body.data.paso.firmante.puede_autorizar, true);
    assert.ok(!calculo.body.data.paso.avisos.includes(AVISO_SIN_PERSONA_A_CARGO), JSON.stringify(calculo.body.data.paso));

    const alta = await cargarEl(VUELVE, cuerpoA(vacaciones, { autorizado_id: usuarios.adminB.id }));
    assert.equal(alta.status, 201, JSON.stringify(alta.body));
    const [oficial] = await deConfiguracion();
    assert.deepEqual([oficial.desde, oficial.hasta, oficial.autorizado_id], ['2027-04-12', '2027-04-13', usuarios.adminB.id]);
    assert.notEqual(oficial.autorizado_at, null);
    assert.deepEqual((await losPedidos()).map((pedido) => [pedido.carga_id, pedido.activo]), [[alta.body.data.id, 1]]);
  });

  it('anular en Configuración la licencia de unos días restituidos da de baja la carga y suelta su pedido: los días vuelven '
    + 'a estar por restituir', async () => {
    const vacaciones = await elCaso();
    const { body } = await cargarEl(VUELVE, cuerpoA(vacaciones));
    const { id } = body.data;
    const [oficial] = await deConfiguracion();

    const anular = await enElDia(VUELVE,
      () => llamar(licencias.anularLicencia, { clave: 'adminB', params: { id: String(oficial.id) } }));
    assert.equal(anular.status, 200, JSON.stringify(anular.body));
    assert.equal(anular.body.message, 'Licencia anulada. También se borró de Mi espacio.');
    assert.equal((await laCarga(id)).activo, 0);
    assert.deepEqual((await losPedidos()).map((pedido) => pedido.activo), [0]);
    assert.deepEqual(await laFoto(vacaciones), abierta(null, 0));
    assert.deepEqual((await losGrupos('adminA', VUELVE)).map(resumenDelGrupo), [porRestituir(vacaciones)]);
  });

  it('bajaPorLaAnulacion suelta el pedido de la carga de días restituidos que da de baja, no el de la que ya empezó',
    async () => {
      const { bajaPorLaAnulacion } = await import('../services/miEspacioPaso.js');
      const oficial = (await query(
        'INSERT INTO usuarios_licencias (usuario_id, desde, hasta, creado_por) VALUES (?, ?, ?, ?)',
        [usuarios.adminA.id, dia(-1), dia(30), usuarios.adminA.id]
      )).insertId;
      const vacaciones = await conLicencia('adminA', { tipo: 'vacaciones', desde: dia(-60), hasta: dia(-40) });
      const asueto = await conFeriado({ fecha: dia(-50), nombre: 'Asueto' });
      const carga = async (desde) => (await query(
        `INSERT INTO mi_espacio_licencias (usuario_id, tipo, desde, hasta, licencia_oficial_id, oficial)
         VALUES (?, 'restituidos', ?, ?, ?, 'creada')`,
        [usuarios.adminA.id, desde, desde, oficial]
      )).insertId;
      const empezada = await carga(dia(-1));
      const futura = await carga(dia(5));
      const pedido = (cargaId, tanda) => conRestitucion('adminA', {
        licencia_id: vacaciones, anio: ANIO - 2, caso: 'tomar', dias: 1, primer_asueto: dia(-50), tanda, fecha: dia(-30),
        carga_id: cargaId
      });
      const deLaEmpezada = await pedido(empezada, 0);
      const deLaFutura = await pedido(futura, 1);
      await conRestituible({ licencia_id: vacaciones, feriado_id: asueto, fecha: dia(-50), tanda: 1, restitucion_id: deLaFutura });

      const conexion = await pool.getConnection();
      try {
        await conexion.beginTransaction();
        assert.deepEqual(await bajaPorLaAnulacion(conexion, { licenciaOficialId: oficial, hoy }), { borradas: 1, quedan: 1 });
        await conexion.commit();
      } catch (error) {
        await conexion.rollback();
        throw error;
      } finally {
        conexion.release();
      }
      assert.deepEqual((await losPedidos()).map((cada) => [cada.id, cada.activo]), [[deLaEmpezada, 1], [deLaFutura, 0]]);
      assert.deepEqual(await laFoto(vacaciones), [{ fecha: dia(-50), tanda: 1, restitucion_id: null }]);
      assert.deepEqual([(await laCarga(empezada)).activo, (await laCarga(futura)).activo], [1, 0]);
    });

  it('la recursión (Review Focus 7): un asueto que cae en unos días restituidos ya cargados arma su grupo, del caso A, que '
    + 'se carga igual', async () => {
    const vacaciones = await elCaso();
    const { body } = await cargarEl(VUELVE, cuerpoA(vacaciones));
    const cargaA = body.data.id;
    // Administración carga un asueto el martes 13/04/2027, el segundo día de esa carga: la carga sigue con sus 2 días
    const res = await api.post('/feriados', { fecha: '2027-04-13', nombre: 'Asueto', tipo: 'no_laborable', se_repite: false },
      como('adminB'));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual(await laFoto(cargaA), [{ fecha: '2027-04-13', tanda: null, restitucion_id: null }]);
    const grupo = (await losGrupos('adminA', VUELVE)).find((cada) => cada.licencia_id === cargaA);
    assert.deepEqual(resumenDelGrupo(grupo), {
      clave: `${cargaA}-2024-0`, situacion: 'por_restituir', caso: 'tomar', dias: 1, fechas: ['2027-04-13'],
      plazo: '2027-08-31', restitucion_id: null, carga_id: null
    });

    // Se carga como cualquier otro: el «Desde», después de la carga de la que sale
    const restitucion = { licencia_id: cargaA, anio: 2024, tanda: 0 };
    const antes = await cargarEl(VUELVE, { tipo: 'restituidos', restitucion, desde: '2027-04-13' });
    assert.deepEqual(antes.body, rechazo(textoDesdeDeLosRestituidos('2027-04-14', '2027-08-31'), 'desde'));
    const alta = await cargarEl(VUELVE, { tipo: 'restituidos', restitucion, desde: '2027-04-19' });
    assert.equal(alta.status, 201, JSON.stringify(alta.body));
    const cargaB = alta.body.data.id;
    assert.deepEqual([(await laCarga(cargaB)).desde, (await laCarga(cargaB)).hasta], ['2027-04-19', '2027-04-19']);
    const deLaRecursion = (await losPedidos()).find((pedido) => pedido.carga_id === cargaB);
    assert.deepEqual([deLaRecursion.licencia_id, deLaRecursion.anio, deLaRecursion.dias, deLaRecursion.primer_asueto],
      [cargaA, 2024, 1, '2027-04-13']);
    assert.deepEqual(await laFoto(cargaA), [{ fecha: '2027-04-13', tanda: 0, restitucion_id: deLaRecursion.id }]);
    // La carga de la que sale conserva sus 2 días; la nueva, el suyo, de la 2024, por un asueto declarado durante los días
    // restituidos (no durante las vacaciones: la carga de la que sale es la de los días restituidos)
    const nota = await verNota('adminA', cargaB);
    assert.equal(nota.status, 200, JSON.stringify(nota.body));
    assert.ok(nota.body.data.html.includes('el usufructo de un (1) día hábil de mi licencia anual ordinaria 2024, restituido por '
      + 'el asueto del día martes 13 de abril de 2027, declarado durante mis días restituidos, el día lunes 19 de abril de 2027.'),
    nota.body.data.html);
    const deLaA = await verNota('adminA', cargaA);
    assert.ok(deLaA.body.data.html.includes('el usufructo de dos (2) días hábiles de mi licencia anual ordinaria 2024, '
      + 'restituidos por los asuetos de los días jueves 24 y jueves 31 de diciembre de 2026, declarados durante mis vacaciones,'),
    deLaA.body.data.html);
  });

  it('unos días restituidos que ya pasaron a Configuración y ya empezaron no se mueven (restituidosEmpezados, en desde); '
    + 'la nota y «Mostrar» sí se corrigen', async () => {
    const vacaciones = await elCaso();
    const { body } = await cargarEl(VUELVE, cuerpoA(vacaciones));
    const { id } = body.data;
    const [oficial] = await deConfiguracion();
    // El martes 13/04/2027, el segundo de sus dos días
    const EMPEZADA = '2027-04-13';
    const mover = { tipo: 'restituidos', desde: '2027-04-14' };
    const empezados = rechazo(MENSAJES_MI_ESPACIO.restituidosEmpezados, 'desde');
    const res = await corregirEl(EMPEZADA, id, mover);
    assert.equal(res.status, 400, JSON.stringify(res.body));
    assert.deepEqual(res.body, empezados);
    const calculo = await calcularEl(EMPEZADA, { ...mover, id });
    assert.equal(calculo.status, 200, JSON.stringify(calculo.body));
    assert.deepEqual(calculo.body.data.error, { campo: 'desde', mensaje: empezados.error });

    const conNota = await corregirEl(EMPEZADA, id, { tipo: 'restituidos', desde: '2027-04-12', nota: 'Con la nota firmada' });
    assert.equal(conNota.status, 200, JSON.stringify(conNota.body));
    const carga = await laCarga(id);
    assert.deepEqual([carga.desde, carga.hasta, carga.nota], ['2027-04-12', '2027-04-13', 'Con la nota firmada']);
    assert.deepEqual((await deConfiguracion()).map((cada) => [cada.id, cada.desde, cada.hasta, cada.anulada]),
      [[oficial.id, '2027-04-12', '2027-04-13', 0]]);
  });

  it('sin modalidad, borrar unos días restituidos suelta su pedido igual (se apoya en el pedido guardado)', async () => {
    const vacaciones = await elCaso();
    const { body } = await cargarEl(VUELVE, cuerpoA(vacaciones));
    const { id } = body.data;
    await query('UPDATE usuarios SET vinculo = NULL WHERE id = ?', [usuarios.adminA.id]);
    try {
      const borrar = await borrarEl(VUELVE, id);
      assert.equal(borrar.status, 200, JSON.stringify(borrar.body));
      assert.equal((await laCarga(id)).activo, 0);
      assert.deepEqual((await losPedidos()).map((pedido) => pedido.activo), [0]);
      assert.deepEqual(await laFoto(vacaciones), abierta(null, 0));
      assert.deepEqual((await deConfiguracion()).map((oficial) => oficial.anulada), [1]);
    } finally {
      await query('UPDATE usuarios SET vinculo = ? WHERE id = ?', ['planta_permanente', usuarios.adminA.id]);
    }
  });

  // Simula una falla de la base en medio de la transacción: un trigger de la base de prueba rechaza todo `momento` ('INSERT' o
  // 'UPDATE', texto fijo escrito en el test) sobre los pedidos, como conFallaAlSacarLaFoto de tests/feriados-api.test.js
  const conFallaEnLosPedidos = async (momento, fn) => {
    await asegurarBaseDePrueba();
    await query('DROP TRIGGER IF EXISTS falla_simulada_pedidos');
    await query(`CREATE TRIGGER falla_simulada_pedidos BEFORE ${momento} ON mi_espacio_restituciones FOR EACH ROW
      BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Falla simulada'; END`);
    try {
      return await fn();
    } finally {
      await query('DROP TRIGGER IF EXISTS falla_simulada_pedidos');
    }
  };

  it('si el pedido no se puede guardar, el alta se deshace entera: ni la carga, ni la licencia de Configuración, y la foto '
    + 'sigue abierta', async () => {
    const vacaciones = await elCaso();
    const alta = await conFallaEnLosPedidos('INSERT', () => cargarEl(VUELVE, cuerpoA(vacaciones)));
    assert.equal(alta.status, 500, JSON.stringify(alta.body));
    assert.deepEqual(alta.body, { success: false, error: 'Error al cargar la licencia' });
    assert.deepEqual((await guardadasDe('adminA')).map((fila) => fila.tipo), ['vacaciones']);
    assert.deepEqual([await losPedidos(), await deConfiguracion()], [[], []]);
    assert.deepEqual(await laFoto(vacaciones), abierta());
    // Sin la falla, se carga
    assert.equal((await cargarEl(VUELVE, cuerpoA(vacaciones))).status, 201);
  });

  it('si el pedido no se puede soltar, el borrado y la anulación en Configuración se deshacen enteros', async () => {
    const vacaciones = await elCaso();
    const { body } = await cargarEl(VUELVE, cuerpoA(vacaciones));
    const { id } = body.data;
    const [oficial] = await deConfiguracion();
    const [pedido] = await losPedidos();
    // La carga activa, la licencia de Configuración sin anular, el pedido activo y la foto enlazada
    const comoEstaba = async () => {
      assert.equal((await laCarga(id)).activo, 1);
      assert.deepEqual((await deConfiguracion()).map((cada) => [cada.id, cada.anulada]), [[oficial.id, 0]]);
      assert.deepEqual(await losPedidos(), [pedido]);
      assert.deepEqual(await laFoto(vacaciones), abierta(pedido.id, 0));
    };
    await conFallaEnLosPedidos('UPDATE', async () => {
      const borrar = await borrarEl(VUELVE, id);
      assert.equal(borrar.status, 500, JSON.stringify(borrar.body));
      assert.deepEqual(borrar.body, { success: false, error: 'Error al borrar la licencia' });
      await comoEstaba();
      const anular = await enElDia(VUELVE,
        () => llamar(licencias.anularLicencia, { clave: 'adminB', params: { id: String(oficial.id) } }));
      assert.equal(anular.status, 500, JSON.stringify(anular.body));
      assert.equal(anular.body.success, false);
      await comoEstaba();
    });
  });

  // El pedido de restitución (spec 2026-10-31-mi-espacio-dias-restituidos, 4, 8 y 12: el caso B), con la variante B de
  // Julieta: 20 de la 2025 y nada de la 2024, así los dos asuetos caen en la 2025, que vence después del plazo
  describe('el pedido de restitución (el caso B)', () => {
    const ABRIL = '2027-04-01';
    const ANTES_DEL_PLAZO = '2027-04-20';
    // Los días de la 2025 de las vacaciones (la tanda 0)
    const deLa2025 = (vacaciones) => ({ licencia_id: vacaciones, anio: 2025, tanda: 0 });
    const comoTexto = (restitucion) => Object.fromEntries(Object.entries(restitucion).map(([clave, valor]) => [clave, String(valor)]));
    const verVistaEl = (fecha, restitucion, opciones = {}) =>
      enElDia(fecha, () => llamar(controlador.verVistaDeRestitucion, { ...opciones, query: comoTexto(restitucion) }));
    const pedirEl = (fecha, restitucion, opciones = {}) =>
      enElDia(fecha, () => llamar(controlador.pedirRestitucion, { ...opciones, body: restitucion }));
    const borrarPedidoEl = (fecha, id, opciones = {}) =>
      enElDia(fecha, () => llamar(controlador.borrarRestitucion, { ...opciones, params: { id: String(id) } }));
    const verNotaDelPedidoEl = (fecha, id, opciones = {}) =>
      enElDia(fecha, () => llamar(controlador.verNotaDeRestitucion, { ...opciones, params: { id: String(id) } }));
    const bajarWordDelPedido = (clave, id) => api.get(`/mi-espacio/restituciones/${id}/word`, como(clave));
    const resumenEl = async (fecha, clave = 'adminA') => {
      const res = await enElDia(fecha, () => llamar(controlador.verResumen, { clave }));
      assert.equal(res.status, 200, JSON.stringify(res.body));
      return res.body.data;
    };
    const NO_ESTA = { success: false, error: MENSAJES_MI_ESPACIO.restitucionNoEncontrada };
    const CUERPO_B = 'la restitución a mi licencia anual ordinaria 2025 de dos (2) días hábiles, correspondientes a los asuetos '
      + 'de los días jueves 24 y jueves 31 de diciembre de 2026, declarados durante mis vacaciones.';
    const ARCHIVO_B = 'Nota de restitución - Licencia 2025 - 2027-04-01.docx';
    const porRestituirB = (vacaciones) => ({
      ...porRestituir(vacaciones), clave: `${vacaciones}-2025-0`, caso: 'restituir'
    });

    it('de punta a punta: la vista, el pedido (los días vuelven: «Te quedan» de 21 a 23), la nota y el Word con la fecha del '
      + 'pedido, el 409 después del plazo y el borrado antes', async () => {
      const vacaciones = await conVacaciones('adminA', 'B');
      await conLosAsuetos();
      const cargo = (await query('SELECT cargo FROM usuarios WHERE id = ?', [usuarios.adminA.id]))[0].cargo;
      await query('UPDATE usuarios SET cargo = ? WHERE id = ?', ['Coordinadora de Estadística', usuarios.adminA.id]);
      try {
        assert.deepEqual((await losGrupos('adminA', ABRIL)).map(resumenDelGrupo), [porRestituirB(vacaciones)]);
        const antes = await resumenEl(ABRIL);
        assert.equal(antes.titular.cifra, '21');
        assert.deepEqual(antes.restituciones.map((aviso) => aviso.accion), [{
          texto: 'Pedir la restitución', tipo: 'restitucion', grupo: `${vacaciones}-2025-0`, restitucion: deLa2025(vacaciones)
        }]);

        // La vista del modal, con la nota del día, sin guardar nada
        const vista = await verVistaEl(ABRIL, deLa2025(vacaciones));
        assert.equal(vista.status, 200, JSON.stringify(vista.body));
        assert.deepEqual(Object.keys(vista.body.data).sort(), ['aclaracion', 'html', 'recuadro']);
        assert.deepEqual(vista.body.data.recuadro, {
          resaltado: '2 días hábiles vuelven a tu licencia 2025',
          resto: ' (vence el 31/12/2027), por los asuetos del 24/12 y el 31/12/2026. Al pedirla se arma la nota al Director '
            + 'General y los días vuelven enseguida.'
        });
        assert.equal(vista.body.data.aclaracion,
          'Lleva la fecha del 01/04/2027, el día en que pediste la restitución. Se baja en Word, para imprimir y firmar.');
        const [, nombre] = PERSONAS.adminA;
        for (const texto of ['Comodoro Rivadavia, 1 de abril de 2027', CUERPO_B, nombre, 'Coordinadora de Estadística']) {
          assert.ok(vista.body.data.html.includes(texto), `${texto}: ${vista.body.data.html}`);
        }
        assert.deepEqual(await losPedidos(), []);

        // El pedido: los días vuelven a la 2025 enseguida, y la foto queda sellada y enlazada
        const pedido = await pedirEl(ABRIL, deLa2025(vacaciones));
        assert.equal(pedido.status, 201, JSON.stringify(pedido.body));
        const { id } = pedido.body.data;
        assert.deepEqual(pedido.body,
          { success: true, data: { id }, message: 'Restitución pedida: los 2 días volvieron a tu licencia 2025.' });
        assert.deepEqual(await losPedidos(), [{
          id, licencia_id: vacaciones, anio: 2025, caso: 'restituir', dias: 2, primer_asueto: '2026-12-24', tanda: 0,
          fecha: ABRIL, carga_id: null, activo: 1
        }]);
        assert.deepEqual(await laFoto(vacaciones), abierta(id, 0));
        assert.deepEqual((await losGrupos('adminA', ABRIL)).map(resumenDelGrupo),
          [{ ...porRestituirB(vacaciones), situacion: 'pedida', restitucion_id: id }]);
        const despues = await resumenEl(ABRIL);
        assert.equal(despues.titular.cifra, '23');
        assert.deepEqual(despues.restituciones, []);
        // Las vacaciones siguen con sus 19 días
        const deLasVacaciones = await verNota('adminA', vacaciones);
        assert.ok(deLasVacaciones.body.data.html.includes('diecinueve (19) días hábiles'), deLasVacaciones.body.data.html);

        // La nota del pedido: el segundo paso del modal, con la fecha del pedido (también días después)
        const segundo = {
          html: undefined, fecha: ABRIL,
          aclaracion: 'Lleva la fecha del 01/04/2027, el día en que pediste la restitución. Se baja en Word, para imprimir y '
            + 'firmar.',
          hecho: 'Los 2 días volvieron a tu licencia 2025: te quedan 23 días de vacaciones.',
          vacaciones: { tipo_nombre: 'Vacaciones', fechas_texto: '11/12/2026 al 08/01/2027' }
        };
        for (const fecha of [ABRIL, ANTES_DEL_PLAZO]) {
          const nota = await verNotaDelPedidoEl(fecha, id);
          assert.equal(nota.status, 200, JSON.stringify(nota.body));
          assert.deepEqual({ ...nota.body.data, html: undefined }, segundo, fecha);
          assert.ok(nota.body.data.html.includes(CUERPO_B), nota.body.data.html);
          assert.ok(nota.body.data.html.includes('Comodoro Rivadavia, 1 de abril de 2027'), nota.body.data.html);
        }
        const word = await bajarWordDelPedido('adminA', id);
        assert.equal(word.status, 200);
        assert.equal(word.headers.get('content-type'), TIPO_WORD);
        assert.ok(word.headers.get('content-disposition').endsWith(`filename*=UTF-8''${encodeURIComponent(ARCHIVO_B)}`),
          word.headers.get('content-disposition'));
        const delWord = await textoDelWord(word.body);
        for (const texto of [CUERPO_B, '1 de abril de 2027', nombre, 'Coordinadora de Estadística']) {
          assert.ok(delWord.includes(texto), texto);
        }

        // Después del plazo no se borra: 409, y el pedido queda
        const tarde = await borrarPedidoEl(DESPUES_DEL_PLAZO, id);
        assert.equal(tarde.status, 409, JSON.stringify(tarde.body));
        assert.deepEqual(tarde.body, rechazo(MENSAJES_MI_ESPACIO.restitucionVencida, null));
        assert.deepEqual((await losPedidos()).map((cada) => cada.activo), [1]);
        assert.deepEqual(await laFoto(vacaciones), abierta(id, 0));

        // Antes del plazo: los días vuelven a estar por restituir, con su plazo de siempre
        const borrar = await borrarPedidoEl(ANTES_DEL_PLAZO, id);
        assert.equal(borrar.status, 200, JSON.stringify(borrar.body));
        assert.deepEqual(borrar.body,
          { success: true, message: 'Pedido de restitución borrado: los días vuelven a estar por restituir.' });
        assert.deepEqual((await losPedidos()).map((cada) => cada.activo), [0]);
        assert.deepEqual(await laFoto(vacaciones), abierta(null, 0));
        assert.deepEqual((await losGrupos('adminA', ANTES_DEL_PLAZO)).map(resumenDelGrupo), [porRestituirB(vacaciones)]);
        assert.equal((await resumenEl(ABRIL)).titular.cifra, '21');
        // Un pedido dado de baja ya no está
        const otraVez = await borrarPedidoEl(ANTES_DEL_PLAZO, id);
        const suNota = await verNotaDelPedidoEl(ANTES_DEL_PLAZO, id);
        const suWord = await bajarWordDelPedido('adminA', id);
        for (const res of [otraVez, suNota, suWord]) {
          assert.equal(res.status, 404, JSON.stringify(res.body));
          assert.deepEqual(res.body, NO_ESTA);
        }
      } finally {
        await query('UPDATE usuarios SET cargo = ? WHERE id = ?', [cargo, usuarios.adminA.id]);
      }
    });

    it('dos licencias en la misma tanda comparten el plazo: cargar los días de la 2024 no le cambia el plazo al de la 2025, que '
      + 'se pide con el primer asueto de la tanda', async () => {
      // 15 de la 2024: el 24/12 sale de la 2024 (caso A) y el martes 05/01/2027, de la 2025 (caso B)
      await conArranque('adminA', '2026-11-02');
      await conAnio('adminA', 2026, 20);
      await conSaldo('adminA', 'vacaciones', 2024, '15.0');
      await conSaldo('adminA', 'vacaciones', 2025, '15.0');
      await conSaldo('adminA', 'vacaciones', 2026, '10.0');
      const vacaciones = await conLicencia('adminA', { tipo: 'vacaciones', desde: '2026-12-11', hasta: '2027-01-08' });
      for (const fecha of ['2026-12-24', '2027-01-05']) {
        const res = await api.post('/feriados', { fecha, nombre: 'Asueto', tipo: 'no_laborable', se_repite: false }, como('adminB'));
        assert.equal(res.status, 201, JSON.stringify(res.body));
      }
      const deA = { ...porRestituir(vacaciones), dias: 1, fechas: ['2026-12-24'] };
      const deB = { ...porRestituirB(vacaciones), dias: 1, fechas: ['2027-01-05'] };
      assert.deepEqual((await losGrupos('adminA', VUELVE)).map(resumenDelGrupo), [deA, deB]);
      // El del caso A no se pide: se carga
      const delCasoA = await verVistaEl(VUELVE, { licencia_id: vacaciones, anio: 2024, tanda: 0 });
      assert.deepEqual([delCasoA.status, delCasoA.body], [400, rechazo(MENSAJES_MI_ESPACIO.grupoEsParaTomar, null)]);

      // Se cargan los días de la 2024: el de la 2025 conserva el plazo del 24/12 (sin él, sería el 31/05/2027)
      const cargaA = await cargarEl(VUELVE, cuerpoA(vacaciones, { desde: '2027-04-12' }));
      assert.equal(cargaA.status, 201, JSON.stringify(cargaA.body));
      assert.deepEqual((await losGrupos('adminA', VUELVE)).map(resumenDelGrupo).find((grupo) => grupo.clave === deB.clave), deB);

      // Se pide la restitución del de la 2025: guarda el primer asueto de la tanda, y los dos siguen con el mismo plazo
      const pedido = await pedirEl(VUELVE, deLa2025(vacaciones));
      assert.equal(pedido.status, 201, JSON.stringify(pedido.body));
      assert.equal(pedido.body.message, 'Restitución pedida: el día volvió a tu licencia 2025.');
      const restitucion = (await losPedidos()).find((cada) => cada.caso === 'restituir');
      assert.deepEqual([restitucion.anio, restitucion.dias, restitucion.primer_asueto, restitucion.tanda],
        [2025, 1, '2026-12-24', 0]);
      const grupos = (await losGrupos('adminA', VUELVE)).map(resumenDelGrupo);
      assert.deepEqual(grupos.map((grupo) => [grupo.clave, grupo.situacion, grupo.plazo]),
        [[deA.clave, 'cargada', PLAZO], [deB.clave, 'pedida', PLAZO]]);
    });

    it('los 400, con campo null y sin guardar nada: uno del caso A, uno que no está, uno perdido, una restitución que no '
      + 'sirve y sin modalidad', async () => {
      const vacaciones = await conVacaciones('adminA');
      const deB = await conVacaciones('adminB', 'B');
      await conLosAsuetos();
      const noEsta = rechazo(MENSAJES_MI_ESPACIO.grupoNoPorRestituir, null);
      const casos = [
        [VUELVE, 'adminA', { licencia_id: vacaciones, anio: 2024, tanda: 0 }, rechazo(MENSAJES_MI_ESPACIO.grupoEsParaTomar, null)],
        [VUELVE, 'adminB', { licencia_id: deB, anio: 2024, tanda: 0 }, noEsta],
        [VUELVE, 'adminB', { licencia_id: deB, anio: 2025, tanda: 1 }, noEsta],
        // Pasado el plazo, los días están perdidos: ya no se piden
        [DESPUES_DEL_PLAZO, 'adminB', deLa2025(deB), noEsta],
        [VUELVE, 'adminB', { licencia_id: 'abc', anio: 2025, tanda: 0 }, noEsta],
        [VUELVE, 'adminB', { licencia_id: deB, anio: 2025 }, noEsta],
        [VUELVE, 'adminB', {}, noEsta]
      ];
      for (const [fecha, clave, restitucion, esperado] of casos) {
        const vista = await verVistaEl(fecha, restitucion, { clave });
        assert.equal(vista.status, 400, `${fecha} ${JSON.stringify(restitucion)}: ${JSON.stringify(vista.body)}`);
        assert.deepEqual(vista.body, esperado, `${fecha} ${JSON.stringify(restitucion)}`);
        const pedido = await pedirEl(fecha, restitucion, { clave });
        assert.equal(pedido.status, 400, `${fecha} ${JSON.stringify(restitucion)}: ${JSON.stringify(pedido.body)}`);
        assert.deepEqual(pedido.body, esperado, `${fecha} ${JSON.stringify(restitucion)}`);
      }
      // Sin modalidad, lo dice (como «Cargar licencia»)
      await query('UPDATE usuarios SET vinculo = NULL WHERE id = ?', [usuarios.adminB.id]);
      try {
        for (const accion of [verVistaEl, pedirEl]) {
          const res = await accion(VUELVE, deLa2025(deB), { clave: 'adminB' });
          assert.deepEqual([res.status, res.body], [400, rechazo(MENSAJES_MI_ESPACIO.sinModalidad, null)]);
        }
      } finally {
        await query('UPDATE usuarios SET vinculo = ? WHERE id = ?', ['planta_permanente', usuarios.adminB.id]);
      }
      assert.deepEqual([await losPedidos('adminA'), await losPedidos('adminB')], [[], []]);
      assert.deepEqual([await laFoto(vacaciones), await laFoto(deB)], [abierta(), abierta()]);
    });

    it('dos pedidos a la vez dejan uno solo: el segundo da 400', async () => {
      const vacaciones = await conVacaciones('adminA', 'B');
      await conLosAsuetos();
      const respuestas = await enElDia(ABRIL, () => Promise.all([
        llamar(controlador.pedirRestitucion, { body: deLa2025(vacaciones) }),
        llamar(controlador.pedirRestitucion, { body: deLa2025(vacaciones) })
      ]));
      assert.deepEqual(respuestas.map((res) => res.status).sort(), [201, 400], JSON.stringify(respuestas.map((res) => res.body)));
      assert.deepEqual(respuestas.find((res) => res.status === 400).body,
        rechazo(MENSAJES_MI_ESPACIO.grupoNoPorRestituir, null));
      const { id } = respuestas.find((res) => res.status === 201).body.data;
      assert.deepEqual((await losPedidos()).map((pedido) => [pedido.id, pedido.activo]), [[id, 1]]);
      assert.deepEqual(await laFoto(vacaciones), abierta(id, 0));
    });

    it('lo ajeno: el grupo de otra persona no está para restituir, y su pedido da 404, como uno que no existe o un pedido '
      + 'del caso A', async () => {
      const vacaciones = await conVacaciones('adminA', 'B');
      await conLosAsuetos();
      await conArranque('adminB', '2026-11-02');
      await conAnio('adminB', 2026, 20);
      for (const accion of [verVistaEl, pedirEl]) {
        const res = await accion(ABRIL, deLa2025(vacaciones), { clave: 'adminB' });
        assert.deepEqual([res.status, res.body], [400, rechazo(MENSAJES_MI_ESPACIO.grupoNoPorRestituir, null)]);
      }
      assert.deepEqual([await losPedidos('adminA'), await losPedidos('adminB')], [[], []]);

      const { body } = await pedirEl(ABRIL, deLa2025(vacaciones));
      const { id } = body.data;
      // Un pedido del caso A (el de unos días restituidos de Julieta, cargado por SQL) se borra borrando su carga
      const otra = await conVacaciones('editor');
      const carga = await conLicencia('editor', { tipo: 'restituidos', desde: '2027-04-12', hasta: '2027-04-13' });
      const delCasoA = await conRestitucion('editor', {
        licencia_id: otra, anio: 2024, caso: 'tomar', dias: 2, primer_asueto: '2026-12-24', tanda: 0, fecha: VUELVE,
        carga_id: carga
      });
      const pedidos = [
        ['adminB', id], ['adminA', 'abc'], ['adminA', '0'], ['adminA', '1.5'], ['adminA', 999999], ['editor', delCasoA]
      ];
      for (const [clave, pedidoId] of pedidos) {
        const borrar = await borrarPedidoEl(ABRIL, pedidoId, { clave });
        const nota = await verNotaDelPedidoEl(ABRIL, pedidoId, { clave });
        const word = await bajarWordDelPedido(clave, pedidoId);
        for (const res of [borrar, nota, word]) {
          assert.equal(res.status, 404, `${clave} ${pedidoId}: ${JSON.stringify(res.body)}`);
          assert.deepEqual(res.body, NO_ESTA, `${clave} ${pedidoId}`);
        }
      }
      assert.deepEqual((await losPedidos('adminA')).map((pedido) => [pedido.id, pedido.activo]), [[id, 1]]);
      assert.deepEqual((await losPedidos('editor')).map((pedido) => [pedido.id, pedido.activo]), [[delCasoA, 1]]);
    });

    it('sin modalidad o sin sus vacaciones, la nota y el borrado se apoyan en el pedido guardado', async () => {
      const vacaciones = await conVacaciones('adminA', 'B');
      await conLosAsuetos();
      const { body } = await pedirEl(ABRIL, deLa2025(vacaciones));
      const { id } = body.data;
      // Se borran las vacaciones de las que salen: la nota sigue diciendo cuáles eran
      const sinVacaciones = await borrarEl(ABRIL, vacaciones);
      assert.equal(sinVacaciones.status, 200, JSON.stringify(sinVacaciones.body));
      const nota = await verNotaDelPedidoEl(ABRIL, id);
      assert.equal(nota.status, 200, JSON.stringify(nota.body));
      assert.deepEqual(nota.body.data.vacaciones, { tipo_nombre: 'Vacaciones', fechas_texto: '11/12/2026 al 08/01/2027' });
      assert.ok(nota.body.data.html.includes(CUERPO_B), nota.body.data.html);

      // Sin modalidad no hay grupos: la nota sale igual (sin lo que queda, que depende de ella), el Word y el borrado también
      await query('UPDATE usuarios SET vinculo = NULL WHERE id = ?', [usuarios.adminA.id]);
      try {
        const sinModalidad = await verNotaDelPedidoEl(ABRIL, id);
        assert.equal(sinModalidad.status, 200, JSON.stringify(sinModalidad.body));
        assert.equal(sinModalidad.body.data.hecho, '');
        assert.ok(sinModalidad.body.data.html.includes(CUERPO_B), sinModalidad.body.data.html);
        assert.ok((await textoDelWord((await bajarWordDelPedido('adminA', id)).body)).includes(CUERPO_B));
        // Las vacaciones ya no están: los días no vuelven a estar por restituir, y el mensaje no lo promete
        const borrar = await borrarPedidoEl(ABRIL, id);
        assert.equal(borrar.status, 200, JSON.stringify(borrar.body));
        assert.deepEqual(borrar.body, { success: true, message: 'Pedido de restitución borrado.' });
        assert.deepEqual((await losPedidos()).map((pedido) => pedido.activo), [0]);
      } finally {
        await query('UPDATE usuarios SET vinculo = ? WHERE id = ?', ['planta_permanente', usuarios.adminA.id]);
      }
    });

    it('el mensaje del borrado dice que los días vuelven a estar por restituir solo si es así: con un asueto dado de baja, '
      + 'el otro sigue; con los dos dados de baja, no', async () => {
      const vacaciones = await conVacaciones('adminA', 'B');
      await conLosAsuetos();
      const darDeBaja = async (fecha) => {
        const [{ id }] = await query("SELECT id FROM feriados WHERE fecha = ? AND activo = 1", [fecha]);
        const res = await api.delete(`/feriados/${id}`, como('adminB'));
        assert.equal(res.status, 200, JSON.stringify(res.body));
      };
      const primero = await pedirEl(ABRIL, deLa2025(vacaciones));
      assert.equal(primero.status, 201, JSON.stringify(primero.body));

      // Sin el asueto del 31/12, el 24/12 sigue restituible: vuelve a estar por restituir
      await darDeBaja('2026-12-31');
      const conUno = await borrarPedidoEl(ABRIL, primero.body.data.id);
      assert.equal(conUno.status, 200, JSON.stringify(conUno.body));
      assert.deepEqual(conUno.body,
        { success: true, message: 'Pedido de restitución borrado: los días vuelven a estar por restituir.' });
      assert.deepEqual((await losGrupos('adminA', ABRIL)).map(resumenDelGrupo),
        [{ ...porRestituirB(vacaciones), dias: 1, fechas: ['2026-12-24'] }]);

      // Sin los dos, nada vuelve a estar por restituir
      const segundo = await pedirEl(ABRIL, deLa2025(vacaciones));
      assert.equal(segundo.status, 201, JSON.stringify(segundo.body));
      await darDeBaja('2026-12-24');
      const sinNinguno = await borrarPedidoEl(ABRIL, segundo.body.data.id);
      assert.equal(sinNinguno.status, 200, JSON.stringify(sinNinguno.body));
      assert.deepEqual(sinNinguno.body, { success: true, message: 'Pedido de restitución borrado.' });
      assert.deepEqual(await losGrupos('adminA', ABRIL), []);
      assert.deepEqual((await losPedidos()).map((pedido) => pedido.activo), [0, 0]);
    });

    it('el mismo día del plazo se pide y se borra (201 y 200); el día hábil siguiente, no (400 y 409)', async () => {
      const vacaciones = await conVacaciones('adminA', 'B');
      const deB = await conVacaciones('adminB', 'B');
      await conLosAsuetos();
      const pedido = await pedirEl(PLAZO, deLa2025(vacaciones));
      assert.equal(pedido.status, 201, JSON.stringify(pedido.body));
      assert.deepEqual((await losPedidos()).map((cada) => [cada.fecha, cada.activo]), [[PLAZO, 1]]);
      const borrar = await borrarPedidoEl(PLAZO, pedido.body.data.id);
      assert.equal(borrar.status, 200, JSON.stringify(borrar.body));
      assert.equal(borrar.body.message, 'Pedido de restitución borrado: los días vuelven a estar por restituir.');

      // Pedido otra vez el día del plazo, el día hábil siguiente ya no se borra
      const otra = await pedirEl(PLAZO, deLa2025(vacaciones));
      assert.equal(otra.status, 201, JSON.stringify(otra.body));
      const tarde = await borrarPedidoEl(DESPUES_DEL_PLAZO, otra.body.data.id);
      assert.deepEqual([tarde.status, tarde.body], [409, rechazo(MENSAJES_MI_ESPACIO.restitucionVencida, null)]);
      assert.deepEqual((await losPedidos()).map((cada) => cada.activo), [0, 1]);
      // Y sin pedir a tiempo, el día hábil siguiente los días están perdidos: ni la vista ni el pedido
      for (const accion of [verVistaEl, pedirEl]) {
        const res = await accion(DESPUES_DEL_PLAZO, deLa2025(deB), { clave: 'adminB' });
        assert.deepEqual([res.status, res.body], [400, rechazo(MENSAJES_MI_ESPACIO.grupoNoPorRestituir, null)]);
      }
      assert.deepEqual(await losPedidos('adminB'), []);
    });

    it('volver a pedir después de borrar: la tanda sellada se conserva (el pedido nuevo, con la misma tanda y el mismo plazo) y '
      + 'la cuenta de pedidos incluye el dado de baja (un asueto que llega después arma la tanda siguiente)', async () => {
      const vacaciones = await conVacaciones('adminA', 'B');
      await conLosAsuetos();
      const primero = await pedirEl(ABRIL, deLa2025(vacaciones));
      assert.equal(primero.status, 201, JSON.stringify(primero.body));
      const borrar = await borrarPedidoEl(ABRIL, primero.body.data.id);
      assert.equal(borrar.status, 200, JSON.stringify(borrar.body));
      assert.deepEqual(await laFoto(vacaciones), abierta(null, 0));

      // Un asueto el jueves 07/01/2027, después del primer pedido: su tanda es la 1 (cuenta el pedido dado de baja), con su plazo
      const res = await api.post('/feriados', { fecha: '2027-01-07', nombre: 'Asueto', tipo: 'no_laborable', se_repite: false },
        como('adminB'));
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const deLaTanda1 = {
        ...porRestituirB(vacaciones), clave: `${vacaciones}-2025-1`, dias: 1, fechas: ['2027-01-07'], plazo: '2027-05-31'
      };
      assert.deepEqual((await losGrupos('adminA', ABRIL)).map(resumenDelGrupo), [porRestituirB(vacaciones), deLaTanda1]);

      // Se vuelve a pedir la tanda 0: la misma tanda, el mismo primer asueto y el mismo plazo; el asueto nuevo queda sellado
      // en la tanda 1, sin pedido
      const segundo = await pedirEl(ABRIL, deLa2025(vacaciones));
      assert.equal(segundo.status, 201, JSON.stringify(segundo.body));
      const { id } = segundo.body.data;
      assert.deepEqual((await losPedidos()).map((pedido) => [pedido.id, pedido.tanda, pedido.primer_asueto, pedido.dias,
        pedido.activo]), [[primero.body.data.id, 0, '2026-12-24', 2, 0], [id, 0, '2026-12-24', 2, 1]]);
      assert.deepEqual(await laFoto(vacaciones), [
        ...abierta(id, 0), { fecha: '2027-01-07', tanda: 1, restitucion_id: null }
      ]);
      assert.deepEqual((await losGrupos('adminA', ABRIL)).map(resumenDelGrupo),
        [{ ...porRestituirB(vacaciones), situacion: 'pedida', restitucion_id: id }, deLaTanda1]);
    });

    it('firmaDe: la firma de la persona (null con un id que no sirve o que no existe); un vínculo de contrato da su renglón en '
      + 'la nota B', async () => {
      for (const raro of [undefined, null, '', 'abc', 0, -1, 1.5, '1.5', 999999]) {
        assert.equal(await datos.firmaDe(raro), null, JSON.stringify(raro));
      }
      const [guardada] = await query('SELECT cargo, vinculo FROM usuarios WHERE id = ?', [usuarios.adminA.id]);
      assert.deepEqual(await datos.firmaDe(usuarios.adminA.id),
        { nombre: PERSONAS.adminA[1], cargo: guardada.cargo ?? null, vinculo: 'planta_permanente' });
      assert.deepEqual(await datos.firmaDe(String(usuarios.adminA.id)), await datos.firmaDe(usuarios.adminA.id));

      const vacaciones = await conVacaciones('adminA', 'B');
      await conLosAsuetos();
      const { body } = await pedirEl(ABRIL, deLa2025(vacaciones));
      await query('UPDATE usuarios SET vinculo = ?, cargo = ? WHERE id = ?', ['contrato', 'Analista de Datos', usuarios.adminA.id]);
      try {
        assert.deepEqual(await datos.firmaDe(usuarios.adminA.id),
          { nombre: PERSONAS.adminA[1], cargo: 'Analista de Datos', vinculo: 'contrato' });
        const nota = await verNotaDelPedidoEl(ABRIL, body.data.id);
        assert.equal(nota.status, 200, JSON.stringify(nota.body));
        const firma = '<div class="firma"><p>______________________________</p>'
          + `<p>${PERSONAS.adminA[1]}</p><p class="chico">Personal contratado, cumpliendo funciones de</p><p>Analista de Datos</p>`;
        assert.ok(nota.body.data.html.includes(firma), nota.body.data.html);
        assert.ok((await textoDelWord((await bajarWordDelPedido('adminA', body.data.id)).body))
          .includes('Personal contratado, cumpliendo funciones de'));
      } finally {
        await query('UPDATE usuarios SET vinculo = ?, cargo = ? WHERE id = ?',
          ['planta_permanente', guardada.cargo, usuarios.adminA.id]);
      }
    });
  });
});

// Las horas a favor de contrato con horas acumuladas (spec 2026-11-03-mi-espacio-horas-acumuladas, 7): `horas` es el total del
// día y `horas_acumuladas`, la parte que sale de las acumuladas (lo que les sobró a los meses que ya terminaron y el saldo
// inicial de horas no utilizadas). La API usa la fecha real: las fechas se arman desde hoy, con la tabla `feriados` vacía (los
// días hábiles son los de lunes a viernes sin los 9 fijos). Las personas son las inventadas de arriba: el editor y el
// colaborador son de contrato (el editor pasa a Configuración; el colaborador, no)
describe('las horas a favor con horas acumuladas (spec 2026-11-03-mi-espacio-horas-acumuladas, 7)', () => {
  const MES_HOY = hoy.slice(0, 7);
  // El primer día hábil desde hoy y su mes, el de las horas a favor que se usan (el en curso, salvo que ya no le queden días
  // hábiles); el siguiente, el de una carga a futuro
  const DIA = proximoDiaHabil(hoy);
  const MES_DE_USO = DIA.slice(0, 7);
  const primerHabilDe = (mes) => proximoDiaHabil(`${mes}-01`);
  const DIA_DEL_MES_QUE_VIENE = primerHabilDe(mesMas(MES_DE_USO, 1));
  // Un mes que ya terminó (el pasado) y el anterior a ese: sus salidas dan las horas a favor del pasado, que sobraron
  const MES_PASADO = mesMas(MES_HOY, -1);
  const MES_ANTEPASADO = mesMas(MES_HOY, -2);
  const DIA_PASADO = primerHabilDe(MES_PASADO);
  const OTRO_DIA_PASADO = proximoDiaHabil(sumarDias(DIA_PASADO, 1));

  const cargar = (clave, cuerpo) => api.post('/mi-espacio/licencias', cuerpo, como(clave));
  const corregir = (clave, id, cuerpo) => api.put(`/mi-espacio/licencias/${id}`, cuerpo, como(clave));
  const topes = (clave, consulta = '') => api.get(`/mi-espacio/horas-a-favor/topes${consulta}`, como(clave));
  // Un día de horas a favor; sin `horas_acumuladas`, el cuerpo no trae la clave (una página anterior)
  const unDia = (desde, horas, horas_acumuladas) => ({
    tipo: 'horas_a_favor', desde, hasta: desde, horas, ...(horas_acumuladas === undefined ? {} : { horas_acumuladas })
  });
  // Las licencias activas de una persona como quedaron en la base (los DECIMAL, como número; NULL sigue null)
  const guardadasDe = async (clave) => (await query(
    `SELECT id, DATE_FORMAT(desde, '%Y-%m-%d') AS desde, horas, horas_acumuladas, oficial, licencia_oficial_id
     FROM mi_espacio_licencias WHERE usuario_id = ? AND activo = 1 ORDER BY desde, id`,
    [usuarios[clave].id]
  )).map((fila) => ({
    ...fila, horas: Number(fila.horas), horas_acumuladas: fila.horas_acumuladas === null ? null : Number(fila.horas_acumuladas)
  }));
  const lasHorasDe = async (clave) => (await guardadasDe(clave)).map((fila) => [fila.horas, fila.horas_acumuladas]);
  // 6,5 horas a favor en el mes de uso (una salida a las 21:30 el mes anterior) y 1,5 de saldo inicial de horas no
  // utilizadas, con el arranque hoy
  const conHorasDeUso = async (clave) => {
    await listoParaCargar(clave);
    await conSaldo(clave, 'horas_no_utilizadas', ANIO, '1.5');
    await conSalida(clave, { fecha: primerHabilDe(mesMas(MES_DE_USO, -1)), salida: '21:30:00' });
  };
  const topesDe = (mes, del_mes, acumuladas, termino = false) =>
    ({ mes, mes_texto: nombreDelMes(mes), del_mes, acumuladas, termino });

  it('7 horas con 0,5 acumuladas: se guardan las dos y es de día entero (pasa a Configuración y «Hoy no están» lo muestra)',
    async () => {
      await conHorasDeUso('editor');
      const res = await cargar('editor', unDia(DIA, 7, 0.5));
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const [fila] = await guardadasDe('editor');
      assert.deepEqual([fila.id, fila.desde, fila.horas, fila.horas_acumuladas], [res.body.data.id, DIA, 7, 0.5]);
      assert.equal(fila.oficial, 'creada');
      const oficiales = await query(
        `SELECT id, DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta
         FROM usuarios_licencias WHERE usuario_id = ? AND anulada = 0`, [usuarios.editor.id]);
      assert.deepEqual(oficiales.map(({ desde, hasta }) => [desde, hasta]), [[DIA, DIA]]);
      assert.equal(fila.licencia_oficial_id, oficiales[0].id);

      const ausentes = await api.get(`/mi-espacio/ausentes?desde=${DIA}&hasta=${DIA}`, como('adminA'));
      assert.equal(ausentes.status, 200, JSON.stringify(ausentes.body));
      assert.deepEqual(ausentes.body.data.ausentes.map((ausente) => ausente.nombre), ['Carla']);

      // La nota dice el total y, después de los dos puntos, la parte del mes (las 6,5 de la salida del mes anterior) y la
      // acumulada (spec, 9), con la fecha que arma el servidor
      const nota = await api.get(`/mi-espacio/licencias/${fila.id}/nota`, como('editor'));
      assert.equal(nota.status, 200, JSON.stringify(nota.body));
      const cuerpo = `el usufructo de siete (7) horas a favor el día ${diaDeLaSemana(DIA)} ${formatoLargo(DIA)}: seis horas y `
        + `media (6,5) correspondientes a las horas extras realizadas en ${mesEnFrase(mesMas(MES_DE_USO, -1))} y media hora `
        + '(0,5) de horas extras no usufructuadas de meses anteriores.';
      assert.ok(nota.body.data.html.includes(cuerpo), nota.body.data.html);
    });

  it('7 horas con 1,5 acumuladas (5,5 del mes): 201', async () => {
    await conHorasDeUso('colab');
    const res = await cargar('colab', unDia(DIA, 7, 1.5));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const [fila] = await guardadasDe('colab');
    assert.deepEqual([fila.horas, fila.horas_acumuladas, fila.oficial], [7, 1.5, null]);
  });

  it('8 horas: 400 en `horas`; 7 con 2 acumuladas: 400 en `horas_acumuladas` con lo que queda. Ninguna se guarda', async () => {
    await conHorasDeUso('colab');
    const ocho = await cargar('colab', unDia(DIA, 8, 0.5));
    assert.equal(ocho.status, 400);
    assert.deepEqual(ocho.body, rechazo(MENSAJES_MI_ESPACIO.horasMedias, 'horas'));
    const dos = await cargar('colab', unDia(DIA, 7, 2));
    assert.equal(dos.status, 400);
    assert.deepEqual(dos.body, rechazo('Te quedan 1,5 horas acumuladas.', 'horas_acumuladas'));
    assert.deepEqual(await guardadasDe('colab'), []);
  });

  it('horas acumuladas que no van de a media hora hasta el total: 400 en `horas_acumuladas`, sin guardar nada', async () => {
    await conHorasDeUso('colab');
    for (const valor of [0.25, -0.5, '0,5', true, 7.5]) {
      const res = await cargar('colab', unDia(DIA, 7, valor));
      assert.equal(res.status, 400, String(valor));
      assert.deepEqual(res.body, rechazo(MENSAJES_MI_ESPACIO.acumuladasMedias, 'horas_acumuladas'), String(valor));
    }
    assert.deepEqual(await guardadasDe('colab'), []);
  });

  it('sin la clave `horas_acumuladas` (una página anterior): 7 horas dan el error de hoy; 6,5 se guardan con NULL', async () => {
    await conHorasDeUso('colab');
    const siete = await cargar('colab', unDia(DIA, 7));
    assert.equal(siete.status, 400);
    assert.deepEqual(siete.body, rechazo(textoSinHorasAFavor(MES_DE_USO, 6.5), 'horas'));
    assert.deepEqual(await guardadasDe('colab'), []);
    const res = await cargar('colab', unDia(DIA, 6.5));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual(await lasHorasDe('colab'), [[6.5, null]]);
  });

  it('una franquicia de planta con `horas_acumuladas`: la clave se ignora y queda NULL', async () => {
    await listoParaCargar('adminA');
    const res = await cargar('adminA', { tipo: 'franquicia', desde: q(0), hasta: q(0), horas: 3, horas_acumuladas: 1 });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual(await lasHorasDe('adminA'), [[3, null]]);
  });

  it('corregir: la combinada sin cambios, 200 (sus horas vuelven a los topes); a solo del mes, 200 y vuelven las acumuladas',
    async () => {
      await conHorasDeUso('colab');
      const alta = await cargar('colab', unDia(DIA, 7, 0.5));
      assert.equal(alta.status, 201, JSON.stringify(alta.body));
      const { id } = alta.body.data;
      const igual = await corregir('colab', id, unDia(DIA, 7, 0.5));
      assert.equal(igual.status, 200, JSON.stringify(igual.body));
      assert.deepEqual(await lasHorasDe('colab'), [[7, 0.5]]);

      const delMes = await corregir('colab', id, unDia(DIA, 6.5));
      assert.equal(delMes.status, 200, JSON.stringify(delMes.body));
      assert.deepEqual(await lasHorasDe('colab'), [[6.5, null]]);
      const res = await topes('colab', `?fecha=${DIA}`);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual(res.body.data, topesDe(MES_DE_USO, 0, 1.5));
    });

  it('el doble envío: dos POST iguales a la vez, uno entra y el otro da 400 (superpuesta), nunca dos', async () => {
    await conHorasDeUso('colab');
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      await query('DELETE FROM mi_espacio_licencias');
      const cuerpo = unDia(DIA, 7, 0.5);
      const respuestas = await Promise.all([cargar('colab', cuerpo), cargar('colab', cuerpo)]);
      assert.deepEqual(respuestas.map((res) => res.status).sort(), [201, 400], JSON.stringify(respuestas.map((res) => res.body)));
      const rechazada = respuestas.find((res) => res.status === 400);
      assert.deepEqual(rechazada.body, rechazo(textoSuperpuesta(DIA), 'desde'));
      assert.equal((await guardadasDe('colab')).length, 1, `vuelta ${vuelta}`);
    }
  });

  it('una carga a futuro usa las acumuladas de hoy: el saldo inicial entra; con el sobrante del mes en curso, no', async () => {
    await conHorasDeUso('colab');
    // Lo que le sobra al mes de uso todavía no es acumulado: el mes no terminó
    const conElSobrante = await cargar('colab', unDia(DIA_DEL_MES_QUE_VIENE, 2, 2));
    assert.equal(conElSobrante.status, 400);
    assert.deepEqual(conElSobrante.body, rechazo(textoQuedanAcumuladas(1.5), 'horas_acumuladas'));
    const res = await cargar('colab', unDia(DIA_DEL_MES_QUE_VIENE, 1.5, 1.5));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const [fila] = await guardadasDe('colab');
    assert.deepEqual([fila.desde, fila.horas, fila.horas_acumuladas], [DIA_DEL_MES_QUE_VIENE, 1.5, 1.5]);
  });

  it('una carga tarde: la parte de un mes que ya terminó entra hasta lo que le sobraba y baja las acumuladas en lo mismo',
    async () => {
      // El arranque, el 1° del antepasado; 8 horas de salidas ese mes (dos días a las 19:00): 8 horas a favor del pasado,
      // que sobraron y son acumuladas
      const arranque = `${MES_ANTEPASADO}-01`;
      await conArranque('colab', arranque);
      for (const anio of new Set([Number(arranque.slice(0, 4)), ANIO])) await conAnio('colab', anio, 20);
      const primero = primerHabilDe(MES_ANTEPASADO);
      await conSalida('colab', { fecha: primero, salida: '19:00:00' });
      await conSalida('colab', { fecha: proximoDiaHabil(sumarDias(primero, 1)), salida: '19:00:00' });
      const antes = await topes('colab', `?fecha=${DIA_PASADO}`);
      assert.equal(antes.status, 200, JSON.stringify(antes.body));
      assert.deepEqual(antes.body.data, topesDe(MES_PASADO, 8, 8, true));

      const res = await cargar('colab', unDia(DIA_PASADO, 7));
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const deHoy = await topes('colab');
      assert.equal(deHoy.body.data.acumuladas, 1);
      const otro = await topes('colab', `?fecha=${OTRO_DIA_PASADO}`);
      assert.deepEqual(otro.body.data, topesDe(MES_PASADO, 1, 1, true));

      const demas = await cargar('colab', unDia(OTRO_DIA_PASADO, 1.5));
      assert.equal(demas.status, 400);
      assert.deepEqual(demas.body, rechazo(textoSinHorasAFavor(MES_PASADO, 1), 'horas'));
      assert.deepEqual(await lasHorasDe('colab'), [[7, null]]);
    });

  describe('GET /mi-espacio/horas-a-favor/topes', () => {
    it('sin `fecha`, los de hoy; con una fecha del mes de uso, los de ese mes', async () => {
      await conHorasDeUso('colab');
      const sinFecha = await topes('colab');
      assert.equal(sinFecha.status, 200, JSON.stringify(sinFecha.body));
      assert.equal(sinFecha.body.data.mes, MES_HOY);
      const conHoy = await topes('colab', `?fecha=${hoy}`);
      assert.deepEqual(sinFecha.body, conHoy.body);
      const vacia = await topes('colab', '?fecha=');
      assert.deepEqual(vacia.body, conHoy.body);

      // El último día del mes de uso: otro que hoy (salvo que hoy lo sea) y nunca anterior al arranque, que es hoy (con una fecha
      // anterior al arranque, las acumuladas dan 0)
      const ultimoDelMes = sumarDias(`${mesMas(MES_DE_USO, 1)}-01`, -1);
      const res = await topes('colab', `?fecha=${ultimoDelMes}`);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual(res.body, { success: true, data: topesDe(MES_DE_USO, 6.5, 1.5) });
    });

    it('con `id`: una carga propia vuelve a los topes; una ajena, una dada de baja o un id que no sirve, se ignoran',
      async () => {
        await conHorasDeUso('colab');
        const alta = await cargar('colab', unDia(DIA, 7, 0.5));
        assert.equal(alta.status, 201, JSON.stringify(alta.body));
        const { id } = alta.body.data;
        const sinId = await topes('colab', `?fecha=${DIA}`);
        assert.deepEqual(sinId.body.data, topesDe(MES_DE_USO, 0, 1));
        const conId = await topes('colab', `?fecha=${DIA}&id=${id}`);
        assert.deepEqual(conId.body.data, topesDe(MES_DE_USO, 6.5, 1.5));

        // Una carga del editor (para el colaborador no existe) y una propia dada de baja
        await conHorasDeUso('editor');
        const ajena = await conLicencia('editor', { tipo: 'horas_a_favor', desde: DIA, horas: '7.0', horas_acumuladas: '0.5' });
        const baja = await conLicencia('colab', { tipo: 'horas_a_favor', desde: q(1), horas: '1.0', activo: 0 });
        for (const otro of [ajena, baja, 'abc', 0, -1, 999999]) {
          const res = await topes('colab', `?fecha=${DIA}&id=${otro}`);
          assert.equal(res.status, 200, String(otro));
          assert.deepEqual(res.body.data, topesDe(MES_DE_USO, 0, 1), String(otro));
        }
      });

    it('una fecha que no es una fecha: 400 en `fecha`', async () => {
      await conHorasDeUso('colab');
      for (const consulta of ['?fecha=x', '?fecha=2026-02-30', `?fecha=${hoy}&fecha=${hoy}`]) {
        for (const clave of ['colab', 'lector']) {
          const res = await topes(clave, consulta);
          assert.equal(res.status, 400, `${clave} ${consulta}`);
          assert.deepEqual(res.body, rechazo(MENSAJES_MI_ESPACIO.fecha, 'fecha'), `${clave} ${consulta}`);
        }
      }
    });

    it('planta: `data` null; contrato sin arranque, también; sin modalidad, el mensaje de siempre', async () => {
      await listoParaCargar('adminA');
      const planta = await topes('adminA');
      assert.equal(planta.status, 200, JSON.stringify(planta.body));
      assert.deepEqual(planta.body, { success: true, data: null });
      const sinArranque = await topes('colab');
      assert.deepEqual(sinArranque.body, { success: true, data: null });
      const lector = await topes('lector');
      assert.equal(lector.status, 200);
      assert.deepEqual(lector.body, { success: true, data: { modalidad: null, mensaje: MENSAJES_MI_ESPACIO.sinModalidad } });
    });

    it('un 500 dice su mensaje fijo, con la pila solo en la consola', async () => {
      const log = mock.method(console, 'error', () => {});
      const respuesta = { status(codigo) { this.codigo = codigo; return this; }, json(cuerpo) { this.cuerpo = cuerpo; } };
      try {
        // Un pedido sin usuario: leer el contexto tira
        await controlador.verTopesDeHorasAFavor({ query: {} }, respuesta);
      } finally {
        log.mock.restore();
      }
      assert.equal(respuesta.codigo, 500);
      assert.deepEqual(respuesta.cuerpo, { success: false, error: 'Error al obtener las horas a favor' });
      assert.equal(log.mock.callCount(), 1);
    });
  });

  it('lo ajeno: corregir una carga de otra persona da el 404 de siempre', async () => {
    await conHorasDeUso('colab');
    const ajena = await conLicencia('editor', { tipo: 'horas_a_favor', desde: DIA, horas: '7.0', horas_acumuladas: '0.5' });
    const res = await corregir('colab', ajena, unDia(DIA, 7, 0.5));
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, NO_ENCONTRADA);
    assert.deepEqual(await lasHorasDe('editor'), [[7, 0.5]]);
  });
});

// El plazo nuevo del franco compensatorio de planta (spec 2026-12-14-mi-espacio-franco-plazo, 5, 7 y 13): un franco se carga
// dentro de M+2 y su día va del 1 de M+2 al último día de M+3. El mes de sus horas, `mes_horas`, lo escribe el servidor al
// cargarlo (el mes de hoy menos dos) y una corrección no lo cambia; uno que llega en el cuerpo no se lee. Lo de hoy va por HTTP,
// con fechas relativas a hoy; lo de un día fijo, por el controlador (mock.timers: el servidor de prueba no tiene el reloj
// falso). La persona es adminA (inventada), de planta permanente
describe('el plazo del franco: el mes de sus horas', () => {
  // El mes de las horas de cada licencia de adminA, como quedó en la base: [id, tipo, desde, mes_horas]
  const mesesGuardados = async (clave = 'adminA') => (await query(
    `SELECT id, tipo, DATE_FORMAT(desde, '%Y-%m-%d') AS desde, mes_horas
     FROM mi_espacio_licencias WHERE usuario_id = ? AND activo = 1 ORDER BY id`,
    [usuarios[clave].id])).map(f => [f.id, f.tipo, f.desde, f.mes_horas]);
  // 7 horas extras al 100 % el día 10 de un mes 'AAAA-MM': un franco
  const conUnFrancoDe = (mes, clave = 'adminA') =>
    conHorasExtras(clave, { fecha: `${mes}-10`, desde: '14:00:00', hasta: '21:00:00' });

  describe('con el reloj de verdad', () => {
    const MES_DE_HOY = hoy.slice(0, 7);
    // Las horas de un franco que hoy se carga: las del mes de hoy menos dos
    const MES_HORAS = mesMas(MES_DE_HOY, -2);
    // Los dos primeros días hábiles después de hoy (la tabla de feriados está vacía): caen siempre en el mes de hoy o en el
    // siguiente, dentro de la ventana, que va del 1 del mes de hoy al último día del siguiente
    const habilDespuesDe = (fecha) => {
      let otro = sumarDias(fecha, 1);
      while (!esDiaHabil(otro)) otro = sumarDias(otro, 1);
      return otro;
    };
    const DIA = habilDespuesDe(hoy);
    const OTRO_DIA = habilDespuesDe(DIA);

    it('un POST guarda el mes de hoy menos dos, aunque el cuerpo mande otro; un PUT no lo cambia; otro tipo, NULL', async () => {
      await listoParaCargar('adminA');
      await conUnFrancoDe(MES_HORAS);
      const res = await api.post('/mi-espacio/licencias', { tipo: 'franco', desde: DIA, hasta: DIA, mes_horas: '2020-01' },
        como('adminA'));
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const id = res.body.data.id;
      assert.deepEqual(await mesesGuardados(), [[id, 'franco', DIA, MES_HORAS]]);
      // Corregirlo a otro día de su ventana, también mandando otro mes: el mismo
      const corregido = await api.put(`/mi-espacio/licencias/${id}`,
        { tipo: 'franco', desde: OTRO_DIA, hasta: OTRO_DIA, mes_horas: '2020-01' }, como('adminA'));
      assert.equal(corregido.status, 200, JSON.stringify(corregido.body));
      assert.deepEqual(await mesesGuardados(), [[id, 'franco', OTRO_DIA, MES_HORAS]]);
      // Pasarlo a otro tipo lo deja sin mes de las horas
      const medica = await api.put(`/mi-espacio/licencias/${id}`, { tipo: 'medica', desde: OTRO_DIA, hasta: OTRO_DIA },
        como('adminA'));
      assert.equal(medica.status, 200, JSON.stringify(medica.body));
      assert.deepEqual(await mesesGuardados(), [[id, 'medica', OTRO_DIA, null]]);
      // Y una carga de otro tipo, aunque el cuerpo mande un mes, también
      const otra = await api.post('/mi-espacio/licencias', { tipo: 'familiar', desde: q(2), hasta: q(2), mes_horas: MES_HORAS },
        como('adminA'));
      assert.equal(otra.status, 201, JSON.stringify(otra.body));
      assert.deepEqual((await mesesGuardados()).at(-1), [otra.body.data.id, 'familiar', q(2), null]);
    });

    it('un franco con el día fuera de su ventana, o sin francos de ese mes para cargar, da 400 en desde y no se guarda', async () => {
      await listoParaCargar('adminA');
      await conUnFrancoDe(MES_HORAS);
      // Dos meses después del de hoy ya no es de la ventana (va del 1 del mes de hoy al último día del siguiente)
      let fuera = `${mesMas(MES_DE_HOY, 2)}-15`;
      while (!esDiaHabil(fuera)) fuera = sumarDias(fuera, 1);
      const res = await api.post('/mi-espacio/licencias', { tipo: 'franco', desde: fuera, hasta: fuera }, como('adminA'));
      assert.equal(res.status, 400, JSON.stringify(res.body));
      assert.deepEqual(res.body, rechazo(textoVentanaDelFranco(MES_HORAS), 'desde'));
      // El de su ventana entra; un segundo ya no tiene franco de ese mes
      assert.equal((await api.post('/mi-espacio/licencias', { tipo: 'franco', desde: DIA, hasta: DIA }, como('adminA'))).status, 201);
      const segundo = await api.post('/mi-espacio/licencias', { tipo: 'franco', desde: OTRO_DIA, hasta: OTRO_DIA }, como('adminA'));
      assert.equal(segundo.status, 400, JSON.stringify(segundo.body));
      assert.deepEqual(segundo.body, rechazo(textoSinFranco(MES_HORAS), 'desde'));
      assert.equal((await mesesGuardados()).length, 1);
    });
  });

  describe('con el reloj en un día fijo: el franco de octubre de 2026, cargado el 15/12 para el 20/01/2027', () => {
    // Una ruta de un controlador como la pide adminA: { status, body }
    const llamar = async (accion, { body = {}, params = {} } = {}) => {
      const respuesta = { status(codigo) { this.codigo = codigo; return this; }, json(cuerpo) { this.cuerpo = cuerpo; } };
      await accion({ user: { userId: usuarios.adminA.id, rol: PERSONAS.adminA[0] }, body, params, query: {} }, respuesta);
      return { status: respuesta.codigo ?? 200, body: respuesta.cuerpo };
    };
    // Lo que se hace en un día fijo, a las 12:00 de Argentina
    const enElDia = async (fecha, trabajo) => {
      mock.timers.enable({ apis: ['Date'], now: new Date(`${fecha}T15:00:00Z`) });
      try {
        return await trabajo();
      } finally {
        mock.timers.reset();
      }
    };
    const cargarEl = (fecha, body) => enElDia(fecha, () => llamar(controlador.cargarLicenciaMia, { body }));
    const corregirEl = (fecha, id, body) =>
      enElDia(fecha, () => llamar(controlador.corregirLicenciaMia, { body, params: { id: String(id) } }));
    const franco = (desde) => ({ tipo: 'franco', desde, hasta: desde });
    // Planta permanente con arranque el 02/11/2026 y 7 horas extras el miércoles 07/10/2026
    const conOctubre = async () => {
      await listoParaCargar('adminA', '2026-11-02');
      await conHorasExtras('adminA', { fecha: '2026-10-07', desde: '14:00:00', hasta: '21:00:00' });
    };

    it('el 15/12 se carga para el 20/01/2027 con las horas de octubre, y la nota dice octubre', async () => {
      await conOctubre();
      const res = await cargarEl('2026-12-15', franco('2027-01-20'));
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const id = res.body.data.id;
      assert.deepEqual(await mesesGuardados(), [[id, 'franco', '2027-01-20', '2026-10']]);
      const nota = await api.get(`/mi-espacio/licencias/${id}/nota`, como('adminA'));
      assert.equal(nota.status, 200, JSON.stringify(nota.body));
      assert.match(nota.body.data.html,
        /el usufructo del franco compensatorio correspondiente a las horas extras realizadas en octubre de 2026, el día miércoles 20 de enero de 2027\./);
      // El 01/02/2027 ya no es de la ventana de octubre
      const fuera = await cargarEl('2026-12-15', franco('2027-02-01'));
      assert.equal(fuera.status, 400, JSON.stringify(fuera.body));
      assert.deepEqual(fuera.body, rechazo(textoVentanaDelFranco('2026-10'), 'desde'));
    });

    it('el 05/01/2027 se corrige al 22/01 y sigue siendo de octubre; al 01/02, 400; otro franco nuevo ya es de noviembre', async () => {
      await conOctubre();
      const { body: { data: { id } } } = await cargarEl('2026-12-15', franco('2027-01-20'));
      const corregido = await corregirEl('2027-01-05', id, franco('2027-01-22'));
      assert.equal(corregido.status, 200, JSON.stringify(corregido.body));
      assert.deepEqual(await mesesGuardados(), [[id, 'franco', '2027-01-22', '2026-10']]);
      const nota = await api.get(`/mi-espacio/licencias/${id}/nota`, como('adminA'));
      assert.match(nota.body.data.html, /realizadas en octubre de 2026, el día viernes 22 de enero de 2027\./);
      const fuera = await corregirEl('2027-01-05', id, franco('2027-02-01'));
      assert.equal(fuera.status, 400, JSON.stringify(fuera.body));
      assert.deepEqual(fuera.body, rechazo(textoVentanaDelFranco('2026-10'), 'desde'));
      assert.deepEqual(await mesesGuardados(), [[id, 'franco', '2027-01-22', '2026-10']]);
      // En enero, un franco nuevo es de las horas de noviembre, que no tiene
      const nuevo = await cargarEl('2027-01-05', franco('2027-01-25'));
      assert.equal(nuevo.status, 400, JSON.stringify(nuevo.body));
      assert.deepEqual(nuevo.body, rechazo(textoSinFranco('2026-11'), 'desde'));
    });

    it('un franco cargado sin el mes de sus horas, corregido a otro mes, guarda el de su fecha guardada (Review Focus 1)', async () => {
      await conOctubre();
      // Como lo escribe el código anterior: sin mes_horas. Del 16/12/2026: con el respaldo, de octubre
      const id = await conLicencia('adminA', { tipo: 'franco', desde: '2026-12-16' });
      assert.deepEqual(await mesesGuardados(), [[id, 'franco', '2026-12-16', null]]);
      // Corregido en enero al 20/01: sigue siendo de octubre (el respaldo del 16/12), no de noviembre (el del 20/01)
      const corregido = await corregirEl('2027-01-05', id, franco('2027-01-20'));
      assert.equal(corregido.status, 200, JSON.stringify(corregido.body));
      assert.deepEqual(await mesesGuardados(), [[id, 'franco', '2027-01-20', '2026-10']]);
    });
  });
});

// La licencia por maternidad (spec 2026-12-18-mi-espacio-licencia-maternidad, 5, 7 y 9): la fecha probable de parto viaja
// en el cuerpo del cálculo, del alta y de la corrección (nunca en una URL); el «Hasta» lo pone el servidor, 180 días corridos
// con los dos incluidos, y el cálculo dice la ventana del inicio (`ayuda_desde`, solo en una maternidad). Con el reloj de
// verdad: la fecha probable es q(13) y el inicio, q(0), dentro de su ventana (de 45 días antes a ese día). Las personas son
// las inventadas del archivo
describe('la licencia por maternidad', () => {
  const PARTO = q(13);
  const DESDE = q(0);
  const HASTA = sumarDias(DESDE, 179);
  const VENTANA = textoDeLaVentanaDeMaternidad(PARTO);
  const ASIMISMO = 'Asimismo, con el objetivo de mantener el correcto flujo de trabajo, durante mi licencia ';
  const LAS_TAREAS = 'se encargará de las tareas de la Dirección a mi cargo.';
  // El cuerpo de una maternidad, como lo manda la página (sin «Hasta»)
  const maternidad = (cambios = {}) => ({ tipo: 'maternidad', fecha_parto: PARTO, desde: DESDE, ...cambios });

  beforeEach(async () => {
    await query("DELETE FROM usuarios_auditoria WHERE accion IN ('licencia_cargada', 'licencia_editada', 'licencia_anulada')");
    await query('DELETE FROM usuarios_firmas');
    await query('UPDATE notas_digitales_config SET firmante_usuario_id = NULL');
  });

  const calcularMia = (clave, cuerpo) => api.post('/mi-espacio/licencias/calculo', cuerpo, como(clave));
  const cargarMia = (clave, cuerpo) => api.post('/mi-espacio/licencias', cuerpo, como(clave));
  const corregirMia = (clave, id, cuerpo) => api.put(`/mi-espacio/licencias/${id}`, cuerpo, como(clave));
  const verNota = (clave, id) => api.get(`/mi-espacio/licencias/${id}/nota`, como(clave));
  const bajarWord = (clave, id) => api.get(`/mi-espacio/licencias/${id}/word`, como(clave));
  // Las licencias activas de una persona como quedaron en la base, con la fecha probable como texto
  const guardadas = async (clave) => (await query(
    `SELECT id, tipo, DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta,
       DATE_FORMAT(fecha_parto, '%Y-%m-%d') AS fecha_parto, mostrar, nota
     FROM mi_espacio_licencias WHERE usuario_id = ? AND activo = 1 ORDER BY id`,
    [usuarios[clave].id]
  )).map((fila) => ({ ...fila, mostrar: Number(fila.mostrar) }));
  // Las licencias de Configuración de una persona: [desde, hasta, autorizado_id, anulada]
  const deConfiguracion = async (clave) => (await query(
    `SELECT DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta, autorizado_id, anulada
     FROM usuarios_licencias WHERE usuario_id = ? ORDER BY desde, id`,
    [usuarios[clave].id]
  )).map((fila) => [fila.desde, fila.hasta, fila.autorizado_id, Number(fila.anulada)]);
  // La fila de la lista de un año (sin año, el de DESDE)
  const filaDeLaLista = async (clave, id, anio = ANIO_Q) => {
    const res = await api.get(`/mi-espacio/licencias?anio=${anio}`, como(clave));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    sinFechasConHora(res.body.data);
    return res.body.data.licencias.find((fila) => fila.id === id);
  };

  describe('el cálculo', () => {
    it('solo con la fecha probable (sin «Desde»): ni error ni cuenta, solo la ventana', async () => {
      assert.ok(VENTANA.startsWith('Podés empezar del '), VENTANA);
      await listoParaCargar('adminA');
      for (const cuerpo of [{ tipo: 'maternidad', fecha_parto: PARTO }, maternidad({ desde: '' }), maternidad({ desde: null })]) {
        const res = await calcularMia('adminA', cuerpo);
        assert.equal(res.status, 200, JSON.stringify(res.body));
        assert.deepEqual(res.body, { success: true, data: { error: null, vista: null, paso: null, ayuda_desde: VENTANA } },
          JSON.stringify(cuerpo));
      }
      assert.deepEqual(await guardadas('adminA'), []);
    });

    it('con el inicio: el «Hasta» de Mi espacio (el del cuerpo no cuenta), sus días corridos, el paso y la ventana', async () => {
      await listoParaCargar('adminA');
      for (const cuerpo of [maternidad(), maternidad({ hasta: q(3) })]) {
        const res = await calcularMia('adminA', cuerpo);
        assert.equal(res.status, 200, JSON.stringify(res.body));
        const { error, vista, paso, ayuda_desde: ayudaDesde } = res.body.data;
        assert.equal(error, null);
        assert.equal(vista.hasta, HASTA);
        assert.equal(vista.texto_dias, `180 días corridos: del ${diaDeLaSemana(DESDE)} ${formatoCorto(DESDE)} al `
          + `${diaDeLaSemana(HASTA)} ${formatoCorto(HASTA)}`);
        assert.deepEqual([vista.texto_reparto, vista.queda_texto], ['', '']);
        assert.equal(paso.pasa, true);
        assert.equal(ayudaDesde, VENTANA);
      }
      assert.deepEqual(await guardadas('adminA'), []);
    });

    it('con el inicio después de la fecha probable: el error en «Desde», con la ventana al lado', async () => {
      await listoParaCargar('adminA');
      const res = await calcularMia('adminA', maternidad({ desde: sumarDias(PARTO, 1) }));
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual(res.body.data, {
        error: { campo: 'desde', mensaje: textoMaternidadDespues(PARTO) }, vista: null, paso: null, ayuda_desde: VENTANA
      });
    });

    it('una fecha probable que no es un texto de una fecha: el error en fecha_parto, sin ventana, con o sin «Desde»', async () => {
      await listoParaCargar('adminA');
      for (const fecha_parto of [15, null, [], {}, '2027-02-30']) {
        for (const cuerpo of [{ tipo: 'maternidad', fecha_parto }, { tipo: 'maternidad', fecha_parto, desde: DESDE }]) {
          const res = await calcularMia('adminA', cuerpo);
          assert.equal(res.status, 200, JSON.stringify(res.body));
          assert.deepEqual(res.body.data, {
            error: { campo: 'fecha_parto', mensaje: MENSAJES_MI_ESPACIO.fecha }, vista: null, paso: null, ayuda_desde: ''
          }, JSON.stringify(cuerpo));
        }
      }
    });

    it('otro tipo, aunque traiga una fecha_parto en el cuerpo, responde sin ayuda_desde', async () => {
      await listoParaCargar('adminA');
      await conSaldo('adminA', 'vacaciones', ANIO - 1, '20.0');
      const bien = await calcularMia('adminA', { tipo: 'vacaciones', desde: q(0), hasta: q(4), fecha_parto: PARTO });
      assert.equal(bien.status, 200, JSON.stringify(bien.body));
      assert.equal(bien.body.data.error, null);
      const conError = await calcularMia('adminA', { tipo: 'otro', desde: q(0), fecha_parto: PARTO });
      assert.equal(conError.status, 200, JSON.stringify(conError.body));
      for (const res of [bien, conError]) {
        assert.equal(Object.hasOwn(res.body.data, 'ayuda_desde'), false);
        assert.deepEqual(Object.keys(res.body.data).sort(), ['error', 'paso', 'vista']);
      }
    });

    it('sin «Desde», los otros errores salen igual: sin arranque y el tipo fijo (Review Focus 4)', async () => {
      // adminB no cargó el saldo inicial: sin arranque
      const sinArranque = await calcularMia('adminB', { tipo: 'maternidad', fecha_parto: PARTO });
      assert.equal(sinArranque.status, 200, JSON.stringify(sinArranque.body));
      assert.deepEqual(sinArranque.body.data, {
        error: { campo: null, mensaje: MENSAJES_MI_ESPACIO.sinArranque }, vista: null, paso: null, ayuda_desde: VENTANA
      });
      // Una médica guardada no pasa a ser una maternidad
      await listoParaCargar('adminA');
      const medica = await conLicencia('adminA', { tipo: 'medica', desde: q(0), hasta: q(1) });
      const fija = await calcularMia('adminA', { tipo: 'maternidad', fecha_parto: PARTO, id: medica });
      assert.equal(fija.status, 200, JSON.stringify(fija.body));
      assert.equal(fija.body.data.error.campo, 'tipo');
      assert.equal(fija.body.data.error.mensaje, MENSAJES_MI_ESPACIO.maternidadFija);
      assert.equal(fija.body.data.ayuda_desde, VENTANA);
    });
  });

  describe('el alta', () => {
    it('guarda la fecha probable y el «Hasta» de Mi espacio (el del cuerpo no cuenta), y la lista la devuelve', async () => {
      await listoParaCargar('adminA');
      const res = await cargarMia('adminA', maternidad({ hasta: q(3) }));
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const { id } = res.body.data;
      assert.deepEqual(res.body, { success: true, data: { id }, message: 'Licencia cargada.' });
      assert.deepEqual(await guardadas('adminA'),
        [{ id, tipo: 'maternidad', desde: DESDE, hasta: HASTA, fecha_parto: PARTO, mostrar: 1, nota: null }]);
      const fila = await filaDeLaLista('adminA', id);
      // El texto exacto, no una fecha con hora
      assert.strictEqual(fila.fecha_parto, PARTO);
      assert.deepEqual([fila.tipo, fila.desde, fila.hasta, fila.cantidad_texto, fila.de_licencias_texto],
        ['maternidad', DESDE, HASTA, '180 días corridos', '']);
    });

    it('sin «Desde», sin fecha probable o encima de otra con la misma fecha probable: 400, y no se guarda', async () => {
      await listoParaCargar('adminA');
      for (const cuerpo of [{ tipo: 'maternidad', fecha_parto: PARTO }, maternidad({ desde: '' }), maternidad({ desde: null })]) {
        const res = await cargarMia('adminA', cuerpo);
        assert.equal(res.status, 400, JSON.stringify(cuerpo));
        assert.deepEqual(res.body, rechazo(MENSAJES_MI_ESPACIO.fecha, 'desde'), JSON.stringify(cuerpo));
      }
      const sinParto = await cargarMia('adminA', { tipo: 'maternidad', desde: DESDE });
      assert.equal(sinParto.status, 400);
      assert.deepEqual(sinParto.body, rechazo(MENSAJES_MI_ESPACIO.fecha, 'fecha_parto'));
      assert.deepEqual(await guardadas('adminA'), []);
      // La primera entra; una segunda con la misma fecha probable se pisa con ella, con cualquier inicio de la ventana
      assert.equal((await cargarMia('adminA', maternidad())).status, 201);
      const segunda = await cargarMia('adminA', maternidad({ desde: q(1) }));
      assert.equal(segunda.status, 400);
      assert.deepEqual(segunda.body, rechazo(textoSuperpuesta(q(1)), 'desde'));
      assert.equal((await guardadas('adminA')).length, 1);
    });

    it('otro tipo con una fecha_parto en el cuerpo la guarda en NULL', async () => {
      await listoParaCargar('adminA');
      const res = await cargarMia('adminA', { tipo: 'medica', desde: q(0), hasta: q(1), fecha_parto: PARTO });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.deepEqual((await guardadas('adminA')).map((fila) => [fila.tipo, fila.fecha_parto]), [['medica', null]]);
    });
  });

  describe('la corrección', () => {
    it('cambia la fecha probable y el inicio a otro de su ventana, y el «Hasta» lo sigue', async () => {
      await listoParaCargar('adminA');
      const { body } = await cargarMia('adminA', maternidad());
      const { id } = body.data;
      const OTRO_PARTO = q(20);
      const OTRO_DESDE = q(2);
      const res = await corregirMia('adminA', id, { tipo: 'maternidad', fecha_parto: OTRO_PARTO, desde: OTRO_DESDE });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.message, 'Licencia corregida.');
      assert.deepEqual((await guardadas('adminA')).map((fila) => [fila.id, fila.desde, fila.hasta, fila.fecha_parto]),
        [[id, OTRO_DESDE, sumarDias(OTRO_DESDE, 179), OTRO_PARTO]]);
    });

    it('otro tipo queda con fecha_parto en NULL; ninguna cambia de tipo desde o hacia la maternidad', async () => {
      await listoParaCargar('adminA');
      await conSaldo('adminA', 'vacaciones', ANIO - 1, '20.0');
      // Unas vacaciones con una fecha probable que no deberían tener (por SQL): la corrección la borra
      const vacaciones = await conLicencia('adminA', { tipo: 'vacaciones', desde: q(0), hasta: q(4), fecha_parto: PARTO });
      const corregida = await corregirMia('adminA', vacaciones,
        { tipo: 'vacaciones', desde: q(0), hasta: q(4), fecha_parto: PARTO });
      assert.equal(corregida.status, 200, JSON.stringify(corregida.body));
      assert.deepEqual((await guardadas('adminA')).map((fila) => [fila.id, fila.fecha_parto]), [[vacaciones, null]]);

      const { body } = await cargarMia('adminA', maternidad({ desde: q(7) }));
      assert.equal(body.success, true, JSON.stringify(body));
      const haciaOtro = await corregirMia('adminA', body.data.id, { tipo: 'medica', desde: q(7), hasta: q(8) });
      assert.equal(haciaOtro.status, 400);
      assert.deepEqual(haciaOtro.body, rechazo(MENSAJES_MI_ESPACIO.maternidadFija, 'tipo'));
      const desdeOtro = await corregirMia('adminA', vacaciones, maternidad({ fecha_parto: q(20), desde: q(0) }));
      assert.equal(desdeOtro.status, 400);
      assert.deepEqual(desdeOtro.body, rechazo(MENSAJES_MI_ESPACIO.maternidadFija, 'tipo'));
      assert.deepEqual((await guardadas('adminA')).map((fila) => [fila.tipo, fila.desde, fila.fecha_parto]),
        [['vacaciones', q(0), null], ['maternidad', q(7), PARTO]]);
    });
  });

  it('el paso: la de la administradora pasa a Configuración con sus fechas y sin ningún email; la de la colaboradora, no',
    async () => {
      await mailpit.vaciar();
      await listoParaCargar('adminA');
      const deLaAdministradora = await cargarMia('adminA', maternidad());
      assert.equal(deLaAdministradora.status, 201, JSON.stringify(deLaAdministradora.body));
      assert.deepEqual(await deConfiguracion('adminA'), [[DESDE, HASTA, null, 0]]);

      await listoParaCargar('colab');
      const deLaColaboradora = await cargarMia('colab', maternidad());
      assert.equal(deLaColaboradora.status, 201, JSON.stringify(deLaColaboradora.body));
      assert.deepEqual(await deConfiguracion('colab'), []);
      assert.deepEqual((await guardadas('colab')).map((fila) => [fila.tipo, fila.hasta, fila.mostrar]),
        [['maternidad', HASTA, 0]]);

      await new Promise((listo) => setTimeout(listo, 500));
      assert.deepEqual(await mailpit.mensajes(), []);
    });

  it('la firmante titular deja a alguien a cargo: el cálculo lo ofrece, la de Configuración lo lleva y la nota lo dice',
    async () => {
      await comoTitular('adminB');
      await conFirma('adminA');
      await listoParaCargar('adminB');
      const calculo = await calcularMia('adminB', maternidad());
      assert.equal(calculo.status, 200, JSON.stringify(calculo.body));
      assert.equal(calculo.body.data.error, null);
      assert.equal(calculo.body.data.paso.firmante.puede_autorizar, true);

      const res = await cargarMia('adminB', maternidad({ autorizado_id: usuarios.adminA.id }));
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.deepEqual(await deConfiguracion('adminB'), [[DESDE, HASTA, usuarios.adminA.id, 0]]);

      await query('UPDATE usuarios SET cargo = ? WHERE id = ?', ['Coordinadora de Sistemas', usuarios.adminA.id]);
      try {
        const nota = await verNota('adminB', res.body.data.id);
        assert.equal(nota.status, 200, JSON.stringify(nota.body));
        assert.ok(nota.body.data.html.includes(`${ASIMISMO}Laura Gómez, Coordinadora de Sistemas, ${LAS_TAREAS}`),
          nota.body.data.html);
      } finally {
        await query('UPDATE usuarios SET cargo = NULL WHERE id = ?', [usuarios.adminA.id]);
      }
    });

  it('la lectora de contrato: la carga, su fila de la lista y su nota, en la hoja y en el Word', async () => {
    // El lector del archivo no tiene vínculo: en esta prueba es de contrato
    await query('UPDATE usuarios SET vinculo = ? WHERE id = ?', ['contrato', usuarios.lector.id]);
    try {
      await listoParaCargar('lector');
      const res = await cargarMia('lector', maternidad());
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const { id } = res.body.data;
      assert.deepEqual(await deConfiguracion('lector'), []);

      const fila = await filaDeLaLista('lector', id);
      assert.deepEqual([fila.tipo_nombre, fila.cantidad_texto, fila.fecha_parto, fila.mostrar_texto],
        ['Maternidad', '180 días corridos', PARTO, '']);

      const nota = await verNota('lector', id);
      assert.equal(nota.status, 200, JSON.stringify(nota.body));
      const { html } = nota.body.data;
      assert.ok(html.includes('licencia por maternidad por ciento ochenta (180) días corridos, a partir del día '
        + `${diaDeLaSemana(DESDE)} ${formatoLargo(DESDE)}`), html);
      assert.ok(html.includes(`con fecha probable de parto el día ${diaDeLaSemana(PARTO)} ${formatoLargo(PARTO)}.`), html);
      assert.deepEqual(nota.body.data.fila, fila);

      const word = await bajarWord('lector', id);
      assert.equal(word.status, 200);
      assert.ok(word.headers.get('content-disposition').includes(`filename="Nota de licencia - Maternidad - ${DESDE}.docx"`),
        word.headers.get('content-disposition'));
    } finally {
      await query("UPDATE usuarios SET vinculo = NULL, rol = 'lector' WHERE id = ?", [usuarios.lector.id]);
    }
  });

  it('la carga tardía (Review Focus 1): pasa a Configuración en curso, su inicio queda fijo y no se borra', async () => {
    const INICIO = dia(-3);
    const PARTO_CERCA = dia(10);
    await listoParaCargar('adminA');
    const res = await cargarMia('adminA', { tipo: 'maternidad', fecha_parto: PARTO_CERCA, desde: INICIO });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const { id } = res.body.data;
    assert.deepEqual(await deConfiguracion('adminA'), [[INICIO, sumarDias(INICIO, 179), null, 0]]);

    const otroInicio = await corregirMia('adminA', id, { tipo: 'maternidad', fecha_parto: PARTO_CERCA, desde: dia(-2) });
    assert.equal(otroInicio.status, 400);
    assert.deepEqual(otroInicio.body, rechazo(MENSAJES_MI_ESPACIO.maternidadEmpezada, 'desde'));

    const otraNota = await corregirMia('adminA', id,
      { tipo: 'maternidad', fecha_parto: PARTO_CERCA, desde: INICIO, nota: 'Con el certificado' });
    assert.equal(otraNota.status, 200, JSON.stringify(otraNota.body));
    assert.deepEqual((await guardadas('adminA')).map((fila) => [fila.desde, fila.hasta, fila.nota]),
      [[INICIO, sumarDias(INICIO, 179), 'Con el certificado']]);

    const borrar = await api.delete(`/mi-espacio/licencias/${id}`, como('adminA'));
    assert.equal(borrar.status, 409);
    assert.deepEqual(borrar.body, rechazo(MENSAJES_MI_ESPACIO.yaEmpezo, null));
    assert.equal((await guardadas('adminA')).length, 1);
    assert.deepEqual(await deConfiguracion('adminA'), [[INICIO, sumarDias(INICIO, 179), null, 0]]);
  });

  it('una sin fecha probable, puesta por SQL (Review Focus 3): la lista, el Resumen y la agenda andan; su nota da el 500 fijo',
    async () => {
      await listoParaCargar('adminA');
      const id = await conLicencia('adminA', { tipo: 'maternidad', desde: DESDE, hasta: HASTA });
      assert.equal((await filaDeLaLista('adminA', id)).fecha_parto, null);
      const resumen = await api.get('/mi-espacio/resumen', como('adminA'));
      assert.equal(resumen.status, 200, JSON.stringify(resumen.body));
      const agenda = await api.get(`/mi-espacio/eventos?desde=${q(0)}&hasta=${q(4)}`, como('adminA'));
      assert.equal(agenda.status, 200, JSON.stringify(agenda.body));
      assert.deepEqual(agenda.body.data.licencias.map((licencia) => licencia.id), [id]);
      for (const res of [await verNota('adminA', id), await bajarWord('adminA', id)]) {
        assert.equal(res.status, 500);
        assert.deepEqual(res.body, { success: false, error: MENSAJES_NOTA.error });
      }
    });
});

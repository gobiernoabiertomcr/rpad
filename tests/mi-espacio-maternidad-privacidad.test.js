// La privacidad de la licencia por maternidad (spec 2026-12-18-mi-espacio-licencia-maternidad, secciones 10 y 12.1): el tipo y la
// fecha probable de parto son datos de salud de su dueña y no salen por ningún otro camino. Contra una base de prueba propia, con el
// armado de tests/mi-espacio-api.test.js (sus personas inventadas): la administradora carga por la API una maternidad con «Mostrar»
// marcada, ya en curso, y mira otra persona de administración. Un `it` por camino, con el número de la sección 12.1, y en cada uno
// una comprobación de que la licencia sí está en la respuesta (sus fechas), para que no pase en vacío. Los otros caminos: el 5 (el
// email de vencimiento) en tests/mi-espacio-avisos.test.js, el 6 (el aviso diario) en tests/mi-espacio-eventos-diario-reglas.test.js
// y tests/mi-espacio-eventos-diario.test.js, y el 11 (quién nombra `fecha_parto`) en tests/mi-espacio-fecha-parto.test.js. La API
// usa la fecha real: las fechas se arman desde hoy.
import { describe, it, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import {
  crearBaseDePrueba, iniciarServidor, crearCliente, crearUsuariosPrueba, limpiarDatosPrueba, cerrarDb, query
} from './helpers.js';
import { asegurarBaseDePrueba } from './notas-fixtures.js';
import { hoyArgentina, sumarDias, FERIADOS_FIJOS } from '../services/notasDigitalesCalendario.js';
import { MENSAJES_MI_ESPACIO, TIPOS_LICENCIA, NOMBRES_TIPO } from '../services/miEspacioReglas.js';

let base, servidor, api, usuarios, dbReal, emailSoloA, controlador, pool, ID;
// La raíz del repositorio y el nombre de este archivo: las rutas que trae la pila de un error
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ESTE_ARCHIVO = path.basename(fileURLToPath(import.meta.url));
const hoy = hoyArgentina();
const dia = (n) => sumarDias(hoy, n);
// 'dd/mm' de una fecha, escrito a mano (no con el código que se prueba)
const ddmm = (fecha) => `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`;
const esDomingo = (fecha) => new Date(`${fecha}T12:00:00Z`).getUTCDay() === 0;

// La licencia (inventada): ya empezó, así está en curso cualquier día en que corra el test, y dura 180 días corridos
const DESDE = dia(-5);
const HASTA = sumarDias(DESDE, 179);
// La fecha probable: el primer domingo desde dentro de 14 días que no es uno de los 9 fijos. Está dentro de la ventana (el inicio
// es como mucho 45 días antes), no es un día hábil, ni hoy, ni mañana, ni el inicio, el fin o la vuelta: ninguna respuesta la
// trae por otro motivo (ni una fecha de la grilla, ni un día hábil de una ausencia, ni la del alta de un usuario)
const PARTO = (() => {
  let fecha = dia(14);
  while (!esDomingo(fecha) || FERIADOS_FIJOS.includes(fecha.slice(5))) fecha = sumarDias(fecha, 1);
  return fecha;
})();
const NOTA = 'Certificado entregado';

// Las personas (inventadas, las de tests/mi-espacio-api.test.js): el rol, el nombre y el vínculo, puesto por SQL
const PERSONAS = Object.freeze({
  superadmin: ['superadmin', 'Diego Fernández', 'planta_politica'],
  adminA: ['admin', 'Laura Gómez', 'planta_permanente'],
  adminB: ['admin', 'Martín Ríos', 'planta_permanente'],
  editor: ['editor', 'Carla Benítez', 'contrato'],
  lector: ['lector', 'Sofía Paz', null],
  colab: ['colaborador', 'Persona de Prueba', 'contrato']
});

const como = (clave) => ({ token: usuarios[clave].token });
// Lo mínimo para cargar: el arranque y los días del año
const listoParaCargar = async (clave, arranque = hoy) => {
  await query('INSERT INTO mi_espacio_arranque (usuario_id, fecha) VALUES (?, ?)', [usuarios[clave].id, arranque]);
  await query('INSERT INTO mi_espacio_anios (usuario_id, anio, dias_vacaciones, estudios) VALUES (?, ?, ?, NULL)',
    [usuarios[clave].id, Number(arranque.slice(0, 4)), 20]);
};
// El cuerpo de la maternidad, como lo manda la página (sin «Hasta»)
const MATERNIDAD = Object.freeze({ tipo: 'maternidad', fecha_parto: PARTO, desde: DESDE, mostrar: true, nota: NOTA });
const NO_ENCONTRADA = { success: false, error: MENSAJES_MI_ESPACIO.noEncontrada };
// La firma con imagen (sin ella no se puede autorizar a nadie) y el firmante titular de las Notas Digitales
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64');
const conFirma = (clave) => query(
  "INSERT INTO usuarios_firmas (usuario_id, nombre, cargo, imagen, mime) VALUES (?, 'Firma', 'Cargo', ?, 'image/png')",
  [usuarios[clave].id, PNG]
);
const comoTitular = (clave) =>
  query('UPDATE notas_digitales_config SET firmante_usuario_id = ?', [clave === null ? null : usuarios[clave].id]);

// Un GET con sesión que responde 200: el cuerpo entero
const leer = async (ruta, clave) => {
  const res = await api.get(ruta, como(clave));
  assert.equal(res.status, 200, `${ruta} ${JSON.stringify(res.body)}`);
  assert.equal(res.body.success, true, ruta);
  return res.body;
};

// Lo que no puede aparecer en lo que ve otra persona (spec, 12.1): el tipo, la palabra «parto» entera (la clave `texto_reparto` la
// contiene y es de otra cosa), la clave, la fecha probable como 'AAAA-MM-DD' y como 'dd/mm', y la nota de la carga. Recibe un
// objeto (lo pasa por JSON.stringify) o un texto
const sinRastro = (valor, donde) => {
  const texto = typeof valor === 'string' ? valor : String(JSON.stringify(valor));
  assert.doesNotMatch(texto, /maternidad/i, `${donde}: maternidad`);
  assert.doesNotMatch(texto, /\bparto\b/i, `${donde}: parto`);
  for (const nada of ['fecha_parto', PARTO, ddmm(PARTO), 'Certificado']) assert.ok(!texto.includes(nada), `${donde}: ${nada}`);
};
// Ningún tipo de Mi espacio, ni por su clave ni por su nombre: así el próximo tipo entra solo. En minúsculas, el texto y la
// palabra («atención médica» o «Familiar» también se ven)
const TIPOS_Y_NOMBRES = Object.freeze([...TIPOS_LICENCIA, ...Object.values(NOMBRES_TIPO)]);
const sinTipos = (valor, donde) => {
  const texto = (typeof valor === 'string' ? valor : String(JSON.stringify(valor))).toLowerCase();
  for (const nada of TIPOS_Y_NOMBRES) assert.ok(!texto.includes(nada.toLowerCase()), `${donde}: ${nada}`);
};
// Las claves de un ausente de «Hoy no están» y del Resumen (ausentesPara), y las de uno de la agenda (itemDeAusencia)
const CLAVES_DEL_AUSENTE = ['nombre', 'desde', 'hasta', 'vuelve', 'texto', 'vuelve_texto'];
const CLAVES_DEL_COMPANERO = ['nombre', 'desde', 'hasta', 'texto', 'hasta_texto', 'dias'];

// La fila de la maternidad en la base, con las fechas como texto
const filaDeLaMaternidad = async () => (await query(
  `SELECT DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta,
     DATE_FORMAT(fecha_parto, '%Y-%m-%d') AS fecha_parto, activo
   FROM mi_espacio_licencias WHERE id = ?`,
  [ID]
)).map((fila) => ({ ...fila, activo: Number(fila.activo) }))[0];

// El primer día de lunes a viernes desde mañana (de mañana a dentro de 3 días: dentro de la licencia y antes de la fecha probable)
const DIA_DEL_EVENTO = (() => {
  let fecha = dia(1);
  while ([0, 6].includes(new Date(`${fecha}T12:00:00Z`).getUTCDay())) fecha = sumarDias(fecha, 1);
  return fecha;
})();
const crearEvento = async (clave, cuerpo) => {
  const res = await api.post('/mi-espacio/eventos',
    { fecha: DIA_DEL_EVENTO, detalle: 'Detalle del evento', ...cuerpo }, como(clave));
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data.id;
};

before(async () => {
  dbReal = process.env.DB_NAME;
  base = await crearBaseDePrueba('rpad_test_mi_espacio_maternidad_privacidad');
  process.env.DB_NAME = base.nombre;
  servidor = await iniciarServidor({ env: { DB_NAME: base.nombre } });
  api = crearCliente(servidor.url);
  usuarios = await crearUsuariosPrueba(api, Object.fromEntries(Object.entries(PERSONAS).map(([clave, [rol]]) => [clave, rol])));
  for (const [clave, [, nombre, vinculo]] of Object.entries(PERSONAS)) {
    await query('UPDATE usuarios SET nombre_completo = ?, vinculo = ? WHERE id = ?', [nombre, vinculo, usuarios[clave].id]);
  }
  // Usan el pool: se importan después de apuntar DB_NAME a la base de prueba. Nada de acá manda emails desde este proceso
  emailSoloA = process.env.EMAIL_SOLO_A;
  process.env.EMAIL_SOLO_A = '';
  controlador = await import('../controllers/miEspacioController.js');
  pool = (await import('../config/database.js')).default;

  await asegurarBaseDePrueba();
  await query('UPDATE notas_digitales_config SET firmante_usuario_id = NULL');
  await listoParaCargar('adminA');
  const res = await api.post('/mi-espacio/licencias', MATERNIDAD, como('adminA'));
  assert.equal(res.status, 201, JSON.stringify(res.body));
  ID = res.body.data.id;
  // Guardada con la fecha probable y el «Hasta» de Mi espacio, y pasada a Configuración solo con las fechas
  assert.deepEqual(await filaDeLaMaternidad(), { desde: DESDE, hasta: HASTA, fecha_parto: PARTO, activo: 1 });
  assert.deepEqual((await query(
    `SELECT DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta FROM usuarios_licencias
     WHERE usuario_id = ? AND anulada = 0`,
    [usuarios.adminA.id]
  )).map((fila) => [fila.desde, fila.hasta]), [[DESDE, HASTA]]);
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

describe('la licencia por maternidad no sale del panel de su dueña (spec, 12.1)', () => {
  it('Configuración → Licencias (1): las licencias, con las pasadas, los usuarios y el de ella con su historial, solo con las '
    + 'fechas; en la base, ni el tipo ni la fecha probable', async () => {
    for (const ruta of ['/usuarios/licencias', '/usuarios/licencias?incluir_pasadas=1']) {
      const cuerpo = await leer(ruta, 'adminB');
      const deElla = cuerpo.data.licencias.filter((licencia) => licencia.usuario_id === usuarios.adminA.id);
      assert.deepEqual(deElla.map((licencia) => [licencia.desde, licencia.hasta]), [[DESDE, HASTA]], ruta);
      for (const licencia of cuerpo.data.licencias) assert.equal(Object.hasOwn(licencia, 'tipo'), false, ruta);
      sinRastro(cuerpo, ruta);
    }

    const lista = await leer('/usuarios', 'adminB');
    const enLaLista = lista.data.usuarios.find((usuario) => usuario.id === usuarios.adminA.id);
    assert.deepEqual(enLaLista.licencia, { desde: DESDE, hasta: HASTA, en_curso: true });
    for (const usuario of lista.data.usuarios.filter((cada) => cada.licencia !== null)) {
      assert.equal(Object.hasOwn(usuario.licencia, 'tipo'), false, usuario.nombre_completo);
    }
    sinRastro(lista, '/usuarios');

    const suya = await leer(`/usuarios/${usuarios.adminA.id}`, 'adminB');
    assert.deepEqual(suya.data.licencia, { desde: DESDE, hasta: HASTA, en_curso: true });
    const cargada = suya.data.historial.filter((fila) => fila.accion === 'licencia_cargada');
    assert.deepEqual(cargada.map((fila) => [fila.detalle.desde, fila.detalle.hasta]), [[DESDE, HASTA]]);
    for (const fila of suya.data.historial) assert.equal(Object.hasOwn(fila.detalle ?? {}, 'tipo'), false, fila.accion);
    sinRastro(suya, `/usuarios/${usuarios.adminA.id}`);

    // En la base: una sola fila, sin columna para el tipo ni para la fecha probable; su historial, solo con las fechas
    const filas = await query(
      `SELECT *, DATE_FORMAT(desde, '%Y-%m-%d') AS desde_texto, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta_texto
       FROM usuarios_licencias WHERE usuario_id = ?`,
      [usuarios.adminA.id]
    );
    assert.equal(filas.length, 1);
    const [fila] = filas;
    assert.deepEqual([fila.desde_texto, fila.hasta_texto], [DESDE, HASTA]);
    for (const columna of ['tipo', 'fecha_parto']) assert.equal(Object.hasOwn(fila, columna), false, columna);
    sinRastro(fila, 'la fila de usuarios_licencias');
    const historial = await query('SELECT accion, detalle FROM usuarios_auditoria WHERE usuario_id = ?', [usuarios.adminA.id]);
    assert.ok(historial.some((cada) => cada.accion === 'licencia_cargada'), JSON.stringify(historial));
    for (const cada of historial) sinRastro(cada.detalle, `usuarios_auditoria ${cada.accion}`);
  });

  it('«Hoy no están» (2): GET /mi-espacio/ausentes y «Hoy y mañana» del Resumen, con las claves de siempre', async () => {
    const ausentes = await leer(`/mi-espacio/ausentes?desde=${hoy}&hasta=${hoy}`, 'adminB');
    assert.equal(ausentes.data.puede_ver, true);
    assert.deepEqual(ausentes.data.ausentes.map((cada) => [cada.nombre, cada.desde, cada.hasta]), [['Laura', DESDE, HASTA]]);
    for (const cada of ausentes.data.ausentes) assert.deepEqual(Object.keys(cada), CLAVES_DEL_AUSENTE);
    sinRastro(ausentes, '/mi-espacio/ausentes');
    sinTipos(ausentes, '/mi-espacio/ausentes');

    const resumen = await leer('/mi-espacio/resumen', 'adminB');
    const { ausentes_hoy: deHoy, ausentes_manana: deManana } = resumen.data.hoy_y_manana;
    // Empezó antes de hoy: está en los de hoy, no en los que empiezan mañana
    assert.deepEqual(deHoy.map((cada) => [cada.nombre, cada.desde, cada.hasta]), [['Laura', DESDE, HASTA]]);
    for (const cada of [...deHoy, ...deManana]) assert.deepEqual(Object.keys(cada), CLAVES_DEL_AUSENTE);
    sinRastro([deHoy, deManana], 'hoy_y_manana');
    sinTipos([deHoy, deManana], 'hoy_y_manana');
  });

  it('la agenda (3): la otra persona ve solo «Laura no está»; la dueña ve «Maternidad» y nunca la fecha probable', async () => {
    // De hoy a dentro de 6 días: el rango no incluye la fecha probable
    const rango = `desde=${hoy}&hasta=${dia(6)}`;
    const deB = (await leer(`/mi-espacio/eventos?${rango}`, 'adminB')).data;
    assert.deepEqual(deB.licencias, []);
    assert.deepEqual(deB.ausentes.map((cada) => [cada.nombre, cada.desde, cada.hasta]), [['Laura', DESDE, HASTA]]);
    for (const cada of deB.ausentes) assert.deepEqual(Object.keys(cada), CLAVES_DEL_COMPANERO);
    // Siete días seguidos tienen siempre algún día hábil
    assert.ok(deB.companeros_por_dia.length > 0);
    assert.ok(deB.companeros_por_dia.every((cada) => cada.texto === 'Laura no está'), JSON.stringify(deB.companeros_por_dia));
    for (const campo of ['ausentes', 'companeros_por_dia', 'licencias', 'frase_del_mes']) {
      sinRastro(deB[campo], `agenda de adminB: ${campo}`);
      sinTipos(deB[campo], `agenda de adminB: ${campo}`);
    }

    // La frase del mes, con el mes de hoy entero (sin el mes, es null): la de adminB no nombra la licencia de nadie; la de la
    // dueña sí la nombra, sin la fecha probable
    const mes = hoy.slice(0, 7);
    const ultimo = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).toISOString().slice(0, 10);
    const delMes = `desde=${mes}-01&hasta=${ultimo}&mes=${mes}`;
    const fraseDeB = (await leer(`/mi-espacio/eventos?${delMes}`, 'adminB')).data.frase_del_mes;
    assert.equal(typeof fraseDeB, 'string');
    sinRastro(fraseDeB, 'la frase del mes de adminB');
    sinTipos(fraseDeB, 'la frase del mes de adminB');
    const fraseDeA = (await leer(`/mi-espacio/eventos?${delMes}`, 'adminA')).data.frase_del_mes;
    // Con mayúscula si va primera (un mes sin eventos ni feriados)
    assert.match(fraseDeA, /tu licencia por maternidad/i);

    const deA = await leer(`/mi-espacio/eventos?${rango}`, 'adminA');
    assert.deepEqual(deA.data.licencias.map((cada) => [cada.id, cada.tipo, cada.texto, cada.desde, cada.hasta]),
      [[ID, 'maternidad', 'Maternidad', DESDE, HASTA]]);
    for (const [donde, texto] of [['agenda de adminA', JSON.stringify(deA)], ['la frase del mes de adminA', fraseDeA]]) {
      assert.doesNotMatch(texto, /\bparto\b/i, donde);
      for (const nada of ['fecha_parto', PARTO, ddmm(PARTO)]) assert.ok(!texto.includes(nada), `${donde}: ${nada}`);
    }
  });

  it('los eventos ajenos (4): un Personal (Público) y un Laboral de la dueña durante la licencia le llegan a otra persona como '
    + 'los de alguien sin licencia', async () => {
    const PUBLICO = { titulo: 'Trámite personal', desde: '10:00', hasta: '11:00', tipo: 'publico',
      personas: [usuarios.adminB.id], texto_publico: 'Fuera de la oficina' };
    const LABORAL = { titulo: 'Reunión de equipo', desde: '12:00', hasta: '13:00', tipo: 'laboral', personas: [usuarios.adminB.id] };
    const publicoDeA = await crearEvento('adminA', PUBLICO);
    const laboralDeA = await crearEvento('adminA', LABORAL);
    // Los mismos dos, de una persona sin licencia
    const publicoDelEditor = await crearEvento('editor', PUBLICO);
    const laboralDelEditor = await crearEvento('editor', LABORAL);

    const { eventos } = (await leer(`/mi-espacio/eventos?desde=${hoy}&hasta=${dia(6)}`, 'adminB')).data;
    const elDe = (id) => {
      const evento = eventos.find((cada) => cada.id === id);
      assert.ok(evento, `el evento ${id} no está en la agenda de adminB`);
      return evento;
    };
    for (const [deA, delEditor, donde] of [
      [publicoDeA, publicoDelEditor, 'el Personal (Público)'], [laboralDeA, laboralDelEditor, 'el Laboral']
    ]) {
      const suyo = elDe(deA);
      assert.equal(suyo.fecha, DIA_DEL_EVENTO, donde);
      assert.deepEqual(Object.keys(suyo), Object.keys(elDe(delEditor)), donde);
      sinRastro(suyo, donde);
    }
    assert.equal(elDe(publicoDeA).texto_publico, 'Fuera de la oficina');
  });

  it('el resumen público (7): sin sesión, nada de la licencia; un Laboral de la dueña sí sale', async () => {
    const TITULO = 'Reunión del resumen público';
    await crearEvento('adminA', { titulo: TITULO, desde: '15:00', hasta: '16:00', tipo: 'laboral', personas: [usuarios.adminB.id] });
    // Un solo pedido: la ruta tiene su límite
    const res = await api.get('/resumen-publico');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.success, true);
    assert.ok(JSON.stringify(res.body.data.agenda).includes(TITULO), JSON.stringify(res.body.data.agenda));
    sinRastro(res.body, '/resumen-publico');
  });

  it('lo ajeno da 404 (9): PUT, DELETE, la nota y el Word de la maternidad, para otra persona como un id que no existe', async () => {
    const antes = await filaDeLaMaternidad();
    assert.deepEqual(antes, { desde: DESDE, hasta: HASTA, fecha_parto: PARTO, activo: 1 });
    const NO_EXISTE = 999999;
    const pedidos = [
      ['PUT', (id) => api.put(`/mi-espacio/licencias/${id}`, MATERNIDAD, como('adminB'))],
      ['DELETE', (id) => api.delete(`/mi-espacio/licencias/${id}`, como('adminB'))],
      ['la nota', (id) => api.get(`/mi-espacio/licencias/${id}/nota`, como('adminB'))],
      ['el Word', (id) => api.get(`/mi-espacio/licencias/${id}/word`, como('adminB'))]
    ];
    for (const [donde, pedir] of pedidos) {
      const ajena = await pedir(ID);
      const inexistente = await pedir(NO_EXISTE);
      assert.equal(ajena.status, 404, donde);
      assert.deepEqual(ajena.body, NO_ENCONTRADA, donde);
      assert.deepEqual([ajena.status, ajena.body], [inexistente.status, inexistente.body], donde);
    }
    assert.deepEqual(await filaDeLaMaternidad(), antes);
  });

  it('Correos → Estado, el dato de la quincena y el firmante (10): de su licencia, solo las fechas', async () => {
    // Si es la firmante titular, Correos → Estado trae su licencia
    await comoTitular('adminA');
    try {
      const estado = await leer('/notificaciones/notas-digitales/estado', 'adminB');
      const { licencia_firmante: licencia } = estado.data;
      assert.deepEqual([licencia.desde, licencia.hasta, licencia.en_curso], [DESDE, HASTA, true]);
      assert.equal(Object.hasOwn(licencia, 'tipo'), false);
      sinRastro(estado, 'Correos → Estado');
    } finally {
      await comoTitular(null);
    }

    // La pestaña Envío y votación: «De licencia hasta el …»
    const correo = await leer('/dato-quincena/correo', 'adminB');
    const enElCorreo = correo.data.personas.find((persona) => persona.id === usuarios.adminA.id);
    assert.ok(enElCorreo.licencia.startsWith('De licencia hasta el ') && enElCorreo.licencia.includes(ddmm(HASTA)),
      enElCorreo.licencia);
    sinRastro(correo, '/dato-quincena/correo');

    // El campo del firmante titular (adminB): ella, con su firma, entre las que puede autorizar, con su licencia
    await comoTitular('adminB');
    await conFirma('adminA');
    try {
      const firmante = await leer('/mi-espacio/firmante', 'adminB');
      assert.equal(firmante.data.soy_titular, true);
      const ella = firmante.data.autorizables.find((persona) => persona.id === usuarios.adminA.id);
      assert.deepEqual(ella.licencias, [{ desde: DESDE, hasta: HASTA }]);
      sinRastro(firmante, '/mi-espacio/firmante');
    } finally {
      await query('DELETE FROM usuarios_firmas');
      await comoTitular(null);
    }
  });

  it('el log de un 500 (8): al guardar una maternidad, 500 con su mensaje y en la consola solo la pila', async () => {
    // mysql2 le agrega al error la consulta armada con sus valores: el tipo, la fecha probable y la nota no pueden ir al log
    await listoParaCargar('colab');
    await query('DROP TRIGGER IF EXISTS falla_simulada_mi_espacio');
    await query(`CREATE TRIGGER falla_simulada_mi_espacio BEFORE INSERT ON mi_espacio_licencias FOR EACH ROW
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Falla simulada'`);
    const log = mock.method(console, 'error', () => {});
    const respuesta = { status(codigo) { this.codigo = codigo; return this; }, json(cuerpo) { this.cuerpo = cuerpo; } };
    try {
      await controlador.cargarLicenciaMia({ user: { userId: usuarios.colab.id }, body: { ...MATERNIDAD } }, respuesta);
    } finally {
      log.mock.restore();
      await query('DROP TRIGGER IF EXISTS falla_simulada_mi_espacio');
    }
    assert.equal(respuesta.codigo, 500);
    assert.deepEqual(respuesta.cuerpo, { success: false, error: 'Error al cargar la licencia' });
    assert.equal(log.mock.callCount(), 1);
    assert.equal(log.mock.calls[0].arguments.length, 2);
    const [mensaje, detalle] = log.mock.calls[0].arguments;
    assert.equal(mensaje, 'Error al cargar la licencia:');
    assert.equal(typeof detalle, 'string');
    assert.match(detalle, /Falla simulada/);
    assert.doesNotMatch(detalle, /INSERT/i);
    for (const nada of ["'maternidad'", PARTO, 'Certificado']) assert.ok(!detalle.includes(nada), `${nada}: ${detalle}`);
    // La palabra suelta, sin las rutas de la pila: la raíz del repositorio (que puede llamarse como la rama) y este archivo
    const sinRutas = [pathToFileURL(RAIZ).href, RAIZ, ESTE_ARCHIVO].reduce((texto, ruta) => texto.split(ruta).join(''), detalle);
    assert.doesNotMatch(sinRutas, /maternidad/i, sinRutas);
    assert.deepEqual(await query('SELECT id FROM mi_espacio_licencias WHERE usuario_id = ?', [usuarios.colab.id]), []);
  });
});

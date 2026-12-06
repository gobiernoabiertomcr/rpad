// Permisos por rol: qué puede hacer un visitante, un lector, un colaborador y un admin
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { iniciarServidor, crearCliente, crearUsuariosPrueba, limpiarDatosPrueba, cerrarDb, query, db } from './helpers.js';
import { BLOQUEO_EVENTOS } from '../services/miEspacioEventosReglas.js';
import { MENSAJES_MI_ESPACIO } from '../services/miEspacioReglas.js';

let servidor, api, usuarios;

// El 404 del Informe anual de un año sin foto (1999 nunca la tiene)
const SIN_FOTO_DEL_ANIO = 'Todavía no hay foto de ese año: se saca el 10/01 del año siguiente.';

// El aviso diario de la agenda viaja en /cron/cambios-pendientes: este archivo usa la base del .env, así que corre con su candado tomado en otra
// conexión: termina «ocupado», sin escribir ni mandar nada (spec 2026-11-04-agenda-aviso-y-dependencia, 6). El correo del dato de la
// quincena viaja en la misma corrida: su candado, en la misma conexión (spec 2026-11-12-dato-quincena-correo, 8), y el del sellado de la
// votación de la principal del equipo, también (spec 2026-11-23-dato-quincena-principal-votacion, 6)
let conexionDelDiario;
before(async () => {
  conexionDelDiario = await db().getConnection();
  await conexionDelDiario.query("SELECT GET_LOCK('rpad_mi_espacio_diario', 10)");
  await conexionDelDiario.query("SELECT GET_LOCK('rpad_dato_quincena_correo', 10)");
  await conexionDelDiario.query("SELECT GET_LOCK('rpad_dato_quincena_votacion', 10)");
});
after(async () => {
  await conexionDelDiario?.query("SELECT RELEASE_LOCK('rpad_mi_espacio_diario')");
  await conexionDelDiario?.query("SELECT RELEASE_LOCK('rpad_dato_quincena_correo')");
  await conexionDelDiario?.query("SELECT RELEASE_LOCK('rpad_dato_quincena_votacion')");
  conexionDelDiario?.release();
});

before(async () => {
  servidor = await iniciarServidor();
  api = crearCliente(servidor.url);
  usuarios = await crearUsuariosPrueba(api,
    { adminA: 'admin', adminB: 'admin', lector: 'lector', superadmin: 'superadmin', colaborador: 'colaborador', editor: 'editor' });
});

after(async () => {
  await limpiarDatosPrueba(usuarios);
  await cerrarDb();
  await servidor?.detener();
});

// El correo del dato de la quincena, con lo que contesta su controlador a administración sin escribir ni mandar nada (este archivo
// usa la base del .env): la configuración se lee; un cuerpo vacío no cambia el interruptor ni la lista (400), y el id 999999,
// que no tiene que existir, da el 404 de la edición antes de mirar el cuerpo o tomar el candado
const RUTAS_DEL_CORREO_DEL_DATO = [
  ['GET', '/dato-quincena/correo', 200, null],
  ['PUT', '/dato-quincena/correo/envio', 400, 'Elegí si el envío automático queda prendido o apagado.'],
  ['PUT', '/dato-quincena/correo/destinatarios', 400, 'La lista de personas no es válida.'],
  ['GET', '/dato-quincena/ediciones/999999/correo', 404, 'No existe esa edición.'],
  ['POST', '/dato-quincena/ediciones/999999/reenvios', 404, 'No existe esa edición.'],
  ['POST', '/dato-quincena/ediciones/999999/prueba', 404, 'No existe esa edición.'],
  // La principal del equipo (spec 2026-11-21-dato-quincena-principal-equipo, 2): solo administración, como la caja Correo
  ['PUT', '/dato-quincena/ediciones/999999/principal-equipo', 404, 'No existe esa edición.']
];

// Rutas que solo un admin puede usar. Los IDs no importan: el rol se valida antes.
const RUTAS_SOLO_ADMIN = [
  ['GET', '/andino/fetch'],
  ['POST', '/datasets'],
  ['PUT', '/datasets/1'],
  ['DELETE', '/datasets/1'],
  ['POST', '/datasets/1/actualizar'],
  ['POST', '/areas'],
  ['PUT', '/areas/1'],
  ['DELETE', '/areas/1'],
  ['GET', '/cambios-pendientes/contador'],
  ['GET', '/cambios-pendientes/para-revisar'],
  ['GET', '/cambios-pendientes/mis-cambios'],
  ['GET', '/cambios-pendientes/datasets-bloqueados'],
  ['GET', '/cambios-pendientes/1'],
  ['GET', '/cambios-pendientes/verificar/1'],
  ['POST', '/cambios-pendientes/1/aprobar'],
  ['POST', '/cambios-pendientes/1/rechazar'],
  ['GET', '/notificaciones/ejecutar'],
  ['GET', '/notificaciones/verificar-smtp'],
  ['POST', '/notificaciones/prueba-area'],
  ['GET', '/notificaciones/preview/area-aviso-40'],
  ['GET', '/notificaciones/notas-digitales'],
  ['GET', '/notificaciones/notas-digitales/estado'],
  ['GET', '/notificaciones/notas-digitales/preview?tipo=aviso&gestion=interna'],
  ['GET', '/notificaciones/notas-digitales/preview?tipo=auditoria'],
  ['POST', '/notificaciones/notas-digitales/prueba'],
  ['POST', '/notificaciones/notas-digitales/firmadas/enviar'],
  ['POST', '/notificaciones/notas-digitales/1/firmada'],
  ['GET', '/notificaciones/notas-digitales/config'],
  ['PUT', '/notificaciones/notas-digitales/config'],
  ['PUT', '/notificaciones/notas-digitales/config/firma'],
  ['GET', '/notificaciones/notas-digitales/config/firma'],
  ['PUT', '/notificaciones/notas-digitales/config/membrete'],
  ['GET', '/notificaciones/notas-digitales/config/membrete'],
  ['GET', '/notificaciones/notas-digitales/preview/pdf?tipo=aviso&gestion=interna'],
  ['GET', '/notificaciones/notas-digitales/preview/anexo?gestion=interna'],
  ['GET', '/notificaciones/notas-digitales/1/pdf'],
  ['GET', '/notificaciones/notas-digitales/1/anexo'],
  ['GET', '/notificaciones/notas-digitales/1/word'],
  ['POST', '/notificaciones/notas-digitales/1/reintentar'],
  ['GET', '/notificaciones/cambios-pendientes'],
  ['GET', '/notificaciones/preview-cambios-pendientes'],
  ['GET', '/usuarios'],
  ['POST', '/usuarios'],
  ['GET', '/usuarios/1'],
  ['PUT', '/usuarios/1'],
  ['POST', '/usuarios/1/desactivar'],
  ['POST', '/usuarios/1/reactivar'],
  ['POST', '/usuarios/1/enviar-acceso'],
  ['GET', '/usuarios/licencias'],
  ['GET', '/usuarios/licencias/sin-auditor'],
  ['POST', '/usuarios/licencias'],
  ['PUT', '/usuarios/licencias/1'],
  ['POST', '/usuarios/licencias/1/anular'],
  ['GET', '/auth/profile/firma'],
  ['PUT', '/auth/profile/firma'],
  ['GET', '/auth/profile/firma/imagen'],
  ['GET', '/notificaciones/notas-digitales/config/firmantes'],
  ['PUT', '/notificaciones/notas-digitales/config/firmante'],
  // Proyectos (spec 2026-10-25-proyectos, 7): leen todos los roles con sesión; crean, editan y borran solo administración
  ['POST', '/gestion/proyectos'],
  ['PUT', '/gestion/proyectos/1'],
  ['DELETE', '/gestion/proyectos/1'],
  ['POST', '/gestion/logros'],
  ['POST', '/gestion/proyectos/1/hitos'],
  ['PUT', '/gestion/hitos/1'],
  ['DELETE', '/gestion/hitos/1'],
  // Subir y borrar documentos y archivos de hitos, también solo administración. Las descargas no van acá: son para todos los roles
  // con sesión (lo prueba tests/proyectos-api.test.js)
  ['POST', '/gestion/proyectos/1/documentos'],
  ['DELETE', '/gestion/proyectos/1/documentos/1'],
  ['POST', '/gestion/hitos/1/archivos'],
  ['DELETE', '/gestion/hitos/1/archivos/1'],
  // Feriados (spec 2026-10-26-feriados, 3): los lee cualquier rol con sesión; cargan, corrigen y dan de baja solo administración, que
  // también es la única que pide cuántas licencias de Mi espacio incluye una fecha (el modal del feriado)
  ['POST', '/feriados'],
  ['PUT', '/feriados/1'],
  ['PUT', '/feriados/1/rige'],
  ['DELETE', '/feriados/1'],
  ['GET', '/feriados/afectadas?fecha=2026-02-16'],
  // El correo del dato de la quincena (spec 2026-11-12-dato-quincena-correo, 12): la configuración, la lista, el estado por persona,
  // reenviar y la prueba, solo administración. Las ediciones las leen todos los roles (LECTURAS_DEL_DATO_QUINCENA)
  ...RUTAS_DEL_CORREO_DEL_DATO,
  // Configuración → Datito (spec 2026-11-30-datito-en-datasets, 7): solo administración. Acá no llegan nunca al controlador (este
  // archivo usa la base del .env y cada controlador de Datito hace la limpieza a demanda, que escribe). Las rutas públicas
  // (/datito/estado, /datito/preguntar y /datito/sirvio) y lo que administración ve se prueban en tests/datito-api.test.js, con su
  // base propia (Ruling 39)
  ['GET', '/datito/config'],
  ['PUT', '/datito/config'],
  ['DELETE', '/datito/fallidas/1']
];

const pedir = (metodo, ruta, token) => {
  const opciones = { token };
  if (metodo === 'GET') return api.get(ruta, opciones);
  if (metodo === 'DELETE') return api.delete(ruta, opciones);
  return metodo === 'POST' ? api.post(ruta, {}, opciones) : api.put(ruta, {}, opciones);
};

// Las lecturas del pedido de restitución (spec 2026-10-31-mi-espacio-dias-restituidos, 8): el lector y el colaborador las usan
// como cualquiera, sobre lo suyo. Sin nada para restituir, contesta el controlador (la vista, 400 con lo que la frena; la nota y
// el Word de un pedido que no existe, 404): nunca el 403 de un middleware, un 401 ni el 404 de una ruta que no existe
const LECTURAS_DE_LA_RESTITUCION = [
  ['/mi-espacio/restituciones/vista?licencia_id=1&anio=2025&tanda=0', 400,
    [MENSAJES_MI_ESPACIO.sinModalidad, MENSAJES_MI_ESPACIO.sinArranque, MENSAJES_MI_ESPACIO.grupoNoPorRestituir]],
  ['/mi-espacio/restituciones/999999/nota', 404, [MENSAJES_MI_ESPACIO.restitucionNoEncontrada]],
  ['/mi-espacio/restituciones/999999/word', 404, [MENSAJES_MI_ESPACIO.restitucionNoEncontrada]]
];
// Las lecturas del dato de la quincena (spec 2026-11-07-dato-quincena, 9): cualquier rol con sesión. Usan el id 999999, que no
// tiene que existir en la base: el detalle y la descarga de una edición que no existe los contesta el controlador
const LECTURAS_DEL_DATO_QUINCENA = [
  ['/dato-quincena/ediciones/999999', 404, ['No existe esa edición.']],
  ['/dato-quincena/ediciones/999999/archivos/infografia_png', 404, ['No existe esa edición.']]
];
const llegaAlControlador = (clave) => {
  for (const [ruta, status, errores] of [...LECTURAS_DE_LA_RESTITUCION, ...LECTURAS_DEL_DATO_QUINCENA]) {
    it(`llega al controlador en GET ${ruta}`, async () => {
      const res = await api.get(ruta, { token: usuarios[clave].token });
      assert.equal(res.status, status, JSON.stringify(res.body));
      assert.equal(res.body.success, false);
      assert.ok(errores.includes(res.body.error), JSON.stringify(res.body));
    });
  }
};

describe('lector', () => {
  for (const [metodo, ruta] of RUTAS_SOLO_ADMIN) {
    it(`recibe 403 en ${metodo} ${ruta}`, async () => {
      const res = await pedir(metodo, ruta, usuarios.lector.token);
      assert.equal(res.status, 403);
    });
  }

  for (const ruta of ['/auth/profile', '/datasets', '/reportes/estado-general', '/reportes/avisos', '/reportes/agenda', '/reportes/para-completar',
    '/gestion/metricas', '/gestion/proyectos', '/gestion/timeline', '/seguimiento', '/metricas', '/metricas/pdf', '/reportes/ciclo-de-vida',
    '/feriados', '/mi-espacio/resumen', '/mi-espacio/licencias', '/mi-espacio/horas-extras', '/mi-espacio/saldo-inicial',
    '/mi-espacio/anio/2026', '/mi-espacio/ausentes?desde=2026-10-26&hasta=2026-10-27', '/mi-espacio/firmante',
    '/mi-espacio/eventos?desde=2026-10-26&hasta=2026-10-27', '/mi-espacio/salidas', '/mi-espacio/personas/publico',
    '/mi-espacio/horas-a-favor/topes', '/dato-quincena/ediciones']) {
    it(`puede usar GET ${ruta}`, async () => {
      const res = await api.get(ruta, { token: usuarios.lector.token });
      assert.equal(res.status, 200);
    });
  }

  llegaAlControlador('lector');

  // La agenda de Mi espacio (spec 2026-11-04-agenda-aviso-y-dependencia, 2.4): cualquier rol crea un Laboral, con cualquier persona
  it('puede usar GET /mi-espacio/personas', async () => {
    const res = await api.get('/mi-espacio/personas', { token: usuarios.lector.token });
    assert.equal(res.status, 200);
  });

  // El Seguimiento de un dataset lo ve cualquier rol con sesión (spec 2026-10-20-seguimiento-dataset)
  it('puede usar GET /seguimiento/:id', async () => {
    const [{ id }] = await query('SELECT id FROM datasets LIMIT 1');
    const res = await api.get(`/seguimiento/${id}`, { token: usuarios.lector.token });
    assert.equal(res.status, 200);
  });

  // El Informe anual (spec 2026-10-24-metricas-y-reportes, 5): sin la foto del año, el 404 del controlador (no un 401 ni un 403)
  it('puede usar GET /reportes/informe-anual', async () => {
    const res = await api.get('/reportes/informe-anual?anio=1999', { token: usuarios.lector.token });
    assert.equal(res.status, 404);
    assert.equal(res.body.error, SIN_FOTO_DEL_ANIO);
  });
});

// Notas DGMIT (spec 2026-10-24-notas-dgmit, sección 8): las cargan administración y el colaborador, no el lector. Los IDs no
// importan: el rol se valida antes
const RUTAS_NOTAS_DGMIT = [
  ['GET', '/notas-dgmit'],
  ['POST', '/notas-dgmit'],
  ['PUT', '/notas-dgmit/1'],
  ['POST', '/notas-dgmit/1/anular']
];

describe('notas DGMIT', () => {
  for (const [metodo, ruta] of RUTAS_NOTAS_DGMIT) {
    it(`el lector recibe 403 en ${metodo} ${ruta}`, async () => {
      const res = await pedir(metodo, ruta, usuarios.lector.token);
      assert.equal(res.status, 403);
      assert.equal(res.body.error, 'No tenés permiso para cargar notas DGMIT.');
    });

    it(`el visitante sin sesión recibe 401 en ${metodo} ${ruta}`, async () => {
      const res = await pedir(metodo, ruta, undefined);
      assert.equal(res.status, 401);
    });
  }

  it('el lector sigue pudiendo usar GET /seguimiento', async () => {
    const res = await api.get('/seguimiento', { token: usuarios.lector.token });
    assert.equal(res.status, 200);
  });
});

// El generador de notas (spec 2026-10-24-generador-de-notas, sección 1): lo usan los mismos que cargan notas DGMIT,
// administración y el colaborador, no el lector. Los IDs no importan: el rol se valida antes
const RUTAS_GENERADOR = [
  ['GET', '/notas/areas'],
  ['GET', '/notas/areas/1'],
  ['GET', '/notas/membrete'],
  ['POST', '/notas/vista-previa'],
  ['POST', '/notas/generar']
];

describe('generador de notas', () => {
  for (const [metodo, ruta] of RUTAS_GENERADOR) {
    it(`el lector recibe 403 en ${metodo} ${ruta}`, async () => {
      const res = await pedir(metodo, ruta, usuarios.lector.token);
      assert.equal(res.status, 403);
      assert.equal(res.body.error, 'No tenés permiso para usar el generador de notas.');
    });

    it(`el visitante sin sesión recibe 401 en ${metodo} ${ruta}`, async () => {
      const res = await pedir(metodo, ruta, undefined);
      assert.equal(res.status, 401);
    });
  }
});

// Mi espacio (spec 2026-10-26-mi-espacio-licencias-y-horas, sección 10): cada persona con sesión usa el suyo, cualquiera sea su
// rol (el lector y el colaborador las usan en sus listas de arriba y de abajo); sin sesión, 401. Los IDs no importan: la sesión
// se valida antes
const RUTAS_MI_ESPACIO = [
  ['GET', '/mi-espacio/resumen'],
  ['GET', '/mi-espacio/licencias'],
  ['GET', '/mi-espacio/horas-extras'],
  ['GET', '/mi-espacio/anio/2026'],
  ['GET', '/mi-espacio/saldo-inicial'],
  ['POST', '/mi-espacio/licencias'],
  ['POST', '/mi-espacio/licencias/calculo'],
  ['PUT', '/mi-espacio/licencias/1'],
  ['DELETE', '/mi-espacio/licencias/1'],
  // La nota de una licencia (spec 2026-10-27-mi-espacio-licencia-word, sección 5)
  ['GET', '/mi-espacio/licencias/1/nota'],
  ['GET', '/mi-espacio/licencias/1/word'],
  ['POST', '/mi-espacio/horas-extras'],
  ['PUT', '/mi-espacio/horas-extras/1'],
  ['DELETE', '/mi-espacio/horas-extras/1'],
  // La planilla de horas extras de contrato (spec 2026-10-27-mi-espacio-horas, sección 8)
  ['GET', '/mi-espacio/salidas'],
  ['PUT', '/mi-espacio/salidas'],
  // Los topes de «De <mes>» y «Acumuladas» de unas horas a favor de contrato (spec 2026-11-03-mi-espacio-horas-acumuladas, 7)
  ['GET', '/mi-espacio/horas-a-favor/topes'],
  ['PUT', '/mi-espacio/anio/2026'],
  ['PUT', '/mi-espacio/saldo-inicial'],
  ['GET', '/mi-espacio/ausentes?desde=2026-10-26&hasta=2026-10-27'],
  ['GET', '/mi-espacio/firmante'],
  // La agenda (spec 2026-10-26-mi-espacio-agenda, sección 7)
  ['GET', '/mi-espacio/eventos?desde=2026-10-26&hasta=2026-10-27'],
  ['GET', '/mi-espacio/eventos/aviso?fecha=2026-10-27&desde=10:00&recordatorio=2h'],
  // El aviso diario (spec 2026-11-04-agenda-aviso-y-dependencia, 7)
  ['GET', '/mi-espacio/eventos/aviso-de-la-cadena?fecha=2026-10-27'],
  ['PUT', '/mi-espacio/eventos-por-mail'],
  ['GET', '/mi-espacio/personas'],
  // El evento Personal (Público) (spec 2026-10-29-mi-espacio-evento-publico, 6.4): la lista de todos los usuarios activos, para
  // cualquier rol con sesión
  ['GET', '/mi-espacio/personas/publico'],
  ['POST', '/mi-espacio/eventos'],
  ['PUT', '/mi-espacio/eventos/1'],
  ['DELETE', '/mi-espacio/eventos/1'],
  ['PUT', '/mi-espacio/eventos/1/mi-recordatorio'],
  // El pedido de restitución de los días que restituye un asueto (spec 2026-10-31-mi-espacio-dias-restituidos, 8: el caso B)
  ['GET', '/mi-espacio/restituciones/vista?licencia_id=1&anio=2025&tanda=0'],
  ['POST', '/mi-espacio/restituciones'],
  ['DELETE', '/mi-espacio/restituciones/1'],
  ['GET', '/mi-espacio/restituciones/1/nota'],
  ['GET', '/mi-espacio/restituciones/1/word']
];

describe('Mi espacio', () => {
  for (const [metodo, ruta] of RUTAS_MI_ESPACIO) {
    it(`el visitante sin sesión recibe 401 en ${metodo} ${ruta}`, async () => {
      const res = await pedir(metodo, ruta, undefined);
      assert.equal(res.status, 401);
      assert.equal(res.body.success, false);
    });
  }
});

// El colaborador (spec 2026-10-24-notas-dgmit, sección 1): ve lo que ve un lector y carga notas DGMIT; no entra a la administración
describe('colaborador', () => {
  for (const [metodo, ruta] of RUTAS_SOLO_ADMIN) {
    it(`recibe 403 en ${metodo} ${ruta}`, async () => {
      const res = await pedir(metodo, ruta, usuarios.colaborador.token);
      assert.equal(res.status, 403);
    });
  }

  for (const ruta of ['/auth/profile', '/datasets', '/seguimiento', '/metricas', '/metricas/pdf', '/reportes/estado-general', '/reportes/avisos',
    '/reportes/agenda', '/reportes/para-completar', '/gestion/proyectos', '/gestion/timeline', '/reportes/ciclo-de-vida', '/feriados',
    '/mi-espacio/resumen', '/mi-espacio/licencias', '/mi-espacio/horas-extras', '/mi-espacio/saldo-inicial', '/mi-espacio/anio/2026',
    '/mi-espacio/ausentes?desde=2026-10-26&hasta=2026-10-27', '/mi-espacio/firmante',
    '/mi-espacio/eventos?desde=2026-10-26&hasta=2026-10-27', '/mi-espacio/salidas', '/mi-espacio/personas/publico',
    '/mi-espacio/horas-a-favor/topes', '/dato-quincena/ediciones']) {
    it(`puede usar GET ${ruta}`, async () => {
      const res = await api.get(ruta, { token: usuarios.colaborador.token });
      assert.equal(res.status, 200);
    });
  }

  llegaAlControlador('colaborador');

  it('puede usar GET /mi-espacio/personas', async () => {
    const res = await api.get('/mi-espacio/personas', { token: usuarios.colaborador.token });
    assert.equal(res.status, 200);
  });

  it('puede usar GET /seguimiento/:id', async () => {
    const [{ id }] = await query('SELECT id FROM datasets LIMIT 1');
    const res = await api.get(`/seguimiento/${id}`, { token: usuarios.colaborador.token });
    assert.equal(res.status, 200);
  });

  it('puede usar GET /reportes/informe-anual', async () => {
    const res = await api.get('/reportes/informe-anual?anio=1999', { token: usuarios.colaborador.token });
    assert.equal(res.status, 404);
    assert.equal(res.body.error, SIN_FOTO_DEL_ANIO);
  });

  // Con el cuerpo vacío, el middleware lo deja pasar y contesta el controlador (la validación, o la nota que no existe o no es suya):
  // nunca el 403 del middleware ni un 401. Nada se guarda
  it('GET /notas-dgmit le da la lista', async () => {
    const res = await pedir('GET', '/notas-dgmit', usuarios.colaborador.token);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.success, true);
    assert.ok(Array.isArray(res.body.data));
  });

  for (const [metodo, ruta] of RUTAS_NOTAS_DGMIT.filter(([verbo]) => verbo !== 'GET')) {
    it(`llega al controlador en ${metodo} ${ruta}`, async () => {
      const res = await pedir(metodo, ruta, usuarios.colaborador.token);
      assert.ok([400, 403, 404].includes(res.status), `${res.status} ${JSON.stringify(res.body)}`);
      assert.equal(res.body.success, false);
      assert.notEqual(res.body.error, 'No tenés permiso para cargar notas DGMIT.');
    });
  }

  it('POST /notas-dgmit sin datos da el 400 de la validación, en el número', async () => {
    const res = await pedir('POST', '/notas-dgmit', usuarios.colaborador.token);
    assert.equal(res.status, 400);
    assert.equal(res.body.campo, 'numero');
  });

  // El generador de notas: el middleware lo deja pasar y contesta el controlador (los datos, la validación de un cuerpo vacío o un
  // área que no existe): nunca el 403 del middleware, un 401 ni el 404 de una ruta que no existe. No se guarda nada
  for (const [metodo, ruta] of RUTAS_GENERADOR) {
    it(`llega al controlador en ${metodo} ${ruta}`, async () => {
      const res = await pedir(metodo, ruta, usuarios.colaborador.token);
      assert.ok([200, 400, 404].includes(res.status), `${res.status} ${JSON.stringify(res.body)}`);
      assert.notEqual(res.body.error, 'No tenés permiso para usar el generador de notas.');
      assert.notEqual(res.body.error, 'Ruta no encontrada');
    });
  }

  it('POST /notas/generar sin datos da el 400 de la validación, en la fecha', async () => {
    const res = await pedir('POST', '/notas/generar', usuarios.colaborador.token);
    assert.equal(res.status, 400);
    assert.equal(res.body.campo, 'fecha');
  });
});

describe('visitante sin sesión', () => {
  for (const [metodo, ruta] of RUTAS_SOLO_ADMIN) {
    it(`recibe 401 en ${metodo} ${ruta}`, async () => {
      const res = await pedir(metodo, ruta, undefined);
      assert.equal(res.status, 401);
    });
  }

  it('recibe 401 en las rutas del Seguimiento', async () => {
    const [{ id }] = await query('SELECT id FROM datasets LIMIT 1');
    for (const ruta of ['/seguimiento', `/seguimiento/${id}`, `/seguimiento/${id}/pdf`]) {
      assert.equal((await api.get(ruta)).status, 401, ruta);
    }
  });

  // Las métricas (spec 2026-10-24-metricas-y-reportes, 2.3): para todos los roles con sesión, nunca sin ella
  it('recibe 401 en GET /metricas y en su PDF', async () => {
    for (const ruta of ['/metricas', '/metricas/pdf']) {
      const res = await api.get(ruta);
      assert.equal(res.status, 401, ruta);
      assert.equal(res.body.success, false, ruta);
    }
  });

  // Los reportes PDF (spec 2026-10-24-metricas-y-reportes, 5 y 6): para todos los roles con sesión, nunca sin ella
  it('recibe 401 en los reportes PDF', async () => {
    for (const ruta of ['/reportes/estado-general', '/reportes/avisos', '/reportes/agenda', '/reportes/para-completar', '/reportes/informe-anual?anio=2026',
      '/reportes/ciclo-de-vida']) {
      const res = await api.get(ruta);
      assert.equal(res.status, 401, ruta);
      assert.equal(res.body.success, false, ruta);
    }
  });

  // Las lecturas del dato de la quincena (spec 2026-11-07-dato-quincena, 9): para todos los roles con sesión, nunca sin ella
  it('recibe 401 en las lecturas del dato de la quincena', async () => {
    for (const ruta of ['/dato-quincena/ediciones', '/dato-quincena/ediciones/1', '/dato-quincena/ediciones/1/archivos/infografia_png']) {
      const res = await api.get(ruta);
      assert.equal(res.status, 401, ruta);
      assert.equal(res.body.success, false, ruta);
    }
  });

  // El resumen público (spec 2026-12-06-resumen-publico): la única de esta lista que responde sin sesión, y solo lee. Su
  // forma, lo que no devuelve y su límite se prueban en tests/resumen-publico-api.test.js, con su base propia
  it('recibe 200 en GET /resumen-publico', async () => {
    const res = await api.get('/resumen-publico');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.version, 1);
  });

  // Los feriados (spec 2026-10-26-feriados, 3): para todos los roles con sesión, nunca sin ella
  it('recibe 401 en GET /feriados', async () => {
    const res = await api.get('/feriados');
    assert.equal(res.status, 401);
    assert.equal(res.body.success, false);
  });

  it('no puede usar un token firmado con la clave por defecto que tenía el código', async () => {
    const falso = jwt.sign({ userId: usuarios.adminA.id, rol: 'admin' }, 'rpad-secret-key-cambiar-en-produccion');
    const res = await api.get('/auth/verify', { token: falso });
    assert.equal(res.status, 401);
  });
});

// GET de administración que se pueden llamar sin efectos sobre la base local
const RUTAS_GET_ADMIN = [
  '/cambios-pendientes/contador',
  '/cambios-pendientes/para-revisar',
  '/cambios-pendientes/mis-cambios',
  '/cambios-pendientes/datasets-bloqueados',
  '/notificaciones/verificar-smtp',
  '/notificaciones/preview/area-aviso-40',
  '/notificaciones/notas-digitales',
  '/notificaciones/notas-digitales/estado',
  '/notificaciones/preview-cambios-pendientes',
  '/usuarios',
  '/usuarios/licencias',
  '/usuarios/licencias/sin-auditor',
  '/auth/profile/firma',
  '/notificaciones/notas-digitales/config/firmantes'
];

for (const clave of ['adminA', 'superadmin']) {
  describe(clave === 'adminA' ? 'admin' : 'superadmin', () => {
    for (const ruta of RUTAS_GET_ADMIN) {
      it(`puede usar GET ${ruta}`, async () => {
        const res = await api.get(ruta, { token: usuarios[clave].token });
        assert.equal(res.status, 200);
      });
    }

    // Sin url no sale a la red: alcanza para ver que pasa los dos controles
    it('llega a GET /andino/fetch', async () => {
      const res = await api.get('/andino/fetch', { token: usuarios[clave].token });
      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Se requiere el parámetro url');
    });
  });
}

// Administración (superadmin, admin y editor) llega al controlador del correo del dato de la quincena
describe('el correo del dato de la quincena', () => {
  for (const clave of ['adminA', 'editor', 'superadmin']) {
    for (const [metodo, ruta, status, error] of RUTAS_DEL_CORREO_DEL_DATO) {
      it(`${clave === 'adminA' ? 'el admin' : `el ${clave}`} llega al controlador en ${metodo} ${ruta}`, async () => {
        const res = await pedir(metodo, ruta, usuarios[clave].token);
        assert.equal(res.status, status, JSON.stringify(res.body));
        if (error === null) assert.equal(res.body.success, true);
        else assert.deepEqual(res.body, { success: false, error });
      });
    }
  }
});

// El voto de la principal del equipo (spec 2026-11-23-dato-quincena-principal-votacion, 3): cualquier rol con sesión llega al
// controlador, porque el permiso es estar en la foto de la edición y no el rol. El id 999999, que no tiene que existir, da el 404
// antes de mirar el cuerpo o escribir (este archivo usa la base del .env)
const RUTAS_DEL_VOTO_DEL_DATO = [['PUT', '/dato-quincena/ediciones/999999/voto', 404, 'No existe esa edición.']];
describe('el voto del dato de la quincena', () => {
  for (const clave of ['lector', 'colaborador', 'adminA', 'editor', 'superadmin']) {
    for (const [metodo, ruta, status, error] of RUTAS_DEL_VOTO_DEL_DATO) {
      it(`el ${clave} llega al controlador en ${metodo} ${ruta}`, async () => {
        const res = await pedir(metodo, ruta, usuarios[clave].token);
        assert.equal(res.status, status, JSON.stringify(res.body));
        assert.deepEqual(res.body, { success: false, error });
      });
    }
  }

  it('sin sesión, 401', async () => {
    for (const [metodo, ruta] of RUTAS_DEL_VOTO_DEL_DATO) {
      const res = await pedir(metodo, ruta, undefined);
      assert.equal(res.status, 401, ruta);
      assert.equal(res.body.success, false, ruta);
    }
  });
});

describe('cron', () => {
  it('rechaza sin clave', async () => {
    assert.equal((await api.get('/cron/cambios-pendientes')).status, 403);
  });

  it('rechaza clave incorrecta', async () => {
    const res = await api.get('/cron/cambios-pendientes', { headers: { 'x-cron-secret': 'incorrecta' } });
    assert.equal(res.status, 403);
  });

  it('rechaza clave vacía por query', async () => {
    assert.equal((await api.get('/cron/cambios-pendientes?secret=')).status, 403);
  });

  it('acepta la clave correcta por header', async () => {
    const res = await api.get('/cron/cambios-pendientes', { headers: { 'x-cron-secret': process.env.CRON_SECRET } });
    assert.equal(res.status, 200);
  });

  it('acepta la clave correcta por query (como la llama el cron de cPanel)', async () => {
    const res = await api.get(`/cron/cambios-pendientes?secret=${encodeURIComponent(process.env.CRON_SECRET)}`);
    assert.equal(res.status, 200);
  });

  // La corrida de los recordatorios de la agenda de Mi espacio (cada media hora). El servidor de este archivo usa la base del
  // .env, no una de prueba: con la clave, la corrida correría de verdad (anotaría su última corrida y mandaría los recordatorios
  // de los eventos que haya). Por eso el pedido con la clave va con el candado de la corrida tomado en otra conexión: responde 200
  // «ocupada» sin escribir ni mandar nada. La corrida en sí se prueba en tests/mi-espacio-eventos-corrida.test.js
  it('/cron/eventos: 403 sin clave y con una incorrecta', async () => {
    assert.equal((await api.get('/cron/eventos')).status, 403);
    assert.equal((await api.get('/cron/eventos', { headers: { 'x-cron-secret': 'incorrecta' } })).status, 403);
    assert.equal((await api.get('/cron/eventos?secret=')).status, 403);
  });

  it('/cron/eventos: 200 con la clave por encabezado (con el candado tomado: no escribe ni manda nada)', async () => {
    const contar = async () => Number((await query('SELECT COUNT(*) AS n FROM mi_espacio_eventos_corridas'))[0].n)
      + Number((await query('SELECT COUNT(*) AS n FROM mi_espacio_evento_envios'))[0].n);
    const antes = await contar();
    const conexion = await db().getConnection();
    try {
      const [[{ tomado }]] = await conexion.query('SELECT GET_LOCK(?, 10) AS tomado', [BLOQUEO_EVENTOS]);
      assert.equal(Number(tomado), 1);
      const res = await api.get('/cron/eventos', { headers: { 'x-cron-secret': process.env.CRON_SECRET } });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual(res.body, {
        success: true, message: 'Otra corrida de los recordatorios está en curso.',
        data: { ocupada: true, dia_habil: null, enviados: 0, fallidos: 0, errores: [] }
      });
    } finally {
      await conexion.query('SELECT RELEASE_LOCK(?)', [BLOQUEO_EVENTOS]);
      conexion.release();
    }
    assert.equal(await contar(), antes);
  });
});

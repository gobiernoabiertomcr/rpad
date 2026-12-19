// database/schema.sql debe crear la misma estructura que la base real, sin datos personales
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import mysql from 'mysql2/promise';
import { query, cerrarDb } from './helpers.js';
import { feriadosDelAnio, validarFeriado, TIPOS_FERIADO } from '../services/feriadosReglas.js';
import { TIPOS_LICENCIA } from '../services/miEspacioReglas.js';
import { VINCULOS } from '../services/usuariosReglas.js';

const BASE_TEMPORAL = 'rpad_schema_test';
let root;

// Meses entre actualizaciones de cada frecuencia del catálogo (Eventual no tiene período)
const MESES_POR_FRECUENCIA = {
  'Mensualmente': 1, 'Bimestralmente': 2, 'Trimestralmente': 3, 'Cuatrimestralmente': 4, 'Cada medio año': 6,
  'Anualmente': 12, 'Cada dos años': 24, 'Cada tres años': 36, 'Cada cuatro años': 48, 'Cada diez años': 120,
  'Eventual': null
};

const columnas = async (conexion, base) => {
  const [filas] = await conexion.query(
    `SELECT TABLE_NAME AS tabla, COLUMN_NAME AS columna, COLUMN_TYPE AS tipo,
            IS_NULLABLE AS nulo, COLUMN_DEFAULT AS defecto, COLUMN_KEY AS clave
     FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ?
     ORDER BY TABLE_NAME, ORDINAL_POSITION`,
    [base]
  );
  return filas.map(f => `${f.tabla}.${f.columna} ${f.tipo} null=${f.nulo} default=${f.defecto} key=${f.clave}`);
};

// Claves foráneas e índices de unas tablas: `columnas` no los ve
const clavesAjenasDe = async (conexion, base, tablas) => {
  const [filas] = await conexion.query(
    `SELECT rc.CONSTRAINT_NAME AS nombre, rc.TABLE_NAME AS tabla, k.COLUMN_NAME AS columna,
            rc.REFERENCED_TABLE_NAME AS destino, k.REFERENCED_COLUMN_NAME AS destino_columna, rc.DELETE_RULE AS borrado
     FROM information_schema.REFERENTIAL_CONSTRAINTS rc
     JOIN information_schema.KEY_COLUMN_USAGE k USING (CONSTRAINT_SCHEMA, CONSTRAINT_NAME, TABLE_NAME)
     WHERE rc.CONSTRAINT_SCHEMA = ? AND rc.TABLE_NAME IN (?)
     ORDER BY rc.TABLE_NAME, rc.CONSTRAINT_NAME`,
    [base, tablas]
  );
  return filas.map(f => `${f.tabla}.${f.columna} -> ${f.destino}.${f.destino_columna} (${f.nombre}) borrado=${f.borrado}`);
};

const indicesDe = async (conexion, base, tablas) => {
  const [filas] = await conexion.query(
    `SELECT TABLE_NAME AS tabla, INDEX_NAME AS indice, NON_UNIQUE AS repetible,
            GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS columnas
     FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN (?)
     GROUP BY TABLE_NAME, INDEX_NAME, NON_UNIQUE ORDER BY TABLE_NAME, INDEX_NAME`,
    [base, tablas]
  );
  return filas.map(f => `${f.tabla}.${f.indice} (${f.columnas}) repetible=${f.repetible}`);
};

// Las tres tablas de las notas DGMIT (spec 2026-10-24-notas-dgmit, 4)
const TABLAS_DGMIT = ['notas_dgmit', 'notas_dgmit_datasets', 'notas_dgmit_historial'];
const clavesAjenasDgmit = (conexion, base) => clavesAjenasDe(conexion, base, TABLAS_DGMIT);
const indicesDgmit = (conexion, base) => indicesDe(conexion, base, TABLAS_DGMIT);

// Las dos tablas de Métricas y Reportes (spec 2026-10-24-metricas-y-reportes, 3 y 4): la foto anual y los «Recibido el»
// importados
const TABLAS_METRICAS = ['metricas_fotos', 'actualizaciones_recibido'];

// Las dos tablas de los feriados (spec 2026-10-26-feriados, 1): los que no son los 9 fijos y los años en que uno que se
// repite no rige
const TABLAS_FERIADOS = ['feriados', 'feriados_no_rige'];

// Las seis tablas de Mi espacio (spec 2026-10-26-mi-espacio-licencias-y-horas, 5): los años, el arranque, el saldo
// inicial, las licencias, las horas extras y los avisos de vencimiento enviados
const TABLAS_MI_ESPACIO = ['mi_espacio_anios', 'mi_espacio_arranque', 'mi_espacio_saldos', 'mi_espacio_licencias', 'mi_espacio_horas_extras', 'mi_espacio_avisos'];

// Las tablas de la agenda de Mi espacio: las cuatro de su migración (spec 2026-10-26-mi-espacio-agenda, 3), en su orden —los
// eventos, con quién se comparte cada uno, los emails enviados y la última corrida de los recordatorios— y, desde el evento
// Personal (Público) (spec 2026-10-29-mi-espacio-evento-publico, 6.1), a quién se le muestra un Público, que va al final: al
// borrarlas en el orden inverso, sale primero, antes que los eventos a los que apunta
const TABLAS_MI_ESPACIO_AGENDA = ['mi_espacio_eventos', 'mi_espacio_evento_personas', 'mi_espacio_evento_envios', 'mi_espacio_eventos_corridas', 'mi_espacio_evento_vistas'];

// La tabla de la planilla de horas extras de contrato (spec 2026-10-27-mi-espacio-horas, 6): una fila por persona y día, con
// la salida y, opcional en un día hábil, la entrada
const TABLAS_MI_ESPACIO_HORAS = ['mi_espacio_salidas'];

// Las dos tablas de los días restituidos de Mi espacio (spec 2026-10-31-mi-espacio-dias-restituidos, 6), en el orden de su
// migración: los pedidos de restitución y la foto (qué días de qué cargas dejó de hacer hábiles un feriado cargado después),
// que apunta a los pedidos
const TABLAS_MI_ESPACIO_RESTITUCIONES = ['mi_espacio_restituciones', 'mi_espacio_restituibles'];
const esDeLosDiasRestituidos = (c) => TABLAS_MI_ESPACIO_RESTITUCIONES.some(tabla => c.startsWith(`${tabla}.`));

// Las tres tablas del dato de la quincena (spec 2026-11-07-dato-quincena, 8), en el orden de su migración: las ediciones que manda
// Datito, sus propuestas y sus adjuntos, que apuntan a las ediciones
const TABLAS_DATO_QUINCENA = ['dato_quincena_ediciones', 'dato_quincena_propuestas', 'dato_quincena_adjuntos'];

// Las cuatro tablas del correo que manda el RPAD (spec 2026-11-12-dato-quincena-correo, 7), en el orden de su migración: el
// interruptor con la última corrida, quién lo recibe, el estado del correo de cada edición y cada envío a cada persona. Ninguna apunta a
// otra de las cuatro: apuntan a usuarios y a las ediciones
const TABLAS_DATO_QUINCENA_CORREO = ['dato_quincena_correo_config', 'dato_quincena_destinatarios', 'dato_quincena_correos', 'dato_quincena_envios'];
const esDelCorreoDelDatoQuincena = (c) => TABLAS_DATO_QUINCENA_CORREO.some(tabla => c.startsWith(`${tabla}.`));

// La tabla de la principal del equipo (spec 2026-11-21-dato-quincena-principal-equipo, 1): una fila por elección, que apunta a una
// propuesta (la edición y su orden) y a quien eligió. Va después de las del correo: al borrarlas en el orden inverso, sale primero,
// antes que las propuestas a las que apunta
const TABLAS_DATO_QUINCENA_PRINCIPAL_EQUIPO = ['dato_quincena_principal_equipo'];
const esDeLaPrincipalDelEquipo = (c) => TABLAS_DATO_QUINCENA_PRINCIPAL_EQUIPO.some(tabla => c.startsWith(`${tabla}.`));

// Las cuatro tablas de la votación de la principal del equipo (spec 2026-11-23-dato-quincena-principal-votacion, 1), en el orden de su
// migración, cada una apuntando a la anterior o a las ediciones y a usuarios: quiénes pueden votar, una fila por edición que se vota,
// las personas de esa votación y sus votos. Al borrarlas en el orden inverso salen primero, antes que las ediciones
const TABLAS_DATO_QUINCENA_VOTACION = ['dato_quincena_votantes', 'dato_quincena_votaciones', 'dato_quincena_votacion_personas', 'dato_quincena_votos'];
const esDeLaVotacion = (c) => TABLAS_DATO_QUINCENA_VOTACION.some(tabla => c.startsWith(`${tabla}.`));

// Las siete tablas de Datito en Datasets (spec 2026-11-30-datito-en-datasets, 8), en el orden de su migración: la configuración, los
// cupos, el uso de cada día, lo que falló, los datasets mostrados y la caché del catálogo y de los archivos. Ninguna apunta a otra de
// las siete: apuntan a usuarios y a datasets
const TABLAS_DATITO = ['datito_config', 'datito_cupos', 'datito_uso', 'datito_fallidas', 'datito_mostrados', 'datito_catalogo', 'datito_archivos'];
const esDeDatito = (c) => TABLAS_DATITO.some(tabla => c.startsWith(`${tabla}.`));

// Las mejoras de la entrega 1 de Datito (spec 2026-12-03-datito-mejoras-entrega-1, 6): cinco columnas al final de datito_fallidas (el
// archivo leído, su formato y su URL, lo buscado en él y qué respondió Datito) y la tabla de los archivos que no se pudieron leer, que
// apunta a datasets. Su migración va después de migracion-datito.sql, y su vuelta atrás, antes que la de esa
const TABLAS_DATITO_MEJORAS = ['datito_archivos_fallidos'];
const COLUMNAS_DATITO_MEJORAS = ['archivo', 'formato', 'url', 'buscado', 'respuesta'];
const esDeLasMejorasDeDatito = (c) => TABLAS_DATITO_MEJORAS.some(tabla => c.startsWith(`${tabla}.`))
  || COLUMNAS_DATITO_MEJORAS.some(columna => c.startsWith(`datito_fallidas.${columna} `));

// El campo de un adjunto del dato de la quincena: desde el correo, con 'infografia_svg' al final (cuatro valores); antes, tres
const CAMPO_DEL_ADJUNTO_ANTES = "dato_quincena_adjuntos.campo enum('infografia_png','correo_texto','calculos') null=NO default=null key=";
const CAMPO_DEL_ADJUNTO = "dato_quincena_adjuntos.campo enum('infografia_png','correo_texto','calculos','infografia_svg') null=NO default=null key=";

// La estructura de schema.sql sin lo del correo del dato de la quincena: sin sus cuatro tablas y con el campo de tres valores
const sinElCorreoDelDatoQuincena = (lista) => lista
  .filter(c => !esDelCorreoDelDatoQuincena(c))
  .map(c => (c === CAMPO_DEL_ADJUNTO ? CAMPO_DEL_ADJUNTO_ANTES : c));

// El tipo de una licencia de Mi espacio: desde la licencia por maternidad, con 'maternidad' al final (once valores); antes, diez,
// con 'restituidos' al final (desde los días restituidos); y antes de los días restituidos, nueve
const TIPO_DE_LICENCIA_ANTES = "mi_espacio_licencias.tipo enum('vacaciones','franquicia','estudios','medica','medica_extraordinaria','familiar','franco','horas_a_favor','uso_autorizado') null=NO default=null key=";
const TIPO_DE_LICENCIA_SIN_MATERNIDAD = "mi_espacio_licencias.tipo enum('vacaciones','franquicia','estudios','medica','medica_extraordinaria','familiar','franco','horas_a_favor','uso_autorizado','restituidos') null=NO default=null key=";
const TIPO_DE_LICENCIA = "mi_espacio_licencias.tipo enum('vacaciones','franquicia','estudios','medica','medica_extraordinaria','familiar','franco','horas_a_favor','uso_autorizado','restituidos','maternidad') null=NO default=null key=";

// El vínculo de una persona: desde la planta transitoria, con 'planta_transitoria' al final (cuatro valores); antes, tres
const VINCULO_ANTES = "usuarios.vinculo enum('planta_permanente','planta_politica','contrato') null=YES default=NULL key=";
const VINCULO = "usuarios.vinculo enum('planta_permanente','planta_politica','contrato','planta_transitoria') null=YES default=NULL key=";

// La estructura de schema.sql sin lo de los días restituidos: sin sus dos tablas y con el tipo de licencia de nueve valores
const sinLosDiasRestituidos = (lista) => lista
  .filter(c => !esDeLosDiasRestituidos(c))
  .map(c => (c === TIPO_DE_LICENCIA ? TIPO_DE_LICENCIA_ANTES : c));

// Las tablas que crea schema.sql: 41 hasta la agenda de Mi espacio, 42 con la planilla de contrato, 43 con el evento Personal
// (Público), 45 con los días restituidos, 47 con el aviso diario de la agenda, 50 con el dato de la quincena, 54 con su correo,
// 55 con la principal del equipo, 59 con su votación, 66 con Datito en Datasets y 67 con sus mejoras
const TOTAL_DE_TABLAS = 67;

// Las columnas generadas de unas tablas, con cómo se guardan y su expresión: `columnas` no lee EXTRA
const generadasDe = async (conexion, base, tablas) => {
  const [filas] = await conexion.query(
    `SELECT TABLE_NAME AS tabla, COLUMN_NAME AS columna, EXTRA AS extra, GENERATION_EXPRESSION AS expresion
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN (?) AND EXTRA LIKE '%GENERATED%'
     ORDER BY TABLE_NAME, ORDINAL_POSITION`,
    [base, tablas]
  );
  return filas.map(f => `${f.tabla}.${f.columna} ${f.extra}: ${f.expresion}`);
};

// El motor y la colación de unas tablas: `columnas` no los ve
const motoresDe = async (conexion, base, tablas) => {
  const [filas] = await conexion.query(
    `SELECT TABLE_NAME AS tabla, ENGINE AS motor, TABLE_COLLATION AS colacion
     FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN (?) ORDER BY TABLE_NAME`,
    [base, tablas]
  );
  return filas.map(f => `${f.tabla} ${f.motor} ${f.colacion}`);
};

// El juego de caracteres y la colación de cada columna de texto (o enum) de unas tablas: `columnas` y `motoresDe` no los ven
const collationsDe = async (conexion, base, tablas) => {
  const [filas] = await conexion.query(
    `SELECT TABLE_NAME AS tabla, COLUMN_NAME AS columna, CHARACTER_SET_NAME AS juego, COLLATION_NAME AS colacion
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN (?) AND CHARACTER_SET_NAME IS NOT NULL
     ORDER BY TABLE_NAME, ORDINAL_POSITION`,
    [base, tablas]
  );
  return filas.map(f => `${f.tabla}.${f.columna} ${f.juego} ${f.colacion}`);
};

const contar = async (tabla) => {
  const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM \`${BASE_TEMPORAL}\`.\`${tabla}\``);
  return total;
};

before(async () => {
  if (process.env.RPAD_TESTS_DB_LOCAL !== '1' || !process.env.DB_ROOT_PASSWORD) {
    throw new Error('Este test necesita RPAD_TESTS_DB_LOCAL=1 y DB_ROOT_PASSWORD (base Docker local)');
  }
  root = await mysql.createConnection({
    host: process.env.DB_HOST, port: parseInt(process.env.DB_PORT), user: 'root',
    password: process.env.DB_ROOT_PASSWORD, multipleStatements: true
  });
  await root.query(`DROP DATABASE IF EXISTS \`${BASE_TEMPORAL}\``);
  await root.query(`CREATE DATABASE \`${BASE_TEMPORAL}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await root.query(`USE \`${BASE_TEMPORAL}\``);
  await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
});

after(async () => {
  await root?.query(`DROP DATABASE IF EXISTS \`${BASE_TEMPORAL}\``);
  await root?.end();
  await cerrarDb();
});

describe('database/schema.sql', () => {
  it('crea las mismas tablas y columnas que la base actual', async () => {
    // Única diferencia buscada: un usuario nuevo es lector por defecto
    const normalizar = (lista) => lista.map(c => c.startsWith('usuarios.rol ') ? c.replace(/default=\S+/, 'default=*') : c);
    const esperado = normalizar(await columnas(root, process.env.DB_NAME));
    const obtenido = normalizar(await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(obtenido, esperado);
  });

  it('el dataset tiene la columna que_se_solicita (TEXT NULL), justo después de observaciones', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(c => c.startsWith('datasets.'));
    const posicion = (columna) => lista.findIndex(c => c.startsWith(`datasets.${columna} `));
    assert.ok(lista.includes('datasets.que_se_solicita text null=YES default=NULL key='), lista.join('\n'));
    assert.equal(posicion('que_se_solicita'), posicion('observaciones') + 1, lista.join('\n'));
  });

  it('la nota digital tiene la columna anexo_pdf (MEDIUMBLOB NULL), justo después de pdf', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(c => c.startsWith('notas_digitales.'));
    const posicion = (columna) => lista.findIndex(c => c.startsWith(`notas_digitales.${columna} `));
    assert.ok(lista.includes('notas_digitales.anexo_pdf mediumblob null=YES default=NULL key='), lista.join('\n'));
    assert.equal(posicion('anexo_pdf'), posicion('pdf') + 1, lista.join('\n'));
  });

  it('crea un usuario nuevo con rol lector por defecto', async () => {
    const [[rol]] = await root.query(
      `SELECT COLUMN_DEFAULT AS defecto FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'rol'`,
      [BASE_TEMPORAL]
    );
    assert.equal(rol.defecto, "'lector'");
  });

  it('usuarios admite el rol superadmin, contraseña nula, cargo, vínculo, último ingreso y versión de sesión', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(c => c.startsWith('usuarios.'));
    for (const esperada of [
      "usuarios.rol enum('superadmin','admin','editor','colaborador','lector') null=NO default='lector' key=",
      'usuarios.password_hash varchar(255) null=YES default=NULL key=',
      'usuarios.cargo varchar(200) null=YES default=NULL key=',
      VINCULO,
      'usuarios.ultimo_ingreso timestamp null=YES default=NULL key=',
      'usuarios.sesion_version int(11) null=NO default=0 key=',
      // De quién depende y la casilla del mail diario (spec 2026-11-04-agenda-aviso-y-dependencia, 9)
      'usuarios.depende_de int(11) null=YES default=NULL key=MUL',
      'usuarios.eventos_por_mail tinyint(1) null=NO default=1 key='
    ]) {
      assert.ok(lista.includes(esperada), `falta: ${esperada}\n${lista.join('\n')}`);
    }
  });

  it('las tablas de links de acceso y de auditoría guardan solo el hash del token y el detalle como JSON', async () => {
    const lista = await columnas(root, BASE_TEMPORAL);
    assert.ok(lista.includes('usuarios_tokens.token_hash char(64) null=NO default=null key=UNI'), lista.join('\n'));
    assert.ok(lista.includes("usuarios_tokens.tipo enum('invitacion','recuperacion') null=NO default=null key="), lista.join('\n'));
    assert.ok(lista.some(c => c.startsWith('usuarios_auditoria.detalle longtext null=YES')), lista.join('\n'));
  });

  it('licencias y firmas por usuario (spec 2026-10-15-dias-habiles-licencias-auditoria, 11.1)', async () => {
    const lista = await columnas(root, BASE_TEMPORAL);
    for (const esperada of [
      'usuarios_licencias.usuario_id int(11) null=NO default=null key=MUL',
      'usuarios_licencias.desde date null=NO default=null key=',
      'usuarios_licencias.hasta date null=NO default=null key=',
      'usuarios_licencias.autorizado_id int(11) null=YES default=NULL key=MUL',
      'usuarios_licencias.autorizado_at datetime null=YES default=NULL key=',
      'usuarios_licencias.nota_autorizacion_id int(11) null=YES default=NULL key=',
      'usuarios_licencias.anulada tinyint(1) null=NO default=0 key=',
      'usuarios_firmas.usuario_id int(11) null=NO default=null key=PRI',
      'usuarios_firmas.nombre varchar(150) null=NO default=null key=',
      'usuarios_firmas.cargo varchar(200) null=NO default=null key=',
      'usuarios_firmas.imagen mediumblob null=YES default=NULL key=',
      'notas_digitales_config.firmante_usuario_id int(11) null=YES default=NULL key=',
      'notas_digitales.firmante_id int(11) null=YES default=NULL key=',
      'notas_digitales.presentada_por_id int(11) null=YES default=NULL key=',
      'notas_digitales_datasets.cuenta_desde date null=YES default=NULL key=',
      'usuarios_auditoria.aviso_retenido varchar(300) null=YES default=NULL key='
    ]) {
      assert.ok(lista.includes(esperada), `falta: ${esperada}\n${lista.filter(c => c.startsWith(esperada.split('.')[0])).join('\n')}`);
    }
    assert.ok(lista.some(c => c.startsWith("usuarios_auditoria.accion enum(") && c.includes("'licencia_cargada','licencia_editada','licencia_anulada'")),
      lista.filter(c => c.startsWith('usuarios_auditoria.accion')).join('\n'));
    // La nota de autorización (spec 7.2) es un tipo nuevo, sin gestión
    // (la entrega 3 suma 'auditoria' al final del ENUM; lo que fija este test, que existe 'autorizacion', sigue igual)
    assert.ok(lista.some(c => c.startsWith("notas_digitales.tipo enum('aviso','reiteracion','autorizacion'")),
      lista.filter(c => c.startsWith('notas_digitales.tipo')).join('\n'));
    assert.ok(lista.some(c => c.startsWith("notas_digitales.gestion enum('interna','externa') null=YES default=NULL")),
      lista.filter(c => c.startsWith('notas_digitales.gestion')).join('\n'));
  });

  it('editor y auditoría de cambios pendientes (spec 2026-10-15-dias-habiles-licencias-auditoria, 11.2)', async () => {
    const lista = await columnas(root, BASE_TEMPORAL);
    for (const esperada of [
      // El rol colaborador (spec 2026-10-24-notas-dgmit) se suma después de editor
      "usuarios.rol enum('superadmin','admin','editor','colaborador','lector') null=NO default='lector' key=",
      'cambios_pendientes.primer_recordatorio_at datetime null=YES default=NULL key=',
      'cambios_pendientes.revisado_como_respaldo tinyint(1) null=NO default=0 key=',
      'cambios_pendientes.aviso_sin_auditores_at datetime null=YES default=NULL key=',
      // El editor que audita con auditores disponibles (spec 2026-10-20-editor-sin-responsabilidad)
      'cambios_pendientes.revisado_sin_responsabilidad tinyint(1) null=NO default=0 key=',
      'notas_digitales_cambios.nota_id int(11) null=NO default=null key=PRI',
      'notas_digitales_cambios.cambio_id int(11) null=NO default=null key=PRI',
      "notas_digitales_cambios.seccion enum('nuevo','reiterado') null=NO default=null key=",
      "notas_digitales_config.para_auditoria varchar(500) null=NO default='mit@comodoro.gov.ar' key=",
      'notas_digitales_config.cc_auditoria varchar(500) null=YES default=NULL key='
    ]) {
      assert.ok(lista.includes(esperada), `falta: ${esperada}\n${lista.filter(c => c.startsWith(esperada.split('.')[0])).join('\n')}`);
    }
    assert.ok(lista.some(c => c.startsWith("notas_digitales.tipo enum('aviso','reiteracion','autorizacion','auditoria') null=NO")),
      lista.filter(c => c.startsWith('notas_digitales.tipo')).join('\n'));
    // El aviso a quien propone cuando no hay auditor disponible va justo después de la marca de respaldo
    const deCambios = lista.filter(c => c.startsWith('cambios_pendientes.'));
    const posicion = (columna) => deCambios.findIndex(c => c.startsWith(`cambios_pendientes.${columna} `));
    assert.equal(posicion('aviso_sin_auditores_at'), posicion('revisado_como_respaldo') + 1, deCambios.join('\n'));
    // La marca "sin responsabilidad por la auditoría" va al final: así el rollback y la migración de la entrega 3 la dejan
    // en su lugar
    assert.equal(posicion('revisado_sin_responsabilidad'), posicion('aviso_sin_auditores_at') + 1, deCambios.join('\n'));
  });

  it('fechas de los datasets: "Datos al", tipo de pedido, frecuencia en meses, historial y pedido congelado (spec 2026-10-17-fechas-datasets, 6)', async () => {
    const lista = await columnas(root, BASE_TEMPORAL);
    for (const esperada of [
      'frecuencias.meses smallint(6) null=YES default=NULL key=',
      'datasets.datos_al date null=YES default=NULL key=',
      "datasets.tipo_pedido enum('acumulado','foto','anio_anterior','ejercicio','edicion','relevamiento','eventual') null=YES default=NULL key=",
      'historial_actualizaciones.cambio_id int(11) null=YES default=NULL key=MUL',
      'historial_actualizaciones.vencimiento date null=YES default=NULL key=',
      'historial_actualizaciones.datos_al date null=YES default=NULL key=',
      'historial_actualizaciones.recibido_el date null=YES default=NULL key=',
      'historial_actualizaciones.proxima_nueva date null=YES default=NULL key=',
      'notas_digitales_datasets.datos_desde date null=YES default=NULL key=',
      'notas_digitales_datasets.datos_hasta date null=YES default=NULL key=',
      'notas_digitales_datasets.datos_solicitados varchar(255) null=YES default=NULL key='
    ]) {
      assert.ok(lista.includes(esperada), `falta: ${esperada}\n${lista.filter(c => c.startsWith(esperada.split('.')[0] + '.')).join('\n')}`);
    }
    // Cada columna nueva va justo después de la que corresponde
    const despuesDe = (tabla, columna, anterior) => {
      const deTabla = lista.filter(c => c.startsWith(`${tabla}.`));
      const posicion = (nombre) => deTabla.findIndex(c => c.startsWith(`${tabla}.${nombre} `));
      assert.equal(posicion(columna), posicion(anterior) + 1, deTabla.join('\n'));
    };
    despuesDe('frecuencias', 'meses', 'dias');
    despuesDe('datasets', 'datos_al', 'ultima_actualizacion');
    despuesDe('datasets', 'tipo_pedido', 'que_se_solicita');
  });

  // Spec 2026-10-20-requiere-nota-y-anexo-reiteracion, 1.1: va después de tipo_gestion y no entre que_se_solicita y
  // tipo_pedido, porque crearConEstructuraAnterior (más abajo) borra tipo_pedido y lo vuelve a poner AFTER que_se_solicita
  it('datasets tiene requiere_nota TINYINT(1) NULL después de tipo_gestion', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(c => c.startsWith('datasets.'));
    const posicion = (columna) => lista.findIndex(c => c.startsWith(`datasets.${columna} `));
    assert.ok(lista.includes('datasets.requiere_nota tinyint(1) null=YES default=NULL key='), lista.join('\n'));
    assert.equal(posicion('requiere_nota'), posicion('tipo_gestion') + 1, lista.join('\n'));
  });

  // Notas DGMIT (spec 2026-10-24-notas-dgmit, 1 y 4): el rol Colaborador y las tres tablas nuevas
  it('usuarios admite el rol colaborador (después de editor) y sigue con lector por defecto', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(c => c.startsWith('usuarios.rol '));
    assert.deepEqual(lista, ["usuarios.rol enum('superadmin','admin','editor','colaborador','lector') null=NO default='lector' key="]);
  });

  it('notas DGMIT: tres tablas con sus columnas, claves y FK (spec 2026-10-24-notas-dgmit, 4)', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(c => c.startsWith('notas_dgmit'));
    assert.deepEqual(lista, [
      'notas_dgmit.id int(11) null=NO default=null key=PRI',
      'notas_dgmit.numero varchar(40) null=NO default=null key=',
      "notas_dgmit.tipo enum('solicitud','reiteracion') null=NO default=null key=",
      'notas_dgmit.recibida date null=NO default=null key=MUL',
      'notas_dgmit.anulada tinyint(1) null=NO default=0 key=',
      'notas_dgmit.creado_por int(11) null=YES default=NULL key=MUL',
      'notas_dgmit.created_at timestamp null=YES default=current_timestamp() key=',
      'notas_dgmit.updated_at timestamp null=YES default=current_timestamp() key=',
      // La clave primaria es compuesta: una nota no repite un dataset
      'notas_dgmit_datasets.nota_id int(11) null=NO default=null key=PRI',
      'notas_dgmit_datasets.dataset_id int(11) null=NO default=null key=PRI',
      'notas_dgmit_historial.id int(11) null=NO default=null key=PRI',
      'notas_dgmit_historial.nota_id int(11) null=NO default=null key=MUL',
      "notas_dgmit_historial.accion enum('correccion','anulacion') null=NO default=null key=",
      'notas_dgmit_historial.motivo varchar(500) null=NO default=null key=',
      'notas_dgmit_historial.anteriores longtext null=YES default=NULL key=',
      'notas_dgmit_historial.usuario_id int(11) null=YES default=NULL key=MUL',
      'notas_dgmit_historial.created_at timestamp null=YES default=current_timestamp() key='
    ]);
    const [[{ clave }]] = await root.query(
      `SELECT GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS clave FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'notas_dgmit_datasets' AND INDEX_NAME = 'PRIMARY'`,
      [BASE_TEMPORAL]
    );
    assert.equal(clave, 'nota_id,dataset_id');
    // Borrar la nota o el dataset borra el vínculo; borrar a la persona deja la nota (y su historial) sin autor
    assert.deepEqual(await clavesAjenasDgmit(root, BASE_TEMPORAL), [
      'notas_dgmit.creado_por -> usuarios.id (fk_notas_dgmit_creado_por) borrado=SET NULL',
      'notas_dgmit_datasets.dataset_id -> datasets.id (fk_notas_dgmit_datasets_dataset) borrado=CASCADE',
      'notas_dgmit_datasets.nota_id -> notas_dgmit.id (fk_notas_dgmit_datasets_nota) borrado=CASCADE',
      'notas_dgmit_historial.nota_id -> notas_dgmit.id (fk_notas_dgmit_historial_nota) borrado=CASCADE',
      'notas_dgmit_historial.usuario_id -> usuarios.id (fk_notas_dgmit_historial_usuario) borrado=SET NULL'
    ]);
  });

  it('métricas: la foto anual y los «Recibido el» importados, con sus columnas, claves y FK (spec 2026-10-24-metricas-y-reportes, 3 y 4)', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(c => TABLAS_METRICAS.some(tabla => c.startsWith(`${tabla}.`)));
    assert.deepEqual(lista, [
      // Un «Recibido el» importado por cambio aprobado: la clave es el cambio
      'actualizaciones_recibido.cambio_id int(11) null=NO default=null key=PRI',
      'actualizaciones_recibido.recibido_el date null=YES default=NULL key=',
      "actualizaciones_recibido.origen_datos enum('area','fuente_publica') null=YES default=NULL key=",
      'actualizaciones_recibido.created_at timestamp null=YES default=current_timestamp() key=',
      // Una foto por año, al 31/12 de ese año; datos es el JSON de la foto
      'metricas_fotos.anio smallint(6) null=NO default=null key=PRI',
      'metricas_fotos.al date null=NO default=null key=',
      'metricas_fotos.datos longtext null=NO default=null key=',
      'metricas_fotos.created_at timestamp null=YES default=current_timestamp() key='
    ]);
    // Borrar el cambio pendiente borra su «Recibido el» importado
    assert.deepEqual(await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_METRICAS), [
      'actualizaciones_recibido.cambio_id -> cambios_pendientes.id (fk_actualizaciones_recibido_cambio) borrado=CASCADE'
    ]);
    assert.deepEqual(await indicesDe(root, BASE_TEMPORAL, TABLAS_METRICAS), [
      'actualizaciones_recibido.PRIMARY (cambio_id) repetible=0',
      'metricas_fotos.PRIMARY (anio) repetible=0'
    ]);
  });

  it('feriados: los que no son los 9 fijos y los años en que uno que se repite no rige, con sus columnas, claves y FK (spec 2026-10-26-feriados, 1)', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(c => TABLAS_FERIADOS.some(tabla => c.startsWith(`${tabla}.`)));
    assert.deepEqual(lista, [
      'feriados.id int(11) null=NO default=null key=PRI',
      // En uno que se repite, la fecha de su primer año
      'feriados.fecha date null=NO default=null key=MUL',
      'feriados.nombre varchar(150) null=NO default=null key=',
      "feriados.tipo enum('nacional','provincial','municipal','no_laborable') null=NO default=null key=",
      // La fecha original de un trasladable
      'feriados.trasladado_de date null=YES default=NULL key=',
      'feriados.se_repite tinyint(1) null=NO default=0 key=',
      // En uno que se repite, el último año en que rige (NULL: sigue)
      'feriados.hasta_anio smallint(6) null=YES default=NULL key=',
      'feriados.activo tinyint(1) null=NO default=1 key=',
      'feriados.creado_por int(11) null=YES default=NULL key=MUL',
      'feriados.created_at timestamp null=YES default=current_timestamp() key=',
      'feriados.updated_at timestamp null=YES default=current_timestamp() key=',
      // Un año por feriado: la clave es compuesta
      'feriados_no_rige.feriado_id int(11) null=NO default=null key=PRI',
      'feriados_no_rige.anio smallint(6) null=NO default=null key=PRI'
    ]);
    // Borrar el feriado borra sus años que no rigen; borrar a la persona deja el feriado sin autor
    assert.deepEqual(await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_FERIADOS), [
      'feriados.creado_por -> usuarios.id (fk_feriados_creado_por) borrado=SET NULL',
      'feriados_no_rige.feriado_id -> feriados.id (fk_feriados_no_rige_feriado) borrado=CASCADE'
    ]);
    // Sin índice único en la fecha: el mismo día puede tener dos feriados
    assert.deepEqual(await indicesDe(root, BASE_TEMPORAL, TABLAS_FERIADOS), [
      'feriados.fk_feriados_creado_por (creado_por) repetible=1',
      'feriados.idx_feriados_fecha (fecha) repetible=1',
      'feriados.PRIMARY (id) repetible=0',
      'feriados_no_rige.PRIMARY (feriado_id,anio) repetible=0'
    ]);
  });

  it('Mi espacio: seis tablas con sus columnas, claves y FK (spec 2026-10-26-mi-espacio-licencias-y-horas, 5)', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(c => TABLAS_MI_ESPACIO.some(tabla => c.startsWith(`${tabla}.`)));
    assert.deepEqual(lista, [
      // Los días de vacaciones y los estudios de cada persona, por año
      'mi_espacio_anios.usuario_id int(11) null=NO default=null key=PRI',
      'mi_espacio_anios.anio smallint(6) null=NO default=null key=PRI',
      'mi_espacio_anios.dias_vacaciones tinyint(4) null=NO default=null key=',
      "mi_espacio_anios.estudios enum('universitario','secundario') null=YES default=NULL key=",
      // Las horas de franquicia de ese año (spec 2026-12-18-planta-transitoria): NULL es 42
      'mi_espacio_anios.horas_franquicia tinyint(4) null=YES default=NULL key=',
      'mi_espacio_anios.created_at timestamp null=YES default=current_timestamp() key=',
      'mi_espacio_anios.updated_at timestamp null=YES default=current_timestamp() key=',
      // El día en que se cargó el saldo inicial: uno por persona
      'mi_espacio_arranque.usuario_id int(11) null=NO default=null key=PRI',
      'mi_espacio_arranque.fecha date null=NO default=null key=',
      'mi_espacio_arranque.created_at timestamp null=YES default=current_timestamp() key=',
      // Los emails de vencimiento enviados: uno por persona y por cosa
      'mi_espacio_avisos.usuario_id int(11) null=NO default=null key=PRI',
      'mi_espacio_avisos.clave varchar(40) null=NO default=null key=PRI',
      'mi_espacio_avisos.enviado_at datetime null=NO default=null key=',
      'mi_espacio_horas_extras.id int(11) null=NO default=null key=PRI',
      'mi_espacio_horas_extras.usuario_id int(11) null=NO default=null key=MUL',
      'mi_espacio_horas_extras.fecha date null=NO default=null key=',
      'mi_espacio_horas_extras.desde time null=NO default=null key=',
      'mi_espacio_horas_extras.hasta time null=NO default=null key=',
      'mi_espacio_horas_extras.nota varchar(200) null=YES default=NULL key=',
      'mi_espacio_horas_extras.activo tinyint(1) null=NO default=1 key=',
      'mi_espacio_horas_extras.created_at timestamp null=YES default=current_timestamp() key=',
      'mi_espacio_horas_extras.updated_at timestamp null=YES default=current_timestamp() key=',
      'mi_espacio_licencias.id int(11) null=NO default=null key=PRI',
      'mi_espacio_licencias.usuario_id int(11) null=NO default=null key=MUL',
      // Con 'restituidos' (spec 2026-10-31-mi-espacio-dias-restituidos, 6) y 'maternidad' (spec
      // 2026-12-18-mi-espacio-licencia-maternidad, 11.1) al final
      TIPO_DE_LICENCIA,
      // Iguales en lo de un día
      'mi_espacio_licencias.desde date null=NO default=null key=',
      'mi_espacio_licencias.hasta date null=NO default=null key=',
      // Solo en la franquicia, las horas a favor y el uso autorizado
      'mi_espacio_licencias.horas decimal(3,1) null=YES default=NULL key=',
      // La parte de horas que sale de las horas acumuladas de contrato (spec 2026-11-03-mi-espacio-horas-acumuladas, 6)
      'mi_espacio_licencias.horas_acumuladas decimal(3,1) null=YES default=NULL key=',
      // El mes de las horas extras de un franco, 'AAAA-MM' (spec 2026-12-14-mi-espacio-franco-plazo, 5)
      'mi_espacio_licencias.mes_horas char(7) null=YES default=NULL key=',
      // La fecha probable de parto de una licencia por maternidad (spec 2026-12-18-mi-espacio-licencia-maternidad, 3.2)
      'mi_espacio_licencias.fecha_parto date null=YES default=NULL key=',
      // «Mostrar a mis compañeros»
      'mi_espacio_licencias.mostrar tinyint(1) null=NO default=1 key=',
      'mi_espacio_licencias.nota varchar(200) null=YES default=NULL key=',
      // El paso a Configuración → Licencias: la licencia de allá, si la creó o se unió a una que ya estaba, y por qué no pasó
      'mi_espacio_licencias.licencia_oficial_id int(11) null=YES default=NULL key=MUL',
      "mi_espacio_licencias.oficial enum('creada','unida') null=YES default=NULL key=",
      'mi_espacio_licencias.sin_pasar varchar(200) null=YES default=NULL key=',
      'mi_espacio_licencias.activo tinyint(1) null=NO default=1 key=',
      'mi_espacio_licencias.created_at timestamp null=YES default=current_timestamp() key=',
      'mi_espacio_licencias.updated_at timestamp null=YES default=current_timestamp() key=',
      // El saldo inicial, una fila por concepto (en vacaciones, el año de la licencia; en el resto, el del arranque)
      'mi_espacio_saldos.usuario_id int(11) null=NO default=null key=PRI',
      "mi_espacio_saldos.concepto enum('vacaciones','franquicias','estudios','medica','familiar','horas_no_utilizadas') null=NO default=null key=PRI",
      'mi_espacio_saldos.anio smallint(6) null=NO default=null key=PRI',
      'mi_espacio_saldos.cantidad decimal(5,1) null=NO default=0.0 key=',
      'mi_espacio_saldos.updated_at timestamp null=YES default=current_timestamp() key='
    ]);
    // Borrar a la persona borra lo suyo; borrar la licencia de Configuración deja la de Mi espacio sin el vínculo
    assert.deepEqual(await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO), [
      'mi_espacio_anios.usuario_id -> usuarios.id (fk_mi_espacio_anios_usuario) borrado=CASCADE',
      'mi_espacio_arranque.usuario_id -> usuarios.id (fk_mi_espacio_arranque_usuario) borrado=CASCADE',
      'mi_espacio_avisos.usuario_id -> usuarios.id (fk_mi_espacio_avisos_usuario) borrado=CASCADE',
      'mi_espacio_horas_extras.usuario_id -> usuarios.id (fk_mi_espacio_horas_extras_usuario) borrado=CASCADE',
      'mi_espacio_licencias.licencia_oficial_id -> usuarios_licencias.id (fk_mi_espacio_licencias_oficial) borrado=SET NULL',
      'mi_espacio_licencias.usuario_id -> usuarios.id (fk_mi_espacio_licencias_usuario) borrado=CASCADE',
      'mi_espacio_saldos.usuario_id -> usuarios.id (fk_mi_espacio_saldos_usuario) borrado=CASCADE'
    ]);
    assert.deepEqual(await indicesDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO), [
      'mi_espacio_anios.PRIMARY (usuario_id,anio) repetible=0',
      'mi_espacio_arranque.PRIMARY (usuario_id) repetible=0',
      'mi_espacio_avisos.PRIMARY (usuario_id,clave) repetible=0',
      'mi_espacio_horas_extras.idx_mi_espacio_horas_usuario (usuario_id,fecha) repetible=1',
      'mi_espacio_horas_extras.PRIMARY (id) repetible=0',
      'mi_espacio_licencias.fk_mi_espacio_licencias_oficial (licencia_oficial_id) repetible=1',
      'mi_espacio_licencias.idx_mi_espacio_licencias_usuario (usuario_id,desde,hasta) repetible=1',
      'mi_espacio_licencias.PRIMARY (id) repetible=0',
      'mi_espacio_saldos.PRIMARY (usuario_id,concepto,anio) repetible=0'
    ]);
    assert.deepEqual(await motoresDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO),
      [...TABLAS_MI_ESPACIO].sort().map(tabla => `${tabla} InnoDB utf8mb4_unicode_ci`));
  });

  it('la agenda de Mi espacio: cinco tablas con sus columnas, claves y FK (spec 2026-10-26-mi-espacio-agenda, 3, y 2026-10-29-mi-espacio-evento-publico, 6.1)', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(c => TABLAS_MI_ESPACIO_AGENDA.some(tabla => c.startsWith(`${tabla}.`)));
    assert.deepEqual(lista, [
      // El evento: personal o compartido (con personas elegidas o con toda la administración), en hora argentina
      'mi_espacio_eventos.id int(11) null=NO default=null key=PRI',
      // Si se borrara a quien lo creó, el evento queda sin autor
      'mi_espacio_eventos.creado_por int(11) null=YES default=NULL key=MUL',
      'mi_espacio_eventos.titulo varchar(150) null=NO default=null key=',
      'mi_espacio_eventos.detalle text null=YES default=NULL key=',
      'mi_espacio_eventos.fecha date null=NO default=null key=MUL',
      'mi_espacio_eventos.desde time null=NO default=null key=',
      // La hora de fin es opcional
      'mi_espacio_eventos.hasta time null=YES default=NULL key=',
      'mi_espacio_eventos.compartido tinyint(1) null=NO default=0 key=',
      // «Todos» es una marca, no una lista: alguien de administración que se suma después también lo ve
      'mi_espacio_eventos.para_todos tinyint(1) null=NO default=0 key=',
      // El evento Personal (Público): se guarda con compartido y para_todos en 0. «Todos» (publico_todos) es también una marca, y
      // el texto que ven los demás es opcional en la base (lo exige la API en un Público). Un evento de antes queda como estaba
      'mi_espacio_eventos.publico tinyint(1) null=NO default=0 key=',
      'mi_espacio_eventos.publico_todos tinyint(1) null=NO default=0 key=',
      'mi_espacio_eventos.texto_publico varchar(60) null=YES default=NULL key=',
      // Cuándo quedó Público con esa fecha (spec 2026-11-04-agenda-aviso-y-dependencia, 5.4): NULL, los de antes
      'mi_espacio_eventos.publicado_at datetime null=YES default=NULL key=',
      // El aviso por mail a la cadena (spec 2026-11-27-evento-mail-optativo, 9): 0 en un Público que quien lo cargó no avisa por mail
      // a quienes están más arriba; los de antes y lo que guarda el código anterior, 1
      'mi_espacio_eventos.aviso_por_mail tinyint(1) null=NO default=1 key=',
      // De entrada, «2 horas antes»
      "mi_espacio_eventos.recordatorio enum('ninguno','1h','2h','dia_anterior') null=NO default='2h' key=",
      'mi_espacio_eventos.activo tinyint(1) null=NO default=1 key=',
      'mi_espacio_eventos.created_at timestamp null=YES default=current_timestamp() key=',
      'mi_espacio_eventos.updated_at timestamp null=YES default=current_timestamp() key=',
      // Una sola fila, con la última corrida de los recordatorios, para Correos → Estado
      'mi_espacio_eventos_corridas.id tinyint(4) null=NO default=null key=PRI',
      'mi_espacio_eventos_corridas.inicio_at datetime null=YES default=NULL key=',
      'mi_espacio_eventos_corridas.fin_at datetime null=YES default=NULL key=',
      'mi_espacio_eventos_corridas.resultado varchar(1000) null=YES default=NULL key=',
      'mi_espacio_eventos_corridas.con_errores tinyint(1) null=NO default=0 key=',
      // Qué email salió a quién y para qué momento del evento
      'mi_espacio_evento_envios.id int(11) null=NO default=null key=PRI',
      'mi_espacio_evento_envios.evento_id int(11) null=NO default=null key=MUL',
      'mi_espacio_evento_envios.usuario_id int(11) null=NO default=null key=MUL',
      "mi_espacio_evento_envios.tipo enum('recordatorio','invitacion','cambio','cancelacion') null=NO default=null key=",
      'mi_espacio_evento_envios.para datetime null=NO default=null key=',
      // NULL mientras el recordatorio está reservado
      'mi_espacio_evento_envios.enviado_at datetime null=YES default=NULL key=',
      'mi_espacio_evento_envios.success tinyint(1) null=NO default=0 key=',
      // 1 en los recordatorios y NULL en el resto: la clave única vale solo para los recordatorios
      'mi_espacio_evento_envios.recordatorio_unico tinyint(1) null=YES default=NULL key=',
      // Con quién se compartió, y si esa persona apagó su recordatorio
      'mi_espacio_evento_personas.evento_id int(11) null=NO default=null key=PRI',
      'mi_espacio_evento_personas.usuario_id int(11) null=NO default=null key=PRI',
      'mi_espacio_evento_personas.sin_recordatorio tinyint(1) null=NO default=0 key=',
      // A quién se le muestra un Público con personas elegidas: sin sin_recordatorio, porque a nadie más le llega uno
      'mi_espacio_evento_vistas.evento_id int(11) null=NO default=null key=PRI',
      'mi_espacio_evento_vistas.usuario_id int(11) null=NO default=null key=PRI'
    ]);
    // La columna generada se guarda (STORED): se calcula al escribir la fila, no en cada lectura
    assert.deepEqual((await generadasDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_AGENDA)).map(c => c.split(':')[0]),
      ['mi_espacio_evento_envios.recordatorio_unico STORED GENERATED']);
    // Borrar el evento borra sus personas, sus envíos y a quién se mostraba; borrar a una persona borra su lugar, sus envíos y
    // lo que se le mostraba, y deja sin autor los eventos que creó
    assert.deepEqual(await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_AGENDA), [
      'mi_espacio_eventos.creado_por -> usuarios.id (fk_mi_espacio_eventos_creado_por) borrado=SET NULL',
      'mi_espacio_evento_envios.evento_id -> mi_espacio_eventos.id (fk_mi_espacio_evento_envios_evento) borrado=CASCADE',
      'mi_espacio_evento_envios.usuario_id -> usuarios.id (fk_mi_espacio_evento_envios_usuario) borrado=CASCADE',
      'mi_espacio_evento_personas.evento_id -> mi_espacio_eventos.id (fk_mi_espacio_evento_personas_evento) borrado=CASCADE',
      'mi_espacio_evento_personas.usuario_id -> usuarios.id (fk_mi_espacio_evento_personas_usuario) borrado=CASCADE',
      'mi_espacio_evento_vistas.evento_id -> mi_espacio_eventos.id (fk_mi_espacio_evento_vistas_evento) borrado=CASCADE',
      'mi_espacio_evento_vistas.usuario_id -> usuarios.id (fk_mi_espacio_evento_vistas_usuario) borrado=CASCADE'
    ]);
    assert.deepEqual(await indicesDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_AGENDA), [
      'mi_espacio_eventos.fk_mi_espacio_eventos_creado_por (creado_por) repetible=1',
      'mi_espacio_eventos.idx_mi_espacio_eventos_fecha (fecha,activo) repetible=1',
      'mi_espacio_eventos.PRIMARY (id) repetible=0',
      'mi_espacio_eventos_corridas.PRIMARY (id) repetible=0',
      'mi_espacio_evento_envios.fk_mi_espacio_evento_envios_usuario (usuario_id) repetible=1',
      'mi_espacio_evento_envios.PRIMARY (id) repetible=0',
      // Un recordatorio no se repite: la misma persona, el mismo evento y el mismo momento
      'mi_espacio_evento_envios.uq_mi_espacio_evento_envios_recordatorio (evento_id,usuario_id,para,recordatorio_unico) repetible=0',
      'mi_espacio_evento_personas.fk_mi_espacio_evento_personas_usuario (usuario_id) repetible=1',
      'mi_espacio_evento_personas.PRIMARY (evento_id,usuario_id) repetible=0',
      // Una persona, una sola vez por Público. La clave primaria es también el índice de la FK del evento
      'mi_espacio_evento_vistas.fk_mi_espacio_evento_vistas_usuario (usuario_id) repetible=1',
      'mi_espacio_evento_vistas.PRIMARY (evento_id,usuario_id) repetible=0'
    ]);
    // En el orden de la base, que no distingue mayúsculas: «eventos» va antes que «evento_» (la S antes del guion bajo)
    assert.deepEqual(await motoresDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_AGENDA),
      ['mi_espacio_eventos', 'mi_espacio_eventos_corridas', 'mi_espacio_evento_envios', 'mi_espacio_evento_personas', 'mi_espacio_evento_vistas']
        .map(tabla => `${tabla} InnoDB utf8mb4_unicode_ci`));
  });

  it('la planilla de contrato de Mi espacio: mi_espacio_salidas con sus columnas, la clave única y la FK (spec 2026-10-27-mi-espacio-horas, 6)', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(c => TABLAS_MI_ESPACIO_HORAS.some(tabla => c.startsWith(`${tabla}.`)));
    assert.deepEqual(lista, [
      'mi_espacio_salidas.id int(11) null=NO default=null key=PRI',
      // El primer campo de la clave única de dos: un mismo valor se repite (otro día)
      'mi_espacio_salidas.usuario_id int(11) null=NO default=null key=MUL',
      'mi_espacio_salidas.fecha date null=NO default=null key=',
      // Opcional en un día hábil; obligatoria en uno que no lo es (lo valida la API)
      'mi_espacio_salidas.entrada time null=YES default=NULL key=',
      'mi_espacio_salidas.salida time null=NO default=null key=',
      'mi_espacio_salidas.nota varchar(200) null=YES default=NULL key=',
      // El tilde «Sumar a {mes anterior}» (spec 2026-10-30-mi-espacio-horas-mes-anterior, 8): 1 si las horas del día suman al
      // mes anterior al de su fecha
      'mi_espacio_salidas.al_mes_anterior tinyint(1) null=NO default=0 key=',
      'mi_espacio_salidas.activo tinyint(1) null=NO default=1 key=',
      'mi_espacio_salidas.created_at timestamp null=NO default=current_timestamp() key=',
      'mi_espacio_salidas.updated_at timestamp null=NO default=current_timestamp() key='
    ]);
    // Borrar a la persona borra sus salidas (los usuarios no se borran: se desactivan)
    assert.deepEqual(await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_HORAS), [
      'mi_espacio_salidas.usuario_id -> usuarios.id (fk_mi_espacio_salidas_usuario) borrado=CASCADE'
    ]);
    // Una fila por persona y día: el guardado es un INSERT … ON DUPLICATE KEY UPDATE. La clave única es también el índice de
    // la FK
    assert.deepEqual(await indicesDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_HORAS), [
      'mi_espacio_salidas.PRIMARY (id) repetible=0',
      'mi_espacio_salidas.uq_mi_espacio_salidas_dia (usuario_id,fecha) repetible=0'
    ]);
    assert.deepEqual(await motoresDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_HORAS), ['mi_espacio_salidas InnoDB utf8mb4_unicode_ci']);
    // Sin columnas generadas
    assert.deepEqual(await generadasDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_HORAS), []);
  });

  it('los días restituidos de Mi espacio: los pedidos y la foto, con sus columnas, la clave única y las FK (spec 2026-10-31-mi-espacio-dias-restituidos, 6)', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(esDeLosDiasRestituidos);
    assert.deepEqual(lista, [
      // Los pedidos: uno por grupo que se pidió (en A, la carga de los días restituidos; en B, la restitución a la licencia)
      'mi_espacio_restituciones.id int(11) null=NO default=null key=PRI',
      'mi_espacio_restituciones.usuario_id int(11) null=NO default=null key=MUL',
      // Las vacaciones de las que salen los días o, en la recursión, la carga de días restituidos
      'mi_espacio_restituciones.licencia_id int(11) null=NO default=null key=MUL',
      // La licencia de origen
      'mi_espacio_restituciones.anio smallint(6) null=NO default=null key=',
      "mi_espacio_restituciones.caso enum('tomar','restituir') null=NO default=null key=",
      'mi_espacio_restituciones.dias smallint(6) null=NO default=null key=',
      // Del que sale el plazo
      'mi_espacio_restituciones.primer_asueto date null=NO default=null key=',
      'mi_espacio_restituciones.tanda smallint(6) null=NO default=null key=',
      // El día del pedido: la fecha de la nota B y la habilitación de sus días
      'mi_espacio_restituciones.fecha date null=NO default=null key=',
      // En A, la carga «Días restituidos»; en B, NULL
      'mi_espacio_restituciones.carga_id int(11) null=YES default=NULL key=MUL',
      'mi_espacio_restituciones.activo tinyint(1) null=NO default=1 key=',
      'mi_espacio_restituciones.created_at timestamp null=YES default=current_timestamp() key=',
      'mi_espacio_restituciones.updated_at timestamp null=YES default=current_timestamp() key=',
      // La foto: un día de una carga que un feriado cargado después dejó de hacer hábil
      'mi_espacio_restituibles.id int(11) null=NO default=null key=PRI',
      // El primer campo de la clave única de dos: un mismo valor se repite (otro día de la misma carga)
      'mi_espacio_restituibles.licencia_id int(11) null=NO default=null key=MUL',
      'mi_espacio_restituibles.feriado_id int(11) null=NO default=null key=MUL',
      'mi_espacio_restituibles.fecha date null=NO default=null key=',
      // NULL mientras ningún pedido la selló
      'mi_espacio_restituibles.tanda smallint(6) null=YES default=NULL key=',
      // NULL mientras no se pidió
      'mi_espacio_restituibles.restitucion_id int(11) null=YES default=NULL key=MUL',
      'mi_espacio_restituibles.created_at timestamp null=YES default=current_timestamp() key='
    ]);
    // Borrar a la persona o la carga borra sus pedidos y su foto; borrar la carga de días restituidos deja su pedido sin ella;
    // borrar el feriado borra su foto; borrar el pedido deja la foto sin pedir
    assert.deepEqual(await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_RESTITUCIONES), [
      'mi_espacio_restituciones.carga_id -> mi_espacio_licencias.id (fk_mi_espacio_restituciones_carga) borrado=SET NULL',
      'mi_espacio_restituciones.licencia_id -> mi_espacio_licencias.id (fk_mi_espacio_restituciones_licencia) borrado=CASCADE',
      'mi_espacio_restituciones.usuario_id -> usuarios.id (fk_mi_espacio_restituciones_usuario) borrado=CASCADE',
      'mi_espacio_restituibles.feriado_id -> feriados.id (fk_mi_espacio_restituibles_feriado) borrado=CASCADE',
      'mi_espacio_restituibles.licencia_id -> mi_espacio_licencias.id (fk_mi_espacio_restituibles_licencia) borrado=CASCADE',
      'mi_espacio_restituibles.restitucion_id -> mi_espacio_restituciones.id (fk_mi_espacio_restituibles_restitucion) borrado=SET NULL'
    ]);
    // Un día, una sola vez por carga: la foto se saca con INSERT IGNORE. La clave única es también el índice de la FK de la
    // carga, y el de los pedidos de una persona, el de la FK de usuario_id
    assert.deepEqual(await indicesDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_RESTITUCIONES), [
      'mi_espacio_restituciones.fk_mi_espacio_restituciones_carga (carga_id) repetible=1',
      'mi_espacio_restituciones.fk_mi_espacio_restituciones_licencia (licencia_id) repetible=1',
      'mi_espacio_restituciones.idx_mi_espacio_restituciones_usuario (usuario_id,activo) repetible=1',
      'mi_espacio_restituciones.PRIMARY (id) repetible=0',
      'mi_espacio_restituibles.fk_mi_espacio_restituibles_feriado (feriado_id) repetible=1',
      'mi_espacio_restituibles.fk_mi_espacio_restituibles_restitucion (restitucion_id) repetible=1',
      'mi_espacio_restituibles.PRIMARY (id) repetible=0',
      'mi_espacio_restituibles.uq_mi_espacio_restituibles_dia (licencia_id,fecha) repetible=0'
    ]);
    assert.deepEqual(await motoresDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_RESTITUCIONES),
      TABLAS_MI_ESPACIO_RESTITUCIONES.map(tabla => `${tabla} InnoDB utf8mb4_unicode_ci`));
    // Sin columnas generadas
    assert.deepEqual(await generadasDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_RESTITUCIONES), []);
  });

  it('El dato de la quincena: tres tablas con sus columnas, claves y FK (spec 2026-11-07-dato-quincena, 8)', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(c => TABLAS_DATO_QUINCENA.some(tabla => c.startsWith(`${tabla}.`)));
    assert.deepEqual(lista, [
      // Los adjuntos: uno por edición y campo, con sus bytes tal como llegaron
      'dato_quincena_adjuntos.id int(11) null=NO default=null key=PRI',
      // El primer campo de la clave única de dos: un mismo valor se repite (otro adjunto de la misma edición)
      'dato_quincena_adjuntos.edicion_id int(11) null=NO default=null key=MUL',
      // La infografía editable (SVG), con el correo (spec 2026-11-12-dato-quincena-correo, 7), al final: los valores de antes no cambian
      CAMPO_DEL_ADJUNTO,
      'dato_quincena_adjuntos.nombre varchar(255) null=NO default=null key=',
      'dato_quincena_adjuntos.mime varchar(30) null=NO default=null key=',
      'dato_quincena_adjuntos.bytes int(10) unsigned null=NO default=null key=',
      'dato_quincena_adjuntos.sha256 char(64) null=NO default=null key=',
      'dato_quincena_adjuntos.contenido mediumblob null=NO default=null key=',
      // Las ediciones: una por clave, con metadata tal como llegó, la huella del paquete y la llegada
      'dato_quincena_ediciones.id int(11) null=NO default=null key=PRI',
      'dato_quincena_ediciones.clave varchar(80) null=NO default=null key=UNI',
      "dato_quincena_ediciones.tipo enum('regular','piloto') null=NO default=null key=",
      'dato_quincena_ediciones.fecha_edicion date null=NO default=null key=MUL',
      // Solo en un piloto
      'dato_quincena_ediciones.referencia_piloto varchar(20) null=YES default=NULL key=',
      'dato_quincena_ediciones.titulo varchar(200) null=NO default=null key=',
      'dato_quincena_ediciones.metadata longtext null=NO default=null key=',
      'dato_quincena_ediciones.huella char(64) null=NO default=null key=',
      'dato_quincena_ediciones.recibida_at timestamp null=NO default=current_timestamp() key=',
      // Las propuestas de cada edición, en su orden: lo que lee la lista (el resto está en metadata)
      'dato_quincena_propuestas.id int(11) null=NO default=null key=PRI',
      'dato_quincena_propuestas.edicion_id int(11) null=NO default=null key=MUL',
      'dato_quincena_propuestas.orden tinyint(3) unsigned null=NO default=null key=',
      'dato_quincena_propuestas.titulo varchar(200) null=NO default=null key=',
      'dato_quincena_propuestas.cifra_clave varchar(1000) null=NO default=null key=',
      // 1 en la que lleva la etiqueta
      'dato_quincena_propuestas.principal tinyint(1) null=NO default=0 key=',
      // El rpad_id si existe en datasets; NULL si no
      'dato_quincena_propuestas.dataset_id int(11) null=YES default=NULL key=MUL',
      'dato_quincena_propuestas.dataset_nombre varchar(200) null=NO default=null key='
    ]);
    // La clave, la huella y el sha256 en ASCII binario: se comparan byte a byte, sin igualar mayúsculas y minúsculas; metadata en
    // utf8mb4_bin, tal como llegó. Lo demás, con la colación de la tabla
    assert.deepEqual(await collationsDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA), [
      'dato_quincena_adjuntos.campo utf8mb4 utf8mb4_unicode_ci',
      'dato_quincena_adjuntos.nombre utf8mb4 utf8mb4_unicode_ci',
      'dato_quincena_adjuntos.mime utf8mb4 utf8mb4_unicode_ci',
      'dato_quincena_adjuntos.sha256 ascii ascii_bin',
      'dato_quincena_ediciones.clave ascii ascii_bin',
      'dato_quincena_ediciones.tipo utf8mb4 utf8mb4_unicode_ci',
      'dato_quincena_ediciones.referencia_piloto utf8mb4 utf8mb4_unicode_ci',
      'dato_quincena_ediciones.titulo utf8mb4 utf8mb4_unicode_ci',
      'dato_quincena_ediciones.metadata utf8mb4 utf8mb4_bin',
      'dato_quincena_ediciones.huella ascii ascii_bin',
      'dato_quincena_propuestas.titulo utf8mb4 utf8mb4_unicode_ci',
      'dato_quincena_propuestas.cifra_clave utf8mb4 utf8mb4_unicode_ci',
      'dato_quincena_propuestas.dataset_nombre utf8mb4 utf8mb4_unicode_ci'
    ]);
    // Borrar una edición (SQL a mano: el RPAD no las borra) borra sus propuestas y sus adjuntos; borrar el dataset deja la propuesta
    // sin el vínculo, con su nombre
    assert.deepEqual(await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA), [
      'dato_quincena_adjuntos.edicion_id -> dato_quincena_ediciones.id (fk_dato_quincena_adjunto_edicion) borrado=CASCADE',
      'dato_quincena_propuestas.dataset_id -> datasets.id (fk_dato_quincena_propuesta_dataset) borrado=SET NULL',
      'dato_quincena_propuestas.edicion_id -> dato_quincena_ediciones.id (fk_dato_quincena_propuesta_edicion) borrado=CASCADE'
    ]);
    // Las claves únicas son también los índices de las FK de edicion_id
    assert.deepEqual(await indicesDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA), [
      'dato_quincena_adjuntos.PRIMARY (id) repetible=0',
      'dato_quincena_adjuntos.uq_dato_quincena_adjunto (edicion_id,campo) repetible=0',
      'dato_quincena_ediciones.idx_dato_quincena_fecha (fecha_edicion,id) repetible=1',
      'dato_quincena_ediciones.PRIMARY (id) repetible=0',
      'dato_quincena_ediciones.uq_dato_quincena_clave (clave) repetible=0',
      'dato_quincena_propuestas.idx_dato_quincena_dataset (dataset_id) repetible=1',
      'dato_quincena_propuestas.PRIMARY (id) repetible=0',
      'dato_quincena_propuestas.uq_dato_quincena_orden (edicion_id,orden) repetible=0'
    ]);
    assert.deepEqual(await motoresDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA),
      [...TABLAS_DATO_QUINCENA].sort().map(tabla => `${tabla} InnoDB utf8mb4_unicode_ci`));
    // Sin columnas generadas
    assert.deepEqual(await generadasDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA), []);
  });

  // information_schema ordena los nombres sin distinguir mayúsculas: dato_quincena_correos va antes que dato_quincena_correo_config
  // ('S' antes que '_'), y un índice idx_ antes que PRIMARY
  it('El correo del dato de la quincena: cuatro tablas con sus columnas, claves y FK (spec 2026-11-12-dato-quincena-correo, 7)', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(esDelCorreoDelDatoQuincena);
    assert.deepEqual(lista, [
      // El correo de cada edición con envío: una fila por edición, con su estado y, si no se envió, el motivo
      'dato_quincena_correos.edicion_id int(11) null=NO default=null key=PRI',
      "dato_quincena_correos.estado enum('programada','enviada','parcial','fallida','no_enviada') null=NO default=null key=MUL",
      "dato_quincena_correos.motivo enum('apagado','vieja','mas_nueva','sin_lista') null=YES default=NULL key=",
      // La hora del primer envío que salió
      'dato_quincena_correos.enviada_at datetime null=YES default=NULL key=',
      'dato_quincena_correos.creada_at datetime null=NO default=null key=',
      'dato_quincena_correos.ultima_corrida_at datetime null=YES default=NULL key=',
      // Una sola fila (id = 1): el envío automático, quién y cuándo lo cambió, y la última corrida para Correos → Estado
      'dato_quincena_correo_config.id tinyint(4) null=NO default=null key=PRI',
      'dato_quincena_correo_config.envio_activo tinyint(1) null=NO default=0 key=',
      'dato_quincena_correo_config.cambiado_por int(11) null=YES default=NULL key=MUL',
      'dato_quincena_correo_config.cambiado_at datetime null=YES default=NULL key=',
      'dato_quincena_correo_config.corrida_inicio_at datetime null=YES default=NULL key=',
      'dato_quincena_correo_config.corrida_fin_at datetime null=YES default=NULL key=',
      'dato_quincena_correo_config.corrida_resultado varchar(500) null=YES default=NULL key=',
      'dato_quincena_correo_config.corrida_con_errores tinyint(1) null=NO default=0 key=',
      // Quién recibe el correo: una fila por persona, con quién y cuándo la sumó
      'dato_quincena_destinatarios.usuario_id int(11) null=NO default=null key=PRI',
      'dato_quincena_destinatarios.agregado_por int(11) null=YES default=NULL key=MUL',
      'dato_quincena_destinatarios.agregado_at datetime null=NO default=null key=',
      // Cada envío a cada persona: el automático, un reenvío o una prueba
      'dato_quincena_envios.id int(11) null=NO default=null key=PRI',
      'dato_quincena_envios.edicion_id int(11) null=NO default=null key=MUL',
      'dato_quincena_envios.usuario_id int(11) null=NO default=null key=MUL',
      // La dirección usada, como usuarios.email
      'dato_quincena_envios.email varchar(100) null=NO default=null key=',
      "dato_quincena_envios.tipo enum('automatico','reenvio','prueba') null=NO default=null key=",
      // Generada (STORED): 1 en el automático y NULL en un reenvío o una prueba; ver la clave única, abajo
      'dato_quincena_envios.unico tinyint(1) null=YES default=NULL key=',
      "dato_quincena_envios.estado enum('pendiente','enviando','enviado','fallido','licencia','omitido') null=NO default=null key=",
      'dato_quincena_envios.intentos tinyint(3) unsigned null=NO default=0 key=',
      'dato_quincena_envios.enviado_at datetime null=YES default=NULL key=',
      'dato_quincena_envios.ultimo_intento_at datetime null=YES default=NULL key=',
      // Un texto fijo, nunca el de nodemailer
      'dato_quincena_envios.error varchar(200) null=YES default=NULL key=',
      // Quién pidió un reenvío o una prueba
      'dato_quincena_envios.creado_por int(11) null=YES default=NULL key=MUL',
      'dato_quincena_envios.creado_at datetime null=NO default=null key='
    ]);
    // Los ENUM y los textos, con la colación de la tabla
    assert.deepEqual(await collationsDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA_CORREO), [
      'dato_quincena_correos.estado utf8mb4 utf8mb4_unicode_ci',
      'dato_quincena_correos.motivo utf8mb4 utf8mb4_unicode_ci',
      'dato_quincena_correo_config.corrida_resultado utf8mb4 utf8mb4_unicode_ci',
      'dato_quincena_envios.email utf8mb4 utf8mb4_unicode_ci',
      'dato_quincena_envios.tipo utf8mb4 utf8mb4_unicode_ci',
      'dato_quincena_envios.estado utf8mb4 utf8mb4_unicode_ci',
      'dato_quincena_envios.error utf8mb4 utf8mb4_unicode_ci'
    ]);
    // Borrar a una persona la saca de la lista y borra sus envíos; quien cambió el interruptor, la sumó o pidió un reenvío queda en
    // NULL. Borrar una edición (SQL a mano: el RPAD no las borra) borra su correo y sus envíos
    assert.deepEqual(await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA_CORREO), [
      'dato_quincena_correos.edicion_id -> dato_quincena_ediciones.id (fk_dato_quincena_correo_edicion) borrado=CASCADE',
      'dato_quincena_correo_config.cambiado_por -> usuarios.id (fk_dato_quincena_correo_config_usuario) borrado=SET NULL',
      'dato_quincena_destinatarios.agregado_por -> usuarios.id (fk_dato_quincena_destinatario_agregado_por) borrado=SET NULL',
      'dato_quincena_destinatarios.usuario_id -> usuarios.id (fk_dato_quincena_destinatario_usuario) borrado=CASCADE',
      'dato_quincena_envios.creado_por -> usuarios.id (fk_dato_quincena_envio_creado_por) borrado=SET NULL',
      'dato_quincena_envios.edicion_id -> dato_quincena_ediciones.id (fk_dato_quincena_envio_edicion) borrado=CASCADE',
      'dato_quincena_envios.usuario_id -> usuarios.id (fk_dato_quincena_envio_usuario) borrado=CASCADE'
    ]);
    // Un solo automático por edición y persona: uq_dato_quincena_envio_automatico con unico, que es 1 en el automático y NULL en los
    // reenvíos y las pruebas (dos NULL nunca chocan en un UNIQUE de MariaDB, así que esos se repiten). Es también el índice de la FK de
    // edicion_id
    assert.deepEqual(await indicesDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA_CORREO), [
      'dato_quincena_correos.idx_dato_quincena_correo_estado (estado) repetible=1',
      'dato_quincena_correos.PRIMARY (edicion_id) repetible=0',
      'dato_quincena_correo_config.fk_dato_quincena_correo_config_usuario (cambiado_por) repetible=1',
      'dato_quincena_correo_config.PRIMARY (id) repetible=0',
      'dato_quincena_destinatarios.fk_dato_quincena_destinatario_agregado_por (agregado_por) repetible=1',
      'dato_quincena_destinatarios.PRIMARY (usuario_id) repetible=0',
      'dato_quincena_envios.fk_dato_quincena_envio_creado_por (creado_por) repetible=1',
      'dato_quincena_envios.fk_dato_quincena_envio_usuario (usuario_id) repetible=1',
      'dato_quincena_envios.PRIMARY (id) repetible=0',
      'dato_quincena_envios.uq_dato_quincena_envio_automatico (edicion_id,usuario_id,unico) repetible=0'
    ]);
    assert.deepEqual(await motoresDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA_CORREO),
      ['dato_quincena_correos', 'dato_quincena_correo_config', 'dato_quincena_destinatarios', 'dato_quincena_envios'].map(tabla => `${tabla} InnoDB utf8mb4_unicode_ci`));
    // unico es la única columna generada, y se guarda (STORED): se calcula al escribir la fila, nadie la escribe, y así la clave vale
    // aunque un INSERT se olvide de ella
    const generadas = await generadasDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA_CORREO);
    assert.deepEqual(generadas.map(c => c.split(':')[0]), ['dato_quincena_envios.unico STORED GENERATED']);
    assert.match(generadas[0], /`tipo` = 'automatico'/);
  });

  // Una fila por elección, nunca un UPDATE ni un DELETE desde el RPAD: la vigente es la de mayor id de la edición. La propuesta va por
  // la edición y su orden (el detalle no expone el id de la propuesta), con una FK compuesta al UNIQUE (edicion_id, orden)
  it('La principal del equipo: una tabla con sus columnas, claves y FK (spec 2026-11-21-dato-quincena-principal-equipo, 1)', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(esDeLaPrincipalDelEquipo);
    assert.deepEqual(lista, [
      'dato_quincena_principal_equipo.id int(11) null=NO default=null key=PRI',
      // El primer campo del índice de la FK a la propuesta: se repite (otra elección de la misma edición)
      'dato_quincena_principal_equipo.edicion_id int(11) null=NO default=null key=MUL',
      // El orden de la propuesta elegida, como dato_quincena_propuestas.orden
      'dato_quincena_principal_equipo.orden tinyint(3) unsigned null=NO default=null key=',
      // Quién eligió: NULL si la cuenta se borró
      'dato_quincena_principal_equipo.elegida_por int(11) null=YES default=NULL key=MUL',
      // Hora argentina (ahoraArgentina), nunca NOW()
      'dato_quincena_principal_equipo.elegida_at datetime null=NO default=null key='
    ]);
    // Sin textos
    assert.deepEqual(await collationsDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA_PRINCIPAL_EQUIPO), []);
    // Borrar una edición (SQL a mano) borra sus propuestas y, en cascada, sus elecciones; borrar a quien eligió deja la elección sin
    // autor. La FK compuesta da un renglón por columna
    assert.deepEqual((await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA_PRINCIPAL_EQUIPO)).sort(), [
      'dato_quincena_principal_equipo.edicion_id -> dato_quincena_propuestas.edicion_id (fk_dato_quincena_principal_equipo_propuesta) borrado=CASCADE',
      'dato_quincena_principal_equipo.elegida_por -> usuarios.id (fk_dato_quincena_principal_equipo_usuario) borrado=SET NULL',
      'dato_quincena_principal_equipo.orden -> dato_quincena_propuestas.orden (fk_dato_quincena_principal_equipo_propuesta) borrado=CASCADE'
    ]);
    // Sin UNIQUE: la misma propuesta se puede elegir otra vez después de elegir otra
    assert.deepEqual(await indicesDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA_PRINCIPAL_EQUIPO), [
      'dato_quincena_principal_equipo.fk_dato_quincena_principal_equipo_propuesta (edicion_id,orden) repetible=1',
      'dato_quincena_principal_equipo.fk_dato_quincena_principal_equipo_usuario (elegida_por) repetible=1',
      'dato_quincena_principal_equipo.PRIMARY (id) repetible=0'
    ]);
    assert.deepEqual(await motoresDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA_PRINCIPAL_EQUIPO),
      ['dato_quincena_principal_equipo InnoDB utf8mb4_unicode_ci']);
    assert.deepEqual(await generadasDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA_PRINCIPAL_EQUIPO), []);
  });

  // Una fila de dato_quincena_votaciones por edición que se vota: su existencia es lo que dice que la edición se vota. Las personas se
  // congelan al crearla, y el RPAD nunca hace un UPDATE ni un DELETE de los votos
  it('La votación de la principal del equipo: cuatro tablas con sus columnas, claves y FK (spec 2026-11-23-dato-quincena-principal-votacion, 1)', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(esDeLaVotacion);
    assert.deepEqual(lista, [
      'dato_quincena_votaciones.edicion_id int(11) null=NO default=null key=PRI',
      'dato_quincena_votaciones.creada_at datetime null=NO default=null key=',
      'dato_quincena_votaciones.cierre_at datetime null=YES default=NULL key=',
      'dato_quincena_votaciones.sellada_at datetime null=YES default=NULL key=',
      "dato_quincena_votaciones.aviso enum('enviado','parcial','fallido','apagado','no_corresponde') null=YES default=NULL key=",
      'dato_quincena_votaciones.aviso_at datetime null=YES default=NULL key=',
      'dato_quincena_votacion_personas.id int(11) null=NO default=null key=PRI',
      // Primer campo del UNIQUE (edicion_id, usuario_id): una persona, una sola vez por votación
      'dato_quincena_votacion_personas.edicion_id int(11) null=NO default=null key=MUL',
      // NULL si la cuenta se borró
      'dato_quincena_votacion_personas.usuario_id int(11) null=YES default=NULL key=MUL',
      'dato_quincena_votantes.usuario_id int(11) null=NO default=null key=PRI',
      'dato_quincena_votantes.agregado_por int(11) null=YES default=NULL key=MUL',
      'dato_quincena_votantes.agregado_at datetime null=NO default=null key=',
      'dato_quincena_votos.id int(11) null=NO default=null key=PRI',
      'dato_quincena_votos.persona_id int(11) null=NO default=null key=MUL',
      'dato_quincena_votos.orden varchar(40) null=NO default=null key=',
      'dato_quincena_votos.votado_at datetime null=NO default=null key='
    ]);
    // Solo el enum de aviso y el orden llevan colación: el orden es ascii_bin
    assert.deepEqual(await collationsDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA_VOTACION), [
      'dato_quincena_votaciones.aviso utf8mb4 utf8mb4_unicode_ci',
      'dato_quincena_votos.orden ascii ascii_bin'
    ]);
    assert.deepEqual((await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA_VOTACION)).sort(), [
      'dato_quincena_votacion_personas.edicion_id -> dato_quincena_votaciones.edicion_id (fk_dato_quincena_votacion_personas_votacion) borrado=CASCADE',
      'dato_quincena_votacion_personas.usuario_id -> usuarios.id (fk_dato_quincena_votacion_personas_usuario) borrado=SET NULL',
      'dato_quincena_votaciones.edicion_id -> dato_quincena_ediciones.id (fk_dato_quincena_votaciones_edicion) borrado=CASCADE',
      'dato_quincena_votantes.agregado_por -> usuarios.id (fk_dato_quincena_votantes_agregado_por) borrado=SET NULL',
      'dato_quincena_votantes.usuario_id -> usuarios.id (fk_dato_quincena_votantes_usuario) borrado=CASCADE',
      'dato_quincena_votos.persona_id -> dato_quincena_votacion_personas.id (fk_dato_quincena_votos_persona) borrado=CASCADE'
    ].sort());
    assert.deepEqual(await indicesDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA_VOTACION), [
      'dato_quincena_votaciones.PRIMARY (edicion_id) repetible=0',
      'dato_quincena_votacion_personas.fk_dato_quincena_votacion_personas_usuario (usuario_id) repetible=1',
      'dato_quincena_votacion_personas.PRIMARY (id) repetible=0',
      'dato_quincena_votacion_personas.uq_dato_quincena_votacion_persona (edicion_id,usuario_id) repetible=0',
      'dato_quincena_votantes.fk_dato_quincena_votantes_agregado_por (agregado_por) repetible=1',
      'dato_quincena_votantes.PRIMARY (usuario_id) repetible=0',
      'dato_quincena_votos.fk_dato_quincena_votos_persona (persona_id) repetible=1',
      'dato_quincena_votos.PRIMARY (id) repetible=0'
    ]);
    // information_schema ordena sin distinguir mayúsculas: dato_quincena_votaciones va antes que dato_quincena_votacion_personas
    // ('S' antes que '_')
    assert.deepEqual(await motoresDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA_VOTACION),
      ['dato_quincena_votaciones', 'dato_quincena_votacion_personas', 'dato_quincena_votantes', 'dato_quincena_votos']
        .map(tabla => `${tabla} InnoDB utf8mb4_unicode_ci`));
    assert.deepEqual(await generadasDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA_VOTACION), []);
  });

  it('el tipo de una licencia de Mi espacio: el enum de schema.sql es TIPOS_LICENCIA de services/miEspacioReglas.js, en su orden', () => {
    const schema = fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8');
    const tabla = schema.match(/CREATE TABLE `mi_espacio_licencias` \(([\s\S]*?)\n\) ENGINE/);
    assert.ok(tabla, 'schema.sql crea mi_espacio_licencias');
    const tipo = tabla[1].match(/^\s*`tipo` enum\(([^)]*)\) NOT NULL,$/m);
    assert.ok(tipo, 'mi_espacio_licencias tiene la columna tipo, un enum NOT NULL');
    const valores = tipo[1].split(',').map(valor => valor.trim().replace(/^'(.*)'$/, '$1'));
    assert.deepEqual(valores, [...TIPOS_LICENCIA]);
    // La columna que lee la base del .env (TIPO_DE_LICENCIA, la de los tests de arriba) dice lo mismo
    assert.equal(TIPO_DE_LICENCIA,
      `mi_espacio_licencias.tipo enum(${TIPOS_LICENCIA.map(valor => `'${valor}'`).join(',')}) null=NO default=null key=`);
  });

  it('el vínculo de una persona: el enum de schema.sql es VINCULOS de services/usuariosReglas.js, en su orden', () => {
    const schema = fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8');
    const tabla = schema.match(/CREATE TABLE `usuarios` \(([\s\S]*?)\n\) ENGINE/);
    assert.ok(tabla, 'schema.sql crea usuarios');
    const vinculo = tabla[1].match(/^\s*`vinculo` enum\(([^)]*)\) DEFAULT NULL,$/m);
    assert.ok(vinculo, 'usuarios tiene la columna vinculo, un enum NULL');
    const valores = vinculo[1].split(',').map(valor => valor.trim().replace(/^'(.*)'$/, '$1'));
    assert.deepEqual(valores, [...VINCULOS]);
    // La columna que lee la base del .env (VINCULO, la de los tests de arriba) dice lo mismo
    assert.equal(VINCULO, `usuarios.vinculo enum(${VINCULOS.map(valor => `'${valor}'`).join(',')}) null=YES default=NULL key=`);
  });

  it(`crea ${TOTAL_DE_TABLAS} tablas`, async () => {
    const [[{ total }]] = await root.query(
      "SELECT COUNT(*) AS total FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'",
      [BASE_TEMPORAL]
    );
    assert.equal(Number(total), TOTAL_DE_TABLAS);
  });

  // Generador de Notas (spec 2026-10-24-generador-de-notas, 2 y 8): el ámbito del área decide qué nota de la DGMIT le toca
  it('areas tiene ambito (municipal o externo, municipal por defecto) después de articulo_superior', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(c => c.startsWith('areas.'));
    const posicion = (columna) => lista.findIndex(c => c.startsWith(`areas.${columna} `));
    assert.ok(lista.includes("areas.ambito enum('municipal','externo') null=NO default='municipal' key="), lista.join('\n'));
    assert.equal(posicion('ambito'), posicion('articulo_superior') + 1, lista.join('\n'));
  });

  it('el historial borra el vínculo al cambio (SET NULL) cuando se borra el cambio pendiente', async () => {
    const [[fk]] = await root.query(
      `SELECT k.REFERENCED_TABLE_NAME AS tabla, k.REFERENCED_COLUMN_NAME AS columna, rc.DELETE_RULE AS borrado
       FROM information_schema.REFERENTIAL_CONSTRAINTS rc
       JOIN information_schema.KEY_COLUMN_USAGE k USING (CONSTRAINT_SCHEMA, CONSTRAINT_NAME, TABLE_NAME)
       WHERE rc.CONSTRAINT_SCHEMA = ? AND rc.CONSTRAINT_NAME = 'fk_historial_cambio'
         AND rc.TABLE_NAME = 'historial_actualizaciones' AND k.COLUMN_NAME = 'cambio_id'`,
      [BASE_TEMPORAL]
    );
    assert.deepEqual({ ...fk }, { tabla: 'cambios_pendientes', columna: 'id', borrado: 'SET NULL' });
  });

  for (const tabla of ['usuarios', 'areas', 'datasets', 'cambios_pendientes', 'notificaciones_log', 'historial_actualizaciones', 'proyectos', 'metricas_manuales', 'notas_digitales', 'notas_digitales_datasets', 'usuarios_tokens', 'usuarios_auditoria', 'usuarios_licencias', 'usuarios_firmas', 'notas_digitales_cambios', 'metricas_fotos', 'actualizaciones_recibido', 'feriados', 'feriados_no_rige', ...TABLAS_MI_ESPACIO, ...TABLAS_MI_ESPACIO_AGENDA, ...TABLAS_MI_ESPACIO_HORAS, ...TABLAS_MI_ESPACIO_RESTITUCIONES, ...TABLAS_DATO_QUINCENA, ...TABLAS_DATO_QUINCENA_CORREO.filter(tabla => tabla !== 'dato_quincena_correo_config'), ...TABLAS_DATO_QUINCENA_PRINCIPAL_EQUIPO, ...TABLAS_DATITO.filter(tabla => tabla !== 'datito_config'), ...TABLAS_DATITO_MEJORAS]) {
    it(`no trae datos en ${tabla}`, async () => {
      assert.equal(await contar(tabla), 0);
    });
  }

  // La lista de quién recibe el correo arranca vacía (lo comprueba el for de arriba): las personas se tildan en la página
  it('trae la fila del correo del dato de la quincena: la 1, con el envío automático apagado y sin corridas', async () => {
    const [filas] = await root.query(`SELECT * FROM \`${BASE_TEMPORAL}\`.dato_quincena_correo_config`);
    assert.deepEqual(filas.map(fila => ({ ...fila })), [{
      id: 1, envio_activo: 0, cambiado_por: null, cambiado_at: null,
      corrida_inicio_at: null, corrida_fin_at: null, corrida_resultado: null, corrida_con_errores: 0
    }]);
  });

  it('trae la configuración inicial de Notas Digitales, sin firma, banner del membrete ni casillas de prueba', async () => {
    const [[config]] = await root.query(`SELECT * FROM \`${BASE_TEMPORAL}\`.notas_digitales_config`);
    assert.equal(config.id, 1);
    assert.equal(config.envio_activo, 0);
    assert.equal(config.para_interna, 'mit@comodoro.gov.ar');
    assert.equal(config.cc_interna, 'geoestadisticas@comodoro.gov.ar');
    assert.equal(config.para_externa, 'mit@comodoro.gov.ar');
    assert.equal(config.cc_externa, 'investigacionterritorial@comodoro.gov.ar');
    assert.equal(config.cco, 'datospublicos@comodoro.gov.ar');
    assert.equal(config.linea_cc_interna, 'CC. Dir. de Investigación Territorial');
    assert.equal(config.linea_cc_externa, 'CC. Dir. Administrativa');
    assert.equal(config.firma_nombre, '');
    assert.equal(config.firma_imagen, null);
    // El banner del membrete se carga desde Correos (no se versiona); el texto del pie es información pública
    assert.equal(config.membrete_imagen, null);
    assert.equal(config.membrete_mime, null);
    assert.equal(config.membrete_pie, 'www.comodoroweb.gov.ar – Moreno 815, Comodoro Rivadavia, Chubut.');
    assert.equal(config.casillas_prueba, '');
    // Sin corridas registradas todavía
    assert.equal(config.ultima_corrida_fecha, null);
    assert.equal(config.ultima_corrida_inicio, null);
    assert.equal(config.ultima_corrida_fin, null);
    assert.equal(config.ultima_corrida_resultado, null);
    assert.equal(config.ultima_corrida_con_errores, 0);
  });

  it('la configuración de Notas Digitales tiene las columnas del membrete del PDF, después de la firma', async () => {
    const lista = (await columnas(root, BASE_TEMPORAL)).filter(c => c.startsWith('notas_digitales_config.'));
    const posicion = (columna) => lista.findIndex(c => c.startsWith(`notas_digitales_config.${columna} `));
    // firmante_usuario_id (licencias y firmas por usuario) va justo después de firma_mime
    assert.deepEqual(['firma_mime', 'firmante_usuario_id', 'membrete_imagen', 'membrete_mime', 'membrete_pie', 'casillas_prueba'].map(posicion),
      [12, 13, 14, 15, 16, 17], lista.join('\n'));
    assert.ok(lista.includes('notas_digitales_config.membrete_imagen mediumblob null=YES default=NULL key='), lista.join('\n'));
    assert.ok(lista.includes('notas_digitales_config.membrete_mime varchar(20) null=YES default=NULL key='), lista.join('\n'));
    assert.ok(lista.includes('notas_digitales_config.membrete_pie varchar(300) null=YES default=NULL key='), lista.join('\n'));
  });

  for (const tabla of ['temas', 'frecuencias', 'formatos']) {
    it(`trae el catálogo completo de ${tabla}`, async () => {
      const [{ total }] = await query(`SELECT COUNT(*) AS total FROM \`${tabla}\``);
      assert.ok(total > 0);
      assert.equal(await contar(tabla), total);
    });
  }

  // La aritmética de fechas usa meses, no días (spec 2026-10-17-fechas-datasets, 6): `dias` sigue para los filtros
  const mesesDelCatalogo = async (consulta) => {
    const filas = await consulta('SELECT nombre, meses FROM frecuencias ORDER BY orden');
    return Object.fromEntries(filas.map(f => [f.nombre, f.meses]));
  };
  const enSchema = async (sqlTexto) => (await root.query(sqlTexto.replace('FROM frecuencias', `FROM \`${BASE_TEMPORAL}\`.frecuencias`)))[0];
  for (const [origen, consulta] of [['schema.sql', enSchema], ['la base actual', query]]) {
    it(`el catálogo de frecuencias de ${origen} trae meses (Eventual queda sin meses)`, async () => {
      assert.deepEqual(await mesesDelCatalogo(consulta), MESES_POR_FRECUENCIA);
    });

    it(`toda frecuencia de ${origen} de 12 meses o menos divide a 12 (los períodos caen siempre en los mismos meses)`, async () => {
      const catalogo = await mesesDelCatalogo(consulta);
      const cortas = Object.entries(catalogo).filter(([, meses]) => meses !== null && meses <= 12);
      assert.ok(cortas.length >= 6, 'el catálogo trae al menos las seis frecuencias de hasta 12 meses');
      for (const [nombre, meses] of cortas) {
        assert.equal(12 % meses, 0, `${nombre} (${meses} meses) no divide a 12`);
      }
    });
  }
});

// Migración de las fechas de los datasets (spec 2026-10-17-fechas-datasets, 6): sobre una base descartable con la
// estructura anterior, deja exactamente la estructura de schema.sql, se puede repetir y se pega tal cual en phpMyAdmin
describe('migración de las fechas de los datasets', () => {
  const BASE_FECHAS = 'rpad_schema_fechas_test';
  const ARCHIVO = 'migracion-fechas-datasets.sql';
  const sql = () => fs.readFileSync(new URL(`../database/updates/${ARCHIVO}`, import.meta.url), 'utf8');

  // Deja la base con la estructura de antes de esta entrega
  const crearConEstructuraAnterior = async () => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_FECHAS}\``);
    await root.query(`CREATE DATABASE \`${BASE_FECHAS}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_FECHAS}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    await root.query(`
      ALTER TABLE historial_actualizaciones DROP FOREIGN KEY fk_historial_cambio;
      ALTER TABLE historial_actualizaciones DROP COLUMN cambio_id, DROP COLUMN vencimiento, DROP COLUMN datos_al,
        DROP COLUMN recibido_el, DROP COLUMN proxima_nueva;
      ALTER TABLE notas_digitales_datasets DROP COLUMN datos_desde, DROP COLUMN datos_hasta, DROP COLUMN datos_solicitados;
      ALTER TABLE datasets DROP COLUMN datos_al, DROP COLUMN tipo_pedido;
      ALTER TABLE frecuencias DROP COLUMN meses;`);
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_FECHAS}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y solo agrega (nada de DROP ni RENAME)', () => {
    const codigo = sql().split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    assert.doesNotMatch(codigo, /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
  });

  it('desde la estructura anterior deja la de schema.sql, con los meses de cada frecuencia, y se puede repetir', async () => {
    await crearConEstructuraAnterior();
    const anterior = await columnas(root, BASE_FECHAS);
    assert.ok(!anterior.some(c => c.startsWith('frecuencias.meses ') || c.startsWith('datasets.datos_al ')), 'la base de partida ya tiene columnas nuevas');
    await root.query(sql());
    await root.query(sql());
    assert.deepEqual(await columnas(root, BASE_FECHAS), await columnas(root, BASE_TEMPORAL));
    const [catalogo] = await root.query(`SELECT nombre, meses FROM \`${BASE_FECHAS}\`.frecuencias ORDER BY orden`);
    assert.deepEqual(Object.fromEntries(catalogo.map(f => [f.nombre, f.meses])), MESES_POR_FRECUENCIA);
  });

  it('no toca los datos: los datasets y su historial quedan con las columnas nuevas en NULL', async () => {
    await crearConEstructuraAnterior();
    await root.query(`
      INSERT INTO \`${BASE_FECHAS}\`.areas (id, nombre) VALUES (1, 'Área de prueba');
      INSERT INTO \`${BASE_FECHAS}\`.datasets (id, titulo, area_id, frecuencia_id, tema_principal_id, ultima_actualizacion, proxima_actualizacion)
        VALUES (1, 'Dataset de prueba', 1, 6, 1, '2026-03-15', '2027-03-15');
      INSERT INTO \`${BASE_FECHAS}\`.historial_actualizaciones (dataset_id, fecha_actualizacion) VALUES (1, '2026-03-15');`);
    await root.query(sql());
    const [[dataset]] = await root.query(`SELECT datos_al, tipo_pedido, DATE_FORMAT(ultima_actualizacion, '%Y-%m-%d') AS ultima FROM \`${BASE_FECHAS}\`.datasets WHERE id = 1`);
    assert.deepEqual({ ...dataset }, { datos_al: null, tipo_pedido: null, ultima: '2026-03-15' });
    const [[historial]] = await root.query(`SELECT cambio_id, vencimiento, datos_al, recibido_el, proxima_nueva FROM \`${BASE_FECHAS}\`.historial_actualizaciones`);
    assert.deepEqual({ ...historial }, { cambio_id: null, vencimiento: null, datos_al: null, recibido_el: null, proxima_nueva: null });
  });
});

// «Requiere nota DGMIT» (spec 2026-10-20-requiere-nota-y-anexo-reiteracion, 1.1 y 1.2): la estructura y la carga inicial,
// cada una sobre una base descartable propia creada con schema.sql
describe('migración de «Requiere nota DGMIT»', () => {
  const BASE_NOTA = 'rpad_schema_requiere_nota_test';
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta (para no confundir una palabra de la cabecera con una sentencia)
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--'));

  // La carga inicial que aprobó el usuario con el Excel RPAD-requiere-nota.xlsx: los 45 externos activos
  const IDS_NO = [10, 30, 35, 36, 50, 63, 74, 77, 78, 81];
  const IDS_SI = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 13, 22, 23, 25, 27, 32, 33, 42, 44, 46, 48, 52, 53, 54, 56, 57, 58, 59, 61,
    69, 70, 71, 72, 73, 75];
  const IDS_EXTERNOS = [...IDS_NO, ...IDS_SI].sort((a, b) => a - b);
  const TOTAL_DATASETS = 81;

  // Una base con la estructura de schema.sql y, si no se quiere la columna nueva, la de antes de esta entrega
  const crearBase = async ({ conColumna }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_NOTA}\``);
    await root.query(`CREATE DATABASE \`${BASE_NOTA}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_NOTA}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conColumna) await root.query('ALTER TABLE datasets DROP COLUMN requiere_nota');
  };
  // Los 81 datasets del registro: son externos los 45 de la carga y el resto, internos
  const cargarDatasets = async () => {
    await root.query(`INSERT INTO \`${BASE_NOTA}\`.areas (id, nombre) VALUES (1, 'Área de prueba')`);
    const filas = Array.from({ length: TOTAL_DATASETS }, (_, i) => i + 1)
      .map(id => [id, `Dataset ${id}`, 1, 6, 1, IDS_EXTERNOS.includes(id) ? 'externa' : 'interna']);
    await root.query(`INSERT INTO \`${BASE_NOTA}\`.datasets (id, titulo, area_id, frecuencia_id, tema_principal_id, tipo_gestion) VALUES ?`, [filas]);
  };
  const valores = async () => {
    const [filas] = await root.query(`SELECT id, requiere_nota FROM \`${BASE_NOTA}\`.datasets ORDER BY id`);
    return new Map(filas.map(f => [f.id, f.requiere_nota]));
  };
  const conValor = (mapa, valor) => [...mapa].filter(([, v]) => v === valor).map(([id]) => id);

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_NOTA}\``);
  });

  describe('migracion-requiere-nota.sql (estructura)', () => {
    const ARCHIVO = 'migracion-requiere-nota.sql';

    it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y solo agrega (nada de DROP, RENAME ni CHECK)', () => {
      assert.doesNotMatch(codigo(ARCHIVO).join('\n'), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    });

    it('la cabecera dice la spec, que solo agrega y que va ANTES de subir el código', () => {
      const cabecera = sql(ARCHIVO).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
      assert.match(cabecera, /2026-10-20-requiere-nota-y-anexo-reiteracion/);
      assert.match(cabecera, /Solo agrega/);
      assert.match(cabecera, /ANTES de subir el código/);
    });

    it('migracion-requiere-nota.sql se puede repetir y deja NULL', async () => {
      await crearBase({ conColumna: false });
      const anterior = await columnas(root, BASE_NOTA);
      assert.ok(!anterior.some(c => c.startsWith('datasets.requiere_nota ')), 'la base de partida ya tiene la columna');
      await cargarDatasets();
      await root.query(sql(ARCHIVO));
      await root.query(sql(ARCHIVO));
      // Deja exactamente la estructura de schema.sql, con la columna después de tipo_gestion
      assert.deepEqual(await columnas(root, BASE_NOTA), await columnas(root, BASE_TEMPORAL));
      // Y no toca los datos: todos los datasets quedan sin dato
      const mapa = await valores();
      assert.equal(mapa.size, TOTAL_DATASETS);
      assert.equal(conValor(mapa, null).length, TOTAL_DATASETS);
    });
  });

  describe('migracion-requiere-nota-datos.sql (carga inicial)', () => {
    const ARCHIVO = 'migracion-requiere-nota-datos.sql';
    const FORMA = /^UPDATE datasets SET requiere_nota = ([01]) WHERE id = (\d+) AND tipo_gestion = 'externa' AND requiere_nota IS NULL;$/;
    const LINEAS = sql(ARCHIVO).split(/\r?\n/);
    // Una entrada por UPDATE, en el orden del archivo: { id, valor (0 o 1), comentario (la línea de arriba) }
    const UPDATES = LINEAS.map((linea, i) => ({ linea, i })).filter(({ linea }) => /^\s*UPDATE\b/i.test(linea)).map(({ linea, i }) => {
      const m = FORMA.exec(linea);
      assert.ok(m, `UPDATE con una forma distinta de la acordada: ${linea}`);
      return { id: Number(m[2]), valor: Number(m[1]), comentario: LINEAS[i - 1] };
    });
    // La consulta de verificación va comentada, en una sola línea: -- SELECT … ;
    const VERIFICACION = LINEAS.map(l => /^-- (SELECT .+;)$/.exec(l)?.[1]).filter(Boolean);

    it('se pega tal cual en phpMyAdmin: empieza con SET NAMES utf8mb4 y solo escribe UPDATE sobre datasets', () => {
      const sentencias = codigo(ARCHIVO);
      assert.equal(sentencias[0], 'SET NAMES utf8mb4;');
      for (const l of sentencias.slice(1)) assert.match(l, FORMA, `sentencia inesperada: ${l}`);
      assert.doesNotMatch(sentencias.join('\n'), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    });

    it('la cabecera dice la spec, el orden (después de la estructura y ANTES de subir el código) y que se corre una sola vez', () => {
      const cabecera = LINEAS.filter(l => l.startsWith('--')).join('\n');
      assert.match(cabecera, /2026-10-20-requiere-nota-y-anexo-reiteracion/);
      assert.match(cabecera, /migracion-requiere-nota\.sql/);
      assert.match(cabecera, /Excel/);
      assert.match(cabecera, /20\/10\/2026/);
      assert.match(cabecera, /DESPUÉS de migracion-requiere-nota\.sql y ANTES de subir el código/);
      assert.match(cabecera, /UNA SOLA VEZ/);
    });

    it('hay un UPDATE por cada uno de los 45 externos de la carga (10 en 0 y 35 en 1), sin repetir', () => {
      assert.equal(UPDATES.length, 45);
      assert.deepEqual(UPDATES.map(u => u.id).sort((a, b) => a - b), IDS_EXTERNOS);
      assert.deepEqual(UPDATES.filter(u => u.valor === 0).map(u => u.id).sort((a, b) => a - b), [...IDS_NO].sort((a, b) => a - b));
      assert.deepEqual(UPDATES.filter(u => u.valor === 1).map(u => u.id).sort((a, b) => a - b), [...IDS_SI].sort((a, b) => a - b));
    });

    it('cada UPDATE lleva arriba el comentario con su id y el título del dataset', () => {
      for (const { id, comentario } of UPDATES) {
        assert.match(comentario ?? '', new RegExp(`^-- ${id}\\. \\S`), `id ${id}: sin comentario con el título`);
      }
    });

    it('termina con la consulta de verificación comentada: ningún externo activo queda sin dato', () => {
      assert.deepEqual(VERIFICACION, ["SELECT id, titulo FROM datasets WHERE activo = 1 AND tipo_gestion = 'externa' AND requiere_nota IS NULL;"]);
      const cabecera = LINEAS.filter(l => l.startsWith('--')).join('\n');
      assert.match(cabecera, /0 filas/);
    });

    it('migracion-requiere-nota-datos.sql: los 10 «No» quedan en 0, los 35 «Sí» en 1, los internos en NULL y no pisa un valor ya cargado', async () => {
      await crearBase({ conColumna: true });
      await cargarDatasets();
      await root.query(sql(ARCHIVO));
      const mapa = await valores();
      assert.deepEqual(conValor(mapa, 0), [...IDS_NO].sort((a, b) => a - b));
      assert.deepEqual(conValor(mapa, 1), [...IDS_SI].sort((a, b) => a - b));
      const internos = Array.from({ length: TOTAL_DATASETS }, (_, i) => i + 1).filter(id => !IDS_EXTERNOS.includes(id));
      assert.equal(internos.length, 36);
      assert.deepEqual(conValor(mapa, null), internos);

      // Un cambio aprobado después de la carga (uno de «No» a «Sí» y uno de «Sí» a «No») sobrevive a una segunda corrida
      await root.query(`UPDATE \`${BASE_NOTA}\`.datasets SET requiere_nota = 1 WHERE id = 10`);
      await root.query(`UPDATE \`${BASE_NOTA}\`.datasets SET requiere_nota = 0 WHERE id = 1`);
      await root.query(sql(ARCHIVO));
      const repetido = await valores();
      assert.equal(repetido.get(10), 1);
      assert.equal(repetido.get(1), 0);
      assert.deepEqual(conValor(repetido, 0), [1, ...IDS_NO.filter(id => id !== 10)].sort((a, b) => a - b));
      assert.deepEqual(conValor(repetido, 1), [10, ...IDS_SI.filter(id => id !== 1)].sort((a, b) => a - b));
    });

    it('no carga un dataset de la lista que pasó a gestión interna (queda en NULL)', async () => {
      await crearBase({ conColumna: true });
      await cargarDatasets();
      await root.query(`UPDATE \`${BASE_NOTA}\`.datasets SET tipo_gestion = 'interna' WHERE id IN (1, 10)`);
      await root.query(sql(ARCHIVO));
      const mapa = await valores();
      assert.equal(mapa.get(1), null);
      assert.equal(mapa.get(10), null);
      assert.equal(mapa.get(2), 1);
      assert.equal(mapa.get(30), 0);
    });

    it('la consulta de verificación da 45 filas antes de la carga y 0 después', async () => {
      await crearBase({ conColumna: true });
      await cargarDatasets();
      const consulta = VERIFICACION[0].replace('FROM datasets', `FROM \`${BASE_NOTA}\`.datasets`);
      const [antes] = await root.query(consulta);
      assert.equal(antes.length, 45);
      await root.query(sql(ARCHIVO));
      const [despues] = await root.query(consulta);
      assert.equal(despues.length, 0, JSON.stringify(despues));
    });
  });
});

// Rollback de la entrega 3 (spec 2026-10-15-dias-habiles-licencias-auditoria, 11.2 y 14), sobre una base descartable creada
// con schema.sql: con editores, sin editores, repetido, y la migración vuelve a dejar la estructura de schema.sql
describe('rollback y migración de la entrega 3 (editor y auditoría)', () => {
  const BASE_ROLLBACK = 'rpad_schema_rollback_test';
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  const crearDesdeSchema = async () => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_ROLLBACK}\``);
    await root.query(`CREATE DATABASE \`${BASE_ROLLBACK}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_ROLLBACK}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
  };
  const crearUsuario = (username, rol) => root.query(
    `INSERT INTO \`${BASE_ROLLBACK}\`.usuarios (username, password_hash, nombre_completo, email, rol) VALUES (?, 'x', ?, ?, ?)`,
    [username, username, `${username}@rpad.test`, rol]
  );

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_ROLLBACK}\``);
  });

  it('con editores: los pasa a admin, el rol vuelve a tres valores y notas_digitales.tipo queda ampliado', async () => {
    await crearDesdeSchema();
    await crearUsuario('t_editor', 'editor');
    await crearUsuario('t_admin', 'admin');
    await crearUsuario('t_lector', 'lector');
    await root.query(sql('rollback-editor-auditoria.sql'));
    const lista = await columnas(root, BASE_ROLLBACK);
    assert.ok(lista.includes("usuarios.rol enum('superadmin','admin','lector') null=NO default='lector' key="),
      lista.filter(c => c.startsWith('usuarios.rol')).join('\n'));
    const [filas] = await root.query(`SELECT username, rol FROM \`${BASE_ROLLBACK}\`.usuarios ORDER BY username`);
    assert.deepEqual(filas.map(f => [f.username, f.rol]), [['t_admin', 'admin'], ['t_editor', 'admin'], ['t_lector', 'lector']]);
    for (const quitada of ['cambios_pendientes.primer_recordatorio_at ', 'cambios_pendientes.revisado_como_respaldo ',
      'cambios_pendientes.aviso_sin_auditores_at ', 'notas_digitales_config.para_auditoria ', 'notas_digitales_config.cc_auditoria ', 'notas_digitales_cambios.']) {
      assert.ok(!lista.some(c => c.startsWith(quitada)), `quedó: ${quitada}`);
    }
    assert.ok(lista.some(c => c.startsWith("notas_digitales.tipo enum('aviso','reiteracion','autorizacion','auditoria') null=NO")),
      lista.filter(c => c.startsWith('notas_digitales.tipo')).join('\n'));
  });

  it('sin editores: se puede repetir, y la migración (dos veces) vuelve a dejar exactamente la estructura de schema.sql', async () => {
    await crearDesdeSchema();
    const original = await columnas(root, BASE_ROLLBACK);
    await root.query(sql('rollback-editor-auditoria.sql'));
    await root.query(sql('rollback-editor-auditoria.sql'));
    await root.query(sql('migracion-editor-auditoria.sql'));
    await root.query(sql('migracion-editor-auditoria.sql'));
    // Esa migración es anterior al rol colaborador (spec 2026-10-24-notas-dgmit): lo vuelve a dejar migracion-notas-dgmit.sql
    await root.query(sql('migracion-notas-dgmit.sql'));
    assert.deepEqual(await columnas(root, BASE_ROLLBACK), original);
  });
});

// El editor audita sin responsabilidad por la auditoría (spec 2026-10-20-editor-sin-responsabilidad): la migración y su
// rollback, sobre una base descartable creada con schema.sql
describe('migración del editor que audita sin responsabilidad', () => {
  const BASE_SIN_RESPONSABILIDAD = 'rpad_schema_sin_responsabilidad_test';
  const MIGRACION = 'migracion-editor-sin-responsabilidad.sql';
  const ROLLBACK = 'rollback-editor-sin-responsabilidad.sql';
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  // La estructura de schema.sql y, si no se quiere la columna nueva, la de antes de esta entrega
  const crearBase = async ({ conColumna }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_SIN_RESPONSABILIDAD}\``);
    await root.query(`CREATE DATABASE \`${BASE_SIN_RESPONSABILIDAD}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_SIN_RESPONSABILIDAD}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conColumna) await root.query('ALTER TABLE cambios_pendientes DROP COLUMN revisado_sin_responsabilidad');
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_SIN_RESPONSABILIDAD}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y la migración solo agrega', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
  });

  it('las cabeceras dicen la spec, el orden y cómo se deshace', () => {
    assert.match(cabecera(MIGRACION), /2026-10-20-editor-sin-responsabilidad/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    assert.match(cabecera(MIGRACION), /ANTES de subir el código/);
    assert.match(cabecera(MIGRACION), /rollback-editor-sin-responsabilidad\.sql/);
    assert.match(cabecera(ROLLBACK), /primero volver a subir los archivos anteriores/);
    assert.match(cabecera(ROLLBACK), /rollback-editor-auditoria\.sql/);
  });

  it('la migración se puede repetir y deja exactamente la estructura de schema.sql', async () => {
    await crearBase({ conColumna: false });
    const anterior = await columnas(root, BASE_SIN_RESPONSABILIDAD);
    assert.ok(!anterior.some(c => c.startsWith('cambios_pendientes.revisado_sin_responsabilidad ')), 'la base de partida ya tiene la columna');
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    assert.deepEqual(await columnas(root, BASE_SIN_RESPONSABILIDAD), await columnas(root, BASE_TEMPORAL));
  });

  it('el rollback se puede repetir y solo quita la columna nueva; la migración la vuelve a dejar en su lugar', async () => {
    await crearBase({ conColumna: true });
    const original = await columnas(root, BASE_SIN_RESPONSABILIDAD);
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    const sinColumna = original.filter(c => !c.startsWith('cambios_pendientes.revisado_sin_responsabilidad '));
    assert.equal(sinColumna.length, original.length - 1);
    assert.deepEqual(await columnas(root, BASE_SIN_RESPONSABILIDAD), sinColumna);
    await root.query(sql(MIGRACION));
    assert.deepEqual(await columnas(root, BASE_SIN_RESPONSABILIDAD), original);
  });
});

// Notas DGMIT (spec 2026-10-24-notas-dgmit, 4 y 11): el rol Colaborador y las tres tablas. La migración y su vuelta atrás,
// sobre una base descartable creada con schema.sql
describe('migración de las notas DGMIT', () => {
  const BASE_DGMIT = 'rpad_schema_notas_dgmit_test';
  const MIGRACION = 'migracion-notas-dgmit.sql';
  const ROLLBACK = 'rollback-notas-dgmit.sql';
  const ROL_ANTERIOR = "usuarios.rol enum('superadmin','admin','editor','lector') null=NO default='lector' key=";
  const ROL_NUEVO = "usuarios.rol enum('superadmin','admin','editor','colaborador','lector') null=NO default='lector' key=";
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_DGMIT}\``);
    await root.query(`CREATE DATABASE \`${BASE_DGMIT}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_DGMIT}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) {
      await root.query(`
        DROP TABLE notas_dgmit_historial;
        DROP TABLE notas_dgmit_datasets;
        DROP TABLE notas_dgmit;
        ALTER TABLE usuarios MODIFY COLUMN rol enum('superadmin','admin','editor','lector') NOT NULL DEFAULT 'lector';`);
    }
  };
  const crearUsuario = async (username, rol) => {
    const [{ insertId }] = await root.query(
      `INSERT INTO \`${BASE_DGMIT}\`.usuarios (username, password_hash, nombre_completo, email, rol) VALUES (?, 'x', ?, ?, ?)`,
      [username, username, `${username}@rpad.test`, rol]
    );
    return insertId;
  };
  // Una nota con un dataset y una anulación: lo que la vuelta atrás tiene que poder borrar con las FK puestas
  const cargarUnaNota = async (usuarioId) => {
    await root.query(`
      INSERT INTO \`${BASE_DGMIT}\`.areas (id, nombre) VALUES (1, 'Área de prueba');
      INSERT INTO \`${BASE_DGMIT}\`.datasets (id, titulo, area_id, frecuencia_id, tema_principal_id) VALUES (1, 'Dataset de prueba', 1, 6, 1);`);
    await root.query(`INSERT INTO \`${BASE_DGMIT}\`.notas_dgmit (id, numero, tipo, recibida, creado_por) VALUES (1, 'NO-2026-0001', 'solicitud', '2026-10-01', ?)`, [usuarioId]);
    await root.query(`INSERT INTO \`${BASE_DGMIT}\`.notas_dgmit_datasets (nota_id, dataset_id) VALUES (1, 1)`);
    await root.query(`INSERT INTO \`${BASE_DGMIT}\`.notas_dgmit_historial (nota_id, accion, motivo, usuario_id) VALUES (1, 'anulacion', 'Prueba', ?)`, [usuarioId]);
  };
  const roles = async () => {
    const [filas] = await root.query(`SELECT username, rol FROM \`${BASE_DGMIT}\`.usuarios ORDER BY username`);
    return filas.map(f => [f.username, f.rol]);
  };
  const sinTablas = (lista) => !lista.some(c => c.startsWith('notas_dgmit'));

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_DGMIT}\``);
  });

  describe('migracion-notas-dgmit.sql', () => {
    it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y solo agrega (nada de DROP, RENAME ni CHECK)', () => {
      assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    });

    it('la cabecera dice la spec y que va ANTES de subir el código', () => {
      assert.match(cabecera(MIGRACION), /2026-10-24-notas-dgmit/);
      assert.match(cabecera(MIGRACION), /Solo agrega/);
      assert.match(cabecera(MIGRACION), /ANTES de subir el código/);
      assert.match(cabecera(MIGRACION), /rollback-notas-dgmit\.sql/);
    });

    it('desde la estructura de main deja la de schema.sql y se puede repetir', async () => {
      await crearBase({ conLoNuevo: false });
      const anterior = await columnas(root, BASE_DGMIT);
      assert.ok(sinTablas(anterior), 'la base de partida ya tiene las tablas');
      assert.ok(anterior.includes(ROL_ANTERIOR), anterior.filter(c => c.startsWith('usuarios.rol')).join('\n'));
      await root.query(sql(MIGRACION));
      await root.query(sql(MIGRACION));
      assert.deepEqual(await columnas(root, BASE_DGMIT), await columnas(root, BASE_TEMPORAL));
      // Y también las claves foráneas y los índices, que las columnas no muestran
      assert.deepEqual(await clavesAjenasDgmit(root, BASE_DGMIT), await clavesAjenasDgmit(root, BASE_TEMPORAL));
      assert.deepEqual(await indicesDgmit(root, BASE_DGMIT), await indicesDgmit(root, BASE_TEMPORAL));
    });

    it('no cambia el rol de nadie y desde entonces admite colaborador', async () => {
      await crearBase({ conLoNuevo: false });
      for (const rol of ['superadmin', 'admin', 'editor', 'lector']) await crearUsuario(`t_${rol}`, rol);
      await root.query(sql(MIGRACION));
      assert.deepEqual(await roles(), [['t_admin', 'admin'], ['t_editor', 'editor'], ['t_lector', 'lector'], ['t_superadmin', 'superadmin']]);
      await crearUsuario('t_colaborador', 'colaborador');
      assert.deepEqual((await roles()).find(([username]) => username === 't_colaborador'), ['t_colaborador', 'colaborador']);
    });
  });

  describe('rollback-notas-dgmit.sql', () => {
    it('se pega tal cual en phpMyAdmin, y su cabecera dice el orden, que se pierden las notas y que va antes que las del editor', () => {
      assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
      assert.match(cabecera(ROLLBACK), /migracion-notas-dgmit\.sql/);
      assert.match(cabecera(ROLLBACK), /primero volver a subir los archivos anteriores/);
      assert.match(cabecera(ROLLBACK), /se pierden/i);
      assert.match(cabecera(ROLLBACK), /colaborador/i);
      assert.match(cabecera(ROLLBACK), /rollback-editor-auditoria\.sql/);
      // Borra primero el historial, después los vínculos y al final la nota: así no choca con sus FK
      const borrados = [...codigo(ROLLBACK).matchAll(/DROP TABLE IF EXISTS `(\w+)`/gi)].map(m => m[1]);
      assert.deepEqual(borrados, ['notas_dgmit_historial', 'notas_dgmit_datasets', 'notas_dgmit']);
    });

    it('sin colaboradores: borra las tres tablas y el rol vuelve a cuatro valores', async () => {
      await crearBase({ conLoNuevo: true });
      await crearUsuario('t_editor', 'editor');
      const autor = await crearUsuario('t_lector', 'lector');
      await cargarUnaNota(autor);
      await root.query(sql(ROLLBACK));
      await root.query(sql(ROLLBACK));
      const lista = await columnas(root, BASE_DGMIT);
      assert.ok(sinTablas(lista), lista.filter(c => c.startsWith('notas_dgmit')).join('\n'));
      assert.ok(lista.includes(ROL_ANTERIOR), lista.filter(c => c.startsWith('usuarios.rol')).join('\n'));
      assert.deepEqual(await roles(), [['t_editor', 'editor'], ['t_lector', 'lector']]);
      // La migración vuelve a dejar exactamente la estructura de schema.sql
      await root.query(sql(MIGRACION));
      assert.deepEqual(await columnas(root, BASE_DGMIT), await columnas(root, BASE_TEMPORAL));
      assert.deepEqual(await clavesAjenasDgmit(root, BASE_DGMIT), await clavesAjenasDgmit(root, BASE_TEMPORAL));
    });

    it('con un colaborador: lo pasa a lector y el rol vuelve a cuatro valores', async () => {
      await crearBase({ conLoNuevo: true });
      const colaborador = await crearUsuario('t_colaborador', 'colaborador');
      await crearUsuario('t_editor', 'editor');
      await cargarUnaNota(colaborador);
      await root.query(sql(ROLLBACK));
      const lista = await columnas(root, BASE_DGMIT);
      assert.ok(lista.includes(ROL_ANTERIOR), lista.filter(c => c.startsWith('usuarios.rol')).join('\n'));
      assert.ok(!lista.includes(ROL_NUEVO));
      assert.ok(sinTablas(lista));
      assert.deepEqual(await roles(), [['t_colaborador', 'lector'], ['t_editor', 'editor']]);
    });

    it('en el orden de la cabecera, antes que la vuelta atrás del editor, aun con un colaborador y un editor', async () => {
      await crearBase({ conLoNuevo: true });
      await crearUsuario('t_colaborador', 'colaborador');
      await crearUsuario('t_editor', 'editor');
      await crearUsuario('t_admin', 'admin');
      await root.query(sql(ROLLBACK));
      await root.query(sql('rollback-editor-sin-responsabilidad.sql'));
      await root.query(sql('rollback-editor-auditoria.sql'));
      const lista = await columnas(root, BASE_DGMIT);
      assert.ok(lista.includes("usuarios.rol enum('superadmin','admin','lector') null=NO default='lector' key="),
        lista.filter(c => c.startsWith('usuarios.rol')).join('\n'));
      assert.deepEqual(await roles(), [['t_admin', 'admin'], ['t_colaborador', 'lector'], ['t_editor', 'admin']]);
    });
  });
});

// Métricas y Reportes (spec 2026-10-24-metricas-y-reportes, 3 y 4): la foto anual de las métricas y los «Recibido el»
// importados. La migración y su vuelta atrás, sobre una base descartable creada con schema.sql
describe('migracion-metricas.sql', () => {
  const BASE_METRICAS = 'rpad_schema_metricas_test';
  const MIGRACION = 'migracion-metricas.sql';
  const ROLLBACK = 'rollback-metricas.sql';
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const esDeLasTablas = (c) => TABLAS_METRICAS.some(tabla => c.startsWith(`${tabla}.`));
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main)
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_METRICAS}\``);
    await root.query(`CREATE DATABASE \`${BASE_METRICAS}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_METRICAS}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) {
      await root.query(`
        DROP TABLE actualizaciones_recibido;
        DROP TABLE metricas_fotos;`);
    }
  };
  // Una foto y un «Recibido el» importado: lo que la vuelta atrás tiene que poder borrar con la FK puesta
  const cargarDatos = async () => {
    const [{ insertId: usuario }] = await root.query(
      `INSERT INTO \`${BASE_METRICAS}\`.usuarios (username, password_hash, nombre_completo, email, rol) VALUES ('t_editor', 'x', 't_editor', 't_editor@rpad.test', 'editor')`);
    const [{ insertId: cambio }] = await root.query(
      `INSERT INTO \`${BASE_METRICAS}\`.cambios_pendientes (tipo_cambio, datos_nuevos, usuario_id, estado) VALUES ('editar', '{}', ?, 'aprobado')`, [usuario]);
    await root.query(`INSERT INTO \`${BASE_METRICAS}\`.metricas_fotos (anio, al, datos) VALUES (2026, '2026-12-31', '{"version":1}')`);
    await root.query(`INSERT INTO \`${BASE_METRICAS}\`.actualizaciones_recibido (cambio_id, recibido_el, origen_datos) VALUES (?, '2026-03-02', 'area')`, [cambio]);
  };
  const contarEn = async (tabla) => {
    const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM \`${BASE_METRICAS}\`.\`${tabla}\``);
    return total;
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_METRICAS}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y la migración solo agrega (nada de DROP, RENAME ni CHECK)', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
  });

  it('las cabeceras dicen la spec, el orden, que se puede repetir y cómo se deshace; el rollback, que se pierden la foto y lo importado', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-10-24-metricas-y-reportes-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-metricas\.sql/);
    assert.match(cabecera(ROLLBACK), /migracion-metricas\.sql/);
    assert.match(cabecera(ROLLBACK), /primero volver a subir los archivos anteriores/);
    assert.match(cabecera(ROLLBACK), /se pierden/i);
    assert.match(cabecera(ROLLBACK), /foto/);
    assert.match(cabecera(ROLLBACK), /importad/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('desde la estructura de main deja la de schema.sql y se puede repetir', async () => {
    await crearBase({ conLoNuevo: false });
    const anterior = await columnas(root, BASE_METRICAS);
    assert.ok(!anterior.some(esDeLasTablas), 'la base de partida ya tiene las tablas');
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    assert.deepEqual(await columnas(root, BASE_METRICAS), await columnas(root, BASE_TEMPORAL));
    // Y también la clave foránea y las claves primarias, que las columnas no muestran del todo
    assert.deepEqual(await clavesAjenasDe(root, BASE_METRICAS, TABLAS_METRICAS), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_METRICAS));
    assert.deepEqual(await indicesDe(root, BASE_METRICAS, TABLAS_METRICAS), await indicesDe(root, BASE_TEMPORAL, TABLAS_METRICAS));
  });

  it('el rollback deja la estructura anterior', async () => {
    await crearBase({ conLoNuevo: true });
    await cargarDatos();
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin las dos tablas
    const deMain = (await columnas(root, BASE_TEMPORAL)).filter(c => !esDeLasTablas(c));
    assert.deepEqual(await columnas(root, BASE_METRICAS), deMain);
    // El cambio al que apuntaba el «Recibido el» importado sigue ahí
    assert.equal(await contarEn('cambios_pendientes'), 1);
    // La migración vuelve a dejar exactamente la estructura de schema.sql
    await root.query(sql(MIGRACION));
    assert.deepEqual(await columnas(root, BASE_METRICAS), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_METRICAS, TABLAS_METRICAS), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_METRICAS));
  });
});

// Los «Recibido el» y los orígenes de las actualizaciones viejas, del Excel que completó el usuario (spec
// 2026-10-24-metricas-y-reportes, 4). Acá, sobre una base de prueba con cambios inventados: la forma, que se puede repetir, que un
// cambio que no existe no hace nada y qué lista la consulta de verificación. La cuenta con la base real («quedan 5 sin Recibido
// el») se verifica una vez contra la base de la rama, fuera de la suite: los datos reales no se versionan.
describe('migracion-metricas-recibido-datos.sql', () => {
  const BASE_RECIBIDO = 'rpad_schema_recibido_test';
  const RUTA = new URL('../database/updates/migracion-metricas-recibido-datos.sql', import.meta.url);
  // Se lee en cada test: si el archivo falta, falla cada uno y no el archivo de tests entero
  const archivo = () => fs.readFileSync(RUTA, 'utf8');
  const lineas = () => archivo().split(/\r?\n/);
  // Sin los comentarios: lo que de verdad se ejecuta
  const sentencias = () => lineas().filter(l => l.trim() && !l.trim().startsWith('--'));
  const FORMA = /^INSERT INTO actualizaciones_recibido \(cambio_id, recibido_el, origen_datos\) SELECT (\d+), (?:NULL|'(\d{4}-\d{2}-\d{2})'), (?:NULL|'(area|fuente_publica)') FROM cambios_pendientes WHERE id = (\d+) ON DUPLICATE KEY UPDATE recibido_el = VALUES\(recibido_el\), origen_datos = VALUES\(origen_datos\);$/;
  const esInsert = (linea) => /^\s*INSERT\b/i.test(linea);
  // Uno por INSERT, en el orden del archivo: { cambio (el del SELECT), id (el del WHERE), recibido, origen }
  const inserts = () => sentencias().filter(esInsert).map((linea) => {
    const m = FORMA.exec(linea);
    assert.ok(m, `INSERT con una forma distinta de la acordada: ${linea}`);
    return { cambio: Number(m[1]), recibido: m[2] ?? null, origen: m[3] ?? null, id: Number(m[4]) };
  });
  // La consulta de verificación va comentada, en un solo renglón: -- SELECT … ;
  const verificacion = () => lineas().map(l => /^-- (SELECT .+;)$/.exec(l)?.[1]).filter(Boolean);
  const esFecha = (texto) => {
    const fecha = new Date(`${texto}T00:00:00Z`);
    return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === texto;
  };
  const ordenados = (ids) => [...ids].sort((a, b) => a - b);

  // Una base con la estructura de schema.sql y un usuario que propone los cambios; devuelve su id
  const crearBase = async () => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_RECIBIDO}\``);
    await root.query(`CREATE DATABASE \`${BASE_RECIBIDO}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_RECIBIDO}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    const [{ insertId }] = await root.query(
      `INSERT INTO \`${BASE_RECIBIDO}\`.usuarios (username, password_hash, nombre_completo, email, rol) VALUES ('t_editor', 'x', 't_editor', 't_editor@rpad.test', 'editor')`);
    return insertId;
  };
  // Una actualización como las del Excel, sin «Recibido el»: la registrada con el modal (registro_actualizacion, con
  // recibido_el en null) o la de la edición de antes (mueve la carga y la próxima, sin la clave); la carga anterior, con la
  // fecha vieja de datos_anteriores (2025-07-31T03:00:00.000Z). [id, tipo_cambio, datos_nuevos, datos_anteriores, estado]
  const actualizacion = (id, { registro = true, recibido = null, estado = 'aprobado' } = {}) => [id, 'editar',
    JSON.stringify({
      ultima_actualizacion: '2026-03-02', proxima_actualizacion: '2027-01-31',
      ...(registro ? { registro_actualizacion: true, recibido_el: recibido } : (recibido ? { recibido_el: recibido } : {}))
    }),
    JSON.stringify({ ultima_actualizacion: '2025-07-31T03:00:00.000Z', proxima_actualizacion: '2026-01-31' }), estado];
  const cargarCambios = async (usuario, filas) => {
    await root.query(
      `INSERT INTO \`${BASE_RECIBIDO}\`.cambios_pendientes (id, tipo_cambio, datos_nuevos, datos_anteriores, estado, usuario_id) VALUES ?`,
      [filas.map(f => [...f, usuario])]);
  };
  const correr = async () => {
    await root.query(`USE \`${BASE_RECIBIDO}\``);
    await root.query(archivo());
  };
  const importados = async () => {
    const [filas] = await root.query(
      `SELECT cambio_id, DATE_FORMAT(recibido_el, '%Y-%m-%d') recibido, origen_datos FROM \`${BASE_RECIBIDO}\`.actualizaciones_recibido ORDER BY cambio_id`);
    return filas.map(f => ({ cambio: f.cambio_id, recibido: f.recibido, origen: f.origen_datos }));
  };
  const cambios = async () => {
    const [filas] = await root.query(`SELECT id, tipo_cambio, datos_nuevos, datos_anteriores, estado FROM \`${BASE_RECIBIDO}\`.cambios_pendientes ORDER BY id`);
    return filas;
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_RECIBIDO}\``);
  });

  it('existe y se pega tal cual en phpMyAdmin: empieza con SET NAMES utf8mb4 y solo escribe INSERT con la forma acordada (sin DELIMITER, USE, DROP, RENAME ni CHECK)', () => {
    assert.ok(fs.existsSync(RUTA), 'falta database/updates/migracion-metricas-recibido-datos.sql');
    const [primera, ...resto] = sentencias();
    assert.equal(primera, 'SET NAMES utf8mb4;');
    assert.ok(resto.length > 0, 'no hay ningún INSERT');
    for (const linea of resto) assert.match(linea, FORMA, `sentencia inesperada: ${linea}`);
    assert.doesNotMatch(sentencias().join('\n'), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
  });

  it('la cabecera dice la spec, el Excel, que no lleva las observaciones, el orden (después de migracion-metricas.sql y antes del 10/01/2027), que se puede repetir y cómo se verifica', () => {
    const cabecera = lineas().filter(l => l.startsWith('--')).join('\n');
    assert.match(cabecera, /docs\/superpowers\/specs\/2026-10-24-metricas-y-reportes-design\.md/);
    assert.match(cabecera, /Excel/);
    assert.match(cabecera, /observaciones del Excel no se importan/);
    assert.match(cabecera, /ORDEN: correr DESPUÉS de migracion-metricas\.sql/);
    assert.match(cabecera, /ANTES del 10\/01\/2027/);
    assert.match(cabecera, /Se puede volver a correr/);
    assert.match(cabecera, /VERIFICACIÓN/);
  });

  it('28 INSERT: uno por cada fila del Excel con fecha u origen (27) y, al final, el origen confirmado del cambio 51; sin repetir, el mismo cambio en el SELECT y en el WHERE, y una fecha válida o un origen', () => {
    const lista = inserts();
    assert.equal(lista.length, 28);
    // El último no sale del Excel (Ruling 35): el cambio 51 ya trae su «Recibido el»; se le suma solo el origen que confirmó el usuario
    assert.deepEqual(lista.at(-1), { cambio: 51, recibido: null, origen: 'fuente_publica', id: 51 });
    assert.match(lineas().filter(l => l.startsWith('--')).join('\n'), /cambio 51[^]*NO sale del Excel[^]*línea 13/);
    assert.equal(new Set(lista.map(i => i.cambio)).size, lista.length, 'hay un cambio repetido');
    for (const { cambio, id, recibido, origen } of lista) {
      assert.equal(id, cambio, `el SELECT y el WHERE no dicen el mismo cambio: ${cambio} y ${id}`);
      assert.ok(recibido !== null || origen !== null, `el cambio ${cambio} no trae ni la fecha ni el origen`);
      if (recibido !== null) {
        assert.ok(esFecha(recibido) && recibido >= '2025-01-01' && recibido <= '2026-10-24', `fecha inválida en el cambio ${cambio}: ${recibido}`);
      }
    }
  });

  it('solo ids, fechas y orígenes: ningún renglón entre los INSERT (ni un comentario con el título del dataset) y la verificación al final, comentada y en un solo renglón', () => {
    const todas = lineas();
    const posiciones = todas.map((l, i) => (esInsert(l) ? i : -1)).filter(i => i >= 0);
    assert.ok(posiciones.length > 0, 'no hay ningún INSERT');
    assert.deepEqual(todas.slice(posiciones[0], posiciones.at(-1) + 1).filter(l => !esInsert(l)), []);
    const consultas = verificacion();
    assert.equal(consultas.length, 1);
    assert.ok(todas.findIndex(l => l === `-- ${consultas[0]}`) > posiciones.at(-1), 'la verificación no está al final');
    assert.match(consultas[0], /FROM cambios_pendientes c LEFT JOIN actualizaciones_recibido r ON r\.cambio_id = c\.id/);
  });

  it('se puede repetir y un cambio que no existe no hace nada: dos corridas dejan una fila por cambio, con su fecha y su origen, y no tocan los cambios', async () => {
    const usuario = await crearBase();
    const [faltante, ...resto] = inserts();
    // Todos los cambios del archivo menos el primero, que en esta base no existe; la mitad registrados con el modal y la otra mitad
    // con la edición de antes
    await cargarCambios(usuario, resto.map((ins, i) => actualizacion(ins.cambio, { registro: i % 2 === 0 })));
    // Uno ya tenía algo importado, con otra fecha y sin origen: se vuelve a escribir con lo del archivo (no se duplica)
    await root.query(
      `INSERT INTO \`${BASE_RECIBIDO}\`.actualizaciones_recibido (cambio_id, recibido_el, origen_datos) VALUES (?, '2025-01-02', NULL)`, [resto[0].cambio]);
    const antes = await cambios();
    await correr();
    await correr();
    const esperado = resto.map(({ cambio, recibido, origen }) => ({ cambio, recibido, origen })).sort((a, b) => a.cambio - b.cambio);
    assert.deepEqual(await importados(), esperado);
    // El que no existe no dejó fila ni frenó la corrida, y no se creó
    assert.ok(!(await importados()).some(f => f.cambio === faltante.cambio));
    assert.deepEqual(await cambios(), antes);
    assert.ok(!(await cambios()).some(c => c.id === faltante.cambio));
  });

  it('la consulta de verificación lista las actualizaciones aprobadas que siguen sin «Recibido el», antes y después de la carga', async () => {
    const usuario = await crearBase();
    const delArchivo = inserts();
    const SIN_IMPORTAR = 9001;
    const DE_LA_EDICION = 9005;
    // Los del archivo que solo traen el origen (el cambio 51) son, como en la base real, actualizaciones que ya tienen su «Recibido el»:
    // no figuran ni antes ni después. Los demás, sin la fecha, la mitad registrados con el modal y la otra mitad por la edición de antes
    const soloOrigen = new Set(delArchivo.filter(i => i.recibido === null).map(i => i.cambio));
    assert.ok(soloOrigen.has(51), 'el cambio 51 no está en el archivo como «solo el origen»');
    await cargarCambios(usuario, [
      ...delArchivo.map((ins, i) => actualizacion(ins.cambio, { registro: i % 2 === 0, recibido: soloOrigen.has(ins.cambio) ? '2026-10-19' : null })),
      // Una actualización aprobada sin la fecha que no está en el archivo (registrada con el modal y por la edición de antes)
      actualizacion(SIN_IMPORTAR),
      actualizacion(DE_LA_EDICION, { registro: false }),
      // No se listan: una con «Recibido el», una rechazada, una edición que solo mueve la próxima, una que solo mueve la carga y un alta
      actualizacion(9002, { recibido: '2026-03-01' }),
      actualizacion(9003, { registro: false, recibido: '2026-03-01' }),
      actualizacion(9004, { estado: 'rechazado' }),
      [9006, 'editar', JSON.stringify({ proxima_actualizacion: '2027-01-31' }), JSON.stringify({ proxima_actualizacion: '2026-01-31' }), 'aprobado'],
      [9007, 'editar', JSON.stringify({ ultima_actualizacion: '2026-03-02', proxima_actualizacion: '2026-01-31' }),
        JSON.stringify({ ultima_actualizacion: '2025-07-31T03:00:00.000Z', proxima_actualizacion: '2026-01-31' }), 'aprobado'],
      [9008, 'crear', JSON.stringify({ titulo: 'Dataset de prueba', ultima_actualizacion: '2026-03-02', proxima_actualizacion: '2027-01-31' }), null, 'aprobado']
    ]);
    const [consulta] = verificacion();
    const listados = async () => {
      await root.query(`USE \`${BASE_RECIBIDO}\``);
      const [filas] = await root.query(consulta);
      return filas.map(f => f.cambio_id);
    };
    assert.deepEqual(await listados(), ordenados([...delArchivo.filter(i => !soloOrigen.has(i.cambio)).map(i => i.cambio), SIN_IMPORTAR, DE_LA_EDICION]));
    await correr();
    // Después de la carga quedan solo los que no están en el archivo (el 51 tampoco figura: su fecha es la suya, no la importada)
    assert.deepEqual(await listados(), [SIN_IMPORTAR, DE_LA_EDICION]);
  });
});

// Generador de Notas (spec 2026-10-24-generador-de-notas, 2 y 8, y Anexo A): el ámbito de las áreas (municipal o fuera del
// municipio) y la clasificación inicial de las 13 de afuera. La migración y su vuelta atrás, sobre una base descartable creada
// con schema.sql
describe('migración del generador de notas', () => {
  const BASE_GENERADOR = 'rpad_schema_generador_test';
  const MIGRACION = 'migracion-generador-notas.sql';
  const ROLLBACK = 'rollback-generador-notas.sql';
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  const lineas = (archivo) => sql(archivo).split(/\r?\n/);
  // Sin los comentarios: lo que de verdad se ejecuta
  const sentencias = (archivo) => lineas(archivo).filter(l => l.trim() && !l.trim().startsWith('--'));
  const codigo = (archivo) => sentencias(archivo).join('\n');
  const cabecera = (archivo) => lineas(archivo).filter(l => l.startsWith('--')).join('\n');
  const FORMA = /^UPDATE areas SET ambito = 'externo' WHERE id = (\d+) AND nombre = '([^']+)';$/;
  const esUpdate = (linea) => /^\s*UPDATE\b/i.test(linea);
  // Uno por UPDATE, en el orden del archivo: { id, nombre, comentario (la línea de arriba) }
  const updates = () => {
    const todas = lineas(MIGRACION);
    return todas.map((linea, i) => ({ linea, i })).filter(({ linea }) => esUpdate(linea)).map(({ linea, i }) => {
      const m = FORMA.exec(linea);
      assert.ok(m, `UPDATE con una forma distinta de la acordada: ${linea}`);
      return { id: Number(m[1]), nombre: m[2], comentario: todas[i - 1] };
    });
  };
  // La consulta de verificación va comentada, en un solo renglón: -- SELECT … ;
  const verificacion = () => lineas(MIGRACION).map(l => /^-- (SELECT .+;)$/.exec(l)?.[1]).filter(Boolean);
  // Las 13 áreas fuera del municipio del Anexo A, confirmadas por el usuario el 24/10/2026
  const IDS_EXTERNOS = [2, 3, 4, 6, 24, 27, 28, 29, 30, 35, 41, 43, 44];
  // Seis áreas con sus textos del dump de producción del 25/10/2026 (las 6 y 35 ya con las correcciones del usuario): cuatro
  // de afuera (la 27 y la 35 sin dependencia) y dos municipales (la 25 con artículo «el»)
  const AREAS = [
    { id: 2, nombre: 'Agencia Provincial de Seguridad Vial', articulo: 'la',
      area_superior: 'Subsecretaría de Seguridad Vial. Ministerio de Seguridad. Provincia del Chubut', articulo_superior: 'la' },
    { id: 6, nombre: 'Dirección de Estadística y Evaluación Educativa', articulo: 'la',
      area_superior: 'Ministerio de Educación del Chubut', articulo_superior: 'el' },
    { id: 18, nombre: 'Dirección General de Recursos Humanos', articulo: 'la',
      area_superior: 'Subsec. de Recursos Humanos. Sec. Gobierno, Modernización y Transparencia', articulo_superior: 'la' },
    { id: 25, nombre: 'Ente Autárquico Comodoro Deportes', articulo: 'el', area_superior: 'Intendencia', articulo_superior: 'la' },
    { id: 27, nombre: 'Honorable Concejo Deliberante de Comodoro Rivadavia', articulo: 'el', area_superior: null, articulo_superior: null },
    { id: 35, nombre: 'Secretaría de Energía de Nación', articulo: 'la', area_superior: null, articulo_superior: null }
  ];
  const esDeLaColumna = (c) => c.startsWith('areas.ambito ');

  // La estructura de schema.sql y, si no se quiere la columna nueva, la de antes de esta entrega (la de main)
  const crearBase = async ({ conColumna }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_GENERADOR}\``);
    await root.query(`CREATE DATABASE \`${BASE_GENERADOR}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_GENERADOR}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conColumna) await root.query('ALTER TABLE areas DROP COLUMN ambito');
  };
  const cargarAreas = async (areas = AREAS) => {
    await root.query(
      `INSERT INTO \`${BASE_GENERADOR}\`.areas (id, nombre, articulo, area_superior, articulo_superior) VALUES ?`,
      [areas.map(a => [a.id, a.nombre, a.articulo, a.area_superior, a.articulo_superior])]);
  };
  const correr = async (archivo) => {
    await root.query(`USE \`${BASE_GENERADOR}\``);
    await root.query(sql(archivo));
  };
  const textos = async () => {
    const [filas] = await root.query(
      `SELECT id, nombre, articulo, area_superior, articulo_superior FROM \`${BASE_GENERADOR}\`.areas ORDER BY id`);
    return filas.map(f => ({ ...f }));
  };
  const ambitos = async () => {
    const [filas] = await root.query(`SELECT id, ambito FROM \`${BASE_GENERADOR}\`.areas ORDER BY id`);
    return Object.fromEntries(filas.map(f => [f.id, f.ambito]));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_GENERADOR}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER, USE, DROP, RENAME ni CHECK; empieza con SET NAMES utf8mb4, agrega la columna y solo marca áreas como externas', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
    const [primera, ...resto] = sentencias(MIGRACION);
    assert.equal(primera, 'SET NAMES utf8mb4;');
    // Fuera de los UPDATE, solo la columna nueva: ningún UPDATE de nombre, area_superior ni articulo_superior
    assert.equal(resto.filter(l => !esUpdate(l)).join(' ').replace(/\s+/g, ' ').trim(),
      "ALTER TABLE `areas` ADD COLUMN IF NOT EXISTS `ambito` enum('municipal','externo') NOT NULL DEFAULT 'municipal' AFTER `articulo_superior`;");
    for (const linea of resto.filter(esUpdate)) assert.match(linea, FORMA, `sentencia inesperada: ${linea}`);
  });

  it('las cabeceras dicen la spec, el orden, que se puede repetir, cuándo no volver a correrla y cómo se deshace', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-10-24-generador-de-notas-design\.md/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código y después de migracion-metricas\.sql/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION),
      /Si después alguien cambia en Áreas el ámbito de una de las 13, no la vuelvas a correr: la vuelve a marcar como externa/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-generador-notas\.sql/);
    assert.match(cabecera(ROLLBACK), /migracion-generador-notas\.sql/);
    assert.match(cabecera(ROLLBACK), /primero volver a subir los archivos anteriores/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('un UPDATE por cada una de las 13 áreas de afuera, sin repetir, con el comentario «-- <id>. <nombre>» arriba', () => {
    const lista = updates();
    assert.deepEqual(lista.map(u => u.id).sort((a, b) => a - b), IDS_EXTERNOS);
    assert.equal(lista.length, IDS_EXTERNOS.length, 'hay un área repetida');
    for (const { id, nombre, comentario } of lista) {
      assert.equal(comentario, `-- ${id}. ${nombre}`, `área ${id}: sin el comentario con su nombre`);
    }
    // Las cuatro de las seis de prueba van con el nombre tal como está en la base
    for (const area of AREAS.filter(a => IDS_EXTERNOS.includes(a.id))) {
      assert.equal(lista.find(u => u.id === area.id)?.nombre, area.nombre, `área ${area.id}`);
    }
  });

  it('termina con la consulta de verificación comentada: cuántas áreas quedaron fuera del municipio (13)', () => {
    const consultas = verificacion();
    assert.deepEqual(consultas, ["SELECT COUNT(*) AS externas FROM areas WHERE ambito = 'externo';"]);
    const todas = lineas(MIGRACION);
    const ultimoUpdate = todas.map((l, i) => (esUpdate(l) ? i : -1)).filter(i => i >= 0).at(-1);
    assert.ok(todas.indexOf(`-- ${consultas[0]}`) > ultimoUpdate, 'la verificación no está al final');
    assert.match(cabecera(MIGRACION), /\b13\b/);
  });

  it('desde la estructura de main deja la de schema.sql y se puede repetir: marca las de afuera y no toca los textos', async () => {
    await crearBase({ conColumna: false });
    assert.ok(!(await columnas(root, BASE_GENERADOR)).some(esDeLaColumna), 'la base de partida ya tiene la columna');
    await cargarAreas();
    const antes = await textos();
    await correr(MIGRACION);
    await correr(MIGRACION);
    assert.deepEqual(await columnas(root, BASE_GENERADOR), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await ambitos(), { 2: 'externo', 6: 'externo', 18: 'municipal', 25: 'municipal', 27: 'externo', 35: 'externo' });
    // El nombre, la dependencia y los dos artículos de las seis, sin ningún cambio
    assert.deepEqual(await textos(), antes);
    assert.deepEqual(antes, AREAS);
    // La consulta de verificación cuenta las cuatro de afuera de esta base
    const [[{ externas }]] = await root.query(verificacion()[0].replace('FROM areas', `FROM \`${BASE_GENERADOR}\`.areas`));
    assert.equal(externas, 4);
  });

  it('un área de la lista con otro nombre (un renombre hecho a mano) queda municipal: el UPDATE no la encuentra', async () => {
    await crearBase({ conColumna: false });
    await cargarAreas([{ ...AREAS[0], nombre: 'Agencia Provincial de Seguridad Vial del Chubut' }, AREAS[1]]);
    await correr(MIGRACION);
    assert.deepEqual(await ambitos(), { 2: 'municipal', 6: 'externo' });
    assert.equal((await textos())[0].nombre, 'Agencia Provincial de Seguridad Vial del Chubut');
  });

  it('la vuelta atrás se puede repetir y solo quita la columna (las áreas quedan); la migración la vuelve a dejar en su lugar', async () => {
    await crearBase({ conColumna: true });
    const original = await columnas(root, BASE_GENERADOR);
    await cargarAreas();
    await correr(MIGRACION);
    await correr(ROLLBACK);
    await correr(ROLLBACK);
    const sinColumna = original.filter(c => !esDeLaColumna(c));
    assert.equal(sinColumna.length, original.length - 1);
    assert.deepEqual(await columnas(root, BASE_GENERADOR), sinColumna);
    assert.deepEqual(await textos(), AREAS);
    await correr(MIGRACION);
    assert.deepEqual(await columnas(root, BASE_GENERADOR), original);
    assert.deepEqual(await columnas(root, BASE_GENERADOR), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await ambitos(), { 2: 'externo', 6: 'externo', 18: 'municipal', 25: 'municipal', 27: 'externo', 35: 'externo' });
  });
});

// Feriados (spec 2026-10-26-feriados, 1): los feriados que no son los 9 fijos y los años en que uno que se repite no rige.
// La migración y su vuelta atrás, sobre una base descartable creada con schema.sql
describe('migracion-feriados.sql', () => {
  const BASE_FERIADOS = 'rpad_schema_feriados_test';
  const MIGRACION = 'migracion-feriados.sql';
  const ROLLBACK = 'rollback-feriados.sql';
  // Lo que se le sumó después, con los días restituidos de Mi espacio: la foto (mi_espacio_restituibles) apunta a los
  // feriados. Su migración va después de esta, y su vuelta atrás, antes que la de esta: la base lo exige
  const MIGRACION_RESTITUCIONES = 'migracion-mi-espacio-restituciones.sql';
  const ROLLBACK_RESTITUCIONES = 'rollback-mi-espacio-restituciones.sql';
  // Y la de la licencia por maternidad, que va después: el MODIFY de los días restituidos deja el tipo en diez valores, y esta
  // le vuelve a poner 'maternidad' al final
  const MIGRACION_MATERNIDAD = 'migracion-mi-espacio-maternidad.sql';
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const esDeLasTablas = (c) => TABLAS_FERIADOS.some(tabla => c.startsWith(`${tabla}.`));
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main)
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_FERIADOS}\``);
    await root.query(`CREATE DATABASE \`${BASE_FERIADOS}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_FERIADOS}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) {
      // Primero las tablas de los días restituidos: la foto apunta a los feriados
      await root.query(`
        DROP TABLE mi_espacio_restituibles;
        DROP TABLE mi_espacio_restituciones;
        DROP TABLE feriados_no_rige;
        DROP TABLE feriados;`);
    }
  };
  // Un feriado que se repite, cargado por un usuario, y un año en que no rige: lo que la vuelta atrás tiene que poder
  // borrar con las FK puestas
  const cargarDatos = async () => {
    const [{ insertId: usuario }] = await root.query(
      `INSERT INTO \`${BASE_FERIADOS}\`.usuarios (username, password_hash, nombre_completo, email, rol) VALUES ('t_admin', 'x', 't_admin', 't_admin@rpad.test', 'admin')`);
    const [{ insertId: feriado }] = await root.query(
      `INSERT INTO \`${BASE_FERIADOS}\`.feriados (fecha, nombre, tipo, se_repite, creado_por) VALUES ('2026-12-13', 'Feriado de prueba', 'municipal', 1, ?)`, [usuario]);
    await root.query(`INSERT INTO \`${BASE_FERIADOS}\`.feriados_no_rige (feriado_id, anio) VALUES (?, 2027)`, [feriado]);
  };
  const contarEn = async (tabla) => {
    const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM \`${BASE_FERIADOS}\`.\`${tabla}\``);
    return total;
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_FERIADOS}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y la migración solo agrega (nada de DROP, RENAME ni CHECK)', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
  });

  it('las cabeceras dicen la spec, el orden, que se puede repetir y cómo se deshace; el rollback, que se pierden los feriados', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-10-26-feriados-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-feriados\.sql/);
    assert.match(cabecera(ROLLBACK), /migracion-feriados\.sql/);
    assert.match(cabecera(ROLLBACK), /primero volver a subir los archivos anteriores/);
    assert.match(cabecera(ROLLBACK), /se pierden/i);
    // Lo que se pierde, dicho con su nombre (no alcanza con el del archivo)
    assert.match(cabecera(ROLLBACK), /los feriados cargados/);
    // Mientras estén los días restituidos, su vuelta atrás va antes (la foto apunta a feriados)
    assert.match(cabecera(ROLLBACK), /correr antes rollback-mi-espacio-restituciones\.sql/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('el rollback borra primero los años que no rigen y después los feriados: así no choca con la FK', () => {
    const borrados = [...codigo(ROLLBACK).matchAll(/DROP TABLE IF EXISTS `(\w+)`/gi)].map(m => m[1]);
    assert.deepEqual(borrados, ['feriados_no_rige', 'feriados']);
  });

  it('desde la estructura de main deja la de schema.sql y se puede repetir', async () => {
    await crearBase({ conLoNuevo: false });
    const anterior = await columnas(root, BASE_FERIADOS);
    assert.ok(!anterior.some(esDeLasTablas), 'la base de partida ya tiene las tablas');
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    // Y lo que se le sumó después: las tablas de los días restituidos y, después, el tipo de la licencia por maternidad
    await root.query(sql(MIGRACION_RESTITUCIONES));
    await root.query(sql(MIGRACION_MATERNIDAD));
    assert.deepEqual(await columnas(root, BASE_FERIADOS), await columnas(root, BASE_TEMPORAL));
    // Y también las claves foráneas y los índices, que las columnas no muestran del todo
    assert.deepEqual(await clavesAjenasDe(root, BASE_FERIADOS, TABLAS_FERIADOS), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_FERIADOS));
    assert.deepEqual(await indicesDe(root, BASE_FERIADOS, TABLAS_FERIADOS), await indicesDe(root, BASE_TEMPORAL, TABLAS_FERIADOS));
  });

  it('el rollback se puede repetir, deja la estructura de main sin borrar al usuario que cargó el feriado, y la migración la recupera', async () => {
    await crearBase({ conLoNuevo: true });
    await cargarDatos();
    // Primero la vuelta atrás de los días restituidos, como en el despliegue: la foto apunta a los feriados, y con ella puesta
    // la base no deja borrarlos
    await root.query(sql(ROLLBACK_RESTITUCIONES));
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin las dos tablas (ni lo de los días restituidos)
    const deMain = sinLosDiasRestituidos(await columnas(root, BASE_TEMPORAL)).filter(c => !esDeLasTablas(c));
    assert.deepEqual(await columnas(root, BASE_FERIADOS), deMain);
    // El usuario que había cargado el feriado sigue ahí
    assert.equal(await contarEn('usuarios'), 1);
    // Las migraciones vuelven a dejar exactamente la estructura de schema.sql
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION_RESTITUCIONES));
    await root.query(sql(MIGRACION_MATERNIDAD));
    assert.deepEqual(await columnas(root, BASE_FERIADOS), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_FERIADOS, TABLAS_FERIADOS), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_FERIADOS));
    assert.deepEqual(await indicesDe(root, BASE_FERIADOS, TABLAS_FERIADOS), await indicesDe(root, BASE_TEMPORAL, TABLAS_FERIADOS));
  });
});

// La precarga de los feriados de 2026 y 2027 (spec 2026-10-26-feriados, 5), con las fechas verificadas de
// docs/superpowers/specs/2026-10-26-feriados-fuentes.md (sección «Respuestas del usuario y lista para la precarga»). Sobre una
// base descartable creada con schema.sql: la forma, la fuente de cada fila, que se puede repetir y que deja exactamente esa lista
describe('migracion-feriados-datos.sql', () => {
  const BASE_DATOS = 'rpad_schema_feriados_datos_test';
  const RUTA = new URL('../database/updates/migracion-feriados-datos.sql', import.meta.url);
  // Se lee en cada test: si el archivo falta, falla cada uno y no el archivo de tests entero
  const archivo = () => fs.readFileSync(RUTA, 'utf8');
  const lineas = () => archivo().split(/\r?\n/);
  const esComentario = (linea) => linea.trim().startsWith('--');
  // Sin los comentarios: lo que de verdad se ejecuta
  const sentencias = () => lineas().filter(l => l.trim() && !esComentario(l));
  // La cabecera: los comentarios de antes de la primera sentencia (los renglones de las fuentes van más abajo)
  const cabecera = () => {
    const todas = lineas();
    const primera = todas.findIndex(l => l.trim() && !esComentario(l));
    return todas.slice(0, primera < 0 ? todas.length : primera).filter(l => l.startsWith('--')).join('\n');
  };
  const esInsert = (linea) => /^\s*INSERT\b/i.test(linea);
  const FORMA = /^INSERT INTO feriados \(fecha, nombre, tipo, trasladado_de, se_repite, creado_por\) SELECT '(\d{4}-\d{2}-\d{2})', '([^']+)', '(\w+)', (?:NULL|'(\d{4}-\d{2}-\d{2})'), ([01]), NULL FROM DUAL WHERE NOT EXISTS \(SELECT 1 FROM feriados WHERE fecha = '(\d{4}-\d{2}-\d{2})' AND nombre = '([^']+)'\);$/;
  // Uno por INSERT, en el orden del archivo: { fecha, nombre, tipo, trasladado_de, se_repite } y la fecha y el nombre del WHERE
  const inserts = () => sentencias().filter(esInsert).map((linea) => {
    const m = FORMA.exec(linea);
    assert.ok(m, `INSERT con una forma distinta de la acordada: ${linea}`);
    return {
      fecha: m[1], nombre: m[2], tipo: m[3], trasladado_de: m[4] ?? null, se_repite: Number(m[5]),
      dondeFecha: m[6], dondeNombre: m[7]
    };
  });
  // La consulta de verificación va comentada, en un solo renglón: -- SELECT … ;
  const verificacion = () => lineas().map(l => /^-- (SELECT .+;)$/.exec(l)?.[1]).filter(Boolean);

  // La lista para la precarga del archivo de fuentes, copiada a mano: [fecha, nombre, tipo, trasladado_de, se_repite]. Las que se
  // repiten (el 23/2, el 28/7 y el 8/11) van una sola vez, con la fecha de 2026
  const LISTA = [
    ['2026-01-02', 'Asueto administrativo municipal', 'no_laborable', null, 0],
    ['2026-02-16', 'Carnaval', 'nacional', null, 0],
    ['2026-02-17', 'Carnaval', 'nacional', null, 0],
    ['2026-02-23', 'Aniversario de Comodoro Rivadavia', 'municipal', null, 1],
    ['2026-03-23', 'Día no laborable con fines turísticos', 'no_laborable', null, 0],
    ['2026-04-02', 'Jueves Santo', 'no_laborable', null, 0],
    ['2026-04-03', 'Viernes Santo', 'nacional', null, 0],
    ['2026-04-30', 'Plebiscito de 1902', 'provincial', null, 0],
    ['2026-06-15', 'Paso a la Inmortalidad del General Don Martín Miguel de Güemes', 'nacional', '2026-06-17', 0],
    ['2026-07-10', 'Día no laborable con fines turísticos', 'no_laborable', null, 0],
    ['2026-07-28', 'Desembarco de los colonos galeses (Gesta galesa)', 'provincial', null, 1],
    ['2026-08-17', 'Paso a la Inmortalidad del General José de San Martín', 'nacional', null, 0],
    ['2026-10-12', 'Día del Respeto a la Diversidad Cultural', 'nacional', null, 0],
    ['2026-11-02', 'Jura de fidelidad a la Bandera Argentina de los pueblos tehuelches y mapuches', 'provincial', '2026-11-03', 0],
    ['2026-11-08', 'Día del Empleado Municipal', 'municipal', null, 1],
    ['2026-11-09', 'Visita de Su Santidad el Papa León XIV', 'nacional', null, 0],
    ['2026-11-23', 'Día de la Soberanía Nacional', 'nacional', '2026-11-20', 0],
    ['2026-12-07', 'Día no laborable con fines turísticos', 'no_laborable', null, 0],
    ['2026-12-13', 'Día del Petróleo Nacional', 'provincial', null, 0],
    ['2027-02-08', 'Carnaval', 'nacional', null, 0],
    ['2027-02-09', 'Carnaval', 'nacional', null, 0],
    ['2027-03-25', 'Jueves Santo', 'no_laborable', null, 0],
    ['2027-03-26', 'Viernes Santo', 'nacional', null, 0],
    ['2027-06-21', 'Paso a la Inmortalidad del General Don Martín Miguel de Güemes', 'nacional', '2027-06-17', 0],
    ['2027-08-16', 'Paso a la Inmortalidad del General José de San Martín', 'nacional', '2027-08-17', 0],
    ['2027-10-11', 'Día del Respeto a la Diversidad Cultural', 'nacional', '2027-10-12', 0],
    ['2027-11-01', 'Jura de fidelidad a la Bandera Argentina de los pueblos tehuelches y mapuches', 'provincial', '2027-11-03', 0],
    ['2027-12-13', 'Día del Petróleo Nacional', 'provincial', null, 0]
  ];
  const porFecha = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  const comoLista = (filas) => filas.map(f => [f.fecha, f.nombre, f.tipo, f.trasladado_de, f.se_repite]).sort(porFecha);

  // Una base con la estructura de schema.sql y un administrador, el que carga desde la pestaña; devuelve su id
  const crearBase = async () => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_DATOS}\``);
    await root.query(`CREATE DATABASE \`${BASE_DATOS}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_DATOS}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    const [{ insertId }] = await root.query(
      `INSERT INTO \`${BASE_DATOS}\`.usuarios (username, password_hash, nombre_completo, email, rol) VALUES ('t_admin', 'x', 't_admin', 't_admin@rpad.test', 'admin')`);
    return insertId;
  };
  const correr = async () => {
    await root.query(`USE \`${BASE_DATOS}\``);
    await root.query(archivo());
  };
  // Las filas de la base, con la forma de las reglas (la de services/feriadosDatos.js) más quién la cargó
  const filas = async () => {
    const [lista] = await root.query(
      `SELECT id, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, nombre, tipo, DATE_FORMAT(trasladado_de, '%Y-%m-%d') AS trasladado_de,
              se_repite, hasta_anio, activo, creado_por
         FROM \`${BASE_DATOS}\`.feriados ORDER BY fecha, id`);
    return lista.map(f => ({
      id: Number(f.id), fecha: f.fecha, nombre: f.nombre, tipo: f.tipo, trasladado_de: f.trasladado_de ?? null,
      se_repite: Number(f.se_repite), hasta_anio: f.hasta_anio === null ? null : Number(f.hasta_anio), activo: Number(f.activo),
      creado_por: f.creado_por === null ? null : Number(f.creado_por), no_rige: []
    }));
  };
  const cargarDesdeLaPestana = async (usuario, fecha, nombre, tipo) => {
    await root.query(`INSERT INTO \`${BASE_DATOS}\`.feriados (fecha, nombre, tipo, creado_por) VALUES (?, ?, ?, ?)`,
      [fecha, nombre, tipo, usuario]);
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_DATOS}\``);
  });

  it('existe y se pega tal cual en phpMyAdmin: empieza con SET NAMES utf8mb4 y solo escribe INSERT con la forma acordada (sin DELIMITER, USE, DROP, RENAME, CHECK, DELETE ni UPDATE)', () => {
    assert.ok(fs.existsSync(RUTA), 'falta database/updates/migracion-feriados-datos.sql');
    const [primera, ...resto] = sentencias();
    assert.equal(primera, 'SET NAMES utf8mb4;');
    assert.ok(resto.length > 0, 'no hay ningún INSERT');
    for (const linea of resto) assert.match(linea, FORMA, `sentencia inesperada: ${linea}`);
    assert.doesNotMatch(sentencias().join('\n'), /\b(DELIMITER|USE|DROP|RENAME|CHECK|DELETE|UPDATE)\b/i);
  });

  it('la cabecera dice la spec y el archivo de las fuentes, el orden, cómo se corre, que se puede repetir, que las que se repiten van una vez con la fecha de 2026, que lo no decretado se carga desde la pestaña y cómo se verifica', () => {
    const texto = cabecera();
    assert.match(texto, /docs\/superpowers\/specs\/2026-10-26-feriados-design\.md/);
    assert.match(texto, /docs\/superpowers\/specs\/2026-10-26-feriados-fuentes\.md/);
    assert.match(texto, /ORDEN: correr DESPUÉS de migracion-feriados\.sql/);
    assert.match(texto, /phpMyAdmin > base del RPAD > pestaña SQL/);
    assert.match(texto, /Se puede volver a correr/);
    assert.match(texto, /9 feriados nacionales fijos/);
    assert.match(texto, /una sola vez, con la fecha de 2026/);
    // Lo que todavía no está decretado no se inventa: se carga desde la pestaña cuando salga
    assert.match(texto, /desde Configuración → Feriados/);
    assert.match(texto, /fines turísticos de 2027/);
    assert.match(texto, /30\/04\/2027/);
    assert.match(texto, /13\/12\/2026/);
    assert.match(texto, /VERIFICACIÓN/);
    assert.match(texto, /Para deshacer: rollback-feriados\.sql/);
  });

  it('cada INSERT lleva arriba, en su propio renglón, «-- Fuente:» con la norma y un link, y cada fuente es la de un INSERT', () => {
    const todas = lineas();
    const posiciones = todas.map((l, i) => (esInsert(l) ? i : -1)).filter(i => i >= 0);
    assert.ok(posiciones.length > 0, 'no hay ningún INSERT');
    for (const i of posiciones) {
      assert.match(todas[i - 1] ?? '', /^-- Fuente: \S.*\(https:\/\/\S+\)/, `el INSERT del renglón ${i + 1} no tiene arriba su fuente`);
    }
    const fuentes = todas.map((l, i) => (/^\s*-- Fuente:/.test(l) ? i : -1)).filter(i => i >= 0);
    assert.deepEqual(fuentes.map(i => i + 1), posiciones, 'hay una fuente que no va justo arriba de un INSERT');
  });

  it('son las 28 filas de la lista de las fuentes (19 de 2026 y 9 de 2027), cada una con la misma fecha y el mismo nombre en el SELECT y en el NOT EXISTS, y todas pasan la validación de la pestaña', () => {
    const lista = inserts();
    assert.equal(lista.length, 28);
    for (const ins of lista) {
      assert.equal(ins.dondeFecha, ins.fecha, `el NOT EXISTS de ${ins.fecha} mira otra fecha: ${ins.dondeFecha}`);
      assert.equal(ins.dondeNombre, ins.nombre, `el NOT EXISTS de ${ins.fecha} mira otro nombre: ${ins.dondeNombre}`);
      // Lo que la API exigiría si se cargara desde la pestaña (un hoy de 2026: las fechas van hasta el 31/12/2027)
      const { datos, error } = validarFeriado(ins, '2026-10-26');
      assert.equal(error, null, `${ins.fecha} ${ins.nombre}: ${error?.mensaje}`);
      assert.deepEqual(datos, { fecha: ins.fecha, nombre: ins.nombre, tipo: ins.tipo, trasladado_de: ins.trasladado_de, se_repite: ins.se_repite });
    }
    assert.deepEqual(comoLista(lista), [...LISTA].sort(porFecha));
  });

  it('corrida dos veces sobre una base nueva deja exactamente las 28 filas, activas, sin quién las cargó y sin años que no rigen: la segunda no agrega ninguna', async () => {
    await crearBase();
    await correr();
    const primera = await filas();
    assert.equal(primera.length, 28);
    await correr();
    const segunda = await filas();
    assert.equal(segunda.length, primera.length);
    assert.deepEqual(segunda, primera);
    assert.deepEqual(comoLista(segunda), [...LISTA].sort(porFecha));
    for (const fila of segunda) {
      assert.equal(fila.activo, 1, `${fila.fecha} no quedó activa`);
      assert.equal(fila.creado_por, null, `${fila.fecha} quedó con quién la cargó`);
      assert.equal(fila.hasta_anio, null, `${fila.fecha} quedó con un hasta_anio`);
    }
    const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM \`${BASE_DATOS}\`.feriados_no_rige`);
    assert.equal(total, 0);
  });

  it('las fechas son todas de 2026 o 2027 (19 y 9); se repiten exactamente tres, el 23/2, el 28/7 y el 8/11, con la fecha de 2026; están los cuatro tipos, y el Jueves Santo de los dos años es no laborable', async () => {
    await crearBase();
    await correr();
    const lista = await filas();
    assert.ok(lista.every(f => /^202[67]-/.test(f.fecha)), 'hay una fecha que no es de 2026 ni de 2027');
    assert.equal(lista.filter(f => f.fecha.startsWith('2026-')).length, 19);
    assert.equal(lista.filter(f => f.fecha.startsWith('2027-')).length, 9);
    assert.deepEqual(lista.filter(f => f.se_repite === 1).map(f => f.fecha), ['2026-02-23', '2026-07-28', '2026-11-08']);
    assert.deepEqual([...new Set(lista.map(f => f.tipo))].sort(), [...TIPOS_FERIADO].sort());
    const juevesSanto = lista.filter(f => f.nombre === 'Jueves Santo');
    assert.deepEqual(juevesSanto.map(f => [f.fecha, f.tipo]), [['2026-04-02', 'no_laborable'], ['2027-03-25', 'no_laborable']]);
  });

  it('en la lista de 2027 de la pestaña, las 9 filas de 2027 más las tres que se repiten, proyectadas: el 23/2, el 28/7 y el 8/11', async () => {
    await crearBase();
    await correr();
    const lista = await filas();
    const deLaTabla = (anio) => feriadosDelAnio(lista, anio).filter(f => !f.fijo);
    assert.equal(deLaTabla(2026).length, 19);
    const de2027 = deLaTabla(2027);
    assert.equal(de2027.length, 12);
    assert.deepEqual(de2027.filter(f => f.se_repite === 1).map(f => [f.fecha, f.nombre]), [
      ['2027-02-23', 'Aniversario de Comodoro Rivadavia'],
      ['2027-07-28', 'Desembarco de los colonos galeses (Gesta galesa)'],
      ['2027-11-08', 'Día del Empleado Municipal']
    ]);
    assert.ok(de2027.every(f => f.rige), 'hay uno que en 2027 no rige');
  });

  it('no duplica lo que ya se cargó desde la pestaña con la misma fecha y el mismo nombre, sí carga el de otro nombre el mismo día, y una fila que se dio de baja no vuelve', async () => {
    const usuario = await crearBase();
    // Desde la pestaña, antes de correrla: uno igual a una fila de la precarga y otro distinto el mismo día que otra
    await cargarDesdeLaPestana(usuario, '2026-03-23', 'Día no laborable con fines turísticos', 'no_laborable');
    await cargarDesdeLaPestana(usuario, '2026-12-13', 'Otro feriado de prueba', 'municipal');
    await correr();
    let lista = await filas();
    assert.equal(lista.length, 28 + 1);
    const del23 = lista.filter(f => f.fecha === '2026-03-23');
    assert.equal(del23.length, 1);
    assert.equal(del23[0].creado_por, usuario, 'la del 23/3 no es la que se cargó desde la pestaña');
    assert.deepEqual(lista.filter(f => f.fecha === '2026-12-13').map(f => f.nombre).sort(), ['Día del Petróleo Nacional', 'Otro feriado de prueba']);
    // Una de la precarga se da de baja desde la pestaña: volver a correrla no la resucita ni carga otra
    const carnaval = lista.find(f => f.fecha === '2026-02-16');
    await root.query(`UPDATE \`${BASE_DATOS}\`.feriados SET activo = 0 WHERE id = ?`, [carnaval.id]);
    await correr();
    lista = await filas();
    assert.equal(lista.length, 28 + 1);
    assert.deepEqual(lista.filter(f => f.fecha === '2026-02-16').map(f => [f.id, f.activo]), [[carnaval.id, 0]]);
  });

  it('la consulta de verificación, comentada en un solo renglón al final: 28 filas, 19 de 2026, 9 de 2027 y 3 que se repiten, sin contar lo cargado desde la pestaña', async () => {
    const todas = lineas();
    const consultas = verificacion();
    assert.equal(consultas.length, 1);
    const ultimoInsert = todas.map((l, i) => (esInsert(l) ? i : -1)).filter(i => i >= 0).at(-1);
    assert.ok(todas.findIndex(l => l === `-- ${consultas[0]}`) > ultimoInsert, 'la verificación no está al final');
    const usuario = await crearBase();
    await cargarDesdeLaPestana(usuario, '2026-12-24', 'Asueto de prueba', 'no_laborable');
    await correr();
    await root.query(`USE \`${BASE_DATOS}\``);
    const [[fila]] = await root.query(consultas[0]);
    assert.deepEqual(Object.fromEntries(Object.entries(fila).map(([clave, valor]) => [clave, Number(valor)])),
      { filas: 28, de_2026: 19, de_2027: 9, se_repiten: 3 });
  });
});

// Mi espacio (spec 2026-10-26-mi-espacio-licencias-y-horas, 5): los años, el arranque, el saldo inicial, las licencias, las
// horas extras y los avisos de vencimiento enviados. La migración y su vuelta atrás, sobre una base descartable creada con
// schema.sql
describe('migracion-mi-espacio.sql', () => {
  const BASE_MI_ESPACIO = 'rpad_schema_mi_espacio_test';
  const MIGRACION = 'migracion-mi-espacio.sql';
  const ROLLBACK = 'rollback-mi-espacio.sql';
  // Lo que se le sumó después, con los días restituidos: el tipo 'restituidos' y las dos tablas, que apuntan a
  // mi_espacio_licencias. Su migración va después de esta, y su vuelta atrás, antes que la de esta: la base lo exige
  const MIGRACION_RESTITUCIONES = 'migracion-mi-espacio-restituciones.sql';
  const ROLLBACK_RESTITUCIONES = 'rollback-mi-espacio-restituciones.sql';
  const MIGRACION_ACUMULADAS = 'migracion-mi-espacio-horas-acumuladas.sql';
  const MIGRACION_FRANCO_PLAZO = 'migracion-mi-espacio-franco-plazo.sql';
  // Después de la del franco: su columna va después de mes_horas
  const MIGRACION_MATERNIDAD = 'migracion-mi-espacio-maternidad.sql';
  // Después de la de la maternidad: las horas de franquicia de cada año, en mi_espacio_anios (y el vínculo nuevo de usuarios)
  const MIGRACION_PLANTA_TRANSITORIA = 'migracion-planta-transitoria.sql';
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const esDeLasTablas = (c) => TABLAS_MI_ESPACIO.some(tabla => c.startsWith(`${tabla}.`));
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main)
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_MI_ESPACIO}\``);
    await root.query(`CREATE DATABASE \`${BASE_MI_ESPACIO}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_MI_ESPACIO}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) {
      // Primero las tablas de los días restituidos: apuntan a mi_espacio_licencias
      await root.query([...TABLAS_MI_ESPACIO, ...TABLAS_MI_ESPACIO_RESTITUCIONES].reverse().map(tabla => `DROP TABLE ${tabla};`).join('\n'));
    }
  };
  // Una persona con una licencia de Configuración y una fila en cada tabla, con la licencia de Mi espacio apuntando a la de
  // Configuración: lo que la vuelta atrás tiene que poder borrar con las FK puestas
  const cargarDatos = async () => {
    const [{ insertId: usuario }] = await root.query(
      `INSERT INTO \`${BASE_MI_ESPACIO}\`.usuarios (username, password_hash, nombre_completo, email, rol) VALUES ('t_admin', 'x', 'Persona de Prueba', 't_admin@rpad.test', 'admin')`);
    const [{ insertId: oficial }] = await root.query(
      `INSERT INTO \`${BASE_MI_ESPACIO}\`.usuarios_licencias (usuario_id, desde, hasta, creado_por) VALUES (?, '2026-11-03', '2026-11-05', ?)`, [usuario, usuario]);
    await root.query(`INSERT INTO \`${BASE_MI_ESPACIO}\`.mi_espacio_anios (usuario_id, anio, dias_vacaciones, estudios) VALUES (?, 2026, 20, 'universitario')`, [usuario]);
    await root.query(`INSERT INTO \`${BASE_MI_ESPACIO}\`.mi_espacio_arranque (usuario_id, fecha) VALUES (?, '2026-10-26')`, [usuario]);
    await root.query(`INSERT INTO \`${BASE_MI_ESPACIO}\`.mi_espacio_saldos (usuario_id, concepto, anio, cantidad) VALUES (?, 'franquicias', 2026, 10.5)`, [usuario]);
    await root.query(
      `INSERT INTO \`${BASE_MI_ESPACIO}\`.mi_espacio_licencias (usuario_id, tipo, desde, hasta, licencia_oficial_id, oficial) VALUES (?, 'vacaciones', '2026-11-03', '2026-11-05', ?, 'creada')`,
      [usuario, oficial]);
    await root.query(`INSERT INTO \`${BASE_MI_ESPACIO}\`.mi_espacio_horas_extras (usuario_id, fecha, desde, hasta) VALUES (?, '2026-10-20', '19:00', '22:00')`, [usuario]);
    await root.query(`INSERT INTO \`${BASE_MI_ESPACIO}\`.mi_espacio_avisos (usuario_id, clave, enviado_at) VALUES (?, 'horas-2026-10', '2026-10-26 08:15:00')`, [usuario]);
    return { usuario, oficial };
  };
  const contarEn = async (tabla) => {
    const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM \`${BASE_MI_ESPACIO}\`.\`${tabla}\``);
    return total;
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_MI_ESPACIO}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y la migración solo agrega (nada de DROP, RENAME ni CHECK)', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
  });

  it('las cabeceras dicen la spec, el orden, que se puede repetir y cómo se deshace; el rollback, que se pierde lo cargado y que lo de Configuración queda', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-10-26-mi-espacio-licencias-y-horas-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código/);
    assert.match(cabecera(MIGRACION), /después de migracion-feriados\.sql/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-mi-espacio\.sql/);
    assert.match(cabecera(ROLLBACK), /migracion-mi-espacio\.sql/);
    assert.match(cabecera(ROLLBACK), /primero volver a subir los archivos anteriores/);
    assert.match(cabecera(ROLLBACK), /se pierden/i);
    assert.match(cabecera(ROLLBACK), /Las licencias que pasaron a Configuración → Licencias quedan allí/);
    // Mientras estén los días restituidos, su vuelta atrás va antes (los pedidos y la foto apuntan a mi_espacio_licencias)
    assert.match(cabecera(ROLLBACK), /correr antes rollback-mi-espacio-restituciones\.sql/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('el rollback solo borra las seis tablas, en orden inverso: no toca usuarios_licencias ni ninguna otra', () => {
    const borrados = [...codigo(ROLLBACK).matchAll(/DROP TABLE IF EXISTS `(\w+)`/gi)].map(m => m[1]);
    assert.deepEqual(borrados, [...TABLAS_MI_ESPACIO].reverse());
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELETE|UPDATE|ALTER|TRUNCATE|INSERT)\b/i);
  });

  it('desde la estructura de main deja la de schema.sql y se puede repetir', async () => {
    await crearBase({ conLoNuevo: false });
    const anterior = await columnas(root, BASE_MI_ESPACIO);
    assert.ok(!anterior.some(esDeLasTablas), 'la base de partida ya tiene las tablas');
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    // Y lo que se le sumó después: el tipo 'restituidos', las tablas de los días restituidos, las horas acumuladas, el mes de
    // las horas de un franco, la licencia por maternidad (el tipo y la fecha probable de parto) y las horas de franquicia de
    // cada año
    await root.query(sql(MIGRACION_RESTITUCIONES));
    await root.query(sql(MIGRACION_ACUMULADAS));
    await root.query(sql(MIGRACION_FRANCO_PLAZO));
    await root.query(sql(MIGRACION_MATERNIDAD));
    await root.query(sql(MIGRACION_PLANTA_TRANSITORIA));
    assert.deepEqual(await columnas(root, BASE_MI_ESPACIO), await columnas(root, BASE_TEMPORAL));
    // Y también las claves foráneas, los índices, el motor y la colación, que las columnas no muestran
    assert.deepEqual(await clavesAjenasDe(root, BASE_MI_ESPACIO, TABLAS_MI_ESPACIO), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO));
    assert.deepEqual(await indicesDe(root, BASE_MI_ESPACIO, TABLAS_MI_ESPACIO), await indicesDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO));
    assert.deepEqual(await motoresDe(root, BASE_MI_ESPACIO, TABLAS_MI_ESPACIO), await motoresDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO));
  });

  it('el rollback se puede repetir, deja la estructura de main sin borrar a la persona ni la licencia de Configuración a la que apuntaba, y la migración la recupera', async () => {
    await crearBase({ conLoNuevo: true });
    const { usuario, oficial } = await cargarDatos();
    for (const tabla of TABLAS_MI_ESPACIO) assert.equal(await contarEn(tabla), 1, tabla);
    // Primero la vuelta atrás de los días restituidos, como en el despliegue: sus tablas apuntan a mi_espacio_licencias, y con
    // ellas puestas la base no deja borrarla
    await root.query(sql(ROLLBACK_RESTITUCIONES));
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin las seis tablas (ni las de los días restituidos)
    const deMain = sinLosDiasRestituidos(await columnas(root, BASE_TEMPORAL)).filter(c => !esDeLasTablas(c));
    assert.deepEqual(await columnas(root, BASE_MI_ESPACIO), deMain);
    // La persona y la licencia que había pasado a Configuración siguen ahí, tal cual
    assert.equal(await contarEn('usuarios'), 1);
    const [licencias] = await root.query(
      `SELECT id, usuario_id, DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta, anulada
       FROM \`${BASE_MI_ESPACIO}\`.usuarios_licencias`);
    assert.deepEqual(licencias.map(l => ({ ...l })), [{ id: oficial, usuario_id: usuario, desde: '2026-11-03', hasta: '2026-11-05', anulada: 0 }]);
    // Las migraciones vuelven a dejar exactamente la estructura de schema.sql
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION_RESTITUCIONES));
    await root.query(sql(MIGRACION_ACUMULADAS));
    await root.query(sql(MIGRACION_FRANCO_PLAZO));
    await root.query(sql(MIGRACION_MATERNIDAD));
    await root.query(sql(MIGRACION_PLANTA_TRANSITORIA));
    assert.deepEqual(await columnas(root, BASE_MI_ESPACIO), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_MI_ESPACIO, TABLAS_MI_ESPACIO), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO));
    assert.deepEqual(await indicesDe(root, BASE_MI_ESPACIO, TABLAS_MI_ESPACIO), await indicesDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO));
    assert.deepEqual(await motoresDe(root, BASE_MI_ESPACIO, TABLAS_MI_ESPACIO), await motoresDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO));
  });
});

// La agenda de Mi espacio (spec 2026-10-26-mi-espacio-agenda, 3): los eventos, con quién se comparte cada uno, los emails
// enviados y la última corrida de los recordatorios. La migración y su vuelta atrás, sobre una base descartable creada con
// schema.sql
describe('migracion-mi-espacio-agenda.sql', () => {
  const BASE_MI_ESPACIO_AGENDA = 'rpad_schema_mi_espacio_agenda_test';
  const MIGRACION = 'migracion-mi-espacio-agenda.sql';
  const ROLLBACK = 'rollback-mi-espacio-agenda.sql';
  // Lo que se le sumó después, con el evento Personal (Público): las tres columnas de los eventos y mi_espacio_evento_vistas.
  // Su migración va después de esta, y su vuelta atrás, antes que la de esta
  const MIGRACION_PUBLICO = 'migracion-mi-espacio-evento-publico.sql';
  // Lo del aviso diario (spec 2026-11-04-agenda-aviso-y-dependencia, 9): mi_espacio_evento_informados apunta a los eventos
  const MIGRACION_DIARIO = 'migracion-mi-espacio-eventos-diario.sql';
  const ROLLBACK_DIARIO = 'rollback-mi-espacio-eventos-diario.sql';
  // El aviso por mail optativo (spec 2026-11-27-evento-mail-optativo, 9): una columna de los eventos. Su vuelta atrás va antes que
  // la del aviso diario
  const MIGRACION_AVISO_POR_MAIL = 'migracion-mi-espacio-evento-aviso-por-mail.sql';
  const ROLLBACK_AVISO_POR_MAIL = 'rollback-mi-espacio-evento-aviso-por-mail.sql';
  const esDelAvisoDiario = (c) => ['usuarios.depende_de ', 'usuarios.eventos_por_mail ', 'mi_espacio_diario_envios.', 'mi_espacio_evento_informados.'].some(inicio => c.startsWith(inicio));
  const ROLLBACK_PUBLICO = 'rollback-mi-espacio-evento-publico.sql';
  // Las cuatro tablas de esta migración: mi_espacio_evento_vistas, la última de la lista, es de la del evento Personal (Público)
  const TABLAS_DE_LA_MIGRACION = TABLAS_MI_ESPACIO_AGENDA.filter(tabla => tabla !== 'mi_espacio_evento_vistas');
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const esDeLasTablas = (c) => TABLAS_MI_ESPACIO_AGENDA.some(tabla => c.startsWith(`${tabla}.`));
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main): sin ninguna tabla de la
  // agenda, primero mi_espacio_evento_vistas (apunta a los eventos)
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_MI_ESPACIO_AGENDA}\``);
    await root.query(`CREATE DATABASE \`${BASE_MI_ESPACIO_AGENDA}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_MI_ESPACIO_AGENDA}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) {
      await root.query(['DROP TABLE mi_espacio_evento_informados;', ...[...TABLAS_MI_ESPACIO_AGENDA].reverse().map(tabla => `DROP TABLE ${tabla};`)].join('\n'));
    }
  };
  // Quien crea el evento, una persona invitada y el evento compartido con ella
  const cargarEvento = async () => {
    const [{ insertId: creadora }] = await root.query(
      `INSERT INTO \`${BASE_MI_ESPACIO_AGENDA}\`.usuarios (username, password_hash, nombre_completo, email, rol) VALUES ('t_admin', 'x', 'Persona de Prueba', 't_admin@rpad.test', 'admin')`);
    const [{ insertId: invitada }] = await root.query(
      `INSERT INTO \`${BASE_MI_ESPACIO_AGENDA}\`.usuarios (username, password_hash, nombre_completo, email, rol) VALUES ('t_editor', 'x', 'Test Editor', 't_editor@rpad.test', 'editor')`);
    const [{ insertId: evento }] = await root.query(
      `INSERT INTO \`${BASE_MI_ESPACIO_AGENDA}\`.mi_espacio_eventos (creado_por, titulo, detalle, fecha, desde, hasta, compartido) VALUES (?, 'Reunión de equipo', 'En la sala grande', '2026-10-27', '10:00', '11:00', 1)`,
      [creadora]);
    return { creadora, invitada, evento };
  };
  // Una fila en cada tabla: lo que la vuelta atrás tiene que poder borrar con las FK puestas
  const cargarDatos = async () => {
    const { evento, invitada } = await cargarEvento();
    await root.query(`INSERT INTO \`${BASE_MI_ESPACIO_AGENDA}\`.mi_espacio_evento_personas (evento_id, usuario_id, sin_recordatorio) VALUES (?, ?, 1)`, [evento, invitada]);
    await root.query(
      `INSERT INTO \`${BASE_MI_ESPACIO_AGENDA}\`.mi_espacio_evento_envios (evento_id, usuario_id, tipo, para, enviado_at, success) VALUES (?, ?, 'invitacion', '2026-10-27 10:00:00', '2026-10-26 09:12:00', 1)`,
      [evento, invitada]);
    await root.query(
      `INSERT INTO \`${BASE_MI_ESPACIO_AGENDA}\`.mi_espacio_eventos_corridas (id, inicio_at, fin_at, resultado, con_errores) VALUES (1, '2026-10-27 08:30:00', '2026-10-27 08:30:04', 'Recordatorios enviados: 1. Fallidos: 0.', 0)`);
  };
  const contarEn = async (tabla) => {
    const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM \`${BASE_MI_ESPACIO_AGENDA}\`.\`${tabla}\``);
    return total;
  };
  // La misma estructura que schema.sql: las columnas y también las claves foráneas, los índices, el motor, la colación y la
  // columna generada, que las columnas no muestran
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_MI_ESPACIO_AGENDA), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_MI_ESPACIO_AGENDA, TABLAS_MI_ESPACIO_AGENDA), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_AGENDA));
    assert.deepEqual(await indicesDe(root, BASE_MI_ESPACIO_AGENDA, TABLAS_MI_ESPACIO_AGENDA), await indicesDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_AGENDA));
    assert.deepEqual(await motoresDe(root, BASE_MI_ESPACIO_AGENDA, TABLAS_MI_ESPACIO_AGENDA), await motoresDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_AGENDA));
    assert.deepEqual(await generadasDe(root, BASE_MI_ESPACIO_AGENDA, TABLAS_MI_ESPACIO_AGENDA), await generadasDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_AGENDA));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_MI_ESPACIO_AGENDA}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y la migración solo agrega (nada de DROP, RENAME ni CHECK)', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
    // Los acentos de los comentarios y de los datos llegan bien desde phpMyAdmin
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
  });

  it('las cabeceras dicen la spec, el orden, que se puede repetir y cómo se deshace; el rollback, que se pierden los eventos', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-10-26-mi-espacio-agenda-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código/);
    assert.match(cabecera(MIGRACION), /después de migracion-mi-espacio\.sql/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-mi-espacio-agenda\.sql/);
    assert.match(cabecera(ROLLBACK), /migracion-mi-espacio-agenda\.sql/);
    assert.match(cabecera(ROLLBACK), /primero volver a subir los archivos anteriores/);
    assert.match(cabecera(ROLLBACK), /se pierden/i);
    // Lo que se pierde, dicho con su nombre (no alcanza con el del archivo)
    assert.match(cabecera(ROLLBACK), /los eventos de la agenda/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('el rollback solo borra las cuatro tablas, en orden inverso (corridas, envíos, personas y eventos): no toca usuarios ni ninguna otra', () => {
    const borrados = [...codigo(ROLLBACK).matchAll(/DROP TABLE IF EXISTS `(\w+)`/gi)].map(m => m[1]);
    assert.deepEqual(borrados, [...TABLAS_DE_LA_MIGRACION].reverse());
    assert.deepEqual(borrados, ['mi_espacio_eventos_corridas', 'mi_espacio_evento_envios', 'mi_espacio_evento_personas', 'mi_espacio_eventos']);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELETE|UPDATE|ALTER|TRUNCATE|INSERT)\b/i);
  });

  it('desde la estructura de main deja la de schema.sql y se puede repetir', async () => {
    await crearBase({ conLoNuevo: false });
    const anterior = await columnas(root, BASE_MI_ESPACIO_AGENDA);
    assert.ok(!anterior.some(esDeLasTablas), 'la base de partida ya tiene las tablas');
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    // Y lo que se le sumó después: las tres columnas del evento Personal (Público) y a quién se le muestra, lo del aviso diario y el
    // aviso por mail optativo
    await root.query(sql(MIGRACION_PUBLICO));
    await root.query(sql(MIGRACION_DIARIO));
    await root.query(sql(MIGRACION_AVISO_POR_MAIL));
    await comoSchema();
  });

  it('el rollback se puede repetir, deja la estructura de main sin borrar a las personas, y la migración la recupera', async () => {
    await crearBase({ conLoNuevo: true });
    await cargarDatos();
    for (const tabla of TABLAS_DE_LA_MIGRACION) assert.equal(await contarEn(tabla), 1, tabla);
    // Primero las vueltas atrás de lo que se le sumó después, como en el despliegue: mi_espacio_evento_informados y
    // mi_espacio_evento_vistas apuntan a los eventos, y con ellas puestas la base no deja borrarlos
    await root.query(sql(ROLLBACK_AVISO_POR_MAIL));
    await root.query(sql(ROLLBACK_DIARIO));
    await root.query(sql(ROLLBACK_PUBLICO));
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin las tablas de la agenda
    const deMain = (await columnas(root, BASE_TEMPORAL)).filter(c => !esDeLasTablas(c) && !esDelAvisoDiario(c));
    assert.deepEqual(await columnas(root, BASE_MI_ESPACIO_AGENDA), deMain);
    // Quien creó el evento y la persona invitada siguen ahí
    assert.equal(await contarEn('usuarios'), 2);
    // Las cuatro migraciones vuelven a dejar exactamente la estructura de schema.sql
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION_PUBLICO));
    await root.query(sql(MIGRACION_DIARIO));
    await root.query(sql(MIGRACION_AVISO_POR_MAIL));
    await comoSchema();
  });

  // Un recordatorio no se repite (spec, sección 3): la corrida lo reserva con un INSERT IGNORE sobre la clave única, que vale
  // solo para los recordatorios. Con la estructura de schema.sql y con la de la migración
  for (const origen of ['schema.sql', 'la migración']) {
    it(`la clave única vale solo para los recordatorios (${origen})`, async () => {
      await crearBase({ conLoNuevo: origen === 'schema.sql' });
      if (origen === 'la migración') await root.query(sql(MIGRACION));
      const { creadora, invitada, evento } = await cargarEvento();
      const reservar = async (tipo, para, usuario = invitada) => {
        const [resultado] = await root.query(
          `INSERT IGNORE INTO \`${BASE_MI_ESPACIO_AGENDA}\`.mi_espacio_evento_envios (evento_id, usuario_id, tipo, para) VALUES (?, ?, ?, ?)`,
          [evento, usuario, tipo, para]);
        return resultado.affectedRows;
      };
      assert.equal(await reservar('recordatorio', '2026-10-27 10:00:00'), 1);
      // La corrida siguiente no lo vuelve a reservar
      assert.equal(await reservar('recordatorio', '2026-10-27 10:00:00'), 0);
      // A otra persona del mismo evento le toca el suyo
      assert.equal(await reservar('recordatorio', '2026-10-27 10:00:00', creadora), 1);
      // Si el evento cambia de hora, cambia el momento y el recordatorio vuelve a salir
      assert.equal(await reservar('recordatorio', '2026-10-27 11:00:00'), 1);
      // Las invitaciones, los cambios y las cancelaciones no tienen clave única: dos iguales entran
      for (const tipo of ['invitacion', 'invitacion', 'cambio', 'cambio', 'cancelacion', 'cancelacion']) {
        assert.equal(await reservar(tipo, '2026-10-27 10:00:00'), 1, tipo);
      }
      const [filas] = await root.query(
        `SELECT tipo, recordatorio_unico, success, enviado_at FROM \`${BASE_MI_ESPACIO_AGENDA}\`.mi_espacio_evento_envios ORDER BY id`);
      // Reservados: sin enviar todavía (enviado_at NULL) y sin éxito; recordatorio_unico, 1 solo en los recordatorios
      assert.deepEqual(filas.map(f => `${f.tipo} ${f.recordatorio_unico} ${f.success} ${f.enviado_at}`), [
        'recordatorio 1 0 null',
        'recordatorio 1 0 null',
        'recordatorio 1 0 null',
        'invitacion null 0 null',
        'invitacion null 0 null',
        'cambio null 0 null',
        'cambio null 0 null',
        'cancelacion null 0 null',
        'cancelacion null 0 null'
      ]);
    });
  }
});

// La planilla de horas extras de contrato de Mi espacio (spec 2026-10-27-mi-espacio-horas, 6 y 11): una fila por persona y
// día, con la salida y la entrada. La migración y su vuelta atrás, sobre una base descartable creada con schema.sql
describe('migracion-mi-espacio-horas.sql', () => {
  const BASE_MI_ESPACIO_HORAS = 'rpad_schema_mi_espacio_horas_test';
  const MIGRACION = 'migracion-mi-espacio-horas.sql';
  const ROLLBACK = 'rollback-mi-espacio-horas.sql';
  // Lo que se le sumó después, con «Sumar a {mes anterior}»: la columna al_mes_anterior. Su migración va después de esta, y su
  // vuelta atrás, antes que la de esta
  const MIGRACION_MES_ANTERIOR = 'migracion-mi-espacio-horas-mes-anterior.sql';
  const ROLLBACK_MES_ANTERIOR = 'rollback-mi-espacio-horas-mes-anterior.sql';
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const esDeLasTablas = (c) => TABLAS_MI_ESPACIO_HORAS.some(tabla => c.startsWith(`${tabla}.`));
  const enLaBase = (tabla) => `\`${BASE_MI_ESPACIO_HORAS}\`.\`${tabla}\``;
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main)
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_MI_ESPACIO_HORAS}\``);
    await root.query(`CREATE DATABASE \`${BASE_MI_ESPACIO_HORAS}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_MI_ESPACIO_HORAS}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) {
      await root.query([...TABLAS_MI_ESPACIO_HORAS].reverse().map(tabla => `DROP TABLE ${tabla};`).join('\n'));
    }
  };
  // Una persona de contrato (inventada) con unas horas extras de planta de antes y una salida de la planilla, sin entrada
  const cargarDatos = async () => {
    const [{ insertId: usuario }] = await root.query(
      `INSERT INTO ${enLaBase('usuarios')} (username, password_hash, nombre_completo, email, rol, vinculo) VALUES ('t_editor', 'x', 'Carla Benítez', 't_editor@rpad.test', 'editor', 'contrato')`);
    await root.query(`INSERT INTO ${enLaBase('mi_espacio_horas_extras')} (usuario_id, fecha, desde, hasta) VALUES (?, '2026-09-14', '19:00', '22:00')`, [usuario]);
    await root.query(`INSERT INTO ${enLaBase('mi_espacio_salidas')} (usuario_id, fecha, salida, nota) VALUES (?, '2026-10-05', '16:20', 'Cierre del mes')`, [usuario]);
    return { usuario };
  };
  const contarEn = async (tabla) => {
    const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM ${enLaBase(tabla)}`);
    return total;
  };
  // La misma estructura que schema.sql: las columnas y también las claves foráneas, los índices, el motor y la colación, que
  // las columnas no muestran
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_MI_ESPACIO_HORAS), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_MI_ESPACIO_HORAS, TABLAS_MI_ESPACIO_HORAS), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_HORAS));
    assert.deepEqual(await indicesDe(root, BASE_MI_ESPACIO_HORAS, TABLAS_MI_ESPACIO_HORAS), await indicesDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_HORAS));
    assert.deepEqual(await motoresDe(root, BASE_MI_ESPACIO_HORAS, TABLAS_MI_ESPACIO_HORAS), await motoresDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_HORAS));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_MI_ESPACIO_HORAS}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y la migración solo agrega (nada de DROP, RENAME ni CHECK)', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
    // Los acentos de los comentarios llegan bien desde phpMyAdmin
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    // Lo único que se ejecuta, además de SET NAMES: la tabla, si todavía no está
    const sentencias = codigo(MIGRACION).split(';').map(s => s.trim()).filter(Boolean);
    assert.equal(sentencias.length, 2, sentencias.join('\n---\n'));
    assert.match(sentencias[1], /^CREATE TABLE IF NOT EXISTS `mi_espacio_salidas`/);
  });

  it('las cabeceras dicen la spec, la consulta previa, el orden, que se puede repetir y cómo se deshace; el rollback, que se pierde lo cargado en la planilla', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-10-27-mi-espacio-horas-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    // La consulta de antes (spec, sección 11): ninguna persona de contrato con horas extras de planta activas
    assert.match(cabecera(MIGRACION),
      /SELECT COUNT\(\*\) FROM mi_espacio_horas_extras h JOIN usuarios u ON u\.id = h\.usuario_id WHERE h\.activo = 1 AND u\.vinculo = 'contrato';/);
    assert.match(cabecera(MIGRACION), /tiene que dar 0/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código/);
    assert.match(cabecera(MIGRACION), /después de migracion-mi-espacio-agenda\.sql/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-mi-espacio-horas\.sql/);
    assert.match(cabecera(ROLLBACK), /migracion-mi-espacio-horas\.sql/);
    assert.match(cabecera(ROLLBACK), /primero volver a subir los archivos anteriores/);
    assert.match(cabecera(ROLLBACK), /se pierde/i);
    // Lo que se pierde, dicho con su nombre (no alcanza con el del archivo), y lo que queda
    assert.match(cabecera(ROLLBACK), /lo cargado en la planilla/);
    assert.match(cabecera(ROLLBACK), /mi_espacio_horas_extras/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('el rollback solo borra mi_espacio_salidas: no toca las horas extras de planta, usuarios ni ninguna otra', () => {
    const borrados = [...codigo(ROLLBACK).matchAll(/DROP TABLE IF EXISTS `(\w+)`/gi)].map(m => m[1]);
    assert.deepEqual(borrados, ['mi_espacio_salidas']);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELETE|UPDATE|ALTER|TRUNCATE|INSERT)\b/i);
  });

  it('desde la estructura de main deja la de schema.sql y se puede repetir', async () => {
    await crearBase({ conLoNuevo: false });
    const anterior = await columnas(root, BASE_MI_ESPACIO_HORAS);
    assert.ok(!anterior.some(esDeLasTablas), 'la base de partida ya tiene la tabla');
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    // Y lo que se le sumó después: la columna del tilde «Sumar a {mes anterior}»
    await root.query(sql(MIGRACION_MES_ANTERIOR));
    await comoSchema();
  });

  it('el rollback se puede repetir, deja la estructura de main sin borrar a la persona ni sus horas extras de planta, y la migración la recupera', async () => {
    await crearBase({ conLoNuevo: true });
    await cargarDatos();
    assert.equal(await contarEn('mi_espacio_salidas'), 1);
    // Primero la vuelta atrás de «Sumar a {mes anterior}», como en el despliegue (la base no lo exige: la tabla se borra entera)
    await root.query(sql(ROLLBACK_MES_ANTERIOR));
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin la tabla
    const deMain = (await columnas(root, BASE_TEMPORAL)).filter(c => !esDeLasTablas(c));
    assert.deepEqual(await columnas(root, BASE_MI_ESPACIO_HORAS), deMain);
    assert.equal(await contarEn('usuarios'), 1);
    assert.equal(await contarEn('mi_espacio_horas_extras'), 1);
    // Las dos migraciones vuelven a dejar exactamente la estructura de schema.sql
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION_MES_ANTERIOR));
    await comoSchema();
  });

  // Una fila por persona y día (spec, sección 6): el guardado de la planilla es un INSERT … ON DUPLICATE KEY UPDATE, que
  // vuelve a activar una fila dada de baja; borrar a la persona borra sus salidas. Con la estructura de schema.sql y con la
  // de la migración
  for (const origen of ['schema.sql', 'la migración']) {
    it(`una fila por persona y día, y borrar a la persona borra sus salidas (${origen})`, async () => {
      await crearBase({ conLoNuevo: origen === 'schema.sql' });
      if (origen === 'la migración') await root.query(sql(MIGRACION));
      const { usuario } = await cargarDatos();
      // El mismo día otra vez, con un INSERT a secas: la clave única lo frena
      await assert.rejects(
        root.query(`INSERT INTO ${enLaBase('mi_espacio_salidas')} (usuario_id, fecha, salida) VALUES (?, '2026-10-05', '17:00')`, [usuario]),
        { code: 'ER_DUP_ENTRY' });
      // Dado de baja y vuelto a guardar: la misma fila, activa otra vez y con lo nuevo
      await root.query(`UPDATE ${enLaBase('mi_espacio_salidas')} SET activo = 0 WHERE usuario_id = ?`, [usuario]);
      await root.query(
        `INSERT INTO ${enLaBase('mi_espacio_salidas')} (usuario_id, fecha, entrada, salida, nota) VALUES (?, '2026-10-05', '08:02', '17:00', NULL)
         ON DUPLICATE KEY UPDATE entrada = VALUES(entrada), salida = VALUES(salida), nota = VALUES(nota), activo = 1`, [usuario]);
      // Otro día de la misma persona entra
      await root.query(`INSERT INTO ${enLaBase('mi_espacio_salidas')} (usuario_id, fecha, salida) VALUES (?, '2026-10-06', '15:46')`, [usuario]);
      const [filas] = await root.query(
        `SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, TIME_FORMAT(entrada, '%H:%i') AS entrada,
                TIME_FORMAT(salida, '%H:%i') AS salida, nota, activo
         FROM ${enLaBase('mi_espacio_salidas')} ORDER BY fecha`);
      assert.deepEqual(filas.map(f => ({ ...f })), [
        { fecha: '2026-10-05', entrada: '08:02', salida: '17:00', nota: null, activo: 1 },
        { fecha: '2026-10-06', entrada: null, salida: '15:46', nota: null, activo: 1 }
      ]);
      await root.query(`DELETE FROM ${enLaBase('usuarios')} WHERE id = ?`, [usuario]);
      assert.equal(await contarEn('mi_espacio_salidas'), 0);
    });
  }
});

// El evento Personal (Público) de la agenda de Mi espacio (spec 2026-10-29-mi-espacio-evento-publico, 6.1 y 8): tres columnas
// de mi_espacio_eventos (publico, publico_todos y texto_publico) y a quién se le muestra un Público con personas elegidas
// (mi_espacio_evento_vistas). La migración y su vuelta atrás, sobre una base descartable creada con schema.sql
describe('migracion-mi-espacio-evento-publico.sql', () => {
  const BASE_EVENTO_PUBLICO = 'rpad_schema_mi_espacio_evento_publico_test';
  const MIGRACION = 'migracion-mi-espacio-evento-publico.sql';
  const ROLLBACK = 'rollback-mi-espacio-evento-publico.sql';
  const TABLA_NUEVA = 'mi_espacio_evento_vistas';
  // En el orden de la tabla: van después de para_todos
  const COLUMNAS_NUEVAS = ['publico', 'publico_todos', 'texto_publico'];
  // Las dos tablas que cambian, para comparar lo que las columnas no muestran
  const TABLAS_QUE_CAMBIAN = ['mi_espacio_eventos', TABLA_NUEVA];
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const sentencias = (archivo) => codigo(archivo).split(';').map(s => s.trim()).filter(Boolean);
  const enLaBase = (tabla) => `\`${BASE_EVENTO_PUBLICO}\`.\`${tabla}\``;
  const esLoNuevo = (c) => c.startsWith(`${TABLA_NUEVA}.`) || COLUMNAS_NUEVAS.some(columna => c.startsWith(`mi_espacio_eventos.${columna} `));
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main): sin la tabla nueva ni
  // las tres columnas
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_EVENTO_PUBLICO}\``);
    await root.query(`CREATE DATABASE \`${BASE_EVENTO_PUBLICO}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_EVENTO_PUBLICO}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) {
      await root.query(`DROP TABLE ${TABLA_NUEVA};
        ALTER TABLE mi_espacio_eventos ${[...COLUMNAS_NUEVAS].reverse().map(columna => `DROP COLUMN ${columna}`).join(', ')};`);
    }
  };
  // Quien lo crea (un lector: un Público lo puede crear cualquier rol), las dos personas a las que se les muestra y el
  // Público, con compartido y para_todos en 0, como lo guarda la API
  const cargarPublico = async () => {
    const persona = async (rol) => {
      const [{ insertId }] = await root.query(
        `INSERT INTO ${enLaBase('usuarios')} (username, password_hash, nombre_completo, email, rol) VALUES (?, 'x', ?, ?, ?)`,
        [`t_${rol}`, `Test ${rol}`, `t_${rol}@rpad.test`, rol]);
      return insertId;
    };
    const creadora = await persona('lector');
    const vistas = [await persona('colaborador'), await persona('editor')];
    const [{ insertId: evento }] = await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_eventos')} (creado_por, titulo, detalle, fecha, desde, publico, texto_publico) VALUES (?, 'Control anual', 'Llevar los estudios', '2026-11-12', '09:30', 1, 'Turno médico')`,
      [creadora]);
    for (const usuario of vistas) {
      await root.query(`INSERT INTO ${enLaBase(TABLA_NUEVA)} (evento_id, usuario_id) VALUES (?, ?)`, [evento, usuario]);
    }
    return { creadora, vistas, evento };
  };
  const contarEn = async (tabla) => {
    const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM ${enLaBase(tabla)}`);
    return total;
  };
  // La misma estructura que schema.sql: las columnas, en su orden, y también las claves foráneas, los índices, el motor y la
  // colación, que las columnas no muestran
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_EVENTO_PUBLICO), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_EVENTO_PUBLICO, TABLAS_QUE_CAMBIAN), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_QUE_CAMBIAN));
    assert.deepEqual(await indicesDe(root, BASE_EVENTO_PUBLICO, TABLAS_QUE_CAMBIAN), await indicesDe(root, BASE_TEMPORAL, TABLAS_QUE_CAMBIAN));
    assert.deepEqual(await motoresDe(root, BASE_EVENTO_PUBLICO, TABLAS_QUE_CAMBIAN), await motoresDe(root, BASE_TEMPORAL, TABLAS_QUE_CAMBIAN));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_EVENTO_PUBLICO}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y la migración solo agrega (nada de DROP, RENAME ni CHECK)', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
    // Los acentos de los comentarios llegan bien desde phpMyAdmin
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    // Lo único que se ejecuta, además de SET NAMES: las tres columnas, si todavía no están, y la tabla, si todavía no está
    const lista = sentencias(MIGRACION);
    assert.equal(lista.length, 5, lista.join('\n---\n'));
    COLUMNAS_NUEVAS.forEach((columna, i) => {
      assert.match(lista[i + 1], new RegExp(`^ALTER TABLE \`mi_espacio_eventos\` ADD COLUMN IF NOT EXISTS \`${columna}\` `), lista[i + 1]);
    });
    assert.match(lista[4], /^CREATE TABLE IF NOT EXISTS `mi_espacio_evento_vistas`/);
  });

  it('las cabeceras dicen la spec, el orden, que se puede repetir y cómo se deshace; el rollback, qué se pierde y qué va antes', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-10-29-mi-espacio-evento-publico-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-horas\.sql/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-mi-espacio-evento-publico\.sql/);
    assert.match(cabecera(ROLLBACK), /migracion-mi-espacio-evento-publico\.sql/);
    assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
    // Lo que se pierde, dicho con su nombre: los Públicos quedan como eventos personales de quien los creó, sin el texto ni a
    // quién se mostraban
    assert.match(cabecera(ROLLBACK), /se pierden/i);
    assert.match(cabecera(ROLLBACK), /personales de quien los creó/);
    assert.match(cabecera(ROLLBACK), /el texto que veían los demás/);
    assert.match(cabecera(ROLLBACK), /a quién se le mostraba cada uno/);
    // El SQL privado del evento real tiene su propia vuelta atrás, que va antes que esta
    assert.match(cabecera(ROLLBACK), /database\/privado\/rollback-mi-espacio-evento-publico-datos\.sql/);
    // Y si también se deshace la agenda, esto va antes: la base lo exige
    assert.match(cabecera(ROLLBACK), /rollback-mi-espacio-agenda\.sql/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('el rollback solo borra mi_espacio_evento_vistas y las tres columnas de mi_espacio_eventos: no toca los eventos, usuarios ni ninguna otra', () => {
    const borradas = [...codigo(ROLLBACK).matchAll(/DROP TABLE IF EXISTS `(\w+)`/gi)].map(m => m[1]);
    assert.deepEqual(borradas, [TABLA_NUEVA]);
    // En el orden inverso al de la migración
    const columnasBorradas = [...codigo(ROLLBACK).matchAll(/ALTER TABLE `(\w+)` DROP COLUMN IF EXISTS `(\w+)`/gi)].map(m => `${m[1]}.${m[2]}`);
    assert.deepEqual(columnasBorradas, [...COLUMNAS_NUEVAS].reverse().map(columna => `mi_espacio_eventos.${columna}`));
    // SET NAMES, la tabla y las tres columnas: nada más
    assert.equal(sentencias(ROLLBACK).length, 5, sentencias(ROLLBACK).join('\n---\n'));
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELETE|UPDATE|TRUNCATE|INSERT|RENAME)\b/i);
  });

  it('desde la estructura de main deja la de schema.sql y se puede repetir', async () => {
    await crearBase({ conLoNuevo: false });
    const anterior = await columnas(root, BASE_EVENTO_PUBLICO);
    assert.ok(!anterior.some(esLoNuevo), 'la base de partida ya tiene lo nuevo');
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    await comoSchema();
  });

  it('el rollback se puede repetir, deja la estructura de main con el Público como un evento personal de quien lo creó, y la migración la recupera', async () => {
    await crearBase({ conLoNuevo: false });
    await root.query(sql(MIGRACION));
    const { creadora, evento } = await cargarPublico();
    assert.equal(await contarEn(TABLA_NUEVA), 2);
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin la tabla nueva ni las tres columnas
    const deMain = (await columnas(root, BASE_TEMPORAL)).filter(c => !esLoNuevo(c));
    assert.deepEqual(await columnas(root, BASE_EVENTO_PUBLICO), deMain);
    // El evento sigue, como uno personal de quien lo creó (compartido y para_todos en 0): nadie más lo ve ni recibe nada
    const [eventos] = await root.query(`SELECT id, creado_por, titulo, compartido, para_todos, activo FROM ${enLaBase('mi_espacio_eventos')}`);
    assert.deepEqual(eventos.map(e => ({ ...e })), [{ id: evento, creado_por: creadora, titulo: 'Control anual', compartido: 0, para_todos: 0, activo: 1 }]);
    assert.equal(await contarEn('usuarios'), 3);
    // La migración vuelve a dejar exactamente la estructura de schema.sql
    await root.query(sql(MIGRACION));
    await comoSchema();
  });

  // Un evento de antes, guardado sin las columnas nuevas, queda como estaba (no es un Público); una persona, una sola vez por
  // Público; borrar el evento o a la persona borra su fila. Con la estructura de schema.sql y con la de la migración
  for (const origen of ['schema.sql', 'la migración']) {
    it(`un evento de antes no es un Público, y a quién se muestra cada uno se borra con el evento o con la persona (${origen})`, async () => {
      await crearBase({ conLoNuevo: origen === 'schema.sql' });
      if (origen === 'la migración') await root.query(sql(MIGRACION));
      const { creadora, vistas, evento } = await cargarPublico();
      // Lo que escribe el código de antes: sin las columnas nuevas
      const [{ insertId: deAntes }] = await root.query(
        `INSERT INTO ${enLaBase('mi_espacio_eventos')} (creado_por, titulo, fecha, desde, compartido) VALUES (?, 'Reunión de equipo', '2026-11-12', '10:00', 1)`,
        [creadora]);
      const [[fila]] = await root.query(`SELECT publico, publico_todos, texto_publico FROM ${enLaBase('mi_espacio_eventos')} WHERE id = ?`, [deAntes]);
      assert.deepEqual({ ...fila }, { publico: 0, publico_todos: 0, texto_publico: null });
      // La misma persona otra vez en el mismo Público: la clave primaria la frena
      await assert.rejects(
        root.query(`INSERT INTO ${enLaBase(TABLA_NUEVA)} (evento_id, usuario_id) VALUES (?, ?)`, [evento, vistas[0]]),
        { code: 'ER_DUP_ENTRY' });
      // Borrar a una persona borra su fila; borrar el evento, las que quedan
      await root.query(`DELETE FROM ${enLaBase('usuarios')} WHERE id = ?`, [vistas[0]]);
      const [quedan] = await root.query(`SELECT evento_id, usuario_id FROM ${enLaBase(TABLA_NUEVA)}`);
      assert.deepEqual(quedan.map(f => ({ ...f })), [{ evento_id: evento, usuario_id: vistas[1] }]);
      await root.query(`DELETE FROM ${enLaBase('mi_espacio_eventos')} WHERE id = ?`, [evento]);
      assert.equal(await contarEn(TABLA_NUEVA), 0);
    });
  }
});

// «Sumar a {mes anterior}» de la planilla de horas extras de contrato (spec 2026-10-30-mi-espacio-horas-mes-anterior, 8 y 11):
// la columna al_mes_anterior de mi_espacio_salidas, 1 si las horas del día suman al mes anterior al de su fecha. La migración
// y su vuelta atrás, sobre una base descartable creada con schema.sql
describe('migracion-mi-espacio-horas-mes-anterior.sql', () => {
  const BASE_MES_ANTERIOR = 'rpad_schema_mi_espacio_horas_mes_anterior_test';
  const MIGRACION = 'migracion-mi-espacio-horas-mes-anterior.sql';
  const ROLLBACK = 'rollback-mi-espacio-horas-mes-anterior.sql';
  const COLUMNA = 'mi_espacio_salidas.al_mes_anterior';
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const sentencias = (archivo) => codigo(archivo).split(';').map(s => s.trim()).filter(Boolean);
  const enLaBase = (tabla) => `\`${BASE_MES_ANTERIOR}\`.\`${tabla}\``;
  const esLoNuevo = (c) => c.startsWith(`${COLUMNA} `);
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main): sin la columna
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_MES_ANTERIOR}\``);
    await root.query(`CREATE DATABASE \`${BASE_MES_ANTERIOR}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_MES_ANTERIOR}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) await root.query('ALTER TABLE mi_espacio_salidas DROP COLUMN al_mes_anterior');
  };
  // Una persona de contrato (inventada), la de la maqueta
  const cargarPersona = async () => {
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('usuarios')} (username, password_hash, nombre_completo, email, rol, vinculo) VALUES ('t_editor', 'x', 'Sofía Paz', 't_editor@rpad.test', 'editor', 'contrato')`);
    return insertId;
  };
  // Dos salidas de febrero de 2027, como las escribe el código de antes (sin nombrar la columna)
  const cargarSalidasDeAntes = (usuario) => root.query(
    `INSERT INTO ${enLaBase('mi_espacio_salidas')} (usuario_id, fecha, salida) VALUES (?, '2027-02-02', '16:20'), (?, '2027-02-03', '15:50')`,
    [usuario, usuario]);
  const salidas = async () => (await root.query(
    `SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, TIME_FORMAT(salida, '%H:%i') AS salida, al_mes_anterior, activo
     FROM ${enLaBase('mi_espacio_salidas')} ORDER BY fecha`))[0].map(f => ({ ...f }));
  // La misma estructura que schema.sql: las columnas, en su orden, y también las claves foráneas, los índices, el motor y la
  // colación de la tabla, que las columnas no muestran
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_MES_ANTERIOR), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_MES_ANTERIOR, TABLAS_MI_ESPACIO_HORAS), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_HORAS));
    assert.deepEqual(await indicesDe(root, BASE_MES_ANTERIOR, TABLAS_MI_ESPACIO_HORAS), await indicesDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_HORAS));
    assert.deepEqual(await motoresDe(root, BASE_MES_ANTERIOR, TABLAS_MI_ESPACIO_HORAS), await motoresDe(root, BASE_TEMPORAL, TABLAS_MI_ESPACIO_HORAS));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_MES_ANTERIOR}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y la migración solo agrega (nada de DROP, RENAME ni CHECK)', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
    // Los acentos de los comentarios llegan bien desde phpMyAdmin
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    // Lo único que se ejecuta, además de SET NAMES: la columna, si todavía no está, después de nota
    const lista = sentencias(MIGRACION);
    assert.equal(lista.length, 2, lista.join('\n---\n'));
    assert.match(lista[1],
      /^ALTER TABLE `mi_espacio_salidas` ADD COLUMN IF NOT EXISTS `al_mes_anterior` tinyint\(1\) NOT NULL DEFAULT 0 AFTER `nota`$/);
  });

  it('las cabeceras dicen la spec, el orden, que es obligatoria, que se puede repetir y cómo se deshace; el rollback, que las horas tildadas vuelven a su mes y qué va después', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-10-30-mi-espacio-horas-mes-anterior-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    // El código anterior anda con la columna, y lo ya cargado queda sin tildar
    assert.match(cabecera(MIGRACION), /el código anterior sigue funcionando/);
    assert.match(cabecera(MIGRACION), /queda en 0/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-horas\.sql/);
    assert.match(cabecera(MIGRACION), /Es obligatoria/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-mi-espacio-horas-mes-anterior\.sql/);
    assert.match(cabecera(ROLLBACK), /migracion-mi-espacio-horas-mes-anterior\.sql/);
    assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
    // Lo que pasa, dicho con su nombre: las salidas quedan, y las horas tildadas vuelven a su mes
    assert.match(cabecera(ROLLBACK), /vuelven a su mes/);
    // Y si también se deshace la planilla, esto va antes
    assert.match(cabecera(ROLLBACK), /rollback-mi-espacio-horas\.sql/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('el rollback solo saca la columna: no borra tablas ni toca las salidas, usuarios ni ninguna otra', () => {
    const lista = sentencias(ROLLBACK);
    assert.equal(lista.length, 2, lista.join('\n---\n'));
    assert.match(lista[1], /^ALTER TABLE `mi_espacio_salidas` DROP COLUMN IF EXISTS `al_mes_anterior`$/);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DROP TABLE|DELETE|UPDATE|TRUNCATE|INSERT|RENAME)\b/i);
  });

  it('la columna está en schema.sql y en la base del .env, después de nota, una sola vez', async () => {
    const esperada = `${COLUMNA} tinyint(1) null=NO default=0 key=`;
    for (const base of [BASE_TEMPORAL, process.env.DB_NAME]) {
      const deLaTabla = (await columnas(root, base)).filter(c => c.startsWith('mi_espacio_salidas.'));
      assert.deepEqual(deLaTabla.filter(esLoNuevo), [esperada], `${base}\n${deLaTabla.join('\n')}`);
      const posicion = (columna) => deLaTabla.findIndex(c => c.startsWith(`mi_espacio_salidas.${columna} `));
      assert.equal(posicion('al_mes_anterior'), posicion('nota') + 1, `${base}\n${deLaTabla.join('\n')}`);
    }
  });

  it('desde la estructura de main deja la de schema.sql, se puede repetir y lo ya cargado queda en 0', async () => {
    await crearBase({ conLoNuevo: false });
    assert.ok(!(await columnas(root, BASE_MES_ANTERIOR)).some(esLoNuevo), 'la base de partida ya tiene la columna');
    const usuario = await cargarPersona();
    await cargarSalidasDeAntes(usuario);
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.equal((await columnas(root, BASE_MES_ANTERIOR)).filter(esLoNuevo).length, 1);
    // Lo que había, sin tildar: nada cambia hasta que alguien tilde
    assert.deepEqual(await salidas(), [
      { fecha: '2027-02-02', salida: '16:20', al_mes_anterior: 0, activo: 1 },
      { fecha: '2027-02-03', salida: '15:50', al_mes_anterior: 0, activo: 1 }
    ]);
    // Lo que escribe el código de antes con la columna puesta (sin nombrarla) también queda en 0
    await root.query(`INSERT INTO ${enLaBase('mi_espacio_salidas')} (usuario_id, fecha, salida) VALUES (?, '2027-02-04', '16:00')`, [usuario]);
    assert.equal((await salidas()).at(-1).al_mes_anterior, 0);
  });

  it('el rollback se puede repetir, saca la columna sin borrar las salidas, y la migración la recupera con todo en 0', async () => {
    await crearBase({ conLoNuevo: true });
    const usuario = await cargarPersona();
    await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_salidas')} (usuario_id, fecha, salida, al_mes_anterior) VALUES (?, '2027-02-02', '16:20', 1), (?, '2027-02-03', '15:50', 0)`,
      [usuario, usuario]);
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin la columna
    const deMain = (await columnas(root, BASE_TEMPORAL)).filter(c => !esLoNuevo(c));
    assert.deepEqual(await columnas(root, BASE_MES_ANTERIOR), deMain);
    const [quedan] = await root.query(
      `SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, TIME_FORMAT(salida, '%H:%i') AS salida FROM ${enLaBase('mi_espacio_salidas')} ORDER BY fecha`);
    assert.deepEqual(quedan.map(f => ({ ...f })), [{ fecha: '2027-02-02', salida: '16:20' }, { fecha: '2027-02-03', salida: '15:50' }]);
    // La migración vuelve a dejar exactamente la estructura de schema.sql, con las dos sin tildar: las horas, en su mes
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.deepEqual((await salidas()).map(f => [f.fecha, f.al_mes_anterior]), [['2027-02-02', 0], ['2027-02-03', 0]]);
  });
});

// Las horas acumuladas de contrato (spec 2026-11-03-mi-espacio-horas-acumuladas, 6 y 15): la columna horas_acumuladas de
// mi_espacio_licencias, la parte de horas que sale de las horas acumuladas. La migración y su vuelta atrás, sobre una base
// descartable creada con schema.sql
describe('migracion-mi-espacio-horas-acumuladas.sql', () => {
  const BASE_ACUMULADAS = 'rpad_schema_mi_espacio_horas_acumuladas_test';
  const MIGRACION = 'migracion-mi-espacio-horas-acumuladas.sql';
  const ROLLBACK = 'rollback-mi-espacio-horas-acumuladas.sql';
  const COLUMNA = 'mi_espacio_licencias.horas_acumuladas';
  const TABLAS = ['mi_espacio_licencias'];
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const sentencias = (archivo) => codigo(archivo).split(';').map(s => s.trim()).filter(Boolean);
  const enLaBase = (tabla) => `\`${BASE_ACUMULADAS}\`.\`${tabla}\``;
  const esLoNuevo = (c) => c.startsWith(`${COLUMNA} `);
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main): sin la columna
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_ACUMULADAS}\``);
    await root.query(`CREATE DATABASE \`${BASE_ACUMULADAS}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_ACUMULADAS}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) await root.query('ALTER TABLE mi_espacio_licencias DROP COLUMN horas_acumuladas');
  };
  // Una persona de contrato (inventada)
  const cargarPersona = async () => {
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('usuarios')} (username, password_hash, nombre_completo, email, rol, vinculo) VALUES ('t_editor', 'x', 'Sofía Paz', 't_editor@rpad.test', 'editor', 'contrato')`);
    return insertId;
  };
  // Dos cargas de horas a favor, como las escribe el código de antes (sin nombrar la columna)
  const cargarLicenciasDeAntes = (usuario) => root.query(
    `INSERT INTO ${enLaBase('mi_espacio_licencias')} (usuario_id, tipo, desde, hasta, horas) VALUES (?, 'horas_a_favor', '2027-02-02', '2027-02-02', 7.0), (?, 'horas_a_favor', '2027-02-03', '2027-02-03', 3.5)`,
    [usuario, usuario]);
  const licencias = async () => (await root.query(
    `SELECT DATE_FORMAT(desde, '%Y-%m-%d') AS desde, horas, horas_acumuladas, activo
     FROM ${enLaBase('mi_espacio_licencias')} ORDER BY desde`))[0].map(f => ({ ...f }));
  // La misma estructura que schema.sql: las columnas, en su orden, y también las claves foráneas, los índices, el motor y la
  // colación de la tabla, que las columnas no muestran
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_ACUMULADAS), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_ACUMULADAS, TABLAS), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await indicesDe(root, BASE_ACUMULADAS, TABLAS), await indicesDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await motoresDe(root, BASE_ACUMULADAS, TABLAS), await motoresDe(root, BASE_TEMPORAL, TABLAS));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_ACUMULADAS}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y la migración solo agrega (nada de DROP, RENAME ni CHECK)', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
    // Los acentos de los comentarios llegan bien desde phpMyAdmin
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    // Lo único que se ejecuta, además de SET NAMES: la columna, si todavía no está, después de horas
    const lista = sentencias(MIGRACION);
    assert.equal(lista.length, 2, lista.join('\n---\n'));
    assert.match(lista[1],
      /^ALTER TABLE `mi_espacio_licencias` ADD COLUMN IF NOT EXISTS `horas_acumuladas` decimal\(3,1\) DEFAULT NULL AFTER `horas`$/);
  });

  it('las cabeceras dicen la spec, el orden, que es obligatoria, que se puede repetir y cómo se deshace; el rollback, qué se pierde y qué va después', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-11-03-mi-espacio-horas-acumuladas-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    // El código anterior anda con la columna, y lo ya cargado queda en NULL
    assert.match(cabecera(MIGRACION), /el código anterior sigue funcionando/);
    assert.match(cabecera(MIGRACION), /queda en NULL/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-restituciones\.sql/);
    assert.match(cabecera(MIGRACION), /Es obligatoria/);
    assert.match(cabecera(MIGRACION), /estadosDe/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-mi-espacio-horas-acumuladas\.sql/);
    assert.match(cabecera(MIGRACION), /SHOW COLUMNS FROM mi_espacio_licencias LIKE 'horas_acumuladas'/);
    assert.match(cabecera(ROLLBACK), /migracion-mi-espacio-horas-acumuladas\.sql/);
    assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
    // Lo que se pierde, dicho con su nombre: qué parte de cada día era acumulada
    assert.match(cabecera(ROLLBACK), /se pierde qué parte de\s+(-- )?cada día era acumulada/);
    assert.match(cabecera(ROLLBACK), /cuentan enteras contra su mes/);
    // Y si también se deshacen los días restituidos, esto va antes
    assert.match(cabecera(ROLLBACK), /rollback-mi-espacio-restituciones\.sql/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('el rollback solo saca la columna: no borra tablas ni toca las licencias, usuarios ni ninguna otra', () => {
    const lista = sentencias(ROLLBACK);
    assert.equal(lista.length, 2, lista.join('\n---\n'));
    assert.match(lista[1], /^ALTER TABLE `mi_espacio_licencias` DROP COLUMN IF EXISTS `horas_acumuladas`$/);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DROP TABLE|DELETE|UPDATE|TRUNCATE|INSERT|RENAME)\b/i);
  });

  it('la columna está en schema.sql y en la base del .env, justo después de horas, una sola vez', async () => {
    const esperada = `${COLUMNA} decimal(3,1) null=YES default=NULL key=`;
    for (const base of [BASE_TEMPORAL, process.env.DB_NAME]) {
      const deLaTabla = (await columnas(root, base)).filter(c => c.startsWith('mi_espacio_licencias.'));
      assert.deepEqual(deLaTabla.filter(esLoNuevo), [esperada], `${base}\n${deLaTabla.join('\n')}`);
      const posicion = (columna) => deLaTabla.findIndex(c => c.startsWith(`mi_espacio_licencias.${columna} `));
      assert.equal(posicion('horas_acumuladas'), posicion('horas') + 1, `${base}\n${deLaTabla.join('\n')}`);
    }
  });

  it('desde la estructura de main deja la de schema.sql, se puede repetir y lo ya cargado queda en NULL', async () => {
    await crearBase({ conLoNuevo: false });
    assert.ok(!(await columnas(root, BASE_ACUMULADAS)).some(esLoNuevo), 'la base de partida ya tiene la columna');
    const usuario = await cargarPersona();
    await cargarLicenciasDeAntes(usuario);
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.equal((await columnas(root, BASE_ACUMULADAS)).filter(esLoNuevo).length, 1);
    // Lo que había, sin parte acumulada: todo cuenta contra su mes, como hasta ahora
    assert.deepEqual(await licencias(), [
      { desde: '2027-02-02', horas: '7.0', horas_acumuladas: null, activo: 1 },
      { desde: '2027-02-03', horas: '3.5', horas_acumuladas: null, activo: 1 }
    ]);
    // Lo que escribe el código de antes con la columna puesta (sin nombrarla) también queda en NULL
    await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_licencias')} (usuario_id, tipo, desde, hasta, horas) VALUES (?, 'horas_a_favor', '2027-02-04', '2027-02-04', 2.0)`,
      [usuario]);
    assert.equal((await licencias()).at(-1).horas_acumuladas, null);
    // La columna guarda medias horas
    await root.query(`UPDATE ${enLaBase('mi_espacio_licencias')} SET horas_acumuladas = 0.5 WHERE desde = '2027-02-02'`);
    assert.equal((await licencias())[0].horas_acumuladas, '0.5');
  });

  it('el rollback se puede repetir, saca la columna sin borrar las licencias, y la migración la recupera con todo en NULL', async () => {
    await crearBase({ conLoNuevo: true });
    const usuario = await cargarPersona();
    await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_licencias')} (usuario_id, tipo, desde, hasta, horas, horas_acumuladas) VALUES (?, 'horas_a_favor', '2027-02-02', '2027-02-02', 7.0, 0.5), (?, 'horas_a_favor', '2027-02-03', '2027-02-03', 3.5, NULL)`,
      [usuario, usuario]);
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin la columna
    const deMain = (await columnas(root, BASE_TEMPORAL)).filter(c => !esLoNuevo(c));
    assert.deepEqual(await columnas(root, BASE_ACUMULADAS), deMain);
    const [quedan] = await root.query(
      `SELECT DATE_FORMAT(desde, '%Y-%m-%d') AS desde, horas FROM ${enLaBase('mi_espacio_licencias')} ORDER BY desde`);
    assert.deepEqual(quedan.map(f => ({ ...f })), [{ desde: '2027-02-02', horas: '7.0' }, { desde: '2027-02-03', horas: '3.5' }]);
    // La migración vuelve a dejar exactamente la estructura de schema.sql, con las dos sin parte acumulada
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.deepEqual((await licencias()).map(f => [f.desde, f.horas_acumuladas]), [['2027-02-02', null], ['2027-02-03', null]]);
  });
});

// El plazo nuevo del franco compensatorio de planta (spec 2026-12-14-mi-espacio-franco-plazo, 5 y 11): la columna mes_horas de
// mi_espacio_licencias, el mes de las horas de un franco. La migración y su vuelta atrás, sobre una base descartable creada con
// schema.sql
describe('migracion-mi-espacio-franco-plazo.sql', () => {
  const BASE_FRANCO = 'rpad_schema_mi_espacio_franco_plazo_test';
  const MIGRACION = 'migracion-mi-espacio-franco-plazo.sql';
  const ROLLBACK = 'rollback-mi-espacio-franco-plazo.sql';
  const COLUMNA = 'mi_espacio_licencias.mes_horas';
  const TABLAS = ['mi_espacio_licencias'];
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const sentencias = (archivo) => codigo(archivo).split(';').map(s => s.trim()).filter(Boolean);
  const enLaBase = (tabla) => `\`${BASE_FRANCO}\`.\`${tabla}\``;
  const esLoNuevo = (c) => c.startsWith(`${COLUMNA} `);
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main): sin la columna
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_FRANCO}\``);
    await root.query(`CREATE DATABASE \`${BASE_FRANCO}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_FRANCO}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) await root.query('ALTER TABLE mi_espacio_licencias DROP COLUMN mes_horas');
  };
  // Una persona de planta (inventada)
  const cargarPersona = async () => {
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('usuarios')} (username, password_hash, nombre_completo, email, rol, vinculo) VALUES ('t_editor', 'x', 'Rocío Ibarra', 't_editor@rpad.test', 'editor', 'planta_permanente')`);
    return insertId;
  };
  // Dos francos, como los escribe el código de antes (sin nombrar la columna)
  const cargarFrancosDeAntes = (usuario) => root.query(
    `INSERT INTO ${enLaBase('mi_espacio_licencias')} (usuario_id, tipo, desde, hasta) VALUES (?, 'franco', '2026-12-14', '2026-12-14'), (?, 'franco', '2026-12-15', '2026-12-15')`,
    [usuario, usuario]);
  const licencias = async () => (await root.query(
    `SELECT DATE_FORMAT(desde, '%Y-%m-%d') AS desde, tipo, mes_horas, activo
     FROM ${enLaBase('mi_espacio_licencias')} ORDER BY desde`))[0].map(f => ({ ...f }));
  // La fecha de guardado de cada una (la de las notas), que se lee también sin la columna
  const guardadas = async () => (await root.query(
    `SELECT DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS guardada
     FROM ${enLaBase('mi_espacio_licencias')} ORDER BY desde`))[0].map(f => ({ ...f }));
  // La misma estructura que schema.sql: las columnas, en su orden, y también las claves foráneas, los índices, el motor y la
  // colación de la tabla, que las columnas no muestran
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_FRANCO), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_FRANCO, TABLAS), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await indicesDe(root, BASE_FRANCO, TABLAS), await indicesDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await motoresDe(root, BASE_FRANCO, TABLAS), await motoresDe(root, BASE_TEMPORAL, TABLAS));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_FRANCO}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y la migración solo agrega (nada de UPDATE, DROP, RENAME ni CHECK)', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|UPDATE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
    // Los acentos de los comentarios llegan bien desde phpMyAdmin
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    // Lo único que se ejecuta, además de SET NAMES: la columna, si todavía no está, después de horas_acumuladas
    const lista = sentencias(MIGRACION);
    assert.equal(lista.length, 2, lista.join('\n---\n'));
    assert.match(lista[1],
      /^ALTER TABLE `mi_espacio_licencias` ADD COLUMN IF NOT EXISTS `mes_horas` char\(7\) DEFAULT NULL AFTER `horas_acumuladas`$/);
  });

  it('las cabeceras dicen la spec, el orden, que es obligatoria, que se puede repetir y cómo se deshace; el rollback, qué se pierde y cómo listarlo', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-12-14-mi-espacio-franco-plazo-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    // El código anterior anda con la columna, y lo ya cargado queda en NULL y se lee con la regla anterior
    assert.match(cabecera(MIGRACION), /el código anterior sigue funcionando/);
    assert.match(cabecera(MIGRACION), /queda en NULL/);
    assert.match(cabecera(MIGRACION), /mes de su día\s+(--\s+)?menos dos/);
    // Sin UPDATE, para no mover la fecha de las notas
    assert.match(cabecera(MIGRACION), /updated_at/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-horas-acumuladas\.sql/);
    assert.match(cabecera(MIGRACION), /Es obligatoria/);
    assert.match(cabecera(MIGRACION), /estadosDe/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-mi-espacio-franco-plazo\.sql/);
    assert.match(cabecera(MIGRACION), /SHOW COLUMNS FROM mi_espacio_licencias LIKE 'mes_horas'/);
    assert.match(cabecera(ROLLBACK), /migracion-mi-espacio-franco-plazo\.sql/);
    assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
    // Lo que se pierde, dicho con su nombre, y la consulta para listar los francos que cambian de cuenta
    assert.match(cabecera(ROLLBACK), /se pierde de qué mes son las horas de\s+(--\s+)?cada franco/);
    assert.match(cabecera(ROLLBACK),
      /SELECT id, usuario_id, desde, mes_horas FROM mi_espacio_licencias WHERE tipo = 'franco' AND activo = 1 AND mes_horas IS NOT NULL AND mes_horas <> DATE_FORMAT\(DATE_SUB\(desde, INTERVAL 2 MONTH\), '%Y-%m'\);/);
    // Y si también se deshacen las horas acumuladas, esto va antes
    assert.match(cabecera(ROLLBACK), /rollback-mi-espacio-horas-acumuladas\.sql/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('el rollback solo saca la columna: no borra tablas ni toca las licencias, usuarios ni ninguna otra', () => {
    const lista = sentencias(ROLLBACK);
    assert.equal(lista.length, 2, lista.join('\n---\n'));
    assert.match(lista[1], /^ALTER TABLE `mi_espacio_licencias` DROP COLUMN IF EXISTS `mes_horas`$/);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DROP TABLE|DELETE|UPDATE|TRUNCATE|INSERT|RENAME)\b/i);
  });

  it('la columna está en schema.sql y en la base del .env, justo después de horas_acumuladas, una sola vez', async () => {
    const esperada = `${COLUMNA} char(7) null=YES default=NULL key=`;
    for (const base of [BASE_TEMPORAL, process.env.DB_NAME]) {
      const deLaTabla = (await columnas(root, base)).filter(c => c.startsWith('mi_espacio_licencias.'));
      assert.deepEqual(deLaTabla.filter(esLoNuevo), [esperada], `${base}\n${deLaTabla.join('\n')}`);
      const posicion = (columna) => deLaTabla.findIndex(c => c.startsWith(`mi_espacio_licencias.${columna} `));
      assert.equal(posicion('mes_horas'), posicion('horas_acumuladas') + 1, `${base}\n${deLaTabla.join('\n')}`);
    }
  });

  it('desde la estructura de main deja la de schema.sql, se puede repetir y lo ya cargado queda en NULL, con el mismo updated_at', async () => {
    await crearBase({ conLoNuevo: false });
    assert.ok(!(await columnas(root, BASE_FRANCO)).some(esLoNuevo), 'la base de partida ya tiene la columna');
    const usuario = await cargarPersona();
    await cargarFrancosDeAntes(usuario);
    // Una fecha de guardado vieja y conocida, para ver que la migración no la mueve (es la fecha de las notas)
    await root.query(`UPDATE ${enLaBase('mi_espacio_licencias')} SET updated_at = '2026-12-01 10:00:00'`);
    const antes = await guardadas();
    assert.deepEqual(antes.map(f => f.guardada), ['2026-12-01 10:00:00', '2026-12-01 10:00:00']);
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.equal((await columnas(root, BASE_FRANCO)).filter(esLoNuevo).length, 1);
    // Lo que había, sin mes de las horas y con la misma fecha de guardado
    assert.deepEqual(await guardadas(), antes);
    assert.deepEqual((await licencias()).map(f => [f.desde, f.tipo, f.mes_horas, f.activo]),
      [['2026-12-14', 'franco', null, 1], ['2026-12-15', 'franco', null, 1]]);
    // Lo que escribe el código de antes con la columna puesta (sin nombrarla) también queda en NULL
    await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_licencias')} (usuario_id, tipo, desde, hasta) VALUES (?, 'franco', '2026-12-16', '2026-12-16')`,
      [usuario]);
    assert.equal((await licencias()).at(-1).mes_horas, null);
    // La columna guarda un mes 'AAAA-MM'
    await root.query(`UPDATE ${enLaBase('mi_espacio_licencias')} SET mes_horas = '2026-10' WHERE desde = '2026-12-14'`);
    assert.equal((await licencias())[0].mes_horas, '2026-10');
  });

  it('el rollback se puede repetir, saca la columna sin borrar las licencias, y la migración la recupera con todo en NULL', async () => {
    await crearBase({ conLoNuevo: true });
    const usuario = await cargarPersona();
    await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_licencias')} (usuario_id, tipo, desde, hasta, mes_horas) VALUES (?, 'franco', '2027-01-20', '2027-01-20', '2026-10'), (?, 'franco', '2026-12-15', '2026-12-15', NULL)`,
      [usuario, usuario]);
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin la columna
    const deMain = (await columnas(root, BASE_TEMPORAL)).filter(c => !esLoNuevo(c));
    assert.deepEqual(await columnas(root, BASE_FRANCO), deMain);
    const [quedan] = await root.query(
      `SELECT DATE_FORMAT(desde, '%Y-%m-%d') AS desde, tipo FROM ${enLaBase('mi_espacio_licencias')} ORDER BY desde`);
    assert.deepEqual(quedan.map(f => ({ ...f })), [{ desde: '2026-12-15', tipo: 'franco' }, { desde: '2027-01-20', tipo: 'franco' }]);
    // La migración vuelve a dejar exactamente la estructura de schema.sql, con los dos sin mes de las horas
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.deepEqual((await licencias()).map(f => [f.desde, f.mes_horas]), [['2026-12-15', null], ['2027-01-20', null]]);
  });
});

// La licencia por maternidad (spec 2026-12-18-mi-espacio-licencia-maternidad, 3.2 y 11): el tipo 'maternidad', al final del
// enum de mi_espacio_licencias, y la columna fecha_parto, la fecha probable de parto. La migración y su vuelta atrás, sobre una
// base descartable creada con schema.sql. La persona y las fechas son las de la spec, inventadas
describe('migracion-mi-espacio-maternidad.sql', () => {
  const BASE_MATERNIDAD = 'rpad_schema_mi_espacio_maternidad_test';
  const MIGRACION = 'migracion-mi-espacio-maternidad.sql';
  const ROLLBACK = 'rollback-mi-espacio-maternidad.sql';
  const COLUMNA = 'mi_espacio_licencias.fecha_parto';
  const TABLAS = ['mi_espacio_licencias'];
  // El tipo de licencia, como lo escriben la migración (once valores) y la vuelta atrás (diez)
  const ENUM_ONCE = "enum('vacaciones','franquicia','estudios','medica','medica_extraordinaria','familiar','franco','horas_a_favor','uso_autorizado','restituidos','maternidad')";
  const ENUM_DIEZ = "enum('vacaciones','franquicia','estudios','medica','medica_extraordinaria','familiar','franco','horas_a_favor','uso_autorizado','restituidos')";
  const escapar = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const sentencias = (archivo) => codigo(archivo).split(';').map(s => s.trim()).filter(Boolean);
  const enLaBase = (tabla) => `\`${BASE_MATERNIDAD}\`.\`${tabla}\``;
  const esLoNuevo = (c) => c.startsWith(`${COLUMNA} `);
  const tipoDeLicencia = async (base) => (await columnas(root, base)).filter(c => c.startsWith('mi_espacio_licencias.tipo '));
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main): sin la columna y con el
  // tipo de diez valores
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_MATERNIDAD}\``);
    await root.query(`CREATE DATABASE \`${BASE_MATERNIDAD}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_MATERNIDAD}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) {
      await root.query(`ALTER TABLE mi_espacio_licencias DROP COLUMN fecha_parto;
        ALTER TABLE mi_espacio_licencias MODIFY tipo ${ENUM_DIEZ} NOT NULL;`);
    }
  };
  // La estructura de main, leída de schema.sql: sin la columna y con el tipo de diez valores
  const deMain = async () => (await columnas(root, BASE_TEMPORAL)).filter(c => !esLoNuevo(c))
    .map(c => (c === TIPO_DE_LICENCIA ? TIPO_DE_LICENCIA_SIN_MATERNIDAD : c));
  // Laura Gómez, de planta (inventada)
  const cargarPersona = async () => {
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('usuarios')} (username, password_hash, nombre_completo, email, rol, vinculo) VALUES ('t_admin', 'x', 'Laura Gómez', 't_admin@rpad.test', 'admin', 'planta_permanente')`);
    return insertId;
  };
  // Dos licencias, como las escribe el código de antes (sin nombrar la columna)
  const cargarLicenciasDeAntes = (usuario) => root.query(
    `INSERT INTO ${enLaBase('mi_espacio_licencias')} (usuario_id, tipo, desde, hasta) VALUES (?, 'vacaciones', '2027-01-04', '2027-01-15'), (?, 'medica_extraordinaria', '2027-02-01', '2027-02-12')`,
    [usuario, usuario]);
  const licencias = async () => (await root.query(
    `SELECT DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta, tipo,
            DATE_FORMAT(fecha_parto, '%Y-%m-%d') AS fecha_parto, activo
     FROM ${enLaBase('mi_espacio_licencias')} ORDER BY desde`))[0].map(f => ({ ...f }));
  // El tipo, las fechas y la fecha de guardado de cada una (la de las notas), que se leen también sin la columna
  const guardadas = async () => (await root.query(
    `SELECT DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta, tipo,
            DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS guardada
     FROM ${enLaBase('mi_espacio_licencias')} ORDER BY desde`))[0].map(f => ({ ...f }));
  const contarEn = async (tabla) => {
    const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM ${enLaBase(tabla)}`);
    return total;
  };
  // La misma estructura que schema.sql: las columnas, en su orden, y también las claves foráneas, los índices, el motor y la
  // colación de la tabla, que las columnas no muestran
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_MATERNIDAD), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_MATERNIDAD, TABLAS), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await indicesDe(root, BASE_MATERNIDAD, TABLAS), await indicesDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await motoresDe(root, BASE_MATERNIDAD, TABLAS), await motoresDe(root, BASE_TEMPORAL, TABLAS));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_MATERNIDAD}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y la migración solo agrega (nada de UPDATE, DROP, RENAME ni CHECK)', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|UPDATE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE|CHECK)\b/i);
    // Los acentos de los comentarios llegan bien desde phpMyAdmin
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    // Exactamente tres sentencias (spec, 11.1): SET NAMES, el tipo con 'maternidad' al final (la lista entera: se puede
    // repetir) y la columna, si todavía no está, después de mes_horas
    const lista = sentencias(MIGRACION);
    assert.equal(lista.length, 3, lista.join('\n---\n'));
    assert.match(lista[0], /^SET NAMES utf8mb4$/);
    assert.match(lista[1], new RegExp(`^ALTER TABLE \`mi_espacio_licencias\` MODIFY \`tipo\` ${escapar(ENUM_ONCE)} NOT NULL$`));
    assert.match(lista[2],
      /^ALTER TABLE `mi_espacio_licencias` ADD COLUMN IF NOT EXISTS `fecha_parto` date DEFAULT NULL AFTER `mes_horas`$/);
  });

  it('las cabeceras dicen la spec, que es obligatoria, el orden, que se puede repetir, cómo se verifica y cómo se deshace; el rollback, qué se pierde, cuántas hay y qué va después', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-12-18-mi-espacio-licencia-maternidad-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    // El código anterior anda con la estructura nueva: no conoce el tipo y nunca lo guarda
    assert.match(cabecera(MIGRACION), /el código anterior sigue funcionando/);
    assert.match(cabecera(MIGRACION), /nunca guarda 'maternidad'/);
    assert.match(cabecera(MIGRACION), /al final de la lista/);
    assert.match(cabecera(MIGRACION), /Lo valida la API, sin CHECK/);
    // Sin UPDATE, para no mover la fecha de las notas
    assert.match(cabecera(MIGRACION), /No carga datos/);
    assert.match(cabecera(MIGRACION), /updated_at/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-franco-plazo\.sql/);
    // Por qué es obligatoria: estadosDe lee la columna
    assert.match(cabecera(MIGRACION), /Es obligatoria/);
    assert.match(cabecera(MIGRACION), /estadosDe/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-mi-espacio-maternidad\.sql/);
    // Las dos verificaciones, comentadas al final
    assert.match(cabecera(MIGRACION), /SHOW COLUMNS FROM mi_espacio_licencias LIKE 'tipo';/);
    assert.match(cabecera(MIGRACION), /tiene que terminar en 'maternidad'/);
    assert.match(cabecera(MIGRACION), /SHOW COLUMNS FROM mi_espacio_licencias LIKE 'fecha_parto';/);
    assert.match(cabecera(MIGRACION), /1 fila \(fecha_parto, date, YES, NULL\)/);
    assert.match(cabecera(ROLLBACK), /migracion-mi-espacio-maternidad\.sql/);
    assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
    // Lo que pasa, dicho con su nombre: las maternidades pasan a médica extraordinaria, sin cambiar la fecha de su nota, y se
    // pierde la fecha probable de parto
    assert.match(cabecera(ROLLBACK), /pasan a médica extraordinaria/);
    assert.match(cabecera(ROLLBACK), /sin cambiar la fecha de su nota/);
    assert.match(cabecera(ROLLBACK), /Se pierde la fecha probable de parto/);
    assert.match(cabecera(ROLLBACK), /diez valores/);
    // Una consulta que solo cuenta: ningún SELECT que liste personas o fechas
    assert.deepEqual(cabecera(ROLLBACK).match(/SELECT[^;]*;/g), ["SELECT COUNT(*) FROM mi_espacio_licencias WHERE tipo = 'maternidad';"]);
    assert.doesNotMatch(cabecera(ROLLBACK), /SELECT id\b/);
    assert.doesNotMatch(cabecera(ROLLBACK), /usuario_id/);
    // Y si también se deshacen los días restituidos, esto va antes: su vuelta atrás deja el tipo sin 'maternidad'
    assert.match(cabecera(ROLLBACK), /rollback-mi-espacio-restituciones\.sql/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('el rollback pasa las maternidades a médica extraordinaria sin mover updated_at, deja el tipo con diez valores y saca la columna', () => {
    // Exactamente tres sentencias, además de SET NAMES, en este orden (spec, 11.2): las filas antes de achicar el tipo
    const lista = sentencias(ROLLBACK);
    assert.equal(lista.length, 4, lista.join('\n---\n'));
    assert.match(lista[0], /^SET NAMES utf8mb4$/);
    // Sin tocar la fecha de su nota (updated_at): la vuelta atrás no es un guardado de la persona
    assert.match(lista[1],
      /^UPDATE `mi_espacio_licencias` SET `tipo` = 'medica_extraordinaria', `updated_at` = `updated_at` WHERE `tipo` = 'maternidad'$/);
    assert.match(lista[2], new RegExp(`^ALTER TABLE \`mi_espacio_licencias\` MODIFY \`tipo\` ${escapar(ENUM_DIEZ)} NOT NULL$`));
    assert.match(lista[3], /^ALTER TABLE `mi_espacio_licencias` DROP COLUMN IF EXISTS `fecha_parto`$/);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DROP TABLE|DELETE|TRUNCATE|INSERT|RENAME)\b/i);
  });

  it('la columna está en schema.sql y en la base del .env, justo después de mes_horas, una sola vez, y el tipo de las dos termina en \'maternidad\'', async () => {
    const esperada = `${COLUMNA} date null=YES default=NULL key=`;
    assert.match(TIPO_DE_LICENCIA, /,'restituidos','maternidad'\) null=NO default=null key=$/);
    for (const base of [BASE_TEMPORAL, process.env.DB_NAME]) {
      assert.deepEqual(await tipoDeLicencia(base), [TIPO_DE_LICENCIA], base);
      const deLaTabla = (await columnas(root, base)).filter(c => c.startsWith('mi_espacio_licencias.'));
      assert.deepEqual(deLaTabla.filter(esLoNuevo), [esperada], `${base}\n${deLaTabla.join('\n')}`);
      const posicion = (columna) => deLaTabla.findIndex(c => c.startsWith(`mi_espacio_licencias.${columna} `));
      assert.equal(posicion('fecha_parto'), posicion('mes_horas') + 1, `${base}\n${deLaTabla.join('\n')}`);
    }
  });

  it('desde la estructura de main deja la de schema.sql, se puede repetir y lo ya cargado queda con fecha_parto en NULL, con el mismo updated_at', async () => {
    await crearBase({ conLoNuevo: false });
    assert.deepEqual(await columnas(root, BASE_MATERNIDAD), await deMain(), 'la base de partida no es la de main');
    assert.deepEqual(await tipoDeLicencia(BASE_MATERNIDAD), [TIPO_DE_LICENCIA_SIN_MATERNIDAD]);
    const usuario = await cargarPersona();
    await cargarLicenciasDeAntes(usuario);
    // Una fecha de guardado vieja y conocida, para ver que la migración no la mueve (es la fecha de las notas)
    await root.query(`UPDATE ${enLaBase('mi_espacio_licencias')} SET updated_at = '2026-12-01 10:00:00'`);
    const antes = await guardadas();
    assert.deepEqual(antes.map(f => f.guardada), ['2026-12-01 10:00:00', '2026-12-01 10:00:00']);
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.equal((await columnas(root, BASE_MATERNIDAD)).filter(esLoNuevo).length, 1);
    // Lo que había, sin fecha probable de parto y con la misma fecha de guardado
    assert.deepEqual(await guardadas(), antes);
    assert.deepEqual((await licencias()).map(f => [f.desde, f.tipo, f.fecha_parto, f.activo]),
      [['2027-01-04', 'vacaciones', null, 1], ['2027-02-01', 'medica_extraordinaria', null, 1]]);
    // Lo que escribe el código de antes con la estructura nueva (sin nombrar la columna) entra igual y queda en NULL
    await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_licencias')} (usuario_id, tipo, desde, hasta) VALUES (?, 'franco', '2027-02-15', '2027-02-15')`,
      [usuario]);
    assert.deepEqual((await licencias()).at(-1), { desde: '2027-02-15', hasta: '2027-02-15', tipo: 'franco', fecha_parto: null, activo: 1 });
    // El tipo nuevo entra, con su fecha probable de parto (la de la spec, inventada)
    await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_licencias')} (usuario_id, tipo, desde, hasta, fecha_parto) VALUES (?, 'maternidad', '2027-03-01', '2027-08-27', '2027-04-15')`,
      [usuario]);
    assert.deepEqual((await licencias()).at(-1),
      { desde: '2027-03-01', hasta: '2027-08-27', tipo: 'maternidad', fecha_parto: '2027-04-15', activo: 1 });
  });

  it('el rollback se puede repetir: la maternidad pasa a médica extraordinaria con el mismo updated_at, el tipo queda en diez valores y sin la columna, y la migración vuelve a dejar la estructura de schema.sql', async () => {
    await crearBase({ conLoNuevo: true });
    const usuario = await cargarPersona();
    // Una maternidad con su fecha probable de parto y unas vacaciones, con una fecha de guardado puesta a mano en el pasado
    await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_licencias')} (usuario_id, tipo, desde, hasta, fecha_parto, updated_at) VALUES (?, 'vacaciones', '2027-01-04', '2027-01-15', NULL, '2026-12-01 10:00:00'), (?, 'maternidad', '2027-03-01', '2027-08-27', '2027-04-15', '2026-12-02 11:30:00')`,
      [usuario, usuario]);
    assert.deepEqual((await licencias()).map(f => [f.tipo, f.fecha_parto]), [['vacaciones', null], ['maternidad', '2027-04-15']]);
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin la columna y con el tipo de diez valores
    assert.deepEqual(await columnas(root, BASE_MATERNIDAD), await deMain());
    assert.deepEqual(await tipoDeLicencia(BASE_MATERNIDAD), [TIPO_DE_LICENCIA_SIN_MATERNIDAD]);
    // Las dos siguen, con sus fechas y su fecha de guardado: la maternidad, como una médica extraordinaria
    assert.deepEqual(await guardadas(), [
      { desde: '2027-01-04', hasta: '2027-01-15', tipo: 'vacaciones', guardada: '2026-12-01 10:00:00' },
      { desde: '2027-03-01', hasta: '2027-08-27', tipo: 'medica_extraordinaria', guardada: '2026-12-02 11:30:00' }
    ]);
    // La persona sigue
    assert.equal(await contarEn('usuarios'), 1);
    // La migración vuelve a dejar exactamente la estructura de schema.sql; la fecha probable de parto no vuelve: se perdió
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.deepEqual((await licencias()).map(f => [f.desde, f.tipo, f.fecha_parto]),
      [['2027-01-04', 'vacaciones', null], ['2027-03-01', 'medica_extraordinaria', null]]);
  });
});

// La planta transitoria (spec 2026-12-18-planta-transitoria): 'planta_transitoria' al final del vínculo de usuarios y las horas
// de franquicia de cada año en mi_espacio_anios. La migración y su vuelta atrás, sobre una base descartable creada con
// schema.sql. Las personas son las inventadas de los tests de Mi espacio
describe('migracion-planta-transitoria.sql', () => {
  const BASE_PLANTA_TRANSITORIA = 'rpad_schema_planta_transitoria_test';
  const MIGRACION = 'migracion-planta-transitoria.sql';
  const ROLLBACK = 'rollback-planta-transitoria.sql';
  const COLUMNA = 'mi_espacio_anios.horas_franquicia';
  const TABLAS = ['usuarios', 'mi_espacio_anios'];
  // El vínculo, como lo escriben la migración (cuatro valores) y la vuelta atrás (tres)
  const ENUM_CUATRO = "enum('planta_permanente','planta_politica','contrato','planta_transitoria')";
  const ENUM_TRES = "enum('planta_permanente','planta_politica','contrato')";
  const escapar = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const sentencias = (archivo) => codigo(archivo).split(';').map(s => s.trim()).filter(Boolean);
  const enLaBase = (tabla) => `\`${BASE_PLANTA_TRANSITORIA}\`.\`${tabla}\``;
  const esLoNuevo = (c) => c.startsWith(`${COLUMNA} `);
  const vinculoDe = async (base) => (await columnas(root, base)).filter(c => c.startsWith('usuarios.vinculo '));
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main): sin la columna y con el
  // vínculo de tres valores
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_PLANTA_TRANSITORIA}\``);
    await root.query(`CREATE DATABASE \`${BASE_PLANTA_TRANSITORIA}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_PLANTA_TRANSITORIA}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) {
      await root.query(`ALTER TABLE mi_espacio_anios DROP COLUMN horas_franquicia;
        ALTER TABLE usuarios MODIFY vinculo ${ENUM_TRES} DEFAULT NULL;`);
    }
  };
  // La estructura de main, leída de schema.sql: sin la columna y con el vínculo de tres valores
  const deMain = async () => (await columnas(root, BASE_TEMPORAL)).filter(c => !esLoNuevo(c))
    .map(c => (c === VINCULO ? VINCULO_ANTES : c));
  // Una persona con su vínculo y una fecha de guardado vieja y conocida, puesta a mano (la migración no la tiene que mover)
  const cargarPersona = async (username, nombre, vinculo, guardada) => {
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('usuarios')} (username, password_hash, nombre_completo, email, rol, vinculo, updated_at) VALUES (?, 'x', ?, ?, 'admin', ?, ?)`,
      [username, nombre, `${username}@rpad.test`, vinculo, guardada]);
    return insertId;
  };
  // El vínculo y la fecha de guardado de cada persona
  const personas = async () => (await root.query(
    `SELECT username, vinculo, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS guardada
     FROM ${enLaBase('usuarios')} ORDER BY username`))[0].map(f => ({ ...f }));
  // Los años de Mi espacio, con su fecha de guardado (las horas de franquicia, aparte: sin la columna no se pueden leer)
  const anios = async () => (await root.query(
    `SELECT anio, dias_vacaciones, estudios, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS guardada
     FROM ${enLaBase('mi_espacio_anios')} ORDER BY usuario_id, anio`))[0].map(f => ({ ...f }));
  const horasFranquicia = async () => (await root.query(
    `SELECT anio, horas_franquicia FROM ${enLaBase('mi_espacio_anios')} ORDER BY usuario_id, anio`))[0].map(f => ({ ...f }));
  // La misma estructura que schema.sql: las columnas, en su orden, y también las claves foráneas, los índices, el motor y la
  // colación de las dos tablas, que las columnas no muestran
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_PLANTA_TRANSITORIA), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_PLANTA_TRANSITORIA, TABLAS), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await indicesDe(root, BASE_PLANTA_TRANSITORIA, TABLAS), await indicesDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await motoresDe(root, BASE_PLANTA_TRANSITORIA, TABLAS), await motoresDe(root, BASE_TEMPORAL, TABLAS));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_PLANTA_TRANSITORIA}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y la migración solo agrega (nada de UPDATE, DROP, RENAME ni CHECK)', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|UPDATE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE|CHECK)\b/i);
    // Los acentos de los comentarios llegan bien desde phpMyAdmin
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    // Exactamente tres sentencias: SET NAMES, el vínculo con 'planta_transitoria' al final (la lista entera: se puede repetir) y
    // la columna, si todavía no está, después de estudios
    const lista = sentencias(MIGRACION);
    assert.equal(lista.length, 3, lista.join('\n---\n'));
    assert.match(lista[0], /^SET NAMES utf8mb4$/);
    assert.match(lista[1], new RegExp(`^ALTER TABLE \`usuarios\` MODIFY \`vinculo\` ${escapar(ENUM_CUATRO)} DEFAULT NULL$`));
    assert.match(lista[2],
      /^ALTER TABLE `mi_espacio_anios` ADD COLUMN IF NOT EXISTS `horas_franquicia` tinyint\(4\) DEFAULT NULL AFTER `estudios`$/);
  });

  it('la cabecera de la migración dice la spec, que el código anterior sigue andando, que no carga datos, el orden, que es obligatoria, que se puede repetir, cómo se verifica y cómo se deshace', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-12-18-planta-transitoria-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    // El código anterior anda con la estructura nueva: no conoce el vínculo, lo rechaza y nunca lo guarda; no lee la columna
    assert.match(cabecera(MIGRACION), /el código anterior sigue funcionando/);
    assert.match(cabecera(MIGRACION), /lo rechaza con 400/);
    assert.match(cabecera(MIGRACION), /nunca guarda 'planta_transitoria'/);
    assert.match(cabecera(MIGRACION), /no lee la columna/);
    assert.match(cabecera(MIGRACION), /al final de la lista/);
    assert.match(cabecera(MIGRACION), /Lo valida la API, sin CHECK/);
    // Sin UPDATE: el vínculo de cada persona se cambia en Configuración, después del código y con la página recargada
    assert.match(cabecera(MIGRACION), /No carga datos/);
    assert.match(cabecera(MIGRACION), /Configuración → Usuarios/);
    assert.match(cabecera(MIGRACION), /con la página recargada/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-maternidad\.sql/);
    // Por qué es obligatoria: estadosDe lee la columna
    assert.match(cabecera(MIGRACION), /Es obligatoria/);
    assert.match(cabecera(MIGRACION), /estadosDe/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-planta-transitoria\.sql/);
    // Las dos verificaciones, comentadas al final
    assert.match(cabecera(MIGRACION), /SHOW COLUMNS FROM usuarios LIKE 'vinculo';/);
    assert.match(cabecera(MIGRACION), /tiene que terminar en 'planta_transitoria'/);
    assert.match(cabecera(MIGRACION), /SHOW COLUMNS FROM mi_espacio_anios LIKE 'horas_franquicia';/);
    assert.match(cabecera(MIGRACION), /1 fila \(horas_franquicia, tinyint\(4\), YES, NULL\)/);
  });

  it('el rollback pasa la planta transitoria a planta permanente sin mover updated_at, deja el vínculo con tres valores y saca la columna', () => {
    // Exactamente tres sentencias, además de SET NAMES, en este orden: las filas antes de achicar el vínculo
    const lista = sentencias(ROLLBACK);
    assert.equal(lista.length, 4, lista.join('\n---\n'));
    assert.match(lista[0], /^SET NAMES utf8mb4$/);
    // Sin tocar updated_at: la vuelta atrás no es un guardado de nadie
    assert.match(lista[1],
      /^UPDATE `usuarios` SET `vinculo` = 'planta_permanente', `updated_at` = `updated_at` WHERE `vinculo` = 'planta_transitoria'$/);
    assert.match(lista[2], new RegExp(`^ALTER TABLE \`usuarios\` MODIFY \`vinculo\` ${escapar(ENUM_TRES)} DEFAULT NULL$`));
    assert.match(lista[3], /^ALTER TABLE `mi_espacio_anios` DROP COLUMN IF EXISTS `horas_franquicia`$/);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DROP TABLE|DELETE|TRUNCATE|INSERT|RENAME)\b/i);
  });

  it('la cabecera del rollback dice el orden, cuándo hace falta, qué pasa con cada persona, qué se pierde, qué va después y cuántas hay, sin listar a nadie', () => {
    assert.match(cabecera(ROLLBACK), /migracion-planta-transitoria\.sql/);
    assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
    // Hace falta si alguien ya tiene el vínculo nuevo: el código anterior no lo conoce
    assert.match(cabecera(ROLLBACK), /Hace falta si alguien ya tiene el vínculo nuevo/);
    assert.match(cabecera(ROLLBACK), /queda sin modalidad en Mi espacio/);
    assert.match(cabecera(ROLLBACK), /le deja el vínculo vacío/);
    // Lo que pasa, dicho con su nombre: pasan a planta permanente, la misma modalidad, sin mover updated_at
    assert.match(cabecera(ROLLBACK), /pasan a planta permanente/);
    assert.match(cabecera(ROLLBACK), /la misma modalidad/);
    assert.match(cabecera(ROLLBACK), /sin cambiar updated_at/);
    assert.match(cabecera(ROLLBACK), /el vínculo anterior de cada una no se recupera/);
    assert.match(cabecera(ROLLBACK), /el historial conserva 'planta_transitoria'/);
    assert.match(cabecera(ROLLBACK), /el código anterior lo muestra vacío/);
    assert.match(cabecera(ROLLBACK), /Se pierden las horas de franquicia de cada año/);
    assert.match(cabecera(ROLLBACK), /vuelven a 42/);
    // Si también se deshacen Mi espacio o el superadmin, esto va antes
    assert.match(cabecera(ROLLBACK), /rollback-mi-espacio\.sql/);
    assert.match(cabecera(ROLLBACK), /rollback-usuarios-superadmin\.sql/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
    // Dos consultas que solo cuentan: ningún SELECT que liste personas
    assert.deepEqual(cabecera(ROLLBACK).match(/SELECT[^;]*;/g), [
      "SELECT COUNT(*) FROM usuarios WHERE vinculo = 'planta_transitoria';",
      'SELECT COUNT(*) FROM mi_espacio_anios WHERE horas_franquicia IS NOT NULL;'
    ]);
    for (const listaPersonas of [/SELECT id\b/, /username/, /nombre_completo/, /usuario_id/]) {
      assert.doesNotMatch(cabecera(ROLLBACK), listaPersonas);
    }
  });

  it('la columna está en schema.sql y en la base del .env, justo después de estudios, una sola vez, y el vínculo de las dos termina en \'planta_transitoria\'', async () => {
    const esperada = `${COLUMNA} tinyint(4) null=YES default=NULL key=`;
    assert.match(VINCULO, /,'contrato','planta_transitoria'\) null=YES default=NULL key=$/);
    for (const base of [BASE_TEMPORAL, process.env.DB_NAME]) {
      assert.deepEqual(await vinculoDe(base), [VINCULO], base);
      const deLaTabla = (await columnas(root, base)).filter(c => c.startsWith('mi_espacio_anios.'));
      assert.deepEqual(deLaTabla.filter(esLoNuevo), [esperada], `${base}\n${deLaTabla.join('\n')}`);
      const posicion = (columna) => deLaTabla.findIndex(c => c.startsWith(`mi_espacio_anios.${columna} `));
      assert.equal(posicion('horas_franquicia'), posicion('estudios') + 1, `${base}\n${deLaTabla.join('\n')}`);
    }
  });

  it('desde la estructura de main deja la de schema.sql y se puede repetir: cada persona queda con su vínculo y su updated_at, y lo ya cargado, con horas_franquicia en NULL', async () => {
    await crearBase({ conLoNuevo: false });
    assert.deepEqual(await columnas(root, BASE_PLANTA_TRANSITORIA), await deMain(), 'la base de partida no es la de main');
    assert.deepEqual(await vinculoDe(BASE_PLANTA_TRANSITORIA), [VINCULO_ANTES]);
    // Una persona de cada vínculo de antes y una sin vínculo, con la fecha de guardado en el pasado
    const laura = await cargarPersona('t_laura', 'Laura Gómez', 'planta_permanente', '2026-12-01 10:00:00');
    await cargarPersona('t_julieta', 'Julieta Ferreyra', 'planta_politica', '2026-12-02 11:30:00');
    await cargarPersona('t_sofia', 'Sofía Paz', 'contrato', '2026-12-03 09:15:00');
    await cargarPersona('t_persona', 'Persona de Prueba', null, '2026-12-04 16:45:00');
    // Un año de Mi espacio cargado antes, como lo escribe el código de antes (sin nombrar la columna), con su fecha de guardado
    await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_anios')} (usuario_id, anio, dias_vacaciones, estudios, updated_at) VALUES (?, 2026, 20, 'universitario', '2026-12-05 08:00:00')`,
      [laura]);
    const antes = { personas: await personas(), anios: await anios() };
    assert.deepEqual(antes.personas, [
      { username: 't_julieta', vinculo: 'planta_politica', guardada: '2026-12-02 11:30:00' },
      { username: 't_laura', vinculo: 'planta_permanente', guardada: '2026-12-01 10:00:00' },
      { username: 't_persona', vinculo: null, guardada: '2026-12-04 16:45:00' },
      { username: 't_sofia', vinculo: 'contrato', guardada: '2026-12-03 09:15:00' }
    ]);
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.equal((await columnas(root, BASE_PLANTA_TRANSITORIA)).filter(esLoNuevo).length, 1);
    // Cada persona con su vínculo y la misma fecha de guardado; el año, igual y con las horas de franquicia en NULL (42)
    assert.deepEqual(await personas(), antes.personas);
    assert.deepEqual(await anios(), antes.anios);
    assert.deepEqual(await horasFranquicia(), [{ anio: 2026, horas_franquicia: null }]);
    // El vínculo nuevo entra
    await root.query(`UPDATE ${enLaBase('usuarios')} SET vinculo = 'planta_transitoria' WHERE id = ?`, [laura]);
    assert.equal((await personas()).find(p => p.username === 't_laura').vinculo, 'planta_transitoria');
  });

  it('el rollback se puede repetir: la planta transitoria pasa a planta permanente con el mismo updated_at, el vínculo queda en tres valores y sin la columna, y la migración vuelve a dejar la estructura de schema.sql', async () => {
    await crearBase({ conLoNuevo: true });
    const sofia = await cargarPersona('t_sofia', 'Sofía Paz', 'planta_transitoria', '2026-12-01 10:00:00');
    await cargarPersona('t_julieta', 'Julieta Ferreyra', 'contrato', '2026-12-02 11:30:00');
    await cargarPersona('t_persona', 'Persona de Prueba', null, '2026-12-03 09:15:00');
    await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_anios')} (usuario_id, anio, dias_vacaciones, estudios, horas_franquicia, updated_at) VALUES (?, 2027, 20, NULL, 21, '2026-12-04 16:45:00')`,
      [sofia]);
    assert.deepEqual(await horasFranquicia(), [{ anio: 2027, horas_franquicia: 21 }]);
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin la columna y con el vínculo de tres valores
    assert.deepEqual(await columnas(root, BASE_PLANTA_TRANSITORIA), await deMain());
    assert.deepEqual(await vinculoDe(BASE_PLANTA_TRANSITORIA), [VINCULO_ANTES]);
    // La planta transitoria, en planta permanente con la misma fecha de guardado; las otras dos, como estaban
    assert.deepEqual(await personas(), [
      { username: 't_julieta', vinculo: 'contrato', guardada: '2026-12-02 11:30:00' },
      { username: 't_persona', vinculo: null, guardada: '2026-12-03 09:15:00' },
      { username: 't_sofia', vinculo: 'planta_permanente', guardada: '2026-12-01 10:00:00' }
    ]);
    // El año sigue, sin las horas de franquicia
    assert.deepEqual(await anios(), [{ anio: 2027, dias_vacaciones: 20, estudios: null, guardada: '2026-12-04 16:45:00' }]);
    // La migración vuelve a dejar exactamente la estructura de schema.sql; la persona sigue en planta permanente y las horas no
    // vuelven: se perdieron
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.equal((await personas()).find(p => p.username === 't_sofia').vinculo, 'planta_permanente');
    assert.deepEqual(await horasFranquicia(), [{ anio: 2027, horas_franquicia: null }]);
  });
});

// Los días de vacaciones que restituye un asueto (spec 2026-10-31-mi-espacio-dias-restituidos, 6 y 14): el tipo 'restituidos'
// de mi_espacio_licencias, los pedidos de restitución (mi_espacio_restituciones) y la foto de los días por restituir
// (mi_espacio_restituibles). La migración y su vuelta atrás, sobre una base descartable creada con schema.sql. La persona y las
// fechas son las de la maqueta, inventadas
describe('migracion-mi-espacio-restituciones.sql', () => {
  const BASE_RESTITUCIONES = 'rpad_schema_mi_espacio_restituciones_test';
  const MIGRACION = 'migracion-mi-espacio-restituciones.sql';
  const ROLLBACK = 'rollback-mi-espacio-restituciones.sql';
  // Lo que se le sumó después, con la licencia por maternidad: su MODIFY le vuelve a poner 'maternidad' al final del tipo, que
  // el de esta deja en diez valores. Va después de esta
  const MIGRACION_MATERNIDAD = 'migracion-mi-espacio-maternidad.sql';
  // Las tablas que cambian, para comparar lo que las columnas no muestran
  const TABLAS_QUE_CAMBIAN = ['mi_espacio_licencias', ...TABLAS_MI_ESPACIO_RESTITUCIONES];
  // El tipo de licencia, como lo escriben la migración (diez valores) y la vuelta atrás (nueve)
  const ENUM_DIEZ = "enum('vacaciones','franquicia','estudios','medica','medica_extraordinaria','familiar','franco','horas_a_favor','uso_autorizado','restituidos')";
  const ENUM_NUEVE = "enum('vacaciones','franquicia','estudios','medica','medica_extraordinaria','familiar','franco','horas_a_favor','uso_autorizado')";
  const escapar = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const sentencias = (archivo) => codigo(archivo).split(';').map(s => s.trim()).filter(Boolean);
  const enLaBase = (tabla) => `\`${BASE_RESTITUCIONES}\`.\`${tabla}\``;
  const tipoDeLicencia = async (base) => (await columnas(root, base)).filter(c => c.startsWith('mi_espacio_licencias.tipo '));
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main): sin las dos tablas (la
  // foto primero: apunta a los pedidos) y con el tipo de nueve valores
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_RESTITUCIONES}\``);
    await root.query(`CREATE DATABASE \`${BASE_RESTITUCIONES}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_RESTITUCIONES}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) {
      await root.query(`DROP TABLE mi_espacio_restituibles;
        DROP TABLE mi_espacio_restituciones;
        ALTER TABLE mi_espacio_licencias MODIFY tipo ${ENUM_NUEVE} NOT NULL;`);
    }
  };
  // La persona de la maqueta (inventada), los dos asuetos cargados después y sus vacaciones del 11/12/2026 al 08/01/2027
  const cargarVacaciones = async () => {
    const [{ insertId: usuario }] = await root.query(
      `INSERT INTO ${enLaBase('usuarios')} (username, password_hash, nombre_completo, email, rol, vinculo) VALUES ('t_admin', 'x', 'Julieta Ferreyra', 't_admin@rpad.test', 'admin', 'planta_permanente')`);
    const asueto = async (fecha) => (await root.query(
      `INSERT INTO ${enLaBase('feriados')} (fecha, nombre, tipo, creado_por) VALUES (?, 'Asueto', 'no_laborable', ?)`, [fecha, usuario]))[0].insertId;
    const asuetos = [await asueto('2026-12-24'), await asueto('2026-12-31')];
    const [{ insertId: vacaciones }] = await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_licencias')} (usuario_id, tipo, desde, hasta) VALUES (?, 'vacaciones', '2026-12-11', '2027-01-08')`, [usuario]);
    return { usuario, asuetos, vacaciones };
  };
  // La foto de los dos asuetos sobre las vacaciones, sin pedir todavía
  const sacarLaFoto = async ({ asuetos, vacaciones }) => {
    for (const [i, fecha] of ['2026-12-24', '2026-12-31'].entries()) {
      await root.query(`INSERT INTO ${enLaBase('mi_espacio_restituibles')} (licencia_id, feriado_id, fecha) VALUES (?, ?, ?)`,
        [vacaciones, asuetos[i], fecha]);
    }
  };
  // El caso A: la carga de los días restituidos del 12/04 al 13/04/2027 (guardada el 01/04/2027 a las 10:00), su pedido y la
  // foto sellada y enlazada a él
  const cargarLosRestituidos = async ({ usuario, vacaciones }) => {
    const [{ insertId: carga }] = await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_licencias')} (usuario_id, tipo, desde, hasta, updated_at) VALUES (?, 'restituidos', '2027-04-12', '2027-04-13', '2027-04-01 10:00:00')`,
      [usuario]);
    const [{ insertId: pedido }] = await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_restituciones')} (usuario_id, licencia_id, anio, caso, dias, primer_asueto, tanda, fecha, carga_id)
       VALUES (?, ?, 2024, 'tomar', 2, '2026-12-24', 0, '2027-04-01', ?)`, [usuario, vacaciones, carga]);
    await root.query(`UPDATE ${enLaBase('mi_espacio_restituibles')} SET tanda = 0, restitucion_id = ? WHERE licencia_id = ?`, [pedido, vacaciones]);
    return { carga, pedido };
  };
  const contarEn = async (tabla) => {
    const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM ${enLaBase(tabla)}`);
    return total;
  };
  const licencias = async () => (await root.query(
    `SELECT id, tipo, DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta,
            DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS guardada, activo
     FROM ${enLaBase('mi_espacio_licencias')} ORDER BY id`))[0].map(f => ({ ...f }));
  // La misma estructura que schema.sql: las columnas, en su orden, y también las claves foráneas, los índices, el motor y la
  // colación, que las columnas no muestran
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_RESTITUCIONES), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_RESTITUCIONES, TABLAS_QUE_CAMBIAN), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_QUE_CAMBIAN));
    assert.deepEqual(await indicesDe(root, BASE_RESTITUCIONES, TABLAS_QUE_CAMBIAN), await indicesDe(root, BASE_TEMPORAL, TABLAS_QUE_CAMBIAN));
    assert.deepEqual(await motoresDe(root, BASE_RESTITUCIONES, TABLAS_QUE_CAMBIAN), await motoresDe(root, BASE_TEMPORAL, TABLAS_QUE_CAMBIAN));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_RESTITUCIONES}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y la migración solo agrega (nada de DROP, RENAME ni CHECK)', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
    // Los acentos de los comentarios llegan bien desde phpMyAdmin
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    // Lo único que se ejecuta, además de SET NAMES: el tipo con 'restituidos' al final (se puede repetir) y las dos tablas, si
    // todavía no están, primero los pedidos (la foto los apunta)
    const lista = sentencias(MIGRACION);
    assert.equal(lista.length, 4, lista.join('\n---\n'));
    assert.match(lista[1], new RegExp(`^ALTER TABLE \`mi_espacio_licencias\` MODIFY \`tipo\` ${escapar(ENUM_DIEZ)} NOT NULL$`));
    assert.match(lista[2], /^CREATE TABLE IF NOT EXISTS `mi_espacio_restituciones`/);
    assert.match(lista[3], /^CREATE TABLE IF NOT EXISTS `mi_espacio_restituibles`/);
  });

  it('las cabeceras dicen la spec, que es obligatoria, el orden, que se puede repetir, cómo se verifica y cómo se deshace; el rollback, qué se pierde y qué va después', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-10-31-mi-espacio-dias-restituidos-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    // El código anterior anda con la estructura nueva, y la migración no carga datos
    assert.match(cabecera(MIGRACION), /el código anterior sigue funcionando/);
    assert.match(cabecera(MIGRACION), /nunca guarda 'restituidos'/);
    assert.match(cabecera(MIGRACION), /No carga datos/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-horas-mes-anterior\.sql/);
    // Por qué es obligatoria: estadosDe lee las dos tablas, y Configuración → Feriados saca la foto
    assert.match(cabecera(MIGRACION), /Es obligatoria/);
    assert.match(cabecera(MIGRACION), /estadosDe/);
    assert.match(cabecera(MIGRACION), /Configuración → Feriados no puede corregir ningún feriado/);
    assert.match(cabecera(MIGRACION), /cuando cae en unas vacaciones ya cargadas/);
    assert.match(cabecera(MIGRACION), /«no rige» y la baja siguen andando/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-mi-espacio-restituciones\.sql/);
    // La verificación, comentada al final
    assert.match(cabecera(MIGRACION), /SHOW TABLES LIKE 'mi_espacio_restitu%';/);
    assert.match(cabecera(MIGRACION), /tiene que dar 2 filas/);
    assert.match(cabecera(ROLLBACK), /migracion-mi-espacio-restituciones\.sql/);
    assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
    // Lo que pasa, dicho con su nombre: las cargas de días restituidos pasan a vacaciones; se pierden los pedidos y la foto
    assert.match(cabecera(ROLLBACK), /pasan a vacaciones/);
    assert.match(cabecera(ROLLBACK), /Se pierden los pedidos de restitución y la foto/);
    assert.match(cabecera(ROLLBACK), /nueve valores/);
    // Y si también se deshace «Sumar al mes anterior», esto va antes; y antes que las de Mi espacio y los feriados, que la base
    // no dejaría borrar con estas tablas puestas
    assert.match(cabecera(ROLLBACK), /rollback-mi-espacio-horas-mes-anterior\.sql\), esto va antes/);
    assert.match(cabecera(ROLLBACK), /rollback-mi-espacio\.sql/);
    assert.match(cabecera(ROLLBACK), /rollback-feriados\.sql/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('el rollback pasa las cargas de días restituidos a vacaciones, borra primero la foto y después los pedidos, y deja el tipo con nueve valores', () => {
    const lista = sentencias(ROLLBACK);
    assert.equal(lista.length, 5, lista.join('\n---\n'));
    // Sin tocar la fecha de su nota (updated_at): la vuelta atrás no es un guardado de la persona
    assert.match(lista[1],
      /^UPDATE `mi_espacio_licencias` SET `tipo` = 'vacaciones', `updated_at` = `updated_at` WHERE `tipo` = 'restituidos'$/);
    assert.deepEqual([...codigo(ROLLBACK).matchAll(/DROP TABLE IF EXISTS `(\w+)`/gi)].map(m => m[1]),
      ['mi_espacio_restituibles', 'mi_espacio_restituciones']);
    assert.match(lista[2], /^DROP TABLE IF EXISTS `mi_espacio_restituibles`$/);
    assert.match(lista[3], /^DROP TABLE IF EXISTS `mi_espacio_restituciones`$/);
    assert.match(lista[4], new RegExp(`^ALTER TABLE \`mi_espacio_licencias\` MODIFY \`tipo\` ${escapar(ENUM_NUEVE)} NOT NULL$`));
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELETE|TRUNCATE|INSERT|RENAME)\b/i);
  });

  it('el tipo con \'restituidos\' y las dos tablas están en schema.sql y en la base del .env', async () => {
    for (const base of [BASE_TEMPORAL, process.env.DB_NAME]) {
      assert.deepEqual(await tipoDeLicencia(base), [TIPO_DE_LICENCIA], base);
      const [tablas] = await root.query(
        `SELECT TABLE_NAME AS tabla FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN (?) ORDER BY TABLE_NAME`,
        [base, TABLAS_MI_ESPACIO_RESTITUCIONES]);
      assert.deepEqual(tablas.map(t => t.tabla), TABLAS_MI_ESPACIO_RESTITUCIONES, base);
    }
  });

  it('desde la estructura de main deja la de schema.sql, se puede repetir y lo ya cargado no cambia', async () => {
    await crearBase({ conLoNuevo: false });
    const anterior = await columnas(root, BASE_RESTITUCIONES);
    assert.ok(!anterior.some(esDeLosDiasRestituidos), 'la base de partida ya tiene las tablas');
    assert.deepEqual(await tipoDeLicencia(BASE_RESTITUCIONES), [TIPO_DE_LICENCIA_ANTES]);
    const { vacaciones } = await cargarVacaciones();
    const antes = await licencias();
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    // Y lo que se le sumó después: 'maternidad', al final del tipo
    await root.query(sql(MIGRACION_MATERNIDAD));
    await comoSchema();
    // Las vacaciones siguen como estaban, también la fecha de su nota
    assert.deepEqual(await licencias(), antes);
    assert.equal(antes[0].id, vacaciones);
    // Lo que escribe el código de antes, con la estructura nueva, entra igual
    await root.query(`INSERT INTO ${enLaBase('mi_espacio_licencias')} (usuario_id, tipo, desde, hasta) SELECT usuario_id, 'franco', '2027-02-15', '2027-02-15' FROM ${enLaBase('mi_espacio_licencias')} LIMIT 1`);
    assert.equal(await contarEn('mi_espacio_licencias'), 2);
  });

  it('el rollback se puede repetir: la carga de días restituidos pasa a vacaciones (sin cambiar la fecha de su nota), se borran la foto y los pedidos, y la migración la recupera', async () => {
    await crearBase({ conLoNuevo: true });
    const datos = await cargarVacaciones();
    await sacarLaFoto(datos);
    const { carga } = await cargarLosRestituidos(datos);
    assert.equal(await contarEn('mi_espacio_restituibles'), 2);
    assert.equal(await contarEn('mi_espacio_restituciones'), 1);
    const antes = await licencias();
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin las dos tablas y con el tipo de nueve valores
    assert.deepEqual(await columnas(root, BASE_RESTITUCIONES), sinLosDiasRestituidos(await columnas(root, BASE_TEMPORAL)));
    // Las dos cargas siguen, con sus fechas: la de los días restituidos, como unas vacaciones, y con la fecha de su nota
    assert.deepEqual(await licencias(), antes.map(l => (l.id === carga ? { ...l, tipo: 'vacaciones' } : l)));
    assert.deepEqual((await licencias()).find(l => l.id === carga),
      { id: carga, tipo: 'vacaciones', desde: '2027-04-12', hasta: '2027-04-13', guardada: '2027-04-01 10:00:00', activo: 1 });
    // La persona y los asuetos siguen
    assert.equal(await contarEn('usuarios'), 1);
    assert.equal(await contarEn('feriados'), 2);
    // La migración (y después la de la licencia por maternidad) vuelve a dejar exactamente la estructura de schema.sql, sin
    // pedidos ni foto
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION_MATERNIDAD));
    await comoSchema();
    assert.equal(await contarEn('mi_espacio_restituciones'), 0);
    assert.equal(await contarEn('mi_espacio_restituibles'), 0);
  });

  // Un día, una sola vez por carga (la foto se saca con INSERT IGNORE); el tipo 'restituidos' entra; y qué pasa al borrar cada
  // cosa. Con la estructura de schema.sql y con la de la migración
  for (const origen of ['schema.sql', 'la migración']) {
    it(`la foto, una vez por carga y día, y lo que se borra con cada cosa (${origen})`, async () => {
      await crearBase({ conLoNuevo: origen === 'schema.sql' });
      if (origen === 'la migración') await root.query(sql(MIGRACION));
      const datos = await cargarVacaciones();
      await sacarLaFoto(datos);
      // El mismo día de la misma carga otra vez: con INSERT IGNORE no entra, y con un INSERT a secas la clave única lo frena
      const [ignorado] = await root.query(
        `INSERT IGNORE INTO ${enLaBase('mi_espacio_restituibles')} (licencia_id, feriado_id, fecha) VALUES (?, ?, '2026-12-24')`,
        [datos.vacaciones, datos.asuetos[0]]);
      assert.equal(ignorado.affectedRows, 0);
      await assert.rejects(
        root.query(`INSERT INTO ${enLaBase('mi_espacio_restituibles')} (licencia_id, feriado_id, fecha) VALUES (?, ?, '2026-12-24')`,
          [datos.vacaciones, datos.asuetos[0]]),
        { code: 'ER_DUP_ENTRY' });
      // Una foto sin pedir: sin tanda ni pedido
      const foto = async () => (await root.query(
        `SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, tanda, restitucion_id FROM ${enLaBase('mi_espacio_restituibles')} ORDER BY fecha`))[0]
        .map(f => ({ ...f }));
      assert.deepEqual(await foto(), [
        { fecha: '2026-12-24', tanda: null, restitucion_id: null },
        { fecha: '2026-12-31', tanda: null, restitucion_id: null }
      ]);
      // El caso A: la carga 'restituidos' entra en el tipo, con su pedido y la foto sellada
      const { carga, pedido } = await cargarLosRestituidos(datos);
      const [[pedidoLeido]] = await root.query(
        `SELECT caso, dias, DATE_FORMAT(primer_asueto, '%Y-%m-%d') AS primer_asueto, tanda, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, carga_id, activo
         FROM ${enLaBase('mi_espacio_restituciones')} WHERE id = ?`, [pedido]);
      assert.deepEqual({ ...pedidoLeido },
        { caso: 'tomar', dias: 2, primer_asueto: '2026-12-24', tanda: 0, fecha: '2027-04-01', carga_id: carga, activo: 1 });
      // Borrar la carga de días restituidos deja el pedido sin ella
      await root.query(`DELETE FROM ${enLaBase('mi_espacio_licencias')} WHERE id = ?`, [carga]);
      const [[{ carga_id: sinCarga }]] = await root.query(`SELECT carga_id FROM ${enLaBase('mi_espacio_restituciones')} WHERE id = ?`, [pedido]);
      assert.equal(sinCarga, null);
      // Borrar el pedido deja la foto sin pedir, con su tanda
      await root.query(`DELETE FROM ${enLaBase('mi_espacio_restituciones')} WHERE id = ?`, [pedido]);
      assert.deepEqual(await foto(), [
        { fecha: '2026-12-24', tanda: 0, restitucion_id: null },
        { fecha: '2026-12-31', tanda: 0, restitucion_id: null }
      ]);
      // Borrar un feriado borra su foto
      await root.query(`DELETE FROM ${enLaBase('feriados')} WHERE id = ?`, [datos.asuetos[1]]);
      assert.deepEqual((await foto()).map(f => f.fecha), ['2026-12-24']);
      // Borrar las vacaciones borra sus pedidos y lo que quedaba de su foto
      await root.query(
        `INSERT INTO ${enLaBase('mi_espacio_restituciones')} (usuario_id, licencia_id, anio, caso, dias, primer_asueto, tanda, fecha)
         VALUES (?, ?, 2025, 'restituir', 1, '2026-12-24', 1, '2027-04-01')`, [datos.usuario, datos.vacaciones]);
      await root.query(`DELETE FROM ${enLaBase('mi_espacio_licencias')} WHERE id = ?`, [datos.vacaciones]);
      assert.equal(await contarEn('mi_espacio_restituciones'), 0);
      assert.equal(await contarEn('mi_espacio_restituibles'), 0);
      // Borrar a la persona borra sus pedidos (los usuarios no se borran: se desactivan)
      const [{ insertId: otras }] = await root.query(
        `INSERT INTO ${enLaBase('mi_espacio_licencias')} (usuario_id, tipo, desde, hasta) VALUES (?, 'vacaciones', '2027-03-01', '2027-03-05')`, [datos.usuario]);
      await root.query(
        `INSERT INTO ${enLaBase('mi_espacio_restituciones')} (usuario_id, licencia_id, anio, caso, dias, primer_asueto, tanda, fecha)
         VALUES (?, ?, 2025, 'restituir', 1, '2027-03-03', 0, '2027-03-10')`, [datos.usuario, otras]);
      await root.query(`DELETE FROM ${enLaBase('usuarios')} WHERE id = ?`, [datos.usuario]);
      assert.equal(await contarEn('mi_espacio_restituciones'), 0);
    });
  }
});

// La firma digital de las Notas Digitales (spec 2026-11-03-notas-firma-digital, 8): cinco columnas de notas_digitales y el interruptor de
// notas_digitales_config. La migración y su vuelta atrás, sobre una base descartable creada con schema.sql
describe('migracion-notas-firma-digital.sql', () => {
  const BASE_FIRMA = 'rpad_schema_notas_firma_digital_test';
  const MIGRACION = 'migracion-notas-firma-digital.sql';
  const ROLLBACK = 'rollback-notas-firma-digital.sql';
  const TABLAS = ['notas_digitales', 'notas_digitales_config'];
  const NUEVAS = ['notas_digitales.espera_firma', 'notas_digitales.pdf_firmado', 'notas_digitales.firmado_por', 'notas_digitales.firmado_at',
    'notas_digitales.firma_subida_por', 'notas_digitales_config.firma_digital_activa'];
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const enLaBase = (tabla) => `\`${BASE_FIRMA}\`.\`${tabla}\``;
  const esLoNuevo = (c) => NUEVAS.some(n => c.startsWith(`${n} `));
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main)
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_FIRMA}\``);
    await root.query(`CREATE DATABASE \`${BASE_FIRMA}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_FIRMA}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) {
      await root.query(`ALTER TABLE notas_digitales DROP FOREIGN KEY fk_notas_firma_subida_por, DROP KEY fk_notas_firma_subida_por,
        DROP COLUMN firma_subida_por, DROP COLUMN firmado_at, DROP COLUMN firmado_por, DROP COLUMN pdf_firmado, DROP COLUMN espera_firma`);
      await root.query('ALTER TABLE notas_digitales_config DROP COLUMN firma_digital_activa');
    }
  };
  // Una nota, como la escribe el código de antes (sin nombrar lo nuevo)
  const cargarNota = () => root.query(
    `INSERT INTO ${enLaBase('notas_digitales')} (numero, anio, tipo, gestion, fecha, asunto, para, html, texto, pdf)
     VALUES (1, 2026, 'aviso', 'interna', '2026-12-01', 'Nota', 'a@ejemplo.gob.ar', '<p>x</p>', 'x', 'bytes')`);
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_FIRMA), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_FIRMA, TABLAS), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await indicesDe(root, BASE_FIRMA, TABLAS), await indicesDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await motoresDe(root, BASE_FIRMA, TABLAS), await motoresDe(root, BASE_TEMPORAL, TABLAS));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_FIRMA}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y la migración solo agrega', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DROP TABLE|DELETE|UPDATE|TRUNCATE|INSERT|RENAME)\b/i);
  });

  it('las cabeceras dicen la spec, el orden, que es obligatoria, que se puede repetir y qué se pierde', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-11-03-notas-firma-digital-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    assert.match(cabecera(MIGRACION), /el código anterior sigue funcionando/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-horas-acumuladas\.sql/);
    assert.match(cabecera(MIGRACION), /Es obligatoria/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-notas-firma-digital\.sql/);
    assert.match(cabecera(ROLLBACK), /migracion-notas-firma-digital\.sql/);
    assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
    assert.match(cabecera(ROLLBACK), /se pierden las copias firmadas/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('las columnas están en schema.sql y en la base del .env, una vez cada una, con el interruptor apagado de entrada', async () => {
    for (const base of [BASE_TEMPORAL, process.env.DB_NAME]) {
      const nuevas = (await columnas(root, base)).filter(esLoNuevo);
      assert.equal(nuevas.length, NUEVAS.length, `${base}\n${nuevas.join('\n')}`);
      assert.ok(nuevas.includes('notas_digitales.espera_firma tinyint(1) null=NO default=0 key='), nuevas.join('\n'));
      assert.ok(nuevas.includes('notas_digitales_config.firma_digital_activa tinyint(1) null=NO default=0 key='), nuevas.join('\n'));
      assert.ok(nuevas.includes('notas_digitales.pdf_firmado mediumblob null=YES default=NULL key='), nuevas.join('\n'));
    }
  });

  it('desde la estructura de main deja la de schema.sql, se puede repetir y lo ya cargado no cambia', async () => {
    await crearBase({ conLoNuevo: false });
    assert.ok(!(await columnas(root, BASE_FIRMA)).some(esLoNuevo), 'la base de partida ya tiene lo nuevo');
    await cargarNota();
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    await comoSchema();
    const [[nota]] = await root.query(`SELECT espera_firma, pdf_firmado, firmado_por, firmado_at, firma_subida_por, CAST(pdf AS CHAR) AS pdf FROM ${enLaBase('notas_digitales')}`);
    assert.deepEqual({ ...nota }, { espera_firma: 0, pdf_firmado: null, firmado_por: null, firmado_at: null, firma_subida_por: null, pdf: 'bytes' });
    const [[config]] = await root.query(`SELECT firma_digital_activa FROM ${enLaBase('notas_digitales_config')}`);
    assert.equal(config.firma_digital_activa, 0);
    // Lo que escribe el código de antes, con lo nuevo puesto, también queda como no esperando
    await root.query(`UPDATE ${enLaBase('notas_digitales')} SET numero = 2`);
    await cargarNota();
    const [filas] = await root.query(`SELECT espera_firma FROM ${enLaBase('notas_digitales')}`);
    assert.deepEqual(filas.map(f => f.espera_firma), [0, 0]);
  });

  it('la FK deja la nota si se borra quien la subió, y el rollback se puede repetir sin tocar las notas', async () => {
    await crearBase({ conLoNuevo: true });
    await cargarNota();
    const [{ insertId: usuario }] = await root.query(
      `INSERT INTO ${enLaBase('usuarios')} (username, password_hash, nombre_completo, email, rol) VALUES ('t_firma', 'x', 'Sofía Paz', 't_firma@ejemplo.gob.ar', 'admin')`);
    await root.query(`UPDATE ${enLaBase('notas_digitales')} SET firma_subida_por = ?, pdf_firmado = 'firmado'`, [usuario]);
    await root.query(`DELETE FROM ${enLaBase('usuarios')} WHERE id = ?`, [usuario]);
    const [[conFirma]] = await root.query(`SELECT firma_subida_por, CAST(pdf_firmado AS CHAR) AS firmado FROM ${enLaBase('notas_digitales')}`);
    assert.deepEqual({ ...conFirma }, { firma_subida_por: null, firmado: 'firmado' });
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    const deMain = (await columnas(root, BASE_TEMPORAL)).filter(c => !esLoNuevo(c));
    assert.deepEqual(await columnas(root, BASE_FIRMA), deMain);
    const [[nota]] = await root.query(`SELECT numero, CAST(pdf AS CHAR) AS pdf FROM ${enLaBase('notas_digitales')}`);
    assert.deepEqual({ ...nota }, { numero: 1, pdf: 'bytes' });
    await root.query(sql(MIGRACION));
    await comoSchema();
  });
});

// La leyenda de la firma digital (spec 2026-11-04-firma-digital-leyenda, 6): la copia que se firma. La migración y su vuelta atrás, sobre una
// base descartable creada con schema.sql
describe('migracion-notas-firma-leyenda.sql', () => {
  const BASE_LEYENDA = 'rpad_schema_notas_firma_leyenda_test';
  const MIGRACION = 'migracion-notas-firma-leyenda.sql';
  const ROLLBACK = 'rollback-notas-firma-leyenda.sql';
  const TABLAS = ['notas_digitales'];
  const COLUMNA = 'notas_digitales.pdf_para_firmar';
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const enLaBase = (tabla) => `\`${BASE_LEYENDA}\`.\`${tabla}\``;
  const esLoNuevo = (c) => c.startsWith(`${COLUMNA} `);
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_LEYENDA}\``);
    await root.query(`CREATE DATABASE \`${BASE_LEYENDA}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_LEYENDA}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) await root.query('ALTER TABLE notas_digitales DROP COLUMN pdf_para_firmar');
  };
  const cargarNota = () => root.query(
    `INSERT INTO ${enLaBase('notas_digitales')} (numero, anio, tipo, gestion, fecha, asunto, para, html, texto, pdf)
     VALUES (1, 2026, 'aviso', 'interna', '2026-12-01', 'Nota', 'a@ejemplo.gob.ar', '<p>x</p>', 'x', 'bytes')`);

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_LEYENDA}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, y la migración solo agrega', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DROP TABLE|DELETE|UPDATE|TRUNCATE|INSERT|RENAME)\b/i);
  });

  it('las cabeceras dicen la spec, el orden, que es obligatoria, que se puede repetir y qué se pierde', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-11-04-firma-digital-leyenda-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-notas-firma-digital\.sql/);
    assert.match(cabecera(MIGRACION), /Es obligatoria/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-notas-firma-leyenda\.sql/);
    assert.match(cabecera(ROLLBACK), /migracion-notas-firma-leyenda\.sql/);
    assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
    assert.match(cabecera(ROLLBACK), /antes de\s+(--\s+)?rollback-notas-firma-digital\.sql/);
    assert.match(cabecera(ROLLBACK), /se pierden las copias con la leyenda/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('la columna está en schema.sql y en la base del .env, una vez, nula y sin valor', async () => {
    for (const base of [BASE_TEMPORAL, process.env.DB_NAME]) {
      const nuevas = (await columnas(root, base)).filter(esLoNuevo);
      assert.deepEqual(nuevas, [`${COLUMNA} mediumblob null=YES default=NULL key=`], base);
    }
  });

  it('desde la estructura de main deja la de schema.sql, se puede repetir y lo ya cargado no cambia', async () => {
    await crearBase({ conLoNuevo: false });
    assert.ok(!(await columnas(root, BASE_LEYENDA)).some(esLoNuevo), 'la base de partida ya tiene lo nuevo');
    await cargarNota();
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    assert.deepEqual(await columnas(root, BASE_LEYENDA), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await indicesDe(root, BASE_LEYENDA, TABLAS), await indicesDe(root, BASE_TEMPORAL, TABLAS));
    const [[nota]] = await root.query(`SELECT pdf_para_firmar, CAST(pdf AS CHAR) AS pdf FROM ${enLaBase('notas_digitales')}`);
    assert.deepEqual({ ...nota }, { pdf_para_firmar: null, pdf: 'bytes' });
  });

  it('el rollback deja la estructura de main, se puede repetir y no toca las notas', async () => {
    await crearBase({ conLoNuevo: true });
    await cargarNota();
    await root.query(`UPDATE ${enLaBase('notas_digitales')} SET pdf_para_firmar = 'copia'`);
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    const deMain = (await columnas(root, BASE_TEMPORAL)).filter(c => !esLoNuevo(c));
    assert.deepEqual(await columnas(root, BASE_LEYENDA), deMain);
    const [[nota]] = await root.query(`SELECT CAST(pdf AS CHAR) AS pdf FROM ${enLaBase('notas_digitales')}`);
    assert.equal(nota.pdf, 'bytes');
  });
});

// El aviso diario de la agenda y de quién depende cada usuario (spec 2026-11-04-agenda-aviso-y-dependencia, 9): dos columnas de
// usuarios, una de los eventos y dos tablas, y los Laborales «para todos» de antes, que pasan a filas sin cambiar quién los ve
describe('migracion-mi-espacio-eventos-diario.sql', () => {
  const BASE_DIARIO = 'rpad_schema_mi_espacio_eventos_diario_test';
  const MIGRACION = 'migracion-mi-espacio-eventos-diario.sql';
  const ROLLBACK = 'rollback-mi-espacio-eventos-diario.sql';
  const TABLAS = ['usuarios', 'mi_espacio_eventos', 'mi_espacio_evento_informados', 'mi_espacio_diario_envios'];
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const enLaBase = (tabla) => `\`${BASE_DIARIO}\`.\`${tabla}\``;
  const esLoNuevo = (c) => ['usuarios.depende_de ', 'usuarios.eventos_por_mail ', 'mi_espacio_eventos.publicado_at ', 'mi_espacio_evento_informados.', 'mi_espacio_diario_envios.']
    .some(inicio => c.startsWith(inicio));
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_DIARIO}\``);
    await root.query(`CREATE DATABASE \`${BASE_DIARIO}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_DIARIO}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) {
      await root.query(`DROP TABLE mi_espacio_diario_envios;
        DROP TABLE mi_espacio_evento_informados;
        ALTER TABLE mi_espacio_eventos DROP COLUMN publicado_at;
        ALTER TABLE usuarios DROP FOREIGN KEY fk_usuarios_depende_de, DROP KEY fk_usuarios_depende_de, DROP COLUMN eventos_por_mail, DROP COLUMN depende_de;`);
    }
  };
  const persona = async (clave, rol, { activo = 1 } = {}) => {
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('usuarios')} (username, password_hash, nombre_completo, email, rol, activo) VALUES (?, 'x', ?, ?, ?, ?)`,
      [`t_${clave}`, `Test ${clave}`, `t_${clave}@rpad.test`, rol, activo]);
    return insertId;
  };
  const evento = async (creadoPor, { compartido = 1, paraTodos = 1, publico = 0 } = {}) => {
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_eventos')} (creado_por, titulo, fecha, desde, compartido, para_todos, publico) VALUES (?, 'Reunión de equipo', '2026-11-12', '10:00', ?, ?, ?)`,
      [creadoPor, compartido, paraTodos, publico]);
    return insertId;
  };
  const filasDe = async (eventoId) => {
    const [filas] = await root.query(`SELECT usuario_id, sin_recordatorio FROM ${enLaBase('mi_espacio_evento_personas')} WHERE evento_id = ? ORDER BY usuario_id`, [eventoId]);
    return filas.map(fila => [fila.usuario_id, fila.sin_recordatorio]);
  };
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_DIARIO), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_DIARIO, TABLAS), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await indicesDe(root, BASE_DIARIO, TABLAS), await indicesDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await motoresDe(root, BASE_DIARIO, TABLAS), await motoresDe(root, BASE_TEMPORAL, TABLAS));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_DIARIO}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE, ni nada que borre columnas o tablas', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
  });

  it('las cabeceras dicen la spec, el orden, hasta cuándo se puede repetir y qué se pierde', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-11-04-agenda-aviso-y-dependencia-design\.md/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-notas-firma-leyenda\.sql/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr SOLO ANTES del Restart del código nuevo/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-mi-espacio-eventos-diario\.sql/);
    assert.match(cabecera(ROLLBACK), /primero volver a subir los archivos anteriores/);
    assert.match(cabecera(ROLLBACK), /Se pierden/);
    assert.match(cabecera(ROLLBACK), /pasa a ser solo para la administración/);
    assert.match(cabecera(ROLLBACK), /rollback-mi-espacio-agenda\.sql/);
  });

  it('desde la estructura de main deja la de schema.sql, y el rollback la devuelve', async () => {
    await crearBase({ conLoNuevo: false });
    assert.ok(!(await columnas(root, BASE_DIARIO)).some(esLoNuevo), 'la base de partida ya tiene lo nuevo');
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    await comoSchema();
    const jefa = await persona('jefa', 'admin');
    await root.query(`UPDATE ${enLaBase('usuarios')} SET depende_de = ? WHERE id = ?`, [jefa, await persona('gente', 'lector')]);
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    const deMain = (await columnas(root, BASE_TEMPORAL)).filter(c => !esLoNuevo(c));
    assert.deepEqual(await columnas(root, BASE_DIARIO), deMain);
    await root.query(sql(MIGRACION));
    await comoSchema();
  });

  it('un Laboral «para todos» pasa a filas: la misma administración, con quien apagó su recordatorio tal como estaba', async () => {
    await crearBase({ conLoNuevo: false });
    const creadora = await persona('creadora', 'admin');
    const editor = await persona('editor', 'editor');
    const apagada = await persona('apagada', 'superadmin');
    const inactiva = await persona('inactiva', 'admin', { activo: 0 });
    const exAdministracion = await persona('ex', 'lector');
    const lector = await persona('lector', 'lector');
    const paraTodos = await evento(creadora);
    await root.query(`INSERT INTO ${enLaBase('mi_espacio_evento_personas')} (evento_id, usuario_id, sin_recordatorio) VALUES (?, ?, 1), (?, ?, 1), (?, ?, 1)`,
      [paraTodos, apagada, paraTodos, exAdministracion, paraTodos, inactiva]);
    const conPersonas = await evento(creadora, { paraTodos: 0 });
    await root.query(`INSERT INTO ${enLaBase('mi_espacio_evento_personas')} (evento_id, usuario_id) VALUES (?, ?)`, [conPersonas, lector]);
    const privado = await evento(creadora, { compartido: 0, paraTodos: 0 });

    await root.query(sql(MIGRACION));

    // Ni quien lo creó, ni la desactivada, aunque hubiera apagado su recordatorio; quien dejó de ser administración, afuera: hoy no lo ve y no
    // tiene que empezar a verlo
    assert.deepEqual(await filasDe(paraTodos), [[editor, 0], [apagada, 1]].sort((a, b) => a[0] - b[0]));
    assert.ok(!(await filasDe(paraTodos)).some(([id]) => [creadora, inactiva, exAdministracion, lector].includes(id)));
    const [[fila]] = await root.query(`SELECT compartido, para_todos FROM ${enLaBase('mi_espacio_eventos')} WHERE id = ?`, [paraTodos]);
    assert.deepEqual({ ...fila }, { compartido: 1, para_todos: 0 });
    // Lo demás no cambia: un Laboral con personas, en cualquier rol, y un Privado sin filas
    assert.deepEqual(await filasDe(conPersonas), [[lector, 0]]);
    assert.deepEqual(await filasDe(privado), []);
    // Un Laboral «para todos» de una cuenta borrada también se convierte
    const sinCreador = await evento(null);
    await root.query(sql(MIGRACION));
    assert.deepEqual((await filasDe(sinCreador)).map(([id]) => id), [creadora, editor, apagada].sort((a, b) => a - b));
  });

  it('borrar a alguien deja sin jefe a quien dependía de esa persona, y borra sus marcas y sus envíos', async () => {
    await crearBase({ conLoNuevo: true });
    const jefa = await persona('jefa', 'admin');
    const gente = await persona('gente', 'lector');
    await root.query(`UPDATE ${enLaBase('usuarios')} SET depende_de = ? WHERE id = ?`, [jefa, gente]);
    const publico = await evento(gente, { compartido: 0, paraTodos: 0, publico: 1 });
    await root.query(`INSERT INTO ${enLaBase('mi_espacio_evento_informados')} (evento_id, usuario_id, fecha, informado_at) VALUES (?, ?, '2026-11-12', '2026-11-11 14:00:00')`, [publico, jefa]);
    await root.query(`INSERT INTO ${enLaBase('mi_espacio_diario_envios')} (usuario_id, dia, momento) VALUES (?, '2026-11-11', 'tarde')`, [jefa]);
    // Una misma persona, un solo mail por día y momento
    const [repetido] = await root.query(`INSERT IGNORE INTO ${enLaBase('mi_espacio_diario_envios')} (usuario_id, dia, momento) VALUES (?, '2026-11-11', 'tarde')`, [jefa]);
    assert.equal(repetido.affectedRows, 0);
    await root.query(`DELETE FROM ${enLaBase('usuarios')} WHERE id = ?`, [jefa]);
    const [[fila]] = await root.query(`SELECT depende_de FROM ${enLaBase('usuarios')} WHERE id = ?`, [gente]);
    assert.equal(fila.depende_de, null);
    for (const tabla of ['mi_espacio_evento_informados', 'mi_espacio_diario_envios']) {
      const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM ${enLaBase(tabla)}`);
      assert.equal(total, 0, tabla);
    }
  });
});

// El dato de la quincena (spec 2026-11-07-dato-quincena, 8 y 17): tres tablas nuevas, el archivo de las ediciones que manda Datito.
// La migración y su vuelta atrás, sobre una base descartable creada con schema.sql
describe('migracion-dato-quincena.sql', () => {
  const BASE_DATO_QUINCENA = 'rpad_schema_dato_quincena_test';
  const MIGRACION = 'migracion-dato-quincena.sql';
  const ROLLBACK = 'rollback-dato-quincena.sql';
  // Lo que se le sumó después, con el correo que manda el RPAD: dos de sus tablas apuntan a las ediciones. Su migración va después de
  // esta, y su vuelta atrás, antes que la de esta: la base lo exige
  const MIGRACION_CORREO = 'migracion-dato-quincena-correo.sql';
  const ROLLBACK_CORREO = 'rollback-dato-quincena-correo.sql';
  // Y la principal del equipo, que apunta a las propuestas: su migración va después de la del correo, y su vuelta atrás, primero
  const MIGRACION_PRINCIPAL_EQUIPO = 'migracion-dato-quincena-principal-equipo.sql';
  const ROLLBACK_PRINCIPAL_EQUIPO = 'rollback-dato-quincena-principal-equipo.sql';
  // Y la votación, que apunta a las ediciones: su migración va después de la de la principal del equipo, y su vuelta atrás, primero
  const MIGRACION_VOTACION = 'migracion-dato-quincena-votacion.sql';
  const ROLLBACK_VOTACION = 'rollback-dato-quincena-votacion.sql';
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const esDeLasTablas = (c) => TABLAS_DATO_QUINCENA.some(tabla => c.startsWith(`${tabla}.`));
  const enLaBase = (tabla) => `\`${BASE_DATO_QUINCENA}\`.\`${tabla}\``;
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main): primero la de la principal del
  // equipo y las del correo, que apuntan a las propuestas y a las ediciones
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_DATO_QUINCENA}\``);
    await root.query(`CREATE DATABASE \`${BASE_DATO_QUINCENA}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_DATO_QUINCENA}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) {
      await root.query([...TABLAS_DATO_QUINCENA, ...TABLAS_DATO_QUINCENA_CORREO, ...TABLAS_DATO_QUINCENA_PRINCIPAL_EQUIPO,
        ...TABLAS_DATO_QUINCENA_VOTACION].reverse().map(tabla => `DROP TABLE ${tabla};`).join('\n'));
    }
  };
  // Un área y un dataset (inventados) y un piloto con dos propuestas, una de ese dataset y otra de uno que no existe, y su infografía
  const METADATA = '{"titulo":"Ejemplo inventado: ñandú, acentos y un emoji 📊"}';
  const cargarDatos = async () => {
    const [{ insertId: area }] = await root.query(`INSERT INTO ${enLaBase('areas')} (nombre) VALUES ('Área inventada')`);
    const [{ insertId: dataset }] = await root.query(
      `INSERT INTO ${enLaBase('datasets')} (titulo, area_id, frecuencia_id, tema_principal_id, tipo_gestion) VALUES ('Dataset inventado', ?, 6, 1, 'interna')`,
      [area]);
    const [{ insertId: edicion }] = await root.query(
      `INSERT INTO ${enLaBase('dato_quincena_ediciones')} (clave, tipo, fecha_edicion, referencia_piloto, titulo, metadata, huella)
       VALUES ('dq:piloto:2026-11-04:piloto-4', 'piloto', '2026-11-04', 'piloto-4', 'Edición inventada', ?, ?)`,
      [METADATA, 'a'.repeat(64)]);
    await root.query(
      `INSERT INTO ${enLaBase('dato_quincena_propuestas')} (edicion_id, orden, titulo, cifra_clave, principal, dataset_id, dataset_nombre)
       VALUES (?, 1, 'Propuesta uno', 'Una cifra inventada', 1, ?, 'Dataset inventado'), (?, 2, 'Propuesta dos', 'Otra cifra', 0, NULL, 'Uno que no existe')`,
      [edicion, dataset, edicion]);
    await root.query(
      `INSERT INTO ${enLaBase('dato_quincena_adjuntos')} (edicion_id, campo, nombre, mime, bytes, sha256, contenido)
       VALUES (?, 'infografia_png', 'infografia.png', 'image/png', 4, ?, ?)`,
      [edicion, 'b'.repeat(64), Buffer.from([0x89, 0x50, 0x4e, 0x47])]);
    return { dataset, edicion };
  };
  const contarEn = async (tabla) => {
    const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM ${enLaBase(tabla)}`);
    return Number(total);
  };
  // La misma estructura que schema.sql: las columnas y también las claves foráneas, los índices, el motor y las colaciones, que las
  // columnas no muestran
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_DATO_QUINCENA), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_DATO_QUINCENA, TABLAS_DATO_QUINCENA), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA));
    assert.deepEqual(await indicesDe(root, BASE_DATO_QUINCENA, TABLAS_DATO_QUINCENA), await indicesDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA));
    assert.deepEqual(await motoresDe(root, BASE_DATO_QUINCENA, TABLAS_DATO_QUINCENA), await motoresDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA));
    assert.deepEqual(await collationsDe(root, BASE_DATO_QUINCENA, TABLAS_DATO_QUINCENA), await collationsDe(root, BASE_TEMPORAL, TABLAS_DATO_QUINCENA));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_DATO_QUINCENA}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER, USE, DROP, RENAME ni CHECK, y solo crea las tres tablas, en su orden', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
    // Los acentos de los comentarios llegan bien desde phpMyAdmin
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    // Lo único que se ejecuta, además de SET NAMES: las tres tablas, si todavía no están, primero a la que apuntan las otras dos
    const sentencias = codigo(MIGRACION).split(';').map(s => s.trim()).filter(Boolean);
    assert.equal(sentencias.length, 4, sentencias.join('\n---\n'));
    assert.deepEqual(sentencias.slice(1).map(s => s.match(/^CREATE TABLE IF NOT EXISTS `(\w+)`/)?.[1]), TABLAS_DATO_QUINCENA);
  });

  it('las cabeceras dicen la spec, qué crea, el orden, que es obligatoria, que se puede repetir y cómo se deshace; el rollback, que se pierden las ediciones', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-11-07-dato-quincena-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    for (const tabla of TABLAS_DATO_QUINCENA) assert.match(cabecera(MIGRACION), new RegExp(`${tabla}:`), tabla);
    assert.match(cabecera(MIGRACION), /El código anterior no las lee/);
    // El paquete más grande entra en un INSERT (spec, secciones 8 y 17)
    assert.match(cabecera(MIGRACION), /SELECT @@max_allowed_packet;/);
    assert.match(cabecera(MIGRACION), /16777216 o más/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-eventos-diario\.sql/);
    assert.match(cabecera(MIGRACION), /Es obligatoria/);
    assert.match(cabecera(MIGRACION), /dan 500/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-dato-quincena\.sql/);
    // Termina con la verificación de las tres tablas (spec, sección 17, paso 3), comentada: la migración se sigue pegando tal cual
    assert.match(sql(MIGRACION), /\n-- Para verificar, en la misma pestaña SQL: tiene que dar 3 filas[^\n]*\n--   SHOW TABLES LIKE 'dato_quincena%';\s*$/);
    assert.match(cabecera(ROLLBACK), /migracion-dato-quincena\.sql/);
    assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
    // Lo que se pierde, dicho con su nombre, y cómo conservarlo
    assert.match(cabecera(ROLLBACK), /se pierden las ediciones/);
    assert.match(cabecera(ROLLBACK), /exportar las tres tablas antes/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
    // Mientras esté el correo, su vuelta atrás va antes (dos de sus tablas apuntan a las ediciones)
    assert.match(cabecera(ROLLBACK), /correr antes rollback-dato-quincena-correo\.sql/);
    // Y, mientras esté la principal del equipo, la suya, antes de todo (las elecciones apuntan a las propuestas)
    assert.match(cabecera(ROLLBACK),
      /Mientras esté migracion-dato-quincena-principal-equipo\.sql, correr primero rollback-dato-quincena-principal-equipo\.sql/);
    assert.match(cabecera(ROLLBACK), /falla en las propuestas/);
    // Y, mientras esté la votación, la suya, antes de las otras (apunta a las ediciones)
    assert.match(cabecera(ROLLBACK),
      /Mientras esté migracion-dato-quincena-votacion\.sql, correr primero rollback-dato-quincena-votacion\.sql/);
  });

  it('el rollback solo borra las tres tablas, de los adjuntos a las ediciones: no toca datasets ni ninguna otra', () => {
    const borrados = [...codigo(ROLLBACK).matchAll(/DROP TABLE IF EXISTS `(\w+)`/gi)].map(m => m[1]);
    assert.deepEqual(borrados, [...TABLAS_DATO_QUINCENA].reverse());
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELETE|UPDATE|ALTER|TRUNCATE|INSERT|RENAME)\b/i);
  });

  it('desde la estructura de main deja la de schema.sql y se puede repetir', async () => {
    await crearBase({ conLoNuevo: false });
    assert.ok(!(await columnas(root, BASE_DATO_QUINCENA)).some(esDeLasTablas), 'la base de partida ya tiene las tablas');
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    // Y lo que se le sumó después: el correo que manda el RPAD, la principal del equipo y su votación
    await root.query(sql(MIGRACION_CORREO));
    await root.query(sql(MIGRACION_PRINCIPAL_EQUIPO));
    await root.query(sql(MIGRACION_VOTACION));
    await comoSchema();
  });

  it('el rollback se puede repetir, deja la estructura de main sin tocar el dataset de una propuesta, y la migración la recupera', async () => {
    await crearBase({ conLoNuevo: true });
    await cargarDatos();
    assert.deepEqual(await Promise.all(TABLAS_DATO_QUINCENA.map(contarEn)), [1, 2, 1]);
    // Primero las vueltas atrás de la votación, la principal del equipo y el correo, como en el despliegue: con sus tablas puestas, la
    // base no deja borrar las propuestas ni las ediciones
    await root.query(sql(ROLLBACK_VOTACION));
    await root.query(sql(ROLLBACK_PRINCIPAL_EQUIPO));
    await root.query(sql(ROLLBACK_CORREO));
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin las tres tablas (ni las del correo, ni la de la principal del equipo, ni las de la votación)
    const deMain = (await columnas(root, BASE_TEMPORAL))
      .filter(c => !esDeLasTablas(c) && !esDelCorreoDelDatoQuincena(c) && !esDeLaPrincipalDelEquipo(c) && !esDeLaVotacion(c));
    assert.deepEqual(await columnas(root, BASE_DATO_QUINCENA), deMain);
    assert.equal(await contarEn('datasets'), 1);
    // Las cuatro migraciones vuelven a dejar exactamente la estructura de schema.sql
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION_CORREO));
    await root.query(sql(MIGRACION_PRINCIPAL_EQUIPO));
    await root.query(sql(MIGRACION_VOTACION));
    await comoSchema();
  });

  // Una edición por clave, una propuesta por orden y un adjunto por campo; metadata vuelve tal como entró; borrar la edición (SQL a mano)
  // borra lo suyo, y borrar el dataset deja la propuesta sin el vínculo. Con la estructura de schema.sql y con la de la migración
  for (const origen of ['schema.sql', 'la migración']) {
    it(`una edición por clave, metadata tal como entró y los borrados de las FK (${origen})`, async () => {
      await crearBase({ conLoNuevo: origen === 'schema.sql' });
      if (origen === 'la migración') await root.query(sql(MIGRACION));
      const { dataset, edicion } = await cargarDatos();
      await assert.rejects(
        root.query(`INSERT INTO ${enLaBase('dato_quincena_ediciones')} (clave, tipo, fecha_edicion, titulo, metadata, huella)
                    VALUES ('dq:piloto:2026-11-04:piloto-4', 'piloto', '2026-11-04', 'Otra', '{}', ?)`, ['c'.repeat(64)]),
        { code: 'ER_DUP_ENTRY' });
      await assert.rejects(
        root.query(`INSERT INTO ${enLaBase('dato_quincena_propuestas')} (edicion_id, orden, titulo, cifra_clave, dataset_nombre) VALUES (?, 2, 'Repetida', 'x', 'x')`, [edicion]),
        { code: 'ER_DUP_ENTRY' });
      await assert.rejects(
        root.query(`INSERT INTO ${enLaBase('dato_quincena_adjuntos')} (edicion_id, campo, nombre, mime, bytes, sha256, contenido)
                    VALUES (?, 'infografia_png', 'otra.png', 'image/png', 1, ?, ?)`, [edicion, 'd'.repeat(64), Buffer.from([0])]),
        { code: 'ER_DUP_ENTRY' });
      const [[fila]] = await root.query(`SELECT metadata, recibida_at IS NOT NULL AS con_llegada FROM ${enLaBase('dato_quincena_ediciones')} WHERE id = ?`, [edicion]);
      assert.deepEqual({ ...fila }, { metadata: METADATA, con_llegada: 1 });
      await root.query(`DELETE FROM ${enLaBase('datasets')} WHERE id = ?`, [dataset]);
      const [propuestas] = await root.query(`SELECT orden, dataset_id, dataset_nombre FROM ${enLaBase('dato_quincena_propuestas')} ORDER BY orden`);
      assert.deepEqual(propuestas.map(p => ({ ...p })), [
        { orden: 1, dataset_id: null, dataset_nombre: 'Dataset inventado' },
        { orden: 2, dataset_id: null, dataset_nombre: 'Uno que no existe' }
      ]);
      await root.query(`DELETE FROM ${enLaBase('dato_quincena_ediciones')} WHERE id = ?`, [edicion]);
      assert.deepEqual(await Promise.all(TABLAS_DATO_QUINCENA.map(contarEn)), [0, 0, 0]);
    });
  }
});

// El correo del dato de la quincena (spec 2026-11-12-dato-quincena-correo, 7): cuatro tablas nuevas y 'infografia_svg' al final del campo
// de los adjuntos. La migración y su vuelta atrás, sobre una base descartable creada con schema.sql
describe('migracion-dato-quincena-correo.sql', () => {
  const BASE_CORREO = 'rpad_schema_dato_quincena_correo_test';
  const MIGRACION = 'migracion-dato-quincena-correo.sql';
  const ROLLBACK = 'rollback-dato-quincena-correo.sql';
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const sentencias = (archivo) => codigo(archivo).split(';').map(s => s.trim()).filter(Boolean);
  const enLaBase = (tabla) => `\`${BASE_CORREO}\`.\`${tabla}\``;
  const TODAS = [...TABLAS_DATO_QUINCENA, ...TABLAS_DATO_QUINCENA_CORREO, ...TABLAS_DATO_QUINCENA_VOTACION];
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main): sin las cuatro tablas y con el
  // campo de los adjuntos de tres valores
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_CORREO}\``);
    await root.query(`CREATE DATABASE \`${BASE_CORREO}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_CORREO}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) {
      await root.query([...TABLAS_DATO_QUINCENA_CORREO].reverse().map(tabla => `DROP TABLE ${tabla};`).join('\n'));
      await root.query("ALTER TABLE dato_quincena_adjuntos MODIFY campo enum('infografia_png','correo_texto','calculos') NOT NULL");
    }
  };
  // Dos personas (inventadas): una administradora que prende el envío, se suma y suma a la otra, y pide un reenvío y una prueba. Una
  // edición inventada con su PNG y su SVG, su correo enviado, el automático a la otra persona, el reenvío y la prueba
  const persona = async (nombre, rol) => {
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('usuarios')} (username, password_hash, nombre_completo, email, rol) VALUES (?, 'x', ?, ?, ?)`,
      [nombre, nombre, `${nombre}@rpad.test`, rol]);
    return insertId;
  };
  // unico no se escribe: es una columna generada
  const envio = async ({ edicion, usuario, tipo, creadoPor = null }) => {
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('dato_quincena_envios')} (edicion_id, usuario_id, email, tipo, estado, intentos, enviado_at, creado_por, creado_at)
       VALUES (?, ?, 'inventada@rpad.test', ?, 'enviado', 1, '2026-11-23 08:05:10', ?, '2026-11-23 08:05:00')`,
      [edicion, usuario, tipo, creadoPor]);
    return insertId;
  };
  const cargarDatos = async () => {
    const admin = await persona('t_admin_correo', 'admin');
    const lectora = await persona('t_lectora_correo', 'lector');
    const [{ insertId: edicion }] = await root.query(
      `INSERT INTO ${enLaBase('dato_quincena_ediciones')} (clave, tipo, fecha_edicion, titulo, metadata, huella)
       VALUES ('dq:regular:2026-11-23', 'regular', '2026-11-23', 'Edición inventada', '{}', ?)`, ['a'.repeat(64)]);
    await root.query(
      `INSERT INTO ${enLaBase('dato_quincena_adjuntos')} (edicion_id, campo, nombre, mime, bytes, sha256, contenido)
       VALUES (?, 'infografia_png', 'infografia.png', 'image/png', 4, ?, ?), (?, 'infografia_svg', 'infografia.svg', 'image/svg+xml', 6, ?, ?)`,
      [edicion, 'b'.repeat(64), Buffer.from([0x89, 0x50, 0x4e, 0x47]), edicion, 'c'.repeat(64), Buffer.from('<svg/>')]);
    await root.query(`UPDATE ${enLaBase('dato_quincena_correo_config')} SET envio_activo = 1, cambiado_por = ?, cambiado_at = '2026-11-20 10:00:00' WHERE id = 1`, [admin]);
    await root.query(
      `INSERT INTO ${enLaBase('dato_quincena_destinatarios')} (usuario_id, agregado_por, agregado_at) VALUES (?, ?, '2026-11-20 10:00:00'), (?, ?, '2026-11-20 10:00:00')`,
      [admin, admin, lectora, admin]);
    await root.query(
      `INSERT INTO ${enLaBase('dato_quincena_correos')} (edicion_id, estado, enviada_at, creada_at, ultima_corrida_at)
       VALUES (?, 'enviada', '2026-11-23 08:05:10', '2026-11-23 08:05:00', '2026-11-23 08:05:00')`, [edicion]);
    await envio({ edicion, usuario: lectora, tipo: 'automatico' });
    await envio({ edicion, usuario: lectora, tipo: 'reenvio', creadoPor: admin });
    await envio({ edicion, usuario: admin, tipo: 'prueba', creadoPor: admin });
    return { admin, lectora, edicion };
  };
  const contarEn = async (tabla) => {
    const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM ${enLaBase(tabla)}`);
    return Number(total);
  };
  const configDe = async () => {
    const [filas] = await root.query(`SELECT id, envio_activo, cambiado_por FROM ${enLaBase('dato_quincena_correo_config')}`);
    return filas.map(fila => ({ ...fila }));
  };
  // La misma estructura que schema.sql: las columnas y también las claves foráneas, los índices, el motor y las colaciones, que las
  // columnas no muestran
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_CORREO), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_CORREO, TODAS), await clavesAjenasDe(root, BASE_TEMPORAL, TODAS));
    assert.deepEqual(await indicesDe(root, BASE_CORREO, TODAS), await indicesDe(root, BASE_TEMPORAL, TODAS));
    assert.deepEqual(await motoresDe(root, BASE_CORREO, TODAS), await motoresDe(root, BASE_TEMPORAL, TODAS));
    assert.deepEqual(await collationsDe(root, BASE_CORREO, TODAS), await collationsDe(root, BASE_TEMPORAL, TODAS));
    assert.deepEqual(await generadasDe(root, BASE_CORREO, TODAS), await generadasDe(root, BASE_TEMPORAL, TODAS));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_CORREO}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER, USE, DROP, RENAME ni CHECK; el ENUM, las cuatro tablas en su orden y la fila 1', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
    // Los acentos de los comentarios llegan bien desde phpMyAdmin
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    // Lo único que se ejecuta, además de SET NAMES: el valor nuevo al final del ENUM (los de antes no cambian), las cuatro tablas si
    // todavía no están y la fila del interruptor, apagado, sin pisarla si ya está
    const lista = sentencias(MIGRACION);
    assert.equal(lista.length, 7, lista.join('\n---\n'));
    assert.equal(lista[1], "ALTER TABLE `dato_quincena_adjuntos` MODIFY `campo` enum('infografia_png','correo_texto','calculos','infografia_svg') NOT NULL");
    assert.deepEqual(lista.slice(2, 6).map(s => s.match(/^CREATE TABLE IF NOT EXISTS `(\w+)`/)?.[1]), TABLAS_DATO_QUINCENA_CORREO);
    assert.equal(lista[6], 'INSERT IGNORE INTO `dato_quincena_correo_config` (`id`, `envio_activo`) VALUES (1, 0)');
  });

  it('las cabeceras dicen la spec, qué cambia, el orden, que es obligatoria, que se puede repetir y cómo se deshace; el rollback, qué se pierde', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-11-12-dato-quincena-correo-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    assert.match(cabecera(MIGRACION), /dato_quincena_adjuntos\.campo:/);
    for (const tabla of TABLAS_DATO_QUINCENA_CORREO) assert.match(cabecera(MIGRACION), new RegExp(`${tabla}:`), tabla);
    // Por qué unico: un solo automático por edición y persona, y los reenvíos y las pruebas se repiten
    assert.match(cabecera(MIGRACION), /uq_dato_quincena_envio_automatico/);
    assert.match(cabecera(MIGRACION), /El código anterior no las lee/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-dato-quincena\.sql/);
    assert.match(cabecera(MIGRACION), /Es obligatoria/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-dato-quincena-correo\.sql/);
    // Termina con la verificación, comentada: la migración se sigue pegando tal cual
    assert.match(sql(MIGRACION), /\n-- Para verificar, en la misma pestaña SQL: tiene que dar 7 filas[^\n]*\n--   SHOW TABLES LIKE 'dato_quincena%';\n-- [^\n]*'infografia_svg'\n--   SHOW COLUMNS FROM dato_quincena_adjuntos LIKE 'campo';\s*$/);
    assert.match(cabecera(ROLLBACK), /migracion-dato-quincena-correo\.sql/);
    assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
    // Lo que se pierde, dicho con su nombre, y cómo conservarlo
    assert.match(cabecera(ROLLBACK), /se pierden los SVG/);
    assert.match(cabecera(ROLLBACK), /el registro de los envíos/);
    assert.match(cabecera(ROLLBACK), /exportar/);
    // Va antes que la vuelta atrás del archivo de las ediciones, si también se deshace
    assert.match(cabecera(ROLLBACK), /antes que rollback-dato-quincena\.sql/);
    // Y después de la de la principal del equipo, si está: sin ella, la del archivo falla en las propuestas
    assert.match(cabecera(ROLLBACK),
      /Mientras esté migracion-dato-quincena-principal-equipo\.sql, primero va rollback-dato-quincena-principal-equipo\.sql/);
    assert.match(cabecera(ROLLBACK), /falla en el DROP de dato_quincena_propuestas/);
    assert.match(cabecera(ROLLBACK),
      /Mientras esté migracion-dato-quincena-votacion\.sql, primero va rollback-dato-quincena-votacion\.sql/);
    // Y si ya se corrió ese solo y quedó a medias: esto borra las cuatro tablas, frena en el DELETE, y se vuelve a correr el otro
    assert.match(cabecera(ROLLBACK), /Si antes se corrió rollback-dato-quincena\.sql solo/);
    assert.match(cabecera(ROLLBACK), /volver a correr rollback-dato-quincena\.sql/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  // Primero las tablas: si rollback-dato-quincena.sql se corrió solo y dejó la base sin los adjuntos, el DELETE frena phpMyAdmin, y lo
  // que va antes ya se hizo
  it('el rollback borra las cuatro tablas en el orden inverso, después los SVG, y vuelve el ENUM a tres valores: no toca nada más', () => {
    const lista = sentencias(ROLLBACK);
    assert.deepEqual(lista, [
      'SET NAMES utf8mb4',
      ...[...TABLAS_DATO_QUINCENA_CORREO].reverse().map(tabla => `DROP TABLE IF EXISTS \`${tabla}\``),
      "DELETE FROM `dato_quincena_adjuntos` WHERE `campo` = 'infografia_svg'",
      "ALTER TABLE `dato_quincena_adjuntos` MODIFY `campo` enum('infografia_png','correo_texto','calculos') NOT NULL"
    ]);
  });

  it('desde la estructura de main deja la de schema.sql, con el envío apagado, y se puede repetir sin pisar el interruptor', async () => {
    await crearBase({ conLoNuevo: false });
    assert.deepEqual(await columnas(root, BASE_CORREO), sinElCorreoDelDatoQuincena(await columnas(root, BASE_TEMPORAL)), 'la base de partida no es la de main');
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.deepEqual(await configDe(), [{ id: 1, envio_activo: 0, cambiado_por: null }]);
    // Prendido entre una corrida y la otra: la segunda no lo apaga
    const admin = await persona('t_admin_correo', 'admin');
    await root.query(`UPDATE ${enLaBase('dato_quincena_correo_config')} SET envio_activo = 1, cambiado_por = ? WHERE id = 1`, [admin]);
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.deepEqual(await configDe(), [{ id: 1, envio_activo: 1, cambiado_por: admin }]);
  });

  it('el rollback se puede repetir: borra los SVG y deja el PNG, la edición y las personas, con la estructura de main; la migración la recupera', async () => {
    await crearBase({ conLoNuevo: true });
    const { edicion } = await cargarDatos();
    assert.deepEqual(await Promise.all(TABLAS_DATO_QUINCENA_CORREO.map(contarEn)), [1, 2, 1, 3]);
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin las cuatro tablas y con el campo de tres valores
    assert.deepEqual(await columnas(root, BASE_CORREO), sinElCorreoDelDatoQuincena(await columnas(root, BASE_TEMPORAL)));
    const [adjuntos] = await root.query(`SELECT edicion_id, campo FROM ${enLaBase('dato_quincena_adjuntos')}`);
    assert.deepEqual(adjuntos.map(fila => ({ ...fila })), [{ edicion_id: edicion, campo: 'infografia_png' }]);
    assert.equal(await contarEn('dato_quincena_ediciones'), 1);
    assert.equal(await contarEn('usuarios'), 2);
    // La migración vuelve a dejar exactamente la estructura de schema.sql, con el interruptor apagado y la lista vacía
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.deepEqual(await configDe(), [{ id: 1, envio_activo: 0, cambiado_por: null }]);
    assert.deepEqual(await Promise.all(TABLAS_DATO_QUINCENA_CORREO.map(contarEn)), [1, 0, 0, 0]);
  });

  // Si rollback-dato-quincena.sql se corrió solo (el orden equivocado), borra los adjuntos y las propuestas y falla en las ediciones. Esta
  // vuelta atrás borra igual sus cuatro tablas y frena en el DELETE (ya no hay adjuntos); después, la otra se vuelve a correr y termina.
  // La de la principal del equipo ya se corrió: va primero, y sin ella la de las ediciones frena antes, en las propuestas (lo prueba
  // su propio bloque)
  it('si rollback-dato-quincena.sql quedó a medias, esto borra igual las cuatro tablas y la otra se puede terminar', async () => {
    await crearBase({ conLoNuevo: true });
    await cargarDatos();
    await root.query(sql('rollback-dato-quincena-votacion.sql'));
    await root.query(sql('rollback-dato-quincena-principal-equipo.sql'));
    await assert.rejects(root.query(sql('rollback-dato-quincena.sql')), { code: 'ER_ROW_IS_REFERENCED_2' });
    const tablasDelDato = async () => (await root.query(
      `SELECT TABLE_NAME AS tabla FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME LIKE 'dato\\_quincena\\_%' ORDER BY TABLE_NAME`,
      [BASE_CORREO]))[0].map(fila => fila.tabla);
    assert.deepEqual((await tablasDelDato()).sort(), [...TABLAS_DATO_QUINCENA_CORREO, 'dato_quincena_ediciones'].sort());
    await assert.rejects(root.query(sql(ROLLBACK)), { code: 'ER_NO_SUCH_TABLE' });
    assert.deepEqual(await tablasDelDato(), ['dato_quincena_ediciones']);
    await root.query(sql('rollback-dato-quincena.sql'));
    // La estructura de antes del dato de la quincena: la de schema.sql sin las ocho tablas, sin tocar a las personas
    const sinElDato = (await columnas(root, BASE_TEMPORAL)).filter(c => !esDelCorreoDelDatoQuincena(c) && !esDeLaPrincipalDelEquipo(c) && !esDeLaVotacion(c)
      && !TABLAS_DATO_QUINCENA.some(tabla => c.startsWith(`${tabla}.`)));
    assert.deepEqual(await columnas(root, BASE_CORREO), sinElDato);
    assert.equal(await contarEn('usuarios'), 2);
  });

  // Un correo por edición, una fila por persona en la lista y un solo automático por edición y persona (unico = 1); los reenvíos y las
  // pruebas (unico NULL) se repiten. Borrar a una persona la saca de la lista y borra sus envíos, y deja sin autor lo que hizo; borrar la
  // edición (SQL a mano) borra su correo y sus envíos. Con la estructura de schema.sql y con la de la migración
  for (const origen of ['schema.sql', 'la migración']) {
    it(`un solo automático por edición y persona, los reenvíos y las pruebas se repiten, y los borrados de las FK (${origen})`, async () => {
      await crearBase({ conLoNuevo: origen === 'schema.sql' });
      if (origen === 'la migración') await root.query(sql(MIGRACION));
      const { admin, lectora, edicion } = await cargarDatos();
      // Los INSERT no nombran unico: lo calcula la base
      await assert.rejects(envio({ edicion, usuario: lectora, tipo: 'automatico' }), { code: 'ER_DUP_ENTRY' });
      await envio({ edicion, usuario: lectora, tipo: 'reenvio', creadoPor: admin });
      await envio({ edicion, usuario: lectora, tipo: 'prueba', creadoPor: lectora });
      // El automático de otra persona, en la misma edición, sí entra
      await envio({ edicion, usuario: admin, tipo: 'automatico' });
      const [calculados] = await root.query(`SELECT usuario_id, tipo, unico FROM ${enLaBase('dato_quincena_envios')} ORDER BY id`);
      assert.deepEqual(calculados.map(fila => ({ ...fila })), [
        { usuario_id: lectora, tipo: 'automatico', unico: 1 },
        { usuario_id: lectora, tipo: 'reenvio', unico: null },
        { usuario_id: admin, tipo: 'prueba', unico: null },
        { usuario_id: lectora, tipo: 'reenvio', unico: null },
        { usuario_id: lectora, tipo: 'prueba', unico: null },
        { usuario_id: admin, tipo: 'automatico', unico: 1 }
      ]);
      await assert.rejects(
        root.query(`INSERT INTO ${enLaBase('dato_quincena_correos')} (edicion_id, estado, creada_at) VALUES (?, 'programada', '2026-11-23 08:05:00')`, [edicion]),
        { code: 'ER_DUP_ENTRY' });
      await assert.rejects(
        root.query(`INSERT INTO ${enLaBase('dato_quincena_destinatarios')} (usuario_id, agregado_at) VALUES (?, '2026-11-21 09:00:00')`, [lectora]),
        { code: 'ER_DUP_ENTRY' });
      assert.equal(await contarEn('dato_quincena_envios'), 6);

      await root.query(`DELETE FROM ${enLaBase('usuarios')} WHERE id = ?`, [admin]);
      assert.deepEqual(await configDe(), [{ id: 1, envio_activo: 1, cambiado_por: null }]);
      const [lista] = await root.query(`SELECT usuario_id, agregado_por FROM ${enLaBase('dato_quincena_destinatarios')}`);
      assert.deepEqual(lista.map(fila => ({ ...fila })), [{ usuario_id: lectora, agregado_por: null }]);
      const [envios] = await root.query(`SELECT usuario_id, tipo, creado_por FROM ${enLaBase('dato_quincena_envios')} ORDER BY id`);
      assert.deepEqual(envios.map(fila => ({ ...fila })), [
        { usuario_id: lectora, tipo: 'automatico', creado_por: null },
        { usuario_id: lectora, tipo: 'reenvio', creado_por: null },
        { usuario_id: lectora, tipo: 'reenvio', creado_por: null },
        { usuario_id: lectora, tipo: 'prueba', creado_por: lectora }
      ]);

      await root.query(`DELETE FROM ${enLaBase('dato_quincena_ediciones')} WHERE id = ?`, [edicion]);
      assert.deepEqual(await Promise.all(['dato_quincena_correos', 'dato_quincena_envios', 'dato_quincena_adjuntos'].map(contarEn)), [0, 0, 0]);
      // La lista y el interruptor no dependen de las ediciones
      assert.equal(await contarEn('dato_quincena_destinatarios'), 1);
      assert.equal(await contarEn('dato_quincena_correo_config'), 1);
    });
  }
});

// La principal del equipo (spec 2026-11-21-dato-quincena-principal-equipo, 1): una tabla nueva, con una fila por elección, que apunta a
// una propuesta (la edición y su orden) y a quien eligió. La migración y su vuelta atrás, sobre una base descartable creada con schema.sql
describe('migracion-dato-quincena-principal-equipo.sql', () => {
  const BASE_PRINCIPAL = 'rpad_schema_dato_quincena_principal_test';
  const MIGRACION = 'migracion-dato-quincena-principal-equipo.sql';
  const ROLLBACK = 'rollback-dato-quincena-principal-equipo.sql';
  const TABLA = 'dato_quincena_principal_equipo';
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const sentencias = (archivo) => codigo(archivo).split(';').map(s => s.trim()).filter(Boolean);
  const enLaBase = (tabla) => `\`${BASE_PRINCIPAL}\`.\`${tabla}\``;
  const TODAS = [...TABLAS_DATO_QUINCENA, ...TABLAS_DATO_QUINCENA_CORREO, ...TABLAS_DATO_QUINCENA_PRINCIPAL_EQUIPO, ...TABLAS_DATO_QUINCENA_VOTACION];
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main): con las tablas del dato de la
  // quincena y las del correo, sin la de la principal del equipo
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_PRINCIPAL}\``);
    await root.query(`CREATE DATABASE \`${BASE_PRINCIPAL}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_PRINCIPAL}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) await root.query(`DROP TABLE ${TABLA}`);
  };
  // Dos personas (inventadas) y dos ediciones inventadas, cada una con dos propuestas: en la primera, una persona elige la 2 y la otra,
  // la 1; en la segunda, la primera persona elige la 1
  const persona = async (nombre) => {
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('usuarios')} (username, password_hash, nombre_completo, email, rol) VALUES (?, 'x', 'Persona Inventada', ?, 'admin')`,
      [nombre, `${nombre}@rpad.test`]);
    return insertId;
  };
  const edicionConPropuestas = async (fecha) => {
    const [{ insertId: edicion }] = await root.query(
      `INSERT INTO ${enLaBase('dato_quincena_ediciones')} (clave, tipo, fecha_edicion, titulo, metadata, huella)
       VALUES (?, 'regular', ?, 'Edición inventada', '{}', ?)`, [`dq:regular:${fecha}`, fecha, 'a'.repeat(64)]);
    await root.query(
      `INSERT INTO ${enLaBase('dato_quincena_propuestas')} (edicion_id, orden, titulo, cifra_clave, principal, dataset_nombre)
       VALUES (?, 1, 'Propuesta uno', 'Una cifra inventada', 1, 'Dataset inventado'), (?, 2, 'Propuesta dos', 'Otra cifra', 0, 'Otro')`,
      [edicion, edicion]);
    return edicion;
  };
  const elegir = (edicion, orden, persona, hora = '2026-11-23 10:12:00') => root.query(
    `INSERT INTO ${enLaBase(TABLA)} (edicion_id, orden, elegida_por, elegida_at) VALUES (?, ?, ?, ?)`, [edicion, orden, persona, hora]);
  const cargarDatos = async () => {
    const una = await persona('t_una_principal');
    const otra = await persona('t_otra_principal');
    const primera = await edicionConPropuestas('2026-11-23');
    const segunda = await edicionConPropuestas('2026-12-07');
    await elegir(primera, 2, una);
    await elegir(primera, 1, otra, '2026-11-23 11:30:00');
    await elegir(segunda, 1, una, '2026-12-07 09:00:00');
    return { una, otra, primera, segunda };
  };
  const elecciones = async () => (await root.query(
    `SELECT edicion_id, orden, elegida_por, DATE_FORMAT(elegida_at, '%Y-%m-%d %H:%i:%s') AS elegida_at FROM ${enLaBase(TABLA)} ORDER BY id`
  ))[0].map(fila => ({ ...fila }));
  const contarEn = async (tabla) => {
    const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM ${enLaBase(tabla)}`);
    return Number(total);
  };
  const tablasDelDato = async () => (await root.query(
    `SELECT TABLE_NAME AS tabla FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME LIKE 'dato\\_quincena\\_%' ORDER BY TABLE_NAME`,
    [BASE_PRINCIPAL]))[0].map(fila => fila.tabla);
  // La misma estructura que schema.sql: las columnas y también las claves foráneas, los índices, el motor y las colaciones, que las
  // columnas no muestran
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_PRINCIPAL), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_PRINCIPAL, TODAS), await clavesAjenasDe(root, BASE_TEMPORAL, TODAS));
    assert.deepEqual(await indicesDe(root, BASE_PRINCIPAL, TODAS), await indicesDe(root, BASE_TEMPORAL, TODAS));
    assert.deepEqual(await motoresDe(root, BASE_PRINCIPAL, TODAS), await motoresDe(root, BASE_TEMPORAL, TODAS));
    assert.deepEqual(await collationsDe(root, BASE_PRINCIPAL, TODAS), await collationsDe(root, BASE_TEMPORAL, TODAS));
    assert.deepEqual(await generadasDe(root, BASE_PRINCIPAL, TODAS), await generadasDe(root, BASE_TEMPORAL, TODAS));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_PRINCIPAL}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER, USE, DROP, RENAME ni CHECK, y solo crea la tabla', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
    // Los acentos de los comentarios llegan bien desde phpMyAdmin
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    // Lo único que se ejecuta, además de SET NAMES: la tabla, si todavía no está
    const lista = sentencias(MIGRACION);
    assert.equal(lista.length, 2, lista.join('\n---\n'));
    assert.equal(lista[1].match(/^CREATE TABLE IF NOT EXISTS `(\w+)`/)?.[1], TABLA);
  });

  it('las cabeceras dicen la spec, qué crea, el orden, que es obligatoria, que se puede repetir y cómo se deshace; el rollback, qué se pierde', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-11-21-dato-quincena-principal-equipo-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    assert.match(cabecera(MIGRACION), new RegExp(`${TABLA}:`));
    // La vigente es la última, y lo archivado no cambia
    assert.match(cabecera(MIGRACION), /mayor id/);
    assert.match(cabecera(MIGRACION), /dato_quincena_propuestas\.principal/);
    assert.match(cabecera(MIGRACION), /El código anterior no la lee/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-dato-quincena-correo\.sql/);
    assert.match(cabecera(MIGRACION), /Es obligatoria/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-dato-quincena-principal-equipo\.sql/);
    // Termina con la verificación, comentada: la migración se sigue pegando tal cual
    assert.match(sql(MIGRACION), /\n-- Para verificar, en la misma pestaña SQL: tiene que dar 8 filas[^\n]*\n--   SHOW TABLES LIKE 'dato_quincena%';\s*$/);
    assert.match(cabecera(ROLLBACK), /migracion-dato-quincena-principal-equipo\.sql/);
    assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
    // Lo que se pierde, dicho con su nombre, y cómo conservarlo
    assert.match(cabecera(ROLLBACK), /se pierden las elecciones/);
    assert.match(cabecera(ROLLBACK), /exportar/);
    // Va antes que las otras dos vueltas atrás del dato de la quincena, si también se deshacen: antes que la del archivo, porque la
    // base lo exige (las elecciones apuntan a las propuestas); antes que la del correo, por el orden de las entregas
    assert.match(cabecera(ROLLBACK), /Antes que rollback-dato-quincena\.sql, porque la base lo exige/);
    assert.match(cabecera(ROLLBACK), /Antes que rollback-dato-quincena-correo\.sql, por el orden de las entregas/);
    assert.doesNotMatch(cabecera(ROLLBACK), /antes que rollback-dato-quincena-correo\.sql y rollback-dato-quincena\.sql: la base lo exige/);
    // Y si rollback-dato-quincena.sql se corrió antes y frenó en las propuestas: esto, y después volver a correr aquel
    assert.match(cabecera(ROLLBACK), /Si antes se corrió rollback-dato-quincena\.sql/);
    assert.match(cabecera(ROLLBACK), /volver a correr rollback-dato-quincena\.sql/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('el rollback solo borra la tabla: no toca las ediciones, las propuestas ni a las personas', () => {
    assert.deepEqual(sentencias(ROLLBACK), ['SET NAMES utf8mb4', `DROP TABLE IF EXISTS \`${TABLA}\``]);
  });

  it('sobre una base con las tablas del dato de la quincena y del correo (la de main) deja la de schema.sql y se puede repetir', async () => {
    await crearBase({ conLoNuevo: false });
    assert.ok(!(await columnas(root, BASE_PRINCIPAL)).some(esDeLaPrincipalDelEquipo), 'la base de partida ya tiene la tabla');
    assert.deepEqual((await tablasDelDato()).sort(), [...TABLAS_DATO_QUINCENA, ...TABLAS_DATO_QUINCENA_CORREO, ...TABLAS_DATO_QUINCENA_VOTACION].sort());
    await root.query(sql(MIGRACION));
    await comoSchema();
    // Otra vez, con elecciones guardadas: no las toca
    const { primera } = await cargarDatos();
    const antes = await elecciones();
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.deepEqual(await elecciones(), antes);
    assert.equal(antes.filter(fila => fila.edicion_id === primera).length, 2);
  });

  it('el rollback se puede repetir: deja la estructura de main con las ediciones, las propuestas y las personas; la migración la recupera', async () => {
    await crearBase({ conLoNuevo: true });
    await cargarDatos();
    assert.equal(await contarEn(TABLA), 3);
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin la tabla
    assert.deepEqual(await columnas(root, BASE_PRINCIPAL), (await columnas(root, BASE_TEMPORAL)).filter(c => !esDeLaPrincipalDelEquipo(c)));
    assert.deepEqual(await Promise.all(['dato_quincena_ediciones', 'dato_quincena_propuestas', 'usuarios'].map(contarEn)), [2, 4, 2]);
    // La migración vuelve a dejar exactamente la estructura de schema.sql, sin elecciones
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.equal(await contarEn(TABLA), 0);
  });

  // Si rollback-dato-quincena.sql se corrió antes (el orden equivocado), borra los adjuntos y frena en las propuestas, a las que apunta
  // esta tabla. Esta vuelta atrás borra la tabla y la otra se vuelve a correr y termina. Con el correo ya deshecho, como en el despliegue
  it('si rollback-dato-quincena.sql frenó en las propuestas, esto borra la tabla y la otra se puede terminar', async () => {
    await crearBase({ conLoNuevo: true });
    await cargarDatos();
    await root.query(sql('rollback-dato-quincena-votacion.sql'));
    await root.query(sql('rollback-dato-quincena-correo.sql'));
    await assert.rejects(root.query(sql('rollback-dato-quincena.sql')), { code: 'ER_ROW_IS_REFERENCED_2' });
    assert.deepEqual(await tablasDelDato(), ['dato_quincena_ediciones', TABLA, 'dato_quincena_propuestas']);
    await root.query(sql(ROLLBACK));
    await root.query(sql('rollback-dato-quincena.sql'));
    assert.deepEqual(await tablasDelDato(), []);
    // La estructura de antes del dato de la quincena, sin tocar a las personas
    const sinElDato = (await columnas(root, BASE_TEMPORAL)).filter(c => !TODAS.some(tabla => c.startsWith(`${tabla}.`)));
    assert.deepEqual(await columnas(root, BASE_PRINCIPAL), sinElDato);
    assert.equal(await contarEn('usuarios'), 2);
  });

  // Una fila por elección, sin UNIQUE: la misma propuesta se elige otra vez. Borrar a quien eligió deja la elección sin autor; borrar
  // una edición (SQL a mano) borra sus propuestas y, en cascada, sus elecciones, y no las de otra; un orden que la edición no tiene, o
  // una edición que no existe, no entran. Con la estructura de schema.sql y con la de la migración
  for (const origen of ['schema.sql', 'la migración']) {
    it(`las elecciones: se repiten, quedan sin autor, se borran con la edición y no entran sin su propuesta (${origen})`, async () => {
      await crearBase({ conLoNuevo: origen === 'schema.sql' });
      if (origen === 'la migración') await root.query(sql(MIGRACION));
      const { una, otra, primera, segunda } = await cargarDatos();
      // La 2 otra vez, después de la 1
      await elegir(primera, 2, una, '2026-11-23 12:00:00');
      for (const [edicion, orden] of [[primera, 3], [primera, 0], [segunda + 1000, 1]]) {
        await assert.rejects(elegir(edicion, orden, una), { code: 'ER_NO_REFERENCED_ROW_2' }, `${edicion} ${orden}`);
      }
      assert.deepEqual(await elecciones(), [
        { edicion_id: primera, orden: 2, elegida_por: una, elegida_at: '2026-11-23 10:12:00' },
        { edicion_id: primera, orden: 1, elegida_por: otra, elegida_at: '2026-11-23 11:30:00' },
        { edicion_id: segunda, orden: 1, elegida_por: una, elegida_at: '2026-12-07 09:00:00' },
        { edicion_id: primera, orden: 2, elegida_por: una, elegida_at: '2026-11-23 12:00:00' }
      ]);

      await root.query(`DELETE FROM ${enLaBase('usuarios')} WHERE id = ?`, [una]);
      assert.deepEqual((await elecciones()).map(fila => fila.elegida_por), [null, otra, null, null]);

      await root.query(`DELETE FROM ${enLaBase('dato_quincena_ediciones')} WHERE id = ?`, [primera]);
      assert.deepEqual(await elecciones(), [
        { edicion_id: segunda, orden: 1, elegida_por: null, elegida_at: '2026-12-07 09:00:00' }
      ]);
      assert.equal(await contarEn('dato_quincena_propuestas'), 2);
    });
  }
});

// La votación de la principal del equipo (spec 2026-11-23-dato-quincena-principal-votacion, 1): cuatro tablas nuevas. La migración y su
// vuelta atrás, sobre una base descartable creada con schema.sql
describe('migracion-dato-quincena-votacion.sql', () => {
  const BASE_VOTACION = 'rpad_schema_dato_quincena_votacion_test';
  const MIGRACION = 'migracion-dato-quincena-votacion.sql';
  const ROLLBACK = 'rollback-dato-quincena-votacion.sql';
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const sentencias = (archivo) => codigo(archivo).split(';').map(s => s.trim()).filter(Boolean);
  const enLaBase = (tabla) => `\`${BASE_VOTACION}\`.\`${tabla}\``;
  const TODAS = [...TABLAS_DATO_QUINCENA, ...TABLAS_DATO_QUINCENA_CORREO, ...TABLAS_DATO_QUINCENA_PRINCIPAL_EQUIPO, ...TABLAS_DATO_QUINCENA_VOTACION];
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main): con las tablas del dato de la
  // quincena, las del correo y la de la principal del equipo, sin las cuatro de la votación
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_VOTACION}\``);
    await root.query(`CREATE DATABASE \`${BASE_VOTACION}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_VOTACION}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) await root.query([...TABLAS_DATO_QUINCENA_VOTACION].reverse().map(tabla => `DROP TABLE ${tabla};`).join('\n'));
  };
  const persona = async (nombre) => {
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('usuarios')} (username, password_hash, nombre_completo, email, rol) VALUES (?, 'x', 'Persona Inventada', ?, 'admin')`,
      [nombre, `${nombre}@rpad.test`]);
    return insertId;
  };
  const edicion = async (fecha) => {
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('dato_quincena_ediciones')} (clave, tipo, fecha_edicion, titulo, metadata, huella)
       VALUES (?, 'regular', ?, 'Edición inventada', '{}', ?)`, [`dq:regular:${fecha}`, fecha, 'a'.repeat(64)]);
    return insertId;
  };
  // Dos personas (inventadas) y dos ediciones inventadas, las dos con votación: en la primera votan las dos y una vota dos propuestas;
  // en la segunda, una sola. Una de ellas es votante
  const cargarDatos = async () => {
    const una = await persona('t_una_votacion');
    const otra = await persona('t_otra_votacion');
    const primera = await edicion('2026-11-23');
    const segunda = await edicion('2026-12-07');
    await root.query(`INSERT INTO ${enLaBase('dato_quincena_votantes')} (usuario_id, agregado_por, agregado_at) VALUES (?, ?, '2026-11-20 10:00:00'), (?, ?, '2026-11-20 10:00:00')`,
      [una, una, otra, una]);
    await root.query(`INSERT INTO ${enLaBase('dato_quincena_votaciones')} (edicion_id, creada_at, cierre_at) VALUES (?, '2026-11-23 08:05:00', '2026-11-24 12:00:00'), (?, '2026-12-07 08:05:00', NULL)`,
      [primera, segunda]);
    const ids = [];
    for (const [ed, us] of [[primera, una], [primera, otra], [segunda, una]]) {
      const [{ insertId }] = await root.query(`INSERT INTO ${enLaBase('dato_quincena_votacion_personas')} (edicion_id, usuario_id) VALUES (?, ?)`, [ed, us]);
      ids.push(insertId);
    }
    for (const [pid, orden] of [[ids[0], '1'], [ids[0], '2'], [ids[1], '2'], [ids[2], '1']]) {
      await root.query(`INSERT INTO ${enLaBase('dato_quincena_votos')} (persona_id, orden, votado_at) VALUES (?, ?, '2026-11-23 10:00:00')`, [pid, orden]);
    }
    return { una, otra, primera, segunda, ids };
  };
  const contarEn = async (tabla) => {
    const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM ${enLaBase(tabla)}`);
    return Number(total);
  };
  const contarTodas = () => Promise.all(TABLAS_DATO_QUINCENA_VOTACION.map(contarEn));
  // La misma estructura que schema.sql: las columnas y también las claves foráneas, los índices, el motor y las colaciones, que las
  // columnas no muestran
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_VOTACION), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_VOTACION, TODAS), await clavesAjenasDe(root, BASE_TEMPORAL, TODAS));
    assert.deepEqual(await indicesDe(root, BASE_VOTACION, TODAS), await indicesDe(root, BASE_TEMPORAL, TODAS));
    assert.deepEqual(await motoresDe(root, BASE_VOTACION, TODAS), await motoresDe(root, BASE_TEMPORAL, TODAS));
    assert.deepEqual(await collationsDe(root, BASE_VOTACION, TODAS), await collationsDe(root, BASE_TEMPORAL, TODAS));
    assert.deepEqual(await generadasDe(root, BASE_VOTACION, TODAS), await generadasDe(root, BASE_TEMPORAL, TODAS));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_VOTACION}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER, USE, DROP, RENAME ni CHECK, y solo crea las cuatro tablas en su orden', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE)\b/i);
    // Los acentos de los comentarios llegan bien desde phpMyAdmin
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    // Lo único que se ejecuta, además de SET NAMES: las cuatro tablas, si todavía no están
    const lista = sentencias(MIGRACION);
    assert.equal(lista.length, 5, lista.join('\n---\n'));
    assert.deepEqual(lista.slice(1).map(s => s.match(/^CREATE TABLE IF NOT EXISTS `(\w+)`/)?.[1]), TABLAS_DATO_QUINCENA_VOTACION);
  });

  it('las cabeceras dicen la spec, qué crea, el orden, que es obligatoria, que se puede repetir y cómo se deshace; el rollback, qué se pierde', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-11-23-dato-quincena-principal-votacion-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    for (const tabla of TABLAS_DATO_QUINCENA_VOTACION) assert.match(cabecera(MIGRACION), new RegExp(`${tabla}:`), tabla);
    // La existencia de la fila de la votación es lo que dice que la edición se vota
    assert.match(cabecera(MIGRACION), /la existencia de la fila es lo que dice que la\s*-*\s*edición se vota/);
    assert.match(cabecera(MIGRACION), /El código anterior no la lee/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-dato-quincena-principal-equipo\.sql/);
    assert.match(cabecera(MIGRACION), /Es obligatoria/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-dato-quincena-votacion\.sql/);
    // Termina con la verificación, comentada: la migración se sigue pegando tal cual
    assert.match(sql(MIGRACION), /\n-- Para verificar, en la misma pestaña SQL: tiene que dar 12 filas[^\n]*\n--   SHOW TABLES LIKE 'dato_quincena%';\s*$/);
    assert.match(cabecera(ROLLBACK), /migracion-dato-quincena-votacion\.sql/);
    assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
    // Lo que se pierde, dicho con su nombre, y cómo conservarlo
    assert.match(cabecera(ROLLBACK), /se pierden los votantes, las votaciones de cada edición, sus personas y los votos/);
    assert.match(cabecera(ROLLBACK), /exportar las cuatro tablas antes/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
    // Va antes que la vuelta atrás de la principal del equipo, si también se deshace
    assert.match(cabecera(ROLLBACK), /Va antes que rollback-dato-quincena-principal-equipo\.sql/);
    assert.match(cabecera('rollback-dato-quincena-principal-equipo.sql'), /Si también se deshace la votación, esa va primero/);
  });

  it('el rollback solo borra las cuatro tablas, de los votos a los votantes: no toca las ediciones, las propuestas ni a las personas', () => {
    assert.deepEqual(sentencias(ROLLBACK), [
      'SET NAMES utf8mb4',
      ...[...TABLAS_DATO_QUINCENA_VOTACION].reverse().map(tabla => `DROP TABLE IF EXISTS \`${tabla}\``)
    ]);
  });

  it('sobre una base con todo lo anterior (la de main) deja la de schema.sql y se puede repetir sin perder nada', async () => {
    await crearBase({ conLoNuevo: false });
    assert.ok(!(await columnas(root, BASE_VOTACION)).some(esDeLaVotacion), 'la base de partida ya tiene las tablas');
    await root.query(sql(MIGRACION));
    await comoSchema();
    // Otra vez, con datos guardados: no los toca
    await cargarDatos();
    assert.deepEqual(await contarTodas(), [2, 2, 3, 4]);
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.deepEqual(await contarTodas(), [2, 2, 3, 4]);
  });

  it('el rollback se puede repetir: deja la estructura de main con las ediciones y las personas; la migración la recupera', async () => {
    await crearBase({ conLoNuevo: true });
    await cargarDatos();
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin las cuatro tablas
    assert.deepEqual(await columnas(root, BASE_VOTACION), (await columnas(root, BASE_TEMPORAL)).filter(c => !esDeLaVotacion(c)));
    assert.equal(await contarEn('dato_quincena_ediciones'), 2);
    assert.equal(await contarEn('usuarios'), 2);
    // La migración vuelve a dejar exactamente la estructura de schema.sql, sin datos
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.deepEqual(await contarTodas(), [0, 0, 0, 0]);
  });

  // Una persona, una sola vez por votación (el UNIQUE), pero la cuenta borrada deja NULL y los NULL se repiten; borrar a una persona la
  // saca de los votantes y deja sin cuenta a la suya de cada votación (sus votos quedan); borrar una edición (SQL a mano) borra su
  // votación, sus personas y, en cascada, sus votos, y no los de otra; una persona o un voto sin su padre no entran. Con la estructura
  // de schema.sql y con la de la migración
  for (const origen of ['schema.sql', 'la migración']) {
    it(`las votaciones: una persona por votación, los borrados de las FK y lo que no entra (${origen})`, async () => {
      await crearBase({ conLoNuevo: origen === 'schema.sql' });
      if (origen === 'la migración') await root.query(sql(MIGRACION));
      const { una, otra, primera, segunda, ids } = await cargarDatos();
      // La misma persona dos veces en la misma votación
      await assert.rejects(root.query(`INSERT INTO ${enLaBase('dato_quincena_votacion_personas')} (edicion_id, usuario_id) VALUES (?, ?)`, [primera, una]),
        { code: 'ER_DUP_ENTRY' });
      // Un votante dos veces, una votación de una edición que no existe, una persona de una votación que no existe y un voto de una persona que no existe
      await assert.rejects(root.query(`INSERT INTO ${enLaBase('dato_quincena_votantes')} (usuario_id, agregado_at) VALUES (?, '2026-11-20 10:00:00')`, [una]),
        { code: 'ER_DUP_ENTRY' });
      await assert.rejects(root.query(`INSERT INTO ${enLaBase('dato_quincena_votaciones')} (edicion_id, creada_at) VALUES (?, '2026-11-23 08:05:00')`, [segunda + 1000]),
        { code: 'ER_NO_REFERENCED_ROW_2' });
      await assert.rejects(root.query(`INSERT INTO ${enLaBase('dato_quincena_votacion_personas')} (edicion_id, usuario_id) VALUES (?, ?)`, [segunda + 1000, una]),
        { code: 'ER_NO_REFERENCED_ROW_2' });
      await assert.rejects(root.query(`INSERT INTO ${enLaBase('dato_quincena_votos')} (persona_id, orden, votado_at) VALUES (?, '1', '2026-11-23 10:00:00')`, [ids[2] + 1000]),
        { code: 'ER_NO_REFERENCED_ROW_2' });
      // Un valor válido del aviso
      await root.query(`UPDATE ${enLaBase('dato_quincena_votaciones')} SET aviso = 'no_corresponde', aviso_at = '2026-11-24 12:05:00', sellada_at = '2026-11-24 12:00:00' WHERE edicion_id = ?`, [primera]);
      // El orden distingue mayúsculas (ascii_bin) y lleva hasta 40 caracteres
      await root.query(`INSERT INTO ${enLaBase('dato_quincena_votos')} (persona_id, orden, votado_at) VALUES (?, 'a', '2026-11-23 10:00:00'), (?, 'A', '2026-11-23 10:00:00'), (?, ?, '2026-11-23 10:00:00')`,
        [ids[1], ids[1], ids[1], 'x'.repeat(40)]);
      assert.equal(await contarEn('dato_quincena_votos'), 7);

      // Borrar a una persona: sale de los votantes y de las personas de cada votación queda la fila sin cuenta, con sus votos
      await root.query(`DELETE FROM ${enLaBase('usuarios')} WHERE id = ?`, [una]);
      assert.deepEqual(await contarTodas(), [1, 2, 3, 7]);
      const [personas] = await root.query(`SELECT id, usuario_id FROM ${enLaBase('dato_quincena_votacion_personas')} ORDER BY id`);
      assert.deepEqual(personas.map(f => ({ ...f })), [
        { id: ids[0], usuario_id: null }, { id: ids[1], usuario_id: otra }, { id: ids[2], usuario_id: null }
      ]);
      const [votante] = await root.query(`SELECT usuario_id, agregado_por FROM ${enLaBase('dato_quincena_votantes')}`);
      assert.deepEqual(votante.map(f => ({ ...f })), [{ usuario_id: otra, agregado_por: null }]);

      // Borrar una edición: su votación, sus personas y sus votos; la otra no se toca
      await root.query(`DELETE FROM ${enLaBase('dato_quincena_ediciones')} WHERE id = ?`, [primera]);
      assert.deepEqual(await contarTodas(), [1, 1, 1, 1]);
      const [[resto]] = await root.query(`SELECT edicion_id FROM ${enLaBase('dato_quincena_votaciones')}`);
      assert.equal(resto.edicion_id, segunda);
    });
  }
});

// El aviso por mail optativo de un Público (spec 2026-11-27-evento-mail-optativo, 9): una columna de mi_espacio_eventos, aviso_por_mail,
// 1 si el evento se avisa por mail a la cadena de quien lo cargó. La migración y su vuelta atrás, sobre una base descartable creada con schema.sql
describe('migracion-mi-espacio-evento-aviso-por-mail.sql', () => {
  const BASE_AVISO_POR_MAIL = 'rpad_schema_evento_aviso_por_mail';
  const MIGRACION = 'migracion-mi-espacio-evento-aviso-por-mail.sql';
  const ROLLBACK = 'rollback-mi-espacio-evento-aviso-por-mail.sql';
  const TABLAS = ['mi_espacio_eventos'];
  // La consulta que la cabecera del rollback da para listar, antes de correrlo, los eventos que vuelven a mandar el mail a la cadena
  const CONSULTA_DE_LOS_APAGADOS = 'SELECT id, creado_por, fecha FROM mi_espacio_eventos WHERE aviso_por_mail = 0 AND activo = 1';
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  // Cada sentencia en un renglón, sin comillas invertidas
  const sentencias = (archivo) => codigo(archivo).split(';').map(s => s.replace(/`/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const enLaBase = (tabla) => `\`${BASE_AVISO_POR_MAIL}\`.\`${tabla}\``;
  const esLoNuevo = (c) => c.startsWith('mi_espacio_eventos.aviso_por_mail ');
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main): sin la columna
  const crearBase = async ({ conLaColumna }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_AVISO_POR_MAIL}\``);
    await root.query(`CREATE DATABASE \`${BASE_AVISO_POR_MAIL}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_AVISO_POR_MAIL}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLaColumna) await root.query('ALTER TABLE mi_espacio_eventos DROP COLUMN aviso_por_mail;');
  };
  const persona = async () => {
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('usuarios')} (username, password_hash, nombre_completo, email, rol) VALUES ('t_creadora', 'x', 'Test Creadora', 't_creadora@rpad.test', 'lector')`);
    return insertId;
  };
  // Un evento como lo guarda el código anterior (sin aviso_por_mail) o, si se le pasa, con el tilde
  const evento = async (creadoPor, { compartido = 0, publico = 0, activo = 1, avisoPorMail } = {}) => {
    const columnasDelEvento = ['creado_por', 'titulo', 'fecha', 'desde', 'compartido', 'publico', 'texto_publico', 'activo'];
    const valores = [creadoPor, 'Turno', '2026-12-03', '09:30', compartido, publico, publico ? 'Fuera de la oficina' : null, activo];
    if (avisoPorMail !== undefined) {
      columnasDelEvento.push('aviso_por_mail');
      valores.push(avisoPorMail);
    }
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('mi_espacio_eventos')} (${columnasDelEvento.join(', ')}) VALUES (${valores.map(() => '?').join(', ')})`, valores);
    return insertId;
  };
  const avisos = async () => {
    const [filas] = await root.query(`SELECT id, aviso_por_mail FROM ${enLaBase('mi_espacio_eventos')} ORDER BY id`);
    return filas.map(f => [f.id, f.aviso_por_mail]);
  };
  // La misma estructura que schema.sql: las columnas, en su orden, y también las claves foráneas, los índices y el motor
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_AVISO_POR_MAIL), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_AVISO_POR_MAIL, TABLAS), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await indicesDe(root, BASE_AVISO_POR_MAIL, TABLAS), await indicesDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await motoresDe(root, BASE_AVISO_POR_MAIL, TABLAS), await motoresDe(root, BASE_TEMPORAL, TABLAS));
  };

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_AVISO_POR_MAIL}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER ni USE; la migración solo agrega la columna y el rollback solo la saca', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE|DELETE|UPDATE|TRUNCATE|INSERT|RENAME)\b/i);
    // Los acentos de los comentarios llegan bien desde phpMyAdmin
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    assert.deepEqual(sentencias(MIGRACION), [
      'SET NAMES utf8mb4',
      'ALTER TABLE mi_espacio_eventos ADD COLUMN IF NOT EXISTS aviso_por_mail tinyint(1) NOT NULL DEFAULT 1 AFTER publicado_at'
    ]);
    assert.deepEqual(sentencias(ROLLBACK), [
      'SET NAMES utf8mb4',
      'ALTER TABLE mi_espacio_eventos DROP COLUMN IF EXISTS aviso_por_mail'
    ]);
  });

  it('las cabeceras dicen la spec, el orden y cómo se deshace; el rollback, que los apagados vuelven a mandar el mail y cómo listarlos antes', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-11-27-evento-mail-optativo-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-dato-quincena-votacion\.sql/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-mi-espacio-evento-aviso-por-mail\.sql/);
    assert.match(cabecera(ROLLBACK), /migracion-mi-espacio-evento-aviso-por-mail\.sql/);
    assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
    // Lo que cambia para quien cargó un Público con el tilde apagado, dicho con su nombre, y la consulta para listarlos antes
    assert.match(cabecera(ROLLBACK), /los eventos con el tilde apagado vuelven a mandar el mail a la cadena/i);
    assert.ok(cabecera(ROLLBACK).includes(CONSULTA_DE_LOS_APAGADOS), cabecera(ROLLBACK));
    // Si también se deshace el aviso diario, esto va antes: las vueltas atrás van de la más nueva a la más vieja
    assert.match(cabecera(ROLLBACK), /antes que rollback-mi-espacio-eventos-diario\.sql/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('desde la estructura de main deja la de schema.sql, se puede repetir y los eventos que ya estaban quedan en 1', async () => {
    await crearBase({ conLaColumna: false });
    assert.ok(!(await columnas(root, BASE_AVISO_POR_MAIL)).some(esLoNuevo), 'la base de partida ya tiene la columna');
    const creadora = await persona();
    // Un Privado, un Laboral, un Público y un Público borrado
    const deAntes = [
      await evento(creadora),
      await evento(creadora, { compartido: 1 }),
      await evento(creadora, { publico: 1 }),
      await evento(creadora, { publico: 1, activo: 0 })
    ];
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.deepEqual(await avisos(), deAntes.map(id => [id, 1]));
    // Lo que guarda el código anterior, que no conoce la columna, también queda en 1
    const delCodigoAnterior = await evento(creadora, { publico: 1 });
    assert.deepEqual((await avisos()).at(-1), [delCodigoAnterior, 1]);
  });

  it('el rollback se puede repetir, deja la tabla como antes con los eventos, y la migración la recupera con todos en 1', async () => {
    await crearBase({ conLaColumna: true });
    const creadora = await persona();
    const apagado = await evento(creadora, { publico: 1, avisoPorMail: 0 });
    const apagadoBorrado = await evento(creadora, { publico: 1, activo: 0, avisoPorMail: 0 });
    const prendido = await evento(creadora, { publico: 1 });
    // La consulta de la cabecera lista los que van a volver a mandar el mail: los activos con el tilde apagado
    const [lista] = await root.query(CONSULTA_DE_LOS_APAGADOS);
    assert.deepEqual(lista.map(f => [f.id, f.creado_por]), [[apagado, creadora]]);
    assert.deepEqual(Object.keys(lista[0]), ['id', 'creado_por', 'fecha']);
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    // La estructura de main: la de schema.sql sin la columna; las claves y los índices de los eventos no cambian
    const deMain = (await columnas(root, BASE_TEMPORAL)).filter(c => !esLoNuevo(c));
    assert.deepEqual(await columnas(root, BASE_AVISO_POR_MAIL), deMain);
    assert.deepEqual(await clavesAjenasDe(root, BASE_AVISO_POR_MAIL, TABLAS), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await indicesDe(root, BASE_AVISO_POR_MAIL, TABLAS), await indicesDe(root, BASE_TEMPORAL, TABLAS));
    const [eventos] = await root.query(`SELECT id FROM ${enLaBase('mi_espacio_eventos')} ORDER BY id`);
    assert.deepEqual(eventos.map(e => e.id), [apagado, apagadoBorrado, prendido]);
    // La migración vuelve a dejar exactamente la estructura de schema.sql, y lo apagado se perdió: todos en 1
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.deepEqual(await avisos(), [[apagado, 1], [apagadoBorrado, 1], [prendido, 1]]);
  });
});

// Datito en Datasets (spec 2026-11-30-datito-en-datasets, 8): siete tablas nuevas, sin CHECK (valida la API), que no se apuntan entre
// sí. La estructura de schema.sql, tabla por tabla; la fila de la configuración, apagada; y la migración y su vuelta atrás, sobre una
// base descartable creada con schema.sql
describe('las tablas de Datito', () => {
  const BASE_DATITO = 'rpad_schema_datito_test';
  const MIGRACION = 'migracion-datito.sql';
  const ROLLBACK = 'rollback-datito.sql';
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  const sentencias = (archivo) => codigo(archivo).split(';').map(s => s.trim()).filter(Boolean);
  const enLaBase = (tabla) => `\`${BASE_DATITO}\`.\`${tabla}\``;
  // Los cupos de prueba: hashes inventados, de 64 caracteres como los de verdad
  const HASH_A = 'a'.repeat(64);
  const HASH_B = 'b'.repeat(64);
  const HASH_C = 'c'.repeat(64);

  // Una tabla de schema.sql, entera: sus columnas en orden, las colaciones de sus textos, sus FK, sus índices, el motor y que no tiene
  // columnas generadas
  const comprobarTabla = async (tabla, { lista, colaciones, claves, indices }) => {
    assert.deepEqual((await columnas(root, BASE_TEMPORAL)).filter(c => c.startsWith(`${tabla}.`)), lista);
    assert.deepEqual(await collationsDe(root, BASE_TEMPORAL, [tabla]), colaciones);
    assert.deepEqual(await clavesAjenasDe(root, BASE_TEMPORAL, [tabla]), claves);
    assert.deepEqual(await indicesDe(root, BASE_TEMPORAL, [tabla]), indices);
    assert.deepEqual(await motoresDe(root, BASE_TEMPORAL, [tabla]), [`${tabla} InnoDB utf8mb4_unicode_ci`]);
    assert.deepEqual(await generadasDe(root, BASE_TEMPORAL, [tabla]), []);
  };

  // information_schema ordena los índices sin distinguir mayúsculas: fk_ e idx_ van antes que PRIMARY
  it('datito_config: una sola fila, con el estado, los tres límites, la limpieza, el catálogo y quién la cambió', async () => {
    await comprobarTabla('datito_config', {
      lista: [
        'datito_config.id tinyint(4) null=NO default=null key=PRI',
        // Apagado al crearla: Datito nace apagado
        "datito_config.estado enum('apagado','piloto','publico') null=NO default='apagado' key=",
        // Por persona (1 a 100) y por conexión (1 a 1.000), por hora; en el sitio (1 a 10.000), por día: lo valida la API
        'datito_config.limite_persona_hora smallint(6) null=NO default=10 key=',
        'datito_config.limite_conexion_hora smallint(6) null=NO default=60 key=',
        'datito_config.limite_sitio_dia int(11) null=NO default=500 key=',
        // La última limpieza (a lo sumo una por hora) y la última lectura del catálogo del portal
        'datito_config.limpieza_at datetime null=YES default=NULL key=',
        'datito_config.catalogo_at datetime null=YES default=NULL key=',
        // Quién y cuándo cambió la configuración: NULL si la cuenta se borró
        'datito_config.cambiado_por int(11) null=YES default=NULL key=MUL',
        'datito_config.cambiado_at datetime null=YES default=NULL key='
      ],
      colaciones: ['datito_config.estado utf8mb4 utf8mb4_unicode_ci'],
      claves: ['datito_config.cambiado_por -> usuarios.id (fk_datito_config_usuario) borrado=SET NULL'],
      indices: [
        'datito_config.fk_datito_config_usuario (cambiado_por) repetible=1',
        'datito_config.PRIMARY (id) repetible=0'
      ]
    });
  });

  it('datito_cupos: un contador por tipo, clave y ventana, con cuándo se creó para borrarlo a los 2 días', async () => {
    await comprobarTabla('datito_cupos', {
      lista: [
        "datito_cupos.tipo enum('persona','conexion','sitio','voto') null=NO default=null key=PRI",
        // Un hash (HMAC): ni la IP ni el identificador del navegador
        'datito_cupos.clave char(64) null=NO default=null key=PRI',
        // La hora (AAAA-MM-DD HH, 13 caracteres) o el día (AAAA-MM-DD)
        'datito_cupos.ventana varchar(13) null=NO default=null key=PRI',
        'datito_cupos.cantidad int(11) null=NO default=0 key=',
        'datito_cupos.creado_at datetime null=NO default=null key=MUL'
      ],
      colaciones: [
        'datito_cupos.tipo utf8mb4 utf8mb4_unicode_ci',
        'datito_cupos.clave utf8mb4 utf8mb4_unicode_ci',
        'datito_cupos.ventana utf8mb4 utf8mb4_unicode_ci'
      ],
      claves: [],
      indices: [
        'datito_cupos.idx_datito_cupos_creado (creado_at) repetible=1',
        'datito_cupos.PRIMARY (tipo,clave,ventana) repetible=0'
      ]
    });
  });

  it('datito_uso: una fila por día, con los contadores en 0 y los tokens en BIGINT', async () => {
    await comprobarTabla('datito_uso', {
      lista: [
        'datito_uso.fecha date null=NO default=null key=PRI',
        ...['preguntas', 'llamadas', 'redactadas', 'errores', 'archivos_no_leidos', 'votos_si']
          .map(columna => `datito_uso.${columna} int(11) null=NO default=0 key=`),
        ...['tokens_entrada', 'tokens_salida', 'tokens_cache_escritura', 'tokens_cache_lectura']
          .map(columna => `datito_uso.${columna} bigint(20) null=NO default=0 key=`)
      ],
      colaciones: [],
      claves: [],
      indices: ['datito_uso.PRIMARY (fecha) repetible=0']
    });
  });

  it('datito_fallidas: lo que falló, con la pregunta tapada, el motivo, el dataset si hay (borrarlo lo deja en NULL), el archivo, lo buscado y la respuesta', async () => {
    await comprobarTabla('datito_fallidas', {
      lista: [
        'datito_fallidas.id int(11) null=NO default=null key=PRI',
        // Con índice: se borra a los 90 días
        'datito_fallidas.creada_at datetime null=NO default=null key=MUL',
        // La pregunta tapada puede pasar los 300 caracteres de la API
        'datito_fallidas.pregunta varchar(600) null=NO default=null key=',
        "datito_fallidas.motivo enum('no_esta','sin_filas','cuenta','no_sirvio') null=NO default=null key=",
        'datito_fallidas.dataset_id int(11) null=YES default=NULL key=MUL',
        // Las mejoras de la entrega 1, al final: el archivo leído (el nombre, el formato y la URL, guardada con la fila para que el enlace
        // siga aunque el catálogo cambie), lo buscado en él (JSON) y qué respondió Datito (una clave de RESPUESTAS_DE_DATITO, sin CHECK)
        'datito_fallidas.archivo varchar(255) null=YES default=NULL key=',
        'datito_fallidas.formato varchar(20) null=YES default=NULL key=',
        'datito_fallidas.url varchar(1000) null=YES default=NULL key=',
        'datito_fallidas.buscado text null=YES default=NULL key=',
        'datito_fallidas.respuesta varchar(20) null=YES default=NULL key='
      ],
      colaciones: [
        'datito_fallidas.pregunta utf8mb4 utf8mb4_unicode_ci',
        'datito_fallidas.motivo utf8mb4 utf8mb4_unicode_ci',
        ...COLUMNAS_DATITO_MEJORAS.map(columna => `datito_fallidas.${columna} utf8mb4 utf8mb4_unicode_ci`)
      ],
      claves: ['datito_fallidas.dataset_id -> datasets.id (fk_datito_fallidas_dataset) borrado=SET NULL'],
      indices: [
        'datito_fallidas.fk_datito_fallidas_dataset (dataset_id) repetible=1',
        'datito_fallidas.idx_datito_fallidas_creada (creada_at) repetible=1',
        'datito_fallidas.PRIMARY (id) repetible=0'
      ]
    });
  });

  it('datito_mostrados: una fila por día y dataset, con las veces (borrar el dataset borra sus filas)', async () => {
    await comprobarTabla('datito_mostrados', {
      lista: [
        'datito_mostrados.fecha date null=NO default=null key=PRI',
        'datito_mostrados.dataset_id int(11) null=NO default=null key=PRI',
        'datito_mostrados.veces int(11) null=NO default=0 key='
      ],
      colaciones: [],
      claves: ['datito_mostrados.dataset_id -> datasets.id (fk_datito_mostrados_dataset) borrado=CASCADE'],
      // El dataset es el segundo campo de la clave: la FK lleva su propio índice
      indices: [
        'datito_mostrados.fk_datito_mostrados_dataset (dataset_id) repetible=1',
        'datito_mostrados.PRIMARY (fecha,dataset_id) repetible=0'
      ]
    });
  });

  it('datito_catalogo: un dataset del portal por fila, con su slug, el JSON y la hora de lectura', async () => {
    await comprobarTabla('datito_catalogo', {
      lista: [
        'datito_catalogo.slug varchar(120) null=NO default=null key=PRI',
        'datito_catalogo.datos mediumtext null=NO default=null key=',
        'datito_catalogo.leido_at datetime null=NO default=null key='
      ],
      colaciones: [
        'datito_catalogo.slug utf8mb4 utf8mb4_unicode_ci',
        'datito_catalogo.datos utf8mb4 utf8mb4_unicode_ci'
      ],
      claves: [],
      indices: ['datito_catalogo.PRIMARY (slug) repetible=0']
    });
  });

  it('datito_archivos: un archivo leído por recurso, con la URL, las columnas, las filas comprimidas, el tamaño y la hora', async () => {
    await comprobarTabla('datito_archivos', {
      lista: [
        'datito_archivos.recurso_id varchar(64) null=NO default=null key=PRI',
        'datito_archivos.url varchar(1000) null=NO default=null key=',
        // JSON
        'datito_archivos.columnas text null=NO default=null key=',
        // JSON comprimido con gzip: bytes, sin colación
        'datito_archivos.filas mediumblob null=NO default=null key=',
        'datito_archivos.bytes int(11) null=NO default=null key=',
        'datito_archivos.leido_at datetime null=NO default=null key='
      ],
      colaciones: [
        'datito_archivos.recurso_id utf8mb4 utf8mb4_unicode_ci',
        'datito_archivos.url utf8mb4 utf8mb4_unicode_ci',
        'datito_archivos.columnas utf8mb4 utf8mb4_unicode_ci'
      ],
      claves: [],
      indices: ['datito_archivos.PRIMARY (recurso_id) repetible=0']
    });
  });

  it('datito_archivos_fallidos: uno por archivo del portal y motivo, con el dataset (borrarlo borra sus filas), el nombre, el formato, la URL, las veces y la última vez', async () => {
    await comprobarTabla('datito_archivos_fallidos', {
      lista: [
        'datito_archivos_fallidos.recurso_id varchar(64) null=NO default=null key=PRI',
        // El de la lectura, tal cual (tamano, tiempo, formato, roto o host): lo valida la API
        'datito_archivos_fallidos.motivo varchar(10) null=NO default=null key=PRI',
        'datito_archivos_fallidos.dataset_id int(11) null=YES default=NULL key=MUL',
        "datito_archivos_fallidos.nombre varchar(255) null=NO default='' key=",
        "datito_archivos_fallidos.formato varchar(20) null=NO default='' key=",
        "datito_archivos_fallidos.url varchar(1000) null=NO default='' key=",
        'datito_archivos_fallidos.veces int(11) null=NO default=1 key=',
        // Sin índice: es una tabla chica. Se borra a los 90 días sin fallar
        'datito_archivos_fallidos.ultima_at datetime null=NO default=null key='
      ],
      colaciones: ['recurso_id', 'motivo', 'nombre', 'formato', 'url']
        .map(columna => `datito_archivos_fallidos.${columna} utf8mb4 utf8mb4_unicode_ci`),
      claves: ['datito_archivos_fallidos.dataset_id -> datasets.id (fk_datito_archivos_fallidos_dataset) borrado=CASCADE'],
      // El dataset no está en la clave primaria: la FK lleva su propio índice
      indices: [
        'datito_archivos_fallidos.fk_datito_archivos_fallidos_dataset (dataset_id) repetible=1',
        'datito_archivos_fallidos.PRIMARY (recurso_id,motivo) repetible=0'
      ]
    });
  });

  // Las otras siete arrancan vacías (lo comprueba el for de «no trae datos en», arriba)
  it('schema.sql trae la fila 1 de datito_config: apagado, con los límites 10, 60 y 500, sin limpieza, catálogo ni cambios', async () => {
    const [filas] = await root.query(`SELECT * FROM \`${BASE_TEMPORAL}\`.datito_config`);
    assert.deepEqual(filas.map(fila => ({ ...fila })), [{
      id: 1, estado: 'apagado', limite_persona_hora: 10, limite_conexion_hora: 60, limite_sitio_dia: 500,
      limpieza_at: null, catalogo_at: null, cambiado_por: null, cambiado_at: null
    }]);
  });

  describe('migracion-datito.sql y rollback-datito.sql', () => {
    // Lo que se le sumó después, con las mejoras de la entrega 1: cinco columnas de datito_fallidas y la tabla de los archivos que no se
    // pudieron leer. Su migración va después de esta, y su vuelta atrás, antes que la de esta
    const MIGRACION_MEJORAS = 'migracion-mejoras-datito.sql';
    const ROLLBACK_MEJORAS = 'rollback-mejoras-datito.sql';
    // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main): sin las siete tablas ni la de
    // las mejoras
    const crearBase = async ({ conLoNuevo }) => {
      await root.query(`DROP DATABASE IF EXISTS \`${BASE_DATITO}\``);
      await root.query(`CREATE DATABASE \`${BASE_DATITO}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await root.query(`USE \`${BASE_DATITO}\``);
      await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
      if (!conLoNuevo) {
        await root.query([...TABLAS_DATITO, ...TABLAS_DATITO_MEJORAS].reverse().map(tabla => `DROP TABLE ${tabla};`).join('\n'));
      }
    };
    const persona = async (nombre) => {
      const [{ insertId }] = await root.query(
        `INSERT INTO ${enLaBase('usuarios')} (username, password_hash, nombre_completo, email, rol) VALUES (?, 'x', 'Persona Inventada', ?, 'admin')`,
        [nombre, `${nombre}@rpad.test`]);
      return insertId;
    };
    // Cada dataset con su propia área: el nombre del área es único (nombre_unique)
    const dataset = async (titulo) => {
      const [{ insertId: area }] = await root.query(`INSERT INTO ${enLaBase('areas')} (nombre) VALUES (?)`, [`Área de ${titulo}`]);
      const [{ insertId }] = await root.query(
        `INSERT INTO ${enLaBase('datasets')} (titulo, area_id, frecuencia_id, tema_principal_id, tipo_gestion) VALUES (?, ?, 6, 1, 'interna')`,
        [titulo, area]);
      return insertId;
    };
    // Una administradora (inventada) que cambia la configuración, dos datasets inventados y una fila en cada tabla de Datito (en los
    // cupos, una por tipo), con preguntas inventadas
    const cargarDatos = async () => {
      const admin = await persona('t_admin_datito');
      const uno = await dataset('Dataset inventado uno');
      const otro = await dataset('Dataset inventado dos');
      await root.query(
        `UPDATE ${enLaBase('datito_config')} SET estado = 'publico', limite_persona_hora = 20, limite_conexion_hora = 120, limite_sitio_dia = 900,
         limpieza_at = '2026-12-01 10:00:00', catalogo_at = '2026-12-01 09:00:00', cambiado_por = ?, cambiado_at = '2026-12-01 08:00:00' WHERE id = 1`,
        [admin]);
      await root.query(
        `INSERT INTO ${enLaBase('datito_cupos')} (tipo, clave, ventana, cantidad, creado_at) VALUES
         ('persona', ?, '2026-12-01 10', 3, '2026-12-01 10:05:00'), ('conexion', ?, '2026-12-01 10', 3, '2026-12-01 10:05:00'),
         ('sitio', 'sitio', '2026-12-01', 3, '2026-12-01 10:05:00'), ('voto', ?, '2026-12-01', 1, '2026-12-01 10:06:00')`,
        [HASH_A, HASH_B, HASH_C]);
      await root.query(
        `INSERT INTO ${enLaBase('datito_uso')} (fecha, preguntas, llamadas, redactadas, tokens_entrada) VALUES ('2026-12-01', 3, 5, 2, 12000)`);
      await root.query(
        `INSERT INTO ${enLaBase('datito_fallidas')} (creada_at, pregunta, motivo, dataset_id) VALUES
         ('2026-12-01 10:05:00', '¿Cuántas plazas inventadas hay?', 'no_esta', ?), ('2026-12-01 10:06:00', '¿Cuántos colectivos inventados pasan?', 'cuenta', NULL)`,
        [uno]);
      await root.query(
        `INSERT INTO ${enLaBase('datito_mostrados')} (fecha, dataset_id, veces) VALUES ('2026-12-01', ?, 2), ('2026-12-01', ?, 1)`, [uno, otro]);
      await root.query(
        `INSERT INTO ${enLaBase('datito_catalogo')} (slug, datos, leido_at) VALUES ('dataset-inventado-uno', '{}', '2026-12-01 09:00:00')`);
      await root.query(
        `INSERT INTO ${enLaBase('datito_archivos')} (recurso_id, url, columnas, filas, bytes, leido_at)
         VALUES ('recurso-inventado', 'https://portal.test/inventado.csv', '[]', ?, 4, '2026-12-01 10:05:00')`,
        [Buffer.from([0x1f, 0x8b, 0x08, 0x00])]);
      return { admin, uno, otro };
    };
    const contarEn = async (tabla) => {
      const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM ${enLaBase(tabla)}`);
      return Number(total);
    };
    const contarTodas = () => Promise.all(TABLAS_DATITO.map(contarEn));
    const configDe = async () => {
      const [filas] = await root.query(
        `SELECT id, estado, limite_persona_hora, limite_conexion_hora, limite_sitio_dia, cambiado_por FROM ${enLaBase('datito_config')}`);
      return filas.map(fila => ({ ...fila }));
    };
    const APAGADA = { id: 1, estado: 'apagado', limite_persona_hora: 10, limite_conexion_hora: 60, limite_sitio_dia: 500, cambiado_por: null };
    // La misma estructura que schema.sql: las columnas y también las claves foráneas, los índices, el motor y las colaciones, que las
    // columnas no muestran
    const comoSchema = async () => {
      assert.deepEqual(await columnas(root, BASE_DATITO), await columnas(root, BASE_TEMPORAL));
      assert.deepEqual(await clavesAjenasDe(root, BASE_DATITO, TABLAS_DATITO), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS_DATITO));
      assert.deepEqual(await indicesDe(root, BASE_DATITO, TABLAS_DATITO), await indicesDe(root, BASE_TEMPORAL, TABLAS_DATITO));
      assert.deepEqual(await motoresDe(root, BASE_DATITO, TABLAS_DATITO), await motoresDe(root, BASE_TEMPORAL, TABLAS_DATITO));
      assert.deepEqual(await collationsDe(root, BASE_DATITO, TABLAS_DATITO), await collationsDe(root, BASE_TEMPORAL, TABLAS_DATITO));
      assert.deepEqual(await generadasDe(root, BASE_DATITO, TABLAS_DATITO), await generadasDe(root, BASE_TEMPORAL, TABLAS_DATITO));
    };
    const deMain = async () => (await columnas(root, BASE_TEMPORAL)).filter(c => !esDeDatito(c) && !esDeLasMejorasDeDatito(c));

    after(async () => {
      await root?.query(`DROP DATABASE IF EXISTS \`${BASE_DATITO}\``);
    });

    it('se pega tal cual en phpMyAdmin: sin DELIMITER, USE, DROP, RENAME ni CHECK; las siete tablas en su orden y la fila 1', () => {
      assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
      assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE|DELETE|UPDATE|TRUNCATE|INSERT|ALTER|RENAME)\b/i);
      // Los acentos de los comentarios llegan bien desde phpMyAdmin
      assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
      assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
      // Lo único que se ejecuta, además de SET NAMES: las siete tablas, si todavía no están, y la fila de la configuración, sin
      // pisarla si ya está
      const lista = sentencias(MIGRACION);
      assert.equal(lista.length, 9, lista.join('\n---\n'));
      assert.deepEqual(lista.slice(1, 8).map(s => s.match(/^CREATE TABLE IF NOT EXISTS `(\w+)`/)?.[1]), TABLAS_DATITO);
      assert.equal(lista[8], 'INSERT IGNORE INTO `datito_config` (`id`) VALUES (1)');
    });

    it('las cabeceras dicen la spec, qué crea, el orden, que es obligatoria, que se puede repetir y cómo se deshace; el rollback, qué se pierde', () => {
      assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-11-30-datito-en-datasets-design\.md/);
      assert.match(cabecera(MIGRACION), /Solo agrega/);
      for (const tabla of TABLAS_DATITO) assert.match(cabecera(MIGRACION), new RegExp(`${tabla}:`), tabla);
      // Los cupos guardan hashes, nunca la IP ni el identificador del navegador
      assert.match(cabecera(MIGRACION), /no se guardan la IP ni el identificador del navegador/);
      assert.match(cabecera(MIGRACION), /El código anterior no las lee/);
      assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-evento-aviso-por-mail\.sql/);
      assert.match(cabecera(MIGRACION), /Es obligatoria/);
      assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
      assert.match(cabecera(MIGRACION), /INSERT IGNORE/);
      assert.match(cabecera(MIGRACION), /Para deshacer: rollback-datito\.sql/);
      // Termina con la verificación, comentada: la migración se sigue pegando tal cual
      assert.match(sql(MIGRACION),
        /\n-- Para verificar, en la misma pestaña SQL: tiene que dar 7 filas[^\n]*\n--   SHOW TABLES LIKE 'datito%';\n-- [^\n]*\n--   SELECT id, estado, limite_persona_hora, limite_conexion_hora, limite_sitio_dia FROM datito_config;\s*$/);
      assert.match(cabecera(ROLLBACK), /migracion-datito\.sql/);
      assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
      // Lo que se pierde, dicho con su nombre, y cómo conservarlo
      assert.match(cabecera(ROLLBACK), /se pierde lo guardado/);
      // Las ocho: la de los archivos fallidos de las mejoras también se borra acá
      assert.match(cabecera(ROLLBACK), /Borra las ocho tablas de Datito \(la octava, datito_archivos_fallidos/);
      assert.match(cabecera(ROLLBACK), /exportar las ocho tablas antes/);
      assert.match(cabecera(ROLLBACK), /Los usuarios y los datasets no se tocan/);
      // Si también se deshace la entrega anterior, esto va antes: de la más nueva a la más vieja
      assert.match(cabecera(ROLLBACK), /antes que rollback-mi-espacio-evento-aviso-por-mail\.sql/);
      assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
    });

    it('el rollback solo borra las siete tablas, en el orden inverso, y la de los archivos fallidos de las mejoras (que apunta a datasets): no toca los usuarios ni los datasets', () => {
      assert.deepEqual(sentencias(ROLLBACK), [
        'SET NAMES utf8mb4',
        'DROP TABLE IF EXISTS `datito_archivos_fallidos`',
        ...[...TABLAS_DATITO].reverse().map(tabla => `DROP TABLE IF EXISTS \`${tabla}\``)
      ]);
    });

    it('desde la estructura de main deja la de schema.sql, con Datito apagado, y se puede repetir sin pisar el estado ni lo guardado', async () => {
      await crearBase({ conLoNuevo: false });
      assert.deepEqual(await columnas(root, BASE_DATITO), await deMain(), 'la base de partida no es la de main');
      await root.query(sql(MIGRACION));
      // Y lo que se le sumó después: las mejoras de la entrega 1
      await root.query(sql(MIGRACION_MEJORAS));
      await comoSchema();
      assert.deepEqual(await configDe(), [APAGADA]);
      assert.deepEqual(await contarTodas(), [1, 0, 0, 0, 0, 0, 0]);
      // Con el estado y los límites cambiados y algo guardado en cada tabla, entre una corrida y la otra: la segunda no los toca
      const { admin } = await cargarDatos();
      await root.query(sql(MIGRACION));
      await comoSchema();
      assert.deepEqual(await configDe(), [{
        id: 1, estado: 'publico', limite_persona_hora: 20, limite_conexion_hora: 120, limite_sitio_dia: 900, cambiado_por: admin
      }]);
      assert.deepEqual(await contarTodas(), [1, 4, 1, 2, 2, 1, 1]);
    });

    it('el rollback se puede repetir: deja la estructura de main con los usuarios y los datasets; la migración la recupera, apagada y vacía', async () => {
      await crearBase({ conLoNuevo: true });
      await cargarDatos();
      // Primero la vuelta atrás de las mejoras, como en el despliegue: sin ella, la tabla de los archivos que no se pudieron leer queda
      await root.query(sql(ROLLBACK_MEJORAS));
      await root.query(sql(ROLLBACK));
      await root.query(sql(ROLLBACK));
      assert.deepEqual(await columnas(root, BASE_DATITO), await deMain());
      assert.equal(await contarEn('usuarios'), 1);
      assert.equal(await contarEn('datasets'), 2);
      // Las dos migraciones vuelven a dejar exactamente la estructura de schema.sql, con la configuración apagada y nada guardado
      await root.query(sql(MIGRACION));
      await root.query(sql(MIGRACION_MEJORAS));
      await comoSchema();
      assert.deepEqual(await configDe(), [APAGADA]);
      assert.deepEqual(await contarTodas(), [1, 0, 0, 0, 0, 0, 0]);
    });

    // Un cupo por tipo, clave y ventana, que se suma con ON DUPLICATE KEY UPDATE; una fila de uso por día; un mostrado por día y
    // dataset; un slug y un recurso, una vez. Los tamaños: una pregunta tapada de 600 caracteres de cuatro bytes, y un catálogo y unas
    // filas de más de 64 KB. Borrar a quien cambió la configuración la deja sin autor; borrar un dataset deja sus fallidas sin dataset y
    // borra sus mostrados. Con la estructura de schema.sql y con la de la migración
    for (const origen of ['schema.sql', 'la migración']) {
      it(`las claves, los tamaños y los borrados de las FK (${origen})`, async () => {
        await crearBase({ conLoNuevo: origen === 'schema.sql' });
        if (origen === 'la migración') await root.query(sql(MIGRACION));
        const { admin, uno, otro } = await cargarDatos();

        await assert.rejects(
          root.query(`INSERT INTO ${enLaBase('datito_cupos')} (tipo, clave, ventana, creado_at) VALUES ('persona', ?, '2026-12-01 10', '2026-12-01 10:10:00')`, [HASH_A]),
          { code: 'ER_DUP_ENTRY' });
        await root.query(
          `INSERT INTO ${enLaBase('datito_cupos')} (tipo, clave, ventana, cantidad, creado_at) VALUES ('persona', ?, '2026-12-01 10', 1, '2026-12-01 10:10:00')
           ON DUPLICATE KEY UPDATE cantidad = cantidad + 1`, [HASH_A]);
        // La misma clave en otra ventana o con otro tipo es otro cupo
        await root.query(
          `INSERT INTO ${enLaBase('datito_cupos')} (tipo, clave, ventana, cantidad, creado_at) VALUES
           ('persona', ?, '2026-12-01 11', 1, '2026-12-01 11:00:00'), ('conexion', ?, '2026-12-01 10', 1, '2026-12-01 10:10:00')`,
          [HASH_A, HASH_A]);
        const [cupos] = await root.query(
          `SELECT CAST(tipo AS CHAR) AS tipo, ventana, cantidad FROM ${enLaBase('datito_cupos')} WHERE clave = ? ORDER BY CAST(tipo AS CHAR), ventana`, [HASH_A]);
        assert.deepEqual(cupos.map(f => ({ ...f })), [
          { tipo: 'conexion', ventana: '2026-12-01 10', cantidad: 1 },
          { tipo: 'persona', ventana: '2026-12-01 10', cantidad: 4 },
          { tipo: 'persona', ventana: '2026-12-01 11', cantidad: 1 }
        ]);
        await assert.rejects(root.query(`INSERT INTO ${enLaBase('datito_uso')} (fecha) VALUES ('2026-12-01')`), { code: 'ER_DUP_ENTRY' });
        await assert.rejects(root.query(`INSERT INTO ${enLaBase('datito_mostrados')} (fecha, dataset_id) VALUES ('2026-12-01', ?)`, [uno]),
          { code: 'ER_DUP_ENTRY' });
        await assert.rejects(root.query(`INSERT INTO ${enLaBase('datito_catalogo')} (slug, datos, leido_at) VALUES ('dataset-inventado-uno', '{}', '2026-12-02 09:00:00')`),
          { code: 'ER_DUP_ENTRY' });
        await assert.rejects(
          root.query(`INSERT INTO ${enLaBase('datito_archivos')} (recurso_id, url, columnas, filas, bytes, leido_at)
                      VALUES ('recurso-inventado', 'https://portal.test/otro.csv', '[]', ?, 1, '2026-12-02 09:00:00')`, [Buffer.from([0])]),
          { code: 'ER_DUP_ENTRY' });
        // Un dataset que no existe no entra
        await assert.rejects(root.query(`INSERT INTO ${enLaBase('datito_mostrados')} (fecha, dataset_id) VALUES ('2026-12-02', ?)`, [otro + 1000]),
          { code: 'ER_NO_REFERENCED_ROW_2' });
        await assert.rejects(
          root.query(`INSERT INTO ${enLaBase('datito_fallidas')} (creada_at, pregunta, motivo, dataset_id) VALUES ('2026-12-01 10:07:00', 'x', 'no_esta', ?)`, [otro + 1000]),
          { code: 'ER_NO_REFERENCED_ROW_2' });

        // Los tamaños: si un tipo fuera más chico, el dato no entraría o quedaría cortado
        await root.query(
          `INSERT INTO ${enLaBase('datito_fallidas')} (creada_at, pregunta, motivo, dataset_id) VALUES ('2026-12-01 10:08:00', ?, 'no_sirvio', ?)`,
          ['😀'.repeat(600), otro]);
        await root.query(`INSERT INTO ${enLaBase('datito_catalogo')} (slug, datos, leido_at) VALUES (?, ?, '2026-12-01 09:00:00')`,
          ['s'.repeat(120), 'x'.repeat(70000)]);
        await root.query(
          `INSERT INTO ${enLaBase('datito_archivos')} (recurso_id, url, columnas, filas, bytes, leido_at) VALUES (?, ?, '[]', ?, 100000, '2026-12-01 10:05:00')`,
          ['r'.repeat(64), `https://portal.test/${'u'.repeat(980)}`, Buffer.alloc(100000, 7)]);
        await root.query(`UPDATE ${enLaBase('datito_uso')} SET tokens_entrada = 5000000000 WHERE fecha = '2026-12-01'`);
        const [[medidas]] = await root.query(
          `SELECT (SELECT CHAR_LENGTH(pregunta) FROM ${enLaBase('datito_fallidas')} WHERE motivo = 'no_sirvio') AS pregunta,
                  (SELECT LENGTH(datos) FROM ${enLaBase('datito_catalogo')} WHERE slug = ?) AS catalogo,
                  (SELECT CHAR_LENGTH(url) FROM ${enLaBase('datito_archivos')} WHERE recurso_id = ?) AS url,
                  (SELECT LENGTH(filas) FROM ${enLaBase('datito_archivos')} WHERE recurso_id = ?) AS filas,
                  (SELECT tokens_entrada FROM ${enLaBase('datito_uso')} WHERE fecha = '2026-12-01') AS tokens`,
          ['s'.repeat(120), 'r'.repeat(64), 'r'.repeat(64)]);
        assert.deepEqual(Object.fromEntries(Object.entries(medidas).map(([clave, valor]) => [clave, Number(valor)])),
          { pregunta: 600, catalogo: 70000, url: 1000, filas: 100000, tokens: 5000000000 });

        // Los borrados de las FK
        await root.query(`DELETE FROM ${enLaBase('usuarios')} WHERE id = ?`, [admin]);
        assert.deepEqual(await configDe(), [{
          id: 1, estado: 'publico', limite_persona_hora: 20, limite_conexion_hora: 120, limite_sitio_dia: 900, cambiado_por: null
        }]);
        await root.query(`DELETE FROM ${enLaBase('datasets')} WHERE id = ?`, [uno]);
        const [fallidas] = await root.query(`SELECT motivo, dataset_id FROM ${enLaBase('datito_fallidas')} ORDER BY id`);
        assert.deepEqual(fallidas.map(f => ({ ...f })), [
          { motivo: 'no_esta', dataset_id: null },
          { motivo: 'cuenta', dataset_id: null },
          { motivo: 'no_sirvio', dataset_id: otro }
        ]);
        const [mostrados] = await root.query(`SELECT dataset_id, veces FROM ${enLaBase('datito_mostrados')}`);
        assert.deepEqual(mostrados.map(f => ({ ...f })), [{ dataset_id: otro, veces: 1 }]);
        // Lo demás no depende de los usuarios ni de los datasets
        assert.deepEqual(await Promise.all(['datito_cupos', 'datito_uso', 'datito_catalogo', 'datito_archivos'].map(contarEn)), [6, 1, 2, 2]);
      });
    }
  });
});

// Las mejoras de la entrega 1 de Datito (spec 2026-12-03-datito-mejoras-entrega-1, 6): cinco columnas al final de datito_fallidas y la
// tabla de los archivos que no se pudieron leer, sin CHECK (valida la API). La migración y su vuelta atrás, sobre una base descartable
// creada con schema.sql
describe('migracion-mejoras-datito.sql y rollback-mejoras-datito.sql', () => {
  const BASE_MEJORAS = 'rpad_schema_datito_mejoras_test';
  const MIGRACION = 'migracion-mejoras-datito.sql';
  const ROLLBACK = 'rollback-mejoras-datito.sql';
  const TABLAS = ['datito_fallidas', ...TABLAS_DATITO_MEJORAS];
  // Se leen en cada test: si un archivo falta, falla cada uno y no el archivo de tests entero
  const sql = (archivo) => fs.readFileSync(new URL(`../database/updates/${archivo}`, import.meta.url), 'utf8');
  // Sin los comentarios: lo que de verdad se ejecuta
  const codigo = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('--')).join('\n');
  const cabecera = (archivo) => sql(archivo).split(/\r?\n/).filter(l => l.startsWith('--')).join('\n');
  // Cada sentencia en un renglón, sin comillas invertidas
  const sentencias = (archivo) => codigo(archivo).split(';').map(s => s.replace(/`/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const enLaBase = (tabla) => `\`${BASE_MEJORAS}\`.\`${tabla}\``;
  // La estructura de schema.sql y, si no se quiere lo nuevo, la de antes de esta entrega (la de main, con las siete tablas de Datito): sin
  // la tabla nueva y sin las cinco columnas
  const crearBase = async ({ conLoNuevo }) => {
    await root.query(`DROP DATABASE IF EXISTS \`${BASE_MEJORAS}\``);
    await root.query(`CREATE DATABASE \`${BASE_MEJORAS}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.query(`USE \`${BASE_MEJORAS}\``);
    await root.query(fs.readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    if (!conLoNuevo) {
      await root.query(`DROP TABLE datito_archivos_fallidos;
        ALTER TABLE datito_fallidas ${COLUMNAS_DATITO_MEJORAS.map(columna => `DROP COLUMN ${columna}`).join(', ')};`);
    }
  };
  // Cada dataset con su propia área: el nombre del área es único (nombre_unique)
  const dataset = async (titulo) => {
    const [{ insertId: area }] = await root.query(`INSERT INTO ${enLaBase('areas')} (nombre) VALUES (?)`, [`Área de ${titulo}`]);
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('datasets')} (titulo, area_id, frecuencia_id, tema_principal_id, tipo_gestion) VALUES (?, ?, 6, 1, 'interna')`,
      [titulo, area]);
    return insertId;
  };
  // Lo que falló como lo guarda el código anterior, que no conoce las columnas nuevas
  const fallidaDeAntes = async (pregunta, motivo, datasetId = null) => {
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('datito_fallidas')} (creada_at, pregunta, motivo, dataset_id) VALUES ('2026-12-01 10:05:00', ?, ?, ?)`,
      [pregunta, motivo, datasetId]);
    return insertId;
  };
  // Lo que falló como lo guarda el código nuevo: con el archivo leído, lo buscado y la respuesta
  const fallidaNueva = async (datasetId) => {
    const [{ insertId }] = await root.query(
      `INSERT INTO ${enLaBase('datito_fallidas')} (creada_at, pregunta, motivo, dataset_id, archivo, formato, url, buscado, respuesta)
       VALUES ('2026-12-03 10:00:00', '¿Cuántas plazas inventadas hay?', 'no_sirvio', ?, 'Plazas inventadas 2026', 'CSV',
               'https://portal.test/plazas.csv', '["plazas"]', 'filas')`,
      [datasetId]);
    return insertId;
  };
  const archivoFallido = (recursoId, motivo, datasetId) => root.query(
    `INSERT INTO ${enLaBase('datito_archivos_fallidos')} (recurso_id, motivo, dataset_id, nombre, formato, url, veces, ultima_at)
     VALUES (?, ?, ?, 'Plazas inventadas 2026', 'CSV', 'https://portal.test/plazas.csv', 1, '2026-12-03 10:00:00')`,
    [recursoId, motivo, datasetId]);
  const fallidas = async () => {
    const [filas] = await root.query(
      `SELECT id, pregunta, dataset_id, archivo, formato, url, buscado, respuesta FROM ${enLaBase('datito_fallidas')} ORDER BY id`);
    return filas.map(fila => ({ ...fila }));
  };
  const contarEn = async (tabla) => {
    const [[{ total }]] = await root.query(`SELECT COUNT(*) AS total FROM ${enLaBase(tabla)}`);
    return Number(total);
  };
  const SIN_LO_NUEVO = Object.freeze({ archivo: null, formato: null, url: null, buscado: null, respuesta: null });
  // La misma estructura que schema.sql: las columnas, en su orden, y también las claves foráneas, los índices, el motor, las colaciones y
  // las columnas generadas, que las columnas no muestran
  const comoSchema = async () => {
    assert.deepEqual(await columnas(root, BASE_MEJORAS), await columnas(root, BASE_TEMPORAL));
    assert.deepEqual(await clavesAjenasDe(root, BASE_MEJORAS, TABLAS), await clavesAjenasDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await indicesDe(root, BASE_MEJORAS, TABLAS), await indicesDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await motoresDe(root, BASE_MEJORAS, TABLAS), await motoresDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await collationsDe(root, BASE_MEJORAS, TABLAS), await collationsDe(root, BASE_TEMPORAL, TABLAS));
    assert.deepEqual(await generadasDe(root, BASE_MEJORAS, TABLAS), await generadasDe(root, BASE_TEMPORAL, TABLAS));
  };
  const deMain = async () => (await columnas(root, BASE_TEMPORAL)).filter(c => !esDeLasMejorasDeDatito(c));

  after(async () => {
    await root?.query(`DROP DATABASE IF EXISTS \`${BASE_MEJORAS}\``);
  });

  it('se pega tal cual en phpMyAdmin: sin DELIMITER, USE, DROP, RENAME ni CHECK; la migración suma las cinco columnas y la tabla, y el rollback solo las saca', () => {
    assert.doesNotMatch(codigo(MIGRACION), /\b(DELIMITER|USE|DROP|RENAME|CHECK)\b/i);
    assert.doesNotMatch(codigo(ROLLBACK), /\b(DELIMITER|USE|DELETE|UPDATE|TRUNCATE|INSERT|RENAME)\b/i);
    // Los acentos de los comentarios llegan bien desde phpMyAdmin
    assert.match(codigo(MIGRACION), /^SET NAMES utf8mb4;/);
    assert.match(codigo(ROLLBACK), /^SET NAMES utf8mb4;/);
    const lista = sentencias(MIGRACION);
    assert.equal(lista.length, 3, lista.join('\n---\n'));
    assert.deepEqual(lista.slice(0, 2), [
      'SET NAMES utf8mb4',
      'ALTER TABLE datito_fallidas ADD COLUMN IF NOT EXISTS archivo varchar(255) DEFAULT NULL, ADD COLUMN IF NOT EXISTS formato varchar(20) DEFAULT NULL, '
        + 'ADD COLUMN IF NOT EXISTS url varchar(1000) DEFAULT NULL, ADD COLUMN IF NOT EXISTS buscado text DEFAULT NULL, '
        + 'ADD COLUMN IF NOT EXISTS respuesta varchar(20) DEFAULT NULL'
    ]);
    assert.match(lista[2], /^CREATE TABLE IF NOT EXISTS datito_archivos_fallidos \(/);
    // La tabla se borra antes que las columnas: si rollback-datito.sql ya se corrió, el ALTER falla pero la tabla ya no está
    assert.deepEqual(sentencias(ROLLBACK), [
      'SET NAMES utf8mb4',
      'DROP TABLE IF EXISTS datito_archivos_fallidos',
      `ALTER TABLE datito_fallidas ${COLUMNAS_DATITO_MEJORAS.map(columna => `DROP COLUMN IF EXISTS ${columna}`).join(', ')}`
    ]);
  });

  it('las cabeceras dicen la spec, qué suma, el orden, que es obligatoria, que se puede repetir y cómo se deshace; el rollback, qué se pierde y su orden', () => {
    assert.match(cabecera(MIGRACION), /docs\/superpowers\/specs\/2026-12-03-datito-mejoras-entrega-1-design\.md/);
    assert.match(cabecera(MIGRACION), /Solo agrega/);
    assert.match(cabecera(MIGRACION), /El código anterior no las lee/);
    for (const columna of COLUMNAS_DATITO_MEJORAS) assert.match(cabecera(MIGRACION), new RegExp(`\\b${columna} \\(`), columna);
    assert.match(cabecera(MIGRACION), /datito_archivos_fallidos:/);
    // Las claves de la respuesta y los motivos de la lectura, que son un contrato
    assert.match(cabecera(MIGRACION), /filas, sin_filas, dataset, sin_archivo, no_legible, no_esta, cuenta, sin_contexto o respaldo/);
    assert.match(cabecera(MIGRACION), /tamano, tiempo, formato, roto o host/);
    assert.match(cabecera(MIGRACION), /ORDEN: correr ANTES de subir el código nuevo, después de migracion-datito\.sql/);
    assert.match(cabecera(MIGRACION), /Es obligatoria/);
    // La limpieza de la tabla nueva es la de cada hora, no la de cada pedido
    assert.match(cabecera(MIGRACION), /la limpia a lo sumo una vez por hora/);
    assert.doesNotMatch(cabecera(MIGRACION), /en cada pedido/);
    assert.match(cabecera(MIGRACION), /Se puede volver a correr/);
    assert.match(cabecera(MIGRACION), /Para deshacer: rollback-mejoras-datito\.sql/);
    // Termina con la verificación, comentada: la migración se sigue pegando tal cual
    assert.match(sql(MIGRACION),
      /\n-- Para verificar, en la misma pestaña SQL: tiene que dar 8 filas[^\n]*\n--   SHOW TABLES LIKE 'datito%';\n-- [^\n]*\n--   SHOW COLUMNS FROM datito_fallidas WHERE Field IN \('archivo', 'formato', 'url', 'buscado', 'respuesta'\);\s*$/);
    assert.match(cabecera(ROLLBACK), /migracion-mejoras-datito\.sql/);
    assert.match(cabecera(ROLLBACK), /ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto/);
    // Lo que se pierde, dicho con su nombre, lo que queda y cómo conservarlo
    assert.match(cabecera(ROLLBACK), /se pierde lo guardado/);
    assert.match(cabecera(ROLLBACK), /Las preguntas de lo que falló quedan/);
    assert.match(cabecera(ROLLBACK), /exportar las dos tablas antes/);
    // Si también se deshace Datito entero, esto va antes: de la más nueva a la más vieja
    assert.match(cabecera(ROLLBACK), /antes que rollback-datito\.sql/);
    assert.match(cabecera(ROLLBACK), /Si rollback-datito\.sql ya se corrió/);
    assert.match(cabecera(ROLLBACK), /Se puede volver a correr/);
  });

  it('desde la estructura de main deja la de schema.sql y se puede repetir: lo que falló de antes queda, sin archivo, búsqueda ni respuesta', async () => {
    await crearBase({ conLoNuevo: false });
    assert.deepEqual(await columnas(root, BASE_MEJORAS), await deMain(), 'la base de partida no es la de main');
    const uno = await dataset('Dataset inventado uno');
    const deAntes = [await fallidaDeAntes('¿Cuántas plazas inventadas hay?', 'no_esta', uno), await fallidaDeAntes('¿Quién es Nadie?', 'sin_filas')];
    await root.query(sql(MIGRACION));
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.deepEqual(await fallidas(), [
      { id: deAntes[0], pregunta: '¿Cuántas plazas inventadas hay?', dataset_id: uno, ...SIN_LO_NUEVO },
      { id: deAntes[1], pregunta: '¿Quién es Nadie?', dataset_id: null, ...SIN_LO_NUEVO }
    ]);
    assert.equal(await contarEn('datito_archivos_fallidos'), 0);
    // Lo que guarda el código anterior, que no conoce las columnas, también entra
    const delCodigoAnterior = await fallidaDeAntes('¿Dónde hay ferias inventadas?', 'cuenta');
    assert.deepEqual((await fallidas()).at(-1), { id: delCodigoAnterior, pregunta: '¿Dónde hay ferias inventadas?', dataset_id: null, ...SIN_LO_NUEVO });
    // Con algo guardado en lo nuevo, otra corrida no lo toca
    const nueva = await fallidaNueva(uno);
    await archivoFallido('recurso-inventado', 'tamano', uno);
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.deepEqual((await fallidas()).at(-1), {
      id: nueva, pregunta: '¿Cuántas plazas inventadas hay?', dataset_id: uno, archivo: 'Plazas inventadas 2026', formato: 'CSV',
      url: 'https://portal.test/plazas.csv', buscado: '["plazas"]', respuesta: 'filas'
    });
    assert.equal(await contarEn('datito_archivos_fallidos'), 1);
  });

  it('el rollback se puede repetir: deja la estructura de main con lo que falló (sin lo nuevo), los usuarios y los datasets; la migración la recupera', async () => {
    await crearBase({ conLoNuevo: true });
    const uno = await dataset('Dataset inventado uno');
    const nueva = await fallidaNueva(uno);
    await archivoFallido('recurso-inventado', 'tamano', uno);
    await root.query(sql(ROLLBACK));
    await root.query(sql(ROLLBACK));
    assert.deepEqual(await columnas(root, BASE_MEJORAS), await deMain());
    // La pregunta de lo que falló queda; el archivo, lo buscado y la respuesta se pierden
    const [quedan] = await root.query(`SELECT id, pregunta, motivo, dataset_id FROM ${enLaBase('datito_fallidas')}`);
    assert.deepEqual(quedan.map(fila => ({ ...fila })), [{ id: nueva, pregunta: '¿Cuántas plazas inventadas hay?', motivo: 'no_sirvio', dataset_id: uno }]);
    assert.equal(await contarEn('datasets'), 1);
    // La migración vuelve a dejar exactamente la estructura de schema.sql, sin lo que se perdió
    await root.query(sql(MIGRACION));
    await comoSchema();
    assert.deepEqual(await fallidas(), [{ id: nueva, pregunta: '¿Cuántas plazas inventadas hay?', dataset_id: uno, ...SIN_LO_NUEVO }]);
    assert.equal(await contarEn('datito_archivos_fallidos'), 0);
  });

  // Un archivo fallido por recurso y motivo, que se suma con ON DUPLICATE KEY UPDATE; los valores por defecto; los tamaños (un nombre de
  // 255 caracteres de cuatro bytes, una URL de 1000 y lo buscado de más de 255); y borrar un dataset borra sus archivos fallidos y deja
  // lo que falló sin dataset, pero con su archivo. Con la estructura de schema.sql y con la de la migración
  for (const origen of ['schema.sql', 'la migración']) {
    it(`las claves, los valores por defecto, los tamaños y los borrados de la FK (${origen})`, async () => {
      await crearBase({ conLoNuevo: origen === 'schema.sql' });
      if (origen === 'la migración') await root.query(sql(MIGRACION));
      const uno = await dataset('Dataset inventado uno');
      const otro = await dataset('Dataset inventado dos');
      await archivoFallido('recurso-uno', 'tamano', uno);
      await assert.rejects(archivoFallido('recurso-uno', 'tamano', uno), { code: 'ER_DUP_ENTRY' });
      await root.query(
        `INSERT INTO ${enLaBase('datito_archivos_fallidos')} (recurso_id, motivo, dataset_id, veces, ultima_at) VALUES ('recurso-uno', 'tamano', ?, 1, '2026-12-03 11:00:00')
         ON DUPLICATE KEY UPDATE veces = veces + 1, ultima_at = VALUES(ultima_at)`, [uno]);
      // El mismo recurso con otro motivo es otra fila; sin dataset, también entra
      await archivoFallido('recurso-uno', 'tiempo', uno);
      await archivoFallido('recurso-dos', 'host', null);
      // Lo que no se dice queda por defecto: sin dataset, el nombre, el formato y la URL vacíos y una vez
      await root.query(
        `INSERT INTO ${enLaBase('datito_archivos_fallidos')} (recurso_id, motivo, ultima_at) VALUES ('recurso-tres', 'roto', '2026-12-03 12:00:00')`);
      const [filas] = await root.query(
        `SELECT recurso_id, motivo, dataset_id, nombre, formato, url, veces, DATE_FORMAT(ultima_at, '%Y-%m-%d %H:%i:%s') AS ultima_at
         FROM ${enLaBase('datito_archivos_fallidos')} ORDER BY recurso_id, motivo`);
      const fila = { nombre: 'Plazas inventadas 2026', formato: 'CSV', url: 'https://portal.test/plazas.csv' };
      assert.deepEqual(filas.map(f => ({ ...f })), [
        { recurso_id: 'recurso-dos', motivo: 'host', dataset_id: null, ...fila, veces: 1, ultima_at: '2026-12-03 10:00:00' },
        { recurso_id: 'recurso-tres', motivo: 'roto', dataset_id: null, nombre: '', formato: '', url: '', veces: 1, ultima_at: '2026-12-03 12:00:00' },
        { recurso_id: 'recurso-uno', motivo: 'tamano', dataset_id: uno, ...fila, veces: 2, ultima_at: '2026-12-03 11:00:00' },
        { recurso_id: 'recurso-uno', motivo: 'tiempo', dataset_id: uno, ...fila, veces: 1, ultima_at: '2026-12-03 10:00:00' }
      ]);
      // Un dataset que no existe no entra
      await assert.rejects(archivoFallido('recurso-cuatro', 'roto', otro + 1000), { code: 'ER_NO_REFERENCED_ROW_2' });

      // Los tamaños: si un tipo fuera más chico, el dato no entraría o quedaría cortado
      await root.query(
        `INSERT INTO ${enLaBase('datito_archivos_fallidos')} (recurso_id, motivo, dataset_id, nombre, formato, url, ultima_at) VALUES (?, ?, ?, ?, ?, ?, '2026-12-03 10:00:00')`,
        ['r'.repeat(64), 'm'.repeat(10), otro, '😀'.repeat(255), '😀'.repeat(20), `https://portal.test/${'u'.repeat(980)}`]);
      await root.query(
        `INSERT INTO ${enLaBase('datito_fallidas')} (creada_at, pregunta, motivo, dataset_id, archivo, formato, url, buscado, respuesta)
         VALUES ('2026-12-03 10:00:00', 'Inventada', 'sin_filas', ?, ?, ?, ?, ?, ?)`,
        [uno, '😀'.repeat(255), '😀'.repeat(20), `https://portal.test/${'u'.repeat(980)}`, JSON.stringify(['😀'.repeat(60), 'x'.repeat(5000)]), 'x'.repeat(20)]);
      const [[medidas]] = await root.query(
        `SELECT (SELECT CHAR_LENGTH(nombre) FROM ${enLaBase('datito_archivos_fallidos')} WHERE recurso_id = ?) AS nombre,
                (SELECT CHAR_LENGTH(formato) FROM ${enLaBase('datito_archivos_fallidos')} WHERE recurso_id = ?) AS formato,
                (SELECT CHAR_LENGTH(url) FROM ${enLaBase('datito_archivos_fallidos')} WHERE recurso_id = ?) AS url,
                (SELECT CHAR_LENGTH(archivo) FROM ${enLaBase('datito_fallidas')}) AS archivo,
                (SELECT CHAR_LENGTH(formato) FROM ${enLaBase('datito_fallidas')}) AS formato_leido,
                (SELECT CHAR_LENGTH(url) FROM ${enLaBase('datito_fallidas')}) AS url_leida,
                (SELECT CHAR_LENGTH(buscado) FROM ${enLaBase('datito_fallidas')}) AS buscado,
                (SELECT CHAR_LENGTH(respuesta) FROM ${enLaBase('datito_fallidas')}) AS respuesta`,
        ['r'.repeat(64), 'r'.repeat(64), 'r'.repeat(64)]);
      assert.deepEqual(Object.fromEntries(Object.entries(medidas).map(([clave, valor]) => [clave, Number(valor)])), {
        nombre: 255, formato: 20, url: 1000, archivo: 255, formato_leido: 20, url_leida: 1000,
        buscado: Array.from(JSON.stringify(['😀'.repeat(60), 'x'.repeat(5000)])).length, respuesta: 20
      });

      // Los borrados de las FK: el dataset se lleva sus archivos fallidos, y lo que falló queda sin dataset pero con su archivo
      await root.query(`DELETE FROM ${enLaBase('datasets')} WHERE id = ?`, [uno]);
      const [quedan] = await root.query(`SELECT recurso_id, motivo FROM ${enLaBase('datito_archivos_fallidos')} ORDER BY recurso_id, motivo`);
      assert.deepEqual(quedan.map(f => ({ ...f })), [
        { recurso_id: 'recurso-dos', motivo: 'host' },
        { recurso_id: 'recurso-tres', motivo: 'roto' },
        { recurso_id: 'r'.repeat(64), motivo: 'm'.repeat(10) }
      ]);
      const [[fallida]] = await root.query(`SELECT dataset_id, CHAR_LENGTH(archivo) AS archivo FROM ${enLaBase('datito_fallidas')}`);
      assert.deepEqual({ dataset_id: fallida.dataset_id, archivo: Number(fallida.archivo) }, { dataset_id: null, archivo: 255 });
    });
  }
});

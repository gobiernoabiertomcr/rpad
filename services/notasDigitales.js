// Motor de Notas Digitales: genera, numera, envía y reintenta los avisos, las reiteraciones y la nota de auditoría de los
// cambios pendientes.
// Spec: docs/superpowers/specs/2026-10-12-notas-digitales-design.md (secciones 5, 6.7, 7.4 y 8) y
// docs/superpowers/specs/2026-10-15-dias-habiles-licencias-auditoria-design.md (9 y 10, la nota de auditoría)
import pool from '../config/database.js';
import { sendEmail, listaDeCorreos, remitente } from './emailService.js';
import {
  construirNota, construirNotaDeAutorizacion, construirNotaDeAuditoria, construirAnexo, renderHtml, renderTexto,
  textoLeyendaAutorizacion, textoNumero
} from './notasDigitalesContenido.js';
import { renderPdf } from './notasDigitalesPdf.js';
import { renderAnexo } from './notasDigitalesAnexo.js';
import { fuentesDeLaNota, seguimientosDeLaNota, renderAnexoDeReiteracion, notasDgmitDelAviso } from './notasDigitalesSeguimiento.js';
import {
  hoyArgentina, ahoraArgentina, esFechaIso, periodoDe, periodoSiguiente, esMesDeReiteracion, sumarDias, formatoCorto, diasEntre
} from './notasDigitalesCalendario.js';
import {
  GESTIONES, VENTANA_DIAS, obtenerConfig, configuracionCompleta, seleccionarParaAviso, seleccionarParaReiteracion,
  aperturaDelProximoAviso, antecedentesDe, areasDe, fichasDe, conPedido, pendientesEnSuFecha, DIAS_PARA_REITERAR
} from './notasDigitalesDatos.js';
import { sumarMeses, tipoSugerido, vencimientoDelMes } from './fechasDatasetReglas.js';
import {
  firmaParaFecha, anticipoPorLicencia, autorizacionPendiente, registrarNotaDeAutorizacion, firmaTitularDe, autorizadoParaLicencia,
  autorizadoHabilitado, disponibilidadDelAutorizado, modoDelDia, primerDiaConNotas
} from './notasDigitalesFirmas.js';
import { licenciaEnFecha, proximaLicencia } from './licenciasService.js';
import { unirAusencias, visperaDeLaLicencia, diaDelAvisoEnSuFecha } from './licenciasReglas.js';
import { emailValido } from './usuariosReglas.js';
import {
  contextoDeCanal, seleccionarParaAuditoria, catalogosParaAuditoria, cambiosConCanal, notasDeAuditoriaDe, periodosSinAuditor,
  DIAS_PERIODOS_SIN_AUDITOR
} from './auditoriaService.js';
import { DIAS_HABILES_PARA_REITERAR_AUDITORIA, quienesAuditan } from './auditoriaReglas.js';
import { leerCalendario } from './feriadosDatos.js';
import { MENSAJE_CORRIDA_SIN_FERIADOS, MENSAJE_ESTADO_SIN_FERIADOS } from './feriadosReglas.js';
import {
  debeEsperarFirma, paso14, conLineaDeFirma, verificarNotaFirmada, mensajeDelRechazo, archivoDeLaNota, numeroDeLaNota,
  MENSAJE_FIRMADA_GUARDADA, MENSAJE_NOTA_YA_SALIO, MENSAJE_NOTA_YA_NO_ESPERA, esperaDeMas
} from './notasFirmaDigital.js';
import { notasParaFirmarTemplate } from './emailTemplates.js';

export const MAX_INTENTOS = 5;
const BLOQUEO = 'rpad_notas_digitales';

export class ErrorDeUso extends Error {}

// A un dataset adelantado ya le toca entrar en la reiteración ese día: su aviso anticipado se envió y pasaron DIAS_PARA_REITERAR días
// corridos desde su cuenta_desde (inclusive), las mismas condiciones que seleccionarParaReiteracion, que solo toma avisos
// enviados. No entra en el aviso en su fecha y lo informa la próxima reiteración, citando la nota anticipada (spec 2026-10-15, 7.6): en
// un mes que no toca, la del próximo que toca (spec 2026-11-03-reiteracion-bimestral, 7).
// Es permanente mientras el aviso siga enviado: así un dataset nunca sale el mismo día en un aviso y en una reiteración ni
// vuelve como aviso después de reiterado. Si el anticipado no salió (pendiente o fallido), la reiteración no lo tomaría y
// el dataset se quedaría sin nada: entra en el aviso en su fecha aunque los 20 días ya hayan pasado (spec 2026-10-15, 7.6).
// cumplioDiasParaReiterar es la prueba de fechas sola (la misma de seleccionarParaReiteracion): la comparten yaTocaReiterar y
// el aviso en su fecha, que guarda sin cuenta_desde al dataset que pasó la prueba sin haber tenido su anticipado enviado.
const cumplioDiasParaReiterar = (dataset, dia) => dataset.cuenta_desde <= sumarDias(dia, -DIAS_PARA_REITERAR);
const yaTocaReiterar = (dataset, dia) => dataset.aviso_estado === 'enviada' && cumplioDiasParaReiterar(dataset, dia);

// Ficha del anexo de cada dataset del aviso, en el orden de la tabla de la nota (spec 6.7). Las fechas, la frecuencia, el
// tipo de pedido, los meses y el pedido son los de la nota (los de la selección, spec 2026-10-17-fechas-datasets, 9 y 18): el
// anexo coincide con la tabla aunque el dataset cambie mientras se genera (la frecuencia con "(Acumulado)" sale de esos
// tres juntos), y nunca pasa al anexo una ficha sin vencimiento. datasets: los de prepararContenido, que ya traen su pedido.
const fichasDelAviso = async (datasets, fecha) => {
  const fichasPorId = await fichasDe(datasets.map(d => d.id), fecha);
  return datasets
    .filter(d => fichasPorId.has(d.id))
    .map(d => ({
      ...fichasPorId.get(d.id), ultima_actualizacion: d.ultima_actualizacion ?? null, vencimiento: d.vencimiento ?? null,
      frecuencia_nombre: d.frecuencia_nombre, meses: d.meses, datos_al: d.datos_al, tipo_pedido: d.tipo_pedido, pedido: d.pedido
    }))
    .filter(f => f.vencimiento);
};

// Los datasets de un aviso externo con su nota DGMIT del ciclo (nota_dgmit, o null), primero los que no la tienen: el orden de las tablas
// (construirNota), que siguen el anexo y lo que se guarda (spec 2026-12-21-pedido-con-nota-dgmit). Estable: en cada grupo, el que traían
const conSuNotaDgmit = async (datasets, fecha) => {
  const notas = await notasDgmitDelAviso(datasets, fecha);
  return datasets
    .map(d => ({ ...d, nota_dgmit: notas.get(d.id) ?? null }))
    .sort((a, b) => Number(a.nota_dgmit !== null) - Number(b.nota_dgmit !== null));
};

// Agrega a cada dataset lo que la nota muestra: antecedentes, contactos (externa) y, en los avisos externos, su nota DGMIT; en los avisos,
// las fichas del anexo.
// fecha: el día de la nota. Un dataset que no trae su pedido (uno armado a mano: los de la selección lo traen) lo calcula
// acá, una sola vez, con las fechas de la nota y su día: la tabla de la nota, el anexo y lo que se guarda en
// notas_digitales_datasets salen del mismo cálculo.
const prepararContenido = async ({ tipo, gestion, datasets, fecha }) => {
  // Antecedente de los emails anteriores, de todos los datasets: en los avisos va en una fila a todo el ancho y en
  // las reiteraciones, en la celda "Informado en" (spec 6.4)
  const antecedentes = await antecedentesDe(datasets.map(d => d.id));
  const completos = datasets.map(d => ({
    informado: null, reiteraciones: 0, ...(d.pedido === undefined ? conPedido({ tipo_gestion: gestion, ...d }, fecha) : d),
    antecedente: antecedentes.get(d.id) ?? null
  }));
  const conDatos = tipo === 'aviso' && gestion === 'externa' ? await conSuNotaDgmit(completos, fecha) : completos;
  const areas = gestion === 'externa' ? await areasDe([...new Set(datasets.map(d => d.area_id))]) : [];
  const fichas = tipo === 'aviso' ? await fichasDelAviso(conDatos, fecha) : [];
  return { datasets: conDatos, areas, fichas };
};

// El anexo tiene una hoja por dataset, como anuncia la nota: si a algún dataset le falta la ficha (o su vencimiento),
// el aviso no se genera en lugar de salir con un anexo incompleto
const validarFichas = ({ datasets, fichas = [] }) => {
  if (fichas.length !== datasets.length || fichas.some(f => !f.vencimiento)) {
    throw new Error(`El anexo del aviso necesita una ficha con vencimiento por cada dataset (${fichas.length} de ${datasets.length})`);
  }
  return fichas;
};

// ccAutorizado: el email de la persona autorizada, en las notas que comunican su autorización (spec 2026-10-15, 7.2).
// Va solo si es un email válido: uno mal cargado no puede hacer fallar el envío de la nota.
// La nota de auditoría va a sus propios destinatarios, con el CCO general (spec 2026-10-15, 10.1).
const destinatarios = (config, gestion, esPrueba, ccAutorizado = null, tipo = null) => {
  if (esPrueba) return { para: listaDeCorreos(config.casillas_prueba), cc: [], cco: [] };
  if (tipo === 'auditoria') {
    return { para: listaDeCorreos(config.para_auditoria), cc: listaDeCorreos(config.cc_auditoria), cco: listaDeCorreos(config.cco) };
  }
  // La nota de autorización no tiene gestión: va a los "Para" de las dos, sin repetir
  const para = gestion
    ? listaDeCorreos(config[`para_${gestion}`])
    : [...new Set(GESTIONES.flatMap(g => listaDeCorreos(config[`para_${g}`])))];
  const cc = gestion ? listaDeCorreos(config[`cc_${gestion}`]) : [];
  if (ccAutorizado && emailValido(ccAutorizado) && !cc.includes(ccAutorizado)) cc.push(ccAutorizado);
  return { para, cc, cco: listaDeCorreos(config.cco) };
};

// Imágenes de las firmas y del membrete con que se arma el PDF (se congelan en la nota al generarla)
const opcionesPdf = (config, firma) => ({
  firmaImagen: firma.titular.imagen, presentanteImagen: firma.presentante?.imagen ?? null,
  membreteImagen: config.membrete_imagen, membretePie: config.membrete_pie
});

// La firma del titular solo (la nota de autorización la firma él, aunque ya esté de licencia)
const soloTitular = (firma) => ({ ...firma, presentante: null, presentanteId: null, leyenda: null });

// Los nombres de quien genera la reiteración (usuarioId; null en el envío automático) y de quien la firma (el firmanteId de la firma;
// null con la firma de Correos), como los leerá fuentesDe después: usuarios.nombre_completo, o null. Solo consulta los ids que hay.
const nombresDeLaReiteracion = async ({ usuarioId, firmanteId }) => {
  const ids = [...new Set([usuarioId, firmanteId].filter(id => id != null).map(Number))];
  if (ids.length === 0) return { creado_por: null, firmante: null };
  const [filas] = await pool.query('SELECT id, nombre_completo FROM usuarios WHERE id IN (?)', [ids]);
  const nombre = (id) => (id == null ? null : filas.find(f => Number(f.id) === Number(id))?.nombre_completo ?? null);
  return { creado_por: nombre(usuarioId), firmante: nombre(firmanteId) };
};

// La reiteración que acompaña a su anexo (notaPropiaDe, notasDigitalesSeguimiento.js; spec 2026-10-24-reiteracion-en-su-anexo):
// enviada el día de la nota a la hora de la generación (momento: 'AAAA-MM-DD HH:MM:SS'), con sus destinatarios como se guardan
// (para y cc separados por coma; sin cc, la cadena vacía, como la lee fuentesDe) y los nombres de nombresDeLaReiteracion. numero: el
// de la nota, 'PRUEBA' o 'XX' (con anio null).
const reiteracionPropia = ({ numero, anio, gestion, fecha, momento, para, cc, nombres }) => ({
  numero, anio, gestion, enviada: `${fecha} ${momento.slice(11)}`, para: para.join(', '), cc: cc.join(', '), ...nombres
});

/**
 * Asigna el número, renderiza HTML, texto, PDF y (en los avisos y las reiteraciones) el anexo y deja la nota registrada como
 * pendiente. El anexo de la reiteración es el Seguimiento de cada dataset (spec 2026-10-20-requiere-nota-y-anexo-reiteracion, 2):
 * sus fuentes son las de preparado.fuentesPorId (las de ejemplo) o, sin ellas, las de la base, y cada hoja suma la propia
 * reiteración, enviada, con su número (spec 2026-10-24-reiteracion-en-su-anexo).
 * firma: la de firmaParaFecha (sin ella, la que corresponde a la fecha). rangoVencimientos: asunto de un aviso anticipado.
 * vispera: el primer párrafo de un aviso de la víspera de la licencia del firmante (avisoDelDia), o null.
 * autorizacion: { nombre, cargo, contratado, transitoria, email, desde, hasta } de la persona autorizada: en un aviso suma el
 * párrafo de autorización; con tipo 'autorizacion' es la nota de autorización (sin gestión ni datasets), que firma solo el titular.
 * En los dos casos va en CC.
 * auditoria: { nuevos, reiterados, catalogos } de la nota de auditoría (tipo 'auditoria', sin gestión ni datasets; spec
 * 2026-10-15, 10). Salvo en las pruebas, cada cambio queda en notas_digitales_cambios con su sección: cuenta como incluido
 * desde que la nota se genera (spec 9.3).
 * copiasParaFirmar: un Map de la corrida, con la firma digital prendida: suma la copia con la leyenda de esta nota, por su id (spec
 * 2026-11-04-firma-digital-leyenda, 2.3). Se guarda solo si la nota termina esperando.
 */
export const generarNota = async ({
  tipo, gestion, fecha, datasets, config, esPrueba = false, usuarioId = null, preparado = null,
  firma = null, rangoVencimientos = null, autorizacion = null, vispera = null, auditoria = null, copiasParaFirmar = null
}) => {
  const esAutorizacion = tipo === 'autorizacion';
  const esAuditoria = tipo === 'auditoria';
  const firmaDelDia = firma ?? (await firmaParaFecha(config, fecha)).firma;
  const firmaNota = esAutorizacion ? soloTitular(firmaDelDia) : firmaDelDia;
  const contenido = esAutorizacion || esAuditoria
    ? { datasets: [], areas: [], fichas: [] }
    : preparado ?? await prepararContenido({ tipo, gestion, datasets, fecha });
  const fichas = tipo === 'aviso' ? validarFichas(contenido) : null;
  // Las fuentes del Seguimiento de cada dataset de la reiteración y los nombres de quien la genera y quien la firma se leen antes de
  // abrir la transacción: la corrida ya tiene conexiones tomadas (el bloqueo) y fuentesDe hace sus consultas en paralelo. Si falla
  // (o le falta un dataset), la reiteración no se genera. Los Seguimientos se calculan adentro, ya con el número: cada hoja suma la
  // propia reiteración (spec 2026-10-24-reiteracion-en-su-anexo).
  const esReiteracion = tipo === 'reiteracion';
  const fuentes = esReiteracion ? await fuentesDeLaNota(contenido.datasets, contenido.fuentesPorId ?? null) : null;
  const nombres = esReiteracion ? await nombresDeLaReiteracion({ usuarioId, firmanteId: firmaNota.firmanteId }) : null;
  const { para, cc, cco } = destinatarios(config, gestion, esPrueba, autorizacion?.email ?? null, tipo);
  const conexion = await pool.getConnection();
  try {
    await conexion.beginTransaction();
    const anio = esPrueba ? null : Number(fecha.slice(0, 4));
    let numero = null;
    if (!esPrueba) {
      const [[fila]] = await conexion.query(
        'SELECT COALESCE(MAX(numero), 0) + 1 AS siguiente FROM notas_digitales WHERE anio = ? FOR UPDATE', [anio]
      );
      numero = Number(fila.siguiente);
    }
    let nota;
    if (esAutorizacion) {
      nota = construirNotaDeAutorizacion({ numero, anio, esPrueba, fecha, firma: firmaNota, autorizacion });
    } else if (esAuditoria) {
      nota = construirNotaDeAuditoria({ numero, anio, esPrueba, fecha, ...auditoria, firma: firmaNota, config });
    } else {
      nota = construirNota({
        tipo, gestion, numero, anio, esPrueba, fecha, datasets: contenido.datasets, areas: contenido.areas, config,
        firma: firmaNota, rangoVencimientos, autorizacion, vispera
      });
    }
    const pdf = await renderPdf(nota, opcionesPdf(config, firmaNota));
    // El anexo se renderiza antes del INSERT: si falla, no queda una nota numerada sin su anexo. El de la reiteración, ya con el
    // número de la nota en el pie, la hora de la generación y, en cada hoja, la propia reiteración (en la prueba, «PRUEBA»)
    let anexoPdf = null;
    if (fichas) {
      anexoPdf = await renderAnexo(construirAnexo({ numero, anio, esPrueba, fecha, fichas }));
    } else if (fuentes) {
      const momento = ahoraArgentina();
      const seguimientos = await seguimientosDeLaNota(contenido.datasets, fecha, fuentes, reiteracionPropia({
        numero: esPrueba ? 'PRUEBA' : numero, anio, gestion, fecha, momento, para, cc, nombres
      }));
      anexoPdf = await renderAnexoDeReiteracion({ seguimientos, fecha, numeroTexto: textoNumero({ numero, anio, esPrueba }), momento });
    }
    const [resultado] = await conexion.query(
      `INSERT INTO notas_digitales
         (numero, anio, tipo, gestion, periodo, fecha, es_prueba, asunto, para, cc, cco, html, texto, pdf, anexo_pdf, creado_por,
          firmante_id, presentada_por_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [numero, anio, tipo, gestion ?? null, tipo === 'reiteracion' ? periodoDe(fecha) : null, fecha, esPrueba ? 1 : 0,
        nota.asunto, para.join(', '), cc.join(', '), cco.join(', '), renderHtml(nota), renderTexto(nota), pdf, anexoPdf, usuarioId,
        firmaNota.firmanteId, firmaNota.presentanteId]
    );
    if (!esPrueba) {
      // Con cada dataset queda lo que pidió esta nota, tal como salió (spec 2026-10-17-fechas-datasets, 6 y 9). Sin pedido
      // (eventual), los tres en NULL; sin período (edición, relevamiento), las fechas en NULL y el texto.
      for (const d of contenido.datasets) {
        await conexion.query(
          `INSERT INTO notas_digitales_datasets
             (nota_id, dataset_id, seccion, vencimiento, cuenta_desde, datos_desde, datos_hasta, datos_solicitados)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [resultado.insertId, d.id, d.vencimiento < fecha ? 'vencido' : 'proximo', d.vencimiento, d.cuenta_desde ?? null,
            d.pedido?.desde ?? null, d.pedido?.hasta ?? null, d.pedido?.texto ?? null]
        );
      }
      for (const [seccion, cambios] of [['nuevo', auditoria?.nuevos ?? []], ['reiterado', auditoria?.reiterados ?? []]]) {
        for (const cambio of cambios) {
          await conexion.query(
            'INSERT INTO notas_digitales_cambios (nota_id, cambio_id, seccion) VALUES (?, ?, ?)', [resultado.insertId, cambio.id, seccion]
          );
        }
      }
    }
    await conexion.commit();
    // Después del commit y en su propio try: si la copia no se puede armar, la nota espera sin ella y sale igual
    if (copiasParaFirmar) {
      try {
        copiasParaFirmar.set(resultado.insertId, await renderPdf(nota, { ...opcionesPdf(config, firmaNota), leyendaFirmaDigital: true }));
      } catch (error) {
        console.error('No se pudo armar la copia para firmar de una nota digital:', error.stack);
      }
    }
    return resultado.insertId;
  } catch (error) {
    await conexion.rollback().catch(() => {});
    throw error;
  } finally {
    conexion.release();
  }
};

// Envía el contenido guardado de la nota (un reintento manda exactamente lo mismo). Con firma digital, la copia firmada en lugar del
// pdf, con el mismo nombre, y la línea que lo dice en el email, armada acá y sin guardarla: `html` sigue como se generó y el Word no
// cambia (spec 2026-11-03-notas-firma-digital, 4.7 y 4.8). Salga o no, deja de esperar: ya no le toca a nadie firmarla, y se borra la copia con
// la leyenda: una nota que sale sin firmar no guarda una hoja que dice «firmado» (spec 2026-11-04-firma-digital-leyenda, 2.3)
export const enviarNota = async (id) => {
  const [[nota]] = await pool.query(
    `SELECT id, numero, anio, es_prueba, asunto, para, cc, cco, html, texto, pdf, anexo_pdf, estado, pdf_firmado, firmado_por
     FROM notas_digitales WHERE id = ?`, [id]
  );
  if (!nota) throw new ErrorDeUso(`No existe la nota ${id}`);
  if (nota.estado === 'enviada') return { success: true, yaEnviada: true };

  // La nota y su anexo (spec 6.7; el de la reiteración, spec 2026-10-20-requiere-nota-y-anexo-reiteracion, 2.2): los dos PDF
  // guardados al generarla, que nunca se regeneran. Las notas sin anexo (autorización, auditoría y las reiteraciones anteriores al
  // anexo de seguimiento) van con la nota sola
  const sufijo = nota.es_prueba ? 'PRUEBA' : `${nota.numero}-${String(nota.anio).slice(-2)}`;
  const adjuntos = [{ filename: `Nota-Digital-${sufijo}.pdf`, content: nota.pdf_firmado ?? nota.pdf, contentType: 'application/pdf' }];
  if (nota.anexo_pdf) adjuntos.push({ filename: `Anexo-Nota-Digital-${sufijo}.pdf`, content: nota.anexo_pdf, contentType: 'application/pdf' });
  const cuerpo = nota.pdf_firmado ? conLineaDeFirma(nota, nota.firmado_por) : nota;
  const resultado = await sendEmail({
    from: remitente(),
    replyTo: process.env.SMTP_USER,
    to: nota.para,
    cc: nota.cc,
    bcc: nota.cco,
    subject: nota.asunto,
    html: cuerpo.html,
    text: cuerpo.texto,
    attachments: adjuntos
  });

  if (resultado.success) {
    await pool.query(
      `UPDATE notas_digitales SET estado = 'enviada', intentos = intentos + 1, enviada_at = NOW(), espera_firma = 0, pdf_para_firmar = NULL,
         message_id = ?, respuesta_smtp = ?, ultimo_error = NULL WHERE id = ?`,
      [resultado.messageId ?? null, String(resultado.response ?? '').slice(0, 500), id]
    );
  } else {
    await pool.query(
      "UPDATE notas_digitales SET estado = 'fallida', intentos = intentos + 1, espera_firma = 0, pdf_para_firmar = NULL, ultimo_error = ? WHERE id = ?",
      [resultado.error, id]
    );
  }
  return resultado;
};

// Ejecuta fn con el bloqueo `nombre` tomado (de entrada, el de Notas Digitales). El bloqueo vive en la base (vale para
// todos los procesos de Passenger) y pertenece a la conexión que lo pidió, así que se mantiene una conexión
// dedicada hasta liberarlo. Si está ocupado, devuelve { ocupado: true } sin ejecutar fn; si no, { ocupado: false, resultado }.
// Exportada para la corrida de los recordatorios de la agenda de Mi espacio (services/miEspacioEventosCorrida.js), que usa
// su propio nombre: dos corridas con nombres distintos no se frenan entre sí (la de las 8:30 de los recordatorios no deja
// sin Notas Digitales a la de las 8:15). Con el nombre de siempre, todo es como antes, también el aviso de la consola.
export const conBloqueo = async (fn, nombre = BLOQUEO) => {
  const conexion = await pool.getConnection();
  let descartar = false;
  try {
    const [[{ bloqueo }]] = await conexion.query('SELECT GET_LOCK(?, 0) AS bloqueo', [nombre]);
    // GET_LOCK devuelve 1 si lo tomó, 0 si está ocupado y NULL ante un error
    if (Number(bloqueo) !== 1) return { ocupado: true };
    try {
      return { ocupado: false, resultado: await fn() };
    } finally {
      try {
        await conexion.query('SELECT RELEASE_LOCK(?)', [nombre]);
      } catch (error) {
        // No tapa el resultado ni el error de fn. Sin RELEASE_LOCK la conexión se cierra:
        // al terminar la sesión la base libera el bloqueo igual.
        const cual = nombre === BLOQUEO ? 'de Notas Digitales' : nombre;
        console.error(`⚠️ No se pudo liberar el bloqueo ${cual}:`, error.message);
        descartar = true;
      }
    }
  } finally {
    if (descartar) conexion.destroy();
    else conexion.release();
  }
};

// Lo que hace falta saber, en un pedido, para decidir si una nota que espera se puede soltar a mano (puedeReintentarLaQueEspera)
export const condicionesParaSoltar = async ({ hoy = hoyArgentina(), ahora = ahoraArgentina(), calendario = null } = {}) => {
  const [config, conElCalendario] = await Promise.all([obtenerConfig(), calendario ?? leerCalendario()]);
  return { hoy, ahora, envioActivo: Boolean(config.envio_activo), diaHabil: conElCalendario.esDiaHabil(hoy) };
};

// Reintento manual de una nota: comparte el bloqueo con la corrida diaria para no enviar dos veces la misma nota
export const reintentarNota = async (id) => {
  const corrida = await conBloqueo(() => enviarNota(id));
  if (corrida.ocupado) {
    return { success: false, enCurso: true, error: 'Hay una corrida de Notas Digitales en curso; reintentá en unos minutos' };
  }
  return corrida.resultado;
};

// =====================================================
// La firma digital (spec 2026-11-03-notas-firma-digital, 4)
// =====================================================
// Quién firma una nota generada: quien la presenta (la persona autorizada, durante la licencia del titular) o, si no, el titular. Con
// { id, nombre, email } si está activa, con un email válido y sin licencia ese día; si no, null: nadie la va a firmar y sale como siempre
// (la firma de Correos sin titular elegido, una autorización tardía con el titular ya de licencia)
const quienFirmaLaNota = async (id, hoy) => {
  const [[fila]] = await pool.query(
    `SELECT u.id, u.nombre_completo AS nombre, u.email, u.activo,
            EXISTS (SELECT 1 FROM usuarios_licencias l WHERE l.usuario_id = u.id AND l.anulada = 0 AND l.desde <= ? AND l.hasta >= ?) AS de_licencia
     FROM notas_digitales n JOIN usuarios u ON u.id = COALESCE(n.presentada_por_id, n.firmante_id)
     WHERE n.id = ?`,
    [hoy, hoy, id]
  );
  if (!fila || !fila.activo || Number(fila.de_licencia) === 1 || !emailValido(fila.email)) return null;
  return { id: fila.id, nombre: fila.nombre, email: fila.email };
};

// El mail a quien firma, con todas sus notas de esta corrida adjuntas (spec, 4.4): uno por persona. Un error no frena nada: la nota sigue
// esperando y queda en la última corrida, con un texto fijo (el de nodemailer puede traer la dirección)
const avisarLasQueEsperan = async (resumen, hoy) => {
  if (resumen.para_firmar.length === 0) return;
  const porPersona = new Map();
  for (const id of resumen.para_firmar) {
    try {
      const persona = await quienFirmaLaNota(id, hoy);
      if (persona === null) throw new Error('Ya no hay quién firme esta nota');
      const [[nota]] = await pool.query('SELECT id, numero, anio, tipo, gestion, pdf, pdf_para_firmar FROM notas_digitales WHERE id = ?', [id]);
      if (!porPersona.has(persona.id)) porPersona.set(persona.id, { persona, notas: [] });
      porPersona.get(persona.id).notas.push(nota);
    } catch (error) {
      anotarError(resumen, { tipo: 'para-firmar', id }, error);
    }
  }
  for (const { persona, notas } of porPersona.values()) {
    try {
      const { subject, html, text } = notasParaFirmarTemplate({ nombre: persona.nombre, notas });
      const resultado = await sendEmail({
        from: remitente(), replyTo: process.env.SMTP_USER, to: [persona.email], subject, html, text,
        attachments: notas.map(n => ({ filename: archivoDeLaNota(n), content: n.pdf_para_firmar ?? n.pdf, contentType: 'application/pdf' }))
      });
      if (!resultado.success) throw new Error('No se pudo enviar el mail con las notas para firmar');
    } catch (error) {
      anotarError(resumen, { tipo: 'para-firmar' }, error);
    }
  }
};

/**
 * A las 14:00 sale lo que quede (spec, 4.9): las que esperan, con la copia firmada si se guardó y no se envió y, si no, con la imagen, y
 * las firmadas que fallaron. Solo a partir de esa hora (la ruta manual de los recordatorios se puede llamar antes), en un día hábil, con
 * el envío automático activo y la configuración completa, como la corrida: si no, esperan y las toma la corrida de la mañana. Bajo el mismo
 * candado: como alguien puede estar enviando justo antes de esa hora (el SMTP tarda), lo intenta unas veces antes de darlo por ocupado, y
 * entonces las toma la corrida de la mañana. Da { ejecutado, ocupado, enviadas, fallidas, errores }; los errores van con un id y un texto,
 * como en la corrida.
 */
const INTENTOS_DEL_CANDADO = 6;
const ESPERA_DEL_CANDADO_MS = 5000;
export const enviarLasQueEsperanFirma = async ({
  hoy = hoyArgentina(), ahora = ahoraArgentina(), calendario, intentos = INTENTOS_DEL_CANDADO, esperaMs = ESPERA_DEL_CANDADO_MS
}) => {
  const resumen = { ejecutado: false, ocupado: false, enviadas: 0, fallidas: 0, errores: [] };
  if (!paso14(ahora)) return resumen;
  const config = await obtenerConfig();
  if (!config.envio_activo || !calendario.esDiaHabil(hoy)) return resumen;
  if (configuracionCompleta(config, await firmaTitularDe(config)).length > 0) return resumen;
  const CUALES = `estado IN ('pendiente', 'fallida') AND es_prueba = 0 AND intentos < ? AND (espera_firma = 1 OR pdf_firmado IS NOT NULL)`;
  // Sin nada para enviar no se toma el candado: con el interruptor apagado, las 14:00 son las de siempre
  const [hay] = await pool.query(`SELECT 1 FROM notas_digitales WHERE ${CUALES} LIMIT 1`, [MAX_INTENTOS]);
  if (hay.length === 0) return resumen;
  const enviarTodas = async () => {
    resumen.ejecutado = true;
    const [filas] = await pool.query(`SELECT id FROM notas_digitales WHERE ${CUALES} ORDER BY id`, [MAX_INTENTOS]);
    for (const { id } of filas) {
      try {
        const resultado = await enviarNota(id);
        if (resultado.success) resumen.enviadas++;
        else resumen.fallidas++;
      } catch (error) {
        console.error(`❌ Notas Digitales, las que esperaban la firma (nota ${id}):`, error?.stack ?? error);
        resumen.errores.push({ id, mensaje: String(error?.message ?? error) });
      }
    }
  };
  for (let intento = 1; intento <= intentos; intento++) {
    const corrida = await conBloqueo(enviarTodas);
    resumen.ocupado = corrida.ocupado === true;
    if (!resumen.ocupado) break;
    if (intento < intentos) await new Promise(resolver => setTimeout(resolver, esperaMs));
  }
  return resumen;
};

// Las notas que se pueden nombrar cuando se sube un PDF que no es el de esa fila: las de los últimos días y las que esperan, más cortas
// que lo subido (si no, no pueden ser su comienzo). Cada una, con lo que se pudo firmar: la copia con la leyenda mientras espera; salida firmada,
// esa copia ya no está, y queda lo firmado (el mismo archivo subido a otra fila); si no, su pdf
const DIAS_DE_LAS_OTRAS_NOTAS = 31;
const otrasNotasPara = async (id, largo, hoy) => {
  const [filas] = await pool.query(
    `SELECT numero, anio, pdf, pdf_para_firmar, pdf_firmado FROM notas_digitales
     WHERE id <> ? AND es_prueba = 0 AND LENGTH(COALESCE(pdf_para_firmar, pdf_firmado, pdf)) <= ? AND (espera_firma = 1 OR fecha >= ?)`,
    [id, largo, sumarDias(hoy, -DIAS_DE_LAS_OTRAS_NOTAS)]
  );
  return filas.map(({ numero, anio, pdf, pdf_para_firmar: copia, pdf_firmado: firmada }) => ({ numero, anio, pdf: copia ?? firmada ?? pdf }));
};

// Una nota que ya no espera, según salió o no (una firmada cuyo email falló no salió: la reintentan el Libro y la corrida)
const mensajeDeLaQueYaNoEspera = (nota) => (nota?.estado === 'enviada' ? MENSAJE_NOTA_YA_SALIO : MENSAJE_NOTA_YA_NO_ESPERA);
const estadoDeLaNota = async (id) => (await pool.query('SELECT estado FROM notas_digitales WHERE id = ?', [id]))[0][0];

/**
 * Un PDF subido a la fila de una nota (spec, 4.5). Con soloVerificar, no escribe nada: lo que dice es lo que dirá al confirmar. Si no,
 * guarda la copia firmada, bajo el candado (así no se cruza con la corrida o las 14:00), y no envía.
 * Da { status, ok, mensaje, data }; con otra corrida en curso, { ocupado: true }. status: 404 (no es una nota real o no existe), 409 (ya
 * no espera), 400 (el PDF no sirve), 200.
 */
export const subirNotaFirmada = async ({ id, archivo, usuarioId, soloVerificar = false, hoy = hoyArgentina(), ahora = ahoraArgentina() }) => {
  const [[nota]] = await pool.query(
    'SELECT id, numero, anio, pdf, pdf_para_firmar, espera_firma, estado FROM notas_digitales WHERE id = ? AND es_prueba = 0', [id]
  );
  if (!nota) return { status: 404, ok: false, mensaje: 'Nota no encontrada' };
  if (!nota.espera_firma || nota.estado !== 'pendiente') return { status: 409, ok: false, mensaje: mensajeDeLaQueYaNoEspera(nota) };
  // Se firma la copia con la leyenda; una nota que espera sin ella (generada antes de esa entrega, o si no se pudo armar), su pdf
  const conLeyenda = nota.pdf_para_firmar !== null;
  const queSeFirma = { ...nota, pdf: nota.pdf_para_firmar ?? nota.pdf };
  const verificacion = verificarNotaFirmada(archivo, queSeFirma, await otrasNotasPara(id, archivo.length, hoy), ahora);
  if (verificacion.resultado !== 'firmada') return { status: 400, ok: false, mensaje: mensajeDelRechazo(verificacion, nota) };
  const data = {
    numero: nota.numero, anio: nota.anio, numero_texto: numeroDeLaNota(nota), archivo: archivoDeLaNota(nota),
    firmado_por: verificacion.firmado_por, firmado_at: verificacion.firmado_at, guardada: !soloVerificar, con_leyenda: conLeyenda,
    certificado: verificacion.certificado
  };
  if (soloVerificar) return { status: 200, ok: true, mensaje: '', data };
  const corrida = await conBloqueo(async () => {
    // Con execute, el PDF viaja en binario: en un error, err.sql no lo trae en hexadecimal (va a la consola), y no ocupa el doble
    const [resultado] = await pool.execute(
      `UPDATE notas_digitales SET pdf_firmado = ?, firmado_por = ?, firmado_at = ?, firma_subida_por = ?
       WHERE id = ? AND espera_firma = 1 AND estado = 'pendiente'`,
      [archivo, verificacion.firmado_por, verificacion.firmado_at, usuarioId, id]
    );
    return resultado.affectedRows === 1
      ? { status: 200, ok: true, mensaje: MENSAJE_FIRMADA_GUARDADA, data }
      : { status: 409, ok: false, mensaje: mensajeDeLaQueYaNoEspera(await estadoDeLaNota(id)) };
  });
  return corrida.ocupado ? { ocupado: true } : corrida.resultado;
};

/**
 * «Enviar las N firmadas» (spec, 4.5): de los ids que mostraba la pantalla, las que siguen esperando y tienen su copia firmada. Da
 * { resultados: [{ nota_id, numero_texto, ok, mensaje }] }; con otra corrida en curso, { ocupado: true }. Un id que ya no cumple no da resultado.
 */
export const enviarNotasFirmadas = async ({ ids }) => {
  const corrida = await conBloqueo(async () => {
    const [notas] = await pool.query(
      `SELECT id, numero, anio FROM notas_digitales
       WHERE id IN (?) AND es_prueba = 0 AND espera_firma = 1 AND estado = 'pendiente' AND pdf_firmado IS NOT NULL ORDER BY id`,
      [ids]
    );
    const resultados = [];
    for (const nota of notas) {
      const numero = numeroDeLaNota(nota);
      let salio = false;
      try {
        salio = (await enviarNota(nota.id)).success === true;
      } catch (error) {
        console.error(`❌ Notas Digitales, enviar la firmada (nota ${nota.id}):`, error?.stack ?? error);
      }
      resultados.push({
        nota_id: nota.id, numero_texto: numero, ok: salio,
        mensaje: salio
          ? `Nota Digital N° ${numero}: enviada, firmada digitalmente.`
          : `Nota Digital N° ${numero}: quedó firmada, pero el email no salió. Se vuelve a intentar en la próxima corrida.`
      });
    }
    return { resultados };
  });
  return corrida.ocupado ? { ocupado: true } : corrida.resultado;
};

// Lo que dice Correos → Estado de las que esperan (spec, 6): sin los bytes ni direcciones
const notasParaFirmar = async () => {
  const [filas] = await pool.query(
    `SELECT n.id, n.numero, n.anio, n.tipo, n.gestion, DATE_FORMAT(n.fecha, '%Y-%m-%d') AS fecha, n.firmado_por,
            DATE_FORMAT(n.firmado_at, '%Y-%m-%d %H:%i') AS firmado_at, u.nombre_completo AS firma_nombre
     FROM notas_digitales n LEFT JOIN usuarios u ON u.id = COALESCE(n.presentada_por_id, n.firmante_id)
     WHERE n.espera_firma = 1 AND n.estado = 'pendiente' AND n.es_prueba = 0 ORDER BY n.id DESC`
  );
  return filas;
};

// Las que ya tendrían que haber salido (spec, 6): la corrida de las 14:00 dejó de ser una más, y si no corre, nadie se enteraría. No se
// nombra a nadie. Un día no hábil no salen por regla, así que es una advertencia
const alertaDeLasAtrasadas = (notas, { envioActivo, diaHabil }) => {
  const una = notas.length === 1;
  const sujeto = una ? 'Hay 1 nota que sigue esperando la firma' : `Hay ${notas.length} notas que siguen esperando la firma`;
  const tipo = 'para-firmar-atrasada';
  if (!envioActivo) return { tipo, nivel: 'error', mensaje: `${sujeto} y el envío automático está apagado: ${una ? 'no sale' : 'no salen'} hasta que se active.` };
  if (!diaHabil) return { tipo, nivel: 'advertencia', mensaje: `${sujeto} y hoy no es día hábil: ${una ? 'sale' : 'salen'} en la próxima corrida de la mañana.` };
  return {
    tipo, nivel: 'error',
    mensaje: `${sujeto} y ya pasaron las 14:00: revisá la Tarea Cron de /api/cron/cambios-pendientes. ${una ? 'Sale' : 'Salen'} en la próxima corrida de la mañana, o con «Reintentar» en el Libro.`
  };
};

const textoDeLaAlertaDeFirma = (notas) => {
  const firmadas = notas.filter(nota => nota.firmado_por).length;
  const faltan = notas.length - firmadas;
  const cuantasFirmadas = firmadas === 1 ? '1 nota firmada' : `${firmadas} notas firmadas`;
  if (faltan === 0) return `Hay ${cuantasFirmadas} sin enviar. ${firmadas === 1 ? 'Sale sola' : 'Salen solas'} a las 14:00.`;
  const cuantasFaltan = faltan === 1 ? '1 nota' : `${faltan} notas`;
  return `Hay ${cuantasFaltan} para firmar${firmadas ? ` y ${cuantasFirmadas} sin enviar` : ''}. Las que no se suban antes de las 14:00 salen con la imagen de la firma.`;
};

// =====================================================
// Corrida diaria
// =====================================================
const LARGO_RESULTADO = 1000;

// 'aviso interna', 'reintento (nota 12)'...
const pasoDe = ({ tipo, gestion, id }) => `${tipo}${gestion ? ` ${gestion}` : ''}${id ? ` (nota ${id})` : ''}`;
const describirError = (error) => `${pasoDe(error)}: ${error.mensaje}`;

// Un paso que falla queda en el resumen (y en el log del servidor) y la corrida sigue con los demás
const anotarError = (resumen, contexto, error) => {
  // Solo la pila: los errores de mysql2 traen la consulta entera, con el PDF de la nota
  console.error(`❌ Notas Digitales, ${pasoDe(contexto)}:`, error?.stack ?? error);
  resumen.errores.push({ ...contexto, mensaje: String(error?.message ?? error) });
};

// Texto legible para el Estado: el motivo por el que no corrió, o lo enviado y los errores
const textoResultado = (resumen) => {
  const base = resumen.motivo
    ?? `${resumen.enviadas} enviada(s), ${resumen.fallidas} fallida(s)${resumen.para_firmar?.length ? `, ${resumen.para_firmar.length} para firmar` : ''}`;
  const licencia = resumen.licencia ? `. ${resumen.licencia}` : '';
  const errores = resumen.errores.length
    ? `. ${resumen.errores.length} error(es): ${resumen.errores.map(describirError).join('; ')}`
    : '';
  return `${base}${licencia}${errores}`.slice(0, LARGO_RESULTADO);
};

// Registro de la última corrida en la configuración. Si el UPDATE falla se informa en el log y la corrida
// sigue: el registro no puede tapar su resultado. updated_at = updated_at: no es un cambio de configuración.
// asignaciones es texto fijo de este módulo; los valores van como parámetros.
const registrarCorrida = async (asignaciones, parametros) => {
  try {
    await pool.query(`UPDATE notas_digitales_config SET ${asignaciones}, updated_at = updated_at WHERE id = 1`, parametros);
  } catch (error) {
    console.error('⚠️ No se pudo registrar la corrida de Notas Digitales:', error.message);
  }
};

const registrarInicio = (hoy) => registrarCorrida(
  `ultima_corrida_fecha = ?, ultima_corrida_inicio = ?, ultima_corrida_fin = NULL, ultima_corrida_resultado = NULL,
   ultima_corrida_con_errores = 0`,
  [esFechaIso(hoy) ? hoy : null, ahoraArgentina()]
);

const registrarFin = (resumen) => registrarCorrida(
  'ultima_corrida_fin = ?, ultima_corrida_resultado = ?, ultima_corrida_con_errores = ?',
  [ahoraArgentina(), textoResultado(resumen), resumen.errores.length ? 1 : 0]
);

// Suma un error de otro paso de la corrida de las 8:15, que va después de las Notas Digitales (la foto del año), a la última
// corrida que muestra Correos > Estado: el texto va después de lo que ya dice, separado por « · », el total no pasa de
// LARGO_RESULTADO y la corrida queda con errores. Como el resto del registro, si el UPDATE falla lo informa en el log y no tira.
export const anotarEnLaUltimaCorrida = (texto) => registrarCorrida(
  `ultima_corrida_resultado = LEFT(CONCAT_WS(' · ', ultima_corrida_resultado, ?), ${LARGO_RESULTADO}), ultima_corrida_con_errores = 1`,
  [String(texto)]
);

// Datos de la persona autorizada para el párrafo o la nota de autorización (spec 2026-10-15, 7.2); contratado y transitoria:
// personal contratado o de planta transitoria, que el texto presenta cada uno con su frase
const datosDeAutorizacion = ({ licencia, autorizado }) => ({
  nombre: autorizado.nombre, cargo: autorizado.cargo, contratado: Boolean(autorizado.contratado),
  transitoria: Boolean(autorizado.transitoria), email: autorizado.email, desde: licencia.desde, hasta: licencia.hasta
});

// Lo que dice el resumen de una corrida en un día de licencia del firmante sin autorizado (spec 2026-10-15, 7.3)
const textoSinAutorizado = (licencia) =>
  `Licencia del firmante del ${formatoCorto(licencia.desde)} al ${formatoCorto(licencia.hasta)} sin autorizado: no se generan notas`;

// Datasets del aviso de hoy. En la víspera de una licencia del firmante (anticipo), la selección mira hasta el último día
// hábil de la licencia y cada dataset que hoy no habría entrado guarda su fecha normal de aviso (cuenta_desde): el primer
// día hábil desde que su mes entra en la ventana (spec 2026-10-15, 7.3), con el calendario de la corrida (spec
// 2026-10-27-feriados-en-notas, 3)
const prepararAviso = async (gestion, hoy, anticipo, calendario) => {
  if (!anticipo) return seleccionarParaAviso(gestion, hoy);
  const normales = new Set((await seleccionarParaAviso(gestion, hoy)).map(d => d.id));
  return (await seleccionarParaAviso(gestion, hoy, anticipo.hasta)).map(d => (normales.has(d.id)
    ? d
    : { ...d, cuenta_desde: calendario.proximoDiaHabil(sumarDias(d.apertura_mes, -VENTANA_DIAS[gestion])) }));
};

// El orden de los datasets en un aviso: por vencimiento y por título, como la selección; el id desempata
const porVencimientoYTitulo = (a, b) =>
  a.vencimiento.localeCompare(b.vencimiento) || a.titulo.localeCompare(b.titulo, 'es') || a.id - b.id;

// Lo que decide cómo sale el día, solo lectura, en el orden de la corrida: la firma de la fecha (modo, firma y licencia del
// firmante) y, salvo en un día sin autorizado (en que no se genera ninguna nota), la autorización todavía no comunicada
// (pendiente, y sus datos en autorizacion) y el anticipo de la víspera de una licencia (solo con el titular firmando).
// calendario: el de quien llama (la corrida, o la vista previa), que va a autorizacionPendiente y a anticipoPorLicencia y vuelve
// en el contexto, así lo que sigue (avisoDelDia) cuenta los días hábiles con el mismo, sin volver a leer la tabla. Es obligatorio:
// un olvido tira (si no, autorizacionPendiente y anticipoPorLicencia leerían la tabla de nuevo, en silencio).
const contextoDelDia = async (config, fecha, calendario) => {
  if (!calendario) throw new TypeError('contextoDelDia necesita el calendario');
  const { modo, firma, licencia } = await firmaParaFecha(config, fecha);
  if (modo === 'sin_autorizado') return { modo, firma, licencia, calendario };
  const pendiente = await autorizacionPendiente(config, fecha, calendario);
  const autorizacion = pendiente ? datosDeAutorizacion(pendiente) : null;
  const anticipo = modo === 'titular' ? await anticipoPorLicencia(config, fecha, calendario) : null;
  return { modo, firma, licencia, pendiente, autorizacion, anticipo, calendario };
};

/**
 * El aviso de una gestión en una fecha, solo lectura (sin notas, sin escrituras, sin resumen): lo arma la corrida y también
 * las vistas previas. modo, licencia y anticipo son los de contextoDelDia; autorizacion, los datos de la autorización a
 * comunicar (la corrida pasa null si la licencia cambió mientras se generaba). Devuelve:
 * - datasets: la selección del día (prepararAviso: en la víspera de una licencia del firmante, con lo anticipado y su
 *   cuenta_desde) y, con persona autorizada (modo 'autorizado', licencia del titular), lo adelantado en la víspera que hoy
 *   toca o ya tocó y todavía no salió (spec 2026-10-15, 7.6), ordenado por vencimiento y título. El que entra con los 20 días
 *   ya cumplidos (solo puede ser uno con el aviso anticipado sin enviar, 7.6) se guarda sin cuenta_desde: con la del
 *   anticipado, la reiteración de esta misma corrida lo tomaría también;
 * - rangoVencimientos: { desde, hasta } de los vencimientos, para el asunto de un aviso con datasets anticipados (spec 7.3).
 *   Solo el de la víspera (con anticipo): el aviso en su fecha no lo lleva aunque sus datasets traen cuenta_desde (salvo el
 *   recuperado, con los 20 días cumplidos, que va con null): su asunto lleva el mes de la nota;
 * - autorizacion: la que comunica este aviso (solo la víspera, o sea con anticipo), si no null;
 * - vispera: el primer párrafo de un aviso de la víspera con algún adelantado (spec 2026-12-05-parrafo-de-la-vispera, 3):
 *   { version, desde, hasta } con las fechas de la licencia. 'preaviso' si el aviso comunica la autorización y todo lo que trae
 *   vuelve a salir en su fecha (cada dataset es adelantado y la persona autorizada tiene un día para presentarlo,
 *   diaDelAvisoEnSuFecha con sus ausencias de hoy); 'pedido' en cualquier otro caso, también si falla la consulta de sus
 *   ausencias (la versión que pide: el aviso sale igual y el error va en errorEnSuFecha). Sin anticipo o sin adelantados, null;
 * - errorEnSuFecha: el error de buscar lo que sale en su fecha, o null. Si falla, datasets es la selección normal del día:
 *   lo adelantado sale en la corrida siguiente. En la víspera, también el de leer las ausencias de la persona autorizada para
 *   elegir el primer párrafo: ahí datasets es lo de la víspera y el aviso sale igual, con el pedido.
 * calendario: el de quien llama (la corrida se lo pasa siempre); sin él, se lee (leerCalendario). Con él se cuentan el
 * cuenta_desde de lo anticipado, los días libres de la persona autorizada y el día del aviso en su fecha (spec
 * 2026-10-27-feriados-en-notas, 3).
 */
export const avisoDelDia = async ({ gestion, fecha, modo, licencia = null, anticipo = null, autorizacion = null, calendario }) => {
  const conElCalendario = calendario ?? await leerCalendario();
  let datasets = await prepararAviso(gestion, fecha, anticipo, conElCalendario);
  let errorEnSuFecha = null;
  if (modo === 'autorizado') {
    try {
      // Las licencias de la persona autorizada durante la del titular
      const ausencias = (await disponibilidadDelAutorizado(licencia, { calendario: conElCalendario }))?.ausencias ?? [];
      const enSuFecha = (await pendientesEnSuFecha(gestion, fecha, licencia, ausencias, conElCalendario))
        .filter(d => d.dia_en_su_fecha <= fecha && !yaTocaReiterar(d, fecha))
        .map(d => (cumplioDiasParaReiterar(d, fecha) ? { ...d, cuenta_desde: null } : d));
      if (enSuFecha.length) datasets = [...datasets, ...enSuFecha].sort(porVencimientoYTitulo);
    } catch (error) {
      errorEnSuFecha = error;
    }
  }
  const rangoVencimientos = anticipo && datasets.some(d => d.cuenta_desde)
    ? { desde: datasets[0].vencimiento, hasta: datasets.at(-1).vencimiento }
    : null;
  const autorizacionDelAviso = anticipo ? autorizacion : null;
  let vispera = null;
  if (rangoVencimientos) {
    let preaviso = false;
    if (autorizacionDelAviso && datasets.every(d => d.cuenta_desde)) {
      try {
        const ausencias = (await disponibilidadDelAutorizado(anticipo.licencia, { calendario: conElCalendario }))?.ausencias;
        preaviso = Boolean(ausencias) && datasets.every(d => diaDelAvisoEnSuFecha({
          cuentaDesde: d.cuenta_desde, licencia: anticipo.licencia, ausencias, calendario: conElCalendario
        }) !== null);
      } catch (error) {
        errorEnSuFecha = error;
      }
    }
    vispera = { version: preaviso ? 'preaviso' : 'pedido', desde: anticipo.licencia.desde, hasta: anticipo.licencia.hasta };
  }
  return { datasets, rangoVencimientos, autorizacion: autorizacionDelAviso, vispera, errorEnSuFecha };
};

// ¿Ya se generó la nota de auditoría (no de prueba) de esta fecha? Una sola por día (Decisiones del plan 12)
const hayNotaDeAuditoria = async (fecha) => {
  const [[fila]] = await pool.query(
    "SELECT COUNT(*) AS cantidad FROM notas_digitales WHERE tipo = 'auditoria' AND es_prueba = 0 AND fecha = ?", [fecha]
  );
  return Number(fila.cantidad) > 0;
};

// Los pasos de una corrida (spec 8.1): reintentos, avisos, reiteraciones y la nota de auditoría de los cambios pendientes
// (spec 2026-10-15, 9.3). Cada reintento, cada aviso, cada reiteración y la nota de auditoría van aislados.
// calendario: el de la corrida (spec 2026-10-27-feriados-en-notas, 3), con el que se cuentan todos los días hábiles: la puerta
// del día, la víspera y el anticipo, el aviso en su fecha y el canal de la nota de auditoría.
const correrPasos = async (resumen, hoy, usuarioId, calendario, ahora) => {
  // Con una fecha en otro formato las consultas no seleccionarían nada, en silencio: se registra como error
  if (!esFechaIso(hoy)) {
    resumen.motivo = 'Fecha de corrida inválida';
    anotarError(resumen, { tipo: 'fecha' }, new Error(`"${hoy}" no es una fecha AAAA-MM-DD`));
    return;
  }
  const config = await obtenerConfig();
  if (!config.envio_activo) {
    resumen.motivo = 'Envío automático desactivado';
    return;
  }
  const faltan = configuracionCompleta(config, await firmaTitularDe(config));
  if (faltan.length) {
    resumen.motivo = `Configuración incompleta: ${faltan.join(', ')}`;
    return;
  }
  if (!calendario.esDiaHabil(hoy)) {
    resumen.motivo = 'Día no hábil';
    return;
  }
  resumen.ejecutado = true;
  // Las copias con la leyenda de las notas que genera esta corrida, por id: con la firma digital apagada no se arma ninguna
  const copiasParaFirmar = config.firma_digital_activa ? new Map() : null;

  // Envía una nota ya generada; una excepción (no un envío fallido) queda como error del paso
  const enviar = async (id, contexto) => {
    try {
      const resultado = await enviarNota(id);
      if (resultado.success) resumen.enviadas++;
      else resumen.fallidas++;
    } catch (error) {
      anotarError(resumen, { ...contexto, id }, error);
    }
  };

  // Una nota recién generada, con la firma digital prendida, espera que la suban firmada (spec 2026-11-03-notas-firma-digital, 4.1), si hay
  // quién la firme y todavía no son las 14:00. Si se corta entre generar y marcar, queda como una pendiente común y sale al otro día. Si
  // no se puede saber quién firma, se anota y sale: la firma digital no frena una nota
  const enviarOEsperar = async (id, contexto) => {
    if (config.firma_digital_activa) {
      try {
        const quienFirma = await quienFirmaLaNota(id, hoy);
        if (debeEsperarFirma({ activa: config.firma_digital_activa, ahora, quienFirma })) {
          // Con execute, la copia viaja en binario y no ocupa el doble. Si falla, cae en el catch: se anota y la nota sale
          await pool.execute('UPDATE notas_digitales SET espera_firma = 1, pdf_para_firmar = ? WHERE id = ?', [copiasParaFirmar?.get(id) ?? null, id]);
          resumen.para_firmar.push(id);
          return;
        }
      } catch (error) {
        anotarError(resumen, { ...contexto, id }, error);
      }
    }
    await enviar(id, contexto);
  };

  // 1. Reintentos de notas pendientes o fallidas. Una que espera la firma, de hoy, no: sale al subirla o a las 14:00. Una de un día
  // anterior (no se pudo mandar a las 14:00) sí: nunca queda colgada (spec, 4.10)
  let pendientes = [];
  try {
    [pendientes] = await pool.query(
      `SELECT id FROM notas_digitales
       WHERE estado IN ('pendiente', 'fallida') AND es_prueba = 0 AND intentos < ? AND NOT (espera_firma = 1 AND fecha = ?) ORDER BY id`,
      [MAX_INTENTOS, hoy]
    );
  } catch (error) {
    anotarError(resumen, { tipo: 'reintento' }, error);
  }
  for (const { id } of pendientes) await enviar(id, { tipo: 'reintento' });

  const delDia = await contextoDelDia(config, hoy, calendario);
  let { modo, firma, licencia } = delDia;
  // Licencia del firmante sin autorizado: ese día no se genera ninguna nota (spec 2026-10-15, 7.3). Los reintentos de
  // arriba siguen: su contenido ya está congelado.
  if (modo === 'sin_autorizado') {
    resumen.licencia = textoSinAutorizado(licencia);
    return;
  }

  // La autorización todavía no comunicada (spec 7.2) va en los avisos de la víspera, aunque ese día la persona autorizada
  // esté de licencia; si no hay avisos, o se dio más tarde, sale una nota de autorización firmada por el titular
  const { pendiente, autorizacion, anticipo } = delDia;
  let autorizacionComunicada = false;
  let autorizacionDesactualizada = false;
  // Registra en la licencia la nota que comunicó la autorización. Si la licencia cambió mientras se generaba (otra
  // persona, otras fechas o anulada), la nota dice otra cosa: no se registra, se informa y la corrida siguiente trabaja
  // con los datos nuevos. Un error al registrar se informa y no frena el envío de la nota, que ya está generada.
  const registrarAutorizacion = async (id) => {
    try {
      if (await registrarNotaDeAutorizacion(pendiente.licencia, id)) {
        autorizacionComunicada = true;
      } else if (!autorizacionComunicada && !autorizacionDesactualizada) {
        autorizacionDesactualizada = true;
        anotarError(resumen, { tipo: 'autorizacion', id }, new Error(
          'La licencia del firmante cambió mientras se generaba la nota: no queda como nota de autorización y la corrida siguiente usa los datos nuevos'
        ));
      }
    } catch (error) {
      anotarError(resumen, { tipo: 'autorizacion', id }, error);
    }
  };
  const generarAutorizacion = async () => {
    let id;
    try {
      id = await generarNota({ tipo: 'autorizacion', gestion: null, fecha: hoy, datasets: [], config, usuarioId, firma, autorizacion, copiasParaFirmar });
      resumen.generadas.push({ id, tipo: 'autorizacion', gestion: null, datasets: 0 });
    } catch (error) {
      anotarError(resumen, { tipo: 'autorizacion' }, error);
      return;
    }
    await registrarAutorizacion(id);
    await enviarOEsperar(id, { tipo: 'autorizacion' });
  };

  // En la víspera de una licencia del firmante, el aviso suma lo que se habría avisado durante la licencia
  if (anticipo) {
    resumen.licencia = `Víspera de la licencia del firmante: avisos anticipados hasta el ${formatoCorto(anticipo.hasta)} más la ventana${autorizacion ? `, con la autorización a ${autorizacion.nombre}` : ''}`;
  } else if (pendiente) {
    // Autorización tardía o cambiada: primero la nota de autorización; sin ella, ese día no salen las demás (spec 7.2)
    await generarAutorizacion();
    if (!autorizacionComunicada) return;
    ({ modo, firma, licencia } = await firmaParaFecha(config, hoy));
    // Si justo ahora la persona autorizada dejó de cumplir las condiciones, el día es sin autorizado (spec 6.3 y 7.3)
    if (modo === 'sin_autorizado') {
      resumen.licencia = textoSinAutorizado(licencia);
      return;
    }
  }
  if (modo === 'autorizado' && !firma.leyenda) {
    anotarError(resumen, { tipo: 'autorizacion' }, new Error('Falta la nota de autorización de la licencia del firmante'));
    return;
  }

  // 2. Avisos: si falla el de una gestión, igual se intenta el de la otra
  let avisoConAutorizacion = false;
  for (const gestion of GESTIONES) {
    let id;
    let conAutorizacion = null;
    try {
      // En la víspera, el aviso comunica la autorización todavía pendiente (si la licencia no cambió en esta corrida).
      // Con persona autorizada, lo que se adelantó en la víspera sale también en su fecha, presentado por ella; si buscarlo
      // falla, se informa y el aviso del día sale con la selección normal (avisoDelDia).
      const aviso = await avisoDelDia({
        gestion, fecha: hoy, modo, licencia, anticipo, autorizacion: autorizacionDesactualizada ? null : autorizacion, calendario
      });
      if (aviso.errorEnSuFecha) anotarError(resumen, { tipo: 'aviso', gestion }, aviso.errorEnSuFecha);
      const { datasets, rangoVencimientos, vispera } = aviso;
      conAutorizacion = aviso.autorizacion;
      if (!datasets.length) continue;
      id = await generarNota({
        tipo: 'aviso', gestion, fecha: hoy, datasets, config, usuarioId, firma, rangoVencimientos, autorizacion: conAutorizacion, vispera,
        copiasParaFirmar
      });
      resumen.generadas.push({ id, tipo: 'aviso', gestion, datasets: datasets.length });
    } catch (error) {
      anotarError(resumen, { tipo: 'aviso', gestion }, error);
      continue;
    }
    if (conAutorizacion) {
      avisoConAutorizacion = true;
      await registrarAutorizacion(id);
    }
    await enviarOEsperar(id, { tipo: 'aviso', gestion });
  }

  // Víspera sin avisos que lleven la autorización: sale igual, en su nota (spec 7.2). Si un aviso la llevó pero no quedó
  // registrada en la licencia, la corrida siguiente genera la nota de autorización (autorización tardía).
  if (anticipo && autorizacion && !avisoConAutorizacion) await generarAutorizacion();

  // 3. Reiteraciones: una evaluación por mes y gestión, solo en los meses que tocan (spec 2026-11-03-reiteracion-bimestral, 3). En un mes
  // que no toca no se escribe la marca, que sigue diciendo el último mes evaluado (3.2)
  const periodo = periodoDe(hoy);
  for (const gestion of esMesDeReiteracion(periodo) ? GESTIONES : []) {
    if (config[`reiteracion_evaluada_${gestion}`] === periodo) continue;
    try {
      const [[existente]] = await pool.query(
        "SELECT COUNT(*) AS cantidad FROM notas_digitales WHERE tipo = 'reiteracion' AND gestion = ? AND periodo = ? AND es_prueba = 0",
        [gestion, periodo]
      );
      if (Number(existente.cantidad) === 0) {
        const datasets = await seleccionarParaReiteracion(gestion, hoy);
        if (datasets.length) {
          // Si la generación lanza una excepción se sale al catch sin marcar el mes: se reintenta en la próxima corrida
          const id = await generarNota({ tipo: 'reiteracion', gestion, fecha: hoy, datasets, config, usuarioId, firma, copiasParaFirmar });
          resumen.generadas.push({ id, tipo: 'reiteracion', gestion, datasets: datasets.length });
          await enviarOEsperar(id, { tipo: 'reiteracion', gestion });
        }
      }
      // Generada (aunque el envío haya fallado) o sin datasets: el mes queda evaluado.
      // El nombre de columna sale de GESTIONES, una lista fija del código
      await pool.query(`UPDATE notas_digitales_config SET reiteracion_evaluada_${gestion} = ? WHERE id = 1`, [periodo]);
    } catch (error) {
      anotarError(resumen, { tipo: 'reiteracion', gestion }, error);
    }
  }

  // 4. Nota de auditoría de los cambios pendientes (spec 2026-10-15-dias-habiles-licencias-auditoria, 9.3 y 10): una sola
  // por día (Decisiones del plan 12), con la firma del día. Si hoy no hay quién firme (licencia sin autorizado) o la nota
  // de autorización no se pudo generar, la corrida ya terminó arriba, como para las demás notas. Los cambios que entran
  // son los del canal nota, que ya exige el envío activo, la configuración completa y un Para de auditoría (spec 9.1):
  // sin eso siguen por recordatorio y esta nota no se genera. El canal, con el calendario de la corrida.
  try {
    if (!(await hayNotaDeAuditoria(hoy))) {
      const { nuevos, reiterados } = await seleccionarParaAuditoria(hoy, await contextoDeCanal(hoy, config, calendario));
      if (nuevos.length || reiterados.length) {
        const id = await generarNota({
          tipo: 'auditoria', gestion: null, fecha: hoy, datasets: [], config, usuarioId, firma,
          auditoria: { nuevos, reiterados, catalogos: await catalogosParaAuditoria() }, copiasParaFirmar
        });
        resumen.generadas.push({ id, tipo: 'auditoria', gestion: null, datasets: 0, cambios: nuevos.length + reiterados.length });
        await enviarOEsperar(id, { tipo: 'auditoria' });
      }
    }
  } catch (error) {
    anotarError(resumen, { tipo: 'auditoria' }, error);
  }
};

/**
 * La corrida de las Notas Digitales de hoy. calendario: el de la corrida de las 8:15, que lee los feriados una sola vez y lo
 * pasa a todos sus pasos (spec 2026-10-27-feriados-en-notas, 1 y 2); sin él, se lee acá (leerCalendario). El resumen dice con
 * cuál contó los días hábiles (calendario: 'tabla' o 'fijos'). Si la tabla no se pudo leer (calendario.error, nunca por el
 * origen: un test puede pasar CALENDARIO_FIJO sin que sea un error), la corrida sigue con los 9 fijos y lo anota como un error
 * antes de tomar el bloqueo: así queda también con el envío apagado o un día no hábil, lo escribe registrarFin en la última
 * corrida y, si la corrida termina «ocupada», queda solo en lo que devuelve (y en la consola).
 */
export const ejecutarNotasDigitales = async ({ hoy = hoyArgentina(), usuarioId = null, calendario, ahora = ahoraArgentina() } = {}) => {
  const conElCalendario = calendario ?? await leerCalendario();
  const resumen = {
    fecha: hoy, calendario: conElCalendario.origen, ejecutado: false, motivo: null, licencia: null, generadas: [], enviadas: 0,
    fallidas: 0, para_firmar: [], errores: []
  };
  if (conElCalendario.error !== null) anotarError(resumen, { tipo: 'feriados' }, new Error(MENSAJE_CORRIDA_SIN_FERIADOS));
  // Con el bloqueo ocupado no se registra nada: la corrida que lo tiene es la que registra
  const corrida = await conBloqueo(async () => {
    await registrarInicio(hoy);
    try {
      await correrPasos(resumen, hoy, usuarioId, conElCalendario, ahora);
    } catch (error) {
      // Lo que falla fuera de los pasos aislados (por ejemplo, leer la configuración)
      anotarError(resumen, { tipo: 'corrida' }, error);
    }
    // También si la corrida cortó antes de terminar: lo que ya quedó esperando, le llega a quien firma
    await avisarLasQueEsperan(resumen, hoy).catch(error => anotarError(resumen, { tipo: 'para-firmar' }, error));
    await registrarFin(resumen);
    return resumen;
  });
  return corrida.ocupado ? { ...resumen, motivo: 'Otra corrida en curso' } : corrida.resultado;
};

// Datos de ejemplo para la vista previa y las pruebas cuando hoy no hay datasets para esa nota.
// El aviso solo informa datasets a vencer (spec 5.2): su ejemplo no tiene el vencido. El a vencer lleva antecedente de
// emails anteriores: en el aviso sale en su fila a todo el ancho y en la reiteración, en "Informado en".
// Los datasets de ejemplo traen también los campos de la ficha del anexo (spec 6.7), con el área de ejemplo.
// Vencen a fin de mes (R1) y traen Datos al, el tipo de pedido sugerido para su gestión y el pedido del día, como los
// reales (spec 2026-10-17-fechas-datasets, 9): el a vencer, el fin del mes en que caen los 30 días o, si así queda fuera
// de la ventana del aviso de su gestión (los 40 días de la externa), el fin del mes anterior a ese; el vencido, el fin del
// mes pasado. Sus datos llegan al corte del ciclo anterior, como los de un dataset que se actualizó a tiempo.
// En la externa, el a vencer requiere nota DGMIT y el vencido no (spec 2026-10-20-requiere-nota-y-anexo-reiteracion, 1.5: así la
// reiteración de ejemplo muestra los dos valores); en la interna, sin el dato, como los reales.
export const ejemplo = (tipo, gestion, hoy) => {
  const area = {
    id: 0, nombre: 'Área de ejemplo', area_superior: 'Secretaría de ejemplo', email_principal: 'area@ejemplo.gov.ar',
    email_secundario: null, telefono_area: '297 400-0000', celular_area: null, nombre_contacto: 'Persona de contacto',
    telefono_contacto: null, email_contacto: null
  };
  const { id: areaId, nombre: areaNombre, ...contactoDelArea } = area;
  const informado = tipo === 'reiteracion' ? { numero: 1, anio: Number(hoy.slice(0, 4)), fecha: sumarDias(hoy, -30) } : null;
  const meses = 12;
  const comun = {
    url_dataset: 'https://datos.comodoro.gov.ar', area_id: areaId, area_nombre: areaNombre,
    frecuencia_nombre: 'Anualmente', meses, tipo_pedido: tipoSugerido(gestion, meses), informado,
    descripcion: 'Descripción de ejemplo del conjunto de datos: qué información reúne, de dónde proviene y para qué sirve. En una nota real, acá va la descripción cargada en el registro del dataset.',
    observaciones: null, que_se_solicita: null, tipo_gestion: gestion,
    tema_principal: 'Tema de ejemplo', tema_secundario: null, formatos: 'CSV', ...contactoDelArea
  };
  const fechas = (vencimiento) => ({ vencimiento, datos_al: sumarMeses(vencimiento, -1 - meses) });
  // (el fin del mes anterior está a más de 9 días: nunca pasa de hoy; y a lo sumo a 32, adentro de las dos ventanas)
  let aVencer = vencimientoDelMes(sumarDias(hoy, 30));
  while (diasEntre(hoy, aVencer) > VENTANA_DIAS[gestion]) aVencer = sumarMeses(aVencer, -1);
  const requiereNota = (valor) => (gestion === 'externa' ? valor : null);
  const proximo = conPedido({
    ...comun, id: 0, titulo: 'Dataset de ejemplo próximo a vencer', ultima_actualizacion: sumarDias(hoy, -335),
    ...fechas(aVencer), requiere_nota: requiereNota(1), reiteraciones: 0,
    antecedente: { cantidad: 3, primera: sumarDias(hoy, -90), ultima: sumarDias(hoy, -30) }
  }, hoy);
  const vencido = conPedido({
    ...comun, id: -1, titulo: 'Dataset de ejemplo vencido', ultima_actualizacion: sumarDias(hoy, -380), ...fechas(sumarMeses(hoy, -1)),
    requiere_nota: requiereNota(0), reiteraciones: 1, antecedente: null
  }, hoy);
  return {
    datasets: tipo === 'aviso' ? [proximo] : [proximo, vencido],
    areas: [area],
    // El anexo del aviso: la ficha del dataset a vencer (el aviso no lleva vencidos)
    fichas: tipo === 'aviso' ? [proximo] : []
  };
};

// Las fuentes del Seguimiento de los datasets de ejemplo, en memoria (spec 2026-10-20-requiere-nota-y-anexo-reiteracion, 2.5): el
// anexo de una reiteración de ejemplo, en la vista previa y la prueba, dibuja la hoja de cada uno. fuentesDe (seguimientoDatos.js)
// no sirve: descarta los ids de ejemplo (0 y -1) y no están en la base. Mismo formato que devuelve fuentesDe, Map<id, Fuentes>:
// el dataset con su ficha (la de ejemplo(): área, frecuencia, fechas, tipo de pedido, Requiere nota DGMIT) y sin ningún movimiento
// (ni alta, cambios, historial, emails, notas, auditorías ni notas DGMIT), como un dataset del que todavía no hay registro.
// fecha: el día de la nota, el mismo con el que se calcula el Seguimiento; hoy no interviene, porque los ejemplos ya traen sus
// fechas armadas con ella.
export const fuentesDeEjemplo = (datasets, fecha) => {
  const catalogos = { areas: {}, frecuencias: {}, temas: {}, formatos: {} };
  return new Map(datasets.map(d => [d.id, {
    dataset: {
      id: d.id, titulo: d.titulo, area: d.area_nombre, area_superior: d.area_superior ?? null, area_id: d.area_id,
      tipo_gestion: d.tipo_gestion, requiere_nota: d.requiere_nota ?? null, frecuencia: d.frecuencia_nombre, meses: d.meses,
      proxima: d.vencimiento, datos_al: d.datos_al ?? null, ultima: d.ultima_actualizacion ?? null, tipo_pedido: d.tipo_pedido ?? null,
      url_dataset: d.url_dataset ?? null, activo: true, alta: null
    },
    altasSinDataset: [], cambios: [], historial: [], emails: [], notas: [], auditorias: [], notasDgmit: [], catalogos
  }]));
};

// Ejemplo de la nota de auditoría para la vista previa y la prueba cuando hoy no hay cambios para pedir (spec 10.4):
// una actualización y un alta nuevas, y una baja ya solicitada. La actualización es un registro de actualización de un
// anual (spec 2026-10-17-fechas-datasets, 9): venció a fin del mes pasado, llegaron los datos al corte y la próxima es
// dentro de un año, a fin de mes. hoy: el día de la nota. calendario: el de la vista previa o la prueba (spec
// 2026-10-27-feriados-en-notas, 4): con él se cuentan los días hábiles de las fechas y la columna «Días hábiles pendiente» de cada
// cambio (dias_habiles_pendiente, como los que trae seleccionarParaAuditoria: sin él, la nota los contaría con los 9 fijos)
const ejemploAuditoria = (hoy, calendario) => {
  const conDias = (cambio) => ({ ...cambio, dias_habiles_pendiente: calendario.diasHabilesTranscurridos(cambio.fecha_propuesta, hoy) });
  const comun = {
    usuario_nombre: 'Persona de ejemplo', usuario_cargo: 'Cargo de ejemplo',
    fecha_propuesta: calendario.diaHabilAnterior(calendario.diaHabilAnterior(hoy))
  };
  const vencio = sumarMeses(hoy, -1);
  return {
    nuevos: [
      {
        ...comun, id: 0, tipo_cambio: 'editar', dataset_titulo: 'Dataset de ejemplo',
        datos_anteriores: { ultima_actualizacion: sumarDias(hoy, -380), datos_al: sumarMeses(vencio, -13), proxima_actualizacion: vencio },
        datos_nuevos: {
          ultima_actualizacion: comun.fecha_propuesta, datos_al: sumarMeses(vencio, -1),
          recibido_el: calendario.diaHabilAnterior(comun.fecha_propuesta), proxima_actualizacion: sumarMeses(vencio, 12), notas: null,
          registro_actualizacion: true
        }
      },
      {
        ...comun, id: -1, tipo_cambio: 'crear', dataset_titulo: null, datos_anteriores: null,
        datos_nuevos: {
          titulo: 'Dataset nuevo de ejemplo', descripcion: 'Descripción de ejemplo del conjunto de datos propuesto.',
          tipo_gestion: 'interna', url_dataset: 'https://datos.comodoro.gov.ar/dataset/nuevo'
        }
      }
    ].map(conDias),
    reiterados: [{
      ...comun, id: -2, tipo_cambio: 'eliminar', dataset_titulo: 'Dataset de ejemplo a dar de baja', fecha_propuesta: sumarDias(hoy, -14),
      datos_nuevos: { eliminado: true }, datos_anteriores: { titulo: 'Dataset de ejemplo a dar de baja', tipo_gestion: 'externa' },
      solicitado: { numero: 1, anio: Number(hoy.slice(0, 4)), fecha: calendario.diaHabilAnterior(sumarDias(hoy, -6)), reiteraciones: 0 }
    }].map(conDias),
    catalogos: { areas: {}, frecuencias: {}, temas: {}, formatos: {} }
  };
};

// Lo que llevaría la nota de auditoría ese día (spec 9.3) o, si no lleva nada, el ejemplo. calendario: el de la vista previa o la
// prueba, para el canal y la selección de ese día (contextoDeCanal no vuelve a leer la tabla) y para el ejemplo
const contenidoDeAuditoriaParaMostrar = async (config, fecha, calendario) => {
  const { nuevos, reiterados } = await seleccionarParaAuditoria(fecha, await contextoDeCanal(fecha, config, calendario));
  if (nuevos.length || reiterados.length) return { nuevos, reiterados, catalogos: await catalogosParaAuditoria(), ejemplo: false };
  return { ...ejemploAuditoria(fecha, calendario), ejemplo: true };
};

const MOTIVO_DIA_NO_HABIL = 'día no hábil';
const MOTIVO_SIN_AUTORIZADO = 'licencia del firmante sin persona autorizada';
const MOTIVO_AUTORIZADO_DE_LICENCIA = 'la persona autorizada está de licencia';

// Por qué hoy no se generan notas (hoy no es el primer día con notas): no es hábil con el calendario, o el firmante titular está
// de licencia sin una persona autorizada que pueda presentarlas (porque ella está de licencia, o por otra cosa)
const motivoDeHoy = async (config, hoy, calendario) => {
  if (!calendario.esDiaHabil(hoy)) return MOTIVO_DIA_NO_HABIL;
  const { licencia } = await modoDelDia(config, hoy);
  return licencia?.autorizado_id && await licenciaEnFecha(licencia.autorizado_id, hoy)
    ? MOTIVO_AUTORIZADO_DE_LICENCIA
    : MOTIVO_SIN_AUTORIZADO;
};

/**
 * El día que muestran la vista previa y la prueba: el de la próxima corrida que genera notas (spec 2026-10-15, 7.7), el primer
 * día con notas desde hoy (primerDiaConNotas, con el calendario: spec 2026-10-27-feriados-en-notas, 4). Un día hábil no genera
 * notas si el firmante titular está de licencia sin una persona autorizada que pueda presentarlas (sin ninguna, o con licencia
 * propia ese día). Se busca hasta 366 días después de hoy; sin ninguno, hoy.
 * Devuelve { fecha, motivo }. motivo: null si la fecha es hoy; si no, por qué hoy no se generan notas ('día no hábil', 'la
 * persona autorizada está de licencia' o 'licencia del firmante sin persona autorizada'). Solo lee. calendario: el de quien
 * llama; sin él, se lee (leerCalendario).
 */
export const fechaDeVistaPrevia = async (config, hoy, calendario) => {
  const conElCalendario = calendario ?? await leerCalendario();
  const fecha = await primerDiaConNotas(config, hoy, conElCalendario);
  if (fecha === null || fecha === hoy) return { fecha: hoy, motivo: null };
  return { fecha, motivo: await motivoDeHoy(config, hoy, conElCalendario) };
};

// La firma de la vista previa. Si la autorización de la persona autorizada todavía no se comunicó (autorización tardía o
// cambiada, spec 2026-10-15, 7.2), la corrida genera primero la nota de autorización y la leyenda la cita: acá esa nota no
// existe ni se genera, y la leyenda dice "Nota Digital N° XX".
const firmaDeVistaPrevia = ({ modo, firma, licencia, pendiente }) => {
  if (modo !== 'autorizado' || firma.leyenda || !pendiente) return firma;
  return {
    ...firma,
    leyenda: textoLeyendaAutorizacion({ presentante: firma.presentante, titular: firma.titular, nota: { numero: null, anio: null }, licencia })
  };
};

/**
 * El día de la vista previa o la prueba con lo que decide cómo sale ese día (el mismo contextoDelDia de la corrida) y su firma.
 * Una sola vez por pedido: el HTML, el PDF, el anexo y la prueba se arman con lo mismo. La fecha es la que anuncia Correos → Estado
 * para ese tipo y esa gestión (spec 2026-10-27-feriados-en-notas, 4: una sola función da las fechas al Estado y a la vista previa):
 * - el aviso, la de fechaDeVistaPrevia (el primer día con notas desde hoy);
 * - la reiteración, la de proximasFechas (si la del mes ya salió o el mes no toca, la del próximo mes que toca) o, si no tiene, la de
 *   fechaDeVistaPrevia;
 * - la nota de auditoría, la próxima de proximasFechas o, si no hay ninguna, la de fechaDeVistaPrevia.
 * motivo: el de fechaDeVistaPrevia (por qué hoy no se generan notas, o null). otro_dia: la fecha no es hoy (también si hoy hay notas
 * pero esta sale otro día). calendario: el del pedido, obligatorio; llega a todo lo de adentro y vuelve en el contexto.
 * { fecha, motivo, otro_dia, contexto, firma }
 */
const diaDeVistaPrevia = async (config, hoy, { tipo, gestion }, calendario) => {
  const { fecha: primera, motivo } = await fechaDeVistaPrevia(config, hoy, calendario);
  let fecha = primera;
  if (tipo === 'reiteracion' || tipo === 'auditoria') {
    const { proximas, auditoria } = await proximasFechas({ config, hoy, calendario });
    fecha = (tipo === 'reiteracion' ? proximas[gestion].reiteracion.fecha : auditoria.proxima) ?? primera;
  }
  const contexto = await contextoDelDia(config, fecha, calendario);
  return { fecha, motivo, otro_dia: fecha !== hoy, contexto, firma: firmaDeVistaPrevia(contexto) };
};

// Los datasets de la vista previa o la prueba de ese día, o el ejemplo si no hay. El aviso sale de avisoDelDia con el contexto
// del día, igual que en la corrida (víspera de una licencia, aviso en su fecha), con el calendario del contexto (no vuelve a leer
// la tabla); si buscar lo que sale en su fecha falla, falla también la vista previa: no muestra una nota distinta a la que
// saldría. Lo mismo si en la víspera falla la lectura de las ausencias de la persona autorizada: la corrida saca el pedido, pero
// la vista previa no muestra una versión que puede no ser la que sale. La reiteración sigue su selección de siempre.
// Devuelve { datasets, areas, fichas, rangoVencimientos, autorizacion, vispera, ejemplo } y, con datos de ejemplo, fuentesPorId: las fuentes
// del Seguimiento de esos datasets, que el anexo de la reiteración no puede leer de la base (spec 2026-10-20-requiere-nota-y-anexo-reiteracion, 2.5).
const contenidoParaMostrar = async (tipo, gestion, fecha, contexto) => {
  let reales;
  let aviso = { rangoVencimientos: null, autorizacion: null, vispera: null };
  if (tipo === 'aviso') {
    const { modo, licencia, anticipo, autorizacion, calendario } = contexto;
    aviso = await avisoDelDia({ gestion, fecha, modo, licencia, anticipo, autorizacion, calendario });
    if (aviso.errorEnSuFecha) throw aviso.errorEnSuFecha;
    reales = aviso.datasets;
  } else {
    reales = await seleccionarParaReiteracion(gestion, fecha);
  }
  if (reales.length) {
    const { rangoVencimientos, autorizacion, vispera } = aviso;
    return { ...(await prepararContenido({ tipo, gestion, datasets: reales, fecha })), rangoVencimientos, autorizacion, vispera, ejemplo: false };
  }
  const deEjemplo = ejemplo(tipo, gestion, fecha);
  return {
    ...deEjemplo, fuentesPorId: fuentesDeEjemplo(deEjemplo.datasets, fecha), rangoVencimientos: null, autorizacion: null, vispera: null,
    ejemplo: true
  };
};

// La nota de la vista previa: los datos del día de diaDeVistaPrevia (o de ejemplo) con N° XX, firmada como saldría (spec
// 2026-10-15, 7.7). La de auditoría no tiene gestión (spec 2026-10-15, 10.4). calendario: el del pedido.
const notaDeVistaPrevia = async ({ tipo, gestion, hoy, calendario }) => {
  const config = await obtenerConfig();
  const { fecha, motivo, otro_dia: otroDia, contexto, firma } = await diaDeVistaPrevia(config, hoy, { tipo, gestion }, calendario);
  const delDia = { config, firma, fecha, motivo, otro_dia: otroDia };
  if (tipo === 'auditoria') {
    const { ejemplo: esEjemplo, ...auditoria } = await contenidoDeAuditoriaParaMostrar(config, fecha, calendario);
    const nota = construirNotaDeAuditoria({ numero: null, anio: null, esPrueba: false, fecha, ...auditoria, firma, config });
    return { nota, ...delDia, ejemplo: esEjemplo, cantidad: esEjemplo ? 0 : auditoria.nuevos.length + auditoria.reiterados.length };
  }
  const { datasets, areas, rangoVencimientos, autorizacion, vispera, ejemplo: esEjemplo } = await contenidoParaMostrar(tipo, gestion, fecha, contexto);
  const nota = construirNota({
    tipo, gestion, numero: null, anio: null, esPrueba: false, fecha, datasets, areas, config, firma, rangoVencimientos, autorizacion,
    vispera
  });
  return { nota, ...delDia, ejemplo: esEjemplo, cantidad: esEjemplo ? 0 : datasets.length };
};

// La vista previa (Correos → Vista previa y pruebas). calendario: el del pedido; sin él, se lee una vez acá (leerCalendario) y
// llega a todo lo de adentro. fecha, motivo y otro_dia dicen qué día muestra (textoDeVistaPrevia de correos.js).
export const previewNota = async ({ tipo, gestion, hoy = hoyArgentina(), calendario }) => {
  const conElCalendario = calendario ?? await leerCalendario();
  const { nota, ejemplo: esEjemplo, cantidad, fecha, motivo, otro_dia: otroDia } = await notaDeVistaPrevia({
    tipo, gestion, hoy, calendario: conElCalendario
  });
  return { html: renderHtml(nota), asunto: nota.asunto, ejemplo: esEjemplo, cantidad, fecha, motivo, otro_dia: otroDia };
};

// PDF de la vista previa, con el membrete y la firma cargados: no se guarda ni se envía. calendario: como en previewNota
export const previewPdf = async ({ tipo, gestion, hoy = hoyArgentina(), calendario }) => {
  const conElCalendario = calendario ?? await leerCalendario();
  const { nota, config, firma } = await notaDeVistaPrevia({ tipo, gestion, hoy, calendario: conElCalendario });
  return renderPdf(nota, opcionesPdf(config, firma));
};

// Los tipos de nota que llevan anexo: el aviso (las fichas) y la reiteración (el Seguimiento de cada dataset). La autorización y la
// auditoría no.
const TIPOS_CON_ANEXO = ['aviso', 'reiteracion'];

// Anexo de la vista previa (N° XX), del mismo día y la misma selección que la nota: no se guarda ni se envía. tipo: 'aviso' (el de
// siempre) o 'reiteracion' (spec 2026-10-20-requiere-nota-y-anexo-reiteracion, 2.5): una hoja del Seguimiento por dataset, con las
// fuentes de la base o, con datos de ejemplo, las de ejemplo. Cada hoja suma la reiteración de la vista previa, «XX», con los
// destinatarios de la gestión y quien la firmaría (spec 2026-10-24-reiteracion-en-su-anexo); si la real de ese día ya salió, la
// reemplaza: nunca van las dos (con la del mes ya evaluada, el día es el del próximo mes que toca: diaDeVistaPrevia). calendario: como en
// previewNota.
export const previewAnexo = async ({ tipo = 'aviso', gestion, hoy = hoyArgentina(), calendario }) => {
  if (!TIPOS_CON_ANEXO.includes(tipo)) throw new ErrorDeUso(`La nota de tipo ${tipo} no lleva anexo`);
  const conElCalendario = calendario ?? await leerCalendario();
  const config = await obtenerConfig();
  const { fecha, contexto, firma } = await diaDeVistaPrevia(config, hoy, { tipo, gestion }, conElCalendario);
  const contenido = await contenidoParaMostrar(tipo, gestion, fecha, contexto);
  if (tipo === 'reiteracion') {
    const nombres = await nombresDeLaReiteracion({ usuarioId: null, firmanteId: firma.firmanteId });
    const { para, cc } = destinatarios(config, gestion, false, null, 'reiteracion');
    const momento = ahoraArgentina();
    const seguimientos = await seguimientosDeLaNota(contenido.datasets, fecha, contenido.fuentesPorId ?? null, reiteracionPropia({
      numero: 'XX', anio: null, gestion, fecha, momento, para, cc, nombres
    }));
    return renderAnexoDeReiteracion({ seguimientos, fecha, numeroTexto: textoNumero({ numero: null, anio: null }), momento });
  }
  return renderAnexo(construirAnexo({ numero: null, anio: null, fecha, fichas: contenido.fichas }));
};

// "Prueba enviada a …", con lo que aclara en un solo paréntesis: que son datos de ejemplo y/o que es la nota de otro día, porque
// hoy no se generan notas (motivo, spec 2026-10-15, 7.7) o porque esta sale otro día (otro_dia, solo con el true literal: spec
// 2026-10-27-feriados-en-notas, 6)
export const mensajeDePrueba = ({ destinatarios, ejemplo, motivo, fecha, otro_dia: otroDia }) => {
  const aclaraciones = [
    ejemplo && 'con datos de ejemplo', (motivo || otroDia === true) && `como saldría el ${formatoCorto(fecha)}`
  ].filter(Boolean);
  return `Prueba enviada a ${destinatarios.join(', ')}${aclaraciones.length > 0 ? ` (${aclaraciones.join(', ')})` : ''}`;
};

// La prueba se genera como una nota de prueba (sin número, sin registrar datasets ni cambios incluidos ni la autorización) y va
// solo a las casillas de prueba. Muestra el mismo día y el mismo contenido que la vista previa: fecha, motivo y otro_dia dicen cuál.
// calendario: como en previewNota.
export const enviarPrueba = async ({ tipo, gestion, hoy = hoyArgentina(), usuarioId = null, calendario }) => {
  const conElCalendario = calendario ?? await leerCalendario();
  const config = await obtenerConfig();
  const casillas = listaDeCorreos(config.casillas_prueba);
  if (casillas.length === 0) throw new ErrorDeUso('No hay casillas de prueba configuradas');
  const { fecha, motivo, otro_dia: otroDia, contexto, firma } = await diaDeVistaPrevia(config, hoy, { tipo, gestion }, conElCalendario);
  const delDia = { fecha, motivo, otro_dia: otroDia, destinatarios: casillas };
  // La prueba de la nota de auditoría: los cambios de ese día o el ejemplo, sin registrar cambios incluidos (spec 2026-10-15, 11.2)
  if (tipo === 'auditoria') {
    const { ejemplo: esEjemplo, ...auditoria } = await contenidoDeAuditoriaParaMostrar(config, fecha, conElCalendario);
    const id = await generarNota({ tipo, gestion: null, fecha, datasets: [], config, esPrueba: true, usuarioId, firma, auditoria });
    return { id, ejemplo: esEjemplo, ...delDia, ...(await enviarNota(id)) };
  }
  const { datasets, areas, fichas, fuentesPorId, rangoVencimientos, autorizacion, vispera, ejemplo: esEjemplo } = await contenidoParaMostrar(tipo, gestion, fecha, contexto);
  // fuentesPorId solo viene con datos de ejemplo: el anexo de la reiteración de prueba dibuja sus hojas con ellas (sin ellas, de la base)
  const id = await generarNota({
    tipo, gestion, fecha, datasets, config, esPrueba: true, usuarioId, preparado: { datasets, areas, fichas, fuentesPorId }, firma,
    rangoVencimientos, autorizacion, vispera
  });
  const resultado = await enviarNota(id);
  return { id, ejemplo: esEjemplo, ...delDia, ...resultado };
};

// Licencia del firmante titular en curso o la próxima, con lo que hace falta para mostrar su efecto (spec 2026-10-15, 7.5).
// { publica, titular, ausencias, deLicenciaTodosLosDias } o null. publica: el objeto de estado.licencia_firmante, con
// sin_anticipo al final (spec 2026-10-27-feriados-en-notas, 4); titular: la licencia tal como la guarda la base (para el aviso
// en su fecha, 7.6); ausencias: las licencias de la persona autorizada durante la del titular ([{ desde, hasta }], vacías sin
// autorizado); deLicenciaTodosLosDias: la persona autorizada no está vigente solo porque está de licencia todos los días
// hábiles de la del titular (sigue activa, con su rol y su firma): la alerta es una advertencia, no un error (decisión del
// usuario, 27/10/2026). Los días hábiles, con el calendario de quien llama:
// - vispera, sin_anticipo y sin_dias_habiles, de visperaDeLaLicencia: si el día hábil anterior al inicio cae en otra licencia
//   del titular (empieza a continuación de otra), no hay anticipo y la víspera es null;
// - ultimo_habil, el último día hábil de la licencia;
// - vuelta, el primer día con notas después de la licencia (así ve una licencia que sigue a otra); sin ninguno en 366 días, el
//   primer día hábil.
const licenciaDelFirmante = async (config, hoy, calendario) => {
  if (!config.firmante_usuario_id) return null;
  const licencia = (await licenciaEnFecha(config.firmante_usuario_id, hoy)) ?? (await proximaLicencia(config.firmante_usuario_id, hoy));
  if (!licencia) return null;
  // La persona autorizada sirve si le queda algún día hábil de toda la licencia sin licencia propia: puede faltar algunos
  // días a la vez que el titular, también hasta el final. Si el día que se mira (el primer día hábil desde el inicio de la
  // licencia, o desde hoy si ya empezó; sin ninguno hasta el fin, ese mismo día) está de licencia, hasta cuándo, con sus
  // licencias seguidas unidas: esos días no se generan notas
  const desdeHoy = licencia.desde > hoy ? licencia.desde : hoy;
  const habil = calendario.proximoDiaHabil(desdeHoy);
  const evaluado = habil <= licencia.hasta ? habil : desdeHoy;
  const autorizado = await autorizadoParaLicencia(licencia, { calendario });
  const ausente = autorizado?.primer_dia_disponible
    ? unirAusencias(autorizado.ausencias, calendario).find(a => a.desde <= evaluado && evaluado <= a.hasta)
    : null;
  const [[nota]] = licencia.nota_autorizacion_id
    ? await pool.query('SELECT numero, anio FROM notas_digitales WHERE id = ?', [licencia.nota_autorizacion_id])
    : [[null]];
  // La licencia del titular que incluye el día hábil anterior a esta, si la hay: con ella no hay anticipo
  const anterior = await licenciaEnFecha(config.firmante_usuario_id, calendario.diaHabilAnterior(licencia.desde));
  const { vispera, sin_anticipo: sinAnticipo, sin_dias_habiles: sinDiasHabiles } = visperaDeLaLicencia(
    licencia, anterior ? [anterior] : [], calendario
  );
  const despues = sumarDias(licencia.hasta, 1);
  const noVigente = Boolean(licencia.autorizado_id) && !autorizado;
  return {
    publica: {
      desde: licencia.desde,
      hasta: licencia.hasta,
      en_curso: licencia.desde <= hoy,
      autorizado: autorizado ? autorizado.nombre : null,
      nota_autorizacion: nota ? { numero: nota.numero, anio: nota.anio } : null,
      autorizado_no_vigente: noVigente,
      autorizado_de_licencia_hasta: ausente?.hasta ?? null,
      sin_dias_habiles: sinDiasHabiles,
      vispera,
      ultimo_habil: calendario.ultimoDiaHabilHasta(licencia.hasta),
      vuelta: (await primerDiaConNotas(config, despues, calendario)) ?? calendario.proximoDiaHabil(despues),
      sin_anticipo: sinAnticipo
    },
    titular: licencia,
    ausencias: autorizado?.ausencias ?? [],
    deLicenciaTodosLosDias: noVigente && Boolean(await autorizadoHabilitado(licencia))
  };
};

/**
 * El próximo aviso en su fecha de la gestión (spec 2026-10-15, 7.6), con persona autorizada: de los datasets que la víspera
 * adelantó, el día en que la persona autorizada los vuelve a presentar. Cada uno sale el primer día con notas (primerDiaConNotas,
 * con el calendario: spec 2026-10-27-feriados-en-notas, 4) desde su día, o desde la próxima corrida si su día ya pasó (la corrida
 * no se hizo, o ella faltaba), solo dentro de la licencia del titular: pasada la licencia no hay aviso en su fecha (lo toma la
 * reiteración). Un dataset que ese día ya tiene que entrar en la reiteración (yaTocaReiterar) no cuenta: lo informa la próxima, como
 * en la corrida. { fecha, cantidad } o null: la cantidad es lo que sale ese día, sumando a los que vuelven a presentarse lo que
 * seleccionarParaAviso elige para esa fecha.
 * corrida: el día de la próxima corrida posible. { titular, ausencias }: lo que devuelve licenciaDelFirmante (la licencia del
 * titular y las ausencias de la persona autorizada).
 */
const proximoAvisoEnSuFecha = async (gestion, corrida, { titular, ausencias }, config, calendario) => {
  const pendientes = await pendientesEnSuFecha(gestion, corrida, titular, ausencias, calendario);
  if (pendientes.length === 0) return null;
  // El primer día con notas desde cada día, una vez por día: varios datasets comparten el suyo
  const porDia = new Map();
  const conNotasDesde = (dia) => {
    if (!porDia.has(dia)) porDia.set(dia, primerDiaConNotas(config, dia, calendario));
    return porDia.get(dia);
  };
  const conFecha = [];
  for (const dataset of pendientes) {
    const conNotas = await conNotasDesde(dataset.dia_en_su_fecha >= corrida ? dataset.dia_en_su_fecha : corrida);
    conFecha.push({ dataset, efectiva: conNotas !== null && conNotas <= titular.hasta ? conNotas : null });
  }
  const fechas = conFecha
    .filter(({ dataset, efectiva }) => efectiva && !yaTocaReiterar(dataset, efectiva))
    .map(({ efectiva }) => efectiva)
    .sort();
  if (fechas.length === 0) return null;
  const [fecha] = fechas;
  return { fecha, cantidad: (await seleccionarParaAviso(gestion, fecha)).length + fechas.filter(f => f === fecha).length };
};

/**
 * Nota de auditoría en el Estado (spec 2026-10-15, 10.4), con el calendario de quien llama y la regla de la corrida (spec
 * 2026-10-27-feriados-en-notas, 4):
 * - canal_nota: cuántos cambios están en el canal nota el primer día con notas desde hoy (sin ninguno en 366 días, la próxima
 *   corrida posible);
 * - proxima: la fecha de la próxima nota. Los candidatos: ese día si alguno de esos cambios todavía no estuvo en una nota (o el
 *   primer día con notas siguiente si la de ese día ya salió) y, para los demás, el primer día con notas desde 5 días hábiles
 *   después de su última nota (nunca antes que el primero). De menor a mayor, el primero en que la nota sale de verdad: ese día
 *   la selección de la corrida (seleccionarParaAuditoria, con el canal de esa fecha) trae algún cambio. null si ninguno;
 * - sin_quien_audite: cuántos cambios pendientes no tienen en la próxima corrida posible (hoy si es hábil) a nadie que pueda
 *   auditarlos (quienesAuditan vacío): es lo de hoy, haya notas o no;
 * - periodos_sin_auditor: los de esa corrida a hoy + 60 días (auditoriaService.periodosSinAuditor).
 * { canal_nota, proxima: 'AAAA-MM-DD' | null, sin_quien_audite, periodos_sin_auditor }
 */
const estadoAuditoria = async (config, hoy, calendario) => {
  const corrida = calendario.proximoDiaHabil(hoy);
  const conNotas = (await primerDiaConNotas(config, hoy, calendario)) ?? corrida;
  const deLaCorrida = await contextoDeCanal(corrida, config, calendario);
  const contexto = conNotas === corrida ? deLaCorrida : await contextoDeCanal(conNotas, config, calendario);
  const cambios = await cambiosConCanal(conNotas, contexto);
  const sinAuditor = {
    sin_quien_audite: cambios.filter(c => quienesAuditan(deLaCorrida.personas, c.usuario_id).personas.length === 0).length,
    periodos_sin_auditor: await periodosSinAuditor(corrida, sumarDias(hoy, DIAS_PERIODOS_SIN_AUDITOR), { calendario })
  };
  const delCanal = cambios.filter(c => c.canal === 'nota');
  if (delCanal.length === 0) return { canal_nota: 0, proxima: null, ...sinAuditor };
  const previas = await notasDeAuditoriaDe(delCanal.map(c => c.id));
  const primeraLibre = (await hayNotaDeAuditoria(conNotas))
    ? await primerDiaConNotas(config, sumarDias(conNotas, 1), calendario)
    : conNotas;
  const candidatos = new Set();
  for (const cambio of delCanal) {
    const ultima = previas.get(cambio.id)?.at(-1)?.fecha;
    const fecha = ultima
      ? await primerDiaConNotas(config, calendario.sumarDiasHabiles(ultima, DIAS_HABILES_PARA_REITERAR_AUDITORIA), calendario)
      : primeraLibre;
    if (fecha !== null) candidatos.add(primeraLibre !== null && fecha < primeraLibre ? primeraLibre : fecha);
  }
  // Se vuelve a confirmar el canal en cada fecha: el titular puede estar de licencia, o volver, y la nota no sale si ese día
  // ningún cambio entra
  let proxima = null;
  for (const fecha of [...candidatos].sort()) {
    const delDia = fecha === conNotas ? contexto : await contextoDeCanal(fecha, config, calendario);
    const { nuevos, reiterados } = await seleccionarParaAuditoria(fecha, delDia);
    if (nuevos.length || reiterados.length) {
      proxima = fecha;
      break;
    }
  }
  return { canal_nota: delCanal.length, proxima, ...sinAuditor };
};

/**
 * El anticipo que va a hacer la corrida con un aviso cuyo candidato (apertura − ventana) cae en una licencia del titular, con la
 * misma regla que la corrida (spec 2026-10-15, 7.3, y 2026-10-27-feriados-en-notas, 4): la licencia que incluye el primer día
 * hábil del candidato, cualquiera (la del Estado o una posterior); su víspera, el día hábil anterior a su inicio, si es la próxima
 * corrida o después; ese día firma el titular (contextoDelDia: solo entonces hay anticipo) y anticipoPorLicencia de ese día lo
 * alcanza (el candidato no pasa de su último día hábil). { vispera, hasta } o null: la licencia empieza a continuación de otra (su
 * víspera cae en la otra y no firma el titular), no tiene días hábiles, la víspera ya pasó, o el candidato no cae en ninguna.
 */
const anticipoQueIncluye = async (config, candidato, corrida, calendario) => {
  if (!config.firmante_usuario_id) return null;
  const licencia = await licenciaEnFecha(config.firmante_usuario_id, calendario.proximoDiaHabil(candidato));
  if (!licencia) return null;
  const vispera = calendario.diaHabilAnterior(licencia.desde);
  if (vispera < corrida || (await modoDelDia(config, vispera)).modo !== 'titular') return null;
  const anticipo = await anticipoPorLicencia(config, vispera, calendario);
  return anticipo && candidato <= anticipo.hasta ? { vispera, hasta: anticipo.hasta } : null;
};

// El día de la próxima reiteración desde `desde`: el primer día con notas de un mes que toca (spec 2026-11-03-reiteracion-bimestral, 4).
// primerDiaConNotas no sabe de meses: si el resultado cae en un mes que no toca (también desde un sábado de fin de mes, o con una licencia
// que termina en él), se vuelve a buscar desde el 1° del mes siguiente. Se mira el resultado, no el punto de partida. Doce vueltas
// alcanzan de sobra: después de la última licencia, todo día hábil tiene notas. null: no se encontró ninguno (primerDiaConNotas mira
// hasta 366 días desde donde arranca): licencias sin persona autorizada encadenadas por más de un año
const VUELTAS_DE_LA_REITERACION = 12;
const primerDiaDeReiteracion = async (config, desde, calendario) => {
  let inicio = desde;
  for (let vuelta = 0; vuelta < VUELTAS_DE_LA_REITERACION; vuelta++) {
    const fecha = await primerDiaConNotas(config, inicio, calendario);
    if (fecha === null || esMesDeReiteracion(periodoDe(fecha))) return fecha;
    inicio = `${periodoSiguiente(periodoDe(fecha))}-01`;
  }
  return null;
};

/**
 * Las fechas que anuncia Correos → Estado, en un solo lugar, con el calendario de quien llama y la regla de la corrida, el primer
 * día con notas (primerDiaConNotas; spec 2026-10-27-feriados-en-notas, 4). La vista previa y la prueba de la reiteración y de la
 * nota de auditoría muestran las mismas (diaDeVistaPrevia). Solo lee. corrida: la próxima corrida posible (hoy si
 * es hábil). Devuelve { corrida, delFirmante, proximas: { interna, externa }, auditoria }:
 * - delFirmante: lo de licenciaDelFirmante, o null;
 * - el aviso de cada gestión, { fecha, cantidad } o null: el candidato es el día en que se abre el mes del próximo vencimiento
 *   sin aviso (apertura − ventana), o la próxima corrida si ya pasó. Si la víspera de alguna licencia del titular (no solo la del
 *   Estado: también una posterior) lo anticipa (anticipoQueIncluye), la víspera, con lo que anticipa; si no, el primer día con
 *   notas desde el candidato (null: sin aviso), con lo que se seleccionaría ese día. Con persona autorizada, el aviso en su fecha
 *   (proximoAvisoEnSuFecha) si es antes o el mismo día (su cantidad ya suma los dos);
 * - la reiteración, { fecha, cantidad }: el primer día con notas de un mes que toca (primerDiaDeReiteracion), desde el 1° del mes
 *   siguiente si este mes ya se evaluó; si no, desde hoy. Sin fecha, { fecha: null, cantidad: 0 };
 * - auditoria: estadoAuditoria.
 */
const proximasFechas = async ({ config, hoy, calendario }) => {
  // Se cuenta desde la próxima corrida posible: un sábado, lo que vence ese fin de semana el lunes ya está vencido
  const corrida = calendario.proximoDiaHabil(hoy);
  const delFirmante = await licenciaDelFirmante(config, hoy, calendario);
  const licencia = delFirmante?.publica ?? null;
  const periodoActual = periodoDe(hoy);
  const proximas = {};
  for (const gestion of GESTIONES) {
    // El mes más próximo con datasets a vencer sin aviso (los vencidos van a la reiteración); la cantidad es lo que se
    // seleccionaría ese día (todo el mes, más lo que ya esté en la ventana)
    const apertura = await aperturaDelProximoAviso(gestion, corrida);
    let aviso = null;
    if (apertura) {
      const desde = sumarDias(apertura, -VENTANA_DIAS[gestion]);
      const candidato = desde > corrida ? desde : corrida;
      // Un aviso que caería dentro de una licencia del firmante se anticipa a la víspera, si todavía no pasó. Sin anticipo (la
      // víspera ya pasó, o la licencia empieza a continuación de otra) sale el primer día con notas: con la persona autorizada en
      // su día, sin ella a la vuelta
      const anticipo = await anticipoQueIncluye(config, candidato, corrida, calendario);
      if (anticipo) {
        aviso = { fecha: anticipo.vispera, cantidad: (await seleccionarParaAviso(gestion, anticipo.vispera, anticipo.hasta)).length };
      } else {
        const fecha = await primerDiaConNotas(config, candidato, calendario);
        if (fecha !== null) aviso = { fecha, cantidad: (await seleccionarParaAviso(gestion, fecha)).length };
      }
    }
    // Con persona autorizada, lo que adelantó la víspera sale otra vez en su fecha, también con la licencia ya en curso
    // (spec 7.6): si es antes que el aviso de arriba, o el mismo día (su cantidad ya suma los dos), ese es el próximo
    if (licencia?.autorizado && !licencia.sin_dias_habiles) {
      const enSuFecha = await proximoAvisoEnSuFecha(gestion, corrida, delFirmante, config, calendario);
      if (enSuFecha && (!aviso || enSuFecha.fecha <= aviso.fecha)) aviso = enSuFecha;
    }

    // Una evaluación por mes: el primer día con notas de un mes que toca, sin contar este si ya se evaluó
    const evaluado = config[`reiteracion_evaluada_${gestion}`] === periodoActual;
    const fechaReiteracion = await primerDiaDeReiteracion(config, evaluado ? `${periodoSiguiente(periodoActual)}-01` : hoy, calendario);
    proximas[gestion] = {
      aviso,
      reiteracion: fechaReiteracion === null
        ? { fecha: null, cantidad: 0 }
        : { fecha: fechaReiteracion, cantidad: (await seleccionarParaReiteracion(gestion, fechaReiteracion)).length }
    };
  }
  return { corrida, delFirmante, proximas, auditoria: await estadoAuditoria(config, hoy, calendario) };
};

/**
 * El estado de las Notas Digitales para Correos → Estado. calendario: el de quien llama (verEstado lo lee una vez por pedido); sin
 * él, se lee (leerCalendario). El mismo objeto llega a todo lo que se calcula (las fechas y las alertas), así ninguna parte vuelve a
 * leer la tabla. Si la tabla no se pudo leer (calendario.error, nunca por el origen: un test puede pasar CALENDARIO_FIJO), las
 * fechas cuentan solo los 9 fijos y suma la alerta feriados-sin-leer (spec 2026-10-27-feriados-en-notas, 2).
 */
export const estadoNotas = async ({ hoy = hoyArgentina(), ahora = ahoraArgentina(), calendario } = {}) => {
  const conElCalendario = calendario ?? await leerCalendario();
  const config = await obtenerConfig();
  const firmaTitular = await firmaTitularDe(config);
  const { delFirmante, proximas, auditoria } = await proximasFechas({ config, hoy, calendario: conElCalendario });
  const licencia = delFirmante?.publica ?? null;
  const [[{ fallidas }]] = await pool.query(
    "SELECT COUNT(*) AS fallidas FROM notas_digitales WHERE estado = 'fallida' AND es_prueba = 0"
  );
  const ultimaCorrida = await leerUltimaCorrida();
  const paraFirmar = await notasParaFirmar();
  const atrasadas = paraFirmar.filter(nota => esperaDeMas(nota.fecha, hoy, ahora));
  const aTiempo = paraFirmar.filter(nota => !atrasadas.includes(nota));
  return {
    envio_activo: Boolean(config.envio_activo),
    firma_digital_activa: Boolean(config.firma_digital_activa),
    para_firmar: paraFirmar,
    configuracion_faltante: configuracionCompleta(config, firmaTitular),
    fallidas: Number(fallidas),
    proximas,
    licencia_firmante: licencia,
    auditoria,
    ultima_corrida: ultimaCorrida,
    alertas: [
      // Las fechas de esta pantalla cuentan solo los 9 fijos
      ...(conElCalendario.error !== null ? [{ tipo: 'feriados-sin-leer', nivel: 'error', mensaje: MENSAJE_ESTADO_SIN_FERIADOS }] : []),
      ...alertasDeCorrida(config, ultimaCorrida, hoy, conElCalendario),
      ...(atrasadas.length > 0 ? [alertaDeLasAtrasadas(atrasadas, { envioActivo: Boolean(config.envio_activo), diaHabil: conElCalendario.esDiaHabil(hoy) })] : []),
      ...(aTiempo.length > 0 ? [{ tipo: 'para-firmar', nivel: 'advertencia', mensaje: textoDeLaAlertaDeFirma(aTiempo) }] : []),
      // Advertencias que no bloquean el envío (las imágenes no están en configuracionCompleta)
      // La imagen de la firma que usan las notas: la del titular, si hay uno elegido
      ...((config.firmante_usuario_id ? firmaTitular?.imagen : config.firma_imagen) ? [] : [{
        tipo: 'sin-firma', nivel: 'advertencia', mensaje: 'No hay imagen de la firma: las notas saldrían sin la firma escaneada.'
      }]),
      // La persona autorizada puede faltar algunos días a la vez que el titular: una advertencia, no un error
      ...(licencia?.autorizado_de_licencia_hasta ? [{
        tipo: 'autorizado-de-licencia', nivel: 'advertencia',
        mensaje: `La persona autorizada está de licencia hasta el ${formatoCorto(licencia.autorizado_de_licencia_hasta)}: hasta entonces no se generan notas.`
      }] : []),
      // Desactivada, sin su rol o sin firma, un error (hay que arreglarlo); de licencia todos los días hábiles de la del titular,
      // una advertencia (decisión del usuario, 27/10/2026: puede tomarse licencia aunque no le quede ninguno, y esos días no se
      // presentan notas). El mismo tipo y el mismo mensaje
      ...(licencia?.autorizado_no_vigente ? [{
        tipo: 'autorizado-no-vigente', nivel: delFirmante.deLicenciaTodosLosDias ? 'advertencia' : 'error',
        mensaje: `La persona autorizada para la licencia del firmante (del ${formatoCorto(licencia.desde)} al ${formatoCorto(licencia.hasta)}) ya no está activa, no tiene su firma cargada o está de licencia todos los días hábiles de esa licencia: esos días no se generan notas.`
      }] : []),
      ...(config.membrete_imagen ? [] : [{
        tipo: 'sin-membrete', nivel: 'advertencia', mensaje: 'No hay imagen del membrete: las notas saldrían sin el encabezado institucional.'
      }])
    ]
  };
};

// Última corrida registrada (null si nunca hubo una). en_curso: empezó, no terminó y el bloqueo sigue tomado.
const leerUltimaCorrida = async () => {
  const [[fila]] = await pool.query(
    `SELECT DATE_FORMAT(ultima_corrida_fecha, '%Y-%m-%d') AS fecha,
            DATE_FORMAT(ultima_corrida_inicio, '%Y-%m-%d %H:%i') AS inicio,
            DATE_FORMAT(ultima_corrida_fin, '%Y-%m-%d %H:%i') AS fin,
            ultima_corrida_resultado AS resultado, ultima_corrida_con_errores AS con_errores,
            IS_FREE_LOCK(?) AS bloqueo_libre
     FROM notas_digitales_config WHERE id = 1`,
    [BLOQUEO]
  );
  if (!fila?.inicio) return null;
  const { bloqueo_libre: libre, ...corrida } = fila;
  return { ...corrida, con_errores: Boolean(Number(corrida.con_errores)), en_curso: !corrida.fin && Number(libre) !== 1 };
};

const fechaHora = (texto) => `${formatoCorto(texto.slice(0, 10))} ${texto.slice(11, 16)}`;

// Alertas de la corrida diaria para la pantalla de Estado (spec: "nunca dejar de enviar en silencio"). El día en que tenía que
// correr, el hábil anterior a hoy, con el calendario de quien llama (spec 2026-10-27-feriados-en-notas, 4)
const alertasDeCorrida = (config, corrida, hoy, calendario) => {
  const alertas = [];
  if (corrida?.con_errores) {
    alertas.push({
      tipo: 'corrida-con-errores', nivel: 'error',
      mensaje: `La última corrida (${formatoCorto(corrida.fecha)}) terminó con errores: ${corrida.resultado}`
    });
  }
  if (corrida && !corrida.fin && !corrida.en_curso) {
    alertas.push({
      tipo: 'corrida-interrumpida', nivel: 'error',
      mensaje: `La corrida que empezó el ${fechaHora(corrida.inicio)} no terminó: el proceso se interrumpió. Revisá el libro y el registro del servidor.`
    });
  }
  if (config.envio_activo) {
    const debioCorrer = calendario.diaHabilAnterior(hoy);
    if (!corrida) {
      alertas.push({
        tipo: 'sin-corrida', nivel: 'error',
        mensaje: 'El envío automático está activado pero no hay registro de ninguna corrida diaria: el cron no está llamando a /api/cron/notificaciones.'
      });
    } else if (corrida.fecha && corrida.fecha < debioCorrer) {
      alertas.push({
        tipo: 'sin-corrida', nivel: 'error',
        mensaje: `No hubo corrida diaria desde el ${formatoCorto(corrida.fecha)} (tenía que correr el ${formatoCorto(debioCorrer)}): el cron no está llamando a /api/cron/notificaciones.`
      });
    }
  }
  return alertas;
};

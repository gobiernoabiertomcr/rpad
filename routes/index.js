import { Router } from 'express';
import {
  authMiddleware, sesionOpcional, adminOnly, cargaNotasDgmit, usaGeneradorDeNotas, cronAuth, tokenDelDatoQuincena
} from '../middleware/auth.js';
import {
  limiteLoginPorIp, limiteLoginPorUsuario, limiteRecuperarPorIp, limiteRecuperarPorIdentificador, limiteLinkDeAcceso, limiteDatoQuincena,
  limiteDatito
} from '../middleware/rateLimit.js';

// Controladores
import {
  login, verifySession, changePassword, updateProfile, getProfile,
  recuperarContrasena, validarLinkDeAcceso, establecerContrasenaConLink
} from '../controllers/authController.js';
import {
  getDatasets,
  getDatasetById,
  createDataset,
  updateDataset,
  deleteDataset,
  getEstadisticas,
  registrarActualizacion,
  getCalculoPedido,
  getOpcionesProxima
} from '../controllers/datasetController.js';
import { getTemas, getFrecuencias, getFormatos } from '../controllers/catalogController.js';
import { fetchFromAndino } from '../controllers/andinoController.js';
import {
  getAreas,
  getAreaById,
  createArea,
  updateArea,
  deleteArea
} from '../controllers/areasController.js';
import {
  listarFeriados, afectadasPorFeriado, crearFeriado, corregirFeriado, cambiarRige, darDeBajaFeriado
} from '../controllers/feriadosController.js';
import {
  ejecutarNotificacionesDiarias,
  pruebaAvisoArea,
  verificarSMTP,
  previewEmail,
  ejecutarNotificacionCambiosPendientes,
  previewCambiosPendientes,
  ejecutarRecordatoriosDeEventos
} from '../controllers/notificacionesController.js';
import {
  listarNotas,
  obtenerNota,
  descargarPdf,
  descargarAnexo,
  descargarWord,
  reintentarNota,
  subirNotaFirmada,
  enviarNotasFirmadas,
  verEstado,
  verPreview,
  verPreviewPdf,
  verPreviewAnexo,
  enviarPrueba,
  verConfig,
  guardarConfig,
  subirFirma,
  verFirma,
  subirMembrete,
  verMembrete,
  listarFirmantes,
  elegirFirmante
} from '../controllers/notasDigitalesController.js';
import { verMiFirma, guardarMiFirma, verImagenMiFirma } from '../controllers/firmasController.js';
import {
  verResumen, listarLicenciasMias, listarHorasExtras, verAnio, verSaldoInicial, calcularLicencia, cargarLicenciaMia,
  corregirLicenciaMia, borrarLicenciaMia, verNotaDeLicencia, bajarWordDeLicencia, cargarHorasExtras, corregirHorasExtras,
  borrarHorasExtras, verPlanilla, guardarSalidas, guardarAnio, guardarSaldoInicial, listarAusentes, verFirmante,
  verVistaDeRestitucion, pedirRestitucion, borrarRestitucion, verNotaDeRestitucion, bajarWordDeRestitucion,
  verTopesDeHorasAFavor
} from '../controllers/miEspacioController.js';
import {
  listarEventos, verAvisoDelEvento, listarPersonasParaCompartir, listarPersonasParaElPublico, crearEvento, cambiarEvento,
  borrarEvento, cambiarMiRecordatorio,
  verAvisoDeLaCadena, cambiarEventosPorMail
} from '../controllers/miEspacioEventosController.js';
import {
  reporteEstadoGeneral,
  reporteAvisos,
  reportePorArea,
  reporteAgenda,
  reporteParaCompletar,
  reporteInformeAnual,
  reporteCicloDeVida
} from '../controllers/reportesController.js';
import {
  listarAreasDelGenerador, verAreaDelGenerador, verMembreteDelGenerador, verVistaPrevia, generarNota
} from '../controllers/notasController.js';
import {
  getContadorPendientes,
  getCambiosPendientesParaRevisar,
  getMisCambios,
  getCambioPendienteById,
  verificarDatasetBloqueado,
  aprobarCambio,
  rechazarCambio,
  getDatasetsConPendientes
} from '../controllers/cambiosPendientesController.js';
import {
  listarUsuarios,
  obtenerUsuario,
  crearUsuario,
  actualizarUsuario,
  desactivarUsuario,
  reactivarUsuario,
  enviarAcceso
} from '../controllers/usuariosController.js';
import {
  listarLicencias, listarDiasSinAuditor, crearLicencia, editarLicencia, anularLicencia
} from '../controllers/licenciasController.js';
import { enviarContacto } from '../controllers/contactoController.js';
import {
  getMetricasAutomaticas,
  getMetricasManuales,
  createMetricaManual,
  deleteMetricaManual,
  exportarMetricasCSV
} from '../controllers/gestionController.js';
import {
  getProyectos,
  getProyectoById,
  createProyecto,
  updateProyecto,
  deleteProyecto,
  createLogro,
  createHito,
  updateHito,
  deleteHito,
  getTimeline,
  prepararSubidaProyecto,
  uploadProyectoDocumentos,
  descargarProyectoDocumento,
  deleteProyectoDocumento,
  prepararSubidaHito,
  uploadHitoArchivos,
  descargarHitoArchivo,
  deleteHitoArchivo
} from '../controllers/proyectosController.js';
import { listarSeguimiento, verSeguimiento, descargarSeguimientoPdf } from '../controllers/seguimientoController.js';
import { verMetricas, descargarMetricasPdf } from '../controllers/metricasController.js';
import { listarNotasDgmit, cargarNotaDgmit, corregirNotaDgmit, anularNotaDgmit } from '../controllers/notasDgmitController.js';
import { subida, subidaDeNotaFirmada, subidaDelDatoQuincena } from '../config/upload.js';
import { recibirEdicion, listar, ver, descargar, elegirPrincipalDelEquipo } from '../controllers/datoQuincenaController.js';
import {
  verCorreo, cambiarEnvio, cambiarDestinatarios, verCorreoDeLaEdicion, reenviarEdicion, mandarPruebaDeLaEdicion
} from '../controllers/datoQuincenaCorreoController.js';
import { votar } from '../controllers/datoQuincenaVotacionController.js';
import {
  estadoDeDatito, preguntarADatito, votarRespuesta, leerConfigDeDatito, cambiarConfigDeDatito, borrarFallidaDeDatito,
  verFichasDeDatito, abrirFichaDeDatito, cambiarFichaDeDatito
} from '../controllers/datitoController.js';

const router = Router();

// =====================================================
// Rutas públicas (sin autenticación)
// =====================================================

// Auth (con límite de intentos fallidos)
router.post('/auth/login', limiteLoginPorIp, limiteLoginPorUsuario, login);

// Links de acceso: "¿Olvidaste tu contraseña?" y elegir contraseña (con límite de pedidos)
router.post('/auth/recuperar', limiteRecuperarPorIp, limiteRecuperarPorIdentificador, recuperarContrasena);
router.post('/auth/link/validar', limiteLinkDeAcceso, validarLinkDeAcceso);
router.post('/auth/establecer-contrasena', limiteLinkDeAcceso, establecerContrasenaConLink);

// Datasets (lectura). Con una sesión de administración, con los datos de contacto del área (sesionOpcional: nunca responde
// 401 ni 403; spec 2026-10-24-configuracion, 5.1)
router.get('/datasets', sesionOpcional, getDatasets);
router.get('/datasets/estadisticas', getEstadisticas);
// Cálculo para la pantalla de admin (esta ruta no es pública). Va antes de /datasets/:id, que si no la tomaría por un id
router.get('/datasets/calculo-pedido', authMiddleware, adminOnly, getCalculoPedido);
router.get('/datasets/:id', sesionOpcional, getDatasetById);

// Catálogos
router.get('/catalogos/temas', getTemas);
router.get('/catalogos/frecuencias', getFrecuencias);
router.get('/catalogos/formatos', getFormatos);

// Áreas (lectura pública para selects). Con una sesión de administración, con los datos de contacto y las cuentas de la
// pestaña Áreas de Configuración (sesionOpcional: nunca responde 401 ni 403; spec 2026-10-24-configuracion, 5.1)
router.get('/areas', sesionOpcional, getAreas);
router.get('/areas/:id', sesionOpcional, getAreaById);

// Contacto (público con rate limiting)
router.post('/contacto', enviarContacto);

// =====================================================
// Rutas protegidas (requieren autenticación)
// =====================================================

// Andino (Portal de Datos Abiertos): solo lo usa Gestión de Datasets
router.get('/andino/fetch', authMiddleware, adminOnly, fetchFromAndino);

// Auth
router.get('/auth/verify', authMiddleware, verifySession);
router.post('/auth/change-password', authMiddleware, changePassword);

// Perfil
router.get('/auth/profile', authMiddleware, getProfile);
router.put('/auth/profile', authMiddleware, updateProfile);

// Mi firma (spec 2026-10-15-dias-habiles-licencias-auditoria, 6.1): admin y superadmin
router.get('/auth/profile/firma', authMiddleware, adminOnly, verMiFirma);
router.put('/auth/profile/firma', authMiddleware, adminOnly, guardarMiFirma);
router.get('/auth/profile/firma/imagen', authMiddleware, adminOnly, verImagenMiFirma);

// Mi espacio (spec 2026-10-26-mi-espacio-licencias-y-horas, sección 10): cada persona con sesión, cualquiera sea su rol, ve
// solo lo suyo (req.user.userId)
router.get('/mi-espacio/resumen', authMiddleware, verResumen);
router.get('/mi-espacio/licencias', authMiddleware, listarLicenciasMias);
// El cálculo va antes que las rutas con :id
router.post('/mi-espacio/licencias/calculo', authMiddleware, calcularLicencia);
router.post('/mi-espacio/licencias', authMiddleware, cargarLicenciaMia);
router.put('/mi-espacio/licencias/:id', authMiddleware, corregirLicenciaMia);
router.delete('/mi-espacio/licencias/:id', authMiddleware, borrarLicenciaMia);
// Los topes de «De <mes>» y «Acumuladas» de unas horas a favor de contrato en una fecha (spec
// 2026-11-03-mi-espacio-horas-acumuladas, 7)
router.get('/mi-espacio/horas-a-favor/topes', authMiddleware, verTopesDeHorasAFavor);
// La nota de una licencia (spec 2026-10-27-mi-espacio-licencia-word, sección 5): la vista del segundo paso y el Word
router.get('/mi-espacio/licencias/:id/nota', authMiddleware, verNotaDeLicencia);
router.get('/mi-espacio/licencias/:id/word', authMiddleware, bajarWordDeLicencia);
// El pedido de restitución de los días que restituye un asueto (spec 2026-10-31-mi-espacio-dias-restituidos, 8: el caso B): la
// vista del modal (va antes que las rutas con :id), el pedido, su borrado hasta el plazo y su nota, para la vista y en Word
router.get('/mi-espacio/restituciones/vista', authMiddleware, verVistaDeRestitucion);
router.post('/mi-espacio/restituciones', authMiddleware, pedirRestitucion);
router.delete('/mi-espacio/restituciones/:id', authMiddleware, borrarRestitucion);
router.get('/mi-espacio/restituciones/:id/nota', authMiddleware, verNotaDeRestitucion);
router.get('/mi-espacio/restituciones/:id/word', authMiddleware, bajarWordDeRestitucion);
router.get('/mi-espacio/horas-extras', authMiddleware, listarHorasExtras);
router.post('/mi-espacio/horas-extras', authMiddleware, cargarHorasExtras);
router.put('/mi-espacio/horas-extras/:id', authMiddleware, corregirHorasExtras);
router.delete('/mi-espacio/horas-extras/:id', authMiddleware, borrarHorasExtras);
// La planilla de horas extras de contrato (spec 2026-10-27-mi-espacio-horas, sección 8): un mes y el guardado de sus días
router.get('/mi-espacio/salidas', authMiddleware, verPlanilla);
router.put('/mi-espacio/salidas', authMiddleware, guardarSalidas);
router.get('/mi-espacio/anio/:anio', authMiddleware, verAnio);
router.put('/mi-espacio/anio/:anio', authMiddleware, guardarAnio);
router.get('/mi-espacio/saldo-inicial', authMiddleware, verSaldoInicial);
router.put('/mi-espacio/saldo-inicial', authMiddleware, guardarSaldoInicial);
// «Hoy no están» (sección 7: sin esAdmin, nadie) y los datos del campo del firmante titular (sección 6: a los demás, nada)
router.get('/mi-espacio/ausentes', authMiddleware, listarAusentes);
router.get('/mi-espacio/firmante', authMiddleware, verFirmante);
// La agenda (spec 2026-10-26-mi-espacio-agenda, sección 7): los eventos de cada persona, los compartidos con ella y los «para
// todos»; lo cambia y lo borra solo quien lo creó. Las personas para compartir, para todos los roles. …/aviso va
// antes que las rutas con :id
router.get('/mi-espacio/eventos', authMiddleware, listarEventos);
router.get('/mi-espacio/eventos/aviso', authMiddleware, verAvisoDelEvento);
router.get('/mi-espacio/eventos/aviso-de-la-cadena', authMiddleware, verAvisoDeLaCadena);
router.put('/mi-espacio/eventos-por-mail', authMiddleware, cambiarEventosPorMail);
router.get('/mi-espacio/personas', authMiddleware, listarPersonasParaCompartir);
// A quiénes se les puede mostrar un Personal (Público): todos los usuarios activos, para cualquier rol con sesión (spec
// 2026-10-29-mi-espacio-evento-publico, 6.4)
router.get('/mi-espacio/personas/publico', authMiddleware, listarPersonasParaElPublico);
router.post('/mi-espacio/eventos', authMiddleware, crearEvento);
router.put('/mi-espacio/eventos/:id', authMiddleware, cambiarEvento);
router.delete('/mi-espacio/eventos/:id', authMiddleware, borrarEvento);
router.put('/mi-espacio/eventos/:id/mi-recordatorio', authMiddleware, cambiarMiRecordatorio);

// Datasets (escritura - solo admin)
router.post('/datasets', authMiddleware, adminOnly, createDataset);
router.put('/datasets/:id', authMiddleware, adminOnly, updateDataset);
router.delete('/datasets/:id', authMiddleware, adminOnly, deleteDataset);
router.post('/datasets/:id/actualizar', authMiddleware, adminOnly, registrarActualizacion);
router.get('/datasets/:id/opciones-proxima', authMiddleware, adminOnly, getOpcionesProxima);

// Áreas (escritura - solo admin)
router.post('/areas', authMiddleware, adminOnly, createArea);
router.put('/areas/:id', authMiddleware, adminOnly, updateArea);
router.delete('/areas/:id', authMiddleware, adminOnly, deleteArea);

// Feriados (spec 2026-10-26-feriados, 3): los lee cualquier rol con sesión; cargan, corrigen, marcan «no rige» y dan de baja
// solo administración, que también pide cuántas licencias de Mi espacio incluye uno (…/afectadas, el modal). …/rige va antes que /:id
router.get('/feriados', authMiddleware, listarFeriados);
router.get('/feriados/afectadas', authMiddleware, adminOnly, afectadasPorFeriado);
router.post('/feriados', authMiddleware, adminOnly, crearFeriado);
router.put('/feriados/:id/rige', authMiddleware, adminOnly, cambiarRige);
router.put('/feriados/:id', authMiddleware, adminOnly, corregirFeriado);
router.delete('/feriados/:id', authMiddleware, adminOnly, darDeBajaFeriado);

// =====================================================
// Cambios Pendientes (protegidas - solo admin)
// =====================================================
router.get('/cambios-pendientes/contador', authMiddleware, adminOnly, getContadorPendientes);
router.get('/cambios-pendientes/para-revisar', authMiddleware, adminOnly, getCambiosPendientesParaRevisar);
router.get('/cambios-pendientes/mis-cambios', authMiddleware, adminOnly, getMisCambios);
router.get('/cambios-pendientes/datasets-bloqueados', authMiddleware, adminOnly, getDatasetsConPendientes);
router.get('/cambios-pendientes/:id', authMiddleware, adminOnly, getCambioPendienteById);
router.get('/cambios-pendientes/verificar/:datasetId', authMiddleware, adminOnly, verificarDatasetBloqueado);
router.post('/cambios-pendientes/:id/aprobar', authMiddleware, adminOnly, aprobarCambio);
router.post('/cambios-pendientes/:id/rechazar', authMiddleware, adminOnly, rechazarCambio);

// =====================================================
// Usuarios (panel: admin y superadmin)
// =====================================================
router.get('/usuarios', authMiddleware, adminOnly, listarUsuarios);
router.post('/usuarios', authMiddleware, adminOnly, crearUsuario);
// Licencias (spec 2026-10-15-dias-habiles-licencias-auditoria, 5): antes de /usuarios/:id
router.get('/usuarios/licencias', authMiddleware, adminOnly, listarLicencias);
// Días sin auditor (los advierte el formulario de licencias)
router.get('/usuarios/licencias/sin-auditor', authMiddleware, adminOnly, listarDiasSinAuditor);
router.post('/usuarios/licencias', authMiddleware, adminOnly, crearLicencia);
router.put('/usuarios/licencias/:id', authMiddleware, adminOnly, editarLicencia);
router.post('/usuarios/licencias/:id/anular', authMiddleware, adminOnly, anularLicencia);
router.get('/usuarios/:id', authMiddleware, adminOnly, obtenerUsuario);
router.put('/usuarios/:id', authMiddleware, adminOnly, actualizarUsuario);
router.post('/usuarios/:id/desactivar', authMiddleware, adminOnly, desactivarUsuario);
router.post('/usuarios/:id/reactivar', authMiddleware, adminOnly, reactivarUsuario);
router.post('/usuarios/:id/enviar-acceso', authMiddleware, adminOnly, enviarAcceso);

// =====================================================
// Notificaciones (protegidas - solo admin)
// =====================================================
router.get('/notificaciones/ejecutar', authMiddleware, adminOnly, ejecutarNotificacionesDiarias);
router.post('/notificaciones/prueba-area', authMiddleware, adminOnly, pruebaAvisoArea);
router.get('/notificaciones/verificar-smtp', authMiddleware, adminOnly, verificarSMTP);
router.get('/notificaciones/preview/:tipo', authMiddleware, adminOnly, previewEmail);
router.get('/notificaciones/cambios-pendientes', authMiddleware, adminOnly, ejecutarNotificacionCambiosPendientes);
router.get('/notificaciones/preview-cambios-pendientes', authMiddleware, adminOnly, previewCambiosPendientes);

// Notas Digitales (solo admin)
router.get('/notificaciones/notas-digitales', authMiddleware, adminOnly, listarNotas);
router.get('/notificaciones/notas-digitales/estado', authMiddleware, adminOnly, verEstado);
router.get('/notificaciones/notas-digitales/preview', authMiddleware, adminOnly, verPreview);
router.get('/notificaciones/notas-digitales/preview/pdf', authMiddleware, adminOnly, verPreviewPdf);
router.get('/notificaciones/notas-digitales/preview/anexo', authMiddleware, adminOnly, verPreviewAnexo);
router.post('/notificaciones/notas-digitales/prueba', authMiddleware, adminOnly, enviarPrueba);
router.get('/notificaciones/notas-digitales/config', authMiddleware, adminOnly, verConfig);
router.put('/notificaciones/notas-digitales/config', authMiddleware, adminOnly, guardarConfig);
router.get('/notificaciones/notas-digitales/config/firma', authMiddleware, adminOnly, verFirma);
router.put('/notificaciones/notas-digitales/config/firma', authMiddleware, adminOnly, subirFirma);
router.get('/notificaciones/notas-digitales/config/membrete', authMiddleware, adminOnly, verMembrete);
router.put('/notificaciones/notas-digitales/config/membrete', authMiddleware, adminOnly, subirMembrete);
router.get('/notificaciones/notas-digitales/config/firmantes', authMiddleware, adminOnly, listarFirmantes);
router.put('/notificaciones/notas-digitales/config/firmante', authMiddleware, adminOnly, elegirFirmante);
router.get('/notificaciones/notas-digitales/:id', authMiddleware, adminOnly, obtenerNota);
router.get('/notificaciones/notas-digitales/:id/pdf', authMiddleware, adminOnly, descargarPdf);
router.get('/notificaciones/notas-digitales/:id/anexo', authMiddleware, adminOnly, descargarAnexo);
router.get('/notificaciones/notas-digitales/:id/word', authMiddleware, adminOnly, descargarWord);
router.post('/notificaciones/notas-digitales/:id/reintentar', authMiddleware, adminOnly, reintentarNota);
router.post('/notificaciones/notas-digitales/firmadas/enviar', authMiddleware, adminOnly, enviarNotasFirmadas);
router.post('/notificaciones/notas-digitales/:id/firmada', authMiddleware, adminOnly, subidaDeNotaFirmada, subirNotaFirmada);

// =====================================================
// Reportes PDF (protegidas, para todos los roles con sesión: spec 2026-10-24-metricas-y-reportes, 5 y 6). Avisos del RPAD reemplaza
// al Historial de notificaciones, y el Cumplimiento ya no está
// =====================================================
router.get('/reportes/estado-general', authMiddleware, reporteEstadoGeneral);
router.get('/reportes/avisos', authMiddleware, reporteAvisos);
router.get('/reportes/por-area/:areaId', authMiddleware, reportePorArea);
router.get('/reportes/agenda', authMiddleware, reporteAgenda);
router.get('/reportes/para-completar', authMiddleware, reporteParaCompletar);
router.get('/reportes/informe-anual', authMiddleware, reporteInformeAnual);
router.get('/reportes/ciclo-de-vida', authMiddleware, reporteCicloDeVida);

// =====================================================
// Seguimiento del dataset (protegidas, para todos los roles con sesión)
// =====================================================
router.get('/seguimiento', authMiddleware, listarSeguimiento);
router.get('/seguimiento/:id/pdf', authMiddleware, descargarSeguimientoPdf);
router.get('/seguimiento/:id', authMiddleware, verSeguimiento);

// =====================================================
// Métricas (protegidas, para todos los roles con sesión: spec 2026-10-24-metricas-y-reportes, 2.3)
// =====================================================
router.get('/metricas', authMiddleware, verMetricas);
router.get('/metricas/pdf', authMiddleware, descargarMetricasPdf);

// =====================================================
// Notas DGMIT (protegidas: administración y el colaborador; corregir y anular, quien la cargó o administración)
// =====================================================
router.get('/notas-dgmit', authMiddleware, cargaNotasDgmit, listarNotasDgmit);
router.post('/notas-dgmit', authMiddleware, cargaNotasDgmit, cargarNotaDgmit);
router.put('/notas-dgmit/:id', authMiddleware, cargaNotasDgmit, corregirNotaDgmit);
router.post('/notas-dgmit/:id/anular', authMiddleware, cargaNotasDgmit, anularNotaDgmit);

// =====================================================
// Generador de notas (protegidas: administración y el colaborador, los que cargan notas DGMIT; spec 2026-10-24-generador-de-notas)
// =====================================================
router.get('/notas/areas', authMiddleware, usaGeneradorDeNotas, listarAreasDelGenerador);
router.get('/notas/areas/:id', authMiddleware, usaGeneradorDeNotas, verAreaDelGenerador);
router.get('/notas/membrete', authMiddleware, usaGeneradorDeNotas, verMembreteDelGenerador);
router.post('/notas/vista-previa', authMiddleware, usaGeneradorDeNotas, verVistaPrevia);
router.post('/notas/generar', authMiddleware, usaGeneradorDeNotas, generarNota);

// =====================================================
// El dato de la quincena: el POST de Datito (spec 2026-11-07-dato-quincena, 4), con su token y no con una sesión. El
// límite de pedidos va antes del token, y el token antes de leer el multipart
// =====================================================
router.post('/dato-quincena/ediciones', limiteDatoQuincena, tokenDelDatoQuincena, subidaDelDatoQuincena, recibirEdicion);
// Las lecturas (spec 9): cualquier rol con sesión, como las de Proyectos; el token del bot no es un JWT y acá no sirve
router.get('/dato-quincena/ediciones', authMiddleware, listar);
router.get('/dato-quincena/ediciones/:id', authMiddleware, ver);
router.get('/dato-quincena/ediciones/:id/archivos/:campo', authMiddleware, descargar);
// El correo (spec 2026-11-12-dato-quincena-correo, 9 y 12): la configuración, la lista, el estado por persona, reenviar y la
// prueba, solo administración
router.get('/dato-quincena/correo', authMiddleware, adminOnly, verCorreo);
router.put('/dato-quincena/correo/envio', authMiddleware, adminOnly, cambiarEnvio);
router.put('/dato-quincena/correo/destinatarios', authMiddleware, adminOnly, cambiarDestinatarios);
router.get('/dato-quincena/ediciones/:id/correo', authMiddleware, adminOnly, verCorreoDeLaEdicion);
router.post('/dato-quincena/ediciones/:id/reenvios', authMiddleware, adminOnly, reenviarEdicion);
router.post('/dato-quincena/ediciones/:id/prueba', authMiddleware, adminOnly, mandarPruebaDeLaEdicion);
// La principal del equipo elegida a mano (spec 2026-11-21-dato-quincena-principal-equipo, 2): queda para una pestaña con la página
// anterior y, desde la votación, contesta 409 sin escribir; sigue siendo de administración
router.put('/dato-quincena/ediciones/:id/principal-equipo', authMiddleware, adminOnly, elegirPrincipalDelEquipo);
// La votación de la principal del equipo (spec 2026-11-23-dato-quincena-principal-votacion, 3): cualquier rol con sesión, porque el
// permiso es estar en la foto de la edición y no el rol
router.put('/dato-quincena/ediciones/:id/voto', authMiddleware, votar);

// =====================================================
// Datito en Datasets (spec 2026-11-30-datito-en-datasets, 2, 6 y 7): el estado y las preguntas, públicos con sesionOpcional (en
// piloto, solo administración); «¿Te sirvió?», público. Las dos que escriben pasan antes por la barrera en memoria. La
// configuración (Configuración → Datito), solo administración
// =====================================================
router.get('/datito/estado', sesionOpcional, estadoDeDatito);
router.post('/datito/preguntar', limiteDatito, sesionOpcional, preguntarADatito);
router.post('/datito/sirvio', limiteDatito, votarRespuesta);
router.get('/datito/config', authMiddleware, adminOnly, leerConfigDeDatito);
router.put('/datito/config', authMiddleware, adminOnly, cambiarConfigDeDatito);
router.delete('/datito/fallidas/:id', authMiddleware, adminOnly, borrarFallidaDeDatito);
// Configuración → «Fichas de Datito» (spec 2026-12-01-datito-fichas-y-cuentas, 4.3): solo administración, también con Datito
// apagado. Abrir es un POST porque escribe (el borrador, el estado, la propuesta de los nombres)
router.get('/datito/fichas', authMiddleware, adminOnly, verFichasDeDatito);
router.post('/datito/fichas/:recurso_id/abrir', authMiddleware, adminOnly, abrirFichaDeDatito);
router.put('/datito/fichas/:recurso_id', authMiddleware, adminOnly, cambiarFichaDeDatito);

// =====================================================
// Cron (protegido por clave secreta)
// =====================================================
router.get('/cron/notificaciones', cronAuth, ejecutarNotificacionesDiarias);
router.get('/cron/cambios-pendientes', cronAuth, ejecutarNotificacionCambiosPendientes);
// Los recordatorios de la agenda de Mi espacio: una Tarea Cron cada media hora (*/30)
router.get('/cron/eventos', cronAuth, ejecutarRecordatoriosDeEventos);

// =====================================================
// Gestión: Métricas y Proyectos (protegidas)
// =====================================================

// Métricas (lectura: todos los autenticados; escritura: solo admin)
router.get('/gestion/metricas', authMiddleware, getMetricasAutomaticas);
router.get('/gestion/metricas/csv', authMiddleware, exportarMetricasCSV);
router.get('/gestion/metricas-manuales', authMiddleware, getMetricasManuales);
router.post('/gestion/metricas-manuales', authMiddleware, adminOnly, createMetricaManual);
router.delete('/gestion/metricas-manuales/:id', authMiddleware, adminOnly, deleteMetricaManual);

// Proyectos (lectura: todos los autenticados; escritura: solo admin)
router.get('/gestion/proyectos', authMiddleware, getProyectos);
router.get('/gestion/proyectos/:id', authMiddleware, getProyectoById);
router.post('/gestion/proyectos', authMiddleware, adminOnly, createProyecto);
router.put('/gestion/proyectos/:id', authMiddleware, adminOnly, updateProyecto);
router.delete('/gestion/proyectos/:id', authMiddleware, adminOnly, deleteProyecto);

// Logros del Área (hitos sin proyecto, solo admin)
router.post('/gestion/logros', authMiddleware, adminOnly, createLogro);

// Hitos (solo admin)
router.post('/gestion/proyectos/:proyecto_id/hitos', authMiddleware, adminOnly, createHito);
router.put('/gestion/hitos/:id', authMiddleware, adminOnly, updateHito);
router.delete('/gestion/hitos/:id', authMiddleware, adminOnly, deleteHito);

// Documentos de proyecto y archivos de hitos: suben y borran solo admin; descargan todos los autenticados. Antes de que multer lea el
// pedido, prepararSubida… valida el id, que el proyecto o el hito existan y que queden lugares (sin escribir nada si no)
router.post('/gestion/proyectos/:id/documentos', authMiddleware, adminOnly, prepararSubidaProyecto, subida('proyecto'), uploadProyectoDocumentos);
router.get('/gestion/proyectos/:id/documentos/:docId/descargar', authMiddleware, descargarProyectoDocumento);
router.delete('/gestion/proyectos/:id/documentos/:docId', authMiddleware, adminOnly, deleteProyectoDocumento);
router.post('/gestion/hitos/:id/archivos', authMiddleware, adminOnly, prepararSubidaHito, subida('hito'), uploadHitoArchivos);
router.get('/gestion/hitos/:id/archivos/:archivoId/descargar', authMiddleware, descargarHitoArchivo);
router.delete('/gestion/hitos/:id/archivos/:archivoId', authMiddleware, adminOnly, deleteHitoArchivo);

// Timeline (todos los autenticados)
router.get('/gestion/timeline', authMiddleware, getTimeline);

export default router;

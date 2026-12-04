/**
 * Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, 2, 6 y 7): las rutas de /api/datito.
 *
 * - `estadoDeDatito` (GET /datito/estado, público con sesionOpcional): `{ disponible }` y, si lo está para quien mira, los
 *   límites vigentes. El navegador no dibuja nada de Datito si no está disponible.
 * - `preguntarADatito` (POST /datito/preguntar, público con sesionOpcional y limiteDatito): valida el cuerpo (400) y sigue el
 *   recorrido de services/datito.js.
 * - `votarRespuesta` (POST /datito/sirvio, público con limiteDatito): «¿Te sirvió?».
 * - `leerConfigDeDatito`, `cambiarConfigDeDatito` y `borrarFallidaDeDatito`: Configuración → Datito, solo administración
 *   (authMiddleware y adminOnly). La clave de la API nunca sale: solo si está.
 *
 * Cada una dispara la limpieza a demanda (a lo sumo una vez por hora, spec 6) sin esperarla: un error de la limpieza solo va a
 * la consola. La clave se lee en cada pedido (ANTHROPIC_API_KEY): sin ella, Datito no está para nadie. Un 500 dice un mensaje
 * fijo por operación (el de preguntar, el de «no disponible») y la consola solo el código y el mensaje del error: nunca la
 * pregunta ni la clave.
 */
import { ipKeyGenerator } from 'express-rate-limit';
import { ahoraArgentina } from '../services/notasDigitalesCalendario.js';
import { esAdmin } from '../services/usuariosReglas.js';
import { idPositivo } from '../services/proyectosReglas.js';
import { disponible, validarPedido, validarCambioDeConfig, gastoEstimado } from '../services/datitoReglas.js';
import * as datos from '../services/datitoDatos.js';
import { catalogoDeDatito, datasetActivo, basePortal, archivoGuardado } from '../services/datitoCatalogo.js';
import { bajarArchivo, leerArchivo } from '../services/datitoArchivos.js';
import { crearModelo, sdkListo } from '../services/datitoModelo.js';
import { responderPregunta, registrarVoto, CUERPO_NO_DISPONIBLE } from '../services/datito.js';

const MENSAJE_AL_VER_EL_ESTADO = 'Error al consultar el estado de Datito';
const MENSAJE_AL_VOTAR = 'Error al registrar si la respuesta sirvió';
const MENSAJE_AL_VER_LA_CONFIG = 'Error al obtener la configuración de Datito';
const MENSAJE_AL_GUARDAR_LA_CONFIG = 'Error al guardar la configuración de Datito';
const MENSAJE_AL_BORRAR = 'Error al borrar la pregunta';
const NO_EXISTE_LA_PREGUNTA = 'No existe esa pregunta.';

const registrarError = (mensaje, error) => console.error(mensaje, error?.code ?? '', error?.message ?? '');

// Un 500 con el mensaje fijo de la operación
const errorInterno = (res, mensaje, error) => {
  registrarError(mensaje, error);
  if (!res.headersSent) res.status(500).json({ success: false, error: mensaje });
};

// La limpieza a demanda (spec 6), sin esperarla para responder
const limpiar = () => {
  datos.limpiarSiToca(ahoraArgentina()).catch((error) => registrarError('Datito: no se pudo hacer la limpieza.', error));
};

// La clave de la API, leída en cada pedido: sin ella (o en blanco), Datito no está para nadie
const claveDeLaApi = () => {
  const clave = process.env.ANTHROPIC_API_KEY;
  return typeof clave === 'string' && clave.trim() !== '' ? clave : null;
};

// Una propiedad propia del cuerpo (nada heredado de un prototipo)
const delCuerpo = (cuerpo, clave) => (cuerpo !== null && typeof cuerpo === 'object' && !Array.isArray(cuerpo)
  && Object.hasOwn(cuerpo, clave) ? cuerpo[clave] : undefined);

/** GET /api/datito/estado: `{ disponible: true, limites }` o `{ disponible: false }`. */
export const estadoDeDatito = async (req, res) => {
  limpiar();
  try {
    const { estado, limites } = await datos.leerConfig();
    const esta = disponible({ estado, hayClave: claveDeLaApi() !== null, esAdmin: esAdmin(req.user?.rol) });
    res.json({ success: true, data: esta ? { disponible: true, limites } : { disponible: false } });
  } catch (error) {
    errorInterno(res, MENSAJE_AL_VER_EL_ESTADO, error);
  }
};

// Lo que el recorrido usa en este pedido: el modelo se arma con la clave de ahora (DATITO_MODELO elige el modelo y
// DATITO_ANTHROPIC_BASE_URL, solo en los tests, el doble de la API; ANTHROPIC_BASE_URL nunca se lee: la ponen algunas
// herramientas, y desviaría la clave, Ruling 59). Sin el SDK instalado (un despliegue a medias), sin modelo: «no disponible»,
// antes de contar la pregunta (Ruling 61)
const dependencias = async (ahora) => {
  const clave = claveDeLaApi();
  const base = basePortal();
  const conModelo = clave !== null && await sdkListo();
  return {
    datos,
    catalogo: { cargar: () => catalogoDeDatito({ ahora, base }), existe: datasetActivo },
    archivos: { bajar: (url) => bajarArchivo(url, { base }), leer: leerArchivo },
    modelo: conModelo ? crearModelo({
      apiKey: clave, modelo: process.env.DATITO_MODELO, baseURL: process.env.DATITO_ANTHROPIC_BASE_URL
    }) : null,
    secreto: process.env.JWT_SECRET,
    hayClave: clave !== null
  };
};

/**
 * POST /api/datito/preguntar (`{ pregunta, memoria?, dataset_id?, recurso_id?, persona }`; `recurso_id`, con `dataset_id`, es el
 * archivo de «Buscar en este»): 400 con el mensaje y el campo si el cuerpo no sirve, sin llamar al modelo; si no, lo que
 * responda el recorrido (200; 404 si no existe el dataset o si el archivo no es un legible de ese dataset; 429 o 503). Un error
 * inesperado, 500 con el texto de «no disponible».
 */
export const preguntarADatito = async (req, res) => {
  limpiar();
  const validado = validarPedido(req.body);
  if (!validado.ok) return res.status(400).json({ success: false, error: validado.mensaje, campo: validado.campo });
  try {
    const ahora = ahoraArgentina();
    // La conexión, como la cuenta la barrera: una IPv6, por su /56 (Ruling 42), que alcanza a una casa o una oficina
    const ip = ipKeyGenerator(String(req.ip ?? ''), 56);
    const { status, cuerpo } = await responderPregunta(
      { pedido: validado.pedido, esAdmin: esAdmin(req.user?.rol), ip, ahora }, await dependencias(ahora)
    );
    res.status(status).json(cuerpo);
  } catch (error) {
    registrarError('Datito: error al responder una pregunta.', error);
    if (!res.headersSent) res.status(500).json({ ...CUERPO_NO_DISPONIBLE });
  }
};

/**
 * POST /api/datito/sirvio (`{ respuesta_id, pregunta, util }`): 200 `{ contado }` o 400. El archivo de un «No» sale del catálogo
 * guardado (archivoGuardado): votar nunca le pide nada al portal.
 */
export const votarRespuesta = async (req, res) => {
  limpiar();
  try {
    const { status, cuerpo } = await registrarVoto({
      respuesta_id: delCuerpo(req.body, 'respuesta_id'), pregunta: delCuerpo(req.body, 'pregunta'), util: delCuerpo(req.body, 'util'),
      ahora: ahoraArgentina()
    }, { datos, secreto: process.env.JWT_SECRET, catalogo: { archivo: archivoGuardado } });
    res.status(status).json(cuerpo);
  } catch (error) {
    errorInterno(res, MENSAJE_AL_VOTAR, error);
  }
};

// El uso de un mes, con el gasto estimado (Ruling 3)
const conGasto = (uso) => ({ ...uso, gasto: gastoEstimado(uso) });

// La configuración y el resumen, en snake_case (Ruling 2): lo que devuelven el GET y el PUT
const configuracion = async () => {
  const config = await datos.leerConfig();
  const { mes, mesAnterior, masConsultados, fallidas, fallidasTotal, archivosFallidos } = await datos.resumen(
    ahoraArgentina().slice(0, 10)
  );
  return {
    estado: config.estado,
    limites: config.limites,
    hay_clave: claveDeLaApi() !== null,
    cambiado_por: config.cambiadoPor === null ? null : config.cambiadoPorNombre,
    cambiado_at: config.cambiadoAt,
    resumen: {
      mes: conGasto(mes),
      mes_anterior: conGasto(mesAnterior),
      mas_consultados: masConsultados,
      fallidas,
      fallidas_total: fallidasTotal,
      archivos_fallidos: archivosFallidos
    }
  };
};

/**
 * GET /api/datito/config: `{ estado, limites, hay_clave, cambiado_por (el nombre o null), cambiado_at, resumen: { mes,
 * mes_anterior (las columnas de datito_uso y `gasto`, en USD sin impuestos), mas_consultados, fallidas, fallidas_total,
 * archivos_fallidos } }`. Cada fila de `fallidas`, `{ id, creada, pregunta, motivo, dataset_id, titulo, archivo, formato, url,
 * buscado, respuesta }` (el archivo leído, lo buscado en él y qué respondió Datito, en la que no sirvió: spec
 * 2026-12-03-datito-mejoras-entrega-1, sección 6); cada una de `archivos_fallidos` (hasta 100, de más a menos veces),
 * `{ recurso_id, motivo, dataset_id, titulo, nombre, formato, url, veces, ultima }`.
 */
export const leerConfigDeDatito = async (req, res) => {
  limpiar();
  try {
    res.json({ success: true, data: await configuracion() });
  } catch (error) {
    errorInterno(res, MENSAJE_AL_VER_LA_CONFIG, error);
  }
};

/**
 * PUT /api/datito/config (`{ estado?, limites?: { persona_hora?, conexion_hora?, sitio_dia? } }`): cambia lo que llega y anota
 * quién y cuándo; lo que no llega no se toca, y un cuerpo sin cambios no escribe nada (Ruling 12). 400 con el mensaje y el campo
 * si un valor no sirve. Responde la configuración, como el GET.
 */
export const cambiarConfigDeDatito = async (req, res) => {
  limpiar();
  const validado = validarCambioDeConfig(req.body);
  if (!validado.ok) return res.status(400).json({ success: false, error: validado.mensaje, campo: validado.campo });
  try {
    await datos.guardarConfig(validado.cambios, req.user.userId, ahoraArgentina());
    res.json({ success: true, data: await configuracion() });
  } catch (error) {
    errorInterno(res, MENSAJE_AL_GUARDAR_LA_CONFIG, error);
  }
};

/** DELETE /api/datito/fallidas/:id: borrado real. Un id inválido o que no existe, 404. */
export const borrarFallidaDeDatito = async (req, res) => {
  limpiar();
  const id = idPositivo(req.params.id);
  if (id === null) return res.status(404).json({ success: false, error: NO_EXISTE_LA_PREGUNTA });
  try {
    if (!(await datos.borrarFallida(id))) return res.status(404).json({ success: false, error: NO_EXISTE_LA_PREGUNTA });
    res.json({ success: true, data: { id } });
  } catch (error) {
    errorInterno(res, MENSAJE_AL_BORRAR, error);
  }
};

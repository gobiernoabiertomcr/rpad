/**
 * Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, 2, 6 y 7): las rutas de /api/datito.
 *
 * - `estadoDeDatito` (GET /datito/estado, público con sesionOpcional): `{ disponible }` y, si lo está para quien mira, los
 *   límites vigentes y si las cuentas están disponibles (`cuentas`). El navegador no dibuja nada de Datito si no está disponible.
 * - `preguntarADatito` (POST /datito/preguntar, público con sesionOpcional y limiteDatito): valida el cuerpo (400) y sigue el
 *   recorrido de services/datito.js.
 * - `votarRespuesta` (POST /datito/sirvio, público con limiteDatito): «¿Te sirvió?».
 * - `leerConfigDeDatito`, `cambiarConfigDeDatito` y `borrarFallidaDeDatito`: Configuración → Datito, solo administración
 *   (authMiddleware y adminOnly). La clave de la API nunca sale: solo si está.
 * - `verFichasDeDatito`, `abrirFichaDeDatito` y `cambiarFichaDeDatito`: Configuración → «Fichas de Datito» (spec
 *   2026-12-01-datito-fichas-y-cuentas, 4.3), solo administración (authMiddleware y adminOnly), también con Datito apagado.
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
import { disponible, cuentasDisponibles, validarPedido, validarCambioDeConfig, gastoEstimado } from '../services/datitoReglas.js';
import * as datos from '../services/datitoDatos.js';
import { catalogoDeDatito, datasetActivo, basePortal, nombresDeLosArchivos } from '../services/datitoCatalogo.js';
import { bajarArchivo, leerArchivo } from '../services/datitoArchivos.js';
import { crearModelo, sdkListo } from '../services/datitoModelo.js';
import { MENSAJES_DEL_CUERPO } from '../middleware/cuerpo.js';
import {
  responderPregunta, registrarVoto, listarFichas, abrirFicha, guardarFichaDeDatito, CUERPO_NO_DISPONIBLE
} from '../services/datito.js';

const MENSAJE_AL_VER_EL_ESTADO = 'Error al consultar el estado de Datito';
const MENSAJE_AL_VOTAR = 'Error al registrar si la respuesta sirvió';
const MENSAJE_AL_VER_LA_CONFIG = 'Error al obtener la configuración de Datito';
const MENSAJE_AL_GUARDAR_LA_CONFIG = 'Error al guardar la configuración de Datito';
const MENSAJE_AL_BORRAR = 'Error al borrar la pregunta';
const MENSAJE_AL_VER_LAS_FICHAS = 'Error al obtener las fichas de Datito';
const MENSAJE_AL_ABRIR_LA_FICHA = 'Error al abrir la ficha';
const MENSAJE_AL_GUARDAR_LA_FICHA = 'Error al guardar la ficha';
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

/**
 * GET /api/datito/estado: `{ disponible: true, limites, cuentas }` o `{ disponible: false }`. `cuentas` (true o false) dice si
 * las cuentas están disponibles para quien mira (spec 2026-12-01-datito-fichas-y-cuentas, 1 y 3.1), con la misma sesión que
 * decide `disponible`: el panel elige con el true literal el renglón de la bienvenida.
 */
export const estadoDeDatito = async (req, res) => {
  limpiar();
  try {
    const { estado, cuentas, limites } = await datos.leerConfig();
    const quienMira = { estado, hayClave: claveDeLaApi() !== null, esAdmin: esAdmin(req.user?.rol) };
    res.json({
      success: true,
      data: disponible(quienMira)
        ? { disponible: true, limites, cuentas: cuentasDisponibles({ ...quienMira, cuentas }) }
        : { disponible: false }
    });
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

// Lo que usan las fichas (Ruling 31, 5): el catálogo y los archivos como una pregunta, y el modelo solo a pedido
// (`cargarModelo`, que abrir llama cuando va a proponer los nombres): abrir una ficha que no lo necesita, la lista y el
// guardado no cargan el SDK. Sin la clave o sin el SDK, el modelo es null
const dependenciasDeLasFichas = (ahora) => {
  const base = basePortal();
  return {
    datos,
    catalogo: { cargar: () => catalogoDeDatito({ ahora, base }), existe: datasetActivo },
    archivos: { bajar: (url) => bajarArchivo(url, { base }), leer: leerArchivo },
    cargarModelo: async () => {
      const clave = claveDeLaApi();
      if (clave === null || !(await sdkListo())) return null;
      return crearModelo({ apiKey: clave, modelo: process.env.DATITO_MODELO, baseURL: process.env.DATITO_ANTHROPIC_BASE_URL });
    }
  };
};

// Lo que devuelve un servicio de las fichas: `{ status, cuerpo }`, o `{ status: 400, errores }` con los errores por campo, que
// van con el mensaje de un cuerpo que no se puede usar (middleware/cuerpo.js)
const responderLaFicha = (res, { status, cuerpo, errores }) => (errores === undefined
  ? res.status(status).json(cuerpo)
  : res.status(400).json({ success: false, error: MENSAJES_DEL_CUERPO[400], errores }));

/**
 * POST /api/datito/preguntar (`{ pregunta, memoria?, dataset_id?, persona }`): 400 con el mensaje y el campo si el cuerpo no
 * sirve, sin llamar al modelo; si no, lo que responda el recorrido (200, 404, 429 o 503). Un error inesperado, 500 con el texto
 * de «no disponible». Si quien pregunta es administración decide también si las cuentas están disponibles (en piloto).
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

/** POST /api/datito/sirvio (`{ respuesta_id, pregunta, util }`): 200 `{ contado }` o 400. */
export const votarRespuesta = async (req, res) => {
  limpiar();
  try {
    const { status, cuerpo } = await registrarVoto({
      respuesta_id: delCuerpo(req.body, 'respuesta_id'), pregunta: delCuerpo(req.body, 'pregunta'), util: delCuerpo(req.body, 'util'),
      ahora: ahoraArgentina()
    }, { datos, secreto: process.env.JWT_SECRET });
    res.status(status).json(cuerpo);
  } catch (error) {
    errorInterno(res, MENSAJE_AL_VOTAR, error);
  }
};

// El uso de un mes, con el gasto estimado (Ruling 3)
const conGasto = (uso) => ({ ...uso, gasto: gastoEstimado(uso) });

// Cada fallida con el nombre de su archivo (`archivo`, o null), del catálogo guardado (Ruling 2 de la entrega 2): sin pedir el
// portal, y solo si alguna tiene archivo
const conLosArchivos = async (fallidas) => {
  const nombres = fallidas.some((fallida) => fallida.recurso_id !== null) ? await nombresDeLosArchivos() : new Map();
  return fallidas.map((fallida) => ({
    ...fallida, archivo: fallida.recurso_id === null ? null : (nombres.get(fallida.recurso_id) ?? null)
  }));
};

// La configuración y el resumen, en snake_case (Ruling 2): lo que devuelven el GET y el PUT
const configuracion = async () => {
  const config = await datos.leerConfig();
  const { mes, mesAnterior, masConsultados, fallidas, fallidasTotal } = await datos.resumen(ahoraArgentina().slice(0, 10));
  return {
    estado: config.estado,
    cuentas: config.cuentas,
    limites: config.limites,
    hay_clave: claveDeLaApi() !== null,
    cambiado_por: config.cambiadoPor === null ? null : config.cambiadoPorNombre,
    cambiado_at: config.cambiadoAt,
    resumen: {
      mes: conGasto(mes),
      mes_anterior: conGasto(mesAnterior),
      mas_consultados: masConsultados,
      fallidas: await conLosArchivos(fallidas),
      fallidas_total: fallidasTotal
    }
  };
};

/**
 * GET /api/datito/config: `{ estado, cuentas, limites, hay_clave, cambiado_por (el nombre o null), cambiado_at, resumen: { mes,
 * mes_anterior (las columnas de datito_uso y `gasto`, en USD sin impuestos), mas_consultados, fallidas (cada una con su
 * `recurso_id` y el nombre de su archivo, `archivo`, del catálogo guardado; o null), fallidas_total } }`. `cuentas` es el
 * interruptor de las cuentas (spec 2026-12-01, 4.2): apagadas, piloto o publicas.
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
 * PUT /api/datito/config (`{ estado?, cuentas?, limites?: { persona_hora?, conexion_hora?, sitio_dia? } }`): cambia lo que llega
 * y anota quién y cuándo; lo que no llega no se toca (la pestaña de la entrega 1 no manda las cuentas), y un cuerpo sin cambios
 * no escribe nada (Ruling 12). 400 con el mensaje y el campo si un valor no sirve. Responde la configuración, como el GET.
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

/** GET /api/datito/fichas: los archivos que pueden tener ficha, con su estado y sus pedidas (`listarFichas`). */
export const verFichasDeDatito = async (req, res) => {
  limpiar();
  try {
    const ahora = ahoraArgentina();
    responderLaFicha(res, await listarFichas({ ahora }, dependenciasDeLasFichas(ahora)));
  } catch (error) {
    errorInterno(res, MENSAJE_AL_VER_LAS_FICHAS, error);
  }
};

/**
 * POST /api/datito/fichas/:recurso_id/abrir: lee el archivo, arma el borrador si falta y, la primera vez, le pide los nombres
 * a Haiku (`abrirFicha`). 200 o 404; un error inesperado, 500 con el mensaje fijo.
 */
export const abrirFichaDeDatito = async (req, res) => {
  limpiar();
  try {
    const ahora = ahoraArgentina();
    responderLaFicha(res, await abrirFicha({ recursoId: req.params.recurso_id, ahora }, dependenciasDeLasFichas(ahora)));
  } catch (error) {
    errorInterno(res, MENSAJE_AL_ABRIR_LA_FICHA, error);
  }
};

/**
 * PUT /api/datito/fichas/:recurso_id (`{ ficha, forma, revisada }`): guarda la ficha, marcada revisada o sin revisar
 * (`guardarFichaDeDatito`). 200, 400 (`{ error, errores: [{ campo, mensaje }] }`), 404, 409 o 503; un error inesperado, 500
 * con el mensaje fijo.
 */
export const cambiarFichaDeDatito = async (req, res) => {
  limpiar();
  try {
    const ahora = ahoraArgentina();
    responderLaFicha(res, await guardarFichaDeDatito(
      { recursoId: req.params.recurso_id, cuerpo: req.body, usuarioId: req.user.userId, ahora }, dependenciasDeLasFichas(ahora)
    ));
  } catch (error) {
    errorInterno(res, MENSAJE_AL_GUARDAR_LA_FICHA, error);
  }
};

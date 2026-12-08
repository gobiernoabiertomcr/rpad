// El resumen público (spec 2026-12-06-resumen-publico): GET /api/resumen-publico, sin sesión, para una pantalla chica. Devuelve
// en una sola respuesta, ya calculado con las reglas del servidor, hoy y si es día hábil, el próximo feriado, la tasa y los
// totales de los datasets, los vencimientos por fecha, las últimas novedades y la agenda de tres meses (spec
// 2026-12-08-resumen-publico-agenda: los feriados, los eventos Laboral de Mi espacio y las fechas del dato de la quincena). Nada
// de áreas, de contactos ni de usuarios; de un Laboral, su título entero y nunca su detalle, quién lo creó ni con quién.
// Las reglas son puras (services/resumenPublicoReglas.js) y las lecturas están en services/resumenPublicoDatos.js. Hoy es el
// día de ahoraArgentina(): un solo instante para todo el pedido. El límite de pedidos lo pone la ruta (limiteResumenPublico).
import { ahoraArgentina } from '../services/notasDigitalesCalendario.js';
import { leerLoDelResumen } from '../services/resumenPublicoDatos.js';
import { resumenPublico } from '../services/resumenPublicoReglas.js';

export const verResumenPublico = async (req, res) => {
  try {
    const ahora = ahoraArgentina();
    const hoy = ahora.slice(0, 10);
    res.json({ success: true, data: resumenPublico({ hoy, ...(await leerLoDelResumen({ hoy, ahora })) }) });
  } catch (error) {
    console.error('Error armando el resumen público:', error);
    res.status(500).json({ success: false, error: 'Error al obtener el resumen' });
  }
};

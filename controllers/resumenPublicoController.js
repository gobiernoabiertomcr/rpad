// El resumen público (spec 2026-12-06-resumen-publico): GET /api/resumen-publico, sin sesión, para una pantalla chica. Devuelve
// en una sola respuesta, ya calculado con las reglas del servidor, hoy y si es día hábil, el próximo feriado, la tasa y los
// totales de los datasets, los vencimientos por fecha y las últimas novedades. Nada de áreas ni de personas.
// Las reglas son puras (services/resumenPublicoReglas.js) y las lecturas están en services/resumenPublicoDatos.js. Hoy es
// hoyArgentina(). El límite de pedidos lo pone la ruta (limiteResumenPublico).
import { hoyArgentina } from '../services/notasDigitalesCalendario.js';
import { leerLoDelResumen } from '../services/resumenPublicoDatos.js';
import { resumenPublico } from '../services/resumenPublicoReglas.js';

export const verResumenPublico = async (req, res) => {
  try {
    const hoy = hoyArgentina();
    res.json({ success: true, data: resumenPublico({ hoy, ...(await leerLoDelResumen()) }) });
  } catch (error) {
    console.error('Error armando el resumen público:', error);
    res.status(500).json({ success: false, error: 'Error al obtener el resumen' });
  }
};

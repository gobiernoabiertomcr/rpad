/**
 * Datito en Datasets, entrega 2 (spec 2026-12-01-datito-fichas-y-cuentas, secciones 2.2 y 3.3): cómo se lee un número de un
 * archivo del portal, en un solo lugar (Ruling 7). Lo usan el borrador de la ficha (datitoFichas.js: qué columna es un Número
 * y qué formato tiene) y las cuentas (datitoCuentas.js: qué se suma). Puro, y no importa de ninguno de los dos.
 *
 * Todo lo que lee el lector es texto. Un CSV escribe «1.234.567,89», «123456,78» o «1234.56», según el archivo: el formato de
 * cada columna lo dice la ficha. Lo de un XLSX o un GeoJSON llega siempre con punto decimal (`String(n)` del lector).
 */

// Sin dato: vacío o «-» (el lector ya recortó los espacios de cada celda). No es una falla: no entra y no se cuenta
export const tieneDato = (valor) => typeof valor === 'string' && valor !== '' && valor !== '-';

// Lo que se saca antes de leer un número: $, % y los espacios; el menos tipográfico es un menos
export const limpiarNumero = (texto) => texto.replace(/[$%\s]/g, '').replace(/^−/, '-');

// Con coma: «1.234.567,89», «123456,78» o «1.234»; con punto (y lo de un XLSX o un GeoJSON): «1234.5» o «1e-7». Los miles con
// punto nunca empiezan con un cero: «0.845» es un decimal (un coeficiente), no 845
export const CON_COMA = /^-?([1-9]\d{0,2}(\.\d{3})+|\d+)(,\d+)?$/;
export const CON_PUNTO = /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i;
// Lo que solo se escribe con coma decimal (una coma con decimales, o dos puntos de miles o más) y lo que solo se escribe con
// punto decimal (un punto que no deja tres cifras de miles: «1.234» puede ser cualquiera de los dos; «0.845», solo punto)
export const SOLO_CON_COMA = /^-?([1-9]\d{0,2}(\.\d{3})+|\d+),\d+$|^-?[1-9]\d{0,2}(\.\d{3}){2,}$/;
export const SOLO_CON_PUNTO = /^-?\d+\.\d+$/;
export const PUNTO_DE_MILES = /^-?[1-9]\d{0,2}\.\d{3}$/;

/**
 * El número de una celda: `{ valor }`, 'sin_dato' (vacío, «-» o algo que no es texto) o 'sin_numero' (tiene dato y no se
 * lee). `formato` es 'coma' («1.234,56») o, con cualquier otro valor, 'punto' («1234.56»). Nunca tira. Un -0 es 0.
 */
export const leerNumero = (texto, formato) => {
  if (!tieneDato(texto)) return 'sin_dato';
  const limpio = limpiarNumero(texto);
  if (formato === 'coma') {
    if (!CON_COMA.test(limpio)) return 'sin_numero';
    const valor = Number(limpio.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(valor) ? { valor: valor + 0 } : 'sin_numero';
  }
  if (!CON_PUNTO.test(limpio)) return 'sin_numero';
  const valor = Number(limpio);
  return Number.isFinite(valor) ? { valor: valor + 0 } : 'sin_numero';
};

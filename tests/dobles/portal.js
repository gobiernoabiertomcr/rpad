// El portal falso de datos abiertos para los tests de Datito (spec 2026-11-30-datito-en-datasets, 3 y 10): un servidor HTTP local
// que contesta el package_search de CKAN con los paquetes que se le dan y sirve archivos inventados. Ningún test baja nada del
// portal de verdad: el servidor de prueba lo recibe en DATITO_PORTAL_URL. Los paquetes, los nombres y las cifras son inventados.
import http from 'node:http';

/**
 * Levanta el portal en un puerto libre de 127.0.0.1. Devuelve `{ url, pedidos, cambiar(opciones), cerrar() }`:
 * - `paquetes`: la lista de paquetes de CKAN que devuelve /api/3/action/package_search, o una función de la URL del portal que
 *   la devuelve (los recursos apuntan a sus archivos); null, un 500;
 * - `archivos`: `{ '/ruta': respuesta }`, con `respuesta` un Buffer o un texto (un 200), o `{ estado, cuerpo, esperar,
 *   encabezados }` (`esperar`, en milisegundos, antes de contestar);
 * - `pedidos`: las rutas pedidas, con su query, en orden.
 * `cambiar({ paquetes, archivos })` reemplaza lo que se pase.
 */
export const iniciarPortalFalso = async ({ paquetes = [], archivos = {} } = {}) => {
  let losPaquetes = paquetes;
  let losArchivos = archivos;
  const pedidos = [];
  const esperas = new Set();
  let url;

  const enviar = (res, estado, cuerpo, encabezados = {}) => {
    if (res.destroyed || res.writableEnded) return;
    res.writeHead(estado, encabezados);
    res.end(cuerpo);
  };

  const servidor = http.createServer((req, res) => {
    const pedido = new URL(req.url, 'http://portal');
    pedidos.push(`${pedido.pathname}${pedido.search}`);
    if (req.method !== 'GET') return enviar(res, 405, '');

    if (pedido.pathname === '/api/3/action/package_search') {
      const lista = typeof losPaquetes === 'function' ? losPaquetes(url) : losPaquetes;
      if (lista === null) return enviar(res, 500, JSON.stringify({ success: false }), { 'content-type': 'application/json' });
      return enviar(res, 200, JSON.stringify({ success: true, result: { count: lista.length, results: lista } }),
        { 'content-type': 'application/json' });
    }

    const archivo = Object.hasOwn(losArchivos, pedido.pathname) ? losArchivos[pedido.pathname] : undefined;
    if (archivo === undefined) return enviar(res, 404, 'No existe');
    const respuesta = Buffer.isBuffer(archivo) || typeof archivo === 'string' ? { estado: 200, cuerpo: archivo } : archivo;
    const contestar = () => enviar(res, respuesta.estado ?? 200, respuesta.cuerpo ?? '', respuesta.encabezados ?? {});
    if (Number(respuesta.esperar) > 0) {
      const espera = setTimeout(() => { esperas.delete(espera); contestar(); }, respuesta.esperar);
      esperas.add(espera);
    } else {
      contestar();
    }
  });

  await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  url = `http://127.0.0.1:${servidor.address().port}`;
  return {
    url,
    pedidos,
    cambiar: ({ paquetes: nuevos, archivos: otros } = {}) => {
      if (nuevos !== undefined) losPaquetes = nuevos;
      if (otros !== undefined) losArchivos = otros;
    },
    cerrar: async () => {
      for (const espera of esperas) clearTimeout(espera);
      esperas.clear();
      servidor.closeAllConnections();
      await new Promise((resolver) => servidor.close(resolver));
    }
  };
};

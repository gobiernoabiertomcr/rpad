// El doble de la API de Anthropic para los tests de Datito (spec 2026-11-30-datito-en-datasets, 2.5): un servidor HTTP local
// que contesta POST /v1/messages con lo que devuelva la función de `responder`. Ningún test llama a la API de verdad: el
// cliente se arma con la clave inventada `clave-de-prueba` y la URL de este doble, nunca con lo que haya en el entorno.
// Un pedido con otra credencial recibe un 401 y no se anota: el doble no guarda ni repite la credencial que llegó.
import http from 'node:http';

export const CLAVE_DE_PRUEBA = 'clave-de-prueba';

let numero = 0;

// El uso de una respuesta: los tokens de la caché llegan null, como los puede mandar la API (Ruling 31)
const USO_POR_DEFECTO = Object.freeze({
  input_tokens: 1200,
  output_tokens: 80,
  cache_creation_input_tokens: null,
  cache_read_input_tokens: null
});

/**
 * Un 200 con un mensaje de Claude: un bloque de pensamiento vacío (Haiku 5.5 piensa por defecto y no muestra el texto) y la
 * salida en un bloque de texto, en JSON (un texto se manda tal cual: sirve para un JSON roto). Opciones: `stop_reason`
 * ('end_turn' por defecto), `stop_details`, `usage` (se suma al uso por defecto), `modelo` y `contenido`, que reemplaza
 * todos los bloques (por ejemplo [] para una negativa antes de escribir nada).
 */
export const mensaje = (salida, { stop_reason = 'end_turn', stop_details = null, usage = {}, modelo = 'claude-haiku-5-5', contenido } = {}) => ({
  estado: 200,
  cuerpo: {
    id: `msg_doble_${++numero}`,
    type: 'message',
    role: 'assistant',
    model: modelo,
    content: contenido ?? [
      { type: 'thinking', thinking: '', signature: 'firma-del-doble' },
      { type: 'text', text: typeof salida === 'string' ? salida : JSON.stringify(salida) }
    ],
    stop_reason,
    stop_sequence: null,
    stop_details,
    usage: { ...USO_POR_DEFECTO, ...usage }
  }
});

// Un error HTTP con el cuerpo de error de la API: { type: 'error', error: { type, message, details? } }
export const errorHttp = (estado, tipo, texto, detalles) => ({
  estado,
  cuerpo: { type: 'error', error: { type: tipo, message: texto, ...(detalles ? { details: detalles } : {}) }, request_id: 'req_doble' }
});

// Una respuesta que llega a los `ms` milisegundos (para que venza el tiempo límite del cliente)
export const despuesDe = (ms, respuesta) => ({ ...respuesta, esperar: ms });

// Si el pedido trae la clave de prueba, como la manda el SDK (Authorization: Bearer) o como x-api-key
const conClaveDePrueba = (encabezados) => encabezados.authorization === `Bearer ${CLAVE_DE_PRUEBA}`
  || encabezados['x-api-key'] === CLAVE_DE_PRUEBA;

const enviar = (res, respuesta) => {
  if (res.destroyed || res.writableEnded) return;
  const { estado = 500, cuerpo = {} } = respuesta ?? {};
  res.writeHead(estado, { 'content-type': 'application/json', 'request-id': 'req_doble' });
  res.end(JSON.stringify(cuerpo));
};

/**
 * Levanta el doble en un puerto libre de 127.0.0.1. Devuelve `{ url, pedidos, responder(fn), cerrar() }`: `pedidos` son los
 * cuerpos de los POST /v1/messages que llegaron con la clave de prueba, en orden; `fn(pedido)` (puede ser async) devuelve
 * `{ estado, cuerpo, esperar? }` (ver `mensaje`, `errorHttp` y `despuesDe`). Sin `responder`, contesta un 500.
 */
export const iniciarDobleDeAnthropic = async () => {
  let fn = () => errorHttp(500, 'api_error', 'El doble no tiene una respuesta preparada.');
  const pedidos = [];
  const esperas = new Set();

  const servidor = http.createServer((req, res) => {
    const partes = [];
    req.on('data', (parte) => partes.push(parte));
    req.on('end', async () => {
      const ruta = new URL(req.url, 'http://doble').pathname;
      if (req.method !== 'POST' || ruta !== '/v1/messages') {
        enviar(res, errorHttp(404, 'not_found_error', 'El doble solo contesta POST /v1/messages.'));
        return;
      }
      if (!conClaveDePrueba(req.headers)) {
        enviar(res, errorHttp(401, 'authentication_error', 'invalid x-api-key'));
        return;
      }
      let pedido;
      try {
        pedido = JSON.parse(Buffer.concat(partes).toString('utf8'));
      } catch {
        enviar(res, errorHttp(400, 'invalid_request_error', 'El cuerpo no es JSON.'));
        return;
      }
      pedidos.push(pedido);
      let respuesta;
      try {
        respuesta = await fn(pedido);
      } catch {
        respuesta = errorHttp(500, 'api_error', 'La respuesta preparada del doble tiró un error.');
      }
      if (Number(respuesta?.esperar) > 0) {
        const espera = setTimeout(() => {
          esperas.delete(espera);
          enviar(res, respuesta);
        }, respuesta.esperar);
        esperas.add(espera);
      } else {
        enviar(res, respuesta);
      }
    });
  });

  await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  const { port } = servidor.address();
  return {
    url: `http://127.0.0.1:${port}`,
    pedidos,
    responder: (nueva) => { fn = nueva; },
    cerrar: async () => {
      for (const espera of esperas) clearTimeout(espera);
      esperas.clear();
      servidor.closeAllConnections();
      await new Promise((resolver) => servidor.close(resolver));
    }
  };
};

// Un despliegue a medias para los tests de Datito (Ruling 61): un servidor de prueba arrancado con
// NODE_OPTIONS=--import=<este archivo> no encuentra `@anthropic-ai/sdk`, `exceljs` ni `jszip` cuando los pide el código del RPAD,
// como si se hubieran subido los archivos antes de que termine «Run NPM Install». Lo que piden los paquetes de node_modules
// (docx usa jszip) sigue andando. En el hilo principal registra los ganchos; en el de los ganchos, resuelve.
import { register } from 'node:module';
import { isMainThread } from 'node:worker_threads';

const BLOQUEADOS = new Set(['@anthropic-ai/sdk', 'exceljs', 'jszip']);

if (isMainThread) register(import.meta.url);

export async function resolve(especificador, contexto, siguiente) {
  if (BLOQUEADOS.has(especificador) && !String(contexto.parentURL ?? '').includes('/node_modules/')) {
    const error = new Error(`Cannot find package '${especificador}' (bloqueado por tests/dobles/sin-dependencias.js)`);
    error.code = 'ERR_MODULE_NOT_FOUND';
    throw error;
  }
  return siguiente(especificador, contexto);
}

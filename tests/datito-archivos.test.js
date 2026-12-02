// Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, sección 3): bajar un archivo del portal y leer sus
// filas, con los topes; y entrega 2 (spec 2026-12-01-datito-fichas-y-cuentas, sección 7): los dos cortes, las fuentes y la
// columna `capa`. Sin red ni base: `fetch` falso, con el `AbortSignal.timeout` real y un plazo corto cuando un test
// necesita que venza (como tests/andino.test.js). Los archivos son inventados: los CSV y el GeoJSON de
// tests/fixtures/datito/, y los XLSX y los zips se arman acá con exceljs y jszip.
import { describe, it, before, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {
  TOPES_DE_LECTURA, ArchivoNoLegible, bajarArchivo, leerArchivo, leerCsv, leerXlsx, leerGeojson, filasCsv
} from '../services/datitoArchivos.js';

const BASE = 'https://datos.comodoro.gov.ar';
const URL_ARCHIVO = `${BASE}/dataset/escuelas-inventadas/resource/abc-123/download/escuelas.csv`;
const MB = 1024 * 1024;
const timeoutReal = AbortSignal.timeout.bind(AbortSignal);
const fixture = (nombre) => fs.readFileSync(new URL(`./fixtures/datito/${nombre}`, import.meta.url));

// El temporizador de AbortSignal.timeout no mantiene vivo el proceso: sin esto, node --test terminaría antes de que venza
let vivo;
before(() => { vivo = setInterval(() => {}, 1000); });
after(() => clearInterval(vivo));
afterEach(() => mock.restoreAll());

const rechazaPor = (promesa, motivo) => assert.rejects(promesa, (error) => {
  assert.ok(error instanceof ArchivoNoLegible, `se esperaba ArchivoNoLegible y llegó ${error?.name}: ${error?.message}`);
  assert.equal(error.motivo, motivo);
  return true;
});

// Un portal falso: cada URL contesta con una función que arma la respuesta (un cuerpo se lee una sola vez)
const portal = (respuestas) => mock.fn(async (url) => {
  const respuesta = respuestas[url];
  if (!respuesta) throw new TypeError('fetch failed');
  return respuesta();
});
const redireccion = (destino, status = 302) => () => new Response(null, { status, headers: destino === null ? {} : { location: destino } });
const archivo = (contenido, opciones) => () => new Response(contenido, opciones);

// Un cuerpo de `total` bytes que llega de a partes, sin Content-Length
const cuerpoDe = (total, parte = 64 * 1024) => {
  let enviados = 0;
  return new ReadableStream({
    pull(control) {
      if (enviados >= total) { control.close(); return; }
      const n = Math.min(parte, total - enviados);
      control.enqueue(new Uint8Array(n).fill(0x61));
      enviados += n;
    }
  });
};

describe('los topes y el error', () => {
  it('los topes de lectura', () => {
    assert.deepEqual(TOPES_DE_LECTURA, {
      bajado: 3 * 1024 * 1024, descomprimido: 15 * 1024 * 1024, geojson: 5 * 1024 * 1024, filas: 20000, celda: 200, columnas: 30, tiempo: 10000
    });
    assert.ok(Object.isFrozen(TOPES_DE_LECTURA));
  });

  it('ArchivoNoLegible es un Error con su motivo y un mensaje fijo', () => {
    for (const motivo of ['tamano', 'tiempo', 'host', 'formato', 'roto']) {
      const error = new ArchivoNoLegible(motivo);
      assert.ok(error instanceof Error);
      assert.equal(error.name, 'ArchivoNoLegible');
      assert.equal(error.motivo, motivo);
      assert.equal(typeof error.message, 'string');
      assert.ok(error.message.length > 0);
    }
  });
});

describe('bajarArchivo: el host', () => {
  const ajenas = [
    ['otro host', 'https://otro.example/archivo.csv'],
    ['otro esquema', 'http://datos.comodoro.gov.ar/dataset/x/resource/y/download/archivo.csv'],
    ['otro puerto', 'https://datos.comodoro.gov.ar:8443/archivo.csv'],
    ['un host que empieza igual', 'https://datos.comodoro.gov.ar.example/archivo.csv'],
    ['el host del portal como usuario', 'https://datos.comodoro.gov.ar@otro.example/archivo.csv'],
    ['con usuario y clave', 'https://usuario:clave@datos.comodoro.gov.ar/archivo.csv'],
    ['otro protocolo', 'ftp://datos.comodoro.gov.ar/archivo.csv'],
    ['no es una URL', 'archivo.csv'],
    ['vacía', ''],
    ['no es un texto', 42]
  ];
  for (const [caso, url] of ajenas) {
    it(`${caso}: 'host', sin llamar a fetch`, async () => {
      const pedir = portal({});
      await rechazaPor(bajarArchivo(url, { base: BASE, fetch: pedir }), 'host');
      assert.equal(pedir.mock.callCount(), 0);
    });
  }

  it('sin base, o con una base que no es http ni https: \'host\', sin llamar a fetch', async () => {
    const pedir = portal({});
    await rechazaPor(bajarArchivo(URL_ARCHIVO, { fetch: pedir }), 'host');
    await rechazaPor(bajarArchivo(URL_ARCHIVO, { base: 'no es una base', fetch: pedir }), 'host');
    await rechazaPor(bajarArchivo('file:///etc/archivo.csv', { base: 'file:///etc/', fetch: pedir }), 'host');
    assert.equal(pedir.mock.callCount(), 0);
  });

  it('una URL del portal se baja entera, con redirect manual y el signal del tiempo límite', async () => {
    const pedir = portal({ [URL_ARCHIVO]: archivo('a,b\n1,2\n') });
    const bajado = await bajarArchivo(URL_ARCHIVO, { base: `${BASE}/`, fetch: pedir });
    assert.ok(Buffer.isBuffer(bajado));
    assert.equal(bajado.toString('utf8'), 'a,b\n1,2\n');
    assert.equal(pedir.mock.callCount(), 1);
    const [url, opciones] = pedir.mock.calls[0].arguments;
    assert.equal(url, URL_ARCHIVO);
    assert.equal(opciones.redirect, 'manual');
    assert.ok(opciones.signal instanceof AbortSignal);
  });

  it('un archivo vacío da un buffer vacío', async () => {
    const pedir = portal({ [URL_ARCHIVO]: archivo(null, { status: 200 }) });
    assert.equal((await bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir })).length, 0);
  });

  it('usa el fetch global si no le pasan uno', async () => {
    const pedir = mock.method(globalThis, 'fetch', async () => new Response('hola'));
    assert.equal((await bajarArchivo(URL_ARCHIVO, { base: BASE })).toString(), 'hola');
    assert.equal(pedir.mock.callCount(), 1);
  });
});

describe('bajarArchivo: las redirecciones', () => {
  const PASO_1 = `${BASE}/paso-1.csv`;
  const PASO_2 = `${BASE}/paso-2.csv`;
  const PASO_3 = `${BASE}/paso-3.csv`;

  it('sigue hasta 3 redirecciones dentro del mismo host, relativas o absolutas', async () => {
    const pedir = portal({
      [URL_ARCHIVO]: redireccion('/paso-1.csv', 301),
      [PASO_1]: redireccion(PASO_2, 307),
      [PASO_2]: redireccion('paso-3.csv', 308),
      [PASO_3]: archivo('final')
    });
    assert.equal((await bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir })).toString(), 'final');
    assert.deepEqual(pedir.mock.calls.map((llamada) => llamada.arguments[0]), [URL_ARCHIVO, PASO_1, PASO_2, PASO_3]);
    for (const llamada of pedir.mock.calls) assert.equal(llamada.arguments[1].redirect, 'manual');
  });

  it('una cuarta redirección no se sigue: \'roto\'', async () => {
    const pedir = portal({
      [URL_ARCHIVO]: redireccion(PASO_1),
      [PASO_1]: redireccion(PASO_2),
      [PASO_2]: redireccion(PASO_3),
      [PASO_3]: redireccion(URL_ARCHIVO)
    });
    await rechazaPor(bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir }), 'roto');
    assert.equal(pedir.mock.callCount(), 4);
  });

  it('una redirección a otro host: \'host\', sin pedirle nada a ese host', async () => {
    const pedir = portal({ [URL_ARCHIVO]: redireccion('https://otro.example/archivo.csv') });
    await rechazaPor(bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir }), 'host');
    assert.equal(pedir.mock.callCount(), 1);
  });

  it('una redirección a otro esquema del mismo host: \'host\'', async () => {
    const pedir = portal({ [URL_ARCHIVO]: redireccion('http://datos.comodoro.gov.ar/archivo.csv') });
    await rechazaPor(bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir }), 'host');
    assert.equal(pedir.mock.callCount(), 1);
  });

  it('una redirección sin Location: \'roto\'', async () => {
    const pedir = portal({ [URL_ARCHIVO]: redireccion(null) });
    await rechazaPor(bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir }), 'roto');
  });
});

describe('bajarArchivo: lo que contesta el portal', () => {
  it('un 404 o un 500: \'roto\'', async () => {
    for (const status of [404, 500]) {
      const pedir = portal({ [URL_ARCHIVO]: archivo('no está', { status }) });
      await rechazaPor(bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir }), 'roto');
    }
  });

  it('la red caída: \'roto\'', async () => {
    const pedir = mock.fn(async () => { throw new TypeError('fetch failed'); });
    await rechazaPor(bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir }), 'roto');
  });
});

describe('bajarArchivo: el tamaño', () => {
  it('3 MB justos se bajan, contados de a partes', async () => {
    const pedir = portal({ [URL_ARCHIVO]: () => new Response(cuerpoDe(TOPES_DE_LECTURA.bajado)) });
    assert.equal((await bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir })).length, TOPES_DE_LECTURA.bajado);
  });

  it('3 MB y un byte, sin Content-Length: \'tamano\'', async () => {
    const pedir = portal({ [URL_ARCHIVO]: () => new Response(cuerpoDe(TOPES_DE_LECTURA.bajado + 1)) });
    await rechazaPor(bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir }), 'tamano');
  });

  it('un Content-Length que miente no alcanza: se cuentan los bytes', async () => {
    const pedir = portal({
      [URL_ARCHIVO]: () => new Response(cuerpoDe(TOPES_DE_LECTURA.bajado + 1), { headers: { 'content-length': '10' } })
    });
    await rechazaPor(bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir }), 'tamano');
  });

  it('un Content-Length de más de 3 MB: \'tamano\' sin leer el cuerpo, que se cancela', async () => {
    const cancelado = mock.fn();
    const pedir = portal({
      [URL_ARCHIVO]: () => new Response(new ReadableStream({ pull() {}, cancel: cancelado }), {
        headers: { 'content-length': String(TOPES_DE_LECTURA.bajado + 1) }
      })
    });
    await rechazaPor(bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir }), 'tamano');
    assert.equal(cancelado.mock.callCount(), 1);
  });
});

describe('bajarArchivo: el tiempo límite', () => {
  it('un solo signal de 10 segundos para todo el pedido, también las redirecciones', async () => {
    const espera = mock.method(AbortSignal, 'timeout');
    const pedir = portal({ [URL_ARCHIVO]: redireccion('/otro.csv'), [`${BASE}/otro.csv`]: archivo('x') });
    await bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir });
    assert.deepEqual(espera.mock.calls.map((llamada) => llamada.arguments[0]), [10000]);
    const [primera, segunda] = pedir.mock.calls.map((llamada) => llamada.arguments[1].signal);
    assert.equal(primera, segunda);
  });

  it('si el portal no contesta, vence: \'tiempo\'', { timeout: 2000 }, async () => {
    mock.method(AbortSignal, 'timeout', () => timeoutReal(20));
    const pedir = mock.fn((_, { signal }) => new Promise((_resolver, rechazar) => {
      signal.addEventListener('abort', () => rechazar(signal.reason));
    }));
    await rechazaPor(bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir }), 'tiempo');
  });

  it('si contesta los encabezados y se cuelga en el cuerpo, también vence', { timeout: 2000 }, async () => {
    mock.method(AbortSignal, 'timeout', () => timeoutReal(20));
    const pedir = portal({ [URL_ARCHIVO]: () => new Response(new ReadableStream({ pull: () => new Promise(() => {}) })) });
    await rechazaPor(bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir }), 'tiempo');
  });

  it('si el cuerpo corta con el error del signal, como el fetch de Node: \'tiempo\'', { timeout: 2000 }, async () => {
    mock.method(AbortSignal, 'timeout', () => timeoutReal(20));
    const pedir = mock.fn(async (_, { signal }) => new Response(new ReadableStream({
      start(control) { signal.addEventListener('abort', () => control.error(signal.reason)); }
    })));
    await rechazaPor(bajarArchivo(URL_ARCHIVO, { base: BASE, fetch: pedir }), 'tiempo');
  });
});

// La tabla de una sola fuente (un CSV, un GeoJSON suelto), en la forma del lector: su única fuente, sin nombre, tiene las
// columnas de la tabla
const deUnaFuente = ({ columnas, filas, cortado_filas = false, cortado_columnas = false }) => ({
  columnas, filas, cortado: cortado_filas || cortado_columnas, cortado_filas, cortado_columnas, fuentes: [{ nombre: null, columnas }]
});

// Los cuatro CSV de tests/fixtures/datito/ tienen la misma tabla
const TABLA_CSV = deUnaFuente({
  columnas: ['Barrio', 'Dirección', 'Vacantes', 'Observación'],
  filas: [
    ['Centro', 'Av. Siempreviva 742', '12', 'Turno mañana'],
    ['Ñandú Sur', 'Calle Falsa 123, local 4', '1.250', 'Sala "Pingüino"\ncon rampa'],
    ['Villa Ficticia', 'Pasaje Ébano 9', '0', 'Cuota – 5 €']
  ]
});

describe('leerArchivo: el formato', () => {
  it('despacha por el formato del portal, sin importar mayúsculas ni espacios', async () => {
    assert.deepEqual(await leerArchivo({ formato: ' csv ' }, fixture('comillas.csv')), TABLA_CSV);
    assert.deepEqual(await leerArchivo({ formato: 'CSV' }, fixture('comillas.csv')), TABLA_CSV);
    assert.deepEqual((await leerArchivo({ formato: 'GeoJSON' }, fixture('paradas.geojson'))).filas.length, 3);
  });

  it('otro formato, o ninguno: \'formato\'', async () => {
    for (const formato of ['ZIP', 'PDF', 'XLS', 'JSON', '', null, undefined, 42, 'toString', '__proto__']) {
      await rechazaPor(leerArchivo({ formato }, fixture('comillas.csv')), 'formato');
    }
    await rechazaPor(leerArchivo(null, fixture('comillas.csv')), 'formato');
  });

  it('algo que no son bytes: \'roto\'', async () => {
    for (const formato of ['CSV', 'XLSX', 'GEOJSON']) {
      for (const nada of [null, undefined, 'a,b', 42, {}]) {
        await rechazaPor(leerArchivo({ formato }, nada), 'roto');
      }
    }
  });
});

describe('leerCsv', () => {
  for (const nombre of ['utf8-con-bom.csv', 'windows-1252.csv', 'punto-y-coma.csv', 'comillas.csv']) {
    it(`${nombre} da la tabla de siempre`, async () => {
      assert.deepEqual(await leerCsv(fixture(nombre)), TABLA_CSV);
    });
  }

  it('acepta un Uint8Array además de un Buffer', async () => {
    const bytes = fixture('comillas.csv');
    assert.deepEqual(await leerCsv(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length)), TABLA_CSV);
  });

  it('Windows-1252 entero, de 0xA0 a 0xFF y los de 0x80 a 0x9F, como el TextDecoder del navegador', async () => {
    const bytes = [];
    for (let b = 0x80; b <= 0xff; b++) if (b !== 0x81 && b !== 0x8d && b !== 0x8f && b !== 0x90 && b !== 0x9d) bytes.push(b);
    const celda = Buffer.from(bytes);
    const csv = Buffer.concat([Buffer.from('texto\n'), celda, Buffer.from('\n')]);
    const esperado = new TextDecoder('windows-1252').decode(celda).trim();
    assert.deepEqual(await leerCsv(csv), deUnaFuente({ columnas: ['texto'], filas: [[esperado]] }));
  });

  it('separador tabulación', async () => {
    const csv = Buffer.from('nombre\tcantidad\nPlaza Ñandú\t3\n');
    assert.deepEqual(await leerCsv(csv), deUnaFuente({ columnas: ['nombre', 'cantidad'], filas: [['Plaza Ñandú', '3']] }));
  });

  it('el separador sale de contar en la primera línea, sin lo que está entre comillas', async () => {
    const csv = Buffer.from('"a,b,c";d;e\n1;2;3\n');
    assert.deepEqual(await leerCsv(csv), deUnaFuente({ columnas: ['a,b,c', 'd', 'e'], filas: [['1', '2', '3']] }));
  });

  it('una sola columna', async () => {
    assert.deepEqual(await leerCsv(Buffer.from('nombre\nUno\nDos')), deUnaFuente({ columnas: ['nombre'], filas: [['Uno'], ['Dos']] }));
  });

  it('encabezados vacíos o repetidos pasan a columna_N, con N su posición', async () => {
    const csv = Buffer.from('nombre,,nombre, cantidad ,columna_2\nA,B,C,D,E\n');
    assert.deepEqual(await leerCsv(csv), deUnaFuente({
      columnas: ['nombre', 'columna_2_2', 'columna_3', 'cantidad', 'columna_2'],
      filas: [['A', 'B', 'C', 'D', 'E']]
    }));
  });

  it('las filas vacías, al principio o en el medio, no cuentan; las cortas se completan y lo de más con dato suma columna', async () => {
    const csv = Buffer.from('\r\n\r\na;b\r\n;\r\n1\r\n\r\n2;3;;\r\n4;5;6\r\n');
    assert.deepEqual(await leerCsv(csv), deUnaFuente({
      columnas: ['a', 'b', 'columna_3'],
      filas: [['1', '', ''], ['2', '3', ''], ['4', '5', '6']]
    }));
  });

  it('CR solo también corta la fila, y los espacios de los extremos de cada celda se sacan', async () => {
    const csv = Buffer.from('a,b\r  uno  ,  dos\r');
    assert.deepEqual(await leerCsv(csv), deUnaFuente({ columnas: ['a', 'b'], filas: [['uno', 'dos']] }));
  });

  it('unas comillas sin cerrar toman lo que queda del archivo', async () => {
    const csv = Buffer.from('a,b\n1,"sin cerrar\n2,3\n');
    assert.deepEqual(await leerCsv(csv), deUnaFuente({ columnas: ['a', 'b'], filas: [['1', 'sin cerrar\n2,3']] }));
  });

  it('un archivo vacío, o solo con encabezados', async () => {
    assert.deepEqual(await leerCsv(Buffer.alloc(0)), deUnaFuente({ columnas: [], filas: [] }));
    assert.deepEqual(await leerCsv(Buffer.from('﻿')), deUnaFuente({ columnas: [], filas: [] }));
    assert.deepEqual(await leerCsv(Buffer.from('a;b\n')), deUnaFuente({ columnas: ['a', 'b'], filas: [] }));
  });

  it('las celdas se cortan en 200 caracteres, contados como letras y no como unidades de UTF-16', async () => {
    const larga = 'ñ'.repeat(250);
    const emojis = '🙂'.repeat(250);
    const csv = Buffer.from(`${'x'.repeat(300)},b\n${larga},${emojis}\n`);
    const tabla = await leerCsv(csv);
    assert.deepEqual(tabla.columnas, ['x'.repeat(200), 'b']);
    assert.equal(tabla.filas[0][0], 'ñ'.repeat(200));
    assert.equal(tabla.filas[0][1], '🙂'.repeat(200));
    assert.equal(Array.from(tabla.filas[0][1]).length, 200);
  });

  it('hasta 30 columnas: las que siguen no se leen, y la tabla queda cortada', async () => {
    const encabezados = Array.from({ length: 35 }, (_, i) => `c${i + 1}`);
    const valores = Array.from({ length: 35 }, (_, i) => String(i + 1));
    const tabla = await leerCsv(Buffer.from(`${encabezados.join(',')}\n${valores.join(',')}\n`));
    assert.deepEqual(tabla, deUnaFuente({ columnas: encabezados.slice(0, 30), filas: [valores.slice(0, 30)], cortado_columnas: true }));
  });

  it('pasada la columna 30, separadores sin nada no cortan la tabla', async () => {
    const encabezados = Array.from({ length: 30 }, (_, i) => `c${i + 1}`);
    const valores = Array.from({ length: 30 }, (_, i) => String(i + 1));
    const tabla = await leerCsv(Buffer.from(`${encabezados.join(';')};;;\n${valores.join(';')};;;  ;""\n`));
    assert.deepEqual(tabla.filas, [valores]);
    assert.equal(tabla.cortado, false);
    assert.equal(tabla.cortado_columnas, false);
  });

  it('lo que pasa de la columna 30 se saltea respetando las comillas: un salto de línea adentro no arma otra fila', async () => {
    const encabezados = Array.from({ length: 30 }, (_, i) => `c${i + 1}`);
    const primera = Array.from({ length: 30 }, (_, i) => `a${i + 1}`);
    const segunda = Array.from({ length: 30 }, (_, i) => `b${i + 1}`);
    // El 31 ya dice que hay dato: el campo entre comillas que sigue se recorre sin guardarlo
    const csv = `${encabezados.join(',')}\n${primera.join(',')},31,"más\nallá, todavía",32\n${segunda.join(',')}\n`;
    const tabla = await leerCsv(Buffer.from(csv));
    assert.deepEqual(tabla.filas, [primera, segunda]);
    assert.equal(tabla.cortado, true);
    assert.deepEqual([tabla.cortado_filas, tabla.cortado_columnas], [false, true]);
  });

  it('una línea de 3 MB con un millón y medio de campos: 30 columnas', async () => {
    const encabezados = Array.from({ length: 1_500_000 }, (_, i) => `c${i + 1}`).join(';').slice(0, 3 * MB);
    const tabla = await leerCsv(Buffer.from(encabezados));
    assert.equal(tabla.columnas.length, 30);
    assert.deepEqual(tabla.columnas.slice(0, 2), ['c1', 'c2']);
    assert.deepEqual(tabla.filas, []);
    assert.equal(tabla.cortado, true);
    assert.deepEqual([tabla.cortado_filas, tabla.cortado_columnas], [false, true]);
    assert.deepEqual(tabla.fuentes, [{ nombre: null, columnas: tabla.columnas }], 'la fuente, con las 30 que entraron');
    const conFila = await leerCsv(Buffer.from(`a;b\n${'x;'.repeat(1_500_000)}`));
    assert.deepEqual(conFila.columnas, ['a', 'b', ...Array.from({ length: 28 }, (_, i) => `columna_${i + 3}`)]);
    assert.deepEqual(conFila.filas, [Array(30).fill('x')]);
    assert.equal(conFila.cortado, true);
    assert.deepEqual([conFila.cortado_filas, conFila.cortado_columnas], [false, true]);
  });

  it('filasCsv separa hasta 30 campos por fila y guarda hasta 800 caracteres de cada uno', () => {
    const filas = [...filasCsv(`${'x;'.repeat(1_500_000)}\n${';'.repeat(3 * MB)}\nfin`, ';')];
    assert.deepEqual(filas.map((fila) => fila.valores.length), [30, 30, 1]);
    assert.deepEqual(filas.map((fila) => fila.cortada), [true, false, false]);
    assert.deepEqual(filas[0].valores, Array(30).fill('x'));
    const [comillas] = [...filasCsv(`"${'""'.repeat(1_450_000)}",despues`, ',')];
    assert.deepEqual(comillas.valores.map((valor) => valor.length), [800, 7]);
    assert.equal(comillas.valores[0], '"'.repeat(800));
    const [suelto] = [...filasCsv(`${'y'.repeat(3 * MB)};z`, ';')];
    assert.deepEqual(suelto.valores, ['y'.repeat(800), 'z']);
  });

  it('un campo entre comillas de casi 3 MB se corta en 200 caracteres', async () => {
    const tabla = await leerCsv(Buffer.from(`a,b\n"${'""'.repeat(1_450_000)}",2\n`));
    assert.deepEqual(tabla.filas, [['"'.repeat(200), '2']]);
    assert.equal(tabla.cortado, false);
    assert.deepEqual([tabla.cortado_filas, tabla.cortado_columnas], [false, false]);
  });

  it('20.001 filas se cortan en 20.000, sin error, y la tabla queda cortada', async () => {
    const lineas = ['nombre,numero', ...Array.from({ length: 20001 }, (_, i) => `fila ${i + 1},${i + 1}`)];
    const tabla = await leerCsv(Buffer.from(lineas.join('\n')));
    assert.equal(tabla.filas.length, 20000);
    assert.deepEqual(tabla.filas.at(-1), ['fila 20000', '20000']);
    assert.equal(tabla.cortado, true);
    assert.deepEqual([tabla.cortado_filas, tabla.cortado_columnas], [true, false]);
  });

  it('20.000 filas justas, con líneas vacías al final: la tabla no queda cortada', async () => {
    const lineas = ['nombre,numero', ...Array.from({ length: 20000 }, (_, i) => `fila ${i + 1},${i + 1}`), '', ',', ''];
    const tabla = await leerCsv(Buffer.from(lineas.join('\n')));
    assert.equal(tabla.filas.length, 20000);
    assert.equal(tabla.cortado, false);
    assert.deepEqual([tabla.cortado_filas, tabla.cortado_columnas], [false, false]);
  });

  it('los dos cortes por separado: las filas, las columnas o los dos; `cortado` es la suma', async () => {
    const fila = (n, columnas) => Array.from({ length: columnas }, (_, i) => `${n}-${i + 1}`).join(',');
    const encabezados = (columnas) => Array.from({ length: columnas }, (_, i) => `c${i + 1}`).join(',');
    const csvDe = (filas, columnas) => Buffer.from(
      [encabezados(columnas), ...Array.from({ length: filas }, (_, n) => fila(n + 1, columnas))].join('\n')
    );
    const cortes = ({ cortado, cortado_filas: filas, cortado_columnas: columnas }) => ({ cortado, filas, columnas });
    assert.deepEqual(cortes(await leerCsv(csvDe(3, 30))), { cortado: false, filas: false, columnas: false });
    assert.deepEqual(cortes(await leerCsv(csvDe(20001, 30))), { cortado: true, filas: true, columnas: false });
    assert.deepEqual(cortes(await leerCsv(csvDe(3, 31))), { cortado: true, filas: false, columnas: true });
    assert.deepEqual(cortes(await leerCsv(csvDe(20001, 31))), { cortado: true, filas: true, columnas: true });
    // Un encabezado 31 sin ninguna fila también deja afuera una columna
    assert.deepEqual(cortes(await leerCsv(csvDe(0, 31))), { cortado: true, filas: false, columnas: true });
    // Una celda 31 con dato en una fila, con 30 encabezados
    assert.deepEqual(cortes(await leerCsv(Buffer.from(`${encabezados(30)}\n${fila(1, 31)}\n`))), { cortado: true, filas: false, columnas: true });
  });

  it('más de 15 MB: \'tamano\'', async () => {
    await rechazaPor(leerCsv(Buffer.alloc(TOPES_DE_LECTURA.descomprimido + 1, 0x61)), 'tamano');
  });

  it('bytes en cero (un binario, un UTF-16): \'formato\'', async () => {
    await rechazaPor(leerCsv(Buffer.from('a,b\n1,2\n', 'utf16le')), 'formato');
    await rechazaPor(leerCsv(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00])), 'formato');
  });
});

// Un libro de exceljs en bytes
const xlsxDe = async (armar) => {
  const libro = new ExcelJS.Workbook();
  armar(libro);
  return Buffer.from(await libro.xlsx.writeBuffer());
};

const DOS_HOJAS = (libro) => {
  const escuelas = libro.addWorksheet('Escuelas');
  escuelas.addRow(['Nombre', 'Fecha de apertura', 'Matrícula']);
  escuelas.addRow(['Escuela Ñandú', new Date(Date.UTC(2026, 2, 15)), 1250.5]);
  escuelas.addRow(['Escuela Pingüino', new Date(Date.UTC(2025, 11, 1)), 300]);
  const jardines = libro.addWorksheet('Jardines 2026');
  jardines.addRow(['Nombre', 'Matrícula', 'Turno', 'Abierto', 'Sitio', 'Doble']);
  jardines.addRow([
    { richText: [{ text: 'Jardín ' }, { font: { bold: true }, text: 'Ébano' }] },
    45,
    'Mañana',
    true,
    { text: 'Ficha', hyperlink: 'https://ejemplo.invalid/ficha' },
    { formula: 'B2*2', result: 90 }
  ]);
};

const TABLA_DOS_HOJAS = {
  columnas: ['hoja', 'Nombre', 'Fecha de apertura', 'Matrícula', 'Turno', 'Abierto', 'Sitio', 'Doble'],
  filas: [
    ['Escuelas', 'Escuela Ñandú', '2026-03-15', '1250.5', '', '', '', ''],
    ['Escuelas', 'Escuela Pingüino', '2025-12-01', '300', '', '', '', ''],
    ['Jardines 2026', 'Jardín Ébano', '', '45', 'Mañana', 'true', 'Ficha', '90']
  ],
  cortado: false,
  cortado_filas: false,
  cortado_columnas: false,
  fuentes: [
    { nombre: 'Escuelas', columnas: ['Nombre', 'Fecha de apertura', 'Matrícula'] },
    { nombre: 'Jardines 2026', columnas: ['Nombre', 'Matrícula', 'Turno', 'Abierto', 'Sitio', 'Doble'] }
  ]
};

// Rearma un zip con sus entradas en otro orden (las de `alFinal`, últimas), como lo guarda Excel
const reordenar = async (bytes, alFinal) => {
  const original = await JSZip.loadAsync(bytes);
  const nuevo = new JSZip();
  const nombres = Object.keys(original.files).filter((nombre) => !original.files[nombre].dir);
  for (const nombre of [...nombres.filter((n) => !alFinal.includes(n)), ...alFinal.filter((n) => nombres.includes(n))]) {
    nuevo.file(nombre, await original.file(nombre).async('uint8array'));
  }
  return nuevo.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
};

// Cambia una entrada de un zip (o la agrega)
const conEntrada = async (bytes, nombre, contenido) => {
  const zip = await JSZip.loadAsync(bytes);
  zip.file(nombre, contenido);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
};

// Un zip que miente: cambia el tamaño descomprimido que declara una entrada, en su encabezado local y en el directorio central
const conTamanoDeclarado = (bytes, nombre, tamano) => {
  const zip = Buffer.from(bytes);
  for (let i = 0; i + 46 <= zip.length; i++) {
    const firma = zip.readUInt32LE(i);
    if (firma === 0x04034b50) {
      const largo = zip.readUInt16LE(i + 26);
      if (zip.toString('utf8', i + 30, i + 30 + largo) === nombre) zip.writeUInt32LE(tamano, i + 22);
    } else if (firma === 0x02014b50) {
      const largo = zip.readUInt16LE(i + 28);
      if (zip.toString('utf8', i + 46, i + 46 + largo) === nombre) zip.writeUInt32LE(tamano, i + 24);
    }
  }
  return zip;
};

describe('leerXlsx', () => {
  it('todas las hojas, cada fila con su hoja; fechas como AAAA-MM-DD y números como texto', async () => {
    const bytes = await xlsxDe(DOS_HOJAS);
    assert.deepEqual(await leerXlsx(bytes), TABLA_DOS_HOJAS);
    assert.deepEqual(await leerArchivo({ formato: 'xlsx' }, bytes), TABLA_DOS_HOJAS);
  });

  it('cada hoja es una fuente, con su nombre y sus columnas en su orden, sin `hoja`; una hoja vacía, sin columnas', async () => {
    const bytes = await xlsxDe((libro) => {
      DOS_HOJAS(libro);
      libro.addWorksheet('Vacía');
      const repetida = libro.addWorksheet('Otra vez');
      repetida.addRow(['Turno', 'Nombre', '', 'hoja']);
      repetida.addRow(['Tarde', 'Escuela Ñire', 'sin título', 'x']);
    });
    const tabla = await leerXlsx(bytes);
    assert.deepEqual(tabla.fuentes, [
      ...TABLA_DOS_HOJAS.fuentes,
      { nombre: 'Vacía', columnas: [] },
      // Como quedaron en la tabla: la 3 sin encabezado y `hoja`, reservada, pasan a columna_N
      { nombre: 'Otra vez', columnas: ['Turno', 'Nombre', 'columna_3', 'columna_4'] }
    ]);
    assert.deepEqual(tabla.columnas, [...TABLA_DOS_HOJAS.columnas, 'columna_3', 'columna_4']);
    assert.deepEqual(tabla.filas.at(-1), ['Otra vez', 'Escuela Ñire', '', '', 'Tarde', '', '', '', 'sin título', 'x']);
    assert.deepEqual([tabla.cortado, tabla.cortado_filas, tabla.cortado_columnas], [false, false, false]);
  });

  it('con la primera fila vacía, los encabezados son los de la primera fila con algo; vacíos o repetidos, columna_N', async () => {
    const bytes = await xlsxDe((libro) => {
      const hoja = libro.addWorksheet('Datos');
      hoja.getCell('A2').value = 'Nombre';
      hoja.getCell('B2').value = 'Nombre';
      hoja.getCell('D2').value = 'Monto';
      hoja.getCell('E2').value = '  hoja ';
      hoja.getCell('A3').value = 'Plaza Ñandú';
      hoja.getCell('B3').value = 'Plaza Ébano';
      hoja.getCell('C3').value = 'sin título';
      hoja.getCell('D3').value = 100;
      hoja.getCell('E3').value = 'x';
      hoja.getCell('G3').value = 'más allá';
      hoja.getCell('A5').value = 'Plaza Ñire';
    });
    const columnas = ['Nombre', 'columna_2', 'columna_3', 'Monto', 'columna_5', 'columna_7'];
    assert.deepEqual(await leerXlsx(bytes), {
      columnas: ['hoja', ...columnas],
      filas: [
        ['Datos', 'Plaza Ñandú', 'Plaza Ébano', 'sin título', '100', 'x', 'más allá'],
        ['Datos', 'Plaza Ñire', '', '', '', '', '']
      ],
      cortado: false,
      cortado_filas: false,
      cortado_columnas: false,
      fuentes: [{ nombre: 'Datos', columnas }]
    });
  });

  it('una fecha calculada con fórmula, con formato de fecha, también sale como AAAA-MM-DD; una hora sola, como HH:MM', async () => {
    const bytes = await xlsxDe((libro) => {
      const hoja = libro.addWorksheet('Fechas');
      hoja.addRow(['Inicio', 'Fin', 'Hora']);
      const fila = hoja.addRow([new Date(Date.UTC(2026, 0, 31)), { formula: 'A2+1', result: 46054 }, 0.5]);
      fila.getCell(2).numFmt = 'dd/mm/yyyy';
      fila.getCell(3).numFmt = 'hh:mm';
    });
    assert.deepEqual(await leerXlsx(bytes), {
      columnas: ['hoja', 'Inicio', 'Fin', 'Hora'],
      filas: [['Fechas', '2026-01-31', '2026-02-01', '12:00']],
      cortado: false,
      cortado_filas: false,
      cortado_columnas: false,
      fuentes: [{ nombre: 'Fechas', columnas: ['Inicio', 'Fin', 'Hora'] }]
    });
  });

  it('guardado como Excel (las hojas antes que los textos y los estilos), da lo mismo', async () => {
    const bytes = await reordenar(await xlsxDe(DOS_HOJAS), ['xl/styles.xml', 'xl/sharedStrings.xml']);
    const nombres = Object.keys((await JSZip.loadAsync(bytes)).files);
    assert.ok(nombres.indexOf('xl/worksheets/sheet1.xml') < nombres.indexOf('xl/sharedStrings.xml'));
    assert.deepEqual(await leerXlsx(bytes), TABLA_DOS_HOJAS);
  });

  it('los textos con tildes en muchas partes descomprimidas llegan enteros', async () => {
    const textos = Array.from({ length: 3000 }, (_, i) => `Ñandú pingüino ácido éxito ${i} ÁÉÍÓÚ ñ`);
    const bytes = await xlsxDe((libro) => {
      const hoja = libro.addWorksheet('Textos');
      hoja.addRow(['texto']);
      for (const texto of textos) hoja.addRow([texto]);
    });
    const tabla = await leerXlsx(bytes);
    assert.deepEqual(tabla.filas.map((fila) => fila[1]), textos);
  });

  it('hasta 30 columnas, con la de la hoja', async () => {
    const bytes = await xlsxDe((libro) => {
      const hoja = libro.addWorksheet('Ancha');
      hoja.addRow(Array.from({ length: 40 }, (_, i) => `c${i + 1}`));
      hoja.addRow(Array.from({ length: 40 }, (_, i) => i + 1));
    });
    const tabla = await leerXlsx(bytes);
    assert.equal(tabla.columnas.length, 30);
    assert.deepEqual(tabla.columnas.slice(0, 3), ['hoja', 'c1', 'c2']);
    assert.equal(tabla.columnas.at(-1), 'c29');
    assert.deepEqual(tabla.filas[0].slice(0, 3), ['Ancha', '1', '2']);
    assert.equal(tabla.cortado, true);
    assert.deepEqual([tabla.cortado_filas, tabla.cortado_columnas], [false, true]);
    assert.deepEqual(tabla.fuentes, [{ nombre: 'Ancha', columnas: tabla.columnas.slice(1) }]);
  });

  it('20.001 filas se cortan en 20.000 y no se abre la hoja que sigue', async () => {
    const bytes = await conEntrada(await xlsxDe((libro) => {
      const hoja = libro.addWorksheet('Muchas');
      hoja.addRow(['numero']);
      for (let i = 1; i <= 20001; i++) hoja.addRow([i]);
      libro.addWorksheet('Rota').addRow(['x']);
    }), 'xl/worksheets/sheet2.xml', '<esto no es XML');
    const tabla = await leerXlsx(bytes);
    assert.equal(tabla.filas.length, 20000);
    assert.deepEqual(tabla.filas.at(-1), ['Muchas', '20000']);
    assert.equal(tabla.cortado, true);
    assert.deepEqual([tabla.cortado_filas, tabla.cortado_columnas], [true, false]);
    assert.deepEqual(tabla.fuentes, [{ nombre: 'Muchas', columnas: ['numero'] }], 'la hoja sin abrir no es una fuente');
  });

  it('llena justo al terminar una hoja, con otra sin abrir: faltan filas', async () => {
    const tabla = await leerXlsx(await xlsxDe((libro) => {
      const hoja = libro.addWorksheet('Justas');
      hoja.addRow(['numero']);
      for (let i = 1; i <= 20000; i++) hoja.addRow([i]);
      libro.addWorksheet('Siguiente').addRow(['otra']);
    }));
    assert.equal(tabla.filas.length, 20000);
    assert.deepEqual([tabla.cortado, tabla.cortado_filas, tabla.cortado_columnas], [true, true, false]);
  });

  it('una hoja que declara más de 15 MB descomprimidos: \'tamano\' antes de descomprimirla', async () => {
    // Lo de adentro es chico: si se descomprimiera, jszip no encontraría lo declarado y el error sería otro
    const bytes = conTamanoDeclarado(await xlsxDe(DOS_HOJAS), 'xl/worksheets/sheet2.xml', TOPES_DE_LECTURA.descomprimido + 1);
    await rechazaPor(leerXlsx(bytes), 'tamano');
  });

  it('un libro de más de 15 MB descomprimidos entre todas sus partes: \'tamano\'', async () => {
    const bytes = await conEntrada(await xlsxDe(DOS_HOJAS), 'xl/worksheets/sheet2.xml', ' '.repeat(TOPES_DE_LECTURA.descomprimido));
    await rechazaPor(leerXlsx(bytes), 'tamano');
  });

  it('una hoja que declara poco y descomprime más de 15 MB: \'tamano\' mientras se descomprime', async () => {
    const hoja = '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + `<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>${'a'.repeat(16 * MB)}</t></is></c></row></sheetData></worksheet>`;
    const nombre = 'xl/worksheets/sheet1.xml';
    const bytes = conTamanoDeclarado(await conEntrada(await xlsxDe(DOS_HOJAS), nombre, hoja), nombre, 1000);
    await rechazaPor(leerXlsx(bytes), 'tamano');
  });

  it('más de 15 MB de archivo: \'tamano\'', async () => {
    const bytes = Buffer.alloc(TOPES_DE_LECTURA.descomprimido + 1);
    bytes.write('PK\x03\x04', 'latin1');
    await rechazaPor(leerXlsx(bytes), 'tamano');
  });

  it('algo que no es un zip (un XLS viejo, un CSV): \'formato\'', async () => {
    await rechazaPor(leerXlsx(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])), 'formato');
    await rechazaPor(leerXlsx(fixture('comillas.csv')), 'formato');
  });

  it('un zip roto, o un zip sin libro: \'roto\'', async () => {
    const bytes = await xlsxDe(DOS_HOJAS);
    await rechazaPor(leerXlsx(bytes.subarray(0, 200)), 'roto');
    const sinLibro = new JSZip();
    sinLibro.file('LEEME.txt', 'nada');
    await rechazaPor(leerXlsx(await sinLibro.generateAsync({ type: 'nodebuffer' })), 'roto');
  });
});

const TABLA_PARADAS = deUnaFuente({
  columnas: ['nombre', 'linea', 'numero', 'techada', 'nota'],
  filas: [
    ['Parada Ñandú', 'A', '101', 'true', ''],
    ['Parada Pingüino', 'B', '102.5', 'false', 'Frente a la plaza'],
    ['Parada Ébano', 'A', '103', 'false', '{"tipo":"obra"}']
  ]
});

const RECORRIDOS = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { linea: 'A', recorrido: 'Ida', largo_km: 12.5 }, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } },
    { type: 'Feature', properties: { linea: 'B', recorrido: 'Vuelta', largo_km: 9 }, geometry: null }
  ]
};

const zipDe = async (entradas) => {
  const zip = new JSZip();
  for (const [nombre, contenido] of entradas) zip.file(nombre, contenido);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
};

const geojsonDe = (n) => JSON.stringify({
  type: 'FeatureCollection',
  features: Array.from({ length: n }, (_, i) => ({ type: 'Feature', properties: { numero: i + 1 }, geometry: null }))
});

describe('leerGeojson', () => {
  it('un GeoJSON suelto: las properties de cada elemento, sin la geometría', async () => {
    assert.deepEqual(await leerGeojson(fixture('paradas.geojson')), TABLA_PARADAS);
  });

  it('un Feature solo, y uno sin properties, cuentan como filas', async () => {
    const uno = { type: 'Feature', properties: { nombre: 'Único' }, geometry: null };
    assert.deepEqual(await leerGeojson(Buffer.from(JSON.stringify(uno))), deUnaFuente({ columnas: ['nombre'], filas: [['Único']] }));
    const coleccion = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { a: 1 } }, { type: 'Feature', properties: null }] };
    assert.deepEqual(await leerGeojson(Buffer.from(JSON.stringify(coleccion))), deUnaFuente({ columnas: ['a'], filas: [['1'], ['']] }));
  });

  it('dentro de un zip, junta los .geojson de adentro, cada fila con su capa (el nombre sin carpetas), y deja lo demás', async () => {
    const bytes = await zipDe([
      ['paradas.geojson', fixture('paradas.geojson')],
      ['LEEME.txt', 'Capas inventadas'],
      ['__MACOSX/._paradas.geojson', Buffer.from([0x00, 0x05, 0x16, 0x07, 0x00])],
      ['capas/recorridos.GeoJSON', JSON.stringify(RECORRIDOS)]
    ]);
    const esperado = {
      columnas: ['capa', 'nombre', 'linea', 'numero', 'techada', 'nota', 'recorrido', 'largo_km'],
      filas: [
        ...TABLA_PARADAS.filas.map((fila) => ['paradas.geojson', ...fila, '', '']),
        ['recorridos.GeoJSON', '', 'A', '', '', '', 'Ida', '12.5'],
        ['recorridos.GeoJSON', '', 'B', '', '', '', 'Vuelta', '9']
      ],
      cortado: false,
      cortado_filas: false,
      cortado_columnas: false,
      // Una fuente por capa, con sus columnas en el orden en que aparecen (linea ya estaba en la tabla), sin `capa`
      fuentes: [
        { nombre: 'paradas.geojson', columnas: TABLA_PARADAS.columnas },
        { nombre: 'recorridos.GeoJSON', columnas: ['linea', 'recorrido', 'largo_km'] }
      ]
    };
    assert.deepEqual(await leerGeojson(bytes), esperado);
    assert.deepEqual(await leerArchivo({ formato: 'GEOJSON' }, bytes), esperado);
  });

  it('en un zip, una property llamada `capa` pasa a columna_N, con N su posición; suelto, queda como está', async () => {
    const limites = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { nombre: 'Barrio Ñandú', capa: 'Límites', area_km2: 3.5 }, geometry: null }]
    };
    const tabla = await leerGeojson(await zipDe([['barrios/limites.geojson', JSON.stringify(limites)]]));
    assert.deepEqual(tabla, {
      columnas: ['capa', 'nombre', 'columna_2', 'area_km2'],
      filas: [['limites.geojson', 'Barrio Ñandú', 'Límites', '3.5']],
      cortado: false,
      cortado_filas: false,
      cortado_columnas: false,
      fuentes: [{ nombre: 'limites.geojson', columnas: ['nombre', 'columna_2', 'area_km2'] }]
    });
    // Un GeoJSON suelto no tiene la columna fija: `capa` es una property más
    assert.deepEqual(await leerGeojson(Buffer.from(JSON.stringify(limites))), deUnaFuente({
      columnas: ['nombre', 'capa', 'area_km2'], filas: [['Barrio Ñandú', 'Límites', '3.5']]
    }));
  });

  it('un zip de shapefile, sin .geojson adentro: \'formato\'', async () => {
    const bytes = await zipDe([
      ['manzanas.shp', Buffer.from([0x00, 0x00, 0x27, 0x0a, 0x01, 0x02])],
      ['manzanas.dbf', Buffer.from([0x03, 0x7e, 0x0b, 0x1e])],
      ['manzanas.shx', Buffer.from([0x00, 0x00, 0x27, 0x0a])],
      ['manzanas.prj', 'GEOGCS["inventado"]']
    ]);
    await rechazaPor(leerGeojson(bytes), 'formato');
  });

  it('20.001 elementos se cortan en 20.000; en un zip, no se abre el archivo que sigue; las dos, cortadas', async () => {
    const suelto = await leerGeojson(Buffer.from(geojsonDe(20001)));
    assert.equal(suelto.filas.length, 20000);
    assert.deepEqual(suelto.filas.at(-1), ['20000']);
    assert.equal(suelto.cortado, true);
    assert.deepEqual([suelto.cortado_filas, suelto.cortado_columnas], [true, false]);
    const bytes = await zipDe([['a.geojson', geojsonDe(20000)], ['b.geojson', '{ esto no es JSON']]);
    const enZip = await leerGeojson(bytes);
    assert.equal(enZip.filas.length, 20000);
    assert.deepEqual(enZip.filas.at(-1), ['a.geojson', '20000']);
    assert.equal(enZip.cortado, true);
    assert.deepEqual([enZip.cortado_filas, enZip.cortado_columnas], [true, false]);
    assert.deepEqual(enZip.fuentes, [{ nombre: 'a.geojson', columnas: ['numero'] }], 'la capa sin abrir no es una fuente');
    assert.equal((await leerGeojson(Buffer.from(geojsonDe(20000)))).cortado, false);
  });

  it('un elemento con 31 properties: la 31 no entra y la tabla queda cortada', async () => {
    const propiedades = Object.fromEntries(Array.from({ length: 31 }, (_, i) => [`p${i + 1}`, i + 1]));
    const tabla = await leerGeojson(Buffer.from(JSON.stringify({ type: 'Feature', properties: propiedades })));
    assert.equal(tabla.columnas.length, 30);
    assert.equal(tabla.columnas.at(-1), 'p30');
    assert.equal(tabla.cortado, true);
    assert.deepEqual([tabla.cortado_filas, tabla.cortado_columnas], [false, true]);
    // En un zip, la capa ocupa una de las 30
    const enZip = await leerGeojson(await zipDe([['ancha.geojson', JSON.stringify({ type: 'Feature', properties: propiedades })]]));
    assert.deepEqual(enZip.columnas, ['capa', ...tabla.columnas.slice(0, 29)]);
    assert.deepEqual(enZip.fuentes, [{ nombre: 'ancha.geojson', columnas: tabla.columnas.slice(0, 29) }]);
    assert.deepEqual([enZip.cortado_filas, enZip.cortado_columnas], [false, true]);
  });

  it('un .geojson del zip que declara más de 5 MB: \'tamano\' antes de descomprimirlo', async () => {
    // Lo de adentro es chico: si se descomprimiera, jszip no encontraría lo declarado y el error sería otro
    const bytes = conTamanoDeclarado(await zipDe([['grande.geojson', geojsonDe(1)]]), 'grande.geojson', TOPES_DE_LECTURA.geojson + 1);
    await rechazaPor(leerGeojson(bytes), 'tamano');
  });

  it('un .geojson de más de 5 MB de verdad: \'tamano\'', async () => {
    const bytes = await zipDe([['grande.geojson', `${geojsonDe(1)}${' '.repeat(TOPES_DE_LECTURA.geojson)}`]]);
    await rechazaPor(leerGeojson(bytes), 'tamano');
  });

  it('dos .geojson que juntos pasan los 5 MB: \'tamano\'', async () => {
    const mitad = `${geojsonDe(1)}${' '.repeat(3 * MB)}`;
    const bytes = await zipDe([['a.geojson', mitad], ['b.geojson', mitad]]);
    await rechazaPor(leerGeojson(bytes), 'tamano');
  });

  it('un .geojson que declara poco y descomprime más de 5 MB: \'tamano\' mientras se descomprime', async () => {
    const bytes = conTamanoDeclarado(await zipDe([['mentira.geojson', ' '.repeat(6 * MB)]]), 'mentira.geojson', 100);
    await rechazaPor(leerGeojson(bytes), 'tamano');
  });

  it('más de 5 MB suelto: \'tamano\'', async () => {
    await rechazaPor(leerGeojson(Buffer.alloc(TOPES_DE_LECTURA.geojson + 1, 0x20)), 'tamano');
    assert.equal((await leerGeojson(Buffer.from(`${geojsonDe(1)}${' '.repeat(TOPES_DE_LECTURA.geojson - 200)}`))).filas.length, 1);
  });

  it('más de 500.000 { y [ en un archivo: \'tamano\' antes de JSON.parse; 500.000 justas, se lee', async () => {
    // La colección y su lista suman 2: con 499.998 elementos {} son 500.000
    const objetos = (n) => `{"type":"FeatureCollection","features":[${Array(n).fill('{}').join(',')}]}`;
    const justas = await leerGeojson(Buffer.from(objetos(499_998)));
    assert.equal(justas.filas.length, 20000);
    assert.equal(justas.cortado, true);
    assert.deepEqual([justas.cortado_filas, justas.cortado_columnas], [true, false]);
    await rechazaPor(leerGeojson(Buffer.from(objetos(499_999))), 'tamano');
    // El elemento, sus properties, su geometría y la lista de coordenadas suman 4, más una [ por punto
    const puntos = (n) => JSON.stringify({ type: 'Feature', properties: { a: 1 }, geometry: { type: 'MultiPoint', coordinates: Array(n).fill([0]) } });
    assert.deepEqual(await leerGeojson(Buffer.from(puntos(499_996))), deUnaFuente({ columnas: ['a'], filas: [['1']] }));
    await rechazaPor(leerGeojson(Buffer.from(puntos(499_997))), 'tamano');
    const bytes = await zipDe([['puntos.geojson', puntos(499_997)]]);
    await rechazaPor(leerGeojson(bytes), 'tamano');
  });

  it('un JSON roto: \'roto\'; un JSON que no es GeoJSON: \'formato\'', async () => {
    await rechazaPor(leerGeojson(Buffer.from('{ "type": "FeatureCollection", ')), 'roto');
    for (const otro of ['[1, 2]', '{"type":"Point","coordinates":[0,0]}', '{"type":"FeatureCollection"}', '"texto"', 'null']) {
      await rechazaPor(leerGeojson(Buffer.from(otro)), 'formato');
    }
  });

  it('un zip roto: \'roto\'', async () => {
    const bytes = await zipDe([['paradas.geojson', fixture('paradas.geojson')]]);
    await rechazaPor(leerGeojson(bytes.subarray(0, 40)), 'roto');
  });
});

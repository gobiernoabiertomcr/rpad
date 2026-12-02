// Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, secciones 2.3, pasos 4 a 7, y 3): las reglas puras del
// buscador (BM25 con palabras vacías, recorte, prefijo de rescate y sinónimos, el de la maqueta), los candidatos, el archivo
// legible, la búsqueda en las filas y la validación de las dos salidas del modelo; y, de la entrega 2 (spec
// 2026-12-01-datito-fichas-y-cuentas, 3.4 y 3.5), los esquemas de plantear y de proponer y la validación de la propuesta.
// Puro: sin base ni Date local.
// El catálogo (tests/fixtures/datito/catalogo.json) y las filas son inventados: ningún nombre ni cifra de producción.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SINONIMOS, UMBRAL, armarIndice, buscar, palabrasQueFaltan, candidatos, TOPES_DE_LA_BUSQUEDA,
  FORMATOS_LEGIBLES, esLegible, elegirArchivo, anioDelNombre, masNuevoPrimero, buscarFilas,
  TIPOS_DE_ELECCION, TOPES_DE_LAS_SALIDAS, ESQUEMA_ELEGIR, ESQUEMA_REDACTAR, validarEleccion, validarRedaccion,
  ESQUEMA_PROPONER, validarPropuesta, TOPES_DE_LA_FICHA
} from '../services/datitoReglas.js';
import { ESQUEMA_PLANTEAR } from '../services/datitoCuentas.js';
import {
  aplicarPropuesta, TOPES_DE_LA_FICHA as TOPES_DE_DATITO_FICHAS, formaDe, armarBorrador, fichaParaProponer, validarFicha
} from '../services/datitoFichas.js';

const CATALOGO = JSON.parse(fs.readFileSync(new URL('./fixtures/datito/catalogo.json', import.meta.url), 'utf8'));
const INDICE = armarIndice(CATALOGO);
const ids = (resultados) => resultados.map((r) => r.id);
const datasetDe = (id) => CATALOGO.find((d) => d.id === id);

// Un catálogo chico más 20 datasets de relleno, que no comparten palabras con las preguntas: con pocos datasets ningún
// puntaje llega al umbral, y las reglas del prefijo y del desempate solo se ven por encima de él
const conRelleno = (datasets) => [
  ...datasets,
  ...Array.from({ length: 20 }, (_, i) => ({
    id: 900 + i, titulo: 'Archivo de relleno', descripcion: 'Texto de relleno sin relación con las preguntas.',
    etiquetas: ['relleno'], grupos: [], recursos: []
  }))
];

describe('el buscador', () => {
  it('el umbral y la lista de sinónimos de la prueba de viabilidad', () => {
    assert.equal(UMBRAL, 3);
    assert.equal(SINONIMOS.colectivo, 'transporte publico');
    assert.equal(SINONIMOS.bondi, 'transporte publico paradas');
    assert.equal(SINONIMOS.deportivas, 'deportes infraestructura deportiva');
    assert.equal(Object.keys(SINONIMOS).length, 25);
    assert.ok(Object.isFrozen(SINONIMOS));
  });

  it('«¿Cuántas líneas de colectivo hay?» trae primero el de líneas de transporte, por el sinónimo', () => {
    const resultados = buscar(INDICE, '¿Cuántas líneas de colectivo hay?');
    assert.equal(resultados[0].id, 101);
    assert.ok(ids(resultados).includes(102), 'las paradas también son de transporte público');
  });

  it('una palabra que solo está en un sinónimo encuentra su dataset («bondi»)', () => {
    assert.equal(buscar(INDICE, 'paradas del bondi')[0].id, 102);
  });

  it('«hoteles» trae el de hotelería, por el prefijo', () => {
    assert.deepEqual(ids(buscar(INDICE, 'hoteles')), [103]);
    assert.deepEqual(ids(buscar(INDICE, 'HOTEL')), [103]);
  });

  it('sin tildes ni mayúsculas, con plurales y la vocal final recortados', () => {
    assert.equal(buscar(INDICE, 'INFRACCIÓN de transito')[0].id, 109);
    assert.equal(buscar(INDICE, 'el siniestro vial')[0].id, 108);
    assert.equal(buscar(INDICE, 'directora general')[0].id, 104);
  });

  it('«no está»: lo que se parece por una palabra no pasa el umbral', () => {
    // «barrio» está en dos descripciones, pero ni «consumo» ni «gas» están en el catálogo
    assert.deepEqual(buscar(INDICE, '¿Hay datos de consumo de gas por barrio?'), []);
    assert.deepEqual(buscar(INDICE, '¿Dónde hay farmacias de turno?'), []);
  });

  it('devuelve { id, puntaje }, de mayor a menor, todos sobre el umbral y hasta n (5 por defecto)', () => {
    const resultados = buscar(INDICE, 'transporte tránsito salud elecciones presupuesto escala hotelería directores');
    assert.equal(resultados.length, 5);
    for (const r of resultados) {
      assert.deepEqual(Object.keys(r), ['id', 'puntaje']);
      assert.ok(r.puntaje >= UMBRAL);
    }
    for (let i = 1; i < resultados.length; i++) assert.ok(resultados[i - 1].puntaje >= resultados[i].puntaje);
    assert.equal(buscar(INDICE, 'transporte tránsito salud elecciones presupuesto escala', 2).length, 2);
    assert.ok(buscar(INDICE, 'transporte tránsito salud elecciones presupuesto escala hotelería directores', 20).length > 5);
  });

  it('a igual puntaje, desempata por título', () => {
    const indice = armarIndice(conRelleno([
      { id: 1, titulo: 'Zeta de transporte', descripcion: '', etiquetas: [], grupos: [], recursos: [] },
      { id: 2, titulo: 'Alfa de transporte', descripcion: '', etiquetas: [], grupos: [], recursos: [] }
    ]));
    const resultados = buscar(indice, 'transporte');
    assert.deepEqual(ids(resultados), [2, 1]);
    assert.equal(resultados[0].puntaje, resultados[1].puntaje);
  });

  it('el prefijo es de rescate: desde 5 letras, solo si la palabra no está en ningún dataset', () => {
    const indice = armarIndice(conRelleno([
      { id: 1, titulo: 'Hotelería', descripcion: 'Establecimientos hoteleros', etiquetas: ['hoteleros', 'hotelera'], grupos: [], recursos: [] }
    ]));
    assert.deepEqual(ids(buscar(indice, 'hotel')), [1]);
    assert.deepEqual(buscar(indice, 'hote'), [], 'con 4 letras no se busca por prefijo');
    // «hotel» encuentra «hoteleri» y «hoteler» a mitad de peso: la mitad de lo que suman las dos palabras enteras
    const [porPrefijo] = buscar(indice, 'hotel');
    const [enteras] = buscar(indice, 'hotelería hoteleros');
    assert.ok(Math.abs(porPrefijo.puntaje - enteras.puntaje / 2) < 1e-9);

    const conLaPalabra = armarIndice(conRelleno([
      { id: 1, titulo: 'Hotelería', descripcion: 'Establecimientos hoteleros', etiquetas: ['hoteleros', 'hotelera'], grupos: [], recursos: [] },
      { id: 2, titulo: 'Hotel escuela', descripcion: '', etiquetas: [], grupos: [], recursos: [] }
    ]));
    assert.deepEqual(ids(buscar(conLaPalabra, 'hotel')), [2], 'si la palabra está, manda ella');
  });

  it('el prefijo no se aplica a las palabras que suma un sinónimo («público» traía «publicidad»)', () => {
    const indice = armarIndice(conRelleno([
      { id: 1, titulo: 'Pauta publicitaria', descripcion: 'Gasto en publicidad oficial por medio.', etiquetas: ['publicidad'], grupos: [], recursos: [] },
      { id: 2, titulo: 'Transporte escolar', descripcion: '', etiquetas: [], grupos: [], recursos: [] }
    ]));
    assert.deepEqual(ids(buscar(indice, 'colectivo')), [2]);
  });

  it('pesa el título ×3, las etiquetas ×2 y los grupos, la descripción y los nombres de los recursos ×1', () => {
    const base = { descripcion: '', etiquetas: [], grupos: [], recursos: [] };
    const indice = armarIndice(conRelleno([
      { ...base, id: 1, titulo: 'Cisternas' },
      { ...base, id: 2, titulo: 'Uno', etiquetas: ['cisternas'] },
      { ...base, id: 3, titulo: 'Dos', grupos: ['Cisternas'] },
      { ...base, id: 4, titulo: 'Tres', descripcion: 'Cisternas' },
      { ...base, id: 5, titulo: 'Cuatro', recursos: [{ id: 'r', nombre: 'Cisternas', formato: 'CSV', url: '', cargado: '', columnas: [] }] }
    ]));
    const indice2 = armarIndice(conRelleno([{ ...base, id: 1, titulo: 'Cisternas' }]));
    const [doc1] = indice.docs;
    assert.equal(doc1.tf.get('cistern'), 3);
    assert.deepEqual(indice.docs.slice(1, 5).map((d) => d.tf.get('cistern')), [2, 1, 1, 1]);
    assert.equal(indice2.docs[0].tf.get('cistern'), 3);
  });

  it('no tira con entradas raras ni con palabras que son nombres de propiedades de los objetos', () => {
    assert.deepEqual(buscar(INDICE, ''), []);
    assert.deepEqual(buscar(INDICE, 'de la los'), [], 'solo palabras vacías');
    assert.deepEqual(buscar(INDICE, null), []);
    assert.deepEqual(buscar(INDICE, 42), []);
    assert.deepEqual(buscar(INDICE, 'constructor toString __proto__ hasOwnProperty valueOf'), []);
    assert.deepEqual(buscar(armarIndice([]), 'transporte'), []);
    assert.deepEqual(buscar(armarIndice(null), 'transporte'), []);
    const raro = armarIndice([{ id: 1, titulo: 'constructor', etiquetas: [{ name: 'x' }, 'prototype'], recursos: [null, {}] }]);
    assert.deepEqual(buscar(raro, 'toString'), []);
  });
});

describe('palabrasQueFaltan', () => {
  it('nombra las palabras que no están en ningún dataset, ni enteras, ni por prefijo, ni por raíz', () => {
    assert.deepEqual(palabrasQueFaltan(INDICE, '¿Hay datos de consumo de gas por barrio?'), ['consumo', 'gas']);
    assert.deepEqual(palabrasQueFaltan(INDICE, '¿Dónde hay farmacias de turno?'), ['farmacias', 'turno']);
    assert.deepEqual(palabrasQueFaltan(INDICE, 'hoteles'), [], 'la encuentra el prefijo');
    assert.deepEqual(palabrasQueFaltan(INDICE, 'gasto presupuestario'), [], '«presupuestari» tiene la raíz «presupuest»');
  });

  it('no nombra los sinónimos, los verbos comunes, los números ni las palabras de menos de 3 letras', () => {
    assert.deepEqual(palabrasQueFaltan(INDICE, 'cuántos turistas vienen'), []);
    assert.deepEqual(palabrasQueFaltan(INDICE, 'listado de multas 2026 xy'), []);
    assert.deepEqual(palabrasQueFaltan(INDICE, 'Farmacias, farmacias'), ['farmacias'], 'sin repetir');
    assert.deepEqual(palabrasQueFaltan(INDICE, null), []);
  });
});

describe('candidatos', () => {
  const turno = (datasetId) => ({ pregunta: '¿Y el de antes?', respuesta: 'Está en el archivo.', dataset_id: datasetId });

  it('los de la memoria primero, aunque el buscador no los traiga, y después los del buscador', () => {
    const resultado = candidatos({
      indice: INDICE, catalogo: CATALOGO, pregunta: '¿Cuántas líneas de colectivo hay?', memoria: [turno(111)], datasetId: null
    });
    assert.equal(resultado[0], 111);
    assert.deepEqual(resultado.slice(1), ids(buscar(INDICE, '¿Cuántas líneas de colectivo hay?', 5)));
  });

  it('sin repetir, en el orden de la memoria; un id de la memoria que no está en el catálogo (o null) se descarta', () => {
    const resultado = candidatos({
      indice: INDICE, catalogo: CATALOGO, pregunta: '¿Cuántas líneas de colectivo hay?',
      memoria: [turno(999), turno(112), turno(null), turno(101), turno(112)], datasetId: null
    });
    assert.deepEqual(resultado.slice(0, 2), [112, 101]);
    assert.ok(!resultado.includes(999));
    assert.equal(new Set(resultado).size, resultado.length);
    assert.equal(resultado.filter((id) => id === 101).length, 1, 'el 101 lo trae también el buscador');
  });

  it('con alcance, solo ese (aunque haya memoria); un alcance que no está en el catálogo no da candidatos', () => {
    assert.deepEqual(candidatos({
      indice: INDICE, catalogo: CATALOGO, pregunta: '¿Cuántas líneas de colectivo hay?', memoria: [turno(111)], datasetId: 104
    }), [104]);
    assert.deepEqual(candidatos({ indice: INDICE, catalogo: CATALOGO, pregunta: 'hoteles', memoria: [], datasetId: 999 }), []);
  });

  it('hasta 5 del buscador y hasta 8 en total', () => {
    assert.deepEqual(TOPES_DE_LA_BUSQUEDA, { delBuscador: 5, candidatos: 8, filas: 20 });
    const pregunta = 'transporte tránsito salud elecciones presupuesto escala hotelería directores';
    const sinMemoria = candidatos({ indice: INDICE, catalogo: CATALOGO, pregunta, memoria: [], datasetId: null });
    assert.equal(sinMemoria.length, 5);

    // La memoria válida trae hasta 3 turnos; con más (no pasa la validación del pedido) se toman los 3 primeros (Ruling 19), y
    // con los 5 del buscador son 8
    const memoria = [turno(111), turno(107), turno(108), turno(109)];
    const conMemoria = candidatos({ indice: INDICE, catalogo: CATALOGO, pregunta, memoria, datasetId: null });
    assert.deepEqual(conMemoria, [111, 107, 108, ...sinMemoria]);
    assert.ok(!conMemoria.includes(109), 'el cuarto turno no cuenta');
  });

  it('sin memoria ni nada que encontrar, ninguno; no tira con entradas raras', () => {
    assert.deepEqual(candidatos({ indice: INDICE, catalogo: CATALOGO, pregunta: 'farmacias de turno', memoria: [] }), []);
    assert.deepEqual(candidatos({ indice: INDICE, catalogo: CATALOGO, pregunta: 'farmacias de turno', memoria: null }), []);
    assert.deepEqual(candidatos({ indice: armarIndice([]), catalogo: null, pregunta: 'hoteles', memoria: [turno(103)] }), [],
      'sin catálogo, nada de la memoria existe');
    assert.deepEqual(candidatos({ indice: INDICE, catalogo: CATALOGO, pregunta: 'hoteles', memoria: 'x' }), [103]);
    // Ruling 19: sin argumento, o con null, tampoco tira
    assert.deepEqual(candidatos(null), []);
    assert.deepEqual(candidatos(), []);
  });
});

describe('elegirArchivo', () => {
  it('los formatos legibles, sin importar mayúsculas', () => {
    assert.deepEqual(FORMATOS_LEGIBLES, ['CSV', 'XLSX', 'GEOJSON']);
    assert.ok(Object.isFrozen(FORMATOS_LEGIBLES));
    assert.ok(esLegible({ formato: 'csv' }));
    assert.ok(esLegible({ formato: ' GeoJSON ' }));
    assert.ok(!esLegible({ formato: 'KML' }));
    assert.ok(!esLegible({ formato: 'XLS' }));
    assert.ok(!esLegible({}));
    assert.ok(!esLegible(null));
  });

  it('el legible de carga más nueva, aunque haya uno no legible más nuevo y aunque no sea el primero', () => {
    assert.equal(elegirArchivo(datasetDe(101).recursos).id, 'rec-101-geojson');
    assert.equal(elegirArchivo(datasetDe(110).recursos).id, 'rec-110-xlsx', 'el PDF es más nuevo pero no se lee');
    const recursos = [
      { id: 'a', formato: 'CSV', cargado: '2024-01-01' },
      { id: 'b', formato: 'CSV', cargado: '2025-06-30' },
      { id: 'c', formato: 'XLSX', cargado: '2025-01-15' }
    ];
    assert.equal(elegirArchivo(recursos).id, 'b');
  });

  it('a igual fecha, el primero; sin fecha, el más viejo', () => {
    assert.equal(elegirArchivo(datasetDe(106).recursos).id, 'rec-106-geojson');
    assert.equal(elegirArchivo([{ id: 'a', formato: 'CSV', cargado: null }, { id: 'b', formato: 'CSV', cargado: '2020-01-01' }]).id, 'b');
  });

  // El desempate de la entrega 2 (spec 2026-12-01-datito-fichas-y-cuentas, sección 7): un Consulados inventado, con el listado
  // más viejo primero en el portal, y los gemelos CSV y XLSX
  const r = (id, nombre, cargado, formato = 'XLSX') => ({ id, nombre, cargado, formato, url: 'u', columnas: [] });

  it('a igual fecha, el año más nuevo del nombre; con el mismo año, el orden del portal; el día manda', () => {
    assert.equal(elegirArchivo([r('a', 'Consulados 2021 - Listado', '2025-03-10'), r('b', 'Consulados 2025 - Listado', '2025-03-10')]).id, 'b');
    assert.equal(elegirArchivo([r('x', 'Paradas 2023', '2025-09-28', 'XLSX'), r('c', 'Paradas 2023', '2025-09-28', 'CSV')]).id, 'x');
    assert.equal(elegirArchivo([r('c', 'Paradas 2023', '2025-09-28', 'CSV'), r('x', 'Paradas 2023', '2025-09-28', 'XLSX')]).id, 'c');
    assert.equal(elegirArchivo([r('v', 'Listado 2026', '2025-01-01'), r('n', 'Listado 2020', '2025-06-01')]).id, 'n'); // el día manda
    // Sin año, como el más viejo; y el pedido sigue mandando
    assert.equal(elegirArchivo([r('s', 'Listado', '2025-03-10'), r('a', 'Listado 1999', '2025-03-10')]).id, 'a');
    assert.equal(elegirArchivo([r('s', 'Listado', '2025-03-10'), r('t', 'Listado de nuevo', '2025-03-10')]).id, 's');
    assert.equal(elegirArchivo([r('a', 'Consulados 2021 - Listado', '2025-03-10'), r('b', 'Consulados 2025 - Listado', '2025-03-10')], 'a').id, 'a');
    // Un nombre que no es un texto, sin año
    assert.equal(elegirArchivo([r('s', null, '2025-03-10'), r('a', 'Listado 2001', '2025-03-10')]).id, 'a');
  });

  it('masNuevoPrimero ordena como elige elegirArchivo, y a igual fecha y año deja el orden del portal', () => {
    const recursos = [
      r('rec-2021', 'Consulados 2021 - Listado', '2025-03-10'),
      r('rec-sin-anio', 'Consulados', '2025-03-10', 'CSV'),
      r('rec-2025', 'Consulados 2025 - Listado', '2025-03-10'),
      r('rec-2025-csv', 'Consulados 2025 - Listado', '2025-03-10', 'CSV'),
      r('rec-viejo', 'Consulados 2026', '2024-01-01', 'CSV'),
      r('rec-sin-fecha', 'Consulados 2027', null, 'CSV'),
      r('rec-nuevo', 'Consulados', '2025-11-30', 'CSV')
    ];
    assert.deepEqual([...recursos].sort(masNuevoPrimero).map((recurso) => recurso.id),
      ['rec-nuevo', 'rec-2025', 'rec-2025-csv', 'rec-2021', 'rec-sin-anio', 'rec-viejo', 'rec-sin-fecha']);
    assert.equal(elegirArchivo(recursos).id, 'rec-nuevo');
    assert.equal(elegirArchivo(recursos.filter((recurso) => recurso.id !== 'rec-nuevo')).id, 'rec-2025');
  });

  it('anioDelNombre: el año más nuevo, 19xx o 20xx, sin cifras pegadas; sin año, null', () => {
    assert.equal(anioDelNombre('Elecciones 1995 y 2023'), 2023);
    assert.equal(anioDelNombre('Código 120250'), null);
    assert.equal(anioDelNombre('Consulados 2025 - Listado'), 2025);
    assert.equal(anioDelNombre('Presupuesto2026_v2'), 2026);
    assert.equal(anioDelNombre('Temporada 2019-2020'), 2020);
    assert.equal(anioDelNombre('Datos al 31/12/2024'), 2024);
    assert.equal(anioDelNombre('2023 primero, 1999 después'), 2023);
    for (const sinAnio of ['Listado', '', 'Expediente 20251', 'Año 1899', 'Año 2100', '19 y 20', 'v19999.1']) {
      assert.equal(anioDelNombre(sinAnio), null, sinAnio);
    }
    for (const nada of [null, undefined, 2025, {}, ['2025']]) assert.equal(anioDelNombre(nada), null, String(nada));
  });

  it('el pedido, si es del dataset y legible, aunque sea más viejo', () => {
    assert.equal(elegirArchivo(datasetDe(101).recursos, 'rec-101-csv').id, 'rec-101-csv');
    assert.equal(elegirArchivo(datasetDe(104).recursos, 'rec-104-2025').id, 'rec-104-2025');
  });

  it('un pedido que no es legible, o que no está, da el legible más nuevo', () => {
    assert.equal(elegirArchivo(datasetDe(101).recursos, 'rec-101-kml').id, 'rec-101-geojson');
    assert.equal(elegirArchivo(datasetDe(104).recursos, 'rec-104-pdf').id, 'rec-104-2026');
    assert.equal(elegirArchivo(datasetDe(104).recursos, 'rec-101-csv').id, 'rec-104-2026');
  });

  it('un dataset sin legibles, sin recursos o con una lista rara da null', () => {
    assert.equal(elegirArchivo(datasetDe(111).recursos), null);
    assert.equal(elegirArchivo(datasetDe(111).recursos, 'rec-111-pdf'), null);
    assert.equal(elegirArchivo([]), null);
    assert.equal(elegirArchivo(undefined), null);
    assert.equal(elegirArchivo([null, 7, { formato: 'CSV' }]).formato, 'CSV');
  });
});

describe('buscarFilas', () => {
  const TABLA = {
    columnas: ['direccion_general', 'nombre', 'designacion', 'observaciones'],
    filas: [
      ['Dirección General de Parques y Paseos', 'Persona Inventada Uno', '2026-01-02', ''],
      ['Dirección General de Tránsito', 'Persona Inventada Dos', '2026-01-02', 'Subr.'],
      ['Dirección General de Parques Industriales', 'Persona Inventada Tres', '2025-12-01', ''],
      ['Dirección General de Paseos Costeros', 'Persona Inventada Cuatro', '2025-12-01', 'Jub.']
    ]
  };

  it('primero las filas que tienen todos los textos y después las que tienen alguno, en el orden del archivo', () => {
    const resultado = buscarFilas(TABLA, ['parques', 'paseos']);
    assert.deepEqual(resultado.map((r) => r.indice), [0, 2, 3]);
    assert.equal(resultado[0].fila, TABLA.filas[0]);
  });

  it('sin tildes ni mayúsculas, en los textos y en las celdas', () => {
    assert.deepEqual(buscarFilas(TABLA, ['TRANSITO']).map((r) => r.indice), [1]);
    assert.deepEqual(buscarFilas(TABLA, ['tránsito']).map((r) => r.indice), [1]);
    assert.deepEqual(buscarFilas(TABLA, ['dirección general de  parques y paseos ']).map((r) => r.indice), [0]);
    assert.deepEqual(buscarFilas(TABLA, ['jub.']).map((r) => r.indice), [3]);
    const conEspacios = { columnas: ['a'], filas: [['Parques y\tPaseos'], ['  PARQUES   Y PASEOS  '], ['Ñandú']] };
    assert.deepEqual(buscarFilas(conEspacios, ['parques y paseos']).map((r) => r.indice), [0, 1]);
    assert.deepEqual(buscarFilas(conEspacios, ['nandu']).map((r) => r.indice), [2]);
  });

  it('cada texto se busca dentro de una celda, no entre dos', () => {
    assert.deepEqual(buscarFilas(TABLA, ['paseos persona']), []);
  });

  it('hasta 20 filas (o el tope que se pida); las de «todas» ocupan el tope antes que las de «alguna»', () => {
    const muchas = { columnas: ['a', 'b'], filas: Array.from({ length: 30 }, (_, i) => [`fila ${i}`, i < 25 ? 'otra' : 'nada']) };
    const veinte = buscarFilas(muchas, ['fila']);
    assert.equal(veinte.length, 20);
    assert.deepEqual(veinte.map((r) => r.indice), Array.from({ length: 20 }, (_, i) => i));
    assert.equal(buscarFilas(muchas, ['fila'], 3).length, 3);

    const mezcladas = { columnas: ['a', 'b'], filas: Array.from({ length: 30 }, (_, i) => ['fila', i >= 10 ? 'otra' : '']) };
    assert.deepEqual(buscarFilas(mezcladas, ['fila', 'otra'], 5).map((r) => r.indice), [10, 11, 12, 13, 14]);
    assert.deepEqual(buscarFilas(mezcladas, ['fila', 'otra']).map((r) => r.indice),
      [...Array.from({ length: 20 }, (_, i) => i + 10)]);
  });

  it('sin textos útiles no busca; las celdas que no son textos se leen como texto', () => {
    assert.deepEqual(buscarFilas(TABLA, []), []);
    assert.deepEqual(buscarFilas(TABLA, ['', '   ', 7, null]), [], 'un texto vacío no trae todas las filas');
    assert.deepEqual(buscarFilas(TABLA, null), []);
    assert.deepEqual(buscarFilas({ columnas: ['n'], filas: [[1234, null], [5]] }, ['1234']).map((r) => r.indice), [0]);
    assert.deepEqual(buscarFilas({ columnas: [], filas: null }, ['x']), []);
    assert.deepEqual(buscarFilas(undefined, ['x']), []);
  });
});

// Las palabras de JSON Schema que la salida de forma fija de la API no acepta (skill claude-api, «JSON Schema Limitations»):
// los topes van en la descripción y los controla el servidor
const NO_ACEPTADAS = ['minLength', 'maxLength', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf',
  'minItems', 'maxItems', 'uniqueItems', 'pattern', 'patternProperties', 'minProperties', 'maxProperties'];

// Recorre un esquema y devuelve los problemas: un objeto abierto, un campo no requerido o una palabra no aceptada
const problemasDelEsquema = (esquema, ruta = '') => {
  const problemas = [];
  for (const palabra of NO_ACEPTADAS) if (Object.hasOwn(esquema, palabra)) problemas.push(`${ruta}: ${palabra}`);
  if (esquema.type === 'object') {
    if (esquema.additionalProperties !== false) problemas.push(`${ruta}: additionalProperties`);
    const claves = Object.keys(esquema.properties ?? {}).sort();
    if (JSON.stringify([...(esquema.required ?? [])].sort()) !== JSON.stringify(claves)) problemas.push(`${ruta}: required`);
    for (const [clave, sub] of Object.entries(esquema.properties ?? {})) problemas.push(...problemasDelEsquema(sub, `${ruta}.${clave}`));
  }
  if (esquema.items) problemas.push(...problemasDelEsquema(esquema.items, `${ruta}[]`));
  for (const sub of esquema.anyOf ?? []) problemas.push(...problemasDelEsquema(sub, `${ruta}|`));
  return problemas;
};

describe('los esquemas de las salidas del modelo', () => {
  it('los tipos y los topes', () => {
    assert.deepEqual(TIPOS_DE_ELECCION, ['filas', 'dataset', 'no_esta', 'fuera_de_tema', 'cuenta', 'sin_contexto']);
    assert.deepEqual(TOPES_DE_LAS_SALIDAS, { buscar: 5, largoDeBuscar: 60, texto: 700, filas: 10 });
  });

  it('elegir: { tipo, dataset_id, recurso_id, buscar, usa_memoria }, cerrado y sin palabras que la API no acepta', () => {
    assert.equal(ESQUEMA_ELEGIR.type, 'object');
    assert.deepEqual(Object.keys(ESQUEMA_ELEGIR.properties), ['tipo', 'dataset_id', 'recurso_id', 'buscar', 'usa_memoria']);
    assert.deepEqual(ESQUEMA_ELEGIR.properties.tipo.enum, TIPOS_DE_ELECCION);
    assert.deepEqual(ESQUEMA_ELEGIR.properties.dataset_id.anyOf.map((s) => s.type), ['integer', 'null']);
    assert.deepEqual(ESQUEMA_ELEGIR.properties.recurso_id.anyOf.map((s) => s.type), ['string', 'null']);
    assert.equal(ESQUEMA_ELEGIR.properties.buscar.items.type, 'string');
    assert.equal(ESQUEMA_ELEGIR.properties.usa_memoria.type, 'boolean');
    assert.deepEqual(problemasDelEsquema(ESQUEMA_ELEGIR), []);
  });

  it('redactar: { texto, filas }, cerrado y sin palabras que la API no acepta', () => {
    assert.deepEqual(Object.keys(ESQUEMA_REDACTAR.properties), ['texto', 'filas']);
    assert.equal(ESQUEMA_REDACTAR.properties.texto.type, 'string');
    assert.equal(ESQUEMA_REDACTAR.properties.filas.items.type, 'integer');
    assert.deepEqual(problemasDelEsquema(ESQUEMA_REDACTAR), []);
  });

  it('los topes están en las descripciones y los esquemas no se pueden cambiar', () => {
    assert.match(ESQUEMA_ELEGIR.properties.buscar.description, /5/);
    assert.match(ESQUEMA_ELEGIR.properties.buscar.description, /60/);
    assert.match(ESQUEMA_REDACTAR.properties.texto.description, /700/);
    assert.match(ESQUEMA_REDACTAR.properties.filas.description, /10/);
    assert.ok(Object.isFrozen(ESQUEMA_ELEGIR) && Object.isFrozen(ESQUEMA_ELEGIR.properties.tipo.enum));
    assert.ok(Object.isFrozen(ESQUEMA_REDACTAR.properties.filas.items));
  });

  it('plantear (el de datitoCuentas.js), cerrado y sin palabras que la API no acepta', () => {
    assert.deepEqual(problemasDelEsquema(ESQUEMA_PLANTEAR), []);
    assert.ok(ESQUEMA_PLANTEAR.required.includes('operacion') && !ESQUEMA_PLANTEAR.required.includes('tipo'));
  });

  it('proponer: { tablas: [{ cada_fila, se_cuenta, columnas: [{ nombre, que_es, unidad }] }] }, cerrado, con los largos de la ficha', () => {
    assert.deepEqual(problemasDelEsquema(ESQUEMA_PROPONER), []);
    assert.deepEqual(Object.keys(ESQUEMA_PROPONER.properties), ['tablas']);
    assert.equal(ESQUEMA_PROPONER.properties.tablas.type, 'array');
    const tabla = ESQUEMA_PROPONER.properties.tablas.items;
    assert.deepEqual(Object.keys(tabla.properties), ['cada_fila', 'se_cuenta', 'columnas']);
    for (const campo of ['cada_fila', 'se_cuenta']) {
      assert.deepEqual(Object.keys(tabla.properties[campo].properties), ['una', 'varias'], campo);
      for (const forma of ['una', 'varias']) {
        assert.equal(tabla.properties[campo].properties[forma].type, 'string');
        assert.match(tabla.properties[campo].properties[forma].description, /120/);
      }
    }
    const columna = tabla.properties.columnas.items;
    assert.deepEqual(Object.keys(columna.properties), ['nombre', 'que_es', 'unidad']);
    assert.equal(columna.properties.nombre.type, 'string');
    for (const campo of ['que_es', 'unidad']) assert.deepEqual(columna.properties[campo].anyOf.map((s) => s.type), ['string', 'null']);
    assert.match(columna.properties.que_es.description, /200/);
    assert.match(columna.properties.unidad.description, /120/);
    assert.ok(Object.isFrozen(ESQUEMA_PROPONER) && Object.isFrozen(columna.properties.que_es.anyOf));
  });

  it('el detector de los tests encuentra lo que la API no acepta', () => {
    assert.deepEqual(problemasDelEsquema({
      type: 'object', properties: { a: { type: 'string', maxLength: 3 }, b: { type: 'array', items: { type: 'object', properties: {} }, maxItems: 2 } },
      required: ['a']
    }), [': additionalProperties', ': required', '.a: maxLength', '.b: maxItems', '.b[]: additionalProperties']);
  });
});

describe('validarEleccion', () => {
  const contexto = { candidatos: [101, 104], catalogo: CATALOGO };
  const salida = (cambios = {}) => ({
    tipo: 'filas', dataset_id: 104, recurso_id: 'rec-104-2025', buscar: [' Parques y Paseos '], usa_memoria: false, ...cambios
  });

  it('una salida buena, en camelCase, con los textos de buscar recortados', () => {
    assert.deepEqual(validarEleccion(salida(), contexto), {
      ok: true, eleccion: { tipo: 'filas', datasetId: 104, recursoId: 'rec-104-2025', buscar: ['Parques y Paseos'], usaMemoria: false }
    });
    assert.deepEqual(validarEleccion(salida({ recurso_id: null, usa_memoria: true, buscar: [] }), contexto).eleccion,
      { tipo: 'filas', datasetId: 104, recursoId: null, buscar: [], usaMemoria: true });
  });

  it('acepta el JSON como texto; un JSON roto o incompleto no', () => {
    assert.equal(validarEleccion(JSON.stringify(salida()), contexto).ok, true);
    assert.deepEqual(validarEleccion('{"tipo":"filas","dataset_id":104', contexto), { ok: false });
    const { usa_memoria: _, ...incompleta } = salida();
    assert.deepEqual(validarEleccion(incompleta, contexto), { ok: false });
    assert.deepEqual(validarEleccion({ ...salida(), extra: 1 }, contexto), { ok: false }, 'el esquema es cerrado');
    for (const rara of [null, undefined, 7, [], 'null', '[]']) assert.deepEqual(validarEleccion(rara, contexto), { ok: false });
  });

  it('un id fuera de los candidatos, aunque esté en el catálogo, no se usa', () => {
    assert.deepEqual(validarEleccion(salida({ dataset_id: 105, recurso_id: null }), contexto), { ok: false });
    assert.deepEqual(validarEleccion(salida({ dataset_id: '104' }), contexto), { ok: false });
    assert.deepEqual(validarEleccion(salida({ dataset_id: 104.5 }), contexto), { ok: false });
    assert.deepEqual(validarEleccion(salida(), { candidatos: null, catalogo: CATALOGO }), { ok: false });
  });

  it('un recurso de otro dataset, o que no existe, no se usa', () => {
    assert.deepEqual(validarEleccion(salida({ recurso_id: 'rec-101-csv' }), contexto), { ok: false });
    assert.deepEqual(validarEleccion(salida({ recurso_id: 'rec-999' }), contexto), { ok: false });
    assert.deepEqual(validarEleccion(salida({ recurso_id: 7 }), contexto), { ok: false });
    assert.deepEqual(validarEleccion(salida({ tipo: 'no_esta', dataset_id: null, recurso_id: 'rec-104-2025' }), contexto), { ok: false });
  });

  it('un recurso del dataset que no es legible pasa: elegirArchivo toma el legible más nuevo', () => {
    assert.equal(validarEleccion(salida({ recurso_id: 'rec-104-pdf' }), contexto).eleccion.recursoId, 'rec-104-pdf');
  });

  // Ruling 19: el modelo puede mandar "" en lugar de null; también sin dataset (no_esta y los otros)
  it('un recurso_id vacío ("") cuenta como null: el archivo más nuevo', () => {
    assert.deepEqual(validarEleccion(salida({ recurso_id: '' }), contexto).eleccion,
      { tipo: 'filas', datasetId: 104, recursoId: null, buscar: ['Parques y Paseos'], usaMemoria: false });
    assert.equal(validarEleccion(salida({ tipo: 'no_esta', dataset_id: null, recurso_id: '' }), contexto).ok, true);
    assert.deepEqual(validarEleccion(salida({ recurso_id: '   ' }), contexto), { ok: false }, 'solo el vacío exacto');
  });

  it('sin contexto, o con null, no tira: nada es candidato', () => {
    assert.deepEqual(validarEleccion(salida(), null), { ok: false });
    assert.deepEqual(validarEleccion(salida()), { ok: false });
    assert.equal(validarEleccion(salida({ tipo: 'fuera_de_tema', dataset_id: null, recurso_id: null }), null).ok, true);
  });

  it('cada rechazo es un objeto nuevo: cambiar uno no cambia el siguiente', () => {
    const uno = validarEleccion(null, contexto);
    uno.ok = true;
    assert.deepEqual(validarEleccion(null, contexto), { ok: false });
    const otro = validarRedaccion(null, 1);
    otro.ok = true;
    assert.deepEqual(validarRedaccion(null, 1), { ok: false });
  });

  it('un tipo desconocido no se usa', () => {
    assert.deepEqual(validarEleccion(salida({ tipo: 'cifra' }), contexto), { ok: false });
    assert.deepEqual(validarEleccion(salida({ tipo: 'FILAS' }), contexto), { ok: false });
  });

  it('buscar: hasta 5 textos de hasta 60 caracteres (contados con Array.from); los vacíos se sacan', () => {
    assert.deepEqual(validarEleccion(salida({ buscar: ['a', 'b', 'c', 'd', 'e', 'f'] }), contexto), { ok: false });
    assert.deepEqual(validarEleccion(salida({ buscar: ['x'.repeat(61)] }), contexto), { ok: false });
    assert.equal(validarEleccion(salida({ buscar: ['x'.repeat(60)] }), contexto).ok, true);
    assert.equal(validarEleccion(salida({ buscar: ['🌳'.repeat(60)] }), contexto).ok, true, 'un emoji es un carácter');
    assert.deepEqual(validarEleccion(salida({ buscar: ['ok', 7] }), contexto), { ok: false });
    assert.deepEqual(validarEleccion(salida({ buscar: 'parques' }), contexto), { ok: false });
    assert.deepEqual(validarEleccion(salida({ buscar: ['', '  a  '] }), contexto).eleccion.buscar, ['a']);
  });

  it('usa_memoria es un booleano', () => {
    assert.deepEqual(validarEleccion(salida({ usa_memoria: 'true' }), contexto), { ok: false });
    assert.deepEqual(validarEleccion(salida({ usa_memoria: null }), contexto), { ok: false });
  });

  it('filas, dataset y cuenta necesitan un dataset; buscar solo queda en filas y en cuenta', () => {
    for (const tipo of ['filas', 'dataset', 'cuenta']) {
      assert.deepEqual(validarEleccion(salida({ tipo, dataset_id: null, recurso_id: null }), contexto), { ok: false }, tipo);
    }
    assert.deepEqual(validarEleccion(salida({ tipo: 'cuenta' }), contexto).eleccion.buscar, ['Parques y Paseos']);
    assert.deepEqual(validarEleccion(salida({ tipo: 'dataset' }), contexto).eleccion,
      { tipo: 'dataset', datasetId: 104, recursoId: 'rec-104-2025', buscar: [], usaMemoria: false });
  });

  it('no_esta, fuera_de_tema y sin_contexto salen sin dataset, sin archivo y sin textos', () => {
    for (const tipo of ['no_esta', 'fuera_de_tema', 'sin_contexto']) {
      assert.deepEqual(validarEleccion(salida({ tipo, dataset_id: null, recurso_id: null }), contexto).eleccion,
        { tipo, datasetId: null, recursoId: null, buscar: [], usaMemoria: false }, tipo);
      assert.deepEqual(validarEleccion(salida({ tipo }), contexto).eleccion,
        { tipo, datasetId: null, recursoId: null, buscar: [], usaMemoria: false }, `${tipo} con un candidato`);
    }
  });
});

describe('validarRedaccion', () => {
  const salida = (cambios = {}) => ({ texto: ' Figura en el archivo de 2026. ', filas: [0, 2], ...cambios });

  it('una salida buena: el texto recortado y los índices', () => {
    assert.deepEqual(validarRedaccion(salida(), 3), { ok: true, texto: 'Figura en el archivo de 2026.', filas: [0, 2] });
    assert.deepEqual(validarRedaccion(salida({ filas: [] }), 0), { ok: true, texto: 'Figura en el archivo de 2026.', filas: [] });
    assert.deepEqual(validarRedaccion(JSON.stringify(salida()), 3).filas, [0, 2]);
  });

  it('un texto de más de 700 caracteres, o vacío, no se usa', () => {
    assert.deepEqual(validarRedaccion(salida({ texto: 'a'.repeat(701) }), 3), { ok: false });
    assert.equal(validarRedaccion(salida({ texto: 'á'.repeat(700) }), 3).ok, true);
    assert.equal(validarRedaccion(salida({ texto: '🌳'.repeat(700) }), 3).ok, true);
    assert.deepEqual(validarRedaccion(salida({ texto: '   ' }), 3), { ok: false });
    assert.deepEqual(validarRedaccion(salida({ texto: 7 }), 3), { ok: false });
  });

  it('un índice de fila que no existe, o que no es un entero, no se usa', () => {
    assert.deepEqual(validarRedaccion(salida({ filas: [3] }), 3), { ok: false });
    assert.deepEqual(validarRedaccion(salida({ filas: [-1] }), 3), { ok: false });
    assert.deepEqual(validarRedaccion(salida({ filas: [0.5] }), 3), { ok: false });
    assert.deepEqual(validarRedaccion(salida({ filas: ['0'] }), 3), { ok: false });
    assert.deepEqual(validarRedaccion(salida({ filas: [0] }), 0), { ok: false });
    assert.deepEqual(validarRedaccion(salida({ filas: [0] }), undefined), { ok: false });
  });

  it('hasta 10 índices; los repetidos cuentan una vez', () => {
    assert.deepEqual(validarRedaccion(salida({ filas: Array.from({ length: 11 }, (_, i) => i) }), 20), { ok: false });
    assert.equal(validarRedaccion(salida({ filas: Array.from({ length: 10 }, (_, i) => i) }), 20).ok, true);
    assert.deepEqual(validarRedaccion(salida({ filas: [2, 0, 2] }), 3).filas, [2, 0]);
  });

  it('un JSON roto, incompleto o con claves de más no se usa', () => {
    assert.deepEqual(validarRedaccion('{"texto":', 3), { ok: false });
    assert.deepEqual(validarRedaccion({ texto: 'Hola.' }, 3), { ok: false });
    assert.deepEqual(validarRedaccion({ ...salida(), extra: true }, 3), { ok: false });
    assert.deepEqual(validarRedaccion(salida({ filas: null }), 3), { ok: false });
    for (const rara of [null, undefined, 7, []]) assert.deepEqual(validarRedaccion(rara, 3), { ok: false });
  });
});

describe('validarPropuesta (la salida de proponer, spec 2026-12-01, 3.5 y Ruling 1)', () => {
  // Una ficha guardada (la del borrador: version, entran y las tablas con todo) de dos tablas
  const columnaDeLaFicha = (nombre, tipo) => ({
    nombre, tipo, se_suma: tipo === 'numero' ? 'si' : null, unidad: null, unidad_origen: null, formato: tipo === 'numero' ? 'coma' : null,
    se_filtra_siempre: false, que_es: null, que_es_origen: null
  });
  const tablaDeLaFicha = (hojas, columnas) => ({
    hojas,
    cada_fila: { una: 'una fila', varias: 'filas', origen: null },
    se_cuenta: { tipo: 'filas', columna: null, una: 'una fila', varias: 'filas', origen: null },
    columna_nombre: null, fecha: null, reglas: [], columnas, aclaracion: null
  });
  const FICHA = Object.freeze({
    version: 1,
    entran: [0, 1],
    tablas: [
      tablaDeLaFicha([0], [columnaDeLaFicha('linea', 'categoria'), columnaDeLaFicha('pasajeros', 'numero')]),
      tablaDeLaFicha([1], [columnaDeLaFicha('parada', 'texto')])
    ]
  });
  // La misma, como la arma fichaParaProponer: por tabla, sus hojas y sus columnas con el tipo y los ejemplos
  const PARA_PROPONER = Object.freeze({
    tablas: [
      { hojas: ['Viajes'], columnas: [{ nombre: 'linea', tipo: 'categoria', ejemplos: ['1'] }, { nombre: 'pasajeros', tipo: 'numero', ejemplos: ['12'] }] },
      { hojas: ['Paradas'], columnas: [{ nombre: 'parada', tipo: 'texto', ejemplos: ['Parada Inventada'] }] }
    ]
  });
  const nombres = (una, varias) => ({ una, varias });
  const propuesta = ({ columnas = null, tablas = null } = {}) => ({
    tablas: tablas ?? [
      {
        cada_fila: nombres(' un viaje inventado ', 'viajes inventados'),
        se_cuenta: nombres('un viaje inventado', 'viajes inventados'),
        columnas: columnas ?? [
          { nombre: 'pasajeros', que_es: '  Los pasajeros\n del viaje. ', unidad: ' pasajeros ' },
          { nombre: 'linea', que_es: '', unidad: null }
        ]
      },
      { cada_fila: nombres('una parada inventada', 'paradas inventadas'), se_cuenta: nombres('una parada', 'paradas'), columnas: [] }
    ]
  });

  it('una propuesta buena: los textos recortados y en una línea, un vacío como null, con la ficha guardada o la de proponer', () => {
    const esperada = {
      tablas: [
        {
          cada_fila: { una: 'un viaje inventado', varias: 'viajes inventados' },
          se_cuenta: { una: 'un viaje inventado', varias: 'viajes inventados' },
          columnas: [
            { nombre: 'pasajeros', que_es: 'Los pasajeros del viaje.', unidad: 'pasajeros' },
            { nombre: 'linea', que_es: null, unidad: null }
          ]
        },
        { cada_fila: { una: 'una parada inventada', varias: 'paradas inventadas' }, se_cuenta: { una: 'una parada', varias: 'paradas' }, columnas: [] }
      ]
    };
    assert.deepEqual(validarPropuesta(propuesta(), FICHA), { ok: true, propuesta: esperada });
    assert.deepEqual(validarPropuesta(propuesta(), PARA_PROPONER), { ok: true, propuesta: esperada });
    // Un nombre vacío queda null: aplicarPropuesta no lo copia
    const sinNombre = propuesta();
    sinNombre.tablas[1].cada_fila = nombres('   ', 'paradas');
    assert.deepEqual(validarPropuesta(sinNombre, FICHA).propuesta.tablas[1].cada_fila, { una: null, varias: 'paradas' });
  });

  it('acepta el JSON como texto; uno roto, incompleto o con claves de más, en cualquier nivel, no', () => {
    assert.equal(validarPropuesta(JSON.stringify(propuesta()), FICHA).ok, true);
    assert.deepEqual(validarPropuesta('{"tablas": [', FICHA), { ok: false });
    assert.deepEqual(validarPropuesta({ ...propuesta(), extra: 1 }, FICHA), { ok: false });
    const conDeMas = (cambiar) => {
      const rara = propuesta();
      cambiar(rara.tablas[0]);
      return validarPropuesta(rara, FICHA);
    };
    assert.deepEqual(conDeMas((tabla) => { tabla.hojas = ['Viajes']; }), { ok: false }, 'una tabla con una clave de más');
    assert.deepEqual(conDeMas((tabla) => { delete tabla.se_cuenta; }), { ok: false }, 'una tabla sin se_cuenta');
    assert.deepEqual(conDeMas((tabla) => { tabla.cada_fila.origen = 'ia'; }), { ok: false }, 'los nombres con una clave de más');
    assert.deepEqual(conDeMas((tabla) => { delete tabla.cada_fila.varias; }), { ok: false }, 'los nombres sin el plural');
    assert.deepEqual(conDeMas((tabla) => { tabla.columnas[0].tipo = 'numero'; }), { ok: false }, 'una columna con una clave de más');
    assert.deepEqual(conDeMas((tabla) => { delete tabla.columnas[0].unidad; }), { ok: false }, 'una columna sin unidad');
    for (const rara of [null, undefined, 7, [], 'null', '[]', { tablas: null }, { tablas: {} }]) {
      assert.deepEqual(validarPropuesta(rara, FICHA), { ok: false }, JSON.stringify(rara));
    }
  });

  it('una tabla por cada tabla de la ficha, en su orden: ni una más ni una menos', () => {
    const [primera, segunda] = propuesta().tablas;
    assert.deepEqual(validarPropuesta({ tablas: [primera] }, FICHA), { ok: false });
    assert.deepEqual(validarPropuesta({ tablas: [primera, segunda, segunda] }, FICHA), { ok: false });
    assert.deepEqual(validarPropuesta({ tablas: [] }, FICHA), { ok: false });
    // En otro orden, las columnas de la primera no están en la segunda tabla de la ficha
    assert.deepEqual(validarPropuesta({ tablas: [segunda, primera] }, FICHA), { ok: false });
  });

  it('una columna que no está en su tabla (de otra tabla, con otras mayúsculas o inventada), o repetida, no se usa; una que falta, sí', () => {
    const conColumna = (columna) => validarPropuesta(propuesta({ columnas: [columna] }), FICHA);
    assert.deepEqual(conColumna({ nombre: 'parada', que_es: 'La parada.', unidad: null }), { ok: false }, 'de la otra tabla');
    assert.deepEqual(conColumna({ nombre: 'Pasajeros', que_es: 'Los pasajeros.', unidad: null }), { ok: false }, 'otras mayúsculas');
    assert.deepEqual(conColumna({ nombre: 'boletos', que_es: 'Los boletos.', unidad: null }), { ok: false }, 'inventada');
    assert.deepEqual(conColumna({ nombre: 'hoja', que_es: 'La hoja.', unidad: null }), { ok: false }, 'la columna fija no es de la ficha');
    assert.deepEqual(validarPropuesta(propuesta({ columnas: [
      { nombre: 'linea', que_es: 'La línea.', unidad: null }, { nombre: 'linea', que_es: 'Otra vez.', unidad: null }
    ] }), FICHA), { ok: false }, 'repetida');
    assert.equal(conColumna({ nombre: 'pasajeros', que_es: 'Los pasajeros.', unidad: null }).ok, true, 'falta linea: queda como está');
    assert.equal(validarPropuesta(propuesta({ columnas: [] }), FICHA).ok, true);
  });

  it('los largos de la ficha, con Array.from: hasta 120 caracteres los nombres y la unidad, 200 «Qué es»', () => {
    assert.equal(TOPES_DE_LA_FICHA.texto, 120);
    assert.equal(TOPES_DE_LA_FICHA.que_es, 200);
    const conNombre = (una) => {
      const larga = propuesta();
      larga.tablas[0].cada_fila = nombres(una, 'viajes');
      return validarPropuesta(larga, FICHA);
    };
    assert.deepEqual(conNombre('a'.repeat(121)), { ok: false });
    assert.equal(conNombre('a'.repeat(120)).ok, true);
    assert.equal(conNombre(`  ${'🚌'.repeat(120)}  `).ok, true, 'un emoji es un carácter, sin los espacios de los extremos');
    const conSeCuenta = propuesta();
    conSeCuenta.tablas[1].se_cuenta = nombres('una parada', 'p'.repeat(121));
    assert.deepEqual(validarPropuesta(conSeCuenta, FICHA), { ok: false });
    const conColumna = (columna) => validarPropuesta(propuesta({ columnas: [{ nombre: 'pasajeros', que_es: null, unidad: null, ...columna }] }), FICHA);
    assert.deepEqual(conColumna({ que_es: 'q'.repeat(201) }), { ok: false });
    assert.equal(conColumna({ que_es: 'q'.repeat(200) }).ok, true);
    assert.deepEqual(conColumna({ unidad: 'u'.repeat(121) }), { ok: false });
    assert.equal(conColumna({ unidad: 'u'.repeat(120) }).ok, true);
  });

  it('un tipo mal en cualquier campo no se usa, y una ficha rara tampoco: nunca tira', () => {
    const conColumna = (columna) => validarPropuesta(propuesta({ columnas: [{ nombre: 'pasajeros', que_es: null, unidad: null, ...columna }] }), FICHA);
    assert.deepEqual(conColumna({ que_es: 7 }), { ok: false });
    assert.deepEqual(conColumna({ unidad: ['pasajeros'] }), { ok: false });
    assert.deepEqual(conColumna({ nombre: null }), { ok: false });
    const conUna = propuesta();
    conUna.tablas[0].cada_fila = nombres(null, 'viajes');
    assert.deepEqual(validarPropuesta(conUna, FICHA), { ok: false });
    assert.deepEqual(validarPropuesta(propuesta({ columnas: 'pasajeros' }), FICHA), { ok: false });
    for (const ficha of [null, undefined, {}, { tablas: null }, { tablas: [null, 7] }, 'ficha']) {
      assert.doesNotThrow(() => validarPropuesta(propuesta(), ficha));
      assert.deepEqual(validarPropuesta(propuesta(), ficha), { ok: false }, JSON.stringify(ficha));
    }
    // Una tabla rara de la ficha no tiene columnas: solo se le pueden proponer los nombres
    const conTablaRara = validarPropuesta(propuesta({ tablas: [propuesta({ columnas: [] }).tablas[0], propuesta().tablas[1]] }), { tablas: [null, {}] });
    assert.equal(conTablaRara.ok, true);
  });

  it('cada rechazo es un objeto nuevo y la propuesta validada no comparte nada con la salida', () => {
    const uno = validarPropuesta(null, FICHA);
    uno.ok = true;
    assert.deepEqual(validarPropuesta(null, FICHA), { ok: false });
    const salida = propuesta();
    const { propuesta: validada } = validarPropuesta(salida, FICHA);
    validada.tablas[0].columnas[0].unidad = 'otra';
    assert.equal(salida.tablas[0].columnas[0].unidad, ' pasajeros ');
  });

  it('con la ficha que de verdad recibe proponer (fichaParaProponer de un archivo inventado y su borrador): valida, se aplica y la ficha sigue válida', () => {
    // Ejecución presupuestaria inventada: tres tablas, con Texto, Categoría, Número y Código
    const tabla = JSON.parse(fs.readFileSync(new URL('./fixtures/datito/fichas/ejecucion.json', import.meta.url), 'utf8'));
    const forma = formaDe(tabla);
    const borrador = armarBorrador({ tabla, forma });
    const paraProponer = fichaParaProponer({ tabla, ficha: borrador });
    assert.ok(paraProponer.tablas.length > 1);
    // Lo que respondería el modelo: los nombres de cada tabla y todas sus columnas, con su nombre exacto
    const salida = {
      tablas: paraProponer.tablas.map(({ columnas }, t) => ({
        cada_fila: { una: `una partida inventada ${t}`, varias: `partidas inventadas ${t}` },
        se_cuenta: { una: `una partida inventada ${t}`, varias: `partidas inventadas ${t}` },
        columnas: columnas.map(({ nombre, tipo }) => ({ nombre, que_es: `El dato inventado de ${nombre}.`, unidad: tipo === 'numero' ? 'pesos' : null }))
      }))
    };
    const conLaDeProponer = validarPropuesta(salida, paraProponer);
    assert.equal(conLaDeProponer.ok, true);
    assert.deepEqual(validarPropuesta(salida, borrador), conLaDeProponer, 'la ficha guardada y la de proponer dan lo mismo');
    const conPropuesta = aplicarPropuesta(borrador, conLaDeProponer.propuesta);
    const validada = validarFicha(conPropuesta, forma);
    assert.ok(validada.ok, JSON.stringify(validada.errores));
    conPropuesta.tablas.forEach((tablaDeLaFicha, t) => {
      assert.deepEqual(tablaDeLaFicha.cada_fila, { una: `una partida inventada ${t}`, varias: `partidas inventadas ${t}`, origen: 'ia' });
      for (const columna of tablaDeLaFicha.columnas) {
        assert.equal(columna.que_es_origen === 'ia' || columna.que_es_origen === 'diccionario', true, columna.nombre);
        if (columna.tipo === 'numero') assert.deepEqual([columna.unidad, columna.unidad_origen], ['pesos', 'ia']);
      }
    });
  });

  it('lo validado lo copia aplicarPropuesta (datitoFichas.js) con la marca de la IA, y los topes son los mismos en los dos archivos', () => {
    assert.equal(TOPES_DE_LA_FICHA, TOPES_DE_DATITO_FICHAS);
    const { propuesta: validada } = validarPropuesta(propuesta(), FICHA);
    const conPropuesta = aplicarPropuesta(FICHA, validada);
    assert.deepEqual(conPropuesta.tablas[0].cada_fila, { una: 'un viaje inventado', varias: 'viajes inventados', origen: 'ia' });
    const pasajeros = conPropuesta.tablas[0].columnas.find((columna) => columna.nombre === 'pasajeros');
    assert.deepEqual([pasajeros.que_es, pasajeros.que_es_origen, pasajeros.unidad, pasajeros.unidad_origen],
      ['Los pasajeros del viaje.', 'ia', 'pasajeros', 'ia']);
    // «Qué es» vacío no se copia
    assert.equal(conPropuesta.tablas[0].columnas.find((columna) => columna.nombre === 'linea').que_es, null);
  });
});

// Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, secciones 2.3, pasos 4 a 7, y 3): las reglas puras del
// buscador (BM25 con palabras vacías, recorte, prefijo de rescate y sinónimos, el de la maqueta), los candidatos, el archivo
// legible, la búsqueda en las filas y la validación de las dos salidas del modelo. Puro: sin base ni Date local.
// El catálogo (tests/fixtures/datito/catalogo.json) y las filas son inventados: ningún nombre ni cifra de producción.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SINONIMOS, UMBRAL, armarIndice, buscar, palabrasQueFaltan, candidatos, TOPES_DE_LA_BUSQUEDA,
  FORMATOS_LEGIBLES, esLegible, elegirArchivo, buscarFilas, ABREVIATURAS,
  TIPOS_DE_ELECCION, TOPES_DE_LAS_SALIDAS, ESQUEMA_ELEGIR, ESQUEMA_REDACTAR, validarEleccion, validarRedaccion
} from '../services/datitoReglas.js';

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

  // Spec 2026-12-03-datito-mejoras-entrega-1, sección 4: los sinónimos se buscan por las formas de número de la palabra
  it('los sinónimos, por las formas de número: «multa» y «multas» traen Infracciones; «cobran» y «cobra», Escala salarial', () => {
    assert.equal(buscar(INDICE, '¿Cuánto sale una multa?')[0]?.id, 109);
    assert.equal(buscar(INDICE, '¿Cuánto sale una MULTA?')[0]?.id, 109);
    assert.equal(buscar(INDICE, 'multas')[0]?.id, 109);
    assert.equal(buscar(INDICE, '¿Cuánto cobran?')[0]?.id, 105);
    assert.equal(buscar(INDICE, '¿Cuánto cobra un empleado?')[0]?.id, 105);
    assert.equal(buscar(INDICE, '¿Cuánto ganan?')[0]?.id, 105);
    assert.deepEqual(buscar(INDICE, 'colectivos'), buscar(INDICE, 'colectivo'), 'colectivo y colectivos son el mismo sinónimo');
  });

  // El recorte de la vocal final juntaba palabras distintas: el sinónimo de una no lo trae la otra
  it('el sinónimo no lo traen las palabras que solo comparten la raíz: «plazo», «cobro», «platos»', () => {
    const base = { descripcion: '', etiquetas: [], grupos: [], recursos: [] };
    const indice = armarIndice(conRelleno([
      { ...base, id: 1, titulo: 'Espacios verdes', descripcion: 'Parques y paseos públicos.' },
      { ...base, id: 2, titulo: 'Escala salarial', descripcion: 'Sueldos del personal por categoría.' },
      { ...base, id: 3, titulo: 'Presupuesto', descripcion: 'Gasto aprobado por finalidad.' },
      { ...base, id: 4, titulo: 'Plazos de obra y pago', descripcion: 'Plazos de las obras públicas.' },
      { ...base, id: 5, titulo: 'Estacionamiento medido', descripcion: 'Zonas y tarifas del estacionamiento.' },
      { ...base, id: 6, titulo: 'Gastronomía', descripcion: 'Platos típicos de la región.' }
    ]));
    // Primero, que los sinónimos de ese índice andan
    assert.equal(buscar(indice, 'plazas')[0]?.id, 1);
    assert.equal(buscar(indice, 'cobran')[0]?.id, 2);
    assert.equal(buscar(indice, 'plata')[0]?.id, 3);
    assert.deepEqual(ids(buscar(indice, '¿Cuál es el plazo de pago?')), [4]);
    assert.deepEqual(ids(buscar(indice, 'cobro del estacionamiento')), [5]);
    assert.deepEqual(ids(buscar(indice, 'platos típicos')), [6]);
    assert.deepEqual(palabrasQueFaltan(armarIndice(conRelleno([])), 'plazo cobro platos'), ['plazo', 'cobro', 'platos'],
      'no son sinónimos: se nombran como lo que falta');
  });

  it('una palabra en -en o -an que no es un verbo de un sinónimo no trae ninguno: «joven», «resumen», «origen»', () => {
    const indice = armarIndice(conRelleno([]));
    for (const palabra of ['joven', 'resumen', 'origen']) {
      assert.deepEqual(buscar(indice, palabra), [], palabra);
      assert.deepEqual(palabrasQueFaltan(indice, palabra), [palabra], palabra);
    }
  });

  it('«¿Quiénes son los funcionarios?» no usa «quienes» ni «son»: van a las palabras vacías', () => {
    const indice = armarIndice(conRelleno([
      { id: 1, titulo: 'Quiénes son', descripcion: 'Quienes son y son quienes.', etiquetas: ['son'], grupos: [], recursos: [] },
      { id: 2, titulo: 'Funcionarios', descripcion: '', etiquetas: [], grupos: [], recursos: [] }
    ]));
    assert.equal(indice.docs[0].largo, 0, 'tampoco entran al índice');
    assert.deepEqual(ids(buscar(indice, '¿Quiénes son los funcionarios?')), [2]);
    assert.deepEqual(buscar(indice, '¿Quiénes son?'), []);
  });

  it('las vacías nuevas (municipalidad, muni, listado, lista, información, archivo, dataset…) y sus formas de número', () => {
    const indice = armarIndice(conRelleno([
      {
        id: 1, titulo: 'Listado de la Municipalidad', descripcion: 'Lista e información del muni: archivo, archivos, dataset y datasets.',
        etiquetas: ['municipalidades', 'informaciones', 'listados', 'listas'], grupos: [], recursos: []
      }
    ]));
    assert.equal(indice.docs[0].largo, 0);
    assert.deepEqual(buscar(INDICE, 'listado de archivos del dataset de la municipalidad'), []);
    assert.deepEqual(palabrasQueFaltan(INDICE, 'listados y listas'), [], '«listados» y «listas» son vacías: no se nombran');
  });

  it('los nombres de los archivos entran una vez por nombre: 8 gemelos no dejan al dataset por debajo de uno igual con 2', () => {
    const base = { descripcion: 'Recorridos del transporte urbano.', etiquetas: [], grupos: [] };
    const gemelo = (id, formato, nombre = 'Recorridos 2026') => ({
      id, nombre, formato, url: 'u', cargado: '2026-01-02', columnas: []
    });
    const conOcho = {
      ...base, id: 1, titulo: 'Transporte',
      recursos: Array.from({ length: 8 }, (_, i) => gemelo(`ocho-${i}`, i % 2 === 0 ? 'XLSX' : 'CSV',
        i % 4 === 0 ? 'Recorridos 2026' : ' recorridos  2026 '))
    };
    const conDos = { ...base, id: 2, titulo: 'Transporte', recursos: [gemelo('dos-x', 'XLSX'), gemelo('dos-c', 'CSV')] };
    const indice = armarIndice(conRelleno([conOcho, conDos]));
    assert.equal(indice.docs[0].largo, indice.docs[1].largo, 'cada nombre cuenta una vez, sin tildes ni espacios de más');
    const [primero, segundo] = buscar(indice, 'transporte');
    assert.deepEqual([primero.id, segundo.id], [1, 2], 'a igual puntaje, por título y por id');
    assert.equal(primero.puntaje, segundo.puntaje);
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

  it('un sinónimo se reconoce por sus formas de número: «multa» y «cobra» no faltan', () => {
    assert.deepEqual(palabrasQueFaltan(INDICE, 'multa'), []);
    assert.deepEqual(palabrasQueFaltan(INDICE, '¿cuánto cobra un empleado?'), ['empleado']);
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
  // Un hoy fijo: el período de un archivo cuenta los años del nombre hasta el año que viene
  const HOY = '2026-12-03';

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

  it('el legible más nuevo, aunque haya uno no legible más nuevo y aunque no sea el primero', () => {
    assert.equal(elegirArchivo(datasetDe(101).recursos, { hoy: HOY }).id, 'rec-101-geojson');
    assert.equal(elegirArchivo(datasetDe(110).recursos, { hoy: HOY }).id, 'rec-110-xlsx', 'el PDF es más nuevo pero no se lee');
    // Sin año en el nombre, el período es el año de carga y, con el mismo año, decide el día
    const recursos = [
      { id: 'a', formato: 'CSV', cargado: '2024-01-01' },
      { id: 'b', formato: 'CSV', cargado: '2025-06-30' },
      { id: 'c', formato: 'XLSX', cargado: '2025-01-15' }
    ];
    assert.equal(elegirArchivo(recursos, { hoy: HOY }).id, 'b');
  });

  it('con el mismo período y el mismo día, el orden del portal; sin período, el más viejo', () => {
    assert.equal(elegirArchivo(datasetDe(106).recursos, { hoy: HOY }).id, 'rec-106-geojson');
    assert.equal(elegirArchivo([{ id: 'a', formato: 'CSV', cargado: null }, { id: 'b', formato: 'CSV', cargado: '2020-01-01' }],
      { hoy: HOY }).id, 'b');
  });

  // Un Consulados inventado, con el listado más viejo primero en el portal, y los gemelos CSV y XLSX
  const r = (id, nombre, cargado, formato = 'XLSX') => ({ id, nombre, cargado, formato, url: 'u', columnas: [] });

  it('el período manda: el año más nuevo del nombre, aunque se haya cargado antes; con el mismo, el día y el orden del portal', () => {
    const elegido = (recursos, opciones = {}) => elegirArchivo(recursos, { hoy: HOY, ...opciones }).id;
    assert.equal(elegido([r('a', 'Consulados 2021 - Listado', '2025-03-10'), r('b', 'Consulados 2025 - Listado', '2025-03-10')]), 'b');
    assert.equal(elegido([r('x', 'Paradas 2023', '2025-09-28', 'XLSX'), r('c', 'Paradas 2023', '2025-09-28', 'CSV')]), 'x');
    assert.equal(elegido([r('c', 'Paradas 2023', '2025-09-28', 'CSV'), r('x', 'Paradas 2023', '2025-09-28', 'XLSX')]), 'c');
    // El período manda, no el día de carga: el 2026 cargado antes que el 2020
    assert.equal(elegido([r('v', 'Listado 2026', '2025-01-01'), r('n', 'Listado 2020', '2025-06-01')]), 'v');
    // Sin año en el nombre vale el año de carga (2025), más nuevo que «1999»; con el mismo período, el orden del portal
    assert.equal(elegido([r('s', 'Listado', '2025-03-10'), r('a', 'Listado 1999', '2025-03-10')]), 's');
    assert.equal(elegido([r('s', 'Listado', '2025-03-10'), r('t', 'Listado de nuevo', '2025-03-10')]), 's');
    // El pedido sigue mandando
    assert.equal(elegido([r('a', 'Consulados 2021 - Listado', '2025-03-10'), r('b', 'Consulados 2025 - Listado', '2025-03-10')],
      { recursoId: 'a' }), 'a');
    // Un nombre que no es un texto no tiene año: vale el de carga
    assert.equal(elegido([r('s', null, '2025-03-10'), r('a', 'Listado 2001', '2025-03-10')]), 's');
  });

  it('el período manda también sin fecha de carga: «2027» cuenta en diciembre de 2026, y «2026» aunque se haya cargado en 2024', () => {
    const recursos = [
      r('rec-2021', 'Consulados 2021 - Listado', '2025-03-10'),
      r('rec-sin-anio', 'Consulados', '2025-03-10', 'CSV'),
      r('rec-2025', 'Consulados 2025 - Listado', '2025-03-10'),
      r('rec-2025-csv', 'Consulados 2025 - Listado', '2025-03-10', 'CSV'),
      r('rec-viejo', 'Consulados 2026', '2024-01-01', 'CSV'),
      r('rec-sin-fecha', 'Consulados 2027', null, 'CSV'),
      r('rec-nuevo', 'Consulados', '2025-11-30', 'CSV')
    ];
    assert.equal(elegirArchivo(recursos, { hoy: HOY }).id, 'rec-sin-fecha');
    assert.equal(elegirArchivo(recursos.filter((recurso) => recurso.id !== 'rec-sin-fecha'), { hoy: HOY }).id, 'rec-viejo');
  });

  it('el pedido, si es del dataset y legible, aunque sea más viejo', () => {
    assert.equal(elegirArchivo(datasetDe(101).recursos, { recursoId: 'rec-101-csv', hoy: HOY }).id, 'rec-101-csv');
    assert.equal(elegirArchivo(datasetDe(104).recursos, { recursoId: 'rec-104-2025', hoy: HOY }).id, 'rec-104-2025');
  });

  it('un pedido que no es legible, o que no está, da el legible más nuevo', () => {
    assert.equal(elegirArchivo(datasetDe(101).recursos, { recursoId: 'rec-101-kml', hoy: HOY }).id, 'rec-101-geojson');
    assert.equal(elegirArchivo(datasetDe(104).recursos, { recursoId: 'rec-104-pdf', hoy: HOY }).id, 'rec-104-2026');
    assert.equal(elegirArchivo(datasetDe(104).recursos, { recursoId: 'rec-101-csv', hoy: HOY }).id, 'rec-104-2026');
  });

  it('un dataset sin legibles, sin recursos o con una lista rara da null', () => {
    assert.equal(elegirArchivo(datasetDe(111).recursos, { hoy: HOY }), null);
    assert.equal(elegirArchivo(datasetDe(111).recursos, { recursoId: 'rec-111-pdf', hoy: HOY }), null);
    assert.equal(elegirArchivo([], { hoy: HOY }), null);
    assert.equal(elegirArchivo(undefined, { hoy: HOY }), null);
    assert.equal(elegirArchivo([null, 7, { formato: 'CSV' }], { hoy: HOY }).formato, 'CSV');
    // Sin opciones tampoco tira
    assert.equal(elegirArchivo([]), null);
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

  // Las filas con plurales, abreviaturas y peso (spec 2026-12-03-datito-mejoras-entrega-1, sección 3)
  const LUGARES = {
    columnas: ['lugar', 'cargo', 'domicilio', 'norma'],
    filas: [
      ['Farmacia Central', 'Encargado', 'Av. Libertador 1200', 'N° 8'],
      ['Dir. Gral. de Plazas', 'Responsable', 'Bº Pueyrredón', 'Res. 0412/26'],
      ['Dirección General de Parques, Paseos y Espacios Verdes', 'Director', 'Calle Inventada 10', ''],
      ['Coordinación de Ferias', 'Coordinadora', 'Barrio Inventado', 'Nro. 15']
    ]
  };
  const indicesDe = (textos, tope) => buscarFilas(LUGARES, textos, tope).map((r) => r.indice);

  it('ABREVIATURAS: la lista fija, congelada, con la abreviatura sin punto y las palabras sin tildes', () => {
    assert.deepEqual({ ...ABREVIATURAS }, {
      dir: ['direccion', 'director', 'directora'], gral: ['general'],
      sec: ['secretaria', 'secretario'], secr: ['secretaria', 'secretario'], subsec: ['subsecretaria', 'subsecretario'],
      av: ['avenida'], avda: ['avenida'], dr: ['doctor', 'doctora'], dra: ['doctor', 'doctora'],
      ing: ['ingeniero', 'ingeniera'], lic: ['licenciado', 'licenciada'], prof: ['profesor', 'profesora'],
      coord: ['coordinacion', 'coordinador', 'coordinadora'], depto: ['departamento'], dpto: ['departamento'],
      adm: ['administracion'], admin: ['administracion'], mun: ['municipal', 'municipalidad'],
      munic: ['municipal', 'municipalidad'], pcia: ['provincia', 'provincial'], prov: ['provincia', 'provincial'],
      gob: ['gobierno']
    });
    assert.ok(Object.isFrozen(ABREVIATURAS));
    for (const palabras of Object.values(ABREVIATURAS)) assert.ok(Object.isFrozen(palabras));
  });

  it('cada abreviatura vale por sus palabras, sin importar el punto ni las mayúsculas', () => {
    const tabla = {
      columnas: ['a'],
      filas: [
        ['Sec. de Cultura'], ['SECR. de Cultura'], ['Subsec. de Cultura'], ['Avda. Costanera'], ['Dra. Inventada'],
        ['Ing. Inventado'], ['Lic. Inventada'], ['Prof. Inventado'], ['Coord. de Ferias'], ['Depto. Contable'],
        ['Dpto. Contable'], ['Adm. Central'], ['Admin. Central'], ['Mun. Inventada'], ['Munic. Inventada'],
        ['Pcia. del Chubut'], ['Prov. del Chubut'], ['Gob. del Chubut'], ['Dr. Inventado']
      ]
    };
    const indices = (texto) => buscarFilas(tabla, [texto]).map((r) => r.indice);
    assert.deepEqual(indices('secretaria de cultura'), [0, 1]);
    assert.deepEqual(indices('subsecretario de cultura'), [2]);
    assert.deepEqual(indices('avenida costanera'), [3]);
    assert.deepEqual(indices('doctora'), [4, 18]);
    assert.deepEqual(indices('ingeniero'), [5]);
    assert.deepEqual(indices('licenciada'), [6]);
    assert.deepEqual(indices('profesora'), [7]);
    assert.deepEqual(indices('coordinacion de ferias'), [8]);
    assert.deepEqual(indices('departamento contable'), [9, 10]);
    assert.deepEqual(indices('administracion central'), [11, 12]);
    assert.deepEqual(indices('municipalidad'), [13, 14]);
    assert.deepEqual(indices('provincia del chubut'), [15, 16]);
    assert.deepEqual(indices('gobierno del chubut'), [17]);
    // Una palabra que empieza como la abreviatura o como la palabra no es ninguna de las dos
    const parecidas = { columnas: ['a'], filas: [['Dirigente General'], ['Directorio General']] };
    assert.deepEqual(buscarFilas(parecidas, ['director general']), []);
  });

  it('por palabras: con el recorte del plural y la vocal final, y con las abreviaturas de la celda', () => {
    assert.deepEqual(indicesDe(['farmacias']), [0]);
    assert.deepEqual(indicesDe(['director']), [1, 2], '«Dir.» y «Director», no «Dirección»');
    assert.deepEqual(indicesDe(['general']), [1, 2], '«Gral.» y «General»');
    assert.deepEqual(indicesDe(['avenida libertador']), [0]);
    assert.deepEqual(indicesDe(['barrio pueyrredon']), [1], '«Bº», no «Barrio Inventado» sin «Pueyrredón»');
    assert.deepEqual(indicesDe(['numero 8']), [0]);
    assert.deepEqual(indicesDe(['número 15']), [3], '«Nro.»');
    assert.deepEqual(indicesDe(['n° 15']), [3], 'el texto pasa por lo mismo que la celda');
    assert.deepEqual(indicesDe(['coordinador']), [3], '«Coordinadora» por el recorte, no «Coordinación»');
    assert.deepEqual(indicesDe(['gral. de parques']), [2], 'una abreviatura del texto vale por la palabra de la celda');
    // La sigla pegada al número: «Nº8» y «Nro15» también son «numero 8» y «numero 15»
    const pegadas = { columnas: ['a'], filas: [['Local Nº8'], ['Local Nro15'], ['Local 815']] };
    assert.deepEqual(buscarFilas(pegadas, ['numero 8']).map((r) => r.indice), [0]);
    assert.deepEqual(buscarFilas(pegadas, ['(15)']).map((r) => r.indice), [1], 'el 15 de «nro15» es una palabra');
  });

  it('cada palabra del texto en una misma celda; las vacías («y», «de») no se exigen', () => {
    const resultado = buscarFilas(LUGARES, ['parques y paseos', 'director']);
    assert.deepEqual(resultado.map((r) => r.indice), [2, 1], 'la fila 2 tiene los dos textos; la 1, solo «Dir.»');
    assert.equal(resultado[0].fila, LUGARES.filas[2]);
    assert.deepEqual(indicesDe(['farmacia encargado']), [], 'en dos celdas no vale');
    assert.deepEqual(indicesDe(['plazas de pueyrredon']), []);
  });

  it('un texto que está entero dentro de una celda sigue valiendo, aunque corte las palabras', () => {
    assert.deepEqual(indicesDe(['0412']), [1]);
    assert.deepEqual(indicesDe(['412/2']), [1]);
    assert.deepEqual(indicesDe(['ral. de pla']), [1]);
    // Los signos de las expresiones regulares se buscan tal cual
    const signos = { columnas: ['a'], filas: [['Expte. (a) 12*3 [x] ¿sí?'], ['Expte. a 1223 x']] };
    assert.deepEqual(buscarFilas(signos, ['(a) 12*3 [x']).map((r) => r.indice), [0]);
    assert.deepEqual(buscarFilas(signos, ['12*3', '[x] ¿si?', '+(']).map((r) => r.indice), [0]);
  });

  it('el orden: primero las que tienen todos los textos; después, el texto más raro pesa más; con el mismo peso, el archivo', () => {
    const filas = Array.from({ length: 40 }, (_, i) => ['Director', `Área número ${i + 1}`]);
    filas[25] = ['Director', 'Parques Inventados'];
    filas.push(['Coordinador', 'Parques Inventados']);
    const tabla = { columnas: ['cargo', 'area'], filas };
    const indices = (tope) => buscarFilas(tabla, ['parques inventados', 'director'], tope).map((r) => r.indice);
    assert.deepEqual(indices(2), [25, 40], 'la de los dos textos y, después, la de «Parques Inventados» (2 filas de 41)');
    assert.deepEqual(indices(5), [25, 40, 0, 1, 2], 'las de «Director» (40 de 41), en el orden del archivo');
    assert.equal(indices().length, 20);

    // Dos textos con el mismo peso: el orden del archivo, mezclando las filas de uno y de otro
    const parejos = { columnas: ['a'], filas: [['Beta'], ['Alfa'], ['Beta'], ['Alfa'], ['Gamma']] };
    assert.deepEqual(buscarFilas(parejos, ['alfa', 'beta']).map((r) => r.indice), [0, 1, 2, 3]);
  });

  it('sin textos o solo con vacíos, ninguna fila; solo con palabras vacías, el texto entero', () => {
    assert.deepEqual(buscarFilas(LUGARES, []), []);
    assert.deepEqual(buscarFilas(LUGARES, ['', ' ']), []);
    assert.deepEqual(indicesDe(['de']), [1, 2, 3], 'sin palabras que comparar, vale el texto entero');
  });

  // El peor caso de los topes de lectura (docs/temas/datito.md, «Los archivos»): 20.000 filas por 30 columnas de 20
  // caracteres, unas 600.000 celdas (con celdas más largas, la tabla pasa los 16 MB de TOPE_DE_LA_TABLA y no se usa). Ordenar
  // obliga a recorrer todo el archivo y el proceso es uno solo para todo el RPAD. Medido el 03/12/2026 (Node 22, en una Mac, no en
  // el hosting), el mínimo de 3 llamadas: unos 106 ms sin coincidencias (lo mismo que la búsqueda de cb63ce3), unos 144 ms con
  // coincidencias en todas las filas (40 ms antes, que cortaba en las primeras 20) y unos 157 ms con cinco textos que pasan el
  // filtro barato en todas las celdas y no se completan en ninguna, el peor caso (37 ms antes: unas 4 veces más). Ese mismo caso
  // con tildes en todas las celdas anda por los 300 ms (150 ms antes) y no está acá: dejaría el techo sin margen.
  // El techo es el doble de la más lenta de estas tres, redondeado hacia arriba a 100 ms: 2 × 157 = 314 → 400. Se toma el mínimo
  // de 3 llamadas: una sola, con otros procesos corriendo, queda con poco margen. Si molesta, se mide antes de subirlo
  const TECHO_MS = 400;
  const FILAS = 20000;
  const COLUMNAS = 30;
  // El resultado de la última llamada y el menor de los 3 tiempos
  const medir = (tabla, textos) => {
    let resultado;
    let menor = Infinity;
    for (let vez = 0; vez < 3; vez++) {
      const inicio = performance.now();
      resultado = buscarFilas(tabla, textos);
      menor = Math.min(menor, performance.now() - inicio);
    }
    return { resultado, ms: menor };
  };

  it(`el peor caso (${FILAS} filas por ${COLUMNAS} columnas), sin ninguna coincidencia, tarda menos de ${TECHO_MS} ms`, () => {
    // Celdas de 20 caracteres con tildes y eñes (pasan por la normalización, lo caro), sin «farmaci», «turn», «hospital»
    // ni «regional»
    const silabas = ['ba', 'ce', 'di', 'lo', 'mu', 'pa', 're', 'si', 'to', 'vé', 'ga', 'ñu'];
    const celda = (i, c) => Array.from({ length: 10 }, (_, k) => silabas[(i * 7 + c * 5 + k * 3) % silabas.length]).join('')
      .slice(0, 20);
    const tabla = {
      columnas: [],
      filas: Array.from({ length: FILAS }, (_, i) => Array.from({ length: COLUMNAS }, (_, c) => celda(i, c)))
    };
    const { resultado, ms } = medir(tabla, ['farmacias de turno', 'hospital regional']);
    assert.deepEqual(resultado, []);
    assert.ok(ms < TECHO_MS, `tardó ${Math.round(ms)} ms`);
  });

  it(`el peor caso (${FILAS} filas por ${COLUMNAS} columnas), con los dos textos en todas las filas, tarda menos de ${TECHO_MS} ms`, () => {
    // Las 29 primeras celdas pasan el filtro barato («farmaci» y «central») y hay que partirlas, pero no tienen las
    // palabras; la última las tiene, en otro orden y en plural
    const tabla = {
      columnas: [],
      filas: Array.from({ length: FILAS }, (_, i) => [
        ...Array.from({ length: COLUMNAS - 1 }, (_, c) => `Farmacieros Central${(i + c) % 10}`),
        'Farmacias Centrales.'
      ])
    };
    const { resultado, ms } = medir(tabla, ['farmacia central', 'centrales farmacias']);
    assert.deepEqual(resultado.map((r) => r.indice), Array.from({ length: 20 }, (_, i) => i));
    assert.ok(ms < TECHO_MS, `tardó ${Math.round(ms)} ms`);
  });

  it(`el peor caso (${FILAS} filas por ${COLUMNAS} columnas), con cinco textos que pasan el filtro en todas las celdas y no se completan, tarda menos de ${TECHO_MS} ms`, () => {
    // Cada celda tiene «farmaci», la raíz de la primera palabra de los cinco textos: el filtro barato la deja pasar y hay que
    // partirla y comparar los cinco, sin que ninguno se complete
    const tabla = {
      columnas: [],
      filas: Array.from({ length: FILAS }, (_, i) => Array.from({ length: COLUMNAS }, (_, c) => `Farmacieros Plaza ${(i + c) % 10}`))
    };
    const textos = ['farmacia central del barrio norte', 'farmacias de turno de la zona sur', 'farmacia de guardia del hospital',
      'farmacia plazoleta mayor', 'farmacias del centro comercial'];
    const { resultado, ms } = medir(tabla, textos);
    assert.deepEqual(resultado, []);
    assert.ok(ms < TECHO_MS, `tardó ${Math.round(ms)} ms`);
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

  it('el detector de los tests encuentra lo que la API no acepta', () => {
    assert.deepEqual(problemasDelEsquema({
      type: 'object', properties: { a: { type: 'string', maxLength: 3 }, b: { type: 'array', items: { type: 'object', properties: {} }, maxItems: 2 } },
      required: ['a']
    }), [': additionalProperties', ': required', '.a: maxLength', '.b: maxItems', '.b[]: additionalProperties']);
  });
});

describe('validarEleccion', () => {
  // Los archivos mostrados a cada candidato, en el orden en que fueron al modelo: el id corto de la salida es el lugar, desde 1
  const MOSTRADOS = new Map([
    [101, ['rec-101-geojson', 'rec-101-xlsx', 'rec-101-csv']],
    [104, ['rec-104-2026', 'rec-104-2025']]
  ]);
  const contexto = { candidatos: [101, 104], archivos: MOSTRADOS };
  const salida = (cambios = {}) => ({
    tipo: 'filas', dataset_id: 104, recurso_id: '2', buscar: [' Parques y Paseos '], usa_memoria: false, ...cambios
  });

  it('una salida buena, en camelCase, con los textos de buscar recortados y el id corto traducido al del portal', () => {
    assert.deepEqual(validarEleccion(salida(), contexto), {
      ok: true, eleccion: { tipo: 'filas', datasetId: 104, recursoId: 'rec-104-2025', buscar: ['Parques y Paseos'], usaMemoria: false }
    });
    assert.deepEqual(validarEleccion(salida({ recurso_id: null, usa_memoria: true, buscar: [] }), contexto).eleccion,
      { tipo: 'filas', datasetId: 104, recursoId: null, buscar: [], usaMemoria: true });
  });

  // Spec 2026-12-03-datito-mejoras-entrega-1, sección 2: el modelo recibe un id corto por archivo y el servidor lo traduce
  it('el id corto es el lugar del archivo entre los mostrados a ese candidato: "2" con 3 mostrados, el segundo', () => {
    const elegido = (cambios) => validarEleccion(salida(cambios), contexto);
    assert.equal(elegido({ dataset_id: 101, recurso_id: '2' }).eleccion.recursoId, 'rec-101-xlsx');
    assert.equal(elegido({ dataset_id: 101, recurso_id: '1' }).eleccion.recursoId, 'rec-101-geojson');
    assert.equal(elegido({ dataset_id: 101, recurso_id: '3' }).eleccion.recursoId, 'rec-101-csv');
    assert.equal(elegido({ dataset_id: 104, recurso_id: '1' }).eleccion.recursoId, 'rec-104-2026');
    assert.equal(elegido({ tipo: 'dataset', recurso_id: '1' }).eleccion.recursoId, 'rec-104-2026');
    assert.equal(elegido({ tipo: 'cuenta', recurso_id: '2' }).eleccion.recursoId, 'rec-104-2025');
    // El de otro candidato no se mezcla: "3" existe para el 101 y no para el 104
    assert.deepEqual(elegido({ dataset_id: 104, recurso_id: '3' }),
      { ok: true, eleccion: { tipo: 'filas', datasetId: 104, recursoId: null, buscar: ['Parques y Paseos'], usaMemoria: false } });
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
    assert.deepEqual(validarEleccion(salida(), { candidatos: null, archivos: MOSTRADOS }), { ok: false });
  });

  // Spec 2026-12-03-datito-mejoras-entrega-1, sección 4: no se tira una buena elección por el archivo
  it('un recurso_id que no es uno de los ids cortos de ese candidato pasa a null (el primero) y la elección se usa', () => {
    const conElPrimero = {
      ok: true, eleccion: { tipo: 'filas', datasetId: 104, recursoId: null, buscar: ['Parques y Paseos'], usaMemoria: false }
    };
    // El id del portal ya no vale: el modelo no lo recibe. Tampoco un lugar que no existe ni lo que no es el texto de un lugar
    const noSonIdsCortos = ['rec-104-2025', 'rec-104-2026', 'rec-999', '3', '9', '0', '-1', '02', '1.0', ' 2', '2 ', '   ', '2e0',
      '99999999999999999999', 'constructor', '__proto__', 'length', 2, 7, true, {}, ['2']];
    for (const recurso_id of noSonIdsCortos) {
      assert.deepEqual(validarEleccion(salida({ recurso_id }), contexto), conElPrimero, JSON.stringify(recurso_id));
    }
    assert.deepEqual(validarEleccion(salida({ tipo: 'no_esta', dataset_id: null, recurso_id: '2' }), contexto).eleccion,
      { tipo: 'no_esta', datasetId: null, recursoId: null, buscar: [], usaMemoria: false });
  });

  it('sin la lista de los archivos mostrados a ese candidato (o con una que no sirve), null: no tira ni rechaza la elección', () => {
    const sinLista = [undefined, null, {}, [], { 104: ['rec-104-2026', 'rec-104-2025'] }, new Map(), new Map([[101, ['rec-101-csv']]]),
      new Map([[104, 'rec-104-2026']]), new Map([[104, null]]), new Map([[104, [null, 7]]]), new Map([[104, ['', '']]])];
    for (const archivos of sinLista) {
      const validada = validarEleccion(salida(), { candidatos: [101, 104], archivos });
      assert.equal(validada.ok, true);
      assert.equal(validada.eleccion.recursoId, null);
    }
    assert.equal(validarEleccion(salida(), { candidatos: [104] }).eleccion.recursoId, null);
  });

  // Ruling 19: el modelo puede mandar "" en lugar de null; también sin dataset (no_esta y los otros)
  it('un recurso_id vacío ("") cuenta como null: el primer archivo', () => {
    assert.deepEqual(validarEleccion(salida({ recurso_id: '' }), contexto).eleccion,
      { tipo: 'filas', datasetId: 104, recursoId: null, buscar: ['Parques y Paseos'], usaMemoria: false });
    assert.equal(validarEleccion(salida({ tipo: 'no_esta', dataset_id: null, recurso_id: '' }), contexto).ok, true);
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

  // Spec 2026-12-03-datito-mejoras-entrega-1, sección 4: una salida apenas pasada se recorta en vez de tirarse
  it('buscar: más de 5 textos, se usan los 5 primeros', () => {
    assert.deepEqual(validarEleccion(salida({ buscar: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }), contexto).eleccion.buscar,
      ['a', 'b', 'c', 'd', 'e']);
    assert.deepEqual(validarEleccion(salida({ buscar: ['', 'a', 7, 'b', ' ', 'c', null, 'd', 'e', 'f'] }), contexto).eleccion.buscar,
      ['a', 'b', 'c', 'd', 'e'], 'los 5 primeros que sirven');
  });

  it('buscar: un texto de más de 60 caracteres se corta en la última palabra entera antes de los 60, o en 60 sin espacios', () => {
    const setenta = `${'palabra '.repeat(7)}otrapalabra xy`;
    assert.equal(Array.from(setenta).length, 70);
    assert.deepEqual(validarEleccion(salida({ buscar: [setenta] }), contexto).eleccion.buscar,
      ['palabra palabra palabra palabra palabra palabra palabra']);
    // El carácter 61 es un espacio: los 60 primeros son palabras enteras
    const justo = `${'a'.repeat(29)} ${'b'.repeat(30)} resto`;
    assert.deepEqual(validarEleccion(salida({ buscar: [justo] }), contexto).eleccion.buscar, [`${'a'.repeat(29)} ${'b'.repeat(30)}`]);
    assert.deepEqual(validarEleccion(salida({ buscar: ['x'.repeat(70)] }), contexto).eleccion.buscar, ['x'.repeat(60)]);
    assert.deepEqual(validarEleccion(salida({ buscar: ['🌳'.repeat(70)] }), contexto).eleccion.buscar, ['🌳'.repeat(60)],
      'contados con Array.from: un emoji es un carácter');
    assert.deepEqual(validarEleccion(salida({ buscar: ['x'.repeat(60)] }), contexto).eleccion.buscar, ['x'.repeat(60)]);
    assert.deepEqual(validarEleccion(salida({ buscar: [`  ${'y'.repeat(60)}  `] }), contexto).eleccion.buscar, ['y'.repeat(60)],
      'se recorta antes de medir');
  });

  it('buscar: los textos que no son texto o quedan vacíos, afuera; una salida sin lista no se usa', () => {
    assert.deepEqual(validarEleccion(salida({ buscar: ['ok', 7, null, { a: 1 }, ['x']] }), contexto).eleccion.buscar, ['ok']);
    assert.deepEqual(validarEleccion(salida({ buscar: ['', '  a  '] }), contexto).eleccion.buscar, ['a']);
    assert.deepEqual(validarEleccion(salida({ buscar: [7] }), contexto).eleccion.buscar, []);
    // Que sea una lista es la forma del esquema, como las claves: sin lista, la salida es otra cosa
    assert.deepEqual(validarEleccion(salida({ buscar: 'parques' }), contexto), { ok: false });
    assert.deepEqual(validarEleccion(salida({ buscar: null }), contexto), { ok: false });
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

  it('un texto de más de 700 caracteres, o vacío, sigue sin usarse', () => {
    assert.deepEqual(validarRedaccion(salida({ texto: 'a'.repeat(701) }), 3), { ok: false });
    assert.equal(validarRedaccion(salida({ texto: 'á'.repeat(700) }), 3).ok, true);
    assert.equal(validarRedaccion(salida({ texto: '🌳'.repeat(700) }), 3).ok, true);
    assert.deepEqual(validarRedaccion(salida({ texto: '   ' }), 3), { ok: false });
    assert.deepEqual(validarRedaccion(salida({ texto: 7 }), 3), { ok: false });
  });

  // Spec 2026-12-03-datito-mejoras-entrega-1, sección 4: los índices que sobran se descartan, la frase se usa
  it('un índice de fila repetido, que no existe o que no es un entero se descarta', () => {
    assert.deepEqual(validarRedaccion(salida({ filas: [3, 3, 99, 1] }), 4),
      { ok: true, texto: 'Figura en el archivo de 2026.', filas: [3, 1] });
    for (const malo of [3, -1, 0.5, '0', null, Number.NaN]) {
      assert.deepEqual(validarRedaccion(salida({ filas: [malo, 1] }), 3).filas, [1], String(malo));
    }
    assert.deepEqual(validarRedaccion(salida({ filas: [0] }), 0), { ok: true, texto: 'Figura en el archivo de 2026.', filas: [] });
    assert.deepEqual(validarRedaccion(salida({ filas: [0] }), undefined).filas, [], 'sin filas recibidas, ninguna');
  });

  it('hasta 10 índices: de más, los 10 primeros válidos; los repetidos cuentan una vez', () => {
    assert.deepEqual(validarRedaccion(salida({ filas: Array.from({ length: 12 }, (_, i) => i) }), 20).filas,
      Array.from({ length: 10 }, (_, i) => i));
    assert.deepEqual(validarRedaccion(salida({ filas: [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 6, 7, 8, 9, 10] }), 20).filas,
      Array.from({ length: 10 }, (_, i) => i));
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

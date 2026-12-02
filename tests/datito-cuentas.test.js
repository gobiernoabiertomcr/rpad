// Datito en Datasets, entrega 2 (spec 2026-12-01-datito-fichas-y-cuentas, secciones 1, 3.3, 3.4 y 5): las cuentas, puras.
// Las tablas se arman en el test con la forma que devuelve el lector (todo texto; un XLSX con la columna fija `hoja`, un zip
// de GeoJSON con `capa`, un CSV sin columna fija) y nombres y cifras inventados. Las filas se congelan: una cuenta nunca
// cambia la tabla (la comparten las preguntas en curso).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  OPERACIONES, TOPES_DE_LA_CUENTA, UMBRAL_SIN_NUMERO, ESQUEMA_PLANTEAR, validarPlan, validarFrase, leerNumero, calcularCuenta,
  formatearCifra, armarCuenta
} from '../services/datitoCuentas.js';
import * as numeros from '../services/datitoNumeros.js';
import { formaDe, validarFicha, columnaFijaDe, fichaParaPlantear, TOPE_DEL_MOTIVO } from '../services/datitoFichas.js';
import { textoDe } from '../services/datitoReglas.js';

// ---------------------------------------------------------------------------------------------------------------------
// Las tablas y las fichas

const congelar = (tabla) => {
  for (const fila of tabla.filas) Object.freeze(fila);
  Object.freeze(tabla.filas);
  Object.freeze(tabla.columnas);
  return Object.freeze(tabla);
};
const SIN_CORTE = Object.freeze({ cortado: false, cortado_filas: false, cortado_columnas: false });

// Un CSV (o un GeoJSON suelto): una sola fuente, sin nombre ni columna fija
const csv = (columnas, filas) => congelar({ columnas: [...columnas], filas, ...SIN_CORTE, fuentes: [{ nombre: null, columnas: [...columnas] }] });

// Un libro (fija 'hoja') o un zip de GeoJSON (fija 'capa'), con las mismas columnas en cada hoja
const conHojas = (fija, columnas, hojas) => congelar({
  columnas: [fija, ...columnas],
  filas: hojas.flatMap(({ nombre, filas }) => filas.map((fila) => [nombre, ...fila])),
  ...SIN_CORTE,
  fuentes: hojas.map(({ nombre }) => ({ nombre, columnas: [...columnas] }))
});

const col = (nombre, tipo, cambios = {}) => ({
  nombre, tipo, se_suma: null, unidad: null, unidad_origen: null, formato: null, se_filtra_siempre: false, que_es: null,
  que_es_origen: null, ...cambios
});
const num = (nombre, cambios = {}) => col(nombre, 'numero', { se_suma: 'si', ...cambios });
const POR_FILA = Object.freeze({ una: 'una fila', varias: 'filas', origen: null });

const tablaDeFicha = (hojas, columnas, cambios = {}) => ({
  hojas,
  cada_fila: { ...POR_FILA },
  se_cuenta: { tipo: 'filas', columna: null, ...POR_FILA },
  columna_nombre: null,
  fecha: null,
  reglas: [],
  columnas,
  aclaracion: null,
  ...cambios
});

// La ficha, validada contra la forma del archivo como la guarda la pestaña
const fichaDe = (tabla, tablas) => {
  const resultado = validarFicha({ version: 1, entran: tablas.flatMap((t) => t.hojas), tablas }, formaDe(tabla));
  assert.ok(resultado.ok, JSON.stringify(resultado.errores));
  return resultado.ficha;
};

const plan = (cambios = {}) => ({
  tabla: 0, operacion: 'contar', columna: null, agrupar_por: null, filtros: [], fecha: null, porcentaje_de: null,
  frase: 'Son {resultado}.', ...cambios
});

const sinAfuera = (total) => ({ total, entraron: total, por_regla: 0, sin_dato: 0, sin_numero: 0 });

// Los recorridos de colectivo (un zip de GeoJSON): 43 recorridos de 24 líneas inventadas, la mitad escritas en mayúsculas
const LINEAS = ['1', '2', '3', '4', '5u', '6ah', '6h', '7', '8', '8ah', '8h', '9', '9a', '10', '11', '12', '13', '14', '15', '16',
  '17', '18', '19', '20'];
const RECORRIDOS = [
  ...LINEAS.map((linea, i) => [linea, 'Ida', i < 12 ? 'Patagonia Inventada SA' : 'Costa Inventada SRL']),
  ...LINEAS.slice(0, 19).map((linea, i) => [linea.toUpperCase(), 'Vuelta', i < 12 ? 'Patagonia Inventada SA' : 'Costa Inventada SRL'])
];
const COLECTIVOS = conHojas('capa', ['linea', 'sentido', 'empresa'], [
  { nombre: 'recorridos-todas-las-lineas.geojson', filas: RECORRIDOS },
  { nombre: 'linea-1.geojson', filas: [['1', 'Ida', 'Patagonia Inventada SA'], ['1', 'Vuelta', 'Patagonia Inventada SA']] }
]);
const fichaDeColectivos = (seCuenta) => fichaDe(COLECTIVOS, [tablaDeFicha([0], [
  col('linea', 'categoria'), col('sentido', 'categoria'), col('empresa', 'categoria')
], { cada_fila: { una: 'un recorrido', varias: 'recorridos', origen: null }, se_cuenta: seCuenta })]);
const LINEAS_DE_COLECTIVO = { tipo: 'distintos', columna: 'linea', una: 'una línea de colectivo', varias: 'líneas de colectivo', origen: null };
const POR_RECORRIDO = { tipo: 'filas', columna: null, una: 'un recorrido', varias: 'recorridos', origen: null };

// Los pasajeros de cada mes (un XLSX de una hoja), de 2024-11 a 2026-02
const MESES = [
  ['2024-11', '41250'], ['2024-12', '52310'],
  ['2025-01', '48000'], ['2025-02', '45500'], ['2025-03', '47250'], ['2025-04', '43800'], ['2025-05', '44100'],
  ['2025-06', '46900'], ['2025-07', '68167'], ['2025-08', '51020'], ['2025-09', '49330'], ['2025-10', '50475'],
  ['2025-11', '52890'], ['2025-12', '55750'],
  ['2026-01', '53200'], ['2026-02', '50100']
];
const SUMA_DE_2025 = 603182;
const pasajerosCon = (meses) => conHojas('hoja', ['indice_tiempo', 'pasajeros_totales'], [{ nombre: 'pasajeros-totales', filas: meses }]);
const PASAJEROS = pasajerosCon(MESES);
const fichaDePasajeros = (tabla = PASAJEROS) => fichaDe(tabla, [tablaDeFicha([0], [
  col('indice_tiempo', 'fecha'), num('pasajeros_totales', { unidad: 'pasajeros' })
], {
  cada_fila: { una: 'un mes', varias: 'meses', origen: null },
  se_cuenta: { tipo: 'filas', columna: null, una: 'un mes', varias: 'meses', origen: null },
  columna_nombre: 'indice_tiempo',
  fecha: { tipo: 'columna', columna: 'indice_tiempo' },
  aclaracion: '2026 llega hasta febrero.'
})]);

// Los cobros de un CSV con coma decimal y fechas dd/mm/aaaa
const COBROS = csv(['fecha', 'concepto', 'monto'], [
  ['15/03/2024', 'Tasa', '1.234,50'], ['02/01/2025', 'Tasa', '2.000,25'], ['28/02/2025', 'Multa', '10.500'],
  ['31/12/2025', 'TASA', '999,99'], ['01/01/2026', 'Tasa', '5.000']
]);
const fichaDeCobros = (formato = 'coma') => fichaDe(COBROS, [tablaDeFicha([0], [
  col('fecha', 'fecha'), col('concepto', 'categoria'), num('monto', { unidad: 'pesos', formato })
], { fecha: { tipo: 'columna', columna: 'fecha' } })]);

// Las conexiones nuevas por año y mes, en columnas de Código
const CONEXIONES = csv(['anio', 'mes', 'conexiones_nuevas'], [
  ['2024', '11', '1200'], ['2024', '12', '1250'], ['2025', '1', '1300'], ['2025', '2', '1310'], ['2025', '3', '1325'],
  ['2026', '1', '1400']
]);
const FICHA_DE_CONEXIONES = fichaDe(CONEXIONES, [tablaDeFicha([0], [
  col('anio', 'codigo'), col('mes', 'codigo'), num('conexiones_nuevas', { formato: 'punto' })
], { fecha: { tipo: 'anio_mes', anio: 'anio', mes: 'mes' } })]);

// El plantel en cuatro fechas de corte, la más nueva primero
const PLANTEL = conHojas('hoja', ['fecha_corte', 'tipo_planta', 'cantidad_agentes'], [{
  nombre: 'agentes_por_tipo_planta',
  filas: [
    ['2026-09-30', 'Permanente', '1500'], ['2026-09-30', 'Transitoria', '420'], ['2026-09-30', 'Contratada', '310'],
    ['2025-06-30', 'Permanente', '1450'], ['2025-06-30', 'Transitoria', '390'], ['2025-06-30', 'Contratada', '280'],
    ['2025-12-31', 'Permanente', '1480'], ['2025-12-31', 'Transitoria', '400'], ['2025-12-31', 'Contratada', '300'],
    ['2026-03-31', 'Permanente', '1490'], ['2026-03-31', 'Transitoria', '410'], ['2026-03-31', 'Contratada', '305']
  ]
}]);
const FICHA_DEL_PLANTEL = fichaDe(PLANTEL, [tablaDeFicha([0], [
  col('fecha_corte', 'fecha'), col('tipo_planta', 'categoria'), num('cantidad_agentes', { se_suma: 'no_fechas', unidad: 'agentes' })
], { columna_nombre: 'tipo_planta', fecha: { tipo: 'columna', columna: 'fecha_corte' } })]);

// La ocupación hotelera: un porcentaje de cada mes, que no se suma
const OCUPACION = csv(['mes', 'ocupacion_hotelera'], [['2025-01', '45.5'], ['2025-02', '60.25'], ['2025-03', '70']]);
const FICHA_DE_OCUPACION = fichaDe(OCUPACION, [tablaDeFicha([0], [
  col('mes', 'fecha'), num('ocupacion_hotelera', { se_suma: 'no_promedio', formato: 'punto' })
], { fecha: { tipo: 'columna', columna: 'mes' } })]);

// Las paradas por barrio (un XLSX): 12 barrios inventados y 3 paradas sin barrio
const BARRIOS = [['Centro', 20], ['Barrio Uno', 18], ['Barrio Dos', 16], ['Barrio Tres', 15], ['Barrio Cuatro', 14],
  ['Barrio Cinco', 12], ['Barrio Seis', 10], ['Barrio Siete', 9], ['Barrio Ocho', 8], ['Barrio Nueve', 7], ['Barrio Diez', 5],
  ['Barrio Once', 3]];
const filasDeParadas = () => {
  const filas = [];
  for (const [barrio, cantidad] of BARRIOS) {
    for (let i = 0; i < cantidad; i++) filas.push([String(filas.length + 1), barrio === 'Centro' && i < 4 ? 'CENTRO' : barrio, i % 2 ? 'No' : 'Si']);
  }
  filas.push(['138', '', 'Si'], ['139', '-', 'No'], ['140', '', 'No']);
  return filas;
};
const PARADAS = conHojas('hoja', ['id', 'barrio', 'refugio'], [{ nombre: 'Paradas_2023', filas: filasDeParadas() }]);
const FICHA_DE_PARADAS = fichaDe(PARADAS, [tablaDeFicha([0], [col('id', 'codigo'), col('barrio', 'categoria'), col('refugio', 'categoria')], {
  cada_fila: { una: 'una parada', varias: 'paradas', origen: null },
  se_cuenta: { tipo: 'filas', columna: null, una: 'una parada', varias: 'paradas', origen: null },
  aclaracion: 'El listado es de 2023.'
})]);

// Los refugios: 336 con «Si» (escrito de tres formas), 639 con «No», 5 vacías y 1 con «-»
const REFUGIOS = csv(['parada', 'refugio'], [
  ...Array.from({ length: 300 }, (_, i) => [`P${i}`, 'Si']), ...Array.from({ length: 30 }, (_, i) => [`Q${i}`, 'SI']),
  ...Array.from({ length: 6 }, (_, i) => [`R${i}`, 'Sí']), ...Array.from({ length: 639 }, (_, i) => [`S${i}`, 'No']),
  ...Array.from({ length: 5 }, (_, i) => [`T${i}`, '']), ['U0', '-']
]);
const FICHA_DE_REFUGIOS = fichaDe(REFUGIOS, [tablaDeFicha([0], [col('parada', 'texto'), col('refugio', 'categoria')], {
  cada_fila: { una: 'una parada', varias: 'paradas', origen: null }
})]);

// Las elecciones: el cargo se filtra siempre
const ELECCIONES = csv(['cargo', 'lista', 'votos'], [
  ['Concejal', 'Lista A', '900'], ['Intendente', 'Lista A', '1000'], ['Intendente', 'Lista B', '800'],
  ['Intendente', 'Lista C', '300'], ['Concejal', 'Lista B', '850'], ['Concejal', 'Lista C', '400'], ['Concejal', 'Lista D', '120']
]);
const FICHA_DE_ELECCIONES = fichaDe(ELECCIONES, [tablaDeFicha([0], [
  col('cargo', 'categoria', { se_filtra_siempre: true }), col('lista', 'categoria'), num('votos', { unidad: 'votos', formato: 'punto' })
], { columna_nombre: 'lista' })]);

// Los gastos de un libro: las filas de Total y Subtotal no entran por la regla de la ficha
const GASTOS = conHojas('hoja', ['nivel', 'partida', 'monto'], [{
  nombre: 'gastos',
  filas: [['Partida', 'Sueldos', '1000.5'], ['Partida', 'Insumos', '250.25'], ['Subtotal', 'Personal e insumos', '1250.75'],
    ['Partida', 'Obras', '3000'], ['Total general', '', '4250.75']]
}]);
const FICHA_DE_GASTOS = fichaDe(GASTOS, [tablaDeFicha([0], [col('nivel', 'categoria'), col('partida', 'texto'), num('monto', { unidad: 'pesos' })], {
  reglas: [{ columna: 'nivel', condicion: 'contiene', valor: 'total' }]
})]);

// Los proveedores: dos hojas con las mismas columnas, una sola tabla (la hoja es una Categoría más)
const PROVEEDORES = conHojas('hoja', ['razon_social', 'rubro'], [
  { nombre: 'personas_humanas', filas: [['Persona Inventada Uno', 'Limpieza'], ['Persona Inventada Dos', 'Obras']] },
  { nombre: 'personas_juridicas', filas: [['Empresa Inventada SA', 'Obras'], ['Otra Inventada SRL', 'Obras'], ['Tercera Inventada SA', 'Limpieza']] }
]);
const FICHA_DE_PROVEEDORES = fichaDe(PROVEEDORES, [tablaDeFicha([0, 1], [col('razon_social', 'texto'), col('rubro', 'categoria')])]);

// La ejecución presupuestaria: dos tablas con columnas distintas
const EJECUCION = congelar({
  columnas: ['hoja', 'concepto', 'monto_percibido', 'jurisdiccion', 'monto_devengado'],
  filas: [['ingresos', 'Tasas', '500', '', ''], ['gastos', '', '', 'Salud', '300']],
  ...SIN_CORTE,
  fuentes: [{ nombre: 'ingresos', columnas: ['concepto', 'monto_percibido'] }, { nombre: 'gastos', columnas: ['jurisdiccion', 'monto_devengado'] }]
});
const FICHA_DE_EJECUCION = fichaDe(EJECUCION, [
  tablaDeFicha([0], [col('concepto', 'categoria'), num('monto_percibido')]),
  tablaDeFicha([1], [col('jurisdiccion', 'categoria'), num('monto_devengado')])
]);

const RECURSO = Object.freeze({ id: 'r-pasajeros', nombre: 'Tráfico de pasajeros inventado', formato: 'XLSX', cargado: '2026-11-06' });
const NEUTRO = /tardanza|demora|atraso|sin respuesta|sin entregar|no mandó|\bde el\b|\ba el\b/i;

// ---------------------------------------------------------------------------------------------------------------------

describe('las constantes y el esquema de plantear', () => {
  it('las operaciones, los topes y el umbral del control', () => {
    assert.deepEqual(OPERACIONES, ['contar', 'sumar', 'promediar', 'mayor', 'menor', 'porcentaje']);
    assert.deepEqual(TOPES_DE_LA_CUENTA, { grupos: 10, filtros: 5, valores: 10, frase: 300 });
    assert.equal(UMBRAL_SIN_NUMERO, 0.1);
    assert.ok(Object.isFrozen(OPERACIONES) && Object.isFrozen(TOPES_DE_LA_CUENTA));
  });

  // Las palabras de JSON Schema que la salida de forma fija de la API no acepta (como tests/datito-buscador.test.js)
  const NO_ACEPTADAS = ['minLength', 'maxLength', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf',
    'minItems', 'maxItems', 'uniqueItems', 'pattern', 'patternProperties', 'minProperties', 'maxProperties'];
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

  it('ESQUEMA_PLANTEAR: cerrado, todo requerido, sin topes de largo, con los topes en las descripciones', () => {
    assert.deepEqual(Object.keys(ESQUEMA_PLANTEAR.properties),
      ['tabla', 'operacion', 'columna', 'agrupar_por', 'filtros', 'fecha', 'porcentaje_de', 'frase']);
    assert.deepEqual(problemasDelEsquema(ESQUEMA_PLANTEAR), []);
    assert.deepEqual(ESQUEMA_PLANTEAR.properties.operacion.enum, OPERACIONES);
    assert.equal(ESQUEMA_PLANTEAR.properties.tabla.type, 'integer');
    assert.match(ESQUEMA_PLANTEAR.properties.filtros.description, /5/);
    assert.match(ESQUEMA_PLANTEAR.properties.filtros.description, /10/);
    assert.match(ESQUEMA_PLANTEAR.properties.frase.description, /300/);
    assert.match(ESQUEMA_PLANTEAR.properties.frase.description, /\{resultado\}/);
    assert.ok(Object.isFrozen(ESQUEMA_PLANTEAR) && Object.isFrozen(ESQUEMA_PLANTEAR.properties.filtros.items));
  });
});

describe('leerNumero (services/datitoNumeros.js)', () => {
  it('es la misma regla en los dos módulos', () => {
    assert.equal(leerNumero, numeros.leerNumero);
  });

  it('los números de un CSV con coma o con punto, sin $, % ni espacios', () => {
    assert.deepEqual(leerNumero('1.234,56', 'coma'), { valor: 1234.56 });
    assert.deepEqual(leerNumero('1.234', 'coma'), { valor: 1234 });
    assert.deepEqual(leerNumero('1.234', 'punto'), { valor: 1.234 });
    assert.deepEqual(leerNumero('$ 1.234,56', 'coma'), { valor: 1234.56 });
    assert.deepEqual(leerNumero('12,5%', 'coma'), { valor: 12.5 });
    assert.deepEqual(leerNumero('−5', 'punto'), { valor: -5 });
    assert.deepEqual(leerNumero('1.234.567,89', 'coma'), { valor: 1234567.89 });
    assert.deepEqual(leerNumero('123456,78', 'coma'), { valor: 123456.78 });
    assert.deepEqual(leerNumero('67641189185.379997', 'punto'), { valor: 67641189185.379997 });
    assert.deepEqual(leerNumero('1e-7', 'punto'), { valor: 1e-7 });
    assert.deepEqual(leerNumero('-0', 'punto'), { valor: 0 });
  });

  it('vacío y «-» no tienen dato; lo que no se lee es sin número', () => {
    assert.equal(leerNumero('-', 'coma'), 'sin_dato');
    assert.equal(leerNumero('', 'punto'), 'sin_dato');
    assert.equal(leerNumero(undefined, 'punto'), 'sin_dato');
    assert.equal(leerNumero('1.234.567', 'punto'), 'sin_numero');
    assert.equal(leerNumero('0.845', 'coma'), 'sin_numero');
    assert.equal(leerNumero('1234.56', 'coma'), 'sin_numero');
    assert.equal(leerNumero('n/d', 'punto'), 'sin_numero');
    assert.equal(leerNumero('1,5', 'punto'), 'sin_numero');
    assert.equal(leerNumero('1e999', 'punto'), 'sin_numero');
  });

  it('las expresiones de los números viven en datitoNumeros', () => {
    for (const nombre of ['CON_COMA', 'CON_PUNTO', 'SOLO_CON_COMA', 'SOLO_CON_PUNTO', 'PUNTO_DE_MILES']) {
      assert.ok(numeros[nombre] instanceof RegExp, nombre);
    }
    assert.equal(numeros.PUNTO_DE_MILES.test('0.845'), false);
    assert.equal(numeros.PUNTO_DE_MILES.test('12.345'), true);
    assert.equal(numeros.tieneDato('-'), false);
    assert.equal(numeros.tieneDato('0'), true);
  });
});

describe('formatearCifra', () => {
  it('punto de miles, coma decimal, la unidad después', () => {
    assert.equal(formatearCifra(574212, { unidad: 'pasajeros' }), '574.212 pasajeros');
    assert.equal(formatearCifra(34.4615, { porcentaje: true }), '34,5 %');
    assert.equal(formatearCifra(67641189185.379997, { unidad: 'pesos' }), '67.641.189.185,38 pesos');
  });

  it('hasta 2 decimales sin ceros de más; los montos en pesos, a centavos', () => {
    assert.equal(formatearCifra(24), '24');
    assert.equal(formatearCifra(58.583333), '58,58');
    assert.equal(formatearCifra(12.5), '12,5');
    assert.equal(formatearCifra(1.005), '1,01');
    assert.equal(formatearCifra(-1234.5), '-1.234,5');
    assert.equal(formatearCifra(1500, { unidad: 'pesos' }), '1.500 pesos');
    assert.equal(formatearCifra(1500.5, { unidad: 'Pesos' }), '1.500,50 Pesos');
    assert.equal(formatearCifra(50, { porcentaje: true }), '50,0 %');
    assert.equal(formatearCifra(0.04, { porcentaje: true }), '0,0 %');
    assert.equal(formatearCifra(1234567, { unidad: null }), '1.234.567');
  });
});

describe('validarPlan', () => {
  const ficha = fichaDePasajeros();
  const salida = (cambios = {}) => plan({
    operacion: 'sumar', columna: 'pasajeros_totales', fecha: { anio: 2025, mes: null }, frase: ' En 2025 pasaron {resultado}. ', ...cambios
  });

  it('un plan bueno: la frase recortada, los valores de los filtros recortados', () => {
    assert.deepEqual(validarPlan(salida(), ficha), { ok: true, plan: { ...salida(), frase: 'En 2025 pasaron {resultado}.' } });
    const conFiltro = validarPlan(plan({ filtros: [{ columna: 'barrio', valores: [' centro ', 'Barrio Uno'] }] }), FICHA_DE_PARADAS);
    assert.deepEqual(conFiltro.plan.filtros, [{ columna: 'barrio', valores: ['centro', 'Barrio Uno'] }]);
  });

  it('acepta el JSON como texto; un JSON roto, una clave de más o de menos, no', () => {
    assert.equal(validarPlan(JSON.stringify(salida()), ficha).ok, true);
    assert.deepEqual(validarPlan('{"tabla":', ficha), { ok: false });
    assert.deepEqual(validarPlan({ ...salida(), extra: 1 }, ficha), { ok: false });
    const { frase, ...sinFrase } = salida();
    assert.ok(frase);
    assert.deepEqual(validarPlan(sinFrase, ficha), { ok: false });
    assert.deepEqual(validarPlan(null, ficha), { ok: false });
    assert.deepEqual(validarPlan(salida(), null), { ok: false });
  });

  it('una columna de otra tabla, en otras mayúsculas o que no existe', () => {
    assert.equal(validarPlan(plan({ tabla: 1, operacion: 'sumar', columna: 'monto_devengado' }), FICHA_DE_EJECUCION).ok, true);
    assert.deepEqual(validarPlan(plan({ tabla: 0, operacion: 'sumar', columna: 'monto_devengado' }), FICHA_DE_EJECUCION), { ok: false });
    assert.deepEqual(validarPlan(salida({ columna: 'Pasajeros_Totales' }), ficha), { ok: false });
    assert.deepEqual(validarPlan(salida({ columna: 'pasajeros' }), ficha), { ok: false });
    assert.deepEqual(validarPlan(plan({ filtros: [{ columna: 'Barrio', valores: ['Centro'] }] }), FICHA_DE_PARADAS), { ok: false });
    assert.deepEqual(validarPlan(plan({ agrupar_por: 'jurisdiccion' }), FICHA_DE_EJECUCION), { ok: false });
    assert.deepEqual(validarPlan(salida({ tabla: 1 }), ficha), { ok: false });
    assert.deepEqual(validarPlan(salida({ tabla: -1 }), ficha), { ok: false });
    assert.deepEqual(validarPlan(salida({ tabla: 0.5 }), ficha), { ok: false });
  });

  it('una operación que el tipo de la columna no admite', () => {
    assert.deepEqual(validarPlan(salida({ operacion: 'dividir' }), ficha), { ok: false });
    assert.deepEqual(validarPlan(salida({ columna: 'indice_tiempo' }), ficha), { ok: false });
    assert.deepEqual(validarPlan(salida({ columna: null }), ficha), { ok: false });
    assert.deepEqual(validarPlan(plan({ operacion: 'promediar', columna: 'barrio' }), FICHA_DE_PARADAS), { ok: false });
    assert.deepEqual(validarPlan(plan({ operacion: 'mayor', columna: 'id' }), FICHA_DE_PARADAS), { ok: false });
    // Contar no lleva columna (o lleva la de «Qué se cuenta»); porcentaje, tampoco
    assert.deepEqual(validarPlan(plan({ columna: 'barrio' }), FICHA_DE_PARADAS), { ok: false });
    const distintos = fichaDeColectivos(LINEAS_DE_COLECTIVO);
    assert.deepEqual(validarPlan(plan({ columna: 'linea' }), distintos).plan.columna, null);
    // Agrupar: por una Categoría, solo al contar, sumar o promediar
    assert.deepEqual(validarPlan(plan({ agrupar_por: 'id' }), FICHA_DE_PARADAS), { ok: false });
    assert.deepEqual(validarPlan(plan({ operacion: 'mayor', columna: 'votos', agrupar_por: 'cargo', frase: '{fila}: {resultado}.' }),
      FICHA_DE_ELECCIONES), { ok: false });
    // Un filtro por valor va en una Categoría, un Texto o un Código, nunca en un Número
    assert.deepEqual(validarPlan(plan({ filtros: [{ columna: 'votos', valores: ['900'] }] }), FICHA_DE_ELECCIONES), { ok: false });
  });

  it('una columna que es un promedio o un porcentaje no se suma; sí se promedia y se busca su mayor', () => {
    assert.deepEqual(validarPlan(plan({ operacion: 'sumar', columna: 'ocupacion_hotelera' }), FICHA_DE_OCUPACION), { ok: false });
    assert.equal(validarPlan(plan({ operacion: 'promediar', columna: 'ocupacion_hotelera' }), FICHA_DE_OCUPACION).ok, true);
    assert.equal(validarPlan(plan({ operacion: 'mayor', columna: 'ocupacion_hotelera' }), FICHA_DE_OCUPACION).ok, true);
    // Lo que no se suma entre fechas sí se suma (en una fecha)
    assert.equal(validarPlan(plan({ operacion: 'sumar', columna: 'cantidad_agentes' }), FICHA_DEL_PLANTEL).ok, true);
  });

  it('un hueco desconocido en la frase invalida el plan; una frase que no es texto, también', () => {
    assert.deepEqual(validarPlan(salida({ frase: 'En 2025 pasaron {total}.' }), ficha), { ok: false });
    assert.deepEqual(validarPlan(salida({ frase: 'En 2025 pasaron {resultado}} .' }), ficha), { ok: false });
    assert.deepEqual(validarPlan(salida({ frase: 25 }), ficha), { ok: false });
  });

  it('los filtros, la fecha y el porcentaje, en sus bordes', () => {
    const filtro = { columna: 'barrio', valores: ['Centro'] };
    assert.equal(validarPlan(plan({ filtros: Array(5).fill(filtro) }), FICHA_DE_PARADAS).ok, true);
    assert.deepEqual(validarPlan(plan({ filtros: Array(6).fill(filtro) }), FICHA_DE_PARADAS), { ok: false });
    assert.equal(validarPlan(plan({ filtros: [{ columna: 'barrio', valores: Array(10).fill('Centro') }] }), FICHA_DE_PARADAS).ok, true);
    assert.deepEqual(validarPlan(plan({ filtros: [{ columna: 'barrio', valores: Array(11).fill('Centro') }] }), FICHA_DE_PARADAS), { ok: false });
    assert.deepEqual(validarPlan(plan({ filtros: [{ columna: 'barrio', valores: [] }] }), FICHA_DE_PARADAS), { ok: false });
    assert.deepEqual(validarPlan(plan({ filtros: [{ columna: 'barrio', valores: ['  '] }] }), FICHA_DE_PARADAS), { ok: false });
    assert.deepEqual(validarPlan(plan({ filtros: [{ columna: 'barrio', valores: [1] }] }), FICHA_DE_PARADAS), { ok: false });
    assert.deepEqual(validarPlan(plan({ filtros: [{ columna: 'barrio', valores: ['x'], otra: 1 }] }), FICHA_DE_PARADAS), { ok: false });
    // La fecha: con la fecha de la tabla, un año de 4 cifras y un mes de 1 a 12 (y la columna de mes, si es por año y mes)
    assert.equal(validarPlan(salida({ fecha: { anio: 2025, mes: 7 } }), ficha).ok, true);
    assert.deepEqual(validarPlan(salida({ fecha: { anio: 2025, mes: 13 } }), ficha), { ok: false });
    assert.deepEqual(validarPlan(salida({ fecha: { anio: 25, mes: null } }), ficha), { ok: false });
    assert.deepEqual(validarPlan(salida({ fecha: { anio: 2025 } }), ficha), { ok: false });
    assert.deepEqual(validarPlan(plan({ fecha: { anio: 2025, mes: null } }), FICHA_DE_PARADAS), { ok: false });
    const soloAnio = fichaDe(CONEXIONES, [tablaDeFicha([0], [col('anio', 'codigo'), col('mes', 'codigo'), num('conexiones_nuevas')],
      { fecha: { tipo: 'anio_mes', anio: 'anio', mes: null } })]);
    assert.equal(validarPlan(plan({ fecha: { anio: 2025, mes: null } }), soloAnio).ok, true);
    assert.deepEqual(validarPlan(plan({ fecha: { anio: 2025, mes: 2 } }), soloAnio), { ok: false });
    // El porcentaje lleva su filtro; las otras operaciones, no
    const porcentaje = plan({ operacion: 'porcentaje', porcentaje_de: { columna: 'refugio', valores: ['Si'] } });
    assert.equal(validarPlan(porcentaje, FICHA_DE_PARADAS).ok, true);
    assert.deepEqual(validarPlan({ ...porcentaje, porcentaje_de: null }, FICHA_DE_PARADAS), { ok: false });
    assert.deepEqual(validarPlan(plan({ porcentaje_de: { columna: 'refugio', valores: ['Si'] } }), FICHA_DE_PARADAS), { ok: false });
    assert.deepEqual(validarPlan({ ...porcentaje, agrupar_por: 'barrio' }, FICHA_DE_PARADAS), { ok: false });
  });

  it('un valor de un filtro de más de 60 caracteres (Array.from) invalida el plan, también en el porcentaje', () => {
    assert.equal(validarPlan(plan({ filtros: [{ columna: 'barrio', valores: ['x'.repeat(60)] }] }), FICHA_DE_PARADAS).ok, true);
    assert.equal(validarPlan(plan({ filtros: [{ columna: 'barrio', valores: ['😀'.repeat(60)] }] }), FICHA_DE_PARADAS).ok, true);
    assert.deepEqual(validarPlan(plan({ filtros: [{ columna: 'barrio', valores: ['x'.repeat(61)] }] }), FICHA_DE_PARADAS), { ok: false });
    assert.deepEqual(validarPlan(plan({ operacion: 'porcentaje', porcentaje_de: { columna: 'refugio', valores: ['x'.repeat(61)] } }),
      FICHA_DE_PARADAS), { ok: false });
    assert.match(ESQUEMA_PLANTEAR.properties.filtros.items.properties.valores.description, /60/);
  });

  it('la hoja es una Categoría solo en una tabla de varias hojas', () => {
    const fija = { columnaFija: columnaFijaDe(PROVEEDORES) };
    assert.equal(fija.columnaFija, 'hoja');
    assert.equal(validarPlan(plan({ agrupar_por: 'hoja', frase: 'Por hoja:' }), FICHA_DE_PROVEEDORES, fija).ok, true);
    assert.equal(validarPlan(plan({ filtros: [{ columna: 'hoja', valores: ['personas_humanas'] }] }), FICHA_DE_PROVEEDORES, fija).ok, true);
    assert.deepEqual(validarPlan(plan({ agrupar_por: 'hoja', frase: 'Por hoja:' }), FICHA_DE_PROVEEDORES), { ok: false });
    assert.deepEqual(validarPlan(plan({ agrupar_por: 'hoja', frase: 'Por hoja:' }), FICHA_DE_PARADAS, { columnaFija: 'hoja' }), { ok: false });
    assert.equal(columnaFijaDe(COBROS), null);
    assert.equal(columnaFijaDe(COLECTIVOS), 'capa');
  });
});

describe('validarFrase', () => {
  const deSumar = plan({ operacion: 'sumar', columna: 'pasajeros_totales', fecha: { anio: 2025, mes: null } });

  it('los huecos y los números de la pregunta', () => {
    assert.equal(validarFrase('Pasaron {resultado} en 2025.', { pregunta: '¿pasajeros en 2025?', plan: deSumar }), true);
    assert.equal(validarFrase('Pasaron 574.212 pasajeros.', { pregunta: '¿pasajeros en 2025?', plan: deSumar }), false);
    assert.equal(validarFrase('Pasaron {resultado} en 2024.', { pregunta: '¿pasajeros en 2025?', plan: deSumar }), false);
    assert.equal(validarFrase('Pasaron {resultado} en {fecha}.', { pregunta: '¿pasajeros?', plan: deSumar }), true);
    assert.equal(validarFrase('Pasaron {total}.', { pregunta: '¿pasajeros?', plan: deSumar }), false);
    assert.equal(validarFrase('Pasaron {resultado} {.', { pregunta: '¿pasajeros?', plan: deSumar }), false);
    assert.equal(validarFrase('Pasaron muchos.', { pregunta: '¿pasajeros?', plan: deSumar }), false);
    assert.equal(validarFrase('', { pregunta: '¿pasajeros?', plan: deSumar }), false);
    assert.equal(validarFrase(null, { pregunta: '¿pasajeros?', plan: deSumar }), false);
  });

  it('con un año en el plan, la frase no nombra otro; el mes del plan no habilita números', () => {
    const deJulio = plan({ operacion: 'sumar', columna: 'pasajeros_totales', fecha: { anio: 2025, mes: 7 } });
    assert.equal(validarFrase('Pasaron {resultado}, 7 veces más.', { pregunta: '¿pasajeros en julio de 2025?', plan: deJulio }), false);
    assert.equal(validarFrase('En julio de 2025 pasaron {resultado}.', { pregunta: '¿pasajeros en julio de 2025?', plan: deJulio }), true);
    const comparada = '¿Cuántos pasajeros pasaron en 2025, comparado con 2024?';
    assert.equal(validarFrase('En 2024 pasaron {resultado}.', { pregunta: comparada, plan: deSumar }), false);
    assert.equal(validarFrase('En 2025 pasaron {resultado}.', { pregunta: comparada, plan: deSumar }), true);
    // El año del plan habilita la frase aunque la pregunta diga «este año»
    assert.equal(validarFrase('En 2025 pasaron {resultado}.', { pregunta: '¿Cuántos pasaron este año?', plan: deSumar }), true);
  });

  it('sin año en el plan, la frase no nombra un año salvo el de un valor de un filtro (Ruling 17)', () => {
    // El modelo olvidó el filtro de la fecha: el total de todos los años no puede salir como el de 2024
    assert.equal(validarFrase('En 2024 hubo {resultado}.', { pregunta: '¿cuántos en 2024?', plan: plan() }), false);
    assert.equal(validarFrase('Hubo {resultado}.', { pregunta: '¿cuántos en 2024?', plan: plan() }), true);
    const porAnio = plan({ filtros: [{ columna: 'anio', valores: ['2024'] }] });
    assert.equal(validarFrase('En 2024 hubo {resultado}.', { pregunta: '¿cuántos en 2024?', plan: porAnio }), true);
    assert.equal(validarFrase('En 2023 hubo {resultado}.', { pregunta: '¿cuántos en 2023 y 2024?', plan: porAnio }), false);
  });

  it('los números de los valores de los filtros sí', () => {
    const conLinea = plan({ filtros: [{ columna: 'linea', valores: ['Línea 7'] }] });
    assert.equal(validarFrase('La línea 7 tiene {resultado}.', { pregunta: '¿cuántos recorridos tiene esa?', plan: conLinea }), true);
    assert.equal(validarFrase('La línea 8 tiene {resultado}.', { pregunta: '¿cuántos recorridos tiene esa?', plan: conLinea }), false);
    const conPorcentaje = plan({ operacion: 'porcentaje', porcentaje_de: { columna: 'tipo', valores: ['Tipo 3'] } });
    assert.equal(validarFrase('El tipo 3 es el {resultado}.', { pregunta: '¿qué parte?', plan: conPorcentaje }), true);
  });

  it('{fila} solo en el mayor y el menor; {resultado}, obligatorio salvo por categoría (donde no se puede llenar)', () => {
    const mayor = plan({ operacion: 'mayor', columna: 'pasajeros_totales' });
    assert.equal(validarFrase('El mes con más fue {fila}, con {resultado}.', { pregunta: '¿mes con más pasajeros?', plan: mayor }), true);
    assert.equal(validarFrase('En {fila} pasaron {resultado}.', { pregunta: '¿pasajeros?', plan: deSumar }), false);
    const porBarrio = plan({ agrupar_por: 'barrio' });
    assert.equal(validarFrase('Estos son los barrios con más paradas:', { pregunta: '¿paradas por barrio?', plan: porBarrio }), true);
    assert.equal(validarFrase('Hay {resultado} por barrio.', { pregunta: '¿paradas por barrio?', plan: porBarrio }), false);
  });

  it('un mes en palabras, solo el del plan: sin mes, la cuenta es de todo el año (Ruling 25)', () => {
    const pregunta = '¿Cuántos pasajeros viajaron en marzo de 2024?';
    const delAnio = plan({ operacion: 'sumar', columna: 'pasajeros_totales', fecha: { anio: 2024, mes: null } });
    assert.equal(validarFrase('En marzo de 2024 viajaron {resultado}.', { pregunta, plan: delAnio }), false);
    assert.equal(validarFrase('En MARZO de 2024 viajaron {resultado}.', { pregunta, plan: delAnio }), false, 'sin importar mayúsculas');
    assert.equal(validarFrase('En todo 2024 viajaron {resultado}.', { pregunta, plan: delAnio }), true);
    assert.equal(validarFrase('En marzo viajaron {resultado}.', { pregunta, plan: plan({ operacion: 'sumar', columna: 'pasajeros_totales' }) }), false);
    const deMarzo = plan({ operacion: 'sumar', columna: 'pasajeros_totales', fecha: { anio: 2024, mes: 3 } });
    assert.equal(validarFrase('En marzo de 2024 viajaron {resultado}.', { pregunta, plan: deMarzo }), true);
    assert.equal(validarFrase('En abril de 2024 viajaron {resultado}.', { pregunta, plan: deMarzo }), false, 'otro mes');
    // «setiembre» también es un mes
    const deSeptiembre = plan({ operacion: 'sumar', columna: 'pasajeros_totales', fecha: { anio: 2024, mes: 9 } });
    assert.equal(validarFrase('En setiembre de 2024 viajaron {resultado}.', { pregunta, plan: delAnio }), false);
    assert.equal(validarFrase('En setiembre de 2024 viajaron {resultado}.', { pregunta, plan: deSeptiembre }), true);
    // Un mes dentro del valor de un filtro es un nombre, no una fecha («25 de Mayo»); una palabra que lo contiene, tampoco
    const enElBarrio = plan({ filtros: [{ columna: 'barrio', valores: ['25 de Mayo'] }] });
    assert.equal(validarFrase('En 25 de Mayo hay {resultado}.', { pregunta: '¿Cuántas paradas hay en el 25 de Mayo?', plan: enElBarrio }), true);
    assert.equal(validarFrase('Hay {resultado} en los mayores.', { pregunta: '¿Cuántos?', plan: plan() }), true);
  });

  it('el valor de un filtro se saca entero antes de buscar meses: no habilita el mes suelto (Ruling 26)', () => {
    const enMarzo = plan({ filtros: [{ columna: 'barrio', valores: ['25 de Mayo'] }], fecha: { anio: 2024, mes: 3 } });
    const pregunta = '¿Cuántas paradas había en el 25 de Mayo en marzo de 2024?';
    assert.equal(validarFrase('En mayo de 2024, en 25 de Mayo, hay {resultado}.', { pregunta, plan: enMarzo }), false);
    assert.equal(validarFrase('En marzo de 2024, en 25 de Mayo, hay {resultado}.', { pregunta, plan: enMarzo }), true);
    assert.equal(validarFrase('En 25 de Mayo y en 25 de Mayo hay {resultado}.', { pregunta, plan: enMarzo }), true, 'dos veces seguidas');
  });

  it('las palabras de la columna de la cuenta no son un mes: una tabla ancha suma la columna «Marzo» (Ruling 26)', () => {
    const deMarzo = plan({ operacion: 'sumar', columna: 'Marzo' });
    assert.equal(validarFrase('En marzo se recaudaron {resultado}.', { pregunta: '¿Cuánto se recaudó en marzo?', plan: deMarzo }), true);
    assert.equal(validarFrase('En abril se recaudaron {resultado}.', { pregunta: '¿Cuánto se recaudó en marzo?', plan: deMarzo }), false);
  });

  it('hasta 300 caracteres, contados con Array.from', () => {
    const relleno = (n) => '😀'.repeat(n);
    assert.equal(validarFrase(`{resultado}${relleno(289)}`, { pregunta: '', plan: deSumar }), true);
    assert.equal(validarFrase(`{resultado}${relleno(290)}`, { pregunta: '', plan: deSumar }), false);
  });
});

describe('calcularCuenta: contar', () => {
  it('las filas: 43 recorridos (las capas que no entran no cuentan)', () => {
    const resultado = calcularCuenta({ tabla: COLECTIVOS, ficha: fichaDeColectivos(POR_RECORRIDO), plan: plan(), formatoDelArchivo: 'GEOJSON' });
    assert.deepEqual(resultado, {
      tipo: 'numero', valor: 43, fila: null, fecha: null, filas: sinAfuera(43),
      hojas: { columna: 'capa', nombres: ['recorridos-todas-las-lineas.geojson'] }, valores_encontrados: [],
      en_el_archivo: { filtros: [], porcentaje_de: null }, corte_con_dato: false
    });
  });

  it('los valores distintos, sin tildes ni mayúsculas: 24 líneas', () => {
    const resultado = calcularCuenta({ tabla: COLECTIVOS, ficha: fichaDeColectivos(LINEAS_DE_COLECTIVO), plan: plan(), formatoDelArchivo: 'GEOJSON' });
    assert.equal(resultado.tipo, 'numero');
    assert.equal(resultado.valor, 24);
    assert.deepEqual(resultado.filas, sinAfuera(43));
  });

  it('un filtro sin tildes ni mayúsculas, con más de un valor', () => {
    const ficha = fichaDeColectivos(POR_RECORRIDO);
    const deUna = calcularCuenta({ tabla: COLECTIVOS, ficha, plan: plan({ filtros: [{ columna: 'linea', valores: ['5U'] }] }), formatoDelArchivo: 'GEOJSON' });
    assert.equal(deUna.valor, 2);
    assert.deepEqual(deUna.filas, { total: 43, entraron: 2, por_regla: 0, sin_dato: 0, sin_numero: 0 });
    const deDos = calcularCuenta({
      tabla: COLECTIVOS, ficha, formatoDelArchivo: 'GEOJSON',
      plan: plan({ filtros: [{ columna: 'linea', valores: ['6AH', '20'] }, { columna: 'sentido', valores: ['IDA'] }] })
    });
    assert.equal(deDos.valor, 2);
    const conTildes = calcularCuenta({ tabla: ELECCIONES, ficha: FICHA_DE_ELECCIONES, formatoDelArchivo: 'CSV',
      plan: plan({ filtros: [{ columna: 'cargo', valores: [' intendénte '] }] }) });
    assert.equal(conTildes.valor, 3);
  });

  it('un valor que no está en el archivo: ninguna fila cumple', () => {
    const resultado = calcularCuenta({ tabla: COLECTIVOS, ficha: fichaDeColectivos(POR_RECORRIDO), formatoDelArchivo: 'GEOJSON',
      plan: plan({ filtros: [{ columna: 'linea', valores: ['99'] }] }) });
    assert.deepEqual(resultado, {
      tipo: 'ninguna', filas: { total: 43, entraron: 0, por_regla: 0, sin_dato: 0, sin_numero: 0 },
      hojas: { columna: 'capa', nombres: ['recorridos-todas-las-lineas.geojson'] }
    });
  });

  it('la hoja como Categoría de una tabla de varias hojas: para agrupar y para filtrar', () => {
    const porHoja = calcularCuenta({ tabla: PROVEEDORES, ficha: FICHA_DE_PROVEEDORES, plan: plan({ agrupar_por: 'hoja' }), formatoDelArchivo: 'XLSX' });
    assert.deepEqual(porHoja.grupos, [{ nombre: 'personas_juridicas', valor: 3 }, { nombre: 'personas_humanas', valor: 2 }]);
    assert.equal(porHoja.columna, 'hoja');
    const humanas = calcularCuenta({ tabla: PROVEEDORES, ficha: FICHA_DE_PROVEEDORES, formatoDelArchivo: 'XLSX',
      plan: plan({ filtros: [{ columna: 'hoja', valores: ['Personas_Humanas'] }] }) });
    assert.equal(humanas.valor, 2);
    assert.deepEqual(humanas.hojas, { columna: 'hoja', nombres: ['personas_humanas', 'personas_juridicas'] });
  });
});

describe('calcularCuenta: sumar con filtros de fecha', () => {
  it('por año en AAAA-MM (un XLSX: con punto decimal)', () => {
    const ficha = fichaDePasajeros();
    const resultado = calcularCuenta({ tabla: PASAJEROS, ficha, formatoDelArchivo: 'xlsx',
      plan: plan({ operacion: 'sumar', columna: 'pasajeros_totales', fecha: { anio: 2025, mes: null } }) });
    assert.deepEqual(resultado, {
      tipo: 'numero', valor: SUMA_DE_2025, fila: null, fecha: null,
      filas: { total: 16, entraron: 12, por_regla: 0, sin_dato: 0, sin_numero: 0 },
      hojas: { columna: 'hoja', nombres: ['pasajeros-totales'] }, valores_encontrados: [],
      en_el_archivo: { filtros: [], porcentaje_de: null }, corte_con_dato: false
    });
    const julio = calcularCuenta({ tabla: PASAJEROS, ficha, formatoDelArchivo: 'XLSX',
      plan: plan({ operacion: 'sumar', columna: 'pasajeros_totales', fecha: { anio: 2025, mes: 7 } }) });
    assert.equal(julio.valor, 68167);
  });

  it('por año en dd/mm/aaaa, con la coma de un CSV', () => {
    const resultado = calcularCuenta({ tabla: COBROS, ficha: fichaDeCobros(), formatoDelArchivo: ' csv ',
      plan: plan({ operacion: 'sumar', columna: 'monto', fecha: { anio: 2025, mes: null } }) });
    assert.equal(formatearCifra(resultado.valor, { unidad: 'pesos' }), '13.500,24 pesos');
    assert.equal(resultado.filas.entraron, 3);
    const tasas = calcularCuenta({ tabla: COBROS, ficha: fichaDeCobros(), formatoDelArchivo: 'CSV',
      plan: plan({ operacion: 'sumar', columna: 'monto', fecha: { anio: 2025, mes: null }, filtros: [{ columna: 'concepto', valores: ['tasa'] }] }) });
    assert.equal(formatearCifra(tasas.valor, { unidad: 'pesos' }), '3.000,24 pesos');
    const febrero = calcularCuenta({ tabla: COBROS, ficha: fichaDeCobros(), formatoDelArchivo: 'CSV',
      plan: plan({ operacion: 'sumar', columna: 'monto', fecha: { anio: 2025, mes: 2 } }) });
    assert.equal(febrero.valor, 10500);
  });

  it('por año y por mes en las columnas anio y mes', () => {
    const delAnio = calcularCuenta({ tabla: CONEXIONES, ficha: FICHA_DE_CONEXIONES, formatoDelArchivo: 'CSV',
      plan: plan({ operacion: 'sumar', columna: 'conexiones_nuevas', fecha: { anio: 2025, mes: null } }) });
    assert.equal(delAnio.valor, 3935);
    assert.equal(delAnio.hojas, null);
    const delMes = calcularCuenta({ tabla: CONEXIONES, ficha: FICHA_DE_CONEXIONES, formatoDelArchivo: 'CSV',
      plan: plan({ operacion: 'sumar', columna: 'conexiones_nuevas', fecha: { anio: 2025, mes: 2 } }) });
    assert.equal(delMes.valor, 1310);
  });

  it('el formato de los números de la ficha vale solo en un CSV; en un CSV, sin formato, la ficha va a revisar', () => {
    const conComa = fichaDeCobros('coma');
    const comoXlsx = calcularCuenta({ tabla: csv(['fecha', 'concepto', 'monto'], [['02/01/2025', 'Tasa', '1234.5']]), ficha: conComa,
      formatoDelArchivo: 'XLSX', plan: plan({ operacion: 'sumar', columna: 'monto' }) });
    assert.equal(comoXlsx.valor, 1234.5);
    const sinFormato = calcularCuenta({ tabla: COBROS, ficha: fichaDeCobros(null), formatoDelArchivo: 'CSV',
      plan: plan({ operacion: 'sumar', columna: 'monto' }) });
    assert.deepEqual(sinFormato, { tipo: 'para_revisar', motivo: 'Falta elegir el formato de los números de monto' });
    // Contar no lee números: sale igual
    assert.equal(calcularCuenta({ tabla: COBROS, ficha: fichaDeCobros(null), formatoDelArchivo: 'CSV', plan: plan() }).valor, 5);
  });

  it('las reglas de la ficha: las filas de Total y Subtotal no entran', () => {
    const resultado = calcularCuenta({ tabla: GASTOS, ficha: FICHA_DE_GASTOS, formatoDelArchivo: 'XLSX',
      plan: plan({ operacion: 'sumar', columna: 'monto' }) });
    assert.equal(resultado.valor, 4250.75);
    assert.deepEqual(resultado.filas, { total: 5, entraron: 3, por_regla: 2, sin_dato: 0, sin_numero: 0 });
  });
});

describe('calcularCuenta: lo que no se suma entre fechas', () => {
  const sumar = (cambios = {}) => calcularCuenta({ tabla: PLANTEL, ficha: FICHA_DEL_PLANTEL, formatoDelArchivo: 'XLSX',
    plan: plan({ operacion: 'sumar', columna: 'cantidad_agentes', ...cambios }) });

  it('sin fecha en la pregunta: la fecha más nueva del archivo, nombrada', () => {
    assert.deepEqual(sumar(), {
      tipo: 'numero', valor: 2230, fila: null, fecha: '30/09/2026',
      filas: { total: 12, entraron: 3, por_regla: 0, sin_dato: 0, sin_numero: 0 },
      hojas: { columna: 'hoja', nombres: ['agentes_por_tipo_planta'] }, valores_encontrados: [],
      en_el_archivo: { filtros: [], porcentaje_de: null }, corte_con_dato: false
    });
  });

  it('con un año: la última fecha de ese año, nunca dos cortes', () => {
    const resultado = sumar({ fecha: { anio: 2025, mes: null } });
    assert.equal(resultado.valor, 2180);
    assert.equal(resultado.fecha, '31/12/2025');
    assert.equal(resultado.filas.entraron, 3);
  });

  it('toda operación: contar, el mayor y por categoría, también en la fecha más nueva', () => {
    const contar = calcularCuenta({ tabla: PLANTEL, ficha: FICHA_DEL_PLANTEL, formatoDelArchivo: 'XLSX', plan: plan() });
    assert.deepEqual([contar.valor, contar.fecha], [3, '30/09/2026']);
    const mayor = calcularCuenta({ tabla: PLANTEL, ficha: FICHA_DEL_PLANTEL, formatoDelArchivo: 'XLSX',
      plan: plan({ operacion: 'mayor', columna: 'cantidad_agentes', fecha: { anio: 2025, mes: 6 } }) });
    assert.deepEqual([mayor.valor, mayor.fila, mayor.fecha], [1450, 'Permanente', '30/06/2025']);
    const porTipo = calcularCuenta({ tabla: PLANTEL, ficha: FICHA_DEL_PLANTEL, formatoDelArchivo: 'XLSX',
      plan: plan({ operacion: 'sumar', columna: 'cantidad_agentes', agrupar_por: 'tipo_planta' }) });
    assert.deepEqual(porTipo.grupos, [{ nombre: 'Permanente', valor: 1500 }, { nombre: 'Transitoria', valor: 420 }, { nombre: 'Contratada', valor: 310 }]);
    assert.equal(porTipo.fecha, '30/09/2026');
  });

  it('sin la fecha de la tabla en la ficha no se puede elegir el corte: la ficha va a revisar', () => {
    const sinFecha = fichaDe(PLANTEL, [tablaDeFicha([0], [
      col('fecha_corte', 'fecha'), col('tipo_planta', 'categoria'), num('cantidad_agentes', { se_suma: 'no_fechas' })
    ])]);
    assert.deepEqual(calcularCuenta({ tabla: PLANTEL, ficha: sinFecha, formatoDelArchivo: 'XLSX',
      plan: plan({ operacion: 'sumar', columna: 'cantidad_agentes' }) }),
    { tipo: 'para_revisar', motivo: 'Falta elegir la fecha o el período: cantidad_agentes no se suma entre fechas' });
  });
});

describe('calcularCuenta: promediar, el mayor y el menor', () => {
  it('promediar una columna de porcentajes: promedio simple', () => {
    const resultado = calcularCuenta({ tabla: OCUPACION, ficha: FICHA_DE_OCUPACION, formatoDelArchivo: 'CSV',
      plan: plan({ operacion: 'promediar', columna: 'ocupacion_hotelera' }) });
    assert.equal(formatearCifra(resultado.valor), '58,58');
  });

  it('el mayor y el menor, con la fila que los nombra (un AAAA-MM, con el mes en palabras: A3)', () => {
    const ficha = fichaDePasajeros();
    const mayor = calcularCuenta({ tabla: PASAJEROS, ficha, formatoDelArchivo: 'XLSX', plan: plan({ operacion: 'mayor', columna: 'pasajeros_totales' }) });
    assert.deepEqual([mayor.tipo, mayor.valor, mayor.fila, mayor.fecha], ['numero', 68167, 'julio de 2025', null]);
    const menor = calcularCuenta({ tabla: PASAJEROS, ficha, formatoDelArchivo: 'XLSX', plan: plan({ operacion: 'menor', columna: 'pasajeros_totales' }) });
    assert.deepEqual([menor.valor, menor.fila], [41250, 'noviembre de 2024']);
  });

  it('con empate: las primeras dos y «y N más»', () => {
    const dos = pasajerosCon(MESES.map(([mes, valor]) => [mes, mes === '2026-02' ? '68167' : valor]));
    const resultadoDos = calcularCuenta({ tabla: dos, ficha: fichaDePasajeros(dos), formatoDelArchivo: 'XLSX',
      plan: plan({ operacion: 'mayor', columna: 'pasajeros_totales' }) });
    assert.equal(resultadoDos.fila, 'julio de 2025 y febrero de 2026');
    const cuatro = pasajerosCon(MESES.map(([mes, valor]) => [mes, ['2024-11', '2025-01', '2025-02', '2025-03'].includes(mes) ? '41250' : valor]));
    const resultadoCuatro = calcularCuenta({ tabla: cuatro, ficha: fichaDePasajeros(cuatro), formatoDelArchivo: 'XLSX',
      plan: plan({ operacion: 'menor', columna: 'pasajeros_totales' }) });
    assert.equal(resultadoCuatro.fila, 'noviembre de 2024, enero de 2025 y 2 más');
  });

  it('un nombre de fila que es una fecha AAAA-MM-DD sale dd/mm/aaaa', () => {
    const diario = conHojas('hoja', ['dia', 'viajes'], [{ nombre: 'viajes', filas: [['2026-03-01', '10'], ['2026-03-02', '25'], ['2026-03-03', '7']] }]);
    const ficha = fichaDe(diario, [tablaDeFicha([0], [col('dia', 'fecha'), num('viajes')], { columna_nombre: 'dia', fecha: { tipo: 'columna', columna: 'dia' } })]);
    const mayor = calcularCuenta({ tabla: diario, ficha, formatoDelArchivo: 'XLSX', plan: plan({ operacion: 'mayor', columna: 'viajes' }) });
    assert.equal(mayor.fila, '02/03/2026');
  });
});

describe('calcularCuenta: por categoría y porcentaje', () => {
  it('12 barrios: los 10 con más, el resto en uno, y las filas sin barrio afuera', () => {
    const resultado = calcularCuenta({ tabla: PARADAS, ficha: FICHA_DE_PARADAS, formatoDelArchivo: 'XLSX', plan: plan({ agrupar_por: 'barrio' }) });
    assert.deepEqual(resultado, {
      tipo: 'grupos', columna: 'barrio', total: 137,
      grupos: BARRIOS.slice(0, 10).map(([nombre, valor]) => ({ nombre, valor })),
      resto: { cantidad: 2, valor: 8 },
      // Los nombres de todos los grupos, sin tildes ni mayúsculas, también los del resto (Ruling 26)
      todos_los_grupos: BARRIOS.map(([nombre]) => nombre.toLowerCase()),
      fecha: null,
      filas: { total: 140, entraron: 137, por_regla: 0, sin_dato: 3, sin_numero: 0 },
      hojas: { columna: 'hoja', nombres: ['Paradas_2023'] }, valores_encontrados: [],
      en_el_archivo: { filtros: [], porcentaje_de: null }, corte_con_dato: false
    });
  });

  it('con 10 grupos o menos, sin resto', () => {
    const resultado = calcularCuenta({ tabla: PARADAS, ficha: FICHA_DE_PARADAS, formatoDelArchivo: 'XLSX', plan: plan({ agrupar_por: 'refugio' }) });
    assert.deepEqual(resultado.grupos, [{ nombre: 'Si', valor: 72 }, { nombre: 'No', valor: 68 }]);
    assert.equal(resultado.resto, null);
  });

  it('porcentaje: sobre las filas con dato en esa columna', () => {
    const resultado = calcularCuenta({ tabla: REFUGIOS, ficha: FICHA_DE_REFUGIOS, formatoDelArchivo: 'CSV',
      plan: plan({ operacion: 'porcentaje', porcentaje_de: { columna: 'refugio', valores: ['si'] } }) });
    assert.equal(resultado.tipo, 'numero');
    assert.deepEqual([resultado.n, resultado.m], [336, 975]);
    assert.equal(formatearCifra(resultado.valor, { porcentaje: true }), '34,5 %');
    assert.deepEqual(resultado.filas, { total: 981, entraron: 975, por_regla: 0, sin_dato: 6, sin_numero: 0 });
  });
});

describe('calcularCuenta: «Se filtra siempre» sin valor', () => {
  it('contar y sumar van por cada valor de la columna', () => {
    const contar = calcularCuenta({ tabla: ELECCIONES, ficha: FICHA_DE_ELECCIONES, formatoDelArchivo: 'CSV', plan: plan() });
    assert.deepEqual([contar.tipo, contar.columna, contar.grupos], ['grupos', 'cargo', [{ nombre: 'Concejal', valor: 4 }, { nombre: 'Intendente', valor: 3 }]]);
    const sumar = calcularCuenta({ tabla: ELECCIONES, ficha: FICHA_DE_ELECCIONES, formatoDelArchivo: 'CSV',
      plan: plan({ operacion: 'sumar', columna: 'votos' }) });
    assert.deepEqual(sumar.grupos, [{ nombre: 'Concejal', valor: 2270 }, { nombre: 'Intendente', valor: 2100 }]);
  });

  it('el mayor, o agrupando por otra columna: falta el filtro, con los valores', () => {
    const mayor = calcularCuenta({ tabla: ELECCIONES, ficha: FICHA_DE_ELECCIONES, formatoDelArchivo: 'CSV',
      plan: plan({ operacion: 'mayor', columna: 'votos' }) });
    assert.deepEqual(mayor, { tipo: 'falta_filtro', columna: 'cargo', valores: ['Concejal', 'Intendente'] });
    const porLista = calcularCuenta({ tabla: ELECCIONES, ficha: FICHA_DE_ELECCIONES, formatoDelArchivo: 'CSV', plan: plan({ agrupar_por: 'lista' }) });
    assert.equal(porLista.tipo, 'falta_filtro');
    const conCargo = calcularCuenta({ tabla: ELECCIONES, ficha: FICHA_DE_ELECCIONES, formatoDelArchivo: 'CSV',
      plan: plan({ operacion: 'mayor', columna: 'votos', filtros: [{ columna: 'cargo', valores: ['INTENDENTE'] }] }) });
    assert.deepEqual([conCargo.valor, conCargo.fila], [1000, 'Lista A']);
    const porCargo = calcularCuenta({ tabla: ELECCIONES, ficha: FICHA_DE_ELECCIONES, formatoDelArchivo: 'CSV', plan: plan({ agrupar_por: 'cargo' }) });
    assert.equal(porCargo.tipo, 'grupos');
  });
});

describe('calcularCuenta: el control automático de los números', () => {
  const montos = (malos) => csv(['item', 'monto'], Array.from({ length: 10 }, (_, i) => [`Item ${i}`, i < malos ? 'n/d' : String(i * 10)]));
  const ficha = (tabla) => fichaDe(tabla, [tablaDeFicha([0], [col('item', 'texto'), num('monto', { formato: 'punto' })])]);

  it('1 de cada 10 sin número: la cuenta sale y lo cuenta', () => {
    const tabla = montos(1);
    const resultado = calcularCuenta({ tabla, ficha: ficha(tabla), formatoDelArchivo: 'CSV', plan: plan({ operacion: 'sumar', columna: 'monto' }) });
    assert.equal(resultado.valor, 450);
    assert.deepEqual(resultado.filas, { total: 10, entraron: 9, por_regla: 0, sin_dato: 0, sin_numero: 1 });
  });

  it('2 de cada 10: no sale, la ficha va a revisar', () => {
    const tabla = montos(2);
    assert.deepEqual(calcularCuenta({ tabla, ficha: ficha(tabla), formatoDelArchivo: 'CSV', plan: plan({ operacion: 'sumar', columna: 'monto' }) }),
      { tipo: 'para_revisar', motivo: 'Muchas filas de monto no se leen como número' });
  });

  it('las celdas vacías o con «-» no tienen dato: no son una falla', () => {
    const tabla = csv(['item', 'monto'], [['A', '10'], ['B', ''], ['C', '-'], ['D', '-'], ['E', '5']]);
    const resultado = calcularCuenta({ tabla, ficha: ficha(tabla), formatoDelArchivo: 'CSV', plan: plan({ operacion: 'sumar', columna: 'monto' }) });
    assert.equal(resultado.valor, 15);
    assert.deepEqual(resultado.filas, { total: 5, entraron: 2, por_regla: 0, sin_dato: 3, sin_numero: 0 });
  });
});

describe('textos fijos de la cuenta', () => {
  it('falta_filtro: hasta 5 valores; con más, «entre otros»', () => {
    assert.equal(textoDe('falta_filtro', { columna: 'cargo', valores: ['Concejal', 'Intendente'] }),
      'Para esa cuenta necesito saber cargo. Puede ser: Concejal o Intendente.');
    assert.equal(textoDe('falta_filtro', { columna: 'cargo', valores: ['A', 'B', 'C'] }),
      'Para esa cuenta necesito saber cargo. Puede ser: A, B o C.');
    assert.equal(textoDe('falta_filtro', { columna: 'cargo', valores: ['A', 'B', 'C', 'D', 'E'] }),
      'Para esa cuenta necesito saber cargo. Puede ser: A, B, C, D o E.');
    assert.equal(textoDe('falta_filtro', { columna: 'cargo', valores: ['A', 'B', 'C', 'D', 'E', 'F'] }),
      'Para esa cuenta necesito saber cargo. Puede ser: A, B, C, D, E, entre otros.');
    assert.equal(textoDe('falta_filtro', { columna: 'cargo', valores: ['A'] }), 'Para esa cuenta necesito saber cargo. Puede ser: A.');
  });
});

describe('armarCuenta', () => {
  const ficha = fichaDePasajeros();
  const planDe2025 = plan({ operacion: 'sumar', columna: 'pasajeros_totales', fecha: { anio: 2025, mes: null }, frase: 'En 2025 pasaron {resultado}.' });
  const armar = (cambios = {}) => {
    const datos = { plan: planDe2025, ficha, recurso: RECURSO, revisadaAt: '2026-11-28 10:15:00', pregunta: '¿Cuántos pasajeros pasaron en 2025?', ...cambios };
    const resultado = datos.resultado ?? calcularCuenta({ tabla: datos.tabla ?? PASAJEROS, ficha: datos.ficha, plan: datos.plan, formatoDelArchivo: 'XLSX' });
    return armarCuenta({ ...datos, resultado });
  };

  it('con la frase del modelo: la cifra la pone el código, y «Cómo lo calculé» en el orden de la spec', () => {
    assert.deepEqual(armar(), {
      texto: 'En 2025 pasaron 603.182 pasajeros.',
      redactadoPorIa: true,
      cuenta: {
        resultado: '603.182 pasajeros',
        aviso: null,
        destacado: { cifra: '603.182', unidad: 'pasajeros', detalle: 'en 2025' },
        grupos: null,
        resto: null,
        como: [
          { rotulo: 'Archivo', texto: '«Tráfico de pasajeros inventado» (XLSX), cargado en el portal el 06/11/2026' },
          { rotulo: 'Hoja', texto: 'pasajeros-totales' },
          { rotulo: 'Cuenta', texto: 'Sumé pasajeros_totales' },
          { rotulo: 'Filtros', texto: 'indice_tiempo: 2025' },
          { rotulo: 'Filas', texto: 'Entraron 12 de 16. 4 quedaron afuera por los filtros.' },
          { rotulo: 'Aclaración', texto: '2026 llega hasta febrero.' },
          { rotulo: 'Ficha', texto: 'Ficha revisada el 28/11/2026' }
        ],
        abierto: false
      }
    });
  });

  it('con una frase inválida, la del código', () => {
    const conCifra = armar({ plan: { ...planDe2025, frase: 'En 2025 pasaron 603.182 pasajeros.' } });
    assert.equal(conCifra.texto, 'La suma de pasajeros_totales en 2025 da 603.182 pasajeros.');
    assert.equal(conCifra.redactadoPorIa, false);
    assert.equal(conCifra.cuenta.resultado, '603.182 pasajeros');
    // {fecha} sin una fecha tomada no se puede llenar
    assert.equal(armar({ plan: { ...planDe2025, frase: 'Al {fecha} pasaron {resultado}.' } }).redactadoPorIa, false);
  });

  it('contar: «Son 24 líneas de colectivo.»; con una sola, el singular de la ficha', () => {
    const distintos = fichaDeColectivos(LINEAS_DE_COLECTIVO);
    const planDeContar = plan({ frase: 'Hay {resultado}, en 43 recorridos.' });
    const respuesta = armarCuenta({
      resultado: calcularCuenta({ tabla: COLECTIVOS, ficha: distintos, plan: planDeContar, formatoDelArchivo: 'GEOJSON' }),
      plan: planDeContar, ficha: distintos, recurso: { nombre: 'Recorridos inventados', formato: 'GEOJSON', cargado: null },
      revisadaAt: '2026-11-29', pregunta: '¿Cuántas líneas de colectivo hay?'
    });
    assert.equal(respuesta.texto, 'Son 24 líneas de colectivo.');
    assert.equal(respuesta.redactadoPorIa, false);
    assert.deepEqual(respuesta.cuenta.como.slice(0, 5), [
      { rotulo: 'Archivo', texto: '«Recorridos inventados» (GEOJSON)' },
      { rotulo: 'Capa', texto: 'recorridos-todas-las-lineas.geojson' },
      { rotulo: 'Cuenta', texto: 'Conté los valores distintos de linea' },
      { rotulo: 'Filtros', texto: 'Ninguno' },
      { rotulo: 'Filas', texto: 'Entraron las 43; ninguna quedó afuera.' }
    ]);
    const una = armarCuenta({
      resultado: calcularCuenta({ tabla: COLECTIVOS, ficha: distintos, plan: plan({ filtros: [{ columna: 'linea', valores: ['20'] }] }), formatoDelArchivo: 'GEOJSON' }),
      plan: plan({ filtros: [{ columna: 'linea', valores: ['20'] }], frase: 'La 20 es {resultado}.' }), ficha: distintos,
      recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿La 20 es una línea?'
    });
    assert.equal(una.texto, 'La 20 es una línea de colectivo.');
    assert.equal(una.cuenta.resultado, 'una línea de colectivo');
  });

  it('ninguna fila: el texto fijo y «Cómo lo calculé» abierto', () => {
    const vacio = plan({ ...planDe2025, fecha: { anio: 2030, mes: null } });
    assert.deepEqual(armar({ plan: vacio }), {
      texto: 'No encontré filas que cumplan eso en este archivo.',
      redactadoPorIa: false,
      cuenta: {
        resultado: null,
        aviso: null,
        destacado: null,
        grupos: null,
        resto: null,
        como: [
          { rotulo: 'Archivo', texto: '«Tráfico de pasajeros inventado» (XLSX), cargado en el portal el 06/11/2026' },
          { rotulo: 'Hoja', texto: 'pasajeros-totales' },
          { rotulo: 'Cuenta', texto: 'Iba a sumar pasajeros_totales' },
          { rotulo: 'Filtros', texto: 'indice_tiempo: 2030' },
          { rotulo: 'Filas', texto: 'No entró ninguna de las 16. 16 quedaron afuera por los filtros.' },
          { rotulo: 'Aclaración', texto: '2026 llega hasta febrero.' },
          { rotulo: 'Ficha', texto: 'Ficha revisada el 28/11/2026' }
        ],
        abierto: true
      }
    });
    assert.equal(textoDe('ninguna_fila'), 'No encontré filas que cumplan eso en este archivo.');
  });

  it('falta el filtro: el texto fijo con los valores, sin cuenta; para revisar: el texto sin ficha', () => {
    const mayor = plan({ operacion: 'mayor', columna: 'votos', frase: 'La lista con más votos fue {fila}, con {resultado}.' });
    const respuesta = armarCuenta({
      resultado: calcularCuenta({ tabla: ELECCIONES, ficha: FICHA_DE_ELECCIONES, plan: mayor, formatoDelArchivo: 'CSV' }),
      plan: mayor, ficha: FICHA_DE_ELECCIONES, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Qué lista sacó más votos?'
    });
    assert.deepEqual(respuesta, {
      texto: 'Para esa cuenta necesito saber cargo. Puede ser: Concejal o Intendente.', redactadoPorIa: false, cuenta: null
    });
    assert.deepEqual(armar({ resultado: { tipo: 'para_revisar', motivo: 'Muchas filas de monto no se leen como número' } }), {
      texto: 'Todavía no puedo hacer cuentas con este archivo: falta revisarlo. Te muestro el dataset y su archivo.',
      redactadoPorIa: false, cuenta: null
    });
  });

  it('por categoría: los grupos y el resto como texto, sin resultado', () => {
    const porBarrio = plan({ agrupar_por: 'barrio', frase: 'Estos son los barrios con más paradas:' });
    const respuesta = armarCuenta({
      resultado: calcularCuenta({ tabla: PARADAS, ficha: FICHA_DE_PARADAS, plan: porBarrio, formatoDelArchivo: 'XLSX' }),
      plan: porBarrio, ficha: FICHA_DE_PARADAS, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Cuántas paradas hay por barrio?'
    });
    assert.equal(respuesta.texto, 'Estos son los barrios con más paradas:');
    assert.equal(respuesta.redactadoPorIa, true);
    assert.equal(respuesta.cuenta.resultado, null);
    assert.deepEqual(respuesta.cuenta.grupos, {
      columna: 'barrio', valor: 'paradas', filas: BARRIOS.slice(0, 10).map(([nombre, valor]) => ({ nombre, valor: String(valor) }))
    });
    assert.deepEqual(respuesta.cuenta.resto, { cantidad: '2', valor: '8 paradas', texto: 'Y 2 más, que suman 8 paradas.' });
    assert.deepEqual(respuesta.cuenta.como.slice(2, 5), [
      { rotulo: 'Cuenta', texto: 'Conté las filas por barrio (los 10 con más)' },
      { rotulo: 'Filtros', texto: 'Ninguno' },
      { rotulo: 'Filas', texto: 'Entraron 137 de 140. 3 quedaron afuera sin dato en barrio.' }
    ]);
    // Sin frase válida, la del código
    const sinFrase = armarCuenta({
      resultado: calcularCuenta({ tabla: PARADAS, ficha: FICHA_DE_PARADAS, plan: porBarrio, formatoDelArchivo: 'XLSX' }),
      plan: { ...porBarrio, frase: 'Hay {resultado}.' }, ficha: FICHA_DE_PARADAS, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: ''
    });
    assert.equal(sinFrase.texto, 'Paradas por barrio, de mayor a menor (los 10 con más):');
    assert.equal(sinFrase.redactadoPorIa, false);
  });

  it('«Se filtra siempre» sin valor: los grupos con la frase del código', () => {
    const sumar = plan({ operacion: 'sumar', columna: 'votos', frase: 'Hubo {resultado}.' });
    const respuesta = armarCuenta({
      resultado: calcularCuenta({ tabla: ELECCIONES, ficha: FICHA_DE_ELECCIONES, plan: sumar, formatoDelArchivo: 'CSV' }),
      plan: sumar, ficha: FICHA_DE_ELECCIONES, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Cuántos votos hubo?'
    });
    assert.equal(respuesta.texto, 'La suma de votos por cargo, de mayor a menor:');
    assert.equal(respuesta.redactadoPorIa, false);
    assert.deepEqual(respuesta.cuenta.grupos, {
      columna: 'cargo', valor: 'votos', filas: [{ nombre: 'Concejal', valor: '2.270' }, { nombre: 'Intendente', valor: '2.100' }]
    });
    assert.equal(respuesta.cuenta.como.find((r) => r.rotulo === 'Cuenta').texto,
      'Sumé votos por cargo (cargo se filtra siempre y la pregunta no dice cuál)');
  });

  it('lo que no se suma entre fechas: la fecha tomada, en la frase y en los filtros', () => {
    const sumar = plan({ operacion: 'sumar', columna: 'cantidad_agentes', frase: 'Al {fecha}, el plantel era de {resultado}.' });
    const respuesta = armarCuenta({
      resultado: calcularCuenta({ tabla: PLANTEL, ficha: FICHA_DEL_PLANTEL, plan: sumar, formatoDelArchivo: 'XLSX' }),
      plan: sumar, ficha: FICHA_DEL_PLANTEL, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Cuántos empleados municipales hay?'
    });
    assert.equal(respuesta.texto, 'Al 30/09/2026, el plantel era de 2.230 agentes.');
    assert.deepEqual(respuesta.cuenta.como.slice(3, 5), [
      { rotulo: 'Filtros', texto: 'fecha_corte: la más nueva, 30/09/2026 (cantidad_agentes no se suma entre fechas y la pregunta no dice otra)' },
      { rotulo: 'Filas', texto: 'Entraron 3 de 12. 9 quedaron afuera por ser de otra fecha.' }
    ]);
    const de2025 = { ...sumar, fecha: { anio: 2025, mes: null }, frase: 'Hubo {resultado}.' };
    const conAnio = armarCuenta({
      resultado: calcularCuenta({ tabla: PLANTEL, ficha: FICHA_DEL_PLANTEL, plan: de2025, formatoDelArchivo: 'XLSX' }),
      plan: de2025, ficha: FICHA_DEL_PLANTEL, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Cuántos había en 2025?'
    });
    // Sin {fecha}, la frase del modelo no nombra el corte: va la del código (spec 3.3, «la respuesta la nombra»)
    assert.equal(conAnio.texto, 'La suma de cantidad_agentes en 2025 da 2.180 agentes, con los datos del 31/12/2025.');
    assert.equal(conAnio.redactadoPorIa, false);
    const conFecha = { ...de2025, frase: 'En 2025, al {fecha}, había {resultado}.' };
    const nombrada = armarCuenta({
      resultado: calcularCuenta({ tabla: PLANTEL, ficha: FICHA_DEL_PLANTEL, plan: conFecha, formatoDelArchivo: 'XLSX' }),
      plan: conFecha, ficha: FICHA_DEL_PLANTEL, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Cuántos había en 2025?'
    });
    assert.deepEqual([nombrada.texto, nombrada.redactadoPorIa], ['En 2025, al 31/12/2025, había 2.180 agentes.', true]);
    assert.equal(conAnio.cuenta.como.find((r) => r.rotulo === 'Filtros').texto,
      'fecha_corte: la más nueva de 2025, 31/12/2025 (cantidad_agentes no se suma entre fechas)');
    const sinFrase = armarCuenta({
      resultado: calcularCuenta({ tabla: PLANTEL, ficha: FICHA_DEL_PLANTEL, plan: sumar, formatoDelArchivo: 'XLSX' }),
      plan: { ...sumar, frase: 'Son 2230.' }, ficha: FICHA_DEL_PLANTEL, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: ''
    });
    assert.equal(sinFrase.texto, 'La suma de cantidad_agentes da 2.230 agentes, con los datos del 30/09/2026.');
  });

  it('promediar una columna de porcentajes lo dice: «promedio simple de los valores de cada fila»', () => {
    const promediar = plan({ operacion: 'promediar', columna: 'ocupacion_hotelera', frase: 'Hay {resultado}.' });
    const respuesta = armarCuenta({
      resultado: calcularCuenta({ tabla: OCUPACION, ficha: FICHA_DE_OCUPACION, plan: promediar, formatoDelArchivo: 'CSV' }),
      plan: promediar, ficha: FICHA_DE_OCUPACION, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿ocupación promedio?'
    });
    assert.equal(respuesta.cuenta.como.find((r) => r.rotulo === 'Cuenta').texto,
      'Promedié ocupacion_hotelera: promedio simple de los valores de cada fila');
    assert.equal(respuesta.texto, 'Hay 58,58.');
  });

  it('el mayor con su fila, el porcentaje con «N de M con dato», las reglas y lo que no se lee', () => {
    const mayor = plan({ operacion: 'mayor', columna: 'pasajeros_totales', frase: 'El mes con más pasajeros fue {fila}, con {resultado}.' });
    const conFila = armar({ plan: mayor, pregunta: '¿Qué mes tuvo más pasajeros?' });
    assert.equal(conFila.texto, 'El mes con más pasajeros fue julio de 2025, con 68.167 pasajeros.');
    assert.equal(conFila.cuenta.como.find((r) => r.rotulo === 'Cuenta').texto, 'Busqué el mayor pasajeros_totales; la fila la nombra indice_tiempo');
    const sinFrase = armar({ plan: { ...mayor, frase: 'Fue {resultado} en 2018.' }, pregunta: '' });
    assert.equal(sinFrase.texto, 'El mayor valor de pasajeros_totales es 68.167 pasajeros, en julio de 2025.');

    const porcentaje = plan({ operacion: 'porcentaje', porcentaje_de: { columna: 'refugio', valores: ['Si'] }, frase: 'El {resultado} de las paradas tiene refugio.' });
    const conPorcentaje = armarCuenta({
      resultado: calcularCuenta({ tabla: REFUGIOS, ficha: FICHA_DE_REFUGIOS, plan: porcentaje, formatoDelArchivo: 'CSV' }),
      plan: porcentaje, ficha: FICHA_DE_REFUGIOS, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Qué parte de las paradas tiene refugio?'
    });
    assert.equal(conPorcentaje.texto, 'El 34,5 % de las paradas tiene refugio.');
    assert.deepEqual(conPorcentaje.cuenta.como.slice(1, 4), [
      { rotulo: 'Cuenta', texto: 'Conté las filas con refugio Si: 336 de 975 con dato en refugio' },
      { rotulo: 'Filtros', texto: 'Ninguno' },
      { rotulo: 'Filas', texto: 'Entraron 975 de 981. 6 quedaron afuera sin dato en refugio.' }
    ]);
    const sinFrasePorcentaje = armarCuenta({
      resultado: calcularCuenta({ tabla: REFUGIOS, ficha: FICHA_DE_REFUGIOS, plan: porcentaje, formatoDelArchivo: 'CSV' }),
      plan: { ...porcentaje, frase: 'Son 336.' }, ficha: FICHA_DE_REFUGIOS, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: ''
    });
    assert.equal(sinFrasePorcentaje.texto, 'Da 34,5 %: 336 de 975 paradas con dato en refugio.');

    const sumarGastos = plan({ operacion: 'sumar', columna: 'monto', filtros: [{ columna: 'nivel', valores: ['Partida'] }], frase: 'Son {resultado}.' });
    const conReglas = armarCuenta({
      resultado: calcularCuenta({ tabla: GASTOS, ficha: FICHA_DE_GASTOS, plan: sumarGastos, formatoDelArchivo: 'XLSX' }),
      plan: sumarGastos, ficha: FICHA_DE_GASTOS, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: ''
    });
    assert.equal(conReglas.texto, 'Son 4.250,75 pesos.');
    assert.deepEqual(conReglas.cuenta.como.slice(3, 5), [
      { rotulo: 'Filtros', texto: 'nivel: Partida' },
      { rotulo: 'Filas', texto: 'Entraron 3 de 5. 2 quedaron afuera por la regla de la ficha (nivel contiene total).' }
    ]);

    const tabla = csv(['item', 'monto'], [...Array.from({ length: 9 }, (_, i) => [`Item ${i}`, '10']), ['Item 9', 'n/d']]);
    const fichaDeMontos = fichaDe(tabla, [tablaDeFicha([0], [col('item', 'texto'), num('monto', { formato: 'punto' })])]);
    const sumar = plan({ operacion: 'sumar', columna: 'monto', frase: 'Son {resultado}.' });
    const conFalla = armarCuenta({
      resultado: calcularCuenta({ tabla, ficha: fichaDeMontos, plan: sumar, formatoDelArchivo: 'CSV' }),
      plan: sumar, ficha: fichaDeMontos, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: ''
    });
    assert.equal(conFalla.cuenta.como.find((r) => r.rotulo === 'Filas').texto, 'Entraron 9 de 10. 1 quedó afuera sin número.');
  });

  it('«Cómo lo calculé» nunca nombra a quien revisó la ficha, aunque la fila de la ficha lo traiga', () => {
    // La fila de datito_fichas tal como la puede leer el recorrido: con quién la revisó y quién la cambió
    const filaDeLaFicha = { ...ficha, revisada_por: 7, revisada_por_nombre: 'Persona Inventada', cambiada_por_nombre: 'Otra Persona Inventada' };
    const recurso = { ...RECURSO, revisada_por_nombre: 'Persona Inventada' };
    const respuesta = armar({ ficha: filaDeLaFicha, recurso });
    const textos = [respuesta.texto, ...respuesta.cuenta.como.map(({ texto }) => texto)];
    assert.ok(textos.every((texto) => !/Persona Inventada|Otra Persona/.test(texto)), textos.join(' | '));
    assert.deepEqual(respuesta.cuenta.como.at(-1), { rotulo: 'Ficha', texto: 'Ficha revisada el 28/11/2026' });
  });

  it('lenguaje neutro y «del» en todo lo que arma', () => {
    const respuestas = [
      armar(), armar({ plan: { ...planDe2025, frase: 'x' } }), armar({ plan: plan({ ...planDe2025, fecha: { anio: 2030, mes: null } }) }),
      armar({ plan: plan({ operacion: 'mayor', columna: 'pasajeros_totales', frase: 'x' }) }),
      armar({ plan: plan({ operacion: 'menor', columna: 'pasajeros_totales', frase: 'x' }) }),
      armar({ plan: plan({ operacion: 'promediar', columna: 'pasajeros_totales', frase: 'x' }) }),
      armar({ plan: plan({ frase: 'x' }) })
    ];
    for (const { texto, cuenta } of respuestas) {
      assert.doesNotMatch(texto, NEUTRO);
      for (const { texto: renglon } of cuenta.como) assert.doesNotMatch(renglon, NEUTRO);
    }
  });
});

describe('calcularCuenta: el formato del archivo es obligatorio', () => {
  it('sin formatoDelArchivo (o vacío, o que no es texto) tira un TypeError, como sin la tabla', () => {
    const datos = { tabla: COBROS, ficha: fichaDeCobros(), plan: plan({ operacion: 'sumar', columna: 'monto' }) };
    for (const formatoDelArchivo of [undefined, null, '', '   ', 5]) {
      assert.throws(() => calcularCuenta({ ...datos, formatoDelArchivo }), TypeError, String(formatoDelArchivo));
    }
    assert.throws(() => calcularCuenta({ ...datos, tabla: null, formatoDelArchivo: 'CSV' }), TypeError);
    assert.throws(() => calcularCuenta({ ...datos, plan: plan({ tabla: 3 }), formatoDelArchivo: 'CSV' }), TypeError);
    assert.throws(() => calcularCuenta(), TypeError);
  });
});

describe('calcularCuenta: el control mira toda la tabla (Ruling 14)', () => {
  const fichaDeZonas = (tabla, reglas = []) => fichaDe(tabla, [tablaDeFicha([0], [col('zona', 'categoria'), num('monto', { formato: 'punto' })], { reglas })]);

  it('1 «s/d» en 1.000 filas, en una pregunta filtrada a 4: la cuenta sale y lo dice', () => {
    const tabla = csv(['zona', 'monto'], Array.from({ length: 1000 }, (_, i) => [i < 4 ? 'Norte' : 'Sur', i === 2 ? 's/d' : String(i + 1)]));
    const sumar = plan({ operacion: 'sumar', columna: 'monto', filtros: [{ columna: 'zona', valores: ['Norte'] }], frase: 'Son {resultado}.' });
    const resultado = calcularCuenta({ tabla, ficha: fichaDeZonas(tabla), plan: sumar, formatoDelArchivo: 'CSV' });
    assert.equal(resultado.valor, 7);
    assert.deepEqual(resultado.filas, { total: 1000, entraron: 3, por_regla: 0, sin_dato: 0, sin_numero: 1 });
    const respuesta = armarCuenta({ resultado, plan: sumar, ficha: fichaDeZonas(tabla), recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '' });
    assert.equal(respuesta.cuenta.como.find((r) => r.rotulo === 'Filas').texto,
      'Entraron 3 de 1.000. 996 quedaron afuera por los filtros y 1 sin número.');
  });

  it('una pregunta sin fallas en un archivo con 2 de cada 10 que no se leen: la ficha va a revisar', () => {
    const tabla = csv(['zona', 'monto'], Array.from({ length: 10 }, (_, i) => [i < 5 ? 'Norte' : 'Sur', i >= 8 ? 'n/d' : '10']));
    const sumar = plan({ operacion: 'sumar', columna: 'monto', filtros: [{ columna: 'zona', valores: ['Norte'] }] });
    assert.deepEqual(calcularCuenta({ tabla, ficha: fichaDeZonas(tabla), plan: sumar, formatoDelArchivo: 'CSV' }),
      { tipo: 'para_revisar', motivo: 'Muchas filas de monto no se leen como número' });
  });

  it('las filas que no entran por las reglas de la ficha no cuentan para el control', () => {
    const filas = [...Array.from({ length: 8 }, () => ['Norte', '10']), ['Total Norte', 'n/d'], ['Total general', 'n/d']];
    const tabla = csv(['zona', 'monto'], filas);
    const ficha = fichaDeZonas(tabla, [{ columna: 'zona', condicion: 'contiene', valor: 'total' }]);
    const resultado = calcularCuenta({ tabla, ficha, plan: plan({ operacion: 'sumar', columna: 'monto' }), formatoDelArchivo: 'CSV' });
    assert.deepEqual([resultado.valor, resultado.filas.por_regla, resultado.filas.sin_numero], [80, 2, 0]);
  });
});

describe('calcularCuenta: la suma compensada', () => {
  // 20.000 montos de hasta mil millones de pesos, con centavos; el total exacto, en centavos con BigInt
  const montos = () => {
    let semilla = 12345n;
    let exacto = 0n;
    const filas = [];
    for (let i = 0; i < 20000; i++) {
      semilla = (semilla * 6364136223846793005n + 1442695040888963407n) % (1n << 64n);
      const centavos = (semilla >> 20n) % 100000000000n;
      exacto += centavos;
      filas.push([`Item ${i}`, `${centavos / 100n}.${String(centavos % 100n).padStart(2, '0')}`]);
    }
    return { filas, exacto };
  };
  const enPesos = (centavos) => `${String(centavos / 100n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${String(centavos % 100n).padStart(2, '0')} pesos`;

  it('la suma y el promedio salen al centavo; la suma de a uno se corre', () => {
    const { filas, exacto } = montos();
    const tabla = csv(['item', 'monto'], filas);
    const ficha = fichaDe(tabla, [tablaDeFicha([0], [col('item', 'texto'), num('monto', { formato: 'punto', unidad: 'pesos' })])]);
    const suma = calcularCuenta({ tabla, ficha, plan: plan({ operacion: 'sumar', columna: 'monto' }), formatoDelArchivo: 'CSV' });
    assert.equal(formatearCifra(suma.valor, { unidad: 'pesos' }), enPesos(exacto));
    const deAUno = filas.reduce((total, [, monto]) => total + Number(monto), 0);
    assert.notEqual(formatearCifra(deAUno, { unidad: 'pesos' }), enPesos(exacto));
    const promedio = calcularCuenta({ tabla, ficha, plan: plan({ operacion: 'promediar', columna: 'monto' }), formatoDelArchivo: 'CSV' });
    assert.equal(formatearCifra(promedio.valor, { unidad: 'pesos' }), enPesos((exacto + 10000n) / 20000n));
  });
});

describe('calcularCuenta: el corte de lo que no se suma entre fechas, con un valor que se lea', () => {
  const sinLaHoja = PLANTEL.filas.map((fila) => fila.slice(1));
  const plantelCon = (filas) => conHojas('hoja', ['fecha_corte', 'tipo_planta', 'cantidad_agentes'], [{ nombre: 'agentes_por_tipo_planta', filas }]);
  const sumar = plan({ operacion: 'sumar', columna: 'cantidad_agentes' });

  it('un último corte todo en «-» no deja la cuenta sin filas: va el corte anterior', () => {
    const tabla = plantelCon([['2026-12-31', 'Permanente', '-'], ['2026-12-31', 'Transitoria', '-'], ...sinLaHoja, ['2026-12-31', 'Contratada', '']]);
    const ficha = fichaDe(tabla, FICHA_DEL_PLANTEL.tablas);
    const resultado = calcularCuenta({ tabla, ficha, plan: sumar, formatoDelArchivo: 'XLSX' });
    assert.deepEqual([resultado.tipo, resultado.valor, resultado.fecha], ['numero', 2230, '30/09/2026']);
    assert.deepEqual(resultado.filas, { total: 15, entraron: 3, por_regla: 0, sin_dato: 0, sin_numero: 0 });
    // Al contar, el corte es el de las filas que cumplen, tengan o no el número
    const contar = calcularCuenta({ tabla, ficha, plan: plan(), formatoDelArchivo: 'XLSX' });
    assert.deepEqual([contar.valor, contar.fecha], [3, '31/12/2026']);
  });

  it('una fila sin dato del corte más nuevo, antes de su primer valor, cuenta como sin dato de ese corte', () => {
    const tabla = plantelCon([['2026-12-31', 'Permanente', '-'], ...sinLaHoja, ['2026-12-31', 'Transitoria', '430'], ['2026-12-31', 'Contratada', '320']]);
    const resultado = calcularCuenta({ tabla, ficha: fichaDe(tabla, FICHA_DEL_PLANTEL.tablas), plan: sumar, formatoDelArchivo: 'XLSX' });
    assert.deepEqual([resultado.valor, resultado.fecha], [750, '31/12/2026']);
    assert.deepEqual(resultado.filas, { total: 15, entraron: 2, por_regla: 0, sin_dato: 1, sin_numero: 0 });
  });

  it('sin ningún corte con un valor que se lea: ninguna, con las filas sin dato del más nuevo', () => {
    const tabla = plantelCon([['2026-09-30', 'Permanente', '-'], ['2026-06-30', 'Permanente', '-'], ['2026-09-30', 'Transitoria', '']]);
    const resultado = calcularCuenta({ tabla, ficha: fichaDe(tabla, FICHA_DEL_PLANTEL.tablas), plan: sumar, formatoDelArchivo: 'XLSX' });
    assert.deepEqual(resultado, {
      tipo: 'ninguna', filas: { total: 3, entraron: 0, por_regla: 0, sin_dato: 2, sin_numero: 0 },
      hojas: { columna: 'hoja', nombres: ['agentes_por_tipo_planta'] }
    });
  });
});

describe('calcularCuenta y armarCuenta: los filtros de la pregunta', () => {
  it('el porcentaje sobre la columna que se filtra siempre cuenta como su valor', () => {
    const resultado = calcularCuenta({ tabla: ELECCIONES, ficha: FICHA_DE_ELECCIONES, formatoDelArchivo: 'CSV',
      plan: plan({ operacion: 'porcentaje', porcentaje_de: { columna: 'cargo', valores: ['Intendente'] } }) });
    assert.deepEqual([resultado.tipo, resultado.n, resultado.m], ['numero', 3, 7]);
    assert.equal(formatearCifra(resultado.valor, { porcentaje: true }), '42,9 %');
  });

  it('solo los valores de los filtros que están en alguna fila habilitan sus números en la frase', () => {
    const tabla = csv(['zona', 'lugar'], [['Norte', 'A'], ['Norte', 'B'], ['Zona 7', 'C']]);
    const ficha = fichaDe(tabla, [tablaDeFicha([0], [col('zona', 'categoria'), col('lugar', 'texto')])]);
    const conColado = plan({ filtros: [{ columna: 'zona', valores: ['Norte', 'Sur: 9.999.999 personas …'] }],
      frase: 'En el Norte y el Sur (9.999.999 personas) hay {resultado}.' });
    const resultado = calcularCuenta({ tabla, ficha, plan: conColado, formatoDelArchivo: 'CSV' });
    assert.deepEqual([resultado.valor, resultado.valores_encontrados], [2, ['Norte']]);
    const respuesta = armarCuenta({ resultado, plan: conColado, ficha, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Cuántos hay?' });
    assert.deepEqual([respuesta.texto, respuesta.redactadoPorIa], ['Son 2 filas.', false]);
    // Un valor que sí está en el archivo habilita su número
    const conZona = plan({ filtros: [{ columna: 'zona', valores: ['zona 7'] }], frase: 'En la zona 7 hay {resultado}.' });
    const deLaZona = armarCuenta({
      resultado: calcularCuenta({ tabla, ficha, plan: conZona, formatoDelArchivo: 'CSV' }),
      plan: conZona, ficha, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Cuántos hay ahí?'
    });
    assert.deepEqual([deLaZona.texto, deLaZona.redactadoPorIa], ['En la zona 7 hay una fila.', true]);
  });
});

describe('armarCuenta: los años de la frase sin fecha en el plan (Ruling 17)', () => {
  const armarConexiones = (cambios) => {
    const elPlan = plan({ operacion: 'sumar', columna: 'conexiones_nuevas', frase: 'En 2024 hubo {resultado}.', ...cambios });
    return armarCuenta({
      resultado: calcularCuenta({ tabla: CONEXIONES, ficha: FICHA_DE_CONEXIONES, plan: elPlan, formatoDelArchivo: 'CSV' }),
      plan: elPlan, ficha: FICHA_DE_CONEXIONES, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Cuántas conexiones nuevas hubo en 2024?'
    });
  };

  it('sin el filtro del año, la suma de todos los años va con la frase del código', () => {
    const respuesta = armarConexiones();
    assert.deepEqual([respuesta.texto, respuesta.redactadoPorIa], ['La suma de conexiones_nuevas da 7.785.', false]);
  });

  it('con un filtro por valor en la columna del año que está en el archivo, la frase del modelo sale', () => {
    const respuesta = armarConexiones({ filtros: [{ columna: 'anio', valores: ['2024'] }] });
    assert.deepEqual([respuesta.texto, respuesta.redactadoPorIa], ['En 2024 hubo 2.450.', true]);
  });
});

describe('calcularCuenta: los valores encontrados del porcentaje no dependen del orden', () => {
  const columnas = ['corte', 'tipo', 'agentes'];
  const viejas = [['2025-12-31', 'Tipo 3', '10'], ['2025-12-31', 'Tipo 1', '5']];
  const nuevas = [['2026-06-30', 'Tipo 1', '7'], ['2026-06-30', 'Tipo 2', '8']];
  const ficha = fichaDe(csv(columnas, [...viejas, ...nuevas]), [tablaDeFicha([0], [
    col('corte', 'fecha'), col('tipo', 'categoria'), num('agentes', { se_suma: 'no_fechas', formato: 'punto' })
  ], { fecha: { tipo: 'columna', columna: 'corte' } })]);
  const porcentaje = plan({ operacion: 'porcentaje', porcentaje_de: { columna: 'tipo', valores: ['Tipo 3'] }, frase: 'Al {fecha}, el tipo 3 es el {resultado}.' });

  it('las filas viejas primero o las nuevas primero dan lo mismo', () => {
    const respuestas = [[...viejas, ...nuevas], [...nuevas, ...viejas]].map((filas) => {
      const tabla = csv(columnas, filas);
      const resultado = calcularCuenta({ tabla, ficha, plan: porcentaje, formatoDelArchivo: 'CSV' });
      const { texto, redactadoPorIa, cuenta } = armarCuenta({ resultado, plan: porcentaje, ficha, recurso: RECURSO, revisadaAt: '2026-11-01', pregunta: '¿Qué parte es tipo tres?' });
      return { encontrados: resultado.valores_encontrados, n: resultado.n, m: resultado.m, texto, redactadoPorIa, aviso: cuenta.aviso };
    });
    // Tipo 3 está en el archivo, pero solo en el corte viejo: en el que se tomó no tiene filas (re-revisión, el corte)
    assert.deepEqual(respuestas[0], {
      encontrados: [], n: 0, m: 2, texto: 'Da 0,0 %: 0 de 2 filas con dato en tipo, con los datos del 30/06/2026.', redactadoPorIa: false,
      aviso: 'Tipo 3 no tiene filas que cumplan lo demás.'
    });
    assert.deepEqual(respuestas[1], respuestas[0]);
  });
});

describe('armarCuenta: «la más nueva con dato»', () => {
  const tabla = csv(['corte', 'tipo', 'agentes'], [['2026-12-31', 'A', '-'], ['2026-12-31', 'B', '-'], ['2026-09-30', 'A', '10'], ['2026-09-30', 'B', '20']]);
  const ficha = fichaDe(tabla, [tablaDeFicha([0], [
    col('corte', 'fecha'), col('tipo', 'categoria'), num('agentes', { se_suma: 'no_fechas', formato: 'punto', unidad: 'agentes' })
  ], { fecha: { tipo: 'columna', columna: 'corte' } })]);
  const filtrosDe = (elPlan) => {
    const resultado = calcularCuenta({ tabla, ficha, plan: elPlan, formatoDelArchivo: 'CSV' });
    const respuesta = armarCuenta({ resultado, plan: elPlan, ficha, recurso: RECURSO, revisadaAt: '2026-11-01', pregunta: '¿Cuántos agentes hay?' });
    return { resultado, respuesta, filtros: respuesta.cuenta.como.find((r) => r.rotulo === 'Filtros').texto };
  };

  it('si la fecha más nueva no tiene un valor que se lea, el corte es «la más nueva con dato»', () => {
    const { resultado, respuesta, filtros } = filtrosDe(plan({ operacion: 'sumar', columna: 'agentes', frase: 'Al {fecha} había {resultado}.' }));
    assert.deepEqual([resultado.valor, resultado.fecha, resultado.corte_con_dato], [30, '30/09/2026', true]);
    assert.equal(respuesta.texto, 'Al 30/09/2026 había 30 agentes.');
    assert.equal(filtros, 'corte: la más nueva con dato, 30/09/2026 (agentes no se suma entre fechas y la pregunta no dice otra)');
    const de2026 = filtrosDe(plan({ operacion: 'sumar', columna: 'agentes', fecha: { anio: 2026, mes: null }, frase: 'Al {fecha} había {resultado}.' }));
    assert.equal(de2026.filtros, 'corte: la más nueva de 2026 con dato, 30/09/2026 (agentes no se suma entre fechas)');
  });

  it('si es la más nueva, «la más nueva» a secas; al contar, la más nueva siempre tiene filas', () => {
    const { resultado, filtros } = filtrosDe(plan({ operacion: 'sumar', columna: 'agentes', fecha: { anio: 2026, mes: 9 }, frase: 'x' }));
    assert.equal(resultado.corte_con_dato, false);
    assert.equal(filtros, 'corte: la más nueva de 2026-09, 30/09/2026 (agentes no se suma entre fechas)');
    const contar = filtrosDe(plan({ frase: 'x' }));
    assert.deepEqual([contar.resultado.fecha, contar.resultado.corte_con_dato], ['31/12/2026', false]);
    assert.equal(contar.filtros, 'corte: la más nueva, 31/12/2026 (agentes no se suma entre fechas y la pregunta no dice otra)');
  });
});

describe('armarCuenta: el destacado (la cifra grande, su unidad y la línea de abajo)', () => {
  const destacadoDe = ({ tabla, ficha, plan: elPlan, formatoDelArchivo }) => armarCuenta({
    resultado: calcularCuenta({ tabla, ficha, plan: elPlan, formatoDelArchivo }),
    plan: elPlan, ficha, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: ''
  }).cuenta?.destacado;

  it('contar filas: la cifra y el plural de lo que se cuenta; sin filtros, «en todo el archivo» (A6)', () => {
    assert.deepEqual(destacadoDe({ tabla: COLECTIVOS, ficha: fichaDeColectivos(POR_RECORRIDO), plan: plan(), formatoDelArchivo: 'GEOJSON' }),
      { cifra: '43', unidad: 'recorridos', detalle: 'en todo el archivo' });
  });

  it('contar distintos: debajo, las filas con su plural; con uno solo, el singular sin el artículo', () => {
    const distintos = fichaDeColectivos(LINEAS_DE_COLECTIVO);
    assert.deepEqual(destacadoDe({ tabla: COLECTIVOS, ficha: distintos, plan: plan(), formatoDelArchivo: 'GEOJSON' }),
      { cifra: '24', unidad: 'líneas de colectivo', detalle: 'en 43 recorridos, en todo el archivo' });
    assert.deepEqual(destacadoDe({ tabla: COLECTIVOS, ficha: distintos, plan: plan({ filtros: [{ columna: 'linea', valores: ['20'] }] }), formatoDelArchivo: 'GEOJSON' }),
      { cifra: '1', unidad: 'línea de colectivo', detalle: '20, en un recorrido' });
  });

  it('sumar con un año, y con un año y un mes (los meses en palabras)', () => {
    const ficha = fichaDePasajeros();
    const sumar = (fecha) => plan({ operacion: 'sumar', columna: 'pasajeros_totales', fecha, frase: 'x' });
    assert.deepEqual(destacadoDe({ tabla: PASAJEROS, ficha, plan: sumar({ anio: 2025, mes: null }), formatoDelArchivo: 'XLSX' }),
      { cifra: '603.182', unidad: 'pasajeros', detalle: 'en 2025' });
    assert.deepEqual(destacadoDe({ tabla: PASAJEROS, ficha, plan: sumar({ anio: 2025, mes: 7 }), formatoDelArchivo: 'XLSX' }),
      { cifra: '68.167', unidad: 'pasajeros', detalle: 'en julio de 2025' });
    assert.deepEqual(destacadoDe({ tabla: PASAJEROS, ficha, plan: sumar({ anio: 2025, mes: 3 }), formatoDelArchivo: 'XLSX' }).detalle,
      'en marzo de 2025');
    // Los montos en pesos, a centavos, sin la unidad en la cifra
    assert.deepEqual(destacadoDe({ tabla: COBROS, ficha: fichaDeCobros(), formatoDelArchivo: 'CSV',
      plan: plan({ operacion: 'sumar', columna: 'monto', fecha: { anio: 2025, mes: null }, frase: 'x' }) }),
    { cifra: '13.500,24', unidad: 'pesos', detalle: 'en 2025' });
  });

  it('lo que no se suma entre fechas: el corte tomado («al 30/09/2026»), y con el año del plan, los dos', () => {
    const sumar = plan({ operacion: 'sumar', columna: 'cantidad_agentes', frase: 'x' });
    assert.deepEqual(destacadoDe({ tabla: PLANTEL, ficha: FICHA_DEL_PLANTEL, plan: sumar, formatoDelArchivo: 'XLSX' }),
      { cifra: '2.230', unidad: 'agentes', detalle: 'al 30/09/2026' });
    assert.deepEqual(destacadoDe({ tabla: PLANTEL, ficha: FICHA_DEL_PLANTEL, plan: { ...sumar, fecha: { anio: 2025, mes: null } }, formatoDelArchivo: 'XLSX' }),
      { cifra: '2.180', unidad: 'agentes', detalle: 'en 2025, al 31/12/2025' });
    // Un corte que no es AAAA-MM-DD sale tal cual figura en el archivo
    const porMes = csv(['mes', 'plantel'], [['2026-08', '100'], ['2026-09', '120']]);
    const fichaPorMes = fichaDe(porMes, [tablaDeFicha([0], [col('mes', 'fecha'), num('plantel', { se_suma: 'no_fechas', formato: 'punto' })],
      { fecha: { tipo: 'columna', columna: 'mes' } })]);
    assert.deepEqual(destacadoDe({ tabla: porMes, ficha: fichaPorMes, plan: plan({ operacion: 'sumar', columna: 'plantel', frase: 'x' }), formatoDelArchivo: 'CSV' }),
      { cifra: '120', unidad: null, detalle: 'al 2026-09' });
  });

  it('porcentaje: la cifra con « %», sin unidad, y «N de M con dato» debajo', () => {
    assert.deepEqual(destacadoDe({ tabla: REFUGIOS, ficha: FICHA_DE_REFUGIOS, formatoDelArchivo: 'CSV',
      plan: plan({ operacion: 'porcentaje', porcentaje_de: { columna: 'refugio', valores: ['Si'] }, frase: 'x' }) }),
    { cifra: '34,5 %', unidad: null, detalle: '336 de 975 con dato, en todo el archivo' });
  });

  it('el mayor y el menor: la fila como figura, con un AAAA-MM en palabras (A3)', () => {
    const ficha = fichaDePasajeros();
    assert.deepEqual(destacadoDe({ tabla: PASAJEROS, ficha, plan: plan({ operacion: 'mayor', columna: 'pasajeros_totales', frase: 'x' }), formatoDelArchivo: 'XLSX' }),
      { cifra: '68.167', unidad: 'pasajeros', detalle: 'en julio de 2025' });
    assert.deepEqual(destacadoDe({ tabla: PASAJEROS, ficha, plan: plan({ operacion: 'menor', columna: 'pasajeros_totales', frase: 'x' }), formatoDelArchivo: 'XLSX' }),
      { cifra: '41.250', unidad: 'pasajeros', detalle: 'en noviembre de 2024' });
  });

  it('por categoría: el total, la unidad de la operación y «en N grupos por <columna>»', () => {
    assert.deepEqual(destacadoDe({ tabla: PARADAS, ficha: FICHA_DE_PARADAS, plan: plan({ agrupar_por: 'barrio', frase: 'x' }), formatoDelArchivo: 'XLSX' }),
      { cifra: '137', unidad: 'paradas', detalle: 'en 12 grupos por barrio, en todo el archivo' });
    // Con un solo grupo de la columna que se filtra siempre, el total vale (y va en singular)
    assert.deepEqual(destacadoDe({ tabla: ELECCIONES, ficha: FICHA_DE_ELECCIONES, formatoDelArchivo: 'CSV',
      plan: plan({ agrupar_por: 'cargo', filtros: [{ columna: 'cargo', valores: ['Intendente'] }], frase: 'x' }) }),
    { cifra: '3', unidad: 'filas', detalle: 'en 1 grupo por cargo' });
  });

  it('ninguna fila, falta el filtro o para revisar: sin destacado', () => {
    assert.equal(destacadoDe({ tabla: PASAJEROS, ficha: fichaDePasajeros(), formatoDelArchivo: 'XLSX',
      plan: plan({ operacion: 'sumar', columna: 'pasajeros_totales', fecha: { anio: 2030, mes: null }, frase: 'x' }) }), null);
    // Falta el filtro y para revisar no tienen cuenta: tampoco destacado
    assert.equal(destacadoDe({ tabla: ELECCIONES, ficha: FICHA_DE_ELECCIONES, plan: plan({ operacion: 'mayor', columna: 'votos', frase: 'x' }), formatoDelArchivo: 'CSV' }),
      undefined);
    const sinFormato = plan({ operacion: 'sumar', columna: 'monto', frase: 'x' });
    const paraRevisar = calcularCuenta({ tabla: COBROS, ficha: fichaDeCobros(null), plan: sinFormato, formatoDelArchivo: 'CSV' });
    assert.equal(paraRevisar.tipo, 'para_revisar');
    assert.equal(armarCuenta({ resultado: paraRevisar, plan: sinFormato, ficha: fichaDeCobros(null), recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '' }).cuenta, null);
  });

  it('repartida por una columna «Se filtra siempre» con más de un valor: sin total y sin destacado, solo la tabla (Ruling 21)', () => {
    // La ficha dice que los votos de Intendente y de Concejal no se juntan: 2.100 + 2.270 no es un total
    const forzada = plan({ operacion: 'sumar', columna: 'votos', frase: 'x' });
    const resultado = calcularCuenta({ tabla: ELECCIONES, ficha: FICHA_DE_ELECCIONES, plan: forzada, formatoDelArchivo: 'CSV' });
    assert.deepEqual([resultado.tipo, resultado.total], ['grupos', null]);
    const respuesta = armarCuenta({ resultado, plan: forzada, ficha: FICHA_DE_ELECCIONES, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '' });
    assert.equal(respuesta.cuenta.destacado, null);
    assert.deepEqual(respuesta.cuenta.grupos.filas, [{ nombre: 'Concejal', valor: '2.270' }, { nombre: 'Intendente', valor: '2.100' }]);
    // Pedida por el modelo (agrupar_por en esa columna), lo mismo
    const pedida = plan({ agrupar_por: 'cargo', frase: 'x' });
    assert.equal(calcularCuenta({ tabla: ELECCIONES, ficha: FICHA_DE_ELECCIONES, plan: pedida, formatoDelArchivo: 'CSV' }).total, null);
    assert.equal(destacadoDe({ tabla: ELECCIONES, ficha: FICHA_DE_ELECCIONES, plan: pedida, formatoDelArchivo: 'CSV' }), null);
  });

  it('con más de 10 valores de una columna «Se filtra siempre», el resto tampoco suma', () => {
    const cargos = Array.from({ length: 12 }, (_, i) => [`Cargo ${i + 1}`, 'Lista A', String(100 + i)]);
    const tabla = csv(['cargo', 'lista', 'votos'], cargos);
    const ficha = fichaDe(tabla, FICHA_DE_ELECCIONES.tablas);
    const resultado = calcularCuenta({ tabla, ficha, plan: plan({ operacion: 'sumar', columna: 'votos', frase: 'x' }), formatoDelArchivo: 'CSV' });
    assert.deepEqual([resultado.total, resultado.resto], [null, { cantidad: 2, valor: null }]);
    // El renglón del resto, sin valor: «Y 2 más.»
    const respuesta = armarCuenta({ resultado, plan: plan({ operacion: 'sumar', columna: 'votos', frase: 'x' }), ficha, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '' });
    assert.deepEqual(respuesta.cuenta.resto, { cantidad: '2', valor: null, texto: 'Y 2 más.' });
  });

  it('el total de contar distintos por categoría son los distintos de todas las filas, «sin repetir»', () => {
    // Líneas por barrio: 2, 2 y 1; la misma línea pasa por varios barrios: en total son 3, no 5
    const tabla = csv(['barrio', 'linea'], [['Centro', 'L1'], ['Centro', 'L2'], ['Norte', 'L1'], ['Norte', 'L3'], ['Sur', 'L2']]);
    const ficha = fichaDe(tabla, [tablaDeFicha([0], [col('barrio', 'categoria'), col('linea', 'categoria')], {
      se_cuenta: { tipo: 'distintos', columna: 'linea', una: 'una línea', varias: 'líneas', origen: null }
    })]);
    const porBarrio = plan({ agrupar_por: 'barrio', frase: 'x' });
    const resultado = calcularCuenta({ tabla, ficha, plan: porBarrio, formatoDelArchivo: 'CSV' });
    assert.deepEqual(resultado.grupos.map(({ valor }) => valor), [2, 2, 1]);
    assert.equal(resultado.total, 3);
    assert.deepEqual(destacadoDe({ tabla, ficha, plan: porBarrio, formatoDelArchivo: 'CSV' }),
      { cifra: '3', unidad: 'líneas', detalle: 'sin repetir, en 3 grupos por barrio, en todo el archivo' });
  });

  it('el total de promediar por categoría es el promedio de todas las filas, nunca el de los promedios', () => {
    // Promedios por barrio 15, 35 y 50 (el de los promedios daría 33,33); el de todas las filas es 30
    const tabla = csv(['barrio', 'edad'], [['Centro', '10'], ['Centro', '20'], ['Norte', '30'], ['Norte', '40'], ['Sur', '50']]);
    const ficha = fichaDe(tabla, [tablaDeFicha([0], [col('barrio', 'categoria'), num('edad', { formato: 'punto', unidad: 'años' })])]);
    const promediar = plan({ operacion: 'promediar', columna: 'edad', agrupar_por: 'barrio', frase: 'x' });
    const resultado = calcularCuenta({ tabla, ficha, plan: promediar, formatoDelArchivo: 'CSV' });
    assert.deepEqual(resultado.grupos.map(({ valor }) => valor), [50, 35, 15]);
    assert.equal(resultado.total, 30);
    assert.deepEqual(destacadoDe({ tabla, ficha, plan: promediar, formatoDelArchivo: 'CSV' }),
      { cifra: '30', unidad: 'años', detalle: 'en 3 grupos por barrio, en todo el archivo' });
  });

  it('con 1, el singular sin el artículo «un» o «una»; «uno» no es un artículo', () => {
    const tabla = csv(['zona'], [['Norte']]);
    const conUno = fichaDe(tabla, [tablaDeFicha([0], [col('zona', 'categoria')], {
      se_cuenta: { tipo: 'filas', columna: null, una: 'uno de los registros', varias: 'registros', origen: null }
    })]);
    assert.equal(destacadoDe({ tabla, ficha: conUno, plan: plan({ frase: 'x' }), formatoDelArchivo: 'CSV' }).unidad, 'uno de los registros');
    const conUn = fichaDe(tabla, [tablaDeFicha([0], [col('zona', 'categoria')], {
      se_cuenta: { tipo: 'filas', columna: null, una: 'un registro', varias: 'registros', origen: null }
    })]);
    assert.equal(destacadoDe({ tabla, ficha: conUn, plan: plan({ frase: 'x' }), formatoDelArchivo: 'CSV' }).unidad, 'registro');
  });

  it('los textos van tal cual, sin escapar (lo escapa el panel), y no traen nada del modelo', () => {
    const conMarcas = conHojas('hoja', ['nombre', 'valor'], [{ nombre: 'datos', filas: [['<b>Fila & uno</b>', '10'], ['Otra', '5']] }]);
    const ficha = fichaDe(conMarcas, [tablaDeFicha([0], [col('nombre', 'texto'), num('valor', { unidad: '<i>unidades</i>' })], { columna_nombre: 'nombre' })]);
    const mayor = plan({ operacion: 'mayor', columna: 'valor', frase: 'El mayor es {fila} <script>.' });
    assert.deepEqual(destacadoDe({ tabla: conMarcas, ficha, plan: mayor, formatoDelArchivo: 'XLSX' }),
      { cifra: '10', unidad: '<i>unidades</i>', detalle: 'en <b>Fila & uno</b>' });
    // Un valor de un filtro va como figura en el archivo («5u»), no como lo escribió el modelo («5U») (A4)
    const conFiltro = plan({ filtros: [{ columna: 'linea', valores: ['5U'] }], frase: 'x' });
    assert.deepEqual(destacadoDe({ tabla: COLECTIVOS, ficha: fichaDeColectivos(POR_RECORRIDO), plan: conFiltro, formatoDelArchivo: 'GEOJSON' }),
      { cifra: '2', unidad: 'recorridos', detalle: '5u' });
  });

  it('lenguaje neutro y «del»', () => {
    const destacados = [
      destacadoDe({ tabla: PLANTEL, ficha: FICHA_DEL_PLANTEL, plan: plan({ operacion: 'sumar', columna: 'cantidad_agentes', frase: 'x' }), formatoDelArchivo: 'XLSX' }),
      destacadoDe({ tabla: REFUGIOS, ficha: FICHA_DE_REFUGIOS, formatoDelArchivo: 'CSV',
        plan: plan({ operacion: 'porcentaje', porcentaje_de: { columna: 'refugio', valores: ['Si'] }, frase: 'x' }) })
    ];
    for (const { detalle } of destacados) assert.doesNotMatch(detalle, NEUTRO);
  });
});

describe('calcularCuenta: dos o más valores de una columna «Se filtra siempre» (Ruling 22)', () => {
  // Tres cargos inventados; los votos de cargos distintos no se juntan
  const CARGOS = csv(['cargo', 'lista', 'votos'], [
    ['Cargo 1', 'Lista A', '100'], ['Cargo 1', 'Lista B', '50'], ['Cargo 2', 'Lista A', '70'], ['Cargo 2', 'Lista B', '31'],
    ['Cargo 3', 'Lista A', '500']
  ]);
  const ficha = fichaDe(CARGOS, FICHA_DE_ELECCIONES.tablas);
  const calcular = (cambios) => calcularCuenta({ tabla: CARGOS, ficha, plan: plan({ frase: 'x', ...cambios }), formatoDelArchivo: 'CSV' });
  const dosCargos = [{ columna: 'cargo', valores: ['Cargo 1', 'cargo 2'] }];

  it('sumar con dos cargos va por cada uno de esos, sin total ni destacado (no 251 votos)', () => {
    const resultado = calcular({ operacion: 'sumar', columna: 'votos', filtros: dosCargos });
    assert.deepEqual([resultado.tipo, resultado.columna, resultado.total, resultado.grupos],
      ['grupos', 'cargo', null, [{ nombre: 'Cargo 1', valor: 150 }, { nombre: 'Cargo 2', valor: 101 }]]);
    const elPlan = plan({ operacion: 'sumar', columna: 'votos', filtros: dosCargos, frase: 'Hubo {resultado}.' });
    const respuesta = armarCuenta({ resultado, plan: elPlan, ficha, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Cuántos votos hubo?' });
    assert.deepEqual([respuesta.texto, respuesta.redactadoPorIa, respuesta.cuenta.destacado],
      ['La suma de votos por cargo, de mayor a menor:', false, null]);
    // «Cómo lo calculé» no dice que la pregunta no nombró el cargo: nombró dos, que no se juntan
    assert.deepEqual(respuesta.cuenta.como.slice(1, 3), [
      { rotulo: 'Cuenta', texto: 'Sumé votos por cargo (cargo se filtra siempre: esos valores no se juntan)' },
      { rotulo: 'Filtros', texto: 'cargo: Cargo 1 o cargo 2' }
    ]);
    // Contar, también por cada uno
    assert.deepEqual(calcular({ filtros: dosCargos }).grupos, [{ nombre: 'Cargo 1', valor: 2 }, { nombre: 'Cargo 2', valor: 2 }]);
  });

  it('agrupando por otra columna, o con otra operación, falta el filtro (con los valores de esos cargos)', () => {
    assert.deepEqual(calcular({ operacion: 'sumar', columna: 'votos', agrupar_por: 'lista', filtros: dosCargos }),
      { tipo: 'falta_filtro', columna: 'cargo', valores: ['Cargo 1', 'Cargo 2'] });
    assert.equal(calcular({ operacion: 'mayor', columna: 'votos', filtros: dosCargos }).tipo, 'falta_filtro');
  });

  it('agrupando por esa misma columna, por cada uno de esos y sin total', () => {
    const resultado = calcular({ operacion: 'sumar', columna: 'votos', agrupar_por: 'cargo', filtros: dosCargos });
    assert.deepEqual([resultado.tipo, resultado.total, resultado.grupos.length], ['grupos', null, 2]);
  });

  it('con un solo cargo, como siempre (también escrito de dos formas)', () => {
    const uno = calcular({ operacion: 'sumar', columna: 'votos', filtros: [{ columna: 'cargo', valores: ['Cargo 1'] }] });
    assert.deepEqual([uno.tipo, uno.valor], ['numero', 150]);
    const dosEscrituras = calcular({ operacion: 'sumar', columna: 'votos', filtros: [{ columna: 'cargo', valores: ['Cargo 1', 'CARGO 1'] }] });
    assert.deepEqual([dosEscrituras.tipo, dosEscrituras.valor], ['numero', 150]);
    const porLista = calcular({ operacion: 'sumar', columna: 'votos', agrupar_por: 'lista', filtros: [{ columna: 'cargo', valores: ['Cargo 1'] }] });
    assert.deepEqual([porLista.tipo, porLista.total], ['grupos', 150]);
  });

  it('el porcentaje con dos valores de esa columna también pide el filtro; con uno, sale', () => {
    assert.equal(calcular({ operacion: 'porcentaje', porcentaje_de: { columna: 'cargo', valores: ['Cargo 1', 'Cargo 2'] } }).tipo, 'falta_filtro');
    assert.equal(calcular({ operacion: 'porcentaje', porcentaje_de: { columna: 'cargo', valores: ['Cargo 1'] } }).tipo, 'numero');
  });
});

describe('armarCuenta: lo que el modelo no sabe no sale en su frase (Ruling 25)', () => {
  // Los pasajeros de cada barrio por año, sin meses: la fecha de la tabla es la columna del año
  const VIAJES = csv(['anio', 'barrio', 'pasajeros'], [
    ['2024', 'Barrio Inventado', '900'], ['2024', 'Barrio Ñandú', '100'],
    ['2025', 'Barrio Inventado', '700'], ['2025', 'Barrio Ñandú', '300'], ['2025', 'Barrio Ficticio', '200'], ['2025', 'Concentro', '50']
  ]);
  const FICHA_DE_VIAJES = fichaDe(VIAJES, [tablaDeFicha([0], [col('anio', 'codigo'), col('barrio', 'categoria'), num('pasajeros', { formato: 'punto', unidad: 'pasajeros' })], {
    fecha: { tipo: 'anio_mes', anio: 'anio', mes: null }
  })]);
  const armarViajes = (cambios, pregunta = '¿Cuál fue el barrio con más pasajeros en 2025?') => {
    const elPlan = plan({ operacion: 'sumar', columna: 'pasajeros', agrupar_por: 'barrio', fecha: { anio: 2025, mes: null }, ...cambios });
    const resultado = calcularCuenta({ tabla: VIAJES, ficha: FICHA_DE_VIAJES, plan: elPlan, formatoDelArchivo: 'CSV' });
    return armarCuenta({ resultado, plan: elPlan, ficha: FICHA_DE_VIAJES, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta });
  };

  it('por categoría, la frase que nombra un grupo (el que tiene más, sin saber el resultado) va con la del código', () => {
    const nombra = armarViajes({ frase: 'El barrio con más pasajeros en 2025 fue Barrio Inventado; estos son todos:' });
    assert.deepEqual([nombra.texto, nombra.redactadoPorIa], ['La suma de pasajeros por barrio en 2025, de mayor a menor:', false]);
    // Sin tildes ni mayúsculas, y con la ñ
    const conEnie = armarViajes({ frase: 'En 2025 el primero fue barrio nandu; estos son todos:' });
    assert.equal(conEnie.redactadoPorIa, false);
    // Sin nombrar ninguno, la del modelo; una palabra que contiene el nombre de un grupo no lo nombra
    const sinNombre = armarViajes({ frase: 'Estos son los pasajeros de cada barrio en 2025, de mayor a menor:' });
    assert.deepEqual([sinNombre.texto, sinNombre.redactadoPorIa], ['Estos son los pasajeros de cada barrio en 2025, de mayor a menor:', true]);
    assert.equal(armarViajes({ frase: 'Se concentraron así en 2025, de mayor a menor:' }).redactadoPorIa, true);
  });

  it('un grupo fuera de los 10 que se muestran también cuenta: se miran todos (Ruling 26)', () => {
    // 15 barrios: el más frecuente (20 filas) es el de menor suma, el último, y no está entre los 10 de la tabla
    const filas = [];
    for (let i = 0; i < 15; i++) {
      const barrio = `Barrio ${String.fromCharCode(65 + i).repeat(2)}`;
      for (let k = 0; k < (i === 14 ? 20 : 1); k++) filas.push([barrio, i === 14 ? '1' : String(100 + i)]);
    }
    const tabla = csv(['barrio', 'pasajeros'], filas);
    const ficha = fichaDe(tabla, [tablaDeFicha([0], [col('barrio', 'categoria'), num('pasajeros', { formato: 'punto' })])]);
    const elPlan = plan({ operacion: 'sumar', columna: 'pasajeros', agrupar_por: 'barrio', frase: 'El barrio con más pasajeros fue Barrio OO; estos son los demás:' });
    const resultado = calcularCuenta({ tabla, ficha, plan: elPlan, formatoDelArchivo: 'CSV' });
    assert.equal(resultado.grupos.length, 10);
    assert.ok(!resultado.grupos.some(({ nombre }) => nombre === 'Barrio OO'));
    assert.equal(resultado.todos_los_grupos.length, 15);
    assert.ok(resultado.todos_los_grupos.includes('barrio oo'));
    const respuesta = armarCuenta({ resultado, plan: elPlan, ficha, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Qué barrio tiene más pasajeros?' });
    assert.deepEqual([respuesta.texto, respuesta.redactadoPorIa], ['La suma de pasajeros por barrio, de mayor a menor (los 10 con más):', false]);
  });

  it('con dos o más grupos, ninguno se nombra, aunque sea el valor de un filtro: una comparación la hace el código (Ruling 26)', () => {
    const compara = armarViajes({
      filtros: [{ columna: 'barrio', valores: ['Barrio Inventado', 'Barrio Ñandú'] }],
      frase: 'En 2025, Barrio Inventado tuvo más pasajeros que Barrio Ñandú:'
    }, '¿Dónde viajaron más en 2025, en Barrio Inventado o en Barrio Ñandú?');
    assert.deepEqual([compara.texto, compara.redactadoPorIa], ['La suma de pasajeros por barrio en 2025, de mayor a menor:', false]);
    assert.deepEqual(compara.cuenta.grupos.filas.map(({ nombre }) => nombre), ['Barrio Inventado', 'Barrio Ñandú']);
    // Sin nombrarlos, la del modelo
    const sinNombrar = armarViajes({
      filtros: [{ columna: 'barrio', valores: ['Barrio Inventado', 'Barrio Ñandú'] }], frase: 'Estos son los pasajeros de esos dos barrios en 2025:'
    }, '¿Dónde viajaron más en 2025, en Barrio Inventado o en Barrio Ñandú?');
    assert.equal(sinNombrar.redactadoPorIa, true);
  });

  it('los grupos de una letra y los que son palabras comunes no se buscan en la frase (Ruling 26)', () => {
    const licencias = csv(['categoria', 'cantidad'], [['A', '10'], ['B', '30'], ['C', '5']]);
    const fichaDeLicencias = fichaDe(licencias, [tablaDeFicha([0], [col('categoria', 'categoria'), num('cantidad', { formato: 'punto' })])]);
    const porCategoria = plan({ operacion: 'sumar', columna: 'cantidad', agrupar_por: 'categoria', frase: 'Estas son las licencias por categoría, de mayor a menor:' });
    const deLicencias = armarCuenta({
      resultado: calcularCuenta({ tabla: licencias, ficha: fichaDeLicencias, plan: porCategoria, formatoDelArchivo: 'CSV' }),
      plan: porCategoria, ficha: fichaDeLicencias, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Licencias por categoría?'
    });
    assert.deepEqual([deLicencias.texto, deLicencias.redactadoPorIa], ['Estas son las licencias por categoría, de mayor a menor:', true]);
    const zonas = csv(['zona', 'pasajeros'], [['Norte', '1'], ['Sur', '2'], ['Este', '3']]);
    const fichaDeZonas = fichaDe(zonas, [tablaDeFicha([0], [col('zona', 'categoria'), num('pasajeros', { formato: 'punto' })])]);
    const porZona = (frase) => {
      const elPlan = plan({ operacion: 'sumar', columna: 'pasajeros', agrupar_por: 'zona', frase });
      return armarCuenta({
        resultado: calcularCuenta({ tabla: zonas, ficha: fichaDeZonas, plan: elPlan, formatoDelArchivo: 'CSV' }),
        plan: elPlan, ficha: fichaDeZonas, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Pasajeros por zona?'
      }).redactadoPorIa;
    };
    assert.equal(porZona('Estos son los pasajeros de cada zona en este período, de mayor a menor:'), true);
    assert.equal(porZona('La zona Norte tuvo menos pasajeros; estas son todas:'), false, 'Norte no es una palabra común');
  });

  it('con un solo grupo, el valor encontrado de un filtro de dos o más valores no se nombra (Ruling 27)', () => {
    // El caso E3 de la revisión: Barrio Kilómetro Inventado no está en las filas, y la frase compara con él
    const compara = armarViajes({
      filtros: [{ columna: 'barrio', valores: ['Barrio Inventado', 'Barrio Kilómetro Inventado'] }],
      frase: 'En 2025, Barrio Inventado tuvo más pasajeros que Barrio Kilómetro Inventado:'
    }, '¿Dónde viajaron más en 2025, en Barrio Inventado o en Barrio Kilómetro Inventado?');
    assert.deepEqual(compara.cuenta.grupos.filas.map(({ nombre }) => nombre), ['Barrio Inventado']);
    assert.deepEqual([compara.texto, compara.redactadoPorIa], ['La suma de pasajeros por barrio en 2025, de mayor a menor:', false]);
  });

  it('por categoría, el grupo que es el valor de un filtro sí se nombra', () => {
    const conFiltro = armarViajes({
      filtros: [{ columna: 'barrio', valores: ['Barrio Inventado'] }], frase: 'En 2025, en Barrio Inventado, los pasajeros fueron estos:'
    }, '¿Cuántos pasajeros hubo en Barrio Inventado en 2025?');
    assert.deepEqual([conFiltro.texto, conFiltro.redactadoPorIa], ['En 2025, en Barrio Inventado, los pasajeros fueron estos:', true]);
  });

  it('una tabla sin meses: la frase del modelo que nombra un mes va con la del código, y la cuenta es del año', () => {
    const elPlan = plan({ operacion: 'sumar', columna: 'pasajeros', fecha: { anio: 2024, mes: null }, frase: 'En marzo de 2024 viajaron {resultado}.' });
    const resultado = calcularCuenta({ tabla: VIAJES, ficha: FICHA_DE_VIAJES, plan: elPlan, formatoDelArchivo: 'CSV' });
    const respuesta = armarCuenta({ resultado, plan: elPlan, ficha: FICHA_DE_VIAJES, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Cuántos viajaron en marzo de 2024?' });
    assert.deepEqual([respuesta.texto, respuesta.redactadoPorIa], ['La suma de pasajeros en 2024 da 1.000 pasajeros.', false]);
    const delAnio = armarCuenta({ resultado, plan: { ...elPlan, frase: 'En todo 2024 viajaron {resultado}.' }, ficha: FICHA_DE_VIAJES, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Cuántos viajaron en marzo de 2024?' });
    assert.deepEqual([delAnio.texto, delAnio.redactadoPorIa], ['En todo 2024 viajaron 1.000 pasajeros.', true]);
  });
});

describe('armarCuenta: la frase del código nombra el período del plan (Ruling 26)', () => {
  const ficha = fichaDePasajeros();
  const armar = (cambios) => {
    const elPlan = plan({ operacion: 'sumar', columna: 'pasajeros_totales', frase: 'Hay 999.999 pasajeros.', ...cambios });
    const resultado = calcularCuenta({ tabla: PASAJEROS, ficha, plan: elPlan, formatoDelArchivo: 'XLSX' });
    return armarCuenta({ resultado, plan: elPlan, ficha, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Cuántos pasajeros?' });
  };

  it('el año, el mes y el año, o nada sin fecha en el plan', () => {
    const de2025 = armar({ fecha: { anio: 2025, mes: null } });
    assert.deepEqual([de2025.texto, de2025.redactadoPorIa], ['La suma de pasajeros_totales en 2025 da 603.182 pasajeros.', false]);
    assert.equal(armar({ fecha: { anio: 2025, mes: 3 } }).texto, 'La suma de pasajeros_totales en marzo de 2025 da 47.250 pasajeros.');
    // 93.560 de 2024, 603.182 de 2025 y 103.300 de 2026
    assert.equal(armar({ fecha: null }).texto, 'La suma de pasajeros_totales da 800.042 pasajeros.');
    assert.equal(armar({ operacion: 'contar', columna: null, fecha: { anio: 2025, mes: null } }).texto, 'Son 12 meses en 2025.');
    assert.equal(armar({ operacion: 'mayor', fecha: { anio: 2025, mes: null } }).texto,
      'El mayor valor de pasajeros_totales en 2025 es 68.167 pasajeros, en julio de 2025.');
    assert.equal(armar({ operacion: 'promediar', fecha: { anio: 2026, mes: null } }).texto,
      'El promedio de pasajeros_totales en 2026 da 51.650 pasajeros.');
  });
});

describe('armarCuenta: «hoy» solo con un corte de fecha (Ruling 27)', () => {
  const armarPasajeros = (frase) => {
    const ficha = fichaDePasajeros();
    const elPlan = plan({ operacion: 'sumar', columna: 'pasajeros_totales', frase });
    const resultado = calcularCuenta({ tabla: PASAJEROS, ficha, plan: elPlan, formatoDelArchivo: 'XLSX' });
    return armarCuenta({ resultado, plan: elPlan, ficha, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Cuántos pasajeros viajan?' });
  };

  it('en una serie que se suma, la cuenta es de todas las fechas: «actualmente» y los parecidos van con la frase del código', () => {
    const actualmente = armarPasajeros('Actualmente viajan {resultado}.');
    assert.deepEqual([actualmente.texto, actualmente.redactadoPorIa], ['La suma de pasajeros_totales da 800.042 pasajeros.', false]);
    for (const frase of ['Hoy viajan {resultado}.', 'AHORA viajan {resultado}.', 'En la actualidad viajan {resultado}.']) {
      assert.equal(armarPasajeros(frase).redactadoPorIa, false, frase);
    }
    // Palabras enteras: «ahorro» no es «ahora»
    assert.equal(armarPasajeros('El ahorro de viajes da {resultado}.').redactadoPorIa, true);
    assert.equal(armarPasajeros('En total viajaron {resultado}.').redactadoPorIa, true);
  });

  it('con un corte de fecha (lo que no se suma entre fechas), «hoy» sale en la frase del modelo, que nombra la fecha', () => {
    const elPlan = plan({ operacion: 'sumar', columna: 'cantidad_agentes', frase: 'Hoy hay {resultado}, según el corte del {fecha}.' });
    const resultado = calcularCuenta({ tabla: PLANTEL, ficha: FICHA_DEL_PLANTEL, plan: elPlan, formatoDelArchivo: 'XLSX' });
    assert.equal(typeof resultado.fecha, 'string');
    const respuesta = armarCuenta({ resultado, plan: elPlan, ficha: FICHA_DEL_PLANTEL, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta: '¿Cuántos agentes hay hoy?' });
    assert.equal(respuesta.redactadoPorIa, true);
    assert.equal(respuesta.texto, `Hoy hay ${respuesta.cuenta.resultado}, según el corte del ${resultado.fecha}.`);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// La revisión final (decisiones A1 a A6 del usuario y Rulings 39 a 46). Tablas y cifras inventadas

// Las castraciones de cada mes por especie y sexo (un XLSX): cada fila es un registro mensual, y la cantidad se suma
const CASTRACIONES = conHojas('hoja', ['anio', 'mes', 'especie', 'sexo', 'cantidad_castraciones'], [{
  nombre: 'castraciones',
  filas: [
    ['2024', '12', 'Felino', 'Hembra', '40'], ['2024', '12', 'Canino', 'Macho', '35'],
    ['2025', '1', 'Felino', 'Hembra', '60'], ['2025', '1', 'Felino', 'Macho', '45'], ['2025', '1', 'Canino', 'Hembra', '50'],
    ['2025', '2', 'Felino', 'Hembra', '70'],
    ['2025', '3', 'Felino', 'Hembra', '90'], ['2025', '3', 'Felino', 'Macho', '81'], ['2025', '3', 'Canino', 'Hembra', '55']
  ]
}]);
const POR_REGISTRO = Object.freeze({ una: 'un registro mensual', varias: 'registros mensuales', origen: null });
const FICHA_DE_CASTRACIONES = fichaDe(CASTRACIONES, [tablaDeFicha([0], [
  col('anio', 'codigo'), col('mes', 'codigo'), col('especie', 'categoria'), col('sexo', 'categoria'),
  num('cantidad_castraciones', { unidad: 'castraciones' })
], {
  cada_fila: { ...POR_REGISTRO }, se_cuenta: { tipo: 'filas', columna: null, ...POR_REGISTRO }, fecha: { tipo: 'anio_mes', anio: 'anio', mes: 'mes' }
})]);

// Seis paradas con el barrio escrito de varias formas: «Km. 3» con punto, «Km 8» y «km 8»
const PARADAS_KM = csv(['parada', 'barrio', 'refugio'], [
  ['P1', 'Centro', 'Si'], ['P2', 'CENTRO', 'No'], ['P3', 'Centro', 'Si'], ['P4', 'Km. 3', 'Si'], ['P5', 'Km 8', 'No'], ['P6', 'km 8', 'Si']
]);
const UNA_PARADA = Object.freeze({ una: 'una parada', varias: 'paradas', origen: null });
const FICHA_DE_PARADAS_KM = fichaDe(PARADAS_KM, [tablaDeFicha([0], [col('parada', 'texto'), col('barrio', 'categoria'), col('refugio', 'categoria')], {
  cada_fila: { ...UNA_PARADA }, se_cuenta: { tipo: 'filas', columna: null, ...UNA_PARADA }
})]);

const cuentaDe = ({ tabla, ficha, plan: elPlan, formatoDelArchivo = 'CSV', pregunta = '', paraPlantear }) => armarCuenta({
  resultado: calcularCuenta({ tabla, ficha, plan: elPlan, formatoDelArchivo }),
  plan: elPlan, ficha, recurso: RECURSO, revisadaAt: '2026-11-29', pregunta, paraPlantear
});
const renglon = (respuesta, rotulo) => respuesta.cuenta.como.find((r) => r.rotulo === rotulo)?.texto;

describe('validarPlan: lo que mide una columna se suma, no se cuenta (A1)', () => {
  const contarDe2025 = plan({ fecha: { anio: 2025, mes: null }, frase: 'En 2025 se hicieron {resultado}.' });
  const sumarDe2025 = plan({ operacion: 'sumar', columna: 'cantidad_castraciones', fecha: { anio: 2025, mes: null }, frase: 'En 2025 se hicieron {resultado}.' });
  const opciones = (pregunta) => ({ columnaFija: columnaFijaDe(CASTRACIONES), pregunta });

  it('«¿Cuántas castraciones…?» con contar: la pregunta nombra la unidad de un Número que se suma y no lo que se cuenta, el plan no sirve', () => {
    assert.deepEqual(validarPlan(contarDe2025, FICHA_DE_CASTRACIONES, opciones('¿Cuántas castraciones se hicieron en 2025?')), { ok: false });
    // En singular, sin tildes ni mayúsculas, y también por categoría
    assert.equal(validarPlan(contarDe2025, FICHA_DE_CASTRACIONES, opciones('¿hubo alguna CASTRACION en 2025?')).ok, false);
    assert.equal(validarPlan({ ...contarDe2025, agrupar_por: 'especie', frase: 'Estas son:' }, FICHA_DE_CASTRACIONES,
      opciones('¿Cuántas castraciones hubo por especie en 2025?')).ok, false);
  });

  it('la misma pregunta con «sumar cantidad_castraciones» vale, y la cuenta da la suma', () => {
    const sumado = validarPlan(sumarDe2025, FICHA_DE_CASTRACIONES, opciones('¿Cuántas castraciones se hicieron en 2025?'));
    assert.equal(sumado.ok, true);
    assert.equal(calcularCuenta({ tabla: CASTRACIONES, ficha: FICHA_DE_CASTRACIONES, plan: sumado.plan, formatoDelArchivo: 'XLSX' }).valor, 451);
  });

  it('contar vale si la pregunta nombra lo que se cuenta o cada fila, si no nombra ninguna unidad, o sin la pregunta', () => {
    // «¿Cuántos meses tuvieron más de…?» nombra «meses», que es lo que se cuenta
    assert.equal(validarPlan(plan({ frase: 'Son {resultado}.' }), fichaDePasajeros(),
      { columnaFija: columnaFijaDe(PASAJEROS), pregunta: '¿Cuántos meses tuvieron más de 50.000 pasajeros?' }).ok, true);
    assert.equal(validarPlan(contarDe2025, FICHA_DE_CASTRACIONES, opciones('¿Cuántos registros mensuales de castraciones hay en 2025?')).ok, true);
    assert.equal(validarPlan(contarDe2025, FICHA_DE_CASTRACIONES, opciones('¿Cuántos datos hay de 2025?')).ok, true);
    assert.equal(validarPlan(contarDe2025, FICHA_DE_CASTRACIONES, { columnaFija: columnaFijaDe(CASTRACIONES) }).ok, true);
    // Palabras enteras: «castradores» no es «castraciones»
    assert.equal(validarPlan(contarDe2025, FICHA_DE_CASTRACIONES, opciones('¿Cuántos castradores hubo en 2025?')).ok, true);
  });

  it('alcanza con la primera palabra, sin artículo, de lo que se cuenta o de cada fila (re-revisión, menor 3)', () => {
    const obras = csv(['obra', 'metros'], [['Obra Inventada 1', '120'], ['Obra Inventada 2', '80']]);
    const POR_OBRA = { una: 'una obra de pavimento', varias: 'obras de pavimento', origen: null };
    const ficha = fichaDe(obras, [tablaDeFicha([0], [col('obra', 'texto'), num('metros', { unidad: 'metros', formato: 'punto' })], {
      cada_fila: { ...POR_OBRA }, se_cuenta: { tipo: 'filas', columna: null, ...POR_OBRA }
    })]);
    assert.equal(validarPlan(plan(), ficha, { pregunta: '¿Cuántas obras hay de más de 100 metros?' }).ok, true);
    assert.equal(validarPlan(plan(), ficha, { pregunta: '¿Cuántas OBRA hay de más de 100 metros?' }).ok, true);
    assert.equal(validarPlan(plan(), ficha, { pregunta: '¿Cuántos metros hay?' }).ok, false);
    // El artículo del nombre no cuenta: «las paradas» se nombra con «paradas»
    const conArticulo = fichaDe(obras, [tablaDeFicha([0], [col('obra', 'texto'), num('metros', { unidad: 'metros', formato: 'punto' })], {
      se_cuenta: { tipo: 'filas', columna: null, una: 'la obra', varias: 'las obras', origen: null }
    })]);
    assert.equal(validarPlan(plan(), conArticulo, { pregunta: '¿Cuántas obras de 100 metros hay?' }).ok, true);
    assert.equal(validarPlan(plan(), conArticulo, { pregunta: '¿Cuántas las de 100 metros hay?' }).ok, false);
  });

  it('las unidades de una o dos letras no se miran: «m» no es «mes» (re-revisión, menor 4)', () => {
    const tramos = csv(['tramo', 'largo'], [['Tramo Inventado 1', '120'], ['Tramo Inventado 2', '80']]);
    const ficha = fichaDe(tramos, [tablaDeFicha([0], [col('tramo', 'texto'), num('largo', { unidad: 'm', formato: 'punto' })], {
      se_cuenta: { tipo: 'filas', columna: null, una: 'una calle', varias: 'calles', origen: null }
    })]);
    assert.equal(validarPlan(plan(), ficha, { pregunta: '¿Cuántos se hicieron en el mes de marzo?' }).ok, true);
    assert.equal(validarPlan(plan(), ficha, { pregunta: '¿Cuántos m se hicieron?' }).ok, true);
  });

  it('solo cuentan las unidades de los Números que se suman («Sí» o «No: es un valor de cada fecha»), no las de un promedio', () => {
    const tabla = csv(['zona', 'ocupacion'], [['Norte', '40'], ['Sur', '60']]);
    const ficha = fichaDe(tabla, [tablaDeFicha([0], [col('zona', 'categoria'), num('ocupacion', { se_suma: 'no_promedio', unidad: 'puntos', formato: 'punto' })])]);
    assert.equal(validarPlan(plan(), ficha, { pregunta: '¿Cuántos puntos hay?' }).ok, true);
    const delPlantel = validarPlan(plan(), FICHA_DEL_PLANTEL, { columnaFija: columnaFijaDe(PLANTEL), pregunta: '¿Cuántos agentes hay?' });
    assert.deepEqual(delPlantel, { ok: false });
  });
});

describe('armarCuenta: el renglón del resto (A2)', () => {
  it('«Y N más, que suman …» con la unidad; con uno solo, «que suma»; sin total, «Y N más.»', () => {
    const porBarrio = plan({ agrupar_por: 'barrio', frase: 'Estos son los barrios con más paradas:' });
    assert.deepEqual(cuentaDe({ tabla: PARADAS, ficha: FICHA_DE_PARADAS, plan: porBarrio, formatoDelArchivo: 'XLSX' }).cuenta.resto,
      { cantidad: '2', valor: '8 paradas', texto: 'Y 2 más, que suman 8 paradas.' });
    // Once barrios: el resto es uno
    const filas = [];
    for (let i = 0; i < 11; i++) for (let k = 0; k < 12 - i; k++) filas.push([`Barrio Inventado ${i + 1}`]);
    const tabla = csv(['barrio'], filas);
    const ficha = fichaDe(tabla, [tablaDeFicha([0], [col('barrio', 'categoria')], { se_cuenta: { tipo: 'filas', columna: null, ...UNA_PARADA } })]);
    assert.deepEqual(cuentaDe({ tabla, ficha, plan: porBarrio }).cuenta.resto, { cantidad: '1', valor: '2 paradas', texto: 'Y 1 más, que suma 2 paradas.' });
  });
});

describe('calcularCuenta y armarCuenta: un mes AAAA-MM de la fila sale en palabras (A3)', () => {
  it('la fila del mayor y del menor, en el hueco {fila}, en la frase del código y en el destacado', () => {
    const ficha = fichaDePasajeros();
    const mayor = plan({ operacion: 'mayor', columna: 'pasajeros_totales', frase: 'El mes con más pasajeros fue {fila}, con {resultado}.' });
    const conFila = cuentaDe({ tabla: PASAJEROS, ficha, plan: mayor, formatoDelArchivo: 'XLSX', pregunta: '¿Qué mes tuvo más pasajeros?' });
    assert.equal(conFila.texto, 'El mes con más pasajeros fue julio de 2025, con 68.167 pasajeros.');
    assert.deepEqual(conFila.cuenta.destacado, { cifra: '68.167', unidad: 'pasajeros', detalle: 'en julio de 2025' });
    const delCodigo = cuentaDe({ tabla: PASAJEROS, ficha, plan: { ...mayor, frase: 'x' }, formatoDelArchivo: 'XLSX' });
    assert.equal(delCodigo.texto, 'El mayor valor de pasajeros_totales es 68.167 pasajeros, en julio de 2025.');
    const menor = calcularCuenta({ tabla: PASAJEROS, ficha, formatoDelArchivo: 'XLSX', plan: plan({ operacion: 'menor', columna: 'pasajeros_totales' }) });
    assert.equal(menor.fila, 'noviembre de 2024');
  });

  it('solo un AAAA-MM exacto: un mes 13, un mes de una cifra o un texto quedan como figuran; un AAAA-MM-DD, dd/mm/aaaa', () => {
    const conNombres = conHojas('hoja', ['periodo', 'viajes'], [{ nombre: 'viajes', filas: [['2025-13', '90'], ['2025-7', '80'], ['Total 2025-07', '70'], ['2025-12-31', '60']] }]);
    const ficha = fichaDe(conNombres, [tablaDeFicha([0], [col('periodo', 'texto'), num('viajes')], { columna_nombre: 'periodo' })]);
    const nombreDe = (operacion, filtro) => calcularCuenta({ tabla: conNombres, ficha, formatoDelArchivo: 'XLSX',
      plan: plan({ operacion, columna: 'viajes', filtros: filtro ? [{ columna: 'periodo', valores: [filtro] }] : [] }) }).fila;
    assert.equal(nombreDe('mayor'), '2025-13');
    assert.equal(nombreDe('mayor', '2025-7'), '2025-7');
    assert.equal(nombreDe('mayor', 'Total 2025-07'), 'Total 2025-07');
    assert.equal(nombreDe('menor'), '31/12/2025');
  });
});

describe('armarCuenta: el detalle del destacado dice los valores de los filtros (A4) y, sin nada, «en todo el archivo» (A6)', () => {
  const destacado = (datos) => cuentaDe(datos).cuenta.destacado;

  it('los valores encontrados, como figuran en el archivo, antes del período o el corte', () => {
    assert.deepEqual(destacado({ tabla: PLANTEL, ficha: FICHA_DEL_PLANTEL, formatoDelArchivo: 'XLSX',
      plan: plan({ operacion: 'sumar', columna: 'cantidad_agentes', filtros: [{ columna: 'tipo_planta', valores: ['permanente'] }], frase: 'x' }) }),
    { cifra: '1.500', unidad: 'agentes', detalle: 'Permanente, al 30/09/2026' });
    assert.deepEqual(destacado({ tabla: CASTRACIONES, ficha: FICHA_DE_CASTRACIONES, formatoDelArchivo: 'XLSX',
      plan: plan({ operacion: 'sumar', columna: 'cantidad_castraciones', filtros: [{ columna: 'especie', valores: ['felino'] }], fecha: { anio: 2025, mes: 3 }, frase: 'x' }) }),
    { cifra: '171', unidad: 'castraciones', detalle: 'Felino, en marzo de 2025' });
    // El que escribió el modelo («5U») no: el del archivo («5u», el primero de los que más se repiten)
    assert.deepEqual(destacado({ tabla: COLECTIVOS, ficha: fichaDeColectivos(POR_RECORRIDO), formatoDelArchivo: 'GEOJSON',
      plan: plan({ filtros: [{ columna: 'linea', valores: ['5U'] }], frase: 'x' }) }),
    { cifra: '2', unidad: 'recorridos', detalle: '5u' });
  });

  it('dos o más valores de un filtro, con «o»; dos filtros, separados por «, »', () => {
    const salud = csv(['nombre', 'tipo', 'barrio'], [
      ['Uno Inventado', 'Farmacia', 'Centro'], ['Dos Inventado', 'Farmacia', 'Norte'], ['Tres Inventado', 'Droguería', 'Centro'], ['Cuatro Inventado', 'Hospital', 'Centro']
    ]);
    const ficha = fichaDe(salud, [tablaDeFicha([0], [col('nombre', 'texto'), col('tipo', 'categoria'), col('barrio', 'categoria')], {
      se_cuenta: { tipo: 'filas', columna: null, una: 'un establecimiento', varias: 'establecimientos', origen: null }
    })]);
    assert.deepEqual(destacado({ tabla: salud, ficha, plan: plan({ filtros: [{ columna: 'tipo', valores: ['farmacia', 'drogueria'] }], frase: 'x' }) }),
      { cifra: '3', unidad: 'establecimientos', detalle: 'Farmacia o Droguería' });
    assert.deepEqual(destacado({ tabla: salud, ficha, plan: plan({
      filtros: [{ columna: 'tipo', valores: ['Farmacia', 'FARMACIA'] }, { columna: 'barrio', valores: ['centro'] }], frase: 'x'
    }) }), { cifra: '1', unidad: 'establecimiento', detalle: 'Farmacia, Centro' });
  });

  it('no entran el filtro de la columna que agrupa (lo muestran los grupos) ni el del porcentaje (lo dice la frase)', () => {
    assert.deepEqual(destacado({ tabla: PARADAS_KM, ficha: FICHA_DE_PARADAS_KM,
      plan: plan({ agrupar_por: 'barrio', filtros: [{ columna: 'barrio', valores: ['Centro', 'Km 8'] }], frase: 'x' }) }),
    { cifra: '5', unidad: 'paradas', detalle: 'en 2 grupos por barrio' });
    assert.deepEqual(destacado({ tabla: PARADAS_KM, ficha: FICHA_DE_PARADAS_KM, plan: plan({
      operacion: 'porcentaje', filtros: [{ columna: 'barrio', valores: ['centro'] }], porcentaje_de: { columna: 'refugio', valores: ['Si'] }, frase: 'x'
    }) }), { cifra: '66,7 %', unidad: null, detalle: 'Centro, 2 de 3 con dato' });
  });

  it('sin filtros, sin fecha, sin corte y sin una fila que lo nombre: «en todo el archivo», al final', () => {
    assert.deepEqual(destacado({ tabla: PARADAS_KM, ficha: FICHA_DE_PARADAS_KM, plan: plan({ frase: 'x' }) }),
      { cifra: '6', unidad: 'paradas', detalle: 'en todo el archivo' });
    assert.deepEqual(destacado({ tabla: PARADAS_KM, ficha: FICHA_DE_PARADAS_KM, plan: plan({ agrupar_por: 'barrio', frase: 'x' }) }).detalle,
      'en 3 grupos por barrio, en todo el archivo');
    assert.equal(destacado({ tabla: PARADAS_KM, ficha: FICHA_DE_PARADAS_KM,
      plan: plan({ operacion: 'porcentaje', porcentaje_de: { columna: 'refugio', valores: ['Si'] }, frase: 'x' }) }).detalle, '4 de 6 con dato, en todo el archivo');
    assert.equal(destacado({ tabla: COLECTIVOS, ficha: fichaDeColectivos(LINEAS_DE_COLECTIVO), formatoDelArchivo: 'GEOJSON', plan: plan({ frase: 'x' }) }).detalle,
      'en 43 recorridos, en todo el archivo');
    // El mayor sin la columna que nombra la fila
    assert.equal(destacado({ tabla: OCUPACION, ficha: FICHA_DE_OCUPACION, plan: plan({ operacion: 'mayor', columna: 'ocupacion_hotelera', frase: 'x' }) }).detalle,
      'en todo el archivo');
    // Con un filtro, una fecha, un corte o la fila del mayor, no
    assert.equal(destacado({ tabla: PARADAS_KM, ficha: FICHA_DE_PARADAS_KM, plan: plan({ filtros: [{ columna: 'barrio', valores: ['Centro'] }], frase: 'x' }) }).detalle, 'Centro');
    assert.equal(destacado({ tabla: PASAJEROS, ficha: fichaDePasajeros(), formatoDelArchivo: 'XLSX',
      plan: plan({ operacion: 'sumar', columna: 'pasajeros_totales', fecha: { anio: 2025, mes: null }, frase: 'x' }) }).detalle, 'en 2025');
    assert.equal(destacado({ tabla: PLANTEL, ficha: FICHA_DEL_PLANTEL, formatoDelArchivo: 'XLSX',
      plan: plan({ operacion: 'sumar', columna: 'cantidad_agentes', frase: 'x' }) }).detalle, 'al 30/09/2026');
    assert.equal(destacado({ tabla: PASAJEROS, ficha: fichaDePasajeros(), formatoDelArchivo: 'XLSX',
      plan: plan({ operacion: 'mayor', columna: 'pasajeros_totales', frase: 'x' }) }).detalle, 'en julio de 2025');
  });
});

describe('armarCuenta: un filtro de varios valores que coincide a medias (A5)', () => {
  const contarEn = (filtros, frase = 'x') => cuentaDe({ tabla: PARADAS_KM, ficha: FICHA_DE_PARADAS_KM, plan: plan({ filtros, frase }), pregunta: '¿Cuántas paradas hay?' });

  it('la frase del código, el aviso debajo, el destacado con los encontrados y «Filtros» que lo marca', () => {
    const respuesta = contarEn([{ columna: 'barrio', valores: ['Centro', 'Km 3'] }], 'Entre Centro y Km 3 hay {resultado}.');
    assert.deepEqual([respuesta.texto, respuesta.redactadoPorIa], ['Son 3 paradas.', false]);
    assert.equal(respuesta.cuenta.aviso, 'Km 3 no figura en el archivo: la cuenta es solo de Centro.');
    assert.deepEqual(respuesta.cuenta.destacado, { cifra: '3', unidad: 'paradas', detalle: 'Centro' });
    assert.equal(renglon(respuesta, 'Filtros'), 'barrio: Centro o Km 3 (Km 3 no figura en el archivo)');
  });

  it('con varios que no están, «no figuran»; con varios encontrados, «… y …», como figuran en el archivo', () => {
    const dos = contarEn([{ columna: 'barrio', valores: ['Centro', 'Km 3', 'Km 5'] }]);
    assert.equal(dos.cuenta.aviso, 'Km 3 y Km 5 no figuran en el archivo: la cuenta es solo de Centro.');
    assert.equal(renglon(dos, 'Filtros'), 'barrio: Centro, Km 3 o Km 5 (Km 3 y Km 5 no figuran en el archivo)');
    const encontrados = contarEn([{ columna: 'barrio', valores: ['centro', 'km 8', 'Km 3'] }]);
    assert.equal(encontrados.cuenta.aviso, 'Km 3 no figura en el archivo: la cuenta es solo de Centro y Km 8.');
    assert.equal(encontrados.cuenta.destacado.detalle, 'Centro o Km 8');
  });

  it('un texto por filtro, uno detrás del otro', () => {
    const respuesta = contarEn([{ columna: 'barrio', valores: ['Centro', 'Km 3'] }, { columna: 'refugio', valores: ['Si', 'Tal vez'] }]);
    assert.equal(respuesta.cuenta.resultado, '2 paradas');
    assert.equal(respuesta.cuenta.aviso,
      'Km 3 no figura en el archivo: la cuenta es solo de Centro. Tal vez no figura en el archivo: la cuenta es solo de Si.');
    assert.equal(respuesta.cuenta.destacado.detalle, 'Centro, Si');
  });

  it('con todos los valores en el archivo, sin aviso y con la frase del modelo; con ninguno, «No encontré filas…» como siempre', () => {
    const todos = contarEn([{ columna: 'barrio', valores: ['Centro', 'Km 8'] }], 'Entre Centro y Km 8 hay {resultado}.');
    assert.deepEqual([todos.texto, todos.redactadoPorIa, todos.cuenta.aviso], ['Entre Centro y Km 8 hay 5 paradas.', true, null]);
    const ninguno = contarEn([{ columna: 'barrio', valores: ['Km 3'] }]);
    assert.equal(ninguno.texto, textoDe('ninguna_fila'));
    assert.equal(ninguno.cuenta.aviso, null);
    assert.equal(renglon(ninguno, 'Filtros'), 'barrio: Km 3');
  });

  it('el porcentaje: el valor que no está lo marca «Cuenta»; si ninguno está, el aviso dice solo que no figura', () => {
    const porcentajeDe = (valores) => cuentaDe({ tabla: PARADAS_KM, ficha: FICHA_DE_PARADAS_KM,
      plan: plan({ operacion: 'porcentaje', porcentaje_de: { columna: 'refugio', valores }, frase: 'El {resultado} tiene refugio.' }) });
    const conUno = porcentajeDe(['Si', 'Tal vez']);
    assert.deepEqual([conUno.texto, conUno.redactadoPorIa], ['Da 66,7 %: 4 de 6 paradas con dato en refugio.', false]);
    assert.equal(conUno.cuenta.aviso, 'Tal vez no figura en el archivo: la cuenta es solo de Si.');
    assert.equal(renglon(conUno, 'Cuenta'), 'Conté las filas con refugio Si o Tal vez (Tal vez no figura en el archivo): 4 de 6 con dato en refugio');
    const ninguno = porcentajeDe(['Tal vez']);
    assert.deepEqual([ninguno.texto, ninguno.cuenta.aviso], ['Da 0,0 %: 0 de 6 paradas con dato en refugio.', 'Tal vez no figura en el archivo.']);
  });

  it('por categoría, sobre la columna que agrupa: el aviso igual, y los grupos son los encontrados', () => {
    const respuesta = cuentaDe({ tabla: PARADAS_KM, ficha: FICHA_DE_PARADAS_KM,
      plan: plan({ agrupar_por: 'barrio', filtros: [{ columna: 'barrio', valores: ['Centro', 'Km 3'] }], frase: 'Estas son las paradas:' }) });
    assert.equal(respuesta.redactadoPorIa, false);
    assert.equal(respuesta.cuenta.aviso, 'Km 3 no figura en el archivo: la cuenta es solo de Centro.');
    assert.deepEqual(respuesta.cuenta.grupos.filas, [{ nombre: 'Centro', valor: '3' }]);
  });

  it('calcularCuenta devuelve los valores de cada filtro: los encontrados, como figuran en el archivo, y los que no figuran, como los escribió el plan', () => {
    const resultado = calcularCuenta({ tabla: PARADAS_KM, ficha: FICHA_DE_PARADAS_KM, formatoDelArchivo: 'CSV', plan: plan({
      operacion: 'porcentaje', filtros: [{ columna: 'barrio', valores: ['CENTRO', 'Centro', 'Km 3'] }], porcentaje_de: { columna: 'refugio', valores: ['si'] }
    }) });
    assert.deepEqual(resultado.en_el_archivo, {
      filtros: [{ columna: 'barrio', encontrados: ['Centro'], no_figuran: ['Km 3'], sin_filas: [] }],
      porcentaje_de: { columna: 'refugio', encontrados: ['Si'], no_figuran: [], sin_filas: [] }
    });
  });
});

describe('validarFrase: lo que sigue a {resultado} (Ruling 39)', () => {
  const de2025 = plan({ operacion: 'sumar', columna: 'pasajeros', fecha: { anio: 2025, mes: null } });
  const vale = (frase, unidad = 'pasajeros') => validarFrase(frase, { pregunta: '¿Cuántos pasajeros?', plan: de2025, unidad });

  it('la unidad (u otra palabra) pegada a la cifra no vale: la cifra ya la lleva', () => {
    assert.equal(vale('En 2025 viajaron {resultado} pasajeros.'), false);
    assert.equal(vale('Hay {resultado} farmacias.'), false);
    assert.equal(vale('Hubo {resultado} 2025.'), false);
    assert.equal(vale('Hubo {resultado}{fecha}.'), false);
  });

  it('tampoco la primera palabra de la unidad detrás de puntuación, conectores o artículos (re-revisión, menor 5)', () => {
    for (const frase of ['Hubo {resultado} de pasajeros en 2025.', 'Hubo {resultado} (pasajeros) en 2025.', 'Hubo {resultado} «pasajeros» en 2025.',
      'Hubo {resultado} DE LOS pasajeros en 2025.', 'Hubo {resultado} de pasajero en 2025.']) {
      assert.equal(vale(frase), false, frase);
    }
    // Al contar, la de «Qué se cuenta» en plural, sin el artículo
    assert.equal(vale('Hay {resultado} de líneas en 2025.', 'líneas de colectivo'), false);
    assert.equal(vale('Hay {resultado} de colectivo en 2025.', 'líneas de colectivo'), true);
    // Sin unidad (un porcentaje), solo lo de siempre
    assert.equal(vale('Hubo {resultado} de pasajeros en 2025.', null), true);
  });

  it('el final, la puntuación o un conector, sí', () => {
    for (const frase of ['Hubo {resultado} en 2025.', 'En 2025 hubo {resultado}.', 'En 2025 hubo {resultado}', 'Fueron {resultado}, en 2025.',
      'Hubo {resultado} según el archivo, en 2025.', 'Hubo {resultado} en total en 2025.', 'En 2025: {resultado} y nada más.']) {
      assert.equal(vale(frase), true, frase);
    }
  });

  it('en armarCuenta, la frase con la unidad repetida va con la del código', () => {
    const respuesta = cuentaDe({ tabla: PASAJEROS, ficha: fichaDePasajeros(), formatoDelArchivo: 'XLSX', pregunta: '¿Cuántos pasajeros en 2025?',
      plan: plan({ operacion: 'sumar', columna: 'pasajeros_totales', fecha: { anio: 2025, mes: null }, frase: 'En 2025 pasaron {resultado} pasajeros.' }) });
    assert.deepEqual([respuesta.texto, respuesta.redactadoPorIa], ['La suma de pasajeros_totales en 2025 da 603.182 pasajeros.', false]);
    const detras = cuentaDe({ tabla: PASAJEROS, ficha: fichaDePasajeros(), formatoDelArchivo: 'XLSX', pregunta: '¿Cuántos pasajeros en 2025?',
      plan: plan({ operacion: 'sumar', columna: 'pasajeros_totales', fecha: { anio: 2025, mes: null }, frase: 'En 2025 hubo {resultado} de pasajeros.' }) });
    assert.equal(detras.redactadoPorIa, false);
    const contados = cuentaDe({ tabla: COLECTIVOS, ficha: fichaDeColectivos(LINEAS_DE_COLECTIVO), formatoDelArchivo: 'GEOJSON',
      plan: plan({ frase: 'Hay {resultado} de líneas.' }), pregunta: '¿Cuántas líneas hay?' });
    assert.equal(contados.redactadoPorIa, false);
  });
});

describe('calcularCuenta: números con punto de miles guardados como texto fuera de un CSV (Ruling 41)', () => {
  const habitantes = (valores, fija = 'hoja') => conHojas(fija, ['barrio', 'habitantes'], [{
    nombre: 'censo', filas: valores.map((valor, i) => [`Barrio Inventado ${i + 1}`, valor])
  }]);
  const fichaDeHabitantes = (tabla, cambios = {}) => fichaDe(tabla, [tablaDeFicha([0], [col('barrio', 'categoria'), num('habitantes', { unidad: 'habitantes', ...cambios })])]);
  const sumar = plan({ operacion: 'sumar', columna: 'habitantes' });
  const MOTIVO = 'habitantes tiene números con punto de miles guardados como texto: hay que corregir el archivo';

  it('en un XLSX o un GeoJSON, alguno con punto de miles y ninguno con punto decimal: para revisar, sin cifra', () => {
    const tabla = habitantes(['12.345', '8.210', '950']);
    assert.deepEqual(calcularCuenta({ tabla, ficha: fichaDeHabitantes(tabla), plan: sumar, formatoDelArchivo: 'XLSX' }), { tipo: 'para_revisar', motivo: MOTIVO });
    const capas = habitantes(['12.345', '8.210', '950'], 'capa');
    assert.deepEqual(calcularCuenta({ tabla: capas, ficha: fichaDeHabitantes(capas), plan: sumar, formatoDelArchivo: 'GEOJSON' }), { tipo: 'para_revisar', motivo: MOTIVO });
    // El mayor también lee la columna; contar no
    assert.equal(calcularCuenta({ tabla, ficha: fichaDeHabitantes(tabla), plan: plan({ operacion: 'mayor', columna: 'habitantes' }), formatoDelArchivo: 'XLSX' }).tipo, 'para_revisar');
    assert.equal(calcularCuenta({ tabla, ficha: fichaDeHabitantes(tabla), plan: plan(), formatoDelArchivo: 'XLSX' }).valor, 3);
    assert.ok(Array.from(MOTIVO).length <= TOPE_DEL_MOTIVO && !MOTIVO.endsWith('.'));
  });

  it('la misma hoja con celdas numéricas suma bien; con algún número con punto decimal, se lee como siempre', () => {
    const numeros = habitantes(['12345', '8210', '950']);
    assert.equal(calcularCuenta({ tabla: numeros, ficha: fichaDeHabitantes(numeros), plan: sumar, formatoDelArchivo: 'XLSX' }).valor, 21505);
    const decimales = habitantes(['12.345', '7.5', '950']);
    assert.equal(calcularCuenta({ tabla: decimales, ficha: fichaDeHabitantes(decimales), plan: sumar, formatoDelArchivo: 'XLSX' }).valor, 969.845);
  });

  it('un CSV no cambia: manda el formato de la ficha', () => {
    const tabla = csv(['barrio', 'habitantes'], [['Barrio Inventado 1', '12.345'], ['Barrio Inventado 2', '8.210'], ['Barrio Inventado 3', '950']]);
    assert.equal(calcularCuenta({ tabla, ficha: fichaDeHabitantes(tabla, { formato: 'coma' }), plan: sumar, formatoDelArchivo: 'CSV' }).valor, 21505);
    assert.equal(calcularCuenta({ tabla, ficha: fichaDeHabitantes(tabla, { formato: 'punto' }), plan: sumar, formatoDelArchivo: 'CSV' }).tipo, 'numero');
  });

  it('el motivo entra en el tope con un nombre de columna largo', () => {
    const largo = 'h'.repeat(400);
    const tabla = conHojas('hoja', ['barrio', largo], [{ nombre: 'censo', filas: [['Uno', '12.345'], ['Dos', '950']] }]);
    const ficha = fichaDe(tabla, [tablaDeFicha([0], [col('barrio', 'categoria'), num(largo)])]);
    const { tipo, motivo } = calcularCuenta({ tabla, ficha, plan: plan({ operacion: 'sumar', columna: largo }), formatoDelArchivo: 'XLSX' });
    assert.equal(tipo, 'para_revisar');
    assert.equal(Array.from(motivo).length, TOPE_DEL_MOTIVO);
    assert.ok(motivo.endsWith('… tiene números con punto de miles guardados como texto: hay que corregir el archivo'));
  });
});

describe('armarCuenta: la frase no nombra un valor que el plan no filtra (Ruling 42)', () => {
  const paraPlantear = fichaParaPlantear({ tabla: PARADAS, ficha: FICHA_DE_PARADAS });
  const deParadas = (filtros) => cuentaDe({ tabla: PARADAS, ficha: FICHA_DE_PARADAS, formatoDelArchivo: 'XLSX', paraPlantear,
    plan: plan({ filtros, frase: 'En el barrio Centro hay {resultado}.' }), pregunta: '¿Cuántas paradas hay en el barrio Centro?' });

  it('«En el barrio Centro hay {resultado}.» sin filtros va con la del código; con el filtro, la del modelo', () => {
    const sinFiltro = deParadas([]);
    assert.deepEqual([sinFiltro.texto, sinFiltro.redactadoPorIa], ['Son 140 paradas.', false]);
    const conFiltro = deParadas([{ columna: 'barrio', valores: ['Centro'] }]);
    assert.deepEqual([conFiltro.texto, conFiltro.redactadoPorIa], ['En el barrio Centro hay 20 paradas.', true]);
  });

  it('las palabras comunes y los valores de una letra no cuentan; sin los valores que vio plantear, no se mira', () => {
    const conComunes = cuentaDe({ tabla: PARADAS, ficha: FICHA_DE_PARADAS, formatoDelArchivo: 'XLSX', paraPlantear,
      plan: plan({ frase: 'Si contás todas, hay {resultado}.' }), pregunta: '¿Cuántas paradas hay?' });
    assert.equal(conComunes.redactadoPorIa, true);
    assert.equal(cuentaDe({ tabla: PARADAS, ficha: FICHA_DE_PARADAS, formatoDelArchivo: 'XLSX', plan: plan({ frase: 'En el barrio Centro hay {resultado}.' }) }).redactadoPorIa, true);
  });

  it('el año y el mes del plan no son un valor de más, aunque una hoja se llame así', () => {
    const libro = conHojas('hoja', ['mes', 'monto'], [{ nombre: '2024', filas: [['2024-03', '10']] }, { nombre: '2025', filas: [['2025-03', '20'], ['2025-04', '5']] }]);
    const ficha = fichaDe(libro, [tablaDeFicha([0, 1], [col('mes', 'fecha'), num('monto', { unidad: 'pesos' })], { fecha: { tipo: 'columna', columna: 'mes' } })]);
    const vistos = fichaParaPlantear({ tabla: libro, ficha });
    assert.deepEqual(vistos.tablas[0].columnas[0].valores, ['2024', '2025']);
    const respuesta = cuentaDe({ tabla: libro, ficha, formatoDelArchivo: 'XLSX', paraPlantear: vistos, pregunta: '¿Cuánto en marzo de 2025?',
      plan: plan({ operacion: 'sumar', columna: 'monto', fecha: { anio: 2025, mes: 3 }, frase: 'En marzo de 2025 se juntaron {resultado}.' }) });
    assert.deepEqual([respuesta.texto, respuesta.redactadoPorIa], ['En marzo de 2025 se juntaron 20 pesos.', true]);
  });
});

describe('armarCuenta: «actual» y «vigente» también dicen hoy (Ruling 46)', () => {
  it('sin un corte de fecha van con la frase del código; con un corte, la del modelo', () => {
    const pasajeros = (frase) => cuentaDe({ tabla: PASAJEROS, ficha: fichaDePasajeros(), formatoDelArchivo: 'XLSX',
      plan: plan({ operacion: 'sumar', columna: 'pasajeros_totales', frase }), pregunta: '¿Cuántos pasajeros?' }).redactadoPorIa;
    assert.equal(pasajeros('La cantidad actual es {resultado}.'), false);
    assert.equal(pasajeros('El total VIGENTE es {resultado}.'), false);
    // También en plural (re-revisión, menor 10)
    assert.equal(pasajeros('Los viajes actuales son {resultado}.'), false);
    assert.equal(pasajeros('Los contratos vigentes suman {resultado}.'), false);
    // Palabras enteras: «actualizado» no es «actual»
    assert.equal(pasajeros('El archivo actualizado suma {resultado}.'), true);
    const plantel = cuentaDe({ tabla: PLANTEL, ficha: FICHA_DEL_PLANTEL, formatoDelArchivo: 'XLSX', pregunta: '¿Cuántos agentes hay?',
      plan: plan({ operacion: 'sumar', columna: 'cantidad_agentes', frase: 'Con los datos del {fecha}, el plantel actual es de {resultado}.' }) });
    assert.deepEqual([plantel.texto, plantel.redactadoPorIa], ['Con los datos del 30/09/2026, el plantel actual es de 2.230 agentes.', true]);
  });
});

describe('armarCuenta: un valor que está en el archivo pero no tiene filas que cumplan lo demás (re-revisión, Importante 1)', () => {
  // Una droguería en Norte, dada de alta en 2024; una óptica en Norte, en 2025
  const SALUD = csv(['nombre', 'tipo', 'barrio', 'alta'], [
    ['Uno Inventado', 'Farmacia', 'Centro', '2025-03-10'], ['Dos Inventado', 'Farmacia', 'Centro', '2024-05-02'],
    ['Tres Inventado', 'Droguería', 'Norte', '2024-08-20'], ['Cuatro Inventado', 'Farmacia', 'Norte', '2025-06-01'],
    ['Cinco Inventado', 'Óptica', 'Norte', '2025-01-15']
  ]);
  const FICHA_DE_SALUD = fichaDe(SALUD, [tablaDeFicha([0], [col('nombre', 'texto'), col('tipo', 'categoria'), col('barrio', 'categoria'), col('alta', 'fecha')], {
    se_cuenta: { tipo: 'filas', columna: null, una: 'un establecimiento', varias: 'establecimientos', origen: null },
    fecha: { tipo: 'columna', columna: 'alta' }
  })]);
  const deSalud = (cambios) => cuentaDe({ tabla: SALUD, ficha: FICHA_DE_SALUD, pregunta: '¿Cuántas farmacias y droguerías hay?',
    plan: plan({ frase: 'Entre farmacias y droguerías hay {resultado}.', ...cambios }) });

  it('con otro filtro: «Droguería no tiene filas que cumplan lo demás», la frase del código y el detalle con la que está', () => {
    const respuesta = deSalud({ filtros: [{ columna: 'tipo', valores: ['Farmacia', 'Droguería'] }, { columna: 'barrio', valores: ['Centro'] }] });
    assert.deepEqual([respuesta.texto, respuesta.redactadoPorIa], ['Son 2 establecimientos.', false]);
    assert.equal(respuesta.cuenta.aviso, 'Droguería no tiene filas que cumplan lo demás: la cuenta es solo de Farmacia.');
    assert.equal(renglon(respuesta, 'Filtros'), 'tipo: Farmacia o Droguería (Droguería no tiene filas que cumplan lo demás); barrio: Centro');
    assert.equal(respuesta.cuenta.destacado.detalle, 'Farmacia, Centro');
  });

  it('con el período: lo mismo, y «Filtros» lo marca antes del año', () => {
    const respuesta = deSalud({ filtros: [{ columna: 'tipo', valores: ['Farmacia', 'Droguería'] }], fecha: { anio: 2025, mes: null } });
    assert.deepEqual([respuesta.texto, respuesta.redactadoPorIa], ['Son 2 establecimientos en 2025.', false]);
    assert.equal(respuesta.cuenta.aviso, 'Droguería no tiene filas que cumplan lo demás: la cuenta es solo de Farmacia.');
    assert.equal(renglon(respuesta, 'Filtros'), 'tipo: Farmacia o Droguería (Droguería no tiene filas que cumplan lo demás); alta: 2025');
    assert.equal(respuesta.cuenta.destacado.detalle, 'Farmacia, en 2025');
  });

  it('los dos casos en un filtro: una oración por caso, cada una con su «la cuenta es solo de …», y los plurales', () => {
    const respuesta = deSalud({ filtros: [
      { columna: 'tipo', valores: ['Farmacia', 'Droguería', 'Óptica', 'Mayorista', 'Herboristería'] }, { columna: 'barrio', valores: ['Centro'] }
    ] });
    assert.equal(respuesta.cuenta.aviso, 'Mayorista y Herboristería no figuran en el archivo: la cuenta es solo de Farmacia. '
      + 'Droguería y Óptica no tienen filas que cumplan lo demás: la cuenta es solo de Farmacia.');
    assert.equal(renglon(respuesta, 'Filtros'), 'tipo: Farmacia, Droguería, Óptica, Mayorista o Herboristería '
      + '(Mayorista y Herboristería no figuran en el archivo; Droguería y Óptica no tienen filas que cumplan lo demás); barrio: Centro');
    assert.equal(respuesta.redactadoPorIa, false);
  });

  it('los que no tienen filas van como figuran en el archivo; calcularCuenta los devuelve aparte', () => {
    const resultado = calcularCuenta({ tabla: SALUD, ficha: FICHA_DE_SALUD, formatoDelArchivo: 'CSV',
      plan: plan({ filtros: [{ columna: 'tipo', valores: ['farmacia', 'drogueria', 'Mayorista'] }, { columna: 'barrio', valores: ['centro'] }] }) });
    assert.deepEqual(resultado.en_el_archivo.filtros, [
      { columna: 'tipo', encontrados: ['Farmacia'], no_figuran: ['Mayorista'], sin_filas: ['Droguería'] },
      { columna: 'barrio', encontrados: ['Centro'], no_figuran: [], sin_filas: [] }
    ]);
    assert.deepEqual(resultado.valores_encontrados, ['farmacia', 'centro']);
  });

  it('el corte: un área que solo está en un corte viejo no tiene filas que cumplan lo demás', () => {
    const tabla = csv(['corte', 'area', 'agentes'], [['2025-12-31', 'Area A', '10'], ['2025-12-31', 'Area B', '5'], ['2026-09-30', 'Area A', '12']]);
    const ficha = fichaDe(tabla, [tablaDeFicha([0], [
      col('corte', 'fecha'), col('area', 'categoria'), num('agentes', { se_suma: 'no_fechas', formato: 'punto', unidad: 'agentes' })
    ], { fecha: { tipo: 'columna', columna: 'corte' } })]);
    const respuesta = cuentaDe({ tabla, ficha, pregunta: '¿Cuántos agentes hay entre Area A y Area B?',
      plan: plan({ operacion: 'sumar', columna: 'agentes', filtros: [{ columna: 'area', valores: ['Area A', 'Area B'] }], frase: 'Entre Area A y Area B hay {resultado}, al {fecha}.' }) });
    assert.deepEqual([respuesta.texto, respuesta.redactadoPorIa], ['La suma de agentes da 12 agentes, con los datos del 30/09/2026.', false]);
    assert.equal(respuesta.cuenta.aviso, 'Area B no tiene filas que cumplan lo demás: la cuenta es solo de Area A.');
    assert.deepEqual(respuesta.cuenta.destacado, { cifra: '12', unidad: 'agentes', detalle: 'Area A, al 30/09/2026' });
  });

  it('una fila que cumple lo demás pero no entra en la cuenta (sin número) no hace que su valor tenga filas', () => {
    const tabla = csv(['tipo', 'monto'], [['Farmacia', '10'], ['Droguería', 's/d'], ['Farmacia', '5'], ['Farmacia', '7'], ['Farmacia', '3'],
      ['Farmacia', '1'], ['Farmacia', '2'], ['Farmacia', '4'], ['Farmacia', '6'], ['Farmacia', '8'], ['Farmacia', '9']]);
    const ficha = fichaDe(tabla, [tablaDeFicha([0], [col('tipo', 'categoria'), num('monto', { formato: 'punto', unidad: 'pesos' })])]);
    const respuesta = cuentaDe({ tabla, ficha, plan: plan({ operacion: 'sumar', columna: 'monto', filtros: [{ columna: 'tipo', valores: ['Farmacia', 'Droguería'] }], frase: 'x' }) });
    assert.equal(respuesta.cuenta.aviso, 'Droguería no tiene filas que cumplan lo demás: la cuenta es solo de Farmacia.');
    assert.equal(respuesta.cuenta.resultado, '55 pesos');
  });
});

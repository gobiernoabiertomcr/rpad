// Datito en Datasets, entrega 2 (spec 2026-12-01-datito-fichas-y-cuentas, secciones 2, 3.4, 3.5, 4.1 y 6.2): la ficha de un
// archivo, pura. Las tablas de tests/fixtures/datito/fichas/ tienen la forma que devuelve el lector para los archivos reales
// del portal (una serie AAAA-MM, un plantel con fechas de corte, un libro con aviso, niveles, gastos y diccionario, un zip con
// una capa que junta a las demás y un listado), con nombres y cifras inventados.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  VERSION_DE_LA_FICHA, TIPOS_DE_COLUMNA, SE_SUMA, FORMATOS, CONDICIONES, TIPOS_DE_CUENTA, TOPES_DE_LA_FICHA, MENSAJES_DE_LA_FICHA,
  TOPES_DE_LA_FORMA, TOPE_DEL_MOTIVO, formaDe, formaQueEntra, mismaForma, motivoDelCambio, motivoDeLaCopia, agruparTablas, armarBorrador,
  aplicarPropuesta, validarFicha, adaptarFicha, faltasParaMarcarRevisada,
  limpiarOrigenes, vistaDeLaFicha, fichaParaPlantear, fichaParaProponer, hermanoParaCopiar, esGemelo, filtroDeLasReglas
} from '../services/datitoFichas.js';

const tablaDe = (nombre) => JSON.parse(fs.readFileSync(new URL(`./fixtures/datito/fichas/${nombre}.json`, import.meta.url), 'utf8'));
const abrir = (nombre) => {
  const tabla = tablaDe(nombre);
  const forma = formaDe(tabla);
  return { tabla, forma, ficha: armarBorrador({ tabla, forma }) };
};

// Una tabla de un CSV (o un GeoJSON suelto) armada en el test: una sola fuente, sin nombre ni columna fija
const csv = (columnas, filas) => ({
  columnas, filas, cortado: false, cortado_filas: false, cortado_columnas: false, fuentes: [{ nombre: null, columnas: [...columnas] }]
});

// El gemelo CSV de una tabla de un XLSX de una hoja: sin la columna `hoja`
const gemeloCsv = (tabla) => csv(tabla.columnas.slice(1), tabla.filas.map((fila) => fila.slice(1)));

const columnaDe = (ficha, t, nombre) => ficha.tablas[t].columnas.find((c) => c.nombre === nombre);
const tiposDe = (ficha, t = 0) => Object.fromEntries(ficha.tablas[t].columnas.map((c) => [c.nombre, c.tipo]));
const copia = (valor) => structuredClone(valor);

// Una columna del borrador con todo por defecto
const columna = (nombre, tipo, cambios = {}) => ({
  nombre, tipo, se_suma: null, unidad: null, unidad_origen: null, formato: null, se_filtra_siempre: false, que_es: null,
  que_es_origen: null, ...cambios
});

const POR_DEFECTO = Object.freeze({
  cada_fila: { una: 'una fila', varias: 'filas', origen: null },
  se_cuenta: { tipo: 'filas', columna: null, una: 'una fila', varias: 'filas', origen: null }
});

describe('constantes', () => {
  it('la versión, las listas y los topes', () => {
    assert.equal(VERSION_DE_LA_FICHA, 1);
    assert.deepEqual(TIPOS_DE_COLUMNA, ['texto', 'categoria', 'numero', 'fecha', 'codigo']);
    assert.deepEqual(SE_SUMA, ['si', 'no_fechas', 'no_promedio']);
    assert.deepEqual(FORMATOS, ['punto', 'coma']);
    assert.deepEqual(CONDICIONES, ['es', 'no_es', 'contiene', 'vacia']);
    assert.deepEqual(TIPOS_DE_CUENTA, ['filas', 'distintos']);
    assert.deepEqual(TOPES_DE_LA_FICHA, { texto: 120, que_es: 200, aclaracion: 300, reglas: 10 });
    assert.deepEqual(TOPES_DE_LA_FORMA, { bytes: 60000, hojas: 30 });
    assert.ok(Object.isFrozen(TOPES_DE_LA_FORMA));
  });

  it('un mensaje fijo por error de campo', () => {
    assert.deepEqual(MENSAJES_DE_LA_FICHA, {
      ficha: 'La ficha no tiene un formato válido.',
      version: 'La ficha no es de una versión que se pueda leer.',
      dato: 'El dato no tiene un formato válido.',
      entran: 'Elegí al menos una hoja que entre en las cuentas.',
      hoja: 'La hoja no está en el archivo.',
      hoja_repetida: 'La hoja está repetida.',
      tablas: 'Las tablas no coinciden con las hojas que entran.',
      columna: 'La columna no está en su tabla.',
      columna_repetida: 'La columna está repetida.',
      faltan_columnas: 'Faltan columnas de la tabla.',
      opcion: 'Elegí una opción de la lista.',
      falta: 'Completá este dato.',
      texto: 'Hasta 120 caracteres.',
      que_es: 'Hasta 200 caracteres.',
      aclaracion: 'Hasta 300 caracteres.',
      reglas: 'Hasta 10 reglas por tabla.',
      fecha_columna: 'La fecha tiene que ser una columna de Fecha o período.',
      fecha_codigo: 'El año y el mes tienen que ser columnas de Código.',
      forma: 'La forma del archivo no tiene un formato válido: volvé a abrir la ficha.',
      formato_falta: 'Para marcarla revisada, elegí el formato de los números.',
      fecha_falta: 'Para marcarla revisada, elegí la fecha o el período: hay columnas que no se suman entre fechas.'
    });
  });
});

describe('la forma', () => {
  it('sale de las fuentes: las hojas en su orden, cada una con sus columnas y sin la fija', () => {
    const forma = formaDe(tablaDe('ejecucion'));
    assert.deepEqual(forma.hojas.map((h) => h.nombre), [
      'Aviso', 'Ingresos', 'Gastos_Ejecutivo', 'Gastos_Concejo', 'Gastos_Tribunal', 'Gastos_Consolidado', 'Diccionario'
    ]);
    assert.deepEqual(forma.hojas[1].columnas, ['nivel', 'rubro', 'subrubro', 'concepto', 'ejecucion_del_anio', 'presupuesto_anual']);
    assert.deepEqual(forma.hojas[6].columnas, ['columna_1', 'campo', 'tipo', 'descripcion']);
    assert.deepEqual(formaDe(tablaDe('colectivos')).hojas[3], {
      nombre: 'recorridos-todas-las-lineas.geojson', columnas: ['fid', 'linea', 'sentido', 'nombre']
    });
    assert.deepEqual(formaDe(tablaDe('listado-paradas')).hojas.map((h) => h.nombre), [null]);
  });

  it('deja afuera las hojas abiertas pero vacías (Ruling 4): un XLSX con Hoja2 y Hoja3 vacías tiene la forma de su CSV', () => {
    const tabla = tablaDe('serie-pasajeros');
    tabla.fuentes.push({ nombre: 'Hoja2', columnas: [] }, { nombre: 'Hoja3', columnas: [] });
    const forma = formaDe(tabla);
    assert.equal(forma.hojas.length, 1);
    assert.equal(mismaForma(forma, formaDe(gemeloCsv(tabla))), true);
  });

  it('es una copia: cambiarla no toca la tabla', () => {
    const tabla = tablaDe('serie-pasajeros');
    const forma = formaDe(tabla);
    forma.hojas[0].columnas.push('otra');
    assert.equal(tabla.fuentes[0].columnas.includes('otra'), false);
  });

  it('de algo que no es una tabla, ninguna hoja (no tira)', () => {
    for (const raro of [null, undefined, 5, 'x', {}, { fuentes: 'x' }, { fuentes: [null, { nombre: 1, columnas: 'x' }] }]) {
      assert.deepEqual(formaDe(raro), { hojas: [] });
    }
  });

  it('mismaForma: el gemelo CSV y el XLSX, y la hoja renombrada «2026» → «2027», son la misma', () => {
    const tabla = tablaDe('serie-pasajeros');
    const forma = formaDe(tabla);
    assert.equal(mismaForma(forma, formaDe(gemeloCsv(tabla))), true);
    const de2026 = { hojas: [{ nombre: '2026', columnas: ['anio', 'jurisdiccion', 'monto'] }] };
    const de2027 = { hojas: [{ nombre: '2027', columnas: ['anio', 'jurisdiccion', 'monto'] }] };
    assert.equal(mismaForma(de2026, de2027), true);
  });

  it('mismaForma: una columna nueva, otro orden, otra cantidad de hojas o algo raro no son la misma', () => {
    const forma = formaDe(tablaDe('serie-pasajeros'));
    const conOtra = copia(forma);
    conOtra.hojas[0].columnas.push('pasajeros_transito');
    assert.equal(mismaForma(forma, conOtra), false);
    const otroOrden = copia(forma);
    otroOrden.hojas[0].columnas.reverse();
    assert.equal(mismaForma(forma, otroOrden), false);
    const dosHojas = copia(forma);
    dosHojas.hojas.push({ nombre: 'otra', columnas: ['a'] });
    assert.equal(mismaForma(forma, dosHojas), false);
    for (const raro of [null, {}, { hojas: 'x' }, { hojas: [null] }]) {
      assert.equal(mismaForma(forma, raro), false);
      assert.equal(mismaForma(raro, forma), false);
    }
  });

  it('motivoDeLaCopia: «Copiada de <archivo>: revisala y marcala», sin punto final y dentro del largo del motivo', () => {
    assert.equal(TOPE_DEL_MOTIVO, 300);
    assert.equal(motivoDeLaCopia({ nombre: 'Presupuesto inventado 2026', formato: 'XLSX' }), 'Copiada de Presupuesto inventado 2026: revisala y marcala');
    // Un archivo sin nombre en el portal se nombra por su formato
    assert.equal(motivoDeLaCopia({ nombre: '', formato: 'CSV' }), 'Copiada de CSV: revisala y marcala');
    assert.equal(motivoDeLaCopia({ nombre: '  ', formato: ' xlsx ' }), 'Copiada de xlsx: revisala y marcala');
    assert.equal(motivoDeLaCopia(null), 'Copiada de : revisala y marcala');
    // Un nombre largo se corta: el motivo entra justo, contado con Array.from (un emoji es un carácter)
    const largo = motivoDeLaCopia({ nombre: '😀'.repeat(400), formato: 'CSV' });
    assert.equal(Array.from(largo).length, 300);
    assert.ok(largo.startsWith('Copiada de 😀') && largo.endsWith('😀…: revisala y marcala'));
    const justo = 'a'.repeat(300 - 'Copiada de : revisala y marcala'.length);
    assert.equal(motivoDeLaCopia({ nombre: justo, formato: 'CSV' }), `Copiada de ${justo}: revisala y marcala`);
  });

  it('motivoDelCambio: la columna nueva, la que ya no está y la hoja nueva', () => {
    const forma = formaDe(tablaDe('serie-pasajeros'));
    const conOtra = copia(forma);
    conOtra.hojas[0].columnas.push('pasajeros_transito');
    assert.equal(motivoDelCambio(forma, conOtra), 'Cambió: columna nueva pasajeros_transito');
    const sinUna = copia(forma);
    sinUna.hojas[0].columnas.splice(1, 1);
    assert.equal(motivoDelCambio(forma, sinUna), 'Cambió: ya no está aeropuerto_id');
    const otroOrden = copia(forma);
    otroOrden.hojas[0].columnas.reverse();
    assert.equal(motivoDelCambio(forma, otroOrden), 'Cambió: las columnas están en otro orden');
    const conHoja = copia(forma);
    conHoja.hojas.push({ nombre: 'Resumen', columnas: ['anio', 'total'] });
    assert.equal(motivoDelCambio(forma, conHoja), 'Cambió: hoja nueva Resumen');
    assert.equal(motivoDelCambio(conHoja, forma), 'Cambió: ya no está la hoja Resumen');
  });

  it('motivoDelCambio: con varias hojas nombra la hoja de hoy, y pasados 3 cambios, «y N cambios más»', () => {
    const forma = formaDe(tablaDe('ejecucion'));
    const ahora = copia(forma);
    ahora.hojas[1].nombre = 'Ingresos 2027';
    ahora.hojas[1].columnas.push('vigente');
    assert.equal(motivoDelCambio(forma, ahora), 'Cambió: columna nueva vigente en Ingresos 2027');
    ahora.hojas[2].columnas.push('compromiso');
    ahora.hojas[3].columnas.pop();
    ahora.hojas.push({ nombre: 'Notas', columnas: ['nota'] });
    assert.equal(motivoDelCambio(forma, ahora),
      'Cambió: columna nueva vigente en Ingresos 2027; columna nueva compromiso en Gastos_Ejecutivo; ya no está saldo en Gastos_Concejo; '
      + 'y 1 cambio más');
    ahora.hojas.push({ nombre: 'Más notas', columnas: ['nota'] });
    assert.match(motivoDelCambio(forma, ahora), /; y 2 cambios más$/);
  });

  it('formaQueEntra (Ruling 6): las formas de los archivos del portal entran', () => {
    for (const nombre of ['serie-pasajeros', 'ejecucion', 'colectivos', 'listado-paradas']) {
      assert.equal(formaQueEntra(formaDe(tablaDe(nombre))), true, nombre);
    }
  });

  it('formaQueEntra: hasta 30 hojas; con 31, no', () => {
    const conHojas = (cantidad) => ({
      hojas: Array.from({ length: cantidad }, (_, i) => ({ nombre: `Hoja ${i + 1}`, columnas: ['anio', 'monto'] }))
    });
    assert.equal(formaQueEntra(conHojas(30)), true);
    assert.equal(formaQueEntra(conHojas(31)), false);
  });

  it('formaQueEntra: hasta 60.000 bytes en JSON (no caracteres: una ñ son dos)', () => {
    // Una hoja con una columna de `relleno`: el JSON es el armazón más el relleno
    const conRelleno = (relleno) => ({ hojas: [{ nombre: null, columnas: [relleno] }] });
    const armazon = JSON.stringify(conRelleno('')).length;
    const justa = conRelleno('x'.repeat(60000 - armazon));
    assert.equal(Buffer.byteLength(JSON.stringify(justa)), 60000);
    assert.equal(formaQueEntra(justa), true);
    assert.equal(formaQueEntra(conRelleno('x'.repeat(60001 - armazon))), false);
    // Con eñes: menos de 60.000 caracteres que pasan los 60.000 bytes
    const conEnies = conRelleno('ñ'.repeat(30000));
    assert.ok(JSON.stringify(conEnies).length < 60000 && Buffer.byteLength(JSON.stringify(conEnies)) > 60000);
    assert.equal(formaQueEntra(conEnies), false);
  });

  it('formaQueEntra: lo que no es una forma no entra (no tira)', () => {
    for (const raro of [null, undefined, 5, 'x', [], {}, { hojas: 'x' }, { hojas: [null] }, { hojas: [{ nombre: 1, columnas: [] }] },
      { hojas: [{ nombre: null, columnas: [1] }] }]) {
      assert.equal(formaQueEntra(raro), false, JSON.stringify(raro));
    }
    // Una forma sin hojas sí entra: que la ficha tenga una hoja que entra lo mira validarFicha
    assert.equal(formaQueEntra({ hojas: [] }), true);
  });

  it('motivoDelCambio: hasta 300 caracteres', () => {
    const antes = { hojas: [{ nombre: 'datos', columnas: ['a'] }] };
    const ahora = { hojas: [{ nombre: 'datos', columnas: ['a', 'x'.repeat(200), 'y'.repeat(200)] }] };
    const motivo = motivoDelCambio(antes, ahora);
    assert.equal(Array.from(motivo).length, 300);
    assert.ok(motivo.endsWith('…'));
  });
});

describe('agruparTablas', () => {
  const forma = formaDe(tablaDe('ejecucion'));

  it('las tres hojas de gastos en una tabla y el consolidado en otra, si entran', () => {
    assert.deepEqual(agruparTablas(forma, [1, 2, 3, 4, 5]), [[1], [2, 3, 4], [5]]);
    assert.deepEqual(agruparTablas(forma, [2, 4]), [[2, 4]]);
    assert.deepEqual(agruparTablas(forma, [0, 1, 2, 3, 4, 5, 6]), [[0], [1], [2, 3, 4], [5], [6]]);
  });

  it('en el orden de la forma, sin repetir ni sumar hojas que no están', () => {
    assert.deepEqual(agruparTablas(forma, [5, 4, 2, 2, 3]), [[2, 3, 4], [5]]);
    assert.deepEqual(agruparTablas(forma, [9, -1, 1.5, '1', 1]), [[1]]);
    assert.deepEqual(agruparTablas(forma, null), []);
    assert.deepEqual(agruparTablas(null, [0]), []);
  });

  it('las mismas columnas en otro orden también van juntas', () => {
    const otra = {
      hojas: [{ nombre: 'a', columnas: ['x', 'y'] }, { nombre: 'b', columnas: ['y', 'x'] }, { nombre: 'c', columnas: ['x'] }]
    };
    assert.deepEqual(agruparTablas(otra, [0, 1, 2]), [[0, 1], [2]]);
  });
});

describe('el borrador', () => {
  it('la serie AAAA-MM: la fecha, el código, la categoría y el número que se suma', () => {
    const { ficha } = abrir('serie-pasajeros');
    assert.deepEqual(ficha, {
      version: 1,
      entran: [0],
      tablas: [{
        hojas: [0],
        cada_fila: POR_DEFECTO.cada_fila,
        se_cuenta: POR_DEFECTO.se_cuenta,
        columna_nombre: 'indice_tiempo',
        fecha: { tipo: 'columna', columna: 'indice_tiempo' },
        reglas: [],
        columnas: [
          columna('indice_tiempo', 'fecha'),
          columna('aeropuerto_id', 'codigo'),
          columna('aeropuerto_nombre', 'categoria'),
          columna('pasajeros_totales', 'numero', { se_suma: 'si' })
        ],
        aclaracion: null
      }]
    });
  });

  it('el plantel: la fecha de corte, lo que no se suma entre fechas y el boletín MM/AAAA, que no es una fecha', () => {
    const { ficha } = abrir('plantel');
    assert.deepEqual(tiposDe(ficha), {
      fecha_corte: 'fecha', jurisdiccion: 'categoria', tipo_planta: 'categoria', cantidad_agentes: 'numero', boletin_oficial: 'categoria'
    });
    assert.deepEqual(ficha.tablas[0].fecha, { tipo: 'columna', columna: 'fecha_corte' });
    assert.equal(columnaDe(ficha, 0, 'cantidad_agentes').se_suma, 'no_fechas');
  });

  it('el libro: el aviso y el diccionario afuera, los gastos juntos, las reglas de total y los «Qué es» del diccionario', () => {
    const { ficha } = abrir('ejecucion');
    assert.deepEqual(ficha.entran, [1, 2, 3, 4, 5]);
    assert.deepEqual(ficha.tablas.map((t) => t.hojas), [[1], [2, 3, 4], [5]]);
    assert.deepEqual(ficha.tablas[0].reglas, [{ columna: 'nivel', condicion: 'contiene', valor: 'total' }]);
    assert.deepEqual(ficha.tablas[1].reglas, [{ columna: 'nivel', condicion: 'contiene', valor: 'total' }]);
    assert.deepEqual(ficha.tablas[2].reglas, []);
    assert.deepEqual(tiposDe(ficha, 0), {
      nivel: 'categoria', rubro: 'categoria', subrubro: 'categoria', concepto: 'texto', ejecucion_del_anio: 'numero',
      presupuesto_anual: 'numero'
    });
    assert.deepEqual(tiposDe(ficha, 1), {
      nivel: 'categoria', inciso_codigo: 'codigo', inciso: 'categoria', partida_principal_codigo: 'codigo',
      partida_principal: 'categoria', partida_parcial: 'categoria', presupuesto: 'numero', acumulado: 'numero',
      porcentaje_ejecucion: 'numero', saldo: 'numero'
    });
    assert.equal(columnaDe(ficha, 1, 'presupuesto').se_suma, 'si');
    assert.equal(columnaDe(ficha, 1, 'porcentaje_ejecucion').se_suma, 'no_promedio');
    assert.deepEqual(
      ficha.tablas.map((t) => t.columnas.filter((c) => c.que_es !== null).map((c) => [c.nombre, c.que_es, c.que_es_origen])),
      [
        [
          ['nivel', 'Nivel de la fila: rubro, subrubro, concepto o total.', 'diccionario'],
          ['concepto', 'El concepto del ingreso.', 'diccionario'],
          ['ejecucion_del_anio', 'Lo recaudado en el año hasta la fecha de corte.', 'diccionario'],
          ['presupuesto_anual', 'Lo presupuestado para todo el año.', 'diccionario']
        ],
        [
          ['presupuesto', 'El crédito vigente de la partida.', 'diccionario'],
          ['acumulado', 'Lo gastado en el año hasta la fecha de corte.', 'diccionario']
        ],
        [['partida_parcial', 'La partida parcial del gasto.', 'diccionario']]
      ]
    );
  });

  it('el zip: solo entra la capa que junta a las demás', () => {
    const { ficha } = abrir('colectivos');
    assert.deepEqual(ficha.entran, [3]);
    assert.deepEqual(ficha.tablas.map((t) => t.hojas), [[3]]);
    assert.deepEqual(tiposDe(ficha), { fid: 'codigo', linea: 'categoria', sentido: 'categoria', nombre: 'texto' });
    assert.equal(ficha.tablas[0].columna_nombre, 'nombre');
    assert.equal(ficha.tablas[0].fecha, null);
  });

  it('el zip sin una capa que junte: entran todas', () => {
    const tabla = tablaDe('colectivos');
    tabla.fuentes.pop();
    tabla.filas = tabla.filas.filter((fila) => fila[0] !== 'recorridos-todas-las-lineas.geojson');
    const ficha = armarBorrador({ tabla, forma: formaDe(tabla) });
    assert.deepEqual(ficha.entran, [0, 1, 2]);
    assert.deepEqual(ficha.tablas.map((t) => t.hojas), [[0, 1, 2]]);
  });

  it('el listado: id, latitud, longitud, teléfono y altura son Códigos; «Si» y «SI», una categoría', () => {
    const { ficha } = abrir('listado-paradas');
    assert.deepEqual(tiposDe(ficha), {
      id: 'codigo', poste: 'categoria', cartel: 'categoria', refugio: 'categoria', estado: 'categoria', nombre_parada: 'texto',
      calle: 'categoria', altura: 'codigo', barrio: 'categoria', telefono: 'codigo', latitud: 'codigo', longitud: 'codigo'
    });
    assert.equal(ficha.tablas[0].fecha, null);
    assert.equal(ficha.tablas[0].columna_nombre, 'nombre_parada');
  });

  it('los miles con punto de un CSV («12.345») dan coma: leídos con punto serían mil veces menos', () => {
    const miles = [['A', '12.345'], ['B', '23.456'], ['C', '9.870'], ['D', '45.120']];
    const conMiles = armarBorrador({ tabla: csv(['linea', 'pasajeros'], miles) });
    assert.deepEqual(columnaDe(conMiles, 0, 'pasajeros'), columna('pasajeros', 'numero', { se_suma: 'si', formato: 'coma' }));
    // Con un decimal que solo se escribe con punto, «12.345» es un decimal más
    const conDecimal = armarBorrador({ tabla: csv(['linea', 'medida'], [['A', '12.345'], ['B', '1.5'], ['C', '9.870']]) });
    assert.equal(columnaDe(conDecimal, 0, 'medida').formato, 'punto');
    // Enteros sin separador: punto, como siempre
    const sinSeparador = armarBorrador({ tabla: csv(['linea', 'pasajeros'], [['A', '12345'], ['B', '987']]) });
    assert.equal(columnaDe(sinSeparador, 0, 'pasajeros').formato, 'punto');
  });

  it('un decimal que empieza con «0.» no son miles: «0.845» y «-0.125» dan punto', () => {
    const coeficientes = [['A', '0.845'], ['B', '0.812'], ['C', '0.799'], ['D', '0.903']];
    const conCoeficientes = armarBorrador({ tabla: csv(['linea', 'coeficiente'], coeficientes) });
    assert.deepEqual(columnaDe(conCoeficientes, 0, 'coeficiente'), columna('coeficiente', 'numero', { se_suma: 'si', formato: 'punto' }));
    const variaciones = [['A', '-0.125'], ['B', '0.250'], ['C', '-0.375']];
    const conVariaciones = armarBorrador({ tabla: csv(['linea', 'variacion'], variaciones) });
    assert.deepEqual(columnaDe(conVariaciones, 0, 'variacion'), columna('variacion', 'numero', { se_suma: 'si', formato: 'punto' }));
    // Con coma de verdad en la columna, «0.845» tampoco se lee como miles: no es un número con coma, y 1 de 3 sin leer le
    // quita el Número
    const mezcla = armarBorrador({ tabla: csv(['linea', 'monto'], [['A', '1.234,5'], ['B', '0.845'], ['C', '2,5']]) });
    assert.notEqual(columnaDe(mezcla, 0, 'monto').tipo, 'numero');
  });

  it('el formato de los números de un CSV: «1.234,56» da coma, «1234.56» da punto; en un XLSX, ninguno', () => {
    const conComa = armarBorrador({
      tabla: csv(['secretaria', 'monto_devengado'], [['A', '1.234.567,89'], ['B', '987,5'], ['C', '0,00'], ['A', '1.234']])
    });
    assert.deepEqual(columnaDe(conComa, 0, 'monto_devengado'), columna('monto_devengado', 'numero', { se_suma: 'si', formato: 'coma' }));
    const conPunto = armarBorrador({ tabla: csv(['secretaria', 'monto'], [['A', '1234.56'], ['B', '12'], ['C', '-3.5']]) });
    assert.equal(columnaDe(conPunto, 0, 'monto').formato, 'punto');
    const conPesos = armarBorrador({ tabla: csv(['item', 'monto'], [['A', '$ 1.234,56'], ['B', '12,5%'], ['C', '−5']]) });
    assert.deepEqual([columnaDe(conPesos, 0, 'monto').tipo, columnaDe(conPesos, 0, 'monto').formato], ['numero', 'coma']);
    assert.equal(columnaDe(abrir('serie-pasajeros').ficha, 0, 'pasajeros_totales').formato, null);
  });

  it('casi todas las celdas con dato: una que no se lee no le quita el Número; dos de diez, sí', () => {
    const filas = (malas) => Array.from({ length: 10 }, (_, i) => [`Obra ${i}`, i < malas ? '$NN.NNN,NN' : String(1000 + i * 37)]);
    assert.equal(columnaDe(armarBorrador({ tabla: csv(['obra', 'monto'], filas(1)) }), 0, 'monto').tipo, 'numero');
    assert.notEqual(columnaDe(armarBorrador({ tabla: csv(['obra', 'monto'], filas(2)) }), 0, 'monto').tipo, 'numero');
    // Vacío y «-» no tienen dato: no cuentan ni a favor ni en contra
    const conVacias = [['a', ''], ['b', '-'], ['c', '5'], ['d', '7']];
    assert.equal(columnaDe(armarBorrador({ tabla: csv(['x', 'cantidad'], conVacias) }), 0, 'cantidad').tipo, 'numero');
  });

  it('enteros de largo fijo (8 o más cifras) o con un cero adelante son Códigos; un número que nombra una medida, no', () => {
    const tabla = csv(['razon_social', 'identificador', 'partida', 'cantidad'], [
      ['Uno SA', '30000000001', '01', '10'], ['Dos SA', '20000000002', '02', '25'], ['Tres SA', '27000000003', '10', '300']
    ]);
    assert.deepEqual(tiposDe(armarBorrador({ tabla })), {
      razon_social: 'texto', identificador: 'codigo', partida: 'codigo', cantidad: 'numero'
    });
  });

  it('las columnas de año y mes son Códigos y la fecha de la tabla; un promedio no se suma', () => {
    const tabla = csv(['anio', 'mes', 'especie', 'cantidad_castraciones', 'porcentaje_ocupacion'], [
      ['2024', '1', 'Canino', '40', '55.5'], ['2024', '2', 'Felino', '31', '60'], ['2025', '12', 'Canino', '28', '48.25']
    ]);
    const ficha = armarBorrador({ tabla });
    assert.deepEqual(tiposDe(ficha), {
      anio: 'codigo', mes: 'codigo', especie: 'categoria', cantidad_castraciones: 'numero', porcentaje_ocupacion: 'numero'
    });
    assert.deepEqual(ficha.tablas[0].fecha, { tipo: 'anio_mes', anio: 'anio', mes: 'mes' });
    assert.equal(columnaDe(ficha, 0, 'cantidad_castraciones').se_suma, 'si');
    assert.equal(columnaDe(ficha, 0, 'porcentaje_ocupacion').se_suma, 'no_promedio');
    const soloAnio = armarBorrador({ tabla: csv(['anio', 'consumo_m3'], [['2021', '100'], ['2022', '120']]) });
    assert.deepEqual(soloAnio.tablas[0].fecha, { tipo: 'anio_mes', anio: 'anio', mes: null });
  });

  it('un libro con una sola hoja de datos deja afuera las de texto y las que no tienen números', () => {
    const tabla = {
      columnas: ['hoja', 'AVISO IMPORTANTE', 'anio', 'jurisdiccion', 'tipo_gasto', 'monto', 'detalle'],
      filas: [
        ['AVISO', 'Los datos son inventados.', '', '', '', '', ''],
        ['2026', '', '2026', 'Ejecutivo', 'Corriente', '1000', ''],
        ['2026', '', '2026', 'Concejo', 'Corriente', '200', ''],
        ['control', '', '2026', 'Total', '', '1200', ''],
        ['Notas', '', '', '', '', '', 'Una nota inventada.']
      ],
      cortado: false, cortado_filas: false, cortado_columnas: false,
      fuentes: [
        { nombre: 'AVISO', columnas: ['AVISO IMPORTANTE'] },
        { nombre: '2026', columnas: ['anio', 'jurisdiccion', 'tipo_gasto', 'monto'] },
        { nombre: 'control', columnas: ['anio', 'jurisdiccion', 'monto'] },
        { nombre: 'Notas', columnas: ['detalle'] },
        { nombre: 'Vacía', columnas: [] }
      ]
    };
    const forma = formaDe(tabla);
    assert.equal(forma.hojas.length, 4);
    assert.deepEqual(armarBorrador({ tabla, forma }).entran, [1]);
  });

  it('dos hojas de un listado sin números (personas humanas y jurídicas) entran las dos, en una tabla', () => {
    const tabla = {
      columnas: ['hoja', 'cuit', 'razon_social'],
      filas: [
        ['Humanas', '20-11111111-1', 'Persona Inventada Uno'], ['Humanas', '27-22222222-2', 'Persona Inventada Dos'],
        ['Jurídicas', '30-33333333-3', 'Empresa Inventada SA']
      ],
      cortado: false, cortado_filas: false, cortado_columnas: false,
      fuentes: [{ nombre: 'Humanas', columnas: ['cuit', 'razon_social'] }, { nombre: 'Jurídicas', columnas: ['cuit', 'razon_social'] }]
    };
    const ficha = armarBorrador({ tabla, forma: formaDe(tabla) });
    assert.deepEqual(ficha.entran, [0, 1]);
    assert.deepEqual(ficha.tablas.map((t) => t.hojas), [[0, 1]]);
    assert.deepEqual(tiposDe(ficha), { cuit: 'codigo', razon_social: 'texto' });
  });

  it('sin la forma, la saca de la tabla; con algo raro, un borrador vacío (no tira)', () => {
    const { tabla, ficha } = abrir('serie-pasajeros');
    assert.deepEqual(armarBorrador({ tabla }), ficha);
    for (const raro of [undefined, null, {}, { tabla: null }, { tabla: { columnas: 'x', filas: 3, fuentes: [] } }]) {
      assert.deepEqual(armarBorrador(raro), { version: 1, entran: [], tablas: [] });
    }
  });

  it('todo borrador es una ficha válida, ya normalizada', () => {
    for (const nombre of ['serie-pasajeros', 'plantel', 'ejecucion', 'colectivos', 'listado-paradas']) {
      const { forma, ficha } = abrir(nombre);
      assert.deepEqual(validarFicha(copia(ficha), forma), { ok: true, ficha }, nombre);
    }
  });

  it('un «Qué es» del diccionario de más de 200 caracteres se corta', () => {
    const tabla = {
      columnas: ['hoja', 'anio', 'monto', 'hoja_2', 'campo', 'descripcion'],
      filas: [['Datos', '2026', '10', '', '', ''], ['Diccionario', '', '', 'Datos', 'monto', 'á'.repeat(250)]],
      cortado: false, cortado_filas: false, cortado_columnas: false,
      fuentes: [{ nombre: 'Datos', columnas: ['anio', 'monto'] }, { nombre: 'Diccionario', columnas: ['hoja_2', 'campo', 'descripcion'] }]
    };
    const ficha = armarBorrador({ tabla, forma: formaDe(tabla) });
    assert.equal(Array.from(columnaDe(ficha, 0, 'monto').que_es).length, 200);
    assert.equal(columnaDe(ficha, 0, 'monto').que_es_origen, 'diccionario');
  });
  it('con `entran`, las tablas de esas hojas (las que estaban en la ficha anterior: adaptarFicha); los lugares que no están, afuera', () => {
    const tabla = tablaDe('ejecucion');
    const forma = formaDe(tabla);
    const conTres = armarBorrador({ tabla, forma, entran: [3, 1, 2, 2, 99, -1, 'x'] });
    assert.deepEqual(conTres.entran, [1, 2, 3]);
    assert.deepEqual(conTres.tablas.map((t) => t.hojas), [[1], [2, 3]]);
    assert.deepEqual(conTres.tablas[0], armarBorrador({ tabla, forma }).tablas[0]);
    // Sin `entran` (o con algo que no es una lista), las del borrador
    assert.deepEqual(armarBorrador({ tabla, forma, entran: 'x' }), armarBorrador({ tabla, forma }));
  });
});

describe('aplicarPropuesta', () => {
  const propuestaDeColectivos = () => ({
    tablas: [{
      cada_fila: { una: 'un recorrido', varias: 'recorridos' },
      se_cuenta: { una: 'una línea de colectivo', varias: 'líneas de colectivo' },
      columnas: [
        { nombre: 'linea', que_es: 'La línea de colectivo.', unidad: null },
        { nombre: 'fid', que_es: 'El número del recorrido.', unidad: 'recorridos' },
        { nombre: 'no_existe', que_es: 'Nada.', unidad: null }
      ]
    }]
  });

  it('copia los nombres, los «Qué es» y las unidades con la marca de la IA, sin tocar la ficha que recibe', () => {
    const { ficha } = abrir('colectivos');
    const antes = copia(ficha);
    const conPropuesta = aplicarPropuesta(ficha, propuestaDeColectivos());
    assert.deepEqual(ficha, antes);
    const tabla = conPropuesta.tablas[0];
    assert.deepEqual(tabla.cada_fila, { una: 'un recorrido', varias: 'recorridos', origen: 'ia' });
    assert.deepEqual(tabla.se_cuenta, {
      tipo: 'filas', columna: null, una: 'una línea de colectivo', varias: 'líneas de colectivo', origen: 'ia'
    });
    assert.deepEqual(columnaDe(conPropuesta, 0, 'linea'), columna('linea', 'categoria', {
      que_es: 'La línea de colectivo.', que_es_origen: 'ia'
    }));
    // La unidad solo va en un Número
    assert.deepEqual(columnaDe(conPropuesta, 0, 'fid'), columna('fid', 'codigo', {
      que_es: 'El número del recorrido.', que_es_origen: 'ia'
    }));
    assert.deepEqual(columnaDe(conPropuesta, 0, 'sentido'), columna('sentido', 'categoria'));
  });

  it('solo donde el borrador tiene el valor por defecto: lo del diccionario y lo que cambió la persona quedan', () => {
    const { ficha } = abrir('ejecucion');
    ficha.tablas[1].cada_fila = { una: 'una partida', varias: 'partidas', origen: null };
    const conPropuesta = aplicarPropuesta(ficha, {
      tablas: [
        { cada_fila: { una: 'un concepto', varias: 'conceptos' }, se_cuenta: { una: 'un concepto', varias: 'conceptos' }, columnas: [] },
        {
          cada_fila: { una: 'un gasto', varias: 'gastos' },
          se_cuenta: { una: 'un gasto', varias: 'gastos' },
          columnas: [
            { nombre: 'presupuesto', que_es: 'Otro texto.', unidad: 'pesos' },
            { nombre: 'saldo', que_es: 'Lo que queda por gastar.', unidad: 'pesos' }
          ]
        }
      ]
    });
    assert.deepEqual(conPropuesta.tablas[0].cada_fila, { una: 'un concepto', varias: 'conceptos', origen: 'ia' });
    assert.deepEqual(conPropuesta.tablas[1].cada_fila, { una: 'una partida', varias: 'partidas', origen: null });
    assert.deepEqual(conPropuesta.tablas[1].se_cuenta.origen, 'ia');
    assert.deepEqual(columnaDe(conPropuesta, 1, 'presupuesto'), columna('presupuesto', 'numero', {
      se_suma: 'si', unidad: 'pesos', unidad_origen: 'ia', que_es: 'El crédito vigente de la partida.', que_es_origen: 'diccionario'
    }));
    assert.deepEqual(columnaDe(conPropuesta, 1, 'saldo'), columna('saldo', 'numero', {
      se_suma: 'si', unidad: 'pesos', unidad_origen: 'ia', que_es: 'Lo que queda por gastar.', que_es_origen: 'ia'
    }));
    assert.deepEqual(conPropuesta.tablas[2], ficha.tablas[2]);
  });

  it('una propuesta vacía o rara no cambia nada', () => {
    const { ficha } = abrir('serie-pasajeros');
    const conNombresVacios = { tablas: [{ cada_fila: { una: '', varias: 5 }, columnas: 'x' }] };
    for (const rara of [null, {}, { tablas: 'x' }, { tablas: [null] }, conNombresVacios]) {
      assert.deepEqual(aplicarPropuesta(ficha, rara), ficha);
    }
  });
});

describe('limpiarOrigenes', () => {
  it('saca las marcas de la IA al marcarla revisada; la del diccionario queda (dice de dónde salió)', () => {
    const { ficha } = abrir('ejecucion');
    const conPropuesta = aplicarPropuesta(ficha, {
      tablas: [{ cada_fila: { una: 'un concepto', varias: 'conceptos' }, se_cuenta: { una: 'un concepto', varias: 'conceptos' },
        columnas: [
          { nombre: 'rubro', que_es: 'El rubro.', unidad: null }, { nombre: 'presupuesto_anual', que_es: null, unidad: 'pesos' }
        ] }]
    });
    const limpia = limpiarOrigenes(conPropuesta);
    assert.deepEqual(limpia.tablas[0].cada_fila, { una: 'un concepto', varias: 'conceptos', origen: null });
    assert.equal(limpia.tablas[0].se_cuenta.origen, null);
    assert.deepEqual(columnaDe(limpia, 0, 'rubro'), columna('rubro', 'categoria', { que_es: 'El rubro.' }));
    assert.deepEqual(columnaDe(limpia, 0, 'presupuesto_anual'), columna('presupuesto_anual', 'numero', {
      se_suma: 'si', unidad: 'pesos', que_es: 'Lo presupuestado para todo el año.', que_es_origen: 'diccionario'
    }));
    assert.equal(conPropuesta.tablas[0].cada_fila.origen, 'ia');
  });
});

describe('validarFicha', () => {
  const base = () => {
    const { forma, ficha } = abrir('ejecucion');
    return { forma, ficha: copia(ficha) };
  };
  const errores = (ficha, forma) => {
    const resultado = validarFicha(ficha, forma);
    assert.equal(resultado.ok, false);
    return resultado.errores;
  };
  const M = MENSAJES_DE_LA_FICHA;

  it('los textos: 120 caracteres (contados con Array.from) valen y 121 no; «Qué es», 200; la aclaración, 300', () => {
    const { forma, ficha } = base();
    ficha.tablas[0].cada_fila.una = '😀'.repeat(120);
    ficha.tablas[0].columnas[4].que_es = 'q'.repeat(200);
    ficha.tablas[0].aclaracion = 'a'.repeat(300);
    assert.equal(validarFicha(copia(ficha), forma).ok, true);
    ficha.tablas[0].cada_fila.una = '😀'.repeat(121);
    ficha.tablas[0].columnas[4].que_es = 'q'.repeat(201);
    ficha.tablas[0].aclaracion = 'a'.repeat(301);
    ficha.tablas[1].columnas[6].unidad = 'u'.repeat(121);
    ficha.tablas[2].reglas = [{ columna: 'jurisdiccion', condicion: 'es', valor: 'v'.repeat(121) }];
    assert.deepEqual(errores(ficha, forma), [
      { campo: 'tablas.0.cada_fila.una', mensaje: M.texto },
      { campo: 'tablas.0.columnas.4.que_es', mensaje: M.que_es },
      { campo: 'tablas.0.aclaracion', mensaje: M.aclaracion },
      { campo: 'tablas.1.columnas.6.unidad', mensaje: M.texto },
      { campo: 'tablas.2.reglas.0.valor', mensaje: M.texto }
    ]);
  });

  it('hasta 10 reglas por tabla', () => {
    const { forma, ficha } = base();
    const regla = { columna: 'nivel', condicion: 'no_es', valor: 'Rubro' };
    ficha.tablas[0].reglas = Array.from({ length: 10 }, () => ({ ...regla }));
    assert.equal(validarFicha(copia(ficha), forma).ok, true);
    ficha.tablas[0].reglas.push({ ...regla });
    assert.deepEqual(errores(ficha, forma), [{ campo: 'tablas.0.reglas', mensaje: M.reglas }]);
  });

  it('una columna que no está en su tabla (una de otra tabla tampoco)', () => {
    const { forma, ficha } = base();
    ficha.tablas[0].reglas[0].columna = 'presupuesto';
    ficha.tablas[0].columna_nombre = 'saldo';
    ficha.tablas[1].fecha = { tipo: 'columna', columna: 'NIVEL' };
    ficha.tablas[1].se_cuenta = { ...ficha.tablas[1].se_cuenta, tipo: 'distintos', columna: 'jurisdiccion' };
    assert.deepEqual(errores(ficha, forma), [
      { campo: 'tablas.0.columna_nombre', mensaje: M.columna },
      { campo: 'tablas.0.reglas.0.columna', mensaje: M.columna },
      { campo: 'tablas.1.se_cuenta.columna', mensaje: M.columna },
      { campo: 'tablas.1.fecha.columna', mensaje: M.columna }
    ]);
  });

  it('las columnas de una tabla: una de más, una repetida y las que faltan', () => {
    const { forma, ficha } = base();
    ficha.tablas[2].columnas[0].nombre = 'nivel';
    ficha.tablas[2].columnas[2] = copia(ficha.tablas[2].columnas[1]);
    assert.deepEqual(errores(ficha, forma), [
      { campo: 'tablas.2.columnas.0.nombre', mensaje: M.columna },
      { campo: 'tablas.2.columnas.2.nombre', mensaje: M.columna_repetida },
      { campo: 'tablas.2.columnas', mensaje: M.faltan_columnas }
    ]);
  });

  it('una hoja fuera de la forma, en las que entran o en una tabla', () => {
    const { forma, ficha } = base();
    const conOtra = copia(ficha);
    conOtra.entran.push(7);
    assert.deepEqual(errores(conOtra, forma), [{ campo: 'entran.5', mensaje: M.hoja }]);
    const enTabla = copia(ficha);
    enTabla.tablas[0].hojas = [9];
    assert.deepEqual(errores(enTabla, forma), [{ campo: 'tablas.0.hojas.0', mensaje: M.hoja }]);
    const noEntero = copia(ficha);
    noEntero.entran[0] = '1';
    assert.deepEqual(errores(noEntero, forma), [{ campo: 'entran.0', mensaje: M.hoja }]);
  });

  it('dos tablas con la misma hoja, y una hoja repetida en las que entran', () => {
    const { forma, ficha } = base();
    const dosVeces = copia(ficha);
    dosVeces.tablas[2] = copia(ficha.tablas[1]);
    assert.deepEqual(errores(dosVeces, forma), [
      { campo: 'tablas.2.hojas.0', mensaje: M.hoja_repetida },
      { campo: 'tablas.2.hojas.1', mensaje: M.hoja_repetida },
      { campo: 'tablas.2.hojas.2', mensaje: M.hoja_repetida }
    ]);
    const repetida = copia(ficha);
    repetida.entran.push(2);
    assert.deepEqual(errores(repetida, forma), [{ campo: 'entran.5', mensaje: M.hoja_repetida }]);
  });

  it('las tablas tienen que ser las de las hojas que entran, agrupadas por sus columnas', () => {
    const { forma, ficha } = base();
    const sinConsolidado = copia(ficha);
    sinConsolidado.entran = [1, 2, 3, 4];
    assert.deepEqual(errores(sinConsolidado, forma), [{ campo: 'tablas', mensaje: M.tablas }]);
    const separadas = copia(ficha);
    separadas.tablas[1].hojas = [2, 3];
    assert.deepEqual(errores(separadas, forma), [{ campo: 'tablas', mensaje: M.tablas }]);
    const sinHojas = copia(ficha);
    sinHojas.entran = [];
    sinHojas.tablas = [];
    assert.deepEqual(errores(sinHojas, forma), [{ campo: 'entran', mensaje: M.entran }]);
  });

  it('un tipo, un «se suma», un formato, una condición o un tipo de cuenta fuera de la lista', () => {
    const { forma, ficha } = base();
    ficha.tablas[1].columnas[3].tipo = 'moneda';
    ficha.tablas[1].columnas[6].se_suma = 'a veces';
    ficha.tablas[1].columnas[7].formato = 'ingles';
    ficha.tablas[0].reglas[0].condicion = 'mayor';
    ficha.tablas[2].se_cuenta.tipo = 'sumas';
    ficha.tablas[2].fecha = { tipo: 'semana', columna: 'jurisdiccion' };
    ficha.tablas[2].columnas[0].que_es_origen = 'otro';
    assert.deepEqual(errores(ficha, forma), [
      { campo: 'tablas.0.reglas.0.condicion', mensaje: M.opcion },
      { campo: 'tablas.1.columnas.3.tipo', mensaje: M.opcion },
      { campo: 'tablas.1.columnas.6.se_suma', mensaje: M.opcion },
      { campo: 'tablas.1.columnas.7.formato', mensaje: M.opcion },
      { campo: 'tablas.2.se_cuenta.tipo', mensaje: M.opcion },
      { campo: 'tablas.2.fecha.tipo', mensaje: M.opcion },
      { campo: 'tablas.2.columnas.0.que_es_origen', mensaje: M.opcion }
    ]);
  });

  it('lo obligatorio: los nombres de la fila y de lo que se cuenta, la columna de los distintos, el valor de una regla', () => {
    const { forma, ficha } = base();
    ficha.tablas[0].cada_fila.una = '   ';
    ficha.tablas[0].se_cuenta = { tipo: 'distintos', columna: null, una: 'un concepto', varias: null, origen: null };
    ficha.tablas[0].reglas[0] = { columna: 'nivel', condicion: 'es', valor: '' };
    ficha.tablas[1].fecha = { tipo: 'anio_mes', anio: null, mes: null };
    ficha.tablas[1].columnas[6].se_suma = null;
    assert.deepEqual(errores(ficha, forma), [
      { campo: 'tablas.0.cada_fila.una', mensaje: M.falta },
      { campo: 'tablas.0.se_cuenta.columna', mensaje: M.falta },
      { campo: 'tablas.0.se_cuenta.varias', mensaje: M.falta },
      { campo: 'tablas.0.reglas.0.valor', mensaje: M.falta },
      { campo: 'tablas.1.fecha.anio', mensaje: M.falta },
      { campo: 'tablas.1.columnas.6.se_suma', mensaje: M.opcion }
    ]);
  });

  it('la fecha va con su tipo: una columna de Fecha, o el año (y el mes) entre los Códigos de la ficha', () => {
    const { forma, ficha } = abrir('plantel');
    const conMonto = copia(ficha);
    conMonto.tablas[0].fecha = { tipo: 'columna', columna: 'cantidad_agentes' };
    assert.deepEqual(errores(conMonto, forma), [{ campo: 'tablas.0.fecha.columna', mensaje: M.fecha_columna }]);
    const conAnioMal = copia(ficha);
    conAnioMal.tablas[0].fecha = { tipo: 'anio_mes', anio: 'jurisdiccion', mes: 'fecha_corte' };
    assert.deepEqual(errores(conAnioMal, forma), [
      { campo: 'tablas.0.fecha.anio', mensaje: M.fecha_codigo }, { campo: 'tablas.0.fecha.mes', mensaje: M.fecha_codigo }
    ]);
    // Vale el tipo que dice la ficha, no el del borrador
    const conAnioBien = copia(ficha);
    conAnioBien.tablas[0].columnas.find((c) => c.nombre === 'boletin_oficial').tipo = 'codigo';
    conAnioBien.tablas[0].fecha = { tipo: 'anio_mes', anio: 'boletin_oficial', mes: null };
    assert.equal(validarFicha(conAnioBien, forma).ok, true);
    const otraFecha = copia(ficha);
    otraFecha.tablas[0].columnas.find((c) => c.nombre === 'boletin_oficial').tipo = 'fecha';
    otraFecha.tablas[0].fecha = { tipo: 'columna', columna: 'boletin_oficial' };
    assert.equal(validarFicha(otraFecha, forma).ok, true);
  });

  it('un error por campo, aunque tenga más de un problema, y nunca tira', () => {
    const { forma, ficha } = base();
    ficha.tablas[0].cada_fila = 'una fila';
    ficha.tablas[0].columnas[0] = null;
    ficha.tablas[1].reglas = 'ninguna';
    ficha.tablas[2].columnas[1].que_es = 5;
    const lista = errores(ficha, forma);
    assert.deepEqual(lista, [
      { campo: 'tablas.0.cada_fila', mensaje: M.dato },
      { campo: 'tablas.0.columnas.0', mensaje: M.dato },
      { campo: 'tablas.0.columnas', mensaje: M.faltan_columnas },
      { campo: 'tablas.1.reglas', mensaje: M.dato },
      { campo: 'tablas.2.columnas.1.que_es', mensaje: M.dato }
    ]);
    assert.equal(new Set(lista.map((e) => e.campo)).size, lista.length);
    assert.deepEqual(validarFicha(null, forma), { ok: false, errores: [{ campo: 'ficha', mensaje: M.ficha }] });
    assert.deepEqual(validarFicha([], forma), { ok: false, errores: [{ campo: 'ficha', mensaje: M.ficha }] });
    assert.deepEqual(validarFicha({ ...ficha, version: 2 }, forma).errores[0], { campo: 'version', mensaje: M.version });
    assert.deepEqual(validarFicha({ version: 1, entran: 'x', tablas: {} }, forma).errores, [
      { campo: 'entran', mensaje: M.entran }, { campo: 'tablas', mensaje: M.dato }
    ]);
    for (const formaRara of [null, {}, { hojas: [null, 5] }]) {
      assert.equal(validarFicha(copia(base().ficha), formaRara).ok, false);
    }
  });

  it('normaliza: recorta, vacío es null, ordena las hojas que entran y deja solo lo que va con cada tipo', () => {
    const { forma, ficha } = base();
    ficha.entran = [5, 1, 3, 2, 4];
    ficha.tablas[0].cada_fila.una = '  un concepto  ';
    ficha.tablas[0].aclaracion = '   ';
    ficha.tablas[0].reglas.push({ columna: 'concepto', condicion: 'vacia', valor: 'algo' });
    ficha.tablas[0].columnas[1] = {
      ...ficha.tablas[0].columnas[1], se_suma: 'si', unidad: 'pesos', unidad_origen: 'ia', formato: 'coma', se_filtra_siempre: 'true'
    };
    ficha.tablas[0].columnas[0].se_filtra_siempre = true;
    ficha.tablas[0].columnas[4] = { ...ficha.tablas[0].columnas[4], unidad: '  pesos ', unidad_origen: 'ia', que_es: '', otra: 'x' };
    ficha.tablas[1].se_cuenta.columna = 'nivel';
    ficha.tablas[1].otra = 'x';
    const resultado = validarFicha(ficha, forma);
    assert.equal(resultado.ok, true);
    const normal = resultado.ficha;
    assert.deepEqual(normal.entran, [1, 2, 3, 4, 5]);
    assert.equal(normal.tablas[0].cada_fila.una, 'un concepto');
    assert.equal(normal.tablas[0].aclaracion, null);
    assert.deepEqual(normal.tablas[0].reglas[1], { columna: 'concepto', condicion: 'vacia', valor: null });
    assert.deepEqual(normal.tablas[0].columnas[0], columna('nivel', 'categoria', {
      se_filtra_siempre: true, que_es: 'Nivel de la fila: rubro, subrubro, concepto o total.', que_es_origen: 'diccionario'
    }));
    assert.deepEqual(normal.tablas[0].columnas[1], columna('rubro', 'categoria'));
    assert.deepEqual(normal.tablas[0].columnas[4], columna('ejecucion_del_anio', 'numero', {
      se_suma: 'si', unidad: 'pesos', unidad_origen: 'ia'
    }));
    assert.equal(normal.tablas[1].se_cuenta.columna, null);
    assert.equal(Object.hasOwn(normal.tablas[1], 'otra'), false);
  });
});

// La ficha de un archivo cuya forma cambió, para revisarla en la pestaña (spec 2.4 y 4.3): sobre el borrador de hoy, con lo
// que la anterior decía de lo que sigue
describe('adaptarFicha (la forma del archivo cambió)', () => {
  const FILAS = [['2025-01', 'Línea Inventada 1', '1200', '10'], ['2025-02', 'Línea Inventada 2', '800', '12']];
  const ANTES = csv(['periodo', 'linea', 'pasajeros', 'tarifa'], FILAS);
  // La de hoy: `tarifa` ya no está y `boletos` es nueva
  const HOY = csv(['periodo', 'linea', 'pasajeros', 'boletos'], FILAS);
  const revisada = (cambiar = () => {}) => {
    const forma = formaDe(ANTES);
    const ficha = copia(armarBorrador({ tabla: ANTES, forma }));
    const [tabla] = ficha.tablas;
    tabla.cada_fila = { una: 'un registro', varias: 'registros', origen: null };
    tabla.se_cuenta = { tipo: 'distintos', columna: 'linea', una: 'una línea', varias: 'líneas', origen: 'ia' };
    tabla.columna_nombre = 'linea';
    tabla.reglas = [{ columna: 'tarifa', condicion: 'vacia', valor: null }, { columna: 'linea', condicion: 'es', valor: 'Total' }];
    tabla.aclaracion = 'Datos inventados.';
    Object.assign(columnaDe(ficha, 0, 'pasajeros'), { unidad: 'pasajeros', que_es: 'Los pasajeros del mes.', que_es_origen: 'ia' });
    Object.assign(columnaDe(ficha, 0, 'linea'), { se_filtra_siempre: true, que_es: 'La línea de colectivo.' });
    cambiar(ficha);
    const validada = validarFicha(ficha, forma);
    assert.ok(validada.ok, JSON.stringify(validada.errores));
    return validada.ficha;
  };
  const FORMA_ANTES = formaDe(ANTES);
  const deHoy = (tabla = HOY) => {
    const forma = formaDe(tabla);
    return { tabla, forma, borrador: armarBorrador({ tabla, forma }) };
  };

  it('conserva los nombres, la aclaración, lo de cada columna que sigue y lo que nombra columnas que siguen; lo nuevo, del borrador', () => {
    const ficha = revisada();
    const { tabla: hoy, forma, borrador } = deHoy();
    const antes = copia(ficha);
    const adaptada = adaptarFicha({ ficha, formaAnterior: FORMA_ANTES, tabla: hoy, forma });
    assert.deepEqual(ficha, antes, 'no cambia la ficha que recibe');
    assert.ok(validarFicha(adaptada, forma).ok, 'se puede guardar contra la forma de hoy');
    const [tabla] = adaptada.tablas;
    const [vieja] = ficha.tablas;
    assert.deepEqual(adaptada.entran, [0]);
    assert.deepEqual(tabla.hojas, [0]);
    assert.deepEqual(tabla.cada_fila, vieja.cada_fila);
    assert.deepEqual(tabla.se_cuenta, vieja.se_cuenta);
    assert.equal(tabla.columna_nombre, 'linea');
    assert.deepEqual(tabla.fecha, vieja.fecha);
    assert.equal(tabla.aclaracion, 'Datos inventados.');
    // La regla de la columna que ya no está se va
    assert.deepEqual(tabla.reglas, [{ columna: 'linea', condicion: 'es', valor: 'Total' }]);
    assert.deepEqual(tabla.columnas.map((c) => c.nombre), ['periodo', 'linea', 'pasajeros', 'boletos']);
    for (const nombre of ['periodo', 'linea', 'pasajeros']) assert.deepEqual(columnaDe(adaptada, 0, nombre), columnaDe(ficha, 0, nombre));
    assert.deepEqual(columnaDe(adaptada, 0, 'boletos'), columnaDe(borrador, 0, 'boletos'));
  });

  it('lo que nombraba una columna que ya no está (la fecha, los distintos, la que nombra cada fila) vuelve a lo del borrador', () => {
    const ficha = revisada((f) => {
      f.tablas[0].se_cuenta = { tipo: 'distintos', columna: 'tarifa', una: 'una tarifa', varias: 'tarifas', origen: null };
      f.tablas[0].columna_nombre = 'tarifa';
    });
    // `periodo` pasa a llamarse `mes_del_registro`: la fecha de antes ya no está
    const otra = csv(['mes_del_registro', 'linea', 'pasajeros', 'tarifa'], FILAS);
    const { forma, borrador } = deHoy(otra);
    const adaptada = adaptarFicha({ ficha, formaAnterior: FORMA_ANTES, tabla: otra, forma });
    const [tabla] = adaptada.tablas;
    assert.ok(validarFicha(adaptada, forma).ok);
    assert.deepEqual(tabla.fecha, borrador.tablas[0].fecha);
    assert.deepEqual(tabla.se_cuenta, ficha.tablas[0].se_cuenta, 'tarifa sigue: los distintos de tarifa también');
    assert.equal(tabla.columna_nombre, 'tarifa');
    assert.deepEqual(tabla.cada_fila, ficha.tablas[0].cada_fila);

    const sinTarifa = csv(['periodo', 'linea', 'pasajeros'], FILAS.map((fila) => fila.slice(0, 3)));
    const deSinTarifa = deHoy(sinTarifa);
    const sinLaColumna = adaptarFicha({ ficha, formaAnterior: FORMA_ANTES, tabla: sinTarifa, forma: deSinTarifa.forma });
    assert.ok(validarFicha(sinLaColumna, deSinTarifa.forma).ok);
    assert.deepEqual(sinLaColumna.tablas[0].se_cuenta, deSinTarifa.borrador.tablas[0].se_cuenta);
    assert.equal(sinLaColumna.tablas[0].columna_nombre, deSinTarifa.borrador.tablas[0].columna_nombre);
    assert.deepEqual(sinLaColumna.tablas[0].fecha, ficha.tablas[0].fecha);
  });

  it('una fecha que no cierra con los tipos de la ficha (la del borrador, sobre una columna que la persona dijo que es Texto) no va', () => {
    const conAlta = csv(['periodo', 'linea', 'pasajeros', 'alta'], FILAS.map((fila) => [...fila.slice(0, 3), '2025-01-15']));
    const formaVieja = formaDe(conAlta);
    const vieja = copia(armarBorrador({ tabla: conAlta, forma: formaVieja }));
    vieja.tablas[0].fecha = { tipo: 'columna', columna: 'periodo' };
    Object.assign(columnaDe(vieja, 0, 'periodo'), { tipo: 'fecha' });
    Object.assign(columnaDe(vieja, 0, 'alta'), { tipo: 'texto' });
    const validada = validarFicha(vieja, formaVieja);
    assert.ok(validada.ok, JSON.stringify(validada.errores));
    // Hoy `periodo` ya no está: el borrador toma `alta` como la fecha, pero para la ficha `alta` es Texto
    const sinPeriodo = csv(['alta', 'linea', 'pasajeros'], FILAS.map((fila) => ['2025-01-15', fila[1], fila[2]]));
    const { forma, borrador } = deHoy(sinPeriodo);
    assert.deepEqual(borrador.tablas[0].fecha, { tipo: 'columna', columna: 'alta' });
    const adaptada = adaptarFicha({ ficha: validada.ficha, formaAnterior: formaVieja, tabla: sinPeriodo, forma });
    assert.ok(validarFicha(adaptada, forma).ok);
    assert.equal(columnaDe(adaptada, 0, 'alta').tipo, 'texto');
    assert.equal(adaptada.tablas[0].fecha, null);
    // Una fecha anterior en null (la persona no eligió ninguna) también se conserva
    const sinFecha = revisada((f) => { f.tablas[0].fecha = null; });
    assert.equal(adaptarFicha({ ficha: sinFecha, formaAnterior: FORMA_ANTES, tabla: HOY, forma: formaDe(HOY) }).tablas[0].fecha, null);
  });

  it('sin una ficha anterior que se pueda leer, el borrador', () => {
    const { tabla, forma, borrador } = deHoy();
    for (const rara of [null, undefined, 'ficha', {}, { tablas: 'x' }]) {
      assert.deepEqual(adaptarFicha({ ficha: rara, formaAnterior: FORMA_ANTES, tabla, forma }), borrador, String(rara));
    }
    assert.deepEqual(adaptarFicha({ ficha: { version: 1, entran: [0], tablas: [null] }, formaAnterior: FORMA_ANTES, tabla, forma }),
      borrador);
    // Sin la forma anterior (una forma guardada que no se puede leer), las hojas que entran son las del borrador
    assert.deepEqual(adaptarFicha({ ficha: revisada(), formaAnterior: null, tabla, forma }).entran, borrador.entran);
  });

  // Un libro de varias hojas (Ruling 31, 1): la persona sacó Gastos_Consolidado, que repite a las otras tres; si otra hoja
  // cambia, no puede volver a entrar sola (una ficha revisada sumaría dos veces los gastos)
  it('las hojas que entran: las que siguen con su nombre y sus columnas, como las dejó la persona; las que cambiaron, como el borrador', () => {
    const antes = tablaDe('ejecucion');
    const formaAntes = formaDe(antes);
    const borradorAntes = armarBorrador({ tabla: antes, forma: formaAntes });
    assert.deepEqual(borradorAntes.entran, [1, 2, 3, 4, 5], 'el borrador deja entrar a Gastos_Consolidado');
    const ficha = copia(borradorAntes);
    ficha.entran = [1, 2, 3, 4];
    ficha.tablas = ficha.tablas.filter((tabla) => !tabla.hojas.includes(5));
    ficha.tablas[0].cada_fila = { una: 'un concepto', varias: 'conceptos', origen: null };
    ficha.tablas[1].cada_fila = { una: 'una partida', varias: 'partidas', origen: null };
    const revisadaAntes = validarFicha(ficha, formaAntes);
    assert.ok(revisadaAntes.ok, JSON.stringify(revisadaAntes.errores));

    // Una columna nueva en una hoja: la tabla del lector la suma al final, con dato solo en las filas de esa hoja
    const conColumnaEn = (tabla, hoja, columna, valor) => ({
      ...tabla,
      columnas: [...tabla.columnas, columna],
      filas: tabla.filas.map((fila) => [...fila, fila[0] === hoja ? valor : '']),
      fuentes: tabla.fuentes.map((fuente) => (fuente.nombre === hoja ? { ...fuente, columnas: [...fuente.columnas, columna] } : fuente))
    });

    // Cambió Ingresos: Gastos_Consolidado no cambió, y sigue afuera
    const hoy = conColumnaEn(antes, 'Ingresos', 'observacion', 'Sin observaciones');
    const forma = formaDe(hoy);
    assert.deepEqual(armarBorrador({ tabla: hoy, forma }).entran, [1, 2, 3, 4, 5]);
    const adaptada = adaptarFicha({ ficha: revisadaAntes.ficha, formaAnterior: formaAntes, tabla: hoy, forma });
    assert.ok(validarFicha(adaptada, forma).ok);
    assert.deepEqual(adaptada.entran, [1, 2, 3, 4]);
    assert.deepEqual(adaptada.tablas.map((tabla) => tabla.hojas), [[1], [2, 3, 4]]);
    assert.deepEqual(adaptada.tablas[0].cada_fila, { una: 'un concepto', varias: 'conceptos', origen: null });
    assert.deepEqual(adaptada.tablas[1].cada_fila, { una: 'una partida', varias: 'partidas', origen: null });
    assert.ok(columnaDe(adaptada, 0, 'observacion') !== undefined, 'la columna nueva, del borrador');

    // Cambió la misma Gastos_Consolidado: ya no es la hoja que la persona miró, y decide el borrador
    const otroHoy = conColumnaEn(antes, 'Gastos_Consolidado', 'observacion', 'Sin observaciones');
    const otraForma = formaDe(otroHoy);
    const conLaQueCambio = adaptarFicha({ ficha: revisadaAntes.ficha, formaAnterior: formaAntes, tabla: otroHoy, forma: otraForma });
    assert.deepEqual(conLaQueCambio.entran, [1, 2, 3, 4, 5]);
    assert.deepEqual(conLaQueCambio.tablas.map((tabla) => tabla.hojas), [[1], [2, 3, 4], [5]]);
    assert.deepEqual(conLaQueCambio.tablas[1].cada_fila, { una: 'una partida', varias: 'partidas', origen: null });
  });
});

// Qué hoja de antes es cada hoja de hoy (Ruling 34): por el nombre y las columnas, en cualquier lugar; si no, por las columnas
// cuando hay una sola así de cada lado; si no, decide el borrador. La tabla toma lo suyo de la tabla anterior de esa hoja
describe('adaptarFicha: qué hoja de antes es cada hoja de hoy', () => {
  // Un libro inventado como lo devuelve el lector: la columna `hoja` primero y una fuente por hoja (`[nombre, columnas, filas]`)
  const libro = (hojas) => {
    const columnas = ['hoja', ...new Set(hojas.flatMap(([, deLaHoja]) => deLaHoja))];
    const filas = hojas.flatMap(([nombre, deLaHoja, filasDeLaHoja]) => filasDeLaHoja.map((fila) => columnas.map((columna, k) => {
      if (k === 0) return nombre;
      return deLaHoja.includes(columna) ? String(fila[deLaHoja.indexOf(columna)]) : '';
    })));
    return {
      columnas, filas, cortado: false, cortado_filas: false, cortado_columnas: false,
      fuentes: hojas.map(([nombre, deLaHoja]) => ({ nombre, columnas: [...deLaHoja] }))
    };
  };
  const INGRESOS = ['Ingresos', ['concepto', 'monto'], [['Tasas inventadas', 100], ['Multas inventadas', 50], ['Derechos inventados', 30]]];
  const GASTOS_A = ['Gastos_A', ['partida', 'gastado'], [['Personal', 80], ['Obras', 40], ['Servicios', 20]]];
  const GASTOS_B = ['Gastos_B', ['partida', 'gastado'], [['Personal', 60], ['Obras', 10], ['Servicios', 5]]];
  const CONSOLIDADO = ['Consolidado', ['jurisdiccion', 'gastado'], [['Jurisdicción A', 140], ['Jurisdicción B', 75]]];
  const NOTAS = ['Notas', ['nota'], [['Una nota inventada'], ['Otra nota inventada']]];
  const renombrada = ([, columnas, filas], nombre) => [nombre, columnas, filas];
  const conColumna = ([nombre, columnas, filas], columna) => [nombre, [...columnas, columna], filas.map((fila) => [...fila, 'Sin dato'])];
  const ANTES = libro([INGRESOS, GASTOS_A, GASTOS_B, CONSOLIDADO]);
  const FORMA_ANTES = formaDe(ANTES);
  const NOMBRES = Object.freeze({
    ingreso: { una: 'un ingreso', varias: 'ingresos', origen: null },
    gasto: { una: 'un gasto', varias: 'gastos', origen: null },
    jurisdiccion: { una: 'una jurisdicción', varias: 'jurisdicciones', origen: null }
  });
  // La ficha que revisó la persona: los nombres de cada tabla y, con `sinConsolidado`, Consolidado afuera (repite a los gastos)
  const revisada = ({ sinConsolidado = true } = {}) => {
    const ficha = copia(armarBorrador({ tabla: ANTES, forma: FORMA_ANTES }));
    assert.deepEqual(ficha.tablas.map((tabla) => tabla.hojas), [[0], [1, 2], [3]]);
    [NOMBRES.ingreso, NOMBRES.gasto, NOMBRES.jurisdiccion].forEach((nombres, t) => { ficha.tablas[t].cada_fila = { ...nombres }; });
    ficha.tablas[1].aclaracion = 'Los gastos son inventados.';
    if (sinConsolidado) {
      ficha.entran = [0, 1, 2];
      ficha.tablas = ficha.tablas.slice(0, 2);
    }
    const validada = validarFicha(ficha, FORMA_ANTES);
    assert.ok(validada.ok, JSON.stringify(validada.errores));
    return validada.ficha;
  };
  const adaptar = (ficha, hojas) => {
    const tabla = libro(hojas);
    const forma = formaDe(tabla);
    const adaptada = adaptarFicha({ ficha, formaAnterior: FORMA_ANTES, tabla, forma });
    assert.ok(validarFicha(adaptada, forma).ok);
    return { adaptada, forma, borrador: armarBorrador({ tabla, forma }) };
  };
  const nombresDe = (ficha) => ficha.tablas.map((tabla) => tabla.cada_fila.una);

  it('una hoja nueva adelante corre las demás: Consolidado sigue afuera, y cada tabla con sus nombres', () => {
    const { adaptada, forma } = adaptar(revisada(), [NOTAS, INGRESOS, GASTOS_A, GASTOS_B, CONSOLIDADO]);
    assert.equal(forma.hojas[4].nombre, 'Consolidado');
    assert.deepEqual(adaptada.entran, [1, 2, 3]);
    assert.deepEqual(adaptada.tablas.map((tabla) => tabla.hojas), [[1], [2, 3]]);
    assert.deepEqual(nombresDe(adaptada), ['un ingreso', 'un gasto']);
    assert.equal(adaptada.tablas[1].aclaracion, 'Los gastos son inventados.');
  });

  it('dos hojas con las mismas columnas se reconocen por su nombre: la que la persona sacó sigue afuera aunque todo se corra', () => {
    // La persona sacó Gastos_B (además de Consolidado); hoy hay una hoja nueva adelante
    const ficha = revisada();
    ficha.entran = [0, 1];
    ficha.tablas[1].hojas = [1];
    const validada = validarFicha(ficha, FORMA_ANTES);
    assert.ok(validada.ok, JSON.stringify(validada.errores));
    const { adaptada } = adaptar(validada.ficha, [NOTAS, INGRESOS, GASTOS_A, GASTOS_B, CONSOLIDADO]);
    assert.deepEqual(adaptada.entran, [1, 2]);
    assert.deepEqual(adaptada.tablas.map((tabla) => tabla.hojas), [[1], [2]]);
    assert.deepEqual(nombresDe(adaptada), ['un ingreso', 'un gasto']);
  });

  it('una hoja que ya no está, antes de las otras: Consolidado sigue afuera', () => {
    const { adaptada } = adaptar(revisada(), [GASTOS_A, GASTOS_B, CONSOLIDADO]);
    assert.deepEqual(adaptada.entran, [0, 1]);
    assert.deepEqual(adaptada.tablas.map((tabla) => tabla.hojas), [[0, 1]]);
    assert.deepEqual(nombresDe(adaptada), ['un gasto']);
  });

  it('una hoja renombrada con las mismas columnas, únicas: es la misma (Consolidado renombrado sigue afuera)', () => {
    const { adaptada } = adaptar(revisada(), [NOTAS, INGRESOS, GASTOS_A, GASTOS_B, renombrada(CONSOLIDADO, 'Total por jurisdicción')]);
    assert.deepEqual(adaptada.entran, [1, 2, 3]);
    assert.deepEqual(nombresDe(adaptada), ['un ingreso', 'un gasto']);
  });

  it('dos hojas renombradas con las mismas columnas no se pueden reconocer: decide el borrador, también los nombres', () => {
    const hojas = [
      conColumna(INGRESOS, 'observacion'), renombrada(GASTOS_A, 'Gastos A 2027'), renombrada(GASTOS_B, 'Gastos B 2027'), CONSOLIDADO
    ];
    // La persona había sacado Gastos_B, además de Consolidado
    const ficha = revisada();
    ficha.entran = [0, 1];
    ficha.tablas[1].hojas = [1];
    const validada = validarFicha(ficha, FORMA_ANTES);
    assert.ok(validada.ok, JSON.stringify(validada.errores));
    const { adaptada, borrador } = adaptar(validada.ficha, hojas);
    // Las dos de gastos, como el borrador (adentro); Consolidado, reconocido por su nombre y sus columnas, afuera
    assert.deepEqual(adaptada.entran, [0, 1, 2]);
    assert.deepEqual(adaptada.tablas.map((tabla) => tabla.hojas), [[0], [1, 2]]);
    assert.deepEqual(adaptada.tablas[1].cada_fila, borrador.tablas[1].cada_fila);
    assert.equal(adaptada.tablas[1].aclaracion, null);
    // Ingresos cambió, pero se reconoce por su nombre: sus nombres siguen (y si entra, lo decide el borrador)
    assert.deepEqual(adaptada.tablas[0].cada_fila, NOMBRES.ingreso);
  });

  it('una hoja que se separa de su grupo toma los nombres de su propia tabla, nunca los de la tabla del mismo lugar', () => {
    // Con Consolidado adentro: las tablas de antes son Ingresos, los dos gastos y Consolidado
    const { adaptada } = adaptar(revisada({ sinConsolidado: false }), [INGRESOS, GASTOS_A, conColumna(GASTOS_B, 'observacion'), CONSOLIDADO]);
    assert.deepEqual(adaptada.tablas.map((tabla) => tabla.hojas), [[0], [1], [2], [3]]);
    assert.deepEqual(nombresDe(adaptada), ['un ingreso', 'un gasto', 'un gasto', 'una jurisdicción']);
  });

  it('el libro del portal (el de la revisión): con una hoja adelante o una que ya no está, Gastos_Consolidado sigue afuera', () => {
    const fixture = tablaDe('ejecucion');
    const formaFixture = formaDe(fixture);
    const ficha = copia(armarBorrador({ tabla: fixture, forma: formaFixture }));
    ficha.entran = [1, 2, 3, 4];
    ficha.tablas = ficha.tablas.filter((tabla) => !tabla.hojas.includes(5));
    const validada = validarFicha(ficha, formaFixture);
    assert.ok(validada.ok);
    const conNotas = {
      ...fixture,
      columnas: [...fixture.columnas, 'nota'],
      filas: [['Notas', ...fixture.columnas.slice(1).map(() => ''), 'Una nota inventada'], ...fixture.filas.map((fila) => [...fila, ''])],
      fuentes: [{ nombre: 'Notas', columnas: ['nota'] }, ...fixture.fuentes]
    };
    const sinIngresos = { ...fixture, filas: fixture.filas.filter((fila) => fila[0] !== 'Ingresos'),
      fuentes: fixture.fuentes.filter((fuente) => fuente.nombre !== 'Ingresos') };
    for (const hoy of [conNotas, sinIngresos]) {
      const forma = formaDe(hoy);
      const adaptada = adaptarFicha({ ficha: validada.ficha, formaAnterior: formaFixture, tabla: hoy, forma });
      const consolidado = forma.hojas.findIndex((hoja) => hoja.nombre === 'Gastos_Consolidado');
      assert.ok(!adaptada.entran.includes(consolidado), JSON.stringify(adaptada.entran));
    }
  });
});

// Las hojas con las mismas columnas que otra se reconocen por su nombre también en la forma (spec 6.2 y Ruling 35): si no, un
// cambio de orden entre ellas dejaría la ficha sumando por el lugar una hoja que no es
describe('mismaForma y motivoDelCambio con hojas que repiten sus columnas', () => {
  const hoja = (nombre, columnas) => ({ nombre, columnas });
  const P = ['partida', 'gastado'];
  const A = hoja('Gastos_A', P);
  const B = hoja('Gastos_B', P);
  const T = hoja('Gastos_Total', P);
  const ING = hoja('Ingresos', ['concepto', 'monto']);
  const CONS = hoja('Consolidado', ['jurisdiccion', 'gastado']);
  const forma = (...hojas) => ({ hojas });

  it('un cambio de orden o de nombre entre hojas con las mismas columnas es otra forma, con un motivo que lo dice', () => {
    assert.equal(mismaForma(forma(A, B, T), forma(T, A, B)), false);
    assert.equal(motivoDelCambio(forma(A, B, T), forma(T, A, B)), 'Cambió: las hojas cambiaron de lugar');
    assert.equal(mismaForma(forma(ING, A, B, CONS), forma(ING, B, A, CONS)), false);
    assert.equal(mismaForma(forma(A, B), forma(hoja('Gastos_X', P), B)), false);
    assert.equal(motivoDelCambio(forma(A, B), forma(hoja('Gastos_X', P), B)), 'Cambió: hoja Gastos_A ahora se llama Gastos_X');
    // En cualquier orden de las columnas: son las que agruparTablas junta en una tabla
    const otroOrden = hoja('Gastos_B', ['gastado', 'partida']);
    assert.equal(mismaForma(forma(A, otroOrden), forma(hoja('Gastos_X', P), otroOrden)), false);
    // Lo que no cambia sigue igual
    assert.equal(mismaForma(forma(A, B, T), forma(A, B, T)), true);
  });

  // Entre las hojas que repiten sus columnas se comparan los nombres como conjuntos (Ruling 44): por lugar, el motivo decía
  // «hoja 2026 ahora se llama 2027» de un archivo que sumó 2027 y sacó 2024
  it('motivoDelCambio compara los nombres como conjuntos: hoja nueva, la que ya no está, el cambio de lugar y el renombre uno a uno', () => {
    const anio = (nombre) => hoja(nombre, P);
    assert.equal(motivoDelCambio(forma(anio('2024'), anio('2025'), anio('2026')), forma(anio('2025'), anio('2026'), anio('2027'))),
      'Cambió: hoja nueva 2027; ya no está la hoja 2024');
    // Una hoja nueva adelante: las otras no cambiaron de nombre ni de orden entre ellas
    assert.equal(motivoDelCambio(forma(anio('2024'), anio('2025')), forma(anio('Resumen'), anio('2024'), anio('2025'))), 'Cambió: hoja nueva Resumen');
    assert.equal(motivoDelCambio(forma(anio('2024'), anio('2025')), forma(anio('2025'), anio('2024'), anio('Resumen'))),
      'Cambió: hoja nueva Resumen; las hojas cambiaron de lugar');
    assert.equal(motivoDelCambio(forma(A, B, T), forma(A, T, B)), 'Cambió: las hojas cambiaron de lugar');
    // «Ahora se llama», solo en el mismo lugar, si la de antes ya no está y la de hoy no estaba
    assert.equal(motivoDelCambio(forma(A, B, T), forma(hoja('Gastos_X', P), hoja('Gastos_Y', P), T)),
      'Cambió: hoja Gastos_A ahora se llama Gastos_X; hoja Gastos_B ahora se llama Gastos_Y');
    assert.equal(motivoDelCambio(forma(A, B), forma(B, hoja('Gastos_X', P))), 'Cambió: hoja nueva Gastos_X; ya no está la hoja Gastos_A');
    // Una columna nueva en una de ellas sigue dicha en su hoja
    assert.equal(motivoDelCambio(forma(A, B), forma(A, hoja('Gastos_B', [...P, 'vigente']))), 'Cambió: columna nueva vigente en Gastos_B');
  });

  it('los nombres de las hojas que no repiten sus columnas siguen sin compararse', () => {
    // Una hoja con el nombre del año, el XLSX de una hoja y su CSV gemelo, y un renombre de una hoja con columnas únicas
    assert.equal(mismaForma(forma(hoja('2026', P)), forma(hoja('2027', P))), true);
    assert.equal(mismaForma(forma(hoja('Hoja1', P)), forma(hoja(null, P))), true);
    assert.equal(mismaForma(forma(ING, A, B, CONS), forma(hoja('Ingresos 2027', ING.columnas), A, B, hoja('Total', CONS.columnas))), true);
  });

  it('adaptarFicha con el cambio de orden: la hoja que la persona sacó sigue afuera, reconocida por su nombre', () => {
    const libroDe = (hojas) => ({
      columnas: ['hoja', ...P],
      filas: hojas.flatMap(({ nombre }, k) => [[nombre, 'Personal', String(80 + k)], [nombre, 'Obras', String(40 + k)]]),
      cortado: false, cortado_filas: false, cortado_columnas: false,
      fuentes: hojas.map(({ nombre, columnas }) => ({ nombre, columnas: [...columnas] }))
    });
    const antes = libroDe([A, B, T]);
    const formaAntes = formaDe(antes);
    const ficha = armarBorrador({ tabla: antes, forma: formaAntes, entran: [0, 1] });
    ficha.tablas[0].cada_fila = { una: 'un gasto', varias: 'gastos', origen: null };
    const validada = validarFicha(ficha, formaAntes);
    assert.ok(validada.ok, JSON.stringify(validada.errores));
    const hoy = libroDe([T, A, B]);
    const formaHoy = formaDe(hoy);
    assert.equal(mismaForma(formaAntes, formaHoy), false);
    const adaptada = adaptarFicha({ ficha: validada.ficha, formaAnterior: formaAntes, tabla: hoy, forma: formaHoy });
    assert.deepEqual(adaptada.entran, [1, 2]);
    assert.deepEqual(adaptada.tablas.map((tabla) => [tabla.hojas, tabla.cada_fila.una]), [[[1, 2], 'un gasto']]);
  });
});

// Los nombres de una tabla, para una hoja que cambió (Ruling 35, 2 y 3): por el nombre, si tiene alguna columna en común con la
// de antes; y la única que queda de cada lado, si tienen alguna columna en común
describe('adaptarFicha: los nombres de una hoja que cambió', () => {
  const conNombres = (tabla, forma) => {
    const ficha = copia(armarBorrador({ tabla, forma }));
    ficha.tablas[0].cada_fila = { una: 'un gasto', varias: 'gastos', origen: null };
    ficha.tablas[0].aclaracion = 'Gastos inventados.';
    const validada = validarFicha(ficha, forma);
    assert.ok(validada.ok, JSON.stringify(validada.errores));
    return validada.ficha;
  };
  const unaHoja = (nombre, columnas, filas) => ({
    columnas: ['hoja', ...columnas], filas: filas.map((fila) => [nombre, ...fila.map(String)]),
    cortado: false, cortado_filas: false, cortado_columnas: false, fuentes: [{ nombre, columnas: [...columnas] }]
  });
  const adaptar = (antes, hoy) => {
    const formaAntes = formaDe(antes);
    const forma = formaDe(hoy);
    const adaptada = adaptarFicha({ ficha: conNombres(antes, formaAntes), formaAnterior: formaAntes, tabla: hoy, forma });
    assert.ok(validarFicha(adaptada, forma).ok);
    return adaptada.tablas[0];
  };

  it('un CSV cuya única hoja ya es otra cosa (ninguna columna en común) vuelve a los nombres del borrador', () => {
    const tabla = adaptar(csv(['linea', 'pasajeros'], [['1', '100'], ['2', '50']]), csv(['barrio', 'poblacion'], [['Centro', '10']]));
    assert.deepEqual(tabla.cada_fila, POR_DEFECTO.cada_fila);
    assert.equal(tabla.aclaracion, null);
  });

  it('un CSV que suma una columna conserva los nombres (el mismo nombre, null, y columnas en común)', () => {
    const tabla = adaptar(csv(['partida', 'gastado'], [['Personal', '80']]), csv(['partida', 'gastado', 'obs'], [['Personal', '80', 'x']]));
    assert.deepEqual([tabla.cada_fila.una, tabla.aclaracion], ['un gasto', 'Gastos inventados.']);
  });

  it('un XLSX de una hoja con el nombre del año que suma una columna: la única de cada lado, con columnas en común, conserva los nombres', () => {
    const antes = unaHoja('2026', ['partida', 'gastado'], [['Personal', 80], ['Obras', 40]]);
    const tabla = adaptar(antes, unaHoja('2027', ['partida', 'gastado', 'obs'], [['Personal', 80, 'x'], ['Obras', 40, 'y']]));
    assert.deepEqual([tabla.cada_fila.una, tabla.aclaracion], ['un gasto', 'Gastos inventados.']);
    // Sin ninguna columna en común, no
    const otra = adaptar(antes, unaHoja('2027', ['barrio', 'poblacion'], [['Centro', 10]]));
    assert.deepEqual(otra.cada_fila, POR_DEFECTO.cada_fila);
  });

  it('con más de una hoja sin reconocer de un lado, ninguna toma los nombres', () => {
    const antes = unaHoja('2026', ['partida', 'gastado'], [['Personal', 80], ['Obras', 40]]);
    const hoy = {
      columnas: ['hoja', 'partida', 'gastado', 'obs', 'nota'],
      filas: [['2027 A', 'Personal', '80', 'x', ''], ['2027 B', 'Obras', '40', '', 'y']],
      cortado: false, cortado_filas: false, cortado_columnas: false,
      fuentes: [{ nombre: '2027 A', columnas: ['partida', 'gastado', 'obs'] }, { nombre: '2027 B', columnas: ['partida', 'gastado', 'nota'] }]
    };
    const formaAntes = formaDe(antes);
    const forma = formaDe(hoy);
    const adaptada = adaptarFicha({ ficha: conNombres(antes, formaAntes), formaAnterior: formaAntes, tabla: hoy, forma });
    assert.ok(adaptada.tablas.length > 0);
    assert.ok(adaptada.tablas.every((tabla) => tabla.cada_fila.una === 'una fila' && tabla.aclaracion === null));
  });
});

// Lo que le falta a una ficha válida para marcarla revisada (Rulings 11 y 16 de la entrega 2)
describe('faltasParaMarcarRevisada', () => {
  const M = MENSAJES_DE_LA_FICHA;
  const ficha = (columnas, fecha = null) => ({
    version: 1, entran: [0], tablas: [{ hojas: [0], fecha, columnas }]
  });

  it('en un CSV, cada columna Número sin el formato de sus números; en un XLSX o un GeoJSON, ninguna', () => {
    const conFaltas = ficha([
      columna('pasajeros', 'numero', { se_suma: 'si' }), columna('linea', 'categoria'),
      columna('boletos', 'numero', { se_suma: 'si', formato: 'coma' }), columna('tarifa', 'numero', { se_suma: 'no_promedio' })
    ]);
    const esperadas = [
      { campo: 'tablas.0.columnas.0.formato', mensaje: M.formato_falta },
      { campo: 'tablas.0.columnas.3.formato', mensaje: M.formato_falta }
    ];
    assert.deepEqual(faltasParaMarcarRevisada(conFaltas, 'CSV'), esperadas);
    assert.deepEqual(faltasParaMarcarRevisada(conFaltas, ' csv '), esperadas);
    for (const formato of ['XLSX', 'GeoJSON', '', null, undefined]) assert.deepEqual(faltasParaMarcarRevisada(conFaltas, formato), []);
  });

  it('una tabla con una columna que no se suma entre fechas pide la fecha o el período, en cualquier formato', () => {
    const plantel = [columna('agentes', 'numero', { se_suma: 'no_fechas', formato: 'punto' }), columna('area', 'categoria')];
    for (const formato of ['CSV', 'XLSX']) {
      assert.deepEqual(faltasParaMarcarRevisada(ficha(plantel), formato), [{ campo: 'tablas.0.fecha', mensaje: M.fecha_falta }]);
      assert.deepEqual(faltasParaMarcarRevisada(ficha(plantel, { tipo: 'columna', columna: 'corte' }), formato), []);
    }
    // En cada tabla por separado, y la fecha antes que las columnas, como validarFicha
    const dos = {
      version: 1, entran: [0, 1],
      tablas: [
        { hojas: [0], fecha: { tipo: 'anio_mes', anio: 'anio', mes: null }, columnas: plantel },
        { hojas: [1], fecha: null, columnas: [columna('monto', 'numero', { se_suma: 'no_fechas' })] }
      ]
    };
    assert.deepEqual(faltasParaMarcarRevisada(dos, 'CSV'), [
      { campo: 'tablas.1.fecha', mensaje: M.fecha_falta }, { campo: 'tablas.1.columnas.0.formato', mensaje: M.formato_falta }
    ]);
  });

  it('una ficha completa no tiene faltas; una rara tampoco (eso lo mira validarFicha)', () => {
    const completa = ficha([columna('pasajeros', 'numero', { se_suma: 'si', formato: 'punto' })]);
    assert.deepEqual(faltasParaMarcarRevisada(completa, 'CSV'), []);
    for (const rara of [null, 'x', {}, { tablas: 'x' }, { tablas: [null, { columnas: 'x' }] }]) {
      assert.deepEqual(faltasParaMarcarRevisada(rara, 'CSV'), [], JSON.stringify(rara));
    }
  });
});

describe('vistaDeLaFicha', () => {
  it('por hoja, sus filas y, por columna, 3 ejemplos y los valores juntados sin tildes ni mayúsculas', () => {
    const { tabla, forma, ficha } = abrir('listado-paradas');
    const vista = vistaDeLaFicha({ tabla, forma, ficha });
    assert.deepEqual(vista.avisos, []);
    assert.equal(vista.hojas.length, 1);
    const [hoja] = vista.hojas;
    assert.deepEqual([hoja.nombre, hoja.filas], [null, 30]);
    const de = (nombre) => hoja.columnas.find((c) => c.nombre === nombre);
    assert.deepEqual(hoja.columnas.map((c) => c.nombre), forma.hojas[0].columnas);
    assert.deepEqual(de('refugio'), {
      nombre: 'refugio', ejemplos: ['Si', 'SI', 'No'], valores: [{ valor: 'Si', cantidad: 17 }, { valor: 'No', cantidad: 10 }]
    });
    assert.deepEqual(de('barrio').valores, [
      { valor: 'Área Uno', cantidad: 20 }, { valor: 'Barrio Dos', cantidad: 4 }, { valor: 'Barrio Tres', cantidad: 3 },
      { valor: 'Barrio Cuatro', cantidad: 3 }
    ]);
    assert.deepEqual(de('altura').ejemplos, ['100', '150', '200']);
    assert.deepEqual(de('estado').valores, [{ valor: 'B', cantidad: 10 }, { valor: 'M', cantidad: 10 }]);
  });

  it('hasta 40 valores, los más frecuentes primero', () => {
    const filas = [];
    for (let i = 0; i < 50; i++) filas.push([`Valor ${i}`], [`valor ${i}`]);
    const largo = 'Un valor muy largo '.repeat(4).trim();
    for (let i = 0; i < 5; i++) filas.push([largo]);
    const tabla = csv(['tipo'], filas);
    const forma = formaDe(tabla);
    const vista = vistaDeLaFicha({ tabla, forma, ficha: armarBorrador({ tabla, forma }) });
    const { valores } = vista.hojas[0].columnas[0];
    assert.equal(valores.length, 40);
    assert.deepEqual(valores[0], { valor: largo, cantidad: 5 });
    assert.deepEqual(valores[1], { valor: 'Valor 0', cantidad: 2 });
    assert.deepEqual(valores[39], { valor: 'Valor 38', cantidad: 2 });
  });

  it('un libro: todas las hojas, también las que no entran', () => {
    const { tabla, forma, ficha } = abrir('ejecucion');
    const vista = vistaDeLaFicha({ tabla, forma, ficha });
    assert.deepEqual(vista.hojas.map((h) => [h.nombre, h.filas]), [
      ['Aviso', 3], ['Ingresos', 7], ['Gastos_Ejecutivo', 7], ['Gastos_Concejo', 7], ['Gastos_Tribunal', 7], ['Gastos_Consolidado', 9],
      ['Diccionario', 7]
    ]);
    assert.deepEqual(vista.hojas[1].columnas[0].valores, [
      { valor: 'Concepto', cantidad: 3 }, { valor: 'Subrubro', cantidad: 2 }, { valor: 'Rubro', cantidad: 1 },
      { valor: 'Total general', cantidad: 1 }
    ]);
    assert.deepEqual(vista.avisos, []);
  });

  it('avisa cuando una hoja que entra tiene tantas filas como las otras de su tabla juntas', () => {
    const { tabla, forma, ficha } = abrir('colectivos');
    assert.deepEqual(vistaDeLaFicha({ tabla, forma, ficha }).avisos, []);
    const todas = { ...ficha, entran: [0, 1, 2, 3], tablas: [{ ...ficha.tablas[0], hojas: [0, 1, 2, 3] }] };
    assert.deepEqual(vistaDeLaFicha({ tabla, forma, ficha: todas }).avisos, [
      'La capa «recorridos-todas-las-lineas.geojson» tiene tantas filas como las otras de su tabla juntas: puede estar repitiéndolas.'
    ]);
  });

  it('con algo raro, una vista vacía (no tira)', () => {
    const { tabla, forma } = abrir('serie-pasajeros');
    assert.deepEqual(vistaDeLaFicha({ tabla, forma, ficha: null }).avisos, []);
    assert.deepEqual(vistaDeLaFicha({}), { hojas: [], avisos: [] });
    assert.deepEqual(vistaDeLaFicha(null), { hojas: [], avisos: [] });
  });
});

describe('lo que va al modelo', () => {
  it('fichaParaPlantear: por tabla, sus hojas, cada fila, lo que se cuenta, la fecha con su primera y su última, y las columnas', () => {
    const { tabla, ficha } = abrir('serie-pasajeros');
    assert.deepEqual(fichaParaPlantear({ tabla, ficha }), {
      tablas: [{
        tabla: 0,
        hojas: ['pasajeros'],
        cada_fila: { una: 'una fila', varias: 'filas' },
        se_cuenta: { tipo: 'filas', columna: null, una: 'una fila', varias: 'filas' },
        columna_nombre: 'indice_tiempo',
        fecha: { tipo: 'columna', columna: 'indice_tiempo', primera: '2023-01', ultima: '2026-09' },
        columnas: [
          { nombre: 'indice_tiempo', tipo: 'fecha', que_es: null, primera: '2023-01', ultima: '2026-09' },
          { nombre: 'aeropuerto_id', tipo: 'codigo', que_es: null },
          { nombre: 'aeropuerto_nombre', tipo: 'categoria', que_es: null, se_filtra_siempre: false, valores: ['Aeropuerto Inventado'] },
          { nombre: 'pasajeros_totales', tipo: 'numero', que_es: null, unidad: null, se_suma: 'si' }
        ]
      }]
    });
  });

  it('fichaParaPlantear: en una tabla de varias hojas, la hoja es una Categoría más, con sus nombres', () => {
    const { tabla, ficha } = abrir('ejecucion');
    const plan = fichaParaPlantear({ tabla, ficha });
    assert.deepEqual(plan.tablas.map((t) => [t.tabla, t.hojas]), [
      [0, ['Ingresos']], [1, ['Gastos_Ejecutivo', 'Gastos_Concejo', 'Gastos_Tribunal']], [2, ['Gastos_Consolidado']]
    ]);
    assert.deepEqual(plan.tablas[1].columnas[0], {
      nombre: 'hoja', tipo: 'categoria', que_es: 'La hoja del archivo de cada fila.', se_filtra_siempre: false,
      valores: ['Gastos_Ejecutivo', 'Gastos_Concejo', 'Gastos_Tribunal']
    });
    // Las filas de «Totales» y de «Total general» no entran (las reglas de la tabla): sus valores no llegan al modelo
    assert.deepEqual(plan.tablas[1].columnas[1].valores, ['Partida parcial', 'Inciso', 'Partida principal']);
    assert.deepEqual(plan.tablas[0].columnas[0].valores, ['Concepto', 'Subrubro', 'Rubro']);
    assert.equal(plan.tablas[0].columnas[0].nombre, 'nivel');
    assert.deepEqual(plan.tablas[0].columnas.find((c) => c.nombre === 'ejecucion_del_anio'), {
      nombre: 'ejecucion_del_anio', tipo: 'numero', que_es: 'Lo recaudado en el año hasta la fecha de corte.', unidad: null, se_suma: 'si'
    });
  });

  it('fichaParaPlantear: la primera y la última fecha salen de las filas que entran', () => {
    const tabla = csv(['fecha', 'tipo', 'monto'], [
      ['2023-05-01', 'Total del año', '90'], ['2024-01-10', 'Uno', '10'], ['2024-12-31', 'Dos', '20'], ['2026-01-01', '', '30'],
      ['2025-03-01', 'Tres', '40']
    ]);
    const ficha = armarBorrador({ tabla });
    assert.deepEqual(ficha.tablas[0].reglas, [{ columna: 'tipo', condicion: 'contiene', valor: 'total' }]);
    ficha.tablas[0].reglas.push({ columna: 'tipo', condicion: 'vacia', valor: null });
    ficha.tablas[0].reglas.push({ columna: 'tipo', condicion: 'es', valor: ' TRES ' });
    const plan = fichaParaPlantear({ tabla, ficha });
    assert.deepEqual(plan.tablas[0].fecha, { tipo: 'columna', columna: 'fecha', primera: '2024-01-10', ultima: '2024-12-31' });
    assert.deepEqual(plan.tablas[0].columnas[0], {
      nombre: 'fecha', tipo: 'fecha', que_es: null, primera: '2024-01-10', ultima: '2024-12-31'
    });
  });

  it('filtroDeLasReglas: una fila que cumple alguna regla no entra; sin tildes, mayúsculas ni espacios de más', () => {
    const columnas = ['hoja', 'nivel', 'concepto'];
    const entra = filtroDeLasReglas([
      { columna: 'nivel', condicion: 'no_es', valor: 'Partida parcial' },
      { columna: 'concepto', condicion: 'contiene', valor: 'TOTAL' },
      { columna: 'concepto', condicion: 'vacia', valor: null },
      { columna: 'no_esta', condicion: 'no_es', valor: 'x' }
    ], columnas);
    assert.equal(entra(['Gastos', 'partida  PARCIAL', 'Alimentos']), true);
    assert.equal(entra(['Gastos', 'Inciso', 'Alimentos']), false);
    assert.equal(entra(['Gastos', 'Partida parcial', 'Subtotal de alimentos']), false);
    assert.equal(entra(['Gastos', 'Partida parcial', '-']), false);
    assert.equal(entra(['Gastos', 'Partida parcial', '']), false);
    const conEs = filtroDeLasReglas([{ columna: 'nivel', condicion: 'es', valor: 'Rúbro' }], columnas);
    assert.deepEqual([conEs(['x', 'rubro', 'a']), conEs(['x', 'Rubros', 'a'])], [false, true]);
    for (const raras of [null, 'x', [null, { columna: 5 }, { columna: 'nivel', condicion: 'otra', valor: 'x' }]]) {
      assert.equal(filtroDeLasReglas(raras, columnas)(['x', 'y', 'z']), true);
    }
  });

  it('fichaParaPlantear: el año y el mes, las fechas dd/mm/aaaa tal como figuran y los valores de hasta 60 caracteres', () => {
    const conAnio = csv(['anio', 'mes', 'cantidad'], [['2024', '9', '3'], ['2025', '12', '5'], ['2024', '1', '4'], ['2025', '10', '1']]);
    assert.deepEqual(fichaParaPlantear({ tabla: conAnio, ficha: armarBorrador({ tabla: conAnio }) }).tablas[0].fecha, {
      tipo: 'anio_mes', anio: 'anio', mes: 'mes', primera: '2024-01', ultima: '2025-12'
    });
    const soloAnio = csv(['anio', 'cantidad'], [['2021', '3'], ['2019', '5']]);
    assert.deepEqual(fichaParaPlantear({ tabla: soloAnio, ficha: armarBorrador({ tabla: soloAnio }) }).tablas[0].fecha, {
      tipo: 'anio_mes', anio: 'anio', mes: null, primera: '2019', ultima: '2021'
    });
    const conFechas = csv(['fecha_inicio', 'sueldo'], [['15/03/2025', '10'], ['02/11/2024', '11'], ['31/01/2026', '12'], ['', '13']]);
    const plan = fichaParaPlantear({ tabla: conFechas, ficha: armarBorrador({ tabla: conFechas }) });
    assert.deepEqual(plan.tablas[0].fecha, { tipo: 'columna', columna: 'fecha_inicio', primera: '02/11/2024', ultima: '31/01/2026' });
    const filas = [];
    for (let i = 0; i < 50; i++) filas.push([`Valor ${i}`], [`Valor ${i}`]);
    for (let i = 0; i < 5; i++) filas.push(['x'.repeat(61)]);
    const muchos = csv(['tipo'], filas);
    const valores = fichaParaPlantear({ tabla: muchos, ficha: armarBorrador({ tabla: muchos }) }).tablas[0].columnas[0].valores;
    assert.equal(valores.length, 40);
    assert.deepEqual([valores[0], valores[39]], ['Valor 0', 'Valor 39']);
  });

  it('fichaParaProponer: por tabla, sus hojas y sus columnas con el tipo y 3 ejemplos', () => {
    const { tabla, ficha } = abrir('colectivos');
    assert.deepEqual(fichaParaProponer({ tabla, ficha }), {
      tablas: [{
        hojas: ['recorridos-todas-las-lineas.geojson'],
        columnas: [
          { nombre: 'fid', tipo: 'codigo', ejemplos: ['1', '2', '3'] },
          { nombre: 'linea', tipo: 'categoria', ejemplos: ['1', '5u', '8h'] },
          { nombre: 'sentido', tipo: 'categoria', ejemplos: ['ida', 'vuelta', 'horario'] },
          { nombre: 'nombre', tipo: 'texto', ejemplos: [
            'Línea 1 ida - Barrio Uno a Centro', 'Línea 1 vuelta - Centro a Barrio Uno', 'Línea 5u ida - Barrio Dos a Centro'
          ] }
        ]
      }]
    });
    const listado = abrir('listado-paradas');
    const propuesta = fichaParaProponer({ tabla: listado.tabla, ficha: listado.ficha });
    assert.equal(propuesta.tablas[0].hojas, null);
    assert.deepEqual(propuesta.tablas[0].columnas.find((c) => c.nombre === 'altura').ejemplos, ['100', '150', '200']);
  });

  it('con algo raro, ninguna tabla (no tira)', () => {
    for (const raro of [null, {}, { tabla: null, ficha: null }]) {
      assert.deepEqual(fichaParaPlantear(raro), { tablas: [] });
      assert.deepEqual(fichaParaProponer(raro), { tablas: [] });
    }
  });
});

describe('el hermano y el gemelo', () => {
  const { forma, ficha } = abrir('serie-pasajeros');
  const otraForma = { hojas: [{ nombre: null, columnas: ['anio', 'monto'] }] };

  it('hermanoParaCopiar: de los revisados con la misma forma, el de carga más nueva', () => {
    const vieja = { ...copia(ficha), tablas: [{ ...ficha.tablas[0], aclaracion: 'La de 2025.' }] };
    const nueva = { ...copia(ficha), tablas: [{ ...ficha.tablas[0], aclaracion: 'La de 2026.' }] };
    const fichas = [
      { recurso_id: 'r-2025', cargado: '2025-03-10', forma, ficha: vieja },
      { recurso_id: 'r-2026', cargado: '2026-03-10', forma, ficha: nueva },
      { recurso_id: 'r-otra', cargado: '2026-11-01', forma: otraForma, ficha },
      { recurso_id: 'r-sin-revisar', cargado: '2026-11-02', forma, ficha, estado: 'sin_revisar' }
    ];
    assert.deepEqual(hermanoParaCopiar({ recurso: { id: 'r-2027' }, forma, fichas }), { recurso_id: 'r-2026', ficha: nueva });
    assert.deepEqual(hermanoParaCopiar({ recurso: { id: 'r-2027' }, forma, fichas: [...fichas].reverse() }), {
      recurso_id: 'r-2026', ficha: nueva
    });
  });

  it('hermanoParaCopiar: nunca el mismo recurso; sin hermanos de la misma forma, null', () => {
    const fichas = [{ recurso_id: 'r-1', cargado: '2026-01-01', forma, ficha }];
    assert.equal(hermanoParaCopiar({ recurso: { id: 'r-1' }, forma, fichas }), null);
    assert.equal(hermanoParaCopiar({ recurso: { id: 'r-2' }, forma: otraForma, fichas }), null);
    assert.equal(hermanoParaCopiar({ recurso: { id: 'r-2' }, forma, fichas: [] }), null);
    assert.equal(hermanoParaCopiar({ recurso: { id: 'r-2' }, forma, fichas: null }), null);
    assert.equal(hermanoParaCopiar(null), null);
  });

  it('hermanoParaCopiar: el formato de los números solo viaja entre archivos del mismo formato', () => {
    const tabla = csv(['secretaria', 'monto'], [['A', '1.234,5'], ['B', '2.345,25']]);
    const forma = formaDe(tabla);
    const conComa = armarBorrador({ tabla, forma });
    assert.equal(columnaDe(conComa, 0, 'monto').formato, 'coma');
    const fichas = [{ recurso_id: 'r-csv', formato: 'CSV', cargado: '2026-01-01', forma, ficha: conComa }];
    const aXlsx = hermanoParaCopiar({ recurso: { id: 'r-nuevo', formato: 'XLSX' }, forma, fichas });
    assert.equal(columnaDe(aXlsx.ficha, 0, 'monto').formato, null);
    assert.equal(columnaDe(conComa, 0, 'monto').formato, 'coma');
    const aCsv = hermanoParaCopiar({ recurso: { id: 'r-nuevo', formato: ' csv ' }, forma, fichas });
    assert.equal(columnaDe(aCsv.ficha, 0, 'monto').formato, 'coma');
    // Sin saber los dos formatos, tampoco viaja
    assert.equal(columnaDe(hermanoParaCopiar({ recurso: { id: 'r-nuevo' }, forma, fichas }).ficha, 0, 'monto').formato, null);
    const sinFormato = [{ ...fichas[0], formato: undefined }];
    assert.equal(columnaDe(hermanoParaCopiar({ recurso: { id: 'r-nuevo', formato: 'CSV' }, forma, fichas: sinFormato }).ficha, 0,
      'monto').formato, null);
  });

  it('hermanoParaCopiar: con la misma fecha de carga, el año más nuevo del nombre y, si no, el primero', () => {
    const fichas = [
      { recurso_id: 'r-a', nombre: 'Listado 2021', cargado: '2026-01-01', forma, ficha },
      { recurso_id: 'r-b', nombre: 'Listado 2025', cargado: '2026-01-01', forma, ficha },
      { recurso_id: 'r-c', nombre: 'Listado 2025 (bis)', cargado: '2026-01-01', forma, ficha }
    ];
    assert.equal(hermanoParaCopiar({ recurso: { id: 'r-x' }, forma, fichas }).recurso_id, 'r-b');
  });

  it('esGemelo: el mismo nombre sin tildes, mayúsculas ni espacios de más, en otro formato', () => {
    const delCsv = { nombre: ' ejecucion  PRESUPUESTARIA 2026 ', formato: 'csv' };
    assert.equal(esGemelo({ nombre: 'Ejecución presupuestaria 2026', formato: 'XLSX' }, delCsv), true);
    assert.equal(esGemelo({ nombre: 'Listado 2025', formato: 'XLSX' }, { nombre: 'Listado 2025', formato: ' xlsx ' }), false);
    assert.equal(esGemelo({ nombre: 'Listado 2025', formato: 'XLSX' }, { nombre: 'Listado 2021', formato: 'CSV' }), false);
    assert.equal(esGemelo({ nombre: '', formato: 'XLSX' }, { nombre: '', formato: 'CSV' }), false);
    assert.equal(esGemelo(null, { nombre: 'x', formato: 'CSV' }), false);
    assert.equal(esGemelo({ nombre: 5, formato: 'XLSX' }, { nombre: 5, formato: 'CSV' }), false);
  });
});

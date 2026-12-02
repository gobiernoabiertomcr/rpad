// La pestaña Configuración → «Fichas de Datito» (spec 2026-12-01-datito-fichas-y-cuentas, 2 y 4.1), ejecutada en Node: lo puro de
// public/js/datito-fichas.js (la lista con sus filtros y su buscador, la ficha con sus secciones, sus pestañas y sus marcas, lo que
// se lee del formulario y lo que se controla antes de mandar, atado por paridad con services/datitoFichas.js) y, con un DOM falso,
// la carga, abrir una ficha, «Guardar», «Marcar revisada», los errores por campo, el 409, el foco y «Volver» en el teléfono. Como
// datito-config.js, el script al cargarse solo declara: se carga en un vm con el api.js de verdad (Utils.escapeHtml y
// API.pedirJson, con un fetch falso). Las fichas salen del borrador del servidor sobre las tablas inventadas de
// tests/fixtures/datito/fichas/; los nombres, los datasets y las cifras son inventados.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import vm from 'vm';
import {
  TOPES_DE_LA_FICHA, MENSAJES_DE_LA_FICHA, TIPOS_DE_COLUMNA, SE_SUMA, FORMATOS, CONDICIONES, TIPOS_DE_CUENTA, TIPOS_DE_FECHA, agruparTablas,
  armarBorrador, formaDe, vistaDeLaFicha, validarFicha, faltasParaMarcarRevisada, aplicarPropuesta
} from '../services/datitoFichas.js';

const leer = (ruta) => fs.readFileSync(new URL(`../public/${ruta}`, import.meta.url), 'utf8');
const tablaDe = (nombre) => JSON.parse(fs.readFileSync(new URL(`./fixtures/datito/fichas/${nombre}.json`, import.meta.url), 'utf8'));

// Lo que devuelve una función del vm es de otro contexto: deepStrictEqual compara prototipos, así que se pasa a uno de acá
const plano = (valor) => JSON.parse(JSON.stringify(valor));
const contextoPuro = () => {
  const contexto = vm.createContext({
    CONFIG: { API_URL: '/api' }, console, window: { location: {} }, showToast() {},
    Auth: { isAuthenticated: () => true, isAdmin: () => true },
    document: { addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] }
  });
  vm.runInContext(leer('js/api.js'), contexto);
  vm.runInContext(leer('js/datito-fichas.js'), contexto);
  return contexto;
};
const ctx = contextoPuro();
const en = (expresion) => vm.runInContext(expresion, ctx);
// Las funciones y constantes del script (las declaradas con const no son propiedades del global del vm)
const F = new Proxy({}, { get: (_, nombre) => en(nombre) });

// El texto que se ve de un pedazo de HTML (sin las etiquetas, con las entidades resueltas y los espacios juntos)
const desescapar = (texto) => texto.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&amp;/g, '&');
const textoDe = (html) => desescapar(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const atributo = (etiqueta, nombre) => {
  const encontrado = new RegExp(`\\s${nombre}="([^"]*)"`).exec(etiqueta);
  return encontrado ? desescapar(encontrado[1]) : null;
};
const etiquetaDe = (html, id) => new RegExp(`<[a-z0-9]+\\b[^>]*\\sid="${id}"[^>]*>`).exec(html)?.[0] ?? null;

// Los controles de un formulario armado (input, select, textarea), por su name, con el valor que se ve: lo que lee el navegador
const controlesDe = (html) => {
  const controles = new Map();
  for (const [etiqueta] of html.matchAll(/<input\b[^>]*>/g)) {
    const nombre = atributo(etiqueta, 'name');
    if (nombre === null) continue;
    const marcada = /\schecked(?=[\s>])/.test(etiqueta);
    if (atributo(etiqueta, 'type') === 'radio') {
      const grupo = controles.get(nombre) ?? { value: '' };
      if (marcada) grupo.value = atributo(etiqueta, 'value');
      controles.set(nombre, grupo);
    } else controles.set(nombre, { value: atributo(etiqueta, 'value') ?? '', checked: marcada });
  }
  for (const [, abre, cuerpo] of html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)) {
    const opciones = [...cuerpo.matchAll(/<option\b([^>]*)>/g)].map(([, a]) => ({ value: atributo(a, 'value'), elegida: /\sselected/.test(a) }));
    controles.set(atributo(abre, 'name'), { value: (opciones.find((opcion) => opcion.elegida) ?? opciones[0])?.value ?? '' });
  }
  for (const [, abre, cuerpo] of html.matchAll(/<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/g)) {
    controles.set(atributo(abre, 'name'), { value: desescapar(cuerpo) });
  }
  return controles;
};
// Un formulario falso con los controles de ese HTML y, encima, lo que la persona cambió (`cambios`: name → valor, o { checked })
const formularioDe = (html, cambios = {}) => {
  const controles = controlesDe(html);
  for (const [nombre, valor] of Object.entries(cambios)) {
    controles.set(nombre, typeof valor === 'object' ? { ...controles.get(nombre), ...valor } : { ...controles.get(nombre), value: valor });
  }
  return { elements: { namedItem: (nombre) => controles.get(nombre) ?? null } };
};

// Una tabla de un CSV armada en el test (como la de tests/datito-fichas.test.js): una sola fuente, sin nombre ni columna fija
const csv = (columnas, filas) => ({
  columnas, filas, cortado: false, cortado_filas: false, cortado_columnas: false, fuentes: [{ nombre: null, columnas: [...columnas] }]
});
const TABLA_CSV = csv(['mes', 'barrio', 'reclamos', 'monto'], [
  ['2026-01', 'Centro Inventado', '10', '1.234,50'], ['2026-02', 'Centro Inventado', '12', '2.000,00'],
  ['2026-01', 'Norte Inventado', '7', '900,25'], ['2026-02', 'Norte Inventado', '9', '1.100,75'],
  ['2026-03', 'Centro Inventado', '11', '1.500,00'], ['2026-03', 'Norte Inventado', '8', '950,00']
]);

// Lo que responde «abrir» para una tabla inventada (la ficha, la forma y la vista los arma el servidor), con el archivo y su estado
const abiertaDe = (tabla, cambios = {}) => {
  const forma = formaDe(tabla);
  const ficha = cambios.ficha ?? armarBorrador({ tabla, forma });
  return {
    recurso_id: 'r-inventado', nombre: 'Archivo inventado 2026', formato: 'XLSX', dataset_id: 7, dataset_titulo: 'Dataset inventado',
    cargado: '2026-11-08', filas: tabla.filas.length, ficha, forma, vista: vistaDeLaFicha({ tabla, forma, ficha }), estado: 'sin_revisar',
    motivo: null, revisada_por: null, revisada_at: null, propuesta_ia: false, aviso: null, aviso_ia: null, pedidas: 4, ...cambios
  };
};
const EJECUCION = () => abiertaDe(tablaDe('ejecucion'), { nombre: 'Ejecución inventada al 30/09', dataset_titulo: 'Ejecución presupuestaria inventada' });
const PASAJEROS = () => abiertaDe(tablaDe('serie-pasajeros'), { nombre: 'Pasajeros aéreos inventados' });
const COLECTIVOS = () => abiertaDe(tablaDe('colectivos'), { nombre: 'Líneas inventadas', formato: 'GeoJSON' });
const RECLAMOS = () => abiertaDe(TABLA_CSV, { nombre: 'Reclamos inventados', formato: 'CSV' });

const ARCHIVOS = Object.freeze([
  { recurso_id: 'r-ejecucion', nombre: 'Ejecución inventada al 30/09', formato: 'XLSX', dataset_id: 1, dataset_titulo: 'Ejecución presupuestaria inventada', cargado: '2026-11-08', estado: 'sin_revisar', motivo: null, pedidas: 4, revisada_at: null },
  { recurso_id: 'r-reclamos', nombre: 'Reclamos inventados', formato: 'CSV', dataset_id: 2, dataset_titulo: 'Reclamos vecinales inventados', cargado: '2026-10-01', estado: 'para_revisar', motivo: 'Cambió: columna nueva monto', pedidas: 2, revisada_at: '2026-09-01 10:00:00' },
  { recurso_id: 'r-pasajeros', nombre: 'Pasajeros aéreos inventados', formato: 'XLSX', dataset_id: 3, dataset_titulo: 'Tráfico de pasajeros inventado', cargado: '2026-11-06', estado: 'revisada', motivo: null, pedidas: 3, revisada_at: '2026-11-29 10:00:00' },
  { recurso_id: 'r-plantel', nombre: 'Plantel inventado', formato: 'XLSX', dataset_id: 4, dataset_titulo: 'Empleados municipales inventados', cargado: '2026-10-15', estado: 'sin_ficha', motivo: null, pedidas: 0, revisada_at: null },
  { recurso_id: 'r-colectivos', nombre: 'Líneas inventadas', formato: 'GeoJSON', dataset_id: 5, dataset_titulo: 'Transporte público inventado', cargado: '2026-10-27', estado: 'revisada', motivo: null, pedidas: 0, revisada_at: '2026-11-20 09:00:00' }
]);
const CANTIDADES = Object.freeze({ pedidas_sin_ficha: 2, para_revisar: 1, revisadas: 2, todas: 5 });
const archivos = () => plano(ARCHIVOS);

// =====================================================
// Al cargarse y en configuracion.html
// =====================================================
describe('datito-fichas.js: al cargarse', () => {
  it('no toca el DOM: solo declara y espera el DOMContentLoaded', () => {
    const consultas = [];
    const oyentes = [];
    const contexto = vm.createContext({
      CONFIG: { API_URL: '/api' }, console, window: { location: {} }, showToast() {},
      Auth: { isAuthenticated: () => true, isAdmin: () => true },
      document: {
        addEventListener: (tipo) => oyentes.push(tipo),
        getElementById: (id) => { consultas.push(id); return null; },
        querySelector: (s) => { consultas.push(s); return null; },
        querySelectorAll: (s) => { consultas.push(s); return []; }
      }
    });
    vm.runInContext(leer('js/api.js'), contexto);
    vm.runInContext(leer('js/datito-fichas.js'), contexto);
    assert.deepEqual(consultas, []);
    assert.deepEqual(oyentes, ['DOMContentLoaded']);
  });
});

// configuracion.html carga nueve scripts juntos: un let o un const repetido rompe el segundo script entero, y una function repetida
// pisa la otra
describe('datito-fichas.js: sus nombres en configuracion.html', () => {
  const nombresDe = (archivo) => [...leer(`js/${archivo}`).matchAll(/^(?:const|let|var|function|async function|class) (\w+)/gm)]
    .map(([, nombre]) => nombre);
  const SCRIPTS = ['config.js', 'auth.js', 'main.js', 'api.js', 'usuarios.js', 'areas.js', 'feriados.js', 'datito-config.js', 'datito-fichas.js'];

  it('ningún nombre de nivel superior se repite entre los nueve scripts de configuracion.html', () => {
    const deQuien = new Map();
    for (const archivo of SCRIPTS) {
      const propios = nombresDe(archivo);
      assert.ok(propios.length > 0, archivo);
      for (const nombre of new Set(propios)) {
        assert.equal(deQuien.get(nombre), undefined, `${nombre}: en ${deQuien.get(nombre)} y en ${archivo}`);
        deQuien.set(nombre, archivo);
      }
    }
    const propios = nombresDe('datito-fichas.js');
    assert.ok(propios.length > 40, 'el regex encuentra los nombres de datito-fichas.js');
    assert.equal(new Set(propios).size, propios.length, 'datito-fichas.js no declara dos veces un nombre');
    for (const nombre of ['cargarFichas', 'htmlDeLaListaDeFichas', 'htmlDeLaFicha', 'leerLaFicha', 'agruparTablasDf',
      'TOPES_DE_LA_FICHA_DF', 'MENSAJES_DE_LA_FICHA_DF']) assert.ok(propios.includes(nombre), nombre);
  });

  it('los scripts de configuracion.html (sin config, auth y main) se cargan en el mismo vm sin tirar', () => {
    const elemento = (id) => ({
      id, value: '', textContent: '', hidden: true, disabled: false, setAttribute() {}, removeAttribute() {},
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, addEventListener() {}
    });
    const contexto = vm.createContext({
      CONFIG: { API_URL: '/api' },
      document: { addEventListener() {}, getElementById: elemento, querySelectorAll: () => [], querySelector: (s) => elemento(s) },
      window: { location: {} },
      Auth: { getUser: () => ({ id: 1 }), getRole: () => 'admin', isAuthenticated: () => true, isAdmin: () => true },
      showToast() {}, confirm: () => true, setTimeout: () => 0, clearTimeout() {}, console
    });
    for (const archivo of ['api.js', 'usuarios.js', 'areas.js', 'feriados.js', 'datito-config.js', 'datito-fichas.js']) {
      assert.doesNotThrow(() => vm.runInContext(leer(`js/${archivo}`), contexto), archivo);
    }
    for (const nombre of ['mostrarVista', 'cargarDatito', 'cargarFichas', 'iniciarFichasDf']) {
      assert.equal(vm.runInContext(`typeof ${nombre}`, contexto), 'function', nombre);
    }
  });

  it('no usa los atributos que escuchan los otros scripts; los ids que arma empiezan con df-; sin maxlength ni nombres con ad-', () => {
    const fuente = leer('js/datito-fichas.js');
    for (const atributoAjeno of ['data-ver', 'data-licencia', 'data-vista', 'data-editar-area', 'data-filtro-area', 'data-editar-feriado',
      'data-filtro-feriado', 'data-borrar-datito', 'dataset.ver', 'dataset.licencia', 'dataset.vista']) {
      assert.ok(!fuente.includes(atributoAjeno), atributoAjeno);
    }
    const ids = [...fuente.matchAll(/\sid="([^"$]+)/g)].map(([, id]) => id);
    assert.ok(ids.length > 20, 'el regex encuentra los ids');
    assert.deepEqual(ids.filter((id) => !id.startsWith('df-')), []);
    assert.doesNotMatch(fuente, /maxlength/i);
    assert.doesNotMatch(fuente, /(?<![A-Za-z0-9_-])ad-[A-Za-z0-9_]/);
    // El rango de las marcas que quedan al separar las tildes, con sus escapes (no los caracteres, que no se ven)
    assert.ok(fuente.includes(String.raw`/[\u0300-\u036f]/g`));
    assert.doesNotMatch(fuente, /[\u0300-\u036f]/);
  });
});

// =====================================================
// La paridad con services/datitoFichas.js
// =====================================================
describe('la copia del navegador, atada por paridad con services/datitoFichas.js', () => {
  it('TOPES_DE_LA_FICHA_DF y MENSAJES_DE_LA_FICHA_DF son los del servidor, con todas sus claves', () => {
    assert.deepEqual(plano(F.TOPES_DE_LA_FICHA_DF), plano(TOPES_DE_LA_FICHA));
    assert.deepEqual(plano(F.MENSAJES_DE_LA_FICHA_DF), plano(MENSAJES_DE_LA_FICHA));
    for (const clave of ['fecha_columna', 'fecha_codigo', 'formato_falta', 'fecha_falta', 'forma']) {
      assert.equal(F.MENSAJES_DE_LA_FICHA_DF[clave], MENSAJES_DE_LA_FICHA[clave], clave);
    }
  });

  it('las opciones de cada lista son las del servidor, en su orden', () => {
    const claves = (pares) => plano(pares).map(([clave]) => clave);
    assert.deepEqual(claves(F.TIPOS_DE_COLUMNA_DF), [...TIPOS_DE_COLUMNA]);
    assert.deepEqual(claves(F.SE_SUMA_DF), [...SE_SUMA]);
    assert.deepEqual(claves(F.FORMATOS_DF), [...FORMATOS]);
    assert.deepEqual(claves(F.CONDICIONES_DF), [...CONDICIONES]);
    assert.deepEqual(claves(F.TIPOS_DE_CUENTA_DF), [...TIPOS_DE_CUENTA]);
    // La fecha: «Ninguna» (sin fecha, null) y después las del servidor
    assert.deepEqual(claves(F.TIPOS_DE_FECHA_DF), ['', ...TIPOS_DE_FECHA]);
  });

  it('agruparTablasDf agrupa como agruparTablas: los bordes y cientos de formas al azar', () => {
    const hoja = (nombre, columnas) => ({ nombre, columnas });
    const casos = [
      [{ hojas: [] }, []],
      [{ hojas: [hoja('A', ['x', 'y'])] }, [0]],
      [{ hojas: [hoja('A', ['x', 'y']), hoja('B', ['y', 'x']), hoja('C', ['x'])] }, [2, 0, 1]],
      [{ hojas: [hoja('A', ['x']), hoja('B', ['x'])] }, [1, 1, 0, 0]],
      [{ hojas: [hoja('A', ['x']), hoja('B', ['x'])] }, [-1, 2, 1.5, '0', null, 1]],
      [{ hojas: [hoja('A', ['x']), 'rara', { nombre: 'C' }] }, [0, 1, 2]],
      [null, [0]], [{ hojas: 'x' }, [0]], [{ hojas: [hoja('A', ['x'])] }, 'x'], [{ hojas: [hoja('A', ['x'])] }, null]
    ];
    const formaDeEjecucion = formaDe(tablaDe('ejecucion'));
    casos.push([formaDeEjecucion, [0, 1, 2, 3, 4, 5, 6]], [formaDeEjecucion, [2, 4]], [formaDeEjecucion, [5, 3, 1]]);
    let semilla = 7;
    const azar = (n) => {
      semilla = (semilla * 1103515245 + 12345) % 2147483648;
      return semilla % n;
    };
    for (let i = 0; i < 300; i++) {
      const hojas = Array.from({ length: azar(7) }, (_, h) => hoja(`H${h}`, ['a', 'b', 'c', 'd'].filter(() => azar(2) === 1)));
      const entran = Array.from({ length: azar(9) }, () => azar(9) - 1);
      casos.push([{ hojas }, entran]);
    }
    for (const [forma, entran] of casos) {
      assert.deepEqual(plano(F.agruparTablasDf(forma, entran)), agruparTablas(forma, entran), JSON.stringify([forma, entran]));
    }
  });

  // Lo que controla la pestaña antes de mandar da los mismos errores (campo y mensaje) que el servidor: validarFicha y, para marcarla
  // revisada, faltasParaMarcarRevisada
  describe('erroresDeLaFichaDf da los errores del servidor', () => {
    const forma = formaDe(TABLA_CSV);
    const base = () => armarBorrador({ tabla: TABLA_CSV, forma });
    const delServidor = (ficha, revisada) => {
      const validada = validarFicha(ficha, forma);
      if (!validada.ok) return validada.errores;
      return revisada ? faltasParaMarcarRevisada(validada.ficha, 'CSV') : [];
    };
    const ordenados = (errores) => plano(errores).sort((a, b) => a.campo.localeCompare(b.campo));
    const largo = (n, letra = 'a') => letra.repeat(n);
    const conTabla = (cambiar) => {
      const ficha = base();
      cambiar(ficha.tablas[0], ficha);
      return ficha;
    };
    const indice = (ficha, nombre) => ficha.tablas[0].columnas.findIndex((columna) => columna.nombre === nombre);
    const CASOS = {
      'el borrador, sin errores': conTabla(() => {}),
      'los nombres de cada fila y de lo que se cuenta: vacíos y largos': conTabla((t) => {
        Object.assign(t.cada_fila, { una: '   ', varias: largo(121) });
        Object.assign(t.se_cuenta, { una: largo(120), varias: '' });
      }),
      'los valores distintos sin columna': conTabla((t) => { Object.assign(t.se_cuenta, { tipo: 'distintos', columna: null }); }),
      'la fecha: una columna que no es de Fecha o período': conTabla((t) => { t.fecha = { tipo: 'columna', columna: 'barrio' }; }),
      'la fecha: una columna sin elegir': conTabla((t) => { t.fecha = { tipo: 'columna', columna: null }; }),
      'el año sin elegir y el mes que no es Código': conTabla((t, f) => {
        t.columnas[indice(f, 'mes')].tipo = 'codigo';
        t.fecha = { tipo: 'anio_mes', anio: null, mes: 'barrio' };
      }),
      'el año que no es Código': conTabla((t) => { t.fecha = { tipo: 'anio_mes', anio: 'reclamos', mes: null }; }),
      'las reglas: once, una sin valor, una larga y una vacía sin valor': conTabla((t) => {
        t.reglas = Array.from({ length: 11 }, () => ({ columna: 'barrio', condicion: 'es', valor: 'Centro Inventado' }));
        t.reglas[2].valor = '  ';
        t.reglas[3].valor = largo(121);
        t.reglas[4] = { columna: 'barrio', condicion: 'vacia', valor: null };
      }),
      'la unidad larga de un Número (la de un Texto no se mira), «Qué es» y la aclaración largos': conTabla((t, f) => {
        t.columnas[indice(f, 'reclamos')].unidad = largo(121);
        Object.assign(t.columnas[indice(f, 'barrio')], { unidad: largo(200) });
        t.columnas[indice(f, 'monto')].que_es = largo(201);
        t.aclaracion = largo(301);
      }),
      'los topes se cuentan con Array.from: 200 emojis entran, 201 no': conTabla((t, f) => {
        t.columnas[indice(f, 'monto')].que_es = largo(200, '😀');
        t.columnas[indice(f, 'reclamos')].que_es = largo(201, '😀');
      }),
      'sin ninguna hoja que entra': (() => ({ ...base(), entran: [], tablas: [] }))(),
      'para marcarla: un Número sin formato y otro que no se suma entre fechas, sin fecha': conTabla((t, f) => {
        t.columnas[indice(f, 'monto')].formato = null;
        Object.assign(t.columnas[indice(f, 'reclamos')], { se_suma: 'no_fechas' });
        t.fecha = null;
      })
    };
    for (const [nombre, ficha] of Object.entries(CASOS)) {
      for (const revisada of [false, true]) {
        it(`${nombre}${revisada ? ', para marcarla revisada' : ''}`, () => {
          const navegador = F.erroresDeLaFichaDf(ficha, { formato: 'CSV' }, revisada);
          assert.deepEqual(ordenados(navegador), ordenados(delServidor(ficha, revisada)));
        });
      }
    }
    it('los casos cubren errores de verdad (no solo fichas buenas)', () => {
      assert.ok(Object.values(CASOS).filter((ficha) => delServidor(ficha, true).length > 0).length >= 10);
      assert.deepEqual(plano(F.erroresDeLaFichaDf(CASOS['para marcarla: un Número sin formato y otro que no se suma entre fechas, sin fecha'], { formato: 'CSV' }, true))
        .map((error) => error.mensaje).sort(), [MENSAJES_DE_LA_FICHA.fecha_falta, MENSAJES_DE_LA_FICHA.formato_falta].sort());
      // Un XLSX no pide el formato de los números
      const ficha = CASOS['para marcarla: un Número sin formato y otro que no se suma entre fechas, sin fecha'];
      assert.deepEqual(plano(F.erroresDeLaFichaDf(ficha, { formato: 'XLSX' }, true)).map((error) => error.campo), ['tablas.0.fecha']);
    });
  });
});

// =====================================================
// La lista
// =====================================================
describe('la lista de los archivos', () => {
  const filas = (html) => [...html.matchAll(/<button type="button" class="df-item" id="df-archivo-(\d+)"[^>]*>([\s\S]*?)<\/button>/g)]
    .map(([, lugar, cuerpo]) => [Number(lugar), textoDe(cuerpo)]);

  it('los cuatro filtros, con la cantidad del servidor y el elegido apretado', () => {
    const html = F.htmlDeLosFiltrosDeFichas(CANTIDADES, 'para_revisar');
    const chips = [...html.matchAll(/<button type="button" class="ar-chip" id="df-filtro-([a-z_]+)" data-df-filtro="\1" aria-pressed="(true|false)">([\s\S]*?)<\/button>/g)]
      .map(([, clave, apretado, cuerpo]) => [clave, apretado, textoDe(cuerpo)]);
    assert.deepEqual(chips, [['pedidas', 'false', 'Pedidas sin ficha 2'], ['para_revisar', 'true', 'Para revisar 1'],
      ['revisadas', 'false', 'Revisadas 2'], ['todas', 'false', 'Todas 5']]);
    assert.match(F.htmlDeLosFiltrosDeFichas({ todas: 1234 }, 'todas'), /Todas <b>1\.234<\/b>/);
    assert.match(F.htmlDeLosFiltrosDeFichas(null, 'todas'), /Todas <b>—<\/b>/);
  });

  it('cada filtro: «Pedidas sin ficha» (sin revisar y con pedidas), «Para revisar», «Revisadas» y «Todas», en el orden del servidor', () => {
    const lugares = (filtro) => filas(F.htmlDeLaListaDeFichas(archivos(), filtro, '')).map(([lugar]) => lugar);
    assert.deepEqual(lugares('pedidas'), [0, 1]);
    assert.deepEqual(lugares('para_revisar'), [1]);
    assert.deepEqual(lugares('revisadas'), [2, 4]);
    assert.deepEqual(lugares('todas'), [0, 1, 2, 3, 4]);
  });

  it('cada archivo: su nombre y su formato, el dataset, el estado con su nombre (no solo el color) y las pedidas', () => {
    const vistas = filas(F.htmlDeLaListaDeFichas(archivos(), 'todas', ''));
    assert.deepEqual(vistas.map(([, texto]) => texto), [
      'Ejecución inventada al 30/09 XLSX Ejecución presupuestaria inventada Sin revisar 4 pedidas',
      'Reclamos inventados CSV Reclamos vecinales inventados Para revisar 2 pedidas',
      'Pasajeros aéreos inventados XLSX Tráfico de pasajeros inventado Revisada 3 pedidas',
      'Plantel inventado XLSX Empleados municipales inventados Sin ficha',
      'Líneas inventadas GeoJSON Transporte público inventado Revisada'
    ]);
    const html = F.htmlDeLaListaDeFichas([{ ...ARCHIVOS[0], pedidas: 1 }], 'todas', '');
    assert.match(html, /<span class="df-etq df-etq-sin-revisar"><svg aria-hidden="true"[^>]*>[\s\S]*?<\/svg>Sin revisar<\/span>/);
    assert.match(html, /<span class="df-item-pedidas">1 pedida<\/span>/);
  });

  it('el buscador, sin tildes ni mayúsculas, en el nombre del archivo y en el título del dataset', () => {
    const lugares = (busqueda, filtro = 'todas') => filas(F.htmlDeLaListaDeFichas(archivos(), filtro, busqueda)).map(([lugar]) => lugar);
    assert.deepEqual(lugares('EJECUCION'), [0]);
    assert.deepEqual(lugares('  lineas   INVENTADAS '), [4]);
    assert.deepEqual(lugares('transporte'), [4]);
    assert.deepEqual(lugares('trafico'), [2]);
    assert.deepEqual(lugares('inventad', 'revisadas'), [2, 4]);
    assert.equal(textoDe(F.htmlDeLaListaDeFichas(archivos(), 'todas', 'nada que ver')), 'Ningún archivo coincide con lo que buscaste.');
  });

  it('sin archivos, un texto por filtro', () => {
    const vacio = (filtro) => textoDe(F.htmlDeLaListaDeFichas([], filtro, ''));
    assert.equal(vacio('pedidas'), 'No hay archivos con cuentas pedidas que esperen su ficha.');
    assert.equal(vacio('para_revisar'), 'No hay fichas para revisar.');
    assert.equal(vacio('revisadas'), 'Todavía no hay fichas revisadas.');
    assert.equal(vacio('todas'), 'No hay archivos que puedan tener ficha.');
  });

  it('el elegido lleva aria-current; de a 20, con «Mostrar más» y cuántos se ven de cuántos', () => {
    const html = F.htmlDeLaListaDeFichas(archivos(), 'todas', '', { elegida: 'r-pasajeros' });
    assert.deepEqual([...html.matchAll(/id="(df-archivo-\d+)"[^>]*aria-current="true"/g)].map(([, id]) => id), ['df-archivo-2']);
    const muchos = Array.from({ length: 45 }, (_, i) => ({ ...ARCHIVOS[3], recurso_id: `r-${i}`, nombre: `Archivo inventado ${i}` }));
    const primera = F.htmlDeLaListaDeFichas(muchos, 'todas', '');
    assert.equal(filas(primera).length, 20);
    assert.match(primera, /<div class="df-lista-pie"><span>20 de 45<\/span><button type="button" class="ar-btn ar-btn-borde ar-btn-chico" id="df-mas" data-df-mas>Mostrar más \(20\)<\/button><\/div>/);
    const ultima = F.htmlDeLaListaDeFichas(muchos, 'todas', '', { mostrar: 40 });
    assert.match(ultima, /<span>40 de 45<\/span><button[^>]*>Mostrar más \(5\)<\/button>/);
    assert.doesNotMatch(F.htmlDeLaListaDeFichas(muchos, 'todas', '', { mostrar: 60 }), /data-df-mas/);
  });

  it('todo lo del servidor va escapado; un estado desconocido sale tal cual, escapado', () => {
    const html = F.htmlDeLaListaDeFichas([{ ...ARCHIVOS[0], nombre: '<img src=x onerror=alert(1)>', formato: '"><b>', dataset_titulo: 'A & <b>B</b>', estado: '<i>raro</i>' }], 'todas', '');
    assert.doesNotMatch(html, /<img|<b>|<i>/);
    assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.match(html, /A &amp; &lt;b&gt;B&lt;\/b&gt;/);
    assert.match(html, /&lt;i&gt;raro&lt;\/i&gt;<\/span>/);
  });
});

// =====================================================
// La ficha
// =====================================================
describe('la ficha', () => {
  const secciones = (html) => [...html.matchAll(/<h3 class="df-h3"[^>]*><span class="df-num">(\d+)<\/span>([\s\S]*?)<\/h3>/g)]
    .map(([, numero, texto]) => `${numero} ${textoDe(texto)}`);
  const cabeza = (html) => textoDe(html.match(/<header class="df-cabeza">[\s\S]*?<\/header>/)?.[0] ?? '');

  it('la cabecera: el dataset, el archivo y su formato, la carga, las filas leídas en sus hojas, las pedidas y el estado', () => {
    const html = F.htmlDeLaFicha(EJECUCION());
    assert.equal(cabeza(html), 'Ejecución presupuestaria inventada Ejecución inventada al 30/09 XLSX Cargado en el portal el 08/11/2026 '
      + '47 filas leídas en 7 hojas 4 cuentas pedidas en los últimos 90 días Sin revisar Es el borrador que armó el sistema, o alguien '
      + 'la guardó sin marcarla. Hasta que alguien la revise, este archivo no suma.');
    assert.match(html, /<h2 class="df-titulo" id="df-titulo" tabindex="-1">Ejecución inventada al 30\/09 <span class="df-formato">XLSX<\/span><\/h2>/);
    const capas = cabeza(F.htmlDeLaFicha(COLECTIVOS()));
    assert.match(capas, /14 filas leídas en 4 capas/);
    const unaHoja = cabeza(F.htmlDeLaFicha({ ...PASAJEROS(), pedidas: 0, filas: 1 }));
    assert.match(unaHoja, /1 fila leída Ninguna cuenta pedida en los últimos 90 días/);
    assert.doesNotMatch(unaHoja, / en 1 hoja/);
  });

  it('el estado: revisada, con quién y cuándo; para revisar, con su motivo; quién la revisó solo sale si está revisada', () => {
    const revisada = cabeza(F.htmlDeLaFicha({ ...PASAJEROS(), estado: 'revisada', revisada_por: 'Persona Inventada', revisada_at: '2026-11-29 18:07:44' }));
    assert.match(revisada, /Revisada Revisada el 29\/11\/2026 por Persona Inventada\. Este archivo suma\.$/);
    const sinQuien = cabeza(F.htmlDeLaFicha({ ...PASAJEROS(), estado: 'revisada', revisada_por: null, revisada_at: '2026-11-29 18:07:44' }));
    assert.match(sinQuien, /Revisada el 29\/11\/2026\. Este archivo suma\.$/);
    const paraRevisar = cabeza(F.htmlDeLaFicha({ ...PASAJEROS(), estado: 'para_revisar', motivo: 'Cambió: columna nueva <b>monto</b>', revisada_por: 'Persona Inventada', revisada_at: '2026-09-01 10:00:00' }));
    assert.match(paraRevisar, /Para revisar Cambió: columna nueva <b>monto<\/b>\. Hasta que alguien la revise, este archivo no suma\.$/);
    assert.doesNotMatch(paraRevisar, /Persona Inventada|01\/09\/2026/);
    const sinRevisar = cabeza(F.htmlDeLaFicha({ ...PASAJEROS(), revisada_por: 'Persona Inventada', revisada_at: '2026-09-01 10:00:00' }));
    assert.doesNotMatch(sinRevisar, /Persona Inventada/);
    assert.match(F.htmlDeLaFicha({ ...PASAJEROS(), estado: 'para_revisar', motivo: 'Cambió: <b>x</b>' }), /Cambió: &lt;b&gt;x&lt;\/b&gt;\./);
  });

  it('un archivo que no puede tener ficha: la cabecera y su aviso, sin formulario ni botones', () => {
    const html = F.htmlDeLaFicha({ ...PASAJEROS(), ficha: null, forma: null, vista: null, filas: null, estado: 'sin_ficha',
      aviso: 'Este archivo tiene más filas de las que Datito puede leer: no se puede sumar entero, así que no lleva ficha.' });
    assert.match(textoDe(html), /Sin ficha Este archivo tiene más filas de las que Datito puede leer/);
    assert.doesNotMatch(html, /<form|df-guardar|df-marcar/);
  });

  it('las secciones de la spec (2.1), numeradas: con varias hojas, las hojas primero; con una, desde «Cada fila es»', () => {
    const SIETE = ['Cada fila es', 'Qué se cuenta', 'La columna que nombra cada fila (opcional)', 'Filas que no entran', 'Las columnas',
      'La fecha o el período', 'Aclaración para el vecino (opcional)'];
    assert.deepEqual(secciones(F.htmlDeLaFicha(PASAJEROS())), SIETE.map((titulo, i) => `${i + 1} ${titulo}`));
    const ejecucion = secciones(F.htmlDeLaFicha(EJECUCION()));
    assert.equal(ejecucion[0], '1 Las hojas que entran en las cuentas');
    // Las siete de cada tabla, en cada panel (tres tablas)
    assert.deepEqual(ejecucion.slice(1, 8), SIETE.map((titulo, i) => `${i + 2} ${titulo}`));
    assert.equal(ejecucion.length, 1 + 7 * 3);
    assert.equal(secciones(F.htmlDeLaFicha(COLECTIVOS()))[0], '1 Las capas que entran en las cuentas');
  });

  it('las hojas que entran: una casilla por hoja, con sus filas y columnas, marcadas las del borrador', () => {
    const html = F.htmlDeLaFicha(EJECUCION());
    const hojas = [...html.matchAll(/<label class="df-hoja" for="df-entran-(\d)"><input type="checkbox" id="df-entran-\1" name="df-entran-\1" aria-describedby="df-entran-error" data-df-hoja( checked)?><span><b>([^<]+)<\/b><small>([^<]+)<\/small>/g)]
      .map(([, lugar, marcada, nombre, detalle]) => [Number(lugar), Boolean(marcada), nombre, detalle]);
    assert.deepEqual(hojas, [[0, false, 'Aviso', '3 filas, 2 columnas'], [1, true, 'Ingresos', '7 filas, 6 columnas'],
      [2, true, 'Gastos_Ejecutivo', '7 filas, 10 columnas'], [3, true, 'Gastos_Concejo', '7 filas, 10 columnas'],
      [4, true, 'Gastos_Tribunal', '7 filas, 10 columnas'], [5, true, 'Gastos_Consolidado', '9 filas, 10 columnas'],
      [6, false, 'Diccionario', '7 filas, 4 columnas']]);
    // Los avisos de la vista del servidor, tal cual y escapados
    const conAviso = EJECUCION();
    conAviso.vista.avisos = ['La hoja «Gastos_<b>Consolidado</b>» tiene tantas filas como las otras de su tabla juntas: puede estar repitiéndolas.'];
    assert.match(F.htmlDeLaFicha(conAviso), /<p class="df-pista"><svg[^>]*>[\s\S]*?<\/svg><span>La hoja «Gastos_&lt;b&gt;Consolidado&lt;\/b&gt;» tiene tantas filas/);
  });

  it('una pestaña por tabla: tablist, tab y tabpanel, con la elegida a la vista y las otras ocultas', () => {
    const html = F.htmlDeLaFicha(EJECUCION(), { tabla: 1 });
    assert.match(html, /<p class="df-tablas-rotulo" id="df-tablas-rotulo">Estás revisando la tabla de<\/p>\s*<div class="df-pestanas" role="tablist" id="df-pestanas" aria-labelledby="df-tablas-rotulo">/);
    const pestanas = [...html.matchAll(/<button type="button" class="df-pestana" role="tab" id="df-pestana-(\d)" aria-controls="df-panel-\1" aria-selected="(true|false)" tabindex="(0|-1)" data-df-pestana="\1">([^<]+)<\/button>/g)]
      .map(([, t, elegida, tabindex, texto]) => [Number(t), elegida, tabindex, texto]);
    assert.deepEqual(pestanas, [[0, 'false', '-1', 'Ingresos'], [1, 'true', '0', 'Gastos_Ejecutivo, Gastos_Concejo y Gastos_Tribunal'],
      [2, 'false', '-1', 'Gastos_Consolidado']]);
    const paneles = [...html.matchAll(/<div class="df-panel" role="tabpanel" id="df-panel-(\d)" aria-labelledby="df-pestana-\1"( hidden)?>/g)]
      .map(([, t, oculto]) => [Number(t), Boolean(oculto)]);
    assert.deepEqual(paneles, [[0, true], [1, false], [2, true]]);
    // La tabla de varias hojas lo dice
    assert.match(textoDe(html), /Las hojas «Gastos_Ejecutivo», «Gastos_Concejo» y «Gastos_Tribunal» tienen las mismas columnas: van juntas en esta tabla, y la hoja es una categoría más\./);
    // Con una sola tabla, sin pestañas
    assert.doesNotMatch(F.htmlDeLaFicha(PASAJEROS()), /role="tablist"|role="tab"/);
  });

  it('las columnas: el tipo, los ejemplos, lo de su tipo y los valores de una Categoría con su cantidad', () => {
    const html = F.htmlDeLaFicha(PASAJEROS());
    const tipos = [...html.matchAll(/<select id="df-tablas-0-columnas-(\d)-tipo"[^>]*>([\s\S]*?)<\/select>/g)]
      .map(([, c, opciones]) => [Number(c), /<option value="([a-z]+)" selected>/.exec(opciones)?.[1]]);
    assert.deepEqual(tipos, [[0, 'fecha'], [1, 'codigo'], [2, 'categoria'], [3, 'numero']]);
    const columna = (c) => html.match(new RegExp(`<div class="df-columna" role="group" aria-labelledby="df-tablas-0-columnas-${c}-nombre">[\\s\\S]*?(?=<div class="df-columna" role|\\s*</div>\\s*</section>)`))?.[0] ?? '';
    assert.match(columna(2), /<p class="df-rotulo">Los valores más frecuentes<\/p><ul class="df-valores"><li class="df-valor">[^<]+ <b>\d+<\/b><\/li>/);
    assert.match(columna(2), /<input type="checkbox" id="df-tablas-0-columnas-2-se_filtra_siempre"/);
    assert.match(columna(3), /<select id="df-tablas-0-columnas-3-se_suma"/);
    assert.match(columna(3), /<input type="text" id="df-tablas-0-columnas-3-unidad"/);
    assert.doesNotMatch(columna(3), /formato/, 'un XLSX no pide el formato de los números');
    assert.match(columna(0), /<p class="df-uso-texto">Sirve para filtrar por año o por mes\.<\/p>/);
    assert.match(columna(1), /<p class="df-uso-texto">Se busca y se filtra; nunca se suma ni se promedia\.<\/p>/);
    assert.match(columna(0), /<div class="df-ejemplos"><span class="df-rotulo">Ejemplos<\/span>(<span class="df-ejemplo">[^<]+<\/span>){3}<\/div>/);
    // Un CSV pide el formato de los números, con el del borrador elegido
    const reclamos = F.htmlDeLaFicha(RECLAMOS());
    assert.match(reclamos, /<select id="df-tablas-0-columnas-3-formato"[^>]*><option value="punto">1234\.56<\/option><option value="coma" selected>1\.234,56<\/option><\/select>/);
  });

  it('una Categoría de una tabla de varias hojas: los valores de cada hoja, con su nombre; los que no entran a la vista, plegados', () => {
    const abierta = EJECUCION();
    const html = F.htmlDeLaFicha(abierta, { tabla: 1 });
    const panel = html.match(/<div class="df-panel" role="tabpanel" id="df-panel-1"[\s\S]*?(?=<div class="df-panel" role="tabpanel" id="df-panel-2")/)[0];
    for (const hoja of ['Gastos_Ejecutivo', 'Gastos_Concejo', 'Gastos_Tribunal']) {
      assert.ok(panel.includes(`<p class="df-rotulo">Los valores más frecuentes en ${hoja}</p>`), hoja);
    }
    const muchos = PASAJEROS();
    muchos.vista.hojas[0].columnas[2].valores = Array.from({ length: 12 }, (_, i) => ({ valor: `Aeropuerto <${i}>`, cantidad: 12 - i }));
    const conMuchos = F.htmlDeLaFicha(muchos);
    assert.equal((conMuchos.match(/<li class="df-valor">/g) ?? []).length, 12);
    assert.match(conMuchos, /<details class="df-mas-valores"><summary>Ver 4 valores más<\/summary><ul class="df-valores"><li class="df-valor">Aeropuerto &lt;8&gt; <b>4<\/b><\/li>/);
  });

  it('«Así lo dice Datito», con el plural y el singular de lo que se cuenta', () => {
    const abierta = COLECTIVOS();
    Object.assign(abierta.ficha.tablas[0].se_cuenta, { tipo: 'distintos', columna: 'linea', una: 'una línea de colectivo', varias: 'líneas de <colectivo>' });
    const html = F.htmlDeLaFicha(abierta);
    assert.match(html, /<p class="df-lectura"><span>Así lo dice Datito<\/span><span id="df-tablas-0-lectura">«Hay N líneas de &lt;colectivo&gt;» y «Hay una línea de colectivo»<\/span><\/p>/);
    assert.match(html, /<select id="df-tablas-0-se_cuenta-columna"[^>]*>[\s\S]*?<option value="linea" selected>linea<\/option>/);
    assert.equal(F.textoDeLaLecturaDf('', '  '), '«Hay N …» y «Hay …»');
  });

  it('«Propuesto por IA» en lo que propuso Haiku y «Del Diccionario del archivo» en lo que salió de su diccionario', () => {
    const abierta = PASAJEROS();
    abierta.ficha = aplicarPropuesta(abierta.ficha, { tablas: [{
      cada_fila: { una: 'un mes de un aeropuerto', varias: 'meses de un aeropuerto' }, se_cuenta: { una: 'un mes', varias: 'meses' },
      columnas: [{ nombre: 'pasajeros_totales', que_es: 'Pasajeros del mes.', unidad: 'pasajeros' }]
    }] });
    const html = F.htmlDeLaFicha(abierta);
    const marcas = [...html.matchAll(/<span class="df-marca df-marca-ia" id="([^"]+)">/g)].map(([, id]) => id);
    assert.deepEqual(marcas, ['df-tablas-0-cada_fila-ia', 'df-tablas-0-se_cuenta-ia', 'df-tablas-0-columnas-3-unidad-ia',
      'df-tablas-0-columnas-3-que_es-ia']);
    assert.match(html, /<span class="df-marca df-marca-ia" id="df-tablas-0-cada_fila-ia"><svg aria-hidden="true"[^>]*>[\s\S]*?<\/svg>Propuesto por IA<\/span>/);
    const ejecucion = F.htmlDeLaFicha(EJECUCION());
    assert.match(ejecucion, /<span class="df-marca" id="df-tablas-0-columnas-0-que_es-diccionario"><svg[^>]*>[\s\S]*?<\/svg>Del Diccionario del archivo<\/span>/);
  });

  it('el pie: «Guardar» y «Marcar revisada»; en una ficha revisada, el aviso de que «Guardar» la deja sin revisar', () => {
    const sinRevisar = F.htmlDeLaFicha(PASAJEROS());
    assert.match(sinRevisar, /<p class="df-acciones-ayuda" id="df-acciones-ayuda">«Guardar» la deja sin revisar: con «Marcar revisada», el archivo empieza a sumar\.<\/p>/);
    assert.match(sinRevisar, /<button type="button" class="ar-btn ar-btn-borde" id="df-guardar" data-df-guardar aria-describedby="df-acciones-ayuda">Guardar<\/button>/);
    assert.match(sinRevisar, /<button type="button" class="ar-btn ar-btn-tinta" id="df-marcar" data-df-marcar><svg[^>]*>[\s\S]*?<\/svg>Marcar revisada<\/button>/);
    assert.doesNotMatch(sinRevisar, /df-acciones-aviso/);
    const revisada = F.htmlDeLaFicha({ ...PASAJEROS(), estado: 'revisada' });
    assert.match(revisada, /<p class="df-acciones-aviso" id="df-acciones-aviso"><svg[^>]*>[\s\S]*?<\/svg><span>Está revisada\. Si guardás un cambio con «Guardar», queda sin revisar y el archivo deja de sumar hasta que alguien la marque\.<\/span><\/p>/);
    assert.match(revisada, /id="df-guardar" data-df-guardar aria-describedby="df-acciones-aviso df-acciones-ayuda"/);
  });

  it('el aviso de la IA del servidor, tal cual', () => {
    assert.match(F.htmlDeLaFicha({ ...PASAJEROS(), aviso_ia: 'No se pudieron proponer los nombres: completalos a mano.' }),
      /<p class="df-pista"><svg[^>]*>[\s\S]*?<\/svg><span>No se pudieron proponer los nombres: completalos a mano\.<\/span><\/p>/);
  });

  it('el singular y el plural de «Qué se cuenta» van en un grupo con su título; cada casilla de las hojas, atada a su error', () => {
    const html = F.htmlDeLaFicha(PASAJEROS());
    assert.match(html, /<div class="df-par" role="group" aria-labelledby="df-tablas-0-se_cuenta-titulo">\s*<div class="df-campo"><label for="df-tablas-0-se_cuenta-una">/);
    assert.match(html, /<div class="df-par" role="group" aria-labelledby="df-tablas-0-cada_fila-titulo">/);
    const casillas = [...F.htmlDeLaFicha(EJECUCION()).matchAll(/<input type="checkbox" id="df-entran-\d"[^>]*>/g)].map(([etiqueta]) => etiqueta);
    assert.equal(casillas.length, 7);
    for (const casilla of casillas) assert.match(casilla, /aria-describedby="df-entran-error"/);
  });

  it('cada control tiene su rótulo; los textos largos, su contador (sin maxlength); ningún id se repite', () => {
    for (const abierta of [EJECUCION(), PASAJEROS(), COLECTIVOS(), RECLAMOS()]) {
      const html = F.htmlDeLaFicha(abierta);
      const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
      assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], 'ningún id repetido');
      for (const [etiqueta] of html.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)) {
        const id = atributo(etiqueta, 'id');
        const conRotulo = html.includes(`<label for="${id}">`) || new RegExp(`<label [^>]*for="${id}"`).test(html);
        assert.ok(conRotulo, `${id} con su rótulo`);
      }
      assert.doesNotMatch(html, /maxlength/);
    }
    const html = F.htmlDeLaFicha(PASAJEROS());
    assert.match(html, /<textarea id="df-tablas-0-aclaracion" name="df-tablas-0-aclaracion" rows="2" data-df-original="" data-df-tope="300"[^>]*aria-describedby="df-tablas-0-aclaracion-ayuda df-tablas-0-aclaracion-cuenta df-tablas-0-aclaracion-error"/);
    assert.match(html, /<p class="df-cuenta" id="df-tablas-0-aclaracion-cuenta">0 de 300 caracteres<\/p>/);
    assert.equal(F.textoDelContadorDf('😀'.repeat(201), 200), '201 de 200 caracteres: sobran 1');
  });

  it('los errores de cada campo: aria-invalid, el mensaje atado con aria-describedby y, los que no tienen campo, arriba', () => {
    const errores = [{ campo: 'tablas.0.columnas.3.unidad', mensaje: 'Hasta 120 caracteres.' },
      { campo: 'tablas.0.cada_fila.una', mensaje: 'Completá este dato.' }, { campo: 'tablas', mensaje: 'Las tablas no coinciden con las hojas que entran.' }];
    const html = F.htmlDeLaFicha(PASAJEROS(), { errores });
    assert.match(html, /<input type="text" id="df-tablas-0-columnas-3-unidad"[^>]*aria-describedby="df-tablas-0-columnas-3-unidad-error" aria-invalid="true">/);
    assert.match(html, /<p class="df-error" id="df-tablas-0-columnas-3-unidad-error">Hasta 120 caracteres\.<\/p>/);
    assert.match(html, /<p class="df-error" id="df-tablas-0-cada_fila-una-error">Completá este dato\.<\/p>/);
    assert.match(html, /<p class="df-error" id="df-tablas-0-cada_fila-varias-error" hidden><\/p>/);
    assert.match(html, /<div class="df-errores" id="df-errores" tabindex="-1"><p>Revisá los datos marcados\.<\/p><ul><li>Las tablas no coinciden con las hojas que entran\.<\/li><\/ul><\/div>/);
    // Una pestaña con errores lo dice con su texto
    const ejecucion = F.htmlDeLaFicha(EJECUCION(), { errores: [{ campo: 'tablas.2.aclaracion', mensaje: 'Hasta 300 caracteres.' }] });
    assert.match(ejecucion, /id="df-pestana-2"[^>]*>Gastos_Consolidado<span class="df-pestana-error"><svg[^>]*>[\s\S]*?<\/svg>con datos marcados<\/span><\/button>/);
    assert.doesNotMatch(ejecucion, /id="df-pestana-0"[^>]*>Ingresos<span/);
  });

  it('el campo que va primero en la página, para enfocarlo', () => {
    const primero = (campos) => F.primerCampoDf(campos.map((campo) => ({ campo, mensaje: 'x' })));
    assert.equal(primero(['tablas.1.cada_fila.una', 'tablas.0.aclaracion', 'tablas.0.columnas.2.unidad']), 'tablas.0.columnas.2.unidad');
    assert.equal(primero(['tablas.0.fecha.columna', 'tablas.0.reglas.1.valor', 'tablas.0.reglas.0.valor']), 'tablas.0.reglas.0.valor');
    assert.equal(primero(['tablas.0.se_cuenta.varias', 'tablas.0.se_cuenta.columna']), 'tablas.0.se_cuenta.columna');
    assert.equal(primero(['tablas.0.cada_fila.varias', 'entran']), 'entran');
    assert.equal(primero([]), null);
  });
});

// =====================================================
// Lo que se lee del formulario
// =====================================================
describe('leerLaFicha: lo que la persona escribió, a la ficha', () => {
  for (const [nombre, abrir] of [['un libro de varias tablas', EJECUCION], ['una hoja', PASAJEROS], ['un zip de capas', COLECTIVOS], ['un CSV', RECLAMOS]]) {
    it(`sin cambios, la misma ficha (${nombre})`, () => {
      const abierta = abrir();
      assert.deepEqual(plano(F.leerLaFicha(formularioDe(F.htmlDeLaFicha(abierta)), abierta)), plano(abierta.ficha));
    });
  }

  it('los cambios de cada campo, recortados; vacío es null si no es obligatorio', () => {
    const abierta = PASAJEROS();
    const leida = plano(F.leerLaFicha(formularioDe(F.htmlDeLaFicha(abierta), {
      'df-tablas-0-cada_fila-una': '  un mes  ', 'df-tablas-0-cada_fila-varias': 'meses',
      'df-tablas-0-se_cuenta-tipo': 'distintos', 'df-tablas-0-columna_nombre': '',
      'df-tablas-0-columnas-3-tipo': 'numero', 'df-tablas-0-columnas-3-se_suma': 'no_fechas', 'df-tablas-0-columnas-3-unidad': ' pasajeros ',
      'df-tablas-0-columnas-2-se_filtra_siempre': { checked: true }, 'df-tablas-0-columnas-1-que_es': '  ',
      'df-tablas-0-fecha': 'anio_mes', 'df-tablas-0-aclaracion': ' 2026 llega hasta septiembre. '
    }), abierta));
    const tabla = leida.tablas[0];
    assert.deepEqual(tabla.cada_fila, { una: 'un mes', varias: 'meses', origen: null });
    assert.deepEqual(tabla.se_cuenta, { tipo: 'distintos', columna: null, una: 'una fila', varias: 'filas', origen: null });
    assert.equal(tabla.columna_nombre, null);
    assert.deepEqual(tabla.columnas[3], { nombre: 'pasajeros_totales', tipo: 'numero', se_suma: 'no_fechas', unidad: 'pasajeros',
      unidad_origen: null, formato: null, se_filtra_siempre: false, que_es: null, que_es_origen: null });
    assert.equal(tabla.columnas[2].se_filtra_siempre, true);
    assert.deepEqual(tabla.fecha, { tipo: 'anio_mes', anio: null, mes: null });
    assert.equal(tabla.aclaracion, '2026 llega hasta septiembre.');
  });

  it('una marca de la IA o del diccionario se va si la persona cambió el texto y queda si no', () => {
    const abierta = PASAJEROS();
    abierta.ficha = aplicarPropuesta(abierta.ficha, { tablas: [{
      cada_fila: { una: 'un mes de un aeropuerto', varias: 'meses de un aeropuerto' }, se_cuenta: { una: 'un mes', varias: 'meses' },
      columnas: [{ nombre: 'pasajeros_totales', que_es: 'Pasajeros del mes.', unidad: 'pasajeros' }, { nombre: 'aeropuerto_nombre', que_es: 'El aeropuerto.' }]
    }] });
    abierta.ficha.tablas[0].columnas[1] = { ...abierta.ficha.tablas[0].columnas[1], que_es: 'El código.', que_es_origen: 'diccionario' };
    const html = F.htmlDeLaFicha(abierta);
    const sinTocar = plano(F.leerLaFicha(formularioDe(html, { 'df-tablas-0-cada_fila-una': ' un mes de un aeropuerto ' }), abierta)).tablas[0];
    assert.equal(sinTocar.cada_fila.origen, 'ia');
    assert.equal(sinTocar.columnas[3].unidad_origen, 'ia');
    assert.equal(sinTocar.columnas[3].que_es_origen, 'ia');
    const tocada = plano(F.leerLaFicha(formularioDe(html, {
      'df-tablas-0-cada_fila-varias': 'meses', 'df-tablas-0-columnas-3-unidad': 'personas',
      'df-tablas-0-columnas-2-que_es': 'El aeropuerto inventado.', 'df-tablas-0-columnas-1-que_es': 'El código del aeropuerto.'
    }), abierta)).tablas[0];
    assert.equal(tocada.cada_fila.origen, null);
    assert.equal(tocada.se_cuenta.origen, 'ia', 'lo que no se tocó sigue marcado');
    assert.equal(tocada.columnas[3].unidad_origen, null);
    assert.equal(tocada.columnas[3].que_es_origen, 'ia');
    assert.equal(tocada.columnas[2].que_es_origen, null);
    assert.equal(tocada.columnas[1].que_es_origen, null, 'un texto que escribió la persona ya no es del diccionario');
    const igual = plano(F.leerLaFicha(formularioDe(html, { 'df-tablas-0-columnas-1-que_es': '  El código. ' }), abierta)).tablas[0];
    assert.equal(igual.columnas[1].que_es_origen, 'diccionario', 'sin cambiarlo, sigue siendo del diccionario');
    // Vacío, sin marca
    const vaciada = plano(F.leerLaFicha(formularioDe(html, { 'df-tablas-0-columnas-1-que_es': '' }), abierta)).tablas[0];
    assert.deepEqual([vaciada.columnas[1].que_es, vaciada.columnas[1].que_es_origen], [null, null]);
  });

  it('las reglas: «está vacía» no lleva valor; las hojas que entran, de sus casillas', () => {
    const abierta = EJECUCION();
    const leida = plano(F.leerLaFicha(formularioDe(F.htmlDeLaFicha(abierta), {
      'df-tablas-0-reglas-0-condicion': 'vacia', 'df-entran-0': { checked: true }, 'df-entran-5': { checked: false }
    }), abierta));
    assert.deepEqual(leida.tablas[0].reglas, [{ columna: 'nivel', condicion: 'vacia', valor: null }]);
    assert.deepEqual(leida.entran, [0, 1, 2, 3, 4]);
    assert.equal(leida.tablas.length, 3, 'las tablas las rearma reagruparLaFichaDf');
  });
});

describe('reagruparLaFichaDf: marcar o desmarcar una hoja rearma las tablas', () => {
  const sinNueva = (ficha) => ({ ...ficha, tablas: ficha.tablas.map(({ nueva, ...tabla }) => tabla) });

  it('sacar una hoja de una tabla de varias: la tabla sigue, con sus nombres y sin esa hoja; y vuelve como estaba', () => {
    const abierta = EJECUCION();
    abierta.ficha.tablas[1].cada_fila = { una: 'una partida', varias: 'partidas', origen: null };
    const sin = plano(F.reagruparLaFichaDf({ ...abierta.ficha, entran: [1, 2, 4, 5] }, abierta.forma, []));
    assert.deepEqual(sin.tablas.map((tabla) => tabla.hojas), [[1], [2, 4], [5]]);
    assert.deepEqual(sin.tablas[1].cada_fila, { una: 'una partida', varias: 'partidas', origen: null });
    assert.ok(validarFicha(sin, abierta.forma).ok, 'el servidor la acepta');
    // Vuelve a entrar: toma la de antes, que se recuerda
    const otraVez = plano(F.reagruparLaFichaDf({ ...sin, entran: [1, 2, 3, 4, 5] }, abierta.forma, abierta.ficha.tablas));
    assert.deepEqual(otraVez.tablas.map((tabla) => tabla.hojas), [[1], [2, 3, 4], [5]]);
    assert.deepEqual(otraVez.tablas[1].cada_fila, { una: 'una partida', varias: 'partidas', origen: null });
  });

  it('sumar una hoja que el borrador dejó afuera: una tabla nueva, con sus columnas como Texto; el servidor la acepta', () => {
    const abierta = EJECUCION();
    const con = plano(F.reagruparLaFichaDf({ ...abierta.ficha, entran: [0, 1, 2, 3, 4, 5] }, abierta.forma, []));
    assert.deepEqual(con.tablas.map((tabla) => tabla.hojas), [[0], [1], [2, 3, 4], [5]]);
    assert.equal(con.tablas[0].nueva, true);
    assert.deepEqual(con.tablas[0].columnas.map((columna) => [columna.nombre, columna.tipo]), [['Título', 'texto'], ['Ejecución presupuestaria', 'texto']]);
    assert.match(F.htmlDeLaFicha({ ...abierta, ficha: con }), /Esta tabla es nueva: sus columnas arrancan como Texto\. Elegí el tipo de cada una\./);
    const cuerpo = plano(F.cuerpoDelGuardadoDf(con, abierta, false));
    assert.ok(cuerpo.ficha.tablas.every((tabla) => !('nueva' in tabla)), '`nueva` no viaja');
    assert.ok(validarFicha(cuerpo.ficha, abierta.forma).ok, 'el servidor la acepta');
    assert.ok(validarFicha(sinNueva(con), abierta.forma).ok);
  });

  it('sin ninguna hoja, sin tablas: la pestaña pide marcar una', () => {
    const abierta = EJECUCION();
    const ninguna = plano(F.reagruparLaFichaDf({ ...abierta.ficha, entran: [] }, abierta.forma, []));
    assert.deepEqual(ninguna.tablas, []);
    assert.match(F.htmlDeLaFicha({ ...abierta, ficha: ninguna }), /<p class="ar-vacio">Marcá al menos una hoja para seguir\.<\/p>/);
    assert.deepEqual(plano(F.erroresDeLaFichaDf(ninguna, abierta, false)), [{ campo: 'entran', mensaje: MENSAJES_DE_LA_FICHA.entran }]);
  });
});

describe('el cuerpo del guardado', () => {
  it('la ficha, la forma que dio «abrir» y `revisada`: el true literal para «Marcar revisada»', () => {
    const abierta = PASAJEROS();
    const guardar = plano(F.cuerpoDelGuardadoDf(abierta.ficha, abierta, false));
    assert.deepEqual(Object.keys(guardar), ['ficha', 'forma', 'revisada']);
    assert.deepEqual(guardar, { ficha: plano(abierta.ficha), forma: plano(abierta.forma), revisada: false });
    assert.equal(F.cuerpoDelGuardadoDf(abierta.ficha, abierta, true).revisada, true);
    assert.equal(F.cuerpoDelGuardadoDf(abierta.ficha, abierta, 'true').revisada, false);
  });
});

// =====================================================
// Con un DOM falso: la carga, abrir, guardar, el foco y el teléfono
// =====================================================
const demorada = () => {
  let soltar;
  const promesa = new Promise((resolver) => { soltar = resolver; });
  return { promesa, soltar };
};
const esperar = () => new Promise((resolver) => setImmediate(resolver));
const camello = (nombre) => nombre.replace(/-([a-z])/g, (_, letra) => letra.toUpperCase());

// Una página con los contenedores fijos de configuracion.html. getElementById devuelve un elemento solo si su id está en la página
// (los fijos o los que está mostrando un contenedor), armado con lo que dice su etiqueta; al cambiar el HTML de un contenedor, sus
// elementos se arman de nuevo. `responder(pedido)` contesta cada fetch ({ status, body }); `telefono`, la pantalla angosta
const FIJOS = ['vista-fichas', 'fichas-marco', 'titulo-fichas', 'fichas-cuenta', 'buscar-ficha', 'fichas-filtros', 'fichas-lista',
  'fichas-detalle', 'fichas-anuncio'];
const CONTENEDORES = ['fichas-filtros', 'fichas-lista', 'fichas-detalle'];
const crearPagina = ({ responder, admin = true, telefono = false, confirmar = () => true } = {}) => {
  const documento = { activeElement: null, scrollingElement: { scrollTop: 0 } };
  const elementos = new Map();
  const html = () => CONTENEDORES.map((id) => elementos.get(id)?.html ?? '').join('');
  const nuevo = (id, etiqueta) => {
    const atributos = {};
    for (const [, nombre, valor] of (etiqueta ?? '').matchAll(/\s([a-z-]+)(?:="([^"]*)")?/g)) atributos[nombre] = valor === undefined ? '' : desescapar(valor);
    const dataset = Object.fromEntries(Object.entries(atributos).filter(([nombre]) => nombre.startsWith('data-'))
      .map(([nombre, valor]) => [camello(nombre.slice(5)), valor]));
    let valor = atributos.value ?? '';
    if (etiqueta?.startsWith('<textarea')) valor = desescapar(new RegExp(`${etiqueta.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([\\s\\S]*?)</textarea>`).exec(html())?.[1] ?? '');
    if (etiqueta?.startsWith('<select')) valor = controlesDe(new RegExp(`${etiqueta.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?</select>`).exec(html())?.[0] ?? '').get(id)?.value ?? '';
    const elemento = {
      id, etiqueta, atributos, dataset, value: valor, checked: 'checked' in atributos, hidden: 'hidden' in atributos || id === 'vista-fichas',
      disabled: 'disabled' in atributos, textContent: '', oyentes: {}, clases: new Set(), scrollLeft: 0,
      classList: { toggle(clase, si) { si ? elemento.clases.add(clase) : elemento.clases.delete(clase); }, add(c) { elemento.clases.add(c); }, remove(c) { elemento.clases.delete(c); } },
      setAttribute(nombre, v) { this.atributos[nombre] = String(v); },
      removeAttribute(nombre) { delete this.atributos[nombre]; },
      getAttribute(nombre) { return this.atributos[nombre] ?? null; },
      focus() {
        documento.activeElement = this;
        documento.enfocadoDeshabilitado = this.disabled === true;
      },
      addEventListener(tipo, fn) { (this.oyentes[tipo] ??= []).push(fn); },
      matches(selector) { return new RegExp(`\\s${selector.slice(1, -1)}(?=[\\s>=])`).test(etiqueta ?? ''); },
      closest(selector) {
        if (selector === '#df-formulario') return (html().match(/<form[\s\S]*?<\/form>/)?.[0] ?? '').includes(` id="${id}"`) ? elementoPorId('df-formulario') : null;
        return this.matches(selector) ? this : null;
      }
    };
    if (CONTENEDORES.includes(id)) {
      elemento.html = '';
      Object.defineProperty(elemento, 'innerHTML', {
        get() { return elemento.html; },
        set(nuevoHtml) {
          for (const otro of [...elementos.keys()]) if (!FIJOS.includes(otro) && elemento.html.includes(` id="${otro}"`)) elementos.delete(otro);
          elemento.html = nuevoHtml;
        }
      });
    }
    if (id === 'df-formulario') {
      elemento.elements = {
        namedItem: (nombre) => {
          const actual = html();
          if (actual.includes(` id="${nombre}"`)) return elementoPorId(nombre);
          const radios = [...actual.matchAll(new RegExp(`<input type="radio" name="${nombre}" id="([^"]+)"`, 'g'))].map(([, idRadio]) => elementoPorId(idRadio));
          return radios.length > 0 ? { value: radios.find((radio) => radio.checked)?.atributos.value ?? '' } : null;
        }
      };
    }
    return elemento;
  };
  const elementoPorId = (id) => {
    if (!elementos.has(id)) {
      const etiqueta = FIJOS.includes(id) ? null : etiquetaDe(html(), id);
      if (!FIJOS.includes(id) && etiqueta === null) return null;
      elementos.set(id, nuevo(id, etiqueta));
    }
    return elementos.get(id);
  };
  let alCargar = null;
  Object.assign(documento, {
    addEventListener: (tipo, fn) => { if (tipo === 'DOMContentLoaded') alCargar = fn; },
    getElementById: elementoPorId, querySelector: () => null, querySelectorAll: () => []
  });
  const pedidos = [];
  const toasts = [];
  const confirmaciones = [];
  const contexto = vm.createContext({
    CONFIG: { API_URL: '/api' }, console, document: documento, window: { location: {} },
    matchMedia: () => ({ matches: telefono }),
    Auth: { isAuthenticated: () => true, isAdmin: () => admin, getAuthHeaders: () => ({ 'Content-Type': 'application/json' }) },
    showToast: (mensaje, tipo) => toasts.push([mensaje, tipo]),
    confirm: (texto) => { confirmaciones.push(texto); return confirmar(texto); },
    fetch: async (url, opciones = {}) => {
      const pedido = { metodo: opciones.method, ruta: url.replace(/^\/api/, ''), cuerpo: opciones.body === undefined ? undefined : JSON.parse(opciones.body) };
      pedidos.push(pedido);
      const respuesta = await responder(pedido);
      if (respuesta instanceof Error) throw respuesta;
      const { status = 200, body = {} } = respuesta;
      return { ok: status >= 200 && status < 300, status, json: async () => body };
    }
  });
  vm.runInContext(leer('js/api.js'), contexto);
  vm.runInContext(leer('js/datito-fichas.js'), contexto);
  const elemento = (id) => elementoPorId(id);
  const evento = (id, extra = {}) => ({ target: elemento(id), preventDefault() {}, ...extra });
  const clic = (id) => contexto.alHacerClicEnFichasDf(evento(id));
  const escribir = (id, valor) => {
    elemento(id).value = valor;
    return contexto.alEscribirEnFichasDf(evento(id));
  };
  const cambiar = (id, cambios) => {
    Object.assign(elemento(id), cambios);
    return contexto.alCambiarEnFichasDf(evento(id));
  };
  const elegirRadio = (id) => {
    const nombre = elemento(id).atributos.name;
    for (const [, otro] of html().matchAll(new RegExp(`<input type="radio" name="${nombre}" id="([^"]+)"`, 'g'))) elemento(otro).checked = otro === id;
    return contexto.alCambiarEnFichasDf(evento(id));
  };
  const detalle = () => elemento('fichas-detalle').innerHTML;
  // El estado de la pestaña (un const: no es una propiedad del global del vm)
  const estado = () => vm.runInContext('estadoDeFichasDf', contexto);
  return { contexto, elemento, documento, pedidos, toasts, confirmaciones, clic, escribir, cambiar, elegirRadio, detalle, estado, alCargar: () => alCargar?.() };
};

// Un servidor falso con las fichas de cada archivo: GET la lista, POST abrir la ficha y PUT la guarda como venga (o `alGuardar`)
const servidor = ({ fichas = { 'r-ejecucion': EJECUCION, 'r-reclamos': RECLAMOS, 'r-pasajeros': PASAJEROS, 'r-colectivos': COLECTIVOS }, alGuardar } = {}) => async (pedido) => {
  if (pedido.metodo === 'GET' && pedido.ruta === '/datito/fichas') return { body: { success: true, data: { archivos: archivos(), cantidades: { ...CANTIDADES } } } };
  const abrir = /^\/datito\/fichas\/([^/]+)\/abrir$/.exec(pedido.ruta);
  if (pedido.metodo === 'POST' && abrir) {
    const id = decodeURIComponent(abrir[1]);
    const armar = fichas[id];
    if (!armar) return { status: 404, body: { success: false, error: 'No existe ese archivo.' } };
    const { pedidas, ...data } = { ...armar(), recurso_id: id };
    return { body: { success: true, data } };
  }
  const guardar = /^\/datito\/fichas\/([^/]+)$/.exec(pedido.ruta);
  if (pedido.metodo === 'PUT' && guardar) {
    if (alGuardar) return alGuardar(pedido);
    const id = decodeURIComponent(guardar[1]);
    const { pedidas, ...data } = { ...fichas[id](), recurso_id: id, ficha: pedido.cuerpo.ficha,
      estado: pedido.cuerpo.revisada === true ? 'revisada' : 'sin_revisar', revisada_por: pedido.cuerpo.revisada === true ? 'Persona Inventada' : null,
      revisada_at: pedido.cuerpo.revisada === true ? '2026-12-01 12:00:00' : null };
    return { body: { success: true, data } };
  }
  return { status: 500, body: { success: false, error: 'Inesperado' } };
};

// La página con la lista cargada y una ficha abierta
const conFicha = async ({ recurso = 'r-pasajeros', ...opciones } = {}) => {
  const pagina = crearPagina({ responder: servidor(opciones), telefono: opciones.telefono ?? false });
  await pagina.contexto.cargarFichas();
  if (en_ficha(pagina) !== recurso) {
    const lugar = ARCHIVOS.findIndex((archivo) => archivo.recurso_id === recurso);
    pagina.estado().filtro = 'todas';
    pagina.contexto.dibujarLaListaDf();
    await pagina.clic(`df-archivo-${lugar}`);
  }
  return pagina;
};
const en_ficha = (pagina) => pagina.estado().abierta?.recurso_id ?? null;

describe('datito-fichas.js con un DOM: la lista y abrir una ficha', () => {
  it('cargarFichas pide la lista y dibuja los filtros, la lista y la cuenta; empieza en «Pedidas sin ficha» si hay alguna', async () => {
    const pagina = crearPagina({ responder: servidor(), telefono: true });
    await pagina.contexto.cargarFichas();
    assert.deepEqual(pagina.pedidos.map(({ metodo, ruta }) => [metodo, ruta]), [['GET', '/datito/fichas']]);
    assert.equal(pagina.elemento('fichas-filtros').innerHTML, F.htmlDeLosFiltrosDeFichas(CANTIDADES, 'pedidas'));
    assert.equal(pagina.elemento('fichas-lista').innerHTML, F.htmlDeLaListaDeFichas(archivos(), 'pedidas', '', {}));
    assert.equal(pagina.elemento('fichas-cuenta').textContent, '5 archivos');
  });

  it('sin pedidas, empieza en «Todas»; dos aperturas juntas hacen un solo pedido; un error o un 401 lo dicen', async () => {
    const sinPedidas = crearPagina({ telefono: true, responder: () => ({ body: { success: true, data: { archivos: archivos(), cantidades: { ...CANTIDADES, pedidas_sin_ficha: 0 } } } }) });
    await Promise.all([sinPedidas.contexto.cargarFichas(), sinPedidas.contexto.cargarFichas()]);
    assert.equal(sinPedidas.pedidos.length, 1);
    assert.equal(sinPedidas.estado().filtro, 'todas');
    const falla = crearPagina({ responder: () => ({ status: 500, body: { success: false, error: 'Error al obtener las fichas de Datito' } }) });
    await falla.contexto.cargarFichas();
    assert.equal(falla.elemento('fichas-lista').innerHTML, '<p class="aviso aviso-error">No se pudieron cargar las fichas. Probá de nuevo en unos minutos.</p>');
    const rara = crearPagina({ responder: () => ({ body: { success: true, data: { archivos: 'x' } } }) });
    await rara.contexto.cargarFichas();
    assert.match(rara.elemento('fichas-lista').innerHTML, /No se pudieron cargar las fichas/);
    const sinSesion = crearPagina({ responder: () => ({ status: 401, body: { success: false, error: 'Token inválido' } }) });
    await sinSesion.contexto.cargarFichas();
    assert.equal(sinSesion.elemento('fichas-lista').innerHTML, '<p class="aviso aviso-error">Tu sesión venció. <a href="login.html">Volvé a ingresar.</a></p>');
  });

  it('en lo ancho abre la primera ficha de la lista sin mover el foco; en el teléfono, no abre ninguna', async () => {
    const ancha = crearPagina({ responder: servidor() });
    await ancha.contexto.cargarFichas();
    assert.deepEqual(ancha.pedidos.map(({ metodo, ruta }) => [metodo, ruta]), [['GET', '/datito/fichas'], ['POST', '/datito/fichas/r-ejecucion/abrir']]);
    assert.equal(ancha.documento.activeElement, null);
    assert.match(ancha.detalle(), /<h2 class="df-titulo" id="df-titulo" tabindex="-1">Ejecución inventada al 30\/09/);
    assert.match(ancha.elemento('fichas-lista').innerHTML, /id="df-archivo-0" data-df-abrir="0" aria-current="true"/);
    // Volver a la pestaña no abre otra
    await ancha.contexto.cargarFichas();
    assert.equal(ancha.pedidos.filter(({ metodo }) => metodo === 'POST').length, 1);
    const telefono = crearPagina({ responder: servidor(), telefono: true });
    await telefono.contexto.cargarFichas();
    assert.equal(telefono.pedidos.filter(({ metodo }) => metodo === 'POST').length, 0);
  });

  it('un archivo de la lista: abre su ficha con sus pedidas y el foco va a su título; en el teléfono, la ficha en lugar de la lista', async () => {
    const pagina = crearPagina({ responder: servidor(), telefono: true });
    await pagina.contexto.cargarFichas();
    await pagina.clic('df-archivo-0');
    assert.deepEqual(pagina.pedidos.at(-1), { metodo: 'POST', ruta: '/datito/fichas/r-ejecucion/abrir', cuerpo: undefined });
    assert.ok(pagina.elemento('fichas-marco').clases.has('df-con-ficha'));
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-titulo'));
    assert.match(textoDe(pagina.detalle()), /4 cuentas pedidas en los últimos 90 días/);
    // «Volver a la lista»: la lista otra vez, con el foco en el archivo
    pagina.clic('df-volver');
    assert.ok(!pagina.elemento('fichas-marco').clases.has('df-con-ficha'));
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-archivo-0'));
  });

  it('el id del portal va codificado en la ruta; un 404 o un 500 dicen el error del servidor en lugar de la ficha', async () => {
    const pagina = crearPagina({ responder: servidor({ fichas: { 'r/raro?x': PASAJEROS } }), telefono: true });
    await pagina.contexto.cargarFichas();
    pagina.estado().datos.archivos.push({ ...ARCHIVOS[0], recurso_id: 'r/raro?x' });
    await pagina.contexto.abrirFichaDf('r/raro?x');
    assert.equal(pagina.pedidos.at(-1).ruta, '/datito/fichas/r%2Fraro%3Fx/abrir');
    await pagina.contexto.abrirFichaDf('r-no-existe');
    assert.match(pagina.detalle(), /<p class="aviso aviso-error">No existe ese archivo\.<\/p>/);
  });

  it('los filtros y el buscador vuelven a dibujar la lista y lo anuncian; «Mostrar más» lleva el foco al primero nuevo', async () => {
    const pagina = crearPagina({ responder: servidor(), telefono: true });
    await pagina.contexto.cargarFichas();
    pagina.clic('df-filtro-revisadas');
    assert.equal(pagina.elemento('fichas-lista').innerHTML, F.htmlDeLaListaDeFichas(archivos(), 'revisadas', '', {}));
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-filtro-revisadas'));
    assert.equal(pagina.elemento('fichas-anuncio').textContent, '2 archivos');
    pagina.escribir('buscar-ficha', 'LÍNEAS');
    assert.equal(pagina.elemento('fichas-lista').innerHTML, F.htmlDeLaListaDeFichas(archivos(), 'revisadas', 'LÍNEAS', {}));
    assert.equal(pagina.elemento('fichas-anuncio').textContent, '1 archivo');
    const muchos = Array.from({ length: 25 }, (_, i) => ({ ...ARCHIVOS[3], recurso_id: `r-${i}`, nombre: `Inventado ${i}` }));
    pagina.estado().datos.archivos = muchos;
    pagina.escribir('buscar-ficha', '');
    pagina.clic('df-filtro-todas');
    pagina.clic('df-mas');
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-archivo-20'));
  });
});

describe('datito-fichas.js con un DOM: «Guardar» y «Marcar revisada»', () => {
  it('«Guardar»: manda la ficha con la forma y revisada false; los botones, deshabilitados hasta la respuesta; un doble clic, un pedido', async () => {
    const respuesta = demorada();
    const pagina = await conFicha({ alGuardar: () => respuesta.promesa });
    const abierta = pagina.estado().abierta;
    const guardado = pagina.clic('df-guardar');
    assert.equal(pagina.elemento('df-guardar').disabled, true);
    assert.equal(pagina.elemento('df-marcar').disabled, true);
    pagina.clic('df-guardar');
    pagina.clic('df-marcar');
    const puts = pagina.pedidos.filter(({ metodo }) => metodo === 'PUT');
    assert.equal(puts.length, 1);
    assert.equal(puts[0].ruta, '/datito/fichas/r-pasajeros');
    assert.deepEqual(puts[0].cuerpo, { ficha: plano(abierta.ficha), forma: plano(abierta.forma), revisada: false });
    const { pedidas, ...data } = { ...PASAJEROS(), recurso_id: 'r-pasajeros' };
    respuesta.soltar({ body: { success: true, data } });
    await guardado;
    await esperar();
    assert.equal(pagina.elemento('df-guardar').disabled, false);
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-guardar'), 'el foco vuelve al botón');
    assert.deepEqual(pagina.toasts.at(-1), ['Ficha guardada: queda sin revisar y el archivo no suma hasta que alguien la marque.', 'success']);
    assert.equal(pagina.elemento('fichas-anuncio').textContent, 'Ficha guardada: queda sin revisar y el archivo no suma hasta que alguien la marque.');
    // Vuelve a pedir la lista (los estados y las cantidades)
    assert.deepEqual(pagina.pedidos.at(-1), { metodo: 'GET', ruta: '/datito/fichas', cuerpo: undefined });
  });

  it('«Marcar revisada»: el true literal; dibuja lo que respondió el servidor, con quién la revisó, y el foco vuelve al botón', async () => {
    const pagina = await conFicha();
    await pagina.clic('df-marcar');
    const put = pagina.pedidos.find(({ metodo }) => metodo === 'PUT');
    assert.equal(put.cuerpo.revisada, true);
    assert.match(textoDe(pagina.detalle()), /Revisada el 01\/12\/2026 por Persona Inventada\. Este archivo suma\./);
    assert.match(pagina.detalle(), /id="df-acciones-aviso"/);
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-marcar'));
    assert.deepEqual(pagina.toasts.at(-1), ['Ficha revisada: el archivo ya suma.', 'success']);
  });

  it('lo que la persona escribió viaja; lo que cambió de lo propuesto por la IA va sin la marca, y su marca se esconde al escribir', async () => {
    const pagina = await conFicha({
      fichas: {
        'r-pasajeros': () => {
          const abierta = PASAJEROS();
          abierta.ficha = aplicarPropuesta(abierta.ficha, { tablas: [{ cada_fila: { una: 'un mes', varias: 'meses' }, se_cuenta: { una: 'un mes', varias: 'meses' },
            columnas: [{ nombre: 'pasajeros_totales', unidad: 'pasajeros' }] }] });
          Object.assign(abierta.ficha.tablas[0].columnas[1], { que_es: 'El código.', que_es_origen: 'diccionario' });
          return abierta;
        }
      }
    });
    pagina.escribir('df-tablas-0-columnas-3-unidad', 'personas');
    assert.equal(pagina.elemento('df-tablas-0-columnas-3-unidad-ia').hidden, true);
    pagina.escribir('df-tablas-0-columnas-3-unidad', ' pasajeros ');
    assert.equal(pagina.elemento('df-tablas-0-columnas-3-unidad-ia').hidden, false, 'como estaba: la marca vuelve');
    pagina.escribir('df-tablas-0-cada_fila-varias', 'meses del año');
    assert.equal(pagina.elemento('df-tablas-0-cada_fila-ia').hidden, true);
    pagina.escribir('df-tablas-0-columnas-1-que_es', 'El código inventado.');
    assert.equal(pagina.elemento('df-tablas-0-columnas-1-que_es-diccionario').hidden, true, 'lo escribió la persona');
    pagina.escribir('df-tablas-0-se_cuenta-varias', 'meses <del año>');
    assert.equal(pagina.elemento('df-tablas-0-lectura').textContent, '«Hay N meses <del año>» y «Hay un mes»');
    pagina.escribir('df-tablas-0-aclaracion', '😀'.repeat(301));
    assert.equal(pagina.elemento('df-tablas-0-aclaracion-cuenta').textContent, '301 de 300 caracteres: sobran 1');
    pagina.escribir('df-tablas-0-aclaracion', 'Los pasajeros inventados.');
    await pagina.clic('df-guardar');
    const tabla = pagina.pedidos.find(({ metodo }) => metodo === 'PUT').cuerpo.ficha.tablas[0];
    assert.deepEqual(tabla.cada_fila, { una: 'un mes', varias: 'meses del año', origen: null });
    assert.deepEqual(tabla.se_cuenta.origen, null);
    assert.deepEqual([tabla.columnas[3].unidad, tabla.columnas[3].unidad_origen], ['pasajeros', 'ia']);
    assert.deepEqual([tabla.columnas[1].que_es, tabla.columnas[1].que_es_origen], ['El código inventado.', null]);
    assert.equal(tabla.aclaracion, 'Los pasajeros inventados.');
  });

  it('lo que controla la pestaña: no pide nada, marca el campo con el mensaje del servidor y lo enfoca, en la pestaña de su tabla', async () => {
    const pagina = await conFicha({ recurso: 'r-ejecucion' });
    pagina.escribir('df-tablas-2-cada_fila-una', '');
    await pagina.clic('df-guardar');
    assert.equal(pagina.pedidos.filter(({ metodo }) => metodo === 'PUT').length, 0);
    assert.equal(pagina.estado().tabla, 2);
    assert.match(pagina.detalle(), /<div class="df-panel" role="tabpanel" id="df-panel-2" aria-labelledby="df-pestana-2">/);
    assert.match(pagina.detalle(), /id="df-tablas-2-cada_fila-una"[^>]*aria-invalid="true"/);
    assert.match(pagina.detalle(), /<p class="df-error" id="df-tablas-2-cada_fila-una-error">Completá este dato\.<\/p>/);
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-tablas-2-cada_fila-una'));
    assert.deepEqual(pagina.toasts.at(-1), ['Revisá los datos marcados.', 'error']);
    // Al escribir, el error de ese campo se va
    pagina.escribir('df-tablas-2-cada_fila-una', 'una partida');
    assert.equal(pagina.elemento('df-tablas-2-cada_fila-una').getAttribute('aria-invalid'), null);
    assert.equal(pagina.elemento('df-tablas-2-cada_fila-una-error').hidden, true);
    assert.deepEqual(plano(pagina.estado().errores), []);
  });

  it('«Marcar revisada» en un CSV con un Número sin formato: lo pide sin mandar nada; «Guardar», no', async () => {
    const pagina = await conFicha({
      recurso: 'r-reclamos',
      fichas: { 'r-reclamos': () => { const a = RECLAMOS(); a.ficha.tablas[0].columnas[3].formato = null; return a; } }
    });
    assert.match(pagina.detalle(), /<select id="df-tablas-0-columnas-3-formato"[^>]*><option value="" selected>Elegí el formato<\/option>/);
    await pagina.clic('df-marcar');
    assert.equal(pagina.pedidos.filter(({ metodo }) => metodo === 'PUT').length, 0);
    assert.match(pagina.detalle(), /<p class="df-error" id="df-tablas-0-columnas-3-formato-error">Para marcarla revisada, elegí el formato de los números\.<\/p>/);
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-tablas-0-columnas-3-formato'));
    await pagina.clic('df-guardar');
    assert.equal(pagina.pedidos.filter(({ metodo }) => metodo === 'PUT').length, 1);
  });

  it('el 400 del servidor: cada campo con su mensaje, el foco en el primero (en su pestaña) y los que no tienen campo, arriba', async () => {
    const pagina = await conFicha({
      recurso: 'r-ejecucion',
      alGuardar: () => ({ status: 400, body: { success: false, error: 'Los datos enviados no tienen un formato válido.', errores: [
        { campo: 'tablas.1.columnas.2.unidad', mensaje: 'Hasta <120> caracteres.' }, { campo: 'tablas', mensaje: 'Las tablas no coinciden con las hojas que entran.' },
        { campo: 'tablas.1.aclaracion', mensaje: 'Hasta 300 caracteres.' }] } })
    });
    await pagina.clic('df-guardar');
    assert.equal(pagina.estado().tabla, 1);
    assert.match(pagina.detalle(), /<p class="df-error" id="df-tablas-1-aclaracion-error">Hasta 300 caracteres\.<\/p>/);
    // La columna 2 de esa tabla no es un Número: el error no tiene su campo y va arriba, escapado, con el de las tablas
    assert.match(pagina.detalle(), /<div class="df-errores" id="df-errores" tabindex="-1"><p>Revisá los datos marcados\.<\/p><ul><li>Hasta &lt;120&gt; caracteres\.<\/li><li>Las tablas no coinciden con las hojas que entran\.<\/li><\/ul><\/div>/);
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-errores'));
    assert.equal(pagina.elemento('df-guardar').disabled, false);
  });

  it('un 409: lo dice con «Volver a abrir la ficha» (que la vuelve a pedir) y el foco vuelve al botón', async () => {
    const pagina = await conFicha({ alGuardar: () => ({ status: 409, body: { success: false, error: 'El archivo cambió en el portal: volvé a abrir la ficha.' } }) });
    await pagina.clic('df-guardar');
    assert.match(pagina.detalle(), /<div class="df-aviso df-aviso-conflicto"><svg[^>]*>[\s\S]*?<\/svg><span>El archivo cambió en el portal: volvé a abrir la ficha\.<\/span><button type="button" class="ar-btn ar-btn-borde ar-btn-chico" id="df-reabrir" data-df-reabrir>Volver a abrir la ficha<\/button><\/div>/);
    assert.deepEqual(pagina.toasts.at(-1), ['El archivo cambió en el portal: volvé a abrir la ficha.', 'error']);
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-guardar'));
    assert.equal(pagina.documento.enfocadoDeshabilitado, false);
    const antes = pagina.pedidos.length;
    await pagina.clic('df-reabrir');
    assert.deepEqual(pagina.pedidos.slice(antes).map(({ metodo, ruta }) => [metodo, ruta]), [['POST', '/datito/fichas/r-pasajeros/abrir']]);
    assert.equal(pagina.confirmaciones.length, 0, 'volver a abrir no pregunta');
    assert.doesNotMatch(pagina.detalle(), /df-aviso-conflicto/);
  });

  it('un 503, un 500 o sin conexión: el aviso; la ficha queda como estaba y los botones vuelven a andar', async () => {
    for (const [respuesta, mensaje] of [
      [{ status: 503, body: { success: false, error: 'No se pudo abrir el archivo para guardar la ficha. Probá de nuevo más tarde.' } }, 'No se pudo abrir el archivo para guardar la ficha. Probá de nuevo más tarde.'],
      [{ status: 500, body: {} }, 'No se pudo guardar la ficha. Probá de nuevo en unos minutos.'],
      [new TypeError('Failed to fetch'), 'No se pudo conectar con el servidor. Probá de nuevo en unos minutos.']
    ]) {
      const pagina = await conFicha({ alGuardar: () => respuesta });
      const antes = pagina.detalle();
      await pagina.clic('df-marcar');
      assert.deepEqual(pagina.toasts.at(-1), [mensaje, 'error']);
      assert.equal(pagina.detalle(), antes);
      assert.equal(pagina.elemento('df-marcar').disabled, false);
      assert.equal(pagina.documento.activeElement, pagina.elemento('df-marcar'));
      assert.equal(pagina.documento.enfocadoDeshabilitado, false, 'el botón ya estaba habilitado cuando recibió el foco');
    }
  });

  it('la ficha que ya está abierta: tocarla otra vez en la lista la muestra, sin preguntar ni pedirla, con lo escrito', async () => {
    const pagina = crearPagina({ responder: servidor(), telefono: true });
    await pagina.contexto.cargarFichas();
    pagina.estado().filtro = 'todas';
    pagina.contexto.dibujarLaListaDf();
    await pagina.clic('df-archivo-2');
    pagina.escribir('df-tablas-0-cada_fila-una', 'un mes inventado');
    pagina.clic('df-volver');
    assert.ok(!pagina.elemento('fichas-marco').clases.has('df-con-ficha'));
    const pedidos = pagina.pedidos.length;
    pagina.contexto.confirm = (texto) => { pagina.confirmaciones.push(texto); return false; };
    await pagina.clic('df-archivo-2');
    assert.deepEqual(pagina.confirmaciones, [], 'no es otra: no pregunta');
    assert.equal(pagina.pedidos.length, pedidos, 'no la vuelve a pedir');
    assert.ok(pagina.elemento('fichas-marco').clases.has('df-con-ficha'), 'en el teléfono, la ficha en lugar de la lista');
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-titulo'));
    assert.equal(pagina.elemento('df-tablas-0-cada_fila-una').value, 'un mes inventado', 'lo escrito sigue ahí');
    assert.equal(pagina.estado().sucio, true);
    // En lo ancho, igual
    const ancha = await conFicha();
    ancha.escribir('df-tablas-0-cada_fila-una', 'otro mes');
    const antes = ancha.pedidos.length;
    await ancha.clic('df-archivo-2');
    assert.equal(ancha.pedidos.length, antes);
    assert.equal(ancha.documento.activeElement, ancha.elemento('df-titulo'));
    assert.equal(ancha.elemento('df-tablas-0-cada_fila-una').value, 'otro mes');
  });

  it('mientras se abre una ficha, otro clic en el mismo archivo o en «Volver a abrir la ficha» no hace otro pedido', async () => {
    const respuesta = demorada();
    let primera = true;
    const pagina = crearPagina({
      telefono: true,
      responder: (pedido) => {
        if (pedido.metodo === 'POST' && !primera) return respuesta.promesa;
        if (pedido.metodo === 'POST') primera = false;
        return servidor()(pedido);
      }
    });
    await pagina.contexto.cargarFichas();
    await pagina.clic('df-archivo-0');
    const posts = () => pagina.pedidos.filter(({ metodo }) => metodo === 'POST').length;
    pagina.estado().conflicto = 'El archivo cambió en el portal: volvé a abrir la ficha.';
    pagina.contexto.dibujarLaFichaDf();
    pagina.clic('df-reabrir');
    assert.equal(posts(), 2);
    pagina.contexto.abrirFichaDf('r-ejecucion', { volverAPedir: true });
    pagina.clic('df-archivo-0');
    assert.equal(posts(), 2, 'un solo pedido en curso por archivo');
    const { pedidas, ...data } = { ...EJECUCION(), recurso_id: 'r-ejecucion' };
    respuesta.soltar({ body: { success: true, data } });
    await esperar();
    assert.match(pagina.detalle(), /id="df-titulo"/);
  });

  it('un clic en la lista mientras se guarda: no abre nada y lo dice', async () => {
    const respuesta = demorada();
    const pagina = await conFicha({ alGuardar: () => respuesta.promesa });
    const guardado = pagina.clic('df-guardar');
    await pagina.clic('df-archivo-0');
    assert.equal(pagina.pedidos.filter(({ metodo }) => metodo === 'POST').length, 2, 'la abierta sola y la de pasajeros');
    assert.equal(pagina.elemento('fichas-anuncio').textContent, 'Esperá a que termine de guardarse la ficha.');
    const { pedidas, ...data } = { ...PASAJEROS(), recurso_id: 'r-pasajeros' };
    respuesta.soltar({ body: { success: true, data } });
    await guardado;
  });

  it('con cambios sin guardar, abrir otro archivo pregunta antes', async () => {
    const pagina = await conFicha();
    pagina.escribir('df-tablas-0-cada_fila-una', 'un mes');
    pagina.estado().datos.archivos = archivos();
    pagina.contexto.dibujarLaListaDf();
    const confirmar = [false];
    pagina.contexto.confirm = (texto) => { pagina.confirmaciones.push(texto); return confirmar.shift() ?? true; };
    await pagina.clic('df-archivo-0');
    assert.deepEqual(pagina.confirmaciones, ['Hay cambios sin guardar en esta ficha. ¿Abrir otra y perderlos?']);
    assert.equal(en_ficha(pagina), 'r-pasajeros');
  });
});

describe('datito-fichas.js con un DOM: lo que vuelve a dibujar la ficha', () => {
  it('cambiar el tipo de una columna vuelve a dibujar con lo escrito y deja el foco en el mismo control', async () => {
    const pagina = await conFicha();
    pagina.escribir('df-tablas-0-cada_fila-una', 'un mes inventado');
    pagina.cambiar('df-tablas-0-columnas-2-tipo', { value: 'numero' });
    assert.match(pagina.detalle(), /<input type="text" id="df-tablas-0-columnas-2-unidad"/);
    assert.match(pagina.detalle(), /id="df-tablas-0-cada_fila-una" name="df-tablas-0-cada_fila-una" value="un mes inventado"/);
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-tablas-0-columnas-2-tipo'));
  });

  it('«Los valores distintos de una columna» suma la lista de las columnas; «Sumar una regla» y «Quitar» con el foco donde sigue', async () => {
    const pagina = await conFicha();
    pagina.elegirRadio('df-tablas-0-se_cuenta-tipo-distintos');
    assert.match(pagina.detalle(), /<select id="df-tablas-0-se_cuenta-columna"/);
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-tablas-0-se_cuenta-tipo-distintos'));
    await pagina.clic('df-tablas-0-reglas');
    assert.match(pagina.detalle(), /<select id="df-tablas-0-reglas-0-columna"/);
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-tablas-0-reglas-0-columna'));
    pagina.cambiar('df-tablas-0-reglas-0-condicion', { value: 'vacia' });
    assert.doesNotMatch(pagina.detalle(), /id="df-tablas-0-reglas-0-valor"/);
    await pagina.clic('df-tablas-0-reglas');
    assert.match(pagina.detalle(), /data-df-quitar-regla="0-1" aria-label="Quitar la regla 2"/);
    pagina.contexto.alHacerClicEnFichasDf({ target: { closest: (s) => (s === '[data-df-quitar-regla]' ? { dataset: { dfQuitarRegla: '0-1' } } : null) } });
    assert.deepEqual(plano(pagina.estado().abierta.ficha.tablas[0].reglas), [{ columna: 'indice_tiempo', condicion: 'vacia', valor: null }]);
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-tablas-0-reglas'));
  });

  it('a las diez reglas, «Sumar una regla» se deshabilita y lo dice', async () => {
    const pagina = await conFicha();
    for (let i = 0; i < 10; i++) await pagina.clic('df-tablas-0-reglas');
    assert.match(pagina.detalle(), /id="df-tablas-0-reglas" data-df-sumar-regla="0" aria-describedby="df-tablas-0-reglas-tope df-tablas-0-reglas-error" disabled>/);
    assert.match(pagina.detalle(), /<p class="df-ayuda" id="df-tablas-0-reglas-tope">Hasta 10 reglas por tabla\.<\/p>/);
    pagina.contexto.sumarReglaDf(0);
    assert.equal(pagina.estado().abierta.ficha.tablas[0].reglas.length, 10);
  });

  it('una tabla que desaparece al desmarcar su única hoja vuelve con lo que se había escrito en ella', async () => {
    const pagina = await conFicha({ recurso: 'r-ejecucion' });
    pagina.escribir('df-tablas-2-cada_fila-una', 'una fila consolidada');
    pagina.cambiar('df-entran-5', { checked: false });
    assert.deepEqual(plano(pagina.estado().abierta.ficha.tablas.map((tabla) => tabla.hojas)), [[1], [2, 3, 4]]);
    pagina.cambiar('df-entran-5', { checked: true });
    const tablas = pagina.estado().abierta.ficha.tablas;
    assert.deepEqual(plano(tablas.map((tabla) => tabla.hojas)), [[1], [2, 3, 4], [5]]);
    assert.equal(tablas[2].cada_fila.una, 'una fila consolidada');
    assert.match(pagina.detalle(), /id="df-tablas-2-cada_fila-una" name="df-tablas-2-cada_fila-una" value="una fila consolidada"/);
  });

  it('desmarcar una hoja rearma las pestañas; volver a marcarla trae su tabla como estaba', async () => {
    const pagina = await conFicha({ recurso: 'r-ejecucion' });
    pagina.escribir('df-tablas-1-cada_fila-una', 'una partida');
    pagina.cambiar('df-entran-3', { checked: false });
    assert.deepEqual(plano(pagina.estado().abierta.ficha.tablas.map((tabla) => tabla.hojas)), [[1], [2, 4], [5]]);
    assert.match(pagina.detalle(), /id="df-pestana-1"[^>]*>Gastos_Ejecutivo y Gastos_Tribunal<\/button>/);
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-entran-3'));
    pagina.cambiar('df-entran-3', { checked: true });
    const tablas = pagina.estado().abierta.ficha.tablas;
    assert.deepEqual(plano(tablas.map((tabla) => tabla.hojas)), [[1], [2, 3, 4], [5]]);
    assert.equal(tablas[1].cada_fila.una, 'una partida');
  });

  it('las pestañas con el teclado: las flechas, Inicio y Fin; un clic elige sin volver a dibujar', async () => {
    const pagina = await conFicha({ recurso: 'r-ejecucion' });
    const tecla = (t, key) => pagina.contexto.alApretarEnFichasDf({ key, target: pagina.elemento(`df-pestana-${t}`), preventDefault() {} });
    const elegida = () => pagina.estado().tabla;
    tecla(0, 'ArrowRight');
    assert.equal(elegida(), 1);
    assert.equal(pagina.documento.activeElement, pagina.elemento('df-pestana-1'));
    assert.equal(pagina.elemento('df-pestana-1').getAttribute('aria-selected'), 'true');
    assert.equal(pagina.elemento('df-pestana-0').getAttribute('tabindex'), '-1');
    assert.equal(pagina.elemento('df-panel-1').hidden, false);
    assert.equal(pagina.elemento('df-panel-0').hidden, true);
    tecla(1, 'End');
    assert.equal(elegida(), 2);
    tecla(2, 'ArrowRight');
    assert.equal(elegida(), 0, 'da la vuelta');
    tecla(0, 'ArrowLeft');
    assert.equal(elegida(), 2);
    tecla(2, 'Home');
    assert.equal(elegida(), 0);
    tecla(0, 'a');
    assert.equal(elegida(), 0);
    const antes = pagina.detalle();
    pagina.clic('df-pestana-2');
    assert.equal(elegida(), 2);
    assert.equal(pagina.detalle(), antes, 'no vuelve a dibujar: lo escrito en las otras sigue');
  });

  it('el DOMContentLoaded engancha el clic, el cambio, lo escrito, las teclas y el envío en #vista-fichas, solo para administración', () => {
    const pagina = crearPagina({ responder: servidor() });
    pagina.alCargar();
    assert.deepEqual(Object.keys(pagina.elemento('vista-fichas').oyentes).sort(), ['change', 'click', 'input', 'keydown', 'submit']);
    const ajena = crearPagina({ responder: servidor(), admin: false });
    ajena.alCargar();
    assert.deepEqual(ajena.elemento('vista-fichas').oyentes, {});
  });
});

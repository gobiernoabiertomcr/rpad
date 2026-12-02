// La pestaña Configuración → Datito (spec 2026-11-30-datito-en-datasets, 7; y el interruptor de las cuentas, «El mes» y el archivo
// de «Lo que falló», spec 2026-12-01-datito-fichas-y-cuentas, 4.2), ejecutada en Node: lo puro de public/js/datito-config.js (el
// estado, las cuentas y los límites, el mes, los más consultados, lo que falló, la copia de los rangos y lo que se manda al guardar)
// y, con un DOM falso, la carga, «Guardar» y «Borrar». Como feriados.js, el script al cargarse solo declara: se carga en un vm con el
// api.js de verdad (Utils.escapeHtml y API.pedirJson, con un fetch falso). Los nombres, las preguntas, los datasets y los archivos
// son inventados.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import vm from 'vm';
import { ESTADOS_DE_CUENTAS, RANGOS, MENSAJES_DE_LA_CONFIG, validarCambioDeConfig } from '../services/datitoReglas.js';

const leer = (ruta) => fs.readFileSync(new URL(`../public/${ruta}`, import.meta.url), 'utf8');

// Un contexto con api.js y datito-config.js. `document` registra cada vez que alguien lo consulta
const cargar = (globales = {}) => {
  const consultas = [];
  const oyentes = [];
  const contexto = vm.createContext({
    CONFIG: { API_URL: '/api' },
    console,
    document: {
      addEventListener: (tipo) => oyentes.push(tipo),
      getElementById: (id) => { consultas.push(['getElementById', id]); return null; },
      querySelector: (selector) => { consultas.push(['querySelector', selector]); return null; },
      querySelectorAll: (selector) => { consultas.push(['querySelectorAll', selector]); return []; }
    },
    Auth: { isAuthenticated: () => true, isAdmin: () => true },
    window: { location: { search: '', hash: '' } },
    showToast() {},
    ...globales
  });
  vm.runInContext(leer('js/api.js'), contexto);
  vm.runInContext(leer('js/datito-config.js'), contexto);
  return { contexto, consultas, oyentes };
};

// Lo que devuelve una función del vm es de otro contexto: deepStrictEqual compara prototipos, así que se pasa a uno de acá
const plano = (valor) => JSON.parse(JSON.stringify(valor));
const { contexto: ctx } = cargar();
const en = (expresion) => vm.runInContext(expresion, ctx);
// Las funciones y constantes del script (las declaradas con const no son propiedades del global del vm)
const D = new Proxy({}, { get: (_, nombre) => en(nombre) });

// El texto que se ve de un pedazo de HTML (sin las etiquetas, con las entidades de escapeHtml resueltas y los espacios juntos)
const textoDe = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
// Las filas de una tabla: el texto de cada celda (th o td) de cada <tr> del <tbody>
const filasDe = (html) => [...(html.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] ?? '').matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
  .map(([, fila]) => [...fila.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(([, celda]) => textoDe(celda)));

const USO = Object.freeze({
  preguntas: 1234, llamadas: 2100, redactadas: 980, errores: 3, archivos_no_leidos: 7, votos_si: 41, cuentas: 1520,
  cuentas_sin_ficha: 4, tokens_entrada: 1250000, tokens_salida: 320000, tokens_cache_escritura: 5000, tokens_cache_lectura: 0,
  gasto: 0.2852
});
const USO_ANTERIOR = Object.freeze({
  preguntas: 0, llamadas: 0, redactadas: 0, errores: 0, archivos_no_leidos: 0, votos_si: 0, cuentas: 0, cuentas_sin_ficha: 0,
  tokens_entrada: 0, tokens_salida: 0, tokens_cache_escritura: 0, tokens_cache_lectura: 0, gasto: 0
});
const FALLIDA_SIN_DATASET = Object.freeze({
  id: 7, creada: '2026-12-01 10:32:05', pregunta: '¿Dónde hay ferias inventadas?', motivo: 'no_esta', dataset_id: null,
  recurso_id: null, titulo: null, archivo: null
});
const FALLIDA_EN_EL_DETALLE = Object.freeze({
  id: 8, creada: '2026-11-30 09:05:00', pregunta: '¿Quién figura en Plazas Inventadas?', motivo: 'no_esta', dataset_id: 3,
  recurso_id: null, titulo: 'Directores generales inventados', archivo: null
});
// Una cuenta sin ficha revisada: con su archivo (el recurso y su nombre, del catálogo guardado: spec 2026-12-01, 4.2)
const FALLIDA_DE_CUENTA = Object.freeze({
  id: 9, creada: '2026-11-29 16:40:12', pregunta: '¿Cuántas plazas inventadas hay?', motivo: 'cuenta', dataset_id: 5,
  recurso_id: 'a1b2c3d4-inventado', titulo: 'Plazas inventadas', archivo: 'plazas-inventadas-2026.csv'
});
// GET /api/datito/config, como lo manda la API (task-7-report, «HTTP contract»; las cuentas, spec 2026-12-01, 4.2)
const CONFIG = Object.freeze({
  estado: 'publico',
  cuentas: 'apagadas',
  limites: Object.freeze({ persona_hora: 10, conexion_hora: 60, sitio_dia: 500 }),
  hay_clave: true,
  cambiado_por: 'Persona Inventada',
  cambiado_at: '2026-11-30 18:07:44',
  resumen: Object.freeze({
    mes: USO,
    mes_anterior: USO_ANTERIOR,
    mas_consultados: Object.freeze([
      { dataset_id: 3, titulo: 'Directores generales inventados', veces: 12 },
      { dataset_id: 5, titulo: 'Paradas de colectivo inventadas', veces: 1 }
    ]),
    fallidas: Object.freeze([FALLIDA_SIN_DATASET, FALLIDA_EN_EL_DETALLE]),
    fallidas_total: 2
  })
});
const config = (cambios = {}) => ({ ...CONFIG, ...cambios });
const resumen = (cambios = {}) => ({ ...CONFIG.resumen, ...cambios });

describe('datito-config.js: al cargarse', () => {
  it('no toca el DOM: solo declara y espera el DOMContentLoaded', () => {
    const { consultas, oyentes } = cargar();
    assert.deepEqual(consultas, []);
    assert.deepEqual(oyentes, ['DOMContentLoaded']);
  });

  it('el DOMContentLoaded no engancha nada si quien mira no es de administración (usuarios.js ya la mandó a la portada)', () => {
    let alCargar = null;
    const consultas = [];
    const contexto = vm.createContext({
      CONFIG: { API_URL: '/api' }, console, window: { location: {} }, showToast() {},
      Auth: { isAuthenticated: () => true, isAdmin: () => false },
      document: {
        addEventListener: (tipo, fn) => { if (tipo === 'DOMContentLoaded') alCargar = fn; },
        getElementById: (id) => { consultas.push(id); return null; }, querySelector: () => null, querySelectorAll: () => []
      }
    });
    vm.runInContext(leer('js/api.js'), contexto);
    vm.runInContext(leer('js/datito-config.js'), contexto);
    alCargar();
    assert.deepEqual(consultas, []);
  });
});

// configuracion.html carga ocho scripts juntos: un let o un const repetido rompe el segundo script entero, y una function repetida
// pisa la otra
describe('datito-config.js: sus nombres en configuracion.html', () => {
  const nombresDe = (archivo) => [...leer(`js/${archivo}`).matchAll(/^(?:const|let|var|function|async function|class) (\w+)/gm)]
    .map(([, nombre]) => nombre);

  it('ningún nombre de nivel superior se repite entre los ocho scripts de configuracion.html', () => {
    const archivos = ['config.js', 'auth.js', 'main.js', 'api.js', 'usuarios.js', 'areas.js', 'feriados.js', 'datito-config.js'];
    const deQuien = new Map();
    for (const archivo of archivos) {
      const propios = nombresDe(archivo);
      assert.ok(propios.length > 0, archivo);
      for (const nombre of new Set(propios)) {
        assert.equal(deQuien.get(nombre), undefined, `${nombre}: en ${deQuien.get(nombre)} y en ${archivo}`);
        deQuien.set(nombre, archivo);
      }
    }
    const propios = nombresDe('datito-config.js');
    assert.ok(propios.length > 15, 'el regex encuentra los nombres de datito-config.js');
    assert.equal(new Set(propios).size, propios.length, 'datito-config.js no declara dos veces un nombre');
  });

  it('api.js, usuarios.js, areas.js, feriados.js y datito-config.js se cargan en el mismo vm sin tirar', () => {
    const elemento = (id) => ({
      id, value: '', textContent: '', hidden: true, disabled: false, oyentes: {}, setAttribute() {}, removeAttribute() {},
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      addEventListener(tipo, fn) { (this.oyentes[tipo] ??= []).push(fn); }
    });
    const contexto = vm.createContext({
      CONFIG: { API_URL: '/api' },
      document: { addEventListener() {}, getElementById: elemento, querySelectorAll: () => [], querySelector: (selector) => elemento(selector) },
      window: { location: {} },
      Auth: { getUser: () => ({ id: 1 }), getRole: () => 'admin', isAuthenticated: () => true, isAdmin: () => true },
      showToast() {}, confirm: () => true, setTimeout: () => 0, clearTimeout() {}, console
    });
    for (const archivo of ['api.js', 'usuarios.js', 'areas.js', 'feriados.js', 'datito-config.js']) {
      assert.doesNotThrow(() => vm.runInContext(leer(`js/${archivo}`), contexto), archivo);
    }
    for (const nombre of ['mostrarVista', 'cargarAreas', 'cargarFeriados', 'cargarDatito', 'guardarDatito', 'iniciarDatito']) {
      assert.equal(vm.runInContext(`typeof ${nombre}`, contexto), 'function', nombre);
    }
  });

  it('no usa los atributos que escuchan usuarios.js (data-ver, data-licencia, data-vista), areas.js ni feriados.js', () => {
    const fuente = leer('js/datito-config.js');
    for (const atributo of ['data-ver', 'data-licencia', 'data-vista', 'data-editar-area', 'data-filtro-area', 'data-editar-feriado',
      'data-filtro-feriado', 'dataset.ver', 'dataset.licencia', 'dataset.vista']) {
      assert.ok(!fuente.includes(atributo), atributo);
    }
  });
});

// La copia mínima del navegador (Ruling 14): los rangos y los mensajes de los límites, atados al servidor
describe('leerLimites: la copia de los rangos, atada por paridad con services/datitoReglas.js', () => {
  const VALIDOS = { persona_hora: '10', conexion_hora: '60', sitio_dia: '500' };
  const con = (cambios) => plano(D.leerLimites({ ...VALIDOS, ...cambios }));

  it('RANGOS_DE_DATITO es RANGOS del servidor, y cada mensaje es el de MENSAJES_DE_LA_CONFIG, tal cual (con el punto de miles)', () => {
    assert.deepEqual(plano(D.RANGOS_DE_DATITO), plano(RANGOS));
    assert.deepEqual(Object.keys(plano(D.MENSAJES_DE_LIMITES_DATITO)), Object.keys(RANGOS));
    for (const clave of Object.keys(RANGOS)) assert.equal(D.MENSAJES_DE_LIMITES_DATITO[clave], MENSAJES_DE_LA_CONFIG[clave], clave);
    assert.equal(D.MENSAJES_DE_LIMITES_DATITO.sitio_dia, 'El límite tiene que ser un número entero entre 1 y 10.000.');
  });

  it('en los bordes de cada rango acepta lo mismo que el servidor (validarCambioDeConfig)', () => {
    for (const [clave, [desde, hasta]] of Object.entries(RANGOS)) {
      for (const valor of [desde - 1, desde, desde + 1, hasta - 1, hasta, hasta + 1]) {
        const navegador = con({ [clave]: String(valor) });
        const servidor = validarCambioDeConfig({ limites: { [clave]: valor } });
        assert.equal(navegador.ok, servidor.ok, `${clave} = ${valor}`);
        if (navegador.ok) {
          assert.equal(navegador.limites[clave], valor, `${clave} = ${valor}`);
        } else {
          assert.deepEqual(navegador, { ok: false, campo: clave, mensaje: MENSAJES_DE_LA_CONFIG[clave] }, `${clave} = ${valor}`);
        }
      }
    }
  });

  it('devuelve los tres como números, recortados; acepta el punto de miles bien puesto', () => {
    assert.deepEqual(con({}), { ok: true, limites: { persona_hora: 10, conexion_hora: 60, sitio_dia: 500 } });
    assert.deepEqual(con({ persona_hora: ' 7 ', conexion_hora: '1.000', sitio_dia: '10.000' }),
      { ok: true, limites: { persona_hora: 7, conexion_hora: 1000, sitio_dia: 10000 } });
    assert.deepEqual(con({ sitio_dia: '0500' }), { ok: true, limites: { persona_hora: 10, conexion_hora: 60, sitio_dia: 500 } });
  });

  it('lo que no es un entero escrito con cifras da el mensaje del campo, el primero en el orden de RANGOS', () => {
    for (const valor of ['', '   ', '7.5', '7,5', '1e2', '-1', '+5', 'diez', '10.00', '1.0000', '.100', '0x10', '१०']) {
      assert.deepEqual(con({ conexion_hora: valor }), { ok: false, campo: 'conexion_hora', mensaje: MENSAJES_DE_LA_CONFIG.conexion_hora }, JSON.stringify(valor));
    }
    for (const valor of [undefined, null, 10, {}]) {
      assert.deepEqual(con({ persona_hora: valor }), { ok: false, campo: 'persona_hora', mensaje: MENSAJES_DE_LA_CONFIG.persona_hora }, String(valor));
    }
    assert.equal(con({ persona_hora: '0', sitio_dia: '0' }).campo, 'persona_hora');
    assert.equal(con({ conexion_hora: '0', sitio_dia: '0' }).campo, 'conexion_hora');
    assert.deepEqual(plano(D.leerLimites(null)), { ok: false, campo: 'persona_hora', mensaje: MENSAJES_DE_LA_CONFIG.persona_hora });
  });
});

// El cuerpo del PUT manda solo lo que cambió (Ruling 12: un PUT sin cambios no escribe nada; la página ni lo manda)
describe('cambiosDeDatito: solo lo que cambió', () => {
  const LIMITES = { persona_hora: 10, conexion_hora: 60, sitio_dia: 500 };
  const cambios = (estado, limites = {}) => plano(D.cambiosDeDatito(CONFIG, estado, { ...LIMITES, ...limites }));

  it('nada cambió: un objeto vacío', () => {
    assert.deepEqual(cambios('publico'), {});
    assert.deepEqual(cambios(null), {}, 'sin un estado elegido, el estado no va');
  });

  it('el estado solo, un límite solo, o los dos, cada límite por separado', () => {
    assert.deepEqual(cambios('piloto'), { estado: 'piloto' });
    assert.deepEqual(cambios('publico', { sitio_dia: 1000 }), { limites: { sitio_dia: 1000 } });
    assert.deepEqual(cambios('apagado', { persona_hora: 20, conexion_hora: 90 }),
      { estado: 'apagado', limites: { persona_hora: 20, conexion_hora: 90 } });
  });

  it('un estado que no es de los tres no va (lo decide el servidor)', () => {
    assert.deepEqual(cambios('prendido'), {});
  });

  // Las cuentas (spec 2026-12-01-datito-fichas-y-cuentas, 4.2): van solo si cambiaron. Sin el cuarto argumento (una llamada de antes),
  // no van
  const conCuentas = (cuentas, estado = 'publico', limites = {}) => plano(D.cambiosDeDatito(CONFIG, estado, { ...LIMITES, ...limites }, cuentas));

  it('las cuentas, solo si cambiaron: las mismas, sin elegir o sin el argumento no van', () => {
    assert.deepEqual(conCuentas('apagadas'), {});
    assert.deepEqual(conCuentas(null), {});
    assert.deepEqual(conCuentas(undefined), {});
    assert.deepEqual(cambios('publico'), {});
    assert.deepEqual(conCuentas('piloto'), { cuentas: 'piloto' });
    assert.deepEqual(conCuentas('publicas'), { cuentas: 'publicas' });
  });

  it('las cuentas junto con el estado y los límites, cada uno solo si cambió', () => {
    assert.deepEqual(conCuentas('piloto', 'piloto'), { estado: 'piloto', cuentas: 'piloto' });
    assert.deepEqual(conCuentas('publicas', 'publico', { sitio_dia: 1000 }), { cuentas: 'publicas', limites: { sitio_dia: 1000 } });
    assert.deepEqual(conCuentas('apagadas', 'apagado', { persona_hora: 20 }), { estado: 'apagado', limites: { persona_hora: 20 } });
  });

  it('unas cuentas que no son de las tres no van (lo decide el servidor), ni con la configuración sin cuentas cambian las que no están', () => {
    for (const cuentas of ['publico', 'Publicas', 'públicas', 'prendidas', '', 0, true]) {
      assert.deepEqual(conCuentas(cuentas), {}, JSON.stringify(cuentas));
    }
    // Una configuración que no trae las cuentas (un servidor de antes): lo elegido es un cambio
    const { cuentas: _sinCuentas, ...anterior } = CONFIG;
    assert.deepEqual(plano(D.cambiosDeDatito(anterior, 'publico', LIMITES, 'apagadas')), { cuentas: 'apagadas' });
    assert.deepEqual(plano(D.cambiosDeDatito(anterior, 'publico', LIMITES, null)), {});
  });

  it('lo que manda, el servidor lo acepta tal cual (validarCambioDeConfig)', () => {
    for (const cuentas of ESTADOS_DE_CUENTAS) {
      const cuerpo = plano(D.cambiosDeDatito({ ...CONFIG, cuentas: 'otra' }, 'piloto', { ...LIMITES, conexion_hora: 90 }, cuentas));
      assert.deepEqual(validarCambioDeConfig(cuerpo), { ok: true, cambios: cuerpo }, cuentas);
    }
  });
});

// La copia de las tres posiciones del interruptor de las cuentas, atada al servidor
describe('CUENTAS_DE_DATITO: las tres posiciones de las cuentas, atadas por paridad con services/datitoReglas.js', () => {
  it('las claves son ESTADOS_DE_CUENTAS, en su orden, con su nombre', () => {
    assert.deepEqual(plano(D.CUENTAS_DE_DATITO), [['apagadas', 'Apagadas'], ['piloto', 'Piloto'], ['publicas', 'Públicas']]);
    assert.deepEqual(plano(D.CUENTAS_DE_DATITO).map(([clave]) => clave), [...ESTADOS_DE_CUENTAS]);
    assert.ok(Object.isFrozen(D.CUENTAS_DE_DATITO));
  });
});

describe('htmlDelEstado: el estado, la clave y los límites', () => {
  const html = (cambios = {}) => D.htmlDelEstado(config(cambios));
  const radios = (pedazo) => [...pedazo.matchAll(/<input type="radio" name="dc-estado" value="([^"]+)" id="dc-estado-\1"( checked)?>/g)]
    .map(([, valor, elegido]) => [valor, Boolean(elegido)]);

  it('Apagado, Piloto y Público, con el de la configuración elegido, y la ayuda de la spec', () => {
    assert.deepEqual(radios(html()), [['apagado', false], ['piloto', false], ['publico', true]]);
    assert.deepEqual(radios(html({ estado: 'apagado' })), [['apagado', true], ['piloto', false], ['publico', false]]);
    assert.deepEqual(radios(html({ estado: 'otro' })), [['apagado', false], ['piloto', false], ['publico', false]]);
    assert.deepEqual([...html().matchAll(/<b>([^<]+)<\/b>/g)].map(([, texto]) => texto).slice(0, 3), ['Apagado', 'Piloto', 'Público']);
    assert.match(html(), /<p class="form-hint" id="dc-estado-ayuda">Piloto: solo lo ve administración con la sesión iniciada\.<\/p>/);
    assert.match(html(), /<fieldset class="dc-grupo" aria-describedby="dc-estado-ayuda">\s*<legend class="form-label">Estado<\/legend>/);
  });

  it('la clave: «La clave de la API está cargada» o «Falta la clave…», nunca la clave', () => {
    assert.match(textoDe(html()), /La clave de la API está cargada/);
    assert.doesNotMatch(textoDe(html()), /Falta la clave/);
    const sinClave = html({ hay_clave: false });
    assert.match(textoDe(sinClave), /Falta la clave de la API \(variable ANTHROPIC_API_KEY en Setup Node\.js App\)/);
    assert.doesNotMatch(textoDe(sinClave), /está cargada/);
    // Un hay_clave que no es el true literal no dice que está
    assert.match(textoDe(html({ hay_clave: 'true' })), /Falta la clave/);
    // Aunque llegara algo más, solo se imprime lo que se conoce
    assert.doesNotMatch(html({ clave: 'sk-ant-inventada' }), /sk-ant/);
  });

  it('los tres límites con su valor, su rango (con el punto de miles), su error vacío y sin maxlength ni type="number"', () => {
    const pedazo = html({ limites: { persona_hora: 10, conexion_hora: 1000, sitio_dia: 10000 } });
    for (const [clave, valor, rango] of [['persona_hora', '10', 'De 1 a 100'], ['conexion_hora', '1000', 'De 1 a 1.000'],
      ['sitio_dia', '10000', 'De 1 a 10.000']]) {
      assert.match(pedazo, new RegExp(`<input type="text" inputmode="numeric" id="dc-${clave}" class="form-input" value="${valor}" autocomplete="off" aria-describedby="dc-${clave}-ayuda dc-${clave}-error">`), clave);
      assert.match(pedazo, new RegExp(`<p class="form-hint" id="dc-${clave}-ayuda">${rango}</p>\\s*<p class="form-error" id="dc-${clave}-error" hidden></p>`), clave);
    }
    assert.deepEqual([...pedazo.matchAll(/<label class="form-label" for="dc-([a-z_]+)">([^<]+)<\/label>/g)].map(([, clave, texto]) => [clave, texto]),
      [['persona_hora', 'Por persona, por hora'], ['conexion_hora', 'Por conexión, por hora'], ['sitio_dia', 'En todo el sitio, por día']]);
    assert.doesNotMatch(pedazo, /maxlength|type="number"/);
    // Un valor que no es un número no rompe el campo
    assert.match(html({ limites: { persona_hora: '"><b>', conexion_hora: null } }), /id="dc-persona_hora" class="form-input" value="&quot;&gt;&lt;b&gt;"/);
    assert.match(html({ limites: { persona_hora: 0, conexion_hora: null } }), /id="dc-persona_hora" class="form-input" value="0"/);
    assert.match(html({ limites: null }), /id="dc-sitio_dia" class="form-input" value=""/);
  });

  it('quién y cuándo, cortados como texto; sin quién, solo cuándo; sin cuándo, nada', () => {
    assert.match(textoDe(html()), /Último cambio: Persona Inventada, el 30\/11\/2026 a las 18:07\./);
    assert.match(textoDe(html({ cambiado_por: null })), /Último cambio: el 30\/11\/2026 a las 18:07\./);
    assert.doesNotMatch(textoDe(html({ cambiado_at: null })), /Último cambio/);
    assert.doesNotMatch(textoDe(html({ cambiado_at: '2026-02-30 10:00:00' })), /Último cambio/);
    // Un nombre con HTML, escapado
    assert.match(html({ cambiado_por: '<img src=x onerror=alert(1)>' }), /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(html({ cambiado_por: '<img src=x onerror=alert(1)>' }), /<img/);
  });

  it('el formulario y «Guardar»', () => {
    assert.match(html(), /^\s*<form id="dc-form" class="dc-form" novalidate>/);
    assert.match(html(), /<button type="submit" class="ar-btn ar-btn-tinta" id="dc-guardar">Guardar<\/button>\s*<\/div>\s*<\/form>\s*$/);
  });
});

// El renglón «Cuentas» (spec 2026-12-01-datito-fichas-y-cuentas, 4.2 y 3.1): el interruptor propio de las cuentas, en la misma
// tarjeta y con el mismo «Guardar»
describe('htmlDelEstado: el renglón «Cuentas»', () => {
  const html = (cambios = {}) => D.htmlDelEstado(config(cambios));
  const radios = (pedazo) => [...pedazo.matchAll(/<label class="ar-ambito"><input type="radio" name="dc-cuentas" value="([^"]+)" id="dc-cuentas-\1"( checked)?><b>([^<]+)<\/b><\/label>/g)]
    .map(([, valor, elegido, nombre]) => [valor, nombre, Boolean(elegido)]);
  const AYUDA = 'Piloto: solo administración con la sesión iniciada. Sin ficha revisada, ningún archivo suma.';
  const NOTA = 'Con Datito en Piloto, las cuentas Públicas valen como Piloto: Datito ya es solo para administración.';
  // El fieldset de las cuentas, entero
  const grupo = (pedazo) => pedazo.match(/<fieldset class="dc-grupo"[^>]*>\s*<legend class="form-label">Cuentas<\/legend>[\s\S]*?<\/fieldset>/)?.[0] ?? '';

  it('Apagadas, Piloto y Públicas, con las de la configuración elegidas; unas que no se conocen, ninguna', () => {
    assert.deepEqual(radios(html()), [['apagadas', 'Apagadas', true], ['piloto', 'Piloto', false], ['publicas', 'Públicas', false]]);
    assert.deepEqual(radios(html({ cuentas: 'piloto' })), [['apagadas', 'Apagadas', false], ['piloto', 'Piloto', true], ['publicas', 'Públicas', false]]);
    assert.deepEqual(radios(html({ cuentas: 'publicas' })), [['apagadas', 'Apagadas', false], ['piloto', 'Piloto', false], ['publicas', 'Públicas', true]]);
    for (const cuentas of ['publico', 'otra', null, undefined, 0, true]) {
      assert.deepEqual(radios(html({ cuentas })).map(([, , elegido]) => elegido), [false, false, false], String(cuentas));
    }
    // Un servidor de antes, sin las cuentas: el renglón está, sin ninguna elegida
    const { cuentas: _sinCuentas, ...anterior } = CONFIG;
    assert.deepEqual(radios(D.htmlDelEstado(anterior)).map(([, , elegido]) => elegido), [false, false, false]);
  });

  it('un fieldset con su leyenda «Cuentas» y la ayuda de la spec, que lo describe; con los mismos estilos que el estado', () => {
    const pedazo = grupo(html());
    assert.match(pedazo, /^<fieldset class="dc-grupo" aria-describedby="dc-cuentas-ayuda">\s*<legend class="form-label">Cuentas<\/legend>\s*<div class="ar-ambitos dc-estados">/);
    assert.match(pedazo, new RegExp(`<p class="form-hint" id="dc-cuentas-ayuda">${AYUDA.replace(/\./g, '\\.')}</p>\\s*</fieldset>$`));
    assert.equal(radios(pedazo).length, 3);
  });

  it('va después del estado y antes de la clave y de los límites, dentro del mismo formulario', () => {
    const pedazo = html();
    const donde = (texto) => pedazo.indexOf(texto);
    assert.ok(donde('<form id="dc-form"') < donde('<legend class="form-label">Estado</legend>'));
    assert.ok(donde('<legend class="form-label">Estado</legend>') < donde('<legend class="form-label">Cuentas</legend>'));
    assert.ok(donde('<legend class="form-label">Cuentas</legend>') < donde('id="dc-clave"'));
    assert.ok(donde('id="dc-clave"') < donde('<legend class="form-label">Límites de preguntas</legend>'));
    assert.ok(donde('<legend class="form-label">Límites de preguntas</legend>') < donde('id="dc-guardar"'));
    // Los nombres de los dos grupos de opciones no se cruzan
    assert.equal(pedazo.match(/name="dc-estado"/g).length, 3);
    assert.equal(pedazo.match(/name="dc-cuentas"/g).length, 3);
  });

  it('con Datito en Piloto y las cuentas Públicas, la nota «valen como Piloto», que también describe el grupo; si no, nada', () => {
    const conNota = grupo(html({ estado: 'piloto', cuentas: 'publicas' }));
    assert.match(conNota, /^<fieldset class="dc-grupo" aria-describedby="dc-cuentas-ayuda dc-cuentas-nota">/);
    assert.match(conNota, new RegExp(`<p class="form-hint" id="dc-cuentas-ayuda">[^<]+</p>\\s*<p class="form-hint" id="dc-cuentas-nota">${NOTA.replace(/\./g, '\\.')}</p>\\s*</fieldset>$`));
    for (const [estado, cuentas] of [['publico', 'publicas'], ['apagado', 'publicas'], ['piloto', 'piloto'], ['piloto', 'apagadas'],
      ['piloto', 'otra'], ['otro', 'publicas'], ['publico', 'piloto']]) {
      const pedazo = html({ estado, cuentas });
      assert.doesNotMatch(pedazo, /dc-cuentas-nota/, `${estado} y ${cuentas}`);
      assert.doesNotMatch(pedazo, /valen como Piloto/, `${estado} y ${cuentas}`);
    }
  });

  it('el valor de las cuentas que llega del servidor nunca se imprime: solo elige una de las tres', () => {
    const pedazo = html({ cuentas: '"><img src=x onerror=alert(1)>' });
    assert.doesNotMatch(pedazo, /<img|onerror/);
    assert.deepEqual(radios(pedazo).map(([, , elegido]) => elegido), [false, false, false]);
  });

  it('los textos nuevos están en TEXTOS_DE_DATITO_CONFIG y en lenguaje neutro', () => {
    assert.equal(D.TEXTOS_DE_DATITO_CONFIG.ayuda_de_las_cuentas, AYUDA);
    assert.equal(D.TEXTOS_DE_DATITO_CONFIG.cuentas_como_piloto, NOTA);
    for (const texto of [AYUDA, NOTA]) assert.doesNotMatch(texto, /tardanza|demora|atraso|sin respuesta|sin entregar|no mandó/i);
  });
});

describe('htmlDelResumen: el mes y el mes anterior', () => {
  it('cada dato de la spec, con el punto de miles, el gasto con dos decimales en USD y la aclaración', () => {
    const pedazo = D.htmlDelResumen(resumen());
    assert.deepEqual(filasDe(pedazo), [
      ['Preguntas', '1.234', '0'],
      ['Respuestas redactadas con IA', '980', '0'],
      ['Cuentas hechas', '1.520', '0'],
      ['Cuentas sin ficha', '4', '0'],
      ['Errores', '3', '0'],
      ['Archivos no leídos', '7', '0'],
      ['«Sí» de «¿Te sirvió?»', '41', '0'],
      ['Tokens de entrada', '1.250.000', '0'],
      ['Tokens de salida', '320.000', '0'],
      ['Tokens escritos en la caché', '5.000', '0'],
      ['Tokens leídos de la caché', '0', '0'],
      ['Gasto estimado', '0,29 USD', '0,00 USD']
    ]);
    assert.match(pedazo, /<th scope="col" class="num">Este mes<\/th><th scope="col" class="num">Mes anterior<\/th>/);
    assert.match(pedazo, /<p class="dc-nota">Estimado, sin impuestos\. El gasto real está en la Consola de Anthropic\.<\/p>/);
  });

  it('no recalcula el gasto: imprime el del servidor (Ruling 3), con dos decimales', () => {
    const pedazo = D.htmlDelResumen(resumen({ mes: { ...USO, gasto: 1234.5 }, mes_anterior: { ...USO_ANTERIOR, gasto: 0.004 } }));
    assert.deepEqual(filasDe(pedazo).at(-1), ['Gasto estimado', '1.234,50 USD', '0,00 USD']);
  });

  it('un dato que falta o no es un número se ve como «—»', () => {
    const pedazo = D.htmlDelResumen(resumen({ mes: { preguntas: '5' }, mes_anterior: null }));
    assert.deepEqual(filasDe(pedazo)[0], ['Preguntas', '—', '—']);
    assert.deepEqual(filasDe(pedazo).at(-1), ['Gasto estimado', '—', '—']);
  });

  // Las dos filas de las cuentas (spec 2026-12-01-datito-fichas-y-cuentas, 4.2): las columnas `cuentas` y `cuentas_sin_ficha` de
  // datito_uso, con el mismo formato que las demás
  it('«Cuentas hechas» y «Cuentas sin ficha», con el punto de miles; un servidor de antes, sin ellas, da «—»', () => {
    const fila = (pedazo, rotulo) => filasDe(pedazo).find(([primera]) => primera === rotulo);
    const pedazo = D.htmlDelResumen(resumen({ mes: { ...USO, cuentas: 0, cuentas_sin_ficha: 12345 }, mes_anterior: { ...USO_ANTERIOR, cuentas: 7 } }));
    assert.deepEqual(fila(pedazo, 'Cuentas hechas'), ['Cuentas hechas', '0', '7']);
    assert.deepEqual(fila(pedazo, 'Cuentas sin ficha'), ['Cuentas sin ficha', '12.345', '0']);
    const { cuentas: _c, cuentas_sin_ficha: _s, ...deAntes } = USO;
    const sinCuentas = D.htmlDelResumen(resumen({ mes: deAntes, mes_anterior: { ...USO_ANTERIOR, cuentas: '3', cuentas_sin_ficha: null } }));
    assert.deepEqual(fila(sinCuentas, 'Cuentas hechas'), ['Cuentas hechas', '—', '—']);
    assert.deepEqual(fila(sinCuentas, 'Cuentas sin ficha'), ['Cuentas sin ficha', '—', '—']);
    assert.deepEqual(plano(D.FILAS_DEL_MES_DATITO).filter(([clave]) => clave.startsWith('cuentas')),
      [['cuentas', 'Cuentas hechas'], ['cuentas_sin_ficha', 'Cuentas sin ficha']]);
  });
});

describe('htmlDeConsultados: los más consultados de los últimos 30 días', () => {
  it('el dataset y las veces, en el orden del servidor, con el título escapado', () => {
    const pedazo = D.htmlDeConsultados([...CONFIG.resumen.mas_consultados, { dataset_id: 9, titulo: '<b>Inventado</b> & "otro"', veces: 1500 }]);
    assert.deepEqual(filasDe(pedazo), [
      ['Directores generales inventados', '12'],
      ['Paradas de colectivo inventadas', '1'],
      ['<b>Inventado</b> & "otro"', '1.500']
    ]);
    assert.match(pedazo, /<th scope="col">Dataset<\/th><th scope="col" class="num">Veces<\/th>/);
    assert.doesNotMatch(pedazo, /<b>Inventado/);
  });

  it('sin ninguno, lo dice', () => {
    for (const lista of [[], null, undefined]) {
      assert.equal(D.htmlDeConsultados(lista), '<p class="ar-vacio">En los últimos 30 días Datito no mostró ningún dataset.</p>');
    }
  });
});

describe('htmlDeFallidas: lo que falló', () => {
  it('la fecha y la hora cortadas como texto, la pregunta y el motivo; un no_esta con dataset dice «No estaba en <dataset>»', () => {
    const pedazo = D.htmlDeFallidas(CONFIG.resumen.fallidas);
    assert.deepEqual(filasDe(pedazo), [
      ['01/12/2026 10:32', '¿Dónde hay ferias inventadas?', 'No está en el portal', 'Borrar'],
      ['30/11/2026 09:05', '¿Quién figura en Plazas Inventadas?', 'No estaba en Directores generales inventados', 'Borrar']
    ]);
    assert.match(pedazo, /<thead><tr><th scope="col">Fecha<\/th><th scope="col">Pregunta<\/th><th scope="col">Motivo<\/th><th scope="col"><span class="sr-only">Acciones<\/span><\/th><\/tr><\/thead>/);
  });

  it('cada motivo, con su dataset si lo tiene; uno que no se conoce, tal cual', () => {
    const motivo = (fallida) => D.motivoDeFallida({ ...FALLIDA_SIN_DATASET, ...fallida });
    assert.equal(motivo({}), 'No está en el portal');
    assert.equal(motivo({ dataset_id: 3, titulo: 'Agua inventada' }), 'No estaba en Agua inventada');
    assert.equal(motivo({ motivo: 'sin_filas', dataset_id: 3, titulo: 'Agua inventada' }), 'No encontró filas en Agua inventada');
    assert.equal(motivo({ motivo: 'sin_filas' }), 'No encontró filas');
    assert.equal(motivo({ motivo: 'cuenta', dataset_id: 3, titulo: 'Agua inventada' }), 'Pide una cuenta sobre Agua inventada');
    assert.equal(motivo({ motivo: 'cuenta' }), 'Pide una cuenta');
    assert.equal(motivo({ motivo: 'no_sirvio', dataset_id: 3, titulo: 'Agua inventada' }), 'No le sirvió la respuesta sobre Agua inventada');
    assert.equal(motivo({ motivo: 'no_sirvio' }), 'No le sirvió la respuesta');
    assert.equal(motivo({ motivo: 'otro_nuevo' }), 'otro_nuevo');
    // El título vacío cuenta como sin dataset
    assert.equal(motivo({ dataset_id: 3, titulo: '' }), 'No está en el portal');
  });

  it('«Borrar» lleva el id de la pregunta y un aria-label con la pregunta, escapada; sin un id válido, no hay botón', () => {
    const rara = { ...FALLIDA_SIN_DATASET, id: 12, pregunta: '<script>alert("x")</script> & \'y\'' };
    const pedazo = D.htmlDeFallidas([rara, { ...FALLIDA_SIN_DATASET, id: 'abc' }, { ...FALLIDA_SIN_DATASET, id: 0 }]);
    assert.match(pedazo, /<button type="button" class="ar-btn ar-btn-borde ar-btn-chico" id="dc-borrar-12" data-borrar-datito="12" aria-label="Borrar la pregunta «&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; &#39;y&#39;»">Borrar<\/button>/);
    assert.doesNotMatch(pedazo, /<script>/);
    assert.equal(pedazo.match(/data-borrar-datito=/g).length, 1);
    assert.equal(filasDe(pedazo).length, 3);
  });

  // El archivo de una cuenta (spec 2026-12-01-datito-fichas-y-cuentas, 4.2): el nombre que suma la API del catálogo guardado
  it('una cuenta con su archivo: «Pide una cuenta sobre <dataset> (archivo <nombre>)»; sin archivo, como siempre', () => {
    const motivo = (fallida) => D.motivoDeFallida({ ...FALLIDA_DE_CUENTA, ...fallida });
    assert.equal(motivo({}), 'Pide una cuenta sobre Plazas inventadas (archivo plazas-inventadas-2026.csv)');
    // Un archivo sin nombre en el portal llega con su formato
    assert.equal(motivo({ archivo: 'CSV' }), 'Pide una cuenta sobre Plazas inventadas (archivo CSV)');
    // El dataset que ya no está (dataset_id en null) con el archivo que sigue en el catálogo
    assert.equal(motivo({ dataset_id: null, titulo: null }), 'Pide una cuenta (archivo plazas-inventadas-2026.csv)');
    // Sin archivo (una de antes de las fichas, o uno que ya no está en el catálogo), como siempre
    for (const archivo of [null, undefined, '', '   ', 7, {}]) {
      assert.equal(motivo({ archivo }), 'Pide una cuenta sobre Plazas inventadas', String(archivo));
      assert.equal(motivo({ archivo, titulo: null }), 'Pide una cuenta', String(archivo));
    }
    // Solo las cuentas llevan el archivo
    for (const [otro, texto] of [['no_esta', 'No estaba en Plazas inventadas'], ['sin_filas', 'No encontró filas en Plazas inventadas'],
      ['no_sirvio', 'No le sirvió la respuesta sobre Plazas inventadas'], ['otro_nuevo', 'otro_nuevo']]) {
      assert.equal(motivo({ motivo: otro }), texto, otro);
    }
  });

  it('en la tabla, el archivo va en el motivo de su fila, escapado', () => {
    const pedazo = D.htmlDeFallidas([FALLIDA_DE_CUENTA, FALLIDA_SIN_DATASET]);
    assert.deepEqual(filasDe(pedazo), [
      ['29/11/2026 16:40', '¿Cuántas plazas inventadas hay?', 'Pide una cuenta sobre Plazas inventadas (archivo plazas-inventadas-2026.csv)', 'Borrar'],
      ['01/12/2026 10:32', '¿Dónde hay ferias inventadas?', 'No está en el portal', 'Borrar']
    ]);
    const raro = D.htmlDeFallidas([{ ...FALLIDA_DE_CUENTA, archivo: '<img src=x onerror=alert(1)> & "y"' }]);
    assert.match(raro, /<td class="dc-motivo">Pide una cuenta sobre Plazas inventadas \(archivo &lt;img src=x onerror=alert\(1\)&gt; &amp; &quot;y&quot;\)<\/td>/);
    assert.doesNotMatch(raro, /<img/);
    // El recurso del archivo no se imprime: es para la API
    assert.doesNotMatch(pedazo, /a1b2c3d4-inventado/);
  });

  it('un título con HTML va escapado en el motivo', () => {
    const pedazo = D.htmlDeFallidas([{ ...FALLIDA_EN_EL_DETALLE, titulo: '<img src=x>' }]);
    assert.match(pedazo, /No estaba en &lt;img src=x&gt;/);
    assert.doesNotMatch(pedazo, /<img/);
  });

  it('una fecha que no es una fecha se ve como «—»', () => {
    assert.equal(filasDe(D.htmlDeFallidas([{ ...FALLIDA_SIN_DATASET, creada: '2026-13-01 10:00:00' }]))[0][0], '—');
    assert.equal(filasDe(D.htmlDeFallidas([{ ...FALLIDA_SIN_DATASET, creada: null }]))[0][0], '—');
  });

  it('sin ninguna, lo dice', () => {
    for (const lista of [[], null]) {
      assert.equal(D.htmlDeFallidas(lista), '<p class="ar-vacio">No hay preguntas guardadas de los últimos 90 días.</p>');
    }
  });

  it('«N de M»: la lista y el total salen de dos lecturas sueltas, así que M es el mayor (Ruling 32); sin ninguna, nada', () => {
    const dos = CONFIG.resumen.fallidas;
    assert.equal(D.cuentaDeFallidas(dos, 2), '2 de 2');
    assert.equal(D.cuentaDeFallidas(dos, 1500), '2 de 1.500');
    assert.equal(D.cuentaDeFallidas(dos, 1), '2 de 2');
    assert.equal(D.cuentaDeFallidas(dos, null), '2 de 2');
    assert.equal(D.cuentaDeFallidas([], 0), '');
    assert.equal(D.cuentaDeFallidas(null, 3), '0 de 3');
  });

  it('la confirmación de «Borrar» (texto plano para confirm: nada se escapa)', () => {
    assert.equal(D.textoDelBorradoDatito({ pregunta: '¿Hay <ferias> inventadas?' }),
      '¿Borrar esta pregunta para siempre?\n\n«¿Hay <ferias> inventadas?»');
  });
});

// =====================================================
// Con un DOM falso: la carga, «Guardar» y «Borrar»
// =====================================================
const demorada = () => {
  let soltar;
  const promesa = new Promise((resolver) => { soltar = resolver; });
  return { promesa, soltar };
};
const esperar = () => new Promise((resolver) => setImmediate(resolver));

// Una página con los contenedores de configuracion.html: getElementById devuelve siempre el mismo objeto por id. `responder(pedido)`
// contesta cada fetch ({ status, body }); `confirmar(texto)` contesta cada confirm
const crearPagina = ({ responder = () => ({ body: { success: true, data: config() } }), confirmar = () => true, admin = true } = {}) => {
  const elementos = new Map();
  const documento = { activeElement: null };
  const elemento = (id) => {
    if (!elementos.has(id)) {
      elementos.set(id, {
        id, innerHTML: '', textContent: '', hidden: id === 'vista-datito' || id === 'datito-tarjetas', disabled: false, value: '',
        checked: false, atributos: {}, oyentes: {},
        setAttribute(nombre, valor) { this.atributos[nombre] = String(valor); },
        removeAttribute(nombre) { delete this.atributos[nombre]; },
        getAttribute(nombre) { return this.atributos[nombre] ?? null; },
        focus() { documento.activeElement = this; },
        addEventListener(tipo, fn) { (this.oyentes[tipo] ??= []).push(fn); }
      });
    }
    return elementos.get(id);
  };
  let alCargar = null;
  Object.assign(documento, {
    addEventListener: (tipo, fn) => { if (tipo === 'DOMContentLoaded') alCargar = fn; },
    getElementById: elemento, querySelector: () => null, querySelectorAll: () => []
  });
  const pedidos = [];
  const toasts = [];
  const confirmaciones = [];
  const contexto = vm.createContext({
    CONFIG: { API_URL: '/api' },
    console,
    document: documento,
    window: { location: {} },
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
  vm.runInContext(leer('js/datito-config.js'), contexto);
  // Lo que se escribiría en el formulario
  const llenar = ({ estado = 'publico', cuentas = 'apagadas', persona_hora = '10', conexion_hora = '60', sitio_dia = '500' } = {}) => {
    for (const cada of ['apagado', 'piloto', 'publico']) elemento(`dc-estado-${cada}`).checked = cada === estado;
    for (const cada of ['apagadas', 'piloto', 'publicas']) elemento(`dc-cuentas-${cada}`).checked = cada === cuentas;
    Object.assign(elemento('dc-persona_hora'), { value: persona_hora });
    Object.assign(elemento('dc-conexion_hora'), { value: conexion_hora });
    Object.assign(elemento('dc-sitio_dia'), { value: sitio_dia });
  };
  const guardar = () => contexto.guardarDatito({ preventDefault() {}, target: elemento('dc-form') });
  const clicEnBorrar = (id) => {
    const boton = elemento(`dc-borrar-${id}`);
    boton.dataset = { borrarDatito: String(id) };
    return contexto.alHacerClicEnDatito({ target: { closest: (selector) => (selector === '[data-borrar-datito]' ? boton : null) } });
  };
  return { contexto, elemento, documento, pedidos, toasts, confirmaciones, llenar, guardar, clicEnBorrar, alCargar: () => alCargar?.() };
};

describe('datito-config.js con un DOM: cargarDatito', () => {
  it('pide GET /datito/config y dibuja el estado, el mes, los más consultados y lo que falló', async () => {
    const pagina = crearPagina();
    await pagina.contexto.cargarDatito();
    assert.deepEqual(pagina.pedidos.map(({ metodo, ruta }) => [metodo, ruta]), [['GET', '/datito/config']]);
    assert.equal(pagina.elemento('datito-estado').innerHTML, D.htmlDelEstado(CONFIG));
    assert.equal(pagina.elemento('datito-mes').innerHTML, D.htmlDelResumen(CONFIG.resumen));
    assert.equal(pagina.elemento('datito-consultados').innerHTML, D.htmlDeConsultados(CONFIG.resumen.mas_consultados));
    assert.equal(pagina.elemento('datito-fallidas').innerHTML, D.htmlDeFallidas(CONFIG.resumen.fallidas));
    assert.equal(pagina.elemento('datito-fallidas-cuenta').textContent, '2 de 2');
    assert.equal(pagina.elemento('datito-tarjetas').hidden, false);
    assert.equal(pagina.elemento('datito-aviso').innerHTML, '');
  });

  it('dos aperturas juntas hacen un solo pedido; cada apertura nueva vuelve a pedir', async () => {
    const pagina = crearPagina();
    await Promise.all([pagina.contexto.cargarDatito(), pagina.contexto.cargarDatito()]);
    assert.equal(pagina.pedidos.length, 1);
    await pagina.contexto.cargarDatito();
    assert.equal(pagina.pedidos.length, 2);
  });

  it('mientras llega la primera vez, el spinner y las tarjetas ocultas', async () => {
    const respuesta = demorada();
    const pagina = crearPagina({ responder: () => respuesta.promesa });
    const carga = pagina.contexto.cargarDatito();
    assert.match(pagina.elemento('datito-aviso').innerHTML, /spinner/);
    assert.equal(pagina.elemento('datito-tarjetas').hidden, true);
    respuesta.soltar({ body: { success: true, data: config() } });
    await carga;
    assert.equal(pagina.elemento('datito-tarjetas').hidden, false);
  });

  it('con un 401, «Tu sesión venció» con el enlace al login; con otro error o una respuesta rara, el error; nunca una tabla vacía', async () => {
    const sinSesion = crearPagina({ responder: () => ({ status: 401, body: { success: false, error: 'Token inválido' } }) });
    await sinSesion.contexto.cargarDatito();
    assert.equal(sinSesion.elemento('datito-aviso').innerHTML, '<p class="aviso aviso-error">Tu sesión venció. <a href="login.html">Volvé a ingresar.</a></p>');
    assert.equal(sinSesion.elemento('datito-tarjetas').hidden, true);
    assert.equal(sinSesion.elemento('datito-anuncio').textContent, 'Tu sesión venció. Volvé a ingresar.');

    const ERROR = '<p class="aviso aviso-error">No se pudo cargar la configuración de Datito. Probá de nuevo en unos minutos.</p>';
    for (const responder of [() => ({ status: 500, body: { success: false, error: 'Error al obtener la configuración de Datito' } }),
      () => ({ body: { success: true, data: { estado: 'publico' } } }), () => ({ body: { success: true } }), () => new TypeError('Failed to fetch')]) {
      const pagina = crearPagina({ responder });
      await pagina.contexto.cargarDatito();
      assert.equal(pagina.elemento('datito-aviso').innerHTML, ERROR);
      assert.equal(pagina.elemento('datito-tarjetas').hidden, true);
    }
  });

  it('el DOMContentLoaded engancha el submit, el clic y el input en #vista-datito', () => {
    const pagina = crearPagina();
    pagina.alCargar();
    assert.deepEqual(Object.keys(pagina.elemento('vista-datito').oyentes).sort(), ['click', 'input', 'submit']);
    const ajena = crearPagina({ admin: false });
    ajena.alCargar();
    assert.deepEqual(ajena.elemento('vista-datito').oyentes, {});
  });
});

describe('datito-config.js con un DOM: «Guardar»', () => {
  const conCarga = async (opciones = {}) => {
    let configuracion = config();
    const pagina = crearPagina({
      responder: async (pedido) => {
        if (pedido.metodo === 'GET') return { body: { success: true, data: configuracion } };
        return opciones.alGuardar(pedido, (nueva) => { configuracion = nueva; });
      }
    });
    await pagina.contexto.cargarDatito();
    return pagina;
  };

  it('manda solo lo que cambió, deshabilita «Guardar» hasta la respuesta y un segundo envío no manda otro pedido', async () => {
    const respuesta = demorada();
    const pagina = await conCarga({ alGuardar: () => respuesta.promesa });
    pagina.llenar({ persona_hora: '20' });
    const guardado = pagina.guardar();
    assert.equal(pagina.elemento('dc-guardar').disabled, true);
    pagina.guardar();
    const puts = () => pagina.pedidos.filter((pedido) => pedido.metodo === 'PUT');
    assert.deepEqual(puts(), [{ metodo: 'PUT', ruta: '/datito/config', cuerpo: { limites: { persona_hora: 20 } } }]);
    const nueva = config({ limites: { ...CONFIG.limites, persona_hora: 20 }, cambiado_por: 'Otra Persona', cambiado_at: '2026-12-01 11:00:00' });
    respuesta.soltar({ body: { success: true, data: nueva } });
    await guardado;
    assert.equal(pagina.elemento('dc-guardar').disabled, false);
    // Dibuja lo que respondió el servidor y deja el foco en «Guardar»
    assert.equal(pagina.elemento('datito-estado').innerHTML, D.htmlDelEstado(nueva));
    assert.equal(pagina.documento.activeElement, pagina.elemento('dc-guardar'));
    assert.deepEqual(pagina.toasts.at(-1), ['Cambios guardados', 'success']);
    assert.equal(pagina.elemento('datito-anuncio').textContent, 'Cambios guardados');
  });

  it('el estado solo; el estado y los límites; sin cambios no manda nada y lo dice', async () => {
    const pagina = await conCarga({ alGuardar: (pedido) => ({ body: { success: true, data: config({ estado: pedido.cuerpo.estado ?? 'publico' }) } }) });
    pagina.llenar({ estado: 'piloto' });
    await pagina.guardar();
    pagina.llenar({ estado: 'apagado', sitio_dia: '1.000' });
    await pagina.guardar();
    const cuerpos = pagina.pedidos.filter((pedido) => pedido.metodo === 'PUT').map((pedido) => pedido.cuerpo);
    assert.deepEqual(cuerpos, [{ estado: 'piloto' }, { estado: 'apagado', limites: { sitio_dia: 1000 } }]);

    const sinCambios = await conCarga({ alGuardar: () => assert.fail('no tenía que pedir') });
    sinCambios.llenar();
    await sinCambios.guardar();
    assert.deepEqual(sinCambios.pedidos.map((pedido) => pedido.metodo), ['GET']);
    assert.deepEqual(sinCambios.toasts.at(-1), ['No hay cambios para guardar.', 'info']);
  });

  // Las cuentas (spec 2026-12-01-datito-fichas-y-cuentas, 4.2): el mismo «Guardar» y el mismo PUT, y solo si cambiaron
  it('las cuentas van en el PUT solo si cambiaron, solas o con el estado y los límites; lo que responde el servidor se dibuja', async () => {
    // El servidor falso cambia solo lo que llega, como el de verdad
    let vigente = config();
    const pagina = await conCarga({
      alGuardar: (pedido) => {
        vigente = { ...vigente, ...pedido.cuerpo, limites: { ...vigente.limites, ...pedido.cuerpo.limites } };
        return { body: { success: true, data: vigente } };
      }
    });
    pagina.llenar({ cuentas: 'piloto' });
    await pagina.guardar();
    assert.equal(pagina.elemento('datito-estado').innerHTML, D.htmlDelEstado(config({ cuentas: 'piloto' })));
    // Ahora las guardadas son Piloto: elegir Piloto otra vez y cambiar el estado manda solo el estado
    pagina.llenar({ estado: 'piloto', cuentas: 'piloto' });
    await pagina.guardar();
    pagina.llenar({ estado: 'piloto', cuentas: 'publicas', sitio_dia: '700' });
    await pagina.guardar();
    const cuerpos = pagina.pedidos.filter((pedido) => pedido.metodo === 'PUT').map((pedido) => pedido.cuerpo);
    assert.deepEqual(cuerpos, [{ cuentas: 'piloto' }, { estado: 'piloto' }, { cuentas: 'publicas', limites: { sitio_dia: 700 } }]);
    // Con Datito en Piloto y las cuentas Públicas, la nota: lo dibujado es lo que respondió el servidor
    assert.match(pagina.elemento('datito-estado').innerHTML, /<p class="form-hint" id="dc-cuentas-nota">Con Datito en Piloto, las cuentas Públicas valen como Piloto/);
    assert.deepEqual(pagina.toasts.at(-1), ['Cambios guardados', 'success']);
  });

  it('las mismas cuentas, o ninguna elegida, no son un cambio: sin otro cambio no manda nada', async () => {
    const pagina = await conCarga({ alGuardar: () => assert.fail('no tenía que pedir') });
    pagina.llenar({ cuentas: 'apagadas' });
    await pagina.guardar();
    pagina.llenar({ cuentas: 'ninguna' });
    await pagina.guardar();
    assert.deepEqual(pagina.pedidos.map((pedido) => pedido.metodo), ['GET']);
    assert.deepEqual(pagina.toasts.at(-1), ['No hay cambios para guardar.', 'info']);
  });

  it('un 400 de las cuentas: el error del servidor, escapado en el toast y en #datito-anuncio; «Guardar» vuelve a andar', async () => {
    const pagina = await conCarga({
      alGuardar: () => ({ status: 400, body: { success: false, error: MENSAJES_DE_LA_CONFIG.cuentas, campo: 'cuentas' } })
    });
    const antes = pagina.elemento('datito-estado').innerHTML;
    pagina.llenar({ cuentas: 'publicas' });
    await pagina.guardar();
    assert.deepEqual(pagina.toasts.at(-1), ['Las cuentas tienen que ser Apagadas, Piloto o Públicas.', 'error']);
    assert.equal(pagina.elemento('datito-anuncio').textContent, 'Las cuentas tienen que ser Apagadas, Piloto o Públicas.');
    assert.equal(pagina.elemento('datito-estado').innerHTML, antes);
    assert.equal(pagina.elemento('dc-guardar').disabled, false);
  });

  it('un límite fuera de su rango no se manda: marca el campo con el mensaje del servidor, lo enfoca y lo avisa', async () => {
    const pagina = await conCarga({ alGuardar: () => assert.fail('no tenía que pedir') });
    pagina.llenar({ conexion_hora: '1001' });
    await pagina.guardar();
    assert.deepEqual(pagina.pedidos.map((pedido) => pedido.metodo), ['GET']);
    const campo = pagina.elemento('dc-conexion_hora');
    const error = pagina.elemento('dc-conexion_hora-error');
    assert.equal(campo.atributos['aria-invalid'], 'true');
    assert.equal(error.textContent, MENSAJES_DE_LA_CONFIG.conexion_hora);
    assert.equal(error.hidden, false);
    assert.equal(pagina.documento.activeElement, campo);
    assert.deepEqual(pagina.toasts.at(-1), [MENSAJES_DE_LA_CONFIG.conexion_hora, 'error']);
    // Al corregirlo, el error se va
    pagina.llenar();
    pagina.alCargar();
    for (const oyente of pagina.elemento('vista-datito').oyentes.input) oyente({ target: campo });
    assert.equal(campo.atributos['aria-invalid'], undefined);
    assert.equal(error.hidden, true);
  });

  it('el 400 del servidor: su error tal cual, escapado en el toast, y marca su campo; «Guardar» vuelve a andar', async () => {
    const pagina = await conCarga({
      alGuardar: () => ({ status: 400, body: { success: false, error: 'El <b>límite</b> no sirve.', campo: 'sitio_dia' } })
    });
    pagina.llenar({ sitio_dia: '600' });
    await pagina.guardar();
    assert.deepEqual(pagina.toasts.at(-1), ['El &lt;b&gt;límite&lt;/b&gt; no sirve.', 'error']);
    assert.equal(pagina.elemento('dc-sitio_dia').atributos['aria-invalid'], 'true');
    assert.equal(pagina.elemento('dc-sitio_dia-error').textContent, 'El <b>límite</b> no sirve.');
    assert.equal(pagina.elemento('dc-guardar').disabled, false);
  });

  it('un 400 sin un campo de los límites (el estado), un 500 o sin conexión: solo el aviso; el formulario queda como estaba', async () => {
    for (const [respuesta, mensaje] of [
      [{ status: 400, body: { success: false, error: 'El estado tiene que ser Apagado, Piloto o Público.', campo: 'estado' } }, 'El estado tiene que ser Apagado, Piloto o Público.'],
      [{ status: 500, body: { success: false, error: 'Error al guardar la configuración de Datito' } }, 'Error al guardar la configuración de Datito'],
      [new TypeError('Failed to fetch'), 'No se pudo conectar con el servidor. Probá de nuevo en unos minutos.']
    ]) {
      const pagina = await conCarga({ alGuardar: () => respuesta });
      const antes = pagina.elemento('datito-estado').innerHTML;
      pagina.llenar({ estado: 'piloto' });
      await pagina.guardar();
      assert.deepEqual(pagina.toasts.at(-1), [mensaje, 'error']);
      assert.equal(pagina.elemento('datito-estado').innerHTML, antes);
      assert.equal(pagina.elemento('dc-guardar').disabled, false);
    }
  });

  it('con un 401 al guardar, «Tu sesión venció»', async () => {
    const pagina = await conCarga({ alGuardar: () => ({ status: 401, body: { success: false, error: 'Token expirado' } }) });
    pagina.llenar({ estado: 'apagado' });
    await pagina.guardar();
    assert.match(pagina.elemento('datito-aviso').innerHTML, /Tu sesión venció/);
    assert.equal(pagina.elemento('datito-tarjetas').hidden, true);
  });

  it('una lectura que salió antes del guardado y llega después no pisa lo guardado', async () => {
    const lenta = demorada();
    let primera = true;
    const nueva = config({ estado: 'apagado' });
    const pagina = crearPagina({
      responder: async (pedido) => {
        if (pedido.metodo === 'PUT') return { body: { success: true, data: nueva } };
        if (primera) { primera = false; return { body: { success: true, data: config() } }; }
        return lenta.promesa;
      }
    });
    await pagina.contexto.cargarDatito();
    const recarga = pagina.contexto.cargarDatito();
    pagina.llenar({ estado: 'apagado' });
    await pagina.guardar();
    lenta.soltar({ body: { success: true, data: config() } });
    await recarga;
    assert.equal(pagina.elemento('datito-estado').innerHTML, D.htmlDelEstado(nueva));
  });
});

describe('datito-config.js con un DOM: «Borrar»', () => {
  const conCarga = async ({ alBorrar, confirmar } = {}) => {
    const pagina = crearPagina({
      confirmar,
      responder: async (pedido) => (pedido.metodo === 'GET' ? { body: { success: true, data: config() } } : alBorrar(pedido))
    });
    await pagina.contexto.cargarDatito();
    return pagina;
  };

  it('pide confirmación con la pregunta, borra en el momento, la saca de la lista, baja la cuenta y pasa el foco a la siguiente', async () => {
    const pagina = await conCarga({ alBorrar: () => ({ body: { success: true, data: { id: 7 } } }) });
    await pagina.clicEnBorrar(7);
    assert.deepEqual(pagina.confirmaciones, ['¿Borrar esta pregunta para siempre?\n\n«¿Dónde hay ferias inventadas?»']);
    assert.deepEqual(pagina.pedidos.at(-1), { metodo: 'DELETE', ruta: '/datito/fallidas/7', cuerpo: undefined });
    assert.equal(pagina.elemento('datito-fallidas').innerHTML, D.htmlDeFallidas([FALLIDA_EN_EL_DETALLE]));
    assert.equal(pagina.elemento('datito-fallidas-cuenta').textContent, '1 de 1');
    assert.deepEqual(pagina.toasts.at(-1), ['Pregunta borrada.', 'success']);
    assert.equal(pagina.documento.activeElement, pagina.elemento('dc-borrar-8'));
    // La última: el foco va al título de la tarjeta y queda el vacío
    await pagina.clicEnBorrar(8);
    assert.equal(pagina.elemento('datito-fallidas').innerHTML, D.htmlDeFallidas([]));
    assert.equal(pagina.elemento('datito-fallidas-cuenta').textContent, '');
    assert.equal(pagina.documento.activeElement, pagina.elemento('titulo-datito-fallidas'));
  });

  it('la que borra es la anterior si era la última de la lista', async () => {
    const pagina = await conCarga({ alBorrar: () => ({ body: { success: true, data: { id: 8 } } }) });
    await pagina.clicEnBorrar(8);
    assert.equal(pagina.documento.activeElement, pagina.elemento('dc-borrar-7'));
  });

  it('si no confirma, no pide nada', async () => {
    const pagina = await conCarga({ confirmar: () => false, alBorrar: () => assert.fail('no tenía que pedir') });
    await pagina.clicEnBorrar(7);
    assert.equal(pagina.confirmaciones.length, 1);
    assert.deepEqual(pagina.pedidos.map((pedido) => pedido.metodo), ['GET']);
    assert.equal(pagina.elemento('datito-fallidas').innerHTML, D.htmlDeFallidas(CONFIG.resumen.fallidas));
  });

  it('el botón queda deshabilitado hasta la respuesta: un doble clic manda un solo pedido', async () => {
    const respuesta = demorada();
    const pagina = await conCarga({ alBorrar: () => respuesta.promesa });
    const borrado = pagina.clicEnBorrar(7);
    await esperar();
    assert.equal(pagina.elemento('dc-borrar-7').disabled, true);
    // Sin esperarlo: un segundo pedido quedaría colgado de la misma respuesta
    pagina.clicEnBorrar(7);
    await esperar();
    assert.equal(pagina.confirmaciones.length, 1, 'no vuelve a preguntar');
    assert.equal(pagina.pedidos.filter((pedido) => pedido.metodo === 'DELETE').length, 1);
    respuesta.soltar({ body: { success: true, data: { id: 7 } } });
    await borrado;
  });

  it('un 404 (ya no está): la saca igual y dice el error del servidor; un 500: queda, lo avisa y el botón vuelve a andar', async () => {
    const yaNoEsta = await conCarga({ alBorrar: () => ({ status: 404, body: { success: false, error: 'No existe esa pregunta.' } }) });
    await yaNoEsta.clicEnBorrar(7);
    assert.equal(yaNoEsta.elemento('datito-fallidas').innerHTML, D.htmlDeFallidas([FALLIDA_EN_EL_DETALLE]));
    assert.deepEqual(yaNoEsta.toasts.at(-1), ['No existe esa pregunta.', 'warning']);

    const falla = await conCarga({ alBorrar: () => ({ status: 500, body: { success: false, error: 'Error al borrar la pregunta' } }) });
    await falla.clicEnBorrar(7);
    assert.equal(falla.elemento('datito-fallidas').innerHTML, D.htmlDeFallidas(CONFIG.resumen.fallidas));
    assert.deepEqual(falla.toasts.at(-1), ['Error al borrar la pregunta', 'error']);
    assert.equal(falla.elemento('dc-borrar-7').disabled, false);
  });

  it('un clic fuera de «Borrar», o en una que no está en la lista, no hace nada', async () => {
    const pagina = await conCarga({ alBorrar: () => assert.fail('no tenía que pedir') });
    await pagina.contexto.alHacerClicEnDatito({ target: { closest: () => null } });
    await pagina.clicEnBorrar(99);
    assert.deepEqual(pagina.confirmaciones, []);
    assert.deepEqual(pagina.pedidos.map((pedido) => pedido.metodo), ['GET']);
  });
});

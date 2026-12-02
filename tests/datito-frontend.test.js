// Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, 1 y 6): el panel de public/js/datito.js, ejecutado en Node.
// Al cargarse, datito.js solo declara y registra su DOMContentLoaded: se carga en un vm con un document que no hace nada, junto con
// el api.js de verdad (Utils), como los scripts de las páginas públicas (tests/publico-frontend.test.js). Lo que arma HTML es puro
// y se prueba con su HTML esperado; lo que toca el DOM y la API se prueba con un DOM falso mínimo y un fetch falso.
// El servidor manda (Rulings 40, 41, 46 y 47): el panel imprime tal cual, escapados, los textos de la respuesta y los errores de la
// API; en el navegador quedan solo los textos de la página (TEXTOS_DEL_PANEL), y las copias de los topes y de dos mensajes del
// servidor están atadas acá por paridad. Los datasets, las personas y los archivos son inventados.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import vm from 'vm';
import {
  TOPES_DEL_PEDIDO, MENSAJES_DEL_PEDIDO, TEXTOS, textoDe, validarPedido, firmarRespuesta, verificarRespuesta
} from '../services/datitoReglas.js';

const leer = (ruta) => fs.readFileSync(new URL(`../public/${ruta}`, import.meta.url), 'utf8');
const SPEC = fs.readFileSync(new URL('../docs/superpowers/specs/2026-11-30-datito-en-datasets-design.md', import.meta.url), 'utf8');
// La spec de la entrega 2 (las fichas y las cuentas): la bienvenida, la tarjeta de una cuenta y «Cómo usamos tus preguntas»
const SPEC_CUENTAS = fs.readFileSync(new URL('../docs/superpowers/specs/2026-12-01-datito-fichas-y-cuentas-design.md', import.meta.url), 'utf8');

// Lo que devuelve una función del vm es de otro contexto: deepStrictEqual compara prototipos, así que se pasa a uno de acá
const plano = (valor) => JSON.parse(JSON.stringify(valor));

// =====================================================
// El DOM falso: solo lo que usa datito.js
// =====================================================
const elementoFalso = (documento = null) => {
  const clases = new Set();
  const delSelector = new Map();
  const el = {
    hidden: false,
    disabled: false,
    value: '',
    innerHTML: '',
    textContent: '',
    id: '',
    open: false,
    dataset: {},
    hijos: [],
    atributos: {},
    escuchas: {},
    offsetTop: 0,
    scrollTop: 0,
    isConnected: true,
    get className() { return [...clases].join(' '); },
    set className(valor) { clases.clear(); String(valor).split(/\s+/).filter(Boolean).forEach(c => clases.add(c)); },
    classList: {
      add: (...nombres) => nombres.forEach(c => clases.add(c)),
      remove: (...nombres) => nombres.forEach(c => clases.delete(c)),
      contains: (nombre) => clases.has(nombre),
      toggle: (nombre, poner = !clases.has(nombre)) => { if (poner) clases.add(nombre); else clases.delete(nombre); return poner; }
    },
    append(...nodos) { el.hijos.push(...nodos); },
    setAttribute(nombre, valor) { el.atributos[nombre] = String(valor); },
    getAttribute(nombre) { return el.atributos[nombre] ?? null; },
    addEventListener(tipo, fn) { (el.escuchas[tipo] ??= []).push(fn); },
    focus() { if (documento) documento.activeElement = el; },
    // Cada selector da siempre el mismo elemento (el panel los busca una vez, al armarse)
    querySelector(selector) {
      if (!delSelector.has(selector)) delSelector.set(selector, elementoFalso(documento));
      return delSelector.get(selector);
    },
    querySelectorAll: () => [],
    closest: () => null,
    show() { el.open = true; el.modo = 'show'; },
    showModal() { el.open = true; el.modo = 'showModal'; },
    // Como el navegador (Ruling 52): close() encola el evento close como una tarea; sus escuchas corren después
    close() { el.open = false; setImmediate(() => (el.escuchas.close ?? []).forEach(fn => fn({}))); }
  };
  return el;
};

const documentoFalso = (porId = {}, { dialogosAbiertos = [] } = {}) => {
  const documento = {
    escuchas: {},
    activeElement: null,
    addEventListener(tipo, fn) { (documento.escuchas[tipo] ??= []).push(fn); },
    getElementById: (id) => porId[id] ?? null,
    // Lo único que datito.js pide con querySelectorAll al documento: los diálogos abiertos (otro modal se queda con el Esc)
    querySelectorAll: (selector) => (selector === 'dialog[open]' ? dialogosAbiertos : []),
    createElement: (etiqueta) => Object.assign(elementoFalso(documento), { etiqueta })
  };
  documento.body = elementoFalso(documento);
  return documento;
};

// Una respuesta de fetch
const respuestaHttp = (status, json) => ({ ok: status >= 200 && status < 300, status, json: async () => json });

// Carga api.js y datito.js en un vm. Sin opciones: sin DOM (solo addEventListener), como al cargarse la página
const cargar = ({ documento = { addEventListener() {} }, fetch, extra = {} } = {}) => {
  const contexto = vm.createContext({
    CONFIG: { API_URL: '/api' },
    console,
    document: documento,
    // No son de ECMAScript (son del navegador y de Node): el vm no los trae
    URLSearchParams,
    crypto: globalThis.crypto,
    ...(fetch ? { fetch } : {}),
    ...extra
  });
  vm.runInContext(`${leer('js/api.js')}\n;globalThis.Utils = Utils;`, contexto);
  vm.runInContext(leer('js/datito.js'), contexto);
  return contexto;
};
// Una constante del script (las declaraciones con const no son propiedades del contexto)
const delScript = (contexto, nombre) => vm.runInContext(nombre, contexto);

const datito = cargar();
const T = delScript(datito, 'TEXTOS_DEL_PANEL');

// =====================================================
// Una respuesta como la da POST /api/datito/preguntar (task-7-report, «Final 200 shape»)
// =====================================================
const respuesta = (extra = {}) => ({
  tipo: 'filas',
  texto: 'La directora general de Plazas Inventadas es Fulana Inventada («Subr.»).',
  redactado_por_ia: true,
  sigue_con: null,
  dataset: {
    id: 7,
    titulo: 'Directores generales inventados',
    area: 'Dirección de Pruebas Inventada',
    area_superior: 'Secretaría Inventada',
    estado: 'actualizado',
    ultima_actualizacion: '2026-03-01',
    url_portal: 'https://datos.comodoro.gov.ar/dataset/directores-inventados',
    url_ficha: 'dataset.html?id=7'
  },
  archivo: { nombre: 'Directores 2026', formato: 'CSV', cargado: '2026-03-02', url: 'https://datos.comodoro.gov.ar/archivos/directores-2026.csv' },
  filas: { columnas: ['nombre', 'cargo', 'area', 'observacion'], filas: [['Fulana Inventada', 'Directora General', 'Plazas Inventadas', 'Subr.']] },
  parecidos: [],
  textos: { publicar: null, parecidos: null, soltar: null },
  cupo: { quedan: 9, limite: 10, vuelve_a: '11:00', aviso: null },
  respuesta_id: 'carga.firma',
  ...extra
});
const parecido = (id, titulo, extra = {}) => ({
  id, titulo, area: 'Dirección de Pruebas Inventada', url_portal: `https://datos.comodoro.gov.ar/dataset/inventado-${id}`,
  url_ficha: `dataset.html?id=${id}`, ...extra
});
const noEsta = (extra = {}) => respuesta({
  tipo: 'no_esta', texto: TEXTOS.no_esta, redactado_por_ia: false, dataset: null, archivo: null, filas: null,
  parecidos: [parecido(11, 'Consumo de agua inventado'), parecido(12, 'Consumo de luz inventado')],
  textos: { publicar: TEXTOS.publicar, parecidos: TEXTOS.parecidos, soltar: null },
  ...extra
});

// Un texto del servidor con todo lo que hay que escapar
const MALO = '<img src=x onerror="alert(1)">&\'';
const MALO_ESCAPADO = '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&amp;&#39;';

// =====================================================
// Al cargarse
// =====================================================
describe('datito.js al cargarse', () => {
  it('solo declara y registra su DOMContentLoaded: no pide nada ni toca el DOM', () => {
    const escuchas = [];
    let pedidos = 0;
    cargar({ documento: { addEventListener: (tipo) => escuchas.push(tipo) }, fetch: () => { pedidos++; } });
    assert.deepEqual(escuchas, ['DOMContentLoaded']);
    assert.equal(pedidos, 0);
  });

  it('declara lo que usan las páginas y los tests', () => {
    for (const nombre of ['htmlDeRespuesta', 'htmlDeFilas', 'htmlDeBienvenida', 'textoDelCupo', 'memoriaParaEnviar']) {
      assert.equal(typeof datito[nombre], 'function', nombre);
    }
    assert.equal(typeof delScript(datito, 'ISOTIPO'), 'string');
    assert.equal(typeof T, 'object');
  });

  // datasets.html y dataset.html cargan datito.js junto con config, auth, main, api y su script: un nombre de nivel superior
  // repetido rompe el segundo script entero (con const) o pisa una función del otro
  it('ningún nombre de nivel superior choca con los de los otros scripts de datasets.html y dataset.html', () => {
    const nombres = (archivo) => new Set([...leer(`js/${archivo}`).matchAll(
      /^(?:async\s+)?(?:function\*?\s*([A-Za-z_$][\w$]*)|(?:const|let|var|class)\s+([A-Za-z_$][\w$]*))/gm
    )].map(m => m[1] ?? m[2]));
    const propios = nombres('datito.js');
    assert.ok(propios.has('htmlDeRespuesta') && propios.has('TEXTOS_DEL_PANEL'), 'la expresión ve los nombres');
    for (const otro of ['config.js', 'auth.js', 'main.js', 'api.js', 'datasets.js', 'dataset-detail.js']) {
      const choques = [...nombres(otro)].filter(n => propios.has(n));
      assert.deepEqual(choques, [], otro);
    }
  });
});

// =====================================================
// Los textos de la página, tal cual la spec (1 y 6), y las copias atadas por paridad
// =====================================================
describe('TEXTOS_DEL_PANEL', () => {
  const DE_LA_SPEC = {
    llamado: '¿No lo encontrás? Preguntá con tus palabras: Datito busca también adentro de los archivos.',
    consultale: 'Consultale a Datito',
    preguntale: 'Preguntale a Datito',
    preguntale_detalle: 'Preguntale a Datito sobre este dataset',
    asistente: 'Asistente con inteligencia artificial',
    empezar_de_nuevo: 'Empezar de nuevo',
    hola: 'Hola, soy Datito',
    hola_detalle: 'Preguntame sobre este dataset',
    campo: 'Escribí tu pregunta',
    no_datos_personales: 'No escribas datos personales.',
    puede_equivocarse: 'Datito puede equivocarse: mirá siempre el dataset.',
    como_usamos: 'Cómo usamos tus preguntas',
    memoria: 'Me acuerdo de lo último que hablamos mientras esto esté abierto',
    ya_no_me_acuerdo: 'De acá para arriba ya no me acuerdo',
    buscando: 'Datito está buscando…',
    redactado: 'Redactado con inteligencia artificial',
    ver_en_el_portal: 'Ver en el portal',
    ver_la_ficha: 'Ver la ficha',
    abrir_el_archivo: 'Abrir el archivo',
    fila_del_archivo: 'Fila del archivo',
    ir_al_buscador: 'Ir al buscador'
  };

  it('los de la sección 1, tal cual y entre comillas en la spec', () => {
    for (const [clave, texto] of Object.entries(DE_LA_SPEC)) {
      assert.equal(T[clave], texto, clave);
      assert.ok(SPEC.includes(`«${texto}`), `la spec dice «${texto}»`);
    }
    // Los que la spec cita con lo que llevan al lado
    assert.equal(T.preguntando_sobre, 'Preguntando sobre:');
    assert.ok(SPEC.includes('«Preguntando sobre: <título>»'));
    assert.equal(T.sigo_con, 'Sigo con:');
    assert.ok(SPEC.includes('«Sigo con: <dataset>»'));
    assert.equal(T.cargado_en_el_portal, 'Cargado en el portal');
    assert.ok(SPEC.includes('«Cargado en el portal dd/mm/aaaa»'));
    assert.deepEqual([T.te_sirvio, T.si, T.no], ['¿Te sirvió?', 'Sí', 'No']);
    assert.ok(SPEC.includes('«¿Te sirvió? Sí / No»'));
  });

  it('«Cómo usamos tus preguntas»: el texto de la sección 1 de la spec de las cuentas, tal cual, que dice lo que hace el código (Ruling 62)', () => {
    // El texto está en la spec, entre «», y es el que imprime el panel
    const enLaSpec = SPEC_CUENTAS.match(/«(Datito responde con Claude[^»]*)»/);
    assert.ok(enLaSpec, 'la spec de las cuentas trae el texto completo entre «»');
    assert.equal(T.privacidad, enLaSpec[1]);
    assert.equal(T.privacidad, 'Datito responde con Claude, un modelo de inteligencia artificial de la empresa Anthropic. No te pedimos '
      + 'tu nombre y no guardamos tu dirección de conexión: para el límite de preguntas usamos un contador anónimo que se borra a los dos '
      + 'días. Si Datito no encuentra lo que buscás o no puede hacer la cuenta que pedís, o si marcás que no te sirvió, guardamos tu '
      + 'pregunta durante 90 días para saber qué datos faltan en el portal. Antes de guardarla le tapamos los correos y los números '
      + 'largos, como documentos y teléfonos, pero no los nombres ni las direcciones: no los escribas. Anthropic borra las preguntas a '
      + 'los 30 días y no las usa para entrenar sus modelos.');
    // Lo que el código no cumple no se promete
    assert.doesNotMatch(T.privacidad, /sin datos personales|No guardamos tu nombre/);
  });

  it('paridad con el servidor: los topes del pedido y los dos mensajes que el panel dice sin preguntarle', () => {
    assert.deepEqual(plano(delScript(datito, 'TOPES_DE_DATITO')), { ...TOPES_DEL_PEDIDO });
    // Una pregunta de más de 300 caracteres no sale: se avisa con el mismo texto que daría el 400
    assert.equal(T.largo, MENSAJES_DEL_PEDIDO.pregunta);
    // Sin respuesta legible de la API (sin conexión, un 502 del proxy): el mismo texto que el «no disponible» del servidor
    assert.equal(T.sin_conexion, TEXTOS.no_disponible);
  });

  it('en lenguaje neutro', () => {
    const todos = Object.values(T).join(' ').toLowerCase();
    for (const palabra of ['tardanza', 'demora', 'atraso', 'sin respuesta', 'sin entregar', 'no mandó', ' de el ', ' a el ']) {
      assert.ok(!todos.includes(palabra), palabra);
    }
  });
});

// =====================================================
// La tarjeta de una respuesta (spec 1, «Cada respuesta»)
// =====================================================
describe('htmlDeRespuesta', () => {
  it('filas: la frase, «Redactado con inteligencia artificial», las filas, el archivo leído, el dataset y «¿Te sirvió?»', () => {
    const html = datito.htmlDeRespuesta(respuesta());
    assert.ok(html.startsWith('<div class="dt-tarjeta-cabeza"><span class="dt-firma">'), 'la cabeza va primero');
    assert.ok(html.includes(`<strong>Datito</strong></span><span class="dt-ia">`));
    assert.ok(html.includes(`${T.redactado}</span>`));
    assert.ok(html.includes('<p class="dt-texto">La directora general de Plazas Inventadas es Fulana Inventada («Subr.»).</p>'));
    // Las filas, desplegables
    assert.ok(html.includes(`<details class="dt-filas"><summary>`));
    assert.ok(html.includes(`<span>${T.fila_del_archivo}</span>`));
    assert.ok(html.includes('<td data-rotulo="nombre">Fulana Inventada</td>'));
    // El archivo leído: nombre, formato, fecha de carga y «Abrir el archivo», en otra pestaña
    assert.ok(html.includes(`<p class="dt-mini">${T.archivo_leido}</p>`));
    assert.ok(html.includes('<strong>Directores 2026</strong> (CSV)'));
    assert.ok(html.includes(`${T.cargado_en_el_portal} 02/03/2026`));
    assert.ok(html.includes('<a class="dt-enlace" href="https://datos.comodoro.gov.ar/archivos/directores-2026.csv" target="_blank" '
      + `rel="noopener noreferrer">`));
    assert.ok(html.includes(`${T.abrir_el_archivo}<span class="solo-lectores">${T.otra_pestana}</span></a>`));
    // El dataset: título, área, insignia pública, «Cargado en el portal», «Ver la ficha» y «Ver en el portal»
    assert.ok(html.includes('<p class="dt-dataset-titulo">Directores generales inventados</p>'));
    assert.ok(html.includes('<p class="dt-dataset-area">Dirección de Pruebas Inventada</p>'));
    assert.ok(html.includes('<span class="badge badge-success">Actualizado</span>'));
    assert.ok(html.includes(`<span>${T.cargado_en_el_portal} 01/03/2026</span>`));
    assert.ok(html.includes('<a class="dt-enlace" href="dataset.html?id=7">'));
    assert.ok(html.includes(`${T.ver_la_ficha}</a>`));
    assert.ok(html.includes('<a class="dt-enlace" href="https://datos.comodoro.gov.ar/dataset/directores-inventados" target="_blank" '
      + 'rel="noopener noreferrer">'));
    assert.ok(html.includes(`${T.ver_en_el_portal}<span class="solo-lectores">${T.otra_pestana}</span></a>`));
    // «¿Te sirvió? Sí / No», al final
    assert.ok(html.endsWith('</div>'));
    assert.ok(html.includes(`<div class="dt-sirvio" role="group" aria-label="${T.te_sirvio}">`));
    assert.ok(html.includes(`data-dt="sirvio" data-valor="si"`) && html.includes(`data-dt="sirvio" data-valor="no"`));
    // El orden: la frase, las filas, el archivo, el dataset, ¿Te sirvió?
    const orden = ['dt-texto', 'dt-filas', 'dt-archivo', 'dt-fuente', 'dt-sirvio'].map(clase => html.indexOf(`class="${clase}"`));
    assert.deepEqual(orden, [...orden].sort((a, b) => a - b));
    assert.ok(!orden.includes(-1));
  });

  it('«Redactado con inteligencia artificial» solo si la frase la escribió el modelo; «Sigo con» solo con sigue_con', () => {
    const sinIa = datito.htmlDeRespuesta(respuesta({ redactado_por_ia: false }));
    assert.ok(!sinIa.includes(T.redactado));
    assert.ok(!sinIa.includes('dt-ia'));
    // Algo que no es el true literal tampoco
    assert.ok(!datito.htmlDeRespuesta(respuesta({ redactado_por_ia: 'true' })).includes(T.redactado));
    assert.ok(!datito.htmlDeRespuesta(respuesta()).includes(T.sigo_con));
    const sigue = datito.htmlDeRespuesta(respuesta({ sigue_con: 'Directores generales inventados' }));
    assert.ok(sigue.includes(`${T.sigo_con} Directores generales inventados</span>`));
    assert.ok(sigue.indexOf('dt-sigue') < sigue.indexOf('dt-texto'), 'en la cabeza');
  });

  it('dataset (también un archivo que no se pudo leer): el archivo va «para bajar», no como «leído»', () => {
    const html = datito.htmlDeRespuesta(respuesta({
      tipo: 'dataset', redactado_por_ia: false, filas: null,
      texto: textoDe('archivo_no_legible', { nombre: 'Directores 2026' })
    }));
    assert.ok(html.includes(`<p class="dt-mini">${T.archivo_para_bajar}</p>`));
    assert.ok(!html.includes(T.archivo_leido));
    assert.ok(!html.includes('dt-filas'));
    assert.ok(html.includes(T.abrir_el_archivo));
    // Sin archivo (sin_archivo): ni el bloque ni el enlace
    const sinArchivo = datito.htmlDeRespuesta(respuesta({ tipo: 'dataset', archivo: null, filas: null, texto: TEXTOS.sin_archivo }));
    assert.ok(!sinArchivo.includes('dt-archivo') && !sinArchivo.includes(T.abrir_el_archivo));
    assert.ok(sinArchivo.includes('dt-fuente'));
  });

  it('el estado, con la insignia y la etiqueta pública de hoy (Utils.getEstadoClase y getEstadoTexto)', () => {
    const Utils = delScript(datito, 'Utils');
    for (const estado of ['actualizado', 'proximo', 'atrasado', 'sin-respuesta', 'sin-fecha', 'eventual']) {
      const html = datito.htmlDeRespuesta(respuesta({ dataset: { ...respuesta().dataset, estado } }));
      assert.ok(html.includes(`<span class="badge ${Utils.getEstadoClase(estado)}">${Utils.getEstadoTexto(estado)}</span>`), estado);
    }
    // Sin estado, sin insignia; sin fecha de carga, sin «Cargado en el portal»
    const sinNada = datito.htmlDeRespuesta(respuesta({ dataset: { ...respuesta().dataset, estado: null, ultima_actualizacion: null } }));
    assert.ok(!sinNada.includes('class="badge'));
    assert.ok(!sinNada.includes(`<span>${T.cargado_en_el_portal}`));
  });

  it('las fechas se cortan como texto: un TIMESTAMP de las 22 en UTC no cambia de día, y una fecha que no existe no sale', () => {
    const html = datito.htmlDeRespuesta(respuesta({
      dataset: { ...respuesta().dataset, ultima_actualizacion: '2026-03-01T23:30:00.000Z' },
      archivo: { ...respuesta().archivo, cargado: '2026-02-30' }
    }));
    assert.ok(html.includes(`<span>${T.cargado_en_el_portal} 01/03/2026</span>`));
    assert.ok(!html.includes('30/02/2026'));
    assert.doesNotMatch(leer('js/datito.js'), /formatDate|new Date|toISOString/);
  });

  it('no_esta: la frase, «Lo más parecido» con los parecidos, «¿Querés que se publique?» con un enlace a Contacto y ¿Te sirvió?', () => {
    const html = datito.htmlDeRespuesta(noEsta());
    assert.ok(html.includes(`<p class="dt-texto">${TEXTOS.no_esta}</p>`));
    assert.ok(html.includes(`<div class="dt-parecidos"><p class="dt-mini">${TEXTOS.parecidos}</p><div class="dt-lista-datasets">`));
    assert.ok(html.includes('<a class="dt-dataset dt-dataset-enlace" href="dataset.html?id=11">'));
    assert.ok(html.includes('<span class="dt-dataset-titulo">Consumo de agua inventado</span>'));
    assert.ok(html.includes('<span class="dt-dataset-area">Dirección de Pruebas Inventada</span>'));
    assert.ok(html.includes(`<p>${TEXTOS.publicar}</p><a class="btn-tinta btn-chico" href="contacto.html">${T.pedir_que_se_publique}</a>`));
    assert.ok(!html.includes('data-dt="soltar"'));
    assert.ok(!html.includes('dt-fuente') && !html.includes('dt-archivo') && !html.includes(T.redactado));
    assert.ok(html.includes('dt-sirvio'));
    // Sin parecidos: ni el título ni la lista
    const sinParecidos = datito.htmlDeRespuesta(noEsta({ parecidos: [], textos: { publicar: TEXTOS.publicar, parecidos: null, soltar: null } }));
    assert.ok(!sinParecidos.includes('dt-parecidos'));
  });

  it('no_esta con alcance: «Lo más parecido en el portal» y el botón que suelta el alcance, sin «¿Querés que se publique?»', () => {
    const html = datito.htmlDeRespuesta(noEsta({
      texto: TEXTOS.no_esta_alcance,
      textos: { publicar: null, parecidos: TEXTOS.parecidos_en_el_portal, soltar: TEXTOS.soltar }
    }));
    assert.ok(html.includes(`<p class="dt-mini">${TEXTOS.parecidos_en_el_portal}</p>`));
    assert.ok(html.includes(`<button type="button" class="btn-borde btn-chico dt-soltar" data-dt="soltar">${TEXTOS.soltar}</button>`));
    assert.ok(!html.includes('contacto.html'));
  });

  it('respaldo (Ruling 47): la lista de parecidos sale igual, sin encabezado', () => {
    const html = datito.htmlDeRespuesta(noEsta({
      tipo: 'respaldo', texto: TEXTOS.respaldo, textos: { publicar: null, parecidos: null, soltar: null },
      parecidos: [parecido(3, 'Uno inventado'), parecido(4, 'Dos inventado'), parecido(5, 'Tres inventado')]
    }));
    assert.ok(html.includes('<div class="dt-parecidos"><div class="dt-lista-datasets">'));
    assert.equal(html.split('class="dt-dataset dt-dataset-enlace"').length - 1, 3);
    assert.ok(!html.includes('<p class="dt-mini">'));
  });

  it('fuera_de_tema (respuesta_id null): la frase sola, sin «¿Te sirvió?»', () => {
    const html = datito.htmlDeRespuesta(respuesta({
      tipo: 'fuera_de_tema', texto: TEXTOS.fuera_de_tema, redactado_por_ia: false, dataset: null, archivo: null, filas: null,
      respuesta_id: null
    }));
    assert.ok(html.includes(`<p class="dt-texto">${TEXTOS.fuera_de_tema}</p>`));
    for (const clase of ['dt-sirvio', 'dt-fuente', 'dt-archivo', 'dt-filas', 'dt-parecidos', 'dt-publicar']) assert.ok(!html.includes(clase), clase);
  });

  it('escapa todo texto del servidor, también en los atributos', () => {
    const html = datito.htmlDeRespuesta({
      tipo: 'filas',
      texto: MALO,
      redactado_por_ia: true,
      sigue_con: MALO,
      dataset: { id: 7, titulo: MALO, area: MALO, estado: MALO, ultima_actualizacion: '2026-03-01', url_portal: `https://x.test/${MALO}`, url_ficha: 'dataset.html?id=7' },
      archivo: { nombre: MALO, formato: MALO, cargado: '2026-03-02', url: `https://x.test/a"b` },
      filas: { columnas: [MALO], filas: [[MALO]] },
      parecidos: [{ id: 3, titulo: MALO, area: MALO, url_portal: 'https://x.test/p', url_ficha: 'dataset.html?id=3' }],
      textos: { publicar: MALO, parecidos: MALO, soltar: MALO },
      cupo: { quedan: 1, limite: 10, vuelve_a: '11:00', aviso: MALO },
      respuesta_id: MALO
    });
    assert.ok(!html.includes('<img'), 'ninguna etiqueta del servidor');
    assert.ok(!html.includes('onerror="'), 'ningún atributo del servidor');
    // texto, sigue_con, título, área, estado, nombre, formato, columna (en <th> y en data-rotulo), celda, parecido (título y
    // área) y los tres textos
    assert.ok(html.split(MALO_ESCAPADO).length - 1 >= 15);
    assert.ok(html.includes(`data-rotulo="${MALO_ESCAPADO}"`));
    assert.ok(html.includes('href="https://x.test/a&quot;b"'));
    // La marca no se dibuja
    assert.ok(!html.includes('respuesta_id') && !html.includes('carga.firma'));
  });

  it('un número va como texto: una celda 0 dice 0', () => {
    const html = datito.htmlDeFilas({ columnas: ['cantidad'], filas: [[0]] });
    assert.ok(html.includes('<td data-rotulo="cantidad">0</td>'));
  });
});

// =====================================================
// Los enlaces: los de afuera, solo https://; la ficha, solo dataset.html?id=N (Rulings de la Tarea 8)
// =====================================================
describe('los enlaces', () => {
  const MALOS_DE_AFUERA = ['http://datos.comodoro.gov.ar/dataset/x', 'javascript:alert(1)', 'data:text/html,hola', '//x.test/y',
    ' https://x.test', 'HTTPS://x.test', 'https://', 'https://x.test/con espacio', null, 42, { url: 'https://x.test' }];
  const MALAS_FICHAS = ['dataset.html?id=0', 'dataset.html?id=07', 'dataset.html?id=7&x=1', 'https://x.test/dataset.html?id=7',
    '/dataset.html?id=7', 'dataset.html?id=7#a', 'javascript:alert(1)', 'datasets.html?id=7', 'dataset.html?id=', null, 7];

  it('Ver en el portal y Abrir el archivo: un enlace que no es https:// no sale', () => {
    for (const url of MALOS_DE_AFUERA) {
      const html = datito.htmlDeRespuesta(respuesta({
        dataset: { ...respuesta().dataset, url_portal: url }, archivo: { ...respuesta().archivo, url }
      }));
      assert.ok(!html.includes(T.ver_en_el_portal), `portal ${url}`);
      assert.ok(!html.includes(T.abrir_el_archivo), `archivo ${url}`);
      assert.ok(!html.includes('target="_blank"'), String(url));
    }
  });

  it('Ver la ficha: solo dataset.html?id=N, relativo y exacto', () => {
    for (const url of MALAS_FICHAS) {
      const html = datito.htmlDeRespuesta(respuesta({ dataset: { ...respuesta().dataset, url_ficha: url } }));
      assert.ok(!html.includes(T.ver_la_ficha), String(url));
    }
    assert.ok(datito.htmlDeRespuesta(respuesta({ dataset: { ...respuesta().dataset, url_ficha: 'dataset.html?id=1234' } }))
      .includes('<a class="dt-enlace" href="dataset.html?id=1234">'));
  });

  it('un parecido va a su ficha; sin ficha, al portal en otra pestaña; sin ninguno de los dos, sin enlace', () => {
    const html = datito.htmlDeRespuesta(noEsta({
      parecidos: [
        parecido(3, 'Con ficha'),
        parecido(4, 'Solo portal', { url_ficha: 'https://x.test/dataset.html?id=4' }),
        parecido(5, 'Sin enlaces', { url_ficha: 'javascript:alert(1)', url_portal: 'http://x.test/5' })
      ]
    }));
    assert.ok(html.includes('<a class="dt-dataset dt-dataset-enlace" href="dataset.html?id=3">'));
    assert.ok(html.includes('<a class="dt-dataset dt-dataset-enlace" href="https://datos.comodoro.gov.ar/dataset/inventado-4" '
      + 'target="_blank" rel="noopener noreferrer">'));
    assert.ok(html.includes(`<span class="solo-lectores">${T.otra_pestana}</span>`));
    assert.ok(html.includes('<div class="dt-dataset"><span class="dt-dataset-icono">'));
    assert.ok(!html.includes('javascript:') && !html.includes('http://x.test'));
  });

  it('todo enlace de afuera abre en otra pestaña con rel="noopener noreferrer"', () => {
    const html = datito.htmlDeRespuesta(noEsta({ parecidos: [parecido(4, 'Solo portal', { url_ficha: null })] }))
      + datito.htmlDeRespuesta(respuesta());
    // El parecido sin ficha, «Abrir el archivo» y «Ver en el portal»
    const deAfuera = [...html.matchAll(/<a [^>]*href="https:[^"]*"[^>]*>/g)].map(m => m[0]);
    assert.equal(deAfuera.length, 3);
    for (const enlace of deAfuera) assert.match(enlace, / target="_blank" rel="noopener noreferrer">$/);
  });
});

// =====================================================
// Las filas
// =====================================================
describe('htmlDeFilas', () => {
  it('una tabla con sus columnas dentro de «Fila del archivo», desplegable y cerrada', () => {
    assert.equal(datito.htmlDeFilas({ columnas: ['nombre', 'cargo'], filas: [['Fulana Inventada', 'Directora General']] }),
      '<details class="dt-filas"><summary><svg aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" width="16" '
      + 'height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
      + `${delScript(datito, 'ICONOS_DE_DATITO').archivo}</svg><span>Fila del archivo</span><svg aria-hidden="true" focusable="false" `
      + 'xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
      + `stroke-linecap="round" stroke-linejoin="round">${delScript(datito, 'ICONOS_DE_DATITO').abajo}</svg></summary>`
      + '<div class="dt-tabla-marco" tabindex="0" role="region" aria-label="Fila del archivo"><table class="dt-tabla">'
      + '<thead><tr><th scope="col">nombre</th><th scope="col">cargo</th></tr></thead>'
      + '<tbody><tr><td data-rotulo="nombre">Fulana Inventada</td><td data-rotulo="cargo">Directora General</td></tr></tbody>'
      + '</table></div></details>');
  });

  it('con más de una fila, «Filas del archivo»; una celda que falta queda vacía y las de más no salen', () => {
    const html = datito.htmlDeFilas({ columnas: ['a', 'b'], filas: [['1'], ['2', '3', '4']] });
    assert.ok(html.includes(`<span>${T.filas_del_archivo}</span>`));
    assert.ok(html.includes(`aria-label="${T.filas_del_archivo}"`));
    assert.ok(html.includes('<tr><td data-rotulo="a">1</td><td data-rotulo="b"></td></tr>'));
    assert.ok(html.includes('<tr><td data-rotulo="a">2</td><td data-rotulo="b">3</td></tr>'));
    assert.ok(!html.includes('>4<'));
  });

  it('sin filas, nada', () => {
    for (const valor of [null, undefined, {}, { columnas: ['a'], filas: [] }, { columnas: [], filas: [['1']] }, { columnas: 'a', filas: 'b' }]) {
      assert.equal(datito.htmlDeFilas(valor), '', JSON.stringify(valor));
    }
  });
});

// =====================================================
// La bienvenida, el cupo y la memoria
// =====================================================
describe('htmlDeBienvenida', () => {
  it('«Hola, soy Datito», qué hace y tres renglones de lo que puede decir, sin preguntas armadas', () => {
    const html = datito.htmlDeBienvenida({ alcance: null });
    assert.ok(html.includes(`<h3>${T.hola}</h3>`));
    assert.ok(html.includes(`<p>${T.que_hago}</p>`));
    assert.equal(html.split('<li>').length - 1, 3);
    for (const renglon of [T.puedo_dataset, T.puedo_filas, T.puedo_cuentas]) assert.ok(html.includes(`<span>${renglon}</span>`), renglon);
    assert.ok(!html.includes('<button') && !html.includes('data-dt'), 'no son botones');
    assert.ok(!html.includes('?</'), 'ninguna pregunta armada');
    assert.match(T.puedo_filas, /nombres, lugares, fechas/);
    assert.match(T.puedo_cuentas, /cuentas/i);
  });

  it('en el detalle: «Preguntame sobre este dataset»', () => {
    const html = datito.htmlDeBienvenida({ alcance: { id: 7, titulo: 'Directores generales inventados' } });
    assert.ok(html.includes(`<h3>${T.hola_detalle}</h3>`));
    assert.ok(html.includes(`<span>${T.puedo_dataset_detalle}</span>`));
    assert.ok(!html.includes(T.hola + '<') && !html.includes('<button'));
    assert.equal(datito.htmlDeBienvenida(), datito.htmlDeBienvenida({ alcance: null }));
  });
});

describe('htmlDeBienvenida con las cuentas (spec 2026-12-01, 1)', () => {
  const CON_CUENTAS = 'Cuentas con los archivos revisados: sumar, promediar, contar y comparar';
  const CALCULADORA = delScript(datito, 'ICONOS_DE_DATITO').calculadora;

  it('con cuentas: true, el tercer renglón dice lo nuevo, con la calculadora (SVG decorativo) y sin el reloj', () => {
    assert.equal(T.puedo_cuentas_revisadas, CON_CUENTAS);
    assert.ok(SPEC_CUENTAS.includes(`«${CON_CUENTAS}»`));
    const html = datito.htmlDeBienvenida({ alcance: null, cuentas: true });
    assert.equal(html.split('<li>').length - 1, 3);
    assert.ok(html.includes(`<span>${CON_CUENTAS}</span>`));
    assert.ok(!html.includes(T.puedo_cuentas));
    assert.ok(html.includes(CALCULADORA), 'el trazo de la calculadora');
    assert.ok(!html.includes(delScript(datito, 'ICONOS_DE_DATITO').reloj));
    // El ícono es un svg con aria-hidden, como los demás
    const renglon = html.match(/<li>(?:(?!<\/li>).)*Cuentas con los archivos(?:(?!<\/li>).)*<\/li>/s)[0];
    assert.match(renglon, /^<li><svg aria-hidden="true" focusable="false"/);
  });

  it('con el detalle también (el alcance no cambia el renglón de las cuentas)', () => {
    const html = datito.htmlDeBienvenida({ alcance: { id: 7, titulo: 'Inventado' }, cuentas: true });
    assert.ok(html.includes(`<span>${CON_CUENTAS}</span>`));
    assert.ok(html.includes(`<span>${T.puedo_dataset_detalle}</span>`));
  });

  it('sin cuentas, o con algo que no es el true literal: el renglón de hoy, con el reloj', () => {
    const hoy = datito.htmlDeBienvenida({ alcance: null });
    for (const cuentas of [false, undefined, null, 'true', 1, {}]) {
      assert.equal(datito.htmlDeBienvenida({ alcance: null, cuentas }), hoy, String(cuentas));
    }
    assert.ok(hoy.includes(`<span>${T.puedo_cuentas}</span>`));
    assert.equal(T.puedo_cuentas, 'Las cuentas (sumar, promediar y contar) llegan pronto');
    assert.ok(hoy.includes(delScript(datito, 'ICONOS_DE_DATITO').reloj));
    assert.ok(!hoy.includes(CALCULADORA));
  });

  it('datitoIniciar: con cuentas: true en /estado, la bienvenida del panel lo dice; sin él, no', async () => {
    for (const [data, dice] of [[{ disponible: true, limites: {}, cuentas: true }, true], [{ disponible: true, limites: {}, cuentas: false }, false],
      [{ disponible: true, limites: {} }, false], [{ disponible: true, limites: {}, cuentas: 'true' }, false]]) {
      const llamado = elementoFalso();
      llamado.classList.add('hidden');
      const documento = documentoFalso({ 'datito-llamado': llamado });
      const contexto = cargar({ documento, fetch: async () => respuestaHttp(200, { success: true, data }) });
      await contexto.datitoIniciar();
      contexto.datitoDibujarBienvenida();
      const html = documento.body.hijos[0].querySelector('.dt-bienvenida').innerHTML;
      assert.equal(html, datito.htmlDeBienvenida({ alcance: null, cuentas: dice }), JSON.stringify(data));
    }
  });
});

// =====================================================
// Una respuesta con cuenta (spec 2026-12-01, 1 y 5; variante 3 de la maqueta, «Destacado y plegado»)
// =====================================================
// Lo que arma el servidor, inventado: la cifra, la unidad, los grupos, el resto y «Cómo lo calculé»
const COMO = [
  { rotulo: 'Archivo', texto: '«Tráfico de pasajeros inventado» (XLSX), cargado en el portal el 06/11/2026' },
  { rotulo: 'Hoja', texto: 'pasajeros' },
  { rotulo: 'Cuenta', texto: 'Sumé pasajeros_totales' },
  { rotulo: 'Filtros', texto: 'indice_tiempo: 2025' },
  { rotulo: 'Filas', texto: 'Entraron 12 de 12.' },
  { rotulo: 'Ficha', texto: 'Ficha revisada el 28/11/2026' }
];
const cuentaSimple = (extra = {}) => ({
  resultado: '574.212 pasajeros',
  aviso: null,
  destacado: { cifra: '574.212', unidad: 'pasajeros', detalle: 'en 2025' },
  grupos: null,
  resto: null,
  como: COMO,
  abierto: false,
  ...extra
});
const cuentaPorBarrio = (extra = {}) => cuentaSimple({
  resultado: null,
  destacado: { cifra: '978', unidad: 'paradas', detalle: 'en 62 grupos por barrio' },
  grupos: { columna: 'Barrio', valor: 'Paradas', filas: [{ nombre: 'Centro', valor: '75' }, { nombre: 'Don Bosco', valor: '52' }] },
  resto: { cantidad: '52', valor: '553 paradas', texto: 'Y 52 más, que suman 553 paradas.' },
  ...extra
});
const conCuenta = (cuenta, extra = {}) => respuesta({
  tipo: 'cuenta', texto: 'En 2025 pasaron por el aeropuerto 574.212 pasajeros.', filas: null, cuenta, ...extra
});

describe('htmlDeRespuesta con cuenta', () => {
  it('la frase, el destacado (la cifra grande, la unidad al lado y el detalle debajo), «Cómo lo calculé» cerrado, «Archivo leído» y el dataset', () => {
    const html = datito.htmlDeRespuesta(conCuenta(cuentaSimple()));
    assert.ok(html.includes('<p class="dt-texto">En 2025 pasaron por el aeropuerto 574.212 pasajeros.</p>'));
    // Un espacio entre la cifra, la unidad y el detalle: el lector de pantalla y quien copia leen «574.212 pasajeros en 2025»
    // (dentro del flex, el dibujo no cambia)
    assert.ok(html.includes('<p class="dt-resultado"><span class="dt-resultado-cifra">574.212</span> '
      + '<span class="dt-resultado-unidad">pasajeros</span> <span class="dt-resultado-detalle">en 2025</span></p>'));
    assert.ok(html.includes('<div class="dt-calculo-vista dt-calculo-destacado"><p class="dt-resultado">'));
    // Sin landmark ni nombre repetido: la cifra se lee una sola vez
    assert.ok(!html.includes('<section') && !html.includes('aria-label="574.212'));
    // Cómo lo calculé: un <details> cerrado, con los renglones de rótulo y texto, después del destacado
    assert.match(html, /<details class="dt-filas dt-calculo"><summary>/);
    assert.ok(!/<details class="dt-filas dt-calculo" open/.test(html));
    assert.ok(html.includes(`<span>${T.como_lo_calcule}</span>`));
    assert.equal(T.como_lo_calcule, 'Cómo lo calculé');
    for (const { rotulo, texto } of COMO) {
      assert.ok(html.includes(`<div class="dt-calculo-renglon"><dt>${rotulo}</dt><dd>${texto}</dd></div>`), rotulo);
    }
    // El orden: frase, destacado, cómo lo calculé, archivo leído, dataset, ¿Te sirvió?
    const orden = ['dt-texto', 'dt-calculo-destacado', 'dt-calculo"', `${T.archivo_leido}`, 'dt-fuente', 'dt-sirvio'].map(m => html.indexOf(m));
    assert.ok(!orden.includes(-1), String(orden));
    assert.deepEqual(orden, [...orden].sort((a, b) => a - b));
    // Sin «Filas del archivo» ni la tabla de filas
    assert.ok(!html.includes(T.filas_del_archivo) && !html.includes(T.fila_del_archivo));
    assert.ok(!html.includes('dt-tabla-grupos'));
    assert.ok(html.includes(T.abrir_el_archivo));
  });

  it('el destacado sin unidad ni detalle: solo la cifra (un porcentaje no lleva unidad)', () => {
    const html = datito.htmlDeRespuesta(conCuenta(cuentaSimple({ destacado: { cifra: '34,5 %', unidad: null, detalle: null } })));
    assert.ok(html.includes('<p class="dt-resultado"><span class="dt-resultado-cifra">34,5 %</span></p>'));
    assert.ok(!html.includes('dt-resultado-unidad') && !html.includes('dt-resultado-detalle'));
  });

  it('«Cómo lo calculé» abierto solo con abierto === true (ninguna fila cumple, sin destacado)', () => {
    const sinFilas = cuentaSimple({
      resultado: null, destacado: null, abierto: true, como: [{ rotulo: 'Filtros', texto: 'indice_tiempo: 1999' }]
    });
    const html = datito.htmlDeRespuesta(conCuenta(sinFilas, { texto: TEXTOS.ninguna_fila }));
    assert.match(html, /<details class="dt-filas dt-calculo" open>/);
    assert.ok(html.includes('<dt>Filtros</dt><dd>indice_tiempo: 1999</dd>'));
    assert.ok(!html.includes('dt-calculo-destacado') && !html.includes('dt-resultado'), 'sin cifra, sin recuadro');
    // Algo que no es el true literal no abre
    for (const abierto of ['true', 1, false, null, undefined]) {
      assert.ok(!/ open>/.test(datito.htmlDeRespuesta(conCuenta(cuentaSimple({ abierto })))), String(abierto));
    }
  });

  it('por categoría: el total en el destacado, la tabla de los grupos a la vista, el resto debajo y después «Cómo lo calculé»', () => {
    const html = datito.htmlDeRespuesta(conCuenta(cuentaPorBarrio(), { texto: 'Las 978 paradas están en 62 barrios.' }));
    const caja = html.slice(html.indexOf('<div class="dt-calculo-vista'), html.indexOf('<details'));
    assert.ok(caja.includes('<span class="dt-resultado-cifra">978</span> <span class="dt-resultado-unidad">paradas</span> '
      + '<span class="dt-resultado-detalle">en 62 grupos por barrio</span>'));
    assert.ok(caja.includes('<table class="dt-tabla dt-tabla-grupos">'), 'la tabla, adentro del recuadro y a la vista');
    assert.ok(caja.includes('<th scope="col">Barrio</th><th scope="col" class="dt-num">Paradas</th>'));
    assert.ok(caja.includes('<tr><td data-rotulo="Barrio">Centro</td><td class="dt-num" data-rotulo="Paradas">75</td></tr>'));
    assert.ok(caja.includes('<tr><td data-rotulo="Barrio">Don Bosco</td><td class="dt-num" data-rotulo="Paradas">52</td></tr>'));
    assert.ok(caja.includes('<p class="dt-grupos-resto">Y 52 más, que suman 553 paradas.</p>'));
    assert.ok(caja.indexOf('dt-resultado') < caja.indexOf('dt-tabla-grupos') && caja.indexOf('dt-tabla-grupos') < caja.indexOf('dt-grupos-resto'));
    assert.ok(html.indexOf('dt-grupos-resto') < html.indexOf('<details class="dt-filas dt-calculo"'));
    // La tabla es una región con foco (se desplaza dentro de su marco)
    assert.match(caja, /<div class="dt-tabla-marco" tabindex="0" role="region" aria-label="Barrio y Paradas">/);
  });

  it('por categoría sin total (columna «Se filtra siempre»): sin recuadro, la tabla igual a la vista; sin resto, sin su renglón', () => {
    const cuenta = cuentaPorBarrio({ destacado: null, resto: null });
    const html = datito.htmlDeRespuesta(conCuenta(cuenta));
    assert.ok(!html.includes('dt-calculo-destacado') && !html.includes('dt-resultado'));
    assert.ok(html.includes('dt-tabla-grupos'));
    assert.ok(!html.includes('dt-grupos-resto'));
    assert.ok(html.includes('<details class="dt-filas dt-calculo">'));
  });

  it('el navegador no calcula: imprime lo que manda el servidor, sin sumar ni formatear (ni cifras ni resto)', () => {
    const html = datito.htmlDeRespuesta(conCuenta(cuentaPorBarrio({
      destacado: { cifra: 'cifra del servidor', unidad: 'unidad del servidor', detalle: 'detalle del servidor' },
      resto: { cantidad: '1', valor: null, texto: 'resto del servidor' }
    })));
    for (const texto of ['cifra del servidor', 'unidad del servidor', 'detalle del servidor', 'resto del servidor']) assert.ok(html.includes(texto), texto);
    // Sin resto.texto no hay renglón (el navegador no arma «Y N más» con cantidad ni valor)
    const sinTexto = datito.htmlDeRespuesta(conCuenta(cuentaPorBarrio({ resto: { cantidad: '52', valor: '553', texto: null } })));
    assert.ok(!sinTexto.includes('dt-grupos-resto'));
  });

  it('el aviso de un filtro que coincide a medias (A5): debajo de la frase, antes del destacado, escapado; sin aviso, nada', () => {
    const aviso = 'Km 3 no figura en el archivo: la cuenta es solo de Centro.';
    const html = datito.htmlDeRespuesta(conCuenta(cuentaSimple({ aviso }), { texto: 'Son 3 paradas.' }));
    assert.ok(html.includes(`<p class="dt-texto">Son 3 paradas.</p><p class="dt-cuenta-aviso">${aviso}</p><div class="dt-calculo-vista`));
    // Sin destacado (una cuenta repartida por una columna «Se filtra siempre»), también
    const sinDestacado = datito.htmlDeRespuesta(conCuenta(cuentaPorBarrio({ destacado: null, aviso })));
    assert.ok(sinDestacado.includes(`<p class="dt-cuenta-aviso">${aviso}</p><div class="dt-grupos">`));
    for (const sinAviso of [null, undefined, '', 0, {}]) {
      assert.ok(!datito.htmlDeRespuesta(conCuenta(cuentaSimple({ aviso: sinAviso }))).includes('dt-cuenta-aviso'), String(sinAviso));
    }
  });

  it('un 0 es un valor: una cifra 0 y un grupo 0 se dibujan', () => {
    const html = datito.htmlDeRespuesta(conCuenta(cuentaPorBarrio({
      destacado: { cifra: 0, unidad: 'paradas', detalle: null },
      grupos: { columna: 'Barrio', valor: 'Paradas', filas: [{ nombre: 'Centro', valor: 0 }] }
    })));
    assert.ok(html.includes('<span class="dt-resultado-cifra">0</span>'));
    assert.ok(html.includes('<td class="dt-num" data-rotulo="Paradas">0</td>'));
  });

  it('todo texto del servidor, escapado: la cifra, la unidad, el detalle, los grupos, el resto y «Cómo lo calculé»', () => {
    const html = datito.htmlDeRespuesta(conCuenta({
      resultado: MALO,
      aviso: MALO,
      destacado: { cifra: MALO, unidad: MALO, detalle: MALO },
      grupos: { columna: MALO, valor: MALO, filas: [{ nombre: MALO, valor: MALO }] },
      resto: { cantidad: MALO, valor: MALO, texto: MALO },
      como: [{ rotulo: MALO, texto: MALO }],
      abierto: false
    }));
    assert.ok(!html.includes('<img'), 'ninguna etiqueta del servidor');
    assert.ok(!html.includes('onerror="'), 'ningún atributo del servidor');
    // aviso (1); cifra, unidad y detalle (3); columna (th, data-rotulo y aria-label: 3); valor (th, data-rotulo y aria-label: 3);
    // nombre y valor del grupo (2); resto (1); rótulo y texto (2): 15 en total
    assert.equal(html.split(MALO_ESCAPADO).length - 1, 15);
    assert.ok(html.includes(`data-rotulo="${MALO_ESCAPADO}"`));
    assert.ok(html.includes(`<dt>${MALO_ESCAPADO}</dt><dd>${MALO_ESCAPADO}</dd>`));
  });

  it('lo que no es una cuenta que salió queda igual que hoy: sin cuenta, null, un valor que no es un objeto o vacío', () => {
    const hoy = datito.htmlDeRespuesta(respuesta());
    for (const cuenta of [null, undefined, 'x', 7, true, []]) {
      assert.equal(datito.htmlDeRespuesta(respuesta({ cuenta })), hoy, String(cuenta));
    }
    assert.ok(!hoy.includes('dt-calculo') && !hoy.includes('dt-resultado'));
    // Un texto fijo con tipo cuenta (sin ficha revisada): el archivo se ofrece para bajar, no «leído»
    const sinFicha = datito.htmlDeRespuesta(respuesta({ tipo: 'cuenta', redactado_por_ia: false, filas: null, cuenta: null, texto: TEXTOS.cuenta }));
    assert.ok(sinFicha.includes(`<p class="dt-mini">${T.archivo_para_bajar}</p>`) && !sinFicha.includes(T.archivo_leido));
    // Una cuenta con un objeto vacío no rompe: sin recuadro ni «Cómo lo calculé»
    const vacia = datito.htmlDeRespuesta(conCuenta({}));
    assert.ok(!vacia.includes('dt-calculo') && !vacia.includes('dt-resultado') && vacia.includes(T.archivo_leido));
  });

  it('una cuenta sin renglones de «Cómo lo calculé» no dibuja el desplegable; una entrada que no es un objeto, tampoco', () => {
    const html = datito.htmlDeRespuesta(conCuenta(cuentaSimple({ como: [null, 'x', 3] })));
    assert.ok(!html.includes('<details'));
    assert.ok(html.includes('dt-calculo-destacado'));
    assert.ok(!datito.htmlDeRespuesta(conCuenta(cuentaSimple({ como: 'x' }))).includes('<details'));
  });

  it('«Redactado con inteligencia artificial» y «¿Te sirvió?» como en cualquier respuesta', () => {
    const html = datito.htmlDeRespuesta(conCuenta(cuentaSimple()));
    assert.ok(html.includes(T.redactado) && html.includes('data-dt="sirvio"'));
    assert.ok(!datito.htmlDeRespuesta(conCuenta(cuentaSimple(), { redactado_por_ia: false })).includes('dt-ia'));
  });

  it('lenguaje neutro y sin «ad-» en lo nuevo', () => {
    const html = datito.htmlDeRespuesta(conCuenta(cuentaPorBarrio()));
    for (const palabra of ['tardanza', 'demora', 'atraso', 'sin respuesta', 'sin entregar', 'no mandó']) {
      assert.ok(!html.toLowerCase().includes(palabra) && !T.como_lo_calcule.toLowerCase().includes(palabra), palabra);
      assert.ok(!T.puedo_cuentas_revisadas.toLowerCase().includes(palabra) && !T.privacidad.toLowerCase().includes(palabra), palabra);
    }
    assert.ok(!/(class|id)="[^"]*\bad-/.test(html));
  });
});

describe('datito.css: la cuenta (variante 3)', () => {
  const css = leer('css/datito.css');

  it('tiene el recuadro, la cifra grande, la unidad, el detalle, los renglones y los grupos, con prefijo dt-', () => {
    for (const clase of ['dt-calculo-vista', 'dt-resultado', 'dt-resultado-cifra', 'dt-resultado-unidad',
      'dt-resultado-detalle', 'dt-calculo-lista', 'dt-calculo-renglon', 'dt-grupos', 'dt-tabla-grupos', 'dt-grupos-resto', 'dt-num',
      'dt-cuenta-aviso']) {
      assert.ok(new RegExp(`\\.${clase}\\b`).test(css), clase);
    }
    assert.ok(!/\.ad-/.test(css));
  });

  it('en el teléfono, un grupo por línea (sin la forma de lista de .dt-tabla) y los renglones apilados', () => {
    const movil = css.slice(css.indexOf('@media (max-width: 767.98px)', css.indexOf('.dt-calculo-renglon')));
    assert.match(movil, /\.dt-tabla\.dt-tabla-grupos tr \{[^}]*display: flex;[^}]*justify-content: space-between/);
    assert.match(movil, /\.dt-tabla\.dt-tabla-grupos td::before \{[^}]*display: none/);
  });

  it('el chevron y el recuadro no se mueven con prefers-reduced-motion (la regla de siempre cubre .dt-raiz *)', () => {
    assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.dt-raiz,\s*\.dt-raiz \*/);
  });
});

describe('textoDelCupo (Rulings 41 y 46): el aviso del servidor, tal cual y escapado', () => {
  // Lo que manda el servidor después de la 7.ª, la 8.ª y la 10.ª pregunta de la hora, con el límite de 10
  const CUPO_7 = { quedan: 3, limite: 10, vuelve_a: '11:00', aviso: null };
  const CUPO_8 = { quedan: 2, limite: 10, vuelve_a: '11:00', aviso: textoDe('quedan', { n: 2 }) };
  const CUPO_10 = { quedan: 0, limite: 10, vuelve_a: '11:00', aviso: textoDe('cupo_persona', { limite: 10, hora: '11:00' }) };

  it('con 7 usadas, nada; con 8, «Te quedan 2 preguntas…»; con 10, «Llegaste a las 10…»', () => {
    assert.equal(datito.textoDelCupo(CUPO_7), null);
    assert.equal(datito.textoDelCupo(CUPO_8), 'Te quedan 2 preguntas en esta hora.');
    assert.equal(datito.textoDelCupo(CUPO_10), 'Llegaste a las 10 preguntas de esta hora. Datito vuelve a las 11:00. Mientras tanto, el '
      + 'buscador de Datasets sigue andando.');
  });

  it('no cuenta: con 2 que quedan y sin aviso, nada; un aviso con texto sale escapado', () => {
    assert.equal(datito.textoDelCupo({ quedan: 2, limite: 10, vuelve_a: '11:00', aviso: null }), null);
    assert.equal(datito.textoDelCupo({ ...CUPO_8, aviso: MALO }), MALO_ESCAPADO);
    for (const cupo of [null, undefined, {}, { aviso: '' }, { aviso: 3 }]) assert.equal(datito.textoDelCupo(cupo), null, JSON.stringify(cupo));
  });
});

describe('memoriaParaEnviar', () => {
  const turno = (n, extra = {}) => ({ pregunta: `Pregunta ${n}`, respuesta: `Respuesta ${n}`, dataset_id: n, respuesta_id: `marca-${n}`, ...extra });

  it('con 5 turnos, los últimos 3, en orden y solo con pregunta, respuesta y dataset_id', () => {
    assert.deepEqual(plano(datito.memoriaParaEnviar([1, 2, 3, 4, 5].map(n => turno(n)))), [
      { pregunta: 'Pregunta 3', respuesta: 'Respuesta 3', dataset_id: 3 },
      { pregunta: 'Pregunta 4', respuesta: 'Respuesta 4', dataset_id: 4 },
      { pregunta: 'Pregunta 5', respuesta: 'Respuesta 5', dataset_id: 5 }
    ]);
    assert.deepEqual(plano(datito.memoriaParaEnviar([])), []);
    assert.deepEqual(plano(datito.memoriaParaEnviar(undefined)), []);
  });

  it('recortados a los topes, contados con Array.from como el servidor; sin dataset, null', () => {
    const larga = `  ${'😀'.repeat(699)}ab  `;
    const [recortado] = plano(datito.memoriaParaEnviar([turno(1, { respuesta: larga, pregunta: ` ${'á'.repeat(301)} `, dataset_id: null })]));
    assert.equal(Array.from(recortado.respuesta).length, TOPES_DEL_PEDIDO.respuesta);
    assert.equal(recortado.respuesta, `${'😀'.repeat(699)}a`);
    assert.equal(recortado.pregunta, 'á'.repeat(TOPES_DEL_PEDIDO.pregunta));
    assert.equal(recortado.dataset_id, null);
    for (const malo of [0, -1, 1.5, '7', undefined]) {
      assert.equal(plano(datito.memoriaParaEnviar([turno(1, { dataset_id: malo })]))[0].dataset_id, null, String(malo));
    }
  });

  it('un turno sin respuesta no se manda (el servidor rechazaría toda la memoria)', () => {
    assert.deepEqual(plano(datito.memoriaParaEnviar([turno(1), turno(2, { respuesta: '   ' }), turno(3, { respuesta: null })])),
      [{ pregunta: 'Pregunta 1', respuesta: 'Respuesta 1', dataset_id: 1 }]);
  });

  it('lo que arma el navegador lo acepta validarPedido del servidor, con alcance y sin él', () => {
    const persona = datito.idAlAzar();
    assert.match(persona, /^[0-9a-f]{32}$/);
    assert.notEqual(persona, datito.idAlAzar());
    const turnos = [1, 2, 3, 4, 5].map(n => turno(n, { respuesta: 'x'.repeat(900) }));
    for (const alcance of [null, { id: 7, titulo: 'Directores generales inventados' }]) {
      const cuerpo = plano(datito.cuerpoDelPedido({ pregunta: '¿Quién es la directora?', turnos, alcance, persona }));
      const validado = validarPedido(cuerpo);
      assert.equal(validado.ok, true, JSON.stringify(validado));
      assert.equal(validado.pedido.memoria.length, 3);
      assert.equal(validado.pedido.datasetId, alcance ? 7 : null);
      assert.equal(Object.hasOwn(cuerpo, 'dataset_id'), alcance !== null);
    }
  });
});

// =====================================================
// El panel y los llamados
// =====================================================
describe('las piezas fijas del panel', () => {
  it('el panel: el logo con alt="Datito" como título, los avisos al pie, el campo con su rótulo y el hilo en aria-live', () => {
    const html = datito.htmlDelPanel();
    assert.ok(html.includes('<h2 id="dt-panel-titulo" tabindex="-1"><img class="dt-logo-cabeza" src="img/datito-logo-recortado.svg" '
      + 'alt="Datito"'));
    assert.ok(html.includes(`<p>${T.asistente}</p>`));
    assert.ok(html.includes(`data-dt="nuevo" hidden>`));
    assert.ok(html.includes(`<span>${T.empezar_de_nuevo}</span>`));
    assert.ok(html.includes(`data-dt="cerrar" aria-label="${T.cerrar}"`));
    assert.ok(html.includes('<div class="dt-hilo" aria-live="polite"></div>'));
    assert.ok(html.includes(`<label class="solo-lectores" for="dt-entrada">${T.campo}</label>`));
    assert.ok(html.includes(`placeholder="${T.campo}"`));
    assert.ok(!html.includes('maxlength'), 'se cuenta con Array.from, no con maxlength');
    assert.ok(html.includes(`<button type="submit" class="dt-enviar" aria-label="${T.enviar}">`));
    assert.ok(html.includes(`${T.memoria}</span>`));
    assert.ok(html.includes('<p class="dt-cupo" role="status" hidden></p>'));
    for (const aviso of [T.no_datos_personales, T.puede_equivocarse]) assert.ok(html.includes(`${aviso}</p>`), aviso);
    assert.ok(html.includes(`<button type="button" class="dt-link" data-dt="privacidad" aria-expanded="false" aria-controls="dt-privacidad">`
      + `${T.como_usamos}</button><div class="dt-privacidad" id="dt-privacidad" hidden><p>${T.privacidad}</p></div>`));
    // Los avisos fijos van al pie, después del campo
    assert.ok(html.indexOf('dt-form') < html.indexOf(T.no_datos_personales));
  });

  it('los llamados: la tarjeta de Datasets, el botón flotante, la búsqueda vacía y el botón del detalle', () => {
    const llamado = datito.htmlDelLlamado();
    assert.ok(llamado.includes('<p><strong>¿No lo encontrás?</strong> Preguntá con tus palabras: Datito busca también adentro de los archivos.</p>'));
    assert.ok(llamado.includes(`<button type="button" class="btn-tinta btn-chico" data-dt="abrir">${T.consultale}</button>`));
    assert.ok(datito.htmlDelFlotante().includes(`<span>${T.consultale}</span>`));
    const vacio = datito.htmlDelVacio();
    assert.ok(vacio.includes('data-dt="abrir-con-busqueda"'));
    assert.ok(vacio.includes(`${T.preguntale}</button>`));
    const detalle = datito.htmlDelBotonDelDetalle();
    assert.ok(detalle.includes('data-dt="abrir"'));
    assert.ok(detalle.includes(`${T.preguntale_detalle}</button>`));
  });

  it('el alcance: «Preguntando sobre: <título>», escapado, y la X que lo suelta', () => {
    const html = datito.htmlDelAlcance({ id: 7, titulo: MALO });
    assert.ok(html.includes(`<span>${T.preguntando_sobre} <strong>${MALO_ESCAPADO}</strong></span>`));
    assert.ok(html.includes(`data-dt="soltar" aria-label="${T.soltar_alcance}"`));
  });

  it('un aviso del servidor (un 429, un 503): su texto escapado y, si se pide, «Ir al buscador»', () => {
    const html = datito.htmlDelAviso(MALO, { buscador: true });
    assert.ok(html.includes(`<p class="dt-texto">${MALO_ESCAPADO}</p>`));
    assert.ok(html.includes(`<button type="button" class="btn-borde btn-chico" data-dt="al-buscador">${T.ir_al_buscador}</button>`));
    assert.ok(!datito.htmlDelAviso('Algo', { buscador: false }).includes('al-buscador'));
    assert.ok(!datito.htmlDelAviso('Algo').includes('al-buscador'));
  });
});

// =====================================================
// El logo
// =====================================================
describe('el logo de Datito', () => {
  const logo = fs.readFileSync(new URL('../public/img/datito-logo.svg', import.meta.url), 'utf8');
  const recortado = fs.readFileSync(new URL('../public/img/datito-logo-recortado.svg', import.meta.url), 'utf8');
  const normal = (d) => d.replace(/\s+/g, ' ').trim();

  it('no carga nada de afuera (la CSP no lo dejaría): ni href, ni <image>, ni <script>, ni url()', () => {
    for (const svg of [logo, recortado]) {
      assert.doesNotMatch(svg, /href|<image|<script|<style|url\(|<foreignObject|\son[a-z]+\s*=/i);
    }
  });

  it('el recortado es el mismo logo, con viewBox="74 12 1102 460"', () => {
    assert.match(recortado, /viewBox="74 12 1102 460"/);
    assert.equal(recortado.replace('viewBox="74 12 1102 460"', 'viewBox="0.00 0.00 1254.00 538.00"'), logo);
  });

  it('ISOTIPO: el globo con el gráfico, sacado del logo, decorativo', () => {
    const isotipo = delScript(datito, 'ISOTIPO');
    assert.match(isotipo, /^<svg class="dt-isotipo" aria-hidden="true" focusable="false" /);
    const delLogo = new Set([...logo.matchAll(/<path fill="[^"]+" d="([^"]+)"/g)].map(m => normal(m[1])));
    const propios = [...isotipo.matchAll(/<path [^>]*d="([^"]+)"/g)].map(m => normal(m[1]));
    assert.equal(propios.length, 8);
    for (const d of propios) assert.ok(delLogo.has(d), d.slice(0, 30));
    assert.doesNotMatch(isotipo, /href|<image|<script/);
  });
});

// =====================================================
// Lo que toca el DOM y la API, con un DOM falso
// =====================================================
// El panel ya armado: los elementos que usa el envío
const conPanel = (contexto) => {
  const documento = contexto.document;
  const ui = delScript(contexto, 'datitoUi');
  for (const nombre of ['panel', 'cuerpo', 'bienvenida', 'hilo', 'alcance', 'form', 'entrada', 'enviar', 'largo', 'cupo', 'puntos', 'nuevo', 'privacidad']) {
    ui[nombre] = elementoFalso(documento);
  }
  ui.panel.open = true;
  return ui;
};

describe('el envío de una pregunta (Review Focus)', () => {
  const NADA = { preventDefault() {} };

  it('dos envíos seguidos mandan un solo pedido y el botón queda deshabilitado hasta la respuesta', async () => {
    const pedidos = [];
    let responder;
    const documento = documentoFalso();
    const contexto = cargar({
      documento,
      fetch: (url, opciones) => { pedidos.push({ url, opciones }); return new Promise((resolver) => { responder = resolver; }); }
    });
    const ui = conPanel(contexto);

    ui.entrada.value = '  ¿Quién es la directora general de Plazas Inventadas?  ';
    const primero = contexto.datitoAlEnviar(NADA);
    assert.equal(ui.enviar.disabled, true, 'deshabilitado al salir el pedido');
    assert.equal(ui.entrada.value, '');
    // Un segundo Enter, con otra pregunta escrita mientras espera: no sale y la pregunta queda en el campo
    // (sin esperarlo: si saliera, su pedido quedaría colgado y el test lo vería como cancelado, no como fallado)
    ui.entrada.value = '¿Y la de Parques?';
    contexto.datitoAlEnviar(NADA);
    await new Promise((listo) => setImmediate(listo));
    assert.equal(pedidos.length, 1);
    assert.equal(ui.enviar.disabled, true, 'sigue deshabilitado');
    assert.equal(ui.entrada.value, '¿Y la de Parques?');
    // Mientras espera: la pregunta y «Datito está buscando…»
    const [turno] = ui.hilo.hijos;
    const [, yo, tarjeta] = turno.hijos;
    assert.ok(yo.innerHTML.includes('¿Quién es la directora general de Plazas Inventadas?'));
    assert.ok(tarjeta.innerHTML.includes(T.buscando));
    assert.equal(ui.bienvenida.hidden, true);
    assert.equal(ui.nuevo.hidden, false);

    // El pedido: POST con la pregunta recortada, sin memoria, sin alcance y con la persona
    assert.equal(pedidos[0].url, '/api/datito/preguntar');
    assert.equal(pedidos[0].opciones.method, 'POST');
    const cuerpo = JSON.parse(pedidos[0].opciones.body);
    assert.deepEqual(Object.keys(cuerpo).sort(), ['memoria', 'persona', 'pregunta']);
    assert.equal(cuerpo.pregunta, '¿Quién es la directora general de Plazas Inventadas?');
    assert.deepEqual(cuerpo.memoria, []);
    assert.match(cuerpo.persona, /^[0-9a-f]{32}$/);
    assert.equal(validarPedido(cuerpo).ok, true);

    responder(respuestaHttp(200, { success: true, data: respuesta({ cupo: { quedan: 2, limite: 10, vuelve_a: '11:00', aviso: 'Te quedan 2 preguntas en esta hora.' } }) }));
    await primero;
    assert.equal(ui.enviar.disabled, false, 'se habilita con la respuesta');
    assert.ok(tarjeta.innerHTML.includes('La directora general de Plazas Inventadas es Fulana Inventada'));
    assert.ok(!tarjeta.classList.contains('dt-cargando'));
    assert.equal(turno.dataset.turno, '0');
    assert.equal(ui.cupo.innerHTML, 'Te quedan 2 preguntas en esta hora.');
    assert.equal(ui.cupo.hidden, false);
    assert.equal(ui.puntos.innerHTML.split('dt-lleno').length - 1, 1, 'un puntito lleno');

    // La pregunta que quedó en el campo sale ahora, con la anterior en la memoria y la misma persona
    await Promise.all([contexto.datitoAlEnviar(NADA), Promise.resolve().then(() => responder(respuestaHttp(200, { success: true, data: respuesta() })))]);
    assert.equal(pedidos.length, 2);
    const segundo = JSON.parse(pedidos[1].opciones.body);
    assert.equal(segundo.pregunta, '¿Y la de Parques?');
    assert.equal(segundo.persona, cuerpo.persona);
    assert.deepEqual(segundo.memoria, [{
      pregunta: '¿Quién es la directora general de Plazas Inventadas?',
      respuesta: 'La directora general de Plazas Inventadas es Fulana Inventada («Subr.»).',
      dataset_id: 7
    }]);
  });

  it('una pregunta vacía no sale; una de más de 300 caracteres tampoco, y se avisa con el texto del servidor', async () => {
    let pedidos = 0;
    const contexto = cargar({ documento: documentoFalso(), fetch: () => { pedidos++; return new Promise(() => {}); } });
    const ui = conPanel(contexto);
    ui.largo.hidden = true;
    ui.entrada.value = '   ';
    await contexto.datitoAlEnviar(NADA);
    ui.entrada.value = '😀'.repeat(301);
    await contexto.datitoAlEnviar(NADA);
    assert.equal(pedidos, 0);
    assert.equal(ui.largo.hidden, false);
    assert.equal(ui.largo.textContent, MENSAJES_DEL_PEDIDO.pregunta);
    assert.equal(ui.entrada.value, '😀'.repeat(301), 'queda en el campo para acortarla');
    assert.equal(ui.enviar.disabled, false);
    // 300 emojis son 300 caracteres (no 600): sale
    ui.entrada.value = '😀'.repeat(300);
    contexto.datitoAlEnviar(NADA);
    assert.equal(pedidos, 1);
    assert.equal(ui.largo.hidden, true);
  });

  it('con alcance (el detalle), manda el dataset_id; un 429 de cupo muestra el texto del servidor y traba el campo (Ruling 63)', async () => {
    const cuerpos = [];
    const contexto = cargar({
      documento: documentoFalso(),
      fetch: async (url, opciones) => {
        cuerpos.push(JSON.parse(opciones.body));
        return respuestaHttp(429, { success: false, codigo: 'cupo_persona', vuelve_a: '11:00', error: MALO });
      }
    });
    const ui = conPanel(contexto);
    delScript(contexto, 'datitoCharla').alcance = { id: 7, titulo: 'Directores generales inventados' };
    delScript(contexto, 'datitoCharla').enDatasets = true;
    ui.cupo.innerHTML = 'Te queda 1 pregunta en esta hora.';
    ui.entrada.value = '¿Quién es la directora?';
    await contexto.datitoAlEnviar(NADA);
    assert.equal(cuerpos[0].dataset_id, 7);
    const tarjeta = ui.hilo.hijos[0].hijos[2];
    assert.ok(tarjeta.innerHTML.includes(`<p class="dt-texto">${MALO_ESCAPADO}</p>`));
    assert.ok(tarjeta.innerHTML.includes('data-dt="al-buscador"'), 'en Datasets, «Ir al buscador»');
    assert.ok(!tarjeta.innerHTML.includes('dt-sirvio'));
    assert.equal(ui.enviar.disabled, true, 'el botón queda trabado');
    assert.equal(ui.entrada.disabled, true, 'el campo queda trabado');
    assert.equal(ui.cupo.hidden, true, 'el aviso anterior del cupo ya no vale');
    // Trabado, no sale nada aunque llegue un envío
    ui.entrada.value = '¿Otra?';
    await contexto.datitoAlEnviar(NADA);
    assert.equal(cuerpos.length, 1);
    // El error no entra en la memoria
    assert.equal(delScript(contexto, 'datitoCharla').turnos.length, 0);
  });

  it('sin respuesta de la API, o con una que no es JSON, el texto de «no disponible»', async () => {
    for (const fetch of [async () => { throw new TypeError('Failed to fetch'); }, async () => ({ ok: false, status: 502, json: async () => { throw new SyntaxError('html'); } })]) {
      const contexto = cargar({ documento: documentoFalso(), fetch });
      const ui = conPanel(contexto);
      ui.entrada.value = '¿Algo?';
      await contexto.datitoAlEnviar(NADA);
      assert.ok(ui.hilo.hijos[0].hijos[2].innerHTML.includes(`<p class="dt-texto">${TEXTOS.no_disponible}</p>`));
      assert.equal(ui.enviar.disabled, false);
    }
  });

  it('el pedido de /preguntar espera a lo sumo 60 s: si vence, «no disponible» y el botón otra vez (Ruling 67)', async () => {
    const SENAL = { soyLaSenal: true };
    const tiempos = [];
    const pedidos = [];
    const contexto = cargar({
      documento: documentoFalso(),
      extra: { AbortSignal: { timeout: (ms) => { tiempos.push(ms); return SENAL; } } },
      fetch: async (url, opciones) => {
        pedidos.push({ url, opciones });
        // Lo que hace fetch cuando vence la señal de AbortSignal.timeout
        throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
      }
    });
    const ui = conPanel(contexto);
    ui.entrada.value = '¿Algo?';
    await contexto.datitoAlEnviar(NADA);
    assert.deepEqual(tiempos, [60000]);
    assert.equal(pedidos[0].url, '/api/datito/preguntar');
    assert.equal(pedidos[0].opciones.signal, SENAL);
    assert.ok(ui.hilo.hijos[0].hijos[2].innerHTML.includes(`<p class="dt-texto">${TEXTOS.no_disponible}</p>`));
    assert.equal(ui.enviar.disabled, false);
    assert.equal(ui.entrada.disabled, false, 'no es el límite: no se traba');
    assert.equal(delScript(contexto, 'datitoCharla').ocupado, false);
  });

  it('cerrar mientras espera: la respuesta que llega después no se dibuja ni entra en la memoria, y se puede preguntar de nuevo', async () => {
    let responder;
    const pedidos = [];
    const contexto = cargar({ documento: documentoFalso(), fetch: (url, opciones) => { pedidos.push(opciones); return new Promise((r) => { responder = r; }); } });
    const ui = conPanel(contexto);
    ui.entrada.value = '¿Algo?';
    const enCurso = contexto.datitoAlEnviar(NADA);
    contexto.datitoAlCerrar();
    assert.equal(ui.enviar.disabled, false);
    assert.equal(ui.hilo.innerHTML, '');
    responder(respuestaHttp(200, { success: true, data: respuesta() }));
    await enCurso;
    assert.equal(delScript(contexto, 'datitoCharla').turnos.length, 0);
    assert.equal(ui.enviar.disabled, false);
  });
});

describe('al cargarse la página', () => {
  const contenedores = () => {
    const llamado = elementoFalso();
    const vacio = elementoFalso();
    llamado.classList.add('hidden');
    vacio.classList.add('hidden');
    return { 'datito-llamado': llamado, 'datito-vacio': vacio };
  };

  it('sin disponible, o con un error al pedir el estado, no dibuja nada', async () => {
    for (const fetch of [
      async () => respuestaHttp(200, { success: true, data: { disponible: false } }),
      async () => respuestaHttp(500, { success: false, error: 'Error al consultar el estado de Datito' }),
      async () => { throw new TypeError('Failed to fetch'); },
      async () => respuestaHttp(200, { success: true, data: { disponible: 'true' } })
    ]) {
      const porId = contenedores();
      const documento = documentoFalso(porId);
      const contexto = cargar({ documento, fetch });
      await contexto.datitoIniciar();
      assert.ok(porId['datito-llamado'].classList.contains('hidden'));
      assert.ok(porId['datito-vacio'].classList.contains('hidden'));
      assert.equal(porId['datito-llamado'].innerHTML, '');
      assert.deepEqual(documento.body.hijos, [], 'ni el panel ni el botón flotante');
    }
  });

  it('disponible: pide el estado con el JWT si hay sesión, y dibuja la tarjeta, la búsqueda vacía, el panel y el botón flotante', async () => {
    const porId = contenedores();
    const documento = documentoFalso(porId);
    const pedidos = [];
    const contexto = cargar({
      documento,
      fetch: async (url, opciones) => { pedidos.push({ url, opciones }); return respuestaHttp(200, { success: true, data: { disponible: true, limites: {} } }); },
      extra: { Auth: { getToken: () => 'jwt-inventado' } }
    });
    await contexto.datitoIniciar();
    assert.equal(pedidos[0].url, '/api/datito/estado');
    assert.equal(pedidos[0].opciones.headers.Authorization, 'Bearer jwt-inventado');
    assert.ok(!pedidos[0].url.includes('jwt'), 'el JWT nunca en la URL');
    assert.ok(!porId['datito-llamado'].classList.contains('hidden'));
    assert.equal(porId['datito-llamado'].innerHTML, datito.htmlDelLlamado());
    assert.ok(!porId['datito-vacio'].classList.contains('hidden'));
    assert.equal(porId['datito-vacio'].innerHTML, datito.htmlDelVacio());
    const [panel, flotante] = documento.body.hijos;
    assert.equal(panel.etiqueta, 'dialog');
    assert.equal(panel.innerHTML, datito.htmlDelPanel());
    assert.equal(panel.atributos['aria-labelledby'], 'dt-panel-titulo');
    assert.equal(flotante.innerHTML, datito.htmlDelFlotante());
  });

  it('sin sesión, sin Authorization', async () => {
    const pedidos = [];
    const contexto = cargar({
      documento: documentoFalso(contenedores()),
      fetch: async (url, opciones) => { pedidos.push(opciones); return respuestaHttp(200, { success: true, data: { disponible: false } }); },
      extra: { Auth: { getToken: () => null } }
    });
    await contexto.datitoIniciar();
    assert.equal(pedidos[0].headers.Authorization, undefined);
  });

  it('en el detalle: el botón va en #datito-detalle solo con un id válido en la dirección', async () => {
    for (const [busqueda, dibuja] of [['?id=7', true], ['?id=0', false], ['?id=abc', false], ['', false], ['?id=7.5', false]]) {
      const boton = elementoFalso();
      boton.classList.add('hidden');
      const documento = documentoFalso({ 'datito-detalle': boton });
      const contexto = cargar({
        documento,
        fetch: async () => respuestaHttp(200, { success: true, data: { disponible: true, limites: {} } }),
        extra: { location: { search: busqueda } }
      });
      await contexto.datitoIniciar();
      assert.equal(!boton.classList.contains('hidden'), dibuja, busqueda);
      if (dibuja) {
        assert.equal(boton.innerHTML, datito.htmlDelBotonDelDetalle());
        assert.equal(delScript(contexto, 'datitoCharla').detalle, 7);
        assert.equal(documento.body.hijos.length, 1, 'el panel, sin el botón flotante');
      }
    }
  });
});

// =====================================================
// Vuelta de corrección 1: el foco al cerrar, «Ir al buscador», Esc desde la página, la tarjeta del límite y el voto
// =====================================================
describe('el panel armado: foco, Esc, el límite y «¿Te sirvió?» (Rulings 50 a 54)', () => {
  // Un tick: lo que el close() del diálogo encoló ya corrió (y las promesas resueltas, también)
  const unaTarea = () => new Promise((listo) => setImmediate(listo));
  const NADA = { preventDefault() {} };
  const escape = (extra = {}) => ({ key: 'Escape', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...extra });
  // Un clic en un botón con data-dt
  const clic = (contexto, boton) => contexto.datitoAlHacerClic({ target: { closest: (selector) => (selector === '[data-dt]' ? boton : null) } });

  // El panel armado por datito.js en un DOM falso (Datasets: con #search), abierto desde un botón de la página
  const armado = ({ fetch, dialogosAbiertos = [] } = {}) => {
    const porId = {};
    const documento = documentoFalso(porId, { dialogosAbiertos });
    porId.search = elementoFalso(documento);
    const contexto = cargar({ documento, fetch });
    contexto.datitoArmarPanel();
    const ui = delScript(contexto, 'datitoUi');
    const charla = delScript(contexto, 'datitoCharla');
    charla.enDatasets = true;
    const abridor = elementoFalso(documento);
    contexto.datitoAbrir({ desde: abridor });
    return { contexto, documento, ui, charla, abridor, buscador: porId.search };
  };

  it('al cerrar, el foco vuelve a quien abrió el panel y la charla se olvida', async () => {
    const { contexto, documento, ui, abridor } = armado();
    assert.equal(ui.panel.open, true);
    assert.equal(ui.panel.modo, 'show', 'sin matchMedia de 768 px o más, igual no es modal');
    assert.equal(documento.activeElement, ui.entrada, 'al abrir, el foco va al campo');
    assert.ok(documento.body.classList.contains('dt-panel-abierto'));
    clic(contexto, { dataset: { dt: 'cerrar' } });
    assert.equal(ui.panel.open, false);
    await unaTarea();
    assert.equal(documento.activeElement, abridor);
    assert.ok(!documento.body.classList.contains('dt-panel-abierto'));
  });

  it('«Ir al buscador» cierra el panel y deja el foco en #search (aunque el close llegue después)', async () => {
    const { contexto, documento, ui, buscador, abridor } = armado();
    clic(contexto, { dataset: { dt: 'al-buscador' } });
    assert.equal(ui.panel.open, false);
    await unaTarea();
    assert.equal(documento.activeElement, buscador);
    assert.notEqual(documento.activeElement, abridor);
  });

  it('Esc cierra el panel también con el foco en la página de atrás; otra tecla, un Esc ya usado u otro modal abierto, no', async () => {
    const { documento, ui, abridor } = armado();
    const [alTeclear] = documento.escuchas.keydown;
    // El foco, en la página
    documento.activeElement = elementoFalso(documento);
    alTeclear({ key: 'Enter', defaultPrevented: false, preventDefault() {} });
    alTeclear(escape({ defaultPrevented: true }));
    assert.equal(ui.panel.open, true);
    const evento = escape();
    alTeclear(evento);
    assert.equal(ui.panel.open, false);
    assert.equal(evento.defaultPrevented, true, 'el Esc es del panel');
    await unaTarea();
    assert.equal(documento.activeElement, abridor);

    // Con otro diálogo modal abierto, su Esc es suyo
    const otro = Object.assign(elementoFalso(), { matches: (selector) => selector === ':modal' });
    const conOtro = armado({ dialogosAbiertos: [otro] });
    conOtro.documento.escuchas.keydown[0](escape());
    assert.equal(conOtro.ui.panel.open, true);
    // El panel mismo, aunque sea el modal (el teléfono), no cuenta como «otro»
    const soloElPanel = armado();
    soloElPanel.documento.querySelectorAll = () => [Object.assign(soloElPanel.ui.panel, { matches: () => true })];
    soloElPanel.documento.escuchas.keydown[0](escape());
    assert.equal(soloElPanel.ui.panel.open, false);
  });

  it('la última pregunta de la hora (quedan 0): después de la respuesta, la tarjeta del límite con el aviso y «Ir al buscador»', async () => {
    const aviso = textoDe('cupo_persona', { limite: 10, hora: '11:00' });
    for (const [enDatasets, conBuscador] of [[true, true], [false, false]]) {
      const { contexto, ui, charla } = armado({
        fetch: async () => respuestaHttp(200, { success: true, data: respuesta({ cupo: { quedan: 0, limite: 10, vuelve_a: '11:00', aviso: `${aviso}${MALO}` } }) })
      });
      charla.enDatasets = enDatasets;
      ui.entrada.value = '¿Quién es la directora?';
      await contexto.datitoAlEnviar(NADA);
      const [turno, limite] = ui.hilo.hijos;
      assert.ok(turno.hijos[2].innerHTML.includes('Fulana Inventada'), 'primero, la respuesta');
      assert.ok(limite, 'después, la tarjeta del límite');
      const [tarjeta] = limite.hijos;
      assert.ok(tarjeta.classList.contains('dt-tarjeta-aviso'));
      assert.ok(tarjeta.innerHTML.includes(`<p class="dt-texto">${aviso}${MALO_ESCAPADO}</p>`));
      assert.equal(tarjeta.innerHTML.includes('data-dt="al-buscador"'), conBuscador);
      assert.equal(ui.cupo.hidden, true, 'el aviso va en la tarjeta, no también en el renglón');
      assert.equal(ui.enviar.disabled, true, 'el botón se traba (Ruling 63)');
      assert.equal(ui.entrada.disabled, true, 'el campo se traba');
      assert.equal(charla.turnos.length, 1, 'la tarjeta del límite no entra en la memoria');
    }
    // Con 2 que quedan, el aviso va en el renglón y no hay tarjeta
    const { contexto, ui } = armado({
      fetch: async () => respuestaHttp(200, { success: true, data: respuesta({ cupo: { quedan: 2, limite: 10, vuelve_a: '11:00', aviso: textoDe('quedan', { n: 2 }) } }) })
    });
    ui.entrada.value = '¿Quién es la directora?';
    await contexto.datitoAlEnviar(NADA);
    assert.equal(ui.hilo.hijos.length, 1);
    assert.equal(ui.cupo.innerHTML, 'Te quedan 2 preguntas en esta hora.');
    assert.equal(ui.cupo.hidden, false);
    assert.equal(ui.entrada.disabled, false, 'con preguntas por delante, no se traba');
    assert.equal(ui.enviar.disabled, false);
  });

  it('trabado por el límite, se destraba con «Empezar de nuevo» o al volver a abrir el panel, sin contar horas (Ruling 63)', async () => {
    const LIMITE = { success: false, codigo: 'cupo_persona', vuelve_a: '11:00', error: textoDe('cupo_persona', { limite: 10, hora: '11:00' }) };
    const { contexto, ui, charla, abridor } = armado({ fetch: async () => respuestaHttp(429, LIMITE) });
    ui.entrada.value = '¿Algo?';
    await contexto.datitoAlEnviar(NADA);
    assert.deepEqual([ui.entrada.disabled, ui.enviar.disabled], [true, true]);
    clic(contexto, { dataset: { dt: 'nuevo' } });
    assert.deepEqual([ui.entrada.disabled, ui.enviar.disabled], [false, false], '«Empezar de nuevo»');
    // Si sigue el límite, el servidor responde con su 429 y se vuelve a trabar
    ui.entrada.value = '¿Algo?';
    await contexto.datitoAlEnviar(NADA);
    assert.deepEqual([ui.entrada.disabled, ui.enviar.disabled], [true, true]);
    clic(contexto, { dataset: { dt: 'cerrar' } });
    await unaTarea();
    contexto.datitoAbrir({ desde: abridor });
    assert.deepEqual([ui.entrada.disabled, ui.enviar.disabled], [false, false], 'al volver a abrir');
    assert.equal(charla.turnos.length, 0);
  });

  it('«Ir al buscador» solo con un 429 de cupo; con el de la barrera, solo su texto, y el renglón del cupo sigue', async () => {
    const BARRERA = 'Demasiados pedidos. Probá de nuevo en un minuto.';
    const casos = [
      [{ success: false, error: BARRERA }, false],
      [{ success: false, codigo: 'cupo_conexion', vuelve_a: '11:00', error: textoDe('cupo_conexion', { hora: '11:00' }) }, true],
      [{ success: false, codigo: 'cupo_sitio', vuelve_a: null, error: textoDe('cupo_sitio') }, true]
    ];
    for (const [cuerpo, deCupo] of casos) {
      const { contexto, ui } = armado({ fetch: async () => respuestaHttp(429, cuerpo) });
      ui.cupo.innerHTML = 'Te queda 1 pregunta en esta hora.';
      ui.cupo.hidden = false;
      ui.entrada.value = '¿Algo?';
      await contexto.datitoAlEnviar(NADA);
      const tarjeta = ui.hilo.hijos[0].hijos[2];
      assert.ok(tarjeta.innerHTML.includes(`<p class="dt-texto">${cuerpo.error}</p>`), cuerpo.error);
      assert.equal(tarjeta.innerHTML.includes('data-dt="al-buscador"'), deCupo, cuerpo.error);
      assert.equal(ui.cupo.hidden, deCupo, 'solo el 429 de cupo deja sin valor el aviso anterior');
      // Solo el límite traba: la barrera de «Demasiados pedidos» deja preguntar de nuevo (Ruling 63)
      assert.equal(ui.entrada.disabled, deCupo, cuerpo.error);
      assert.equal(ui.enviar.disabled, deCupo, cuerpo.error);
    }
  });

  it('«¿Te sirvió?»: manda la marca, la misma pregunta y util, y verificarRespuesta del servidor la acepta', async () => {
    const SECRETO = 'secreto-de-prueba';
    const ESCRITA = '  ¿Quién es la directora general de Plazas Inventadas? Mi DNI es 30.123.456  ';
    // El servidor firma la pregunta que recibió (ya recortada por validarPedido)
    const marca = firmarRespuesta({ ahora: '2026-12-01 10:00:00', datasetId: 7, pregunta: ESCRITA.trim() }, SECRETO);
    for (const [valor, util] of [['si', true], ['no', false]]) {
      const pedidos = [];
      const { contexto, ui } = armado({
        fetch: async (url, opciones) => {
          pedidos.push({ url, cuerpo: JSON.parse(opciones.body) });
          return url.endsWith('/preguntar')
            ? respuestaHttp(200, { success: true, data: respuesta({ respuesta_id: marca }) })
            : respuestaHttp(200, { success: true, data: { contado: true } });
        }
      });
      ui.entrada.value = ESCRITA;
      await contexto.datitoAlEnviar(NADA);
      const turno = ui.hilo.hijos[0];
      const caja = elementoFalso();
      const boton = {
        dataset: { dt: 'sirvio', valor },
        closest: (selector) => ({ '[data-dt]': boton, '.dt-sirvio': caja, '.dt-turno': turno })[selector] ?? null
      };
      await contexto.datitoVotar(boton);
      assert.equal(pedidos[1].url, '/api/datito/sirvio');
      assert.deepEqual(pedidos[1].cuerpo, { respuesta_id: marca, pregunta: ESCRITA.trim(), util });
      const verificada = verificarRespuesta({ marca: pedidos[1].cuerpo.respuesta_id, pregunta: pedidos[1].cuerpo.pregunta, ahora: '2026-12-01 10:30:00', secreto: SECRETO });
      assert.equal(verificada.ok, true);
      assert.equal(verificada.datasetId, 7);
      assert.ok(caja.innerHTML.includes(util ? T.gracias_si : T.gracias_no));
    }
  });
});

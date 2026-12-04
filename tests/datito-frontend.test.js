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
const SPEC_MEJORAS = fs.readFileSync(new URL('../docs/superpowers/specs/2026-12-03-datito-mejoras-entrega-1-design.md', import.meta.url), 'utf8');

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
// Una respuesta como la da POST /api/datito/preguntar (task-7-report, «Final 200 shape»; con `archivo.id` y
// `archivos_del_dataset`, spec 2026-12-03-datito-mejoras-entrega-1, sección 5)
// =====================================================
// Los archivos del dataset de Directores: el 2026, el leído (marcado), y el 2025, los dos con sus gemelos XLSX y CSV
const archivosDeDirectores = () => ([
  { id: 'r1', nombre: 'Directores generales inventados 2026', formatos: ['XLSX', 'CSV'], cargado: '2026-11-13', rotulo: '2026', este: true },
  { id: 'r2', nombre: 'Directores generales inventados 2025', formatos: ['XLSX', 'CSV'], cargado: '2026-02-04', rotulo: '2025', este: false }
]);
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
  archivo: {
    id: 'r1', nombre: 'Directores generales inventados 2026', formato: 'XLSX', cargado: '2026-11-13',
    url: 'https://datos.comodoro.gov.ar/archivos/directores-2026.xlsx'
  },
  archivos_del_dataset: archivosDeDirectores(),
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
  tipo: 'no_esta', texto: TEXTOS.no_esta, redactado_por_ia: false, dataset: null, archivo: null, archivos_del_dataset: [], filas: null,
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
    for (const nombre of ['htmlDeRespuesta', 'htmlDeFilas', 'datitoFuente', 'datitoPieDeTarjeta', 'htmlDeBienvenida', 'textoDelCupo',
      'memoriaParaEnviar', 'cuerpoDelPedido', 'htmlDePregunta', 'datitoBuscarEn']) {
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
    ver_en_el_portal: 'Ver en el portal',
    abrir_el_archivo: 'Abrir el archivo',
    fila_del_archivo: 'Fila del archivo',
    ir_al_buscador: 'Ir al buscador'
  };
  // La tarjeta reordenada (spec 2026-12-03-datito-mejoras-entrega-1, secciones 5 y 7)
  const DE_LA_TARJETA = {
    redactado: 'Redactado con IA',
    fila_del_archivo: 'Fila del archivo',
    filas_del_archivo: 'Filas del archivo',
    abrir_el_archivo: 'Abrir el archivo',
    ver_en_el_portal: 'Ver en el portal'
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
    assert.deepEqual([T.te_sirvio, T.si, T.no], ['¿Te sirvió?', 'Sí', 'No']);
    assert.ok(SPEC.includes('«¿Te sirvió? Sí / No»'));
  });

  it('los de la tarjeta reordenada, tal cual y entre comillas en la spec de las mejoras (secciones 5 y 7)', () => {
    for (const [clave, texto] of Object.entries(DE_LA_TARJETA)) {
      assert.equal(T[clave], texto, clave);
      assert.ok(SPEC_MEJORAS.includes(`«${texto}`), `la spec dice «${texto}»`);
    }
    // El renglón del archivo: «XLSX, cargado en el portal el 13/11/2026»
    assert.equal(T.cargado_el, 'cargado en el portal el');
    assert.ok(SPEC_MEJORAS.includes(`«XLSX, ${T.cargado_el} 13/11/2026»`));
    // Los botones de los otros archivos dicen «Buscar en este» en su nombre accesible, después del rótulo que se ve (WCAG 2.5.3:
    // el nombre empieza con lo que dice el botón), y el turno nuevo lleva «En: <nombre del archivo>» en el globo
    assert.ok(SPEC_MEJORAS.includes('los otros dicen «Buscar en este» en su nombre accesible'));
    assert.equal(T.buscar_en_este_archivo, 'buscar en este archivo');
    assert.ok(T.buscar_en_este_archivo.startsWith('Buscar en este'.toLowerCase()));
    assert.equal(T.este_archivo, 'el archivo de esta respuesta');
    assert.equal(T.en_archivo, 'En:');
    assert.ok(SPEC_MEJORAS.includes(`«${T.en_archivo} <nombre del archivo>»`));
    // Lo que la tarjeta ya no dice (spec, sección 7: la fuente en una pieza)
    for (const clave of ['sale_de', 'archivo_leido', 'archivo_para_bajar', 'cargado_en_el_portal', 'ver_la_ficha', 'buscar_en_este']) {
      assert.equal(T[clave], undefined, clave);
    }
  });

  it('«Cómo usamos tus preguntas»: el texto de la sección 6, con las cuentas, el archivo leído y lo buscado (Ruling 62)', () => {
    assert.equal(T.privacidad, 'Datito responde con Claude, un modelo de inteligencia artificial de la empresa Anthropic. No te pedimos '
      + 'tu nombre y no guardamos tu dirección de conexión: para el límite de preguntas usamos un contador anónimo que se borra a los dos '
      + 'días. Si Datito no encuentra lo que buscás, si le pedís una cuenta o si marcás que no te sirvió, guardamos tu pregunta, el archivo '
      + 'que leyó y lo que buscó en él durante 90 días para saber qué datos faltan en el portal. Antes de guardarla le tapamos los correos y '
      + 'los números largos, como documentos y teléfonos, pero no los nombres ni las direcciones: no los escribas. Anthropic borra las '
      + 'preguntas a los 30 días y no las usa para entrenar sus modelos.');
    // La frase nueva, tal cual la spec de las mejoras (sección 6, decisión del usuario), en lugar de la de antes
    const NUEVA = 'guardamos tu pregunta, el archivo que leyó y lo que buscó en él durante 90 días para saber qué datos faltan en el portal';
    const VIEJA = 'guardamos tu pregunta durante 90 días para saber qué datos faltan en el portal';
    assert.ok(SPEC_MEJORAS.includes(`«…${NUEVA}.»`));
    assert.ok(T.privacidad.includes(NUEVA) && !T.privacidad.includes(VIEJA));
    // La spec de la entrega 1 no nombraba las cuentas, que también se guardan (motivo cuenta): el aviso las suma (decisión del
    // usuario) y el resto sigue tal cual esa spec, con la frase de antes
    const [antes, despues] = T.privacidad.replace(NUEVA, VIEJA).split(', si le pedís una cuenta o si marcás');
    assert.ok(SPEC.includes(`«${antes}, o si marcás${despues}»`));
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
// La tarjeta de una respuesta: la reordenada (spec 2026-12-03-datito-mejoras-entrega-1, sección 7; la variante C de la maqueta)
// =====================================================
const ICONOS = delScript(datito, 'ICONOS_DE_DATITO');
// Un ícono como lo arma datitoSvg
const svg = (trazos, tam) => `<svg aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" width="${tam}" height="${tam}" `
  + `viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${trazos}</svg>`;
// Cuántas veces aparece un texto
const veces = (html, texto) => html.split(texto).length - 1;

// La lectura ocupada (task-7-report): `dataset`, el texto fijo, sin marca, con el archivo que se iba a leer y los del dataset sin
// ninguno marcado
const ocupada = (extra = {}) => respuesta({
  tipo: 'dataset', texto: TEXTOS.archivo_ocupado, redactado_por_ia: false, filas: null, respuesta_id: null,
  archivos_del_dataset: archivosDeDirectores().map(archivo => ({ ...archivo, este: false })),
  ...extra
});

describe('htmlDeRespuesta', () => {
  it('filas: la cabeza sin la píldora, la frase, las filas a la vista, la fuente y, al pie, «Redactado con IA» y «¿Te sirvió?»', () => {
    const html = datito.htmlDeRespuesta(respuesta());
    // 1. El isotipo y «Datito» en una línea, nada más
    assert.ok(html.startsWith(`<div class="dt-tarjeta-cabeza"><span class="dt-firma">${delScript(datito, 'ISOTIPO')}`
      + '<strong>Datito</strong></span></div>'));
    // 2. La frase
    assert.ok(html.includes('<p class="dt-texto">La directora general de Plazas Inventadas es Fulana Inventada («Subr.»).</p>'));
    // 3. Las filas, a la vista y como lista «columna, valor», nunca como tabla
    assert.ok(html.includes(`<div class="dt-filas-abiertas"><p class="dt-mini">${T.fila_del_archivo}</p><dl class="dt-fila">`
      + '<div><dt>nombre</dt><dd>Fulana Inventada</dd></div>'));
    assert.ok(!html.includes('<table') && !html.includes('<details'));
    // 4. La fuente, en una pieza: el título a su ficha, los archivos del dataset, el formato y la fecha del leído, «Abrir el
    // archivo», «Ver en el portal» y la insignia
    assert.ok(html.includes(`<div class="dt-fuente"><p class="dt-fuente-dataset"><span class="dt-dataset-icono">${svg(ICONOS.base, 16)}`
      + '</span><a class="dt-fuente-titulo" href="dataset.html?id=7">Directores generales inventados</a></p>'));
    assert.equal(veces(html, '<button type="button" class="dt-chip"'), 2);
    assert.ok(html.includes(`<p class="dt-fuente-archivo"><span>XLSX, ${T.cargado_el} 13/11/2026</span></p>`));
    assert.ok(html.includes('<p class="dt-fuente-acciones"><a class="dt-enlace" href="https://datos.comodoro.gov.ar/archivos/directores-2026.xlsx" '
      + `target="_blank" rel="noopener noreferrer">${svg(ICONOS.archivo, 15)}${T.abrir_el_archivo}`
      + `<span class="solo-lectores">${T.otra_pestana}</span></a>`));
    assert.ok(html.includes('<a class="dt-enlace" href="https://datos.comodoro.gov.ar/dataset/directores-inventados" target="_blank" '
      + `rel="noopener noreferrer">${svg(ICONOS.afuera, 15)}${T.ver_en_el_portal}<span class="solo-lectores">${T.otra_pestana}</span></a>`
      + '<span class="badge badge-success">Actualizado</span></p></div>'));
    // 5. Al pie, tras una línea fina: «Redactado con IA» a la izquierda y «¿Te sirvió?» a la derecha
    assert.ok(html.endsWith(`<div class="dt-pie-tarjeta"><span class="dt-redactado">${svg(ICONOS.brillo, 13)}${T.redactado}</span>`
      + `${datito.datitoSirvio()}</div>`));
    // El orden de la spec
    const orden = ['dt-tarjeta-cabeza', 'dt-texto', 'dt-filas-abiertas', 'dt-fuente', 'dt-pie-tarjeta'].map(clase => html.indexOf(`class="${clase}"`));
    assert.ok(!orden.includes(-1), String(orden));
    assert.deepEqual(orden, [...orden].sort((a, b) => a - b));
  });

  it('sin «Archivo leído», «Sale de este dataset», «Ver la ficha», el área ni la fecha del dataset: un solo «cargado en el portal»', () => {
    const casos = [respuesta(), respuesta({ archivos_del_dataset: [] }), ocupada(),
      respuesta({ tipo: 'dataset', texto: 'Está en el dataset inventado.', filas: null, archivos_del_dataset: [] })];
    for (const caso of casos) {
      const html = datito.htmlDeRespuesta(caso);
      for (const texto of ['Archivo leído', 'Archivo para bajar', 'Sale de este dataset', 'Ver la ficha', 'Dirección de Pruebas Inventada',
        'Secretaría Inventada', '01/03/2026', 'Redactado con inteligencia artificial', 'dt-ia', 'dt-archivo"']) {
        assert.ok(!html.includes(texto), `${caso.tipo}: ${texto}`);
      }
      assert.equal(veces(html.toLowerCase(), 'cargado en el portal'), 1, caso.tipo);
    }
  });

  it('«Redactado con IA» solo si la frase la escribió el modelo (el true literal); «Sigo con», en la cabeza', () => {
    for (const ia of [false, 'true', 1, null, undefined]) {
      const html = datito.htmlDeRespuesta(respuesta({ redactado_por_ia: ia }));
      assert.ok(!html.includes(T.redactado) && !html.includes('dt-redactado'), String(ia));
      // «¿Te sirvió?» sigue, solo
      assert.ok(html.endsWith(`<div class="dt-pie-tarjeta">${datito.datitoSirvio()}</div>`), String(ia));
    }
    assert.ok(!datito.htmlDeRespuesta(respuesta()).includes(T.sigo_con));
    const sigue = datito.htmlDeRespuesta(respuesta({ sigue_con: 'Directores generales inventados' }));
    assert.ok(sigue.includes(`${T.sigo_con} Directores generales inventados</span></div>`));
    assert.ok(sigue.indexOf('dt-sigue') < sigue.indexOf('dt-texto'), 'en la cabeza');
  });

  it('la lectura ocupada: sin «¿Te sirvió?» ni pie; los archivos sin marcar, todos con «Buscar en este», y el archivo con su nombre', () => {
    const html = datito.htmlDeRespuesta(ocupada());
    assert.ok(html.includes(`<p class="dt-texto">${TEXTOS.archivo_ocupado}</p>`));
    assert.ok(!html.includes('dt-sirvio') && !html.includes('dt-pie-tarjeta'));
    assert.equal(veces(html, 'aria-pressed="false" data-dt="buscar-en"'), 2);
    assert.ok(!html.includes('aria-pressed="true"'));
    assert.ok(html.includes('data-recurso="r1"') && html.includes('data-recurso="r2"'));
    // Ningún botón dice cuál es: el renglón del archivo lo nombra
    assert.ok(html.includes(`<p class="dt-fuente-archivo">${svg(ICONOS.archivo, 15)}<span><strong>Directores generales inventados 2026</strong> `
      + `(XLSX), ${T.cargado_el} 13/11/2026</span></p>`));
    assert.ok(html.includes(T.abrir_el_archivo) && html.includes(T.ver_en_el_portal));
  });

  it('un archivo que no se pudo abrir (dataset, con ese marcado): el marcado, «Abrir el archivo» y «¿Te sirvió?», sin «Redactado con IA»', () => {
    const html = datito.htmlDeRespuesta(respuesta({
      tipo: 'dataset', redactado_por_ia: false, filas: null,
      texto: textoDe('archivo_no_legible', { nombre: 'Directores generales inventados 2026' })
    }));
    assert.ok(html.includes('aria-pressed="true"'));
    assert.ok(html.includes(`<p class="dt-fuente-archivo"><span>XLSX, ${T.cargado_el} 13/11/2026</span></p>`));
    assert.ok(html.includes(T.abrir_el_archivo));
    assert.ok(!html.includes('dt-filas'));
    assert.ok(html.endsWith(`<div class="dt-pie-tarjeta">${datito.datitoSirvio()}</div>`));
  });

  it('no_esta en «Buscar en este»: la frase, la fuente con ese archivo marcado y «¿Te sirvió?», sin parecidos ni «Pedir que se publique»', () => {
    const html = datito.htmlDeRespuesta(respuesta({
      tipo: 'no_esta', texto: TEXTOS.no_esta_archivo, redactado_por_ia: false, filas: null,
      archivo: { ...respuesta().archivo, id: 'r2', nombre: 'Directores generales inventados 2025', cargado: '2026-02-04' },
      archivos_del_dataset: archivosDeDirectores().map(archivo => ({ ...archivo, este: archivo.id === 'r2' }))
    }));
    assert.ok(html.includes(`<p class="dt-texto">${TEXTOS.no_esta_archivo}</p>`));
    assert.ok(html.includes(`<span>XLSX, ${T.cargado_el} 04/02/2026</span>`));
    assert.ok(html.includes('aria-pressed="false" data-dt="buscar-en" data-recurso="r1"'));
    assert.ok(!html.includes('data-recurso="r2"'));
    assert.ok(!html.includes('dt-parecidos') && !html.includes('contacto.html'));
    assert.ok(html.includes('dt-sirvio'));
  });

  it('dataset con redacción o cuenta (archivos_del_dataset vacío): sin botones, y el archivo con su nombre y formato', () => {
    for (const tipo of ['dataset', 'cuenta']) {
      const html = datito.htmlDeRespuesta(respuesta({ tipo, texto: 'Está en el dataset inventado.', filas: null, archivos_del_dataset: [] }));
      assert.ok(!html.includes('dt-chip'), tipo);
      assert.ok(html.includes(`<p class="dt-fuente-archivo">${svg(ICONOS.archivo, 15)}<span><strong>Directores generales inventados 2026`
        + `</strong> (XLSX), ${T.cargado_el} 13/11/2026</span></p>`), tipo);
      assert.ok(html.includes(T.abrir_el_archivo), tipo);
    }
  });

  it('dataset sin legibles (archivo null): la fuente sin botones ni el renglón del archivo', () => {
    const html = datito.htmlDeRespuesta(respuesta({
      tipo: 'dataset', archivo: null, archivos_del_dataset: [], filas: null, texto: TEXTOS.sin_archivo, redactado_por_ia: false
    }));
    assert.ok(html.includes('<div class="dt-fuente">'));
    assert.ok(!html.includes('dt-chip') && !html.includes('dt-fuente-archivo') && !html.includes(T.abrir_el_archivo));
    assert.ok(html.includes(T.ver_en_el_portal) && html.includes('class="badge'));
  });

  it('el estado, con la insignia y la etiqueta pública de hoy (Utils.getEstadoClase y getEstadoTexto)', () => {
    const Utils = delScript(datito, 'Utils');
    for (const estado of ['actualizado', 'proximo', 'atrasado', 'sin-respuesta', 'sin-fecha', 'eventual']) {
      const html = datito.htmlDeRespuesta(respuesta({ dataset: { ...respuesta().dataset, estado } }));
      assert.ok(html.includes(`<span class="badge ${Utils.getEstadoClase(estado)}">${Utils.getEstadoTexto(estado)}</span>`), estado);
    }
    // Sin estado, sin insignia
    assert.ok(!datito.htmlDeRespuesta(respuesta({ dataset: { ...respuesta().dataset, estado: null } })).includes('class="badge'));
  });

  it('las fechas se cortan como texto: un TIMESTAMP de las 22 en UTC no cambia de día, y una fecha que no existe no sale', () => {
    const tarde = datito.htmlDeRespuesta(respuesta({ archivo: { ...respuesta().archivo, cargado: '2026-11-13T23:30:00.000Z' } }));
    assert.ok(tarde.includes(`<span>XLSX, ${T.cargado_el} 13/11/2026</span>`));
    const sinFecha = datito.htmlDeRespuesta(respuesta({ archivo: { ...respuesta().archivo, cargado: '2026-02-30' } }));
    assert.ok(!sinFecha.includes('30/02/2026'));
    assert.ok(sinFecha.includes('<p class="dt-fuente-archivo"><span>XLSX</span></p>'));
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
    assert.ok(!html.includes('dt-fuente') && !html.includes('dt-chip') && !html.includes(T.redactado));
    // Los parecidos y «¿Querés que se publique?» van antes del pie
    assert.ok(html.indexOf('dt-parecidos') < html.indexOf('dt-publicar') && html.indexOf('dt-publicar') < html.indexOf('dt-pie-tarjeta'));
    assert.ok(html.endsWith(`<div class="dt-pie-tarjeta">${datito.datitoSirvio()}</div>`));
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
    assert.ok(html.indexOf('dt-soltar') < html.indexOf('dt-pie-tarjeta'));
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

  it('fuera_de_tema (respuesta_id null): la frase sola, sin «¿Te sirvió?» ni pie', () => {
    const html = datito.htmlDeRespuesta(respuesta({
      tipo: 'fuera_de_tema', texto: TEXTOS.fuera_de_tema, redactado_por_ia: false, dataset: null, archivo: null, archivos_del_dataset: [],
      filas: null, respuesta_id: null
    }));
    assert.ok(html.endsWith(`<p class="dt-texto">${TEXTOS.fuera_de_tema}</p>`));
    for (const clase of ['dt-sirvio', 'dt-pie-tarjeta', 'dt-fuente', 'dt-chip', 'dt-filas', 'dt-parecidos', 'dt-publicar']) {
      assert.ok(!html.includes(clase), clase);
    }
  });

  it('escapa todo texto del servidor, también en los atributos (data-recurso, aria-label y title)', () => {
    const html = datito.htmlDeRespuesta({
      tipo: 'filas',
      texto: MALO,
      redactado_por_ia: true,
      sigue_con: MALO,
      dataset: { id: 7, titulo: MALO, area: MALO, estado: MALO, ultima_actualizacion: '2026-03-01', url_portal: `https://x.test/${MALO}`, url_ficha: 'dataset.html?id=7' },
      archivo: { id: MALO, nombre: MALO, formato: MALO, cargado: '2026-03-02', url: `https://x.test/a"b` },
      archivos_del_dataset: [
        { id: MALO, nombre: MALO, formatos: [MALO], cargado: '2026-03-02', rotulo: MALO, este: true },
        { id: MALO, nombre: MALO, formatos: [MALO, 'CSV'], cargado: '2026-03-01', rotulo: MALO, este: false }
      ],
      filas: { columnas: [MALO], filas: [[MALO]] },
      parecidos: [{ id: 3, titulo: MALO, area: MALO, url_portal: 'https://x.test/p', url_ficha: 'dataset.html?id=3' }],
      textos: { publicar: MALO, parecidos: MALO, soltar: MALO },
      cupo: { quedan: 1, limite: 10, vuelve_a: '11:00', aviso: MALO },
      respuesta_id: MALO
    });
    assert.ok(!html.includes('<img'), 'ninguna etiqueta del servidor');
    assert.ok(!html.includes('onerror="'), 'ningún atributo del servidor');
    const E = MALO_ESCAPADO;
    // El rótulo de cada botón, el id en data-recurso y el rótulo, el nombre y los formatos en aria-label y title
    assert.equal(veces(html, `<span>${E}</span></button>`), 2);
    assert.ok(html.includes(`data-recurso="${E}"`));
    assert.ok(html.includes(`aria-label="${E}, ${T.buscar_en_este_archivo}: ${E} (${E} y CSV)" `
      + `title="${E}, ${T.buscar_en_este_archivo}: ${E} (${E} y CSV)"`));
    assert.ok(html.includes(`aria-label="${E}, ${T.este_archivo}: ${E} (${E})" title="${E}, ${T.este_archivo}: ${E} (${E})"`));
    // El formato del archivo, el título, la columna y la celda, la frase, «Sigo con», la insignia y los textos
    assert.ok(html.includes(`<span>${E}, ${T.cargado_el} 02/03/2026</span>`));
    assert.ok(html.includes(`<a class="dt-fuente-titulo" href="dataset.html?id=7">${E}</a>`));
    assert.ok(html.includes(`<div><dt>${E}</dt><dd>${E}</dd></div>`));
    assert.ok(html.includes(`<p class="dt-texto">${E}</p>`) && html.includes(`${T.sigo_con} ${E}</span>`));
    assert.ok(html.split(E).length - 1 >= 20);
    assert.ok(html.includes('href="https://x.test/a&quot;b"'));
    // La marca no se dibuja
    assert.ok(!html.includes('respuesta_id') && !html.includes('carga.firma'));
  });

  it('un número va como texto: una celda 0 dice 0', () => {
    assert.ok(datito.htmlDeFilas({ columnas: ['cantidad'], filas: [[0]] }).includes('<div><dt>cantidad</dt><dd>0</dd></div>'));
  });
});

// =====================================================
// La fuente: el dataset, sus archivos y el archivo de la respuesta (spec 2026-12-03-datito-mejoras-entrega-1, secciones 5 y 7)
// =====================================================
describe('datitoFuente', () => {
  const fuente = (extra = {}) => datito.datitoFuente({
    dataset: respuesta().dataset, archivo: respuesta().archivo, archivos: archivosDeDirectores(), ...extra
  });

  it('Directores (dos renglones): el marcado con aria-pressed="true", el tilde y sin acción; el otro, «Buscar en este» con su recurso', () => {
    const html = fuente();
    // El nombre accesible empieza con el rótulo que se ve (WCAG 2.5.3) y sigue con qué hace y el nombre entero con los formatos
    assert.ok(html.includes(`<div class="dt-chips" role="group" aria-label="${T.archivos_del_dataset}">`
      + '<button type="button" class="dt-chip" aria-pressed="true" aria-label="2026, el archivo de esta respuesta: Directores generales '
      + 'inventados 2026 (XLSX y CSV)" title="2026, el archivo de esta respuesta: Directores generales inventados 2026 (XLSX y CSV)">'
      + `${svg(ICONOS.tilde, 15)}<span>2026</span></button>`
      + '<button type="button" class="dt-chip" aria-pressed="false" data-dt="buscar-en" data-recurso="r2" '
      + 'aria-label="2025, buscar en este archivo: Directores generales inventados 2025 (XLSX y CSV)" '
      + `title="2025, buscar en este archivo: Directores generales inventados 2025 (XLSX y CSV)">${svg(ICONOS.lupa, 15)}<span>2025</span></button></div>`));
    // El marcado no hace nada: sin data-dt ni data-recurso
    const marcado = html.slice(html.indexOf('aria-pressed="true"'), html.indexOf('</button>'));
    assert.ok(!marcado.includes('data-dt') && !marcado.includes('data-recurso'));
    assert.equal(veces(html, 'data-dt="buscar-en"'), 1);
    // Los botones, entre el título y el renglón del archivo
    assert.ok(html.indexOf('dt-fuente-titulo') < html.indexOf('dt-chips') && html.indexOf('dt-chips') < html.indexOf('dt-fuente-archivo'));
  });

  it('un solo renglón (archivos vacío), ninguno válido o algo que no es una lista: sin botones', () => {
    for (const archivos of [[], [archivosDeDirectores()[0]], null, undefined, 'r1', [null, 'r2'], [{ rotulo: '2026' }, { rotulo: '2025' }]]) {
      const html = fuente({ archivos });
      assert.ok(!html.includes('dt-chip'), JSON.stringify(archivos));
      assert.ok(html.includes('<strong>Directores generales inventados 2026</strong> (XLSX)'), JSON.stringify(archivos));
    }
  });

  it('los formatos en el nombre accesible: uno solo, tres, o ninguno (sin paréntesis); sin rótulo, el nombre', () => {
    const archivos = [
      { id: 'a1', nombre: 'Uno inventado', formatos: ['XLSX'], cargado: '2026-01-01', rotulo: '2026', este: true },
      { id: 'a2', nombre: 'Dos inventado', formatos: ['XLSX', 'CSV', 'ODS'], cargado: '2026-01-01', rotulo: '2025', este: false },
      { id: 'a3', nombre: 'Tres inventado', formatos: [], cargado: '2026-01-01', rotulo: '', este: false }
    ];
    const html = fuente({ archivos });
    assert.ok(html.includes('aria-label="2026, el archivo de esta respuesta: Uno inventado (XLSX)"'));
    assert.ok(html.includes('aria-label="2025, buscar en este archivo: Dos inventado (XLSX, CSV y ODS)"'));
    // Sin rótulo, el botón dice el nombre, y el nombre accesible empieza igual
    assert.ok(html.includes('aria-label="Tres inventado, buscar en este archivo: Tres inventado"'));
    assert.ok(html.includes('<span>Tres inventado</span></button>'));
    // En todos, el nombre accesible empieza con lo que dice el botón
    const botones = [...html.matchAll(/<button type="button" class="dt-chip"[^>]*aria-label="([^"]*)"[^>]*><svg[^]*?<\/svg><span>([^<]*)<\/span><\/button>/g)];
    assert.equal(botones.length, 3);
    for (const [, etiqueta, rotulo] of botones) assert.ok(etiqueta.startsWith(`${rotulo}, `), etiqueta);
  });

  it('el renglón del archivo: con uno marcado, el formato y la fecha; sin formato o sin fecha, lo que haya; sin los dos, nada', () => {
    const archivo = respuesta().archivo;
    assert.ok(fuente({ archivo: { ...archivo, formato: '' } }).includes(`<p class="dt-fuente-archivo"><span>Cargado en el portal el 13/11/2026</span></p>`));
    assert.ok(fuente({ archivo: { ...archivo, cargado: null } }).includes('<p class="dt-fuente-archivo"><span>XLSX</span></p>'));
    assert.ok(!fuente({ archivo: { ...archivo, formato: null, cargado: null } }).includes('dt-fuente-archivo'));
    // Sin marcado y sin nombre: el formato
    assert.ok(fuente({ archivos: [], archivo: { ...archivo, nombre: '' } })
      .includes(`<p class="dt-fuente-archivo">${svg(ICONOS.archivo, 15)}<span><strong>XLSX</strong>, ${T.cargado_el} 13/11/2026</span></p>`));
  });

  it('sin dataset, nada', () => {
    for (const dataset of [null, undefined, 'Directores']) assert.equal(datito.datitoFuente({ dataset, archivo: respuesta().archivo, archivos: [] }), '');
    assert.equal(datito.datitoFuente(), '');
  });
});

describe('datitoPieDeTarjeta', () => {
  it('«Redactado con IA» solo con el true literal y «¿Te sirvió?» solo con la marca; sin ninguno de los dos, nada', () => {
    const redactado = `<span class="dt-redactado">${svg(ICONOS.brillo, 13)}${T.redactado}</span>`;
    assert.equal(datito.datitoPieDeTarjeta({ ia: true, conVoto: true }), `<div class="dt-pie-tarjeta">${redactado}${datito.datitoSirvio()}</div>`);
    assert.equal(datito.datitoPieDeTarjeta({ ia: true, conVoto: false }), `<div class="dt-pie-tarjeta">${redactado}</div>`);
    assert.equal(datito.datitoPieDeTarjeta({ ia: false, conVoto: true }), `<div class="dt-pie-tarjeta">${datito.datitoSirvio()}</div>`);
    for (const pie of [{ ia: false, conVoto: false }, { ia: 'true', conVoto: 0 }, {}, undefined]) {
      assert.equal(datito.datitoPieDeTarjeta(pie), '', JSON.stringify(pie));
    }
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

  it('el título del dataset va a su ficha solo con dataset.html?id=N, relativo y exacto; si no, el título sin enlace', () => {
    for (const url of MALAS_FICHAS) {
      const html = datito.htmlDeRespuesta(respuesta({ dataset: { ...respuesta().dataset, url_ficha: url } }));
      assert.ok(html.includes('<span class="dt-fuente-titulo">Directores generales inventados</span>'), String(url));
      assert.ok(!html.includes('<a class="dt-fuente-titulo"'), String(url));
    }
    assert.ok(datito.htmlDeRespuesta(respuesta({ dataset: { ...respuesta().dataset, url_ficha: 'dataset.html?id=1234' } }))
      .includes('<a class="dt-fuente-titulo" href="dataset.html?id=1234">Directores generales inventados</a>'));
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
// Las filas: a la vista, como lista «columna, valor» (spec 2026-12-03-datito-mejoras-entrega-1, sección 7)
// =====================================================
describe('htmlDeFilas', () => {
  it('una fila: abierta, como lista «columna, valor» bajo «Fila del archivo», sin tabla', () => {
    assert.equal(datito.htmlDeFilas({ columnas: ['nombre', 'cargo'], filas: [['Fulana Inventada', 'Directora General']] }),
      '<div class="dt-filas-abiertas"><p class="dt-mini">Fila del archivo</p><dl class="dt-fila">'
      + '<div><dt>nombre</dt><dd>Fulana Inventada</dd></div><div><dt>cargo</dt><dd>Directora General</dd></div></dl></div>');
  });

  it('de 2 a 3 filas: abiertas, una lista por fila, bajo «Filas del archivo»', () => {
    for (const cuantas of [2, 3]) {
      const html = datito.htmlDeFilas({ columnas: ['a'], filas: Array.from({ length: cuantas }, (_, i) => [String(i + 1)]) });
      assert.ok(html.startsWith(`<div class="dt-filas-abiertas"><p class="dt-mini">${T.filas_del_archivo}</p><dl class="dt-fila">`));
      assert.equal(veces(html, '<dl class="dt-fila">'), cuantas);
      assert.ok(!html.includes('<details') && !html.includes('<table'));
    }
  });

  it('más de 3: plegadas en un desplegable cerrado «Filas del archivo (N)»', () => {
    const fila = (valor) => `<dl class="dt-fila"><div><dt>a</dt><dd>${valor}</dd></div></dl>`;
    assert.equal(datito.htmlDeFilas({ columnas: ['a'], filas: [['1'], ['2'], ['3'], ['4']] }),
      `<details class="dt-filas"><summary>${svg(ICONOS.archivo, 16)}<span>${T.filas_del_archivo} (4)</span>${svg(ICONOS.abajo, 16)}</summary>`
      + `<div class="dt-filas-adentro">${['1', '2', '3', '4'].map(fila).join('')}</div></details>`);
    assert.ok(datito.htmlDeFilas({ columnas: ['a'], filas: Array.from({ length: 10 }, () => ['x']) }).includes(`${T.filas_del_archivo} (10)`));
  });

  it('una celda vacía no se lista (null, undefined, "" o solo espacios); el 0 sí; la que falta o las de más, tampoco', () => {
    assert.equal(datito.htmlDeFilas({ columnas: ['a', 'b', 'c', 'd', 'e', 'f'], filas: [['', '  ', null, undefined, 0, '  Fulana  ', 'de más']] }),
      `<div class="dt-filas-abiertas"><p class="dt-mini">${T.fila_del_archivo}</p><dl class="dt-fila">`
      + '<div><dt>e</dt><dd>0</dd></div><div><dt>f</dt><dd>Fulana</dd></div></dl></div>');
    const corta = datito.htmlDeFilas({ columnas: ['a', 'b'], filas: [['1']] });
    assert.ok(corta.includes('<dl class="dt-fila"><div><dt>a</dt><dd>1</dd></div></dl>'));
    assert.ok(!corta.includes('<dt>b</dt>'));
  });

  it('una fila sin ninguna celda con valor no se muestra ni se cuenta', () => {
    const html = datito.htmlDeFilas({ columnas: ['a'], filas: [['1'], [' '], ['2'], [null], ['3']] });
    assert.ok(html.startsWith(`<div class="dt-filas-abiertas"><p class="dt-mini">${T.filas_del_archivo}</p>`));
    assert.equal(veces(html, '<dl class="dt-fila">'), 3);
    assert.ok(!html.includes('<dl class="dt-fila"></dl>'));
  });

  it('sin filas, nada', () => {
    for (const valor of [null, undefined, {}, { columnas: ['a'], filas: [] }, { columnas: [], filas: [['1']] }, { columnas: 'a', filas: 'b' },
      { columnas: ['a'], filas: [['  '], [null]] }, { columnas: ['a'], filas: ['1', 2] }]) {
      assert.equal(datito.htmlDeFilas(valor), '', JSON.stringify(valor));
    }
  });
});

// =====================================================
// La bienvenida, el cupo y la memoria
// =====================================================
describe('htmlDeBienvenida', () => {
  it('«Hola, soy Datito», qué hace y dos renglones de lo que puede decir, sin preguntas armadas', () => {
    const html = datito.htmlDeBienvenida({ alcance: null });
    assert.ok(html.includes(`<h3>${T.hola}</h3>`));
    assert.ok(html.includes(`<p>${T.que_hago}</p>`));
    assert.equal(html.split('<li>').length - 1, 2);
    for (const renglon of [T.puedo_dataset, T.puedo_filas]) assert.ok(html.includes(`<span>${renglon}</span>`), renglon);
    assert.ok(!html.includes('<button') && !html.includes('data-dt'), 'no son botones');
    assert.ok(!html.includes('?</'), 'ninguna pregunta armada');
    assert.match(T.puedo_filas, /nombres, lugares, fechas/);
  });

  it('no promete cuentas: ningún texto del panel las anuncia', () => {
    assert.ok(!Object.hasOwn(T, 'puedo_cuentas'));
    for (const alcance of [null, { id: 7, titulo: 'Directores generales inventados' }]) {
      assert.doesNotMatch(datito.htmlDeBienvenida({ alcance }), /cuentas|pronto/i);
    }
    for (const [clave, texto] of Object.entries(T)) assert.doesNotMatch(String(texto), /pronto|cuentas \(/i, clave);
  });

  it('en el detalle: «Preguntame sobre este dataset»', () => {
    const html = datito.htmlDeBienvenida({ alcance: { id: 7, titulo: 'Directores generales inventados' } });
    assert.ok(html.includes(`<h3>${T.hola_detalle}</h3>`));
    assert.ok(html.includes(`<span>${T.puedo_dataset_detalle}</span>`));
    assert.ok(!html.includes(T.hola + '<') && !html.includes('<button'));
    assert.equal(datito.htmlDeBienvenida(), datito.htmlDeBienvenida({ alcance: null }));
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

  it('con 5 turnos, los últimos 3, en orden y solo con pregunta, respuesta, dataset_id y recurso_id', () => {
    assert.deepEqual(plano(datito.memoriaParaEnviar([1, 2, 3, 4, 5].map(n => turno(n, { recurso_id: `r${n}`, archivos: [{ id: `r${n}` }] })))), [
      { pregunta: 'Pregunta 3', respuesta: 'Respuesta 3', dataset_id: 3, recurso_id: 'r3' },
      { pregunta: 'Pregunta 4', respuesta: 'Respuesta 4', dataset_id: 4, recurso_id: 'r4' },
      { pregunta: 'Pregunta 5', respuesta: 'Respuesta 5', dataset_id: 5, recurso_id: 'r5' }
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
      [{ pregunta: 'Pregunta 1', respuesta: 'Respuesta 1', dataset_id: 1, recurso_id: null }]);
  });

  it('recurso_id: el archivo de esa respuesta, de 1 a 64 caracteres contados con Array.from, como el servidor; si no, null', () => {
    const conRecurso = (recurso) => plano(datito.memoriaParaEnviar([turno(1, { recurso_id: recurso })]))[0].recurso_id;
    const LARGO_64 = '😀'.repeat(64);
    assert.equal(conRecurso('r1'), 'r1');
    assert.equal(conRecurso(LARGO_64), LARGO_64, '64 emojis son 64 caracteres');
    // Vacío, de 65, numérico, o un turno de antes sin el archivo: null (el turno sigue yendo)
    for (const malo of ['', '😀'.repeat(65), 'a'.repeat(65), 5, 0, null, undefined, { id: 'r1' }]) {
      assert.equal(conRecurso(malo), null, JSON.stringify(malo));
    }
    // Paridad con validarPedido: el de 64 pasa y el de 65 rechazaría toda la memoria
    const pedido = (recurso) => validarPedido({
      pregunta: '¿Y en 2025?', memoria: [{ pregunta: 'Pregunta 1', respuesta: 'Respuesta 1', dataset_id: 1, recurso_id: recurso }],
      persona: 'a'.repeat(32)
    });
    assert.equal(pedido(LARGO_64).ok, true);
    assert.equal(pedido(LARGO_64).pedido.memoria[0].recurso_id, LARGO_64);
    assert.equal(pedido(`${LARGO_64}😀`).ok, false);
    assert.equal(pedido('').ok, false);
    assert.equal(pedido(5).ok, false);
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
      assert.equal(Object.hasOwn(cuerpo, 'recurso_id'), false);
    }
  });
});

describe('cuerpoDelPedido con el archivo de «Buscar en este» (spec 2026-12-03-datito-mejoras-entrega-1, sección 5)', () => {
  const persona = 'b'.repeat(32);
  const turnos = [{ pregunta: '¿Quién es la directora?', respuesta: 'Es Fulana Inventada.', dataset_id: 7, recurso_id: 'r1' }];

  it('con archivo: pregunta, memoria, dataset_id, recurso_id y persona, en ese orden; validarPedido lo acepta', () => {
    for (const alcance of [null, { id: 7, titulo: 'Directores generales inventados' }]) {
      const cuerpo = plano(datito.cuerpoDelPedido({
        pregunta: '¿Quién es la directora?', turnos, alcance, persona, archivo: { dataset_id: 7, recurso_id: 'r2' }
      }));
      assert.deepEqual(Object.keys(cuerpo), ['pregunta', 'memoria', 'dataset_id', 'recurso_id', 'persona']);
      assert.deepEqual(cuerpo, {
        pregunta: '¿Quién es la directora?', memoria: [{ ...turnos[0] }], dataset_id: 7, recurso_id: 'r2', persona
      });
      const validado = validarPedido(cuerpo);
      assert.equal(validado.ok, true, JSON.stringify(validado));
      assert.equal(validado.pedido.datasetId, 7);
      assert.equal(validado.pedido.recursoId, 'r2');
    }
  });

  it('el dataset del archivo manda sobre el alcance, solo en ese pedido', () => {
    const cuerpo = plano(datito.cuerpoDelPedido({
      pregunta: '¿Y en 2025?', turnos: [], alcance: { id: 9, titulo: 'Otro inventado' }, persona, archivo: { dataset_id: 7, recurso_id: 'r2' }
    }));
    assert.equal(cuerpo.dataset_id, 7);
    assert.equal(cuerpo.recurso_id, 'r2');
  });

  it('sin archivo, como siempre: con alcance, su dataset_id; sin alcance, ni dataset_id ni recurso_id', () => {
    assert.deepEqual(Object.keys(plano(datito.cuerpoDelPedido({ pregunta: '¿Algo?', turnos, alcance: { id: 7 }, persona }))),
      ['pregunta', 'memoria', 'dataset_id', 'persona']);
    for (const archivo of [null, undefined]) {
      assert.deepEqual(Object.keys(plano(datito.cuerpoDelPedido({ pregunta: '¿Algo?', turnos, persona, archivo }))),
        ['pregunta', 'memoria', 'persona']);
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
    // Los avisos fijos van al pie, después del campo
    assert.ok(html.indexOf('dt-form') < html.indexOf(T.no_datos_personales));
  });

  // El pie compacto (spec 2026-12-03-datito-mejoras-entrega-1, sección 7): la memoria en una línea chica arriba del campo; debajo,
  // «No escribas datos personales.» con «Cómo usamos tus preguntas» y, en otro renglón, «Datito puede equivocarse…». Debajo de
  // 768 px, con el foco en el campo, se pliega solo ese último: el de los datos personales queda a la vista justo cuando se escribe
  it('el pie compacto: la memoria arriba del campo y, debajo, los dos renglones de avisos; solo el segundo se pliega', () => {
    const html = datito.htmlDelPanel();
    const pie = html.slice(html.indexOf('<footer class="dt-panel-pie">'));
    assert.ok(pie.endsWith('</footer>'));
    assert.ok(pie.includes(`<div class="dt-avisos">`
      + `<p><span>${svg(ICONOS.escudo, 13)}${T.no_datos_personales}</span><button type="button" class="dt-link" data-dt="privacidad" `
      + `aria-expanded="false" aria-controls="dt-privacidad">${T.como_usamos}</button></p>`
      + `<p class="dt-se-pliega"><span>${svg(ICONOS.info, 13)}${T.puede_equivocarse}</span></p>`
      + `<div class="dt-privacidad" id="dt-privacidad" hidden><p>${T.privacidad}</p></div></div></footer>`));
    // El orden: la memoria, el cupo, el campo, el aviso del largo, los datos personales con «Cómo usamos…», «Datito puede
    // equivocarse…» y el texto de privacidad
    const orden = ['class="dt-memoria"', 'class="dt-cupo"', 'class="dt-form"', 'class="dt-largo"', T.no_datos_personales, T.como_usamos,
      T.puede_equivocarse, 'class="dt-privacidad"'].map(pieza => pie.indexOf(pieza));
    assert.ok(!orden.includes(-1), String(orden));
    assert.deepEqual(orden, [...orden].sort((a, b) => a - b));
    // «No escribas datos personales.» nunca lleva la clase que se pliega; «Datito puede equivocarse…», sí, y es lo único
    assert.equal(veces(html, 'dt-se-pliega'), 1);
    // El renglón de un aviso: desde el último <p> que abre antes del texto (no un <path> del ícono)
    const renglonDe = (texto) => {
      const hasta = pie.indexOf(texto);
      return pie.slice([...pie.slice(0, hasta).matchAll(/<p[ >]/g)].at(-1).index, hasta);
    };
    assert.ok(renglonDe(T.no_datos_personales).startsWith('<p><span>'), renglonDe(T.no_datos_personales));
    assert.ok(renglonDe(T.puede_equivocarse).startsWith('<p class="dt-se-pliega"><span>'), renglonDe(T.puede_equivocarse));
  });

  it('la hoja: debajo de 768 px, con el foco en el campo, se pliega solo «Datito puede equivocarse…», nunca todos los avisos', () => {
    const hoja = leer('css/datito.css');
    assert.ok(hoja.includes('@media (max-width: 767.98px) {\n    .dt-form:focus-within ~ .dt-avisos .dt-se-pliega {\n        display: none;\n'
      + '    }\n}'));
    // Ninguna otra regla con :focus-within oculta algo: ni los avisos enteros (la maqueta plegaba los dos renglones) ni el primero
    const conFoco = [...hoja.matchAll(/([^{}]*:focus-within[^{}]*)\{([^}]*)\}/g)].filter(([, , cuerpo]) => /display:\s*none/.test(cuerpo));
    assert.deepEqual(conFoco.map(([, selector]) => selector.trim()), ['.dt-form:focus-within ~ .dt-avisos .dt-se-pliega']);
  });

  it('la hoja: «¿Te sirvió?» tiene el piso de los botones (el pie no se achica al votar) y «Sí» y «No» se tocan en 44 px', () => {
    const hoja = leer('css/datito.css');
    const regla = (selector) => hoja.match(new RegExp(`\\n${selector.replace(/[.:]/g, '\\$&')} \\{([^}]*)\\}`))?.[1] ?? '';
    assert.match(regla('.dt-sirvio'), /min-height: 34px;/);
    assert.match(regla('.dt-pie-tarjeta'), /padding-top: 10px;[\s\S]*border-top: 1px solid/);
    // El botón se ve de 34 px (con el borde de 1 px, 32 de relleno) y el ::after suma 6 px arriba y abajo: 44
    assert.match(regla('.dt-voto'), /position: relative;[\s\S]*min-height: 34px;/);
    assert.match(regla('.dt-voto::after'), /content: "";\s*position: absolute;\s*inset: -6px 0;/);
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

  it('la pregunta en su globo y, con «Buscar en este», «En: <nombre del archivo>» adentro, escapado', () => {
    const sola = `<p><span class="solo-lectores">${T.preguntaste}</span>¿Quién es la directora?</p>`;
    assert.equal(datito.htmlDePregunta('¿Quién es la directora?'), sola);
    for (const en of [null, undefined, '', '   ', 7, { nombre: 'x' }]) {
      assert.equal(datito.htmlDePregunta('¿Quién es la directora?', { en }), sola, JSON.stringify(en));
    }
    assert.equal(datito.htmlDePregunta('¿Quién es la directora?', { en: 'Directores generales inventados 2025' }),
      `${sola}<p class="dt-yo-en">${svg(ICONOS.archivo, 13)}<span>${T.en_archivo} <strong>Directores generales inventados 2025</strong>`
      + '</span></p>');
    const malo = datito.htmlDePregunta(MALO, { en: MALO });
    assert.ok(!malo.includes('<img'));
    assert.equal(veces(malo, MALO_ESCAPADO), 2);
    assert.ok(malo.includes(`${T.en_archivo} <strong>${MALO_ESCAPADO}</strong>`));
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
      dataset_id: 7,
      recurso_id: 'r1'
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
// Un tick: lo que el close() del diálogo encoló ya corrió (y las promesas resueltas, también)
const unaTarea = () => new Promise((listo) => setImmediate(listo));
// Un clic en un botón con data-dt
const clic = (contexto, boton) => contexto.datitoAlHacerClic({ target: { closest: (selector) => (selector === '[data-dt]' ? boton : null) } });

// El panel armado por datito.js en un DOM falso, abierto desde un botón de la página: en Datasets (con #search) o, con `detalle`,
// en el detalle de ese dataset (con su título en #dataset-titulo)
const armado = ({ fetch, dialogosAbiertos = [], detalle = null, extra = {} } = {}) => {
  const porId = {};
  const documento = documentoFalso(porId, { dialogosAbiertos });
  porId.search = elementoFalso(documento);
  if (detalle) porId['dataset-titulo'] = Object.assign(elementoFalso(documento), { textContent: detalle.titulo });
  const contexto = cargar({ documento, fetch, extra });
  contexto.datitoArmarPanel();
  const ui = delScript(contexto, 'datitoUi');
  const charla = delScript(contexto, 'datitoCharla');
  charla.enDatasets = !detalle;
  charla.detalle = detalle?.id ?? null;
  const abridor = elementoFalso(documento);
  contexto.datitoAbrir({ desde: abridor });
  return { contexto, documento, ui, charla, abridor, buscador: porId.search };
};

describe('el panel armado: foco, Esc, el límite y «¿Te sirvió?» (Rulings 50 a 54)', () => {
  const NADA = { preventDefault() {} };
  const escape = (extra = {}) => ({ key: 'Escape', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...extra });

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

// =====================================================
// «Buscar en este» (spec 2026-12-03-datito-mejoras-entrega-1, sección 5): tocar otro archivo del dataset agrega un turno con la
// misma pregunta, «En: <nombre del archivo>» en el globo y la respuesta leyendo ese archivo
// =====================================================
// El 404 de un archivo que salió del catálogo entre un turno y otro (MENSAJE_SIN_ARCHIVO de services/datito.js, que no se importa
// acá: carga la base). Su texto, tal cual la spec
const MENSAJE_SIN_ARCHIVO = 'No existe ese archivo en este dataset.';

// Un fetch que anota cada pedido (con su cuerpo leído) y responde, en orden, lo que haya en la fila; con la fila vacía, espera
// hasta que se le responda
const fetchEnFila = () => {
  const pedidos = [];
  const fila = [];
  let pendiente = null;
  const fetch = (url, opciones) => {
    pedidos.push({ url, cuerpo: opciones.body === undefined ? undefined : JSON.parse(opciones.body) });
    if (fila.length > 0) return Promise.resolve(fila.shift());
    return new Promise((resolver) => { pendiente = resolver; });
  };
  return { fetch, pedidos, fila, responder: (valor) => pendiente(valor) };
};

// Los botones de los archivos en la tarjeta de un turno (los arma datitoFuente; el DOM falso no lee HTML): cada uno con su recurso,
// su turno y su tarjeta, y la tarjeta devuelve sus botones de «Buscar en este»
const botonesDeArchivos = (documento, nodo, recursos) => {
  const tarjeta = nodo.hijos.at(-1);
  const botones = recursos.map((recurso) => {
    const boton = Object.assign(elementoFalso(documento), { dataset: { dt: 'buscar-en', recurso } });
    boton.closest = (selector) => ({ '[data-dt]': boton, '.dt-turno': nodo, '.dt-tarjeta': tarjeta })[selector] ?? null;
    return boton;
  });
  tarjeta.querySelectorAll = (selector) => (selector === '[data-dt="buscar-en"]' ? botones : []);
  return botones;
};

// La respuesta leyendo el archivo de 2025, el que pidió la persona: ese marcado y el de 2026 para volver
const delDe2025 = (extra = {}) => respuesta({
  texto: 'En 2025, el director general de Plazas Inventadas es Mengano Inventado.',
  archivo: {
    id: 'r2', nombre: 'Directores generales inventados 2025', formato: 'XLSX', cargado: '2026-02-04',
    url: 'https://datos.comodoro.gov.ar/archivos/directores-2025.xlsx'
  },
  archivos_del_dataset: archivosDeDirectores().map(archivo => ({ ...archivo, este: archivo.id === 'r2' })),
  filas: { columnas: ['nombre', 'cargo'], filas: [['Mengano Inventado', 'Director General']] },
  respuesta_id: 'carga.firma.2025',
  ...extra
});

describe('«Buscar en este»: el turno nuevo, su pedido y la memoria con el archivo', () => {
  const NADA = { preventDefault() {} };
  const PREGUNTA = '¿Quién es la directora general de Plazas Inventadas?';
  const ok = (datos) => respuestaHttp(200, { success: true, data: datos });

  it('el 404 de un archivo que ya no está: el texto de la spec', () => {
    assert.ok(SPEC_MEJORAS.includes(`404 «${MENSAJE_SIN_ARCHIVO}»`));
  });

  it('un solo pedido aunque se toque dos veces: la misma pregunta, el dataset y el archivo; el turno con «En: …»; en Datasets, sin alcance', async () => {
    const red = fetchEnFila();
    red.fila.push(ok(respuesta()));
    const { contexto, documento, ui, charla } = armado({ fetch: red.fetch });
    ui.entrada.value = PREGUNTA;
    await contexto.datitoAlEnviar(NADA);
    const [primero] = ui.hilo.hijos;
    // Dos botones en la tarjeta, para ver que se deshabilitan los dos; el foco, en el que se toca
    const [del2025, otro] = botonesDeArchivos(documento, primero, ['r2', 'r3']);
    documento.activeElement = del2025;

    clic(contexto, del2025);
    clic(contexto, del2025);
    await unaTarea();
    assert.equal(red.pedidos.length, 2, 'la pregunta escrita y un solo «Buscar en este»');
    const { url, cuerpo } = red.pedidos[1];
    assert.equal(url, '/api/datito/preguntar');
    assert.deepEqual(Object.keys(cuerpo), ['pregunta', 'memoria', 'dataset_id', 'recurso_id', 'persona']);
    assert.equal(cuerpo.pregunta, PREGUNTA);
    assert.deepEqual(cuerpo.memoria, [{ pregunta: PREGUNTA, respuesta: respuesta().texto, dataset_id: 7, recurso_id: 'r1' }]);
    assert.deepEqual([cuerpo.dataset_id, cuerpo.recurso_id], [7, 'r2']);
    assert.equal(cuerpo.persona, red.pedidos[0].cuerpo.persona);
    const validado = validarPedido(cuerpo);
    assert.equal(validado.ok, true, JSON.stringify(validado));
    assert.equal(validado.pedido.recursoId, 'r2');

    // Mientras espera: los botones de esa tarjeta y el de enviar, deshabilitados; el foco, que estaba en el botón, va al campo
    assert.deepEqual([del2025.disabled, otro.disabled, ui.enviar.disabled], [true, true, true]);
    assert.equal(documento.activeElement, ui.entrada);
    // El turno nuevo: la misma pregunta con «En: <nombre del archivo>» en el globo, y la espera
    const [, nuevo] = ui.hilo.hijos;
    assert.equal(nuevo.hijos[1].innerHTML, contexto.htmlDePregunta(PREGUNTA, { en: 'Directores generales inventados 2025' }));
    assert.ok(nuevo.hijos[1].innerHTML.includes(`${T.en_archivo} <strong>Directores generales inventados 2025</strong>`));
    assert.ok(nuevo.hijos[2].innerHTML.includes(T.buscando));
    // En Datasets, el dataset va solo en ese pedido: el panel sigue sin alcance
    assert.equal(charla.alcance, null);
    assert.equal(ui.alcance.hidden, true);

    red.responder(ok(delDe2025()));
    await unaTarea();
    assert.deepEqual([del2025.disabled, otro.disabled, ui.enviar.disabled], [false, false, false], 'vuelven con la respuesta');
    assert.ok(nuevo.hijos[2].innerHTML.includes('Mengano Inventado'));
    assert.ok(nuevo.hijos[2].innerHTML.includes('data-dt="buscar-en" data-recurso="r1"'), 'desde la nueva se puede volver al 2026');
    assert.equal(nuevo.dataset.turno, '1');
    assert.equal(charla.turnos.length, 2);
    assert.deepEqual([charla.turnos[1].pregunta, charla.turnos[1].dataset_id, charla.turnos[1].recurso_id], [PREGUNTA, 7, 'r2']);
    assert.equal(ui.puntos.innerHTML.split('dt-lleno').length - 1, 2);

    // La pregunta escrita después: sin dataset ni archivo, con los dos turnos y sus archivos en la memoria
    red.fila.push(ok(respuesta()));
    ui.entrada.value = '¿Y la de Parques Inventados?';
    await contexto.datitoAlEnviar(NADA);
    const tercero = red.pedidos[2].cuerpo;
    assert.deepEqual(Object.keys(tercero), ['pregunta', 'memoria', 'persona']);
    assert.deepEqual(tercero.memoria.map(turno => [turno.pregunta, turno.recurso_id]), [[PREGUNTA, 'r1'], [PREGUNTA, 'r2']]);
  });

  it('un archivo que ya no está (404): el aviso del servidor en el turno nuevo, el hilo sigue y los botones vuelven', async () => {
    const red = fetchEnFila();
    const CUPO = 'Te quedan 5 preguntas en esta hora.';
    red.fila.push(ok(respuesta({ cupo: { quedan: 5, limite: 10, vuelve_a: '11:00', aviso: CUPO } })));
    const { contexto, documento, ui, charla } = armado({ fetch: red.fetch });
    ui.entrada.value = PREGUNTA;
    await contexto.datitoAlEnviar(NADA);
    const [del2025] = botonesDeArchivos(documento, ui.hilo.hijos[0], ['r2']);

    red.fila.push(respuestaHttp(404, { success: false, error: MENSAJE_SIN_ARCHIVO }));
    clic(contexto, del2025);
    await unaTarea();
    const [primero, aviso] = ui.hilo.hijos;
    assert.ok(aviso.hijos[2].classList.contains('dt-tarjeta-aviso'));
    assert.equal(aviso.hijos[2].innerHTML, contexto.htmlDelAviso(MENSAJE_SIN_ARCHIVO));
    assert.ok(primero.hijos[2].innerHTML.includes('Fulana Inventada'), 'la respuesta de antes sigue');
    assert.equal(charla.turnos.length, 1, 'el aviso no entra en la memoria');
    assert.equal(del2025.disabled, false, 'el botón vuelve');
    assert.deepEqual([ui.entrada.disabled, ui.enviar.disabled], [false, false], 'no es el límite');
    assert.equal(ui.cupo.innerHTML, CUPO, 'el renglón del cupo sigue');

    // Se puede volver a tocar
    red.fila.push(ok(delDe2025()));
    clic(contexto, del2025);
    await unaTarea();
    assert.equal(red.pedidos.length, 3);
    assert.equal(charla.turnos.length, 2);
    assert.equal(charla.turnos[1].recurso_id, 'r2');
  });

  it('con el campo trabado por el límite, el clic no manda nada y los archivos se traban con el campo', async () => {
    const LIMITE = textoDe('cupo_persona', { limite: 10, hora: '11:00' });
    const red = fetchEnFila();
    red.fila.push(ok(respuesta({ cupo: { quedan: 0, limite: 10, vuelve_a: '11:00', aviso: LIMITE } })));
    const { contexto, documento, ui, charla } = armado({ fetch: red.fetch });
    ui.entrada.value = PREGUNTA;
    const enviado = contexto.datitoAlEnviar(NADA);
    const [del2025] = botonesDeArchivos(documento, ui.hilo.hijos[0], ['r2']);
    ui.hilo.querySelectorAll = (selector) => (selector === '[data-dt="buscar-en"]' ? [del2025] : []);
    await enviado;
    assert.equal(charla.trabado, true);
    assert.equal(del2025.disabled, true, 'los archivos se traban con el campo');
    clic(contexto, del2025);
    await unaTarea();
    assert.equal(red.pedidos.length, 1);
    assert.equal(ui.hilo.hijos.length, 2, 'la respuesta y la tarjeta del límite, sin turno nuevo');

    // Un 429 del cupo en respuesta a «Buscar en este»: los botones de esa tarjeta no vuelven, con el campo trabado
    const otra = fetchEnFila();
    otra.fila.push(ok(respuesta()), respuestaHttp(429, { success: false, codigo: 'cupo_persona', vuelve_a: '11:00', error: LIMITE }));
    const b = armado({ fetch: otra.fetch });
    b.ui.entrada.value = PREGUNTA;
    await b.contexto.datitoAlEnviar(NADA);
    const [boton] = botonesDeArchivos(b.documento, b.ui.hilo.hijos[0], ['r2']);
    clic(b.contexto, boton);
    await unaTarea();
    assert.equal(otra.pedidos.length, 2);
    assert.ok(b.ui.hilo.hijos[1].hijos[2].innerHTML.includes(LIMITE));
    assert.deepEqual([boton.disabled, b.ui.entrada.disabled, b.ui.enviar.disabled], [true, true, true]);
  });

  it('con otra pregunta en curso, tocar un archivo no manda nada ni deshabilita el botón', async () => {
    const red = fetchEnFila();
    red.fila.push(ok(respuesta()));
    const { contexto, documento, ui } = armado({ fetch: red.fetch });
    ui.entrada.value = PREGUNTA;
    await contexto.datitoAlEnviar(NADA);
    const [del2025] = botonesDeArchivos(documento, ui.hilo.hijos[0], ['r2']);
    ui.entrada.value = '¿Y la de Parques Inventados?';
    contexto.datitoAlEnviar(NADA);
    clic(contexto, del2025);
    await unaTarea();
    assert.equal(red.pedidos.length, 2);
    assert.equal(del2025.disabled, false);
    assert.equal(ui.hilo.hijos.length, 2);
  });

  it('un botón sin turno en la memoria, sin recurso válido o de un turno sin dataset no manda nada', async () => {
    const red = fetchEnFila();
    red.fila.push(ok(respuesta({ tipo: 'fuera_de_tema', texto: TEXTOS.fuera_de_tema, dataset: null, archivo: null, archivos_del_dataset: [], filas: null, respuesta_id: null })));
    const { contexto, documento, ui } = armado({ fetch: red.fetch });
    ui.entrada.value = PREGUNTA;
    await contexto.datitoAlEnviar(NADA);
    const [sinDataset] = botonesDeArchivos(documento, ui.hilo.hijos[0], ['r2']);
    // Un turno que no está en la memoria (un aviso, o uno de antes de «Empezar de nuevo»)
    const suelto = Object.assign(elementoFalso(documento), { hijos: [elementoFalso(documento)] });
    const [sinTurno] = botonesDeArchivos(documento, suelto, ['r2']);
    for (const boton of [sinDataset, sinTurno]) clic(contexto, boton);
    // Con el turno bien, pero el recurso vacío o de más de 64 caracteres
    red.fila.push(ok(respuesta()));
    ui.entrada.value = PREGUNTA;
    await contexto.datitoAlEnviar(NADA);
    for (const recurso of ['', 'a'.repeat(65)]) clic(contexto, botonesDeArchivos(documento, ui.hilo.hijos[1], [recurso])[0]);
    await unaTarea();
    assert.equal(red.pedidos.length, 2, 'solo las dos preguntas escritas');
    assert.equal(ui.hilo.hijos.length, 2);
  });

  it('en Datasets no ofrece «Preguntar de cualquier cosa»; en el detalle, manda el dataset del turno y el alcance sigue', async () => {
    const enEseArchivo = delDe2025({
      tipo: 'no_esta', texto: TEXTOS.no_esta_archivo, redactado_por_ia: false, filas: null,
      // El servidor no lo manda con un archivo pedido por la persona: aunque llegara, en Datasets no sale
      textos: { publicar: null, parecidos: null, soltar: TEXTOS.soltar }
    });
    const red = fetchEnFila();
    red.fila.push(ok(respuesta()), ok(enEseArchivo));
    const { contexto, documento, ui, charla } = armado({ fetch: red.fetch });
    ui.entrada.value = PREGUNTA;
    await contexto.datitoAlEnviar(NADA);
    clic(contexto, botonesDeArchivos(documento, ui.hilo.hijos[0], ['r2'])[0]);
    await unaTarea();
    const tarjeta = ui.hilo.hijos[1].hijos[2].innerHTML;
    assert.ok(tarjeta.includes(TEXTOS.no_esta_archivo));
    assert.ok(!tarjeta.includes('data-dt="soltar"') && !tarjeta.includes(TEXTOS.soltar));
    assert.equal(charla.alcance, null);

    // En el detalle (con alcance), igual: la misma pregunta, el dataset del turno y el archivo; el alcance no cambia
    const detalle = fetchEnFila();
    detalle.fila.push(ok(respuesta()), ok(delDe2025()));
    const d = armado({ fetch: detalle.fetch, detalle: { id: 7, titulo: 'Directores generales inventados' } });
    assert.deepEqual(plano(d.charla.alcance), { id: 7, titulo: 'Directores generales inventados' });
    d.ui.entrada.value = PREGUNTA;
    await d.contexto.datitoAlEnviar(NADA);
    clic(d.contexto, botonesDeArchivos(d.documento, d.ui.hilo.hijos[0], ['r2'])[0]);
    await unaTarea();
    assert.deepEqual(Object.keys(detalle.pedidos[0].cuerpo), ['pregunta', 'memoria', 'dataset_id', 'persona']);
    assert.deepEqual([detalle.pedidos[1].cuerpo.dataset_id, detalle.pedidos[1].cuerpo.recurso_id], [7, 'r2']);
    assert.deepEqual(plano(d.charla.alcance), { id: 7, titulo: 'Directores generales inventados' });
    assert.equal(d.ui.alcance.hidden, false);
  });

  it('el foco: si estaba en el botón, va al campo (en el teléfono, al título, como al abrir); si no, no se mueve', async () => {
    for (const [telefono, destino] of [[false, 'entrada'], [true, 'titulo']]) {
      const red = fetchEnFila();
      red.fila.push(ok(respuesta()), ok(delDe2025()));
      const { contexto, documento, ui } = armado({ fetch: red.fetch, extra: { matchMedia: () => ({ matches: !telefono }) } });
      ui.entrada.value = PREGUNTA;
      await contexto.datitoAlEnviar(NADA);
      const [del2025] = botonesDeArchivos(documento, ui.hilo.hijos[0], ['r2']);
      documento.activeElement = del2025;
      clic(contexto, del2025);
      assert.equal(documento.activeElement, ui[destino], destino);
      await unaTarea();
    }
    // Un toque que no le dio el foco al botón (Safari): el foco queda donde estaba
    const red = fetchEnFila();
    red.fila.push(ok(respuesta()), ok(delDe2025()));
    const { contexto, documento, ui } = armado({ fetch: red.fetch });
    ui.entrada.value = PREGUNTA;
    await contexto.datitoAlEnviar(NADA);
    const [del2025] = botonesDeArchivos(documento, ui.hilo.hijos[0], ['r2']);
    const enLaPagina = elementoFalso(documento);
    documento.activeElement = enLaPagina;
    clic(contexto, del2025);
    assert.equal(documento.activeElement, enLaPagina);
    await unaTarea();
  });
});

// =====================================================
// El pie mientras se escribe (revisión de la Tarea 10, I-1): en el teléfono, con el foco en el campo, «Datito puede equivocarse…»
// está plegado. Si el toque en enviar o en «Cómo usamos tus preguntas» le sacara el foco en el mousedown, el renglón volvería, el pie
// crecería y el control se correría antes del clic, que caería afuera. Por eso su mousedown se previene: el foco queda en el campo
// =====================================================
describe('el pie mientras se escribe: enviar y «Cómo usamos tus preguntas» no le sacan el foco al campo', () => {
  // Un elemento del panel para el mousedown: closest() entiende selectores simples (.clase y [data-dt="…"]), separados por comas
  const elemento = ({ clase = null, dt = null } = {}) => {
    const el = {
      closest: (selector) => (selector.split(',').map(parte => parte.trim())
        .some(parte => (clase !== null && parte === `.${clase}`) || (dt !== null && parte === `[data-dt="${dt}"]`)) ? el : null)
    };
    return el;
  };
  // Un mousedown delegado en el panel; da si se previno
  const apretar = (ui, target) => {
    const evento = { target, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    (ui.panel.escuchas.mousedown ?? []).forEach(fn => fn(evento));
    return evento.defaultPrevented;
  };

  // El formulario contiene el campo y enviar (el DOM falso no tiene contains)
  const conFormulario = (ui) => {
    ui.form.contains = (nodo) => nodo === ui.form || nodo === ui.entrada || nodo === ui.enviar;
    return ui;
  };

  it('con el foco en el campo, el mousedown en enviar o en «Cómo usamos…» se previene; en otro elemento, no', () => {
    const { documento, ui } = armado();
    conFormulario(ui);
    ui.entrada.focus();
    assert.equal(apretar(ui, elemento({ clase: 'dt-enviar' })), true, 'enviar');
    assert.equal(apretar(ui, elemento({ dt: 'privacidad' })), true, '«Cómo usamos tus preguntas»');
    for (const otro of [elemento({ clase: 'dt-entrada' }), elemento({ dt: 'buscar-en' }), elemento({ dt: 'nuevo' }), elemento({ dt: 'cerrar' }),
      elemento({ clase: 'dt-chip' }), elemento(), { closest: undefined }, null]) {
      assert.equal(apretar(ui, otro), false, JSON.stringify(otro));
    }
    assert.equal(documento.activeElement, ui.entrada, 'el foco sigue en el campo');
  });

  it('con el foco en enviar (dentro del formulario, el pie también está plegado), «Cómo usamos…» y enviar también se previenen', () => {
    const { documento, ui } = armado();
    conFormulario(ui);
    ui.enviar.focus();
    assert.equal(apretar(ui, elemento({ dt: 'privacidad' })), true, '«Cómo usamos tus preguntas»');
    assert.equal(apretar(ui, elemento({ clase: 'dt-enviar' })), true, 'enviar');
    assert.equal(apretar(ui, elemento({ dt: 'nuevo' })), false, 'otro elemento, no');
    assert.equal(documento.activeElement, ui.enviar, 'el foco sigue en enviar');
  });

  it('sin el foco en el formulario, nada se previene: no hay renglón plegado que se mueva', () => {
    const { documento, ui } = armado();
    conFormulario(ui);
    documento.activeElement = elementoFalso(documento);
    assert.equal(apretar(ui, elemento({ clase: 'dt-enviar' })), false);
    assert.equal(apretar(ui, elemento({ dt: 'privacidad' })), false);
    documento.activeElement = null;
    assert.equal(apretar(ui, elemento({ dt: 'privacidad' })), false, 'sin foco');
  });
});

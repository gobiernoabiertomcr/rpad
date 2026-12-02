// Pestaña «Fichas de Datito» de Configuración (spec 2026-12-01-datito-fichas-y-cuentas, 2 y 4.1; la dirección B de la maqueta):
// a la izquierda, los archivos legibles del portal con su estado y sus pedidas, con cuatro filtros y un buscador; a la derecha, la
// ficha del archivo elegido, para revisarla («Guardar» la deja sin revisar; «Marcar revisada» hace que el archivo sume). En el
// teléfono, la lista y, al tocar un archivo, la ficha con «Volver a la lista».
// Lo que arma HTML y lo que calcula es puro y va primero; lo que toca el DOM o la API, al final. Al cargarse solo declara
// (tests/datito-fichas-frontend.test.js lo carga en un vm). En configuracion.html va al final, después de datito-config.js: sus
// nombres de nivel superior no se repiten con los de los otros ocho scripts de la página (un let o un const repetido rompe el
// segundo script entero, y una function repetida pisa la otra). Escucha solo dentro de #vista-fichas, con sus propios atributos
// (data-df-*), y los ids que arma empiezan con df-. #fichas-anuncio es la única región viva de la vista.
// El servidor manda (GET /api/datito/fichas, POST /api/datito/fichas/:recurso_id/abrir y PUT /api/datito/fichas/:recurso_id): los
// estados, las cantidades, los motivos, los avisos, los ejemplos y los valores de cada columna se imprimen tal cual, escapados. Las
// copias son los topes y los mensajes de la ficha y el agrupado de las hojas en tablas (atados por paridad con
// services/datitoFichas.js en el test): la pestaña avisa antes de mandar y el servidor valida igual.

// =====================================================
// Las constantes
// =====================================================

// Copia de TOPES_DE_LA_FICHA (services/datitoReglas.js, que también exporta services/datitoFichas.js)
const TOPES_DE_LA_FICHA_DF = Object.freeze({ texto: 120, que_es: 200, aclaracion: 300, reglas: 10 });
// Copia de MENSAJES_DE_LA_FICHA (services/datitoFichas.js), con todas sus claves
const MENSAJES_DE_LA_FICHA_DF = Object.freeze({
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
  texto: `Hasta ${TOPES_DE_LA_FICHA_DF.texto} caracteres.`,
  que_es: `Hasta ${TOPES_DE_LA_FICHA_DF.que_es} caracteres.`,
  aclaracion: `Hasta ${TOPES_DE_LA_FICHA_DF.aclaracion} caracteres.`,
  reglas: `Hasta ${TOPES_DE_LA_FICHA_DF.reglas} reglas por tabla.`,
  fecha_columna: 'La fecha tiene que ser una columna de Fecha o período.',
  fecha_codigo: 'El año y el mes tienen que ser columnas de Código.',
  forma: 'La forma del archivo no tiene un formato válido: volvé a abrir la ficha.',
  formato_falta: 'Para marcarla revisada, elegí el formato de los números.',
  fecha_falta: 'Para marcarla revisada, elegí la fecha o el período: hay columnas que no se suman entre fechas.'
});
// Las opciones de cada lista de la ficha (las claves, en el orden del servidor: TIPOS_DE_COLUMNA, SE_SUMA, FORMATOS, CONDICIONES y
// TIPOS_DE_CUENTA de services/datitoFichas.js, atadas por paridad), con su nombre
const TIPOS_DE_COLUMNA_DF = Object.freeze([
  ['texto', 'Texto'], ['categoria', 'Categoría'], ['numero', 'Número'], ['fecha', 'Fecha o período'], ['codigo', 'Código (no se suma)']
]);
const SE_SUMA_DF = Object.freeze([
  ['si', 'Sí'], ['no_fechas', 'No: es un valor de cada fecha, como el plantel'], ['no_promedio', 'No: es un promedio o un porcentaje']
]);
const FORMATOS_DF = Object.freeze([['punto', '1234.56'], ['coma', '1.234,56']]);
const CONDICIONES_DF = Object.freeze([['es', 'es'], ['no_es', 'no es'], ['contiene', 'contiene'], ['vacia', 'está vacía']]);
const TIPOS_DE_CUENTA_DF = Object.freeze([
  ['filas', 'Las filas', 'Una por cada fila que entra.'],
  ['distintos', 'Los valores distintos de una columna', 'Cuando una fila no es una cosa distinta (los recorridos y las líneas).']
]);
// La fecha o el período (spec 2.1, punto 7): ninguna (null) y después TIPOS_DE_FECHA del servidor, atadas por paridad: una columna de
// Fecha o período, o las columnas del año (y del mes)
const TIPOS_DE_FECHA_DF = Object.freeze([
  ['', 'Ninguna'], ['columna', 'Una columna de Fecha o período'], ['anio_mes', 'Las columnas del año y del mes']
]);
// Los cuatro filtros de la lista: la clave, el nombre y la cantidad que manda el servidor (`cantidades`)
const FILTROS_DF = Object.freeze([
  ['pedidas', 'Pedidas sin ficha', 'pedidas_sin_ficha'], ['para_revisar', 'Para revisar', 'para_revisar'],
  ['revisadas', 'Revisadas', 'revisadas'], ['todas', 'Todas', 'todas']
]);
// Cada estado con su nombre, su clase y su ícono: el nombre lo dice; el color y el ícono acompañan
const ESTADOS_DF = Object.freeze({
  sin_ficha: Object.freeze({ texto: 'Sin ficha', clase: 'sin-ficha', icono: 'archivo' }),
  sin_revisar: Object.freeze({ texto: 'Sin revisar', clase: 'sin-revisar', icono: 'borrador' }),
  para_revisar: Object.freeze({ texto: 'Para revisar', clase: 'para-revisar', icono: 'alerta' }),
  revisada: Object.freeze({ texto: 'Revisada', clase: 'revisada', icono: 'tilde' })
});
// Lo que se puede hacer con cada tipo de columna (en una Categoría, sus valores y «Se filtra siempre»; en un Número, sus campos)
const USOS_DF = Object.freeze({
  texto: 'Se busca adentro; no se suma.',
  fecha: 'Sirve para filtrar por año o por mes.',
  codigo: 'Se busca y se filtra; nunca se suma ni se promedia.'
});
const TEXTOS_DF = Object.freeze({
  elegi: 'Elegí un archivo de la lista para ver su ficha.',
  sin_resultados: 'Ningún archivo coincide con lo que buscaste.',
  sin_pedidas: 'No hay archivos con cuentas pedidas que esperen su ficha.',
  sin_para_revisar: 'No hay fichas para revisar.',
  sin_revisadas: 'Todavía no hay fichas revisadas.',
  sin_archivos: 'No hay archivos que puedan tener ficha.',
  leyendo: 'Leyendo el archivo…',
  volver: 'Volver a la lista',
  mas: 'Mostrar más',
  guardar: 'Guardar',
  marcar: 'Marcar revisada',
  ayuda_guardar: '«Guardar» la deja sin revisar: con «Marcar revisada», el archivo empieza a sumar.',
  aviso_revisada: 'Está revisada. Si guardás un cambio con «Guardar», queda sin revisar y el archivo deja de sumar hasta que alguien la marque.',
  no_suma: 'Hasta que alguien la revise, este archivo no suma.',
  sin_revisar: 'Es el borrador que armó el sistema, o alguien la guardó sin marcarla.',
  suma: 'Este archivo suma.',
  guardada: 'Ficha guardada: queda sin revisar y el archivo no suma hasta que alguien la marque.',
  marcada: 'Ficha revisada: el archivo ya suma.',
  revisa: 'Revisá los datos marcados.',
  sin_hojas: 'Marcá al menos una hoja para seguir.',
  tabla_nueva: 'Esta tabla es nueva: sus columnas arrancan como Texto. Elegí el tipo de cada una.',
  ayuda_hojas: 'El borrador deja afuera las hojas de texto (un aviso, un diccionario). Si una hoja repite lo de otras (un consolidado, un control), dejá una sola.',
  ayuda_capas: 'Si una capa junta a las demás, dejá solo esa: así ninguna fila se cuenta dos veces.',
  ayuda_reglas: 'Los totales y los subtotales, para que nada se cuente dos veces. Valen también para los datos nuevos del archivo.',
  sin_reglas: 'Ninguna: entran todas las filas.',
  ayuda_nombra: 'Para «el mes con más pasajeros» o «la jurisdicción con menos».',
  ayuda_fecha: 'Sirve para «en 2025» o «en marzo», y para tomar la fecha más nueva de lo que no se suma entre fechas.',
  ayuda_aclaracion: 'Sale en «Cómo lo calculé», debajo de la cuenta.',
  ayuda_columnas: 'El tipo dice qué se puede hacer con cada una. Un código (un id, un teléfono, un año) parece un número, pero no se suma.',
  ayuda_filtra: 'Si la pregunta no dice un valor, la cuenta va por cada uno.',
  propuesto: 'Propuesto por IA',
  diccionario: 'Del Diccionario del archivo',
  lectura: 'Así lo dice Datito',
  tablas: 'Estás revisando la tabla de',
  con_errores: 'con datos marcados',
  error_lista: 'No se pudieron cargar las fichas. Probá de nuevo en unos minutos.',
  error_ficha: 'No se pudo abrir la ficha. Probá de nuevo en unos minutos.',
  error_guardar: 'No se pudo guardar la ficha. Probá de nuevo en unos minutos.',
  sin_conexion: 'No se pudo conectar con el servidor. Probá de nuevo en unos minutos.',
  sesion: 'Tu sesión venció. Volvé a ingresar.',
  enlace_sesion: 'Volvé a ingresar.',
  reabrir: 'Volver a abrir la ficha',
  sin_guardar: 'Hay cambios sin guardar en esta ficha. ¿Abrir otra y perderlos?',
  guardando: 'Esperá a que termine de guardarse la ficha.'
});
// Los rótulos de los campos de la ficha
const ROTULOS_DF = Object.freeze({
  una: 'En singular, con el artículo',
  varias: 'En plural',
  columna: 'Columna',
  condicion: 'Condición',
  valor: 'Valor',
  tipo: 'Tipo',
  ejemplos: 'Ejemplos',
  valores: 'Los valores más frecuentes',
  se_suma: '¿Se suma entre filas?',
  unidad: 'Unidad',
  formato: 'Los números en el archivo',
  sin_formato: 'Elegí el formato',
  se_filtra: 'Se filtra siempre',
  que_es: 'Qué es',
  opcional: '(opcional)',
  como_viene: 'Cómo viene',
  anio: 'El año',
  mes: 'El mes',
  sin_mes: 'Sin mes',
  elegi_columna: 'Elegí una columna',
  ninguna: 'Ninguna',
  sumar_regla: 'Sumar una regla',
  quitar_regla: 'Quitar la regla',
  regla: 'Regla',
  placeholder_unidad: 'pesos, pasajeros, agentes',
  placeholder_que_es: 'Una línea para Datito',
  placeholder_aclaracion: 'Por ejemplo: Los montos están en pesos de cada año.'
});
// Los títulos de las secciones de una tabla (spec 2.1), en su orden; las hojas, antes y una sola vez
const SECCIONES_DF = Object.freeze({
  hojas: 'Las hojas que entran en las cuentas',
  capas: 'Las capas que entran en las cuentas',
  cada_fila: 'Cada fila es',
  se_cuenta: 'Qué se cuenta',
  columna_nombre: 'La columna que nombra cada fila',
  reglas: 'Filas que no entran',
  columnas: 'Las columnas',
  fecha: 'La fecha o el período',
  aclaracion: 'Aclaración para el vecino'
});
// Íconos de Lucide (los trazos; el <svg> decorativo lo pone svgDf)
const ICONOS_DF = Object.freeze({
  tilde: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  alerta: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  borrador: '<path d="M10.1 2.182a10 10 0 0 1 3.8 0"/><path d="M13.9 21.818a10 10 0 0 1-3.8 0"/><path d="M17.609 3.721a10 10 0 0 1 2.69 2.7"/><path d="M2.182 13.9a10 10 0 0 1 0-3.8"/><path d="M20.279 17.609a10 10 0 0 1-2.7 2.69"/><path d="M21.818 10.1a10 10 0 0 1 0 3.8"/><path d="M3.721 6.391a10 10 0 0 1 2.7-2.69"/><path d="M6.391 20.279a10 10 0 0 1-2.69-2.7"/>',
  archivo: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  base: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/>',
  volver: '<path d="m15 18-6-6 6-6"/>',
  mas: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  quitar: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  libro: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  ia: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>'
});
// Los archivos que se muestran de a tantos en la lista («Mostrar más»), y los valores de una Categoría a la vista (los demás, plegados)
const POR_PAGINA_DF = 20;
const VALORES_A_LA_VISTA_DF = 8;
// Sin la propuesta de Haiku, cada fila y lo que se cuenta se dicen así (UNA_FILA del servidor): la tabla nueva arranca así
const UNA_FILA_DF = Object.freeze({ una: 'una fila', varias: 'filas' });
const SPINNER_DF = '<div class="loading"><div class="spinner"></div></div>';

// =====================================================
// Lo puro
// =====================================================

// Todo texto del servidor pasa por acá (un número también: Utils.escapeHtml(0) da '')
const escDf = (valor) => Utils.escapeHtml(valor === null || valor === undefined ? '' : String(valor));
const textoDf = (valor) => (valor === null || valor === undefined ? '' : String(valor));
const esObjetoDf = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const caracteresDf = (texto) => Array.from(textoDf(texto)).length;
// Una copia de una tabla de la ficha (datos de JSON: vienen de la API y vuelven a ella)
const copiaDf = (valor) => JSON.parse(JSON.stringify(valor));
const numeroDf = (valor) => (Number.isFinite(valor) ? valor.toLocaleString('es-AR') : '—');
const pluralDf = (cantidad, una, varias) => `${numeroDf(cantidad)} ${cantidad === 1 ? una : varias}`;
// Sin tildes, mayúsculas ni espacios de más: el buscador
const sinTildesDf = (texto) => textoDf(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
// «A», «A y B», «A, B y C»
const listaDf = (nombres) => (nombres.length <= 1 ? nombres.join('') : `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`);
const svgDf = (nombre, tam = 16) => `<svg aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" width="${tam}" height="${tam}" `
  + `viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONOS_DF[nombre] ?? ''}</svg>`;
const opcionesDf = (pares, elegida) => pares
  .map(([valor, nombre]) => `<option value="${escDf(valor)}"${valor === elegida ? ' selected' : ''}>${escDf(nombre)}</option>`).join('');

// El id del control de un campo de la ficha, el de los errores del servidor (`tablas.0.columnas.3.unidad`): df-tablas-0-columnas-3-unidad
const idDelCampoDf = (campo) => `df-${textoDf(campo).replaceAll('.', '-')}`;
// La tabla de un campo (`tablas.2.…` → 2), o null
const tablaDelCampoDf = (campo) => {
  const partes = /^tablas\.(\d+)(?:\.|$)/.exec(textoDf(campo));
  return partes ? Number(partes[1]) : null;
};
// El orden de un campo en la página (las hojas primero; después cada tabla, en el orden de sus secciones), para enfocar el primero
const ORDEN_DE_LAS_SECCIONES_DF = Object.freeze(['hojas', 'cada_fila', 'se_cuenta', 'columna_nombre', 'reglas', 'columnas', 'fecha', 'aclaracion']);
const ORDEN_DE_LAS_PARTES_DF = Object.freeze(['tipo', 'columna', 'condicion', 'valor', 'una', 'varias', 'se_suma', 'unidad', 'formato', 'que_es', 'anio', 'mes']);
const ordenDelCampoDf = (campo) => {
  const partes = textoDf(campo).split('.');
  if (partes[0] !== 'tablas' || !/^\d+$/.test(partes[1] ?? '')) return [-1, 0, 0, 0];
  const resto = partes.slice(3);
  const numero = resto.find((parte) => /^\d+$/.test(parte));
  const parte = resto.find((cada) => !/^\d+$/.test(cada));
  return [Number(partes[1]), ORDEN_DE_LAS_SECCIONES_DF.indexOf(partes[2] ?? ''), numero === undefined ? -1 : Number(numero),
    parte === undefined ? -1 : ORDEN_DE_LAS_PARTES_DF.indexOf(parte)];
};
// El campo de los errores que va primero en la página, o null
const primerCampoDf = (errores) => {
  const campos = (Array.isArray(errores) ? errores : []).filter(esObjetoDf).map((error) => textoDf(error.campo));
  if (campos.length === 0) return null;
  const antes = (a, b) => {
    const [x, y] = [ordenDelCampoDf(a), ordenDelCampoDf(b)];
    const distinto = x.findIndex((valor, i) => valor !== y[i]);
    return distinto === -1 ? 0 : x[distinto] - y[distinto];
  };
  return [...campos].sort(antes)[0];
};

const hojasDeLaFormaDf = (forma) => (esObjetoDf(forma) && Array.isArray(forma.hojas) ? forma.hojas : [])
  .map((hoja) => (esObjetoDf(hoja) && Array.isArray(hoja.columnas) ? hoja : { nombre: null, columnas: [] }));
const lugarValidoDf = (lugar, hojas) => Number.isInteger(lugar) && lugar >= 0 && lugar < hojas.length;

// Copia de agruparTablas (services/datitoFichas.js), atada por paridad: las hojas que entran y tienen las mismas columnas, en
// cualquier orden, van juntas; las tablas en el orden de su primera hoja y cada una con sus hojas en orden; los lugares repetidos
// o que no están en la forma no se cuentan
const agruparTablasDf = (forma, entran) => {
  const hojas = hojasDeLaFormaDf(forma);
  const lugares = new Set((Array.isArray(entran) ? entran : []).filter((lugar) => lugarValidoDf(lugar, hojas)));
  const porColumnas = new Map();
  const tablas = [];
  for (let lugar = 0; lugar < hojas.length; lugar++) {
    if (!lugares.has(lugar)) continue;
    const clave = JSON.stringify([...hojas[lugar].columnas].sort());
    let tabla = porColumnas.get(clave);
    if (tabla === undefined) {
      tabla = [];
      porColumnas.set(clave, tabla);
      tablas.push(tabla);
    }
    tabla.push(lugar);
  }
  return tablas;
};

// Una columna nueva, como Texto y sin nada (la de una tabla nueva)
const columnaNuevaDf = (nombre) => ({
  nombre, tipo: 'texto', se_suma: null, unidad: null, unidad_origen: null, formato: null, se_filtra_siempre: false, que_es: null,
  que_es_origen: null
});
// Una tabla para unas hojas que no tenían ninguna (las que el borrador dejó afuera y la persona sumó): sus columnas, como Texto
// (el tipo lo deduce el servidor solo en el borrador: acá lo elige la persona) y lo demás, vacío. `nueva` es solo de la pestaña:
// no viaja al servidor
const tablaNuevaDf = (lugares, forma) => ({
  hojas: [...lugares],
  cada_fila: { ...UNA_FILA_DF, origen: null },
  se_cuenta: { tipo: 'filas', columna: null, ...UNA_FILA_DF, origen: null },
  columna_nombre: null,
  fecha: null,
  reglas: [],
  columnas: (hojasDeLaFormaDf(forma)[lugares[0]]?.columnas ?? []).map(columnaNuevaDf),
  aclaracion: null,
  nueva: true
});
const mismasHojasDf = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((lugar, i) => lugar === b[i]);

// La ficha con las tablas de las hojas que entran (agruparTablasDf), después de que la persona marcó o desmarcó una hoja: cada
// grupo toma, primero entre las tablas de la ficha (con lo último que escribió la persona) y después entre las `conocidas` (las que
// dejó de lado en esta ficha), la que tenía esas mismas hojas o, si no, una con alguna de sus hojas (tiene las mismas columnas: las
// tablas se agrupan por columnas), con sus hojas y sus columnas en el orden de su primera hoja; si no hay ninguna, una tabla nueva.
// Devuelve otra ficha
const reagruparLaFichaDf = (ficha, forma, conocidas = []) => {
  const hojas = hojasDeLaFormaDf(forma);
  const entran = [...new Set((Array.isArray(ficha?.entran) ? ficha.entran : []).filter((lugar) => lugarValidoDf(lugar, hojas)))]
    .sort((a, b) => a - b);
  const sirven = (lista) => (Array.isArray(lista) ? lista : []).filter((tabla) => esObjetoDf(tabla) && Array.isArray(tabla.hojas));
  const tandas = [sirven(ficha?.tablas), sirven(conocidas)];
  const tablas = agruparTablasDf(forma, entran).map((grupo) => {
    let igual;
    let pariente;
    for (const tanda of tandas) {
      igual = tanda.find((tabla) => mismasHojasDf(tabla.hojas, grupo));
      pariente = igual ?? tanda.find((tabla) => tabla.hojas.some((lugar) => grupo.includes(lugar)));
      if (pariente) break;
    }
    if (igual) return copiaDf(igual);
    if (!pariente) return tablaNuevaDf(grupo, forma);
    const copia = copiaDf(pariente);
    const porNombre = new Map((Array.isArray(copia.columnas) ? copia.columnas : []).map((columna) => [columna.nombre, columna]));
    copia.hojas = [...grupo];
    copia.columnas = hojas[grupo[0]].columnas.map((nombre) => porNombre.get(nombre) ?? columnaNuevaDf(nombre));
    return copia;
  });
  return { ...ficha, entran, tablas };
};

// Lo que la persona escribió en el formulario de la ficha → la ficha (la forma de services/datitoFichas.js, versión 1), sobre la
// ficha que se está editando (`abierta.ficha`: sus tablas, sus reglas y sus columnas). `formulario` es el <form> de la ficha (o
// algo con `elements.namedItem(id)`): un campo que no está toma el valor de la ficha. Los textos van recortados, y vacíos son null
// si no son obligatorios. Una marca (`origen`, `unidad_origen` o `que_es_origen`) se va si la persona cambió el texto: «Propuesto
// por IA» hasta que alguien lo cambie (spec 4.1) y «Del Diccionario del archivo», mientras el texto sea el del diccionario (Ruling
// 36). Las hojas que entran, de sus casillas (si el archivo tiene varias): las tablas las rearma reagruparLaFichaDf
const leerLaFicha = (formulario, abierta) => {
  const ficha = abierta?.ficha;
  if (!esObjetoDf(ficha) || !Array.isArray(ficha.tablas)) return ficha ?? null;
  const control = (id) => formulario?.elements?.namedItem?.(id) ?? null;
  const valor = (id) => control(id)?.value;
  const texto = (id, antes) => {
    const campo = control(id);
    return campo === null ? textoDf(antes).trim() : textoDf(campo.value).trim();
  };
  const hojas = hojasDeLaFormaDf(abierta.forma);
  const entranAntes = Array.isArray(ficha.entran) ? ficha.entran : [];
  const entran = hojas.length > 1
    ? hojas.map((_, lugar) => lugar).filter((lugar) => control(`df-entran-${lugar}`)?.checked ?? entranAntes.includes(lugar))
    : [...entranAntes];
  const tablas = ficha.tablas.map((tabla, t) => {
    const base = `df-tablas-${t}`;
    const nombres = (id, antes) => {
      const una = texto(`${id}-una`, antes?.una);
      const varias = texto(`${id}-varias`, antes?.varias);
      const iguales = una === textoDf(antes?.una).trim() && varias === textoDf(antes?.varias).trim();
      return { una, varias, origen: iguales ? (antes?.origen ?? null) : null };
    };
    const tipoDeCuenta = valor(`${base}-se_cuenta-tipo`) || tabla.se_cuenta?.tipo || 'filas';
    const columnaDeCuenta = valor(`${base}-se_cuenta-columna`) ?? tabla.se_cuenta?.columna ?? '';
    const tipoDeFecha = valor(`${base}-fecha`);
    let fecha = tabla.fecha ?? null;
    if (tipoDeFecha === 'columna') fecha = { tipo: 'columna', columna: valor(`${base}-fecha-columna`) || null };
    else if (tipoDeFecha === 'anio_mes') {
      fecha = { tipo: 'anio_mes', anio: valor(`${base}-fecha-anio`) || null, mes: valor(`${base}-fecha-mes`) || null };
    } else if (tipoDeFecha !== undefined) fecha = null;
    const nombra = valor(`${base}-columna_nombre`);
    const reglas = (Array.isArray(tabla.reglas) ? tabla.reglas : []).map((regla, r) => {
      const id = `${base}-reglas-${r}`;
      const condicion = valor(`${id}-condicion`) ?? regla.condicion;
      return {
        columna: valor(`${id}-columna`) ?? regla.columna ?? null,
        condicion,
        valor: condicion === 'vacia' ? null : texto(`${id}-valor`, regla.valor)
      };
    });
    const columnas = (Array.isArray(tabla.columnas) ? tabla.columnas : []).map((columna, c) => {
      const id = `${base}-columnas-${c}`;
      const unidad = texto(`${id}-unidad`, columna.unidad);
      const queEs = texto(`${id}-que_es`, columna.que_es);
      const formato = valor(`${id}-formato`);
      const filtra = control(`${id}-se_filtra_siempre`);
      const unidadIgual = unidad === textoDf(columna.unidad).trim();
      const queEsIgual = queEs === textoDf(columna.que_es).trim();
      return {
        nombre: columna.nombre,
        tipo: valor(`${id}-tipo`) ?? columna.tipo,
        se_suma: valor(`${id}-se_suma`) ?? columna.se_suma ?? null,
        unidad: unidad === '' ? null : unidad,
        unidad_origen: unidad !== '' && unidadIgual ? (columna.unidad_origen ?? null) : null,
        formato: formato === undefined ? (columna.formato ?? null) : (formato || null),
        se_filtra_siempre: filtra === null ? columna.se_filtra_siempre === true : filtra.checked === true,
        que_es: queEs === '' ? null : queEs,
        que_es_origen: queEs !== '' && queEsIgual ? (columna.que_es_origen ?? null) : null
      };
    });
    const aclaracion = texto(`${base}-aclaracion`, tabla.aclaracion);
    return {
      hojas: Array.isArray(tabla.hojas) ? [...tabla.hojas] : [],
      cada_fila: nombres(`${base}-cada_fila`, tabla.cada_fila),
      se_cuenta: {
        tipo: tipoDeCuenta,
        columna: tipoDeCuenta === 'distintos' ? (columnaDeCuenta || null) : null,
        ...nombres(`${base}-se_cuenta`, tabla.se_cuenta)
      },
      columna_nombre: nombra === undefined ? (tabla.columna_nombre ?? null) : (nombra || null),
      fecha,
      reglas,
      columnas,
      aclaracion: aclaracion === '' ? null : aclaracion,
      ...(tabla.nueva === true ? { nueva: true } : {})
    };
  });
  return { version: ficha.version, entran, tablas };
};

// Lo que la pestaña controla antes de mandar (spec 6.2, con los mensajes del servidor): al menos una hoja que entra; por tabla, los
// nombres de cada fila y de lo que se cuenta (obligatorios, hasta 120), la columna de los valores distintos, la fecha (su columna,
// de Fecha o período; el año y el mes, de Código), las reglas (hasta 10, con su valor salvo «está vacía», hasta 120), la unidad
// de un Número (hasta 120), «Qué es» (hasta 200) y la aclaración (hasta 300), contados con Array.from. Para marcarla revisada, si
// todo eso está bien, lo de faltasParaMarcarRevisada: la fecha si un Número no se suma entre fechas y, en un CSV, el formato de los
// números. `[{ campo, mensaje }]`, como los del servidor; vacío si no falta nada. El servidor valida igual
const erroresDeLaFichaDf = (ficha, abierta, revisada = false) => {
  const errores = [];
  const M = MENSAJES_DE_LA_FICHA_DF;
  const T = TOPES_DE_LA_FICHA_DF;
  const error = (campo, clave) => errores.push({ campo, mensaje: M[clave] });
  const texto = (valor, campo, tope, clave, obligatorio = false) => {
    const largo = caracteresDf(textoDf(valor).trim());
    if (largo === 0 && obligatorio) error(campo, 'falta');
    else if (largo > tope) error(campo, clave);
  };
  const tablas = Array.isArray(ficha?.tablas) ? ficha.tablas.filter(esObjetoDf) : [];
  if (!Array.isArray(ficha?.entran) || ficha.entran.length === 0) error('entran', 'entran');
  tablas.forEach((tabla, t) => {
    const base = `tablas.${t}`;
    const columnas = (Array.isArray(tabla.columnas) ? tabla.columnas : []).filter(esObjetoDf);
    const tipos = new Map(columnas.map((columna) => [columna.nombre, columna.tipo]));
    texto(tabla.cada_fila?.una, `${base}.cada_fila.una`, T.texto, 'texto', true);
    texto(tabla.cada_fila?.varias, `${base}.cada_fila.varias`, T.texto, 'texto', true);
    if (tabla.se_cuenta?.tipo === 'distintos' && !tabla.se_cuenta.columna) error(`${base}.se_cuenta.columna`, 'falta');
    texto(tabla.se_cuenta?.una, `${base}.se_cuenta.una`, T.texto, 'texto', true);
    texto(tabla.se_cuenta?.varias, `${base}.se_cuenta.varias`, T.texto, 'texto', true);
    const fecha = tabla.fecha;
    const deTipo = (columna, campo, tipo, clave, obligatoria) => {
      if (!columna) {
        if (obligatoria) error(campo, 'falta');
      } else if (tipos.has(columna) && tipos.get(columna) !== tipo) error(campo, clave);
    };
    if (fecha?.tipo === 'columna') deTipo(fecha.columna, `${base}.fecha.columna`, 'fecha', 'fecha_columna', true);
    if (fecha?.tipo === 'anio_mes') {
      deTipo(fecha.anio, `${base}.fecha.anio`, 'codigo', 'fecha_codigo', true);
      deTipo(fecha.mes, `${base}.fecha.mes`, 'codigo', 'fecha_codigo', false);
    }
    const reglas = Array.isArray(tabla.reglas) ? tabla.reglas : [];
    if (reglas.length > T.reglas) error(`${base}.reglas`, 'reglas');
    reglas.forEach((regla, r) => {
      if (!regla?.columna) error(`${base}.reglas.${r}.columna`, 'falta');
      if (regla?.condicion !== 'vacia') texto(regla?.valor, `${base}.reglas.${r}.valor`, T.texto, 'texto', true);
    });
    columnas.forEach((columna, c) => {
      if (columna.tipo === 'numero') texto(columna.unidad, `${base}.columnas.${c}.unidad`, T.texto, 'texto');
      texto(columna.que_es, `${base}.columnas.${c}.que_es`, T.que_es, 'que_es');
    });
    texto(tabla.aclaracion, `${base}.aclaracion`, T.aclaracion, 'aclaracion');
  });
  if (!revisada || errores.length > 0) return errores;
  const esCsv = textoDf(abierta?.formato).trim().toUpperCase() === 'CSV';
  tablas.forEach((tabla, t) => {
    const columnas = (Array.isArray(tabla.columnas) ? tabla.columnas : []).filter(esObjetoDf);
    const esNumero = (columna) => columna.tipo === 'numero';
    if (columnas.some((columna) => esNumero(columna) && columna.se_suma === 'no_fechas') && (tabla.fecha ?? null) === null) {
      error(`tablas.${t}.fecha`, 'fecha_falta');
    }
    if (!esCsv) return;
    columnas.forEach((columna, c) => {
      if (esNumero(columna) && (columna.formato ?? null) === null) error(`tablas.${t}.columnas.${c}.formato`, 'formato_falta');
    });
  });
  return errores;
};

// El cuerpo del PUT (spec 4.3): la ficha (sin lo que es solo de la pestaña), la forma que dio «abrir» y `revisada`: el true literal
// para «Marcar revisada»; false para «Guardar»
const cuerpoDelGuardadoDf = (ficha, abierta, revisada) => ({
  ficha: {
    version: ficha.version,
    entran: [...ficha.entran],
    tablas: ficha.tablas.map((tabla) => {
      const { nueva, ...resto } = tabla;
      return resto;
    })
  },
  forma: abierta.forma,
  revisada: revisada === true
});

// «Así lo dice Datito» (spec 4.1): la frase con el plural y con el singular de lo que se cuenta
const textoDeLaLecturaDf = (una, varias) => {
  const [enSingular, enPlural] = [textoDf(una).trim() || '…', textoDf(varias).trim() || '…'];
  return `«Hay N ${enPlural}» y «Hay ${enSingular}»`;
};

// «12 de 200 caracteres», y lo que sobra si se pasa (el color no es lo único que lo dice)
const textoDelContadorDf = (texto, tope) => {
  const largo = caracteresDf(textoDf(texto).trim());
  return largo > tope
    ? `${numeroDf(largo)} de ${numeroDf(tope)} caracteres: sobran ${numeroDf(largo - tope)}`
    : `${numeroDf(largo)} de ${numeroDf(tope)} caracteres`;
};

// El estado de un archivo o de una ficha: su nombre, con el color y el ícono que lo acompañan
const htmlDelEstadoDf = (estado) => {
  const conocido = Object.hasOwn(ESTADOS_DF, textoDf(estado)) ? ESTADOS_DF[estado] : null;
  const { texto, clase, icono } = conocido ?? { texto: textoDf(estado), clase: 'sin-ficha', icono: 'archivo' };
  return `<span class="df-etq df-etq-${clase}">${svgDf(icono, 13)}${escDf(texto)}</span>`;
};

// Los archivos de la lista según el filtro y lo buscado (sin tildes ni mayúsculas, en el nombre del archivo y el título del
// dataset), en el orden del servidor. «Pedidas sin ficha»: sin la ficha revisada y con al menos una pedida (como la cuenta del
// servidor, `pedidas_sin_ficha`)
const filtrarFichasDf = (archivos, filtro, busqueda) => {
  const buscado = sinTildesDf(busqueda);
  return (Array.isArray(archivos) ? archivos : []).filter((archivo) => {
    if (!esObjetoDf(archivo)) return false;
    if (filtro === 'pedidas' && !(archivo.estado !== 'revisada' && Number.isFinite(archivo.pedidas) && archivo.pedidas >= 1)) return false;
    if (filtro === 'para_revisar' && archivo.estado !== 'para_revisar') return false;
    if (filtro === 'revisadas' && archivo.estado !== 'revisada') return false;
    return buscado === '' || sinTildesDf(`${textoDf(archivo.nombre)} ${textoDf(archivo.dataset_titulo)}`).includes(buscado);
  });
};

// Los cuatro filtros, con la cantidad de cada uno (la del servidor) y el elegido apretado
const htmlDeLosFiltrosDeFichas = (cantidades, filtro) => FILTROS_DF.map(([clave, nombre, cuenta]) => `<button type="button" class="ar-chip" `
  + `id="df-filtro-${clave}" data-df-filtro="${clave}" aria-pressed="${clave === filtro}">${escDf(nombre)} `
  + `<b>${escDf(numeroDf(esObjetoDf(cantidades) ? cantidades[cuenta] : undefined))}</b></button>`).join('');

const textoDelVacioDf = (filtro, busqueda) => {
  if (sinTildesDf(busqueda) !== '') return TEXTOS_DF.sin_resultados;
  return { pedidas: TEXTOS_DF.sin_pedidas, para_revisar: TEXTOS_DF.sin_para_revisar, revisadas: TEXTOS_DF.sin_revisadas }[filtro]
    ?? TEXTOS_DF.sin_archivos;
};

// La lista de la izquierda: un botón por archivo (su nombre y su formato, el dataset, el estado con su nombre y las pedidas), con el
// elegido marcado (`elegida`, su recurso_id), de a POR_PAGINA_DF («Mostrar más»), y cuántos se ven de cuántos. Cada botón lleva el
// lugar del archivo en `lista` (los ids del portal no van a los atributos)
const htmlDeLaListaDeFichas = (lista, filtro, busqueda, { elegida = null, mostrar = POR_PAGINA_DF } = {}) => {
  const archivos = Array.isArray(lista) ? lista : [];
  const filas = filtrarFichasDf(archivos, filtro, busqueda);
  if (filas.length === 0) return `<p class="ar-vacio">${escDf(textoDelVacioDf(filtro, busqueda))}</p>`;
  const vistas = filas.slice(0, Math.max(1, mostrar));
  const items = vistas.map((archivo) => {
    const lugar = archivos.indexOf(archivo);
    const pedidas = Number.isFinite(archivo.pedidas) && archivo.pedidas > 0
      ? `<span class="df-item-pedidas">${escDf(pluralDf(archivo.pedidas, 'pedida', 'pedidas'))}</span>`
      : '';
    return `
      <li><button type="button" class="df-item" id="df-archivo-${lugar}" data-df-abrir="${lugar}"${archivo.recurso_id === elegida ? ' aria-current="true"' : ''}>
        <span class="df-item-nombre">${escDf(archivo.nombre)} <span class="df-formato">${escDf(archivo.formato)}</span></span>
        <span class="df-item-dataset">${escDf(archivo.dataset_titulo)}</span>
        <span class="df-item-pie">${htmlDelEstadoDf(archivo.estado)}${pedidas}</span>
      </button></li>`;
  }).join('');
  const resto = filas.length - vistas.length;
  const mas = resto > 0
    ? `<button type="button" class="ar-btn ar-btn-borde ar-btn-chico" id="df-mas" data-df-mas>${escDf(TEXTOS_DF.mas)} (${escDf(numeroDf(Math.min(resto, POR_PAGINA_DF)))})</button>`
    : '';
  return `<ul class="df-items">${items}
    </ul>
    <div class="df-lista-pie"><span>${escDf(`${numeroDf(vistas.length)} de ${numeroDf(filas.length)}`)}</span>${mas}</div>`;
};

// --- La ficha ---

// Lo que comparten las piezas de la ficha: la ficha que se edita, la forma, la vista del servidor, si es un CSV, la palabra de
// las hojas (capa en un zip de GeoJSON), los errores por campo y los campos que tienen su control (los demás errores van arriba)
const contextoDeLaFichaDf = (abierta, errores) => {
  const hojas = hojasDeLaFormaDf(abierta.forma);
  const formato = textoDf(abierta.formato).trim().toUpperCase();
  const mapa = new Map();
  for (const error of Array.isArray(errores) ? errores : []) {
    if (esObjetoDf(error) && !mapa.has(textoDf(error.campo))) mapa.set(textoDf(error.campo), textoDf(error.mensaje));
  }
  return {
    abierta,
    ficha: abierta.ficha,
    hojas,
    vista: esObjetoDf(abierta.vista) && Array.isArray(abierta.vista.hojas) ? abierta.vista.hojas : [],
    esCsv: formato === 'CSV',
    capa: formato === 'GEOJSON',
    errores: mapa,
    puestos: new Set()
  };
};
const nombreDeLaHojaDf = (c, lugar) => textoDf(c.hojas[lugar]?.nombre ?? c.vista[lugar]?.nombre) || `${c.capa ? 'Capa' : 'Hoja'} ${lugar + 1}`;

// El error de un campo: lo que va en su control (aria-invalid) y el párrafo con el mensaje, oculto si no tiene
const errorDelCampoDf = (c, campo) => {
  c.puestos.add(campo);
  const id = idDelCampoDf(campo);
  const mensaje = c.errores.get(campo);
  return {
    id,
    invalido: mensaje === undefined ? '' : ' aria-invalid="true"',
    parrafo: `<p class="df-error" id="${id}-error"${mensaje === undefined ? ' hidden' : ''}>${escDf(mensaje ?? '')}</p>`
  };
};
const marcaDeIaDf = (id) => `<span class="df-marca df-marca-ia" id="${id}-ia">${svgDf('ia', 13)}${escDf(TEXTOS_DF.propuesto)}</span>`;

// Un campo de texto de una línea con su rótulo y su error (y el valor que llegó, para saber si cambió: la marca de la IA)
const campoDeTextoDf = (c, campo, rotulo, valor, { placeholder = '', marca = false } = {}) => {
  const e = errorDelCampoDf(c, campo);
  const recortado = textoDf(valor).trim();
  return `<div class="df-campo"><label for="${e.id}">${escDf(rotulo)}</label>`
    + `<input type="text" id="${e.id}" name="${e.id}" value="${escDf(valor)}" data-df-original="${escDf(recortado)}" autocomplete="off"`
    + `${placeholder ? ` placeholder="${escDf(placeholder)}"` : ''} aria-describedby="${e.id}-error"${e.invalido}>`
    + `${marca ? marcaDeIaDf(e.id) : ''}${e.parrafo}</div>`;
};
// Un <select> con su rótulo y su error; `redibujar`, si cambia lo que se ve
const campoDeListaDf = (c, campo, rotulo, pares, elegida, { redibujar = false } = {}) => {
  const e = errorDelCampoDf(c, campo);
  return `<div class="df-campo"><label for="${e.id}">${escDf(rotulo)}</label>`
    + `<select id="${e.id}" name="${e.id}" aria-describedby="${e.id}-error"${redibujar ? ' data-df-redibujar' : ''}${e.invalido}>${opcionesDf(pares, elegida)}</select>`
    + `${e.parrafo}</div>`;
};
// Un texto largo con su contador, en caracteres (Array.from): sin tope en el campo, que contaría un emoji como dos
const campoDeTextoLargoDf = (c, campo, valor, tope, { placeholder = '', describe = '' } = {}) => {
  const e = errorDelCampoDf(c, campo);
  return `<textarea id="${e.id}" name="${e.id}" rows="2" data-df-original="${escDf(textoDf(valor).trim())}" data-df-tope="${tope}"`
    + `${placeholder ? ` placeholder="${escDf(placeholder)}"` : ''} aria-describedby="${describe ? `${describe} ` : ''}${e.id}-cuenta ${e.id}-error"${e.invalido}>`
    + `${escDf(valor)}</textarea>`
    + `<p class="df-cuenta${caracteresDf(textoDf(valor).trim()) > tope ? ' df-cuenta-pasada' : ''}" id="${e.id}-cuenta">${escDf(textoDelContadorDf(valor, tope))}</p>${e.parrafo}`;
};
const tituloDeSeccionDf = (numero, texto, id = '') => `<h3 class="df-h3"${id ? ` id="${id}"` : ''}><span class="df-num">${numero}</span>${escDf(texto)}</h3>`;

// La cabecera: el dataset, el archivo y su formato, la fecha de carga, las filas leídas en sus hojas, las pedidas y el estado con su
// motivo; quién y cuándo la revisó, solo si está revisada
const htmlDeLaCabezaDf = (c) => {
  const { abierta } = c;
  const cuantasHojas = c.hojas.length;
  const datos = [
    Utils.soloFecha(abierta.cargado) ? `<span>${escDf(`Cargado en el portal el ${Utils.fechaCorta(abierta.cargado)}`)}</span>` : '',
    Number.isFinite(abierta.filas)
      ? `<span>${escDf(pluralDf(abierta.filas, 'fila leída', 'filas leídas'))}${cuantasHojas > 1 ? escDf(` en ${pluralDf(cuantasHojas, c.capa ? 'capa' : 'hoja', c.capa ? 'capas' : 'hojas')}`) : ''}</span>`
      : '',
    Number.isFinite(abierta.pedidas)
      ? `<span>${abierta.pedidas > 0 ? `<b>${escDf(pluralDf(abierta.pedidas, 'cuenta pedida', 'cuentas pedidas'))}</b> en los últimos 90 días` : 'Ninguna cuenta pedida en los últimos 90 días'}</span>`
      : ''
  ].filter(Boolean).join('');
  let estado;
  if (abierta.estado === 'revisada') {
    const cuando = Utils.soloFecha(abierta.revisada_at) ? ` el ${Utils.fechaCorta(abierta.revisada_at)}` : '';
    const quien = textoDf(abierta.revisada_por).trim() ? ` por ${textoDf(abierta.revisada_por).trim()}` : '';
    estado = `<p class="df-estado">${htmlDelEstadoDf('revisada')}<span>${escDf(`Revisada${cuando}${quien}. ${TEXTOS_DF.suma}`)}</span></p>`;
  } else if (abierta.estado === 'para_revisar') {
    const motivo = textoDf(abierta.motivo).trim();
    estado = `<div class="df-estado df-estado-aviso">${htmlDelEstadoDf('para_revisar')}<p>${motivo ? `${escDf(motivo)}. ` : ''}${escDf(TEXTOS_DF.no_suma)}</p></div>`;
  } else if (abierta.estado === 'sin_revisar') {
    estado = `<p class="df-estado">${htmlDelEstadoDf('sin_revisar')}<span>${escDf(`${TEXTOS_DF.sin_revisar} ${TEXTOS_DF.no_suma}`)}</span></p>`;
  } else {
    estado = `<p class="df-estado">${htmlDelEstadoDf(abierta.estado ?? 'sin_ficha')}</p>`;
  }
  return `<header class="df-cabeza">
      <p class="df-dataset">${svgDf('base', 15)}<span>${escDf(abierta.dataset_titulo)}</span></p>
      <h2 class="df-titulo" id="df-titulo" tabindex="-1">${escDf(abierta.nombre)} <span class="df-formato">${escDf(abierta.formato)}</span></h2>
      ${datos ? `<p class="df-datos">${datos}</p>` : ''}
      ${estado}
    </header>`;
};

// 1 · Las hojas (o las capas de un zip) que entran, con sus filas y sus columnas, y los avisos del servidor (una hoja que repite a
// otras); solo con más de una
const htmlDeLasHojasDf = (c) => {
  if (c.hojas.length <= 1) return '';
  const entran = new Set(Array.isArray(c.ficha.entran) ? c.ficha.entran : []);
  const e = errorDelCampoDf(c, 'entran');
  const items = c.hojas.map((hoja, lugar) => {
    const deLaVista = c.vista[lugar];
    const filas = Number.isFinite(deLaVista?.filas) ? pluralDf(deLaVista.filas, 'fila', 'filas') : '';
    const columnas = pluralDf(hoja.columnas.length, 'columna', 'columnas');
    return `
        <label class="df-hoja" for="df-entran-${lugar}"><input type="checkbox" id="df-entran-${lugar}" name="df-entran-${lugar}" aria-describedby="df-entran-error" data-df-hoja${entran.has(lugar) ? ' checked' : ''}>`
      + `<span><b>${escDf(nombreDeLaHojaDf(c, lugar))}</b><small>${escDf(filas ? `${filas}, ${columnas}` : columnas)}</small></span></label>`;
  }).join('');
  const avisos = (Array.isArray(c.abierta.vista?.avisos) ? c.abierta.vista.avisos : [])
    .map((aviso) => `<p class="df-pista">${svgDf('info', 16)}<span>${escDf(aviso)}</span></p>`).join('');
  return `<section class="df-seccion">
      ${tituloDeSeccionDf(1, c.capa ? SECCIONES_DF.capas : SECCIONES_DF.hojas, 'df-entran-titulo')}
      <p class="df-ayuda" id="df-entran-ayuda">${escDf(c.capa ? TEXTOS_DF.ayuda_capas : TEXTOS_DF.ayuda_hojas)}</p>
      ${avisos}
      <div class="df-hojas${c.hojas.length > 6 ? ' df-hojas-muchas' : ''}" role="group" id="df-entran" aria-labelledby="df-entran-titulo" aria-describedby="df-entran-ayuda df-entran-error"${e.invalido}>${items}
      </div>
      ${e.parrafo}
    </section>`;
};

// Los nombres de las hojas de una tabla
const hojasDeLaTablaDf = (c, tabla) => (Array.isArray(tabla.hojas) ? tabla.hojas : []).map((lugar) => nombreDeLaHojaDf(c, lugar));

// Lo que muestra la vista del servidor de una columna en las hojas de su tabla: hasta 3 ejemplos (de la primera hoja que los
// tiene, y de las siguientes si faltan) y, por hoja, sus valores con su cantidad
const deLaVistaDf = (c, tabla, nombre) => {
  const porHoja = (Array.isArray(tabla.hojas) ? tabla.hojas : []).map((lugar) => {
    const columna = (Array.isArray(c.vista[lugar]?.columnas) ? c.vista[lugar].columnas : []).find((cada) => cada?.nombre === nombre);
    return { hoja: nombreDeLaHojaDf(c, lugar), columna: esObjetoDf(columna) ? columna : null };
  });
  const ejemplos = [];
  for (const { columna } of porHoja) {
    for (const ejemplo of Array.isArray(columna?.ejemplos) ? columna.ejemplos : []) {
      if (ejemplos.length < 3 && !ejemplos.includes(ejemplo)) ejemplos.push(ejemplo);
    }
  }
  const valores = porHoja.map(({ hoja, columna }) => ({
    hoja, valores: (Array.isArray(columna?.valores) ? columna.valores : []).filter(esObjetoDf)
  }));
  return { ejemplos, valores };
};

const htmlDeLosValoresDf = (lista) => lista.map((valor) => `<li class="df-valor">${escDf(valor.valor)} <b>${escDf(numeroDf(valor.cantidad))}</b></li>`).join('');

// Lo que va con el tipo de una columna: en un Número, si se suma, la unidad (con su marca de la IA) y, en un CSV, el formato de los
// números; en una Categoría, sus valores más frecuentes con su cantidad (por hoja, si la tabla tiene varias) y «Se filtra siempre»;
// en los demás, lo que se puede hacer con ella
const htmlDelUsoDf = (c, tabla, base, columna, deLaVista) => {
  if (columna.tipo === 'numero') {
    const formato = c.esCsv
      ? campoDeListaDf(c, `${base}.formato`, ROTULOS_DF.formato,
        columna.formato === null || columna.formato === undefined ? [['', ROTULOS_DF.sin_formato], ...FORMATOS_DF] : FORMATOS_DF, columna.formato ?? '')
      : '';
    return `<div class="df-uso df-uso-numero">
          ${campoDeListaDf(c, `${base}.se_suma`, ROTULOS_DF.se_suma, SE_SUMA_DF, columna.se_suma ?? 'si')}
          ${campoDeTextoDf(c, `${base}.unidad`, ROTULOS_DF.unidad, columna.unidad, { placeholder: ROTULOS_DF.placeholder_unidad, marca: columna.unidad_origen === 'ia' && textoDf(columna.unidad).trim() !== '' })}
          ${formato}
        </div>`;
  }
  if (columna.tipo === 'categoria') {
    const varias = deLaVista.valores.length > 1;
    const grupos = deLaVista.valores.map(({ hoja, valores }) => {
      if (valores.length === 0) return '';
      const aLaVista = valores.slice(0, VALORES_A_LA_VISTA_DF);
      const resto = valores.slice(VALORES_A_LA_VISTA_DF);
      return `<div class="df-valores-grupo"><p class="df-rotulo">${escDf(varias ? `${ROTULOS_DF.valores} en ${hoja}` : ROTULOS_DF.valores)}</p>`
        + `<ul class="df-valores">${htmlDeLosValoresDf(aLaVista)}</ul>`
        + (resto.length > 0 ? `<details class="df-mas-valores"><summary>${escDf(`Ver ${pluralDf(resto.length, 'valor más', 'valores más')}`)}</summary><ul class="df-valores">${htmlDeLosValoresDf(resto)}</ul></details>` : '')
        + '</div>';
    }).join('');
    const id = idDelCampoDf(`${base}.se_filtra_siempre`);
    return `<div class="df-uso">
          ${grupos}
          <label class="df-casilla" for="${id}"><input type="checkbox" id="${id}" name="${id}" aria-describedby="${id}-ayuda"${columna.se_filtra_siempre === true ? ' checked' : ''}><span>${escDf(ROTULOS_DF.se_filtra)} <small id="${id}-ayuda">${escDf(TEXTOS_DF.ayuda_filtra)}</small></span></label>
        </div>`;
  }
  return `<p class="df-uso-texto">${escDf(USOS_DF[columna.tipo] ?? USOS_DF.texto)}</p>`;
};

// 6 · Una columna: su nombre, su tipo, sus ejemplos, lo que va con su tipo y «Qué es» (con la marca de la IA o la del diccionario)
const htmlDeUnaColumnaDf = (c, tabla, t, columna, i) => {
  const base = `tablas.${t}.columnas.${i}`;
  const id = idDelCampoDf(base);
  const deLaVista = deLaVistaDf(c, tabla, columna.nombre);
  const ejemplos = deLaVista.ejemplos.length > 0
    ? deLaVista.ejemplos.map((ejemplo) => `<span class="df-ejemplo">${escDf(ejemplo)}</span>`).join('')
    : '<span class="df-sin-dato">—</span>';
  const queEs = textoDf(columna.que_es).trim();
  let marca = '';
  if (queEs !== '' && columna.que_es_origen === 'ia') marca = marcaDeIaDf(`${id}-que_es`);
  if (queEs !== '' && columna.que_es_origen === 'diccionario') {
    marca = `<span class="df-marca" id="${id}-que_es-diccionario">${svgDf('libro', 13)}${escDf(TEXTOS_DF.diccionario)}</span>`;
  }
  return `
      <div class="df-columna" role="group" aria-labelledby="${id}-nombre">
        <div class="df-columna-cabeza">
          <h4 class="df-columna-nombre" id="${id}-nombre"><code>${escDf(columna.nombre)}</code></h4>
          ${campoDeListaDf(c, `${base}.tipo`, ROTULOS_DF.tipo, TIPOS_DE_COLUMNA_DF, columna.tipo, { redibujar: true })}
        </div>
        <div class="df-ejemplos"><span class="df-rotulo">${escDf(ROTULOS_DF.ejemplos)}</span>${ejemplos}</div>
        ${htmlDelUsoDf(c, tabla, base, columna, deLaVista)}
        <div class="df-campo"><label for="${id}-que_es">${escDf(ROTULOS_DF.que_es)} <span class="df-opcional">${escDf(ROTULOS_DF.opcional)}</span></label>
          ${campoDeTextoLargoDf(c, `${base}.que_es`, columna.que_es, TOPES_DE_LA_FICHA_DF.que_es, { placeholder: ROTULOS_DF.placeholder_que_es })}${marca}
        </div>
      </div>`;
};

// 5 · Una regla de «Filas que no entran»: [columna] [condición] [valor], y «Quitar»
const htmlDeUnaReglaDf = (c, t, columnas, regla, r) => {
  const base = `tablas.${t}.reglas.${r}`;
  const valor = regla.condicion === 'vacia' ? '' : campoDeTextoDf(c, `${base}.valor`, ROTULOS_DF.valor, regla.valor);
  return `
        <li class="df-regla" role="group" aria-label="${escDf(`${ROTULOS_DF.regla} ${r + 1}`)}">
          ${campoDeListaDf(c, `${base}.columna`, ROTULOS_DF.columna, columnas, regla.columna)}
          ${campoDeListaDf(c, `${base}.condicion`, ROTULOS_DF.condicion, CONDICIONES_DF, regla.condicion, { redibujar: true })}
          ${valor}
          <button type="button" class="df-quitar" data-df-quitar-regla="${t}-${r}" aria-label="${escDf(`${ROTULOS_DF.quitar_regla} ${r + 1}`)}">${svgDf('quitar', 16)}</button>
        </li>`;
};

// 7 · La fecha o el período: cómo viene y sus columnas (una de Fecha o período; o el año y el mes, de Código). Cada lista ofrece
// las columnas de su tipo y, si la ficha nombra otra, también esa (así se ve, y el error lo dice)
const htmlDeLaFechaDf = (c, tabla, t, numero) => {
  const base = `tablas.${t}.fecha`;
  const fecha = esObjetoDf(tabla.fecha) ? tabla.fecha : null;
  const columnas = Array.isArray(tabla.columnas) ? tabla.columnas : [];
  const delTipo = (tipo, elegida) => columnas
    .filter((columna) => columna.tipo === tipo || columna.nombre === elegida).map((columna) => [columna.nombre, columna.nombre]);
  let campos = '';
  if (fecha?.tipo === 'columna') {
    const elegida = fecha.columna ?? '';
    campos = campoDeListaDf(c, `${base}.columna`, ROTULOS_DF.columna, [...(elegida ? [] : [['', ROTULOS_DF.elegi_columna]]), ...delTipo('fecha', elegida)], elegida);
  } else if (fecha?.tipo === 'anio_mes') {
    const anio = fecha.anio ?? '';
    const mes = fecha.mes ?? '';
    campos = campoDeListaDf(c, `${base}.anio`, ROTULOS_DF.anio, [...(anio ? [] : [['', ROTULOS_DF.elegi_columna]]), ...delTipo('codigo', anio)], anio)
      + campoDeListaDf(c, `${base}.mes`, ROTULOS_DF.mes, [['', ROTULOS_DF.sin_mes], ...delTipo('codigo', mes)], mes);
  }
  const id = idDelCampoDf(base);
  return `<section class="df-seccion">
          ${tituloDeSeccionDf(numero, SECCIONES_DF.fecha, `${id}-titulo`)}
          <div class="df-fila-de-campos">
            ${campoDeListaDf(c, base, ROTULOS_DF.como_viene, TIPOS_DE_FECHA_DF, fecha?.tipo ?? '', { redibujar: true })}
            ${campos}
          </div>
          <p class="df-ayuda">${escDf(TEXTOS_DF.ayuda_fecha)}</p>
        </section>`;
};

// El panel de una tabla: las secciones 2 a 8 de la spec (2.1), numeradas desde `desde`
const htmlDeUnaTablaDf = (c, tabla, t, desde) => {
  const base = `tablas.${t}`;
  const id = idDelCampoDf(base);
  const columnas = (Array.isArray(tabla.columnas) ? tabla.columnas : []).map((columna) => [columna.nombre, columna.nombre]);
  const hojas = hojasDeLaTablaDf(c, tabla);
  const lineas = [];
  if (hojas.length > 1) {
    lineas.push(`Las ${c.capa ? 'capas' : 'hojas'} ${listaDf(hojas.map((hoja) => `«${hoja}»`))} tienen las mismas columnas: van juntas en esta tabla, y la ${c.capa ? 'capa' : 'hoja'} es una categoría más.`);
  }
  if (tabla.nueva === true) lineas.push(TEXTOS_DF.tabla_nueva);
  const cadaFila = tabla.cada_fila ?? {};
  const seCuenta = tabla.se_cuenta ?? {};
  const distintos = seCuenta.tipo === 'distintos';
  const radios = TIPOS_DE_CUENTA_DF.map(([clave, nombre, ayuda]) => `
            <label class="ar-ambito" for="${id}-se_cuenta-tipo-${clave}"><input type="radio" name="${id}-se_cuenta-tipo" id="${id}-se_cuenta-tipo-${clave}" value="${clave}" data-df-redibujar${(distintos ? clave === 'distintos' : clave === 'filas') ? ' checked' : ''}><span><b>${escDf(nombre)}</b><small>${escDf(ayuda)}</small></span></label>`).join('');
  const reglas = Array.isArray(tabla.reglas) ? tabla.reglas : [];
  const reglasHtml = reglas.length > 0
    ? `<ul class="df-reglas">${reglas.map((regla, r) => htmlDeUnaReglaDf(c, t, columnas, regla, r)).join('')}
          </ul>`
    : `<p class="df-ayuda df-sin-reglas">${escDf(TEXTOS_DF.sin_reglas)}</p>`;
  const sumar = errorDelCampoDf(c, `${base}.reglas`);
  const llenas = reglas.length >= TOPES_DE_LA_FICHA_DF.reglas;
  const nombra = errorDelCampoDf(c, `${base}.columna_nombre`);
  const aclaracion = idDelCampoDf(`${base}.aclaracion`);
  return `
        ${lineas.map((linea) => `<p class="df-pista">${svgDf('info', 16)}<span>${escDf(linea)}</span></p>`).join('')}
        <section class="df-seccion">
          ${tituloDeSeccionDf(desde, SECCIONES_DF.cada_fila, `${id}-cada_fila-titulo`)}
          ${cadaFila.origen === 'ia' ? marcaDeIaDf(`${id}-cada_fila`) : ''}
          <div class="df-par" role="group" aria-labelledby="${id}-cada_fila-titulo">
            ${campoDeTextoDf(c, `${base}.cada_fila.una`, ROTULOS_DF.una, cadaFila.una)}
            ${campoDeTextoDf(c, `${base}.cada_fila.varias`, ROTULOS_DF.varias, cadaFila.varias)}
          </div>
        </section>
        <section class="df-seccion">
          ${tituloDeSeccionDf(desde + 1, SECCIONES_DF.se_cuenta, `${id}-se_cuenta-titulo`)}
          ${seCuenta.origen === 'ia' ? marcaDeIaDf(`${id}-se_cuenta`) : ''}
          <div class="ar-ambitos df-opciones" role="radiogroup" aria-labelledby="${id}-se_cuenta-titulo">${radios}
          </div>
          <div class="df-par${distintos ? ' df-par-tres' : ''}" role="group" aria-labelledby="${id}-se_cuenta-titulo">
            ${distintos ? campoDeListaDf(c, `${base}.se_cuenta.columna`, ROTULOS_DF.columna, [...(seCuenta.columna ? [] : [['', ROTULOS_DF.elegi_columna]]), ...columnas], seCuenta.columna ?? '') : ''}
            ${campoDeTextoDf(c, `${base}.se_cuenta.una`, ROTULOS_DF.una, seCuenta.una)}
            ${campoDeTextoDf(c, `${base}.se_cuenta.varias`, ROTULOS_DF.varias, seCuenta.varias)}
          </div>
          <p class="df-lectura"><span>${escDf(TEXTOS_DF.lectura)}</span><span id="${id}-lectura">${escDf(textoDeLaLecturaDf(seCuenta.una, seCuenta.varias))}</span></p>
        </section>
        <section class="df-seccion">
          <h3 class="df-h3"><span class="df-num">${desde + 2}</span><label for="${nombra.id}">${escDf(SECCIONES_DF.columna_nombre)} <span class="df-opcional">${escDf(ROTULOS_DF.opcional)}</span></label></h3>
          <select id="${nombra.id}" name="${nombra.id}" aria-describedby="${nombra.id}-ayuda ${nombra.id}-error"${nombra.invalido}>${opcionesDf([['', ROTULOS_DF.ninguna], ...columnas], tabla.columna_nombre ?? '')}</select>
          <p class="df-ayuda" id="${nombra.id}-ayuda">${escDf(TEXTOS_DF.ayuda_nombra)}</p>
          ${nombra.parrafo}
        </section>
        <section class="df-seccion">
          ${tituloDeSeccionDf(desde + 3, SECCIONES_DF.reglas, `${id}-reglas-titulo`)}
          <p class="df-ayuda">${escDf(TEXTOS_DF.ayuda_reglas)}</p>
          ${reglasHtml}
          <button type="button" class="ar-btn ar-btn-borde ar-btn-chico df-sumar" id="${sumar.id}" data-df-sumar-regla="${t}" aria-describedby="${sumar.id}-tope ${sumar.id}-error"${llenas ? ' disabled' : ''}>${svgDf('mas', 15)}${escDf(ROTULOS_DF.sumar_regla)}</button>
          <p class="df-ayuda" id="${sumar.id}-tope"${llenas ? '' : ' hidden'}>${escDf(MENSAJES_DE_LA_FICHA_DF.reglas)}</p>
          ${sumar.parrafo}
        </section>
        <section class="df-seccion">
          ${tituloDeSeccionDf(desde + 4, SECCIONES_DF.columnas, `${id}-columnas-titulo`)}
          <p class="df-ayuda">${escDf(TEXTOS_DF.ayuda_columnas)}</p>
          <div class="df-columnas">${(Array.isArray(tabla.columnas) ? tabla.columnas : []).map((columna, i) => htmlDeUnaColumnaDf(c, tabla, t, columna, i)).join('')}
          </div>
        </section>
        ${htmlDeLaFechaDf(c, tabla, t, desde + 5)}
        <section class="df-seccion">
          <h3 class="df-h3"><span class="df-num">${desde + 6}</span><label for="${aclaracion}">${escDf(SECCIONES_DF.aclaracion)} <span class="df-opcional">${escDf(ROTULOS_DF.opcional)}</span></label></h3>
          ${campoDeTextoLargoDf(c, `${base}.aclaracion`, tabla.aclaracion, TOPES_DE_LA_FICHA_DF.aclaracion, { placeholder: ROTULOS_DF.placeholder_aclaracion, describe: `${aclaracion}-ayuda` })}
          <p class="df-ayuda" id="${aclaracion}-ayuda">${escDf(TEXTOS_DF.ayuda_aclaracion)}</p>
        </section>`;
};

// Las pestañas de las tablas (con más de una): «Estás revisando la tabla de» y, en cada pestaña, sus hojas; la de una tabla con
// errores lo dice con su texto (el color no es lo único)
const htmlDeLasPestanasDf = (c, activa) => {
  const conErrores = new Set([...c.errores.keys()].map(tablaDelCampoDf).filter((t) => t !== null));
  const pestanas = c.ficha.tablas.map((tabla, t) => `<button type="button" class="df-pestana" role="tab" id="df-pestana-${t}" `
    + `aria-controls="df-panel-${t}" aria-selected="${t === activa}" tabindex="${t === activa ? '0' : '-1'}" data-df-pestana="${t}">`
    + `${escDf(listaDf(hojasDeLaTablaDf(c, tabla)))}`
    + `${conErrores.has(t) ? `<span class="df-pestana-error">${svgDf('alerta', 13)}${escDf(TEXTOS_DF.con_errores)}</span>` : ''}</button>`).join('');
  return `<div class="df-tablas">
      <p class="df-tablas-rotulo" id="df-tablas-rotulo">${escDf(TEXTOS_DF.tablas)}</p>
      <div class="df-pestanas" role="tablist" id="df-pestanas" aria-labelledby="df-tablas-rotulo">${pestanas}</div>
    </div>`;
};

// «Guardar» y «Marcar revisada», con lo que hace cada uno; en una ficha revisada, el aviso de que «Guardar» la deja sin revisar
const htmlDeLasAccionesDf = (c) => {
  const revisada = c.abierta.estado === 'revisada';
  return `<div class="df-acciones">
      <div class="df-acciones-textos">
        ${revisada ? `<p class="df-acciones-aviso" id="df-acciones-aviso">${svgDf('alerta', 16)}<span>${escDf(TEXTOS_DF.aviso_revisada)}</span></p>` : ''}
        <p class="df-acciones-ayuda" id="df-acciones-ayuda">${escDf(TEXTOS_DF.ayuda_guardar)}</p>
      </div>
      <div class="df-acciones-botones">
        <button type="button" class="ar-btn ar-btn-borde" id="df-guardar" data-df-guardar aria-describedby="${revisada ? 'df-acciones-aviso ' : ''}df-acciones-ayuda">${escDf(TEXTOS_DF.guardar)}</button>
        <button type="button" class="ar-btn ar-btn-tinta" id="df-marcar" data-df-marcar>${svgDf('tilde', 16)}${escDf(TEXTOS_DF.marcar)}</button>
      </div>
    </div>`;
};

// La ficha abierta (lo que respondió «abrir» o «guardar», con `ficha` la que se está editando): «Volver a la lista» (solo se ve en
// el teléfono), la cabecera y, si el archivo no puede tener ficha, su aviso; si no, el aviso de la IA, el del 409 (`conflicto`, con
// «Volver a abrir la ficha»), los errores que no tienen su campo, las hojas, una pestaña por tabla (con más de una) y, de cada
// tabla, sus secciones; al pie, «Guardar» y «Marcar revisada». `tabla` es la pestaña elegida y `errores`, los de cada campo
const htmlDeLaFicha = (abierta, { tabla = 0, errores = [], conflicto = null } = {}) => {
  if (!esObjetoDf(abierta)) return '';
  const volver = `<button type="button" class="df-volver" id="df-volver" data-df-volver>${svgDf('volver', 16)}${escDf(TEXTOS_DF.volver)}</button>`;
  const ficha = abierta.ficha;
  if (abierta.aviso || !esObjetoDf(ficha) || !Array.isArray(ficha.tablas)) {
    const c = contextoDeLaFichaDf({ ...abierta, ficha: { entran: [], tablas: [] } }, []);
    const aviso = textoDf(abierta.aviso) || TEXTOS_DF.error_ficha;
    return `${volver}<div class="df-ficha">${htmlDeLaCabezaDf(c)}<p class="df-aviso">${svgDf('alerta', 18)}<span>${escDf(aviso)}</span></p></div>`;
  }
  const c = contextoDeLaFichaDf(abierta, errores);
  const activa = Number.isInteger(tabla) && tabla >= 0 && tabla < ficha.tablas.length ? tabla : 0;
  const varias = ficha.tablas.length > 1;
  const desde = c.hojas.length > 1 ? 2 : 1;
  const hojas = htmlDeLasHojasDf(c);
  const paneles = ficha.tablas.map((cada, t) => (varias
    ? `<div class="df-panel" role="tabpanel" id="df-panel-${t}" aria-labelledby="df-pestana-${t}"${t === activa ? '' : ' hidden'}>${htmlDeUnaTablaDf(c, cada, t, desde)}
      </div>`
    : `<div class="df-panel" id="df-panel-${t}">${htmlDeUnaTablaDf(c, cada, t, desde)}
      </div>`)).join('');
  const sinHojas = ficha.tablas.length === 0 ? `<p class="ar-vacio">${escDf(TEXTOS_DF.sin_hojas)}</p>` : '';
  const sueltos = [...c.errores.entries()].filter(([campo]) => !c.puestos.has(campo));
  const general = sueltos.length > 0
    ? `<div class="df-errores" id="df-errores" tabindex="-1"><p>${escDf(TEXTOS_DF.revisa)}</p><ul>${sueltos.map(([, mensaje]) => `<li>${escDf(mensaje)}</li>`).join('')}</ul></div>`
    : '';
  const avisoIa = textoDf(abierta.aviso_ia).trim() ? `<p class="df-pista">${svgDf('info', 16)}<span>${escDf(abierta.aviso_ia)}</span></p>` : '';
  const choque = textoDf(conflicto).trim()
    ? `<div class="df-aviso df-aviso-conflicto">${svgDf('alerta', 18)}<span>${escDf(conflicto)}</span><button type="button" class="ar-btn ar-btn-borde ar-btn-chico" id="df-reabrir" data-df-reabrir>${escDf(TEXTOS_DF.reabrir)}</button></div>`
    : '';
  return `${volver}<div class="df-ficha">${htmlDeLaCabezaDf(c)}
    <form class="df-formulario" id="df-formulario" novalidate>
      ${choque}${avisoIa}${general}
      ${hojas}
      ${varias ? htmlDeLasPestanasDf(c, activa) : ''}
      ${sinHojas}${paneles}
      ${htmlDeLasAccionesDf(c)}
    </form></div>`;
};

// El id del control que se enfoca para un campo con error: el de su control; el de las hojas, la primera casilla; si no tiene
// control (un error que la pestaña no puede marcar en su lugar), la lista de arriba
const idParaEnfocarDf = (campo, abierta) => {
  if (campo === 'entran') return hojasDeLaFormaDf(abierta?.forma).length > 1 ? 'df-entran-0' : 'df-errores';
  return idDelCampoDf(campo);
};

// Lo que sirve de una respuesta de GET /api/datito/fichas: `{ archivos, cantidades }`, o null si no tiene la forma de la API
const listaDeFichasDf = (respuesta) => {
  const datos = respuesta?.data;
  if (!esObjetoDf(datos) || !Array.isArray(datos.archivos) || !esObjetoDf(datos.cantidades)) return null;
  return { archivos: datos.archivos.filter(esObjetoDf), cantidades: datos.cantidades };
};
// Lo que sirve de una respuesta de abrir o de guardar: su `data`, o null si no es la de una ficha
const fichaAbiertaDf = (respuesta) => {
  const datos = respuesta?.data;
  return esObjetoDf(datos) && typeof datos.recurso_id === 'string' ? datos : null;
};

const htmlDeSesionDf = () => escDf(TEXTOS_DF.sesion)
  .replace(escDf(TEXTOS_DF.enlace_sesion), `<a href="login.html">${escDf(TEXTOS_DF.enlace_sesion)}</a>`);

// El mensaje de una falla de la API: el del servidor, o el de sin conexión si no llegó ninguna respuesta (`reserva`, si llegó sin texto)
const mensajeDeFallaDf = (falla, reserva) => {
  if (!Number.isInteger(falla?.status)) return TEXTOS_DF.sin_conexion;
  return textoDf(falla.message).trim() || reserva;
};

// =====================================================
// DOM y API
// =====================================================
const estadoDeFichasDf = {
  datos: null,        // { archivos, cantidades }, la última lista que llegó; null = ninguna (cargando, error o sesión vencida)
  filtro: null,       // el filtro elegido; null hasta la primera lista (entonces, «Pedidas sin ficha» si hay alguna; si no, «Todas»)
  busqueda: '',
  mostrar: POR_PAGINA_DF,
  elegida: null,      // el recurso_id del archivo elegido (también mientras se abre)
  abierta: null,      // la ficha abierta: lo que respondió abrir o guardar, con `ficha` la que se está editando y sus pedidas
  conocidas: [],      // las tablas que la persona dejó de lado al cambiar las hojas que entran (vuelven si las vuelve a marcar)
  tabla: 0,           // la pestaña elegida
  errores: [],        // los errores de cada campo, del servidor o de la pestaña
  conflicto: null,    // el texto de un 409 al guardar
  sucio: false,       // la persona cambió algo desde que se abrió o se guardó
  guardando: false,
  abriendo: null      // el recurso_id que se está pidiendo (abrir): un segundo clic no hace otro pedido
};
let turnoDeLaListaDf = 0;    // solo se dibuja la respuesta de la última lectura de la lista
let pedidoDeLaListaDf = null; // { turno, promesa }: abrir la pestaña dos veces juntas hace un solo pedido
let turnoDeLaFichaDf = 0;    // solo se dibuja la respuesta del último archivo pedido

const porIdDf = (id) => document.getElementById(id);
// En lo ancho, la lista y la ficha lado a lado; en lo angosto (el mismo borde que el CSS), una u otra
const esAnchaDf = () => !(globalThis.matchMedia?.('(max-width: 960px)')?.matches ?? false);

// La región viva de la pestaña (#fichas-anuncio, fuera de lo que se vuelve a dibujar). Un texto igual al anterior se cambia apenas,
// para que se vuelva a anunciar
function anunciarDf(texto) {
  const region = porIdDf('fichas-anuncio');
  if (!region || !texto) return;
  region.textContent = region.textContent === texto ? `${texto} ` : texto;
}

// Un aviso: el toast (showToast inserta HTML: se escapa acá) y, como el toast no se anuncia, lo mismo en #fichas-anuncio
function avisarDf(texto, tipo) {
  showToast(escDf(texto), tipo);
  anunciarDf(texto);
}

// La lista: se pide cada vez que se abre la pestaña (usuarios.js la llama desde mostrarVista). Mientras llega la primera, el
// spinner; las siguientes dejan lo que se ve hasta que llega lo nuevo. En lo ancho, la primera vez abre la primera ficha de la lista
async function cargarFichas() {
  if (pedidoDeLaListaDf && pedidoDeLaListaDf.turno === turnoDeLaListaDf) return pedidoDeLaListaDf.promesa;
  const turno = ++turnoDeLaListaDf;
  if (estadoDeFichasDf.datos === null) porIdDf('fichas-lista').innerHTML = SPINNER_DF;
  const promesa = pedirLaListaDf(turno, { abrirLaPrimera: true });
  pedidoDeLaListaDf = { turno, promesa };
  try {
    await promesa;
  } finally {
    if (pedidoDeLaListaDf?.promesa === promesa) pedidoDeLaListaDf = null;
  }
}

async function pedirLaListaDf(turno, { abrirLaPrimera = false } = {}) {
  let datos = null;
  let falla = null;
  try {
    datos = listaDeFichasDf(await API.pedirJson('GET', '/datito/fichas'));
  } catch (error) {
    falla = error ?? new Error('');
  }
  if (turno !== turnoDeLaListaDf) return;
  if (falla?.status === 401) {
    pintarSinSesionDf('fichas-lista');
    return;
  }
  if (falla || !datos) {
    if (estadoDeFichasDf.datos === null) porIdDf('fichas-lista').innerHTML = `<p class="aviso aviso-error">${escDf(TEXTOS_DF.error_lista)}</p>`;
    anunciarDf(TEXTOS_DF.error_lista);
    return;
  }
  estadoDeFichasDf.datos = datos;
  if (estadoDeFichasDf.filtro === null) {
    estadoDeFichasDf.filtro = Number.isFinite(datos.cantidades.pedidas_sin_ficha) && datos.cantidades.pedidas_sin_ficha > 0 ? 'pedidas' : 'todas';
  }
  dibujarLaListaDf();
  if (abrirLaPrimera && estadoDeFichasDf.elegida === null && esAnchaDf()) {
    const primera = filtrarFichasDf(datos.archivos, estadoDeFichasDf.filtro, estadoDeFichasDf.busqueda)[0];
    if (primera) await abrirFichaDf(primera.recurso_id, { enfocar: false });
  }
}

function pintarSinSesionDf(contenedor) {
  const destino = porIdDf(contenedor);
  if (destino) destino.innerHTML = `<p class="aviso aviso-error">${htmlDeSesionDf()}</p>`;
  anunciarDf(TEXTOS_DF.sesion);
}

// Los filtros, la lista y la cuenta de archivos, con lo que hay en el estado
function dibujarLaListaDf() {
  const { datos, filtro, busqueda, mostrar, elegida } = estadoDeFichasDf;
  if (datos === null) return;
  porIdDf('fichas-filtros').innerHTML = htmlDeLosFiltrosDeFichas(datos.cantidades, filtro);
  porIdDf('fichas-lista').innerHTML = htmlDeLaListaDeFichas(datos.archivos, filtro, busqueda, { elegida, mostrar });
  porIdDf('fichas-cuenta').textContent = pluralDf(datos.archivos.length, 'archivo', 'archivos');
}

// Cuántos archivos deja el filtro con lo buscado, para la región viva
function anunciarLaListaDf() {
  const { datos, filtro, busqueda } = estadoDeFichasDf;
  if (datos === null) return;
  const cuantos = filtrarFichasDf(datos.archivos, filtro, busqueda).length;
  anunciarDf(cuantos === 0 ? textoDelVacioDf(filtro, busqueda) : pluralDf(cuantos, 'archivo', 'archivos'));
}

// En el teléfono, la ficha en lugar de la lista (o al revés); en lo ancho, la clase no cambia nada
function ponerLaFichaEnLugarDeLaListaDf(conFicha) {
  porIdDf('fichas-marco')?.classList?.toggle('df-con-ficha', conFicha);
}

// Abre la ficha de un archivo (POST abrir: lee el archivo, arma el borrador si falta y, la primera vez, le pide los nombres a la
// IA): la dibuja a la derecha (en el teléfono, en lugar de la lista) y lleva el foco a su título, salvo la que se abre sola en lo
// ancho. La que ya está abierta solo se muestra, con lo escrito (sin preguntar ni volver a pedirla), salvo «Volver a abrir la
// ficha» (`volverAPedir`); mientras se pide un archivo, otro clic en el mismo no hace otro pedido. Con cambios sin guardar, abrir
// otro pregunta antes; mientras se guarda, no abre nada y lo dice
async function abrirFichaDf(recursoId, { enfocar = true, volverAPedir = false } = {}) {
  if (estadoDeFichasDf.guardando) {
    anunciarDf(TEXTOS_DF.guardando);
    return;
  }
  if (estadoDeFichasDf.abriendo === recursoId) return;
  if (!volverAPedir && estadoDeFichasDf.abierta?.recurso_id === recursoId) {
    if (enfocar && !esAnchaDf()) ponerLaFichaEnLugarDeLaListaDf(true);
    if (enfocar) porIdDf('df-titulo')?.focus?.();
    return;
  }
  if (!volverAPedir && estadoDeFichasDf.sucio && estadoDeFichasDf.abierta && !confirm(TEXTOS_DF.sin_guardar)) return;
  const turno = ++turnoDeLaFichaDf;
  estadoDeFichasDf.abriendo = recursoId;
  const fila = estadoDeFichasDf.datos?.archivos.find((archivo) => archivo.recurso_id === recursoId) ?? null;
  Object.assign(estadoDeFichasDf, { elegida: recursoId, abierta: null, conocidas: [], tabla: 0, errores: [], conflicto: null, sucio: false });
  const detalle = porIdDf('fichas-detalle');
  detalle.innerHTML = `<button type="button" class="df-volver" id="df-volver" data-df-volver>${svgDf('volver', 16)}${escDf(TEXTOS_DF.volver)}</button>`
    + `<div class="df-leyendo">${SPINNER_DF}<p>${escDf(TEXTOS_DF.leyendo)}</p></div>`;
  dibujarLaListaDf();
  if (enfocar && !esAnchaDf()) ponerLaFichaEnLugarDeLaListaDf(true);
  let datos = null;
  let falla = null;
  try {
    datos = fichaAbiertaDf(await API.pedirJson('POST', `/datito/fichas/${encodeURIComponent(recursoId)}/abrir`));
  } catch (error) {
    falla = error ?? new Error('');
  }
  if (estadoDeFichasDf.abriendo === recursoId && turno === turnoDeLaFichaDf) estadoDeFichasDf.abriendo = null;
  if (turno !== turnoDeLaFichaDf) return;
  if (falla?.status === 401) {
    pintarSinSesionDf('fichas-detalle');
    return;
  }
  if (falla || !datos) {
    const mensaje = falla ? mensajeDeFallaDf(falla, TEXTOS_DF.error_ficha) : TEXTOS_DF.error_ficha;
    detalle.innerHTML = `<button type="button" class="df-volver" id="df-volver" data-df-volver>${svgDf('volver', 16)}${escDf(TEXTOS_DF.volver)}</button>`
      + `<p class="aviso aviso-error">${escDf(mensaje)}</p>`;
    anunciarDf(mensaje);
    return;
  }
  estadoDeFichasDf.abierta = { ...datos, pedidas: fila?.pedidas ?? null };
  dibujarLaFichaDf({ foco: enfocar ? 'df-titulo' : null });
}

// Dibuja la ficha abierta, con la pestaña elegida y los errores; deja la página donde estaba y el foco en `foco` (un id)
function dibujarLaFichaDf({ foco = null } = {}) {
  const { abierta, tabla, errores, conflicto } = estadoDeFichasDf;
  const pagina = document.scrollingElement;
  const arriba = pagina?.scrollTop ?? 0;
  porIdDf('fichas-detalle').innerHTML = htmlDeLaFicha(abierta, { tabla, errores, conflicto });
  if (pagina) pagina.scrollTop = arriba;
  traerLaPestanaDf();
  if (foco === 'df-titulo') porIdDf(foco)?.focus?.();
  else if (foco) porIdDf(foco)?.focus?.({ preventScroll: true });
}

// La pestaña elegida, a la vista dentro de su barra (que se desplaza de costado en el teléfono), sin mover la página
function traerLaPestanaDf() {
  const barra = porIdDf('df-pestanas');
  const pestana = porIdDf(`df-pestana-${estadoDeFichasDf.tabla}`);
  if (!barra || !pestana || !Number.isFinite(pestana.offsetLeft)) return;
  if (pestana.offsetLeft < barra.scrollLeft) barra.scrollLeft = Math.max(0, pestana.offsetLeft - 8);
  else if (pestana.offsetLeft + pestana.offsetWidth > barra.scrollLeft + barra.clientWidth) {
    barra.scrollLeft = pestana.offsetLeft + pestana.offsetWidth - barra.clientWidth + 8;
  }
}

// Elige una pestaña sin volver a dibujar la ficha (lo escrito en las otras tablas sigue en sus paneles)
function elegirLaTablaDf(t, { enfocar = false } = {}) {
  const tablas = estadoDeFichasDf.abierta?.ficha?.tablas ?? [];
  if (!Number.isInteger(t) || t < 0 || t >= tablas.length) return;
  estadoDeFichasDf.tabla = t;
  tablas.forEach((_, cada) => {
    const pestana = porIdDf(`df-pestana-${cada}`);
    const panel = porIdDf(`df-panel-${cada}`);
    pestana?.setAttribute('aria-selected', String(cada === t));
    pestana?.setAttribute('tabindex', cada === t ? '0' : '-1');
    if (panel) panel.hidden = cada !== t;
  });
  traerLaPestanaDf();
  if (enfocar) porIdDf(`df-pestana-${t}`)?.focus?.();
}

// Lo escrito en el formulario, a la ficha que se edita (antes de volver a dibujar o de guardar)
function leerElFormularioDf() {
  const abierta = estadoDeFichasDf.abierta;
  const formulario = porIdDf('df-formulario');
  if (!abierta?.ficha || !formulario) return;
  abierta.ficha = leerLaFicha(formulario, abierta);
}

// Vuelve a dibujar la ficha con lo escrito (cambió algo que cambia lo que se ve) y deja el foco en `foco`; los errores se van
function redibujarDf(foco) {
  estadoDeFichasDf.errores = [];
  estadoDeFichasDf.sucio = true;
  dibujarLaFichaDf({ foco });
}

// Marcó o desmarcó una hoja: las tablas se rearman (reagruparLaFichaDf) y las que quedan de lado se recuerdan
function cambiarLasHojasDf(id) {
  const abierta = estadoDeFichasDf.abierta;
  leerElFormularioDf();
  if (!abierta?.ficha) return;
  // Las tablas con lo que la persona escribió (leído recién): una que desaparece vuelve así si se vuelve a marcar su hoja
  estadoDeFichasDf.conocidas = [...abierta.ficha.tablas, ...estadoDeFichasDf.conocidas];
  abierta.ficha = reagruparLaFichaDf(abierta.ficha, abierta.forma, estadoDeFichasDf.conocidas);
  estadoDeFichasDf.tabla = Math.min(estadoDeFichasDf.tabla, Math.max(0, abierta.ficha.tablas.length - 1));
  redibujarDf(id);
}

function sumarReglaDf(t) {
  leerElFormularioDf();
  const tabla = estadoDeFichasDf.abierta?.ficha?.tablas?.[t];
  if (!tabla || tabla.reglas.length >= TOPES_DE_LA_FICHA_DF.reglas) return;
  tabla.reglas.push({ columna: tabla.columnas[0]?.nombre ?? null, condicion: 'contiene', valor: '' });
  redibujarDf(`df-tablas-${t}-reglas-${tabla.reglas.length - 1}-columna`);
}

function quitarReglaDf(t, r) {
  leerElFormularioDf();
  const tabla = estadoDeFichasDf.abierta?.ficha?.tablas?.[t];
  if (!tabla || !tabla.reglas[r]) return;
  tabla.reglas.splice(r, 1);
  redibujarDf(`df-tablas-${t}-reglas`);
}

// Los errores de cada campo (de la pestaña o del servidor): la ficha se vuelve a dibujar con ellos, en la pestaña del primero que
// es de una tabla, y el foco va al primero de la página (o a la lista de arriba, si no tiene su campo)
function mostrarErroresDf(errores) {
  estadoDeFichasDf.errores = errores;
  const campo = primerCampoDf(errores);
  const t = tablaDelCampoDf(primerCampoDf(errores.filter((error) => tablaDelCampoDf(error.campo) !== null)));
  if (t !== null && t < (estadoDeFichasDf.abierta?.ficha?.tablas?.length ?? 0)) estadoDeFichasDf.tabla = t;
  dibujarLaFichaDf();
  const id = idParaEnfocarDf(campo, estadoDeFichasDf.abierta);
  (porIdDf(id) ?? porIdDf('df-errores'))?.focus?.();
  avisarDf(TEXTOS_DF.revisa, 'error');
}

// PUT /api/datito/fichas/:recurso_id, con un fetch propio: API.pedirJson no da los errores de cada campo de un 400 (`errores`,
// `[{ campo, mensaje }]`) y api.js no cambia. Con un error del servidor, tira un Error con su `status`, su mensaje y sus
// `errores`; sin respuesta, el del navegador (sin status)
async function pedirGuardarLaFichaDf(recursoId, cuerpo) {
  const response = await fetch(`${CONFIG.API_URL}/datito/fichas/${encodeURIComponent(recursoId)}`, {
    method: 'PUT', headers: Auth.getAuthHeaders(), body: JSON.stringify(cuerpo)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(esObjetoDf(data) && typeof data.error === 'string' ? data.error : '');
    error.status = response.status;
    error.errores = esObjetoDf(data) && Array.isArray(data.errores)
      ? data.errores.filter((cada) => esObjetoDf(cada) && typeof cada.campo === 'string' && typeof cada.mensaje === 'string')
      : [];
    throw error;
  }
  return data;
}

function habilitarLosBotonesDf(habilitados) {
  for (const id of ['df-guardar', 'df-marcar']) {
    const boton = porIdDf(id);
    if (boton) boton.disabled = !habilitados;
  }
}

// «Guardar» (`revisada` false: la deja sin revisar) o «Marcar revisada» (el true literal): lee el formulario, controla lo que
// controla la pestaña (con los mensajes del servidor) y, si algo falla, no pide nada; si no, manda la ficha con la forma que dio
// «abrir». Los dos botones quedan deshabilitados hasta la respuesta y un segundo clic no manda otro pedido. Al responder, dibuja lo
// que guardó el servidor, vuelve a pedir la lista (los estados y las cantidades) y deja el foco en el botón. Un 400 marca cada
// campo con su mensaje; un 409 (el archivo cambió, o no puede tener ficha) lo dice con «Volver a abrir la ficha»
async function guardarFichaDf(revisada) {
  const abierta = estadoDeFichasDf.abierta;
  if (estadoDeFichasDf.guardando || !abierta?.ficha || abierta.aviso) return;
  const boton = revisada ? 'df-marcar' : 'df-guardar';
  leerElFormularioDf();
  const propios = erroresDeLaFichaDf(abierta.ficha, abierta, revisada);
  if (propios.length > 0) {
    mostrarErroresDf(propios);
    return;
  }
  estadoDeFichasDf.guardando = true;
  habilitarLosBotonesDf(false);
  const turno = turnoDeLaFichaDf;
  try {
    const datos = fichaAbiertaDf(await pedirGuardarLaFichaDf(abierta.recurso_id, cuerpoDelGuardadoDf(abierta.ficha, abierta, revisada)));
    if (turno !== turnoDeLaFichaDf) return;
    if (datos) {
      Object.assign(estadoDeFichasDf, {
        abierta: { ...datos, pedidas: abierta.pedidas }, conocidas: [], errores: [], conflicto: null, sucio: false
      });
      estadoDeFichasDf.tabla = Math.min(estadoDeFichasDf.tabla, Math.max(0, (datos.ficha?.tablas?.length ?? 1) - 1));
    }
    estadoDeFichasDf.guardando = false;
    dibujarLaFichaDf({ foco: boton });
    avisarDf(revisada ? TEXTOS_DF.marcada : TEXTOS_DF.guardada, 'success');
    pedirLaListaDf(++turnoDeLaListaDf);
  } catch (error) {
    if (turno !== turnoDeLaFichaDf) return;
    estadoDeFichasDf.guardando = false;
    if (error?.status === 401) {
      pintarSinSesionDf('fichas-detalle');
      avisarDf(TEXTOS_DF.sesion, 'error');
      return;
    }
    if (error?.status === 400 && Array.isArray(error.errores) && error.errores.length > 0) {
      mostrarErroresDf(error.errores);
      return;
    }
    const mensaje = mensajeDeFallaDf(error, TEXTOS_DF.error_guardar);
    if (error?.status === 409) {
      estadoDeFichasDf.conflicto = mensaje;
      dibujarLaFichaDf();
    }
    avisarDf(mensaje, 'error');
    habilitarLosBotonesDf(true);
    porIdDf(boton)?.focus?.();
  } finally {
    estadoDeFichasDf.guardando = false;
    habilitarLosBotonesDf(true);
  }
}

// «Volver a la lista» (teléfono): la lista otra vez, con el foco en el archivo que estaba abierto
function volverALaListaDf() {
  ponerLaFichaEnLugarDeLaListaDf(false);
  const lugar = estadoDeFichasDf.datos?.archivos.findIndex((archivo) => archivo.recurso_id === estadoDeFichasDf.elegida) ?? -1;
  const item = lugar === -1 ? null : porIdDf(`df-archivo-${lugar}`);
  (item ?? porIdDf('titulo-fichas'))?.focus?.();
}

// Al escribir en la ficha: hay cambios, el error de ese campo se va, el contador y «Así lo dice Datito» se actualizan y, si cambió
// lo que propuso la IA o lo que vino del diccionario, su marca se esconde (la ficha que se manda ya no la lleva: leerLaFicha)
function alEscribirEnLaFichaDf(campo) {
  const id = textoDf(campo?.id);
  estadoDeFichasDf.sucio = true;
  if (campo?.getAttribute?.('aria-invalid') === 'true') {
    campo.removeAttribute('aria-invalid');
    const error = porIdDf(`${id}-error`);
    if (error) {
      error.hidden = true;
      error.textContent = '';
    }
    estadoDeFichasDf.errores = estadoDeFichasDf.errores.filter((cada) => idDelCampoDf(cada.campo) !== id);
  }
  const tope = Number(campo?.dataset?.dfTope);
  const contador = porIdDf(`${id}-cuenta`);
  if (contador && Number.isFinite(tope) && tope > 0) {
    contador.textContent = textoDelContadorDf(campo.value, tope);
    contador.classList?.toggle('df-cuenta-pasada', caracteresDf(textoDf(campo.value).trim()) > tope);
  }
  const par = /^(df-tablas-\d+-(?:cada_fila|se_cuenta))-(?:una|varias)$/.exec(id);
  const ids = par ? [`${par[1]}-una`, `${par[1]}-varias`] : [id];
  const cambio = ids.some((cada) => textoDf(porIdDf(cada)?.value).trim() !== textoDf(porIdDf(cada)?.dataset?.dfOriginal));
  for (const marca of ['ia', 'diccionario'].map((cual) => porIdDf(`${par ? par[1] : id}-${cual}`))) {
    if (marca) marca.hidden = cambio;
  }
  const lectura = /^(df-tablas-\d+)-se_cuenta-(?:una|varias)$/.exec(id);
  if (lectura) {
    const destino = porIdDf(`${lectura[1]}-lectura`);
    if (destino) destino.textContent = textoDeLaLecturaDf(porIdDf(`${lectura[1]}-se_cuenta-una`)?.value, porIdDf(`${lectura[1]}-se_cuenta-varias`)?.value);
  }
}

function alHacerClicEnFichasDf(evento) {
  const cerca = (selector) => evento.target?.closest?.(selector) ?? null;
  const abrir = cerca('[data-df-abrir]');
  if (abrir) {
    const archivo = estadoDeFichasDf.datos?.archivos[Number(abrir.dataset.dfAbrir)];
    return archivo ? abrirFichaDf(archivo.recurso_id) : undefined;
  }
  const filtro = cerca('[data-df-filtro]');
  if (filtro && FILTROS_DF.some(([clave]) => clave === filtro.dataset.dfFiltro)) {
    Object.assign(estadoDeFichasDf, { filtro: filtro.dataset.dfFiltro, mostrar: POR_PAGINA_DF });
    dibujarLaListaDf();
    porIdDf(`df-filtro-${estadoDeFichasDf.filtro}`)?.focus?.();
    return anunciarLaListaDf();
  }
  if (cerca('[data-df-mas]')) {
    const { datos, filtro: elegido, busqueda } = estadoDeFichasDf;
    const primeraNueva = filtrarFichasDf(datos?.archivos, elegido, busqueda)[estadoDeFichasDf.mostrar];
    estadoDeFichasDf.mostrar += POR_PAGINA_DF;
    dibujarLaListaDf();
    return primeraNueva ? porIdDf(`df-archivo-${datos.archivos.indexOf(primeraNueva)}`)?.focus?.() : undefined;
  }
  const pestana = cerca('[data-df-pestana]');
  if (pestana) return elegirLaTablaDf(Number(pestana.dataset.dfPestana), { enfocar: true });
  const sumar = cerca('[data-df-sumar-regla]');
  if (sumar) return sumarReglaDf(Number(sumar.dataset.dfSumarRegla));
  const quitar = cerca('[data-df-quitar-regla]');
  if (quitar) {
    const [t, r] = textoDf(quitar.dataset.dfQuitarRegla).split('-').map(Number);
    return quitarReglaDf(t, r);
  }
  if (cerca('[data-df-guardar]')) return guardarFichaDf(false);
  if (cerca('[data-df-marcar]')) return guardarFichaDf(true);
  if (cerca('[data-df-volver]')) return volverALaListaDf();
  const reabrir = cerca('[data-df-reabrir]');
  if (reabrir && estadoDeFichasDf.elegida !== null) {
    reabrir.disabled = true;
    return abrirFichaDf(estadoDeFichasDf.elegida, { volverAPedir: true });
  }
  return undefined;
}

// Un cambio que cambia lo que se ve (una hoja que entra o no, el tipo de una columna, qué se cuenta, la condición de una regla,
// cómo viene la fecha): se vuelve a dibujar la ficha y el foco queda en el mismo control
function alCambiarEnFichasDf(evento) {
  const campo = evento.target;
  if (!campo?.closest?.('#df-formulario')) return undefined;
  estadoDeFichasDf.sucio = true;
  if (campo.matches?.('[data-df-hoja]')) return cambiarLasHojasDf(campo.id);
  if (campo.matches?.('[data-df-redibujar]')) {
    leerElFormularioDf();
    return redibujarDf(campo.id);
  }
  return undefined;
}

function alEscribirEnFichasDf(evento) {
  const campo = evento.target;
  if (campo?.id === 'buscar-ficha') {
    Object.assign(estadoDeFichasDf, { busqueda: textoDf(campo.value), mostrar: POR_PAGINA_DF });
    dibujarLaListaDf();
    return anunciarLaListaDf();
  }
  if (campo?.closest?.('#df-formulario')) return alEscribirEnLaFichaDf(campo);
  return undefined;
}

// Las pestañas de las tablas con el teclado: las flechas, Inicio y Fin (y la pestaña elegida, a la vista)
function alApretarEnFichasDf(evento) {
  const pestana = evento.target?.closest?.('[data-df-pestana]');
  const cuantas = estadoDeFichasDf.abierta?.ficha?.tablas?.length ?? 0;
  if (!pestana || cuantas < 2) return;
  const actual = Number(pestana.dataset.dfPestana);
  const destino = { ArrowRight: (actual + 1) % cuantas, ArrowLeft: (actual - 1 + cuantas) % cuantas, Home: 0, End: cuantas - 1 }[evento.key];
  if (destino === undefined) return;
  evento.preventDefault?.();
  elegirLaTablaDf(destino, { enfocar: true });
}

// Solo administración (el true literal: usuarios.js ya mandó al resto a la portada o al login); todo, delegado en #vista-fichas
function iniciarFichasDf() {
  if (Auth.isAdmin() !== true) return;
  const vista = porIdDf('vista-fichas');
  if (!vista) return;
  vista.addEventListener('click', alHacerClicEnFichasDf);
  vista.addEventListener('change', alCambiarEnFichasDf);
  vista.addEventListener('input', alEscribirEnFichasDf);
  vista.addEventListener('keydown', alApretarEnFichasDf);
  vista.addEventListener('submit', (evento) => evento.preventDefault());
}

document.addEventListener('DOMContentLoaded', iniciarFichasDf);

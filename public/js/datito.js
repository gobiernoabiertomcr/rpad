// Datito en Datasets y en el detalle (spec 2026-11-30-datito-en-datasets, 1, 2.2 y 6): el botón «Consultale a Datito» y el panel
// lateral, la forma A de la maqueta; la tarjeta de una respuesta, la reordenada (spec 2026-12-03-datito-mejoras-entrega-1, sección
// 7: la variante C de su maqueta). Lo cargan datasets.html y dataset.html, después de api.js (Utils).
// Al cargarse solo declara y registra su DOMContentLoaded (tests/datito-frontend.test.js lo carga en un vm): lo que arma HTML es
// puro; lo que toca el DOM o la API va al final, con los eventos delegados en contenedores fijos: el panel, el botón flotante y los
// tres contenedores del HTML (#datito-llamado y #datito-vacio en Datasets, #datito-detalle en el detalle), así datasets.js y
// dataset-detail.js no cambian.
// El servidor manda (Rulings 40, 41, 46 y 47): la frase, los textos que la acompañan, el aviso del cupo y el error de cada respuesta
// se imprimen tal cual, escapados. Acá quedan solo los textos de la página (TEXTOS_DEL_PANEL) y dos copias del servidor, atadas por
// paridad en el test: los topes del pedido y dos mensajes.
// Sin Datito disponible para quien mira (GET /api/datito/estado), no se dibuja nada: los contenedores siguen ocultos.

// Los topes de POST /api/datito/preguntar (TOPES_DEL_PEDIDO de services/datitoReglas.js, atados por paridad): caracteres de la
// pregunta y de cada respuesta de la memoria, contados con Array.from sin los espacios de los extremos, y turnos de la memoria
const TOPES_DE_DATITO = Object.freeze({ pregunta: 300, respuesta: 700, memoria: 3 });
// Los caracteres del id de un archivo del portal (TOPE_DEL_RECURSO de services/datitoReglas.js, el varchar(64) de la caché; atado
// por paridad con validarPedido en el test): el `recurso_id` de cada turno de la memoria y el de «Buscar en este»
const TOPE_DEL_RECURSO_DE_DATITO = 64;

// El identificador anónimo del navegador (spec 2.2): 32 caracteres hexadecimales, al azar
const CLAVE_DE_LA_PERSONA = 'rpad_datito_persona';
const PERSONA_DE_DATITO = /^[0-9a-f]{32}$/;

// Lo más que espera el panel la respuesta de /preguntar (Ruling 67): el peor caso del servidor anda por los 55 s (el catálogo, las
// dos llamadas y la lectura de un archivo). Si vence, «no disponible» y el botón otra vez
const ESPERA_DE_DATITO_MS = 60000;

// La ficha de un dataset del RPAD: relativa y exacta (los enlaces de afuera, en cambio, solo https://)
const FICHA_DE_DATITO = /^dataset\.html\?id=[1-9]\d*$/;
const DE_AFUERA_DE_DATITO = /^https:\/\/\S+$/;

// Las filas de una respuesta van abiertas hasta 3; con más, plegadas con la cantidad (spec 2026-12-03-datito-mejoras-entrega-1, 7)
const FILAS_ABIERTAS_DE_DATITO = 3;

// Los textos de la página. Los de la spec (1 y 6) van tal cual; «Cómo usamos tus preguntas» dice lo que hace el código, ni más ni
// menos (Ruling 62): el servidor tapa los correos y los números largos, no los nombres ni las direcciones. `largo` y `sin_conexion`
// son copias del servidor (MENSAJES_DEL_PEDIDO.pregunta y TEXTOS.no_disponible), atadas por paridad: avisan en el momento sin
// preguntarle
const TEXTOS_DEL_PANEL = Object.freeze({
  llamado: '¿No lo encontrás? Preguntá con tus palabras: Datito busca también adentro de los archivos.',
  consultale: 'Consultale a Datito',
  preguntale: 'Preguntale a Datito',
  preguntale_detalle: 'Preguntale a Datito sobre este dataset',
  asistente: 'Asistente con inteligencia artificial',
  empezar_de_nuevo: 'Empezar de nuevo',
  cerrar: 'Cerrar Datito',
  preguntando_sobre: 'Preguntando sobre:',
  soltar_alcance: 'Dejar este dataset y preguntar de cualquier cosa',
  hola: 'Hola, soy Datito',
  hola_detalle: 'Preguntame sobre este dataset',
  que_hago: 'Te digo en qué dataset está un dato y abro sus archivos para buscarlo.',
  que_hago_detalle: 'Abro sus archivos y te digo lo que figura en sus filas.',
  puedo_decirte: 'Escribí tu pregunta. Puedo decirte:',
  puedo_dataset: 'En qué dataset está un dato',
  puedo_dataset_detalle: 'Qué dice este dataset y qué archivos tiene',
  puedo_filas: 'Lo que figura en las filas de sus archivos: nombres, lugares, fechas',
  campo: 'Escribí tu pregunta',
  enviar: 'Preguntar',
  no_datos_personales: 'No escribas datos personales.',
  puede_equivocarse: 'Datito puede equivocarse: mirá siempre el dataset.',
  como_usamos: 'Cómo usamos tus preguntas',
  privacidad: 'Datito responde con Claude, un modelo de inteligencia artificial de la empresa Anthropic. No te pedimos tu nombre y no '
    + 'guardamos tu dirección de conexión: para el límite de preguntas usamos un contador anónimo que se borra a los dos días. Si Datito '
    + 'no encuentra lo que buscás, si le pedís una cuenta o si marcás que no te sirvió, guardamos tu pregunta, el archivo que leyó y lo '
    + 'que buscó en él durante 90 días para saber qué datos faltan en el portal. Antes de guardarla le tapamos los correos y los números '
    + 'largos, como documentos y teléfonos, pero no los nombres ni las direcciones: no los escribas. Anthropic borra las preguntas a los '
    + '30 días y no las usa para entrenar sus modelos.',
  memoria: 'Me acuerdo de lo último que hablamos mientras esto esté abierto',
  ya_no_me_acuerdo: 'De acá para arriba ya no me acuerdo',
  preguntaste: 'Preguntaste: ',
  buscando: 'Datito está buscando…',
  redactado: 'Redactado con IA',
  sigo_con: 'Sigo con:',
  ver_en_el_portal: 'Ver en el portal',
  abrir_el_archivo: 'Abrir el archivo',
  // La fuente de la tarjeta (spec 2026-12-03-datito-mejoras-entrega-1, secciones 5 y 7): el renglón del archivo («XLSX, cargado en
  // el portal el 13/11/2026»), los botones de los archivos del dataset con su nombre accesible («2025, buscar en este archivo: …»)
  // y, en el globo del turno de «Buscar en este», «En: <nombre del archivo>»
  cargado_el: 'cargado en el portal el',
  archivos_del_dataset: 'Archivos de este dataset',
  buscar_en_este_archivo: 'buscar en este archivo',
  este_archivo: 'el archivo de esta respuesta',
  en_archivo: 'En:',
  otra_pestana: ' (se abre en otra pestaña)',
  fila_del_archivo: 'Fila del archivo',
  filas_del_archivo: 'Filas del archivo',
  pedir_que_se_publique: 'Pedir que se publique',
  te_sirvio: '¿Te sirvió?',
  si: 'Sí',
  no: 'No',
  gracias_si: 'Gracias por avisar.',
  gracias_no: 'Gracias. Lo anotamos para mejorar.',
  ir_al_buscador: 'Ir al buscador',
  vacio_titulo: '¿Y si le preguntás a Datito?',
  vacio_texto: 'La lista busca en el título, el área y la descripción. Datito busca también adentro de los archivos y entiende otras '
    + 'formas de decirlo.',
  largo: 'Escribí una pregunta de hasta 300 caracteres.',
  sin_conexion: 'Datito no puede responder ahora. Probá más tarde o usá el buscador de Datasets.'
});

// Íconos de Lucide (los trazos; el <svg> lo pone datitoSvg)
const ICONOS_DE_DATITO = Object.freeze({
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  nuevo: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  enviar: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  escudo: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  abajo: '<path d="m6 9 6 6 6-6"/>',
  derecha: '<path d="m9 18 6-6-6-6"/>',
  archivo: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h2"/><path d="M14 13h2"/><path d="M8 17h2"/><path d="M14 17h2"/>',
  afuera: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  tilde: '<path d="M20 6 9 17l-5-5"/>',
  brillo: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
  lupa: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  base: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/>',
  sigue: '<path d="m15 10 5 5-5 5"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/>',
  megafono: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  persona: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  si: '<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/>',
  no: '<path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/>'
});

// El isotipo: el globo con el gráfico, los mismos trazos que img/datito-logo.svg (sin la palabra). Decorativo: el nombre lo dicen
// el texto de al lado o el alt del logo. El tamaño lo pone datito.css según dónde va; las clases de los trazos dejan pasarlo a
// blanco sobre un botón en tinta
const ISOTIPO = '<svg class="dt-isotipo" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" width="32" height="32" '
  + 'viewBox="74 12 430 458">'
  + '<path class="dt-rayo" fill="#d5c6af" d="M 394.91 77.73 A 12.42 12.42 0.0 0 1 379.19 85.57 L 378.15 85.22 A 12.42 12.42 0.0 0 1 370.31 69.50 L 385.13 25.23 A 12.42 12.42 0.0 0 1 400.85 17.39 L 401.89 17.74 A 12.42 12.42 0.0 0 1 409.73 33.46 L 394.91 77.73 Z"/>'
  + '<path class="dt-rayo" fill="#d5c6af" d="M 430.54 106.12 A 12.59 12.59 0.0 0 1 412.76 107.02 L 412.28 106.59 A 12.59 12.59 0.0 0 1 411.38 88.81 L 444.78 51.84 A 12.59 12.59 0.0 0 1 462.56 50.94 L 463.04 51.37 A 12.59 12.59 0.0 0 1 463.94 69.15 L 430.54 106.12 Z"/>'
  + '<path class="dt-tinta" fill="#14324a" d="M 122.06 373.50 C 63.65 306.56 79.28 208.88 136.38 146.98 Q 189.06 89.89 267.22 83.47 Q 306.83 80.22 343.59 92.63 C 386.54 107.14 419.00 141.00 432.30 184.21 C 451.58 246.85 437.39 312.52 396.37 363.36 C 365.62 401.47 321.39 427.41 272.28 431.48 Q 233.69 434.67 193.87 422.69 Q 159.86 440.59 118.00 462.58 Q 112.23 465.61 109.03 465.61 Q 104.10 465.60 100.60 461.67 Q 96.34 456.89 98.43 450.20 Q 112.87 403.88 122.06 373.50 Z M 135.86 422.64 Q 149.90 415.28 185.67 396.44 C 189.02 394.67 193.23 393.55 196.53 394.69 C 241.58 410.23 292.33 409.20 333.30 383.76 Q 360.82 366.67 381.19 338.53 Q 422.28 281.74 411.50 212.87 C 409.49 200.00 405.50 187.19 399.92 175.58 C 381.13 136.49 346.00 116.11 303.58 111.37 C 253.12 105.73 202.25 120.73 165.04 155.81 C 109.39 208.26 88.44 302.12 148.13 361.72 A 6.97 6.76 -81.3 0 1 149.50 363.65 C 151.00 366.82 151.24 369.80 150.46 372.49 Q 143.46 396.64 135.86 422.64 Z"/>'
  + '<path class="dt-rayo" fill="#d5c6af" d="M 498.60 113.22 A 12.45 12.45 0.0 0 1 492.18 129.62 L 453.36 146.57 A 12.45 12.45 0.0 0 1 436.97 140.15 L 436.64 139.40 A 12.45 12.45 0.0 0 1 443.06 123.00 L 481.88 106.05 A 12.45 12.45 0.0 0 1 498.27 112.47 L 498.60 113.22 Z"/>'
  + '<path class="dt-tinta" fill="#14324a" d="M 279.43 201.39 C 295.83 191.86 312.51 182.37 329.22 172.64 C 326.09 161.29 331.29 150.92 341.83 147.25 C 348.57 144.90 355.66 146.31 361.11 150.91 C 371.10 159.36 369.88 175.54 359.18 182.62 C 351.54 187.67 341.97 187.23 334.95 181.11 L 282.45 211.43 C 282.90 223.07 274.17 231.93 262.91 232.24 Q 253.82 232.48 246.89 224.91 L 204.83 249.19 Q 207.43 263.18 197.22 270.89 C 191.26 275.38 182.24 276.12 175.83 272.14 Q 163.98 264.77 166.53 250.54 C 167.64 244.37 172.45 238.59 178.65 236.32 Q 189.46 232.37 199.44 240.43 L 242.61 215.51 C 241.01 203.67 248.76 193.20 260.67 192.14 C 268.44 191.45 274.78 195.03 279.43 201.39 Z"/>'
  + '<path class="dt-verde" fill="#85a490" d="M 344.10 358.33 C 341.89 360.30 339.78 361.95 336.84 362.04 Q 327.24 362.36 318.05 361.91 C 312.96 361.66 309.14 357.68 308.20 352.54 Q 307.85 350.63 307.85 344.93 Q 307.86 253.78 307.85 237.73 Q 307.84 229.04 309.42 226.03 C 312.60 219.93 317.44 218.12 324.65 218.34 Q 329.40 218.49 347.89 218.30 C 357.00 218.21 362.76 218.96 366.44 226.59 Q 367.65 229.10 367.66 236.09 Q 367.67 315.16 367.64 329.75 Q 367.63 333.83 365.09 336.83 Q 355.72 347.92 344.10 358.33 Z"/>'
  + '<path class="dt-verde" fill="#85a490" d="M 245.69 362.15 A 11.50 11.50 0.0 0 1 234.17 350.67 L 234.04 272.98 A 15.35 14.82 89.9 0 1 248.83 257.61 L 278.71 257.55 A 15.35 14.82 89.9 0 1 293.56 272.88 L 293.69 350.57 A 11.50 11.50 0.0 0 1 282.21 362.09 L 245.69 362.15 Z"/>'
  + '<path class="dt-verde" fill="#85a490" d="M 172.49 362.14 A 11.68 11.68 0.0 0 1 160.81 350.46 L 160.81 308.73 A 14.53 14.20 90.0 0 1 175.01 294.20 L 206.21 294.20 A 14.53 14.20 90.0 0 1 220.41 308.73 L 220.41 350.46 A 11.68 11.68 0.0 0 1 208.73 362.14 L 172.49 362.14 Z"/>'
  + '</svg>';

// ====================
// PIEZAS (puras)
// ====================

// Todo texto del servidor pasa por acá: también un número (Utils.escapeHtml(0) da '')
function datitoEsc(valor) {
  return valor === null || valor === undefined ? '' : Utils.escapeHtml(String(valor));
}

function datitoSvg(trazos, tam = 18) {
  return `<svg aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" width="${tam}" height="${tam}" viewBox="0 0 24 24" `
    + `fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${trazos}</svg>`;
}

// Un enlace de afuera (el portal, un archivo) solo si es https://; la ficha, solo dataset.html?id=N
function datitoDeAfuera(url) {
  return typeof url === 'string' && DE_AFUERA_DE_DATITO.test(url) ? url : null;
}

function datitoFicha(url) {
  return typeof url === 'string' && FICHA_DE_DATITO.test(url) ? url : null;
}

// dd/mm/aaaa, cortada como texto (Utils.fechaCorta), o null si no es una fecha
function datitoFecha(valor) {
  return Utils.soloFecha(valor) ? Utils.fechaCorta(valor) : null;
}

// Un enlace de afuera, en otra pestaña; nada si la URL no es https://
function datitoEnlaceDeAfuera(url, texto, icono) {
  const segura = datitoDeAfuera(url);
  if (!segura) return '';
  return `<a class="dt-enlace" href="${datitoEsc(segura)}" target="_blank" rel="noopener noreferrer">${datitoSvg(icono, 15)}${texto}`
    + `<span class="solo-lectores">${TEXTOS_DEL_PANEL.otra_pestana}</span></a>`;
}

// La cabeza de una tarjeta: el isotipo y «Datito» y, si viene, «Sigo con». «Redactado con IA» va al pie (datitoPieDeTarjeta)
function datitoCabeza({ sigueCon = null } = {}) {
  const T = TEXTOS_DEL_PANEL;
  return `<div class="dt-tarjeta-cabeza"><span class="dt-firma">${ISOTIPO}<strong>Datito</strong></span>`
    + (typeof sigueCon === 'string' && sigueCon
      ? `<span class="dt-sigue">${datitoSvg(ICONOS_DE_DATITO.sigue, 14)}${T.sigo_con} ${datitoEsc(sigueCon)}</span>` : '')
    + '</div>';
}

// Una fila del archivo como lista «columna, valor». Una celda vacía (null, undefined o solo espacios) no se lista; el 0 es un
// valor. Una celda sin columna tampoco. Sin ningún valor, nada
function datitoFila(columnas, fila) {
  const pares = columnas.map((columna, i) => {
    const valor = fila[i] === null || fila[i] === undefined ? '' : String(fila[i]).trim();
    return valor === '' ? '' : `<div><dt>${datitoEsc(columna)}</dt><dd>${datitoEsc(valor)}</dd></div>`;
  }).join('');
  return pares ? `<dl class="dt-fila">${pares}</dl>` : '';
}

/**
 * Las filas que usó la respuesta (spec 2026-12-03-datito-mejoras-entrega-1, sección 7), a la vista y cada una como lista «columna,
 * valor», nunca como tabla de costado (tampoco en la computadora): de 1 a 3, abiertas bajo el rótulo chico «Fila del archivo» o
 * «Filas del archivo»; con más, plegadas en un desplegable cerrado «Filas del archivo (N)». El rótulo y la cantidad se arman acá:
 * son fijos por la cantidad de un arreglo que ya llegó, no una regla. Una fila sin ningún valor no se muestra ni se cuenta.
 */
function htmlDeFilas(datos) {
  const T = TEXTOS_DEL_PANEL;
  const columnas = Array.isArray(datos?.columnas) ? datos.columnas : [];
  const filas = Array.isArray(datos?.filas) ? datos.filas.filter(Array.isArray) : [];
  const listas = filas.map(fila => datitoFila(columnas, fila)).filter(Boolean);
  if (listas.length === 0) return '';
  if (listas.length <= FILAS_ABIERTAS_DE_DATITO) {
    return `<div class="dt-filas-abiertas"><p class="dt-mini">${listas.length === 1 ? T.fila_del_archivo : T.filas_del_archivo}</p>`
      + `${listas.join('')}</div>`;
  }
  return `<details class="dt-filas"><summary>${datitoSvg(ICONOS_DE_DATITO.archivo, 16)}<span>${T.filas_del_archivo} (${listas.length})</span>`
    + `${datitoSvg(ICONOS_DE_DATITO.abajo, 16)}</summary><div class="dt-filas-adentro">${listas.join('')}</div></details>`;
}

// Un texto del servidor sin los espacios de los extremos, o '' si no es un texto
function datitoTexto(valor) {
  return typeof valor === 'string' ? valor.trim() : '';
}

// Los formatos de un archivo del dataset, como se dicen: «XLSX», «XLSX y CSV», «XLSX, CSV y ODS»; sin ninguno, ''
function datitoFormatos(formatos) {
  const lista = Array.isArray(formatos) ? formatos.map(datitoTexto).filter(Boolean) : [];
  return lista.length < 2 ? (lista[0] ?? '') : `${lista.slice(0, -1).join(', ')} y ${lista.at(-1)}`;
}

// Los archivos del dataset que van como botones (`archivos_del_dataset`): los que traen un id (el que manda «Buscar en este») y un
// rótulo o un nombre (lo que dice el botón)
function datitoArchivosConBoton(archivos) {
  if (!Array.isArray(archivos)) return [];
  return archivos.filter(archivo => archivo && typeof archivo === 'object' && datitoTexto(archivo.id) !== ''
    && (datitoTexto(archivo.rotulo) !== '' || datitoTexto(archivo.nombre) !== ''));
}

/**
 * Un botón de los archivos del dataset: dice su rótulo (lo arma el servidor: el período o el nombre). El nombre accesible y el title
 * empiezan con ese rótulo (WCAG 2.5.3: quien lo nombra por lo que ve, lo encuentra) y siguen con qué es y el nombre entero con los
 * formatos: «2025, buscar en este archivo: <nombre> (XLSX y CSV)». El de esta respuesta va relleno, con el tilde,
 * aria-pressed="true", «<rótulo>, el archivo de esta respuesta: …» y sin acción; los otros, con la lupa, aria-pressed="false" y lo
 * que lee el clic delegado del panel (data-dt="buscar-en" y data-recurso).
 */
function datitoBotonDeArchivo(archivo) {
  const T = TEXTOS_DEL_PANEL;
  const nombre = datitoTexto(archivo.nombre) || datitoTexto(archivo.rotulo);
  const rotulo = datitoTexto(archivo.rotulo) || nombre;
  const formatos = datitoFormatos(archivo.formatos);
  const completo = formatos ? `${nombre} (${formatos})` : nombre;
  if (archivo.este === true) {
    const delLeido = datitoEsc(`${rotulo}, ${T.este_archivo}: ${completo}`);
    return `<button type="button" class="dt-chip" aria-pressed="true" aria-label="${delLeido}" title="${delLeido}">`
      + `${datitoSvg(ICONOS_DE_DATITO.tilde, 15)}<span>${datitoEsc(rotulo)}</span></button>`;
  }
  const buscar = datitoEsc(`${rotulo}, ${T.buscar_en_este_archivo}: ${completo}`);
  return `<button type="button" class="dt-chip" aria-pressed="false" data-dt="buscar-en" data-recurso="${datitoEsc(archivo.id)}" `
    + `aria-label="${buscar}" title="${buscar}">${datitoSvg(ICONOS_DE_DATITO.lupa, 15)}<span>${datitoEsc(rotulo)}</span></button>`;
}

// El renglón del archivo de la respuesta: «XLSX, cargado en el portal el 13/11/2026». Si ningún botón lo marca (un solo archivo en
// el dataset, o la lectura ocupada), también su nombre: «<nombre> (XLSX), cargado en el portal el …». Sin formato ni fecha, nada
function datitoRenglonDelArchivo(archivo, { conNombre = false } = {}) {
  const T = TEXTOS_DEL_PANEL;
  const formato = datitoTexto(archivo.formato);
  const nombre = conNombre ? datitoTexto(archivo.nombre) || formato : '';
  const que = nombre
    ? `<strong>${datitoEsc(nombre)}</strong>${nombre !== formato && formato ? ` (${datitoEsc(formato)})` : ''}`
    : datitoEsc(formato);
  const fecha = datitoFecha(archivo.cargado);
  if (!que && !fecha) return '';
  let texto = que;
  if (fecha) texto = que ? `${que}, ${T.cargado_el} ${fecha}` : `${T.cargado_el.charAt(0).toUpperCase()}${T.cargado_el.slice(1)} ${fecha}`;
  return `<p class="dt-fuente-archivo">${nombre ? datitoSvg(ICONOS_DE_DATITO.archivo, 15) : ''}<span>${texto}</span></p>`;
}

/**
 * La fuente de la respuesta, en una pieza (spec 2026-12-03-datito-mejoras-entrega-1, sección 7): el título del dataset, enlazado a
 * su ficha del RPAD; los botones de sus archivos, si hay más de uno; el renglón del archivo; y «Abrir el archivo», «Ver en el
 * portal» (los dos solo https://) y la insignia de estado con las etiquetas públicas de hoy. Sin el área ni la fecha del dataset:
 * la tarjeta tenía dos «Cargado en el portal» con fechas distintas. Sin dataset, nada.
 */
function datitoFuente({ dataset = null, archivo = null, archivos = [] } = {}) {
  if (!dataset || typeof dataset !== 'object') return '';
  const T = TEXTOS_DEL_PANEL;
  const ficha = datitoFicha(dataset.url_ficha);
  const titulo = ficha
    ? `<a class="dt-fuente-titulo" href="${datitoEsc(ficha)}">${datitoEsc(dataset.titulo)}</a>`
    : `<span class="dt-fuente-titulo">${datitoEsc(dataset.titulo)}</span>`;
  const conBoton = datitoArchivosConBoton(archivos);
  const botones = conBoton.length > 1
    ? `<div class="dt-chips" role="group" aria-label="${T.archivos_del_dataset}">${conBoton.map(datitoBotonDeArchivo).join('')}</div>`
    : '';
  const marcado = botones !== '' && conBoton.some(renglon => renglon.este === true);
  const conArchivo = Boolean(archivo) && typeof archivo === 'object';
  const insignia = dataset.estado
    ? `<span class="badge ${Utils.getEstadoClase(dataset.estado)}">${datitoEsc(Utils.getEstadoTexto(dataset.estado))}</span>` : '';
  const acciones = (conArchivo ? datitoEnlaceDeAfuera(archivo.url, T.abrir_el_archivo, ICONOS_DE_DATITO.archivo) : '')
    + datitoEnlaceDeAfuera(dataset.url_portal, T.ver_en_el_portal, ICONOS_DE_DATITO.afuera) + insignia;
  return '<div class="dt-fuente">'
    + `<p class="dt-fuente-dataset"><span class="dt-dataset-icono">${datitoSvg(ICONOS_DE_DATITO.base, 16)}</span>${titulo}</p>`
    + botones
    + (conArchivo ? datitoRenglonDelArchivo(archivo, { conNombre: !marcado }) : '')
    + (acciones ? `<p class="dt-fuente-acciones">${acciones}</p>` : '')
    + '</div>';
}

// Los parecidos (no_esta y respaldo): cada uno va a su ficha; sin ficha, al portal en otra pestaña; sin ninguno de los dos, sin
// enlace. El encabezado, solo si el servidor lo manda (Ruling 47: el respaldo no lo trae)
function datitoParecidos(parecidos, titulo) {
  const items = parecidos.filter(p => p && typeof p === 'object').map(parecido => {
    const ficha = datitoFicha(parecido.url_ficha);
    const portal = ficha ? null : datitoDeAfuera(parecido.url_portal);
    const texto = `<span class="dt-dataset-icono">${datitoSvg(ICONOS_DE_DATITO.base, 16)}</span><span class="dt-dataset-texto">`
      + `<span class="dt-dataset-titulo">${datitoEsc(parecido.titulo)}</span>`
      + (parecido.area ? `<span class="dt-dataset-area">${datitoEsc(parecido.area)}</span>` : '')
      + (portal ? `<span class="solo-lectores">${TEXTOS_DEL_PANEL.otra_pestana}</span>` : '')
      + '</span>';
    if (ficha) return `<a class="dt-dataset dt-dataset-enlace" href="${datitoEsc(ficha)}">${texto}${datitoSvg(ICONOS_DE_DATITO.derecha, 16)}</a>`;
    if (portal) {
      return `<a class="dt-dataset dt-dataset-enlace" href="${datitoEsc(portal)}" target="_blank" rel="noopener noreferrer">${texto}`
        + `${datitoSvg(ICONOS_DE_DATITO.afuera, 16)}</a>`;
    }
    return `<div class="dt-dataset">${texto}</div>`;
  }).join('');
  if (!items) return '';
  return '<div class="dt-parecidos">' + (typeof titulo === 'string' && titulo ? `<p class="dt-mini">${datitoEsc(titulo)}</p>` : '')
    + `<div class="dt-lista-datasets">${items}</div></div>`;
}

// «¿Te sirvió? Sí / No»: los botones; la marca y la pregunta las guarda el panel, no el HTML
function datitoSirvio() {
  const T = TEXTOS_DEL_PANEL;
  return `<div class="dt-sirvio" role="group" aria-label="${T.te_sirvio}"><span aria-hidden="true">${T.te_sirvio}</span>`
    + `<button type="button" class="dt-voto" data-dt="sirvio" data-valor="si">${datitoSvg(ICONOS_DE_DATITO.si, 15)}${T.si}</button>`
    + `<button type="button" class="dt-voto" data-dt="sirvio" data-valor="no">${datitoSvg(ICONOS_DE_DATITO.no, 15)}${T.no}</button></div>`;
}

// El pie de la tarjeta, tras una línea fina: «Redactado con IA» a la izquierda (solo con el true literal: la frase la escribió el
// modelo) y «¿Te sirvió?» a la derecha (solo con la marca). Sin ninguno de los dos, nada
function datitoPieDeTarjeta({ ia = false, conVoto = false } = {}) {
  const pie = (ia === true ? `<span class="dt-redactado">${datitoSvg(ICONOS_DE_DATITO.brillo, 13)}${TEXTOS_DEL_PANEL.redactado}</span>` : '')
    + (conVoto === true ? datitoSirvio() : '');
  return pie ? `<div class="dt-pie-tarjeta">${pie}</div>` : '';
}

/**
 * La tarjeta de una respuesta 200 de POST /api/datito/preguntar, de arriba a abajo (spec 2026-12-03-datito-mejoras-entrega-1,
 * sección 7): la cabeza (el isotipo y «Datito»), la frase, las filas, la fuente, los parecidos, «¿Querés que se publique?» con el
 * enlace a Contacto, el botón que suelta el alcance y el pie. Sin marca (fuera de tema, la lectura ocupada), sin «¿Te sirvió?».
 * Todo lo del servidor, escapado.
 */
function htmlDeRespuesta(respuesta) {
  const r = respuesta && typeof respuesta === 'object' ? respuesta : {};
  const textos = r.textos && typeof r.textos === 'object' ? r.textos : {};
  const T = TEXTOS_DEL_PANEL;
  return [
    datitoCabeza({ sigueCon: r.sigue_con }),
    `<p class="dt-texto">${datitoEsc(r.texto)}</p>`,
    htmlDeFilas(r.filas),
    datitoFuente({ dataset: r.dataset, archivo: r.archivo, archivos: r.archivos_del_dataset }),
    Array.isArray(r.parecidos) ? datitoParecidos(r.parecidos, textos.parecidos) : '',
    typeof textos.publicar === 'string' && textos.publicar
      ? `<div class="dt-publicar">${datitoSvg(ICONOS_DE_DATITO.megafono, 22)}<p>${datitoEsc(textos.publicar)}</p>`
        + `<a class="btn-tinta btn-chico" href="contacto.html">${T.pedir_que_se_publique}</a></div>` : '',
    typeof textos.soltar === 'string' && textos.soltar
      ? `<button type="button" class="btn-borde btn-chico dt-soltar" data-dt="soltar">${datitoEsc(textos.soltar)}</button>` : '',
    datitoPieDeTarjeta({ ia: r.redactado_por_ia === true, conVoto: typeof r.respuesta_id === 'string' && r.respuesta_id !== '' })
  ].join('');
}

// Un aviso del servidor (el error de un 400, 404, 429, 503 o 500) o, sin respuesta legible, el de «no disponible»; con el cupo
// lleno en Datasets, «Ir al buscador»
function htmlDelAviso(texto, { buscador = false } = {}) {
  return `${datitoCabeza()}<p class="dt-texto">${datitoEsc(texto)}</p>`
    + (buscador ? `<button type="button" class="btn-borde btn-chico" data-dt="al-buscador">${TEXTOS_DEL_PANEL.ir_al_buscador}</button>` : '');
}

/**
 * La bienvenida, sin preguntas armadas (decisión del usuario): «Hola, soy Datito» (en el detalle, «Preguntame sobre este
 * dataset»), qué hace y dos renglones de lo que puede decir, que no son botones.
 */
function htmlDeBienvenida({ alcance = null } = {}) {
  const T = TEXTOS_DEL_PANEL;
  const conAlcance = Boolean(alcance);
  return `<div class="dt-hola"><div class="dt-logo-hola" aria-hidden="true">${ISOTIPO}</div>`
    + `<h3>${conAlcance ? T.hola_detalle : T.hola}</h3><p>${conAlcance ? T.que_hago_detalle : T.que_hago}</p></div>`
    + `<p class="dt-mini dt-puedo">${T.puedo_decirte}</p><ul class="dt-puede">`
    + `<li>${datitoSvg(ICONOS_DE_DATITO.lupa, 15)}<span>${conAlcance ? T.puedo_dataset_detalle : T.puedo_dataset}</span></li>`
    + `<li>${datitoSvg(ICONOS_DE_DATITO.persona, 15)}<span>${T.puedo_filas}</span></li></ul>`;
}

// El aviso del cupo que manda el servidor (Rulings 41 y 46: «Te quedan N…» y, con la última, «Llegaste a…»), escapado, o null.
// El navegador no cuenta
function textoDelCupo(cupo) {
  const aviso = cupo && typeof cupo === 'object' ? cupo.aviso : null;
  return typeof aviso === 'string' && aviso !== '' ? Utils.escapeHtml(aviso) : null;
}

// Un texto recortado a `tope` caracteres, contados con Array.from (un emoji es uno), sin los espacios de los extremos
function datitoRecortar(texto, tope) {
  return typeof texto === 'string' ? Array.from(texto.trim()).slice(0, tope).join('').trim() : '';
}

// El largo de una pregunta, como lo cuenta el servidor
function largoDeLaPregunta(texto) {
  return Array.from(String(texto ?? '').trim()).length;
}

// Un dataset_id del servidor: un entero positivo
function datitoEsDataset(valor) {
  return Number.isSafeInteger(valor) && valor > 0;
}

// El id de un archivo del portal como lo acepta el servidor (esIdDeRecurso de services/datitoReglas.js): un texto de 1 a 64
// caracteres contados con Array.from, tal cual, sin recortar
function datitoEsRecurso(valor) {
  return typeof valor === 'string' && valor.length > 0 && Array.from(valor).length <= TOPE_DEL_RECURSO_DE_DATITO;
}

/**
 * La memoria que va en el pedido (spec 2.2 y spec 2026-12-03-datito-mejoras-entrega-1, sección 5): los últimos 3 turnos,
 * `{ pregunta, respuesta, dataset_id, recurso_id }`, recortados a los topes del servidor. Un turno sin pregunta o sin respuesta no
 * va (el servidor rechazaría toda la memoria); un dataset_id que no es un entero positivo va null, y un recurso_id (el archivo que
 * leyó esa respuesta) que no es un texto de 1 a 64 caracteres, también.
 */
function memoriaParaEnviar(turnos) {
  if (!Array.isArray(turnos)) return [];
  return turnos
    .map(turno => ({
      pregunta: datitoRecortar(turno?.pregunta, TOPES_DE_DATITO.pregunta),
      respuesta: datitoRecortar(turno?.respuesta, TOPES_DE_DATITO.respuesta),
      dataset_id: datitoEsDataset(turno?.dataset_id) ? turno.dataset_id : null,
      recurso_id: datitoEsRecurso(turno?.recurso_id) ? turno.recurso_id : null
    }))
    .filter(turno => turno.pregunta !== '' && turno.respuesta !== '')
    .slice(-TOPES_DE_DATITO.memoria);
}

// El cuerpo de POST /api/datito/preguntar: con alcance (el detalle), su dataset_id; con `archivo` («Buscar en este»: `{ dataset_id,
// recurso_id }`), esos dos en lugar del alcance, solo en este pedido
function cuerpoDelPedido({ pregunta, turnos, alcance = null, persona, archivo = null }) {
  let donde = {};
  if (archivo) donde = { dataset_id: archivo.dataset_id, recurso_id: archivo.recurso_id };
  else if (alcance) donde = { dataset_id: alcance.id };
  return { pregunta, memoria: memoriaParaEnviar(turnos), ...donde, persona };
}

// 32 caracteres hexadecimales al azar
function idAlAzar() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

// La pregunta, en el globo de quien pregunta; con «Buscar en este» (`en`, el nombre del archivo), «En: <nombre del archivo>» adentro
function htmlDePregunta(pregunta, { en = null } = {}) {
  const T = TEXTOS_DEL_PANEL;
  const archivo = datitoTexto(en);
  return `<p><span class="solo-lectores">${T.preguntaste}</span>${datitoEsc(pregunta)}</p>`
    + (archivo
      ? `<p class="dt-yo-en">${datitoSvg(ICONOS_DE_DATITO.archivo, 13)}<span>${T.en_archivo} <strong>${datitoEsc(archivo)}</strong></span></p>`
      : '');
}

// Mientras espera: «Datito está buscando…» con un esqueleto
function htmlDeLaEspera() {
  return `<div class="dt-esqueleto"><p class="dt-escribiendo"><span class="dt-puntos" aria-hidden="true"><i></i><i></i><i></i></span>`
    + `<span>${TEXTOS_DEL_PANEL.buscando}</span></p><div class="dt-hueso dt-hueso-1"></div><div class="dt-hueso dt-hueso-2"></div>`
    + '<div class="dt-hueso dt-hueso-3"></div><div class="dt-hueso dt-hueso-caja"></div></div>';
}

// Los tres puntitos de la memoria: uno lleno por cada pregunta que Datito recuerda
function htmlDePuntos(recordadas) {
  return Array.from({ length: TOPES_DE_DATITO.memoria }, (_, i) => (i < recordadas ? '<i class="dt-lleno"></i>' : '<i></i>')).join('');
}

// «Preguntando sobre: <título>», con la X que suelta el alcance
function htmlDelAlcance(alcance) {
  const T = TEXTOS_DEL_PANEL;
  return `<span class="dt-alcance-texto">${datitoSvg(ICONOS_DE_DATITO.base, 15)}<span>${T.preguntando_sobre} `
    + `<strong>${datitoEsc(alcance?.titulo)}</strong></span></span><button type="button" class="dt-icono-btn dt-icono-chico" `
    + `data-dt="soltar" aria-label="${T.soltar_alcance}">${datitoSvg(ICONOS_DE_DATITO.x, 15)}</button>`;
}

/**
 * El panel (spec 1, «El panel»): un diálogo con nombre (el logo, alt="Datito"); la cabecera con «Asistente con inteligencia
 * artificial», «Empezar de nuevo» (oculto hasta que hay charla) y cerrar; el alcance; la bienvenida y el hilo (aria-live); y el pie
 * compacto (spec 2026-12-03-datito-mejoras-entrega-1, sección 7): la memoria en una línea chica arriba del campo, el cupo, el campo
 * y, debajo, dos renglones chicos: «No escribas datos personales.» con «Cómo usamos tus preguntas» (desplegable) y «Datito puede
 * equivocarse…». Debajo de 768 px, con el foco en el campo, se pliega solo ese último (dt-se-pliega, en datito.css): el de los datos
 * personales queda a la vista justo cuando se escribe.
 */
function htmlDelPanel() {
  const T = TEXTOS_DEL_PANEL;
  const I = ICONOS_DE_DATITO;
  return '<header class="dt-panel-cabeza"><div class="dt-panel-nombre"><h2 id="dt-panel-titulo" tabindex="-1">'
    + `<img class="dt-logo-cabeza" src="img/datito-logo-recortado.svg" alt="Datito" width="96" height="40"></h2><p>${T.asistente}</p></div>`
    + `<button type="button" class="dt-boton-suave" data-dt="nuevo" hidden>${datitoSvg(I.nuevo, 15)}<span>${T.empezar_de_nuevo}</span></button>`
    + `<button type="button" class="dt-icono-btn" data-dt="cerrar" aria-label="${T.cerrar}">${datitoSvg(I.x, 20)}</button></header>`
    + '<div class="dt-alcance" hidden></div>'
    + '<div class="dt-cuerpo"><div class="dt-bienvenida"></div><div class="dt-hilo" aria-live="polite"></div></div>'
    + '<footer class="dt-panel-pie">'
    + `<p class="dt-memoria"><span class="dt-memoria-puntos" aria-hidden="true">${htmlDePuntos(0)}</span><span>${T.memoria}</span></p>`
    + '<p class="dt-cupo" role="status" hidden></p>'
    + `<form class="dt-form" novalidate><label class="solo-lectores" for="dt-entrada">${T.campo}</label>`
    + `<input type="text" id="dt-entrada" class="dt-entrada" placeholder="${T.campo}" autocomplete="off" enterkeyhint="send">`
    + `<button type="submit" class="dt-enviar" aria-label="${T.enviar}">${datitoSvg(I.enviar, 18)}</button></form>`
    + '<p class="dt-largo" role="alert" hidden></p>'
    + `<div class="dt-avisos"><p><span>${datitoSvg(I.escudo, 13)}${T.no_datos_personales}</span>`
    + `<button type="button" class="dt-link" data-dt="privacidad" aria-expanded="false" aria-controls="dt-privacidad">${T.como_usamos}</button></p>`
    + `<p class="dt-se-pliega"><span>${datitoSvg(I.info, 13)}${T.puede_equivocarse}</span></p>`
    + `<div class="dt-privacidad" id="dt-privacidad" hidden><p>${T.privacidad}</p></div></div>`
    + '</footer>';
}

// En Datasets, debajo de las herramientas: «¿No lo encontrás?…» con «Consultale a Datito»
function htmlDelLlamado() {
  const T = TEXTOS_DEL_PANEL;
  const corte = T.llamado.indexOf('?') + 1;
  return `<div class="dt-llamado dt-raiz">${ISOTIPO}<p><strong>${T.llamado.slice(0, corte)}</strong>${T.llamado.slice(corte)}</p>`
    + `<button type="button" class="btn-tinta btn-chico" data-dt="abrir">${T.consultale}</button></div>`;
}

// El botón flotante de Datasets (el <button> lo arma el panel)
function htmlDelFlotante() {
  return `${ISOTIPO}<span>${TEXTOS_DEL_PANEL.consultale}</span>`;
}

// En Datasets, cuando el buscador de siempre no encuentra nada: abre el panel con lo escrito en el buscador
function htmlDelVacio() {
  const T = TEXTOS_DEL_PANEL;
  return `<div class="dt-vacio dt-raiz"><div class="dt-logo-hola" aria-hidden="true">${ISOTIPO}</div><div class="dt-vacio-texto">`
    + `<h2>${T.vacio_titulo}</h2><p>${T.vacio_texto}</p>`
    + `<button type="button" class="btn-tinta" data-dt="abrir-con-busqueda">${ISOTIPO}${T.preguntale}</button></div></div>`;
}

// En la cabeza del detalle
function htmlDelBotonDelDetalle() {
  return `<button type="button" class="btn-borde dt-llamado-detalle dt-raiz" data-dt="abrir">${ISOTIPO}`
    + `${TEXTOS_DEL_PANEL.preguntale_detalle}</button>`;
}

// ====================
// EL PANEL EN LA PÁGINA (DOM y API)
// ====================

// Los elementos del panel, que se buscan una vez al armarlo
const datitoUi = {
  panel: null, titulo: null, cuerpo: null, bienvenida: null, hilo: null, alcance: null, form: null, entrada: null, enviar: null,
  largo: null, cupo: null, puntos: null, nuevo: null, privacidad: null, flotante: null
};

// La charla: los turnos que respondió (la memoria sale de los últimos 3; cada uno con el archivo que leyó y los del dataset, para
// «Buscar en este»), el alcance del detalle, si hay un pedido en curso y si el límite trabó el campo. `vuelta` sube al cerrar o al
// empezar de nuevo: la respuesta de un pedido de antes ya no se dibuja
const datitoCharla = {
  enDatasets: false, detalle: null, alcance: null, turnos: [], vuelta: 0, ocupado: false, trabado: false, persona: null, quienAbrio: null
};

// El JWT en el encabezado, si hay sesión (en el piloto, Datito existe solo para administración), nunca en la URL
function datitoEncabezados() {
  const encabezados = { 'Content-Type': 'application/json' };
  try {
    const token = typeof Auth !== 'undefined' ? Auth.getToken() : null;
    if (token) encabezados.Authorization = `Bearer ${token}`;
  } catch {
    // Sin almacenamiento, como un visitante
  }
  return encabezados;
}

// Un pedido a la API: { ok, status, json } (json null si la respuesta no es JSON). Tira si no hubo respuesta o, con `espera` (en
// milisegundos), si vence antes (un navegador sin AbortSignal.timeout espera lo que tarde)
async function datitoPedir(metodo, ruta, cuerpo, { espera = null } = {}) {
  const senal = espera !== null && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(espera) : null;
  const respuesta = await fetch(`${CONFIG.API_URL}${ruta}`, {
    method: metodo,
    headers: datitoEncabezados(),
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    ...(senal ? { signal: senal } : {})
  });
  const json = await respuesta.json().catch(() => null);
  return { ok: respuesta.ok, status: respuesta.status, json };
}

// El identificador de la persona: el guardado en este navegador o uno nuevo; si no se puede guardar, uno por carga de página
function datitoPersona() {
  if (datitoCharla.persona) return datitoCharla.persona;
  let persona = null;
  try {
    const guardada = localStorage.getItem(CLAVE_DE_LA_PERSONA);
    if (PERSONA_DE_DATITO.test(guardada ?? '')) persona = guardada;
  } catch {
    // Sin almacenamiento: uno por carga
  }
  if (!persona) {
    persona = idAlAzar();
    try {
      localStorage.setItem(CLAVE_DE_LA_PERSONA, persona);
    } catch {
      // Sin almacenamiento: uno por carga
    }
  }
  datitoCharla.persona = persona;
  return persona;
}

async function datitoEstaDisponible() {
  try {
    const { ok, json } = await datitoPedir('GET', '/datito/estado');
    return ok && json?.success === true && json?.data?.disponible === true;
  } catch {
    return false;
  }
}

// Al cargar Datasets o el detalle: si Datito está disponible para quien mira, arma el panel y los llamados
async function datitoIniciar() {
  const llamado = document.getElementById('datito-llamado');
  const vacio = document.getElementById('datito-vacio');
  const detalle = document.getElementById('datito-detalle');
  if (!llamado && !detalle) return;
  // En el detalle, el alcance es el id de la dirección (el mismo que lee dataset-detail.js)
  if (detalle) {
    const id = new URLSearchParams(globalThis.location?.search ?? '').get('id') ?? '';
    if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) return;
    datitoCharla.detalle = Number(id);
  }
  if (!(await datitoEstaDisponible())) return;

  datitoArmarPanel();
  if (llamado) {
    datitoCharla.enDatasets = true;
    datitoMostrarContenedor(llamado, htmlDelLlamado());
    if (vacio) datitoMostrarContenedor(vacio, htmlDelVacio());
    const flotante = document.createElement('button');
    flotante.type = 'button';
    flotante.className = 'dt-flotante dt-raiz';
    flotante.dataset.dt = 'abrir';
    flotante.innerHTML = htmlDelFlotante();
    flotante.addEventListener('click', datitoAlHacerClic);
    document.body.append(flotante);
    datitoUi.flotante = flotante;
  } else {
    datitoMostrarContenedor(detalle, htmlDelBotonDelDetalle());
  }
}

function datitoMostrarContenedor(contenedor, html) {
  contenedor.innerHTML = html;
  contenedor.classList.remove('hidden');
  contenedor.addEventListener('click', datitoAlHacerClic);
}

function datitoArmarPanel() {
  const panel = document.createElement('dialog');
  panel.id = 'datito-panel';
  panel.className = 'dt-panel dt-raiz';
  panel.setAttribute('aria-labelledby', 'dt-panel-titulo');
  panel.innerHTML = htmlDelPanel();
  document.body.append(panel);
  const de = (selector) => panel.querySelector(selector);
  Object.assign(datitoUi, {
    panel, titulo: de('#dt-panel-titulo'), cuerpo: de('.dt-cuerpo'), bienvenida: de('.dt-bienvenida'), hilo: de('.dt-hilo'),
    alcance: de('.dt-alcance'), form: de('.dt-form'), entrada: de('.dt-entrada'), enviar: de('.dt-enviar'), largo: de('.dt-largo'),
    cupo: de('.dt-cupo'), puntos: de('.dt-memoria-puntos'), nuevo: de('[data-dt="nuevo"]'), privacidad: de('.dt-privacidad')
  });
  panel.addEventListener('click', datitoAlHacerClic);
  panel.addEventListener('mousedown', datitoAlApretar);
  panel.addEventListener('submit', datitoAlEnviar);
  panel.addEventListener('close', datitoAlCerrar);
  // En el documento: Esc cierra también con el foco en la página de atrás (Ruling 50)
  document.addEventListener('keydown', datitoAlTeclear);
  datitoUi.entrada.addEventListener('input', () => { datitoUi.largo.hidden = true; });
}

// Más angosta que 768 px, el panel va a pantalla completa y es modal (el teléfono)
function datitoEsModal() {
  return !(globalThis.matchMedia?.('(min-width: 768px)').matches ?? true);
}

// Abre el panel (si ya está abierto, solo pone el texto). En el detalle, con el alcance del dataset y su título de la página. En
// una pantalla de 768 px o más, al costado y sin modal (la página sigue usable); más angosta, a pantalla completa y modal
function datitoAbrir({ texto = '', desde = null } = {}) {
  const { panel, entrada } = datitoUi;
  if (!panel) return;
  const modal = datitoEsModal();
  if (!panel.open) {
    datitoDestrabar();
    datitoCharla.quienAbrio = desde ?? document.activeElement;
    datitoCharla.alcance = datitoCharla.detalle
      ? { id: datitoCharla.detalle, titulo: document.getElementById('dataset-titulo')?.textContent?.trim() ?? '' }
      : null;
    datitoDibujarAlcance();
    datitoDibujarMemoria();
    if (modal) panel.showModal(); else panel.show();
    document.body.classList.add('dt-panel-abierto');
  }
  if (texto) entrada.value = texto;
  // En el teléfono, sin texto, el foco va al título: el teclado no tapa la bienvenida
  if (modal && !texto) datitoUi.titulo.focus();
  else entrada.focus();
}

// Al cerrar (la X o Esc): Datito se olvida de la charla y el foco vuelve a quien lo abrió
function datitoAlCerrar() {
  document.body.classList.remove('dt-panel-abierto');
  datitoOlvidar();
  datitoUi.entrada.value = '';
  datitoPonerCupo(null);
  const { quienAbrio } = datitoCharla;
  datitoCharla.quienAbrio = null;
  (quienAbrio?.isConnected ? quienAbrio : datitoUi.flotante)?.focus();
}

// Cerrar o empezar de nuevo: sin turnos ni pedido en curso (su respuesta ya no se dibuja), destrabado y con la bienvenida
function datitoOlvidar() {
  const ui = datitoUi;
  datitoCharla.turnos = [];
  datitoCharla.vuelta++;
  datitoCharla.ocupado = false;
  datitoDestrabar();
  ui.hilo.innerHTML = '';
  ui.largo.hidden = true;
  ui.nuevo.hidden = true;
  datitoDibujarBienvenida();
  ui.bienvenida.hidden = false;
  datitoDibujarMemoria();
}

// El límite (Ruling 63): con su tarjeta a la vista, el campo y el botón quedan trabados, y los archivos de las tarjetas («Buscar en
// este» también pregunta). Se destraban al empezar de nuevo o al volver a abrir el panel, con el hilo vacío: el navegador no cuenta
// horas, y si el límite sigue, el servidor responde con su 429 y se traba otra vez
function datitoTrabar() {
  datitoCharla.trabado = true;
  datitoUi.entrada.disabled = true;
  datitoUi.enviar.disabled = true;
  datitoUi.hilo.querySelectorAll('[data-dt="buscar-en"]').forEach((boton) => { boton.disabled = true; });
}

function datitoDestrabar() {
  datitoCharla.trabado = false;
  datitoUi.entrada.disabled = false;
  datitoUi.enviar.disabled = datitoCharla.ocupado;
}

function datitoEmpezarDeNuevo() {
  datitoOlvidar();
  datitoUi.entrada.focus();
}

// Preguntar de cualquier cosa: sin el alcance del detalle
function datitoSoltar() {
  datitoCharla.alcance = null;
  datitoDibujarAlcance();
  datitoUi.entrada.focus();
}

function datitoDibujarAlcance() {
  const { alcance } = datitoCharla;
  datitoUi.alcance.innerHTML = alcance ? htmlDelAlcance(alcance) : '';
  datitoUi.alcance.hidden = !alcance;
  datitoDibujarBienvenida();
}

function datitoDibujarBienvenida() {
  datitoUi.bienvenida.innerHTML = htmlDeBienvenida({ alcance: datitoCharla.alcance });
}

// Los puntitos y «De acá para arriba ya no me acuerdo», arriba del turno más viejo que Datito recuerda
function datitoDibujarMemoria() {
  const { turnos } = datitoCharla;
  datitoUi.puntos.innerHTML = htmlDePuntos(Math.min(turnos.length, TOPES_DE_DATITO.memoria));
  const primero = turnos.length - TOPES_DE_DATITO.memoria;
  turnos.forEach((turno, i) => { turno.corte.hidden = !(primero > 0 && i === primero); });
}

function datitoPonerCupo(html) {
  datitoUi.cupo.innerHTML = html ?? '';
  datitoUi.cupo.hidden = html === null;
}

// Deja a la vista el turno nuevo, desde la pregunta
function datitoAlVer(nodo) {
  if (datitoUi.cuerpo) datitoUi.cuerpo.scrollTop = Math.max(0, (nodo.offsetTop ?? 0) - 12);
}

// El turno nuevo: la marca de la memoria (oculta), la pregunta (con «En: …», si es de «Buscar en este») y la tarjeta con la espera
function datitoSumarTurno(pregunta, { en = null } = {}) {
  const nodo = document.createElement('div');
  nodo.className = 'dt-turno';
  const corte = document.createElement('p');
  corte.className = 'dt-corte';
  corte.textContent = TEXTOS_DEL_PANEL.ya_no_me_acuerdo;
  corte.hidden = true;
  const yo = document.createElement('div');
  yo.className = 'dt-yo';
  yo.innerHTML = htmlDePregunta(pregunta, { en });
  const tarjeta = document.createElement('div');
  tarjeta.className = 'dt-tarjeta dt-cargando';
  tarjeta.innerHTML = htmlDeLaEspera();
  nodo.append(corte, yo, tarjeta);
  datitoUi.hilo.append(nodo);
  datitoUi.bienvenida.hidden = true;
  datitoUi.nuevo.hidden = false;
  datitoAlVer(nodo);
  return { nodo, corte, tarjeta };
}

// Un 429 de los cupos (cupo_persona, cupo_conexion o cupo_sitio). El de la barrera de un minuto («Demasiados pedidos…») no trae
// código: no es el límite y no lleva «Ir al buscador» (Ruling 51)
function datitoEsDeCupo(status, json) {
  return status === 429 && typeof json?.codigo === 'string' && json.codigo.startsWith('cupo_');
}

// La tarjeta del límite, después de la respuesta a la última pregunta de la hora (Ruling 54): la misma que la del 429 del cupo,
// con el aviso del servidor y, en Datasets, «Ir al buscador»
function datitoSumarLimite(texto) {
  const nodo = document.createElement('div');
  nodo.className = 'dt-turno';
  const tarjeta = document.createElement('div');
  tarjeta.className = 'dt-tarjeta dt-tarjeta-aviso';
  tarjeta.innerHTML = htmlDelAviso(texto, { buscador: datitoCharla.enDatasets });
  nodo.append(tarjeta);
  datitoUi.hilo.append(nodo);
}

// La respuesta, en la tarjeta del turno. Un 200 entra en la memoria, con el archivo que leyó (`recurso_id`) y los del dataset (de
// ahí sale el nombre de «En: …» si se toca uno); un error (o nada legible) muestra su texto y no entra. Con `sinSoltar`, la tarjeta
// no ofrece «Preguntar de cualquier cosa»
function datitoMostrarRespuesta(turno, pregunta, respuesta, { sinSoltar = false } = {}) {
  const { ok, status, json } = respuesta ?? {};
  const datos = json?.data;
  if (ok && json?.success === true && datos && typeof datos === 'object') {
    turno.tarjeta.className = 'dt-tarjeta';
    turno.tarjeta.innerHTML = htmlDeRespuesta(sinSoltar ? { ...datos, textos: { ...datos.textos, soltar: null } } : datos);
    datitoCharla.turnos.push({
      pregunta, respuesta: typeof datos.texto === 'string' ? datos.texto : '', dataset_id: datos.dataset?.id ?? null,
      recurso_id: datos.archivo?.id ?? null, archivos: Array.isArray(datos.archivos_del_dataset) ? datos.archivos_del_dataset : [],
      respuesta_id: typeof datos.respuesta_id === 'string' ? datos.respuesta_id : null, corte: turno.corte
    });
    turno.nodo.dataset.turno = String(datitoCharla.turnos.length - 1);
    // «Al llegar al límite, una tarjeta» (spec 1): con la última de la hora, el aviso va en la tarjeta y no también en el renglón
    const aviso = datos.cupo?.aviso;
    if (datos.cupo?.quedan === 0 && typeof aviso === 'string' && aviso !== '') {
      datitoPonerCupo(null);
      datitoSumarLimite(aviso);
      datitoTrabar();
    } else {
      datitoPonerCupo(textoDelCupo(datos.cupo));
    }
  } else {
    const texto = typeof json?.error === 'string' && json.error ? json.error : TEXTOS_DEL_PANEL.sin_conexion;
    const deCupo = datitoEsDeCupo(status, json);
    turno.tarjeta.className = 'dt-tarjeta dt-tarjeta-aviso';
    turno.tarjeta.innerHTML = htmlDelAviso(texto, { buscador: deCupo && datitoCharla.enDatasets });
    // El 429 del cupo dice cuándo vuelve: el aviso anterior ya no vale, y el campo se traba con ese texto a la vista. El de la
    // barrera no traba: en un minuto se puede preguntar de nuevo
    if (deCupo) {
      datitoPonerCupo(null);
      datitoTrabar();
    }
  }
  datitoDibujarMemoria();
  datitoAlVer(turno.nodo);
}

/**
 * Una pregunta al servidor, escrita o de «Buscar en este» (`archivo`: `{ dataset_id, recurso_id }`; `en`, el nombre del archivo
 * para el globo; `botones`, los de los archivos de esa tarjeta): el mismo turno, la misma espera, el mismo cupo y los mismos
 * errores. Un pedido por vez: el botón de enviar y esos botones quedan deshabilitados hasta la respuesta (un doble Enter o un doble
 * clic manda uno solo); al volver, los botones se habilitan si la tarjeta sigue y el límite no trabó el campo.
 * En Datasets (sin alcance), «Buscar en este» manda el dataset solo en ese pedido: el panel sigue sin alcance y la tarjeta no ofrece
 * «Preguntar de cualquier cosa» (el servidor tampoco lo manda con un archivo pedido por la persona).
 */
async function datitoPreguntar(pregunta, { archivo = null, en = null, botones = [] } = {}) {
  const ui = datitoUi;
  datitoCharla.ocupado = true;
  ui.enviar.disabled = true;
  botones.forEach((boton) => { boton.disabled = true; });
  const { vuelta } = datitoCharla;
  const sinSoltar = archivo !== null && !datitoCharla.alcance;
  try {
    const cuerpo = cuerpoDelPedido({
      pregunta, turnos: datitoCharla.turnos, alcance: datitoCharla.alcance, persona: datitoPersona(), archivo
    });
    const turno = datitoSumarTurno(pregunta, { en });
    let respuesta = null;
    try {
      respuesta = await datitoPedir('POST', '/datito/preguntar', cuerpo, { espera: ESPERA_DE_DATITO_MS });
    } catch {
      respuesta = null;
    }
    // Se cerró o se empezó de nuevo mientras esperaba
    if (vuelta !== datitoCharla.vuelta) return;
    datitoMostrarRespuesta(turno, pregunta, respuesta, { sinSoltar });
  } finally {
    if (vuelta === datitoCharla.vuelta) {
      datitoCharla.ocupado = false;
      ui.enviar.disabled = datitoCharla.trabado;
    }
    botones.forEach((boton) => { if (boton.isConnected && !datitoCharla.trabado) boton.disabled = false; });
  }
}

// Enviar: trabado por el límite o con un pedido en curso, nada (lo que se escriba mientras espera queda en el campo); una pregunta
// de más de 300 caracteres no sale y se avisa con el texto del servidor
async function datitoAlEnviar(evento) {
  evento.preventDefault();
  const ui = datitoUi;
  if (datitoCharla.ocupado || datitoCharla.trabado) return;
  const pregunta = String(ui.entrada.value ?? '').trim();
  if (!pregunta) return;
  if (largoDeLaPregunta(pregunta) > TOPES_DE_DATITO.pregunta) {
    ui.largo.textContent = TEXTOS_DEL_PANEL.largo;
    ui.largo.hidden = false;
    return;
  }
  ui.largo.hidden = true;
  ui.entrada.value = '';
  await datitoPreguntar(pregunta);
}

/**
 * «Buscar en este» (spec 2026-12-03-datito-mejoras-entrega-1, sección 5): la pregunta y el dataset del turno de ese botón, leyendo el
 * archivo de data-recurso, como un turno nuevo con «En: <nombre>» (el nombre, de los archivos del dataset que guardó ese turno).
 * Con un pedido en curso o el límite trabado, nada; un botón de un turno que no está en la memoria o sin un recurso válido, tampoco.
 * Los botones de esa tarjeta se deshabilitan hasta la respuesta: el foco, si estaba en uno, va al campo, como después de escribir
 * una pregunta (en el teléfono, al título, como al abrir: el teclado no tapa la respuesta).
 */
async function datitoBuscarEn(boton) {
  if (datitoCharla.ocupado || datitoCharla.trabado) return;
  const turno = datitoCharla.turnos[Number(boton.closest('.dt-turno')?.dataset.turno)];
  const recurso = boton.dataset?.recurso;
  if (!turno || !datitoEsDataset(turno.dataset_id) || !datitoEsRecurso(recurso)) return;
  const renglon = datitoArchivosConBoton(turno.archivos).find((archivo) => archivo.id === recurso);
  const deLaTarjeta = [...(boton.closest('.dt-tarjeta')?.querySelectorAll('[data-dt="buscar-en"]') ?? [])];
  const botones = deLaTarjeta.includes(boton) ? deLaTarjeta : [boton, ...deLaTarjeta];
  if (botones.includes(document.activeElement)) (datitoEsModal() ? datitoUi.titulo : datitoUi.entrada)?.focus();
  // Sin await antes de acá: un segundo clic ya encuentra el pedido en curso
  await datitoPreguntar(turno.pregunta, {
    archivo: { dataset_id: turno.dataset_id, recurso_id: recurso },
    en: renglon ? datitoTexto(renglon.nombre) || datitoTexto(renglon.rotulo) : null,
    botones
  });
}

// «¿Te sirvió?»: un voto por respuesta, con su marca y la misma pregunta
async function datitoVotar(boton) {
  const caja = boton.closest('.dt-sirvio');
  const turno = datitoCharla.turnos[Number(boton.closest('.dt-turno')?.dataset.turno)];
  if (!caja || !turno?.respuesta_id) return;
  const botones = [...caja.querySelectorAll('button')];
  botones.forEach(b => { b.disabled = true; });
  const util = boton.dataset.valor === 'si';
  let respuesta = null;
  try {
    respuesta = await datitoPedir('POST', '/datito/sirvio', { respuesta_id: turno.respuesta_id, pregunta: turno.pregunta, util });
  } catch {
    respuesta = null;
  }
  if (respuesta?.ok && respuesta.json?.success === true) {
    caja.innerHTML = `<span class="dt-gracias" role="status">${datitoSvg(ICONOS_DE_DATITO.tilde, 15)}`
      + `${util ? TEXTOS_DEL_PANEL.gracias_si : TEXTOS_DEL_PANEL.gracias_no}</span>`;
  } else if (typeof respuesta?.json?.error === 'string' && respuesta.json.error) {
    caja.innerHTML = `<span class="dt-voto-aviso" role="status">${datitoEsc(respuesta.json.error)}</span>`;
  } else {
    // Sin respuesta: se puede probar de nuevo
    botones.forEach(b => { b.disabled = false; });
  }
}

// Esc cierra el panel, también con el foco en la página de atrás (no es modal: spec 1 y Ruling 50), salvo que haya otro diálogo
// modal abierto: ese Esc es suyo. En el teléfono el panel es el modal y su Esc es este (así no corre también el cancel nativo)
function datitoAlTeclear(evento) {
  const { panel } = datitoUi;
  if (evento.key !== 'Escape' || evento.defaultPrevented || !panel?.open || datitoHayOtroModal()) return;
  evento.preventDefault();
  panel.close();
}

function datitoHayOtroModal() {
  try {
    return [...document.querySelectorAll('dialog[open]')].some(dialogo => dialogo !== datitoUi.panel && dialogo.matches(':modal'));
  } catch {
    // Un navegador sin :modal
    return false;
  }
}

// En el teléfono, con el foco en el formulario (el campo o enviar), «Datito puede equivocarse…» está plegado (datito.css,
// :focus-within). Si el toque en enviar o en «Cómo usamos tus preguntas» le sacara el foco al formulario en el mousedown, el renglón
// volvería, el pie crecería y el control se correría antes del clic, que caería afuera (en Chrome de Android, el primer toque en
// «Cómo usamos…» no abría nada). Sin el cambio de foco nada se mueve: el clic llega, el foco queda donde estaba y Enter sigue
// enviando
function datitoAlApretar(evento) {
  if (!datitoUi.form?.contains?.(document.activeElement)) return;
  if (evento.target?.closest?.('.dt-enviar, [data-dt="privacidad"]')) evento.preventDefault();
}

function datitoAlHacerClic(evento) {
  const boton = evento.target?.closest?.('[data-dt]');
  if (!boton) return;
  const ui = datitoUi;
  switch (boton.dataset.dt) {
    case 'abrir':
      datitoAbrir({ desde: boton });
      break;
    case 'abrir-con-busqueda':
      datitoAbrir({ desde: boton, texto: document.getElementById('search')?.value.trim() ?? '' });
      break;
    case 'cerrar':
      ui.panel?.close();
      break;
    case 'nuevo':
      datitoEmpezarDeNuevo();
      break;
    case 'soltar':
      datitoSoltar();
      break;
    case 'privacidad': {
      const abierto = boton.getAttribute('aria-expanded') === 'true';
      boton.setAttribute('aria-expanded', String(!abierto));
      ui.privacidad.hidden = abierto;
      break;
    }
    case 'al-buscador': {
      // El foco va al buscador a través de quienAbrio: el evento close es una tarea, así que datitoAlCerrar corre después de
      // close() y un focus() directo acá lo perdería
      const buscador = document.getElementById('search');
      if (buscador) datitoCharla.quienAbrio = buscador;
      ui.panel?.close();
      break;
    }
    case 'sirvio':
      datitoVotar(boton);
      break;
    case 'buscar-en':
      datitoBuscarEn(boton);
      break;
    default:
      break;
  }
}

document.addEventListener('DOMContentLoaded', datitoIniciar);

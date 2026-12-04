// Pestaña Datito de Configuración (spec 2026-11-30-datito-en-datasets, 7): el estado (Apagado, Piloto o Público), si está la clave
// de la API, los tres límites de preguntas, el uso del mes y del mes anterior con el gasto estimado, los datasets más consultados y
// lo que falló, con «Borrar». Lo que arma HTML y lo que calcula es puro y va primero; lo que toca el DOM o la API, al final. Al
// cargarse solo declara (tests/datito-config-frontend.test.js lo carga en un vm). En configuracion.html va después de feriados.js:
// sus nombres de nivel superior no se repiten con los de config.js, auth.js, main.js, api.js, usuarios.js, areas.js ni feriados.js
// (un let o un const repetido rompe el segundo script entero, y una function repetida pisa la otra). Escucha solo dentro de
// #vista-datito, con su propio atributo (data-borrar-datito), y los ids que arma empiezan con dc-. #datito-anuncio es la única región
// viva de la vista: lo que se vuelve a dibujar no lleva aria-live.
// El servidor manda (GET y PUT /api/datito/config, DELETE /api/datito/fallidas/:id): las cifras, el gasto (en USD y sin redondear: acá
// solo se le da formato, Ruling 3), las fechas (cortadas como texto) y los mensajes de error se imprimen tal cual, escapados. La única
// copia es la de los rangos y los mensajes de los límites (Ruling 14), atada por paridad en el test: avisa antes de mandar, y el
// servidor valida igual.

// =====================================================
// Las constantes
// =====================================================

// Copia de RANGOS (services/datitoReglas.js), en su orden
const RANGOS_DE_DATITO = Object.freeze({
  persona_hora: Object.freeze([1, 100]), conexion_hora: Object.freeze([1, 1000]), sitio_dia: Object.freeze([1, 10000])
});
// Copia de los mensajes de los límites de MENSAJES_DE_LA_CONFIG (services/datitoReglas.js), con el punto de miles
const MENSAJES_DE_LIMITES_DATITO = Object.freeze({
  persona_hora: 'El límite tiene que ser un número entero entre 1 y 100.',
  conexion_hora: 'El límite tiene que ser un número entero entre 1 y 1.000.',
  sitio_dia: 'El límite tiene que ser un número entero entre 1 y 10.000.'
});
// Los tres estados (ESTADOS del servidor), con su nombre
const ESTADOS_DE_DATITO = Object.freeze([['apagado', 'Apagado'], ['piloto', 'Piloto'], ['publico', 'Público']]);
const ROTULOS_DE_LIMITES_DATITO = Object.freeze({
  persona_hora: 'Por persona, por hora', conexion_hora: 'Por conexión, por hora', sitio_dia: 'En todo el sitio, por día'
});
// Las filas del mes (las columnas de datito_uso que nombra la spec; las llamadas al modelo no), y después el gasto
const FILAS_DEL_MES_DATITO = Object.freeze([
  ['preguntas', 'Preguntas'],
  ['redactadas', 'Respuestas redactadas con IA'],
  ['errores', 'Errores'],
  ['archivos_no_leidos', 'Archivos no leídos'],
  ['votos_si', '«Sí» de «¿Te sirvió?»'],
  ['tokens_entrada', 'Tokens de entrada'],
  ['tokens_salida', 'Tokens de salida'],
  ['tokens_cache_escritura', 'Tokens escritos en la caché'],
  ['tokens_cache_lectura', 'Tokens leídos de la caché']
]);
// El motivo de una pregunta guardada: sin dataset y con dataset (el título va al final). Un no_esta con dataset es el que se preguntó
// en el detalle de ese dataset (spec 7)
const MOTIVOS_DE_DATITO = Object.freeze({
  no_esta: Object.freeze(['No está en el portal', 'No estaba en ']),
  sin_filas: Object.freeze(['No encontró filas', 'No encontró filas en ']),
  cuenta: Object.freeze(['Pide una cuenta', 'Pide una cuenta sobre ']),
  no_sirvio: Object.freeze(['No le sirvió la respuesta', 'No le sirvió la respuesta sobre '])
});
// Por qué no se pudo leer un archivo (MOTIVOS_DE_ARCHIVO del servidor, spec 2026-12-03-datito-mejoras-entrega-1, 6). `tamano` cubre lo
// bajado, lo descomprimido, el GeoJSON y la tabla: por eso no dice cuántos MB
const MOTIVOS_DE_ARCHIVO_DATITO = Object.freeze({
  tamano: 'Es demasiado grande para abrirlo',
  tiempo: 'Tardó más de 10 segundos',
  formato: 'No tiene el formato que dice el portal',
  roto: 'Está roto o no se pudo bajar',
  host: 'Está fuera del portal'
});
// Qué respondió Datito en una pregunta que no sirvió (RESPUESTAS_DE_DATITO del servidor: un contrato, queda en la base)
const RESPUESTAS_DE_DATITO_CONFIG = Object.freeze({
  filas: 'Respondió con filas del archivo',
  sin_filas: 'No encontró filas en el archivo',
  dataset: 'Mostró el dataset',
  sin_archivo: 'Mostró el dataset, sin un archivo para abrir',
  no_legible: 'No pudo abrir el archivo',
  no_esta: 'No lo encontró',
  cuenta: 'Mostró el archivo para bajar',
  sin_contexto: 'Pidió la pregunta completa',
  respaldo: 'Mostró lo más parecido'
});
// Los textos de la pestaña. Los de la spec (7) van tal cual
const TEXTOS_DE_DATITO_CONFIG = Object.freeze({
  ayuda_del_estado: 'Piloto: solo lo ve administración con la sesión iniciada.',
  con_clave: 'La clave de la API está cargada',
  sin_clave: 'Falta la clave de la API (variable ANTHROPIC_API_KEY en Setup Node.js App)',
  nota_del_gasto: 'Estimado, sin impuestos. El gasto real está en la Consola de Anthropic.',
  sin_consultados: 'En los últimos 30 días Datito no mostró ningún dataset.',
  sin_fallidas: 'No hay preguntas guardadas de los últimos 90 días.',
  sin_archivos_fallidos: 'No hubo archivos que no se pudieran leer en los últimos 90 días.',
  otra_pestana: ' (se abre en otra pestaña)',
  sin_cambios: 'No hay cambios para guardar.',
  guardado: 'Cambios guardados',
  borrada: 'Pregunta borrada.',
  error: 'No se pudo cargar la configuración de Datito. Probá de nuevo en unos minutos.',
  sesion: 'Tu sesión venció. Volvé a ingresar.',
  enlace_sesion: 'Volvé a ingresar.',
  sin_conexion: 'No se pudo conectar con el servidor. Probá de nuevo en unos minutos.'
});
// Íconos de Lucide (circle-check y triangle-alert), decorativos: el texto de al lado dice lo mismo
const ICONOS_DE_DATITO_CONFIG = Object.freeze({
  cargada: '<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>',
  falta: '<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>'
});
// Ícono de Lucide (external-link), decorativo: el texto para lectores de pantalla dice «se abre en otra pestaña»
const ICONO_AFUERA_DATITO = '<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';
const SPINNER_DE_DATITO = '<div class="loading"><div class="spinner"></div></div>';

// =====================================================
// Lo puro
// =====================================================

// Todo texto del servidor pasa por acá (un número también: Utils.escapeHtml(0) da '')
const escDatito = (valor) => Utils.escapeHtml(valor === null || valor === undefined ? '' : String(valor));
const textoDatito = (valor) => (valor === null || valor === undefined ? '' : String(valor));
const esObjetoDatito = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const esIdDatito = (valor) => Number.isSafeInteger(valor) && valor > 0;
// Un número del servidor con el punto de miles, o «—»
const numeroDatito = (valor) => (Number.isFinite(valor) ? valor.toLocaleString('es-AR') : '—');
// El gasto del servidor (USD, sin redondear) con dos decimales, o «—»
const gastoDatito = (valor) => (Number.isFinite(valor)
  ? `${valor.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`
  : '—');
// 'AAAA-MM-DD HH:MM:SS' → { fecha: 'DD/MM/AAAA', hora: 'HH:MM' }, cortado como texto (nunca new Date); null si no es un día que existe
// con su hora
const fechaHoraDatito = (valor) => {
  const fecha = Utils.soloFecha(valor);
  const hora = typeof valor === 'string' ? valor.slice(11, 16) : '';
  if (!fecha || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return null;
  return { fecha: Utils.fechaCorta(fecha), hora };
};

// Lo escrito en los tres límites (`{ persona_hora: '10', … }`, los valores de los campos) → `{ ok: true, limites }`, con números, o
// el primer error en el orden de RANGOS, `{ ok: false, campo, mensaje }`. Un entero escrito con cifras, recortado, con o sin el punto
// de los miles bien puesto ('1.000'); nada de decimales, signos ni exponentes. No tira con ninguna entrada
const CIFRAS_DE_DATITO = /^(?:\d+|\d{1,3}(?:\.\d{3})+)$/;
const leerLimites = (valores) => {
  const limites = {};
  for (const [clave, [desde, hasta]] of Object.entries(RANGOS_DE_DATITO)) {
    const valor = esObjetoDatito(valores) && Object.hasOwn(valores, clave) ? valores[clave] : undefined;
    const texto = typeof valor === 'string' ? valor.trim() : '';
    const numero = CIFRAS_DE_DATITO.test(texto) ? Number(texto.replaceAll('.', '')) : NaN;
    if (!Number.isSafeInteger(numero) || numero < desde || numero > hasta) {
      return { ok: false, campo: clave, mensaje: MENSAJES_DE_LIMITES_DATITO[clave] };
    }
    limites[clave] = numero;
  }
  return { ok: true, limites };
};

// El cuerpo del PUT: solo lo que cambió respecto de la configuración que llegó (`estado`, si es uno de los tres y otro; `limites`,
// solo los distintos). Vacío si no cambió nada (Ruling 12: la página ni lo manda)
const cambiosDeDatito = (config, estado, limites) => {
  const cambios = {};
  if (ESTADOS_DE_DATITO.some(([clave]) => clave === estado) && estado !== config?.estado) cambios.estado = estado;
  const distintos = Object.keys(RANGOS_DE_DATITO)
    .filter((clave) => Number.isSafeInteger(limites?.[clave]) && limites[clave] !== config?.limites?.[clave]);
  if (distintos.length > 0) cambios.limites = Object.fromEntries(distintos.map((clave) => [clave, limites[clave]]));
  return cambios;
};

// «Último cambio: <quién>, el DD/MM/AAAA a las HH:MM.»; sin quién (un usuario borrado), solo cuándo; sin cuándo, ''
const textoDelCambioDatito = (config) => {
  const cuando = fechaHoraDatito(config?.cambiado_at);
  if (!cuando) return '';
  const quien = typeof config.cambiado_por === 'string' && config.cambiado_por !== '' ? `${config.cambiado_por}, ` : '';
  return `Último cambio: ${quien}el ${cuando.fecha} a las ${cuando.hora}.`;
};

// La tarjeta «Estado y límites»: el formulario con los tres estados y su ayuda, la clave (nunca se muestra: solo si está), los tres
// límites con su rango, quién lo cambió y cuándo, y «Guardar». Solo imprime los campos que conoce de la configuración
const htmlDelEstado = (config) => {
  const datos = esObjetoDatito(config) ? config : {};
  const limites = esObjetoDatito(datos.limites) ? datos.limites : {};
  const estados = ESTADOS_DE_DATITO.map(([clave, nombre]) => `
        <label class="ar-ambito"><input type="radio" name="dc-estado" value="${clave}" id="dc-estado-${clave}"${datos.estado === clave ? ' checked' : ''}><b>${nombre}</b></label>`).join('');
  const clave = datos.hay_clave === true
    ? `<p class="dc-clave dc-clave-cargada" id="dc-clave">${ICONOS_DE_DATITO_CONFIG.cargada}<span>${escDatito(TEXTOS_DE_DATITO_CONFIG.con_clave)}</span></p>`
    : `<p class="dc-clave dc-clave-falta" id="dc-clave">${ICONOS_DE_DATITO_CONFIG.falta}<span>${escDatito(TEXTOS_DE_DATITO_CONFIG.sin_clave)}</span></p>`;
  const campos = Object.entries(RANGOS_DE_DATITO).map(([clave, [desde, hasta]]) => `
        <div class="dc-limite">
          <label class="form-label" for="dc-${clave}">${ROTULOS_DE_LIMITES_DATITO[clave]}</label>
          <input type="text" inputmode="numeric" id="dc-${clave}" class="form-input" value="${escDatito(limites[clave])}" autocomplete="off" aria-describedby="dc-${clave}-ayuda dc-${clave}-error">
          <p class="form-hint" id="dc-${clave}-ayuda">De ${numeroDatito(desde)} a ${numeroDatito(hasta)}</p>
          <p class="form-error" id="dc-${clave}-error" hidden></p>
        </div>`).join('');
  const cambio = textoDelCambioDatito(datos);
  return `
  <form id="dc-form" class="dc-form" novalidate>
    <fieldset class="dc-grupo" aria-describedby="dc-estado-ayuda">
      <legend class="form-label">Estado</legend>
      <div class="ar-ambitos dc-estados">${estados}
      </div>
      <p class="form-hint" id="dc-estado-ayuda">${escDatito(TEXTOS_DE_DATITO_CONFIG.ayuda_del_estado)}</p>
    </fieldset>
    ${clave}
    <fieldset class="dc-grupo">
      <legend class="form-label">Límites de preguntas</legend>
      <div class="dc-limites">${campos}
      </div>
    </fieldset>
    <div class="dc-pie">${cambio ? `<p class="dc-cambio">${escDatito(cambio)}</p>` : ''}
      <button type="submit" class="ar-btn ar-btn-tinta" id="dc-guardar">Guardar</button>
    </div>
  </form>`;
};

// La tarjeta «El mes»: cada dato de la spec en este mes y en el anterior, el gasto estimado (el del servidor, con formato) y la
// aclaración del gasto
const htmlDelResumen = (resumen) => {
  const mes = esObjetoDatito(resumen?.mes) ? resumen.mes : {};
  const anterior = esObjetoDatito(resumen?.mes_anterior) ? resumen.mes_anterior : {};
  const fila = (rotulo, esteMes, mesAnterior, clase = '') => `
      <tr${clase ? ` class="${clase}"` : ''}><th scope="row">${escDatito(rotulo)}</th><td class="num">${escDatito(esteMes)}</td><td class="num">${escDatito(mesAnterior)}</td></tr>`;
  const filas = FILAS_DEL_MES_DATITO.map(([clave, rotulo]) => fila(rotulo, numeroDatito(mes[clave]), numeroDatito(anterior[clave])));
  return `
  <div class="ar-tabla-marco"><table class="ar-tabla dc-mes">
    <thead><tr><th scope="col"><span class="sr-only">Dato</span></th><th scope="col" class="num">Este mes</th><th scope="col" class="num">Mes anterior</th></tr></thead>
    <tbody>${filas.join('')}${fila('Gasto estimado', gastoDatito(mes.gasto), gastoDatito(anterior.gasto), 'dc-gasto')}
    </tbody>
  </table></div>
  <p class="dc-nota">${escDatito(TEXTOS_DE_DATITO_CONFIG.nota_del_gasto)}</p>`;
};

// La tarjeta «Los más consultados»: los datasets mostrados en los últimos 30 días, con las veces, en el orden del servidor
const htmlDeConsultados = (lista) => {
  const filas = (Array.isArray(lista) ? lista : []).filter(esObjetoDatito);
  if (filas.length === 0) return `<p class="ar-vacio">${escDatito(TEXTOS_DE_DATITO_CONFIG.sin_consultados)}</p>`;
  return `
  <div class="ar-tabla-marco"><table class="ar-tabla dc-consultados">
    <thead><tr><th scope="col">Dataset</th><th scope="col" class="num">Veces</th></tr></thead>
    <tbody>${filas.map((fila) => `
      <tr><td class="t">${escDatito(fila.titulo)}</td><td class="num">${escDatito(numeroDatito(fila.veces))}</td></tr>`).join('')}
    </tbody>
  </table></div>`;
};

// El motivo de una pregunta guardada, con el título de su dataset si lo tiene; uno que no se conoce, tal cual (texto plano)
const motivoDeFallida = (fallida) => {
  const titulo = typeof fallida?.titulo === 'string' && fallida.titulo !== '' ? fallida.titulo : null;
  const motivo = textoDatito(fallida?.motivo);
  if (!Object.hasOwn(MOTIVOS_DE_DATITO, motivo)) return motivo;
  const [sinDataset, conDataset] = MOTIVOS_DE_DATITO[motivo];
  return titulo === null ? sinDataset : `${conDataset}${titulo}`;
};

// Un archivo del portal: su nombre enlazado a su URL (solo https://, en otra pestaña) y su formato entre paréntesis. Un recurso sin
// nombre en el portal (el servidor lo guarda vacío) muestra su formato en lugar del nombre; sin URL https://, el nombre va como texto.
// '' si no hay ni nombre ni formato
const htmlDelArchivoDatito = (nombre, formato, url) => {
  const nombreTexto = textoDatito(nombre);
  const formatoTexto = textoDatito(formato);
  const visible = nombreTexto || formatoTexto;
  if (visible === '') return '';
  const segura = typeof url === 'string' && /^https:\/\/\S+$/.test(url) ? url : null;
  const entreParentesis = nombreTexto && formatoTexto ? ` <span class="dc-formato">(${escDatito(formatoTexto)})</span>` : '';
  const enlace = segura === null
    ? `<span class="dc-archivo-nombre">${escDatito(visible)}</span>`
    : `<a class="dc-enlace" href="${escDatito(segura)}" target="_blank" rel="noopener noreferrer">${escDatito(visible)}${ICONO_AFUERA_DATITO}<span class="sr-only">${escDatito(TEXTOS_DE_DATITO_CONFIG.otra_pestana)}</span></a>`;
  return enlace + entreParentesis;
};

// Lo que se sabe de una pregunta guardada, debajo del motivo. sin_filas: el archivo leído y lo que se buscó en él (cada texto entre
// comillas, en una etiqueta). no_sirvio: qué respondió Datito, en palabras, y el archivo si hubo (en no_legible, es el que no se pudo
// abrir). no_esta: el archivo, si lo tiene (el de «Buscar en este»). Los demás motivos y las filas de antes, sin detalle. Una clave
// de respuesta que no se conoce no se muestra
const htmlDelDetalleDeFallida = (fallida) => {
  const motivo = textoDatito(fallida?.motivo);
  const renglones = [];
  const conocida = typeof fallida?.respuesta === 'string' && Object.hasOwn(RESPUESTAS_DE_DATITO_CONFIG, fallida.respuesta);
  const respuesta = motivo === 'no_sirvio' && conocida ? fallida.respuesta : null;
  if (respuesta !== null) {
    renglones.push(`<span class="dc-detalle">${escDatito(RESPUESTAS_DE_DATITO_CONFIG[respuesta])}</span>`);
  }
  if (motivo === 'sin_filas' || motivo === 'no_sirvio' || motivo === 'no_esta') {
    const archivo = typeof fallida.archivo === 'string' ? htmlDelArchivoDatito(fallida.archivo, fallida.formato, fallida.url) : '';
    if (archivo !== '') {
      const rotulo = respuesta === 'no_legible' ? 'Archivo que no se pudo abrir:' : 'Archivo leído:';
      renglones.push(`<span class="dc-detalle"><span class="dc-rotulo">${rotulo}</span> ${archivo}</span>`);
    }
  }
  const buscado = (Array.isArray(fallida?.buscado) ? fallida.buscado : []).filter((texto) => typeof texto === 'string' && texto !== '');
  if (motivo === 'sin_filas' && buscado.length > 0) {
    renglones.push(`<span class="dc-detalle"><span class="dc-rotulo">Buscó:</span> ${buscado.map((texto) => `<q class="dc-buscado">${escDatito(texto)}</q>`).join(' ')}</span>`);
  }
  return renglones.join('');
};

const htmlDeFallidaDatito = (fallida) => {
  const cuando = fechaHoraDatito(fallida.creada);
  const borrar = esIdDatito(fallida.id)
    ? `<button type="button" class="ar-btn ar-btn-borde ar-btn-chico" id="dc-borrar-${fallida.id}" data-borrar-datito="${fallida.id}" aria-label="${escDatito(`Borrar la pregunta «${textoDatito(fallida.pregunta)}»`)}">Borrar</button>`
    : '';
  return `
      <tr>
        <td class="dc-fecha">${cuando ? `${cuando.fecha} ${cuando.hora}` : '—'}</td>
        <td class="t">${escDatito(fallida.pregunta)}</td>
        <td class="dc-motivo"><span class="dc-motivo-texto">${escDatito(motivoDeFallida(fallida))}</span>${htmlDelDetalleDeFallida(fallida)}</td>
        <td class="accion">${borrar}</td>
      </tr>`;
};

// La tarjeta «Lo que falló»: fecha y hora, la pregunta (ya tapada por el servidor), el motivo con su dataset y «Borrar»
const htmlDeFallidas = (fallidas) => {
  const lista = (Array.isArray(fallidas) ? fallidas : []).filter(esObjetoDatito);
  if (lista.length === 0) return `<p class="ar-vacio">${escDatito(TEXTOS_DE_DATITO_CONFIG.sin_fallidas)}</p>`;
  return `
  <div class="ar-tabla-marco"><table class="ar-tabla dc-fallidas">
    <thead><tr><th scope="col">Fecha</th><th scope="col">Pregunta</th><th scope="col">Motivo</th><th scope="col"><span class="sr-only">Acciones</span></th></tr></thead>
    <tbody>${lista.map(htmlDeFallidaDatito).join('')}
    </tbody>
  </table></div>`;
};

// La tarjeta «Archivos que no se pudieron leer» (los últimos 90 días): un renglón por archivo, en el orden del servidor (el que más
// veces falló primero y, con las mismas, el más reciente), con el archivo enlazado al portal, su dataset, el motivo en palabras, las
// veces y la última vez; una celda sin dato, «—». Con 640 px o menos cada renglón se apila (configuracion.html)
const htmlDeArchivosFallidos = (lista) => {
  const filas = (Array.isArray(lista) ? lista : []).filter(esObjetoDatito);
  if (filas.length === 0) return `<p class="ar-vacio">${escDatito(TEXTOS_DE_DATITO_CONFIG.sin_archivos_fallidos)}</p>`;
  return `
  <div class="ar-tabla-marco"><table class="ar-tabla dc-no-leidos">
    <thead><tr><th scope="col">Archivo</th><th scope="col">Dataset</th><th scope="col">Motivo</th><th scope="col" class="num">Veces</th><th scope="col">Última vez</th></tr></thead>
    <tbody>${filas.map((fila) => {
      const cuando = fechaHoraDatito(fila.ultima);
      const motivo = textoDatito(fila.motivo);
      const palabras = Object.hasOwn(MOTIVOS_DE_ARCHIVO_DATITO, motivo) ? MOTIVOS_DE_ARCHIVO_DATITO[motivo] : motivo;
      const archivo = htmlDelArchivoDatito(fila.nombre, fila.formato, fila.url);
      const titulo = textoDatito(fila.titulo);
      return `
      <tr>
        <td class="dc-archivo">${archivo || '—'}</td>
        <td class="dc-dataset">${titulo === '' ? '—' : escDatito(titulo)}</td>
        <td class="dc-motivo-no-leido">${escDatito(palabras)}</td>
        <td class="num" data-rotulo="Veces">${escDatito(numeroDatito(fila.veces))}</td>
        <td class="dc-fecha" data-rotulo="Última vez">${cuando ? `${cuando.fecha} ${cuando.hora}` : '—'}</td>
      </tr>`;
    }).join('')}
    </tbody>
  </table></div>`;
};

// «N archivos» en la cabeza de la tarjeta; sin ninguno, ''
const cuentaDeArchivosFallidos = (lista) => {
  const largo = Array.isArray(lista) ? lista.filter(esObjetoDatito).length : 0;
  if (largo === 0) return '';
  return largo === 1 ? '1 archivo' : `${numeroDatito(largo)} archivos`;
};

// «N de M», con M el mayor entre el total y la lista: salen de dos lecturas sueltas (Ruling 32). Sin ninguna, ''
const cuentaDeFallidas = (fallidas, total) => {
  const largo = Array.isArray(fallidas) ? fallidas.length : 0;
  const todas = Math.max(Number.isSafeInteger(total) ? total : 0, largo);
  return todas === 0 ? '' : `${numeroDatito(largo)} de ${numeroDatito(todas)}`;
};

// La confirmación de «Borrar», texto plano para confirm (nada se escapa)
const textoDelBorradoDatito = (fallida) => `¿Borrar esta pregunta para siempre?\n\n«${textoDatito(fallida?.pregunta)}»`;

// Lo que sirve de una respuesta de GET o PUT /api/datito/config: su `data`, o null si no tiene la forma de la API
const datosDeDatito = (respuesta) => {
  const datos = respuesta?.data;
  if (!esObjetoDatito(datos) || !esObjetoDatito(datos.resumen)) return null;
  const { mes, mes_anterior: anterior, mas_consultados: consultados, fallidas } = datos.resumen;
  if (!esObjetoDatito(mes) || !esObjetoDatito(anterior) || !Array.isArray(consultados) || !Array.isArray(fallidas)) return null;
  return datos;
};

const htmlDeSesionDatito = () => escDatito(TEXTOS_DE_DATITO_CONFIG.sesion)
  .replace(escDatito(TEXTOS_DE_DATITO_CONFIG.enlace_sesion), `<a href="login.html">${escDatito(TEXTOS_DE_DATITO_CONFIG.enlace_sesion)}</a>`);

// El mensaje de una falla de la API: el del servidor, o el de sin conexión si no llegó ninguna respuesta
const mensajeDeFallaDatito = (falla) => (Number.isInteger(falla?.status) && falla.message
  ? falla.message
  : TEXTOS_DE_DATITO_CONFIG.sin_conexion);

// =====================================================
// DOM y API
// =====================================================
let configDeDatito = null;       // la última configuración que llegó (GET o PUT); null = ninguna (cargando, error o sesión vencida)
let turnoDeDatito = 0;           // solo se dibuja la respuesta de la última lectura (un guardado también suma)
let pedidoDeDatito = null;       // { turno, promesa }, la lectura en curso: abrir la pestaña dos veces juntas hace un solo pedido
let guardandoDatito = false;
const borrandoDatito = new Set(); // los ids de las preguntas que se están borrando

const porIdDatito = (id) => document.getElementById(id);

// La región viva de la pestaña (#datito-anuncio, fuera de lo que se vuelve a dibujar). Un texto igual al anterior se cambia apenas
// (un espacio duro al final), para que se vuelva a anunciar
function anunciarDatito(texto) {
  const region = porIdDatito('datito-anuncio');
  if (!region || !texto) return;
  region.textContent = region.textContent === texto ? `${texto} ` : texto;
}

// Un aviso: el toast (showToast inserta HTML: se escapa acá) y, como el toast no se anuncia, lo mismo en #datito-anuncio
function avisarDatito(texto, tipo) {
  showToast(escDatito(texto), tipo);
  anunciarDatito(texto);
}

// La configuración y el resumen: se piden cada vez que se abre la pestaña (usuarios.js la llama desde mostrarVista). Mientras llega
// la primera, el spinner; las siguientes dejan lo que se ve hasta que llega lo nuevo
async function cargarDatito() {
  if (pedidoDeDatito && pedidoDeDatito.turno === turnoDeDatito) return pedidoDeDatito.promesa;
  const turno = ++turnoDeDatito;
  if (configDeDatito === null) pintarAvisoDatito(SPINNER_DE_DATITO);
  const promesa = pedirDatito(turno);
  pedidoDeDatito = { turno, promesa };
  try {
    await promesa;
  } finally {
    if (pedidoDeDatito?.promesa === promesa) pedidoDeDatito = null;
  }
}

// Pide la configuración y la dibuja, si nadie pidió ni guardó nada después (`turno`). Con un 401, el de la sesión; con otra falla o
// una respuesta que no es la de la API, el error: nunca tarjetas vacías ni con ceros
async function pedirDatito(turno) {
  let datos = null;
  let falla = null;
  try {
    datos = datosDeDatito(await API.pedirJson('GET', '/datito/config'));
  } catch (error) {
    falla = error ?? new Error('');
  }
  if (turno !== turnoDeDatito) return;
  if (falla?.status === 401) {
    pintarSinSesionDatito();
    return;
  }
  if (falla || !datos) {
    pintarErrorDatito();
    return;
  }
  configDeDatito = datos;
  dibujarOAvisarDatito();
}

// En lugar de las tarjetas, `html` (el spinner, el error o la sesión vencida)
function pintarAvisoDatito(html) {
  porIdDatito('datito-aviso').innerHTML = html;
  porIdDatito('datito-tarjetas').hidden = true;
}

function pintarErrorDatito() {
  configDeDatito = null;
  pintarAvisoDatito(`<p class="aviso aviso-error">${escDatito(TEXTOS_DE_DATITO_CONFIG.error)}</p>`);
  anunciarDatito(TEXTOS_DE_DATITO_CONFIG.error);
}

function pintarSinSesionDatito() {
  configDeDatito = null;
  pintarAvisoDatito(`<p class="aviso aviso-error">${htmlDeSesionDatito()}</p>`);
  anunciarDatito(TEXTOS_DE_DATITO_CONFIG.sesion);
}

// Las tarjetas con la configuración que llegó
function dibujarDatito() {
  const { resumen } = configDeDatito;
  porIdDatito('datito-estado').innerHTML = htmlDelEstado(configDeDatito);
  porIdDatito('datito-mes').innerHTML = htmlDelResumen(resumen);
  porIdDatito('datito-consultados').innerHTML = htmlDeConsultados(resumen.mas_consultados);
  porIdDatito('datito-archivos-fallidos').innerHTML = htmlDeArchivosFallidos(resumen.archivos_fallidos);
  porIdDatito('datito-archivos-fallidos-cuenta').textContent = cuentaDeArchivosFallidos(resumen.archivos_fallidos);
  dibujarFallidasDatito();
  porIdDatito('datito-aviso').innerHTML = '';
  porIdDatito('datito-tarjetas').hidden = false;
}

function dibujarFallidasDatito() {
  const { fallidas, fallidas_total: total } = configDeDatito.resumen;
  porIdDatito('datito-fallidas').innerHTML = htmlDeFallidas(fallidas);
  porIdDatito('datito-fallidas-cuenta').textContent = cuentaDeFallidas(fallidas, total);
}

// Si el dibujo falla con un dato raro, el error en lugar de tarjetas a medias
function dibujarOAvisarDatito() {
  try {
    dibujarDatito();
  } catch (error) {
    console.error('Error dibujando Datito:', error);
    pintarErrorDatito();
  }
}

function ponerErrorDatito(campo, mensaje) {
  const control = porIdDatito(`dc-${campo}`);
  const error = porIdDatito(`dc-${campo}-error`);
  if (!control || !error) return;
  control.setAttribute('aria-invalid', 'true');
  error.textContent = mensaje;
  error.hidden = false;
  control.focus();
}

function limpiarErrorDatito(campo) {
  const control = porIdDatito(`dc-${campo}`);
  const error = porIdDatito(`dc-${campo}-error`);
  if (!control || !error) return;
  control.removeAttribute('aria-invalid');
  error.textContent = '';
  error.hidden = true;
}

// «Guardar»: los límites se controlan antes de mandar (con los mensajes del servidor); se manda solo lo que cambió, y sin cambios no
// se pide nada. El botón queda deshabilitado hasta la respuesta, y un segundo envío mientras tanto no hace nada. Una lectura que salió
// antes no pisa lo guardado. El 400 del servidor marca su campo con su mensaje, tal cual
async function guardarDatito(evento) {
  evento?.preventDefault?.();
  if (guardandoDatito || configDeDatito === null) return;
  for (const campo of Object.keys(RANGOS_DE_DATITO)) limpiarErrorDatito(campo);
  const estado = ESTADOS_DE_DATITO.map(([clave]) => clave).find((clave) => porIdDatito(`dc-estado-${clave}`)?.checked === true) ?? null;
  const lectura = leerLimites(Object.fromEntries(Object.keys(RANGOS_DE_DATITO).map((clave) => [clave, porIdDatito(`dc-${clave}`)?.value])));
  if (!lectura.ok) {
    ponerErrorDatito(lectura.campo, lectura.mensaje);
    avisarDatito(lectura.mensaje, 'error');
    return;
  }
  const cambios = cambiosDeDatito(configDeDatito, estado, lectura.limites);
  if (Object.keys(cambios).length === 0) {
    avisarDatito(TEXTOS_DE_DATITO_CONFIG.sin_cambios, 'info');
    return;
  }
  guardandoDatito = true;
  turnoDeDatito++;
  const boton = porIdDatito('dc-guardar');
  if (boton) boton.disabled = true;
  try {
    const datos = datosDeDatito(await API.pedirJson('PUT', '/datito/config', cambios));
    avisarDatito(TEXTOS_DE_DATITO_CONFIG.guardado, 'success');
    if (datos) {
      configDeDatito = datos;
      dibujarOAvisarDatito();
      porIdDatito('dc-guardar')?.focus();
    } else {
      cargarDatito();
    }
  } catch (error) {
    if (error?.status === 401) {
      pintarSinSesionDatito();
      return;
    }
    const mensaje = mensajeDeFallaDatito(error);
    if (Object.hasOwn(RANGOS_DE_DATITO, textoDatito(error?.campo))) ponerErrorDatito(error.campo, mensaje);
    avisarDatito(mensaje, 'error');
  } finally {
    guardandoDatito = false;
    const otro = porIdDatito('dc-guardar');
    if (otro) otro.disabled = false;
  }
}

// Saca una pregunta de la lista (ya borrada, o que ya no estaba), baja el total y pasa el foco a la que quedó en su lugar, a la
// anterior o, si no queda ninguna, al título de la tarjeta
function quitarFallidaDatito(id) {
  if (configDeDatito === null) return;
  const { resumen } = configDeDatito;
  const indice = resumen.fallidas.findIndex((cada) => cada?.id === id);
  if (indice === -1) return;
  const fallidas = resumen.fallidas.filter((cada) => cada?.id !== id);
  const total = Math.max((Number.isSafeInteger(resumen.fallidas_total) ? resumen.fallidas_total : 0) - 1, fallidas.length);
  configDeDatito = { ...configDeDatito, resumen: { ...resumen, fallidas, fallidas_total: total } };
  dibujarFallidasDatito();
  const vecina = fallidas[indice] ?? fallidas[indice - 1];
  const destino = (vecina && esIdDatito(vecina.id) ? porIdDatito(`dc-borrar-${vecina.id}`) : null) ?? porIdDatito('titulo-datito-fallidas');
  destino?.focus?.();
}

// «Borrar» de una pregunta: pide confirmación y la borra en el momento (borrado real). Su botón queda deshabilitado hasta la
// respuesta y un segundo clic no manda otro pedido. Un 404 (ya no está) la saca igual, con el mensaje del servidor
async function borrarFallidaDatito(id) {
  if (configDeDatito === null || borrandoDatito.has(id)) return;
  const fallida = configDeDatito.resumen.fallidas.find((cada) => cada?.id === id);
  if (!fallida || !confirm(textoDelBorradoDatito(fallida))) return;
  borrandoDatito.add(id);
  const boton = porIdDatito(`dc-borrar-${id}`);
  if (boton) boton.disabled = true;
  try {
    await API.pedirJson('DELETE', `/datito/fallidas/${id}`);
    quitarFallidaDatito(id);
    avisarDatito(TEXTOS_DE_DATITO_CONFIG.borrada, 'success');
  } catch (error) {
    if (error?.status === 401) {
      pintarSinSesionDatito();
      return;
    }
    if (error?.status === 404) {
      quitarFallidaDatito(id);
      avisarDatito(mensajeDeFallaDatito(error), 'warning');
      return;
    }
    avisarDatito(mensajeDeFallaDatito(error), 'error');
    const otro = porIdDatito(`dc-borrar-${id}`);
    if (otro) otro.disabled = false;
  } finally {
    borrandoDatito.delete(id);
  }
}

function alHacerClicEnDatito(evento) {
  const boton = evento.target?.closest?.('[data-borrar-datito]');
  if (!boton) return undefined;
  const id = Number(boton.dataset.borrarDatito);
  return esIdDatito(id) ? borrarFallidaDatito(id) : undefined;
}

// Al corregir un límite marcado, su error se va
function alEscribirEnDatito(evento) {
  const id = textoDatito(evento.target?.id);
  const campo = id.startsWith('dc-') ? id.slice(3) : '';
  if (Object.hasOwn(RANGOS_DE_DATITO, campo)) limpiarErrorDatito(campo);
}

// Solo administración (el true literal: usuarios.js ya mandó al resto a la portada o al login); todo, delegado en #vista-datito
function iniciarDatito() {
  if (Auth.isAdmin() !== true) return;
  const vista = porIdDatito('vista-datito');
  if (!vista) return;
  vista.addEventListener('submit', (evento) => {
    if (evento.target?.id === 'dc-form') guardarDatito(evento);
  });
  vista.addEventListener('click', alHacerClicEnDatito);
  vista.addEventListener('input', alEscribirEnDatito);
}

document.addEventListener('DOMContentLoaded', iniciarDatito);

// Los reportes PDF con el diseño del anexo (spec 2026-10-24-metricas-y-reportes, 5.1): la base (services/reportesPdfBase.js), el
// Estado general de los datasets, Métricas del año, Por área, Avisos del RPAD, Agenda de pedidos, Datos para completar, el Informe
// anual y el Ciclo de vida del dato (spec 2026-10-25-ciclo-de-vida-del-dato, 2). Puro: los datos se arman acá, sin base de datos (los
// textos del reporte servido por la API, con el set controlado, están en
// estados-api.test.js, reportes.test.js y metricas-api.test.js; la agenda como datos, en reportes-agenda.test.js).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { renderEstadoGeneral } from '../services/reportesEstadoGeneralPdf.js';
import {
  nuevoReporte, agregarHoja, cerrarReporte, dibujarPildora, prepararTabla, LIMITE, ENTRE, lugarPara, dibujarJuntos, prepararTitulo,
  prepararPildora, prepararTarjetas, prepararRecuadro, prepararParrafo, prepararSeccion, ANCHO_DEL_RECUADRO, hojasDe, hojaDe, limiteDe,
  anchoDelRecuadro, nuevoFlujo
} from '../services/reportesPdfBase.js';
import { renderSeguimiento, OPCIONES_CINTA_PDF, ALTO_DE_LA_CABEZA_DE_SECCION } from '../services/seguimientoPdf.js';
import { renderMetricasDelAnio, textoDeLaPildora, textoDeHabiles, grupoDeLaCifra, TEXTOS_DE_LA_PESTANA } from '../services/reportesMetricasPdf.js';
import { DocumentoNota } from '../services/notasDigitalesPdf.js';
import { renderPorArea } from '../services/reportesPorAreaPdf.js';
import { renderAvisos, avisosDelPeriodo } from '../services/reportesAvisosPdf.js';
import { renderAgenda } from '../services/reportesAgendaPdf.js';
import { agendaDe } from '../services/reportesAgenda.js';
import {
  renderParaCompletar, TEXTOS_DE_PARA_COMPLETAR, debajoDeLaNota, queDeLaNota, debajoDelRecibido, queDelRecibido
} from '../services/reportesParaCompletarPdf.js';
import { renderInformeAnual, comparacionDe, logrosPorProyecto } from '../services/reportesInformeAnualPdf.js';
import { estadoDelDataset } from '../services/fechasDatasetReglas.js';
import { seguimientoDe } from '../services/seguimientoReglas.js';
import {
  casosDe, vistaDe, contextoDelAnio, trabajoDelAnio, areasYTemas, unidadDe, etapasDe, conAnterior, VENTANA_DE_LA_REGLA, textoEnCursoDeLosDos,
  textoDeHabiles as textoDeHabilesDeLasReglas, COMO_SE_CUENTA
} from '../services/metricasReglas.js';
import { renderCicloDeVida, TEXTOS_DEL_CICLO } from '../services/reportesCicloDeVidaPdf.js';
import { opcionesDeMetricas } from '../services/metricasOpciones.js';
import { cintasDeLaVista } from '../services/metricasCinta.js';
import { formatoLargo, sumarDias } from '../services/notasDigitalesCalendario.js';
import { IZQUIERDA, CONTENIDO, HOJA_VERTICAL, HOJA_APAISADA, renglon } from '../services/notasDigitalesAnexo.js';
import { lineasPorHoja, textosPorHoja, contenidoPorHoja, HOJA_A4, HOJA_A4_APAISADA, todasDelTamano } from './pdf-lector.js';
import { diagramacion, verificarDiagramacion, contiene } from './pdf-diagramacion.js';
import { CASOS, CATALOGOS, HOY_DE_LOS_CASOS } from './seguimiento-casos.js';
import { mapaDeLosCasos, HOY_DE_LAS_METRICAS, notaDgmit } from './metricas-casos.js';

const HOY = '2026-10-24';
const CONTENIDO_APAISADO = HOJA_APAISADA.contenido;
const GENERADO = { momento: '2026-10-24 15:22:07', por: 'Usuario Ejemplo' };
const render = (datasets, generado = GENERADO) => renderEstadoGeneral(datasets, { hoy: HOY, generado });

const ENCABEZADO_DE_LA_TABLA = ['Título', 'Área', 'Frecuencia', 'Datos al', 'Próx. Act.', 'Estado'];
const TEXTO_DEL_ESTADO = {
  actualizado: 'Actualizado', proximo: 'Próximo a vencer', atrasado: 'Atrasado', 'sin-respuesta': 'Sin respuesta',
  'sin-fecha': 'Sin fecha', eventual: 'Eventual'
};
const AREAS = [
  'Dir. de Información Tributaria', 'Dirección General de Modernización e Investigación Territorial',
  'Sec. de Economía, Finanzas y Control de Gestión', 'Subsecretaría de Comunicación'
];
const FRECUENCIAS = ['Anualmente', 'Cuatrimestralmente', 'Trimestralmente', 'Cada medio año', 'Mensualmente'];

// Los 81 datasets de la maqueta del 24/10/2026 (6-reportes-datos-reales.html): 53 actualizados, 2 próximos, 12 vencidos (8
// atrasados y 4 sin respuesta) y 14 eventuales; al día, 55 de 67. «Dataset NN», con un título largo cada 10 (va en dos líneas).
const REPARTO = [['actualizado', 53], ['proximo', 2], ['atrasado', 8], ['sin-respuesta', 4], ['eventual', 14]];
const numero = (i) => String(i + 1).padStart(2, '0');
const ochentaYUno = () => REPARTO.flatMap(([estado, n]) => Array.from({ length: n }, () => estado)).map((estado, i) => ({
  titulo: i % 10 === 3 ? `Dataset ${numero(i)}: relevamiento de espacios reservados para estacionamiento de motos` : `Dataset ${numero(i)}`,
  area: AREAS[i % AREAS.length],
  frecuencia: estado === 'eventual' ? 'Eventual' : FRECUENCIAS[i % FRECUENCIAS.length],
  datos_al: estado === 'eventual' ? null : '2026-06-30',
  proxima: estado === 'eventual' ? null : '2027-01-31',
  estado
}));
// Un dataset con todo al máximo: título de 250 caracteres, área de 200 y una frecuencia larguísima
const larguisimo = () => ({
  titulo: 'Título larguísimo de un conjunto de datos de prueba '.repeat(6).slice(0, 250),
  area: 'Dirección General de un área con un nombre larguísimo de prueba '.repeat(4).slice(0, 200),
  frecuencia: 'Trimestralmente o cuando haya cambios relevantes en la normativa',
  datos_al: '2026-06-30', proxima: '2026-09-30', estado: 'sin-respuesta'
});
const sinFecha = () => ({ titulo: 'Dataset sin fecha', area: 'Área B', frecuencia: 'Mensualmente', datos_al: null, proxima: null, estado: 'sin-fecha' });

// El valor de una tarjeta se dibuja justo antes de su rótulo (como lo lee estados-api.test.js)
const valorDeTarjeta = (lineas, rotulo) => lineas[lineas.indexOf(rotulo) - 1];
// Un color de PDFKit como lo escribe en el flujo: cada canal sobre 255, con «scn» (el color de relleno)
const relleno = (hex) => `${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).join(' ')} scn`;

describe('el Estado general con el diseño del anexo', () => {
  it('el Estado general lleva el encabezado del anexo y el pie «Estado general · Hoja k de N»', async () => {
    const pdf = await render(ochentaYUno());
    assert.ok(todasDelTamano(pdf, HOJA_A4), 'todas las hojas son A4');
    const hojas = lineasPorHoja(pdf);
    assert.ok(hojas.length >= 2, `${hojas.length} hojas`);
    hojas.forEach((lineas, k) => {
      for (const t of ['DIRECCIÓN DE DATOS PÚBLICOS Y COMUNICACIÓN', 'Municipalidad de Comodoro Rivadavia',
        'Estado general de los datasets', formatoLargo(HOY), 'Generado el 24/10/2026 a las 15:22 por Usuario Ejemplo',
        `Estado general · Hoja ${k + 1} de ${hojas.length}`]) {
        assert.ok(lineas.includes(t), `hoja ${k + 1}: falta "${t}" en ${lineas.join(' | ')}`);
      }
    });
    // El rótulo y el título, solo arriba de la primera hoja
    for (const t of ['ESTADO GENERAL · AL 24/10/2026', '81 conjuntos de datos en el registro']) {
      assert.ok(hojas[0].includes(t), `falta "${t}"`);
      assert.ok(hojas.slice(1).every(lineas => !lineas.includes(t)), `"${t}" se repite`);
    }
  });

  it('el encabezado y el pie están donde los dibuja el Seguimiento, con la misma letra', async () => {
    const delReporte = textosPorHoja(await render(ochentaYUno()));
    const seguimiento = seguimientoDe({ ...CASOS[52], catalogos: CATALOGOS }, HOY_DE_LOS_CASOS, OPCIONES_CINTA_PDF);
    const [delSeguimiento] = textosPorHoja(await renderSeguimiento(seguimiento, { hoy: HOY_DE_LOS_CASOS, generado: GENERADO }));
    const posicion = (t) => ({ x: t.x, base: t.base, tamano: t.tamano, fuente: t.fuente });
    const enLinea = (t) => ({ base: t.base, tamano: t.tamano, fuente: t.fuente });
    const buscar = (textos, condicion, que) => {
      const t = textos.find(condicion);
      assert.ok(t, `falta ${que}`);
      return t;
    };
    for (const hoja of delReporte) {
      // A la izquierda, los mismos textos en el mismo lugar
      for (const texto of ['DIRECCIÓN DE DATOS PÚBLICOS Y COMUNICACIÓN', 'Municipalidad de Comodoro Rivadavia']) {
        assert.deepEqual(posicion(buscar(hoja, t => t.texto === texto, texto)), posicion(buscar(delSeguimiento, t => t.texto === texto, texto)));
      }
      // A la derecha, otro texto en el mismo renglón y la misma letra: el nombre del reporte y la fecha larga
      assert.deepEqual(enLinea(buscar(hoja, t => t.texto === 'Estado general de los datasets', 'el nombre del reporte')),
        enLinea(buscar(delSeguimiento, t => t.texto === 'Seguimiento del dataset', 'el nombre del Seguimiento')));
      assert.deepEqual(enLinea(buscar(hoja, t => t.texto === formatoLargo(HOY), 'la fecha larga')),
        enLinea(buscar(delSeguimiento, t => t.texto === formatoLargo(HOY_DE_LOS_CASOS), 'la fecha del Seguimiento')));
      // El pie: «Generado …» en el mismo lugar y el número de hoja en el mismo renglón
      assert.deepEqual(posicion(buscar(hoja, t => t.texto.startsWith('Generado el'), 'el pie')),
        posicion(buscar(delSeguimiento, t => t.texto.startsWith('Generado el'), 'el pie del Seguimiento')));
      assert.deepEqual(enLinea(buscar(hoja, t => t.texto.startsWith('Estado general · Hoja'), 'la hoja')),
        enLinea(buscar(delSeguimiento, t => t.texto.startsWith('Seguimiento del dataset · Hoja'), 'la hoja del Seguimiento')));
    }
  });

  it('las tarjetas, la tasa y las aclaraciones de siempre, con la píldora del índice', async () => {
    const lineas = lineasPorHoja(await render([...ochentaYUno(), sinFecha()])).flat();
    // 82 datasets: los 81 y uno sin fecha (cuenta en la base de la tasa, como no al día): 55 de 68
    assert.ok(lineas.includes('El 81% de los que tienen vencimiento están al día: 55 de 68'), lineas.slice(0, 20).join(' | '));
    assert.equal(valorDeTarjeta(lineas, 'Total Datasets'), '82');
    assert.equal(valorDeTarjeta(lineas, 'Actualizados'), '53');
    assert.equal(valorDeTarjeta(lineas, 'Próximos'), '2');
    assert.equal(valorDeTarjeta(lineas, 'Vencidos'), '12');
    assert.equal(valorDeTarjeta(lineas, 'Eventuales'), '14');
    assert.ok(lineas.includes('Tasa de actualización: 81%'));
    assert.ok(lineas.includes('Los 14 datasets eventuales no entran en la tasa: no tienen fecha de vencimiento.'));
    assert.ok(lineas.includes('1 dataset todavía no tiene fecha de próxima actualización: cuenta en la tasa como no al día.'));
  });

  // Ruling 38: «82%», sin espacio, como «Tasa de actualización: 82%» del mismo PDF, la portada, Métricas y el Informe (la maqueta tenía el espacio)
  it('la píldora: «El 82% de los que tienen vencimiento están al día: 55 de 67», el número de la maqueta', async () => {
    const lineas = lineasPorHoja(await render(ochentaYUno()))[0];
    assert.ok(lineas.includes('El 82% de los que tienen vencimiento están al día: 55 de 67'), lineas.join(' | '));
    assert.ok(!lineas.some(l => / %/.test(l)), 'ningún porcentaje con espacio');
    assert.ok(lineas.includes('Tasa de actualización: 82%'));
    // Sin sin fecha, no hay aclaración de los sin fecha
    assert.ok(!lineas.some(l => /fecha de próxima actualización/.test(l)));
  });

  it('sin ninguno con vencimiento (todos eventuales) no hay píldora, y la tasa sigue diciendo 0%', async () => {
    const eventuales = ochentaYUno().filter(d => d.estado === 'eventual');
    const lineas = lineasPorHoja(await render(eventuales)).flat();
    assert.ok(!lineas.some(l => /de los que tienen vencimiento/.test(l)), lineas.join(' | '));
    assert.ok(lineas.includes('Tasa de actualización: 0%'));
    assert.ok(lineas.includes('14 conjuntos de datos en el registro'));
  });

  it('un solo dataset: «1 conjunto de datos en el registro» y una sola hoja', async () => {
    const hojas = lineasPorHoja(await render([sinFecha()]));
    assert.equal(hojas.length, 1);
    assert.ok(hojas[0].includes('1 conjunto de datos en el registro'));
    assert.ok(hojas[0].includes('Estado general · Hoja 1 de 1'));
  });

  it('la tabla de 81 filas corta de hoja y repite el encabezado', async () => {
    const datasets = ochentaYUno();
    const hojas = lineasPorHoja(await render(datasets));
    assert.ok(hojas.length >= 3, `${hojas.length} hojas`);
    hojas.forEach((lineas, k) => {
      // Un encabezado por hoja, antes de la primera fila de esa hoja
      assert.equal(lineas.filter(l => l === 'Título').length, 1, `hoja ${k + 1}`);
      const i = lineas.indexOf('Título');
      assert.deepEqual(lineas.slice(i, i + 6), ENCABEZADO_DE_LA_TABLA, `hoja ${k + 1}`);
      const primeraFila = lineas.findIndex(l => /^Dataset \d{2}/.test(l));
      assert.ok(primeraFila > i, `hoja ${k + 1}: la tabla no sigue en esta hoja`);
    });
    // Cada fila una sola vez, en el orden dado, y ninguna partida entre dos hojas
    const numeros = hojas.flat().map(l => /^Dataset (\d{2})/.exec(l)?.[1]).filter(Boolean).map(Number);
    assert.deepEqual(numeros, datasets.map((_, i) => i + 1));
    hojas.forEach((lineas, k) => {
      for (const [j, linea] of lineas.entries()) {
        const n = /^Dataset (\d{2})/.exec(linea)?.[1];
        if (!n) continue;
        const d = datasets[Number(n) - 1];
        const resto = lineas.slice(j + 1);
        const fin = resto.findIndex(l => /^Dataset \d{2}|^Generado el/.test(l));
        const celdas = fin === -1 ? resto : resto.slice(0, fin);
        assert.equal(celdas.at(-1), TEXTO_DEL_ESTADO[d.estado], `hoja ${k + 1}, ${d.titulo}: ${celdas.join(' | ')}`);
      }
    });
    // En cada hoja que no es la primera, una fila corta (título y área de una línea) con sus seis celdas seguidas
    const fecha = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
    hojas.slice(1).forEach((lineas, k) => {
      const j = lineas.findIndex((l, i) => /^Dataset \d{2}$/.test(l) && lineas[i + 1] === AREAS[3]);
      assert.ok(j !== -1, `hoja ${k + 2}: sin una fila corta`);
      const d = datasets[Number(lineas[j].slice(-2)) - 1];
      assert.deepEqual(lineas.slice(j, j + 6), [d.titulo, d.area, d.frecuencia, fecha(d.datos_al), fecha(d.proxima), TEXTO_DEL_ESTADO[d.estado]]);
    });
  });

  it('cada estado va en una insignia con los colores del Seguimiento', async () => {
    const datasets = [...ochentaYUno(), sinFecha()];
    const { textos, bloques } = await diagramacion(() => render(datasets));
    // Los de la columna Estado (la frecuencia de un eventual también dice «Eventual», en texto)
    const xEstado = textos.find(t => t.texto === 'Estado').x0;
    for (const texto of Object.values(TEXTO_DEL_ESTADO)) {
      const deLaTabla = textos.filter(t => t.texto === texto && t.x0 >= xEstado - 0.01);
      assert.ok(deLaTabla.length > 0, `falta "${texto}"`);
      for (const t of deLaTabla) assert.ok(bloques.some(b => b.hoja === t.hoja && contiene(b, t)), `"${texto}" no está en su insignia`);
    }
    const contenido = contenidoPorHoja(await render(datasets)).join('\n');
    // Fondo y texto de cada insignia, los de la pantalla del Seguimiento: vencido (atrasado y sin respuesta), actualizado, próximo,
    // eventual y sin fecha
    for (const color of ['#F8E1E1', '#8A3434', '#DDF1E6', '#2E6B4C', '#FCE8A8', '#7A5200', '#DCEAF7', '#24507A', '#F4F7FA', '#56677F']) {
      assert.ok(contenido.includes(relleno(color)), `falta el color ${color}`);
    }
  });

  it('un texto que no entra en su celda se corta con «…», en la misma fila', async () => {
    const { textos } = await diagramacion(() => render([larguisimo()]));
    assert.ok(textos.some(t => t.texto.startsWith('Título larguísimo') && t.texto.endsWith('…')), 'el título no se cortó');
    assert.ok(textos.some(t => t.texto.startsWith('Dirección General de un área') && t.texto.endsWith('…')), 'el área no se cortó');
  });

  const casos = [
    ['81 datasets, en varias hojas', ochentaYUno],
    ['un dataset con todo al máximo, entre los 81', () => [...ochentaYUno().slice(0, 30), larguisimo(), ...ochentaYUno().slice(30)]],
    ['un solo dataset, sin fecha', () => [sinFecha()]],
    ['todos eventuales (sin píldora)', () => ochentaYUno().filter(d => d.estado === 'eventual')]
  ];
  for (const [titulo, armar] of casos) {
    it(`nada se pisa: ${titulo}`, async () => {
      const datasets = armar();
      verificarDiagramacion(await diagramacion(() => render(datasets)));
    });
  }
});

// La hoja de cada documento y el flujo en dos columnas (spec 2026-11-05-metricas-pdf-apaisado, 4 y 7)
describe('la hoja apaisada y el flujo en dos columnas', () => {
  const MM = 72 / 25.4;
  const PIE = (k, n) => `Prueba · Hoja ${k} de ${n}`;
  const hojaDePrueba = (doc) => agregarHoja(doc, { derecha: 'Reporte de prueba', fecha: HOY });
  const apaisado = () => nuevoReporte({ titulo: 'Reporte de prueba', hoja: HOJA_APAISADA });
  const cerrar = (doc) => cerrarReporte(doc, { generado: GENERADO, pieDe: PIE });

  it('un reporte apaisado: todas sus hojas, su pie adentro y una tabla que corta de hoja sigue apaisada', async () => {
    const armar = async () => {
      const doc = apaisado();
      const y = hojaDePrueba(doc);
      const filas = Array.from({ length: 60 }, (_, i) => [`Fila ${i + 1}`, 'Un valor']);
      prepararTabla(doc, { columnas: [{ titulo: 'A', ancho: 1 }, { titulo: 'B', ancho: 1 }], filas }).dibujar(y);
      return cerrar(doc);
    };
    const pdf = await armar();
    assert.ok(todasDelTamano(pdf, HOJA_A4_APAISADA));
    const hojas = lineasPorHoja(pdf);
    assert.ok(hojas.length >= 3, `${hojas.length} hojas`);
    hojas.forEach((lineas, k) => assert.ok(lineas.includes(PIE(k + 1, hojas.length)), lineas.join(' | ')));
    assert.ok(hojas.flat().includes('Fila 60'));
    verificarDiagramacion(await diagramacion(armar));
  });

  it('la hoja del documento: la vertical de entrada, con los valores de siempre', () => {
    const vertical = nuevoReporte({ titulo: 'Reporte de prueba' });
    assert.equal(hojaDe(vertical), HOJA_VERTICAL);
    assert.equal(limiteDe(vertical), LIMITE);
    assert.equal(anchoDelRecuadro(vertical), ANCHO_DEL_RECUADRO);
    assert.equal(HOJA_VERTICAL.contenido, CONTENIDO);
    const hoja = apaisado();
    assert.equal(hojaDe(hoja), HOJA_APAISADA);
    assert.ok(Math.abs(HOJA_APAISADA.contenido - 267 * MM) < 0.01);
    assert.ok(limiteDe(hoja) < LIMITE && limiteDe(hoja) < 195 * MM);
    assert.ok(Math.abs(anchoDelRecuadro(hoja) - (HOJA_APAISADA.contenido - (CONTENIDO - ANCHO_DEL_RECUADRO))) < 0.01);
  });

  it('el control de los márgenes mira cada hoja: nada pasa de 282 mm en una apaisada ni de 195 mm en una vertical', () => {
    const texto = (x1, y1 = 100) => ({ hoja: 0, texto: 'Un texto', x0: 50, y0: 90, x1, y1 });
    const con = (tamanos, t) => ({ textos: [t], bloques: [], lineas: [], tamanos });
    const apaisada = [{ ancho: HOJA_A4_APAISADA.ancho, alto: HOJA_A4_APAISADA.alto }];
    const vertical = [{ ancho: HOJA_A4.ancho, alto: HOJA_A4.alto }];
    verificarDiagramacion(con(apaisada, texto(282 * MM)));
    assert.throws(() => verificarDiagramacion(con(apaisada, texto(282 * MM + 1))), /márgenes laterales/);
    assert.throws(() => verificarDiagramacion(con(apaisada, texto(100, 195 * MM + 1))), /superior o inferior/);
    verificarDiagramacion(con(vertical, texto(195 * MM)));
    assert.throws(() => verificarDiagramacion(con(vertical, texto(195 * MM + 1))), /márgenes laterales/);
    // Sin los tamaños, como vertical (los anexos y el Seguimiento)
    assert.throws(() => verificarDiagramacion({ textos: [texto(195 * MM + 1)], bloques: [], lineas: [] }), /márgenes laterales/);
    // Una hoja que no es A4, en ninguna de las dos formas
    assert.throws(() => verificarDiagramacion(con([{ ancho: 612, alto: 1008 }], texto(100))), /no es A4/);
  });

  it('la píldora con un ancho máximo: corta el texto antes de escribirlo y no pasa de ese ancho', async () => {
    const largo = 'Mediana en días hábiles · calculado sin 53 datasets: uno, dos, tres, cuatro, cinco, seis, siete, ocho y nueve';
    let ancho = 0;
    const armar = async () => {
      const doc = apaisado();
      const y = hojaDePrueba(doc);
      const pildora = prepararPildora(doc, largo, { anchoMaximo: 300 });
      ancho = pildora.ancho;
      pildora.dibujar(y, HOJA_APAISADA.derecha - pildora.ancho);
      return cerrar(doc);
    };
    const [lineas] = lineasPorHoja(await armar());
    assert.ok(ancho <= 300.01, String(ancho));
    assert.ok(lineas.some(l => l.endsWith('…') && l.startsWith('Mediana en días hábiles')), lineas.join(' | '));
    verificarDiagramacion(await diagramacion(armar));
    // Con un texto que entra, el ancho es el de hoy y no se corta
    const doc = apaisado();
    assert.equal(prepararPildora(doc, 'Corto', { anchoMaximo: 300 }).ancho, prepararPildora(doc, 'Corto').ancho);
  });

  it('la cabeza de una sección con ancho no sale de su columna', async () => {
    const armar = async () => {
      const doc = apaisado();
      const y = hojaDePrueba(doc);
      const seccion = prepararSeccion(doc, { titulo: 'Una columna', derecha: 'Lo de la derecha', ancho: 200 });
      seccion.dibujar(y, IZQUIERDA + 300);
      return cerrar(doc);
    };
    const { textos } = await diagramacion(armar);
    const izquierda = textos.find(t => t.texto.toUpperCase() === 'UNA COLUMNA');
    const derecha = textos.find(t => t.texto === 'Lo de la derecha');
    assert.ok(Math.abs(izquierda.x0 - (IZQUIERDA + 300)) < 0.01);
    assert.ok(derecha.x1 <= IZQUIERDA + 500.01, String(derecha.x1));
  });

  describe('nuevoFlujo', () => {
    const pieza = (doc, nombre, alto) => ({
      alto,
      dibujar: (y, x) => renglon(doc, nombre, x, y, { ancho: 200, tamano: 8 })
    });
    // Dibuja con `poner` y devuelve dónde cayó cada texto: { hoja, x0, y0 }
    const flujo = async (armar) => {
      const { textos } = await diagramacion(async () => {
        const doc = apaisado();
        armar(doc, hojaDePrueba(doc));
        return cerrar(doc);
      });
      return Object.fromEntries(textos.filter(t => /^(p|cabeza|titulo)/.test(t.texto)).map(t => [t.texto, t]));
    };

    it('va debajo, sigue en la columna de la derecha y después en una hoja nueva', async () => {
      let ancho = 0;
      const t = await flujo((doc, y) => {
        const f = nuevoFlujo(doc, y);
        ancho = f.ancho;
        for (let i = 0; i < 7; i += 1) f.poner(pieza(doc, `p${i}`, 140));
      });
      assert.ok(Math.abs(ancho - (HOJA_APAISADA.contenido - 20) / 2) < 0.01);
      for (const n of ['p0', 'p1', 'p2']) {
        assert.equal(t[n].hoja, 0);
        assert.ok(Math.abs(t[n].x0 - IZQUIERDA) < 0.01, n);
      }
      assert.equal(t.p1.y0, t.p0.y0 + 140);
      assert.equal(t.p3.hoja, 0);
      assert.ok(Math.abs(t.p3.x0 - (IZQUIERDA + ancho + 20)) < 0.01);
      assert.equal(t.p3.y0, t.p0.y0);
      assert.equal(t.p6.hoja, 1);
      assert.ok(Math.abs(t.p6.x0 - IZQUIERDA) < 0.01);
    });

    it('la cabeza va arriba de cada columna, también de la primera, y sinCabeza no la repite', async () => {
      const veces = [];
      const { textos } = await diagramacion(async () => {
        const doc = apaisado();
        const f = nuevoFlujo(doc, hojaDePrueba(doc));
        f.cabeza({ alto: 20, dibujar: (y, x) => { veces.push(x); renglon(doc, 'cabeza', x, y, { ancho: 100, tamano: 8 }); } });
        for (let i = 0; i < 7; i += 1) f.poner(pieza(doc, `p${i}`, 140));
        return cerrar(doc);
      });
      const cabezas = textos.filter(t => t.texto === 'cabeza');
      assert.equal(cabezas.length, 3);
      assert.deepEqual(cabezas.map(c => c.hoja), [0, 0, 1]);
      const conSin = [];
      await diagramacion(async () => {
        const doc = apaisado();
        const f = nuevoFlujo(doc, hojaDePrueba(doc));
        f.cabeza({ alto: 20, dibujar: () => conSin.push('cabeza') });
        f.poner(pieza(doc, 'p0', 10), { sinCabeza: true });
        f.poner(pieza(doc, 'p1', 10));
        return cerrar(doc);
      });
      assert.deepEqual(conSin, []);
    });

    it('elige el lugar antes de dibujar: una pieza que no entra con su cabeza no la deja sola al pie', async () => {
      const t = await flujo((doc, y) => {
        const f = nuevoFlujo(doc, y);
        f.poner(pieza(doc, 'p0', limiteDe(doc) - y - 40));
        // Cambia de columna con la cabeza puesta: en la derecha entran las dos, juntas
        f.cabeza({ alto: 20, dibujar: (yC, x) => renglon(doc, 'cabeza', x, yC, { ancho: 100, tamano: 8 }) });
        f.poner(pieza(doc, 'p1', 60));
      });
      assert.equal(t.cabeza.hoja, 0);
      assert.equal(t.p1.hoja, 0);
      assert.ok(Math.abs(t.cabeza.x0 - t.p1.x0) < 0.01, 'en la misma columna');
      assert.equal(t.p1.y0, t.cabeza.y0 + 20);
    });

    it('debajo de un título, una pieza que no entra en la columna vacía pasa a una hoja nueva, donde sí entra', async () => {
      const { textos } = await diagramacion(async () => {
        const doc = apaisado();
        const y = hojaDePrueba(doc);
        renglon(doc, 'titulo', IZQUIERDA, y, { ancho: 200, tamano: 8 });
        const f = nuevoFlujo(doc, y + 100);
        f.poner(pieza(doc, 'p0', limiteDe(doc) - y - 50));
        return cerrar(doc);
      });
      const delTexto = (n) => textos.find(t => t.texto === n);
      assert.equal(delTexto('titulo').hoja, 0);
      assert.equal(delTexto('p0').hoja, 1);
      assert.ok(Math.abs(delTexto('p0').x0 - IZQUIERDA) < 0.01);
    });

    it('saltarColumna: lo que sigue va a la derecha o en una hoja nueva', async () => {
      const t = await flujo((doc, y) => {
        const f = nuevoFlujo(doc, y);
        f.poner(pieza(doc, 'p0', 10));
        f.saltarColumna();
        f.poner(pieza(doc, 'p1', 10));
        f.saltarColumna();
        f.poner(pieza(doc, 'p2', 10));
      });
      assert.equal(t.p1.hoja, 0);
      assert.ok(t.p1.x0 > t.p0.x0);
      assert.equal(t.p2.hoja, 1);
    });
  });
});

describe('la base de los reportes', () => {
  const PIE = (k, n) => `Prueba · Hoja ${k} de ${n}`;
  const hojaDePrueba = (doc) => agregarHoja(doc, { derecha: 'Reporte de prueba', fecha: HOY });

  it('el pie va en las hojas que agregó agregarHoja, numeradas sobre todas las del documento', async () => {
    const doc = nuevoReporte({ titulo: 'Reporte de prueba' });
    hojaDePrueba(doc);
    // Una hoja que dibuja otro (como las del Seguimiento en el reporte por área, con su propio pie): la base no le pone el suyo
    doc.addPage();
    hojaDePrueba(doc);
    const pdf = await cerrarReporte(doc, { generado: GENERADO, pieDe: PIE });
    const hojas = lineasPorHoja(pdf);
    assert.equal(hojas.length, 3);
    assert.ok(hojas[0].includes('Prueba · Hoja 1 de 3'), hojas[0].join(' | '));
    assert.deepEqual(hojas[1], []);
    assert.ok(hojas[2].includes('Prueba · Hoja 3 de 3'), hojas[2].join(' | '));
    assert.ok(todasDelTamano(pdf, HOJA_A4));
  });

  it('hojasDe cuenta las hojas del documento hasta ahora: las de agregarHoja y las que dibujó otro', async () => {
    const doc = nuevoReporte({ titulo: 'Reporte de prueba' });
    assert.equal(hojasDe(doc), 0);
    hojaDePrueba(doc);
    assert.equal(hojasDe(doc), 1);
    // Una hoja que dibuja otro (como las del Seguimiento en el reporte por área)
    doc.addPage();
    assert.equal(hojasDe(doc), 2);
    // lugarPara también agrega hojas, cuando lo que sigue no entra
    lugarPara(doc, LIMITE - 1, 100);
    assert.equal(hojasDe(doc), 3);
    hojaDePrueba(doc);
    assert.equal(hojasDe(doc), 4);
    const hojas = lineasPorHoja(await cerrarReporte(doc, { generado: GENERADO, pieDe: PIE }));
    assert.equal(hojas.length, 4);
    assert.ok(hojas[3].includes('Prueba · Hoja 4 de 4'), hojas[3].join(' | '));
  });

  it('un reporte sin hojas no se cierra', async () => {
    await assert.rejects(cerrarReporte(nuevoReporte({ titulo: 'Vacío' }), { generado: GENERADO, pieDe: PIE }), /no tiene hojas/);
  });

  it('la tabla no deja su encabezado solo al pie de una hoja: pasa con la primera fila a la siguiente', async () => {
    const doc = nuevoReporte({ titulo: 'Reporte de prueba' });
    hojaDePrueba(doc);
    prepararTabla(doc, { columnas: [{ titulo: 'Columna A', ancho: 1 }, { titulo: 'Columna B', ancho: 1 }], filas: [['uno', 'dos']] })
      .dibujar(LIMITE - 20);
    const hojas = lineasPorHoja(await cerrarReporte(doc, { generado: GENERADO, pieDe: PIE }));
    assert.equal(hojas.length, 2);
    assert.ok(!hojas[0].includes('Columna A'), hojas[0].join(' | '));
    const i = hojas[1].indexOf('Columna A');
    assert.deepEqual(hojas[1].slice(i, i + 4), ['Columna A', 'Columna B', 'uno', 'dos']);
    // La hoja nueva lleva el encabezado de la anterior
    assert.ok(hojas[1].includes('Reporte de prueba'));
  });

  it('la píldora en sol (un aviso) y un estado que no es una insignia va como texto', async () => {
    const doc = nuevoReporte({ titulo: 'Reporte de prueba' });
    let y = hojaDePrueba(doc);
    y = dibujarPildora(doc, 'Calculado sin 1 dataset', y, { tono: 'sol' });
    const render = () => prepararTabla(doc, {
      columnas: [{ titulo: 'Dataset', ancho: 3 }, { titulo: 'Estado', ancho: 1 }],
      filas: [['Uno', 'Otro estado'], ['Dos', 'Proto']], estados: ['inventado', '__proto__']
    }).dibujar(y);
    const { textos, bloques } = await diagramacion(async () => {
      render();
      await cerrarReporte(doc, { generado: GENERADO, pieDe: PIE });
    });
    for (const texto of ['Otro estado', 'Proto']) {
      const t = textos.find(c => c.texto === texto);
      assert.ok(t && !bloques.some(b => contiene(b, t)), `"${texto}" no va como texto`);
    }
    const otro = nuevoReporte({ titulo: 'Reporte de prueba' });
    dibujarPildora(otro, 'Calculado sin 1 dataset', hojaDePrueba(otro), { tono: 'sol' });
    const contenido = contenidoPorHoja(await cerrarReporte(otro, { generado: GENERADO, pieDe: PIE }))[0];
    assert.ok(contenido.includes(relleno('#FDF1CC')) && contenido.includes(relleno('#7A5200')), 'la píldora no está en sol');
  });
});

// La base para lo que no es una tabla (Ruling 22): los elementos se miden antes de dibujarlos, lugarPara pasa a una hoja nueva lo que
// no entra antes del pie, dibujarJuntos no deja un título solo al final de una hoja, y el recuadro gris o con borde azul (spec 5.1)
describe('la base de los reportes: medidas, lugar y recuadros', () => {
  const PIE = (k, n) => `Prueba · Hoja ${k} de ${n}`;
  const hojaDePrueba = (doc) => agregarHoja(doc, { derecha: 'Reporte de prueba', fecha: HOY });
  const cerrar = (doc) => cerrarReporte(doc, { generado: GENERADO, pieDe: PIE });

  it('lugarPara deja la y si el alto entra antes del pie y, si no, pasa a una hoja nueva con el encabezado de la última', async () => {
    const doc = nuevoReporte({ titulo: 'Reporte de prueba' });
    const tope = hojaDePrueba(doc);
    assert.equal(lugarPara(doc, tope, 100), tope);
    assert.equal(lugarPara(doc, LIMITE - 100, 100), LIMITE - 100);
    // No entra: la hoja nueva empieza donde empezó la anterior
    const nueva = lugarPara(doc, LIMITE - 99, 100);
    assert.equal(nueva, tope);
    // En una hoja sin nada dibujado, algo más alto que una hoja no agrega hojas en blanco
    assert.equal(lugarPara(doc, nueva, 10000), nueva);
    const hojas = lineasPorHoja(await cerrar(doc));
    assert.equal(hojas.length, 2);
    assert.ok(hojas[1].includes('Reporte de prueba') && hojas[1].includes(formatoLargo(HOY)), hojas[1].join(' | '));
    assert.ok(hojas[1].includes('Prueba · Hoja 2 de 2'));
  });

  it('cada elemento mide lo que dibuja: devuelve la y de abajo más el aire de la base', async () => {
    const doc = nuevoReporte({ titulo: 'Reporte de prueba' });
    let y = hojaDePrueba(doc);
    const elementos = [
      prepararTitulo(doc, { rotulo: 'Prueba · rótulo', titulo: 'Un título largo que ocupa dos líneas en la hoja A4 con la letra de veinte puntos' }),
      prepararTitulo(doc, { titulo: 'Sin rótulo' }),
      prepararPildora(doc, 'Mediana en días hábiles · con todos los datasets'),
      prepararPildora(doc, 'Calculado sin 1 dataset', { tono: 'sol' }),
      prepararTarjetas(doc, [{ valor: 40, rotulo: 'avisos y notas a la DGMIT' }, { valor: 0, rotulo: 'datasets nuevos' }]),
      prepararSeccion(doc, { titulo: 'Una sección', derecha: 'Lo de la derecha' }),
      prepararParrafo(doc, 'Un párrafo de texto. '.repeat(30)),
      prepararRecuadro(doc, { rotulo: 'Gestión externa', contenido: prepararParrafo(doc, 'Adentro del recuadro. '.repeat(10), { ancho: ANCHO_DEL_RECUADRO }) }),
      prepararRecuadro(doc, { rotulo: 'Cómo se cuenta', contenido: prepararParrafo(doc, 'Texto', { ancho: ANCHO_DEL_RECUADRO }) }, { tono: 'gris' })
    ];
    for (const elemento of elementos) {
      assert.ok(elemento.alto > 0, JSON.stringify(elemento));
      const siguiente = elemento.dibujar(y);
      assert.ok(Math.abs(siguiente - (y + elemento.alto + ENTRE)) < 1e-9, `${siguiente} ≠ ${y} + ${elemento.alto} + ${ENTRE}`);
      y = siguiente;
    }
    assert.ok(y <= LIMITE, `${y} > ${LIMITE}`);
    // La cabeza de una sección es la del Seguimiento, con su alto (la base no copia su letra)
    assert.equal(prepararSeccion(doc, { titulo: 'Otra' }).alto, ALTO_DE_LA_CABEZA_DE_SECCION);
    await cerrar(doc);
    // Sin tarjetas, nada (alto 0)
    assert.equal(prepararTarjetas(nuevoReporte({ titulo: 'x' }), []).alto, 0);
  });

  it('el recuadro azul lleva el filete del acento a la izquierda; el gris, no; el contenido va adentro y la diagramación cierra', async () => {
    let azul;
    let gris;
    const { textos, bloques, acentos, lineas } = await diagramacion(async () => {
      const doc = nuevoReporte({ titulo: 'Reporte de prueba' });
      let y = hojaDePrueba(doc);
      azul = prepararRecuadro(doc, { rotulo: 'Gestión externa · mediana en días hábiles', contenido: prepararParrafo(doc, 'Adentro del azul. '.repeat(20), { ancho: ANCHO_DEL_RECUADRO }) });
      gris = prepararRecuadro(doc, { rotulo: 'Cómo se cuenta', contenido: prepararParrafo(doc, 'Adentro del gris.', { ancho: ANCHO_DEL_RECUADRO }) }, { tono: 'gris' });
      y = azul.dibujar(y);
      gris.dibujar(y);
      await cerrar(doc);
    });
    verificarDiagramacion({ textos, bloques, lineas });
    // Los dos recuadros, del ancho útil y con el alto que midieron
    const recuadros = bloques.filter(b => Math.abs(b.x0 - IZQUIERDA) < 0.01 && Math.abs(b.x1 - (IZQUIERDA + CONTENIDO)) < 0.01);
    assert.equal(recuadros.length, 2, JSON.stringify(bloques));
    assert.ok(Math.abs((recuadros[0].y1 - recuadros[0].y0) - azul.alto) < 1e-9);
    assert.ok(Math.abs((recuadros[1].y1 - recuadros[1].y0) - gris.alto) < 1e-9);
    // El filete del acento, solo en el azul y de su alto
    assert.equal(acentos.length, 1, JSON.stringify(acentos));
    assert.ok(Math.abs(acentos[0].y0 - recuadros[0].y0) < 0.01 && Math.abs(acentos[0].y1 - recuadros[0].y1) < 0.01);
    // El rótulo en mayúsculas y el contenido, adentro de su recuadro
    for (const [texto, recuadro] of [['GESTIÓN EXTERNA · MEDIANA EN DÍAS HÁBILES', recuadros[0]], ['CÓMO SE CUENTA', recuadros[1]], ['Adentro del gris.', recuadros[1]]]) {
      const t = textos.find(c => c.texto === texto);
      assert.ok(t && contiene(recuadro, t), texto);
    }
    assert.ok(textos.filter(c => c.texto.startsWith('Adentro del azul')).every(t => contiene(recuadros[0], t)));
  });

  it('un título viaja con lo primero que le sigue: si no entran juntos, pasan juntos a la hoja siguiente', async () => {
    const doc = nuevoReporte({ titulo: 'Reporte de prueba' });
    const tope = hojaDePrueba(doc);
    const seccion = prepararSeccion(doc, { titulo: 'La sección que no queda sola' });
    const recuadro = prepararRecuadro(doc, { rotulo: 'El recuadro', contenido: prepararParrafo(doc, 'Lo que sigue al título.', { ancho: ANCHO_DEL_RECUADRO }) });
    // La sección entra sola al pie de la hoja, pero no con el recuadro
    const y = LIMITE - seccion.alto - 1;
    const fin = dibujarJuntos(doc, y, [seccion, recuadro]);
    assert.ok(Math.abs(fin - (tope + seccion.alto + ENTRE + recuadro.alto + ENTRE)) < 1e-9);
    // Si entran, quedan donde están
    const otro = nuevoReporte({ titulo: 'Reporte de prueba' });
    const arriba = hojaDePrueba(otro);
    const sola = prepararSeccion(otro, { titulo: 'Arriba' });
    assert.ok(Math.abs(dibujarJuntos(otro, arriba, [sola]) - (arriba + sola.alto + ENTRE)) < 1e-9);
    await cerrar(otro);
    const hojas = lineasPorHoja(await cerrar(doc));
    assert.equal(hojas.length, 2);
    assert.ok(!hojas[0].includes('LA SECCIÓN QUE NO QUEDA SOLA'), hojas[0].join(' | '));
    const i = hojas[1].indexOf('LA SECCIÓN QUE NO QUEDA SOLA');
    assert.ok(i !== -1 && hojas[1].indexOf('EL RECUADRO') > i, hojas[1].join(' | '));
  });

  it('la tabla mide lo que tiene que entrar junto con lo de antes: el encabezado y la primera fila', () => {
    const doc = nuevoReporte({ titulo: 'Reporte de prueba' });
    hojaDePrueba(doc);
    const columnas = [{ titulo: 'Columna A', ancho: 1 }, { titulo: 'Columna B', ancho: 1 }];
    const una = prepararTabla(doc, { columnas, filas: [['uno', 'dos']] });
    const dos = prepararTabla(doc, { columnas, filas: [['uno', 'dos'], ['tres', 'cuatro']] });
    assert.ok(una.alto > 0);
    assert.equal(dos.alto, una.alto);
    assert.equal(prepararTabla(doc, { columnas, filas: [] }).alto, 0);
  });

  // Como el grupo de la portada del Por área: una tabla con `cabeza` (la de su sección) la repite arriba de su encabezado en cada hoja
  // nueva en que sigue; la primera vez la dibuja quien la llama, junto con la tabla (dibujarJuntos)
  it('una tabla con cabeza la repite arriba de su encabezado en cada hoja nueva en que sigue', async () => {
    const doc = nuevoReporte({ titulo: 'Reporte de prueba' });
    const columnas = [{ titulo: 'Columna A', ancho: 1 }, { titulo: 'Columna B', ancho: 1 }];
    const filas = Array.from({ length: 90 }, (_, i) => [`Fila ${String(i + 1).padStart(2, '0')}`, 'algo']);
    const cabeza = prepararSeccion(doc, { titulo: 'Enero de 2027', derecha: '90 datasets' });
    dibujarJuntos(doc, hojaDePrueba(doc), [cabeza, prepararTabla(doc, { columnas, filas, cabeza })]);
    const hojas = lineasPorHoja(await cerrar(doc));
    assert.ok(hojas.length >= 3, `${hojas.length} hojas`);
    hojas.forEach((lineas, k) => {
      const i = lineas.indexOf('ENERO DE 2027');
      // Una vez por hoja, arriba del encabezado de la tabla, que va antes de las filas
      assert.equal(lineas.filter(l => l === 'ENERO DE 2027').length, 1, `hoja ${k + 1}: ${lineas.join(' | ')}`);
      assert.ok(i !== -1 && lineas.indexOf('90 datasets') > i && lineas.indexOf('Columna A') > i, `hoja ${k + 1}`);
      assert.ok(lineas.findIndex(l => l.startsWith('Fila ')) > lineas.indexOf('Columna A'), `hoja ${k + 1}`);
    });
    // Cada fila una sola vez, en orden
    assert.deepEqual(hojas.flat().filter(l => l.startsWith('Fila ')), filas.map(f => f[0]));
    // Sin cabeza, como siempre: el encabezado de la tabla solo
    const otro = nuevoReporte({ titulo: 'Reporte de prueba' });
    prepararTabla(otro, { columnas, filas }).dibujar(agregarHoja(otro, { derecha: 'Reporte de prueba', fecha: HOY }));
    const sinCabeza = lineasPorHoja(await cerrar(otro));
    assert.ok(sinCabeza.length >= 3 && sinCabeza.every(lineas => !lineas.includes('ENERO DE 2027') && lineas.includes('Columna A')));
  });

  it('una tabla con cabeza: nada se pisa', async () => {
    const columnas = [{ titulo: 'Columna A', ancho: 1 }, { titulo: 'Columna B', ancho: 1 }];
    const filas = Array.from({ length: 90 }, (_, i) => [`Fila ${i + 1}`, 'algo '.repeat(1 + (i % 9))]);
    verificarDiagramacion(await diagramacion(async () => {
      const doc = nuevoReporte({ titulo: 'Reporte de prueba' });
      const cabeza = prepararSeccion(doc, { titulo: 'Enero de 2027', derecha: '90 datasets' });
      dibujarJuntos(doc, hojaDePrueba(doc), [cabeza, prepararTabla(doc, { columnas, filas, cabeza })]);
      await cerrar(doc);
    }));
  });

  it('una celda de una tabla llega hasta 4 líneas y lo demás se corta, salvo que la tabla pida otras', async () => {
    const columnas = [{ titulo: 'Columna A', ancho: 1 }, { titulo: 'Columna B', ancho: 6 }];
    const filas = [[`${'palabra '.repeat(30)}final`, 'corta']];
    const dibujar = async (opciones) => {
      const doc = nuevoReporte({ titulo: 'Reporte de prueba' });
      prepararTabla(doc, { columnas, filas, ...opciones }).dibujar(hojaDePrueba(doc));
      return lineasPorHoja(await cerrar(doc)).flat().join(' ');
    };
    const siempre = await dibujar({});
    assert.ok(siempre.includes('…') && !siempre.includes('final'), siempre);
    assert.equal(await dibujar({ lineas: 4 }), siempre);
    const conLugar = await dibujar({ lineas: 40 });
    assert.ok(conLugar.includes('final') && !conLugar.includes('…'), conLugar);
  });

  // La aclaración de una tabla (como la de la diferencia en la comparación del Informe anual) viaja con su última fila: nunca queda sola
  // arriba de una hoja
  it('la aclaración de una tabla viaja con su última fila: si no entran las dos, la última fila pasa a la hoja siguiente', async () => {
    const columnas = [{ titulo: 'Columna A', ancho: 1 }, { titulo: 'Columna B', ancho: 1 }];
    const filas = [['uno', 'dos'], ['tres', 'cuatro'], ['cinco', 'seis']];
    const ACLARACION = 'Lo que explica la tabla.';
    const conAclaracion = (doc, deLaTabla = filas) => prepararTabla(doc, { columnas, filas: deLaTabla, aclaracion: prepararParrafo(doc, ACLARACION) });
    // Lo que ocupa la tabla sola (dibujada una vez para medirla)
    const medida = nuevoReporte({ titulo: 'Reporte de prueba' });
    const y0 = hojaDePrueba(medida);
    const altoDeLaTabla = prepararTabla(medida, { columnas, filas }).dibujar(y0) - ENTRE - y0;
    // Desde donde la tabla entra justo, pero la aclaración ya no: la última fila pasa a la hoja 2, con el encabezado y la aclaración debajo
    const justo = LIMITE - altoDeLaTabla - 1;
    const dibujar = async (tabla) => {
      const doc = nuevoReporte({ titulo: 'Reporte de prueba' });
      hojaDePrueba(doc);
      const yDespues = tabla(doc).dibujar(justo);
      return { hojas: lineasPorHoja(await cerrar(doc)), yDespues };
    };
    const { hojas, yDespues } = await dibujar(conAclaracion);
    assert.equal(hojas.length, 2);
    assert.ok(hojas[0].includes('uno') && hojas[0].includes('tres') && !hojas[0].includes('cinco') && !hojas[0].includes(ACLARACION),
      hojas[0].join(' | '));
    const i = hojas[1].indexOf('Columna A');
    assert.deepEqual(hojas[1].slice(i, i + 5), ['Columna A', 'Columna B', 'cinco', 'seis', ACLARACION]);
    // Devuelve la y de debajo de la aclaración, con el aire de la base
    assert.ok(yDespues < LIMITE, `${yDespues}`);
    // Sin aclaración, desde el mismo lugar la tabla entra entera en la hoja 1
    const sin = await dibujar((doc) => prepararTabla(doc, { columnas, filas }));
    assert.equal(sin.hojas.length, 1);
    // Con lugar para todo, la aclaración va debajo de la última fila, en la misma hoja
    const doc = nuevoReporte({ titulo: 'Reporte de prueba' });
    conAclaracion(doc).dibujar(hojaDePrueba(doc));
    const unaHoja = lineasPorHoja(await cerrar(doc));
    assert.equal(unaHoja.length, 1);
    assert.equal(unaHoja[0][unaHoja[0].indexOf('seis') + 1], ACLARACION);
    // Una tabla de una fila mide también su aclaración (es lo que tiene que entrar con lo de antes); sin filas, nada
    const otro = nuevoReporte({ titulo: 'Reporte de prueba' });
    hojaDePrueba(otro);
    const parrafo = prepararParrafo(otro, ACLARACION);
    assert.equal(conAclaracion(otro, [['uno', 'dos']]).alto, prepararTabla(otro, { columnas, filas: [['uno', 'dos']] }).alto + ENTRE + parrafo.alto);
    assert.equal(conAclaracion(otro, filas).alto, prepararTabla(otro, { columnas, filas }).alto);
    assert.equal(conAclaracion(otro, []).alto, 0);
    // Nada se pisa
    verificarDiagramacion(await diagramacion(async () => {
      const d = nuevoReporte({ titulo: 'Reporte de prueba' });
      hojaDePrueba(d);
      conAclaracion(d).dibujar(justo);
      await cerrar(d);
    }));
  });
});

// =====================================================
// Métricas del año (spec 2026-10-24-metricas-y-reportes, 5: lo mismo que la pestaña Métricas)
// =====================================================

const GENERADO_METRICAS = { momento: '2026-10-24 15:20:41', por: 'Usuario Ejemplo' };
const renderMetricas = (datos) => renderMetricasDelAnio(datos, { generado: GENERADO_METRICAS });
const tituloDe = (mapa, id) => [...mapa.values()].find(f => f.dataset.id === id)?.dataset?.titulo;

// Las métricas de 2026 de los casos reales (tests/metricas-casos.js), como las arma el PDF en vivo (metricasConOpciones), con las dos vistas de
// la hoja 1, más la combinación con que se pidieron. La de la unidad elegida es la misma vista, como en enVivo. De entrada en días corridos,
// como las pide siempre el servidor (spec 2026-11-07-metricas-cajones-y-ciclos, 4: sin selector de días)
const metricasDeLosCasos = ({ estadistico = 'mediana', dias = 'corridos', sin = [], mapa = mapaDeLosCasos(), al = HOY_DE_LAS_METRICAS, ...resto } = {}) => {
  const casos = casosDe(mapa, { hoy: al });
  const opciones = { anio: 2026, al, sin };
  const vista = vistaDe(casos, { ...opciones, estadistico, dias });
  const circuitoEn = (unidad) => (unidad === dias ? vista.circuito : vistaDe(casos, { ...opciones, estadistico, dias: unidad }).circuito);
  return {
    anio: 2026, al, en_vivo: true, aviso_foto: null, anios: [2026], vista,
    cinta: cintasDeLaVista(vista, { estadistico, dias }),
    contexto: contextoDelAnio(mapa, opciones),
    trabajo: trabajoDelAnio(mapa, casos, { ...opciones, estadistico }),
    areas: areasYTemas(mapa, opciones),
    sin_titulos: sin.map(id => tituloDe(mapa, id)).filter(Boolean),
    circuito_en_corridos: circuitoEn('corridos'),
    circuito_en_habiles: circuitoEn('habiles'),
    estadistico, dias, ...resto
  };
};

// Los casos reales con una nota DGMIT entregada al área para Comercios habilitados por rubro (el 61, avisado y vencido): el tramo
// de la DGMIT y el del área ya se cuentan
const conNotaDgmit = () => {
  const mapa = mapaDeLosCasos();
  const fuentes = [...mapa.values()].find(f => f.dataset.id === 61);
  fuentes.notasDgmit = [notaDgmit({ recibida: '2026-02-10', datasets: [{ id: 61, titulo: fuentes.dataset.titulo }] })];
  return mapa;
};

// Los destildados con lo más largo que puede decir cada celda de la lista de casos (spec 2026-11-05-metricas-frase-en-los-casos, 9, y
// 2026-11-07-metricas-cajones-y-ciclos, 4: los días corridos y, entre paréntesis, los hábiles): los días con corridos y ninguno hábil
// («(en el día, en días hábiles)», «(menos de 1 hábil)»), que es el paréntesis más largo, y tres cifras en las dos unidades,
// «Reiteración», el origen, «email mensual de vencidos», un título y un área como los más largos que hay
const FILAS_LARGAS = [
  {
    dataset_id: 901, titulo: 'Relevamiento de los espacios reservados para motos en la vía pública municipal',
    area: 'Dirección General de Promoción de Derechos de los Adultos y Adultas Mayores', gestion: 'externa', contar: false,
    vencimiento: '2025-03-31', aviso: { fecha: '2025-12-06', texto: 'avisado ya vencido', que: 'email mensual de vencidos' },
    nota: { numero: '1234/26', tipo: 'Reiteración', texto: '4 días corridos (en el día, en días hábiles) desde el aviso' },
    recibido: { fecha: '2026-09-10', texto: '4 días corridos (en el día, en días hábiles) desde la nota', origen: 'Los entregó el área' },
    carga: { fecha: '2026-09-30', texto: '4 días corridos (en el día, en días hábiles) desde que se recibió' }
  },
  {
    dataset_id: 902, titulo: 'Un dataset interno', area: 'Un área', gestion: 'interna', contar: false, vencimiento: '2026-03-31',
    aviso: { fecha: '2026-01-30', texto: '4 días corridos (en el día, en días hábiles) antes del vencimiento', que: 'email de 60 días' },
    nota: { numero: null, tipo: '', texto: '' },
    recibido: { fecha: null, texto: 'en curso, 4 días corridos (menos de 1 hábil) desde el aviso', origen: '' },
    carga: { fecha: null, texto: '' }
  },
  {
    dataset_id: 903, titulo: 'Un dataset de una fuente pública', area: 'Un área', gestion: 'externa', contar: false, vencimiento: '2026-03-31',
    aviso: { fecha: '2026-02-19', texto: 'se dio de alta con el vencimiento ya cerca', que: 'Nota Digital 12/26' },
    nota: { numero: '1235/26', tipo: 'Reiteración', texto: '308 días corridos (221 hábiles) desde el aviso' },
    recibido: { fecha: '2026-03-25', texto: '', origen: 'Fuente pública' },
    carga: { fecha: '2026-09-30', texto: '308 días corridos (221 hábiles) desde que se obtuvo' }
  }
];
const conFilasLargas = () => {
  const datos = metricasDeLosCasos({ estadistico: 'promedio', dias: 'corridos', sin: [11] });
  return { ...datos, vista: { ...datos.vista, casos: FILAS_LARGAS } };
};

// Un circuito con todo lo que puede decir una flecha (cifras grandes y orientativas, en curso, pendientes, la frase y los hábiles), para ver que
// entra. Los en curso y los pendientes ya no se dibujan en la hoja 1 (spec 2026-11-07-metricas-cajones-y-ciclos, 6): van en «Cómo se cuenta»
const TRAMOS_A_MANO = {
  aviso: ['Aviso anticipado', 'Del aviso al vencimiento', 'DDPC', false],
  tramite: ['Redacción y entrega de nota', 'Del aviso a la nota en el área', 'DGMIT y DA', true],
  respuesta: ['Respuesta del área', 'De la nota a la entrega', 'Área', false],
  produccion: ['Producción del relevamiento', 'Del aviso a la entrega', 'DGMIT y DIT', true],
  carga: ['Preparación y carga', 'De la entrega a la carga', 'DDPC', false]
};
const tramoAMano = (clave, valor, dias = 'corridos') => {
  const [nombre, desdeHasta, responsable, dgmit] = TRAMOS_A_MANO[clave];
  return {
    clave, nombre, desde_hasta: desdeHasta, responsable, dgmit,
    cifra: valor === 0
      ? { valor: 0, texto: 'En el día', unidad: '', debajo: `promedio en días ${dias}`, ciclos: 3, ciclos_texto: '3 ciclos', en_el_dia: true, orientativo: true }
      : { valor, texto: String(valor), unidad: unidadDe(valor, dias), debajo: 'promedio de 1234 ciclos', ciclos: 1234, ciclos_texto: '1234 ciclos', en_el_dia: false, orientativo: false },
    vacio: null,
    en_curso: ['respuesta', 'produccion'].includes(clave) ? { n: 1234, valor: 9876, texto: `1234 sin datos registrados todavía, hace 9876 ${unidadDe(9876, dias)} (promedio)` } : null,
    pendientes: clave === 'tramite' ? 1234 : null,
    pendientes_texto: clave === 'tramite' ? '1234 notas pendientes de carga de ciclos abiertos' : null,
    anticipacion_texto: clave === 'aviso' && valor !== 0 ? `${unidadDe(valor, dias)} de anticipación` : null,
    como_se_cuenta: COMO_SE_CUENTA[clave],
    habiles: null,
    habiles_texto: '',
    modal: null
  };
};
// El paréntesis de cada tramo en días corridos, como lo arma el servidor (habiles_texto: textoDeHabiles con su cifra y la del mismo tramo en
// hábiles), para los tramos cambiados a mano
const conLosParentesis = (datos) => {
  for (const g of ['externa', 'interna']) {
    for (const t of datos.circuito_en_corridos[g]) t.habiles_texto = textoDeHabiles(t.cifra, datos.circuito_en_habiles[g].find(h => h.clave === t.clave)?.cifra);
  }
  return datos;
};
// Lo más largo de «Cómo se cuenta» que sale de los cajones: cuatro cifras, «menos de 1 hábil»
const ACLARACIONES_LARGAS = {
  pendientes: { n: 1234, texto: '1234 notas DGMIT de ciclos abiertos están pendientes de carga: cuentan en la redacción y entrega de nota cuando se cargan.' },
  en_curso: (enElTramo) => ({
    n: 1234,
    texto: `1234 ciclos abiertos todavía no tienen datos registrados, hace 9876 días corridos (7054 hábiles, promedio): cuentan en ${enElTramo} cuando se registra la actualización.`
  })
};
const conCircuitoCompleto = () => {
  const datos = metricasDeLosCasos({ estadistico: 'promedio', dias: 'corridos' });
  datos.vista.circuito.externa = [tramoAMano('aviso', 1234), tramoAMano('tramite', 1), tramoAMano('respuesta', 4567), tramoAMano('carga', 0)];
  datos.vista.circuito.interna = [tramoAMano('aviso', 41), tramoAMano('produccion', 999), tramoAMano('carga', 1)];
  datos.circuito_en_habiles = {
    externa: [tramoAMano('aviso', 1234, 'habiles'), tramoAMano('tramite', 1, 'habiles'), tramoAMano('respuesta', 4567, 'habiles'), tramoAMano('carga', 0, 'habiles')],
    interna: [tramoAMano('aviso', 0, 'habiles'), tramoAMano('produccion', 999, 'habiles'), tramoAMano('carga', 1, 'habiles')]
  };
  const { aclaraciones } = datos.vista.circuito;
  Object.assign(aclaraciones.externa, { pendientes: ACLARACIONES_LARGAS.pendientes, en_curso: ACLARACIONES_LARGAS.en_curso('la respuesta del área') });
  Object.assign(aclaraciones.interna, { en_curso: ACLARACIONES_LARGAS.en_curso('la producción del relevamiento') });
  return conLosParentesis(datos);
};

// La letra del circuito (LETRAS_DEL_CIRCUITO, spec 2026-11-07-metricas-cajones-y-ciclos, 6), con números inventados. Las notas DGMIT cargadas: la
// redacción y la respuesta del área con cifra, y la respuesta del área y la producción del relevamiento con dos ciclos (orientativas)
const conRespuestaConCifra = () => {
  const datos = metricasDeLosCasos();
  const poner = (circuito, unidad) => {
    const cifra = (n, c, orientativo) => ({ valor: n, texto: String(n), unidad, debajo: `mediana de ${c} ciclos`, ciclos: c, ciclos_texto: `${c} ciclos`, en_el_dia: false, orientativo });
    const de = (clave) => circuito.externa.find(t => t.clave === clave);
    Object.assign(de('tramite'), { cifra: cifra(53, 139, false), vacio: null, pendientes_texto: '47 notas pendientes de carga de ciclos abiertos' });
    Object.assign(de('respuesta'), { cifra: cifra(83, 2, true), vacio: null, en_curso: { n: 47, valor: 140, texto: `47 sin datos registrados todavía, hace 140 ${unidad} (mediana)` } });
    const produccion = circuito.interna.find(t => t.clave === 'produccion');
    Object.assign(produccion, { cifra: cifra(113, 2, true), vacio: null, en_curso: { n: 47, valor: 151, texto: `47 sin datos registrados todavía, hace 151 ${unidad} (mediana)` } });
  };
  poner(datos.circuito_en_corridos, 'días corridos');
  poner(datos.circuito_en_habiles, 'días hábiles');
  return conLosParentesis(datos);
};
// Sin el orientativo en ninguna tarjeta (con más ciclos)
const sinElOrientativo = (datos) => {
  for (const circuito of [datos.circuito_en_corridos, datos.circuito_en_habiles]) {
    for (const g of ['externa', 'interna']) for (const t of circuito[g]) if (t.cifra) t.cifra = { ...t.cifra, orientativo: false };
  }
  return datos;
};
// Una frase de cuatro renglones en la columna más angosta (la externa), con la letra más grande
const FRASE_DE_CUATRO = 'Se cuenta desde que la DGMIT y la DA entregan la nota hasta que la DDPC recibe la actualización, con los datos que preparó el área responsable.';
// Las tarjetas más altas: con las notas DGMIT cargadas, el orientativo en todas, la frase de cuatro renglones y, en la respuesta del área, sin
// cifra, un vacío de tres renglones con su porqué debajo
const conTodoAlto = ({ porQue = 'Se empieza a contar cuando haya notas DGMIT cargadas en el Seguimiento de cada dataset.' } = {}) => {
  const datos = conRespuestaConCifra();
  for (const circuito of [datos.circuito_en_corridos, datos.circuito_en_habiles]) {
    for (const g of ['externa', 'interna']) {
      for (const t of circuito[g]) {
        if (t.cifra) t.cifra = { ...t.cifra, orientativo: true };
        t.como_se_cuenta = FRASE_DE_CUATRO;
      }
    }
    Object.assign(circuito.externa.find(t => t.clave === 'respuesta'), {
      cifra: null, en_curso: null, vacio: { titulo: 'Todavía no hay notas DGMIT cargadas en ningún ciclo del año', texto: porQue }
    });
  }
  return conLosParentesis(datos);
};
// Un porqué de cinco renglones para el vacío de la respuesta del área: con él, las dos gestiones no entran en la hoja 1 ni con la letra más chica
const POR_QUE_LARGO = 'Se empieza a contar cuando haya notas DGMIT cargadas en el Seguimiento de cada dataset, con la fecha en que la DGMIT y la DA la entregaron al área.';
// Un dato por escalón de LETRAS_DEL_CIRCUITO, con las dos gestiones en la hoja 1: [la letra de la cifra, armar]
const POR_ESCALON = [[21, () => sinElOrientativo(conRespuestaConCifra())], [19, conRespuestaConCifra], [17, () => conTodoAlto()]];

// Las métricas manuales de Gestión, como las lee el controlador (del mes más nuevo al más viejo y por tipo); la de 2025 no es del año
const MANUALES = [
  { tipo: 'reuniones_capacitaciones', anio: 2026, mes: 10, cantidad: 4 },
  { tipo: 'consultas_atendidas', anio: 2026, mes: 10, cantidad: 0 },
  { tipo: 'notas_enviadas', anio: 2026, mes: 3, cantidad: 12 },
  { tipo: 'notas_enviadas', anio: 2025, mes: 12, cantidad: 2 }
];
// Las tres de cada mes de 2026, de octubre a enero: 30 (la tabla corta de hoja)
const muchasManuales = () => Array.from({ length: 10 }, (_, i) => 10 - i)
  .flatMap(mes => ['notas_enviadas', 'reuniones_capacitaciones', 'consultas_atendidas'].map((tipo, j) => ({ tipo, anio: 2026, mes, cantidad: mes * 3 + j })));

// Los casos reales con `n` vencimientos sin el aviso de la regla en la cobertura (la lista de «los que faltan» crece)
const conFaltan = (n) => {
  const datos = metricasDeLosCasos();
  datos.vista.resultados.cobertura.faltan = Array.from({ length: n }, (_, i) => ({
    titulo: `Dataset ${i + 1} con un título de largo común`, venc: '2026-03-31', motivo: 'sin el aviso de la regla'
  }));
  datos.vista.resultados.textos.cobertura.faltan = n === 0 ? '' : n === 1 ? 'El que falta:' : `Los ${n} que faltan:`;
  return datos;
};

// Un año cerrado: con su foto, o todavía sin ella (en vivo «al 31/12», con el aviso de la foto)
const anioCerrado = (conFoto) => metricasDeLosCasos({
  al: '2026-12-31', anios: [2026, 2027], en_vivo: !conFoto,
  aviso_foto: conFoto ? null : 'La foto de 2026 se saca el 10/01/2027'
});

describe('Métricas del año con el diseño del anexo', () => {
  it('el encabezado dice «Métricas del RPAD · 2026» y la fecha larga; el pie, «Métricas del RPAD · 2026 · Hoja k de N»', async () => {
    const pdf = await renderMetricas(metricasDeLosCasos());
    assert.ok(todasDelTamano(pdf, HOJA_A4_APAISADA), 'todas las hojas son A4 apaisado');
    const hojas = lineasPorHoja(pdf);
    assert.equal(hojas.length, 4, `${hojas.length} hojas`);
    hojas.forEach((lineas, k) => {
      for (const t of ['DIRECCIÓN DE DATOS PÚBLICOS Y COMUNICACIÓN', 'Métricas del RPAD · 2026', formatoLargo('2026-10-24'),
        'Generado el 24/10/2026 a las 15:20 por Usuario Ejemplo', `Métricas del RPAD · 2026 · Hoja ${k + 1} de ${hojas.length}`]) {
        assert.ok(lineas.includes(t), `hoja ${k + 1}: falta "${t}" en ${lineas.join(' | ')}`);
      }
    });
    // La primera hoja: el rótulo del año en curso, el título de la maqueta y los dos circuitos; después, los resultados y «Cómo se cuenta»
    for (const t of ['MÉTRICAS · AÑO 2026, EN CURSO', 'GESTIÓN EXTERNA', 'GESTIÓN INTERNA', 'Mediana en días corridos y hábiles']) {
      assert.ok(hojas[0].includes(t), `falta "${t}" en ${hojas[0].join(' | ')}`);
    }
    for (const t of ['Resultados del año', 'CÓMO SE CUENTA']) assert.ok(hojas[1].includes(t), `falta "${t}" en ${hojas[1].join(' | ')}`);
    assert.ok(hojas[0].join(' ').includes('El circuito, del aviso del RPAD a la carga en el portal'));
    // Las secciones, en el orden de la pestaña: el contexto y el trabajo, y las áreas y los temas
    const todo = hojas.flat();
    const orden = ['ÍNDICE DE ACTUALIZACIÓN, MES A MES',
      'ANTIGÜEDAD DE LOS VENCIDOS', 'DOBLE VERIFICACIÓN', 'EL TRABAJO DEL RPAD', 'POR MES', 'RANKING DE ÁREAS', 'DATASETS POR TEMA', 'DATASETS POR FRECUENCIA'];
    const posiciones = orden.map(t => todo.indexOf(t));
    assert.ok(posiciones.every(p => p !== -1), JSON.stringify(Object.fromEntries(orden.map((t, i) => [t, posiciones[i]]))));
    assert.deepEqual([...posiciones].sort((a, b) => a - b), posiciones);
    // Cada parte empieza en su hoja: el contexto después de los resultados y las áreas después
    const hojaDe = (t) => hojas.findIndex(lineas => lineas.includes(t));
    assert.ok(hojaDe('ÍNDICE DE ACTUALIZACIÓN, MES A MES') > hojaDe('CÓMO SE CUENTA'));
    assert.ok(hojaDe('RANKING DE ÁREAS') > hojaDe('ÍNDICE DE ACTUALIZACIÓN, MES A MES'));
  });

  it('la píldora dice la combinación y los destildados', async () => {
    assert.equal(textoDeLaPildora({ estadistico: 'mediana', dias: 'habiles', sin_titulos: [] }), 'Mediana en días hábiles · con todos los datasets');
    assert.equal(textoDeLaPildora({ estadistico: 'promedio', dias: 'corridos', sin_titulos: [] }), 'Promedio en días corridos · con todos los datasets');
    assert.equal(textoDeLaPildora({ estadistico: 'mediana', dias: 'corridos', sin_titulos: ['Parque Automotor'] }),
      'Mediana en días corridos · calculado sin 1 dataset: Parque Automotor');
    assert.equal(textoDeLaPildora({ estadistico: 'promedio', dias: 'habiles', sin_titulos: ['Parque Automotor', 'Pauta Publicitaria'] }),
      'Promedio en días hábiles · calculado sin 2 datasets: Parque Automotor, Pauta Publicitaria');
    // Lo raro cae a lo de entrada, como en la API
    assert.equal(textoDeLaPildora({}), 'Mediana en días corridos · con todos los datasets');

    // En el PDF: en la primera hoja, en el azul con todos y en el sol (la franja ámbar de la pestaña) con destildados
    const conTodos = await renderMetricas(metricasDeLosCasos({ estadistico: 'promedio', dias: 'corridos' }));
    assert.ok(lineasPorHoja(conTodos)[0].includes('Promedio en días corridos y hábiles · con todos los datasets'));
    assert.ok(!contenidoPorHoja(conTodos)[0].includes(relleno('#FDF1CC')), 'con todos, la píldora no va en el sol');
    const sinDos = await renderMetricas(metricasDeLosCasos({ estadistico: 'promedio', dias: 'corridos', sin: [11, 10] }));
    const hojas = lineasPorHoja(sinDos);
    assert.ok(hojas[0].includes('Promedio en días corridos y hábiles · calculado sin 2 datasets: Parque Automotor (Patentamiento), Pauta Publicitaria'),
      hojas[0].slice(0, 12).join(' | '));
    assert.ok(contenidoPorHoja(sinDos)[0].includes(relleno('#FDF1CC')), 'con destildados, la píldora va en el sol');
    // Cada gestión dice la combinación, a la derecha de su solapa
    assert.equal(hojas[0].filter(l => l === 'Promedio en días corridos y hábiles').length, 2);
    // Los casos destildados van debajo de «Cómo se cuenta», con su área (cada ciclo del dataset, una fila; lo que no entra sigue en la hoja
    // siguiente, antes del contexto); sin destildados, no va
    assert.ok(hojas[1].some(l => /^LOS CASOS DESTILDADOS \(\d+\)$/.test(l)), hojas[1].join(' | '));
    const destildados = hojas.slice(1, hojas.findIndex(lineas => lineas.includes('ÍNDICE DE ACTUALIZACIÓN, MES A MES'))).flat().join(' ');
    for (const t of ['Parque Automotor (Patentamiento)', 'Pauta Publicitaria']) assert.ok(destildados.includes(t), t);
    assert.ok(!lineasPorHoja(conTodos).flat().some(l => l.startsWith('LOS CASOS DESTILDADOS')));
  });

  it('los casos destildados dicen las frases, sin la oración que ya dice cada fila (spec 2026-11-05-metricas-frase-en-los-casos, 5 y 9)', async () => {
    // En las dos unidades, con cualquiera de los días elegidos (spec 2026-11-07-metricas-cajones-y-ciclos, 4)
    for (const dias of ['corridos', 'habiles']) {
      const hojas = lineasPorHoja(await renderMetricas(metricasDeLosCasos({ estadistico: 'promedio', dias, sin: [11, 10] })));
      const texto = hojas.flat().join(' ');
      assert.match(texto, /en curso, \d+ días corridos \(\d+ hábiles\) desde el aviso/, texto);
      assert.ok(!texto.includes('Debajo de cada fecha'), texto);
    }
  });

  it('los casos destildados no se cortan: la fila más larga entra entera', async () => {
    const hojas = lineasPorHoja(await renderMetricas(conFilasLargas()));
    const desde = hojas.findIndex(lineas => lineas.some(l => l.startsWith('LOS CASOS DESTILDADOS')));
    const hasta = hojas.findIndex(lineas => lineas.includes('ÍNDICE DE ACTUALIZACIÓN, MES A MES'));
    const tabla = hojas.slice(desde, hasta).flat().filter(l => !/^(DIRECCIÓN DE DATOS|Municipalidad de Comodoro|Métricas del RPAD|Generado el|24 de octubre)/.test(l)
      && !['Dataset', 'Gestión', 'Vencimiento', 'Aviso', 'Nota DGMIT', 'Recibido el', 'Carga'].includes(l));
    assert.deepEqual(tabla.filter(l => l.endsWith('…')), []);
    const texto = tabla.join(' ');
    for (const frase of [FILAS_LARGAS[0].titulo, FILAS_LARGAS[0].area, 'avisado ya vencido · email mensual de vencidos',
      'Reiteración · 4 días corridos (en el día, en días hábiles) desde el aviso',
      '4 días corridos (en el día, en días hábiles) desde la nota · Los entregó el área',
      '4 días corridos (en el día, en días hábiles) desde que se recibió',
      '4 días corridos (en el día, en días hábiles) antes del vencimiento · email de 60 días',
      'en curso, 4 días corridos (menos de 1 hábil) desde el aviso', 'se dio de alta con el vencimiento ya cerca · Nota Digital 12/26',
      'Reiteración · 308 días corridos (221 hábiles) desde el aviso', '308 días corridos (221 hábiles) desde que se obtuvo']) {
      assert.ok(texto.includes(frase), `falta "${frase}" en ${texto}`);
    }
  });

  it('los casos destildados: las frases que dicen desde qué aviso se cuenta entran enteras', async () => {
    const frases = ['el primer aviso', 'el preaviso', 'el aviso del vencimiento anterior'].flatMap((aviso) => [
      `308 días corridos (221 hábiles) desde ${aviso}, del 02/07/2026`, `4 días corridos (en el día, en días hábiles) desde ${aviso}, del 02/07/2026`]);
    const datos = conFilasLargas();
    const filas = frases.map((texto, i) => ({ ...FILAS_LARGAS[0], dataset_id: 910 + i, nota: { numero: '1234/26', tipo: 'Reiteración', texto } }));
    const hojas = lineasPorHoja(await renderMetricas({ ...datos, vista: { ...datos.vista, casos: filas } }));
    const tabla = hojas.flat();
    assert.deepEqual(tabla.filter(l => l.endsWith('…')), []);
    for (const frase of frases) assert.ok(tabla.join(' ').includes(`Reiteración · ${frase}`), `falta "${frase}" en ${tabla.join(' | ')}`);
  });

  it('el circuito sin notas DGMIT dice «Todavía no hay notas DGMIT cargadas»', async () => {
    const datos = metricasDeLosCasos();
    const hojas = lineasPorHoja(await renderMetricas(datos));
    const primera = hojas[0].join(' ');
    const delAviso = (circuito) => circuito.externa.find(t => t.clave === 'aviso').cifra;
    const aviso = delAviso(datos.circuito_en_corridos);
    const produccion = (circuito) => circuito.interna.find(t => t.clave === 'produccion').en_curso;
    assert.equal(aviso.unidad, 'días corridos');
    // La DGMIT sin cifra (sin los pendientes de carga, que van en «Cómo se cuenta»), y el área que todavía no se puede contar (los
    // textos del servidor)
    for (const t of ['Todavía no hay notas DGMIT cargadas', 'Sin datos todavía', 'Se empieza a contar cuando haya notas DGMIT cargadas']) {
      assert.ok(primera.includes(t), `falta "${t}" en ${primera}`);
    }
    // Las otras flechas, con su cifra, su unidad y el estadístico con los ciclos (o «En el día» con los ciclos en el texto)
    for (const t of [`${aviso.texto} ${aviso.unidad}`, textoDeHabiles(aviso, delAviso(datos.circuito_en_habiles)), aviso.debajo, 'En el día', 'mediana en días corridos', 'Aviso anticipado',
      'Preparación y carga', 'Producción del relevamiento', 'con tan pocos casos, es orientativo']) {
      assert.ok(primera.includes(t), `falta "${t}"`);
    }
    // Spec 2026-11-07-metricas-cajones-y-ciclos, 3 y 6: ni los pendientes, ni los en curso, ni «Se cuenta hasta…» (los en curso de la
    // producción, en las dos unidades, van en «Cómo se cuenta»)
    for (const t of ['pendientes de carga', 'sin datos registrados todavía', 'Se cuenta hasta que se registra',
      textoEnCursoDeLosDos(produccion(datos.circuito_en_corridos), produccion(datos.circuito_en_habiles), 'mediana')]) {
      assert.ok(!primera.includes(t), `"${t}" no va en la hoja 1`);
    }
    // Con una nota DGMIT cargada, el tramo de la DGMIT ya tiene su cifra
    const conNota = lineasPorHoja(await renderMetricas(metricasDeLosCasos({ mapa: conNotaDgmit() })));
    assert.ok(!conNota[0].join(' ').includes('Todavía no hay notas DGMIT cargadas'), conNota[0].join(' | '));
    assert.ok(conNota[0].join(' ').includes('Redacción y entrega de nota'));
  });

  // Spec 2026-11-05-metricas-pdf-apaisado, 2 y 3: la página y los datos las siguen teniendo
  it('el PDF no dibuja las cintas del recorrido típico, y los datos las siguen trayendo', async () => {
    const datos = metricasDeLosCasos();
    // La interna de estos casos no tiene ningún tramo con cifra (solo el aviso): no se dibuja (spec 2026-11-08-metricas-recorrido-tipico, 4)
    assert.deepEqual(Object.keys(datos.cinta), ['externa', 'interna']);
    assert.equal(datos.cinta.externa?.forma, 'recorrido');
    assert.equal(datos.cinta.interna, null);
    for (const opciones of [{}, { dias: 'corridos' }, { estadistico: 'promedio' }]) {
      const todo = lineasPorHoja(await renderMetricas(metricasDeLosCasos(opciones))).flat();
      for (const t of ['El recorrido típico de un pedido', 'RECORRIDO TÍPICO', 'respecto del vencimiento', 'La cinta pone las medianas', 'La cinta se completa',
        'Aviso del RPAD', 'Después del vencimiento', 'Aviso · ', 'El recorrido típico', 'En total, unos']) {
        assert.ok(!todo.some(l => l.includes(t)), `no tendría que decir «${t}»`);
      }
      // Helvetica no tiene el signo menos: nada sale como «?»
      assert.ok(!todo.some(l => l.includes('?')), todo.filter(l => l.includes('?')).join(' | '));
    }
  });

  it('un año cerrado dice de dónde sale: de su foto, o en vivo al 31/12 con el aviso de la foto', async () => {
    const conFoto = lineasPorHoja(await renderMetricas(anioCerrado(true)))[0];
    assert.ok(conFoto.includes('MÉTRICAS · AÑO 2026, AL 31/12/2026'), conFoto.join(' | '));
    assert.ok(conFoto.join(' ').includes('Sale de la foto del 31/12/2026, calculada con todos los datasets.'));
    const sinFoto = lineasPorHoja(await renderMetricas(anioCerrado(false)))[0];
    assert.ok(sinFoto.join(' ').includes('La foto de 2026 se saca el 10/01/2027'), sinFoto.join(' | '));
  });

  it('el contexto, el trabajo del RPAD y las áreas, con los textos del servidor', async () => {
    const datos = metricasDeLosCasos();
    const todo = lineasPorHoja(await renderMetricas(datos)).flat();
    const unido = todo.join(' ');
    const { contexto, trabajo, areas } = datos;
    for (const t of [contexto.indice.at(-1).texto, contexto.antiguedad.textos.titulo, contexto.antiguedad.textos.inicio, trabajo.textos.auditoria,
      'De la propuesta a la revisión, en tiempo corrido.', ...Object.values(trabajo.textos.totales)]) {
      assert.ok(unido.includes(t), `falta "${t}"`);
    }
    // Cada área del ranking, y los temas y las frecuencias
    for (const { area } of areas.ranking) assert.ok(unido.includes(area), area);
    for (const [nombre] of [...areas.temas, ...areas.frecuencias]) assert.ok(todo.includes(nombre), nombre);
    // Los meses del trabajo, en la tabla por mes
    for (const mes of trabajo.textos.meses) assert.ok(todo.includes(mes), mes);
  });

  it('las métricas manuales del año van en «El trabajo del RPAD», con los nombres de la pestaña; sin ninguna, lo dice', async () => {
    const todo = lineasPorHoja(await renderMetricas(metricasDeLosCasos({ manuales: MANUALES }))).flat();
    const titulo = todo.indexOf('MÉTRICAS MANUALES (LAS CARGA ADMINISTRACIÓN)');
    assert.ok(titulo > todo.indexOf('POR MES') && titulo < todo.indexOf('RANKING DE ÁREAS'), todo.join(' | '));
    // Una fila por métrica del año, en el orden que llegan (el de la pestaña): el tipo, el mes y la cantidad (también un 0)
    const fila = (tipo, mes, cantidad) => todo.findIndex((l, i) => l === tipo && todo[i + 1] === mes && todo[i + 2] === cantidad);
    const filas = [fila('Reuniones y capacitaciones', 'Octubre 2026', '4'), fila('Consultas atendidas', 'Octubre 2026', '0'),
      fila('Notas enviadas fuera del RPAD', 'Marzo 2026', '12')];
    assert.ok(filas.every(i => i > titulo), JSON.stringify(filas));
    assert.deepEqual([...filas].sort((a, b) => a - b), filas);
    // La de otro año no va
    assert.ok(!todo.includes('Diciembre 2025'));
    // Sin ninguna del año, el texto de la pestaña
    for (const manuales of [undefined, [], MANUALES.filter(m => m.anio === 2025)]) {
      const sin = lineasPorHoja(await renderMetricas(metricasDeLosCasos({ manuales }))).flat();
      assert.ok(sin.includes('MÉTRICAS MANUALES (LAS CARGA ADMINISTRACIÓN)'));
      assert.ok(sin.includes('Todavía no hay métricas manuales cargadas en 2026.'), JSON.stringify(manuales));
    }
  });

  // Spec 2026-11-05-metricas-pdf-apaisado, 5: «Cómo se cuenta» ya no viaja con los resultados, porque juntos pueden no entrar en una hoja, y si
  // salta lleva el título de la hoja: nunca queda el encabezado solo
  it('«Cómo se cuenta» siempre va con el título de los resultados en su hoja, y cada parte empieza con su título junto a su primera sección', async () => {
    for (let n = 0; n <= 16; n++) {
      const hojas = lineasPorHoja(await renderMetricas(conFaltan(n)));
      const k = hojas.findIndex(lineas => lineas.includes('CÓMO SE CUENTA'));
      assert.ok(k !== -1 && hojas[k].includes('Resultados del año'), `${n} faltan: hoja ${k + 1}: ${hojas[k]?.join(' | ')}`);
      for (const [titulo, seccion] of [['El contexto y el trabajo del RPAD', 'ÍNDICE DE ACTUALIZACIÓN, MES A MES'], ['Áreas y temas', 'RANKING DE ÁREAS']]) {
        const hoja = hojas.find(lineas => lineas.includes(titulo));
        assert.ok(hoja && hoja.includes(seccion), `${n} faltan: «${titulo}» sin «${seccion}»`);
      }
    }
  });

  // Spec 2026-11-03-reiteracion-bimestral, 6: las dos aclaraciones juntas, con los resultados en una hoja y la columna de las
  // reiteraciones sin pisar nada (las variantes de abajo, con los casos reales y con 10 que faltan en la cobertura)
  it('la aclaración de la frecuencia va con la de los emails, debajo de las reiteraciones del RPAD y antes de las de la DGMIT', async () => {
    for (const datos of [metricasDeLosCasos(), conFaltan(10)]) {
      const hoja = lineasPorHoja(await renderMetricas(datos)).find(lineas => lineas.includes('Reiteraciones por ciclo'));
      const texto = hoja.join(' ');
      const posicion = (buscado) => { const i = texto.indexOf(buscado); assert.ok(i !== -1, `sin «${buscado}»: ${texto}`); return i; };
      assert.ok(posicion('Del RPAD a la DGMIT (') < posicion('Hasta el 12/10'));
      assert.ok(posicion('se sumaban a cada ciclo. Desde diciembre de 2026, la reiteración sale cada dos meses.') < posicion('De la DGMIT al área'));
    }
  });

  const variantes = [
    ['los casos reales, mediana y días hábiles', () => metricasDeLosCasos()],
    ['con 10 que faltan en la cobertura y 30 métricas manuales', () => ({ ...conFaltan(10), manuales: muchasManuales() })],
    ['mediana y días corridos', () => metricasDeLosCasos({ dias: 'corridos' })],
    ['promedio y días hábiles', () => metricasDeLosCasos({ estadistico: 'promedio' })],
    ['promedio y días corridos, con dos destildados', () => metricasDeLosCasos({ estadistico: 'promedio', dias: 'corridos', sin: [11, 10] })],
    ['con una nota DGMIT', () => metricasDeLosCasos({ mapa: conNotaDgmit() })],
    ['los casos destildados con las filas más largas', conFilasLargas],
    ['un circuito con todos los textos y cifras de cuatro cifras', conCircuitoCompleto],
    ['un año sin ningún caso (la base vacía)', () => metricasDeLosCasos({ mapa: new Map() })],
    ['un año cerrado con su foto', () => anioCerrado(true)],
    ['un año cerrado sin foto todavía', () => anioCerrado(false)]
  ];
  for (const [titulo, armar] of variantes) {
    it(`nada se pisa: ${titulo}`, async () => {
      const datos = armar();
      verificarDiagramacion(await diagramacion(() => renderMetricas(datos)));
      const pdf = await renderMetricas(datos);
      assert.ok(todasDelTamano(pdf, HOJA_A4_APAISADA));
      const hojas = lineasPorHoja(pdf);
      hojas.forEach((lineas, k) => assert.ok(lineas.includes(`Métricas del RPAD · 2026 · Hoja ${k + 1} de ${hojas.length}`), `hoja ${k + 1}`));
      // Nada dice NaN, null ni undefined
      assert.ok(!hojas.flat().some(l => /NaN|null|undefined/.test(l)), hojas.flat().filter(l => /NaN|null|undefined/.test(l)).join(' | '));
    });
  }
});

// =====================================================
// Por área (spec 2026-10-24-metricas-y-reportes, 5: la portada y detrás una hoja del Seguimiento por cada dataset activo)
// =====================================================

const HOY_AREA = HOY_DE_LOS_CASOS;
const GENERADO_AREA = { momento: '2026-10-20 15:22:07', por: 'Usuario Ejemplo' };
// Un área con todos sus datos de contacto cargados (los de la tabla areas; inventados)
const AREA = {
  id: 34, nombre: 'Secretaría de Economía, Finanzas y Control de Gestión', area_superior: 'Intendencia',
  email_principal: 'economia@ejemplo.test', email_secundario: 'mesa.economia@ejemplo.test', telefono_area: '0297 400-0001',
  celular_area: '0297 15 400-0002', nombre_contacto: 'Persona de Contacto', telefono_contacto: '0297 400-0003',
  email_contacto: 'persona.contacto@ejemplo.test'
};
// Los datos de contacto de la portada, con los rótulos de la nota y del anexo, en su orden: [rótulo, columna]
const CONTACTOS_DEL_AREA = [['DEPENDE DE', 'area_superior'], ['EMAIL', 'email_principal'], ['EMAIL ALTERNATIVO', 'email_secundario'],
  ['TELÉFONO', 'telefono_area'], ['CELULAR', 'celular_area'], ['PERSONA DE CONTACTO', 'nombre_contacto'],
  ['TELÉFONO DE CONTACTO', 'telefono_contacto'], ['EMAIL DE CONTACTO', 'email_contacto']];
// Un dataset de la portada, de un caso real (tests/seguimiento-casos.js), con su estado (estadoDelDataset, como el controlador) y su
// Seguimiento (el de la descarga: seguimientoDe con la cinta del PDF). `cambios` cambia campos del dataset antes de calcularlos.
const delCaso = (id, cambios = {}) => {
  const dataset = { ...CASOS[id].dataset, ...cambios };
  return {
    titulo: dataset.titulo, datos_al: dataset.datos_al, proxima: dataset.proxima, activo: dataset.activo,
    estado: estadoDelDataset({ proxima: dataset.proxima, meses: dataset.meses, tipoGestion: dataset.tipo_gestion, hoy: HOY_AREA }).estado,
    seguimiento: seguimientoDe({ ...CASOS[id], dataset, catalogos: CATALOGOS }, HOY_AREA, OPCIONES_CINTA_PDF)
  };
};
const renderArea = (datasets, area = AREA) => renderPorArea({ area, datasets }, { hoy: HOY_AREA, generado: GENERADO_AREA });
const ddmmaaaa = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const renglonDe = (d) => `${d.titulo} · Datos al: ${ddmmaaaa(d.datos_al)} · Próxima: ${ddmmaaaa(d.proxima)}`;

// Nueve casos, uno o más de cada estado, en el orden en que los manda el controlador (por próxima): el 52 y el 61, vencidos (sin
// respuesta), y el 26, vencido (atrasado: gestión interna); el 58 y el 81, próximos a vencer; el 9 y el 38, actualizados; el 66,
// eventual; y el 33 sin próxima, sin fecha
const nueve = () => [delCaso(9), delCaso(66), delCaso(52), delCaso(33, { proxima: null }), delCaso(58), delCaso(26), delCaso(38),
  delCaso(81), delCaso(61)];
// El orden de la lista de la portada (y de las hojas): Vencidos, Próximos a vencer, Actualizados, Eventuales y Sin fecha; en cada grupo,
// en el orden en que llegan
const ORDEN_DE_NUEVE = [52, 26, 61, 58, 81, 9, 38, 66, 33];
// La Pauta Publicitaria (10, actualizada) dada de baja
const deBaja = () => delCaso(10, { activo: false });
// Muchos datasets con títulos larguísimos (cada renglón de la portada, en tres líneas): la portada ocupa dos hojas
const TITULO_LARGUISIMO = 'relevamiento de espacios reservados para estacionamiento de motos y bicicletas en la vía pública '.repeat(3).slice(0, 230).trim();
const largos = (n) => Array.from({ length: n }, (_, i) => delCaso(ORDEN_DE_NUEVE[i % ORDEN_DE_NUEVE.length], {
  titulo: `Dataset ${String(i + 1).padStart(2, '0')}: ${TITULO_LARGUISIMO}`
}));

describe('Por área: la portada y una hoja del Seguimiento por dataset activo', () => {
  it('1 portada + N hojas, una por dataset activo; uno dado de baja no tiene hoja', async () => {
    const datasets = [...nueve(), deBaja()];
    const pdf = await renderArea(datasets);
    assert.ok(todasDelTamano(pdf, HOJA_A4), 'todas las hojas son A4');
    const hojas = lineasPorHoja(pdf);
    // La portada (una hoja) y las 9 de los activos: la Pauta Publicitaria va en la lista, pero no tiene hoja
    assert.equal(hojas.length, 1 + 9);
    assert.ok(hojas[0].includes(renglonDe(datasets[9])), hojas[0].join(' | '));
    assert.ok(hojas.slice(1).every(lineas => !lineas.join(' ').includes('Pauta Publicitaria')));
    // Cada hoja, la del Seguimiento de su dataset, en el orden de la lista de la portada
    ORDEN_DE_NUEVE.forEach((id, k) => {
      const lineas = hojas[k + 1];
      assert.ok(lineas.join(' ').includes(CASOS[id].dataset.titulo), `la hoja ${k + 2} no es la de ${id}: ${lineas.join(' | ')}`);
      assert.ok(lineas.includes('Seguimiento del dataset') && lineas.includes('AVISOS DEL CICLO ABIERTO'), lineas.join(' | '));
    });
    // La portada no es una hoja del Seguimiento
    assert.ok(!hojas[0].includes('Seguimiento del dataset') && hojas[0].includes('Reporte por área'), hojas[0].join(' | '));
  });

  it('cada hoja es la de la descarga del Seguimiento, salvo el pie', async () => {
    const dataset = delCaso(52);
    const [, enElReporte] = lineasPorHoja(await renderArea([dataset]));
    const sola = lineasPorHoja(await renderSeguimiento(dataset.seguimiento, { hoy: HOY_AREA, generado: GENERADO_AREA }))[0];
    assert.deepEqual(sola.filter(l => !enElReporte.includes(l)), ['Seguimiento del dataset · Hoja 1 de 1']);
    assert.deepEqual(enElReporte.filter(l => !sola.includes(l)), ['Reporte por área · Hoja 2 de 2']);
  });

  it('el pie dice «Reporte por área · Hoja k de N» en todas, con una portada de 1 hoja y con una de 2', async () => {
    for (const [datasets, hojasDeLaPortada] of [[[...nueve(), deBaja()], 1], [largos(16), 2]]) {
      const hojas = lineasPorHoja(await renderArea(datasets));
      const activos = datasets.filter(d => d.activo !== false).length;
      assert.equal(hojas.length, hojasDeLaPortada + activos);
      hojas.forEach((lineas, k) => {
        assert.ok(lineas.includes(`Reporte por área · Hoja ${k + 1} de ${hojas.length}`), `hoja ${k + 1}: ${lineas.join(' | ')}`);
        assert.ok(lineas.includes('Generado el 20/10/2026 a las 15:22 por Usuario Ejemplo'), `hoja ${k + 1}`);
        // Un solo pie por hoja
        assert.equal(lineas.filter(l => /· Hoja \d+ de \d+$/.test(l)).length, 1, `hoja ${k + 1}: ${lineas.join(' | ')}`);
        // Las de la portada llevan el encabezado del reporte; las demás, el del Seguimiento
        const delSeguimiento = k >= hojasDeLaPortada;
        assert.equal(lineas.includes('Seguimiento del dataset'), delSeguimiento, `hoja ${k + 1}: ${lineas.join(' | ')}`);
        assert.equal(lineas.includes('Reporte por área'), !delSeguimiento, `hoja ${k + 1}`);
      });
    }
  });

  it('la portada agrupa como antes: el área y sus contactos, las cinco tarjetas y un renglón por dataset en su grupo', async () => {
    const datasets = nueve();
    const portada = lineasPorHoja(await renderArea(datasets))[0];
    const texto = portada.join(' ');
    // El rótulo, el área y sus contactos (los de la tabla areas)
    assert.ok(portada.includes('REPORTE POR ÁREA · AL 20/10/2026'), portada.join(' | '));
    assert.ok(texto.includes('Secretaría de Economía, Finanzas y Control de Gestión'));
    assert.ok(portada.includes('CONTACTOS DEL ÁREA') && portada.includes('Persona de Contacto'), portada.join(' | '));
    // Las cinco tarjetas: con los sin fecha (que se aclaran debajo), suman el total
    assert.equal(valorDeTarjeta(portada, 'Total Datasets'), '9');
    assert.equal(valorDeTarjeta(portada, 'Actualizados'), '2');
    assert.equal(valorDeTarjeta(portada, 'Próximos'), '2');
    assert.equal(valorDeTarjeta(portada, 'Vencidos'), '3');
    assert.equal(valorDeTarjeta(portada, 'Eventuales'), '1');
    assert.ok(portada.includes('1 dataset todavía no tiene fecha de próxima actualización.'), portada.join(' | '));
    // Los grupos, en este orden, y los sin fecha al final, nunca entre los vencidos
    const grupos = ['Vencidos (3)', 'Próximos a vencer (2)', 'Actualizados (2)', 'Eventuales (1)', 'Sin fecha (1)'];
    const posiciones = grupos.map(g => portada.indexOf(g));
    assert.ok(posiciones.every(p => p !== -1), JSON.stringify(Object.fromEntries(grupos.map((g, i) => [g, posiciones[i]]))));
    assert.deepEqual([...posiciones].sort((a, b) => a - b), posiciones);
    // Un renglón por dataset, «Título · Datos al: dd/mm/aaaa · Próxima: dd/mm/aaaa», debajo de su grupo y en el orden de la lista
    const renglones = ORDEN_DE_NUEVE.map(id => portada.indexOf(renglonDe(datasets.find(d => d.titulo === CASOS[id].dataset.titulo))));
    assert.ok(renglones.every(r => r !== -1), JSON.stringify(renglones));
    assert.deepEqual([...renglones].sort((a, b) => a - b), renglones);
    const grupoDe = (renglon) => grupos[posiciones.filter(p => p < renglon).length - 1];
    assert.deepEqual(renglones.map(grupoDe), [grupos[0], grupos[0], grupos[0], grupos[1], grupos[1], grupos[2], grupos[2], grupos[3], grupos[4]]);
    // Los textos exactos: sin «Datos al» o sin próxima, con el guion largo
    for (const t of ['Directores Generales de Planta Permanente · Datos al: 31/12/2025 · Próxima: 31/07/2026',
      'Áreas específicas de género · Datos al: 31/10/2025 · Próxima: 30/11/2026',
      'Barrios de Comodoro Rivadavia · Datos al: 30/06/2026 · Próxima: —',
      'Listado de Proveedores · Datos al: 30/06/2025 · Próxima: —']) {
      assert.ok(portada.includes(t), `falta "${t}" en ${portada.join(' | ')}`);
    }
    const sinDatosAl = lineasPorHoja(await renderArea([delCaso(58, { datos_al: null })]))[0];
    assert.ok(sinDatosAl.includes('Áreas específicas de género · Datos al: — · Próxima: 30/11/2026'), sinDatosAl.join(' | '));
  });

  it('un grupo que sigue en otra hoja repite su cabeza arriba; ningún renglón se parte entre dos hojas', async () => {
    // 20 vencidos con títulos larguísimos: el grupo ocupa las dos hojas de la portada
    const vencidos = largos(20).map(d => ({ ...d, estado: 'sin-respuesta' }));
    const hojas = lineasPorHoja(await renderArea(vencidos));
    assert.equal(hojas.length, 2 + 20);
    for (const portada of hojas.slice(0, 2)) assert.ok(portada.includes('Vencidos (20)'), portada.join(' | '));
    // Cada renglón, entero en una hoja: el título arriba y la próxima en la misma hoja (y cada uno una sola vez)
    const enLaPortada = hojas.slice(0, 2).map(lineas => lineas.join(' '));
    vencidos.forEach((d, i) => {
      const enLaHoja = enLaPortada.filter(texto => texto.includes(`Dataset ${String(i + 1).padStart(2, '0')}: `));
      assert.equal(enLaHoja.length, 1, d.titulo);
      assert.ok(enLaHoja[0].includes(renglonDe(d).slice(-40)), d.titulo);
    });
  });

  it('un grupo sin datasets no va, y sin sin fecha no hay aclaración', async () => {
    const portada = lineasPorHoja(await renderArea([delCaso(9), delCaso(58)]))[0];
    assert.ok(portada.includes('Próximos a vencer (1)') && portada.includes('Actualizados (1)'), portada.join(' | '));
    for (const grupo of ['Vencidos (', 'Eventuales (', 'Sin fecha (']) assert.ok(!portada.some(l => l.startsWith(grupo)), grupo);
    assert.equal(valorDeTarjeta(portada, 'Vencidos'), '0');
    assert.ok(!portada.some(l => /todavía no tiene/.test(l)));
  });

  it('los contactos del área: todos los datos de contacto de la nota y del anexo, con sus rótulos y en su orden', async () => {
    const portada = lineasPorHoja(await renderArea([delCaso(9)]))[0];
    const recuadro = portada.indexOf('CONTACTOS DEL ÁREA');
    assert.ok(recuadro !== -1, portada.join(' | '));
    // Cada rótulo con su valor debajo (el rótulo se dibuja antes que su valor), en el orden de la nota, antes de las tarjetas
    const posiciones = CONTACTOS_DEL_AREA.map(([rotulo, campo]) => {
      const i = portada.indexOf(rotulo);
      assert.ok(i > recuadro, `falta "${rotulo}" en ${portada.join(' | ')}`);
      assert.equal(portada[i + 1], AREA[campo], rotulo);
      return i;
    });
    assert.deepEqual([...posiciones].sort((a, b) => a - b), posiciones);
    assert.ok(posiciones.at(-1) < portada.indexOf('Total Datasets'));
    // Los rótulos de antes ya no van: «Depende de» es el del área superior, y «Contacto», «Persona de contacto»
    assert.ok(!portada.includes('ÁREA SUPERIOR') && !portada.includes('CONTACTO'), portada.join(' | '));
  });

  it('los contactos vacíos no van, como en el anexo (sin cargar, en blanco o solo espacios), y nada se pisa', async () => {
    const area = { ...AREA, area_superior: null, email_secundario: '', celular_area: '   ', telefono_contacto: undefined };
    const portada = lineasPorHoja(await renderArea([delCaso(9)], area))[0];
    for (const rotulo of ['DEPENDE DE', 'EMAIL ALTERNATIVO', 'CELULAR', 'TELÉFONO DE CONTACTO']) {
      assert.ok(!portada.includes(rotulo), `"${rotulo}" no tendría que ir: ${portada.join(' | ')}`);
    }
    for (const rotulo of ['EMAIL', 'TELÉFONO', 'PERSONA DE CONTACTO', 'EMAIL DE CONTACTO']) assert.ok(portada.includes(rotulo), rotulo);
    assert.ok(!portada.some(l => /null|undefined/.test(l)), portada.join(' | '));
    // Larguísimos, cada uno ocupa la fila entera en dos líneas y se corta con «…»; nada sale del recuadro ni se pisa
    const largo = (texto) => `${texto} `.repeat(12).trim();
    const larguisima = Object.fromEntries(CONTACTOS_DEL_AREA.map(([, campo]) => [campo, largo(`${campo}@una-direccion-larguisima.ejemplo.test`)]));
    verificarDiagramacion(await diagramacion(() => renderArea([delCaso(9)], { ...AREA, ...larguisima })));
    verificarDiagramacion(await diagramacion(() => renderArea([delCaso(9)], area)));
  });

  it('un área sin datasets activos: la portada sola, con las tarjetas en 0; sin contactos cargados, no van', async () => {
    const hojas = lineasPorHoja(await renderArea([], { id: 7, nombre: 'Área sin datasets', email_principal: '  ', nombre_contacto: null }));
    assert.equal(hojas.length, 1);
    assert.ok(hojas[0].includes('Reporte por área · Hoja 1 de 1'));
    assert.equal(valorDeTarjeta(hojas[0], 'Total Datasets'), '0');
    assert.ok(!hojas[0].some(l => /null|undefined/.test(l)), hojas[0].join(' | '));
    // Sin ningún contacto cargado, el recuadro no va (ni su rótulo ni los de los datos)
    assert.ok(!hojas[0].includes('CONTACTOS DEL ÁREA'), hojas[0].join(' | '));
    for (const [rotulo] of CONTACTOS_DEL_AREA) assert.ok(!hojas[0].includes(rotulo), rotulo);
    // Sin datasets, tampoco la cabeza de la lista
    assert.ok(!hojas[0].includes('CONJUNTOS DE DATOS DEL ÁREA'), hojas[0].join(' | '));
  });

  it('a un dataset activo le falta su Seguimiento: tira error, no sale un PDF con hojas de menos', async () => {
    await assert.rejects(renderArea([delCaso(9), { ...delCaso(52), seguimiento: null }]), /Seguimiento/);
    // Uno dado de baja no lo necesita
    const hojas = lineasPorHoja(await renderArea([delCaso(9), { ...deBaja(), seguimiento: null }]));
    assert.equal(hojas.length, 2);
  });

  const casos = [
    ['nueve casos y uno dado de baja (la portada en una hoja)', () => [...nueve(), deBaja()]],
    ['16 títulos larguísimos (la portada en dos hojas)', () => largos(16)],
    ['un área sin datasets', () => []]
  ];
  for (const [titulo, armar] of casos) {
    it(`nada se pisa: ${titulo}`, async () => {
      const datasets = armar();
      verificarDiagramacion(await diagramacion(() => renderArea(datasets)));
    });
  }
});

// =====================================================
// Avisos del RPAD (spec 2026-10-24-metricas-y-reportes, 5: reemplaza al Historial de notificaciones)
// =====================================================

const PERIODO_AVISOS = { desde: '2026-01-01', hasta: '2026-03-31' };
const HOY_AVISOS = '2026-10-25';
const GENERADO_AVISOS = { momento: '2026-10-25 09:41:12', por: 'Usuario Ejemplo' };
// Lo que lee el controlador de la base, con lo que nunca tiene que salir en el PDF: las direcciones (destinatarios, para, cc, cco) y
// el texto técnico de un error
const DIRECCIONES = { destinatarios: 'mit@ejemplo.test,da@ejemplo.test', para: 'mit@ejemplo.test', cc: 'da@ejemplo.test', cco: 'oculto@ejemplo.test' };
const emailDePrueba = (datos) => ({ success: true, error: null, ...DIRECCIONES, ...datos });
const notaDePrueba = (datos) => ({ numero: null, anio: 2026, gestion: 'externa', estado: 'enviada', enviada: null, ...DIRECCIONES, ...datos });
const EMAILS_DEL_PERIODO = [
  emailDePrueba({ id: 1, tipo: 'externo-40', enviado: '2026-03-10 08:15:04', datasets: ['Parque Automotor', 'Gasto Público'] }),
  emailDePrueba({ id: 2, tipo: 'interno-60', enviado: '2026-03-10 08:15:06', datasets: ['Relevamiento de espacios verdes'] }),
  emailDePrueba({ id: 3, tipo: 'area-aviso-40', enviado: '2026-03-11 08:15:10', datasets: ['Gasto Público'] }),
  emailDePrueba({ id: 4, tipo: 'externo-5', enviado: '2026-03-26 11:00:06', success: false, error: 'connect ECONNREFUSED smtp@ejemplo.test', datasets: ['Pauta Publicitaria'] }),
  // El primer instante del período y el último
  emailDePrueba({ id: 5, tipo: 'externo-vencido', enviado: '2026-01-01 00:00:00', datasets: ['Parque Automotor'] }),
  emailDePrueba({ id: 6, tipo: 'interno-vencido', enviado: '2026-03-31 23:59:59', datasets: [] }),
  // Fuera del período, de un tipo que no se conoce o sin momento: no van
  emailDePrueba({ id: 7, tipo: 'externo-60', enviado: '2025-12-31 23:59:59', datasets: ['Fuera del período'] }),
  emailDePrueba({ id: 8, tipo: 'externo-60', enviado: '2026-04-01 00:00:00', datasets: ['Fuera del período'] }),
  emailDePrueba({ id: 9, tipo: 'otro-tipo', enviado: '2026-02-01 08:00:00', datasets: ['Tipo raro'] }),
  emailDePrueba({ id: 10, tipo: 'externo-60', enviado: null, datasets: ['Sin momento'] })
];
const NOTAS_DEL_PERIODO = [
  notaDePrueba({ id: 20, numero: 4, tipo: 'aviso', fecha: '2026-03-21', enviada: '2026-03-21 08:15:00', datasets: ['Pauta Publicitaria', 'Gasto Público'] }),
  notaDePrueba({ id: 21, numero: 5, tipo: 'reiteracion', gestion: 'interna', fecha: '2026-03-25', estado: 'pendiente', datasets: ['Relevamiento de espacios verdes'] }),
  notaDePrueba({ id: 22, numero: 6, tipo: 'reiteracion', fecha: '2026-03-31', estado: 'fallida', datasets: ['Gasto Público'] }),
  // La auditoría, la autorización, una de prueba y una fuera del período no van
  notaDePrueba({ id: 23, numero: 7, tipo: 'auditoria', gestion: null, fecha: '2026-03-12', datasets: [] }),
  notaDePrueba({ id: 24, numero: 8, tipo: 'autorizacion', gestion: null, fecha: '2026-03-13', datasets: [] }),
  notaDePrueba({ id: 25, tipo: 'aviso', anio: null, es_prueba: 1, fecha: '2026-03-14', datasets: ['Nota de prueba'] }),
  notaDePrueba({ id: 26, numero: 9, tipo: 'aviso', fecha: '2026-04-01', datasets: ['Fuera del período'] })
];
const avisosDePrueba = () => avisosDelPeriodo({ emails: EMAILS_DEL_PERIODO, notas: NOTAS_DEL_PERIODO }, PERIODO_AVISOS);
const renderDeAvisos = (avisos, periodo = PERIODO_AVISOS) => renderAvisos({ ...periodo, avisos }, { hoy: HOY_AVISOS, generado: GENERADO_AVISOS });
const ENCABEZADO_DE_AVISOS = ['Fecha', 'Qué fue', 'Gestión', 'Datasets', 'Estado'];
// Muchos emails a DGMIT, uno por día desde el 1/1, cada uno con un dataset: la tabla ocupa varias hojas
const muchosAvisos = (n) => avisosDelPeriodo({
  emails: Array.from({ length: n }, (_, i) => emailDePrueba({
    id: 100 + i, tipo: i % 2 ? 'interno-30' : 'externo-60', enviado: `${sumarDias('2026-01-01', i)} 08:15:00`,
    datasets: [`Dataset ${String(i + 1).padStart(3, '0')}`]
  })),
  notas: []
}, { desde: '2026-01-01', hasta: '2026-12-31' });

describe('Avisos del RPAD: los avisos del período', () => {
  it('cada email y cada Nota Digital de aviso o de reiteración del período, del más viejo al más nuevo, con los textos del Seguimiento', () => {
    const enviado = { envio: 'enviado', estado: 'Enviado' };
    assert.deepEqual(avisosDePrueba(), [
      { fecha: '2026-01-01', clase: 'dgmit', que: 'Email a DGMIT: resumen mensual de vencidos', gestion: 'externa', datasets: ['Parque Automotor'], ...enviado },
      { fecha: '2026-03-10', clase: 'dgmit', que: 'Email a DGMIT: distribución de notas', gestion: 'externa', datasets: ['Gasto Público', 'Parque Automotor'], ...enviado },
      { fecha: '2026-03-10', clase: 'dgmit', que: 'Email a DGMIT: planificación (60 días)', gestion: 'interna', datasets: ['Relevamiento de espacios verdes'], ...enviado },
      { fecha: '2026-03-11', clase: 'area', que: 'Email al área: anticipo de la nota formal', gestion: 'externa', datasets: ['Gasto Público'], ...enviado },
      { fecha: '2026-03-21', clase: 'nota', que: 'Nota Digital N° 4/26 a DGMIT', gestion: 'externa', datasets: ['Gasto Público', 'Pauta Publicitaria'], envio: 'enviado', estado: 'Enviada' },
      { fecha: '2026-03-25', clase: 'nota', que: 'Nota Digital N° 5/26 a DGMIT', gestion: 'interna', datasets: ['Relevamiento de espacios verdes'], envio: 'pendiente', estado: 'Pendiente de envío' },
      { fecha: '2026-03-26', clase: 'dgmit', que: 'Email a DGMIT: vencimiento inminente', gestion: 'externa', datasets: ['Pauta Publicitaria'], envio: 'fallido', estado: 'No se pudo enviar' },
      { fecha: '2026-03-31', clase: 'nota', que: 'Nota Digital N° 6/26 a DGMIT', gestion: 'externa', datasets: ['Gasto Público'], envio: 'fallido', estado: 'No se pudo enviar' },
      { fecha: '2026-03-31', clase: 'dgmit', que: 'Email a DGMIT: resumen mensual de vencidos', gestion: 'interna', datasets: [], ...enviado }
    ]);
  });

  it('sin emails ni notas, o con datos raros, no tira: ninguno', () => {
    assert.deepEqual(avisosDelPeriodo({}, PERIODO_AVISOS), []);
    assert.deepEqual(avisosDelPeriodo({ emails: null, notas: [null, 'x', 3] }, PERIODO_AVISOS), []);
    assert.deepEqual(avisosDelPeriodo({ emails: [{ tipo: 'externo-40', enviado: 'ayer', datasets: 'x' }] }, PERIODO_AVISOS), []);
  });
});

describe('Avisos del RPAD con el diseño del anexo', () => {
  it('el encabezado del anexo, el período, los totales y el pie «Avisos del RPAD · Hoja k de N»', async () => {
    const pdf = await renderDeAvisos(avisosDePrueba());
    assert.ok(todasDelTamano(pdf, HOJA_A4), 'todas las hojas son A4');
    const hojas = lineasPorHoja(pdf);
    assert.equal(hojas.length, 1);
    const [lineas] = hojas;
    for (const t of ['DIRECCIÓN DE DATOS PÚBLICOS Y COMUNICACIÓN', 'Municipalidad de Comodoro Rivadavia', 'Avisos del RPAD',
      formatoLargo(HOY_AVISOS), 'AVISOS DEL RPAD · DEL 01/01/2026 AL 31/03/2026', '6 avisos del RPAD en el período',
      '4 de gestión externa y 2 de gestión interna', 'Generado el 25/10/2026 a las 09:41 por Usuario Ejemplo', 'Avisos del RPAD · Hoja 1 de 1']) {
      assert.ok(lineas.includes(t), `falta "${t}" en ${lineas.join(' | ')}`);
    }
  });

  // Como en el Seguimiento (esEmailADgmit, esEmailAlArea y esNotaEnviada), un aviso es lo que se envió: el título, la píldora y los
  // totales cuentan solo eso (los emails a la DGMIT, los del área y las Notas Digitales enviadas suman el total). Lo que no salió va en
  // la tabla con su estado y en una línea aparte, que dice cuántos son
  it('los totales cuentan solo lo enviado; lo que no salió va en una línea aparte', async () => {
    const [lineas] = lineasPorHoja(await renderDeAvisos(avisosDePrueba()));
    // Seis enviados: cuatro emails a la DGMIT, uno al área y una nota; no salieron dos (un email y una nota) y uno quedó pendiente
    assert.deepEqual(['Total de avisos', 'Emails a DGMIT', 'Emails al área', 'Notas Digitales'].map(r => valorDeTarjeta(lineas, r)), ['6', '4', '1', '1']);
    assert.ok(!lineas.includes('Sin enviar'), lineas.join(' | '));
    assert.ok(lineas.includes('Además, 3 envíos no salieron: figuran en la tabla con su estado.'), lineas.join(' | '));
    // Los que no salieron siguen en la tabla, con su estado
    for (const estado of ['No se pudo enviar', 'Pendiente de envío']) assert.ok(lineas.includes(estado), estado);
  });

  it('sin envíos que no salieron no hay línea; con uno, en singular (y si ninguno salió, «Ningún aviso»)', async () => {
    const [todos] = lineasPorHoja(await renderDeAvisos(avisosDePrueba().filter(a => a.envio === 'enviado')));
    assert.ok(todos.includes('6 avisos del RPAD en el período'), todos.join(' | '));
    assert.ok(!todos.some(l => l.startsWith('Además')), todos.join(' | '));
    const fallido = avisosDePrueba().filter(a => a.envio === 'fallido' && a.clase === 'dgmit');
    assert.equal(fallido.length, 1);
    const [uno] = lineasPorHoja(await renderDeAvisos(fallido));
    assert.ok(uno.includes('Ningún aviso del RPAD en el período'), uno.join(' | '));
    assert.ok(uno.includes('Además, 1 envío no salió: figura en la tabla con su estado.'), uno.join(' | '));
    assert.equal(valorDeTarjeta(uno, 'Total de avisos'), '0');
    assert.ok(uno.includes('Qué fue') && uno.includes('No se pudo enviar'), uno.join(' | '));
  });

  it('la tabla: Fecha, Qué fue, Gestión, Datasets y Estado, una fila por aviso, con los títulos separados por coma (con dos o más, la cantidad adelante)', async () => {
    const lineas = lineasPorHoja(await renderDeAvisos(avisosDePrueba())).flat();
    const i = lineas.indexOf('Fecha');
    assert.deepEqual(lineas.slice(i, i + 5), ENCABEZADO_DE_AVISOS);
    const fila = (fecha, que) => {
      const j = lineas.findIndex((l, k) => l === fecha && lineas[k + 1] === que);
      assert.ok(j !== -1, `falta la fila de "${que}" del ${fecha}: ${lineas.join(' | ')}`);
      return lineas.slice(j, j + 5);
    };
    assert.deepEqual(fila('21/03/2026', 'Nota Digital N° 4/26 a DGMIT'),
      ['21/03/2026', 'Nota Digital N° 4/26 a DGMIT', 'Externa', '2 datasets: Gasto Público, Pauta Publicitaria', 'Enviada']);
    assert.deepEqual(fila('25/03/2026', 'Nota Digital N° 5/26 a DGMIT'),
      ['25/03/2026', 'Nota Digital N° 5/26 a DGMIT', 'Interna', 'Relevamiento de espacios verdes', 'Pendiente de envío']);
    assert.deepEqual(fila('11/03/2026', 'Email al área: anticipo de la nota formal'),
      ['11/03/2026', 'Email al área: anticipo de la nota formal', 'Externa', 'Gasto Público', 'Enviado']);
    assert.deepEqual(fila('26/03/2026', 'Email a DGMIT: vencimiento inminente'),
      ['26/03/2026', 'Email a DGMIT: vencimiento inminente', 'Externa', 'Pauta Publicitaria', 'No se pudo enviar']);
    // Un email sin datasets que se puedan nombrar: el guion largo
    assert.deepEqual(fila('31/03/2026', 'Email a DGMIT: resumen mensual de vencidos'),
      ['31/03/2026', 'Email a DGMIT: resumen mensual de vencidos', 'Interna', '—', 'Enviado']);
    // En el orden de la lista: del más viejo al más nuevo
    const fechas = lineas.filter(l => /^\d{2}\/\d{2}\/2026$/.test(l)).map(l => l.split('/').reverse().join('-'));
    assert.deepEqual(fechas, avisosDePrueba().map(a => a.fecha));
  });

  it('sin direcciones de email, sin el texto técnico de los errores y sin lo que no es un aviso', async () => {
    const lineas = lineasPorHoja(await renderDeAvisos(avisosDePrueba())).flat();
    const texto = lineas.join(' ');
    assert.ok(!texto.includes('@'), texto);
    for (const t of ['ECONNREFUSED', 'Fuera del período', 'Tipo raro', 'Sin momento', 'Nota de prueba', '7/26', '8/26', '9/26', 'recordatorio']) {
      assert.ok(!texto.includes(t), `"${t}" no va: ${texto}`);
    }
  });

  it('el estado de cada aviso va en una insignia con los colores del Seguimiento: enviado, pendiente y sin enviar', async () => {
    const { textos, bloques } = await diagramacion(() => renderDeAvisos(avisosDePrueba()));
    const xEstado = textos.find(t => t.texto === 'Estado').x0;
    for (const texto of ['Enviado', 'Enviada', 'Pendiente de envío', 'No se pudo enviar']) {
      const deLaTabla = textos.filter(t => t.texto === texto && t.x0 >= xEstado - 0.01);
      assert.ok(deLaTabla.length > 0, `falta "${texto}"`);
      for (const t of deLaTabla) assert.ok(bloques.some(b => b.hoja === t.hoja && contiene(b, t)), `"${texto}" no está en su insignia`);
    }
    const contenido = contenidoPorHoja(await renderDeAvisos(avisosDePrueba())).join('\n');
    // Enviado como un actualizado (verde), pendiente como un próximo (amarillo) y sin enviar como un vencido (rojo)
    for (const color of ['#DDF1E6', '#2E6B4C', '#FCE8A8', '#7A5200', '#F8E1E1', '#8A3434']) {
      assert.ok(contenido.includes(relleno(color)), `falta el color ${color}`);
    }
  });

  it('la tabla corta de hoja y repite el encabezado; cada aviso una sola vez y el pie en todas', async () => {
    const avisos = muchosAvisos(150);
    const hojas = lineasPorHoja(await renderDeAvisos(avisos, { desde: '2026-01-01', hasta: '2026-12-31' }));
    assert.ok(hojas.length >= 3, `${hojas.length} hojas`);
    hojas.forEach((lineas, k) => {
      assert.equal(lineas.filter(l => l === 'Qué fue').length, 1, `hoja ${k + 1}`);
      assert.ok(lineas.includes(`Avisos del RPAD · Hoja ${k + 1} de ${hojas.length}`), `hoja ${k + 1}: ${lineas.join(' | ')}`);
      assert.ok(lineas.includes('Generado el 25/10/2026 a las 09:41 por Usuario Ejemplo'), `hoja ${k + 1}`);
    });
    // El título, solo arriba de la primera hoja
    assert.ok(hojas[0].includes('150 avisos del RPAD en el período'));
    assert.ok(hojas.slice(1).every(lineas => !lineas.includes('150 avisos del RPAD en el período')));
    const numeros = hojas.flat().map(l => /^Dataset (\d{3})$/.exec(l)?.[1]).filter(Boolean).map(Number);
    assert.deepEqual(numeros, avisos.map((_, i) => i + 1));
  });

  it('muchos datasets en un aviso: la cantidad adelante y la celda se corta con «…», en la misma fila', async () => {
    const titulos = Array.from({ length: 24 }, (_, i) => `Conjunto de datos con un título bastante largo número ${String(i + 1).padStart(2, '0')}`);
    const avisos = avisosDelPeriodo({ emails: [emailDePrueba({ id: 1, tipo: 'externo-vencido', enviado: '2026-03-01 08:15:00', datasets: titulos })] }, PERIODO_AVISOS);
    const { textos } = await diagramacion(() => renderDeAvisos(avisos));
    assert.ok(textos.some(t => t.texto.startsWith('24 datasets: Conjunto de datos con un título bastante largo número 01, ') && t.texto.endsWith('…')),
      'la celda no dice la cantidad o no se cortó');
    assert.equal(lineasPorHoja(await renderDeAvisos(avisos)).length, 1);
  });

  it('un solo aviso: «1 aviso del RPAD en el período»; ninguno: lo dice, sin píldora ni tabla', async () => {
    const [uno] = lineasPorHoja(await renderDeAvisos(avisosDePrueba().slice(0, 1)));
    assert.ok(uno.includes('1 aviso del RPAD en el período') && uno.includes('1 de gestión externa y 0 de gestión interna'), uno.join(' | '));
    const hojas = lineasPorHoja(await renderDeAvisos([]));
    assert.equal(hojas.length, 1);
    const [lineas] = hojas;
    assert.ok(lineas.includes('Ningún aviso del RPAD en el período'), lineas.join(' | '));
    assert.equal(valorDeTarjeta(lineas, 'Total de avisos'), '0');
    assert.ok(!lineas.includes('Qué fue') && !lineas.some(l => / de gestión externa y /.test(l) || l.startsWith('Además')), lineas.join(' | '));
    assert.ok(lineas.includes('Avisos del RPAD · Hoja 1 de 1'));
  });

  const casos = [
    ['los avisos de la prueba', () => avisosDePrueba()],
    ['solo uno que no salió', () => avisosDePrueba().filter(a => a.envio === 'fallido' && a.clase === 'dgmit')],
    ['150 avisos, en varias hojas', () => muchosAvisos(150)],
    ['ningún aviso', () => []]
  ];
  for (const [titulo, armar] of casos) {
    it(`nada se pisa: ${titulo}`, async () => {
      const avisos = armar();
      verificarDiagramacion(await diagramacion(() => renderDeAvisos(avisos)));
    });
  }
});

// =====================================================
// Agenda de pedidos (spec 2026-10-24-metricas-y-reportes, 5, punto 6): qué vence en los próximos meses, mes por mes, con los vencidos
// aparte y al principio, para que la DGMIT y la Dirección Administrativa planifiquen
// =====================================================

const HOY_AGENDA = '2026-10-25';
const GENERADO_AGENDA = { momento: '2026-10-25 10:05:31', por: 'Usuario Ejemplo' };
// Un dataset activo como lo lee el controlador (los nombres son inventados)
const deAgenda = (datos) => ({
  titulo: 'Dataset', area: 'Área A', tipo_gestion: 'externa', frecuencia: 'Anualmente', frecuencia_meses: 12, proxima: '2027-01-31',
  datos_al: '2025-12-31', tipo_pedido: null, requiere_nota: 1, ...datos
});
// Dos vencidos (uno de cada gestión), uno de octubre (su aviso ya pasó), uno de diciembre, dos de enero y uno de marzo; noviembre y
// febrero sin vencimientos; un eventual, que no va
const DATASETS_DE_LA_AGENDA = [
  deAgenda({ titulo: 'Comercios por rubro', area: 'Área Uno', proxima: '2026-01-31', datos_al: '2025-06-30' }),
  deAgenda({
    titulo: 'Paradas de colectivos', area: 'Área Dos', tipo_gestion: 'interna', frecuencia: 'Cada dos años', frecuencia_meses: 24,
    proxima: '2025-09-30', requiere_nota: null
  }),
  deAgenda({
    titulo: 'Empleados municipales', area: 'Área Tres', frecuencia: 'Cada medio año', frecuencia_meses: 6, proxima: '2026-10-31',
    datos_al: '2026-09-30', tipo_pedido: 'foto', requiere_nota: 0
  }),
  deAgenda({ titulo: 'Dependencias municipales', area: 'Área Cuatro', tipo_gestion: 'interna', proxima: '2026-12-31', requiere_nota: null }),
  deAgenda({ titulo: 'Alfa', requiere_nota: 0 }),
  deAgenda({
    titulo: 'Pauta publicitaria', area: 'Área B', frecuencia: 'Trimestralmente', frecuencia_meses: 3, datos_al: '2026-07-31', requiere_nota: null
  }),
  deAgenda({ titulo: 'Consulados', area: 'Área Cinco', tipo_gestion: 'interna', proxima: '2027-03-31', requiere_nota: null }),
  deAgenda({ titulo: 'Guía práctica', frecuencia: 'Eventual', frecuencia_meses: null, proxima: null, tipo_pedido: 'eventual' })
];
const renderDeAgenda = ({ datasets = DATASETS_DE_LA_AGENDA, meses = 6, gestion = 'ambas' } = {}) => renderAgenda(
  { meses, gestion, agenda: agendaDe(datasets, { hoy: HOY_AGENDA, meses, gestion }) }, { hoy: HOY_AGENDA, generado: GENERADO_AGENDA }
);
// Muchos datasets que vencen en enero (con títulos y áreas largos, en dos y tres líneas) y unos vencidos: la tabla de enero corta de hoja
const muchosDeEnero = (n) => [
  ...Array.from({ length: 4 }, (_, i) => deAgenda({ titulo: `Vencido ${i + 1}`, proxima: '2026-07-31', frecuencia: 'Cada medio año', frecuencia_meses: 6 })),
  ...Array.from({ length: n }, (_, i) => deAgenda({
    titulo: `Dataset ${String(i + 1).padStart(2, '0')}: cantidad de usuarios del servicio de agua potable por categoría`,
    area: `Dirección General de un área con un nombre bastante largo ${i % 5}`, requiere_nota: i % 3 === 0 ? 0 : 1
  }))
];
// Las filas de las tablas, como las dibuja el PDF: los textos de cada renglón (los que empiezan a la misma altura en la misma hoja, sin
// los vacíos), de izquierda a derecha. La cabeza de una sección (el título y lo de la derecha) también es un renglón
const filasDe = (textos) => {
  const porRenglon = new Map();
  for (const t of textos.filter(t => t.texto !== '')) {
    const clave = `${t.hoja}:${t.y0.toFixed(2)}`;
    if (!porRenglon.has(clave)) porRenglon.set(clave, []);
    porRenglon.get(clave).push(t);
  }
  return [...porRenglon.values()].map(ts => ts.sort((a, b) => a.x0 - b.x0).map(t => t.texto));
};
const filaQueEmpieza = (filas, texto) => {
  const fila = filas.find(f => f[0] === texto);
  assert.ok(fila, `falta la fila de "${texto}"`);
  return fila;
};
const ENCABEZADO_DE_LA_AGENDA = ['Conjunto de datos', 'Área', 'Gestión', 'Frecuencia', 'Requiere nota DGMIT', 'Datos solicitados', 'Aviso aprox.'];

describe('Agenda de pedidos con el diseño del anexo', () => {
  it('el encabezado del anexo, el período, la gestión, los totales y el pie «Agenda de pedidos · Hoja k de N»', async () => {
    const pdf = await renderDeAgenda();
    assert.ok(todasDelTamano(pdf, HOJA_A4), 'todas las hojas son A4');
    const hojas = lineasPorHoja(pdf);
    hojas.forEach((lineas, k) => {
      for (const t of ['DIRECCIÓN DE DATOS PÚBLICOS Y COMUNICACIÓN', 'Municipalidad de Comodoro Rivadavia', 'Agenda de pedidos',
        formatoLargo(HOY_AGENDA), 'Generado el 25/10/2026 a las 10:05 por Usuario Ejemplo', `Agenda de pedidos · Hoja ${k + 1} de ${hojas.length}`]) {
        assert.ok(lineas.includes(t), `hoja ${k + 1}: falta "${t}" en ${lineas.join(' | ')}`);
      }
    });
    const [lineas] = hojas;
    for (const t of ['AGENDA DE PEDIDOS · PRÓXIMOS 6 MESES, AL 25/10/2026', 'Qué vence de octubre de 2026 a marzo de 2027', 'Las dos gestiones']) {
      assert.ok(lineas.includes(t), `falta "${t}" en ${lineas.join(' | ')}`);
    }
    // Los vencidos y lo que vence en los 6 meses (el eventual no va)
    assert.equal(valorDeTarjeta(lineas, 'Vencidos: se siguen pidiendo'), '2');
    assert.equal(valorDeTarjeta(lineas, 'Vencen en los próximos 6 meses'), '5');
    // La aclaración, armada en el servidor con la regla de los días. El aviso del RPAD no va solo a la DGMIT (en externa, también a la
    // Dirección Administrativa; en interna, a la Dirección de Investigación Territorial): no nombra a quién
    const texto = hojas.flat().join(' ');
    assert.ok(texto.includes('«Aviso aprox.» es el día del aviso del RPAD, según la regla: 40 días corridos antes del vencimiento en '
      + 'gestión externa y 60 en gestión interna (si ese día no es hábil, el siguiente).'), texto);
    assert.ok(!texto.includes('avisa a la DGMIT'), texto);
  });

  it('los vencidos, aparte y primero; después cada mes con lo que vence, sin los meses vacíos', async () => {
    const lineas = lineasPorHoja(await renderDeAgenda()).flat();
    const secciones = lineas.filter(l => /^(VENCIDOS|[A-ZÁÉÍÓÚ]+ DE 20\d\d)/.test(l) && !l.startsWith('AGENDA'));
    assert.deepEqual(secciones, ['VENCIDOS: SE SIGUEN PIDIENDO', 'OCTUBRE DE 2026', 'DICIEMBRE DE 2026', 'ENERO DE 2027', 'MARZO DE 2027']);
    // A la derecha de cada cabeza, cuántos son y, en un mes, cuándo vencen
    for (const t of ['2 datasets', '1 dataset · vence el 31/10/2026', '1 dataset · vence el 31/12/2026', '2 datasets · vencen el 31/01/2027',
      '1 dataset · vence el 31/03/2027']) {
      assert.ok(lineas.includes(t), `falta "${t}" en ${lineas.join(' | ')}`);
    }
  });

  it('cada fila: el área, la gestión, la frecuencia de las notas, «Requiere nota DGMIT», los datos solicitados y el aviso; en los vencidos, «—»', async () => {
    const filas = filasDe((await diagramacion(() => renderDeAgenda())).textos);
    // El encabezado, una vez por tabla (los vencidos y cuatro meses)
    assert.equal(filas.filter(f => f[0] === 'Conjunto de datos').length, 5);
    assert.deepEqual(filaQueEmpieza(filas, 'Conjunto de datos'), ENCABEZADO_DE_LA_AGENDA);
    // Los vencidos: el pedido de hoy (R7, como la reiteración) y el aviso aprox. en «—» (Ruling 27); el interno, sin «Requiere nota»
    assert.deepEqual(filaQueEmpieza(filas, 'Comercios por rubro'),
      ['Comercios por rubro', 'Área Uno', 'Externa', 'Anualmente', 'Sí', 'Del 01/01/2025 al 31/12/2025', '—']);
    assert.deepEqual(filaQueEmpieza(filas, 'Paradas de colectivos'),
      ['Paradas de colectivos', 'Área Dos', 'Interna', 'Cada dos años', 'Relevamiento actualizado', '—']);
    // Un próximo cuyo aviso ya pasó lo muestra igual; «No» en «Requiere nota DGMIT»
    assert.deepEqual(filaQueEmpieza(filas, 'Empleados municipales'),
      ['Empleados municipales', 'Área Tres', 'Externa', 'Cada medio año', 'No', 'Vigente al 30/09/2026', '21/09/2026']);
    // Un acumulado trimestral lleva «(Acumulado)», como en las notas; sin dato de «Requiere nota DGMIT», la raya
    assert.deepEqual(filaQueEmpieza(filas, 'Pauta publicitaria'),
      ['Pauta publicitaria', 'Área B', 'Externa', 'Trimestralmente (Acumulado)', '—', 'Del 01/01/2026 al 31/12/2026', '22/12/2026']);
    assert.deepEqual(filaQueEmpieza(filas, 'Consulados'), ['Consulados', 'Área Cinco', 'Interna', 'Anualmente', 'Relevamiento actualizado', '01/02/2027']);
    assert.ok(!filas.some(f => f[0] === 'Guía práctica'), 'el eventual no va');
  });

  it('con una gestión, sin la columna «Gestión»; en la interna, tampoco la de «Requiere nota DGMIT»', async () => {
    const externa = filasDe((await diagramacion(() => renderDeAgenda({ gestion: 'externa' }))).textos);
    assert.deepEqual(filaQueEmpieza(externa, 'Conjunto de datos'),
      ['Conjunto de datos', 'Área', 'Frecuencia', 'Requiere nota DGMIT', 'Datos solicitados', 'Aviso aprox.']);
    assert.deepEqual(filaQueEmpieza(externa, 'Alfa'), ['Alfa', 'Área A', 'Anualmente', 'No', 'Del 01/01/2026 al 31/12/2026', '22/12/2026']);
    assert.ok(!externa.some(f => ['Paradas de colectivos', 'Consulados'].includes(f[0])), 'sin los internos');
    const interna = filasDe((await diagramacion(() => renderDeAgenda({ gestion: 'interna' }))).textos);
    assert.deepEqual(filaQueEmpieza(interna, 'Conjunto de datos'), ['Conjunto de datos', 'Área', 'Frecuencia', 'Datos solicitados', 'Aviso aprox.']);
    assert.deepEqual(filaQueEmpieza(interna, 'Dependencias municipales'),
      ['Dependencias municipales', 'Área Cuatro', 'Anualmente', 'Relevamiento actualizado', '02/11/2026']);
    assert.ok(!interna.some(f => ['Comercios por rubro', 'Alfa'].includes(f[0])), 'sin los externos');
    // La píldora dice la gestión, y la aclaración, sus días
    const [lineas] = lineasPorHoja(await renderDeAgenda({ gestion: 'interna' }));
    assert.ok(lineas.includes('Gestión interna'), lineas.join(' | '));
    assert.ok(lineas.join(' ').includes('60 días corridos antes del vencimiento') && !lineas.join(' ').includes('gestión externa'), lineas.join(' | '));
    assert.ok(lineasPorHoja(await renderDeAgenda({ gestion: 'externa' }))[0].includes('Gestión externa'));
  });

  it('con 3 y con 12 meses, el período y los totales lo dicen', async () => {
    const [tres] = lineasPorHoja(await renderDeAgenda({ meses: 3 }));
    for (const t of ['AGENDA DE PEDIDOS · PRÓXIMOS 3 MESES, AL 25/10/2026', 'Qué vence de octubre a diciembre de 2026']) assert.ok(tres.includes(t), t);
    assert.equal(valorDeTarjeta(tres, 'Vencen en los próximos 3 meses'), '2');
    const doce = lineasPorHoja(await renderDeAgenda({ meses: 12 }));
    assert.ok(doce[0].includes('Qué vence de octubre de 2026 a septiembre de 2027'), doce[0].join(' | '));
    assert.equal(valorDeTarjeta(doce[0], 'Vencen en los próximos 12 meses'), '5');
  });

  it('sin nada que mostrar, lo dice con un texto del servidor; sin vencidos, no va su sección; sin vencimientos en el período, también lo dice', async () => {
    const hojas = lineasPorHoja(await renderDeAgenda({ datasets: [] }));
    assert.equal(hojas.length, 1);
    const [nada] = hojas;
    assert.ok(nada.includes('Ningún dataset vence de octubre de 2026 a marzo de 2027 y no hay vencidos.'), nada.join(' | '));
    assert.ok(!nada.includes('Conjunto de datos') && !nada.includes('VENCIDOS: SE SIGUEN PIDIENDO'), nada.join(' | '));
    assert.equal(valorDeTarjeta(nada, 'Vencidos: se siguen pidiendo'), '0');
    // Con una gestión, la nombra
    const [externa] = lineasPorHoja(await renderDeAgenda({ datasets: [], gestion: 'externa' }));
    assert.ok(externa.includes('Ningún dataset de gestión externa vence de octubre de 2026 a marzo de 2027 y no hay vencidos.'), externa.join(' | '));
    // Solo vencidos: su sección y, debajo, que en el período no vence ninguno
    const [soloVencidos] = lineasPorHoja(await renderDeAgenda({ datasets: DATASETS_DE_LA_AGENDA.slice(0, 2) }));
    assert.ok(soloVencidos.includes('VENCIDOS: SE SIGUEN PIDIENDO'), soloVencidos.join(' | '));
    assert.ok(soloVencidos.includes('Ningún dataset vence de octubre de 2026 a marzo de 2027.'), soloVencidos.join(' | '));
    // Sin vencidos, su sección no va
    const sinVencidos = lineasPorHoja(await renderDeAgenda({ datasets: DATASETS_DE_LA_AGENDA.slice(2) })).flat();
    assert.ok(!sinVencidos.includes('VENCIDOS: SE SIGUEN PIDIENDO') && sinVencidos.includes('OCTUBRE DE 2026'), sinVencidos.join(' | '));
    assert.ok(!sinVencidos.some(l => l.startsWith('Ningún dataset')), sinVencidos.join(' | '));
  });

  it('un mes que sigue en otra hoja repite su cabeza arriba, con el encabezado de la tabla; cada dataset una sola vez', async () => {
    const datasets = muchosDeEnero(45);
    const hojas = lineasPorHoja(await renderDeAgenda({ datasets }));
    assert.ok(hojas.length >= 3, `${hojas.length} hojas`);
    hojas.forEach((lineas, k) => {
      assert.ok(lineas.includes(`Agenda de pedidos · Hoja ${k + 1} de ${hojas.length}`), `hoja ${k + 1}`);
      // Desde la segunda, enero sigue: su cabeza arriba y el encabezado de la tabla, una vez
      if (k === 0) return;
      assert.equal(lineas.filter(l => l === 'ENERO DE 2027').length, 1, `hoja ${k + 1}: ${lineas.join(' | ')}`);
      assert.ok(lineas.indexOf('ENERO DE 2027') < lineas.indexOf('Conjunto de datos'), `hoja ${k + 1}`);
    });
    // El título y los totales, solo arriba de la primera hoja
    assert.ok(hojas.slice(1).every(lineas => !lineas.includes('Qué vence de octubre de 2026 a marzo de 2027')));
    // Cada uno una sola vez, en el orden de la agenda: por área (la del dataset N es la «… largo (N − 1) % 5») y después por título
    const { textos } = await diagramacion(() => renderDeAgenda({ datasets }));
    const numeros = filasDe(textos).map(f => /^Dataset (\d{2}):/.exec(f[0])?.[1]).filter(Boolean).map(Number);
    const porArea = Array.from({ length: 45 }, (_, i) => i + 1).sort((a, b) => ((a - 1) % 5) - ((b - 1) % 5) || a - b);
    assert.deepEqual(numeros, porArea);
  });

  it('el tono: nada que se lea como un reproche o un control', async () => {
    for (const opciones of [{}, { datasets: [] }, { datasets: muchosDeEnero(10), gestion: 'externa' }]) {
      const texto = lineasPorHoja(await renderDeAgenda(opciones)).flat().join(' ').toLowerCase();
      for (const palabra of ['tardanza', 'demora', 'atraso', 'atrasad', 'sin respuesta', 'sin entregar', 'incumpl']) {
        assert.ok(!texto.includes(palabra), `"${palabra}" en ${texto}`);
      }
    }
  });
});

// =====================================================
// Datos para completar (spec 2026-10-24-metricas-y-reportes, 5, punto 7, y 2.2): lo mismo que «Para completar» de la pestaña Métricas
// =====================================================

const GENERADO_COMPLETAR = { momento: '2026-10-24 16:12:09', por: 'Usuario Ejemplo' };
// «Para completar» de los casos reales al 24/10/2026, como lo manda GET /api/metricas (vista.para_completar)
const PARA_COMPLETAR = metricasDeLosCasos().vista.para_completar;
const renderDeParaCompletar = (paraCompletar = PARA_COMPLETAR) => renderParaCompletar(
  { anio: 2026, para_completar: paraCompletar }, { hoy: HOY_DE_LAS_METRICAS, generado: GENERADO_COMPLETAR }
);
// Muchas notas pendientes y actualizaciones sin «Recibido el», con títulos y áreas largos: las dos tablas cortan de hoja
const muchosParaCompletar = (n) => {
  const [nota] = PARA_COMPLETAR.notas;
  const [recibido] = PARA_COMPLETAR.recibido;
  const notas = Array.from({ length: n }, (_, i) => ({
    ...nota, dataset_id: 1000 + i, titulo: `Nota ${String(i + 1).padStart(2, '0')}: cantidad de usuarios del servicio de energía eléctrica`,
    area: 'Dirección General de un área con un nombre bastante largo para la prueba'
  }));
  const recibidos = Array.from({ length: n }, (_, i) => ({ ...recibido, dataset_id: 2000 + i, titulo: `Actualización ${String(i + 1).padStart(2, '0')}` }));
  return {
    notas, recibido: recibidos, total: 2 * n,
    textos: {
      ...PARA_COMPLETAR.textos, notas: `Notas DGMIT pendientes de carga (${n}, de ciclos abiertos)`,
      recibido: `Actualizaciones sin «Recibido el» o sin el origen de los datos (${n})`
    }
  };
};
const ENCABEZADO_DE_LAS_NOTAS = ['Conjunto de datos', 'Área y ciclo', 'Aviso del RPAD'];
const ENCABEZADO_DE_LOS_RECIBIDOS = ['Conjunto de datos', 'Gestión y qué falta', 'Carga en el portal'];

describe('Datos para completar con el diseño del anexo', () => {
  it('el encabezado del anexo, el título con la cantidad y el pie «Datos para completar · Hoja k de N»', async () => {
    const pdf = await renderDeParaCompletar();
    assert.ok(todasDelTamano(pdf, HOJA_A4), 'todas las hojas son A4');
    const hojas = lineasPorHoja(pdf);
    hojas.forEach((lineas, k) => {
      for (const t of ['DIRECCIÓN DE DATOS PÚBLICOS Y COMUNICACIÓN', 'Municipalidad de Comodoro Rivadavia', 'Datos para completar',
        formatoLargo(HOY_DE_LAS_METRICAS), 'Generado el 24/10/2026 a las 16:12 por Usuario Ejemplo', `Datos para completar · Hoja ${k + 1} de ${hojas.length}`]) {
        assert.ok(lineas.includes(t), `hoja ${k + 1}: falta "${t}" en ${lineas.join(' | ')}`);
      }
    });
    assert.equal(PARA_COMPLETAR.total, 23);
    for (const t of ['DATOS PARA COMPLETAR · MÉTRICAS DE 2026, AL 24/10/2026', '23 datos para completar', TEXTOS_DE_PARA_COMPLETAR.bajada]) {
      assert.ok(hojas[0].includes(t), `falta "${t}" en ${hojas[0].join(' | ')}`);
    }
  });

  // Ruling 39: un año cerrado (en vivo al 31/12 o de su foto) dice el día al que se calcularon sus métricas, no el de hoy
  it('un año cerrado dice «al 31/12»: el `al` de las métricas', async () => {
    const pdf = await renderParaCompletar({ anio: 2026, al: '2026-12-31', para_completar: PARA_COMPLETAR },
      { hoy: '2027-01-05', generado: { ...GENERADO_COMPLETAR, momento: '2027-01-05 10:00:00' } });
    const [lineas] = lineasPorHoja(pdf);
    assert.ok(lineas.includes('DATOS PARA COMPLETAR · MÉTRICAS DE 2026, AL 31/12/2026'), lineas.join(' | '));
    assert.ok(lineas.includes('Generado el 05/01/2027 a las 10:00 por Usuario Ejemplo'), lineas.join(' | '));
  });

  it('el título dice el total del servidor, el del índice de la pestaña («Para completar (N)»), sin volver a contar', async () => {
    const [lineas] = lineasPorHoja(await renderDeParaCompletar({ ...PARA_COMPLETAR, total: 99 }));
    assert.ok(lineas.includes('99 datos para completar') && !lineas.includes('23 datos para completar'), lineas.join(' | '));
  });

  it('lo mismo que «Para completar» de Métricas: cada grupo con su título del servidor y una fila por tarea, sin links', async () => {
    const pdf = await renderDeParaCompletar();
    const lineas = lineasPorHoja(pdf).flat();
    for (const t of [PARA_COMPLETAR.textos.notas, PARA_COMPLETAR.textos.recibido]) assert.ok(lineas.includes(t), `falta "${t}"`);
    const filas = filasDe((await diagramacion(() => renderDeParaCompletar())).textos);
    assert.deepEqual(filaQueEmpieza(filas, 'Conjunto de datos'), ENCABEZADO_DE_LAS_NOTAS);
    assert.ok(filas.some(f => JSON.stringify(f) === JSON.stringify(ENCABEZADO_DE_LOS_RECIBIDOS)), 'falta el encabezado de las actualizaciones');
    // Las filas, en el orden del servidor, con los textos de la pestaña (sin dato, la raya)
    const deLasNotas = PARA_COMPLETAR.notas.map(n => [n.titulo, debajoDeLaNota(n) || '—', queDeLaNota(n) || '—']);
    const deLosRecibidos = PARA_COMPLETAR.recibido.map(r => [r.titulo, debajoDelRecibido(r) || '—', queDelRecibido(r) || '—']);
    assert.ok(deLasNotas.length > 0 && deLosRecibidos.length > 0);
    const dibujadas = filas.filter(f => f.length === 3 && f[0] !== 'Conjunto de datos');
    assert.deepEqual(dibujadas, [...deLasNotas, ...deLosRecibidos]);
    // Por ejemplo: el aviso del RPAD con qué fue y, debajo del dataset, el área y cómo está el ciclo
    const abierta = PARA_COMPLETAR.notas.find(n => n.abierto && n.que);
    assert.equal(queDeLaNota(abierta), `Aviso del ${ddmmaaaa(abierta.aviso)} (${abierta.que})`);
    assert.equal(debajoDeLaNota(abierta), `${abierta.area} · ciclo abierto`);
    const [recibido] = PARA_COMPLETAR.recibido;
    assert.equal(queDelRecibido(recibido), `Cargada en el portal el ${ddmmaaaa(recibido.carga)}`);
    assert.equal(debajoDelRecibido(recibido), `gestión ${recibido.gestion} · ${recibido.falta_texto}`);
    // El pie de la pestaña, y ningún link (es un PDF: no hay a dónde ir)
    assert.ok(lineas.join(' ').includes(TEXTOS_DE_PARA_COMPLETAR.pie), lineas.join(' | '));
    assert.ok(!pdf.toString('latin1').includes('/URI') && !lineas.some(l => /Cargar nota DGMIT|Ver en el Seguimiento/.test(l)));
  });

  it('sin nada para completar: lo dice el título y cada grupo dice su vacío del servidor', async () => {
    const vacio = vistaDe([], { anio: 2026, al: HOY_DE_LAS_METRICAS }).para_completar;
    const hojas = lineasPorHoja(await renderDeParaCompletar(vacio));
    assert.equal(hojas.length, 1);
    const [lineas] = hojas;
    for (const t of ['No hay datos para completar', vacio.textos.notas, vacio.textos.notas_vacio, vacio.textos.recibido, vacio.textos.recibido_vacio]) {
      assert.ok(lineas.includes(t), `falta "${t}" en ${lineas.join(' | ')}`);
    }
    assert.ok(!lineas.includes('Conjunto de datos'), lineas.join(' | '));
    // Uno solo: en singular
    const uno = { ...vacio, recibido: PARA_COMPLETAR.recibido.slice(0, 1), total: 1 };
    assert.ok(lineasPorHoja(await renderDeParaCompletar(uno))[0].includes('1 dato para completar'));
    // Sin «Para completar» (o con datos raros), no tira: nada para completar
    assert.ok(lineasPorHoja(await renderDeParaCompletar(null))[0].includes('No hay datos para completar'));
  });

  it('las dos tablas cortan de hoja y repiten arriba el título de su grupo y su encabezado; cada tarea una sola vez', async () => {
    const datos = muchosParaCompletar(40);
    const hojas = lineasPorHoja(await renderDeParaCompletar(datos));
    assert.ok(hojas.length >= 3, `${hojas.length} hojas`);
    hojas.forEach((lineas, k) => assert.ok(lineas.includes(`Datos para completar · Hoja ${k + 1} de ${hojas.length}`), `hoja ${k + 1}`));
    const filas = filasDe((await diagramacion(() => renderDeParaCompletar(datos))).textos);
    assert.deepEqual(filas.map(f => f[0]).filter(t => /^(Nota|Actualización) \d{2}/.test(t)), [...datos.notas, ...datos.recibido].map(t => t.titulo));
    // Una hoja que empieza con filas de un grupo lleva arriba su título
    for (const [k, lineas] of hojas.entries()) {
      const primera = lineas.find(l => /^(Nota|Actualización) \d{2}/.test(l));
      if (k === 0 || !primera) continue;
      const titulo = primera.startsWith('Nota') ? datos.textos.notas : datos.textos.recibido;
      assert.ok(lineas.indexOf(titulo) !== -1 && lineas.indexOf(titulo) < lineas.indexOf(primera), `hoja ${k + 1}: ${lineas.join(' | ')}`);
    }
  });
});

// Los dos PDF de la Task 18, leídos con el lector de PDF (tests/pdf-lector.js): A4 en todas las hojas, el pie en cada una y nada dice
// NaN, null ni undefined; y nada se pisa (tests/pdf-diagramacion.js), en los casos de borde
describe('Agenda de pedidos y Datos para completar: el PDF', () => {
  const casos = [
    ['agenda, 6 meses y las dos gestiones', () => renderDeAgenda(), 'Agenda de pedidos'],
    ['agenda, 12 meses y solo externa', () => renderDeAgenda({ meses: 12, gestion: 'externa' }), 'Agenda de pedidos'],
    ['agenda, 3 meses y solo interna', () => renderDeAgenda({ meses: 3, gestion: 'interna' }), 'Agenda de pedidos'],
    ['agenda sin nada que mostrar', () => renderDeAgenda({ datasets: [] }), 'Agenda de pedidos'],
    ['agenda con un mes en varias hojas', () => renderDeAgenda({ datasets: muchosDeEnero(45) }), 'Agenda de pedidos'],
    ['para completar, los casos reales', () => renderDeParaCompletar(), 'Datos para completar'],
    ['para completar, sin nada', () => renderDeParaCompletar(vistaDe([], { anio: 2026, al: HOY_DE_LAS_METRICAS }).para_completar), 'Datos para completar'],
    ['para completar, en varias hojas', () => renderDeParaCompletar(muchosParaCompletar(40)), 'Datos para completar']
  ];
  for (const [titulo, render, nombre] of casos) {
    it(`los dos PDF se descargan con lector y nada se pisa: ${titulo}`, async () => {
      const pdf = await render();
      assert.ok(todasDelTamano(pdf, HOJA_A4), 'todas las hojas son A4');
      const hojas = lineasPorHoja(pdf);
      hojas.forEach((lineas, k) => assert.ok(lineas.includes(`${nombre} · Hoja ${k + 1} de ${hojas.length}`), `hoja ${k + 1}`));
      assert.ok(!hojas.flat().some(l => /NaN|null|undefined/.test(l)), hojas.flat().filter(l => /NaN|null|undefined/.test(l)).join(' | '));
      verificarDiagramacion(await diagramacion(render));
    });
  }
});

// =====================================================
// Informe anual (spec 2026-10-24-metricas-y-reportes, 3 y 5: la foto del 31/12, la comparación con la del año anterior y los logros)
// =====================================================

const GENERADO_INFORME = { momento: '2027-01-12 09:30:00', por: 'Usuario Ejemplo' };

// La foto de `anio` de los casos reales como la lee el Informe (deLaFoto, con COMBINACION_DEL_INFORME: mediana y días corridos, spec
// 2026-11-07-metricas-cajones-y-ciclos, 4): todo «al 31/12» y con todos los datasets
const fotoDeLosCasos = (anio, mapa = mapaDeLosCasos()) => {
  const al = `${anio}-12-31`;
  const casos = casosDe(mapa, { hoy: al });
  const opciones = { anio, al };
  const vista = vistaDe(casos, { ...opciones, estadistico: 'mediana', dias: 'corridos' });
  return {
    anio, al, estadistico: 'mediana', dias: 'corridos', vista, cinta: cintasDeLaVista(vista, { estadistico: 'mediana', dias: 'corridos' }),
    contexto: contextoDelAnio(mapa, opciones), trabajo: trabajoDelAnio(mapa, casos, { ...opciones, estadistico: 'mediana' }),
    areas: areasYTemas(mapa, opciones), sin_titulos: [],
    circuito_en_corridos: vista.circuito,
    circuito_en_habiles: vistaDe(casos, { ...opciones, estadistico: 'mediana', dias: 'habiles' }).circuito
  };
};
const renderInforme = ({ foto = fotoDeLosCasos(2026), anterior = null, logros = [] } = {}) =>
  renderInformeAnual({ foto, anterior, logros }, { generado: GENERADO_INFORME });

// Los hitos como los lee el controlador (proyecto_hitos con su proyecto, en el orden de Herramientas → Proyectos y por fecha; los logros del
// área, sin proyecto, al final). Los proyectos son inventados
const hito = (datos) => ({ proyecto_id: 1, proyecto: 'Portal de datos abiertos', fecha: '2026-03-10', titulo: 'Un hito', descripcion: null, ...datos });
const HITOS = [
  hito({ proyecto_id: 6, proyecto: 'Registro de los datasets', fecha: '2026-10-13', titulo: 'Las Notas Digitales a la DGMIT', descripcion: 'Reemplazan a los emails.' }),
  hito({ proyecto_id: 6, proyecto: 'Registro de los datasets', fecha: '2026-01-26', titulo: 'La doble verificación de los cambios', descripcion: 'Un cambio lo propone una persona y lo aprueba otra.' }),
  hito({ proyecto_id: null, proyecto: null, fecha: '2026-05-20', titulo: 'Capacitación en datos abiertos', descripcion: 'Con las áreas de Economía.' }),
  hito({ proyecto_id: 1, fecha: '2026-03-10', titulo: 'Primer conjunto sellado', descripcion: '   ' })
];

// Un hito de descripción larga (como las de Gestión, de unos 450 caracteres)
const DESCRIPCION_LARGA = 'Se publicó la nueva versión del portal con el catálogo completo, los recursos descargables en formatos abiertos, '
  + 'la búsqueda por tema y por área, las fichas con la frecuencia de actualización y el contacto de cada área responsable, y un '
  + 'tablero con el estado de los conjuntos de datos que se actualiza solo cada noche a partir del registro de las actualizaciones.';
const muchosHitos = (n) => logrosPorProyecto(Array.from({ length: n }, (_, i) => hito({
  proyecto_id: (i % 3) + 1,
  proyecto: i % 3 === 0 ? `Proyecto con un nombre larguísimo ${'de muchas palabras '.repeat(12)}`.slice(0, 200).trim() : `Proyecto ${(i % 3) + 1}`,
  fecha: `2026-${String((i % 12) + 1).padStart(2, '0')}-15`, titulo: `Hito ${i + 1} ${'con un título largo '.repeat(i % 4)}`.trim(),
  descripcion: i % 2 === 0 ? DESCRIPCION_LARGA : null
})));

// Una foto armada a mano, con solo lo que compara el Informe: los resultados (con el vacío de la foto, si no hubo casos), el índice al
// 31/12 con su texto, los estados al 31/12 y el trabajo del año
const fotoAMano = ({
  anio = 2026, aTiempo = [5, 33, 15], cobertura = [34, 35, 97], vacios = {}, indice = [75, `Al 31/12/${anio}: 75% al día (3 de 4)`],
  estados = {}, trabajo = {}
} = {}) => ({
  anio, al: `${anio}-12-31`,
  vista: {
    resultados: {
      a_tiempo: { a_tiempo: aTiempo[0], total: aTiempo[1] }, cobertura: { si: cobertura[0], total: cobertura[1] },
      textos: {
        a_tiempo: { de: `de ${aTiempo[1]} ciclos`, medidor: aTiempo[2], vacio: vacios.a_tiempo ?? '' },
        cobertura: { de: `de ${cobertura[1]} vencimientos`, medidor: cobertura[2], vacio: vacios.cobertura ?? '' }
      }
    }
  },
  contexto: {
    indice: [{ dia: `${anio}-12-01`, tasa: 1, texto: `Al 1/12/${anio}: 1% al día (1 de 100)` }, { dia: `${anio}-12-31`, tasa: indice[0], texto: indice[1] }],
    estados: { total: 81, actualizado: 53, proximo: 2, vencidos: 12, eventual: 14, sin_fecha: 0, desconocido: 0, ...estados }
  },
  trabajo: { avisos: 20, actualizaciones: 32, auditados: 50, nuevos: 3, fuente_publica: 1, ...trabajo }
});

// Lo que se lee en una tabla del PDF, donde una celda puede ir en más de una línea: las líneas unidas con espacios
const unido = (lineas) => lineas.join(' ');
// Las filas de los estados al 31/12 (sin el índice ni el total) suman «Datasets en el registro», en la columna de cada foto
const sumanElTotal = (filas, columna) => {
  const estados = filas.filter(f => !['Índice de actualización', 'Datasets en el registro'].includes(f[0]));
  const total = Number(filas.find(f => f[0] === 'Datasets en el registro')[columna]);
  assert.equal(estados.reduce((suma, f) => suma + Number(f[columna]), 0), total, JSON.stringify(filas));
};
// Lo que el encabezado de cada hoja escribe arriba de todo
const DEL_ENCABEZADO = ['DIRECCIÓN DE DATOS PÚBLICOS Y COMUNICACIÓN', 'Municipalidad de Comodoro Rivadavia', 'Informe anual 2026', formatoLargo('2027-01-12')];

describe('Informe anual: la foto del 31/12, la comparación y los logros', () => {
  it('el encabezado dice «Informe anual 2026» y el pie «Informe anual 2026 · Hoja k de N»; la foto, en el orden de la pestaña', async () => {
    const pdf = await renderInforme();
    assert.ok(todasDelTamano(pdf, HOJA_A4_APAISADA), 'todas las hojas son A4 apaisado');
    const hojas = lineasPorHoja(pdf);
    assert.ok(hojas.length >= 3, hojas.map(l => l.join(' | ')).join('\n'));
    hojas.forEach((lineas, k) => {
      for (const t of [...DEL_ENCABEZADO, 'Generado el 12/01/2027 a las 09:30 por Usuario Ejemplo', `Informe anual 2026 · Hoja ${k + 1} de ${hojas.length}`]) {
        assert.ok(lineas.includes(t), `hoja ${k + 1}: falta "${t}" en ${lineas.join(' | ')}`);
      }
    });
    assert.ok(hojas[0].includes('INFORME ANUAL · AÑO 2026, AL 31/12/2026'));
    // La hoja 1: de dónde sale, la combinación y los circuitos; los resultados y «Cómo se cuenta» los siguen (los de Métricas del año)
    const primera = hojas[0].join(' ');
    for (const t of ['El circuito, del aviso del RPAD a la carga en el portal', 'Sale de la foto del 31/12/2026, calculada con todos los datasets.',
      'Mediana en días corridos y hábiles · con todos los datasets', 'GESTIÓN EXTERNA', 'GESTIÓN INTERNA']) {
      assert.ok(primera.includes(t), `falta "${t}" en ${primera}`);
    }
    for (const t of ['Resultados del año', 'CÓMO SE CUENTA']) assert.ok(hojas[1].includes(t), `falta "${t}" en ${hojas[1].join(' | ')}`);
    // Después, el contexto y el trabajo, en una hoja; y al final, la comparación y los logros
    assert.ok(hojas.some(lineas => lineas.join(' ').includes('El contexto y el trabajo del RPAD')));
    for (const t of ['ÍNDICE DE ACTUALIZACIÓN, MES A MES', 'ANTIGÜEDAD DE LOS VENCIDOS', 'EL TRABAJO DEL RPAD', 'POR MES', 'DOBLE VERIFICACIÓN']) {
      assert.ok(hojas.flat().includes(t), `falta "${t}"`);
    }
    assert.ok(hojas.at(-1).includes('Logros del año'), hojas.at(-1).join(' | '));
    const todo = hojas.flat();
    const orden = ['Resultados del año', 'ÍNDICE DE ACTUALIZACIÓN, MES A MES', 'EL TRABAJO DEL RPAD', 'RANKING DE ÁREAS', 'Logros del año'];
    const posiciones = orden.map(t => todo.indexOf(t));
    assert.ok(posiciones.every(p => p !== -1), JSON.stringify(Object.fromEntries(orden.map((t, i) => [t, posiciones[i]]))));
    assert.deepEqual([...posiciones].sort((a, b) => a - b), posiciones);
    // Lo que no está en la foto (las métricas manuales) y lo que tampoco lleva Métricas (las cintas) no va
    for (const t of ['MÉTRICAS MANUALES (LAS CARGA ADMINISTRACIÓN)', 'GESTIÓN EXTERNA · RECORRIDO TÍPICO']) {
      assert.ok(!todo.includes(t), `"${t}" no va`);
    }
  });

  it('con foto de 2026 y sin la de 2025: «Primer año con foto»', async () => {
    const hojas = lineasPorHoja(await renderInforme());
    const todo = hojas.flat();
    // La última hoja se llama «Logros del año», con la píldora: no hay con qué comparar (spec 2026-11-05-metricas-pdf-apaisado, 6)
    const ultima = hojas.at(-1);
    for (const t of ['Logros del año', 'Primer año con foto', 'Los hitos de 2026 cargados en Proyectos', 'Sin hitos registrados en 2026.']) {
      assert.ok(ultima.includes(t), `falta "${t}" en ${ultima.join(' | ')}`);
    }
    // Sin la cabeza repetida, ni la comparación
    for (const t of ['LOGROS DEL AÑO', 'COMPARACIÓN CON 2025', 'Diferencia']) assert.ok(!todo.includes(t), `"${t}" no va`);
    assert.ok(!todo.join(' ').includes('Comparación con 2025 y logros del año'));
    // Con la foto de 2025, el título de siempre, la comparación y la cabeza de los logros
    const conAnterior = lineasPorHoja(await renderInforme({ anterior: fotoDeLosCasos(2025) })).flat();
    assert.ok(!conAnterior.includes('Primer año con foto'));
    for (const t of ['COMPARACIÓN CON 2025', 'Diferencia', 'LOGROS DEL AÑO']) assert.ok(conAnterior.includes(t), `falta "${t}"`);
    assert.ok(conAnterior.join(' ').includes('Comparación con 2025 y logros del año'));
  });

  it('la comparación con la foto de 2025: los números de las dos fotos, con sus textos, y la diferencia', async () => {
    const anterior = fotoAMano({
      anio: 2025, aTiempo: [3, 30, 10], cobertura: [34, 35, 97], indice: [80, 'Al 31/12/2025: 80% al día (40 de 50)'],
      estados: { total: 78, actualizado: 50, vencidos: 13, eventual: 11, sin_fecha: 2 }, trabajo: { avisos: 12, nuevos: 4 }
    });
    const actual = fotoAMano({ aTiempo: [5, 33, 15], cobertura: [36, 36, 100], trabajo: { avisos: 20, nuevos: 3 } });
    assert.deepEqual(comparacionDe(anterior, actual), [
      {
        titulo: 'Resultados del año',
        filas: [
          ['Actualizados a tiempo', '3 de 30 ciclos (10%)', '5 de 33 ciclos (15%)', '+5 puntos'],
          ['Cobertura del aviso', '34 de 35 vencimientos (97%)', '36 de 36 vencimientos (100%)', '+3 puntos']
        ]
      },
      {
        titulo: 'Al 31/12',
        filas: [
          ['Índice de actualización', 'Al 31/12/2025: 80% al día (40 de 50)', 'Al 31/12/2026: 75% al día (3 de 4)', '–5 puntos'],
          ['Datasets en el registro', '78', '81', '+3'],
          ['Actualizados', '50', '53', '+3'],
          ['Próximos a vencer', '2', '2', 'Igual'],
          ['Vencidos', '13', '12', '–1'],
          ['Eventuales', '11', '14', '+3'],
          ['Sin fecha', '2', '0', '–2']
        ]
      },
      {
        titulo: 'El trabajo del RPAD',
        filas: [
          ['Avisos y notas a la DGMIT', '12', '20', '+8'],
          ['Actualizaciones registradas', '32', '32', 'Igual'],
          ['Cambios auditados (doble verificación)', '50', '50', 'Igual'],
          ['Datasets nuevos', '4', '3', '–1'],
          ['Pedidos resueltos con una fuente pública', '1', '1', 'Igual']
        ]
      }
    ]);
    // Un punto, en singular
    const unPunto = comparacionDe(fotoAMano({ anio: 2025 }), fotoAMano({ cobertura: [34, 35, 98] }));
    assert.deepEqual(unPunto[0].filas[1], ['Cobertura del aviso', '34 de 35 vencimientos (97%)', '34 de 35 vencimientos (98%)', '+1 punto']);

    // En el PDF: la sección, las columnas con los dos años y cada fila con sus celdas, en orden (una celda puede ir en dos líneas), y la
    // aclaración de la diferencia justo debajo de la última fila de la última tabla
    const todo = lineasPorHoja(await renderInforme({ foto: { ...fotoDeLosCasos(2026), ...actual }, anterior })).flat();
    const desde = todo.indexOf('COMPARACIÓN CON 2025');
    assert.ok(desde !== -1 && todo.includes('Las fotos del 31/12/2025 y del 31/12/2026'), todo.join(' | '));
    const comparacion = unido(todo.slice(desde));
    for (const titulo of ['Resultados del año', 'Al 31/12', 'El trabajo del RPAD']) {
      assert.ok(comparacion.includes(`${titulo} 2025 2026 Diferencia`), titulo);
    }
    const filas = comparacionDe(anterior, actual).flatMap(({ filas: deLaTabla }) => deLaTabla);
    for (const fila of filas) assert.ok(comparacion.includes(unido(fila)), unido(fila));
    assert.ok(comparacion.includes(`${unido(filas.at(-1))} Diferencia: 2026 menos 2025; en los porcentajes, en puntos.`), comparacion);
  });

  // Sin casos, lo que dice la foto (no una cuenta en cero); el índice, con el texto de la foto, que sin índice dice por qué
  it('la comparación usa los textos de la foto: sin casos, su vacío; el índice, su texto (y sin índice, por qué)', async () => {
    const vacia = fotoAMano({
      anio: 2025, aTiempo: [0, 0, null], cobertura: [0, 0, null],
      vacios: { a_tiempo: 'Sin actualizaciones registradas en 2025.', cobertura: 'Sin vencimientos de 2025 con la fecha del aviso ya cumplida.' },
      indice: [null, 'Al 31/12/2025: sin datasets con vencimiento']
    });
    const [resultados, alCierre] = comparacionDe(vacia, fotoAMano());
    assert.deepEqual(resultados.filas, [
      ['Actualizados a tiempo', 'Sin actualizaciones registradas en 2025.', '5 de 33 ciclos (15%)', '—'],
      ['Cobertura del aviso', 'Sin vencimientos de 2025 con la fecha del aviso ya cumplida.', '34 de 35 vencimientos (97%)', '—']
    ]);
    assert.deepEqual(alCierre.filas[0], ['Índice de actualización', 'Al 31/12/2025: sin datasets con vencimiento', 'Al 31/12/2026: 75% al día (3 de 4)', '—']);
    const sinDatos = comparacionDe(fotoAMano({ anio: 2025, indice: [null, 'Al 31/12/2025: sin datos suficientes para calcularlo'] }), fotoAMano());
    assert.deepEqual(sinDatos[1].filas[0].slice(1), ['Al 31/12/2025: sin datos suficientes para calcularlo', 'Al 31/12/2026: 75% al día (3 de 4)', '—']);
    // Con las fotos de los casos reales: la de 2025 no tiene actualizaciones ni vencimientos con el aviso ya cumplido, y lo dice
    const de2025 = fotoDeLosCasos(2025);
    const de2026 = fotoDeLosCasos(2026);
    const [reales, realesAlCierre] = comparacionDe(de2025, de2026);
    const textos2025 = de2025.vista.resultados.textos;
    assert.ok(textos2025.a_tiempo.vacio && textos2025.cobertura.vacio, JSON.stringify(textos2025));
    assert.deepEqual(reales.filas.map(f => [f[1], f[3]]), [[textos2025.a_tiempo.vacio, '—'], [textos2025.cobertura.vacio, '—']]);
    const r = de2026.vista.resultados;
    assert.equal(reales.filas[0][2], `${r.a_tiempo.a_tiempo} ${r.textos.a_tiempo.de} (${r.textos.a_tiempo.medidor}%)`);
    assert.deepEqual(realesAlCierre.filas[0].slice(1, 3), [de2025.contexto.indice.at(-1).texto, de2026.contexto.indice.at(-1).texto]);
    // En el PDF
    const todo = unido(lineasPorHoja(await renderInforme({ foto: de2026, anterior: de2025 })).flat());
    for (const fila of [...reales.filas, realesAlCierre.filas[0]]) assert.ok(todo.includes(unido(fila)), unido(fila));
  });

  // Los estados al 31/12 suman los datasets en el registro: uno de estado desconocido (un ciclo sin el vencimiento guardado) tiene su fila
  it('los estados al 31/12 suman «Datasets en el registro»: con estado desconocido en alguna de las dos fotos, su fila', async () => {
    const anterior = fotoAMano({ anio: 2025, estados: { total: 84, desconocido: 3 } });
    const actual = fotoAMano();
    const [, alCierre] = comparacionDe(anterior, actual);
    assert.deepEqual(alCierre.filas.at(-1), ['Sin dato del vencimiento', '3', '0', '–3']);
    sumanElTotal(alCierre.filas, 1);
    sumanElTotal(alCierre.filas, 2);
    // Si ninguna de las dos tiene, no va
    const [, sinDesconocidos] = comparacionDe(fotoAMano({ anio: 2025 }), actual);
    assert.ok(!sinDesconocidos.filas.some(f => f[0] === 'Sin dato del vencimiento'), JSON.stringify(sinDesconocidos.filas));
    sumanElTotal(sinDesconocidos.filas, 1);
    sumanElTotal(sinDesconocidos.filas, 2);
    // Con los casos reales, también suman
    const [, reales] = comparacionDe(fotoDeLosCasos(2025), fotoDeLosCasos(2026));
    sumanElTotal(reales.filas, 1);
    sumanElTotal(reales.filas, 2);
    // En el PDF, después de «Sin fecha»
    const todo = unido(lineasPorHoja(await renderInforme({ foto: { ...fotoDeLosCasos(2026), ...actual }, anterior })).flat());
    assert.ok(todo.includes('Sin fecha 0 0 Igual Sin dato del vencimiento 3 0 –3'), todo);
  });

  it('los logros de 2026 por proyecto', async () => {
    const logros = logrosPorProyecto(HITOS);
    // Los proyectos en el orden en que llegan, cada uno con sus hitos por fecha; los del área, sin proyecto, al final. La descripción vacía
    // (o solo con espacios) no va
    assert.deepEqual(logros, [
      {
        proyecto: 'Registro de los datasets',
        hitos: [
          { fecha: '2026-01-26', titulo: 'La doble verificación de los cambios', descripcion: 'Un cambio lo propone una persona y lo aprueba otra.' },
          { fecha: '2026-10-13', titulo: 'Las Notas Digitales a la DGMIT', descripcion: 'Reemplazan a los emails.' }
        ]
      },
      { proyecto: 'Portal de datos abiertos', hitos: [{ fecha: '2026-03-10', titulo: 'Primer conjunto sellado', descripcion: '' }] },
      { proyecto: 'Logros del Área', hitos: [{ fecha: '2026-05-20', titulo: 'Capacitación en datos abiertos', descripcion: 'Con las áreas de Economía.' }] }
    ]);
    assert.deepEqual(logrosPorProyecto([]), []);
    assert.deepEqual(logrosPorProyecto(null), []);

    const todo = lineasPorHoja(await renderInforme({ logros })).flat();
    const desde = todo.indexOf('Logros del año');
    assert.ok(desde !== -1 && todo.includes('Los hitos de 2026 cargados en Proyectos'), todo.join(' | '));
    const logrosEnElPdf = todo.slice(desde);
    // Cada proyecto, y debajo cada hito con su fecha, su título y su descripción, en orden
    const orden = ['Registro de los datasets', '26/01/2026', 'La doble verificación de los cambios', 'Un cambio lo propone una persona y lo aprueba otra.',
      '13/10/2026', 'Las Notas Digitales a la DGMIT', 'Reemplazan a los emails.', 'Portal de datos abiertos', '10/03/2026', 'Primer conjunto sellado',
      'Logros del Área', '20/05/2026', 'Capacitación en datos abiertos', 'Con las áreas de Economía.'];
    const posiciones = orden.map(t => logrosEnElPdf.indexOf(t));
    assert.ok(posiciones.every(p => p !== -1), JSON.stringify(Object.fromEntries(orden.map((t, i) => [t, posiciones[i]]))));
    assert.deepEqual([...posiciones].sort((a, b) => a - b), posiciones);
    // Sin hitos en el año, lo dice
    const sinHitos = lineasPorHoja(await renderInforme()).flat();
    assert.ok(sinHitos.indexOf('Sin hitos registrados en 2026.') > sinHitos.indexOf('Logros del año'), sinHitos.join(' | '));
  });

  it('un proyecto cuyos hitos siguen en otra hoja repite su nombre arriba', async () => {
    const logros = muchosHitos(40);
    const hojas = lineasPorHoja(await renderInforme({ logros }));
    assert.ok(hojas.length >= 5, `${hojas.length} hojas`);
    // Cada hoja después de la primera de los logros empieza (después del encabezado) con el nombre de un proyecto
    const nombres = logros.map(g => g.proyecto);
    const desde = hojas.findIndex(lineas => lineas.includes('Logros del año')) + 1;
    for (const lineas of hojas.slice(desde)) {
      const primera = lineas.find(l => !DEL_ENCABEZADO.includes(l));
      assert.ok(nombres.some(n => n.startsWith(primera)), `la hoja empieza con "${primera}"`);
    }
    // Todos los hitos están, una sola vez
    const todo = hojas.flat();
    for (let i = 1; i <= 40; i++) assert.equal(todo.filter(l => l === `Hito ${i}` || l.startsWith(`Hito ${i} `)).length, 1, `Hito ${i}`);
  });

  // Spec 2026-11-05-metricas-pdf-apaisado, 6: los logros en dos columnas; un nombre o un título nunca quedan solos
  describe('los logros en dos columnas', () => {
    const conHitos = (cantidad, descripcion, proyecto = 'Un proyecto') => [{ proyecto, hitos: Array.from({ length: cantidad }, (_, i) => ({ fecha: '2026-03-10', titulo: `Hito ${i + 1}`, descripcion })) }];
    const larguisima = 'Una descripción de un hito bastante larga, para que ocupe varios renglones de la columna. '.repeat(60);

    it('van en dos columnas, por proyecto, y un proyecto que corta de columna repite su nombre arriba', async () => {
      const logros = conHitos(10, 'Una descripción de un hito bastante larga, para que ocupe varios renglones de la columna. '.repeat(3));
      const { textos } = await diagramacion(() => renderInforme({ logros }));
      const primero = textos.find(t => t.texto === 'Hito 1');
      const ultimo = textos.find(t => t.texto === 'Hito 10');
      assert.equal(primero.hoja, ultimo.hoja);
      assert.ok(ultimo.x0 > primero.x0 + 300, 'en la columna de la derecha');
      const nombres = textos.filter(t => t.texto === 'Un proyecto');
      assert.equal(nombres.length, 2, 'el nombre, arriba de cada columna');
      assert.ok(nombres[1].x0 > nombres[0].x0 + 300);
      assert.equal(nombres[1].y0, nombres[0].y0);
    });

    it('un hito con la descripción en su tope, justo debajo del título, no se sale ni deja el título solo', async () => {
      const logros = conHitos(1, larguisima);
      const armar = () => renderInforme({ logros });
      verificarDiagramacion(await diagramacion(armar));
      const hojas = lineasPorHoja(await armar());
      const deLosLogros = hojas.find(lineas => lineas.includes('Logros del año'));
      assert.ok(deLosLogros.includes('Hito 1'), deLosLogros.slice(0, 12).join(' | '));
      assert.ok(deLosLogros.some(l => l.endsWith('…')), 'la descripción se corta en su tope');
    });

    it('debajo de la comparación: la cabeza de los logros viaja con el primer hito', async () => {
      const logros = conHitos(3, larguisima);
      const armar = () => renderInforme({ anterior: fotoDeLosCasos(2025), logros });
      verificarDiagramacion(await diagramacion(armar));
      const hojas = lineasPorHoja(await armar());
      const deLaCabeza = hojas.find(lineas => lineas.includes('LOGROS DEL AÑO'));
      assert.ok(deLaCabeza.includes('Un proyecto') && deLaCabeza.includes('Hito 1'), deLaCabeza.slice(0, 14).join(' | '));
    });

    it('sin hitos, con la comparación: la cabeza y lo que dice', async () => {
      const hojas = lineasPorHoja(await renderInforme({ anterior: fotoDeLosCasos(2025) })).flat();
      assert.ok(hojas.indexOf('LOGROS DEL AÑO') < hojas.indexOf('Sin hitos registrados en 2026.'));
    });
  });

  const variantes = [
    ['el primer año con foto, sin hitos', () => ({})],
    ['con la foto del año anterior y los logros', () => ({ anterior: fotoDeLosCasos(2025), logros: logrosPorProyecto(HITOS) })],
    ['con 40 hitos en varias hojas, descripciones largas y un proyecto de nombre larguísimo', () => ({ anterior: fotoDeLosCasos(2025), logros: muchosHitos(40) })],
    ['un año sin ningún caso, con la foto del año anterior también vacía', () => ({ foto: fotoDeLosCasos(2026, new Map()), anterior: fotoDeLosCasos(2025, new Map()) })]
  ];
  for (const [titulo, armar] of variantes) {
    it(`nada se pisa: ${titulo}`, async () => {
      const datos = armar();
      verificarDiagramacion(await diagramacion(() => renderInforme(datos)));
      const pdf = await renderInforme(datos);
      assert.ok(todasDelTamano(pdf, HOJA_A4_APAISADA));
      const hojas = lineasPorHoja(pdf);
      hojas.forEach((lineas, k) => assert.ok(lineas.includes(`Informe anual 2026 · Hoja ${k + 1} de ${hojas.length}`), `hoja ${k + 1}`));
      assert.ok(!hojas.flat().some(l => /NaN|null|undefined/.test(l)), hojas.flat().filter(l => /NaN|null|undefined/.test(l)).join(' | '));
    });
  }
});

// =====================================================
// El PDF de Métricas y el Informe anual no cambian (spec 2026-10-25-ciclo-de-vida-del-dato, 3.5): el Ciclo de vida del dato reusa
// piezas de services/reportesMetricasPdf.js (exportadas en su lugar) y esos dos PDF tienen que quedar idénticos. Se compara el
// contenido de cada hoja (contenidoPorHoja, que no mira la fecha de creación del PDF) contra la referencia tomada con el código de
// antes de esa tarea, un hash por hoja
// =====================================================

const hashesPorHoja = (pdf) => contenidoPorHoja(pdf).map((contenido) => createHash('sha256').update(contenido, 'latin1').digest('hex'));

// La referencia: los hashes de cada hoja, tomados con el código anterior al Ciclo de vida del dato. La hoja 3 de los dos Informes
// anuales se volvió a tomar al traer Proyectos (spec 2026-10-25-proyectos): su único cambio en ese PDF es «Los hitos de AAAA cargados
// en Gestión» → «… cargados en Proyectos» (services/reportesInformeAnualPdf.js), comprobado contra el código de antes del merge. La
// hoja 1 de los cinco PDF y la hoja 3 de «con una nota DGMIT» se volvieron a tomar por el nombre nuevo de la etapa de la DGMIT y la
// Dirección Administrativa, «Redacción y entrega de nota» (28/10/2026): sus únicos cambios son las líneas del nombre en la flecha del
// circuito y, en la hoja 3, el rótulo de esa etapa en la cinta, comprobado con el diff de texto hoja por hoja contra el código de antes.
// La hoja 1 de los PDF con días hábiles (todos menos el de «promedio en días corridos») se volvió a tomar por la bajada de los días
// hábiles, «… sin feriados ni días no laborables.» (feriados en todo el sistema, tanda 2; spec 2026-10-27-feriados-en-notas, 6): su
// único cambio es el párrafo de la bajada, que corre una palabra al renglón siguiente, comprobado con el diff de texto hoja por hoja
// La hoja de los resultados de cada PDF (la 1; la 2 en «con una nota DGMIT») se volvió a tomar por la aclaración de la reiteración
// cada dos meses (spec 2026-11-03-reiteracion-bimestral, 6): su único cambio es ese párrafo, debajo de las reiteraciones del RPAD,
// comprobado con el diff de texto hoja por hoja contra el código de antes.
// La hoja 3 de «con una nota DGMIT» se volvió a tomar por la frase de los casos destildados (spec 2026-11-05-metricas-frase-en-los-casos,
// 4, 5 y 9): sus únicos cambios son los textos de esas filas y el párrafo «Debajo de cada fecha…», que ya no va, comprobado con el diff de
// texto hoja por hoja contra el código de antes.
// La hoja 1 de los cinco PDF, y las siguientes de «con una nota DGMIT», se volvieron a tomar por el diseño del circuito (spec
// 2026-11-05-circuito-diseno, 7): cada PDF tiene las mismas palabras que antes, sin el encabezado y el pie de cada hoja, y en «con una
// nota DGMIT» los resultados vuelven a la hoja 1, de 5 hojas a 4, comprobado con el diff de texto contra el código de antes
// Los cinco PDF se volvieron a tomar por el paso a A4 apaisado (spec 2026-11-05-metricas-pdf-apaisado, 4): las palabras son las de antes,
// sin el encabezado y el pie de cada hoja, salvo los encabezados de tabla que se repiten si la tabla corta de hoja.
// Los cinco PDF se volvieron a tomar por las hojas 1 y 2 (spec 2026-11-05-metricas-pdf-apaisado, 5): la solapa con su frase, el Portal justo, la
// letra por escalones y las aclaraciones en «Cómo se cuenta»; las diferencias de palabras son las de la sección 8 de esa spec.
// Los cinco PDF se volvieron a tomar por los días corridos entre paréntesis (spec 2026-11-05-metricas-pdf-apaisado, 5): en los de «Días hábiles», un
// renglón debajo de cada cifra de la hoja 1; las otras palabras, iguales.
// Los cinco PDF se volvieron a tomar por la hoja del contexto y el trabajo (spec 2026-11-05-metricas-pdf-apaisado, 5): el índice y la antigüedad en dos
// columnas y la doble verificación al lado; y en el Informe, el pie del índice del año cerrado.
// Los cinco PDF se volvieron a tomar por las hojas de las áreas (spec 2026-11-05-metricas-pdf-apaisado, 5 y 6): el ranking en dos columnas, con los
// temas y las frecuencias al lado; y el Informe suma Áreas y temas, de lo que guarda la foto.
// Las dos entradas del Informe se volvieron a tomar por su última parte (spec 2026-11-05-metricas-pdf-apaisado, 6): el primer año se llama «Logros del año», con
// la píldora, y los logros van en dos columnas.
// Las tres entradas de Métricas se volvieron a tomar por sacar las cintas del recorrido típico (spec 2026-11-05-metricas-pdf-apaisado, 2):
// una hoja menos en cada una, y por eso cambia el «Hoja k de N» de todas; las palabras son las de antes, sin las de las cintas.
// La hoja 1 de los cinco PDF se volvió a tomar por «de ciclos abiertos» (spec 2026-11-06-metricas-anticipacion-y-corridos, 4): su único cambio es ese
// texto en los pendientes de la DGMIT, que pasa a dos renglones, comprobado con el diff de texto hoja por hoja contra el código de antes.
// Las hojas 1 y 2 de los cinco PDF se volvieron a tomar por los días corridos primero y la frase del aviso (spec 2026-11-06-metricas-anticipacion-y-corridos, 5 y 6): en la hoja 1,
// la combinación, las cifras en corridos con los hábiles debajo, el estadístico de «En el día» y los en curso; en la 2, esa frase, que corre el párrafo. De la 3 en adelante,
// nada, comprobado con el diff de texto hoja por hoja contra el código de antes.
// La hoja 1 de los cinco PDF se volvió a tomar por el cajón «Aviso anticipado» (spec 2026-11-06-metricas-anticipacion-y-corridos, 7): la frase, los rótulos y la línea, sin «Del aviso al vencimiento».
// Con una nota DGMIT, el cajón nuevo baja la letra un escalón y por eso cortan distinto dos textos largos de esa hoja. De la 2 en adelante, nada, comprobado con el diff de texto hoja por hoja.
// 07/11/2026: «Los casos» y el «después», en días corridos y hábiles (spec 2026-11-07-metricas-cajones-y-ciclos, 4): en la hoja 2 de los cinco, el «después» de
// «Actualizados a tiempo», que pasa a dos renglones; en «con una nota DGMIT», además, los textos de los casos destildados (hojas 2 y 3). Lo demás, igual, comprobado con el
// diff de texto hoja por hoja contra el código de antes.
// 07/11/2026: sin selector de días: el Informe y los ayudantes en corridos, la bajada de las dos unidades (spec 2026-11-07-metricas-cajones-y-ciclos, 4): en la hoja 2
// de los cinco, solo el primer párrafo de «Cómo se cuenta» (la oración de los días y el pie del circuito sin «Días corridos»); el paso de los ayudantes y del Informe a la
// vista en días corridos no cambia ninguna palabra, porque sus textos ya traían las dos unidades. Lo demás, igual, comprobado con el diff de texto hoja por hoja.
// 07/11/2026: los cajones con la frase; los pendientes y los en curso, en Cómo se cuenta (spec 2026-11-07-metricas-cajones-y-ciclos, 3 y 6): en la hoja 1 de los cinco,
// «Se cuenta desde … hasta …» en lugar de «desde → hasta», sin los pendientes de carga, los en curso ni «Se cuenta hasta que se registra la actualización.» (en los
// cuatro sin notas DGMIT, «En el día» con el orientativo y la frase en tres renglones bajan la letra de 21 a 19 pt, y el título del vacío corta en otro lugar; con una
// nota DGMIT sigue en 19); en la hoja 2, esas dos líneas al principio de cada gestión en «Cómo se cuenta»; en «con una nota DGMIT», la tabla de los destildados
// empieza en la hoja 3. Lo demás, igual, comprobado con el diff de texto hoja por hoja.
// 24/11/2026: el avisado ya vencido que se pudo avisar a tiempo (spec 2026-11-24-metricas-avisado-ya-vencido): el 33 de los casos pasa a serlo. En la hoja 2
// de los cinco, «Del RPAD a la DGMIT» con un ciclo más (y uno más en «2 o más») y la aclaración de los avisados ya vencidos de la externa con uno más. Lo demás,
// igual, comprobado con el diff de texto hoja por hoja contra el código de antes.
const REFERENCIA_DE_LOS_PDF = {
  'Métricas: los casos, con las métricas manuales': [
    'f99e6911c184b6e8361d499c5a95d8db58e093a68e208091da1cbbd0d7c1fc1c',
    '56e70d1caecb234598d0cc11cbf1539ac4aa7053321ebd030330eb1e9b3f14f9',
    '612f403ef4f31dc6b5cb35a0109d35b7de30c71f9df18d00765a00abc1b11f38',
    'b9cb9b826217b60cfd0fbf4685d68c8096a020667479a4b21786c535de6ea6d2',
    '9ff6936383728f833e6930ac3ef734c3a105da36735f8abf9c405ba2726fc276'
  ],
  'Métricas: con una nota DGMIT, promedio en días corridos y dos destildados': [
    '7548a7a619bef7c3fe4318caba9d67beb548b0decf8bfe477fdb4fb30a05956b',
    '8c294621ab6c72f1c855cf91fe94bd66fc6d945be5ca9c0220f0eb75b9686078',
    '6749834666fc6b594b0fa46e4d119a076fe665c0063f513f0576028a08727b7c',
    'a2828c352766d72bfe151b11aaa58d01d8eb5ead68eb629349ca239876c2e83e',
    'fa769a21cc23404019ed9a01bc1e8c728f3b9efc0fec8fa62fbd5f2b78261c9b'
  ],
  'Métricas: un año cerrado sin foto': [
    'ae6d957c4703f69f8f749a76c77a689ef291b2484e7599780008e00187bc60f2',
    '21f303f0e1a357592062e1236e2b3fbb0a00fb9afd6aad802001013879d39329',
    '59d4d8cb7fa0601437854459069b485a752e702cc0748b7d3337394c86a89196',
    '19e93b141b0412d748623bfe7eba17ca4725aa92057807227a47db9c5b37590f'
  ],
  'Informe anual: el primer año con foto': [
    '060ecf73247e46ab954fa5de4b9487779c5040efbf0172a42589492eddbbcc99',
    'debfe85d6481685a6f35756611c3ef832e5b315faaa1fcfd8e8909f7d264268c',
    'b73f4a0ed416321ee6c08362a75821ce2197a832c8af6337e60e776229e4b549',
    '002734fe914d923764d1f2d1ab7dbe8e1da1eb096c1a467cd356a162ceda9766',
    'c48d9d87a0ce2c0c5c7bd4d7acba86b9d95b65923a564626c34fb2d3abcf6d84'
  ],
  'Informe anual: con el año anterior y los logros': [
    '7729d7e93f7f41f0b807b3fb71294171f4c27d0174bca5e0938b6f3efd926efb',
    '7b23bbe988c2d4a6c47d5e2f7e874cdeed27d32eb266dbd4e20a2f98ad89141e',
    'ca73307db5980615e497748470592880af2e8c978552c401a319f3876bc75441',
    '7d4b57da2f38a103a286eff842910c0d6c39e294a777829e1189a900972e2443',
    '6f90c2ccdb59be72cb82612a3b05334bc12444053e779766b7fdb562697e86b9',
    'c0b3360979c601b88b65ac62a8203345ad631e932b518b826f1994558738eca2'
  ]
};

// =====================================================
// El circuito: la banda de quién actúa y la tarjeta de cada etapa (spec 2026-11-05-circuito-diseno, 7)
// =====================================================

// El color con que se escribió cada texto (PDFKit lo guarda en _fillColor: [color, opacidad])
const conColores = async (armar) => {
  const colores = [];
  const original = DocumentoNota.prototype.text;
  DocumentoNota.prototype.text = function (texto, ...resto) {
    colores.push({ texto: String(texto), color: JSON.stringify(this._fillColor?.[0]) });
    return original.call(this, texto, ...resto);
  };
  try {
    await armar();
  } finally {
    DocumentoNota.prototype.text = original;
  }
  return colores;
};

describe('el circuito: la banda y la etapa (spec 2026-11-05-circuito-diseno)', () => {
  // Las letras del dibujante en cada escalón (LETRAS_DEL_CIRCUITO), que se reconoce por la de la banda: las siglas también salen en la
  // insignia, en letra más chica. Con los casos de las pruebas va el segundo (spec 2026-11-07-metricas-cajones-y-ciclos, 6)
  const LETRAS = [{ banda: 11, nombre: 11, cifra: 21, insignia: 8 }, { banda: 10.4, nombre: 10.2, cifra: 19, insignia: 7.6 }, { banda: 9.8, nombre: 9.4, cifra: 17, insignia: 7 }];
  const letrasDe = (textos) => LETRAS.find(l => textos.some(t => t.texto === 'RPAD' && t.tamano === l.banda && t.fuente.includes('Bold')));
  const BANDA_EXTERNA = ['RPAD', 'DGMIT y DA', 'Área', 'DDPC', 'Portal'];
  const BANDA_INTERNA = ['RPAD', 'DGMIT y DIT', 'DDPC', 'Portal'];
  const NOMBRES_EXTERNA = ['Aviso anticipado', 'Redacción y entrega de nota', 'Respuesta del área', 'Preparación y carga'];
  const NOMBRES_INTERNA = ['Aviso anticipado', 'Producción del relevamiento', 'Preparación y carga'];
  const SIGLAS = new Set([...BANDA_EXTERNA, ...BANDA_INTERNA]);

  // Lo de cada gestión en la hoja: la banda, de izquierda a derecha, y lo que hay entre esa banda y la siguiente. `base` se mide desde
  // abajo: «más abajo en la hoja» es una base menor
  const gestiones = (textos) => {
    const bandas = textos.filter(t => t.tamano === letrasDe(textos).banda && t.fuente.includes('Bold') && SIGLAS.has(t.texto));
    const externa = bandas.slice(0, BANDA_EXTERNA.length);
    const interna = bandas.slice(BANDA_EXTERNA.length);
    const entre = (arriba, abajo) => textos.filter(t => t.base < arriba && t.base > abajo);
    return {
      externa: { banda: externa, debajo: entre(externa[0].base, interna[0].base) },
      interna: { banda: interna, debajo: entre(interna[0].base, 0) }
    };
  };

  const controlarLaHoja = (textos, letra) => {
    const L = letrasDe(textos);
    assert.equal(L.cifra, letra, 'el escalón');
    const { externa, interna } = gestiones(textos);
    assert.deepEqual(externa.banda.map(t => t.texto), BANDA_EXTERNA);
    assert.deepEqual(interna.banda.map(t => t.texto), BANDA_INTERNA);
    for (const [g, nombres] of [[externa, NOMBRES_EXTERNA], [interna, NOMBRES_INTERNA]]) {
      assert.equal(new Set(g.banda.map(t => t.base)).size, 1, 'la banda, a una misma altura');
      for (let i = 1; i < g.banda.length; i++) assert.ok(g.banda[i].x > g.banda[i - 1].x, 'la banda, de izquierda a derecha');
      const etapas = nombres.map((nombre, i) => {
        const t = g.debajo.find(l => l.texto === nombre && l.tamano === L.nombre);
        assert.ok(t, `falta la etapa "${nombre}"`);
        assert.ok(Math.abs(t.x - g.banda[i].x) < 12, `"${nombre}" va debajo de "${g.banda[i].texto}"`);
        return t;
      });
      assert.equal(new Set(etapas.map(t => t.base)).size, 1, 'los nombres de las etapas, a una misma altura');
      const cifras = g.debajo.filter(t => t.tamano === L.cifra);
      assert.ok(cifras.length > 0);
      assert.equal(new Set(cifras.map(t => t.base)).size, 1, 'las cifras, a una misma altura');
      assert.ok(cifras[0].base < etapas[0].base, 'el nombre, arriba de la cifra');
      // Debajo del Portal no hay tarjeta: nada en su columna hasta el pie de las tarjetas, aparte de lo que dice su banda
      const portal = g.banda.at(-1);
      const pie = g.debajo.find(t => t.texto === 'DDPC' && t.tamano === L.insignia).base;
      assert.deepEqual(g.debajo.filter(t => t.x >= portal.x - 1 && t.base < portal.base - 15 && t.base >= pie).map(t => t.texto), []);
    }
  };

  it('en el PDF de Métricas: la banda arriba y, debajo de cada sigla, su etapa', async () => {
    for (const [letra, armar] of [[19, metricasDeLosCasos], ...POR_ESCALON]) {
      const [primera] = textosPorHoja(await renderMetricas(armar()));
      controlarLaHoja(primera, letra);
    }
  });

  it('el Informe anual imprime la misma banda y las mismas etapas', async () => {
    const [primera] = textosPorHoja(await renderInforme());
    controlarLaHoja(primera, 19);
    const conNotas = POR_ESCALON[0][1]();
    const [conLaMasGrande] = textosPorHoja(await renderInforme({ foto: { ...fotoDeLosCasos(2026), circuito_en_corridos: conNotas.circuito_en_corridos, circuito_en_habiles: conNotas.circuito_en_habiles } }));
    controlarLaHoja(conLaMasGrande, 21);
  });

  it('un tramo que no llega no tira: la banda sigue y su tarjeta queda vacía', async () => {
    for (const [como, quitar] of [
      ['no está en la lista', (tramos) => tramos.filter(t => t.clave !== 'respuesta')],
      ['llega null', (tramos) => tramos.map(t => (t.clave === 'respuesta' ? null : t))]
    ]) {
      const datos = metricasDeLosCasos();
      datos.circuito_en_corridos.externa = quitar(datos.circuito_en_corridos.externa);
      const [primera] = textosPorHoja(await renderMetricas(datos));
      const { externa } = gestiones(primera);
      assert.deepEqual(externa.banda.map(t => t.texto), BANDA_EXTERNA, como);
      assert.ok(primera.some(t => t.texto === 'Prepara los datos'), `${como}: la banda del Área sigue`);
      assert.ok(!primera.some(t => t.texto === 'Respuesta del área'), como);
      assert.ok(primera.some(t => t.texto === 'Preparación y carga'), `${como}: las otras etapas siguen`);
    }
  });

  // Lo más largo de cada campo: los textos de vistaDe con tres cifras
  const conLoMasLargo = () => {
    const datos = metricasDeLosCasos({ estadistico: 'promedio', dias: 'corridos' });
    const cifra = { valor: 144, texto: '144', unidad: 'días corridos', debajo: 'promedio de 100 ciclos', ciclos: 100, ciclos_texto: '100 ciclos', en_el_dia: false, orientativo: true };
    const enCurso = { n: 100, valor: 155, texto: '100 sin datos registrados todavía, hace menos de 1 día corrido (promedio)' };
    const tramoDe = (gestion, clave) => datos.vista.circuito[gestion].find(t => t.clave === clave);
    Object.assign(tramoDe('externa', 'aviso'), { cifra, anticipacion_texto: 'días corridos de anticipación' });
    Object.assign(tramoDe('interna', 'aviso'), { cifra, anticipacion_texto: 'días corridos de anticipación' });
    Object.assign(tramoDe('externa', 'tramite'), {
      cifra: null, pendientes_texto: null,
      vacio: { titulo: 'Todavía no hay notas DGMIT cargadas', texto: 'Se empieza a contar cuando haya notas DGMIT cargadas' }
    });
    Object.assign(tramoDe('externa', 'respuesta'), { cifra, vacio: null, en_curso: enCurso });
    Object.assign(tramoDe('externa', 'carga'), { cifra: { ...cifra, texto: 'En el día', unidad: '', valor: 0, en_el_dia: true, debajo: 'promedio en días corridos' } });
    Object.assign(tramoDe('interna', 'produccion'), { cifra, vacio: null, en_curso: enCurso });
    return conLosParentesis(datos);
  };

  // Lo mismo, con la etapa de la DGMIT con cifra y los pendientes de carga
  const conLosPendientes = () => {
    const datos = conLoMasLargo();
    const cifra = datos.vista.circuito.externa.find(t => t.clave === 'aviso').cifra;
    Object.assign(datos.vista.circuito.externa.find(t => t.clave === 'tramite'), { cifra, vacio: null, pendientes_texto: '100 notas pendientes de carga de ciclos abiertos' });
    return conLosParentesis(datos);
  };

  // Lo más largo, con cifras largas en la vista que va abajo: las tarjetas más altas. Los en curso dicen los dos
  const conLaVistaDeAbajo = (cifraDeAbajo) => {
    const datos = conLosPendientes();
    datos.dias = 'habiles';
    const enHabiles = (tramos) => tramos.map(t => ({
      ...t, cifra: t.cifra ? { ...t.cifra, ...cifraDeAbajo } : null, en_curso: t.en_curso ? { ...t.en_curso, valor: 144 } : null
    }));
    datos.circuito_en_habiles = { externa: enHabiles(datos.circuito_en_corridos.externa), interna: enHabiles(datos.circuito_en_corridos.interna) };
    return conLosParentesis(datos);
  };
  const enHabilesConParentesis = () => conLaVistaDeAbajo({ texto: '1234', unidad: 'días hábiles', en_el_dia: false });
  const enHabilesEnElDia = () => conLaVistaDeAbajo({ texto: 'En el día', unidad: '', en_el_dia: true });

  it('con lo más largo de cada campo: ninguna línea se corta y nada se pisa ni se sale', async () => {
    for (const [armar, textos] of [
      [conLoMasLargo, ['Todavía no hay notas', 'promedio de 100 ciclos']],
      [conLosPendientes, ['promedio de 100 ciclos']],
      [enHabilesConParentesis, ['(1234 días hábiles)']],
      [enHabilesEnElDia, ['(En el día, en días hábiles)']]
    ]) {
      const datos = armar();
      const [primera] = lineasPorHoja(await renderMetricas(datos));
      assert.deepEqual(primera.filter(l => l.endsWith('…')), []);
      for (const t of textos) assert.ok(primera.some(l => l.includes(t)), `falta "${t}"`);
      // La frase de cada tarjeta, entera (el aviso con su línea no la lleva); los pendientes y los en curso van en «Cómo se cuenta»
      const texto = primera.join(' ');
      for (const g of ['externa', 'interna']) {
        for (const t of datos.circuito_en_corridos[g].filter(t => !(t.cifra && t.anticipacion_texto))) assert.ok(texto.includes(t.como_se_cuenta), `${g} ${t.clave}`);
      }
      assert.doesNotMatch(texto, /pendientes de carga|sin datos registrados/);
      assert.ok(primera.includes('GESTIÓN INTERNA'), 'las dos gestiones juntas');
      verificarDiagramacion(await diagramacion(() => renderMetricas(datos)));
    }
  });

  it('las bandas y las tarjetas no salen de los márgenes (el test de diagramación no ve los contornos)', async () => {
    const [primera] = contenidoPorHoja(await renderMetricas(conLoMasLargo()));
    const xs = [...primera.matchAll(/(-?[\d.]+) -?[\d.]+ [ml]\n/g)].map(m => Number(m[1]));
    assert.ok(xs.length > 0);
    const MM = 72 / 25.4;
    for (const x of xs) assert.ok(x >= 15 * MM - 0.01 && x <= 282 * MM + 0.01, `x = ${x}`);
  });

  it('las insignias siguen diciendo quién está a cargo, en letra más chica que la banda', async () => {
    for (const armar of [metricasDeLosCasos, ...POR_ESCALON.map(([, armar]) => armar)]) {
      const [primera] = textosPorHoja(await renderMetricas(armar()));
      const L = letrasDe(primera);
      assert.ok(L.insignia < L.banda);
      for (const quien of ['DDPC', 'DGMIT y DA', 'Área', 'DGMIT y DIT']) {
        assert.ok(primera.some(t => t.texto === quien && t.tamano === L.insignia), `falta la insignia "${quien}"`);
      }
    }
  });

  // Spec 2026-11-06-metricas-anticipacion-y-corridos, 7. Los números a mano son inventados
  describe('el cajón «Aviso anticipado»', () => {
    const delTramo = (circuito, gestion, clave) => circuito[gestion].find(t => t.clave === clave);
    const ORIENTATIVO = 'con tan pocos casos, es orientativo';
    // Lo que se escribe en el cajón de cada gestión, en orden: de su nombre a su insignia
    const bloques = (lineas) => {
      const externa = lineas.indexOf('Aviso anticipado');
      const interna = lineas.indexOf('Aviso anticipado', externa + 1);
      const de = (i) => lineas.slice(i + 1, lineas.indexOf('DDPC', i));
      return { externa: de(externa), interna: de(interna) };
    };
    // Lo mismo en el Informe anual: el circuito, como lo guarda la foto
    const comoFoto = (datos) => {
      const foto = fotoDeLosCasos(2026);
      return {
        ...foto, vista: { ...foto.vista, circuito: datos.vista.circuito },
        circuito_en_corridos: datos.circuito_en_corridos, circuito_en_habiles: datos.circuito_en_habiles
      };
    };
    // La línea de cada cajón, en su hoja: un moveTo y un lineTo con su stroke. Los contornos llevan más tramos
    const lineasDelCajon = (contenido) => [...contenido.matchAll(/(-?[\d.]+) (-?[\d.]+) m\n(-?[\d.]+) -?[\d.]+ l\n\/DeviceRGB CS\n([\d. ]+) SCN\nS\n/g)]
      .map(([, x0, y, x1, color]) => ({ x0: Number(x0), y: Number(y), x1: Number(x1), color }));
    // Los rect de una hoja ({ x, y })
    const rectsDe = (contenido) => [...contenido.matchAll(/(-?[\d.]+) (-?[\d.]+) -?[\d.]+ -?[\d.]+ re\n/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) }));
    // Los círculos que se dibujan. circle es de PDFKit: se tapa en DocumentoNota y después se quita, como en pdf-diagramacion.js
    const circulosDe = async (armar) => {
      const circulos = [];
      const { circle } = DocumentoNota.prototype;
      DocumentoNota.prototype.circle = function (x, y, r) {
        circulos.push({ x, y, r });
        return circle.call(this, x, y, r);
      };
      try {
        await armar();
      } finally {
        delete DocumentoNota.prototype.circle;
      }
      return circulos;
    };
    // Con los mismos cambios en el aviso de las dos gestiones y de las dos vistas (`habiles`, si en días hábiles cambia otra cosa)
    // (con el paréntesis que arma el servidor de las dos cifras)
    const conElAviso = (cambios, habiles = cambios) => {
      const datos = metricasDeLosCasos();
      for (const gestion of ['externa', 'interna']) {
        Object.assign(delTramo(datos.circuito_en_corridos, gestion, 'aviso'), cambios);
        Object.assign(delTramo(datos.circuito_en_habiles, gestion, 'aviso'), habiles);
      }
      return conLosParentesis(datos);
    };

    it('el cajón: número, «de anticipación», hábiles, rótulos y estadístico', async () => {
      for (const [foto, generar] of [[false, renderMetricas], [true, (datos) => renderInforme({ foto: datos })]]) {
        const datos = foto ? fotoDeLosCasos(2026) : metricasDeLosCasos();
        const [primera] = lineasPorHoja(await generar(datos));
        const deCadaUna = bloques(primera);
        for (const gestion of ['externa', 'interna']) {
          const { cifra } = delTramo(datos.circuito_en_corridos, gestion, 'aviso');
          const deHabiles = delTramo(datos.circuito_en_habiles, gestion, 'aviso').cifra;
          assert.equal(cifra.unidad, 'días corridos');
          assert.deepEqual(deCadaUna[gestion], [
            cifra.texto, 'días corridos de anticipación', textoDeHabiles(cifra, deHabiles), 'aviso', 'vencimiento', cifra.debajo, ...(cifra.orientativo ? [ORIENTATIVO] : [])
          ], `${gestion}, ${foto ? 'con foto' : 'en vivo'}`);
          assert.ok(!deCadaUna[gestion].includes('días corridos') && !deCadaUna[gestion].includes('Del aviso al vencimiento'));
        }
      }
    });

    it('el número tiene la letra de los otros cajones y queda a su altura', async () => {
      const despuesDe = (textos, nombre, vez) => textos[textos.flatMap((t, i) => (t.texto === nombre ? [i] : []))[vez] + 1];
      const igual = (textos, vez, vecino) => {
        const numero = despuesDe(textos, 'Aviso anticipado', vez);
        const otra = despuesDe(textos, vecino, 0);
        assert.deepEqual([numero.tamano, numero.base, numero.fuente], [otra.tamano, otra.base, otra.fuente], `${numero.texto} y ${otra.texto}`);
        // Solo, sin la unidad al lado: la frase va debajo, desde el mismo borde
        const frase = textos[textos.indexOf(numero) + 1];
        assert.ok(frase.base < numero.base && frase.x === numero.x, `${frase.texto}: ${frase.x}, ${numero.x}`);
      };
      const [conNota] = textosPorHoja(await renderMetricas(metricasDeLosCasos({ mapa: conNotaDgmit() })));
      igual(conNota, 0, 'Redacción y entrega de nota');
      // Con lo más largo, la letra baja y sigue siendo la misma
      for (const armar of [conLosPendientes, enHabilesConParentesis]) {
        const [primera] = textosPorHoja(await renderMetricas(armar()));
        igual(primera, 0, 'Redacción y entrega de nota');
        igual(primera, 1, 'Producción del relevamiento');
      }
    });

    it('la cifra, la frase y los hábiles van pegados, y el aire queda antes de la línea', async () => {
      const datos = metricasDeLosCasos();
      const { textos } = await diagramacion(() => renderMetricas(datos));
      const [{ y }] = lineasDelCajon(contenidoPorHoja(await renderMetricas(datos))[0]);
      const i = textos.findIndex(t => t.texto === 'Aviso anticipado');
      const [numero, frase, habiles] = textos.slice(i + 1, i + 4);
      assert.equal(frase.texto, 'días corridos de anticipación');
      const aire = y - habiles.y1;
      assert.ok(frase.y0 - numero.y1 < aire && habiles.y0 - frase.y1 < aire, `${frase.y0 - numero.y1}, ${habiles.y0 - frase.y1} y ${aire}`);
      // La frase arranca sin el aire que la cifra deja debajo (si no, quedaría a más de 5 puntos) y los hábiles van justo después de ella
      assert.ok(frase.y0 - numero.y1 < 2 && habiles.y0 - frase.y1 < 3, `${frase.y0 - numero.y1} y ${habiles.y0 - frase.y1}`);
    });

    it('un renglón en blanco entre los rótulos y el estadístico, con el mismo alto del cuerpo', async () => {
      // Cada escalón (POR_ESCALON): la letra de la cifra, la del estadístico y el alto de los dos paneles. En los dos primeros, el interno lo da el cajón
      const DEBAJO = { 21: 8.6, 19: 8.3, 17: 7.7 };
      const PANELES = { 21: [168.31, 168.31], 19: [164.43, 172.55], 17: [178.19, 165.16] };
      for (const [armar, letraDeLaCifra, letraDebajo, paneles] of POR_ESCALON.map(([letra, armar]) => [armar, letra, DEBAJO[letra], PANELES[letra]])) {
        const datos = armar();
        const [primera] = textosPorHoja(await renderMetricas(datos));
        assert.equal(primera[primera.findIndex(t => t.texto === 'Aviso anticipado') + 1].tamano, letraDeLaCifra);
        const rotulos = primera.flatMap((t, i) => (t.texto === 'aviso' ? [i] : []));
        assert.equal(rotulos.length, 2);
        for (const i of rotulos) {
          const [aviso, estadistico] = [primera[i], primera[i + 2]];
          assert.equal(estadistico.tamano, letraDebajo, estadistico.texto);
          // `base` se mide desde abajo
          assert.ok(aviso.base - estadistico.base >= letraDebajo + 3, `letra ${letraDeLaCifra}: ${aviso.base - estadistico.base}`);
        }
        const { bloques } = await diagramacion(() => renderMetricas(datos));
        const altos = bloques.filter(b => b.hoja === 0 && b.x1 - b.x0 > CONTENIDO_APAISADO - 2).map(b => b.y1 - b.y0);
        assert.equal(altos.length, 2);
        altos.forEach((alto, k) => assert.ok(Math.abs(alto - paneles[k]) < 0.01, `letra ${letraDeLaCifra}: ${altos}`));
      }
    });

    it('la línea y los rótulos no se salen del cajón', async () => {
      for (const armar of [metricasDeLosCasos, conLosPendientes]) {
        const datos = armar();
        const d = await diagramacion(() => renderMetricas(datos));
        verificarDiagramacion(d);
        const contenido = contenidoPorHoja(await renderMetricas(datos))[0];
        const circulos = await circulosDe(() => renderMetricas(datos));
        const de = (t) => d.textos.filter(c => c.hoja === 0 && c.texto === t);
        const lineas = lineasDelCajon(contenido);
        assert.equal(lineas.length, 2);
        ['Redacción y entrega de nota', 'Producción del relevamiento'].forEach((vecina, g) => {
          const nombre = de('Aviso anticipado')[g];
          const [aviso, vencimiento] = [de('aviso')[g], de('vencimiento')[g]];
          // Donde termina el texto de la etapa: la columna, menos lo que queda entre dos tarjetas (3) y el aire de la tarjeta (4 a cada lado)
          const fin = de(vecina)[0].x0 - 3 - 2 * 4;
          assert.ok(Math.abs(aviso.x0 - nombre.x0) < 0.01, `aviso: ${aviso.x0}, ${nombre.x0}`);
          assert.ok(Math.abs(vencimiento.x1 - fin) < 0.01, `vencimiento: ${vencimiento.x1}, ${fin}`);
          assert.equal(aviso.y0, vencimiento.y0);
          // Empieza en un punto lleno y termina en un aro chico, adentro del texto y arriba de los rótulos
          const linea = lineas[g];
          const puntas = circulos.filter(c => Math.abs(c.y - linea.y) < 0.01);
          assert.equal(puntas.length, 2);
          const [punto, aro] = puntas;
          assert.ok(Math.abs(punto.x - linea.x0) < 0.01 && Math.abs(aro.x - linea.x1) < 0.01, JSON.stringify({ linea, puntas }));
          assert.ok(Math.abs(punto.x - punto.r - nombre.x0) < 0.01, `punto: ${punto.x}`);
          assert.ok(aro.x + aro.r + 1.4 / 2 <= fin + 0.01, `aro: ${aro.x}, ${fin}`);
          assert.ok(linea.y + aro.r < aviso.y0, `${linea.y}, ${aviso.y0}`);
          // Ninguna línea fina ni un rect adentro del cajón
          const adentro = (x, y) => x >= nombre.x0 && x <= fin && y >= nombre.y0 && y <= aviso.y1;
          assert.deepEqual(d.lineas.filter(l => l.hoja === 0 && adentro(l.x0, l.y0)), []);
          assert.deepEqual(rectsDe(contenido).filter(r => adentro(r.x, r.y)), []);
        });
        // La línea va en la tinta de la tarjeta
        assert.ok(lineas.every(l => `${l.color} scn` === relleno('#1F2933')), JSON.stringify(lineas));
      }
    });

    it('los rótulos y la frase, con su letra y su color', async () => {
      // Con la letra más grande (POR_ESCALON)
      const [primera] = textosPorHoja(await renderMetricas(POR_ESCALON[0][1]()));
      const de = (t) => primera.find(l => l.texto === t);
      assert.deepEqual([de('días corridos de anticipación').tamano, de('días corridos de anticipación').fuente], [9.2, 'Helvetica-Bold']);
      for (const t of ['aviso', 'vencimiento']) assert.deepEqual([de(t).tamano, de(t).fuente], [7.8, 'Helvetica'], t);
      const colores = await conColores(() => renderMetricas(POR_ESCALON[0][1]()));
      const colorDe = (t) => colores.find(c => c.texto === t)?.color;
      for (const t of ['días corridos de anticipación', 'aviso', 'vencimiento']) assert.equal(colorDe(t), JSON.stringify('#52606D'), t);
    });

    // Sin la línea, el cajón lleva la frase (spec 2026-11-07-metricas-cajones-y-ciclos, 3), en uno o más renglones: se compara el texto junto
    it('sin anticipacion_texto, el cajón de siempre, con la frase', async () => {
      const FRASE = COMO_SE_CUENTA.aviso;
      const enElDia = { valor: 0, texto: 'En el día', unidad: '', debajo: 'mediana en días corridos', ciclos: 9, ciclos_texto: '9 ciclos', en_el_dia: true, orientativo: false };
      const casos = [
        ['con «En el día»', { cifra: enElDia, vacio: null, anticipacion_texto: null, habiles_texto: '' }, ['En el día', 'mediana en días corridos', FRASE, '9 ciclos']],
        ['sin cifra', { cifra: null, vacio: { titulo: 'Sin casos en 2026', texto: '' }, anticipacion_texto: null, habiles_texto: '' }, ['Sin casos en 2026', FRASE]],
        ['con la frase y sin cifra', { cifra: null, vacio: { titulo: 'Sin casos en 2026', texto: '' }, anticipacion_texto: 'días corridos de anticipación', habiles_texto: '' },
          ['Sin casos en 2026', FRASE]]
      ];
      for (const [como, cambios, esperado] of casos) {
        const pdf = await renderMetricas(conElAviso(cambios));
        const deCadaUna = bloques(lineasPorHoja(pdf)[0]);
        assert.equal(deCadaUna.externa.join(' '), esperado.join(' '), como);
        assert.equal(deCadaUna.interna.join(' '), esperado.join(' '), como);
        assert.deepEqual(lineasDelCajon(contenidoPorHoja(pdf)[0]), [], `${como}: sin línea`);
      }
      // Una cifra sin su número no tira
      const sinNumero = conElAviso({ cifra: { valor: 3, unidad: 'días corridos', debajo: 'mediana de 9 ciclos', en_el_dia: false, orientativo: false }, anticipacion_texto: 'días corridos de anticipación' });
      assert.deepEqual(lineasDelCajon(contenidoPorHoja(await renderMetricas(sinNumero))[0]), []);
      // Una foto sacada antes de que existiera la clave: el cajón de siempre, con la frase
      const sinLaClave = metricasDeLosCasos();
      for (const circuito of [sinLaClave.circuito_en_corridos, sinLaClave.circuito_en_habiles]) delete delTramo(circuito, 'externa', 'aviso').anticipacion_texto;
      const pdf = await renderMetricas(sinLaClave);
      const tramo = delTramo(sinLaClave.circuito_en_corridos, 'externa', 'aviso');
      assert.equal(tramo.habiles_texto, textoDeHabiles(tramo.cifra, delTramo(sinLaClave.circuito_en_habiles, 'externa', 'aviso').cifra));
      assert.equal(bloques(lineasPorHoja(pdf)[0]).externa.join(' '), [tramo.cifra.texto, tramo.cifra.unidad, tramo.habiles_texto, tramo.cifra.debajo, FRASE].join(' '));
      assert.equal(lineasDelCajon(contenidoPorHoja(pdf)[0]).length, 1, 'la interna la sigue teniendo');
      // Y antes de la frase (Review Focus 5): «desde → hasta»
      for (const circuito of [sinLaClave.circuito_en_corridos, sinLaClave.circuito_en_habiles]) delete delTramo(circuito, 'externa', 'aviso').como_se_cuenta;
      assert.equal(bloques(lineasPorHoja(await renderMetricas(sinLaClave))[0]).externa.at(-1), 'Del aviso al vencimiento');
    });

    it('un aviso de 1 día lo dice en singular', async () => {
      const unDia = { valor: 1, texto: '1', debajo: 'mediana de 9 ciclos', ciclos: 9, ciclos_texto: '9 ciclos', en_el_dia: false, orientativo: false };
      const pdf = await renderMetricas(conElAviso(
        { cifra: { ...unDia, unidad: 'día corrido' }, anticipacion_texto: 'día corrido de anticipación' },
        { cifra: { ...unDia, unidad: 'día hábil' }, anticipacion_texto: 'día hábil de anticipación' }
      ));
      const deCadaUna = bloques(lineasPorHoja(pdf)[0]);
      for (const bloque of [deCadaUna.externa, deCadaUna.interna]) {
        assert.deepEqual(bloque, ['1', 'día corrido de anticipación', '(1 día hábil)', 'aviso', 'vencimiento', 'mediana de 9 ciclos']);
      }
    });

    it('con lo más largo: las dos gestiones juntas en la hoja 1', async () => {
      const generadores = [['en vivo', renderMetricas], ['con foto', (datos) => renderInforme({ foto: comoFoto(datos) })]];
      for (const armar of [conLoMasLargo, conLosPendientes, enHabilesConParentesis, enHabilesEnElDia]) {
        for (const [donde, generar] of generadores) {
          const datos = armar();
          const [primera] = lineasPorHoja(await generar(datos));
          assert.ok(primera.includes('GESTIÓN INTERNA'), `${donde}: las dos gestiones juntas`);
          assert.deepEqual(primera.filter(l => l.endsWith('…')), [], donde);
          const deCadaUna = bloques(primera);
          for (const bloque of [deCadaUna.externa, deCadaUna.interna]) {
            for (const t of ['144', 'días corridos de anticipación', 'aviso', 'vencimiento', 'promedio de 100 ciclos', ORIENTATIVO]) assert.ok(bloque.includes(t), `${donde}: falta "${t}" en ${bloque.join(' | ')}`);
          }
          verificarDiagramacion(await diagramacion(() => generar(datos)));
        }
      }
    });
  });
});

describe('el PDF de Métricas y el Informe anual no cambian', () => {
  const pdfs = [
    ['Métricas: los casos, con las métricas manuales', () => renderMetricas(metricasDeLosCasos({ manuales: MANUALES }))],
    ['Métricas: con una nota DGMIT, promedio en días corridos y dos destildados',
      () => renderMetricas(metricasDeLosCasos({ mapa: conNotaDgmit(), estadistico: 'promedio', dias: 'corridos', sin: [11, 10] }))],
    ['Métricas: un año cerrado sin foto', () => renderMetricas(anioCerrado(false))],
    ['Informe anual: el primer año con foto', () => renderInforme()],
    ['Informe anual: con el año anterior y los logros', () => renderInforme({ anterior: fotoDeLosCasos(2025), logros: logrosPorProyecto(HITOS) })]
  ];

  it('el PDF de Métricas y el Informe anual no cambian', async () => {
    const hashes = {};
    for (const [nombre, armar] of pdfs) hashes[nombre] = hashesPorHoja(await armar());
    assert.deepEqual(hashes, REFERENCIA_DE_LOS_PDF, JSON.stringify(hashes, null, 2));
  });
});

// =====================================================
// Ciclo de vida del dato (spec 2026-10-25-ciclo-de-vida-del-dato, 2): dos hojas A4, la gestión externa y la interna, con un bloque
// por etapa (el circuito de arriba, el tramo, la descripción, las cifras y los renglones de notas)
// =====================================================

const GENERADO_CICLO = { momento: '2026-10-24 15:24:10', por: 'Usuario Ejemplo' };
const renderCiclo = (datos, hoy = HOY_DE_LAS_METRICAS) => renderCicloDeVida(datos, { hoy, generado: GENERADO_CICLO });

// Los datos del reporte como los arma cicloDeVidaDe en vivo (controllers/metricasController.js), sin base: las etapas de los casos
// reales (tests/metricas-casos.js), con el año anterior de `anteriores` (otro etapasDe, o null: «Año anterior: no hay»)
const cicloDeLosCasos = ({ anio = 2026, al = HOY_DE_LAS_METRICAS, mapa = mapaDeLosCasos(), anteriores = null, ...resto } = {}) => ({
  anio, al, en_vivo: true, aviso_foto: null,
  etapas: conAnterior(etapasDe(casosDe(mapa, { hoy: al }), { anio, al }), anteriores), ...resto
});

// Un título de dataset de 250 caracteres (Foco 1)
const TITULO_DE_250 = 'Relevamiento de los espacios reservados para el estacionamiento de motos y bicicletas en la vía pública '.repeat(3).slice(0, 250);
// Dos renglones de notas, de los más largos que arma etapasDe (Foco 5): el en curso y la aclaración de los avisados ya vencidos (que
// ocupa dos renglones); y el orientativo, para el bloque con tres
const DOS_NOTAS = [
  { tipo: 'en_curso', texto: 'En curso: 123 sin datos registrados todavía, hace 987 días corridos (654 hábiles, mediana)' },
  { tipo: 'aclaracion', texto: '1234 ciclos se avisaron cuando ya estaban vencidos: no cuentan en esta etapa, y sus etapas siguientes se cuentan desde ese primer aviso.' }
];
const ORIENTATIVO = { tipo: 'orientativo', texto: 'Con tan pocos casos, es orientativo.' };
// Un extremo como lo arma etapasDe (extremoDe en services/metricasReglas.js)
const extremoAMano = (rotulo, habiles, corridos, titulo, mas) => {
  const masTexto = mas > 0 ? ` y ${mas} más` : '';
  return {
    rotulo, habiles, corridos, dataset_id: 1, titulo, mas, numero: String(corridos), unidad: unidadDe(corridos, 'corridos'),
    habiles_texto: `${habiles} ${unidadDe(habiles, 'habiles')}`, dataset_texto: `${titulo}${masTexto}`, mas_texto: masTexto
  };
};
// Una etapa de etapasDe con cifras grandes: lo de la etapa (clave, nombre, nodos…) queda
const etapaLlena = (etapa, { notas = DOS_NOTAS, titulo = TITULO_DE_250 } = {}) => {
  const aviso = etapa.clave === 'aviso';
  return {
    ...etapa, n: 1234, habiles: { mediana: 1234, promedio: 1235 }, corridos: { mediana: 1789, promedio: 1790 },
    largo: extremoAMano(aviso ? 'Con más anticipación' : 'El caso más largo', 7654, 9876, titulo, 14),
    corto: extremoAMano(aviso ? 'Con menos anticipación' : 'El caso más corto', 1, 1, titulo, 1233),
    vacio: null,
    textos: {
      indice: '1789', mediana: { numero: '1789', unidad: 'días corridos', habiles: '1234 días hábiles' },
      promedio: { numero: '1790', unidad: 'días corridos', habiles: '(1235 días hábiles)' }, ciclos: 'de 1234 ciclos', notas,
      anterior: 'Año anterior: mediana de 1789 días corridos'
    }
  };
};
// Las siete etapas llenas, con la aclaración de la hoja externa (Foco 5)
const cicloLleno = (opciones) => {
  const datos = cicloDeLosCasos();
  return {
    ...datos,
    etapas: {
      ...datos.etapas,
      externa: datos.etapas.externa.map(e => etapaLlena(e, opciones)), interna: datos.etapas.interna.map(e => etapaLlena(e, opciones)),
      aclaracion_de_la_hoja: { externa: '1234 ciclos son de datasets que no requieren nota DGMIT: cuentan solo en el aviso anticipado y en la carga.', interna: '' }
    }
  };
};
// Todas vacías: ningún caso
const cicloVacio = () => cicloDeLosCasos({ mapa: new Map() });

// La hoja más apretada (Foco 3 del plan): un año cerrado sin foto, al 31/12, con uno de los dos avisos de la foto que da el servidor
// (opcionesDeMetricas, antes del día de la foto y en el reintento), la aclaración de la hoja y las notas que da un año real, hasta tres
// renglones por bloque: en el aviso, el orientativo y la aclaración de dos renglones de los avisados ya vencidos; en la redacción, el
// orientativo y los pendientes; en la respuesta, el orientativo, el en curso y la aclaración de la fuente pública
const avisoDeLaFoto = (hoy) => opcionesDeMetricas({ anio: 2026 }, { hoy, aniosConFoto: [] }).aviso_foto;
const AVISO_ANTES_DE_LA_FOTO = avisoDeLaFoto('2027-01-05');
const AVISO_DE_REINTENTO = avisoDeLaFoto('2027-01-12');
const NOTAS_DE_UN_ANIO_REAL = (() => {
  const yaVencidos = { tipo: 'aclaracion', texto: '16 ciclos se avisaron cuando ya estaban vencidos: no cuentan en esta etapa, y sus etapas siguientes se cuentan desde ese primer aviso.' };
  const enCurso = { tipo: 'en_curso', texto: 'En curso: 12 sin datos registrados todavía, hace 210 días corridos (142 hábiles, mediana)' };
  const fuentePublica = { tipo: 'aclaracion', texto: '11 ciclos se resolvieron con datos de una fuente pública: no cuentan en esta etapa.' };
  const pendientes = { tipo: 'pendientes', texto: '13 notas pendientes de carga de ciclos abiertos' };
  return {
    externa: { aviso: [ORIENTATIVO, yaVencidos], tramite: [ORIENTATIVO, pendientes], respuesta: [ORIENTATIVO, enCurso, fuentePublica], carga: [ORIENTATIVO] },
    interna: { aviso: [ORIENTATIVO, yaVencidos], produccion: [ORIENTATIVO, enCurso], carga: [ORIENTATIVO] }
  };
})();
const cicloApretado = (resto) => {
  const datos = cicloDeLosCasos({ al: '2026-12-31', ...resto });
  const titulo = 'Cantidad de habilitaciones comerciales otorgadas por rubro y por barrio de la ciudad';
  const conNotas = (gestion) => (e) => etapaLlena(e, { notas: NOTAS_DE_UN_ANIO_REAL[gestion][e.clave], titulo });
  return {
    ...datos,
    etapas: {
      ...datos.etapas, externa: datos.etapas.externa.map(conNotas('externa')), interna: datos.etapas.interna.map(conNotas('interna')),
      aclaracion_de_la_hoja: { externa: '18 ciclos son de datasets que no requieren nota DGMIT: cuentan solo en el aviso anticipado y en la carga.', interna: '' }
    }
  };
};
// Que cada nota esté entera en las líneas de su bloque (una en dos renglones se lee unida) y que ningún renglón suyo vaya cortado
// con «…»
const notasEnteras = (bloque, notas, donde) => {
  const unido = bloque.join(' ');
  for (const nota of notas) {
    assert.ok(unido.includes(nota.texto), `${donde}: falta "${nota.texto}" en ${unido}`);
    const cortado = bloque.find(l => l.endsWith('…') && nota.texto.includes(l.slice(0, -1)));
    assert.equal(cortado, undefined, `${donde}: "${cortado}" va cortada`);
  }
};

const pieDelCiclo = (k, anio = 2026) => `Ciclo de vida del dato · ${anio} · Hoja ${k} de 2`;
const TONO = /tardanza|demora|atraso|sin respuesta|sin entregar|no mandó/i;
const PUNTEADA = /\[3 2\.5\] 0 d/;
const enOrden = (lineas, textos) => {
  const posiciones = textos.map(t => lineas.indexOf(t));
  assert.ok(posiciones.every(p => p !== -1), `faltan ${textos.filter((_, i) => posiciones[i] === -1).join(' | ')} en ${lineas.join(' | ')}`);
  assert.deepEqual([...posiciones].sort((a, b) => a - b), posiciones, `fuera de orden: ${textos.join(' | ')}`);
};
// Las líneas de un bloque: desde el nombre de su etapa hasta el de la siguiente (o hasta «Cómo se cuenta.»)
const bloqueDe = (lineas, nombre, siguiente = 'Cómo se cuenta.') => lineas.slice(lineas.indexOf(nombre), lineas.indexOf(siguiente));

// Las variantes del Foco 1, 2 y 5, para ver que nada se pise
const VARIANTES_DEL_CICLO = [
  ['(a) los datos de los casos', () => cicloDeLosCasos()],
  ['(b) las cuatro etapas externas llenas, con un título de 250 caracteres y dos notas en cada bloque', () => cicloLleno()],
  ['(c) todas vacías', () => cicloVacio()],
  ['un año cerrado sin foto: las dos píldoras y tres notas en cada bloque lleno', () => ({
    ...cicloLleno({ notas: [ORIENTATIVO, ...DOS_NOTAS] }), al: '2026-12-31',
    aviso_foto: 'La foto de 2026 todavía no se sacó: se reintenta en la próxima corrida.'
  })],
  ['con una nota DGMIT: la redacción y la respuesta ya tienen cifras', () => cicloDeLosCasos({ mapa: conNotaDgmit() })],
  ['2027, sin la última oración de «Cómo se cuenta»', () => cicloDeLosCasos({ anio: 2027, al: '2027-03-01' })]
];

describe('Ciclo de vida del dato con el diseño del anexo', () => {
  it('dos hojas A4', async () => {
    for (const datos of [cicloDeLosCasos(), cicloLleno(), cicloVacio()]) {
      const pdf = await renderCiclo(datos);
      assert.ok(todasDelTamano(pdf, HOJA_A4), 'todas las hojas son A4');
      assert.equal(lineasPorHoja(pdf).length, 2);
    }
  });

  it('encabezado, título, píldora y pie', async () => {
    const hojas = lineasPorHoja(await renderCiclo(cicloDeLosCasos()));
    const titulos = ['Gestión externa', 'Gestión interna'];
    hojas.forEach((lineas, k) => {
      for (const t of ['DIRECCIÓN DE DATOS PÚBLICOS Y COMUNICACIÓN', 'Ciclo de vida del dato', formatoLargo('2026-10-24'),
        'CICLO DE VIDA DEL DATO · 2026, EN CURSO', titulos[k], 'Del 01/01/2026 al 24/10/2026, con todos los ciclos',
        'EL CIRCUITO · MEDIANA EN DÍAS CORRIDOS', 'Generado el 24/10/2026 a las 15:24 por Usuario Ejemplo', pieDelCiclo(k + 1)]) {
        assert.ok(lineas.includes(t), `hoja ${k + 1}: falta "${t}" en ${lineas.join(' | ')}`);
      }
      assert.ok(!lineas.includes(titulos[1 - k]), `hoja ${k + 1}: ${titulos[1 - k]}`);
    });
    // Un año cerrado, al 31/12 y sin «en curso»; sin foto, una segunda píldora, en el sol, con el aviso del servidor
    const conFoto = await renderCiclo({ ...cicloDeLosCasos({ al: '2026-12-31' }), en_vivo: false }, '2027-01-12');
    const aviso = 'La foto de 2026 se saca el 10/01/2027';
    const sinFoto = await renderCiclo({ ...cicloDeLosCasos({ al: '2026-12-31' }), aviso_foto: aviso }, '2027-01-05');
    for (const [pdf, hoy] of [[conFoto, '2027-01-12'], [sinFoto, '2027-01-05']]) {
      lineasPorHoja(pdf).forEach((lineas, k) => {
        for (const t of ['CICLO DE VIDA DEL DATO · 2026', 'Del 01/01/2026 al 31/12/2026, con todos los ciclos', formatoLargo(hoy), pieDelCiclo(k + 1)]) {
          assert.ok(lineas.includes(t), `hoja ${k + 1}: falta "${t}" en ${lineas.join(' | ')}`);
        }
        assert.ok(!lineas.some(l => l.includes('EN CURSO')), lineas.join(' | '));
      });
    }
    lineasPorHoja(sinFoto).forEach(lineas => assert.ok(lineas.includes(aviso), lineas.join(' | ')));
    assert.ok(lineasPorHoja(conFoto).every(lineas => !lineas.includes(aviso)));
    assert.ok(contenidoPorHoja(sinFoto).every(c => c.includes(relleno('#FDF1CC'))), 'el aviso de la foto va en el sol');
    assert.ok(contenidoPorHoja(conFoto).every(c => !c.includes(relleno('#FDF1CC'))), 'con foto, ninguna píldora en el sol');
  });

  it('«en curso» lo dice el servidor, no la fecha: en vivo y sin el aviso de la foto, también el 31/12 del año en curso', async () => {
    const rotulosDe = async (datos, hoy) => lineasPorHoja(await renderCiclo(datos, hoy)).map(l => l.find(t => t.startsWith('CICLO DE VIDA DEL DATO')));
    // El 31/12 del año en curso: en vivo y sin aviso de la foto, como lo dice el PDF de Métricas
    assert.deepEqual(await rotulosDe(cicloDeLosCasos({ al: '2026-12-31' }), '2026-12-31'), Array(2).fill('CICLO DE VIDA DEL DATO · 2026, EN CURSO'));
    // Sin «en curso»: un año cerrado sin foto (en vivo, con el aviso), uno con foto (no en vivo, aunque `al` no sea el 31/12) y sin
    // decir si va en vivo
    for (const [datos, hoy] of [
      [{ ...cicloDeLosCasos({ al: '2026-12-31' }), aviso_foto: 'La foto de 2026 se saca el 10/01/2027' }, '2027-01-05'],
      [{ ...cicloDeLosCasos({ al: '2026-12-31' }), en_vivo: false }, '2027-01-12'],
      [{ ...cicloDeLosCasos(), en_vivo: false }, HOY_DE_LAS_METRICAS],
      [{ ...cicloDeLosCasos(), en_vivo: undefined }, HOY_DE_LAS_METRICAS]
    ]) {
      assert.deepEqual(await rotulosDe(datos, hoy), Array(2).fill('CICLO DE VIDA DEL DATO · 2026'), JSON.stringify([datos.en_vivo, datos.aviso_foto, datos.al]));
    }
  });

  it('el circuito de arriba: la sigla de cada nodo y, en cada flecha, el número de la etapa y su mediana; sin cifra, punteada', async () => {
    const pdf = await renderCiclo(cicloDeLosCasos());
    const [externa, interna] = lineasPorHoja(pdf);
    const indiceDe = (lineas) => lineas.slice(lineas.indexOf('EL CIRCUITO · MEDIANA EN DÍAS CORRIDOS') + 1, lineas.indexOf('Aviso anticipado') - 1);
    assert.deepEqual(indiceDe(externa), ['RPAD', '1', '40', 'DGMIT y DA', '2', '—', 'Área', '3', '—', 'DDPC', '4', 'En el día', 'Portal']);
    assert.deepEqual(indiceDe(interna), ['RPAD', '1', '60', 'DGMIT y DIT', '2', '—', 'DDPC', '3', '—', 'Portal']);
    // La flecha de una etapa sin cifra va punteada (en el índice y en su bloque); con todas llenas, ninguna
    assert.ok(contenidoPorHoja(pdf).every(c => PUNTEADA.test(c)));
    assert.ok(contenidoPorHoja(await renderCiclo(cicloLleno())).every(c => !PUNTEADA.test(c)));
  });

  it('un bloque por etapa: el nombre, las cifras, los extremos, la descripción con cómo se mide y «Cómo se cuenta.»', async () => {
    for (const datos of [cicloDeLosCasos(), cicloLleno()]) {
      const hojas = lineasPorHoja(await renderCiclo(datos));
      ['externa', 'interna'].forEach((gestion, k) => {
        const lineas = hojas[k];
        const etapas = datos.etapas[gestion];
        assert.equal(etapas.length, gestion === 'externa' ? 4 : 3);
        enOrden(lineas, [...etapas.map(e => e.nombre), 'Cómo se cuenta.']);
        etapas.forEach((etapa, i) => {
          const bloque = bloqueDe(lineas, etapa.nombre, etapas[i + 1]?.nombre);
          // La descripción, seguida de cómo se mide (en negrita: otro renglón del PDF)
          const unido = bloque.join(' ');
          const descripcion = `${TEXTOS_DEL_CICLO.descripciones[gestion][etapa.clave]} ${TEXTOS_DEL_CICLO.seMide[gestion][etapa.clave]}`;
          assert.ok(unido.includes(descripcion), `${gestion} ${etapa.clave}: falta "${descripcion}" en ${unido}`);
          assert.ok(unido.includes(etapa.desde_hasta), `${etapa.desde_hasta} en ${unido}`);
          if (etapa.n === 0) {
            assert.ok(bloque.includes('ESTADÍSTICAS DE LA ETAPA') && !bloque.includes('Mediana') && !bloque.includes('Promedio'));
            return;
          }
          const { mediana, promedio } = etapa.textos;
          enOrden(bloque, ['ESTADÍSTICAS DE LA ETAPA', 'Mediana', mediana.numero, mediana.unidad, mediana.habiles, etapa.textos.ciclos, 'Promedio',
            etapa.textos.anterior, etapa.largo.rotulo, ...(etapa.corto ? [etapa.corto.rotulo] : [])].filter(Boolean));
          // El número del promedio, en su recuadro (puede ser igual al de la mediana), con su unidad y los hábiles entre paréntesis
          const delPromedio = bloque.indexOf(promedio.numero, bloque.indexOf('Promedio'));
          assert.ok(delPromedio !== -1 && delPromedio < bloque.indexOf(etapa.largo.rotulo), bloque.join(' | '));
          if (promedio.habiles) assert.ok(bloque.indexOf(promedio.habiles) > delPromedio && bloque.indexOf(promedio.habiles) < bloque.indexOf(etapa.largo.rotulo), bloque.join(' | '));
          // Las notas, debajo del mosaico (una puede ir en dos renglones)
          const despues = bloque.slice(bloque.indexOf(etapa.corto?.rotulo ?? etapa.largo.rotulo)).join(' ');
          for (const nota of etapa.textos.notas) assert.ok(despues.includes(nota.texto), `falta "${nota.texto}" en ${despues}`);
        });
        // «Cómo se cuenta.», con el texto de la spec (2.3): en 2026, con la última oración
        const desde = lineas.indexOf('Cómo se cuenta.');
        assert.ok(lineas.slice(desde).join(' ').startsWith(`Cómo se cuenta. ${TEXTOS_DEL_CICLO.comoSeCuenta(2026)}`), lineas.slice(desde).join(' '));
      });
    }
    // Los extremos de los casos: el aviso externo con sus dos rótulos, el título del dataset y su empate
    const externa = lineasPorHoja(await renderCiclo(cicloDeLosCasos()))[0].join(' ');
    for (const t of ['Con más anticipación', 'Con menos anticipación', 'Directores Generales de Planta Permanente y 1 más', '29 días hábiles']) {
      assert.ok(externa.includes(t), `falta "${t}"`);
    }
    // En 2027, «Cómo se cuenta» sin la comparación con el año anterior
    const de2027 = lineasPorHoja(await renderCiclo(cicloDeLosCasos({ anio: 2027, al: '2027-03-01' }), '2027-03-01'));
    de2027.forEach((lineas, k) => {
      assert.ok(lineas.includes('CICLO DE VIDA DEL DATO · 2027, EN CURSO') && lineas.includes(pieDelCiclo(k + 1, 2027)), lineas.join(' | '));
      const como = lineas.slice(lineas.indexOf('Cómo se cuenta.')).join(' ');
      assert.ok(como.startsWith(`Cómo se cuenta. ${TEXTOS_DEL_CICLO.comoSeCuenta(2027)}`) && !como.includes('La comparación con el año anterior'), como);
    });
  });

  // Spec 2026-11-06-metricas-anticipacion-y-corridos, 6: lo grande, en días corridos
  it('la mediana y el promedio: primero los días corridos y, junto a ellos, los hábiles, en este orden en la hoja', async () => {
    const datos = cicloDeLosCasos();
    const textos = (mediana, promedio) => ({ indice: mediana.numero, mediana, promedio, ciclos: 'de 32 ciclos', notas: [], anterior: 'Año anterior: mediana de 45 días corridos' });
    datos.etapas.externa[0] = {
      ...datos.etapas.externa[0],
      textos: textos({ numero: '83', unidad: 'días corridos', habiles: '53 días hábiles' }, { numero: '89', unidad: 'días corridos', habiles: '(57 días hábiles)' })
    };
    verificarDiagramacion(await diagramacion(() => renderCiclo(datos)));
    const hoja = textosPorHoja(await renderCiclo(datos))[0];
    const lineas = hoja.map(t => t.texto);
    const bloque = bloqueDe(lineas, 'Aviso anticipado', 'Redacción y entrega de nota');
    const orden = ['Mediana', '83', 'días corridos', '53 días hábiles', 'de 32 ciclos'];
    enOrden(bloque, [...orden, 'Promedio', 'Año anterior: mediana de 45 días corridos']);
    // Y de arriba abajo, en la misma columna (la línea de base se mide desde el borde inferior de la hoja)
    const desde = lineas.indexOf('Aviso anticipado');
    const deLaMediana = orden.map(t => hoja.find((x, i) => i > desde && x.texto === t));
    deLaMediana.slice(1).forEach((t, i) => assert.ok(t.base < deLaMediana[i].base, JSON.stringify(deLaMediana)));
    assert.ok(deLaMediana.every(t => Math.abs(t.x - deLaMediana[0].x) < 0.01), JSON.stringify(deLaMediana));
    // El promedio, en un renglón: el número, la unidad y los hábiles entre paréntesis
    enOrden(bloque.slice(bloque.indexOf('Promedio')), ['89', 'días corridos', '(57 días hábiles)']);
  });

  it('con días corridos y 0 hábiles, «En el día, en días hábiles» entra entero en la mediana, el promedio y los extremos', async () => {
    const enElDia = 'En el día, en días hábiles';
    const conCero = (etapa) => ({
      ...etapa,
      largo: { ...etapa.largo, numero: '9', unidad: 'días corridos', habiles_texto: enElDia },
      corto: { ...etapa.corto, numero: '3', unidad: 'días corridos', habiles_texto: enElDia },
      textos: {
        ...etapa.textos, mediana: { numero: '3', unidad: 'días corridos', habiles: enElDia },
        promedio: { numero: '4', unidad: 'días corridos', habiles: `(${enElDia})` }
      }
    });
    for (const [aviso, hoy] of [[null, '2026-12-31'], [AVISO_DE_REINTENTO, '2027-01-12']]) {
      const datos = cicloApretado({ aviso_foto: aviso });
      datos.etapas.externa = datos.etapas.externa.map(conCero);
      verificarDiagramacion(await diagramacion(() => renderCiclo(datos, hoy)));
      const externa = lineasPorHoja(await renderCiclo(datos, hoy))[0];
      // La mediana y los dos extremos de cada una de las cuatro etapas; el promedio, entre paréntesis
      assert.equal(externa.filter(l => l === enElDia).length, 3 * 4, externa.join(' | '));
      assert.equal(externa.filter(l => l === `(${enElDia})`).length, 4, externa.join(' | '));
      assert.ok(!externa.some(l => l.startsWith('En el día,') && l.endsWith('…')), externa.join(' | '));
    }
  });

  it('TEXTOS_DEL_CICLO: las descripciones, cómo se mide y «Cómo se cuenta», al pie de la letra de la spec (2.3 y 2.4)', () => {
    assert.ok(Object.isFrozen(TEXTOS_DEL_CICLO));
    for (const parte of ['descripciones', 'seMide']) {
      assert.ok(Object.isFrozen(TEXTOS_DEL_CICLO[parte]) && Object.isFrozen(TEXTOS_DEL_CICLO[parte].externa) && Object.isFrozen(TEXTOS_DEL_CICLO[parte].interna));
      assert.deepEqual(Object.keys(TEXTOS_DEL_CICLO[parte].externa), ['aviso', 'tramite', 'respuesta', 'carga']);
      assert.deepEqual(Object.keys(TEXTOS_DEL_CICLO[parte].interna), ['aviso', 'produccion', 'carga']);
    }
    // Las ventanas de la regla (40 y 60 días) salen de VENTANA_DE_LA_REGLA
    assert.deepEqual({ ...VENTANA_DE_LA_REGLA }, { interna: 60, externa: 40 });
    const { descripciones: d, seMide: m } = TEXTOS_DEL_CICLO;
    assert.equal(d.externa.aviso, 'El RPAD avisa a la DGMIT y a la Dirección Administrativa qué conjuntos de datos vencen en los próximos 40 días y qué datos hay que pedir de cada uno, por Nota Digital (hasta el 12/10/2026, por email).');
    assert.equal(m.externa.aviso, 'Se mide del aviso al vencimiento: cuanto más grande, más anticipación.');
    assert.equal(d.externa.tramite, 'La DGMIT y la Dirección Administrativa redactan la nota formal que le pide los datos al área y se la hacen llegar.');
    assert.equal(m.externa.tramite, 'Se mide del aviso del RPAD al día en que se le entregó la nota al área, con las notas DGMIT cargadas en el Seguimiento.');
    assert.equal(d.externa.respuesta, 'El área reúne y prepara los datos pedidos y se los entrega a Datos Públicos.');
    assert.equal(m.externa.respuesta, 'Se mide del día en que se le entregó la nota al área al «Recibido el». Con datos de una fuente pública, no se cuenta.');
    assert.equal(d.externa.carga, 'Los datos llegan en PDF, en papel o desordenados: Datos Públicos los transcribe, los ordena y los normaliza (que «Palazzo», «P. Palazzo» y «Próspero Palazzo» queden como un solo nombre) y los publica en el portal en formato abierto.');
    assert.equal(m.externa.carga, 'Se mide del «Recibido el» al día de la carga en el portal.');
    assert.equal(d.interna.aviso, 'El RPAD avisa a la DGMIT y a la Dirección de Investigación Territorial qué conjuntos de datos vencen en los próximos 60 días y qué hay que relevar.');
    assert.equal(m.interna.aviso, 'Se mide del aviso al vencimiento: cuanto más grande, más anticipación.');
    assert.equal(d.interna.produccion, 'La DGMIT y la Dirección de Investigación Territorial hacen el relevamiento y le entregan los datos a Datos Públicos.');
    assert.equal(m.interna.produccion, 'Se mide del aviso del RPAD al «Recibido el».');
    assert.equal(d.interna.carga, 'El relevamiento ya llega ordenado: Datos Públicos lo revisa para comprobar que cumpla con los estándares de datos abiertos (estructura, normalización y formatos) y lo publica en el portal en formato abierto.');
    assert.equal(m.interna.carga, 'Se mide del «Recibido el» al día de la carga en el portal.');
    assert.ok(TEXTOS_DEL_CICLO.comoSeCuenta(2026).startsWith('Días corridos: todos los días del calendario. Junto a ellos, los hábiles: de lunes a viernes, sin feriados ni días no laborables.'));
    const sinLaUltima = 'Días corridos: todos los días del calendario. Junto a ellos, los hábiles: de lunes a viernes, sin feriados ni días no laborables. La mediana es el valor del medio: la mitad de los ciclos tardó eso o menos. El caso más largo y el más corto (en el aviso, el de más y el de menos anticipación) son los ciclos de los extremos de cada etapa. Cada ciclo cuenta en el año en que terminó la etapa; el aviso, en el año de su vencimiento, aunque todavía no haya llegado. Los que todavía no terminaron la respuesta o el relevamiento van aparte, como «en curso».';
    assert.equal(`Cómo se cuenta. ${TEXTOS_DEL_CICLO.comoSeCuenta(2026)}`, `Cómo se cuenta. ${sinLaUltima} La comparación con el año anterior empieza en 2027.`);
    for (const anio of [2027, 2030]) assert.equal(TEXTOS_DEL_CICLO.comoSeCuenta(anio), sinLaUltima);
  });

  it('vacío: la redacción sin notas DGMIT muestra el título, el texto y el pie del vacío; las demás, el suyo', async () => {
    const datos = cicloDeLosCasos();
    const tramite = datos.etapas.externa[1];
    assert.deepEqual(tramite.vacio, {
      titulo: 'Todavía no hay notas DGMIT cargadas', texto: '7 notas pendientes de carga de ciclos abiertos', pie: 'Se empieza a contar cuando se carguen en el Seguimiento.'
    });
    const [externa, interna] = lineasPorHoja(await renderCiclo(datos));
    const delTramite = bloqueDe(externa, 'Redacción y entrega de nota', 'Respuesta del área');
    enOrden(delTramite, ['ESTADÍSTICAS DE LA ETAPA', tramite.vacio.titulo, tramite.vacio.texto, tramite.vacio.pie, 'Año anterior: no hay']);
    assert.ok(!delTramite.includes('Mediana') && !delTramite.includes('Promedio'), delTramite.join(' | '));
    enOrden(bloqueDe(externa, 'Respuesta del área', 'Preparación y carga'),
      ['Sin datos todavía', 'Se empieza a contar cuando haya notas DGMIT cargadas.', 'Año anterior: no hay']);
    // La producción interna, sin ciclos terminados y con uno en curso: nada desaparece
    const [enCurso] = datos.etapas.interna[1].textos.notas;
    assert.match(enCurso.texto, /^En curso: 1 sin datos registrados todavía, hace \d+ días corridos \(206 hábiles, mediana\)$/);
    enOrden(bloqueDe(interna, 'Producción del relevamiento', 'Preparación y carga'), ['Sin casos en 2026', enCurso.texto, 'Año anterior: no hay']);
    // Sin texto o sin pie, no quedan renglones vacíos
    assert.ok(!externa.includes('') && !interna.includes(''));
    // Sin notas pendientes, la redacción no dice «0 notas pendientes de carga» (el texto del vacío llega vacío)
    const vacio = lineasPorHoja(await renderCiclo(cicloVacio()))[0];
    enOrden(bloqueDe(vacio, 'Redacción y entrega de nota', 'Respuesta del área'),
      ['Todavía no hay notas DGMIT cargadas', 'Se empieza a contar cuando se carguen en el Seguimiento.', 'Año anterior: no hay']);
    assert.ok(!vacio.some(l => l.includes('0 notas pendientes')) && !vacio.includes(''));
  });

  it('un solo ciclo: «El único caso» una sola vez, en un recuadro a lo ancho, y sin «El caso más corto»', async () => {
    const datos = cicloDeLosCasos();
    const carga = datos.etapas.externa[3];
    assert.equal(carga.n, 1);
    assert.equal(carga.largo.rotulo, 'El único caso');
    assert.equal(carga.corto, null);
    const textos = textosPorHoja(await renderCiclo(datos))[0];
    const lineas = textos.map(t => t.texto);
    const deLaCarga = lineas.slice(lineas.indexOf('Preparación y carga'));
    assert.equal(lineas.filter(l => l === 'El único caso').length, 1);
    assert.ok(deLaCarga.includes('El único caso'), deLaCarga.join(' | '));
    assert.ok(!deLaCarga.includes('El caso más corto') && !deLaCarga.includes('El caso más largo'), deLaCarga.join(' | '));
    // A lo ancho: empieza donde empieza el promedio, y el título del dataset entra entero en un renglón
    const promedio = textos.filter(t => t.texto === 'Promedio').at(-1);
    const unico = textos.find(t => t.texto === 'El único caso');
    assert.ok(Math.abs(unico.x - promedio.x) < 1.5, `${unico.x} y ${promedio.x}`);
    assert.ok(deLaCarga.includes('Directores Generales de Planta Permanente'), deLaCarga.join(' | '));
  });

  it('un bloque vacío con todo: el en curso, las notas pendientes, la aclaración y el año anterior se ven (Foco 2)', async () => {
    const datos = cicloDeLosCasos();
    const respuesta = datos.etapas.externa[2];
    const notas = [
      { tipo: 'en_curso', texto: 'En curso: 3 sin datos registrados todavía, hace 62 días corridos (41 hábiles, mediana)' },
      { tipo: 'pendientes', texto: '10 notas pendientes de carga de ciclos abiertos' },
      { tipo: 'aclaracion', texto: '4 ciclos se resolvieron con datos de una fuente pública: no cuentan en esta etapa.' }
    ];
    datos.etapas.externa[2] = { ...respuesta, textos: { ...respuesta.textos, notas, anterior: 'Año anterior: mediana de 45 días corridos' } };
    verificarDiagramacion(await diagramacion(() => renderCiclo(datos)));
    const textos = textosPorHoja(await renderCiclo(datos))[0];
    const lineas = textos.map(t => t.texto);
    enOrden(bloqueDe(lineas, 'Respuesta del área', 'Preparación y carga'), ['Sin datos todavía', 'Se empieza a contar cuando haya notas DGMIT cargadas.',
      ...notas.map(n => n.texto), 'Año anterior: mediana de 45 días corridos']);
    // Cada renglón con su letra (spec 2.2): el en curso y los pendientes en negrita; la aclaración, el orientativo y el año anterior, no
    const fuenteDe = (t) => textos.find(x => x.texto === t).fuente;
    assert.deepEqual(notas.map(n => fuenteDe(n.texto)), ['Helvetica-Bold', 'Helvetica-Bold', 'Helvetica']);
    assert.equal(fuenteDe('Año anterior: mediana de 45 días corridos'), 'Helvetica');
    assert.equal(fuenteDe('Con tan pocos casos, es orientativo.'), 'Helvetica');
  });

  it('los textos largos se cortan con «…» y el empate queda entero', async () => {
    for (const hoja of lineasPorHoja(await renderCiclo(cicloLleno()))) {
      const unido = hoja.join(' ');
      assert.ok(!unido.includes(TITULO_DE_250), 'el título de 250 caracteres no entra entero');
      for (const sufijo of ['… y 14 más', '… y 1233 más']) assert.ok(unido.includes(sufijo), `falta "${sufijo}" en ${unido}`);
    }
  });

  it('un empate conserva « y N más» aunque el título solo entre: el título se corta con «…» y el sufijo va entero', async () => {
    // Las cuatro etapas externas llenas y sin notas (los extremos tienen lugar para dos renglones): el título entra solo en sus dos
    // renglones, pero no con « y 1 más»
    const datos = cicloLleno({ notas: [] });
    const titulo = 'Escala salarial municipal (planta permanente)';
    const conEmpate = (etapa, rotulo) => ({ ...etapa, corto: extremoAMano(rotulo, 1, 1, titulo, 1) });
    datos.etapas.externa[0] = conEmpate(datos.etapas.externa[0], 'Con menos anticipación');
    datos.etapas.externa[3] = conEmpate(datos.etapas.externa[3], 'El caso más corto');
    verificarDiagramacion(await diagramacion(() => renderCiclo(datos)));
    const externa = lineasPorHoja(await renderCiclo(datos))[0];
    for (const [nombre, siguiente] of [['Aviso anticipado', 'Redacción y entrega de nota'], ['Preparación y carga', 'Cómo se cuenta.']]) {
      const bloque = bloqueDe(externa, nombre, siguiente).join(' ');
      assert.ok(bloque.includes('… y 1 más'), `falta "… y 1 más" en ${bloque}`);
      assert.ok(!bloque.includes(titulo), `el título va entero, sin el empate, en ${bloque}`);
    }
  });

  it('Foco 5: con las cuatro etapas externas llenas y dos notas en cada bloque, todo entra entero en su hoja', async () => {
    const datos = cicloLleno();
    const [externa, interna] = lineasPorHoja(await renderCiclo(datos));
    for (const [lineas, etapas] of [[externa, datos.etapas.externa], [interna, datos.etapas.interna]]) {
      const unido = lineas.join(' ');
      // Las dos notas de cada bloque, enteras (la aclaración, en sus dos renglones)
      for (const nota of DOS_NOTAS) assert.equal(unido.split(nota.texto).length - 1, etapas.length, nota.texto);
      // Los hábiles de los dos extremos de cada bloque, el promedio con los suyos y el año anterior
      for (const t of ['7654 días hábiles', '1 día hábil', '(1235 días hábiles)', 'Año anterior: mediana de 1789 días corridos']) {
        assert.equal(lineas.filter(l => l === t).length, etapas.length, `${t} en ${lineas.join(' | ')}`);
      }
    }
    assert.ok(externa.includes('1234 ciclos son de datasets que no requieren nota DGMIT: cuentan solo en el aviso anticipado y en la carga.'));
  });

  // La hoja más apretada (Foco 3 del plan: un año cerrado sin foto, entre el 01/01 y el día de la foto), con las dos píldoras y la
  // aclaración de la hoja, y las notas que da un año real (hasta tres renglones por bloque). Ningún extremo pierde sus «N días
  // hábiles» y entran todas las notas, enteras: las píldoras van al lado si entran y, si no, el bloque usa el aire justo
  it('Foco 3: con las dos píldoras y las notas de un año real, entran todas las notas y cada extremo conserva «N días hábiles»', async () => {
    for (const [aviso, hoy] of [[AVISO_DE_REINTENTO, '2027-01-12'], [AVISO_ANTES_DE_LA_FOTO, '2027-01-05'], [null, '2026-12-31']]) {
      const datos = cicloApretado({ aviso_foto: aviso });
      verificarDiagramacion(await diagramacion(() => renderCiclo(datos, hoy)));
      const hojas = lineasPorHoja(await renderCiclo(datos, hoy));
      ['externa', 'interna'].forEach((gestion, k) => {
        const lineas = hojas[k];
        const etapas = datos.etapas[gestion];
        if (aviso) assert.ok(lineas.includes(aviso), `hoja ${k + 1}: las dos píldoras`);
        etapas.forEach((etapa, i) => {
          const donde = `${aviso ?? 'sin aviso'}, ${gestion} ${etapa.clave}`;
          const bloque = bloqueDe(lineas, etapa.nombre, etapas[i + 1]?.nombre);
          // Los hábiles de los dos extremos (el más largo y el más corto)
          for (const t of ['7654 días hábiles', '1 día hábil']) assert.ok(bloque.includes(t), `${donde}: falta "${t}" en ${bloque.join(' | ')}`);
          // Cada nota, entera y sin «…» (una nota en dos renglones se lee unida)
          notasEnteras(bloque, etapa.textos.notas, donde);
        });
        // Las notas pendientes de carga siguen en el bloque de la redacción
        if (gestion === 'externa') {
          assert.ok(bloqueDe(lineas, 'Redacción y entrega de nota', 'Respuesta del área').includes('13 notas pendientes de carga de ciclos abiertos'), lineas.join(' | '));
        }
      });
    }
  });

  it('las dos píldoras van una al lado de la otra si entran en el ancho útil; si no, una debajo de la otra', async () => {
    // Los dos avisos de la foto, los del servidor
    assert.deepEqual([AVISO_ANTES_DE_LA_FOTO, AVISO_DE_REINTENTO],
      ['La foto de 2026 se saca el 10/01/2027', 'La foto de 2026 todavía no se sacó: se reintenta en la próxima corrida.']);
    // Las dos píldoras y los bloques de las etapas de la hoja externa (los bloques: las píldoras, el índice, las etapas y «Cómo se cuenta»)
    const bloquesDe = async (aviso, hoy) => (await diagramacion(() => renderCiclo(cicloApretado({ aviso_foto: aviso }), hoy))).bloques.filter(b => b.hoja === 0);
    const sinAviso = await bloquesDe(null, '2026-12-31');
    const altosDe = (bloques) => bloques.slice(-5, -1).map(b => (b.y1 - b.y0).toFixed(2));
    // «La foto de 2026 se saca el 10/01/2027» entra al lado: la misma altura, una después de la otra, y los bloques con el alto de la
    // hoja de una sola píldora
    const alLado = await bloquesDe(AVISO_ANTES_DE_LA_FOTO, '2027-01-05');
    const [periodo, delAviso] = alLado;
    assert.ok(Math.abs(periodo.y0 - delAviso.y0) < 0.01 && delAviso.x0 >= periodo.x1 + 5, JSON.stringify([periodo, delAviso]));
    assert.equal(alLado.length, sinAviso.length + 1);
    assert.deepEqual(altosDe(alLado), altosDe(sinAviso));
    // La del reintento no entra al lado: va debajo
    const [periodo2, delAviso2] = await bloquesDe(AVISO_DE_REINTENTO, '2027-01-12');
    assert.ok(delAviso2.y0 >= periodo2.y1 && Math.abs(delAviso2.x0 - periodo2.x0) < 0.01, JSON.stringify([periodo2, delAviso2]));
    // Las dos píldoras dicen lo suyo
    const lineas = lineasPorHoja(await renderCiclo(cicloApretado({ aviso_foto: AVISO_ANTES_DE_LA_FOTO }), '2027-01-05'))[0];
    for (const t of ['Del 01/01/2026 al 31/12/2026, con todos los ciclos', AVISO_ANTES_DE_LA_FOTO]) assert.ok(lineas.includes(t), t);
  });

  // «menos de 1 hábil» es lo más largo con números chicos: ese en curso ocupa dos renglones
  it('un en curso de dos renglones entra entero con el orientativo en la hoja más apretada; con una nota más, nada se pisa', async () => {
    const enDos = { tipo: 'en_curso', texto: 'En curso: 1 sin datos registrados todavía, hace 3 días corridos (menos de 1 hábil, mediana)' };
    const conNotas = (aviso, notas) => {
      const datos = cicloApretado({ aviso_foto: aviso });
      const respuesta = datos.etapas.externa[2];
      datos.etapas.externa[2] = { ...respuesta, textos: { ...respuesta.textos, notas } };
      return datos;
    };
    const fuentePublica = { tipo: 'aclaracion', texto: '11 ciclos se resolvieron con datos de una fuente pública: no cuentan en esta etapa.' };
    for (const [aviso, hoy] of [[AVISO_DE_REINTENTO, '2027-01-12'], [null, '2026-12-31']]) {
      const notas = [ORIENTATIVO, enDos];
      const datos = conNotas(aviso, notas);
      verificarDiagramacion(await diagramacion(() => renderCiclo(datos, hoy)));
      const externa = lineasPorHoja(await renderCiclo(datos, hoy))[0];
      notasEnteras(bloqueDe(externa, 'Respuesta del área', 'Preparación y carga'), notas, aviso ?? 'sin aviso');
      // Cuatro renglones no entran en un bloque de cuatro por hoja: el en curso pasa a uno y la fuente pública sigue entera
      const conCuatro = conNotas(aviso, [ORIENTATIVO, enDos, fuentePublica]);
      verificarDiagramacion(await diagramacion(() => renderCiclo(conCuatro, hoy)));
      const bloque = bloqueDe(lineasPorHoja(await renderCiclo(conCuatro, hoy))[0], 'Respuesta del área', 'Preparación y carga');
      assert.ok(bloque.includes(fuentePublica.texto) && bloque.some(l => l.startsWith('En curso: 1 sin datos registrados todavía, hace 3 días corridos')), bloque.join(' | '));
    }
  });

  it('un año cerrado antes de la foto: la respuesta del área con tres notas las muestra enteras, sin «…», con los dos avisos de la foto', async () => {
    for (const [aviso, hoy] of [[AVISO_ANTES_DE_LA_FOTO, '2027-01-05'], [AVISO_DE_REINTENTO, '2027-01-12']]) {
      const datos = cicloApretado({ aviso_foto: aviso });
      const respuesta = datos.etapas.externa.find(e => e.clave === 'respuesta');
      assert.deepEqual(respuesta.textos.notas.map(n => n.tipo), ['orientativo', 'en_curso', 'aclaracion']);
      verificarDiagramacion(await diagramacion(() => renderCiclo(datos, hoy)));
      const externa = lineasPorHoja(await renderCiclo(datos, hoy))[0];
      const bloque = bloqueDe(externa, 'Respuesta del área', 'Preparación y carga');
      // Cada una en su renglón, entera
      for (const nota of respuesta.textos.notas) assert.ok(bloque.includes(nota.texto), `${aviso}: falta "${nota.texto}" en ${bloque.join(' | ')}`);
      notasEnteras(bloque, respuesta.textos.notas, aviso);
    }
  });

  for (const [titulo, armar] of VARIANTES_DEL_CICLO) {
    it(`nada se pisa: ${titulo}`, async () => {
      const datos = armar();
      const d = await diagramacion(() => renderCiclo(datos));
      verificarDiagramacion(d);
      // Nada pasa de LIMITE (salvo el pie, que va debajo de su línea) y ningún texto baja de 6,2 pt
      const delPie = (t) => t.texto.startsWith('Generado el') || t.texto.startsWith('Ciclo de vida del dato · ');
      for (const c of [...d.textos.filter(t => !delPie(t)), ...d.bloques]) assert.ok(c.y1 <= LIMITE + 0.01, `"${c.texto}" pasa de LIMITE (${c.y1})`);
      for (const t of d.textos) assert.ok(t.tamano >= 6.2 - 1e-9, `"${t.texto}" en ${t.tamano} pt`);
      const pdf = await renderCiclo(datos);
      assert.ok(todasDelTamano(pdf, HOJA_A4));
      assert.equal(lineasPorHoja(pdf).length, 2);
    });
  }

  it('sin NaN, null ni undefined, y con el tono de la spec; con datos raros, dos hojas igual', async () => {
    for (const [, armar] of VARIANTES_DEL_CICLO) {
      const lineas = lineasPorHoja(await renderCiclo(armar())).flat();
      assert.ok(!lineas.some(l => /NaN|null|undefined/.test(l)), lineas.filter(l => /NaN|null|undefined/.test(l)).join(' | '));
      assert.ok(!lineas.some(l => TONO.test(l)), lineas.filter(l => TONO.test(l)).join(' | '));
    }
    for (const raro of [null, {}, { anio: 2026 }, { anio: 2026, al: '2026-10-24', etapas: { externa: [null, 7, 'x', { clave: 'aviso' }], interna: {} } }]) {
      const hojas = lineasPorHoja(await renderCiclo(raro));
      assert.equal(hojas.length, 2);
      assert.ok(!hojas.flat().some(l => /NaN|null|undefined/.test(l)), hojas.flat().join(' | '));
    }
  });
});

// Las hojas 1 y 2 de Métricas y del Informe anual (spec 2026-11-05-metricas-pdf-apaisado, 5)
describe('la hoja del circuito y la de los resultados', () => {
  const generar = (datos) => renderMetricas(datos);

  it('la solapa: el nombre de cada gestión y su frase; la externa llena (letra blanca) y la interna hueca (letra en la tinta)', async () => {
    const colores = await conColores(() => generar(metricasDeLosCasos()));
    const colorDe = (t) => colores.find(c => c.texto === t)?.color;
    assert.equal(colorDe('GESTIÓN EXTERNA'), JSON.stringify('#FFFFFF'));
    assert.equal(colorDe('GESTIÓN INTERNA'), JSON.stringify('#1F2933'));
    const [primera] = lineasPorHoja(await generar(metricasDeLosCasos()));
    for (const t of ['La DGMIT y la DA mandan la nota formal; el área prepara los datos.', 'La DGMIT y la DIT hacen el relevamiento.']) {
      assert.ok(primera.includes(t), `falta "${t}"`);
    }
    // Los dos paneles, de todo el ancho, uno debajo del otro, y entre los dos gestiones, más que el aire de la base
    const { bloques } = await diagramacion(() => generar(metricasDeLosCasos()));
    const paneles = bloques.filter(b => b.hoja === 0 && b.x1 - b.x0 > CONTENIDO_APAISADO - 2);
    assert.equal(paneles.length, 2, JSON.stringify(bloques));
    assert.ok(paneles[1].y0 - paneles[0].y1 >= 17 + 18 - 0.01, 'la solapa y el aire entre las dos gestiones');
  });

  // Spec 2026-11-07-metricas-cajones-y-ciclos, 6: en cada gestión, primero lo que salió de los cajones (las notas DGMIT pendientes de carga y los
  // ciclos abiertos sin datos registrados) y después las de siempre
  it('las aclaraciones no van debajo del circuito: van en «Cómo se cuenta», con las palabras del servidor y el nombre de su gestión', async () => {
    const ORDEN = ['pendientes', 'en_curso', 'ya_vencidos', 'fuente_publica', 'no_requieren_nota'];
    for (const [donde, datos, renderizar] of [['Métricas', metricasDeLosCasos({ mapa: conNotaDgmit() }), generar],
      ['Métricas, sin notas DGMIT', metricasDeLosCasos(), generar], ['el Informe', fotoDeLosCasos(2026, conNotaDgmit()), (foto) => renderInforme({ foto })]]) {
      const textos = (g) => ORDEN.map(clave => datos.vista.circuito.aclaraciones[g][clave]?.texto).filter(Boolean);
      const hojas = lineasPorHoja(await renderizar(datos));
      const segunda = hojas[1].join(' ');
      const como = segunda.slice(segunda.indexOf('CÓMO SE CUENTA'));
      for (const g of ['externa', 'interna']) {
        assert.ok(textos(g).length > 1, `${donde}: ${g}`);
        const desde = como.indexOf(`GESTIÓN ${g.toUpperCase()}`);
        const posiciones = textos(g).map(t => como.indexOf(t, desde));
        textos(g).forEach((t, k) => {
          assert.ok(!hojas[0].join(' ').includes(t), `${donde}: no va debajo del circuito: ${t}`);
          assert.ok(posiciones[k] > desde, `${donde}: falta en «Cómo se cuenta», en su gestión: ${t}`);
        });
        assert.deepEqual([...posiciones].sort((a, b) => a - b), posiciones, `${donde}, ${g}: en su orden`);
      }
      // Las de la externa: los pendientes primero
      assert.ok(como.indexOf(datos.vista.circuito.aclaraciones.externa.pendientes.texto) < como.indexOf(datos.vista.circuito.aclaraciones.externa.ya_vencidos.texto), donde);
      assert.ok(como.indexOf('GESTIÓN EXTERNA') !== -1 && como.indexOf('GESTIÓN EXTERNA') < como.indexOf('GESTIÓN INTERNA'), como);
    }
    const datos = metricasDeLosCasos();
    const hojas = lineasPorHoja(await generar(datos));
    const segunda = hojas[1].join(' ');
    const como = segunda.slice(segunda.indexOf('CÓMO SE CUENTA'));
    // Sin ningún ciclo en curso, esa línea no va (la externa sin notas DGMIT)
    assert.equal(datos.vista.circuito.aclaraciones.externa.en_curso.texto, '');
    assert.doesNotMatch(como.slice(como.indexOf('GESTIÓN EXTERNA'), como.indexOf('GESTIÓN INTERNA')), /datos registrados/);
    // Una foto de antes de esas claves (Review Focus 5): las de siempre, sin las nuevas, y nada tira
    const vieja = metricasDeLosCasos({ mapa: conNotaDgmit() });
    const { externa, interna } = vieja.vista.circuito.aclaraciones;
    const [pendientes, enCursoExterna, enCursoInterna] = [externa.pendientes.texto, externa.en_curso.texto, interna.en_curso.texto];
    delete externa.pendientes;
    delete externa.en_curso;
    delete interna.en_curso;
    const deLaVieja = lineasPorHoja(await generar(vieja))[1].join(' ');
    for (const t of [pendientes, enCursoExterna, enCursoInterna]) assert.ok(t && !deLaVieja.includes(t), t);
    for (const t of [externa.ya_vencidos.texto, interna.ya_vencidos.texto]) assert.ok(deLaVieja.includes(t), t);
    // Una gestión sin aclaraciones no lleva su nombre; sin ninguna, el recuadro dice solo el texto de siempre
    const sinInterna = metricasDeLosCasos();
    sinInterna.vista.circuito.aclaraciones.interna = {};
    const conUna = lineasPorHoja(await generar(sinInterna))[1];
    assert.ok(conUna.includes('GESTIÓN EXTERNA') && !conUna.includes('GESTIÓN INTERNA'), conUna.join(' | '));
    const sinNinguna = metricasDeLosCasos();
    sinNinguna.vista.circuito.aclaraciones = {};
    const sinNada = lineasPorHoja(await generar(sinNinguna))[1];
    assert.ok(sinNada.includes('CÓMO SE CUENTA') && !sinNada.includes('GESTIÓN EXTERNA') && !sinNada.includes('GESTIÓN INTERNA'), sinNada.join(' | '));
  });

  it('la píldora va arriba a la derecha sin tocar el rótulo, también cortada; de dónde sale no le suma alto a la hoja', async () => {
    const delPanel = async (datos) => {
      const d = await diagramacion(() => generar(datos));
      return { ...d, panel: d.bloques.find(b => b.hoja === 0 && b.x1 - b.x0 > CONTENIDO_APAISADO - 2) };
    };
    const enVivo = await delPanel(metricasDeLosCasos());
    const pildora = enVivo.bloques.find(b => b.hoja === 0 && b.y1 < enVivo.panel.y0);
    assert.ok(Math.abs(pildora.x1 - (IZQUIERDA + CONTENIDO_APAISADO)) < 0.01, JSON.stringify(pildora));
    const rotulo = enVivo.textos.find(t => t.texto.startsWith('MÉTRICAS · AÑO'));
    assert.ok(pildora.x0 > rotulo.x1, 'a la derecha del rótulo');
    // Un año cerrado dice de dónde sale, a la derecha del título: el primer panel queda en el mismo lugar
    const cerrado = await delPanel(anioCerrado(true));
    assert.equal(cerrado.panel.y0, enVivo.panel.y0);
    const sale = cerrado.textos.find(t => t.texto.startsWith('Sale de la foto'));
    assert.ok(sale.x1 <= IZQUIERDA + CONTENIDO_APAISADO + 0.01 && sale.y1 < cerrado.panel.y0, JSON.stringify(sale));
    verificarDiagramacion(cerrado);
    // Con muchos destildados, se corta con «…» y sigue sin tocar el rótulo
    const datos = metricasDeLosCasos();
    datos.sin_titulos = Array.from({ length: 12 }, (_, i) => `Un dataset con un título bastante largo, el número ${i + 1}`);
    const largo = await delPanel(datos);
    const cortada = largo.bloques.find(b => b.hoja === 0 && b.y1 < largo.panel.y0);
    const rotuloLargo = largo.textos.find(t => t.texto.startsWith('MÉTRICAS · AÑO'));
    assert.ok(cortada.x0 > rotuloLargo.x1, JSON.stringify(cortada));
    assert.ok(largo.textos.some(t => t.texto.startsWith('Mediana en días corridos y hábiles · calculado') && t.texto.endsWith('…')));
    verificarDiagramacion(largo);
  });

  it('el Portal mide lo justo y las demás columnas son iguales dentro de cada gestión, en las cuatro combinaciones', async () => {
    const pasos = (xs) => xs.slice(1).map((x, i) => x - xs[i]);
    for (const estadistico of ['mediana', 'promedio']) {
      for (const dias of ['habiles', 'corridos']) {
        const [primera] = textosPorHoja(await generar(metricasDeLosCasos({ estadistico, dias, mapa: conNotaDgmit() })));
        const de = (nombre) => primera.filter(t => t.texto === nombre).map(t => t.x);
        const [avisoE, avisoI] = de('Aviso anticipado');
        const [cargaE, cargaI] = de('Preparación y carga');
        const externa = pasos([avisoE, de('Redacción y entrega de nota')[0], de('Respuesta del área')[0], cargaE]);
        const interna = pasos([avisoI, de('Producción del relevamiento')[0], cargaI]);
        for (const paso of [...externa, ...interna.map(p => p * 0)]) assert.ok(paso === 0 || Math.abs(paso - externa[0]) < 0.01, `externa: ${externa}`);
        assert.ok(Math.abs(interna[0] - interna[1]) < 0.01, `interna: ${interna}`);
        assert.ok(interna[0] > externa[0], 'en la interna, las tres son más anchas');
        // El Portal, en el mismo lugar en las dos, y su rol entero en un renglón
        const [portalE, portalI] = de('Portal');
        assert.ok(Math.abs(portalE - portalI) < 0.01);
        assert.equal(de('Datos publicados').length, 2);
      }
    }
  });

  // Spec 2026-11-07-metricas-cajones-y-ciclos, 6 (decisión 8: el usuario pidió las tarjetas en 8,6 pt, el primer escalón). Los escalones no
  // cambian: va el más grande que entra, y un año con más texto puede bajar de escalón
  it('la letra: la más grande con la que las dos gestiones entran en la hoja, y más chica si una tarjeta crece', async () => {
    const tamanoDeLaCifra = (primera, valor) => primera.find(t => t.texto === valor)?.tamano;
    const tamanoDe = (primera, valor) => primera.find(t => t.texto.startsWith(valor))?.tamano;
    // Con las notas DGMIT cargadas, sin el orientativo, las dos en la hoja 1 con la letra más grande: la cifra en 21 pt y el resto de la
    // tarjeta en 8,6
    const conNotas = sinElOrientativo(conRespuestaConCifra());
    const [primera] = textosPorHoja(await generar(conNotas));
    assert.ok(primera.some(t => t.texto === 'GESTIÓN INTERNA'), 'las dos gestiones juntas');
    assert.equal(tamanoDeLaCifra(primera, '83'), 21);
    for (const t of ['Se cuenta desde', '(83 días hábiles)', 'mediana de 139 ciclos']) assert.equal(tamanoDe(primera, t), 8.6, t);
    verificarDiagramacion(await diagramacion(() => generar(conNotas)));
    // Con el orientativo en la respuesta del área y en la producción (dos ciclos), su tarjeta suma un renglón y la letra baja un escalón: las
    // dos siguen juntas
    for (const datos of [conRespuestaConCifra(), metricasDeLosCasos()]) {
      const [conOrientativo] = textosPorHoja(await generar(datos));
      assert.ok(conOrientativo.some(t => t.texto === 'GESTIÓN INTERNA'), 'las dos gestiones juntas');
      assert.equal(tamanoDeLaCifra(conOrientativo, datos.circuito_en_corridos.externa.find(t => t.clave === 'aviso').cifra.texto), 19);
    }
    // Lo más alto que entra en la hoja, con la más chica
    const [alto] = textosPorHoja(await generar(conTodoAlto()));
    assert.ok(alto.some(t => t.texto === 'GESTIÓN INTERNA'), 'las dos gestiones juntas');
    assert.equal(tamanoDeLaCifra(alto, '53'), 17);
    // Si con la más chica tampoco entran, la interna pasa entera a la hoja siguiente y nada se pisa
    const muchoMas = conTodoAlto({ porQue: POR_QUE_LARGO });
    const delMucho = textosPorHoja(await generar(muchoMas));
    assert.ok(delMucho[0].some(t => t.texto === 'GESTIÓN EXTERNA') && !delMucho[0].some(t => t.texto === 'GESTIÓN INTERNA'));
    assert.ok(delMucho[1].some(t => t.texto === 'GESTIÓN INTERNA') && delMucho[1].some(t => t.texto === 'Producción del relevamiento'));
    assert.equal(tamanoDeLaCifra(delMucho[0], '53'), 17);
    assert.deepEqual(lineasPorHoja(await generar(muchoMas)).slice(0, 2).flat().filter(l => l.endsWith('…')), [], 'nada se corta');
    verificarDiagramacion(await diagramacion(() => generar(muchoMas)));
  });

  // Spec 2026-11-07-metricas-cajones-y-ciclos, 3: la frase de cada tramo, hasta 4 renglones y nunca cortada, con cualquier escalón y en la columna
  // más angosta (la externa: la de la redacción)
  it('las cinco frases van enteras en los tres escalones, en la columna más angosta', async () => {
    for (const [letra, armar] of POR_ESCALON) {
      for (const [clave, frase] of Object.entries(COMO_SE_CUENTA)) {
        const datos = armar();
        datos.circuito_en_corridos.externa.find(t => t.clave === 'tramite').como_se_cuenta = frase;
        const pdf = await generar(datos);
        const [primera] = textosPorHoja(pdf);
        assert.equal(primera[primera.findIndex(t => t.texto === 'Aviso anticipado') + 1].tamano, letra, `${letra}, ${clave}`);
        const [lineas] = lineasPorHoja(pdf);
        assert.deepEqual(lineas.filter(l => l.endsWith('…')), [], `${letra}, ${clave}`);
        // Las líneas de la tarjeta de la redacción, de su nombre a su insignia
        const desde = lineas.indexOf('Redacción y entrega de nota');
        const tarjeta = lineas.slice(desde + 1, lineas.indexOf('DGMIT y DA', desde)).join(' ');
        assert.ok(tarjeta.includes(frase), `${letra}, ${clave}: ${tarjeta}`);
      }
    }
  });

  // Spec 2026-11-07-metricas-cajones-y-ciclos, 3 y 6: la hoja 1 de Métricas y del Informe anual
  it('cada tarjeta lleva su frase entera, salvo el aviso con su línea; ninguna, los pendientes, los en curso ni «Se cuenta hasta…»', async () => {
    for (const [donde, datos, renderizar] of [
      ['Métricas', metricasDeLosCasos(), generar], ['Métricas, con una nota DGMIT', metricasDeLosCasos({ mapa: conNotaDgmit(), estadistico: 'promedio' }), generar],
      ['Métricas, con las notas cargadas', conRespuestaConCifra(), generar], ['el Informe', fotoDeLosCasos(2026), (foto) => renderInforme({ foto })],
      ['el Informe, con una nota DGMIT', fotoDeLosCasos(2026, conNotaDgmit()), (foto) => renderInforme({ foto })]
    ]) {
      const [primera] = lineasPorHoja(await renderizar(datos));
      const texto = primera.join(' ');
      const tramos = ['externa', 'interna'].flatMap(g => datos.circuito_en_corridos[g]);
      for (const frase of new Set(tramos.map(t => t.como_se_cuenta))) {
        const conLinea = (t) => t.cifra !== null && typeof t.anticipacion_texto === 'string' && t.anticipacion_texto !== '';
        const veces = tramos.filter(t => t.como_se_cuenta === frase && !conLinea(t)).length;
        assert.equal(texto.split(frase).length - 1, veces, `${donde}: ${frase}`);
      }
      assert.ok(tramos.filter(t => t.cifra !== null).length >= 3, donde);
      for (const t of ['Se cuenta hasta que se registra', 'sin datos registrados todavía', 'pendientes de carga']) assert.ok(!texto.includes(t), `${donde}: ${t}`);
      for (const t of tramos) assert.ok(!texto.includes(t.desde_hasta), `${donde}: ${t.desde_hasta}`);
      assert.deepEqual(primera.filter(l => l.endsWith('…')), [], donde);
    }
  });

  // Spec 2026-11-07-metricas-cajones-y-ciclos, 6 y 7 (Review Focus 5): el paréntesis es el del tramo; una foto sin esa clave lo saca, como antes, de
  // la otra vista; y sin la frase, «desde → hasta»
  it('el paréntesis sale de habiles_texto; sin él, de la otra vista; sin la frase, «desde → hasta»', async () => {
    const tramite = (datos) => datos.circuito_en_corridos.externa.find(t => t.clave === 'tramite');
    const tarjeta = async (datos) => {
      const [lineas] = lineasPorHoja(await generar(datos));
      const desde = lineas.indexOf('Redacción y entrega de nota');
      return lineas.slice(desde + 1, lineas.indexOf('DGMIT y DA', desde));
    };
    const conNota = metricasDeLosCasos({ mapa: conNotaDgmit() });
    const { cifra, habiles_texto: suyo } = tramite(conNota);
    const deLaOtra = textoDeHabiles(cifra, conNota.circuito_en_habiles.externa.find(t => t.clave === 'tramite').cifra);
    assert.equal(suyo, deLaOtra);
    assert.deepEqual((await tarjeta(conNota)).slice(0, 4), [cifra.texto, cifra.unidad, suyo, cifra.debajo]);
    // Lo que manda el tramo, aunque la otra vista diga otra cosa
    tramite(conNota).habiles_texto = '(99 días hábiles)';
    assert.deepEqual((await tarjeta(conNota)).slice(0, 4), [cifra.texto, cifra.unidad, '(99 días hábiles)', cifra.debajo]);
    // '' es nada
    tramite(conNota).habiles_texto = '';
    assert.deepEqual((await tarjeta(conNota)).slice(0, 3), [cifra.texto, cifra.unidad, cifra.debajo]);
    // Sin la clave, de la otra vista
    delete tramite(conNota).habiles_texto;
    assert.deepEqual((await tarjeta(conNota)).slice(0, 4), [cifra.texto, cifra.unidad, deLaOtra, cifra.debajo]);
    // Sin la frase, «desde → hasta», como en una foto vieja
    assert.ok((await tarjeta(conNota)).join(' ').includes(COMO_SE_CUENTA.tramite));
    delete tramite(conNota).como_se_cuenta;
    const vieja = await tarjeta(conNota);
    assert.ok(vieja.includes('Del aviso a la nota en el área'), vieja.join(' | '));
    assert.ok(!vieja.join(' ').includes('Se cuenta desde'), vieja.join(' | '));
    verificarDiagramacion(await diagramacion(() => generar(conNota)));
  });

  it('nada se pisa ni se sale, en Métricas y en el Informe, con mediana y promedio', async () => {
    for (const estadistico of ['mediana', 'promedio']) {
      const conElEstadistico = (datos) => ({ ...datos, estadistico });
      for (const [titulo, armar] of [...POR_ESCALON.map(([letra, armar]) => [`letra ${letra}`, armar]), ['sin notas', () => metricasDeLosCasos({ estadistico })],
        ['con una nota DGMIT', () => metricasDeLosCasos({ estadistico, mapa: conNotaDgmit() })], ['todo alto, la interna en otra hoja', () => conTodoAlto({ porQue: POR_QUE_LARGO })],
        ['con todos los textos y cifras de cuatro cifras', conCircuitoCompleto]]) {
        const datos = conElEstadistico(armar());
        verificarDiagramacion(await diagramacion(() => generar(datos)));
        const foto = conElEstadistico({ ...fotoDeLosCasos(2026), vista: datos.vista, circuito_en_corridos: datos.circuito_en_corridos, circuito_en_habiles: datos.circuito_en_habiles });
        verificarDiagramacion(await diagramacion(() => renderInforme({ foto })));
        const todo = lineasPorHoja(await renderInforme({ foto })).flat();
        assert.ok(!todo.some(l => /NaN|null|undefined/.test(l)), `${estadistico}, ${titulo}`);
      }
    }
  });

  // Spec 2026-11-06-metricas-anticipacion-y-corridos, 5 y 6. Los números a mano son inventados
  describe('primero los días corridos', () => {
    const cifra = (texto, unidad, en_el_dia = false) => ({ texto, unidad, en_el_dia });
    const esParentesis = (l) => /^\((\d+ días? hábil(es)?|En el día, en días hábiles)\)$/.test(l);
    const delTramo = (circuito, gestion, clave) => circuito[gestion].find(t => t.clave === clave);
    // Cada etapa de la hoja, en el orden en que se dibuja: el tramo de cada vista
    const etapas = (datos) => ['externa', 'interna'].flatMap(g => datos.circuito_en_corridos[g].map(t => [t, delTramo(datos.circuito_en_habiles, g, t.clave)]));

    it('textoDeHabiles: cada caso de la spec', () => {
      assert.equal(textoDeHabiles(cifra('83', 'días corridos'), cifra('53', 'días hábiles')), '(53 días hábiles)');
      assert.equal(textoDeHabiles(cifra('1', 'día corrido'), cifra('1', 'día hábil')), '(1 día hábil)');
      assert.equal(textoDeHabiles(cifra('En el día', '', true), cifra('En el día', '', true)), '');
      assert.equal(textoDeHabiles(cifra('3', 'días corridos'), cifra('En el día', '', true)), '(En el día, en días hábiles)');
      assert.equal(textoDeHabiles(null, cifra('53', 'días hábiles')), '');
      assert.equal(textoDeHabiles(cifra('83', 'días corridos'), null), '');
      // Es la de las reglas: el PDF la importa de ahí y la vuelve a exportar
      assert.equal(textoDeHabiles, textoDeHabilesDeLasReglas);
    });

    it('la hoja 1 es igual con los dos selectores', async () => {
      const sinElPie = (textos) => textos.filter(t => !/ · Hoja \d+ de \d+$/.test(t.texto));
      for (const estadistico of ['mediana', 'promedio']) {
        const [habiles, corridos] = await Promise.all(['habiles', 'corridos'].map(async (dias) => sinElPie(textosPorHoja(await generar(metricasDeLosCasos({ estadistico, dias, mapa: conNotaDgmit() })))[0])));
        assert.ok(habiles.length > 0, estadistico);
        assert.deepEqual(habiles, corridos, estadistico);
      }
    });

    // Spec 2026-11-07-metricas-cajones-y-ciclos, 4: sin selector de días, «Cómo se cuenta» empieza con la oración de los días, la de la
    // bajada de la pestaña (TEXTOS_DE_LA_PESTANA.bajada), con cualquier unidad que traigan los datos
    it('«Cómo se cuenta» empieza con los días corridos y, entre paréntesis, hábiles', async () => {
      assert.equal(TEXTOS_DE_LA_PESTANA.bajada, 'Los días van corridos y, entre paréntesis, hábiles: de lunes a viernes, sin feriados ni días no laborables.');
      const pdfs = [['Métricas, en hábiles', generar(metricasDeLosCasos({ dias: 'habiles' }))], ['Métricas', generar(metricasDeLosCasos())],
        ['el Informe', renderInforme()]];
      for (const [donde, pdf] of pdfs) {
        const lineas = lineasPorHoja(await pdf).find((hoja) => hoja.includes('CÓMO SE CUENTA'));
        const como = lineas.slice(lineas.indexOf('CÓMO SE CUENTA') + 1).join(' ');
        assert.ok(como.startsWith(`${TEXTOS_DE_LA_PESTANA.bajada} ${TEXTOS_DE_LA_PESTANA.pieDelCircuito} `), `${donde}: ${como}`);
        assert.doesNotMatch(lineas.join(' '), /Los días son (hábiles|corridos)|Días corridos/, donde);
      }
    });

    it('la cifra grande va en corridos y debajo los hábiles, con el estadístico que se pidió', async () => {
      for (const estadistico of ['mediana', 'promedio']) {
        const datos = metricasDeLosCasos({ estadistico, mapa: conNotaDgmit() });
        const [primera] = lineasPorHoja(await generar(datos));
        let desde = 0;
        let conCifra = 0;
        for (const [t, h] of etapas(datos)) {
          const i = primera.indexOf(t.nombre, desde);
          assert.ok(i !== -1, `falta "${t.nombre}" en ${primera.join(' | ')}`);
          desde = i + 1;
          if (t.cifra === null) continue;
          conCifra += 1;
          assert.ok(t.cifra.debajo.startsWith(estadistico), t.cifra.debajo);
          // En el aviso, la unidad va en la frase y los rótulos antes del estadístico: la línea no se escribe
          const esperado = (t.anticipacion_texto
            ? [t.cifra.texto, t.anticipacion_texto, textoDeHabiles(t.cifra, h.cifra), 'aviso', 'vencimiento', t.cifra.debajo]
            : [t.cifra.texto, t.cifra.unidad, textoDeHabiles(t.cifra, h.cifra), t.cifra.debajo]).filter(Boolean);
          assert.deepEqual(primera.slice(i + 1, i + 1 + esperado.length), esperado, `${estadistico}, ${t.nombre}`);
        }
        assert.ok(conCifra > 3, `${conCifra} etapas con cifra`);
      }
      // Debajo de «En el día» va el estadístico en corridos, y los hábiles no van
      const [primera] = lineasPorHoja(await generar(metricasDeLosCasos()));
      const i = primera.indexOf('En el día');
      assert.deepEqual(primera.slice(i, i + 2), ['En el día', 'mediana en días corridos'], primera.join(' | '));
    });

    it('con corridos y 0 hábiles, lo dice debajo de la cifra', async () => {
      const datos = metricasDeLosCasos();
      const tramo = delTramo(datos.circuito_en_corridos, 'externa', 'aviso');
      tramo.cifra = { ...tramo.cifra, valor: 3, texto: '3', unidad: 'días corridos', debajo: 'mediana de 9 ciclos', en_el_dia: false };
      Object.assign(delTramo(datos.circuito_en_habiles, 'externa', 'aviso'), { cifra: { ...tramo.cifra, valor: 0, texto: 'En el día', unidad: '', en_el_dia: true } });
      const [primera] = lineasPorHoja(await generar(conLosParentesis(datos)));
      const i = primera.indexOf('Aviso anticipado');
      assert.deepEqual(primera.slice(i + 1, i + 7), ['3', 'días corridos de anticipación', '(En el día, en días hábiles)', 'aviso', 'vencimiento', 'mediana de 9 ciclos']);
    });

    it('los hábiles van pegados a la cifra y el espacio va antes del estadístico', async () => {
      const datos = metricasDeLosCasos({ mapa: conNotaDgmit() });
      const [primera] = textosPorHoja(await generar(datos));
      // Una etapa que no es la del aviso: esa va con su cajón
      const tramite = delTramo(datos.circuito_en_corridos, 'externa', 'tramite').cifra;
      const parentesis = textoDeHabiles(tramite, delTramo(datos.circuito_en_habiles, 'externa', 'tramite').cifra);
      const i = primera.findIndex(t => t.texto === parentesis);
      assert.ok(i > 1, parentesis);
      const [numero, unidad, habiles, estadistico] = primera.slice(i - 2, i + 2);
      assert.deepEqual([numero.texto, unidad.texto, estadistico.texto], [tramite.texto, tramite.unidad, tramite.debajo]);
      // `base` se mide desde abajo
      assert.ok(numero.base - habiles.base < habiles.base - estadistico.base, `${numero.base} ${habiles.base} ${estadistico.base}`);
      assert.equal(numero.base, unidad.base, 'la unidad, en la línea de la cifra');
      verificarDiagramacion(await diagramacion(() => generar(datos)));
    });

    it('la tarjeta mide lo mismo con la cifra y los hábiles juntos', () => {
      const dibujadas = [];
      const pieza = (nombre, alto) => ({ alto, dibujar: (y, x) => dibujadas.push([nombre, y, x]) });
      const grupo = grupoDeLaCifra(pieza('cifra', 24), pieza('hábiles', 10), { cifra: 21 });
      // Lo mismo que las dos apiladas, con el punto que hay entre dos piezas
      assert.equal(grupo.alto, 24 + 10 + 1);
      grupo.dibujar(100, 50);
      assert.deepEqual(dibujadas, [['cifra', 100, 50], ['hábiles', 100 + 24 - 21 * 0.2, 50]]);
      // Sin hábiles, la cifra sola
      assert.equal(grupoDeLaCifra(pieza('cifra', 24), null, { cifra: 21 }).alto, 24);
    });

    it('la solapa y la píldora dicen las dos unidades', async () => {
      for (const [estadistico, nombre] of [['mediana', 'Mediana'], ['promedio', 'Promedio']]) {
        for (const dias of ['habiles', 'corridos']) {
          const datos = metricasDeLosCasos({ estadistico, dias });
          const [primera] = lineasPorHoja(await generar(datos));
          assert.equal(primera.filter(l => l === `${nombre} en días corridos y hábiles`).length, 2, `${estadistico}, ${dias}`);
          assert.ok(primera.includes(`${nombre} en días corridos y hábiles · con todos los datasets`), primera.join(' | '));
          assert.equal(textoDeLaPildora(datos), `${nombre} en días corridos y hábiles · con todos los datasets`);
        }
      }
      const sinUno = metricasDeLosCasos({ sin: [11] });
      assert.equal(textoDeLaPildora(sinUno), `Mediana en días corridos y hábiles · calculado sin 1 dataset: ${sinUno.sin_titulos[0]}`);
    });

    // Sin una de las dos vistas (una foto sin esa combinación), la hoja dibuja la de los datos. El paréntesis es el de cada tramo (habiles_texto, spec
    // 2026-11-07-metricas-cajones-y-ciclos, 6): una foto de antes de esa clave, sin la otra vista, no tiene paréntesis
    it('sin una de las dos vistas no tira: lo elegido; el paréntesis, solo el del tramo', async () => {
      const sinLosHabiles = (datos) => {
        for (const g of ['externa', 'interna']) {
          for (const t of datos.vista.circuito[g]) {
            delete t.habiles;
            delete t.habiles_texto;
          }
        }
        return datos;
      };
      const controlar = async (datos, renderizar, unidad, pildora) => {
        const [primera] = lineasPorHoja(await renderizar(datos));
        const aviso = delTramo(datos.vista.circuito, 'externa', 'aviso').cifra;
        const i = primera.indexOf('Aviso anticipado');
        assert.deepEqual(primera.slice(i + 1, i + 6), [aviso.texto, `${unidad} de anticipación`, 'aviso', 'vencimiento', aviso.debajo], primera.join(' | '));
        assert.equal(aviso.unidad, unidad);
        assert.deepEqual(primera.filter(esParentesis), []);
        assert.equal(primera.filter(l => l === `Mediana en ${unidad}`).length, 2, primera.join(' | '));
        assert.ok(primera.includes(pildora), primera.join(' | '));
        // Los en curso no van en la hoja 1: están en «Cómo se cuenta»
        assert.doesNotMatch(primera.join(' '), /sin datos registrados/);
        verificarDiagramacion(await diagramacion(() => renderizar(datos)));
      };
      const conTodos = (unidad) => `Mediana en ${unidad} · con todos los datasets`;
      // Lo elegido es la vista en días corridos, la que manda siempre el servidor (spec 2026-11-07-metricas-cajones-y-ciclos, 4)
      for (const falta of ['circuito_en_habiles', 'circuito_en_corridos']) {
        const sinCampo = sinLosHabiles(metricasDeLosCasos());
        delete sinCampo[falta];
        await controlar(sinCampo, generar, 'días corridos', conTodos('días corridos'));
        // Lo que da circuitosDeLaFoto sin esa combinación
        await controlar(sinLosHabiles({ ...metricasDeLosCasos(), [falta]: null }), generar, 'días corridos', conTodos('días corridos'));
        // Con una sola gestión, tampoco se combinan
        await controlar(sinLosHabiles({ ...metricasDeLosCasos(), [falta]: { externa: [] } }), generar, 'días corridos', conTodos('días corridos'));
        assert.equal(textoDeLaPildora({ ...metricasDeLosCasos(), [falta]: null }), conTodos('días corridos'));
        // Con datos en días hábiles (el PDF dibuja lo que le llega), en hábiles: su habiles_texto es ''
        await controlar({ ...metricasDeLosCasos({ dias: 'habiles' }), [falta]: null }, generar, 'días hábiles', conTodos('días hábiles'));
        // El Informe anual, igual
        const foto = sinLosHabiles({ ...fotoDeLosCasos(2026), [falta]: null });
        await controlar(foto, (datos) => renderInforme({ foto: datos }), 'días corridos', conTodos('días corridos'));
      }
      // Con habiles_texto, el paréntesis es el del tramo aunque falte la otra vista
      for (const [armar, renderizar] of [[() => metricasDeLosCasos(), generar], [() => fotoDeLosCasos(2026), (datos) => renderInforme({ foto: datos })]]) {
        const conSuParentesis = { ...armar(), circuito_en_habiles: null };
        const aviso = delTramo(conSuParentesis.vista.circuito, 'externa', 'aviso');
        assert.match(aviso.habiles_texto, /^\(\d+ días hábiles\)$/);
        const [primera] = lineasPorHoja(await renderizar(conSuParentesis));
        const i = primera.indexOf('Aviso anticipado');
        assert.deepEqual(primera.slice(i + 1, i + 4), [aviso.cifra.texto, 'días corridos de anticipación', aviso.habiles_texto]);
      }
    });

    // Sin `dias`, los dos PDF caen a los días corridos, los que pide siempre el servidor (spec 2026-11-07-metricas-cajones-y-ciclos, 4): con las
    // dos vistas y sin la de hábiles, donde la solapa y la píldora dicen la unidad de lo que llegó
    it('sin `dias`, el PDF de Métricas y el Informe anual salen igual que con los días corridos', async () => {
      const sinDias = ({ dias, ...resto }) => resto;
      for (const otra of [{}, { circuito_en_habiles: null }]) {
        const datos = { ...metricasDeLosCasos(), ...otra };
        assert.equal(datos.dias, 'corridos');
        assert.deepEqual(contenidoPorHoja(await generar(sinDias(datos))), contenidoPorHoja(await generar(datos)), JSON.stringify(otra));
        const foto = { ...fotoDeLosCasos(2026), ...otra };
        assert.equal(foto.dias, 'corridos');
        assert.deepEqual(contenidoPorHoja(await renderInforme({ foto: sinDias(foto) })), contenidoPorHoja(await renderInforme({ foto })), JSON.stringify(otra));
      }
    });

    // Los en curso salen de la hoja 1 (spec 2026-11-07-metricas-cajones-y-ciclos, 6): van en «Cómo se cuenta», con las dos unidades, en el texto
    // que arma el servidor (aclaraciones.<gestión>.en_curso)
    it('los en curso van en «Cómo se cuenta», con los dos; en la hoja 1, no', async () => {
      for (const estadistico of ['mediana', 'promedio']) {
        for (const [donde, datos, renderizar] of [['Métricas', metricasDeLosCasos({ estadistico, mapa: conNotaDgmit() }), generar],
          ['el Informe', fotoDeLosCasos(2026, conNotaDgmit()), (foto) => renderInforme({ foto })]]) {
          if (donde === 'el Informe' && estadistico === 'promedio') continue;
          const hojas = lineasPorHoja(await renderizar(datos));
          const como = hojas.find(lineas => lineas.includes('CÓMO SE CUENTA')).join(' ');
          for (const [g, clave] of [['externa', 'respuesta'], ['interna', 'produccion']]) {
            const corrido = delTramo(datos.circuito_en_corridos, g, clave);
            const habil = delTramo(datos.circuito_en_habiles, g, clave);
            assert.ok(corrido.en_curso && habil.en_curso, `${donde} ${g}`);
            const { texto } = datos.vista.circuito.aclaraciones[g].en_curso;
            // «hace 256 días corridos (178 hábiles, mediana)»: lo mismo que decía el cajón
            const hace = textoEnCursoDeLosDos(corrido.en_curso, habil.en_curso, datos.estadistico).replace(/^\d+ sin datos registrados todavía, /, '');
            assert.ok(texto.includes(hace), `${texto} / ${hace}`);
            assert.ok(como.includes(texto), `${donde}, ${g}: ${como}`);
            assert.ok(!hojas[0].join(' ').includes(texto), `${donde}, ${g}`);
          }
          assert.doesNotMatch(hojas[0].join(' '), /sin datos registrados|no tienen? datos registrados|Se cuenta hasta/, donde);
        }
      }
    });

    it('«Cómo se cuenta» dice lo del aviso', async () => {
      const frase = 'Un tramo cuenta en el año en que terminó; el aviso, en el año de su vencimiento.';
      for (const armar of [() => generar(metricasDeLosCasos()), () => renderInforme()]) {
        const hojas = lineasPorHoja(await armar());
        const hoja = hojas.find(lineas => lineas.includes('CÓMO SE CUENTA'));
        const como = hoja.join(' ');
        assert.ok(como.slice(como.indexOf('CÓMO SE CUENTA')).includes(frase), como);
      }
    });

    it('los hábiles van con el color de su tarjeta', async () => {
      const datos = metricasDeLosCasos({ mapa: conNotaDgmit() });
      const colores = await conColores(() => generar(datos));
      const deLosParentesis = colores.filter(c => esParentesis(c.texto)).map(c => c.color);
      assert.ok(deLosParentesis.length > 0 && deLosParentesis.every(c => ['"#1F2933"', '"#5B4691"', '"#1F6B73"'].includes(c)), JSON.stringify(deLosParentesis));
      assert.ok(deLosParentesis.includes('"#5B4691"'), 'el de la DGMIT, en violeta');
    });

    it('el Informe anual lleva los dos, de lo que guarda la foto', async () => {
      const foto = fotoDeLosCasos(2026);
      const [primera] = lineasPorHoja(await renderInforme({ foto }));
      assert.ok(primera.includes('Mediana en días corridos y hábiles · con todos los datasets'), primera.join(' | '));
      assert.equal(primera.filter(l => l === 'Mediana en días corridos y hábiles').length, 2);
      const aviso = delTramo(foto.circuito_en_corridos, 'externa', 'aviso').cifra;
      const i = primera.indexOf('Aviso anticipado');
      assert.deepEqual(primera.slice(i + 1, i + 4), [aviso.texto, 'días corridos de anticipación', textoDeHabiles(aviso, delTramo(foto.circuito_en_habiles, 'externa', 'aviso').cifra)]);
    });
  });

  it('la lista de los que faltan: con muchísimos, «y N más.» y nada se sale; el motivo, que va al final, no se corta', async () => {
    const muchos = conFaltan(60);
    const hojas = lineasPorHoja(await generar(muchos));
    assert.ok(hojas.flat().some(l => /^y \d+ más\.$/.test(l)), 'dice cuántos más');
    verificarDiagramacion(await diagramacion(() => generar(muchos)));
    const datos = conFaltan(3);
    const titulo = 'Un dataset con el título más largo del registro hasta hoy, de 75 letras nom';
    datos.vista.resultados.cobertura.faltan = [{ titulo, venc: '2026-03-31', motivo: 'se dio de alta con el vencimiento ya cerca' }];
    datos.vista.resultados.textos.cobertura.faltan = 'El que falta:';
    const texto = lineasPorHoja(await generar(datos))[1].join(' ');
    assert.ok(texto.includes('se dio de alta con el vencimiento ya cerca'), texto);
    assert.ok(!lineasPorHoja(await generar(datos))[1].some(l => l.endsWith('…')));
  });

  it('si «Cómo se cuenta» no entra debajo de los resultados, salta con el título repetido; los destildados van debajo de él', async () => {
    const hojas = lineasPorHoja(await generar(conFaltan(30)));
    const k = hojas.findIndex(lineas => lineas.includes('CÓMO SE CUENTA'));
    assert.ok(k >= 2, `hoja ${k + 1}`);
    assert.ok(hojas[k].includes('Resultados del año'));
    assert.ok(hojas[1].includes('Resultados del año') && !hojas[1].includes('CÓMO SE CUENTA'));
    const conDestildados = lineasPorHoja(await generar(metricasDeLosCasos({ sin: [11, 10] }))).flat();
    assert.ok(conDestildados.indexOf('CÓMO SE CUENTA') < conDestildados.findIndex(l => l.startsWith('LOS CASOS DESTILDADOS')));
  });
});

// La hoja del contexto y el trabajo (spec 2026-11-05-metricas-pdf-apaisado, 5 y 6)
describe('la hoja del contexto y el trabajo', () => {
  const posiciones = async (armar) => {
    const { textos } = await diagramacion(armar);
    return (t) => textos.find(c => c.texto === t);
  };

  it('el índice a la izquierda; la antigüedad a su derecha y debajo la doble verificación; todo antes del trabajo', async () => {
    for (const armar of [() => renderMetricas(metricasDeLosCasos()), () => renderInforme()]) {
      const en = await posiciones(armar);
      const indice = en('ÍNDICE DE ACTUALIZACIÓN, MES A MES');
      const antiguedad = en('ANTIGÜEDAD DE LOS VENCIDOS');
      const auditoria = en('DOBLE VERIFICACIÓN');
      const trabajo = en('EL TRABAJO DEL RPAD');
      assert.ok(Math.abs(indice.x0 - IZQUIERDA) < 0.01);
      assert.equal(antiguedad.hoja, indice.hoja);
      assert.equal(antiguedad.y0, indice.y0);
      assert.ok(antiguedad.x0 > indice.x0 + 400, 'a la derecha del índice');
      assert.equal(auditoria.hoja, indice.hoja);
      assert.ok(Math.abs(auditoria.x0 - antiguedad.x0) < 0.01 && auditoria.y0 > antiguedad.y0, 'debajo de la antigüedad');
      assert.equal(trabajo.hoja, indice.hoja);
      assert.ok(trabajo.y0 > auditoria.y0);
    }
  });

  it('sin índice, su texto en la columna izquierda, y la derecha igual', async () => {
    const datos = metricasDeLosCasos();
    datos.contexto.indice_vacio = 'Sin datasets con vencimiento para dibujar el índice';
    const en = await posiciones(() => renderMetricas(datos));
    const vacio = en('Sin datasets con vencimiento para dibujar el índice');
    assert.ok(vacio && Math.abs(vacio.x0 - IZQUIERDA) < 0.01);
    assert.ok(en('ANTIGÜEDAD DE LOS VENCIDOS').x0 > vacio.x1);
    verificarDiagramacion(await diagramacion(() => renderMetricas(datos)));
  });

  it('el pie del índice: Métricas, el de la pestaña, también en un año cerrado; el Informe, el del año cerrado', async () => {
    const delTexto = async (armar) => lineasPorHoja(await armar()).flat().join(' ');
    for (const armar of [() => renderMetricas(metricasDeLosCasos()), () => renderMetricas(anioCerrado(true))]) {
      assert.ok((await delTexto(armar)).includes('y el último, el de hoy (en un año cerrado, el 31/12).'));
    }
    const delInforme = await delTexto(() => renderInforme());
    assert.ok(delInforme.includes('Un punto por el primer día de cada mes, y el último, el 31/12.'), delInforme);
    assert.ok(!delInforme.includes('el de hoy'), delInforme);
  });

  it('con muchas métricas manuales, la tabla corta de hoja apaisada y nada se sale', async () => {
    const datos = metricasDeLosCasos({ manuales: muchasManuales() });
    verificarDiagramacion(await diagramacion(() => renderMetricas(datos)));
    assert.ok(todasDelTamano(await renderMetricas(datos), HOJA_A4_APAISADA));
  });
});

// Las hojas de las áreas (spec 2026-11-05-metricas-pdf-apaisado, 5 y 6)
describe('las hojas de las áreas y los temas', () => {
  const NOMBRE_LARGO = 'Dirección de un área con un nombre larguísimo que ocupa bastante más que una línea de la columna del ranking';
  const conAreas = (n) => {
    const datos = metricasDeLosCasos();
    datos.areas = {
      ranking: Array.from({ length: n }, (_, i) => ({ area: i % 9 === 4 ? `${NOMBRE_LARGO} ${i + 1}` : `Área de prueba ${i + 1}`, total_datasets: 3, al_dia: 2, porcentaje: i % 7 === 6 ? null : 67 })),
      temas: [['Un tema', 53], ['Otro tema con un nombre largo para ver cómo corta', 47]],
      frecuencias: [['Anualmente', 83], ['Cada dos años', 101]],
      vacios: {}
    };
    return datos;
  };

  for (const n of [3, 50, 120]) {
    it(`con ${n} áreas: todas en orden, con su encabezado arriba de cada columna, y temas y frecuencias en la columna libre o en otra hoja`, async () => {
      const datos = conAreas(n);
      const { textos, tamanos } = await diagramacion(() => renderMetricas(datos));
      verificarDiagramacion(await diagramacion(() => renderMetricas(datos)));
      assert.ok(tamanos.every(t => Math.abs(t.ancho - HOJA_A4_APAISADA.ancho) < 0.01));
      const titulo = textos.find(t => t.texto === 'RANKING DE ÁREAS');
      assert.equal(textos.filter(t => t.texto === 'RANKING DE ÁREAS').length, 1, 'la cabeza, solo en la primera hoja');
      // Las filas, leídas por hoja, por columna y de arriba abajo, van de 1 a N
      const delRanking = textos.filter(t => t.hoja >= titulo.hoja && /^\d+$/.test(t.texto) && Number(t.texto) >= 1 && Number(t.texto) <= n
        && (Math.abs(t.x0 - IZQUIERDA) < 0.01 || Math.abs(t.x0 - (IZQUIERDA + (CONTENIDO_APAISADO + 20) / 2)) < 0.01));
      const ordenadas = [...delRanking].sort((a, b) => a.hoja - b.hoja || a.x0 - b.x0 || a.y0 - b.y0);
      assert.deepEqual(ordenadas.map(t => t.texto), Array.from({ length: n }, (_, i) => String(i + 1)));
      // Cada columna con filas tiene su encabezado, arriba de la primera fila
      const columnas = new Set(ordenadas.map(t => `${t.hoja}-${Math.round(t.x0)}`));
      const encabezados = textos.filter(t => t.texto === 'Cumplimiento');
      assert.equal(encabezados.length, columnas.size);
      const deLaBarra = textos.find(t => t.texto === 'DATASETS POR TEMA');
      const ultima = ordenadas.at(-1);
      assert.ok(deLaBarra.hoja > ultima.hoja || (deLaBarra.hoja === ultima.hoja && deLaBarra.x0 > ultima.x0), 'después del ranking, sin encimarse');
      assert.ok(textos.some(t => t.texto === 'DATASETS POR FRECUENCIA'));
    });
  }

  it('el nombre de un área no se corta y lo raro no rompe nada', async () => {
    const todo = lineasPorHoja(await renderMetricas(conAreas(14))).flat();
    assert.deepEqual(todo.filter(l => l.endsWith('…')), []);
    assert.ok(todo.includes('—'), 'sin nada que medir, una raya');
  });

  it('sin ranking, sin temas ni frecuencias: lo que dice el servidor', async () => {
    const datos = metricasDeLosCasos();
    datos.areas = { ranking: [], temas: [], frecuencias: [], vacios: { temas: 'Sin temas cargados en 2026' } };
    const todo = lineasPorHoja(await renderMetricas(datos)).flat();
    for (const t of ['Sin datos de áreas', 'Sin temas cargados en 2026', 'Sin datasets.']) assert.ok(todo.includes(t), `falta "${t}"`);
    verificarDiagramacion(await diagramacion(() => renderMetricas(datos)));
  });

  it('el Informe anual las lleva, con lo que guarda la foto', async () => {
    const foto = fotoDeLosCasos(2026);
    const todo = lineasPorHoja(await renderInforme({ foto, anterior: fotoDeLosCasos(2025) })).flat();
    for (const t of ['RANKING DE ÁREAS', 'DATASETS POR TEMA', 'DATASETS POR FRECUENCIA']) assert.ok(todo.includes(t), `falta "${t}"`);
    for (const { area } of foto.areas.ranking) assert.ok(todo.join(' ').includes(area), area);
    assert.ok(todo.indexOf('RANKING DE ÁREAS') > todo.indexOf('EL TRABAJO DEL RPAD') && todo.indexOf('RANKING DE ÁREAS') < todo.indexOf('COMPARACIÓN CON 2025'));
  });
});

// El nombre de la etapa de la DGMIT y la Dirección Administrativa (28/10/2026): «Redacción y entrega de nota», entero, en la flecha
// del circuito de Métricas y del Informe anual y en el bloque del Ciclo de vida. Ninguna línea dice «trámite» (con tilde: la clave interna, `tramite`, no se escribe)
describe('el nombre de la etapa de la DGMIT y la Dirección Administrativa en los PDF', () => {
  it('ninguna línea dice «trámite»: la hoja 1 de Métricas y del Informe anual y la del Ciclo de vida dicen «Redacción y entrega de nota»', async () => {
    const circuitos = [
      ['Métricas, con una nota DGMIT', () => renderMetricas(metricasDeLosCasos({ mapa: conNotaDgmit() }))],
      ['Informe anual', () => renderInforme()]
    ];
    for (const [donde, armar] of circuitos) {
      const [primera] = lineasPorHoja(await armar());
      assert.ok(!primera.some(l => /trámite/i.test(l)), `${donde}: ${primera.filter(l => /trámite/i.test(l)).join(' | ')}`);
      assert.ok(primera.includes('Redacción y entrega de nota'), `${donde}: ${primera.join(' | ')}`);
    }
    for (const [donde, datos] of [['Ciclo de vida', cicloDeLosCasos()], ['Ciclo de vida, con una nota DGMIT', cicloDeLosCasos({ mapa: conNotaDgmit() })]]) {
      const [externa] = lineasPorHoja(await renderCiclo(datos));
      assert.ok(!externa.some(l => /trámite/i.test(l)), `${donde}: ${externa.filter(l => /trámite/i.test(l)).join(' | ')}`);
      assert.ok(externa.includes('Redacción y entrega de nota'), `${donde}: ${externa.join(' | ')}`);
    }
  });
});

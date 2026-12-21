// Contenido de las Notas Digitales (funciones puras)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  construirNota, construirNotaDeAutorizacion, construirNotaDeAuditoria, textoLeyendaAutorizacion, textoAdelanto, renderHtml, renderTexto, cargoEnTexto,
  renglonesDeFirma, marcasDelVinculo, renglonDeFirmaDe, RENGLON_FIRMA_CONTRATADO, RENGLON_FIRMA_TRANSITORIA
} from '../services/notasDigitalesContenido.js';
import { RPAD_URL } from '../services/emailTemplates.js';
import { CAMPOS_DE_LA_FICHA } from '../services/registroReglas.js';

const config = {
  linea_cc_interna: 'CC. Dir. de Investigación Territorial',
  linea_cc_externa: 'CC. Dir. Administrativa',
  firma_nombre: 'Nombre de Firma',
  firma_cargo: 'Cargo de Firma'
};

// El pedido es el de la selección (Task 11): un anual acumulado que vence el 31/12/2026 pide hasta el corte del 30/11
const PEDIDO = { desde: '2026-01-01', hasta: '2026-11-30', texto: 'Del 01/01/2026 al 30/11/2026' };
// El de uno que venció el 31/10/2026: hasta el corte del 30/09
const PEDIDO_OCTUBRE = { desde: '2026-01-01', hasta: '2026-09-30', texto: 'Del 01/01/2026 al 30/09/2026' };
const dataset = (cambios = {}) => ({
  id: 1, titulo: 'Dataset A', url_dataset: 'https://datos.comodoro.gov.ar/dataset/a', area_id: 10,
  area_nombre: 'Área Uno', frecuencia_nombre: 'Anualmente', ultima_actualizacion: '2025-12-31',
  vencimiento: '2026-12-31', pedido: PEDIDO, informado: null, reiteraciones: 0, antecedente: null, ...cambios
});

const nota = (cambios = {}) => construirNota({
  tipo: 'aviso', gestion: 'interna', numero: 12, anio: 2026, esPrueba: false, fecha: '2026-11-02',
  datasets: [dataset()], areas: [], config, ...cambios
});

const REF = 'Solicitud de gestión de datos para el Portal de Datos Abiertos Municipal';

describe('asunto y número', () => {
  it('aviso interno', () => {
    assert.equal(nota().asunto, `Nota Digital N° 12/26 – Ref.: ${REF} (gestión interna – noviembre 2026)`);
  });

  it('reiteración externa', () => {
    assert.equal(nota({ tipo: 'reiteracion', gestion: 'externa' }).asunto,
      `Nota Digital N° 12/26 – Ref.: Reiteración – ${REF} (gestión externa – noviembre 2026)`);
  });

  it('prueba y vista previa', () => {
    assert.equal(nota({ numero: null, anio: null, esPrueba: true }).asunto,
      `[PRUEBA] Nota Digital N° PRUEBA – Ref.: ${REF} (gestión interna – noviembre 2026)`);
    assert.equal(nota({ numero: null, anio: null }).numeroTexto, 'XX');
  });
});

describe('secciones', () => {
  it('separa próximos y vencidos y omite las vacías', () => {
    const soloProximo = nota();
    assert.deepEqual(soloProximo.secciones.map(s => s.clave), ['proximo']);
    const ambas = nota({ datasets: [dataset(), dataset({ id: 2, titulo: 'Dataset B', vencimiento: '2026-10-31' })] });
    assert.deepEqual(ambas.secciones.map(s => s.clave), ['proximo', 'vencido']);
    assert.equal(ambas.secciones[1].titulo, 'Plazo de actualización vencido');
    assert.equal(ambas.secciones[1].introduccion, 'Los siguientes conjuntos de datos se encuentran con su plazo de actualización vencido:');
  });

  // (spec 2026-10-17-fechas-datasets, 9: el aviso no tiene "Situación"; la reiteración interna sí, en la sexta columna)
  it('calcula la situación al día de la nota', () => {
    const situacion = (vencimiento) => {
      const s = nota({ tipo: 'reiteracion', datasets: [dataset({ vencimiento })] }).secciones[0];
      return s.filas[0].valores[5];
    };
    assert.equal(situacion('2026-12-31'), 'Faltan 59 días');
    assert.equal(situacion('2026-11-03'), 'Falta 1 día');
    assert.equal(situacion('2026-11-02'), 'Vence hoy');
    assert.equal(situacion('2026-10-31'), 'Vencido hace 2 días');
  });

  it('un dataset que vence el día de la nota va en próximos', () => {
    assert.equal(nota({ datasets: [dataset({ vencimiento: '2026-11-02' })] }).secciones[0].clave, 'proximo');
  });

  // Spec 2026-10-17-fechas-datasets, 9 y 18: el aviso tiene 4 columnas (se van "Última actualización", "Situación" y, desde el
  // 18/10/2026, la fecha sugerida de envío) y la reiteración, las 7 de siempre con "Datos solicitados" en lugar de "Última
  // actualización" e "Informado en" al final. Spec 2026-10-20-requiere-nota-y-anexo-reiteracion, 1.5: las externas suman
  // "Requiere nota DGMIT" (el aviso pasa a 5) y la reiteración externa deja "Situación" debajo de la fecha (sigue con 7)
  it('columnas exactas del aviso: 4 en la interna y 5 en la externa, con "Datos solicitados" y sin fecha', () => {
    assert.deepEqual(nota().secciones[0].columnas,
      ['Conjunto de datos', 'Área', 'Frecuencia', 'Datos solicitados']);
    assert.deepEqual(nota({ gestion: 'externa' }).secciones[0].columnas,
      ['Conjunto de datos', 'Área responsable', 'Frecuencia', 'Requiere nota DGMIT', 'Datos solicitados']);
  });

  it('columnas exactas de la reiteración: 7, con "Datos solicitados" y con "Informado en" al final', () => {
    const reiteracion = (gestion) => nota({
      tipo: 'reiteracion', gestion, datasets: [dataset(), dataset({ id: 2, titulo: 'Dataset B', vencimiento: '2026-10-31' })]
    });
    assert.deepEqual(reiteracion('externa').secciones.map(s => s.columnas), [
      ['Conjunto de datos', 'Área responsable', 'Frecuencia', 'Requiere nota DGMIT', 'Datos solicitados', 'Vence', 'Informado en'],
      ['Conjunto de datos', 'Área responsable', 'Frecuencia', 'Requiere nota DGMIT', 'Datos solicitados', 'Venció', 'Informado en']
    ]);
    assert.deepEqual(reiteracion('interna').secciones[1].columnas,
      ['Conjunto de datos', 'Área', 'Frecuencia', 'Datos solicitados', 'Venció', 'Situación', 'Informado en']);
  });

  it('la sección de vencidos de un aviso usa las columnas de la reiteración, y los próximos las del aviso', () => {
    const aviso = nota({
      gestion: 'externa',
      datasets: [dataset({ requiere_nota: 1 }), dataset({ id: 2, titulo: 'Dataset B', vencimiento: '2026-10-31', pedido: PEDIDO_OCTUBRE, requiere_nota: 0 })]
    });
    assert.deepEqual(aviso.secciones.map(s => s.columnas), [
      ['Conjunto de datos', 'Área responsable', 'Frecuencia', 'Requiere nota DGMIT', 'Datos solicitados'],
      ['Conjunto de datos', 'Área responsable', 'Frecuencia', 'Requiere nota DGMIT', 'Datos solicitados', 'Venció', 'Informado en']
    ]);
    assert.deepEqual(aviso.secciones[1].filas[0].valores,
      ['Dataset B', 'Área Uno', 'Anualmente', 'No', 'Del 01/01/2026 al 30/09/2026', '31/10/2026', 'Sin aviso previo']);
    assert.equal(aviso.secciones[1].filas[0].situacion, 'Vencido hace 2 días');
    // El aviso no tiene "Informado en" con segunda parte: los vencidos van con las proporciones sin ella
    assert.deepEqual(aviso.secciones[1].proporciones, [24, 14, 10, 10, 15, 12, 15]);
    // Los próximos del aviso no llevan situación
    assert.equal(aviso.secciones[0].filas[0].situacion, null);
    // La interna, como siempre
    const interno = nota({ datasets: [dataset(), dataset({ id: 2, titulo: 'Dataset B', vencimiento: '2026-10-31', pedido: PEDIDO_OCTUBRE })] });
    assert.deepEqual(interno.secciones[1].filas[0].valores,
      ['Dataset B', 'Área Uno', 'Anualmente', 'Del 01/01/2026 al 30/09/2026', '31/10/2026', 'Vencido hace 2 días', 'Sin aviso previo']);
  });

  it('celdas del aviso: el texto del pedido, sin fecha', () => {
    assert.deepEqual(nota().secciones[0].filas[0].valores,
      ['Dataset A', 'Área Uno', 'Anualmente', 'Del 01/01/2026 al 30/11/2026']);
    const otro = { desde: null, hasta: null, texto: 'Relevamiento actualizado' };
    assert.deepEqual(nota({ datasets: [dataset({ pedido: otro, vencimiento: '2027-01-31' })] }).secciones[0].filas[0].valores,
      ['Dataset A', 'Área Uno', 'Anualmente', 'Relevamiento actualizado']);
  });

  // Spec 18: un acumulado con una frecuencia menor al año dice "(Acumulado)". El tipo es el que trae el dataset: en las notas
  // reales, el efectivo de conPedido (el guardado o, sin él, el sugerido)
  describe('frecuencia con "(Acumulado)"', () => {
    const trimestral = (cambios = {}) => dataset({ frecuencia_nombre: 'Trimestralmente', tipo_pedido: 'acumulado', meses: 3, ...cambios });
    const frecuenciaDe = (tipo, cambios) => nota({ tipo, gestion: 'externa', datasets: [trimestral(cambios)] }).secciones[0].filas[0].valores[2];

    it('el aviso y la reiteración dicen "Trimestralmente (Acumulado)"', () => {
      assert.equal(frecuenciaDe('aviso'), 'Trimestralmente (Acumulado)');
      assert.equal(frecuenciaDe('reiteracion'), 'Trimestralmente (Acumulado)');
    });

    it('también en la sección de vencidos de un aviso', () => {
      const n = nota({ gestion: 'externa', datasets: [trimestral(), trimestral({ id: 2, vencimiento: '2026-10-31' })] });
      assert.deepEqual(n.secciones.map(s => s.filas[0].valores[2]), ['Trimestralmente (Acumulado)', 'Trimestralmente (Acumulado)']);
    });

    it('con otro tipo de pedido, o con una frecuencia de un año o más, la frecuencia queda como está', () => {
      assert.equal(frecuenciaDe('aviso', { tipo_pedido: 'foto' }), 'Trimestralmente');
      assert.equal(frecuenciaDe('reiteracion', { tipo_pedido: 'foto' }), 'Trimestralmente');
      assert.equal(frecuenciaDe('aviso', { frecuencia_nombre: 'Anualmente', meses: 12 }), 'Anualmente');
      assert.equal(frecuenciaDe('aviso', { meses: null }), 'Trimestralmente');
      // (sin tipo ni meses, como los datasets armados a mano de otros tests)
      assert.equal(nota().secciones[0].filas[0].valores[2], 'Anualmente');
    });

    it('sin nombre de frecuencia no se rompe: la celda sigue como estaba, sin "(Acumulado)"', () => {
      for (const frecuencia_nombre of [null, undefined, '']) {
        const n = nota({ datasets: [trimestral({ frecuencia_nombre })] });
        assert.equal(n.secciones[0].filas[0].valores[2], frecuencia_nombre, String(frecuencia_nombre));
        assert.ok(!renderHtml(n).includes('(Acumulado)') && !renderTexto(n).includes('(Acumulado)'), String(frecuencia_nombre));
      }
    });

    it('el HTML y el texto plano la llevan; el texto, como línea "Frecuencia"', () => {
      const n = nota({ gestion: 'externa', datasets: [trimestral()] });
      assert.ok(renderHtml(n).includes('>Trimestralmente (Acumulado)</td>'));
      assert.ok(renderTexto(n).includes('    Frecuencia: Trimestralmente (Acumulado)\n'));
    });
  });

  it('celdas de la reiteración interna: el pedido en la cuarta, y "Venció", "Situación" e "Informado en" detrás', () => {
    const fila = nota({
      tipo: 'reiteracion', gestion: 'interna',
      datasets: [dataset({ vencimiento: '2026-10-31', pedido: PEDIDO_OCTUBRE, informado: { numero: 9, anio: 2026, fecha: '2026-10-01' } })]
    }).secciones[0].filas[0];
    assert.deepEqual(fila.valores, ['Dataset A', 'Área Uno', 'Anualmente', 'Del 01/01/2026 al 30/09/2026', '31/10/2026',
      'Vencido hace 2 días', 'Nota Digital N° 9/26 (01/10/2026)']);
    assert.equal(fila.situacion, null);
  });

  it('celdas de la reiteración externa: "Requiere nota DGMIT" en la cuarta, el pedido en la quinta, "Venció" e "Informado en" detrás', () => {
    const fila = nota({
      tipo: 'reiteracion', gestion: 'externa',
      datasets: [dataset({ vencimiento: '2026-10-31', pedido: PEDIDO_OCTUBRE, requiere_nota: 1, informado: { numero: 9, anio: 2026, fecha: '2026-10-01' } })]
    }).secciones[0].filas[0];
    assert.deepEqual(fila.valores, ['Dataset A', 'Área Uno', 'Anualmente', 'Sí', 'Del 01/01/2026 al 30/09/2026', '31/10/2026',
      'Nota Digital N° 9/26 (01/10/2026)']);
    assert.equal(fila.situacion, 'Vencido hace 2 días');
  });

  it('sin pedido (eventual o sin datos para calcularlo), "Datos solicitados" dice "—"', () => {
    for (const pedido of [null, undefined]) {
      assert.equal(nota({ datasets: [dataset({ pedido })] }).secciones[0].filas[0].valores[3], '—', String(pedido));
      assert.equal(nota({ tipo: 'reiteracion', datasets: [dataset({ pedido })] }).secciones[0].filas[0].valores[3], '—', String(pedido));
      // (en la externa, "Datos solicitados" es la quinta: la cuarta es "Requiere nota DGMIT")
      for (const tipo of ['aviso', 'reiteracion']) {
        assert.equal(nota({ tipo, gestion: 'externa', datasets: [dataset({ pedido })] }).secciones[0].filas[0].valores[4], '—', `${tipo} ${pedido}`);
      }
    }
    assert.ok(renderHtml(nota({ datasets: [dataset({ pedido: null })] })).includes('>—</td>'));
  });

  it('ninguna nota nueva muestra la columna "Última actualización"', () => {
    for (const tipo of ['aviso', 'reiteracion']) {
      for (const gestion of ['interna', 'externa']) {
        const n = nota({ tipo, gestion, datasets: [dataset(), dataset({ id: 2, vencimiento: '2026-10-31' })] });
        assert.ok(n.secciones.every(s => !s.columnas.includes('Última actualización')), `${tipo} ${gestion}`);
        assert.ok(!renderHtml(n).includes('Última actualización') && !renderTexto(n).includes('Última actualización'), `${tipo} ${gestion}`);
      }
    }
  });

  it('informado en, con la cantidad de reiteraciones', () => {
    const informado = (reiteraciones) => nota({
      tipo: 'reiteracion',
      datasets: [dataset({ informado: { numero: 9, anio: 2026, fecha: '2026-10-01' }, reiteraciones })]
    }).secciones[0].filas[0].valores[6];
    assert.equal(informado(0), 'Nota Digital N° 9/26 (01/10/2026)');
    assert.equal(informado(1), 'Nota Digital N° 9/26 (01/10/2026) – reiterado 1 vez');
    assert.equal(informado(2), 'Nota Digital N° 9/26 (01/10/2026) – reiterado 2 veces');
  });

  it('el aviso lleva el antecedente de emails anteriores en una fila a todo el ancho', () => {
    const fila = (datos) => nota({ datasets: [dataset({ antecedente: datos })] }).secciones[0].filas[0];
    assert.equal(fila({ cantidad: 10, primera: '2026-01-01', ultima: '2026-10-01' }).antecedente,
      'Antecedente: notificado a la DGMIT por correo electrónico en 10 oportunidades, entre el 01/01/2026 y el 01/10/2026.');
    assert.equal(fila({ cantidad: 1, primera: '2026-10-01', ultima: '2026-10-01' }).antecedente,
      'Antecedente: notificado a la DGMIT por correo electrónico el 01/10/2026.');
    assert.equal(fila(null).antecedente, null);
    assert.equal(fila({ cantidad: 1, primera: '2026-10-01', ultima: '2026-10-01' }).informadoAnterior, null);
  });
});

// Spec 2026-10-20-requiere-nota-y-anexo-reiteracion, 1.5: las tablas externas suman "Requiere nota DGMIT" (Sí, No o —) entre
// "Frecuencia" y "Datos solicitados". La reiteración externa (y la sección de vencidos que pudiera traer un aviso externo) sigue
// con 7 columnas: "Situación" deja de ser una columna y va debajo de la fecha, en la celda "Venció" (o "Vence"). La interna no cambia.
describe('tablas externas: "Requiere nota DGMIT" (spec 2026-10-20, 1.5)', () => {
  const AVISO = { numero: 2, anio: 2026, fecha: '2026-10-13' };
  const DIEZ = { cantidad: 10, primera: '2026-01-01', ultima: '2026-10-01' };

  it('aviso externo: 5 columnas con Requiere nota DGMIT; celdas Sí, No y — (NULL)', () => {
    const n = nota({
      gestion: 'externa',
      datasets: [
        dataset({ id: 1, titulo: 'Con nota', requiere_nota: 1 }),
        dataset({ id: 2, titulo: 'Sin nota', requiere_nota: 0 }),
        dataset({ id: 3, titulo: 'Sin dato', requiere_nota: null }),
        // (sin la clave, como un dataset armado a mano)
        dataset({ id: 4, titulo: 'Sin la clave' })
      ]
    });
    const [proximos] = n.secciones;
    assert.deepEqual(proximos.columnas, ['Conjunto de datos', 'Área responsable', 'Frecuencia', 'Requiere nota DGMIT', 'Datos solicitados']);
    assert.deepEqual(proximos.filas.map(f => f.valores), [
      ['Con nota', 'Área Uno', 'Anualmente', 'Sí', 'Del 01/01/2026 al 30/11/2026'],
      ['Sin nota', 'Área Uno', 'Anualmente', 'No', 'Del 01/01/2026 al 30/11/2026'],
      ['Sin dato', 'Área Uno', 'Anualmente', '—', 'Del 01/01/2026 al 30/11/2026'],
      ['Sin la clave', 'Área Uno', 'Anualmente', '—', 'Del 01/01/2026 al 30/11/2026']
    ]);
    // De la base llega 0 o 1 como número; true y false también valen
    assert.deepEqual(nota({ gestion: 'externa', datasets: [dataset({ requiere_nota: true }), dataset({ id: 2, requiere_nota: false })] })
      .secciones[0].filas.map(f => f.valores[3]), ['Sí', 'No']);
    // Sin situación ni proporciones propias: el PDF usa las de 5 columnas
    assert.ok(proximos.filas.every(f => f.situacion === null));
    assert.equal(proximos.proporciones, undefined);
    // HTML y texto plano
    const html = renderHtml(n);
    assert.ok(html.includes('>Requiere nota DGMIT</th>'));
    assert.ok(html.includes('>Anualmente</td><td style="border:1px solid #000000;padding:5px 6px;vertical-align:top;text-align:left;">No</td>'), html);
    const texto = renderTexto(n);
    assert.ok(texto.includes('    Requiere nota DGMIT: Sí\n') && texto.includes('    Requiere nota DGMIT: No\n') && texto.includes('    Requiere nota DGMIT: —\n'), texto);
  });

  it('reiteración externa: 7 columnas sin Situación; la celda Venció lleva la fecha y fila.situacion «Vencido hace N días»', () => {
    const n = nota({
      tipo: 'reiteracion', gestion: 'externa',
      datasets: [dataset({ vencimiento: '2024-01-31', pedido: PEDIDO_OCTUBRE, requiere_nota: 1, informado: AVISO, antecedente: DIEZ })]
    });
    assert.deepEqual(n.secciones.map(s => s.clave), ['vencido']);
    const [vencidos] = n.secciones;
    assert.deepEqual(vencidos.columnas,
      ['Conjunto de datos', 'Área responsable', 'Frecuencia', 'Requiere nota DGMIT', 'Datos solicitados', 'Venció', 'Informado en']);
    assert.ok(!vencidos.columnas.includes('Situación'));
    const [fila] = vencidos.filas;
    assert.deepEqual(fila.valores,
      ['Dataset A', 'Área Uno', 'Anualmente', 'Sí', 'Del 01/01/2026 al 30/09/2026', '31/01/2024', 'Nota Digital N° 2/26 (13/10/2026).']);
    assert.equal(fila.situacion, 'Vencido hace 1006 días');
    assert.equal(fila.informadoAnterior, 'Anteriormente notificado DGMIT por e-mail en 10 oportunidades, entre el 01/01/2026 y el 01/10/2026');
    // La celda que lleva la situación debajo es la de la fecha
    assert.equal(vencidos.columnaSituacion, 5);
    // Con la segunda parte de "Informado en", las proporciones que le dan más ancho a esa columna
    assert.deepEqual(vencidos.proporciones, [18, 14, 10, 10, 13, 10, 25]);
    // Sin ella, las otras
    const sinSegunda = nota({ tipo: 'reiteracion', gestion: 'externa', datasets: [dataset({ vencimiento: '2024-01-31', informado: AVISO })] });
    assert.deepEqual(sinSegunda.secciones[0].proporciones, [24, 14, 10, 10, 15, 12, 15]);
    // Singular
    assert.equal(nota({ tipo: 'reiteracion', gestion: 'externa', datasets: [dataset({ vencimiento: '2026-11-01' })] }).secciones[0].filas[0].situacion,
      'Vencido hace 1 día');
  });

  it('reiteración externa con un próximo: columna «Vence», situación de hoy «Faltan N días» (la misma de la interna)', () => {
    const situacion = (vencimiento) => {
      const [s] = nota({ tipo: 'reiteracion', gestion: 'externa', datasets: [dataset({ vencimiento, requiere_nota: 0 })] }).secciones;
      assert.equal(s.clave, 'proximo');
      assert.equal(s.columnas[5], 'Vence');
      assert.equal(s.filas[0].valores[5], `${vencimiento.slice(8, 10)}/${vencimiento.slice(5, 7)}/${vencimiento.slice(0, 4)}`);
      assert.equal(s.filas[0].valores[3], 'No');
      return s.filas[0].situacion;
    };
    assert.equal(situacion('2026-11-12'), 'Faltan 10 días');
    assert.equal(situacion('2026-11-03'), 'Falta 1 día');
    assert.equal(situacion('2026-11-02'), 'Vence hoy');
    // El mismo texto que la columna "Situación" de la interna, para próximos y vencidos
    for (const vencimiento of ['2026-11-12', '2026-11-03', '2026-11-02', '2026-11-01', '2024-01-31']) {
      const externa = nota({ tipo: 'reiteracion', gestion: 'externa', datasets: [dataset({ vencimiento })] }).secciones[0].filas[0].situacion;
      const interna = nota({ tipo: 'reiteracion', gestion: 'interna', datasets: [dataset({ vencimiento })] }).secciones[0].filas[0].valores[5];
      assert.equal(externa, interna, vencimiento);
    }
  });

  it('interna sin cambios: aviso 4 columnas y reiteración 7 con Situación', () => {
    const datasets = [dataset({ requiere_nota: 1 }), dataset({ id: 2, titulo: 'Dataset B', vencimiento: '2026-10-31', pedido: PEDIDO_OCTUBRE, requiere_nota: 0 })];
    const aviso = nota({ datasets });
    assert.deepEqual(aviso.secciones.map(s => s.columnas), [
      ['Conjunto de datos', 'Área', 'Frecuencia', 'Datos solicitados'],
      ['Conjunto de datos', 'Área', 'Frecuencia', 'Datos solicitados', 'Venció', 'Situación', 'Informado en']
    ]);
    const reiteracion = nota({ tipo: 'reiteracion', datasets: [...datasets, dataset({ id: 3, titulo: 'Dataset C', vencimiento: '2026-09-30', antecedente: DIEZ })] });
    assert.deepEqual(reiteracion.secciones.map(s => s.columnas), [
      ['Conjunto de datos', 'Área', 'Frecuencia', 'Datos solicitados', 'Vence', 'Situación', 'Informado en'],
      ['Conjunto de datos', 'Área', 'Frecuencia', 'Datos solicitados', 'Venció', 'Situación', 'Informado en']
    ]);
    assert.deepEqual(reiteracion.secciones[0].filas[0].valores,
      ['Dataset A', 'Área Uno', 'Anualmente', 'Del 01/01/2026 al 30/11/2026', '31/12/2026', 'Faltan 59 días', 'Sin aviso previo']);
    for (const n of [aviso, reiteracion]) {
      // Sin "Requiere nota DGMIT", sin situación aparte ni proporciones propias (el PDF elige las de siempre por cantidad de columnas)
      for (const s of n.secciones) {
        assert.ok(!s.columnas.includes('Requiere nota DGMIT'));
        assert.equal(s.proporciones, undefined);
        assert.equal(s.columnaSituacion ?? null, null);
        assert.ok(s.filas.every(f => f.situacion === null));
      }
      assert.ok(!renderHtml(n).includes('Requiere nota') && !renderTexto(n).includes('Requiere nota'));
    }
  });

  it('HTML: la situación va debajo de la fecha con <br> en la misma celda', () => {
    const html = renderHtml(nota({
      tipo: 'reiteracion', gestion: 'externa',
      datasets: [
        dataset({ vencimiento: '2024-01-31', requiere_nota: 1, informado: AVISO, antecedente: DIEZ }),
        dataset({ id: 2, titulo: 'Dataset B', vencimiento: '2026-11-12', requiere_nota: 0 })
      ]
    }));
    const CELDA = '<td style="border:1px solid #000000;padding:5px 6px;vertical-align:top;text-align:left;">';
    // En la misma letra que la fecha (sin el span chico de la segunda parte de "Informado en")
    assert.ok(html.includes(`${CELDA}31/01/2024<br>Vencido hace 1006 días</td>`), html);
    assert.ok(html.includes(`${CELDA}12/11/2026<br>Faltan 10 días</td>`), html);
    // (sin una celda propia para la situación)
    assert.ok(!html.includes('>Situación</th>') && !html.includes(`${CELDA}Vencido hace 1006 días</td>`));
    // "Informado en" sigue última, con su segunda parte en letra más chica
    assert.ok(html.includes('>Nota Digital N° 2/26 (13/10/2026).<br><span style="font-size:11px">Anteriormente notificado DGMIT por e-mail en 10 oportunidades, entre el 01/01/2026 y el 01/10/2026</span></td></tr>'), html);
    // Cada fila tiene sus 7 celdas: la situación no suma una
    const filas = [...html.matchAll(/<tr>(<td [\s\S]*?)<\/tr>/g)].map(m => (m[1].match(/<td /g) ?? []).length);
    assert.deepEqual(filas, [7, 7]);
  });

  it('texto plano de la reiteración externa: renglones «Venció: …» y «Situación: …»', () => {
    const texto = renderTexto(nota({
      tipo: 'reiteracion', gestion: 'externa',
      datasets: [dataset({ vencimiento: '2026-10-31', pedido: PEDIDO_OCTUBRE, requiere_nota: 1, informado: { numero: 9, anio: 2026, fecha: '2026-10-01' }, antecedente: DIEZ })]
    }));
    assert.ok(texto.includes([
      '- Dataset A (https://datos.comodoro.gov.ar/dataset/a)',
      '    Área responsable: Área Uno',
      '    Frecuencia: Anualmente',
      '    Requiere nota DGMIT: Sí',
      '    Datos solicitados: Del 01/01/2026 al 30/09/2026',
      '    Venció: 31/10/2026',
      '    Situación: Vencido hace 2 días',
      '    Informado en: Nota Digital N° 9/26 (01/10/2026). Anteriormente notificado DGMIT por e-mail en 10 oportunidades, entre el 01/01/2026 y el 01/10/2026',
      ''
    ].join('\n')), texto);
    // Un próximo: "Vence:" y su situación
    const proximo = renderTexto(nota({ tipo: 'reiteracion', gestion: 'externa', datasets: [dataset({ vencimiento: '2026-11-12', requiere_nota: 0 })] }));
    assert.ok(proximo.includes('    Requiere nota DGMIT: No\n    Datos solicitados: Del 01/01/2026 al 30/11/2026\n    Vence: 12/11/2026\n    Situación: Faltan 10 días\n    Informado en: Sin aviso previo\n'), proximo);
  });
});

// Pedido del usuario el 14/10/2026 (spec 5.3 y 6.4): en las reiteraciones el antecedente de los emails anteriores va
// dentro de la celda "Informado en", después del texto de la nota, como segunda parte en letra más chica
describe('reiteración: antecedente en "Informado en"', () => {
  const AVISO = { numero: 2, anio: 2026, fecha: '2026-10-13' };
  const DIEZ = { cantidad: 10, primera: '2026-01-01', ultima: '2026-10-01' };
  const UNA = { cantidad: 1, primera: '2026-10-01', ultima: '2026-10-01' };
  const fila = (cambios) => nota({ tipo: 'reiteracion', gestion: 'externa', datasets: [dataset(cambios)] }).secciones[0].filas[0];
  // La celda completa, como la lee el texto plano
  const celda = (f) => [f.valores.at(-1), f.informadoAnterior].filter(Boolean).join(' ');

  it('con aviso y antecedente de varios emails: texto exacto, y sin fila a todo el ancho', () => {
    const f = fila({ informado: AVISO, antecedente: DIEZ });
    assert.equal(f.valores.at(-1), 'Nota Digital N° 2/26 (13/10/2026).');
    assert.equal(f.informadoAnterior, 'Anteriormente notificado DGMIT por e-mail en 10 oportunidades, entre el 01/01/2026 y el 01/10/2026');
    assert.equal(celda(f), 'Nota Digital N° 2/26 (13/10/2026). Anteriormente notificado DGMIT por e-mail en 10 oportunidades, entre el 01/01/2026 y el 01/10/2026');
    assert.equal(f.antecedente, null);
  });

  it('un solo email: "… por e-mail el {fecha}"', () => {
    assert.equal(celda(fila({ informado: AVISO, antecedente: UNA })),
      'Nota Digital N° 2/26 (13/10/2026). Anteriormente notificado DGMIT por e-mail el 01/10/2026');
  });

  it('"– reiterado N vez/veces" va antes del punto', () => {
    assert.equal(celda(fila({ informado: AVISO, reiteraciones: 1, antecedente: DIEZ })),
      'Nota Digital N° 2/26 (13/10/2026) – reiterado 1 vez. Anteriormente notificado DGMIT por e-mail en 10 oportunidades, entre el 01/01/2026 y el 01/10/2026');
    assert.equal(celda(fila({ informado: AVISO, reiteraciones: 2, antecedente: UNA })),
      'Nota Digital N° 2/26 (13/10/2026) – reiterado 2 veces. Anteriormente notificado DGMIT por e-mail el 01/10/2026');
  });

  it('un vencido sin aviso previo también lo lleva, con o sin "reiterado"', () => {
    const sinAviso = fila({ vencimiento: '2026-09-30', informado: null, reiteraciones: 2, antecedente: { cantidad: 3, primera: '2026-07-01', ultima: '2026-09-01' } });
    assert.equal(celda(sinAviso), 'Sin aviso previo – reiterado 2 veces. Anteriormente notificado DGMIT por e-mail en 3 oportunidades, entre el 01/07/2026 y el 01/09/2026');
    assert.equal(sinAviso.antecedente, null);
    assert.equal(celda(fila({ vencimiento: '2026-09-30', informado: null, antecedente: UNA })),
      'Sin aviso previo. Anteriormente notificado DGMIT por e-mail el 01/10/2026');
  });

  it('sin antecedente, la celda queda como antes: sin punto ni segunda oración', () => {
    const conAviso = fila({ informado: AVISO, reiteraciones: 1 });
    assert.equal(conAviso.valores.at(-1), 'Nota Digital N° 2/26 (13/10/2026) – reiterado 1 vez');
    assert.equal(conAviso.informadoAnterior, null);
    assert.equal(fila({ vencimiento: '2026-09-30', informado: null }).valores.at(-1), 'Sin aviso previo');
  });

  it('HTML: la segunda oración va en la misma celda, escapada y en letra más chica; no hay fila a todo el ancho', () => {
    const html = renderHtml(nota({ tipo: 'reiteracion', datasets: [dataset({ informado: AVISO, antecedente: DIEZ })] }));
    assert.ok(html.includes('>Nota Digital N° 2/26 (13/10/2026).<br><span style="font-size:11px">Anteriormente notificado DGMIT por e-mail en 10 oportunidades, entre el 01/01/2026 y el 01/10/2026</span></td>'), html);
    assert.ok(!html.includes('colspan'));
    assert.ok(!html.includes('Antecedente:'));
    // Sin antecedente, la celda no cambia
    assert.ok(renderHtml(nota({ tipo: 'reiteracion', datasets: [dataset({ informado: AVISO })] })).includes('>Nota Digital N° 2/26 (13/10/2026)</td>'));
    // Escapado, como todo lo que se escribe en el HTML
    const raro = renderHtml(nota({ tipo: 'reiteracion', datasets: [dataset({ informado: AVISO, antecedente: { cantidad: 2, primera: '<x>', ultima: '2026-10-01' } })] }));
    assert.ok(!raro.includes('<x>') && raro.includes('&lt;x&gt;'));
  });

  it('texto plano: en la misma línea de "Informado en", después del punto', () => {
    const texto = renderTexto(nota({ tipo: 'reiteracion', datasets: [dataset({ informado: AVISO, antecedente: DIEZ })] }));
    assert.ok(texto.includes('    Informado en: Nota Digital N° 2/26 (13/10/2026). Anteriormente notificado DGMIT por e-mail en 10 oportunidades, entre el 01/01/2026 y el 01/10/2026\n'), texto);
    assert.ok(!texto.includes('Antecedente:'));
  });

  it('el aviso no la usa: sigue con la fila a todo el ancho', () => {
    const html = renderHtml(nota({ datasets: [dataset({ antecedente: DIEZ })] }));
    assert.ok(html.includes('colspan="4"'));
    assert.ok(!html.includes('Anteriormente notificado'));
  });

  it('la fila del antecedente ocupa todas las columnas de su tabla: 4 (5 en la externa) en los próximos y 7 en los vencidos de un aviso', () => {
    for (const [gestion, columnas] of [['interna', [4, 7]], ['externa', [5, 7]]]) {
      const n = nota({ gestion, datasets: [dataset({ antecedente: DIEZ }), dataset({ id: 2, vencimiento: '2026-10-31', antecedente: UNA })] });
      assert.deepEqual(n.secciones.map(s => s.columnas.length), columnas, gestion);
      const html = renderHtml(n);
      const colspans = [...html.matchAll(/<td colspan="(\d+)"/g)].map(m => Number(m[1]));
      assert.deepEqual(colspans, n.secciones.map(s => s.columnas.length), gestion);
      // Cada fila del antecedente va inmediatamente debajo de la de su dataset
      for (const seccion of n.secciones) {
        assert.ok(html.includes(`</td></tr><tr><td colspan="${seccion.columnas.length}" style=`), `${gestion} ${seccion.clave}`);
      }
    }
  });
});

// Spec 18, "Varios vencimientos en un aviso": en "Próximos a vencer" de un aviso con más de un vencimiento las filas van ordenadas
// por vencimiento y, antes del primer dataset de cada uno, una fila a todo el ancho dice "Vencen el …" (o "Vence el …" si es uno solo)
describe('varios vencimientos en un aviso (spec 18)', () => {
  const FIN_DE_ANIO = '2026-12-31';
  const ENERO = '2027-01-31';
  const FEBRERO = '2027-02-28';
  // Entran desordenados: tres vencen a fin de año, uno en enero y dos en febrero
  const desordenados = () => [
    dataset({ id: 1, titulo: 'Febrero A', vencimiento: FEBRERO }),
    dataset({ id: 2, titulo: 'Fin de año A', vencimiento: FIN_DE_ANIO }),
    dataset({ id: 3, titulo: 'Enero', vencimiento: ENERO }),
    dataset({ id: 4, titulo: 'Fin de año B', vencimiento: FIN_DE_ANIO }),
    dataset({ id: 5, titulo: 'Febrero B', vencimiento: FEBRERO }),
    dataset({ id: 6, titulo: 'Fin de año C', vencimiento: FIN_DE_ANIO })
  ];
  const TITULOS = ['Fin de año A', 'Fin de año B', 'Fin de año C', 'Enero', 'Febrero A', 'Febrero B'];
  const GRUPOS = ['Vencen el 31/12/2026', 'Vence el 31/01/2027', 'Vencen el 28/02/2027'];
  const aviso = (datasets, cambios = {}) => nota({ gestion: 'externa', datasets, ...cambios });
  // Las filas de grupo del HTML: una celda a todo el ancho (colspan 5 en el aviso externo) con "Vence el …" o "Vencen el …"
  const gruposDelHtml = (html) => [...html.matchAll(/<td colspan="(\d+)" style="[^"]*">((?:Vence|Vencen) el \d{2}\/\d{2}\/\d{4})<\/td>/g)]
    .map(m => [Number(m[1]), m[2]]);

  it('ordena las filas por vencimiento (estable: dentro de cada uno, el orden que traen) y marca la primera de cada grupo', () => {
    const [proximos] = aviso(desordenados()).secciones;
    assert.deepEqual(proximos.filas.map(f => f.valores[0]), TITULOS);
    assert.deepEqual(proximos.filas.map(f => f.grupo), [GRUPOS[0], null, null, GRUPOS[1], GRUPOS[2], null]);
    // Siguen siendo las 5 columnas del aviso externo: la fila de grupo no cambia las celdas de ningún dataset
    assert.deepEqual(proximos.columnas, ['Conjunto de datos', 'Área responsable', 'Frecuencia', 'Requiere nota DGMIT', 'Datos solicitados']);
    assert.ok(proximos.filas.every(f => f.valores.length === 5));
  });

  it('singular con un solo dataset en ese vencimiento, plural con más de uno', () => {
    const grupos = aviso(desordenados()).secciones[0].filas.map(f => f.grupo).filter(Boolean);
    assert.deepEqual(grupos, GRUPOS);
    const dos = aviso([dataset({ id: 1, vencimiento: ENERO }), dataset({ id: 2, titulo: 'Dataset B', vencimiento: FIN_DE_ANIO })]);
    assert.deepEqual(dos.secciones[0].filas.map(f => f.grupo), ['Vence el 31/12/2026', 'Vence el 31/01/2027']);
  });

  it('HTML: una fila a todo el ancho (colspan 5) justo antes de la fila de su primer dataset', () => {
    const html = renderHtml(aviso(desordenados()));
    assert.deepEqual(gruposDelHtml(html), GRUPOS.map(g => [5, g]));
    // Cada fila de grupo va seguida de la fila de su primer dataset, y las filas salen en el orden de la tabla
    for (const [grupo, primero] of [[GRUPOS[0], 'Fin de año A'], [GRUPOS[1], 'Enero'], [GRUPOS[2], 'Febrero A']]) {
      assert.match(html, new RegExp(`${grupo}</td></tr><tr><td style="[^"]*"><a href="[^"]*" style="[^"]*">${primero}</a></td>`), grupo);
    }
    const posiciones = [GRUPOS[0], 'Fin de año A', 'Fin de año B', 'Fin de año C', GRUPOS[1], 'Enero', GRUPOS[2], 'Febrero A', 'Febrero B']
      .map(texto => html.indexOf(`>${texto}<`));
    assert.ok(posiciones.every(p => p > 0), JSON.stringify(posiciones));
    assert.deepEqual(posiciones, [...posiciones].sort((a, b) => a - b));
  });

  it('texto plano: un renglón propio antes de las filas de cada vencimiento', () => {
    const lineas = renderTexto(aviso(desordenados())).split('\n');
    const orden = lineas.filter(l => /^(Vence|Vencen) el /.test(l) || l.startsWith('- '));
    assert.deepEqual(orden.map(l => l.replace(/ \(https?:\/\/[^)]*\)$/, '')), [
      GRUPOS[0], '- Fin de año A', '- Fin de año B', '- Fin de año C', GRUPOS[1], '- Enero', GRUPOS[2], '- Febrero A', '- Febrero B'
    ]);
    // Es un renglón propio, sin sangría ni guion, y se lee antes de las líneas del dataset que abre
    const i = lineas.indexOf(GRUPOS[1]);
    assert.ok(lineas[i + 1].startsWith('- Enero'), lineas.slice(i, i + 3).join(' | '));
  });

  it('con un solo vencimiento no cambia nada: ni el orden ni filas de grupo', () => {
    const mismoDia = [
      dataset({ id: 1, titulo: 'Zeta', vencimiento: ENERO }),
      dataset({ id: 2, titulo: 'Alfa', vencimiento: ENERO }),
      dataset({ id: 3, titulo: 'Medio', vencimiento: ENERO })
    ];
    const n = aviso(mismoDia);
    assert.deepEqual(n.secciones[0].filas.map(f => f.valores[0]), ['Zeta', 'Alfa', 'Medio']);
    assert.ok(n.secciones[0].filas.every(f => !f.grupo));
    const html = renderHtml(n);
    assert.ok(!html.includes('colspan'), 'sin antecedente ni grupos no hay filas a todo el ancho');
    assert.ok(!/(Vence|Vencen) el /.test(html) && !/^(Vence|Vencen) el /m.test(renderTexto(n)));
    // Un solo dataset tampoco
    assert.ok(aviso([dataset()]).secciones[0].filas.every(f => !f.grupo));
  });

  it('el antecedente sigue debajo de la fila de su dataset: grupo, dataset, antecedente', () => {
    const ANTECEDENTE = { cantidad: 1, primera: '2026-10-01', ultima: '2026-10-01' };
    const datasets = desordenados().map(d => (d.id === 2 ? { ...d, antecedente: ANTECEDENTE } : d));
    const html = renderHtml(aviso(datasets));
    assert.match(html, new RegExp(`${GRUPOS[0]}</td></tr><tr><td style="[^"]*"><a [^>]*>Fin de año A</a></td>.*?</tr><tr><td colspan="5" style="[^"]*">Antecedente: `));
    assert.deepEqual([...html.matchAll(/<td colspan="(\d+)"/g)].map(m => Number(m[1])), [5, 5, 5, 5]);
  });

  it('la sección de vencidos de un aviso no se agrupa: sigue con su orden, sus 7 columnas y sin filas de grupo', () => {
    const n = aviso([
      ...desordenados(),
      dataset({ id: 7, titulo: 'Vencido B', vencimiento: '2026-10-31' }),
      dataset({ id: 8, titulo: 'Vencido A', vencimiento: '2026-09-30' })
    ]);
    assert.deepEqual(n.secciones.map(s => s.clave), ['proximo', 'vencido']);
    const vencidos = n.secciones[1];
    assert.equal(vencidos.columnas.length, 7);
    assert.deepEqual(vencidos.filas.map(f => f.valores[0]), ['Vencido B', 'Vencido A']);
    assert.ok(vencidos.filas.every(f => !f.grupo));
    assert.deepEqual(n.secciones[0].filas.map(f => f.valores[0]), TITULOS);
    assert.deepEqual(gruposDelHtml(renderHtml(n)), GRUPOS.map(g => [5, g]));
  });

  it('un aviso con vencidos con más de un vencimiento, y próximos de uno solo, no lleva ninguna fila de grupo', () => {
    const n = aviso([
      dataset({ id: 1 }),
      dataset({ id: 2, titulo: 'Vencido B', vencimiento: '2026-10-31' }),
      dataset({ id: 3, titulo: 'Vencido A', vencimiento: '2026-09-30' })
    ]);
    assert.ok(n.secciones.every(s => s.filas.every(f => !f.grupo)));
    assert.ok(!renderHtml(n).includes('colspan'));
    assert.deepEqual(n.secciones[1].filas.map(f => f.valores[0]), ['Vencido B', 'Vencido A']);
  });

  it('la reiteración no se agrupa ni se reordena: tiene su columna "Vence"', () => {
    for (const gestion of ['interna', 'externa']) {
      const n = nota({ tipo: 'reiteracion', gestion, datasets: desordenados() });
      assert.deepEqual(n.secciones[0].filas.map(f => f.valores[0]), ['Febrero A', 'Fin de año A', 'Enero', 'Fin de año B', 'Febrero B', 'Fin de año C']);
      assert.ok(n.secciones[0].filas.every(f => !f.grupo));
      assert.equal(n.secciones[0].columnas.length, 7);
      assert.ok(!renderHtml(n).includes('colspan') && !/^(Vence|Vencen) el /m.test(renderTexto(n)), gestion);
    }
  });

  it('también en el aviso interno', () => {
    const n = nota({ gestion: 'interna', datasets: desordenados() });
    assert.deepEqual(n.secciones[0].filas.map(f => f.grupo), [GRUPOS[0], null, null, GRUPOS[1], GRUPOS[2], null]);
    assert.deepEqual(gruposDelHtml(renderHtml(n)), GRUPOS.map(g => [4, g]));
  });
});

describe('contactos', () => {
  const area = { id: 10, nombre: 'Área Uno', area_superior: 'Secretaría X', email_principal: 'uno@ejemplo.gov.ar',
    email_secundario: null, telefono_area: '', celular_area: null, nombre_contacto: 'Persona', telefono_contacto: null, email_contacto: null };

  it('una entrada por área en la gestión externa, sin campos vacíos', () => {
    const externa = nota({ gestion: 'externa', datasets: [dataset(), dataset({ id: 2 })], areas: [area] });
    assert.deepEqual(externa.contactos, [{
      nombre: 'Área Uno',
      lineas: ['Depende de: Secretaría X', 'Email: uno@ejemplo.gov.ar', 'Persona de contacto: Persona']
    }]);
  });

  it('área sin datos de contacto', () => {
    const vacia = { id: 11, nombre: 'Área Dos' };
    assert.deepEqual(nota({ gestion: 'externa', areas: [vacia] }).contactos,
      [{ nombre: 'Área Dos', lineas: ['Sin datos de contacto registrados'] }]);
  });

  it('la gestión interna no lleva contactos', () => {
    assert.deepEqual(nota({ areas: [area] }).contactos, []);
  });
});

describe('HTML', () => {
  it('escapa los datos y no deja links que no sean http/https', () => {
    const html = renderHtml(nota({ datasets: [dataset({ titulo: '<script>alert(1)</script>', url_dataset: 'javascript:alert(1)' })] }));
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(!html.includes('javascript:'));
  });

  it('enlaza el título cuando la URL es http/https', () => {
    assert.ok(renderHtml(nota()).includes('<a href="https://datos.comodoro.gov.ar/dataset/a"'));
  });

  it('incluye los textos del aviso interno', () => {
    const html = renderHtml(nota());
    assert.ok(html.includes('Informo a Ud. que los conjuntos de datos de gestión interna detallados a continuación'));
    assert.ok(html.includes('<b><u>DIRECCIÓN GENERAL DE MODERNIZACIÓN E INVESTIGACIÓN TERRITORIAL</u></b>'));
    assert.ok(html.includes('Ordenanza N° 17.662/23'));
    assert.ok(html.includes('<b><u>DIRECCIÓN DE DATOS PÚBLICOS Y COMUNICACIÓN</u></b>, 2 de noviembre de 2026.'));
    assert.ok(html.includes('<b>Nombre de Firma</b><br><span style="font-size:14px">Cargo de Firma</span>'));
    assert.ok(html.includes('CC. Dir. de Investigación Territorial'));
  });

  it('empieza avisando, en bordó y negrita, que la nota y su anexo van adjuntos en PDF', () => {
    const html = renderHtml(nota());
    const aviso = '<p style="margin:0 0 20px;color:#800000;font-weight:bold;">SE ADJUNTAN NOTA Y ANEXO EN PDF</p>';
    assert.ok(html.includes(aviso));
    assert.ok(html.indexOf(aviso) < html.indexOf('REF.:'));
  });

  it('la reiteración usa la justificación abreviada', () => {
    const html = renderHtml(nota({ tipo: 'reiteracion' }));
    assert.ok(html.includes('Informo a Ud. el estado, al día de la fecha'));
    assert.ok(!html.includes('Índice Nacional'));
  });
});

describe('texto plano', () => {
  it('lleva los mismos datos que el HTML', () => {
    const texto = renderTexto(nota({ gestion: 'externa', areas: [{ id: 10, nombre: 'Área Uno', email_principal: 'uno@ejemplo.gov.ar' }] }));
    assert.ok(texto.startsWith(`SE ADJUNTAN NOTA Y ANEXO EN PDF\n\nREF.: "${REF}"`));
    assert.ok(texto.includes('Nota Digital N° 12/26'));
    assert.ok(texto.includes('- Dataset A (https://datos.comodoro.gov.ar/dataset/a)'));
    assert.ok(texto.includes('    Email: uno@ejemplo.gov.ar'));
    assert.ok(texto.trimEnd().endsWith('CC. Dir. Administrativa'));
  });

  // Spec 2026-10-17-fechas-datasets, 9 y 18: cada columna sale como una línea más de la fila, en el orden de la tabla
  it('el aviso: "Datos solicitados" al final, sin fecha, "Situación" ni "Última actualización"', () => {
    const texto = renderTexto(nota({ gestion: 'externa', datasets: [dataset({ requiere_nota: 1 })] }));
    assert.ok(texto.includes([
      '- Dataset A (https://datos.comodoro.gov.ar/dataset/a)',
      '    Área responsable: Área Uno',
      '    Frecuencia: Anualmente',
      '    Requiere nota DGMIT: Sí',
      '    Datos solicitados: Del 01/01/2026 al 30/11/2026',
      ''
    ].join('\n')), texto);
    assert.ok(!texto.includes('Situación:') && !texto.includes('Última actualización:') && !texto.includes('Fecha sugerida de envío:'), texto);
  });

  it('la reiteración: "Datos solicitados" en lugar de "Última actualización", e "Informado en" al final', () => {
    const texto = renderTexto(nota({
      tipo: 'reiteracion', datasets: [dataset({ vencimiento: '2026-10-31', pedido: PEDIDO_OCTUBRE, informado: { numero: 9, anio: 2026, fecha: '2026-10-01' } })]
    }));
    assert.ok(texto.includes([
      '- Dataset A (https://datos.comodoro.gov.ar/dataset/a)',
      '    Área: Área Uno',
      '    Frecuencia: Anualmente',
      '    Datos solicitados: Del 01/01/2026 al 30/09/2026',
      '    Venció: 31/10/2026',
      '    Situación: Vencido hace 2 días',
      '    Informado en: Nota Digital N° 9/26 (01/10/2026)',
      ''
    ].join('\n')), texto);
  });

  it('sin pedido: "    Datos solicitados: —"', () => {
    assert.ok(renderTexto(nota({ datasets: [dataset({ pedido: null })] })).includes('    Datos solicitados: —\n'));
  });
});

// El primer párrafo de los avisos de la víspera de la licencia del firmante y la DIT en las notas internas (spec
// 2026-12-05-parrafo-de-la-vispera, 2; textos del usuario, palabra por palabra)
describe('el primer párrafo de los avisos de la víspera (spec 2026-12-05)', () => {
  const LICENCIA = { desde: '2027-03-01', hasta: '2027-03-19' };
  const ANTICIPO = 'Con motivo de mi licencia, del 01/03/2027 al 19/03/2027, se anticipan los que corresponde solicitar durante ese período.';
  const PIDE_EXTERNA = 'Informo a Ud. que los conjuntos de datos detallados a continuación, publicados en el Portal de Datos Abiertos Municipal y provistos por otras áreas municipales y organismos, requieren ser actualizados.';
  const SOLICITA_EXTERNA = 'Solicito tenga a bien gestionar, por las vías administrativas correspondientes, ante las áreas responsables, la remisión de la información actualizada en formato digital editable (Excel, CSV, etc.), con los datos del período que se indica en cada caso.';
  const PIDE_INTERNA = 'Informo a Ud. que los conjuntos de datos de gestión interna detallados a continuación, publicados en el Portal de Datos Abiertos Municipal, requieren ser actualizados.';
  const SOLICITA_INTERNA = 'En tal sentido, solicito tenga a bien gestionar su actualización ante la Dirección de Investigación Territorial o el área de esta Dirección General responsable de su producción.';
  const PREAVISO_EXTERNA = 'Informo a Ud. que los conjuntos de datos detallados a continuación, publicados en el Portal de Datos Abiertos Municipal y provistos por otras áreas municipales y organismos, son los que corresponde solicitar durante mi licencia. La presente es un aviso anticipado, para su conocimiento: cada solicitud será presentada en su fecha, conforme a la autorización que se indica a continuación.';
  const PREAVISO_INTERNA = 'Informo a Ud. que los conjuntos de datos de gestión interna detallados a continuación, publicados en el Portal de Datos Abiertos Municipal y confeccionados por la Dirección de Investigación Territorial, son los que corresponde solicitar durante mi licencia. La presente es un aviso anticipado, para su conocimiento: cada solicitud será presentada en su fecha, conforme a la autorización que se indica a continuación.';
  const REITERACION_INTERNA = 'Informo a Ud. el estado, al día de la fecha, de los conjuntos de datos de gestión interna informados oportunamente que continúan pendientes de actualización en el Portal de Datos Abiertos Municipal. Solicito tenga a bien gestionar su actualización ante la Dirección de Investigación Territorial o el área de esta Dirección General responsable de su producción.';
  const REITERACION_EXTERNA = 'Informo a Ud. el estado, al día de la fecha, de los conjuntos de datos informados oportunamente que continúan pendientes de actualización en el Portal de Datos Abiertos Municipal. Solicito tenga a bien gestionar, por las vías administrativas correspondientes, ante las áreas responsables, la remisión de la información actualizada en formato digital editable (Excel, CSV, etc.).';
  const conVispera = (version, cambios = {}) => nota({ vispera: { version, ...LICENCIA }, ...cambios });

  it('preaviso externa', () => {
    assert.equal(conVispera('preaviso', { gestion: 'externa' }).parrafoInicial, PREAVISO_EXTERNA);
  });

  it('preaviso interna, con la DIT', () => {
    assert.equal(conVispera('preaviso').parrafoInicial, PREAVISO_INTERNA);
  });

  it('pedido externa: la solicitud de siempre con la oración de la licencia después de la primera', () => {
    assert.equal(conVispera('pedido', { gestion: 'externa' }).parrafoInicial, `${PIDE_EXTERNA} ${ANTICIPO} ${SOLICITA_EXTERNA}`);
  });

  it('pedido interna, con la DIT', () => {
    assert.equal(conVispera('pedido').parrafoInicial, `${PIDE_INTERNA} ${ANTICIPO} ${SOLICITA_INTERNA}`);
  });

  it('sin víspera, la solicitud interna nombra a la DIT', () => {
    assert.equal(nota().parrafoInicial, `${PIDE_INTERNA} ${SOLICITA_INTERNA}`);
    assert.equal(nota({ vispera: null }).parrafoInicial, `${PIDE_INTERNA} ${SOLICITA_INTERNA}`);
  });

  it('la reiteración interna nombra a la DIT', () => {
    assert.equal(nota({ tipo: 'reiteracion' }).parrafoInicial, REITERACION_INTERNA);
  });

  it('la solicitud y la reiteración externas no cambian', () => {
    assert.equal(nota({ gestion: 'externa' }).parrafoInicial, `${PIDE_EXTERNA} ${SOLICITA_EXTERNA}`);
    assert.equal(nota({ tipo: 'reiteracion', gestion: 'externa' }).parrafoInicial, REITERACION_EXTERNA);
  });

  it('una reiteración ignora la víspera', () => {
    for (const version of ['preaviso', 'pedido']) {
      assert.equal(conVispera(version, { tipo: 'reiteracion' }).parrafoInicial, REITERACION_INTERNA, version);
      assert.equal(conVispera(version, { tipo: 'reiteracion', gestion: 'externa' }).parrafoInicial, REITERACION_EXTERNA, version);
    }
  });

  it('el HTML y el texto plano llevan el mismo párrafo', () => {
    for (const version of ['preaviso', 'pedido']) {
      const n = conVispera(version);
      assert.ok(renderHtml(n).includes(`>${n.parrafoInicial}</p>`), version);
      assert.ok(renderTexto(n).includes(`\n${n.parrafoInicial}\n`), version);
    }
  });
});

// Los datasets que ya tienen su nota DGMIT en el ciclo (nota_dgmit, que suma prepararContenido) van en una tabla aparte del aviso
// externo; si todos la tienen, la nota sale como constancia (spec 2026-12-21-pedido-con-nota-dgmit, 5; textos aprobados por el usuario)
describe('aviso externo con la nota DGMIT ya entregada (spec 2026-12-21)', () => {
  const NOTA = { numero: '90/26', tipo: 'solicitud', recibida: '2026-07-17' };
  const INTRO = 'Los siguientes conjuntos de datos se encuentran próximos a cumplir su plazo de actualización:';
  const INTRO_CON_NOTA = 'Los siguientes conjuntos de datos, también próximos a cumplir su plazo de actualización, ya tienen la nota de esa Dirección General. Se informan como constancia y no requieren una nueva nota:';
  // Sin la tabla de próximos arriba y con un párrafo que pide (la víspera): la misma, sin «también»
  const INTRO_SIN_PROXIMOS = INTRO_CON_NOTA.replace(', también próximos', ', próximos');
  const CONSTANCIA = 'Informo a Ud. que los conjuntos de datos detallados a continuación, publicados en el Portal de Datos Abiertos Municipal y provistos por otras áreas municipales y organismos, requieren ser actualizados y ya tienen la nota de esa Dirección General. La presente queda como constancia de la solicitud en su fecha: no se requiere una nueva nota.';
  const COLUMNAS = ['Conjunto de datos', 'Área responsable', 'Frecuencia', 'Nota DGMIT', 'Datos solicitados'];
  const con = (cambios = {}) => dataset({ id: 1, titulo: 'Con', requiere_nota: 1, nota_dgmit: NOTA, ...cambios });
  const sin = (cambios = {}) => dataset({ id: 2, titulo: 'Sin', requiere_nota: 1, nota_dgmit: null, ...cambios });
  const externa = (datasets, cambios = {}) => nota({ gestion: 'externa', datasets, ...cambios });
  // Los mismos datasets, como llegaban antes: sin la clave
  const sinLaClave = (datasets) => datasets.map(({ nota_dgmit, ...resto }) => resto);
  const titulos = (n) => n.secciones.map(s => [s.clave, s.filas.map(f => f.valores[0])]);

  it('algunos con nota: dos tablas, cada una con sus columnas, y el párrafo de siempre', () => {
    const n = externa([con(), sin()]);
    assert.deepEqual(titulos(n), [['proximo', ['Sin']], ['con_nota', ['Con']]]);
    const [proximos, conNota] = n.secciones;
    assert.equal(proximos.introduccion, INTRO);
    assert.equal(proximos.columnas[3], 'Requiere nota DGMIT');
    assert.equal(conNota.titulo, 'Con nota DGMIT ya entregada');
    assert.equal(conNota.introduccion, INTRO_CON_NOTA);
    assert.deepEqual(conNota.columnas, COLUMNAS);
    assert.deepEqual(conNota.filas[0].valores, ['Con', 'Área Uno', 'Anualmente', 'N° 90/26 (17/07/2026)', 'Del 01/01/2026 al 30/11/2026']);
    assert.equal(conNota.filas[0].situacion, null);
    assert.equal(conNota.proporciones, undefined, 'el PDF usa las de 5 columnas');
    assert.equal(n.parrafoInicial, externa(sinLaClave([con(), sin()])).parrafoInicial);
    assert.equal(n.anexo, 'Anexo: reporte de los conjuntos de datos (2 hojas).');
    const html = renderHtml(n);
    assert.ok(html.indexOf('<b>Próximos a vencer</b>') < html.indexOf('<b>Con nota DGMIT ya entregada</b>'));
    assert.ok(html.includes(`>${INTRO_CON_NOTA}</p>`) && html.includes('>Nota DGMIT</th>') && html.includes('>N° 90/26 (17/07/2026)</td>'));
    const texto = renderTexto(n);
    assert.ok(texto.includes(INTRO_CON_NOTA) && texto.includes('    Nota DGMIT: N° 90/26 (17/07/2026)\n'), texto);
  });

  it('todos con nota: solo la segunda tabla, con la presentación de siempre, y el párrafo de constancia', () => {
    const n = externa([con(), con({ id: 3, titulo: 'Otro' })]);
    assert.deepEqual(titulos(n), [['con_nota', ['Con', 'Otro']]]);
    assert.equal(n.secciones[0].titulo, 'Con nota DGMIT ya entregada');
    assert.equal(n.secciones[0].introduccion, INTRO);
    assert.equal(n.parrafoInicial, CONSTANCIA);
    assert.ok(renderHtml(n).includes(`>${CONSTANCIA}</p>`) && renderTexto(n).includes(`\n${CONSTANCIA}\n`));
    assert.ok(!renderHtml(n).includes('Solicito tenga a bien'));
  });

  it('en la víspera de una licencia, el párrafo es siempre el de la víspera', () => {
    for (const version of ['preaviso', 'pedido']) {
      const vispera = { version, desde: '2027-03-01', hasta: '2027-03-19' };
      for (const datasets of [[con()], [con(), sin()]]) {
        const n = externa(datasets, { vispera });
        assert.equal(n.parrafoInicial, externa(sinLaClave(datasets), { vispera }).parrafoInicial, version);
        assert.notEqual(n.parrafoInicial, CONSTANCIA);
        const { clave, introduccion } = n.secciones.at(-1);
        assert.deepEqual([clave, introduccion], ['con_nota', datasets.length === 1 ? INTRO_SIN_PROXIMOS : INTRO_CON_NOTA], version);
      }
    }
  });

  it('sin ninguna nota, el HTML y el texto son los mismos que sin el dato', () => {
    const datasets = [sin({ antecedente: { cantidad: 1, primera: '2026-10-01', ultima: '2026-10-01' } }), sin({ id: 3, titulo: 'Otro', vencimiento: '2027-01-31' })];
    const [n, antes] = [externa(datasets), externa(sinLaClave(datasets))];
    assert.deepEqual(n, antes);
    assert.equal(renderHtml(n), renderHtml(antes));
    assert.equal(renderTexto(n), renderTexto(antes));
  });

  it('la interna y las reiteraciones no miran la nota', () => {
    for (const [tipo, gestion] of [['aviso', 'interna'], ['reiteracion', 'interna'], ['reiteracion', 'externa']]) {
      const datasets = [con(), sin(), con({ id: 4, titulo: 'Vencido', vencimiento: '2026-10-31' })];
      assert.deepEqual(nota({ tipo, gestion, datasets }), nota({ tipo, gestion, datasets: sinLaClave(datasets) }), `${tipo} ${gestion}`);
    }
  });

  it('un vencido de un aviso externo sigue en su tabla aunque tenga nota, y entonces el párrafo pide', () => {
    const vencido = con({ id: 4, titulo: 'Vencido', vencimiento: '2026-10-31' });
    const n = externa([vencido, con(), sin()]);
    assert.deepEqual(titulos(n), [['proximo', ['Sin']], ['con_nota', ['Con']], ['vencido', ['Vencido']]]);
    assert.notEqual(externa([vencido, con()]).parrafoInicial, CONSTANCIA);
    assert.equal(externa([vencido, con()]).secciones[0].introduccion, INTRO_SIN_PROXIMOS);
  });

  it('con «Requiere nota DGMIT» en No y una nota entregada, va en la segunda tabla', () => {
    const n = externa([con({ requiere_nota: 0 }), sin({ requiere_nota: 0 })]);
    assert.deepEqual(titulos(n), [['proximo', ['Sin']], ['con_nota', ['Con']]]);
    assert.equal(n.secciones[0].filas[0].valores[3], 'No');
  });

  it('con varios vencimientos, cada tabla agrupa los suyos', () => {
    const enero = { vencimiento: '2027-01-31' };
    const dos = externa([sin(), sin({ id: 3, titulo: 'Sin enero', ...enero }), con(), con({ id: 5, titulo: 'Con enero', ...enero })]);
    assert.deepEqual(dos.secciones.map(s => s.filas.map(f => f.grupo)),
      [['Vence el 31/12/2026', 'Vence el 31/01/2027'], ['Vence el 31/12/2026', 'Vence el 31/01/2027']]);
  });

  it('el antecedente y el párrafo del adelanto siguen', () => {
    const adelantado = { numero: 7, anio: 2026, fecha: '2026-07-10' };
    const antecedente = { cantidad: 1, primera: '2026-07-01', ultima: '2026-07-01' };
    const n = externa([con({ adelantado, antecedente }), sin({ adelantado })]);
    assert.equal(n.secciones[1].filas[0].antecedente, 'Antecedente: notificado a la DGMIT por correo electrónico el 01/07/2026.');
    assert.equal(n.adelanto, 'Este pedido ya se había adelantado por Nota Digital N° 7/26 del 10/07/2026.');
  });

  it('el número de la nota, que se escribe a mano, sale escapado en el HTML', () => {
    const n = externa([con({ nota_dgmit: { ...NOTA, numero: '9<b>&/26' } })]);
    assert.ok(renderHtml(n).includes('>N° 9&lt;b&gt;&amp;/26 (17/07/2026)</td>'));
  });
});

describe('textos del 14/10/2026', () => {
  it('el aviso interno dice "En tal sentido, solicito"', () => {
    assert.ok(nota().parrafoInicial.includes('requieren ser actualizados. En tal sentido, solicito tenga a bien gestionar su actualización'));
  });

  it('ninguna justificación menciona el WhatsApp', () => {
    for (const tipo of ['aviso', 'reiteracion']) {
      const texto = nota({ tipo }).justificacion.join(' ');
      assert.ok(!texto.includes('WhatsApp'), tipo);
      assert.ok(texto.includes('datospublicos@comodoro.gov.ar o mit@comodoro.gov.ar'), tipo);
    }
    assert.equal(nota().justificacion[1],
      'La información actualizada puede ser remitida a los correos electrónicos datospublicos@comodoro.gov.ar o mit@comodoro.gov.ar. Una vez recibida, será publicada en el Portal de Datos Abiertos Municipal en cumplimiento del Artículo 9° de la mencionada ordenanza.');
    assert.equal(nota({ tipo: 'reiteracion' }).justificacion[0],
      'La presente se enmarca en la Ordenanza N° 17.662/23, que promueve mantener actualizados los datos en el Portal de Datos Abiertos Municipal (datos.comodoro.gov.ar). La información actualizada puede ser remitida a datospublicos@comodoro.gov.ar o mit@comodoro.gov.ar, y será publicada en cumplimiento del Artículo 9° de la mencionada ordenanza.');
  });

  it('el aviso lleva la línea del anexo con la cantidad de hojas', () => {
    assert.equal(nota().anexo, 'Anexo: reporte de los conjuntos de datos (1 hoja).');
    assert.equal(nota({ datasets: [dataset(), dataset({ id: 2, titulo: 'Dataset B' })] }).anexo,
      'Anexo: reporte de los conjuntos de datos (2 hojas).');
  });

  it('la línea del anexo va antes de "Justificación:" en el HTML y en el texto, en el aviso y en la reiteración', () => {
    for (const [tipo, linea] of [
      ['aviso', 'Anexo: reporte de los conjuntos de datos (1 hoja).'], ['reiteracion', 'Anexo: seguimiento de los conjuntos de datos (1 hoja).']
    ]) {
      const html = renderHtml(nota({ tipo }));
      assert.ok(html.includes(`>${linea}</p>`) && html.indexOf(linea) < html.indexOf('Justificación:'), tipo);
      const texto = renderTexto(nota({ tipo }));
      assert.ok(texto.includes(`\n${linea}\n`) && texto.indexOf(linea) < texto.indexOf('Justificación:'), tipo);
    }
  });

  it('el email del aviso anuncia nota y anexo', () => {
    assert.ok(renderHtml(nota()).includes('>SE ADJUNTAN NOTA Y ANEXO EN PDF</p>'));
    assert.ok(renderTexto(nota()).startsWith('SE ADJUNTAN NOTA Y ANEXO EN PDF\n\n'));
  });
});

// La reiteración lleva su anexo: una hoja del Seguimiento por dataset (spec 2026-10-20-requiere-nota-y-anexo-reiteracion, 2.3)
describe('anexo de la reiteración', () => {
  it('la reiteración anuncia el anexo de seguimiento (N hojas / 1 hoja) y su primera línea es SE ADJUNTAN NOTA Y ANEXO EN PDF; autorización y auditoría siguen con SE ADJUNTA NOTA EN PDF', () => {
    const CON_ANEXO = '<p style="margin:0 0 20px;color:#800000;font-weight:bold;">SE ADJUNTAN NOTA Y ANEXO EN PDF</p>';
    for (const gestion of ['interna', 'externa']) {
      const una = nota({ tipo: 'reiteracion', gestion });
      assert.equal(una.anexo, 'Anexo: seguimiento de los conjuntos de datos (1 hoja).', gestion);
      // Cuenta todos los datasets de la nota: los próximos a vencer y los vencidos
      const tres = nota({
        tipo: 'reiteracion', gestion,
        datasets: [dataset(), dataset({ id: 2, titulo: 'Dataset B', vencimiento: '2026-10-31' }), dataset({ id: 3, titulo: 'Dataset C' })]
      });
      assert.equal(tres.anexo, 'Anexo: seguimiento de los conjuntos de datos (3 hojas).', gestion);
      assert.equal(una.avisoAdjunto, 'SE ADJUNTAN NOTA Y ANEXO EN PDF', gestion);
      const html = renderHtml(una);
      assert.ok(html.includes(CON_ANEXO) && html.indexOf(CON_ANEXO) < html.indexOf('REF.:'), gestion);
      assert.ok(renderTexto(una).startsWith('SE ADJUNTAN NOTA Y ANEXO EN PDF\n\nREF.: "Reiteración – '), gestion);
    }

    const autorizacion = construirNotaDeAutorizacion({
      numero: 15, anio: 2026, fecha: '2026-11-25',
      firma: { titular: { nombre: 'Persona Titular', cargo: 'Cargo Titular' }, presentante: null, leyenda: null },
      autorizacion: { nombre: 'Persona Autorizada', cargo: 'Cargo Autorizado', desde: '2026-11-26', hasta: '2027-01-14' }
    });
    const auditoria = construirNotaDeAuditoria({ numero: 15, anio: 2026, fecha: '2026-10-19', nuevos: [], reiterados: [], config });
    for (const otra of [autorizacion, auditoria]) {
      assert.equal(otra.avisoAdjunto, 'SE ADJUNTA NOTA EN PDF', otra.tipo);
      assert.equal(otra.anexo, null, otra.tipo);
      const html = renderHtml(otra);
      assert.ok(html.includes('<p style="margin:0 0 20px;color:#800000;font-weight:bold;">SE ADJUNTA NOTA EN PDF</p>'), otra.tipo);
      assert.ok(!html.includes('Anexo:') && !html.includes('ANEXO'), otra.tipo);
      assert.ok(renderTexto(otra).startsWith('SE ADJUNTA NOTA EN PDF\n\n'), otra.tipo);
    }
  });
});

// Spec 2026-10-17-fechas-datasets, 9 y 18: solo el aviso externo pide el período de cada caso (sin fecha sugerida de envío,
// desde el 18/10/2026); el párrafo del interno no cambia (casi todos sus pedidos son relevamientos, sin fechas)
describe('párrafo inicial con los datos solicitados', () => {
  const FRASE = ', con los datos del período que se indica en cada caso';

  it('el aviso externo, con la frase antes del punto final y sin la fecha sugerida', () => {
    assert.equal(nota({ gestion: 'externa' }).parrafoInicial,
      'Informo a Ud. que los conjuntos de datos detallados a continuación, publicados en el Portal de Datos Abiertos Municipal y provistos por otras áreas municipales y organismos, requieren ser actualizados. Solicito tenga a bien gestionar, por las vías administrativas correspondientes, ante las áreas responsables, la remisión de la información actualizada en formato digital editable (Excel, CSV, etc.), con los datos del período que se indica en cada caso.');
  });

  it('ningún párrafo inicial, ni el HTML ni el texto de la nota, habla de una fecha sugerida', () => {
    for (const tipo of ['aviso', 'reiteracion']) {
      for (const gestion of ['interna', 'externa']) {
        const n = nota({ tipo, gestion });
        assert.ok(![n.parrafoInicial, renderHtml(n), renderTexto(n)].some(t => t.includes('sugerida')), `${tipo} ${gestion}`);
      }
    }
  });

  it('el aviso interno y las reiteraciones no la llevan', () => {
    assert.equal(nota().parrafoInicial,
      'Informo a Ud. que los conjuntos de datos de gestión interna detallados a continuación, publicados en el Portal de Datos Abiertos Municipal, requieren ser actualizados. En tal sentido, solicito tenga a bien gestionar su actualización ante la Dirección de Investigación Territorial o el área de esta Dirección General responsable de su producción.');
    assert.equal(nota({ tipo: 'reiteracion', gestion: 'externa' }).parrafoInicial,
      'Informo a Ud. el estado, al día de la fecha, de los conjuntos de datos informados oportunamente que continúan pendientes de actualización en el Portal de Datos Abiertos Municipal. Solicito tenga a bien gestionar, por las vías administrativas correspondientes, ante las áreas responsables, la remisión de la información actualizada en formato digital editable (Excel, CSV, etc.).');
    for (const [tipo, gestion] of [['aviso', 'interna'], ['reiteracion', 'interna'], ['reiteracion', 'externa']]) {
      const n = nota({ tipo, gestion });
      assert.ok(![n.parrafoInicial, renderHtml(n), renderTexto(n)].some(t => t.includes(FRASE)), `${tipo} ${gestion}`);
    }
  });

  it('el HTML y el texto del aviso externo la llevan una sola vez', () => {
    const n = nota({ gestion: 'externa' });
    assert.equal(renderHtml(n).split(FRASE).length - 1, 1);
    assert.equal(renderTexto(n).split(FRASE).length - 1, 1);
  });
});

describe('textos del 15/10/2026', () => {
  it('ninguna nota menciona el Índice Nacional de Datos Abiertos: el aviso queda con dos párrafos de justificación', () => {
    for (const tipo of ['aviso', 'reiteracion']) {
      for (const gestion of ['interna', 'externa']) {
        const n = nota({ tipo, gestion });
        for (const texto of [n.justificacion.join(' '), renderHtml(n), renderTexto(n)]) {
          assert.ok(!texto.includes('Índice Nacional'), `${tipo} ${gestion}`);
          assert.ok(!texto.includes('Cabe destacar'), `${tipo} ${gestion}`);
        }
      }
    }
    assert.deepEqual(nota().justificacion, [
      'La presente se enmarca en la Ordenanza N° 17.662/23, que promueve mantener actualizados los datos, tanto de áreas municipales como de organismos externos, en el Portal de Datos Abiertos Municipal (datos.comodoro.gov.ar).',
      'La información actualizada puede ser remitida a los correos electrónicos datospublicos@comodoro.gov.ar o mit@comodoro.gov.ar. Una vez recibida, será publicada en el Portal de Datos Abiertos Municipal en cumplimiento del Artículo 9° de la mencionada ordenanza.'
    ]);
  });
});

const AUTORIZADA = { nombre: 'Persona Autorizada', cargo: 'Cargo Autorizado', desde: '2026-11-26', hasta: '2027-01-14' };
const PARRAFO_AUTORIZACION = 'Asimismo, autorizo expresamente a Persona Autorizada, Cargo Autorizado, a presentar las Notas Digitales de esta Dirección que resulten necesarias para mantener el correcto flujo de trabajo durante mi licencia, del 26/11/2026 al 14/01/2027. Quede la presente como constancia de que, durante dicho período, se encargará efectivamente de la continuidad de las tareas y gestiones de esta Dirección.';
const LEYENDA = 'Nota presentada por Persona Autorizada, Cargo Autorizado, quien se encarga efectivamente de la continuidad de las tareas y gestiones de esta Dirección durante la licencia de Persona Titular, Cargo Titular, del 26/11/2026 al 14/01/2027, conforme a la autorización de la Nota Digital N° 15/26.';

describe('firma con autorización (spec 2026-10-15-dias-habiles-licencias-auditoria, 7.2)', () => {
  const firma = {
    titular: { nombre: 'Persona Titular', cargo: 'Cargo Titular' },
    presentante: { nombre: 'Persona Autorizada', cargo: 'Cargo Autorizado' },
    leyenda: LEYENDA
  };

  it('la leyenda cita la nota de autorización', () => {
    assert.equal(textoLeyendaAutorizacion({
      presentante: firma.presentante, titular: firma.titular, nota: { numero: 15, anio: 2026 }, licencia: AUTORIZADA
    }), LEYENDA);
  });

  it('sin firma usa la de la configuración, sin presentante ni leyenda', () => {
    assert.deepEqual(nota().firma, { nombre: 'Nombre de Firma', cargo: 'Cargo de Firma', contratado: false, transitoria: false, presentante: null, leyenda: null });
  });

  it('con la firma del titular sola, la nota firma con sus datos', () => {
    const n = nota({ firma: { titular: { nombre: 'Persona Titular', cargo: 'Cargo Titular' }, presentante: null, leyenda: null } });
    assert.deepEqual(n.firma, { nombre: 'Persona Titular', cargo: 'Cargo Titular', contratado: false, transitoria: false, presentante: null, leyenda: null });
  });

  it('HTML: las dos firmas lado a lado (quien presenta a la izquierda), escapadas, y la leyenda', () => {
    const html = renderHtml(nota({ firma: { ...firma, presentante: { nombre: 'Persona <b>Autorizada</b>', cargo: 'Cargo Autorizado' } } }));
    const izquierda = html.indexOf('<b>Persona &lt;b&gt;Autorizada&lt;/b&gt;</b><br><span style="font-size:14px">Cargo Autorizado</span>');
    const derecha = html.indexOf('<b>Persona Titular</b><br><span style="font-size:14px">Cargo Titular</span>');
    assert.ok(izquierda > 0 && derecha > izquierda, 'quien presenta va antes (a la izquierda) que el titular');
    assert.ok(html.includes('conforme a la autorización de la Nota Digital N° 15/26'));
  });

  // (desde el 21/10/2026, a pedido del usuario, el nombre va en negrita y el cargo en 14px)
  it('HTML sin presentante: el bloque de firma, a la derecha, con el nombre en negrita y el cargo en 14px', () => {
    assert.ok(renderHtml(nota()).includes('<p style="margin:32px 0 0;text-align:right;"><b>Nombre de Firma</b><br><span style="font-size:14px">Cargo de Firma</span></p>'));
  });

  it('texto plano: quien presenta, el titular y la leyenda, antes de la línea de CC', () => {
    assert.ok(renderTexto(nota({ firma })).includes(`Persona Autorizada\nCargo Autorizado\n\nPersona Titular\nCargo Titular\n\n${LEYENDA}\n\nCC. Dir. de Investigación Territorial`));
  });
});

describe('párrafo de autorización en los avisos de la víspera (spec 7.2)', () => {
  it('va inmediatamente después del primer párrafo, antes de las secciones, los contactos y el anexo, en el HTML y en el texto', () => {
    const n = nota({ gestion: 'externa', autorizacion: AUTORIZADA, areas: [{ id: 10, nombre: 'Área Uno', email_principal: 'area@rpad.test' }] });
    assert.equal(n.autorizacion, PARRAFO_AUTORIZACION);
    const html = renderHtml(n);
    const en = (salida, texto) => {
      const i = salida.indexOf(texto);
      assert.ok(i >= 0, `falta "${texto}"`);
      return i;
    };
    const ordenado = (salida) => {
      const orden = ['Informo a Ud. que', 'Asimismo, autorizo expresamente', 'Próximos a vencer', 'Dataset A', 'Datos de contacto de las áreas responsables', 'Anexo: reporte']
        .map(t => en(salida, t));
      assert.deepEqual(orden, [...orden].sort((a, b) => a - b), `orden: ${orden}`);
    };
    ordenado(html);
    // Nada entre el cierre del primer párrafo y el de autorización, ni entre este y el título de la primera sección
    assert.ok(html.includes(`${n.parrafoInicial}</p>\n<p style="margin:0 0 12px;text-align:justify;">${PARRAFO_AUTORIZACION}</p>\n<p style="margin:16px 0 6px;"><b>Próximos a vencer</b></p>`));
    const texto = renderTexto(n);
    ordenado(texto);
    assert.ok(texto.includes(`${n.parrafoInicial}\n\n${PARRAFO_AUTORIZACION}\n\nPróximos a vencer\n`));
  });

  it('en una reiteración y sin contactos también va después del primer párrafo y antes de las secciones', () => {
    const n = nota({ tipo: 'reiteracion', autorizacion: AUTORIZADA });
    const html = renderHtml(n);
    assert.ok(html.includes(`${n.parrafoInicial}</p>\n<p style="margin:0 0 12px;text-align:justify;">${PARRAFO_AUTORIZACION}</p>\n<p style="margin:16px 0 6px;"><b>Próximos a vencer</b></p>`));
    assert.ok(renderTexto(n).includes(`${n.parrafoInicial}\n\n${PARRAFO_AUTORIZACION}\n\nPróximos a vencer\n`));
  });

  it('sin autorización, la nota no lo lleva', () => {
    assert.equal(nota().autorizacion, null);
    assert.ok(!renderHtml(nota()).includes('Asimismo'));
  });
});

// Aviso en su fecha con persona autorizada (spec 2026-10-15-dias-habiles-licencias-auditoria, 7.6): los datasets que la nota
// anticipada de la víspera ya había pedido traen adelantado { numero, anio, fecha }; el aviso de su fecha cita esa nota
describe('textoAdelanto: la nota que adelantó el pedido (spec 7.6)', () => {
  const NOTA_10 = { numero: 10, anio: 2026, fecha: '2026-12-09' };
  const NOTA_11 = { numero: 11, anio: 2026, fecha: '2026-12-22' };
  const adelantado = (titulo, nota) => dataset({ titulo, adelantado: nota });
  const CITA_10 = 'Nota Digital N° 10/26 del 09/12/2026';
  const CITA_11 = 'Nota Digital N° 11/26 del 22/12/2026';

  it('ningún dataset con adelantado (o ninguno): null', () => {
    assert.equal(textoAdelanto([dataset(), dataset({ id: 2, titulo: 'Dataset B' })]), null);
    assert.equal(textoAdelanto([dataset({ adelantado: null })]), null);
    assert.equal(textoAdelanto([]), null);
  });

  it('todos adelantados por la misma nota: "Este pedido …", sea uno o varios', () => {
    const esperado = `Este pedido ya se había adelantado por ${CITA_10}.`;
    assert.equal(textoAdelanto([adelantado('Título A', NOTA_10)]), esperado);
    assert.equal(textoAdelanto([adelantado('Título A', NOTA_10), adelantado('Título B', NOTA_10), adelantado('Título C', NOTA_10)]), esperado);
  });

  it('mezcla con uno sin adelantado: nombra el título si es uno', () => {
    assert.equal(textoAdelanto([adelantado('Título A', NOTA_10), dataset({ titulo: 'Título B' })]),
      `El conjunto de datos "Título A" ya se había adelantado por ${CITA_10}.`);
  });

  it('mezcla con uno sin adelantado: nombra los títulos si son varios ("A" y "B"; "A", "B" y "C")', () => {
    assert.equal(textoAdelanto([adelantado('Título A', NOTA_10), dataset({ titulo: 'Título X' }), adelantado('Título B', NOTA_10)]),
      `Los conjuntos de datos "Título A" y "Título B" ya se habían adelantado por ${CITA_10}.`);
    assert.equal(textoAdelanto([adelantado('Título A', NOTA_10), adelantado('Título B', NOTA_10), dataset({ titulo: 'Título X' }), adelantado('Título C', NOTA_10)]),
      `Los conjuntos de datos "Título A", "Título B" y "Título C" ya se habían adelantado por ${CITA_10}.`);
  });

  it('dos notas distintas: una oración por nota, en el orden de su primera aparición, separadas por un espacio', () => {
    assert.equal(textoAdelanto([adelantado('Título A', NOTA_10), adelantado('Título B', NOTA_11)]),
      `El conjunto de datos "Título A" ya se había adelantado por ${CITA_10}. El conjunto de datos "Título B" ya se había adelantado por ${CITA_11}.`);
    // El orden es el de los datasets, no el del número de la nota; los de una misma nota se agrupan aunque no sean contiguos
    assert.equal(textoAdelanto([adelantado('Título A', NOTA_11), adelantado('Título B', NOTA_10), adelantado('Título C', NOTA_11), dataset({ titulo: 'Título X' })]),
      `Los conjuntos de datos "Título A" y "Título C" ya se habían adelantado por ${CITA_11}. El conjunto de datos "Título B" ya se había adelantado por ${CITA_10}.`);
  });

  it('la nota es la misma si coinciden número y año: el mismo número de otro año es otra nota', () => {
    assert.equal(textoAdelanto([adelantado('Título A', NOTA_10), adelantado('Título B', { ...NOTA_10, anio: 2027, fecha: '2027-01-05' })]),
      `El conjunto de datos "Título A" ya se había adelantado por ${CITA_10}. El conjunto de datos "Título B" ya se había adelantado por Nota Digital N° 10/27 del 05/01/2027.`);
  });
});

describe('párrafo del adelanto en los avisos en su fecha (spec 7.6)', () => {
  const NOTA_10 = { numero: 10, anio: 2026, fecha: '2026-12-09' };
  const TEXTO = 'Este pedido ya se había adelantado por Nota Digital N° 10/26 del 09/12/2026.';
  // En el HTML las comillas del texto salen escapadas, como todo lo que se escribe ahí
  const conAdelanto = (cambios = {}) => nota({ gestion: 'externa', datasets: [dataset({ adelantado: NOTA_10 })], ...cambios });

  it('el aviso lo lleva en nota.adelanto, con la misma forma que las demás notas', () => {
    assert.equal(conAdelanto().adelanto, TEXTO);
    assert.equal(nota().adelanto, null);
  });

  it('va después del primer párrafo y antes de las secciones, en una línea propia en el texto', () => {
    const n = conAdelanto({ areas: [{ id: 10, nombre: 'Área Uno', email_principal: 'area@rpad.test' }] });
    const html = renderHtml(n);
    assert.ok(html.includes(`${n.parrafoInicial}</p>\n<p style="margin:0 0 12px;text-align:justify;">${TEXTO}</p>\n<p style="margin:16px 0 6px;"><b>Próximos a vencer</b></p>`), html);
    assert.ok(html.indexOf(TEXTO) < html.indexOf('<table'));
    const texto = renderTexto(n);
    assert.ok(texto.includes(`${n.parrafoInicial}\n\n${TEXTO}\n\nPróximos a vencer\n`), texto);
  });

  it('con comillas en el título: el HTML las escapa una sola vez y el texto plano las deja como están', () => {
    const n = conAdelanto({ datasets: [dataset({ titulo: 'Parques & <jardines>', adelantado: NOTA_10 }), dataset({ id: 2 })] });
    assert.equal(n.adelanto, 'El conjunto de datos "Parques & <jardines>" ya se había adelantado por Nota Digital N° 10/26 del 09/12/2026.');
    assert.ok(renderHtml(n).includes('El conjunto de datos &quot;Parques &amp; &lt;jardines&gt;&quot; ya se había adelantado por Nota Digital N° 10/26 del 09/12/2026.</p>'));
    assert.ok(renderTexto(n).includes('\nEl conjunto de datos "Parques & <jardines>" ya se había adelantado por Nota Digital N° 10/26 del 09/12/2026.\n'));
  });

  it('con el párrafo de autorización: primero ese y enseguida el del adelanto', () => {
    const n = conAdelanto({ autorizacion: AUTORIZADA });
    const html = renderHtml(n);
    assert.ok(html.includes(`${n.parrafoInicial}</p>\n<p style="margin:0 0 12px;text-align:justify;">${PARRAFO_AUTORIZACION}</p>\n<p style="margin:0 0 12px;text-align:justify;">${TEXTO}</p>\n<p style="margin:16px 0 6px;"><b>Próximos a vencer</b></p>`), html);
    assert.ok(renderTexto(n).includes(`${n.parrafoInicial}\n\n${PARRAFO_AUTORIZACION}\n\n${TEXTO}\n\nPróximos a vencer\n`));
  });

  it('sin datasets adelantados: adelanto null y el HTML y el texto quedan como siempre', () => {
    const n = nota({ gestion: 'externa' });
    assert.equal(n.adelanto, null);
    const html = renderHtml(n);
    assert.ok(html.includes(`${n.parrafoInicial}</p>\n<p style="margin:16px 0 6px;"><b>Próximos a vencer</b></p>`));
    assert.ok(!html.includes('adelantado'));
    assert.ok(renderTexto(n).includes(`${n.parrafoInicial}\n\nPróximos a vencer\n`));
    assert.ok(!renderTexto(n).includes('adelantado'));
  });

  it('la reiteración no lo lleva, aunque un dataset haya tenido adelantado', () => {
    const n = nota({ tipo: 'reiteracion', datasets: [dataset({ adelantado: NOTA_10 })] });
    assert.equal(n.adelanto, null);
    assert.ok(!renderHtml(n).includes('adelantado'));
    assert.ok(!renderTexto(n).includes('adelantado'));
  });

  it('las notas de autorización y de auditoría tampoco', () => {
    const firmaTitular = { titular: { nombre: 'Persona Titular', cargo: 'Cargo Titular' }, presentante: null, leyenda: null };
    assert.equal(construirNotaDeAutorizacion({ numero: 15, anio: 2026, fecha: '2026-11-25', firma: firmaTitular, autorizacion: AUTORIZADA }).adelanto, null);
    assert.equal(construirNotaDeAuditoria({ numero: 15, anio: 2026, fecha: '2026-10-19', nuevos: [], reiterados: [], config }).adelanto, null);
  });
});

describe('reiteración: "Informado en" con más de un aviso (spec 7.6)', () => {
  const PRIMERO = { numero: 10, anio: 2026, fecha: '2026-12-09' };
  const SEGUNDO = { numero: 11, anio: 2026, fecha: '2026-12-22' };
  const TERCERO = { numero: 1, anio: 2027, fecha: '2027-01-04' };
  const ANTECEDENTE = { cantidad: 1, primera: '2026-10-01', ultima: '2026-10-01' };
  const reiteracion = (cambios) => nota({ tipo: 'reiteracion', gestion: 'externa', fecha: '2027-01-20', datasets: [dataset({ vencimiento: '2027-01-31', ...cambios })] });
  const celda = (n) => n.secciones[0].filas[0].valores.at(-1);

  it('dos avisos: "Nota Digital N° 10/26 (09/12/2026) y N° 11/26 (22/12/2026)"', () => {
    const n = reiteracion({ informado: { ...PRIMERO, tambien: [SEGUNDO] } });
    assert.equal(celda(n), 'Nota Digital N° 10/26 (09/12/2026) y N° 11/26 (22/12/2026)');
    assert.ok(renderHtml(n).includes('>Nota Digital N° 10/26 (09/12/2026) y N° 11/26 (22/12/2026)</td>'));
    assert.ok(renderTexto(n).includes('    Informado en: Nota Digital N° 10/26 (09/12/2026) y N° 11/26 (22/12/2026)\n'));
  });

  it('tres avisos: separados por comas y "y" antes del último', () => {
    const n = reiteracion({ informado: { ...PRIMERO, tambien: [SEGUNDO, TERCERO] } });
    assert.equal(celda(n), 'Nota Digital N° 10/26 (09/12/2026), N° 11/26 (22/12/2026) y N° 1/27 (04/01/2027)');
  });

  it('con "reiterado" y con la segunda oración del antecedente: igual que con un solo aviso', () => {
    const f = reiteracion({ informado: { ...PRIMERO, tambien: [SEGUNDO] }, reiteraciones: 2, antecedente: ANTECEDENTE }).secciones[0].filas[0];
    assert.equal(f.valores.at(-1), 'Nota Digital N° 10/26 (09/12/2026) y N° 11/26 (22/12/2026) – reiterado 2 veces.');
    assert.equal(f.informadoAnterior, 'Anteriormente notificado DGMIT por e-mail el 01/10/2026');
  });

  it('un aviso con tambien vacío o sin la clave: como siempre', () => {
    assert.equal(celda(reiteracion({ informado: { ...PRIMERO, tambien: [] } })), 'Nota Digital N° 10/26 (09/12/2026)');
    assert.equal(celda(reiteracion({ informado: PRIMERO })), 'Nota Digital N° 10/26 (09/12/2026)');
    assert.equal(celda(reiteracion({ informado: null })), 'Sin aviso previo');
  });

  it('la columna "Solicitado en" de la nota de auditoría no cambia', () => {
    const baja = {
      id: 9, tipo_cambio: 'eliminar', dataset_titulo: 'Dataset Viejo', usuario_nombre: 'Persona Titular', usuario_cargo: null,
      fecha_propuesta: '2026-10-01', datos_nuevos: { eliminado: true }, datos_anteriores: { titulo: 'Dataset Viejo' },
      solicitado: { numero: 12, anio: 2026, fecha: '2026-10-09', reiteraciones: 1 }
    };
    const n = construirNotaDeAuditoria({ numero: 15, anio: 2026, fecha: '2026-10-19', nuevos: [], reiterados: [baja], config });
    assert.equal(n.secciones[0].filas[0].valores.at(-1), 'Nota Digital N° 12/26 (09/10/2026) – reiterado 1 vez');
  });
});

describe('nota de autorización (spec 7.2)', () => {
  const firmaTitular = { titular: { nombre: 'Persona Titular', cargo: 'Cargo Titular' }, presentante: null, leyenda: null };
  const autorizacion = construirNotaDeAutorizacion({ numero: 15, anio: 2026, fecha: '2026-11-25', firma: firmaTitular, autorizacion: AUTORIZADA });

  it('asunto, texto y firma del titular, sin gestión, tablas ni justificación', () => {
    assert.equal(autorizacion.asunto, 'Nota Digital N° 15/26 – Ref.: Autorización para la presentación de Notas Digitales (licencia del 26/11/2026 al 14/01/2027)');
    assert.equal(autorizacion.tipo, 'autorizacion');
    assert.equal(autorizacion.gestion, null);
    assert.equal(autorizacion.parrafoInicial, 'Por medio de la presente autorizo expresamente a Persona Autorizada, Cargo Autorizado, a presentar las Notas Digitales de esta Dirección que resulten necesarias para mantener el correcto flujo de trabajo durante mi licencia, del 26/11/2026 al 14/01/2027. Quede asimismo constancia de que, durante dicho período, se encargará efectivamente de la continuidad de las tareas y gestiones de esta Dirección.');
    assert.deepEqual(autorizacion.firma, { nombre: 'Persona Titular', cargo: 'Cargo Titular', contratado: false, transitoria: false, presentante: null, leyenda: null });
  });

  it('HTML y texto sin "Justificación:" y con el párrafo', () => {
    for (const salida of [renderHtml(autorizacion), renderTexto(autorizacion)]) {
      assert.ok(!salida.includes('Justificación'));
      assert.ok(salida.includes('autorizo expresamente a Persona Autorizada'));
      assert.ok(salida.includes('SE ADJUNTA NOTA EN PDF'));
    }
  });

  it('prueba: N° PRUEBA y [PRUEBA] en el asunto', () => {
    const prueba = construirNotaDeAutorizacion({ esPrueba: true, fecha: '2026-11-25', firma: firmaTitular, autorizacion: AUTORIZADA });
    assert.match(prueba.asunto, /^\[PRUEBA\] Nota Digital N° PRUEBA – /);
  });
});

describe('asunto de un aviso anticipado (spec 7.3)', () => {
  it('nombra el rango de meses de los vencimientos en lugar del mes de la nota', () => {
    assert.equal(nota({ rangoVencimientos: { desde: '2027-01-20', hasta: '2027-03-31' } }).asunto,
      `Nota Digital N° 12/26 – Ref.: ${REF} (gestión interna – vencimientos de enero a marzo 2027)`);
    assert.equal(nota({ rangoVencimientos: { desde: '2026-12-15', hasta: '2027-02-10' } }).asunto,
      `Nota Digital N° 12/26 – Ref.: ${REF} (gestión interna – vencimientos de diciembre 2026 a febrero 2027)`);
    assert.equal(nota({ rangoVencimientos: { desde: '2027-01-20', hasta: '2027-01-31' } }).asunto,
      `Nota Digital N° 12/26 – Ref.: ${REF} (gestión interna – vencimientos de enero 2027)`);
  });
});

describe('nota de auditoría (spec 2026-10-15-dias-habiles-licencias-auditoria, 10)', () => {
  const REF_AUDITORIA = 'Solicitud de auditoría de cambios en el Registro Permanente de Actualización de Datasets';
  const CATALOGOS = {
    areas: { 10: 'Área Uno', 11: 'Área Dos' }, frecuencias: { 6: 'Anualmente' }, temas: { 1: 'Economía y Finanzas' },
    formatos: { 1: 'CSV', 2: 'XLSX' }
  };
  // Una modificación como la guarda el RPAD: datos_anteriores con las fechas con hora (un Date de mysql2 pasado a JSON)
  const modificacion = (cambios = {}) => ({
    id: 7, tipo_cambio: 'editar', dataset_titulo: 'Presupuesto Municipal', usuario_nombre: 'Persona Editora',
    usuario_cargo: 'Cargo de Prueba', fecha_propuesta: '2026-10-16',
    datos_anteriores: {
      titulo: 'Presupuesto Municipal', area_id: 10, frecuencia_id: 6, formatos: [1, 2], descripcion: 'Igual',
      proxima_actualizacion: '2026-03-15T03:00:00.000Z'
    },
    datos_nuevos: {
      titulo: 'Presupuesto Municipal', area_id: 11, frecuencia_id: 6, formatos: [2, 1], descripcion: 'Igual',
      proxima_actualizacion: '2027-03-15'
    },
    ...cambios
  });
  const ALTA = {
    id: 8, tipo_cambio: 'crear', dataset_titulo: null, usuario_nombre: 'Persona Auditora', usuario_cargo: null,
    fecha_propuesta: '2026-10-07', datos_anteriores: null,
    datos_nuevos: {
      titulo: 'Dataset Nuevo', area_id: 10, tema_principal_id: 1, frecuencia_id: 6, tipo_gestion: 'externa', formatos: [1],
      descripcion: '', url_dataset: 'https://datos.comodoro.gov.ar/dataset/nuevo'
    }
  };
  const BAJA = {
    id: 9, tipo_cambio: 'eliminar', dataset_titulo: 'Dataset Viejo', usuario_nombre: 'Persona Titular', usuario_cargo: 'Director',
    fecha_propuesta: '2026-10-01', datos_nuevos: { eliminado: true },
    datos_anteriores: { titulo: 'Dataset Viejo', area_id: 11, frecuencia_id: 6, tipo_gestion: 'interna', descripcion: null },
    solicitado: { numero: 12, anio: 2026, fecha: '2026-10-09', reiteraciones: 0 }
  };
  const auditoria = (cambios = {}) => construirNotaDeAuditoria({
    numero: 15, anio: 2026, fecha: '2026-10-19', nuevos: [modificacion()], reiterados: [], catalogos: CATALOGOS, config, ...cambios
  });

  it('asunto y encabezado: con cambios nuevos, solo con reiterados y de prueba', () => {
    assert.equal(auditoria().asunto, `Nota Digital N° 15/26 – Ref.: ${REF_AUDITORIA}`);
    assert.equal(auditoria({ nuevos: [], reiterados: [BAJA] }).asunto, `Nota Digital N° 15/26 – Ref.: Reiteración – ${REF_AUDITORIA}`);
    assert.equal(auditoria({ numero: null, anio: null, esPrueba: true }).asunto, `[PRUEBA] Nota Digital N° PRUEBA – Ref.: ${REF_AUDITORIA}`);
    const nota = auditoria();
    assert.deepEqual([nota.tipo, nota.gestion, nota.ref, nota.anexo, nota.lineaCc], ['auditoria', null, REF_AUDITORIA, null, '']);
    assert.equal(nota.destinatario, 'DIRECCIÓN GENERAL DE MODERNIZACIÓN E INVESTIGACIÓN TERRITORIAL');
    assert.equal(nota.remitente, 'DIRECCIÓN DE DATOS PÚBLICOS Y COMUNICACIÓN');
    assert.equal(nota.fechaLarga, '19 de octubre de 2026');
    assert.deepEqual(nota.justificacion, []);
  });

  it('párrafo inicial, "Qué implica la auditoría" e "Importancia", con los textos de la spec', () => {
    const nota = auditoria();
    assert.equal(nota.parrafoInicial, 'Me dirijo a Ud. a fin de solicitarle la auditoría de los cambios propuestos en el Registro Permanente de Actualización de Datasets (RPAD) que se detallan a continuación, que se encuentran pendientes de verificación. Conforme al procedimiento de doble verificación, cada modificación del registro debe ser revisada y aprobada por una persona distinta de quien la propuso antes de aplicarse.');
    assert.deepEqual(nota.apartados, [
      {
        titulo: 'Qué implica la auditoría:',
        parrafos: ['La auditoría consiste en verificar que:'],
        items: [
          'los datos coincidan con la información remitida por el área responsable;',
          'el enlace al Portal de Datos Abiertos funcione y muestre la versión informada;',
          'las fechas de última y próxima actualización sean coherentes con la frecuencia del conjunto de datos y que la próxima actualización sea el último día de un mes;',
          'el título, la descripción, el área, los temas, los formatos y "qué se solicita" sean correctos.'
        ],
        cierre: [`Cada cambio se aprueba o se rechaza, con un comentario, desde el RPAD: ${RPAD_URL}/perfil.html (sección "Para revisar").`]
      },
      {
        titulo: 'Importancia:',
        parrafos: ['Mientras un cambio no se audita, el conjunto de datos permanece bloqueado para nuevas modificaciones y el registro no refleja su estado real, lo que afecta los avisos y reiteraciones que emite esta Dirección y el cumplimiento de la Ordenanza N° 17.662/23. Por ello, solicito tenga a bien realizar la auditoría a la brevedad.'],
        items: [],
        cierre: []
      }
    ]);
  });

  it('tablas de nuevos y reiterados: tipo, quién propuso, fecha y días hábiles pendiente', () => {
    const nota = auditoria({ nuevos: [modificacion(), ALTA], reiterados: [BAJA] });
    assert.deepEqual(nota.secciones.map(s => [s.clave, s.titulo, s.introduccion]), [
      ['nuevo', 'Cambios pendientes de auditoría', ''],
      ['reiterado', 'Cambios ya solicitados que continúan pendientes', '']
    ]);
    assert.deepEqual(nota.secciones[0].columnas,
      ['Conjunto de datos', 'Tipo de cambio', 'Propuesto por', 'Fecha de la propuesta', 'Días hábiles pendiente']);
    // 16/10 → 19/10: 1 día hábil; 07/10 → 19/10: 8 (el 12/10 es trasladable y cuenta); 01/10 → 19/10: 12
    assert.deepEqual(nota.secciones[0].filas.map(f => f.valores), [
      ['Presupuesto Municipal', 'Modificación', 'Persona Editora, Cargo de Prueba', '16/10/2026', '1'],
      ['Dataset Nuevo', 'Alta', 'Persona Auditora', '07/10/2026', '8']
    ]);
    assert.equal(nota.secciones[1].columnas.at(-1), 'Solicitado en');
    assert.deepEqual(nota.secciones[1].filas[0].valores,
      ['Dataset Viejo', 'Baja', 'Persona Titular, Director', '01/10/2026', '12', 'Nota Digital N° 12/26 (09/10/2026)']);
    assert.deepEqual(auditoria({ nuevos: [], reiterados: [BAJA] }).secciones.map(s => s.clave), ['reiterado']);
  });

  // Personal contratado (pedido del usuario el 16/10/2026): "Propuesto por" dice "personal contratado, cumpliendo funciones de"
  // antes del cargo. La introducción del detalle no nombra el cargo: queda igual.
  it('"Propuesto por" de una persona contratada; sin contrato, sin cargo y en el detalle, como siempre', () => {
    const contratada = auditoria({ nuevos: [modificacion({ usuario_contratado: true }), { ...ALTA, usuario_contratado: true }], reiterados: [{ ...BAJA, usuario_contratado: false }] });
    assert.deepEqual(contratada.secciones.map(s => s.filas.map(f => f.valores[2])), [
      ['Persona Editora, personal contratado, cumpliendo funciones de Cargo de Prueba', 'Persona Auditora'],
      ['Persona Titular, Director']
    ]);
    assert.equal(auditoria().secciones[0].filas[0].valores[2], 'Persona Editora, Cargo de Prueba');
    assert.equal(contratada.detalles.secciones[0].introduccion, 'Propuesta por Persona Editora el 16/10/2026. Campos que cambian, con el valor anterior y el nuevo:');
    assert.ok(renderHtml(contratada).includes('>Persona Editora, personal contratado, cumpliendo funciones de Cargo de Prueba</td>'));
    assert.ok(renderTexto(contratada).includes('    Propuesto por: Persona Editora, personal contratado, cumpliendo funciones de Cargo de Prueba\n'));
  });

  // Personal de planta transitoria (spec 2026-12-18-planta-transitoria): "Propuesto por" dice "personal de planta transitoria,
  // cumpliendo funciones de" antes del cargo; sin cargo, solo el nombre
  it('"Propuesto por" de una persona de planta transitoria; sin cargo, solo el nombre', () => {
    const transitoria = auditoria({ nuevos: [modificacion({ usuario_transitoria: true }), { ...ALTA, usuario_transitoria: true }], reiterados: [{ ...BAJA, usuario_transitoria: false }] });
    assert.deepEqual(transitoria.secciones.map(s => s.filas.map(f => f.valores[2])), [
      ['Persona Editora, personal de planta transitoria, cumpliendo funciones de Cargo de Prueba', 'Persona Auditora'],
      ['Persona Titular, Director']
    ]);
    assert.ok(renderHtml(transitoria).includes('>Persona Editora, personal de planta transitoria, cumpliendo funciones de Cargo de Prueba</td>'));
    assert.ok(renderTexto(transitoria).includes('    Propuesto por: Persona Editora, personal de planta transitoria, cumpliendo funciones de Cargo de Prueba\n'));
  });

  it('"Solicitado en" cuenta las reiteraciones: 1 vez, 2 veces', () => {
    const solicitado = (reiteraciones) => auditoria({ nuevos: [], reiterados: [{ ...BAJA, solicitado: { ...BAJA.solicitado, reiteraciones } }] })
      .secciones[0].filas[0].valores[5];
    assert.equal(solicitado(1), 'Nota Digital N° 12/26 (09/10/2026) – reiterado 1 vez');
    assert.equal(solicitado(2), 'Nota Digital N° 12/26 (09/10/2026) – reiterado 2 veces');
  });

  it('detalle de una modificación: solo los campos que cambian, con las etiquetas del formulario y los nombres de los catálogos', () => {
    const { detalles } = auditoria();
    assert.equal(detalles.titulo, 'Detalle de cada cambio');
    const [detalle] = detalles.secciones;
    assert.equal(detalle.titulo, '1. Presupuesto Municipal – Modificación');
    assert.equal(detalle.introduccion, 'Propuesta por Persona Editora el 16/10/2026. Campos que cambian, con el valor anterior y el nuevo:');
    assert.deepEqual(detalle.columnas, ['Campo', 'Valor anterior', 'Valor nuevo']);
    // Los formatos [1, 2] y [2, 1] son los mismos; la descripción no cambió; la fecha con hora es el 15/03/2026
    assert.deepEqual(detalle.filas.map(f => f.valores), [
      ['Área Responsable', 'Área Uno', 'Área Dos'],
      ['Próxima actualización', '15/03/2026', '15/03/2027']
    ]);
  });

  // Spec 2026-10-17-fechas-datasets, 9: un registro de actualización (POST /datasets/:id/actualizar, Task 4) es una edición
  // con la marca registro_actualizacion. Se llama "Actualización" y su detalle son siempre sus cuatro fechas.
  describe('registro de actualización', () => {
    // Como lo guarda el RPAD: datos_anteriores con las fechas del dataset ('AAAA-MM-DD' o null; las de un cambio viejo
    // pueden traer hora) y datos_nuevos con lo registrado
    const registro = (cambios = {}) => ({
      id: 10, tipo_cambio: 'editar', dataset_titulo: 'Pauta Publicitaria', usuario_nombre: 'Persona Editora',
      usuario_cargo: 'Cargo de Prueba', fecha_propuesta: '2026-10-16',
      datos_anteriores: { ultima_actualizacion: '2026-07-10', datos_al: '2026-06-30', proxima_actualizacion: '2026-10-31' },
      datos_nuevos: {
        ultima_actualizacion: '2026-10-14', datos_al: '2026-09-30', proxima_actualizacion: '2027-01-31', recibido_el: '2026-10-13',
        notas: 'Recibido por email', registro_actualizacion: true
      },
      ...cambios
    });
    const conRegistro = (cambio = registro()) => auditoria({ nuevos: [cambio] });
    const FILAS = [
      ['Datos al', '30/06/2026', '30/09/2026'],
      ['Cargado en el portal', '10/07/2026', '14/10/2026'],
      ['Recibido el', '—', '13/10/2026'],
      ['Próxima actualización', '31/10/2026', '31/01/2027']
    ];

    it('se llama "Actualización" en la tabla y en el título del detalle', () => {
      const n = conRegistro();
      assert.deepEqual(n.secciones[0].filas[0].valores, ['Pauta Publicitaria', 'Actualización', 'Persona Editora, Cargo de Prueba', '16/10/2026', '1']);
      assert.equal(n.detalles.secciones[0].titulo, '1. Pauta Publicitaria – Actualización');
    });

    it('el detalle: Datos al, Cargado en el portal, Recibido el y Próxima actualización, en ese orden, con el anterior y el nuevo', () => {
      const [detalle] = conRegistro().detalles.secciones;
      assert.equal(detalle.introduccion, 'Propuesta por Persona Editora el 16/10/2026. Fechas de la actualización registrada, con el valor anterior y el nuevo:');
      assert.deepEqual(detalle.columnas, ['Campo', 'Valor anterior', 'Valor nuevo']);
      assert.deepEqual(detalle.filas.map(f => f.valores), FILAS);
    });

    it('las cuatro filas van siempre, aunque una fecha no cambie; lo vacío es "—" y las fechas con hora dan su día', () => {
      const cambio = registro({
        datos_anteriores: { ultima_actualizacion: '2026-07-10T03:00:00.000Z', datos_al: null, proxima_actualizacion: '2026-10-31T03:00:00.000Z' },
        datos_nuevos: { ultima_actualizacion: '2026-10-14', datos_al: '2026-09-30', proxima_actualizacion: '2026-10-31', recibido_el: null, notas: null, registro_actualizacion: true }
      });
      assert.deepEqual(conRegistro(cambio).detalles.secciones[0].filas.map(f => f.valores), [
        ['Datos al', '—', '30/09/2026'],
        ['Cargado en el portal', '10/07/2026', '14/10/2026'],
        ['Recibido el', '—', '—'],
        ['Próxima actualización', '31/10/2026', '31/10/2026']
      ]);
      // Sin datos anteriores (un cambio a medio cargar) no falla
      assert.deepEqual(conRegistro(registro({ datos_anteriores: null })).detalles.secciones[0].filas.map(f => f.valores[1]), ['—', '—', '—', '—']);
    });

    it('una edición sin la marca (también la forma vieja, {ultima, proxima, notas}) sigue siendo una "Modificación"', () => {
      for (const marca of [undefined, false, 'true']) {
        const vieja = registro({
          datos_nuevos: { ultima_actualizacion: '2026-10-14', proxima_actualizacion: '2027-01-31', notas: 'Forma vieja', registro_actualizacion: marca }
        });
        const n = conRegistro(vieja);
        assert.equal(n.secciones[0].filas[0].valores[1], 'Modificación', String(marca));
        assert.equal(n.detalles.secciones[0].titulo, '1. Pauta Publicitaria – Modificación');
        assert.deepEqual(n.detalles.secciones[0].filas.map(f => f.valores), [
          ['Cargado en el portal', '10/07/2026', '14/10/2026'],
          ['Próxima actualización', '31/10/2026', '31/01/2027']
        ]);
      }
    });

    it('HTML y texto del detalle', () => {
      const n = conRegistro();
      const html = renderHtml(n);
      assert.ok(html.includes('<b>1. Pauta Publicitaria – Actualización</b>'));
      assert.ok(html.includes('>Recibido el</td><td style="border:1px solid #000000;padding:5px 6px;vertical-align:top;text-align:left;">—</td>'), html);
      const texto = renderTexto(n);
      assert.ok(texto.includes(['- Datos al', '    Valor anterior: 30/06/2026', '    Valor nuevo: 30/09/2026'].join('\n')), texto);
      assert.ok(texto.includes('    Tipo de cambio: Actualización\n'));
    });

    // Un registro hecho por la edición (spec 2026-12-04-editar-cargado-en-el-portal, 4.5) trae la ficha completa además de las
    // fechas. Si cambia algún campo de la ficha es un cambio mixto: «Actualización, con otros cambios», con las cuatro fechas
    // y debajo los otros campos que cambian. Con la ficha igual se ve exactamente como un registro del modal
    describe('registro hecho por la edición', () => {
      const FICHA = {
        titulo: '[TEST] Conjunto mixto', descripcion: 'Descripción de prueba', area_id: 10, frecuencia_id: 6,
        tema_principal_id: 1, tema_secundario_id: null, url_dataset: 'https://datos.ejemplo.test/dataset/mixto', observaciones: null,
        que_se_solicita: null, tipo_pedido: null, tipo_gestion: 'externa', requiere_nota: 1, formatos: [1, 2]
      };
      // Como lo guarda updateDataset: las tres fechas anteriores como 'AAAA-MM-DD' y la ficha entera en los dos lados
      const deLaEdicion = ({ antes = {}, despues = {} } = {}) => registro({
        dataset_titulo: '[TEST] Conjunto mixto',
        datos_anteriores: { ...FICHA, ...antes, ultima_actualizacion: '2026-07-10', datos_al: '2026-06-30', proxima_actualizacion: '2026-10-31' },
        datos_nuevos: {
          ...FICHA, ...despues, ultima_actualizacion: '2026-10-14', datos_al: '2026-09-30', proxima_actualizacion: '2027-01-31',
          recibido_el: '2026-10-13', origen_datos: 'area', registro_actualizacion: true
        }
      });
      const CATALOGOS_MIXTO = { ...CATALOGOS, frecuencias: { 6: 'Anualmente', 5: 'Cada medio año' } };
      const URL_NUEVA = 'https://datos.ejemplo.test/dataset/mixto-nuevo';
      const mixto = () => deLaEdicion({ despues: { frecuencia_id: 5, url_dataset: URL_NUEVA } });
      const conMixto = (cambio = mixto(), opciones = {}) => auditoria({ nuevos: [cambio], catalogos: CATALOGOS_MIXTO, ...opciones });
      const INTRODUCCION_MIXTA = 'Propuesta por Persona Editora el 16/10/2026. Fechas de la actualización registrada y los demás campos que cambian, con el valor anterior y el nuevo:';

      it('un cambio mixto se llama «Actualización, con otros cambios» en la tabla, también de los reiterados, y en el título del detalle', () => {
        const n = conMixto();
        assert.deepEqual(n.secciones[0].filas[0].valores,
          ['[TEST] Conjunto mixto', 'Actualización, con otros cambios', 'Persona Editora, Cargo de Prueba', '16/10/2026', '1']);
        assert.equal(n.detalles.secciones[0].titulo, '1. [TEST] Conjunto mixto – Actualización, con otros cambios');
        const reiterado = { ...mixto(), solicitado: { numero: 12, anio: 2026, fecha: '2026-10-09', reiteraciones: 0 } };
        assert.equal(conMixto(undefined, { nuevos: [], reiterados: [reiterado] }).secciones[0].filas[0].valores[1], 'Actualización, con otros cambios');
      });

      it('el detalle de un cambio mixto: las cuatro fechas y debajo, en la misma tabla, los otros campos que cambian', () => {
        const [detalle] = conMixto().detalles.secciones;
        assert.equal(detalle.introduccion, INTRODUCCION_MIXTA);
        assert.deepEqual(detalle.columnas, ['Campo', 'Valor anterior', 'Valor nuevo']);
        assert.deepEqual(detalle.filas.map(f => f.valores), [
          ...FILAS,
          ['Frecuencia', 'Anualmente', 'Cada medio año'],
          ['URL en Portal', 'https://datos.ejemplo.test/dataset/mixto', URL_NUEVA]
        ]);
      });

      it('ningún campo de la ficha que cambia queda escondido: cada uno tiene su fila, con las etiquetas del formulario', () => {
        const cambio = deLaEdicion({
          antes: { tema_secundario_id: null, observaciones: null, que_se_solicita: null, tipo_pedido: null },
          despues: {
            titulo: '[TEST] Conjunto mixto renombrado', descripcion: 'Descripción nueva', area_id: 11, frecuencia_id: 5,
            tema_principal_id: 2, tema_secundario_id: 1, url_dataset: URL_NUEVA, observaciones: 'Observación nueva',
            que_se_solicita: 'Planilla nueva', tipo_pedido: 'ejercicio', tipo_gestion: 'interna', requiere_nota: 0, formatos: [2]
          }
        });
        const filas = conMixto(cambio).detalles.secciones[0].filas.map(f => f.valores);
        assert.equal(filas.length, 4 + CAMPOS_DE_LA_FICHA.length);
        assert.deepEqual(filas.slice(0, 4).map(f => f[0]), FILAS.map(f => f[0]));
        assert.deepEqual(filas.slice(4), [
          ['Título', '[TEST] Conjunto mixto', '[TEST] Conjunto mixto renombrado'],
          ['Área Responsable', 'Área Uno', 'Área Dos'],
          ['Descripción', 'Descripción de prueba', 'Descripción nueva'],
          ['Tema Principal', 'Economía y Finanzas', '2'],
          ['Tema Secundario', 'Sin dato', 'Economía y Finanzas'],
          ['Frecuencia', 'Anualmente', 'Cada medio año'],
          ['Tipo de Gestión', 'Externa', 'Interna'],
          ['Requiere nota DGMIT', 'Sí', 'No'],
          ['Formatos del Dataset', 'CSV, XLSX', 'XLSX'],
          ['Tipo de pedido', 'Sin dato', 'Ejercicio que empieza'],
          ['URL en Portal', 'https://datos.ejemplo.test/dataset/mixto', URL_NUEVA],
          ['Qué se solicita', 'Sin dato', 'Planilla nueva'],
          ['Observaciones', 'Sin dato', 'Observación nueva']
        ]);
      });

      it('con la ficha igual (los formatos en otro orden, el Sí como true, un id como texto, lo vacío como null) se ve como hoy', () => {
        const igual = deLaEdicion({
          antes: { formatos: [1, 2], requiere_nota: 1, area_id: 10, observaciones: null },
          despues: { formatos: [2, 1], requiere_nota: true, area_id: '10', observaciones: '' }
        });
        const n = conMixto(igual);
        assert.deepEqual(n.secciones[0].filas[0].valores.slice(0, 2), ['[TEST] Conjunto mixto', 'Actualización']);
        const [detalle] = n.detalles.secciones;
        assert.equal(detalle.titulo, '1. [TEST] Conjunto mixto – Actualización');
        assert.equal(detalle.introduccion, 'Propuesta por Persona Editora el 16/10/2026. Fechas de la actualización registrada, con el valor anterior y el nuevo:');
        assert.deepEqual(detalle.filas.map(f => f.valores), FILAS);
        // Y un registro del modal, igual que siempre
        assert.deepEqual(conRegistro().detalles.secciones[0].filas.map(f => f.valores), FILAS);
        assert.equal(conRegistro().secciones[0].filas[0].valores[1], 'Actualización');
      });

      it('HTML y texto de un cambio mixto', () => {
        const n = conMixto();
        const html = renderHtml(n);
        assert.ok(html.includes('<b>1. [TEST] Conjunto mixto – Actualización, con otros cambios</b>'), html);
        assert.ok(html.includes('>Actualización, con otros cambios</td>'), html);
        assert.ok(html.includes('>Frecuencia</td><td style="border:1px solid #000000;padding:5px 6px;vertical-align:top;text-align:left;">Anualmente</td>'), html);
        const texto = renderTexto(n);
        assert.ok(texto.includes('    Tipo de cambio: Actualización, con otros cambios\n'), texto);
        assert.ok(texto.includes(INTRODUCCION_MIXTA), texto);
        assert.ok(texto.includes(['- Frecuencia', '    Valor anterior: Anualmente', '    Valor nuevo: Cada medio año'].join('\n')), texto);
      });
    });
  });

  // Los campos nuevos del dataset también se ven en una modificación común (spec 2026-10-17-fechas-datasets, 6)
  it('una modificación que toca Datos al, la fecha de carga o el tipo de pedido los muestra, con las fechas por el día', () => {
    const cambio = modificacion({
      datos_anteriores: {
        titulo: 'Presupuesto Municipal', datos_al: '2025-12-31T03:00:00.000Z', ultima_actualizacion: '2026-01-10T03:00:00.000Z',
        tipo_pedido: null, proxima_actualizacion: '2026-03-31T03:00:00.000Z'
      },
      datos_nuevos: {
        titulo: 'Presupuesto Municipal', datos_al: '2025-12-31', ultima_actualizacion: '2026-01-12', tipo_pedido: 'ejercicio',
        proxima_actualizacion: '2026-03-31'
      }
    });
    // Datos al y la próxima no cambian (el mismo día con y sin hora)
    assert.deepEqual(auditoria({ nuevos: [cambio] }).detalles.secciones[0].filas.map(f => f.valores), [
      ['Tipo de pedido', 'Sin dato', 'Ejercicio que empieza'],
      ['Cargado en el portal', '10/01/2026', '12/01/2026']
    ]);
    const conDatosAl = modificacion({
      datos_anteriores: { datos_al: '2025-11-30', recibido_el: null }, datos_nuevos: { datos_al: '2025-12-31', recibido_el: '2026-01-05' }
    });
    assert.deepEqual(auditoria({ nuevos: [conDatosAl] }).detalles.secciones[0].filas.map(f => f.valores), [
      ['Datos al', '30/11/2025', '31/12/2025'],
      ['Recibido el', 'Sin dato', '05/01/2026']
    ]);
  });

  // «Requiere nota DGMIT» (spec 2026-10-20-requiere-nota-y-anexo-reiteracion, 1.3): el rótulo con Sí, No o —, justo después del
  // tipo de gestión. De la base llega 0 o 1 como número: el 0 es un valor (No), no un campo vacío.
  describe('«Requiere nota DGMIT»', () => {
    const alta = (requiereNota) => auditoria({
      nuevos: [{ ...ALTA, datos_nuevos: { ...ALTA.datos_nuevos, ...(requiereNota === undefined ? {} : { requiere_nota: requiereNota }) } }]
    }).detalles.secciones[0].filas.map(f => f.valores);

    it('la nota de auditoría lista «Requiere nota DGMIT: Sí» en un alta', () => {
      assert.deepEqual(alta(1), [
        ['Título', 'Dataset Nuevo'], ['Área Responsable', 'Área Uno'], ['Tema Principal', 'Economía y Finanzas'],
        ['Frecuencia', 'Anualmente'], ['Tipo de Gestión', 'Externa'], ['Requiere nota DGMIT', 'Sí'], ['Formatos del Dataset', 'CSV'],
        ['URL en Portal', 'https://datos.comodoro.gov.ar/dataset/nuevo']
      ]);
    });

    it('el 0 es «No», no un campo vacío; sin dato (null) o sin la clave, no se lista', () => {
      assert.ok(alta(0).some(([campo, valor]) => campo === 'Requiere nota DGMIT' && valor === 'No'));
      assert.ok(!alta(null).some(([campo]) => campo === 'Requiere nota DGMIT'));
      assert.ok(!alta(undefined).some(([campo]) => campo === 'Requiere nota DGMIT'));
    });

    it('una baja lista el dato del dataset que se daría de baja', () => {
      const baja = { ...BAJA, datos_anteriores: { ...BAJA.datos_anteriores, tipo_gestion: 'externa', requiere_nota: 0 } };
      const filas = auditoria({ nuevos: [], reiterados: [baja] }).detalles.secciones[0].filas.map(f => f.valores);
      assert.ok(filas.some(([campo, valor]) => campo === 'Requiere nota DGMIT' && valor === 'No'), JSON.stringify(filas));
    });

    it('una modificación muestra el valor anterior y el nuevo: de Sí a No, y de — a Sí', () => {
      const edicion = (anterior, nuevo) => auditoria({
        nuevos: [modificacion({ datos_anteriores: { titulo: 'X', requiere_nota: anterior }, datos_nuevos: { titulo: 'X', requiere_nota: nuevo } })]
      }).detalles.secciones[0].filas.map(f => f.valores);
      assert.deepEqual(edicion(1, 0), [['Requiere nota DGMIT', 'Sí', 'No']]);
      assert.deepEqual(edicion(0, 1), [['Requiere nota DGMIT', 'No', 'Sí']]);
      assert.deepEqual(edicion(null, 1), [['Requiere nota DGMIT', '—', 'Sí']]);
      assert.deepEqual(edicion(1, null), [['Requiere nota DGMIT', 'Sí', '—']]);
      // Sin diferencia (también 1 contra "1"), no hay fila
      assert.deepEqual(edicion(1, 1), [['—', 'Sin diferencias registradas', '—']]);
    });

    it('un cambio propuesto antes de que existiera el dato (sin la clave en datos_nuevos) no lo muestra', () => {
      const [detalle] = auditoria({
        nuevos: [modificacion({ datos_anteriores: { titulo: 'X', requiere_nota: 1 }, datos_nuevos: { titulo: 'X', descripcion: 'Nueva' } })]
      }).detalles.secciones;
      assert.ok(!detalle.filas.some(f => f.valores[0] === 'Requiere nota DGMIT'));
    });

    it('sale en el HTML y en el texto de la nota', () => {
      const n = auditoria({ nuevos: [{ ...ALTA, datos_nuevos: { ...ALTA.datos_nuevos, requiere_nota: 1 } }] });
      assert.ok(renderHtml(n).includes('>Requiere nota DGMIT</td>'));
      assert.ok(renderTexto(n).includes('Requiere nota DGMIT'));
    });
  });

  it('detalle de un alta (los datos cargados) y de una baja (el dataset que se daría de baja)', () => {
    const [, alta, baja] = auditoria({ nuevos: [modificacion(), ALTA], reiterados: [BAJA] }).detalles.secciones;
    assert.equal(alta.titulo, '2. Dataset Nuevo – Alta');
    assert.equal(alta.introduccion, 'Propuesta por Persona Auditora el 07/10/2026. Datos principales del conjunto de datos propuesto:');
    assert.deepEqual(alta.columnas, ['Campo', 'Valor']);
    assert.deepEqual(alta.filas.map(f => f.valores), [
      ['Título', 'Dataset Nuevo'], ['Área Responsable', 'Área Uno'], ['Tema Principal', 'Economía y Finanzas'],
      ['Frecuencia', 'Anualmente'], ['Tipo de Gestión', 'Externa'], ['Formatos del Dataset', 'CSV'],
      ['URL en Portal', 'https://datos.comodoro.gov.ar/dataset/nuevo']
    ]);
    assert.equal(baja.titulo, '3. Dataset Viejo – Baja');
    assert.equal(baja.introduccion, 'Propuesta por Persona Titular el 01/10/2026. Conjunto de datos que se daría de baja:');
    assert.deepEqual(baja.filas.map(f => f.valores), [
      ['Título', 'Dataset Viejo'], ['Área Responsable', 'Área Dos'], ['Frecuencia', 'Anualmente'], ['Tipo de Gestión', 'Interna']
    ]);
  });

  it('HTML y texto: escapan los datos, listan los ítems con viñeta y llevan el detalle', () => {
    const nota = auditoria({ nuevos: [modificacion({ dataset_titulo: '<b>Presupuesto</b>' })] });
    const html = renderHtml(nota);
    assert.ok(html.includes('&lt;b&gt;Presupuesto&lt;/b&gt;'));
    assert.ok(!html.includes('<b>Presupuesto</b>'));
    assert.ok(html.includes('<li style="margin:0 0 4px;text-align:justify;">los datos coincidan con la información remitida por el área responsable;</li>'));
    assert.ok(html.includes('<b>Detalle de cada cambio</b>'));
    assert.ok(html.includes('<b>Qué implica la auditoría:</b>'));
    assert.ok(html.includes('<b>Nombre de Firma</b><br><span style="font-size:14px">Cargo de Firma</span>'));
    assert.ok(!html.includes('Justificación'));
    const texto = renderTexto(nota);
    assert.ok(texto.includes('- los datos coincidan con la información remitida por el área responsable;'));
    assert.ok(texto.includes('Detalle de cada cambio'));
    assert.ok(texto.includes('    Valor anterior: Área Uno'));
    assert.ok(texto.includes('Importancia:'));
  });

  it('presentada por la persona autorizada: las dos firmas y la leyenda (spec 7.2)', () => {
    const firma = {
      titular: { nombre: 'Firma Titular', cargo: 'Director' }, presentante: { nombre: 'Firma Autorizada', cargo: 'Coordinadora' },
      leyenda: 'Nota presentada por Firma Autorizada, Coordinadora, quien se encarga efectivamente de la continuidad de las tareas y gestiones de esta Dirección durante la licencia de Firma Titular, Director, del 19/10/2026 al 30/10/2026, conforme a la autorización de la Nota Digital N° 3/26.'
    };
    const html = renderHtml(auditoria({ firma }));
    assert.ok(html.includes(firma.leyenda));
    assert.ok(html.includes('<b>Firma Autorizada</b><br><span style="font-size:14px">Coordinadora</span>'));
    assert.ok(html.includes('<b>Firma Titular</b><br><span style="font-size:14px">Director</span>'));
  });

  it('las notas de siempre no cambian: sin detalle ni apartados', () => {
    const aviso = nota();
    assert.equal(aviso.detalles, undefined);
    assert.equal(aviso.apartados, undefined);
    assert.ok(!renderHtml(aviso).includes('Detalle de cada cambio'));
  });
});

// Personal contratado (usuarios.vinculo = 'contrato', pedido del usuario el 16/10/2026): en la firma, un renglón más chico
// "Personal contratado, cumpliendo funciones de" entre el nombre y el cargo; dentro de los párrafos, en minúscula y en letra
// normal. Quien no es contratado sale como siempre.
describe('personal contratado (pedido del usuario el 16/10/2026)', () => {
  const RENGLON = 'Personal contratado, cumpliendo funciones de';
  const titular = (contratado = false) => ({ nombre: 'Persona Titular', cargo: 'Cargo Titular', contratado });
  const autorizada = (contratado = false) => ({ nombre: 'Persona Autorizada', cargo: 'Cargo Autorizado', contratado });
  const LEYENDA_CONTRATADA = 'Nota presentada por Persona Autorizada, personal contratado, cumpliendo funciones de Cargo Autorizado, quien se encarga efectivamente de la continuidad de las tareas y gestiones de esta Dirección durante la licencia de Persona Titular, Cargo Titular, del 26/11/2026 al 14/01/2027, conforme a la autorización de la Nota Digital N° 15/26.';
  const dosFirmas = (presentante, deTitular = titular()) => ({ titular: deTitular, presentante, leyenda: LEYENDA_CONTRATADA });

  it('cargoEnTexto: "personal contratado, cumpliendo funciones de {cargo}" solo para quien es contratado', () => {
    assert.equal(cargoEnTexto({ cargo: 'Cargo Autorizado', contratado: true }), 'personal contratado, cumpliendo funciones de Cargo Autorizado');
    assert.equal(cargoEnTexto({ cargo: 'Cargo Autorizado', contratado: false }), 'Cargo Autorizado');
    assert.equal(cargoEnTexto({ cargo: 'Cargo Autorizado' }), 'Cargo Autorizado');
  });

  it('leyenda: la persona autorizada contratada y, si también lo es, el titular', () => {
    const leyenda = (presentante, deTitular) => textoLeyendaAutorizacion({ presentante, titular: deTitular, nota: { numero: 15, anio: 2026 }, licencia: AUTORIZADA });
    assert.equal(leyenda(autorizada(true), titular()), LEYENDA_CONTRATADA);
    assert.equal(leyenda(autorizada(false), titular()), LEYENDA);
    assert.equal(leyenda(autorizada(true), titular(true)),
      'Nota presentada por Persona Autorizada, personal contratado, cumpliendo funciones de Cargo Autorizado, quien se encarga efectivamente de la continuidad de las tareas y gestiones de esta Dirección durante la licencia de Persona Titular, personal contratado, cumpliendo funciones de Cargo Titular, del 26/11/2026 al 14/01/2027, conforme a la autorización de la Nota Digital N° 15/26.');
  });

  it('párrafo de autorización de los avisos de la víspera', () => {
    assert.equal(nota({ autorizacion: { ...AUTORIZADA, contratado: true } }).autorizacion,
      'Asimismo, autorizo expresamente a Persona Autorizada, personal contratado, cumpliendo funciones de Cargo Autorizado, a presentar las Notas Digitales de esta Dirección que resulten necesarias para mantener el correcto flujo de trabajo durante mi licencia, del 26/11/2026 al 14/01/2027. Quede la presente como constancia de que, durante dicho período, se encargará efectivamente de la continuidad de las tareas y gestiones de esta Dirección.');
    assert.equal(nota({ autorizacion: { ...AUTORIZADA, contratado: false } }).autorizacion, PARRAFO_AUTORIZACION);
  });

  it('texto de la nota de autorización', () => {
    const autorizacion = (contratado) => construirNotaDeAutorizacion({
      numero: 15, anio: 2026, fecha: '2026-11-25', firma: { titular: titular(), presentante: null, leyenda: null }, autorizacion: { ...AUTORIZADA, contratado }
    }).parrafoInicial;
    assert.equal(autorizacion(true), 'Por medio de la presente autorizo expresamente a Persona Autorizada, personal contratado, cumpliendo funciones de Cargo Autorizado, a presentar las Notas Digitales de esta Dirección que resulten necesarias para mantener el correcto flujo de trabajo durante mi licencia, del 26/11/2026 al 14/01/2027. Quede asimismo constancia de que, durante dicho período, se encargará efectivamente de la continuidad de las tareas y gestiones de esta Dirección.');
    assert.equal(autorizacion(false), 'Por medio de la presente autorizo expresamente a Persona Autorizada, Cargo Autorizado, a presentar las Notas Digitales de esta Dirección que resulten necesarias para mantener el correcto flujo de trabajo durante mi licencia, del 26/11/2026 al 14/01/2027. Quede asimismo constancia de que, durante dicho período, se encargará efectivamente de la continuidad de las tareas y gestiones de esta Dirección.');
  });

  it('cada firma de la nota dice si es de una persona contratada; la de Correos, nunca', () => {
    assert.deepEqual(nota({ firma: dosFirmas(autorizada(true), titular(true)) }).firma, {
      nombre: 'Persona Titular', cargo: 'Cargo Titular', contratado: true, transitoria: false,
      presentante: { nombre: 'Persona Autorizada', cargo: 'Cargo Autorizado', contratado: true, transitoria: false }, leyenda: LEYENDA_CONTRATADA
    });
    assert.equal(nota().firma.contratado, false);
    const deAutorizacion = construirNotaDeAutorizacion({
      numero: 15, anio: 2026, fecha: '2026-11-25', firma: { titular: titular(true), presentante: null, leyenda: null }, autorizacion: AUTORIZADA
    });
    assert.equal(deAutorizacion.firma.contratado, true);
  });

  it('HTML: el renglón va entre el nombre (en negrita, en los 15px de la nota) y el cargo (14px), en 11px, en una firma y en las dos', () => {
    const una = renderHtml(nota({ firma: { titular: titular(true), presentante: null, leyenda: null } }));
    assert.ok(una.includes(`<p style="margin:32px 0 0;text-align:right;"><b>Persona Titular</b><br><span style="font-size:11px">${RENGLON}</span><br><span style="font-size:14px">Cargo Titular</span></p>`), una);
    assert.ok(una.includes('font-family:Arial,Helvetica,sans-serif;font-size:15px;'));
    const dos = renderHtml(nota({ firma: dosFirmas({ ...autorizada(true), nombre: 'Persona <b>Autorizada</b>' }) }));
    assert.ok(dos.includes(`><b>Persona &lt;b&gt;Autorizada&lt;/b&gt;</b><br><span style="font-size:11px">${RENGLON}</span><br><span style="font-size:14px">Cargo Autorizado</span></td>`), dos);
    assert.ok(dos.includes('><b>Persona Titular</b><br><span style="font-size:14px">Cargo Titular</span></td>'), 'el titular de planta, como siempre');
    assert.equal(dos.split(RENGLON).length - 1, 1, 'solo la firma de la persona contratada lleva el renglón');
    assert.ok(dos.includes(LEYENDA_CONTRATADA));
  });

  it('texto plano: un renglón más, entre el nombre y el cargo', () => {
    const una = renderTexto(nota({ firma: { titular: titular(true), presentante: null, leyenda: null } }));
    assert.ok(una.includes(`2 de noviembre de 2026.\n\nPersona Titular\n${RENGLON}\nCargo Titular\n\nCC. Dir. de Investigación Territorial`), una);
    const dos = renderTexto(nota({ firma: dosFirmas(autorizada(true)) }));
    assert.ok(dos.includes(`Persona Autorizada\n${RENGLON}\nCargo Autorizado\n\nPersona Titular\nCargo Titular\n\n${LEYENDA_CONTRATADA}\n\nCC. Dir. de Investigación Territorial`), dos);
  });
});

// Personal de planta transitoria (usuarios.vinculo = 'planta_transitoria', spec 2026-12-18-planta-transitoria): como el de
// contrato, un renglón propio en la firma, entre el nombre y el cargo, con la misma letra, y en minúscula dentro de los párrafos.
// Quien tiene las dos marcas (no pasa: el vínculo es uno) sale con el de contrato
describe('personal de planta transitoria (spec 2026-12-18-planta-transitoria)', () => {
  const RENGLON = 'Personal de planta transitoria, cumpliendo funciones de';
  const titular = (transitoria = false) => ({ nombre: 'Persona Titular', cargo: 'Cargo Titular', transitoria });
  const autorizada = (transitoria = false) => ({ nombre: 'Persona Autorizada', cargo: 'Cargo Autorizado', transitoria });
  const LEYENDA_TRANSITORIA = 'Nota presentada por Persona Autorizada, personal de planta transitoria, cumpliendo funciones de Cargo Autorizado, quien se encarga efectivamente de la continuidad de las tareas y gestiones de esta Dirección durante la licencia de Persona Titular, Cargo Titular, del 26/11/2026 al 14/01/2027, conforme a la autorización de la Nota Digital N° 15/26.';
  const dosFirmas = (presentante, deTitular = titular()) => ({ titular: deTitular, presentante, leyenda: LEYENDA_TRANSITORIA });
  const minuscula = (texto) => texto[0].toLowerCase() + texto.slice(1);

  it('los dos renglones, exactos, y cada frase de párrafo es su renglón con la inicial en minúscula', () => {
    assert.equal(RENGLON_FIRMA_CONTRATADO, 'Personal contratado, cumpliendo funciones de');
    assert.equal(RENGLON_FIRMA_TRANSITORIA, RENGLON);
    assert.equal(cargoEnTexto({ cargo: 'X', contratado: true }), `${minuscula(RENGLON_FIRMA_CONTRATADO)} X`);
    assert.equal(cargoEnTexto({ cargo: 'X', transitoria: true }), `${minuscula(RENGLON_FIRMA_TRANSITORIA)} X`);
  });

  it('marcasDelVinculo: contrato, planta transitoria y, cualquier otra cosa, ninguna', () => {
    assert.deepEqual(marcasDelVinculo('contrato'), { contratado: true, transitoria: false });
    assert.deepEqual(marcasDelVinculo('planta_transitoria'), { contratado: false, transitoria: true });
    for (const otro of ['planta_permanente', 'planta_politica', null, undefined, '', 'otro', 3]) {
      assert.deepEqual(marcasDelVinculo(otro), { contratado: false, transitoria: false }, String(otro));
    }
  });

  it('renglonDeFirmaDe: el de contrato, el de la planta transitoria o null (con las dos marcas, el de contrato)', () => {
    assert.equal(renglonDeFirmaDe({ contratado: true }), RENGLON_FIRMA_CONTRATADO);
    assert.equal(renglonDeFirmaDe({ transitoria: true }), RENGLON_FIRMA_TRANSITORIA);
    assert.equal(renglonDeFirmaDe({ contratado: true, transitoria: true }), RENGLON_FIRMA_CONTRATADO);
    assert.equal(renglonDeFirmaDe({ contratado: false, transitoria: false }), null);
    assert.equal(renglonDeFirmaDe({}), null);
  });

  it('cargoEnTexto: "personal de planta transitoria, cumpliendo funciones de {cargo}"; con las dos marcas, el de contrato; sin ninguna, el cargo', () => {
    assert.equal(cargoEnTexto({ cargo: 'Cargo Autorizado', transitoria: true }), 'personal de planta transitoria, cumpliendo funciones de Cargo Autorizado');
    assert.equal(cargoEnTexto({ cargo: 'Cargo Autorizado', contratado: true, transitoria: true }), 'personal contratado, cumpliendo funciones de Cargo Autorizado');
    assert.equal(cargoEnTexto({ cargo: 'Cargo Autorizado', contratado: false, transitoria: false }), 'Cargo Autorizado');
  });

  it('renglonesDeFirma: el renglón del medio, con el tipo de siempre (la misma letra que el de contrato)', () => {
    assert.deepEqual(renglonesDeFirma({ nombre: 'Persona Titular', cargo: 'Cargo Titular', transitoria: true }), [
      { texto: 'Persona Titular', tipo: 'nombre' },
      { texto: RENGLON_FIRMA_TRANSITORIA, tipo: 'contratado' },
      { texto: 'Cargo Titular', tipo: 'cargo' }
    ]);
  });

  it('leyenda: la persona autorizada de planta transitoria y, si también lo es, el titular', () => {
    const leyenda = (presentante, deTitular) => textoLeyendaAutorizacion({ presentante, titular: deTitular, nota: { numero: 15, anio: 2026 }, licencia: AUTORIZADA });
    assert.equal(leyenda(autorizada(true), titular()), LEYENDA_TRANSITORIA);
    assert.equal(leyenda(autorizada(true), titular(true)),
      'Nota presentada por Persona Autorizada, personal de planta transitoria, cumpliendo funciones de Cargo Autorizado, quien se encarga efectivamente de la continuidad de las tareas y gestiones de esta Dirección durante la licencia de Persona Titular, personal de planta transitoria, cumpliendo funciones de Cargo Titular, del 26/11/2026 al 14/01/2027, conforme a la autorización de la Nota Digital N° 15/26.');
  });

  it('párrafo de autorización de los avisos de la víspera y texto de la nota de autorización', () => {
    assert.ok(nota({ autorizacion: { ...AUTORIZADA, transitoria: true } }).autorizacion.startsWith(
      'Asimismo, autorizo expresamente a Persona Autorizada, personal de planta transitoria, cumpliendo funciones de Cargo Autorizado, a presentar las Notas Digitales'));
    const deAutorizacion = construirNotaDeAutorizacion({
      numero: 15, anio: 2026, fecha: '2026-11-25', firma: { titular: titular(), presentante: null, leyenda: null }, autorizacion: { ...AUTORIZADA, transitoria: true }
    });
    assert.ok(deAutorizacion.parrafoInicial.startsWith(
      'Por medio de la presente autorizo expresamente a Persona Autorizada, personal de planta transitoria, cumpliendo funciones de Cargo Autorizado, a presentar'));
  });

  it('cada firma de la nota dice si es de planta transitoria', () => {
    assert.deepEqual(nota({ firma: dosFirmas(autorizada(true), titular(true)) }).firma, {
      nombre: 'Persona Titular', cargo: 'Cargo Titular', contratado: false, transitoria: true,
      presentante: { nombre: 'Persona Autorizada', cargo: 'Cargo Autorizado', contratado: false, transitoria: true }, leyenda: LEYENDA_TRANSITORIA
    });
    assert.equal(nota().firma.transitoria, false);
  });

  it('HTML: el renglón va entre el nombre y el cargo, en 11px, solo en la firma de la persona de planta transitoria', () => {
    const dos = renderHtml(nota({ firma: dosFirmas(autorizada(true)) }));
    const firma = `<b>Persona Autorizada</b><br><span style="font-size:11px">${RENGLON}</span><br><span style="font-size:14px">Cargo Autorizado</span>`;
    assert.equal(dos.split(firma).length - 1, 1, dos);
    assert.equal(dos.split(RENGLON).length - 1, 1, 'solo la firma de la persona de planta transitoria lleva el renglón');
    assert.ok(dos.includes('><b>Persona Titular</b><br><span style="font-size:14px">Cargo Titular</span></td>'), 'el titular de planta, como siempre');
  });

  it('texto plano: un renglón más, entre el nombre y el cargo', () => {
    const dos = renderTexto(nota({ firma: dosFirmas(autorizada(true)) }));
    assert.ok(dos.includes(`Persona Autorizada\n${RENGLON_FIRMA_TRANSITORIA}\nCargo Autorizado`), dos);
  });
});

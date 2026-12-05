// «Registrar actualización» (spec 2026-10-24-metricas-y-reportes, sección 4): las reglas puras del registro.
// El origen de los datos (solo en gestión externa): 'area' (los entregó el área) o 'fuente_publica' (Datos Públicos los
// obtuvo de una fuente pública), y los mensajes de la validación.
// La edición que registra una actualización (spec 2026-12-04-editar-cargado-en-el-portal, 4.1, 4.4 y 4.5): cuándo registra,
// el freno de la carga anterior y qué campos de la ficha cambian en un registro (el cambio mixto).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ORIGENES_DATOS, OPCIONES_ORIGEN, TEXTO_ORIGEN,
  MENSAJE_FALTA_RECIBIDO, MENSAJE_FALTA_ORIGEN, MENSAJE_EDICION_REGISTRA,
  normalizarOrigen, origenSugerido, rotuloDeLaFecha, textoOrigen,
  caminoDeLaEdicion, mensajeCargaAnterior, CAMPOS_DE_LA_FICHA, otrosCambiosDelRegistro, esCambioMixto,
  ROTULO_ACTUALIZACION_CON_OTROS, CAMPOS_DE_FECHA, valorVacio, valorComparable
} from '../services/registroReglas.js';

describe('los orígenes y sus textos', () => {
  it('los orígenes son el área y la fuente pública, y no se pueden cambiar', () => {
    assert.deepEqual(ORIGENES_DATOS, ['area', 'fuente_publica']);
    assert.ok(Object.isFrozen(ORIGENES_DATOS));
  });

  it('las opciones del modal dicen quién entregó los datos', () => {
    assert.deepEqual(OPCIONES_ORIGEN, {
      area: 'Los entregó el área',
      fuente_publica: 'Los obtuvo Datos Públicos de una fuente pública'
    });
    assert.ok(Object.isFrozen(OPCIONES_ORIGEN));
  });

  it('el texto corto es el de las comparaciones y los movimientos', () => {
    assert.deepEqual(TEXTO_ORIGEN, { area: 'Los entregó el área', fuente_publica: 'Fuente pública' });
    assert.ok(Object.isFrozen(TEXTO_ORIGEN));
  });

  it('cada origen tiene su opción y su texto', () => {
    for (const origen of ORIGENES_DATOS) {
      assert.equal(typeof OPCIONES_ORIGEN[origen], 'string', origen);
      assert.equal(typeof TEXTO_ORIGEN[origen], 'string', origen);
    }
  });
});

describe('los mensajes', () => {
  it('son los textos exactos de la validación', () => {
    assert.equal(MENSAJE_FALTA_RECIBIDO, 'Indicá cuándo se recibieron los datos.');
    assert.equal(MENSAJE_FALTA_ORIGEN, 'Indicá quién entregó los datos.');
    assert.equal(MENSAJE_EDICION_REGISTRA, 'Para registrar una actualización, usá «Registrar actualización».');
  });
});

describe('normalizarOrigen', () => {
  it('los dos orígenes quedan como vinieron', () => {
    assert.equal(normalizarOrigen('area'), 'area');
    assert.equal(normalizarOrigen('fuente_publica'), 'fuente_publica');
  });

  it('null, undefined y el texto vacío son null (sin dato)', () => {
    assert.strictEqual(normalizarOrigen(null), null);
    assert.strictEqual(normalizarOrigen(undefined), null);
    assert.strictEqual(normalizarOrigen(), null);
    assert.strictEqual(normalizarOrigen(''), null);
  });

  it('cualquier otro valor tira TypeError', () => {
    for (const valor of ['otro', 'Area', 'AREA', ' area', 'area ', 'fuente pública', 'Fuente pública', 'publica',
      0, 1, true, false, NaN, {}, [], ['area'], () => 'area']) {
      assert.throws(() => normalizarOrigen(valor), TypeError, String(valor));
    }
  });
});

describe('origenSugerido', () => {
  it('un externo con «Requiere nota DGMIT: No» sugiere la fuente pública', () => {
    assert.equal(origenSugerido({ tipo_gestion: 'externa', requiere_nota: 0 }), 'fuente_publica');
  });

  it('un externo con Sí o sin dato no sugiere nada', () => {
    assert.strictEqual(origenSugerido({ tipo_gestion: 'externa', requiere_nota: null }), null);
    assert.strictEqual(origenSugerido({ tipo_gestion: 'externa', requiere_nota: undefined }), null);
    assert.strictEqual(origenSugerido({ tipo_gestion: 'externa', requiere_nota: 1 }), null);
  });

  it('el 0 se compara con ===: false y "0" no cuentan como No', () => {
    assert.strictEqual(origenSugerido({ tipo_gestion: 'externa', requiere_nota: false }), null);
    assert.strictEqual(origenSugerido({ tipo_gestion: 'externa', requiere_nota: '0' }), null);
  });

  it('en gestión interna no se pregunta el origen: nunca sugiere', () => {
    assert.strictEqual(origenSugerido({ tipo_gestion: 'interna', requiere_nota: 0 }), null);
    assert.strictEqual(origenSugerido({ tipo_gestion: 'interna', requiere_nota: null }), null);
  });

  it('sin dataset no sugiere nada y no tira', () => {
    assert.strictEqual(origenSugerido(), null);
    assert.strictEqual(origenSugerido({}), null);
  });
});

describe('rotuloDeLaFecha', () => {
  it('con la fuente pública la fecha es «Obtenido el»', () => {
    assert.equal(rotuloDeLaFecha('fuente_publica'), 'Obtenido el');
  });

  it('con el área, sin origen o con uno raro, es «Recibido el»', () => {
    for (const origen of ['area', null, undefined, '', 'otro']) {
      assert.equal(rotuloDeLaFecha(origen), 'Recibido el', String(origen));
    }
  });
});

describe('textoOrigen', () => {
  it('cada origen dice su texto corto', () => {
    assert.equal(textoOrigen('area'), 'Los entregó el área');
    assert.equal(textoOrigen('fuente_publica'), 'Fuente pública');
  });

  it('sin dato devuelve el texto que se le pide (por defecto, la raya)', () => {
    for (const valor of [null, undefined, '']) {
      assert.equal(textoOrigen(valor), '—', String(valor));
      assert.equal(textoOrigen(valor, 'Sin dato'), 'Sin dato', String(valor));
    }
  });

  it('un valor que no es un origen cuenta como sin dato y nunca tira', () => {
    assert.equal(textoOrigen('x'), '—');
    for (const valor of ['x', 'Fuente pública', 0, 1, {}, NaN]) {
      assert.equal(textoOrigen(valor, 'Sin dato'), 'Sin dato', String(valor));
    }
  });
});

describe('caminoDeLaEdicion', () => {
  const registra = { cambiaCarga: true, cambiaProxima: true, cargaFinal: '2026-12-01', proximaFinal: '2027-05-31' };

  it('si no cambian las dos fechas es una edición como siempre, pida o no registrar', () => {
    for (const pide of [true, undefined]) {
      assert.equal(caminoDeLaEdicion({ cambiaCarga: false, cambiaProxima: false, pide }), 'edicion', String(pide));
      const soloLaCarga = { cambiaCarga: true, cambiaProxima: false, cargaFinal: '2026-12-01', pide };
      const soloLaProxima = { cambiaCarga: false, cambiaProxima: true, proximaFinal: '2027-05-31', pide };
      assert.equal(caminoDeLaEdicion(soloLaCarga), 'edicion', String(pide));
      assert.equal(caminoDeLaEdicion(soloLaProxima), 'edicion', String(pide));
    }
  });

  it('cambian las dos, las dos con valor y el pedido trae el true literal: registra', () => {
    assert.equal(caminoDeLaEdicion({ ...registra, pide: true }), 'registro');
  });

  it('sin el true literal (la pestaña con la página anterior, \'true\' o 1) se rechaza', () => {
    for (const pide of ['true', 1, undefined, null, false]) {
      assert.equal(caminoDeLaEdicion({ ...registra, pide }), 'rechazo', String(pide));
    }
  });

  it('si una de las dos queda vacía se rechaza aunque pida registrar', () => {
    for (const vacio of ['', null, undefined]) {
      assert.equal(caminoDeLaEdicion({ ...registra, cargaFinal: vacio, pide: true }), 'rechazo', `carga ${String(vacio)}`);
      assert.equal(caminoDeLaEdicion({ ...registra, proximaFinal: vacio, pide: true }), 'rechazo',
        `próxima ${String(vacio)}`);
    }
  });

  it('sin datos es una edición y no tira', () => {
    assert.equal(caminoDeLaEdicion({}), 'edicion');
    assert.equal(caminoDeLaEdicion(), 'edicion');
  });
});

describe('mensajeCargaAnterior', () => {
  it('dice la última carga como dd/mm/aaaa, sin punto final', () => {
    assert.equal(mensajeCargaAnterior('2026-07-14'),
      'La fecha de carga en el portal no puede ser anterior a la última carga (14/07/2026)');
  });
});

describe('CAMPOS_DE_LA_FICHA y el rótulo del cambio mixto', () => {
  it('son los campos que la edición guarda menos las tres fechas, en su orden, y no se pueden cambiar', () => {
    assert.deepEqual(CAMPOS_DE_LA_FICHA, ['titulo', 'descripcion', 'area_id', 'frecuencia_id', 'tema_principal_id',
      'tema_secundario_id', 'url_dataset', 'observaciones', 'que_se_solicita', 'tipo_pedido', 'tipo_gestion', 'requiere_nota',
      'formatos']);
    assert.ok(Object.isFrozen(CAMPOS_DE_LA_FICHA));
  });

  it('el rótulo de los emails, la nota de auditoría y el Libro', () => {
    assert.equal(ROTULO_ACTUALIZACION_CON_OTROS, 'Actualización, con otros cambios');
  });
});

// La comparación del valor anterior con el nuevo: una sola, para el detalle de una modificación en la nota de auditoría
// (notasDigitalesContenido.js, que la importa) y para los otros cambios de un registro
describe('valorVacio y valorComparable', () => {
  it('lo vacío es null, undefined, un texto en blanco o una lista sin elementos; el 0 y el false no', () => {
    for (const valor of [null, undefined, '', '   ', []]) assert.equal(valorVacio(valor), true, JSON.stringify(valor));
    for (const valor of [0, '0', false, '[TEST] texto', [1]]) assert.equal(valorVacio(valor), false, JSON.stringify(valor));
  });

  it('las fechas del dataset, y no se pueden cambiar', () => {
    assert.deepEqual(CAMPOS_DE_FECHA, ['datos_al', 'ultima_actualizacion', 'recibido_el', 'proxima_actualizacion']);
    assert.ok(Object.isFrozen(CAMPOS_DE_FECHA));
  });

  it('una fecha se compara por el día: con hora (un Date de mysql2 pasado a JSON) o sin ella es la misma', () => {
    for (const campo of CAMPOS_DE_FECHA) {
      assert.equal(valorComparable(campo, '2026-03-15T03:00:00.000Z'), '2026-03-15', campo);
      assert.equal(valorComparable(campo, '2026-03-15'), '2026-03-15', campo);
      assert.equal(valorComparable(campo, null), '', campo);
    }
    // Un campo que no es una fecha no se corta
    assert.equal(valorComparable('titulo', '2026-03-15T03:00:00.000Z'), '2026-03-15T03:00:00.000Z');
  });

  it('los formatos sin orden (ids o { id }), «Requiere nota DGMIT» por su texto y lo demás como texto', () => {
    assert.equal(valorComparable('formatos', [2, 1]), '1,2');
    assert.equal(valorComparable('formatos', [{ id: 2 }, { id: 1 }]), '1,2');
    assert.equal(valorComparable('formatos', []), '');
    assert.equal(valorComparable('requiere_nota', 0), 'No');
    assert.equal(valorComparable('requiere_nota', '0'), 'No');
    assert.equal(valorComparable('requiere_nota', true), 'Sí');
    assert.equal(valorComparable('requiere_nota', null), '');
    assert.equal(valorComparable('area_id', 3), valorComparable('area_id', '3'));
    assert.equal(valorComparable('descripcion', '   '), '');
  });
});

// Un registro hecho por la edición: la ficha completa (inventada) con las fechas del registro, como la guarda updateDataset
const FICHA = Object.freeze({
  titulo: '[TEST] Conjunto de prueba', descripcion: 'Descripción de prueba', area_id: 3, frecuencia_id: 4,
  tema_principal_id: 2, tema_secundario_id: null, url_dataset: 'https://ejemplo.test/dataset', observaciones: null,
  que_se_solicita: 'Planilla mensual', tipo_pedido: 'periodo_actual', tipo_gestion: 'externa', requiere_nota: 1,
  formatos: [1, 2]
});
const registroDeLaEdicion = ({ antes = {}, despues = {}, marca = true, tipo = 'editar' } = {}) => ({
  tipo_cambio: tipo,
  datos_anteriores: {
    ...FICHA, ...antes, ultima_actualizacion: '2026-01-10', datos_al: '2025-12-31', proxima_actualizacion: '2026-12-31'
  },
  datos_nuevos: {
    ...FICHA, ...despues, ultima_actualizacion: '2026-12-01', datos_al: '2026-11-30', proxima_actualizacion: '2027-05-31',
    recibido_el: '2026-11-28', origen_datos: 'area', registro_actualizacion: marca
  }
});
// Un registro del modal «Registrar actualización»: solo las fechas, la recepción, el origen y las notas
const registroDelModal = () => ({
  tipo_cambio: 'editar',
  datos_anteriores: { ultima_actualizacion: '2026-01-10', datos_al: '2025-12-31', proxima_actualizacion: '2026-12-31' },
  datos_nuevos: {
    ultima_actualizacion: '2026-12-01', datos_al: '2026-11-30', proxima_actualizacion: '2027-05-31',
    recibido_el: '2026-11-28', origen_datos: 'area', notas: null, registro_actualizacion: true
  }
});
// Los otros cambios de un registro de la edición con la ficha de antes y la de después
const otros = (opciones) => otrosCambiosDelRegistro(registroDeLaEdicion(opciones));

describe('otrosCambiosDelRegistro', () => {
  it('un registro del modal no trae la ficha: nunca tiene otros cambios', () => {
    assert.deepEqual(otrosCambiosDelRegistro(registroDelModal()), []);
  });

  it('un registro de la edición con la ficha igual no tiene otros cambios', () => {
    assert.deepEqual(otros(), []);
  });

  it('da los campos de la ficha que cambian, en el orden de CAMPOS_DE_LA_FICHA', () => {
    assert.deepEqual(otros({ despues: { url_dataset: 'https://ejemplo.test/otro', frecuencia_id: 6 } }),
      ['frecuencia_id', 'url_dataset']);
  });

  it('los formatos se comparan sin orden', () => {
    assert.deepEqual(otros({ antes: { formatos: [1, 2] }, despues: { formatos: [2, 1] } }), []);
    assert.deepEqual(otros({ antes: { formatos: [1, 2] }, despues: { formatos: [1, 3] } }), ['formatos']);
  });

  it('los formatos pueden ser ids o { id }', () => {
    assert.deepEqual(otros({ antes: { formatos: [{ id: 2 }, { id: 1 }] }, despues: { formatos: [1, 2] } }), []);
  });

  it('«Requiere nota DGMIT» se compara por su texto: el 0 es un valor', () => {
    assert.deepEqual(otros({ antes: { requiere_nota: 0 }, despues: { requiere_nota: '0' } }), []);
    assert.deepEqual(otros({ antes: { requiere_nota: 0 }, despues: { requiere_nota: 1 } }), ['requiere_nota']);
    // El No contra sin dato también es un cambio: el 0 no es un vacío
    assert.deepEqual(otros({ antes: { requiere_nota: 0 }, despues: { requiere_nota: null } }), ['requiere_nota']);
  });

  it('lo vacío es igual a null', () => {
    assert.deepEqual(otros({ antes: { descripcion: null }, despues: { descripcion: '' } }), []);
    assert.deepEqual(otros({ antes: { formatos: [] }, despues: { formatos: null } }), []);
  });

  it('un número y su texto son el mismo valor (los ids pueden llegar como texto)', () => {
    assert.deepEqual(otros({ antes: { area_id: 3 }, despues: { area_id: '3' } }), []);
  });

  it('un campo que no llega en los datos nuevos no cuenta como cambio', () => {
    const cambio = registroDeLaEdicion({ antes: { titulo: '[TEST] Otro título' } });
    delete cambio.datos_nuevos.titulo;
    assert.deepEqual(otrosCambiosDelRegistro(cambio), []);
  });

  it('sin el true literal de la marca no es un registro: no tiene otros cambios', () => {
    for (const marca of [undefined, 'true', 1, false]) {
      const cambio = registroDeLaEdicion({ despues: { frecuencia_id: 6 }, marca });
      if (marca === undefined) delete cambio.datos_nuevos.registro_actualizacion;
      assert.deepEqual(otrosCambiosDelRegistro(cambio), [], String(marca));
    }
  });

  it('un cambio que no es editar no tiene otros cambios', () => {
    for (const tipo of ['crear', 'eliminar']) {
      assert.deepEqual(otros({ despues: { frecuencia_id: 6 }, tipo }), [], tipo);
    }
  });

  it('sin datos no tira: no tiene otros cambios', () => {
    const sinAnteriores = registroDeLaEdicion({ despues: { frecuencia_id: 6 } });
    delete sinAnteriores.datos_anteriores;
    assert.deepEqual(otrosCambiosDelRegistro(sinAnteriores), []);
    assert.deepEqual(otrosCambiosDelRegistro({ ...registroDeLaEdicion(), datos_anteriores: null }), []);
    assert.deepEqual(otrosCambiosDelRegistro({ tipo_cambio: 'editar', datos_nuevos: null, datos_anteriores: null }), []);
    assert.deepEqual(otrosCambiosDelRegistro({}), []);
    assert.deepEqual(otrosCambiosDelRegistro(null), []);
    assert.deepEqual(otrosCambiosDelRegistro(), []);
  });
});

describe('esCambioMixto', () => {
  it('un registro con otro campo de la ficha que cambia es mixto', () => {
    assert.equal(esCambioMixto(registroDeLaEdicion({ despues: { frecuencia_id: 6 } })), true);
  });

  it('un registro del modal, o uno de la edición con la ficha igual, no es mixto', () => {
    assert.equal(esCambioMixto(registroDelModal()), false);
    assert.equal(esCambioMixto(registroDeLaEdicion({ antes: { formatos: [1, 2] }, despues: { formatos: [2, 1] } })), false);
  });

  it('sin datos no es mixto y no tira', () => {
    assert.equal(esCambioMixto(), false);
  });
});

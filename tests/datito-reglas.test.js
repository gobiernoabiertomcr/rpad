// Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, secciones 1, 2.2, 2.4, 4, 5 y 6): las reglas puras del
// pedido, la configuración, la disponibilidad, los datos personales, las ventanas de los cupos, los hashes, la marca de
// «¿Te sirvió?», el gasto estimado y los textos fijos. Puro: sin base ni Date local, `ahora` llega como texto de Argentina.
// Los números de documento, de teléfono y los correos son inventados.
// Las mejoras (spec 2026-12-03-datito-mejoras-entrega-1, secciones 1, 2 y 5): el período de un archivo, el orden, la tabla de
// un nombre y los archivos del dataset, con un hoy fijo. Los nombres de archivo son los del portal; los ids, inventados.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  ESTADOS, LIMITES_POR_DEFECTO, RANGOS, TOPES_DEL_PEDIDO, MENSAJES_DEL_PEDIDO, MENSAJES_DE_LA_CONFIG,
  validarPedido, validarCambioDeConfig, disponible, taparDatosPersonales,
  ventanaDeHora, ventanaDeDia, vueltaA, hashDe, firmarRespuesta, verificarRespuesta,
  PRECIOS_POR_MILLON, gastoEstimado, TEXTOS, textoDe, RESPUESTAS_DE_DATITO,
  aniosDelNombre, aniosPedidos, periodoDe, compararPeriodos, ordenDeArchivos, legiblesEnOrden, elegirArchivo, tablaDelNombre,
  archivosDelDataset, archivoQueSeLee
} from '../services/datitoReglas.js';

const PERSONA = '0123456789abcdef0123456789abcdef';
const textoExacto = 'Escribí una pregunta de hasta 300 caracteres.';
const MENSAJE_MEMORIA = 'La conversación anterior no tiene un formato válido.';
const MENSAJE_DATASET = 'El dataset no es válido.';
const MENSAJE_PERSONA = 'Falta el identificador del navegador.';
const MENSAJE_RECURSO = 'El archivo pedido no es válido.';
const MENSAJE_ESTADO = 'El estado tiene que ser Apagado, Piloto o Público.';

const pedido = (cambios = {}) => ({ pregunta: '¿Quién es el director general de Parques?', persona: PERSONA, ...cambios });
const turno = (cambios = {}) => ({ pregunta: '¿Y el de Tránsito?', respuesta: 'Figura en el archivo de 2026.', dataset_id: 7, ...cambios });

describe('constantes', () => {
  it('los estados, los límites por defecto, sus rangos y los topes del pedido', () => {
    assert.deepEqual(ESTADOS, ['apagado', 'piloto', 'publico']);
    assert.deepEqual(LIMITES_POR_DEFECTO, { persona_hora: 10, conexion_hora: 60, sitio_dia: 500 });
    assert.deepEqual(RANGOS, { persona_hora: [1, 100], conexion_hora: [1, 1000], sitio_dia: [1, 10000] });
    assert.deepEqual(TOPES_DEL_PEDIDO, { pregunta: 300, respuesta: 700, memoria: 3 });
    assert.deepEqual(PRECIOS_POR_MILLON, { entrada: 0.10, salida: 0.50, cache_escritura: 0.125, cache_lectura: 0.01 });
  });

  it('los mensajes fijos del 400', () => {
    assert.deepEqual(MENSAJES_DEL_PEDIDO, {
      pregunta: textoExacto, memoria: MENSAJE_MEMORIA, dataset_id: MENSAJE_DATASET, recurso_id: MENSAJE_RECURSO,
      persona: MENSAJE_PERSONA
    });
    assert.deepEqual(MENSAJES_DE_LA_CONFIG, {
      estado: MENSAJE_ESTADO,
      limites: 'Los límites no tienen un formato válido.',
      persona_hora: 'El límite tiene que ser un número entero entre 1 y 100.',
      conexion_hora: 'El límite tiene que ser un número entero entre 1 y 1.000.',
      sitio_dia: 'El límite tiene que ser un número entero entre 1 y 10.000.'
    });
  });

  it('nada se puede cambiar desde afuera', () => {
    for (const constante of [ESTADOS, LIMITES_POR_DEFECTO, RANGOS, RANGOS.persona_hora, TOPES_DEL_PEDIDO, PRECIOS_POR_MILLON, TEXTOS,
      MENSAJES_DEL_PEDIDO, MENSAJES_DE_LA_CONFIG]) {
      assert.ok(Object.isFrozen(constante));
    }
  });
});

describe('validarPedido', () => {
  it('un pedido mínimo: la pregunta recortada, sin memoria ni alcance', () => {
    assert.deepEqual(validarPedido(pedido({ pregunta: '  ¿Cuántas líneas de colectivo hay?\n' })), {
      ok: true,
      pedido: { pregunta: '¿Cuántas líneas de colectivo hay?', memoria: [], datasetId: null, recursoId: null, persona: PERSONA }
    });
  });

  it('un pedido completo: la memoria con sus textos recortados, en el orden recibido, y el alcance', () => {
    const resultado = validarPedido(pedido({
      memoria: [turno({ pregunta: ' ¿Hay hoteles? ', respuesta: ' Sí, en el de hotelería. ', dataset_id: 3 }), turno({ dataset_id: null })],
      dataset_id: 52
    }));
    assert.deepEqual(resultado, {
      ok: true,
      pedido: {
        pregunta: '¿Quién es el director general de Parques?',
        memoria: [
          { pregunta: '¿Hay hoteles?', respuesta: 'Sí, en el de hotelería.', dataset_id: 3, recurso_id: null },
          { pregunta: '¿Y el de Tránsito?', respuesta: 'Figura en el archivo de 2026.', dataset_id: null, recurso_id: null }
        ],
        datasetId: 52,
        recursoId: null,
        persona: PERSONA
      }
    });
  });

  // JSON.stringify saca una clave con undefined, y una pestaña con la página de antes no manda recurso_id
  it('cada turno sale solo con sus cuatro claves; un turno sin dataset_id ni recurso_id los tiene null', () => {
    const { pedido: valido } = validarPedido(pedido({ memoria: [{ pregunta: 'a', respuesta: 'b', otra: 'x' }] }));
    assert.deepEqual(valido.memoria, [{ pregunta: 'a', respuesta: 'b', dataset_id: null, recurso_id: null }]);
  });

  it('memoria y dataset_id null son lo mismo que no mandarlos', () => {
    assert.deepEqual(validarPedido(pedido({ memoria: null, dataset_id: null, recurso_id: null })).pedido,
      { pregunta: '¿Quién es el director general de Parques?', memoria: [], datasetId: null, recursoId: null, persona: PERSONA });
  });

  it('una pregunta vacía o de solo espacios da el mensaje fijo', () => {
    assert.deepEqual(validarPedido({ pregunta: '  ', persona: 'a'.repeat(32) }), { ok: false, campo: 'pregunta', mensaje: textoExacto });
    assert.deepEqual(validarPedido(pedido({ pregunta: '' })), { ok: false, campo: 'pregunta', mensaje: textoExacto });
    assert.deepEqual(validarPedido(pedido({ pregunta: '\n\t ' })), { ok: false, campo: 'pregunta', mensaje: textoExacto });
  });

  it('la pregunta tiene que ser un texto', () => {
    for (const pregunta of [undefined, null, 5, true, ['hola'], { texto: 'hola' }]) {
      assert.deepEqual(validarPedido(pedido({ pregunta })), { ok: false, campo: 'pregunta', mensaje: textoExacto }, String(pregunta));
    }
  });

  it('hasta 300 caracteres contados con Array.from, sin los espacios de los extremos', () => {
    assert.equal(validarPedido({ pregunta: '😀'.repeat(300), persona: 'a'.repeat(32) }).ok, true);
    assert.equal(validarPedido({ pregunta: '😀'.repeat(301), persona: 'a'.repeat(32) }).ok, false);
    assert.equal(validarPedido(pedido({ pregunta: `   ${'a'.repeat(300)}   ` })).ok, true);
    assert.deepEqual(validarPedido(pedido({ pregunta: 'a'.repeat(301) })), { ok: false, campo: 'pregunta', mensaje: textoExacto });
  });

  it('un cuerpo que no es un objeto da el error de la pregunta', () => {
    for (const cuerpo of [undefined, null, 'hola', 5, [pedido()]]) {
      assert.deepEqual(validarPedido(cuerpo), { ok: false, campo: 'pregunta', mensaje: textoExacto });
    }
  });

  it('la memoria: más de 3 turnos', () => {
    assert.equal(validarPedido({ pregunta: 'hola', persona: 'a'.repeat(32), memoria: [{}, {}, {}, {}] }).campo, 'memoria');
    assert.deepEqual(validarPedido(pedido({ memoria: [turno(), turno(), turno(), turno()] })),
      { ok: false, campo: 'memoria', mensaje: MENSAJE_MEMORIA });
    assert.equal(validarPedido(pedido({ memoria: [turno(), turno(), turno()] })).ok, true);
  });

  it('la memoria tiene que ser una lista de objetos', () => {
    for (const memoria of ['turno', 5, true, { 0: turno() }, [null], ['turno'], [[turno()]], [5]]) {
      assert.deepEqual(validarPedido(pedido({ memoria })), { ok: false, campo: 'memoria', mensaje: MENSAJE_MEMORIA },
        JSON.stringify(memoria));
    }
  });

  it('cada turno: pregunta de 1 a 300 y respuesta de 1 a 700, textos, contados con Array.from', () => {
    const malos = [
      turno({ pregunta: undefined }), turno({ pregunta: null }), turno({ pregunta: 3 }), turno({ pregunta: '  ' }),
      turno({ pregunta: 'a'.repeat(301) }), turno({ pregunta: '😀'.repeat(301) }),
      turno({ respuesta: undefined }), turno({ respuesta: [] }), turno({ respuesta: ' ' }),
      turno({ respuesta: 'a'.repeat(701) }), turno({ respuesta: '😀'.repeat(701) })
    ];
    for (const malo of malos) {
      assert.deepEqual(validarPedido(pedido({ memoria: [turno(), malo] })), { ok: false, campo: 'memoria', mensaje: MENSAJE_MEMORIA },
        JSON.stringify(malo));
    }
    assert.equal(validarPedido(pedido({ memoria: [turno({ pregunta: '😀'.repeat(300), respuesta: '😀'.repeat(700) })] })).ok, true);
    assert.equal(validarPedido(pedido({ memoria: [turno({ respuesta: ` ${'a'.repeat(700)} ` })] })).ok, true);
  });

  it('el dataset_id de un turno: entero positivo o null', () => {
    for (const dataset_id of [0, -1, 1.5, '7', true, {}, [7], Number.NaN, Infinity]) {
      assert.deepEqual(validarPedido(pedido({ memoria: [turno({ dataset_id })] })), { ok: false, campo: 'memoria', mensaje: MENSAJE_MEMORIA },
        String(dataset_id));
    }
  });

  it('el dataset_id del alcance: entero positivo, o null o ausente', () => {
    for (const dataset_id of [0, -3, 2.5, '52', true, {}, [52], Number.NaN, Infinity, 2 ** 53]) {
      assert.deepEqual(validarPedido(pedido({ dataset_id })), { ok: false, campo: 'dataset_id', mensaje: MENSAJE_DATASET },
        String(dataset_id));
    }
    assert.equal(validarPedido(pedido({ dataset_id: 1 })).pedido.datasetId, 1);
  });

  it('la persona: exactamente 32 caracteres hexadecimales en minúsculas', () => {
    for (const persona of [undefined, null, '', 'A'.repeat(32), 'a'.repeat(31), 'a'.repeat(33), 'g'.repeat(32), ` ${'a'.repeat(32)}`,
      12345678901234567890123456789012, ['a'.repeat(32)]]) {
      assert.deepEqual(validarPedido(pedido({ persona })), { ok: false, campo: 'persona', mensaje: MENSAJE_PERSONA }, String(persona));
    }
  });

  it('con varios campos mal, el primero en el orden pregunta, memoria, dataset_id, recurso_id y persona', () => {
    assert.equal(validarPedido({ pregunta: '', memoria: 'x', dataset_id: 0, recurso_id: 5, persona: 'x' }).campo, 'pregunta');
    assert.equal(validarPedido({ pregunta: 'hola', memoria: 'x', dataset_id: 0, recurso_id: 5, persona: 'x' }).campo, 'memoria');
    assert.equal(validarPedido({ pregunta: 'hola', dataset_id: 0, recurso_id: 5, persona: 'x' }).campo, 'dataset_id');
    assert.equal(validarPedido({ pregunta: 'hola', dataset_id: 52, recurso_id: 5, persona: 'x' }).campo, 'recurso_id');
  });

  // «Buscar en este» (spec 2026-12-03-datito-mejoras-entrega-1, sección 5): el archivo pedido por la persona, siempre con su dataset
  it('el recurso_id del pedido: un texto de 1 a 64 caracteres, junto al dataset_id', () => {
    assert.equal(validarPedido(pedido({ dataset_id: 52, recurso_id: 'rec-1' })).pedido.recursoId, 'rec-1');
    assert.equal(validarPedido(pedido({ dataset_id: 52, recurso_id: 'r'.repeat(64) })).pedido.recursoId, 'r'.repeat(64));
    assert.equal(validarPedido(pedido({ dataset_id: 52, recurso_id: 'ñ'.repeat(64) })).ok, true, 'contados con Array.from');
    assert.equal(validarPedido(pedido({ dataset_id: 52 })).pedido.recursoId, null, 'sin recurso_id, null');
  });

  it('un recurso_id sin dataset_id, vacío, de más de 64 caracteres o que no es un texto da el mensaje fijo', () => {
    const rechazoDelRecurso = { ok: false, campo: 'recurso_id', mensaje: MENSAJE_RECURSO };
    assert.deepEqual(validarPedido(pedido({ recurso_id: 'rec-1' })), rechazoDelRecurso);
    assert.deepEqual(validarPedido(pedido({ dataset_id: null, recurso_id: 'rec-1' })), rechazoDelRecurso);
    for (const recurso_id of ['', 'r'.repeat(65), 'ñ'.repeat(65), 5, true, {}, ['rec-1']]) {
      assert.deepEqual(validarPedido(pedido({ dataset_id: 52, recurso_id })), rechazoDelRecurso, JSON.stringify(recurso_id));
    }
  });

  it('el recurso_id de un turno: un texto de 1 a 64 caracteres o null; si no, el rechazo de la memoria', () => {
    const { pedido: conRecurso } = validarPedido(pedido({ memoria: [turno({ recurso_id: 'rec-1' }), turno({ recurso_id: null })] }));
    assert.deepEqual(conRecurso.memoria.map((t) => t.recurso_id), ['rec-1', null]);
    for (const recurso_id of [5, '', 'r'.repeat(65), true, {}, ['rec-1']]) {
      assert.deepEqual(validarPedido(pedido({ memoria: [turno({ recurso_id })] })),
        { ok: false, campo: 'memoria', mensaje: MENSAJE_MEMORIA }, JSON.stringify(recurso_id));
    }
  });

  it('un cuerpo de la página de antes (sin recurso_id en el pedido ni en la memoria) sigue andando', () => {
    const resultado = validarPedido({ pregunta: '¿Y el de Tránsito?', memoria: [turno()], dataset_id: 7, persona: PERSONA });
    assert.deepEqual(resultado, {
      ok: true,
      pedido: {
        pregunta: '¿Y el de Tránsito?',
        memoria: [{ pregunta: '¿Y el de Tránsito?', respuesta: 'Figura en el archivo de 2026.', dataset_id: 7, recurso_id: null }],
        datasetId: 7,
        recursoId: null,
        persona: PERSONA
      }
    });
  });

  it('lee solo las claves propias del cuerpo', () => {
    const heredado = Object.create({ pregunta: 'heredada', persona: PERSONA });
    assert.equal(validarPedido(heredado).campo, 'pregunta');
  });
});

describe('validarCambioDeConfig', () => {
  it('un cuerpo vacío no cambia nada', () => {
    assert.deepEqual(validarCambioDeConfig({}), { ok: true, cambios: {} });
  });

  it('un cuerpo que no es un objeto tampoco cambia nada', () => {
    for (const cuerpo of [undefined, null, 'publico', 5, []]) {
      assert.deepEqual(validarCambioDeConfig(cuerpo), { ok: true, cambios: {} });
    }
  });

  it('el estado, de los tres posibles', () => {
    for (const estado of ESTADOS) assert.deepEqual(validarCambioDeConfig({ estado }), { ok: true, cambios: { estado } });
  });

  it('un estado desconocido, de otro tipo o null', () => {
    for (const estado of ['encendido', 'Publico', 'público', ' piloto', '', null, 1, true, ['piloto']]) {
      assert.deepEqual(validarCambioDeConfig({ estado }), { ok: false, campo: 'estado', mensaje: MENSAJE_ESTADO }, String(estado));
    }
  });

  it('los límites: solo los que llegan, en sus bordes', () => {
    assert.deepEqual(validarCambioDeConfig({ limites: { persona_hora: 20 } }), { ok: true, cambios: { limites: { persona_hora: 20 } } });
    assert.deepEqual(validarCambioDeConfig({ estado: 'piloto', limites: { persona_hora: 1, conexion_hora: 1, sitio_dia: 1 } }),
      { ok: true, cambios: { estado: 'piloto', limites: { persona_hora: 1, conexion_hora: 1, sitio_dia: 1 } } });
    assert.deepEqual(validarCambioDeConfig({ limites: { persona_hora: 100, conexion_hora: 1000, sitio_dia: 10000 } }),
      { ok: true, cambios: { limites: { persona_hora: 100, conexion_hora: 1000, sitio_dia: 10000 } } });
  });

  it('unos límites vacíos no cambian nada, y las claves de más se ignoran', () => {
    assert.deepEqual(validarCambioDeConfig({ limites: {} }), { ok: true, cambios: {} });
    assert.deepEqual(validarCambioDeConfig({ hay_clave: true, limites: { otro: 5 } }), { ok: true, cambios: {} });
  });

  it('un límite fuera de rango o que no es un entero', () => {
    const casos = [
      ['persona_hora', 0], ['persona_hora', 101], ['conexion_hora', 0], ['conexion_hora', 1001], ['sitio_dia', 0], ['sitio_dia', 10001],
      ['persona_hora', 10.5], ['persona_hora', '10'], ['persona_hora', null], ['conexion_hora', -5], ['sitio_dia', Number.NaN],
      ['sitio_dia', true], ['conexion_hora', [60]]
    ];
    for (const [clave, valor] of casos) {
      assert.deepEqual(validarCambioDeConfig({ limites: { ...LIMITES_POR_DEFECTO, [clave]: valor } }),
        { ok: false, campo: clave, mensaje: MENSAJES_DE_LA_CONFIG[clave] }, `${clave} ${valor}`);
    }
    assert.equal(validarCambioDeConfig({ limites: { sitio_dia: 0 } }).mensaje, 'El límite tiene que ser un número entero entre 1 y 10.000.');
  });

  it('los límites tienen que ser un objeto', () => {
    for (const limites of [null, 10, 'diez', [10, 60, 500]]) {
      assert.deepEqual(validarCambioDeConfig({ limites }), { ok: false, campo: 'limites', mensaje: 'Los límites no tienen un formato válido.' });
    }
  });

  it('primero el estado, después los límites en su orden', () => {
    assert.equal(validarCambioDeConfig({ estado: 'x', limites: { persona_hora: 0 } }).campo, 'estado');
    assert.equal(validarCambioDeConfig({ limites: { sitio_dia: 0, persona_hora: 0 } }).campo, 'persona_hora');
  });
});

describe('disponible', () => {
  it('sin la clave, para nadie', () => {
    for (const estado of ESTADOS) {
      for (const esAdmin of [true, false]) assert.equal(disponible({ estado, hayClave: false, esAdmin }), false);
    }
    assert.equal(disponible({ estado: 'publico', hayClave: false, esAdmin: true }), false);
  });

  it('apagado, para nadie; piloto, solo administración; público, para todos', () => {
    assert.equal(disponible({ estado: 'apagado', hayClave: true, esAdmin: true }), false);
    assert.equal(disponible({ estado: 'piloto', hayClave: true, esAdmin: false }), false);
    assert.equal(disponible({ estado: 'piloto', hayClave: true, esAdmin: true }), true);
    assert.equal(disponible({ estado: 'publico', hayClave: true, esAdmin: false }), true);
    assert.equal(disponible({ estado: 'publico', hayClave: true, esAdmin: true }), true);
  });

  it('solo el true literal cuenta, y un estado desconocido es apagado', () => {
    assert.equal(disponible({ estado: 'publico', hayClave: 'sí', esAdmin: false }), false);
    assert.equal(disponible({ estado: 'piloto', hayClave: true, esAdmin: 1 }), false);
    assert.equal(disponible({ estado: 'encendido', hayClave: true, esAdmin: true }), false);
    assert.equal(disponible({}), false);
    assert.equal(disponible(), false);
  });
});

describe('taparDatosPersonales', () => {
  it('los ejemplos de la spec', () => {
    assert.equal(taparDatosPersonales('mi dni es 30.123.456 y mi cuil 20-30123456-7'), 'mi dni es [dato tapado] y mi cuil [dato tapado]');
    assert.equal(taparDatosPersonales('escribime a nadie@ejemplo.com o al (0297) 444-5555'), 'escribime a [dato tapado] o al [dato tapado]');
    assert.equal(taparDatosPersonales('pasajeros en 2025, línea 9, el 13/11/2026'), 'pasajeros en 2025, línea 9, el 13/11/2026');
  });

  it('DNI de 7 u 8 dígitos, con o sin puntos', () => {
    for (const dni of ['30123456', '30.123.456', '7123456', '7.123.456']) {
      assert.equal(taparDatosPersonales(`DNI ${dni}.`), 'DNI [dato tapado].', dni);
    }
  });

  it('CUIL y CUIT de 11 dígitos, con o sin guiones', () => {
    for (const cuil of ['20-30123456-7', '20301234567', '27-30.123.456-4', '30-71234567-9']) {
      assert.equal(taparDatosPersonales(`cuit ${cuil}`), 'cuit [dato tapado]', cuil);
    }
  });

  it('correos', () => {
    assert.equal(taparDatosPersonales('Nadie.Inventado+rpad@Ejemplo.com.ar, gracias'), '[dato tapado], gracias');
    assert.equal(taparDatosPersonales('a nadie@ejemplo.com.'), 'a [dato tapado].');
    assert.equal(taparDatosPersonales('usuario sin dominio @ejemplo'), 'usuario sin dominio @ejemplo');
  });

  it('teléfonos de 8 o más dígitos, con espacios, guiones o paréntesis', () => {
    const telefonos = ['(0297) 444-5555', '0297 444 5555', '297 4445555', '+54 9 297 444-5555', '0297 15 444-5555', '2974445555',
      '0297-4445555', '15 444 5555', '0297 (15) 444-5555', '297 444 2025', '297 401 1999', '15 4012 2003', '444 2025', '0297 154 2019'];
    for (const telefono of telefonos) {
      assert.equal(taparDatosPersonales(`llamame al ${telefono}`), 'llamame al [dato tapado]', telefono);
    }
  });

  it('los guiones largos que pone el corrector del teléfono (– y —) también unen un número (Ruling 69)', () => {
    for (const telefono of ['297–412–3456', '297—412—3456', '(0297) 444–5555', '0297 – 444 5555', '30–123–456']) {
      assert.equal(taparDatosPersonales(`llamame al ${telefono}`), 'llamame al [dato tapado]', telefono);
    }
    // Un número corto con guion largo sigue sin taparse
    assert.equal(taparDatosPersonales('la línea 5–6'), 'la línea 5–6');
  });

  it('cualquier otro número de 7 o más dígitos', () => {
    assert.equal(taparDatosPersonales('el expediente 1234567'), 'el expediente [dato tapado]');
    assert.equal(taparDatosPersonales('el legajo 444-5555 y el 12345678901234'), 'el legajo [dato tapado] y el [dato tapado]');
  });

  it('los paréntesis que no son del número quedan', () => {
    assert.equal(taparDatosPersonales('(444-5555)'), '([dato tapado])');
    assert.equal(taparDatosPersonales('(dni 30123456)'), '(dni [dato tapado])');
  });

  it('un año, un número de línea, una fecha o un número chico no se tapan', () => {
    const intactos = [
      'pasajeros en 2025, línea 9', 'el 13/11/2026', 'el 13-11-2026', 'el 2026-11-13', 'el 13.11.2026', 'el 1-11-2026',
      'de 2020-2025', 'de 2020 - 2025', 'en 2024 2025 y 2026', 'en 2025 444 personas', 'en 2025 1.234 casos', '123456 vecinos',
      'unos 12.000 pesos', '1.234,56 metros', 'a las 10:30', 'líneas 1, 2 y 3', 'ordenanza 12345/2020'
    ];
    for (const texto of intactos) assert.equal(taparDatosPersonales(texto), texto);
  });

  it('un número largo junto a un año: se tapa el número y el año queda', () => {
    assert.equal(taparDatosPersonales('en 2025 30123456'), 'en 2025 [dato tapado]');
    assert.equal(taparDatosPersonales('(2025) 30123456'), '(2025) [dato tapado]');
    assert.equal(taparDatosPersonales('en 2024 2025 30123456'), 'en 2024 2025 [dato tapado]');
    assert.equal(taparDatosPersonales('en 2024 2025 444 personas'), 'en 2024 2025 444 personas');
  });

  it('un teléfono que termina en algo como un año se tapa entero', () => {
    assert.equal(taparDatosPersonales('llamame al 297 444 2025'), 'llamame al [dato tapado]');
    assert.equal(taparDatosPersonales('tel 297 401 1999'), 'tel [dato tapado]');
    assert.equal(taparDatosPersonales('15 4012 2003'), '[dato tapado]');
    assert.equal(taparDatosPersonales('llamame al 444 2025'), 'llamame al [dato tapado]');
    assert.equal(taparDatosPersonales('al 0297 154 2019'), 'al [dato tapado]');
    assert.equal(taparDatosPersonales('en 2025 297 444 2025'), 'en 2025 [dato tapado]');
  });

  it('volver a tapar lo tapado no cambia nada', () => {
    const textos = ['mi dni es 30.123.456 y mi cuil 20-30123456-7', 'escribime a nadie@ejemplo.com o al (0297) 444-5555',
      'en 2025 30123456', '(444-5555)'];
    for (const texto of textos) {
      const tapado = taparDatosPersonales(texto);
      assert.equal(taparDatosPersonales(tapado), tapado);
    }
  });

  it('lo que no es un texto da un texto vacío', () => {
    for (const valor of [undefined, null, 30123456, {}, []]) assert.equal(taparDatosPersonales(valor), '');
  });
});

describe('ventanas de los cupos y hora de vuelta', () => {
  it('la ventana de la hora y la del día, del reloj de Argentina', () => {
    assert.equal(ventanaDeHora('2026-11-30 15:20:00'), '2026-11-30 15');
    assert.equal(ventanaDeHora('2026-11-30 00:00:00'), '2026-11-30 00');
    assert.equal(ventanaDeDia('2026-11-30 23:59:59'), '2026-11-30');
    assert.equal(ventanaDeHora('2026-11-30 15:20:00').length, 13);
  });

  it('vuelve a la hora siguiente en punto', () => {
    assert.equal(vueltaA('2026-11-30 15:20:00'), '16:00');
    assert.equal(vueltaA('2026-11-30 15:00:00'), '16:00');
    assert.equal(vueltaA('2026-11-30 09:59:59'), '10:00');
    assert.equal(vueltaA('2026-11-30 00:40:00'), '01:00');
    assert.equal(vueltaA('2026-11-30 23:40:00'), '00:00');
  });

  it('una pregunta a las 23:40: vuelve a las 00:00, y a esa hora la hora y el día son otros (el cupo del sitio se reinicia)', () => {
    const antes = '2026-11-30 23:40:00';
    const despues = '2026-12-01 00:00:00';
    assert.equal(vueltaA(antes), '00:00');
    assert.notEqual(ventanaDeHora(antes), ventanaDeHora(despues));
    assert.notEqual(ventanaDeDia(antes), ventanaDeDia(despues));
    assert.equal(ventanaDeDia(despues), '2026-12-01');
    assert.equal(ventanaDeDia('2026-12-31 23:40:00'), '2026-12-31');
    assert.equal(ventanaDeDia('2027-01-01 00:00:00'), '2027-01-01');
  });
});

describe('hashDe', () => {
  it('HMAC-SHA256 en hex: determinístico y de 64 caracteres', () => {
    const hash = hashDe(PERSONA, 'secreto-de-prueba');
    assert.match(hash, /^[0-9a-f]{64}$/);
    assert.equal(hashDe(PERSONA, 'secreto-de-prueba'), hash);
    assert.equal(hash, crypto.createHmac('sha256', 'secreto-de-prueba').update(PERSONA).digest('hex'));
  });

  it('otro texto u otro secreto dan otro hash', () => {
    assert.notEqual(hashDe('a', 's'), hashDe('b', 's'));
    assert.notEqual(hashDe('a', 's'), hashDe('a', 't'));
  });
});

describe('la marca de «¿Te sirvió?»', () => {
  const marca = firmarRespuesta({ ahora: '2026-11-30 10:00:00', datasetId: 52, pregunta: 'x' }, 's');
  const verificar = (cambios = {}) => verificarRespuesta({ marca, pregunta: 'x', ahora: '2026-11-30 10:30:00', secreto: 's', ...cambios });
  // La carga de una marca (la parte antes del punto), leída como la arma firmarRespuesta
  const cargaDe = (texto) => JSON.parse(Buffer.from(texto.split('.')[0], 'base64url').toString('utf8'));
  // El esquema de la firma (Ruling 45): el hash de «marca:», la carga, un punto y el hash de «pregunta:» y la pregunta tapada.
  // La carga lleva la hora, el dataset, qué respondió Datito y el archivo; una de antes, solo la hora y el dataset
  const firmaDe = (carga, pregunta) => hashDe(`marca:${carga}.${hashDe(`pregunta:${pregunta}`, 's')}`, 's');

  it('vale 2 horas y solo con su pregunta', () => {
    assert.equal(verificarRespuesta({ marca, pregunta: 'x', ahora: '2026-11-30 11:59:00', secreto: 's' }).datasetId, 52);
    assert.equal(verificarRespuesta({ marca, pregunta: 'y', ahora: '2026-11-30 10:01:00', secreto: 's' }).ok, false);
    assert.equal(verificarRespuesta({ marca, pregunta: 'x', ahora: '2026-11-30 12:01:00', secreto: 's' }).ok, false);
  });

  it('las 2 horas justas valen y un segundo más no; una hora anterior a la marca tampoco', () => {
    assert.equal(verificar({ ahora: '2026-11-30 12:00:00' }).ok, true);
    assert.equal(verificar({ ahora: '2026-11-30 12:00:01' }).ok, false);
    assert.equal(verificar({ ahora: '2026-11-30 10:00:00' }).ok, true);
    assert.equal(verificar({ ahora: '2026-11-30 09:59:59' }).ok, false);
  });

  it('las 2 horas se cuentan también al pasar la medianoche, el mes y el año', () => {
    const marcaDeNoche = firmarRespuesta({ ahora: '2026-12-31 23:30:00', datasetId: 4, pregunta: 'x' }, 's');
    assert.equal(verificarRespuesta({ marca: marcaDeNoche, pregunta: 'x', ahora: '2027-01-01 01:30:00', secreto: 's' }).ok, true);
    assert.equal(verificarRespuesta({ marca: marcaDeNoche, pregunta: 'x', ahora: '2027-01-01 01:30:01', secreto: 's' }).ok, false);
  });

  it('una marca válida da el dataset y la clave del voto único', () => {
    const resultado = verificar();
    assert.deepEqual(Object.keys(resultado).sort(), ['clave', 'datasetId', 'ok', 'recursoId', 'respuesta']);
    assert.equal(resultado.ok, true);
    assert.equal(resultado.datasetId, 52);
    assert.equal(resultado.respuesta, null);
    assert.equal(resultado.recursoId, null);
    assert.match(resultado.clave, /^[0-9a-f]{64}$/);
    assert.equal(resultado.clave, hashDe(`voto:${marca}`, 's'), 'con su propio prefijo');
    assert.equal(verificar({ ahora: '2026-11-30 11:00:00' }).clave, resultado.clave);
    const otra = firmarRespuesta({ ahora: '2026-11-30 10:00:01', datasetId: 52, pregunta: 'x' }, 's');
    assert.notEqual(verificarRespuesta({ marca: otra, pregunta: 'x', ahora: '2026-11-30 10:30:00', secreto: 's' }).clave, resultado.clave);
  });

  it('una respuesta sin dataset (no está, fuera de tema) da datasetId null', () => {
    const sinDataset = firmarRespuesta({ ahora: '2026-11-30 10:00:00', datasetId: null, pregunta: 'x' }, 's');
    assert.equal(verificarRespuesta({ marca: sinDataset, pregunta: 'x', ahora: '2026-11-30 10:05:00', secreto: 's' }).datasetId, null);
  });

  it('la marca lleva la hora, el dataset, la respuesta, el archivo y la firma: ni la pregunta ni un hash de ella (Ruling 45)', () => {
    const pregunta = 'mi dni es 30123456';
    const conDatos = firmarRespuesta({ ahora: '2026-11-30 10:00:00', datasetId: 52, pregunta }, 's');
    assert.ok(!conDatos.includes('30123456'));
    assert.ok(!Buffer.from(conDatos.split('.')[0], 'base64url').toString('utf8').includes('dni'));
    assert.deepEqual(cargaDe(conDatos), { h: '2026-11-30 10:00:00', d: 52, t: null, r: null });
    const conArchivo = firmarRespuesta(
      { ahora: '2026-11-30 10:00:00', datasetId: 52, pregunta, respuesta: 'sin_filas', recursoId: 'rec-1' }, 's'
    );
    assert.deepEqual(cargaDe(conArchivo), { h: '2026-11-30 10:00:00', d: 52, t: 'sin_filas', r: 'rec-1' });
    assert.ok(!Buffer.from(conArchivo.split('.')[0], 'base64url').toString('utf8').includes('dni'));
    for (const hash of [hashDe(pregunta, 's'), hashDe(`pregunta:${taparDatosPersonales(pregunta)}`, 's'), hashDe(`pregunta:${pregunta}`, 's')]) {
      assert.ok(!conDatos.includes(hash));
    }
    // La firma cubre la pregunta: la misma hora y el mismo dataset con otra pregunta dan la misma carga y otra firma
    const otra = firmarRespuesta({ ahora: '2026-11-30 10:00:00', datasetId: 52, pregunta: 'otra cosa' }, 's');
    assert.equal(otra.split('.')[0], conDatos.split('.')[0]);
    assert.notEqual(otra.split('.')[1], conDatos.split('.')[1]);
  });

  it('la pregunta se compara recortada y tapada: la original y la ya tapada dan lo mismo', () => {
    const original = '  mi dni es 30.123.456, ¿dónde voto? ';
    const tapada = taparDatosPersonales(original.trim());
    const conOriginal = firmarRespuesta({ ahora: '2026-11-30 10:00:00', datasetId: 8, pregunta: original }, 's');
    const conTapada = firmarRespuesta({ ahora: '2026-11-30 10:00:00', datasetId: 8, pregunta: tapada }, 's');
    assert.equal(conOriginal, conTapada);
    assert.equal(verificarRespuesta({ marca: conOriginal, pregunta: tapada, ahora: '2026-11-30 10:01:00', secreto: 's' }).ok, true);
    assert.equal(verificarRespuesta({ marca: conTapada, pregunta: original, ahora: '2026-11-30 10:01:00', secreto: 's' }).ok, true);
  });

  it('otro secreto, una carga cambiada o una firma cambiada no valen', () => {
    assert.equal(verificar({ secreto: 't' }).ok, false);
    const [carga, firma] = marca.split('.');
    const cargaCambiada = Buffer.from(JSON.stringify({ ...cargaDe(marca), d: 53 })).toString('base64url');
    assert.equal(verificar({ marca: `${cargaCambiada}.${firma}` }).ok, false);
    const otraFirma = `${firma.slice(0, -1)}${firma.endsWith('0') ? '1' : '0'}`;
    assert.equal(verificar({ marca: `${carga}.${otraFirma}` }).ok, false);
    assert.equal(verificar({ marca: `${carga}.${firma.toUpperCase()}` }).ok, false);
    assert.equal(verificar({ marca: `${carga}=.${firma}` }).ok, false);
  });

  it('la firma de una marca no sirve para otra carga, aunque la pregunta sea una carga armada a mano', () => {
    // Quien conoce el formato arma una carga a su gusto y la manda como pregunta, y prueba la firma que recibe con esa carga
    const cargaForjada = Buffer.from(JSON.stringify({ h: '2026-11-30 10:00:00', d: 99 })).toString('base64url');
    for (const pregunta of [cargaForjada, `marca:${cargaForjada}`, `${cargaForjada}.x`]) {
      const devuelta = firmarRespuesta({ ahora: '2026-11-30 10:00:00', datasetId: null, pregunta }, 's');
      const forjada = `${cargaForjada}.${devuelta.split('.')[1]}`;
      assert.equal(verificar({ marca: forjada }).ok, false, pregunta.slice(0, 12));
      assert.equal(verificarRespuesta({ marca: forjada, pregunta, ahora: '2026-11-30 10:30:00', secreto: 's' }).ok, false);
    }
  });

  it('lo que no es una marca, una pregunta o una hora válidas no vale, y nada tira', () => {
    for (const otra of [undefined, null, '', 'abc', 'a.b', '.', `${marca}.x`, 5, {}, [marca], `x${marca}`, 'e30.' + '0'.repeat(64)]) {
      assert.deepEqual(verificar({ marca: otra }), { ok: false }, String(otra));
    }
    for (const pregunta of [undefined, null, 5, ['x']]) assert.deepEqual(verificar({ pregunta }), { ok: false });
    for (const ahora of [undefined, '2026-11-30', '2026-11-30T10:30:00', '2026-11-31 10:30:00', '2026-11-30 24:00:00', 'ayer']) {
      assert.deepEqual(verificar({ ahora }), { ok: false }, String(ahora));
    }
    assert.deepEqual(verificarRespuesta(), { ok: false });
  });

  it('una carga bien firmada pero con otra forma no vale, y nada tira', () => {
    // Firmada con el esquema de firmarRespuesta y la pregunta 'x': primero, que da la misma marca
    const firmarCarga = (forma) => {
      const carga = Buffer.from(JSON.stringify(forma)).toString('base64url');
      return `${carga}.${firmaDe(carga, 'x')}`;
    };
    assert.equal(firmarCarga(cargaDe(marca)), marca);
    const h = '2026-11-30 10:00:00';
    const formasMalas = [{ h, d: 0 }, { h, d: '52' }, { h: 'ayer', d: 52 },
      { h }, { d: 52 }, { h, d: 52, p: '0'.repeat(64) }, [1, 2, 3], 'texto', null, 5,
      // La de cuatro claves: la respuesta, de RESPUESTAS_DE_DATITO o null; el archivo, un texto de 1 a 64 o null
      { h, d: 52, t: 'otra', r: null }, { h, d: 52, t: 'sin_filas' }, { h, d: 52, r: 'rec-1' },
      { h, d: 52, t: null, r: 'r'.repeat(65) }, { h, d: 52, t: null, r: '' }, { h, d: 52, t: null, r: 5 }, { h, d: 52, t: 7, r: null },
      { h, d: 52, t: null, r: null, x: 1 }, { h, d: 52, t: null, x: null }, { h, d: 0, t: null, r: null },
      { h: 'ayer', d: 52, t: null, r: null }];
    for (const forma of formasMalas) assert.deepEqual(verificar({ marca: firmarCarga(forma) }), { ok: false }, JSON.stringify(forma));
    const noJson = Buffer.from('{no es json').toString('base64url');
    assert.deepEqual(verificar({ marca: `${noJson}.${firmaDe(noJson, 'x')}` }), { ok: false });
  });

  // Spec 2026-12-03-datito-mejoras-entrega-1, sección 6: la marca suma qué respondió Datito y el archivo leído
  it('una marca con la respuesta y el archivo los devuelve al verificar', () => {
    const conArchivo = firmarRespuesta(
      { ahora: '2026-11-30 10:00:00', datasetId: 52, pregunta: 'x', respuesta: 'sin_filas', recursoId: 'rec-1' }, 's'
    );
    const resultado = verificar({ marca: conArchivo });
    assert.equal(resultado.ok, true);
    assert.equal(resultado.datasetId, 52);
    assert.equal(resultado.respuesta, 'sin_filas');
    assert.equal(resultado.recursoId, 'rec-1');
    assert.equal(resultado.clave, hashDe(`voto:${conArchivo}`, 's'));
    for (const respuesta of RESPUESTAS_DE_DATITO) {
      const otra = firmarRespuesta({ ahora: '2026-11-30 10:00:00', datasetId: null, pregunta: 'x', respuesta }, 's');
      assert.equal(verificar({ marca: otra }).respuesta, respuesta);
    }
  });

  // Una pestaña con la página de antes vota con la marca que recibió antes del despliegue
  it('una marca de antes (solo la hora y el dataset) sigue valiendo, sin respuesta ni archivo', () => {
    const carga = Buffer.from(JSON.stringify({ h: '2026-11-30 10:00:00', d: 52 })).toString('base64url');
    const deAntes = `${carga}.${firmaDe(carga, 'x')}`;
    assert.deepEqual(verificar({ marca: deAntes }), {
      ok: true, datasetId: 52, respuesta: null, recursoId: null, clave: hashDe(`voto:${deAntes}`, 's')
    });
    assert.equal(verificar({ marca: deAntes, pregunta: 'y' }).ok, false, 'con su pregunta, como siempre');
  });

  it('firmarRespuesta deja en null una respuesta o un archivo que no sirven: la marca siempre se puede verificar', () => {
    const raras = firmarRespuesta(
      { ahora: '2026-11-30 10:00:00', datasetId: 52, pregunta: 'x', respuesta: 'otra', recursoId: 'r'.repeat(65) }, 's'
    );
    assert.deepEqual(cargaDe(raras), { h: '2026-11-30 10:00:00', d: 52, t: null, r: null });
    assert.equal(verificar({ marca: raras }).ok, true);
    for (const recursoId of ['', 5, {}, ['rec-1']]) {
      const marcaRara = firmarRespuesta({ ahora: '2026-11-30 10:00:00', datasetId: 52, pregunta: 'x', recursoId }, 's');
      assert.equal(cargaDe(marcaRara).r, null, JSON.stringify(recursoId));
    }
  });

  it('un archivo de 64 caracteres que el JSON escapa (6 bytes cada uno) entra en la marca y se verifica', () => {
    const recursoId = '\u0001'.repeat(64);
    const larga = firmarRespuesta({ ahora: '2026-11-30 10:00:00', datasetId: 9007199254740991, pregunta: 'x', respuesta: 'sin_contexto',
      recursoId }, 's');
    const resultado = verificar({ marca: larga });
    assert.equal(resultado.ok, true);
    assert.equal(resultado.recursoId, recursoId);
  });
});

describe('gastoEstimado', () => {
  it('los precios de Haiku 5.5 por millón de tokens, en USD y sin redondear', () => {
    assert.equal(gastoEstimado({ tokens_entrada: 1_000_000, tokens_salida: 1_000_000 }), 0.6);
    assert.equal(gastoEstimado({ tokens_cache_escritura: 1_000_000, tokens_cache_lectura: 1_000_000 }), 0.135);
    assert.equal(gastoEstimado({ tokens_entrada: 2500, tokens_salida: 300 }), (2500 * 0.10 + 300 * 0.50) / 1_000_000);
  });

  it('las sumas de la base llegan como texto', () => {
    assert.equal(gastoEstimado({ tokens_entrada: '1000000', tokens_salida: '1000000', tokens_cache_escritura: '0', tokens_cache_lectura: '0' }),
      0.6);
  });

  it('lo que falta o no es un número cuenta 0', () => {
    assert.equal(gastoEstimado({}), 0);
    assert.equal(gastoEstimado(), 0);
    assert.equal(gastoEstimado(null), 0);
    assert.equal(gastoEstimado({ tokens_entrada: 'muchos', tokens_salida: null, tokens_cache_lectura: undefined }), 0);
  });
});

describe('los textos fijos', () => {
  it('cada texto, tal cual la spec', () => {
    assert.equal(textoDe('no_esta'), 'No encontré ese dato en el portal.');
    assert.equal(textoDe('no_esta_alcance'), 'No encontré ese dato en este dataset.');
    assert.equal(textoDe('publicar'), '¿Querés que se publique? Contale al equipo de Datos Públicos qué dato te falta.');
    assert.equal(textoDe('fuera_de_tema'), 'Con eso no te puedo ayudar. No tomo reclamos ni trámites: para eso están los canales de atención '
      + 'de la Municipalidad. Te puedo decir en qué dataset está un dato y qué dicen sus archivos.');
    assert.equal(textoDe('cuenta'), 'No hago cuentas. Te muestro el dataset y su archivo para que la hagas.');
    assert.equal(textoDe('sin_contexto'), 'Me falta una parte de la pregunta. Me acuerdo solo de las últimas 3 preguntas mientras esto esté '
      + 'abierto: preguntame de nuevo con todas las palabras.');
    assert.equal(textoDe('respaldo'), 'Esto es lo que encontré, sin poder leerlo en detalle:');
    assert.equal(textoDe('no_disponible'), 'Datito no puede responder ahora. Probá más tarde o usá el buscador de Datasets.');
    assert.equal(textoDe('archivo_no_legible', { nombre: 'directores-generales-2026.csv' }),
      'No pude abrir el archivo «directores-generales-2026.csv»: es muy grande o el portal no respondió. Te dejo el enlace para bajarlo.');
    assert.equal(textoDe('cupo_persona', { limite: 10, hora: '16:00' }),
      'Llegaste a las 10 preguntas de esta hora. Datito vuelve a las 16:00. Mientras tanto, el buscador de Datasets sigue andando.');
    assert.equal(textoDe('cupo_conexion', { hora: '16:00' }),
      'Desde esta conexión ya se hicieron muchas preguntas en esta hora. Probá a las 16:00.');
    assert.equal(textoDe('cupo_sitio'), 'Datito ya respondió muchas preguntas hoy. Volvé mañana.');
    assert.equal(textoDe('quedan', { n: 2 }), 'Te quedan 2 preguntas en esta hora.');
  });

  // Ruling 11: «archivo no legible» nombra un archivo; un dataset sin ninguno legible tiene su propio texto
  it('un dataset sin un archivo que se pueda abrir', () => {
    assert.equal(textoDe('sin_archivo'), 'Este dataset no tiene un archivo que yo pueda abrir. Te dejo el enlace al portal.');
  });

  // Ruling 40: lo que acompaña a un no_esta (spec 2.4), armado por el servidor
  it('los títulos de los parecidos y «Preguntar de cualquier cosa»', () => {
    assert.equal(textoDe('parecidos'), 'Lo más parecido');
    assert.equal(textoDe('parecidos_en_el_portal'), 'Lo más parecido en el portal');
    assert.equal(textoDe('soltar'), 'Preguntar de cualquier cosa');
  });

  // Spec 2026-12-03-datito-mejoras-entrega-1, secciones 5 y 8: la lectura ocupada y el no_esta de «Buscar en este»
  it('la lectura ocupada y el dato que no está en el archivo pedido', () => {
    assert.equal(textoDe('archivo_ocupado'), 'Estoy leyendo otro archivo en este momento. Probá de nuevo en unos segundos.');
    assert.equal(textoDe('no_esta_archivo'), 'No encontré ese dato en este archivo.');
  });

  it('las diecinueve claves, ni una más', () => {
    assert.deepEqual(Object.keys(TEXTOS).sort(), ['archivo_no_legible', 'archivo_ocupado', 'cuenta', 'cupo_conexion', 'cupo_persona',
      'cupo_sitio', 'fuera_de_tema', 'no_disponible', 'no_esta', 'no_esta_alcance', 'no_esta_archivo', 'parecidos',
      'parecidos_en_el_portal', 'publicar', 'quedan', 'respaldo', 'sin_archivo', 'sin_contexto', 'soltar']);
  });

  it('el límite vigente y la hora salen de los datos', () => {
    assert.equal(textoDe('cupo_persona', { limite: 25, hora: '00:00' }),
      'Llegaste a las 25 preguntas de esta hora. Datito vuelve a las 00:00. Mientras tanto, el buscador de Datasets sigue andando.');
    assert.equal(textoDe('cupo_conexion', { hora: '09:00' }),
      'Desde esta conexión ya se hicieron muchas preguntas en esta hora. Probá a las 09:00.');
    assert.equal(textoDe('quedan', { n: 0 }), 'Te quedan 0 preguntas en esta hora.');
  });

  it('el singular: una pregunta y la una', () => {
    assert.equal(textoDe('quedan', { n: 1 }), 'Te queda 1 pregunta en esta hora.');
    assert.equal(textoDe('cupo_persona', { limite: 1, hora: '16:00' }),
      'Llegaste a la única pregunta de esta hora. Datito vuelve a las 16:00. Mientras tanto, el buscador de Datasets sigue andando.');
    assert.equal(textoDe('cupo_persona', { limite: 10, hora: '01:00' }),
      'Llegaste a las 10 preguntas de esta hora. Datito vuelve a la 01:00. Mientras tanto, el buscador de Datasets sigue andando.');
    assert.equal(textoDe('cupo_conexion', { hora: '01:00' }),
      'Desde esta conexión ya se hicieron muchas preguntas en esta hora. Probá a la 01:00.');
  });

  it('una clave desconocida tira: es un error del código', () => {
    assert.throws(() => textoDe('otra'), /otra/);
    assert.throws(() => textoDe('toString'));
  });

  it('lenguaje neutro y «del» en todos los textos', () => {
    const datos = { nombre: 'archivo.csv', limite: 10, hora: '16:00', n: 2 };
    for (const clave of Object.keys(TEXTOS)) {
      const texto = textoDe(clave, datos);
      assert.doesNotMatch(texto, /tardanza|demora|atraso|sin respuesta|sin entregar|no mandó|\bde el\b|\ba el\b/i, clave);
    }
  });
});

// Las mejoras de la entrega 1 (spec 2026-12-03, secciones 1, 2 y 5)
const HOY = '2026-12-03';
const recurso = (id, nombre, cargado, formato = 'XLSX') => ({ id, nombre, formato, cargado, url: `https://portal.test/${id}`, columnas: [] });
const ordenados = (recursos) => [...recursos].sort(ordenDeArchivos(HOY)).map((r) => r.id);

describe('aniosDelNombre', () => {
  it('los 19xx y 20xx sin cifra pegada, sin repetir y de menor a mayor', () => {
    assert.deepEqual(aniosDelNombre('Directores Generales 2026', HOY), [2026]);
    assert.deepEqual(aniosDelNombre('Serie 2019-2025', HOY), [2019, 2025]);
    assert.deepEqual(aniosDelNombre('2019 - 2025', HOY), [2019, 2025]);
    assert.deepEqual(aniosDelNombre('1947-2022', HOY), [1947, 2022]);
    assert.deepEqual(aniosDelNombre('Elecciones 2023 y 1995, otra vez 2023', HOY), [1995, 2023]);
    assert.deepEqual(aniosDelNombre('120250', HOY), []);
    assert.deepEqual(aniosDelNombre('Expediente 20251', HOY), []);
  });

  it('hasta el año que viene: «Presupuesto 2027» en diciembre de 2026 sí, «Ordenanza 2034» no', () => {
    assert.deepEqual(aniosDelNombre('Presupuesto 2027', HOY), [2027]);
    assert.deepEqual(aniosDelNombre('Ordenanza 2034', HOY), []);
    assert.deepEqual(aniosDelNombre('Presupuesto 2027', '2025-12-31'), []);
    assert.deepEqual(aniosDelNombre('Ordenanza 2034 del 2025', HOY), [2025]);
  });

  it('lo que no es un texto, ninguno', () => {
    for (const nada of [null, undefined, 2025, {}, ['2025']]) assert.deepEqual(aniosDelNombre(nada, HOY), [], String(nada));
  });
});

describe('aniosPedidos', () => {
  it('los 19xx y 20xx de un texto, sin repetir y de menor a mayor, sin tope', () => {
    assert.deepEqual(aniosPedidos('¿Quién era director general en 2025?'), [2025]);
    assert.deepEqual(aniosPedidos('entre 2019 y 2014, y otra vez 2019'), [2014, 2019]);
    assert.deepEqual(aniosPedidos('¿Qué dice la ordenanza 2034?'), [2034]);
    assert.deepEqual(aniosPedidos('el expediente 120250'), []);
    assert.deepEqual(aniosPedidos('¿Quién es el director general?'), []);
    for (const nada of [null, undefined, 2025, {}]) assert.deepEqual(aniosPedidos(nada), [], String(nada));
  });
});

describe('periodoDe', () => {
  it('el año más nuevo del nombre: un rango vale su último año', () => {
    assert.deepEqual(periodoDe(recurso('a', 'Directores Generales de Planta Permanente 2026', '2026-11-13'), HOY), { anio: 2026, mes: null });
    assert.deepEqual(periodoDe(recurso('a', 'Serie 2019-2025', '2026-01-10'), HOY), { anio: 2025, mes: null });
    assert.deepEqual(periodoDe(recurso('a', 'Presupuesto 2027', '2026-11-30'), HOY), { anio: 2027, mes: null });
  });

  it('«al DD/MM», con o sin año, da el mes; un año ahí también cuenta', () => {
    assert.deepEqual(periodoDe(recurso('a', 'Ejecución presupuestaria 2026 - Al 30/09', '2026-10-15'), HOY), { anio: 2026, mes: 9 });
    assert.deepEqual(periodoDe(recurso('a', 'Ejecución presupuestaria al 30/09/2025', '2026-01-15'), HOY), { anio: 2025, mes: 9 });
  });

  it('el nombre de un mes, sin tildes ni mayúsculas, también «setiembre»', () => {
    assert.deepEqual(periodoDe(recurso('a', 'Consumo enero 2026', '2026-02-10'), HOY), { anio: 2026, mes: 1 });
    assert.deepEqual(periodoDe(recurso('a', 'Consumo SETIEMBRE 2025', '2025-10-10'), HOY), { anio: 2025, mes: 9 });
    assert.deepEqual(periodoDe(recurso('a', 'Consumo Septiembre 2025', '2025-10-10'), HOY), { anio: 2025, mes: 9 });
  });

  it('con dos meses o más, solo el año; un mes que no existe no cuenta', () => {
    assert.deepEqual(periodoDe(recurso('a', 'Consumo enero a marzo 2026', '2026-04-10'), HOY), { anio: 2026, mes: null });
    assert.deepEqual(periodoDe(recurso('a', 'Ejecución 2026 al 30/06 y al 30/09', '2026-10-10'), HOY), { anio: 2026, mes: null });
    assert.deepEqual(periodoDe(recurso('a', 'Ejecución 2026 al 31/13', '2026-10-10'), HOY), { anio: 2026, mes: null });
    assert.deepEqual(periodoDe(recurso('a', 'Ejecución 2026 al 31/12', '2026-10-10'), HOY), { anio: 2026, mes: 12 });
  });

  it('sin un año que cuente, el año de carga sin mes; sin carga tampoco, null', () => {
    assert.deepEqual(periodoDe(recurso('a', 'Distancias', '2025-09-29'), HOY), { anio: 2025, mes: null });
    assert.deepEqual(periodoDe(recurso('a', 'Ordenanza 2034', '2025-09-29'), HOY), { anio: 2025, mes: null });
    assert.deepEqual(periodoDe(recurso('a', 'Consumo de enero', '2025-09-29'), HOY), { anio: 2025, mes: null });
    assert.equal(periodoDe(recurso('a', 'Distancias', null), HOY), null);
    assert.equal(periodoDe(recurso('a', 'Distancias', 'ayer'), HOY), null);
    assert.equal(periodoDe(null, HOY), null);
    assert.deepEqual(periodoDe({ formato: 'CSV', cargado: '2024-03-01' }, HOY), { anio: 2024, mes: null });
  });
});

describe('compararPeriodos', () => {
  it('el año más nuevo gana; con el mismo año y los dos con mes, el mes', () => {
    assert.ok(compararPeriodos({ anio: 2026, mes: null }, { anio: 2025, mes: null }) > 0);
    assert.ok(compararPeriodos({ anio: 2025, mes: 12 }, { anio: 2026, mes: 1 }) < 0);
    assert.ok(compararPeriodos({ anio: 2026, mes: 9 }, { anio: 2026, mes: 6 }) > 0);
    assert.ok(compararPeriodos({ anio: 2026, mes: 6 }, { anio: 2026, mes: 9 }) < 0);
  });

  it('con el mismo año y uno sin mes, empatan: decide la carga', () => {
    assert.equal(compararPeriodos({ anio: 2026, mes: 9 }, { anio: 2026, mes: null }), 0);
    assert.equal(compararPeriodos({ anio: 2026, mes: null }, { anio: 2026, mes: 9 }), 0);
    assert.equal(compararPeriodos({ anio: 2026, mes: null }, { anio: 2026, mes: null }), 0);
  });

  it('sin período es el más viejo', () => {
    assert.ok(compararPeriodos(null, { anio: 1900, mes: null }) < 0);
    assert.ok(compararPeriodos({ anio: 1900, mes: null }, null) > 0);
    assert.equal(compararPeriodos(null, null), 0);
  });
});

describe('ordenDeArchivos', () => {
  it('agua potable (anual): el CSV 2023 subido de nuevo va después de los 2024', () => {
    const recursos = [
      recurso('agua-2023-csv', 'Cantidad de usuarios del servicio de agua potable 2023', '2025-12-18', 'CSV'),
      recurso('agua-2024-xlsx', 'Cantidad de usuarios del servicio de agua potable 2024', '2025-09-26'),
      recurso('agua-2024-csv', 'Cantidad de usuarios del servicio de agua potable 2024', '2025-09-26', 'CSV')
    ];
    assert.deepEqual(ordenados(recursos), ['agua-2024-xlsx', 'agua-2024-csv', 'agua-2023-csv']);
    assert.equal(elegirArchivo(recursos, { hoy: HOY }).id, 'agua-2024-xlsx');
  });

  it('«2026 - Al 30/09» antes que «2024 - Egresos» e «Ingresos», aunque estos se hayan cargado después', () => {
    const recursos = [
      recurso('ep-2024-egresos', 'Ejecución presupuestaria 2024 - Egresos', '2026-11-20'),
      recurso('ep-2026', 'Ejecución presupuestaria 2026 - Al 30/09', '2026-10-15'),
      recurso('ep-2024-ingresos', 'Ejecución presupuestaria 2024 - Ingresos', '2026-11-20')
    ];
    assert.deepEqual(ordenados(recursos), ['ep-2026', 'ep-2024-egresos', 'ep-2024-ingresos']);
  });

  it('con el mismo período, el día de carga más nuevo; contra un año a secas, «al 30/09» empata y decide la carga', () => {
    assert.deepEqual(ordenados([
      recurso('viejo', 'Directores Generales de Planta Permanente 2026', '2026-02-04'),
      recurso('nuevo', 'Directores Generales de Planta Permanente 2026', '2026-11-13')
    ]), ['nuevo', 'viejo']);
    assert.deepEqual(ordenados([
      recurso('al-30-09', 'Ejecución presupuestaria 2026 - Al 30/09', '2026-10-01'),
      recurso('anual', 'Ejecución presupuestaria 2026', '2026-11-01')
    ]), ['anual', 'al-30-09']);
  });

  it('con todo igual, el orden de entrada (los gemelos del portal)', () => {
    const xlsx = recurso('xlsx', 'Paradas de transporte público 2021 - Listado', '2025-09-28');
    const csv = recurso('csv', 'Paradas de transporte público 2021 - Listado', '2025-09-28', 'CSV');
    assert.deepEqual(ordenados([xlsx, csv]), ['xlsx', 'csv']);
    assert.deepEqual(ordenados([csv, xlsx]), ['csv', 'xlsx']);
  });

  it('sin año en el nombre cuenta el de carga, y sin carga va último', () => {
    assert.deepEqual(ordenados([
      recurso('sin-nada', 'Distancias', null),
      recurso('viejo', 'Distancias 2024', '2026-11-30'),
      recurso('sin-anio', 'Distancias', '2025-09-29'),
      recurso('futuro', 'Ordenanza 2034', '2026-01-02')
    ]), ['futuro', 'sin-anio', 'viejo', 'sin-nada']);
  });
});

describe('elegirArchivo', () => {
  it('el pedido si es legible; si no, el primero de los legibles en el orden; sin legibles, null', () => {
    const recursos = [
      recurso('dg-2025', 'Directores Generales de Planta Permanente 2025', '2026-11-20'),
      recurso('dg-2026', 'Directores Generales de Planta Permanente 2026', '2026-11-13'),
      recurso('dg-pdf', 'Organigrama 2026', '2026-11-30', 'PDF')
    ];
    assert.equal(elegirArchivo(recursos, { hoy: HOY }).id, 'dg-2026');
    assert.equal(elegirArchivo(recursos, { recursoId: 'dg-2025', hoy: HOY }).id, 'dg-2025');
    assert.equal(elegirArchivo(recursos, { recursoId: 'dg-pdf', hoy: HOY }).id, 'dg-2026');
    assert.equal(elegirArchivo(recursos, { recursoId: 'otro', hoy: HOY }).id, 'dg-2026');
    assert.equal(elegirArchivo([recursos[2]], { hoy: HOY }), null);
    assert.equal(elegirArchivo(null, { hoy: HOY }), null);
    // Sin opciones no tira; sin hoy ningún año del nombre cuenta (no hay año que viene) y decide la carga
    assert.equal(elegirArchivo(recursos, null).id, 'dg-2025');
  });
});

describe('un solo orden para leer, para la lista y para el modelo', () => {
  // La regla no es transitiva: «al 30/09» va antes que «al 30/06» por el mes, y un «2026» a secas empata con los dos y decide
  // la carga. Con las cargas cruzadas hay un ciclo; el leído y el primer renglón salen del mismo sort, en cualquier orden del portal
  const CICLO = [
    recurso('ep-09', 'Ejecución presupuestaria 2026 - Al 30/09', '2026-10-01'),
    recurso('ep-anual', 'Ejecución presupuestaria 2026', '2026-11-01'),
    recurso('ep-06', 'Ejecución presupuestaria 2026 - Al 30/06', '2026-12-01')
  ];
  const permutaciones = (lista) => (lista.length <= 1 ? [lista]
    : lista.flatMap((x, i) => permutaciones([...lista.slice(0, i), ...lista.slice(i + 1)]).map((resto) => [x, ...resto])));

  it('con el ciclo, elegirArchivo lee el primero de legiblesEnOrden y el primer renglón de archivosDelDataset', () => {
    for (const entrada of permutaciones(CICLO)) {
      const orden = entrada.map((r) => r.id).join(', ');
      const primero = archivosDelDataset(entrada, { hoy: HOY })[0].id;
      assert.equal(elegirArchivo(entrada, { hoy: HOY }).id, primero, orden);
      assert.equal(legiblesEnOrden(entrada, HOY)[0].id, primero, orden);
    }
  });
});

describe('tablaDelNombre', () => {
  it('el mismo nombre sin el período es la misma tabla', () => {
    assert.equal(tablaDelNombre('Funcionarios Públicos 2024 - Listado'), tablaDelNombre('Funcionarios Públicos 2025 - Listado'));
    assert.equal(tablaDelNombre('Paradas de transporte público 2021 - Listado'),
      tablaDelNombre('Paradas de Transporte Público 2021 - Listado'));
    assert.equal(tablaDelNombre('Ejecución presupuestaria 2026 - Al 30/09'), tablaDelNombre('Ejecución presupuestaria 2025 - Al 30/06'));
    assert.equal(tablaDelNombre('Serie 2014-2025'), tablaDelNombre('Serie 2010 – 2013'));
    assert.equal(tablaDelNombre('Consumo enero 2026'), tablaDelNombre('Consumo setiembre 2025'));
  });

  it('otro nombre es otra tabla', () => {
    assert.notEqual(tablaDelNombre('Sucursales Correo Argentino 2021 - Listado'),
      tablaDelNombre('Sucursales de correo postal 2026 - Listado'));
    assert.notEqual(tablaDelNombre('Ejecución presupuestaria 2024 - Egresos'), tablaDelNombre('Ejecución presupuestaria 2024 - Ingresos'));
  });

  it('en minúsculas, sin tildes, sin signos y con los espacios juntados', () => {
    assert.equal(tablaDelNombre('Funcionarios Públicos 2024 - Listado'), 'funcionarios publicos listado');
    assert.equal(tablaDelNombre('Ejecución presupuestaria 2026 - Al 30/09'), 'ejecucion presupuestaria');
    assert.equal(tablaDelNombre('Año/Mes:  Niñez (2025)'), 'ano mes ninez');
    assert.equal(tablaDelNombre(null), '');
  });
});

describe('archivosDelDataset', () => {
  const DIRECTORES = [
    recurso('dg-2026-xlsx', 'Directores Generales de Planta Permanente 2026', '2026-11-13'),
    recurso('dg-2026-csv', 'Directores Generales de Planta Permanente 2026', '2026-11-13', 'CSV'),
    recurso('dg-2025-xlsx', 'Directores Generales de Planta Permanente 2025', '2026-02-03'),
    recurso('dg-2025-csv', 'Directores Generales de Planta Permanente 2025', '2026-02-04', 'CSV'),
    recurso('dg-pdf', 'Organigrama', '2026-11-30', 'PDF')
  ];

  it('Directores Generales: un renglón por año con sus gemelos, el leído marcado', () => {
    assert.deepEqual(archivosDelDataset(DIRECTORES, { esteId: 'dg-2026-xlsx', hoy: HOY }), [
      { id: 'dg-2026-xlsx', nombre: 'Directores Generales de Planta Permanente 2026', formatos: ['XLSX', 'CSV'], cargado: '2026-11-13',
        rotulo: '2026', este: true },
      { id: 'dg-2025-csv', nombre: 'Directores Generales de Planta Permanente 2025', formatos: ['CSV', 'XLSX'], cargado: '2026-02-04',
        rotulo: '2025', este: false }
    ]);
  });

  it('el gemelo leído es el id de su renglón; sin esteId, ninguno marcado', () => {
    const conElXlsx = archivosDelDataset(DIRECTORES, { esteId: 'dg-2025-xlsx', hoy: HOY });
    assert.deepEqual(conElXlsx.map((a) => [a.id, a.este, a.cargado]), [['dg-2026-xlsx', false, '2026-11-13'], ['dg-2025-xlsx', true, '2026-02-04']]);
    assert.deepEqual(archivosDelDataset(DIRECTORES, { esteId: null, hoy: HOY }).map((a) => a.este), [false, false]);
    assert.deepEqual(archivosDelDataset(DIRECTORES, { hoy: HOY }).map((a) => a.este), [false, false]);
    assert.deepEqual(archivosDelDataset(DIRECTORES, { esteId: 'dg-pdf', hoy: HOY }).map((a) => a.este), [false, false]);
  });

  it('con tablas distintas, el nombre sin el «- Listado» final', () => {
    const sucursales = [
      recurso('suc-2021-xlsx', 'Sucursales Correo Argentino 2021 - Listado', '2025-05-02'),
      recurso('suc-2021-csv', 'Sucursales Correo Argentino 2021 - Listado', '2025-05-02', 'CSV'),
      recurso('postal-2026', 'Sucursales de correo postal 2026 - Listado', '2026-08-10', 'CSV'),
      recurso('puntos-2026', 'Puntos de Entrega Postal 2026 - Listado', '2026-08-11')
    ];
    assert.deepEqual(archivosDelDataset(sucursales, { esteId: 'suc-2021-csv', hoy: HOY }).map((a) => [a.rotulo, a.este]), [
      ['Puntos de Entrega Postal 2026', false], ['Sucursales de correo postal 2026', false], ['Sucursales Correo Argentino 2021', true]
    ]);
  });

  it('con un solo renglón no hay nada para elegir: la lista va vacía', () => {
    const distancias = [recurso('dist-xlsx', 'Distancias', '2025-09-29'), recurso('dist-csv', 'distancias ', '2025-09-29', 'CSV')];
    assert.deepEqual(archivosDelDataset(distancias, { esteId: 'dist-xlsx', hoy: HOY }), []);
    assert.deepEqual(archivosDelDataset([], { hoy: HOY }), []);
    assert.deepEqual(archivosDelDataset(null, { hoy: HOY }), []);
    assert.deepEqual(archivosDelDataset([DIRECTORES[0], DIRECTORES[4]], { hoy: HOY }), [], 'el PDF no se lee');
  });

  it('hasta 8; el leído más allá del octavo reemplaza al octavo', () => {
    const diez = Array.from({ length: 10 }, (_, i) => recurso(`t${i + 1}`, `Tabla ${'abcdefghij'[i]} 2026`, `2026-11-${String(20 - i)}`));
    const sinMarcar = archivosDelDataset(diez, { hoy: HOY });
    assert.deepEqual(sinMarcar.map((a) => a.id), ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8']);
    const conElDecimo = archivosDelDataset(diez, { esteId: 't10', hoy: HOY });
    assert.deepEqual(conElDecimo.map((a) => a.id), ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't10']);
    assert.deepEqual(conElDecimo.filter((a) => a.este).map((a) => a.id), ['t10']);
    assert.deepEqual(archivosDelDataset(diez, { esteId: 't3', hoy: HOY, tope: 4 }).map((a) => a.id), ['t1', 't2', 't3', 't4']);
  });

  it('con una sola tabla, el período tal como lo dice el nombre', () => {
    const rotulos = (recursos) => archivosDelDataset(recursos, { hoy: HOY }).map((a) => a.rotulo);
    assert.deepEqual(rotulos([recurso('s1', 'Serie 2014-2025', '2026-01-10'), recurso('s2', 'Serie 2010-2013', '2026-01-10')]),
      ['2014-2025', '2010-2013']);
    assert.deepEqual(rotulos([
      recurso('ep-06', 'Ejecución presupuestaria 2026 - Al 30/06', '2026-07-15'),
      recurso('ep-09', 'Ejecución presupuestaria 2026 - Al 30/09', '2026-10-15')
    ]), ['2026 al 30/09', '2026 al 30/06']);
    assert.deepEqual(rotulos([recurso('ene', 'Consumo enero 2026', '2026-02-10'), recurso('feb', 'Consumo febrero 2026', '2026-03-10')]),
      ['febrero 2026', 'enero 2026']);
    assert.deepEqual(rotulos([recurso('d1', 'Distancias - Listado', '2024-05-10'), recurso('d2', 'Distancias 2026 - Listado', '2026-05-10')]),
      ['2026', 'Distancias'], 'sin año en el nombre, el nombre');
  });

  it('dos rótulos iguales no sirven para elegir: van los nombres', () => {
    const rotulos = (recursos) => archivosDelDataset(recursos, { hoy: HOY }).map((a) => a.rotulo);
    assert.deepEqual(rotulos([recurso('a', 'Directores 2026', '2026-11-13'), recurso('b', 'Directores - 2026', '2026-11-12')]),
      ['Directores 2026', 'Directores - 2026']);
  });

  it('un archivo sin nombre se nombra por su formato', () => {
    const recursos = [recurso('sin-nombre', '', '2026-03-01', 'CSV'), recurso('con-nombre', 'Padrón 2025', '2026-02-01')];
    assert.deepEqual(archivosDelDataset(recursos, { hoy: HOY }).map((a) => [a.nombre, a.rotulo]), [['CSV', 'CSV'], ['Padrón 2025', 'Padrón 2025']]);
  });
});

describe('archivoQueSeLee', () => {
  // Directores Generales de Planta Permanente (dataset 7): el 2025 se volvió a subir después de los 2026, como en el portal
  const DATASET = 7;
  const DIRECTORES = [
    recurso('dg-2025-xlsx', 'Directores Generales de Planta Permanente 2025', '2026-11-20'),
    recurso('dg-2026-xlsx', 'Directores Generales de Planta Permanente 2026', '2026-11-13'),
    recurso('dg-2026-csv', 'Directores Generales de Planta Permanente 2026', '2026-11-13', 'CSV'),
    recurso('dg-2025-csv', 'Directores Generales de Planta Permanente 2025', '2026-11-20', 'CSV'),
    recurso('dg-pdf', 'Organigrama 2026', '2026-11-30', 'PDF')
  ];
  const SIN_ANIOS = '¿Quién es el director general de Parques?';
  const leer = (cambios = {}) => archivoQueSeLee({ recursos: DIRECTORES, datasetId: DATASET, pregunta: SIN_ANIOS, hoy: HOY, ...cambios });
  const leido = (cambios) => {
    const { recurso: elegido, corregido } = leer(cambios);
    return [elegido?.id ?? null, corregido];
  };

  it('el modelo pide el 2025 y la pregunta no nombra años: el XLSX 2026, corregido', () => {
    assert.deepEqual(leido({ recursoId: 'dg-2025-xlsx' }), ['dg-2026-xlsx', true]);
    assert.deepEqual(leido({ recursoId: 'dg-2025-csv' }), ['dg-2026-xlsx', true]);
    const { recurso: elegido } = leer({ recursoId: 'dg-2025-csv' });
    assert.equal(elegido, DIRECTORES[1], 'el recurso del catálogo, no una copia');
  });

  it('la pregunta dice «en 2025»: el 2025, sin corregir; un año que no es el del archivo no lo salva', () => {
    const en2025 = '¿Quién era el director general de Parques en 2025?';
    assert.deepEqual(leido({ recursoId: 'dg-2025-xlsx', pregunta: en2025 }), ['dg-2025-xlsx', false]);
    assert.deepEqual(leido({ recursoId: 'dg-2025-csv', pregunta: en2025 }), ['dg-2025-csv', false]);
    assert.deepEqual(leido({ recursoId: 'dg-2025-xlsx', pregunta: '¿Y en 2024?' }), ['dg-2026-xlsx', true]);
    assert.deepEqual(leido({ recursoId: 'dg-2026-csv', pregunta: en2025 }), ['dg-2026-csv', false], 'nunca va a uno más viejo');
  });

  it('pide «Serie 2014-2020» y la pregunta dice «2019»: se respeta, porque está entre 2014 y 2020', () => {
    const recursos = [recurso('s-2021', 'Serie 2021-2025', '2026-01-10'), recurso('s-2014', 'Serie 2014-2020', '2026-01-10')];
    const leerSerie = (pregunta) => {
      const { recurso: elegido, corregido } = archivoQueSeLee({ recursos, recursoId: 's-2014', datasetId: 3, pregunta, hoy: HOY });
      return [elegido.id, corregido];
    };
    assert.deepEqual(leerSerie('¿Cuántos hubo en 2019?'), ['s-2014', false]);
    assert.deepEqual(leerSerie('¿Y en 2014?'), ['s-2014', false]);
    assert.deepEqual(leerSerie('¿Y en 2020?'), ['s-2014', false]);
    assert.deepEqual(leerSerie('¿Y en 2013?'), ['s-2021', true]);
    assert.deepEqual(leerSerie('¿Cuántos hubo?'), ['s-2021', true]);
  });

  it('pide un archivo de otra tabla que los más nuevos: se respeta', () => {
    const sucursales = [
      recurso('suc-2021-xlsx', 'Sucursales Correo Argentino 2021 - Listado', '2025-05-02'),
      recurso('suc-2021-csv', 'Sucursales Correo Argentino 2021 - Listado', '2025-05-02', 'CSV'),
      recurso('postal-2026', 'Sucursales de correo postal 2026 - Listado', '2026-08-10', 'CSV'),
      recurso('puntos-2026', 'Puntos de Entrega Postal 2026 - Listado', '2026-08-11')
    ];
    const { recurso: elegido, corregido } = archivoQueSeLee({
      recursos: sucursales, recursoId: 'suc-2021-xlsx', datasetId: 4, pregunta: '¿Dónde hay una sucursal?', hoy: HOY
    });
    assert.deepEqual([elegido.id, corregido], ['suc-2021-xlsx', false]);
  });

  it('con la misma tabla, el mes también cuenta; con otra tabla del mismo dataset, no', () => {
    const ejecucion = [
      recurso('ep-2024-egresos', 'Ejecución presupuestaria 2024 - Egresos', '2026-11-20'),
      recurso('ep-06', 'Ejecución presupuestaria 2026 - Al 30/06', '2026-07-15'),
      recurso('ep-09', 'Ejecución presupuestaria 2026 - Al 30/09', '2026-10-15')
    ];
    const leerEjecucion = (recursoId) => {
      const { recurso: elegido, corregido } = archivoQueSeLee({
        recursos: ejecucion, recursoId, datasetId: 5, pregunta: '¿Cuánto se gastó?', hoy: HOY
      });
      return [elegido.id, corregido];
    };
    assert.deepEqual(leerEjecucion('ep-06'), ['ep-09', true]);
    assert.deepEqual(leerEjecucion('ep-2024-egresos'), ['ep-2024-egresos', false]);
  });

  it('sin archivo pedido, el primero de ordenDeArchivos, sin corregir; un pedido que no se lee, también', () => {
    const primero = legiblesEnOrden(DIRECTORES, HOY)[0].id;
    assert.equal(primero, 'dg-2026-xlsx');
    assert.deepEqual(leido({}), [primero, false]);
    assert.deepEqual(leido({ recursoId: null }), [primero, false]);
    assert.deepEqual(leido({ recursoId: undefined }), [primero, false]);
    assert.deepEqual(leido({ recursoId: 'dg-pdf' }), [primero, false]);
    assert.deepEqual(leido({ recursoId: 'de-otro-dataset' }), [primero, false]);
  });

  it('la red del servidor: sin archivo pedido, una pregunta con un año que el primero no cubre lee el de ese año, corregido', () => {
    assert.deepEqual(leido({ pregunta: '¿Quién era el director general en 2025?' }), ['dg-2025-xlsx', true]);
    assert.deepEqual(leido({ recursoId: null, pregunta: '¿Quién era el director general de Parques en 2025?' }), ['dg-2025-xlsx', true]);
    assert.deepEqual(leido({ pregunta: '¿Quién es el director general en 2026?' }), ['dg-2026-xlsx', false], 'el primero ya lo cubre');
    assert.deepEqual(leido({ pregunta: '¿Quiénes eran en 2025 y quiénes son en 2026?' }), ['dg-2026-xlsx', false],
      'si el primero cubre alguno de los años de la pregunta, se queda');
  });

  it('la red: con usaMemoria, «¿Y en 2025?» después de leer el 2026 lee el 2025; los años de la pregunta van antes que los de la memoria', () => {
    const leyo2026 = [turno({ pregunta: '¿Quién es el director general de Parques?', recurso_id: 'dg-2026-xlsx' })];
    assert.deepEqual(leido({ pregunta: '¿Y en 2025?', usaMemoria: true, memoria: leyo2026 }), ['dg-2025-xlsx', true]);
    // La memoria dijo 2025 y leyó el 2025: «¿Y en 2026?» va al 2026, aunque el del turno cubra el año de la memoria
    const leyo2025 = [turno({ pregunta: '¿Quién era el director general de Parques en 2025?', recurso_id: 'dg-2025-xlsx' })];
    assert.deepEqual(leido({ pregunta: '¿Y en 2026?', usaMemoria: true, memoria: leyo2025 }), ['dg-2026-xlsx', true]);
    assert.deepEqual(leido({ pregunta: '¿Y el de Tránsito?', usaMemoria: true, memoria: leyo2025 }), ['dg-2025-xlsx', false]);
    // El gemelo del archivo de la memoria es el mismo archivo: cubre lo mismo y no se cambia
    const leyoElCsv = [turno({ recurso_id: 'dg-2025-csv' })];
    assert.deepEqual(leido({ pregunta: '¿Y en 2025?', usaMemoria: true, memoria: leyoElCsv }), ['dg-2025-csv', false]);
    // Sin el archivo del turno (la página de antes), el año de la pregunta más nueva de la memoria también cuenta
    const sinArchivo = [turno({ pregunta: '¿Quién era el director general de Parques en 2025?' })];
    assert.deepEqual(leido({ pregunta: '¿Y el de Tránsito?', usaMemoria: true, memoria: sinArchivo }), ['dg-2025-xlsx', true]);
    assert.deepEqual(leido({ pregunta: '¿Y el de Tránsito?', memoria: sinArchivo }), ['dg-2026-xlsx', false], 'sin usaMemoria, no');
  });

  it('la red: con el archivo del turno, solo cuentan los años de la pregunta actual; la repregunta sigue en ese archivo', () => {
    // A: el turno más nuevo de Directores preguntó por 2025 y leyó el 2026 (lo eligió la persona con «Buscar en este»)
    const eligioEl2026 = [turno({ pregunta: '¿Quién era el director en 2025?', recurso_id: 'dg-2026-xlsx' })];
    assert.deepEqual(leido({ pregunta: '¿Y el de Tránsito?', usaMemoria: true, memoria: eligioEl2026 }), ['dg-2026-xlsx', false]);
    // B: un turno más viejo de Directores leyó el 2026 y uno más nuevo, de otro dataset, dijo «en 2025»
    const otroDatasetDespues = [
      turno({ pregunta: '¿Quién es el director general de Parques?', recurso_id: 'dg-2026-xlsx' }),
      turno({ pregunta: '¿Cuántas plazas había en 2025?', dataset_id: 9, recurso_id: 'otro' })
    ];
    assert.deepEqual(leido({ pregunta: '¿Y el de Tránsito?', usaMemoria: true, memoria: otroDatasetDespues }), ['dg-2026-xlsx', false]);
    // Si la pregunta actual nombra el año, la red sí lo cambia
    assert.deepEqual(leido({ pregunta: '¿Y en 2025?', usaMemoria: true, memoria: eligioEl2026 }), ['dg-2025-xlsx', true]);
    assert.deepEqual(leido({ pregunta: '¿Y en 2025?', usaMemoria: true, memoria: otroDatasetDespues }), ['dg-2025-xlsx', true]);
  });

  it('la red: un año que ningún archivo de la tabla cubre deja el de siempre; otra tabla con ese año no cuenta', () => {
    assert.deepEqual(leido({ pregunta: '¿Quién era el director general en 1990?' }), ['dg-2026-xlsx', false]);
    const conOtraTabla = [...DIRECTORES, recurso('sub-2024', 'Subdirectores de Planta Permanente 2024', '2026-11-20')];
    assert.deepEqual(leido({ recursos: conOtraTabla, pregunta: '¿Quién era el director general en 2024?' }), ['dg-2026-xlsx', false]);
    // Con el archivo de la memoria de otra tabla, la red busca en esa tabla
    const subdirectores = [...conOtraTabla, recurso('sub-2026', 'Subdirectores de Planta Permanente 2026', '2026-11-25')];
    assert.deepEqual(leido({
      recursos: subdirectores, pregunta: '¿Y en 2024?', usaMemoria: true, memoria: [turno({ recurso_id: 'sub-2026' })]
    }), ['sub-2024', true]);
  });

  it('pedido por la persona («Buscar en este»): ese, aunque sea viejo; si no se lee o no está, ninguno', () => {
    assert.deepEqual(leido({ recursoId: 'dg-2025-xlsx', deLaPersona: true }), ['dg-2025-xlsx', false]);
    assert.deepEqual(leido({
      recursoId: 'dg-2025-csv', deLaPersona: true, usaMemoria: true, memoria: [turno({ recurso_id: 'dg-2026-xlsx' })]
    }), ['dg-2025-csv', false]);
    assert.deepEqual(leido({ recursoId: 'dg-2025-xlsx', deLaPersona: true, pregunta: '¿Y en 2026?' }), ['dg-2025-xlsx', false],
      'ni la red con el año de la pregunta');
    assert.deepEqual(leido({ recursoId: 'dg-pdf', deLaPersona: true }), [null, false]);
    assert.deepEqual(leido({ recursoId: 'no-existe', deLaPersona: true }), [null, false]);
    assert.deepEqual(leido({ recursoId: null, deLaPersona: true }), [null, false]);
  });

  it('con usaMemoria y sin pedido, el archivo del turno más nuevo con ese dataset', () => {
    assert.deepEqual(leido({ usaMemoria: true, memoria: [turno({ recurso_id: 'dg-2025-xlsx' })] }), ['dg-2025-xlsx', false]);
    assert.deepEqual(leido({
      usaMemoria: true, memoria: [turno({ recurso_id: 'dg-2025-xlsx' }), turno({ dataset_id: 9, recurso_id: 'otro' })]
    }), ['dg-2025-xlsx', false], 'un turno de otro dataset no cuenta');
    assert.deepEqual(leido({
      usaMemoria: true, memoria: [turno({ recurso_id: 'dg-2025-xlsx' }), turno({ recurso_id: 'dg-2026-csv' })]
    }), ['dg-2026-csv', false], 'el más nuevo, al final');
    assert.deepEqual(leido({
      usaMemoria: true, memoria: [turno({ recurso_id: 'dg-2025-xlsx' }), turno({ recurso_id: null })]
    }), ['dg-2026-xlsx', false], 'solo cuenta el turno más nuevo con ese dataset');
    assert.deepEqual(leido({ usaMemoria: true, memoria: [turno()] }), ['dg-2026-xlsx', false], 'un turno sin recurso_id (la página de antes)');
  });

  it('con usaMemoria, el archivo del turno pedido de nuevo no se corrige; si el modelo pide otro, va ese', () => {
    const memoria = [turno({ recurso_id: 'dg-2025-xlsx' })];
    assert.deepEqual(leido({ recursoId: 'dg-2025-xlsx', usaMemoria: true, memoria }), ['dg-2025-xlsx', false]);
    assert.deepEqual(leido({ recursoId: 'dg-2026-csv', usaMemoria: true, memoria }), ['dg-2026-csv', false]);
  });

  it('con usaMemoria, el gemelo del archivo del turno es el mismo archivo: el CSV 2025 del XLSX 2025 leído no se corrige', () => {
    const memoria = [turno({ recurso_id: 'dg-2025-xlsx' })];
    assert.deepEqual(leido({ recursoId: 'dg-2025-csv', usaMemoria: true, memoria }), ['dg-2025-csv', false]);
    assert.deepEqual(leido({ recursoId: 'dg-2025-csv', usaMemoria: false, memoria }), ['dg-2026-xlsx', true], 'sin usaMemoria, no');
    // Otra tabla con el mismo año no es un gemelo
    const conOtraTabla = [...DIRECTORES, recurso('sub-2025', 'Subdirectores de Planta Permanente 2025', '2026-11-20')];
    const { recurso: elegido, corregido } = archivoQueSeLee({
      recursos: conOtraTabla, recursoId: 'dg-2025-csv', datasetId: DATASET, pregunta: SIN_ANIOS, hoy: HOY, usaMemoria: true,
      memoria: [turno({ recurso_id: 'sub-2025' })]
    });
    assert.deepEqual([elegido.id, corregido], ['dg-2026-xlsx', true]);
  });

  it('con usaMemoria, pide el 2025 y la pregunta más nueva de la memoria decía «2025»: el 2025', () => {
    const memoria = [turno({ pregunta: '¿Quién era el director general de Parques en 2025?' })];
    assert.deepEqual(leido({ recursoId: 'dg-2025-xlsx', usaMemoria: true, memoria }), ['dg-2025-xlsx', false]);
  });

  it('solo cuentan los años de la pregunta más nueva de la memoria, no los de su respuesta ni los de una anterior', () => {
    const memoria = [turno({ pregunta: '¿Y en 2025?' }), turno({ respuesta: 'Figura en el archivo de 2025.' })];
    assert.deepEqual(leido({ recursoId: 'dg-2025-xlsx', usaMemoria: true, memoria }), ['dg-2026-xlsx', true]);
  });

  it('sin usaMemoria, la memoria no cuenta: ni su año ni su archivo', () => {
    const conAnio = [turno({ pregunta: '¿Quién era el director general de Parques en 2025?' })];
    assert.deepEqual(leido({ recursoId: 'dg-2025-xlsx', usaMemoria: false, memoria: conAnio }), ['dg-2026-xlsx', true]);
    const conArchivo = [turno({ recurso_id: 'dg-2025-xlsx' })];
    assert.deepEqual(leido({ recursoId: 'dg-2025-xlsx', memoria: conArchivo }), ['dg-2026-xlsx', true]);
    assert.deepEqual(leido({ memoria: conArchivo }), ['dg-2026-xlsx', false]);
  });

  it('un recurso_id de la memoria que no es legible de ese dataset se ignora', () => {
    for (const recursoDelTurno of ['dg-pdf', 'de-otro-dataset']) {
      const memoria = [turno({ recurso_id: recursoDelTurno })];
      assert.deepEqual(leido({ usaMemoria: true, memoria }), ['dg-2026-xlsx', false], recursoDelTurno);
      assert.deepEqual(leido({ recursoId: 'dg-2025-xlsx', usaMemoria: true, memoria }), ['dg-2026-xlsx', true], recursoDelTurno);
    }
    const deOtroDataset = [turno({ dataset_id: 9, recurso_id: 'dg-2025-xlsx' })];
    assert.deepEqual(leido({ usaMemoria: true, memoria: deOtroDataset }), ['dg-2026-xlsx', false]);
    const sinDataset = [turno({ dataset_id: null, recurso_id: 'dg-2025-xlsx' })];
    assert.deepEqual(leido({ usaMemoria: true, memoria: sinDataset, datasetId: null }), ['dg-2026-xlsx', false], 'null no es un dataset');
  });

  it('un archivo sin año en el nombre vale su año de carga: «Distancias» (2025) pasa a «Distancias 2026»', () => {
    const recursos = [recurso('dist', 'Distancias', '2025-09-29'), recurso('dist-2026', 'Distancias 2026', '2026-05-10')];
    const leerDistancias = (pregunta) => {
      const { recurso: elegido, corregido } = archivoQueSeLee({ recursos, recursoId: 'dist', datasetId: 6, pregunta, hoy: HOY });
      return [elegido.id, corregido];
    };
    assert.deepEqual(leerDistancias('¿Cuántos kilómetros hay?'), ['dist-2026', true]);
    assert.deepEqual(leerDistancias('¿Cuántos kilómetros había en 2025?'), ['dist', false]);
  });

  it('sin legibles, ninguno; sin opciones no tira', () => {
    const soloPdf = [DIRECTORES[4]];
    assert.deepEqual(leer({ recursos: soloPdf, recursoId: 'dg-pdf' }), { recurso: null, corregido: false });
    assert.deepEqual(leer({ recursos: soloPdf, recursoId: 'dg-pdf', deLaPersona: true }), { recurso: null, corregido: false });
    assert.deepEqual(leer({ recursos: [] }), { recurso: null, corregido: false });
    assert.deepEqual(leer({ recursos: null }), { recurso: null, corregido: false });
    assert.deepEqual(archivoQueSeLee(), { recurso: null, corregido: false });
    assert.deepEqual(archivoQueSeLee(null), { recurso: null, corregido: false });
  });
});

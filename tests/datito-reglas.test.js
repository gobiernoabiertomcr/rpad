// Datito en Datasets, entrega 1 (spec 2026-11-30-datito-en-datasets, secciones 1, 2.2, 2.4, 4, 5 y 6): las reglas puras del
// pedido, la configuración, la disponibilidad, los datos personales, las ventanas de los cupos, los hashes, la marca de
// «¿Te sirvió?», el gasto estimado y los textos fijos. Puro: sin base ni Date local, `ahora` llega como texto de Argentina.
// Los números de documento, de teléfono y los correos son inventados.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  ESTADOS, ESTADOS_DE_CUENTAS, LIMITES_POR_DEFECTO, RANGOS, TOPES_DEL_PEDIDO, MENSAJES_DEL_PEDIDO, MENSAJES_DE_LA_CONFIG,
  validarPedido, validarCambioDeConfig, disponible, cuentasDisponibles, taparDatosPersonales,
  ventanaDeHora, ventanaDeDia, vueltaA, hashDe, firmarRespuesta, verificarRespuesta,
  PRECIOS_POR_MILLON, gastoEstimado, TEXTOS, textoDe
} from '../services/datitoReglas.js';

const PERSONA = '0123456789abcdef0123456789abcdef';
const textoExacto = 'Escribí una pregunta de hasta 300 caracteres.';
const MENSAJE_MEMORIA = 'La conversación anterior no tiene un formato válido.';
const MENSAJE_DATASET = 'El dataset no es válido.';
const MENSAJE_PERSONA = 'Falta el identificador del navegador.';
const MENSAJE_ESTADO = 'El estado tiene que ser Apagado, Piloto o Público.';
const MENSAJE_CUENTAS = 'Las cuentas tienen que ser Apagadas, Piloto o Públicas.';

const pedido = (cambios = {}) => ({ pregunta: '¿Quién es el director general de Parques?', persona: PERSONA, ...cambios });
const turno = (cambios = {}) => ({ pregunta: '¿Y el de Tránsito?', respuesta: 'Figura en el archivo de 2026.', dataset_id: 7, ...cambios });

describe('constantes', () => {
  it('los estados, los límites por defecto, sus rangos y los topes del pedido', () => {
    assert.deepEqual(ESTADOS, ['apagado', 'piloto', 'publico']);
    assert.deepEqual(ESTADOS_DE_CUENTAS, ['apagadas', 'piloto', 'publicas']);
    assert.deepEqual(LIMITES_POR_DEFECTO, { persona_hora: 10, conexion_hora: 60, sitio_dia: 500 });
    assert.deepEqual(RANGOS, { persona_hora: [1, 100], conexion_hora: [1, 1000], sitio_dia: [1, 10000] });
    assert.deepEqual(TOPES_DEL_PEDIDO, { pregunta: 300, respuesta: 700, memoria: 3 });
    assert.deepEqual(PRECIOS_POR_MILLON, { entrada: 0.10, salida: 0.50, cache_escritura: 0.125, cache_lectura: 0.01 });
  });

  it('los mensajes fijos del 400', () => {
    assert.deepEqual(MENSAJES_DEL_PEDIDO, {
      pregunta: textoExacto, memoria: MENSAJE_MEMORIA, dataset_id: MENSAJE_DATASET, persona: MENSAJE_PERSONA
    });
    assert.deepEqual(MENSAJES_DE_LA_CONFIG, {
      estado: MENSAJE_ESTADO,
      cuentas: MENSAJE_CUENTAS,
      limites: 'Los límites no tienen un formato válido.',
      persona_hora: 'El límite tiene que ser un número entero entre 1 y 100.',
      conexion_hora: 'El límite tiene que ser un número entero entre 1 y 1.000.',
      sitio_dia: 'El límite tiene que ser un número entero entre 1 y 10.000.'
    });
  });

  it('nada se puede cambiar desde afuera', () => {
    for (const constante of [ESTADOS, ESTADOS_DE_CUENTAS, LIMITES_POR_DEFECTO, RANGOS, RANGOS.persona_hora, TOPES_DEL_PEDIDO,
      PRECIOS_POR_MILLON, TEXTOS, MENSAJES_DEL_PEDIDO, MENSAJES_DE_LA_CONFIG]) {
      assert.ok(Object.isFrozen(constante));
    }
  });
});

describe('validarPedido', () => {
  it('un pedido mínimo: la pregunta recortada, sin memoria ni alcance', () => {
    assert.deepEqual(validarPedido(pedido({ pregunta: '  ¿Cuántas líneas de colectivo hay?\n' })), {
      ok: true, pedido: { pregunta: '¿Cuántas líneas de colectivo hay?', memoria: [], datasetId: null, persona: PERSONA }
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
          { pregunta: '¿Hay hoteles?', respuesta: 'Sí, en el de hotelería.', dataset_id: 3 },
          { pregunta: '¿Y el de Tránsito?', respuesta: 'Figura en el archivo de 2026.', dataset_id: null }
        ],
        datasetId: 52,
        persona: PERSONA
      }
    });
  });

  it('cada turno sale solo con sus tres claves; un turno sin dataset_id es null (JSON.stringify saca un undefined)', () => {
    const { pedido: valido } = validarPedido(pedido({ memoria: [{ pregunta: 'a', respuesta: 'b', otra: 'x' }] }));
    assert.deepEqual(valido.memoria, [{ pregunta: 'a', respuesta: 'b', dataset_id: null }]);
  });

  it('memoria y dataset_id null son lo mismo que no mandarlos', () => {
    assert.deepEqual(validarPedido(pedido({ memoria: null, dataset_id: null })).pedido,
      { pregunta: '¿Quién es el director general de Parques?', memoria: [], datasetId: null, persona: PERSONA });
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

  it('con varios campos mal, el primero en el orden pregunta, memoria, dataset_id y persona', () => {
    assert.equal(validarPedido({ pregunta: '', memoria: 'x', dataset_id: 0, persona: 'x' }).campo, 'pregunta');
    assert.equal(validarPedido({ pregunta: 'hola', memoria: 'x', dataset_id: 0, persona: 'x' }).campo, 'memoria');
    assert.equal(validarPedido({ pregunta: 'hola', dataset_id: 0, persona: 'x' }).campo, 'dataset_id');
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

  it('primero el estado, después las cuentas y después los límites en su orden', () => {
    assert.equal(validarCambioDeConfig({ estado: 'x', limites: { persona_hora: 0 } }).campo, 'estado');
    assert.equal(validarCambioDeConfig({ estado: 'x', cuentas: 'x' }).campo, 'estado');
    assert.equal(validarCambioDeConfig({ cuentas: 'x', limites: { persona_hora: 0 } }).campo, 'cuentas');
    assert.equal(validarCambioDeConfig({ limites: { sitio_dia: 0, persona_hora: 0 } }).campo, 'persona_hora');
  });

  it('las cuentas, de las tres posibles (spec 2026-12-01, 3.1), solas o con lo demás', () => {
    for (const cuentas of ESTADOS_DE_CUENTAS) {
      assert.deepEqual(validarCambioDeConfig({ cuentas }), { ok: true, cambios: { cuentas } });
    }
    assert.deepEqual(validarCambioDeConfig({ estado: 'piloto', cuentas: 'publicas', limites: { sitio_dia: 42 } }),
      { ok: true, cambios: { estado: 'piloto', cuentas: 'publicas', limites: { sitio_dia: 42 } } });
  });

  it('una pestaña vieja que no manda las cuentas no las toca', () => {
    assert.deepEqual(validarCambioDeConfig({ estado: 'publico', limites: { persona_hora: 20 } }),
      { ok: true, cambios: { estado: 'publico', limites: { persona_hora: 20 } } });
    assert.equal(Object.hasOwn(validarCambioDeConfig({ estado: 'publico' }).cambios, 'cuentas'), false);
    // Heredada de un prototipo, tampoco
    assert.deepEqual(validarCambioDeConfig(Object.create({ cuentas: 'publicas' })), { ok: true, cambios: {} });
  });

  it('unas cuentas desconocidas, de otro tipo o null', () => {
    for (const cuentas of ['prendidas', 'publico', 'apagado', 'Publicas', 'públicas', ' piloto', '', null, 1, true, ['piloto']]) {
      assert.deepEqual(validarCambioDeConfig({ cuentas }), { ok: false, campo: 'cuentas', mensaje: MENSAJE_CUENTAS }, String(cuentas));
    }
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

describe('cuentasDisponibles (spec 2026-12-01, 3.1)', () => {
  it('sin la clave o con Datito apagado, para nadie', () => {
    for (const cuentas of ESTADOS_DE_CUENTAS) {
      for (const esAdmin of [true, false]) {
        for (const estado of ESTADOS) assert.equal(cuentasDisponibles({ estado, cuentas, hayClave: false, esAdmin }), false);
        assert.equal(cuentasDisponibles({ estado: 'apagado', cuentas, hayClave: true, esAdmin }), false);
      }
    }
  });

  it('Datito público: las cuentas públicas, para todos; en piloto, solo administración; apagadas, para nadie', () => {
    const publico = (cuentas, esAdmin) => cuentasDisponibles({ estado: 'publico', cuentas, hayClave: true, esAdmin });
    assert.equal(publico('publicas', false), true);
    assert.equal(publico('publicas', true), true);
    assert.equal(publico('piloto', false), false);
    assert.equal(publico('piloto', true), true);
    assert.equal(publico('apagadas', false), false);
    assert.equal(publico('apagadas', true), false);
  });

  it('Datito en piloto: las cuentas públicas valen como piloto (Datito ya es solo para administración)', () => {
    const piloto = (cuentas, esAdmin) => cuentasDisponibles({ estado: 'piloto', cuentas, hayClave: true, esAdmin });
    assert.equal(piloto('publicas', false), false);
    assert.equal(piloto('publicas', true), true);
    assert.equal(piloto('piloto', false), false);
    assert.equal(piloto('piloto', true), true);
    assert.equal(piloto('apagadas', true), false);
  });

  it('cada combinación: solo con Datito disponible para quien mira y las cuentas en publicas, o en piloto con administración', () => {
    for (const estado of [...ESTADOS, 'encendido']) {
      for (const cuentas of [...ESTADOS_DE_CUENTAS, 'prendidas']) {
        for (const hayClave of [true, false]) {
          for (const esAdmin of [true, false]) {
            const esperado = disponible({ estado, hayClave, esAdmin })
              && (cuentas === 'publicas' || (cuentas === 'piloto' && esAdmin));
            assert.equal(cuentasDisponibles({ estado, cuentas, hayClave, esAdmin }), esperado,
              JSON.stringify({ estado, cuentas, hayClave, esAdmin }));
          }
        }
      }
    }
  });

  it('solo el true literal cuenta, y unas cuentas desconocidas son apagadas', () => {
    assert.equal(cuentasDisponibles({ estado: 'publico', cuentas: 'piloto', hayClave: true, esAdmin: 1 }), false);
    assert.equal(cuentasDisponibles({ estado: 'publico', cuentas: 'publicas', hayClave: 'sí', esAdmin: true }), false);
    for (const cuentas of ['prendidas', 'publico', 'Publicas', '', null, undefined, true]) {
      assert.equal(cuentasDisponibles({ estado: 'publico', cuentas, hayClave: true, esAdmin: true }), false, String(cuentas));
    }
    assert.equal(cuentasDisponibles({}), false);
    assert.equal(cuentasDisponibles(), false);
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
  // La carga lleva solo la hora y el dataset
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
    assert.deepEqual(Object.keys(resultado).sort(), ['clave', 'datasetId', 'ok']);
    assert.equal(resultado.ok, true);
    assert.equal(resultado.datasetId, 52);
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

  it('la marca lleva solo la hora, el dataset y la firma: ni la pregunta ni un hash de ella (Ruling 45)', () => {
    const pregunta = 'mi dni es 30123456';
    const conDatos = firmarRespuesta({ ahora: '2026-11-30 10:00:00', datasetId: 52, pregunta }, 's');
    assert.ok(!conDatos.includes('30123456'));
    assert.ok(!Buffer.from(conDatos.split('.')[0], 'base64url').toString('utf8').includes('dni'));
    assert.deepEqual(cargaDe(conDatos), { h: '2026-11-30 10:00:00', d: 52 });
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
    const formasMalas = [{ h: '2026-11-30 10:00:00', d: 0 }, { h: '2026-11-30 10:00:00', d: '52' }, { h: 'ayer', d: 52 },
      { h: '2026-11-30 10:00:00' }, { d: 52 }, { h: '2026-11-30 10:00:00', d: 52, p: '0'.repeat(64) }, [1, 2, 3], 'texto', null, 5];
    for (const forma of formasMalas) assert.deepEqual(verificar({ marca: firmarCarga(forma) }), { ok: false }, JSON.stringify(forma));
    const noJson = Buffer.from('{no es json').toString('base64url');
    assert.deepEqual(verificar({ marca: `${noJson}.${firmaDe(noJson, 'x')}` }), { ok: false });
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
    assert.equal(textoDe('cuenta'), 'Todavía no hago cuentas: eso llega pronto. Te muestro el dataset y su archivo para que la hagas.');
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

  // Los textos fijos de las cuentas (spec 2026-12-01-datito-fichas-y-cuentas, sección 1; Ruling 12 de su ledger)
  it('los textos de las cuentas, tal cual la spec', () => {
    assert.equal(textoDe('sin_ficha'),
      'Todavía no puedo hacer cuentas con este archivo: falta revisarlo. Te muestro el dataset y su archivo.');
    assert.equal(textoDe('ninguna_fila'), 'No encontré filas que cumplan eso en este archivo.');
    assert.equal(textoDe('archivo_grande'),
      'Este archivo es más grande de lo que puedo sumar entero. Te muestro el dataset y su archivo.');
    assert.equal(textoDe('falta_filtro', { columna: 'cargo', valores: ['Concejal', 'Intendente', 'Diputado'] }),
      'Para esa cuenta necesito saber cargo. Puede ser: Concejal, Intendente o Diputado.');
    assert.equal(textoDe('falta_filtro', { columna: 'cargo', valores: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] }),
      'Para esa cuenta necesito saber cargo. Puede ser: A, B, C, D, E, entre otros.');
  });

  it('las veintiuna claves, ni una más', () => {
    assert.deepEqual(Object.keys(TEXTOS).sort(), ['archivo_grande', 'archivo_no_legible', 'cuenta', 'cupo_conexion', 'cupo_persona',
      'cupo_sitio', 'falta_filtro', 'fuera_de_tema', 'ninguna_fila', 'no_disponible', 'no_esta', 'no_esta_alcance', 'parecidos',
      'parecidos_en_el_portal', 'publicar', 'quedan', 'respaldo', 'sin_archivo', 'sin_contexto', 'sin_ficha', 'soltar']);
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
    const datos = { nombre: 'archivo.csv', limite: 10, hora: '16:00', n: 2, columna: 'cargo', valores: ['Concejal', 'Intendente'] };
    for (const clave of Object.keys(TEXTOS)) {
      const texto = textoDe(clave, datos);
      assert.doesNotMatch(texto, /tardanza|demora|atraso|sin respuesta|sin entregar|no mandó|\bde el\b|\ba el\b/i, clave);
    }
  });
});

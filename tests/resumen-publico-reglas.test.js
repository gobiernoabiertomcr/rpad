// El resumen público (spec 2026-12-06-resumen-publico): las reglas puras de GET /api/resumen-publico. Sin base: hoy y las filas
// van por parámetro. Las fechas son de diciembre de 2026 (el 06/12/2026 es domingo) y los datos, inventados.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  VERSION_DEL_RESUMEN, TOPE_DE_NOVEDADES, TEXTOS_DE_NOVEDAD,
  estadoDelResumen, loQueFalta, feriadosDelResumen, tipoDeNovedad, novedadesDelResumen, marcaDe, resumenPublico,
  mesesDeLaAgenda, agendaDelResumen, TOPE_DE_EVENTOS, MESES_DE_LA_AGENDA, FECHAS_DEL_DATO_EN_LA_AGENDA
} from '../services/resumenPublicoReglas.js';
import { itemsDeFeriados } from '../services/miEspacioEventosReglas.js';
import { estadoDelDataset, tasaDeActualizacion } from '../services/fechasDatasetReglas.js';
import { NOMBRES_DE_LOS_FIJOS, proximoFeriadoEnSemana } from '../services/feriadosReglas.js';
import { proximoFeriadoDe } from '../services/miEspacioResumen.js';
import { sumarDias } from '../services/notasDigitalesCalendario.js';

const HOY = '2026-12-06';

const dataset = (proxima, meses = 12, gestion = 'externa') => ({ proxima, meses, tipo_gestion: gestion });
// Un evento Laboral como lo lee services/resumenPublicoDatos.js, y una fecha del dato de la quincena como la da
// datoQuincenaEnMiEspacio. Todo inventado
const evento = (id, fecha, extra = {}) => ({ id, fecha, desde: '10:00', hasta: '11:30', titulo: `Evento de prueba ${id}`, ...extra });
const fechaDelDato = (fecha, extra = {}) => ({
  fecha, hora: '08:05', texto: 'Dato de la quincena', nombre: 'Sale el dato de la quincena',
  titulo: 'Sale el dato de la quincena, a las 08:05. Edición de prueba.', detalle: 'Edición de prueba.', ...extra
});
const feriado = (id, fecha, nombre, extra = {}) => ({
  id, fecha, nombre, tipo: 'provincial', trasladado_de: null, se_repite: 0, hasta_anio: null, activo: 1, no_rige: [], ...extra
});

describe('estadoDelResumen: los totales (spec, 4.4)', () => {
  const SET = [
    dataset('2027-03-31'), dataset('2027-06-30', 6, 'interna'),         // actualizados
    dataset('2026-12-31'), dataset('2027-01-31'), dataset('2027-01-31', 3, 'interna'), // próximos
    dataset('2026-11-30', 1, 'interna'), dataset('2026-09-30'),          // atrasado y sin respuesta
    dataset(null, 1),                                                   // sin fecha
    dataset(null, null), dataset('2027-01-31', null)                    // eventuales (la próxima no cuenta)
  ];
  const { estado } = estadoDelResumen(SET, HOY);

  it('cuenta cada estado, con los dos vencidos juntos, y los cinco suman el total', () => {
    assert.deepEqual(estado, { tasa: 63, vencidos: 2, proximos: 3, actualizados: 2, eventuales: 2, sin_fecha: 1, total: 10 });
    assert.equal(estado.vencidos + estado.proximos + estado.actualizados + estado.eventuales + estado.sin_fecha, estado.total);
  });

  it('la tasa es tasaDeActualizacion: al día sobre el total sin los eventuales', () => {
    assert.equal(estado.tasa, tasaDeActualizacion({ alDia: 5, total: 10, eventuales: 2 }));
  });

  it('cada fila da el estado de estadoDelDataset', () => {
    for (const fila of SET) {
      const solo = estadoDelResumen([fila], HOY).estado;
      const { estado: esperado } = estadoDelDataset({ proxima: fila.proxima, meses: fila.meses, tipoGestion: fila.tipo_gestion, hoy: HOY });
      const campo = { actualizado: 'actualizados', proximo: 'proximos', atrasado: 'vencidos', 'sin-respuesta': 'vencidos',
        'sin-fecha': 'sin_fecha', eventual: 'eventuales' }[esperado];
      assert.equal(solo[campo], 1, `${fila.proxima} ${fila.meses} ${fila.tipo_gestion}`);
    }
  });

  it('sin datasets con vencimiento la tasa es 0, y con una lista que no es una lista no cuenta nada', () => {
    assert.equal(estadoDelResumen([dataset(null, null)], HOY).estado.tasa, 0);
    const vacio = estadoDelResumen(null, HOY);
    assert.deepEqual(vacio.estado, { tasa: 0, vencidos: 0, proximos: 0, actualizados: 0, eventuales: 0, sin_fecha: 0, total: 0 });
    assert.deepEqual(vacio.vencimientos, {
      proximos: [], vencidos: { cantidad: 0, mas_reciente: null, dias: null }, vencen_en_7_dias: 0, vencieron_en_7_dias: 0
    });
  });
});

describe('estadoDelResumen: los vencimientos (spec, 4.5)', () => {
  it('agrupa los próximos por fecha, de la más cercana a la más lejana, con los días y la cantidad', () => {
    const { vencimientos } = estadoDelResumen(
      [dataset('2027-01-31'), dataset('2026-12-31'), dataset('2027-01-31', 3, 'interna'), dataset('2027-03-31')], HOY
    );
    assert.deepEqual(vencimientos.proximos, [
      { fecha: '2026-12-31', dias: 25, cantidad: 1 },
      { fecha: '2027-01-31', dias: 56, cantidad: 2 }
    ]);
  });

  it('el día 60 todavía es próximo y el 61 ya no', () => {
    const { estado, vencimientos } = estadoDelResumen([dataset('2027-02-04'), dataset('2027-02-05')], HOY);
    assert.equal(estado.proximos, 1);
    assert.equal(estado.actualizados, 1);
    assert.deepEqual(vencimientos.proximos, [{ fecha: '2027-02-04', dias: 60, cantidad: 1 }]);
  });

  it('de los vencidos da la cantidad, el vencimiento más reciente y hace cuántos días fue', () => {
    const { vencimientos } = estadoDelResumen(
      [dataset('2025-03-31'), dataset('2026-08-31'), dataset('2026-02-28', 12, 'interna')], HOY
    );
    assert.deepEqual(vencimientos.vencidos, { cantidad: 3, mas_reciente: '2026-08-31', dias: 97 });
  });

  it('vencen_en_7_dias cuenta de hoy al día 7, y vencieron_en_7_dias, de ayer a hace 7 días', () => {
    const { estado, vencimientos } = estadoDelResumen([
      dataset('2026-12-06'), dataset('2026-12-13'), dataset('2026-12-14'), // hoy, el día 7 y el día 8
      dataset('2026-12-05'), dataset('2026-11-29', 1, 'interna'), dataset('2026-11-28') // ayer, hace 7 y hace 8
    ], HOY);
    assert.equal(estado.proximos, 3);
    assert.equal(estado.vencidos, 3);
    assert.equal(vencimientos.vencen_en_7_dias, 2);
    assert.equal(vencimientos.vencieron_en_7_dias, 2);
    assert.equal(vencimientos.proximos[0].dias, 0);
    assert.deepEqual(vencimientos.vencidos, { cantidad: 3, mas_reciente: '2026-12-05', dias: 1 });
  });
});

describe('loQueFalta: el singular y el plural (spec, 4.3)', () => {
  it('con 1 día va en singular', () => {
    assert.deepEqual(loQueFalta(1), { texto: 'Falta 1 día', antes: 'Falta', despues: 'día' });
  });

  it('con más de uno va en plural', () => {
    assert.deepEqual(loQueFalta(2), { texto: 'Faltan 2 días', antes: 'Faltan', despues: 'días' });
    assert.deepEqual(loQueFalta(16), { texto: 'Faltan 16 días', antes: 'Faltan', despues: 'días' });
  });

  it('el texto es antes, el número y después', () => {
    for (const dias of [1, 2, 30, 365]) {
      const { texto, antes, despues } = loQueFalta(dias);
      assert.equal(texto, `${antes} ${dias} ${despues}`);
    }
  });
});

describe('feriadosDelResumen (spec, 4.2 y 4.3)', () => {
  // Un lunes puente, un domingo y uno que se repite pero en 2026 no rige (sería el jueves 10/12)
  const FILAS = [
    feriado(1, '2026-12-07', 'Puente de prueba', { tipo: 'no_laborable' }),
    feriado(2, '2026-12-13', 'Domingo de prueba'),
    feriado(3, '2025-12-10', 'El que no rige', { se_repite: 1, no_rige: [2026] })
  ];

  it('un domingo: no es hábil, no es feriado y el próximo es el lunes, a 1 día', () => {
    assert.deepEqual(feriadosDelResumen(FILAS, HOY), {
      hoy: { fecha: '2026-12-06', dia_semana: 'domingo', es_dia_habil: false, feriado: null },
      feriados: {
        disponible: true,
        proximo: {
          fecha: '2026-12-07', dia_semana: 'lunes', nombre: 'Puente de prueba', tipo: 'no_laborable',
          dias: 1, texto: 'Falta 1 día', antes: 'Falta', despues: 'día'
        }
      }
    });
  });

  it('el día del feriado: no es hábil, dice su nombre y el próximo es el siguiente, no el de hoy', () => {
    const { hoy, feriados } = feriadosDelResumen(FILAS, '2026-12-07');
    assert.deepEqual(hoy, { fecha: '2026-12-07', dia_semana: 'lunes', es_dia_habil: false, feriado: 'Puente de prueba' });
    assert.equal(feriados.proximo.fecha, '2026-12-08');
    assert.equal(feriados.proximo.tipo, 'fijo');
    assert.equal(feriados.proximo.nombre, NOMBRES_DE_LOS_FIJOS['12-08']);
    assert.equal(feriados.proximo.dias, 1);
  });

  it('el próximo salta el que cae domingo y el que este año no rige', () => {
    const { hoy, feriados } = feriadosDelResumen(FILAS, '2026-12-09');
    assert.equal(hoy.es_dia_habil, true);
    assert.equal(hoy.feriado, null);
    assert.equal(feriados.proximo.fecha, '2026-12-25');
    assert.equal(feriados.proximo.dia_semana, 'viernes');
    assert.equal(feriados.proximo.dias, 16);
    assert.equal(feriados.proximo.texto, 'Faltan 16 días');
  });

  it('el que no rige no saca el día hábil ni es el feriado de hoy', () => {
    const { hoy } = feriadosDelResumen(FILAS, '2026-12-10');
    assert.equal(hoy.es_dia_habil, true);
    assert.equal(hoy.feriado, null);
  });

  it('un feriado de domingo sí es el feriado de hoy', () => {
    const { hoy } = feriadosDelResumen(FILAS, '2026-12-13');
    assert.deepEqual(hoy, { fecha: '2026-12-13', dia_semana: 'domingo', es_dia_habil: false, feriado: 'Domingo de prueba' });
  });

  it('a fin de año el próximo es del año siguiente', () => {
    const { feriados } = feriadosDelResumen(FILAS, '2026-12-26');
    assert.equal(feriados.proximo.fecha, '2027-01-01');
    assert.equal(feriados.proximo.dia_semana, 'viernes');
    assert.equal(feriados.proximo.dias, 6);
  });

  it('con dos el mismo día, el nombre es el del fijo', () => {
    const { hoy } = feriadosDelResumen([feriado(9, '2026-12-08', 'Otro del mismo día')], '2026-12-08');
    assert.equal(hoy.feriado, NOMBRES_DE_LOS_FIJOS['12-08']);
  });

  it('con la tabla vacía valen los 9 fijos, y está disponible', () => {
    const { hoy, feriados } = feriadosDelResumen([], '2026-12-07');
    assert.equal(hoy.es_dia_habil, true);
    assert.equal(feriados.disponible, true);
    assert.equal(feriados.proximo.fecha, '2026-12-08');
  });

  it('si no hay ninguno ni este año ni el siguiente, el próximo es null y la tabla sigue disponible', () => {
    // El 9999 no tiene año siguiente: después del 25/12 no queda ningún feriado
    const { hoy, feriados } = feriadosDelResumen([], '9999-12-27');
    assert.deepEqual(feriados, { disponible: true, proximo: null });
    assert.equal(hoy.es_dia_habil, true);
  });

  it('el próximo es el de proximoFeriadoEnSemana, el mismo de «Hoy y mañana» de Mi espacio, día por día de 2026 y 2027', () => {
    const filas = [...FILAS, feriado(4, '2027-02-23', 'Uno que se repite', { se_repite: 1 }), feriado(5, '2027-06-19', 'Un sábado')];
    for (let dia = '2026-01-01'; dia <= '2027-12-31'; dia = sumarDias(dia, 1)) {
      const { feriados } = feriadosDelResumen(filas, dia);
      const regla = proximoFeriadoEnSemana(filas, dia);
      const deMiEspacio = proximoFeriadoDe(filas, dia);
      assert.equal(feriados.proximo.fecha, regla.fecha, dia);
      assert.equal(feriados.proximo.nombre, regla.nombre, dia);
      assert.equal(deMiEspacio.fecha, regla.fecha, dia);
      assert.equal(deMiEspacio.nombre, regla.nombre, dia);
      assert.ok(regla.fecha > dia && regla.rige && !['sábado', 'domingo'].includes(regla.dia_semana), dia);
    }
  });

  it('proximoFeriadoEnSemana da null sin un hoy válido', () => {
    assert.equal(proximoFeriadoEnSemana(FILAS, 'hoy'), null);
    assert.equal(proximoFeriadoEnSemana(FILAS, undefined), null);
    assert.equal(proximoFeriadoDe(FILAS, 'hoy'), null);
  });

  it('sin la tabla: el día hábil y el feriado van en null, nunca en true, y no hay próximo', () => {
    for (const hoy of ['2026-12-06', '2026-12-08', '2026-12-09']) {
      const resultado = feriadosDelResumen(null, hoy);
      assert.deepEqual(resultado.feriados, { disponible: false, proximo: null });
      assert.equal(resultado.hoy.es_dia_habil, null, hoy);
      assert.equal(resultado.hoy.feriado, null, hoy);
      assert.equal(resultado.hoy.fecha, hoy);
    }
    assert.equal(feriadosDelResumen(undefined, HOY).feriados.disponible, false);
  });
});

describe('tipoDeNovedad: «se puso al día» (spec, 4.6)', () => {
  const base = { carga: '2026-11-20', vencimiento: '2026-08-31', proxima_nueva: '2027-08-31', registrada_el: '2026-11-20' };

  it('cargó después del vencimiento y la próxima no quedó vencida: se puso al día', () => {
    assert.equal(tipoDeNovedad(base), 'se_puso_al_dia');
  });

  it('cargó el día del vencimiento o antes: es una carga, aunque se haya aprobado después', () => {
    assert.equal(tipoDeNovedad({ ...base, carga: '2026-10-31', vencimiento: '2026-10-31', registrada_el: '2026-11-03' }), 'carga');
    assert.equal(tipoDeNovedad({ ...base, carga: '2026-10-30', vencimiento: '2026-10-31', registrada_el: '2026-11-03' }), 'carga');
    assert.equal(tipoDeNovedad({ ...base, carga: '2026-11-01', vencimiento: '2026-10-31', registrada_el: '2026-11-03' }), 'se_puso_al_dia');
  });

  it('la próxima que dejó ya estaba vencida al registrarse: sigue vencido, es una carga', () => {
    assert.equal(tipoDeNovedad({ ...base, proxima_nueva: '2026-11-19' }), 'carga');
    assert.equal(tipoDeNovedad({ ...base, proxima_nueva: '2026-11-20' }), 'se_puso_al_dia');
  });

  it('sin el vencimiento (una fila anterior a octubre de 2026 o un eventual) o sin la próxima: es una carga', () => {
    assert.equal(tipoDeNovedad({ ...base, vencimiento: null }), 'carga');
    assert.equal(tipoDeNovedad({ ...base, proxima_nueva: null }), 'carga');
    assert.equal(tipoDeNovedad({ ...base, carga: 'ayer' }), 'carga');
    assert.equal(tipoDeNovedad(), 'carga');
  });
});

describe('novedadesDelResumen (spec, 4.6)', () => {
  const alta = (id, registrada, orden, titulo = `Alta ${id}`) => ({ id, titulo, registrada_el: registrada, orden });
  const carga = (id, registrada, orden, extra = {}) => ({
    id, titulo: `Carga ${id}`, carga: registrada, vencimiento: '2027-01-31', proxima_nueva: '2027-01-31',
    registrada_el: registrada, orden, ...extra
  });

  it('arma cada novedad con su clave, su tipo, su texto, el título y las dos fechas', () => {
    const { novedades } = novedadesDelResumen({
      altas: [alta(14, '2026-12-03', 300, 'Un dataset nuevo')],
      cargas: [
        carga(9, '2026-12-02', 200),
        carga(7, '2026-11-20', 100, { carga: '2026-11-18', vencimiento: '2026-08-31', proxima_nueva: '2027-08-31' })
      ],
      hoy: HOY
    });
    assert.deepEqual(novedades, [
      { clave: 'alta-14', tipo: 'alta', texto: 'Dataset nuevo', titulo: 'Un dataset nuevo', fecha: '2026-12-03', registrada_el: '2026-12-03' },
      { clave: 'carga-9', tipo: 'carga', texto: 'Carga', titulo: 'Carga 9', fecha: '2026-12-02', registrada_el: '2026-12-02' },
      { clave: 'carga-7', tipo: 'se_puso_al_dia', texto: 'Se puso al día', titulo: 'Carga 7', fecha: '2026-11-18', registrada_el: '2026-11-20' }
    ]);
  });

  it('los textos son los tres acordados', () => {
    assert.deepEqual({ ...TEXTOS_DE_NOVEDAD }, { alta: 'Dataset nuevo', carga: 'Carga', se_puso_al_dia: 'Se puso al día' });
  });

  it('ordena por el instante del registro, no por la fecha de la carga', () => {
    const { novedades } = novedadesDelResumen({
      altas: [],
      // La 1 se cargó el viernes y se aprobó el lunes; la 2 se cargó y se aprobó el sábado
      cargas: [carga(2, '2026-12-05', 100), carga(1, '2026-12-07', 200, { carga: '2026-12-04' })],
      hoy: '2026-12-07'
    });
    assert.deepEqual(novedades.map((n) => n.clave), ['carga-1', 'carga-2']);
    assert.equal(novedades[0].fecha, '2026-12-04');
  });

  it('a igual instante, primero las cargas y, dentro de cada una, la de id más alto', () => {
    const { novedades } = novedadesDelResumen({
      altas: [alta(5, HOY, 100), alta(9, HOY, 100)], cargas: [carga(3, HOY, 100), carga(7, HOY, 100)], hoy: HOY
    });
    assert.deepEqual(novedades.map((n) => n.clave), ['carga-7', 'carga-3', 'alta-9', 'alta-5']);
  });

  it(`salen las ${TOPE_DE_NOVEDADES} últimas, y con menos, las que haya`, () => {
    const cargas = [1, 2, 3, 4].map((id) => carga(id, '2026-11-20', id * 10));
    const altas = [5, 6, 7, 8].map((id) => alta(id, '2026-11-25', id * 10));
    const { novedades } = novedadesDelResumen({ altas, cargas, hoy: HOY });
    assert.equal(novedades.length, TOPE_DE_NOVEDADES);
    assert.deepEqual(novedades.map((n) => n.clave), ['alta-8', 'alta-7', 'alta-6', 'alta-5', 'carga-4']);
    assert.equal(novedadesDelResumen({ altas: [alta(1, HOY, 1)], cargas: [], hoy: HOY }).novedades.length, 1);
  });

  it('novedades_hoy cuenta las de la lista que se registraron hoy', () => {
    const lo = { altas: [alta(1, HOY, 300)], cargas: [carga(2, HOY, 200, { carga: '2026-12-04' }), carga(3, '2026-12-05', 100)] };
    assert.equal(novedadesDelResumen({ ...lo, hoy: HOY }).novedades_hoy, 2);
    assert.equal(novedadesDelResumen({ ...lo, hoy: '2026-12-07' }).novedades_hoy, 0);
  });

  it('sin altas ni cargas, o con algo que no es una lista, una lista vacía', () => {
    assert.deepEqual(novedadesDelResumen({ altas: [], cargas: [], hoy: HOY }), { novedades: [], novedades_hoy: 0 });
    assert.deepEqual(novedadesDelResumen({ altas: null, cargas: undefined, hoy: HOY }), { novedades: [], novedades_hoy: 0 });
    assert.deepEqual(novedadesDelResumen(), { novedades: [], novedades_hoy: 0 });
  });
});

describe('marcaDe y resumenPublico (spec, 4 y 4.1)', () => {
  const LO = {
    datasets: [dataset('2027-03-31'), dataset('2026-12-31'), dataset('2026-09-30')],
    feriados: [feriado(1, '2026-12-07', 'Puente de prueba')],
    altas: [{ id: 3, titulo: 'Alta 3', registrada_el: '2026-12-04', orden: 50 }],
    cargas: []
  };

  it('la marca son 12 caracteres hexadecimales', () => {
    assert.match(marcaDe({ a: 1 }), /^[0-9a-f]{12}$/);
  });

  it('con lo mismo da la misma marca y con un cambio, otra', () => {
    assert.equal(marcaDe({ a: 1, b: [2] }), marcaDe({ a: 1, b: [2] }));
    assert.notEqual(marcaDe({ a: 1, b: [2] }), marcaDe({ a: 1, b: [3] }));
  });

  it('la respuesta lleva la marca primera, la versión y las seis partes', () => {
    const datos = resumenPublico({ hoy: HOY, ...LO });
    assert.deepEqual(Object.keys(datos),
      ['marca', 'version', 'hoy', 'feriados', 'estado', 'vencimientos', 'novedades', 'novedades_hoy', 'agenda']);
    assert.equal(datos.version, VERSION_DEL_RESUMEN);
    assert.equal(datos.version, 1);
    assert.equal(datos.hoy.fecha, HOY);
    assert.equal(datos.estado.total, 3);
    assert.equal(datos.novedades.length, 1);
  });

  it('la marca es la del resto de los datos', () => {
    const { marca, ...resto } = resumenPublico({ hoy: HOY, ...LO });
    assert.equal(marca, marcaDe(resto));
  });

  it('dos pedidos iguales dan la misma marca; cambia al cambiar el día o un dato', () => {
    const una = resumenPublico({ hoy: HOY, ...LO }).marca;
    assert.equal(resumenPublico({ hoy: HOY, ...LO }).marca, una);
    assert.notEqual(resumenPublico({ hoy: '2026-12-07', ...LO }).marca, una);
    assert.notEqual(resumenPublico({ hoy: HOY, ...LO, datasets: [...LO.datasets, dataset(null, null)] }).marca, una);
    assert.notEqual(resumenPublico({ hoy: HOY, ...LO, feriados: null }).marca, una);
  });

  it('no trae la hora del pedido ni nada de áreas o personas', () => {
    const datos = resumenPublico({ hoy: HOY, ...LO, eventos: [evento(1, '2026-12-16')], datoQuincena: [fechaDelDato('2026-12-21')] });
    const texto = JSON.stringify(datos);
    for (const clave of ['area', 'email', 'telefono', 'contacto', 'usuario', 'creado', 'detalle_del', 'persona']) {
      assert.equal(texto.includes(`"${clave}`), false, clave);
    }
    // Las únicas horas son las de la agenda: la de un evento y la del mail del dato de la quincena
    const { agenda, ...resto } = datos;
    assert.equal(JSON.stringify(resto).includes('"hora'), false);
    assert.deepEqual(Object.keys(agenda.eventos[0]), ['clave', 'fecha', 'desde', 'hasta', 'horario', 'titulo']);
    assert.deepEqual(Object.keys(agenda.dato_quincena[0]), ['fecha', 'hora', 'texto', 'detalle']);
  });

  it('la agenda va al final y no cambia nada de lo que ya estaba', () => {
    const sin = resumenPublico({ hoy: HOY, ...LO });
    const con = resumenPublico({ hoy: HOY, ...LO, eventos: [evento(1, '2026-12-16')], datoQuincena: [] });
    const { marca: marcaSin, agenda: agendaSin, ...restoSin } = sin;
    const { marca: marcaCon, agenda: agendaCon, ...restoCon } = con;
    assert.deepEqual(restoCon, restoSin);
    assert.deepEqual(agendaCon, agendaDelResumen({ hoy: HOY, feriados: LO.feriados, eventos: [evento(1, '2026-12-16')], datoQuincena: [] }));
    assert.notEqual(marcaCon, marcaSin);
    assert.equal(agendaSin.eventos.length, 0);
  });

  it('la marca cambia al cambiar el título de un evento, y no entre dos pedidos iguales', () => {
    const con = (titulo) => resumenPublico({ hoy: HOY, ...LO, eventos: [evento(1, '2026-12-16', { titulo })], datoQuincena: [] }).marca;
    assert.equal(con('Reunión de prueba'), con('Reunión de prueba'));
    assert.notEqual(con('Reunión de prueba'), con('Reunión de prueba, cambiada'));
  });
});

// La página de Mi espacio en un vm, como tests/mi-espacio-frontend.test.js: al cargarse solo declara
const paginaDeMiEspacio = () => {
  const leer = (ruta) => fs.readFileSync(new URL(`../public/${ruta}`, import.meta.url), 'utf8');
  const contexto = vm.createContext({
    CONFIG: { API_URL: '/api' },
    console,
    document: { addEventListener: () => {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
    Auth: { isAuthenticated: () => true },
    window: { location: { search: '', hash: '', href: '/mi-espacio.html' } }
  });
  vm.runInContext(leer('js/api.js'), contexto);
  vm.runInContext(leer('js/mi-espacio.js'), contexto);
  return (expresion) => vm.runInContext(expresion, contexto);
};

describe('mesesDeLaAgenda: los tres meses, de lunes a viernes (spec de la agenda, 5.1, y la de los tres meses)', () => {
  it('son tres meses, y las fechas del dato de la quincena que se piden, ocho', () => {
    assert.equal(MESES_DE_LA_AGENDA, 3);
    assert.equal(FECHAS_DEL_DATO_EN_LA_AGENDA, 8);
    assert.equal(mesesDeLaAgenda(HOY).meses.length, 3);
  });

  it('marzo de 2031 empieza un sábado: su primera fila es la del lunes 3', () => {
    assert.deepEqual(mesesDeLaAgenda('2031-03-09'), {
      desde: '2031-03-03',
      hasta: '2031-05-30',
      meses: [
        { mes: '2031-03', titulo: 'Marzo 2031', primer_lunes: '2031-03-03', semanas: 5 },
        { mes: '2031-04', titulo: 'Abril 2031', primer_lunes: '2031-03-31', semanas: 5 },
        { mes: '2031-05', titulo: 'Mayo 2031', primer_lunes: '2031-04-28', semanas: 5 }
      ]
    });
  });

  it('diciembre de 2026 empieza un martes: la primera fila trae el lunes 30/11', () => {
    const { desde, hasta, meses } = mesesDeLaAgenda(HOY);
    assert.equal(desde, '2026-11-30');
    assert.equal(hasta, '2027-02-26');
    assert.deepEqual(meses[1], { mes: '2027-01', titulo: 'Enero 2027', primer_lunes: '2026-12-28', semanas: 5 });
    assert.deepEqual(meses[2], { mes: '2027-02', titulo: 'Febrero 2027', primer_lunes: '2027-02-01', semanas: 4 });
  });

  it('el 31/12 da diciembre, enero y febrero, y el 30/11, noviembre, diciembre y enero', () => {
    assert.deepEqual(mesesDeLaAgenda('2026-12-31').meses.map((m) => m.mes), ['2026-12', '2027-01', '2027-02']);
    assert.deepEqual(mesesDeLaAgenda('2026-11-30').meses.map((m) => m.mes), ['2026-11', '2026-12', '2027-01']);
  });

  it('febrero de 2027, que empieza un lunes y tiene 28 días, tiene cuatro filas', () => {
    assert.deepEqual(mesesDeLaAgenda('2027-02-10').meses[0],
      { mes: '2027-02', titulo: 'Febrero 2027', primer_lunes: '2027-02-01', semanas: 4 });
  });

  it('un mes que empieza un domingo no dibuja la semana anterior', () => {
    assert.equal(mesesDeLaAgenda('2026-11-15').meses[0].primer_lunes, '2026-11-02');
  });

  it('desde es el primer lunes del primer mes y hasta, el viernes de la última fila del tercero', () => {
    for (const hoy of ['2026-12-06', '2027-02-10', '2028-02-29', '2031-03-09']) {
      const { desde, hasta, meses } = mesesDeLaAgenda(hoy);
      assert.equal(meses.length, 3, hoy);
      assert.equal(desde, meses[0].primer_lunes, hoy);
      assert.equal(hasta, sumarDias(meses[2].primer_lunes, meses[2].semanas * 7 - 3), hoy);
    }
  });

  it('las filas son las de semanasDelMes de la página, sin «Sábado y domingo», mes por mes de 2026 a 2028', () => {
    const enLaPagina = paginaDeMiEspacio();
    for (let anio = 2026; anio <= 2028; anio++) {
      for (let numero = 1; numero <= 12; numero++) {
        const mes = `${anio}-${String(numero).padStart(2, '0')}`;
        const semanas = enLaPagina(`semanasDelMes('${mes}', { finde: false })`);
        const [primero] = mesesDeLaAgenda(`${mes}-15`).meses;
        assert.equal(primero.mes, mes);
        assert.equal(primero.primer_lunes, semanas[0][0].fecha, mes);
        assert.equal(primero.semanas, semanas.length, mes);
        assert.ok(semanas.every((semana) => semana.length === 5), mes);
      }
    }
  });
});

describe('agendaDelResumen: los feriados, los eventos Laboral y el dato de la quincena (spec de la agenda, 5.2 a 5.4)', () => {
  // Con HOY el 06/12/2026 la grilla va del lunes 30/11/2026 al viernes 26/02/2027 (diciembre, enero y febrero)
  const agenda = (partes = {}) => agendaDelResumen({ hoy: HOY, feriados: [], eventos: [], datoQuincena: [], ...partes });

  it('trae el rango y los meses de mesesDeLaAgenda', () => {
    const { desde, hasta, meses } = agenda();
    assert.deepEqual({ desde, hasta, meses }, mesesDeLaAgenda(HOY));
    assert.deepEqual(Object.keys(agenda()), ['desde', 'hasta', 'meses', 'feriados', 'eventos', 'eventos_completos', 'dato_quincena']);
  });

  it('un evento sale con su clave, su día, sus horas, el horario armado y el título entero', () => {
    const titulo = `Reunión "de prueba" 📅 ${'á'.repeat(130)}`;
    assert.deepEqual(agenda({ eventos: [evento(12, '2026-12-16', { titulo })] }).eventos, [
      { clave: 'evento-12', fecha: '2026-12-16', desde: '10:00', hasta: '11:30', horario: '10:00 a 11:30', titulo }
    ]);
  });

  it('sin hora de fin, hasta es null y el horario es solo la de inicio', () => {
    for (const hasta of [null, undefined, '']) {
      const [uno] = agenda({ eventos: [evento(9, '2026-12-16', { desde: '15:00', hasta })] }).eventos;
      assert.equal(uno.hasta, null);
      assert.equal(uno.horario, '15:00');
    }
  });

  it('van por fecha, por hora de inicio y por id, aunque lleguen en otro orden', () => {
    const eventos = [
      evento(3, '2026-12-17', { desde: '09:00' }), evento(8, '2026-12-16', { desde: '15:00' }),
      evento(5, '2026-12-16', { desde: '10:00' }), evento(2, '2026-12-16', { desde: '10:00' }), evento(1, '2027-01-12')
    ];
    assert.deepEqual(agenda({ eventos }).eventos.map((e) => e.clave), ['evento-2', 'evento-5', 'evento-8', 'evento-3', 'evento-1']);
  });

  it('sale el de un día de un mes vecino que la grilla muestra; no salen el de un sábado ni el que queda fuera del rango', () => {
    const eventos = [
      evento(1, '2026-11-30'), evento(2, '2026-12-05'), evento(3, '2026-12-06'), evento(4, '2027-01-29'),
      evento(5, '2027-03-01'), evento(6, '2026-11-27'), evento(7, '2027-02-26'), evento(8, '2027-02-27')
    ];
    assert.deepEqual(agenda({ eventos }).eventos.map((e) => e.clave), ['evento-1', 'evento-4', 'evento-7']);
  });

  it('con el tope justo están completos; con uno más salen los primeros y lo dice', () => {
    assert.equal(TOPE_DE_EVENTOS, 60);
    const muchos = (n) => Array.from({ length: n }, (_, i) => evento(i + 1, '2026-12-16', { desde: '08:00' }));
    const justo = agenda({ eventos: muchos(60) });
    assert.equal(justo.eventos.length, 60);
    assert.equal(justo.eventos_completos, true);
    const deMas = agenda({ eventos: [evento(999, '2027-01-12'), ...muchos(60)] });
    assert.equal(deMas.eventos.length, 60);
    assert.equal(deMas.eventos_completos, false);
    assert.equal(deMas.eventos.some((e) => e.clave === 'evento-999'), false);
  });

  it('lo que no es una lista de eventos cuenta como ninguno, y un evento sin fecha no sale', () => {
    for (const eventos of [undefined, null, 'x', {}]) {
      assert.deepEqual(agenda({ eventos }).eventos, []);
      assert.equal(agenda({ eventos }).eventos_completos, true);
    }
    assert.deepEqual(agenda({ eventos: [evento(1, null), evento(2, 'ayer'), null] }).eventos, []);
  });

  it('los feriados son los de itemsDeFeriados, de lunes a viernes y sin su texto', () => {
    const filas = [
      feriado(1, '2026-12-12', 'Sábado de prueba'),
      feriado(2, '2026-12-16', 'Asueto de prueba'),
      feriado(3, '2026-12-16', 'Otro asueto de prueba'),
      feriado(4, '2027-03-01', 'Fuera del rango'),
      feriado(5, '2027-02-10', 'Del tercer mes')
    ];
    const { desde, hasta, feriados } = agenda({ feriados: filas });
    const esperados = itemsDeFeriados(filas, desde, hasta)
      .filter(({ fecha }) => !['2026-12-12'].includes(fecha) && new Date(`${fecha}T12:00:00Z`).getUTCDay() % 6 !== 0)
      .map(({ fecha, nombre }) => ({ fecha, nombre }));
    assert.deepEqual(feriados, esperados);
    assert.deepEqual(feriados.filter((f) => f.fecha === '2026-12-16').map((f) => f.nombre), ['Asueto de prueba', 'Otro asueto de prueba']);
    assert.equal(feriados.some((f) => f.nombre === 'Sábado de prueba' || f.nombre === 'Fuera del rango'), false);
    assert.deepEqual(feriados.at(-1), { fecha: '2027-02-10', nombre: 'Del tercer mes' });
    // Los fijos del rango que caen de lunes a viernes: el 08/12 y el 25/12 de 2026 y el 01/01 de 2027
    assert.deepEqual(agenda().feriados.map((f) => f.fecha), ['2026-12-08', '2026-12-25', '2027-01-01']);
  });

  it('sin la tabla de feriados, los feriados van en null y los eventos salen igual', () => {
    const sin = agenda({ feriados: null, eventos: [evento(1, '2026-12-16')] });
    assert.equal(sin.feriados, null);
    assert.equal(sin.eventos.length, 1);
    assert.equal(sin.meses.length, 3);
  });

  it('del dato de la quincena salen las fechas del rango, con la hora que traen y el nombre como texto', () => {
    const datoQuincena = [
      fechaDelDato('2026-12-21', { hora: '08:06', nombre: 'Salió el dato de la quincena', detalle: 'Edición del lunes 21/12.' }),
      fechaDelDato('2027-01-04'),
      fechaDelDato('2027-02-15'),
      fechaDelDato('2027-03-01')
    ];
    assert.deepEqual(agenda({ datoQuincena }).dato_quincena, [
      { fecha: '2026-12-21', hora: '08:06', texto: 'Salió el dato de la quincena', detalle: 'Edición del lunes 21/12.' },
      { fecha: '2027-01-04', hora: '08:05', texto: 'Sale el dato de la quincena', detalle: 'Edición de prueba.' },
      { fecha: '2027-02-15', hora: '08:05', texto: 'Sale el dato de la quincena', detalle: 'Edición de prueba.' }
    ]);
  });

  it('el dato de la quincena: una lista vacía es «ninguno» y lo que no es una lista, «no se sabe»', () => {
    assert.deepEqual(agenda({ datoQuincena: [] }).dato_quincena, []);
    for (const datoQuincena of [null, undefined, 'x']) assert.equal(agenda({ datoQuincena }).dato_quincena, null);
  });
});

// Mi espacio (spec 2026-10-26-mi-espacio-licencias-y-horas, secciones 3.9, 7 y 8): el panel como datos. El Resumen
// «Titular» (spec 2026-10-27-mi-espacio-resumen, sección 4: la frase de la banda, Vence pronto en una línea, los tanques, las
// pastillas y las opciones de «Cargar licencia»), la lista de licencias de un año, las tablas de horas extras y el próximo
// feriado, con todos sus números y sus textos: la página los imprime tal cual (Ruling 19). Puras, sin base, sobre los casos
// de tests/fixtures/mi-espacio-casos.js y sin feriados de la tabla.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  numeroTexto, diaCorto, diaLargo, mesEnFrase, mesTitulo, resumenDe, filasDeLicencias, filaDeUnaLicencia, tablaDeHorasExtras,
  proximoFeriadoDe, planillaDelMes, paraRevisarDe, otrosAniosDe, textoDeLaListaDe, textoDeLaRestitucionHecha,
  vacacionesDeLaRestitucion
} from '../services/miEspacioResumen.js';
import * as reglas from '../services/miEspacioReglas.js';
import { NOMBRES_DE_LOS_FIJOS, feriadosDelRango } from '../services/feriadosReglas.js';
import { HOY, SIN_FERIADOS, PLANTA, CONTRATO, JULIETA, ASUETOS } from './fixtures/mi-espacio-casos.js';

const { calcular, MENSAJES_MI_ESPACIO, horasPorMesDeSalidas, NOMBRES_TIPO } = reglas;

const HOY_Y_MANANA = Object.freeze({ ausentes_hoy: [], ausentes_manana: [], proximo_feriado: null });

const calculoDe = (estado, hoy = HOY) => calcular(estado, { hoy, feriados: SIN_FERIADOS });

// El Resumen de un caso, con otro estado, otro hoy u otra persona si hace falta (los casos están congelados)
const resumenDel = (caso, { estado = caso.estado, hoy = HOY, persona = caso.persona, hoyYManana = HOY_Y_MANANA } = {}) =>
  resumenDe({ persona, estado, calculo: calculoDe(estado, hoy), hoy, feriados: SIN_FERIADOS, hoyYManana });

const filasDel = (caso, { estado = caso.estado, hoy = HOY, anio = 2026, persona = caso.persona, vinculos } = {}) =>
  filasDeLicencias(estado, calculoDe(estado, hoy), { anio, hoy, persona, vinculos, feriados: SIN_FERIADOS });

const tablaDel = (caso, { estado = caso.estado, hoy = HOY, anio = 2026 } = {}) =>
  tablaDeHorasExtras(estado, calculoDe(estado, hoy), { anio, hoy, feriados: SIN_FERIADOS });

const conLicencias = (estado, ...licencias) => ({ ...estado, licencias: [...estado.licencias, ...licencias] });
const licencia = (id, tipo, desde, hasta = desde, horas = null) => ({ id, tipo, desde, hasta, horas });

// Las horas extras que tenía CONTRATO antes de la planilla (los mismos días y totales que sus salidas: 10,5 en septiembre y 4
// en octubre). Desde la planilla, CONTRATO tiene solo sus salidas: estas sirven para la persona de contrato que pasó a planta
const HORAS_EXTRAS_DE_CONTRATO = Object.freeze([
  { id: 1, fecha: '2026-09-10', desde: '18:00', hasta: '22:00' }, { id: 2, fecha: '2026-09-17', desde: '18:00', hasta: '22:00' },
  { id: 3, fecha: '2026-09-24', desde: '18:00', hasta: '20:30' }, { id: 4, fecha: '2026-10-21', desde: '18:00', hasta: '22:00' }
]);

// Ningún undefined ni NaN, en ningún nivel: todo número es un número y todo texto, un texto
const sinHuecos = (valor, camino = 'raíz') => {
  assert.notEqual(valor, undefined, `${camino} es undefined`);
  if (typeof valor === 'number') assert.ok(Number.isFinite(valor), `${camino} no es un número finito`);
  if (valor !== null && typeof valor === 'object') {
    for (const [clave, otro] of Object.entries(valor)) sinHuecos(otro, `${camino}.${clave}`);
  }
};

const FERIADO_SOBERANIA = Object.freeze({
  id: 1, fecha: '2026-11-23', nombre: 'Día de la Soberanía Nacional', tipo: 'nacional', trasladado_de: null,
  se_repite: 0, hasta_anio: null, activo: 1, no_rige: []
});

// La planilla de contrato (spec 2026-10-27-mi-espacio-horas, secciones 3, 4, 5 y 8). Hoy es el martes 27/10/2026, como en la
// maqueta. El lunes 12/10 es feriado (de la tabla) y el sábado 17/10, uno inventado para los tests: un sábado que además es
// feriado (Review Focus 2). Los feriados, con los 9 fijos, del rango entero de la planilla
const HOY_PLANILLA = '2026-10-27';
const FERIADO_DIVERSIDAD = Object.freeze({
  ...FERIADO_SOBERANIA, id: 2, fecha: '2026-10-12', nombre: 'Día del Respeto a la Diversidad Cultural'
});
const FERIADO_EN_SABADO = Object.freeze({
  ...FERIADO_SOBERANIA, id: 3, fecha: '2026-10-17', nombre: 'Feriado de prueba en sábado', tipo: 'municipal'
});
const FILAS_PLANILLA = Object.freeze([FERIADO_DIVERSIDAD, FERIADO_EN_SABADO]);
const feriadosDe = (filas) => feriadosDelRango(filas, '2024-01-01', '2027-12-31');
const FERIADOS_PLANILLA = feriadosDe(FILAS_PLANILLA);

// Una salida de la planilla (las de CONTRATO tienen ids del 1 al 4: las de los tests, desde el 10)
const salidaDe = (id, fecha, salida, entrada = null, nota = null) => ({ id, fecha, entrada, salida, nota });
// Las de octubre de la maqueta, con las de CONTRATO (el 21/10, salida a las 19:00: 4 h). Octubre suma 16 horas
const SALIDAS_DE_OCTUBRE = Object.freeze([
  salidaDe(10, '2026-10-05', '16:20', '08:02'), // 1,5 h: la entrada no cuenta
  salidaDe(11, '2026-10-09', '17:16'), // 2,5 h, en un día de licencia de día entero: sigue sumando, con su aviso
  salidaDe(12, '2026-10-12', '12:10', '09:21', 'Guardia de la mesa de datos'), // feriado, de la entrada a la salida: 2,5 h
  salidaDe(13, '2026-10-16', '15:05', '07:58'), // 0: no llega a media hora
  salidaDe(14, '2026-10-20', '13:02'), // 0, un día con 2 h a favor
  salidaDe(15, '2026-10-24', '13:20', '09:00', 'Relevamiento en el barrio'), // sábado, de la entrada a la salida: 4,5 h
  salidaDe(16, '2026-10-26', '15:47') // 1 h
]);
const ESTADO_PLANILLA = Object.freeze({ ...CONTRATO.estado, salidas: [...CONTRATO.estado.salidas, ...SALIDAS_DE_OCTUBRE] });

const planillaDel = (estado = ESTADO_PLANILLA,
  { mes = '2026-10', hoy = HOY_PLANILLA, feriados = FERIADOS_PLANILLA, filas = FILAS_PLANILLA } = {}) =>
  planillaDelMes(estado, calcular(estado, { hoy, feriados }), { mes, hoy, feriados, filasFeriados: filas });
// Un día de la planilla, de los días o de los sábados y domingos para sumar
const diaDe = (planilla, fecha) => [...planilla.dias, ...planilla.fines_de_semana].find((dia) => dia.fecha === fecha);
// La tabla de horas extras con feriados
const tablaConFeriados = (estado, { hoy = HOY_PLANILLA, feriados = FERIADOS_PLANILLA } = {}) =>
  tablaDeHorasExtras(estado, calcular(estado, { hoy, feriados }), { anio: 2026, hoy, feriados });

describe('los formatos', () => {
  it('numeroTexto y mesEnFrase son los de las reglas, no una copia', () => {
    assert.equal(numeroTexto, reglas.numeroTexto);
    assert.equal(mesEnFrase, reglas.mesEnFrase);
    assert.equal(numeroTexto(10.5), '10,5');
    assert.equal(numeroTexto(7), '7');
    assert.equal(mesEnFrase('2026-10'), 'octubre de 2026');
  });

  it('diaCorto: el día abreviado con mayúscula y la fecha entera', () => {
    assert.equal(diaCorto('2026-10-23'), 'Vie 23/10/2026');
    assert.equal(diaCorto('2026-10-14'), 'Mié 14/10/2026');
    assert.equal(diaCorto('2026-10-31'), 'Sáb 31/10/2026');
    assert.equal(diaCorto('2026-11-01'), 'Dom 01/11/2026');
    assert.equal(diaCorto('2026-10-26'), 'Lun 26/10/2026');
  });

  it('diaLargo: el día entero en minúscula y el día y el mes', () => {
    assert.equal(diaLargo('2026-10-30'), 'viernes 30/10');
    assert.equal(diaLargo('2026-10-28'), 'miércoles 28/10');
    assert.equal(diaLargo('2026-12-31'), 'jueves 31/12');
  });

  it('mesTitulo: el mes con mayúscula y el año', () => {
    assert.equal(mesTitulo('2026-10'), 'Octubre 2026');
    assert.equal(mesTitulo('2027-01'), 'Enero 2027');
  });

  it('lo que no es una fecha o un mes da la raya', () => {
    for (const raro of [undefined, null, '', 'x', '2026-13', '2026-02-30', 3, {}, []]) {
      assert.equal(diaCorto(raro), '—');
      assert.equal(diaLargo(raro), '—');
      assert.equal(mesTitulo(raro), '—');
    }
  });
});

describe('el Resumen de PLANTA', () => {
  it('arriba: la modalidad, el año, el día y quién mira', () => {
    const resumen = resumenDel(PLANTA);
    assert.deepEqual(Object.keys(resumen), [
      'modalidad', 'anio', 'al_texto', 'mensaje', 'abrir_saldos', 'persona', 'marca', 'vence_pronto', 'faltantes',
      'para_revisar', 'tanques', 'titular', 'restituciones', 'pastillas', 'extraordinaria', 'tipos', 'otras_licencias_texto',
      'hoy_y_manana'
    ]);
    assert.deepEqual(resumen.modalidad, { clave: 'planta', texto: 'Planta permanente' });
    assert.equal(resumen.anio, 2026);
    assert.equal(resumen.al_texto, 'Al lunes 26/10/2026');
    assert.equal(resumen.mensaje, null);
    assert.equal(resumen.abrir_saldos, false);
    assert.deepEqual(resumen.persona, { nombre: 'Laura Gómez', ve_companeros: true, audita: true, es_superadmin: false });
    assert.deepEqual(resumen.faltantes, []);
  });

  it('Vence pronto: el franco de agosto (se carga en octubre), las horas de franquicia y los días de la licencia 2024, por fecha, cada uno con su línea', () => {
    const resumen = resumenDel(PLANTA);
    assert.equal(resumen.marca, true);
    assert.deepEqual(resumen.vence_pronto, [
      {
        fecha: '2026-10-31', dia: '31', mes: 'oct', titulo: '1 franco compensatorio de agosto',
        texto: 'Cargalo hasta el sábado 31/10, en 5 días. Se usa hasta el 30/11/2026.',
        accion: { texto: 'Cargarlo', tipo: 'franco' }
      },
      {
        fecha: '2026-12-31', dia: '31', mes: 'dic', titulo: '25 horas de franquicia',
        texto: 'Vencen el jueves 31/12, en 66 días.', accion: { texto: 'Cargar franquicia', tipo: 'franquicia' }
      },
      {
        fecha: '2026-12-31', dia: '31', mes: 'dic', titulo: '3 días de la licencia 2024',
        texto: 'Vencen el jueves 31/12, en 66 días.', accion: { texto: 'Cargar vacaciones', tipo: 'vacaciones' }
      }
    ]);
    for (const cosa of resumen.vence_pronto) {
      assert.deepEqual(Object.keys(cosa), ['fecha', 'dia', 'mes', 'titulo', 'texto', 'accion']);
    }
  });

  it('Vence pronto con dos francos sin usar: en plural', () => {
    // Sin el franco del 23/10, los dos de agosto quedan sin usar
    const estado = { ...PLANTA.estado, licencias: PLANTA.estado.licencias.filter((fila) => fila.tipo !== 'franco') };
    const [franco] = resumenDel(PLANTA, { estado }).vence_pronto;
    assert.equal(franco.titulo, '2 francos compensatorios de agosto');
    assert.equal(franco.texto, 'Cargalos hasta el sábado 31/10, en 5 días. Se usan hasta el 30/11/2026.');
    assert.deepEqual(franco.accion, { texto: 'Cargarlos', tipo: 'franco' });
  });

  it('Vence pronto según los días corridos que faltan: mañana, hoy y ya pasó, en singular o en plural', () => {
    const textos = (hoy, estado = PLANTA.estado) =>
      resumenDel(PLANTA, { estado, hoy }).vence_pronto.map(({ titulo, texto }) => [titulo, texto]);
    assert.deepEqual(textos('2026-10-29'), [
      ['1 franco compensatorio de agosto', 'Cargalo hasta el sábado 31/10, en 2 días. Se usa hasta el 30/11/2026.'],
      ['25 horas de franquicia', 'Vencen el jueves 31/12, en 63 días.'],
      ['3 días de la licencia 2024', 'Vencen el jueves 31/12, en 63 días.']
    ]);
    assert.deepEqual(textos('2026-10-30')[0], ['1 franco compensatorio de agosto', 'Cargalo hasta mañana. Se usa hasta el 30/11/2026.']);
    // El sábado 31/10 es el último día del mes en que se carga: el franco nunca dice «Venció», el día siguiente ya no está
    assert.deepEqual(textos('2026-10-31')[0], ['1 franco compensatorio de agosto', 'Cargalo hoy. Se usa hasta el 30/11/2026.']);
    const dosFrancos = { ...PLANTA.estado, licencias: PLANTA.estado.licencias.filter((fila) => fila.tipo !== 'franco') };
    assert.deepEqual(textos('2026-10-31', dosFrancos)[0],
      ['2 francos compensatorios de agosto', 'Cargalos hoy. Se usan hasta el 30/11/2026.']);
    // El 02/11 el de agosto ya terminó (sin cargar, pasa a no utilizado previamente) y se carga el de septiembre
    assert.deepEqual(textos('2026-11-02')[0],
      ['1 franco compensatorio de septiembre', 'Cargalo hasta el lunes 30/11, en 28 días. Se usa hasta el 31/12/2026.']);
    // El franco de octubre, la franquicia y los días de la licencia 2024 vencen el mismo jueves 31/12. De las 25 horas de
    // franquicia, el 30/12 entran 14 (dos días libres) y el 31/12, 7
    assert.deepEqual(textos('2026-12-30'), [
      ['1 franco compensatorio de octubre', 'Cargalo hasta mañana. Se usa hasta el 31/01/2027.'],
      ['14 horas de franquicia', 'Vencen mañana.'], ['3 días de la licencia 2024', 'Vencen mañana.']
    ]);
    assert.deepEqual(textos('2026-12-31'), [
      ['1 franco compensatorio de octubre', 'Cargalo hoy. Se usa hasta el 31/01/2027.'], ['7 horas de franquicia', 'Vencen hoy.'],
      ['3 días de la licencia 2024', 'Vencen hoy.']
    ]);
  });

  it('Vence pronto con 1 día de la licencia que vence: en singular', () => {
    const estado = { ...PLANTA.estado, saldos: PLANTA.estado.saldos.map((saldo) =>
      (saldo.concepto === 'vacaciones' && saldo.anio === 2024 ? { ...saldo, cantidad: 6 } : saldo)) };
    const licencia2024 = resumenDel(PLANTA, { estado }).vence_pronto.find((cosa) => cosa.accion.tipo === 'vacaciones');
    assert.deepEqual([licencia2024.titulo, licencia2024.texto],
      ['1 día de la licencia 2024', 'Vence el jueves 31/12, en 66 días.']);
  });

  it('el franco de octubre ya usado no está en Vence pronto', () => {
    const estado = conLicencias(PLANTA.estado, licencia(100, 'franco', '2026-10-27'));
    const resumen = resumenDel(PLANTA, { estado });
    assert.deepEqual(resumen.vence_pronto.map((cosa) => cosa.titulo), ['25 horas de franquicia', '3 días de la licencia 2024']);
  });

  it('los tanques: las vacaciones por capas, y los demás', () => {
    const { tanques } = resumenDel(PLANTA);
    assert.deepEqual(tanques.vacaciones, {
      numero: 33, unidad: 'días', pie: 'de 3 licencias', capacidad: 48,
      aria: 'Vacaciones: 33 días hábiles disponibles. Ver tus licencias',
      capas: [
        { clase: 'vence', n: 3, nombre: 'Licencia 2024', nota: 'Vence el 31/12/2026' },
        { clase: 'tinta', n: 20, nombre: 'Licencia 2025', nota: 'Vence el 31/12/2027' },
        { clase: 'medio', n: 10, nombre: 'Licencia 2026', nota: 'La primera mitad' },
        { clase: 'cargadas', n: 5, nombre: 'Cargados', nota: 'Cargados para noviembre' },
        { clase: 'por_habilitar', n: 10, nombre: 'Todavía no', nota: 'Se habilitan el 1/1/2027' }
      ]
    });
    assert.deepEqual(tanques.otros, [
      {
        clave: 'franquicia', nombre: 'Franquicias', numero: '25', unidad: 'horas', de: 'de 42 horas', valor: 25, total: 42,
        vence: false, pestana: 'licencias', aria: 'Franquicias: quedan 25 de 42 horas. Ver tus licencias', perdidas_texto: ''
      },
      {
        clave: 'estudios', nombre: 'Estudios', numero: '9', unidad: 'días', de: 'de 15 días', valor: 9, total: 15,
        vence: false, pestana: 'licencias', aria: 'Estudios: quedan 9 de 15 días. Ver tus licencias'
      },
      {
        clave: 'medica', nombre: 'Atención médica', numero: '22', unidad: 'días', de: 'de 25 días', valor: 22, total: 25,
        vence: false, pestana: 'licencias', aria: 'Atención médica: quedan 22 de 25 días. Ver tus licencias'
      },
      {
        clave: 'familiar', nombre: 'Grupo familiar', numero: '23', unidad: 'días', de: 'de 25 días', valor: 23, total: 25,
        vence: false, pestana: 'licencias', aria: 'Grupo familiar: quedan 23 de 25 días. Ver tus licencias'
      }
    ]);
  });

  it('el tanque de vacaciones deja afuera la licencia del año que viene', () => {
    // La 2027 (de ordinariasDe) tiene sus 20 días por habilitar: no están ni en las capas ni en la capacidad
    const { vacaciones } = resumenDel(PLANTA).tanques;
    assert.equal(vacaciones.capacidad, vacaciones.capas.reduce((suma, capa) => suma + capa.n, 0));
    assert.ok(!vacaciones.capas.some((capa) => capa.nombre === 'Licencia 2027'));
  });

  it('cargados en dos meses, y por habilitar en dos fechas', () => {
    const conDiciembre = conLicencias(PLANTA.estado, licencia(100, 'vacaciones', '2026-12-14', '2026-12-15'));
    const capas = resumenDel(PLANTA, { estado: conDiciembre }).tanques.vacaciones.capas;
    assert.deepEqual(capas.find((capa) => capa.clase === 'cargadas'),
      { clase: 'cargadas', n: 7, nombre: 'Cargados', nota: 'Cargados para noviembre y diciembre' });
    // Los dos días de diciembre salen de la 2024, que vence este año
    assert.deepEqual(capas.find((capa) => capa.clase === 'vence'),
      { clase: 'vence', n: 1, nombre: 'Licencia 2024', nota: 'Vence el 31/12/2026' });

    // Con el arranque en marzo, la 2026 todavía no habilitó nada: sus dos mitades están por habilitar
    const marzo = { ...PLANTA.estado, arranque: '2026-03-02', licencias: [] };
    const resumen = resumenDe({
      persona: PLANTA.persona, estado: marzo, calculo: calculoDe(marzo, '2026-03-10'), hoy: '2026-03-10',
      feriados: SIN_FERIADOS, hoyYManana: HOY_Y_MANANA
    });
    assert.deepEqual(resumen.tanques.vacaciones.capas.at(-1),
      { clase: 'por_habilitar', n: 20, nombre: 'Todavía no', nota: 'Se habilitan el 1/7/2026 y el 1/1/2027' });
  });

  it('los meses de lo cargado: solo lo de después de hoy que sale de alguna licencia', () => {
    // Con el arranque el 01/09: unas ya tomadas en septiembre, unas de febrero a marzo de 2027 (42 días hábiles, y hay 40:
    // los dos últimos quedan sin cubrir) y unas en mayo de 2027, sin nada habilitado
    const estado = conLicencias({ ...PLANTA.estado, arranque: '2026-09-01' },
      licencia(100, 'vacaciones', '2026-09-28', '2026-09-29'),
      licencia(101, 'vacaciones', '2027-02-01', '2027-03-31'),
      licencia(102, 'vacaciones', '2027-05-03', '2027-05-04'));
    const cargadas = resumenDel(PLANTA, { estado }).tanques.vacaciones.capas.find((capa) => capa.clase === 'cargadas');
    assert.deepEqual(cargadas,
      { clase: 'cargadas', n: 45, nombre: 'Cargados', nota: 'Cargados para noviembre y para febrero y marzo de 2027' });
  });

  it('las pastillas: los francos que se cargan de este mes a dos más, con el mes de sus horas, y lo no utilizado', () => {
    assert.deepEqual(resumenDel(PLANTA).pastillas, {
      titulo: 'Francos compensatorios',
      meses: [
        { numero: '1', mes: 'Agosto', nota: 'Cargalo hasta el 31/10', estado: 'vence' },
        { numero: '1', mes: 'Septiembre', nota: 'Se carga en noviembre', estado: 'disponible' },
        { numero: '1', mes: 'Octubre', nota: 'Sigue sumando', estado: 'pendiente' }
      ],
      previo: { numero: '1', titulo: 'Junio', nota: 'No utilizado previamente' }
    });
  });

  it('una pastilla con más de un franco que se carga este mes: «Cargalos hasta el …»', () => {
    // Sin el franco del 23/10, los dos de agosto quedan por cargar
    const estado = { ...PLANTA.estado, licencias: PLANTA.estado.licencias.filter((fila) => fila.tipo !== 'franco') };
    assert.deepEqual(resumenDel(PLANTA, { estado }).pastillas.meses[0],
      { numero: '2', mes: 'Agosto', nota: 'Cargalos hasta el 31/10', estado: 'vence' });
  });

  it('una pastilla del mes con todo usado, y un mes sin francos que no va', () => {
    const estado = conLicencias(PLANTA.estado, licencia(100, 'franco', '2026-10-27'));
    const [octubre] = resumenDel(PLANTA, { estado }).pastillas.meses;
    assert.deepEqual(octubre, { numero: '0', mes: 'Agosto', nota: 'Todos usados', estado: 'disponible' });
    // El 02/11: se cargan en noviembre los de septiembre y en diciembre los de octubre. Los de noviembre se cargarían en
    // enero, que todavía no tiene horas: sin francos, no va
    const pastillas = resumenDel(PLANTA, { hoy: '2026-11-02' }).pastillas.meses;
    assert.deepEqual(pastillas.map(({ mes, estado }) => [mes, estado]),
      [['Septiembre', 'vence'], ['Octubre', 'disponible']]);
    assert.equal(pastillas[1].nota, 'Se carga en diciembre');
  });

  it('la médica extraordinaria, en una línea corta', () => {
    assert.equal(resumenDel(PLANTA).extraordinaria, 'Atención médica extraordinaria: sin tope. No usaste en 2026.');
    const tres = conLicencias(PLANTA.estado, licencia(100, 'medica_extraordinaria', '2026-11-10', '2026-11-12'));
    assert.equal(resumenDel(PLANTA, { estado: tres }).extraordinaria,
      'Atención médica extraordinaria: sin tope. Usaste 3 días en 2026.');
    const uno = conLicencias(PLANTA.estado, licencia(100, 'medica_extraordinaria', '2026-11-10'));
    assert.equal(resumenDel(PLANTA, { estado: uno }).extraordinaria,
      'Atención médica extraordinaria: sin tope. Usaste 1 día en 2026.');
  });

  it('los tipos de «Cargar licencia», con lo que queda, sin el uso autorizado', () => {
    // Las comunes primero, sin la clave `extraordinaria`; al final, las dos extraordinarias, marcadas (spec
    // 2026-12-18-mi-espacio-licencia-maternidad, 8.3)
    assert.deepEqual(resumenDel(PLANTA).tipos, [
      { tipo: 'vacaciones', nombre: 'Vacaciones', queda_texto: '33 disponibles · 10 más el 1/1' },
      { tipo: 'franquicia', nombre: 'Franquicia', queda_texto: 'Quedan 25 h de 42' },
      { tipo: 'estudios', nombre: 'Estudios', queda_texto: 'Quedan 9 de 15' },
      { tipo: 'medica', nombre: 'Atención médica', queda_texto: 'Quedan 22 de 25' },
      { tipo: 'familiar', nombre: 'Grupo familiar', queda_texto: 'Quedan 23 de 25' },
      { tipo: 'franco', nombre: 'Franco compensatorio', queda_texto: '1 de agosto · se usa hasta el 30/11' },
      { tipo: 'medica_extraordinaria', nombre: 'Médica extraordinaria', queda_texto: 'Sin tope', extraordinaria: true },
      {
        tipo: 'maternidad', nombre: 'Maternidad', queda_texto: '180 días corridos',
        ayuda_hasta: 'Mi espacio pone el «Hasta»: son 180 días corridos.', extraordinaria: true
      }
    ]);
    for (const opcion of resumenDel(PLANTA).tipos.slice(0, 6)) assert.equal(Object.hasOwn(opcion, 'extraordinaria'), false);
  });

  it('el texto del enlace de las extraordinarias, con sus nombres (spec 2026-12-18-mi-espacio-licencia-maternidad, 8.3)', () => {
    for (const caso of [PLANTA, CONTRATO]) {
      assert.equal(resumenDel(caso).otras_licencias_texto, 'Otras licencias: médica extraordinaria y maternidad',
        caso.persona.vinculo);
    }
    // Sale de los nombres de las opciones marcadas: es lo mismo que la marca
    const { tipos } = resumenDel(PLANTA);
    assert.deepEqual(tipos.filter((opcion) => opcion.extraordinaria === true).map((opcion) => opcion.tipo),
      reglas.TIPOS_EXTRAORDINARIOS);
    // La médica extraordinaria de «El resto» no cambia
    assert.equal(resumenDel(PLANTA).extraordinaria, 'Atención médica extraordinaria: sin tope. No usaste en 2026.');
  });

  it('con «No estudio», ni el tanque ni la opción de estudios', () => {
    const estado = { ...PLANTA.estado, anios: [{ anio: 2026, dias_vacaciones: 20, estudios: null }] };
    const resumen = resumenDel(PLANTA, { estado });
    assert.deepEqual(resumen.tanques.otros.map((tanque) => tanque.clave), ['franquicia', 'medica', 'familiar']);
    assert.ok(!resumen.tipos.some((opcion) => opcion.tipo === 'estudios'));
  });

  it('el franco de la opción: solo lo que se carga este mes', () => {
    const quedaDe = (estado, hoy) => resumenDel(PLANTA, { estado, hoy }).tipos.find((opcion) => opcion.tipo === 'franco').queda_texto;
    assert.equal(quedaDe(PLANTA.estado), '1 de agosto · se usa hasta el 30/11');
    // Sin el franco del 23/10, los dos de agosto: en plural
    const sinFranco = { ...PLANTA.estado, licencias: PLANTA.estado.licencias.filter((fila) => fila.tipo !== 'franco') };
    assert.equal(quedaDe(sinFranco), '2 de agosto · se usan hasta el 30/11');
    // Con los de agosto usados, el de septiembre se carga en noviembre: este mes, ninguno
    const estado = conLicencias(PLANTA.estado, licencia(100, 'franco', '2026-10-27'));
    assert.equal(quedaDe(estado), 'Ninguno para cargar este mes');
    const sinHoras = { ...PLANTA.estado, horasExtras: [] };
    assert.equal(quedaDe(sinHoras), 'Ninguno para cargar este mes');
    // En noviembre se cargan los de septiembre, y se usan hasta el 31/12
    assert.equal(quedaDe(PLANTA.estado, '2026-11-02'), '1 de septiembre · se usa hasta el 31/12');
  });

  it('los faltantes, con su texto neutro', () => {
    // Sin `mes_horas`, el mes de las horas sale de su día: dos meses antes
    const estado = conLicencias(PLANTA.estado, licencia(100, 'franco', '2027-02-01'));
    assert.deepEqual(resumenDel(PLANTA, { estado }).faltantes,
      ['Revisá tus francos de diciembre de 2026: cargaste 1 y no corresponde ninguno.']);
    // Con `mes_horas`, el suyo: el día puede ser de M+2 o de M+3
    const deNoviembre = conLicencias(PLANTA.estado, { ...licencia(100, 'franco', '2027-02-01'), mes_horas: '2026-11' });
    assert.deepEqual(resumenDel(PLANTA, { estado: deNoviembre }).faltantes,
      ['Revisá tus francos de noviembre de 2026: cargaste 1 y no corresponde ninguno.']);
  });

  it('«Hoy y mañana» es el que llega', () => {
    const hoyYManana = {
      ausentes_hoy: [{ nombre: 'Martín Ríos' }], ausentes_manana: [{ nombre: 'Diego Fernández' }],
      proximo_feriado: { fecha: '2026-11-23' }
    };
    assert.deepEqual(resumenDel(PLANTA, { hoyYManana }).hoy_y_manana, hoyYManana);
    assert.deepEqual(resumenDe({ persona: PLANTA.persona, estado: PLANTA.estado, calculo: calculoDe(PLANTA.estado),
      hoy: HOY, feriados: SIN_FERIADOS }).hoy_y_manana, { ausentes_hoy: [], ausentes_manana: [], proximo_feriado: null });
  });
});

describe('el Resumen de CONTRATO', () => {
  it('los tanques: las vacaciones sin la 2024, y las horas a favor de este mes', () => {
    const resumen = resumenDel(CONTRATO);
    assert.deepEqual(resumen.modalidad, { clave: 'contrato', texto: 'Contrato' });
    assert.deepEqual(resumen.tanques.vacaciones, {
      numero: 13, unidad: 'días', pie: 'de 2 licencias', capacidad: 20,
      aria: 'Vacaciones: 13 días hábiles disponibles. Ver tus licencias',
      capas: [
        { clase: 'tinta', n: 5, nombre: 'Licencia 2025', nota: 'Vence el 31/12/2027' },
        { clase: 'medio', n: 8, nombre: 'Licencia 2026', nota: 'La primera mitad' },
        { clase: 'por_habilitar', n: 7, nombre: 'Todavía no', nota: 'Se habilitan el 1/1/2027' }
      ]
    });
    const [horas, ...resto] = resumen.tanques.otros;
    assert.deepEqual(horas, {
      clave: 'horas_a_favor', nombre: 'Horas a favor', numero: '1,5', unidad: 'horas', de: 'de 10,5 en octubre',
      valor: 1.5, total: 10.5, vence: true, pestana: 'horas',
      aria: 'Horas a favor: quedan 1,5 de 10,5 horas en octubre. Ver tus horas extras'
    });
    assert.deepEqual(resto.map(({ clave, numero, de }) => [clave, numero, de]), [
      ['estudios', '7', 'de 10 días'], ['medica', '25', 'de 25 días'], ['familiar', '21', 'de 25 días']
    ]);
  });

  it('las pastillas: las horas a favor de este mes y del siguiente', () => {
    assert.deepEqual(resumenDel(CONTRATO).pastillas, {
      titulo: 'Horas a favor',
      meses: [
        { numero: '1,5', mes: 'Octubre', nota: 'De 10,5, hasta el viernes 30/10', estado: 'vence' },
        { numero: '4', mes: 'Noviembre', nota: 'Octubre sigue sumando', estado: 'pendiente' }
      ],
      previo: { numero: '6,5', titulo: 'Horas acumuladas', nota: 'De meses anteriores' }
    });
  });

  // Spec 2026-11-03-mi-espacio-horas-acumuladas, 10: la pastilla gris del final, sin años
  it('las pastillas: las horas acumuladas, en singular, y sin ninguna, null', () => {
    const conSaldo = (cantidad) => ({
      ...CONTRATO.estado,
      saldos: CONTRATO.estado.saldos.map((s) => (s.concepto === 'horas_no_utilizadas' ? { ...s, cantidad } : s))
    });
    assert.deepEqual(resumenDel(CONTRATO, { estado: conSaldo(1) }).pastillas.previo,
      { numero: '1', titulo: 'Hora acumulada', nota: 'De meses anteriores' });
    assert.equal(resumenDel(CONTRATO, { estado: conSaldo(0) }).pastillas.previo, null);
    // Todas usadas: null, sin negativos
    const usadas = conLicencias(CONTRATO.estado, { ...licencia(100, 'horas_a_favor', '2026-10-28', '2026-10-28', 6.5),
      horas_acumuladas: 6.5 });
    assert.equal(resumenDel(CONTRATO, { estado: usadas }).pastillas.previo, null);
    // En 2027 (sin reinicio el 1/1), las mismas
    assert.deepEqual(resumenDel(CONTRATO, { hoy: '2027-01-15' }).pastillas.previo.titulo, 'Horas acumuladas');
  });

  it('Vence pronto: solo las horas a favor de octubre (de la 2024 no queda nada)', () => {
    const resumen = resumenDel(CONTRATO);
    assert.equal(resumen.marca, true);
    assert.deepEqual(resumen.vence_pronto, [{
      fecha: '2026-10-30', dia: '30', mes: 'oct', titulo: '1,5 horas a favor de octubre',
      texto: 'Vencen el viernes 30/10, en 4 días.', accion: { texto: 'Usarlas', tipo: 'horas_a_favor' }
    }]);
  });

  it('Vence pronto con 1 hora a favor: en singular', () => {
    const estado = conLicencias(CONTRATO.estado, licencia(100, 'horas_a_favor', '2026-10-28', '2026-10-28', 0.5));
    assert.deepEqual(resumenDel(CONTRATO, { estado }).vence_pronto.map(({ titulo, texto, accion }) => [titulo, texto, accion]), [
      ['1 hora a favor de octubre', 'Vence el viernes 30/10, en 4 días.', { texto: 'Usarla', tipo: 'horas_a_favor' }]
    ]);
  });

  it('la lectora no ve a sus compañeros ni audita', () => {
    assert.deepEqual(resumenDel(CONTRATO).persona,
      { nombre: 'Sofía Paz', ve_companeros: false, audita: false, es_superadmin: false });
  });

  it('los tipos de contrato: horas a favor en lugar de franquicia y franco', () => {
    assert.deepEqual(resumenDel(CONTRATO).tipos.map(({ tipo, queda_texto }) => [tipo, queda_texto]), [
      ['vacaciones', '13 disponibles · 7 más el 1/1'], ['estudios', 'Quedan 7 de 10'], ['medica', 'Quedan 25 de 25'],
      ['familiar', 'Quedan 21 de 25'], ['horas_a_favor', 'Quedan 1,5 h en octubre · 6,5 acumuladas'],
      ['medica_extraordinaria', 'Sin tope'], ['maternidad', '180 días corridos']
    ]);
    assert.deepEqual(resumenDel(CONTRATO).tipos.filter((opcion) => opcion.extraordinaria === true).map((opcion) => opcion.tipo),
      ['medica_extraordinaria', 'maternidad']);
  });

  // Spec 2026-11-03-mi-espacio-horas-acumuladas, 5: la opción de horas a favor dice también las acumuladas
  it('la opción de horas a favor: «· 1 acumulada» en singular, «Quedan 0 h …» y, sin acumuladas, como antes', () => {
    const quedaDe = (estado, hoy) => resumenDel(CONTRATO, { estado, hoy }).tipos
      .find((tipo) => tipo.tipo === 'horas_a_favor').queda_texto;
    const conSaldo = (cantidad, estado = CONTRATO.estado) => ({
      ...estado, saldos: estado.saldos.map((s) => (s.concepto === 'horas_no_utilizadas' ? { ...s, cantidad } : s))
    });
    assert.equal(quedaDe(conSaldo(1)), 'Quedan 1,5 h en octubre · 1 acumulada');
    assert.equal(quedaDe(conSaldo(0)), 'Quedan 1,5 h en octubre');
    // Las de octubre usadas: «Quedan 0 h en octubre · 6,5 acumuladas»
    const sinOctubre = conLicencias(CONTRATO.estado, licencia(100, 'horas_a_favor', '2026-10-28', '2026-10-28', 1.5));
    assert.equal(quedaDe(sinOctubre), 'Quedan 0 h en octubre · 6,5 acumuladas');
  });

  it('los avisos de las salidas, al final de los faltantes (spec 2026-10-27-mi-espacio-horas, sección 7)', () => {
    // Una salida del 21/10 con vacaciones cargadas después, y una de más de horas a favor en enero de 2027
    const estado = conLicencias(CONTRATO.estado, licencia(100, 'vacaciones', '2026-10-21'),
      licencia(101, 'horas_a_favor', '2027-01-04', '2027-01-04', 1));
    assert.deepEqual(resumenDel(CONTRATO, { estado }).faltantes, [
      'Revisá tus horas a favor de enero de 2027: cargaste 1 hora y no corresponde ninguna.',
      'Revisá tus horas extras del miércoles 21/10: ese día tenés una licencia de día entero.'
    ]);
    // Sin avisos (un cálculo de antes, sin la clave), solo los faltantes
    const calculo = calculoDe(estado);
    const { avisosDeSalidas: _sinAvisos, ...sinLaClave } = calculo;
    assert.deepEqual(resumenDe({ persona: CONTRATO.persona, estado, calculo: sinLaClave, hoy: HOY, feriados: SIN_FERIADOS })
      .faltantes, ['Revisá tus horas a favor de enero de 2027: cargaste 1 hora y no corresponde ninguna.']);
    // Lo que no es un aviso con su texto no va
    const raros = { ...calculo, avisosDeSalidas: [null, 3, { texto: 5 }, ...calculo.avisosDeSalidas] };
    assert.deepEqual(resumenDe({ persona: CONTRATO.persona, estado, calculo: raros, hoy: HOY, feriados: SIN_FERIADOS })
      .faltantes, resumenDel(CONTRATO, { estado }).faltantes);
  });

  it('sin horas a favor que queden: ni Vence pronto ni el ámbar', () => {
    const estado = conLicencias(CONTRATO.estado, licencia(100, 'horas_a_favor', '2026-10-28', '2026-10-28', 1.5));
    const resumen = resumenDel(CONTRATO, { estado });
    assert.deepEqual(resumen.vence_pronto, []);
    assert.equal(resumen.marca, false);
    assert.equal(resumen.tanques.otros[0].vence, false);
    assert.deepEqual(resumen.pastillas.meses[0], { numero: '0', mes: 'Octubre', nota: 'Todas usadas', estado: 'disponible' });
  });
});

describe('la banda «Titular»', () => {
  const saldosDeVacaciones = (dias) => PLANTA.estado.saldos.map((saldo) =>
    (saldo.concepto === 'vacaciones' && Object.hasOwn(dias, saldo.anio) ? { ...saldo, cantidad: dias[saldo.anio] } : saldo));
  const sinVacaciones = PLANTA.estado.licencias.filter((fila) => fila.tipo !== 'vacaciones');
  // Un cálculo de PLANTA con las ordinarias cambiadas (para las cantidades que el reparto no da con licencias de 10 a 30 días)
  const conOrdinarias = (cambio) => {
    const calculo = calculoDe(PLANTA.estado);
    return { ...calculo, reparto: { ...calculo.reparto, ordinarias: calculo.reparto.ordinarias.map(cambio) } };
  };
  const titularCon = (calculo) => resumenDe({
    persona: PLANTA.persona, estado: PLANTA.estado, calculo, hoy: HOY, feriados: SIN_FERIADOS, hoyYManana: HOY_Y_MANANA
  }).titular;

  it('PLANTA: el día y la modalidad, la frase partida alrededor del número y la bajada, con lo que vence primero', () => {
    assert.deepEqual(resumenDel(PLANTA).titular, {
      encabezado: 'Lunes 26 de octubre, planta permanente', antes: 'Te quedan', cifra: '33', despues: 'días de vacaciones',
      bajada: [
        { texto: '3 vencen el jueves 31/12.', vence: true },
        { texto: '5 ya están cargados para noviembre.', vence: false, anio: 2026 },
        { texto: 'Otros 10 se habilitan el 1/1/2027.', vence: false }
      ]
    });
  });

  it('CONTRATO: sin licencia que venza ni nada cargado, solo lo que se habilita', () => {
    assert.deepEqual(resumenDel(CONTRATO).titular, {
      encabezado: 'Lunes 26 de octubre, contrato', antes: 'Te quedan', cifra: '13', despues: 'días de vacaciones',
      bajada: [{ texto: 'Otros 7 se habilitan el 1/1/2027.', vence: false }]
    });
  });

  it('el encabezado: el día de la semana con mayúscula, el día sin cero, el mes y la modalidad en minúscula', () => {
    const politica = resumenDel(PLANTA, { persona: { ...PLANTA.persona, vinculo: 'planta_politica' } });
    assert.equal(politica.titular.encabezado, 'Lunes 26 de octubre, planta política');
    assert.equal(resumenDel(PLANTA, { hoy: '2026-11-03' }).titular.encabezado, 'Martes 3 de noviembre, planta permanente');

    // La planta transitoria (spec 2026-12-18-planta-transitoria): su texto en el encabezado y en la modalidad; lo demás, lo
    // mismo que la planta permanente
    const transitoria = { ...PLANTA.persona, vinculo: 'planta_transitoria' };
    const deTransitoria = resumenDel(PLANTA, { persona: transitoria });
    const dePermanente = resumenDel(PLANTA);
    assert.deepEqual(deTransitoria.modalidad, { clave: 'planta', texto: 'Planta transitoria' });
    assert.equal(deTransitoria.titular.encabezado, 'Lunes 26 de octubre, planta transitoria');
    for (const clave of ['tanques', 'pastillas', 'tipos', 'vence_pronto']) {
      assert.deepEqual(deTransitoria[clave], dePermanente[clave], clave);
    }
    // Sin arranque, la bienvenida también
    const sinArranque = resumenDel(PLANTA, { persona: transitoria, estado: { ...PLANTA.estado, arranque: null } });
    assert.equal(sinArranque.sin_saldos.encabezado, 'Lunes 26 de octubre, planta transitoria');
  });

  it('con 1 día disponible: «Te queda», en singular', () => {
    const estado = { ...PLANTA.estado, saldos: saldosDeVacaciones({ 2024: 1, 2025: 0, 2026: 0 }), licencias: sinVacaciones };
    assert.deepEqual(resumenDel(PLANTA, { estado }).titular, {
      encabezado: 'Lunes 26 de octubre, planta permanente', antes: 'Te queda', cifra: '1', despues: 'día de vacaciones',
      bajada: [
        { texto: '1 vence el jueves 31/12.', vence: true }, { texto: 'Otros 10 se habilitan el 1/1/2027.', vence: false }
      ]
    });
  });

  it('con 0: «No te quedan días de vacaciones», sin número, y lo que se habilita sin «Otros»', () => {
    // Con el arranque el 01/09, unas vacaciones ya tomadas del 02/09 al 23/10 consumen todo lo habilitado (38 días hábiles)
    const estado = { ...PLANTA.estado, arranque: '2026-09-01', licencias: [...sinVacaciones,
      licencia(100, 'vacaciones', '2026-09-02', '2026-10-23')] };
    const resumen = resumenDel(PLANTA, { estado });
    assert.equal(resumen.tanques.vacaciones.numero, 0);
    assert.deepEqual(resumen.faltantes, []);
    assert.deepEqual(resumen.titular, {
      encabezado: 'Lunes 26 de octubre, planta permanente', antes: 'No te quedan días de vacaciones', cifra: '', despues: '',
      bajada: [{ texto: '10 se habilitan el 1/1/2027.', vence: false }]
    });
  });

  it('1 que vence y 1 cargado: en singular', () => {
    const estado = { ...PLANTA.estado, saldos: saldosDeVacaciones({ 2024: 2 }),
      licencias: [...sinVacaciones, licencia(6, 'vacaciones', '2026-11-03')] };
    assert.deepEqual(resumenDel(PLANTA, { estado }).titular.bajada, [
      { texto: '1 vence el jueves 31/12.', vence: true },
      { texto: '1 ya está cargado para noviembre.', vence: false, anio: 2026 },
      { texto: 'Otros 10 se habilitan el 1/1/2027.', vence: false }
    ]);
  });

  it('los meses y las fechas de la bajada son los de las notas de las capas', () => {
    const conDiciembre = conLicencias(PLANTA.estado, licencia(100, 'vacaciones', '2026-12-14', '2026-12-15'));
    const { tanques, titular } = resumenDel(PLANTA, { estado: conDiciembre });
    assert.equal(tanques.vacaciones.capas.find((capa) => capa.clase === 'cargadas').nota, 'Cargados para noviembre y diciembre');
    assert.deepEqual(titular.bajada.map((oracion) => oracion.texto), [
      '1 vence el jueves 31/12.', '7 ya están cargados para noviembre y diciembre.', 'Otros 10 se habilitan el 1/1/2027.'
    ]);

    // Con el arranque en marzo, la 2026 todavía no habilitó nada: sus dos mitades están por habilitar. Antes del 1/10, la
    // licencia que vence en el año va con el año y sin el ámbar (spec 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.5)
    const marzo = { ...PLANTA.estado, arranque: '2026-03-02', licencias: [] };
    const resumen = resumenDe({
      persona: PLANTA.persona, estado: marzo, calculo: calculoDe(marzo, '2026-03-10'), hoy: '2026-03-10',
      feriados: SIN_FERIADOS, hoyYManana: HOY_Y_MANANA
    });
    assert.deepEqual(resumen.titular, {
      encabezado: 'Martes 10 de marzo, planta permanente', antes: 'Te quedan', cifra: '28', despues: 'días de vacaciones',
      bajada: [
        { texto: '8 vencen el 31/12/2026.', vence: false },
        { texto: 'Otros 20 se habilitan el 1/7/2026 y el 1/1/2027.', vence: false }
      ]
    });
  });

  it('1 por habilitar: «Otro 1 se habilita…» y, con la cifra en 0, «1 se habilita…»', () => {
    const uno = titularCon(conOrdinarias((ordinaria) =>
      (ordinaria.anio === 2026 ? { ...ordinaria, por_habilitar: 1 } : ordinaria)));
    assert.deepEqual(uno.bajada.at(-1), { texto: 'Otro 1 se habilita el 1/1/2027.', vence: false });
    const sinDias = titularCon(conOrdinarias((ordinaria) => ({
      ...ordinaria, disponibles: 0, cargados: 0, por_habilitar: ordinaria.anio === 2026 ? 1 : 0
    })));
    assert.deepEqual(sinDias, {
      encabezado: 'Lunes 26 de octubre, planta permanente', antes: 'No te quedan días de vacaciones', cifra: '', despues: '',
      bajada: [{ texto: '1 se habilita el 1/1/2027.', vence: false }]
    });
  });

  it('sin nada que vence, cargado ni por habilitar, la bajada va vacía', () => {
    const nada = titularCon(conOrdinarias((ordinaria) => ({ ...ordinaria, disponibles: 0, cargados: 0, por_habilitar: 0 })));
    assert.deepEqual(nada.bajada, []);
    assert.equal(nada.antes, 'No te quedan días de vacaciones');
  });

  it('«Perdés …» al final de la bajada, en ámbar, y fuera de lo disponible (spec 2026-10-27-mi-espacio-dias-de-vacaciones)', () => {
    // La persona de la spec: 15 de la 2024, 20 de la 2025 y 10 de la 2026, con 20 días en 2026. Las vacaciones del 21/12 al
    // 10/01 usan 13 de la 2024 y los 2 que quedan ya no se pueden empezar a usar antes del 31/12
    const conCarga = (desde, hasta) => ({ ...PLANTA.estado, saldos: saldosDeVacaciones({ 2024: 15, 2025: 20, 2026: 10 }),
      licencias: [...sinVacaciones, licencia(100, 'vacaciones', desde, hasta)] });
    const cruza = conCarga('2026-12-21', '2027-01-10');
    const resumen = resumenDel(PLANTA, { estado: cruza });
    assert.deepEqual([resumen.titular.antes, resumen.titular.cifra, resumen.titular.despues],
      ['Te quedan', '30', 'días de vacaciones']);
    assert.deepEqual(resumen.titular.bajada, [
      { texto: '13 ya están cargados para diciembre y para enero de 2027.', vence: false, anio: 2026 },
      { texto: 'Otros 10 se habilitan el 1/1/2027.', vence: false },
      { texto: 'Perdés 2 de la 2024 (vencen el 31/12/2026).', vence: true }
    ]);
    // No es una capa de la regla: esos días no se pueden usar
    assert.equal(resumen.tanques.vacaciones.capas.some((capa) => capa.clase === 'vence'), false);
    assert.equal(resumen.tipos.find((opcion) => opcion.tipo === 'vacaciones').queda_texto, '30 disponibles · 10 más el 1/1');
    // Desde el 1/10 «Vence pronto» avisa la licencia que vence en el año, pero no los días que se pierden
    const diciembre = resumenDel(PLANTA, { estado: cruza, hoy: '2026-12-01' });
    assert.equal(diciembre.vence_pronto.some((cosa) => cosa.titulo.includes('licencia 2024')), false);

    // Con las del 14/12 al 18/12, el 21/12 queda libre: los 10 que quedan vencen, y no se pierde nada
    const semana = resumenDel(PLANTA, { estado: conCarga('2026-12-14', '2026-12-18') });
    assert.deepEqual(semana.titular.bajada[0], { texto: '10 vencen el jueves 31/12.', vence: true });
    assert.equal(semana.titular.bajada.some((oracion) => oracion.texto.includes('Perdés')), false);
    // Y el 01/12 «Vence pronto» sí los avisa
    const semanaDiciembre = resumenDel(PLANTA, { estado: conCarga('2026-12-14', '2026-12-18'), hoy: '2026-12-01' });
    assert.equal(semanaDiciembre.vence_pronto.some((cosa) => cosa.titulo === '10 días de la licencia 2024'), true);
  });

  it('sin modalidad, sin arranque o sin un hoy válido, no hay banda', () => {
    const sinModalidad = { ...PLANTA.estado, modalidad: null };
    assert.equal(resumenDel(PLANTA, { estado: sinModalidad, persona: { ...PLANTA.persona, vinculo: null } }).titular, null);
    assert.equal(resumenDel(PLANTA, { estado: { ...PLANTA.estado, arranque: null } }).titular, null);
    assert.equal(resumenDe({ persona: PLANTA.persona, estado: PLANTA.estado, calculo: calculoDe(PLANTA.estado) }).titular, null);
  });
});

describe('Vence pronto, desde el 1/10', () => {
  // Con el arranque el 01/09, la licencia 2024 ya tiene días disponibles en septiembre
  const estado = { ...PLANTA.estado, arranque: '2026-09-01' };

  it('el 30/09 no trae la licencia 2024 ni la franquicia; el 01/10, sí, por fecha (la franquicia antes de la licencia)', () => {
    const titulos = (hoy) => resumenDel(PLANTA, { estado, hoy }).vence_pronto.map((cosa) => cosa.titulo);
    assert.deepEqual(titulos('2026-09-30'), []);
    // Con el arranque el 01/09, las franquicias del 14/09 (7 horas) y del 15/10 (2) descuentan: de las 42 quedan 16
    assert.deepEqual(titulos('2026-10-01'),
      ['1 franco compensatorio de agosto', '16 horas de franquicia', '3 días de la licencia 2024']);
  });

  it('PLANTA tal cual, el 30/09, tampoco', () => {
    assert.ok(!resumenDel(PLANTA, { hoy: '2026-09-30' }).vence_pronto.some((cosa) => cosa.accion.tipo === 'vacaciones'));
  });

  it('sin días disponibles de la licencia que vence, no va', () => {
    const sinDias = { ...PLANTA.estado, saldos: PLANTA.estado.saldos.map((saldo) =>
      (saldo.concepto === 'vacaciones' && saldo.anio === 2024 ? { ...saldo, cantidad: 5 } : saldo)) };
    assert.ok(!resumenDel(PLANTA, { estado: sinDias }).vence_pronto.some((cosa) => cosa.accion.tipo === 'vacaciones'));
  });
});

describe('la franquicia que vence (spec 2026-10-28, 3.6)', () => {
  // PLANTA con otro saldo inicial de franquicias (17 en el caso), y más licencias si hacen falta
  const conSaldo = (horas, ...licencias) => conLicencias({
    ...PLANTA.estado,
    saldos: PLANTA.estado.saldos.map((saldo) => (saldo.concepto === 'franquicias' ? { ...saldo, cantidad: horas } : saldo))
  }, ...licencias);
  const deFranquicia = (resumen) => resumen.vence_pronto.filter((cosa) => cosa.accion?.tipo === 'franquicia');
  const tanqueDe = (resumen) => resumen.tanques.otros.find((tanque) => tanque.clave === 'franquicia');
  // El lunes 28/12/2026: hasta el jueves 31/12 hay 4 días hábiles
  const FIN_DE_ANIO = '2026-12-28';

  it('Vence pronto: lo que queda de las 42 horas, con el botón que abre «Cargar licencia» con la franquicia', () => {
    assert.deepEqual(deFranquicia(resumenDel(PLANTA, { estado: conSaldo(20), hoy: '2026-10-28' })), [{
      fecha: '2026-12-31', dia: '31', mes: 'dic', titulo: '22 horas de franquicia',
      texto: 'Vencen el jueves 31/12, en 64 días.', accion: { texto: 'Cargar franquicia', tipo: 'franquicia' }
    }]);
    // Con 1, en singular
    assert.deepEqual(deFranquicia(resumenDel(PLANTA, { estado: conSaldo(41), hoy: '2026-10-28' }))
      .map(({ titulo, texto }) => [titulo, texto]), [['1 hora de franquicia', 'Vence el jueves 31/12, en 64 días.']]);
  });

  it('Vence pronto: el 30/09 no; el 01/10 sí, y la marca de la pestaña', () => {
    // Sin franco ni días de la licencia que vence: solo la franquicia
    const estado = conSaldo(20, licencia(100, 'franco', '2026-10-27'), licencia(101, 'vacaciones', '2026-12-14', '2026-12-16'));
    const septiembre = resumenDel(PLANTA, { estado, hoy: '2026-09-30' });
    assert.deepEqual(deFranquicia(septiembre), []);
    const octubre = resumenDel(PLANTA, { estado, hoy: '2026-10-01' });
    assert.deepEqual(octubre.vence_pronto.map((cosa) => cosa.titulo), ['22 horas de franquicia']);
    assert.equal(octubre.marca, true);
  });

  it('Vence pronto solo con lo que se puede usar: sin las horas que se pierden, y nada si se pierden todas', () => {
    // El 28/12 con vacaciones el 28 y el 29: de las 22, entran 14
    const conDos = resumenDel(PLANTA, { estado: conSaldo(20, licencia(100, 'vacaciones', '2026-12-28', '2026-12-29')),
      hoy: FIN_DE_ANIO });
    assert.deepEqual(deFranquicia(conDos).map(({ titulo, texto }) => [titulo, texto]),
      [['14 horas de franquicia', 'Vencen el jueves 31/12, en 3 días.']]);
    // Sin ningún día libre, ninguna
    const sinDias = resumenDel(PLANTA, { estado: conSaldo(20, licencia(100, 'vacaciones', '2026-12-28', '2026-12-31')),
      hoy: FIN_DE_ANIO });
    assert.deepEqual(deFranquicia(sinDias), []);
    // Sin horas que queden, tampoco
    assert.deepEqual(deFranquicia(resumenDel(PLANTA, { estado: conSaldo(42), hoy: '2026-10-28' })), []);
  });

  it('en contrato, nunca: ni en Vence pronto ni en «El resto»', () => {
    for (const hoy of ['2026-10-01', '2026-10-26', '2026-12-01', '2026-12-31']) {
      const resumen = resumenDel(CONTRATO, { hoy });
      assert.deepEqual(deFranquicia(resumen), [], hoy);
      assert.equal(tanqueDe(resumen), undefined, hoy);
    }
  });

  it('«El resto»: las horas que se pierden debajo de «Franquicias», y lo que queda es lo de siempre', () => {
    const conDos = resumenDel(PLANTA, { estado: conSaldo(20, licencia(100, 'vacaciones', '2026-12-28', '2026-12-29')),
      hoy: FIN_DE_ANIO });
    assert.equal(tanqueDe(conDos).perdidas_texto, 'Perdés 8 horas (vencen el 31/12/2026).');
    assert.deepEqual([tanqueDe(conDos).valor, tanqueDe(conDos).numero], [22, '22']);
    // Con 1, en singular: quedan 15 y entran 14
    const conUna = resumenDel(PLANTA, { estado: conSaldo(27, licencia(100, 'vacaciones', '2026-12-28', '2026-12-29')),
      hoy: FIN_DE_ANIO });
    assert.equal(tanqueDe(conUna).perdidas_texto, 'Perdés 1 hora (vence el 31/12/2026).');
    // Sin días libres, todas
    const sinDias = resumenDel(PLANTA, { estado: conSaldo(20, licencia(100, 'vacaciones', '2026-12-28', '2026-12-31')),
      hoy: FIN_DE_ANIO });
    assert.equal(tanqueDe(sinDias).perdidas_texto, 'Perdés 22 horas (vencen el 31/12/2026).');
    // Sin nada que se pierda, ''; los demás tanques no lo llevan
    const resumen = resumenDel(PLANTA, { estado: conSaldo(20), hoy: FIN_DE_ANIO });
    assert.equal(tanqueDe(resumen).perdidas_texto, '');
    for (const tanque of resumen.tanques.otros.filter((otro) => otro.clave !== 'franquicia')) {
      assert.equal(Object.hasOwn(tanque, 'perdidas_texto'), false, tanque.clave);
    }
    sinHuecos(conDos);
  });

  it('un cálculo sin la franquicia (o de antes) no la muestra ni tira', () => {
    const estado = conSaldo(20);
    const { franquicia: _sinLaClave, ...calculo } = calculoDe(estado, '2026-10-28');
    for (const otro of [calculo, { ...calculo, franquicia: null }, { ...calculo, franquicia: 'x' },
      { ...calculo, franquicia: { disponibles: 'x', perdidas: NaN } }]) {
      const resumen = resumenDe({ persona: PLANTA.persona, estado, calculo: otro, hoy: '2026-10-28', feriados: SIN_FERIADOS });
      assert.deepEqual(deFranquicia(resumen), []);
      assert.equal(tanqueDe(resumen).perdidas_texto, '');
      sinHuecos(resumen);
    }
  });
});

describe('las horas de franquicia de cada año (spec 2026-12-18-planta-transitoria)', () => {
  // PLANTA con otras horas de franquicia en su fila de 2026: lleva 17 usadas en 2026, las de su saldo inicial
  const conHorasDelAnio = (horas) => ({
    ...PLANTA.estado, anios: [{ anio: 2026, dias_vacaciones: 20, estudios: 'universitario', horas_franquicia: horas }]
  });

  it('el tanque, «Cargar licencia» y Vence pronto, con las del año', () => {
    const resumen = resumenDel(PLANTA, { estado: conHorasDelAnio(30) });
    assert.deepEqual(resumen.tanques.otros[0], {
      clave: 'franquicia', nombre: 'Franquicias', numero: '13', unidad: 'horas', de: 'de 30 horas', valor: 13, total: 30,
      vence: false, pestana: 'licencias', aria: 'Franquicias: quedan 13 de 30 horas. Ver tus licencias', perdidas_texto: ''
    });
    assert.equal(resumen.tipos.find((tipo) => tipo.tipo === 'franquicia').queda_texto, 'Quedan 13 h de 30');
    assert.ok(resumen.vence_pronto.some((cosa) => cosa.titulo === '13 horas de franquicia'));
  });

  // Review Focus 4: menos horas que las usadas
  it('menos horas que las usadas: el tanque en 0 y el faltante', () => {
    const estado = conHorasDelAnio(10);
    assert.doesNotThrow(() => resumenDel(PLANTA, { estado }));
    const resumen = resumenDel(PLANTA, { estado });
    const [tanque] = resumen.tanques.otros;
    assert.equal(tanque.numero, '0');
    assert.equal(tanque.valor, 0);
    assert.equal(tanque.total, 10);
    assert.equal(tanque.de, 'de 10 horas');
    assert.ok(resumen.faltantes.includes('Revisá tus franquicias de 2026: suman 17 horas y el tope es 10.'));
  });

  it('con una sola hora, en singular', () => {
    const estado = {
      ...conHorasDelAnio(1), saldos: PLANTA.estado.saldos.filter((saldo) => saldo.concepto !== 'franquicias')
    };
    const [tanque] = resumenDel(PLANTA, { estado }).tanques.otros;
    assert.equal(tanque.de, 'de 1 hora');
    assert.ok(tanque.aria.endsWith('de 1 hora. Ver tus licencias'), tanque.aria);
  });
});

describe('Vence pronto sin días libres en el mes (spec 2026-10-28, 3.7)', () => {
  // El franco de PLANTA que se carga en diciembre sale de las 10,5 horas extras de octubre. Su día va del martes 01/12 al
  // domingo 31/01/2027: sin ningún día libre en toda la ventana, no hay botón
  const FRANCO_SIN_DIAS = Object.freeze({
    fecha: '2026-12-31', dia: '31', mes: 'dic', titulo: '1 franco compensatorio de octubre',
    texto: 'Cargalo hasta el jueves 31/12, en 30 días. Se usa hasta el 31/01/2027.', accion: null,
    sin_dias_libres: 'No te quedan días libres hasta el 31/01/2027 para usarlo.'
  });
  const delMes = (resumen, titulo) => resumen.vence_pronto.find((cosa) => cosa.titulo === titulo);
  const francoDe = (resumen) => delMes(resumen, '1 franco compensatorio de octubre');
  // Con feriados de la tabla: el cálculo y el Resumen con los mismos
  const resumenConFeriados = (estado, hoy, feriados) => resumenDe({
    persona: PLANTA.persona, estado, calculo: calcular(estado, { hoy, feriados }), hoy, feriados, hoyYManana: HOY_Y_MANANA
  });

  it('con vacaciones que tapan todo diciembre y enero, el franco sigue, sin el botón y con por qué', () => {
    const estado = conLicencias(PLANTA.estado, licencia(100, 'vacaciones', '2026-12-01', '2027-01-31'));
    const resumen = resumenDel(PLANTA, { estado, hoy: '2026-12-01' });
    // La franquicia y los días de la licencia 2024 ya no se pueden usar: solo queda el franco, y prende la marca
    assert.deepEqual(resumen.vence_pronto, [FRANCO_SIN_DIAS]);
    assert.deepEqual(Object.keys(resumen.vence_pronto[0]),
      ['fecha', 'dia', 'mes', 'titulo', 'texto', 'accion', 'sin_dias_libres']);
    assert.equal(resumen.marca, true);
    sinHuecos(resumen);
  });

  it('con solo diciembre tapado, enero tiene días libres: el botón sigue', () => {
    const estado = conLicencias(PLANTA.estado, licencia(100, 'vacaciones', '2026-12-01', '2026-12-31'));
    const franco = francoDe(resumenDel(PLANTA, { estado, hoy: '2026-12-01' }));
    assert.deepEqual(franco.accion, { texto: 'Cargarlo', tipo: 'franco' });
    assert.deepEqual(Object.keys(franco), ['fecha', 'dia', 'mes', 'titulo', 'texto', 'accion']);
  });

  it('un día libre de la ventana, aunque ya pasó, alcanza para que siga el botón', () => {
    // El martes 01/12 quedó libre, y hoy es el 15/12
    const estado = conLicencias(PLANTA.estado, licencia(100, 'vacaciones', '2026-12-02', '2027-01-31'));
    const franco = francoDe(resumenDel(PLANTA, { estado, hoy: '2026-12-15' }));
    assert.deepEqual(franco.accion, { texto: 'Cargarlo', tipo: 'franco' });
    assert.deepEqual(Object.keys(franco), ['fecha', 'dia', 'mes', 'titulo', 'texto', 'accion']);
    assert.equal(franco.texto, 'Cargalo hasta el jueves 31/12, en 16 días. Se usa hasta el 31/01/2027.');
  });

  it('ese día no cuenta si es feriado o lo ocupa otra licencia, de cualquier tipo y de cualquier modalidad', () => {
    const tapado = conLicencias(PLANTA.estado, licencia(100, 'vacaciones', '2026-12-02', '2027-01-31'));
    const hoy = '2026-12-15';
    const conFeriado = francoDe(resumenConFeriados(tapado, hoy, new Set(['2026-12-01'])));
    assert.deepEqual([conFeriado.accion, conFeriado.sin_dias_libres], [null, FRANCO_SIN_DIAS.sin_dias_libres]);
    // Un feriado de enero no tapa el día libre de diciembre
    assert.deepEqual(francoDe(resumenConFeriados(tapado, hoy, new Set(['2027-01-04']))).accion,
      { texto: 'Cargarlo', tipo: 'franco' });
    // Una franquicia de 2 horas, y unas horas a favor que en planta no cuentan pero ocupan su día
    for (const otra of [licencia(101, 'franquicia', '2026-12-01', '2026-12-01', 2),
      licencia(101, 'horas_a_favor', '2026-12-01', '2026-12-01', 2)]) {
      const franco = francoDe(resumenDel(PLANTA, { estado: conLicencias(tapado, otra), hoy }));
      assert.deepEqual([franco.accion, franco.sin_dias_libres], [null, FRANCO_SIN_DIAS.sin_dias_libres], otra.tipo);
    }
  });

  it('con dos francos, «usarlos»', () => {
    // 14 horas extras en octubre: dos francos para cargar en diciembre
    const estado = conLicencias({
      ...PLANTA.estado,
      horasExtras: [...PLANTA.estado.horasExtras.filter((fila) => fila.fecha < '2026-10-01'),
        { id: 20, fecha: '2026-10-06', desde: '14:00', hasta: '21:00' },
        { id: 21, fecha: '2026-10-13', desde: '14:00', hasta: '21:00' }]
    }, licencia(100, 'vacaciones', '2026-12-01', '2027-01-31'));
    const franco = delMes(resumenDel(PLANTA, { estado, hoy: '2026-12-01' }), '2 francos compensatorios de octubre');
    assert.deepEqual([franco.texto, franco.accion, franco.sin_dias_libres], [
      'Cargalos hasta el jueves 31/12, en 30 días. Se usan hasta el 31/01/2027.', null,
      'No te quedan días libres hasta el 31/01/2027 para usarlos.'
    ]);
  });

  it('las horas a favor de contrato: «usarlas», y «usarla» con 1 hora, como el botón', () => {
    // Todos los días hábiles de octubre tapados, con las licencias de CONTRATO (el 09, del 13 al 15, el 20 y el 30) y otras
    const tapadoMenos = (...otras) => conLicencias(CONTRATO.estado, licencia(100, 'vacaciones', '2026-10-01', '2026-10-08'),
      licencia(101, 'vacaciones', '2026-10-12', '2026-10-12'), licencia(102, 'vacaciones', '2026-10-16', '2026-10-19'),
      licencia(103, 'vacaciones', '2026-10-21', '2026-10-26'), licencia(104, 'vacaciones', '2026-10-28', '2026-10-29'), ...otras);
    assert.deepEqual(resumenDel(CONTRATO, { estado: tapadoMenos(licencia(105, 'vacaciones', '2026-10-27')) }).vence_pronto, [{
      fecha: '2026-10-30', dia: '30', mes: 'oct', titulo: '1,5 horas a favor de octubre',
      texto: 'Vencen el viernes 30/10, en 4 días.', accion: null,
      sin_dias_libres: 'No te quedan días libres este mes para usarlas.'
    }]);
    // Media hora a favor el 27/10: queda 1
    const conMedia = tapadoMenos(licencia(105, 'horas_a_favor', '2026-10-27', '2026-10-27', 0.5));
    assert.deepEqual(resumenDel(CONTRATO, { estado: conMedia }).vence_pronto
      .map(({ titulo, accion, sin_dias_libres: sinDias }) => [titulo, accion, sinDias]),
    [['1 hora a favor de octubre', null, 'No te quedan días libres este mes para usarla.']]);
    // Con el martes 27/10 libre, el botón de siempre
    assert.deepEqual(resumenDel(CONTRATO, { estado: tapadoMenos() }).vence_pronto[0].accion,
      { texto: 'Usarlas', tipo: 'horas_a_favor' });
  });
});

describe('sin modalidad y sin arranque', () => {
  it('sin modalidad: el mensaje, sin tanques ni nada para cargar', () => {
    const estado = { ...PLANTA.estado, modalidad: null };
    const resumen = resumenDel(PLANTA, { estado, persona: { ...PLANTA.persona, vinculo: null } });
    assert.equal(resumen.modalidad, null);
    assert.equal(resumen.mensaje, MENSAJES_MI_ESPACIO.sinModalidad);
    assert.equal(resumen.abrir_saldos, false);
    assert.equal(resumen.tanques, null);
    assert.equal(resumen.pastillas, null);
    assert.deepEqual(resumen.vence_pronto, []);
    assert.deepEqual(resumen.tipos, []);
    assert.equal(resumen.otras_licencias_texto, '');
    assert.equal(resumen.marca, false);
    assert.equal(resumen.al_texto, 'Al lunes 26/10/2026');
  });

  it('con modalidad y sin arranque: abrir «Mis vacaciones y saldos»', () => {
    const estado = { ...PLANTA.estado, arranque: null };
    const resumen = resumenDel(PLANTA, { estado });
    assert.deepEqual(resumen.modalidad, { clave: 'planta', texto: 'Planta permanente' });
    assert.equal(resumen.abrir_saldos, true);
    assert.equal(resumen.mensaje, MENSAJES_MI_ESPACIO.sinArranque);
    assert.equal(resumen.tanques, null);
    assert.deepEqual(resumen.tipos, []);
    assert.equal(resumen.otras_licencias_texto, '');
  });

  it('con arranque, no se abre', () => {
    assert.equal(resumenDel(CONTRATO).abrir_saldos, false);
  });

  // Spec 2026-11-04-mi-espacio-sin-saldos, 5: la bienvenida, solo sin arranque; todo lo demás, como antes
  it('sin arranque, la bienvenida, y sigue todo lo de antes', () => {
    const hoyYManana = { ...HOY_Y_MANANA, eventos: [] };
    const resumen = resumenDel(PLANTA, { estado: { ...PLANTA.estado, arranque: null }, hoyYManana });
    assert.deepEqual(resumen.sin_saldos, {
      encabezado: 'Lunes 26 de octubre, planta permanente',
      saludo: 'Hola, Laura',
      texto: 'Para usar todas las funcionalidades de Mi espacio, primero tenés que cargar tus saldos. Mientras tanto, podés usar la Agenda.'
    });
    assert.equal(resumen.abrir_saldos, true);
    assert.equal(resumen.mensaje, MENSAJES_MI_ESPACIO.sinArranque);
    assert.equal(resumen.tanques, null);
    assert.equal(resumen.titular, null);
    assert.deepEqual(resumen.tipos, []);
    assert.deepEqual(resumen.hoy_y_manana, hoyYManana);

    const deContrato = resumenDel(CONTRATO, { estado: { ...CONTRATO.estado, arranque: null } });
    assert.deepEqual(deContrato.sin_saldos, {
      encabezado: 'Lunes 26 de octubre, contrato',
      saludo: 'Hola, Sofía',
      texto: 'Para usar todas las funcionalidades de Mi espacio, primero tenés que cargar tus saldos. Mientras tanto, podés usar la Agenda.'
    });
  });

  it('el saludo es el primer nombre; sin un nombre, «Hola»', () => {
    const estado = { ...PLANTA.estado, arranque: null };
    const conNombre = (nombre) => resumenDel(PLANTA, { estado, persona: { ...PLANTA.persona, nombre_completo: nombre } }).sin_saldos.saludo;
    assert.equal(conNombre('Ana'), 'Hola, Ana');
    assert.equal(conNombre('  Ana   María  Díaz '), 'Hola, Ana');
    for (const sinNombre of ['', '   ', null, undefined, 7]) assert.equal(conNombre(sinNombre), 'Hola');
  });

  it('sin un hoy válido, sin modalidad o con arranque, no hay bienvenida', () => {
    const sinArranque = { ...PLANTA.estado, arranque: null };
    const sinHoy = resumenDe({ persona: PLANTA.persona, estado: sinArranque, calculo: calculoDe(sinArranque) });
    assert.equal(Object.hasOwn(sinHoy, 'sin_saldos'), false);
    assert.equal(sinHoy.abrir_saldos, true);
    const sinModalidad = resumenDel(PLANTA, { estado: { ...sinArranque, modalidad: null }, persona: { ...PLANTA.persona, vinculo: null } });
    assert.equal(Object.hasOwn(sinModalidad, 'sin_saldos'), false);
    assert.equal(Object.hasOwn(resumenDel(PLANTA), 'sin_saldos'), false);
    assert.equal(Object.hasOwn(resumenDel(CONTRATO), 'sin_saldos'), false);
  });

  it('con arranque, el encabezado de la frase no cambia', () => {
    assert.equal(resumenDel(PLANTA).titular.encabezado, 'Lunes 26 de octubre, planta permanente');
    assert.equal(resumenDel(CONTRATO).titular.encabezado, 'Lunes 26 de octubre, contrato');
  });
});

describe('sin arranque, las pestañas dicen qué falta (spec 2026-11-04-mi-espacio-sin-saldos, 5)', () => {
  const sinArranque = (caso) => ({ ...caso.estado, arranque: null });

  it('la lista de licencias', () => {
    for (const caso of [PLANTA, CONTRATO]) {
      const lista = filasDel(caso, { estado: sinArranque(caso) });
      assert.deepEqual(lista.sin_saldos, { texto: 'Para usar Licencias, primero tenés que cargar tus saldos.' });
      assert.equal(lista.saldo_inicial, null);
    }
  });

  it('la tabla de horas extras', () => {
    for (const caso of [PLANTA, CONTRATO]) {
      const tabla = tablaDel(caso, { estado: sinArranque(caso) });
      assert.deepEqual(tabla.sin_saldos, { texto: 'Para usar Horas extras, primero tenés que cargar tus saldos.' });
    }
  });

  it('con arranque o sin modalidad, sin la clave', () => {
    for (const caso of [PLANTA, CONTRATO]) {
      assert.equal(Object.hasOwn(filasDel(caso), 'sin_saldos'), false);
      assert.equal(Object.hasOwn(tablaDel(caso), 'sin_saldos'), false);
      const sinNada = { ...caso.estado, arranque: null, modalidad: null };
      assert.equal(Object.hasOwn(filasDel(caso, { estado: sinNada }), 'sin_saldos'), false);
      assert.equal(Object.hasOwn(tablaDel(caso, { estado: sinNada }), 'sin_saldos'), false);
    }
  });

  it('con un año o un hoy que no sirven, sin la clave', () => {
    const estado = sinArranque(PLANTA);
    assert.equal(Object.hasOwn(filasDeLicencias(estado, calculoDe(estado), { anio: 'x', persona: PLANTA.persona }), 'sin_saldos'), false);
    assert.equal(Object.hasOwn(tablaDeHorasExtras(estado, calculoDe(estado), { anio: 'x' }), 'sin_saldos'), false);
  });
});

describe('la lista de licencias', () => {
  it('PLANTA en 2026: los años, los filtros y el orden', () => {
    const lista = filasDel(PLANTA);
    assert.deepEqual(Object.keys(lista), ['anio', 'anios', 'filtros', 'licencias', 'saldo_inicial', 'otros_anios']);
    assert.equal(lista.anio, 2026);
    assert.deepEqual(lista.anios, [2024, 2025, 2026, 2027]);
    assert.deepEqual(lista.filtros.map(({ tipo, cantidad }) => [tipo, cantidad]),
      [['todas', 6], ['vacaciones', 1], ['franquicia', 2], ['estudios', 1], ['medica', 1], ['franco', 1]]);
    assert.deepEqual(lista.filtros.map((filtro) => filtro.nombre),
      ['Todas', 'Vacaciones', 'Franquicias', 'Estudios', 'Atención médica', 'Francos']);
    assert.deepEqual(lista.licencias.map((fila) => fila.id), [6, 5, 4, 3, 2, 1]);
  });

  it('la primera fila, entera: las vacaciones de noviembre', () => {
    assert.deepEqual(filasDel(PLANTA).licencias[0], {
      id: 6, tipo: 'vacaciones', tipo_nombre: 'Vacaciones', desde: '2026-11-03', hasta: '2026-11-09', horas: null,
      fechas_texto: '03/11 al 09/11/2026', cantidad_texto: '5 días hábiles de 7 corridos', proxima: true,
      de_licencias_texto: 'De la licencia 2024.', antes_del_arranque: false, fuera_de_la_modalidad: false,
      no_cuenta_texto: '', nota: null, mostrar: true, mostrar_texto: 'Tus compañeros ven «Laura Gómez no está».',
      configuracion: null, puede_borrar: true, solo_hasta: false, fechas_fijas: false, en_configuracion: null,
      restituciones: []
    });
  });

  it('un franco de la modalidad dice de qué mes son sus horas, y si borrarlo ya no se puede deshacer', () => {
    // El franco del 23/10 no tiene `mes_horas`: sale del mes de su día menos dos. Hoy es 26/10: octubre todavía no terminó
    const delFranco = (estado, hoy, anio) => filasDel(PLANTA, { estado, hoy, anio }).licencias.find((fila) => fila.id === 100);
    const sinMes = filasDel(PLANTA).licencias.find((fila) => fila.id === 5);
    assert.deepEqual([sinMes.de_licencias_texto, sinMes.borrar_aviso], ['Por las horas extras de agosto de 2026.', '']);
    // Un franco de enero cargado en diciembre, de las horas de octubre. Hoy 15/12: se carga hasta el 31/12, sin aviso
    const estado = conLicencias(PLANTA.estado, { ...licencia(100, 'franco', '2027-01-20'), mes_horas: '2026-10' });
    const enDiciembre = delFranco(estado, '2026-12-15', 2027);
    assert.deepEqual([enDiciembre.de_licencias_texto, enDiciembre.borrar_aviso],
      ['Por las horas extras de octubre de 2026.', '']);
    // Hoy 05/01/2027: el plazo para cargarlo terminó el 31/12/2026
    const enEnero = delFranco(estado, '2027-01-05', 2027);
    assert.equal(enEnero.de_licencias_texto, 'Por las horas extras de octubre de 2026.');
    assert.equal(enEnero.borrar_aviso, 'Si lo borrás, no se puede volver a cargar: el plazo para cargarlo fue hasta el '
      + '31/12/2026. Para cambiar el día, corregilo.');
    // El último día del plazo todavía se puede volver a cargar
    assert.equal(delFranco(estado, '2026-12-31', 2027).borrar_aviso, '');
    // El mes lo dice `mes_horas`, no el día: un franco del 29/01 cargado en diciembre, de las horas de octubre, mirado el 01/02
    const deOctubre = conLicencias(PLANTA.estado, { ...licencia(100, 'franco', '2027-01-29'), mes_horas: '2026-10' });
    assert.equal(delFranco(deOctubre, '2027-02-01', 2027).borrar_aviso.endsWith('31/12/2026. Para cambiar el día, corregilo.'), true);
  });

  it('las filas de otros tipos no traen borrar_aviso, y un franco fuera de la modalidad, ningún texto de franco', () => {
    for (const fila of filasDel(PLANTA).licencias.filter((otra) => otra.tipo !== 'franco')) {
      assert.equal(Object.hasOwn(fila, 'borrar_aviso'), false, fila.tipo);
      assert.ok(!fila.de_licencias_texto.startsWith('Por las horas extras'), fila.tipo);
    }
    // Un franco de una persona de contrato (pasada a otra modalidad) no cuenta: sin texto
    const estado = conLicencias(CONTRATO.estado, licencia(100, 'franco', '2026-10-23'));
    const franco = filasDel(CONTRATO, { estado }).licencias.find((fila) => fila.id === 100);
    assert.equal(franco.fuera_de_la_modalidad, true);
    assert.deepEqual([franco.de_licencias_texto, franco.borrar_aviso], ['', '']);
  });

  it('las fechas y las cantidades de cada fila', () => {
    assert.deepEqual(filasDel(PLANTA).licencias.map((fila) => [fila.fechas_texto, fila.cantidad_texto, fila.proxima]), [
      ['03/11 al 09/11/2026', '5 días hábiles de 7 corridos', true],
      ['Vie 23/10/2026', '1 día', false],
      ['Jue 15/10/2026', '2 horas', false],
      ['01/10 al 02/10/2026', '2 días hábiles', false],
      ['21/09 al 23/09/2026', '3 días hábiles', false],
      ['Lun 14/09/2026', '7 horas, el día entero', false]
    ]);
    const contrato = filasDel(CONTRATO).licencias;
    assert.deepEqual(contrato.map((fila) => [fila.fechas_texto, fila.cantidad_texto]), [
      ['Vie 30/10/2026', '1 día hábil'], ['Mar 20/10/2026', '2 horas'], ['13/10 al 15/10/2026', '3 días hábiles'],
      ['Vie 09/10/2026', '7 horas, el día entero']
    ]);
    assert.equal(contrato[0].tipo_nombre, 'Atención del grupo familiar');
  });

  it('lo anterior al saldo inicial queda como historia', () => {
    const filas = filasDel(PLANTA).licencias;
    const franquicia = filas.find((fila) => fila.id === 4);
    assert.equal(franquicia.antes_del_arranque, true);
    assert.equal(franquicia.no_cuenta_texto, 'Antes del saldo inicial: no descuenta');
    assert.deepEqual(filas.filter((fila) => fila.antes_del_arranque).map((fila) => fila.id), [4, 3, 2, 1]);
    // El franco no tiene saldo inicial: cuenta aunque sea anterior
    assert.equal(filas.find((fila) => fila.id === 5).antes_del_arranque, false);
  });

  it('una licencia que cruza el arranque cuenta', () => {
    const estado = conLicencias(PLANTA.estado, licencia(100, 'medica', '2026-10-19', '2026-10-27'));
    const cruza = filasDel(PLANTA, { estado }).licencias.find((fila) => fila.id === 100);
    assert.equal(cruza.antes_del_arranque, false);
    assert.equal(cruza.cantidad_texto, '7 días hábiles de 9 corridos');
  });

  it('con los feriados: una licencia posterior al arranque cuyo día pasó a ser feriado no es historia', () => {
    const feriados = new Set(['2026-11-10', '2026-11-17']);
    const estado = conLicencias(PLANTA.estado, licencia(100, 'medica', '2026-11-10'),
      licencia(101, 'familiar', '2026-11-16', '2026-11-18'));
    const filas = filasDeLicencias(estado, calcular(estado, { hoy: HOY, feriados }),
      { anio: 2026, hoy: HOY, persona: PLANTA.persona, feriados }).licencias;
    const feriado = filas.find((fila) => fila.id === 100);
    assert.deepEqual([feriado.antes_del_arranque, feriado.no_cuenta_texto, feriado.cantidad_texto],
      [false, '', '1 día corrido, 0 hábiles']);
    assert.equal(filas.find((fila) => fila.id === 101).cantidad_texto, '2 días hábiles de 3 corridos');
  });

  it('las vacaciones de dos licencias', () => {
    // Con la 2024 en 3, las del 03/11 al 09/11 toman 3 de la 2024 y 2 de la 2025
    const estado = { ...PLANTA.estado, saldos: PLANTA.estado.saldos.map((saldo) =>
      (saldo.concepto === 'vacaciones' && saldo.anio === 2024 ? { ...saldo, cantidad: 3 } : saldo)) };
    assert.equal(filasDel(PLANTA, { estado }).licencias[0].de_licencias_texto,
      'De las licencias 2024 (3 días) y 2025 (2 días).');
  });

  it('«Tus compañeros ven…»: solo administración, en las de día entero que no terminaron y con «Mostrar»', () => {
    const estado = conLicencias(PLANTA.estado,
      { ...licencia(100, 'medica', '2026-11-16', '2026-11-17'), mostrar: 0, nota: 'Control' },
      licencia(101, 'franquicia', '2026-11-18', '2026-11-18', 3),
      licencia(102, 'franquicia', '2026-11-19', '2026-11-19', 7));
    const filas = filasDel(PLANTA, { estado }).licencias;
    const de = (id) => filas.find((fila) => fila.id === id);
    assert.equal(de(100).mostrar, false);
    assert.equal(de(100).mostrar_texto, '');
    assert.equal(de(100).nota, 'Control');
    assert.equal(de(101).mostrar_texto, '');
    assert.equal(de(102).mostrar_texto, 'Tus compañeros ven «Laura Gómez no está».');
    // Con el nombre corto de contextoDe (spec 2026-10-28-mi-espacio-agenda-onda, 5.1), el nombre como lo ven los demás; sin
    // él, el completo (como arriba)
    const conCorto = filasDel(PLANTA, { estado, persona: { ...PLANTA.persona, nombre_corto: 'Laura' } }).licencias;
    assert.equal(conCorto.find((fila) => fila.id === 102).mostrar_texto, 'Tus compañeros ven «Laura no está».');
    // La del 23/10 ya pasó
    assert.equal(de(5).mostrar_texto, '');
    // La lectora no tiene la casilla
    assert.ok(filasDel(CONTRATO).licencias.every((fila) => fila.mostrar_texto === ''));
  });

  it('lo de Configuración sale de los vínculos', () => {
    const vinculos = new Map([[6, {
      configuracion: { texto: 'También en Configuración → Licencias.', insignia: 'Creada' },
      puede_borrar: false, solo_hasta: true, fechas_fijas: false
    }]]);
    const [primera, segunda] = filasDel(PLANTA, { vinculos }).licencias;
    assert.deepEqual(
      [primera.configuracion, primera.puede_borrar, primera.solo_hasta, primera.fechas_fijas],
      [{ texto: 'También en Configuración → Licencias.', insignia: 'Creada' }, false, true, false]);
    assert.deepEqual([segunda.configuracion, segunda.puede_borrar, segunda.solo_hasta, segunda.fechas_fijas],
      [null, true, false, false]);
  });

  // Lo que necesita el formulario para corregir una creada: la persona a cargo que ya tiene y el id de su licencia de
  // Configuración (el excluir del aviso de los días sin auditor)
  it('la persona a cargo y el id de Configuración de una creada salen de los vínculos', () => {
    const vinculos = new Map([
      [6, { configuracion: null, puede_borrar: true, en_configuracion: { licencia_id: 40, autorizado_id: 3 } }],
      [5, { configuracion: null, puede_borrar: true, en_configuracion: { licencia_id: 41, autorizado_id: null } }],
      [4, { configuracion: null, puede_borrar: true, en_configuracion: null }]
    ]);
    const filas = filasDel(PLANTA, { vinculos }).licencias;
    assert.deepEqual(filas.slice(0, 4).map((fila) => fila.en_configuracion),
      [{ licencia_id: 40, autorizado_id: 3 }, { licencia_id: 41, autorizado_id: null }, null, null]);
  });

  it('el saldo inicial, en el año del arranque', () => {
    assert.deepEqual(filasDel(PLANTA).saldo_inicial, {
      fecha: '2026-10-26', titulo: 'Saldo inicial 2026', cargado_texto: 'Cargado el 26/10/2026',
      texto: 'Antes de empezar con Mi espacio: de vacaciones, quedaban 8 días de la licencia 2024, 20 de la 2025 y 10 de '
        + 'la 2026. En 2026 ya habías usado 17 horas de franquicia, 6 días de estudios, 3 de atención médica y 2 de atención '
        + 'del grupo familiar.'
    });
    assert.equal(filasDel(CONTRATO).saldo_inicial.texto,
      'Antes de empezar con Mi espacio: de vacaciones, quedaban 5 días de la licencia 2025 y 8 de la 2026. En 2026 ya '
      + 'habías usado 3 días de estudios y 3 de atención del grupo familiar. Tenías 6,5 horas acumuladas.');
    assert.equal(filasDel(PLANTA, { anio: 2025 }).saldo_inicial, null);
  });

  it('el saldo inicial sin nada usado y con un solo día', () => {
    const estado = {
      ...PLANTA.estado,
      saldos: [{ concepto: 'vacaciones', anio: 2025, cantidad: 1 }, { concepto: 'medica', anio: 2026, cantidad: 0 }]
    };
    assert.equal(filasDel(PLANTA, { estado }).saldo_inicial.texto,
      'Antes de empezar con Mi espacio: de vacaciones, quedaba 1 día de la licencia 2025.');
    assert.equal(filasDel(PLANTA, { estado: { ...PLANTA.estado, saldos: [] } }).saldo_inicial.texto,
      'Antes de empezar con Mi espacio: de vacaciones, no te quedaba ningún día.');
  });

  it('otro año: sus filas y sus filtros (una que cruza el 31/12 va en los dos)', () => {
    const estado = conLicencias(PLANTA.estado, licencia(100, 'vacaciones', '2026-12-28', '2027-01-05'));
    const de2027 = filasDel(PLANTA, { estado, anio: 2027 });
    assert.equal(de2027.anio, 2027);
    assert.deepEqual(de2027.filtros, [
      { tipo: 'todas', nombre: 'Todas', cantidad: 1 }, { tipo: 'vacaciones', nombre: 'Vacaciones', cantidad: 1 }
    ]);
    assert.equal(de2027.licencias[0].fechas_texto, '28/12/2026 al 05/01/2027');
    assert.ok(filasDel(PLANTA, { estado }).licencias.some((fila) => fila.id === 100));
    assert.deepEqual(filasDel(PLANTA, { anio: 2025 }).filtros, [{ tipo: 'todas', nombre: 'Todas', cantidad: 0 }]);
    // El año como texto (el de la dirección) y uno que no sirve, el de hoy
    assert.equal(filasDel(PLANTA, { anio: '2027' }).anio, 2027);
    assert.equal(filasDel(PLANTA, { anio: 'x' }).anio, 2026);
  });

  it('fuera de la modalidad (Review Focus 1): CONTRATO pasado a planta lista sus horas a favor en gris', () => {
    // Con las horas extras que tenía CONTRATO antes de la planilla (en planta, las salidas no cuentan)
    const estado = { ...CONTRATO.estado, modalidad: 'planta', horasExtras: HORAS_EXTRAS_DE_CONTRATO };
    const filas = filasDel(CONTRATO, { estado }).licencias;
    const horas = filas.filter((fila) => fila.tipo === 'horas_a_favor');
    assert.equal(horas.length, 2);
    for (const fila of horas) {
      assert.equal(fila.fuera_de_la_modalidad, true);
      assert.equal(fila.no_cuenta_texto, 'No corresponde a tu modalidad actual: no cuenta.');
    }
    assert.deepEqual(horas.map((fila) => fila.cantidad_texto), ['2 horas', '7 horas, el día entero']);
    assert.ok(filas.filter((fila) => fila.tipo !== 'horas_a_favor').every((fila) => !fila.fuera_de_la_modalidad));
    // Y en el Resumen no cuentan: no hay horas a favor, y las horas extras son de planta (la modalidad nueva se aplica a
    // todo: las 10,5 de septiembre dan un franco para noviembre)
    const resumen = resumenDel(CONTRATO, { estado });
    assert.equal(resumen.tanques.otros[0].clave, 'franquicia');
    assert.equal(resumen.pastillas.titulo, 'Francos compensatorios');
    assert.deepEqual(resumen.pastillas.meses,
      [{ numero: '1', mes: 'Septiembre', nota: 'Se carga en noviembre', estado: 'disponible' }]);
    assert.ok(!resumen.vence_pronto.some((cosa) => cosa.accion.tipo === 'horas_a_favor'));
    assert.deepEqual(resumen.modalidad, { clave: 'planta', texto: 'Planta' });
  });

  it('un uso autorizado de planta es un día; uno de contrato, horas', () => {
    const planta = conLicencias(PLANTA.estado, licencia(100, 'uso_autorizado', '2026-11-16', '2026-11-16', 7));
    assert.equal(filasDel(PLANTA, { estado: planta }).licencias.find((fila) => fila.id === 100).cantidad_texto, '1 día');
    const contrato = conLicencias(CONTRATO.estado, licencia(100, 'uso_autorizado', '2026-11-16', '2026-11-16', 2.5));
    assert.equal(filasDel(CONTRATO, { estado: contrato }).licencias.find((fila) => fila.id === 100).cantidad_texto,
      '2,5 horas');
    const lista = filasDel(PLANTA, { estado: planta });
    assert.deepEqual(lista.filtros.find((filtro) => filtro.tipo === 'uso_autorizado'),
      { tipo: 'uso_autorizado', nombre: 'Usos autorizados', cantidad: 1 });
  });

  // Spec 2026-11-03-mi-espacio-horas-acumuladas, 10: la fila de una carga de horas a favor con acumuladas
  it('una carga de horas a favor dice de dónde salen sus horas y trae horas_acumuladas; las demás filas, igual', () => {
    const estado = conLicencias(CONTRATO.estado,
      { ...licencia(100, 'horas_a_favor', '2026-11-06', '2026-11-06', 7), horas_acumuladas: 0.5 },
      { ...licencia(101, 'horas_a_favor', '2026-11-09', '2026-11-09', 1.5), horas_acumuladas: '1.5' },
      { ...licencia(102, 'horas_a_favor', '2026-11-10', '2026-11-10', 2), horas_acumuladas: null },
      licencia(103, 'horas_a_favor', '2026-11-11', '2026-11-11', 1),
      { ...licencia(104, 'horas_a_favor', '2026-12-01', '2026-12-01', 7), horas_acumuladas: 1 });
    const filas = filasDel(CONTRATO, { estado }).licencias;
    const deLa = (id) => filas.find((fila) => fila.id === id);
    assert.deepEqual([100, 101, 102, 103, 104].map((id) => [deLa(id).horas_acumuladas, deLa(id).de_licencias_texto]), [
      [0.5, '6,5 de noviembre y 0,5 acumuladas.'],
      [1.5, 'Todas acumuladas.'],
      [0, ''],
      [0, ''],
      [1, '6 de diciembre y 1 acumulada.']
    ]);
    assert.equal(deLa(100).cantidad_texto, '7 horas, el día entero');
    assert.equal(deLa(100).tipo_nombre, 'Horas a favor');
    // Solo esa clave de más, y solo en las horas a favor
    assert.ok(filas.filter((fila) => fila.tipo !== 'horas_a_favor').every((fila) => !('horas_acumuladas' in fila)));
  });

  it('el saldo inicial de contrato: «Tenías 1 hora acumulada.», en singular', () => {
    const estado = {
      ...CONTRATO.estado,
      saldos: CONTRATO.estado.saldos.map((s) => (s.concepto === 'horas_no_utilizadas' ? { ...s, cantidad: 1 } : s))
    };
    assert.ok(filasDel(CONTRATO, { estado }).saldo_inicial.texto.endsWith(' Tenías 1 hora acumulada.'));
  });
});

// Lo que quedó distinto en Configuración, para revisar en el Resumen (spec 2026-10-28-mi-espacio-licencia-anulada, 2.2, 3.1,
// 3.2 y 3.5). Los vínculos son los de `vinculosDeLaLista`: un Map del id de cada fila (número) a su `revision`, o null
describe('para revisar (spec 2026-10-28-mi-espacio-licencia-anulada)', () => {
  // Las de la persona de la spec, sumadas a PLANTA (sin pisarse con sus licencias): una creada anulada de antes que cruza el
  // año, una creada cuya licencia de Configuración quedó más corta y dos que empiezan el mismo día (el orden, por id)
  const ESTADO = conLicencias(PLANTA.estado,
    licencia(101, 'medica', '2027-01-18', '2027-01-29'),
    licencia(100, 'vacaciones', '2026-12-28', '2027-01-08'),
    licencia(103, 'medica', '2026-11-16'),
    licencia(102, 'familiar', '2026-11-16', '2026-11-18'));
  const revision = (motivo, desde = null, hasta = null) => ({ configuracion: null, revision: { motivo, desde, hasta } });
  // En otro orden que el de las fechas: el que vale es el de las fechas
  const VINCULOS = new Map([
    [101, revision('fechas', '2027-01-18', '2027-01-22')],
    [103, revision('anulada')],
    [100, revision('anulada')],
    [102, revision('sin_cubrir', '2026-11-18', '2026-11-18')],
    // Con vínculo y sin nada para revisar, sin vínculo (la 5) y uno de una fila que no está (dada de baja): no van
    [6, { configuracion: null, revision: null }],
    [999, revision('anulada')]
  ]);
  const ESPERADO = Object.freeze([
    {
      licencia_id: 102, anio: 2026,
      texto: 'Revisá tu licencia del 16/11 al 18/11/2026: ya no está cubierta en Configuración el 18/11.',
      enlace: 'Ver en Licencias de 2026'
    },
    {
      licencia_id: 103, anio: 2026,
      texto: 'Revisá tu licencia del lunes 16/11/2026: se anuló en Configuración y acá sigue contando.',
      enlace: 'Ver en Licencias de 2026'
    },
    {
      licencia_id: 100, anio: 2026,
      texto: 'Revisá tu licencia del 28/12/2026 al 08/01/2027: se anuló en Configuración y acá sigue contando.',
      enlace: 'Ver en Licencias de 2026'
    },
    {
      licencia_id: 101, anio: 2027,
      texto: 'Revisá tu licencia del 18/01 al 29/01/2027: en Configuración quedó del 18/01 al 22/01.',
      enlace: 'Ver en Licencias de 2027'
    }
  ]);

  it('cada motivo con su texto, ordenadas por desde y después por id; el año es el del desde (la que cruza el año, 2026)', () => {
    assert.deepEqual(paraRevisarDe(ESTADO, VINCULOS), ESPERADO);
  });

  it('las fechas de cada una son las de su fila en la lista; las de un día, con el día de la semana en minúscula', () => {
    const lista = [2026, 2027].flatMap((anio) => filasDel(PLANTA, { estado: ESTADO, anio }).licencias);
    for (const { licencia_id: id, texto } of paraRevisarDe(ESTADO, VINCULOS)) {
      const fila = lista.find((otra) => otra.id === id);
      if (fila.desde === fila.hasta) {
        // La lista sigue diciendo «Lun 16/11/2026»; en la frase, la abreviatura en mayúscula se leería mal
        assert.equal(fila.fechas_texto, 'Lun 16/11/2026');
        assert.ok(texto.startsWith('Revisá tu licencia del lunes 16/11/2026: '), texto);
      } else {
        assert.ok(texto.startsWith(`Revisá tu licencia del ${fila.fechas_texto}: `), texto);
      }
    }
  });

  // Ruling de la revisión final: de un día, la licencia de Mi espacio va con el día de la semana en minúscula («del lunes
  // 16/11/2026») y las fechas de Configuración, «el 17/11» (no «del 17/11 al 17/11»); con un rango, como siempre
  it('de un día: la licencia con el día de la semana y las fechas de Configuración con «el»', () => {
    const estado = conLicencias(PLANTA.estado,
      licencia(110, 'medica', '2026-11-16'),
      licencia(111, 'familiar', '2026-11-18'),
      licencia(112, 'medica', '2026-11-23', '2026-11-25'),
      licencia(113, 'familiar', '2026-11-30', '2026-12-02'));
    const vinculos = new Map([
      [110, revision('fechas', '2026-11-17', '2026-11-17')],
      [111, revision('sin_cubrir', '2026-11-18', '2026-11-18')],
      [112, revision('fechas', '2026-11-24', '2026-11-24')],
      [113, revision('sin_cubrir', '2026-12-01', '2026-12-02')]
    ]);
    assert.deepEqual(paraRevisarDe(estado, vinculos).map(({ texto }) => texto), [
      'Revisá tu licencia del lunes 16/11/2026: en Configuración quedó el 17/11.',
      'Revisá tu licencia del miércoles 18/11/2026: ya no está cubierta en Configuración el 18/11.',
      'Revisá tu licencia del 23/11 al 25/11/2026: en Configuración quedó el 24/11.',
      'Revisá tu licencia del 30/11 al 02/12/2026: ya no está cubierta en Configuración del 01/12 al 02/12.'
    ]);
  });

  it('con los vínculos de verdad (`vinculosDeLaLista`): una creada que en Configuración quedó más corta', () => {
    const conVinculo = { ...licencia(100, 'medica', '2027-01-04', '2027-01-15'), licencia_oficial_id: 40, oficial: 'creada' };
    const estado = conLicencias(PLANTA.estado, conVinculo);
    const oficiales = new Map([[40, { id: 40, desde: '2027-01-04', hasta: '2027-01-08', anulada: 0, autorizado_id: null }]]);
    const vinculos = reglas.vinculosDeLaLista(estado.licencias, { oficiales, tocadas: new Set(), hoy: HOY, puedeTener: true });
    assert.deepEqual(paraRevisarDe(estado, vinculos), [{
      licencia_id: 100, anio: 2027, texto: 'Revisá tu licencia del 04/01 al 15/01/2027: en Configuración quedó del 04/01 al 08/01.',
      enlace: 'Ver en Licencias de 2027'
    }]);
    // Con las mismas fechas en las dos, nada para revisar
    const iguales = new Map([[40, { ...oficiales.get(40), hasta: '2027-01-15' }]]);
    assert.deepEqual(paraRevisarDe(estado,
      reglas.vinculosDeLaLista(estado.licencias, { oficiales: iguales, tocadas: new Set(), hoy: HOY, puedeTener: true })), []);
  });

  it('sin vínculos que sean un Map, o sin nada para revisar, []', () => {
    for (const raro of [undefined, null, {}, [], [[101, revision('anulada')]], 'x', 3]) {
      assert.deepEqual(paraRevisarDe(ESTADO, raro), [], String(raro));
    }
    assert.deepEqual(paraRevisarDe(ESTADO, new Map()), []);
    assert.deepEqual(paraRevisarDe(PLANTA.estado, new Map([[6, { revision: null }], [5, {}], [4, 'x']])), []);
    // Un motivo que no es ninguno de los tres no va
    assert.deepEqual(paraRevisarDe(ESTADO, new Map([[101, revision('otro', '2027-01-18', '2027-01-22')]])), []);
    for (const raro of [undefined, null, {}, [], 'x']) assert.deepEqual(paraRevisarDe(raro, VINCULOS), []);
  });

  it('el Resumen las trae en `para_revisar`, que no es un faltante', () => {
    const resumen = resumenDe({
      persona: PLANTA.persona, estado: ESTADO, calculo: calculoDe(ESTADO), hoy: HOY, feriados: SIN_FERIADOS,
      hoyYManana: HOY_Y_MANANA, vinculos: VINCULOS
    });
    assert.deepEqual(resumen.para_revisar, ESPERADO);
    assert.ok(resumen.faltantes.every((faltante) => !faltante.startsWith('Revisá tu licencia')), resumen.faltantes.join(' | '));
    // La marca de la pestaña es la de «Vence pronto», no la de lo que hay para revisar
    assert.equal(resumen.marca, resumen.vence_pronto.length > 0);
    sinHuecos(resumen);
  });

  it('sin vínculos, sin arranque o sin modalidad, `para_revisar` es []', () => {
    const resumen = (estado, vinculos, persona = PLANTA.persona) => resumenDe({
      persona, estado, calculo: calculoDe(estado), hoy: HOY, feriados: SIN_FERIADOS, hoyYManana: HOY_Y_MANANA, vinculos
    });
    assert.deepEqual(resumen(ESTADO).para_revisar, []);
    assert.deepEqual(resumen({ ...ESTADO, arranque: null }, VINCULOS).para_revisar, []);
    assert.deepEqual(resumen({ ...ESTADO, modalidad: null }, VINCULOS, { ...PLANTA.persona, vinculo: null }).para_revisar, []);
    assert.deepEqual(resumenDe({ persona: PLANTA.persona, estado: ESTADO, calculo: calculoDe(ESTADO), vinculos: VINCULOS })
      .para_revisar, []);
    assert.deepEqual(resumenDe(undefined).para_revisar, []);
  });
});

// La oración de lo cargado de la bajada lleva a la lista de Licencias del año de lo primero cargado (spec
// 2026-10-28-mi-espacio-licencia-anulada, 2.3 y 3.5)
describe('el año de lo cargado en la bajada', () => {
  const sinVacaciones = PLANTA.estado.licencias.filter((fila) => fila.tipo !== 'vacaciones');
  const bajadaDe = (estado) => resumenDel(PLANTA, { estado }).titular.bajada;

  it('cargadas en noviembre de 2026 y en enero de 2027: 2026; solo en enero: 2027', () => {
    const conEnero = conLicencias(PLANTA.estado, licencia(100, 'vacaciones', '2027-01-11', '2027-01-12'));
    assert.deepEqual(bajadaDe(conEnero)[1], {
      texto: '7 ya están cargados para noviembre y para enero de 2027.', vence: false, anio: 2026
    });
    const soloEnero = { ...PLANTA.estado, licencias: [...sinVacaciones, licencia(100, 'vacaciones', '2027-01-11', '2027-01-12')] };
    assert.deepEqual(bajadaDe(soloEnero)[1], { texto: '2 ya están cargados para enero de 2027.', vence: false, anio: 2027 });
  });

  it('las demás oraciones no llevan `anio`', () => {
    for (const oracion of bajadaDe(PLANTA.estado)) {
      assert.equal(Object.hasOwn(oracion, 'anio'), oracion.texto.includes('cargad'), oracion.texto);
    }
    assert.ok(resumenDel(CONTRATO).titular.bajada.every((oracion) => !Object.hasOwn(oracion, 'anio')));
  });
});

// Los textos de las vacaciones en el Resumen y la lista (spec 2026-10-28-mi-espacio-vacaciones-en-la-carga, 3.1, 3.5 y 3.9),
// con la persona de la spec: 15 de la 2024, 20 de la 2025 y 10 de la 2026 (20 por año), arranque el 27/10/2026. Sin feriados
// de la tabla
describe('los textos de las vacaciones (spec 2026-10-28)', () => {
  const vacacionesDe = (id, desde, hasta) => licencia(id, 'vacaciones', desde, hasta);
  const estadoDeLaSpec = (...licencias) => ({
    ...PLANTA.estado, arranque: '2026-10-27',
    saldos: [
      { concepto: 'vacaciones', anio: 2024, cantidad: 15 }, { concepto: 'vacaciones', anio: 2025, cantidad: 20 },
      { concepto: 'vacaciones', anio: 2026, cantidad: 10 }
    ],
    licencias
  });
  const resumenDeLaSpec = (hoy, ...licencias) => resumenDel(PLANTA, { estado: estadoDeLaSpec(...licencias), hoy });
  const quedaDeVacaciones = (resumen) => resumen.tipos.find((opcion) => opcion.tipo === 'vacaciones').queda_texto;
  const capaDe = (resumen, clase) => resumen.tanques.vacaciones.capas.find((capa) => capa.clase === clase);
  // Las de diciembre a febrero que usan las tres licencias (46 días hábiles: 15 de la 2024, 20 de la 2025 y 11 de la 2026)
  const DE_DICIEMBRE_A_FEBRERO = vacacionesDe(100, '2026-12-01', '2027-02-05');

  it('la opción del tipo: «45 disponibles · 10 más el 1/1», con la primera fecha de lo que se habilita, sin el año', () => {
    assert.equal(quedaDeVacaciones(resumenDeLaSpec('2026-10-28')), '45 disponibles · 10 más el 1/1');
    // El 04/01/2027: lo de la 2027 se habilita el 1/7/2027 y el 1/1/2028; la 2028, que la lista no muestra, no se nombra
    assert.equal(quedaDeVacaciones(resumenDeLaSpec('2027-01-04')), '40 disponibles · 10 más el 1/7');
    assert.equal(quedaDeVacaciones(resumenDeLaSpec('2027-10-01')), '50 disponibles · 10 más el 1/1');
    // Lo cargado a futuro de lo que todavía no se habilitó ya no se nombra: de los 10 del 1/1/2027 quedan 9
    assert.equal(quedaDeVacaciones(resumenDeLaSpec('2026-10-28', DE_DICIEMBRE_A_FEBRERO)), '0 disponibles · 9 más el 1/1');
  });

  it('la opción del tipo, sin nada por habilitar, como antes', () => {
    // Hasta el 18/02/2027 son 55 días hábiles: todo lo de la 2024, la 2025 y la 2026
    const todo = resumenDeLaSpec('2026-10-28', vacacionesDe(100, '2026-12-01', '2027-02-18'));
    assert.equal(quedaDeVacaciones(todo), '0 disponibles');
    // Lo de la licencia del año siguiente no se nombra: la 2027 tiene sus 20 por habilitar
    const conLaSiguiente = resumenDeLaSpec('2026-10-28', DE_DICIEMBRE_A_FEBRERO, vacacionesDe(101, '2027-07-20', '2027-08-06'));
    assert.equal(quedaDeVacaciones(conLaSiguiente), '0 disponibles');
  });

  it('la bajada: la licencia que vence en el año, antes del 1/10, en el color de la frase y con el año', () => {
    // El 04/01/2027 la 2024 ya venció: vence la 2025, con sus 20
    assert.deepEqual(resumenDeLaSpec('2027-01-04').titular.bajada[0], { texto: '20 vencen el 31/12/2027.', vence: false });
    assert.deepEqual(resumenDeLaSpec('2027-09-30').titular.bajada[0], { texto: '20 vencen el 31/12/2027.', vence: false });
    // Desde el 1/10, como «Vence pronto»: en ámbar, con el día de la semana y sin el año
    assert.deepEqual(resumenDeLaSpec('2027-10-01').titular.bajada[0], { texto: '20 vencen el viernes 31/12.', vence: true });
    assert.deepEqual(resumenDeLaSpec('2026-10-28').titular.bajada[0], { texto: '15 vencen el jueves 31/12.', vence: true });
    // En singular: 19 de enero dejan 1 de la 2025
    const uno = resumenDeLaSpec('2027-01-04', vacacionesDe(100, '2027-01-04', '2027-01-28'));
    assert.deepEqual(uno.titular.bajada[0], { texto: '1 vence el 31/12/2027.', vence: false });
  });

  it('la bajada: «Perdés …» sigue en ámbar antes del 1/10', () => {
    const estado = estadoDeLaSpec();
    const calculo = calculoDe(estado, '2027-01-04');
    const conPerdidos = { ...calculo, reparto: { ...calculo.reparto, ordinarias: calculo.reparto.ordinarias.map((ordinaria) =>
      (ordinaria.anio === 2025 ? { ...ordinaria, disponibles: 17, perdidos: 3 } : ordinaria)) } };
    const { bajada } = resumenDe({
      persona: PLANTA.persona, estado, calculo: conPerdidos, hoy: '2027-01-04', feriados: SIN_FERIADOS, hoyYManana: HOY_Y_MANANA
    }).titular;
    assert.deepEqual(bajada[0], { texto: '17 vencen el 31/12/2027.', vence: false });
    assert.deepEqual(bajada.at(-1), { texto: 'Perdés 3 de la 2025 (vencen el 31/12/2027).', vence: true });
  });

  it('lo cargado, con los meses agrupados por año: «para diciembre y para enero y febrero de 2027»', () => {
    const resumen = resumenDeLaSpec('2026-10-28', vacacionesDe(100, '2026-12-14', '2027-02-01'));
    assert.deepEqual(capaDe(resumen, 'cargadas'),
      { clase: 'cargadas', n: 34, nombre: 'Cargados', nota: 'Cargados para diciembre y para enero y febrero de 2027' });
    // La 2024 se usa entera, así que la oración de lo cargado es la primera; el link sigue llevando al año del primer mes
    assert.deepEqual(resumen.titular.bajada[0], {
      texto: '34 ya están cargados para diciembre y para enero y febrero de 2027.', vence: false, anio: 2026
    });
  });

  it('lo cargado, solo del año de hoy o solo de otro año', () => {
    const esteAnio = resumenDeLaSpec('2026-10-28', vacacionesDe(100, '2026-11-30', '2026-12-04'));
    assert.equal(capaDe(esteAnio, 'cargadas').nota, 'Cargados para noviembre y diciembre');
    const otroAnio = resumenDeLaSpec('2026-10-28', vacacionesDe(100, '2027-01-25', '2027-02-05'));
    assert.equal(capaDe(otroAnio, 'cargadas').nota, 'Cargados para enero y febrero de 2027');
    assert.deepEqual(otroAnio.titular.bajada[1],
      { texto: '10 ya están cargados para enero y febrero de 2027.', vence: false, anio: 2027 });
  });

  it('lo cargado cuenta solo los días de las licencias hasta el año de hoy, y sus meses', () => {
    // Las del 20/07 al 06/08/2027 toman los 9 que le quedan a la 2026 (hasta el 30/07) y 5 de la 2027 (en agosto), que
    // la regla no muestra: ni los 5 ni agosto
    const resumen = resumenDeLaSpec('2026-10-28', DE_DICIEMBRE_A_FEBRERO, vacacionesDe(101, '2027-07-20', '2027-08-06'));
    assert.deepEqual(capaDe(resumen, 'cargadas'),
      { clase: 'cargadas', n: 55, nombre: 'Cargados', nota: 'Cargados para diciembre y para enero, febrero y julio de 2027' });
    assert.equal(resumen.tanques.vacaciones.capacidad, 55);
    assert.deepEqual(resumen.titular.bajada,
      [{ texto: '55 ya están cargados para diciembre y para enero, febrero y julio de 2027.', vence: false, anio: 2026 }]);
    // Una carga que sale entera de la licencia del año siguiente no suma, ni su mes
    const soloLaSiguiente = resumenDeLaSpec('2026-10-28', vacacionesDe(100, '2026-12-01', '2027-02-18'),
      vacacionesDe(101, '2027-08-02', '2027-08-06'));
    assert.equal(capaDe(soloLaSiguiente, 'cargadas').n, 55);
    assert.equal(capaDe(soloLaSiguiente, 'cargadas').nota, 'Cargados para diciembre y para enero y febrero de 2027');
  });

  it('lo que se habilita, con las fechas de porHabilitarDe: una mitad ya asignada entera no se nombra (spec 3.1)', () => {
    // Con la 2024 y la 2025 en 0 y el arranque el 02/03/2026, la 2026 se habilita el 1/7/2026 y el 1/1/2027. Las vacaciones
    // del 01/07 al 15/07 (10 días hábiles: el 09/07 es feriado fijo) toman toda la mitad del 1/7: solo queda la del 1/1
    const estado = {
      ...PLANTA.estado, arranque: '2026-03-02',
      saldos: PLANTA.estado.saldos.map((saldo) => (saldo.concepto === 'vacaciones' ? { ...saldo, cantidad: 0 } : saldo)),
      licencias: [vacacionesDe(100, '2026-07-01', '2026-07-15')]
    };
    const resumen = resumenDel(PLANTA, { estado, hoy: '2026-03-10' });
    assert.deepEqual(capaDe(resumen, 'por_habilitar'),
      { clase: 'por_habilitar', n: 10, nombre: 'Todavía no', nota: 'Se habilitan el 1/1/2027' });
    assert.deepEqual(resumen.titular.bajada, [
      { texto: '10 ya están cargados para julio.', vence: false, anio: 2026 },
      { texto: '10 se habilitan el 1/1/2027.', vence: false }
    ]);
    // La bajada y la opción del tipo dicen la misma fecha
    assert.equal(quedaDeVacaciones(resumen), '0 disponibles · 10 más el 1/1');
  });

  it('la fila de la lista: «18 días hábiles de 26 corridos», la forma del cálculo', () => {
    const estado = estadoDeLaSpec(vacacionesDe(100, '2026-11-04', '2026-11-29'));
    const filas = filasDeLicencias(estado, calculoDe(estado, '2026-10-28'),
      { anio: 2026, hoy: '2026-10-28', persona: PLANTA.persona, feriados: SIN_FERIADOS }).licencias;
    assert.equal(filas.find((fila) => fila.id === 100).cantidad_texto, '18 días hábiles de 26 corridos');
  });
});

// Las licencias de otros años que todavía no terminaron, debajo de la lista (spec 2026-10-28-mi-espacio-licencia-anulada, 2.3
// y 3.4). Con PLANTA (arranque el 26/10/2026), los años del selector son de 2024 a 2027
describe('otros años de la lista', () => {
  const ANIOS = [2024, 2025, 2026, 2027];
  const otros = (licencias, anio = 2026, hoy = HOY, anios = ANIOS) => otrosAniosDe(licencias, { anio, anios, hoy });
  const ENERO = licencia(100, 'vacaciones', '2027-01-11', '2027-01-12');

  it('viendo 2026, una de enero de 2027', () => {
    assert.deepEqual(otros([...PLANTA.estado.licencias, ENERO]),
      [{ anio: 2027, cantidad: 1, texto: 'También tenés 1 licencia cargada en 2027.' }]);
  });

  it('dos, en plural', () => {
    assert.deepEqual(otros([ENERO, licencia(101, 'medica', '2027-03-01', '2027-03-02')]),
      [{ anio: 2027, cantidad: 2, texto: 'También tenés 2 licencias cargadas en 2027.' }]);
  });

  it('una que cruza el año ya está en la lista que se ve: no se anuncia, ni en 2026 ni en 2027', () => {
    const cruza = [licencia(100, 'vacaciones', '2026-12-28', '2027-01-05')];
    assert.deepEqual(otros(cruza, 2026), []);
    assert.deepEqual(otros(cruza, 2027), []);
  });

  it('lo terminado de otro año es historia: no se anuncia; lo que termina hoy, sí', () => {
    assert.deepEqual(otros([licencia(100, 'medica', '2025-03-03', '2025-03-05')]), []);
    assert.deepEqual(otros([licencia(100, 'medica', '2026-10-20', '2026-10-26')], 2025),
      [{ anio: 2026, cantidad: 1, texto: 'También tenés 1 licencia cargada en 2026.' }]);
    assert.deepEqual(otros([licencia(100, 'medica', '2026-10-20', '2026-10-25')], 2025), []);
  });

  it('una de 2027 a 2028, viendo 2026: solo en 2027, el año de su desde', () => {
    assert.deepEqual(otros([licencia(100, 'vacaciones', '2027-12-27', '2028-01-04')]),
      [{ anio: 2027, cantidad: 1, texto: 'También tenés 1 licencia cargada en 2027.' }]);
  });

  it('un año que no está en el selector no se anuncia', () => {
    assert.deepEqual(otros([licencia(100, 'medica', '2028-02-01', '2028-02-02')]), []);
    assert.deepEqual(otros([ENERO], 2026, HOY, [2024, 2025, 2026]), []);
  });

  it('cuenta lo que mostraría la lista de ese año: también un uso autorizado y lo de la otra modalidad', () => {
    assert.deepEqual(otros([
      licencia(100, 'uso_autorizado', '2027-02-01', '2027-02-01', 7), licencia(101, 'horas_a_favor', '2027-02-02', '2027-02-02', 2)
    ]), [{ anio: 2027, cantidad: 2, texto: 'También tenés 2 licencias cargadas en 2027.' }]);
  });

  it('por año; viendo 2025 o 2027, lo que viene de 2026', () => {
    const licencias = [...PLANTA.estado.licencias, ENERO];
    assert.deepEqual(otros(licencias, 2025), [
      { anio: 2026, cantidad: 1, texto: 'También tenés 1 licencia cargada en 2026.' },
      { anio: 2027, cantidad: 1, texto: 'También tenés 1 licencia cargada en 2027.' }
    ]);
    assert.deepEqual(otros(licencias, 2027), [{ anio: 2026, cantidad: 1, texto: 'También tenés 1 licencia cargada en 2026.' }]);
  });

  it('sin año que se muestra, sin hoy o con licencias que no sirven, []', () => {
    assert.deepEqual(otros([ENERO], null), []);
    assert.deepEqual(otros([ENERO], 2026, null), []);
    assert.deepEqual(otros([ENERO], 2026, HOY, null), []);
    assert.deepEqual(otros([null, 'x', { id: 1, tipo: 'otro', desde: '2027-01-04', hasta: '2027-01-05' },
      { id: 2, tipo: 'medica', desde: '2027-01-08', hasta: '2027-01-04' }, { id: 3, tipo: 'medica', desde: 'x', hasta: 'y' }]), []);
    assert.deepEqual(otros(undefined), []);
  });

  it('la lista los trae en `otros_anios`', () => {
    const estado = conLicencias(PLANTA.estado, ENERO);
    assert.deepEqual(filasDel(PLANTA, { estado }).otros_anios,
      [{ anio: 2027, cantidad: 1, texto: 'También tenés 1 licencia cargada en 2027.' }]);
    assert.deepEqual(filasDel(PLANTA).otros_anios, []);
    // El año como texto (el de la dirección)
    assert.deepEqual(filasDel(PLANTA, { estado, anio: '2027' }).otros_anios,
      [{ anio: 2026, cantidad: 1, texto: 'También tenés 1 licencia cargada en 2026.' }]);
    // Sin hoy ni año, la lista vacía: tampoco otros años
    assert.deepEqual(filasDeLicencias(estado, calculoDe(estado), { anio: 'x', persona: PLANTA.persona }).otros_anios, []);
  });
});

// En qué lista quedó una licencia, en el segundo paso de «Cargar licencia» (spec 2026-10-28-mi-espacio-licencia-anulada, 2.3)
describe('el año de la lista en el segundo paso', () => {
  it('solo si no es el año de hoy', () => {
    assert.equal(textoDeLaListaDe('2026-11-03', HOY), null);
    assert.equal(textoDeLaListaDe('2027-01-04', HOY), 'Está en la lista de 2027.');
    assert.equal(textoDeLaListaDe('2025-12-29', '2026-01-05'), 'Está en la lista de 2025.');
  });

  it('con algo que no es una fecha, null', () => {
    for (const raro of [undefined, null, '', 'x', '2027-1-4', 20270104, {}, []]) {
      assert.equal(textoDeLaListaDe(raro, HOY), null, String(raro));
      assert.equal(textoDeLaListaDe('2027-01-04', raro), null, String(raro));
    }
  });
});

describe('la tabla de horas extras de planta', () => {
  it('los meses trabajados, del más nuevo al más viejo, con los textos de la maqueta', () => {
    const tabla = tablaDel(PLANTA);
    assert.equal(tabla.modalidad, 'planta');
    assert.equal(tabla.anio, 2026);
    assert.deepEqual(tabla.anios, [2024, 2025, 2026, 2027]);
    assert.equal(tabla.mes_en_curso, '2026-10');
    assert.deepEqual(tabla.meses, [
      {
        mes: '2026-10', mes_texto: 'Octubre 2026', horas_texto: '10,5 h', dias_texto: '3 días', francos: 1,
        uso_texto: 'Diciembre 2026 y enero 2027', estado: 'sumando', situacion: 'El mes sigue sumando'
      },
      {
        mes: '2026-09', mes_texto: 'Septiembre 2026', horas_texto: '7,5 h', dias_texto: '2 días', francos: 1,
        uso_texto: 'Noviembre 2026 y diciembre 2026', estado: 'proximo', situacion: 'Se carga en noviembre'
      },
      {
        mes: '2026-08', mes_texto: 'Agosto 2026', horas_texto: '14 h', dias_texto: '4 días', francos: 2,
        uso_texto: 'Octubre 2026 y noviembre 2026', estado: 'en_uso',
        situacion: '1 usado el 23/10 · 1 para cargar hasta el 31/10'
      },
      {
        mes: '2026-07', mes_texto: 'Julio 2026', horas_texto: '5 h', dias_texto: '2 días', francos: 0, uso_texto: '—',
        estado: 'sin_franco', situacion: 'No llega a 7 horas: no genera franco'
      },
      {
        mes: '2026-06', mes_texto: 'Junio 2026', horas_texto: '7 h', dias_texto: '2 días', francos: 1,
        uso_texto: 'Agosto 2026 y septiembre 2026', estado: 'no_utilizado', situacion: 'No utilizado previamente'
      }
    ]);
    assert.deepEqual(tabla.uso_autorizado, {
      puede: true,
      texto: 'Tenés 1 franco no utilizado previamente en 2026. Si te autorizan a tomarlo, registrá un uso autorizado.'
    });
  });

  it('el mes día por día, del más nuevo al más viejo', () => {
    const tabla = tablaDel(PLANTA);
    assert.deepEqual(Object.keys(tabla.dias_por_mes), ['2026-10', '2026-09', '2026-08', '2026-07', '2026-06']);
    assert.deepEqual(tabla.dias_por_mes['2026-10'], [
      {
        id: 13, fecha: '2026-10-22', fecha_texto: 'Jue 22/10', desde: '19:00', hasta: '22:00', horario: '19:00 a 22:00',
        horas_texto: '3 horas', nota: null
      },
      {
        id: 12, fecha: '2026-10-14', fecha_texto: 'Mié 14/10', desde: '17:00', hasta: '21:00', horario: '17:00 a 21:00',
        horas_texto: '4 horas', nota: null
      },
      {
        id: 11, fecha: '2026-10-06', fecha_texto: 'Mar 06/10', desde: '18:00', hasta: '21:30', horario: '18:00 a 21:30',
        horas_texto: '3,5 horas', nota: null
      }
    ]);
    assert.equal(tabla.totales_por_mes['2026-10'], '10,5 horas');
    assert.equal(tabla.totales_por_mes['2026-08'], '14 horas');
  });

  it('cuando termina el mes de uso, y todos usados', () => {
    const noviembre = tablaDel(PLANTA, { hoy: '2026-11-02' }).meses.find((mes) => mes.mes === '2026-08');
    assert.deepEqual([noviembre.estado, noviembre.situacion],
      ['no_utilizado', '1 usado el 23/10 · 1 no utilizado previamente']);
    const estado = conLicencias(PLANTA.estado, licencia(100, 'franco', '2026-10-27'));
    const usados = tablaDel(PLANTA, { estado }).meses.find((mes) => mes.mes === '2026-08');
    assert.deepEqual([usados.estado, usados.situacion], ['usados', 'Todos usados']);
    assert.equal(tablaDel(PLANTA, { estado, hoy: '2026-11-02' }).meses.find((mes) => mes.mes === '2026-08').situacion,
      'Todos usados');
    // Con dos sin usar y ninguno cargado
    const sinFranco = { ...PLANTA.estado, licencias: [] };
    assert.equal(tablaDel(PLANTA, { estado: sinFranco, hoy: '2026-11-02' }).meses
      .find((mes) => mes.mes === '2026-08').situacion, 'No utilizados previamente');
    // Sin nada no utilizado en el año, no hay uso autorizado
    const sinJunio = { ...PLANTA.estado, horasExtras: PLANTA.estado.horasExtras.filter((fila) => fila.id > 2) };
    assert.deepEqual(tablaDel(PLANTA, { estado: sinJunio }).uso_autorizado,
      { puede: false, texto: 'En 2026 no tenés francos no utilizados previamente.' });
  });

  it('un mes trabajado sin horas (solo un uso de más) no va en la tabla', () => {
    // Un franco en enero de 2027 corresponde a noviembre de 2026, que no tiene horas: es un faltante, no una fila
    const estado = conLicencias(PLANTA.estado, licencia(100, 'franco', '2027-01-05'));
    const tabla = tablaDel(PLANTA, { estado });
    assert.ok(!tabla.meses.some((mes) => mes.mes === '2026-11'));
    assert.ok(calculoDe(estado).francos.some((mes) => mes.mes_trabajado === '2026-11' && mes.horas === 0));
  });

  it('otro año: sus meses, y sin mes en curso', () => {
    const tabla = tablaDel(PLANTA, { anio: 2025 });
    assert.deepEqual(tabla.meses, []);
    assert.deepEqual(tabla.dias_por_mes, {});
    assert.equal(tabla.mes_en_curso, null);
  });

  it('las notas de las horas extras', () => {
    const estado = { ...PLANTA.estado, horasExtras: [{ id: 1, fecha: '2026-10-06', desde: '18:00', hasta: '21:30',
      nota: 'Cierre del informe' }] };
    assert.equal(tablaDel(PLANTA, { estado }).dias_por_mes['2026-10'][0].nota, 'Cierre del informe');
  });
});

describe('la tabla de horas extras de contrato', () => {
  it('los meses, con las horas a favor y las usadas', () => {
    const tabla = tablaDel(CONTRATO);
    assert.equal(tabla.modalidad, 'contrato');
    assert.deepEqual(tabla.meses, [
      {
        mes: '2026-10', mes_texto: 'Octubre 2026', horas_texto: '4 h', horas_detalle: '', a_favor_texto: 'Noviembre 2026',
        a_favor_detalle: '4 horas', usadas_texto: '—', usadas_detalle: '', estado: 'sumando', situacion: 'El mes sigue sumando'
      },
      {
        mes: '2026-09', mes_texto: 'Septiembre 2026', horas_texto: '10,5 h', horas_detalle: '', a_favor_texto: 'Octubre 2026',
        a_favor_detalle: '1 día de franco y 3,5 horas', usadas_texto: '9 h', usadas_detalle: '09/10: 7 h · 20/10: 2 h',
        estado: 'en_uso', situacion: '1,5 h para usar hasta el 30/10'
      }
    ]);
    assert.ok(!('uso_autorizado' in tabla));
  });

  // Spec 2026-11-03-mi-espacio-horas-acumuladas, 10: la tarjeta de las horas acumuladas (la clave sigue siendo no_utilizadas)
  it('las horas acumuladas: el título, el total sin año, de dónde quedan, la nota y el texto de cómo se usan', () => {
    assert.deepEqual(tablaDel(CONTRATO).no_utilizadas, {
      titulo: 'Horas acumuladas',
      total_texto: '6,5 horas',
      filas: [{ titulo: 'Del saldo inicial', texto: '6,5 horas', detalle: '' }],
      nota: 'No vencen: quedan hasta que las uses.',
      uso_autorizado: {
        puede: true,
        texto: 'Si te autorizan a tomarlas, sumalas en «Cargar licencia», con las horas a favor del mes o solas: se descuentan primero las más viejas.'
      }
    });
  });

  it('cuando termina el mes de uso, lo que quedó pasa a acumuladas', () => {
    const tabla = tablaDel(CONTRATO, { hoy: '2026-11-02' });
    const septiembre = tabla.meses.find((mes) => mes.mes === '2026-09');
    assert.deepEqual([septiembre.estado, septiembre.situacion], ['no_utilizadas', '1,5 h pasaron a acumuladas']);
    assert.deepEqual(tabla.no_utilizadas.filas, [
      { titulo: 'Octubre 2026', texto: '1,5 horas', detalle: 'de las extras de septiembre' },
      { titulo: 'Del saldo inicial', texto: '6,5 horas', detalle: '' }
    ]);
    assert.equal(tabla.no_utilizadas.total_texto, '8 horas');
    // Con 1 hora sin usar, en singular
    const conUna = conLicencias(CONTRATO.estado, licencia(100, 'horas_a_favor', '2026-10-28', '2026-10-28', 0.5));
    const deUna = tablaDel(CONTRATO, { estado: conUna, hoy: '2026-11-02' }).meses.find((mes) => mes.mes === '2026-09');
    assert.equal(deUna.situacion, '1 h pasó a acumuladas');
  });

  it('la tarjeta no depende del año pedido: la de 2025 es la de 2026, y sigue el 1/1 (sin reinicio)', () => {
    assert.deepEqual(tablaDel(CONTRATO, { anio: 2025 }).no_utilizadas, tablaDel(CONTRATO).no_utilizadas);
    const enEnero = tablaDel(CONTRATO, { hoy: '2027-01-15', anio: 2027 }).no_utilizadas;
    assert.deepEqual(enEnero.filas, [
      { titulo: 'Noviembre 2026', texto: '4 horas', detalle: 'de las extras de octubre' },
      { titulo: 'Octubre 2026', texto: '1,5 horas', detalle: 'de las extras de septiembre' },
      { titulo: 'Del saldo inicial', texto: '6,5 horas', detalle: '' }
    ]);
    assert.equal(enEnero.total_texto, '12 horas');
    assert.deepEqual(tablaDel(CONTRATO, { hoy: '2027-01-15', anio: 2026 }).no_utilizadas, enEnero);
  });

  it('todas usadas: «0 horas» y «No tenés horas acumuladas.», sin negativos (también si se usaron de más)', () => {
    const sinAcumuladas = {
      titulo: 'Horas acumuladas', total_texto: '0 horas', filas: [], nota: 'No vencen: quedan hasta que las uses.',
      uso_autorizado: { puede: false, texto: 'No tenés horas acumuladas.' }
    };
    const usadas = conLicencias(CONTRATO.estado, { ...licencia(100, 'horas_a_favor', '2026-10-28', '2026-10-28', 6.5),
      horas_acumuladas: 6.5 });
    assert.deepEqual(tablaDel(CONTRATO, { estado: usadas }).no_utilizadas, sinAcumuladas);
    // Un cambio posterior que deja la cuenta en negativo (se bajó el saldo inicial): 0, nunca un número negativo
    const deMas = {
      ...usadas, saldos: usadas.saldos.map((s) => (s.concepto === 'horas_no_utilizadas' ? { ...s, cantidad: 2 } : s))
    };
    assert.deepEqual(tablaDel(CONTRATO, { estado: deMas }).no_utilizadas, sinAcumuladas);
    assert.equal(calculoDe(deMas).faltantes.at(-1).clave, 'acumuladas');
  });

  it('todas usadas, y lo de antes del arranque', () => {
    const usadas = conLicencias(CONTRATO.estado, licencia(100, 'horas_a_favor', '2026-10-28', '2026-10-28', 1.5));
    const septiembre = tablaDel(CONTRATO, { estado: usadas }).meses.find((mes) => mes.mes === '2026-09');
    assert.deepEqual([septiembre.estado, septiembre.situacion], ['usadas', 'Todas usadas']);
    // 3 horas en agosto, para usar en septiembre, antes del arranque del 26/10: lo que quedó ya está en el saldo
    const agosto = {
      ...CONTRATO.estado,
      salidas: [...CONTRATO.estado.salidas, { id: 10, fecha: '2026-08-05', entrada: null, salida: '18:00', nota: null }]
    };
    const tabla = tablaDel(CONTRATO, { estado: agosto });
    const fila = tabla.meses.find((mes) => mes.mes === '2026-08');
    assert.deepEqual([fila.estado, fila.situacion], ['antes_del_arranque', 'Antes del saldo inicial: está en el saldo']);
    assert.deepEqual(tabla.no_utilizadas.filas, [{ titulo: 'Del saldo inicial', texto: '6,5 horas', detalle: '' }]);
  });

  it('sin horas acumuladas', () => {
    const estado = { ...CONTRATO.estado, saldos: CONTRATO.estado.saldos.filter((s) => s.concepto !== 'horas_no_utilizadas') };
    assert.deepEqual(tablaDel(CONTRATO, { estado }).no_utilizadas, {
      titulo: 'Horas acumuladas', total_texto: '0 horas', filas: [], nota: 'No vencen: quedan hasta que las uses.',
      uso_autorizado: { puede: false, texto: 'No tenés horas acumuladas.' }
    });
  });

  it('sin modalidad, la tabla vacía', () => {
    const tabla = tablaDel(CONTRATO, { estado: { ...CONTRATO.estado, modalidad: null } });
    assert.equal(tabla.modalidad, null);
    assert.deepEqual(tabla.meses, []);
    assert.deepEqual(tabla.dias_por_mes, {});
  });

  // Spec 2026-10-27-mi-espacio-horas, sección 5: el día por día sale de las salidas de la planilla
  it('el día por día sale de las salidas, de la más nueva a la más vieja, con el total de cada mes', () => {
    const tabla = tablaDel(CONTRATO);
    assert.deepEqual(Object.keys(tabla.dias_por_mes), ['2026-10', '2026-09']);
    assert.deepEqual(tabla.dias_por_mes['2026-10'], [{
      id: 4, fecha: '2026-10-21', fecha_texto: 'Mié 21/10', tipo_texto: '', horario: 'Salida 19:00', entrada_texto: '', horas: 4,
      horas_texto: '4 h', cero: false, nota: null, aviso: null, suma_a: ''
    }]);
    assert.deepEqual(tabla.dias_por_mes['2026-09'].map(({ id, fecha, horario, horas, horas_texto }) =>
      [id, fecha, horario, horas, horas_texto]), [
      [3, '2026-09-24', 'Salida 17:30', 2.5, '2,5 h'], [2, '2026-09-17', 'Salida 19:00', 4, '4 h'],
      [1, '2026-09-10', 'Salida 19:00', 4, '4 h']
    ]);
    assert.deepEqual(tabla.totales_por_mes, { '2026-10': '4 horas', '2026-09': '10,5 horas' });
    // Otro año, sin salidas: nada
    assert.deepEqual(tablaDel(CONTRATO, { anio: 2025 }).dias_por_mes, {});
  });

  it('el día por día: el feriado y el sábado de la entrada a la salida, la entrada de un día hábil, los que dan 0 y los avisos', () => {
    const tabla = tablaConFeriados(ESTADO_PLANILLA);
    const octubre = tabla.dias_por_mes['2026-10'];
    assert.deepEqual(octubre.map((dia) => dia.fecha), [
      '2026-10-26', '2026-10-24', '2026-10-21', '2026-10-20', '2026-10-16', '2026-10-12', '2026-10-09', '2026-10-05'
    ]);
    const delDia = (fecha) => octubre.find((dia) => dia.fecha === fecha);
    assert.deepEqual(delDia('2026-10-05'), {
      id: 10, fecha: '2026-10-05', fecha_texto: 'Lun 05/10', tipo_texto: '', horario: 'Salida 16:20',
      entrada_texto: 'Entrada 08:02', horas: 1.5, horas_texto: '1,5 h', cero: false, nota: null, aviso: null, suma_a: ''
    });
    assert.deepEqual(delDia('2026-10-12'), {
      id: 12, fecha: '2026-10-12', fecha_texto: 'Lun 12/10', tipo_texto: 'Feriado', horario: 'De 09:21 a 12:10',
      entrada_texto: '', horas: 2.5, horas_texto: '2,5 h', cero: false, nota: 'Guardia de la mesa de datos', aviso: null,
      suma_a: ''
    });
    assert.deepEqual(delDia('2026-10-24'), {
      id: 15, fecha: '2026-10-24', fecha_texto: 'Sáb 24/10', tipo_texto: 'Sábado', horario: 'De 09:00 a 13:20',
      entrada_texto: '', horas: 4.5, horas_texto: '4,5 h', cero: false, nota: 'Relevamiento en el barrio', aviso: null,
      suma_a: ''
    });
    // Los que dan 0, en gris: «0» y `cero` (también con la entrada de un día hábil, que no cuenta)
    assert.deepEqual([delDia('2026-10-16'), delDia('2026-10-20')].map(({ entrada_texto, horas, horas_texto, cero }) =>
      [entrada_texto, horas, horas_texto, cero]), [['Entrada 07:58', 0, '0', true], ['', 0, '0', true]]);
    // Un día de licencia de día entero: la salida sigue sumando, con su aviso
    assert.deepEqual([delDia('2026-10-09').horas, delDia('2026-10-09').aviso],
      [2.5, 'Ese día tenés una licencia de día entero: revisá esta salida.']);
    assert.equal(tabla.totales_por_mes['2026-10'], '16 horas');
    const mes = tabla.meses.find((uno) => uno.mes === '2026-10');
    assert.deepEqual([mes.horas_texto, mes.a_favor_texto, mes.a_favor_detalle], ['16 h', 'Noviembre 2026', '2 días de franco y 2 horas']);

    // El 21/10 pasa a ser feriado (cargado después): sin entrada no suma, y lo dice su aviso; un domingo, de la entrada a la salida
    const filas = [...FILAS_PLANILLA, { ...FERIADO_DIVERSIDAD, id: 4, fecha: '2026-10-21', nombre: 'Feriado cargado después' }];
    const domingo = { ...ESTADO_PLANILLA, salidas: [...ESTADO_PLANILLA.salidas, salidaDe(17, '2026-10-25', '11:00', '10:00')] };
    const conFeriado = tablaConFeriados(domingo, { feriados: feriadosDe(filas) });
    const del21 = conFeriado.dias_por_mes['2026-10'].find((dia) => dia.fecha === '2026-10-21');
    assert.deepEqual(del21, {
      id: 4, fecha: '2026-10-21', fecha_texto: 'Mié 21/10', tipo_texto: 'Feriado', horario: 'Salida 19:00', entrada_texto: '',
      horas: null, horas_texto: '', cero: false, nota: null, aviso: 'Ahora es feriado: falta la entrada.', suma_a: ''
    });
    const del25 = conFeriado.dias_por_mes['2026-10'].find((dia) => dia.fecha === '2026-10-25');
    assert.deepEqual([del25.tipo_texto, del25.horario, del25.horas_texto], ['Domingo', 'De 10:00 a 11:00', '1 h']);
    assert.equal(conFeriado.totales_por_mes['2026-10'], '13 horas');
  });

  it('cada mes dice debajo de «A favor en» lo mismo en días de franco; las horas extras de planta no cuentan en contrato', () => {
    // 21 horas (4 + 3 + 7 + 7) son 3 días de franco, sin horas sueltas
    const estado = { ...CONTRATO.estado, salidas: [...CONTRATO.estado.salidas, salidaDe(10, '2026-10-22', '18:00'),
      salidaDe(11, '2026-10-23', '22:00'), salidaDe(12, '2026-10-26', '22:00')] };
    assert.equal(tablaDel(CONTRATO, { estado }).meses.find((mes) => mes.mes === '2026-10').a_favor_detalle,
      '3 días de franco');
    // Unas horas extras de la tabla de planta (de cuando era de planta) no van en el día por día ni en los totales
    const conHorasExtras = { ...CONTRATO.estado, horasExtras: [{ id: 1, fecha: '2026-10-06', desde: '18:00', hasta: '21:30' }] };
    assert.deepEqual(tablaDel(CONTRATO, { estado: conHorasExtras }), tablaDel(CONTRATO));
  });

  it('planta no cambia: sus horas extras, sin a_favor_detalle, y las salidas no cuentan', () => {
    const conSalidas = { ...PLANTA.estado, salidas: SALIDAS_DE_OCTUBRE };
    assert.deepEqual(tablaDel(PLANTA, { estado: conSalidas }), tablaDel(PLANTA));
    assert.ok(tablaDel(PLANTA).meses.every((mes) => !('a_favor_detalle' in mes)));
    assert.deepEqual(Object.keys(tablaDel(PLANTA).dias_por_mes['2026-10'][0]),
      ['id', 'fecha', 'fecha_texto', 'desde', 'hasta', 'horario', 'horas_texto', 'nota']);
  });
});

describe('la planilla de un mes (spec 2026-10-27-mi-espacio-horas, secciones 3, 4 y 8)', () => {
  const CLAVES_DEL_DIA = ['fecha', 'fecha_texto', 'fecha_larga', 'tipo', 'feriado', 'finde_texto', 'licencia', 'futuro', 'hoy',
    'entrada', 'salida', 'nota', 'al_mes_anterior', 'horas', 'horas_texto', 'aviso'];

  it('octubre: la cabeza, los días hábiles con los feriados de lunes a viernes, los sábados y domingos y la suma', () => {
    const planilla = planillaDel();
    assert.deepEqual(Object.keys(planilla),
      ['modalidad', 'mes', 'mes_texto', 'hoy', 'anterior', 'siguiente', 'sumar_a', 'dias', 'fines_de_semana', 'entran', 'suma']);
    assert.deepEqual([planilla.modalidad, planilla.mes, planilla.mes_texto, planilla.hoy],
      ['contrato', '2026-10', 'Octubre 2026', '2026-10-27']);
    // Los días hábiles de octubre, el feriado del 12/10 y el sábado 24/10, que tiene una salida
    assert.deepEqual(planilla.dias.map((dia) => dia.fecha), [
      '2026-10-01', '2026-10-02', '2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-12',
      '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22',
      '2026-10-23', '2026-10-24', '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30'
    ]);
    // Los demás sábados y domingos hasta hoy, para «Sumar el día» (el 31/10 todavía no llegó)
    assert.deepEqual(planilla.fines_de_semana.map((dia) => dia.fecha), [
      '2026-10-03', '2026-10-04', '2026-10-10', '2026-10-11', '2026-10-17', '2026-10-18', '2026-10-25'
    ]);
    for (const dia of [...planilla.dias, ...planilla.fines_de_semana]) assert.deepEqual(Object.keys(dia), CLAVES_DEL_DIA, dia.fecha);
    // La suma: 1,5 + 2,5 + 2,5 + 0 + 0 + 4 + 4,5 + 1, la misma de las horas a favor
    assert.deepEqual(planilla.suma,
      { horas: 16, cifra: '16', texto: 'En noviembre vas a tener 2 días de franco y 2 horas a favor.', detalle: '' });
    assert.equal(planilla.suma.horas, horasPorMesDeSalidas(ESTADO_PLANILLA.salidas, FERIADOS_PLANILLA).get('2026-10'));
    assert.equal(planilla.suma.horas, planilla.dias.reduce((suma, dia) => suma + (dia.horas ?? 0), 0));
  });

  it('un día hábil: la salida cuenta desde las 15:00 y la entrada no cuenta; sin salida, sin horas', () => {
    const planilla = planillaDel();
    assert.deepEqual(diaDe(planilla, '2026-10-05'), {
      fecha: '2026-10-05', fecha_texto: 'Lun 05/10', fecha_larga: 'lunes 05/10', tipo: 'habil', feriado: null,
      finde_texto: null, licencia: null, futuro: false, hoy: false, entrada: '08:02', salida: '16:20', nota: null,
      al_mes_anterior: false, horas: 1.5, horas_texto: '1,5 h', aviso: null
    });
    assert.deepEqual(diaDe(planilla, '2026-10-06'), {
      fecha: '2026-10-06', fecha_texto: 'Mar 06/10', fecha_larga: 'martes 06/10', tipo: 'habil', feriado: null,
      finde_texto: null, licencia: null, futuro: false, hoy: false, entrada: null, salida: null, nota: null,
      al_mes_anterior: false, horas: null, horas_texto: '', aviso: null
    });
    // No llega a media hora: «0»; una hora, «1 h»
    assert.deepEqual([diaDe(planilla, '2026-10-16').horas, diaDe(planilla, '2026-10-16').horas_texto], [0, '0']);
    assert.deepEqual([diaDe(planilla, '2026-10-26').horas, diaDe(planilla, '2026-10-26').horas_texto], [1, '1 h']);
  });

  it('el feriado del 12/10, con su nombre, cuenta de la entrada a la salida', () => {
    assert.deepEqual(diaDe(planillaDel(), '2026-10-12'), {
      fecha: '2026-10-12', fecha_texto: 'Lun 12/10', fecha_larga: 'lunes 12/10', tipo: 'feriado',
      feriado: 'Día del Respeto a la Diversidad Cultural', finde_texto: null, licencia: null, futuro: false, hoy: false,
      entrada: '09:21', salida: '12:10', nota: 'Guardia de la mesa de datos', al_mes_anterior: false, horas: 2.5,
      horas_texto: '2,5 h', aviso: null
    });
  });

  it('las licencias: la de día entero con su tipo (y una salida de antes, con su aviso); la de unas horas, con su etiqueta', () => {
    // El tipo de una de día entero es el de la insignia de su fila en la lista de licencias (NOMBRES_TIPO); las de horas, su texto
    const planilla = planillaDel();
    // Las horas a favor de 7 horas del 9/10: el día entero, con la salida guardada de antes, que sigue sumando
    const del9 = diaDe(planilla, '2026-10-09');
    assert.deepEqual(del9.licencia, { texto: 'Horas a favor, el día entero', entera: true });
    assert.deepEqual([del9.salida, del9.horas, del9.horas_texto, del9.aviso],
      ['17:16', 2.5, '2,5 h', 'Ese día tenés una licencia de día entero: revisá esta salida.']);
    // Los estudios del 13 al 15/10 (anteriores al arranque: igual son días de licencia)
    for (const fecha of ['2026-10-13', '2026-10-14', '2026-10-15']) {
      assert.deepEqual(diaDe(planilla, fecha).licencia, { texto: NOMBRES_TIPO.estudios, entera: true }, fecha);
    }
    // Las 2 horas a favor del 20/10: se carga normal
    const del20 = diaDe(planilla, '2026-10-20');
    assert.deepEqual([del20.licencia, del20.horas_texto, del20.aviso], [{ texto: '2 h a favor', entera: false }, '0', null]);
    // El grupo familiar del 30/10, que todavía no llegó
    assert.deepEqual([diaDe(planilla, '2026-10-30').licencia, diaDe(planilla, '2026-10-30').futuro],
      [{ texto: NOMBRES_TIPO.familiar, entera: true }, true]);
    assert.equal(NOMBRES_TIPO.familiar, 'Atención del grupo familiar');
    // El mismo texto que la insignia de esa licencia en la lista de licencias
    assert.equal(diaDe(planilla, '2026-10-30').licencia.texto,
      filasDel(CONTRATO, { estado: ESTADO_PLANILLA }).licencias.find((fila) => fila.id === 4).tipo_nombre);
    // Sin licencia, null
    assert.equal(diaDe(planilla, '2026-10-21').licencia, null);

    // Los demás tipos, en septiembre (el 1/9 es martes): vacaciones que cruzan un fin de semana, la médica, la
    // extraordinaria, un uso autorizado de 7 horas (con las horas como texto, el DECIMAL de la base) y uno de 3, y 1,5 h a
    // favor. La franquicia y el franco no son de contrato: no se muestran
    const estado = conLicencias(CONTRATO.estado,
      licencia(100, 'medica', '2026-09-01'), licencia(101, 'medica_extraordinaria', '2026-09-02'),
      licencia(102, 'uso_autorizado', '2026-09-03', '2026-09-03', '7.0'),
      licencia(103, 'uso_autorizado', '2026-09-04', '2026-09-04', 3),
      licencia(104, 'horas_a_favor', '2026-09-07', '2026-09-07', 1.5),
      licencia(105, 'franquicia', '2026-09-08', '2026-09-08', 7), licencia(106, 'franco', '2026-09-09'),
      licencia(107, 'vacaciones', '2026-09-11', '2026-09-14'));
    const septiembre = planillaDel(estado, { mes: '2026-09' });
    const licenciaDel = (fecha) => diaDe(septiembre, fecha).licencia;
    assert.deepEqual(licenciaDel('2026-09-01'), { texto: NOMBRES_TIPO.medica, entera: true });
    assert.deepEqual(licenciaDel('2026-09-02'), { texto: NOMBRES_TIPO.medica_extraordinaria, entera: true });
    assert.equal(NOMBRES_TIPO.medica_extraordinaria, 'Médica extraordinaria');
    assert.deepEqual(licenciaDel('2026-09-03'), { texto: 'Uso autorizado, el día entero', entera: true });
    assert.deepEqual(licenciaDel('2026-09-04'), { texto: 'Uso autorizado, 3 h', entera: false });
    assert.deepEqual(licenciaDel('2026-09-07'), { texto: '1,5 h a favor', entera: false });
    assert.equal(licenciaDel('2026-09-08'), null);
    assert.equal(licenciaDel('2026-09-09'), null);
    assert.deepEqual(licenciaDel('2026-09-11'), { texto: NOMBRES_TIPO.vacaciones, entera: true });
    assert.deepEqual(licenciaDel('2026-09-14'), { texto: NOMBRES_TIPO.vacaciones, entera: true });
    // El sábado y el domingo del medio de las vacaciones no son días de licencia
    assert.equal(licenciaDel('2026-09-12'), null);
    assert.equal(licenciaDel('2026-09-13'), null);
  });

  it('hoy lleva su marca y se carga; los días que todavía no llegaron, futuro', () => {
    const planilla = planillaDel();
    const marcas = (fecha) => [diaDe(planilla, fecha).hoy, diaDe(planilla, fecha).futuro];
    assert.deepEqual(marcas('2026-10-26'), [false, false]);
    assert.deepEqual(marcas('2026-10-27'), [true, false]);
    for (const fecha of ['2026-10-28', '2026-10-29', '2026-10-30']) assert.deepEqual(marcas(fecha), [false, true], fecha);
    assert.equal(planilla.dias.filter((dia) => dia.futuro).length, 3);
    // En un mes que ya pasó, ninguno
    assert.ok(planillaDel(ESTADO_PLANILLA, { mes: '2026-09' }).dias.every((dia) => !dia.futuro && !dia.hoy));
  });

  it('los sábados y domingos: con una salida, en los días; sin nada y hasta hoy, para sumar; un sábado feriado, con su nombre (Review Focus 2)', () => {
    const planilla = planillaDel();
    assert.deepEqual(diaDe(planilla, '2026-10-24'), {
      fecha: '2026-10-24', fecha_texto: 'Sáb 24/10', fecha_larga: 'sábado 24/10', tipo: 'finde', feriado: null,
      finde_texto: 'Sábado', licencia: null, futuro: false, hoy: false, entrada: '09:00', salida: '13:20',
      nota: 'Relevamiento en el barrio', al_mes_anterior: false, horas: 4.5, horas_texto: '4,5 h', aviso: null
    });
    // El sábado 17/10 es feriado: va con los sábados y domingos para sumar, con `tipo: 'feriado'` y su nombre
    assert.deepEqual(planilla.fines_de_semana.find((dia) => dia.fecha === '2026-10-17'), {
      fecha: '2026-10-17', fecha_texto: 'Sáb 17/10', fecha_larga: 'sábado 17/10', tipo: 'feriado',
      feriado: 'Feriado de prueba en sábado', finde_texto: 'Sábado', licencia: null, futuro: false, hoy: false, entrada: null,
      salida: null, nota: null, al_mes_anterior: false, horas: null, horas_texto: '', aviso: null
    });
    const del18 = planilla.fines_de_semana.find((dia) => dia.fecha === '2026-10-18');
    assert.deepEqual([del18.tipo, del18.feriado, del18.finde_texto], ['finde', null, 'Domingo']);

    // Con una salida, el sábado feriado pasa a los días y cuenta de la entrada a la salida: 3 horas más
    const conSabado = { ...ESTADO_PLANILLA, salidas: [...ESTADO_PLANILLA.salidas, salidaDe(17, '2026-10-17', '12:00', '09:00')] };
    const otra = planillaDel(conSabado);
    const sabado = otra.dias.find((dia) => dia.fecha === '2026-10-17');
    assert.deepEqual([sabado.tipo, sabado.feriado, sabado.finde_texto, sabado.horas, sabado.horas_texto],
      ['feriado', 'Feriado de prueba en sábado', 'Sábado', 3, '3 h']);
    assert.ok(!otra.fines_de_semana.some((dia) => dia.fecha === '2026-10-17'));
    assert.equal(otra.suma.horas, 19);

    // En un mes que ya pasó, todos los sábados y domingos sin nada; si hoy es sábado, ese sábado también
    assert.deepEqual(planillaDel(ESTADO_PLANILLA, { mes: '2026-09' }).fines_de_semana.map((dia) => dia.fecha), [
      '2026-09-05', '2026-09-06', '2026-09-12', '2026-09-13', '2026-09-19', '2026-09-20', '2026-09-26', '2026-09-27'
    ]);
    const unSabado = planillaDel(CONTRATO.estado, { hoy: '2026-10-24' });
    assert.deepEqual(unSabado.fines_de_semana.map((dia) => dia.fecha).slice(-2), ['2026-10-18', '2026-10-24']);
    assert.equal(diaDe(unSabado, '2026-10-24').hoy, true);
    assert.equal(unSabado.dias.at(-1).fecha, '2026-10-30');
  });

  it('una salida que dejó de cerrar: el día que pasó a ser feriado sin entrada no suma y lleva su aviso', () => {
    const filas = [...FILAS_PLANILLA, { ...FERIADO_DIVERSIDAD, id: 4, fecha: '2026-10-21', nombre: 'Feriado cargado después' }];
    const planilla = planillaDel(ESTADO_PLANILLA, { feriados: feriadosDe(filas), filas });
    assert.deepEqual(diaDe(planilla, '2026-10-21'), {
      fecha: '2026-10-21', fecha_texto: 'Mié 21/10', fecha_larga: 'miércoles 21/10', tipo: 'feriado',
      feriado: 'Feriado cargado después', finde_texto: null, licencia: null, futuro: false, hoy: false, entrada: null,
      salida: '19:00', nota: null, al_mes_anterior: false, horas: null, horas_texto: '',
      aviso: 'Ahora es feriado: falta la entrada.'
    });
    assert.equal(planilla.suma.horas, 12);
  });

  it('los nombres de los feriados: los 9 fijos, el primero de la lista si hay dos el mismo día y, sin nombre, «Feriado»', () => {
    // Mayo de 2026: el 1/5 (viernes) y el 25/5 (lunes), fijos, también sin feriados en la tabla
    const mayo = planillaDel(CONTRATO.estado, { mes: '2026-05', feriados: SIN_FERIADOS, filas: [] });
    for (const fecha of ['2026-05-01', '2026-05-25']) {
      assert.deepEqual([diaDe(mayo, fecha).tipo, diaDe(mayo, fecha).feriado], ['feriado', NOMBRES_DE_LOS_FIJOS[fecha.slice(5)]]);
    }
    // Uno de la tabla el mismo día que un fijo: el fijo va primero
    const otro = { ...FERIADO_DIVERSIDAD, id: 5, fecha: '2026-05-25', nombre: 'Otro feriado el mismo día' };
    assert.equal(diaDe(planillaDel(CONTRATO.estado, { mes: '2026-05', feriados: feriadosDe([otro]), filas: [otro] }),
      '2026-05-25').feriado, NOMBRES_DE_LOS_FIJOS['05-25']);
    // Un feriado del Set del que no llegó la fila (los dos salen de la misma tabla: no debería pasar)
    const sinFila = planillaDel(ESTADO_PLANILLA, { feriados: new Set([...FERIADOS_PLANILLA, '2026-10-22']) });
    assert.deepEqual([diaDe(sinFila, '2026-10-22').tipo, diaDe(sinFila, '2026-10-22').feriado], ['feriado', 'Feriado']);
    // Un día hábil no tiene nombre de feriado
    assert.equal(diaDe(planillaDel(), '2026-10-22').feriado, null);
  });

  it('anterior y siguiente: null en el primer mes del rango y en el de hoy; sin mes, el de hoy', () => {
    const navegacion = (mes) => {
      const planilla = planillaDel(ESTADO_PLANILLA, { mes });
      return [planilla.mes, planilla.anterior, planilla.siguiente];
    };
    assert.deepEqual(navegacion('2026-10'), ['2026-10', '2026-09', null]);
    assert.deepEqual(navegacion('2026-09'), ['2026-09', '2026-08', '2026-10']);
    assert.deepEqual(navegacion('2026-01'), ['2026-01', '2025-12', '2026-02']);
    assert.deepEqual(navegacion('2024-01'), ['2024-01', null, '2024-02']);
    assert.deepEqual(navegacion(undefined), ['2026-10', '2026-09', null]);
    assert.deepEqual(navegacion(''), ['2026-10', '2026-09', null]);
  });

  it('la suma: un mes que ya pasó, uno sin horas y el en curso sin horas', () => {
    assert.deepEqual(planillaDel(ESTADO_PLANILLA, { mes: '2026-09' }).suma,
      { horas: 10.5, cifra: '10,5', texto: 'En octubre tenés 1 día de franco y 3,5 horas a favor.', detalle: '' });
    assert.deepEqual(planillaDel(ESTADO_PLANILLA, { mes: '2026-08' }).suma,
      { horas: 0, cifra: '0', texto: 'En agosto no hiciste horas extras.', detalle: '' });
    const sinHoras = { horas: 0, cifra: '0', texto: 'Todavía no sumaste horas extras en octubre.', detalle: '' };
    assert.deepEqual(planillaDel({ ...CONTRATO.estado, salidas: [] }).suma, sinHoras);
    // Un estado sin la clave de las salidas, igual
    const sinSalidas = { ...CONTRATO.estado };
    delete sinSalidas.salidas;
    assert.deepEqual(planillaDel(sinSalidas).suma, sinHoras);
  });

  it('fuera de contrato, con un mes que no sirve o sin un hoy válido, null', () => {
    assert.equal(planillaDel(PLANTA.estado), null);
    assert.equal(planillaDel({ ...CONTRATO.estado, modalidad: null }), null);
    for (const mes of ['2026-11', '2023-12', '2026-13', '2026-1', '2026-10-01', ['2026-10'], 202610]) {
      assert.equal(planillaDel(ESTADO_PLANILLA, { mes }), null, JSON.stringify(mes));
    }
    for (const hoy of [undefined, null, '', 'x', '2026-02-30']) {
      assert.equal(planillaDelMes(ESTADO_PLANILLA, calculoDe(ESTADO_PLANILLA), { mes: '2026-10', hoy }), null, String(hoy));
    }
    for (const raro of [undefined, null, '', 'x', 3, []]) assert.equal(planillaDelMes(raro, null, { hoy: HOY_PLANILLA }), null);
    assert.equal(planillaDelMes(ESTADO_PLANILLA, null, undefined), null);
  });

  it('pasada por JSON queda igual: todo número es un número y todo texto, un texto', () => {
    const planilla = planillaDel();
    sinHuecos(planilla);
    assert.deepEqual(JSON.parse(JSON.stringify(planilla)), planilla);
    sinHuecos(planillaDel(ESTADO_PLANILLA, { mes: '2024-01' }));
  });
});

// Sumar al mes anterior (spec 2026-10-30-mi-espacio-horas-mes-anterior, secciones 4 y 5), con los datos de la maqueta: hoy es
// el miércoles 03/02/2027; enero suma 5,5 h y el martes 02/02 (salida 16:20, 1,5 h) está tildado «Sumar a enero»; el miércoles
// 03/02 (salida 15:50, 1 h), no. Sin feriados de la tabla
describe('sumar al mes anterior', () => {
  const HOY_DEL_TILDE = '2027-02-03';
  const tildada = (salida) => ({ ...salida, al_mes_anterior: true });
  const DE_ENERO = Object.freeze([
    salidaDe(20, '2027-01-05', '17:00'), // 2 h
    salidaDe(21, '2027-01-13', '16:50'), // 2 h
    salidaDe(22, '2027-01-20', '16:20') // 1,5 h
  ]);
  const MARTES_TILDADO = Object.freeze(tildada(salidaDe(23, '2027-02-02', '16:20'))); // 1,5 h, a enero
  const MIERCOLES = Object.freeze(salidaDe(24, '2027-02-03', '15:50')); // 1 h
  const conSalidas = (...salidas) => ({ ...CONTRATO.estado, salidas: [...CONTRATO.estado.salidas, ...salidas] });
  const ESTADO_DEL_TILDE = Object.freeze(conSalidas(...DE_ENERO, MARTES_TILDADO, MIERCOLES));
  const planillaDelTilde = (mes, { estado = ESTADO_DEL_TILDE, hoy = HOY_DEL_TILDE, feriados = SIN_FERIADOS, filas = [] } = {}) =>
    planillaDel(estado, { mes, hoy, feriados, filas });
  const tablaDelTilde = (anio, { estado = ESTADO_DEL_TILDE, hoy = HOY_DEL_TILDE } = {}) => tablaDel(CONTRATO, { estado, hoy, anio });
  const mesDe = (tabla, mes) => tabla.meses.find((fila) => fila.mes === mes);
  // El martes 02/02 como día de la planilla: la forma de cualquier día, con su tilde
  const DIA_TILDADO = Object.freeze({
    fecha: '2027-02-02', fecha_texto: 'Mar 02/02', fecha_larga: 'martes 02/02', tipo: 'habil', feriado: null, finde_texto: null,
    licencia: null, futuro: false, hoy: false, entrada: null, salida: '16:20', nota: null, al_mes_anterior: true, horas: 1.5,
    horas_texto: '1,5 h', aviso: null
  });

  it('la planilla de enero: la cifra suma el martes 02/02 de febrero, con la segunda línea, y lo trae en entran', () => {
    const enero = planillaDelTilde('2027-01');
    assert.deepEqual(enero.suma,
      { horas: 7, cifra: '7', texto: 'En febrero tenés 1 día de franco.', detalle: 'Incluye 1,5 h de febrero.' });
    assert.equal(enero.sumar_a, 'diciembre');
    assert.deepEqual(enero.entran, [DIA_TILDADO]);
    // La cifra es la de las horas a favor (la regla nueva), y no la de sus propios días
    assert.equal(enero.suma.horas, horasPorMesDeSalidas(ESTADO_DEL_TILDE.salidas, SIN_FERIADOS).get('2027-01'));
    assert.equal(enero.dias.reduce((suma, dia) => suma + (dia.horas ?? 0), 0), 5.5);
    // Sus días no están tildados; el de entran es el mismo día que muestra la planilla de febrero
    assert.ok([...enero.dias, ...enero.fines_de_semana].every((dia) => dia.al_mes_anterior === false));
    assert.deepEqual(enero.entran[0], diaDe(planillaDelTilde('2027-02'), '2027-02-02'));
  });

  it('la planilla de febrero: el 02/02 tildado, con sus horas; la cifra sin él y lo que se va a enero', () => {
    const febrero = planillaDelTilde('2027-02');
    assert.deepEqual(diaDe(febrero, '2027-02-02'), DIA_TILDADO);
    assert.deepEqual([diaDe(febrero, '2027-02-03').al_mes_anterior, diaDe(febrero, '2027-02-03').horas], [false, 1]);
    assert.deepEqual(febrero.suma, {
      horas: 1, cifra: '1', texto: 'En marzo vas a tener 1 hora a favor.', detalle: '1,5 h del martes 02/02 suman a enero.'
    });
    assert.equal(febrero.suma.horas, horasPorMesDeSalidas(ESTADO_DEL_TILDE.salidas, SIN_FERIADOS).get('2027-02'));
    // Marzo todavía no llegó: nada entra
    assert.deepEqual(febrero.entran, []);
    assert.equal(febrero.sumar_a, 'enero');
    // Un día sin salida no está tildado
    assert.equal(diaDe(febrero, '2027-02-01').al_mes_anterior, false);
  });

  it('el mes siguiente que ya llegó entra con lo suyo: con hoy en marzo, la planilla de febrero dice las dos cosas', () => {
    // El martes 02/03 (16:20, 1,5 h) tildado «Sumar a febrero»
    const estado = conSalidas(...DE_ENERO, MARTES_TILDADO, MIERCOLES, tildada(salidaDe(25, '2027-03-02', '16:20')));
    const febrero = planillaDelTilde('2027-02', { estado, hoy: '2027-03-10' });
    assert.deepEqual(febrero.suma, {
      horas: 2.5, cifra: '2,5', texto: 'En marzo tenés 2,5 horas a favor.',
      detalle: 'Incluye 1,5 h de marzo. 1,5 h del martes 02/02 suman a enero.'
    });
    assert.deepEqual(febrero.entran.map((dia) => [dia.fecha, dia.horas, dia.al_mes_anterior]), [['2027-03-02', 1.5, true]]);
  });

  it('entran va por fecha y con los nombres de los feriados del año de su fecha (diciembre recibe de enero)', () => {
    // El lunes 04/01/2027, un feriado inventado de la tabla (de la entrada a la salida: 3 h), y el martes 05/01, los dos tildados
    // «Sumar a diciembre»; el miércoles 13/01, no
    const FERIADO_DE_ENERO = { ...FERIADO_SOBERANIA, id: 6, fecha: '2027-01-04', nombre: 'Feriado de prueba en enero', tipo: 'municipal' };
    const estado = conSalidas(tildada(salidaDe(30, '2027-01-05', '17:00')), tildada(salidaDe(31, '2027-01-04', '12:00', '09:00')),
      salidaDe(32, '2027-01-13', '16:50'));
    const diciembre = planillaDelTilde('2026-12', { estado, feriados: feriadosDe([FERIADO_DE_ENERO]), filas: [FERIADO_DE_ENERO] });
    assert.deepEqual(diciembre.entran.map((dia) => [dia.fecha, dia.tipo, dia.feriado, dia.horas, dia.al_mes_anterior]), [
      ['2027-01-04', 'feriado', 'Feriado de prueba en enero', 3, true], ['2027-01-05', 'habil', null, 2, true]
    ]);
    assert.deepEqual(diciembre.suma, {
      horas: 5, cifra: '5', texto: 'En enero tuviste 5 horas a favor.', detalle: 'Incluye 5 h de enero.'
    });
    assert.equal(diciembre.sumar_a, 'noviembre');
    // En la planilla de enero los dos se van a diciembre
    const enero = planillaDelTilde('2027-01', { estado, feriados: feriadosDe([FERIADO_DE_ENERO]), filas: [FERIADO_DE_ENERO] });
    assert.deepEqual([enero.suma.horas, enero.suma.detalle],
      [2, '5 h del lunes 04/01 y del martes 05/01 suman a diciembre.']);
  });

  it('la tabla de 2027: de dónde salen las horas de enero y lo que febrero le da a enero', () => {
    const tabla = tablaDelTilde(2027);
    assert.deepEqual(tabla.meses, [
      {
        mes: '2027-02', mes_texto: 'Febrero 2027', horas_texto: '1 h', horas_detalle: '1,5 h suman a enero',
        a_favor_texto: 'Marzo 2027', a_favor_detalle: '1 hora', usadas_texto: '—', usadas_detalle: '', estado: 'sumando',
        situacion: 'El mes sigue sumando'
      },
      {
        mes: '2027-01', mes_texto: 'Enero 2027', horas_texto: '7 h', horas_detalle: '5,5 h + 1,5 h de febrero',
        a_favor_texto: 'Febrero 2027', a_favor_detalle: '1 día de franco', usadas_texto: '—', usadas_detalle: '',
        estado: 'en_uso', situacion: '7 h para usar hasta el 26/02'
      }
    ]);
  });

  it('el detalle de las horas: sin horas propias, «suma» con 1 h, y las dos cosas separadas por « · »', () => {
    // Febrero sin el miércoles: lo único que recibe enero es el martes
    const sinPropias = tablaDelTilde(2027, { estado: conSalidas(MARTES_TILDADO) });
    assert.deepEqual([mesDe(sinPropias, '2027-01').horas_texto, mesDe(sinPropias, '2027-01').horas_detalle],
      ['1,5 h', '1,5 h de febrero']);
    // El miércoles (1 h) tildado y el martes no
    const deUnaHora = tablaDelTilde(2027, { estado: conSalidas(...DE_ENERO, { ...MARTES_TILDADO, al_mes_anterior: false },
      tildada(MIERCOLES)) });
    assert.deepEqual([mesDe(deUnaHora, '2027-02').horas_texto, mesDe(deUnaHora, '2027-02').horas_detalle],
      ['1,5 h', '1 h suma a enero']);
    assert.deepEqual([mesDe(deUnaHora, '2027-01').horas_texto, mesDe(deUnaHora, '2027-01').horas_detalle],
      ['6,5 h', '5,5 h + 1 h de febrero']);
    // Febrero recibe de marzo y le da a enero
    const lasDos = tablaDelTilde(2027, {
      estado: conSalidas(...DE_ENERO, MARTES_TILDADO, MIERCOLES, tildada(salidaDe(25, '2027-03-02', '16:20'))), hoy: '2027-03-10'
    });
    assert.deepEqual([mesDe(lasDos, '2027-02').horas_texto, mesDe(lasDos, '2027-02').horas_detalle],
      ['2,5 h', '1 h + 1,5 h de marzo · 1,5 h suman a enero']);
    assert.deepEqual([mesDe(lasDos, '2027-03').horas_texto, mesDe(lasDos, '2027-03').horas_detalle], ['0 h', '1,5 h suman a febrero']);
  });

  it('un mes cuyas horas pasan todas al anterior tiene su fila: 0 h, sumando y, cuando terminó, «Sin horas a favor»', () => {
    const estado = conSalidas(...DE_ENERO, MARTES_TILDADO);
    const fila = {
      mes: '2027-02', mes_texto: 'Febrero 2027', horas_texto: '0 h', horas_detalle: '1,5 h suman a enero',
      a_favor_texto: 'Marzo 2027', a_favor_detalle: '', usadas_texto: '—', usadas_detalle: '', estado: 'sumando',
      situacion: 'El mes sigue sumando'
    };
    assert.deepEqual(mesDe(tablaDelTilde(2027, { estado }), '2027-02'), fila);
    assert.deepEqual(mesDe(tablaDelTilde(2027, { estado, hoy: '2027-04-12' }), '2027-02'),
      { ...fila, estado: 'sin_horas', situacion: 'Sin horas a favor' });
    // Sus días se ven en el día por día, con el total del mes
    const tabla = tablaDelTilde(2027, { estado });
    assert.deepEqual(tabla.dias_por_mes['2027-02'].map((dia) => [dia.fecha, dia.suma_a]), [['2027-02-02', 'Suma a enero']]);
    assert.equal(tabla.totales_por_mes['2027-02'], '0 horas');
    // Con un uso de más en marzo (un faltante), lo de siempre: sus usos y su situación
    const conUso = conLicencias(estado, licencia(100, 'horas_a_favor', '2027-03-04', '2027-03-04', 2));
    const conElUso = mesDe(tablaDelTilde(2027, { estado: conUso, hoy: '2027-04-12' }), '2027-02');
    assert.deepEqual([conElUso.horas_texto, conElUso.usadas_texto, conElUso.usadas_detalle, conElUso.estado, conElUso.situacion],
      ['0 h', '2 h', '04/03: 2 h', 'usadas', 'Todas usadas']);
  });

  it('un mes con una salida que no llega a media hora también tiene fila', () => {
    const estado = conSalidas(...DE_ENERO, salidaDe(24, '2027-02-03', '15:05'));
    const fila = mesDe(tablaDelTilde(2027, { estado }), '2027-02');
    assert.deepEqual([fila.horas_texto, fila.horas_detalle, fila.a_favor_texto, fila.a_favor_detalle, fila.estado, fila.situacion],
      ['0 h', '', 'Marzo 2027', '', 'sumando', 'El mes sigue sumando']);
    const terminado = mesDe(tablaDelTilde(2027, { estado, hoy: '2027-04-12' }), '2027-02');
    assert.deepEqual([terminado.estado, terminado.situacion], ['sin_horas', 'Sin horas a favor']);
    // Un mes sin salidas ni horas, no
    assert.equal(mesDe(tablaDelTilde(2027, { estado }), '2027-03'), undefined);
  });

  it('el día por día: el tildado con «Suma a enero» en su mes, y al final de enero, «De febrero»', () => {
    const tabla = tablaDelTilde(2027);
    assert.deepEqual(Object.keys(tabla.dias_por_mes), ['2027-02', '2027-01']);
    const MARTES = {
      id: 23, fecha: '2027-02-02', fecha_texto: 'Mar 02/02', tipo_texto: '', horario: 'Salida 16:20', entrada_texto: '',
      horas: 1.5, horas_texto: '1,5 h', cero: false, nota: null, aviso: null
    };
    assert.deepEqual(tabla.dias_por_mes['2027-02'], [
      {
        id: 24, fecha: '2027-02-03', fecha_texto: 'Mié 03/02', tipo_texto: '', horario: 'Salida 15:50', entrada_texto: '',
        horas: 1, horas_texto: '1 h', cero: false, nota: null, aviso: null, suma_a: ''
      },
      { ...MARTES, suma_a: 'Suma a enero' }
    ]);
    assert.deepEqual(tabla.dias_por_mes['2027-01'].map((dia) => dia.fecha), ['2027-01-20', '2027-01-13', '2027-01-05', '2027-02-02']);
    assert.deepEqual(tabla.dias_por_mes['2027-01'].at(-1), { ...MARTES, tipo_texto: 'De febrero', suma_a: '', de_otro_mes: true });
    // Los demás, sin la marca
    assert.ok(tabla.dias_por_mes['2027-01'].slice(0, -1).every((dia) => dia.suma_a === '' && !('de_otro_mes' in dia)));
    // El total de cada mes es el de su fila: lo que suma con la regla nueva
    assert.deepEqual(tabla.totales_por_mes, { '2027-02': '1 hora', '2027-01': '7 horas' });
  });

  it('los que entran van por fecha al final, y uno de un sábado dice «De febrero» en lugar de «Sábado»', () => {
    const estado = conSalidas(...DE_ENERO, tildada(salidaDe(26, '2027-02-04', '16:20')), MARTES_TILDADO,
      tildada(salidaDe(27, '2027-02-06', '12:00', '09:00')));
    const enero = tablaDelTilde(2027, { estado }).dias_por_mes['2027-01'];
    assert.deepEqual(enero.map((dia) => [dia.fecha, dia.tipo_texto, dia.horario]), [
      ['2027-01-20', '', 'Salida 16:20'], ['2027-01-13', '', 'Salida 16:50'], ['2027-01-05', '', 'Salida 17:00'],
      ['2027-02-02', 'De febrero', 'Salida 16:20'], ['2027-02-04', 'De febrero', 'Salida 16:20'],
      ['2027-02-06', 'De febrero', 'De 09:00 a 12:00']
    ]);
    assert.equal(tablaDelTilde(2027, { estado }).totales_por_mes['2027-01'], '11,5 horas');
  });

  it('cruzando el año: el martes 05/01/2027 tildado suma a diciembre de 2026, y cada tabla lo lista donde va', () => {
    const estado = conSalidas(tildada(salidaDe(30, '2027-01-05', '17:00')), salidaDe(31, '2027-01-13', '16:50'));
    const de2026 = tablaDelTilde(2026, { estado });
    const diciembre = mesDe(de2026, '2026-12');
    assert.deepEqual([diciembre.horas_texto, diciembre.horas_detalle, diciembre.a_favor_texto], ['2 h', '2 h de enero', 'Enero 2027']);
    assert.deepEqual(de2026.meses.map((fila) => fila.mes), ['2026-12', '2026-10', '2026-09']);
    assert.deepEqual(Object.keys(de2026.dias_por_mes), ['2026-12', '2026-10', '2026-09']);
    assert.deepEqual(de2026.dias_por_mes['2026-12'].map((dia) => [dia.fecha, dia.tipo_texto, dia.suma_a, dia.de_otro_mes]),
      [['2027-01-05', 'De enero', '', true]]);
    assert.equal(de2026.totales_por_mes['2026-12'], '2 horas');
    // La de 2027: enero lo lista en su mes, con «Suma a diciembre»
    const de2027 = tablaDelTilde(2027, { estado });
    assert.deepEqual(de2027.dias_por_mes['2027-01'].map((dia) => [dia.fecha, dia.tipo_texto, dia.suma_a]),
      [['2027-01-13', '', ''], ['2027-01-05', '', 'Suma a diciembre']]);
    assert.deepEqual([mesDe(de2027, '2027-01').horas_texto, mesDe(de2027, '2027-01').horas_detalle], ['2 h', '2 h suman a diciembre']);
    assert.equal(de2027.totales_por_mes['2027-01'], '2 horas');
    // Las planillas dicen lo mismo: diciembre lo recibe y enero lo da
    const diciembreEnLaPlanilla = planillaDelTilde('2026-12', { estado });
    assert.deepEqual([diciembreEnLaPlanilla.suma.horas, diciembreEnLaPlanilla.suma.detalle], [2, 'Incluye 2 h de enero.']);
    assert.deepEqual(diciembreEnLaPlanilla.entran.map((dia) => dia.fecha), ['2027-01-05']);
    const eneroEnLaPlanilla = planillaDelTilde('2027-01', { estado });
    assert.deepEqual([eneroEnLaPlanilla.sumar_a, eneroEnLaPlanilla.suma.horas, eneroEnLaPlanilla.suma.detalle],
      ['diciembre', 2, '2 h del martes 05/01 suman a diciembre.']);
  });

  it('sin tildes, nada se mueve: sin detalle, sin entran y sin marcas', () => {
    const sinTildes = conSalidas(...DE_ENERO, { ...MARTES_TILDADO, al_mes_anterior: false }, MIERCOLES);
    for (const mes of ['2027-01', '2027-02']) {
      const planilla = planillaDelTilde(mes, { estado: sinTildes });
      assert.deepEqual([planilla.suma.detalle, planilla.entran], ['', []], mes);
      assert.ok(planilla.dias.every((dia) => dia.al_mes_anterior === false), mes);
    }
    assert.equal(planillaDelTilde('2027-01', { estado: sinTildes }).suma.horas, 5.5);
    const tabla = tablaDelTilde(2027, { estado: sinTildes });
    assert.ok(tabla.meses.every((fila) => fila.horas_detalle === ''));
    assert.ok(Object.values(tabla.dias_por_mes).flat().every((dia) => dia.suma_a === '' && !('de_otro_mes' in dia)));
    assert.deepEqual(tabla.totales_por_mes, { '2027-02': '2,5 horas', '2027-01': '5,5 horas' });
  });

  it('pasadas por JSON quedan igual: todo número es un número y todo texto, un texto', () => {
    for (const valor of [planillaDelTilde('2027-01'), planillaDelTilde('2027-02'), tablaDelTilde(2027), tablaDelTilde(2026)]) {
      sinHuecos(valor);
      assert.deepEqual(JSON.parse(JSON.stringify(valor)), valor);
    }
  });
});

describe('el próximo feriado', () => {
  it('el próximo que rige y cae de lunes a viernes', () => {
    assert.deepEqual(proximoFeriadoDe([FERIADO_SOBERANIA], HOY),
      { fecha: '2026-11-23', cuando: 'Lunes 23/11', nombre: 'Día de la Soberanía Nacional' });
  });

  it('uno que cae domingo se saltea', () => {
    const domingo = { ...FERIADO_SOBERANIA, id: 2, fecha: '2026-11-01', nombre: 'Uno en domingo' };
    assert.equal(proximoFeriadoDe([domingo, FERIADO_SOBERANIA], HOY).fecha, '2026-11-23');
  });

  it('sin feriados en la tabla, el próximo fijo; y del año siguiente', () => {
    assert.deepEqual(proximoFeriadoDe([], HOY),
      { fecha: '2026-12-08', cuando: 'Martes 08/12', nombre: NOMBRES_DE_LOS_FIJOS['12-08'] });
    assert.deepEqual(proximoFeriadoDe([], '2026-12-26'),
      { fecha: '2027-01-01', cuando: 'Viernes 01/01', nombre: NOMBRES_DE_LOS_FIJOS['01-01'] });
  });

  it('uno que ese año no rige no cuenta, y hoy no es «el próximo»', () => {
    const noRige = { ...FERIADO_SOBERANIA, se_repite: 1, no_rige: [2026] };
    assert.equal(proximoFeriadoDe([noRige], HOY).fecha, '2026-12-08');
    assert.equal(proximoFeriadoDe([FERIADO_SOBERANIA], '2026-11-23').fecha, '2026-12-08');
  });

  it('sin un hoy válido, null', () => {
    for (const raro of [undefined, null, '', 'x', 3]) assert.equal(proximoFeriadoDe([FERIADO_SOBERANIA], raro), null);
  });
});

// Los días restituibles (spec 2026-10-31-mi-espacio-dias-restituidos, 4 y 7), con Julieta: sus vacaciones del 11/12/2026 al
// 08/01/2027 incluyen los asuetos del 24 y el 31/12/2026, cargados después (la foto los guarda). Sin foto, el asueto ya estaba
describe('los días restituibles (spec 2026-10-31-mi-espacio-dias-restituidos)', () => {
  const sinFoto = { ...JULIETA.estado, restituibles: [] };
  const calculoDeJulieta = (estado, hoy) => calcular(estado, { hoy, feriados: ASUETOS });
  const filasDeJulieta = (estado, hoy, anio = 2026) => filasDeLicencias(estado, calculoDeJulieta(estado, hoy),
    { anio, hoy, persona: JULIETA.persona, feriados: ASUETOS });
  const resumenDeJulieta = (estado, hoy) => resumenDe({
    persona: JULIETA.persona, estado, calculo: calculoDeJulieta(estado, hoy), hoy, feriados: ASUETOS, hoyYManana: HOY_Y_MANANA
  });

  // Review Focus 1: las vacaciones conservan sus días
  it('la fila de las vacaciones sigue diciendo 19 días, de la licencia 2024', () => {
    for (const anio of [2026, 2027]) {
      const [fila] = filasDeJulieta(JULIETA.estado, '2027-01-11', anio).licencias;
      assert.equal(fila.cantidad_texto, '19 días hábiles de 29 corridos', String(anio));
      assert.equal(fila.de_licencias_texto, 'De la licencia 2024.', String(anio));
    }
    // Sin foto, como siempre: 17
    assert.equal(filasDeJulieta(sinFoto, '2027-01-11').licencias[0].cantidad_texto, '17 días hábiles de 29 corridos');
  });

  it('la banda no dice «Perdés» y no hay faltantes', () => {
    const conLaFoto = resumenDeJulieta(JULIETA.estado, '2026-12-22');
    assert.deepEqual(conLaFoto.faltantes, []);
    assert.ok(!conLaFoto.titular.bajada.some((oracion) => oracion.texto.startsWith('Perdés')),
      JSON.stringify(conLaFoto.titular.bajada));
    // Sin foto, los 2 días que libera el asueto se pierden (como hasta ahora)
    assert.ok(resumenDeJulieta(sinFoto, '2026-12-22').titular.bajada
      .some((oracion) => oracion.texto === 'Perdés 2 de la 2024 (vencen el 31/12/2026).'));
  });

  it('«Cargar licencia» no ofrece «Días restituidos» como un tipo más: solo una opción por grupo por restituir', () => {
    for (const resumen of [resumenDeJulieta(sinFoto, '2027-01-11'), resumenDel(PLANTA), resumenDel(CONTRATO)]) {
      assert.ok(resumen.tipos.length > 0);
      assert.ok(!resumen.tipos.some((opcion) => opcion.tipo === 'restituidos'), JSON.stringify(resumen.tipos));
    }
    // Con un grupo por restituir del caso A, su opción, siempre con su grupo
    const conElGrupo = resumenDeJulieta(JULIETA.estado, '2027-01-11').tipos.filter((opcion) => opcion.tipo === 'restituidos');
    assert.equal(conElGrupo.length, 1);
    assert.ok(conElGrupo.every((opcion) => typeof opcion.grupo === 'string' && opcion.grupo !== ''));
  });

  it('una carga de días restituidos tiene su nombre y su filtro, y cuenta sus días hábiles', () => {
    const restituidos = licencia(2, 'restituidos', '2027-04-12', '2027-04-13');
    const estado = { ...JULIETA.estado, licencias: [...JULIETA.estado.licencias, restituidos] };
    const lista = filasDeJulieta(estado, '2027-01-11', 2027);
    assert.deepEqual(lista.filtros.find((filtro) => filtro.tipo === 'restituidos'),
      { tipo: 'restituidos', nombre: 'Días restituidos', cantidad: 1 });
    // Su filtro va justo después de «Vacaciones», como en TIPOS_POR_MODALIDAD (no al final, como en TIPOS_LICENCIA)
    const conMedica = { ...estado, licencias: [...estado.licencias, licencia(3, 'medica', '2027-02-01', '2027-02-02')] };
    assert.deepEqual(filasDeJulieta(conMedica, '2027-01-11', 2027).filtros.map(({ tipo, nombre }) => [tipo, nombre]), [
      ['todas', 'Todas'], ['vacaciones', 'Vacaciones'], ['restituidos', 'Días restituidos'], ['medica', 'Atención médica']
    ]);
    const fila = lista.licencias.find((otra) => otra.tipo === 'restituidos');
    assert.equal(fila.tipo_nombre, 'Días restituidos');
    assert.equal(fila.cantidad_texto, '2 días hábiles');
    // No sale de ninguna licencia: no entra en el reparto (y, sin su pedido, no dice de qué licencia son ni cómo corregirla)
    assert.equal(fila.de_licencias_texto, '');
    assert.equal(fila.restituidos, null);
    sinHuecos(lista);
  });
});

// El Resumen y la lista de Licencias con los días por restituir (spec 2026-10-31-mi-espacio-dias-restituidos, 5, 7 y 9), en
// los momentos de la maqueta. Julieta vuelve el lunes 11/01/2027: sus vacaciones del 11/12/2026 al 08/01/2027 (19 días, todos
// de la 2024) incluyen los asuetos del 24 y el 31/12/2026, cargados el 22/12. Los textos son los de la maqueta (`MQ.T`),
// escritos acá a mano
describe('el Resumen y la lista de los días restituidos (spec 2026-10-31-mi-espacio-dias-restituidos, 5, 7 y 9)', () => {
  const T = Object.freeze({
    avisoA: 'Los asuetos del 24 y el 31/12/2026 cayeron en tus vacaciones: tenés 2 días restituidos de la licencia 2024. '
      + 'Como esa licencia ya venció, tomalos todos juntos, empezando a más tardar el viernes 30/04/2027, con la nota al '
      + 'Director General. Si no, se pierden.',
    bajadaA: 'Además, 2 restituidos de la 2024: empezá a tomarlos a más tardar el viernes 30/04.',
    venceTituloA: '2 días restituidos de la 2024',
    venceTexto: 'Vencen el viernes 30/04, en 29 días.',
    botonA: 'Cargar los días restituidos',
    filaA: '2 días por restituir (asuetos del 24/12 y el 31/12/2026): empezá a tomarlos a más tardar el 30/04/2027.',
    filaCargados: 'Los 2 días restituidos están cargados del 12/04 al 13/04/2027.',
    filaPerdidos: '2 días por restituir: se perdieron el 30/04/2027.',
    tipoA: '2 de la 2024 · empezar hasta el 30/04',
    ayudaFechasA: 'Los 2 días van juntos: elegí desde cuándo y Mi espacio pone el «Hasta». Podés empezar del 11/01/2027 al '
      + 'viernes 30/04/2027.',
    deLicenciasRestituidos: 'Restituidos de la licencia 2024 por los asuetos del 24/12 y el 31/12/2026.',
    avisoB: 'Los asuetos del 24 y el 31/12/2026 cayeron en tus vacaciones: podés pedir que te restituyan 2 días a tu licencia '
      + '2025. Pedilo con la nota al Director General a más tardar el viernes 30/04/2027. Si no, se pierden.',
    bajadaB: 'Además, 2 por restituir: pedí la restitución a más tardar el viernes 30/04.',
    venceTituloB: '2 días para restituir a la 2025',
    botonB: 'Pedir la restitución',
    filaB: '2 días por restituir a la licencia 2025 (asuetos del 24/12 y el 31/12/2026): pedí la restitución a más tardar el '
      + '30/04/2027.',
    filaPedida: 'Restitución pedida el 01/04/2027: los 2 días volvieron a la licencia 2025.',
    hechoB: 'Los 2 días volvieron a tu licencia 2025: te quedan 23 días de vacaciones.'
  });
  const VUELVE = '2027-01-11';
  const ABRIL = '2027-04-01';
  const MAYO = '2027-05-03';
  const [VACACIONES] = JULIETA.estado.licencias;
  const DE_JULIETA = Object.freeze({ tipo: 'vacaciones', desde: '2026-12-11', hasta: '2027-01-08' });
  // Un pedido (de la variante B, si no se dice otra cosa) y la foto de Julieta sellada en la tanda 0 y enlazada a él
  const pedidoDe = (id, extra = {}) => ({
    id, licencia_id: 1, anio: 2025, caso: 'restituir', dias: 2, primer_asueto: '2026-12-24', tanda: 0, fecha: ABRIL,
    carga_id: null, activo: 1, licencia: { ...DE_JULIETA, activo: 1 }, ...extra
  });
  const fotoSellada = (restitucionId) =>
    JULIETA.estado.restituibles.map((fila) => ({ ...fila, tanda: 0, restitucion_id: restitucionId }));
  const saldos = (porAnio) =>
    Object.entries(porAnio).map(([anio, cantidad]) => ({ concepto: 'vacaciones', anio: Number(anio), cantidad }));
  // La variante B (spec, 5): las mismas vacaciones, con 20 de la 2025 y sin saldo de la 2024; y con la restitución pedida
  const VARIANTE_B = Object.freeze({ ...JULIETA.estado, saldos: saldos({ 2025: 20, 2026: 10 }) });
  const B_PEDIDA = Object.freeze({ ...VARIANTE_B, restituibles: fotoSellada(10), restituciones: [pedidoDe(10)] });
  // Los días de la 2024 cargados del 12/04 al 13/04/2027 (la carga 2, con su pedido del caso A)
  const CARGA_A = Object.freeze({ id: 2, tipo: 'restituidos', desde: '2027-04-12', hasta: '2027-04-13', horas: null });
  const CARGADOS = Object.freeze({
    ...JULIETA.estado, licencias: [VACACIONES, CARGA_A], restituibles: fotoSellada(10),
    restituciones: [pedidoDe(10, { anio: 2024, caso: 'tomar', carga_id: 2 })]
  });

  const calculoDeJulieta = (estado, hoy, feriados = ASUETOS) => calcular(estado, { hoy, feriados });
  const resumenDeJulieta = (estado, hoy, { feriados = ASUETOS, vinculos } = {}) => resumenDe({
    persona: JULIETA.persona, estado, calculo: calculoDeJulieta(estado, hoy, feriados), hoy, feriados,
    hoyYManana: HOY_Y_MANANA, vinculos
  });
  const filasDeJulieta = (estado, hoy, { anio = 2027, feriados = ASUETOS } = {}) =>
    filasDeLicencias(estado, calculoDeJulieta(estado, hoy, feriados), { anio, hoy, persona: JULIETA.persona, feriados });
  const filaDe = (estado, hoy, id = 1, opciones) =>
    filasDeJulieta(estado, hoy, opciones).licencias.find((fila) => fila.id === id);

  const ACCION_A = Object.freeze({
    texto: T.botonA, tipo: 'restituidos', grupo: '1-2024-0', restitucion: { licencia_id: 1, anio: 2024, tanda: 0 }
  });
  const ACCION_B = Object.freeze({
    texto: T.botonB, tipo: 'restitucion', grupo: '1-2025-0', restitucion: { licencia_id: 1, anio: 2025, tanda: 0 }
  });

  it('el 11/01/2027, al volver: el aviso con «ya venció», la oración de la banda sin ámbar y nada en «Vence pronto»', () => {
    const resumen = resumenDeJulieta(JULIETA.estado, VUELVE);
    assert.deepEqual(resumen.restituciones, [{ clave: '1-2024-0', texto: T.avisoA, accion: ACCION_A }]);
    assert.equal(resumen.titular.cifra, '35');
    assert.deepEqual(resumen.titular.bajada, [
      { texto: '15 vencen el 31/12/2027.', vence: false },
      { texto: 'Otros 20 se habilitan el 1/7/2027 y el 1/1/2028.', vence: false },
      { texto: T.bajadaA, vence: false }
    ]);
    // Todavía no está en «Vence pronto» (entra los últimos 30 días) y no prende la marca: un grupo no es un faltante
    assert.deepEqual(resumen.vence_pronto, []);
    assert.equal(resumen.marca, false);
    assert.deepEqual(resumen.faltantes, []);
    assert.deepEqual(resumen.para_revisar, []);
    sinHuecos(resumen);
  });

  it('antes del vencimiento de la licencia, el aviso dice «Como esa licencia vence el 31/12/2026, antes del plazo»', () => {
    const [aviso] = resumenDeJulieta(JULIETA.estado, '2026-12-22').restituciones;
    assert.equal(aviso.texto, 'Los asuetos del 24 y el 31/12/2026 cayeron en tus vacaciones: tenés 2 días restituidos de la '
      + 'licencia 2024. Como esa licencia vence el 31/12/2026, antes del plazo, tomalos todos juntos, empezando a más tardar el '
      + 'viernes 30/04/2027, con la nota al Director General. Si no, se pierden.');
    assert.deepEqual(aviso.accion, ACCION_A);
  });

  it('el 01/04/2027: «Vence pronto» con su acción, la oración de la banda en ámbar y la marca', () => {
    const resumen = resumenDeJulieta(JULIETA.estado, ABRIL);
    assert.deepEqual(resumen.vence_pronto, [{
      fecha: '2027-04-30', dia: '30', mes: 'abr', titulo: T.venceTituloA, texto: T.venceTexto, accion: ACCION_A
    }]);
    assert.equal(resumen.marca, true);
    assert.deepEqual(resumen.titular.bajada.at(-1), { texto: T.bajadaA, vence: true });
    assert.deepEqual(resumen.restituciones, [{ clave: '1-2024-0', texto: T.avisoA, accion: ACCION_A }]);
    assert.equal(resumen.titular.cifra, '35');
    sinHuecos(resumen);
  });

  it('«Vence pronto» y el ámbar, desde 30 días corridos antes del plazo hasta el plazo', () => {
    const estaEnVencePronto = (hoy) => resumenDeJulieta(JULIETA.estado, hoy).vence_pronto.length === 1;
    const enAmbar = (hoy) => resumenDeJulieta(JULIETA.estado, hoy).titular.bajada.at(-1).vence;
    assert.equal(estaEnVencePronto('2027-03-30'), false);
    assert.equal(enAmbar('2027-03-30'), false);
    assert.equal(estaEnVencePronto('2027-03-31'), true);
    assert.equal(enAmbar('2027-03-31'), true);
    const [elDia] = resumenDeJulieta(JULIETA.estado, '2027-04-30').vence_pronto;
    assert.equal(elDia.texto, 'Vencen hoy.');
    // Pasado el plazo, perdidos: ni aviso, ni «Vence pronto», ni oración, ni marca
    const pasado = resumenDeJulieta(JULIETA.estado, MAYO);
    assert.deepEqual([pasado.restituciones, pasado.vence_pronto, pasado.marca], [[], [], false]);
    assert.ok(!pasado.titular.bajada.some((oracion) => oracion.texto.startsWith('Además')));
  });

  it('las opciones de «Cargar licencia»: una por grupo por restituir del caso A, justo después de las vacaciones', () => {
    const { tipos } = resumenDeJulieta(JULIETA.estado, VUELVE);
    assert.deepEqual(tipos.map((opcion) => opcion.tipo),
      ['vacaciones', 'restituidos', 'franquicia', 'medica', 'familiar', 'franco', 'medica_extraordinaria', 'maternidad']);
    assert.deepEqual(tipos[1], {
      tipo: 'restituidos', grupo: '1-2024-0', restitucion: { licencia_id: 1, anio: 2024, tanda: 0 }, nombre: 'Días restituidos',
      queda_texto: T.tipoA, dias: 2, ayuda_desde: T.ayudaFechasA, ayuda_hasta: 'Lo pone Mi espacio: 2 días hábiles.'
    });
    // Ni del caso B, ni ya cargados, ni perdidos
    for (const [estado, hoy] of [[VARIANTE_B, ABRIL], [CARGADOS, ABRIL], [JULIETA.estado, MAYO], [B_PEDIDA, ABRIL]]) {
      assert.ok(!resumenDeJulieta(estado, hoy).tipos.some((opcion) => opcion.tipo === 'restituidos'), hoy);
    }
  });

  it('la fila de las vacaciones al volver: siguen con 19 días y dicen los días por restituir, con su botón', () => {
    for (const anio of [2026, 2027]) {
      const fila = filaDe(JULIETA.estado, VUELVE, 1, { anio });
      assert.equal(fila.cantidad_texto, '19 días hábiles de 29 corridos');
      assert.equal(fila.de_licencias_texto, 'De la licencia 2024.');
      assert.deepEqual(fila.restituciones, [
        { texto: T.filaA, aviso: true, accion: ACCION_A, restitucion_id: null, puede_borrar: false, anio: 2024 }
      ]);
      assert.equal(Object.hasOwn(fila, 'restituidos'), false);
    }
  });

  it('después de cargarlos: sin aviso, la línea de las vacaciones con las fechas de la carga y la fila de los días restituidos', () => {
    const resumen = resumenDeJulieta(CARGADOS, ABRIL);
    assert.deepEqual([resumen.restituciones, resumen.vence_pronto, resumen.marca], [[], [], false]);
    assert.equal(resumen.titular.cifra, '35');
    assert.ok(!resumen.titular.bajada.some((oracion) => oracion.texto.startsWith('Además')));

    const lista = filasDeJulieta(CARGADOS, ABRIL);
    assert.deepEqual(lista.filtros.map(({ tipo, nombre, cantidad }) => [tipo, nombre, cantidad]),
      [['todas', 'Todas', 2], ['vacaciones', 'Vacaciones', 1], ['restituidos', 'Días restituidos', 1]]);
    const vacaciones = lista.licencias.find((fila) => fila.id === 1);
    assert.equal(vacaciones.cantidad_texto, '19 días hábiles de 29 corridos');
    assert.deepEqual(vacaciones.restituciones, [
      { texto: T.filaCargados, aviso: false, accion: null, restitucion_id: null, puede_borrar: false, anio: 2024 }
    ]);
    const restituidos = lista.licencias.find((fila) => fila.id === 2);
    assert.equal(restituidos.tipo_nombre, 'Días restituidos');
    assert.equal(restituidos.cantidad_texto, '2 días hábiles');
    assert.equal(restituidos.proxima, true);
    assert.equal(restituidos.de_licencias_texto, T.deLicenciasRestituidos);
    assert.deepEqual(restituidos.restituidos,
      { grupo: '1-2024-0', ayuda_desde: T.ayudaFechasA, ayuda_hasta: 'Lo pone Mi espacio: 2 días hábiles.', dias: 2 });
    assert.deepEqual(restituidos.restituciones, []);
    sinHuecos(lista);
  });

  it('de un solo día: «Restituido de la licencia 2024 por el asueto del 24/12/2026.»', () => {
    const unDia = {
      ...CARGADOS, licencias: [VACACIONES, { ...CARGA_A, hasta: '2027-04-12' }], restituibles: fotoSellada(10).slice(0, 1),
      restituciones: [pedidoDe(10, { anio: 2024, caso: 'tomar', carga_id: 2, dias: 1 })]
    };
    const restituidos = filaDe(unDia, ABRIL, 2);
    assert.equal(restituidos.de_licencias_texto, 'Restituido de la licencia 2024 por el asueto del 24/12/2026.');
    assert.equal(restituidos.restituidos.ayuda_hasta, 'Lo pone Mi espacio: 1 día hábil.');
    assert.equal(restituidos.restituidos.dias, 1);
  });

  it('el 03/05/2027 sin cargarlos: la línea en gris, sin botón ni aviso', () => {
    const fila = filaDe(JULIETA.estado, MAYO);
    assert.deepEqual(fila.restituciones, [
      { texto: T.filaPerdidos, aviso: false, accion: null, restitucion_id: null, puede_borrar: false, anio: 2024 }
    ]);
    assert.equal(fila.cantidad_texto, '19 días hábiles de 29 corridos');
  });

  it('la variante B: el aviso, «Vence pronto», la banda y la fila piden la restitución', () => {
    const resumen = resumenDeJulieta(VARIANTE_B, ABRIL);
    assert.deepEqual(resumen.restituciones, [{ clave: '1-2025-0', texto: T.avisoB, accion: ACCION_B }]);
    assert.equal(resumen.titular.cifra, '21');
    assert.deepEqual(resumen.titular.bajada, [
      { texto: '1 vence el 31/12/2027.', vence: false },
      { texto: 'Otros 20 se habilitan el 1/7/2027 y el 1/1/2028.', vence: false },
      { texto: T.bajadaB, vence: true }
    ]);
    assert.deepEqual(resumen.vence_pronto, [{
      fecha: '2027-04-30', dia: '30', mes: 'abr', titulo: T.venceTituloB, texto: T.venceTexto, accion: ACCION_B
    }]);
    assert.equal(resumen.marca, true);
    assert.deepEqual(filaDe(VARIANTE_B, ABRIL).restituciones, [
      { texto: T.filaB, aviso: true, accion: ACCION_B, restitucion_id: null, puede_borrar: false, anio: 2025 }
    ]);
  });

  it('la variante B, pedida: «Te quedan» pasa de 21 a 23, la línea con el pedido y se puede borrar hasta el plazo', () => {
    const resumen = resumenDeJulieta(B_PEDIDA, ABRIL);
    assert.equal(resumen.titular.cifra, '23');
    assert.deepEqual([resumen.restituciones, resumen.vence_pronto, resumen.marca, resumen.para_revisar], [[], [], false, []]);
    assert.deepEqual(resumen.titular.bajada, [
      { texto: '3 vencen el 31/12/2027.', vence: false },
      { texto: 'Otros 20 se habilitan el 1/7/2027 y el 1/1/2028.', vence: false }
    ]);
    const fila = filaDe(B_PEDIDA, ABRIL);
    assert.equal(fila.cantidad_texto, '19 días hábiles de 29 corridos');
    assert.equal(fila.de_licencias_texto, 'De la licencia 2025.');
    assert.deepEqual(fila.restituciones, [
      { texto: T.filaPedida, aviso: false, accion: null, restitucion_id: 10, puede_borrar: true, anio: 2025 }
    ]);
    // Hasta el plazo inclusive; después, ya no
    assert.equal(filaDe(B_PEDIDA, '2027-04-30').restituciones[0].puede_borrar, true);
    assert.equal(filaDe(B_PEDIDA, MAYO).restituciones[0].puede_borrar, false);
  });

  it('textoDeLaRestitucionHecha: los días que volvieron y lo que queda, con el número de la frase del Resumen', () => {
    const calculo = calculoDeJulieta(B_PEDIDA, ABRIL);
    const [grupo] = calculo.restituciones;
    assert.equal(textoDeLaRestitucionHecha(grupo, calculo, ABRIL), T.hechoB);
    assert.equal(resumenDeJulieta(B_PEDIDA, ABRIL).titular.cifra, '23');
    assert.equal(textoDeLaRestitucionHecha({ ...grupo, dias: 1 }, calculo, ABRIL),
      'El día volvió a tu licencia 2025: te quedan 23 días de vacaciones.');
    // Con 1 y con 0; las licencias de los años que vienen no cuentan, como en la frase
    const conDisponibles = (...ordinarias) => ({ reparto: { ordinarias } });
    assert.equal(textoDeLaRestitucionHecha(grupo, conDisponibles({ anio: 2025, disponibles: 1 }, { anio: 2028, disponibles: 5 }),
      ABRIL), 'Los 2 días volvieron a tu licencia 2025: te queda 1 día de vacaciones.');
    assert.equal(textoDeLaRestitucionHecha(grupo, conDisponibles({ anio: 2025, disponibles: 0 }), ABRIL),
      'Los 2 días volvieron a tu licencia 2025: no te quedan días de vacaciones.');
    for (const raro of [undefined, null, '', 'x', 3, [], {}, { dias: 'x', anio: 2025 }, { dias: 2, anio: 'x' }]) {
      assert.equal(textoDeLaRestitucionHecha(raro, calculo, ABRIL), '', JSON.stringify(raro));
    }
    for (const raro of [undefined, null, '', 'x', '2027-02-30']) assert.equal(textoDeLaRestitucionHecha(grupo, calculo, raro), '');
    assert.doesNotThrow(() => textoDeLaRestitucionHecha(grupo, Symbol('x'), ABRIL));
  });

  it('vacacionesDeLaRestitucion: el tipo y las fechas de la carga de la que salen los días, como en la lista', () => {
    const pedido = (licencia) => ({ id: 10, anio: 2025, caso: 'restituir', dias: 2, licencia });
    assert.deepEqual(vacacionesDeLaRestitucion(pedido({ tipo: 'vacaciones', desde: '2026-12-11', hasta: '2027-01-08', activo: 1 })),
      { tipo_nombre: 'Vacaciones', fechas_texto: '11/12/2026 al 08/01/2027' });
    // Dada de baja también (la nota de un pedido cuya carga ya no está); en el mismo año y de un día, como en la lista
    assert.deepEqual(vacacionesDeLaRestitucion(pedido({ tipo: 'vacaciones', desde: '2026-11-16', hasta: '2026-11-27', activo: 0 })),
      { tipo_nombre: 'Vacaciones', fechas_texto: '16/11 al 27/11/2026' });
    assert.deepEqual(vacacionesDeLaRestitucion(pedido({ tipo: 'restituidos', desde: '2027-04-19', hasta: '2027-04-19' })),
      { tipo_nombre: 'Días restituidos', fechas_texto: 'Lun 19/04/2027' });
    // Sin una carga con su tipo y sus fechas, nada; nunca tira
    const nada = { tipo_nombre: '', fechas_texto: '' };
    const fechas = { desde: '2026-12-11', hasta: '2027-01-08' };
    const raros = [
      undefined, null, '', 'x', 3, [], {}, pedido(null), pedido(fechas), pedido({ ...fechas, tipo: 'otro' }),
      pedido({ ...fechas, tipo: 'toString' }), pedido({ tipo: 'vacaciones', desde: '2026-12-11' }),
      pedido({ tipo: 'vacaciones', desde: '2027-01-08', hasta: '2026-12-11' })
    ];
    for (const raro of raros) assert.deepEqual(vacacionesDeLaRestitucion(raro), nada, JSON.stringify(raro));
  });

  it('el «Revisá…» de lo ya pedido va en para_revisar, después de lo de Configuración, sin ser un faltante', () => {
    // El asueto del 24/12 se dio de baja después de pedir la restitución
    const soloEl31 = new Set(['2026-12-31']);
    const revisar = 'Revisá tus días restituidos: el asueto del 24/12/2026 se dio de baja.';
    const resumen = resumenDeJulieta(B_PEDIDA, ABRIL, { feriados: soloEl31 });
    assert.deepEqual(resumen.para_revisar, [{
      licencia_id: 1, anio: 2026, texto: revisar, enlace: 'Ver en Licencias de 2026', restitucion_id: 10, puede_borrar: true,
      anio_de_origen: 2025
    }]);
    assert.deepEqual([resumen.faltantes, resumen.marca], [[], false]);
    // Con algo de Configuración para revisar, primero eso
    const vinculos = new Map([[1, { revision: { motivo: 'anulada', desde: null, hasta: null } }]]);
    assert.deepEqual(resumenDeJulieta(B_PEDIDA, ABRIL, { feriados: soloEl31, vinculos }).para_revisar.map((aviso) => aviso.texto), [
      'Revisá tu licencia del 11/12/2026 al 08/01/2027: se anuló en Configuración y acá sigue contando.', revisar
    ]);
    // Un pedido del caso B que ya pasó el plazo no se puede borrar: no hay nada que revisar
    assert.deepEqual(resumenDeJulieta(B_PEDIDA, MAYO, { feriados: soloEl31 }).para_revisar, []);
    // Una carga del caso A cuyas vacaciones ya no incluyen un asueto, sí (también pasado el plazo)
    const acortadas = { ...CARGADOS, licencias: [{ ...VACACIONES, hasta: '2026-12-28' }, CARGA_A] };
    const otroRevisar = 'Revisá tus días restituidos: tus vacaciones ya no incluyen el 31/12/2026.';
    for (const hoy of [ABRIL, MAYO]) {
      assert.deepEqual(resumenDeJulieta(acortadas, hoy).para_revisar,
        [{ licencia_id: 1, anio: 2026, texto: otroRevisar, enlace: 'Ver en Licencias de 2026' }], hoy);
    }
  });

  it('un pedido del caso B cuyas vacaciones ya no están: «Te quedan» sin sus días, y se resuelve desde el «Revisá…»', () => {
    // La persona borró las vacaciones (o administración las anuló en Configuración) después de pedir la restitución: los 19
    // días ya volvieron a la 2025 y los 2 del pedido no se suman otra vez
    const sinLasVacaciones = { ...B_PEDIDA, licencias: [] };
    const resumen = resumenDeJulieta(sinLasVacaciones, ABRIL);
    assert.equal(resumen.titular.cifra, '40');
    const revisar = 'Revisá tus días restituidos: las vacaciones del 11/12/2026 al 08/01/2027 ya no están cargadas.';
    // Sin la fila de las vacaciones, el «Revisá…» trae lo que hace falta para la nota en Word y para borrar el pedido
    assert.deepEqual(resumen.para_revisar, [{
      licencia_id: 1, anio: 2026, texto: revisar, enlace: 'Ver en Licencias de 2026', restitucion_id: 10, puede_borrar: true,
      anio_de_origen: 2025
    }]);
    assert.deepEqual([resumen.faltantes, resumen.marca, resumen.restituciones], [[], false, []]);
    assert.equal(resumenDeJulieta(sinLasVacaciones, '2027-04-30').para_revisar[0].puede_borrar, true);
    // Pasado el plazo el pedido ya no se puede borrar: no hay nada que revisar
    assert.deepEqual(resumenDeJulieta(sinLasVacaciones, MAYO).para_revisar, []);
  });

  it('un pedido del caso B cuyas vacaciones pasaron a otro tipo: el «Revisá…» dice con qué tipo siguen cargadas', () => {
    // La persona corrigió las vacaciones a «Atención médica» después de pedir la restitución: siguen en la lista, con otro tipo
    const aMedica = { ...B_PEDIDA, licencias: [{ ...VACACIONES, tipo: 'medica' }] };
    const revisar = 'Revisá tus días restituidos: las vacaciones del 11/12/2026 al 08/01/2027 ahora están cargadas como '
      + '«Atención médica».';
    assert.deepEqual(resumenDeJulieta(aMedica, ABRIL).para_revisar, [{
      licencia_id: 1, anio: 2026, texto: revisar, enlace: 'Ver en Licencias de 2026', restitucion_id: 10, puede_borrar: true,
      anio_de_origen: 2025
    }]);
    // Pasado el plazo, como siempre, nada que revisar
    assert.deepEqual(resumenDeJulieta(aMedica, MAYO).para_revisar, []);
  });

  it('una carga del caso A cuyas vacaciones pasaron a otro tipo: el «Revisá…» nombra esa fila y lleva a ella, como en el caso B',
    () => {
      const aMedica = { ...CARGADOS, licencias: [{ ...VACACIONES, tipo: 'medica' }, CARGA_A] };
      const revisar = 'Revisá tus días restituidos: las vacaciones del 11/12/2026 al 08/01/2027 ahora están cargadas como '
        + '«Atención médica».';
      // También pasado el plazo: una carga A se puede corregir o borrar siempre
      for (const hoy of [ABRIL, MAYO]) {
        assert.deepEqual(resumenDeJulieta(aMedica, hoy).para_revisar,
          [{ licencia_id: 1, anio: 2026, texto: revisar, enlace: 'Ver en Licencias de 2026' }], hoy);
      }
    });

  it('una carga del caso A cuyas vacaciones ya no están: el «Revisá…» lleva a la carga de días restituidos', () => {
    const sinLasVacaciones = { ...CARGADOS, licencias: [CARGA_A] };
    const revisar = 'Revisá tus días restituidos: las vacaciones del 11/12/2026 al 08/01/2027 ya no están cargadas.';
    assert.deepEqual(resumenDeJulieta(sinLasVacaciones, ABRIL).para_revisar,
      [{ licencia_id: 2, anio: 2027, texto: revisar, enlace: 'Ver en Licencias de 2027' }]);
    // Con las vacaciones todavía cargadas (acortadas), el «Revisá…» lleva a ellas (ver el test de arriba)
  });

  it('los «Revisá…» repetidos van una sola vez, salvo los de un pedido, que traen su propia nota y su borrado', () => {
    // Dos cargas del caso A de dos tandas de las mismas vacaciones, que ya no están: el mismo texto, el mismo año
    const dosCargas = {
      ...JULIETA.estado,
      licencias: [CARGA_A, { ...CARGA_A, id: 3, desde: '2027-04-19', hasta: '2027-04-19' }],
      restituibles: [{ ...JULIETA.estado.restituibles[0], tanda: 0, restitucion_id: 10 },
        { ...JULIETA.estado.restituibles[1], tanda: 1, restitucion_id: 11 }],
      restituciones: [pedidoDe(10, { anio: 2024, caso: 'tomar', carga_id: 2, dias: 1 }),
        pedidoDe(11, { anio: 2024, caso: 'tomar', carga_id: 3, dias: 1, tanda: 1, primer_asueto: '2026-12-31' })]
    };
    const revisar = 'Revisá tus días restituidos: las vacaciones del 11/12/2026 al 08/01/2027 ya no están cargadas.';
    assert.deepEqual(resumenDeJulieta(dosCargas, ABRIL).para_revisar,
      [{ licencia_id: 2, anio: 2027, texto: revisar, enlace: 'Ver en Licencias de 2027' }]);
    // Dos pedidos del caso B de las mismas vacaciones (de la 2025 y de la 2026), que ya no están: los dos, con su pedido
    const dosPedidos = {
      ...JULIETA.estado, saldos: saldos({ 2025: 13, 2026: 10 }), licencias: [],
      restituibles: [{ ...JULIETA.estado.restituibles[0], tanda: 0, restitucion_id: 10 },
        { ...JULIETA.estado.restituibles[1], tanda: 0, restitucion_id: 11 }],
      restituciones: [pedidoDe(10, { dias: 1 }), pedidoDe(11, { anio: 2026, dias: 1 })]
    };
    assert.deepEqual(resumenDeJulieta(dosPedidos, ABRIL).para_revisar.map((aviso) => [aviso.texto, aviso.restitucion_id,
      aviso.anio_de_origen]), [[revisar, 10, 2025], [revisar, 11, 2026]]);
  });

  it('la opción de «Cargar licencia» dice el año del plazo si no es el de hoy', () => {
    const opcion = resumenDeJulieta(JULIETA.estado, '2026-12-22').tipos.find((otra) => otra.tipo === 'restituidos');
    assert.equal(opcion.queda_texto, '2 de la 2024 · empezar hasta el 30/04/2027');
    assert.equal(resumenDeJulieta(JULIETA.estado, VUELVE).tipos.find((otra) => otra.tipo === 'restituidos').queda_texto,
      T.tipoA);
  });

  it('dos opciones con el mismo texto dicen de qué vacaciones son', () => {
    // Dos cargas de vacaciones de la 2024, cada una con un asueto: dos grupos de 1 día de la 2024 con el mismo plazo
    const dosVacaciones = {
      ...JULIETA.estado,
      licencias: [{ ...VACACIONES, desde: '2026-12-21', hasta: '2026-12-24' },
        { ...VACACIONES, id: 4, desde: '2026-12-28', hasta: '2026-12-31' }],
      restituibles: [JULIETA.estado.restituibles[0], { ...JULIETA.estado.restituibles[1], licencia_id: 4 }]
    };
    const opciones = resumenDeJulieta(dosVacaciones, VUELVE).tipos.filter((otra) => otra.tipo === 'restituidos');
    assert.deepEqual(opciones.map(({ grupo, queda_texto: queda }) => [grupo, queda]), [
      ['1-2024-0', '1 de la 2024 · tomarlo hasta el 30/04 · de las vacaciones del 21/12 al 24/12/2026'],
      ['4-2024-0', '1 de la 2024 · tomarlo hasta el 30/04 · de las vacaciones del 28/12 al 31/12/2026']
    ]);
  });

  it('dos licencias de origen: un aviso por grupo, una oración por caso y una línea por grupo', () => {
    // 12 de la 2024 y 7 de la 2025: el 24/12 sale de la 2024 (caso A) y el 31/12, de la 2025 (caso B)
    const dosLicencias = { ...JULIETA.estado, saldos: saldos({ 2024: 12, 2025: 15, 2026: 10 }) };
    const calculo = calculoDeJulieta(dosLicencias, ABRIL);
    const [a, b] = calculo.restituciones;
    const resumen = resumenDeJulieta(dosLicencias, ABRIL);
    assert.deepEqual(resumen.restituciones.map(({ clave, texto }) => [clave, texto]), [
      ['1-2024-0', reglas.textoDelAvisoDeRestitucion(a, ABRIL)], ['1-2025-0', reglas.textoDelAvisoDeRestitucion(b, ABRIL)]
    ]);
    assert.deepEqual(resumen.restituciones.map((aviso) => aviso.accion.tipo), ['restituidos', 'restitucion']);
    assert.deepEqual(resumen.titular.bajada.slice(-2), [
      { texto: 'Además, 1 restituido de la 2024: tomalo a más tardar el viernes 30/04.', vence: true },
      { texto: 'Además, 1 por restituir: pedí la restitución a más tardar el viernes 30/04.', vence: true }
    ]);
    assert.deepEqual(resumen.vence_pronto.map((cosa) => [cosa.titulo, cosa.texto]), [
      ['1 día restituido de la 2024', 'Vence el viernes 30/04, en 29 días.'],
      ['1 día para restituir a la 2025', 'Vence el viernes 30/04, en 29 días.']
    ]);
    assert.deepEqual(resumen.tipos.filter((opcion) => opcion.tipo === 'restituidos').map((opcion) => opcion.queda_texto),
      ['1 de la 2024 · tomarlo hasta el 30/04']);
    assert.deepEqual(filaDe(dosLicencias, ABRIL).restituciones.map((linea) => [linea.texto, linea.aviso, linea.accion.tipo]), [
      ['1 día por restituir (asueto del 24/12/2026): tomalo a más tardar el 30/04/2027.', true, 'restituidos'],
      ['1 día por restituir a la licencia 2025 (asueto del 31/12/2026): pedí la restitución a más tardar el 30/04/2027.', true,
        'restitucion']
    ]);
  });

  it('la recursión: un asueto en la carga de días restituidos va en su fila, siempre para tomar', () => {
    const feriados = new Set([...ASUETOS, '2027-04-12']);
    const recursiva = {
      ...CARGADOS,
      restituibles: [...CARGADOS.restituibles,
        { id: 10, licencia_id: 2, feriado_id: 3, fecha: '2027-04-12', tanda: null, restitucion_id: null }]
    };
    const restituidos = filaDe(recursiva, ABRIL, 2, { feriados });
    assert.equal(restituidos.cantidad_texto, '2 días hábiles');
    assert.deepEqual(restituidos.restituciones, [{
      texto: '1 día por restituir (asueto del 12/04/2027): tomalo a más tardar el 31/08/2027.', aviso: true,
      accion: { texto: 'Cargar el día restituido', tipo: 'restituidos', grupo: '2-2024-0',
        restitucion: { licencia_id: 2, anio: 2024, tanda: 0 } },
      restitucion_id: null, puede_borrar: false, anio: 2024
    }]);
    const [aviso] = resumenDeJulieta(recursiva, ABRIL, { feriados }).restituciones;
    assert.ok(aviso.texto.startsWith('El asueto del 12/04/2027 cayó en tus días restituidos: tenés 1 día restituido de la '
      + 'licencia 2024.'), aviso.texto);
  });

  it('un cálculo de antes (sin `restituciones`) se ve igual que hoy', () => {
    const conLaClave = calculoDeJulieta(JULIETA.estado, ABRIL);
    const { restituciones, ...deAntes } = conLaClave;
    assert.equal(restituciones.length, 1);
    const opciones = { persona: JULIETA.persona, estado: JULIETA.estado, hoy: ABRIL, feriados: ASUETOS, hoyYManana: HOY_Y_MANANA };
    const deAntesResumen = resumenDe({ ...opciones, calculo: deAntes });
    const sinGrupos = resumenDe({ ...opciones, calculo: { ...conLaClave, restituciones: [] } });
    assert.deepEqual(deAntesResumen, sinGrupos);
    assert.deepEqual(deAntesResumen.restituciones, []);
    assert.equal(deAntesResumen.marca, false);
    assert.ok(!deAntesResumen.tipos.some((opcion) => opcion.tipo === 'restituidos'));
    const lista = filasDeLicencias(JULIETA.estado, deAntes, { anio: 2027, hoy: ABRIL, persona: JULIETA.persona, feriados: ASUETOS });
    assert.deepEqual(lista.licencias[0].restituciones, []);
    // Las demás filas no llevan la clave
    const conMedica = { ...JULIETA.estado, licencias: [...JULIETA.estado.licencias, licencia(3, 'medica', '2027-02-01')] };
    const medica = filaDe(conMedica, ABRIL, 3);
    assert.equal(Object.hasOwn(medica, 'restituciones'), false);
    assert.equal(Object.hasOwn(medica, 'restituidos'), false);
  });

  it('sin modalidad o sin arranque, nada nuevo', () => {
    const sinModalidad = resumenDeJulieta({ ...JULIETA.estado, modalidad: null }, VUELVE);
    const sinArranque = resumenDeJulieta({ ...JULIETA.estado, arranque: null }, VUELVE);
    for (const resumen of [sinModalidad, sinArranque]) {
      assert.deepEqual([resumen.restituciones, resumen.vence_pronto, resumen.para_revisar, resumen.tipos], [[], [], [], []]);
    }
    // Aunque el cálculo traiga grupos
    const calculo = calculoDeJulieta(JULIETA.estado, VUELVE);
    const conGrupos = resumenDe({ persona: JULIETA.persona, estado: { ...JULIETA.estado, arranque: null }, calculo, hoy: VUELVE,
      feriados: ASUETOS });
    assert.deepEqual(conGrupos.restituciones, []);
  });

  it('todo número es un número y todo texto, un texto, en cada momento', () => {
    for (const [estado, hoy] of [[JULIETA.estado, VUELVE], [JULIETA.estado, ABRIL], [CARGADOS, ABRIL], [JULIETA.estado, MAYO],
      [VARIANTE_B, ABRIL], [B_PEDIDA, ABRIL], [B_PEDIDA, MAYO]]) {
      sinHuecos(resumenDeJulieta(estado, hoy));
      sinHuecos(filasDeJulieta(estado, hoy));
      sinHuecos(filasDeJulieta(estado, hoy, { anio: 2026 }));
    }
  });
});

// La licencia por maternidad en la lista y en el Resumen (spec 2026-12-18-mi-espacio-licencia-maternidad, 5.5, 5.6 y 7.4): la
// de la spec (inventada), del lunes 01/03 al viernes 27/08/2027 con fecha probable el 15/04/2027, sumada a PLANTA. La fila
// dice sus días corridos y trae la fecha probable para que el formulario la corrija; el Resumen no suma nada ni la nombra
describe('la licencia por maternidad: la fila y el Resumen (spec 2026-12-18-mi-espacio-licencia-maternidad, 7.4)', () => {
  const MATERNIDAD = Object.freeze({ ...licencia(100, 'maternidad', '2027-03-01', '2027-08-27'), fecha_parto: '2027-04-15' });
  const CON_MATERNIDAD = conLicencias(PLANTA.estado, MATERNIDAD);
  // Con el nombre corto de contextoDe, como lo ven los compañeros
  const LAURA = Object.freeze({ ...PLANTA.persona, nombre_corto: 'Laura' });
  const listaDe2027 = (estado) => filasDel(PLANTA, { estado, anio: 2027, persona: LAURA });
  const filaSola = (estado) =>
    filaDeUnaLicencia(estado, calculoDe(estado), { id: 100, hoy: HOY, persona: LAURA, feriados: SIN_FERIADOS });

  it('su fila: «180 días corridos», sin de qué licencia sale y con la fecha probable; la misma en el segundo paso', () => {
    const fila = listaDe2027(CON_MATERNIDAD).licencias.find((otra) => otra.id === 100);
    assert.deepEqual({
      tipo_nombre: fila.tipo_nombre, fechas_texto: fila.fechas_texto, cantidad_texto: fila.cantidad_texto,
      de_licencias_texto: fila.de_licencias_texto, fecha_parto: fila.fecha_parto, proxima: fila.proxima,
      mostrar_texto: fila.mostrar_texto
    }, {
      tipo_nombre: 'Maternidad', fechas_texto: '01/03 al 27/08/2027', cantidad_texto: '180 días corridos',
      de_licencias_texto: '', fecha_parto: '2027-04-15', proxima: true, mostrar_texto: 'Tus compañeros ven «Laura no está».'
    });
    // La del segundo paso (GET …/:id/nota) es la misma fila
    assert.deepEqual(filaSola(CON_MATERNIDAD), fila);
    sinHuecos(listaDe2027(CON_MATERNIDAD));
  });

  it('las demás filas no llevan la clave fecha_parto', () => {
    const conOtra = conLicencias(CON_MATERNIDAD, licencia(101, 'medica', '2027-09-06'));
    const otras = [
      ...filasDel(PLANTA, { estado: CON_MATERNIDAD }).licencias,
      ...listaDe2027(conOtra).licencias.filter((fila) => fila.id !== 100)
    ];
    assert.equal(otras.length, 7);
    for (const fila of otras) assert.equal(Object.hasOwn(fila, 'fecha_parto'), false, fila.tipo);
  });

  it('el filtro «Maternidad» va último, después de «Usos autorizados»', () => {
    assert.deepEqual(listaDe2027(CON_MATERNIDAD).filtros, [
      { tipo: 'todas', nombre: 'Todas', cantidad: 1 }, { tipo: 'maternidad', nombre: 'Maternidad', cantidad: 1 }
    ]);
    const conUso = conLicencias(CON_MATERNIDAD, licencia(101, 'uso_autorizado', '2027-01-11', '2027-01-11', 7));
    assert.deepEqual(listaDe2027(conUso).filtros.slice(-2), [
      { tipo: 'uso_autorizado', nombre: 'Usos autorizados', cantidad: 1 },
      { tipo: 'maternidad', nombre: 'Maternidad', cantidad: 1 }
    ]);
  });

  it('el Resumen no suma nada: los tanques, «Vence pronto», las pastillas y la extraordinaria son los mismos', () => {
    for (const hoy of [HOY, '2026-12-15']) {
      const sin = resumenDel(PLANTA, { hoy });
      const con = resumenDel(PLANTA, { estado: CON_MATERNIDAD, hoy });
      for (const clave of ['tanques', 'vence_pronto', 'pastillas', 'extraordinaria']) {
        assert.deepEqual(con[clave], sin[clave], `${clave} con hoy ${hoy}`);
      }
    }
  });

  it('el Resumen de su dueña nunca trae la fecha probable', () => {
    // Antes de que empiece y durante la licencia
    for (const hoy of [HOY, '2027-03-02']) {
      const texto = JSON.stringify(resumenDel(PLANTA, { estado: CON_MATERNIDAD, hoy, persona: LAURA }));
      assert.ok(!texto.includes('2027-04-15'), hoy);
      assert.ok(!texto.includes('fecha_parto'), hoy);
    }
  });

  it('una sin fecha probable (Review Focus 3: cargada por SQL o de una copia restaurada): la fila sale con null y nada tira', () => {
    const { fecha_parto: _fecha, ...sinLaClave } = MATERNIDAD;
    for (const sinFecha of [{ ...MATERNIDAD, fecha_parto: null }, sinLaClave, { ...MATERNIDAD, fecha_parto: '2027-02-30' },
      { ...MATERNIDAD, fecha_parto: 15 }]) {
      const estado = conLicencias(PLANTA.estado, sinFecha);
      const caso = JSON.stringify(sinFecha.fecha_parto);
      let fila;
      let sola;
      assert.doesNotThrow(() => {
        fila = listaDe2027(estado).licencias.find((otra) => otra.id === 100);
        sola = filaSola(estado);
        sinHuecos(resumenDel(PLANTA, { estado, persona: LAURA }));
      }, caso);
      assert.deepEqual([fila.fecha_parto, fila.cantidad_texto], [null, '180 días corridos'], caso);
      assert.deepEqual(sola, fila, caso);
    }
  });
});

describe('todo número es un número y todo texto, un texto', () => {
  it('en el Resumen, la lista y las tablas de los dos casos', () => {
    for (const caso of [PLANTA, CONTRATO]) {
      sinHuecos(resumenDel(caso));
      sinHuecos(filasDel(caso));
      sinHuecos(tablaDel(caso));
      sinHuecos(tablaDel(caso, { hoy: '2026-12-15' }));
      sinHuecos(resumenDel(caso, { hoy: '2026-12-15' }));
    }
  });
});

describe('nada tira', () => {
  const raros = [undefined, null, '', 'x', 0, -3, 2.5, NaN, {}, [], new Date('2026-10-26T12:00:00Z'), Symbol('x'),
    Object.create(null)];

  it('con entradas raras', () => {
    for (const valor of raros) {
      assert.doesNotThrow(() => {
        diaCorto(valor);
        diaLargo(valor);
        mesEnFrase(valor);
        mesTitulo(valor);
        resumenDe(valor);
        resumenDe({ persona: valor, estado: valor, calculo: valor, hoy: valor, feriados: valor, hoyYManana: valor });
        resumenDe({ persona: PLANTA.persona, estado: PLANTA.estado, calculo: valor, hoy: HOY, feriados: valor });
        resumenDe({ persona: valor, estado: PLANTA.estado, calculo: calculoDe(PLANTA.estado), hoy: HOY });
        filasDeLicencias(valor, valor, valor);
        filasDeLicencias(PLANTA.estado, valor, { anio: valor, hoy: HOY, persona: valor, vinculos: valor, feriados: valor });
        filasDeLicencias({ ...PLANTA.estado, licencias: [valor, { id: valor, tipo: 'vacaciones', desde: valor }],
          saldos: [valor] }, calculoDe(PLANTA.estado), { hoy: HOY });
        tablaDeHorasExtras(valor, valor, valor);
        tablaDeHorasExtras(PLANTA.estado, valor, { anio: valor, hoy: HOY, feriados: valor });
        tablaDeHorasExtras({ ...CONTRATO.estado, horasExtras: [valor, { id: valor, fecha: '2026-10-01', desde: valor }] },
          calculoDe(CONTRATO.estado), { hoy: HOY });
        tablaDeHorasExtras({ ...CONTRATO.estado, salidas: [valor, { id: valor, fecha: '2026-10-01', salida: valor, entrada: valor,
          nota: valor }, { fecha: valor, salida: '16:00' }] }, calculoDe(CONTRATO.estado), { hoy: HOY, feriados: valor });
        planillaDelMes(valor, valor, valor);
        planillaDelMes(CONTRATO.estado, valor, { mes: valor, hoy: HOY_PLANILLA, feriados: valor, filasFeriados: valor });
        planillaDelMes({ ...CONTRATO.estado, salidas: [valor, { fecha: '2026-10-05', salida: valor, entrada: valor, nota: valor }],
          licencias: [valor, { tipo: 'horas_a_favor', desde: valor, hasta: valor, horas: valor },
            { tipo: 'uso_autorizado', desde: '2026-10-05', hasta: '2026-10-05', horas: valor }] },
        calculoDe(CONTRATO.estado), { hoy: HOY_PLANILLA, filasFeriados: [valor, { fecha: valor, activo: 1 }] });
        proximoFeriadoDe(valor, valor);
        proximoFeriadoDe([valor, { fecha: valor, activo: 1 }], HOY);
        resumenDe({ persona: PLANTA.persona, estado: PLANTA.estado, calculo: calculoDe(PLANTA.estado), hoy: HOY, vinculos: valor });
        paraRevisarDe(valor, valor);
        paraRevisarDe(PLANTA.estado, new Map([[6, valor], [5, { revision: valor }], [4, { revision: { motivo: valor } }]]));
        otrosAniosDe(valor, valor);
        otrosAniosDe([valor, { id: valor, tipo: 'medica', desde: valor, hasta: valor }], { anio: valor, anios: valor, hoy: valor });
        otrosAniosDe(PLANTA.estado.licencias, { anio: 2025, anios: [valor, 2026], hoy: HOY });
        textoDeLaListaDe(valor, valor);
        textoDeLaRestitucionHecha(valor, valor, valor);
        vacacionesDeLaRestitucion(valor);
        vacacionesDeLaRestitucion({ licencia: { tipo: valor, desde: valor, hasta: valor } });
        textoDeLaRestitucionHecha({ dias: 2, anio: 2025 }, { reparto: { ordinarias: [valor, { anio: 2025, disponibles: valor }] } },
          '2027-04-01');
      });
    }
  });

  it('un cálculo con grupos de días restituidos que no son lo que deberían', () => {
    const calculo = calcular(JULIETA.estado, { hoy: '2027-04-01', feriados: ASUETOS });
    const [grupo] = calculo.restituciones;
    const raros = [undefined, null, 3, 'x', [], {}, { ...grupo, clave: 3 }, { ...grupo, situacion: 'otra' },
      { ...grupo, caso: null }, { ...grupo, dias: Symbol('x') }, { ...grupo, dias: 'x' }, { ...grupo, anio: Symbol('x') },
      { ...grupo, plazo: null }, { ...grupo, licencia_id: 'x' }, { ...grupo, tanda: -1 },
      { ...grupo, fechas: 'x', carga: 3, revisar: 3 }, { ...grupo, situacion: 'pedida', restitucion_id: Symbol('x') },
      { ...grupo, situacion: 'cargada', carga_id: Symbol('x'), revisar: 'Revisá algo.', carga: null }];
    for (const roto of [Symbol('x'), 'x', {}, raros]) {
      const conRoto = { ...calculo, restituciones: roto };
      const opciones = { persona: JULIETA.persona, estado: JULIETA.estado, calculo: conRoto, hoy: '2027-04-01', feriados: ASUETOS };
      assert.doesNotThrow(() => {
        sinHuecos(resumenDe(opciones));
        sinHuecos(filasDeLicencias(JULIETA.estado, conRoto,
          { anio: 2027, hoy: '2027-04-01', persona: JULIETA.persona, feriados: ASUETOS }));
      });
    }
    // De los raros, el «Revisá…» de uno cargado con su texto va igual, sin el enlace si su carga no dice desde cuándo
    const { para_revisar: paraRevisar } = resumenDe({
      persona: JULIETA.persona, estado: JULIETA.estado, calculo: { ...calculo, restituciones: raros }, hoy: '2027-04-01',
      feriados: ASUETOS
    });
    assert.deepEqual(paraRevisar, [{ licencia_id: 1, anio: null, texto: 'Revisá algo.', enlace: '' }]);
  });

  it('un cálculo con partes que no son lo que deberían', () => {
    const roto = {
      reparto: {
        ordinarias: [null, { anio: 'x' }, { anio: 2024, disponibles: 'x', mitades: 3 }], porFila: [], sinCubrir: {}
      },
      topes: [null, 3], francos: [null, { mes_de_uso: 3, usos: 'x' }], horasAFavor: 'x',
      noUtilizadas: { 2026: { meses: [null], saldo: 4, quedan: 'x' } }, faltantes: [null, { texto: 3 }, { texto: 'Uno' }]
    };
    for (const caso of [PLANTA, CONTRATO]) {
      const resumen = resumenDe({
        persona: caso.persona, estado: caso.estado, calculo: roto, hoy: HOY, feriados: SIN_FERIADOS
      });
      sinHuecos(resumen);
      assert.deepEqual(resumen.faltantes, ['Uno']);
      sinHuecos(filasDeLicencias(caso.estado, roto, { anio: 2026, hoy: HOY, persona: caso.persona, feriados: SIN_FERIADOS }));
      sinHuecos(tablaDeHorasExtras(caso.estado, roto, { anio: 2026, hoy: HOY, feriados: SIN_FERIADOS }));
    }
    const planilla = planillaDelMes(ESTADO_PLANILLA, roto, { hoy: HOY_PLANILLA, feriados: FERIADOS_PLANILLA, filasFeriados: [] });
    sinHuecos(planilla);
    // Sin los avisos del cálculo, ningún día lleva aviso
    assert.ok(planilla.dias.every((dia) => dia.aviso === null));
  });

  it('sin un hoy válido, un Resumen sin nada que calcular', () => {
    const resumen = resumenDe({ persona: PLANTA.persona, estado: PLANTA.estado, calculo: calculoDe(PLANTA.estado) });
    assert.equal(resumen.anio, null);
    assert.equal(resumen.al_texto, '');
    assert.equal(resumen.tanques, null);
    sinHuecos(resumen);
  });
});

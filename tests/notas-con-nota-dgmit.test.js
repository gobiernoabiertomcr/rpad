// El aviso externo con datasets que ya tienen su nota DGMIT (spec 2026-12-21-pedido-con-nota-dgmit): de dónde sale el dato, la corrida, la
// vista previa y lo que no cambia. Con fechas fijas, sobre una base de prueba + Mailpit; nunca /api/cron/*. Los textos y las tablas, en
// notas-contenido.test.js. Las notas DGMIT son inventadas.
import { describe, it, before, after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import { crearBaseDePrueba, cerrarDb, query, mailpit } from './helpers.js';
import { crearArea, crearDataset, crearNota, limpiarBase, configurarNotas } from './notas-fixtures.js';
import { pngRgba } from './firma-fixtures.js';
import { lineasPorHoja } from './pdf-lector.js';

const FIRMA = pngRgba({ ancho: 40, alto: 20 });
const TITULO = 'Con nota DGMIT ya entregada';
const CONSTANCIA = 'La presente queda como constancia de la solicitud en su fecha: no se requiere una nueva nota.';
const PEDIDO = 'Solicito tenga a bien gestionar, por las vías administrativas correspondientes';
let base, motor, avisos, dbReal, titular, autorizado, conNota, sinNota;

before(async () => {
  dbReal = process.env.DB_NAME;
  base = await crearBaseDePrueba('rpad_test_notas_con_nota_dgmit');
  process.env.DB_NAME = base.nombre;
  process.env.EMAIL_SOLO_A = '';
  motor = await import('../services/notasDigitales.js');
  avisos = await import('../services/avisosDiariosService.js');
});

after(async () => {
  await (await import('../config/database.js')).default.end();
  await cerrarDb();
  if (dbReal === undefined) delete process.env.DB_NAME;
  else process.env.DB_NAME = dbReal;
  await base?.borrar();
});

const crearUsuario = async (rol) => {
  const username = `t_${rol}_${crypto.randomBytes(3).toString('hex')}`;
  const r = await query(
    "INSERT INTO usuarios (username, password_hash, nombre_completo, email, rol, activo) VALUES (?, 'x', ?, ?, ?, 1)",
    [username, `Persona ${rol}`, `${username}@rpad.test`, rol]
  );
  await query("INSERT INTO usuarios_firmas (usuario_id, nombre, cargo, imagen, mime) VALUES (?, ?, ?, ?, 'image/png')",
    [r.insertId, `Firma ${rol}`, `Cargo ${rol}`, FIRMA]);
  return r.insertId;
};
// La licencia del titular con persona autorizada: la víspera es el 09/12/2026, y lo que vence el 31/01/2027 se pide el 22/12/2026
const licencia = () => query(
  "INSERT INTO usuarios_licencias (usuario_id, desde, hasta, autorizado_id, autorizado_at) VALUES (?, '2026-12-10', '2027-01-08', ?, '2026-11-20 10:00:00')",
  [titular, autorizado]
);
const cargarNotaDgmit = async ({ numero = '90/26', tipo = 'solicitud', recibida = '2026-12-15', anulada = 0, datasets }) => {
  const { insertId } = await query('INSERT INTO notas_dgmit (numero, tipo, recibida, anulada) VALUES (?, ?, ?, ?)', [numero, tipo, recibida, anulada]);
  for (const id of datasets) await query('INSERT INTO notas_dgmit_datasets (nota_id, dataset_id) VALUES (?, ?)', [insertId, id]);
};

// Dos externos que vencen el 31/01/2027. El que va a tener la nota es el primero por título: en la tabla de hoy saldría antes. Con el alta y
// la carga conocidas, nada depende del día en que corre
beforeEach(async () => {
  await limpiarBase();
  await configurarNotas();
  for (const tabla of ['notas_dgmit', 'usuarios_licencias', 'usuarios_firmas', 'usuarios']) await query(`DELETE FROM ${tabla}`);
  titular = await crearUsuario('superadmin');
  autorizado = await crearUsuario('admin');
  await query('UPDATE notas_digitales_config SET firmante_usuario_id = ?', [titular]);
  const externo = async (titulo) => crearDataset({
    titulo, gestion: 'externa', vencimiento: '2027-01-31', ultima: '2026-02-10', requiereNota: 1, areaId: await crearArea({ email_principal: 'area@rpad.test' })
  });
  conNota = await externo('Alfa');
  sinNota = await externo('Beta');
  await query("UPDATE datasets SET created_at = '2026-01-15 12:00:00'");
  await mailpit.vaciar();
});

const notas = (fecha) => query(
  `SELECT id, tipo, gestion, html, texto, pdf, anexo_pdf, estado, presentada_por_id FROM notas_digitales
    WHERE es_prueba = 0 AND fecha = ? ORDER BY id`, [fecha]
);
// La corrida va con un hoy fijo, pero la base anota el envío con la hora real: queda en el día de la nota, como en producción
const correr = async (hoy) => {
  const resumen = await motor.ejecutarNotasDigitales({ hoy });
  assert.deepEqual(resumen.errores, [], hoy);
  await query("UPDATE notas_digitales SET enviada_at = CONCAT(fecha, ' 08:05:00') WHERE estado = 'enviada'");
  return resumen;
};
// El único aviso de esa fecha
const avisoDel = async (fecha) => {
  await correr(fecha);
  const lista = await notas(fecha);
  assert.deepEqual(lista.map(n => [n.tipo, n.gestion, n.estado]), [['aviso', 'externa', 'enviada']], fecha);
  return lista[0];
};
// Los títulos de los datasets de una tabla del HTML, por el título de su sección ([] si no está)
const enLaTabla = (html, seccion) => {
  const desde = html.indexOf(`<b>${seccion}</b>`);
  if (desde === -1) return [];
  const tabla = html.slice(html.indexOf('<table', desde), html.indexOf('</table>', desde));
  return ['Alfa', 'Beta'].filter(titulo => tabla.includes(`>${titulo}</a>`));
};
const tablasDe = (html) => ({ proximos: enLaTabla(html, 'Próximos a vencer'), conNota: enLaTabla(html, TITULO) });
const hojasDelAnexo = (pdf) => lineasPorHoja(pdf).map(lineas => ['Alfa', 'Beta'].find(titulo => lineas.includes(titulo)));
const guardado = (notaId) => query(
  `SELECT dataset_id, seccion, DATE_FORMAT(vencimiento, '%Y-%m-%d') AS vencimiento, DATE_FORMAT(cuenta_desde, '%Y-%m-%d') AS cuenta_desde
     FROM notas_digitales_datasets WHERE nota_id = ? ORDER BY dataset_id`, [notaId]
);

describe('el pedido formal durante la licencia del firmante', () => {
  beforeEach(licencia);

  it('víspera, nota DGMIT y pedido formal: el que ya la tiene va en su tabla, y lo que se guarda no cambia', async () => {
    const preaviso = await avisoDel('2026-12-09');
    assert.deepEqual(tablasDe(preaviso.html), { proximos: ['Alfa', 'Beta'], conNota: [] });
    await cargarNotaDgmit({ datasets: [conNota] });

    const formal = await avisoDel('2026-12-22');
    assert.equal(formal.presentada_por_id, autorizado);
    assert.deepEqual(tablasDe(formal.html), { proximos: ['Beta'], conNota: ['Alfa'] });
    assert.ok(formal.html.includes('>N° 90/26 (15/12/2026)</td>') && formal.html.includes(PEDIDO) && !formal.html.includes(CONSTANCIA));
    assert.ok(formal.html.includes('Este pedido ya se había adelantado por Nota Digital N°'));
    assert.ok(formal.texto.includes(TITULO) && formal.texto.includes('    Nota DGMIT: N° 90/26 (15/12/2026)\n'));
    assert.ok(lineasPorHoja(formal.pdf).flat().includes(TITULO));
    // El anexo, una hoja por dataset en el orden de las tablas; en la base, los dos como siempre: de ahí leen el Seguimiento y Métricas
    assert.deepEqual(hojasDelAnexo(formal.anexo_pdf), ['Beta', 'Alfa']);
    const fila = (dataset_id) => ({ dataset_id, seccion: 'proximo', vencimiento: '2027-01-31', cuenta_desde: '2026-12-22' });
    assert.deepEqual(await guardado(formal.id), [fila(conNota), fila(sinNota)]);

    await correr('2026-12-23');
    assert.deepEqual(await notas('2026-12-23'), [], 'no se repite');
  });

  it('si todos la tienen, sale la constancia, presentada por la persona autorizada', async () => {
    await avisoDel('2026-12-09');
    await cargarNotaDgmit({ datasets: [conNota, sinNota] });
    const formal = await avisoDel('2026-12-22');
    assert.equal(formal.presentada_por_id, autorizado);
    assert.deepEqual(tablasDe(formal.html), { proximos: [], conNota: ['Alfa', 'Beta'] });
    assert.ok(formal.html.includes(CONSTANCIA) && !formal.html.includes(PEDIDO));
  });

  it('la vista previa, su PDF y su anexo coinciden con la corrida', async () => {
    await avisoDel('2026-12-09');
    await cargarNotaDgmit({ datasets: [conNota] });
    const pedido = { tipo: 'aviso', gestion: 'externa', hoy: '2026-12-22' };
    const vista = await motor.previewNota(pedido);
    assert.deepEqual([vista.fecha, vista.ejemplo, vista.cantidad], ['2026-12-22', false, 2]);
    assert.deepEqual(tablasDe(vista.html), { proximos: ['Beta'], conNota: ['Alfa'] });
    assert.ok(lineasPorHoja(await motor.previewPdf(pedido)).flat().includes(TITULO));
    assert.deepEqual(hojasDelAnexo(await motor.previewAnexo(pedido)), ['Beta', 'Alfa']);
    const formal = await avisoDel('2026-12-22');
    const cuerpo = (html) => html.slice(html.indexOf('<b>Próximos a vencer</b>'), html.indexOf('Justificación:'));
    assert.equal(cuerpo(vista.html), cuerpo(formal.html));
  });

  it('la prueba de Correos lleva las dos tablas', async () => {
    await avisoDel('2026-12-09');
    await cargarNotaDgmit({ datasets: [conNota] });
    await motor.enviarPrueba({ tipo: 'aviso', gestion: 'externa', hoy: '2026-12-22' });
    const [prueba] = await query('SELECT html FROM notas_digitales WHERE es_prueba = 1');
    assert.deepEqual(tablasDe(prueba.html), { proximos: ['Beta'], conNota: ['Alfa'] });
  });
});

// Vale la última vigente del ciclo abierto, y solo si se entregó con el RPAD ya avisando en ese ciclo (decisión del usuario, 21/12/2026). Lo peor
// que podría pasar es decir que no hace falta otra nota cuando sí: ante la duda, el dataset se pide como siempre
describe('qué nota DGMIT vale', () => {
  const EN_UNA = { proximos: ['Alfa', 'Beta'], conNota: [] };
  const EN_DOS = { proximos: ['Beta'], conNota: ['Alfa'] };
  beforeEach(licencia);

  // El preaviso, la nota DGMIT de Alfa y el pedido formal
  const pedidoFormalCon = async (nota) => {
    await avisoDel('2026-12-09');
    await cargarNotaDgmit({ ...nota, datasets: [conNota] });
    return (await avisoDel('2026-12-22')).html;
  };
  // Una edición aprobada de las fechas de Alfa. En la base queda como la deja aprobarCambio
  const aprobar = async ({ dia, antes, despues }) => {
    await query(
      `INSERT INTO cambios_pendientes (tipo_cambio, dataset_id, datos_nuevos, datos_anteriores, usuario_id, estado, revisor_id, created_at, revisado_at)
       VALUES ('editar', ?, ?, ?, ?, 'aprobado', ?, ?, ?)`,
      [conNota, JSON.stringify(despues), JSON.stringify(antes), titular, autorizado, `${dia} 12:00:00`, `${dia} 13:00:00`]
    );
  };

  it('con dos del ciclo, la última', async () => {
    await avisoDel('2026-12-09');
    await cargarNotaDgmit({ datasets: [conNota] });
    await cargarNotaDgmit({ numero: '95/26', tipo: 'reiteracion', recibida: '2026-12-21', datasets: [conNota] });
    const { html } = await avisoDel('2026-12-22');
    assert.ok(html.includes('>N° 95/26 (21/12/2026)</td>') && !html.includes('90/26'));
  });

  it('la entregada el mismo día del preaviso vale', async () => {
    assert.deepEqual(tablasDe(await pedidoFormalCon({ recibida: '2026-12-09' })), EN_DOS);
  });

  for (const [caso, nota] of [
    ['anulada', { anulada: 1 }],
    ['entregada después del aviso que sale', { recibida: '2026-12-23' }],
    ['entregada antes de que el RPAD avisara', { recibida: '2026-12-08' }]
  ]) {
    it(`una ${caso} no vale`, async () => {
      assert.deepEqual(tablasDe(await pedidoFormalCon(nota)), EN_UNA);
    });
  }

  it('si el preaviso no se pudo enviar, la nota no responde a ningún aviso', async () => {
    const { id } = await avisoDel('2026-12-09');
    await query("UPDATE notas_digitales SET estado = 'fallida', intentos = 5 WHERE id = ?", [id]);
    await cargarNotaDgmit({ datasets: [conNota] });
    assert.deepEqual(tablasDe((await avisoDel('2026-12-22')).html), EN_UNA);
  });

  it('sin licencia, el primer aviso del ciclo pide a todos, aunque la DGMIT se haya adelantado', async () => {
    await query('DELETE FROM usuarios_licencias');
    await cargarNotaDgmit({ datasets: [conNota] });
    assert.deepEqual(tablasDe((await avisoDel('2026-12-22')).html), EN_UNA);
  });

  // El pedido viejo, entregado cuando los datos ya se habían cargado: por el día, es del ciclo nuevo
  for (const recibida of ['2026-02-20', '2026-03-06']) {
    it(`la del pedido anterior, entregada el ${recibida}, no vale para el ciclo que abrió la actualización del 05/03/2026`, async () => {
      await crearNota({ tipo: 'aviso', gestion: 'externa', fecha: '2026-01-02', numero: 900, datasets: [{ id: conNota, vencimiento: '2026-01-31' }] });
      await aprobar({
        dia: '2026-03-05', antes: { ultima_actualizacion: '2026-02-10', proxima_actualizacion: '2026-01-31' },
        despues: { ultima_actualizacion: '2026-03-05', proxima_actualizacion: '2027-01-31', registro_actualizacion: true }
      });
      assert.deepEqual(tablasDe(await pedidoFormalCon({ recibida })), EN_UNA);
    });
  }

  // Un vencimiento corregido: antes de vencer, el ciclo es el mismo; ya vencido, la corrección lo cierra
  for (const [cuando, dia, esperado] of [['antes de vencer, sigue valiendo', '2026-11-25', EN_DOS], ['ya vencido, no vale', '2026-12-05', EN_UNA]]) {
    it(`si después de la nota se corrigió el vencimiento ${cuando}`, async () => {
      await query('DELETE FROM usuarios_licencias');
      await crearNota({ tipo: 'aviso', gestion: 'externa', fecha: '2026-10-21', numero: 900, datasets: [{ id: conNota, vencimiento: '2026-11-30' }] });
      await cargarNotaDgmit({ recibida: '2026-11-10', datasets: [conNota] });
      await aprobar({ dia, antes: { proxima_actualizacion: '2026-11-30' }, despues: { proxima_actualizacion: '2027-01-31' } });
      assert.deepEqual(tablasDe((await avisoDel('2026-12-22')).html), esperado);
    });
  }
});

describe('si las notas DGMIT no se pueden leer', () => {
  beforeEach(licencia);
  // historial_actualizaciones la lee fuentesDe y no el aviso: la lectura entera tira. Con notas_dgmit, fuentesDe sigue, sin notas
  for (const tabla of ['historial_actualizaciones', 'notas_dgmit']) {
    it(`sin ${tabla}, el aviso sale igual, en una sola tabla, y queda el error en la consola`, async () => {
      await avisoDel('2026-12-09');
      await cargarNotaDgmit({ datasets: [conNota] });
      const consola = mock.method(console, 'error', () => {});
      await query(`RENAME TABLE ${tabla} TO ${tabla}_fuera`);
      try {
        const { html, anexo_pdf } = await avisoDel('2026-12-22');
        assert.deepEqual(tablasDe(html), { proximos: ['Alfa', 'Beta'], conNota: [] });
        assert.deepEqual(hojasDelAnexo(anexo_pdf), ['Alfa', 'Beta']);
        assert.ok(consola.mock.calls.length > 0);
      } finally {
        await query(`RENAME TABLE ${tabla}_fuera TO ${tabla}`);
        consola.mock.restore();
      }
    });
  }
});

describe('lo que no cambia con la nota DGMIT ya entregada', () => {
  beforeEach(licencia);

  it('la reiteración lleva a los dos, en una sola tabla', async () => {
    await avisoDel('2026-12-09');
    await cargarNotaDgmit({ datasets: [conNota] });
    await avisoDel('2026-12-22');
    await correr('2027-03-01');
    const [reiteracion, ...otras] = await notas('2027-03-01');
    assert.deepEqual([reiteracion.tipo, reiteracion.gestion, otras.length], ['reiteracion', 'externa', 0]);
    assert.deepEqual(enLaTabla(reiteracion.html, 'Plazo de actualización vencido'), ['Alfa', 'Beta']);
    assert.ok(!reiteracion.html.includes(TITULO));
  });

  // Decisión del usuario (21/12/2026): la nota pasa por cuatro oficinas antes de llegar al área, así que el anticipo sigue siendo cierto
  it('el email de los 40 días a las áreas sale igual', async () => {
    const { CALENDARIO_FIJO } = await import('../services/notasDigitalesCalendario.js');
    const deLasAreas = async () => (await avisos.datasetsExternosPorArea('2026-12-22', CALENDARIO_FIJO)).flatMap(a => a.datasets.map(d => d.titulo)).sort();
    assert.deepEqual(await deLasAreas(), ['Alfa', 'Beta']);
    await cargarNotaDgmit({ datasets: [conNota] });
    assert.deepEqual(await deLasAreas(), ['Alfa', 'Beta']);
  });

  it('el aviso interno no lee las notas DGMIT', async () => {
    await query('DELETE FROM datasets');
    await query('DELETE FROM usuarios_licencias');
    await crearDataset({ titulo: 'Alfa', gestion: 'interna', vencimiento: '2027-01-31', ultima: '2026-02-10' });
    // Con la lectura rota, leerlas dejaría el error en la consola
    const consola = mock.method(console, 'error', () => {});
    await query('RENAME TABLE historial_actualizaciones TO historial_actualizaciones_fuera');
    try {
      await correr('2026-12-22');
      const [aviso] = await notas('2026-12-22');
      assert.deepEqual([aviso.gestion, tablasDe(aviso.html).proximos], ['interna', ['Alfa']]);
      assert.equal(consola.mock.calls.length, 0);
    } finally {
      await query('RENAME TABLE historial_actualizaciones_fuera TO historial_actualizaciones');
      consola.mock.restore();
    }
  });
});

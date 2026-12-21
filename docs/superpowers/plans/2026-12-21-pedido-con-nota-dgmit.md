# El aviso con datasets que ya tienen su nota DGMIT: plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** en un aviso externo, los datasets que ya tienen su nota DGMIT van en una tabla aparte, con el número y la fecha de la nota.

**Architecture:** `prepararContenido` (`services/notasDigitales.js`), que comparten la corrida, la vista previa y la prueba, le suma `nota_dgmit` a cada dataset de un aviso externo y pone primero a los que no la tienen.
`construirNota` (`services/notasDigitalesContenido.js`, puro) arma con eso una sección más.
El PDF, el HTML, el texto y el Word recorren `nota.secciones`: no llevan código propio.

**Tech Stack:** Node.js 22, ES Modules, `node --test`, MariaDB y Mailpit por Docker para los tests de integración.

**Spec:** `docs/superpowers/specs/2026-12-21-pedido-con-nota-dgmit-design.md`

**Cambio posterior a este plan:** la revisión de la rama encontró el caso de la nota del pedido anterior, y el usuario decidió que vale solo la nota que responde a un aviso del RPAD (spec, sección 4).
La función quedó como `notasDgmitDelAviso`, y el aviso común sin un aviso previo en el ciclo pide a todos.

## Global Constraints

- Código, comentarios y textos en español. Sin SQL, sin dependencias, sin tocar el frontend ni ninguna versión de script.
- Repositorio público: nombres, números y fechas inventados en tests y documentos; ningún dato de producción.
- Título de la sección: `Con nota DGMIT ya entregada`.
- Introducción, si también hay «Próximos a vencer»: `Los siguientes conjuntos de datos, también próximos a cumplir su plazo de actualización, ya tienen la nota de esa Dirección General. Se informan como constancia y no requieren una nueva nota:`
- Introducción, si todos tienen nota: la de siempre, `Los siguientes conjuntos de datos se encuentran próximos a cumplir su plazo de actualización:`
- Columnas: `Conjunto de datos`, `Área responsable`, `Frecuencia`, `Nota DGMIT`, `Datos solicitados`. Celda: `N° 90/26 (17/07/2026)`.
- Primer párrafo, si todos tienen nota y no es la víspera: `Informo a Ud. que los conjuntos de datos detallados a continuación, publicados en el Portal de Datos Abiertos Municipal y provistos por otras áreas municipales y organismos, requieren ser actualizados y ya tienen la nota de esa Dirección General. La presente queda como constancia de la solicitud en su fecha: no se requiere una nueva nota.`
- No cambian: la selección de datasets, `notas_digitales_datasets` (la sección guardada sigue siendo `proximo`), la nota interna, la reiteración, el email a las áreas, el Seguimiento ni Métricas.
- Sin ninguna nota DGMIT, el HTML y el texto salen idénticos a los de hoy.

## Review Focus

- La nota DGMIT del ciclo anterior del mismo dataset: no cuenta (Tarea 2).
- La lectura de las notas falla: el aviso sale igual, en una tabla (Tarea 2).
- Una víspera con dos vencimientos y datasets con nota y sin nota: cada tabla agrupa los suyos y el párrafo es el de la víspera (Tarea 1).
- Un número de nota de 40 caracteres sin espacios: la tabla no se sale del margen (Tarea 1).
- Un número con `<` o `&`: sale escapado en el HTML (Tarea 1).

---

### Task 1: la sección nueva y el primer párrafo (puro)

**Files:**
- Modify: `services/notasDigitalesContenido.js` (`SECCIONES`, `columnasDe`, `conColumnasDeAviso`, `parrafoInicialDe`, `construirNota`)
- Test: `tests/notas-contenido.test.js`, `tests/notas-pdf.test.js`, `tests/notas-digitales-word.test.js`

**Interfaces:**
- Consumes: nada de otras tareas.
- Produces: `construirNota` lee `dataset.nota_dgmit`, `{ numero, tipo, recibida: 'AAAA-MM-DD' }` o null (o sin la clave), solo con `tipo: 'aviso'` y `gestion: 'externa'`. La sección nueva tiene `clave: 'con_nota'` y va entre `proximo` y `vencido`.

- [ ] **Step 1: los tests de contenido, que fallan.** En `tests/notas-contenido.test.js`, un `describe('aviso externo con nota DGMIT (spec 2026-12-21)')` con `NOTA = { numero: '90/26', tipo: 'solicitud', recibida: '2026-07-17' }`:

```js
it('algunos con nota: dos tablas, cada una con sus columnas', () => {
  const n = nota({ gestion: 'externa', datasets: [
    dataset({ id: 1, titulo: 'Con', requiere_nota: 1, nota_dgmit: NOTA }), dataset({ id: 2, titulo: 'Sin', requiere_nota: 1, nota_dgmit: null })
  ] });
  assert.deepEqual(n.secciones.map(s => [s.clave, s.filas.map(f => f.valores[0])]), [['proximo', ['Sin']], ['con_nota', ['Con']]]);
  const [proximos, conNota] = n.secciones;
  assert.equal(proximos.columnas[3], 'Requiere nota DGMIT');
  assert.equal(conNota.titulo, 'Con nota DGMIT ya entregada');
  assert.equal(conNota.introduccion, INTRO_CON_NOTA);
  assert.deepEqual(conNota.columnas, ['Conjunto de datos', 'Área responsable', 'Frecuencia', 'Nota DGMIT', 'Datos solicitados']);
  assert.deepEqual(conNota.filas[0].valores, ['Con', 'Área Uno', 'Anualmente', 'N° 90/26 (17/07/2026)', 'Del 01/01/2026 al 30/11/2026']);
  assert.equal(n.parrafoInicial, `${PIDE_EXTERNA} ${SOLICITA_EXTERNA}`);
  assert.equal(n.anexo, 'Anexo: reporte de los conjuntos de datos (2 hojas).');
});
```

  Y estos, con sus aserciones:
  - `todos con nota: solo la segunda tabla, con la presentación de siempre y el párrafo de constancia`: claves `['con_nota']`, `introduccion` la de siempre, `parrafoInicial` el de constancia, y los dos en `renderHtml` y `renderTexto`.
  - `todos con nota en la víspera: el párrafo es el de la víspera`: con `version` `preaviso` y `pedido`, `parrafoInicial` igual al de la misma nota sin `nota_dgmit`.
  - `sin ninguna nota, el HTML y el texto son los mismos`: `renderHtml` y `renderTexto` con `nota_dgmit: null` iguales a los de los mismos datasets sin la clave.
  - `la interna y la reiteración no miran la nota`: con `nota_dgmit: NOTA`, `secciones` igual a la de los mismos datasets sin la clave, en aviso interno, reiteración interna y reiteración externa.
  - `un vencido de un aviso externo sigue en su tabla aunque tenga nota`: clave `vencido`.
  - `con «Requiere nota DGMIT» en No y nota, va en la segunda tabla`.
  - `dos vencimientos: cada tabla agrupa los suyos`: con dos vencimientos en cada tabla, `filas.map(f => f.grupo)` de cada sección abre los dos; si una tabla tiene uno solo, sus grupos son todos null.
  - `el antecedente y el adelanto siguen`: la fila con nota conserva `antecedente`, y `adelanto` cita la nota anticipada.
  - `el número va escapado`: con `numero: '9<b>&/26'`, `renderHtml` trae `N° 9&lt;b&gt;&amp;/26 (17/07/2026)`.

- [ ] **Step 2: verlos fallar.** `node --test tests/notas-contenido.test.js`. Esperado: fallan los del `describe` nuevo, salvo los de «son los mismos», «no miran la nota» y «sigue en su tabla».

- [ ] **Step 3: implementar en `construirNota`.** Una función decide la clave de cada dataset (`vencido`, `con_nota` o `proximo`) y las secciones se recorren en el orden `['proximo', 'con_nota', 'vencido']`.
  `conColumnasDeAviso` y el agrupado por vencimiento valen también para `con_nota`. `parrafoInicialDe` suma un cuarto parámetro, si todos tienen nota; la víspera gana.
  El comentario de la sección dice por qué el texto no afirma que el área recibió la nota: pasa por la subsecretaría y la secretaría de cada lado antes de llegar.

- [ ] **Step 4: verlos pasar.** El mismo comando. Esperado: todo en verde.

- [ ] **Step 5: el PDF y el Word.** En `tests/notas-pdf.test.js`: `aviso externo con las dos tablas: los dos encabezados salen enteros y dentro de los márgenes`, y `un número de nota de 40 caracteres no saca la tabla del margen`, con los ayudantes de «aviso externo de 5 columnas» del mismo archivo.
  En `tests/notas-digitales-word.test.js`: `un aviso externo con las dos tablas: dos tablas de 5 columnas con PROPORCIONES[5]`, con el HTML de `renderHtml`, y que la celda diga `N°\u00a090/26 (17/07/2026)`.
  Son de comprobación: pueden pasar sin código nuevo. Para ver que miran algo, romper a mano la columna una vez y verlos fallar.

- [ ] **Step 6: correr y commitear.** `node --test tests/notas-contenido.test.js tests/notas-pdf.test.js tests/notas-digitales-word.test.js`, en verde. `git commit -m "feat(notas): la tabla de los datasets que ya tienen su nota DGMIT"`.

### Task 2: la lectura y la corrida

**Files:**
- Modify: `services/notasDigitalesSeguimiento.js` (la lectura), `services/notasDigitales.js` (`prepararContenido`)
- Test: crear `tests/notas-con-nota-dgmit.test.js` (base `rpad_test_notas_con_nota_dgmit`)

**Interfaces:**
- Consumes: `dataset.nota_dgmit` de la Tarea 1; `fuentesDe(ids)` (`services/seguimientoDatos.js`) y `notasDgmitDelCicloAbierto(fuentes, hoy)` (`services/seguimientoReglas.js`), que da la lista de la más vieja a la más nueva.
- Produces: `export const notasDgmitDeLosDatasets = async (datasets, fecha)` → `Map<id, { numero, tipo, recibida }>`, con la última nota del ciclo abierto; un dataset sin nota no figura. Nunca tira: ante un error lo registra con `console.error` y devuelve un Map vacío.

- [ ] **Step 1: los tests, que fallan.** El armado (titular, persona autorizada, licencia, `correr(hoy)`) es el de `tests/notas-licencias.test.js`; los datasets, con `created_at = '2026-01-15 12:00:00'` y `ultima` conocida, para que nada dependa del día en que corre. Una ayuda `cargarNotaDgmit({ numero, tipo, recibida, anulada, datasets })` inserta en `notas_dgmit` y `notas_dgmit_datasets`, y el `beforeEach` borra `notas_dgmit`. Con licencia del 10/12/2026 al 08/01/2027 y dos externos que vencen el 31/01/2027:
  - `víspera, nota DGMIT y pedido formal`: corrida del 09/12 (preaviso, una tabla), nota del 15/12 para uno, corrida del 22/12: el HTML trae `Con nota DGMIT ya entregada` y `N° 90/26 (15/12/2026)`; los dos datasets quedan en `notas_digitales_datasets` con `seccion = 'proximo'`, su vencimiento y su `cuenta_desde`; las hojas del anexo son dos, primero la del que no tiene nota (`textosPorHoja`); sin errores; el 23/12 no se repite.
  - `todos con nota`: el 22/12 sale la constancia, presentada por la persona autorizada.
  - `la vista previa del 22/12 coincide con la corrida`: `previewNota({ tipo: 'aviso', gestion: 'externa', hoy: '2026-12-22' })` antes de la corrida trae las dos tablas; `previewAnexo`, dos hojas en el mismo orden.
  - `el aviso común también`: sin licencia, el 22/12.
  - `no cuentan`: una anulada; una entregada el 23/12 en la corrida del 22/12; una anterior a la última carga en el portal. En los tres, una sola tabla.
  - `con dos notas del ciclo, va la última`; `una nota con dos datasets los pone a los dos`.
  - `si no se pueden leer, sale en una tabla`: con `historial_actualizaciones` renombrada durante la corrida (la lee `fuentesDe` y no el aviso) y, aparte, con `notas_dgmit` renombrada: la nota se genera, sin errores en el resumen, y `console.error` se llamó.
  - `la reiteración no cambia`: el 01/03/2027 lleva a los dos, en una tabla, sin `Con nota DGMIT ya entregada`.
  - `el email a las áreas no cambia`: `datasetsExternosPorArea('2026-12-22')` trae a los dos, con la nota cargada.

- [ ] **Step 2: verlos fallar.** `node --test tests/notas-con-nota-dgmit.test.js`. Esperado: fallan los que esperan la tabla nueva.

- [ ] **Step 3: implementar.** `notasDgmitDeLosDatasets` en `services/notasDigitalesSeguimiento.js`. En `prepararContenido`, solo con `tipo === 'aviso'` y `gestion === 'externa'`: suma `nota_dgmit` (o null) y ordena primero los que no la tienen, estable, antes de `fichasDelAviso`, así el anexo y lo que se guarda siguen el orden de las tablas.

- [ ] **Step 4: verlos pasar**, junto con los que comparten el motor: `node --test tests/notas-con-nota-dgmit.test.js tests/notas-licencias.test.js tests/notas-motor.test.js tests/notas-api.test.js tests/feriados-en-notas.test.js`.

- [ ] **Step 5: commit.** `git commit -m "feat(notas): el aviso externo dice qué datasets ya tienen su nota DGMIT"`.

### Task 3: los documentos

**Files:**
- Modify: `docs/temas/notas-digitales.md`, `docs/temas/notas-dgmit.md`

- [ ] **Step 1: `notas-digitales.md`.** En «Requiere nota DGMIT y anexo de la reiteración»: la regla, las columnas, los textos, el orden del anexo, qué pasa si la lectura falla y que `seccion` se guarda como `proximo` (de eso depende Métricas). En «Email de los 40 días al área»: sale también si la nota ya se entregó, a propósito, con el recorrido de la nota. La spec en la lista y el test nuevo en «Archivos de tests».
- [ ] **Step 2: `notas-dgmit.md`.** La frase «no cambia ninguna Nota Digital» pasa a decir qué cambia: la tabla del aviso externo.
- [ ] **Step 3: correr y commitear.** `node --test tests/documentos.test.js`, en verde. `git commit -m "docs(temas): el aviso con datasets que ya tienen su nota DGMIT"`.

## El cierre

- [ ] Suite completa de main 5e892e8 antes de empezar y de la rama al final: `npm test`, sin fallas y con la diferencia explicada por los tests nuevos.
- [ ] Simulación fuera del repo, con una copia `rpad_sim_pedido_con_nota` de la base local y los mails a archivos: las corridas del 22/12/2026 al 02/03/2027 en main y en la rama. Tienen que coincidir en qué notas salen, qué datasets lleva cada una y qué emails van a las áreas; cambia solo el contenido de los avisos externos. La copia se borra al terminar.
- [ ] Revisión de la rama con Fable 5.2, esfuerzo alto. Se corrige lo que encuentre y se vuelve a correr lo que toque.
- [ ] Búsqueda de nombres reales y datos de producción en el diff, merge con squash a main, push y kit `RPAD-deploy-pedido-con-nota-dgmit` contra 5e892e8.

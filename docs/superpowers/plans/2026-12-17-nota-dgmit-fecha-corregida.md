# Métricas: la nota DGMIT anterior al aviso que cuenta — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que la redacción de una nota DGMIT entregada después del primer aviso del ciclo y antes del aviso de la regla se cuente desde ese primer aviso, que Métricas se actualice sola al volver a la página, y que la foto del año no se saque si no se pueden leer las notas DGMIT o los «Recibido el» importados.

**Architecture:** tres partes que no comparten archivos.
(A) Un dato más en los hechos del ciclo, `inicioNota` (`hechosDe`, `services/metricasReglas.js`), que sale de lo que el caso ya trae (`primer_aviso`, `inicio_tramos` y la nota): lo leen `medir`, la fila del modal de la redacción y la fila de «Los casos»; `inicio_tramos` y la forma del caso no cambian, así que las reiteraciones, el aviso anticipado, la cobertura, la respuesta, la carga y las fotos ya sacadas quedan como están.
(B) En `public/js/reportes.js`, un pedido silencioso (`actualizarAlVolver`) enganchado a `pageshow` con `persisted` y a `visibilitychange`, que comparte el número de pedido de `cargarMetricas` y solo redibuja si lo que llega es distinto.
(C) Una opción nueva de `fuentesDe`, `exigirLecturas`, que usa solo `sacarFotoSiCorresponde`: las dos lecturas que hoy son tolerantes rechazan con un mensaje fijo; `notasEstrictas` y la tolerancia del anexo quedan como están.

**Tech Stack:** Node 22, Express 4, MariaDB 10.6+ (mysql2/promise), vanilla JS, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-17-nota-dgmit-fecha-corregida-design.md`. El executor la lee entera.
Antes de tocar código, los documentos del tema: `docs/temas/metricas-y-reportes.md`, `metricas-modal.md`, `ciclo-de-vida.md`, `notas-dgmit.md`, `calendario-y-corridas.md`, `frontend.md` y `despliegue.md` (un subagente en un worktree no recibe `.claude/rules/`).

## Global Constraints

- **Sin SQL, sin dependencias nuevas y sin cambiar la forma de la foto:** `VERSION_DE_LA_FOTO` sigue en 1 y un caso de `casosDe` conserva sus 31 claves.
- **No cambian:** `inicio_tramos`, `aviso_regla`, `heredado`, `duracion` (el piso de 0), `tramoDelCircuito`, `TRAMOS`, `aclaracionesDe`, `COMO_SE_CUENTA`, el significado de `notasEstrictas`, la tolerancia de las dos lecturas aisladas de `fuentesDe` (el anexo de la reiteración), ni ningún PDF.
  `tests/metricas-huellas.test.js` y `REFERENCIA_DE_LOS_PDF` (`tests/reportes-pdf.test.js`) tienen que seguir verdes **sin tocarlos**: si uno falla, el cambio tocó algo que no debía, y se arregla el código.
- **Los textos, al pie de la letra** (spec, 5 y 7): «primer aviso: la nota es anterior al del 22/07/2026», «11 días corridos (6 hábiles) desde el primer aviso, del 02/07/2026», «no se pudieron leer las notas DGMIT» y «no se pudieron leer los «Recibido el» importados».
  Lenguaje neutro: nunca «tardanza», «demora», «atraso», «sin respuesta», «sin entregar» ni «no mandó».
- **Reglas puras:** `metricasReglas.js` sin pool ni `Date` local, ninguna función tira. Los textos los arma el servidor; la página los imprime con `Utils.escapeHtml`.
- **No tocar código ajeno:** las métricas manuales, la pestaña Reportes, el Seguimiento, las Notas Digitales, `notificacionesController.js` y `main.css` no se tocan.
- **Repo público:** ningún nombre real ni cifra de producción en código, tests, commits o documentos. El ejemplo es el de la spec: un externo que vence el 31/08/2026, con el email de 60 días el 02/07/2026, el de 40 días el 22/07/2026 y la nota entregada el 13/07/2026 (11 días corridos, 6 hábiles).
- **Versiones:** `VERSION_REPORTES` y el `?v=` de `reportes.js` van de `20261215` a `20261216`; como `VERSION_FERIADOS` tiene que seguir siendo mayor (`tests/paginas.test.js`), `VERSION_FERIADOS` y el `?v=` de `feriados.js` en `configuracion.html` van de `20261216` a `20261217`, sin que cambie `feriados.js`.
- **Tests con base:** hay una sola suite por contenedor y nunca `docker compose` desde el worktree.
  Cada subagente corre solo los tests puros de su tarea con `node --test tests/<archivo>.test.js`; los que usan la base (`metricas-api`, `metricas-foto`, `seguimiento-datos`, `feriados-en-metricas`, `notas-motor`, `notas-dgmit-api`) y `npm test` los corre la coordinadora, con el contenedor libre.
  Los tests con base de este plan se escribieron sin poder correrlos: si uno falla al correrlo, primero se mira el test.
- Commit y push de la rama al terminar cada tarea (cortes de luz). Mensajes en español, con la línea `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Tiene que estar en producción antes de las 8:05 del 10/01/2027** (la foto de 2026 no se modifica nunca).

## Review Focus

1. **La línea de los avisados ya vencidos del modal no cuenta las filas nuevas.** `comoSeCuentaEnElModal` contaba toda fila con `nota !== ''`; con el renglón nuevo diría «2 ciclos se avisaron ya vencidos» donde hay uno (Task 1, test «un avisado ya vencido sigue contando…»).
2. **Solo cambia la redacción, y solo ese ciclo.** Con la misma nota antes y después del aviso de la regla, el aviso anticipado, las reiteraciones (un email entre los dos avisos no es una reiteración), la cobertura, la respuesta y la carga dan lo mismo; un avisado ya vencido, una nota anterior a todo aviso y una del mismo día del aviso que cuenta siguen como hoy (Task 1).
3. **`al` en el medio.** Con `al` entre la nota y el aviso de la regla, el ciclo no cuenta; el día en que sale ese aviso, cuenta desde el primero; con `al` anterior a la nota, es una nota pendiente de carga. La foto se calcula al 31/12 con los casos de enero (Task 1).
4. **La frase nueva es la más larga de su columna en el PDF de Métricas.** «Reiteración · 308 días corridos (221 hábiles) desde el primer aviso, del 02/07/2026» tiene que entrar entera en «Los casos destildados», sin «…» (Task 1, test en `tests/reportes-pdf.test.js`).
5. **Dos eventos, un pedido; y lo que elige la persona gana.** Al volver con «Atrás» llegan `pageshow` y `visibilitychange`: sale un solo pedido. Un selector cambiado mientras ese pedido viaja lo descarta (Task 2).
6. **La vuelta nunca molesta.** Sin atenuar, sin cerrar el modal (mismo tramo, misma altura, el foco en el mismo link), sin aviso de error con un 500, un 404, una sesión vencida (401) o una respuesta que no son métricas; y si las métricas nuevas rompen el dibujo, vuelven las de antes (Task 2).
7. **El mensaje de la foto es fijo.** En la última corrida de Correos → Estado no aparece el texto de la base (`ER_NO_SUCH_TABLE`, el nombre de la tabla, la consulta); el error completo queda solo en la consola (Task 3).
8. **`notasEstrictas` y el anexo no cambian.** Con `notasEstrictas`, el error sigue siendo el de la base y los importados siguen tolerantes; sin opciones, las dos lecturas siguen tolerantes y la reiteración sale con su anexo (Task 3 y los tests de siempre de `tests/notas-motor.test.js` y `tests/seguimiento-datos.test.js`, sin tocarlos).

## File Structure

- `services/metricasReglas.js`: `inicioDeLaNota`, `inicioNota` en `hechosDe`, y sus tres lectores (`medir`, `DEL_MODAL.tramite.desde` con la clave `nota` de la fila, y `filaDe`).
- `public/js/reportes.js`: la vuelta a la página (`conectarLaVuelta`, `actualizarAlVolver`, `redibujarSinMolestar`, `redibujarElModalAbierto`, `sonLasMismasMetricas`, `selectorDelFocoDelModal`) y `pagina.enCamino`.
- `public/reportes.html` y `public/configuracion.html`: solo un `?v=` cada una.
- `services/seguimientoDatos.js`: `exigirLecturas`, con sus dos mensajes; `services/metricasFoto.js`: la usa.
- Tests: `tests/metricas-reglas.test.js`, `tests/reportes-pdf.test.js`, `tests/metricas-api.test.js` (Task 1); `tests/reportes-frontend.test.js`, `tests/paginas.test.js` (Task 2); `tests/seguimiento-datos.test.js`, `tests/metricas-foto.test.js` (Task 3); `tests/documentos.test.js` (Task 4, sin cambios).
- `docs/temas/`: `metricas-y-reportes.md`, `metricas-modal.md`, `notas-dgmit.md` y `despliegue.md`.

## Orden

Las Tasks 1, 2 y 3 no comparten ningún archivo (ni de código ni de tests) y no dependen una de otra: se pueden hacer en cualquier orden o en paralelo, cada una en su commit.
La Task 4 (documentos) va después de las tres, porque nombra lo que dejaron.
El cierre va al final, con el contenedor libre.

---

### Task 1: la regla — `inicioNota`, el modal y «Los casos»

**Modelo:** Opus, esfuerzo extra (una regla de Métricas que queda en la foto).

**Files:**
- Modify: `services/metricasReglas.js`
- Test: `tests/metricas-reglas.test.js`, `tests/reportes-pdf.test.js` (un test nuevo, sin tocar `FILAS_LARGAS` ni `REFERENCIA_DE_LOS_PDF`), `tests/metricas-api.test.js` (con base)

**Interfaces:**
- Consume: de un caso de `casosDe`, `primer_aviso`, `inicio_tramos` y `nota_dgmit.recibida`, tal como están.
- Produce: en los hechos de `hechosDe`, `inicioNota` (`'AAAA-MM-DD'` o null): `primerAviso` si `inicioTramos !== null`, `recibida !== null`, `recibida < inicioTramos` y `primerAviso !== null && primerAviso <= recibida`; si no, `inicioTramos`.
  En cada ciclo del modal de la redacción, `desde` es `inicioNota` y `nota` es `'primer aviso: la nota es anterior al del dd/mm/aaaa'` (la fecha de `inicioTramos`) cuando `inicioNota !== inicioTramos`.
  En la fila de «Los casos», `nota.texto` termina en `'desde el primer aviso, del dd/mm/aaaa'` (la fecha de `inicioNota`) en ese mismo caso; `aviso` no cambia.

**Los tests de hoy.** Corridos con la regla puesta: de los puros, cambia de valor **uno solo**.
- Cambia `'una nota DGMIT anterior al aviso nuevo'` (`describe('casosDe')`): el reprogramado tiene el email del vencimiento anterior el 21/04/2026, la nota el 02/05/2026 y el aviso del vencimiento que rige el 22/07/2026. La redacción pasa de `[0, true]` a `[7, false]` (del 21/04 al 02/05: 7 días hábiles, 11 corridos). Es lo que decide la spec (4, último párrafo): la nota respondió al aviso del vencimiento anterior.
- **No cambia** `'la nota antes del aviso da 0 y se escribe «En el día»'`: en el ciclo abierto del 52, la nota del 15/06/2026 es anterior a todo aviso del ciclo (el primero es el del 21/06). Tampoco `'los días de cada ciclo: las dos unidades, «En el día», …'` ni el del gráfico («Dos: En el día», «Uno: En el día»): en esos casos armados `primer_aviso` es el aviso de la regla.
- **No cambian** `tests/metricas-huellas.test.js`, `tests/metricas-grafico.test.js`, `tests/metricas-cinta.test.js`, `tests/reportes-frontend.test.js` ni `tests/reportes-pdf.test.js` (con todas sus referencias de los PDF).
- Con base, mirados sin correr: `tests/metricas-foto.test.js` (su nota DGMIT, del 10/12/2026, es posterior al único aviso, del 21/10), `tests/metricas-api.test.js` (la del 01/06/2026, posterior al del 21/05) y `tests/feriados-en-metricas.test.js` (sin notas DGMIT) no tienen una nota entre dos avisos: no deberían cambiar.

- [ ] **Step 1: el test que cambia.** En `tests/metricas-reglas.test.js`, el `it('una nota DGMIT anterior al aviso nuevo', …)` conserva sus primeras líneas (hasta `assert.deepEqual([sinCifra.cifra, sinCifra.pendientes], [null, 0]);`) y queda así, con el nombre nuevo:

```js
  it('una nota DGMIT anterior al aviso nuevo se cuenta desde el aviso del vencimiento anterior', () => {
    const conLaNota = (emails) => reprogramado({ emails, notasDgmit: [notaDgmit({ id: 5, recibida: '2026-05-02' })] });
    const redaccion = (casos, al) => vistaDe(casos, { anio: 2026, al, estadistico: 'mediana', dias: 'habiles' })
      .circuito.externa.find((t) => t.clave === 'tramite');
    // Hasta que sale el aviso nuevo, la nota está cargada: no queda pendiente, y sin aviso no cuenta en la redacción
    const hastaElAviso = casosDel(conLaNota([de40(901, '2026-04-21 08:00:00')]), '2026-05-10');
    assert.deepEqual([hastaElAviso[0].nota_dgmit, hastaElAviso[0].inicio_tramos], [{ numero: '156/26', tipo: 'solicitud', recibida: '2026-05-02' }, null]);
    const sinCifra = redaccion(hastaElAviso, '2026-05-10');
    assert.deepEqual([sinCifra.cifra, sinCifra.pendientes], [null, 0]);
    // Con el aviso nuevo, la nota le queda antes, pero respondió al aviso del vencimiento anterior (21/04): la redacción se cuenta desde
    // ese aviso (spec 2026-12-17-nota-dgmit-fecha-corregida, 4), del 21/04 al 02/05: 7 días hábiles (11 corridos)
    const conElAviso = casosDel(conLaNota([de40(901, '2026-04-21 08:00:00'), de40(902, '2026-07-22 08:00:00')]), '2026-08-01');
    const { cifra } = redaccion(conElAviso, '2026-08-01');
    assert.deepEqual([cifra.valor, cifra.en_el_dia], [7, false]);
    assert.deepEqual([duracion('2026-04-21', '2026-05-02', 'habiles'), duracion('2026-04-21', '2026-05-02', 'corridos')], [7, 11]);
    // El aviso anticipado de ese ciclo sigue midiendo con el aviso del vencimiento que rige (22/07 → 31/08: 28 hábiles), y el caso no cambia
    const aviso = vistaDe(conElAviso, { anio: 2026, al: '2026-08-01', estadistico: 'mediana', dias: 'habiles' }).circuito.externa.find((t) => t.clave === 'aviso');
    assert.equal(aviso.cifra.valor, 28);
    assert.deepEqual([conElAviso[0].primer_aviso, conElAviso[0].inicio_tramos, conElAviso[0].reiteraciones_rpad], ['2026-04-21', '2026-07-22', 0]);
    // Una nota anterior también al aviso del vencimiento anterior: el piso de 0, como siempre
    const anteriorATodos = casosDel(reprogramado({ emails: [de40(901, '2026-04-21 08:00:00'), de40(902, '2026-07-22 08:00:00')],
      notasDgmit: [notaDgmit({ id: 5, recibida: '2026-04-10' })] }), '2026-08-01');
    assert.deepEqual([redaccion(anteriorATodos, '2026-08-01').cifra.valor, redaccion(anteriorATodos, '2026-08-01').cifra.en_el_dia], [0, true]);
  });
```

- [ ] **Step 2: los tests nuevos**, al final de `tests/metricas-reglas.test.js` (usa `caso`, `notaDe`, `vista`, `tramoDe`, `cifraDel`, `venceEnAgosto`, `de40`, `casosDel` y `CLAVES`, que ya están en el archivo):

```js
// ---------------------------------------------------------------------------------------------------------------------
// La nota DGMIT anterior al aviso que cuenta (spec 2026-12-17-nota-dgmit-fecha-corregida, 4, 5 y 9)
// ---------------------------------------------------------------------------------------------------------------------

describe('la nota DGMIT anterior al aviso que cuenta (spec 2026-12-17-nota-dgmit-fecha-corregida)', () => {
  // El ejemplo de la spec: un externo que vence el 31/08/2026, con el email de 60 días el 02/07/2026 y el de 40 días (el de la regla)
  // el 22/07/2026. Abierto y sin nota DGMIT: cada test le pone la suya
  const ejemplo = (datos = {}) => caso({
    dataset_id: 940, titulo: 'Dataset inventado', venc: '2026-08-31', aviso_regla: '2026-07-22', primer_aviso: '2026-07-02',
    inicio_tramos: '2026-07-22', fecha_regla: '2026-07-22', avisos_rpad: ['2026-07-02', '2026-07-22'], emails_rpad: ['2026-07-02', '2026-07-22'], ...datos
  });
  const conNota = (recibida, datos = {}) => ejemplo({ nota_dgmit: notaDe(recibida, { numero: '90/26' }), ...datos });
  const AL_01_10 = '2026-10-01';
  const enCorridos = (casos, opciones = {}) => vista(casos, { dias: 'corridos', al: AL_01_10, ...opciones });
  const filaDelModal = (v) => tramoDe(v, 'externa', 'tramite').modal.ciclos.map((c) => [c.estado, c.desde, c.hasta, c.dias_texto, c.nota]);
  const PRIMER_AVISO = 'primer aviso: la nota es anterior al del 22/07/2026';

  it('la nota entre los dos avisos: la redacción se cuenta desde el primero, en las dos unidades y con los dos estadísticos', () => {
    const casos = [conNota('2026-07-13')];
    assert.deepEqual([duracion('2026-07-02', '2026-07-13', 'corridos'), duracion('2026-07-02', '2026-07-13', 'habiles')], [11, 6]);
    for (const estadistico of ESTADISTICOS) {
      const enHabiles = cifraDel(vista(casos, { al: AL_01_10, estadistico }), 'externa', 'tramite');
      assert.deepEqual([enHabiles.valor, enHabiles.texto, enHabiles.unidad, enHabiles.en_el_dia], [6, '6', 'días hábiles', false], estadistico);
      const tramo = tramoDe(enCorridos(casos, { estadistico }), 'externa', 'tramite');
      assert.deepEqual([tramo.cifra.valor, tramo.cifra.texto, tramo.cifra.unidad, tramo.habiles_texto], [11, '11', 'días corridos', '(6 días hábiles)'], estadistico);
    }
    const v = enCorridos(casos);
    // El modal: el primer aviso, por qué, y el punto del gráfico en 11
    assert.deepEqual(tramoDe(v, 'externa', 'tramite').modal.ciclos, [{
      dataset_id: 940, titulo: 'Dataset inventado', area: 'Área de prueba', estado: 'cuenta', desde: '2026-07-02', desde_nota_dgmit: '',
      hasta: '2026-07-13', hasta_nota_dgmit: '(N° 90/26)', hasta_texto: '', dias_texto: '11 días corridos (6 hábiles)', nota: PRIMER_AVISO
    }]);
    const [punto] = tramoDe(v, 'externa', 'tramite').modal.grafico.puntos;
    assert.deepEqual([punto.estado, punto.titulo], ['cuenta', 'Dataset inventado: 11 días corridos (6 hábiles)']);
    // No es un avisado ya vencido: «Cómo se cuenta» no lo cuenta entre ellos
    assert.deepEqual(tramoDe(v, 'externa', 'tramite').modal.como_se_cuenta, []);
    // «Los casos»: el aviso que se muestra sigue siendo el de la regla, y la nota dice desde cuál se cuenta
    const [fila] = v.casos;
    assert.deepEqual(fila.aviso, { fecha: '2026-07-22', texto: '40 días corridos (28 hábiles) antes del vencimiento', que: 'email de 40 días' });
    assert.deepEqual(fila.nota, { numero: '90/26', tipo: 'Solicitud', texto: '11 días corridos (6 hábiles) desde el primer aviso, del 02/07/2026' });
    // Con la vista en hábiles, «Los casos» dice lo mismo
    assert.deepEqual(vista(casos, { al: AL_01_10 }).casos[0].nota, fila.nota);
  });

  it('lo demás de ese ciclo no cambia: el aviso anticipado, las reiteraciones, la cobertura, la respuesta y la carga', () => {
    const cerradoEl = { cierre: '2026-09-10', como: 'actualizacion', abierto: false, aprobado: '2026-09-10 10:00:00', recibido: '2026-09-08', origen: 'area', carga: '2026-09-10', cambio_id: 500 };
    // La misma nota, entregada después del aviso de la regla (27/07): la redacción da 5 días y nada más cambia
    const [antes, despues] = ['2026-07-13', '2026-07-27'].map((recibida) => enCorridos([conNota(recibida, cerradoEl)]));
    assert.equal(cifraDel(despues, 'externa', 'tramite').valor, 5);
    for (const v of [antes, despues]) {
      assert.deepEqual([cifraDel(v, 'externa', 'aviso').valor, tramoDe(v, 'externa', 'aviso').habiles.valor], [40, 28]);
      assert.deepEqual(tramoDe(v, 'externa', 'aviso').modal.ciclos.map((c) => [c.desde, c.hasta, c.nota]), [['2026-07-22', '2026-08-31', '']]);
      assert.deepEqual(v.resultados.reiteraciones.rpad, { ninguna: 1, una: 0, dos_o_mas: 0, total: 1 });
      assert.deepEqual(v.resultados.cobertura, { si: 1, total: 1, faltan: [] });
      assert.equal(cifraDel(v, 'externa', 'carga').valor, 2);
    }
    // La respuesta va de la nota a los datos: con cada fecha de la nota, la suya
    assert.deepEqual([cifraDel(antes, 'externa', 'respuesta').valor, cifraDel(despues, 'externa', 'respuesta').valor], [57, 43]);
    assert.deepEqual(tramoDe(antes, 'externa', 'respuesta').modal.ciclos.map((c) => [c.desde, c.desde_nota_dgmit, c.nota]), [['2026-07-13', '(N° 90/26)', '']]);
    // Un email entre el primer aviso y el de la regla no es una reiteración: se cuentan desde inicio_tramos
    const conOtro = conNota('2026-07-13', { avisos_rpad: ['2026-07-02', '2026-07-10', '2026-07-22'], emails_rpad: ['2026-07-02', '2026-07-10', '2026-07-22'] });
    assert.deepEqual(enCorridos([conOtro]).resultados.reiteraciones.rpad, { ninguna: 1, una: 0, dos_o_mas: 0, total: 1 });
  });

  it('el piso de 0 no cambia: la nota el mismo día del primer aviso, anterior a todos, y el mismo día del que cuenta', () => {
    // El mismo día del primer aviso: se cuenta desde él, y da «En el día»
    const mismoDia = enCorridos([conNota('2026-07-02')]);
    assert.deepEqual(filaDelModal(mismoDia), [['cuenta', '2026-07-02', '2026-07-02', 'En el día', PRIMER_AVISO]]);
    assert.equal(mismoDia.casos[0].nota.texto, 'en el día');
    // Anterior a todo aviso del ciclo: como siempre, desde el aviso de la regla, «En el día»
    const anterior = enCorridos([conNota('2026-06-30')]);
    assert.deepEqual(filaDelModal(anterior), [['cuenta', '2026-07-22', '2026-06-30', 'En el día', '']]);
    assert.equal(anterior.casos[0].nota.texto, 'en el día');
    // El mismo día del aviso que cuenta: no es anterior
    assert.deepEqual(filaDelModal(enCorridos([conNota('2026-07-22')])), [['cuenta', '2026-07-22', '2026-07-22', 'En el día', '']]);
    for (const v of [mismoDia, anterior]) {
      assert.deepEqual([cifraDel(v, 'externa', 'tramite').valor, cifraDel(v, 'externa', 'tramite').en_el_dia], [0, true]);
    }
    // Después: los días desde el aviso de la regla, sin renglón
    const despues = enCorridos([conNota('2026-07-27')]);
    assert.deepEqual(filaDelModal(despues), [['cuenta', '2026-07-22', '2026-07-27', '5 días corridos (3 hábiles)', '']]);
    assert.equal(despues.casos[0].nota.texto, '5 días corridos (3 hábiles) desde el aviso');
  });

  it('un avisado ya vencido sigue contando desde su primer aviso, con su marca, y «Cómo se cuenta» no suma a los otros', () => {
    const yaVencido = (recibida) => caso({
      dataset_id: 941, titulo: 'Ya vencido', heredado: true, aviso_regla: null, primer_aviso: '2026-04-02', inicio_tramos: '2026-04-02',
      avisos_rpad: ['2026-04-02'], pudo_avisar: false, alta: '2026-03-01', motivo_sin_aviso: 'alta-cercana', aviso_que: 'email mensual de vencidos',
      nota_dgmit: notaDe(recibida)
    });
    const MARCA = 'avisado ya vencido: desde ese primer aviso';
    assert.deepEqual(filaDelModal(enCorridos([yaVencido('2026-04-20')])), [['cuenta', '2026-04-02', '2026-04-20', '18 días corridos (12 hábiles)', MARCA]]);
    // Con la nota anterior a su primer aviso (el único), el piso de 0
    assert.deepEqual(filaDelModal(enCorridos([yaVencido('2026-03-20')])), [['cuenta', '2026-04-02', '2026-03-20', 'En el día', MARCA]]);
    // Los dos juntos: una sola línea de avisados ya vencidos, con 1
    const modal = tramoDe(enCorridos([yaVencido('2026-04-20'), conNota('2026-07-13')]), 'externa', 'tramite').modal;
    assert.deepEqual(modal.ciclos.map((c) => c.nota), [MARCA, PRIMER_AVISO]);
    assert.deepEqual(modal.como_se_cuenta, ['1 ciclo se avisó ya vencido: se cuenta desde ese primer aviso.']);
  });

  it('sin el aviso de la regla no cuenta hasta que lo tenga; con `al` anterior a la nota, es una nota pendiente de carga', () => {
    // Sin el aviso de la regla (ni avisado ya vencido): la nota está, pero la redacción no tiene desde dónde contar
    const sinRegla = conNota('2026-07-13', { aviso_regla: null, inicio_tramos: null, avisos_rpad: ['2026-07-02'], emails_rpad: ['2026-07-02'], motivo_sin_aviso: 'sin-aviso' });
    const v = enCorridos([sinRegla]);
    assert.equal(cifraDel(v, 'externa', 'tramite'), null);
    assert.deepEqual(tramoDe(v, 'externa', 'tramite').modal.ciclos, []);
    assert.equal(v.casos[0].nota.texto, '');
    // El aviso de la regla todavía no salió en `al` (15/07): tampoco cuenta; el día en que sale (22/07), cuenta desde el primero
    assert.equal(cifraDel(enCorridos([conNota('2026-07-13')], { al: '2026-07-15' }), 'externa', 'tramite'), null);
    assert.equal(cifraDel(enCorridos([conNota('2026-07-13')], { al: '2026-07-22' }), 'externa', 'tramite').valor, 11);
    // `al` anterior a la nota (10/07): la nota todavía no llegó
    const antesDeLaNota = enCorridos([conNota('2026-07-13')], { al: '2026-07-10' });
    assert.equal(cifraDel(antesDeLaNota, 'externa', 'tramite'), null);
    assert.deepEqual(tramoDe(antesDeLaNota, 'externa', 'tramite').modal.ciclos.map((c) => [c.estado, c.nota]), [['pendiente', '']]);
  });

  it('con las fuentes: el email de 60 días, la nota DGMIT y el email de 40 días dan 11 días, y el caso no cambia de forma', () => {
    const fuentes = venceEnAgosto({
      emails: [email({ id: 901, tipo: 'externo-60', enviado: '2026-07-02 08:00:00' }), de40(902, '2026-07-22 08:00:00')],
      notasDgmit: [notaDgmit({ id: 5, numero: '90/26', recibida: '2026-07-13' })]
    });
    const casos = casosDel(fuentes, '2026-08-01');
    assert.deepEqual(Object.keys(casos[0]), CLAVES);
    assert.deepEqual([casos[0].primer_aviso, casos[0].aviso_regla, casos[0].inicio_tramos, casos[0].reiteraciones_rpad, casos[0].nota_dgmit.recibida],
      ['2026-07-02', '2026-07-22', '2026-07-22', 0, '2026-07-13']);
    const v = vista(casos, { al: '2026-08-01', dias: 'corridos' });
    assert.equal(cifraDel(v, 'externa', 'tramite').valor, 11);
    // La foto guarda esos casos y sus etapas salen de ellos: la redacción, 11 días corridos y 6 hábiles
    const delAnio = casosQueTocanElAnio(casos, { anio: 2026, al: '2026-12-31' });
    const etapa = etapasDe(delAnio, { anio: 2026, al: '2026-12-31' }).externa.find((e) => e.clave === 'tramite');
    assert.deepEqual([etapa.n, etapa.corridos, etapa.habiles], [1, { mediana: 11, promedio: 11 }, { mediana: 6, promedio: 6 }]);
    assert.deepEqual([etapa.largo.rotulo, etapa.largo.numero, etapa.largo.unidad, etapa.largo.habiles_texto], ['El único caso', '11', 'días corridos', '6 días hábiles']);
    assert.equal(etapa.textos.indice, '11');
  });
});
```

- [ ] **Step 3: el test del PDF**, en `tests/reportes-pdf.test.js`, después de `'los casos destildados no se cortan: la fila más larga entra entera'`. No cambia `FILAS_LARGAS` (lo usa una referencia) y pasa también antes del cambio: el PDF no se toca, el test fija que la frase nueva entra.

```js
  it('los casos destildados: la frase «desde el primer aviso, del …» entra entera', async () => {
    const frases = ['308 días corridos (221 hábiles) desde el primer aviso, del 02/07/2026',
      '4 días corridos (en el día, en días hábiles) desde el primer aviso, del 02/07/2026'];
    const datos = conFilasLargas();
    const filas = frases.map((texto, i) => ({ ...FILAS_LARGAS[0], dataset_id: 910 + i, nota: { numero: '1234/26', tipo: 'Reiteración', texto } }));
    const hojas = lineasPorHoja(await renderMetricas({ ...datos, vista: { ...datos.vista, casos: filas } }));
    const tabla = hojas.flat();
    assert.deepEqual(tabla.filter(l => l.endsWith('…')), []);
    for (const frase of frases) assert.ok(tabla.join(' ').includes(`Reiteración · ${frase}`), `falta "${frase}" en ${tabla.join(' | ')}`);
  });
```

- [ ] **Step 4:** `node --test tests/metricas-reglas.test.js` → fallan el test cambiado y cinco de los seis nuevos (pasa `'lo demás de ese ciclo no cambia: …'`, que fija lo que no se mueve).

- [ ] **Step 5: implementar** en `services/metricasReglas.js`.

  Antes del comentario de `hechosDe` («Un caso de casosDe, leído para la vista…»):

```js
// Desde dónde se cuenta la redacción y entrega de nota (spec 2026-12-17-nota-dgmit-fecha-corregida, 4; decisión del usuario del
// 17/12/2026): el primer aviso del ciclo, si el ciclo tiene desde dónde contar (`inicioTramos`), la nota se entregó antes de ese día y
// el primer aviso salió antes que la nota, o el mismo día (la DGMIT ya tenía un aviso cuando la entregó); si no, `inicioTramos`. Sin
// esto, el piso de 0 deja esa nota en «En el día» con cualquier fecha. `inicio_tramos` no cambia: lo usan las reiteraciones y la
// producción. Un avisado ya vencido no entra (su `inicioTramos` ya es el primer aviso), ni una nota anterior a todo aviso del ciclo.
// Las tres fechas, ya leídas hasta `al` (null lo que todavía no pasó)
const inicioDeLaNota = (inicioTramos, primerAviso, recibida) => (inicioTramos !== null && recibida !== null && recibida < inicioTramos
  && primerAviso !== null && primerAviso <= recibida ? primerAviso : inicioTramos);

// Si la redacción de un ciclo se cuenta desde su primer aviso, y no desde donde empiezan sus demás tramos
const desdeElPrimerAviso = (h) => h.inicioNota !== h.inicioTramos;
```

  En `hechosDe`, las dos fechas se leen una vez, antes del `return`, y el objeto suma `inicioNota` después de `inicioTramos`:

```js
  const primerAviso = yaPaso(caso.primer_aviso);
  const inicioTramos = yaPaso(caso.inicio_tramos);
  return {
    // …
    primerAviso,
    inicioTramos,
    inicioNota: inicioDeLaNota(inicioTramos, primerAviso, recibida),
    // …
  };
```

  En `medir`, la redacción:

```js
    if (h.inicioNota !== null && enElAnio(h.nota.recibida, ctx)) sumar(terminados, 'tramite', h.inicioNota, h.nota.recibida);
```

  En `DEL_MODAL.tramite`: `desde: (h) => h.inicioNota` (la producción sigue con `h.inicioTramos`).

  Después de `avisadoYaVencido`:

```js
// Lo que dice debajo de su aviso una fila de la redacción que se cuenta desde el primer aviso del ciclo (inicioDeLaNota): la fecha de
// arriba es ese primer aviso, y el renglón dice cuál es el aviso de la regla (spec 2026-12-17-nota-dgmit-fecha-corregida, 5)
const primerAvisoDeLaNota = (h) => `primer aviso: la nota es anterior al del ${formatoCorto(h.inicioTramos)}`;

// El renglón de debajo de la primera fecha de una fila del modal (la clave `nota`): nada en una nota pendiente de carga, que no tiene
// días; en la redacción, el del primer aviso; en la redacción y en la producción, el del avisado ya vencido. Nunca los dos: un avisado
// ya vencido ya empieza en su primer aviso
const notaDeLaFila = (clave, h, estado) => {
  if (estado === 'pendiente') return '';
  if (clave === 'tramite' && desdeElPrimerAviso(h)) return primerAvisoDeLaNota(h);
  return MARCAN_LOS_YA_VENCIDOS.includes(clave) && avisadoYaVencido(h) ? AVISADO_YA_VENCIDO : '';
};
```

  En `filasDelModal`, la clave del ciclo: `nota: notaDeLaFila(clave, h, estado)`.

  En `comoSeCuentaEnElModal`, la línea de los avisados ya vencidos cuenta solo su marca:

```js
  const yaVencidosDeLaLista = () => L.yaVencidos(ciclos.filter((c) => c.nota === AVISADO_YA_VENCIDO).length);
```

  En `filaDe`, la nota:

```js
  // La redacción, desde donde se cuenta (inicioNota): si es desde el primer aviso, la frase lo dice con su fecha, porque el aviso que
  // muestra la fila sigue siendo el de la regla
  const desdeDeLaNota = desdeElPrimerAviso(h) ? `desde el primer aviso, del ${formatoCorto(h.inicioNota)}` : DESDE_EL_AVISO;
  const nota = h.nota !== null
    ? { numero: h.nota.numero, tipo: TEXTO_TIPO_NOTA_DGMIT[h.nota.tipo] ?? '', texto: h.inicioNota === null ? '' : textoDeDias(enLasDos(h.inicioNota, h.nota.recibida), desdeDeLaNota) }
    : { numero: null, tipo: '', texto: notaPendiente(h, ctx) ? 'pendiente de carga' : '' };
```

  Los comentarios, al día: el de `hechosDe` (suma `inicioNota`), el de `medir` («la redacción va de `inicioNota` a la nota DGMIT»), el de `DEL_MODAL`, el de `comoSeCuentaEnElModal` y, en el de `vistaDe`, el ejemplo de `nota.texto`.
  Nada más cambia en el archivo: las reiteraciones (`resultadosDe`, `casoDelCiclo`), `aclaracionesDe`, el en curso de `filaDe` y la producción siguen leyendo `inicioTramos`.

- [ ] **Step 6:** `node --test tests/metricas-reglas.test.js tests/metricas-huellas.test.js tests/metricas-grafico.test.js tests/metricas-cinta.test.js tests/reportes-frontend.test.js tests/reportes-pdf.test.js` → todo verde, sin haber tocado las huellas ni las referencias de los PDF.

- [ ] **Step 7: el test con base**, en `tests/metricas-api.test.js`, dentro de `describe('metricasDe con un hoy fijo')`, antes de `'el PDF dibuja los días corridos y los hábiles sin sumar consultas…'`. Usa `prepararElAnio`, `emailEnviado`, `guardarFoto` y `metricas`, que ya están. Fija lo que se ve en vivo, en la foto y en el Ciclo de vida (del 04/05 al 12/05/2026: 8 días corridos, 6 hábiles, con los 9 fijos):

```js
  // Spec 2026-12-17-nota-dgmit-fecha-corregida, 4, 5 y 9: con el email de 60 días (04/05/2026), la nota DGMIT (12/05) y el email de 40
  // días (21/05), la redacción se cuenta desde el primero: 8 días corridos (6 hábiles). En vivo, en la foto y en el Ciclo de vida
  it('una nota DGMIT entre el primer aviso y el de la regla se cuenta desde el primero: en vivo, en la foto y en el Ciclo de vida', async () => {
    const [id] = await prepararElAnio();
    await emailEnviado({ tipo: 'externo-60', datasetId: id, enviado: '2026-05-04 08:15:00' });
    const notaDgmit = (await query("INSERT INTO notas_dgmit (numero, tipo, recibida, anulada) VALUES ('90/26', 'solicitud', '2026-05-12', 0)")).insertId;
    await query('INSERT INTO notas_dgmit_datasets (nota_id, dataset_id) VALUES (?, ?)', [notaDgmit, id]);
    const tramoDe = (data, clave) => data.vista.circuito.externa.find((t) => t.clave === clave);
    const comprobar = (data, donde) => {
      const redaccion = tramoDe(data, 'tramite');
      assert.deepEqual([redaccion.cifra.valor, redaccion.cifra.ciclos, redaccion.habiles_texto], [8, 1, '(6 días hábiles)'], donde);
      assert.deepEqual(redaccion.modal.ciclos.map((c) => [c.dataset_id, c.desde, c.hasta, c.hasta_nota_dgmit, c.dias_texto, c.nota]),
        [[id, '2026-05-04', '2026-05-12', '(N° 90/26)', '8 días corridos (6 hábiles)', 'primer aviso: la nota es anterior al del 21/05/2026']], donde);
      assert.deepEqual(redaccion.modal.grafico.puntos.map((p) => p.titulo), ['Dataset 1 de prueba: 8 días corridos (6 hábiles)'], donde);
      const fila = data.vista.casos.find((f) => f.dataset_id === id && f.vencimiento === '2026-06-30');
      assert.deepEqual([fila.aviso.fecha, fila.nota.texto], ['2026-05-21', '8 días corridos (6 hábiles) desde el primer aviso, del 04/05/2026'], donde);
      // Lo demás de ese ciclo no cambia: 40 días de anticipación, la respuesta desde la nota (12/05 → 10/06) y ninguna reiteración
      assert.equal(tramoDe(data, 'aviso').cifra.valor, 40, donde);
      assert.equal(tramoDe(data, 'respuesta').cifra.valor, 29, donde);
      assert.deepEqual(data.vista.resultados.reiteraciones.rpad, { ninguna: 3, una: 0, dos_o_mas: 0, total: 3 }, donde);
    };
    comprobar(await metricas({ anio: '2026' }, '2026-10-24'), 'en vivo');
    const guardada = await guardarFoto();
    comprobar(await metricas({ anio: '2026' }, '2027-03-01'), 'con la foto');
    // La etapa del Ciclo de vida, de la foto: el único caso, 8 días corridos y 6 hábiles
    const etapaDe = (etapas) => etapas.externa.find((e) => e.clave === 'tramite');
    assert.deepEqual([etapaDe(guardada.etapas).n, etapaDe(guardada.etapas).corridos.mediana, etapaDe(guardada.etapas).habiles.mediana], [1, 8, 6]);
    const delReporte = etapaDe((await controlador.cicloDeVidaDe({ anio: '2026' }, { hoy: '2027-03-01' })).etapas);
    assert.deepEqual([delReporte.largo.rotulo, delReporte.largo.numero, delReporte.largo.habiles_texto], ['El único caso', '8', '6 días hábiles']);
  });
```

- [ ] **Step 8 (coordinadora):** `node --test tests/metricas-api.test.js`, con el contenedor libre.
- [ ] **Step 9:** commit `feat(metricas): la redacción de una nota DGMIT anterior al aviso que cuenta se cuenta desde el primer aviso del ciclo` y push.

### Task 2: la página — Métricas se actualiza al volver

**Modelo:** Opus, esfuerzo alto (dos eventos, un número de pedido compartido y un modal que no se cierra).

**Files:**
- Modify: `public/js/reportes.js`, `public/reportes.html` (el `?v=`), `public/configuracion.html` (el `?v=` de `feriados.js`), `tests/paginas.test.js` (dos constantes y sus comentarios)
- Test: `tests/reportes-frontend.test.js`, `tests/paginas.test.js`

**Interfaces (produce, todas en `reportes.js`):**
- `sonLasMismasMetricas(a, b)` → boolean, pura: compara el JSON de las dos respuestas con las claves de cada objeto en orden (las listas, en su orden).
- `selectorDelFocoDelModal(activo)` → `'a[href="seguimiento.html?id=N"]'`, `'.mt-modal-tabla'` o `'.modal-close'`, pura.
- `pagina.enCamino` (boolean): hay un `GET /metricas` en camino. Lo prenden `cargarMetricas` y `actualizarAlVolver`; lo apaga, en su `finally`, el pedido que sigue siendo el último.
- `conectarLaVuelta()`, que llama `iniciarReportes`; `actualizarAlVolver()` (async, nunca rechaza); `redibujarSinMolestar(datos)`; `redibujarElModalAbierto()`.

**Decisiones que la spec deja abiertas** (están también en el informe del plan):
- La vuelta pide solo con las métricas a la vista (`pagina.datos !== null` y `#mt-contenido` visible): con el aviso de error o «sin datos», no.
- Comparte `pagina.pedido` con `cargarMetricas`: un selector o un destildado mientras el pedido de la vuelta viaja lo descarta.
- El foco del modal vuelve al mismo control: el link de un dataset (el camino del diagnóstico: modal → link → «Atrás»), el marco de la tabla o la ×.
- Si las métricas nuevas rompen el dibujo, se vuelven a dibujar las de antes.
- No llama a `conLosAniosDeReportes` ni a `cargarMetricasManuales` (el año no cambia).

- [ ] **Step 1: los tests**, en `tests/reportes-frontend.test.js`, dentro de `describe('reportes.js: la banda y el modal de cada tramo')`, después de `'cargarMetricas cierra el modal antes de dibujar y el foco va al botón nuevo del mismo tramo'` (ese test no cambia: un selector sigue cerrando el modal). Usa `conDocumento`, `cargar`, `ctx`, `plano`, `tramoDe`, `VISTA`, `CONTEXTO`, `TRABAJO`, `AREAS` y `HOY`, que ya están; el `window` de mentira guarda sus oyentes, porque el de `cargar` no hace nada:

```js
  // Spec 2026-12-17-nota-dgmit-fecha-corregida, 6: la página vuelve a pedir las métricas al volver con «Atrás» o «Adelante» (pageshow con
  // persisted) y al volver a su pestaña del navegador (visibilitychange), sin molestar a quien está mirando
  describe('al volver a la página', () => {
    const DATOS = { anio: 2026, anios: [2026], al: HOY, en_vivo: true, aviso_foto: null, fotos: [], vista: VISTA, cinta: cintasDeLaVista(VISTA, {}),
      contexto: CONTEXTO, trabajo: TRABAJO, areas: AREAS, sin_titulos: [], sin_texto: '' };
    // Las mismas métricas con una fecha cambiada en el modal del aviso anticipado de la externa
    const otrosDatos = () => {
      const otros = structuredClone(DATOS);
      otros.vista.circuito.externa[0].modal.ciclos[0].desde = '2026-01-01';
      return otros;
    };
    const esperar = () => new Promise((resolver) => setImmediate(resolver));
    // La página iniciada, con las primeras métricas ya dibujadas. `pedidos`: las rutas pedidas; `responder`: lo que responde el próximo
    // GET /metricas (por defecto, DATOS); `volver`: los dos eventos de la vuelta
    const paginaIniciada = async () => {
      const d = conDocumento();
      const deWindow = {};
      const pedidos = [];
      const estado = { responder: () => Promise.resolve({ data: DATOS }) };
      const pagina = cargar({
        document: d.documento, setTimeout: (fn) => fn(), history: { replaceState() {} },
        location: { pathname: '/reportes.html', search: '', hash: '' },
        window: { location: { search: '', hash: '' }, addEventListener: (tipo, fn) => (deWindow[tipo] ??= []).push(fn) },
        __datos: DATOS,
        __pedir: (metodo, ruta) => { pedidos.push(ruta); return ruta.startsWith('/metricas') ? estado.responder() : Promise.resolve({ data: [] }); }
      });
      vm.runInContext('API.pedirJson = (metodo, ruta) => __pedir(metodo, ruta);', pagina);
      d.documento.visibilityState = 'visible';
      pagina.iniciarReportes();
      await esperar();
      const deMetricas = () => pedidos.filter((ruta) => ruta.startsWith('/metricas')).length;
      const volver = {
        atras: (persisted = true) => { for (const fn of deWindow.pageshow ?? []) fn({ persisted }); },
        pestana: (visibilidad = 'visible') => { d.documento.visibilityState = visibilidad; d.disparar('document:visibilitychange', {}); }
      };
      return { d, pagina, pedidos, estado, deMetricas, volver };
    };
    // Cuántas veces se dibujó un elemento desde ahora
    const dibujosDe = (elemento) => {
      let html = elemento.innerHTML;
      const dibujos = [];
      Object.defineProperty(elemento, 'innerHTML', { configurable: true, get: () => html, set: (nuevo) => { dibujos.push(nuevo); html = nuevo; } });
      return dibujos;
    };

    it('sonLasMismasMetricas no depende del orden de las claves; sí del de las listas y de cada valor', () => {
      assert.equal(ctx.sonLasMismasMetricas({ a: 1, b: { c: [1, { d: 2, e: null }], f: 'x' } }, { b: { f: 'x', c: [1, { e: null, d: 2 }] }, a: 1 }), true);
      assert.equal(ctx.sonLasMismasMetricas({ a: [1, 2] }, { a: [2, 1] }), false);
      assert.equal(ctx.sonLasMismasMetricas({ a: 0 }, { a: '0' }), false);
      assert.equal(ctx.sonLasMismasMetricas({ a: 1 }, { a: 1, b: 2 }), false);
      assert.equal(ctx.sonLasMismasMetricas({ a: null }, { a: 0 }), false);
      // Las métricas de verdad: una copia es la misma, también con las claves al revés; con una fecha distinta, no
      const alReves = (valor) => (Array.isArray(valor) ? valor.map(alReves)
        : valor && typeof valor === 'object' ? Object.fromEntries(Object.entries(valor).reverse().map(([k, v]) => [k, alReves(v)])) : valor);
      assert.equal(ctx.sonLasMismasMetricas(DATOS, structuredClone(DATOS)), true);
      assert.equal(ctx.sonLasMismasMetricas(DATOS, alReves(DATOS)), true);
      assert.equal(ctx.sonLasMismasMetricas(DATOS, otrosDatos()), false);
    });

    it('selectorDelFocoDelModal: el link del dataset, el marco de la tabla o la ×', () => {
      const con = (href, clases = []) => ({ getAttribute: (nombre) => (nombre === 'href' ? href : null), classList: { contains: (c) => clases.includes(c) } });
      assert.equal(ctx.selectorDelFocoDelModal(con('seguimiento.html?id=42')), 'a[href="seguimiento.html?id=42"]');
      assert.equal(ctx.selectorDelFocoDelModal(con(null, ['mt-modal-tabla'])), '.mt-modal-tabla');
      for (const otro of [con(null), con('seguimiento.html?id=4"]x'), con('otra.html'), null, undefined, {}]) {
        assert.equal(ctx.selectorDelFocoDelModal(otro), '.modal-close');
      }
    });

    it('pide una sola vez aunque lleguen pageshow y visibilitychange juntos; con lo mismo, no redibuja nada', async () => {
      const { d, pedidos, estado, deMetricas, volver } = await paginaIniciada();
      assert.equal(deMetricas(), 1);
      const antes = pedidos.length;
      let resolver;
      estado.responder = () => new Promise((r) => { resolver = r; });
      const dibujos = dibujosDe(d.porId('mt-circuito'));
      volver.atras();
      volver.pestana();
      volver.atras();
      assert.equal(deMetricas(), 2, 'un solo pedido en camino');
      // No atenúa ni avisa mientras espera
      assert.ok(!d.porId('mt-contenido').classList.contains('actualizando'));
      resolver({ data: structuredClone(DATOS) });
      await esperar();
      assert.deepEqual(dibujos, []);
      // Solo se pidieron las métricas: ni las manuales ni nada de la pestaña Reportes
      assert.deepEqual(pedidos.slice(antes), ['/metricas?']);
      // Terminado el pedido, la próxima vuelta pide otra vez
      estado.responder = () => Promise.resolve({ data: DATOS });
      volver.pestana();
      assert.equal(deMetricas(), 3);
      await esperar();
      assert.deepEqual(dibujos, []);
    });

    it('no pide si la página no se restauró, si la pestaña quedó oculta, sin las primeras métricas, o con el error a la vista', async () => {
      const { d, pagina, deMetricas, volver } = await paginaIniciada();
      volver.atras(false);
      volver.pestana('hidden');
      assert.equal(deMetricas(), 1);
      // Con el aviso de error a la vista (el contenido oculto), tampoco
      d.porId('mt-contenido').hidden = true;
      volver.atras();
      assert.equal(deMetricas(), 1);
      d.porId('mt-contenido').hidden = false;
      // Sin métricas todavía (el primer pedido sigue en camino): no suma otro
      vm.runInContext('pagina.datos = null;', pagina);
      volver.pestana();
      assert.equal(deMetricas(), 1);
      // Con otro pedido en camino (un selector recién cambiado): tampoco
      vm.runInContext('pagina.datos = __datos; pagina.enCamino = true;', pagina);
      volver.atras();
      assert.equal(deMetricas(), 1);
    });

    it('con otros datos redibuja y vuelve a abrir el modal en el mismo tramo, a la misma altura y con el foco en el mismo link', async () => {
      const { d, pagina, estado, volver } = await paginaIniciada();
      const velo = d.porId('mt-modal-tramo');
      const contenido = d.porId('mt-modal-contenido');
      pagina.abrirModalDelTramo('externa', 'aviso');
      // El cuerpo del modal, desplazado; cada dibujo del modal deja un cuerpo nuevo, arriba de todo
      let cuerpo = { scrollTop: 240 };
      let html = contenido.innerHTML;
      Object.defineProperty(contenido, 'innerHTML', { get: () => html, set: (nuevo) => { html = nuevo; cuerpo = { scrollTop: 0 }; } });
      const link = { getAttribute: () => 'seguimiento.html?id=52', classList: { contains: () => false } };
      const consultas = [];
      contenido.contains = (elemento) => elemento === link;
      contenido.querySelector = (selector) => {
        consultas.push(selector);
        if (selector === '.modal-body') return cuerpo;
        return selector === 'a[href="seguimiento.html?id=52"]' ? { focus: () => d.enfocados.push('el link nuevo') } : null;
      };
      d.documento.activeElement = link;
      const otros = otrosDatos();
      estado.responder = () => Promise.resolve({ data: otros });
      const circuito = dibujosDe(d.porId('mt-circuito'));

      volver.atras();
      await esperar();
      assert.equal(circuito.length, 1, 'la banda se dibujó de nuevo');
      assert.equal(html, ctx.htmlDelModal(tramoDe(otros.vista, 'externa', 'aviso'), { sinTexto: '' }));
      assert.notEqual(html, ctx.htmlDelModal(tramoDe(VISTA, 'externa', 'aviso'), { sinTexto: '' }));
      assert.equal(cuerpo.scrollTop, 240);
      assert.equal(d.enfocados.at(-1), 'el link nuevo');
      // El modal no se cerró en ningún momento: sigue abierto, con la página de atrás inerte y quieta
      assert.ok(velo.classList.contains('active'));
      assert.deepEqual([d.app.inert, d.body.style.overflow], [true, 'hidden']);
      assert.deepEqual(plano(vm.runInContext('pagina.modal', pagina)), { gestion: 'externa', clave: 'aviso' });
      assert.equal(vm.runInContext('pagina.datos', pagina), otros);
      assert.ok(!d.porId('mt-contenido').classList.contains('actualizando'));
    });

    it('si el tramo del modal abierto ya no trae modal, lo cierra', async () => {
      const { d, pagina, estado, volver } = await paginaIniciada();
      pagina.abrirModalDelTramo('externa', 'aviso');
      const otros = otrosDatos();
      otros.vista.circuito.externa[0].modal = null;
      estado.responder = () => Promise.resolve({ data: otros });
      volver.pestana();
      await esperar();
      assert.ok(!d.porId('mt-modal-tramo').classList.contains('active'));
      assert.equal(d.app.inert, false);
    });

    it('si el pedido falla, o no llegan métricas, queda lo que estaba, sin aviso de error', async () => {
      const { d, pagina, estado, deMetricas, volver } = await paginaIniciada();
      pagina.abrirModalDelTramo('externa', 'aviso');
      const dibujos = dibujosDe(d.porId('mt-circuito'));
      const consola = [];
      const consoleError = console.error;
      console.error = (...args) => consola.push(args);
      try {
        for (const respuesta of [() => Promise.reject(Object.assign(new Error('Error 500'), { status: 500 })),
          () => Promise.reject(Object.assign(new Error('No hay métricas de ese año'), { status: 404 })),
          // La sesión venció mientras la pestaña estaba atrás
          () => Promise.reject(Object.assign(new Error('Token inválido o expirado'), { status: 401 })),
          () => Promise.resolve({ data: { vista: null } }), () => Promise.resolve(undefined)]) {
          estado.responder = respuesta;
          volver.atras();
          await esperar();
        }
      } finally {
        console.error = consoleError;
      }
      assert.equal(deMetricas(), 6, 'cada vuelta pidió: el pedido anterior ya había terminado');
      assert.deepEqual(dibujos, []);
      assert.deepEqual(consola, []);
      assert.deepEqual(['mt-contenido', 'mt-error', 'mt-sin-datos', 'mt-cargando'].map((id) => d.porId(id).hidden), [false, true, true, true]);
      assert.ok(d.porId('mt-modal-tramo').classList.contains('active'));
      assert.equal(vm.runInContext('pagina.datos', pagina), DATOS);
    });

    it('un selector cambiado mientras tanto gana: la respuesta de la vuelta se descarta', async () => {
      const { d, pagina, estado, volver } = await paginaIniciada();
      let resolver;
      estado.responder = () => new Promise((r) => { resolver = r; });
      volver.atras();
      const elegidos = { ...structuredClone(DATOS), sin_texto: 'Calculado sin 1 dataset: Uno.' };
      estado.responder = () => Promise.resolve({ data: elegidos });
      await pagina.cargarMetricas();
      assert.equal(vm.runInContext('pagina.datos', pagina), elegidos);
      resolver({ data: otrosDatos() });
      await esperar();
      assert.equal(vm.runInContext('pagina.datos', pagina), elegidos);
      assert.equal(vm.runInContext('pagina.enCamino', pagina), false);
    });

    it('si las métricas nuevas rompen el dibujo, vuelven las de antes', async () => {
      const { d, pagina, estado, volver } = await paginaIniciada();
      const resultados = d.porId('mt-resultados');
      let html = resultados.innerHTML;
      let fallas = 1;
      Object.defineProperty(resultados, 'innerHTML', {
        get: () => html,
        set: (nuevo) => { if (fallas-- > 0) throw new TypeError('un dato raro'); html = nuevo; }
      });
      const circuito = dibujosDe(d.porId('mt-circuito'));
      estado.responder = () => Promise.resolve({ data: otrosDatos() });
      volver.atras();
      await esperar();
      assert.equal(vm.runInContext('pagina.datos', pagina), DATOS);
      assert.equal(circuito.length, 2, 'las nuevas y, otra vez, las de antes');
      assert.equal(circuito.at(-1), ctx.htmlDeCircuito(VISTA, 'externa'));
      assert.equal(d.porId('mt-contenido').hidden, false);
    });
  });
```

- [ ] **Step 2:** `node --test tests/reportes-frontend.test.js` → fallan ocho de los nueve (pasa `'no pide si la página no se restauró…'`, que fija lo que no tiene que pasar).

- [ ] **Step 3: implementar** en `public/js/reportes.js`.

  En `pagina`, `enCamino: false` después de `pedido: 0` (y su comentario: «si hay un pedido de las métricas en camino»).

  En `iniciarReportes`, `conectarLaVuelta();` antes de `porId('mt-bajada').textContent = …` (al cargarse, el archivo sigue solo declarando).

  En `cargarMetricas`: `pagina.enCamino = true;` después de `const pedido = ++pagina.pedido;`, y `pagina.enCamino = false;` como primera línea del `if (pedido === pagina.pedido)` del `finally`. Nada más cambia ahí: sigue atenuando, cerrando el modal y mostrando el aviso de error.

  Antes de `claveDelFoco`:

```js
// ---- Volver a la página (spec 2026-12-17-nota-dgmit-fecha-corregida, 6) ----

// Una respuesta como texto, con las claves de cada objeto en orden: dos respuestas con lo mismo dan el mismo texto aunque otra versión
// del servidor escriba las claves en otro orden. Las listas van en su orden
function textoCanonico(valor) {
  return JSON.stringify(valor, (clave, v) => (esObjeto(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));
}

// Si las métricas que llegan son las que ya están dibujadas
function sonLasMismasMetricas(a, b) {
  return textoCanonico(a) === textoCanonico(b);
}

// El selector del control del modal que tiene el foco, para devolvérselo después de redibujarlo: el link de un dataset (por su dirección;
// si el dataset está en más de una fila, la primera), el marco de la tabla o, si no, la ×
function selectorDelFocoDelModal(activo) {
  const href = typeof activo?.getAttribute === 'function' ? activo.getAttribute('href') : null;
  if (typeof href === 'string' && /^seguimiento\.html\?id=\d+$/.test(href)) return `a[href="${href}"]`;
  return activo?.classList?.contains('mt-modal-tabla') === true ? '.mt-modal-tabla' : '.modal-close';
}

// Al volver con «Atrás» o «Adelante», si el navegador restaura la página como estaba (pageshow con persisted), y al volver a su pestaña
// del navegador (visibilitychange a visible), se vuelven a pedir las métricas. Los dos pueden llegar juntos: el segundo encuentra el
// pedido en camino y no suma otro
function conectarLaVuelta() {
  window.addEventListener('pageshow', (evento) => {
    if (evento?.persisted === true) actualizarAlVolver();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') actualizarAlVolver();
  });
}

// Vuelve a pedir las métricas con lo elegido, sin molestar a quien está mirando: no atenúa, no cierra el modal y no avisa un error. Solo
// con las métricas a la vista y sin otro pedido en camino. Si lo que llega es igual, no toca nada; si cambió, redibuja (redibujarSinMolestar);
// si el pedido falla, queda lo que estaba. No pide las métricas manuales ni toca la pestaña Reportes
async function actualizarAlVolver() {
  if (pagina.datos === null || pagina.enCamino || porId('mt-contenido').hidden) return;
  const pedido = ++pagina.pedido;
  pagina.enCamino = true;
  try {
    const datos = (await API.pedirJson('GET', `/metricas?${consultaDeLaApi(pagina.estado)}`))?.data;
    if (pedido !== pagina.pedido || !sonMetricas(datos) || sonLasMismasMetricas(datos, pagina.datos)) return;
    redibujarSinMolestar(datos);
  } catch {
    // Queda lo que estaba, sin aviso: la próxima vuelta lo intenta otra vez
  } finally {
    if (pedido === pagina.pedido) pagina.enCamino = false;
  }
}

// Dibuja las métricas nuevas sin cerrar el modal. Si un dato raro rompe el dibujo, vuelve a dibujar las de antes
function redibujarSinMolestar(datos) {
  const anteriores = pagina.datos;
  try {
    dibujarMetricas(datos);
    pagina.datos = datos;
    redibujarElModalAbierto();
  } catch {
    pagina.datos = anteriores;
    dibujarMetricas(anteriores);
    redibujarElModalAbierto();
  }
}

// El modal abierto, con las métricas de la página: el mismo tramo, a la misma altura y con el foco en el mismo control. Si ese tramo ya
// no tiene modal, se cierra
function redibujarElModalAbierto() {
  if (pagina.modal === null) return;
  const tramo = tramoDeLaGestion(pagina.datos?.vista, pagina.modal.gestion, pagina.modal.clave);
  if (tramo === null || !esObjeto(tramo.modal)) {
    cerrarModalDelTramo();
    return;
  }
  const contenido = porId('mt-modal-contenido');
  const altura = contenido.querySelector('.modal-body')?.scrollTop ?? 0;
  const foco = contenido.contains(document.activeElement) ? selectorDelFocoDelModal(document.activeElement) : null;
  contenido.innerHTML = htmlDelModal(tramo, { sinTexto: pagina.datos.sin_texto });
  const cuerpo = contenido.querySelector('.modal-body');
  if (cuerpo) cuerpo.scrollTop = altura;
  if (foco !== null) (contenido.querySelector(foco) ?? contenido.querySelector('.modal-close'))?.focus();
}
```

  La cabecera del archivo suma una oración: al volver con «Atrás» o a la pestaña del navegador, vuelve a pedir las métricas sin molestar.

- [ ] **Step 4: las versiones.** Antes, comprobar que los dos números nunca se sirvieron: `git log --oneline -S'reportes.js?v=20261216' -- public/reportes.html` y `git log --oneline -S'feriados.js?v=20261217' -- public/configuracion.html` no dan nada (si alguno da, el próximo libre, conservando `VERSION_FERIADOS` mayor que `VERSION_REPORTES`).
  - `public/reportes.html`: `js/reportes.js?v=20261216`.
  - `public/configuracion.html`: `js/feriados.js?v=20261217`.
  - `tests/paginas.test.js`: `VERSION_REPORTES = '20261216'` y `VERSION_FERIADOS = '20261217'`; el comentario de `VERSION_REPORTES` suma «después, la actualización al volver a la página (spec 2026-12-17-nota-dgmit-fecha-corregida, 6)» y el de `VERSION_FERIADOS`, «y otra vez, spec 2026-12-17-nota-dgmit-fecha-corregida».
- [ ] **Step 5:** `node --test tests/reportes-frontend.test.js tests/paginas.test.js` → verde.
- [ ] **Step 6:** commit `feat(metricas): la página vuelve a pedir las métricas al volver con Atrás o a su pestaña, sin cerrar el modal` y push.

### Task 3: la foto del año exige las notas DGMIT y los «Recibido el» importados

**Modelo:** Opus, esfuerzo extra (la foto no se modifica nunca, y el mismo `fuentesDe` arma el anexo de la reiteración).

**Files:**
- Modify: `services/seguimientoDatos.js`, `services/metricasFoto.js`
- Test: `tests/seguimiento-datos.test.js`, `tests/metricas-foto.test.js` (los dos, con base)

**Interfaces (produce):**
- `fuentesDe(ids = null, { notasEstrictas = false, exigirLecturas = false } = {})`.
  Con `exigirLecturas`, si falla la lectura de las notas DGMIT rechaza con `new Error(MENSAJE_SIN_NOTAS_DGMIT)` y, si falla la de `actualizaciones_recibido`, con `new Error(MENSAJE_SIN_IMPORTADOS)`; antes, el error completo va a `console.error` con el rótulo de siempre («No se pudieron leer las notas DGMIT:», «No se pudieron leer los «Recibido el» importados:»). Gana sobre `notasEstrictas`.
  Sin la opción, todo como hoy: `notasEstrictas` rechaza con el error de la base y deja los importados tolerantes; sin ninguna, las dos son tolerantes.
- `export const MENSAJE_SIN_NOTAS_DGMIT = 'no se pudieron leer las notas DGMIT'` y `export const MENSAJE_SIN_IMPORTADOS = 'no se pudieron leer los «Recibido el» importados'` (en minúscula: la corrida los anota detrás de «No se pudo sacar la foto del año: »).
- `sacarFotoSiCorresponde` lee con `fuentesDe(null, { exigirLecturas: true })`. `notificacionesController.js` no cambia: ya anota `error.message` y manda la pila a la consola.

- [ ] **Step 1: los tests de `fuentesDe`**, en `tests/seguimiento-datos.test.js`, antes de `describe('fuentesDe: la forma y los momentos')`. Los tests de la tolerancia (`'si la tabla de importados no existe, fuentesDe sale igual'`, `'sin cambios no se consulta la tabla de importados'` y `'si la tabla de notas DGMIT no existe, fuentesDe sale igual con notasDgmit vacía'`) no se tocan:

```js
// Spec 2026-12-17-nota-dgmit-fecha-corregida, 7: la foto del año exige las dos lecturas que para los demás son tolerantes
describe('fuentesDe: exigirLecturas (la foto del año)', () => {
  const ROTULOS = { notas_dgmit: 'No se pudieron leer las notas DGMIT:', actualizaciones_recibido: 'No se pudieron leer los «Recibido el» importados:' };
  const MENSAJES = { notas_dgmit: 'no se pudieron leer las notas DGMIT', actualizaciones_recibido: 'no se pudieron leer los «Recibido el» importados' };
  // Un externo con un cambio aprobado (así se consultan los importados) y una nota DGMIT
  const preparar = async () => {
    const propuso = await crearUsuario('Ana Prueba Uno');
    const id = await crearDataset({ gestion: 'externa', vencimiento: '2026-07-31', ultima: '2026-02-04', requiereNota: 1 });
    const cambio = await insertarCambio({
      datasetId: id, propuso, estado: 'aprobado', creado: '2026-02-04 09:00:00', revisado: '2026-02-04 09:58:15',
      nuevos: { ultima_actualizacion: '2026-02-04', proxima_actualizacion: '2026-07-31' },
      anteriores: { ultima_actualizacion: '2025-12-17', proxima_actualizacion: '2026-01-31' }
    });
    await query('INSERT INTO actualizaciones_recibido (cambio_id, recibido_el, origen_datos) VALUES (?, ?, ?)', [cambio, '2026-02-02', 'area']);
    await insertarNotaDgmit({ numero: '156/26', recibida: '2026-06-22', datasets: [id] });
    return id;
  };
  // Mientras corre fn, la tabla no se puede leer; devuelve lo que se escribió en la consola
  const sinPoderLeer = async (tabla, fn) => {
    await asegurarBaseDePrueba();
    const errores = [];
    const consoleError = console.error;
    await query(`RENAME TABLE ${tabla} TO ${tabla}_x`);
    try {
      console.error = (...args) => { errores.push(args); };
      await fn();
    } finally {
      console.error = consoleError;
      await query(`RENAME TABLE ${tabla}_x TO ${tabla}`);
    }
    return errores;
  };

  it('con las dos tablas, da lo mismo que sin la opción', async () => {
    const id = await preparar();
    const exigidas = await fuentesDe([id], { exigirLecturas: true });
    assert.deepEqual(exigidas, await fuentesDe([id]));
    assert.equal(exigidas.get(id).notasDgmit.length, 1);
    assert.equal(exigidas.get(id).cambios[0].nuevos.recibido_el, '2026-02-02');
    // Sin cambios no hay importados que leer: no consulta su tabla y no tira
    const sinCambios = await crearDataset({ vencimiento: '2026-12-31' });
    const errores = await sinPoderLeer('actualizaciones_recibido', async () => {
      assert.deepEqual((await fuentesDe([sinCambios], { exigirLecturas: true })).get(sinCambios).cambios, []);
    });
    assert.deepEqual(errores, []);
  });

  for (const tabla of ['notas_dgmit', 'actualizaciones_recibido']) {
    it(`sin poder leer ${tabla}, rechaza con el mensaje fijo y el error de la base va solo a la consola`, async () => {
      const id = await preparar();
      const errores = await sinPoderLeer(tabla, async () => {
        for (const ids of [[id], null]) {
          await assert.rejects(fuentesDe(ids, { exigirLecturas: true }),
            (error) => error.message === MENSAJES[tabla] && error.code === undefined && error.sql === undefined);
        }
        // Gana sobre notasEstrictas
        await assert.rejects(fuentesDe([id], { exigirLecturas: true, notasEstrictas: true }), { message: MENSAJES[tabla] });
      });
      assert.equal(errores.length, 3);
      for (const [rotulo, error] of errores) {
        assert.equal(rotulo, ROTULOS[tabla]);
        assert.equal(error?.code, 'ER_NO_SUCH_TABLE');
      }
    });
  }

  it('notasEstrictas no cambia: rechaza con el error de la base por las notas DGMIT y sigue tolerante con los importados', async () => {
    const id = await preparar();
    const deLasNotas = await sinPoderLeer('notas_dgmit', async () => {
      await assert.rejects(fuentesDe([id], { notasEstrictas: true }), { code: 'ER_NO_SUCH_TABLE' });
    });
    assert.deepEqual(deLasNotas, []);
    const deLosImportados = await sinPoderLeer('actualizaciones_recibido', async () => {
      const fuentes = (await fuentesDe([id], { notasEstrictas: true })).get(id);
      assert.equal(fuentes.notasDgmit.length, 1);
      assert.deepEqual(fuentes.cambios[0].nuevos, { ultima_actualizacion: '2026-02-04', proxima_actualizacion: '2026-07-31' });
    });
    assert.deepEqual(deLosImportados.map(([rotulo]) => rotulo), [ROTULOS.actualizaciones_recibido]);
  });
});
```

- [ ] **Step 2: los tests de la foto**, en `tests/metricas-foto.test.js`, dentro de `describe('la foto del 31/12')`, antes de `'anotar en la última corrida suma el texto…'`; el `import` de `./notas-fixtures.js` suma `asegurarBaseDePrueba`:

```js
  // Spec 2026-12-17-nota-dgmit-fecha-corregida, 7: la foto no se saca si no se pueden leer las notas DGMIT o los «Recibido el»
  // importados (con la tolerancia de las demás lecturas quedaría para siempre sin ellos, sin avisar). Se renombra la tabla solo en la
  // base de prueba de este archivo, y vuelve a su nombre pase lo que pase
  const sinPoderLeer = async (tabla, fn) => {
    await asegurarBaseDePrueba();
    await query(`RENAME TABLE ${tabla} TO ${tabla}_x`);
    try {
      return await fn();
    } finally {
      await query(`RENAME TABLE ${tabla}_x TO ${tabla}`);
    }
  };
  const LECTURAS_EXIGIDAS = [
    ['notas_dgmit', 'No se pudieron leer las notas DGMIT:', 'no se pudieron leer las notas DGMIT'],
    ['actualizaciones_recibido', 'No se pudieron leer los «Recibido el» importados:', 'no se pudieron leer los «Recibido el» importados']
  ];
  for (const [tabla, rotulo, mensaje] of LECTURAS_EXIGIDAS) {
    it(`sin poder leer ${tabla} no se saca: la corrida lo anota con un mensaje fijo y la del día siguiente la saca`, async () => {
      await prepararElAnio();
      const log = mock.method(console, 'error', () => {});
      let res;
      try {
        res = await sinPoderLeer(tabla, () => corridaDiaria('2027-01-10T11:15:00Z'));
      } finally {
        log.mock.restore();
      }
      // El error completo, solo en la consola: el de la lectura, con el error de la base, y el de la foto, con el mensaje fijo
      assert.deepEqual(log.mock.calls.map((llamada) => llamada.arguments[0]), [rotulo, 'Error en la foto del año:']);
      assert.equal(log.mock.calls[0].arguments[1]?.code, 'ER_NO_SUCH_TABLE');
      assert.ok(String(log.mock.calls[1].arguments[1]).includes(mensaje));
      assert.equal(res.statusCode, 207);
      assert.equal(res.body.success, false);
      assert.deepEqual(res.body.data.errores, [{ tipo: 'foto-del-anio', error: mensaje }]);
      assert.equal(res.body.data.foto, null);
      // Lo que queda en Correos → Estado: fijo, sin el texto de la base
      assert.deepEqual(await ultimaCorrida(), {
        fecha: '2027-01-10', resultado: `Día no hábil · No se pudo sacar la foto del año: ${mensaje}`, con_errores: 1
      });
      assert.deepEqual(await foto.aniosConFoto(), []);

      // La corrida del día siguiente, con la tabla, la saca
      const otra = await corridaDiaria('2027-01-11T11:15:00Z');
      assert.deepEqual(otra.body.data.foto, { anio: 2026, sacada: true });
      assert.ok(!otra.body.data.errores.some((e) => e.tipo === 'foto-del-anio'), JSON.stringify(otra.body.data.errores));
      assert.deepEqual(await foto.aniosConFoto(), [2026]);
    });
  }

  it('sacarFotoSiCorresponde tira con el mensaje fijo y no guarda nada; si no toca sacar una, no lee las fuentes', async () => {
    await prepararElAnio();
    const log = mock.method(console, 'error', () => {});
    try {
      for (const [tabla, , mensaje] of LECTURAS_EXIGIDAS) {
        await sinPoderLeer(tabla, async () => {
          await assert.rejects(sacar('2027-01-10'), (error) => error.message === mensaje && error.code === undefined);
          // El 09/01 todavía no toca: no lee nada y no tira
          assert.equal(await sacar('2027-01-09'), null);
        });
        assert.deepEqual(await foto.aniosConFoto(), [], tabla);
      }
      // Con la foto ya sacada, tampoco las lee
      assert.deepEqual(await sacar('2027-01-10'), { anio: 2026, sacada: true });
      await sinPoderLeer('notas_dgmit', async () => assert.deepEqual(await sacar('2027-01-11'), { anio: 2026, ya: true }));
    } finally {
      log.mock.restore();
    }
  });

  // Lo que no puede faltar en la foto: con la nota DGMIT cargada, la foto la trae (la lectura exigida da lo mismo que la tolerante)
  it('la foto sacada exigiendo las lecturas es la de siempre', async () => {
    const { a } = await prepararElAnio();
    const notaDgmit = (await query(
      "INSERT INTO notas_dgmit (numero, tipo, recibida, anulada) VALUES ('45/26', 'solicitud', '2026-11-10', 0)"
    )).insertId;
    await query('INSERT INTO notas_dgmit_datasets (nota_id, dataset_id) VALUES (?, ?)', [notaDgmit, a]);
    assert.deepEqual(await seguimientoDatos.fuentesDe(null, { exigirLecturas: true }), await seguimientoDatos.fuentesDe(null));
    assert.deepEqual(await sacar('2027-01-10'), { anio: 2026, sacada: true });
    const { datos } = await foto.leerFoto(2026);
    assert.deepEqual(datos.casos.find((caso) => caso.dataset_id === a && caso.venc === '2026-11-30').nota_dgmit,
      { numero: '45/26', tipo: 'solicitud', recibida: '2026-11-10' });
    const esperados = foto.datosDeLaFoto(await seguimientoDatos.fuentesDe(null), { anio: 2026, generada: datos.generada });
    assert.deepEqual(datos, JSON.parse(JSON.stringify(esperados)));
  });
```

  Si en la corrida del 10/01 la consola trae otro renglón además de esos dos, se mira qué paso lo escribió antes de aflojar el test: con esas tablas sin leer, ningún otro paso de un domingo debería leerlas.

- [ ] **Step 3: implementar** en `services/seguimientoDatos.js`. El bloque de `notasDgmitDe` e `importadosDe` queda así (`leerNotasDgmit` no cambia; `importadosDe` se parte en la lectura y su envoltorio tolerante, como ya están las notas):

```js
// Lo que dice la consola cuando una de las dos lecturas aisladas falla, con el error completo al lado
const ROTULO_SIN_NOTAS_DGMIT = 'No se pudieron leer las notas DGMIT:';
const ROTULO_SIN_IMPORTADOS = 'No se pudieron leer los «Recibido el» importados:';

// Lo que dice quien exige esas dos lecturas (`exigirLecturas`: la foto del año, spec 2026-12-17-nota-dgmit-fecha-corregida, 7) cuando
// una falla. Fijo y sin el error de la base, que va solo a la consola; en minúscula: la corrida lo anota detrás de «No se pudo sacar
// la foto del año: »
export const MENSAJE_SIN_NOTAS_DGMIT = 'no se pudieron leer las notas DGMIT';
export const MENSAJE_SIN_IMPORTADOS = 'no se pudieron leer los «Recibido el» importados';

// Una lectura que se exige: si falla, el error completo va a la consola con su rótulo y rechaza con el mensaje fijo
const exigida = async (lectura, rotulo, mensaje) => {
  try {
    return await lectura;
  } catch (error) {
    console.error(rotulo, error);
    throw new Error(mensaje);
  }
};

// leerNotasDgmit, que nunca tira: si algo falla, lo registra y devuelve un Map vacío (una falla acá no puede frenar el anexo de la
// reiteración). Lo que decide con las notas (la lista de «Editar notas DGMIT», la regla del ciclo) las lee con `notasEstrictas`, y la
// foto del año, con `exigirLecturas`.
const notasDgmitDe = async (datasetIds) => {
  try {
    return await leerNotasDgmit(datasetIds);
  } catch (error) {
    console.error(ROTULO_SIN_NOTAS_DGMIT, error);
    return new Map();
  }
};

// Los «Recibido el» y los orígenes importados de los cambios, Map<cambio_id, { recibido_el, origen_datos }> (cualquiera de los dos
// puede ser null). Sin cambios, ni consulta.
const leerImportados = async (cambioIds) => {
  if (cambioIds.length === 0) return new Map();
  const [filas] = await pool.query(
    `SELECT cambio_id, DATE_FORMAT(recibido_el, '%Y-%m-%d') recibido_el, origen_datos FROM actualizaciones_recibido WHERE cambio_id IN (?)`,
    [cambioIds]
  );
  return new Map(filas.map((f) => [f.cambio_id, { recibido_el: f.recibido_el ?? null, origen_datos: f.origen_datos ?? null }]));
};

// leerImportados, que nunca tira: si algo falla (por ejemplo, sin la migración), lo registra y devuelve un Map vacío (una falla acá no
// puede frenar el anexo de la reiteración). La foto del año los lee con `exigirLecturas`.
const importadosDe = async (cambioIds) => {
  try {
    return await leerImportados(cambioIds);
  } catch (error) {
    console.error(ROTULO_SIN_IMPORTADOS, error);
    return new Map();
  }
};
```

  En `fuentesDe`, la firma con su comentario, y las dos lecturas:

```js
// Las opciones: `notasEstrictas`, si no se pueden leer las notas DGMIT rechaza con el error de la base (los «Recibido el» importados
// siguen tolerantes); `exigirLecturas`, si no se pueden leer las notas DGMIT o los importados rechaza con MENSAJE_SIN_NOTAS_DGMIT o
// MENSAJE_SIN_IMPORTADOS (gana sobre `notasEstrictas`). Sin ninguna, las dos lecturas son tolerantes.
export const fuentesDe = async (ids = null, { notasEstrictas = false, exigirLecturas = false } = {}) => {
  // …
  // notasDgmitDe nunca rechaza: si su consulta falla, las demás siguen y cada dataset queda sin notas DGMIT (con `notasEstrictas` o con
  // `exigirLecturas`, sí rechaza)
  const lasNotasDgmit = () => {
    if (exigirLecturas) return exigida(leerNotasDgmit(datasetIds), ROTULO_SIN_NOTAS_DGMIT, MENSAJE_SIN_NOTAS_DGMIT);
    return (notasEstrictas ? leerNotasDgmit : notasDgmitDe)(datasetIds);
  };
  // … en el Promise.all, en el lugar de `(notasEstrictas ? leerNotasDgmit : notasDgmitDe)(datasetIds)`:
  //   lasNotasDgmit()
  // …
  // importadosDe nunca rechaza: si su consulta falla, los cambios salen como siempre, sin lo importado (con `exigirLecturas`, sí rechaza)
  const cambioIds = cambios.map((c) => c.id);
  // … en el segundo Promise.all, en el lugar de `importadosDe(cambios.map((c) => c.id))`:
  //   exigirLecturas ? exigida(leerImportados(cambioIds), ROTULO_SIN_IMPORTADOS, MENSAJE_SIN_IMPORTADOS) : importadosDe(cambioIds)
};
```

  La cabecera del archivo (los párrafos de `notasDgmit` y de «Lo importado») suma que la foto del año las lee con `exigirLecturas`.

  En `services/metricasFoto.js`:

```js
  const datos = datosDeLaFoto(await fuentesDe(null, { exigirLecturas: true }), { anio, generada: ahoraArgentina(), calendario: conLaTabla });
```

  y sus comentarios al día: el último párrafo de la cabecera y el de `sacarFotoSiCorresponde` dicen que tampoco se saca si no se pueden leer las notas DGMIT o los «Recibido el» importados (con la tolerancia de las demás lecturas quedaría para siempre sin ellos), y que se reintenta en la corrida siguiente.

- [ ] **Step 4:** `for f in services/seguimientoDatos.js services/metricasFoto.js tests/seguimiento-datos.test.js tests/metricas-foto.test.js; do node --check "$f" || echo "FALLA $f"; done` (un archivo por vez: `node --check` mira solo el primero) y `node --test tests/calendario-unico.test.js` → sin errores. Es lo único que el subagente puede correr: los tests de esta tarea usan la base.
- [ ] **Step 5 (coordinadora):** `node --test tests/seguimiento-datos.test.js tests/metricas-foto.test.js tests/feriados-en-metricas.test.js tests/notas-motor.test.js tests/notas-dgmit-api.test.js`, con el contenedor libre → verde; los tres tests de la tolerancia y `'si la tabla de notas DGMIT falta, la reiteración se genera con su anexo'` (`notas-motor`), sin haberlos tocado.
- [ ] **Step 6:** commit `feat(metricas): la foto del año no se saca si no se pueden leer las notas DGMIT o los «Recibido el» importados` y push.

### Task 4: los documentos

**Modelo:** Sonnet, esfuerzo alto (los textos están escritos acá).

**Files:**
- Modify: `docs/temas/metricas-y-reportes.md`, `docs/temas/metricas-modal.md`, `docs/temas/notas-dgmit.md`, `docs/temas/despliegue.md`
- Test: `tests/documentos.test.js` (sin cambios)

`metricas-y-reportes.md` pesa 57,9 KB y el tope es de 60 KB (61.440 bytes): con estos textos queda en 60,3 KB.
Van como están, un renglón por oración; si hiciera falta sumar algo más, no entra sin partir el documento, y eso no es de esta entrega.

- [ ] **Step 1: `docs/temas/metricas-y-reportes.md`.**
  - En la lista de specs, al final: ``- `docs/superpowers/specs/2026-12-17-nota-dgmit-fecha-corregida-design.md` ``.
  - En «Reglas», la oración que termina en «y una nota DGMIT anterior a él deja la redacción en «En el día», por el piso de 0.» termina ahora en «y una nota DGMIT anterior a él se cuenta desde el primer aviso del ciclo (`inicioNota`, abajo).».
  - Después del renglón de `duracion(desde, hasta, dias, calendario)`:

```markdown
  La redacción empieza en `inicioNota` (`hechosDe`; decisión del usuario del 17/12/2026, spec 2026-12-17-nota-dgmit-fecha-corregida, 4): el primer aviso del ciclo, si hay `inicioTramos`, la nota se entregó antes de ese día y el primer aviso salió antes que la nota o el mismo día; si no, `inicioTramos`.
  Sin esto, esa nota da «En el día» con cualquier fecha, y el 0 entra en el promedio y es «El caso más corto» del Ciclo de vida.
  La usan `medir`, el modal de la redacción y la fila de «Los casos» («11 días corridos (6 hábiles) desde el primer aviso, del 02/07/2026»; el aviso que se muestra sigue siendo el de la regla).
  `inicio_tramos` no cambia (las reiteraciones, el aviso anticipado, la cobertura, la respuesta y la carga siguen igual) ni la forma del caso: la regla sale de `primer_aviso`, `inicio_tramos` y la nota.
  Una nota anterior a todo aviso del ciclo, o del mismo día que el primero, sigue en «En el día».
```

  - En «La foto del 31/12», después del renglón que termina en «(con los 9 fijos, la foto quedaría así para siempre).»:

```markdown
  Tampoco se saca sin las notas DGMIT o sin los «Recibido el» importados (spec 2026-12-17-nota-dgmit-fecha-corregida, 7): lee con `fuentesDe(null, { exigirLecturas: true })` y, si una de las dos lecturas falla, no guarda nada, anota «… no se pudieron leer las notas DGMIT» (`MENSAJE_SIN_NOTAS_DGMIT`) o «… no se pudieron leer los «Recibido el» importados» (`MENSAJE_SIN_IMPORTADOS`), sin el error de la base, y se reintenta igual.
  Con la tolerancia de siempre quedaría para siempre sin ninguna nota DGMIT, sin avisar; el anexo de la reiteración y Métricas en vivo siguen con esa tolerancia.
```

  - En «La página: reportes.js», después del renglón de `claveDelFoco`:

```markdown
  Al volver con «Atrás» o «Adelante» (`pageshow` con `persisted`) y al volver a su pestaña del navegador (`visibilitychange`), `actualizarAlVolver` vuelve a pedir las métricas (spec 2026-12-17-nota-dgmit-fecha-corregida, 6), solo con las métricas a la vista y sin otro pedido en camino (`pagina.enCamino`: los dos eventos pueden llegar juntos).
  No atenúa, no cierra el modal y no avisa un error: si llega lo mismo (`sonLasMismasMetricas`, con las claves en orden), no toca nada; si cambió, redibuja, con el modal abierto en el mismo tramo, a la misma altura y con el foco en el mismo control; si falla, queda lo que estaba.
  No pide las métricas manuales ni toca la pestaña Reportes.
```

- [ ] **Step 2: `docs/temas/metricas-modal.md`.**
  - En la lista de specs, al final, la misma línea de la spec.
  - Después del renglón «La línea «N ciclos se avisaron ya vencidos: se cuentan desde ese primer aviso.» de «Cómo se cuenta» cuenta esas mismas filas.»:

```markdown
- «primer aviso: la nota es anterior al del 22/07/2026» va en la misma clave `nota`, debajo del aviso, en las filas que cuentan de la redacción cuya nota DGMIT se cuenta desde el primer aviso del ciclo (`inicioNota`; spec 2026-12-17-nota-dgmit-fecha-corregida, 5; la regla, en `docs/temas/metricas-y-reportes.md`).
  La primera fecha de esa fila es el primer aviso, la del renglón es la del aviso de la regla, y el punto del gráfico va en esos días.
  Las dos marcas nunca van en la misma fila, y la línea de los avisados ya vencidos cuenta solo las filas con la suya.
```

  - El renglón «Volver a pedir las métricas o cambiar de pestaña (`hashchange`) lo cierra.» queda en dos:

```markdown
  Volver a pedir las métricas por un selector o un destildado, o cambiar de pestaña (`hashchange`), lo cierra.
  La actualización al volver a la página no lo cierra: lo vuelve a dibujar en el mismo tramo y a la misma altura (ver «La página: reportes.js» en `docs/temas/metricas-y-reportes.md`).
```

- [ ] **Step 3: `docs/temas/notas-dgmit.md`**, en «Fuentes», antes del renglón «`fuentesDeEjemplo` y `tests/seguimiento-casos.js` la traen vacía.»:

```markdown
  La foto del año no acepta esa tolerancia: lee con `exigirLecturas` y, sin las notas, no se saca (ver `docs/temas/metricas-y-reportes.md`).
```

- [ ] **Step 4: `docs/temas/despliegue.md`**, en «Pendientes con fecha».
  - Antes del renglón «El 10/01/2027 (domingo) o el 11/01, mirar…»:

```markdown
- **Antes de las 8:05 del 10/01/2027:** la nota DGMIT anterior al aviso que cuenta, Métricas al volver y la foto sin notas (spec 2026-12-17-nota-dgmit-fecha-corregida), sin SQL: si no, la foto de 2026 guarda en «En el día» la redacción de una nota entregada después del primer aviso del ciclo, y se saca aunque no se puedan leer las notas DGMIT.
```

  - En ese renglón del 10/01, el paréntesis final dice ahora: «(si lo dice, no se pudieron leer los feriados, las notas DGMIT o los «Recibido el» importados: la corrida del día siguiente la vuelve a intentar)».

- [ ] **Step 5:** `node --test tests/documentos.test.js` → verde (60 KB por documento y 600 caracteres por renglón).
- [ ] **Step 6:** commit `docs(metricas): la nota DGMIT anterior al aviso que cuenta, Métricas al volver y la foto sin notas` y push.

### Cierre

- [ ] **Coordinadora:** `npm test` completo, con el contenedor libre → el resultado de antes de empezar más los tests nuevos.
- [ ] **Revisión final con Fable 5.2, esfuerzo alto**, sobre el diff de la rama contra `ee43fab`, con el Review Focus; cada hallazgo real, arreglado con su test.
- [ ] **La comprobación con una copia de los datos de producción**, fuera del repo (spec, 9, último punto), con la base local de solo lectura y los scripts de `~/rpad-notas/nota-dgmit-fecha-corregida/` (`solo-lectura.mjs`: rechaza lo que no sea `SELECT`). Nada de esto se versiona, y ninguna cifra ni nombre de ahí va a un commit.
  1. **La regla:** `casosDe`, `vistaDe` (las cuatro combinaciones), `metricasDe`, `etapasDe` y `datosDeLaFoto` con el código de `ee43fab` y con el de la rama, sobre las mismas fuentes; el diff, clave por clave, como en `escaneo/regla-antes-y-despues.txt`.
     Tiene que cambiar **un solo ciclo**, el de ese archivo, y lo que sale de él (la cifra y el recorrido típico con «Promedio», «El caso más corto» del Ciclo de vida y las vistas de la foto). `casos` sigue sin ninguna diferencia.
     Respecto de ese archivo, que se hizo con un borrador de la regla, hay dos diferencias esperadas: la fila del modal suma su renglón en `nota` («primer aviso: la nota es anterior al del …») y el texto de «Los casos» termina en «desde el primer aviso, del …». Cualquier otra diferencia frena el merge.
  2. **La foto:** repetir `escaneo/guardado-foto-sin-notas.mjs` (en memoria, sin escribir): con la lectura de las notas DGMIT fallando, y después con la de los importados, `sacarFotoSiCorresponde` rechaza con el mensaje fijo y no llega al `INSERT`; sin fallas, los datos de la foto simulada son los del punto 1.
  3. **La página:** con el servidor local contra una copia de la base con otro nombre (`rpad_prueba_…`, nunca la compartida) y sin envíos, repetir los dos caminos de `escaneo/reproduccion.txt`: una pestaña abierta desde antes de corregir una nota, a la que se vuelve; y modal → link del dataset → corregir en el Seguimiento → «Atrás». En los dos, el modal muestra la fecha nueva sin recargar, sigue abierto en su tramo y a su altura, y con la base sin cambios no se redibuja nada (mirar la pestaña Red: un solo `GET /api/metricas` por vuelta).
- [ ] Merge en main y push.
- [ ] **Kit** `~/rpad-kits/RPAD-deploy-nota-dgmit-fecha-corregida`, contra el último commit desplegado (`ee43fab`, que confirma el usuario), sin SQL: seis archivos (`services/metricasReglas.js`, `services/metricasFoto.js`, `services/seguimientoDatos.js`, `public/js/reportes.js`, `public/reportes.html` y `public/configuracion.html`), la vuelta atrás y `VERIFICACION.txt`.
  `PASOS.txt`: comprobar `reportes.js?v=20261215` y `feriados.js?v=20261216`, respaldo, los archivos (primero `services`, después `public/js` y al final los `.html`), Restart, Ctrl+F5 y mirar; fuera del horario de los crons y, con la firma digital prendida, después de las 14:00. Antes de las 8:05 del 10/01/2027.

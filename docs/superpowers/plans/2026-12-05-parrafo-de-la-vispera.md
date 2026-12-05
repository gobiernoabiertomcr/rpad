# El primer párrafo de los avisos de la víspera y la DIT en las notas internas: plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que los avisos de la víspera de la licencia del firmante empiecen con el preaviso o con el pedido adelantado, según la regla de la spec, y que la solicitud y la reiteración internas nombren a la Dirección de Investigación Territorial.

**Architecture:** `avisoDelDia` (`services/notasDigitales.js`) decide la versión y la devuelve como `vispera`; la corrida, la vista previa y la prueba se la pasan a `construirNota` (`services/notasDigitalesContenido.js`), que solo elige el texto.
Nada se guarda: sin SQL.

**Tech Stack:** Node 22 (ES Modules), `node:test` con `--test-concurrency=1`, bases de prueba de MariaDB (`crearBaseDePrueba`) y Mailpit.

**Spec:** `docs/superpowers/specs/2026-12-05-parrafo-de-la-vispera-design.md`

## Global Constraints

- Los textos van palabra por palabra como en la sección 2 de la spec; las fechas, con `periodoLicencia` («del dd/mm/aaaa al dd/mm/aaaa»).
- La solicitud y la reiteración externas no cambian.
- Lo ya enviado no cambia: las notas de `tests/fixtures/notas-digitales-html/` conservan la redacción anterior.
- Repositorio público: en tests y documentos, solo nombres inventados.
- Los tests con base necesitan el contenedor: se le pide a la coordinadora (`local_e7d7604b-f7e1-46e9-9f36-ba3f80b7ac0b`); nunca `docker compose` desde el worktree.
- Documentos: un renglón por oración, lo vigente, sin «pasó a»; `tests/documentos.test.js` controla los topes.
- Commit y push después de cada tarea.

## Review Focus

1. La persona autorizada falta el día de un adelantado pero está disponible un día hábil anterior dentro de la licencia: preaviso (ella lo presenta antes).
2. La licencia cambia durante la corrida de la víspera (`autorizacionDesactualizada`): el aviso sale sin el párrafo de autorización y tiene que salir con el pedido, nunca con un preaviso que remite a «la autorización que se indica a continuación».
3. La vista previa y la prueba de Correos en la víspera muestran la misma versión que la corrida.
4. El texto plano (`notas_digitales.texto`) y el PDF llevan el mismo párrafo que el HTML.
5. Si falla la consulta de las ausencias de la persona autorizada, el aviso sale igual, con el pedido (la versión que pide), y el error queda en el resumen.

---

### Task 1: Los textos en `construirNota`

**Files:**
- Modify: `services/notasDigitalesContenido.js:20-31` (`PARRAFO_INICIAL`) y `:255` (`construirNota`)
- Test: `tests/notas-contenido.test.js` (líneas 708, 789-803 y un `describe` nuevo)

**Interfaces:**
- Produces: `construirNota({ …, vispera = null })`, con `vispera`: `{ version: 'preaviso' | 'pedido', desde: 'AAAA-MM-DD', hasta: 'AAAA-MM-DD' }` o `null`.
  Solo la lee un `tipo === 'aviso'`; una reiteración la ignora.

- [ ] **Step 1: Los tests que fallan**

En `tests/notas-contenido.test.js`, un `describe('el primer párrafo de los avisos de la víspera (spec 2026-12-05)')` con `vispera = { desde: '2027-03-01', hasta: '2027-03-19' }` y `assert.equal(nota.parrafoInicial, …)` exacto:
- `preaviso externa` → el preaviso externo de la spec;
- `preaviso interna` → el preaviso interno de la spec;
- `pedido externa` → «Informo a Ud. que … requieren ser actualizados. Con motivo de mi licencia, del 01/03/2027 al 19/03/2027, se anticipan los que corresponde solicitar durante ese período. Solicito tenga a bien gestionar, … en cada caso.»;
- `pedido interna` → «Informo a Ud. que los conjuntos de datos de gestión interna … requieren ser actualizados. Con motivo de mi licencia, del 01/03/2027 al 19/03/2027, se anticipan los que corresponde solicitar durante ese período. En tal sentido, solicito tenga a bien gestionar su actualización ante la Dirección de Investigación Territorial o el área de esta Dirección General responsable de su producción.»;
- `sin víspera, la solicitud interna nombra a la DIT` y `la reiteración interna nombra a la DIT` → los textos nuevos de la spec;
- `la solicitud y la reiteración externas no cambian` → los textos de hoy;
- `una reiteración ignora la víspera` → con `vispera` de preaviso, el párrafo de la reiteración de su gestión;
- `el texto plano y el HTML llevan el mismo párrafo` → `renderTexto(nota)` y `renderHtml(nota)` contienen el preaviso interno.

Actualizar las expectativas viejas de las líneas 708 y 789-803 a la oración de la DIT.

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `node --test --test-concurrency=1 tests/notas-contenido.test.js`
Expected: FAIL en los tests nuevos y en los actualizados.

- [ ] **Step 3: Implementar en `services/notasDigitalesContenido.js`**

Partir el aviso de `PARRAFO_INICIAL` en su primera oración y el resto (constantes, sin cortar texto en tiempo de ejecución), para armar el pedido como primera oración + `ORACION_ANTICIPO(vispera)` + resto.
`PARRAFO_PREAVISO = { interna, externa }` y `ORACION_ANTICIPO = (v) => \`Con motivo de mi licencia, ${periodoLicencia(v)}, se anticipan los que corresponde solicitar durante ese período.\``.
Un comentario corto con el porqué de las dos versiones, la DIT y la referencia a la spec.

- [ ] **Step 4: Correr y ver que pasan**

Run: `node --test --test-concurrency=1 tests/notas-contenido.test.js tests/notas-pdf.test.js tests/notas-digitales-word.test.js`
Expected: PASS (los dos últimos, con el contenedor).

- [ ] **Step 5: Commit y push**

### Task 2: La decisión en `avisoDelDia` y su paso por la corrida, la vista previa y la prueba

**Files:**
- Modify: `services/notasDigitales.js`: import de `diaDelAvisoEnSuFecha` (`./licenciasReglas.js`, línea 27); `avisoDelDia` (~677-706); `generarNota` (~149-200); la corrida de los avisos (~862-869); `contenidoParaMostrar` (~1154-1172), `notaDeVistaPrevia` (~1186-1189) y `enviarPrueba` (~1264-1268)
- Test: `tests/notas-licencias.test.js`

**Interfaces:**
- Consumes: `construirNota({ …, vispera })` (Task 1).
- Produces: `avisoDelDia(...)` → `{ datasets, rangoVencimientos, autorizacion, vispera, errorEnSuFecha }`; `generarNota({ …, vispera = null })`.

- [ ] **Step 1: Los tests que fallan**

En el `describe('avisoDelDia: …')`:
- el test de la víspera con persona autorizada suma `assert.deepEqual(aviso.vispera, { version: 'preaviso', desde: '2026-11-26', hasta: '2027-01-14' })`;
- `la víspera sin persona autorizada: pedido` (licencia sin `autorizado`, `autorizacion: null`);
- `la víspera con la autorización desactualizada: pedido` (licencia con persona autorizada, pero `autorizacion: null`);
- `la víspera con un dataset del aviso común del día: pedido` (uno que ya entra en la ventana ese día, sin `cuenta_desde`, más uno adelantado);
- `la víspera con un adelantado que ella no llega a presentar: pedido` (ausente desde el primer día de la licencia hasta después del `cuenta_desde` del adelantado, con días libres después);
- `ausente el día del adelantado pero disponible un día hábil antes: preaviso`;
- `la víspera sin adelantados: vispera null`; el día normal y el aviso en su fecha suman `assert.equal(aviso.vispera, null)`;
- `si falla la consulta de las ausencias, pedido y el error en errorEnSuFecha` (con `mock.method(pool, 'query', …)` sobre la consulta de `usuarios_licencias` de `disponibilidadDelAutorizado`, como el test de la falla de la línea ~787).

En las corridas:
- `licencia con autorizado`, primer test: el HTML y `texto` llevan el preaviso interno; las líneas del PDF (`lineasPorHoja`), unidas con espacios, contienen «La presente es un aviso anticipado, para su conocimiento».
- `licencia sin autorizado`, primer test: el HTML lleva «Con motivo de mi licencia, del 26/11/2026 al 14/01/2027, se anticipan los que corresponde solicitar durante ese período.» y no «aviso anticipado».
- `persona autorizada de licencia todos los días hábiles`, test de la víspera: el pedido.
- `la vista previa de la víspera coincide con la corrida`: `previewNota({ tipo: 'aviso', gestion: 'interna', hoy: <víspera> })` antes de correr, con el mismo párrafo que la nota que genera la corrida.

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `node --test --test-concurrency=1 tests/notas-licencias.test.js`
Expected: FAIL en los tests nuevos.

- [ ] **Step 3: Implementar**

En `avisoDelDia`, después de `rangoVencimientos`, con `autorizacionDelAviso = anticipo ? autorizacion : null`:

```js
// null si no hay anticipo o ningún adelantado; si no, preaviso solo si todo vuelve a salir en su fecha (spec 2026-12-05, 3)
let vispera = null;
if (anticipo && rangoVencimientos) {
  const { desde, hasta } = anticipo.licencia;
  let preaviso = false;
  if (autorizacionDelAviso && datasets.every(d => d.cuenta_desde)) {
    try {
      const ausencias = (await disponibilidadDelAutorizado(anticipo.licencia, { calendario: conElCalendario }))?.ausencias;
      preaviso = Boolean(ausencias) && datasets.every(d => diaDelAvisoEnSuFecha({
        cuentaDesde: d.cuenta_desde, licencia: anticipo.licencia, ausencias, calendario: conElCalendario
      }) !== null);
    } catch (error) {
      errorEnSuFecha = error;
    }
  }
  vispera = { version: preaviso ? 'preaviso' : 'pedido', desde, hasta };
}
```

`generarNota` recibe `vispera` y se la pasa a `construirNota`; la corrida pasa `aviso.vispera`; `contenidoParaMostrar` la devuelve (null con datos de ejemplo) y `notaDeVistaPrevia` y `enviarPrueba` la pasan.
Actualizar el comentario de `avisoDelDia` con `vispera`.

- [ ] **Step 4: Correr y ver que pasan**

Run: `node --test --test-concurrency=1 tests/notas-licencias.test.js tests/notas-contenido.test.js`
Expected: PASS.

- [ ] **Step 5: Commit y push**

### Task 3: Los documentos

**Files:**
- Modify: `docs/temas/notas-digitales.md` (sección «Firma de las Notas Digitales y licencia del firmante», junto a la redacción de la autorización)
- Modify: `docs/temas/despliegue.md` («Pendientes con fecha», la línea del 16/12/2026)

- [ ] **Step 1: `notas-digitales.md`**

Un punto «El primer párrafo de los avisos de la víspera»: las dos versiones y sus constantes, la regla y dónde se decide (`avisoDelDia`, `vispera`), por qué no dice «vencen durante la licencia» ni el tipo de licencia, la caída al pedido si falla la consulta, y el límite sabido de la spec (sección 6).
La solicitud y la reiteración internas nombran a la DIT, y por qué (todos los internos los confecciona la DIT, decisión del usuario del 05/12/2026).

- [ ] **Step 2: `despliegue.md`**

La línea del 16/12/2026 dice también que ese día salen los avisos de la víspera con el párrafo nuevo, y que la solicitud y la reiteración internas cambian desde el despliegue.

- [ ] **Step 3: Correr los topes**

Run: `node --test tests/documentos.test.js`
Expected: PASS.

- [ ] **Step 4: Commit y push**

### Task 4: La suite y las dos simulaciones

**Files (fuera del repo, `~/rpad-notas/simulacion-licencia-dic-ene/sim/`):**
- Create: `escenario-vispera-con.sh`: copia de `escenario-textos-nuevos.sh` con `NOMBRE=salida-vispera-con` y `SIM_ETIQUETA=sim-licencia-dic-ene-vispera-con`; la misma base `rpad_sim_licencia_dic_ene_sinfirma`.
- Create: `escenario-vispera-sin.sh`: lo mismo con `NOMBRE=salida-vispera-sin`, `BD=rpad_sim_licencia_dic_ene_sinnadie`, `SIM_ETIQUETA=sim-licencia-dic-ene-vispera-sin` y, después de cargar `base-04-12.sql`, un `UPDATE usuarios_licencias SET autorizado_id = NULL, autorizado_at = NULL` de la licencia del titular que tiene la copia.

- [ ] **Step 1: Pedir el contenedor a la coordinadora** (la suite y las dos simulaciones, una por vez).
- [ ] **Step 2: Suite completa**, con el log en `~/rpad-notas/textos-autorizacion/logs/suite-despues-<commit>.log`. Expected: 0 fallas.
- [ ] **Step 3: Simulación con persona autorizada** y su extracción a `~/Desktop/RPAD-simulacion-licencia-dic-ene-vispera/con-persona-autorizada/`.
  Expected: 0 errores, 0 salidas a la red y 0 candados sueltos; contra `salida-textos-nuevos`, solo cambian el primer párrafo de los avisos de la víspera (preaviso) y la oración de la DIT en el aviso interno en su fecha y la reiteración interna.
- [ ] **Step 4: Simulación sin nadie a cargo** y su extracción a `…/sin-nadie-a-cargo/`.
  Expected: 0 errores; los avisos de la víspera con el pedido adelantado, sin párrafo de autorización; ninguna nota durante la licencia; la reiteración a la vuelta.
- [ ] **Step 5: `LEEME.html`** con las dos comparaciones (adaptando `informe-textos-nuevos.mjs` con `SIM_NUEVO`, `SIM_CRUDO`, `SIM_CODIGO` y `SIM_COMMIT`).
- [ ] **Step 6: Devolver el contenedor** y avisar qué etiquetas quedaron en Mailpit.

### Task 5: Revisión con Fable 5.2

- [ ] **Step 1:** un agente con `model: fable` y esfuerzo alto revisa el diff de `5688cdd..HEAD` contra la spec, sin mi conclusión.
- [ ] **Step 2:** arreglar lo que corresponda, correr los tests afectados, commit y push.

### Task 6: Mostrar y pedir el OK del merge

- [ ] **Step 1:** mandar al usuario los avisos de la víspera de las dos simulaciones, el aviso interno en su fecha, la reiteración interna y el `LEEME.html`.
- [ ] **Step 2:** con su OK: merge en main, push y el kit `RPAD-deploy-textos-autorizacion` contra 5c4dfbb, que suma `services/notasDigitales.js` (cinco archivos, sin SQL), en producción antes del 16/12/2026 a las 8:05.

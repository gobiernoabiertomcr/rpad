# La edición que registra una actualización: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que una edición de Gestión de Datasets que mueve a la vez «Cargado en el portal» y la próxima registre la actualización (con «Recibido el» y el origen), en una sola propuesta, sin romper nada.

**Architecture:** la regla de cuándo registra y la de qué campos de la ficha cambian en un registro son puras, en `services/registroReglas.js`. `updateDataset` arma un solo cambio `editar` con la marca `registro_actualizacion: true` (que `aprobarCambio` ya sabe aplicar); los rótulos del cambio mixto salen del servidor; el formulario suma el recuadro de la maqueta. `ciclosDe`, Métricas, la foto y `aprobarCambio` no se tocan.

**Tech Stack:** Node 22, Express 4, MariaDB (mysql2/promise), vanilla JS, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-04-editar-cargado-en-el-portal-design.md` (aprobada el 04/12/2026). Leela entera antes de cada tarea: este plan no repite sus textos salvo los que fija.

## Global Constraints

- Antes de tocar código, leé `CLAUDE.md` y `docs/temas/datasets.md`; en las tareas 3 y 4, también `docs/temas/auditoria.md` y `docs/temas/notas-digitales.md`; en la 5, `docs/temas/frontend.md`.
- `PATH="/opt/homebrew/opt/node@22/bin:/opt/homebrew/bin:$PATH"`. Un archivo de test se corre con `node --test tests/<archivo>.test.js` (los de API necesitan el contenedor y el `.env` con `RPAD_TESTS_DB_LOCAL=1`, ya copiado). **Una sola suite por contenedor, nunca `docker compose` desde el worktree**: la suite completa la corre solo la sesión principal, con el turno de la coordinadora.
- El `true` literal: el pedido registra solo con `registra_actualizacion === true`; `'true'`, `1` o nada siguen el camino de hoy.
- Mensajes fijos (copiar tal cual):
  - `MENSAJE_EDICION_REGISTRA` = `'Para registrar una actualización, usá «Registrar actualización».'` (sigue existiendo).
  - Carga anterior: `` `La fecha de carga en el portal no puede ser anterior a la última carga (${formatoCorto(ultima)})` `` (sin punto final).
  - Rótulo de los emails, la nota de auditoría y el Libro: `'Actualización, con otros cambios'`. Rótulo de Mi Perfil: `'Actualización registrada, con otros cambios'`.
  - Respuesta de una edición que registra: `'Solicitud de actualización enviada. Pendiente de aprobación por otro administrador.'`.
  - Recuadro del formulario: título `Esta edición registra una actualización`; texto `` `Cambiaste «Cargado en el portal» y la próxima. Al aprobarse, cuenta como «Registrar actualización»: cierra el ciclo que ${vence|venció} el ${dd/mm/aaaa} y queda en el historial.` `` (sin próxima guardada: `…«Registrar actualización»: queda en el historial.`); ayuda `Si solo corregís un error de tipeo, cambiá una fecha por vez: así no se cierra el ciclo.`; introducción del detalle mixto en la nota: `Fechas de la actualización registrada y los demás campos que cambian, con el valor anterior y el nuevo:`.
- El 0 es un valor (`??`, nunca `||`, sobre `requiere_nota`). Lenguaje neutro. Ningún nombre real ni dato de producción en el código, los tests o los documentos (los tests usan el prefijo `[TEST]`).
- El servidor manda: el navegador solo copia lo mínimo, con test de paridad o de comportamiento, y no recalcula los rótulos (los recibe como `con_otros_cambios`).
- Versiones nuevas de los scripts: `VERSION_ADMIN = '20261204'` (admin.js y admin-fechas.js), `VERSION_PERFIL = '20261204'`, `VERSION_CORREOS = '20261228'` (la de hoy es `20261227`), en `tests/paginas.test.js` y en el `?v=` de su HTML.
- Modelo de cada tarea: Opus, esfuerzo extra (todas son API que escribe, reglas, notas o formularios). Revisión de cada tarea: Opus, extra.
- Commit y push de la rama al terminar cada tarea (cortes de luz). Mensajes en español, con la línea `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. La gestión pasa de interna a externa en la misma edición que registra: el servidor exige el origen (gestión final), y el navegador muestra el selector. Test en la tarea 2 y en la 5.
2. Un dataset sin carga guardada (`ultima_actualizacion` NULL) al que se le pone carga y se le mueve la próxima: registra y no hay control de carga anterior. Test en la tarea 2.
3. Un registro que solo reordena los formatos, o reenvía la ficha igual, no es mixto. Test en la tarea 1.
4. Un registro del modal, y uno hecho por la edición sin otros cambios, se ven exactamente como hoy en Mi Perfil, los emails, la nota de auditoría y el Libro. Tests en las tareas 3 y 4.
5. `registra_actualizacion: 'true'` (texto) o `1` con las dos fechas movidas: 400 `MENSAJE_EDICION_REGISTRA`, sin cambio pendiente. Test en la tarea 2.

---

### Task 1: Las reglas puras del registro

**Files:**
- Modify: `services/registroReglas.js`
- Test: `tests/registro-reglas.test.js`

**Interfaces:**
- Produces:
  - `caminoDeLaEdicion({ cambiaCarga, cambiaProxima, cargaFinal, proximaFinal, pide }) -> 'edicion' | 'registro' | 'rechazo'`: `'edicion'` si no cambian las dos; `'registro'` si cambian las dos, las dos finales tienen valor (ni `undefined`, ni `null`, ni `''`) y `pide === true`; si no, `'rechazo'`.
  - `mensajeCargaAnterior(ultima: 'AAAA-MM-DD') -> string` (el texto de Global Constraints, con `formatoCorto` de `notasDigitalesCalendario.js`).
  - `CAMPOS_DE_LA_FICHA`: `['titulo', 'descripcion', 'area_id', 'frecuencia_id', 'tema_principal_id', 'tema_secundario_id', 'url_dataset', 'observaciones', 'que_se_solicita', 'tipo_pedido', 'tipo_gestion', 'requiere_nota', 'formatos']` (congelado).
  - `otrosCambiosDelRegistro(cambio) -> string[]`: los campos de `CAMPOS_DE_LA_FICHA` que están en `cambio.datos_nuevos` (`Object.hasOwn`) y cuyo valor comparable difiere del de `cambio.datos_anteriores`; `[]` si el cambio no es `editar` con `datos_nuevos.registro_actualizacion === true`. Recibe los datos ya parseados (objetos); nunca tira (sin datos, `[]`).
  - `esCambioMixto(cambio) -> boolean` = `otrosCambiosDelRegistro(cambio).length > 0`.
  - `ROTULO_ACTUALIZACION_CON_OTROS = 'Actualización, con otros cambios'`.
  - Valor comparable (privado), como `valorComparable` de `notasDigitalesContenido.js`: `requiere_nota` por `textoRequiereNota(valor, '')`; vacío (`null`, `undefined`, `''`, `[]`) es `''`; `formatos` (ids o `{ id }`) como números ordenados unidos por coma; lo demás `String(valor)`.

- [ ] **Step 1: Write the failing tests** en `tests/registro-reglas.test.js`, un `describe` por función:
  - `caminoDeLaEdicion`: `(false,false)→'edicion'`; `(true,false)→'edicion'`; `(true,true,'2026-12-01','2027-05-31',true)→'registro'`; lo mismo con `pide` `'true'`, `1` o `undefined` → `'rechazo'`; carga final `''` o próxima final `null` con `pide: true` → `'rechazo'`.
  - `mensajeCargaAnterior('2026-07-14')` → `'La fecha de carga en el portal no puede ser anterior a la última carga (14/07/2026)'`.
  - `otrosCambiosDelRegistro`: un registro del modal (solo `ultima_actualizacion`, `datos_al`, `proxima_actualizacion`, `recibido_el`, `origen_datos`, `notas`, `registro_actualizacion`) → `[]`; un registro con la ficha igual → `[]`; con la frecuencia y la URL distintas → `['frecuencia_id', 'url_dataset']` (en el orden de `CAMPOS_DE_LA_FICHA`); formatos `[2, 1]` contra `[1, 2]` → `[]`; `requiere_nota` `0` contra `'0'` → `[]` y `0` contra `1` → `['requiere_nota']`; `descripcion` `null` contra `''` → `[]`; un `editar` sin la marca (o con `'true'`) → `[]`; un `crear` → `[]`; sin `datos_anteriores` → `[]` sin tirar.
  - `esCambioMixto` en dos de esos casos.
- [ ] **Step 2: Run** `node --test tests/registro-reglas.test.js` → FAIL (no existen).
- [ ] **Step 3: Implement** las funciones en `services/registroReglas.js` (sigue puro: sin pool ni `Date`; importa `textoRequiereNota` de `requiereNotaReglas.js` y `formatoCorto` de `notasDigitalesCalendario.js`). Comentarios en español con el porqué (spec 2026-12-04, 4.1, 4.4 y 4.5).
- [ ] **Step 4: Run** `node --test tests/registro-reglas.test.js` → PASS.
- [ ] **Step 5: Commit y push** (`feat(registro): las reglas de la edición que registra y del cambio mixto`).

### Task 2: El servidor: la edición que registra y el freno de la carga anterior

**Files:**
- Modify: `controllers/datasetController.js` (`updateDataset`, `errorDelRegistro`, `registrarActualizacion`)
- Test: `tests/fechas-escritura.test.js`, `tests/seguimiento-reglas.test.js`

**Interfaces:**
- Consumes: `caminoDeLaEdicion`, `mensajeCargaAnterior`, `normalizarOrigen`, `MENSAJE_EDICION_REGISTRA` (tarea 1 y existentes).
- Produces: `PUT /api/datasets/:id` acepta `registra_actualizacion: true`, `recibido_el` (`'AAAA-MM-DD'`) y `origen_datos` (`'area'`, `'fuente_publica'` o vacío). El cambio que crea, cuando registra, tiene `datos_nuevos` = los 16 campos de hoy + `recibido_el`, `origen_datos` (null si la gestión final es interna) y `registro_actualizacion: true`, y `datos_anteriores` = los de hoy con `ultima_actualizacion`, `datos_al` y `proxima_actualizacion` como `'AAAA-MM-DD'` (o null).

- [ ] **Step 1: Write the failing tests** en `tests/fechas-escritura.test.js`, en un `describe('PUT /datasets/:id: la edición que registra una actualización')` con los ayudantes del archivo (`cargarDataset`, `editar`, `aprobar`, `cambioEnDb`, `historialDe`, `esperar400`, `enMeses`, `sumarDias`, `HOY`):
  - `registra con el true literal: un solo cambio con la ficha, la marca, la recepción y el origen`: dataset externo `{ ultima: '2026-01-10', proxima: enMeses(1), datosAl: enMeses(-2) }`; `editar(id, { titulo: '[TEST] …', ultima_actualizacion: sumarDias(HOY,-1), datos_al: enMeses(-1), proxima_actualizacion: enMeses(3), registra_actualizacion: true, recibido_el: sumarDias(HOY,-2), origen_datos: 'area' })` → 200 con el mensaje de la respuesta de Global Constraints; en la base: `datos_nuevos.registro_actualizacion === true`, `recibido_el`, `origen_datos === 'area'`, el título nuevo; `datos_anteriores.ultima_actualizacion === '2026-01-10'` y `datos_anteriores.proxima_actualizacion === enMeses(1)` (texto, sin hora).
  - `aprobarlo escribe el historial con el vencimiento anterior`: `aprobar` → 200; `historialDe(id)` tiene una fila con `cambio_id` del cambio, `vencimiento === enMeses(1)`, `recibido_el`, `proxima_nueva === enMeses(3)`, `fecha_actualizacion === sumarDias(HOY,-1)`.
  - `en interna el origen queda null aunque llegue uno válido`.
  - `los 400 del registro, en su orden`: con un externo, cada uno con su mensaje exacto y sin cambio pendiente (`esperar400`): `origen_datos: 'otro'` → `'El origen de los datos no es válido.'` (también en interna); `datos_al: ''` → `'Falta Datos al: la fecha a la que son los datos que llegaron'`; un `datos_al` guardado que no es fin de mes y no se toca → el error de fin de mes de Datos al; carga anterior a la guardada → `mensajeCargaAnterior('2026-01-10')`; sin `recibido_el` → `'Indicá cuándo se recibieron los datos.'`; recepción posterior a la carga → `` `La fecha de recepción (${formatoCorto(r)}) no puede ser posterior a la de carga en el portal (${formatoCorto(c)})` ``; externo sin origen → `'Indicá quién entregó los datos.'`.
  - `la gestión final manda`: un interno que pasa a externo (`tipo_gestion: 'externa', requiere_nota: 1`) en la misma edición, sin origen → 400 `'Indicá quién entregó los datos.'` (Review Focus 1).
  - `sin carga guardada, poner carga y mover la próxima registra` (Review Focus 2).
  - `sin el true literal sigue el 400 de hoy`: `registra_actualizacion` ausente, `'true'` o `1`, con las dos fechas movidas → 400 `MENSAJE_EDICION_REGISTRA` (Review Focus 5); vaciar la carga mientras se mueve la próxima, con `true` → el mismo 400.
  - `con una sola fecha movida, la marca se ignora`: mover solo la carga hacia atrás con `registra_actualizacion: true, recibido_el, origen_datos` → 200, y el cambio no tiene `registro_actualizacion`, `recibido_el` ni `origen_datos`.
  - En el `describe` de `POST /datasets/:id/actualizar`: `cargado_el` anterior a la guardada → 400 `mensajeCargaAnterior(guardada)`; igual a la guardada → pasa; sin carga guardada → pasa.
  - Ajustá el test existente `editar cambiando a la vez la carga y la próxima da 400…`: su primer pedido (sin la marca) sigue dando 400; el comentario de arriba pasa a decir que es el cuerpo de la pestaña vieja.
  - En `tests/seguimiento-reglas.test.js`: `un registro hecho por la edición (con la ficha) cierra el ciclo como actualización` sobre un cambio `editar` aprobado armado a mano con los 16 campos, la marca, `recibido_el` y `origen_datos` (fechas anteriores como texto): `ciclosDe` lo cierra con `como === 'actualizacion'` y `cierre` = la carga. No se toca `seguimientoReglas.js`.
- [ ] **Step 2: Run** `node --test tests/fechas-escritura.test.js` → los nuevos FAIL (el seguimiento pasa de entrada: es de regresión).
- [ ] **Step 3: Implement** en `controllers/datasetController.js`:
  - `errorDelRegistro` recibe `ultima` (la carga guardada, `'AAAA-MM-DD'` o null) y, después de `errorDeFechaPasada('ultima_actualizacion', …)` y antes de la recepción, devuelve `mensajeCargaAnterior(ultima)` si `ultima && cargado < ultima`. `registrarActualizacion` le pasa `fechaGuardada(dataset.ultima_iso)`.
  - `updateDataset`: el SELECT del dataset suma `DATE_FORMAT(d.ultima_actualizacion, '%Y-%m-%d') AS ultima_iso` y `DATE_FORMAT(d.proxima_actualizacion, '%Y-%m-%d') AS proxima_iso`. La línea del 400 de hoy pasa a `caminoDeLaEdicion({ cambiaCarga: cambia('ultima_actualizacion'), cambiaProxima: cambia('proxima_actualizacion'), cargaFinal: final('ultima_actualizacion'), proximaFinal: final('proxima_actualizacion'), pide: data.registra_actualizacion })`: `'rechazo'` → 400 `MENSAJE_EDICION_REGISTRA`; `'registro'` → `normalizarOrigen` (si tira, 400 `ERROR_ORIGEN_INVALIDO`) y `errorDelRegistro` con los valores finales (`datosAl: final('datos_al')`, `cargado: final('ultima_actualizacion')`, `recibido: data.recibido_el`, `origen`, `gestion: final('tipo_gestion')`, `proxima: final('proxima_actualizacion')`, `tipo` = `tipoEfectivo` con el tipo, la gestión y los meses finales, `eventual` de los meses finales, `hoy`, `ultima` = `ultima_iso` válida o null).
  - Cuando registra: `datosNuevos` suma `recibido_el`, `origen_datos` (`final('tipo_gestion') === 'externa' ? origen : null`) y `registro_actualizacion: true`; `datosAnteriores` toma las tres fechas como texto (`ultima_iso`, `datosAlGuardado`, `proxima_iso`, cada una validada con `esFechaIso` o null); la respuesta usa el mensaje del registro. Si no registra, todo como hoy (también la forma de las fechas).
- [ ] **Step 4: Run** `node --test tests/fechas-escritura.test.js tests/registro-reglas.test.js tests/seguimiento-reglas.test.js` → PASS.
- [ ] **Step 5: Commit y push** (`feat(datasets): la edición que mueve la carga y la próxima registra la actualización`).

### Task 3: Lo que sale en la nota de auditoría y en los emails

**Files:**
- Modify: `services/notasDigitalesContenido.js` (`tipoDelCambio`, `detalleDelCambio`), `services/emailTemplates.js` (`etiquetaDeTipo`, `ETIQUETAS`), `services/avisosDiariosService.js` (`cambiosPendientesParaAdmin`: sumar `cp.datos_anteriores`, parseado como `datos_nuevos`)
- Test: `tests/notas-contenido.test.js` (o `tests/notas-auditoria.test.js`, donde ya se prueba el detalle de un registro), `tests/email-diseno.test.js`, `tests/avisos-diarios.test.js`, y correr `tests/notas-digitales-word.test.js`

**Interfaces:**
- Consumes: `esCambioMixto`, `otrosCambiosDelRegistro`, `ROTULO_ACTUALIZACION_CON_OTROS` (tarea 1). Los cambios que llegan a la nota (`auditoriaService`) ya traen `datos_anteriores`; los del recordatorio de las 14:00, desde esta tarea.

- [ ] **Step 1: Write the failing tests**:
  - Nota de auditoría: con un cambio mixto (registro con `frecuencia_id` y `url_dataset` distintos), la fila de la tabla dice `'Actualización, con otros cambios'` en «Tipo de cambio»; el detalle se titula `N. <título> – Actualización, con otros cambios`, su introducción termina con la de Global Constraints, y sus filas son las cuatro fechas de `CAMPOS_DEL_REGISTRO` en su orden y después «Frecuencia» y «URL en Portal» con el valor anterior y el nuevo (las etiquetas de `CAMPOS_DEL_DATASET`). Un registro del modal y uno con la ficha igual: exactamente lo de hoy (`'Actualización'`, cuatro filas, la introducción de hoy).
  - Emails: el recordatorio de las 14:00 y el aviso sin auditor con un cambio mixto muestran la etiqueta `Actualización, con otros cambios` con los colores de `actualizacion`; un registro sin otros cambios, `Actualización`; una edición, `Editar`.
- [ ] **Step 2: Run** los archivos → los nuevos FAIL.
- [ ] **Step 3: Implement**: `tipoDelCambio` devuelve `ROTULO_ACTUALIZACION_CON_OTROS` si `esCambioMixto(cambio)`; `detalleDelCambio` de un registro mixto suma, después de las cuatro fechas, las filas de `CAMPOS_DEL_DATASET` cuyo campo está en `otrosCambiosDelRegistro(cambio)` (con `valorDelCampo` y `catalogos`, como una modificación) y cambia la introducción; `ETIQUETAS` suma una entrada con los colores de `actualizacion` y el texto `ROTULO_ACTUALIZACION_CON_OTROS`, que `etiquetaDeTipo` usa si `esCambioMixto(c)`. Lo ya enviado no se regenera.
- [ ] **Step 4: Run** los tres archivos y `node --test tests/notas-digitales-word.test.js` → PASS.
- [ ] **Step 5: Commit y push** (`feat(auditoria): el cambio mixto en la nota de auditoría y en los emails`).

### Task 4: Mi Perfil y el Libro de Correos

**Files:**
- Modify: `controllers/cambiosPendientesController.js` (`detallarCambio`: suma `con_otros_cambios`), `controllers/notasDigitalesController.js` (`obtenerNota`: el SELECT de `filasCambios` suma `cp.datos_anteriores` y cada cambio suma `con_otros_cambios`), `public/js/perfil.js` (`resumenDelCambio`), `public/js/correos.js` (`tipoDeCambioDeNota`), `public/perfil.html`, `public/correos.html`, `tests/paginas.test.js` (versiones)
- Test: `tests/cambios-listas-api.test.js`, `tests/notas-api.test.js`, `tests/perfil-frontend.test.js`, `tests/correos-frontend.test.js`

**Interfaces:**
- Consumes: `esCambioMixto` (tarea 1), aplicado a los datos parseados (no a los enriquecidos).
- Produces: cada cambio de `GET /cambios-pendientes/para-revisar`, `/mis-cambios` y `/:id` trae `con_otros_cambios: boolean`; cada cambio de `GET /notificaciones/notas-digitales/:id` trae `con_otros_cambios: boolean` junto a `registro_actualizacion`.

- [ ] **Step 1: Write the failing tests**:
  - API: un registro mixto pendiente trae `con_otros_cambios === true` en las dos listas y en el detalle; un registro del modal y una edición, `false`. En el detalle de una nota de auditoría, lo mismo.
  - `perfil.js`: `resumenDelCambio` de un registro con `con_otros_cambios: true` → `'Actualización registrada, con otros cambios'`; con `false` o sin la clave → `'Actualización registrada'` (el texto escrito a mano en el test).
  - `correos.js`: `textoCambioDeNota`/`tipoDeCambioDeNota` con `registro_actualizacion: true, con_otros_cambios: true` → `'Actualización, con otros cambios'`; con `con_otros_cambios` ausente → `'Actualización'`.
  - `tests/paginas.test.js`: `VERSION_PERFIL = '20261204'`, `VERSION_CORREOS = '20261228'`.
- [ ] **Step 2: Run** los cuatro archivos y `tests/paginas.test.js` → los nuevos FAIL.
- [ ] **Step 3: Implement** lo de Files; el navegador solo elige el texto con el `true` literal de `con_otros_cambios`. Subí los `?v=` de `perfil.html` y `correos.html`.
- [ ] **Step 4: Run** los cinco archivos → PASS.
- [ ] **Step 5: Commit y push** (`feat(perfil): Mi Perfil y el Libro dicen «con otros cambios»`).

### Task 5: El formulario de edición y el paso 2 del modal

**Files:**
- Modify: `public/admin.html` (el recuadro, como en la maqueta; ids `form-registro`, `form-registro-texto`, `form-campo-origen`, `form-origen`, `form-rotulo-recibido`, `form-recibido`, `form-error-registro`; estilos en el `<style>` de la página con los tokens `--pf-*`), `public/js/admin-fechas.js`, `public/js/admin.js`, `tests/paginas.test.js` (`VERSION_ADMIN = '20261204'`)
- Test: `tests/admin-frontend.test.js`

**Interfaces:**
- Consumes: el contrato del PUT de la tarea 2 y los mensajes de las tareas 1 y 2.
- Produces (en `admin-fechas.js`, puro, sin DOM):
  - `registraLaEdicion(formulario) -> boolean`: copia de `caminoDeLaEdicion(...) === 'registro'` con `pide: true`, comparando contra `formulario.original` como hoy `problemasDelFormulario` (por el día; lo vacío cuenta como valor); false en un alta.
  - `mensajeDeCargaAnterior(ultima) -> string`: copia de `mensajeCargaAnterior` (test de paridad).
  - `problemasDelFormulario(formulario, hoy)` devuelve además `registro: { campo: 'recibido' | 'origen', mensaje } | null`; el `formulario` suma `recibido` y `origen` (lo de los campos nuevos). Cuando registra: `edicion` es null salvo la carga anterior (`mensajeDeCargaAnterior`) o el error de la carga de `problemaDeFechasDelRegistro`; `datosAl` da `ERROR_FALTA_DATOS_AL` si está vacío y, si no, `errorDeDatosAl(datosAl, tipo elegido, hoy)` (la copia del modal), aunque no se haya tocado. Cuando las dos fechas cambian pero no registra (una vacía), `edicion` = `MENSAJE_EDICION_REGISTRA`, como hoy.
  - `cuerpoDelDataset(formulario)` suma `registra_actualizacion: true`, `recibido_el` y `origen_datos` (null si la gestión elegida es interna) solo si `registraLaEdicion(formulario)`.
  - `problemaDeFechasDelRegistro({ …, ultima })`: el control de la carga anterior, después de la carga futura y antes de la recepción (la copia del orden de `errorDelRegistro`).
  - `textoDelRegistro({ proximaGuardada, hoy }) -> string`: el texto del recuadro de Global Constraints («vence» si `proximaGuardada >= hoy`, «venció» si no).

- [ ] **Step 1: Write the failing tests** en `tests/admin-frontend.test.js`:
  - Paridad: `mensajeDeCargaAnterior` contra `mensajeCargaAnterior` y contra el texto escrito a mano.
  - `registraLaEdicion`: los casos de `caminoDeLaEdicion` de la tarea 1 llevados al formulario (las dos cambian → true; una sola → false; una vaciada → false; alta → false).
  - `problemasDelFormulario`: registra sin recepción → `registro.campo === 'recibido'` con `MENSAJE_FALTA_RECIBIDO`; externo sin origen → `registro.campo === 'origen'`; carga anterior → `edicion` con el mensaje; Datos al vacío → `datosAl` con `ERROR_FALTA_DATOS_AL`; ya no da `MENSAJE_EDICION_REGISTRA` cuando registra; con una fecha vaciada, sí.
  - `cuerpoDelDataset`: con registro, las tres claves; sin registro, ninguna; interna → `origen_datos: null`.
  - `problemaDeFechasDelRegistro` con `ultima` posterior a la carga → el mensaje; igual → null.
  - `textoDelRegistro`: vence, venció y sin próxima.
  - En la página (como los tests de hoy de `#form-error-edicion`): el recuadro se muestra al mover las dos fechas y se oculta al volver una; con gestión externa y «Requiere nota DGMIT: No» viene elegida la fuente pública y el rótulo dice «Obtenido el»; elegir un origen deja de seguir la sugerencia; al proponer sin recepción, el error del recuadro y el foco en «Recibido el»; con la gestión elegida interna, el selector oculto (Review Focus 1, lado del navegador).
  - El modal de «Registrar actualización» frena la carga anterior con el mensaje (paso 2).
  - Los tests de hoy que esperaban `MENSAJE_EDICION_REGISTRA` al mover las dos fechas se reescriben para el recuadro; los de vaciar una fecha siguen.
  - `tests/paginas.test.js`: `VERSION_ADMIN = '20261204'`.
- [ ] **Step 2: Run** `node --test tests/admin-frontend.test.js tests/paginas.test.js` → los nuevos FAIL.
- [ ] **Step 3: Implement**: el recuadro en `admin.html` (debajo de la fila de «Datos al» y la próxima, antes de «Qué se solicita»; el ícono SVG de Lucide con `aria-hidden="true"`); en `admin.js`, pintarlo en `actualizarFormulario` (ocultar/mostrar, opciones con `htmlDeOpcionesDeOrigen`, sugerencia con `origenSugeridoDe({ tipo_gestion, requiere_nota: requiereNotaDe(...) })` hasta que la persona elige, rótulo con `rotuloDeLaFechaDe`, `max` de la fecha = hoy, texto con `textoDelRegistro`), mostrar `registro` en `#form-error-registro` marcando su campo, sumarlo a la condición de `enviarFormulario` y al foco (después de los de hoy, en el orden del formulario), limpiar el error al cambiar el campo, y vaciar la recepción y el origen elegido al abrir otro dataset; el modal pasa `ultima` a `problemaDeFechasDelRegistro`. Subí los `?v=` de los dos scripts en `admin.html`.
- [ ] **Step 4: Run** `node --test tests/admin-frontend.test.js tests/paginas.test.js` → PASS. Mirá la página con el preview de la maqueta como referencia visual (`~/rpad-notas/editar-cargado-en-el-portal/maqueta/`, solo lectura).
- [ ] **Step 5: Commit y push** (`feat(admin): el recuadro «Esta edición registra una actualización»`).

### Task 6: Documentación

**Files:**
- Modify: `docs/temas/datasets.md` («La edición no registra actualizaciones» pasa a lo vigente: 4.1 a 4.4 de la spec; las copias nuevas del navegador en la lista de copias y sus tests), `docs/temas/notas-digitales.md` y `docs/temas/auditoria.md` (el rótulo y el detalle del cambio mixto, donde describan el tipo de cambio), y donde `docs/temas/` describa Mi Perfil o el Libro con «Actualización».
- Test: `tests/documentos.test.js`

- [ ] **Step 1:** Escribí lo vigente, un renglón por oración, sin «pasó a» ni historia; la decisión de no tocar `ciclosDe` con su motivo (alguien podría «arreglarla» de buena fe).
- [ ] **Step 2: Run** `node --test tests/documentos.test.js` → PASS (si un documento pasa del tope, se parte).
- [ ] **Step 3: Commit y push** (`docs: la edición que registra una actualización`).

### Task 7: Simulación con una copia de producción (la hace la sesión principal, con el contenedor)

**Files:** ninguno del repo; scripts en el scratchpad, notas en `~/rpad-notas/editar-cargado-en-el-portal/`.

- [ ] **Step 1:** Crear `rpad_sim_editar_cargado` desde `~/Downloads/datospublicos_mcr_rpad.sql` (nunca sobre `datospublicos_mcr_rpad`), con dos usuarios de simulación creados ahí con `scripts/setup-admin.js` (claves generadas, nunca en el chat ni en el repo) y el envío a Mailpit (`EMAIL_SOLO_A` y SMTP local).
- [ ] **Step 2:** Con el servidor de la rama sobre esa base: proponer por la API una edición que registra con otros cambios (un interno, como el de la captura: frecuencia, URL, carga, Datos al y próxima), una que registra sin otros cambios (un externo con «Requiere nota: No») y un registro por el modal con la carga anterior (debe dar 400).
- [ ] **Step 3:** Generar la nota de auditoría (la vista previa o el servicio con un hoy fijo, sin envío real) y el recordatorio de las 14:00 (servicio con hoy fijo, a Mailpit); revisar el rótulo y el detalle en el PDF y en el mail.
- [ ] **Step 4:** Aprobar con el otro usuario y mirar el historial, el Seguimiento (el ciclo cerrado, «Recibido el» y el origen en el movimiento) y Métricas (el caso con su recepción).
- [ ] **Step 5:** Anotar el resultado en `~/rpad-notas/editar-cargado-en-el-portal/simulacion.md`, borrar la base de simulación y parar el servidor.

## Después de las tareas

Suite completa (`npm test`) con el turno de la coordinadora; revisión final de toda la rama con Fable 5.2, esfuerzo alto; diff revisado contra la tabla `usuarios` y `~/rpad-notas/palabras.txt`; squash a main y push; kit `~/rpad-kits/RPAD-deploy-editar-cargado-en-el-portal/` sin SQL (los archivos cambiados, `PASOS.txt` con el paso 0 de comprobación previa, la ventana fuera de los crons y la vuelta atrás).

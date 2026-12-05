# La edición que mueve «Cargado en el portal» y la próxima registra una actualización

Fecha: 04/12/2026. Decisiones del usuario del 04/12/2026, en tres rondas, la segunda con una maqueta.
**Estado: aprobado por el usuario el 04/12/2026**, con las decisiones mías de la sección 10.
El análisis lo hicieron siete agentes de solo lectura sobre main b00745e y la base local del 27/11/2026; los ejemplos de acá son inventados.

**Maqueta navegable, fuera del repo** (trae datos reales y el repo es público): la página real de Gestión de Datasets, con el recuadro nuevo.
El usuario la vio y aprobó el recuadro tal como está.
Donde no coincidan, manda este documento.

## 1. Por qué

Al editar un dataset en Gestión de Datasets, si cambian a la vez «Cargado en el portal el» y la próxima, el servidor responde 400:
«Para registrar una actualización, usá «Registrar actualización».» (`MENSAJE_EDICION_REGISTRA`, `controllers/datasetController.js`, y su copia en `public/js/admin-fechas.js`).
La restricción la pidió el usuario el 24/10/2026 (spec 2026-10-24-metricas-y-reportes, sección 4), para que toda actualización traiga «Recibido el», el origen de los datos y la fila del historial.

Ahora el usuario quiere editar el dataset desde ahí y que valga como si hubiera registrado la actualización, sin romper nada.
El caso típico: en una misma pasada se carga la versión nueva en el portal, se corrige la frecuencia o la URL y se fija la próxima.
Hoy eso pide dos propuestas y dos aprobaciones: primero la edición y, después de aprobada, el registro.

## 2. Lo que encontró el análisis

**El sistema ya decide «actualización» por las fechas, no por el botón.**
- `ciclosDe` (`services/seguimientoReglas.js`) cierra el ciclo con cualquier cambio `editar` aprobado que mueve la carga y deja una próxima distinta del vencimiento, tenga o no `registro_actualizacion`.
  Lo heredan el Seguimiento, el anexo de la reiteración, Métricas, la foto del 31/12, el Ciclo de vida del dato, el Generador de Notas y la regla del ciclo de las notas DGMIT.
  Las ediciones así de antes de la restricción ya cuentan como actualizaciones en todos ellos.
- Las Notas Digitales eligen los datasets por `datasets.proxima_actualizacion` contra `notas_digitales_datasets.vencimiento`: el dataset deja de pedirse cuando cambia la próxima, entre por donde entre.
- Datito se entera por `MAX(datasets.updated_at)`, que escribe `aprobarCambio` con cualquier cambio.
  El sitio público, la API, Andino y el aviso de 40 días leen el dataset tal cual.
- `aprobarCambio` ya aplica bien un cambio `editar` con todos los campos del formulario más `registro_actualizacion: true`, `recibido_el` y `origen_datos`: aplica los campos del dataset y escribe `historial_actualizaciones` con `vencimiento` = la próxima anterior (`datos_anteriores.proxima_actualizacion`).

**La marca `registro_actualizacion` solo decide:**
- la fila de `historial_actualizaciones` (y con ella el CSV de Gestión y «Operador más activo»);
- el rótulo del cambio: «Actualización registrada» en Mi Perfil y «Actualización» en el recordatorio de las 14:00, el aviso sin auditor, la nota de auditoría y el Libro de Correos;
- el detalle de la nota de auditoría, que de un registro muestra solo las cuatro fechas (`CAMPOS_DEL_REGISTRO`, `services/notasDigitalesContenido.js`).

**Sin «Recibido el» ni origen,** Métricas no mide la respuesta del área, la producción ni la carga de ese ciclo, y lo lista en «Para completar», sin forma de completarlo desde la aplicación; la foto del 10/01 congela el hueco.

**Riesgos que encontró el análisis y cómo los resuelven las decisiones:**
- Un cambio mixto (fechas y otros campos) marcado como registro escondería los otros campos en la nota de auditoría y en la fila cerrada de Mi Perfil: decisión 2 y 6.
- Una corrección de tipeo de las dos fechas cerraría un ciclo que no existió: decisión 3.
- Una carga anterior a la guardada arma un ciclo que cierra antes de empezar; hoy nada la frena, tampoco «Registrar actualización»: decisión 4.
- Las fechas anteriores de una edición se guardan como instante serializado (`'…T03:00:00.000Z'`), y el vencimiento del historial sale de ahí: sección 4.2.
- Si alguien «arreglara» la corrección haciendo que `ciclosDe` exija la marca, se caerían casi todas las actualizaciones de 2026 y la foto: este diseño no toca `ciclosDe` (antiobjetivo).

## 3. Lo que decidió el usuario

1. **Recibido el y origen:** cuando la edición mueve la carga y la próxima, el formulario pide «Recibido el» y, en gestión externa, «¿Quién entregó los datos?», como el modal de «Registrar actualización».
   El cambio lleva `registro_actualizacion: true` y cuenta igual que uno del modal.
2. **Otros campos en la misma edición:** todo va en una sola propuesta.
   La nota de auditoría y Mi Perfil muestran la actualización y además los otros campos que cambian.
3. **Corrección:** mover las dos fechas es siempre una actualización.
   Para corregir sin cerrar el ciclo, se cambia una fecha por vez, como hoy.
   La regla de los ciclos (`ciclosDe`) no se toca.
4. **Carga anterior a la guardada:** cuando cuenta como actualización, se frena, en la edición y también en «Registrar actualización».
   Corregir solo la fecha de carga hacia atrás sigue siendo posible.
5. **El recuadro de la maqueta** («Esta edición registra una actualización») queda así.
6. **El título del cambio mixto:** «Actualización registrada, con otros cambios» en Mi Perfil; «Actualización, con otros cambios» en los emails, la nota de auditoría y el Libro de Correos, que hoy dicen «Actualización» (tercera ronda).
7. **«Datos al»** es obligatorio cuando la edición registra, como en el modal; sin aviso extra (la vista previa «Así va a salir en la próxima nota» ya muestra qué se va a pedir).

## 4. El diseño

### 4.1 Cuándo una edición registra

Una edición registra una actualización cuando, contra lo guardado y por el día (la misma comparación de hoy), cambian a la vez «Cargado en el portal» (`ultima_actualizacion`) y la próxima (`proxima_actualizacion`), y las dos quedan con valor.
La regla es una sola en el servidor, pura, en `services/registroReglas.js`; el navegador lleva una copia mínima para mostrar el recuadro en el momento, atada por un test de comportamiento con los mismos casos.

Lo que pasa en cada caso:
- **Registra y el pedido trae `registra_actualizacion: true` (el `true` literal):** se valida como un registro (4.2) y se crea un solo cambio `editar` con los campos editados y la marca.
- **Registra y el pedido no lo trae** (la pestaña con la página anterior): 400 `MENSAJE_EDICION_REGISTRA`, como hoy.
- **Las dos fechas cambian pero una queda vacía** (vaciar la carga, o pasar a Eventual, que vacía la próxima): 400 `MENSAJE_EDICION_REGISTRA`, como hoy.
  El navegador lo sigue avisando antes de enviar, con su copia del mensaje.
- **No registra** (cambia una sola de las dos, o ninguna): una edición como hoy.
  Si el pedido trae `registra_actualizacion`, `recibido_el` u `origen_datos`, se ignoran.

### 4.2 El servidor: `updateDataset`

Cuando registra, primero corre todo lo que la edición valida hoy, en su orden de hoy.
Después valida lo del registro con el estado final del dataset (lo que llega o, si no llega, lo guardado: la frecuencia, el tipo de pedido y la gestión de la edición, no los guardados), en el orden de `errorDelRegistro`:
0. Un `origen_datos` que no es un origen da 400 `ERROR_ORIGEN_INVALIDO` antes que todo lo del registro, también con la gestión final interna, como en `registrarActualizacion`.
1. «Datos al» final: con valor (`ERROR_FALTA_DATOS_AL`) y, aunque no haya cambiado, con las mismas reglas que el modal (`errorDeDatosAl` con el tipo final: fin de mes, el 31/12 en un ejercicio y el tope). Es la fecha de los datos que llegaron: se valida como en «Registrar actualización».
2. La carga: no posterior a hoy (lo valida ya la edición) y **no anterior a la carga guardada** (4.4).
3. `recibido_el`: obligatorio (`MENSAJE_FALTA_RECIBIDO`), no posterior a hoy ni a la carga (los mensajes de `errorDelRegistro`).
4. El origen: obligatorio con la gestión final externa (`MENSAJE_FALTA_ORIGEN`); con la final interna queda null aunque llegue uno válido.
La próxima ya la validó la edición (fin de mes, coherente con la frecuencia).
El navegador revisa lo mismo, en el mismo orden, también «Datos al» aunque no se haya tocado.

Lo que guarda:
- `datos_nuevos`: los campos de la edición de hoy, más `recibido_el`, `origen_datos` (null en interna) y `registro_actualizacion: true`.
- `datos_anteriores`: los de hoy, pero las tres fechas (`ultima_actualizacion`, `datos_al`, `proxima_actualizacion`) como `'AAAA-MM-DD'` leídas con `DATE_FORMAT`, como `registrarActualizacion`: el vencimiento del historial sale de `datos_anteriores.proxima_actualizacion` y no puede depender de la zona horaria del servidor.
  Una edición que no registra guarda sus fechas como hoy (no cambia lo que ya funciona).
- La respuesta dice «Solicitud de actualización enviada. Pendiente de aprobación por otro administrador.», como el registro.

`aprobarCambio` no cambia.

### 4.3 El navegador: el formulario de edición

Como en la maqueta:
- Debajo de «Datos al» y la próxima, un recuadro celeste, oculto mientras la edición no registra:
  - título «Esta edición registra una actualización», con un ícono decorativo;
  - el texto «Cambiaste «Cargado en el portal» y la próxima. Al aprobarse, cuenta como «Registrar actualización»: cierra el ciclo que vence el dd/mm/aaaa y queda en el historial.» («venció» si la próxima guardada ya pasó; sin próxima guardada, «…: queda en el historial.»);
  - «¿Quién entregó los datos?», solo con la gestión elegida externa, con las opciones del modal (`htmlDeOpcionesDeOrigen`) y la sugerida (`origenSugeridoDe` con la gestión y «Requiere nota DGMIT» elegidos en el formulario: el `'0'` del selector pasa por `requiereNotaDe`); la sugerencia sigue a la gestión y a «Requiere nota» hasta que la persona elige un origen;
  - «Recibido el» u «Obtenido el» (`rotuloDeLaFechaDe` con el origen elegido), un campo de fecha;
  - el error del recuadro (`role="alert"`) y la ayuda «Si solo corregís un error de tipeo, cambiá una fecha por vez: así no se cierra el ciclo.».
- `problemasDelFormulario` deja de dar `MENSAJE_EDICION_REGISTRA` cuando la edición registra (solo en los casos de 4.1 que siguen con 400) y suma lo del registro, con los mensajes del servidor y en su orden:
  «Datos al» vacío va en el error de «Datos al»; la carga anterior va debajo de «Cargado en el portal el»; la recepción y el origen, en el error del recuadro, marcando su campo (`aria-invalid`).
  El foco va al primer campo con error, en el orden del formulario.
- `cuerpoDelDataset` manda `registra_actualizacion: true`, `recibido_el` y `origen_datos` solo cuando la edición registra.
- «Proponer cambios» y el pie («Queda como propuesta: otra persona la aprueba en Mi Perfil.») no cambian.
- Accesibilidad como el resto del formulario: etiquetas, foco visible, 4,5:1, el color no es lo único que distingue, nada se mueve con `prefers-reduced-motion`.

### 4.4 La carga anterior a la guardada

- Mensaje, uno solo para los dos lugares: «La fecha de carga en el portal no puede ser anterior a la última carga (dd/mm/aaaa)», con la carga guardada.
  Vive en `services/registroReglas.js`; el navegador tiene su copia, atada por un test de paridad.
- **En la edición:** solo cuando registra. Una edición que cambia solo la carga, hacia atrás, sigue pasando.
- **En «Registrar actualización»** (`POST /datasets/:id/actualizar` y el paso 2 del modal, `problemaDeFechasDelRegistro`): siempre, después de los controles de la carga de hoy y antes de la recepción.
  Igual a la guardada sigue pasando, como hoy.
- Sin carga guardada no hay control.

### 4.5 Los rótulos del cambio mixto

Un cambio mixto es un registro (`registro_actualizacion: true`) en el que, además de las fechas del registro, cambia algún campo de la ficha.
Una sola regla pura en `services/registroReglas.js` dice qué campos de la ficha cambian en un registro, comparando como la nota de auditoría (`valorComparable`: las fechas por el día, los formatos sin orden, «Requiere nota DGMIT» por su texto, lo vacío igual a null).
Los campos de la ficha son los que la edición guarda menos las tres fechas: título, descripción, área, frecuencia, temas, URL, observaciones, qué se solicita, tipo de pedido, gestión, «Requiere nota DGMIT» y formatos.
Un registro del modal no trae esos campos: nunca es mixto.

Dónde se ve:
- **Mi Perfil** (fila cerrada): «Actualización registrada, con otros cambios».
  La comparación abierta ya muestra todos los campos que cambian, con «Recibido el» y el origen (`calcularCambios`, `enriquecerDatos`): no cambia.
  El servidor manda en cada cambio de las listas `con_otros_cambios` (true o false), y `perfil.js` solo elige el texto.
- **Recordatorio de las 14:00 y aviso sin auditor** (`emailTemplates.js`, `etiquetaDeTipo`): la etiqueta «Actualización, con otros cambios».
- **Nota de auditoría** (`notasDigitalesContenido.js`):
  - «Tipo de cambio»: «Actualización, con otros cambios»;
  - el detalle: las cuatro fechas del registro, como hoy, y debajo, en la misma tabla, los otros campos que cambian, con el valor anterior y el nuevo (como el detalle de una modificación);
  - la introducción: «Fechas de la actualización registrada y los demás campos que cambian, con el valor anterior y el nuevo:».
  Lo ya enviado no cambia: las notas quedan en bytes.
- **El Libro de Correos** (detalle de una nota de auditoría): «Actualización, con otros cambios»; el controlador manda `con_otros_cambios` junto a `registro_actualizacion`.

Un registro sin otros cambios se ve exactamente como hoy, venga del modal o de la edición.

## 5. Lo que no cambia

- `aprobarCambio`, `ciclosDe`, Métricas, la foto del 31/12, el Ciclo de vida, el Generador, las notas DGMIT, la selección de las Notas Digitales, Datito, el sitio público, la API pública, Andino, el aviso de 40 días, `canalDelCambio` y `permisoParaAuditar`.
- El bloqueo: un dataset con un cambio pendiente sigue sin poder editarse ni registrarse.
- Los cambios ya guardados y las filas viejas: nada se reinterpreta al leer.
- «Registrar actualización» sigue igual, salvo el freno de 4.4.
- La forma de `datos_nuevos` y `datos_anteriores` de una edición que no registra.

## 6. Antiobjetivos

- Que un registro hecho por la edición quede sin «Recibido el» o, en externa, sin origen.
- Que la nota de auditoría o Mi Perfil escondan un campo que cambia.
- Tocar `ciclosDe` o reinterpretar cambios ya guardados.
- Que la pestaña con la página anterior registre sin pedir la recepción.

## 7. Los enfoques que se consideraron

- **A. Sacar el 400 sin pedir nada:** lo mínimo; el ciclo se cierra igual, pero sin «Recibido el», origen ni historial, y Métricas queda con el hueco. Descartado (decisión 1).
- **B. La edición registra, en una sola propuesta, pidiendo la recepción y el origen:** el elegido. `aprobarCambio` y los lectores de los ciclos no cambian; cambian los rótulos del cambio mixto.
- **C. Un botón que abre «Registrar actualización» con las fechas puestas, y la edición aparte:** sigue pidiendo dos propuestas y dos aprobaciones. Descartado (decisión 2).
- **D. Preguntar «¿Es una actualización o una corrección?»:** una marca nueva que `ciclosDe` lea solo cuando está; toca la regla compartida por el Seguimiento, Métricas y la foto a 37 días de la foto de 2026. Descartado (decisión 3).

## 8. Pruebas

Suite completa antes y después.
- `tests/registro-reglas.test.js`: la regla de 4.1, la de 4.5 y el mensaje de 4.4.
- `tests/fechas-escritura.test.js`:
  - una edición que registra con el `true` literal: 200, un solo cambio con los campos y la marca, `recibido_el`, el origen (null en interna) y las fechas anteriores como `'AAAA-MM-DD'`;
  - cada 400 del registro en la edición, en su orden (después de los de hoy: origen inválido, también en interna; falta «Datos al» o uno que el modal rechazaría; carga anterior; falta la recepción; recepción futura o posterior a la carga; falta el origen en externa), con la gestión y el tipo finales;
  - sin el `true` literal (cuerpo viejo, `'true'`, `1`): el 400 `MENSAJE_EDICION_REGISTRA` de hoy; vaciar una fecha mientras cambia la otra, también;
  - cambiar una sola fecha, también hacia atrás: 200, sin marca, como hoy;
  - aprobarlo escribe el historial con `vencimiento` = la próxima anterior;
  - `POST /datasets/:id/actualizar` con una carga anterior a la guardada: 400; igual a la guardada: pasa.
- El Seguimiento y Métricas: un registro hecho por la edición cierra el ciclo y trae la recepción y el origen (con los casos puros, sin tocar las reglas).
- Mi Perfil, los emails, la nota de auditoría (y su Word, `tests/notas-digitales-word.test.js`) y el Libro: el rótulo y el detalle del cambio mixto; un registro sin otros cambios, igual que hoy.
- `tests/admin-frontend.test.js`: `problemasDelFormulario`, `cuerpoDelDataset`, la regla copiada, la paridad del mensaje de 4.4, y en la página el recuadro (se muestra y se oculta, la sugerencia del origen, el rótulo, los errores, el foco).
- Las versiones de los scripts que cambian, en `tests/paginas.test.js` y en su HTML.
- **Simulación:** como cambia lo que sale en la nota de auditoría y en el recordatorio de las 14:00, se simula con una copia de producción (`rpad_sim_editar_cargado…`, borrada al cerrar), sin envíos reales (todo a Mailpit): un cambio mixto pendiente, la nota de auditoría de la mañana y el recordatorio de las 14:00.

## 9. Documentación y despliegue

- `docs/temas/datasets.md`: «La edición no registra actualizaciones» pasa a decir lo vigente (4.1 a 4.4) y las copias nuevas del navegador; `docs/temas/notas-digitales.md` y `docs/temas/auditoria.md`, lo de la nota de auditoría y los rótulos si lo describen.
- `CLAUDE.md` y `.claude/rules/`: sin cambios (no nace un tema ni cambia una regla transversal).
- Sin SQL: no hay migración.
- Kit de despliegue con los archivos cambiados, fuera del horario de los crons; vuelta atrás: los archivos anteriores (no hay datos que deshacer: un cambio mixto pendiente se aprueba igual con el código de hoy, que ya aplica la marca).

## 10. Decisiones mías (para que las revises)

- **El mensaje de 4.4:** «La fecha de carga en el portal no puede ser anterior a la última carga (dd/mm/aaaa)», el mismo en los dos lugares (en la maqueta decía «No puede ser anterior a la última carga en el portal (…)»).
- **El detalle del cambio mixto** en la nota de auditoría: una sola tabla, las cuatro fechas primero y después los otros campos.
- **Las fechas anteriores como `'AAAA-MM-DD'`** solo cuando la edición registra; las demás ediciones las guardan como hoy.
- **Vaciar una fecha mientras cambia la otra** y **pasar a Eventual moviendo la carga** siguen con el 400 de hoy: son casos raros y no son una carga nueva.
- **Las notas** (`notas` del registro) no se piden ni se guardan en la edición: el modal tampoco las pide.
- **La respuesta** de una edición que registra dice lo mismo que el registro.

## 11. Fuera de alcance (seguimientos posibles)

Cosas que ya pasan hoy y que el análisis encontró; no cambian con esta entrega:
- Un registro con «Mantener» la próxima escribe el historial pero no cierra el ciclo en el Seguimiento ni en Métricas.
- Una edición que cambia solo la carga sale como «Actualización registrada» en los movimientos del Seguimiento y en el anexo, aunque no cierra el ciclo.
- El CSV de Gestión cuenta las filas del historial, y no coincide con las actualizaciones de Métricas.
- «Registrar actualización» con una próxima ya pasada no se frena (el modal la marca «Ya pasó»); la edición que registra se comporta igual.

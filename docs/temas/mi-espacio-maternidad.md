# Mi espacio: la licencia por maternidad

La licencia por maternidad de «Cargar licencia»: la fecha probable de parto, la ventana del inicio, el «Hasta» que pone el servidor y las dos extraordinarias detrás de un enlace.

Historia y motivos, en la spec:
- `docs/superpowers/specs/2026-12-18-mi-espacio-licencia-maternidad-design.md`

Los ejemplos son inventados: fecha probable 15/04/2027, inicio 01/03/2027 y fin 27/08/2027.

## La regla

- Vive en `services/miEspacioReglas.js`, en un solo lugar, y la usan el cálculo, el alta y la corrección.
- Es la única licencia que se mide en días corridos: todas las demás cuentan días hábiles.
- Una sola carga de exactamente `DIAS_DE_MATERNIDAD` (180) días corridos: no se acorta ni se parte.
  Lo único que se elige es el inicio.
- La ventana del inicio (`ventanaDeMaternidad(fechaParto)`): de `DIAS_ANTES_DEL_PARTO` (45) días antes de la fecha probable de parto a ese día, los dos incluidos.
  Con fecha probable 15/04/2027, del lunes 01/03/2027 al jueves 15/04/2027.
- El «Hasta» (`hastaDeMaternidad(desde)`): `sumarDias(desde, 179)`, los dos días incluidos.
  Con inicio 01/03/2027, el viernes 27/08/2027.
  Lo pone siempre el servidor: el `hasta` que llegue en el cuerpo no se lee.
- Las cuentas usan `sumarDias` y `diasEntre` de `services/notasDigitalesCalendario.js`: sin feriados y sin `Date` local.
  Sábados, domingos y feriados son días de la licencia, y un feriado nuevo no le cambia nada.
- La regla misma impide partirla: dos cargas con la misma fecha probable se pisarían siempre, porque cualquier inicio de la ventana cubre la fecha probable y 134 días más.
- Es de día entero y no lleva horas, tope anual ni saldo: el Resumen no suma ninguna línea, ningún tanque ni nada en «Vence pronto».
  Sí pasa a Configuración con solo las fechas, sale en «Hoy no están», no cuenta como auditora disponible y no le llegan los emails del sistema mientras dura.
- La firmante titular deja persona a cargo, como en las vacaciones (`TIPOS_CON_PERSONA_A_CARGO`; el texto de `autorizadoSoloVacaciones` no cambia).
- Está en las dos modalidades con vínculo de licencia, planta y contrato, justo después de `medica_extraordinaria` en `TIPOS_POR_MODALIDAD`; la planta transitoria es modalidad planta y la tiene, como todas las licencias de planta.
  Se ofrece a todas las personas, sin preguntar ni guardar el género.

### Los controles

`validarMaternidad`, que `validadorDe` elige por el tipo, como elige `validarRestituidos`.
Antes, como en toda carga, `evaluarLaCarga` controla la modalidad y el arranque (`sinModalidad` y `sinArranque`, con `campo: null`).
En este orden:

1. El tipo: «Maternidad» tiene que estar entre los de la modalidad (`tipo`, en `tipo`).
2. La fecha probable, en `fecha_parto`: un texto `'AAAA-MM-DD'` de un día que existe (`fecha`), del primer día de `rangoDeFechas(hoy)` a 45 días después del último (`textoRango`).
   Hasta 45 días después del fin del rango, la ventana todavía tiene un inicio adentro; sin este control, una fecha de otro siglo daría una ventana sin sentido.
3. El «Desde», en `desde`: una fecha, dentro del rango y dentro de la ventana.
   Antes de la ventana, `textoMaternidadAntes`; después, `textoMaternidadDespues`.
4. El «Hasta»: lo pone Mi espacio y no se controla contra el rango.
5. La nota, recortada, de hasta 200 caracteres contados con `Array.from`.
6. La superposición: no comparte ningún día con otra licencia (`textoSuperpuesta`, en `desde`).

- `datos` es `{ tipo: 'maternidad', desde, hasta, horas: null, mostrar, nota, fecha_parto }`.
  Los demás tipos no traen `fecha_parto` y el controlador guarda NULL (`datos.fecha_parto ?? null`); una `fecha_parto` que llegue con otro tipo no se lee.
- Después, `problemaDeLaCarga` compara lo cargado sin ella y con ella: una maternidad no agrega ningún faltante.
- Los avisos de lo que la carga hace perder (días de vacaciones, franco, horas a favor, franquicia) salen por `avisosDeLaCarga`, sin cambios, y nunca frenan.
  Lo único que frena es la superposición.
- Los vencimientos que caen adentro (vacaciones, franco, franquicia, días por restituir) no se corren.

### Al corregir

- La ventana se vuelve a mirar siempre, en el alta y en cada corrección, con la fecha probable y el «Desde» que llegan.
  La cuenta no depende de hoy ni de los feriados, así que no hace falta la excepción de los días restituidos, cuyo plazo sí se puede mover por un feriado nuevo.
- Mientras no empezó (el inicio guardado es posterior a hoy), se corrige libremente: la fecha probable, el inicio dentro de la ventana, la nota, «Mostrar» y la persona a cargo.
  El «Hasta» sigue al inicio.
  Así se resuelve un parto anterior a lo previsto: se corrige la fecha probable y el inicio, que puede ser un día que ya pasó.
- Una vez empezada (el inicio guardado es hoy o anterior), el inicio no se mueve, para todas: la creada, la unida, la que quedó sin pasar y la de quien no pasa a Configuración (lectora y colaboradora).
  Un «Desde» distinto del guardado es `maternidadEmpezada` en `desde`.
  La nota, «Mostrar» y la persona a cargo se cambian igual.
- La fecha probable también se corrige en una empezada, mientras su ventana contenga el inicio guardado.
  Si no lo contiene, el error es el de la ventana, en `desde`: el texto es verdadero y queda así.
- «Ya empezó» se mira antes que el rango y la ventana, así una empezada dice lo mismo con cualquier «Desde» nuevo.
- Con el inicio guardado igual a hoy ya es «empezada»; con el inicio mañana, todavía se corrige libre.
- La creada cuya licencia de Configuración ya empezó aunque en Mi espacio todavía no: `pasoDeLaCorreccion` responde `maternidadEmpezada` en `desde`, no `soloHasta`, que diría algo que no se puede hacer (`YA_EMPEZO_POR_TIPO`, como `restituidosEmpezados`).
  Ese caso aparece cuando una copia anterior no pasó.
  Una fila que administración tocó (`creada_cambiada`) responde `nada` antes de llegar a `YA_EMPEZO_POR_TIPO`.
- Una maternidad que se carga cuando ya empezó (inicio anterior a hoy, dentro de la ventana) se guarda, pasa a Configuración como una licencia en curso y su inicio queda fijo desde ese momento.
- Terminada en Configuración, `fechasFijas`, como en toda licencia.
- Borrarla: como toda licencia; una creada que empezó antes de hoy no se borra (409, `yaEmpezo`; la que empieza hoy todavía se anula), así que un inicio mal cargado que empezó antes de hoy no tiene arreglo desde la página.

### El tipo es fijo

- Una maternidad no cambia de tipo y ninguna otra licencia pasa a serlo: `validadorDe` responde `maternidadFija` en `tipo` en los dos sentidos (`TIPOS_FIJOS`, como `restituidosFijo`); manda el tipo guardado: unos días restituidos que pasarían a maternidad dan `restituidosFijo`.
- Motivo: su «Hasta», su fecha probable y su nota no significan nada en otro tipo, y otro tipo no tiene de dónde sacarlos.
  Para cambiar de tipo se borra y se carga de nuevo.

### Las listas

- `TIPOS_LICENCIA` y el enum de `mi_espacio_licencias.tipo`: `'maternidad'`, al final.
- `NOMBRES_TIPO`: «Maternidad».
- `TIPOS_DE_DIA_ENTERO` y `TIPOS_CON_PERSONA_A_CARGO` la llevan.
- `TIPOS_EXTRAORDINARIOS` (nueva): `['medica_extraordinaria', 'maternidad']`.
- No la llevan: `TOPES`, `TIPOS_CON_TOPE`, `TIPOS_CON_SALDO`, `TIPOS_CON_RESTITUIBLES` (un asueto adentro no restituye nada), `TIPOS_CON_FOTO`, `TIPOS_DE_UN_DIA`, `TIPOS_POR_HORAS`.
  `ORDEN_DE_LOS_FILTROS` se arma de `TIPOS_LICENCIA`: por eso el filtro «Maternidad» sale al final, después de «Usos autorizados».
- Una fila con `fecha_parto` NULL (cargada por SQL, o de una copia restaurada) no rompe la lista, el Resumen ni la agenda; su nota da el 500 de mensaje fijo y al corregirla el campo abre vacío.

## Los textos

Los que dependen de una fecha son funciones de `services/miEspacioReglas.js`; los fijos van en `MENSAJES_MI_ESPACIO`.
Las fechas van con `fechaCorta` y, en la ayuda y en el cálculo, con el día de la semana (`diaYFecha`).

- Opción de «Cargar licencia»: «Maternidad» y «180 días corridos» (`textoDeLosDiasCorridos`).
- Enlace: «Otras licencias: médica extraordinaria y maternidad» (`otras_licencias_texto`).
- Campo: «Fecha probable de parto» y «La del certificado médico.».
- Ayuda de «Desde» (`textoDeLaVentanaDeMaternidad`): «Podés empezar del lunes 01/03/2027 al jueves 15/04/2027: desde 45 días antes de la fecha probable de parto hasta ese día.».
- Ayuda del «Hasta» (`TEXTO_DEL_HASTA_DE_MATERNIDAD`): «Mi espacio pone el «Hasta»: son 180 días corridos.».
- Cálculo (`texto_dias`): «180 días corridos: del lunes 01/03/2027 al viernes 27/08/2027» (la página le pone el punto).
- Errores:
  `fecha`, en `fecha_parto`, «Elegí una fecha válida.»;
  `textoRango`, en `fecha_parto`;
  `textoMaternidadAntes`, en `desde`, «La licencia por maternidad puede empezar desde el 01/03/2027: 45 días antes de la fecha probable de parto.»;
  `textoMaternidadDespues`, en `desde`, «La licencia por maternidad puede empezar hasta el 15/04/2027: la fecha probable de parto.»;
  `maternidadFija`, en `tipo`, «La licencia por maternidad no cambia de tipo.»;
  `maternidadEmpezada`, en `desde`, «Ya empezó: la licencia por maternidad no se puede mover.».
- Fila de la lista: «Maternidad», «01/03 al 27/08/2027» y «180 días corridos».
  La fila no escribe la fecha probable (`de_licencias_texto` va vacío): se ve al corregirla y en la nota.
- Pie de la lista (`NOTA_DE_LA_MATERNIDAD`, un texto de la página, no de `MENSAJES_MI_ESPACIO`): con una maternidad en el año (no solo en el filtro), `notaDeLasLicencias` suma «La licencia por maternidad, en días corridos.» a «Los días se cuentan hábiles: sin sábados, domingos ni feriados.»; sin ninguna, queda como está.
- Barra de la agenda propia: «Maternidad».
  Frase del mes (`FRASE_DE_LA_LICENCIA`): «tu licencia por maternidad».
- Lo que no cambia: `AVISO_DEL_PASO`, `efectoEnNotas` y los textos de lo que ve la administración y los compañeros.
- Lenguaje neutro: ninguno habla de llegar tarde ni de lo que no se hizo.

## La API

No hay rutas nuevas.
Todas llevan `authMiddleware` y trabajan sobre `req.user.userId`.

- `fecha_parto` viaja en el cuerpo de `POST /mi-espacio/licencias/calculo`, `POST /mi-espacio/licencias` y `PUT /mi-espacio/licencias/:id`, como texto `'AAAA-MM-DD'`.
  Nunca en una URL ni en una query, ni en un log ni en un email: un `GET` la dejaría en los registros de acceso, y una ruta aparte sería otro lugar que proteger y otra copia de la regla.
- El cuerpo de una maternidad es `{ tipo: 'maternidad', fecha_parto, desde, mostrar, nota }`, sin `hasta`; la firmante titular suma `autorizado_id`; el cálculo de una corrección suma `id`.
  Lo que no es un texto con esa forma (un número, una lista, un objeto, `null`, un día que no existe) es `fecha` en `fecha_parto`.
- El cálculo suma `ayuda_desde` a `data` solo con `tipo: 'maternidad'`: las respuestas de los demás tipos no cambian.
  - `ayuda_desde` es el texto de la ventana (`ayudaDesdeDeMaternidad`) si la fecha probable sirve, y `''` si no.
    Va también cuando hay un error en otro campo: la ventana se sigue viendo al lado del error de «Desde».
  - Solo con la fecha probable («Desde» ausente, `null` o `''`; `sinDesdeDeMaternidad`) la respuesta es `{ error: null, vista: null, paso: null, ayuda_desde }`: la persona todavía no escribió el inicio.
    Es una regla del cálculo y solo de él: el `POST` y el `PUT` sin «Desde» responden 400, `fecha` en `desde`.
  - El controlador solo calla el error de `desde`: sin «Desde» y sin arranque, o sin «Desde» al corregir otra licencia, el error sigue saliendo.
  - Con la fecha probable y el inicio, `vista` es `{ dias_habiles, texto_dias, texto_reparto: '', queda_texto: '', antes_del_arranque: false, texto_antes_del_arranque: '', avisos, hasta }` (`vistaDeMaternidad`).
    `hasta` es el que puso Mi espacio, como en `vistaDeRestituidos`; `dias_habiles` es la cuenta de siempre y la página no la usa en este tipo.
    Con la firmante titular, `paso.firmante.puede_autorizar` es `true`.
  - Con un error de la validación: `error` con su `campo`, `vista: null` y `paso: null`.
  - Siempre 200: un error va dentro de `data`.
- `POST`: 201, con `fecha_parto` y el «Hasta» del servidor.
  `PUT`: 200, con los `avisos` del paso; `fecha_parto` se vuelve a escribir.
  Los errores, 400 con `campo` en `tipo`, `fecha_parto`, `desde`, `nota` o `autorizado_id`.
- Lecturas de su dueña:
  `GET /mi-espacio/licencias` suma `fecha_parto` solo en la fila de una maternidad, para que el formulario la corrija;
  `GET /mi-espacio/licencias/:id/nota` y `…/word`, la nota;
  `GET /mi-espacio/resumen`, en `tipos`, la opción `{ tipo: 'maternidad', nombre, queda_texto, ayuda_hasta, extraordinaria: true }`, la de la médica extraordinaria con `extraordinaria: true` y `otras_licencias_texto` (nunca una fecha probable);
  `GET /mi-espacio/eventos`, en `licencias`, la barra y la frase del mes, sin la fecha probable.

## La página

`public/mi-espacio.html` y `public/js/mi-espacio.js`.
Los textos y las fechas son los del servidor: la página no resta los 45 días ni suma los 180 (Ruling 19); los nombres de las opciones y cuáles son las extraordinarias los manda el servidor (`tipos`), y el único texto propio de la página que nombra la maternidad, fuera de las copias atadas por paridad, es el pie de la lista (`NOTA_DE_LA_MATERNIDAD`).

- El campo: con «Maternidad» elegida aparece «Fecha probable de parto» (`#ml-parto`, `<input type="date">`, en `#ml-grupo-parto`), con su ayuda `#ml-parto-ayuda` y su error `#ml-parto-error`.
  `FORMULARIOS.licencia.campos` suma `fecha_parto: 'ml-parto'`.
  Con otro tipo el campo no se ve y `fecha_parto` no viaja.
  Sin `maxlength`, `min` ni `max`: las fechas las controla el servidor.
- Antes de pedir, `erroresDeLicencia` solo mira que la fecha probable y «Desde» sean fechas.
- La ventana: con la fecha probable, 300 ms después del último cambio la página pide el cálculo aunque «Desde» esté vacío (`sePideElCalculo`; es la única excepción a «sin las fechas no hay nada que pedir») y escribe `ayuda_desde` en `#ml-fechas-ayuda`.
  `#ml-desde` ya la lleva en su `aria-describedby`: el lector de pantalla la lee al llegar, sin un anuncio en `#me-anuncio`.
- El «Hasta» es de solo lectura (clase `me-auto`, descripto por `#ml-hasta-ayuda`) y lo escribe `vista.hasta`.
  Lo ponen `pintarLasAyudasDeLasFechas` y `ayudasDelTipo`, con `hastaDeMiEspacio(tipo)` (los días restituidos y la maternidad).
  Su ayuda llega en `ayuda_hasta` de la opción de `tipos`; al corregir, `opcionesDeLicencia` arma una opción propia sin ella, así que `ayudaDelHastaDe` la busca en `pagina.resumen.tipos`.
- «Hasta» se vacía al cambiar la fecha probable o «Desde», y al salir de «Maternidad»: nunca muestra uno que no es del «Desde» de la pantalla.
- Decisiones de la ventana, que alguien podría «arreglar» de buena fe:
  - Si el cálculo falla, se va también la ventana: el pedido que falló puede ser de otra fecha probable.
  - Mientras viaja el cálculo de una fecha probable nueva, la ventana anterior sigue a la vista (el «Hasta» se vacía, la ventana no), para que no parpadee.
  - Una respuesta vieja del cálculo (el formulario cambió o se cerró) no escribe la ventana ni el «Hasta».
  - La ayuda de «Desde» sobrevive a un error de «Desde» y a un repintado de los campos.
- Un inicio fuera de la ventana: el error del servidor debajo de «Desde», sin llevarse el foco, y la ventana sigue a la vista.
- Al corregir una que ya empezó en Configuración, `ayudaDeLasFechasDe` dice `maternidadEmpezada`, que gana sobre la ventana.
- «Mostrar a mis compañeros» y «Autorizo a presentar las Notas Digitales a:» aparecen con las reglas de siempre (administración y día entero; la firmante titular con el paso).

### El enlace de las extraordinarias

- En una carga nueva, la grilla muestra las comunes y, debajo, un `<button type="button" class="sg-link me-otras" id="ml-otras">` dentro del `fieldset` de «Tipo», con el `otras_licencias_texto` del Resumen.
  `tiposDe` devuelve primero las comunes, en el orden de `TIPOS_POR_MODALIDAD`, y al final las extraordinarias.
- Quién es extraordinaria lo marca el servidor, opción por opción (`extraordinaria: true`), y no una lista de la página.
  Motivo: qué tipos se ofrecen, en qué orden y con qué nombre ya lo arma `tiposDe`; una lista en la página sería una copia de una regla, con su test de paridad, y habría que acordarse de ella al sumar otra extraordinaria.
  No es `resumen.extraordinaria`, el texto de la médica extraordinaria en «El resto»: la clave nueva va dentro de cada opción.
- `opcionesDeEntrada` decide qué se ve de entrada; al tocar el enlace, `mostrarLasOtras` suma las extraordinarias al final de la misma grilla, en el mismo grupo de radios, y el foco pasa a la primera que apareció, sin elegirla.
  Las opciones que ya estaban no se vuelven a dibujar: lo elegido queda elegido.
  Sin `aria-expanded`: el botón desaparece y no queda nada que describir.
- No se vuelve a cerrar; al abrir de nuevo «Cargar licencia», vuelve a estar el enlace.
- Al corregir no hay enlace y la grilla abre con todo lo que puede ofrecer.
  Una maternidad que se corrige muestra solo su opción (su tipo es fijo), y a las demás licencias no se les ofrece «Maternidad» (ninguna pasa a serlo): así el enlace nunca promete una opción que no va a aparecer.
- Una pestaña con la página anterior no conoce la marca y muestra todas las opciones; si elige «Maternidad», el servidor responde 400 en `fecha_parto`, que esa página muestra arriba del modal.
- Copias en la página, atadas por paridad: `MENSAJES_FORMULARIOS.maternidadEmpezada` y `'maternidad'` en `TIPOS_CON_PERSONA_A_CARGO`.
  `esDeDiaEntero` no cambia, pero su test compara con una lista fija.

### La lista

- La insignia es violeta (`CLASE_DEL_TIPO.maternidad`), en la fila y en el segundo paso; el texto «Maternidad» es lo que la distingue, no el color.
- La fila dice «01/03 al 27/08/2027», «180 días corridos», «Próxima» y, si corresponde, lo de Configuración y los compañeros; con «Word» y «Editar».
  Una que cruza el 31/12 aparece en la lista de los dos años.
- El segundo paso: «Licencia cargada», la insignia, las fechas y «180 días corridos», «Así sale la nota» y «Descargar Word».
- El «Hasta» puede pasar del fin del rango de fechas de Mi espacio (el 31/12 del año siguiente al de hoy): solo el inicio tiene que estar adentro.
  Es la decisión 13 de la spec: una fecha probable a fin de año termina el año siguiente.

## La nota en Word

- Lleva nota, como los demás tipos (`TIPOS_CON_NOTA` la toma de `TIPOS_LICENCIA`).
- El cuerpo (`CUERPOS.maternidad`): «licencia por maternidad por ciento ochenta (180) días corridos, a partir del día lunes 1 de marzo de 2027, conforme al certificado médico que adjunto, con fecha probable de parto el día jueves 15 de abril de 2027.».
- «A partir del día» es el «Desde» de la licencia, aunque caiga un sábado, un domingo o un feriado, no el primer día hábil.
  La maternidad no entra en `TIPOS_DE_DIAS` ni da nunca `sinDiasHabiles`.
- El cuerpo recibe `licencia.fecha_parto` y el «Hasta» para contar los días corridos.
  Sin una fecha probable que sirva, es `null` y la ruta da el 500 de mensaje fijo: por la API no puede pasar.
- El archivo: «Nota de licencia - Maternidad - 2027-03-01.docx» (`NOMBRES_DEL_ARCHIVO`).
- El párrafo «se encargará» sale solo si la licencia de Configuración enlazada tiene persona a cargo.
- La nota la baja solo su dueña y nunca se guarda.

## Quién ve qué

El tipo y la fecha probable son de su dueña.
Nada de esto necesitó código nuevo: se hereda, y `tests/mi-espacio-maternidad-privacidad.test.js` lo prueba camino por camino.

- La dueña ve todo: la lista, el cálculo, el segundo paso, la nota y el Word, la barra «Maternidad» de su agenda, «tu licencia por maternidad» en la frase del mes y «Maternidad» en cada día hábil de su planilla.
- Administración, con «Mostrar» marcada, ve «<nombre> no está» y «Vuelve el …» en «Hoy no están» y en su agenda.
  Configuración → Licencias, Usuarios y su historial, Correos → Estado y el dato de la quincena reciben las fechas, siempre, sin el tipo.
- Ninguna otra respuesta lleva el tipo ni la fecha probable: ni `GET /mi-espacio/ausentes`, ni `hoy_y_manana`, ni `ausentes` y `companeros_por_dia` de la agenda, ni `GET /mi-espacio/firmante`, ni `GET /api/resumen-publico`, que no lee licencias.
- Un id de otra persona en `PUT`, `DELETE`, `…/nota` o `…/word` da el mismo 404 que uno que no existe.
- Los emails: ninguna plantilla nombra un tipo de licencia fuera de vacaciones, francos, horas y días restituidos; mientras dura la licencia, el email de vencimiento y el aviso diario de la dueña no salen.
  Los cuatro emails de un evento le siguen llegando.
- El log de un error: `responder` deja en la consola solo la pila, nunca la consulta con sus valores.
- En `services/`, `controllers/` y `middleware/`, solo estos archivos nombran `fecha_parto` (la página también, en `public/js/mi-espacio.js`): `services/miEspacioDatos.js` (`COLUMNAS_LICENCIA_MIA` y `aLicencia`, la única lectura), `services/miEspacioReglas.js`, `services/miEspacioResumen.js`, `services/miEspacioNota.js` y `controllers/miEspacioController.js`.
  Ninguna otra consulta de `mi_espacio_licencias` la pide: ni la agenda, ni `ausenciasVisibles`, ni `ausentesEn`, ni el paso, ni la insignia de Configuración.
  Un test estático lo controla.
- Lectora y colaboradora: su licencia no pasa a Configuración ni se muestra a nadie, como toda licencia suya.

## La base

- `mi_espacio_licencias.tipo` lleva `'maternidad'` al final del enum (once valores) y la tabla suma `fecha_parto` date NULL, después de `mes_horas`.
  `migracion-mi-espacio-maternidad.sql` (aditiva y repetible, sin `USE`, sin `CHECK` y sin `UPDATE`) va antes del código: `estadosDe` nombra la columna, y sin ella todo Mi espacio da 500.
- `rollback-mi-espacio-maternidad.sql` pasa las maternidades a `medica_extraordinaria` (con `updated_at = updated_at`: es la fecha de las notas), vuelve el enum a diez valores y borra la columna.
  Motivo de pasarlas a esa: es de día entero y no tiene tope, así que siguen contando como ausencia, siguen en Configuración y no le comen ningún saldo a nadie; achicar el enum con filas del valor quitado las dejaría con el tipo vacío.
  Se pierde la fecha probable y la nota de esas filas pasa a decir «licencia médica extraordinaria por N días hábiles».
- Después de esta migración no se vuelve a correr `migracion-mi-espacio-restituciones.sql`, y `rollback-mi-espacio-restituciones.sql` va después de `rollback-mi-espacio-maternidad.sql` (`docs/temas/despliegue.md`).
- Detalle de la tabla en `docs/temas/base-de-datos.md`.

## Límites sabidos

- Administración ve el largo de la ausencia, de unos seis meses, con «Mostrar» o sin ella, en Configuración, Correos → Estado, el dato de la quincena y, si es la firmante titular, la DGMIT en las notas; en «Hoy no están», solo con «Mostrar» marcada.
  «Mostrar» controla solo «Hoy no están» y la agenda.
  No pasarla a Configuración dejaría a la persona como auditora disponible y con los emails llegando.
- Lectora y colaboradora no pasan a Configuración: les siguen llegando el aviso diario y el correo del dato de la quincena durante la licencia.
- Un parto más de 45 días antes de la fecha probable: el inicio no puede ser anterior a la ventana, así que, antes de que la licencia empiece, se corrige la fecha probable y el inicio.
- Empezada, no se mueve y no hay fecha real del parto ni recálculo: los 180 días corren desde el inicio guardado.
- La víspera de la firmante titular adelanta todos los avisos hasta el fin de la licencia, con o sin persona autorizada (`anticipoPorLicencia`): la nota de la víspera junta unos seis meses de vencimientos.
  Pasa hoy con cualquier licencia larga de la titular, y un cambio va en una entrega de Notas Digitales.
- Lo que vence adentro no se corre.
  El aviso de la carga sale solo si al cargarla ya no queda ningún día libre; si quedan, el Resumen pasa a decir «Perdés …» cuando la licencia empieza.
- El email de vencimiento no sale mientras dura la licencia: si cubre todo diciembre, el de la licencia ordinaria y el de la franquicia no salen ese año.
- La agenda y «Hoy no están» pintan los días hábiles de la licencia.
  La planilla de contrato acepta salidas en sábados, domingos y feriados de la licencia, porque solo mira días hábiles.
- Configuración → Feriados cuenta la maternidad entre las licencias que «se recalculan» al cargar un feriado, aunque a ella no le cambie nada.
- Dos licencias seguidas son dos licencias contiguas en Configuración: para la firmante titular, la víspera de la segunda no adelanta avisos.
- Un cálculo pedido el 31/12 y guardado el 01/01 usa el rango del día en que se guarda.
- Una pestaña con la página anterior ve «Maternidad» sin el campo y no la puede guardar.
- El nombre del archivo del Word dice «Maternidad» y queda en la carpeta de descargas de su dueña.
- Las copias de la base de producción traen el tipo y la fecha probable reales: qué se hace con esas columnas al copiar se decide fuera del repositorio.
- Fuera del sistema: paternidad, adopción, parto múltiple, el cambio de destino o de tarea, guardar el certificado o la fecha real del parto, y cargarla desde Configuración → Licencias.

## Archivos

- `services/miEspacioReglas.js`: las listas, `DIAS_DE_MATERNIDAD`, `DIAS_ANTES_DEL_PARTO`, `ventanaDeMaternidad`, `hastaDeMaternidad`, `validarMaternidad`, `validadorDe`, `vistaDeMaternidad`, `ayudaDesdeDeMaternidad`, `sinDesdeDeMaternidad`, `pasoDeLaCorreccion` y los textos.
- `services/miEspacioResumen.js`: `tiposDe`, `textoDeLasOtrasLicencias`, `resumenDe` (`otras_licencias_texto`), `textoDeLaCantidad` y la fila de la lista (`fecha_parto`).
- `services/miEspacioDatos.js`: `COLUMNAS_LICENCIA_MIA` y `aLicencia`.
- `controllers/miEspacioController.js`: el cálculo (`ayuda_desde`), el `INSERT` y el `UPDATE`.
- `services/miEspacioNota.js`: `CUERPOS.maternidad`, `NOMBRES_DEL_ARCHIVO`.
- `services/miEspacioEventosReglas.js`: `FRASE_DE_LA_LICENCIA`.
- `public/js/mi-espacio.js` y `public/mi-espacio.html`: el enlace, el campo, la ventana, el «Hasta» y la lista.
- `database/updates/migracion-mi-espacio-maternidad.sql`, `database/updates/rollback-mi-espacio-maternidad.sql` y `database/schema.sql`.

## Archivos de tests

`mi-espacio-reglas.test.js`, `mi-espacio-fecha-parto.test.js`, `mi-espacio-resumen.test.js`, `mi-espacio-nota.test.js`, `mi-espacio-nota-word.test.js`, `mi-espacio-eventos-reglas.test.js`, `mi-espacio-api.test.js`, `mi-espacio-maternidad-privacidad.test.js`, `mi-espacio-frontend.test.js`, `schema.test.js`, `permisos.test.js`, `feriados-api.test.js`, `paginas.test.js`

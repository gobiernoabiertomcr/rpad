# Mi espacio: la licencia por maternidad

Fecha: 18/12/2026. Decisiones del usuario del 18/12/2026, con la maqueta aprobada ese día. **Estado: aprobada por el usuario el 18/12/2026.**
Escrita sobre main `9c27150`.
Todos los ejemplos son inventados y lo dicen: Laura Gómez (planta permanente, administradora) y Sofía Paz (contrato, lectora), de `tests/fixtures/mi-espacio-casos.js`; Carla Inés Benítez, de `tests/mi-espacio-eventos-reglas.test.js`; fecha probable de parto 15/04/2027, inicio 01/03/2027 y fin 27/08/2027.
Suma un tipo a `2026-10-26-mi-espacio-licencias-y-horas-design.md` y sigue el molde de `2026-10-31-mi-espacio-dias-restituidos-design.md` (el «Hasta» lo pone el servidor y el tipo es fijo).

## 1. Qué es y por qué

El régimen de licencias tiene la licencia por maternidad y Mi espacio no tiene cómo cargarla.
La norma, tal como la pasó el usuario: hasta 180 días corridos totales, con goce íntegro de haberes; de esos, como máximo 45 días corridos antes de la fecha probable de parto; se acredita con el certificado del médico tratante, que indica la fecha presunta del parto.
El cambio de destino o de tarea a petición, que la norma también nombra, queda fuera del sistema.

Hoy, cargarla como «Médica extraordinaria» diría otra cosa en la nota en Word y contaría días hábiles.
Con esta entrega se carga en «Cargar licencia»: la persona escribe la fecha probable de parto, Mi espacio le dice desde cuándo puede empezar y, elegido el inicio, pone el «Hasta».

Es el primer tipo de Mi espacio que se mide en días corridos: todos los demás cuentan días hábiles.

## 2. Objetivos, no objetivos y antiobjetivos

**Objetivos.**
- Que la licencia por maternidad se cargue desde Mi espacio, en planta y en contrato, con la fecha probable de parto.
- Que la ventana del inicio (los 45 días) y el «Hasta» (los 180 días) los calcule el servidor, con una sola regla.
- Que la nota en Word salga con el texto del usuario.
- Que la privacidad del tipo y de la fecha probable quede probada por tests, camino por camino.
- Que «Cargar licencia» no se llene de opciones: las dos extraordinarias van detrás de un enlace.

**No objetivos.**
- Paternidad, adopción y parto múltiple.
- El cambio de destino o de tarea.
- Guardar el certificado, o la fecha real del parto.
- Cargarla desde Configuración → Licencias, que sigue sin tipos.
- Correr o suspender vencimientos (vacaciones, franco, franquicia, días restituidos).
- Un vínculo nuevo: «planta transitoria» no existe en el sistema.
- Cambiar la agenda, «Hoy no están», los emails, las Notas Digitales o el resumen público.

**Antiobjetivos.**
- **El principal: que el tipo o la fecha probable de parto se vean fuera del panel de su dueña.**
  Ni en Configuración, ni en «Hoy no están», ni en la agenda de otra persona, ni en un email, ni en el resumen público, ni en el log de un error, ni en una URL.
- Que el sistema pregunte, guarde o suponga el género de una persona.
- Que la página reste los 45 días o sume los 180: el servidor manda (Ruling 19).
- Que la licencia se pueda acortar o partir en dos cargas.
- Que la carga se frene por lo que hace perder: avisa y no frena.
- Que Mi espacio pase a ser un sistema de aprobaciones o de certificados.
- Que una migración o su vuelta atrás muevan `updated_at`, que es la fecha de las notas de licencia.
- Que un ejemplo, un test o un documento del repositorio lleve una persona o una fecha real.

## 3. Enfoques considerados

### 3.1 Cómo llega la ventana a la pantalla

**A. Por el cálculo de «Cargar licencia» (elegido).**
La fecha probable viaja en el cuerpo de `POST /mi-espacio/licencias/calculo`, y la respuesta trae el texto de la ventana y, con el inicio, el «Hasta».
Es el camino de los días restituidos: la ayuda de «Desde» y el «Hasta» los escribe el servidor y la página los imprime.
Costos: la página tiene que pedir el cálculo aunque «Desde» esté vacío (hoy no lo pide sin las fechas), y la respuesta suma una clave.
A favor: una sola ruta, que ya existe, ya numera sus pedidos, ya deja «Guardar» en espera y ya pasa por `responder`; una sola regla; la fecha va en el cuerpo, nunca en una URL.

**B. Una ruta aparte para la ventana** (como `GET /mi-espacio/horas-a-favor/topes?fecha=`). Descartado.
Costos: con un `GET`, la fecha probable de parto quedaría en la query, y por lo tanto en los registros de acceso del servidor; con un `POST` nuevo, es otra ruta que proteger, probar y documentar.
Además son dos pedidos que coordinar (el cálculo tendría que esperar a la ventana, como espera a los topes) y dos lugares que dicen la misma regla.

**C. Restar los 45 días en la página.** Descartado.
Costos: es una regla copiada en el navegador, contra «el servidor manda», con su test de paridad; aritmética de fechas en el navegador, que el proyecto evita; y el servidor tiene que validar igual, así que la regla quedaría en dos lugares.

### 3.2 Dónde vive la fecha probable

Una columna nueva, `mi_espacio_licencias.fecha_parto`, NULL en los demás tipos, como `mes_horas` y `horas_acumuladas`.
Hace falta guardarla: la nota en Word la nombra y una corrección la vuelve a usar.
No guardarla obligaría a escribirla en cada corrección y dejaría la nota sin su dato.

### 3.3 Cómo se ordenan los tipos de «Cargar licencia»

**A. Una opción que se abre.** Descartada por el usuario.
«Licencia extraordinaria» en la grilla y, al elegirla, un segundo grupo «¿Cuál?» con las dos.
Costos: un valor en el grupo de radios que no es un tipo, dos grupos, un anuncio en la región viva y un paso más también para quien corrige.

**B. Un enlace al pie (elegida por el usuario).**
La grilla muestra las comunes y, debajo, el enlace «Otras licencias: médica extraordinaria y maternidad», que las suma al final.
Un solo grupo de radios y un botón.

## 4. Las decisiones

### 4.1 Del usuario (18/12/2026)

1. **Una sola carga de exactamente 180 días corridos:** no se acorta ni se parte.
   Lo único que se elige es el inicio, que no puede ser antes de 45 días antes de la fecha probable de parto («es la opción A, pero ojo, que no se puede cortar»).
2. **El inicio** va de 45 días antes al mismo día de la fecha probable, inclusive.
3. **Parto fuera de la fecha probable:** nada automático; no se guarda la fecha real; se corrige la licencia.
4. **Vencimientos durante la licencia** (vacaciones, franco, franquicia): no se corre nada («es del tipo extraordinaria, solo se usa cuando estás embarazada»).
   Como hoy: avisos, sin frenar.
5. **Firmante titular:** deja persona a cargo, como en las vacaciones.
6. **Nota en Word,** con la fecha probable y el certificado: «licencia por maternidad por ciento ochenta (180) días corridos, a partir del día …, conforme al certificado médico que adjunto, con fecha probable de parto el día ….».
7. **Solo desde Mi espacio;** Configuración sigue sin tipos.
8. **Modalidades:** planta (permanente y política) y contrato; planta transitoria queda afuera, porque ese vínculo no existe.
9. **Solo maternidad:** paternidad, adopción y parto múltiple, afuera; el cambio de destino o de tarea, fuera del sistema.
10. **«Mostrar a mis compañeros»,** marcada, como las demás.
11. **Se ofrece a todas las personas,** sin género.
12. **Las dos extraordinarias** (médica extraordinaria y maternidad) no se ven de entrada en «Cargar licencia»: debajo de las opciones, el enlace «Otras licencias: médica extraordinaria y maternidad» las suma al final de la grilla (variante B de la maqueta).
    Al corregir una de las dos, la grilla abre con todas.
13. **El «Hasta» puede caer después del fin del rango de fechas** de Mi espacio (el 31/12 del año siguiente al de hoy): solo el inicio tiene que estar adentro.
    «Si una mujer tiene fecha probable el 20 de diciembre obviamente puede pasar al otro año.»
14. **La víspera de la firmante titular,** que adelanta todos los avisos hasta el fin de la licencia (con o sin persona autorizada), queda como hoy: es un límite sabido y esta entrega no toca las Notas Digitales.
15. **Una vez empezada, el inicio queda fijo para todas,** pasen o no a Configuración.
16. **No hay ninguna maternidad cargada de otra forma:** no hace falta mover datos.

### 4.2 De la sesión (para revisar)

Cada una está marcada «decisión de la sesión» donde se usa, y todas juntas al final.

- La fecha probable viaja por el cálculo; el servidor da la ventana y el «Hasta»; una sola regla, en `services/miEspacioReglas.js`; columna `fecha_parto`.
- Tipo fijo, como los días restituidos.
- Día entero, sin tope anual ni saldo; pide «Mis vacaciones y saldos» como toda carga.
- Se muestra «180 días corridos» en el cálculo, la lista y la nota; la nota dice el «Desde», no el primer día hábil.
- Nombre «Maternidad», frase del mes «tu licencia por maternidad», archivo «Maternidad».
- La vuelta atrás pasa las filas a `medica_extraordinaria`.
- Documento nuevo `docs/temas/mi-espacio-maternidad.md`.

## 5. La regla

Vive en `services/miEspacioReglas.js`, en un solo lugar, y la usan el cálculo, el alta y la corrección.
Dos constantes: `DIAS_DE_MATERNIDAD = 180` y `DIAS_ANTES_DEL_PARTO = 45`.
Las cuentas usan `sumarDias` y `diasEntre` de `services/notasDigitalesCalendario.js`: días corridos, sin feriados y sin `Date` local.

### 5.1 La ventana y el «Hasta»

- **La ventana del inicio:** del día `sumarDias(fecha_parto, -45)` al día `fecha_parto`, los dos incluidos.
  Del primer día posible a la víspera de la fecha probable hay 45 días.
  Con fecha probable 15/04/2027, el inicio va del lunes 01/03/2027 al jueves 15/04/2027 (ejemplo inventado).
- **El «Hasta»:** `sumarDias(desde, 179)`.
  Con los dos días incluidos son 180, la misma convención que Configuración (`diasEntre(desde, hasta) + 1`).
  Con inicio 01/03/2027, termina el viernes 27/08/2027 (ejemplo inventado).
- El «Hasta» lo pone siempre el servidor: el que llegue en el cuerpo no cuenta, como en los días restituidos.
- Sábados, domingos y feriados son días de la licencia: un feriado nuevo no le cambia nada.
- La regla misma impide partirla: dos cargas con la misma fecha probable se pisarían siempre, porque cualquier inicio de la ventana cubre la fecha probable y 134 días más.

### 5.2 La validación

Un validador propio, `validarMaternidad`, que `validadorDe` elige por el tipo, como elige `validarRestituidos`.
Antes, como en toda carga, `evaluarLaCarga` controla la modalidad y el arranque (`sinModalidad` y `sinArranque`, con `campo: null`).
Los controles, en este orden:

1. **El tipo.** «Maternidad» tiene que estar entre los de la modalidad (está en las dos); si no, `tipo` en `tipo`.
2. **La fecha probable,** en `fecha_parto`: un texto `'AAAA-MM-DD'` de un día que existe (`fecha`), del primer día de `rangoDeFechas(hoy)` a 45 días después del último (`textoRango` con esas dos fechas).
   Hasta 45 días después del fin del rango, la ventana todavía tiene un inicio adentro.
   El control es una decisión de la sesión: sin él, una fecha de otro siglo daría una ventana sin sentido.
3. **El «Desde»,** en `desde`: una fecha (`fecha`), dentro del rango (`textoRango`) y dentro de la ventana.
   Antes de la ventana, `textoMaternidadAntes`; después, `textoMaternidadDespues`.
4. **El «Hasta»,** que lo pone Mi espacio.
   Puede caer después del fin del rango (decisión 13): no se controla contra el rango.
5. **La nota:** recortada, de hasta 200 caracteres contados con `Array.from` (`nota`).
6. **La superposición:** no comparte ningún día con otra licencia cargada (`textoSuperpuesta`, en `desde`, con la primera fecha en común).

No lleva horas (`horas: null`) ni tope, y no se cuenta en ningún saldo.
`mostrar` es 1 salvo con `false`, `0` o `'0'`, como siempre; al lector y al colaborador se les guarda 0 (`mostrarDe`).
`datos` es `{ tipo: 'maternidad', desde, hasta, horas: null, mostrar, nota, fecha_parto }`.
`fecha_parto` va en `datos` solo en una maternidad: los demás tipos no traen la clave y el controlador guarda NULL, como con `mes_horas`.
Una `fecha_parto` que llegue con otro tipo no se lee.

Después, como en toda carga, `problemaDeLaCarga` compara lo cargado sin ella y con ella.
Una maternidad no tiene tope ni saldo: no agrega ningún faltante.

### 5.3 Al corregir

- **La ventana se vuelve a mirar siempre,** en el alta y en cada corrección, con la fecha probable y el «Desde» que llegan (decisión de la sesión).
  La cuenta no depende de hoy ni de los feriados: una corrección que no cambia ninguna de las dos fechas da lo mismo que cuando se guardó.
  Por eso no hace falta la excepción de los días restituidos, cuyo plazo sí se puede mover por un feriado nuevo.
- El rango de `rangoDeFechas` sí depende de hoy y se controla siempre, como en `validarLicencia`.
- **Mientras no empezó** (el inicio guardado es posterior a hoy), se corrige libremente: la fecha probable, el inicio (dentro de la ventana), la nota, «Mostrar» y la persona a cargo.
  El «Hasta» sigue al inicio.
  Así se resuelve un parto anterior a lo previsto (decisión 3): se corrige el inicio, que puede ser un día que ya pasó.
- **Una vez empezada** (el inicio guardado es hoy o anterior), el inicio no se mueve, en todos los casos (decisión 15): la creada, la unida, la que quedó sin pasar y la de quien no pasa a Configuración (lector y colaborador).
  Lo controla `validarMaternidad`, con la fila guardada (`editadaId`): un «Desde» distinto del guardado es `maternidadEmpezada` en `desde`.
  Como el «Hasta» lo pone Mi espacio, no queda ninguna fecha para cambiar.
  La nota, «Mostrar» y la persona a cargo se cambian igual; la fecha probable también, mientras su ventana contenga el inicio guardado.
- **La creada cuya licencia de Configuración ya empezó** aunque en Mi espacio todavía no (administración le corrió el inicio): `pasoDeLaCorreccion` responde `maternidadEmpezada` en `desde`, en lugar de `soloHasta`, que diría algo que no se puede hacer.
  Es el mismo caso que `restituidosEmpezados`.
- **Terminada en Configuración,** `fechasFijas`, como hoy.
- **Borrarla:** como toda licencia; una creada que ya empezó no se borra (409, `yaEmpezo`).

### 5.4 El tipo es fijo

Una maternidad no cambia de tipo y ninguna otra licencia pasa a serlo (decisión de la sesión).
`validadorDe` responde `maternidadFija` en `tipo` en los dos sentidos, como `restituidosFijo`.
Motivo: su «Hasta», su fecha probable y su nota no significan nada en otro tipo, y otro tipo no tiene de dónde sacarlos.
Para cambiar de tipo se borra y se carga de nuevo.

### 5.5 Las listas

| Lista | Qué cambia |
|---|---|
| `TIPOS_LICENCIA` y el enum | `'maternidad'`, al final |
| `TIPOS_POR_MODALIDAD` | en `planta` y en `contrato`, justo después de `'medica_extraordinaria'` |
| `NOMBRES_TIPO` | `maternidad: 'Maternidad'` |
| `TIPOS_DE_DIA_ENTERO` | la suma |
| `TIPOS_CON_PERSONA_A_CARGO` | la suma (y su copia en `public/js/mi-espacio.js`) |
| `TIPOS_EXTRAORDINARIOS` (nueva) | `['medica_extraordinaria', 'maternidad']` |
| `TOPES`, `TIPOS_CON_TOPE`, `TIPOS_CON_SALDO` | no la llevan |
| `TIPOS_CON_RESTITUIBLES` y `TIPOS_CON_FOTO` | no la llevan: un asueto adentro no restituye nada |
| `TIPOS_DE_UN_DIA` y `TIPOS_POR_HORAS` | no la llevan |

- **Día entero:** pasa a Configuración (solo las fechas), sale en «Hoy no están», no cuenta como auditora disponible y no le llegan los emails del sistema mientras dura.
  Sin esto seguiría recibiendo recordatorios durante seis meses.
- **Persona a cargo:** la firmante titular elige a quién autoriza, como en las vacaciones (decisión 5).
  `autorizadoDelPedido`, `pasoPrevistoDe` (`puede_autorizar`) y la página lo toman de `dejaPersonaACargo`.
  El mensaje `autorizadoSoloVacaciones` no cambia de texto.
- **Sin tope ni saldo:** el Resumen no suma ninguna línea, ningún tanque y nada en «Vence pronto» (decisión de la sesión).

### 5.6 Los días, en corridos

- El cálculo: «180 días corridos: del lunes 01/03/2027 al viernes 27/08/2027» en `texto_dias`, en lugar de «N días hábiles de M corridos».
- La lista y el segundo paso: «180 días corridos» en `cantidad_texto`.
- La nota: «por ciento ochenta (180) días corridos».
- El número es el de la fila (`diasEntre(desde, hasta) + 1`), que la API hace siempre 180: lo que se muestra es lo guardado.
- Lo que no cambia: la agenda y «Hoy no están» pintan sus días hábiles, como toda licencia (sección 10).

### 5.7 Lo que la carga hace perder: avisa y no frena

Una maternidad ocupa sus días para todas las cuentas, como cualquier licencia.
El cálculo la pasa por `avisosDeLaCarga`, sin cambios: los días de vacaciones que hace perder, el franco o las horas a favor que se quedan sin días libres y las horas de franquicia.
Ejemplo inventado, con los saldos de la maqueta: «Con esta licencia perdés 4 de la 2025 (vencen el 31/12/2027).».
Ninguno frena el guardado (decisión 4 y «el sistema no frena licencias»).
Lo único que frena, como siempre, es la superposición: lo que ya está cargado dentro de esos 180 días se corrige o se borra antes.

## 6. Los textos

Los que dependen de una fecha son funciones de `services/miEspacioReglas.js`; los fijos van en `MENSAJES_MI_ESPACIO`.
Los ejemplos, con fecha probable 15/04/2027 e inicio 01/03/2027 (inventados).

| Qué | Dónde | Texto |
|---|---|---|
| Opción de «Cargar licencia» | `nombre` y `queda_texto` | «Maternidad» y «180 días corridos» |
| Enlace al pie de las opciones | `otras_licencias_texto` | «Otras licencias: médica extraordinaria y maternidad» |
| Rótulo del campo | HTML | «Fecha probable de parto» |
| Ayuda del campo | HTML | «La del certificado médico.» |
| Ayuda de «Desde», con la fecha probable | `textoDeLaVentanaDeMaternidad` | «Podés empezar del lunes 01/03/2027 al jueves 15/04/2027: desde 45 días antes de la fecha probable de parto hasta ese día.» |
| Ayuda del «Hasta» | `TEXTO_DEL_HASTA_DE_MATERNIDAD` | «Mi espacio pone el «Hasta»: son 180 días corridos.» |
| El cálculo | `texto_dias` | «180 días corridos: del lunes 01/03/2027 al viernes 27/08/2027» (la página le pone el punto) |
| Error: fecha probable que no es una fecha | `fecha`, en `fecha_parto` | «Elegí una fecha válida.» |
| Error: fecha probable fuera del rango | `textoRango`, en `fecha_parto` | «La fecha tiene que ser del 01/01/2024 al 14/02/2028.» (con hoy 18/12/2026) |
| Error: inicio antes de la ventana | `textoMaternidadAntes`, en `desde` | «La licencia por maternidad puede empezar desde el 01/03/2027: 45 días antes de la fecha probable de parto.» |
| Error: inicio después de la ventana | `textoMaternidadDespues`, en `desde` | «La licencia por maternidad puede empezar hasta el 15/04/2027: la fecha probable de parto.» |
| Error: cambiar el tipo | `maternidadFija`, en `tipo` | «La licencia por maternidad no cambia de tipo.» |
| Error: mover una que ya empezó | `maternidadEmpezada`, en `desde` | «Ya empezó: la licencia por maternidad no se puede mover.» |
| Fila de la lista | `tipo_nombre`, `fechas_texto`, `cantidad_texto` | «Maternidad», «01/03 al 27/08/2027», «180 días corridos» |
| Filtro de la lista | `NOMBRES_DE_LOS_FILTROS` | «Maternidad» |
| Pie de la lista, con una maternidad | página | «Los días se cuentan hábiles: sin sábados, domingos ni feriados. La licencia por maternidad, en días corridos.» |
| Barra de la agenda propia | `NOMBRES_TIPO` | «Maternidad» |
| Frase del mes | `FRASE_DE_LA_LICENCIA` | «tu licencia por maternidad» («tu licencia por maternidad del 1 al 31») |
| Archivo del Word | `NOMBRES_DEL_ARCHIVO` | «Nota de licencia - Maternidad - 2027-03-01.docx» |

- Los cuatro primeros errores de fechas y la ayuda de la ventana son los de la maqueta aprobada.
  «…puede empezar hasta el…» lo inventó la maqueta: la regla no lo dijo con esas palabras y queda para confirmar.
- `maternidadFija` y `maternidadEmpezada` no estaban en la maqueta: los redacta esta spec (decisión de la sesión).
- Las fechas van con `fechaCorta` (`dd/mm/aaaa`) y, en la ayuda y en el cálculo, con el día de la semana (`diaYFecha`).
- Lenguaje neutro, como pide `CLAUDE.md`: ninguno habla de llegar tarde ni de lo que no se hizo.

Lo que no cambia de texto: `AVISO_DEL_PASO` («… El tipo no pasa.»), `efectoEnNotas`, «Ven «Laura no está», sin el tipo de licencia.», «Tus compañeros ven «Laura no está».», «También en Configuración → Licencias.», «Está en la lista de 2027.» y la aclaración de la nota.

## 7. La API

No hay rutas nuevas.
Todas las de abajo llevan `authMiddleware` y trabajan sobre `req.user.userId`.

### 7.1 Cómo viaja `fecha_parto`

- **En el cuerpo** de `POST /mi-espacio/licencias/calculo`, `POST /mi-espacio/licencias` y `PUT /mi-espacio/licencias/:id`: `fecha_parto`, un texto `'AAAA-MM-DD'`.
  Nunca en una URL ni en una query.
- El cuerpo de una maternidad es `{ tipo: 'maternidad', fecha_parto, desde, mostrar, nota }`, sin `hasta`; la firmante titular suma `autorizado_id`; el cálculo de una corrección suma `id`.
- Lo que no es un texto con esa forma (un número, una lista, un objeto, `null`, un día que no existe) es `fecha` en `fecha_parto`.

### 7.2 La respuesta del cálculo

`data` es `{ error, vista, paso }`, como hoy, y en una maternidad suma `ayuda_desde`.
La clave va solo con `tipo: 'maternidad'`: las respuestas de los demás tipos no cambian.

- `ayuda_desde`: el texto de la ventana (`textoDeLaVentanaDeMaternidad`) si la fecha probable sirve (el control 2 de 5.2); si no, `''`.
  Va también cuando hay un error en otro campo: la ventana se sigue viendo al lado del error de «Desde».
- **Solo con la fecha probable** («Desde» ausente, `null` o `''`): `{ error: null, vista: null, paso: null, ayuda_desde }`.
  La persona todavía no escribió el inicio: no es un error.
  Es una regla del cálculo y solo de él: el `POST` y el `PUT` sin «Desde» responden 400, `fecha` en `desde`.
- **Con la fecha probable y el inicio,** y todo en orden: `vista` es `{ dias_habiles, texto_dias, texto_reparto: '', queda_texto: '', antes_del_arranque: false, texto_antes_del_arranque: '', avisos, hasta }` (`vistaDeMaternidad`).
  `hasta` es el «Hasta» que puso Mi espacio (`'2027-08-27'`), como en `vistaDeRestituidos`.
  `dias_habiles` es la cuenta de siempre, que la página no usa en este tipo.
  `paso` es el de siempre; con la firmante titular, `paso.firmante.puede_autorizar` es `true`.
- **Con un error de la validación** (la ventana, el rango, la superposición): `error` con su `campo`, `vista: null` y `paso: null`, como hoy.
- Siempre 200: un error va dentro de `data`.

### 7.3 El alta y la corrección

- `POST`: 201 `{ success, data: { id }, message: 'Licencia cargada.' }`; la fila se guarda con `fecha_parto` y con el «Hasta» del servidor.
- `PUT`: 200, con los `avisos` del paso; `fecha_parto` se vuelve a escribir.
- Los errores, 400 con `{ success: false, error, campo }`; `campo` es `tipo`, `fecha_parto`, `desde`, `nota` o `autorizado_id`.
- En cualquier otro tipo, `fecha_parto` queda en NULL (también en el `UPDATE`: el controlador escribe `datos.fecha_parto ?? null`).

### 7.4 Las lecturas de su dueña

- `GET /mi-espacio/licencias`: la fila de una maternidad suma `fecha_parto` (`'2027-04-15'`), para que el formulario la corrija; las demás filas no llevan la clave, como `horas_acumuladas`.
  `de_licencias_texto` va vacío: la fecha probable no se escribe en la fila (decisión de la sesión, como la maqueta); se ve al corregirla y en la nota.
- `GET /mi-espacio/licencias/:id/nota`: la misma fila, y la hoja de la nota, que dice la fecha probable.
- `GET /mi-espacio/licencias/:id/word`: el Word.
- `GET /mi-espacio/resumen`: en `tipos`, la opción `{ tipo: 'maternidad', nombre: 'Maternidad', queda_texto: '180 días corridos', ayuda_hasta, extraordinaria: true }`; la de la médica extraordinaria suma `extraordinaria: true`; y `otras_licencias_texto` (sección 8.3).
  El Resumen nunca trae una fecha probable.
- `GET /mi-espacio/eventos`: en `licencias`, la barra con el texto «Maternidad», y la frase del mes; sin la fecha probable.

### 7.5 Las rutas que nunca la devuelven

Ni el tipo ni la fecha probable salen de ninguna respuesta a otra persona.

- Un id de otra persona en `PUT`, `DELETE`, `…/nota` o `…/word`: el mismo 404 que uno que no existe.
- `GET /mi-espacio/ausentes`, `hoy_y_manana` del Resumen y `ausentes` y `companeros_por_dia` de la agenda: nombre, fechas, vuelta y sus textos.
- `GET /mi-espacio/firmante`, `GET /usuarios/licencias`, `GET /usuarios`, `GET /usuarios/:id` y su historial: fechas.
- Correos → Estado y la pestaña Envío y votación del dato de la quincena: fechas.
- `GET /api/resumen-publico`: no lee licencias.
- La columna `fecha_parto` la nombra una sola consulta de lectura, `COLUMNAS_LICENCIA_MIA` (`estadosDe` y `licenciaDe`), y las dos escrituras del controlador.
  Ninguna otra consulta de `mi_espacio_licencias` la pide: ni la agenda, ni `ausenciasVisibles`, ni `ausentesEn`, ni el paso, ni la insignia de Configuración.

## 8. La página

`public/mi-espacio.html` y `public/js/mi-espacio.js`.
Los textos y las fechas son los del servidor; la página no resta ni suma días.

### 8.1 El campo

- Con «Maternidad» elegida aparece «Fecha probable de parto» (`#ml-parto`, un `<input type="date">`), entre los tipos y la fila de «Desde» y «Hasta», a media columna (entera en pantallas angostas).
  Su ayuda fija, «La del certificado médico.» (`#ml-parto-ayuda`), y su error (`#ml-parto-error`), los dos en su `aria-describedby`.
- `FORMULARIOS.licencia.campos` suma `fecha_parto: 'ml-parto'`: el error del servidor va debajo del campo.
- Con otro tipo el campo no se ve y `fecha_parto` no viaja.
- Sin `maxlength`, sin `min` ni `max`: las fechas las controla el servidor.

### 8.2 La ventana y el «Hasta»

- **Recién elegida** (sin fecha probable): el campo vacío, «Desde» vacío, el «Hasta» de solo lectura con «Mi espacio pone el «Hasta»: son 180 días corridos.».
  No se pide nada.
- **Con la fecha probable:** 300 ms después del último cambio, la página pide el cálculo aunque «Desde» esté vacío, y escribe `ayuda_desde` en `#ml-fechas-ayuda`.
  Es la única excepción a «sin las fechas no hay nada que pedir»: en una maternidad alcanza con el tipo y la fecha probable.
  `#ml-desde` ya lleva `#ml-fechas-ayuda` en su `aria-describedby`: el lector de pantalla lee la ventana al llegar a «Desde», sin un anuncio en `#me-anuncio`.
- **Con el inicio:** el cálculo trae `vista.hasta`, que la página escribe en «Hasta»; debajo, el recuadro del cálculo con `texto_dias` en negrita y cada aviso en ámbar.
  Sin vista, o si el cálculo no llegó, «Hasta» queda vacío: nunca muestra uno que no es del «Desde» de la pantalla.
- Al cambiar la fecha probable o «Desde», «Hasta» se vacía hasta que llega el cálculo; al salir de «Maternidad», también.
- **El «Hasta»** es de solo lectura, con la clase `me-auto` y descripto por `#ml-hasta-ayuda`, como en los días restituidos.
  Su ayuda llega en la opción de `tipos` (`ayuda_hasta`); al corregir, `opcionesDeLicencia` arma una opción propia sin ella, así que la página la busca en `pagina.resumen.tipos`.
- **Un inicio fuera de la ventana:** el error del servidor debajo de «Desde», sin llevarse el foco, y la ventana sigue a la vista.
- **Lo que controla la página antes de pedir** (`erroresDeLicencia`): que la fecha probable y «Desde» sean fechas, con `MENSAJES_FORMULARIOS.fecha`; no mira «Hasta».
  Con «Desde» vacío pide el cálculo igual; al tocar «Guardar», lo marca.
- **Al corregir una que ya empezó en Configuración** (`solo_hasta` de la fila): `ayudaDeLasFechasDe` dice `maternidadEmpezada`, que gana sobre la ventana.
- «Mostrar a mis compañeros que no estoy» y «Autorizo a presentar las Notas Digitales a:» aparecen con las reglas de siempre (administración y día entero; la firmante titular con el paso).

### 8.3 El enlace de las extraordinarias

- **De dónde sabe la página cuáles son:** se lo dice el servidor, como dato.
  Cada opción de `tipos` que es extraordinaria trae `extraordinaria: true`, y el Resumen trae `otras_licencias_texto`, el texto del enlace, armado con los nombres de esas opciones.
  No es `resumen.extraordinaria`, el texto de la médica extraordinaria en «El resto», que no cambia: la clave nueva va dentro de cada opción.
  Cabe en Ruling 19: qué tipos se ofrecen, en qué orden y con qué nombre ya lo arma `tiposDe`, y la página no tiene escrito ningún nombre de tipo.
  Una lista en la página sería una copia de una regla, con su test de paridad, y habría que acordarse de ella al sumar otra extraordinaria.
- `tiposDe` devuelve primero las comunes, en el orden de `TIPOS_POR_MODALIDAD`, y al final las extraordinarias.
  En planta: Vacaciones (y sus días restituidos), Franquicia, Estudios, Atención médica, Grupo familiar, Franco compensatorio; después, Médica extraordinaria y Maternidad.
  Sin ninguna extraordinaria, `otras_licencias_texto` es `''` y no hay enlace.
- **En una carga nueva,** la grilla muestra las comunes y, debajo, el enlace: un `<button type="button" class="sg-link">` dentro del `fieldset` de «Tipo», después de las opciones y antes de su error.
- **Al tocarlo,** las extraordinarias se suman al final de la misma grilla, en el mismo grupo de radios; el botón se va; el foco pasa a la primera de las que aparecieron, sin elegirla.
  Las opciones que ya estaban no se vuelven a dibujar: lo elegido queda elegido.
- **Teclado:** el botón se alcanza con Tab después del grupo y se activa con Enter o con la barra, como todo botón; con el foco ya en el grupo, las flechas recorren también las nuevas.
- **Lector de pantalla:** el foco cae en un radio, que se lee con su nombre, lo que queda y el grupo «Tipo»; no hace falta un anuncio en `#me-anuncio`.
  Sin `aria-expanded`: el botón desaparece y no queda nada que describir.
- No se vuelve a cerrar: al abrir de nuevo «Cargar licencia», vuelve a estar el enlace.
- **Al corregir,** la grilla abre con todo lo que puede ofrecer, sin el enlace (decisión 12).
  Una maternidad que se corrige muestra solo su opción, como unos días restituidos: su tipo es fijo.
  Al corregir otra licencia no se ofrece «Maternidad»: ninguna pasa a serlo.
  Las dos últimas son una decisión de la sesión: así el enlace nunca promete una opción que no va a aparecer.
- Una pestaña con la página anterior no conoce la marca y muestra todas las opciones; si elige «Maternidad», el servidor responde 400 en `fecha_parto`, que esa página muestra arriba del modal.

### 8.4 La lista, la insignia y el pie

- **La insignia:** violeta (`CLASE_DEL_TIPO.maternidad = 'violeta'`), en la fila y en el segundo paso.
  El color ya existe en el `<style>` (es el de la franquicia): no hacen falta tokens nuevos.
  El texto «Maternidad» es lo que la distingue, no el color.
- **La fila:** «01/03 al 27/08/2027», «180 días corridos», «Maternidad», «Próxima» y, si corresponde, «También en Configuración → Licencias.» y «Tus compañeros ven «Laura no está».»; «Word» y «Editar», como las demás.
  Una que cruza el 31/12 aparece en la lista de los dos años.
- **El filtro** «Maternidad» va al final, después de «Usos autorizados»: es el orden de `TIPOS_LICENCIA` y `ORDEN_DE_LOS_FILTROS` no se toca (decisión de la sesión).
- **El pie** `NOTA_DE_LAS_LICENCIAS`, «Los días se cuentan hábiles: sin sábados, domingos ni feriados.», deja de ser cierto para todas las filas.
  Cuando la lista del año tiene una maternidad, suma «La licencia por maternidad, en días corridos.»; sin ninguna, queda como está (decisión de la sesión).
  La maqueta aprobada no lo cambiaba: es un agregado para revisar.
- **El segundo paso:** «Licencia cargada», la insignia, las fechas y «180 días corridos», «Está en la lista de 2027.» si no es el año de hoy, «Así sale la nota» con la hoja, y «Descargar Word».

### 8.5 Las copias y la versión

- `MENSAJES_FORMULARIOS` suma `maternidadEmpezada`; el test de paridad que recorre la copia la ata sola.
- `TIPOS_CON_PERSONA_A_CARGO` suma `'maternidad'`; su paridad recorre `TIPOS_LICENCIA`.
- `esDeDiaEntero` no cambia (un tipo sin horas ya es de día entero), pero su test compara con una lista fija: se suma el tipo.
- No se copia nada más: la ventana, el «Hasta», los errores de fechas y los textos de los días los manda el servidor.
- `mi-espacio.js` cambia: su `?v=` en `mi-espacio.html` y `VERSION_MI_ESPACIO` de `tests/paginas.test.js` pasan de `20261236` a `20261237`.
  No se tocan `auth.js`, `main.js` ni `api.js`: `VERSION` queda.
- Los estilos nuevos (el campo a media columna y el enlace), en el `<style>` de `mi-espacio.html`, solo con los tokens `--sg-*`; ninguna clase ni id empieza con `ad-`.

## 9. La nota en Word

- Lleva nota, como los demás tipos: `TIPOS_CON_NOTA` la toma sola de `TIPOS_LICENCIA`.
- **El cuerpo** (`CUERPOS.maternidad`), lo que sigue a «Me dirijo a Ud. a fin de solicitarle tenga a bien autorizar »:
  «licencia por maternidad por ciento ochenta (180) días corridos, a partir del día lunes 1 de marzo de 2027, conforme al certificado médico que adjunto, con fecha probable de parto el día jueves 15 de abril de 2027.» (ejemplo inventado).
- **«A partir del día»** es el «Desde» de la licencia, aunque caiga un sábado, un domingo o un feriado; no el primer día hábil, que es lo que dicen las demás.
  La maternidad no entra en `TIPOS_DE_DIAS`: no cuenta días hábiles y nunca da `sinDiasHabiles`.
- El cuerpo recibe la fecha probable (`licencia.fecha_parto`) y el «Hasta», para contar los días corridos.
  «Ciento ochenta» sale de `enLetras`, que llega a 999.
- Sin una fecha probable que sirva, el cuerpo es `null` y la ruta da 500 con su mensaje fijo: por la API no puede pasar.
- **El archivo:** «Nota de licencia - Maternidad - 2027-03-01.docx», con el «Desde».
- **El párrafo «se encargará»** sale solo, como en cualquier tipo, si la licencia de Configuración enlazada tiene persona a cargo.
  Ejemplo inventado: «Asimismo, con el objetivo de mantener el correcto flujo de trabajo, durante mi licencia Carla Inés Benítez, Coordinadora de Estadística, se encargará de las tareas de la Dirección a mi cargo.».
- Lo fijo no cambia: el lugar y la fecha (la del último guardado), el destinatario, el saludo, el cierre y la firma.
- La nota la baja solo su dueña; nunca se guarda.

## 10. Quién ve qué

El tipo y la fecha probable son de su dueña.
Nada de esta sección necesita código nuevo: se hereda, y los tests de la sección 12 lo prueban.

| Dónde | Quién mira | Qué ve |
|---|---|---|
| Lista, cálculo, segundo paso, nota y Word | la dueña | todo |
| Agenda propia | la dueña | la barra verde «Maternidad» en sus días hábiles y «tu licencia por maternidad del … al …» en la frase de cada mes |
| Planilla de contrato | la dueña | «Maternidad» en cada día hábil de la licencia, donde no se cargan horas |
| «Hoy no están» y la agenda de administración | administración, si «Mostrar» está marcada | «Laura no está» y «Vuelve el …», en la pizarra gris de siempre |
| Configuración → Licencias, Usuarios y el historial | administración, siempre | las fechas y «Cargada desde Mi espacio» |
| Correos → Estado y el dato de la quincena | administración | «de licencia hasta el …» |
| Notas Digitales, si es la firmante titular | la DGMIT | «durante mi licencia, del … al …» |
| Email de vencimiento | la dueña | lo de siempre; mientras dura la licencia, no sale |
| Aviso diario de la agenda | cada persona y sus jefes | eventos; de licencias, nada |
| Resumen público | cualquiera, sin sesión | nada: no lee licencias |

- **El largo sí se ve,** y es un límite aceptado: administración ve una ausencia de unos seis meses, con «Mostrar» o sin ella.
  «Mostrar a mis compañeros» controla solo «Hoy no están» y la agenda; Configuración recibe las fechas igual.
  No hay hoy ningún mecanismo para ocultarle fechas a administración, y no pasarla a Configuración dejaría a la persona como auditora disponible y con los emails llegando.
- **Los emails:** ninguna plantilla nombra un tipo de licencia de Mi espacio fuera de vacaciones, francos, horas y días restituidos; `usuarios_licencias` no tiene tipo.
  Los cuatro emails de un evento siguen llegando durante la licencia, como hoy.
- **El orden y los colores** no delatan: la pizarra de compañeros es una sola, gris, y las ausencias se ordenan por fecha y nombre.
- **El log:** `responder` deja en la consola solo la pila; la consulta armada, con sus valores, no va.
- **Lector y colaborador:** su licencia no pasa a Configuración ni se muestra a nadie, como toda licencia suya hoy.

## 11. La base y el despliegue

### 11.1 La migración

`database/updates/migracion-mi-espacio-maternidad.sql`, tres sentencias:

1. `SET NAMES utf8mb4;`
2. `ALTER TABLE mi_espacio_licencias MODIFY tipo enum('vacaciones','franquicia','estudios','medica','medica_extraordinaria','familiar','franco','horas_a_favor','uso_autorizado','restituidos','maternidad') NOT NULL;`
   El valor nuevo, al final, y el `MODIFY` con la lista entera.
3. `ALTER TABLE mi_espacio_licencias ADD COLUMN IF NOT EXISTS fecha_parto date DEFAULT NULL AFTER mes_horas;`

- Aditiva y repetible; sin `USE`, sin `CHECK` (valida la API) y sin `UPDATE`: no carga datos ni mueve `updated_at`.
- Verificación comentada: `SHOW COLUMNS FROM mi_espacio_licencias LIKE 'tipo';` (termina en `'maternidad'`) y `SHOW COLUMNS FROM mi_espacio_licencias LIKE 'fecha_parto';` (1 fila, `date`, YES, NULL).
- Va después de `migracion-mi-espacio-franco-plazo.sql` y **antes del código**, obligatoria.
  `estadosDe` nombra la columna: sin ella, todo Mi espacio da 500 y la corrida de la mañana anota el error.
- `database/schema.sql`: el enum con once valores y la columna, después de `mes_horas`.
- **El código anterior con la migración:** anda; nombra sus columnas, no lee la nueva y nunca guarda `'maternidad'`.
- **El código nuevo sin la migración:** 500 en todo Mi espacio.

### 11.2 La vuelta atrás

`database/updates/rollback-mi-espacio-maternidad.sql`, después de volver a los archivos anteriores y Restart:

1. `UPDATE mi_espacio_licencias SET tipo = 'medica_extraordinaria', updated_at = updated_at WHERE tipo = 'maternidad';`
2. `ALTER TABLE mi_espacio_licencias MODIFY tipo enum(…los diez de antes…) NOT NULL;`
3. `ALTER TABLE mi_espacio_licencias DROP COLUMN IF EXISTS fecha_parto;`

- Las filas pasan a `medica_extraordinaria` antes de achicar el enum: es de día entero y no tiene tope, así que siguen contando como ausencia, siguen en Configuración y no le comen ningún saldo a nadie.
  Si se achicara el enum con filas del valor quitado, quedarían con el tipo vacío.
- Sin mover `updated_at`: es la fecha de la nota.
- Se pierde la fecha probable, y la nota de esas filas pasa a decir «licencia médica extraordinaria por N días hábiles».
- Su cabecera trae una consulta que solo cuenta (`SELECT COUNT(*) …`), sin listar personas ni fechas.
- Se puede volver a correr.
- El código anterior anda con la migración puesta: la vuelta atrás del SQL hace falta solo si ya se cargó alguna maternidad, porque el código anterior no conoce el tipo y no la contaría como ausencia.

### 11.3 Lo que hay que avisar en `docs/temas/despliegue.md`

- La fila 45 de la tabla, con su vuelta atrás y lo que se pierde.
- **Después de esta migración no se vuelve a correr `migracion-mi-espacio-restituciones.sql`:** su `MODIFY` fija el enum en diez valores y dejaría las maternidades con el tipo vacío.
  Su cabecera dice hoy «Se puede volver a correr»: el aviso va en `despliegue.md`, como el de `migracion-notas-dgmit.sql`.
- **`rollback-mi-espacio-restituciones.sql` no se corre con la maternidad puesta:** vuelve el enum a nueve valores.
  Antes va `rollback-mi-espacio-maternidad.sql`.
- La migración, antes que el código.
- `.claude/rules/migraciones.md` suma el mismo renglón; es una ruta protegida y la escritura pide permiso.

### 11.4 El kit

- Contra el último commit desplegado, que confirma el usuario antes de armarlo.
- El SQL, los archivos y Restart; sin Tarea Cron nueva ni «Run NPM Install».
- La ventana de siempre: fuera de los crons y, con la firma digital prendida, nunca entre las 8:05 y las 14:00.
- En el paso de mirar no se guarda nada: tampoco una maternidad de prueba.

## 12. Los tests

La suite completa antes y después.
La migración tiene que correr en la base local antes de la suite (`tests/schema.test.js` y `tests/permisos.test.js` leen la del `.env`).
Los tests del repositorio, con usuarias inventadas.

### 12.1 La privacidad, camino por camino

Un caso con una administradora que carga una maternidad (con «Mostrar» marcada) y otra persona de administración que mira.
En cada respuesta se busca que no aparezcan `maternidad`, `Maternidad`, `parto`, `fecha_parto` ni la fecha probable del caso, como `AAAA-MM-DD` y como `dd/mm`.

1. **Configuración → Licencias:** `GET /usuarios/licencias` (también con `incluir_pasadas=1`), `GET /usuarios`, `GET /usuarios/:id` con su historial, y la fila de `usuarios_licencias` en la base.
   Hoy lo garantiza que la tabla no tiene tipo: desde esta entrega, también un test.
2. **«Hoy no están»:** `GET /mi-espacio/ausentes` y `hoy_y_manana` del Resumen de la otra persona, con las claves exactas de cada ausente.
3. **La agenda:** `GET /mi-espacio/eventos` de la otra persona (`ausentes`, `companeros_por_dia`, `licencias` y `frase_del_mes`); y la de la dueña, que sí dice «Maternidad» y nunca la fecha probable.
4. **Los eventos ajenos:** un Personal (Público) y un Laboral de la dueña durante la licencia le llegan a otra persona como siempre, sin nada de la licencia.
5. **El email de vencimiento:** con un hoy fijo, llamando al servicio: a la dueña no le sale durante la licencia, y el de un día anterior no nombra el tipo.
6. **El aviso diario:** `mailDeLaPersona` de un jefe de la dueña, sin nada de la licencia; a la dueña, de licencia en Configuración, no le sale.
7. **El resumen público:** `GET /api/resumen-publico` sin sesión, con la maternidad cargada.
8. **El log de un 500:** con la falla simulada de `tests/mi-espacio-api.test.js` al guardar una maternidad, en la consola solo la pila.
9. **Lo ajeno da 404:** `PUT`, `DELETE`, `…/nota` y `…/word` de la maternidad de otra persona, igual que un id que no existe.
10. **Correos → Estado, el dato de la quincena y `GET /mi-espacio/firmante`:** solo fechas.
11. **Estático:** `fecha_parto` aparece solo en `miEspacioDatos.js`, `miEspacioReglas.js`, `miEspacioResumen.js`, `miEspacioNota.js` y `miEspacioController.js`; ningún otro archivo de `services/`, `controllers/` o `middleware/` la nombra.

Las pruebas de palabras que hoy enumeran `medica` y `vacaciones` a mano pasan a recorrer `TIPOS_LICENCIA` y los valores de `NOMBRES_TIPO`: así el próximo tipo entra solo.

### 12.2 La regla (`tests/mi-espacio-reglas.test.js`)

- La ventana: el primer día, el último, el día anterior al primero y el siguiente al último; una fecha probable el 29 de febrero y una que cruza el año.
- El «Hasta»: 180 días con los dos incluidos; el que llega en el cuerpo no cuenta; con sábados, domingos y feriados adentro da lo mismo.
- El orden de los controles y el `campo` de cada error.
- El rango: un inicio el último día del rango se guarda, con un «Hasta» que cae después (decisión 13); una fecha probable 45 días después del fin del rango entra y la del día siguiente no, con su mensaje.
- La superposición, con una licencia antes, adentro y después.
- El tipo fijo, en los dos sentidos.
- La corrección: sin cambios; con otra fecha probable; con otro inicio; empezada, en todos los casos: creada, unida, sin pasar y de una lectora (`maternidadEmpezada`), con la fecha probable que se puede corregir mientras su ventana contenga el inicio; la creada cuya licencia de Configuración ya empezó; terminada (`fechasFijas`).
- Sin tope: no agrega faltantes; los avisos de lo que hace perder salen y no frenan.
- `esDiaEntero`, `dejaPersonaACargo`, `pasoDeLaCarga` (pasa, con 180 días) y `pasoPrevistoDe` (`puede_autorizar`).
- Las listas que el test congela: `TIPOS_LICENCIA`, `TIPOS_POR_MODALIDAD`, `NOMBRES_TIPO`, `TIPOS_CON_PERSONA_A_CARGO` y la lista fija de `esDiaEntero`.

### 12.3 La API (`tests/mi-espacio-api.test.js`)

- El cálculo: solo con la fecha probable; con el inicio; fuera de la ventana; con una fecha probable que no es un texto.
  Que `ayuda_desde` no esté en la respuesta de otro tipo.
- El `POST`: guarda `fecha_parto` y el «Hasta» del servidor; sin «Desde», 400; un `hasta` del cuerpo no manda.
- El `PUT`: cambia la fecha probable y el inicio; otro tipo deja `fecha_parto` en NULL.
- El paso: la maternidad de una administradora crea su licencia en Configuración, con las fechas y sin ningún email; la de una lectora, no.
- La firmante titular con persona a cargo, y la nota con el párrafo.
- Lectora y de contrato: la carga, la lista y la nota.
- `tests/permisos.test.js` no cambia; con la columna sin migrar en la base local, falla.

### 12.4 El Resumen, la nota y la agenda

- `tests/mi-espacio-resumen.test.js`: las opciones de planta y de contrato, en su orden nuevo y con `extraordinaria`; `otras_licencias_texto`; la fila («180 días corridos», `fecha_parto`); el filtro, al final.
- `tests/mi-espacio-nota.test.js`: «los diez tipos con nota», `NOMBRES_DEL_ARCHIVO`, el cuerpo exacto, un inicio en sábado y el párrafo del encargo.
- `tests/mi-espacio-nota-word.test.js`: un caso de maternidad en `LICENCIAS`.
- `tests/mi-espacio-eventos-reglas.test.js`: `FRASE_DE_LA_LICENCIA` y la frase de un mes que la licencia cubre entero.
- `tests/feriados-api.test.js` inserta una carga por cada tipo: necesita el valor en `schema.sql` y la foto sigue tomando solo sus dos tipos.

### 12.5 La página (`tests/mi-espacio-frontend.test.js` y `tests/paginas.test.js`)

- `CLASE_DEL_TIPO` entera y el orden de los radios de `htmlDeTiposDeLicencia`.
- La grilla: en una carga nueva, las comunes y el enlace; con el enlace tocado, todas; al corregir una médica extraordinaria, todas y sin enlace; al corregir una maternidad, solo la suya; al corregir otra, sin «Maternidad».
- `valoresDeLicencia`, `erroresDeLicencia` y `cuerpoDeLicencia` con la fecha probable; el cuerpo, sin `hasta`.
- Que el cálculo se pida con «Desde» vacío solo en una maternidad.
- El «Hasta» de solo lectura y su ayuda; `ayuda_desde` escapada.
- El pie de la lista, con y sin una maternidad.
- Las paridades: `MENSAJES_FORMULARIOS`, `TIPOS_CON_PERSONA_A_CARGO` y `esDeDiaEntero` con el tipo nuevo en su lista.
- `VERSION_MI_ESPACIO`, y los controles de siempre de `paginas.test.js` (sin `ad-`, sin CDN, `<script>` a secas).

### 12.6 El esquema (`tests/schema.test.js`)

- `TIPO_DE_LICENCIA` con once valores y la columna en la lista exacta, después de `mes_horas`.
- Un `describe` nuevo para la migración y su vuelta atrás, con los moldes de restituciones (el enum, las filas que pasan a otro tipo sin mover `updated_at`) y del franco (la columna, «justo después de»).
- Las cadenas que comparan contra `schema.sql` suman la migración nueva: el bloque de feriados, el de Mi espacio y el de restituciones.
- `TOTAL_DE_TABLAS` no cambia.

## 13. Los documentos

Se escribe lo vigente, un renglón por oración.

- **Documento nuevo `docs/temas/mi-espacio-maternidad.md`:** la regla, la API, la página, la nota, quién ve qué y los límites.
  `mi-espacio.md` pesa 57,8 KB de 60 y no tiene lugar.
- **`CLAUDE.md`:** una fila en «El mapa» («Mi espacio: licencia por maternidad, las extraordinarias de «Cargar licencia»» → `mi-espacio-maternidad.md`).
  Nace un tema: por eso se toca.
- **`.claude/rules/mi-espacio.md`:** la misma fila en su tabla, y `NOMBRES_TIPO` y `CLASE_DEL_TIPO` en el renglón de lo que lleva un tipo nuevo.
  Ruta protegida: pide permiso.
- `docs/temas/mi-espacio.md`: solo lo que deja de ser cierto (los tipos de cada modalidad, las opciones de «Cargar licencia»), reemplazando oraciones y apuntando al documento nuevo.
- `docs/temas/mi-espacio-paso-y-avisos.md`: la maternidad entre las ausencias de día entero.
- `docs/temas/mi-espacio-nota-word.md`: el cuerpo, y que es el único que dice el «Desde» y días corridos.
- `docs/temas/base-de-datos.md`: la columna y el valor del enum, en pocos renglones (le quedan unos 4 KB), con el puntero.
- `docs/temas/despliegue.md`: la fila 45 y los dos avisos de 11.3.
- `docs/temas/configuracion.md` y `docs/temas/frontend.md`: no cambian.

## 14. El código

- `services/miEspacioReglas.js`: las listas de 5.5, las dos constantes, la ventana, el «Hasta», `validarMaternidad`, `validadorDe`, `vistaDeMaternidad`, `evaluarLicencia`, `pasoDeLaCorreccion` (`maternidadEmpezada`), los textos y los dos mensajes.
- `services/miEspacioResumen.js`: `tiposDe` (el orden, `extraordinaria`, `ayuda_hasta`), `quedaDelTipo`, `otras_licencias_texto` en `resumenDe`, `textoDeLaCantidad` y `filaDeLicencia` (`fecha_parto`).
- `services/miEspacioDatos.js`: `COLUMNAS_LICENCIA_MIA` y `aLicencia` suman `fecha_parto` (con `DATE_FORMAT`, como las otras fechas).
- `controllers/miEspacioController.js`: el `INSERT` y el `UPDATE` escriben `datos.fecha_parto ?? null`; el cálculo suma `ayuda_desde` y no da error por un «Desde» vacío.
- `services/miEspacioNota.js`: `CUERPOS.maternidad`, `NOMBRES_DEL_ARCHIVO` y lo que recibe el cuerpo.
- `services/miEspacioEventosReglas.js`: `FRASE_DE_LA_LICENCIA`.
- `public/js/mi-espacio.js` y `public/mi-espacio.html`: la sección 8.
- `database/`: la migración, su vuelta atrás y `schema.sql`.
- No se tocan: `miEspacioPaso.js`, `licenciasOficialesService.js`, `licenciasReglas.js`, `miEspacioAvisos.js`, `emailTemplates.js`, `miEspacioNotaWord.js`, las reglas y los datos de eventos salvo la frase, las Notas Digitales, el resumen público, Configuración (`usuarios.js`) y las rutas.

## 15. Límites sabidos

- **El largo lo ve administración:** Configuración, «Hoy no están», Correos → Estado, «de licencia hasta…» del dato de la quincena y, si es la firmante titular, la DGMIT en las notas.
- **Lector y colaborador** no pasan a Configuración, como hoy: les siguen llegando el aviso diario y el correo del dato de la quincena durante la licencia.
- **El rango de fechas.** La maternidad es la única carga cuyo «Hasta» puede pasar del 31/12 del año siguiente al de hoy (decisión 13).
  Se ve entera en la lista del año de su inicio; el selector de años llega al siguiente al de hoy, como siempre.
- **Un parto más de 45 días antes de la fecha probable.** El inicio no puede ser anterior a la ventana: si pasa antes de que la licencia empiece, se corrige la fecha probable (la carga toma lo que está escrito) y el inicio.
- **Empezada, no se mueve** (decisión 15). No hay fecha real del parto ni recálculo (decisión 3): los 180 días corren desde el inicio guardado.
  Una creada que ya empezó tampoco se borra: un inicio mal cargado y ya empezado no tiene arreglo desde la página.
- **La víspera de la firmante titular** (decisión 14): `anticipoPorLicencia` adelanta todos los avisos hasta el último día hábil de la licencia, con o sin persona autorizada; con 180 días, la nota de la víspera junta unos seis meses de vencimientos.
  Pasa hoy con cualquier licencia larga de la titular; un cambio va en una entrega de Notas Digitales.
- **Lo que vence adentro.** Las vacaciones, el franco, la franquicia y los días por restituir que vencen durante la licencia no se corren.
  El aviso de la carga sale solo si al cargarla ya no queda ningún día libre; si quedan, el Resumen pasa a decir «Perdés …» cuando la licencia empieza, sin una carga nueva.
- **El email de vencimiento** no sale mientras dura la licencia: si cubre todo diciembre, el de la licencia ordinaria y el de la franquicia no salen ese año.
- **La agenda y «Hoy no están»** pintan los días hábiles de la licencia, como toda licencia.
- **La planilla de contrato** acepta salidas en sábados, domingos y feriados de la licencia, porque solo mira días hábiles; en planta, las horas extras se cargan cualquier día.
- **Los cuatro emails de un evento** le siguen llegando a quien está de licencia.
- **Configuración → Feriados** cuenta la maternidad entre las licencias que «se recalculan» al cargar un feriado, aunque a ella no le cambie nada; es solo un número.
- **El nombre del archivo** del Word dice «Maternidad»: queda en la carpeta de descargas de su dueña.
- **Dos licencias seguidas** (una maternidad y después unas vacaciones) son dos licencias contiguas en Configuración; para la firmante titular, la víspera de la segunda no adelanta avisos.
- **El cambio de año a medianoche.** Un cálculo pedido el 31/12 y guardado el 01/01 usa el rango del día en que se guarda.
- **Una pestaña con la página anterior** ve «Maternidad» sin el campo y no la puede guardar.
- **Las copias de la base de producción** traen el tipo y la fecha probable reales: qué se hace con esas dos columnas al copiar se decide fuera del repositorio.

## 16. Lo que queda para quien construye

- Los nombres de las funciones nuevas son una propuesta; el contrato es el de las secciones 5 a 9.
- Cómo llega `ayuda_desde` del validador al controlador, y cómo el cálculo distingue el «Desde» vacío, sin tocar el `POST` ni el `PUT`.
- Los nombres de las clases de los estilos nuevos.
- Comprobar, antes de escribir, las listas que cada test congela: los números de renglón cambian, las listas no.
- Si otra entrega sube antes `VERSION_MI_ESPACIO` o suma la migración 45, se toma el número siguiente.
- La migración corre en la base local antes de la suite, con el OK de la coordinadora.
- Supuesto, sin comprobar en producción: MariaDB corre sin modo estricto y un valor de enum que no existe se guardaría vacío.
  Con la columna nueva, el código sin la migración da 500 antes de guardar nada: por eso el orden alcanza.

## Decisiones de la sesión (para revisar)

1. La fecha probable viaja por el cálculo, en el cuerpo; la respuesta suma `ayuda_desde`, solo en una maternidad (3.1 y 7.2).
2. En el cálculo, una maternidad sin «Desde» no es un error; en el alta y la corrección, sí (7.2).
3. La fecha probable va del primer día de `rangoDeFechas` a 45 días después del último (5.2).
4. La ventana se vuelve a mirar en cada corrección (5.3).
5. Empezada, no se mueve en ningún caso (decisión 15), y la creada cuya licencia de Configuración ya empezó responde `maternidadEmpezada` (5.3).
6. Tipo fijo en los dos sentidos: `maternidadFija` (5.4).
7. Día entero, sin tope ni saldo, sin nada nuevo en el Resumen (5.5).
8. «180 días corridos» en el cálculo, la lista y la nota; la nota dice el «Desde» (5.6 y 9).
9. Los dos textos que la maqueta no tenía: el del tipo fijo y el de la que ya empezó (6).
10. La fila no escribe la fecha probable (7.4).
11. Las extraordinarias las marca el servidor (`extraordinaria` y `otras_licencias_texto`) y van al final de `tipos` (8.3).
12. Al corregir no hay enlace; una maternidad que se corrige muestra solo su opción y a las demás no se les ofrece (8.3).
13. El filtro «Maternidad», al final (8.4).
14. El pie de la lista suma una oración cuando hay una maternidad; la maqueta no lo tenía (8.4).
15. La vuelta atrás pasa las filas a `medica_extraordinaria` y su cabecera solo cuenta (11.2).
16. Un test estático de quién nombra `fecha_parto` (12.1).
17. Documento nuevo `docs/temas/mi-espacio-maternidad.md`, con su fila en `CLAUDE.md` y en `.claude/rules/mi-espacio.md` (13).

## Lo que se resolvió después del control

Las dudas que dejó la primera versión, resueltas el 18/12/2026:
- El inicio después de la fecha probable dice «La licencia por maternidad puede empezar hasta el 15/04/2027: la fecha probable de parto.» (el de la maqueta; decisión de la sesión).
- Una vez empezada, el inicio queda fijo para todas (decisión 15 del usuario).
- Un parto más de 45 días antes de la fecha probable, antes de que la licencia empiece: se corrige la fecha probable (sección 15; decisión de la sesión).
- El pie de la lista suma «La licencia por maternidad, en días corridos.» cuando hay una (decisión de la sesión, 8.4).
- Al corregir una maternidad, la grilla muestra solo «Maternidad», porque su tipo es fijo (decisión de la sesión, 8.3).
- La víspera de la firmante titular queda como límite sabido (decisión 14 del usuario).
- No hay maternidades cargadas de otra forma (decisión 16 del usuario).

# El resumen público: la agenda

Fecha: 08/12/2026.
**Estado: aprobado por el usuario el 08/12/2026.**

Suma un bloque, `agenda`, a `GET /api/resumen-publico` (`docs/superpowers/specs/2026-12-06-resumen-publico-design.md`, `docs/temas/resumen-publico.md`).

## 1. Por qué

El aparato de escritorio que lee el resumen público pasa a tener una pantalla de 480 × 320, y con ese lugar el usuario quiere una pantalla más: la agenda del mes de la oficina.
La usan dos personas del equipo, sobre un escritorio, sin sesión ni clave.

Quiere ver, de lunes a viernes:

- los feriados;
- los eventos **Laboral** de Mi espacio;
- cuándo sale el dato de la quincena.

Es lo que ya muestra el mes de la agenda de Mi espacio, sin lo personal.

## 2. Qué se quiere y qué no

Se quiere:

- Un bloque nuevo en la misma ruta, sin pedidos de más para el aparato.
- El mes en curso y el siguiente, siempre, para que el aparato pase de mes sin pedir nada.
- Las mismas reglas de Mi espacio: las mismas semanas, los mismos feriados y las mismas fechas del dato de la quincena. No se copian: se llaman.
- Que el contrato anterior no cambie: lo que el aparato ya lee sigue igual, campo por campo.

No se quiere:

- Los eventos Personal (Privado) ni los Personal (Público), de nadie.
- De un Laboral: el detalle, quién lo creó, con quién es, si es para todos, ni su recordatorio.
- Las licencias ni «no está» de nadie.
- La votación de la principal del dato de la quincena.
- Una migración, una pantalla, un estilo ni un cambio en la página de Mi espacio.
- Un parámetro en la ruta: la respuesta es una sola para todos.

Sería un fracaso, aunque ande:

- Que por un error de la consulta saliera el título de un evento que no es Laboral.
- Que el bloque nuevo cambiara un valor de los que ya existían, o que la marca cambiara entre dos pedidos iguales.
- Que la pantalla dijera que sale el dato de la quincena un día en que el RPAD no lo manda.

## 3. La decisión sobre lo público

**Un evento Laboral es público, también si se cargó con una sola persona elegida: sale con su título por esta ruta, que no pide sesión.**
Decisión del usuario, 08/12/2026: «es público si es laboral, aunque sea de una sola persona».

Qué cambia con eso:

- El resumen público decía «nada de áreas, de contactos ni de personas». Sigue sin leer áreas, contactos ni usuarios, pero el título de un Laboral es texto libre y puede nombrar a quien sea: sale tal cual.
- En Mi espacio, un Laboral con personas elegidas lo ven solo esas personas. Eso no cambia: lo que cambia es que su título, su día y su hora también salen por esta ruta.
- «Laboral» es la tercera opción de «¿Quién lo ve?», entera: en la base, `compartido = 1` con `publico = 0`, con `para_todos` en 0 o en 1.

Queda escrito así para que nadie lo «arregle» de buena fe recortándolo a los de «Todos» o sacando el título.

## 4. Caminos considerados

1. **En la ruta pública, con el título** (elegido por el usuario). Una sola ruta y un solo pedido; el título de cada Laboral queda legible para cualquiera que conozca la dirección.
2. Una ruta aparte con un token del aparato, como el del dato de la quincena. Nada queda abierto, a cambio de una clave más en el aparato y una variable de entorno. La recomendó quien escribe; el usuario la descartó: para la oficina un Laboral es público.
3. En la ruta pública, solo el día y la hora, sin el título. Nada reservado afuera, pero la pantalla diría «Evento laboral» y nada más. Descartado por lo mismo.

## 5. La respuesta

`data` suma `agenda` al final, después de `novedades_hoy`.
`version` sigue en `1`: sumar un campo no rompe el contrato.
Los valores del ejemplo son inventados.

```json
"agenda": {
  "desde": "2031-03-03",
  "hasta": "2031-05-02",
  "meses": [
    { "mes": "2031-03", "titulo": "Marzo 2031", "primer_lunes": "2031-03-03", "semanas": 5 },
    { "mes": "2031-04", "titulo": "Abril 2031", "primer_lunes": "2031-03-31", "semanas": 5 }
  ],
  "feriados": [
    { "fecha": "2031-03-10", "nombre": "Feriado de ejemplo" }
  ],
  "eventos": [
    { "clave": "evento-7", "fecha": "2031-03-12", "desde": "10:00", "hasta": "11:30", "horario": "10:00 a 11:30", "titulo": "Reunión de ejemplo" },
    { "clave": "evento-9", "fecha": "2031-03-12", "desde": "15:00", "hasta": null, "horario": "15:00", "titulo": "Otra reunión de ejemplo" }
  ],
  "eventos_completos": true,
  "dato_quincena": [
    { "fecha": "2031-03-17", "hora": "08:05", "texto": "Sale el dato de la quincena", "detalle": "Edición del lunes 17/03." }
  ]
}
```

### 5.1 Los meses

- Dos, siempre: el mes de `hoy` y el siguiente.
- `mes`, 'AAAA-MM'; `titulo`, el nombre del mes con mayúscula y el año («Marzo 2031»), con `nombreDelMes` (`services/miEspacioReglas.js`).
- `primer_lunes` y `semanas` describen la grilla de lunes a viernes: la primera fila empieza en `primer_lunes` (que puede ser del mes anterior) y hay `semanas` filas seguidas, de 4 o 5.
- La regla es la del mes de Mi espacio sin «Sábado y domingo»: no va una semana cuyos lunes a viernes son todos de otro mes.
  En el ejemplo, marzo de 2031 empieza un sábado: su primera fila es la del lunes 3.
- Esa regla vive hoy en la página (`semanasDelMes` de `public/js/mi-espacio.js`). El servidor la escribe en `services/resumenPublicoReglas.js` y un test de paridad las ata, mes por mes.
- `desde` y `hasta`: el `primer_lunes` del primer mes y el viernes de la última fila del segundo. Todo lo demás del bloque cae entre esas dos fechas, de lunes a viernes.

### 5.2 Los feriados

- Los que rigen entre `desde` y `hasta` y caen de lunes a viernes: `fecha` y `nombre`, por fecha.
- Salen de `itemsDeFeriados` (`services/miEspacioEventosReglas.js`), con las filas que el pedido ya leyó: la tabla se sigue leyendo una sola vez.
  Con dos nombres distintos el mismo día van los dos, como en Mi espacio.
- Sin la tabla (`feriados.disponible` en `false`), `agenda.feriados` es `null`: los 9 fijos no se entregan como si fueran el calendario.

### 5.3 Los eventos

- Los Laboral activos (`activo = 1`, `compartido = 1`, `publico = 0`) con fecha entre `desde` y `hasta`, de lunes a viernes.
  Uno cargado un sábado o un domingo no sale: la pantalla no tiene esa columna.
- Uno cuyo creador se desactivó sigue saliendo, como sigue en Mi espacio para sus invitados.
- `clave`, `evento-<id>`: no cambia. `fecha`, 'AAAA-MM-DD'. `desde` y `hasta`, 'HH:MM' (`TIME_FORMAT(…, '%H:%i')`); `hasta`, `null` si no tiene.
- `horario`, el texto ya armado: «10:00» o «10:00 a 11:30».
- `titulo`, entero, hasta 150 caracteres: lo recorta quien lo muestra.
- Por fecha, por hora de inicio y por id.
- Hasta 60 (`TOPE_DE_EVENTOS`), los primeros en ese orden. `eventos_completos` es `false` si había más.

### 5.4 El dato de la quincena

- Las fechas de `datoQuincenaEnMiEspacio` (`services/datoQuincenaCorreoReglas.js`), las mismas que ve cualquier rol en la agenda de Mi espacio, que caen entre `desde` y `hasta`.
- `fecha`, `hora`, `texto` (su `nombre`: «Sale el dato de la quincena» o «Salió el dato de la quincena») y `detalle` («Edición del lunes 17/03.», con el motivo cuando lo tiene).
- `hora` es cualquier 'HH:MM': «08:05» o «14:00» en una que va a salir, y el minuto real del primer envío en una que ya salió («08:06»).
- `dato_quincena` es una lista, vacía si el envío automático está apagado o si ninguna fecha cae en el rango, o `null` si no se puede saber.
  No se puede saber sin la tabla de feriados o si falla la lectura o el armado.
- **Sin la tabla de feriados no se llama a la función.**
  En esta ruta la tabla caída llega como filas en `null`, y `calendarioCon(null)` arma un calendario con los 9 fijos y `error` en `null`: la función no cortaría y saldrían fechas estimadas con los 9 fijos.
  En Mi espacio no pasa, porque ahí la lectura de los feriados tira antes.
- Lo que hay que leer de más (el interruptor y la última regular con su correo: `leerConfig` y `ultimaRegularConSuCorreo`) y la llamada a la función van juntos y aislados en `services/resumenPublicoDatos.js`, como `datoQuincenaDelListado` en Mi espacio: si algo falla, `null`, el error a la consola y la ruta responde igual.
  Las reglas del resumen reciben esa lista ya armada, la recortan al rango y eligen los campos: siguen puras y sin `ahora`.
- La función recibe `ahora` (hora argentina), que el controlador pasa a la lectura. El cuerpo sigue sin llevar la hora del pedido; la hora que sale es la del mail.

### 5.5 La marca y el tamaño

- La marca no cambia de forma: cubre también `agenda`. Cargar, cambiar o borrar un Laboral la cambia; dos pedidos iguales, no.
  Con una edición del dato de la quincena esperando su corrida cambia también a las 8:05 y a las 14:00, cuando la hora anunciada pasa a la de la corrida siguiente (lo encontró la revisión de la rama).
- Con una decena de eventos el bloque suma alrededor de 1,5 KB.
  Un título se cuenta en caracteres, no en bytes: con 60 títulos de 150 la respuesta entera ronda los 26 KB con acentos y puede llegar a unos 45 KB con emojis (corregido por la revisión de la rama: se había escrito «unos 25 KB»).
  El aparato acepta hasta 64 KB.
- `tests/resumen-publico-api.test.js` hoy exige menos de 4096 bytes. Pasa a medir dos cosas: sin ningún evento la respuesta sigue por debajo de 4096, y con el tope lleno de títulos largos, por debajo de 32768.

### 5.6 Errores

- Si falla la lectura de los eventos: 500 con «Error al obtener el resumen», como las otras lecturas principales.
- El límite de pedidos no cambia.

## 6. Dónde se toca

- `services/resumenPublicoReglas.js`: las semanas y el rango, el armado del bloque y `TOPE_DE_EVENTOS`; `resumenPublico` suma `agenda` y recibe los eventos y las fechas del dato de la quincena ya leídos.
- `services/resumenPublicoDatos.js`: `leerLoDelResumen` pasa a recibir `hoy` y `ahora`; suma la consulta de los Laboral del rango (el rango sale de las reglas, con `hoy`) y la lectura aislada del dato de la quincena, con su armado.
- `controllers/resumenPublicoController.js`: pasa `hoy` y `ahora` a la lectura.
- `tests/resumen-publico-reglas.test.js` y `tests/resumen-publico-api.test.js`.
- `docs/temas/resumen-publico.md` (el bloque, la decisión de la sección 3 y la pantalla de 480 × 320), un renglón en `docs/temas/mi-espacio-agenda.md` (un Laboral sale por el resumen público) y otro en `docs/temas/dato-quincena-correo.md`.
- `.claude/rules/resumen-publico.md`: el renglón «nada de personas» se reescribe con la sección 3.
- `CLAUDE.md`: la fila del mapa suma la agenda.

Sin SQL. El kit lleva los tres archivos de código, contra `855609a`.

## 7. Lo que tienen que probar los tests

Con datos inventados, nunca los de producción.

- Las semanas: paridad con `semanasDelMes` de la página, sin «Sábado y domingo», para todos los meses de tres años; febrero de cuatro filas; un mes que empieza sábado o domingo.
- El paso de mes y de año: con `hoy` el 31/12, los meses son diciembre y enero.
- Los eventos: sale un Laboral «Todos» y uno con una sola persona elegida; **no salen** un Privado, un Público para todos, un Público con personas, un Laboral dado de baja, uno de sábado ni uno fuera del rango.
  Del que sale, la respuesta no trae su detalle, el nombre de quien lo creó ni el de ninguna persona elegida (se buscan como texto en el cuerpo).
- El orden (fecha, hora, id) con ids que no siguen el orden de las fechas, y el tope con `eventos_completos` en `false`.
- Los feriados: solo de lunes a viernes; sin la tabla, `null`, y los eventos salen igual.
- El dato de la quincena: con el envío prendido, las fechas de la función; apagado, `[]`; si su lectura falla, `null` y 200; sin la tabla de feriados, `null`, y la función no se llama.
- La marca: igual entre dos pedidos iguales; distinta después de cambiar el título de un Laboral.
- Lo anterior: los campos que ya existían valen lo mismo con y sin eventos.

## 8. Decisiones de quien escribe, para que el usuario las mire

- Los eventos de sábado y domingo no salen.
- El tope de 60 eventos, con `eventos_completos`.
- `horario` como texto ya armado, además de `desde` y `hasta`.
- Si falla la lectura de los eventos, la ruta da 500; si falla la del dato de la quincena, sale sin esas fechas.
- `dato_quincena` en `null` cuando no se puede saber, para que la pantalla no lo confunda con «no sale ninguno».
- La respuesta puede llegar a unos 25 KB con el tope lleno.
- El formulario de Mi espacio no cambia: sigue diciendo «Lo ven las personas que elijas». Avisar ahí que un Laboral también sale por el resumen público queda para cuando el usuario lo pida.

## 9. Lo que queda al constructor

- Los nombres de las funciones nuevas y cómo se parte el armado del bloque.
- Si `horario` ya tiene una función que arme ese mismo texto en `services/miEspacioEventosReglas.js`, se llama; si no, se escribe en las reglas del resumen.
- Cómo se carga `semanasDelMes` en el test de paridad (los tests de las páginas ya cargan scripts en un `vm`).
- La pantalla del aparato no es de esta entrega: vive en el repositorio del firmware, que recibe este contrato con un ejemplo.

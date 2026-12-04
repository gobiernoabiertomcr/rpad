# Datito en Datasets: el período de los archivos y mejoras de la entrega 1

Fecha: 03/12/2026. Base: main cb63ce3 (la entrega 1 con las cuatro decisiones del 03/12, en producción y probada por el usuario).
Lo pidió el usuario a partir de un caso real; las demás mejoras las eligió de un escaneo del código, en rondas de preguntas.
Fuera del repo, en `~/rpad-notas/datito-mejoras-e1/`: el escaneo (`escaneo.md`), el relevamiento de los períodos del portal (`portal-periodos.md`) y la maqueta navegable (`maqueta/`).
La entrega 2 (fichas y cuentas) se descartó el 03/12: nada de esto la retoma.

## Por qué

- «¿Quién es el director general de Modernización e Investigación Territorial?» respondió con «Directores Generales de Planta Permanente 2025», aunque el dataset tiene el archivo 2026.
- El archivo 2026 se cargó el 13/11/2026 y el 2025 el 04/02/2026: por fecha de carga, el 2026 ya iba primero.
  El 2025 lo eligió el modelo: en la llamada de elegir puede pedir un archivo («el que más probablemente tenga el dato») y nada le dice que prefiera el período más nuevo.
  En el catálogo de producción (dump del 03/12) los archivos 2026 no tienen columnas descriptas en el portal y los 2025 sí (`nombre_area`, `nombre_titular`…): el modelo eligió el que mostraba las columnas de la pregunta.
  Ordenar mejor no alcanza: el servidor tiene que corregir la elección.
- En el portal (81 datasets, 288 archivos legibles, 03/12/2026):
  - 274 dicen un año en el nombre; los 14 sin año están en 6 datasets que no tienen ninguno con año;
  - 14 dicen un rango («Serie 2014-2025», «2023-2026») y uno dice «Al 30/09» («Ejecución presupuestaria 2026 - Al 30/09»);
  - el orden por carga contradice el período en un dataset: Cantidad de usuarios del servicio de agua potable (anual), donde el CSV 2023 se volvió a subir después que los 2024 y hoy se lee el 2023.
- El escaneo encontró además respuestas que se pierden por detalles (plurales, abreviaturas, una salida del modelo apenas larga), y que Configuración → Datito no dice qué archivo se leyó ni qué archivos no se pueden leer.

## Objetivos, no objetivos y anti-objetivos

- Objetivo: Datito lee siempre el archivo del período más nuevo de una tabla, salvo que la pregunta pida otro período o la persona elija otro archivo.
- Objetivo: la persona ve los otros archivos del dataset y puede pedir que Datito busque en uno («Buscar en este»).
- Objetivo: menos respuestas perdidas: las filas se encuentran con plurales y abreviaturas, y van primero las que más se parecen; el buscador entiende los sinónimos en plural; una salida del modelo apenas pasada se recorta en vez de tirarse; el respaldo muestra lo que trae la pregunta.
- Objetivo: Configuración → Datito dice qué archivo se leyó y qué se buscó cuando no hubo filas, qué respondió Datito cuando no sirvió y qué archivos no se pudieron leer.
- Objetivo: tres arreglos: un archivo reemplazado en el portal no sirve filas viejas, el catálogo se vuelve a pedir cuando el RPAD registra una actualización y la lectura ocupada dice lo que pasa.
- No objetivo: las fichas y las cuentas (descartadas el 03/12).
- No objetivo: sumar las columnas de los archivos al buscador: el portal las describe en 5 de 373 recursos.
- No objetivo: cargar el SDK solo con Datito disponible y no abrir el archivo en una cuenta (el usuario no los eligió para esta entrega).
- No objetivo: el estado «vencido» de la frase, los errores de red, el límite y la espera (no elegidos).
  La fecha repetida de la tarjeta sí se va, con la tarjeta reordenada (sección 7).
- No cambian: los límites, los cupos, la disponibilidad, los textos fijos que no se nombran acá, el detalle de un dataset fuera del panel y las otras cuatro pestañas de Configuración.
- Anti-objetivo: que el servidor pise un archivo que eligió la persona.
- Anti-objetivo: que un número cualquiera del nombre («Ordenanza 2034») pase por el período más nuevo.
- Anti-objetivo: que una pregunta sobre un año viejo («¿quién era director en 2025?») lea el más nuevo.
- Anti-objetivo: guardar algo que «Cómo usamos tus preguntas» no diga.
- Anti-objetivo: una cifra, un enlace o una fecha que salga del modelo (como siempre).

## Enfoques

- Elegido: el servidor manda (decisión del usuario).
  El modelo recibe los archivos ya ordenados y la regla de dejar el archivo en blanco, y el servidor corrige una elección vieja de la misma tabla.
- Descartado: solo una regla para el modelo. Haiku ya ignoró una regla parecida (el área del dataset, entrega 1).
- Descartado: siempre el más nuevo, aunque pidan otro año.
- Descartado: mandarle al modelo el período calculado de cada archivo. Para un archivo sin año sería el año de carga, y el modelo podría repetirlo como si fuera dato.
- El catálogo al día, elegido: mirar `datasets.updated_at`, que solo cambia `aprobarCambio`, contra la hora de la última lectura del catálogo.
  Descartado: que `aprobarCambio` borre la hora del catálogo: es el único que aplica un cambio a un dataset y no se le suma nada por Datito.
- «Buscar en este», elegido: la misma pregunta con el dataset y el archivo, por el recorrido de siempre (las dos llamadas).
  Descartado: reusar lo que buscó la respuesta anterior y saltear la llamada de elegir: obliga al navegador a llevar textos derivados de la pregunta.

## 1. El período de un archivo

Una regla pura, `periodoDe(recurso, hoy)`, con hoy por parámetro (`hoyArgentina()` en el servicio):
- Los años son los 19xx y 20xx del nombre sin otra cifra pegada, de 1900 al año de hoy más uno.
  Un año mayor no cuenta: «Presupuesto 2027» en diciembre de 2026 sí, «Ordenanza 2034» no.
- El año del período es el más nuevo de esos: «Serie 2019-2025» y «2019 - 2025» valen 2025 (decisión del usuario).
- El mes, si el nombre dice uno solo: «al DD/MM» o «al DD/MM/AAAA» (el mes de 1 a 12) o el nombre de un mes (enero a diciembre, también «setiembre»).
  «Ejecución presupuestaria 2026 - Al 30/09» vale septiembre de 2026 (decisión del usuario).
  Con dos meses o más, solo el año.
- Sin un año que cuente: el año de su fecha de carga, sin mes (decisión del usuario).
  Sin fecha de carga tampoco: sin período, el más viejo.
- Comparar dos períodos: el año más nuevo gana; con el mismo año, si los dos tienen mes, el mes más nuevo; si uno no tiene, empatan (decisión del usuario: contra un «2026» a secas decide la carga).

El orden de los archivos de un dataset, el más nuevo primero, reemplaza a `masNuevoPrimero`:
1. el período;
2. con el mismo período, el día de carga (como hoy);
3. con el mismo día, el orden del portal (`sort` estable).
`elegirArchivo` y los archivos que van a elegir usan ese orden.
El desempate por el año del nombre con el mismo día desaparece: lo cubre el período.

## 2. Quién elige el archivo

### La tabla de un archivo

`tablaDelNombre(nombre)` (`tablaDe` ya es la tabla leída de un archivo en `services/datito.js`): el nombre en minúsculas, sin tildes, sin lo que dice el período (los años y sus rangos, «al DD/MM» con o sin año, los nombres de los meses), sin signos y con los espacios juntados.
«Funcionarios Públicos 2024 - Listado» y «Funcionarios Públicos 2025 - Listado» son la misma tabla; «Sucursales Correo Argentino 2021 - Listado» y «Sucursales de correo postal 2026 - Listado», no.
Los gemelos XLSX y CSV con el mismo nombre son la misma tabla.

### El control del servidor

Después de validar la elección, con un dataset y un archivo pedido por el modelo (en `filas`, `dataset` y `cuenta`):
- Si la misma tabla tiene un archivo legible de un período más nuevo, se usa el primero de esa tabla en el orden de la sección 1.
- Salvo que la pregunta nombre un año que esté entre el menor y el mayor de los años del nombre del archivo elegido (o su año de carga, si no tiene año).
  Con `usa_memoria`, también cuentan los años de la pregunta más nueva de la memoria.
- Una repregunta sobre el mismo dataset sigue en el archivo de la respuesta anterior: con `usa_memoria`, si el turno más nuevo de la memoria con ese dataset trae un `recurso_id` legible de ese dataset y el modelo no pidió otro archivo, se usa ese, y el control no lo cambia.
- Un archivo pedido por la persona («Buscar en este», sección 5) nunca se cambia.
- Sin un archivo pedido por el modelo (decisión del usuario después de la revisión final): si la pregunta nombra un año que el archivo por defecto (el primero, o el de la memoria) no cubre, y la misma tabla tiene un archivo cuyos años lo cubren, se lee el primero de esos.
  Con `usa_memoria` y sin un archivo del turno de la memoria para ese dataset, también cuentan los años de la pregunta más nueva de la memoria; si hay un archivo del turno, solo los de la pregunta actual (la repregunta sigue en el archivo de la respuesta anterior, renglón de arriba). Así el anti-objetivo de abajo no depende solo de la regla del modelo.

### Lo que recibe el modelo

- Los archivos de cada candidato van en el orden de la sección 1, con un id corto por candidato («1» a «8») en vez del id del portal (unos 25 tokens menos por archivo, y no se copian mal).
  El servidor traduce el id corto al del portal.
- La regla de `recurso_id`: «Los archivos de cada candidato van del más nuevo al más viejo. null, salvo que la pregunta pida un año o un período que está en otro archivo, o un dato de otra tabla del dataset (otro nombre de archivo). Con null se lee el primero.»
- Con un archivo pedido por la persona, el candidato es solo ese dataset, con solo ese archivo.

## 3. Las filas

- Cada texto de `buscar` se compara por palabras: la fila lo tiene si una celda tiene todas sus palabras.
  Dos palabras son iguales si lo son sin tildes, sin mayúsculas y con el recorte del plural y la vocal final del buscador («farmacias» y «Farmacia»).
  Una abreviatura de la celda vale por su palabra con una lista fija (`ABREVIATURAS`: «Dir.» por dirección o director, «Gral.» por general, «Sec.» por secretaría, «Av.» por avenida, «Bº» por barrio, «N°» por número y las demás que defina el plan).
  Un texto que está entero dentro de una celda sigue valiendo, como hoy (números, códigos).
- El orden: primero las filas que tienen todos los textos; después, las que tienen más peso, con el peso de cada texto mayor cuanto menos filas lo tienen; con el mismo peso, el orden del archivo.
  Hasta 20, como hoy.
- La regla de `buscar` no pide escribir sin abreviar (decisión del 04/12, después del despliegue): esa oración, con su ejemplo «dirección general», hacía que Haiku respondiera «no está» cuando varios candidatos nombraban a una dirección general.
  Las abreviaturas las resuelve el servidor.
- El costo: ordenar obliga a recorrer todas las filas (hoy corta en las primeras 20) y el proceso es uno solo para todo el RPAD.
  Antes de partir una celda en palabras, un filtro barato descarta las que no contienen la raíz recortada de ninguna palabra buscada ni ninguna de sus abreviaturas, así el costo queda cerca del de hoy.
  El plan mide lo de hoy y lo nuevo con 20.000 filas por 30 columnas (sin ninguna coincidencia y con todas) y fija el techo del test con esa medida.

## 4. El buscador, la elección y el respaldo

- Los sinónimos se buscan por las formas de número de la palabra (la palabra, sin la «s» o el «es» del final, y un verbo en plural sin la «n»): «multa» y «multas» traen Infracciones; «cobran» y «cobra», Escala salarial.
  Por el recorte de la vocal final no (decisión después de la revisión de la tarea 5): juntaba palabras distintas, como «plazo» con «plazas» o «platos» con «plata».
- Palabras vacías nuevas: municipalidad, muni, quienes, son, listado, lista, informacion, archivo, archivos, dataset y datasets; una palabra también es vacía si lo es alguna de sus formas de número («quienes», «listados»).
- Los nombres de los archivos entran al índice una vez por nombre (los gemelos XLSX y CSV repetían el texto y alargaban el dataset).
- El plan arma un juego de unas 30 preguntas (las de los tests del buscador, las de las capturas del usuario y las de la maqueta), las corre con el índice viejo y el nuevo sobre un catálogo armado con el `package_search` del 03/12 y los datasets de la base local, y anota las que cambian de primer resultado.
  Ese juego no va al repo si nombra a alguien.
- La elección tolerante (llamada de elegir):
  - más de 5 textos en `buscar`, se usan los 5 primeros; uno de más de 60 caracteres, se corta en la última palabra entera antes de los 60; los que no son texto o quedan vacíos, afuera;
  - un `recurso_id` que no es uno de los ids cortos de ese candidato pasa a null (el más nuevo);
  - un `dataset_id` fuera de los candidatos, un tipo desconocido o un JSON roto siguen siendo un error, con el respaldo.
- La redacción tolerante: los índices de `filas` repetidos, fuera de rango o de más se descartan (se quedan los 10 primeros válidos); un `texto` de más de 700 caracteres sigue siendo un error.
- Un recorte no suma a «Errores».
- El respaldo: el dataset ya elegido primero, si lo hay (como hoy), y después los del buscador para la pregunta, sin los de la memoria, hasta 3 (como dice el contrato).
  Con alcance, como hoy: solo ese dataset. Sin ninguno, 503, como hoy.

## 5. Otros archivos del dataset

### La API

- El pedido suma `recurso_id` (opcional): un texto de 1 a 64 caracteres (el tope de la caché), solo junto a `dataset_id`.
  Mal formado o sin `dataset_id`, 400 con un mensaje fijo y el campo.
  Si no es un archivo legible de ese dataset en el catálogo, 404 «No existe ese archivo en este dataset.».
- Cada turno de la memoria suma `recurso_id` (opcional, texto de 1 a 64 caracteres o null): el archivo que leyó esa respuesta.
  Una pestaña con la página anterior no lo manda y sigue andando.
- Con `recurso_id`, la pregunta cuenta para los límites como cualquier otra: llama al modelo.
- La respuesta suma `archivo.id` y `archivos_del_dataset`: los legibles del dataset, uno por tabla y período, en el orden de la sección 1, hasta 8, cada uno `{ id, nombre, formatos, cargado, rotulo, este }`.
  - Los gemelos (el mismo nombre en XLSX y CSV) van en uno: `formatos` es la lista («XLSX», «CSV»), `id` es el que se lee (el primero en el orden, como hoy el XLSX) y `cargado` el más nuevo de los dos.
  - `rotulo` lo arma el servidor: si todos los legibles del dataset son la misma tabla, el período tal como lo dice el nombre («2026», «2019-2025», «2026 al 30/09»); si hay tablas distintas, el nombre sin un «- Listado» final («Sucursales de correo postal 2026»).
  - `este` es true en el archivo de esta respuesta (el leído, o el que no se pudo abrir); en la lectura ocupada, en ninguno.
  - Con un solo renglón, la lista va vacía: no hay nada para elegir.
- Van en `filas` (con filas o sin ellas), en «No pude abrir el archivo…» y en la lectura ocupada.
  No van en `dataset` con redacción, `cuenta`, `no_esta` sin archivo, `fuera_de_tema`, `sin_contexto` ni el respaldo.
- Con un archivo pedido por la persona (mi decisión, después de la revisión de la spec):
  - `dataset` se trata como `filas`: se lee ese archivo, porque la persona pidió buscar en él;
  - `no_esta`: «No encontré ese dato en este archivo.» y los archivos del dataset, con ese marcado; sin parecidos, sin «¿Querés que se publique?» ni `textos.soltar`; se guarda `no_esta` con el dataset y el archivo;
  - `cuenta`, `fuera_de_tema` y `sin_contexto`, como siempre.

### El panel

- Los botones de los archivos son la fuente de la tarjeta (sección 7): el marcado es el de esta respuesta; los otros dicen «Buscar en este» en su nombre accesible.
- Tocar uno agrega un turno: la misma pregunta, con «En: <nombre del archivo>» dentro del globo, y la respuesta leyendo ese archivo.
  Manda `pregunta`, `memoria`, `dataset_id`, `recurso_id` y `persona`, con el mismo cupo, la misma espera y los mismos errores que una pregunta escrita.
  Mientras espera, los botones de esa tarjeta quedan deshabilitados (un doble clic manda un solo pedido).
- La memoria guarda el archivo de cada respuesta (`archivo.id`) como `recurso_id` del turno.
- En la página del detalle (con alcance), igual; en Datasets, el turno no cambia el alcance del panel y no muestra «Preguntar de cualquier cosa».

## 6. Lo que se guarda

### Una migración

`database/updates/migracion-mejoras-datito.sql`, aditiva y repetible, antes que el código; su vuelta atrás, `rollback-mejoras-datito.sql`.
- `datito_fallidas` suma `archivo` (el nombre, hasta 255), `formato` (hasta 20), `url` (hasta 1000), `buscado` (los textos de `buscar`, en JSON) y `respuesta` (qué respondió Datito, en la que no sirvió).
  La URL se guarda al guardar la fila: así el enlace sigue aunque el catálogo cambie.
- `respuesta` es una de estas claves (un contrato: queda en la base): `filas`, `sin_filas`, `dataset`, `sin_archivo`, `no_legible`, `no_esta`, `cuenta`, `sin_contexto` y `respaldo`.
- Tabla nueva `datito_archivos_fallidos`: `recurso_id`, `motivo`, `dataset_id` (FK a `datasets`, `ON DELETE CASCADE`), `nombre`, `formato`, `url`, `veces` y `ultima_at`; clave primaria por recurso y motivo.
  `motivo` es el de la lectura, tal cual: `tamano`, `tiempo`, `formato`, `roto` o `host`.

### Qué se guarda

- `sin_filas`: el archivo leído y lo que se buscó, con el mismo tapado que la pregunta.
- `no_sirvio`: la marca firmada suma la clave de `respuesta` y el id del archivo leído; al votar, el nombre, el formato y la URL salen del catálogo.
  Una marca de antes (solo la hora y el dataset) se sigue aceptando, sin esos datos.
  La marca sigue sin llevar nada derivado de la pregunta.
- Cada vez que un archivo no se puede leer (`tamano`, también la tabla de más de 16 MB; `tiempo`, `formato`, `roto` o `host`), también si se responde desde la memoria de 15 minutos, suma 1 en `datito_archivos_fallidos`.
  La lectura ocupada no.
  La limpieza de cada hora borra los de más de 90 días sin fallar.
- «Cómo usamos tus preguntas» cambia una frase (decisión del usuario): «…guardamos tu pregunta, el archivo que leyó y lo que buscó en él durante 90 días para saber qué datos faltan en el portal.».
  La bajada de «Lo que falló» en Configuración dice lo mismo.

### Configuración → Datito

Como en la maqueta aprobada (capturas `C-02-no-leidos` y `C-04-lo-que-fallo`):
- «Lo que falló»: el detalle va debajo del motivo, en la misma celda.
  - `sin_filas`: «Archivo leído: <nombre>» enlazado (solo `https://`, se abre en otra pestaña) con su formato entre paréntesis, y «Buscó:» con cada texto entre comillas, en una etiqueta.
  - `no_sirvio`: qué respondió Datito, en palabras, y el archivo leído si hubo: `filas` «Respondió con filas del archivo», `sin_filas` «No encontró filas en el archivo», `dataset` «Mostró el dataset», `sin_archivo` «Mostró el dataset, sin un archivo para abrir», `no_legible` «No pudo abrir el archivo», `no_esta` «No lo encontró», `cuenta` «Mostró el archivo para bajar», `sin_contexto` «Pidió la pregunta completa» y `respaldo` «Mostró lo más parecido».
  - Los demás motivos, como hoy.
  - La bajada suma «con el archivo que leyó y lo que buscó en él».
- Una tarjeta nueva, «Archivos que no se pudieron leer», entre «Los más consultados» y «Lo que falló».
  - Bajada: «Los archivos del portal que Datito no pudo abrir en los últimos 90 días, para pedirle al área que los vuelva a publicar.»
  - Una tabla: el archivo (enlazado a su URL del portal, solo `https://`, con su formato), el dataset, el motivo en palabras, las veces y la última vez; ordenada por veces y, con las mismas, la última vez más nueva.
  - Los motivos en palabras: `tamano` «Es demasiado grande para abrirlo» (el código usa ese motivo para lo bajado, lo descomprimido, el GeoJSON y la tabla: «Pesa más de 3 MB» de la maqueta sería falso en los otros), `tiempo` «Tardó más de 10 segundos», `formato` «No tiene el formato que dice el portal», `roto` «Está roto o no se pudo bajar» y `host` «Está fuera del portal».
  - Arriba a la derecha, «N archivos».
  - Vacía: «No hubo archivos que no se pudieran leer en los últimos 90 días.».
- A 640 px o menos, los renglones de las dos tablas se apilan, sin desplazamiento de costado.
- Los textos en palabras de los motivos y de lo respondido son un mapa de la página, como los motivos de hoy (`MOTIVOS_DE_DATITO`).
- `GET /api/datito/config` suma `archivo`, `formato`, `url`, `buscado` y `respuesta` a cada fila de `fallidas`, y la lista `archivos_fallidos` (hasta 100).

## 7. El diseño del panel: la tarjeta reordenada (variante C)

El usuario eligió la variante C de la maqueta mirando las tres (capturas `P-*-C-*`).
No cambia la identidad: las mismas fuentes, colores, radios e insignias del sitio; cambia la jerarquía de la tarjeta y del pie.

### La tarjeta de una respuesta, de arriba a abajo

1. El isotipo y «Datito» en una línea, sin la píldora «Redactado con inteligencia artificial».
2. La frase.
3. Las filas a la vista, como lista de «columna, valor» (la columna en `--suave`, el valor en `--tinta`), nunca como tabla de costado, también en la computadora.
   - Con 1 a 3 filas, abiertas, bajo el rótulo chico «Fila del archivo» o «Filas del archivo».
   - Con más de 3, plegadas en un desplegable «Filas del archivo (N)».
   - Una celda vacía no se lista.
4. La fuente, en una pieza (reemplaza «Archivo leído», «Archivo para bajar» y «Sale de este dataset»):
   - el título del dataset, enlazado a su ficha del RPAD (`dataset.html?id=N`);
   - los botones de los archivos del dataset (sección 5), si hay más de uno: el de esta respuesta relleno, con un tilde y `aria-pressed="true"`; los otros, con la lupa;
   - el formato y la fecha del archivo: «XLSX, cargado en el portal el 13/11/2026»;
   - «Abrir el archivo» (solo `https://`), «Ver en el portal» (el dataset en el portal) y la insignia de estado.
   - Sin el área ni la fecha del dataset: la tarjeta tenía dos «Cargado en el portal» con fechas distintas.
   - En una respuesta sin archivo (`dataset` sin legibles), la fuente sin botones ni la línea del archivo.
5. Al pie, tras una línea fina: «Redactado con IA» a la izquierda (solo si la frase la escribió el modelo) y «¿Te sirvió? Sí No» a la derecha.
   La lectura ocupada no lleva «¿Te sirvió?» (es del momento, no una falla del dato): no tiene marca.
- Los parecidos de `no_esta` y el respaldo siguen como hoy.

### El pie del panel

- La memoria (los puntitos y su texto) en una línea chica arriba del campo; el campo con el botón de enviar; debajo, dos renglones chicos: «No escribas datos personales.» con «Cómo usamos tus preguntas», y «Datito puede equivocarse: mirá siempre el dataset.».
- Debajo de 768 px, mientras el campo tiene el foco (`:focus-within`), se pliega solo «Datito puede equivocarse…»: «No escribas datos personales.» queda a la vista justo cuando se escribe.
- Medido en la maqueta, el pie pasa de 165 a 133 px en la computadora y de 181 a 148 px en el teléfono.

### Lo que no cambia

- El encabezado del panel, el hilo, «Empezar de nuevo», la memoria de 3 turnos, los límites, la bienvenida y la tarjeta del límite.
- Foco visible, 4,5:1 en todo texto, el color nunca es lo único que distingue y, con `prefers-reduced-motion`, nada se mueve.

## 8. Los tres arreglos

- Archivo reemplazado: el catálogo guarda de cada recurso `modificado`, la hora argentina completa de `last_modified` (o `created`), dentro del JSON (sin migración).
  La caché de un archivo vale solo con la misma `url` y una lectura posterior a `modificado`; un catálogo guardado antes, sin `modificado`, compara solo la `url`.
- El catálogo al día: el catálogo guardado vence también si `MAX(datasets.updated_at)`, pasado a hora argentina con `UNIX_TIMESTAMP` y `ahoraArgentina`, es posterior a `catalogo_at`.
  La pausa de 5 minutos después de una falla del portal sigue igual.
- La lectura ocupada: `TEXTOS.archivo_ocupado`, «Estoy leyendo otro archivo en este momento. Probá de nuevo en unos segundos.», con el dataset, el archivo para bajar y los otros archivos.
  No suma a «Archivos no leídos» ni a `datito_archivos_fallidos`.

## 9. Tests

- Reglas puras: `periodoDe` (años, rangos, «al DD/MM», meses, años futuros, sin año, sin fecha), el orden, `tablaDe`, el control (con y sin año en la pregunta, con la memoria, con el archivo de la persona), los ids cortos, la elección y la redacción tolerantes, `buscarFilas` (plurales, abreviaturas, el orden por peso, el peor caso medido), los sinónimos recortados, las vacías nuevas y la marca nueva y la vieja.
- API, con el doble del modelo y el portal falso: el caso de Directores Generales (el modelo pide el 2025 y se lee el 2026; con «en 2025» se lee el 2025), «Buscar en este» (400, 404, cuenta el cupo, nunca se cambia), `archivos_del_dataset`, la memoria con `recurso_id`, lo que se guarda en `datito_fallidas` y `datito_archivos_fallidos`, la caché con otra `url` o un `modificado` posterior, el catálogo vencido por un dataset aprobado y la lectura ocupada.
- Los tests que fijan el orden por carga (datito-buscador 250 y 259-273, datito-api 1291-1317) cambian a la regla nueva.
- Panel, en el `vm`: la tarjeta reordenada (las filas como lista, abiertas o plegadas con la cantidad, sin celdas vacías; la fuente con los botones, el marcado con `aria-pressed`; «Redactado con IA» solo con la frase del modelo; sin «¿Te sirvió?» en la lectura ocupada), el turno de «Buscar en este» con su «En: …» y su pedido, la memoria con `recurso_id`, el pie y el texto de privacidad.
- Configuración, en el `vm`: el detalle de «Lo que falló», la tarjeta nueva (con datos, vacía y ordenada) y los enlaces solo `https://`.
- En los dos, los escapes de todo texto del servidor (también en `title` y `aria-label`).
- `tests/schema.test.js` con las columnas y la tabla nuevas (la migración corre antes en la base local compartida, la corre la coordinadora).
- Ningún test llama a la API real ni al portal real.

## 10. Despliegue

- Kit contra main cb63ce3: el usuario lo desplegó y lo probó el 03/12 (vuelta a la entrega 1), así que producción ya no tiene las tablas ni el código de la entrega 2.
  La migración primero, después los archivos y Restart. Sin dependencias nuevas.
- Suben su versión: `datito.js` y `datito.css` en `datasets.html` y `dataset.html`, y `datito-config.js` en `configuracion.html`.
- Volver atrás: los archivos anteriores, Restart y, si hace falta, `rollback-mejoras-datito.sql`.

## 11. Lo que queda al implementador

- La lista exacta de abreviaturas y los nombres de las funciones.
- Los nombres de las clases nuevas (con `dt-` en el panel y `dc-` en Configuración; ninguna con `ad-`) y el CSS, siguiendo la maqueta (`~/rpad-notas/datito-mejoras-e1/maqueta/web/css/datito.css`, al final, y `scripts/config-nuevo.css`).
  La maqueta es la referencia visual, no el código: su `datito.js` arma las tres variantes y una API falsa.

## Decisiones de la sesión (03/12/2026)

- El servidor manda en el archivo; el modelo solo consigue uno viejo de la misma tabla si la pregunta nombra ese año.
- Sin año en el nombre, vale el año de carga; un rango vale su último año; «Al 30/09» vale año y mes, y contra un año a secas decide la carga.
- Mis decisiones, aprobadas: un año mayor que el año que viene no cuenta; también cuenta un mes escrito; «la misma tabla» es el mismo nombre sin el período; la repregunta sigue el año y el archivo de la anterior.
- Mejoras elegidas: filas con plurales, buscador más fino, no tirar una buena elección, respaldo con el buscador, otros archivos del dataset, qué archivo y qué se buscó, archivos que no se leen.
- Arreglos elegidos: archivo reemplazado, catálogo al día, lectura ocupada bien dicha.
- «Cómo usamos tus preguntas» suma el archivo y lo buscado.
- El diseño: la variante C (la tarjeta reordenada y el pie compacto), elegida mirando A, B y C en la maqueta.
- Configuración → Datito como en la maqueta.
- Mis decisiones de detalle, aprobadas: el título del dataset lleva a la ficha y el enlace dice «Ver en el portal»; entre gemelos se sigue leyendo el XLSX; «No escribas datos personales.» no se pliega al escribir; la lectura ocupada no lleva «¿Te sirvió?»; «Buscar en este» cuenta como pregunta; ids cortos para los archivos; el catálogo al día sin tocar `aprobarCambio`; sin las columnas en el buscador.

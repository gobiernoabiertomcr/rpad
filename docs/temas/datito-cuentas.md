# Datito: las fichas de los archivos y las cuentas

Datito hace cuentas (contar, sumar, promediar, el mayor y el menor, por categoría y porcentaje) sobre los archivos del portal que tienen una ficha revisada por una persona de administración.
La cifra la calcula siempre el código del RPAD: Haiku solo elige la operación, la columna y los filtros, y escribe una frase con huecos que el código llena.
La ficha dice qué es cada hoja, cada fila y cada columna de un archivo, una vez: después, las cuentas salen solas con los datos de cada día.
Y la pestaña Configuración → «Fichas de Datito», solo para administración, donde se revisan.
El panel, los cupos, el catálogo, los límites y lo que no es una cuenta están en `docs/temas/datito.md`; acá, lo que agregan las fichas y las cuentas.

Historia y motivos, en la spec:
- `docs/superpowers/specs/2026-12-01-datito-fichas-y-cuentas-design.md`

## Archivos

datitoCuentas (puro: el esquema de `plantear`, validar el plan y la frase, calcular la cuenta, formatear la cifra, armar el destacado y «Cómo lo calculé»);
datitoFichas (puro: la forma y su comparación, el borrador, la propuesta de Haiku, validar y adaptar la ficha, la vista de la pestaña, lo que va al modelo, el hermano y el gemelo);
datitoNumeros (puro: cómo se lee un número de un archivo, la única regla de «se lee como número»: la usan el borrador y las cuentas);
datito (el recorrido de una cuenta, `recorrerCuenta`, y las tres operaciones de las fichas: `listarFichas`, `abrirFicha` y `guardarFichaDeDatito`);
datitoDatos (`datito_fichas` y las columnas nuevas de la configuración, el uso y lo que falló);
datitoModelo (`plantear` y `proponer`, con sus reglas);
datitoReglas (el interruptor, los textos fijos, el desempate por el año del nombre, el esquema y la validación de la propuesta);
datitoArchivos (la columna `capa`, `cortado_filas` y `cortado_columnas`, `fuentes`);
datitoController y `routes/index.js` (las tres rutas de las fichas y `cuentas` en la configuración);
datito.js (la tarjeta de una cuenta y la bienvenida), datito-config.js (el renglón «Cuentas» y «El mes») y datito-fichas.js (la pestaña);
database/updates/migracion-datito-cuentas.sql y rollback-datito-cuentas.sql.

## Qué es y quién lo ve

- Una cuenta la ve quien las tiene disponibles (abajo).
  El resto recibe el texto de siempre, «Todavía no hago cuentas…», con el dataset y el archivo.
- Las fichas las ve y las edita solo administración (superadmin, admin o editor: `authMiddleware` y `adminOnly`).
  Revisa una sola persona, sin doble verificación: es un dato del archivo, no un cambio a un dataset.
  Las tres rutas andan con Datito apagado y sin la clave de la API; sin ellas, la ficha se abre igual, sin la propuesta de los nombres.
- Las fichas son configuración, no registro: no se borran solas (ni con la limpieza a demanda de lo que falló).
  Si se borra un dataset, se borran sus fichas (`ON DELETE CASCADE`).
- Cada archivo legible del portal puede tener una ficha, por `recurso_id`: CSV, XLSX y GEOJSON de los datasets activos del catálogo.
  Un ZIP que el portal declara ZIP sigue sin leerse: son shapefiles para bajar.
  Un ZIP de GeoJSON que el portal declara GEOJSON sí, y la ficha elige sus capas.
- Fuera de alcance: cuentas entre archivos distintos (2025 más 2026) o entre datasets, gráficos, exportar el resultado y cuentas armadas con botones.

## El interruptor de las cuentas

- `datito_config.cuentas`: `apagadas`, `piloto` o `publicas`.
  Nace `apagadas`: el público no ve ningún cambio hasta que se revisan fichas, se prueba en Piloto y se pasan a Públicas.
- `cuentasDisponibles` (`services/datitoReglas.js`) las da a quien mira solo si Datito lo está (`disponible`) y, además, las cuentas están en `publicas`, o en `piloto` con una sesión de administración.
  Un estado desconocido o `undefined` es `apagadas`: solo el `true` literal las prende.
- Con Datito en Piloto y las cuentas en Públicas, valen como Piloto: Datito ya es solo para administración.
  La pestaña lo dice y no lo traba.
- `GET /api/datito/estado` suma `cuentas: true|false` para quien mira (con la misma sesión que decide `disponible`); el panel elige el renglón de la bienvenida con el `true` literal.
  Con ellas: «Cuentas con los archivos revisados: sumar, promediar, contar y comparar», con una calculadora; sin ellas, el renglón de siempre, «Las cuentas (sumar, promediar y contar) llegan pronto», con el reloj.
- `PUT /api/datito/config` acepta `cuentas?` además de lo de siempre; lo que no llega no se toca, y la pestaña de Datito la manda en el mismo «Guardar» y solo si cambió.

## El recorrido de una cuenta

Los pasos 1 a 5 de una pregunta no cambian (disponibilidad, cupos, datos personales, candidatos, llamada 1: `docs/temas/datito.md`).
La diferencia está en la llamada 1 y, con `tipo: 'cuenta'`, en `recorrerCuenta` (`services/datito.js`):

1. La llamada 1 marca con `cuentas: true` cada archivo de un candidato cuya ficha está revisada, solo si las cuentas están disponibles para quien mira, y la regla nueva dice «Para "cuenta", preferí un archivo con "cuentas": true.».
   Los estados de las fichas se leen una vez por pregunta (`estadosDeLasFichas`); si no se pueden leer, la pregunta sigue sin las marcas, que son una ayuda para elegir: si una cuenta suma lo decide `leerFicha`.
2. Con las cuentas no disponibles para quien mira, todo sigue como antes: se lee el archivo para mostrarlo y se responde el texto de siempre, sin leer ninguna ficha.
3. El gemelo se decide antes de leer: si el archivo que eligió el modelo no tiene la ficha revisada y hay, en el mismo dataset, uno con el mismo nombre en otro formato (`esGemelo`) y la ficha revisada, se lee ese (con varios, el más nuevo), y es el que se muestra como archivo leído.
   Nunca se leen los dos: dos lecturas en un pedido no entran en los 60 s del panel.
   Un gemelo cargado en el portal antes que el elegido no se usa (el mismo día sí): un XLSX que no se actualizó junto con su CSV daría la cifra de antes, así que se lee el elegido, que sin ficha revisada responde «falta revisarlo».
   Sin ficha revisada, la respuesta muestra siempre el archivo que eligió el modelo, aunque se haya leído el gemelo.
4. Se lee el archivo como siempre (la memoria del proceso, la caché, el candado).
   Si no se puede, «archivo no legible», con el archivo que se intentó leer.
5. Cortado por filas (`cortado_filas`, más de 20.000): «Este archivo es más grande de lo que puedo sumar entero…», sin llamar a Haiku y sin crear una ficha que nunca sumaría.
   Se mira antes que la ficha.
6. La ficha del archivo (`tablaConFicha`):
   - sin ficha: se arma el borrador (o la copia de un hermano, abajo), sin llamar a Haiku, y se responde como sin ficha revisada;
   - con otra forma que la del archivo de hoy: pasa a «Para revisar» con el motivo (una que ya lo estaba conserva el suyo) y se responde como sin ficha revisada;
   - sin revisar o para revisar: queda como está y se responde como sin ficha revisada;
   - revisada y de la forma de hoy: sigue.
   Sin ficha revisada: «Todavía no puedo hacer cuentas con este archivo: falta revisarlo. Te muestro el dataset y su archivo.», con el dataset y el archivo para bajar, sin llamada 2, y suma `cuentas_sin_ficha` al uso del día.
   La escritura de una ficha que falla va a la consola y no cambia la respuesta: la próxima pregunta lo vuelve a intentar.
7. La tabla se suelta antes de plantear: la pregunta se queda solo con la ficha recortada para el modelo (`fichaParaPlantear`) y la columna fija (`columnaFijaDe`).
   Una tabla que no quedó en la caché de la base (no entró, o no se pudo guardar) no admite cuentas: se responde «archivo no legible» antes de pagar la llamada.
   La decisión con su motivo: sin la caché no se la puede volver a pedir después de plantear sin bajar el archivo otra vez, y una segunda bajada en el mismo pedido no entra en los 60 s del panel.
   Por eso un archivo cuya tabla no entra en la caché nunca suma, aunque alguien revise su ficha, y la pestaña no lo avisa.
8. Llamada 2, `plantear`, en lugar de redactar.
   `validarPlan` valida el plan contra la ficha y la pregunta: uno inválido da el respaldo y suma un error, como una salida inválida de siempre; una negativa o una falla del modelo, lo de siempre (503 o respaldo).
9. Con el plan válido, la tabla se vuelve a pedir sin bajar el archivo nunca: de la memoria del proceso o de la caché de la base.
   Si ya no está (la caché venció o se vació en esos segundos, o la base falló), «archivo no legible»: una segunda bajada en el mismo pedido pasaría los 60 s del panel, y es preferible no responder la cuenta a que el panel corte.
   Se vuelve a mirar que no esté cortada por filas y que su forma siga siendo la de la ficha (si cambió mientras se planteaba: «Para revisar» y se responde como sin ficha revisada), y se calcula en la misma vuelta, sin un `await` después de recibir la tabla.
10. Si el control automático de los números o el de los números con punto de miles guardados como texto mandan la ficha a «Para revisar» (abajo), lo mismo: se marca y se responde como sin ficha revisada.
11. `armarCuenta` llena los huecos de la frase y arma el aviso, el destacado y «Cómo lo calculé», con la ficha que vio plantear (para la frase que nombra un filtro que el plan no tiene).
    Respuesta 200 con `tipo: 'cuenta'` y el campo `cuenta`; suma `cuentas` al uso del día.

Lo que se cuenta y lo que se guarda:
- `cuentas` suma cuando hubo ficha revisada y cálculo: un número, los grupos, «ninguna fila» o «falta el filtro».
- Una cuenta que salió (un número o los grupos) no se guarda en `datito_fallidas`: solo se cuenta.
  Todo lo demás se guarda como motivo `cuenta`, con el archivo en `recurso_id` (el que eligió el modelo, o el leído si se usó una ficha revisada y la cuenta no salió o el archivo era muy grande): sin ficha revisada, ninguna fila, falta el filtro, un plan inválido (incluida una frase con huecos desconocidos), el modelo caído, archivo cortado y también si algo tira.
  Una frase que solo falla los controles de la frase con un plan válido no cuenta como inválida: la cuenta sale con la frase del código y no se guarda.
  Con las cuentas apagadas también se guarda, con el archivo: es la demanda que mide la pestaña.
- «Respuestas redactadas con IA» no incluye las cuentas: van en «Cuentas hechas».
- Las dos llamadas de una cuenta suman llamadas y tokens como cualquier otra; la pregunta cuenta para los cupos como cualquier otra, y el peor caso de tiempo no cambia (dos llamadas, 15 s cada una).
- El resultado crudo de `calcularCuenta` (puede traer los nombres de miles de grupos) no sale de `recorrerCuenta`: ni a la respuesta, ni a la base, ni a una caché.

## El cálculo (`services/datitoCuentas.js`)

Una pasada sobre las filas de la tabla, sin cambiarlas (la comparten las preguntas en curso) y sin retenerlas: solo los contadores de la cuenta.

- Entra una tabla de la ficha: las filas de sus hojas (por la columna fija `hoja` o `capa`), menos las que tocan una regla de «Filas que no entran» de esa tabla.
  Las hojas que entran y tienen las mismas columnas forman una tabla, y la hoja es una Categoría más para filtrar o agrupar.
- Los números:
  - todo lo que lee el lector es texto: una celda numérica de un XLSX o un GeoJSON llega con punto decimal; lo de un CSV se lee según el formato de la ficha, que vale solo en un CSV;
  - se sacan `$`, `%` y los espacios;
  - una celda vacía o «-» no tiene dato: no entra y no es una falla; una con dato que no se lee como número queda afuera y se cuenta;
  - las sumas son compensadas (Neumaier) y los montos se redondean a centavos.
- Los filtros:
  - por valor, en una Categoría, un Texto o un Código: igualdad sin tildes, mayúsculas ni espacios de los extremos, con uno o más valores;
  - por año o por mes, sobre la fecha o el período de la ficha;
  - hasta 5 filtros de hasta 10 valores de hasta 60 caracteres cada uno.
- Las operaciones: `contar` (las filas, o los valores distintos de la columna de «Qué se cuenta»), `sumar`, `promediar`, `mayor`, `menor` y `porcentaje` (las filas que cumplen un filtro sobre las que tienen dato en esa columna, con «N de M»).
  - Se suma una columna Número que se suma entre filas o que es un valor de cada fecha; no una que es un promedio o un porcentaje, que sí se promedia (promedio simple, y «Cómo lo calculé» lo dice) y de la que se busca el mayor y el menor.
  - El mayor y el menor dan el valor y lo que dice la columna que nombra cada fila; con empate, los primeros dos nombres y «y N más».
  - Por categoría (contar, sumar o promediar): de mayor a menor, hasta 10 grupos y el resto en uno; las filas sin valor quedan afuera y se dice cuántas.
- **No se suma entre fechas**: con una columna «No: es un valor de cada fecha» (el plantel de cada corte), toda operación usa solo las filas de la fecha más nueva de las que quedan después de los filtros (con «en 2025», el último corte de 2025), y la respuesta la nombra.
  Alcanza a la columna de la cuenta y, en contar y porcentaje, a una tabla que tiene una columna así y una fecha.
  El corte es el más nuevo con un valor que se lee en la columna de la cuenta: un último corte todo en «-» no deja la cuenta sin filas, y «Cómo lo calculé» dice «la más nueva con dato».
  Lo que pide comparar totales de cada fecha («¿cuándo hubo más empleados?») responde la cuenta de la fecha más nueva y lo dice.
- **Se filtra siempre**: una Categoría que tiene que tener un valor para que la cuenta tenga sentido (el cargo en una elección).
  - Con una sola columna así sin valor en la pregunta, contar, sumar y promediar sin agrupar van por cada valor, como una cuenta por categoría, con la frase del código (con dos columnas así sin valor, la cuenta pide el valor de la primera).
  - Con dos o más valores en el plan, por cada uno de esos valores (si otra columna así quedó sin valor, pide el valor de la primera de las dos: «falta el filtro»).
  - Con otra operación o agrupando por otra columna: el texto fijo «Para esa cuenta necesito saber <columna>. Puede ser: <hasta 5 valores>…», sin calcular (el cálculo trae hasta 10 valores; el texto nombra 5 y, con más, «entre otros»).
  - Repartida entre más de un valor, esa cuenta no tiene total ni destacado: los valores no se juntan, y queda solo la tabla (con un solo valor en las filas sí tiene).
  - Si ninguna fila pasó los filtros, la respuesta es «ninguna fila» y no «falta el filtro»: pedir un valor de una columna cuando ninguna fila cumple lo demás sería peor.
- **El control automático**: si más de 1 de cada 10 filas con dato de la columna de la cuenta no se lee como número, la cuenta no sale, la ficha pasa a «Para revisar» («Muchas filas de <columna> no se leen como número») y se responde como sin ficha revisada.
  Se mide sobre todas las filas de la tabla que pasan las reglas de la ficha, sin los filtros de la pregunta ni el corte de fecha: manda a revisar el archivo entero, y una pregunta de cuatro filas con una sin número no puede hacerlo.
  Con menos, la cuenta sale y «Cómo lo calculé» dice cuántas quedaron afuera.
- **Los números con punto de miles guardados como texto**: fuera de un CSV, si en esas mismas filas la columna de la cuenta tiene alguna celda con punto de miles («12.345») y ninguna con punto decimal («7.5»), la cuenta no sale, la ficha pasa a «Para revisar» («<columna> tiene números con punto de miles guardados como texto: hay que corregir el archivo») y se responde como sin ficha revisada.
  La regla es la de `formatoDe` del borrador para un CSV.
  El lector da todo como texto: una celda numérica llega sin punto de miles («12345»), así que se miran todas las celdas.
  Lo evita cualquier otra celda con punto decimal (con menos o más decimales, mayor que 999 o que empieza con «0.»); alcanza, en cambio, un solo decimal de tres cifras entre enteros (12, 5 y 1.375) para mandar a revisar una columna que estaba bien: es raro y cae del lado seguro.
  La decisión con su motivo: un XLSX o un GeoJSON que guarda «12.345» como texto se leería como 12,345, mil veces menos, sin que el control lo note (todas las celdas se leen), y la pestaña no tiene cómo decirlo fuera de un CSV.
- La ficha puede no alcanzar para una cuenta: un CSV con una columna Número sin formato («Falta elegir el formato de los números de <columna>») o una columna que no se suma entre fechas sin la fecha de la tabla («Falta elegir la fecha o el período: <columna> no se suma entre fechas»): también «Para revisar» y sin ficha revisada.
- Ninguna fila después de los filtros: «No encontré filas que cumplan eso en este archivo.», con «Cómo lo calculé» abierto, para que se vea qué se buscó.
- `calcularCuenta` exige `formatoDelArchivo` y tira un `TypeError` sin la tabla, sin la tabla de la ficha que nombra el plan o sin el formato: es un error del código, no de quien pregunta.

### El plan y la frase

`plantear` devuelve `{ tabla, operacion, columna, agrupar_por, filtros, fecha, porcentaje_de, frase }`, con forma fija (`ESQUEMA_PLANTEAR`: objeto cerrado, sin `maxLength`, los topes van en las descripciones y los controla el código).
- Recibe la pregunta, `hoy` (la fecha de Argentina, para «este año» y «el año pasado»), la memoria, el dataset como redactar, el archivo y la ficha recortada: por tabla, sus hojas, cada fila es, qué se cuenta, la columna que nombra cada fila, la fecha con su primera y última, y por columna el nombre, el tipo y «Qué es»; en un Número, la unidad y si se suma; en una Categoría, si se filtra siempre y hasta 40 valores más frecuentes de hasta 60 caracteres.
  Los valores y las fechas salen de las filas que entran por las reglas de la tabla.
  En una tabla de varias hojas, la hoja (o la capa) va primero, como una Categoría.
- Esfuerzo bajo, tope de salida de 2048 tokens, 15 s, sin reintentos, como redactar.
- `validarPlan` (el plan inválido es el respaldo): la tabla existe, las columnas existen en esa tabla con su nombre exacto y su tipo admite la operación (sumar, una Número que se suma o que es un valor de cada fecha; agrupar, una Categoría y solo al contar, sumar o promediar; el porcentaje lleva su filtro y las demás operaciones no), y la frase no tiene huecos desconocidos.
  Un valor de un filtro que no está en la columna no invalida el plan: da «ninguna fila».
  Con `contar`, si la pregunta nombra la unidad de una columna Número de la tabla que se suma («Sí» o «No: es un valor de cada fecha») y no nombra la primera palabra de lo que se cuenta ni de lo que es cada fila, el plan no sirve: «¿Cuántas castraciones se hicieron?» contaría los registros mensuales en vez de sumar las castraciones.
  De lo que se cuenta y de cada fila alcanza la primera palabra, sin artículo (un, una, el, la, los, las): «¿Cuántas obras hay de más de 100 metros?» nombra «obras de pavimento»; de la unidad, el nombre entero.
  Las unidades de una o dos letras («m», «kg») no se miran: «m» y «mes» se confundirían.
  Se compara por palabras enteras, sin tildes ni mayúsculas, aceptando el plural simple («s» o «es») solo en palabras de tres letras o más; sin la pregunta no se mira.
- La frase tiene los huecos `{resultado}` (obligatorio, salvo por categoría, donde no va), `{fecha}` (la fecha que se tomó) y `{fila}` (lo que nombra la fila del mayor o el menor).
  `validarFrase` mira el texto (hasta 300 caracteres, sin huecos desconocidos), los huecos que corresponden a la operación, los números, el año y el mes; `armarCuenta` mira lo que depende del resultado.
  Una frase solo se usa si pasa las dos:
  - cada número suelto está en la pregunta o en los valores de los filtros que están en las filas de la cuenta, o es el año del plan; un año de la frase es el año del plan y, sin año en el plan, el de un valor de un filtro;
  - lo que sigue a `{resultado}` es el final, la puntuación o un conector (de, del, en, por, entre, con, al, a, y, o, que, para, sobre, desde, hasta, según, durante, sin): la cifra ya lleva su unidad, y «{resultado} pasajeros» daría «1.234 pasajeros pasajeros»;
  - saltando puntuación, conectores y artículos, la palabra que sigue a `{resultado}` no es la primera de la unidad de la columna (al contar, la de «Qué se cuenta» en plural), en singular o en plural: «{resultado} de pasajeros» y «{resultado} (pasajeros)» también la repetirían; «{resultado} en total» y «{resultado} en 2025» valen;
  - no nombra un mes que el plan no tomó (sin mes, la cuenta es de todo el año); antes de buscar meses se sacan de la frase los valores de los filtros enteros («25 de Mayo» no habilita «mayo» suelto), y no cuentan las palabras de la columna de la cuenta (una tabla ancha puede sumar la columna «Marzo»);
  - con una fecha tomada (`armarCuenta`), nombra `{fecha}`; y los huecos se pueden llenar con el resultado;
  - sin un corte de fecha (`armarCuenta`), no dice «hoy», «ahora», «actualmente», «en la actualidad», «actual», «actuales», «vigente» ni «vigentes»: sin él, la cuenta es de todas las fechas;
  - no nombra un valor de una Categoría de la tabla que vio `plantear` y el plan no filtra (`armarCuenta`, con las mismas excepciones que los grupos, después de sacar los valores de los filtros y del porcentaje y el año y el mes del plan): «En el barrio Centro hay {resultado}.» con un plan sin filtros publicaría las paradas de todo el archivo como las de Centro;
  - ningún valor de un filtro (ni del porcentaje) falta en las filas de la cuenta (`armarCuenta`, abajo: el aviso);
  - por categoría (`armarCuenta`), no nombra ningún grupo, de todos los que hay y no solo de los 10 que se muestran; se exceptúan los nombres de una letra y las palabras comunes («de», «la», «en», «este»…), y el valor de un filtro solo si hay un único grupo, el filtro del plan es de la columna que agrupa y tiene un solo valor (`valores.length === 1`), y ese valor está en alguna fila.
    Con dos o más grupos, ni siquiera el valor de un filtro: una comparación entre grupos («A tuvo más que B») la tiene que calcular el código, y una que no calculó llegaría al público con la cifra del código al lado; por eso la excepción es tan angosta y no se «simplifica» a «los valores de un filtro».
    Tampoco se la «simplifica» a «el filtro deja un solo valor encontrado»: un filtro de dos valores con uno solo en las filas deja un grupo, y la frase lo compararía con el que no está.
- Los números escritos en palabras («más de mil») no los mira ninguna guarda: los cubre la regla del modelo de no escribir cifras.
- Una frase que no sirve con un plan válido no rompe la cuenta: sale con la frase del código («Son 24 líneas de colectivo.», «La suma de X en 2024 da Y.»), que nombra el período del plan, y `redactado_por_ia: false`.
  La decisión con su motivo: el modelo escribe la frase sin conocer el resultado, y una frase que nombra un mes, un grupo o un «hoy» que la cuenta no tomó publicaría algo falso con la cifra del código al lado.
- La fecha relativa se resuelve con `hoy`: «este año» y «el año pasado» son un año de 4 cifras; un mes sin año es el más reciente de ese mes que tenga la tabla (su `ultima`), y el año resuelto queda siempre en el plan, así que aparece en la respuesta y en «Cómo lo calculé»: el modelo no elige un año a ciegas.
- Reglas para el modelo, además de las de redactar: «contar» cuenta lo que dice "se_cuenta", y lo que mide una columna que se suma se suma (con el ejemplo de las castraciones); nunca escribir una cifra, una fecha ni un nombre de fila que pongan los huecos; los valores de los filtros tal como figuran en la ficha, y uno de la pregunta que no está entre los más frecuentes, como lo escribió el vecino, nunca cambiado por uno parecido; si la pregunta no se puede responder con esta ficha, la cuenta más cercana (o `contar` sin filtros) y decirlo en la frase.

## La respuesta de una cuenta

La forma de siempre de `/preguntar` más `cuenta`, que es null salvo en una cuenta que salió y en «ninguna fila» (que trae `cuenta` con `como` y `abierto: true`).
`filas` es null: una cuenta no muestra filas sueltas.
`archivo` es el que se leyó (el gemelo, si se usó) y se ofrece para bajar; con «sin ficha revisada» es siempre el que eligió el modelo.
Todo texto lo arma el servidor (`armarCuenta`) y el panel lo imprime escapado.

`cuenta` es `{ resultado, aviso, destacado, grupos, resto, como, abierto }`:
- `resultado`: la cifra ya armada («574.212 pasajeros»), o null en una cuenta por categoría;
- `aviso`: con un filtro (o el del porcentaje) que tiene algún valor que no está en las filas que entraron en la cuenta y la cuenta igual salió, el texto que lo dice; null en todo lo demás:
  - de cada valor se mira si está en la columna, en alguna fila que entra por las reglas de la ficha (antes de los otros filtros, del período y del corte), y si está en las filas que entraron en la cuenta (después de todo, también del corte de lo que no se suma entre fechas);
  - uno que no está en la columna: «Km 3 no figura en el archivo: la cuenta es solo de Centro.»; con varios, «Km 3 y Km 5 no figuran en el archivo: …»;
  - uno que está en la columna pero no en las filas de la cuenta (no está junto con otro filtro, con el período o en el corte que se tomó): «Droguería no tiene filas que cumplan lo demás: la cuenta es solo de Farmacia.»; con varios, «Droguería y Mayorista no tienen filas que cumplan lo demás: …»;
  - con varios encontrados, «…: la cuenta es solo de Centro y Km 8.»; un filtro con valores de los dos casos lleva una oración por caso, cada una con su «la cuenta es solo de …», y con más de un filtro así, las de cada uno, una detrás de la otra;
  - los que no figuran, como los escribió el plan; los que no tienen filas y los encontrados, como figuran en el archivo (la escritura más frecuente);
  - un porcentaje sin ningún valor en las filas de la cuenta («0 de M») termina cada oración en el punto, sin «la cuenta es solo de …»: no hay de qué es la cuenta;
  - una fila que cumple lo demás pero no entra en la cuenta (sin número, sin el grupo) no cuenta como fila de su valor;
  - con ningún valor encontrado de un filtro, ninguna fila entra: «No encontré filas…», como siempre;
  - la decisión con su motivo: «no figura en el archivo» de un valor que sí figura sería una frase falsa a la vista, y un valor de un corte viejo no está en la cifra del corte que se tomó;
- `destacado`: `{ cifra, unidad, detalle }`, o null (en «ninguna fila» y en una cuenta repartida por una columna «Se filtra siempre» con más de un valor):
  - `cifra`, sola y formateada («574.212», «34,5 %»); en una cuenta por categoría, el total de la misma cuenta sin agrupar: en contar, la suma de los grupos; en contar distintos, los distintos de todas las filas (un mismo valor puede estar en varios grupos, y el detalle empieza con «sin repetir»); en sumar, la suma de todas las filas; en promediar, el promedio de todas las filas, nunca el de los promedios;
  - `unidad`: en contar, el plural de «Qué se cuenta» (con 1, el singular sin el «un» o «una»); en las otras, la unidad de la columna; en un porcentaje, null;
  - `detalle`: lo que corresponde unido por «, »: los valores de cada filtro que están en las filas de la cuenta, como figuran en el archivo («Farmacia»; los de un filtro, con «o»: «Farmacia o Droguería»), el período del plan («en 2025», «en marzo de 2025»), el corte («al 30/09/2026»), «336 de 975 con dato», las filas de los distintos, la fila del mayor o el menor, «en 62 grupos por barrio»;
  - sin filtros, sin fecha, sin corte y sin una fila que lo nombre, «en todo el archivo» al final («Felino, en marzo de 2025»; «Permanente, al 30/09/2026»; «en 62 grupos por barrio, en todo el archivo»);
  - no entran el filtro de la columna que agrupa (lo muestran los grupos) ni el del porcentaje (es el numerador: lo dice la frase), y con un filtro que coincide a medias, solo los encontrados;
- `grupos`: `{ columna, valor, filas: [{ nombre, valor }] }` o null, de mayor a menor, hasta 10; `resto`: `{ cantidad, valor, texto }` o null, con `texto` el renglón de debajo («Y 52 más, que suman 553 paradas de colectivo.», «Y 1 más, que suma …» o, sin valor, «Y 52 más.»);
- `como`: «Cómo lo calculé», `[{ rotulo, texto }]`, plegado salvo con `abierto`, en este orden:
  - Archivo (con su formato y la fecha de carga en el portal) y Hoja o Capa (en plural si son varias);
  - Cuenta («Sumé X», «Conté los valores distintos de Y», «Busqué el mayor Z»); en un porcentaje con un valor que falta, marcado como en el aviso: «Conté las filas con refugio Si o Tal vez (Tal vez no figura en el archivo): …»;
  - Filtros (o «Ninguno»; con el corte de fecha y por qué); un valor que falta, marcado como en el aviso: «barrio: Centro o Km 3 (Km 3 no figura en el archivo)», «tipo: Farmacia o Droguería (Droguería no tiene filas que cumplan lo demás)»; con los dos casos, separados por «; »;
  - Filas («Entraron 12 de 309.» y lo que quedó afuera y por qué: filtros, otra fecha, reglas de la ficha, sin dato, sin número), Aclaración (la de la ficha, si tiene) y Ficha («Ficha revisada el 28/11/2026», sin el nombre de quien la revisó: es la página pública);
- las cifras van con punto de miles y coma decimal, con la unidad después; un porcentaje con un decimal; un monto en pesos a centavos; lo demás, hasta 2 decimales sin ceros de más.
  Una fecha `AAAA-MM-DD` del archivo se escribe `dd/mm/aaaa`; en la fila del mayor o el menor (el hueco `{fila}`, el detalle y la frase del código), un `AAAA-MM` exacto va con el mes en palabras («2018-07» → «julio de 2018»); cualquier otra forma, tal cual figura.

El panel: la frase, el aviso debajo (`.dt-cuenta-aviso`, escapado; discreto, el texto dice todo sin depender del color), el destacado (la cifra grande, su unidad y el detalle, con un espacio entre los tres para el lector de pantalla y el copiado; sin `destacado`, sin recuadro), la tabla de los grupos siempre a la vista (en el teléfono, una línea por grupo) y «Cómo lo calculé» en un `<details>`.
La memoria guarda la frase ya llena, como guarda el texto.
La marca de «¿Te sirvió?» y su «No» no cambian.

## La ficha de un archivo

Una por `recurso_id`, en `datito_fichas`.
`version: 1`; la forma y los textos de abajo son un contrato entre `datitoFichas.js`, la pestaña (que copia los topes, los mensajes y el agrupado de las hojas, atados por tests de paridad) y las cuentas.

### La forma del archivo

- La forma es la lista de hojas (o capas) del archivo, en su orden, cada una con sus columnas (las que tienen algún dato en esa hoja o solo el encabezado, sin la fija `hoja` o `capa`), en su orden: `{ hojas: [{ nombre, columnas }] }`, con `nombre` null en un CSV o un GeoJSON suelto.
  Una hoja abierta pero vacía no cuenta: así un XLSX con hojas vacías tiene la forma de su CSV gemelo y una hoja vacía no manda a «Para revisar».
- `mismaForma` compara la cantidad de hojas y las columnas de cada hoja, en su lugar y en su orden, y los nombres de las hojas solo cuando las columnas de esa hoja se repiten en otra hoja de la misma forma.
  La decisión con su motivo, para no «arreglarla» en ningún sentido:
  - no comparar el nombre de una hoja que es única permite que una hoja que se llama como el año («2026» y después «2027») no impida copiar la ficha, y que un XLSX de una hoja y su CSV gemelo tengan la misma forma;
  - comparar el nombre de las hojas con las mismas columnas evita que un cambio de orden entre ellas (Gastos_A, Gastos_B y Gastos_Total) haga sumar por el lugar una hoja que no es: eso pasa a «Para revisar».
- La ficha nombra las hojas por su lugar en la forma; la pestaña muestra el nombre que tienen hoy.
- Un archivo de más de 30 hojas, o cuya forma pasa 60.000 bytes en JSON, no puede tener ficha (`formaQueEntra`): `forma` es un TEXT de 64 KB, y para ese archivo no hay borrador ni cuentas.
  Tampoco uno cortado por filas, uno sin hojas con columnas o con un id de recurso de más de 64 caracteres.
- Una ficha guarda la forma, no los datos, ni la fecha de carga, ni el tamaño: por eso una actualización con la misma forma no pide nada.

### Qué dice

Primero, qué hojas (o capas) entran; después, por cada **tabla** (las hojas que entran con las mismas columnas, en cualquier orden):
1. `hojas`: los lugares de la forma.
2. `cada_fila`: singular y plural («un recorrido» / «recorridos»).
3. `se_cuenta`: `{ tipo: 'filas' | 'distintos', columna, una, varias }`: las filas, o los valores distintos de una columna («una línea de colectivo» / «líneas de colectivo»).
4. `columna_nombre`: la columna que nombra cada fila, para «el mes con más pasajeros» (opcional).
5. `fecha`: ninguna, `{ tipo: 'columna', columna }` (una de Fecha o período) o `{ tipo: 'anio_mes', anio, mes }` (columnas de año y, si hay, de mes, que son Códigos: varios archivos solo traen `anio`).
   Sirve para filtrar por año o por mes y para tomar la fecha más nueva de lo que no se suma entre fechas.
6. `reglas`: hasta 10 de «Filas que no entran», `{ columna, condicion: es | no_es | contiene | vacia, valor }`.
   Valen también para los datos nuevos del archivo, y solo para su tabla (una regla «nivel no es Partida parcial» sirve para los gastos y vaciaría los ingresos de otra tabla).
7. `columnas`, una por una: `tipo` (Texto, Categoría, Número, Fecha o período, o Código: no se suma, como un año, un id, un CUIT, un teléfono o una latitud), `que_es` (una línea para Haiku, opcional); en un Número, `se_suma` (`si`, `no_fechas` o `no_promedio`), `unidad` y, en un CSV, `formato` (`punto`, «1234.56», o `coma`, «1.234,56»); en una Categoría, `se_filtra_siempre`.
8. `aclaracion`: una línea para el vecino, que sale en «Cómo lo calculé» (opcional).
- Las marcas dicen de dónde salió un texto: `origen` (los nombres de la fila y de lo que se cuenta) y `unidad_origen`, solo `ia` («Propuesto por IA»); `que_es_origen`, `ia` o `diccionario` («Del Diccionario del archivo»).
- Topes (`TOPES_DE_LA_FICHA`, que vive en `services/datitoReglas.js` y `services/datitoFichas.js` reexporta: la pestaña y su test de paridad lo buscan en `datitoFichas`, y datitoReglas no puede importar de datitoFichas): textos de 120 caracteres, «Qué es» de 200, la aclaración de 300, 10 reglas por tabla; todos contados con `Array.from`.

### El borrador

- Lo arma el código con el archivo leído (`armarBorrador`), sin IA:
  - las hojas que entran: afuera las de texto por su nombre (aviso, diccionario, control…) y las vacías; en un libro con alguna hoja con un Número, afuera las que no tienen ninguno; en un ZIP de GeoJSON, de cada grupo de capas con las mismas columnas, solo la que junta a las demás (la que tiene tantas filas como las otras juntas), si la hay; con una hoja que repite a otras en un libro, la persona elige y la pestaña avisa;
  - el tipo de cada columna: un Código por su nombre (`id`, `anio`, `mes`, `cuit`, `telefono`, `latitud`…, el año y el mes solo como primera palabra del nombre) o por sus valores (con cero adelante, o enteros de largo fijo de 8 cifras o más); un Número si casi todas sus celdas con dato se leen como número (9 de 10, el mismo borde del control automático); una Fecha o período (`AAAA-MM-DD`, `AAAA-MM`, `dd/mm/aaaa`, y las fechas de Excel, que el lector ya pasa a `AAAA-MM-DD`); una Categoría con pocos valores distintos que se repiten; si no, Texto;
  - el formato de los números de un CSV (coma si hay más valores que solo se leen con coma que con punto; si ninguno decide y hay «12.345», coma: leído con punto daría mil veces menos sin que el control lo note);
  - «No: es un promedio o un porcentaje» por el nombre (porcentaje, promedio, tasa, índice…) y «No: es un valor de cada fecha» si la fecha es una de corte con más de un valor; si no, «Sí»;
  - una regla «contiene total» por cada Categoría o Texto con alguna fila de total o subtotal y no todas;
  - los «Qué es» de una hoja «Diccionario», si el archivo la trae.
- Se arma la primera vez que alguien abre esa ficha en Configuración o la primera vez que alguien pide una cuenta sobre el archivo.
  No se arma para todos los archivos de una vez: el hosting no aguanta bajar cientos de archivos juntos.

### La propuesta de Haiku

- `proponer` es la tercera llamada de Datito, solo desde Configuración, con la clave de siempre y el mismo modelo (tope de salida de 2048, 15 s, sin reintentos): propone el singular y el plural de cada fila y de lo que se cuenta, «Qué es» y la unidad de cada columna.
  Los nombres y la unidad, de hasta 5 palabras: van en una frase de Datito («una cantidad de agentes por jurisdicción, tipo de planta y fecha de corte» no sirve).
  No propone tipos, reglas ni hojas: eso lo deduce el código.
  Recibe el título y la descripción del dataset, el nombre del archivo y, por tabla, sus columnas con su tipo y 3 ejemplos de valores (pueden traer nombres de un listado publicado: todo lo publicado es público).
- La respuesta va por tablas, en el orden de `ficha.tablas`: `{ tablas: [{ cada_fila: { una, varias }, se_cuenta: { una, varias }, columnas: [{ nombre, que_es, unidad }] }] }`.
  `validarPropuesta` descarta la propuesta entera ante una tabla de menos, una columna que no está o repetida, o un texto que pasa su largo.
- `aplicarPropuesta` copia solo donde la ficha tiene el valor por defecto («una fila» / «filas», un «Qué es» vacío, una unidad vacía), con la marca `ia`.
- Se pide una vez por ficha, al abrirla, y solo para el borrador del código como lo dejó el código (`tocaProponer`): sin una propuesta previa, sin revisar, que no sea la copia de un hermano (sus nombres ya los revisó una persona) y que nadie haya guardado desde la pestaña.
  `guardarPropuesta` repite esas condiciones en el `UPDATE`: una propuesta que llega tarde nunca pisa un «Guardar», y una revisada con nombres que nadie miró no suma.
- Suma su llamada, sus tokens y, si falla o no sirve, un error al uso del día; no cuenta para los cupos, y con Datito apagado no se llama (apagado es ninguna llamada al modelo).
  Sin la clave, o si falla, el borrador queda con «una fila» / «filas» y sin «Qué es», y la pestaña lo dice (`aviso_ia`); se vuelve a intentar al abrirla de nuevo.
- El SDK se carga solo cuando va a llamar a `proponer` (`cargarModelo`): abrir una ficha que no lo necesita, la lista y el guardado no lo cargan.
  La tabla no se retiene mientras se espera a Haiku.

### Los estados

- **Sin ficha**: el archivo nunca se leyó para una ficha (no es un estado de la base).
- **Sin revisar** (`sin_revisar`): hay borrador, o alguien la guardó sin marcarla.
- **Revisada** (`revisada`): alguien de administración tocó «Marcar revisada»; queda quién y cuándo.
  Solo esta suma.
  Una ficha nunca nace revisada: `crearFicha` no la crea.
- **Para revisar** (`para_revisar`), con su motivo (hasta 300 caracteres, sin punto final, que arma el servidor):
  - «Cambió: columna nueva X; ya no está Y; hoja nueva Z» (tres cambios y «y N cambios más»); entre las hojas que repiten sus columnas, los nombres se comparan como conjuntos: «hoja nueva Z», «ya no está la hoja Y», «las hojas cambiaron de lugar», y «hoja Y ahora se llama Z» solo en un mismo lugar, si Y ya no está y Z no estaba (por lugar, diría «hoja 2026 ahora se llama 2027» de un libro que suma 2027 y saca 2024);
  - «Copiada de <archivo>: revisala y marcala»;
  - «Muchas filas de <columna> no se leen como número», «<columna> tiene números con punto de miles guardados como texto: hay que corregir el archivo», «Falta elegir el formato de los números de <columna>» o «Falta elegir la fecha o el período: …» (las cuentas).
- «Guardar» deja la ficha «Sin revisar», también si estaba revisada: el archivo deja de sumar hasta «Marcar revisada».
  La decisión con su motivo: lo que se guarda puede cambiar lo que se suma, y una ficha nunca debe sumar con cambios que nadie marcó como revisados.
  La ficha lo avisa al lado de los botones.
- Marcarla revisada pide más que guardarla (`faltasParaMarcarRevisada`, 400 por campo): la fecha o el período si alguna columna no se suma entre fechas, y el formato de los números de cada Número en un CSV.
  Sin eso el control volvería a mandarla a «Para revisar» en cada pregunta.
  Al marcarla se sacan las marcas «Propuesto por IA»; la del Diccionario queda, porque no es una propuesta que espera revisión: dice de dónde salió el texto.
  La pestaña la saca igual cuando la persona reescribe «Qué es» (el texto ya no es el del Diccionario), como saca «Propuesto por IA» de lo que la persona cambia.
- Quien la guardó o la revisó se muestra por su nombre en la pestaña, nunca en la página pública.

### Cuando el portal cambia el archivo

- Un archivo reemplazado con el mismo recurso: si la forma es la misma, la ficha sigue valiendo y las cuentas salen con los datos nuevos; si cambió, pasa a «Para revisar» con el motivo y ese archivo no suma.
  Se compara en cada lectura para una cuenta y al abrir la ficha.
  Un archivo reemplazado con el mismo recurso se sirve de la caché hasta 24 horas.
- **El hermano**: un recurso nuevo en el dataset (el de 2027 al lado del de 2026) con la misma forma que un archivo del mismo dataset con ficha revisada recibe una copia de esa ficha, «Para revisar» con «Copiada de…» y `copiada_de`; un clic de administración y suma.
  Con varios hermanos revisados con la misma forma, el de carga más nueva (el mismo desempate de siempre).
  Solo cuentan los hermanos que siguen en el catálogo.
  El formato de los números de un CSV viaja solo entre dos archivos del mismo formato (un XLSX no lo lleva): al copiar a un CSV, los `formato` que quedan vacíos toman los del borrador del archivo de hoy.
- **El gemelo** (el mismo nombre en otro formato: el CSV y el XLSX de un listado): una cuenta sobre un archivo sin ficha revisada se hace con su gemelo revisado, que es el que se muestra.
- **`adaptarFicha`**: al abrir una ficha cuya forma cambió se arma una ficha sobre el borrador de hoy, sin guardarla (la guarda una persona con «Guardar» o «Marcar revisada»), con lo que la anterior decía de lo que sigue estando.
  - Cada hoja de hoy se reconoce entre las de antes por su nombre y sus columnas, en cualquier lugar: si no aparece, por sus columnas cuando la coincidencia es única; si no, por el nombre solo (único de los dos lados y con al menos una columna en común); y una última hoja suelta de cada lado con una columna en común se empareja solo para los nombres.
  - La decisión de la persona de qué hojas entran (adentro o afuera) se toma solo de una hoja reconocida con las mismas columnas: si sacó una hoja que repite a otras, ni un cambio en otra hoja ni una hoja nueva adelante la vuelven a meter, y la suma no se duplica.
  - Los nombres y lo de cada columna que sigue estando se toman de la tabla anterior donde estaba esa hoja, nunca de la tabla del mismo lugar.
  - Una forma guardada que no es una forma válida se trata como null, sin 500, en abrir y en el recorrido público.

## La pestaña Configuración → «Fichas de Datito» (`datito-fichas.js`)

- La sexta pestaña de `configuracion.html`, que viaja como `#fichas`; solo administración.
  `usuarios.js` conoce la vista `fichas` y llama a `cargarFichas` al mostrarla: la pestaña pide la lista cada vez que se abre.
  En el teléfono, la pestaña activa se trae a la vista en la barra (`traerLaPestanaALaVista`).
- Al cargarse solo declara (`tests/datito-fichas-frontend.test.js` la carga en un `vm`).
  Va al final de los scripts, después de `datito-config.js`: los nueve scripts de la página comparten el nivel superior, y un nombre repetido rompe el segundo script entero.
  Sus estilos (`.df-`, y los `.dc-` de la pestaña de Datito) están en el `<style>` de `configuracion.html`: la página no carga `css/datito.css`, que es solo del panel de Datasets y del detalle.
  Escucha solo dentro de `#vista-fichas`, con sus propios atributos `data-df-*`; los ids y las clases que arma empiezan con `df-` (ninguno con `ad-`); `#fichas-anuncio` es la única región viva.
- A la izquierda, la lista; a la derecha, la ficha elegida, en la página (maestro y detalle).
  En lo ancho abre la primera ficha de la lista; en el teléfono, la lista y, al tocar un archivo, la ficha con «Volver a la lista».
  Antes de abrir otra con cambios sin guardar, pide confirmación.
- La lista: todos los archivos legibles de los datasets activos del catálogo, con el título del dataset, el formato, el estado y las pedidas de los últimos 90 días.
  Filtros en chips (con su cantidad, que manda el servidor): «Pedidas sin ficha» (no revisadas, con al menos una pedida), «Para revisar», «Revisadas» y «Todas»; abre en «Pedidas sin ficha» si hay, y un buscador por archivo o dataset.
  «Pedidas» son las preguntas de cuentas de `datito_fallidas` con ese `recurso_id` en la misma ventana de 90 días de «Lo que falló»: si alguien borra una, deja de contar.
  Lo que se pidió antes de las fichas no tiene archivo y no cuenta.
- La ficha: la cabecera (archivo, formato, dataset, fecha de carga, filas leídas, hojas o capas, pedidas, el estado con su motivo, y quién y cuándo la revisó), las secciones de arriba numeradas y, al pie, «Guardar» y «Marcar revisada».
  Con varias tablas, una pestaña por tabla («Estás revisando la tabla de las hojas…»).
  Las categorías muestran sus valores más frecuentes con su cantidad, juntados sin tildes ni mayúsculas; «Así lo dice Datito» muestra cómo queda la frase con el singular y el plural; lo que propuso Haiku lleva «Propuesto por IA» hasta que alguien lo cambie o la marque revisada.
  Una hoja que la persona suma a las que entran y no tenía tabla nace con las columnas como Texto: el tipo lo deduce el servidor solo en el borrador, acá lo elige la persona.
  Marcar o desmarcar una hoja reagrupa las tablas con lo último que escribió la persona, y una tabla que desaparece al desmarcar su única hoja se recuerda con eso: vuelve así al marcarla otra vez.
  Tocar la ficha que ya está abierta la muestra con lo escrito, sin volver a pedirla; «Volver a abrir la ficha» sí la pide.
  Mientras se guarda, abrir otra no hace nada y lo dice en la región viva.
- Los errores del PUT se muestran por campo y el foco va al primero; un 409 («El archivo cambió en el portal: volvé a abrir la ficha.») queda a la vista en la ficha.
  Los dos botones se deshabilitan hasta la respuesta.
- La pestaña avisa antes de mandar con copias del servidor (topes, mensajes, opciones de cada lista, agrupado de las hojas), atadas por paridad: el servidor valida igual.
  Los estados, las cantidades, los motivos, los avisos, los ejemplos y los valores se imprimen tal cual, escapados.
- Con las cuentas, `datito-config.js` suma el renglón «Cuentas» (Apagadas, Piloto o Públicas, con «Piloto: solo administración con la sesión iniciada. Sin ficha revisada, ningún archivo suma.»), «Cuentas hechas» y «Cuentas sin ficha» en «El mes», y en «Lo que falló» el nombre del archivo de una cuenta entre paréntesis.
  `GET /api/datito/config` suma `cuentas` y, en cada fallida, `recurso_id` y `archivo`: el nombre sale del catálogo guardado, sin pedir el portal, porque un GET de la configuración no puede esperar los 10 s del portal.

## La API de las fichas

Las tres con `authMiddleware` y `adminOnly`; ninguna escribe en la base compartida desde `tests/permisos.test.js`.
Un error inesperado es un 500 con un mensaje fijo por operación; un `recurso_id` que no es un archivo legible de un dataset activo, 404 en JSON.
- `GET /api/datito/fichas`: `{ archivos: [{ recurso_id, nombre, formato, dataset_id, dataset_titulo, cargado, estado, motivo, pedidas, revisada_at }], cantidades: { pedidas_sin_ficha, para_revisar, revisadas, todas } }`, de más a menos pedidas y después por dataset y archivo.
  Lee el catálogo (el guardado, o el del portal si venció) y la base; ningún archivo.
- `POST /api/datito/fichas/:recurso_id/abrir`: lee el archivo (la caché, el candado), crea la ficha que falta (el borrador o la copia de un hermano), pasa a «Para revisar» la que tiene otra forma y, si toca, pide los nombres a Haiku.
  Devuelve `{ recurso_id, nombre, formato, dataset_id, dataset_titulo, cargado, filas, ficha, forma, vista, estado, motivo, revisada_por, revisada_at, propuesta_ia, aviso, aviso_ia }`.
  `vista` son, por hoja, de cada columna (no solo de las Categorías) 3 ejemplos y hasta 40 valores más frecuentes con su cantidad, de todas las filas, también las que no entran por las reglas: con ellas se escriben las reglas.
  Los valores van de todas las columnas porque la pestaña los muestra según el tipo que elige la persona (un Texto que pasa a Categoría muestra sus valores sin pedir otra vez la ficha).
  Además, `avisos` de las hojas que entran y tienen tantas filas como las otras de su tabla juntas.
  Es un POST porque escribe.
  Un archivo que no se puede leer, cortado por filas, sin columnas o con una forma que no entra devuelve `aviso` con un texto fijo y `ficha`, `forma` y `vista` en null, sin escribir.
- `PUT /api/datito/fichas/:recurso_id` con `{ ficha, forma, revisada }`, con la `forma` que dio «abrir»:
  - 400 con `errores` por campo (`[{ campo, mensaje }]`, el formato de `erroresDelCuerpo`) si la forma no es una forma, la ficha no es válida contra la forma de hoy o, con `revisada`, le falta algo para marcarla;
  - 503 si el archivo no se puede leer; 409 si no puede tener ficha, 409 «El archivo cambió en el portal: volvé a abrir la ficha.» si la forma que llegó no es la de hoy (se compara la forma, no la hora de lectura, que cambia sola cada 24 h) y 409 «La ficha no está: volvé a abrirla.» si nunca se abrió;
  - `revisada: true` (el literal) la deja «Revisada» con quién y cuándo; si no, «Sin revisar».
  Guarda siempre la forma leída hoy del archivo, nunca la que manda el cliente: esa solo se compara para el 409.
  Responde 200 como abrir, sin `aviso` ni `aviso_ia`.
- Dos administradores guardando a la vez: gana el último, sin control de versión.

## Lo que se guarda y se cuenta

- `datito_uso`: `cuentas` (las cuentas hechas) y `cuentas_sin_ficha` (las pedidas sobre un archivo sin ficha revisada), por día; «El mes» las muestra.
- `datito_fallidas`: `recurso_id` del archivo de una cuenta que falló, con un índice; las pedidas de cada archivo se cuentan de ahí.
  Una pregunta cuyo archivo tiene un id de más de 64 caracteres se guarda sin archivo.
- La privacidad: de una cuenta que salió no se guarda nada más que el contador.
  «Cómo usamos tus preguntas» dice que se guarda la pregunta también cuando Datito «no puede hacer la cuenta que pedís»; el texto de «Lo que falló» en Configuración dice lo mismo.
- La marca de «¿Te sirvió?» no cambia: lleva el dataset.

## Las tablas

`database/updates/migracion-datito-cuentas.sql`, aditiva y repetible (`IF NOT EXISTS`), antes que el código y después de `migracion-datito.sql`; su vuelta atrás, `rollback-datito-cuentas.sql`.
La vuelta atrás va antes que `rollback-datito.sql`, pero se puede correr antes o después sin error: con `ALTER TABLE IF EXISTS` (MariaDB 10.5.2 o más) saltea las tablas que ya no están, y borra `datito_fichas`, que `rollback-datito.sql` deja.
Todo también en `database/schema.sql`; sin `CHECK`: valida la API.
- `datito_fichas` (nueva): `recurso_id` (clave, varchar(64)), `dataset_id` (FK a `datasets`, `ON DELETE CASCADE`), `estado`, `motivo` (varchar(300)), `ficha` (JSON en mediumtext), `forma` (JSON en text), `propuesta_ia` (0 o 1), `copiada_de`, `revisada_por` y `cambiada_por` (FK a `usuarios`, `ON DELETE SET NULL`), `revisada_at`, `cambiada_at` y `creada_at`.
  Las horas, con `ahoraArgentina()`.
  - `cambiada_por` es quién la guardó por última vez desde la pestaña; el sistema (pasarla a «Para revisar») no lo toca: dice si una persona la guardó alguna vez, y con eso una propuesta tardía de la IA no pisa su «Guardar».
  - `marcarParaRevisar` solo pasa una revisada o sin revisar, y con la forma que leyó quien llama solo si la guardada sigue siendo esa (una ficha que alguien acaba de guardar con la forma nueva no vuelve con un motivo viejo).
  - Una ficha de más de 16 MB en JSON o una forma que no entra no se guardan.
- `datito_config.cuentas`, `datito_uso.cuentas` y `datito_uso.cuentas_sin_ficha`, y `datito_fallidas.recurso_id` (sin FK: es un recurso del portal).
- Con ellas, Datito tiene ocho tablas.
- La caché (`datito_archivos`) guarda una versión del formato dentro de lo comprimido (`VERSION_DE_LA_CACHE`): una fila de una versión vieja no se usa y se vuelve a leer el archivo.
  Las `fuentes` (las hojas) se guardan por posición de columna, no por nombre: con nombres, un libro de miles de hojas pasaba los 16 MB.

## El lector, `capa` y el desempate

- `services/datitoArchivos.js` devuelve `cortado_filas` (pasó las 20.000 filas o quedaron hojas o capas sin abrir) y `cortado_columnas` (quedó una columna con datos fuera de las 30); `cortado` es cualquiera de los dos.
  Una cuenta con `cortado_filas` no sale; con `cortado_columnas`, sale si la columna de la cuenta entró.
- `fuentes`: una por hoja o capa abierta (`{ nombre, columnas }`, las columnas que sumó a la tabla), con `nombre` null en un CSV o un GeoJSON suelto.
- Un ZIP de GeoJSON (declarado GEOJSON) suma a cada fila la columna fija `capa`, con el nombre del archivo de adentro sin carpetas, como `hoja` en un XLSX; una property que se llama `capa` pasa a `columna_N`.
  La pregunta con filas la ve como una columna más.
  Dos capas con el mismo nombre en carpetas distintas quedan juntas bajo ese nombre, y la ficha no las distingue: el portal no tiene casos así.
- El desempate (`masNuevoPrimero`, `elegirArchivo`, el orden de los archivos de un candidato y el hermano): por el día de carga; con el mismo día, el año más nuevo que diga el nombre del archivo (19xx o 20xx; sin año, el más viejo); con el mismo, el orden del portal.
  La decisión con su motivo: no se usa la hora exacta de carga.
  El portal sube el CSV gemelo segundos después del XLSX, y una tarde subió un listado viejo después del nuevo: con la hora, cientos de datasets pasaban a leer el CSV gemelo y el caso que se quería arreglar seguía mal.

## Los tests

- Nunca llaman a la API real ni al portal real: el doble de Anthropic (`tests/dobles/anthropic.js`) no distingue las llamadas: cada test lo hace con sus ayudas (`esPlantear`, `esProponer`), por el `required` del esquema del pedido; y el portal falso suma archivos inventados para cada caso (nombres y cifras inventados: el repo es público).
- Puros: `tests/datito-cuentas.test.js` y `tests/datito-fichas.test.js`.
  La API: `tests/datito-api.test.js` (la cuenta de punta a punta) y `tests/datito-fichas-api.test.js` (las tres rutas).
  La pestaña: `tests/datito-fichas-frontend.test.js`, y el panel y «El mes», en `tests/datito-frontend.test.js` y `tests/datito-config-frontend.test.js`.
- La paridad de la pestaña con el servidor (topes, mensajes, opciones, agrupado de las hojas) y de la configuración de Datito con sus rangos es un test: si cambia una regla o un mensaje del servidor, hay que cambiar la copia.
- Un test nuevo de una cuenta llama al servicio con un hoy fijo; ninguno pasa por la base compartida de `tests/permisos.test.js`.

## Despliegue

- La fila 43 de `docs/temas/despliegue.md`: la migración (phpMyAdmin) primero, después los archivos y Restart.
  Sin dependencias nuevas: no hace falta «Run NPM Install».
- Las cuentas nacen apagadas.
  El desempate y la columna `capa` rigen desde el despliegue, con las cuentas apagadas o no.
- Volver atrás: los archivos anteriores y Restart; si hace falta, `rollback-datito-cuentas.sql` (se pierden las fichas: exportar `datito_fichas` antes), antes o después de `rollback-datito.sql`, sin error.
  El código anterior anda con las tablas nuevas: la migración solo agrega.

## Decisiones con su motivo

- La cifra la pone siempre el código, y Haiku escribe antes de conocer el resultado, en la segunda llamada, que reemplaza a redactar: una cuenta entra en las dos llamadas de siempre porque el peor caso del servidor (unos 55 s) y el corte del panel (60 s) no dejan una tercera.
  El costo: los casos sin resultado («ninguna fila», «falta el filtro») los resuelve el código con texto fijo, y toda frase se controla contra el plan.
- Sin ficha revisada, no suma: los archivos del portal no se pueden sumar a ciegas (un CSV escribe «1.234.567,89» o «123456,78»; un libro junta hojas que se repiten; un listado trae subtotales; una línea de colectivo tiene varios recorridos; el plantel de cada fecha de corte no se suma entre fechas; y casi todos los archivos tienen columnas que parecen números y no se suman, como un año, un id o un teléfono).
- La ficha es por archivo, no por dataset: un dataset tiene varios archivos (por año, CSV y XLSX gemelos) con formas distintas.
- Una regla de «Filas que no entran» vale para su tabla, no para todo el archivo.
- Lo que no se suma entre fechas, sin fecha en la pregunta, toma la más nueva y lo dice: nunca suma dos cortes.
- Una columna que es un promedio o un porcentaje no se suma pero sí se promedia, y lo dice: «¿ocupación promedio de 2024?» es una pregunta que se busca.
- El mayor y el menor nombran la fila tal como figura en el archivo, salvo un `AAAA-MM` exacto, que va con el mes en palabras («julio de 2018»): «en 2018-07» no se lee, y el mes es lo único que se interpreta.
- El porcentaje se calcula sobre las filas con dato en esa columna; «-» cuenta como vacío, y «Cómo lo calculé» lo dice.
- El control automático mide el archivo entero y no la pregunta: una pregunta chica no puede bajar una ficha, y un archivo que se lee mal no se puede sumar para ninguna pregunta.
- El formato de los números de la ficha vale solo en un CSV: una ficha copiada de un hermano de otro formato, o mal marcada, no puede leer mal un XLSX.
- Una cuenta que salió no se guarda (solo se cuenta); la que no salió, sí: es la demanda que dice qué fichas faltan.
- El detalle del destacado dice los filtros, como figuran en el archivo, y sin filtros ni fecha, «en todo el archivo»: la frase del modelo puede afirmar un filtro que el plan no tiene, «Cómo lo calculé» va plegado, y solos, la cifra y su unidad se leen como el total del archivo.
- Un filtro que coincide a medias va con la frase del código y un aviso a la vista: la frase del modelo se escribió para todos los valores, y la cifra es solo de los que están en las filas de la cuenta.
- Contar con una pregunta que nombra lo que mide una columna que se suma es un plan inválido y no se pasa solo a sumar: sin cifra es mejor que una cifra de otra cosa, y el plan lo arma el modelo.
- Lo de «Se filtra siempre» sin valor da la cuenta por cada valor y no un total: esos valores no se juntan (los votos de cargos distintos), y una cifra que los sume no puede salir por ningún camino.
- Las respuestas con cuenta dicen «Ficha revisada el …» sin el nombre de quien la revisó: la página es pública.
- Una revisión es de una sola persona de administración, sin doble verificación, y «Guardar» deja la ficha sin revisar: es más trabajo de un clic, y evita que una ficha sume con cambios que nadie marcó.
- Una ficha no se arma para todos los archivos de una vez: se arma al abrirla o con la primera cuenta pedida, porque bajar cientos de archivos juntos no entra en la memoria del hosting.
- Un archivo reemplazado con la misma forma no pide nada, y la forma no compara los nombres de las hojas únicas: si no, un archivo de todos los meses (lo normal) o un libro que renombra su hoja por año pedirían una revisión que no cambia nada.

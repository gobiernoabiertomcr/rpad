# Métricas: el PDF apaisado

Cómo se arman el PDF «Métricas del año» y el Informe anual: el circuito en la hoja 1, los resultados con «Cómo se cuenta», el contexto y las áreas.

Historia y motivos, en las specs:
- `docs/superpowers/specs/2026-11-05-metricas-pdf-apaisado-design.md`
- `docs/superpowers/specs/2026-11-06-metricas-anticipacion-y-corridos-design.md`
- `docs/superpowers/specs/2026-11-07-metricas-cajones-y-ciclos-design.md`

Los demás reportes y la base de todos los PDF (`services/reportesPdfBase.js`) están en `docs/temas/metricas-y-reportes.md`.

## Archivos

`services/reportesMetricasPdf.js` (el PDF de Métricas y las hojas que comparte) y `services/reportesInformeAnualPdf.js` (el Informe anual).

## Las hojas

Métricas del año y el Informe anual, en A4 apaisado (spec 2026-11-05-metricas-pdf-apaisado).
Son solo del PDF: la página no cambia.

- **El circuito** (`dibujarElCircuito`): las dos gestiones juntas en la hoja 1.
  Cada una con su solapa, su frase y su panel (`prepararGestion`): la externa llena y la interna hueca, en `COLOR.tinta`, para que se distingan en blanco y negro sin usar un color de actor.
  Las frases son del dibujo (`FRASES_DE_LA_GESTION`), no de la pestaña.
  El Portal mide lo justo para su texto y las demás columnas son iguales dentro de cada gestión.
  Dibuja la misma banda que la página, con las siglas; el color del Área, `COLOR_DEL_AREA`, no está en `NODOS` para no cambiar el Ciclo de vida.
- **La letra** (`LETRAS_DEL_CIRCUITO`): tres escalones (la cifra en 21, 19 o 17 pt; los textos de las tarjetas en 8,6, 8,3 o 7,7), y va el más grande con el que las dos gestiones entran en la hoja.
  Hay escalones porque una tarjeta crece con su texto (el orientativo, «En el día» con sus ciclos, una frase de tres renglones o, sin cifra, el porqué del vacío): sin ellos, la interna se iría de hoja, y el usuario las quiere juntas.
  Los pendientes y los en curso no van en las tarjetas (van en «Cómo se cuenta»): con los datos de la copia local del 07/11 y del 08/11/2026, las dos gestiones entran con el primero (8,6 pt, lo que pidió el usuario).
  Una externa con una tarjeta que junta el orientativo y una frase de tres renglones baja al segundo: es a propósito, porque la spec 2026-11-07-metricas-cajones-y-ciclos (6) no cambia los escalones ni el aire entre las dos gestiones («Un año con más texto puede bajar de escalón»).
  Si con la más chica tampoco entran, la interna pasa entera a la hoja siguiente.
- **Las dos unidades** (spec 2026-11-06-metricas-anticipacion-y-corridos, 6, y 2026-11-07-metricas-cajones-y-ciclos, 4): todo el PDF va en días corridos con los hábiles entre paréntesis, sin selector.
  En la hoja 1, cada cifra va en días corridos y, pegados debajo, los hábiles entre paréntesis (`habiles_texto` del tramo: «(53 días hábiles)»; con corridos y 0 hábiles, «(En el día, en días hábiles)»; nada si las dos son «En el día»).
  El aire va entre los hábiles y «mediana de…», no entre las dos cifras: `grupoDeLaCifra` le resta a los hábiles lo que la cifra deja debajo de su letra y lo suma después, y la tarjeta mide lo mismo.
  La solapa de cada gestión y la píldora dicen «Mediana en días corridos y hábiles» («Promedio en…»); la píldora sigue diciendo lo destildado.
  Salen de `datos.circuito_en_corridos` y `datos.circuito_en_habiles`, con la forma de `vista.circuito` (`circuitoDeLaHoja`).
  En vivo, `enVivo` con `conCircuitos`: la misma regla (`vistaDe`) con los mismos casos y destildados, sin volver a leer la base, y la vista en corridos no se calcula de nuevo.
  Con foto, `circuitosDeLaFoto` (`controllers/metricasController.js`, que usa también el Informe anual), de las cuatro combinaciones que la foto ya guarda.
  Una foto sin `habiles_texto` saca el paréntesis de la otra vista (`textoDeHabiles(cifra, habil)`, de `services/metricasReglas.js`); si además falta la otra vista, no tira: va sin paréntesis y la solapa dice «Mediana en días corridos».
  Solo las piden los PDF: `GET /api/metricas` no las manda.
  Los en curso y las notas pendientes de carga no van en la hoja 1: van en «Cómo se cuenta» (abajo).
  Las otras hojas imprimen los textos del servidor, que ya traen las dos unidades: «Los casos» destildados, el «después» de «Actualizados a tiempo» y los en curso.
- **El aviso anticipado:** su cajón tiene otro cuerpo; ver «El cajón «Aviso anticipado»» en `docs/temas/metricas-y-reportes.md`.
- **Los resultados** (`dibujarLosResultados`): «Cómo se cuenta» empieza con la oración de los días («Los días van corridos y, entre paréntesis, hábiles: de lunes a viernes, sin feriados ni días no laborables.», `T.bajada`), el pie del circuito (`T.pieDelCircuito`), «Un tramo cuenta en el año en que terminó; el aviso, en el año de su vencimiento.» (`EN_EL_ANIO`, del dibujo: no queda en la foto) y las siglas.
  Debajo, las aclaraciones de cada gestión, con su nombre (`aclaracionesDe` del PDF): primero lo que salió de los cajones y después los avisados ya vencidos, los resueltos con una fuente pública y los de datasets que no requieren nota DGMIT.
  Lo que salió de los cajones: en la externa, «6 notas DGMIT de ciclos abiertos están pendientes de carga: cuentan en la redacción y entrega de nota cuando se cargan.»; en las dos, «3 ciclos abiertos todavía no tienen datos registrados, hace 150 días corridos (102 hábiles, mediana): cuentan en la respuesta del área cuando se registra la actualización.» (o «en la producción del relevamiento»).
  Las arma el servidor con su singular (`circuito.aclaraciones`); las de 0 no van, y una gestión sin ninguna no lleva su nombre.
  Una foto sin `pendientes` ni `en_curso` en sus aclaraciones no tiene esas líneas.
  No se sacan del PDF, aunque parezcan de más: son lo único que avisa que hay ciclos que no cuentan en una cifra, y sin eso un número se puede tomar por el total.
  «Cómo se cuenta» no viaja con los resultados, porque juntos pueden no entrar en una hoja; si no entra, salta con el título repetido.
- **El contexto** (`elementosDelContexto`): el índice a la izquierda; la antigüedad y la doble verificación a la derecha.
  El Informe lleva su propio pie del índice (`TEXTOS_DEL_INFORME.pieDelIndice`), sin «el de hoy».
- **Las áreas** (`dibujarLasAreas`): el ranking en dos columnas (`nuevoFlujo`), con los temas y las frecuencias en la columna libre o en otra hoja.
- **Sin recorrido típico:** ver «El recorrido típico» en `docs/temas/metricas-y-reportes.md`.

Un hito del Informe lleva hasta 35 renglones de descripción, para que el nombre del proyecto y el hito más alto entren debajo del título de la hoja.
`nuevoFlujo` no corta una pieza: los temas y las frecuencias son catálogos cortos (hoy, 12 temas, sin API que los cargue); una lista de más de unos 35 renglones se saldría de la hoja.
La cantidad de hojas de la tarjeta de Reportes, «Unas 5 hojas», es la de los datos del 05/11/2026.

## Archivos de tests

`reportes-pdf.test.js`

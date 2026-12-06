# El resumen público: una ruta para pantallas chicas

Fecha: 06/12/2026.
**Estado: aprobado por el usuario el 06/12/2026** (la propuesta y sus siete decisiones, más los agregados del acuerdo).

## 1. Por qué

Un aparato de escritorio (un microcontrolador con una pantalla de 240 × 320) va a mostrar el estado del RPAD: la tasa de actualización, los vencidos y los próximos por fecha, las últimas novedades, el próximo feriado y si hoy es día hábil.
Hoy, para armar eso sin sesión, tendría que bajar la lista entera de `GET /api/datasets` (más de 150 KB), calcular por su cuenta y adivinar lo que no es público: los feriados, el día hábil y si un dataset que estaba vencido se puso al día.
Una ruta chica, pública y de solo lectura le entrega todo ya calculado con las reglas del servidor.

Sirve para ese aparato y para cualquier otra pantalla chica: la ruta no lo nombra.

## 2. Qué se quiere y qué no

- Una sola ruta, `GET /api/resumen-publico`, sin sesión ni clave.
- Todo lo que devuelve ya es público o no tiene nada reservado.
- Los números salen de las mismas reglas que la portada: no pueden diferir.
- Los días, los plurales y los textos los arma el servidor.

No se quiere:

- Nombres de áreas, datos de contacto, nombres de personas, ni quién propuso o aprobó un cambio.
- Tocar `GET /api/feriados` (sigue con sesión y con su test), `GET /api/datasets` ni `GET /api/datasets/estadisticas`.
- Una migración, una pantalla o un estilo.
- La hora en el cuerpo: haría cambiar la marca en cada pedido. La da el encabezado `Date`.

## 3. Caminos considerados

1. **Una sola ruta con todo** (elegido). Alrededor de 1,5 KB con títulos comunes (hasta unos 3,5 KB si los cinco títulos de las novedades fueran de 200 caracteres), un solo «hoy» para todos los cálculos, un solo contrato.
2. Dos o tres rutas (estado, feriados, novedades). Más pedidos para el aparato, sin ahorro para el servidor, y dos respuestas alrededor de la medianoche podrían no cerrar entre sí.
3. Parámetros nuevos en `GET /api/datasets` (campos, orden, límite). No resuelve los feriados, el día hábil ni «se puso al día», y toca una ruta que usa el sitio público.

## 4. La respuesta

`{ "success": true, "data": { … } }`, en JSON y UTF-8.
Los valores del ejemplo son inventados.

```json
{
  "success": true,
  "data": {
    "marca": "0a1b2c3d4e5f",
    "version": 1,
    "hoy": { "fecha": "2031-03-09", "dia_semana": "domingo", "es_dia_habil": false, "feriado": null },
    "feriados": {
      "disponible": true,
      "proximo": {
        "fecha": "2031-03-10", "dia_semana": "lunes", "nombre": "Feriado de ejemplo", "tipo": "provincial",
        "dias": 1, "texto": "Falta 1 día", "antes": "Falta", "despues": "día"
      }
    },
    "estado": { "tasa": 80, "vencidos": 2, "proximos": 3, "actualizados": 5, "eventuales": 4, "sin_fecha": 0, "total": 14 },
    "vencimientos": {
      "proximos": [
        { "fecha": "2031-03-31", "dias": 22, "cantidad": 1 },
        { "fecha": "2031-04-30", "dias": 52, "cantidad": 2 }
      ],
      "vencidos": { "cantidad": 2, "mas_reciente": "2031-02-28", "dias": 9 },
      "vencen_en_7_dias": 0,
      "vencieron_en_7_dias": 0
    },
    "novedades": [
      { "clave": "alta-14", "tipo": "alta", "texto": "Dataset nuevo", "titulo": "Dataset de ejemplo A", "fecha": "2031-03-07", "registrada_el": "2031-03-07" },
      { "clave": "carga-9", "tipo": "se_puso_al_dia", "texto": "Se puso al día", "titulo": "Dataset de ejemplo B", "fecha": "2031-03-04", "registrada_el": "2031-03-05" }
    ],
    "novedades_hoy": 0
  }
}
```

### 4.1 `marca` y `version`

- `version`: el número del contrato, `1`. Sube si cambia la forma.
- `marca`: los primeros 12 caracteres, en hexadecimal, del SHA-256 del resto de `data` (sin la marca), serializado con `JSON.stringify`.
  Cambia cuando cambia cualquier dato, también al cambiar el día, y no cambia entre dos pedidos iguales.
  Va primera en `data`.

### 4.2 `hoy`

- `fecha`: `hoyArgentina()`, `'AAAA-MM-DD'`. `dia_semana`: `diaDeLaSemana`, en minúscula y con tilde.
- `es_dia_habil`: `calendarioCon(filas).esDiaHabil(hoy)`, el calendario único. `null` si la tabla de feriados no se pudo leer (4.3).
- `feriado`: el nombre del feriado de hoy, caiga el día que caiga, o `null`. Con dos el mismo día, el primero de la lista de `feriadosDelAnio`. `null` si la tabla no se pudo leer.

### 4.3 `feriados`

La tabla se lee una sola vez por pedido (`filasDeFeriados`); de esas filas salen el calendario y la lista con nombres.

- `disponible`: `true` si la tabla se leyó.
- `proximo`: el primer feriado que rige, posterior a hoy y que cae de lunes a viernes, mirando el año de hoy y el siguiente. `null` si no hay ninguno.
  Es la misma regla de «Hoy y mañana» de Mi espacio: una sola, `proximoFeriadoEnSemana` en `services/feriadosReglas.js`, que llaman las dos.
  - `fecha`, `dia_semana`, `nombre`, y `tipo` (`fijo`, `nacional`, `provincial`, `municipal` o `no_laborable`).
  - `dias`: los días corridos de hoy a la fecha, de 1 en adelante.
  - `texto`: «Falta 1 día» o «Faltan N días». `antes` («Falta» o «Faltan») y `despues` («día» o «días») son las mismas palabras por separado, para una pantalla que dibuja el número aparte.

**Si la tabla no se puede leer:** la ruta responde 200 con todo lo demás, `feriados` es `{ "disponible": false, "proximo": null }` y `hoy.es_dia_habil` y `hoy.feriado` van en `null`.
Nunca `true`: quien lee no puede tomar un asueto por día hábil.
El calendario de los 9 fijos no se entrega como si fuera el bueno.
El error completo va a la consola.

Un feriado de sábado o domingo no es «el próximo» (decisión del usuario): la pantalla cuenta los días que faltan para un día sin trabajo.

### 4.4 `estado`

De todos los datasets activos, con `estadoDelDataset` y `tasaDeActualizacion`, como `GET /api/datasets/estadisticas`:

- `vencidos`: `atrasado` y `sin-respuesta` juntos.
- `proximos`, `actualizados`, `eventuales`, `sin_fecha`: uno por estado. Los cinco suman `total`.
- `tasa`: actualizados más próximos sobre el total sin los eventuales, entero; `0` si no queda ninguno con vencimiento, como la portada.

### 4.5 `vencimientos`

- `proximos`: una fila por cada fecha de vencimiento de los datasets en estado `proximo`, de la más cercana a la más lejana: `fecha`, `dias` (de 0 a 60) y `cantidad`. Sin próximos, una lista vacía.
- `vencidos`: `cantidad`, `mas_reciente` (la fecha de vencimiento más cercana a hoy entre los vencidos) y `dias` (hace cuántos días fue, de 1 en adelante). Sin vencidos, `{ "cantidad": 0, "mas_reciente": null, "dias": null }`.
- `vencen_en_7_dias`: cuántos próximos vencen de hoy a 7 días. `vencieron_en_7_dias`: cuántos vencidos vencieron en los últimos 7 días.

Sin títulos: la pantalla no los muestra.

### 4.6 `novedades`

Las cinco últimas entre las altas y las cargas, de los datasets activos, de la que se registró más tarde a la más vieja.
«Registrada» es el momento en que el RPAD se enteró: el `created_at` del dataset (el alta se inserta al aprobarse) o el de la fila de `historial_actualizaciones` (se inserta al aprobarse el registro).
Los dos son TIMESTAMP: se leen con `UNIX_TIMESTAMP` y el día sale en hora argentina.
A igual instante, primero las cargas y después las altas, y dentro de cada una, la de id más alto.

- `clave`: `alta-<id del dataset>` o `carga-<id de la fila del historial>`. No cambia nunca.
- `tipo` y `texto`: `alta` («Dataset nuevo»), `carga` («Carga») o `se_puso_al_dia` («Se puso al día»).
- `titulo`: el título de hoy del dataset, entero. Lo recorta quien lo muestra.
- `fecha`: en una carga, el día de la carga en el portal (`fecha_actualizacion`); en un alta, el día en que se registró.
- `registrada_el`: el día en que se registró.

`novedades_hoy`: cuántas de las novedades de la lista se registraron hoy (de 0 a 5).

**«Se puso al día».** Una carga lo es cuando:

- guarda el vencimiento que cumplió y la carga en el portal es posterior a ese vencimiento, y
- la próxima que dejó no es anterior al día en que se registró.

Si no, es `carga`.
Se compara con el día de la carga, no con el de la aprobación: si el área cargó a tiempo y el cambio se aprobó después del vencimiento, no corresponde decir que se puso al día.
El historial guarda el vencimiento desde octubre de 2026; una fila anterior es siempre `carga`.

Una edición que corrige una sola fecha, una reprogramación, un paso a Eventual y una baja no dejan fila en el historial: no salen.
Una corrección posterior no reescribe el historial: la novedad sigue con la fecha del registro original.

### 4.7 Errores y límite

- Si falla la lectura de los datasets o de las novedades: 500, `{ "success": false, "error": "Error al obtener el resumen" }`, con el error completo en la consola.
- Límite propio, `limiteResumenPublico`: 30 pedidos cada 15 minutos por IP. Pasado, 429 con `{ "success": false, "error": "Demasiados pedidos. Probá de nuevo en unos minutos." }`.

## 5. Dónde va cada cosa

- `services/resumenPublicoReglas.js`: puro, recibe hoy. `estadoDelResumen`, `feriadosDelResumen`, `tipoDeNovedad`, `novedadesDelResumen`, `marcaDe` y `resumenPublico`.
- `services/resumenPublicoDatos.js`: `leerLoDelResumen`, las tres consultas y la lectura de los feriados, que no tira.
- `controllers/resumenPublicoController.js`: `verResumenPublico`.
- `routes/index.js`: `router.get('/resumen-publico', limiteResumenPublico, verResumenPublico)`.
- `middleware/rateLimit.js`: `limiteResumenPublico`.
- Tests: `tests/resumen-publico-reglas.test.js` y `tests/resumen-publico-api.test.js`.
- Documento: `docs/temas/resumen-publico.md`, su fila en el mapa de `CLAUDE.md`, el límite en Seguridad y su regla en `.claude/rules/`.

## 6. Qué prueban los tests

- Reglas: cada estado y la suma; la tasa; el agrupado por fecha y su orden; los vencidos y el más reciente; los dos contadores de 7 días en sus bordes; el próximo feriado (salta el fin de semana, el que no rige y el de hoy; cruza de año; ninguno); el feriado de hoy; el día hábil; la tabla caída; el singular y el plural; cada tipo de novedad y los bordes de «se puso al día»; el orden y el tope de cinco; `novedades_hoy`; la marca (igual con lo mismo, distinta con un cambio).
- API: 200 sin sesión; la forma entera; los mismos totales y la misma tasa que `GET /api/datasets/estadisticas`; ningún campo de área, contacto ni persona; un dataset dado de baja no cuenta ni sale; la tabla de feriados caída; el 429.

## 7. Despliegue

Solo archivos, sin SQL y con Restart.
No hay `?v=` que subir: no cambia ninguna página.
La vuelta atrás es sacar los archivos nuevos y volver `routes/index.js` y `middleware/rateLimit.js` a como estaban.

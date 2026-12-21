# El aviso con datasets que ya tienen su nota DGMIT

Fecha: 21/12/2026. Decisiones del usuario del 21/12/2026.
**Estado: aprobado por el usuario el 21/12/2026.**
Los ejemplos de acá son inventados.

## 1. Por qué

La víspera de la licencia del firmante sale un preaviso, y en su fecha el pedido formal, presentado por la persona autorizada.
Entre los dos, la DGMIT puede entregar la nota formal de varios de esos datasets.
Hoy el pedido formal los lista igual que a los demás: le pide a la DGMIT que gestione lo que ya gestionó, y no le dice qué le falta.

## 2. Lo que decidió el usuario

1. Los datasets que ya tienen su nota DGMIT van en el pedido formal, en una tabla aparte, con el número y la fecha de la nota.
   Así se cumple lo que anunció el preaviso («cada solicitud será presentada en su fecha») y Métricas no cambia.
2. Si todos la tienen, la nota sale igual, como constancia, con un primer párrafo propio que no pide gestionar nada.
3. El email a las áreas, a los 40 días, no cambia, aunque la nota ya esté entregada.
   Una nota DGMIT pasa por la subsecretaría y la secretaría de la DGMIT, y por la secretaría y la subsecretaría de destino, antes de llegar al área: «próximamente recibirán una nota formal» sigue siendo cierto.
4. La reiteración no cambia: se reitera porque los datos todavía no llegaron, y su anexo ya muestra la nota DGMIT de cada dataset.
5. Vale solo la nota que responde a un aviso del RPAD: si no, el dataset se pide como siempre (sección 4).
   Lo decidió después de la revisión de la rama, que encontró el caso de la nota del pedido anterior.

## 3. Qué no es

- No saca ningún dataset de ninguna nota, ni cambia cuándo sale ni cuántos lleva.
- No cambia Métricas, el Seguimiento, el Estado de Correos ni lo que se guarda de cada nota (`notas_digitales_datasets`): un dataset con nota sigue siendo un «próximo» del aviso.
- No cambia las notas internas: la gestión interna no tiene nota DGMIT.
- No cambia lo ya enviado. Sin SQL y sin dependencias.

## 4. La regla

Un dataset «ya tiene su nota» si se cumplen las dos cosas:
- hay una nota DGMIT vigente (sin anular) de su ciclo abierto, entregada hasta el día del aviso.
  Es la misma regla del Seguimiento y del Generador de Notas (`notasDgmitDelCicloAbierto`); con más de una, se nombra la última;
- el día en que se entregó, el RPAD ya le había avisado a la DGMIT en ese ciclo (los avisos del Seguimiento, `avisosDelCiclo`; el mismo día vale).

La segunda evita el peor error posible, decir que no hace falta otra nota cuando sí.
Una nota del pedido anterior que se entrega cuando los datos ya se cargaron cae, por el día, en el ciclo nuevo, y meses después el aviso la daría por buena.
Ante la duda, el dataset se pide como hasta ahora: también si la DGMIT se adelantó sin ningún aviso.

Vale para todo aviso externo.
Pasa en el pedido formal de una licencia, que tiene su preaviso, y en un aviso común si el vencimiento se corrigió antes de vencer y ya se había avisado el anterior.
Si se corrigió ya vencido, la corrección cierra el ciclo y la nota queda en el anterior: el dataset se pide de nuevo.

Si las notas DGMIT no se pueden leer, queda el error en la consola y el aviso sale como hoy, en una sola tabla.
El aviso no puede dejar de salir por esto.

## 5. Qué se ve

Con datasets de las dos clases, el primer párrafo no cambia, y las tablas son dos:

```
Próximos a vencer
Los siguientes conjuntos de datos se encuentran próximos a cumplir su plazo de actualización:

  Conjunto de datos   Área responsable   Frecuencia   Requiere nota DGMIT   Datos solicitados
  Dataset inventado   Área inventada     Anualmente   Sí                    Del 01/01/2026 al 31/12/2026

Con nota DGMIT ya entregada
Los siguientes conjuntos de datos, también próximos a cumplir su plazo de actualización, ya tienen la nota de esa
Dirección General. Se informan como constancia y no requieren una nueva nota:

  Conjunto de datos   Área responsable   Frecuencia   Nota DGMIT              Datos solicitados
  Otro inventado      Área inventada     Anualmente   N° 90/26 (17/07/2026)   Del 01/01/2026 al 31/12/2026
```

- La fecha es la de entrega que se cargó en el RPAD. El texto no dice que el área ya la recibió, a propósito (sección 2, punto 3).
- Si no hay ninguno con nota, la nota sale exactamente como hoy.
- Si todos la tienen, va solo la segunda tabla, presentada con la frase de siempre («Los siguientes conjuntos de datos se encuentran próximos a cumplir su plazo de actualización:»), porque lo demás ya lo dice el primer párrafo:
  «Informo a Ud. que los conjuntos de datos detallados a continuación, publicados en el Portal de Datos Abiertos Municipal y provistos por otras áreas municipales y organismos, requieren ser actualizados y ya tienen la nota de esa Dirección General. La presente queda como constancia de la solicitud en su fecha: no se requiere una nueva nota.»
- En la víspera de una licencia, el primer párrafo es siempre el de la víspera (el preaviso o el pedido adelantado).
  Las tablas siguen la misma regla; si todos tienen nota, la suya se presenta con el texto de arriba sin la palabra «también», porque el párrafo de la víspera no dice que no hace falta otra nota.
- «Este pedido ya se había adelantado por Nota Digital N° …», los datos de contacto, el anexo (una hoja por dataset) y la justificación siguen iguales.
  Las hojas del anexo van en el orden de las tablas: primero los que no tienen nota.
- Sale igual en el PDF, el email, el Word, la vista previa y la prueba de Correos.

## 6. Cómo se arma

- `prepararContenido` (`services/notasDigitales.js`), que comparten la corrida, la vista previa y la prueba, le suma a cada dataset de un aviso externo su `nota_dgmit` (`{ numero, tipo, recibida }` o null) y pone primero a los que no la tienen.
- La lectura va en `services/notasDigitalesSeguimiento.js`, sobre `fuentesDe` y `notasDgmitDelCicloAbierto`. Nunca tira.
- `construirNota` (`services/notasDigitalesContenido.js`) arma la sección nueva y elige el primer párrafo.
  El PDF, el HTML, el texto y el Word recorren las secciones, así que no llevan un armado propio.

Caminos que se miraron:
- **Una tabla aparte (elegido).** La DGMIT ve de un vistazo qué le falta.
- **La misma tabla, con un renglón debajo de cada uno.** Lo que falta queda mezclado con lo que ya está.
- **Sacarlos del pedido.** El preaviso promete algo que no pasa, el aviso anticipado de esos datasets se contaría desde el preaviso, y en un aviso común quedarían sin ningún aviso.

## 7. Pruebas

- **Las tablas:** ninguno con nota (la nota, igual que antes, byte por byte en el HTML y el texto), algunos y todos; varios vencimientos en cada tabla; un número de nota de 40 caracteres; un dataset con «Requiere nota DGMIT» en No que tiene nota.
- **El primer párrafo:** con y sin víspera, en cada caso.
- **La regla:** una nota anulada, una del pedido anterior (entregada antes y después de cargar los datos), una anterior al primer aviso, una del mismo día, una posterior al aviso que sale, dos notas del ciclo, una nota de varios datasets, un preaviso que no se pudo enviar y un vencimiento corregido antes y después de vencer.
- **Lo que no cambia:** la interna, la reiteración, el email a las áreas, lo que se guarda de cada nota y el anexo (una hoja por dataset).
- **Si falla la lectura:** el aviso sale en una sola tabla.
- **De punta a punta:** víspera, nota DGMIT cargada y pedido formal; la vista previa coincide con la corrida.
- **El PDF y el Word:** los encabezados no se parten.
  Límite sabido: un número de nota muy largo y sin espacios (el formulario acepta hasta 40 caracteres) no se sale de los márgenes, pero parte palabras de la tabla.
- Una simulación con una copia de los datos de producción, fuera del repo y sin ningún envío real.

## 8. Documentos y despliegue

- `docs/temas/notas-digitales.md`: la regla, y por qué el email a las áreas sale igual.
- `docs/temas/notas-dgmit.md`: una nota DGMIT cambia dónde aparece el dataset en el aviso.
- Sin SQL, sin versiones nuevas de scripts y sin fecha límite. El kit va después del de Métricas del 21/12.

# Métricas: la nota DGMIT anterior al aviso que cuenta

Fecha: 17/12/2026. Decisiones del usuario del 17/12/2026; el usuario aprobó este diseño el 17/12/2026.
La investigación y la comparación antes y después se hicieron con un dump de producción, fuera del repo; los ejemplos de acá son inventados.

## 1. Por qué

El usuario corrigió la fecha de entrega de una nota DGMIT y el gráfico de los ciclos de «Redacción y entrega de nota» no cambió: el punto siguió en 0, «En el día».

La corrección estaba guardada y Métricas la usaba.
El punto no se movió porque la nota se entregó antes del aviso que cuenta, y el piso de 0 da «En el día» con cualquiera de las dos fechas.

Ejemplo inventado: un externo que vence el 31/08/2026.
El RPAD le mandó a la DGMIT el email de 60 días el 02/07/2026 y el de 40 días el 22/07/2026, y la nota se entregó el 13/07/2026.
La redacción se contaba desde el 22/07: menos 9 días, que se muestran como 0.
En los hechos, la DGMIT ya tenía un aviso y entregó la nota 11 días corridos después.

Ese 0 no es solo del gráfico: entra en el promedio y es «El caso más corto» del Ciclo de vida del dato, y la foto del año lo guardaría así para siempre.

Buscando la causa aparecieron otras dos cosas, que el usuario pidió sumar:
- la página de Métricas no vuelve a pedir los datos al volver con «Atrás» ni al volver a la pestaña del navegador, y sigue con los de antes;
- si el 10/01 falla solo la lectura de las notas DGMIT, la foto del año se guarda igual, sin ninguna nota y sin avisar.

## 2. Lo que decidió el usuario

1. Si la nota DGMIT se entregó antes del aviso que cuenta, la redacción se cuenta desde el primer aviso del ciclo.
   Antes preguntó si eso tocaba a otros datasets: no, la regla alcanza solo a los ciclos con la nota entre los dos avisos.
2. Métricas se actualiza sola al volver.
3. La foto del año no se saca si no se pueden leer las notas DGMIT: se avisa y se reintenta al día siguiente, como con los feriados.

Cambia dos decisiones anteriores, solo para ese caso:
- la redacción se cuenta desde el aviso de la regla (spec 2026-10-24-metricas-y-reportes, 1.2 y 1.3);
- una nota anterior a su aviso queda en «En el día» (la misma, «Piso de 0», y la spec 2026-11-06-metricas-anticipacion-y-corridos, 3).

## 3. Qué no es

- No cambia qué aviso es el de la regla, ni el aviso anticipado, la cobertura, las reiteraciones, los «avisado ya vencido», la respuesta del área ni la carga.
- No cambia el piso de 0: una nota anterior a todo aviso del ciclo, o del mismo día que el primero, sigue en «En el día».
- Un ciclo sin el aviso de la regla sigue sin contar en la redacción hasta que lo tenga.
- No alcanza a la producción del relevamiento (gestión interna).
- El Seguimiento, las Notas Digitales y la base no cambian. Sin SQL.

## 4. La regla

La redacción empieza en el primer aviso del ciclo si se cumplen las tres:
- el ciclo tiene desde dónde contar (`inicioTramos`);
- la nota se entregó antes de ese día;
- el primer aviso del ciclo salió antes que la nota, o el mismo día.

Si no, empieza donde siempre, en `inicioTramos`.

Va en los hechos del ciclo (`hechosDe`, `services/metricasReglas.js`), como un dato más (`inicioNota`), y lo usan los tres lugares que miden o muestran la redacción: `medir`, el modal del tramo y la fila de «Los casos».
Los casos que guarda la foto no cambian de forma: la regla sale de lo que ya traen (`primer_aviso`, `inicio_tramos` y la nota). `VERSION_DE_LA_FOTO` sigue en 1.

Un ciclo reprogramado antes de vencer entra en la misma regla: si la nota respondió al aviso del vencimiento anterior, la redacción se cuenta desde ese aviso.
El aviso anticipado de ese ciclo sigue midiendo con el aviso del vencimiento que rige.

## 5. Qué se ve

En el modal de la redacción, la fila muestra el primer aviso y dice por qué:

```
Dataset            Pedido DDPC vía RPAD        Entrega de nota DGMIT     Días de redacción y entrega
Dataset inventado  02/07/2026                  13/07/2026 (N° 90/26)     11 días corridos (6 hábiles)
                   primer aviso: la nota es
                   anterior al del 22/07/2026
```

- El renglón de abajo va en la clave `nota` del ciclo, la misma que usa «avisado ya vencido: desde ese primer aviso».
- El punto del gráfico va en 11 y su cartelito dice «Dataset inventado: 11 días corridos (6 hábiles)».
- En «Los casos», el aviso que se muestra sigue siendo el de la regla, y la nota dice desde cuál se cuenta: «11 días corridos (6 hábiles) desde el primer aviso, del 02/07/2026».
- El promedio, la mediana, el recorrido típico, el PDF de Métricas, el Ciclo de vida, el Informe anual y la foto salen de los mismos días.

## 6. Métricas se actualiza al volver

La página vuelve a pedir las métricas, con lo elegido:
- al volver con «Atrás» o «Adelante», si el navegador la restaura como estaba;
- al volver a su pestaña del navegador.

Sin molestar a quien está mirando:
- si lo que llega es igual, no se toca nada;
- si cambió, se redibuja; un modal abierto se vuelve a abrir en el mismo tramo, a la misma altura;
- si el pedido falla, queda lo que estaba, sin aviso de error;
- si ya hay un pedido en camino, o todavía no llegaron las primeras métricas, no se suma otro.

## 7. La foto del año

`sacarFotoSiCorresponde` lee las fuentes exigiendo las notas DGMIT.
Si no se pueden leer, no guarda nada, la última corrida de Correos → Estado dice «No se pudo sacar la foto del año: no se pudieron leer las notas DGMIT», y la corrida del día siguiente la vuelve a intentar.

Lo mismo con los «Recibido el» y el origen importados (`actualizaciones_recibido`), que hoy tienen la misma tolerancia: «no se pudieron leer los «Recibido el» importados».
Lo propuso la sesión y el usuario lo aprobó con la spec: es la misma falla con el mismo efecto, para siempre.

La tolerancia de siempre queda donde hace falta: el anexo de la reiteración no se frena por esas dos lecturas.

## 8. Caminos que se miraron

- **Contar desde el primer aviso, solo si la nota es anterior al que cuenta (elegido).** Dice lo que pasó y no mueve ningún otro ciclo.
- **Dejar el 0 y mostrar las fechas en el cartelito.** No toca reglas, pero el 0 queda en el promedio, en el caso más corto y en la foto.
- **Sacar el ciclo de la cifra.** Va contra la decisión del 24/11/2026: una nota cargada cuenta y no desaparece.
- **Contar siempre desde el primer aviso.** Cambia ciclos que hoy están bien, con la nota posterior al aviso de la regla.

Para la regla, se descartó cambiar `inicio_tramos`: también lo usan las reiteraciones, que no tienen que cambiar.

## 9. Pruebas

- **La regla:** la nota entre los dos avisos; el mismo día del primero; anterior a todos; el mismo día del que cuenta y después; un «avisado ya vencido»; un reprogramado antes de vencer; sin el aviso de la regla; con `al` anterior a la nota.
- **Lo que no cambia:** el aviso anticipado, las reiteraciones, la cobertura, la respuesta y la carga de ese mismo ciclo, y los casos reales de los tests sin una nota entre dos avisos.
- **Lo que se ve:** los textos del modal y de «Los casos», el punto del gráfico, la etapa del Ciclo de vida y la foto.
- **La página:** pide al volver; con los mismos datos no redibuja; con otros, reabre el modal; una falla no borra lo que estaba.
- **La foto:** con cada lectura fallada no guarda nada, avisa y al día siguiente la saca; el anexo de la reiteración sigue saliendo.
- Con una copia de los datos de producción, fuera del repo: no cambia ningún ciclo que no tenga la nota entre los dos avisos.

## 10. Documentos y despliegue

- `docs/temas/metricas-y-reportes.md` y `docs/temas/metricas-modal.md`; en `docs/temas/despliegue.md`, lo que tiene que estar antes de la foto.
- Sin SQL ni dependencias nuevas. Sube la versión de `reportes.js`.
- Tiene que estar en producción antes de las 8:05 del 10/01/2027.

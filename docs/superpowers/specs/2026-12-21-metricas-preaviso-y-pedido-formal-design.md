# Métricas: el preaviso por la licencia y el pedido formal

Fecha: 21/12/2026. Decisiones del usuario del 21/12/2026.
**Estado: aprobado por el usuario el 21/12/2026.**
La investigación se hizo con un dump de producción, fuera del repo; los ejemplos de acá son inventados.

## 1. Por qué

La víspera de la licencia del firmante, el RPAD manda un preaviso con los datasets que toca pedir durante la licencia.
El preaviso dice que «cada solicitud será presentada en su fecha», y el día formal (40 días antes del vencimiento en externa, 60 en interna) sale el pedido, presentado por la persona autorizada.
Son dos Notas Digitales de aviso del mismo vencimiento.

Métricas toma siempre la primera como el aviso que cuenta. De ahí salen tres cosas que no son lo que pasó:
- el pedido formal figura como una reiteración del RPAD a la DGMIT, y nadie reiteró nada;
- el aviso anticipado mide más que la regla (47 días en vez de 40, en el ejemplo de abajo);
- una nota DGMIT hecha después del pedido formal se cuenta desde el preaviso, que no pedía nada todavía.

La foto del año guardaría esas cifras para siempre.

## 2. Lo que decidió el usuario

1. Cuenta lo real: si la nota DGMIT se entregó después del preaviso y antes del pedido formal, la redacción se cuenta desde el preaviso; si se entregó después del pedido formal, desde el pedido formal.
   El aviso que cuenta para todo lo demás es el pedido formal.
2. La respuesta del área se cuenta desde la entrega real de la nota, aunque sea anterior al pedido formal. Es lo que ya hace: no cambia.
3. Una nota entregada no puede dejar de contar porque después se corrigió el vencimiento.
4. Que el RPAD vuelva a pedir, y le avise al área, un dataset que ya tiene su nota DGMIT es otro tema: va aparte.

Cambia dos cosas escritas en specs anteriores, solo para estos casos:
- «si hay dos, el primero» (spec 2026-10-24-metricas-y-reportes): con preaviso y pedido formal, cuenta el pedido formal;
- «un ciclo sin el aviso de la regla sigue sin contar en la redacción hasta que lo tenga» (spec 2026-12-17-nota-dgmit-fecha-corregida, 3): si el vencimiento se corrigió y la nota respondió al aviso del anterior, cuenta.

## 3. Qué no es

- No saca ningún ciclo de la mediana ni del promedio: una nota cargada cuenta (decisión del 24/11/2026).
- No cambia la respuesta del área, la preparación y carga ni la cobertura del aviso.
  «Para completar» lista lo mismo; el aviso que muestra de cada ciclo es el que cuenta, el pedido formal.
- No cambia las Notas Digitales, los emails, el Seguimiento (que muestra los dos avisos, porque los dos salieron) ni la base. Sin SQL.
- No cambia un aviso adelantado que no tuvo después su pedido formal: sin persona autorizada, la nota de la víspera ya es el pedido, y es el único aviso.
- No cambia los emails de antes del 12/10/2026 ni la regla del 17/12/2026 para la nota entre el email de 60 días y el de 40.

## 4. Las reglas

### El aviso que cuenta

Hay preaviso si el ciclo tiene dos Notas Digitales de aviso enviadas, en próximos a vencer, del vencimiento que rige, y la primera salió antes de la fecha de la regla.
En ese caso, el aviso de la regla es la segunda, el pedido formal, y la primera es el preaviso.
Mientras el pedido formal no haya salido, el aviso que cuenta es el único que hay.

De ahí salen, sin tocar sus reglas:
- el aviso anticipado, del pedido formal al vencimiento;
- las reiteraciones del RPAD, las posteriores al pedido formal;
- el inicio de la redacción y de la producción del relevamiento.

### Desde dónde se cuenta la redacción

- La nota se entregó el día del aviso que cuenta o después: desde ese aviso, como hoy.
- Se entregó antes, y después del preaviso o el mismo día: desde el preaviso.
  Es la regla del 17/12/2026: el preaviso es el primer aviso del ciclo.
- El vencimiento se corrigió antes de vencer, y la nota se entregó después del aviso del vencimiento anterior y antes del aviso del nuevo, haya salido o no: desde el aviso del vencimiento anterior.
  Hoy no cuenta hasta que sale el aviso nuevo, y si sale al año siguiente no cuenta en ningún año.

### La producción del relevamiento (gestión interna)

Las mismas reglas, también la del vencimiento corregido, con la entrega del relevamiento en lugar de la nota.
Sin esto, un relevamiento entregado entre el preaviso y el pedido formal pasaría a «En el día».
La regla del 17/12/2026 para los emails viejos sigue sin alcanzar a la interna.

## 5. Un ejemplo

Un externo que vence el 31/08/2026: fecha de la regla, 22/07/2026. Preaviso el 15/07 y pedido formal el 22/07.

| Nota DGMIT entregada | Hoy | Con el cambio |
|---|---|---|
| 17/07 | 2 días, desde el 15/07 | 2 días, desde el preaviso del 15/07 |
| 22/07 | 7 días, desde el 15/07 | En el día, desde el pedido del 22/07 |
| 30/07 | 15 días, desde el 15/07 | 8 días, desde el pedido del 22/07 |

En los tres casos, el aviso anticipado pasa de 47 a 40 días y las reiteraciones del RPAD, de 1 a ninguna.

Límite sabido: una nota del 21/07 da 6 días y una del 22/07, 0.
Es el mismo salto que ya tiene la regla del 17/12/2026, y sale de contar cada nota desde el aviso que ya había salido.

## 6. Qué se ve

En el modal de la redacción, debajo de la primera fecha:

```
Dataset            Pedido DDPC vía RPAD          Entrega de nota DGMIT     Días de redacción y entrega
Dataset inventado  15/07/2026                    17/07/2026 (N° 90/26)     2 días corridos (2 hábiles)
                   preaviso: la nota es
                   anterior al pedido del
                   22/07/2026
```

- En «Cómo se cuenta» del modal, una línea: «1 nota se entregó antes del pedido formal: se cuenta desde el preaviso.» y «5 notas se entregaron antes del pedido formal: se cuentan desde el preaviso.».
- En «Los casos», el aviso es el pedido formal, y la nota dice «2 días corridos (2 hábiles) desde el preaviso, del 15/07/2026».
- En la interna, lo mismo con el relevamiento: «preaviso: el relevamiento es anterior al pedido del 02/07/2026» y «1 relevamiento se entregó antes del pedido formal: se cuenta desde el preaviso.».
- Con un vencimiento corregido, el renglón dice «aviso del vencimiento anterior: el del nuevo todavía no salió» o, cuando sale, «aviso del vencimiento anterior: la nota es anterior al del 22/03/2027»; en «Los casos», «desde el aviso del vencimiento anterior, del 15/07/2026».
- El recorrido típico, los PDF, el Ciclo de vida, el Informe anual y la foto salen de los mismos días.
  En los PDF, las frases nuevas solo pueden salir en «Los casos destildados», que imprime las de «Los casos».

## 7. Cómo se arma

Todo en `services/metricasReglas.js`. La página imprime los renglones y las líneas del servidor tal cual.

- `casoDelCiclo` elige el aviso de la regla y suma dos claves al final del caso: `preaviso` (el día del preaviso, o null) y `aviso_anterior` (el día del aviso que contaba con el vencimiento anterior, o null).
- `hechosDe` las lee hasta `al`, como las demás, y con ellas decide desde dónde se cuentan la redacción y la producción.
- `VERSION_DE_LA_FOTO` sigue en 1: son claves nuevas, todavía no hay ninguna foto, y sin ellas se lee como hoy.

Caminos que se miraron:
- **Reconocer el preaviso por las dos notas y la fecha de la regla (elegido).** Sale de lo que Métricas ya lee.
- **Leer `cuenta_desde`, que guarda el día formal.** Suma una columna a la consulta que comparten el Seguimiento, los PDF y el anexo de la reiteración, para saber lo mismo.
- **Correr el inicio al día formal aunque el pedido no haya salido.** Contaría desde un aviso que nadie mandó.
- **Apartar los ciclos con preaviso.** Va contra la decisión del 24/11/2026.

## 8. Lo que queda anotado, sin tocar

- Una nota entregada antes de todo aviso, con el aviso ya en el año siguiente, no cuenta en ningún año. No pasó nunca; se documenta.
- Una nota entregada antes de que se apruebe la actualización anterior queda en el ciclo anterior. No pasó nunca; se documenta.

## 9. Pruebas

- **El aviso que cuenta:** con preaviso y pedido; solo preaviso; solo pedido; el preaviso que no se envió; el pedido que no se envió; `al` entre los dos; un pedido adelantado sin persona autorizada; una reiteración después; el pedido presentado un hábil antes de la fecha de la regla; en las dos gestiones.
- **La redacción:** la nota el día del preaviso, entre los dos, el día del pedido, después, y antes de todo.
- **La producción:** lo mismo con el relevamiento, y que un interno con emails viejos no cambie.
- **El vencimiento corregido:** para adelante y para atrás; con preaviso y con pedido formal; antes y después del aviso nuevo; con el cambio de año de por medio, en la foto de cada año.
- **Lo que se ve:** los renglones, las líneas en singular y en plural, «Los casos», la foto, el Ciclo de vida.
- **Lo que no cambia:** los casos reales de los tests, las huellas de Métricas y de los PDF, y el test de la spec del 17/12.
- El test «con la nota adelantada y otra en su fecha, el aviso de la regla es el primero» cambia con esta decisión.
- Con una copia de los datos de producción, fuera del repo: antes y después, ciclo por ciclo, sin y con los pedidos formales enviados.

## 10. Documentos y despliegue

- `docs/temas/metricas-y-reportes.md` está al tope de tamaño: la sección del PDF apaisado pasa a `docs/temas/metricas-pdf.md`, con su fila en el mapa de `CLAUDE.md`.
- `docs/temas/metricas-modal.md`, por los renglones y las líneas nuevas; `docs/temas/despliegue.md`, por lo que tiene que estar antes de la foto.
- Sin SQL, sin dependencias y sin versiones nuevas de scripts.
- Tiene que estar en producción antes de las 8:05 del 10/01/2027.

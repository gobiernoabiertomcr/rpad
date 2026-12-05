# El primer párrafo de los avisos de la víspera y la DIT en las notas internas

Fecha: 05/12/2026. Decisiones del usuario del 05/12/2026.
**Estado: aprobado por el usuario el 05/12/2026.**
Va en la misma rama y en el mismo kit que los textos de la autorización (`RPAD-deploy-textos-autorizacion`): en producción antes del miércoles 16/12/2026 a las 8:05.

## 1. Por qué

La víspera de la licencia del firmante titular, los avisos adelantados empiezan con el mismo párrafo que una solicitud común.
Con persona autorizada, cada dataset adelantado vuelve a salir en su fecha, presentado por ella: la nota de la víspera es un preaviso, para que la DGMIT esté al tanto, y hoy se lee como un pedido.
Sin persona autorizada, durante la licencia no sale ninguna nota: la de la víspera es el único pedido de esos datasets hasta la reiteración, y tiene que seguir pidiendo.
Lo que se adelanta son los pedidos que hubieran salido durante la licencia; sus vencimientos caen después de la licencia.
Por eso el texto no dice que vencen durante la licencia.
El sistema no sabe el tipo de la licencia (`usuarios_licencias` guarda solo las fechas): el texto dice «mi licencia», sin nombrar el tipo.

Además, el usuario quiere que las notas internas nombren a la Dirección de Investigación Territorial, que confecciona todos los datasets de gestión interna.

## 2. Los textos

Son del usuario, palabra por palabra (los preavisos y la oración del pedido los propuse yo y él los tomó; la DIT, la escribió él).
El sistema completa las fechas de la licencia con `formatoCorto`, como `periodoLicencia`.

**Preaviso, externa:**
«Informo a Ud. que los conjuntos de datos detallados a continuación, publicados en el Portal de Datos Abiertos Municipal y provistos por otras áreas municipales y organismos, son los que corresponde solicitar durante mi licencia. La presente es un aviso anticipado, para su conocimiento: cada solicitud será presentada en su fecha, conforme a la autorización que se indica a continuación.»

**Preaviso, interna:**
«Informo a Ud. que los conjuntos de datos de gestión interna detallados a continuación, publicados en el Portal de Datos Abiertos Municipal y confeccionados por la Dirección de Investigación Territorial, son los que corresponde solicitar durante mi licencia. La presente es un aviso anticipado, para su conocimiento: cada solicitud será presentada en su fecha, conforme a la autorización que se indica a continuación.»

**Pedido adelantado:** el párrafo de la solicitud de su gestión con una oración después de la primera:
«Con motivo de mi licencia, del {desde} al {hasta}, se anticipan los que corresponde solicitar durante ese período.»

**Solicitud interna (todos los días, y la base del pedido adelantado interno):**
«Informo a Ud. que los conjuntos de datos de gestión interna detallados a continuación, publicados en el Portal de Datos Abiertos Municipal, requieren ser actualizados. En tal sentido, solicito tenga a bien gestionar su actualización ante la Dirección de Investigación Territorial o el área de esta Dirección General responsable de su producción.»

**Reiteración interna:** la última oración pasa a ser la misma:
«… Solicito tenga a bien gestionar su actualización ante la Dirección de Investigación Territorial o el área de esta Dirección General responsable de su producción.»

La solicitud y la reiteración externas no cambian.

## 3. Cuál sale

Solo en un aviso de la víspera (con anticipo) que trae algún dataset adelantado (`rangoVencimientos` no es null):
- **preaviso**, si el aviso comunica la autorización (`autorizacion` no es null) y todo lo que trae vuelve a salir en su fecha: cada dataset es adelantado (tiene `cuenta_desde`) y tiene un día en que la persona autorizada lo presenta (`diaDelAvisoEnSuFecha` no da null con sus ausencias de ese día);
- **pedido adelantado**, en cualquier otro caso: sin persona autorizada, con datasets del aviso común de ese mismo día (su pedido es hoy y no se repite) o con uno que ella no llega a presentar.

El preaviso con un dataset que no vuelve dejaría a la DGMIT esperando un pedido que no llega.
Un aviso de la víspera sin ningún adelantado, y todos los demás avisos, llevan el párrafo de siempre.

## 4. Cómo se arma

- **Elegido:** decide `avisoDelDia` (`services/notasDigitales.js`), que ya arma lo adelantado, el `rangoVencimientos` y la autorización del aviso, y conoce la licencia y las ausencias de la persona autorizada.
  Devuelve además `vispera` (`{ version: 'preaviso' | 'pedido', desde, hasta }` o null), que pasa a `generarNota` y a `construirNota` como `rangoVencimientos`.
  `construirNota` solo elige el texto.
  Lo hereda todo lo que pasa por `avisoDelDia`: la corrida, la vista previa y la prueba de Correos.
- **Descartado, un tipo de nota «preaviso»:** el Seguimiento, Métricas y la reiteración cuentan los avisos por su tipo y su `cuenta_desde`; se rompería el circuito.
- **Descartado, que decida `construirNota` con los datasets:** es pura y no sabe cuándo falta la persona autorizada.

## 5. Lo que no cambia

- El asunto, la referencia, las tablas, los anexos, el párrafo de autorización, la leyenda y la justificación.
- El aviso en su fecha (el que presenta la persona autorizada) lleva el párrafo de siempre y «Este pedido ya se había adelantado por…»; si es interno, con la oración nueva de la DIT.
- Lo ya enviado: queda en bytes.
- Sin SQL ni columnas nuevas: la versión no se guarda, sale de los datos del día.

## 6. Límites sabidos

- Si después de la víspera cambian las ausencias de la persona autorizada, o la licencia se anula, se acorta (el titular vuelve antes) o cambia de persona autorizada, un dataset anunciado en el preaviso puede no volver a salir: lo adelantado solo vuelve a salir en un día con persona autorizada.
  Lo toma la reiteración, que cuenta los 20 días desde su `cuenta_desde`, como hoy.
- La solicitud y la reiteración internas cambian para todas las notas desde el despliegue.

## 7. Pruebas y simulación

- `construirNota`: las tres versiones en las dos gestiones, la solicitud y la reiteración internas nuevas, y que la externa no cambia.
- `avisoDelDia` con base: preaviso con persona autorizada; pedido sin ella; pedido con un dataset del aviso común del mismo día; pedido con uno que ella no llega a presentar; párrafo de siempre en la víspera sin adelantados y en el aviso en su fecha.
- La suite completa antes y después.
- Dos simulaciones del 05/12/2026 al 15/01/2027 sobre la copia de producción (pedido del usuario), con la licencia del titular que tiene la copia:
  - con persona autorizada, como la anterior: los avisos de la víspera con el preaviso, el aviso interno en su fecha y la reiteración interna con la oración de la DIT, y lo demás igual;
  - sin nadie a cargo: los avisos de la víspera con el pedido adelantado, ninguna nota durante la licencia y la reiteración a la vuelta.

## 8. Decisiones mías

- El preaviso no repite las fechas: el párrafo de autorización, que va justo debajo, ya dice «del … al …».
- La regla de la sección 3 (el usuario la vio y no la objetó).
- El nombre `vispera` y su forma.
- Si falla la consulta de las ausencias de la persona autorizada, el aviso sale igual, con el pedido (la versión que pide), y el error queda en el resumen de la corrida (`errorEnSuFecha`).
- Además de la regla, se dejan dos simulaciones completas en vez de una muestra suelta del pedido (pedido del usuario).

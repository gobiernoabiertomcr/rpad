# La planta transitoria (diseño, 18/12/2026)

## Por qué

Personas del equipo pasan de contrato a planta transitoria, una figura que el RPAD no tiene.
El pase sería en febrero de 2027, sin fecha cerrada: el sistema tiene que estar listo antes.
Según el usuario, la planta transitoria comparte casi todo con la planta permanente.
Hoy el vínculo (`usuarios.vinculo`) admite planta permanente, planta política y contrato, y Mi espacio lo traduce a una modalidad: las dos plantas son 'planta' y contrato es 'contrato' (`MODALIDAD_DEL_VINCULO`, `services/miEspacioReglas.js`).
El informe del escaneo (fuera del repo) detalla lo que tiene cada vínculo y lo que hace hoy un cambio de vínculo.

## Decisiones del usuario (18/12/2026)

1. Un vínculo propio, «Planta transitoria» (`planta_transitoria`), que en Mi espacio es la modalidad 'planta': las mismas licencias, topes, franquicia, francos y uso autorizado que la planta permanente.
2. En las notas, un renglón propio, como el de contrato: «Personal de planta transitoria, cumpliendo funciones de».
   En la firma, un renglón más chico entre el nombre y el cargo; dentro de los párrafos, en minúscula («{nombre}, personal de planta transitoria, cumpliendo funciones de {cargo}, …»).
   Va en los mismos lugares que el de contrato: la firma de las Notas Digitales (titular y persona autorizada), el párrafo y la nota de autorización, «Propuesto por» de la nota de auditoría y la nota de licencia en Word (la firma y el párrafo «se encargará de las tareas»).
3. El cambio de vínculo se hace a mano, en Configuración → Usuarios, el día 1 del mes del pase: no hay vínculo programado ni historial de vínculos.
4. De lo cargado como contrato solo sigue valiendo la licencia ordinaria (las vacaciones).
   Las horas a favor, las horas acumuladas y la planilla dejan de valer: es lo que ya hace el sistema al cambiar el vínculo (quedan guardadas, en gris o sin mostrarse, y no cuentan).
5. Desde el mes del pase, las horas extras son las de la planta permanente: las del 50 % en días hábiles no se registran en el RPAD; las del 100 %, cada 7 horas, un franco.
6. La franquicia del año del pase es proporcional, pero la cifra la da Recursos Humanos: tiene que ser configurable.
   La carga cada persona en Mi espacio, por año, y se ofrece a toda la planta (permanente, política y transitoria), con 42 si nadie la cambia.
7. Los días de estudios, atención médica y grupo familiar usados en el año como contrato siguen descontando del tope del año después del pase (lo que ya hace el sistema).

## Caminos que se pesaron

- **Vínculo nuevo (elegido).**
  Guarda el dato real, no cambia lo que ven las personas de planta permanente y deja distinguir a la planta transitoria donde hace falta (el renglón de las notas; ya había una decisión escrita que la separa: ni contrato ni planta transitoria quedan a cargo de una Dirección).
  Lleva una migración chica.
- **Renombrar «Planta permanente» a «Planta permanente / transitoria».**
  Sin SQL, pero cambia lo que ven las personas de planta permanente, toca más tests que el vínculo nuevo y no deja distinguir: el renglón propio no se podría hacer.
- **Sin código: cargarlas como «Planta permanente».**
  Inmediato, pero el dato queda mal y tampoco hay renglón propio.

## Qué cambia

### La base

- `usuarios.vinculo` suma `planta_transitoria` al final del enum, con `DEFAULT NULL`, como las migraciones que amplían un enum (`migracion-mi-espacio-maternidad.sql`).
- `mi_espacio_anios` suma `horas_franquicia` (entero chico, NULL): las horas de franquicia de ese año; NULL es 42.
- Una sola migración aditiva (`database/updates/migracion-planta-transitoria.sql`) y su vuelta atrás; las dos cosas también en `database/schema.sql`.
- La vuelta atrás pasa primero a quien tenga `planta_transitoria` a `planta_permanente` (la misma modalidad) y después achica el enum y saca la columna.
- La migración va antes que el código: `estadosDe` lee `mi_espacio_anios`, y una columna sin migrar da 500 en todo Mi espacio.

### Configuración y el vínculo

- `VINCULOS` (`services/usuariosReglas.js`) suma `planta_transitoria`.
- El select del vínculo (`public/configuracion.html`) suma «Planta transitoria» después de «Planta permanente».
- `Utils.textoVinculo` (`public/js/api.js`) dice «Planta transitoria»: la lista de usuarios, el historial y Mi perfil.
- Quién lo cambia, el historial y que no avise a nadie: igual que hoy.

### Mi espacio: el vínculo

- `MODALIDAD_DEL_VINCULO` suma `planta_transitoria: 'planta'` y `TEXTO_MODALIDAD`, `planta_transitoria: 'Planta transitoria'` (van juntos: uno sin el otro da 500 en el Resumen).
- El encabezado del Resumen dice «…, planta transitoria» y el modal de saldos «Modalidad: Planta transitoria».
- El mensaje sin modalidad nombra los cuatro: «Pedile a administración que cargue tu modalidad (planta permanente, planta transitoria, planta política o contrato) en Configuración → Usuarios.».
- Nada más de Mi espacio mira el vínculo: lo demás sale de la modalidad y no cambia.

### Mi espacio: las horas de franquicia de cada año

- El tope de la franquicia de un año es `horas_franquicia` de la fila de ese mismo año en `mi_espacio_anios` o, sin fila o con NULL, 42.
  No se hereda del año anterior, a diferencia de los días de vacaciones y los estudios: un año reducido no pasa al siguiente.
- Ese tope reemplaza al 42 fijo en todo lo que cuenta la franquicia: lo usado contra el tope, «Te quedan … de N horas de franquicia», la validación de una carga, lo que se pierde el 31/12 (`franquiciaQueVence`), «Vence pronto», el email de vencimiento, las opciones de «Cargar licencia» y el máximo del campo «Horas de franquicia» de «Para arrancar» (el del año del arranque).
- Bajar el número por debajo de lo ya usado no frena nada: queda como un tope que se pasa, en ámbar («Revisá …»), como cuando se corrige el saldo inicial o los días de vacaciones.
- «Mis vacaciones y saldos», solo en planta, suma después de «Licencia por estudios» un grupo «Franquicia {año}» con un campo «Horas que te corresponden», entero de 1 a 42, precargado con el número del año (42 si no hay).
  El rótulo es distinto del de «Para arrancar» («Horas de franquicia», lo usado antes del arranque) a propósito.
  Ayuda: «42 horas por año. Si Recursos Humanos te asignó otra cantidad para este año (por ejemplo, porque empezaste en planta durante el año), escribila.».
  En contrato el grupo no aparece.
- El máximo del campo «Horas de franquicia» de «Para arrancar» sigue al número elegido en el modal (como los días de vacaciones siguen a los días elegidos, `camposConLoElegido`), así bajar las horas del año no deja el año guardado y el saldo rechazado.
- `GET /mi-espacio/anio/:anio` devuelve `horas_franquicia` (la del año pedido, 42 sin fila) y `PUT /mi-espacio/anio/:anio` la acepta: un entero de 1 a 42; si no llega, la guardada no cambia (una pestaña abierta con la página anterior manda solo los días y los estudios).
  Fuera de rango o no entero da 400 en `horas_franquicia`, con un mensaje que la página repite (test de paridad).
- En contrato el número guardado no se usa.

### Las notas y el Word

- El renglón deja de ser solo de contrato: sale del vínculo, «Personal contratado, cumpliendo funciones de» para `contrato` y «Personal de planta transitoria, cumpliendo funciones de» para `planta_transitoria`; ninguno para los demás.
- Mismo lugar, misma letra y mismo tamaño que hoy el de contrato, en el HTML y el PDF de las Notas Digitales y en el Word de la nota de licencia.
  El Word de una Nota Digital no dibuja la firma (sale del HTML guardado): ahí el renglón aparece solo dentro de los párrafos.
- En el Word de la nota de licencia (Arial 9) el renglón nuevo no entra en una línea y se parte en dos, sin tocar el diseño de la firma (decisión del usuario, 18/12/2026); en el PDF de las Notas Digitales (8 pt) entra en una; en la muestra de Mi perfil puede partirse.
- Los datos salen de las mismas consultas que hoy miran `vinculo <=> 'contrato'` (`firmasService.js`, `auditoriaService.js`) y del vínculo que ya lee la nota de licencia.
- La muestra de la firma de Mi perfil («Así sale en las notas») también lo dibuja.
- Lo ya enviado no cambia (queda en bytes); una reiteración o una nota nueva sale con el vínculo del día.

### Documentos

`docs/temas/` de Mi espacio (la modalidad y la franquicia por año), la nota en Word, la maternidad (hoy dice que no hay planta transitoria), Configuración, Notas Digitales, auditoría, base de datos y despliegue (la migración en su orden).

## Lo que no cambia, a propósito

- No hay historial de vínculos ni vínculo programado: un cambio se aplica a todo lo cargado, hacia atrás y hacia adelante.
- Lo de contrato que queda después del pase no se borra ni se convierte: no cuenta, como hoy.
  La planilla de contrato deja de verse; las horas a favor ya cargadas se ven en gris.
- Si después del pase la persona guarda «Mis vacaciones y saldos», el saldo inicial de horas acumuladas de contrato se borra (el guardado reemplaza todos los saldos): ya no vale, y no se toca.
- Las horas extras al 50 % no se registran (como en la planta permanente).
- Nada ata «desde el mes del pase» a una fecha: después del cambio, la página deja cargar horas extras de planta o una franquicia con fechas anteriores, como a cualquier persona de planta.
- Un uso autorizado de contrato de exactamente 7 horas contaría como un franco de planta (`fueraDeLaModalidad` solo deja afuera los de otras horas); la página de contrato no ofrece usos autorizados: se revisa antes del pase, sin tocar la regla.
- La maternidad queda habilitada para la planta transitoria, como todas las licencias de planta.
- Ninguna regla de Configuración, de auditoría ni de quién firma mira el vínculo nuevo.

## El día del pase

- El código y la migración quedan desplegados antes de febrero de 2027.
- El día 1 del mes del pase, administración cambia el vínculo de cada persona en Configuración → Usuarios, con la página recargada después del despliegue (una pestaña anterior no tiene la opción y, al guardar, dejaría el vínculo vacío).
- Ese día, cada persona abre «Mis vacaciones y saldos» y, si Recursos Humanos le dio otra cifra de franquicia para 2027, la escribe.
  El modal guarda también «Para arrancar»: aparece el campo «Horas de franquicia» del año del arranque (lo usado antes del arranque), que para quien venía de contrato es 0, y el guardado borra el saldo inicial de horas acumuladas (ya no vale).
- Antes del pase conviene que cada persona use o anote lo que le quede de contrato.

## Lo que decidí yo (para revisar)

- El orden del select: Planta permanente, Planta transitoria, Planta política, Contrato.
- En la lista de Configuración el cargo de la planta transitoria se ve solo, como el de la planta permanente: el «Cumple funciones de … (sin designación formal)» es de contrato.
- Las horas de franquicia son enteras, de 1 a 42 (el código de hoy lee un tope de 0 como «sin tope»), y el campo solo edita el año de hoy, como los días de vacaciones del modal.
- NULL en la base es 42; la página siempre manda un número.
- El nombre de la columna: `horas_franquicia`.

## Lo que no sé

- El `sql_mode` de producción (importa para una vuelta atrás que no pase antes las filas a otro vínculo).
- La fecha exacta del pase.

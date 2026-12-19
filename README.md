![RPAD - Registro Permanente de Actualización de Datasets](public/img/logo-2025.png)

# RPAD - Registro Permanente de Actualización de Datasets

![Versión](https://img.shields.io/badge/version-2.0.0-blue.svg)
![Node](https://img.shields.io/badge/node-v22.18.0-green.svg)
![License](https://img.shields.io/badge/License-CC%20BY--SA%204.0-blue)

Sistema de seguimiento y gestión de actualización de datasets para la Municipalidad de Comodoro Rivadavia.

**Versión actual:** 2.0.0

## Descripción

RPAD permite registrar datasets, asignarles frecuencias de actualización y monitorear su estado. El sitio público le muestra a la ciudadanía cuánto del registro está al día (el índice de actualización), todos los conjuntos de un vistazo y qué vence en los próximos meses; el equipo y las áreas siguen ahí los vencidos y los próximos a vencer, diferenciando entre gestión interna y externa. Incluye un sistema de doble verificación donde un operador propone cambios y un segundo operador los aprueba o rechaza antes de que se apliquen.

## Tecnologías

- **Backend**: Node.js + Express (JavaScript ES Modules)
- **Frontend**: HTML5, CSS3, JavaScript vanilla
- **Base de datos**: MySQL/MariaDB
- **Autenticación**: JWT
- **Gráficos**: SVG y HTML propios (la portada, el calendario y Métricas), sin librerías por CDN
- **Tipografía**: Bricolage Grotesque (títulos) y Figtree (texto), de Google Fonts
- **Íconos**: Lucide, como SVG embebidos
- **Email**: Nodemailer
- **PDFs**: PDFKit
- **DOCX:** docx (generación programática de documentos Word)
- **QR:** qrcode (código QR del anexo de las Notas Digitales, dibujado como vectores en el PDF)

## Roles de Usuario

El sistema cuenta con cinco roles de usuario:

| Rol | Descripción | Permisos |
|-----|-------------|----------|
| `superadmin` | Administrador con la cuenta protegida | Todo lo de `admin`. Su cuenta solo la modifica su titular. Recibe un email cuando otro usuario crea un admin o un editor, cambia un rol, cambia el email de un admin o un editor, reactiva a uno de ellos o desactiva a alguien. Se asigna por SQL, no desde la aplicación. |
| `admin` | Administrador completo | Proponer creación, edición y eliminación de datasets. Aprobar o rechazar cambios propuestos por otra persona. Gestionar usuarios, licencias, áreas y feriados en Configuración. Configurar notificaciones SMTP. Generar reportes y armar notas con el Generador de Notas. Cargar las métricas manuales de Métricas y Reportes. Cargar, editar y borrar proyectos, hitos, logros y sus archivos en Herramientas → Proyectos. |
| `editor` | Administrador sin la responsabilidad formal de auditar | Todo lo de `admin`, con tres diferencias: audita cambios de otros **de respaldo** (si ese día no hay ningún auditor disponible) o, los que propuso un auditor, **sin responsabilidad por la auditoría** (si hay auditores disponibles), en el panel de usuarios solo crea y modifica lectores y colaboradores (y solo pasa a alguien de lector a colaborador o al revés) y no puede ser firmante titular de las Notas Digitales. Puede tener licencia, cargar su firma y ser la persona autorizada del firmante. |
| `colaborador` | Lector que carga notas DGMIT | Todo lo de `lector` y, además, carga las notas DGMIT en Herramientas → Seguimiento (y corrige o anula las que cargó) y arma las notas de la DGMIT con el Generador de Notas (Herramientas → Notas). No modifica datasets, no audita cambios y no entra a la administración. Pensado para el personal de la DGMIT (ver [Notas DGMIT](#notas-dgmit) y [Generador de Notas](#generador-de-notas)). |
| `lector` | Solo lectura | Ver la portada, el calendario, los datasets, Métricas y Reportes, Proyectos (también bajar y previsualizar sus documentos y archivos) y Seguimiento sin poder modificar datos. No usa el Generador de Notas (Herramientas → Notas). Usa su propio [Mi espacio](#mi-espacio), como todos los roles. |

Los cambios sobre datasets requieren doble verificación: alguien propone y otra persona aprueba o rechaza. Auditan los **auditores** (superadmin y admins). Un editor audita **de respaldo** si ese día no hay ningún auditor disponible que no lo haya propuesto, y el cambio queda "aprobado o rechazado de respaldo". Si hay auditores disponibles, un editor puede aprobar o rechazar el cambio que propuso un auditor (por ejemplo, cuando un auditor se lo pide), y queda "aprobado o rechazado **sin responsabilidad por la auditoría**": Mi Perfil se lo avisa antes y lo muestra después. El cambio que propuso un editor, con auditores disponibles, lo auditan ellos. Los usuarios con rol `lector` ven el mensaje "Solo lectura" en lugar de los botones de acción.

**Días sin auditor:** un día hábil en el que ningún superadmin ni admin está disponible (activo, con contraseña y sin licencia; los editores no cuentan, se informan como respaldo). Los días hábiles seguidos forman un período (un fin de semana o un feriado en el medio no lo cortan) y cada período dice cuándo vuelve a haber un auditor. El sistema lo avisa en tres lugares: el formulario de licencias advierte los días sin auditor que dejaría esa licencia (sin bloquear el guardado); a quien propone un cambio que hoy no tiene a nadie que lo audite le llega, en el recordatorio de las 14:00, un único aviso por cambio con la fecha de vuelta; y Correos → Estado muestra cuántos cambios no tienen a quién pedirle la auditoría y los próximos períodos.

### Configuración: Usuarios, Licencias, Áreas y Feriados

**Administración → Configuración** (`configuracion.html`) junta en una sola página, con cuatro pestañas, lo que antes eran Usuarios y Áreas, y los feriados: **Usuarios**, **Licencias**, **Áreas** y **Feriados**. La pestaña queda en la dirección (`configuracion.html#licencias`, `configuracion.html#areas`, `configuracion.html#feriados`) y recargar la página la conserva. Entran superadmin, admin y editor. Los links viejos siguen andando: `usuarios.html` lleva a Usuarios (con `#licencias`, a Licencias) y `areas.html`, a Áreas; los emails al superadmin abren Configuración.

En la pestaña **Usuarios**, admin y superadmin pueden (el editor, solo sobre lectores y colaboradores, y como cambio de rol solo de lector a colaborador o al revés):

- **Crear usuarios.** El usuario nuevo recibe un email con un link para elegir su contraseña (vence en 72 h). Nadie ve ni envía contraseñas.
- **Editar** nombre, usuario, email, cargo, vínculo (planta permanente, planta transitoria, planta política o contrato) y rol (admin, editor, colaborador o lector). Debajo del rol, una línea explica qué puede hacer cada uno.
- **Desactivar y reactivar.** Desactivar cierra las sesiones de esa persona en el acto. Los usuarios nunca se borran.
- **Enviar un link para restablecer la contraseña** (vence en 2 h), o reenviar la invitación. Cambiar el email de un usuario o desactivarlo anula sus links pendientes: hay que reenviarle el link.
- **Ver el historial** de cambios de cada usuario.
- **Licencias** (pestaña Licencias): fechas de licencia de admins, editores y del superadmin. Durante la licencia esa persona no recibe emails del sistema. En la licencia de quien firma las notas, los avisos se anticipan al último día hábil anterior, contando los feriados de la pestaña Feriados (para una licencia desde el 09/12/2026, el viernes 04/12: el 07/12 es no laborable y el 08/12, feriado). Si la licencia empieza a continuación de otra suya, no hay anticipo y la fila lo dice ("Empieza a continuación de otra licencia: los avisos no se adelantan. …"); una sin días hábiles, "No tiene días hábiles: las notas no cambian.". El titular puede autorizar a otra persona: la autorización se comunica en esa nota (o en una nota de autorización) y la persona autorizada presenta las demás notas con las dos firmas, citando su número, y vuelve a presentar cada aviso adelantado en su fecha. Si no autoriza a nadie, la reiteración que toque sale a la vuelta, si es un mes de reiteración; si no, en el próximo. Si la persona autorizada también va a faltar algunos días, el formulario lo advierte (esos días no se generan notas). Desde el 27/10/2026 la persona autorizada puede cargar su licencia aunque falte todos los días de la del titular (antes no la dejaba): esos días no se presentan notas, lo que toque avisar sale a la vuelta y Correos → Estado lo muestra como advertencia. Lo que se controla es elegirla: no se puede autorizar a quien ya está de licencia todos esos días, pero corregir solo las fechas de la licencia del titular no la vuelve a controlar. Las licencias que pasan solas desde [Mi espacio](#mi-espacio) llevan la insignia **Cargada desde Mi espacio** y se editan como cualquier otra; **anular una la borra también de Mi espacio**, la anule quien la anule (la confirmación lo dice: "Se cargó desde Mi espacio: también se borra de ahí."), salvo que en Mi espacio haya empezado antes de hoy: ahí queda para que la persona la revise, y el mensaje lo dice. El formulario avisa, debajo de las fechas, los días en que no habría ningún auditor disponible (cuenta las demás licencias y la que se está cargando), y arriba de la lista se muestran los próximos 60 días sin auditores.

Siempre tiene que haber al menos **2 auditores** (superadmin o admins activos): el panel no deja desactivar ni pasar a editor, colaborador o lector a un admin si quedarían menos, ni pasar a editor, colaborador o lector a quien firma las Notas Digitales. Cualquier usuario puede pedir un link nuevo desde **"¿Olvidaste tu contraseña?"** en la pantalla de ingreso.

El superadmin recibe un aviso por email cuando otro usuario crea un administrador o un editor, cambia un rol, cambia el email de un administrador o un editor, reactiva a uno de ellos o desactiva a alguien. Durante su licencia esos avisos se retienen: a la vuelta le llega un solo email de resumen con todos.

En la pestaña **Áreas** están los organismos responsables de los datasets:

- **El aviso:** si a alguna área con datasets de gestión externa no le llega el aviso de los 40 días porque no tiene ningún email cargado, arriba se dice cuántas son, con el botón **Ver las áreas sin email**.
- **La lista:** un buscador (nombre, dependencia, email o persona de contacto), los filtros Todas, Municipales, Fuera del municipio, Sin email y Sin datasets (este, solo si hay alguna), y una tabla con el área y su dependencia, el ámbito, los emails del área, la persona de contacto y la cantidad de datasets activos.
- **Nueva área y Editar:** el nombre y la dependencia, cada uno con su artículo (debajo, "Así se lee en las notas", como lo escribe el Generador de Notas), el ámbito (Municipal o Fuera del municipio), los emails y teléfonos del área y la persona de contacto. Los botones quedan siempre a la vista, aunque la ventana sea baja. No se guarda un nombre vacío o repetido (sin importar mayúsculas ni tildes) ni un email que no parece una dirección.
- **Borrar:** solo un área sin ningún dataset, activo o dado de baja, y sin cambios pendientes que la elijan. Pide confirmación y no se puede deshacer.
- **Los datos de contacto** de las áreas (emails, teléfonos y persona de contacto) solo los ve administración: sin esa sesión, las APIs públicas de áreas y de datasets ya no los devuelven.
- **Detalle de diseño:** `docs/superpowers/specs/2026-10-24-configuracion-design.md`.

En la pestaña **Feriados** están los días no hábiles que no son los 9 feriados nacionales fijos: los nacionales que cambian de fecha (Carnaval, Semana Santa, los trasladables y los extraordinarios), los de Chubut, los de Comodoro y los días no laborables (el Jueves Santo, los días con fines turísticos y los asuetos):

- **Son los días no hábiles de todo lo que sale solo** (desde [Feriados en las Notas Digitales y los recordatorios](#feriados-en-las-notas-digitales-y-los-recordatorios-2026-10)): junto con los 9 fijos, esos días no sale ninguna Nota Digital, ni la nota de auditoría, ni el email de los 40 días a las áreas, ni el resumen al superadmin, ni ningún recordatorio (los de cambios pendientes, el aviso de vencimiento de [Mi espacio](#mi-espacio) y los de la agenda), y no cuentan como días hábiles en las licencias de Configuración ni en Mi espacio. Correos → Estado, la vista previa y la prueba, Configuración → Licencias y Mi espacio anuncian cada fecha con ellos. **Desde [Feriados en Métricas, el Ciclo de vida del dato y la Agenda de pedidos](#feriados-en-métricas-el-ciclo-de-vida-del-dato-y-la-agenda-de-pedidos-2026-10), son los días no hábiles de todo el sistema:** Métricas, el Ciclo de vida del dato, la foto del 31/12, el Informe anual y la Agenda de pedidos cuentan con los mismos feriados, como lo dice el aviso azul de arriba.
- **La lista de un año:** el selector del año (el en curso, el siguiente y los anteriores con feriados cargados), los filtros Todos, Nacionales, De Chubut, De Comodoro, No laborables y Fijos del sistema, con su cantidad, y una tabla con la fecha y su día de la semana, el nombre, el tipo y si se repite. Los 9 fijos se ven en gris y no se editan. Debajo del nombre, las aclaraciones: de qué fecha se trasladó, si cae en fin de semana o si cae el mismo día que otro feriado.
- **Nuevo feriado y Editar:** la fecha (con su día de la semana), el nombre, el tipo (Nacional, De Chubut, De Comodoro o No laborable), "Trasladado del" (opcional) y "Se repite todos los años, el mismo día", para los de fecha fija, como el aniversario de la ciudad; los móviles se cargan año por año. Siempre el día entero. Al guardar, avisa si ese día cae en fin de semana o ya es feriado, sin frenar el guardado. Debajo de la fecha dice cuántas licencias cargadas en Mi espacio lo incluyen ("sus días hábiles se recalculan"), solo si el feriado cambia de verdad un día hábil (no un sábado, un domingo, uno de los 9 fijos ni un día que ya es feriado) y, en uno que se repite, en todos los años en que rige. Si algunas son vacaciones, dice además que en ellas ese día queda para restituir con nota y hasta cuándo ("1 licencia cargada lo incluye: son vacaciones, y ese día queda para restituir con nota hasta el 30/04/2027."; ver [Mi espacio](#mi-espacio)), sin decir de quién.
- **Uno que se repite:** si un año se corre, ese año se marca "no rige" y se carga el día al que se pasó ("Se pasó al"); los demás años no cambian. Darlo de baja vale desde el año que se elija: los anteriores tampoco cambian. Corregir su fecha o su nombre corrige todos los años (es para los errores de carga).
- **Arranca precargada** con los de 2026 y 2027, cada uno con su fuente (ver [Migración: Feriados](#migración-feriados)). Lo que todavía no está decretado se carga desde la pestaña cuando salga.
- **Quién:** cargan, corrigen y dan de baja los que entran a Configuración; cualquier usuario con sesión puede leerlos por la API (`GET /api/feriados`).
- **Detalle de diseño:** `docs/superpowers/specs/2026-10-26-feriados-design.md` (las fuentes de cada fecha, en `docs/superpowers/specs/2026-10-26-feriados-fuentes.md`).

## Campo "Qué se solicita" de los datasets

Cada dataset tiene un campo opcional **"Qué se solicita"**: qué información concreta tiene que enviar el área responsable para actualizarlo (registros, campos, cobertura y formato). Es un texto que vale para cualquier ciclo de actualización, sin fechas puntuales.

- **Dónde se edita:** en el formulario del dataset del panel de administración (`admin.html`).
- **Doble verificación:** es un dato del dataset como los demás. Quien lo edita lo propone y otra persona lo aprueba o rechaza; al revisar el cambio se ve el texto anterior y el nuevo. Un campo vacío queda sin texto (`NULL`).
- **Dónde se muestra:** en la página pública del dataset (`dataset.html`), en el recuadro "Qué se solicita" (si el dataset no tiene texto, no se muestra), y en el **anexo** que acompaña a los avisos de las Notas Digitales. Si un dataset no lo tiene cargado, el anexo usa un texto genérico.
- **Carga inicial:** la migración `database/updates/migracion-que-se-solicita-datos.sql` carga el texto de los 80 datasets activos (ver [Segunda entrega de Notas Digitales](#segunda-entrega-de-notas-digitales)). Se corre una sola vez, en ese despliegue: después, cada texto se cambia solo con doble verificación.

## Fechas de los datasets

Cada dataset tiene tres fechas distintas, y el sistema no las confunde:

- **Datos al:** el día al que llegan los datos publicados. Siempre es el último día de un mes (febrero, el 28).
- **Cargado en el portal** (`ultima_actualizacion`): el día en que se cargó en el Portal de Datos Abiertos, no la fecha de los datos.
- **Próxima actualización** (el vencimiento del dataset): siempre el último día de un mes. Los datos se piden al último día del mes anterior, para que el área tenga un mes de margen. La API no guarda una fecha nueva que no la cumpla.

Cada dataset tiene además un **tipo de pedido** (acumulado, foto al corte, año anterior completo, ejercicio, próxima edición, relevamiento interno o eventual), que define qué dice la columna **"Datos solicitados"** de las Notas Digitales y del anexo. Se pide siempre todo lo que falta desde los últimos datos publicados.

- **Registrar actualización** (admin) pregunta a qué fecha son los datos, cuándo llegaron ("Recibido el", obligatorio) y cuándo se cargaron, y en gestión externa quién entregó los datos ("Los entregó el área" o "Los obtuvo Datos Públicos de una fuente pública"; con la fuente pública la fecha se llama "Obtenido el" y en los datasets con "Requiere nota DGMIT" en "No" viene elegida). Propone opciones para la próxima sin elegir ninguna: la persona elige y todo pasa por la doble verificación. Al aprobarse queda un renglón en el historial de actualizaciones del dataset.
- **La edición no registra actualizaciones:** el formulario del dataset no deja cambiar a la vez "Cargado en el portal" y la próxima ("Para registrar una actualización, usá «Registrar actualización»."). Corregir una sola de las dos fechas sigue siendo posible.
- **Dónde está la regla:** `services/fechasDatasetReglas.js`. La pantalla no recalcula nada: le pide el pedido y las opciones al servidor.
- **Detalle de diseño:** `docs/superpowers/specs/2026-10-17-fechas-datasets-design.md`.

## Sitio público

Cinco páginas se ven sin sesión: la portada, Datasets, el detalle de cada dataset, el Calendario y Contacto. Todas comparten con las pantallas de administración el encabezado (Inicio, Datasets, Calendario y Contacto a la vista), el menú lateral y el footer (`RPAD v2.0.0`). Los estados, los días y la tasa salen del servidor: las páginas no recalculan nada.

- **Portada** (`index.html`): el **índice de actualización** ("El registro sigue 81 conjuntos de datos. De ellos, 14 tienen frecuencia de actualización eventual: se actualizan cuando hay novedades y no tienen vencimiento." y, en grande, "El 81% de los datasets que tienen fecha de vencimiento están al día: 54 de 67."), el **mosaico** con un cuadrito por conjunto de datos agrupado en Al día, Vencidos y Eventuales, con la cantidad de cada categoría en la leyenda (cada cuadrito lleva a su detalle), **qué vence en los próximos 12 meses** (cada mes lleva al listado de ese mes), y las listas de **Vencidos**, **Próximos a vencer** y **Últimas cargas en el portal**.
- **Datasets** (`datasets.html`):
  - **Estados** como botones con su cantidad: Todos, Actualizados, Próximos a vencer, Vencidos (con "Todos los vencidos", Atrasados y Sin respuesta del área), Eventuales y Sin fecha (solo si hay). Las cantidades cuentan lo que dejan los otros filtros.
  - **Filtros**: Buscar (título, área y descripción), Tema (principal o secundario) y Frecuencia, más "Limpiar filtros".
  - **Ordenar por**: Nombre, Próximo vencimiento o Área.
  - **Vista**: Tarjetas (de a 24 por página) o Lista (una tabla de a 50, que en el celular se apila).
  - Todo queda en la URL, así un link guarda lo elegido: `?estado=actualizado|proximo|vencidos|atrasado|sin-respuesta|eventual|sin-fecha`, `?tema=ID`, `?frecuencia=ID`, `?busqueda=texto`, `?mes=AAAA-MM` (los que vencen ese mes, desde la portada o el calendario), `?orden=proxima|area` y `?vista=lista`. El orden y la vista se escriben solo si no son los por defecto.
  - **Exportar CSV** con lo que dejan los filtros.
- **Detalle** (`dataset.html?id=N`): estado, área, temas, link al Portal de Datos Abiertos, Descripción, Qué se solicita, Observaciones, las tres fechas ("Datos al", "Cargado en el portal" y "Próxima actualización prevista"), la información técnica y la licencia.
- **Calendario** (`calendario.html`): vista anual con los vencidos, una fila por cada uno de los 12 meses desde el actual y "Más adelante". Filtra por área y por tema (principal o secundario), y **Exportar a mi calendario (iCal)** baja un `.ics` con lo que dejan los filtros.
- **Contacto** (`contacto.html`): el formulario de consultas y los datos de la Dirección.
- **Al compartir un link** de estas páginas (WhatsApp, Telegram, Facebook, X, LinkedIn, Slack) se ve una vista previa con la imagen `img/compartir.png`. `robots.txt` deja pasar solo a esos robots y sigue cerrado para los buscadores.
- **Detalle de diseño:** `docs/superpowers/specs/2026-10-18-rediseno-publico-design.md`.

## Seguimiento del dataset

**Herramientas → Seguimiento** (`seguimiento.html`) junta, por dataset, todo lo que pasó con él: cuándo se actualizó en el RPAD, cuándo y cómo se avisó que había que pedir los datos, y quién propuso y quién aprobó cada cambio. Es el registro de todos los movimientos y la prueba de cada vez que el RPAD avisó. Lo ven todos los roles con sesión, el lector incluido; no es público. Muestra lo que registró el sistema y, además, las notas DGMIT, lo único que se carga a mano (ver [Notas DGMIT](#notas-dgmit)).

- **Sin elegir** (sin `?id`): la lista de todos los datasets con buscador (título o área) y estados como botones con su cantidad: Vencidos (el inicial), Próximos a vencer, Actualizados, Eventuales, Sin fecha y Dados de baja (estos dos, solo si hay) y Todos (solo los activos). Para cada uno: cuándo vence o venció, cuántos días lleva vencido, cuántos avisos a DGMIT hubo en el ciclo ("11 emails y 1 nota"), el último de ellos ("—" si en el ciclo no hubo ninguno) y la última nota DGMIT al área del ciclo.
- **Un dataset** (`seguimiento.html?id=N`):
  - la ficha, con **Descargar PDF** y **Ver en el portal**;
  - los **avisos del ciclo abierto**, con el circuito dibujado: en gestión externa, el RPAD avisa a DGMIT y a la Dirección Administrativa, ellas mandan la nota formal al área por fuera del RPAD (queda en el Seguimiento cuando alguien la carga como nota DGMIT; si no, el circuito dice "Pendiente de carga" o "Todavía no hizo falta") y a los 40 días el RPAD le anticipa al área por email que va a recibirla (si el dataset tiene "Requiere nota DGMIT" en "No", no hay nota formal ni email de anticipo: el circuito dice "No hace falta nota formal" y "Sin nota formal"); en gestión interna, el RPAD avisa a DGMIT y a la Dirección de Investigación Territorial, que hacen el relevamiento por fuera del RPAD (no queda registrado), y no hay email al área;
  - **los últimos 12 meses**: una cinta con los ciclos, lo que estuvo vencido, los vencimientos y las marcas de cada movimiento;
  - los **movimientos** (altas, actualizaciones, cambios en la ficha, propuestas, Notas Digitales, emails, notas DGMIT y bajas), con filtros por tipo, filas que se despliegan para ver el detalle y los hitos de vencimiento entre ellas.
- **Ciclos:** un ciclo es el tiempo en que rige un vencimiento. Una actualización que mueve la próxima y "Cargado en el portal" lo cierra; reprogramar la próxima antes de que venza lo mueve dentro del mismo ciclo y hacerlo después de vencido lo cierra como reprogramado. Las actualizaciones de antes de la doble verificación (diciembre de 2025) también lo cierran, en su fecha. Cada aviso se asigna al ciclo del vencimiento que informa (las notas) o al que regía cuando se envió (los emails), y "Avisos del ciclo abierto" dice desde cuándo se cuentan ("Desde la actualización del 16/12/2025 · Vencimiento del 30/11/2026").
- **Lenguaje neutro:** el atraso muchas veces depende de que no se mandó la nota formal, no del área. Por eso el Seguimiento dice "Vencido hace N días" o "Estuvo vencido N días" (y la insignia, "Vencido"), nunca "sin entregar" ni "atrasado". El resto del sitio conserva "Atrasado" y "Sin respuesta del área".
- **PDF de una hoja** (A4, con el estilo del anexo de las Notas Digitales): ficha con QR al portal (la de un externo, con "Requiere nota DGMIT"), avisos del ciclo abierto, la cinta y los últimos 8 movimientos. Se descarga como `Seguimiento - <título> - <AAAA-MM-DD>.pdf`. Esta misma hoja, una por dataset, es el anexo de cada reiteración de las Notas Digitales.
- **Desde cuándo hay registro:** los envíos quedan registrados desde el 06/12/2025 y los cambios desde el 26/01/2026; antes de esas fechas no hay registro y no se reconstruye. Una aclaración al pie lo dice.
- **Gestión de Datasets** suma, en cada fila, el ícono "Ver seguimiento" que abre el de ese dataset.
- **Dónde está la regla:** `services/seguimientoReglas.js` (puro) y `services/seguimientoCinta.js`; la pantalla y el PDF dibujan lo que calcula el servidor.
- **Detalle de diseño:** `docs/superpowers/specs/2026-10-20-seguimiento-dataset-design.md`.

## Requiere nota DGMIT y anexo de la reiteración

Dos cambios de las Notas Digitales que van juntos.

**Requiere nota DGMIT.** Algunos datasets de gestión externa no se le piden a ningún área: los datos se sacan de una fuente pública (el TMDA, de la web de Vialidad Nacional; la cantidad de empleados municipales, del Boletín Oficial). Para esos la DGMIT no tiene que mandar una nota formal. Cada dataset externo tiene ahora el dato **"Requiere nota DGMIT"** (Sí o No):

- **Dónde se carga:** en el formulario del dataset (`admin.html`, junto a "Tipo de gestión"; solo con gestión externa y obligatorio) y, con doble verificación, como cualquier otro cambio. La lista de Gestión de Datasets suma el filtro "Requiere nota" (Todos, Sí y No). En gestión interna no existe el dato.
- **Las notas siguen informando todo como hoy** y solo agregan el dato: el aviso externo suma la columna "Requiere nota DGMIT" (5 columnas) y la reiteración externa también (7 columnas, con la situación de hoy debajo de la fecha de vencimiento). Un dataset con "No" no desaparece de ninguna nota. Las notas internas no cambian.
- **Email de los 40 días al área:** no sale para los datasets con "No", porque anticipa una nota formal que no les llega.
- **Seguimiento:** la ficha suma el dato y el circuito de un dataset con "No" dice "No hace falta nota formal" y "Sin nota formal: los datos se obtienen de la fuente".
- **Carga inicial:** `database/updates/migracion-requiere-nota-datos.sql` (45 datasets externos: 35 con Sí y 10 con No). Ver [Migración: Requiere nota DGMIT](#migración-requiere-nota-dgmit).

**Anexo de la reiteración.** Cada reiteración (interna o externa) viaja ahora con un segundo PDF, el **anexo**: una hoja A4 por dataset de la nota, en el orden de la tabla, que es la misma hoja que se descarga desde Herramientas → Seguimiento, con la propia reiteración incluida (cuántas veces avisó el RPAD, desde cuándo está vencido, qué se pide). Así la nota prueba por sí sola que ya se avisó. Se genera junto con la nota y queda guardado en el libro: no se regenera nunca. Si el anexo no se puede generar, la reiteración no sale y se reintenta en la próxima corrida de ese mes. Las notas ya generadas no cambian: las reiteraciones anteriores siguen sin anexo.

- **Detalle de diseño:** `docs/superpowers/specs/2026-10-20-requiere-nota-y-anexo-reiteracion-design.md`.

## Notas DGMIT

En gestión externa, el RPAD avisa a la DGMIT y a la Dirección Administrativa, y ellas le mandan una **nota formal** al área por fuera del RPAD. Ese paso no quedaba registrado: no se podía saber si un dataset estaba vencido porque el área no respondió o porque la nota todavía no había salido. Ahora quien tiene los datos de la nota la carga en el RPAD y queda en el Seguimiento de cada dataset que pide. La DGMIT manda sus notas como siempre, por sus vías (desde el [Generador de Notas](#generador-de-notas) también las puede armar en el RPAD, que no las guarda): acá solo se registran.

- **Quién carga:** el rol nuevo **Colaborador** (ve lo mismo que un lector y, además, carga notas DGMIT; pensado para el personal de la DGMIT) y administración (superadmin, admin y editor). Cada uno corrige o anula las que cargó; administración, cualquiera. Ninguna cuenta es Colaborador al desplegar: se asigna desde Configuración → Usuarios.
- **Cómo:** Herramientas → Seguimiento → **Cargar nota DGMIT**: número de la nota, fecha en que el área la recibió (desde el 01/01/2025 hasta hoy), tipo (solicitud o reiteración) y los datasets que pide (solo los externos activos que requieren nota DGMIT). Se guarda directo, sin doble verificación, y queda registrado quién la cargó y cuándo. Un número no se repite entre las notas sin anular: si la DGMIT y la Dirección cargan la misma nota, no queda dos veces.
- **Corregir y anular:** con motivo. Una nota nunca se borra: la anulada queda tachada en los movimientos, con el motivo, y deja de contar en todo lo demás. Cada corrección guarda los datos de antes.
- **Dónde se ve:** en el circuito ("Nota DGMIT N° 156/26 / Solicitud recibida por el área el 22/10/2026, hace 2 días", en violeta; sin nota, "Pendiente de carga" si ya hacía falta, "Todavía no hizo falta" si no, o "Ya no se pide" en un dado de baja), en los movimientos (filtro "Notas DGMIT"), en la cinta, en la columna "Última nota DGMIT al área" de la lista, en el PDF del Seguimiento y en el anexo de cada reiteración.
- **En el anexo de la reiteración**, que le llega a la DGMIT, sin nota el circuito dice solo "La manda la DGMIT al área" (nunca "Pendiente de carga").
- **No cambia:** una nota DGMIT no es un aviso del RPAD (no cuenta en los avisos del ciclo, el estado ni los ciclos), no sale ningún email y las Notas Digitales no cambian. Gestión interna sigue igual.
- **Las notas anteriores** se cargan a mano desde el Seguimiento: las tablas arrancan vacías y no hay SQL de importación.
- **Dónde está la regla:** `services/notasDgmitReglas.js` (validación, pura), `controllers/notasDgmitController.js` (la API) y `services/seguimientoReglas.js` (cómo se ve en el Seguimiento). Ver [Migración: Notas DGMIT](#migración-notas-dgmit).
- **Detalle de diseño:** `docs/superpowers/specs/2026-10-24-notas-dgmit-design.md`.

## Firma digital de las Notas Digitales

La firma digital remota no se puede integrar: el Firmador firma aparte. Por eso, con el interruptor de Correos → Estado prendido (arranca apagado), cada nota se baja, se firma y se vuelve a subir antes de salir.

1. A las **8:05** el RPAD genera las notas. No se envían: le llegan por mail a quien firma (el firmante titular o, durante su licencia, la persona autorizada), adjuntas.
2. Quien firma las firma y, en **Correos → Libro**, sube cada una **en su fila**, con el nombre que venga (`document.pdf`). El RPAD comprueba que sea esa nota, que no se haya guardado otra versión antes de firmarla y que la firma corresponda a sus bytes, y la muestra en un modal para leerla y confirmar. Si es otra nota, lo dice y no guarda nada.
3. **«Enviar las N firmadas»** las envía con su nombre de siempre (`Nota-Digital-8-26.pdf`). El Libro las guarda firmadas.
4. A las **14:00** sale lo que quede: firmada si se subió y se confirmó; si no, con la imagen de la firma, como antes. Una nota nunca se queda sin salir porque nadie la firmó. Si esa corrida no corre, Correos → Estado lo avisa en rojo y la nota sale en la corrida de la mañana siguiente.

El RPAD comprueba que el PDF sea esa nota y que la firma corresponda a sus bytes; la cadena de confianza es del validador oficial. Con el interruptor apagado, todo sale como siempre, a las 8:05. Detalle de diseño: `docs/superpowers/specs/2026-11-03-notas-firma-digital-design.md`.

## Métricas y Reportes

**Herramientas → Métricas y Reportes** (`reportes.html`, antes "Reportes") tiene dos pestañas: **Métricas** (la inicial) y **Reportes**. La ven todos los roles con sesión, el lector incluido; no es pública. Sirve para un informe a superiores, para mejorar el trabajo de Datos Públicos, para tener respaldo con datos cuando un dataset figura vencido y para conversar con la DGMIT y ajustar el proceso juntos.

- **El circuito:** cada ciclo de un dataset es una cadena de pasos, cada uno a cargo de alguien. En gestión externa, el RPAD avisa, la DGMIT y la Dirección Administrativa mandan la nota formal al área, el área entrega los datos y Datos Públicos los prepara y los carga; en gestión interna, la DGMIT y la Dirección de Investigación Territorial hacen el relevamiento y Datos Públicos lo carga. Métricas muestra cuánto tarda cada paso (aviso anticipado, redacción y entrega de nota, respuesta del área o producción del relevamiento, y preparación y carga), con la cantidad de casos y los que siguen en curso al lado. Sin notas DGMIT cargadas, el tramo de la DGMIT dice "pendiente de carga": nunca que la nota no salió.
- **Selectores:** el año (el en curso y los anteriores, desde 2026), "Mediana | Promedio" y "Días hábiles | Días corridos" (los días hábiles son de lunes a viernes, sin feriados ni días no laborables: los 9 fijos y los de la pestaña Feriados de Configuración, los mismos con que salen las Notas Digitales). Todo viaja en la dirección de la página, así un link guarda lo elegido.
- **Destildar:** en la lista de casos, la casilla "Contar" saca un dataset raro (por ejemplo, uno que nunca termina) de todas las cuentas, con una franja que lo avisa ("Calculado sin 1 dataset: …") y el link "Volver a todos". No se guarda: es solo una vista.
- **Secciones:** el circuito de cada gestión con el recorrido típico (cuánto lleva un pedido y cómo se reparte entre quienes actúan) y la lista de casos; los resultados del año (actualizados a tiempo, cobertura del aviso y reiteraciones; la cobertura cuenta los vencimientos cuyo aviso ya tenía que haber salido —el día de la regla o, si no es hábil, el hábil siguiente— mientras el dataset seguía con esa fecha en el RPAD: uno que se actualizó o se dio de baja antes no figura como "sin el aviso de la regla"); el contexto (el índice de actualización mes a mes, el mismo de la portada, y la antigüedad de los vencidos); el trabajo del RPAD (avisos, actualizaciones, cambios auditados, datasets nuevos, pedidos resueltos con una fuente pública, las métricas manuales y el CSV que estaban en Gestión); áreas y temas (el ranking de áreas que estaba en Gestión y los datasets por tema y por frecuencia); y **Para completar**: las notas DGMIT pendientes de carga (con "Cargar nota DGMIT", que abre el formulario del Seguimiento, para quien puede cargarlas) y las actualizaciones sin "Recibido el" o sin el origen de los datos.
- **La foto del 31/12:** el 10/01 de cada año, la corrida de las 8:15 guarda las métricas del año anterior "al 31/12" (también las cifras del Ciclo de vida del dato, y los feriados con los que se contaron los días hábiles) y ya no cambian nunca: los años anteriores se ven desde su foto, sin volver a leer la pestaña Feriados. Lo que se registre después del 10/01 con fecha del año anterior ya no entra en ella. Si ese día la pestaña Feriados no se puede leer, la foto no se saca (con solo los 9 fijos quedaría así para siempre): Correos → Estado lo dice en la última corrida y la del día siguiente la vuelve a intentar.
- **Reportes:** ocho PDF con el diseño del anexo de las Notas Digitales (A4; Métricas del año y el Informe anual, apaisados). **Para presentar:** Métricas del año, Ciclo de vida del dato (cuánto tarda cada etapa del circuito, del aviso del RPAD a la carga en el portal, en dos hojas: la gestión externa y la interna; para cada etapa, la mediana y el promedio en días hábiles y corridos, el caso más largo y el más corto con su dataset, los que siguen en curso y la comparación con el año anterior, siempre con todos los ciclos del año, como el Informe anual), Informe anual (desde que hay foto: lo mismo que Métricas del año, de la foto, la comparación con el año anterior y los logros: los hitos de Herramientas → Proyectos) y Estado general de los datasets. **Para trabajar:** Por área (una portada y una hoja del Seguimiento por cada dataset activo del área), Avisos del RPAD (la constancia de los avisos de un período; reemplaza al Historial de notificaciones), Agenda de pedidos (qué vence en los próximos 3, 6 o 12 meses, con el día aproximado del aviso) y Datos para completar (del año que se elige: entre el 01/01 y el 10/01, o mientras la foto se reintenta, propone el año que se cierra, para completarlo antes de su foto). Se sacó el reporte de Cumplimiento (su ranking de áreas está en Métricas).
- **Gestión**, que quedó solo con los proyectos, pasó a ser Herramientas → Proyectos (ver [Proyectos](#proyectos)); un link viejo a las métricas de Gestión avisa que ahora están acá.
- **"Recibido el"** es obligatorio en "Registrar actualización" y, en gestión externa, también el origen de los datos (ver [Fechas de los datasets](#fechas-de-los-datasets)). Los de las actualizaciones anteriores se cargaron una vez desde un Excel (ver [Migración: Métricas y Reportes](#migración-métricas-y-reportes)).
- **Dónde está la regla:** `services/metricasReglas.js` (puro), `services/metricasCinta.js`, `services/metricasFoto.js` y `services/reportes*.js`; la página y los PDF dibujan lo que calcula el servidor.
- **Detalle de diseño:** `docs/superpowers/specs/2026-10-24-metricas-y-reportes-design.md`.

## Generador de Notas

**Herramientas → Notas** (`notas.html`) es la herramienta con la que la DGMIT arma la nota formal que le pide los datos a un área: la **interna**, a la Subsecretaría de Modernización y Transparencia para que gestione ante un área del municipio, o la **externa**, directo al organismo de fuera del municipio, como solicitud o como reiteración. La usan administración y el colaborador; el lector no la ve. Es solo un generador: no guarda el número, ni la nota, ni quién la generó (la nota DGMIT se sigue cargando aparte, en el Seguimiento, cuando el área la recibe).

- **Tres pasos:** 1. **Área**: primero las que tienen datasets vencidos o próximos a vencer (60 días), con el filtro "Todas" y un buscador por área o por dataset; solo aparecen las áreas con datasets externos activos que requieren nota DGMIT. 2. **Datasets y nota**: el tipo de nota (viene elegido por el ámbito del área), solicitud o reiteración, la fecha (hoy, editable) y el número (opcional: sin número sale "Nota N° ____/26", para completarlo a mano), y los datasets del área, con los vencidos y los próximos ya tildados (los que están al día a la fecha de la nota se ven, pero no se eligen). Al lado, la vista previa de la nota, que cambia con cada cambio. 3. **Revisar y descargar**: la nota en grande y **Descargar Word**.
- **Datos solicitados:** cada dataset sale con su frecuencia, los datos que se piden (los calcula el RPAD con la fecha de la nota, igual que en las Notas Digitales: la nota de la DGMIT y la Nota Digital nunca piden cosas distintas) y su "Qué se solicita".
- **Reiteración:** la "Nota anterior" viene completada con las notas DGMIT cargadas en el Seguimiento (la primera del ciclo de cada dataset elegido) y se puede editar. La nota dice que "no se ha recibido la información solicitada mediante Nota N° …", sin reprochar nada al área.
- **El Word** sale en la hoja membretada: oficio (21,6 × 35,6 cm, Legal), con el membrete de Correos en el encabezado, el isotipo de la Municipalidad como marca de agua, el pie y "Página X de Y". **Sin firma**: se imprime y se firma a mano, y se puede retocar antes de imprimir.
- **Correos → Libro de Notas Digitales:** cada nota suma el botón **Word**: la misma nota, tal como se envió, en la hoja membretada, sin la primera línea del email y sin la firma (queda el espacio para firmar a mano; con dos firmas, los dos espacios y la leyenda). Vale para todas las notas del libro, también las anteriores y las de prueba; el PDF y el anexo no cambian. Si el sistema no reconoce una nota, lo avisa con un mensaje en lugar de bajar un Word roto.
- **Áreas → Ámbito:** cada área es **Municipal** o **Fuera del municipio** (en Configuración → Áreas, el formulario lo elige entre las dos opciones y la tabla lo muestra en la columna Ámbito). Decide qué nota le corresponde: municipal, la interna; fuera del municipio, la externa. La migración marca 13 áreas como fuera del municipio (por ejemplo, el INDEC, la Cooperativa y el Tribunal Electoral). Los nombres y las dependencias de las áreas no cambian: salen en la nota tal como están cargados, y si alguno está mal se corrige a mano en Configuración → Áreas.
- **Se van** la nota escalonada, el sello con las iniciales fijas, el período escrito a mano y el buscador de área por dataset (lo reemplaza el buscador del paso 1).
- **Dónde está la regla:** `services/notasGeneradorReglas.js` (la validación, pura), `services/notasGeneradorContenido.js` (el texto de la nota, puro: de él salen la vista previa y el Word), `services/notasWord.js` (el Word) y `services/notasDigitalesWord.js` (el Word de una Nota Digital). Ver [Migración: Generador de Notas](#migración-generador-de-notas).
- **Detalle de diseño:** `docs/superpowers/specs/2026-10-24-generador-de-notas-design.md`.

## Proyectos

**Herramientas → Proyectos** (`proyectos.html`, antes Gestión) reúne los proyectos de la Dirección de Datos Públicos y Comunicación, con sus hitos y documentos, y los logros del área (los hitos que no son de un proyecto). Los hitos de cada año salen en el Informe anual. La ven todos los roles con sesión: el lector y el colaborador ven todo y bajan y previsualizan los documentos y los archivos; solo administración carga, edita y borra. El link viejo `gestion.html` lleva acá (y `gestion.html#metricas` avisa que las métricas están en Métricas y Reportes).

- **Tres pestañas:** **Proyectos**, **Línea de tiempo** (los hitos por año, con los filtros Todos, De los proyectos y Logros del área) y **Logros del área**.
- **Los carriles** (pestaña Proyectos): un renglón por proyecto, con su cuadrado de color e ícono, su estado y su categoría a la izquierda (40 %) y, a la derecha (60 %), sus hitos como puntos sobre 3 años: llenos los cumplidos, huecos los previstos, y juntos con la cantidad los que se pisan. Las flechas corren los años de a uno y los hitos que quedan afuera se cuentan en el borde ("3 antes", "1 después"). Filtros: buscador, estado y categoría, con su cantidad. **Resaltar un año** pinta su columna y dice cuántos hitos salen en su Informe anual ("En 2025: 7 hitos de 4 proyectos y 1 logro del área. Son los que salen en el Informe anual de 2025."). Todo queda en la dirección de la página, así un link guarda lo elegido y volver de un proyecto deja la lista como estaba.
- **Un proyecto** (`proyectos.html?id=N`): la ficha (con el enlace, "Abrir en GitHub", "Abrir el borrador" o "Abrir el enlace"), la **cinta del recorrido** (los hitos y la fecha de elevación sobre sus años, con hoy marcado), los hitos como filas que se despliegan (la descripción, la evidencia y los archivos) y los documentos (con "Ver" para imágenes y PDF, y "Descargar").
- **Cargar:** los formularios del proyecto (con una paleta de 10 colores que se leen bien con el ícono blanco: un proyecto con un color que no está en la paleta lo conserva como "Color actual" hasta que alguien elija otro) y del hito o el logro (con hasta 3 archivos, que se pueden soltar). Se puede usar con el teclado, el botón queda deshabilitado mientras guarda y, si el hito se guarda pero los archivos no se suben, lo dice y deja reintentar: nunca dice "guardado" si algo falló. Eliminar pide confirmación y dice qué se borra con lo eliminado.
- **Arreglos:** el lector veía "Ver" y "Descargar" pero el servidor se lo negaba (ahora baja los archivos); la × para quitar un archivo antes de subirlo no andaba; una subida que fallaba quedaba como guardada; borrar un hito dejaba sus archivos en el disco; un nombre con tildes ("presentación final.pdf") se guardaba mal; una subida rechazada podía dejar archivos sueltos en el disco; los modales no se podían usar con el teclado; y el servidor no tenía validaciones, transacciones ni tests.
- **Límites:** 3 archivos por hito y 10 documentos por proyecto, de hasta 10 MB cada uno (PDF, Word, Excel, CSV, ODT, ODS, imágenes, ZIP, RAR o 7Z). Los archivos siguen en `uploads/proyectos/<id>/` y `uploads/hitos/<id>/`.
- **Dónde está la regla:** `services/proyectosReglas.js` (la validación, pura), `controllers/proyectosController.js` (la API, que conserva sus direcciones `/api/gestion/…`) y `config/upload.js` (las subidas).
- **Detalle de diseño:** `docs/superpowers/specs/2026-10-25-proyectos-design.md`.

## Mi espacio

**Mi cuenta → Mi espacio** (`mi-espacio.html`) es el panel personal de cada usuario, para cualquier rol con sesión: ahí carga sus licencias y sus horas extras, ve lo que le queda y lo que vence pronto y lleva su agenda. Lo que carga lo ve solo esa persona (ni administración ni el superadmin), salvo los eventos que comparte y, si quiere, que no está. No es un sistema de Recursos Humanos: no hay aprobaciones ni certificados, es un registro para llevar la cuenta.

- **La modalidad** sale del vínculo que carga administración en Configuración → Usuarios: planta permanente, planta transitoria y planta política tienen las mismas licencias, y contrato, las suyas. Sin vínculo cargado, Mi espacio lo dice y no deja cargar licencias ni horas extras (la agenda funciona igual).
- **Todo se cuenta en días hábiles,** de lunes a viernes, sin los 9 feriados fijos ni los de la pestaña Feriados de Configuración. No se guardan: un feriado nuevo corrige lo ya cargado (salvo en unas vacaciones: ver "Los días que restituye un asueto", abajo).
- **Las licencias:** vacaciones (los días de cada año, de 10 a 30, se habilitan en dos mitades, el 1/7 y el 1/1 siguiente, vencen el 31/12 de dos años después y se descuenta siempre la más vieja), franquicias (solo planta: 42 horas por año, o las que cada persona escriba para ese año si Recursos Humanos le asignó otra cantidad; por hora entera), estudios (15 o 10 días por año, de 1 a 3 por examen), atención médica y del grupo familiar (25 días por año cada una), médica extraordinaria (sin tope), francos compensatorios (planta) y horas a favor (contrato). Dos licencias no comparten un día.
- **Las horas extras.** En planta, como siempre, con el día y el horario, de a media hora, y solo las del 100%: cada 7 horas de un mes dan un franco que se usa dos meses después, en ese mes. En contrato, en la **planilla del mes** ("Cargar horas extras"): una fila por día, con la salida y, si se quiere, la entrada, y un solo "Guardar" para todos los días cambiados (también de varios meses).
  - **Un día hábil** cuenta solo la salida, desde las 15:00 (la jornada es de 8:00 a 15:00), de a media hora, y una media hora vale desde su minuto 16: salir a las 15:16 suma media hora; a las 15:46, una hora. La entrada no cuenta.
  - **Un feriado, un sábado o un domingo** cuenta de la entrada (obligatoria) a la salida, de a media hora, con 10 minutos de tolerancia: 80 minutos son una hora y media. Los feriados aparecen marcados con su nombre, un sábado o un domingo se suma con "¿Trabajaste un sábado o un domingo?" y un día de licencia de día entero no deja cargar.
  - Arriba, lo que suma el mes, en días de franco (7 horas) y horas: "En noviembre vas a tener 2 días de franco y 4 horas a favor". La tabla de la pestaña lo dice igual.
  - Cada hora sigue siendo una hora a favor del mes siguiente, que se usa desde "Cargar licencia" (7 horas son el día entero).
  - **"Sumar a {mes anterior}"** (desde [Sumar las horas de un día al mes anterior](#mi-espacio-sumar-las-horas-de-un-día-al-mes-anterior-2026-10)): cada día con salida tiene un tilde ("Sumar a enero" en la planilla de febrero). Tildado, las horas de ese día, enteras, cuentan como horas extras del mes anterior, por ejemplo para llegar a las 7 horas del día entero cuando así se autorizó (Mi espacio no controla la autorización). La planilla de los dos meses, la tabla y el día por día de la pestaña y la nota en Word de las horas a favor dicen de dónde salen esas horas.
- **Lo que no se usó a tiempo** (desde [las horas acumuladas de contrato](#mi-espacio-las-horas-acumuladas-de-contrato-2026-11)): en planta, un franco queda como "no utilizado previamente" (por año: vuelve a cero el 1/1) y se usa con un "uso autorizado". En contrato, las horas a favor que no se usaron en su mes pasan a las **"Horas acumuladas"**, que no vencen ni vuelven a cero el 1/1 (la pestaña Horas extras dice cuántas hay y de qué meses quedan), y se usan desde "Cargar licencia" → "Horas a favor", solas o junto con las del mes: con acumuladas, el formulario pide dos números ("De noviembre" y "Acumuladas", hasta 7 horas en total, el día entero) y lo dice la nota en Word. Se usan con la autorización del Director General (Mi espacio no la controla: la nota es el pedido).
- **Para arrancar,** la primera vez se abre solo "Mis vacaciones y saldos": los días de vacaciones y los estudios del año, y lo que quedaba de cada licencia y lo ya usado en el año. Lo cargado con fechas anteriores a ese día queda como historia y no descuenta (ya está en el saldo).
- **Cuatro pestañas:** **Resumen** ("Vence pronto", "Lo que te queda" con un tanque por saldo, y "Hoy y mañana", con los eventos de hoy y de mañana), **Licencias** (la lista del año, con filtros por tipo y el saldo inicial), **Horas extras** (la tabla por mes y el día por día) y **Agenda** (ver abajo). **Una licencia de otro año se encuentra:** al guardarla, la lista de Licencias pasa a su año (y, si no es el año en curso, el segundo paso lo dice: "Está en la lista de 2027."); la lista de un año avisa las de otros años que todavía no terminaron ("También tenés 1 licencia cargada en 2027.", con "Ver 2027"), y en el Resumen, "10 ya están cargados para enero de 2027." y cada aviso para revisar ("Ver en Licencias de 2027") llevan a la lista de ese año.
- **Pasan solas a Configuración → Licencias** las ausencias de día entero de quien puede tener licencia (superadmin, admin y editor): solo las fechas, nunca el tipo, y el formulario avisa antes qué efecto tiene (mientras dura, esa persona no cuenta como disponible para auditar). Si es el firmante de las Notas Digitales, solo sus vacaciones (y sus días restituidos) dejan a alguien a cargo de presentar las notas. Si es la persona autorizada del firmante y su licencia se pisa con la de él, el formulario le avisa, sin frenarla: "Sos la persona autorizada del firmante del 01/12/2026 al 18/12/2026: los días que no estés, no se presentan Notas Digitales." En Configuración llevan la insignia **Cargada desde Mi espacio**, y anular una ahí la borra también de Mi espacio (salvo que en Mi espacio haya empezado antes de hoy: queda, con un aviso para revisarla). Si en Configuración una queda con otras fechas, Mi espacio conserva las suyas, pero la fila y el Resumen avisan, sin frenar nada, para que la persona la revise ("Revisá tu licencia del 04/01 al 15/01/2027: en Configuración quedó del 04/01 al 08/01."); el aviso se va cuando las dos vuelven a tener las mismas fechas. Al lector y al colaborador no les cambia nada del sistema.
- **"Hoy no están":** los de administración que eligen "Mostrar a mis compañeros" se ven en el Resumen de los demás de administración como "(nombre) no está" y cuándo vuelven, sin decir de qué es la ausencia ("Hoy no están" y "Mañana no están").
- **El aviso de vencimiento:** un email, una sola vez por cosa, cuando un franco o unas horas a favor del mes están por vencer (desde 5 días hábiles antes del último día hábil del mes) o quedan días de la licencia que vence el 31/12 (desde el primer día hábil de diciembre). Sale en la corrida de las 8:15, solo en días hábiles y nunca a quien está de licencia ese día.
- **Los días que restituye un asueto** (desde [Los días que restituye un asueto](#mi-espacio-los-días-que-restituye-un-asueto-2026-11)): si administración carga en la pestaña Feriados un asueto (o un no laborable, o un feriado nuevo) que cae dentro de unas vacaciones ya cargadas en Mi espacio, ese día no vuelve solo a la licencia: queda **por restituir**, con un plazo (el último día hábil del cuarto mes después del primer asueto: del 24/12/2026, el viernes 30/04/2027) y una nota al Director General en Word. Las vacaciones siguen con los días que se pidieron. Si la licencia de esos días vence antes del plazo, se toman todos juntos, después de las vacaciones y empezando a más tardar el plazo, con "Cargar los días restituidos" (una licencia aparte, "Días restituidos", que pasa a Configuración como unas vacaciones; Mi espacio pone el "Hasta"); si no, se pide que vuelvan a la licencia con "Pedir la restitución", y vuelven enseguida. Sin nada a tiempo, se pierden. Lo avisan el Resumen (entre la banda y "El resto"), la fila de las vacaciones, "Vence pronto" (los últimos 30 días) y dos emails (al aparecer y 5 días hábiles antes del plazo; a quien está de licencia, a la vuelta). Hasta el plazo, borrar la carga o el pedido los deja otra vez por restituir; si algo cambia después de pedirlos, el Resumen dice qué revisar, sin frenar nada. Solo las vacaciones, y solo si el asueto se cargó después de ellas.
- **La agenda** (pestaña Agenda): el mes, de lunes a viernes de entrada (con "Sábado y domingo" se ve la semana entera, y cada navegador lo recuerda), y al costado los próximos 30 días (en el teléfono, debajo del mes, lo del día elegido, de entrada hoy y otro tocándolo, y "Próximos" después). Junto con los eventos aparecen las licencias y los francos propios de Mi espacio (con el tipo, porque son de cada uno), los feriados y, para administración, los compañeros que no están (sin decir de qué). Cada color dice qué es: lo propio, lo laboral, los personales de otros (en rosado, con un ojo; en el teléfono, un anillo), las licencias, los feriados y los compañeros.
  - **Tres tipos de evento** (desde [el evento Personal (Público)](#mi-espacio-el-evento-personal-público-2026-10)): **Personal (Privado)**, que ve solo quien lo crea; **Personal (Público)**, que ven las personas que elija quien lo carga, de cualquier rol, o **"Todos"** (todos los usuarios activos), solo como "Carla: Turno médico": el nombre corto de quien lo cargó y un texto corto, de la lista (Trámite personal, Turno médico, Asunto familiar, Fuera de la oficina y Capacitación o curso) o escrito en "Otro" (hasta 60 caracteres), sin el título ni el detalle y sin que les llegue ningún email; y **Laboral**, compartido con las personas de la administración que se elijan o con **"Toda la administración"** (una marca: quien se suma después a la administración también lo ve). Un Privado o un Público lo crea cualquier rol; un Laboral, solo administración (superadmin, admin y editor), que es también la única que aparece en la lista para invitar a uno y ve los de "Toda la administración". Si se desactiva a quien cargó un Público, los demás dejan de verlo.
  - **Solo quien creó un evento lo cambia o lo borra.** Cada invitada puede apagar su propio recordatorio ("Mi recordatorio") sin cambiar el evento.
  - **Un recordatorio por email** que elige cada evento: "1 hora antes", "2 horas antes" (de entrada), "El día hábil anterior" (a la misma hora) o "Sin aviso". Nunca sale en un día que no es hábil: si la hora cae en un sábado, un domingo o un feriado (también los de la pestaña Feriados), sale el día hábil anterior a esa misma hora. El formulario dice cuándo sale. Lo manda una Tarea Cron cada media hora (ver [Configurar Cron Job](#configurar-cron-job-notificaciones-automáticas)), una sola vez por persona; si después el evento cambia de hora, el recordatorio vuelve a salir, para la hora nueva.
  - **Los emails** de un Laboral van a quien lo creó y a cada invitado (de un evento personal, Privado o Público, sale solo el recordatorio, y solo a quien lo creó): la invitación al sumar a alguien, el aviso de cambio si cambia la fecha, la hora o el título, la cancelación al borrarlo y el recordatorio. A quien se saca de un evento no le llega nada. **Llegan aunque la persona esté de licencia** (van al mail laboral), y la invitación, el cambio y la cancelación salen en el momento, también en un día que no es hábil.
  - **La "Agenda de pedidos"** de Métricas y Reportes es otra cosa (el PDF de los vencimientos de los datasets de los próximos meses) y no cambió. En el código, esta agenda se llama `evento` o `mi_espacio_`, nunca "agenda" a secas, para que no se confundan.
- **Detalle de diseño:** `docs/superpowers/specs/2026-10-26-mi-espacio-licencias-y-horas-design.md`, la agenda, `docs/superpowers/specs/2026-10-26-mi-espacio-agenda-design.md` (las maquetas, en `docs/superpowers/specs/2026-10-26-mi-espacio-mockups/`), la planilla de contrato, `docs/superpowers/specs/2026-10-27-mi-espacio-horas-design.md` (la maqueta, en `docs/superpowers/specs/2026-10-27-mi-espacio-horas-mockups/`), la licencia anulada en Configuración y las licencias de otro año, `docs/superpowers/specs/2026-10-28-mi-espacio-licencia-anulada-design.md`, el evento Personal (Público), `docs/superpowers/specs/2026-10-29-mi-espacio-evento-publico-design.md` (la maqueta, en `docs/superpowers/specs/2026-10-29-mi-espacio-evento-publico-mockups/`), sumar las horas de un día al mes anterior, `docs/superpowers/specs/2026-10-30-mi-espacio-horas-mes-anterior-design.md` (la maqueta, en `docs/superpowers/specs/2026-10-30-mi-espacio-horas-mes-anterior-mockups/`), los días que restituye un asueto, `docs/superpowers/specs/2026-10-31-mi-espacio-dias-restituidos-design.md` (la maqueta, en `docs/superpowers/specs/2026-10-31-mi-espacio-dias-restituidos-mockups/`), y las horas acumuladas de contrato, `docs/superpowers/specs/2026-11-03-mi-espacio-horas-acumuladas-design.md` (la maqueta, en `docs/superpowers/specs/2026-11-03-mi-espacio-horas-acumuladas-mockups/`).

## Estructura del proyecto

```
rpad/
├── app.js                         # Entry point - Express server
├── package.json
├── htaccess-frontend.txt          # Referencia de configuración Apache
├── .env                           # Variables de entorno (no incluido en repo)
├── .env.example                   # Template de variables
├── config/
│   ├── database.js                # Pool de conexiones MySQL
│   └── upload.js                  # Subidas de Proyectos: multer armado en cada pedido, con sus límites, sin archivos huérfanos ni rutas fuera de uploads/
├── controllers/
│   ├── authController.js          # Login, verificación, cambio password
│   ├── catalogController.js       # Temas, frecuencias, formatos
│   ├── datasetController.js       # CRUD datasets, estadísticas
│   ├── areasController.js         # CRUD áreas responsables (los datos de contacto, solo para administración)
│   ├── andinoController.js        # Integración con portal de datos
│   ├── cambiosPendientesController.js  # Sistema de doble verificación
│   ├── contactoController.js      # Formulario de contacto público
│   ├── notificacionesController.js  # Crons: aviso a áreas y Notas Digitales (8:05), cambios pendientes y notas que esperaban la firma digital (14:00) y recordatorios de la agenda (cada media hora)
│   ├── notasDigitalesController.js  # API de Notas Digitales (libro, prueba, configuración)
│   ├── notasController.js         # Generador de Notas: las áreas, la vista previa y el Word (administración y el colaborador)
│   ├── seguimientoController.js   # Seguimiento del dataset: lista, ficha y PDF (solo lectura)
│   ├── notasDgmitController.js    # Notas DGMIT: cargar, corregir y anular (administración y el colaborador)
│   ├── metricasController.js      # Métricas: GET /api/metricas y su PDF (solo lectura, cualquier rol con sesión)
│   ├── proyectosController.js     # Proyectos: proyectos, hitos, logros, línea de tiempo y archivos (leen y bajan todos; escribe administración)
│   ├── gestionController.js       # Las métricas de /api/gestion/metricas, su CSV y las métricas manuales (las usa Métricas y Reportes)
│   ├── feriadosController.js      # Feriados: los de un año (cualquier rol con sesión) y cargar, corregir, «no rige» y dar de baja (administración)
│   ├── miEspacioController.js     # Mi espacio: el Resumen, las licencias (con el paso a Configuración), las horas extras, los saldos y «Hoy no están» (cada uno, lo suyo)
│   ├── miEspacioEventosController.js  # La agenda de Mi espacio: los eventos (lo cambia y lo borra solo quien lo creó), el aviso, las personas para compartir y «Mi recordatorio»
│   └── reportesController.js      # Los reportes PDF de la pestaña Reportes (las consultas; los dibuja services/reportes*.js)
├── services/
│   ├── emailService.js            # Configuración SMTP, envío y remitente único ("Dir. de Datos Públicos y Comunicación")
│   ├── avisosDiariosService.js    # Aviso a las áreas y recordatorio de cambios pendientes a quienes pueden auditar (solo días hábiles)
│   ├── emailTemplates.js          # Plantillas HTML de los emails, todas con el mismo marco (marcoEmail)
│   ├── fechasDatasetReglas.js     # Reglas puras de las fechas de un dataset: pedido, opciones de próxima, estado y tasa
│   ├── requiereNotaReglas.js      # Reglas puras de "Requiere nota DGMIT": validación, normalización y texto (Sí, No o —)
│   ├── notasDgmitReglas.js        # Reglas puras de las notas DGMIT: validación de la nota y del motivo, mensajes
│   ├── registroReglas.js          # Reglas puras de "Registrar actualización": el origen de los datos y los mensajes de lo que falta
│   ├── areasReglas.js             # Reglas puras de un área: validación, mensajes, los datos de contacto y por qué no se puede borrar
│   ├── proyectosReglas.js         # Reglas puras de Proyectos: validación de un proyecto, un hito y un logro, mensajes, evidencia y nombres de archivo
│   ├── feriadosReglas.js          # Reglas puras de los feriados: contar días hábiles con ellos, la validación, «no rige», la baja desde un año y la lista de un año
│   ├── feriadosDatos.js           # Las consultas de los feriados (solo lectura)
│   ├── licenciasOficialesService.js  # Alta, edición y anulación de una licencia de Configuración → Licencias (las comparten Configuración y Mi espacio)
│   ├── miEspacio*.js              # Mi espacio: reglas (licencias, horas extras, saldo inicial, el paso a Configuración), el panel como datos, consultas, el paso y el email de vencimiento
│   ├── miEspacioEventos*.js       # La agenda de Mi espacio: reglas (el evento, el momento del aviso, quién recibe qué), consultas, los emails del guardado y la corrida de los recordatorios
│   ├── metricas*.js               # Métricas: reglas (casos, circuito, resultados, contexto, trabajo, áreas y las etapas del Ciclo de vida del dato), cinta, opciones y la foto del 31/12
│   ├── reportes*.js               # Reportes PDF: la base (diseño del anexo) y un archivo por reporte, la agenda de pedidos y los nombres de los archivos
│   ├── seguimiento*.js            # Seguimiento del dataset: reglas (movimientos, ciclos y avisos), cinta, consultas y PDF (de una hoja, o de N para un anexo)
│   ├── notasGenerador*.js         # Generador de Notas: reglas (validación, qué se puede pedir y el orden), contenido de la nota (bloques y HTML) y consultas
│   ├── notasWord.js               # El Word en la hoja membretada (la nota de la DGMIT y la Nota Digital en Word)
│   └── notasDigitales*.js         # Notas Digitales: motor, calendario, consultas, contenido, PDF, anexo del aviso, anexo de la reiteración (el Seguimiento de cada dataset) y la nota en Word
├── database/
│   ├── schema.sql                 # Estructura y datos iniciales de la BD
│   └── updates/                   # Scripts de migración
│       ├── migracion-v1.2.0-v1.3.0.sql
│       ├── migracion-v1.3.0-v1.4.0.sql
│       ├── migracion-v1.4.0-v1.5.0.sql
│       ├── migracion-notas-digitales.sql
│       ├── migracion-notas-digitales-anexo.sql   # Segunda entrega: columna anexo_pdf
│       ├── migracion-que-se-solicita.sql         # Segunda entrega: columna que_se_solicita
│       ├── migracion-que-se-solicita-datos.sql   # Segunda entrega: carga inicial de los textos
│       ├── migracion-fechas-datasets.sql         # Fechas de los datasets: estructura (va antes del código)
│       ├── migracion-fechas-datasets-datos.sql   # Fechas de los datasets: "Datos al" y tipo de pedido de los datasets (después de la estructura y antes del código)
│       ├── migracion-fechas-datasets-textos.sql  # Fechas de los datasets: "Qué se solicita" sin el período (después de subir el código, antes del Restart)
│       ├── migracion-requiere-nota.sql           # Requiere nota DGMIT: estructura, la columna datasets.requiere_nota (va antes del código)
│       ├── migracion-requiere-nota-datos.sql     # Requiere nota DGMIT: carga inicial de los 45 externos (después de la estructura y antes del código; una sola vez)
│       ├── migracion-editor-sin-responsabilidad.sql  # El editor audita sin responsabilidad: la columna cambios_pendientes.revisado_sin_responsabilidad (va antes del código)
│       ├── rollback-editor-sin-responsabilidad.sql   # Deshace la anterior (después de volver a los archivos anteriores)
│       ├── migracion-notas-dgmit.sql             # Notas DGMIT: el rol colaborador y las tres tablas (va antes del código; repetible)
│       ├── rollback-notas-dgmit.sql              # Deshace la anterior (después de volver a los archivos anteriores; antes que las vueltas atrás del editor)
│       ├── migracion-metricas.sql                # Métricas y Reportes: las tablas de la foto anual y de los «Recibido el» importados (va antes del código; repetible)
│       ├── migracion-metricas-recibido-datos.sql # Métricas y Reportes: los «Recibido el» y orígenes viejos, del Excel (después de la anterior; antes del 10/01/2027; repetible)
│       ├── rollback-metricas.sql                 # Deshace las dos anteriores (después de volver a los archivos anteriores; se pierden la foto y lo importado)
│       ├── migracion-generador-notas.sql         # Generador de Notas: la columna areas.ambito y las 13 áreas fuera del municipio (después de la de Métricas y antes del código; repetible)
│       ├── rollback-generador-notas.sql          # Deshace la anterior (después de volver a los archivos anteriores; se pierde el ámbito)
│       ├── migracion-feriados.sql                # Feriados: las tablas feriados y feriados_no_rige (va antes del código; repetible)
│       ├── migracion-feriados-datos.sql          # Feriados: la precarga de 2026 y 2027, 28 filas con su fuente (después de la anterior y antes del código; repetible)
│       ├── rollback-feriados.sql                 # Deshace las dos anteriores (después de volver a los archivos anteriores; se pierden los feriados cargados)
│       ├── migracion-mi-espacio.sql              # Mi espacio: las seis tablas mi_espacio_* (después de las de feriados y antes del código, obligatoria; repetible)
│       ├── rollback-mi-espacio.sql               # Deshace la anterior (después de volver a los archivos anteriores; se pierde lo cargado en Mi espacio)
│       ├── migracion-mi-espacio-agenda.sql       # La agenda de Mi espacio: las cuatro tablas de los eventos (después de migracion-mi-espacio.sql y antes del código; repetible)
│       ├── rollback-mi-espacio-agenda.sql        # Deshace la anterior (después de volver a los archivos anteriores; se pierden los eventos)
│       ├── migracion-mi-espacio-horas.sql        # La planilla de horas extras de contrato: la tabla mi_espacio_salidas (después de la de la agenda y antes del código, obligatoria; antes, su consulta previa tiene que dar 0; repetible)
│       ├── rollback-mi-espacio-horas.sql         # Deshace la anterior (después de volver a los archivos anteriores; se pierde lo cargado en la planilla)
│       ├── migracion-mi-espacio-evento-publico.sql   # El evento Personal (Público) de la agenda: tres columnas de mi_espacio_eventos y la tabla mi_espacio_evento_vistas (después de la de la planilla y antes del código, obligatoria; repetible)
│       ├── rollback-mi-espacio-evento-publico.sql    # Deshace la anterior (después de volver a los archivos anteriores; va antes que rollback-mi-espacio-agenda.sql)
│       ├── migracion-mi-espacio-horas-mes-anterior.sql   # «Sumar a {mes anterior}» en la planilla: la columna al_mes_anterior de mi_espacio_salidas (después de la de la planilla y antes del código, obligatoria; repetible)
│       ├── rollback-mi-espacio-horas-mes-anterior.sql    # Deshace la anterior (después de volver a los archivos anteriores; se pierde qué días estaban tildados; va antes que rollback-mi-espacio-horas.sql)
│       ├── migracion-mi-espacio-restituciones.sql    # Los días que restituye un asueto: el tipo 'restituidos' de mi_espacio_licencias y las tablas de los pedidos y de la foto (después de la de «Sumar a {mes anterior}» y antes del código, obligatoria; repetible)
│       ├── rollback-mi-espacio-restituciones.sql     # Deshace la anterior (después de volver a los archivos anteriores; los días restituidos pasan a vacaciones y se pierden los pedidos; va antes que rollback-mi-espacio-horas-mes-anterior.sql, rollback-mi-espacio.sql y rollback-feriados.sql)
│       ├── migracion-mi-espacio-horas-acumuladas.sql   # Las horas acumuladas de contrato: la columna horas_acumuladas de mi_espacio_licencias (después de la de los días restituidos y antes del código, obligatoria; repetible)
│       └── rollback-mi-espacio-horas-acumuladas.sql    # Deshace la anterior (después de volver a los archivos anteriores; se pierde qué parte de cada día era acumulada; va antes que rollback-mi-espacio-restituciones.sql)
├── middleware/
│   ├── cuerpo.js                  # Lo que se responde cuando el cuerpo o la query de un pedido no se pueden usar
│   └── auth.js                    # JWT middleware (authMiddleware y sesionOpcional, para las rutas públicas que muestran más con sesión)
├── routes/
│   └── index.js                   # Definición de rutas API
├── scripts/
│   └── setup-admin.js             # Script para crear usuario admin
└── public/                        # FRONTEND (una página HTML por pantalla)
    ├── index.html                 # Portada: índice de actualización, mosaico, 12 meses, vencidos, próximos y últimas cargas
    ├── datasets.html              # Listado: estados con cantidades, filtros, orden, tarjetas o lista, CSV
    ├── dataset.html               # Detalle de un dataset (?id=N)
    ├── calendario.html            # Calendario anual de vencimientos (vencidos, 12 meses y más adelante) e iCal
    ├── contacto.html              # Formulario de contacto público
    ├── login.html                 # Formulario de login
    ├── establecer-contrasena.html # Elegir la contraseña con un link de acceso
    ├── admin.html                 # Panel de administración de datasets
    ├── correos.html               # Correos: Libro de Notas Digitales, Estado, Vista previa y pruebas, Configuración (pestañas)
    ├── configuracion.html         # Configuración: pestañas Usuarios, Licencias, Áreas y Feriados (reemplaza a usuarios.html y areas.html, que redirigen acá)
    ├── reportes.html              # Métricas y Reportes: pestañas Métricas (circuito, resultados, contexto, trabajo, áreas y "Para completar") y Reportes (ocho PDF)
    ├── notas.html                 # Generador de Notas de la DGMIT: área, datasets y nota, revisar y descargar el Word
    ├── proyectos.html             # Proyectos: pestañas Proyectos (carriles), Línea de tiempo y Logros del área, y un proyecto (?id=N) con su cinta (reemplaza a gestion.html, que redirige acá)
    ├── seguimiento.html           # Seguimiento del dataset: lista "Sin elegir" o un dataset (?id=N), con su cinta, movimientos y PDF
    ├── perfil.html                # Mi Perfil en pestañas: Para revisar, Mis cambios, Mis datos y Mi firma
    ├── mi-espacio.html            # Mi espacio: pestañas Resumen, Licencias, Horas extras y Agenda (el panel personal de cada usuario)
    ├── robots.txt                 # Cerrado a todos, salvo a los robots de vista previa de un link
    ├── css/
    │   ├── main.css               # Carcasa (encabezado, menú lateral, footer), fuentes, tokens y administración: las 14 páginas con carcasa
    │   ├── publico.css            # Solo las 5 páginas públicas (index, datasets, dataset, calendario y contacto)
    │   └── styles.css, layout.css, perfil.css   # Sin uso: no los carga ninguna página
    ├── js/
    │   ├── config.js              # Configuración (API_URL)
    │   ├── auth.js                # Manejo de autenticación
    │   ├── main.js                # Carcasa compartida: encabezado, menú lateral, año del footer
    │   ├── api.js                 # Llamadas a la API y utilidades
    │   ├── dashboard.js           # Portada
    │   ├── datasets.js            # Listado de datasets
    │   ├── dataset-detail.js      # Detalle de dataset
    │   ├── calendario.js          # Calendario anual de vencimientos e iCal
    │   ├── contacto.js            # Formulario de contacto
    │   ├── admin-fechas.js        # Admin: lo puro de la lista y de "Registrar actualización" (se carga antes de admin.js)
    │   ├── admin.js               # Panel de administración
    │   ├── usuarios.js            # Configuración: las pestañas, Usuarios y Licencias
    │   ├── areas.js               # Configuración: la pestaña Áreas (aviso, filtros, tabla y modales)
    │   ├── feriados.js            # Configuración: la pestaña Feriados (selector del año, filtros, tabla y modales)
    │   ├── correos.js             # Correos: pestañas, Libro, Estado, vista previa y configuración
    │   ├── reportes.js            # Métricas y Reportes: dibuja lo que manda GET /api/metricas (SVG y HTML) y descarga los PDF
    │   ├── notas.js               # Generador de Notas: los tres pasos, la vista previa y la descarga del Word
    │   ├── proyectos.js           # Proyectos: carriles, detalle con la cinta (SVG), formularios, subidas y descargas
    │   ├── seguimiento.js         # Seguimiento del dataset: lista, ficha, circuito, cinta (SVG) y movimientos
    │   ├── perfil.js              # Mi Perfil: gestión de cambios (aprobar y rechazar en la fila), datos y firma
    │   ├── mi-espacio.js          # Mi espacio: el Resumen (tanques en SVG), las licencias, las horas extras, la agenda (el mes y los próximos) y los formularios
    │   └── establecer-contrasena.js  # Elegir la contraseña, o pedir un link nuevo
    └── img/
        ├── icon.png
        ├── logo.png               # Logo del encabezado
        ├── logo-2025.png
        ├── logo-2025-blanco.png   # Menú lateral, footer y panel de login
        ├── membrete-isotipo-aclarado.png  # Marca de agua del Word de las notas (el isotipo, ya aclarado)
        └── compartir.png          # Vista previa al compartir un link (1200×630)
```

## Base de datos

### Crear la base de datos

1. En cPanel ir a **MySQL Databases**
2. Crear una nueva base de datos (ej: `usuario_rpad`)
3. Crear un usuario MySQL y asignarle todos los permisos sobre esa base

### Ejecutar el schema

Desde **phpMyAdmin** en cPanel:

1. Seleccionar la base de datos creada
2. Ir a la pestaña **Importar**
3. Subir el archivo `database/schema.sql`
4. Click en **Ejecutar**

### Estructura de tablas

| Tabla | Descripción |
|-------|-------------|
| `usuarios` | Administradores del sistema |
| `temas` | Catálogo de temas para clasificación |
| `frecuencias` | Catálogo de frecuencias de actualización |
| `formatos` | Catálogo de formatos de archivo (CSV, XLSX, etc.) con distinción de habituales |
| `areas` | Áreas responsables con contactos, emails, artículos gramaticales (el/la) y el ámbito (`ambito`: municipal o fuera del municipio, que decide la nota del Generador de Notas) |
| `datasets` | Registro principal de datasets (sin columnas de formato fijas), con el texto opcional "Qué se solicita" (`que_se_solicita`), "Datos al" (`datos_al`), el tipo de pedido (`tipo_pedido`) y, en los externos, si requiere nota DGMIT (`requiere_nota`: 1 Sí, 0 No, NULL sin dato) |
| `dataset_formatos` | Tabla intermedia para la relación muchos-a-muchos entre datasets y formatos |
| `cambios_pendientes` | Cola de cambios propuestos pendientes de aprobación (doble verificación) |
| `historial_actualizaciones` | Log de actualizaciones realizadas: carga en el portal, "Datos al", fecha de recepción, próxima nueva, el cambio que la registró y el vencimiento que cumplió |
| `notificaciones_log` | Registro de notificaciones enviadas |
| `notas_dgmit` | Notas DGMIT al área cargadas a mano: número, tipo (solicitud o reiteración), fecha en que el área la recibió, si está anulada y quién la cargó |
| `notas_dgmit_datasets` | Qué datasets pide cada nota DGMIT |
| `notas_dgmit_historial` | Correcciones y anulación de cada nota DGMIT: motivo, quién, cuándo y los datos de antes |
| `metricas_fotos` | La foto de las métricas de cada año, al 31/12: se saca sola el 10/01 del año siguiente y no se modifica nunca |
| `actualizaciones_recibido` | El "Recibido el" y el origen de los datos de las actualizaciones aprobadas que no los traían, importados una vez por cambio |
| `feriados` | Los feriados y días no laborables que no son los 9 nacionales fijos (esos salen del código): fecha, nombre, tipo (nacional, de Chubut, de Comodoro o no laborable), de qué fecha se trasladó, si se repite todos los años y hasta qué año, y la baja lógica (`activo`) |
| `feriados_no_rige` | Los años en que un feriado que se repite no rige (por ejemplo, porque ese año se pasó a otro día) |
| `mi_espacio_anios` | Mi espacio: los días de vacaciones (10 a 30) y los estudios de cada persona, por año |
| `mi_espacio_arranque` | Mi espacio: el día en que cada persona cargó su saldo inicial (lo anterior no descuenta) |
| `mi_espacio_saldos` | Mi espacio: el saldo inicial de cada persona, por concepto y año |
| `mi_espacio_licencias` | Mi espacio: las licencias y los usos de horas de cada persona, con su tipo (también "Días restituidos"), en las horas a favor de contrato cuántas de sus horas salen de las horas acumuladas, «Mostrar a mis compañeros», una nota y, si pasó a Configuración → Licencias, a cuál (`creada` o `unida`) o por qué no pasó; baja lógica (`activo`) |
| `mi_espacio_horas_extras` | Mi espacio: las horas extras de cada persona de planta, por día, de qué hora a qué hora; baja lógica (`activo`) |
| `mi_espacio_salidas` | Mi espacio: la planilla de horas extras de cada persona de contrato, una fila por día, con la hora de salida y, si se cargó, la de entrada (las horas no se guardan: se calculan), y si sus horas suman al mes anterior (`al_mes_anterior`, el tilde "Sumar a {mes anterior}"); baja lógica (`activo`) |
| `mi_espacio_avisos` | Mi espacio: los emails de vencimiento ya enviados (una vez por persona y por cosa) |
| `mi_espacio_restituciones` | Mi espacio: los pedidos de los días que restituye un asueto, uno por grupo: de qué vacaciones salen, a qué licencia vuelven (`anio`), si se toman como "Días restituidos" (con esa carga) o se pide que vuelvan a la licencia, cuántos días, el primer asueto (del que sale el plazo), la tanda y el día del pedido; baja lógica (`activo`) |
| `mi_espacio_restituibles` | Mi espacio: la foto que saca un feriado al cargarlo o corregirlo: cada día de unas vacaciones ya cargadas que deja de ser hábil, una vez por carga y día, con el feriado, la tanda y el pedido (los grupos y el plazo no se guardan: se calculan) |
| `mi_espacio_eventos` | La agenda de Mi espacio: los eventos, con quién los creó, el título, el detalle, la fecha y las horas (hora argentina), si es un Laboral (compartido) o para toda la administración, si es un Personal (Público), para todos o no, y lo que ven los demás (`texto_publico`), el recordatorio y la baja lógica (`activo`) |
| `mi_espacio_evento_personas` | La agenda: con quién se compartió cada evento Laboral y si esa persona apagó su recordatorio (en uno para toda la administración, solo quienes lo apagaron) |
| `mi_espacio_evento_vistas` | La agenda: a quién se le muestra cada Personal (Público) con personas elegidas (uno para todos no tiene filas) |
| `mi_espacio_evento_envios` | La agenda: cada email que salió de un evento (recordatorio, invitación, cambio o cancelación), a quién, para qué momento del evento, cuándo y si salió; una clave única que vale solo para los recordatorios hace que no salgan dos veces |
| `mi_espacio_eventos_corridas` | La agenda: una sola fila con la última corrida de los recordatorios, para Correos → Estado |

### Migración: Usuarios (superadmin y panel de usuarios)

⚠️ Requisito: las migraciones anteriores aplicadas. No hay dependencias nuevas de npm.

Secuencia de despliegue, **en este orden** (todo desde cPanel):

1. **Backup de la base:** phpMyAdmin → base del RPAD → **Exportar** → método **Personalizado**, formato SQL → en "Opciones de creación de objetos" tildar **Agregar sentencia DROP TABLE / VIEW / PROCEDURE / FUNCTION / EVENT / TRIGGER** → **Continuar**. Guardar el archivo. Sin esa opción, el backup no se puede restaurar con Importar sobre la base existente (falla con "Table already exists").
2. **Backup de los archivos:** Administrador de archivos → carpeta de la app → seleccionar `controllers`, `middleware`, `routes`, `services`, `scripts` y `public` → **Comprimir** → descargar el zip.
3. **Migración de estructura:** phpMyAdmin → base del RPAD → pestaña **SQL** → pegar el contenido de `database/updates/migracion-usuarios-superadmin.sql` → **Continuar**. Agrega columnas y tablas y amplía dos columnas existentes (`password_hash` admite vacío y `rol` admite `superadmin`); no borra ni cambia datos, y el código actual sigue funcionando con la estructura nueva: si los pasos siguientes se demoran, no pasa nada. Si se corta a mitad, se puede volver a correr: lo que ya existe se saltea.
4. **Subir los archivos** con el Administrador de archivos. Cambian 32 archivos, todos dentro de `controllers`, `middleware`, `routes`, `services`, `scripts` y `public` (`app.js`, `config/` y `package.json` no cambian):
   - En la PC, armar un zip **con esos archivos y sus carpetas** (por ejemplo, desde el repo: `git archive --format=zip -o rpad-usuarios.zip main -- $(git diff --name-only <commit-anterior>..main -- controllers middleware routes services scripts public)`). No usar el "Download ZIP" de GitHub tal cual: crea una carpeta de más (`rpad-main/`) y no reemplaza nada.
   - Administrador de archivos → carpeta de la app → **Cargar** el zip → seleccionarlo → **Extraer** en la misma carpeta de la app. Reemplaza los archivos que cambian y agrega los nuevos; no borra nada.
   - Revisar que existan los archivos nuevos: `controllers/usuariosController.js`, `services/accesoService.js`, `services/usuariosReglas.js`, `services/usuariosAuditoriaService.js`, `public/usuarios.html`, `public/establecer-contrasena.html`, `public/js/usuarios.js` y `public/js/establecer-contrasena.js`. Si falta cualquiera de `services/`, la app no arranca. Hacer los pasos 4 y 5 **seguidos**, sin dejar pasar tiempo entre subir los archivos y el Restart: las pantallas nuevas se sirven apenas se suben, y hasta el Restart la app sigue corriendo con el código anterior.
5. **Setup Node.js App** → la app del RPAD → **Environment variables** → agregar `APP_URL` = `https://rpad.mcrmodernizacion.gob.ar` → **Save** (es opcional: si no se agrega, la app usa ese mismo valor). Después, **Restart** (sin demorarse después del paso 4). No hace falta "Run NPM Install": no hay dependencias nuevas.
6. **Datos de usuarios:** phpMyAdmin → pestaña **SQL** → pegar el contenido de `database/privado/usuarios-superadmin-datos.sql`. Ese archivo no está en el repositorio: lo tiene el Director de Datos Públicos y Comunicación. Tiene que ir **después** del Restart: el código anterior no conoce el rol superadmin. El `SELECT` final muestra los usuarios con su rol, cargo y vínculo para revisar.
7. **Verificar:**
   - el superadmin ve "Superadmin" en el header;
   - Administración → Usuarios muestra a todos con su cargo;
   - "Nuevo usuario" con rol **Lector** y una casilla de prueba propia: la invitación llega y el link funciona;
   - desactivar ese usuario de prueba;
   - lo existente sigue igual: ingresar con un admin y con un lector, abrir el Tablero y Gestión de Datasets, ver que los cambios pendientes cargan (Mi Perfil → Para Revisar) y que Correos → Estado no muestra alertas nuevas.

**Si algo sale mal:** subir de nuevo los archivos del backup del paso 2 → Restart → phpMyAdmin → pestaña SQL → pegar `database/updates/rollback-usuarios-superadmin.sql`.

- El rollback deja la estructura exactamente como estaba; se pierden los cargos, vínculos e historial de usuarios. El superadmin queda como admin, y los usuarios con la invitación pendiente (todavía sin contraseña) quedan desactivados.
- Los archivos nuevos (`usuarios.html`, `establecer-contrasena.html`, `js/usuarios.js`, `js/establecer-contrasena.js`, `services/accesoService.js`, `services/usuariosReglas.js`, `services/usuariosAuditoriaService.js`, `controllers/usuariosController.js`) se pueden borrar después con el Administrador de archivos; si quedan, no molestan.
- Si el rollback SQL falla, la alternativa es restaurar el backup del paso 1: phpMyAdmin → **Importar**. Se pierde lo cargado en el sistema desde que se hizo ese backup.

### Migración: Editor y auditoría

⚠️ Requisito: la migración de licencias y firmas aplicada. No hay dependencias nuevas de npm.

1. **Backup de la base** (phpMyAdmin → Exportar → Personalizado, con "Agregar sentencia DROP TABLE / VIEW / PROCEDURE / FUNCTION / EVENT / TRIGGER") y **de los archivos** (comprimir `controllers`, `middleware`, `routes`, `services`, `scripts` y `public` dentro de la carpeta de la app).
2. **Migración de estructura:** phpMyAdmin → pestaña **SQL** → pegar `database/updates/migracion-editor-auditoria.sql` → **Continuar**. Agrega el rol `editor`, tres columnas a los cambios pendientes (la fecha del primer recordatorio, la marca de aprobación de respaldo y la fecha del aviso de días sin auditor, `aviso_sin_auditores_at`), el tipo de nota `auditoria`, la tabla de los cambios de cada nota de auditoría y los destinatarios de auditoría (Para: `mit@comodoro.gov.ar`); no cambia datos y el código actual sigue funcionando con la estructura nueva. Si se corta a mitad, se puede volver a correr (solo hasta aplicar `migracion-notas-dgmit.sql`: ver la nota al final de esta sección).
3. **Subir los archivos** (zip con los archivos que cambian y sus carpetas → Cargar → Extraer en la carpeta de la app) y, enseguida, **Setup Node.js App → Restart**. No hace falta "Run NPM Install".
4. **Editores:** el superadmin entra a Usuarios y pasa a **Editor** a quien corresponda (Ver → Rol → Guardar cambios). No hace falta SQL privado. El panel no deja bajar de 2 auditores ni pasar a editor a quien firma las notas.
5. **Destinatarios de auditoría:** Correos → Configuración → "Notas de auditoría": revisar el Para y el CC, y guardar.
6. **Verificar:** Correos → Vista previa → tipo **Auditoría** → "Vista previa" y "Ver PDF"; Correos → Estado muestra la línea de auditoría (y, si hay días sin auditor, las líneas de los cambios sin quien los audite y de los próximos períodos); Usuarios → Licencias → Nueva licencia avisa los días sin auditor al cargar las fechas; un editor ve su rol en el encabezado y, en Mi Perfil → Para revisar, los botones deshabilitados mientras haya auditores disponibles.

**Si algo sale mal:** subir de nuevo los archivos del backup → Restart → phpMyAdmin → pegar `database/updates/rollback-editor-auditoria.sql`.

⚠️ Después de `migracion-notas-dgmit.sql` (ver «Migración: Notas DGMIT») esta migración no se vuelve a correr (fija el rol sin `colaborador`), y si hay que deshacer todo, `rollback-notas-dgmit.sql` va antes que `rollback-editor-sin-responsabilidad.sql` y que este rollback.

- El rollback pasa a admin a los editores (vuelven a aprobar cambios como cualquier admin) y deja la estructura como estaba, salvo `notas_digitales.tipo`, que queda ampliado con `auditoria` (las notas de auditoría son notas numeradas del libro y no se borran); se pierden la fecha del primer recordatorio de cada cambio, la marca de aprobación de respaldo, la fecha del aviso de días sin auditor (si el aviso ya salió, al volver a migrar se manda de nuevo), qué cambios incluyó cada nota de auditoría y los destinatarios de auditoría. Las notas de auditoría quedan en el libro, que en la versión anterior las muestra con el tipo vacío ("undefined").
- Si el rollback SQL falla, la alternativa es restaurar el backup del paso 1: phpMyAdmin → **Importar**. Se pierde lo cargado en el sistema desde que se hizo ese backup.

### Migración: Licencias y firmas

⚠️ Requisito: la migración de usuarios y la entrega de días hábiles aplicadas. No hay dependencias nuevas de npm.

1. **Backup de la base** (phpMyAdmin → Exportar → Personalizado, con "Agregar sentencia DROP TABLE / VIEW / PROCEDURE / FUNCTION / EVENT / TRIGGER") y **de los archivos** (comprimir `controllers`, `routes`, `services` y `public` dentro de la carpeta de la app).
2. **Migración de estructura:** phpMyAdmin → pestaña **SQL** → pegar `database/updates/migracion-licencias-firmas.sql` → **Continuar**. Solo agrega tablas y columnas; el código actual sigue funcionando con la estructura nueva. Si se corta a mitad, se puede volver a correr.
3. **Subir los archivos** (zip con los archivos que cambian y sus carpetas → Cargar → Extraer en la carpeta de la app) y, enseguida, **Setup Node.js App → Restart**. No hace falta "Run NPM Install".
4. **Firmante titular:** phpMyAdmin → pestaña SQL → pegar `database/privado/licencias-firmas-datos.sql` (no está en el repositorio). Va **después** del Restart. El `SELECT` final muestra al firmante con su firma.
5. **Verificar:** el firmante entra a Mi Perfil → Mi firma y revisa el nombre y el cargo con que firma; Correos → Configuración muestra al firmante titular y "Ver PDF" sale con su firma; Usuarios → Licencias carga y lista; Correos → Estado sin alertas nuevas.

**Si algo sale mal:** subir de nuevo los archivos del backup → Restart → phpMyAdmin → pegar `database/updates/rollback-licencias-firmas.sql`. Las notas vuelven a salir con la firma cargada en Correos (la migración no la toca).

- El rollback deja la estructura como estaba; se pierden las licencias, las firmas cargadas en Mi Perfil, el firmante titular, quién firmó y quién presentó cada nota, el historial de licencias y los avisos al superadmin retenidos (que ya no se envían). Las notas de autorización quedan en el libro, que en la versión anterior las muestra con el tipo y la gestión vacíos ("undefined").
- Si el rollback SQL falla, la alternativa es restaurar el backup del paso 1: phpMyAdmin → **Importar**. Se pierde lo cargado en el sistema desde que se hizo ese backup.

### Migración: Notas Digitales

⚠️ Requisito: la base tiene que tener aplicadas las migraciones anteriores. La migración crea las tablas `notas_digitales` (libro), `notas_digitales_datasets` y `notas_digitales_config` (destinatarios iniciales, texto del pie del membrete del PDF, envío automático **desactivado** y registro de la última corrida diaria).

Secuencia de despliegue, en este orden:

1. **Backup de la base de producción**, por ejemplo:
   ```bash
   mysqldump -u USUARIO -p NOMBRE_BASE > backup-antes-de-notas-digitales.sql
   ```
2. **Ejecutar la migración antes de subir el código.** El script no tiene `USE`: hay que indicar la base en el comando.
   ```bash
   mysql -u USUARIO -p NOMBRE_BASE < database/updates/migracion-notas-digitales.sql
   ```
   La migración no se puede correr dos veces. Solo crea tablas nuevas y no modifica las existentes. Si falla a mitad de camino, borrar las que se hayan creado y volver a correrla. No restaurar el backup por esto: se perdería lo que se cargó en el sistema desde que se hizo.
   ```sql
   DROP TABLE IF EXISTS notas_digitales_datasets, notas_digitales_config, notas_digitales;
   ```
3. **Subir el código**, correr `npm install` y reiniciar la app (**Restart** en Setup Node.js App).
4. **Verificar SMTP** en Correos → Estado ("Verificar conexión SMTP"). Si la conexión es rechazada, habilitar la salida SMTP de la cuenta en WHM ("SMTP Restrictions").
5. En Correos → Configuración, **cargar la firma** (nombre, cargo e imagen), el **membrete del PDF** (la imagen del banner y, si cambió, el texto del pie; la migración deja cargado `www.comodoroweb.gov.ar – Moreno 815, Comodoro Rivadavia, Chubut.`) y las **casillas de prueba**. El banner no está en el repositorio: se sube desde esa pantalla. Revisar el PDF con "Ver PDF" en Correos → Vista previa y prueba. Después, **enviar una prueba de cada variante** (aviso y reiteración, de gestión interna y externa) y revisar las cuatro en las casillas de prueba, con su PDF.
6. **Recién entonces, activar el envío automático** en Correos → Estado. Las notas las dispara el mismo cron diario de `/api/cron/notificaciones` (ver [Configurar Cron Job](#configurar-cron-job-notificaciones-automáticas)).
7. **El primer día hábil siguiente**, revisar Correos → Estado: la línea "Última corrida diaria" tiene que mostrar la corrida de las 08:15 sin errores y no tiene que haber alertas. Revisar también el libro de Notas Digitales.

Los siete emails de aviso anteriores (interno y externo) dejan de salir apenas se sube el código; las Notas Digitales empiezan cuando se activa el envío automático.

#### Segunda entrega de Notas Digitales

⚠️ Requisito: la primera entrega (la secuencia anterior) ya tiene que estar aplicada.

Qué cambia en esta entrega:

- **El aviso informa solo datasets a vencer** (todavía no vencidos). Un dataset vencido que nunca tuvo aviso ya no va en el aviso: entra en la **reiteración**, con "Sin aviso previo" en la columna "Informado en".
- **Cada aviso viaja con un segundo PDF, el anexo**: una hoja A4 por dataset, con la descripción, la ficha (con código QR al portal), "Qué se solicita", las observaciones y el contacto del área. Se genera junto con la nota y se guarda en el libro. (Desde la entrega de [Requiere nota DGMIT y anexo de la reiteración](#requiere-nota-dgmit-y-anexo-de-la-reiteración), la reiteración también lleva su anexo, con el Seguimiento de cada dataset.)
- **Campo nuevo "Qué se solicita"** en los datasets (ver [Campo "Qué se solicita"](#campo-qué-se-solicita-de-los-datasets)), con doble verificación; se muestra en la página pública del dataset y en el anexo.
- **Correos**: botón "Ver anexo" en Vista previa y prueba (para avisos y, desde la entrega de Requiere nota DGMIT, también para reiteraciones) y botón "Anexo" en cada aviso o reiteración con anexo del libro.
- **Textos**: se quitaron las menciones a WhatsApp y las notas dicen "En tal sentido, solicito…".
- **Revisión de cambios**: el campo "Observaciones" muestra el valor anterior y el nuevo.

Secuencia de despliegue, en este orden:

1. **Backup de la base de producción**, por ejemplo:
   ```bash
   mysqldump -u USUARIO -p NOMBRE_BASE > backup-antes-del-anexo-de-avisos.sql
   ```
2. **Columna del anexo.** Los scripts no tienen `USE`: hay que indicar la base en el comando.
   ```bash
   mysql -u USUARIO -p NOMBRE_BASE < database/updates/migracion-notas-digitales-anexo.sql
   ```
3. **Columna "Qué se solicita".**
   ```bash
   mysql -u USUARIO -p NOMBRE_BASE < database/updates/migracion-que-se-solicita.sql
   ```
4. **Carga inicial de "Qué se solicita".** Va después del paso 3, porque necesita la columna.
   ```bash
   mysql -u USUARIO -p NOMBRE_BASE < database/updates/migracion-que-se-solicita-datos.sql
   ```
   Solo completa los datasets que todavía no tienen texto (`que_se_solicita IS NULL`): no pisa un texto ya cargado o aprobado desde RPAD, así que se puede correr también si alguien ya editó alguno.
   ⚠️ **Se corre una sola vez, durante este despliegue.** No volver a correrla meses después: un texto que un admin vació con un cambio aprobado también queda en `NULL`, y la carga lo volvería a llenar sin doble verificación.
5. **Subir el código.**
6. En **Setup Node.js App**, **Run NPM Install**: hay una dependencia nueva, `qrcode` (el código QR del anexo).
7. **Antes del Restart, verificar que exista la carpeta `node_modules/qrcode`** (en el Administrador de archivos de cPanel, dentro de la carpeta de la app). Si no está, volver a correr Run NPM Install. Sin ella la app arranca igual, pero cada aviso falla con el error "No se pudo cargar la librería qrcode" (queda en Correos → Estado, con su alerta) y no sale.
8. **Restart** de la app.
9. En **Correos → Vista previa y prueba**, revisar con "Ver PDF" y "Ver anexo" que se vean bien, y **enviar una prueba de un aviso** a las casillas de prueba: tiene que llegar con **2 adjuntos** (`Nota-Digital-PRUEBA.pdf` y `Anexo-Nota-Digital-PRUEBA.pdf`).

Por qué importa el orden: **las tres migraciones se corren antes de reiniciar con el código nuevo**.

- Sin la columna `anexo_pdf` (paso 2), falla generar y enviar las notas.
- Sin la columna `que_se_solicita` (paso 3), falla aprobar cambios sobre los datasets.
- Si la carga inicial (paso 4) se corre después de que alguien aprobó una edición de "Qué se solicita", no la pisa. Es lo esperado.

En lugar del comando `mysql`, cada script se puede aplicar desde **phpMyAdmin → Importar**, con la base seleccionada y el archivo en UTF-8, en el mismo orden. Los pasos 2 y 3 agregan una columna: si se corren dos veces, la segunda falla con "Duplicate column name" y no cambia nada. El paso 4 se puede repetir sin problema dentro de este mismo despliegue (por ejemplo, si se cortó a mitad); después ya no se vuelve a correr.

### Migración: Fechas de los datasets

⚠️ Requisito: las migraciones anteriores aplicadas. No hay dependencias nuevas de npm. Se despliega en **un solo kit** (reglas, registro y admin; Notas Digitales y avisos; sitio público y estados), con backup de la base y de los archivos antes de empezar y fuera del horario de los crons (8:15 y 14:00). Los SQL se corren en phpMyAdmin (pestaña **SQL**, con la base del RPAD seleccionada). El orden es: **SQL de estructura → SQL de datos → subir todos los archivos → SQL de textos → Restart**.

1. **Consultas previas, de solo lectura.** Si alguna devuelve filas, se corrige desde la aplicación antes de seguir.
   ```sql
   -- Próximas que no son fin de mes (28/2 vale, 29/2 no)
   SELECT d.id, d.titulo, d.proxima_actualizacion FROM datasets d
   WHERE d.activo = 1 AND d.proxima_actualizacion IS NOT NULL
     AND NOT ((MONTH(d.proxima_actualizacion) = 2 AND DAY(d.proxima_actualizacion) = 28)
           OR (MONTH(d.proxima_actualizacion) <> 2 AND d.proxima_actualizacion = LAST_DAY(d.proxima_actualizacion)));
   -- Eventuales con próxima, y no eventuales sin próxima
   SELECT d.id, d.titulo, f.nombre, d.proxima_actualizacion FROM datasets d JOIN frecuencias f ON f.id = d.frecuencia_id
   WHERE d.activo = 1 AND ((f.dias IS NULL AND d.proxima_actualizacion IS NOT NULL) OR (f.dias IS NOT NULL AND d.proxima_actualizacion IS NULL));
   -- Cambios pendientes con fechas: el código nuevo no aprueba una próxima que no sea fin de mes
   SELECT id, dataset_id, datos_nuevos FROM cambios_pendientes
   WHERE estado = 'pendiente' AND JSON_CONTAINS_PATH(datos_nuevos, 'one', '$.proxima_actualizacion');
   -- Próximas en '0000-00-00' (la primera consulta no las ve)
   SELECT id, titulo FROM datasets WHERE CAST(proxima_actualizacion AS CHAR) = '0000-00-00';
   ```
2. **SQL de estructura:** `migracion-fechas-datasets.sql`. Solo agrega columnas (todas en `NULL`) y la frecuencia en meses; el código anterior sigue funcionando con ella, y si se corta a mitad se puede volver a correr. Después, esta consulta tiene que dar **0 filas** (si no, el código nuevo trata a esa frecuencia como Eventual en todos lados):
   ```sql
   SELECT id, nombre FROM frecuencias WHERE dias IS NOT NULL AND meses IS NULL;
   ```
3. **SQL de datos:** `migracion-fechas-datasets-datos.sql` ("Datos al" y tipo de pedido de los 80 datasets). **Se corre una sola vez**: después esos datos cambian desde la aplicación, con doble verificación, y volver a correrla los pisaría. Después, las dos consultas tienen que dar **0**:
   ```sql
   SELECT COUNT(*) FROM datasets WHERE activo = 1 AND tipo_pedido IS NULL;
   SELECT COUNT(*) FROM datasets WHERE CAST(datos_al AS CHAR) = '0000-00-00';
   ```
4. **Subir todos los archivos**, en este orden: primero los del servidor, después `api.js` y los scripts, y al final los HTML.
5. **SQL de textos:** `migracion-fechas-datasets-textos.sql` (saca el período de los 26 "Qué se solicita", porque la nota nueva ya dice los "Datos solicitados"). Va después de subir los archivos y justo antes del Restart. Cada `UPDATE` cambia el texto solo si sigue siendo el original del 17/10/2026, así que tienen que ser **26 filas afectadas**. Un `UPDATE` con 0 filas es un texto que cambió después: no se pisa, se revisa a mano. La cabecera del archivo trae la consulta que lista esos casos.
6. **Restart** de la app.

### Migración: Requiere nota DGMIT

⚠️ Requisito: las migraciones anteriores aplicadas (la de fechas de los datasets incluida). No hay dependencias nuevas de npm (el anexo de la reiteración usa `qrcode`, que ya está instalada desde el anexo de los avisos). Se despliega en **un solo kit** (el dato y su carga, las notas y el email de los 40 días, el Seguimiento y el anexo de la reiteración), con backup de la base y de los archivos antes de empezar y fuera del horario de los crons (8:15 y 14:00). Los SQL se corren en phpMyAdmin (pestaña **SQL**, con la base del RPAD seleccionada). El orden es: **SQL de estructura → SQL de datos → subir todos los archivos → Restart**. Las dos migraciones van **antes** del código: sin la columna `requiere_nota` fallan las notas, el aviso a las áreas y la aprobación de cambios de datasets.

1. **Consultas previas, de solo lectura.**
   ```sql
   -- Externos activos: tienen que ser 45, los de la carga inicial (35 con Sí y 10 con No)
   SELECT COUNT(*) FROM datasets WHERE activo = 1 AND tipo_gestion = 'externa';
   -- Altas y ediciones de datasets pendientes de aprobación: el código nuevo no les agrega el dato
   SELECT id, tipo_cambio, dataset_id FROM cambios_pendientes WHERE estado = 'pendiente' AND tipo_cambio IN ('crear', 'editar');
   ```
   Si la primera da otro número (un externo creado después de la lista), ese dataset queda sin dato: la verificación del paso 3 lo lista y se completa desde el formulario, y mientras tanto se comporta como "Sí". Los cambios pendientes de la segunda consulta se pueden aprobar o rechazar antes de empezar; los que se aprueben después no pisan el dato (una edición no lo toca) y un alta queda sin dato hasta que se edite.
2. **SQL de estructura:** `migracion-requiere-nota.sql`. Solo agrega la columna `datasets.requiere_nota` (en `NULL` para todos); el código anterior sigue funcionando con ella y, si se corta a mitad, se puede volver a correr. Después, esta consulta tiene que dar **1**:
   ```sql
   SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'datasets' AND column_name = 'requiere_nota';
   ```
3. **SQL de datos:** `migracion-requiere-nota-datos.sql` (45 `UPDATE`, uno por dataset externo: 35 con Sí y 10 con No, según la planilla de carga). **Se corre una sola vez**: después el dato cambia desde la aplicación, con doble verificación. Cada `UPDATE` escribe solo si el dataset sigue siendo externo y todavía no tiene dato, así que repetirlo no pisa un cambio aprobado. Después, esta consulta (la del final del archivo) tiene que dar **0 filas**:
   ```sql
   SELECT id, titulo FROM datasets WHERE activo = 1 AND tipo_gestion = 'externa' AND requiere_nota IS NULL;
   ```
   y esta, **0 → 10** y **1 → 35** (los datasets de gestión interna quedan en `NULL`: no aparecen):
   ```sql
   SELECT requiere_nota, COUNT(*) FROM datasets WHERE activo = 1 AND tipo_gestion = 'externa' GROUP BY requiere_nota;
   ```
4. **Subir todos los archivos**, en este orden: primero los del servidor, después `api.js` y los scripts, y al final los HTML.
5. **Restart** de la app (Setup Node.js App). No hace falta Run NPM Install.
6. **Controles después del despliegue:**
   - **Correos → Vista previa y pruebas**, tipo Reiteración y gestión externa: la tabla trae la columna "Requiere nota DGMIT" y "Ver anexo" baja un PDF con una hoja por dataset. "Enviarme una prueba" tiene que llegar a las casillas de prueba con **2 adjuntos** (`Nota-Digital-PRUEBA.pdf` y `Anexo-Nota-Digital-PRUEBA.pdf`).
   - **Gestión de Datasets**: el formulario de un dataset externo muestra "Requiere nota DGMIT" con su valor (en uno nuevo viene vacío y es obligatorio) y la lista tiene el filtro "Requiere nota".
   - **Seguimiento** de un dataset con "No" (por ejemplo, el 74): la ficha dice "Requiere nota DGMIT: No" y el circuito, "No hace falta nota formal".

**Si algo sale mal:** volver a subir los archivos del backup y Restart. La columna puede quedar: es aditiva y el código anterior no la usa. Las notas ya generadas (con su anexo) quedan guardadas tal cual.

### Migración: El editor audita sin responsabilidad

⚠️ Requisito: la entrega **«Requiere nota DGMIT y anexo de la reiteración» desplegada completa** (sus dos SQL y su código), y las migraciones anteriores aplicadas. Este código se apoya en ella: `controllers/cambiosPendientesController.js` importa `services/requiereNotaReglas.js` y escribe `datasets.requiere_nota` al aprobar, y las páginas piden las versiones nuevas de `auth.js`, `main.js` y `api.js`. **Subir solo los archivos de esta sección sobre una instalación sin esa entrega deja la aplicación sin arrancar.** Si las dos van juntas, es un solo kit: los SQL en este orden, `migracion-requiere-nota.sql`, `migracion-requiere-nota-datos.sql` y `migracion-editor-sin-responsabilidad.sql`, y después todos los archivos de las dos entregas y un solo Restart. No hay dependencias nuevas de npm. Backup de la base y de los archivos antes de empezar, y fuera del horario de los crons (8:15 y 14:00). El orden es: **SQL → subir los archivos → Restart**. La migración va **antes** del código: si el código sube sin la columna, toda aprobación y todo rechazo de cambios, de cualquier rol, dan error hasta que se corra.

1. **SQL de estructura:** phpMyAdmin → pestaña **SQL** → pegar `database/updates/migracion-editor-sin-responsabilidad.sql` → **Continuar**. Solo agrega la columna `cambios_pendientes.revisado_sin_responsabilidad` (en 0 para todos los cambios); el código anterior sigue funcionando con ella y se puede volver a correr. Después, esta consulta tiene que dar **1**:
   ```sql
   SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'cambios_pendientes' AND column_name = 'revisado_sin_responsabilidad';
   ```
2. **Subir los archivos** (`controllers/cambiosPendientesController.js`, `services/auditoriaReglas.js`, `public/js/perfil.js`, `public/perfil.html`, `public/js/usuarios.js` y `public/usuarios.html`) y **Restart** (Setup Node.js App). No hace falta Run NPM Install.
3. **Verificar:** un editor, con un auditor disponible, ve en Mi Perfil → Para revisar el cambio de un auditor con "Lo auditan …", la nota ámbar "… queda registrado sin responsabilidad por la auditoría" y los botones habilitados; al aprobar, la pregunta dice "¿Aprobar sin responsabilidad por la auditoría?" y Revisados muestra "Aprobado por … (sin responsabilidad por la auditoría)". Usuarios → Editores dice "Proponen cambios y auditan de respaldo o sin responsabilidad".

**Si algo sale mal:** subir de nuevo los archivos del backup → Restart → phpMyAdmin → pegar `database/updates/rollback-editor-sin-responsabilidad.sql`. Se pierde qué cambios se auditaron sin responsabilidad (quedan como aprobados o rechazados por esa persona, sin la marca). Si alguna vez también hay que deshacer la migración del editor, este rollback va primero.

### Migración: Notas DGMIT

⚠️ Requisito: las migraciones anteriores aplicadas y el código desplegado hasta la entrega anterior (**«Firma de las notas: nombre en negrita»**, y antes **«El editor audita sin responsabilidad»**): los archivos de esta entrega se armaron sobre ese código (por ejemplo, `public/perfil.html` es el de la firma, con las versiones nuevas de `auth.js`, `main.js` y `api.js`). No hay dependencias nuevas de npm y no cambian el cron ni las variables de entorno. Backup de la base y de los archivos antes de empezar, y fuera del horario de los crons (8:15 y 14:00). El orden es: **SQL → subir los archivos → Restart**. La migración va **antes** del código: sin ella, cargar una nota DGMIT y asignar el rol Colaborador dan error (el Seguimiento y el anexo de la reiteración siguen funcionando: la consulta de las notas DGMIT va aislada y, si falla, salen sin ellas).

1. **SQL de estructura:** phpMyAdmin → pestaña **SQL** → pegar `database/updates/migracion-notas-dgmit.sql` → **Continuar**. Suma el rol `colaborador` a `usuarios.rol` (los roles que ya hay no cambian) y crea las tablas `notas_dgmit`, `notas_dgmit_datasets` y `notas_dgmit_historial`, vacías. No cambia datos, el código anterior sigue funcionando con la estructura nueva y se puede volver a correr. Después, la primera consulta tiene que listar las **3 tablas** y la segunda, `enum('superadmin','admin','editor','colaborador','lector')`:
   ```sql
   SHOW TABLES LIKE 'notas_dgmit%';
   SELECT COLUMN_TYPE FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'usuarios' AND column_name = 'rol';
   ```
   ⚠️ **Desde acá, no volver a correr `migracion-editor-auditoria.sql` ni `migracion-usuarios-superadmin.sql`**: las dos fijan el rol sin `colaborador` y, si hay algún colaborador, fallan o le dejan el rol vacío.
2. **Subir los archivos** (zip con los archivos que cambian y sus carpetas → Cargar → Extraer en la carpeta de la app). Agrega `controllers/notasDgmitController.js` y `services/notasDgmitReglas.js`, y reemplaza archivos de `controllers`, `middleware`, `routes`, `scripts` y `services`, las 15 páginas HTML de `public` (suben las versiones de `auth.js`, `main.js` y `api.js`) y `public/js/auth.js`, `seguimiento.js` y `usuarios.js`. Si falta cualquiera de los dos archivos nuevos, la app no arranca. Enseguida, **Restart** (Setup Node.js App). No hace falta Run NPM Install.
3. **Verificar** (Ctrl+F5; solo mirar: no cargar una nota de prueba, porque no se borra, solo se anula):
   - **Seguimiento**: la lista tiene la columna "Última nota DGMIT al área" (con "—") y, arriba a la derecha, "Cargar nota DGMIT" (para administración); un dataset externo vencido que requiere nota DGMIT (Sí) dice "Nota formal / Pendiente de carga" en el circuito, y uno externo sin avisos en el ciclo y sin vencer, "Todavía no hizo falta". Con un lector, el botón no aparece.
   - **Usuarios → Nuevo usuario**: el rol ofrece **Colaborador** (entre Editor y Lector) con su línea de ayuda, y la lista tiene el grupo "Colaboradores". Cancelar sin guardar.
   - **Correos → Vista previa y pruebas**, tipo Reiteración y gestión externa → "Ver anexo": en la hoja de un dataset que requiere nota DGMIT, el circuito dice "Nota formal / La manda la DGMIT al área".
4. **Opcional, después:** pasar a Colaborador la cuenta de la DGMIT desde Usuarios (Ver → Rol → Colaborador → Guardar cambios; el superadmin recibe el aviso del cambio de rol, como siempre), o por SQL en `database/privado/` (no versionado).

**Si algo sale mal:** subir de nuevo los archivos del backup → Restart. La estructura nueva puede quedar (es aditiva y el código anterior no la usa), salvo que ya haya algún colaborador: el código anterior no conoce el rol (lo trata como lector y no lo muestra en ningún grupo de Usuarios). En ese caso, o para sacar la estructura, phpMyAdmin → pegar `database/updates/rollback-notas-dgmit.sql` **después** del Restart: pasa los colaboradores a lector, vuelve el rol a cuatro valores y borra las tres tablas. **Se pierden todas las notas DGMIT cargadas** (exportar las tres tablas antes si hace falta conservarlas). Si también hay que deshacer las entregas del editor, este rollback va **antes** que `rollback-editor-sin-responsabilidad.sql` y `rollback-editor-auditoria.sql`.

### Migración: Métricas y Reportes

⚠️ Requisito: las migraciones anteriores aplicadas (la de notas DGMIT incluida) y el código desplegado hasta la entrega anterior (**«Notas Digitales en hoja oficio y la reiteración en su anexo»**): los archivos de esta entrega se armaron sobre ese código. No hay dependencias nuevas de npm, no cambian las variables de entorno y no hace falta una Tarea Cron nueva: la foto del año la saca la corrida de las 8:15, que tiene que seguir corriendo **todos los días** (día de la semana `*`), así la del 10/01 sale ese día aunque caiga domingo. Backup de la base y de los archivos antes de empezar, y fuera del horario de los crons (8:15 y 14:00). Los SQL se corren en phpMyAdmin (pestaña **SQL**, con la base del RPAD seleccionada). El orden es: **SQL de estructura → subir los archivos → Restart → SQL de datos**. La estructura va **antes** del código: sin las dos tablas, Métricas y el Informe anual dan error y la foto del 10/01 falla (el Seguimiento, el anexo de la reiteración y las notas siguen funcionando: la consulta de lo importado va aislada).

1. **SQL de estructura:** pegar `database/updates/migracion-metricas.sql` → **Continuar**. Crea las tablas `metricas_fotos` (la foto de cada año) y `actualizaciones_recibido` (los «Recibido el» importados), vacías. No cambia datos, el código anterior sigue funcionando con la estructura nueva y se puede volver a correr. Después, esta consulta tiene que dar **2**:
   ```sql
   SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('metricas_fotos', 'actualizaciones_recibido');
   ```
2. **Subir los archivos** (zip con los archivos que cambian y sus carpetas → Cargar → Extraer en la carpeta de la app). Agrega `controllers/metricasController.js` y quince archivos de `services` (`metricasReglas.js`, `metricasCinta.js`, `metricasOpciones.js`, `metricasFoto.js`, `registroReglas.js`, `reportesPdfBase.js`, `reportesNombres.js`, `reportesAgenda.js` y los siete `reportes*Pdf.js`), y reemplaza `app.js`, archivos de `controllers`, `routes` y `services`, las 15 páginas HTML de `public` (suben las versiones de `auth.js`, `main.js` y `api.js`, y el menú dice «Métricas y Reportes») y `public/js/admin-fechas.js`, `admin.js`, `api.js`, `gestion.js`, `perfil.js`, `reportes.js`, `seguimiento.js` y `usuarios.js`. Si falta cualquiera de los archivos nuevos, la app no arranca. Enseguida, **Restart** (Setup Node.js App). No hace falta Run NPM Install.
3. **SQL de datos:** pegar `database/updates/migracion-metricas-recibido-datos.sql` → **Continuar**. Carga en `actualizaciones_recibido` los «Recibido el» y los orígenes de las actualizaciones viejas (28 `INSERT`: los 27 que completó el usuario en el Excel, de 32, y el origen "fuente pública" de la actualización del Presupuesto del 19/10/2026, que ya tenía su «Recibido el» y le faltaba el origen, confirmado por el usuario en el diseño; solo el número del cambio, la fecha y el origen: las observaciones no se importan), sin tocar los cambios registrados. Se puede volver a correr (no duplica nada) y un cambio que no existe no hace nada. Puede ir también justo después del paso 1 (el código anterior no lee la tabla), pero **tiene que entrar antes del 10/01/2027**: ese día se saca la foto de 2026, que no se modifica nunca. Después, la consulta comentada del final del archivo (pegarla sola, sin el `-- ` del principio) lista las actualizaciones aprobadas que siguen sin «Recibido el»: con la base del 24/10/2026 tienen que ser **5 filas** (los cambios 25, 27, 38, 39 y 41). Si da más, son actualizaciones aprobadas después del 24/10 sin la fecha: aparecen en Métricas → Para completar.
4. **Verificar** (Ctrl+F5; solo mirar: no registrar actualizaciones ni cargar métricas o notas de prueba):
   - **Herramientas → Métricas y Reportes** (el menú ya no dice «Reportes»): abre en la pestaña Métricas con «2026 (en curso)», «Mediana» y «Días hábiles»; el circuito de la gestión externa tiene sus cifras (si todavía no hay ninguna nota DGMIT cargada, el tramo de la DGMIT dice «Todavía no hay notas DGMIT cargadas») y «Hoy» del índice de actualización da el mismo porcentaje que la portada. Cambiar a «Promedio», a «Días corridos» y a «Gestión interna» cambia las cifras y la dirección de la página. «Para completar» lista las notas DGMIT pendientes de carga y las actualizaciones sin «Recibido el» o sin el origen de los datos (entre ellas, las 5 del paso 3).
   - **Pestaña Reportes:** siete tarjetas en «Para presentar» y «Para trabajar»; el Informe anual dice «Disponible desde el 10/01/2027». Descargar el Estado general (sale en A4, con el diseño del anexo). Ya no están el Reporte de Cumplimiento ni el Historial de notificaciones.
   - **Gestión:** abre directamente en Proyectos, sin la pestaña Métricas.
   - **Gestión de Datasets → Registrar actualización** de un dataset externo (abrir y cancelar sin guardar): pide «Recibido el» y «¿Quién entregó los datos?»; en uno con «Requiere nota DGMIT» en «No» (por ejemplo, el 74) viene elegida la fuente pública y la fecha se llama «Obtenido el». En uno interno no aparece el origen.
   - Con un **lector**: entra a Métricas y Reportes y descarga un PDF, pero no ve «Cargar el mes» ni «Cargar nota DGMIT».

**Si algo sale mal:** subir de nuevo los archivos del backup → Restart. Las tablas nuevas pueden quedar (son aditivas y el código anterior no las usa). Para sacarlas, phpMyAdmin → pegar `database/updates/rollback-metricas.sql` **después** del Restart: borra las dos tablas y **se pierden la foto de cada año y los «Recibido el» importados** (exportarlas antes si hace falta conservarlas). Los cambios registrados no se tocan: las actualizaciones aprobadas con el código nuevo conservan su «Recibido el» y su origen en el cambio.

**Notas DGMIT de 2026:** se cargan a mano desde Herramientas → Seguimiento, y tienen que estar antes del 10/01/2027 para que cuenten en la foto de 2026.

### Migración: Generador de Notas

⚠️ Requisito: las migraciones anteriores aplicadas (la de **Métricas y Reportes** incluida) y el código desplegado hasta esa entrega: los archivos de esta se armaron sobre ese código (por ejemplo, las páginas piden las versiones nuevas de `auth.js`, `main.js` y `api.js`). No hay dependencias nuevas de npm (la librería `docx` ya estaba) y no cambian las variables de entorno ni el cron. Backup de la base y de los archivos antes de empezar, y fuera del horario de los crons (8:15 y 14:00). El orden es: **SQL → subir los archivos → Restart**. La migración va **después** de `migracion-metricas.sql` y **antes** del código: sin la columna nueva, el Generador de Notas no carga las áreas y crear o editar un área da error (el resto sigue funcionando).

1. **SQL:** phpMyAdmin → pestaña **SQL** (con la base del RPAD seleccionada) → pegar `database/updates/migracion-generador-notas.sql` → **Continuar**. Suma la columna `areas.ambito` (todas las áreas quedan municipales) y marca como **fuera del municipio** las 13 áreas del Anexo A de la spec (ids 2, 3, 4, 6, 24, 27, 28, 29, 30, 35, 41, 43 y 44), cada una buscada por su id y por su nombre: si alguna se renombró, queda municipal y se corrige a mano en Áreas. No toca los nombres ni las dependencias, y el código anterior sigue funcionando con la columna nueva. Después, esta consulta tiene que dar **13**:
   ```sql
   SELECT COUNT(*) AS externas FROM areas WHERE ambito = 'externo';
   ```
   Se puede volver a correr (por ejemplo, si se cortó a mitad), **salvo que alguien ya haya cambiado a mano en Áreas el ámbito de un área**: vuelve a marcar las 13 como fuera del municipio y pisaría ese cambio.
2. **Subir los archivos** (zip con los archivos que cambian y sus carpetas → Cargar → Extraer en la carpeta de la app). Agrega cinco archivos de `services` (`notasGeneradorReglas.js`, `notasGeneradorContenido.js`, `notasGeneradorDatos.js`, `notasWord.js` y `notasDigitalesWord.js`) y la imagen `public/img/membrete-isotipo-aclarado.png` (la marca de agua del Word), y reemplaza `controllers/areasController.js`, `notasController.js`, `notasDgmitController.js` y `notasDigitalesController.js`, `middleware/auth.js`, `routes/index.js`, `services/notasDgmitReglas.js`, `notasDigitalesContenido.js`, `notasDigitalesPdf.js` y `seguimientoReglas.js`, las 15 páginas HTML de `public` (suben las versiones de `auth.js`, `main.js` y `api.js`; `notas.html` cambia entera) y `public/js/areas.js`, `correos.js`, `main.js`, `notas.js` y `usuarios.js`. Si falta cualquiera de los cinco servicios nuevos, la app no arranca; sin la imagen, los Word dan error. Enseguida, **Restart** (Setup Node.js App). No hace falta Run NPM Install.
3. **Verificar** (Ctrl+F5; el generador no guarda nada, así que se puede probar sin dejar rastros):
   - **Áreas:** la lista muestra "Fuera del municipio" junto a las 13 áreas (por ejemplo, la Sociedad Cooperativa Popular Limitada) y el formulario de un área tiene "Ámbito" (abrir y cancelar sin guardar).
   - **Herramientas → Notas** (con administración): el paso 1 lista primero las áreas con datasets vencidos o próximos a vencer; al tocar una, el paso 2 trae sus datasets con los vencidos tildados y la vista previa de la nota (interna en un área municipal, externa en una de fuera del municipio). "Descargar Word" baja un .docx que abre en hoja oficio, con el membrete, la marca de agua, el pie con "Página 1 de N" y sin firma.
   - **Correos → Libro de Notas Digitales:** cada nota tiene el botón "Word"; baja la misma nota en la hoja membretada, sin la primera línea del email ("SE ADJUNTAN NOTA Y ANEXO EN PDF" o "SE ADJUNTA NOTA EN PDF") y con el espacio en blanco en lugar de la firma.
   - Con un **lector:** el menú lateral ya no muestra "Notas", y `notas.html` escrita en la dirección dice "No tenés permiso para usar el generador de notas.".

**Si algo sale mal:** subir de nuevo los archivos del backup → Restart. La columna nueva puede quedar (es aditiva y el código anterior no la usa). Para sacarla, phpMyAdmin → pegar `database/updates/rollback-generador-notas.sql` **después** del Restart: borra la columna y **se pierde el ámbito de cada área**, también lo que se haya cambiado a mano en Áreas (si después se vuelve a correr la migración, las 13 quedan otra vez fuera del municipio y el resto, municipales).

### Migración: Feriados

⚠️ Requisito: las migraciones anteriores aplicadas y el código desplegado hasta el **Ciclo de vida del dato**: los archivos de esta entrega se armaron sobre ese código (`routes/index.js` trae las rutas de Proyectos y del Ciclo de vida del dato, y `configuracion.html`, las pestañas de Configuración). No hay dependencias nuevas de npm, no cambian las variables de entorno y no hace falta ninguna Tarea Cron: los feriados no los lee ningún proceso automático. Backup de la base y de los archivos antes de empezar, y fuera del horario de los crons (8:15 y 14:00). Los SQL se corren en phpMyAdmin (pestaña **SQL**, con la base del RPAD seleccionada). El orden es: **SQL de estructura → SQL de datos → subir los archivos → Restart**. La estructura va **antes** del código: sin las dos tablas, la pestaña Feriados dice que no se pudieron cargar (el resto sigue funcionando: nada más las lee).

1. **SQL de estructura:** pegar `database/updates/migracion-feriados.sql` → **Continuar**. Crea las tablas `feriados` y `feriados_no_rige`, vacías. No cambia datos, el código anterior sigue funcionando con la estructura nueva (no las lee) y se puede volver a correr. Después, esta consulta tiene que dar **2**:
   ```sql
   SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('feriados', 'feriados_no_rige');
   ```
2. **SQL de datos:** pegar `database/updates/migracion-feriados-datos.sql` → **Continuar**. Carga los feriados de 2026 y 2027 que no son de los 9 fijos: **28 filas**, 19 de 2026 y 9 de 2027, cada una con su fuente en el comentario de arriba (la ley de feriados nacionales, la resolución de los días no laborables con fines turísticos de 2026, el decreto del feriado del 9/11/2026, las leyes de Chubut y las resoluciones del municipio). Tres se repiten todos los años y van una sola vez, con la fecha de 2026: el aniversario de Comodoro Rivadavia (23/2), la gesta galesa (28/7) y el Día del Empleado Municipal (8/11). Lo que todavía no está decretado (los días no laborables de 2027, el 20/11/2027, el 30/4/2027 de Chubut, un posible traslado del 13/12/2026 y los asuetos municipales de fin de año) se carga desde la pestaña cuando salga. Se puede volver a correr: no vuelve a cargar un feriado con la misma fecha y el mismo nombre, aunque se haya dado de baja desde la pestaña, **salvo que desde la pestaña se haya corregido la fecha o el nombre de uno de estos**: lo carga de nuevo con los de acá. Después, la consulta comentada del final del archivo (pegarla sola, sin el `-- ` del principio) tiene que dar una fila con **28** filas, **19** de 2026, **9** de 2027 y **3** que se repiten (cuenta solo las de la precarga: las que se cargan desde la pestaña llevan quién las cargó):
   ```sql
   SELECT COUNT(*) AS filas, SUM(YEAR(fecha) = 2026) AS de_2026, SUM(YEAR(fecha) = 2027) AS de_2027, SUM(se_repite) AS se_repiten FROM feriados WHERE creado_por IS NULL;
   ```
   Puede ir también después de subir el código (el código anterior no lee la tabla), pero así la pestaña arranca con la precarga.
3. **Subir los archivos** (zip con los archivos que cambian y sus carpetas → Cargar → Extraer en la carpeta de la app). Agrega `controllers/feriadosController.js`, `services/feriadosReglas.js`, `services/feriadosDatos.js` y `public/js/feriados.js`, y reemplaza `routes/index.js`, `public/configuracion.html` y `public/js/usuarios.js`. Si falta cualquiera de los tres archivos nuevos del servidor, la app no arranca. Enseguida, **Restart** (Setup Node.js App). No hace falta Run NPM Install.
4. **Verificar** (Ctrl+F5; solo mirar: no cargar feriados de prueba):
   - **Administración → Configuración → Feriados** (con administración; también `configuracion.html#feriados`): arriba, el aviso azul que dice que estos feriados todavía no cambian los días hábiles del sistema (con esta entrega; desde Mi espacio dice que cuentan solo para Mi espacio, y desde [Feriados en las Notas Digitales y los recordatorios](#feriados-en-las-notas-digitales-y-los-recordatorios-2026-10), que son los días no hábiles de las Notas Digitales, los emails automáticos, las licencias y Mi espacio). La tarjeta «Feriados y días no laborables de 2026» muestra «Todos» con **28** (los 9 fijos, en gris y sin «Editar», y los 19 de la precarga), Nacionales 8, De Chubut 4, De Comodoro 2 y No laborables 5. El Jueves Santo (2/4) dice «Cae el mismo día que un feriado fijo: no cambia nada»; el 15/6, «Trasladado del miércoles 17/06», y el Día del Empleado Municipal (8/11), «Cae domingo: no cambia ningún día hábil».
   - **2027** en el selector: «Todos» con **21** (los 9 fijos, los 9 de 2027 y los tres que se repiten).
   - «Editar» de uno y **Cancelar**, sin guardar: el modal trae su fecha con el día de la semana, el nombre, el tipo y el pie «Siempre el día entero»; en uno que se repite (por ejemplo, el aniversario), además, «En 2026 no rige» y, debajo de la fecha, «Es la fecha de su primer año (2026): corregirla cambia todos los años. Si solo en 2026 se corrió, marcá «En 2026 no rige».»; mirando 2027, el primer año sigue siendo 2026 y lo demás dice 2027.
   - Nada más cambia: las Notas Digitales, la auditoría y Métricas siguen con los 9 feriados fijos (con esta entrega; desde [Feriados en las Notas Digitales y los recordatorios](#feriados-en-las-notas-digitales-y-los-recordatorios-2026-10), las Notas Digitales, la auditoría, los recordatorios y las licencias cuentan también con estos).

**Si algo sale mal:** subir de nuevo los archivos del backup → Restart. Las tablas nuevas pueden quedar (son aditivas y el código anterior no las usa). Para sacarlas, phpMyAdmin → pegar `database/updates/rollback-feriados.sql` **después** del Restart: borra `feriados_no_rige` y después `feriados`, y **se pierden la precarga y los feriados cargados desde la pestaña** (exportar las dos tablas antes si hace falta conservarlos). Los usuarios y el resto de los datos no se tocan. Para volver a la versión nueva, se corren otra vez las dos migraciones, en su orden.

### Migración: Mi espacio

⚠️ Requisito: las migraciones anteriores aplicadas y el código desplegado hasta los **Feriados** (con `migracion-feriados.sql` y `migracion-feriados-datos.sql` ya corridas): los archivos de esta entrega se armaron sobre ese código y Mi espacio cuenta los días hábiles con la tabla `feriados`. No hay dependencias nuevas de npm, no cambian las variables de entorno y no hace falta ninguna Tarea Cron nueva: el email de vencimiento sale en la corrida de las 8:15. Backup de la base y de los archivos antes de empezar, y fuera del horario de los crons (8:15 y 14:00). El SQL se corre en phpMyAdmin (pestaña **SQL**, con la base del RPAD seleccionada). El orden es: **SQL → subir los archivos → Restart**. La migración va **antes** del código y es obligatoria: Configuración → Licencias pasa a leer `mi_espacio_licencias` (para la insignia "Cargada desde Mi espacio"), y sin la tabla la pestaña Licencias no carga (`GET /api/usuarios/licencias` da error 500).

1. **SQL:** pegar `database/updates/migracion-mi-espacio.sql` → **Continuar**. Crea las seis tablas de Mi espacio, vacías: `mi_espacio_anios`, `mi_espacio_arranque`, `mi_espacio_saldos`, `mi_espacio_licencias`, `mi_espacio_horas_extras` y `mi_espacio_avisos`. No cambia datos ni `usuarios_licencias`, el código anterior sigue funcionando con la estructura nueva (no las lee) y se puede volver a correr. Después, esta consulta tiene que dar **6**:
   ```sql
   SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('mi_espacio_anios', 'mi_espacio_arranque', 'mi_espacio_saldos', 'mi_espacio_licencias', 'mi_espacio_horas_extras', 'mi_espacio_avisos');
   ```
2. **Subir los archivos** (zip con los archivos que cambian y sus carpetas → Cargar → Extraer en la carpeta de la app): los nuevos (`controllers/miEspacioController.js`, `services/licenciasOficialesService.js`, `services/miEspacioReglas.js`, `services/miEspacioResumen.js`, `services/miEspacioDatos.js`, `services/miEspacioPaso.js`, `services/miEspacioAvisos.js`, `public/mi-espacio.html` y `public/js/mi-espacio.js`) y los que cambian (`routes/index.js`, `controllers/licenciasController.js`, `controllers/feriadosController.js`, `controllers/notificacionesController.js`, `services/feriadosReglas.js`, `services/emailTemplates.js`, `public/js/usuarios.js`, `public/js/feriados.js` y las 13 páginas que ya tenían carcasa, que suman "Mi espacio" al menú; `configuracion.html`, además, con la insignia, el aviso azul nuevo y el modal del feriado). Si falta cualquiera de los archivos nuevos del servidor, la app no arranca. Enseguida, **Restart** (Setup Node.js App). No hace falta Run NPM Install.
3. **Verificar** (Ctrl+F5; solo mirar: no cargar licencias ni horas de prueba en la base real):
   - El menú lateral, en **Mi cuenta**, muestra **Mi Perfil** y **Mi espacio**. Mi espacio abre con las pestañas Resumen, Licencias y Horas extras y, a quien tiene el vínculo cargado, le abre "Mis vacaciones y saldos" (se puede cerrar sin guardar); a quien no lo tiene, le dice que lo pida a administración.
   - **Configuración → Licencias** carga como siempre (ninguna lleva todavía la insignia "Cargada desde Mi espacio").
   - **Configuración → Feriados:** el aviso azul dice que estos feriados cuentan solo para Mi espacio (con esta entrega; desde [Feriados en las Notas Digitales y los recordatorios](#feriados-en-las-notas-digitales-y-los-recordatorios-2026-10), dice que son los días no hábiles de las Notas Digitales, los emails automáticos, las licencias y Mi espacio).
   - Correos → Estado, después de la corrida de las 8:15 del día siguiente: sin errores de Mi espacio.

**Si algo sale mal:** subir de nuevo los archivos del backup → Restart. Las tablas nuevas pueden quedar (son aditivas y el código anterior no las usa). Para sacarlas, phpMyAdmin → pegar `database/updates/rollback-mi-espacio.sql` **después** del Restart: borra las seis tablas y **se pierde todo lo cargado en Mi espacio** (exportarlas antes si hace falta conservarlo); las licencias que ya pasaron a Configuración → Licencias quedan allí, sin la insignia (si alguna no tiene que seguir, se anula desde Configuración). Los usuarios y el resto de los datos no se tocan. Si también se deshacen las licencias y las firmas, `rollback-mi-espacio.sql` va **antes** que `rollback-licencias-firmas.sql`. Para volver a la versión nueva, se corre otra vez la migración.

### Migración: La agenda de Mi espacio

⚠️ Requisito: las migraciones anteriores aplicadas y el código desplegado hasta **Mi espacio** (licencias y horas extras), con `migracion-mi-espacio.sql` ya corrida: los archivos de esta entrega se armaron sobre ese código. No hay dependencias nuevas de npm y no cambian las variables de entorno, pero **hace falta una Tarea Cron nueva, cada media hora**, para los recordatorios (ver [Configurar Cron Job](#configurar-cron-job-notificaciones-automáticas)). Backup de la base y de los archivos antes de empezar, y fuera del horario de los crons (8:15, 14:00 y, cuando ya esté la tarea nueva, las medias horas: por ejemplo, a las 10:10). El SQL se corre en phpMyAdmin (pestaña **SQL**, con la base del RPAD seleccionada). El orden es: **SQL → subir los archivos → Restart → probar la URL del cron → crear la Tarea Cron**. La migración va **después** de `migracion-mi-espacio.sql` y **antes** del código: sin las tablas, la pestaña Agenda no carga, la corrida de los recordatorios termina con errores y Correos → Estado avisa que no la pudo leer (lo demás, también el resto de Mi espacio, sigue funcionando).

1. **SQL:** pegar `database/updates/migracion-mi-espacio-agenda.sql` → **Continuar**. Crea las cuatro tablas de la agenda, vacías: `mi_espacio_eventos`, `mi_espacio_evento_personas`, `mi_espacio_evento_envios` (con la columna generada `recordatorio_unico` y una clave única que vale solo para los recordatorios: así un recordatorio no sale dos veces, y una invitación, un cambio o una cancelación sí se pueden repetir) y `mi_espacio_eventos_corridas`. No cambia datos, el código anterior sigue funcionando con la estructura nueva (no las lee) y se puede volver a correr. **Si da error, no subir el código.** Después, esta consulta tiene que dar **4**:
   ```sql
   SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('mi_espacio_eventos', 'mi_espacio_evento_personas', 'mi_espacio_evento_envios', 'mi_espacio_eventos_corridas');
   ```
2. **Subir los archivos** (zip con los archivos que cambian y sus carpetas → Cargar → Extraer en la carpeta de la app): los nuevos (`controllers/miEspacioEventosController.js`, `services/miEspacioEventosReglas.js`, `services/miEspacioEventosDatos.js`, `services/miEspacioEventosEmails.js` y `services/miEspacioEventosCorrida.js`) y los que cambian (`routes/index.js`, `controllers/miEspacioController.js`, `controllers/notificacionesController.js`, `controllers/notasDigitalesController.js`, `services/emailTemplates.js`, `services/notasDigitales.js`, `services/proyectosReglas.js`, `public/mi-espacio.html`, `public/js/mi-espacio.js`, `public/correos.html` y `public/js/correos.js`). `database/schema.sql` también cambia, pero no se corre: es la estructura completa de una instalación nueva. Si falta cualquiera de los archivos nuevos del servidor, la app no arranca. Enseguida, **Restart** (Setup Node.js App). No hace falta Run NPM Install.
3. **Probar la URL del cron** en el navegador: `https://tu-dominio.com/api/cron/eventos?secret=TU_CRON_SECRET` responde un JSON con `"success":true` («Recordatorios enviados: 0.» en un día hábil; «Hoy no es día hábil: no se mandan recordatorios.» un sábado, un domingo o un feriado). Un 403 quiere decir que la clave no es la de `CRON_SECRET`.
4. **Crear la Tarea Cron** (WHM o cPanel → Tareas Cron): Minuto `*/30`, Hora `*`, Día `*`, Mes `*`, Día semana `*` y el comando `curl -s "https://tu-dominio.com/api/cron/eventos?secret=TU_CRON_SECRET" > /dev/null`. Las de las 8:15 y las 14:00 no se tocan.
5. **Verificar** (Ctrl+F5; solo mirar: un evento compartido de prueba mandaría invitaciones de verdad):
   - Mi espacio abre con cuatro pestañas; **Agenda** muestra el mes y los próximos, con las licencias propias, los feriados y, para administración, los compañeros que no están, y "Nuevo evento" se ve también a quien no tiene la modalidad cargada.
   - **Correos → Estado**, pasada la media hora siguiente: «Recordatorios de la agenda: última corrida hoy a las …», sin alertas de la agenda. Si en un día hábil no hay ninguna corrida, o la última fue hace más de una hora, una alerta roja dice que los recordatorios no corren: hay que revisar la Tarea Cron.

**Si algo sale mal:** borrar la Tarea Cron de `/api/cron/eventos` (el código anterior no tiene esa ruta) y subir de nuevo los archivos del backup → Restart. Las tablas nuevas pueden quedar (son aditivas y el código anterior no las usa). Para sacarlas, phpMyAdmin → pegar `database/updates/rollback-mi-espacio-agenda.sql` **después** del Restart: borra las cuatro tablas, en el orden inverso, y **se pierden los eventos, con quién se compartió cada uno, los recordatorios apagados, el registro de los emails enviados y la última corrida** (exportarlas antes si hace falta conservarlos). Lo demás de Mi espacio (licencias, horas extras y saldo inicial), los usuarios y el resto de los datos no se tocan. Si también se deshace Mi espacio (licencias y horas extras), `rollback-mi-espacio-agenda.sql` va **antes** que `rollback-mi-espacio.sql`. Para volver a la versión nueva, se corre otra vez la migración.

### Migración: La planilla de horas extras de contrato

⚠️ Requisito: las migraciones anteriores aplicadas y el código desplegado hasta **la nota de licencia en Word de Mi espacio** (que no tiene SQL), con `migracion-mi-espacio-agenda.sql` ya corrida: los archivos de esta entrega se armaron sobre ese código. No hay dependencias nuevas de npm, no cambian las variables de entorno y no hace falta ninguna Tarea Cron nueva. Backup de la base y de los archivos antes de empezar, y fuera del horario de los crons (8:15, 14:00 y las medias horas: por ejemplo, a las 10:10). Los SQL se corren en phpMyAdmin (pestaña **SQL**, con la base del RPAD seleccionada). El orden es: **consulta previa → SQL → subir los archivos → Restart**. La migración va **después** de `migracion-mi-espacio-agenda.sql` y **antes** del código, y es obligatoria: sin la tabla nueva, Mi espacio entero da error para todos (también a planta) y el email de vencimiento de la corrida de las 8:15 anota el error.

1. **Consulta previa:** pegar esta consulta (está también en la cabecera de `database/updates/migracion-mi-espacio-horas.sql`) → **Continuar**. Tiene que dar **0**: ninguna persona de contrato con horas extras cargadas en el modal de siempre. **Si no da 0, no seguir:** con la versión nueva, las horas extras de contrato salen solo de la planilla, así que esas horas dejarían de contar, y hay que decidir antes qué hacer con ellas.
   ```sql
   SELECT COUNT(*) FROM mi_espacio_horas_extras h JOIN usuarios u ON u.id = h.usuario_id WHERE h.activo = 1 AND u.vinculo = 'contrato';
   ```
2. **SQL:** pegar `database/updates/migracion-mi-espacio-horas.sql` → **Continuar**. Crea la tabla `mi_espacio_salidas`, vacía: una fila por persona y día, con la hora de salida y, si se cargó, la de entrada (las horas no se guardan: se calculan con los feriados del momento). No cambia datos ni `mi_espacio_horas_extras` (las horas extras de planta), el código anterior sigue funcionando con la estructura nueva (no la lee) y se puede volver a correr. **Si da error, no subir el código.** Después, esta consulta tiene que dar **1**:
   ```sql
   SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'mi_espacio_salidas';
   ```
3. **Subir los archivos** (zip con los archivos que cambian y sus carpetas → Cargar → Extraer en la carpeta de la app): `routes/index.js`, `controllers/miEspacioController.js`, `services/miEspacioReglas.js`, `services/miEspacioResumen.js`, `services/miEspacioDatos.js`, `public/mi-espacio.html` y `public/js/mi-espacio.js`. No hay archivos nuevos del servidor. `database/schema.sql` también cambia, pero no se corre: es la estructura completa de una instalación nueva. Enseguida, **Restart** (Setup Node.js App). No hace falta Run NPM Install.
4. **Verificar** (Ctrl+F5; solo mirar: no cargar horas de prueba en la base real):
   - **Mi espacio** abre como siempre (Resumen, Licencias, Horas extras y Agenda), para una persona de planta y para una de contrato.
   - Con una persona de **contrato**, "Cargar horas extras" (el del encabezado o el de la pestaña Horas extras) abre la **planilla del mes en curso**: el mes con sus flechas, la banda celeste con lo que suma el mes, "Cómo se cuentan las horas" y un día por fila, con los feriados marcados. Cerrarla con **Cancelar**, sin guardar.
   - Con una persona de **planta**, "Cargar horas extras" sigue abriendo "Cargar horas extras al 100%", como siempre.
   - **Configuración → Licencias** carga como siempre.
   - Correos → Estado, después de la corrida de las 8:15 del día siguiente: sin errores de Mi espacio.

**Si algo sale mal:** subir de nuevo los archivos del backup → Restart. La tabla nueva puede quedar (es aditiva y el código anterior no la usa). Para sacarla, phpMyAdmin → pegar `database/updates/rollback-mi-espacio-horas.sql` **después** del Restart: borra `mi_espacio_salidas` y **se pierde lo cargado en la planilla** (exportarla antes si hace falta conservarlo). Con el código anterior, las horas extras de contrato vuelven a salir de `mi_espacio_horas_extras`, que no se toca: lo cargado en la planilla no pasa allí y deja de contar. Lo demás de Mi espacio, los usuarios y el resto de los datos no se tocan. Si también se deshace la agenda de Mi espacio, `rollback-mi-espacio-horas.sql` va **antes** que `rollback-mi-espacio-agenda.sql`. Para volver a la versión nueva, se corre otra vez la consulta previa y después la migración.

### Migración: El evento Personal (Público) de la agenda

⚠️ Requisito: las migraciones anteriores aplicadas y el código desplegado hasta [Feriados en Métricas, el Ciclo de vida del dato y la Agenda de pedidos](#feriados-en-métricas-el-ciclo-de-vida-del-dato-y-la-agenda-de-pedidos-2026-10) (que no tiene SQL), con `migracion-mi-espacio-horas.sql` ya corrida: los archivos de esta entrega se armaron sobre ese código (en el código fuente de las páginas, `reportes.html` pide `reportes.js?v=20261208` y `mi-espacio.html`, `mi-espacio.js?v=20261217`). No hay dependencias nuevas de npm, no cambian las variables de entorno y no hace falta ninguna Tarea Cron nueva. Backup de la base y de los archivos antes de empezar, y fuera del horario de los crons (8:15, 14:00 y las medias horas: por ejemplo, a las 10:10). Los SQL se corren en phpMyAdmin (pestaña **SQL**, con la base del RPAD seleccionada). El orden es: **SQL → subir los archivos → Restart → SQL privado (si el kit lo trae)**. La migración va **después** de `migracion-mi-espacio-horas.sql` y **antes** del código, y es obligatoria: sin las columnas nuevas, la pestaña Agenda no carga, no se puede guardar ningún evento, la corrida de los recordatorios termina con errores (Correos → Estado lo marca) y "Hoy y mañana" del Resumen sale sin los eventos (lo demás de Mi espacio sigue funcionando).

1. **SQL:** pegar `database/updates/migracion-mi-espacio-evento-publico.sql` → **Continuar**. Suma a `mi_espacio_eventos` tres columnas (`publico`, `publico_todos` y `texto_publico`; los eventos que ya están quedan como estaban, con 0, 0 y NULL) y crea la tabla `mi_espacio_evento_vistas`, vacía (a quién se le muestra un Personal (Público) con personas elegidas). No cambia datos, el código anterior sigue funcionando con la estructura nueva (no la lee) y se puede volver a correr. **Si da error, no subir el código.** Después, esta consulta tiene que dar **4**:
   ```sql
   SELECT (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'mi_espacio_eventos' AND column_name IN ('publico', 'publico_todos', 'texto_publico')) + (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'mi_espacio_evento_vistas') AS total;
   ```
2. **Subir los archivos** (zip con los archivos que cambian y sus carpetas → Cargar → Extraer en la carpeta de la app): `routes/index.js`, `controllers/miEspacioController.js`, `controllers/miEspacioEventosController.js`, `services/miEspacioDatos.js`, `services/miEspacioEventosDatos.js`, `services/miEspacioEventosReglas.js`, `public/mi-espacio.html` y `public/js/mi-espacio.js`. No hay archivos nuevos del servidor. `database/schema.sql` también cambia, pero no se corre: es la estructura completa de una instalación nueva. Enseguida, **Restart** (Setup Node.js App). No hace falta Run NPM Install.
3. **SQL privado (solo si el kit lo trae):** lo que nombra a una persona no se versiona (va en `database/privado/`). Si el kit trae `database/privado/mi-espacio-evento-publico-datos.sql` (convierte al tipo nuevo, en el lugar, un evento real cargado como compartido), pegarlo → **Continuar** **después del Restart**, y mirar la verificación del final, como dicen las instrucciones del kit.
4. **Verificar** (Ctrl+F5; solo mirar: un Laboral de prueba mandaría invitaciones de verdad):
   - Mi espacio → **Agenda** muestra la leyenda nueva ("Solo vos", "Tuyos, a la vista", "Personales de otros", "Laborales" —solo a administración—, "Tus licencias y francos", "Feriados" y "Compañeros que no están" —solo a administración—), y "Nuevo evento" tiene **Tipo de evento**: Personal (Privado), Personal (Público) y, para administración, Laboral. Cerrarlo con **Cancelar**, sin guardar.
   - **Correos → Estado**, pasada la media hora siguiente: «Recordatorios de la agenda: última corrida hoy a las …», sin alertas de la agenda.

**Si algo sale mal:** subir de nuevo los archivos del backup → Restart. Las columnas y la tabla nuevas pueden quedar (son aditivas y el código anterior no las usa: un Personal (Público) se ve como un evento personal de quien lo creó). Para sacarlas, primero, si se corrió el SQL privado, su vuelta atrás (`database/privado/rollback-mi-espacio-evento-publico-datos.sql`, que viene en el kit: después ya no se puede correr); después, phpMyAdmin → pegar `database/updates/rollback-mi-espacio-evento-publico.sql` **después** del Restart: borra la tabla y las tres columnas, y los Públicos quedan como eventos personales de quien los creó (**se pierden el texto que veían los demás y a quién se le mostraba cada uno**). Los usuarios, lo demás de la agenda y el resto de los datos no se tocan. **Si también se deshace la agenda de Mi espacio, `rollback-mi-espacio-agenda.sql` va después de este:** solo, con esta migración puesta, falla a mitad de camino (ERROR 1451, después de borrar tres de sus cuatro tablas); si pasó, correr `rollback-mi-espacio-evento-publico.sql` y repetir el de la agenda. Para volver a la versión nueva, se corre otra vez la migración.

### Migración: Sumar las horas de un día al mes anterior

⚠️ Requisito: las migraciones anteriores aplicadas y el código desplegado hasta **Gestión de Datasets sin el prefijo `ad-`** (que no tiene SQL; ver [Falta un botón o una parte de una página](#falta-un-botón-o-una-parte-de-una-página)), con `migracion-mi-espacio-evento-publico.sql` ya corrida: los archivos de esta entrega se armaron sobre ese código (en el código fuente de las páginas, `mi-espacio.html` pide `mi-espacio.js?v=20261218` y `admin.html`, `admin.js?v=20261128`). No hay dependencias nuevas de npm, no cambian las variables de entorno y no hace falta ninguna Tarea Cron nueva. Backup de la base y de los archivos antes de empezar, y fuera del horario de los crons (8:15, 14:00 y las medias horas: por ejemplo, a las 10:10). Los SQL se corren en phpMyAdmin (pestaña **SQL**, con la base del RPAD seleccionada). El orden es: **SQL → subir los archivos → Restart**. La migración va **después** de `migracion-mi-espacio-horas.sql` y **antes** del código, y es obligatoria: el código nuevo lee la columna cada vez que lee lo cargado de una persona, así que sin ella Mi espacio entero da error para todos (también a planta) y el email de vencimiento de la corrida de las 8:15 anota el error.

1. **SQL:** pegar `database/updates/migracion-mi-espacio-horas-mes-anterior.sql` → **Continuar**. Suma a `mi_espacio_salidas` la columna `al_mes_anterior` (el tilde "Sumar a {mes anterior}" de cada día), después de `nota`; lo ya cargado queda en 0, sin tildar, así que nada cambia hasta que alguien tilde. No cambia datos, el código anterior sigue funcionando con la estructura nueva (no la lee) y se puede volver a correr. **Si da error, no subir el código.** Después, esta consulta tiene que dar **1** (al final del SQL va también, comentado, un `SHOW COLUMNS`, que tiene que dar 1 fila):
   ```sql
   SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'mi_espacio_salidas' AND column_name = 'al_mes_anterior';
   ```
2. **Subir los archivos** (zip con los archivos que cambian y sus carpetas → Cargar → Extraer en la carpeta de la app): `controllers/miEspacioController.js`, `services/miEspacioDatos.js`, `services/miEspacioNota.js`, `services/miEspacioReglas.js`, `services/miEspacioResumen.js`, `public/mi-espacio.html` y `public/js/mi-espacio.js`. No hay archivos nuevos del servidor. `database/schema.sql` también cambia, pero no se corre: es la estructura completa de una instalación nueva. Enseguida, **Restart** (Setup Node.js App). No hace falta Run NPM Install.
3. **Verificar** (Ctrl+F5; solo mirar: no tildar ni guardar nada en la base real):
   - **Mi espacio** abre como siempre (Resumen, Licencias, Horas extras y Agenda), para una persona de planta y para una de contrato.
   - Con una persona de **contrato**, "Cargar horas extras" abre la planilla del mes y cada día que tiene una salida muestra el tilde **"Sumar a {mes anterior}"** (el mes anterior al de la planilla, en minúscula), sin tildar; "Cómo se cuentan las horas" suma el renglón del tilde. Cerrarla con **Cancelar**, sin guardar. La tabla de la pestaña Horas extras sigue con los mismos números (un mes con salidas que no suman horas ahora tiene su fila, con 0 h).
   - Con una persona de **planta**, "Cargar horas extras" sigue abriendo "Cargar horas extras al 100%", como siempre.
   - Correos → Estado, después de la corrida de las 8:15 del día siguiente: sin errores de Mi espacio.

**Si algo sale mal:** subir de nuevo los archivos del backup → Restart. La columna nueva puede quedar (es aditiva y el código anterior no la usa: lo que guarda queda sin tildar). Para sacarla, phpMyAdmin → pegar `database/updates/rollback-mi-espacio-horas-mes-anterior.sql` **después** del Restart: borra la columna; las salidas quedan, con sus horas, pero **se pierde qué días estaban tildados** y sus horas vuelven a su mes (un uso de horas a favor que se apoyaba en ellas puede quedar con el aviso ámbar de lo que falta en el Resumen, sin frenar nada; exportar la tabla antes si hace falta conservar las marcas). Lo demás de Mi espacio, los usuarios y el resto de los datos no se tocan. Si también se deshace la planilla de horas extras de contrato, `rollback-mi-espacio-horas-mes-anterior.sql` va **antes** que `rollback-mi-espacio-horas.sql`. Para volver a la versión nueva, se corre otra vez la migración.

### Migración: Los días restituidos

⚠️ Requisito: las migraciones anteriores aplicadas y el código desplegado hasta [Sumar las horas de un día al mes anterior](#mi-espacio-sumar-las-horas-de-un-día-al-mes-anterior-2026-10), con `migracion-mi-espacio-horas-mes-anterior.sql` ya corrida: los archivos de esta entrega se armaron sobre ese código (en el código fuente de las páginas, `mi-espacio.html` pide `mi-espacio.js?v=20261219` y `configuracion.html`, `feriados.js?v=20261209`). No hay dependencias nuevas de npm, no cambian las variables de entorno y no hace falta ninguna Tarea Cron nueva: los emails de los días para restituir salen en la corrida de las 8:15. Backup de la base y de los archivos antes de empezar, y fuera del horario de los crons (8:15, 14:00 y las medias horas: por ejemplo, a las 10:10). El SQL se corre en phpMyAdmin (pestaña **SQL**, con la base del RPAD seleccionada). El orden es: **SQL → subir los archivos → Restart**. La migración va **después** de `migracion-mi-espacio-horas-mes-anterior.sql` y **antes** del código, y es obligatoria: el código nuevo lee las dos tablas cada vez que lee lo cargado de una persona, así que sin ellas Mi espacio entero da error para todos y el email de vencimiento de la corrida de las 8:15 anota el error; y, como un feriado saca la foto en su misma transacción, la pestaña Feriados de Configuración no puede corregir ningún feriado, ni cargar uno que caiga en unas vacaciones ya cargadas. **Tiene que estar antes de los asuetos de fin de año** (se declaran por decreto, se suelen cargar a mediados de diciembre y no vienen en la precarga): los feriados cargados antes de esta versión no dejan días por restituir.

1. **SQL:** pegar `database/updates/migracion-mi-espacio-restituciones.sql` → **Continuar**. Suma el tipo "Días restituidos" (`'restituidos'`) a las licencias de Mi espacio y crea dos tablas, vacías: `mi_espacio_restituciones` (los pedidos) y `mi_espacio_restituibles` (la foto). No carga datos (los feriados ya cargados no dejan días por restituir), el código anterior sigue funcionando con la estructura nueva (no la lee y nunca guarda el tipo nuevo) y se puede volver a correr. **Si da error, no subir el código.** Después, esta consulta tiene que dar **2** (al final del SQL van también, comentados, un `SHOW TABLES`, que tiene que dar 2 filas, y un `SHOW COLUMNS` del tipo, que tiene que terminar en `'restituidos'`):
   ```sql
   SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('mi_espacio_restituciones', 'mi_espacio_restituibles');
   ```
2. **Subir los archivos** (zip con los archivos que cambian y sus carpetas → Cargar → Extraer en la carpeta de la app): el nuevo, `services/miEspacioRestituciones.js`, y los que cambian, `routes/index.js`, `controllers/feriadosController.js`, `controllers/miEspacioController.js`, `services/emailTemplates.js`, `services/feriadosReglas.js`, `services/miEspacioAvisos.js`, `services/miEspacioDatos.js`, `services/miEspacioEventosReglas.js`, `services/miEspacioNota.js`, `services/miEspacioPaso.js`, `services/miEspacioReglas.js`, `services/miEspacioResumen.js`, `public/mi-espacio.html`, `public/js/mi-espacio.js`, `public/configuracion.html` y `public/js/feriados.js`. Si falta el archivo nuevo del servidor, la app no arranca. `database/schema.sql` también cambia, pero no se corre: es la estructura completa de una instalación nueva. Enseguida, **Restart** (Setup Node.js App). No hace falta Run NPM Install.
3. **Verificar** (Ctrl+F5; solo mirar: no cargar feriados ni licencias de prueba en la base real):
   - **Mi espacio** abre como siempre (Resumen, Licencias, Horas extras y Agenda), para una persona de planta y para una de contrato.
   - **Configuración → Feriados:** "Nuevo feriado", con una fecha dentro de unas vacaciones cargadas en Mi espacio, si hay alguna (al desplegar, en producción todavía no hay), dice debajo de la fecha que en esas vacaciones ese día queda para restituir con nota y hasta cuándo. Cerrarlo con **Cancelar**, **sin guardar**.
   - Correos → Estado, después de la corrida de las 8:15 del día siguiente: sin errores de Mi espacio.

**Si algo sale mal:** subir de nuevo los archivos del backup → Restart. Las tablas y el tipo nuevos pueden quedar (son aditivos y el código anterior no los usa). Para sacarlos, phpMyAdmin → pegar `database/updates/rollback-mi-espacio-restituciones.sql` **después** del Restart: las cargas de días restituidos pasan a vacaciones (siguen en Mi espacio y, las que pasaron, en Configuración → Licencias, pero en Mi espacio pasan a descontar de las licencias y puede aparecer el aviso ámbar de lo que falta, sin frenar nada), se borran las dos tablas, primero la foto, y el tipo vuelve a sus nueve valores: **se pierden los pedidos de restitución y la foto** (los días que habían vuelto a una licencia con un pedido dejan de sumar y las vacaciones vuelven a contar sus días con los feriados de hoy, como antes; exportar las dos tablas antes si hace falta conservarlos). Los usuarios, los feriados, lo demás de Mi espacio y el resto de los datos no se tocan. Si también se deshace "Sumar a {mes anterior}", `rollback-mi-espacio-restituciones.sql` va **antes** que `rollback-mi-espacio-horas-mes-anterior.sql`. **Mientras esté esta migración, `rollback-mi-espacio.sql` y `rollback-feriados.sql` ya no se pueden correr solos:** fallan a mitad de camino y dejan la base a medias, así que este va antes que ellos. Para volver a la versión nueva, se corre otra vez la migración.

### Migración: Las horas acumuladas de contrato

⚠️ Requisito: las migraciones anteriores aplicadas y el código desplegado hasta [Los días que restituye un asueto](#mi-espacio-los-días-que-restituye-un-asueto-2026-11), con `migracion-mi-espacio-restituciones.sql` ya corrida: los archivos de esta entrega se armaron sobre ese código (en el código fuente de las páginas, `mi-espacio.html` pide `mi-espacio.js?v=20261220`). No hay dependencias nuevas de npm, no cambian las variables de entorno y no hace falta ninguna Tarea Cron nueva. Backup de la base y de los archivos antes de empezar, y fuera del horario de los crons (8:15, 14:00 y las medias horas: por ejemplo, a las 10:10). El SQL se corre en phpMyAdmin (pestaña **SQL**, con la base del RPAD seleccionada). El orden es: **SQL → subir los archivos → Restart**. La migración va **después** de `migracion-mi-espacio-restituciones.sql` y **antes** del código, y es obligatoria: el código nuevo lee la columna cada vez que lee lo cargado de una persona, así que sin ella Mi espacio entero da error para todos (también a planta) y el email de vencimiento de la corrida de las 8:15 anota el error.

1. **SQL:** pegar `database/updates/migracion-mi-espacio-horas-acumuladas.sql` → **Continuar**. Suma a `mi_espacio_licencias` la columna `horas_acumuladas` (en unas horas a favor de contrato, cuántas de sus horas salen de las horas acumuladas), después de `horas`; lo ya cargado queda vacío, todo del mes, así que nada cambia hasta que alguien cargue unas horas acumuladas. No cambia datos, el código anterior sigue funcionando con la estructura nueva (no la lee) y se puede volver a correr. **Si da error, no subir el código.** Después, esta consulta tiene que dar **1** (al final del SQL va también, comentado, un `SHOW COLUMNS`, que tiene que dar 1 fila):
   ```sql
   SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'mi_espacio_licencias' AND column_name = 'horas_acumuladas';
   ```
2. **Subir los archivos** (zip con los archivos que cambian y sus carpetas → Cargar → Extraer en la carpeta de la app): `routes/index.js`, `controllers/miEspacioController.js`, `services/miEspacioDatos.js`, `services/miEspacioNota.js`, `services/miEspacioReglas.js`, `services/miEspacioResumen.js`, `public/mi-espacio.html` y `public/js/mi-espacio.js`. No hay archivos nuevos del servidor. `database/schema.sql` también cambia, pero no se corre: es la estructura completa de una instalación nueva. Enseguida, **Restart** (Setup Node.js App). No hace falta Run NPM Install.
3. **Verificar** (Ctrl+F5; solo mirar: no cargar licencias ni guardar nada en la base real):
   - **Mi espacio** abre como siempre (Resumen, Licencias, Horas extras y Agenda), para una persona de planta y para una de contrato.
   - Con una persona de **contrato**, la pestaña Horas extras muestra la tarjeta **"Horas acumuladas"** (con el total, de qué meses quedan y "Usar horas acumuladas", o "No tenés horas acumuladas."), y "Cargar licencia" → "Horas a favor", si tiene acumuladas, muestra los dos campos ("De {mes}" y "Acumuladas") con el total debajo. Cerrarlo con **Cancelar**, sin guardar.
   - Con una persona de **planta**, la pestaña Horas extras y "Registrar un uso autorizado" siguen como siempre.
   - Correos → Estado, después de la corrida de las 8:15 del día siguiente: sin errores de Mi espacio.

**Si algo sale mal:** subir de nuevo los archivos del backup → Restart. La columna nueva puede quedar (es aditiva y el código anterior no la usa). Para sacarla, phpMyAdmin → pegar `database/updates/rollback-mi-espacio-horas-acumuladas.sql` **después** del Restart: borra la columna; las licencias quedan, con sus horas, pero **se pierde qué parte de cada día era acumulada**: esas cargas cuentan enteras contra su mes y pueden quedar con el aviso ámbar de lo que falta en el Resumen, sin frenar nada (exportar la tabla antes si hace falta conservar esa parte). Lo demás de Mi espacio, los usuarios y el resto de los datos no se tocan. Si también se deshacen los días restituidos, `rollback-mi-espacio-horas-acumuladas.sql` va **antes** que `rollback-mi-espacio-restituciones.sql`. Para volver a la versión nueva, se corre otra vez la migración.

### Migración: La firma digital de las Notas Digitales

⚠️ Requisito: las migraciones anteriores aplicadas y el código desplegado hasta la entrega anterior. Sin dependencias nuevas de npm ni variables de entorno nuevas.

1. **SQL:** pegar `database/updates/migracion-notas-firma-digital.sql` → **Continuar**, **antes** de subir el código. Suma a `notas_digitales` las columnas de la firma y a la configuración el interruptor, apagado. Se puede repetir. Sin ellas, las Notas Digitales no se generan. Verificación:
   ```sql
   SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'notas_digitales' AND column_name IN ('espera_firma', 'pdf_firmado', 'firmado_por', 'firmado_at', 'firma_subida_por');
   ```
   Tiene que dar 5.
2. **Subir los archivos** (lo dice el kit) → **Restart**, fuera del horario de los crons.
3. **Mover la Tarea Cron** de `/api/cron/notificaciones` de las 8:15 a las 8:05 (fuera de las 8:00–8:15: ver [Configurar Cron Job](#configurar-cron-job-notificaciones-automáticas)).
4. **Verificar** (Ctrl+F5; solo mirar): Correos → Estado muestra «Firma digital de las notas», desactivada, y el día siguiente la última corrida, sin errores. **El interruptor queda apagado** hasta que se quiera probar.

**Si algo sale mal:** subir de nuevo los archivos del backup → Restart, y volver la Tarea Cron a las 8:15. Las columnas pueden quedar (el código anterior no las usa). Para sacarlas, `database/updates/rollback-notas-firma-digital.sql` **después** del Restart: se pierden las copias firmadas (las notas que ya salieron quedan como enviadas, con su PDF sin firmar en el Libro).

### Migración desde v1.4.0 a v1.5.0

⚠️ Requisito: Ejecutar esto si su sistema está en la versión 1.4.0.

Si ya tenés la versión 1.4.0 instalada, importar el script ubicado en /database/updates/migracion-v1.4.0-v1.5.0.sql 

### Migración desde v1.3.0 a v1.4.0

⚠️ Requisito: Ejecutar esto si su sistema está en la versión 1.3.0.

Si ya tenés la versión 1.3.0 instalada, importar el script ubicado en /database/updates/migracion-v1.3.0-v1.4.0.sql 

### Migración desde v1.2.0 a v1.3.0

⚠️ Requisito: Ejecutar esto si su sistema está en la versión 1.2.0.

Si ya tenés la versión 1.2.0 instalada, importar el script ubicado en /database/updates/migracion-v1.2.0-v1.3.0.sql 

### Migración desde v1.0.0 a v1.2.0

Si tenés la versión 1.0.0, ejecutar primero:

```sql
ALTER TABLE `datasets` 
ADD COLUMN `tipo_gestion` ENUM('interna', 'externa') NOT NULL DEFAULT 'externa'
AFTER `observaciones`;
```

Y luego ejecutar la migración de v1.2.0 a v1.3.0.

---

## Instalación en cPanel

### 1. Subir archivos

Subir la carpeta `rpad/` al directorio home:
```
/home/TU_USUARIO/rpad/
```

> ⚠️ **NO en public_html**. Debe estar en el directorio home del usuario.

### 2. Configurar variables de entorno

Copiar `.env.example` a `.env` y completar:
```bash
cp .env.example .env
```

Editar `.env`:
```
# Base de datos
DB_HOST=localhost
DB_USER=tu_usuario_mysql
DB_PASSWORD=tu_password
DB_NAME=tu_base_de_datos

# Seguridad
JWT_SECRET=una_clave_secreta_larga
CRON_SECRET=clave_para_cron_job

# Servidor
PORT=3001
CORS_ORIGIN=https://tu-dominio.com

# SMTP (para notificaciones)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=tu_cuenta@gmail.com
SMTP_PASS=xxxx-xxxx-xxxx-xxxx
```

> **Nota sobre SMTP:** Si el hosting bloquea conexiones SMTP salientes (error ECONNREFUSED), usar Gmail con [contraseña de aplicación](https://myaccount.google.com/apppasswords).

### 3. Configurar Node.js App en cPanel

1. Ir a **Setup Node.js App**
2. Click en **Create Application**
3. Configurar:
   - **Node.js version**: 22.x (o la más reciente disponible)
   - **Application mode**: Production
   - **Application root**: `rpad`
   - **Application URL**: Seleccionar dominio/subdominio
   - **Application startup file**: `app.js`
4. Click **Create**

### 4. Instalar dependencias

Desde la terminal virtual de la app en cPanel:
```bash
npm install
```

### 5. Configurar variables de entorno en cPanel

En la sección **Environment variables** de la app, agregar cada variable del `.env`.

### 6. Crear usuario administrador

```bash
npm run setup-admin
```

### 7. Iniciar la aplicación

Click en **Restart** en el panel de Node.js App.

### 8. Verificar funcionamiento

```
https://tu-dominio.com/api/health
```

Respuesta esperada:
```json
{"status":"ok","timestamp":"...","service":"RPAD API"}
```

---

## Configurar Cron Job (Notificaciones automáticas)

### 1. Verificar que funciona manualmente

```
https://tu-dominio.com/api/cron/notificaciones?secret=TU_CRON_SECRET
https://tu-dominio.com/api/cron/cambios-pendientes?secret=TU_CRON_SECRET
https://tu-dominio.com/api/cron/eventos?secret=TU_CRON_SECRET
```

Cada una responde un JSON. La de los recordatorios de la agenda (`/api/cron/eventos`) dice `"success":true` con «Recordatorios enviados: N.» en un día hábil o «Hoy no es día hábil: no se mandan recordatorios.».

### 2. Configurar en cPanel → Tareas Cron

| Minuto | Hora | Día | Mes | Día semana | Comando |
|--------|------|-----|-----|------------|---------|
| 5 | 8 | * | * | * | `curl -s "https://tu-dominio.com/api/cron/notificaciones?secret=TU_CRON_SECRET" > /dev/null` |
| 0 | 14 | * | * | * | `curl -s "https://tu-dominio.com/api/cron/cambios-pendientes?secret=TU_CRON_SECRET" > /dev/null` |
| */30 | * | * | * | * | `curl -s "https://tu-dominio.com/api/cron/eventos?secret=TU_CRON_SECRET" > /dev/null` |

Las tres corren todos los días: cPanel no conoce los feriados y el sistema decide. **Todos los recordatorios automáticos salen solo en días hábiles**: de lunes a viernes, sin los feriados nacionales de fecha fija (01/01, 24/03, 02/04, 01/05, 25/05, 20/06, 09/07, 08/12 y 25/12) ni los de la pestaña Feriados de Configuración (el Carnaval, Semana Santa, los trasladables, los de Chubut, los de Comodoro y los no laborables). Nada se pierde: lo que tocaba en uno de esos días sale en un día hábil (las notas y los recordatorios, el siguiente; el email de los 40 días a las áreas se adelanta al anterior, como siempre), y Correos → Estado anuncia cada fecha con los mismos feriados. Si la pestaña Feriados no se pudiera leer, las corridas de las 8:15 y de las 14:00 siguen con los 9 fijos, lo anotan en la última corrida y Correos → Estado lo muestra en rojo; el aviso de vencimiento de Mi espacio no manda nada ese día, y los recordatorios de la agenda, nada en esa corrida (la siguiente, media hora después, lo vuelve a intentar). Métricas, el Ciclo de vida del dato, la foto del 31/12 y la Agenda de pedidos cuentan con los mismos feriados y, si la pestaña Feriados no se pudiera leer, no siguen con los 9 fijos: la foto no se saca ese día (la corrida lo anota y la del día siguiente la vuelve a intentar), y Métricas, el Ciclo de vida y Datos para completar del año en curso (o de un año cerrado todavía sin foto) y la Agenda de pedidos dan error hasta que se pueda leer.

Si se cambia el horario de una tarea existente, hacerlo fuera de las 8:00–8:15 y de las 13:00–14:00: editada en ese intervalo, la tarea puede correr dos veces ese día y repetir los emails. La de los recordatorios de la agenda se puede editar a cualquier hora: un recordatorio nunca sale dos veces.

El de las **8:05** (hasta la firma digital, a las 8:15) envía el aviso directo a las áreas y las **Notas Digitales** (con la [firma digital](#firma-digital-de-las-notas-digitales) prendida, las notas esperan hasta las 14:00):

- **Aviso a las áreas**: email a las áreas de gestión externa 40 días antes del vencimiento (sin los datasets con "Requiere nota DGMIT" en "No": ese email anticipa una nota formal que no les llega). Cada día hábil avisa también lo que vence 40 días después de los días no hábiles que siguen (un viernes avisa lo del viernes, el sábado y el domingo): se anticipa, nunca se atrasa.
- **Aviso**: gestión interna 60 días antes del vencimiento y gestión externa 40 días antes, junto con los demás datasets de esa gestión que vencen el mismo mes. Informa **solo datasets a vencer** (todavía no vencidos) y se envía con dos PDF: la nota y el **anexo** (una hoja A4 por dataset).
- **Reiteración**: primer día hábil de enero, marzo, mayo, julio, septiembre y noviembre, para los datasets avisados hace 20 días o más que siguen pendientes y para los vencidos que nunca tuvieron aviso (con "Sin aviso previo"). Se envía con dos PDF: la nota y el **anexo** (una hoja A4 por dataset, la del Seguimiento de ese dataset). Si el anexo no se puede generar, la reiteración no sale y se reintenta en la próxima corrida de ese mes. Las reiteraciones generadas antes del anexo siguen sin él.
- **Nota de auditoría**: pide a la Dirección General la auditoría de los cambios pendientes que el firmante no puede auditar (los propuso él o está de licencia) y que ya tuvieron sus dos recordatorios por email (el primero fue hace dos días hábiles o más: recordatorio el día 1 y el día 2 a las 14:00, nota el día 3 a las 8:15). Sale una sola por día, después de avisos y reiteraciones, y se reitera cada 5 días hábiles mientras sigan pendientes. Comparte el interruptor de **envío automático** con las demás notas y necesita la configuración completa y un Para de auditoría (Correos → Configuración → Notas de auditoría): con el envío automático apagado, la configuración incompleta o sin Para de auditoría no sale ninguna nota, y esos cambios siguen con los recordatorios de las 14:00 en lugar de quedar sin aviso.
- Cada nota se numera (`Nota Digital N° 12/26`), se envía con su PDF adjunto (el aviso y la reiteración, también con el anexo) y queda en el libro de la pantalla de Correos, donde se descargan ambos PDF (botones "PDF" y "Anexo") y la nota en Word, en la hoja membretada y sin firma (botón "Word").
- La salida del cron se descarta (`> /dev/null`): el resultado de cada corrida queda en Correos → Estado ("Última corrida diaria"), con una alerta si terminó con errores, si se interrumpió o si el cron dejó de llamar.
- El envío automático (también el de la nota de auditoría) arranca **desactivado**: se activa desde Correos cuando la configuración (destinatarios y firma) está completa.
- **La foto del año** (Métricas y Reportes): desde el 10/01, la primera corrida guarda las métricas del año anterior al 31/12, sea o no día hábil, y no las vuelve a tocar nunca. Cuenta los días hábiles con los feriados que ya leyó la corrida y los guarda con la foto; si no se pudieron leer, no la saca ("No se pudo sacar la foto del año: no se pudieron leer los feriados de Configuración → Feriados"). Va aparte del resto: si falla, no frena las notas, queda en Correos → Estado ("Última corrida diaria") y la corrida del día siguiente la vuelve a intentar.
- **El aviso de vencimiento de Mi espacio**: al final, a cada persona con algo por vencer en su Mi espacio (un franco o unas horas a favor del mes, o días de la licencia que vence el 31/12), un solo email, una sola vez por cosa y nunca a quien está de licencia ese día. Sale solo en días hábiles contando también los feriados de la pestaña Feriados (en Carnaval, por ejemplo, no sale). Va aparte del resto: si falla, no frena nada, queda en Correos → Estado ("Última corrida diaria") y lo que no salió sale en una corrida siguiente.

El de las **14:00** envía, primero, las notas que todavía esperaban la firma digital, y después el **recordatorio** de cambios pendientes: a cada persona que puede auditar un cambio (los auditores disponibles o, si no hay ninguno, los editores, de respaldo), los cambios propuestos hace una hora o más que no van por nota de auditoría (nunca los propios; con el envío automático apagado o sin Para de auditoría, ningún cambio va por nota y todos llegan por acá). Quien está de licencia no lo recibe.

En el mismo recorrido, **aviso de días sin auditor**: si un cambio que entra en el recordatorio no tiene a nadie que pueda auditarlo (ningún auditor ni editor de respaldo disponible que no sea quien lo propuso), quien lo propuso recibe un solo email con todos sus cambios en esa situación: hasta cuándo no hay auditor disponible y que el conjunto de datos sigue bloqueado. Sale una vez por cambio (queda registrado en `cambios_pendientes.aviso_sin_auditores_at`); si quien propuso está de licencia, sale a su vuelta, mientras siga sin auditor. Apenas vuelve a haber un auditor disponible, llega el recordatorio de siempre.

La de **cada media hora** manda los **recordatorios de la agenda de [Mi espacio](#mi-espacio)**: los de los eventos cuya hora de aviso ya pasó y que todavía no empezaron, a quien creó cada evento y a sus invitados (salvo a quien apagó el suyo), uno por persona y por evento (si el evento cambia de hora, el recordatorio vuelve a salir, para la hora nueva). Le llegan también a quien está de licencia (van al mail laboral). Solo manda en días hábiles, contando también los feriados de la pestaña Feriados; si la hora del aviso cae en un día que no es hábil, el aviso pasa al día hábil anterior, a la misma hora. Un recordatorio que no salió a tiempo (el evento se creó después, o la corrida o el envío fallaron) sale en la corrida siguiente, mientras el evento no haya empezado; si ya pasó más de media hora desde su hora de aviso, sale solo entre las 7:00 y las 20:00, nunca de noche ni de madrugada (uno creado a las 22:00 para las 8:00 del día siguiente avisa a las 7:00). Nunca sale dos veces: cada recordatorio se reserva antes de mandarlo, y si dos corridas se pisan, la segunda termina "ocupada" sin mandar nada (tiene su propio candado, distinto del de las Notas Digitales, así la de las 8:30 no frena a la de las 8:15). El resultado de cada corrida queda en Correos → Estado ("Recordatorios de la agenda: última corrida hoy a las …"), con una alerta si terminó con errores, si se interrumpió o si en un día hábil no corrió en la última hora. Esa última también sale si una corrida quedó "en curso" más de una hora: en ese caso, además de la Tarea Cron, hay que mirar el servidor (un proceso colgado). La invitación, el cambio y la cancelación de un evento no los manda esta tarea: salen en el momento en que alguien guarda el evento, también en un día que no es hábil.

---

## API Endpoints

### Públicos

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/health` | Health check |
| POST | `/api/auth/login` | Iniciar sesión |
| GET | `/api/datasets` | Listar datasets (con filtros); los datos de contacto del área, solo con una sesión de administración |
| GET | `/api/datasets/estadisticas` | Estadísticas para la portada |
| GET | `/api/datasets/:id` | Detalle de un dataset (lo mismo) |
| GET | `/api/catalogos/temas` | Listar temas |
| GET | `/api/catalogos/frecuencias` | Listar frecuencias |
| GET | `/api/catalogos/formatos` | Listar formatos disponibles |
| GET | `/api/areas` | Listar áreas; con una sesión de administración, con los datos de contacto, sus cuentas (datasets dados de baja, externos que reciben el aviso de los 40 días y cambios pendientes que la usan) y `vista: 'administracion'` |
| GET | `/api/areas/:id` | Detalle de un área (lo mismo; 404 si no existe) |
| POST | `/api/contacto` | Enviar formulario de contacto |

### Protegidos (requieren JWT)

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/auth/verify` | Verificar sesión activa |
| GET | `/api/andino/fetch?url=...` | Obtener metadatos desde el portal (solo administración; 504 si el portal no responde a tiempo) |
| POST | `/api/auth/change-password` | Cambiar contraseña |
| POST | `/api/datasets` | Crear dataset (vía cambio pendiente) |
| PUT | `/api/datasets/:id` | Actualizar dataset (vía cambio pendiente) |
| DELETE | `/api/datasets/:id` | Eliminar dataset (vía cambio pendiente) |
| POST | `/api/datasets/:id/actualizar` | Registrar actualización (vía cambio pendiente): "Datos al", carga, recepción y próxima elegida |
| GET | `/api/datasets/:id/opciones-proxima` | Pedido actual y opciones de próxima actualización para un "Datos al" (`?datos_al=AAAA-MM-DD`) |
| GET | `/api/datasets/calculo-pedido` | Datos solicitados para un tipo, frecuencia y fechas (`?tipo=&meses=&proxima=&datos_al=`), para la vista previa del formulario |
| GET | `/api/cambios-pendientes` | Listar cambios pendientes de aprobación |
| GET | `/api/cambios-pendientes/:id` | Detalle de un cambio pendiente |
| POST | `/api/cambios-pendientes/:id/aprobar` | Aprobar un cambio pendiente |
| POST | `/api/cambios-pendientes/:id/rechazar` | Rechazar un cambio pendiente |
| POST | `/api/areas` | Crear área |
| PUT | `/api/areas/:id` | Actualizar área |
| DELETE | `/api/areas/:id` | Eliminar área |
| GET | `/api/notificaciones/ejecutar` | Ejecutar proceso de notificaciones |
| GET | `/api/notificaciones/prueba/:tipo` | Enviar email de prueba |
| GET | `/api/notificaciones/verificar-smtp` | Verificar conexión SMTP |
| GET | `/api/notificaciones/preview/:tipo` | Previsualizar email |
| GET | `/api/metricas` | Métricas de un año (`?anio=&estadistico=mediana\|promedio&dias=habiles\|corridos&sin=12,45`): el circuito, los resultados, los casos, el contexto, el trabajo del RPAD, las áreas y "Para completar" (cualquier rol con sesión; 404 si ese año no tiene métricas) |
| GET | `/api/metricas/pdf` | PDF "Métricas del año" (los mismos parámetros) |
| GET | `/api/reportes/ciclo-de-vida` | PDF "Ciclo de vida del dato": cuánto tarda cada etapa del circuito, en dos hojas, la gestión externa y la interna (`?anio=`, como `/api/metricas`; por defecto el año en curso; 404 si ese año no tiene métricas) |
| GET | `/api/reportes/informe-anual` | PDF "Informe anual" de un año con foto (`?anio=`; 404 sin foto) |
| GET | `/api/reportes/estado-general` | PDF "Estado general de los datasets" |
| GET | `/api/reportes/por-area/:areaId` | PDF "Por área": portada del área y una hoja del Seguimiento por cada dataset activo |
| GET | `/api/reportes/avisos` | PDF "Avisos del RPAD" de un período (`?desde=&hasta=`, por defecto del 1/1 a hoy) |
| GET | `/api/reportes/agenda` | PDF "Agenda de pedidos" (`?meses=3\|6\|12&gestion=ambas\|externa\|interna`) |
| GET | `/api/reportes/para-completar` | PDF "Datos para completar" (`?anio=`, como `/api/metricas`; por defecto el año en curso) |
| GET | `/api/seguimiento` | Seguimiento: la lista de todos los datasets con su estado y los avisos del ciclo abierto (cualquier rol con sesión) |
| GET | `/api/seguimiento/:id` | Seguimiento de un dataset: ficha, ciclo abierto y sus avisos, cinta, movimientos e hitos (404 si no existe) |
| GET | `/api/seguimiento/:id/pdf` | PDF de una hoja del seguimiento de un dataset |
| POST | `/api/notas-dgmit` | Cargar una nota DGMIT (`{ numero, recibida, tipo, datasets }`; administración y el colaborador) |
| PUT | `/api/notas-dgmit/:id` | Corregir una nota DGMIT (lo mismo más `motivo`; quien la cargó o administración) |
| POST | `/api/notas-dgmit/:id/anular` | Anular una nota DGMIT (`{ motivo }`; quien la cargó o administración) |
| GET | `/api/notas/areas` | Generador de Notas: las áreas con datasets que se pueden pedir, con el estado de hoy (administración y el colaborador) |
| GET | `/api/notas/areas/:id` | Generador de Notas: un área con sus datasets a la fecha de la nota (`?fecha=AAAA-MM-DD`) |
| GET | `/api/notas/membrete` | Generador de Notas: el membrete y el pie de la hoja de la vista previa |
| POST | `/api/notas/vista-previa` | Generador de Notas: el HTML de la nota y el nombre del Word (`{ fecha, numero, tipo, pedido, anteriores, area_id, datasets }`) |
| POST | `/api/notas/generar` | Generador de Notas: el Word (lo mismo que la vista previa) |
| POST | `/api/notificaciones/notas-digitales/:id/firmada` | Sube el PDF firmado de una nota que espera la firma (administración; multipart, campo `archivo`, con `solo_verificar=1` no guarda) |
| POST | `/api/notificaciones/notas-digitales/firmadas/enviar` | Envía las notas firmadas que todavía esperan (`{ ids }`, administración) |
| GET | `/api/notificaciones/notas-digitales/:id/word` | Una Nota Digital en Word, en la hoja membretada y sin firma (administración; 422 si no se reconoce la nota) |
| GET | `/api/feriados` | Los feriados de un año (`?anio=AAAA`, por defecto el en curso), con los 9 fijos, y los años del selector (cualquier rol con sesión) |
| POST | `/api/feriados` | Cargar un feriado (`{ fecha, nombre, tipo, trasladado_de, se_repite }`; administración); trae `avisos` que no frenan nada |
| PUT | `/api/feriados/:id` | Corregir un feriado (el formulario entero; administración) |
| PUT | `/api/feriados/:id/rige` | En uno que se repite, marcar o desmarcar que un año no rige (`{ anio, rige, pasa_al }`; con `pasa_al`, carga el día al que se pasó y trae sus `avisos`; administración) |
| DELETE | `/api/feriados/:id` | Dar de baja un feriado (en uno que se repite, `?desde=AAAA`: deja de regir desde ese año; administración) |
| GET | `/api/feriados/afectadas` | Cuántas licencias de Mi espacio incluye un feriado, solo por las fechas en que cambia un día hábil, y cuántas son vacaciones que quedan con ese día para restituir, con su plazo (`?fecha=AAAA-MM-DD&se_repite=0\|1&id=`; administración) |
| GET | `/api/mi-espacio/resumen` | Mi espacio: el Resumen, ya calculado (cualquier rol con sesión; todas las de Mi espacio trabajan sobre la persona de la sesión, y un id ajeno da 404) |
| GET | `/api/mi-espacio/licencias` | Mi espacio: las licencias de un año (`?anio=AAAA`, por defecto el en curso) |
| POST | `/api/mi-espacio/licencias/calculo` | Mi espacio: el cálculo de una licencia antes de guardarla (días hábiles, de qué licencia salen, lo que queda y qué pasa con Configuración), sin guardar nada |
| POST | `/api/mi-espacio/licencias` | Mi espacio: cargar una licencia (las de día entero pasan a Configuración → Licencias, si corresponde; unos días restituidos, con `{ tipo: 'restituidos', restitucion: { licencia_id, anio, tanda }, desde }`: el "Hasta" lo pone el servidor) |
| PUT | `/api/mi-espacio/licencias/:id` | Mi espacio: corregir una licencia |
| DELETE | `/api/mi-espacio/licencias/:id` | Mi espacio: borrar una licencia (baja lógica) |
| GET | `/api/mi-espacio/horas-a-favor/topes` | Mi espacio: los topes de los dos campos de "Horas a favor" (`?fecha=&id=`; sin fecha, los de hoy): lo que queda del mes de la fecha y de las horas acumuladas, sin la carga que se corrige (en planta, `data: null`) |
| GET | `/api/mi-espacio/restituciones/vista` | Mi espacio: lo que muestra "Pedir la restitución" antes de pedirla (`?licencia_id=&anio=&tanda=`): el recuadro y la nota, sin guardar nada |
| POST | `/api/mi-espacio/restituciones` | Mi espacio: pedir la restitución de unos días por restituir (`{ licencia_id, anio, tanda }`): vuelven enseguida a su licencia |
| DELETE | `/api/mi-espacio/restituciones/:id` | Mi espacio: borrar un pedido de restitución, hasta su plazo (después, 409) |
| GET | `/api/mi-espacio/restituciones/:id/nota` | Mi espacio: la nota de un pedido de restitución, para verla |
| GET | `/api/mi-espacio/restituciones/:id/word` | Mi espacio: la nota de un pedido de restitución en Word |
| GET | `/api/mi-espacio/horas-extras` | Mi espacio: las horas extras de un año (`?anio=AAAA`) |
| POST | `/api/mi-espacio/horas-extras` | Mi espacio: cargar horas extras (`{ fecha, desde, hasta, nota }`) |
| PUT | `/api/mi-espacio/horas-extras/:id` | Mi espacio: corregir horas extras |
| DELETE | `/api/mi-espacio/horas-extras/:id` | Mi espacio: borrar horas extras (baja lógica) |
| GET | `/api/mi-espacio/anio/:anio` | Mi espacio: los días de vacaciones y los estudios de un año |
| PUT | `/api/mi-espacio/anio/:anio` | Mi espacio: guardar los días de vacaciones y los estudios de un año (`{ dias_vacaciones, estudios }`) |
| GET | `/api/mi-espacio/saldo-inicial` | Mi espacio: los campos del saldo inicial, con lo guardado |
| PUT | `/api/mi-espacio/saldo-inicial` | Mi espacio: guardar el saldo inicial (`{ saldos }`; la primera vez fija el día de arranque) |
| GET | `/api/mi-espacio/ausentes` | Mi espacio: «Hoy no están» de un rango de hasta 93 días (`?desde=&hasta=`; solo administración ve a los demás, y nunca el tipo) |
| GET | `/api/mi-espacio/firmante` | Mi espacio: lo que necesita el campo de la persona a cargo del firmante titular (a cualquier otra persona, `{ soy_titular: false }`) |
| GET | `/api/mi-espacio/eventos` | La agenda: lo que ve la persona en un rango de hasta 93 días (`?desde=&hasta=`): sus eventos, los Laborales compartidos con ella y, a administración, los de "Toda la administración", con cuándo sale cada aviso, y los Personales (Públicos) que le muestran, solo con cuándo son, de quién y lo que ven los demás (nunca el título ni el detalle); además, sus licencias de Mi espacio, los feriados y, a administración, los compañeros que no están (sin el tipo) |
| GET | `/api/mi-espacio/eventos/aviso` | La agenda: cuándo saldría el recordatorio (`?fecha=&desde=&recordatorio=`), sin guardar nada |
| GET | `/api/mi-espacio/personas` | La agenda: la administración activa con la que se puede compartir un Laboral (id, nombre e iniciales); al lector y al colaborador, 403 |
| GET | `/api/mi-espacio/personas/publico` | La agenda: todos los usuarios activos a los que se les puede mostrar un Personal (Público) (id, nombre e iniciales), para cualquier rol |
| POST | `/api/mi-espacio/eventos` | La agenda: crear un evento (`{ titulo, fecha, desde, hasta, detalle, tipo, para_todos, personas, texto_publico, recordatorio }`, con `tipo` `privado`, `publico` o `laboral`; uno sin `tipo` se lee como antes, Laboral con `compartido: true` y si no Privado; un Laboral, solo administración) |
| PUT | `/api/mi-espacio/eventos/:id` | La agenda: cambiar un evento (solo quien lo creó; a cualquier otra persona, 404) |
| DELETE | `/api/mi-espacio/eventos/:id` | La agenda: borrar un evento (baja lógica; solo quien lo creó) |
| PUT | `/api/mi-espacio/eventos/:id/mi-recordatorio` | La agenda: una invitada a un Laboral apaga o prende su recordatorio (`{ sin_aviso: true \| false }`); sobre un Personal (Público) de otra persona, 400 |

### Cron (requiere secret)

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/cron/notificaciones?secret=...` | Ejecutar notificaciones (para cron) |
| GET | `/api/cron/cambios-pendientes?secret=...` | Recordatorio de cambios pendientes (para cron) |
| GET | `/api/cron/eventos?secret=...` | Recordatorios de la agenda de Mi espacio (para cron, cada media hora) |

### Filtros disponibles en `/api/datasets`

- `?tema=ID` - Filtrar por tema
- `?frecuencia=ID` - Filtrar por frecuencia
- `?estado=actualizado|proximo|atrasado|sin-respuesta` - Filtrar por estado
- `?busqueda=texto` - Buscar en título y descripción
- `?area=ID` - Filtrar por área responsable

---

## Troubleshooting

### Error de conexión a MySQL
- Verificar credenciales en `.env`
- Verificar que el usuario MySQL tiene permisos sobre la base de datos

### Error 503 / App no inicia
- Revisar logs en cPanel → Setup Node.js App
- Verificar que `app.js` existe y está configurado como startup file

### Error SMTP ECONNREFUSED
- El hosting bloquea conexiones SMTP salientes
- Solución: Usar Gmail con contraseña de aplicación

### Token inválido o expirado
- Cerrar sesión y volver a iniciar

### Notificaciones no se envían
- Verificar conexión SMTP desde panel Admin
- Revisar que CRON_SECRET coincide en `.env` y cron job
- En Correos, revisar que el envío automático de Notas Digitales esté activado y que no haya alertas de configuración incompleta
- En Correos → Estado, revisar la línea "Última corrida diaria" y sus alertas (corrida con errores, interrumpida o que no llegó)
- Revisar en el libro de Notas Digitales las notas "Fallida" (el último error se ve con el botón "Ver") y reintentarlas
- En desarrollo, `EMAIL_SOLO_A` en `.env` limita los envíos a esas casillas

### PDFs con páginas en blanco
- Actualizar a v1.3.0 (corregido con `bufferPages: true`)

### Falta un botón o una parte de una página
- Por ejemplo, en Gestión de Datasets se ven el reloj, el lápiz y el tacho de cada fila, pero no "Registrar actualización"
- Probar en una ventana de incógnito, o pausar el bloqueador de anuncios para el sitio: si ahí aparece, lo oculta una regla del bloqueador
- Por eso ninguna clase del sitio empieza con `ad-` (EasyList y AdGuard tienen `##.ad-btn`): lo controla `tests/paginas.test.js`

---

## Changelog

### La firma digital de las Notas Digitales (2026-11)
- **Las notas se pueden firmar con la firma digital remota antes de salir:** a las 8:05 le llegan a quien firma, las sube firmadas en su fila de Correos → Libro, con el nombre que venga, las lee en un modal y las envía. A las 14:00 sale lo que quede: firmada si se subió; si no, con la imagen
- **El RPAD reconoce cada nota por su contenido** y no acepta otra: «Ese PDF es la Nota Digital N° 9/26, no la 8/26. No se guardó nada.»
- **La corrida de las 8:15 pasa a las 8:05**, también con el interruptor apagado (arranca apagado: las notas salen como siempre)
- Con migración (`migracion-notas-firma-digital.sql`, antes del código), sin Tarea Cron nueva (se mueve la de las 8:15), sin variables de entorno nuevas y sin Run NPM Install
- Detalle de diseño: `docs/superpowers/specs/2026-11-03-notas-firma-digital-design.md`

### La reiteración bimestral (2026-11)
- **La reiteración de las Notas Digitales sale solo en enero, marzo, mayo, julio, septiembre y noviembre**, el primer día hábil con notas de ese mes, y cada gestión sigue con su nota. Los avisos, la regla de los 20 días, la nota de auditoría y el contenido de las notas no cambian
- **Correos → Estado, la vista previa y la prueba anuncian la fecha real:** en diciembre de 2026, la del 04/01/2027
- **Un mes que toca y se pierde** (una licencia del firmante sin persona autorizada que lo cubre entero, el envío apagado) **espera al próximo que toca**: una reiteración nunca se genera en un mes par (una que ya se generó y falló sí se sigue reintentando). Configuración → Licencias, Mi espacio y Correos lo dicen con un texto general; la fecha exacta es la de "Próxima reiteración"
- **Métricas** suma, debajo de las reiteraciones del RPAD, "Desde diciembre de 2026, la reiteración sale cada dos meses.": va a haber más ciclos con "Ninguna" sin que nada haya mejorado
- Sin SQL, sin Tarea Cron nueva, sin variables de entorno nuevas y sin Run NPM Install. Hay que desplegarla **antes del martes 01/12/2026**; si llega después, la de diciembre sale como siempre y hay que corregir el mes de la aclaración
- Detalle de diseño: `docs/superpowers/specs/2026-11-03-reiteracion-bimestral-design.md`

### Validación de la API pública (2026-11)
- **Un cuerpo que no se puede usar es un error del pedido:** un JSON roto da 400 y uno de más de 1 MB, 413, con el formato de la API y un texto fijo, sin repetir lo que llegó ni dejarlo en la consola. Se rechazan con el mismo 400, en todas las rutas, las claves que pisan lo que todo objeto trae de fábrica (`CLAVES_RESERVADAS`), en el cuerpo y en la query, y un cuerpo de más de 32 niveles. Los demás errores no cambian
- **Contacto, login y "¿Olvidaste tu contraseña?"** miran primero que cada campo sea un texto. El email del formulario de contacto sigue la regla de los usuarios (hasta 100 caracteres, el largo antes que el formato): uno más largo da "Ingrese un email válido"
- **`GET /api/andino/fetch` pasa a pedir sesión de administración**, y su pedido al portal tiene tiempo límite: 504 si vence, con un mensaje claro
- Sin SQL, sin Tarea Cron nueva, sin variables de entorno nuevas y sin Run NPM Install. Sin kit propio: va con el de la reiteración bimestral
- Detalle de diseño: `docs/superpowers/specs/2026-11-03-validacion-api-publica-design.md`

### Mi espacio: las horas acumuladas de contrato (2026-11)
- **Las horas a favor que una persona de contrato no usó en su mes pasan a las "Horas acumuladas"** (antes, "Horas no utilizadas previamente"): no vencen, no tienen tope y no vuelven a cero el 1/1. Entran el saldo inicial y lo que sobró de cada mes que ya terminó; un mes que todavía no terminó no suma, aunque la carga sea de una fecha en que ya habrá terminado
- **Se usan desde "Cargar licencia" → "Horas a favor"**, solas o junto con las del mes: con acumuladas, en lugar de "Horas" hay dos campos, "De noviembre" (el mes de la fecha, con lo que le queda) y "Acumuladas" (con las que hay hoy), con el total debajo, hasta 7 horas (el día entero, que pasa a Configuración y se ve en "Hoy no están"). Los topes los da el servidor con la fecha elegida. Se usan con la autorización del Director General: Mi espacio no la controla, y la nota en Word de las horas a favor dice el total, el día y de dónde sale cada parte ("… seis horas y media (6,5) correspondientes a las horas extras realizadas en octubre de 2026 y media hora (0,5) de horas extras no usufructuadas de meses anteriores.")
- **Un día que se carga tarde, en un mes que ya terminó, sale de su mes**, como si se hubiera cargado a tiempo, y baja también las acumuladas: ninguna hora cuenta dos veces. Si algo cambia después (una salida corregida, el saldo inicial bajado) y lo usado pasa a lo que había, el Resumen lo avisa en ámbar, sin frenar nada
- **Lo que se ve:** la tarjeta "Horas acumuladas" de la pestaña Horas extras (el total, de qué meses quedan, "No vencen: quedan hasta que las uses." y "Usar horas acumuladas", en lugar de "Registrar un uso autorizado"), la pastilla del Resumen ("1,5 · Horas acumuladas · De meses anteriores"), la opción del tipo ("Quedan 6,5 h en noviembre · 1,5 acumuladas"), la fila de la carga ("6,5 de noviembre y 0,5 acumuladas."), el saldo inicial y "1,5 h pasaron a acumuladas" en la tabla. Con un error, el cálculo de "Cargar licencia" ya no dice "Te quedan 0" al lado (en cualquier tipo). Un uso autorizado de contrato ya cargado sigue contando. **Planta no cambia**
- Una columna nueva (`mi_espacio_licencias.horas_acumuladas`; siguen 45 tablas) y una ruta nueva, `GET /api/mi-espacio/horas-a-favor/topes`. Requiere los días restituidos ya desplegados (con `mi-espacio.js?v=20261220` en producción). Un SQL **antes** del código (obligatorio: sin él, Mi espacio no carga), los archivos y Restart, sin Run NPM Install ni Tarea Cron nueva. Ver [Migración: Las horas acumuladas de contrato](#migración-las-horas-acumuladas-de-contrato)
- Detalle de diseño: `docs/superpowers/specs/2026-11-03-mi-espacio-horas-acumuladas-design.md`

### Mi espacio: los días que restituye un asueto (2026-11)
- **Un asueto cargado después de unas vacaciones ya no les devuelve el día solo:** ese día queda **por restituir**, con un plazo (el último día hábil del cuarto mes después del primer asueto: del 24/12/2026, el viernes 30/04/2027) y una nota al Director General en Word. Cuenta cualquier día que deja de ser hábil (un asueto, un no laborable o un feriado nuevo), solo en las vacaciones (las demás licencias se recalculan como siempre) y solo si se cargó después de las vacaciones. Las vacaciones siguen con los días que se pidieron: su fila y su nota en Word no cambian
- **Si la licencia de esos días vence antes del plazo,** se toman todos juntos, después de las vacaciones y empezando a más tardar el plazo, con "Cargar los días restituidos": una licencia aparte, "Días restituidos" (con su insignia, su filtro y su nota en Word), que pasa a Configuración → Licencias como unas vacaciones; Mi espacio pone el "Hasta". **Si no,** "Pedir la restitución" arma la nota y los días vuelven enseguida a su licencia. Sin nada a tiempo, se pierden. Hasta el plazo, borrar la carga o el pedido los deja otra vez por restituir
- **La persona se entera sola:** un aviso ámbar en el Resumen (entre la banda y "El resto"), una oración en la banda, "Vence pronto" los últimos 30 días, la línea de la fila de las vacaciones y dos emails en la corrida de las 8:15 (al aparecer y 5 días hábiles antes del plazo; a quien está de licencia, a la vuelta). Si algo cambia después de pedirlos, el Resumen dice qué revisar, sin frenar nada
- **Configuración → Feriados:** el modal del feriado dice cuántas de las licencias que lo incluyen son vacaciones que quedan con ese día para restituir, y hasta cuándo, sin decir de quién
- Dos tablas nuevas (`mi_espacio_restituciones` y `mi_espacio_restituibles`: pasan a 45) y un tipo nuevo de licencia. Requiere "Sumar a {mes anterior}" ya desplegado (con `mi-espacio.js?v=20261219` en producción). Un SQL **antes** del código (obligatorio: sin él, Mi espacio no carga y no se pueden corregir feriados), los archivos y Restart, sin Run NPM Install ni Tarea Cron nueva, **antes de los asuetos de fin de año**. Ver [Migración: Los días restituidos](#migración-los-días-restituidos)
- Detalle de diseño: `docs/superpowers/specs/2026-10-31-mi-espacio-dias-restituidos-design.md`

### Mi espacio: sumar las horas de un día al mes anterior (2026-10)
- **En la planilla de horas extras de contrato, cada día con salida tiene el tilde "Sumar a {mes anterior}"** ("Sumar a enero" en la de febrero): tildado, las horas de ese día, enteras, cuentan como horas extras del mes anterior, por ejemplo para llegar a las 7 horas del día entero cuando así se autorizó. Se puede tildar cualquier día, de cualquier mes; Mi espacio no controla la autorización. Tildar o destildar es un cambio más de la planilla, que se guarda con "Guardar"
- **Los dos meses lo dicen:** en el de la fecha, el día tildado lleva su pastilla punteada y "→ enero", y la banda, "1,5 h del martes 02/02 suman a enero."; en el anterior, la banda suma esas horas ("Incluye 1,5 h de febrero.") y la planilla termina con el bloque "De febrero", con cada día tildado y "Ver en febrero". La frase de la banda dice "tuviste", "tenés" o "vas a tener" según el mes en que se usan las horas. La banda no cambia de alto al tildar
- **La pestaña Horas extras:** debajo de las horas de un mes, de dónde salen ("5,5 h + 1,5 h de febrero", "1,5 h suman a enero"); un mes con salidas tiene siempre su fila, aunque sume 0 ("Sin horas a favor" cuando terminó sin horas ni usos), y el día por día dice "Suma a enero" y "De febrero"
- **La nota en Word de las horas a favor** pone el día primero ("… dos horas y media (2,5) a favor el día jueves 15 de octubre de 2026, correspondientes a las horas extras realizadas en septiembre de 2026.") y, con días sumados, "(incluidas las del martes 2 de febrero de 2027, sumadas a enero)"
- El Resumen, "Vence pronto", "Cargar licencia", lo no utilizado y el email de vencimiento usan las horas ya sumadas, sin cambios propios. **Planta no cambia**
- Una columna nueva (`mi_espacio_salidas.al_mes_anterior`; siguen 43 tablas). Requiere Gestión de Datasets sin el prefijo `ad-` ya desplegado (con `mi-espacio.js?v=20261218` en producción). Un SQL **antes** del código (obligatorio: sin él, Mi espacio no carga), los archivos y Restart, sin Run NPM Install ni Tarea Cron nueva. Ver [Migración: Sumar las horas de un día al mes anterior](#migración-sumar-las-horas-de-un-día-al-mes-anterior)
- Detalle de diseño: `docs/superpowers/specs/2026-10-30-mi-espacio-horas-mes-anterior-design.md`

### Mi espacio: el evento Personal (Público) (2026-10)
- **Tres tipos de evento en la agenda:** **Personal (Privado)** (el "Solo yo" de antes), **Personal (Público)** (nuevo) y **Laboral** (el "Compartido" de antes, que solo cambia de textos: "Toda la administración" en lugar de "Todos", "Con toda la administración", "Es para toda la administración." y la insignia "Laboral"; quién lo ve y sus emails, como siempre)
- **Un Personal (Público)** lo carga cualquier rol, también el lector y el colaborador, y lo ven las personas que elija, de cualquier rol, o "Todos" (todos los usuarios activos), solo como "Carla: Turno médico": el nombre corto de quien lo cargó y un texto corto, de la lista (Trámite personal, Turno médico, Asunto familiar, Fuera de la oficina y Capacitación o curso) o escrito en "Otro" (hasta 60 caracteres), con la fecha y las horas. El título y el detalle no salen del servidor hacia nadie más. A los que lo ven no les llega ningún email (el recordatorio le llega solo a quien lo creó), no tienen "Mi recordatorio" y no aparece en "Hoy no están". Si se desactiva a quien lo cargó, los demás dejan de verlo
- **El formulario** dice "Tipo de evento" para todos los roles y, en un Público, muestra mientras se carga cómo lo van a ver los demás ("Así lo ven los demás:"). En la agenda, un Público de otra persona va en rosado, con un ojo (en el teléfono, un anillo), y uno propio, con el ojo; la leyenda pasa a siete. Un Laboral que creó alguien que ya no es de administración ya no se guarda como personal sin avisar: el formulario pide elegir otro tipo
- Una tabla nueva (`mi_espacio_evento_vistas`) y tres columnas en `mi_espacio_eventos` (pasan a 43). Requiere [Feriados en Métricas, el Ciclo de vida del dato y la Agenda de pedidos](#feriados-en-métricas-el-ciclo-de-vida-del-dato-y-la-agenda-de-pedidos-2026-10) ya desplegado. Un SQL **antes** del código (obligatorio: sin él, la agenda no carga), los archivos y Restart, sin Run NPM Install ni Tarea Cron nueva. Ver [Migración: El evento Personal (Público) de la agenda](#migración-el-evento-personal-público-de-la-agenda)
- Detalle de diseño: `docs/superpowers/specs/2026-10-29-mi-espacio-evento-publico-design.md`

### Feriados en Métricas, el Ciclo de vida del dato y la Agenda de pedidos (2026-10)
- **Un solo calendario en todo el sistema:** Métricas, el Ciclo de vida del dato, la foto del 31/12, el Informe anual y la Agenda de pedidos cuentan los días hábiles como las Notas Digitales y los recordatorios desde [Feriados en las Notas Digitales y los recordatorios](#feriados-en-las-notas-digitales-y-los-recordatorios-2026-10): de lunes a viernes, sin los 9 fijos ni los de la pestaña Feriados de Configuración. Con los feriados cargados, 2026 tiene 237 días hábiles (253 con solo los 9 fijos), así que las cifras en días hábiles pueden bajar un poco (un tramo que cruza un feriado de la pestaña cuenta un día hábil menos, que es lo que pasó). No cambian los días corridos, las reiteraciones, el índice de actualización, los estados, la antigüedad de los vencidos, el trabajo del RPAD ni las áreas
- **La Agenda de pedidos dice el día en que sale el aviso:** el interno del 31/12/2026, el martes 03/11 (no el lunes 02/11, que es feriado), y el externo, el martes 24/11 (no el lunes 23/11). La cobertura del aviso de Métricas espera ese mismo día: ya no muestra como faltante, entre las 0:00 y las 8:15, un aviso que un feriado corrió al día hábil siguiente
- **La foto del 31/12** guarda los feriados con los que se contaron sus días hábiles (el 10/01/2027, la de 2026 sale con los de la pestaña Feriados) y nunca se saca con solo los 9 fijos por una falla: si ese día la pestaña Feriados no se puede leer, no se saca, Correos → Estado lo dice en la última corrida ("No se pudo sacar la foto del año: no se pudieron leer los feriados de Configuración → Feriados") y la corrida del día siguiente la vuelve a intentar. Un año con foto se sigue leyendo de ella, sin la pestaña Feriados
- **Si la pestaña Feriados no se pudiera leer,** Métricas, el Ciclo de vida del dato y Datos para completar del año en curso (o de un año cerrado todavía sin foto) y la Agenda de pedidos dan su error de siempre en lugar de cifras contadas con los 9 fijos; los años con foto y el Informe anual siguen andando
- **Los textos:** la pestaña Métricas, su PDF y el Informe anual dicen "Los días son hábiles: de lunes a viernes, sin feriados ni días no laborables."; el Ciclo de vida, "Días hábiles: de lunes a viernes, sin feriados ni días no laborables; …", y el aviso azul de la pestaña Feriados, "Estos feriados, junto con los 9 fijos, son los días no hábiles de todo el sistema: esos días no sale ninguna nota ni ningún email automático, y no cuentan como días hábiles en las licencias, Mi espacio ni Métricas."
- **Despliegue:** requiere el kit de las vacaciones al cargar una licencia de Mi espacio ya desplegado (`RPAD-deploy-mi-espacio-vacaciones-licencia`, con `mi-espacio.js?v=20261217` en producción). Kit `RPAD-deploy-feriados-en-metricas`. Solo archivos, sin SQL, sin Tarea Cron nueva y sin Run NPM Install: `controllers/metricasController.js`, `notificacionesController.js` y `reportesController.js`; `services/feriadosReglas.js`, `metricasFoto.js`, `metricasReglas.js`, `reportesAgenda.js`, `reportesCicloDeVidaPdf.js` y `reportesMetricasPdf.js`; `public/configuracion.html` y `reportes.html`, y `public/js/reportes.js`. Después, Restart, fuera del horario de los crons (8:15, 14:00 y las medias horas). Tiene que estar en producción **antes del 10/01/2027**, el día en que la corrida de las 8:15 saca la foto de 2026: si llega tarde, la foto de 2026 queda con solo los 9 fijos para siempre (y la de 2027, con los feriados de la pestaña)
- **Después de desplegar,** Correos → Estado no cambia (nada que mirar ahí). En Métricas y Reportes (Ctrl+F5), la bajada de la pestaña Métricas dice "… sin feriados ni días no laborables."; en Configuración → Feriados, el aviso azul dice "… los días no hábiles de todo el sistema …". El 10/01/2027 (es domingo: la corrida sale igual) o el 11/01, mirar en Métricas y Reportes que 2026 ya no diga "La foto de 2026 se saca el …" ni "… todavía no se sacó", que se descargue el Informe anual de 2026, y que la última corrida de Correos → Estado no diga "No se pudo sacar la foto del año"
- Detalle de diseño: `docs/superpowers/specs/2026-10-27-feriados-en-notas-design.md` (sección 5)

### Mi espacio: una licencia anulada en Configuración y las licencias de otro año (2026-10)
- **Anular en Configuración → Licencias una licencia "Cargada desde Mi espacio" la borra también de Mi espacio**, la anule quien la anule (la misma persona u otra de administración): queda una sola licencia en todo el sistema, y después no cuenta en los saldos, el Resumen, la lista, la agenda, "Hoy no están", el email de vencimiento ni las Notas Digitales. Antes, la de Mi espacio quedaba como registro personal y seguía contando. La confirmación lo avisa ("Se cargó desde Mi espacio: también se borra de ahí."; nunca el tipo) y el mensaje dice lo que pasó ("Licencia anulada. También se borró de Mi espacio."). Una corrección o un borrado de esa licencia desde otra pestaña de Mi espacio que quedó abierta dice que no se encontró: no vuelve a aparecer
- **Si en Mi espacio había empezado antes de hoy** (en Configuración se corrió el inicio para más adelante), no se borra: queda para que la persona la revise ("Licencia anulada. En Mi espacio ya había empezado: queda allá para que la persona la revise."). Las que coincidían con una licencia que ya había cargado administración ("unidas") no cambian
- **Si en Configuración una licencia quedó con otras fechas,** la cambie quien la cambie, Mi espacio conserva las suyas y el Resumen lo avisa arriba, con los faltantes ("Revisá tu licencia del 04/01 al 15/01/2027: en Configuración quedó del 04/01 al 08/01.", con "Ver en Licencias de 2027"), sin frenar ninguna carga. La fila dice "En Configuración quedó del 04/01 al 08/01: revisala." si la cambió la misma persona; si la cambió otra, sigue diciendo, como siempre, "En Configuración: del 04/01 al 08/01. Administración la cambió en Configuración: lo que corrijas acá ya no se copia.". De un día, "Revisá tu licencia del lunes 16/11/2026: en Configuración quedó el 17/11." y "En Configuración quedó el 17/11: revisala.". El aviso se va cuando las dos vuelven a tener las mismas fechas. Lo mismo, mientras todavía se pueda resolver, una unida que ya no está cubierta en Configuración y una que quedó anulada allá y sigue en Mi espacio (su fila ahora dice "Se anuló en Configuración: acá sigue contando. Si ya no va, borrala.", sin "Administración": pudo haberla anulado la misma persona)
- **Una licencia de otro año se encuentra:** al guardarla, la lista de Licencias pasa a su año, también si se cargó desde el Resumen (y, si no es el año en curso, el segundo paso dice "Está en la lista de 2027."); la lista de un año avisa las de otros años que todavía no terminaron ("También tenés 1 licencia cargada en 2027.", con "Ver 2027"), y en el Resumen, "10 ya están cargados para enero de 2027." lleva a la lista de ese año
- Sin emails nuevos: a la persona no le llega nada cuando otra le anula o le cambia una licencia; lo ve en Mi espacio (si es una del superadmin, le sigue llegando el aviso de siempre)
- **Despliegue:** requiere el kit de [Feriados en las Notas Digitales y los recordatorios](#feriados-en-las-notas-digitales-y-los-recordatorios-2026-10) ya desplegado. Solo archivos, sin SQL, sin Tarea Cron nueva y sin Run NPM Install: `controllers/licenciasController.js` y `miEspacioController.js`; `services/licenciasReglas.js`, `miEspacioPaso.js`, `miEspacioReglas.js` y `miEspacioResumen.js`; `public/configuracion.html` y `mi-espacio.html`, y `public/js/mi-espacio.js` y `usuarios.js`. Después, Restart, fuera del horario de los crons (8:15, 14:00 y las medias horas)
- **Después de desplegar,** recargar con Ctrl+F5 Configuración y Mi espacio (los dos scripts cambian de versión): sin nada para revisar ni licencias de otros años, se ven como antes
- Detalle de diseño: `docs/superpowers/specs/2026-10-28-mi-espacio-licencia-anulada-design.md`

### Feriados en las Notas Digitales y los recordatorios (2026-10)
- **Un solo calendario de días hábiles** para todo lo que sale solo: de lunes a viernes, sin los 9 feriados nacionales fijos ni los de la pestaña Feriados de Configuración. Esos días no sale ninguna Nota Digital (aviso, reiteración, autorización ni auditoría), ni el email de los 40 días a las áreas, ni el resumen al superadmin, ni el recordatorio de las 14:00, y nada se pierde: las notas, el resumen y el recordatorio salen el día hábil siguiente, y el email de los 40 días se adelanta al anterior, como siempre. Con los feriados cargados, el lunes 02/11/2026, el lunes 09/11 y el lunes 23/11 no son hábiles (el aviso interno de diciembre y la reiteración de noviembre salen el martes 03/11, y el aviso externo de diciembre, el martes 24/11), y la víspera de una licencia del firmante desde el 09/12 es el viernes 04/12 (el 07/12 es no laborable y el 08/12, feriado)
- **Lo que se anuncia es lo que pasa:** Correos → Estado, la vista previa y la prueba, Configuración → Licencias y Mi espacio dicen el día real en que sale cada cosa, también con feriados, con licencias seguidas del firmante y con la persona autorizada de licencia (con el firmante de vacaciones del 09/12 al 08/01 y la persona autorizada del 04/01 al 15/01, las reiteraciones de enero se anuncian y salen el 11/01)
- **La vista previa y la prueba** de la reiteración y de la nota de auditoría muestran la nota del día que anuncia el Estado (si la reiteración del mes ya salió, la del mes siguiente) y lo dicen arriba: "Esta nota no sale hoy: así saldría el …"; la prueba, "(como saldría el …)"
- **Licencias seguidas del firmante:** si una licencia empieza a continuación de otra suya, no hay víspera ni anticipo, y Configuración → Licencias, Mi espacio y Correos → Estado lo dicen ("Empieza a continuación de otra licencia: los avisos no se adelantan. …"). Una licencia del firmante sin días hábiles dice "No tiene días hábiles: las notas no cambian."
- **Mi espacio:** las vacaciones del firmante con persona a cargo cambian de tipo hasta 2 días hábiles antes, contando los feriados (unas desde el 09/12/2026, hasta el 03/12), y "Las notas de hoy ya salieron a las 8:15 con tu firma." aparece solo si hoy salieron
- **Si la pestaña Feriados no se pudiera leer,** las corridas siguen con los 9 fijos, lo anotan en la última corrida y Correos → Estado lo muestra en rojo ("No se pudieron leer los feriados de Configuración → Feriados: …"); Configuración → Licencias también sigue con los 9 fijos. Como antes, el aviso de vencimiento de Mi espacio no manda nada ese día, y los recordatorios de la agenda, nada en esa corrida (la siguiente, media hora después, lo vuelve a intentar)
- **Todavía con los 9 fijos:** Métricas, el Ciclo de vida del dato, la foto del 31/12 y la Agenda de pedidos (los suma una próxima entrega, antes del 10/01/2027, el día de la foto de 2026: [Feriados en Métricas, el Ciclo de vida del dato y la Agenda de pedidos](#feriados-en-métricas-el-ciclo-de-vida-del-dato-y-la-agenda-de-pedidos-2026-10)). Mientras tanto, la Agenda de pedidos puede dar como día del aviso uno que es feriado (el 23/11, cuando sale el 24/11). El aviso azul de la pestaña Feriados lo dice
- **Mi espacio, de qué licencia salen los días de unas vacaciones** (va en este mismo despliegue, sin SQL ni kit propio): cada carga sigue con la licencia que empezó a usar, aunque pase su vencimiento (unas vacaciones del 16/12/2026 al 10/01/2027 salen 15 días de la licencia 2024, también los de enero, y 1 de la 2025; antes salían 11 y 5), y el aviso "Perdés …" (por ejemplo, "Perdés 2 de la 2024 (vencen el 31/12/2026).") aparece en el modal y en el Resumen cuando, después de la última carga que usa una licencia, ya no queda un día hábil libre antes de su vencimiento. Detalle de diseño: `docs/superpowers/specs/2026-10-27-mi-espacio-dias-de-vacaciones-design.md`
- **Despliegue:** requiere el kit de las horas extras de contrato ya desplegado, con su SQL (`migracion-mi-espacio-horas.sql`: ver [Migración: La planilla de horas extras de contrato](#migración-la-planilla-de-horas-extras-de-contrato)). Lleva todo lo que entró después: el arreglo de los días de vacaciones de Mi espacio y esta entrega. Solo archivos, sin SQL, sin Tarea Cron nueva y sin Run NPM Install: `controllers/licenciasController.js`, `miEspacioController.js`, `notasDigitalesController.js` y `notificacionesController.js`; `services/auditoriaReglas.js`, `auditoriaService.js`, `avisosDiariosService.js`, `avisosSuperadminService.js`, `feriadosDatos.js`, `feriadosReglas.js`, `licenciasOficialesService.js`, `licenciasReglas.js`, `miEspacioDatos.js`, `miEspacioPaso.js`, `miEspacioReglas.js`, `miEspacioResumen.js`, `notasDigitales.js`, `notasDigitalesCalendario.js`, `notasDigitalesContenido.js`, `notasDigitalesDatos.js` y `notasDigitalesFirmas.js`; `public/configuracion.html`, `correos.html` y `mi-espacio.html`, y `public/js/correos.js`, `mi-espacio.js` y `usuarios.js`. Después, Restart, todo fuera del horario de los crons (8:15, 14:00 y las medias horas). Tiene que estar en producción **antes del jueves 03/12/2026** (la víspera del 04/12)
- **Después de desplegar,** mirar Correos → Estado (Ctrl+F5): las fechas de "Próximas notas" tienen que ser días hábiles con los feriados (ninguna el 02/11, el 09/11 ni el 23/11/2026; el aviso externo de diciembre, el 24/11) y no tiene que haber alertas nuevas (en particular, ninguna que diga que no se pudieron leer los feriados). La pestaña Feriados de Configuración muestra el aviso azul nuevo. Después de la corrida de las 8:15 del día hábil siguiente, "Última corrida diaria" sin errores
- **Si no está en producción el lunes 02/11/2026** (plan B): el domingo 01/11 a la noche o el lunes antes de las 8:15, apagar el "Envío automático" (Correos → Estado) y volverlo a prender ese lunes entre las 8:20 y las 14:00 (prendido a las 14:00: apagado, el recordatorio de esa hora manda por email lo que iba por nota). El martes 03/11 a las 8:15 salen solos el aviso interno de diciembre y la reiteración de noviembre. Lo mismo el 09/11 si el viernes 06/11 el Estado anuncia algo para ese día, y el 23/11 (el aviso externo de diciembre sale el 24/11). **No usarlo el 07/12:** con el envío apagado se pierde el adelanto de la víspera. Lo que no cubre: el recordatorio de cambios pendientes de las 14:00 de esos lunes sale igual
- Detalle de diseño: `docs/superpowers/specs/2026-10-27-feriados-en-notas-design.md`

### Mi espacio: la planilla de horas extras de contrato (2026-10)
- **Para contrato, "Cargar horas extras" abre la planilla del mes** (el botón del encabezado de Mi espacio y el de la pestaña Horas extras): una fila por día, con la salida y, si se quiere, la entrada, y un solo "Guardar" para todos los días cambiados, también de varios meses. Enter lleva a la salida del día siguiente, cerrar con cambios pregunta antes y, en el teléfono, cada día es una tarjeta
- Las horas de cada día las calcula el sistema, en el momento: un día hábil cuenta la salida desde las 15:00, de a media hora, y una media hora vale desde su minuto 16; un feriado, un sábado o un domingo, de la entrada a la salida, con 10 minutos de tolerancia. Los feriados aparecen marcados con su nombre, un día de licencia de día entero no deja cargar y un sábado o un domingo se suma con "¿Trabajaste un sábado o un domingo?"
- Lo que suma el mes se dice en días de franco (7 horas) y horas, en la planilla y en la tabla de la pestaña. Cada hora sigue siendo una hora a favor del mes siguiente: no cambian cómo se usan, lo no utilizado, el uso autorizado, el saldo inicial, el Resumen ni el email de vencimiento
- **Planta no cambia:** sigue con su modal "Cargar horas extras al 100%"
- Una tabla nueva (`mi_espacio_salidas`: pasan a 42). Requiere la nota de licencia en Word de Mi espacio ya desplegada. Antes, una consulta en phpMyAdmin que tiene que dar 0; después, un SQL **antes** del código (obligatorio: sin él, Mi espacio no carga), los archivos y Restart, sin Run NPM Install ni Tarea Cron nueva. Ver [Migración: La planilla de horas extras de contrato](#migración-la-planilla-de-horas-extras-de-contrato)

### Mi espacio: la agenda (2026-10)
- **La pestaña Agenda de Mi espacio** (`mi-espacio.html#agenda`), para todos los roles con sesión, también sin la modalidad cargada: el mes y los próximos 30 días, con los eventos, las licencias y los francos propios, los feriados y, para administración, los compañeros que no están. "Hoy y mañana" del Resumen suma los eventos de hoy y de mañana
- Eventos personales y compartidos con las personas que se elijan o con "Todos"; comparte solo administración. Solo quien creó un evento lo cambia o lo borra, y cada invitada puede apagar su recordatorio
- Un recordatorio por email que elige cada evento (1 hora antes, 2 horas antes, el día hábil anterior o sin aviso), nunca en un día que no es hábil; los atrasados, solo de 7:00 a 20:00. Emails de invitación, cambio y cancelación. Llegan aunque la persona esté de licencia
- Correos → Estado suma la línea de la última corrida de los recordatorios, con sus alertas
- Cuatro tablas nuevas (`mi_espacio_eventos`, `mi_espacio_evento_personas`, `mi_espacio_evento_envios` y `mi_espacio_eventos_corridas`: pasan a 41). Requiere Mi espacio (licencias y horas extras) ya desplegado. Un SQL **antes** del código, los archivos y Restart, sin Run NPM Install, y **una Tarea Cron nueva cada media hora** (`/api/cron/eventos`). Ver [Migración: La agenda de Mi espacio](#migración-la-agenda-de-mi-espacio)

### Mi espacio: licencias y horas extras (2026-10)
- **Mi cuenta → Mi espacio** (`mi-espacio.html`), para todos los roles con sesión: el panel personal en el que cada usuario carga sus licencias (vacaciones, franquicias, estudios, atención médica y del grupo familiar, médica extraordinaria, francos y horas a favor) y sus horas extras, con las reglas de su modalidad (planta permanente, transitoria y política, o contrato) y en días hábiles con los feriados. Lo cargado lo ve solo esa persona
- Tres pestañas: **Resumen** ("Vence pronto", "Lo que te queda" con un tanque por saldo y "Hoy y mañana"), **Licencias** y **Horas extras**. La primera vez se abre solo "Mis vacaciones y saldos", el saldo inicial: lo anterior a ese día no descuenta
- Las ausencias de día entero de superadmin, admins y editores pasan solas a **Configuración → Licencias**, solo con las fechas y con la insignia "Cargada desde Mi espacio"; el firmante deja a alguien a cargo solo en sus vacaciones. El alta, la edición y la anulación de Configuración pasaron a un servicio compartido, sin cambiar lo que hace la pestaña, salvo una decisión del usuario del 27/10/2026: la persona autorizada del firmante puede tomarse licencia aunque no le quede ningún día de la del firmante (esos días no se presentan Notas Digitales; Mi espacio se lo avisa sin frenarla), y la alerta de Correos → Estado de la persona autorizada que no está, cuando es porque está de licencia todos esos días, pasa de error a advertencia (desactivada o sin firma sigue siendo un error)
- "Hoy no están": quien es de administración puede mostrar a los demás de administración que no está, sin decir de qué
- Un email de aviso cuando un franco, unas horas a favor o los días de una licencia están por vencer, en la corrida de las 8:15
- **Configuración → Feriados:** el aviso azul dice que los feriados cuentan para Mi espacio, y el modal dice cuántas licencias de Mi espacio incluye la fecha (solo si cambia un día hábil)
- Seis tablas nuevas (`mi_espacio_*`: pasan a 37). Requiere los Feriados ya desplegados. Un SQL **antes** del código (obligatorio: sin él, Configuración → Licencias no carga), los archivos y Restart, sin Run NPM Install ni Tarea Cron nueva. Ver [Migración: Mi espacio](#migración-mi-espacio)

### Feriados (2026-10)
- **Administración → Configuración** suma una cuarta pestaña, **Feriados** (`configuracion.html#feriados`): los feriados y días no laborables que no son los 9 nacionales fijos, los nacionales que cambian de fecha (Carnaval, Semana Santa, los trasladables y los extraordinarios, como el del 9/11/2026), los de Chubut, los de Comodoro y los no laborables (el Jueves Santo, los días con fines turísticos y los asuetos municipales). Los 9 fijos se ven en la lista, en gris y sin editar
- Un selector del año, filtros por tipo con su cantidad y una tabla con el día de la semana de cada fecha y sus aclaraciones (de qué fecha se trasladó, si cae en fin de semana o el mismo día que otro feriado). Se cargan, corrigen y dan de baja en un modal, siempre por el día entero; al guardar, avisa si ese día cae en fin de semana o ya es feriado, sin frenarlo. Uno que se repite todos los años puede no regir un año (y pasarse a otro día) o dejar de regir desde un año, sin tocar los anteriores
- Arranca con los de 2026 y 2027 precargados: 28, cada uno con la norma que lo fija. Lo que todavía no está decretado se carga desde la pestaña
- **Todavía no cambia ningún día hábil del sistema:** las Notas Digitales, la auditoría, los recordatorios, las licencias, Métricas y el Ciclo de vida del dato siguen con los 9 fijos. Los va a usar Mi espacio, la próxima entrega (desde [Feriados en las Notas Digitales y los recordatorios](#feriados-en-las-notas-digitales-y-los-recordatorios-2026-10), los usan también las Notas Digitales, la auditoría, los recordatorios y las licencias de Configuración)
- Dos tablas nuevas (`feriados` y `feriados_no_rige`: pasan a 31). Requiere el Ciclo de vida del dato ya desplegado. Dos SQL antes del código (la estructura y después la precarga), los archivos y Restart, sin Run NPM Install ni Tarea Cron. Ver [Migración: Feriados](#migración-feriados)

### Ciclo de vida del dato (2026-10)
- **Métricas y Reportes → Reportes** suma un PDF en «Para presentar», segundo después de Métricas del año: **Ciclo de vida del dato**, cuánto tarda el dato en cada etapa del circuito, del aviso del RPAD a la carga en el portal, para presentarlo. Son dos hojas A4, una por gestión: la externa (aviso anticipado, redacción y entrega de nota, respuesta del área y preparación y carga) y la interna (aviso anticipado, producción del relevamiento y preparación y carga). Arriba va el circuito en chico, con la mediana de cada etapa
- Cada etapa tiene su bloque: qué se hace y cómo se mide, la mediana y el promedio en días hábiles (con los corridos), el caso más largo y el más corto con su dataset (en el aviso, el de más y el de menos anticipación), cuántos ciclos se midieron, los que siguen en curso, las notas DGMIT pendientes de carga y la mediana del año anterior (desde 2027). Una etapa sin casos lo dice, y conserva sus en curso y sus notas
- Cuenta siempre todos los ciclos del año, como el Informe anual: sus medianas y promedios son los mismos que muestra «El circuito» de la pestaña Métricas con todos los casos, y la pestaña no cambia. Lo ven todos los roles con sesión, el lector incluido
- La foto del 31/12 guarda también estas cifras. Una foto sacada antes de esta entrega las calcula con los casos que guardó y da lo mismo. El PDF de Métricas del año y el Informe anual quedan idénticos
- Requiere Proyectos ya desplegado (`routes/index.js` usa `controllers/proyectosController.js` y `subida` de `config/upload.js`: sin Proyectos la app no arranca; y `reportes.html` trae el menú con Proyectos). Solo archivos, sin SQL ni Run NPM Install: `controllers/metricasController.js` y `reportesController.js`, `routes/index.js`, `services/metricasReglas.js`, `metricasFoto.js`, `reportesMetricasPdf.js`, `reportesNombres.js`, `reportesPdfBase.js` y `reportesCicloDeVidaPdf.js` (nuevo), y `public/js/reportes.js` y `public/reportes.html`; Restart. Tiene que estar en producción **antes del 10/01/2027**, el día en que se saca la foto de 2026

### Proyectos (2026-10)
- Herramientas → "Gestión" pasa a ser **Proyectos** (`proyectos.html`), con el estilo del Seguimiento y de Métricas y Reportes y tres pestañas: **Proyectos** (un carril por proyecto con sus hitos sobre 3 años, flechas para correr los años y "Resaltar un año" para ver lo que sale en el Informe anual), **Línea de tiempo** y **Logros del área**. Cada proyecto tiene su dirección (`proyectos.html?id=N`), con la ficha, la cinta del recorrido, los hitos y los documentos. Los filtros, los años y el año resaltado quedan en la dirección
- El menú lateral dice Proyectos, con un ícono nuevo (una carpeta con tablero); `gestion.html` lleva a la página nueva y `gestion.html#metricas` avisa que las métricas están en Métricas y Reportes. El Informe anual dice "Los hitos de AAAA cargados en Proyectos"; la tarjeta del Informe anual en Reportes, "(los hitos de Herramientas → Proyectos)", y la ayuda del lector en Usuarios, "Proyectos"
- El lector y el colaborador bajan y previsualizan los documentos y los archivos (antes veían los botones, pero el servidor se lo negaba); cargar, editar y borrar sigue siendo de administración
- Formularios nuevos: el color sale de una paleta de 10 que se lee bien con el ícono blanco (un color que no está en ella se conserva como "Color actual"), sale "Tipo de evidencia" (lo deduce el servidor), los modales se usan con el teclado, la × de los archivos pendientes anda y las confirmaciones dicen qué se borra. Si el hito se guarda y los archivos no, la página lo dice y deja reintentar
- Arreglos del servidor: validaciones con sus mensajes (las mismas en la página), transacciones, las fechas como texto (el "Subido el" de un archivo es el día en Argentina), ningún archivo suelto en el disco cuando una subida falla, ninguna ruta fuera de `uploads/`, borrar un hito borra sus archivos, un archivo que falta en el disco da 404 y no un error, y los nombres con tildes se guardan bien
- Requiere Métricas y Reportes, el Generador de Notas y Configuración ya desplegados. Solo archivos: `public/proyectos.html`, `public/js/proyectos.js`, `controllers/proyectosController.js` y `services/proyectosReglas.js` (nuevos), `app.js`, `config/upload.js`, `controllers/gestionController.js` y `reportesController.js`, `routes/index.js`, `services/reportesInformeAnualPdf.js`, las otras 12 páginas con carcasa (el menú; `reportes.html` y `configuracion.html`, además, la versión de `reportes.js` y de `usuarios.js`) y `public/js/reportes.js` y `usuarios.js`. Restart, sin SQL ni Run NPM Install; después, en el servidor se borran `public/gestion.html` y `public/js/gestion.js`. La carpeta `uploads/` no se toca

### Configuración: Usuarios, Licencias y Áreas (2026-10)
- **Administración → Configuración** reemplaza a Usuarios y Áreas: una sola página con tres pestañas (Usuarios, Licencias y Áreas), con la pestaña en la dirección. Usuarios y Licencias quedan como estaban. El menú de Administración queda con Gestión de Datasets (con un ícono nuevo, de capas), Correos y Configuración (con la ruedita)
- Los links viejos siguen andando: `usuarios.html` lleva a Usuarios (o a Licencias, con `#licencias`) y `areas.html`, a Áreas; los emails al superadmin abren Configuración (los ya enviados llegan por la redirección)
- **La pestaña Áreas** se rehace: el aviso de las áreas con datasets de gestión externa a las que no les llega el aviso de los 40 días por no tener email (6, con la base del 24/10), un buscador, filtros con su cantidad, una tabla y un modal con los botones siempre a la vista (antes, en una ventana baja, quedaban cortados), con "Así se lee en las notas" y el ámbito
- Tres arreglos de Áreas: borrar un área con datasets dados de baja daba un error (ahora dice por qué no se puede, y lo mismo si un cambio pendiente la elige); ya no se guarda un nombre vacío o de espacios; y los datos de contacto de las áreas (emails, teléfonos y persona de contacto) ya no se ven sin una sesión de administración, ni en la API de áreas ni en la de datasets
- Requiere Métricas y Reportes y el Generador de Notas ya desplegados. Solo archivos: `services/areasReglas.js` (nuevo), `app.js`, `controllers/areasController.js` y `datasetController.js`, `middleware/auth.js`, `routes/index.js`, `services/emailTemplates.js` y `usuariosReglas.js`, `public/configuracion.html` (nueva), las otras 12 páginas con carcasa (el menú; `admin.html`, además, el ícono del `h1`, el de capas, y el texto del alta rápida de un área: "Los datos de contacto se completan después, en Configuración → Áreas.") y `public/js/areas.js` y `usuarios.js`. En el servidor se borran `public/usuarios.html` y `public/areas.html`; Restart, sin SQL ni Run NPM Install

### Generador de Notas (2026-10)
- Herramientas → **Notas** se rehace: es la herramienta con la que la DGMIT arma la nota formal a un área, en tres pasos (área, datasets y nota, revisar y descargar), con la vista previa de la nota tal como va a salir. Dos notas, interna (a la Subsecretaría) y externa (directo al organismo), según el ámbito del área, como solicitud o como reiteración
- Cada dataset sale con los "Datos solicitados" que calcula el RPAD con la fecha de la nota (los mismos de las Notas Digitales) y con su "Qué se solicita"; en una reiteración, la "Nota anterior" viene completada con las notas DGMIT cargadas en el Seguimiento
- La nota sale en Word, en la hoja membretada (oficio Legal, con membrete, marca de agua, pie y "Página X de Y"), sin firma, para firmar a mano. No se guarda nada
- La usan administración y el colaborador; el lector deja de ver "Notas" (la ayuda de los roles en Usuarios lo dice)
- Se van la nota escalonada, el sello con iniciales fijas, el período escrito a mano y el buscador de área por dataset
- **Correos → Libro:** cada Nota Digital, también las ya enviadas y las de prueba, se puede bajar en **Word**, en la hoja membretada, sin firma y sin la primera línea del email
- **Áreas:** cada área es Municipal o Fuera del municipio (el selector "Ámbito" y la insignia en la lista); la migración marca 13 fuera del municipio y no toca nombres ni dependencias
- Un SQL después del de Métricas y antes del código (una columna nueva: siguen 29 tablas); Restart, sin Run NPM Install. Ver [Migración: Generador de Notas](#migración-generador-de-notas)

### Métricas y Reportes (2026-10)
- Herramientas → "Reportes" pasa a ser **Métricas y Reportes**, con dos pestañas. **Métricas** muestra, para el año elegido, cuánto tarda cada paso del circuito de las dos gestiones (con la mediana o el promedio, en días hábiles o corridos, la cantidad de casos y los que siguen en curso), la cinta del recorrido típico, la lista de casos, los resultados del año (actualizados a tiempo, cobertura del aviso y reiteraciones), el índice de actualización mes a mes, la antigüedad de los vencidos, el trabajo del RPAD, las áreas y los temas y "Para completar". Se puede destildar un dataset para ver los números sin él (con una franja que lo avisa), y todo viaja en la dirección de la página
- El 10/01 de cada año la corrida de las 8:15 guarda la **foto** del año anterior al 31/12, que no cambia nunca: los años anteriores se ven desde su foto
- **Reportes:** siete PDF con el diseño del anexo (A4): Métricas del año, Informe anual (desde el 10/01/2027), Estado general, Por área (con una hoja del Seguimiento por dataset), Avisos del RPAD (reemplaza al Historial de notificaciones), Agenda de pedidos y Datos para completar. Se saca el reporte de Cumplimiento
- **Gestión** queda solo con Proyectos: sus métricas, el ranking de áreas, las métricas manuales y el CSV se mudaron a Métricas, y sin Chart.js ninguna página carga librerías por CDN (la política de seguridad ya no permite ninguno)
- **"Registrar actualización"** pide siempre "Recibido el" y, en gestión externa, quién entregó los datos (el área o una fuente pública: entonces la fecha se llama "Obtenido el"). La edición del dataset ya no deja mover juntas la carga en el portal y la próxima actualización. Los cambios pendientes de antes se aprueban igual
- Los "Recibido el" y los orígenes de las actualizaciones anteriores se cargan una vez desde un Excel (más el origen del Presupuesto del 19/10, confirmado por el usuario), sin tocar los cambios registrados
- Dos SQL (la estructura antes del código y los datos del Excel después, antes del 10/01/2027) y dos tablas nuevas, de 27 a 29; Restart, sin Run NPM Install. Ver [Migración: Métricas y Reportes](#migración-métricas-y-reportes)

### Notas Digitales en hoja oficio y la reiteración en su anexo (2026-10)
- El PDF de las Notas Digitales (aviso, reiteración, autorización y auditoría, también la prueba y la vista previa de Correos) sale en hoja oficio Legal, 8½ × 14 pulgadas (612 × 1008 pt, 215,9 × 355,6 mm), el papel en el que se imprime; antes salía en 216 × 330 mm
- La nota se arma igual: el membrete, los márgenes, la letra, las tablas, la firma, el cierre y la paginación no cambian. Cada hoja tiene 26 mm más para el texto (unos 5 renglones, o 3 a 4 filas de tabla): una nota que salía en dos hojas puede salir en una, y la reiteración del 02/11 de la simulación pasa de 7 a 8 filas en la primera hoja
- Los anexos (del aviso y de la reiteración), el PDF del Seguimiento y los reportes siguen en A4. Las notas ya generadas conservan su PDF de 216 × 330 (también las pendientes o fallidas generadas antes del despliegue)
- El anexo de la reiteración muestra también la propia reiteración que acompaña, como las demás notas: en cada hoja es el movimiento más nuevo ("Nota Digital N° 2/27 a DGMIT"), suma uno en "Avisos del ciclo abierto" y tiene su marca en la cinta. En "Ver anexo" de Correos va como "N° XX" y en la prueba como "N° PRUEBA" (con datos reales, el mismo día en que salió la reiteración real, en lugar de ella, para no repetirla). El Seguimiento de la pantalla y la descarga de su PDF no cambian, ni los anexos ya generados. En el PDF, si la lista de los avisos del ciclo no entra en sus dos renglones, se recorta del medio: siempre se ven el primer número y los últimos; y las etiquetas de las notas en la cinta ya no se pisan (también en la descarga del Seguimiento)
- Solo archivos (`services/notasDigitales.js`, `services/notasDigitalesContenido.js`, `services/notasDigitalesPdf.js`, `services/notasDigitalesSeguimiento.js`, `services/seguimientoCinta.js`, `services/seguimientoPdf.js` y `services/seguimientoReglas.js`); Restart, sin SQL ni Run NPM Install

### Notas DGMIT en el Seguimiento (2026-10)
- Rol nuevo, **Colaborador**: ve lo mismo que un lector y, además, carga notas DGMIT. El editor crea y modifica lectores y colaboradores, y pasa a alguien de uno a otro; Usuarios suma el grupo "Colaboradores" y una línea de ayuda debajo del rol
- Herramientas → Seguimiento → **Cargar nota DGMIT**: número, fecha de recepción, tipo (solicitud o reiteración) y datasets; se corrige o se anula con motivo y nunca se borra. El número no se repite entre las notas sin anular
- La nota se ve en el circuito (en violeta; sin nota, "Pendiente de carga", "Todavía no hizo falta" o "Ya no se pide"), en los movimientos, en la cinta, en la columna "Última nota DGMIT al área", en el PDF y en el anexo de la reiteración, donde sin nota el circuito dice solo "La manda la DGMIT al área"
- No es un aviso del RPAD: no cambia los avisos del ciclo, el estado ni los ciclos; no sale ningún email y las Notas Digitales no cambian
- Un SQL de estructura antes de subir el código (el rol y tres tablas nuevas, de 24 a 27); Restart, sin Run NPM Install

### Firma de las notas: nombre en negrita (2026-10)
- En todas las Notas Digitales (aviso, reiteración, autorización y auditoría) y en las dos firmas, el nombre va en negrita y el cargo un punto más chico; el renglón "Personal contratado, cumpliendo funciones de" también baja un punto. En el PDF: nombre en negrita de 11 pt, cargo en 10 y el renglón en 8; en el email: 15, 14 y 11 px. El aire hasta la leyenda y la línea CC no cambia
- La vista previa "Así sale en las notas" de Mi Perfil muestra lo mismo. El texto plano del email no cambia
- El final de la nota se mide de verdad: el remitente, la firma y la línea CC se reservaban con un alto fijo (unos 70 mm) y un cierre que entraba pasaba a la hoja siguiente (la reiteración del 02/11 de la simulación dejaba 111 mm en blanco y pasaba a una segunda hoja un bloque de 103 mm). Ahora se reserva lo que ocupa; lo que viaja junto no cambia (si no entra entero, pasa entero a la hoja siguiente). En todas las notas
- Las notas ya generadas conservan su PDF guardado (también las pendientes o fallidas generadas antes del despliegue)
- Solo archivos (`services/notasDigitalesContenido.js`, `services/notasDigitalesPdf.js`, `public/js/perfil.js` y `public/perfil.html`); Restart, sin SQL ni Run NPM Install

### El editor audita sin responsabilidad (2026-10)
- Con auditores disponibles, un editor puede aprobar o rechazar el cambio que propuso un auditor; queda registrado "sin responsabilidad por la auditoría". El respaldo (sin auditores disponibles) no cambia, y el cambio de un editor sigue siendo de los auditores
- Mi Perfil lo avisa en la fila ("Este cambio lo auditan … Si lo aprobás o lo rechazás vos, queda registrado sin responsabilidad por la auditoría."), lo repite al confirmar y lo muestra en Revisados y Mis cambios; si mientras tanto la situación cambia, no se registra y la fila se actualiza
- Los recordatorios, la nota de auditoría, los días sin auditor, el Seguimiento y los PDF no cambian
- Un SQL de estructura antes de subir el código; Restart, sin Run NPM Install

### Avisos del ciclo desde la última actualización (2026-10)
- Seguimiento: las actualizaciones de antes de la doble verificación (diciembre de 2025) cierran el ciclo, así que los avisos de antes ya no cuentan para el ciclo abierto (Áreas específicas de género pasa de 3 avisos a 1; Hotelería, Medios Periodísticos y la Guía Telefónica de áreas de género, de 2 a 0). Las que después se deshicieron (la tanda del 17/12/2025 en 8 datasets, cuya carga volvió atrás) no cuentan. El ciclo de antes no tiene vencimiento conocido: en la cinta va sin "vence" ni rayado
- "Avisos del ciclo abierto" dice desde cuándo se cuentan ("Desde la actualización del 16/12/2025 · Vencimiento del 30/11/2026"), en la pantalla, el PDF y el anexo de la reiteración
- La columna "Último aviso" de la lista es la del ciclo abierto, el mismo que se cuenta ("—" si no hubo ninguno)
- Sin SQL ni Run NPM Install; Restart

### Requiere nota DGMIT y anexo de la reiteración (2026-10)
- Dato nuevo en los datasets de gestión externa, "Requiere nota DGMIT" (Sí o No): se carga desde la planilla de los 45 externos y se edita con doble verificación; la lista de Gestión de Datasets suma el filtro "Requiere nota"
- El aviso externo suma la columna "Requiere nota DGMIT" (5 columnas) y la reiteración externa también (7 columnas, con la situación de hoy debajo de la fecha de vencimiento); las notas internas no cambian y un dataset con "No" sigue saliendo en todas las notas
- El email de los 40 días al área no sale para los datasets con "No", porque anticipa una nota formal que no les llega
- Seguimiento: la ficha suma el dato y, con "No", el circuito dice "No hace falta nota formal"
- Cada reiteración (interna y externa) lleva un anexo en PDF con la hoja del Seguimiento de cada dataset, y el email dice "SE ADJUNTAN NOTA Y ANEXO EN PDF"; en Correos, "Ver anexo" y la prueba también valen para la reiteración. Las notas ya generadas no cambian
- Dos SQL (estructura y carga inicial) antes de subir el código; Restart, sin Run NPM Install

### Seguimiento del dataset (2026-10)
- Página nueva, Herramientas → Seguimiento, para todos los roles con sesión: por dataset, la ficha, los avisos del ciclo abierto (el circuito del RPAD a DGMIT, de ahí al área y el email de anticipo a los 40 días), una cinta de los últimos 12 meses y la lista de movimientos (altas, actualizaciones, cambios, propuestas, Notas Digitales, emails a DGMIT y al área, bajas) con filtros, detalle y hitos de vencimiento
- Vista "Sin elegir" con todos los datasets, los vencidos primero, y PDF de una sola hoja A4 con el estilo del anexo, QR al portal y los últimos 8 movimientos
- Lenguaje neutro: "Vencido hace N días" y "Estuvo vencido N días"; la insignia "Vencido" solo en el Seguimiento (el resto del sitio no cambia)
- Gestión de Datasets: cada fila suma el ícono "Ver seguimiento"
- Las 14 páginas con carcasa suman el link en el menú lateral; los ayudantes del anexo (`services/notasDigitalesAnexo.js`) se exportan sin cambiar lo que dibujan
- Sin cambios en la base, los crons ni los emails: no hay SQL ni "Run NPM Install"; hace falta Restart por las rutas nuevas

### Índice de la portada: "Al día" y el texto en orden (2026-10)
- El cuadro del índice une Actualizados y Próximos a vencer en "Al día" (el mismo número que el texto), con una leyenda que dice cuántos hay de cada uno; la leyenda de Vencidos también dice cuántos atrasados y cuántos sin respuesta hay
- Dentro de cada grupo, los cuadritos van por categoría (primero los actualizados y después los próximos; primero los atrasados y después los sin respuesta) y cada una por título
- El pie del cuadro, que dice qué conjunto se señala, vuelve a su texto ("Cada cuadrado es un conjunto de datos…") al sacar el mouse de los cuadritos o salir de ellos con el teclado; ya no queda el nombre del último
- El texto se lee en orden: primero el registro y sus eventuales, y después el índice ("El 81% de los datasets que tienen fecha de vencimiento están al día: 54 de 67.")
- Solo `public/index.html` y `public/js/dashboard.js`: sin cambios en la API, la base ni las hojas de estilo

### Estados en los reportes PDF (2026-10)
- El reporte por Área ya no cuenta como vencidos a los datasets sin fecha de próxima actualización: van en su grupo, "Sin fecha (n)", al final, y una línea debajo de las tarjetas los cuenta
- Los reportes Estado General y por Área suman la tarjeta "Eventuales" (Total, Actualizados, Próximos, Vencidos y Eventuales): las tarjetas suman el total; los sin fecha, si hay, los aclara una línea (en el Estado General, que cuentan en la tasa como no al día)
- En administración, el filtro de la lista que decía "Al día" ahora dice "Actualizados" (son los que vencen en más de 60 días; los próximos siguen en "Vencen en menos de 60 días"). "Al día" queda para actualizados + próximos, como en la tasa y en el Cumplimiento
- Sin cambios en la API, la base, los crons ni los emails

### Rediseño de las páginas públicas (2026-10)
- Versión 2.0.0. Identidad visual nueva en las cinco páginas públicas: banda celeste con la ola, colores pastel de estado que pasan el contraste AA, el cuadrito de color como marca de cada conjunto de datos, y tipografía Bricolage Grotesque (títulos) y Figtree (texto), que llega también a administración (solo la letra)
- Encabezado, menú lateral y footer nuevos en las 13 páginas con carcasa: Inicio, Datasets, Calendario y Contacto a la vista en el encabezado; el menú lateral queda para Administración, Herramientas y Mi cuenta; footer azul con `RPAD v2.0.0` y el año automático. Se va el link roto "Verificar Sello" de Gestión y el menú lateral recupera su logo
- Portada nueva: índice de actualización, mosaico de todo el registro, qué vence en los próximos 12 meses (sin Chart.js), Vencidos, Próximos a vencer y Últimas cargas en el portal
- Datasets: los estados como botones con cantidades, orden (nombre, próximo vencimiento, área) y vista de lista, guardados en la URL; los links de siempre (`?estado=`, `?mes=`, `?tema=`, `?frecuencia=`, `?busqueda=`) siguen andando
- Calendario anual (vencidos, los 12 meses desde el actual y "Más adelante") sin FullCalendar: se van las flechas sin ícono y el idioma en inglés; el filtro de tema mira también el tema secundario
- Detalle y Contacto con la estética nueva; si falla la carga, las páginas lo dicen en lugar de quedar cargando o mostrar ceros
- Celular sin desbordes a 375 px, foco visible y `<label>` en todos los filtros
- Vista previa al compartir un link (metas Open Graph e `img/compartir.png`); `robots.txt` deja pasar solo a los robots de vista previa y sigue cerrado para los buscadores
- Solo archivos estáticos de `public/` (más la documentación): sin cambios en la API, la base, los crons ni los emails

### Aviso sin fecha sugerida y frecuencia acumulada (2026-10)
- El aviso de las Notas Digitales (interno y externo) ya no lleva la columna "Fecha sugerida de envío", que repetía en cada fila el mismo vencimiento: "Próximos a vencer" queda con Conjunto de datos, Área, Frecuencia y Datos solicitados, y el párrafo del aviso externo pide los datos "del período que se indica en cada caso"
- Si un aviso junta más de un vencimiento (la víspera de una licencia larga, o un aviso que se recupera tarde), las filas de "Próximos a vencer" van ordenadas por vencimiento, con una fila a todo el ancho "Vencen el dd/mm/aaaa" (o "Vence el …") antes de cada grupo, en el HTML, el texto y el PDF; el aviso de todos los días no cambia
- La frecuencia dice "(Acumulado)" cuando el pedido acumula desde el 1/1 del año con una frecuencia menor al año (por ejemplo, "Trimestralmente (Acumulado)"): en las tablas del aviso y de la reiteración, en el anexo, en el email a las áreas de los 40 días y en la vista previa del admin
- El anexo dice "Vence el dd/mm/aaaa · faltan N días" (o "Venció el … · hace N días") y el email de los 40 días va sin fecha; el admin dice "Vence" en la lista, en "Registrar actualización" y en el ciclo. Las notas ya generadas no cambian

### Vista previa como sale y aviso adelantado que no salió (2026-10)
- La vista previa de Correos (HTML, PDF y anexo) y "Enviarme una prueba" muestran la nota como saldría en la próxima corrida con notas, con la misma selección que la corrida: si hoy es un día no hábil o no se generan notas (licencia del firmante sin persona autorizada, o esa persona de licencia), la vista previa lo dice y todas muestran el día en que saldría
- Un aviso adelantado que no salió ya no deja al dataset sin aviso en su fecha, y ese aviso no cita la nota anticipada que no salió

### Aviso en su fecha con persona autorizada (2026-10)
- Durante la licencia del firmante titular con persona autorizada, la víspera sigue anticipando los avisos y, además, cada dataset adelantado vuelve a salir en un aviso en su fecha, presentado por la persona autorizada con las dos firmas y el párrafo que cita la nota anticipada
- La reiteración muestra cada dataset una sola vez y "Informado en" nombra todos sus avisos; Correos → Estado muestra esas fechas en "Próximas notas"

### Fechas de los datasets (2026-10)
- "Datos al", "Cargado en el portal" y la próxima actualización son tres datos distintos; la próxima y "Datos al" son siempre fin de mes (febrero, el 28)
- Tipo de pedido por dataset: las Notas Digitales, el anexo y el aviso a las áreas dicen qué datos se solicitan; cada nota guarda lo que pidió
- "Registrar actualización" propone la próxima con opciones, la persona elige, y al aprobarse queda en el historial de actualizaciones
- Admin renovado: lista con filtros por estado y tipo de pedido, "Datos publicados" y "Próximo pedido", y formulario con la sección "Actualización y pedido"
- Un solo cálculo de estado, en el servidor, con el estado Eventual; la tasa de actualización deja afuera a los eventuales (tablero, Estado General y reporte de Cumplimiento coinciden)
- El sitio público distingue "Datos al", "Cargado en el portal" y la próxima prevista en el detalle del dataset; el listado muestra "Datos al" y la próxima, y el CSV suma "Cargado en el portal"

### Mi Perfil en pestañas (2026-10)
- Mi Perfil en pestañas: Para revisar, Mis cambios, Mis datos y Mi firma; el email de las 14:00 abre Para revisar
- Gestión de cambios rediseñada: cada cambio es una fila que se despliega con lo viejo tachado y lo nuevo resaltado, y se aprueba (con confirmación) o se rechaza (con motivo) en la misma fila
- Para revisar con Pendientes y Revisados; Mis cambios separa los que esperan auditoría de los resueltos; de a 20 con "Ver 20 más"
- El editor ve en cada cambio si le toca auditarlo; las fechas que no cambiaron de día ya no figuran como cambiadas

### Editor y auditoría de cambios pendientes (2026-10)
- Rol `editor`: todo lo de un admin, pero audita cambios solo de respaldo (si ningún auditor está disponible) y en el panel solo crea y modifica lectores
- Mínimo de 2 auditores (superadmin o admins); el firmante titular sigue siendo superadmin o admin
- Recordatorio de las 14:00 (solo días hábiles) a quienes pueden auditar cada cambio, desde una hora después de propuesto
- Nota Digital de auditoría a la Dirección General para los cambios que el firmante no puede auditar, reiterada cada 5 días hábiles
- Días sin auditor: el formulario de licencias los advierte, quien propone un cambio sin nadie que lo audite recibe un aviso (una vez por cambio) con la fecha de vuelta, y Correos → Estado los muestra

### Días hábiles, licencias y firmas (2026-10)
- Todos los recordatorios automáticos salen solo en días hábiles (sin fines de semana ni los feriados nacionales fijos)
- Licencias de los administradores: durante la licencia no reciben emails; resumen al superadmin a la vuelta
- Firma propia en Mi Perfil y firmante titular de las Notas Digitales
- Personal contratado (vínculo "contrato"): en las notas, su firma lleva entre el nombre y el cargo, en letra más chica, "Personal contratado, cumpliendo funciones de", y los párrafos lo nombran "personal contratado, cumpliendo funciones de {cargo}"; Mi Perfil le muestra cómo sale. El personal de planta transitoria lleva su propio renglón, "Personal de planta transitoria, cumpliendo funciones de" (en los párrafos, en minúscula). Quien tiene otro vínculo firma como siempre
- Durante la licencia del firmante: avisos anticipados a la víspera, y notas presentadas por una persona autorizada (autorización por Nota Digital, dos firmas y cita de esa nota) o reiteraciones a la vuelta
- La persona autorizada puede tener una licencia propia que se superponga en parte con la del titular (la autorización se comunica igual en la víspera y los días en que la persona autorizada falta no se generan notas; el formulario lo advierte y Correos → Estado lo muestra como advertencia); si cubre todos los días hábiles de la del titular, no se puede autorizar. Desde el 27/10/2026 (decisión del usuario) también puede tomarse una licencia que cubra todos los días de la del titular: esos días no se presentan notas

### Usuarios y superadmin (2026-10)
- Rol `superadmin`, con la cuenta protegida y avisos por email de cambios hechos por otros admins
- Panel de usuarios: alta, edición, cargo y vínculo, roles, activación, links de acceso e historial
- Contraseñas por link de un solo uso (invitación y recuperación) y "¿Olvidaste tu contraseña?"
- Desactivar a alguien o cambiarle el rol tiene efecto inmediato
- Mínimo de 2 aprobadores activos para la doble verificación

### v1.5.0 (2026-02-06)
- Sistema de doble verificación para cambios en datasets: un operador propone y otro aprueba o rechaza.
- Nueva tabla `cambios_pendientes` con estados pendiente/aprobado/rechazado y validación JSON.
- Nuevo controlador `cambiosPendientesController.js` con endpoints para listar, aprobar y rechazar cambios.
- Las operaciones de crear, editar y eliminar datasets ahora pasan por la cola de aprobación.
- Registro de revisor y comentario de rechazo en cada cambio.
- Artículos gramaticales en tabla `areas`: columnas `articulo` y `articulo_superior` (ENUM el/la) para correcta visualización de nombres.
- Formulario de contacto público (`contacto.html`) con `contactoController.js`.
- Página de configuración de correos separada (`correos.html`).
- Página de perfil de usuario (`perfil.html`) para cambio de contraseña y datos personales.
- JavaScript compartido entre páginas (`main.js`).
- Mejoras en el generador de notas DOCX.
- Archivo de referencia `htaccess-frontend.txt` para configuración Apache.

### v1.4.0 (2025-12-10)
- Migración del sistema de formatos a relación Many-to-Many (N:M).
- Soporte para múltiples formatos por dataset (sin límite).
- Sistema de "chips" en la interfaz de administración para selección rápida de formatos.
- Normalización automática de nombres de formatos al importar desde Andino.
- Eliminación de columnas `formato_primario` y `formato_secundario`.
- Generador de notas administrativas en formato DOCX para solicitud de actualización de datasets.
- Soporte para notas internas (a Subsecretaría) y externas (a organismos).
- Selección múltiple de datasets con períodos pendientes en el generador.
- Formato de notas según Resolución 2820/22.
- Sistema de roles de usuario: `admin` (acceso completo) y `lector` (solo lectura).
- Usuarios con rol `lector` pueden ver todas las secciones pero no crear, editar ni eliminar.
- Middleware `adminOnly` para proteger rutas de escritura en el backend.
- Ocultamiento automático de botones de acción en frontend según rol.
- Calendario interactivo de vencimientos con FullCalendar.js.
- Vista mensual con navegación y colores por estado (verde/amarillo/rojo).
- Modal con listado de datasets al hacer clic en un día.
- Filtros por área y tema en el calendario.
- Exportación a iCal (.ics) compatible con Google Calendar, Outlook y Apple Calendar.
- Script `setup-admin.js` actualizado para solicitar rol al crear usuarios.

### v1.3.0 (2025-12-07)
- Sistema de gestión de áreas con CRUD completo
- Tabla `areas` estructurada con contacto y emails múltiples
- Notificaciones diferenciadas para gestión interna vs externa
- Nuevo tipo de notificación `area-aviso-40` para avisar a las áreas
- Sistema de reportes PDF con 4 tipos de reporte
- Tarjetas visuales en reportes Por Área e Historial
- Calendario de vencimientos en dashboard (próximos 12 meses)
- Tabla `notificaciones_log` para registro de emails enviados
- Fix área en detalle dataset: muestra correctamente el nombre

### v1.2.0 (2025-12-05)
- Integración con API de Andino (portal de datos abiertos)
- Flujo de 2 pasos para crear datasets con importación automática
- Botón "Actualizar desde portal" en edición
- Sistema de notificaciones por email
- Alertas automáticas según tipo de gestión y días restantes
- Panel de notificaciones en administración
- Endpoint de cron para ejecución automática
- Plantillas HTML institucionales para emails

### v1.1.0 (2025-12-04)
- Tablero de seguimiento rediseñado con hero section y gráfico de dona
- Campo `tipo_gestion` para diferenciar datasets internos/externos
- Estados "Atrasado" y "Sin respuesta" según tipo de gestión
- Stat cards clickeables con animaciones

### v1.0.0 (2025-11-30)
- Versión inicial
- CRUD de datasets
- Dashboard con estadísticas
- Autenticación JWT
- Panel de administración

---

## Licencia

Uso interno - Municipalidad de Comodoro Rivadavia

## Contacto

**Dirección de Datos Públicos y Comunicación**  
Dirección General de Modernización e Investigación Territorial  
Municipalidad de Comodoro Rivadavia

📧 datospublicos@comodoro.gov.ar  
🌐 https://datos.comodoro.gov.ar

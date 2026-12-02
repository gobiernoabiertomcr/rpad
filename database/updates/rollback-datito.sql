-- =====================================================
-- RPAD - Deshace migracion-datito.sql
-- =====================================================
-- Usar solo si hay que volver a la versión anterior del código.
-- ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto en phpMyAdmin (pestaña SQL).
-- Borra las siete tablas de Datito: se pierde lo guardado, es decir, el estado y los límites con quién los cambió, los cupos, el
-- uso de cada día (preguntas, errores y tokens), lo que falló, los datasets mostrados y la caché del catálogo y de los archivos.
-- Si hace falta conservarlo, exportar las siete tablas antes (phpMyAdmin > Exportar). Los usuarios y los datasets no se tocan.
-- La clave ANTHROPIC_API_KEY no está en la base: se borra aparte, en Setup Node.js App.
-- Si también se deshace el aviso por mail optativo, esto va antes que rollback-mi-espacio-evento-aviso-por-mail.sql: las vueltas
-- atrás van de la más nueva a la más vieja (la base no lo exige).
-- Mientras esté migracion-datito-cuentas.sql, correr primero rollback-datito-cuentas.sql: si esto va solo, queda datito_fichas
-- (la otra, corrida después, la borra igual y sin error).
-- Ninguna de las siete apunta a otra: se borran en el orden inverso al de la migración.
-- Se puede volver a correr: si las tablas ya no existen, se saltean.
-- =====================================================

SET NAMES utf8mb4;

DROP TABLE IF EXISTS `datito_archivos`;
DROP TABLE IF EXISTS `datito_catalogo`;
DROP TABLE IF EXISTS `datito_mostrados`;
DROP TABLE IF EXISTS `datito_fallidas`;
DROP TABLE IF EXISTS `datito_uso`;
DROP TABLE IF EXISTS `datito_cupos`;
DROP TABLE IF EXISTS `datito_config`;

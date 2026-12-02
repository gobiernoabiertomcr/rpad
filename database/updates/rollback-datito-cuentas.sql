-- =====================================================
-- RPAD - Deshace migracion-datito-cuentas.sql
-- =====================================================
-- Usar solo si hay que volver a la versión anterior del código.
-- ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto en phpMyAdmin (pestaña SQL).
-- Borra datito_fichas y las cuatro columnas: se pierden las fichas de los archivos (con quién y cuándo las revisó y las cambió), el
-- estado de las cuentas, las cuentas hechas y las pedidas sin ficha de cada día, y el archivo de cada cuenta que falló. Si hace
-- falta conservarlas, exportar datito_fichas antes (phpMyAdmin > Exportar). Lo demás de Datito (el estado, los límites, el uso, lo
-- que falló, los cupos y la caché) queda como estaba. Los usuarios y los datasets no se tocan.
-- Si también se deshace Datito, esto va antes que rollback-datito.sql: las vueltas atrás van de la más nueva a la más vieja.
-- Se puede correr antes o después de rollback-datito.sql sin error: si rollback-datito.sql ya se corrió solo, quedó
-- datito_fichas, y esto la borra y saltea las tres tablas que ya no están (ALTER TABLE IF EXISTS, MariaDB 10.5.2 o más); la base
-- queda sin Datito, como si se hubieran corrido en orden.
-- Se puede volver a correr: si la tabla, las columnas o el índice ya no están, se saltean.
-- =====================================================

SET NAMES utf8mb4;

DROP TABLE IF EXISTS `datito_fichas`;

ALTER TABLE IF EXISTS `datito_fallidas`
  DROP INDEX IF EXISTS `idx_datito_fallidas_recurso`,
  DROP COLUMN IF EXISTS `recurso_id`;

ALTER TABLE IF EXISTS `datito_uso`
  DROP COLUMN IF EXISTS `cuentas_sin_ficha`,
  DROP COLUMN IF EXISTS `cuentas`;

ALTER TABLE IF EXISTS `datito_config` DROP COLUMN IF EXISTS `cuentas`;

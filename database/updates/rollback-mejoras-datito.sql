-- =====================================================
-- RPAD - Deshace migracion-mejoras-datito.sql
-- =====================================================
-- Usar solo si hay que volver a la versión anterior del código.
-- ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto en phpMyAdmin (pestaña SQL).
-- Borra la tabla datito_archivos_fallidos y las cinco columnas que la migración sumó a datito_fallidas: se pierde lo guardado en
-- ellas, es decir, los archivos que no se pudieron leer y, de lo que falló, el archivo leído, lo buscado y lo que respondió Datito.
-- Las preguntas de lo que falló quedan. Si hace falta conservarlo, exportar las dos tablas antes (phpMyAdmin > Exportar).
-- Si también se deshace Datito entero, esto va antes que rollback-datito.sql: las vueltas atrás van de la más nueva a la más vieja.
-- Si rollback-datito.sql ya se corrió, el ALTER da error porque datito_fallidas ya no está: no hace falta nada más, la tabla de los
-- archivos fallidos ya se borró en la sentencia de antes.
-- Se puede volver a correr: si la tabla o las columnas ya no existen, se saltean.
-- =====================================================

SET NAMES utf8mb4;

DROP TABLE IF EXISTS `datito_archivos_fallidos`;

ALTER TABLE `datito_fallidas`
  DROP COLUMN IF EXISTS `archivo`,
  DROP COLUMN IF EXISTS `formato`,
  DROP COLUMN IF EXISTS `url`,
  DROP COLUMN IF EXISTS `buscado`,
  DROP COLUMN IF EXISTS `respuesta`;

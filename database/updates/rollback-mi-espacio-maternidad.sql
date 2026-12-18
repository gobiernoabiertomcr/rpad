-- =====================================================
-- RPAD - Deshace migracion-mi-espacio-maternidad.sql
-- =====================================================
-- Usar solo si hay que volver a la versión anterior del código.
-- ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto en phpMyAdmin (pestaña SQL).
-- Hace falta solo si ya se cargó alguna licencia por maternidad: el código anterior anda con la migración puesta, pero no
-- conoce el tipo y no la contaría como ausencia. Para saber cuántas hay, en la misma pestaña SQL (solo las cuenta):
--   SELECT COUNT(*) FROM mi_espacio_licencias WHERE tipo = 'maternidad';
-- Las licencias por maternidad pasan a médica extraordinaria, con sus fechas y sin cambiar la fecha de su nota (updated_at):
-- es de día entero y no tiene tope, así que siguen contando como ausencia, siguen en Configuración → Licencias y no le
-- descuentan ningún saldo a nadie. Se pierde la fecha probable de parto (se borra la columna fecha_parto), y la nota de esas
-- licencias pasa a decir «licencia médica extraordinaria por N días hábiles». Si hace falta conservarla, exportar la tabla
-- antes. Al final, el tipo de las licencias de Mi espacio vuelve a sus diez valores. Los usuarios y lo demás de Mi espacio no
-- se tocan.
-- Si también se deshacen el plazo del franco (rollback-mi-espacio-franco-plazo.sql) o los días restituidos
-- (rollback-mi-espacio-restituciones.sql), esto va antes, en el orden inverso al de las migraciones: la columna va después
-- de mes_horas, y la vuelta atrás de los días restituidos deja el tipo en nueve valores, sin 'maternidad'.
-- Se puede volver a correr: lo que ya no está se saltea.
-- =====================================================

SET NAMES utf8mb4;

UPDATE `mi_espacio_licencias` SET `tipo` = 'medica_extraordinaria', `updated_at` = `updated_at` WHERE `tipo` = 'maternidad';
ALTER TABLE `mi_espacio_licencias` MODIFY `tipo` enum('vacaciones','franquicia','estudios','medica','medica_extraordinaria','familiar','franco','horas_a_favor','uso_autorizado','restituidos') NOT NULL;
ALTER TABLE `mi_espacio_licencias` DROP COLUMN IF EXISTS `fecha_parto`;

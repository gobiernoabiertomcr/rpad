-- =====================================================
-- RPAD - Deshace migracion-planta-transitoria.sql
-- =====================================================
-- Usar solo si hay que volver a la versión anterior del código.
-- ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto en phpMyAdmin (pestaña SQL).
-- Hace falta si alguien ya tiene el vínculo nuevo: el código anterior anda con la migración puesta, pero no lo conoce, así que
-- esa persona queda sin modalidad en Mi espacio, y guardarla en Configuración → Usuarios le deja el vínculo vacío.
-- Para saber cuántas personas lo tienen, en la misma pestaña SQL (solo las cuenta):
--   SELECT COUNT(*) FROM usuarios WHERE vinculo = 'planta_transitoria';
-- Esas personas pasan a planta permanente, la misma modalidad, sin cambiar updated_at (no es un guardado de nadie): siguen con
-- sus licencias y los topes de la planta, y sus notas salen sin el renglón de la planta transitoria.
-- Pero el vínculo anterior de cada una no se recupera: el historial conserva 'planta_transitoria' en los cambios ya hechos, y
-- el código anterior lo muestra vacío.
-- Se pierden las horas de franquicia de cada año (se borra la columna horas_franquicia): vuelven a 42. Para saber cuántos
-- años tienen otro número, en la misma pestaña SQL (solo los cuenta):
--   SELECT COUNT(*) FROM mi_espacio_anios WHERE horas_franquicia IS NOT NULL;
-- Al final, el vínculo vuelve a sus tres valores. Lo demás de usuarios y de Mi espacio no se toca.
-- Si también se deshacen Mi espacio (rollback-mi-espacio.sql) o el superadmin (rollback-usuarios-superadmin.sql), esto va
-- antes, en el orden inverso al de las migraciones: la columna está en mi_espacio_anios, y el vínculo, en usuarios.
-- Se puede volver a correr: lo que ya no está se saltea.
-- =====================================================

SET NAMES utf8mb4;

UPDATE `usuarios` SET `vinculo` = 'planta_permanente', `updated_at` = `updated_at` WHERE `vinculo` = 'planta_transitoria';
ALTER TABLE `usuarios` MODIFY `vinculo` enum('planta_permanente','planta_politica','contrato') DEFAULT NULL;
ALTER TABLE `mi_espacio_anios` DROP COLUMN IF EXISTS `horas_franquicia`;

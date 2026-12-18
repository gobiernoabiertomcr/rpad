-- =====================================================
-- RPAD - Mi espacio: la licencia por maternidad
-- =====================================================
-- Spec: docs/superpowers/specs/2026-12-18-mi-espacio-licencia-maternidad-design.md (secciones 3.2 y 11)
-- Solo agrega: no borra columnas ni datos, y el código anterior sigue funcionando con esta estructura (no conoce el tipo
-- nuevo ni la columna, no la lee y nunca guarda 'maternidad').
-- Tipo nuevo de mi_espacio_licencias, al final de la lista (el MODIFY lleva la lista entera):
--   'maternidad' («Maternidad»): la licencia por maternidad, de 180 días corridos, que se carga desde Mi espacio con la fecha
--   probable de parto. Lo valida la API, sin CHECK.
-- Columna nueva de mi_espacio_licencias, después de mes_horas:
--   fecha_parto: la fecha probable de parto de una licencia por maternidad, la del certificado médico. La escribe solo el
--   servidor, con la que llega en el cuerpo de una maternidad; en cualquier otro tipo, NULL. Lo valida la API, sin CHECK.
-- No carga datos: no hay ninguna maternidad cargada de otra forma, y un UPDATE movería updated_at, que es la fecha de las
-- notas de licencia. Lo ya cargado queda con fecha_parto en NULL.
-- ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-franco-plazo.sql (phpMyAdmin > base del
-- RPAD > pestaña SQL, pegar y Continuar). Es obligatoria: el código nuevo lee la columna cada vez que lee lo cargado de una
-- persona (estadosDe), así que sin ella da «Unknown column»: el Resumen, las licencias, las horas extras, la nota de licencia
-- y todo lo de Mi espacio que lee el estado de una persona dan error para todos, y la corrida de la mañana anota el error.
-- Después de esta migración no se vuelve a correr migracion-mi-espacio-restituciones.sql: su MODIFY deja el tipo sin
-- 'maternidad', y las licencias por maternidad quedarían con el tipo vacío.
-- Se puede volver a correr: el MODIFY del tipo deja lo mismo, y si la columna ya existe, se saltea.
-- Para deshacer: rollback-mi-espacio-maternidad.sql
-- =====================================================

SET NAMES utf8mb4;

ALTER TABLE `mi_espacio_licencias` MODIFY `tipo` enum('vacaciones','franquicia','estudios','medica','medica_extraordinaria','familiar','franco','horas_a_favor','uso_autorizado','restituidos','maternidad') NOT NULL;

ALTER TABLE `mi_espacio_licencias` ADD COLUMN IF NOT EXISTS `fecha_parto` date DEFAULT NULL AFTER `mes_horas`;

-- Para verificar, en la misma pestaña SQL: el tipo tiene que terminar en 'maternidad'
--   SHOW COLUMNS FROM mi_espacio_licencias LIKE 'tipo';
-- y la columna tiene que dar 1 fila (fecha_parto, date, YES, NULL)
--   SHOW COLUMNS FROM mi_espacio_licencias LIKE 'fecha_parto';

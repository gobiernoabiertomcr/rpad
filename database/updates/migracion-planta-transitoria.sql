-- =====================================================
-- RPAD - La planta transitoria
-- =====================================================
-- Spec: docs/superpowers/specs/2026-12-18-planta-transitoria-design.md (sección «La base»)
-- Solo agrega: no borra columnas ni datos, y el código anterior sigue funcionando con esta estructura (no conoce el vínculo
-- nuevo, lo rechaza con 400 y nunca guarda 'planta_transitoria'; no lee la columna).
-- Vínculo nuevo de usuarios, al final de la lista (el MODIFY lleva la lista entera):
--   'planta_transitoria' («Planta transitoria»): en Mi espacio es la modalidad planta, con las mismas licencias que la planta
--   permanente, y en las notas tiene su propio renglón. Lo valida la API, sin CHECK.
-- Columna nueva de mi_espacio_anios, después de estudios:
--   horas_franquicia: las horas de franquicia de esa persona en ese año, de 1 a 42; NULL es 42. La escribe la persona desde
--   «Mis vacaciones y saldos». Lo valida la API, sin CHECK.
-- No carga datos: un UPDATE movería updated_at. Lo ya cargado queda con horas_franquicia en NULL (42), y el vínculo de cada
-- persona se cambia en Configuración → Usuarios, después de subir el código nuevo y con la página recargada (una pestaña
-- abierta de antes no tiene la opción y, al guardar, dejaría el vínculo vacío).
-- ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-maternidad.sql (phpMyAdmin > base del RPAD >
-- pestaña SQL, pegar y Continuar). Es obligatoria: el código nuevo lee la columna cada vez que lee lo cargado de una persona
-- (estadosDe), así que sin ella da «Unknown column»: el Resumen, las licencias, las horas extras, la nota de licencia y todo
-- lo de Mi espacio que lee el estado de una persona dan error para todos, y la corrida de la mañana anota el error.
-- Se puede volver a correr: el MODIFY del vínculo deja lo mismo, y si la columna ya existe, se saltea.
-- Para deshacer: rollback-planta-transitoria.sql
-- =====================================================

SET NAMES utf8mb4;

ALTER TABLE `usuarios` MODIFY `vinculo` enum('planta_permanente','planta_politica','contrato','planta_transitoria') DEFAULT NULL;

ALTER TABLE `mi_espacio_anios` ADD COLUMN IF NOT EXISTS `horas_franquicia` tinyint(4) DEFAULT NULL AFTER `estudios`;

-- Para verificar, en la misma pestaña SQL: el vínculo tiene que terminar en 'planta_transitoria'
--   SHOW COLUMNS FROM usuarios LIKE 'vinculo';
-- y la columna tiene que dar 1 fila (horas_franquicia, tinyint(4), YES, NULL)
--   SHOW COLUMNS FROM mi_espacio_anios LIKE 'horas_franquicia';

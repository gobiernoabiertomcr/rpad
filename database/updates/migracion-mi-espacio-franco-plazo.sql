-- =====================================================
-- RPAD - Mi espacio: el plazo nuevo del franco compensatorio de planta
-- =====================================================
-- Spec: docs/superpowers/specs/2026-12-14-mi-espacio-franco-plazo-design.md (secciones 5 y 11)
-- Solo agrega: no borra columnas ni datos, y el código anterior sigue funcionando con esta estructura (no conoce la columna
-- nueva y no la lee; un franco que cargue queda con mes_horas en NULL).
-- Columna nueva de mi_espacio_licencias, después de horas_acumuladas:
--   mes_horas: el mes de las horas extras de un franco compensatorio, 'AAAA-MM'. La escribe solo el servidor: al cargar un
--   franco, el mes del día de la carga menos dos (un franco se carga dentro de M+2 y su día va del 1 de M+2 al último día de
--   M+3); una corrección no la cambia. En cualquier otro tipo, NULL. Lo ya cargado queda en NULL y se lee con el mes de su día
--   menos dos, que es la regla anterior. Lo valida la API, sin CHECK.
--   No carga datos a propósito: un UPDATE movería updated_at, que es la fecha de las notas de licencia.
-- ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-horas-acumuladas.sql (phpMyAdmin > base del
-- RPAD > pestaña SQL, pegar y Continuar). Es obligatoria: el código nuevo lee la columna cada vez que lee lo cargado de una
-- persona (estadosDe), así que sin ella da «Unknown column»: el Resumen, las licencias, las horas extras, la nota de licencia y
-- todo lo de Mi espacio que lee el estado de una persona dan error para todos, y la corrida de la mañana anota el error.
-- Se puede volver a correr: si la columna ya existe, se saltea.
-- Para deshacer: rollback-mi-espacio-franco-plazo.sql
-- =====================================================

SET NAMES utf8mb4;

ALTER TABLE `mi_espacio_licencias` ADD COLUMN IF NOT EXISTS `mes_horas` char(7) DEFAULT NULL AFTER `horas_acumuladas`;

-- Para verificar, en la misma pestaña SQL: tiene que dar 1 fila (mes_horas, char(7), YES, NULL)
--   SHOW COLUMNS FROM mi_espacio_licencias LIKE 'mes_horas';

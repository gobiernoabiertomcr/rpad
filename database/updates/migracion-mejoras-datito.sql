-- =====================================================
-- RPAD - Datito en Datasets: el archivo leído, lo buscado y los archivos que no se pudieron leer (mejoras de la entrega 1)
-- =====================================================
-- Spec: docs/superpowers/specs/2026-12-03-datito-mejoras-entrega-1-design.md (sección 6)
-- Solo agrega: no borra columnas ni datos. El código anterior no las lee: sigue funcionando con esta estructura.
-- Sin CHECK: valida la API.
--   datito_fallidas suma cinco columnas al final, en NULL en lo que ya estaba guardado: archivo (el nombre del archivo leído,
--   hasta 255), formato (hasta 20), url (hasta 1000: se guarda con la fila, así el enlace sigue aunque el catálogo cambie),
--   buscado (los textos que se buscaron en el archivo, en JSON, con el mismo tapado que la pregunta) y respuesta (qué respondió
--   Datito en la que no sirvió, una de estas claves, que quedan en la base:
--   filas, sin_filas, dataset, sin_archivo, no_legible, no_esta, cuenta, sin_contexto o respaldo).
--   datito_archivos_fallidos: una fila por archivo del portal y motivo de la lectura (tamano, tiempo, formato, roto o host), con
--   el dataset (FK a datasets ON DELETE CASCADE), el nombre, el formato, la URL, las veces y la última vez. Se borra a los 90 días
--   sin fallar.
-- Las horas son DATETIME escritas con ahoraArgentina(), nunca NOW() (en el Docker local da UTC).
-- ORDEN: correr ANTES de subir el código nuevo, después de migracion-datito.sql (phpMyAdmin > base del RPAD > pestaña SQL, pegar y
-- Continuar). Es obligatoria: el código nuevo escribe estas columnas al guardar lo que falló, suma en la tabla nueva cada vez que un
-- archivo no se puede leer, la limpia a lo sumo una vez por hora (con la limpieza de un pedido a /api/datito/) y las lee en
-- Configuración → Datito; sin ellas, lo que falló no se guarda y Configuración → Datito da error.
-- Se puede volver a correr: si una columna o la tabla ya existen, se saltean, y lo guardado no se toca.
-- Para deshacer: rollback-mejoras-datito.sql
-- =====================================================

SET NAMES utf8mb4;

ALTER TABLE `datito_fallidas`
  ADD COLUMN IF NOT EXISTS `archivo` varchar(255) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `formato` varchar(20) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `url` varchar(1000) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `buscado` text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `respuesta` varchar(20) DEFAULT NULL;

CREATE TABLE IF NOT EXISTS `datito_archivos_fallidos` (
  `recurso_id` varchar(64) NOT NULL,
  `motivo` varchar(10) NOT NULL,
  `dataset_id` int(11) DEFAULT NULL,
  `nombre` varchar(255) NOT NULL DEFAULT '',
  `formato` varchar(20) NOT NULL DEFAULT '',
  `url` varchar(1000) NOT NULL DEFAULT '',
  `veces` int(11) NOT NULL DEFAULT 1,
  `ultima_at` datetime NOT NULL,
  PRIMARY KEY (`recurso_id`, `motivo`),
  KEY `fk_datito_archivos_fallidos_dataset` (`dataset_id`),
  CONSTRAINT `fk_datito_archivos_fallidos_dataset` FOREIGN KEY (`dataset_id`) REFERENCES `datasets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Para verificar, en la misma pestaña SQL: tiene que dar 8 filas (las siete tablas de Datito y la de los archivos fallidos)
--   SHOW TABLES LIKE 'datito%';
-- y las cinco columnas nuevas de lo que falló, 5 filas
--   SHOW COLUMNS FROM datito_fallidas WHERE Field IN ('archivo', 'formato', 'url', 'buscado', 'respuesta');

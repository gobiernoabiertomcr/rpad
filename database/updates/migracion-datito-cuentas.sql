-- =====================================================
-- RPAD - Datito en Datasets: las fichas de los archivos y las cuentas (entrega 2)
-- =====================================================
-- Spec: docs/superpowers/specs/2026-12-01-datito-fichas-y-cuentas-design.md (sección 6.1)
-- Solo agrega: una tabla y cuatro columnas, sin borrar columnas ni datos. El código anterior no las lee: sigue funcionando con esta
-- estructura. Sin CHECK (valida la API).
--   datito_fichas: la ficha de cada archivo del portal, una por recurso (recurso_id, la clave), con su dataset (FK a datasets ON
--   DELETE CASCADE: borrar el dataset borra sus fichas), el estado (sin_revisar, para_revisar o revisada; sin_revisar al crearla) y
--   por qué pasó a revisar, la ficha (JSON), la forma del archivo al guardarla (sus hojas y sus columnas, JSON), si la propuso la IA,
--   de qué archivo hermano se copió, y quién y cuándo la revisó y la cambió (FK a usuarios ON DELETE SET NULL).
--   Las fichas no se borran solas: son configuración, no registro.
--   datito_config.cuentas: apagadas, piloto o publicas, después de estado. Las cuentas nacen apagadas: la fila 1 queda en apagadas.
--   datito_uso.cuentas y datito_uso.cuentas_sin_ficha: las cuentas hechas y las pedidas sobre un archivo sin ficha revisada, de cada
--   día, en 0, después de votos_si.
--   datito_fallidas.recurso_id: el archivo de una cuenta que falló, si hay, después de dataset_id, sin FK (es un recurso del portal)
--   y con índice: las pedidas se cuentan por archivo. Lo que falló antes queda sin archivo (NULL).
-- Las horas son DATETIME escritas con ahoraArgentina(), nunca NOW() (en el Docker local da UTC).
-- ORDEN: correr ANTES de subir el código nuevo, después de migracion-datito.sql (phpMyAdmin > base del RPAD > pestaña SQL, pegar y
-- Continuar). Es obligatoria: el código nuevo lee y escribe la tabla y las cuatro columnas (la configuración, en cada pedido a
-- /api/datito/ y en Configuración → Datito); sin ellas, esos pedidos dan error.
-- Se puede volver a correr: si la tabla, una columna o el índice ya están, se saltean (CREATE TABLE IF NOT EXISTS, ADD COLUMN IF NOT
-- EXISTS y ADD INDEX IF NOT EXISTS de MariaDB), y lo guardado no se pisa (si ya se prendieron las cuentas, quedan como estaban).
-- Para deshacer: rollback-datito-cuentas.sql
-- =====================================================

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `datito_fichas` (
  `recurso_id` varchar(64) NOT NULL,
  `dataset_id` int(11) NOT NULL,
  `estado` enum('sin_revisar','para_revisar','revisada') NOT NULL DEFAULT 'sin_revisar',
  `motivo` varchar(300) DEFAULT NULL,
  `ficha` mediumtext NOT NULL,
  `forma` text NOT NULL,
  `propuesta_ia` tinyint(1) NOT NULL DEFAULT 0,
  `copiada_de` varchar(64) DEFAULT NULL,
  `revisada_por` int(11) DEFAULT NULL,
  `cambiada_por` int(11) DEFAULT NULL,
  `revisada_at` datetime DEFAULT NULL,
  `cambiada_at` datetime DEFAULT NULL,
  `creada_at` datetime NOT NULL,
  PRIMARY KEY (`recurso_id`),
  KEY `fk_datito_fichas_dataset` (`dataset_id`),
  KEY `fk_datito_fichas_revisada_por` (`revisada_por`),
  KEY `fk_datito_fichas_cambiada_por` (`cambiada_por`),
  CONSTRAINT `fk_datito_fichas_dataset` FOREIGN KEY (`dataset_id`) REFERENCES `datasets` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_datito_fichas_revisada_por` FOREIGN KEY (`revisada_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_datito_fichas_cambiada_por` FOREIGN KEY (`cambiada_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `datito_config` ADD COLUMN IF NOT EXISTS `cuentas` enum('apagadas','piloto','publicas') NOT NULL DEFAULT 'apagadas' AFTER `estado`;

ALTER TABLE `datito_uso`
  ADD COLUMN IF NOT EXISTS `cuentas` int(11) NOT NULL DEFAULT 0 AFTER `votos_si`,
  ADD COLUMN IF NOT EXISTS `cuentas_sin_ficha` int(11) NOT NULL DEFAULT 0 AFTER `cuentas`;

ALTER TABLE `datito_fallidas`
  ADD COLUMN IF NOT EXISTS `recurso_id` varchar(64) DEFAULT NULL AFTER `dataset_id`,
  ADD INDEX IF NOT EXISTS `idx_datito_fallidas_recurso` (`recurso_id`);

-- Para verificar, en la misma pestaña SQL: tiene que dar 8 filas (las ocho tablas de Datito, con datito_fichas)
--   SHOW TABLES LIKE 'datito%';
-- las columnas nuevas, 4 filas (cuentas en datito_config y en datito_uso, cuentas_sin_ficha en datito_uso y recurso_id en datito_fallidas)
--   SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('datito_config', 'datito_uso', 'datito_fallidas') AND COLUMN_NAME IN ('cuentas', 'cuentas_sin_ficha', 'recurso_id');
-- y la configuración, 1 fila: la 1, con el estado de Datito como estaba y las cuentas apagadas (si nadie las prendió antes)
--   SELECT id, estado, cuentas FROM datito_config;

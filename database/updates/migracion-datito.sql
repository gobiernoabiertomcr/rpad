-- =====================================================
-- RPAD - Datito en Datasets: las tablas de Datito (entrega 1)
-- =====================================================
-- Spec: docs/superpowers/specs/2026-11-30-datito-en-datasets-design.md (sección 8)
-- Solo agrega: no borra columnas ni datos. El código anterior no las lee: sigue funcionando con esta estructura.
-- Siete tablas nuevas, sin CHECK (valida la API). Ninguna apunta a otra de las siete: apuntan a usuarios y a datasets.
--   datito_config: una sola fila (id = 1, la carga esta migración), con el estado (apagado, piloto o publico; apagado al crearla),
--   los tres límites (10 por hora por persona, 60 por hora por conexión y 500 por día en el sitio), la última limpieza, la última
--   lectura del catálogo del portal, y quién y cuándo cambió la configuración (FK a usuarios ON DELETE SET NULL).
--   datito_cupos: los contadores de los límites y los votos de «¿Te sirvió?», una fila por tipo, clave y ventana (la hora,
--   AAAA-MM-DD HH, o el día, AAAA-MM-DD). La clave es un hash (HMAC): no se guardan la IP ni el identificador del navegador. Se
--   borra a los 2 días.
--   datito_uso: una fila por día, con las preguntas, las llamadas al modelo, las respuestas redactadas, los errores, los archivos
--   no leídos, los «Sí» de «¿Te sirvió?» y los tokens, para el gasto estimado.
--   datito_fallidas: lo que falló (no está, sin filas, una cuenta o no sirvió), con la pregunta sin datos personales y el dataset,
--   si hay (FK a datasets ON DELETE SET NULL). Se borra a los 90 días.
--   datito_mostrados: qué dataset se mostró cada día y cuántas veces (FK a datasets ON DELETE CASCADE).
--   datito_catalogo: los metadatos del portal, un dataset por fila (slug y JSON), con la hora de lectura.
--   datito_archivos: la caché de los archivos leídos, uno por recurso del portal: la URL, las columnas (JSON), las filas (JSON
--   comprimido con gzip), el tamaño y la hora de lectura. Vale 24 horas.
-- Las horas son DATETIME escritas con ahoraArgentina(), nunca NOW() (en el Docker local da UTC).
-- ORDEN: correr ANTES de subir el código nuevo, después de migracion-mi-espacio-evento-aviso-por-mail.sql (phpMyAdmin > base del
-- RPAD > pestaña SQL, pegar y Continuar). Es obligatoria: el código nuevo lee y escribe estas tablas en cada pedido a /api/datito/
-- (también GET /api/datito/estado, que pide cada visita a Datasets) y en Configuración → Datito; sin ellas, esos pedidos dan error.
-- Se puede volver a correr: si una tabla ya existe, se saltea, y la fila 1 no se pisa (INSERT IGNORE: si ya se cambiaron el estado
-- o los límites, quedan como estaban).
-- Para deshacer: rollback-datito.sql
-- =====================================================

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `datito_config` (
  `id` tinyint(4) NOT NULL,
  `estado` enum('apagado','piloto','publico') NOT NULL DEFAULT 'apagado',
  `limite_persona_hora` smallint(6) NOT NULL DEFAULT 10,
  `limite_conexion_hora` smallint(6) NOT NULL DEFAULT 60,
  `limite_sitio_dia` int(11) NOT NULL DEFAULT 500,
  `limpieza_at` datetime DEFAULT NULL,
  `catalogo_at` datetime DEFAULT NULL,
  `cambiado_por` int(11) DEFAULT NULL,
  `cambiado_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_datito_config_usuario` (`cambiado_por`),
  CONSTRAINT `fk_datito_config_usuario` FOREIGN KEY (`cambiado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `datito_cupos` (
  `tipo` enum('persona','conexion','sitio','voto') NOT NULL,
  `clave` char(64) NOT NULL,
  `ventana` varchar(13) NOT NULL,
  `cantidad` int(11) NOT NULL DEFAULT 0,
  `creado_at` datetime NOT NULL,
  PRIMARY KEY (`tipo`, `clave`, `ventana`),
  KEY `idx_datito_cupos_creado` (`creado_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `datito_uso` (
  `fecha` date NOT NULL,
  `preguntas` int(11) NOT NULL DEFAULT 0,
  `llamadas` int(11) NOT NULL DEFAULT 0,
  `redactadas` int(11) NOT NULL DEFAULT 0,
  `errores` int(11) NOT NULL DEFAULT 0,
  `archivos_no_leidos` int(11) NOT NULL DEFAULT 0,
  `votos_si` int(11) NOT NULL DEFAULT 0,
  `tokens_entrada` bigint(20) NOT NULL DEFAULT 0,
  `tokens_salida` bigint(20) NOT NULL DEFAULT 0,
  `tokens_cache_escritura` bigint(20) NOT NULL DEFAULT 0,
  `tokens_cache_lectura` bigint(20) NOT NULL DEFAULT 0,
  PRIMARY KEY (`fecha`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `datito_fallidas` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `creada_at` datetime NOT NULL,
  `pregunta` varchar(600) NOT NULL,
  `motivo` enum('no_esta','sin_filas','cuenta','no_sirvio') NOT NULL,
  `dataset_id` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_datito_fallidas_creada` (`creada_at`),
  KEY `fk_datito_fallidas_dataset` (`dataset_id`),
  CONSTRAINT `fk_datito_fallidas_dataset` FOREIGN KEY (`dataset_id`) REFERENCES `datasets` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `datito_mostrados` (
  `fecha` date NOT NULL,
  `dataset_id` int(11) NOT NULL,
  `veces` int(11) NOT NULL DEFAULT 0,
  PRIMARY KEY (`fecha`, `dataset_id`),
  KEY `fk_datito_mostrados_dataset` (`dataset_id`),
  CONSTRAINT `fk_datito_mostrados_dataset` FOREIGN KEY (`dataset_id`) REFERENCES `datasets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `datito_catalogo` (
  `slug` varchar(120) NOT NULL,
  `datos` mediumtext NOT NULL,
  `leido_at` datetime NOT NULL,
  PRIMARY KEY (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `datito_archivos` (
  `recurso_id` varchar(64) NOT NULL,
  `url` varchar(1000) NOT NULL,
  `columnas` text NOT NULL,
  `filas` mediumblob NOT NULL,
  `bytes` int(11) NOT NULL,
  `leido_at` datetime NOT NULL,
  PRIMARY KEY (`recurso_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `datito_config` (`id`) VALUES (1);

-- Para verificar, en la misma pestaña SQL: tiene que dar 7 filas (las siete tablas de Datito)
--   SHOW TABLES LIKE 'datito%';
-- y la configuración, 1 fila: la 1, apagado, con los límites 10, 60 y 500 (si nadie los cambió antes)
--   SELECT id, estado, limite_persona_hora, limite_conexion_hora, limite_sitio_dia FROM datito_config;

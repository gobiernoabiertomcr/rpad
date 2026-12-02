-- =====================================================
-- RPAD - Registro Permanente de Actualización de Datasets
-- Estructura de la base de datos (MariaDB 10.6+)
-- =====================================================
-- Generado desde la estructura de producción (MariaDB 10.11) el 2026-10-12.
-- Incluye todas las tablas, índices y claves foráneas, y los catálogos
-- (temas, frecuencias, formatos). NO incluye usuarios, áreas, datasets ni
-- ningún otro dato real: este archivo es público en el repositorio.
--
-- Instalación en una base vacía:
--   1. Importar este archivo (phpMyAdmin > Importar, o mysql < schema.sql)
--   2. Crear el primer administrador: npm run setup-admin
--
-- No tiene DROP TABLE: si se importa por error sobre una base existente,
-- falla en lugar de borrar datos.
--
-- Si cambiás la estructura (migraciones en database/updates/), actualizá
-- también este archivo: tests/schema.test.js compara ambos.
-- =====================================================

/*M!999999\- enable the sandbox mode */ 

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `areas` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(200) NOT NULL,
  `articulo` enum('el','la') NOT NULL DEFAULT 'la',
  `area_superior` varchar(300) DEFAULT NULL,
  `articulo_superior` enum('el','la') DEFAULT 'la',
  `ambito` enum('municipal','externo') NOT NULL DEFAULT 'municipal',
  `email_principal` varchar(150) DEFAULT NULL,
  `email_secundario` varchar(150) DEFAULT NULL,
  `telefono_area` varchar(50) DEFAULT NULL,
  `celular_area` varchar(50) DEFAULT NULL,
  `nombre_contacto` varchar(150) DEFAULT NULL,
  `telefono_contacto` varchar(50) DEFAULT NULL,
  `email_contacto` varchar(150) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre_unique` (`nombre`),
  KEY `idx_areas_nombre` (`nombre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `cambios_pendientes` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `tipo_cambio` enum('crear','editar','eliminar') NOT NULL,
  `dataset_id` int(11) DEFAULT NULL,
  `datos_nuevos` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`datos_nuevos`)),
  `datos_anteriores` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`datos_anteriores`)),
  `usuario_id` int(11) NOT NULL,
  `estado` enum('pendiente','aprobado','rechazado') DEFAULT 'pendiente',
  `revisor_id` int(11) DEFAULT NULL,
  `comentario_rechazo` text DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `revisado_at` timestamp NULL DEFAULT NULL,
  `primer_recordatorio_at` datetime DEFAULT NULL,
  `revisado_como_respaldo` tinyint(1) NOT NULL DEFAULT 0,
  `aviso_sin_auditores_at` datetime DEFAULT NULL,
  `revisado_sin_responsabilidad` tinyint(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `revisor_id` (`revisor_id`),
  KEY `idx_estado` (`estado`),
  KEY `idx_usuario` (`usuario_id`),
  KEY `idx_dataset` (`dataset_id`),
  KEY `idx_created` (`created_at`),
  CONSTRAINT `cambios_pendientes_ibfk_1` FOREIGN KEY (`dataset_id`) REFERENCES `datasets` (`id`) ON DELETE CASCADE,
  CONSTRAINT `cambios_pendientes_ibfk_2` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE,
  CONSTRAINT `cambios_pendientes_ibfk_3` FOREIGN KEY (`revisor_id`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `dataset_formatos` (
  `dataset_id` int(11) NOT NULL,
  `formato_id` int(11) NOT NULL,
  PRIMARY KEY (`dataset_id`,`formato_id`),
  KEY `formato_id` (`formato_id`),
  CONSTRAINT `dataset_formatos_ibfk_1` FOREIGN KEY (`dataset_id`) REFERENCES `datasets` (`id`) ON DELETE CASCADE,
  CONSTRAINT `dataset_formatos_ibfk_2` FOREIGN KEY (`formato_id`) REFERENCES `formatos` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `datasets` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `titulo` varchar(200) NOT NULL,
  `descripcion` text DEFAULT NULL,
  `area_id` int(11) NOT NULL,
  `frecuencia_id` int(11) NOT NULL,
  `ultima_actualizacion` date DEFAULT NULL,
  `datos_al` date DEFAULT NULL,
  `proxima_actualizacion` date DEFAULT NULL,
  `tema_principal_id` int(11) NOT NULL,
  `tema_secundario_id` int(11) DEFAULT NULL,
  `url_dataset` varchar(500) DEFAULT NULL,
  `observaciones` text DEFAULT NULL,
  `que_se_solicita` text DEFAULT NULL,
  `tipo_pedido` enum('acumulado','foto','anio_anterior','ejercicio','edicion','relevamiento','eventual') DEFAULT NULL,
  `tipo_gestion` enum('interna','externa') NOT NULL DEFAULT 'externa',
  `requiere_nota` tinyint(1) DEFAULT NULL,
  `activo` tinyint(1) DEFAULT 1,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_datasets_tema_principal` (`tema_principal_id`),
  KEY `idx_datasets_tema_secundario` (`tema_secundario_id`),
  KEY `idx_datasets_frecuencia` (`frecuencia_id`),
  KEY `idx_datasets_proxima_actualizacion` (`proxima_actualizacion`),
  KEY `idx_datasets_activo` (`activo`),
  KEY `idx_datasets_area_id` (`area_id`),
  CONSTRAINT `datasets_ibfk_1` FOREIGN KEY (`frecuencia_id`) REFERENCES `frecuencias` (`id`),
  CONSTRAINT `datasets_ibfk_2` FOREIGN KEY (`tema_principal_id`) REFERENCES `temas` (`id`),
  CONSTRAINT `datasets_ibfk_3` FOREIGN KEY (`tema_secundario_id`) REFERENCES `temas` (`id`),
  CONSTRAINT `fk_datasets_area` FOREIGN KEY (`area_id`) REFERENCES `areas` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `formatos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(50) NOT NULL,
  `habitual` tinyint(1) DEFAULT 0,
  `extension` varchar(20) DEFAULT NULL,
  `tipo_mime` varchar(100) DEFAULT NULL,
  `activo` tinyint(1) DEFAULT 1,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `frecuencias` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(50) NOT NULL,
  `dias` int(11) DEFAULT NULL COMMENT 'Días entre actualizaciones. NULL para Eventual',
  `meses` smallint(6) DEFAULT NULL COMMENT 'Meses entre actualizaciones. NULL para Eventual',
  `orden` int(11) DEFAULT 0,
  `activo` tinyint(1) DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `historial_actualizaciones` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `dataset_id` int(11) NOT NULL,
  `fecha_actualizacion` date NOT NULL,
  `usuario_id` int(11) DEFAULT NULL,
  `notas` text DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `cambio_id` int(11) DEFAULT NULL,
  `vencimiento` date DEFAULT NULL,
  `datos_al` date DEFAULT NULL,
  `recibido_el` date DEFAULT NULL,
  `proxima_nueva` date DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `usuario_id` (`usuario_id`),
  KEY `idx_historial_dataset` (`dataset_id`),
  KEY `idx_historial_cambio` (`cambio_id`),
  CONSTRAINT `historial_actualizaciones_ibfk_1` FOREIGN KEY (`dataset_id`) REFERENCES `datasets` (`id`) ON DELETE CASCADE,
  CONSTRAINT `historial_actualizaciones_ibfk_2` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_historial_cambio` FOREIGN KEY (`cambio_id`) REFERENCES `cambios_pendientes` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hito_archivos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `hito_id` int(11) NOT NULL,
  `nombre_archivo` varchar(255) NOT NULL,
  `nombre_almacenado` varchar(300) NOT NULL,
  `tamano` int(11) NOT NULL,
  `mime_type` varchar(100) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_ha_hito` (`hito_id`),
  CONSTRAINT `fk_ha_hito` FOREIGN KEY (`hito_id`) REFERENCES `proyecto_hitos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `metricas_manuales` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `tipo` enum('notas_enviadas','reuniones_capacitaciones','consultas_atendidas') NOT NULL,
  `anio` int(4) NOT NULL,
  `mes` int(2) NOT NULL,
  `cantidad` int(11) NOT NULL DEFAULT 0,
  `created_by` int(11) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tipo_periodo` (`tipo`,`anio`,`mes`),
  KEY `idx_metricas_periodo` (`anio`,`mes`),
  KEY `idx_metricas_tipo` (`tipo`),
  KEY `fk_metricas_usuario` (`created_by`),
  CONSTRAINT `fk_metricas_usuario` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `notificaciones_log` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `tipo` enum('interno-60','interno-30','interno-vencido','externo-60','externo-40','externo-5','externo-vencido','area-aviso-40') NOT NULL,
  `area_id` int(11) DEFAULT NULL COMMENT 'NULL para notificaciones internas a DGMIT',
  `destinatarios` varchar(500) NOT NULL,
  `datasets_ids` varchar(500) NOT NULL COMMENT 'IDs separados por coma',
  `cantidad_datasets` int(11) NOT NULL DEFAULT 1,
  `enviado_at` timestamp NULL DEFAULT current_timestamp(),
  `success` tinyint(1) DEFAULT 1,
  `error_message` text DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_notificaciones_tipo` (`tipo`),
  KEY `idx_notificaciones_area` (`area_id`),
  KEY `idx_notificaciones_fecha` (`enviado_at`),
  CONSTRAINT `notificaciones_log_ibfk_1` FOREIGN KEY (`area_id`) REFERENCES `areas` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `proyecto_areas` (
  `proyecto_id` int(11) NOT NULL,
  `area_id` int(11) NOT NULL,
  PRIMARY KEY (`proyecto_id`,`area_id`),
  KEY `idx_proyecto_areas_area` (`area_id`),
  CONSTRAINT `fk_pa_area` FOREIGN KEY (`area_id`) REFERENCES `areas` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pa_proyecto` FOREIGN KEY (`proyecto_id`) REFERENCES `proyectos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `proyecto_documentos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `proyecto_id` int(11) NOT NULL,
  `nombre_archivo` varchar(255) NOT NULL,
  `nombre_almacenado` varchar(300) NOT NULL,
  `tamano` int(11) NOT NULL DEFAULT 0,
  `mime_type` varchar(100) NOT NULL DEFAULT 'application/octet-stream',
  `ruta_archivo` varchar(500) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_pd_proyecto` (`proyecto_id`),
  CONSTRAINT `fk_pd_proyecto` FOREIGN KEY (`proyecto_id`) REFERENCES `proyectos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `proyecto_hitos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `proyecto_id` int(11) DEFAULT NULL,
  `titulo` varchar(200) NOT NULL,
  `fecha` date NOT NULL,
  `descripcion` text DEFAULT NULL,
  `evidencia_tipo` enum('archivo','url','ninguno') DEFAULT 'ninguno',
  `evidencia_url` varchar(500) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_ph_proyecto` (`proyecto_id`),
  KEY `idx_ph_fecha` (`fecha`),
  KEY `idx_ph_logros` (`proyecto_id`,`fecha`),
  CONSTRAINT `fk_ph_proyecto` FOREIGN KEY (`proyecto_id`) REFERENCES `proyectos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `proyectos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(200) NOT NULL,
  `descripcion` text DEFAULT NULL,
  `estado` enum('en_curso','completado','suspendido','idea') NOT NULL DEFAULT 'idea',
  `fecha_inicio` date DEFAULT NULL,
  `icono` varchar(50) DEFAULT NULL,
  `color` varchar(7) DEFAULT '#3b82f6',
  `responsable` varchar(150) DEFAULT NULL,
  `enlace_externo` varchar(500) DEFAULT NULL,
  `prioridad` enum('alta','media','baja') NOT NULL DEFAULT 'media',
  `categoria` enum('tecnologia','normativa','difusion') NOT NULL DEFAULT 'tecnologia',
  `activo` tinyint(1) DEFAULT 1,
  `orden` int(11) DEFAULT 0,
  `created_by` int(11) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_proyectos_estado` (`estado`),
  KEY `idx_proyectos_categoria` (`categoria`),
  KEY `idx_proyectos_prioridad` (`prioridad`),
  KEY `idx_proyectos_activo` (`activo`),
  KEY `fk_proyectos_usuario` (`created_by`),
  CONSTRAINT `fk_proyectos_usuario` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `temas` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `icono` varchar(50) DEFAULT NULL,
  `orden` int(11) DEFAULT 0,
  `activo` tinyint(1) DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `usuarios` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `username` varchar(50) NOT NULL,
  `password_hash` varchar(255) DEFAULT NULL,
  `nombre_completo` varchar(100) NOT NULL,
  `email` varchar(100) NOT NULL,
  `rol` enum('superadmin','admin','editor','colaborador','lector') NOT NULL DEFAULT 'lector',
  `cargo` varchar(200) DEFAULT NULL,
  `vinculo` enum('planta_permanente','planta_politica','contrato') DEFAULT NULL,
  `depende_de` int(11) DEFAULT NULL,
  `eventos_por_mail` tinyint(1) NOT NULL DEFAULT 1,
  `activo` tinyint(1) DEFAULT 1,
  `ultimo_ingreso` timestamp NULL DEFAULT NULL,
  `sesion_version` int(11) NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`),
  UNIQUE KEY `email` (`email`),
  KEY `fk_usuarios_depende_de` (`depende_de`),
  CONSTRAINT `fk_usuarios_depende_de` FOREIGN KEY (`depende_de`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;


-- =====================================================
-- Catálogos
-- =====================================================

/*M!999999\- enable the sandbox mode */ 

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

LOCK TABLES `temas` WRITE;
/*!40000 ALTER TABLE `temas` DISABLE KEYS */;
INSERT INTO `temas` (`id`, `nombre`, `icono`, `orden`, `activo`) VALUES (1,'Economía y Finanzas','coins',1,1),
(2,'Educación y Cultura','graduation-cap',2,1),
(3,'Geografía y Territorio','map',3,1),
(4,'Gobierno y Gestión Pública','landmark',4,1),
(5,'Infraestructura y Equipamiento Urbano','building',5,1),
(6,'Marco Legal, Elecciones y Seguridad','scale',6,1),
(7,'Medio Ambiente','leaf',7,1),
(8,'Población y Sociedad','users',8,1),
(9,'Salud, Género y Desarrollo Social','heart-pulse',9,1),
(10,'Servicios Públicos','wrench',10,1),
(11,'Transporte y Movilidad','bus',11,1),
(12,'Turismo y Deportes','plane',12,1);
/*!40000 ALTER TABLE `temas` ENABLE KEYS */;
UNLOCK TABLES;

LOCK TABLES `frecuencias` WRITE;
/*!40000 ALTER TABLE `frecuencias` DISABLE KEYS */;
INSERT INTO `frecuencias` (`id`, `nombre`, `dias`, `meses`, `orden`, `activo`) VALUES (1,'Mensualmente',30,1,1,1),
(2,'Bimestralmente',60,2,2,1),
(3,'Trimestralmente',90,3,3,1),
(4,'Cuatrimestralmente',120,4,4,1),
(5,'Cada medio año',180,6,5,1),
(6,'Anualmente',365,12,6,1),
(7,'Cada dos años',730,24,7,1),
(8,'Cada tres años',1095,36,8,1),
(9,'Cada cuatro años',1460,48,9,1),
(10,'Cada diez años',3650,120,10,1),
(11,'Eventual',NULL,NULL,11,1);
/*!40000 ALTER TABLE `frecuencias` ENABLE KEYS */;
UNLOCK TABLES;

LOCK TABLES `formatos` WRITE;
/*!40000 ALTER TABLE `formatos` DISABLE KEYS */;
INSERT INTO `formatos` (`id`, `nombre`, `habitual`, `extension`, `tipo_mime`, `activo`, `created_at`) VALUES (1,'CSV',1,'.csv','text/csv',1,'2025-12-09 23:42:31'),
(2,'XLSX',1,'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',1,'2025-12-09 23:42:31'),
(3,'XLS',1,'.xls','application/vnd.ms-excel',1,'2025-12-09 23:42:31'),
(4,'PDF',1,'.pdf','application/pdf',1,'2025-12-09 23:42:31'),
(5,'KML',1,'.kml','application/vnd.google-earth.kml+xml',1,'2025-12-09 23:42:31'),
(6,'KMZ',1,'.kmz','application/vnd.google-earth.kmz',1,'2025-12-09 23:42:31'),
(7,'SHP',1,'.shp','application/x-shapefile',1,'2025-12-09 23:42:31'),
(8,'JSON',1,'.json','application/json',1,'2025-12-09 23:42:31'),
(9,'XML',1,'.xml','application/xml',1,'2025-12-09 23:42:31'),
(10,'DOC',1,'.doc','application/msword',1,'2025-12-09 23:42:31'),
(11,'DOCX',0,'.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',1,'2025-12-09 23:42:31'),
(12,'GeoJSON',0,'.geojson','application/geo+json',1,'2025-12-09 23:42:31'),
(13,'GeoTIFF',0,'.tif','image/tiff',1,'2025-12-09 23:42:31'),
(14,'GPX',0,'.gpx','application/gpx+xml',1,'2025-12-09 23:42:31'),
(15,'DWG',0,'.dwg','application/acad',1,'2025-12-09 23:42:31'),
(16,'DXF',0,'.dxf','application/dxf',1,'2025-12-09 23:42:31'),
(17,'GDB',0,'.gdb','application/x-filegdb',1,'2025-12-09 23:42:31'),
(18,'GPKG',0,'.gpkg','application/geopackage+sqlite3',1,'2025-12-09 23:42:31'),
(19,'WKT',0,'.wkt','text/plain',1,'2025-12-09 23:42:31'),
(20,'Markdown',0,'.md','text/markdown',1,'2025-12-09 23:42:31'),
(21,'Texto plano',0,'.txt','text/plain',1,'2025-12-09 23:42:31'),
(22,'HTML',0,'.html','text/html',1,'2025-12-09 23:42:31'),
(23,'ODS',0,'.ods','application/vnd.oasis.opendocument.spreadsheet',1,'2025-12-09 23:42:31'),
(24,'ODT',0,'.odt','application/vnd.oasis.opendocument.text',1,'2025-12-09 23:42:31'),
(25,'ZIP',0,'.zip','application/zip',1,'2025-12-09 23:42:31'),
(26,'RAR',0,'.rar','application/vnd.rar',1,'2025-12-09 23:42:31'),
(27,'7Z',0,'.7z','application/x-7z-compressed',1,'2025-12-09 23:42:31');
/*!40000 ALTER TABLE `formatos` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- =====================================================
-- Notas Digitales (database/updates/migracion-notas-digitales.sql)
-- =====================================================

SET NAMES utf8mb4;

CREATE TABLE `notas_digitales` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `numero` int(11) DEFAULT NULL,
  `anio` smallint(6) DEFAULT NULL,
  `tipo` enum('aviso','reiteracion','autorizacion','auditoria') NOT NULL,
  `gestion` enum('interna','externa') DEFAULT NULL,
  `periodo` char(7) DEFAULT NULL,
  `fecha` date NOT NULL,
  `es_prueba` tinyint(1) NOT NULL DEFAULT 0,
  `asunto` varchar(300) NOT NULL,
  `para` varchar(500) NOT NULL,
  `cc` varchar(500) DEFAULT NULL,
  `cco` varchar(500) DEFAULT NULL,
  `html` mediumtext NOT NULL,
  `texto` mediumtext NOT NULL,
  `pdf` mediumblob NOT NULL,
  `anexo_pdf` mediumblob DEFAULT NULL,
  `estado` enum('pendiente','enviada','fallida') NOT NULL DEFAULT 'pendiente',
  `intentos` int(11) NOT NULL DEFAULT 0,
  `ultimo_error` text DEFAULT NULL,
  `message_id` varchar(255) DEFAULT NULL,
  `respuesta_smtp` varchar(500) DEFAULT NULL,
  `enviada_at` datetime DEFAULT NULL,
  `creado_por` int(11) DEFAULT NULL,
  `firmante_id` int(11) DEFAULT NULL,
  `presentada_por_id` int(11) DEFAULT NULL,
  `espera_firma` tinyint(1) NOT NULL DEFAULT 0,
  `pdf_firmado` mediumblob DEFAULT NULL,
  `firmado_por` varchar(255) DEFAULT NULL,
  `firmado_at` datetime DEFAULT NULL,
  `firma_subida_por` int(11) DEFAULT NULL,
  `pdf_para_firmar` mediumblob DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_notas_numero` (`anio`,`numero`),
  KEY `idx_notas_tipo_periodo` (`tipo`,`gestion`,`periodo`),
  KEY `idx_notas_estado` (`estado`),
  KEY `fk_notas_creado_por` (`creado_por`),
  KEY `fk_notas_firma_subida_por` (`firma_subida_por`),
  CONSTRAINT `fk_notas_creado_por` FOREIGN KEY (`creado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_notas_firma_subida_por` FOREIGN KEY (`firma_subida_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `notas_digitales_datasets` (
  `nota_id` int(11) NOT NULL,
  `dataset_id` int(11) NOT NULL,
  `seccion` enum('proximo','vencido') NOT NULL,
  `vencimiento` date NOT NULL,
  `cuenta_desde` date DEFAULT NULL,
  `datos_desde` date DEFAULT NULL,
  `datos_hasta` date DEFAULT NULL,
  `datos_solicitados` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`nota_id`,`dataset_id`),
  KEY `idx_ndd_dataset_vencimiento` (`dataset_id`,`vencimiento`),
  CONSTRAINT `fk_ndd_nota` FOREIGN KEY (`nota_id`) REFERENCES `notas_digitales` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ndd_dataset` FOREIGN KEY (`dataset_id`) REFERENCES `datasets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `notas_digitales_config` (
  `id` tinyint(4) NOT NULL,
  `envio_activo` tinyint(1) NOT NULL DEFAULT 0,
  `para_interna` varchar(500) NOT NULL DEFAULT '',
  `cc_interna` varchar(500) NOT NULL DEFAULT '',
  `para_externa` varchar(500) NOT NULL DEFAULT '',
  `cc_externa` varchar(500) NOT NULL DEFAULT '',
  `cco` varchar(500) NOT NULL DEFAULT '',
  `linea_cc_interna` varchar(200) NOT NULL DEFAULT '',
  `linea_cc_externa` varchar(200) NOT NULL DEFAULT '',
  `firma_nombre` varchar(150) NOT NULL DEFAULT '',
  `firma_cargo` varchar(200) NOT NULL DEFAULT '',
  `firma_imagen` mediumblob DEFAULT NULL,
  `firma_mime` varchar(50) DEFAULT NULL,
  `firmante_usuario_id` int(11) DEFAULT NULL,
  `membrete_imagen` mediumblob DEFAULT NULL,
  `membrete_mime` varchar(20) DEFAULT NULL,
  `membrete_pie` varchar(300) DEFAULT NULL,
  `casillas_prueba` varchar(500) NOT NULL DEFAULT '',
  `para_auditoria` varchar(500) NOT NULL DEFAULT 'mit@comodoro.gov.ar',
  `cc_auditoria` varchar(500) DEFAULT NULL,
  `reiteracion_evaluada_interna` char(7) DEFAULT NULL,
  `reiteracion_evaluada_externa` char(7) DEFAULT NULL,
  `ultima_corrida_fecha` date DEFAULT NULL,
  `ultima_corrida_inicio` datetime DEFAULT NULL,
  `ultima_corrida_fin` datetime DEFAULT NULL,
  `ultima_corrida_resultado` varchar(1000) DEFAULT NULL,
  `ultima_corrida_con_errores` tinyint(1) NOT NULL DEFAULT 0,
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `updated_by` int(11) DEFAULT NULL,
  `firma_digital_activa` tinyint(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `notas_digitales_config`
  (`id`, `para_interna`, `cc_interna`, `para_externa`, `cc_externa`, `cco`, `linea_cc_interna`, `linea_cc_externa`,
   `membrete_pie`)
VALUES
  (1, 'mit@comodoro.gov.ar', 'geoestadisticas@comodoro.gov.ar', 'mit@comodoro.gov.ar',
   'investigacionterritorial@comodoro.gov.ar', 'datospublicos@comodoro.gov.ar',
   'CC. Dir. de Investigación Territorial', 'CC. Dir. Administrativa',
   'www.comodoroweb.gov.ar – Moreno 815, Comodoro Rivadavia, Chubut.');

-- =====================================================
-- Usuarios: links de acceso y auditoría (database/updates/migracion-usuarios-superadmin.sql)
-- =====================================================
CREATE TABLE `usuarios_tokens` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `usuario_id` int(11) NOT NULL,
  `tipo` enum('invitacion','recuperacion') NOT NULL,
  `token_hash` char(64) NOT NULL,
  `expira_at` datetime NOT NULL,
  `usado_at` datetime DEFAULT NULL,
  `anulado_at` datetime DEFAULT NULL,
  `creado_por` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_usuarios_tokens_hash` (`token_hash`),
  KEY `idx_usuarios_tokens_usuario` (`usuario_id`,`tipo`),
  KEY `fk_usuarios_tokens_creado_por` (`creado_por`),
  CONSTRAINT `fk_usuarios_tokens_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`),
  CONSTRAINT `fk_usuarios_tokens_creado_por` FOREIGN KEY (`creado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `usuarios_auditoria` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `usuario_id` int(11) NOT NULL,
  `actor_id` int(11) DEFAULT NULL,
  `accion` enum('alta','edicion','cambio_rol','desactivacion','reactivacion','invitacion_enviada','recuperacion_enviada','contrasena_establecida','contrasena_cambiada','perfil_editado','licencia_cargada','licencia_editada','licencia_anulada') NOT NULL,
  `detalle` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`detalle`)),
  `aviso_retenido` varchar(300) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_usuarios_auditoria_usuario` (`usuario_id`,`created_at`),
  KEY `fk_usuarios_auditoria_actor` (`actor_id`),
  CONSTRAINT `fk_usuarios_auditoria_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`),
  CONSTRAINT `fk_usuarios_auditoria_actor` FOREIGN KEY (`actor_id`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- Licencias y firmas por usuario (database/updates/migracion-licencias-firmas.sql)
-- =====================================================
CREATE TABLE `usuarios_licencias` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `usuario_id` int(11) NOT NULL,
  `desde` date NOT NULL,
  `hasta` date NOT NULL,
  `autorizado_id` int(11) DEFAULT NULL,
  `autorizado_at` datetime DEFAULT NULL,
  `nota_autorizacion_id` int(11) DEFAULT NULL,
  `anulada` tinyint(1) NOT NULL DEFAULT 0,
  `creado_por` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_licencias_usuario_fechas` (`usuario_id`,`desde`,`hasta`),
  KEY `fk_licencias_autorizado` (`autorizado_id`),
  KEY `fk_licencias_creado_por` (`creado_por`),
  CONSTRAINT `fk_licencias_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_licencias_autorizado` FOREIGN KEY (`autorizado_id`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_licencias_creado_por` FOREIGN KEY (`creado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `usuarios_firmas` (
  `usuario_id` int(11) NOT NULL,
  `nombre` varchar(150) NOT NULL,
  `cargo` varchar(200) NOT NULL,
  `imagen` mediumblob DEFAULT NULL,
  `mime` varchar(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`usuario_id`),
  CONSTRAINT `fk_firmas_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- Auditoría de cambios pendientes (database/updates/migracion-editor-auditoria.sql)
-- =====================================================
CREATE TABLE `notas_digitales_cambios` (
  `nota_id` int(11) NOT NULL,
  `cambio_id` int(11) NOT NULL,
  `seccion` enum('nuevo','reiterado') NOT NULL,
  PRIMARY KEY (`nota_id`,`cambio_id`),
  KEY `idx_ndc_cambio` (`cambio_id`),
  CONSTRAINT `fk_ndc_nota` FOREIGN KEY (`nota_id`) REFERENCES `notas_digitales` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ndc_cambio` FOREIGN KEY (`cambio_id`) REFERENCES `cambios_pendientes` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- Notas DGMIT al área (database/updates/migracion-notas-dgmit.sql). El rol colaborador está en usuarios.rol
-- =====================================================
CREATE TABLE `notas_dgmit` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `numero` varchar(40) NOT NULL,
  `tipo` enum('solicitud','reiteracion') NOT NULL,
  `recibida` date NOT NULL,
  `anulada` tinyint(1) NOT NULL DEFAULT 0,
  `creado_por` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_notas_dgmit_recibida` (`recibida`),
  KEY `fk_notas_dgmit_creado_por` (`creado_por`),
  CONSTRAINT `fk_notas_dgmit_creado_por` FOREIGN KEY (`creado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `notas_dgmit_datasets` (
  `nota_id` int(11) NOT NULL,
  `dataset_id` int(11) NOT NULL,
  PRIMARY KEY (`nota_id`,`dataset_id`),
  KEY `idx_notas_dgmit_datasets_dataset` (`dataset_id`),
  CONSTRAINT `fk_notas_dgmit_datasets_nota` FOREIGN KEY (`nota_id`) REFERENCES `notas_dgmit` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_notas_dgmit_datasets_dataset` FOREIGN KEY (`dataset_id`) REFERENCES `datasets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `notas_dgmit_historial` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `nota_id` int(11) NOT NULL,
  `accion` enum('correccion','anulacion') NOT NULL,
  `motivo` varchar(500) NOT NULL,
  `anteriores` longtext DEFAULT NULL,
  `usuario_id` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_notas_dgmit_historial_nota` (`nota_id`),
  KEY `fk_notas_dgmit_historial_usuario` (`usuario_id`),
  CONSTRAINT `fk_notas_dgmit_historial_nota` FOREIGN KEY (`nota_id`) REFERENCES `notas_dgmit` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_notas_dgmit_historial_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- Métricas y Reportes (database/updates/migracion-metricas.sql): la foto de cada año, al 31/12 (al es siempre
-- AAAA-12-31; datos, el JSON de la foto), y los «Recibido el» y el origen de los datos importados, por cambio aprobado
-- =====================================================
CREATE TABLE `metricas_fotos` (
  `anio` smallint(6) NOT NULL,
  `al` date NOT NULL,
  `datos` longtext NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`anio`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `actualizaciones_recibido` (
  `cambio_id` int(11) NOT NULL,
  `recibido_el` date DEFAULT NULL,
  `origen_datos` enum('area','fuente_publica') DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`cambio_id`),
  CONSTRAINT `fk_actualizaciones_recibido_cambio` FOREIGN KEY (`cambio_id`) REFERENCES `cambios_pendientes` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- Feriados (database/updates/migracion-feriados.sql): los que no son los 9 fijos (esos salen del código) y los años en
-- que uno que se repite no rige. Sin índice único en la fecha: el mismo día puede tener dos feriados
-- =====================================================
CREATE TABLE `feriados` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `fecha` date NOT NULL,
  `nombre` varchar(150) NOT NULL,
  `tipo` enum('nacional','provincial','municipal','no_laborable') NOT NULL,
  `trasladado_de` date DEFAULT NULL,
  `se_repite` tinyint(1) NOT NULL DEFAULT 0,
  `hasta_anio` smallint(6) DEFAULT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  `creado_por` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_feriados_fecha` (`fecha`),
  KEY `fk_feriados_creado_por` (`creado_por`),
  CONSTRAINT `fk_feriados_creado_por` FOREIGN KEY (`creado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `feriados_no_rige` (
  `feriado_id` int(11) NOT NULL,
  `anio` smallint(6) NOT NULL,
  PRIMARY KEY (`feriado_id`,`anio`),
  CONSTRAINT `fk_feriados_no_rige_feriado` FOREIGN KEY (`feriado_id`) REFERENCES `feriados` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- Mi espacio (database/updates/migracion-mi-espacio.sql): los días de vacaciones y los estudios de cada año, el día del
-- saldo inicial y el saldo inicial, las licencias (licencia_oficial_id: la de Configuración → Licencias que creó o a la
-- que se unió), las horas extras y los avisos de vencimiento ya enviados. Los saldos no se guardan: los calculan las reglas
-- =====================================================
CREATE TABLE `mi_espacio_anios` (
  `usuario_id` int(11) NOT NULL,
  `anio` smallint(6) NOT NULL,
  `dias_vacaciones` tinyint(4) NOT NULL,
  `estudios` enum('universitario','secundario') DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`usuario_id`,`anio`),
  CONSTRAINT `fk_mi_espacio_anios_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `mi_espacio_arranque` (
  `usuario_id` int(11) NOT NULL,
  `fecha` date NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`usuario_id`),
  CONSTRAINT `fk_mi_espacio_arranque_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `mi_espacio_saldos` (
  `usuario_id` int(11) NOT NULL,
  `concepto` enum('vacaciones','franquicias','estudios','medica','familiar','horas_no_utilizadas') NOT NULL,
  `anio` smallint(6) NOT NULL,
  `cantidad` decimal(5,1) NOT NULL DEFAULT 0.0,
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`usuario_id`,`concepto`,`anio`),
  CONSTRAINT `fk_mi_espacio_saldos_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `mi_espacio_licencias` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `usuario_id` int(11) NOT NULL,
  `tipo` enum('vacaciones','franquicia','estudios','medica','medica_extraordinaria','familiar','franco','horas_a_favor','uso_autorizado','restituidos') NOT NULL,
  `desde` date NOT NULL,
  `hasta` date NOT NULL,
  `horas` decimal(3,1) DEFAULT NULL,
  `horas_acumuladas` decimal(3,1) DEFAULT NULL,
  `mostrar` tinyint(1) NOT NULL DEFAULT 1,
  `nota` varchar(200) DEFAULT NULL,
  `licencia_oficial_id` int(11) DEFAULT NULL,
  `oficial` enum('creada','unida') DEFAULT NULL,
  `sin_pasar` varchar(200) DEFAULT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_mi_espacio_licencias_usuario` (`usuario_id`,`desde`,`hasta`),
  KEY `fk_mi_espacio_licencias_oficial` (`licencia_oficial_id`),
  CONSTRAINT `fk_mi_espacio_licencias_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mi_espacio_licencias_oficial` FOREIGN KEY (`licencia_oficial_id`) REFERENCES `usuarios_licencias` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `mi_espacio_horas_extras` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `usuario_id` int(11) NOT NULL,
  `fecha` date NOT NULL,
  `desde` time NOT NULL,
  `hasta` time NOT NULL,
  `nota` varchar(200) DEFAULT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_mi_espacio_horas_usuario` (`usuario_id`,`fecha`),
  CONSTRAINT `fk_mi_espacio_horas_extras_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- La planilla de horas extras de contrato (database/updates/migracion-mi-espacio-horas.sql): una fila por persona y día, con
-- la salida y, opcional en un día hábil, la entrada (la valida la API). Las horas no se guardan: las calculan las reglas con
-- los feriados del momento. mi_espacio_horas_extras queda para planta.
-- «Sumar a {mes anterior}» (database/updates/migracion-mi-espacio-horas-mes-anterior.sql): al_mes_anterior es 1 si las horas
-- del día suman al mes anterior al de su fecha
CREATE TABLE `mi_espacio_salidas` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `usuario_id` int(11) NOT NULL,
  `fecha` date NOT NULL,
  `entrada` time DEFAULT NULL,
  `salida` time NOT NULL,
  `nota` varchar(200) DEFAULT NULL,
  `al_mes_anterior` tinyint(1) NOT NULL DEFAULT 0,
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_mi_espacio_salidas_dia` (`usuario_id`,`fecha`),
  CONSTRAINT `fk_mi_espacio_salidas_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `mi_espacio_avisos` (
  `usuario_id` int(11) NOT NULL,
  `clave` varchar(40) NOT NULL,
  `enviado_at` datetime NOT NULL,
  PRIMARY KEY (`usuario_id`,`clave`),
  CONSTRAINT `fk_mi_espacio_avisos_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Los días de vacaciones que restituye un asueto (database/updates/migracion-mi-espacio-restituciones.sql): el tipo
-- 'restituidos' de mi_espacio_licencias (la carga aparte de esos días, caso A), los pedidos (mi_espacio_restituciones: caso
-- 'tomar', con la carga en carga_id, o 'restituir', que vuelven a la licencia de origen) y la foto (mi_espacio_restituibles:
-- cada día de una carga que un feriado cargado después dejó de hacer hábil, una vez por carga y día; tanda y restitucion_id,
-- NULL mientras no se pidió). Los grupos, el plazo y el caso no se guardan: los calculan las reglas
CREATE TABLE `mi_espacio_restituciones` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `usuario_id` int(11) NOT NULL,
  `licencia_id` int(11) NOT NULL,
  `anio` smallint(6) NOT NULL,
  `caso` enum('tomar','restituir') NOT NULL,
  `dias` smallint(6) NOT NULL,
  `primer_asueto` date NOT NULL,
  `tanda` smallint(6) NOT NULL,
  `fecha` date NOT NULL,
  `carga_id` int(11) DEFAULT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_mi_espacio_restituciones_usuario` (`usuario_id`,`activo`),
  KEY `fk_mi_espacio_restituciones_licencia` (`licencia_id`),
  KEY `fk_mi_espacio_restituciones_carga` (`carga_id`),
  CONSTRAINT `fk_mi_espacio_restituciones_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mi_espacio_restituciones_licencia` FOREIGN KEY (`licencia_id`) REFERENCES `mi_espacio_licencias` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mi_espacio_restituciones_carga` FOREIGN KEY (`carga_id`) REFERENCES `mi_espacio_licencias` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `mi_espacio_restituibles` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `licencia_id` int(11) NOT NULL,
  `feriado_id` int(11) NOT NULL,
  `fecha` date NOT NULL,
  `tanda` smallint(6) DEFAULT NULL,
  `restitucion_id` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_mi_espacio_restituibles_dia` (`licencia_id`,`fecha`),
  KEY `fk_mi_espacio_restituibles_feriado` (`feriado_id`),
  KEY `fk_mi_espacio_restituibles_restitucion` (`restitucion_id`),
  CONSTRAINT `fk_mi_espacio_restituibles_licencia` FOREIGN KEY (`licencia_id`) REFERENCES `mi_espacio_licencias` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mi_espacio_restituibles_feriado` FOREIGN KEY (`feriado_id`) REFERENCES `feriados` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mi_espacio_restituibles_restitucion` FOREIGN KEY (`restitucion_id`) REFERENCES `mi_espacio_restituciones` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- La agenda de Mi espacio (database/updates/migracion-mi-espacio-agenda.sql): los eventos (personales o compartidos, con
-- personas elegidas o para_todos; fecha y horas en hora argentina), con quién se compartió cada uno y si apagó su
-- recordatorio (en uno para todos, solo quien lo apagó), qué email salió a quién (la clave única vale solo para los recordatorios: recordatorio_unico es 1 en ellos y
-- NULL en el resto) y la última corrida de los recordatorios (una sola fila, id = 1), para Correos → Estado.
-- El evento Personal (Público) (database/updates/migracion-mi-espacio-evento-publico.sql): publico, publico_todos y
-- texto_publico en los eventos (un Público se guarda con compartido y para_todos en 0: para lo demás es un evento personal de
-- quien lo creó) y a quién se le muestra uno con personas elegidas (mi_espacio_evento_vistas)
-- El aviso por mail optativo (database/updates/migracion-mi-espacio-evento-aviso-por-mail.sql): aviso_por_mail en los eventos, 0
-- en un Público que no se avisa por mail a la cadena de quien lo cargó
-- =====================================================
CREATE TABLE `mi_espacio_eventos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `creado_por` int(11) DEFAULT NULL,
  `titulo` varchar(150) NOT NULL,
  `detalle` text DEFAULT NULL,
  `fecha` date NOT NULL,
  `desde` time NOT NULL,
  `hasta` time DEFAULT NULL,
  `compartido` tinyint(1) NOT NULL DEFAULT 0,
  `para_todos` tinyint(1) NOT NULL DEFAULT 0,
  `publico` tinyint(1) NOT NULL DEFAULT 0,
  `publico_todos` tinyint(1) NOT NULL DEFAULT 0,
  `texto_publico` varchar(60) DEFAULT NULL,
  `publicado_at` datetime DEFAULT NULL,
  `aviso_por_mail` tinyint(1) NOT NULL DEFAULT 1,
  `recordatorio` enum('ninguno','1h','2h','dia_anterior') NOT NULL DEFAULT '2h',
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_mi_espacio_eventos_fecha` (`fecha`,`activo`),
  KEY `fk_mi_espacio_eventos_creado_por` (`creado_por`),
  CONSTRAINT `fk_mi_espacio_eventos_creado_por` FOREIGN KEY (`creado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `mi_espacio_evento_personas` (
  `evento_id` int(11) NOT NULL,
  `usuario_id` int(11) NOT NULL,
  `sin_recordatorio` tinyint(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`evento_id`,`usuario_id`),
  KEY `fk_mi_espacio_evento_personas_usuario` (`usuario_id`),
  CONSTRAINT `fk_mi_espacio_evento_personas_evento` FOREIGN KEY (`evento_id`) REFERENCES `mi_espacio_eventos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mi_espacio_evento_personas_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `mi_espacio_evento_vistas` (
  `evento_id` int(11) NOT NULL,
  `usuario_id` int(11) NOT NULL,
  PRIMARY KEY (`evento_id`,`usuario_id`),
  KEY `fk_mi_espacio_evento_vistas_usuario` (`usuario_id`),
  CONSTRAINT `fk_mi_espacio_evento_vistas_evento` FOREIGN KEY (`evento_id`) REFERENCES `mi_espacio_eventos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mi_espacio_evento_vistas_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `mi_espacio_evento_informados` (
  `evento_id` int(11) NOT NULL,
  `usuario_id` int(11) NOT NULL,
  `fecha` date NOT NULL,
  `informado_at` datetime NOT NULL,
  PRIMARY KEY (`evento_id`,`usuario_id`,`fecha`),
  KEY `fk_mi_espacio_evento_informados_usuario` (`usuario_id`),
  CONSTRAINT `fk_mi_espacio_evento_informados_evento` FOREIGN KEY (`evento_id`) REFERENCES `mi_espacio_eventos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mi_espacio_evento_informados_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `mi_espacio_diario_envios` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `usuario_id` int(11) NOT NULL,
  `dia` date NOT NULL,
  `momento` enum('tarde','manana') NOT NULL,
  `enviado_at` datetime DEFAULT NULL,
  `success` tinyint(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_mi_espacio_diario_envios` (`usuario_id`,`dia`,`momento`),
  CONSTRAINT `fk_mi_espacio_diario_envios_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `mi_espacio_evento_envios` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `evento_id` int(11) NOT NULL,
  `usuario_id` int(11) NOT NULL,
  `tipo` enum('recordatorio','invitacion','cambio','cancelacion') NOT NULL,
  `para` datetime NOT NULL,
  `enviado_at` datetime DEFAULT NULL,
  `success` tinyint(1) NOT NULL DEFAULT 0,
  `recordatorio_unico` tinyint(1) GENERATED ALWAYS AS (case when `tipo` = 'recordatorio' then 1 end) STORED,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_mi_espacio_evento_envios_recordatorio` (`evento_id`,`usuario_id`,`para`,`recordatorio_unico`),
  KEY `fk_mi_espacio_evento_envios_usuario` (`usuario_id`),
  CONSTRAINT `fk_mi_espacio_evento_envios_evento` FOREIGN KEY (`evento_id`) REFERENCES `mi_espacio_eventos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mi_espacio_evento_envios_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `mi_espacio_eventos_corridas` (
  `id` tinyint(4) NOT NULL,
  `inicio_at` datetime DEFAULT NULL,
  `fin_at` datetime DEFAULT NULL,
  `resultado` varchar(1000) DEFAULT NULL,
  `con_errores` tinyint(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- El dato de la quincena (database/updates/migracion-dato-quincena.sql): las ediciones que manda Datito, una por clave, con
-- metadata tal como llegó y la huella del paquete; sus propuestas, en su orden, con el dataset si existe (borrarlo deja la
-- propuesta con su nombre); y sus archivos, uno por campo. Borrar una edición (SQL a mano) borra lo suyo
-- =====================================================
CREATE TABLE `dato_quincena_ediciones` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `clave` varchar(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `tipo` enum('regular','piloto') NOT NULL,
  `fecha_edicion` date NOT NULL,
  `referencia_piloto` varchar(20) DEFAULT NULL,
  `titulo` varchar(200) NOT NULL,
  `metadata` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `huella` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `recibida_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_dato_quincena_clave` (`clave`),
  KEY `idx_dato_quincena_fecha` (`fecha_edicion`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `dato_quincena_propuestas` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `edicion_id` int(11) NOT NULL,
  `orden` tinyint(3) unsigned NOT NULL,
  `titulo` varchar(200) NOT NULL,
  `cifra_clave` varchar(1000) NOT NULL,
  `principal` tinyint(1) NOT NULL DEFAULT 0,
  `dataset_id` int(11) DEFAULT NULL,
  `dataset_nombre` varchar(200) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_dato_quincena_orden` (`edicion_id`, `orden`),
  KEY `idx_dato_quincena_dataset` (`dataset_id`),
  CONSTRAINT `fk_dato_quincena_propuesta_edicion` FOREIGN KEY (`edicion_id`) REFERENCES `dato_quincena_ediciones` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_dato_quincena_propuesta_dataset` FOREIGN KEY (`dataset_id`) REFERENCES `datasets` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `dato_quincena_adjuntos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `edicion_id` int(11) NOT NULL,
  `campo` enum('infografia_png','correo_texto','calculos','infografia_svg') NOT NULL,
  `nombre` varchar(255) NOT NULL,
  `mime` varchar(30) NOT NULL,
  `bytes` int(10) unsigned NOT NULL,
  `sha256` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `contenido` mediumblob NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_dato_quincena_adjunto` (`edicion_id`, `campo`),
  CONSTRAINT `fk_dato_quincena_adjunto_edicion` FOREIGN KEY (`edicion_id`) REFERENCES `dato_quincena_ediciones` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- El correo del dato de la quincena (database/updates/migracion-dato-quincena-correo.sql): el interruptor del envío automático,
-- en una sola fila (id = 1, apagado), con la última corrida; quién recibe el correo (vacía: las personas se tildan en la página);
-- el correo de cada edición con envío; y cada envío a cada persona, con un solo automático por edición y persona (unico, generada,
-- da 1 en el automático y NULL en los reenvíos y las pruebas, que se repiten). Borrar una edición (SQL a mano) borra su correo y sus
-- envíos
-- =====================================================
CREATE TABLE `dato_quincena_correo_config` (
  `id` tinyint(4) NOT NULL,
  `envio_activo` tinyint(1) NOT NULL DEFAULT 0,
  `cambiado_por` int(11) DEFAULT NULL,
  `cambiado_at` datetime DEFAULT NULL,
  `corrida_inicio_at` datetime DEFAULT NULL,
  `corrida_fin_at` datetime DEFAULT NULL,
  `corrida_resultado` varchar(500) DEFAULT NULL,
  `corrida_con_errores` tinyint(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `fk_dato_quincena_correo_config_usuario` (`cambiado_por`),
  CONSTRAINT `fk_dato_quincena_correo_config_usuario` FOREIGN KEY (`cambiado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `dato_quincena_correo_config` (`id`, `envio_activo`) VALUES (1, 0);

CREATE TABLE `dato_quincena_destinatarios` (
  `usuario_id` int(11) NOT NULL,
  `agregado_por` int(11) DEFAULT NULL,
  `agregado_at` datetime NOT NULL,
  PRIMARY KEY (`usuario_id`),
  KEY `fk_dato_quincena_destinatario_agregado_por` (`agregado_por`),
  CONSTRAINT `fk_dato_quincena_destinatario_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_dato_quincena_destinatario_agregado_por` FOREIGN KEY (`agregado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `dato_quincena_correos` (
  `edicion_id` int(11) NOT NULL,
  `estado` enum('programada','enviada','parcial','fallida','no_enviada') NOT NULL,
  `motivo` enum('apagado','vieja','mas_nueva','sin_lista') DEFAULT NULL,
  `enviada_at` datetime DEFAULT NULL,
  `creada_at` datetime NOT NULL,
  `ultima_corrida_at` datetime DEFAULT NULL,
  PRIMARY KEY (`edicion_id`),
  KEY `idx_dato_quincena_correo_estado` (`estado`),
  CONSTRAINT `fk_dato_quincena_correo_edicion` FOREIGN KEY (`edicion_id`) REFERENCES `dato_quincena_ediciones` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `dato_quincena_envios` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `edicion_id` int(11) NOT NULL,
  `usuario_id` int(11) NOT NULL,
  `email` varchar(100) NOT NULL,
  `tipo` enum('automatico','reenvio','prueba') NOT NULL,
  `unico` tinyint(1) GENERATED ALWAYS AS (if(`tipo` = 'automatico',1,NULL)) STORED,
  `estado` enum('pendiente','enviando','enviado','fallido','licencia','omitido') NOT NULL,
  `intentos` tinyint(3) unsigned NOT NULL DEFAULT 0,
  `enviado_at` datetime DEFAULT NULL,
  `ultimo_intento_at` datetime DEFAULT NULL,
  `error` varchar(200) DEFAULT NULL,
  `creado_por` int(11) DEFAULT NULL,
  `creado_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_dato_quincena_envio_automatico` (`edicion_id`, `usuario_id`, `unico`),
  KEY `fk_dato_quincena_envio_usuario` (`usuario_id`),
  KEY `fk_dato_quincena_envio_creado_por` (`creado_por`),
  CONSTRAINT `fk_dato_quincena_envio_edicion` FOREIGN KEY (`edicion_id`) REFERENCES `dato_quincena_ediciones` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_dato_quincena_envio_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_dato_quincena_envio_creado_por` FOREIGN KEY (`creado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- La principal del equipo (database/updates/migracion-dato-quincena-principal-equipo.sql): la propuesta que administración elige
-- como principal del equipo en cada edición, una fila por elección (la vigente es la de mayor id de la edición), con la propuesta por
-- la edición y su orden, quién eligió y cuándo. Lo archivado no cambia. Borrar una edición (SQL a mano) borra sus propuestas y, en
-- cascada, sus elecciones
-- =====================================================
CREATE TABLE `dato_quincena_principal_equipo` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `edicion_id` int(11) NOT NULL,
  `orden` tinyint(3) unsigned NOT NULL,
  `elegida_por` int(11) DEFAULT NULL,
  `elegida_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_dato_quincena_principal_equipo_propuesta` (`edicion_id`, `orden`),
  KEY `fk_dato_quincena_principal_equipo_usuario` (`elegida_por`),
  CONSTRAINT `fk_dato_quincena_principal_equipo_propuesta` FOREIGN KEY (`edicion_id`, `orden`)
    REFERENCES `dato_quincena_propuestas` (`edicion_id`, `orden`) ON DELETE CASCADE,
  CONSTRAINT `fk_dato_quincena_principal_equipo_usuario` FOREIGN KEY (`elegida_por`)
    REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- La votación de la principal del equipo (database/updates/migracion-dato-quincena-votacion.sql): quiénes pueden votar, una fila por
-- edición que se vota (su existencia dice que se vota), las personas que votaban en cada una (congeladas al crearla) y sus votos.
-- Lo archivado no cambia. Borrar una edición (SQL a mano) borra su votación, sus personas y, en cascada, sus votos
-- =====================================================
CREATE TABLE `dato_quincena_votantes` (
  `usuario_id` int(11) NOT NULL,
  `agregado_por` int(11) DEFAULT NULL,
  `agregado_at` datetime NOT NULL,
  PRIMARY KEY (`usuario_id`),
  KEY `fk_dato_quincena_votantes_agregado_por` (`agregado_por`),
  CONSTRAINT `fk_dato_quincena_votantes_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_dato_quincena_votantes_agregado_por` FOREIGN KEY (`agregado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `dato_quincena_votaciones` (
  `edicion_id` int(11) NOT NULL,
  `creada_at` datetime NOT NULL,
  `cierre_at` datetime DEFAULT NULL,
  `sellada_at` datetime DEFAULT NULL,
  `aviso` enum('enviado','parcial','fallido','apagado','no_corresponde') DEFAULT NULL,
  `aviso_at` datetime DEFAULT NULL,
  PRIMARY KEY (`edicion_id`),
  CONSTRAINT `fk_dato_quincena_votaciones_edicion` FOREIGN KEY (`edicion_id`) REFERENCES `dato_quincena_ediciones` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `dato_quincena_votacion_personas` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `edicion_id` int(11) NOT NULL,
  `usuario_id` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_dato_quincena_votacion_persona` (`edicion_id`, `usuario_id`),
  KEY `fk_dato_quincena_votacion_personas_usuario` (`usuario_id`),
  CONSTRAINT `fk_dato_quincena_votacion_personas_votacion` FOREIGN KEY (`edicion_id`) REFERENCES `dato_quincena_votaciones` (`edicion_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_dato_quincena_votacion_personas_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `dato_quincena_votos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `persona_id` int(11) NOT NULL,
  `orden` varchar(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `votado_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_dato_quincena_votos_persona` (`persona_id`),
  CONSTRAINT `fk_dato_quincena_votos_persona` FOREIGN KEY (`persona_id`) REFERENCES `dato_quincena_votacion_personas` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- Datito en Datasets (database/updates/migracion-datito.sql): la configuración, en una sola fila (id = 1, apagado, con los límites
-- 10 por hora por persona, 60 por hora por conexión y 500 por día en el sitio); los cupos y los votos de «¿Te sirvió?», por tipo,
-- clave (un hash: ni la IP ni el identificador del navegador) y ventana; el uso de cada día; lo que falló, con el dataset si hay
-- (borrarlo lo deja en NULL); los datasets mostrados cada día (borrarlo borra sus filas); y la caché del catálogo del portal y de los
-- archivos leídos. Ninguna apunta a otra de las siete. Las cuentas de la configuración (apagadas al crearla), los dos contadores de
-- las cuentas del uso y el archivo de lo que falló, con su índice, son de database/updates/migracion-datito-cuentas.sql
-- =====================================================
CREATE TABLE `datito_config` (
  `id` tinyint(4) NOT NULL,
  `estado` enum('apagado','piloto','publico') NOT NULL DEFAULT 'apagado',
  `cuentas` enum('apagadas','piloto','publicas') NOT NULL DEFAULT 'apagadas',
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

INSERT INTO `datito_config` (`id`) VALUES (1);

CREATE TABLE `datito_cupos` (
  `tipo` enum('persona','conexion','sitio','voto') NOT NULL,
  `clave` char(64) NOT NULL,
  `ventana` varchar(13) NOT NULL,
  `cantidad` int(11) NOT NULL DEFAULT 0,
  `creado_at` datetime NOT NULL,
  PRIMARY KEY (`tipo`, `clave`, `ventana`),
  KEY `idx_datito_cupos_creado` (`creado_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `datito_uso` (
  `fecha` date NOT NULL,
  `preguntas` int(11) NOT NULL DEFAULT 0,
  `llamadas` int(11) NOT NULL DEFAULT 0,
  `redactadas` int(11) NOT NULL DEFAULT 0,
  `errores` int(11) NOT NULL DEFAULT 0,
  `archivos_no_leidos` int(11) NOT NULL DEFAULT 0,
  `votos_si` int(11) NOT NULL DEFAULT 0,
  `cuentas` int(11) NOT NULL DEFAULT 0,
  `cuentas_sin_ficha` int(11) NOT NULL DEFAULT 0,
  `tokens_entrada` bigint(20) NOT NULL DEFAULT 0,
  `tokens_salida` bigint(20) NOT NULL DEFAULT 0,
  `tokens_cache_escritura` bigint(20) NOT NULL DEFAULT 0,
  `tokens_cache_lectura` bigint(20) NOT NULL DEFAULT 0,
  PRIMARY KEY (`fecha`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `datito_fallidas` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `creada_at` datetime NOT NULL,
  `pregunta` varchar(600) NOT NULL,
  `motivo` enum('no_esta','sin_filas','cuenta','no_sirvio') NOT NULL,
  `dataset_id` int(11) DEFAULT NULL,
  `recurso_id` varchar(64) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_datito_fallidas_creada` (`creada_at`),
  KEY `idx_datito_fallidas_recurso` (`recurso_id`),
  KEY `fk_datito_fallidas_dataset` (`dataset_id`),
  CONSTRAINT `fk_datito_fallidas_dataset` FOREIGN KEY (`dataset_id`) REFERENCES `datasets` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `datito_mostrados` (
  `fecha` date NOT NULL,
  `dataset_id` int(11) NOT NULL,
  `veces` int(11) NOT NULL DEFAULT 0,
  PRIMARY KEY (`fecha`, `dataset_id`),
  KEY `fk_datito_mostrados_dataset` (`dataset_id`),
  CONSTRAINT `fk_datito_mostrados_dataset` FOREIGN KEY (`dataset_id`) REFERENCES `datasets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `datito_catalogo` (
  `slug` varchar(120) NOT NULL,
  `datos` mediumtext NOT NULL,
  `leido_at` datetime NOT NULL,
  PRIMARY KEY (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `datito_archivos` (
  `recurso_id` varchar(64) NOT NULL,
  `url` varchar(1000) NOT NULL,
  `columnas` text NOT NULL,
  `filas` mediumblob NOT NULL,
  `bytes` int(11) NOT NULL,
  `leido_at` datetime NOT NULL,
  PRIMARY KEY (`recurso_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================
-- Las fichas de los archivos de Datito (database/updates/migracion-datito-cuentas.sql): una por recurso del portal, con su dataset
-- (borrarlo borra sus fichas), el estado (sin revisar al crearla) y por qué pasó a revisar, la ficha y la forma del archivo (JSON),
-- si la propuso la IA, de qué archivo se copió, y quién y cuándo la revisó y la cambió (borrar a la persona lo deja en NULL). No apunta
-- a otra de Datito. Las fichas no se borran solas: son configuración, no registro
-- =====================================================
CREATE TABLE `datito_fichas` (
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

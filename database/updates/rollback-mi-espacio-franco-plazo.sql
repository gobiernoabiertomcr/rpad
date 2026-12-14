-- =====================================================
-- RPAD - Deshace migracion-mi-espacio-franco-plazo.sql
-- =====================================================
-- Usar solo si hay que volver a la versión anterior del código.
-- ORDEN: primero volver a subir los archivos anteriores y hacer Restart; después correr esto en phpMyAdmin (pestaña SQL).
-- Se borra la columna mes_horas de mi_espacio_licencias: las licencias quedan, pero se pierde de qué mes son las horas de
-- cada franco. Con el código anterior, cada franco cuenta contra las horas de dos meses antes de su día: los que tienen el
-- día en M+3 pasan a contarse con la regla anterior (contra las horas de M+1) y pueden dejar el aviso ámbar de los francos
-- (no frena nada). Para listarlos antes, en la misma pestaña SQL:
--   SELECT id, usuario_id, desde, mes_horas FROM mi_espacio_licencias WHERE tipo = 'franco' AND activo = 1 AND mes_horas IS NOT NULL AND mes_horas <> DATE_FORMAT(DATE_SUB(desde, INTERVAL 2 MONTH), '%Y-%m');
-- Si hace falta conservarlo, exportar la tabla antes. Los usuarios y lo demás de Mi espacio no se tocan.
-- Si también se deshacen las horas acumuladas (rollback-mi-espacio-horas-acumuladas.sql), esto va antes, en el orden inverso
-- al de las migraciones (la columna nueva va después de horas_acumuladas).
-- Se puede volver a correr: si la columna ya no existe, se saltea.
-- =====================================================

SET NAMES utf8mb4;

ALTER TABLE `mi_espacio_licencias` DROP COLUMN IF EXISTS `mes_horas`;

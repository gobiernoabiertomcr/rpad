---
paths:
  - "services/datito*.js"
  - "controllers/datitoController.js"
  - "public/js/datito*.js"
  - "public/css/datito.css"
  - "tests/datito-*"
  - "tests/dobles/anthropic.js"
  - "tests/dobles/portal.js"
  - "tests/dobles/sin-dependencias.js"
  - "database/updates/*datito.sql"
  - "database/updates/*datito-cuentas.sql"
---
# Datito en Datasets

Antes de cambiarlo, leé `docs/temas/datito.md` (el recorrido de una pregunta, los límites, lo que se guarda, la pestaña Configuración → Datito y las decisiones con su motivo).
Si tocás las cuentas, las fichas de los archivos o la pestaña Fichas de Datito (`services/datitoCuentas.js`, `datitoFichas.js`, `datitoNumeros.js`, `public/js/datito-fichas.js`), leé también `docs/temas/datito-cuentas.md`.

- La clave de la API (`ANTHROPIC_API_KEY`) nunca va al repo, a un log, al chat ni a una respuesta.
  Ningún test la lee ni llama a la API real: los servidores de Datito arrancan con `clave-de-prueba` y el doble `tests/dobles/anthropic.js` (por `DATITO_ANTHROPIC_BASE_URL`), y los demás, sin clave (`tests/helpers.js`).
- El modelo elige el dataset y redacta; las filas, los enlaces y las fechas los pone el código, y ninguna cifra sale del modelo: una cuenta la calcula el código con la ficha revisada del archivo, y sin ficha revisada no suma.
- El servidor arma todos los textos de una respuesta (`texto`, `textos`, `cupo.aviso`): el panel los imprime tal cual.
- Los cupos se cuentan en una transacción antes de llamar al modelo; una negativa o una salida inválida también suman su uso.
- Los topes de lectura de `services/datitoArchivos.js` cuidan la memoria del hosting (1 GB para toda la cuenta): no se suben sin medir el peor caso.
- Solo se guarda lo que falla (`datito_fallidas`), con los correos y los números largos tapados (los nombres y las direcciones no: «Cómo usamos tus preguntas» lo dice).
- Ninguna respuesta devuelve un hash de un texto del cliente (la marca de «¿Te sirvió?» tampoco).
- `tests/permisos.test.js` corre contra la base compartida: ninguna ruta de Datito escribe ahí.

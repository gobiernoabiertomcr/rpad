---
paths:
  - "database/**"
  - "tests/schema.test.js"
---
# Migraciones y base de datos

Antes de escribir una migración o tocar el esquema, leé `docs/temas/base-de-datos.md`.
El orden general y las vueltas atrás están en `docs/temas/despliegue.md`.

- Una migración es aditiva y repetible, va antes que el código y lo nuevo va también en `database/schema.sql`.
- Cada una lleva su `rollback-*.sql`, que corre después de volver a los archivos anteriores.
- `rollback-mi-espacio.sql` y `rollback-feriados.sql` no se pueden correr solos mientras esté la de los días restituidos; `rollback-mi-espacio-agenda.sql`, mientras esté la del evento Personal (Público).
- `rollback-dato-quincena.sql` no se puede correr solo mientras estén la del correo y la de la principal del equipo: primero van `rollback-dato-quincena-principal-equipo.sql` y `rollback-dato-quincena-correo.sql`.
- Después de `migracion-notas-dgmit.sql` no se vuelven a correr `migracion-editor-auditoria.sql` ni `migracion-usuarios-superadmin.sql`: fijan el rol sin `colaborador`.
- Después de `migracion-mi-espacio-maternidad.sql` no se vuelve a correr `migracion-mi-espacio-restituciones.sql`, y `rollback-mi-espacio-restituciones.sql` va después de `rollback-mi-espacio-maternidad.sql`: fijan el tipo sin `maternidad`.
- `database/privado/` no se versiona: ahí van las cargas de datos de personas.

# Revisión — mantenimiento `postgres-only-localhost` (sin feature)

## Review — ronda 1 — 2026-12-17

**Veredicto:** APPROVED
Foto: 71d7b61a52d62b1fe2df3f3f811f7d1cbfe1da54   Revisado: cambio entero (`docker-compose.yml`, `docs/stack.md`)
Comprobado: encargo ↔ comprobaciones ejecutadas, arquitectura, convenciones,
verificación, CHECKPOINTS C1-C4 y C8. Checks: sin checks (no hay feature).
Riesgo: normal; `docker-compose.yml` no está en la lista de rutas sensibles del
harness y `docs/review.md` no añade ninguna.
Sin Importantes ni Menores.
Resumen de cierre: `progress/summaries/postgres-only-localhost.md`.

### Preexistentes (al roadmap)
1. `scripts/get-drive-refresh-token.mjs:78` — `server.listen(port, …)` no indica
   dirección: mientras el script está en marcha, el puerto 5555 escucha en todas las
   interfaces, no solo en este ordenador. Solo pasa al pedir un token nuevo de Drive.
   Se corrige pasando la dirección a `listen`.
   Prueba: un servidor `node:http` con `listen(0, …)` sin dirección da
   `address() = ::`. El script no se ha ejecutado.

### Qué se ejecutó
- **Puerto:** `docker port gastos-postgres` → solo `5432/tcp -> 127.0.0.1:5434`;
  `netstat -ano` → una única escucha en 5434, `127.0.0.1`. `docker compose config`
  da `host_ip: 127.0.0.1`, así que recrearlo lo mantiene; no hay otro archivo compose.
- **Conexión con `pg` a 5434:** `127.0.0.1` y `localhost` aceptan. La IP de la red
  local, las otras cinco IPv4 de este equipo y `::1` dan `ECONNREFUSED`. Probado
  desde este ordenador, no desde otro de la red.
- **Datos (solo SELECT):** volumen `gastos-backend_gastos_pgdata`, creado el
  2026-07-07 (no es nuevo), montado en `/var/lib/postgresql/data`; 19 migraciones
  aplicadas de 19 y la tabla de movimientos con filas. Los recuentos de antes del
  cambio no se pueden repetir: esa comparación es la del informe del implementer.
- **Otros contenedores:** los de `calendario` y `motorutas` llevan 2-3 días en
  marcha; este cambio no los ha reiniciado.
- **Otras vías de este proyecto:** la API escucha por defecto en `127.0.0.1` y `.env`
  no define `HOST`. El PostgreSQL nativo de Windows (5432), que conserva una base
  `gastos` sin uso, escucha en todas las interfaces, pero rechaza la conexión hecha
  con la IP de la red local («no hay una línea en pg_hba.conf», con un usuario
  inexistente y sin contraseña). `netsh interface portproxy` no tiene reglas. En la
  red de Docker del proyecto solo está `gastos-postgres`.
- **`./init.sh`:** salida 0; 112 archivos y 1658 tests pasados.

### Comprobado sin hallazgos
Documentos: las demás menciones a 5434 y a `docker compose up -d` siguen siendo
ciertas. Sin datos reales en el diff, el informe ni el resumen. Vocabulario.

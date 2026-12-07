# db-migrate-script — implementación

Cambio de mantenimiento, no es feature de `feature_list.json`. Aprobado por el
humano el 2026-12-07. No se ha ejecutado ninguna migración contra la base `gastos`
ni se ha escrito en ella.

## Archivos modificados / creados

- `package.json`: script nuevo `"db:migrate": "prisma migrate deploy"`.
  `prisma:migrate` (`prisma migrate dev`) se queda igual.
- `README.md`: paso 4 de la puesta en marcha pasa a `pnpm run db:migrate`; en la tabla
  de scripts, fila nueva de `db:migrate` y la de `prisma:migrate` dice que es solo
  para crear migraciones y remite a `docs/stack.md` por la línea falsa.
- `docs/stack.md` §Base de datos / Persistencia: el punto «Migraciones» describe los
  dos comandos (aplicar = `db:migrate`; crear = `pnpm run prisma:migrate --create-only --name <nombre>`)
  y la línea falsa de `descriptionSearch`: qué es, por qué sale, que se borra del
  `migration.sql` generado antes de aplicarlo con `db:migrate`.
- `docs/verification.md:52` y `:94`: `prisma:migrate` → `db:migrate`.
- `docs/database-backup.md:321` y `:329`: `prisma:migrate` → `db:migrate`.
- `src/db-migrate.docs.test.ts` (nuevo): el test del punto 3.

## Decisiones tomadas

- **Cómo distingue el test «crear» de «aplicar»: no lo distingue.** Leer una frase y
  decidir si manda crear o aplicar no es fiable, así que aplica el plan B del
  encargo: en `README.md` y en todos los `docs/*.md` salvo `docs/roadmap.md`, prohíbe
  **cualquier** línea que contenga `prisma:migrate` (cubre también `pnpm prisma:migrate`
  sin `run`), salvo dos:
  - en `README.md`, la línea que empieza por ``| `pnpm run prisma:migrate` `` (la fila
    de la tabla de scripts);
  - en `docs/stack.md`, la línea que empieza por `- **Crear una migración nueva`.
  Si falla, el mensaje es una lista `archivo:línea: texto`. Comprobado en rojo antes
  de tocar los documentos; salió:
  ```
  "README.md:28: pnpm run prisma:migrate      # aplica las migraciones (crea la BD si no existe)",
  "docs/database-backup.md:321: 3. **Antes** de `pnpm run prisma:migrate`, restaura:",
  "docs/database-backup.md:329: `pnpm run prisma:migrate`, la base ya tendría tablas y el comando te pediría",
  "docs/stack.md:127: - **Migraciones:** Prisma Migrate → `pnpm run prisma:migrate` (`prisma migrate dev`).",
  "docs/verification.md:52: # Prerrequisitos: docker compose up -d  &&  pnpm run prisma:migrate",
  "docs/verification.md:94: pnpm run prisma:migrate        # 2. aplica migraciones sobre la BD 'gastos'",
  ```
  Además comprueba que `package.json` define `db:migrate` como `prisma migrate deploy`
  y que `README.md` y `docs/stack.md` nombran `pnpm run db:migrate`.
- **Dónde vive el test:** archivo propio en la raíz de `src/`, como
  `src/retired-routes.docs.test.ts`, que es el precedente de test que lee `docs/` y
  `README.md`. No en `src/architecture.test.ts`, que vigila el código.
- **`--create-only` en la instrucción de crear.** El encargo pide borrar la línea falsa
  «del SQL generado antes de aplicarlo»; `prisma migrate dev` sin opciones crea y
  aplica en el mismo paso (así falló con la F73), así que la única forma de poder
  borrarla antes es `--create-only`. Comprobado en `pnpm exec prisma migrate dev --help`
  (Prisma 7.10.1): «--create-only  Create a new migration but do not apply it». pnpm
  11.22.0 pasa los argumentos tras el nombre del script.
- **La línea falsa, comprobada ejecutando, no deducida.** Creé dos bases desechables
  (`gastos_test_main_dbmigrate` y `gastos_test_shadow_dbmigrate`) en el contenedor, un
  archivo de configuración de Prisma temporal apuntando a ellas, y ejecuté
  `pnpm exec prisma migrate diff --config <temporal> --from-migrations prisma/migrations --to-schema prisma/schema.prisma --script`.
  Salida completa (exit 0):
  ```
  -- AlterTable
  ALTER TABLE "Movement" ALTER COLUMN "descriptionSearch" DROP DEFAULT;
  ```
  Después borré las dos bases y el archivo temporal. Es la única diferencia. Encaja
  con `prisma/schema.prisma:185` (`descriptionSearch String?`) y con la migración de la
  F47 (`GENERATED ALWAYS AS (...) STORED`, escrita a mano).
- **`docs/architecture.md:731` sigue siendo cierto** y no lo he tocado: dice que
  `prisma migrate dev` no informa de diferencias por los dos índices escritos a mano
  de ADR-011. El diff de arriba lo confirma: no aparecen. No dice nada de
  `descriptionSearch`.

## Documentos actualizados

`git grep -n "prisma:migrate\|migrate dev\|migrate deploy" -- . ':!progress' ':!specs'`
antes del cambio: `README.md:28,47`, `docs/stack.md:127`, `docs/verification.md:52,94`,
`docs/database-backup.md:321,329` (corregidas, ver arriba); `docs/architecture.md:731`
y `:2358`, `src/lib/test-db.ts:269`, la migración de la F47 (siguen siendo ciertas);
`docs/roadmap.md:440,446,450` (cuenta lo ocurrido, no tocado).

Después: `git grep -n "prisma:migrate\|db:migrate" -- . ':!progress' ':!specs'` solo
deja `prisma:migrate` en `README.md:48`, `docs/stack.md:133`, `package.json:25` y
`docs/roadmap.md:440,446`.

**Motor del harness (punto 4):** `git grep -n "prisma:migrate" -- .claude AGENTS.md CHECKPOINTS.md init.sh docs/specs.md CLAUDE.md`
no encuentra nada (exit 1). No hay nada que tocar ni que llevar a `harness-template`.

## Prueba real

No aplica: el cambio no lee datos de fuera. No se ha ejecutado `db:migrate` ni
`prisma:migrate` contra ninguna base.

## Último ./init.sh

Exit 0. Formato OK, `Test Files 107 passed (107)`, `Tests 1619 passed (1619)`,
«Entorno listo».

## Sugerencias fuera de scope (NO aplicadas)

- `docs/roadmap.md:446` dice «`pnpm exec prisma migrate deploy`, no `prisma:migrate`».
  Sigue siendo cierto, pero podría añadir «(`pnpm run db:migrate`)». No lo he tocado
  porque el encargo deja el roadmap fuera.

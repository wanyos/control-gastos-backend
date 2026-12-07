# db-migrate-script — revisión

Cambio de mantenimiento (no es feature de `feature_list.json`), aprobado por el
humano el 2026-12-07. Sin resumen de cierre en `progress/summaries/`: no es una
feature, mismo precedente que `progress/reviews/chore-dotenv-a-loadenvfile.md`.

## Review — 2026-12-07

**Veredicto:** APPROVED
Comprobado: lo pedido ↔ test, convenciones, documentos que dicen la verdad,
`./init.sh`. Checks: sin checks (no es feature). Sin hallazgos.

### Con qué se comprobó

- **El test falla si se reintroduce la instrucción.** Copia de seguridad de
  `docs/verification.md` y `README.md` en el scratchpad, añadida al final de
  `docs/verification.md` la línea `pnpm run prisma:migrate  # 2. aplica migraciones`
  y cambiado `README.md:28` a `pnpm prisma:migrate` (sin `run`).
  `pnpm exec vitest run src/db-migrate.docs.test.ts` → exit 1:
  ```
  + [
  +   "README.md:28: pnpm prisma:migrate          # aplica las migraciones de prisma/migrations que falten",
  +   "docs/verification.md:192: pnpm run prisma:migrate        # 2. aplica migraciones",
  + ]
  Tests  1 failed | 2 passed (3)
  ```
  Restaurados los dos archivos; `sha1sum -c` → `docs/verification.md: OK`,
  `README.md: OK`.
- **Los documentos dicen la verdad.** `git grep -n "prisma:migrate\|db:migrate\|migrate dev\|migrate deploy" -- . ':!progress' ':!specs'`:
  ya ninguna línea manda aplicar con `prisma:migrate`; quedan solo la fila de la
  tabla de `README.md:48`, `docs/stack.md:133` (crear, con `--create-only`),
  `package.json:25` y el relato de `docs/roadmap.md:440,446`. `package.json:23`
  define `db:migrate` = `prisma migrate deploy`. Lo que `docs/stack.md:127-147` dice
  de `descriptionSearch` cuadra con `prisma/schema.prisma:185`
  (`descriptionSearch String?`) y con
  `prisma/migrations/20260918140000_movement_description_search/migration.sql:16`
  (`GENERATED ALWAYS AS`). `docs/architecture.md:731` habla de los dos índices de
  ADR-011, no de esa columna: no contradice. El `prisma migrate diff` del informe
  no lo he repetido (habría que crear dos bases desechables); no se ha ejecutado
  ninguna migración contra `gastos`.
- **`./init.sh`** → exit 0:
  ```
  [OK]    feature_list.json válido (73 features)
  [OK]    Type check OK (tsc sin errores)
  [OK]    OK: pnpm run lint
  [OK]    OK: pnpm run format:check
   Test Files  107 passed (107)
        Tests  1619 passed (1619)
  [OK]    Entorno listo. Puedes empezar a trabajar.
  ```
  (107 = número de archivos `*.test.ts` del árbol, el nuevo incluido.)

### Comprobado sin hallazgos
Lo pedido (script, docs, aviso de `descriptionSearch`, test con archivo y línea),
convenciones del test (precedente `src/retired-routes.docs.test.ts`), documentos
que el cambio volvía falsos, vocabulario, ausencia de datos del humano, motor del
harness sin tocar.

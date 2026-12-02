# dependency-upgrade-2026-11 — revisión

## Review (2026-11-21)

**Veredicto:** APPROVED
Comprobado: lo encargado (puntos 1-9) ↔ diff, verificación, convenciones,
CHECKPOINTS C1-C5 y C8 (sin feature: sin `acceptance`, sin `checks`, no es SDD).
Checks: sin checks. Sin hallazgos.
Resumen de cierre: `progress/summaries/dependency-upgrade-2026-11.md`.

### Comandos ejecutados y qué salió

- `./init.sh` (una pasada) → **exit 0**. tsc OK, `pnpm run lint` OK,
  `pnpm run format:check` OK («All matched files use Prettier code style!»),
  `vitest run` v5.1.1: «Test Files 102 passed (102)», «Tests 1581 passed (1581)»,
  24.35 s; «Entorno listo». Sin fallos por tiempo, no hizo falta relanzar.
- `pnpm run build` → **exit 0**: «Generated Prisma Client (7.10.1)» y
  `tsc -p tsconfig.build.json` sin errores. `git status` después: los mismos
  cinco archivos que antes.
- `pnpm outdated` → solo `@types/node` 24.19.2 (última 26.6.6) y `prisma` 7.10.1
  (última 8.0.0-rc.34); ninguna otra directa. `npm view @types/node@24 version`
  → última 24.19.2; `npm view prisma@7 version` → última 7.10.1.
- `pnpm audit --prod` → «2 vulnerabilities found / Severity: 1 moderate | 1 high»:
  `effect <=3.22.0` (`.>@prisma/client>prisma>@prisma/config>effect`) y `uuid
  <11.1.1` (`.>exceljs>uuid`). Coincide con el informe.
- `pnpm why pg` → «Found 1 version of pg» (8.23.1, también para
  `@prisma/adapter-pg@7.10.1`).
- `pnpm install --frozen-lockfile` → «Already up to date», exit 0; `sha1sum` de
  `pnpm-lock.yaml` (`8cc4212a…`) y `package.json` (`00540c17…`) igual antes y
  después.
- Alcance del diff (`git status --short`, `git diff --stat`): `docs/stack.md`,
  `package.json`, `pnpm-lock.yaml`, `progress/current.md` y el informe nuevo.
  Ningún archivo de `src/`, tests ni `scripts/` (`git diff HEAD --stat -- src
  tests scripts` vacío), así que prettier no reformateó nada.
  `git diff --quiet HEAD -- pnpm-workspace.yaml` y `-- .oxlintrc.json` → exit 0.
  Sin `overrides`, `patchedDependencies` ni excepciones nuevas en `package.json`,
  `pnpm-lock.yaml` (cabecera `lockfileVersion: '9.0'`, `settings` sin cambios) ni
  `pnpm-workspace.yaml`.
- Lockfile contra `HEAD` (claves de `packages:` extraídas de `git show
  HEAD:pnpm-lock.yaml` y del árbol, `diff`): 462 → 463 entradas; cambian
  exactamente las que lista el informe: los seis pedidos, los 19
  `@oxlint/binding-*` 1.90.0 → 1.94.0, `@vitest/mocker` y `@vitest/spy` → 5.1.1,
  `tinybench` 6.2.2 → 6.2.4, `undici-types` 7.18.2 → 7.24.6, y la nueva
  `find-my-way@9.10.2`. Nada más. `uuid` y `exceljs` sin cambio.
- `find-my-way` duplicada: `pnpm why find-my-way` → 9.7.0 ← `@prisma/dev@0.24.17`
  y 9.10.2 ← `fastify@5.12.8`; `npm view @prisma/dev@0.24.17
  dependencies.find-my-way` → `9.7.0` (exacta); `npm view fastify@5.12.8
  dependencies.find-my-way` → `^9.10.0` (5.12.7 → `^9.6.0`). Se sostiene que no
  se pueden juntar sin forzar.
- `effect`: `npm view @prisma/config@7.10.1 dependencies.effect` → `3.20.0`
  (exacta); `npm view "effect@>=3.22.0 <4" version` → existen 3.22.1 a 3.22.5;
  `pnpm why effect` → una sola, 3.20.0 ← `@prisma/config@7.10.1` ← `prisma@7.10.1`.
  La corregida no cabe; no se forzó. `git grep` de imports de `effect`,
  `@prisma/config` o `prisma/config` → solo `prisma.config.ts:2` (lo lee el
  CLI). La carga de módulos del servidor que describe el informe no la he
  repetido; lo que sí comprobé apoya lo mismo.
- `@googleapis/drive`: `npm pack` de 27.0.0 y 27.1.0 en el directorio temporal,
  `diff -rq` → cambian `CHANGELOG.md`, `package.json` (solo `version`),
  `build/tsconfig.tsbuildinfo`, `build/v3.d.ts`, `build/v3.js.map`, `v3.ts`;
  `build/v3.js` y `build/index.js` idénticos. Única línea no comentario de
  `build/v3.d.ts`: `approvedRevisionId?: string | null;`. `git grep` en `src` y
  `scripts`: `auth.OAuth2` (`src/lib/drive.ts:19`,
  `scripts/get-drive-refresh-token.mjs:37`), `files.list/create/update/get`
  (`src/lib/drive-structure.ts`, `src/modules/backup/backup.drive.ts`),
  `about.get` en un test; ningún uso de aprobaciones. «No nos toca» se sostiene.
- Binarios: `oxlint --version` → 1.94.0; `prettier --version` → 3.10.1;
  `vitest --version` → 5.1.1.
- `docs/stack.md` ↔ `package.json`: fastify `^5.12.8`, drive `^27.1.0`, oxlint
  `^1.94.0`, Prettier 3.10.1, Vitest `^5.1.1`, Prisma/adapter `^7.10.1`,
  `pg@^8.23.1`, `typescript@^7.0.2`, `tsx@^4.23.15`, `fastify-plugin@^6.0.1`,
  `exceljs@^4.4.0`: coinciden. `git grep` de las versiones viejas fuera de
  `progress/`, `specs/` y el lockfile → solo `docs/roadmap.md:406` (historial
  fechado del cabo 27, sigue siendo cierto) y `127.0.0.1`.

### No comprobado

- Lo que el informe dice de las notas de versión de fastify, vitest, prettier y
  oxlint (no las he leído); los efectos están cubiertos por `./init.sh` en verde
  y la configuración de oxlint sin cambios.
- El arranque real del servidor y Drive contra Google (escribirían en la base y
  el Drive del humano).

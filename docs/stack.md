# Stack del proyecto

> **Rellenado a partir de la inspección del repo** (`package.json`,
> `tsconfig.json`, `prisma/`, `docker-compose.yml`, `src/`). Son datos
> descubribles del proyecto real, no propuestas. Actualízalo si cambia el stack.

## Lenguaje

- **TypeScript** (`typescript@^7.0.2`), compilado a **ES2022**.
- **Modo estricto activado.** `tsconfig.json` con `"strict": true`,
  `"module": "NodeNext"`, `"moduleResolution": "NodeNext"`.
- Proyecto **ESM** (`"type": "module"` en `package.json`): las importaciones
  relativas usan extensión `.js` (ej. `import { buildApp } from './app.js'`).

## Framework / Runtime

- **Framework:** Fastify `^5.12.8`.
- **Runtime:** Node.js — probado con `v24.18.0`; `engines.node` exige `>=24` (desde el 2026-09-13: vitest 5 pide `^22.12`, `@googleapis/drive` 26 y 27 piden `>=22` y `process.loadEnvFile()` es estable desde `24.10`).

## Librerías clave

- **ORM / DB:** Prisma `^7.10.1` (CLI `prisma` + `@prisma/client`), conectado
  con el **driver adapter** `@prisma/adapter-pg@^7.10.1` sobre `pg@^8.23.1`.
  El cliente se genera en `src/generated/prisma/` (generador `prisma-client`, ESM).
- **Validación de schemas:** JSON Schema **nativo de Fastify** (AJV integrado).
  No hay Zod/Typebox instalado; los schemas viven en el `*.schema.ts` de cada
  módulo (ej. `createAccountSchema` en
  [`src/modules/accounts/accounts.schema.ts`](../src/modules/accounts/accounts.schema.ts)).
- **Encapsulación de plugins:** `fastify-plugin@^6.0.1`.
- **Google Drive:** `@googleapis/drive@^27.1.0` (cliente Drive v3 + `auth`
  reexportado; **no** se declara `google-auth-library` aparte, ver ADR-007). Se
  eligió frente al monolito `googleapis` (~85x más pesado) por peso. Auth OAuth2
  con refresh token; el cliente se expone como `fastify.drive`.
- **Carga de entorno:** sin dependencia. `process.loadEnvFile()` nativo de Node
  (estable desde 24.10), llamado en `src/lib/load-env-file.ts`, que ignora solo un
  `.env` inexistente (Prisma 7 no autocarga `.env`). El script `scripts/get-drive-refresh-token.mjs` hace la misma llamada
  por su cuenta porque no puede importar TypeScript.
- **Lectura de `.xlsx`:** `exceljs@^4.4.0` (MIT). Lee el extracto `.xlsx` de
  Bankinter (feature 6 `bankinter-parser`) y, desde la feature 75, el de BBVA,
  desde un `Buffer` y **escribe** libros
  en memoria, lo que permite generar los fixtures sintéticos de test en código
  (sin datos reales ni red). Se eligió frente a SheetJS `xlsx`, cuya versión
  publicada en npm está **congelada en 0.18.5** con CVEs sin parchear (las
  versiones corregidas solo viven en el CDN de SheetJS, lo que rompería el flujo
  pnpm/lockfile). Coste asumido: árbol de dependencias más pesado (`jszip`,
  `unzipper`, `archiver`, `fast-csv`, `saxes`, `dayjs`). Ver ADR-010. Los parsers
  viven en `src/modules/bankinter/` y `src/modules/bbva/`, cada uno con su propio
  código de lectura, y **no** tocan Prisma ni la BD.
- **Estado / routing cliente / estilos:** N/A (backend sin UI).

## Build / Dev tooling

- **Gestor de paquetes:** **pnpm**, sin versión fijada en `package.json`
  (desde el 2026-10-28 no hay campo `packageManager`: corre el pnpm que tenga
  instalado cada equipo). Probado el 2026-10-28 con pnpm `11.22.0` (el instalado
  en el equipo de desarrollo) y con `12.5.1` (`pnpm install --frozen-lockfile`
  con las dos deja el lockfile igual). El lockfile versionado es
  `pnpm-lock.yaml`; `init.sh` detecta el gestor por el lockfile y corre
  `pnpm test`. **Usa siempre `pnpm`, nunca `npm`**: mezclarlos genera un
  `node_modules` distinto del que valida `init.sh`.
- **Arranque dev (recarga en caliente):** `pnpm run dev` → `tsx watch src/server.ts`
  (`tsx@^4.23.15`).
- **Build:** `pnpm run build` → `prisma generate && tsc -p tsconfig.build.json`
  (salida a `dist/`, que es lo que se despliega). `tsconfig.build.json` extiende
  `tsconfig.json` y solo cambia `exclude`: deja fuera `src/**/*.test.ts`,
  `src/**/*.fixture.ts` y `src/lib/test-*.ts` (los helpers que solo usan los tests
  y la configuración de vitest), para que `dist/` no lleve tests. Si algún día el
  código de producción importa uno de esos archivos, `tsc` lo compila igual
  (`exclude` solo quita puntos de entrada), así que el build no se rompe.
  Además, `vitest.config.ts` excluye `dist/**` de la búsqueda de tests
  (conservando las exclusiones por defecto de vitest).
- **Arranque producción:** `pnpm start` → `node dist/server.js`.
- **Type check:** `pnpm run typecheck` → `tsc --noEmit` (con `tsconfig.json`: comprueba
  también los tests, fixtures y helpers de test).
- **Lint:** `pnpm run lint` → `oxlint` (`oxlint@^1.94.0`, config en
  `.oxlintrc.json`: categoría `correctness`, plugins `typescript`/`unicorn`/
  `oxc`; ignora `src/generated/`, `dist/` y `node_modules/`). `lint:fix` para
  autofix. No pelea con Prettier: `correctness` no trae reglas de formato.
- **Format:** `pnpm run format:check` / `format` → Prettier `3.10.1`
  (`.prettierrc`: comillas simples, sin punto y coma, 2 espacios,
  100 columnas). `.prettierignore` excluye artefactos generados, el
  lockfile, los `.md` del harness y `feature_list.json`.

## Testing

- **Test runner:** **Vitest** `^5.1.1` (elegido 2026-07-10; alternativa
  `node:test` descartada por requerir cablear el loader tsx a mano).
  - `pnpm test` → `vitest run` (suite completa, la ejecuta también `./init.sh`).
  - `pnpm run test:watch` → `vitest` (modo watch en desarrollo).
- **Config:** `vitest.config.ts` — `environment: 'node'`, `.env` cargado vía
  `setupFiles: ['./src/lib/load-env-file.ts', './vitest.setup.ts']` (el mismo
  módulo que importa `src/server.ts`, y siempre antes de `./vitest.setup.ts`),
  `LOG_LEVEL=silent` para no ensuciar la salida. Desde la F27 hay además
  `./vitest.setup.ts` (por archivo de test) y `globalSetup: ['./vitest.global-setup.ts']`
  (una vez por pasada), y `maxWorkers` queda **fijado**: ver el punto siguiente.
- **Base de datos de la suite: DESECHABLE y por worker** (2026-08-20, F27; ver
  ADR-027). `pnpm test` **no** escribe en la base del humano (`gastos`): cada worker
  de vitest corre contra su propia `gastos_test_<n>`, en el **mismo** contenedor,
  clonada de una plantilla migrada (`gastos_test_template`). Se crean solas la
  primera vez, así que **no hay ningún paso nuevo para arrancar el proyecto** y
  **`init.sh` no cambia**: sigue siendo `docker compose up -d` y `./init.sh`. Coste
  medido: la suite pasa de ~6,1 s a ~7,4 s, y la primera pasada tras un clon nuevo
  ~2 s más (crear y migrar la plantilla). Dos guardianes la ponen roja: uno si un
  archivo de test deja una fila, otro si la base del humano cambia durante la pasada
  (foto de solo lectura antes/después, recuentos **y** secuencias).
- **La suite necesita el programa `docker`, no solo el PostgreSQL del contenedor**
  (desde la F55, 2026-10-02): los tests de `src/modules/backup/` sacan y restauran
  copias con `docker exec gastos-postgres`, sobre bases desechables
  `gastos_test_backup_<n>_<sufijo>` que el propio archivo crea y borra, y con un
  cliente de Drive simulado en memoria. No llaman al Drive real ni abren la base
  `gastos`. Coste medido: entre 2,3 y 3 s más por pasada.
- **Estilo:** tests de integración con `buildApp()` + `app.inject()` de
  Fastify contra el PostgreSQL real, sin mocks; limpian las filas que crean.
  Cómo se escribe uno: `docs/conventions.md` §Tests con base de datos.
- **Ubicación:** junto al archivo bajo test (ej.
  `src/modules/accounts/accounts.test.ts`), según `docs/conventions.md` §Tests.

## Base de datos / Persistencia

- **Motor:** PostgreSQL **17** (imagen `postgres:17-alpine` en `docker-compose.yml`).
- **Local:** `docker compose up -d` levanta el contenedor `gastos-postgres`
  en **`localhost:5434`** (BD `gastos`, credenciales `postgres` / `postgres`).
  El puerto se publica solo en `127.0.0.1`: desde otro equipo de la red no se
  puede conectar (cambiado el 2026-12-17).
- **Por qué 5434 y no 5432 (decidido por el humano, 2026-07-10):** en esta
  máquina `5432` lo ocupa un PostgreSQL 17.6 nativo de Windows (servicio
  `postgresql-x64-17`) y `5433` el relay de WSL/Docker. El contenedor se
  remapeó a `5434:5432` y `DATABASE_URL` apunta ahí; migraciones aplicadas al
  contenedor y suite verificada contra él (versión servida: 17.9 linux-musl).
  El PostgreSQL nativo conserva una BD `gastos` residual que ya no se usa.
- **Migraciones:** Prisma Migrate. Historial en `prisma/migrations/`. Dos comandos
  distintos (2026-12-07):
  - **Aplicar las migraciones que ya existen** (a tu base, en un ordenador nuevo, o
    cuando una feature trae una): `pnpm run db:migrate` (`prisma migrate deploy`).
    Solo aplica las de `prisma/migrations/` que le falten a la base de
    `DATABASE_URL`; no compara el schema con la base ni crea nada.
  - **Crear una migración nueva en desarrollo:** `pnpm run prisma:migrate --create-only --name <nombre>` (`prisma migrate dev`).
    Sin `--create-only`, además de crearla la aplica en el acto a la base de
    `DATABASE_URL`.
  - **La línea falsa de `descriptionSearch`.** Al comparar el schema con las
    migraciones, `prisma migrate dev` añade siempre a la migración que crea
    `ALTER TABLE "Movement" ALTER COLUMN "descriptionSearch" DROP DEFAULT;`. Esa
    columna (F47) es `GENERATED ALWAYS ... STORED`, se creó a mano en
    `prisma/migrations/20260918140000_movement_description_search/` y el schema la
    declara como `descriptionSearch String?` porque Prisma 7 no sabe expresarla.
    PostgreSQL rechaza esa línea. **Bórrala del `migration.sql` generado** (si no
    queda nada más, borra la carpeta de la migración) y después aplica con
    `pnpm run db:migrate`. Comprobado el 2026-12-07 con
    `prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma --script`
    sobre dos bases desechables: es la única diferencia que sale. Lo que pasó al
    usar `prisma migrate dev` para aplicar la migración de la F73: `docs/roadmap.md`.
- **Conexión:** el CLI la lee de `prisma.config.ts` (Prisma 7); en runtime se
  pasa vía el driver adapter en [`src/lib/prisma.ts`](../src/lib/prisma.ts).
- **Copia de la base de datos (F55, 2026-10-02; ver ADR-034):**
  `pnpm run db:backup` y `pnpm run db:restore`. **Los dos necesitan Docker en
  marcha y el contenedor `gastos-postgres` arrancado:** no se conectan a
  PostgreSQL por el puerto, ejecutan `docker exec gastos-postgres` con el
  `pg_dump`, el `pg_restore` y el `psql` que trae el contenedor (17.9; en el host
  Windows no hay `pg_dump` en el `PATH`). Sin dependencia nueva de npm. Solo sirven
  mientras la base sea ese contenedor. Pasos para el humano:
  [`database-backup.md`](./database-backup.md).

## Restricciones / decisiones de versionado

- **Prisma fijado a la major 7.** Prisma 7 cambió el modelo de configuración:
  la URL ya no vive en `schema.prisma` (se usa `prisma.config.ts` + driver
  adapter) y `.env` no se autocarga. No bajar a 6.x sin revisitar esa config.
- Versiones declaradas con rango caret (`^`) en `package.json`; el pin exacto
  vive en `pnpm-lock.yaml`.
- **El linter no puede atar la versión de TypeScript.** ESLint +
  `typescript-eslint` mantuvo TS aparcado en 6.0.3 durante toda la etapa
  anterior: `typescript-eslint` parsea con la API del compilador, así que
  declara un peer estricto (`>=4.8.4 <6.1.0` en su 8.67.0) y aborta al cargar
  el config si la versión no encaja — no falla un archivo, no analiza ninguno.
  Por eso el linter es `oxlint`, que trae parser propio y no depende del
  paquete `typescript`. Regla para el futuro: **ninguna herramienta de
  desarrollo bloquea una dependencia del runtime**; si vuelve a pasar, se
  cambia la herramienta, no se congela TypeScript.
- **Librerías explícitamente prohibidas:** ninguna registrada todavía
  (decisión del humano — añádelas aquí si las hay).

## Variables de entorno requeridas

| Nombre                       | Descripción                              | Obligatoria         | Ejemplo                                                              |
| ---------------------------- | ---------------------------------------- | ------------------- | ------------------------------------------------------------------- |
| `DATABASE_URL`               | Cadena de conexión a PostgreSQL. La suite **no** la usa tal cual: deriva de ella sus bases desechables `gastos_test_<n>` (ADR-027). | **sí**              | `postgresql://postgres:postgres@localhost:5434/gastos?schema=public` |
| `PORT`                       | Puerto HTTP del servidor.                | no (def. `3000`)    | `3000`                                                              |
| `HOST`                       | Interfaz de escucha. Por defecto solo este ordenador: la API no tiene autenticación, así que abrirla a la red (`0.0.0.0`) exige escribirlo a propósito (cambiado el 2026-10-16). | no (def. `127.0.0.1`) | `127.0.0.1`                                                          |
| `LOG_LEVEL`                  | Nivel de log de Fastify.                 | no (def. `info`)    | `info`                                                              |
| `GOOGLE_DRIVE_CLIENT_ID`     | Client id OAuth de Google Cloud (Drive). | **sí**              | `xxxx.apps.googleusercontent.com`                                  |
| `GOOGLE_DRIVE_CLIENT_SECRET` | Client secret OAuth de Google Cloud.     | **sí**              | `GOCSPX-…`                                                          |
| `GOOGLE_DRIVE_REFRESH_TOKEN` | Refresh token OAuth de larga duración.   | **sí**              | `1//…`                                                              |
| `GOOGLE_DRIVE_ROOT_FOLDER_ID` | Carpeta raíz `notas-banco/` creada a mano. Acepta el fileId pelado **o** la URL de la carpeta (se normaliza al arrancar al fileId). | **sí** | `1AbCdEfGhIj...` o `https://drive.google.com/drive/folders/1AbCdEfGhIj...` |
| `GOOGLE_DRIVE_BACKUP_FOLDER_ID` | Carpeta de Drive `backup-control-gastos`, creada a mano **fuera** de `notas-banco/`, a la que `pnpm run db:backup` sube las copias de la base de datos y de la que `pnpm run db:restore` las lee (F55, ADR-034). Acepta el fileId pelado **o** la URL de la carpeta; **el nombre de la carpeta no sirve**. Sin la variable, el servidor y la suite funcionan igual y solo fallan esos dos comandos. Una línea sin valor o con espacios sí impide arrancar. | no (solo la usan `db:backup` y `db:restore`) | `1AbCdEfGhIj...` o `https://drive.google.com/drive/folders/1AbCdEfGhIj...` |

> Fuente: `.env.example`, [`src/server.ts`](../src/server.ts) (`PORT`, `HOST`),
> [`src/app.ts`](../src/app.ts) (`LOG_LEVEL`) y
> [`src/config/env.ts`](../src/config/env.ts) (las tres de Drive,
> `GOOGLE_DRIVE_ROOT_FOLDER_ID` y `GOOGLE_DRIVE_BACKUP_FOLDER_ID`). Cómo preparar
> la carpeta de copias y qué poner en su variable:
> [`database-backup.md`](./database-backup.md) §1. Cómo obtener las de Drive:
> `specs/03-drive-connection/design.md` §10 (pasos manuales del humano); cómo obtener
> el fileId de la raíz: `specs/04-drive-structure/design.md` §9 (de la URL de la
> carpeta). `GOOGLE_DRIVE_ROOT_FOLDER_ID` admite tanto el fileId pelado como la
> URL de la carpeta; `normalizeDriveFolderId` en
> [`src/config/env.ts`](../src/config/env.ts) extrae el id al arrancar.

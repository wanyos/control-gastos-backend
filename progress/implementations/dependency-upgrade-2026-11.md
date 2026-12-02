# dependency-upgrade-2026-11 — implementación

Tarea de mantenimiento aprobada por el humano el 2026-11-21, sin feature en
`feature_list.json`. Sin commit. No se ha escrito en la base del humano (`gastos`)
ni en su Drive: todo lo ejecutado son instalaciones, `prisma generate`, la suite
(con sus bases desechables), `pnpm run build` y dos cargas de módulos sin conexión
(ver §`effect`).

## Archivos modificados / creados

- `package.json` — seis rangos subidos (tabla de abajo).
- `pnpm-lock.yaml` — lo escribió `pnpm install` al cambiar los rangos; sin
  ediciones a mano, sin `--lockfile-only`, sin `pnpm dedupe`.
- `src/generated/prisma/` — regenerado con `prisma generate` 7.10.1 (no está en git).
- `docs/stack.md` — cinco versiones.
- `progress/current.md` — nota de la tarea en curso.
- Este informe.

`pnpm-workspace.yaml` no cambia (`git diff --quiet` → sin cambios): ninguna versión
nueva tenía menos de 24 h (la más reciente, vitest 5.1.1, es del 2026-11-18).

## Estado de partida (medido hoy)

Node v24.18.0, pnpm 11.22.0, árbol limpio. `pnpm outdated` dio exactamente la tabla
del leader (fastify 5.12.7→5.12.8, @googleapis/drive 27.0.0→27.1.0, oxlint
1.90.0→1.94.0, prettier 3.9.10→3.10.1, vitest 5.0.5→5.1.1, @types/node 24.13.4
(última 26.6.6), prisma 7.10.1 (última 8.0.0-rc.34)). Ninguna otra dependencia
directa sale en `pnpm outdated`.

Dentro de las majors fijadas (`npm view <paquete>@<major> version`):
- `@types/node@24` → la última es **24.19.2**.
- `prisma@7`, `@prisma/client@7`, `@prisma/adapter-pg@7` → la última es **7.10.1**,
  la instalada. No se tocan.

## Versiones antes / después

| Paquete | Antes (instalada) | Después (instalada) | Rango en `package.json` |
|---|---|---|---|
| `fastify` | 5.12.7 | 5.12.8 | `^5.12.8` |
| `@googleapis/drive` | 27.0.0 | 27.1.0 | `^27.1.0` |
| `oxlint` (dev) | 1.90.0 | 1.94.0 | `^1.94.0` |
| `prettier` (dev) | 3.9.10 | 3.10.1 | `^3.10.1` |
| `vitest` (dev) | 5.0.5 | 5.1.1 | `^5.1.1` |
| `@types/node` (dev) | 24.13.4 | 24.19.2 (se queda en la major 24) | `^24.19.2` |
| `prisma`, `@prisma/client`, `@prisma/adapter-pg` | 7.10.1 | 7.10.1 (sin cambio: no hay 7.x más nueva) | `^7.10.1` |

Salida de `pnpm install` (pnpm 11.22.0), exit 0:

```
dependencies:
- @googleapis/drive 27.0.0
+ @googleapis/drive 27.1.0
- fastify 5.12.7
+ fastify 5.12.8

devDependencies:
- @types/node 24.13.4
+ @types/node 24.19.2 (26.6.6 is available)
- oxlint 1.90.0
+ oxlint 1.94.0
- prettier 3.9.10
+ prettier 3.10.1
- vitest 5.0.5
+ vitest 5.1.1

Done in 15.2s using pnpm v11.22.0
```

Versiones comprobadas con los binarios: `oxlint --version` → `Version: 1.94.0`;
`prettier --version` → `3.10.1`; `prisma generate` → `Generated Prisma Client (7.10.1)`.

### Sin subir por cambio de major (decide el humano)

- **`@types/node` 26.6.6:** son los tipos de Node 26; el runtime es Node 24
  (`engines.node >=24`, probado con 24.18.0). Subirlo daría por buenos en `tsc`
  APIs que Node 24 no tiene.
- **`prisma` 8.0.0-rc.34:** no es estable (es una `rc`) y `docs/stack.md` fija la
  major 7. No hay versión 8 estable que proponer.

Ninguna otra dependencia directa tiene versión nueva solo en otra major.

## Qué ha cambiado en el lockfile además de lo pedido

Comparación de los `paquete@versión` de la sección `packages:` de `HEAD` contra la
actual (462 → 463 entradas). Cambian:

- Los seis pedidos: `fastify`, `@googleapis/drive`, `oxlint`, `prettier`,
  `vitest`, `@types/node@24.13.4 → 24.19.2`.
- Dependencias suyas: los 19 `@oxlint/binding-*` 1.90.0 → 1.94.0;
  `@vitest/mocker` y `@vitest/spy` 5.0.5 → 5.1.1 y `tinybench` 6.2.2 → 6.2.4
  (vitest); `undici-types` 7.18.2 → 7.24.6 (`@types/node` 24.19.2).
- **Nueva: `find-my-way@9.10.2`, junto a la `find-my-way@9.7.0` que ya estaba.**
  `pnpm why find-my-way` → «Found 2 versions»: 9.10.2 la usa `fastify@5.12.8`
  (pide `^9.10.0`; la 5.12.7 pedía `^9.6.0` y compartía la 9.7.0), y 9.7.0 la usa
  `@prisma/dev@0.24.17`, que la fija **exacta** (`"find-my-way": "9.7.0"`, de
  `npm view @prisma/dev@0.24.17 dependencies`). No se pueden juntar sin forzar
  la versión de `@prisma/dev`, así que se dejan las dos. `@prisma/dev` lo trae el
  CLI `prisma`; en la carga del servidor (ver §`effect`) no aparece ningún
  `@prisma/dev`.

Nada más entra, sale ni cambia. `@types/node` sigue con tres copias (14.18.63,
24.19.2 y 26.2.0, esta última de `@types/pg`, como en octubre).

### Una sola copia de `pg`

```
$ pnpm why pg
pg@8.23.1
├─┬ @prisma/adapter-pg@7.10.1
│ └── gastos-backend@1.0.0 (dependencies)
├── gastos-backend@1.0.0 (devDependencies)
└─┬ pg-pool@3.14.0
  └── pg@8.23.1 [circular]

Found 1 version of pg
```

### El lockfile se instala tal cual

`pnpm install --frozen-lockfile` en el repositorio → «Already up to date», exit 0;
`sha1sum` de `pnpm-lock.yaml` y `package.json` igual antes y después. El lockfile
sigue empezando por `lockfileVersion: '9.0'`.

## Qué cambia en cada versión y si nos toca

### fastify 5.12.8 (parche, 2026-11-02)

Notas de la versión en GitHub: «Security Release», arreglo de
`GHSA-3qgw-9275-xf8w`, más retroportes: el código de estado de un error se limita
a 400–599 (si no, 500), los errores síncronos de un analizador de `Content-Type`
propio quedan contenidos, tipos de rutas, `routerOptions.compile`, `onClose` con
recursos desechables. No he comprobado si el aviso de seguridad afecta a nuestro
uso (no he leído el detalle del aviso). La suite completa pasa con la 5.12.8.

### @googleapis/drive 27.1.0

`CHANGELOG.md`: «Features — drive: update the API» (commit `05a0f51`), sin más.
Descargué 27.0.0 y 27.1.0 con `npm pack` en el directorio temporal y comparé:

- `diff -rq`: cambian `CHANGELOG.md`, `package.json` (solo la versión),
  `build/tsconfig.tsbuildinfo`, `build/v3.d.ts`, `build/v3.js.map` y `v3.ts`.
  **`build/v3.js` y `build/index.js`, el código que se ejecuta, no cambian.**
- `v3.ts`: un campo opcional nuevo, `approvedRevisionId?: string | null`, en
  `Schema$Approval` (la revisión del archivo cuando una aprobación termina en
  APPROVED), y la misma línea en siete comentarios de ejemplo. En
  `build/v3.d.ts` la única línea cambiada que no es comentario es esa.
- Lo que usamos (`git grep`): `auth.OAuth2` en `src/lib/drive.ts` y
  `scripts/get-drive-refresh-token.mjs`; `files.list`, `files.create`,
  `files.update` y `files.get` en `src/lib/drive-structure.ts` y
  `src/modules/backup/backup.drive.ts`. No usamos aprobaciones. **No nos toca.**

### vitest 5.1.0 y 5.1.1

Notas de las versiones en GitHub. 5.1.0: opciones nuevas `--last-failed` y
`--since-last-run`, `Temporal` en `vi.setSystemTime()`, temporizadores falsos para
`node:timers`, revisión interactiva de snapshots, resultado por intento en
reintentos, muchas cosas del modo navegador y de cobertura; arreglos de mocks,
caché de módulos y del entorno `vm`. 5.1.1: variables de entorno de la caché de
módulos; arreglos, entre ellos «Throw timeout error classes instead of Error» y
«Give each test attempt a new `signal`».

Nos toca poco: `git grep` de `useFakeTimers`, `setSystemTime`, `node:timers`,
`toMatchSnapshot`, `retry` y `testTimeout` en los `.ts` no encuentra ningún uso
(solo palabras sueltas en comentarios). No usamos modo navegador ni cobertura. Lo
único que podría notarse es el cambio de clase del error por tiempo, que solo
cambia cómo se informa un test que se pasa de tiempo. Suite completa en verde con
5.1.1.

### prettier 3.10.0 y 3.10.1

Notas de la versión (`website/blog/2026-11-11-3.10.0.md` del repositorio de
prettier) y `CHANGELOG.md`: plugin oficial nuevo `@prettier/plugin-yuku`
(opcional), sintaxis nueva de Flow y propuestas de JavaScript, y una lista larga
de arreglos de formato (sobre todo de comentarios en sitios raros, paréntesis de
`TSInstantiationExpression`, YAML, Markdown, CSS, HTML, Vue). 3.10.1 solo arregla
GraphQL.

**No reformatea nada nuestro:** `pnpm run format:check` con 3.10.1 →
«All matched files use Prettier code style!», exit 0. No ha hecho falta
`pnpm run format`; no cambia ningún archivo.

### oxlint 1.91 a 1.94

Notas de las versiones en GitHub (`oxlint_v1.91.0` … `oxlint_v1.94.0`): ninguna
regla nueva; opciones nuevas en reglas existentes, arreglos, sugerencias en vez
de arreglos automáticos, y rendimiento. En 1.91 pasan de `correctness` a
`suspicious` `unicorn/no-useless-error-capture-stack-trace` y
`typescript/no-non-null-asserted-nullish-coalescing`; en 1.94 «Mark oxc rules as
recommended».

Medido sobre el mismo árbol:

- `pnpm exec oxlint` (1.94.0) → sin salida, exit 0. `--format=json` →
  `diagnostics 0, files 234, rules 96`.
- `npx oxlint@1.90.0 --format=json` → `diagnostics 0, files 234, rules 96`.
- `--print-config` de las dos versiones: **idéntico** (`diff` exit 0, 111
  entradas en `rules`). Ninguna de las dos reglas que cambian de categoría está
  en la configuración de 1.90 ni en la de 1.94.

**No entra ninguna regla nueva en `correctness` con nuestra configuración y no hay
diagnósticos.** `.oxlintrc.json` no se ha tocado.

## `effect` (aviso nuevo de `pnpm audit --prod`)

- **La versión corregida no cabe.** `@prisma/config@7.10.1` pide
  `"effect": "3.20.0"` **exacto** (`npm view @prisma/config@7.10.1
  dependencies.effect` → `3.20.0`; lo mismo en su `package.json` instalado). Las
  corregidas son `>=3.22.1` (existen 3.22.1 a 3.22.5). `@prisma/config@7.10.1` es
  la de la última `prisma` 7, así que subir prisma dentro de la 7 tampoco lo
  arregla. **No se ha forzado** ni se ha ejecutado `pnpm update effect` (con un
  rango exacto no puede elegir otra versión). Cadena: `pnpm why effect` →
  `effect@3.20.0` ← `@prisma/config@7.10.1` ← `prisma@7.10.1` ← (`@prisma/client`
  y la devDependency).
- **Dónde se ejecuta (comprobado ejecutándolo):** con un registro de cada módulo
  que resuelve Node (`module.registerHooks`, script en el directorio temporal):
  - Importar `src/app.ts` y `src/lib/prisma.ts` y crear un `PrismaClient` con el
    adaptador contra una dirección que no existe (sin conectar, sin consultar):
    1752 módulos resueltos, **ninguno** de `effect` ni de `@prisma/config`. De
    prisma solo cargan `@prisma/client`, `@prisma/client-runtime-utils`,
    `@prisma/debug`, `@prisma/driver-adapter-utils` y `@prisma/adapter-pg`.
  - `prisma --version` (el CLI, que lee `prisma.config.ts`): resuelve
    `@prisma/config@7.10.1` y **`effect@3.20.0`**.

  Es decir: lo carga el CLI de prisma (`generate`, `migrate`, `studio`, que leen
  `prisma.config.ts` con `defineConfig` de `prisma/config`), no el servidor al
  arrancar ni al crear el cliente. **No comprobado:** que ninguna consulta del
  servidor cargue `effect` más tarde de forma perezosa; haría falta el mismo
  registro de módulos con el servidor en marcha contra una base desechable y una
  pasada por los endpoints.

## pnpm audit --prod

| Momento | Total | high | moderate |
|---|---|---|---|
| Antes (2026-11-21) | 2 | 1 (`effect`) | 1 (`uuid`) |
| Después | 2 | 1 (`effect`) | 1 (`uuid`) |

Salida literal antes y después: `2 vulnerabilities found` / `Severity: 1 moderate | 1 high`.
`effect`: `<=3.22.0`, path `.>@prisma/client>prisma>@prisma/config>effect`.
`uuid`: `<11.1.1`, path `.>exceljs>uuid` (riesgo aceptado, cabo 27; no se toca).

## Documentos actualizados

`git grep -n -E "5\.12\.7|27\.0\.0|drive\W+27\b|1\.90(\.0)?\b|3\.9\.10|5\.0\.5|24\.13\.4|vitest 5\.0|prettier 3\.9"`
fuera de `progress/`, `specs/` y el lockfile:

- `docs/stack.md:17` Fastify `^5.12.7` → `^5.12.8`.
- `docs/stack.md:30` `@googleapis/drive@^27.0.0` → `^27.1.0`.
- `docs/stack.md:73` `oxlint@^1.90.0` → `^1.94.0`.
- `docs/stack.md:77` Prettier `3.9.10` → `3.10.1`.
- `docs/stack.md:84` Vitest `^5.0.5` → `^5.1.1`.

No corregidas, a propósito:
- `docs/roadmap.md:406` (cabo 27, cerrado el 2026-11-06): cita «fastify 5.12.7 …
  @googleapis/drive 27.0.0» como lo subido el 2026-10-28; es historial fechado y
  sigue siendo cierto.
- Coincidencias que no son versiones: `127.0.0.1` en `.env.example`,
  `docs/stack.md:165` y tests; importes `1.90` y `3241.90` en tests.
- `docs/stack.md:18` (los `engines`): sigue siendo cierto
  (`npm view … engines`: drive 27.1.0 `>=22.0.0`, vitest 5.1.1
  `^22.12.0||^24.0.0||>=26.0.0`, oxlint 1.94.0 `^20.19.0||>=22.12.0`).

## Último ./init.sh

Una sola pasada, **exit 0**, sin fallos por tiempo:

```
[OK]    Type check OK (tsc sin errores)
[OK]    OK: pnpm run lint
[OK]    OK: pnpm run format:check
 Test Files  102 passed (102)
      Tests  1581 passed (1581)
   Duration  29.48s (tests 50%, import 40%, setup 5%, transform 4%)
[OK]    Todos los tests pasan
[OK]    Entorno listo. Puedes empezar a trabajar.
```

## pnpm run build

Exit 0. `prisma generate` → `✔ Generated Prisma Client (7.10.1) to .\src\generated\prisma`,
y `tsc -p tsconfig.build.json` sin errores. El CLI de prisma muestra además su
cartel de que hay una major nueva (la 8), que no se sigue. `dist/` está en
`.gitignore`; `git status` tras el build: solo `docs/stack.md`, `package.json` y
`pnpm-lock.yaml` (más este informe y `progress/current.md`).

## Último ./init.sh --checks

No aplica: no hay feature.

## Prueba real que le queda al humano

- **Drive:** no hace falta por esta subida: el código que se ejecuta de
  `@googleapis/drive` (`build/v3.js`, `build/index.js`) es idéntico byte a byte
  entre 27.0.0 y 27.1.0. Los tests usan un Drive simulado; contra Google no se ha
  probado.
- **fastify 5.12.8:** la suite usa `app.inject()`, no un servidor escuchando. Si
  quiere verlo arrancado: `pnpm run dev` y abrir la aplicación del frontend como
  siempre (una lista de movimientos y una importación). No lo he hecho: escribiría
  en su base.

## Sugerencias fuera de scope (NO aplicadas)

- El aviso high de `effect` no está apuntado en `docs/roadmap.md` (el cabo 27
  está cerrado y dice que queda solo `uuid`). Se podría apuntar como cabo suelto
  nuevo: se va cuando prisma publique una 7.x que pida `effect >=3.22.1`, o al
  pasar a la 8 estable.

# Resumen — mantenimiento `dependency-upgrade-2026-11` (sin feature)

Fecha de cierre: 2026-11-21
Intención original: tarea de mantenimiento aprobada por el humano el 2026-11-21
(«sin romper nada»), sin entrada en `feature_list.json` (y por tanto sin bloque
`intent` ni `checks`).
Informe del implementer: [`progress/implementations/dependency-upgrade-2026-11.md`](../implementations/dependency-upgrade-2026-11.md).
Revisión: [`progress/reviews/dependency-upgrade-2026-11.md`](../reviews/dependency-upgrade-2026-11.md).

## Qué hace ahora la app que antes no

Nada nuevo de cara al usuario. Seis dependencias directas suben dentro de su
major: fastify 5.12.8 (versión de seguridad), `@googleapis/drive` 27.1.0, oxlint
1.94.0, Prettier 3.10.1, Vitest 5.1.1 y `@types/node` 24.19.2. `pnpm audit
--prod` sigue en 2 avisos (1 high de `effect`, 1 moderate de `uuid`).

## Por dónde se toca (puntos de entrada)

| Cómo se usa | Código |
| --- | --- |
| Rangos de las dependencias de producción | [package.json:37](../../package.json#L37) |
| Rangos de las dependencias de desarrollo | [package.json:45](../../package.json#L45) |

## Dónde está el código

### Dependencias

| Qué hace | Dónde |
| --- | --- |
| Rangos subidos: `fastify` `^5.12.8`, `@googleapis/drive` `^27.1.0`, `oxlint` `^1.94.0`, `prettier` `^3.10.1`, `vitest` `^5.1.1`, `@types/node` `^24.19.2`. Prisma sigue en `^7.10.1` | [package.json](../../package.json) → `dependencies`, `devDependencies` |
| Versiones resueltas, escritas por `pnpm install` (sin ediciones a mano). Además de los seis: bindings de oxlint, `@vitest/mocker`, `@vitest/spy`, `tinybench`, `undici-types`, y una segunda `find-my-way` (9.10.2 para fastify; 9.7.0 la fija exacta `@prisma/dev`) | [pnpm-lock.yaml](../../pnpm-lock.yaml) → `importers`, `packages` |
| Cliente Prisma regenerado con 7.10.1 (no está en git) | `src/generated/prisma/` |

### Documentos

| Qué hace | Dónde |
| --- | --- |
| Versiones nuevas | [docs/stack.md](../../docs/stack.md) → «Framework / Runtime», «Librerías clave», «Build / Dev tooling», «Testing» |
| Estado de la tarea | [progress/current.md](../current.md) |

### Tests

No hay tests nuevos: es una subida de versiones. La comprueba la suite entera
(`./init.sh`: tsc, oxlint, Prettier y 1581 tests en 102 archivos).

## Cumplimiento de lo aprobado

Sin `intent`; se comprueba contra lo encargado:

- ✅ Subir fastify, drive, oxlint, prettier, vitest y lo demás dentro de su major
  → `pnpm outdated` solo lista `@types/node` 26 y `prisma` 8 rc.
- ✅ Prisma en la 7 (los tres a 7.10.1), `@types/node` en la 24 → 7.10.1 y 24.19.2.
- ✅ Ninguna subida de major; las que hay, apuntadas en el informe.
- ✅ `effect` sin forzar: `@prisma/config@7.10.1` lo pide exacto (3.20.0) y la
  corregida es `>=3.22.1`.
- ✅ `uuid` y `exceljs` sin tocar.
- ✅ `.oxlintrc.json` sin cambios; oxlint sin diagnósticos.
- ✅ Una sola `pg` (`pnpm why pg` → 8.23.1); el lockfile no mueve nada fuera de lo
  que dice el informe; `pnpm install --frozen-lockfile` no lo cambia.
- ✅ `docs/stack.md` coincide con `package.json`.
- ✅ Sin escrituras en la base `gastos` ni en el Drive (todo con bases
  desechables y paquetes descargados al directorio temporal).
- Sin check: no hay feature. `./init.sh` exit 0 y `pnpm run build` exit 0.

## Decisiones que se tomaron por ti

- Se dejan dos copias de `find-my-way`: juntarlas exigiría forzar la versión que
  fija `@prisma/dev` (lo trae el CLI de prisma).

## Qué NO se tocó / quedó fuera

- `@types/node` 26 y `prisma` 8 (rc).
- El aviso high de `effect`: viene fijado por `@prisma/config@7.10.1`, la de la
  última prisma 7. No está apuntado en `docs/roadmap.md` (el informe lo sugiere
  como cabo suelto; decides tú).
- El servidor arrancado y Drive contra Google no se han probado. El código que se
  ejecuta de `@googleapis/drive` es idéntico entre 27.0.0 y 27.1.0 (comparado en
  la revisión).

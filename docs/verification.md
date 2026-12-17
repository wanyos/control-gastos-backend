# Verificación — Cómo demostrar que el trabajo funciona

> Regla de oro: **el agente no dice "funciona", lo demuestra**.
> Toda feature termina con evidencia ejecutable, no con afirmaciones.
>
> **Estado:** test runner configurado (**Vitest**, 2026-07-10). `pnpm test`
> ejecuta la suite y `./init.sh` la corre en su paso 6. Ver `docs/stack.md`
> §Testing para la configuración.

## Niveles de verificación

### Nivel 1 — Tests unitarios (obligatorio)

Toda función / módulo público en `src/` tiene al menos un test que:

1. Cubre el camino feliz.
2. Cubre al menos un camino de error si la función puede fallar.

**Comando para ejecutar todos los tests:**

```bash
pnpm test            # vitest run — suite completa
pnpm run test:watch  # vitest en modo watch durante el desarrollo
```

Verificación complementaria: el type check estricto (lo ejecuta también
`./init.sh`, y tipa también los archivos de test):

```bash
pnpm run typecheck   # tsc --noEmit — debe terminar sin errores
```

### Nivel 2 — Test de integración (obligatorio para features de API)

Las features de API se prueban cruzando la capa HTTP + Fastify + Prisma contra
una base de datos PostgreSQL real — que desde la F27 es la base **desechable** del
worker (`gastos_test_<n>`), nunca la del humano: cómo se escribe uno está en
`docs/conventions.md` §Tests con base de datos y el porqué en el ADR-027. La forma idiomática ya está en uso: levantar
la app con `buildApp()` y ejercerla con **`app.inject()`** (sin abrir puerto
real). Ejemplos vivos: `src/modules/accounts/accounts.test.ts`,
`src/modules/categories/categories.test.ts` y
`src/modules/movements/movements.test.ts` (cubren 201/lista/400/404/409 y limpian
las filas que crean).

> **Los movimientos se siembran con el cliente Prisma dentro del test**, no por
> API: `/api/movements` es de solo lectura y no hay endpoint de alta. Los
> movimientos entran solo por importación.

Equivalente manual con curl (para probar a mano contra el servidor en marcha):

```bash
# Prerrequisitos: docker compose up -d  &&  pnpm run db:migrate
BASE=http://localhost:3000

# Crear una cuenta -> 201 con el recurso creado
curl -s -X POST "$BASE/api/accounts" \
  -H 'Content-Type: application/json' \
  -d '{"iban":"ES9820385778983000760236","bank":"bankinter"}'

# Listarlas -> incluye la creada, cada una con su `balance` resuelto
curl -s "$BASE/api/accounts"

# Validación: falta 'bank' -> 400
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$BASE/api/accounts" \
  -H 'Content-Type: application/json' -d '{"iban":"ES9820385778983000760236"}'

# IBAN repetido -> 409
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$BASE/api/accounts" \
  -H 'Content-Type: application/json' \
  -d '{"iban":"ES9820385778983000760236","bank":"bankinter"}'

# No encontrada -> 404
curl -s -o /dev/null -w '%{http_code}\n' "$BASE/api/accounts/99999"

# Categorías y movimientos
curl -s -X POST "$BASE/api/categories" \
  -H 'Content-Type: application/json' -d '{"name":"Food","kind":"expense"}'
curl -s "$BASE/api/categories"
curl -s "$BASE/api/movements"    # solo lectura: no hay POST ni DELETE
```

> Esta secuencia ya está portada a tests automáticos (`pnpm test`); el bloque
> curl anterior se conserva solo como referencia para pruebas manuales.

Frontend / E2E (Playwright, Cypress): N/A — este proyecto es solo backend.

### Nivel 3 — Smoke test manual (opcional pero recomendado)

Flujo end-to-end desde cero que valida que el servidor arranca, conecta a
PostgreSQL y responde:

```bash
docker compose up -d          # 1. levanta PostgreSQL (gastos-postgres, :5434)
pnpm run db:migrate            # 2. aplica migraciones sobre la BD 'gastos'
pnpm run dev                   # 3. arranca el servidor (http://localhost:3000)

# En otra terminal:
curl -s http://localhost:3000/health       # -> {"status":"ok",...}
curl -s http://localhost:3000/health/db    # -> {"status":"ok","database":"up"}
```

Verde = el proceso responde (`/health`) y la base de datos está accesible
(`/health/db`).

#### La prueba real en este proyecto (`proceso/CHECKPOINTS.md` del plugin `harness`, §C4 bis)

En este proyecto, «datos de fuera del código» son sobre todo los **archivos de
banco** que descarga el humano y sus archivos de producto: toda feature que
añada o cambie un parser de banco, o la lectura de un archivo que él escribe,
pasa su archivo real por el código nuevo antes de cerrar. Se hace con
`pnpm run parse-file <banco> <ruta-del-archivo>` (desde la feature 52): el archivo
se lee de donde el humano lo tenga en su disco, y el comando no guarda nada ni toca
la base de datos ni Drive. Su salida se puede pegar tal cual en el informe.
El resultado lleva recuentos y forma, nunca contenido: ni importes, ni IBAN, ni
nombres, ni conceptos literales (ADR-017).

Por qué aquí pesa tanto: las primeras pasadas encontraron defectos que la suite
en verde no podía ver. En N26 (2026-08-18, 493 tests en verde) el IBAN se
guardaba literal y el mismo IBAN con y sin espacios creaba dos cuentas → F21. En
Openbank (2026-08-19, 628 tests en verde) había importes reales colados en un
fixture —que `src/no-real-data.test.ts` no veía porque no lee `.xls`— y un
mensaje de error falso ante un archivo guardado en otra codificación → F22. En
Trade Republic (2026-08-20, 721 tests en verde) la documentación afirmaba algo
falso sobre su extracto, y el volcado de un archivo rechazado llenaba
`src/no-real-data.test.ts` de 270 avisos falsos → F24.

Hasta el 2026-10-01 el resultado iba en
`progress/explorations/prueba-real-<tema>-<fecha>.md`; desde entonces va en el
informe del implementer, sección `## Prueba real`. Los informes antiguos se
quedan donde están.

### Nivel 4 — Trazabilidad de requirements (obligatorio para features con `"sdd": true`)

Cada `R<n>` de `specs/<nn>-<name>/requirements.md` debe poder mapearse a al
menos un test concreto. El reviewer rechaza si falta cobertura.

El implementer documenta el mapa en `progress/implementations/<name>.md`:

```markdown
## Trazabilidad
- R1 → `test_xxx`
- R2 → `test_yyy`
- R3 → `test_zzz`
```

Ver `proceso/specs.md` (plugin `harness`) para el proceso SDD completo y la notación EARS.

## Anti-patrones (no hacer)

- ❌ "He añadido la feature, debería funcionar." → falta test ejecutable.
- ❌ Test que solo verifica que la función no lanza excepción. → tiene que
  comprobar el resultado concreto.
- ❌ Mocks excesivos del entorno cuando un recurso real (tempdir, sqlite
  in-memory) es viable.
- ❌ Marcar la feature como `done` sin pasar `./init.sh`.
- ❌ Añadir tests que solo se llaman a sí mismos (espejos del código).

## Verificación final antes de cerrar

```bash
./init.sh           # debe terminar con [OK] Entorno listo
```

En Windows se ejecuta con **Git Bash** o **WSL** (`init.sh` es un script bash).

`./init.sh` es un envoltorio: la verificación está en el plugin `harness`
(`bin/harness-init`). Qué comprueba hoy en este proyecto (detecta stack `node` +
`tsconfig.json`):

1. Detecta el stack y el runtime (Node) y el gestor de paquetes (`pnpm`, por
   la presencia de `pnpm-lock.yaml`).
2. Verifica que existen los archivos base del arnés (`feature_list.json`,
   `progress/current.md`, `docs/*.md`) y los del plugin (`proceso/`).
3. Valida `feature_list.json` (estados válidos, máx. 1 `in_progress`, specs
   presentes para features `sdd`).
4. Ejecuta **`npx tsc --noEmit`** (type check estricto).
5. Ejecuta **`pnpm run lint`** y **`pnpm run format:check`**.
6. Ejecuta **`pnpm test`** (Vitest): la suite completa debe pasar al 100%. Antes
   de la suite se preparan solas las bases desechables, y al terminar se comprueba
   que la base del humano quedó **exactamente** igual (ADR-027). No hay ningún paso
   manual añadido.

Si `./init.sh` está rojo, **no** marques nada como `done`. Anota el bloqueo
en `progress/current.md` con estado `blocked` en `feature_list.json`.

## Criterios mínimos por feature

> Plantilla mental al cerrar una feature:

- [ ] La feature cumple TODOS los criterios de su `acceptance` en `feature_list.json`.
- [ ] Hay tests que cubren los criterios de aceptación (no solo el "happy path").
- [ ] `./init.sh` termina verde.
- [ ] El reviewer ha emitido veredicto `APPROVED`.
- [ ] `progress/current.md` describe lo que se hizo.

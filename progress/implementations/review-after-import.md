# review-after-import — implementación

## Lote A — implementación

**Estado: BLOQUEADO por un archivo fuera del lote.** T1–T8 están hechas y sus tests pasan; `./init.sh` sale con exit 1 por **un** test existente que hay que actualizar y que no está en la cabecera `Archivos:` del Lote A (ver «Bloqueo» abajo). No se ha escrito nada en la base `gastos`: todo corrió en las bases desechables de la suite.

### Bloqueo

`src/modules/import/import.service.test.ts:711`, test `reports nothing and touches nothing when there is no pending file`, compara el informe **entero** de `importPending` con `toEqual({...})`. El informe ahora lleva siempre `needsAttention` (R11, campo obligatorio de `ImportRunResult` según design §3), así que ese `toEqual` falla:

```
FAIL  src/modules/import/import.service.test.ts > importPending > reports nothing and touches nothing when there is no pending file
AssertionError: expected { importedCount: +0, …(13) } to deeply equal { importedCount: +0, …(12) }
+   "needsAttention": {
+     "ambiguousTransfers": [],
...
```

El arreglo es añadir al objeto esperado, después de `closing: null`:

```ts
needsAttention: {
  ownershipDoubtful: [], uncertainPurchases: [], doubtfulDeposits: [],
  balanceMismatches: [], unparsedRows: [], ambiguousTransfers: [], gaps: [],
  newCount: 0, pendingTotal: 0,
},
```

No lo he tocado: `import.service.test.ts` no está en la lista `Archivos:` del Lote A de `tasks.md`. Falta en el spec, no es un fallo del código. Hace falta que el leader me autorice ese archivo (o lo añada al lote) para dejar `./init.sh` en verde.

### Archivos modificados / creados

Creados:
- `src/modules/needs-attention/needs-attention.types.ts` — tipos de design §2 y `NeedsAttentionDeps`.
- `src/modules/needs-attention/needs-attention.service.ts` — `needsAttentionDb`, `readNeedsAttention`, `diffNeedsAttention`, `countNeedsAttention`, `emptyNeedsAttentionLists`, `importNeedsAttention`, `failedImportNeedsAttention`.
- `src/modules/needs-attention/needs-attention.schema.ts` — querystring sin propiedades (`additionalProperties: false`) y schema de respuesta.
- `src/modules/needs-attention/needs-attention.routes.ts` — `GET /`.
- `src/modules/needs-attention/needs-attention.test.ts` — 10 tests de la consulta (T7).
- `src/modules/needs-attention/needs-attention.import.test.ts` — 6 tests del informe (T8).

Modificados:
- `src/modules/movements/movements.service.ts` — `toListedMovement(row, deposits, ownership, purchases)` exportada; `listMovements` la usa. `movementListOrder` pasa a `export`.
- `src/modules/import/import.warnings.service.ts` — `listPendingWarningsOnly(prisma)`. `listPendingImportWarnings` sin cambios.
- `src/modules/import/import.service.ts` — `ImportPendingDeps` gana `depositMaturityMatchers?` e `investmentPurchaseMatchers?`; `importPending` lee antes del bucle y después de `closeImportedMovements` y añade `needsAttention`.
- `src/modules/import/import.types.ts` — `ImportRunResult.needsAttention: ImportNeedsAttention`.
- `src/modules/import/import.routes.ts` — `ImportRoutesOptions` gana las dos matrices y las pasa a `importPending`.
- `src/app.ts` — registra `needsAttentionRoutes` con prefijo `/api/needs-attention` y las dos matrices; pasa también las dos a `importRoutes`.
- `specs/72-review-after-import/tasks.md` — T1–T8 marcadas `[x]`.
- `progress/current.md` — nota del Lote A.

### Decisiones tomadas

1. **`movementListOrder` exportado** desde `movements.service.ts` en vez de copiar las tres claves de orden: el orden de las tres listas de movimientos es «el de `GET /api/movements`» (design §2) y así no puede divergir.
2. **Schema de respuesta con elementos abiertos.** El de la ruta nombra las ocho claves y `total: integer`, y la forma de `gaps`; los elementos de las otras seis listas van como `{ type: 'object', additionalProperties: true }`. Motivo: un schema de respuesta serializa por omisión, y `GET /api/movements`, `GET /api/import/warnings` y `GET /api/transfers/ambiguous` no tienen schema de respuesta; si copiara aquí su forma, un campo que se les añada después dejaría de salir en esta ruta y rompería R2–R4 en silencio. El test de R2 compara cada elemento con `toEqual` contra la fila de `GET /api/movements`, así que esto está comprobado.
3. **Un solo `today` por importación**, calculado antes del bucle con `deps.now` y usado en las dos lecturas, para que una importación que cruza la medianoche compare lo mismo con lo mismo.
4. **El saneado del error** reutiliza `describeClosingError` de `import.service.ts` (mismo patrón que design §5 pide); su comentario dice ahora que también sanea el fallo del bloque.
5. **Si la lectura de antes falla, la de después no se hace**: el bloque ya va a salir con error y la importación sigue igual (R14).
6. **Cómo se provoca el fallo en el test de R14:** una matriz de depósitos inventada cuyo `classifyDepositMovement` lanza. El importador no usa esa matriz para guardar nada, solo el bloque, así que el test demuestra que los archivos se guardan y se mueven igual. Se prueba el fallo al terminar (sin movimientos de ese banco antes) y el fallo al empezar (con uno ya guardado).

### Trazabilidad

- R1 → `answers 200 with the seven lists and a total that counts every element`
- R2 → `lists doubtful own-account movements, uncertain purchases and doubtful deposit movements with the shape of GET /api/movements`
- R3 → `lists only the pending balance mismatches and unparsed rows`
- R4 → `lists the same groups as GET /api/transfers/ambiguous`
- R5 → `lists every gap of GET /api/last-imports naming its account or product`
- R6 → `answers total 0 and seven empty lists when nothing is pending`
- R7 → `an item resolved with ownershipDecision, a reviewed warning or a manual transfer link no longer appears`
- R8 → `an unresolved item still appears days later and after another import`
- R9 → `asking for needs-attention writes nothing in the database`
- R10 → `asking for needs-attention changes none of the three sums`
- R11 → `an import that brings a doubtful own-account movement reports it in needsAttention with newCount 1`, `an import that brings an uncertain MyInvestor purchase and a maturity without principal reports both as new`, `an item already pending before the import is not reported as new`
- R12 → `an import that brings a doubtful own-account movement reports it in needsAttention with newCount 1`, `an import that brings nothing doubtful reports newCount 0 and empty lists even with older items pending`
- R13 → `pendingTotal counts the new items plus the ones already pending`
- R14 → `if computing needsAttention fails the import stands and the block carries the error`
- R15 → Lote B.

Comprobación de que los tests de R11 detectan un fallo: cambié a mano `onlyNew` para que no descartara nada de `before` y lancé `pnpm exec vitest run src/modules/needs-attention/`: fallaron 4 (`an item already pending…`, `an import that brings nothing doubtful…`, `pendingTotal counts…`, `asking for needs-attention changes none of the three sums`). Restaurado el archivo desde copia; los 16 vuelven a pasar.

### Documentos actualizados

Ninguno: los `docs/` son del Lote B. `git grep -n "closingError" -- ':!progress' ':!specs'` muestra que el informe de `POST /api/import` se describe en `docs/api-contract.md` (líneas 3719–3721); el campo `needsAttention` va ahí en T9 (Lote B). No hay otra línea fuera de `src/` que nombre `ImportPendingDeps` ni `ImportRoutesOptions` (`git grep -n "ImportPendingDeps\|ImportRoutesOptions" -- ':!progress' ':!specs' ':!src'` sin resultados).

### Prueba real

No aplica: la feature no lee datos nuevos de fuera; reúne lecturas que ya existen. Los archivos de banco de los tests de importación son sintéticos (fixtures en código, `.csv`; ningún `.xls` ni `.pdf`).

### Datos de prueba

Todo inventado (lecciones 3 y 5). En la primera pasada, `src/no-real-data.test.ts` señaló un importe de `needs-attention.test.ts` que coincidía con uno de la base del humano; lo cambié por otro inventado y el test pasa (`pnpm exec vitest run src/no-real-data.test.ts …`: 18 archivos, 274 tests en verde).

### Último ./init.sh

Exit **1**. Tipos, lint y formato OK; suite: `Test Files 1 failed | 103 passed (104)`, `Tests 1 failed | 1596 passed (1597)`. El único fallo es el del bloqueo de arriba (`import.service.test.ts` › `reports nothing and touches nothing when there is no pending file`).

```
[OK]    Type check OK (tsc sin errores)
[OK]    OK: pnpm run lint
[OK]    OK: pnpm run format:check
 ❯ src/modules/import/import.service.test.ts (102 tests | 1 failed)
     × reports nothing and touches nothing when there is no pending file
 Test Files  1 failed | 103 passed (104)
      Tests  1 failed | 1596 passed (1597)
[FAIL]  Hay tests rotos
```

### Último ./init.sh --checks

Lanzados uno a uno (el comando de cada check tal cual, leído de `feature_list.json`):

```
[1]  exit=0 :: Tests  1 passed | 5 skipped (6)   doubtful own-account … newCount 1
[2]  exit=0 :: Tests  1 passed | 5 skipped (6)   uncertain MyInvestor purchase and a maturity …
[3]  exit=0 :: Tests  1 passed | 9 skipped (10)  an item resolved with ownershipDecision …
[4]  exit=0 :: Tests  1 passed | 9 skipped (10)  an unresolved item still appears days later …
[5]  exit=0 :: Tests  1 passed | 5 skipped (6)   an import that brings nothing doubtful …
[6]  exit=0 :: Tests  1 passed | 9 skipped (10)  changes none of the three sums
[7]  exit=0 :: Tests  1 passed | 9 skipped (10)  writes nothing in the database
[8]  exit=0 :: Tests  1 passed | 9 skipped (10)  lists doubtful own-account movements … shape of GET /api/movements
[9]  exit=0 :: Tests  1 passed | 5 skipped (6)   an item already pending before the import …
[10] exit=0 :: Tests  1 passed | 5 skipped (6)   pendingTotal counts …
[11] exit=0 :: Tests  1 passed | 5 skipped (6)   if computing needsAttention fails …
[12] exit=1 :: needs-attention.docs.test.ts no existe todavía (Lote B, T12): es lo esperado
[13] pnpm test: rojo por el bloqueo de arriba (1 failed | 1596 passed)
```

### Sugerencias fuera de scope (NO aplicadas)

- Que el test `reports nothing and touches nothing when there is no pending file` deje de comparar el informe entero y compare los campos que le tocan (`toMatchObject`): cada campo nuevo del informe lo rompe, como ha pasado aquí.

## Lote A — tras desbloqueo

El leader autorizó `src/modules/import/import.service.test.ts` y lo añadió a la cabecera `Archivos:` del Lote A el 2026-12-02. Único cambio en ese archivo: en el test `reports nothing and touches nothing when there is no pending file`, añadir al objeto esperado el bloque `needsAttention` vacío (las siete listas vacías, `newCount: 0`, `pendingTotal: 0`) después de `closing: null`. `git diff --stat`: `1 file changed, 12 insertions(+)`; no se ha tocado nada más del archivo.

Con esto el bloqueo queda resuelto y el Lote A está terminado.

### ./init.sh completo

Exit **0**.

```
[OK]    feature_list.json válido (72 features)
[OK]    Specs presentes para features sdd con estado no-pending
[OK]    Type check OK (tsc sin errores)
[OK]    OK: pnpm run lint
[OK]    OK: pnpm run format:check
 Test Files  104 passed (104)
      Tests  1597 passed (1597)
[OK]    Todos los tests pasan
[OK]    Entorno listo. Puedes empezar a trabajar.
```

### Checks 1 a 11

Cada comando se lanzó tal cual está en `feature_list.json`:

```
[1]  exit=0 :: Tests  1 passed | 5 skipped (6)
[2]  exit=0 :: Tests  1 passed | 5 skipped (6)
[3]  exit=0 :: Tests  1 passed | 9 skipped (10)
[4]  exit=0 :: Tests  1 passed | 9 skipped (10)
[5]  exit=0 :: Tests  1 passed | 5 skipped (6)
[6]  exit=0 :: Tests  1 passed | 9 skipped (10)
[7]  exit=0 :: Tests  1 passed | 9 skipped (10)
[8]  exit=0 :: Tests  1 passed | 9 skipped (10)
[9]  exit=0 :: Tests  1 passed | 5 skipped (6)
[10] exit=0 :: Tests  1 passed | 5 skipped (6)
[11] exit=0 :: Tests  1 passed | 5 skipped (6)
```

El check 12 (`needs-attention.docs.test.ts`) es del Lote B y sigue sin existir. El check 13 (`pnpm test`) pasa: es la misma suite que acaba de salir en verde en `./init.sh`.

## Lote B — implementación

Estado: **terminado**. T9–T12 hechas y marcadas `[x]` en `tasks.md`. No se ha escrito nada en la base `gastos`: lo único que se ha ejecutado son `./init.sh`, `./init.sh --checks` y `vitest` sobre el test de documentación (que solo lee `docs/api-contract.md`).

### Archivos modificados / creados

- `docs/api-contract.md` (T9):
  - Sección nueva `### GET /api/needs-attention`, justo después de `GET /api/last-imports`: qué es, que no escribe nada ni cambia ninguna suma, sin parámetros (se descartan, como en F69), tabla de los ocho campos, forma de los movimientos (la de `GET /api/movements`, y un movimiento dudoso por dos motivos sale en dos listas y cuenta 2), tabla de `gaps`, orden de cada lista, cómo se resuelve hoy cada tipo (y cuáles no tienen ruta para resolverse), un ejemplo inventado con `total: 4`, la respuesta vacía, y los errores (500 genérico).
  - En `POST /api/import`: `needsAttention` añadido al ejemplo de respuesta (un grupo de traspasos nuevo, `newCount: 1`, `pendingTotal: 6`), y un punto nuevo tras `closingError` con qué cuenta como nuevo (lectura antes del bucle y después del cierre, sin guardar nada), por qué se comparan dos elementos (tabla de las claves de design §5), lo que eso significa, la tabla `newCount` / `pendingTotal` / `error` y qué pasa si el cálculo falla, con su ejemplo.
  - Cinco frases que decían que `deposit`, `ownership` e `investmentPurchase` «solo viajan en `GET /api/movements`» (en `GET /api/movements`, `PATCH /api/movements`, `PATCH /api/movements/:id`, `POST /api/transfers` y `GET /api/transfers`): ahora dicen que viajan también en `GET /api/needs-attention` desde la feature 72.
- `docs/architecture.md` (T10): ADR-047 con el título de design §7, contexto, decisión (§1, §5), alternativas (§6) y consecuencias (incluida la de los elementos sin forma de resolverse, punto 4 de `decisions.md`).
- `docs/vocabulary.md` (T11): una fila en §Términos aprobados con la ruta, las siete listas, `total`, `needsAttention`, `newCount` y `pendingTotal`, qué abarcan y qué no (lo del punto 6), aprobada el 2026-12-02 según el encargo del leader.
- `src/modules/needs-attention/needs-attention.docs.test.ts` (T12): test `api-contract: describes GET /api/needs-attention and the needsAttention block of the import report`.
- `specs/72-review-after-import/tasks.md`: T9–T12 marcadas.

### Decisiones tomadas

1. **Dónde va la sección:** después de `GET /api/last-imports`, la última de las consultas de lectura, antes de §Ingesta. No en §Importación: es una ruta propia.
2. **La forma de cada elemento se remite a las rutas de origen** (`GET /api/movements`, `GET /api/import/warnings`, `GET /api/transfers/ambiguous`) en vez de copiar sus tablas de campos: el código hace lo mismo (schema de respuesta abierto, decisión 2 del Lote A) y así una ampliación de esas rutas no deja esta sección mintiendo.
3. **Cómo se resuelven los tres tipos sin ruta** (`uncertainPurchases`, `doubtfulDeposits`, `gaps`): se dice «no hay ruta para resolverlo» y mientras qué sigue saliendo, sin prometer otra vía.
4. **ADR-046 no se reescribe**: su punto 6 («solo viaja ahí») se corrige en las consecuencias de ADR-047, para no tocar el registro de otra feature.
5. **Qué comprueba el test de T12:** que la sección existe y nombra los ocho campos y los seis de `gaps`; las frases de que no escribe, no suma y no detecta nada nuevo; qué lectura alimenta cada lista; el orden y los cuatro enlaces a las rutas que resuelven; que el ejemplo es JSON válido con las claves en el orden de la ruta y `total` igual a la suma de las listas; en `POST /api/import`, que el punto `needsAttention` enlaza a la ruta, dice qué es nuevo, tiene las tres filas, dice el caso de fallo y su ejemplo es coherente (`newCount: 0`, `pendingTotal: null`, listas vacías, `error` con `code` y `message`); y que el ejemplo del informe lleva el bloque con `newCount` igual a la suma de sus listas y `pendingTotal` ≥ `newCount`.

   Que el test detecta fallos: con una copia del contrato cambié `"total": 4` por `5` → `AssertionError: expected 5 to be 4` (`Tests 1 failed (1)`); renombré el punto a `` `needsAttentionX` `` → `the import route does not describe needsAttention` (`Tests 1 failed (1)`). Restaurado desde la copia: `Tests 1 passed (1)`.

### Trazabilidad

- R15 → `api-contract: describes GET /api/needs-attention and the needsAttention block of the import report`
- R11 (ADR-047, T10) → sin test propio: es documentación; el comportamiento lo cubren los tests de R11 del Lote A.

### Documentos actualizados

- `git grep -n "solo viajan\|\*\*solo\*\* viajan" -- ':!progress' ':!specs'` → las cinco líneas de `docs/api-contract.md` citadas arriba (1266, 1755, 1893, 1937, 2022 antes del cambio); corregidas. Ningún test de `src/` contiene esas frases (`grep -rn "viajan" src --include=*.ts` sin resultados).
- `git grep -n "needsAttention\|needs-attention\|ImportRunResult" -- ':!progress' ':!specs' ':!src'` → fuera de `docs/api-contract.md` solo aparece en `feature_list.json` (el `acceptance` y los `checks` de la F72, que no se tocan) y en una fila cerrada de `docs/roadmap.md` (cabo 17, histórico, sigue siendo verdad).
- `docs/data-model.md`: no cambia (sin tabla ni columna, design §3).

### Prueba real

No aplica: el Lote B es documentación y un test que lee `docs/api-contract.md`. Los ejemplos del contrato son inventados (lección 5): ids, importes, IBAN sintéticos (`ES0000…`), conceptos con «INVENTADO/INVENTADA», y el `name` de producto `Fondo X` ya usado en el ejemplo de `GET /api/last-imports`. `src/no-real-data.test.ts`, que también lee `docs/`, pasa dentro de la suite.

### Último ./init.sh

Exit **0**.

```
[OK]    feature_list.json válido (72 features)
[OK]    Specs presentes para features sdd con estado no-pending
[OK]    Type check OK (tsc sin errores)
[OK]    OK: pnpm run lint
[OK]    OK: pnpm run format:check
 Test Files  105 passed (105)
      Tests  1598 passed (1598)
[OK]    Todos los tests pasan
[OK]    Entorno listo. Puedes empezar a trabajar.
```

### Último ./init.sh --checks

Exit **0**, `Checks: 13 de 13 en verde.` (`feature_list.json` tiene 13 checks para la F72: los 12 de tests y `pnpm test`).

```
[1]  exit 0  Tests  1 passed | 5 skipped (6)
[2]  exit 0  Tests  1 passed | 5 skipped (6)
[3]  exit 0  Tests  1 passed | 9 skipped (10)
[4]  exit 0  Tests  1 passed | 9 skipped (10)
[5]  exit 0  Tests  1 passed | 5 skipped (6)
[6]  exit 0  Tests  1 passed | 9 skipped (10)
[7]  exit 0  Tests  1 passed | 9 skipped (10)
[8]  exit 0  Tests  1 passed | 9 skipped (10)
[9]  exit 0  Tests  1 passed | 5 skipped (6)
[10] exit 0  Tests  1 passed | 5 skipped (6)
[11] exit 0  Tests  1 passed | 5 skipped (6)
[12] exit 0  Tests  1 passed (1)        needs-attention.docs.test.ts
[13] exit 0  pnpm test
[OK]    Checks: 13 de 13 en verde.
```

### Sugerencias fuera de scope (NO aplicadas)

- El árbol de `docs/architecture.md` §Estructura de carpetas no lista los módulos de las últimas features (`last-imports`, `needs-attention`, entre otros). No lo he tocado: no lo pide el spec y ya faltaban los anteriores.

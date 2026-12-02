# Tasks — F72 `review-after-import`

> Los nombres de test entre comillas son **exactos**: los `checks` de
> `feature_list.json` los filtran por nombre con `-t`. No se renombran.
> Fixtures inventados (lección 3 y 5 de `docs/lessons.md`): ni cifras ni
> conceptos de la base del humano.

## Lote A — consulta, informe de la importación y sus tests
Archivos: `src/modules/needs-attention/needs-attention.types.ts`, `src/modules/needs-attention/needs-attention.service.ts`, `src/modules/needs-attention/needs-attention.schema.ts`, `src/modules/needs-attention/needs-attention.routes.ts`, `src/modules/needs-attention/needs-attention.test.ts`, `src/modules/needs-attention/needs-attention.import.test.ts`, `src/modules/movements/movements.service.ts`, `src/modules/import/import.warnings.service.ts`, `src/modules/import/import.service.ts`, `src/modules/import/import.types.ts`, `src/modules/import/import.routes.ts`, `src/app.ts`, `src/modules/import/import.service.test.ts` (añadido por el leader el 2026-12-02: su test de la línea 711 compara el informe entero con `toEqual` y el informe lleva `needsAttention` siempre, R12)
Depende de: —

- [x] T1 — Extraer `toListedMovement` de `listMovements` en `movements.service.ts` y exportarlo; `listMovements` lo usa y su salida no cambia (los tests de movimientos siguen verdes sin tocarlos). Cubre: R2.
- [x] T2 — `listPendingWarningsOnly` en `import.warnings.service.ts` (design §3). `listPendingImportWarnings` no cambia. Cubre: R3.
- [x] T3 — `needs-attention.types.ts` y `readNeedsAttention` en `needs-attention.service.ts` (design §2, §4), solo lecturas. Cubre: R1, R2, R3, R4, R5, R6, R9.
- [x] T4 — `needs-attention.schema.ts`, `needs-attention.routes.ts` y registro en `src/app.ts` con prefijo `/api/needs-attention` y las dos matrices de reglas de banco. Cubre: R1.
- [x] T5 — `diffNeedsAttention` (pura, claves de design §5). Cubre: R11.
- [x] T6 — `importPending`: leer antes del bucle y después del cierre, bloque `needsAttention` con `newCount`, `pendingTotal` y, si falla, `error` (design §5). `ImportPendingDeps`, `ImportRoutesOptions`, `ImportRunResult` y `src/app.ts` pasan las dos matrices. Cubre: R11, R12, R13, R14.
- [x] T7 — Tests de la consulta en `needs-attention.test.ts`:
  - `"answers 200 with the seven lists and a total that counts every element"` — Cubre: R1.
  - `"lists doubtful own-account movements, uncertain purchases and doubtful deposit movements with the shape of GET /api/movements"` — Cubre: R2.
  - `"lists only the pending balance mismatches and unparsed rows"` — Cubre: R3.
  - `"lists the same groups as GET /api/transfers/ambiguous"` — Cubre: R4.
  - `"lists every gap of GET /api/last-imports naming its account or product"` — Cubre: R5.
  - `"answers total 0 and seven empty lists when nothing is pending"` — Cubre: R6.
  - `"an item resolved with ownershipDecision, a reviewed warning or a manual transfer link no longer appears"` — Cubre: R7.
  - `"an unresolved item still appears days later and after another import"` — Cubre: R8.
  - `"asking for needs-attention writes nothing in the database"` — Cubre: R9.
  - `"asking for needs-attention changes none of the three sums"` — los `totals` de `GET /api/movements`, `period.totals` de `GET /api/overview` y `GET /api/expenses-by-category` con datos que tienen un elemento de cada tipo, iguales antes y después de pedir la consulta y de una importación. Cubre: R10.
- [x] T8 — Tests del informe en `needs-attention.import.test.ts` (importación con el doble de Drive de `src/lib/drive.fixture.ts`):
  - `"an import that brings a doubtful own-account movement reports it in needsAttention with newCount 1"` — Cubre: R11, R12.
  - `"an import that brings an uncertain MyInvestor purchase and a maturity without principal reports both as new"` — Cubre: R11.
  - `"an item already pending before the import is not reported as new"` — Cubre: R11.
  - `"an import that brings nothing doubtful reports newCount 0 and empty lists even with older items pending"` — Cubre: R12.
  - `"pendingTotal counts the new items plus the ones already pending"` — Cubre: R13.
  - `"if computing needsAttention fails the import stands and the block carries the error"` — Cubre: R14.

## Lote B — documentación
Archivos: `docs/api-contract.md`, `docs/architecture.md`, `docs/vocabulary.md`, `src/modules/needs-attention/needs-attention.docs.test.ts`
Depende de: Lote A

- [x] T9 — `docs/api-contract.md`: sección `GET /api/needs-attention` (forma, orden, qué sale en cada lista, cómo se resuelve cada tipo hoy, que no escribe nada) y campo `needsAttention` en el informe de `POST /api/import` (qué cuenta como nuevo, `pendingTotal`, `error`). Ejemplos con datos inventados. Cubre: R15.
- [x] T10 — ADR-047 en `docs/architecture.md` (design §7). Cubre: R11.
- [x] T11 — `docs/vocabulary.md`: la fila de la ruta y los campos, **solo** si el humano aprobó el punto 6 de `decisions.md` (el leader lo dice en el encargo); si no, se deja sin tocar y se dice en el informe. Cubre: R15.
- [x] T12 — Test en `needs-attention.docs.test.ts`: `"api-contract: describes GET /api/needs-attention and the needsAttention block of the import report"`. Cubre: R15.

# Tasks — F73 `needs-attention-checked`

> Los nombres de test entre comillas son **exactos**: los `checks` de
> `feature_list.json` los filtran por nombre con `-t`. No se renombran.
> Fixtures inventados (lecciones 3 y 5 de `docs/lessons.md`): ni cifras ni
> conceptos de la base del humano.

## Lote A — tabla, marcas y consulta
Archivos: `prisma/schema.prisma`, `prisma/migrations/20261206120000_needs_attention_check/migration.sql`, `docs/data-model.md`, `src/lib/test-real-data.ts`, `src/modules/needs-attention/needs-attention.types.ts`, `src/modules/needs-attention/needs-attention.checks.service.ts`, `src/modules/needs-attention/needs-attention.service.ts`, `src/modules/needs-attention/needs-attention.schema.ts`, `src/modules/needs-attention/needs-attention.routes.ts`, `src/modules/needs-attention/needs-attention.checks.test.ts`, `src/modules/needs-attention/needs-attention.test.ts`
Depende de: —

- [x] T1 — Modelo `NeedsAttentionCheck`, enum `NeedsAttentionCheckList` y relaciones inversas en `prisma/schema.prisma`; migración `20261206120000_needs_attention_check` (design §2). Cubre: R1, R9.
- [x] T2 — `docs/data-model.md` (lección 2): bloque Prisma, diagrama ER, subsección «Lo que el humano da por mirado (F73)» con las tres claves naturales; comprobado contra `prisma/schema.prisma`. Cubre: R1.
- [x] T3 — `NeedsAttentionCheck.note` en `comparedColumns` de `src/lib/test-real-data.ts`. Cubre: R10.
- [x] T4 — Tipos de design §3 y `needs-attention.checks.service.ts` (design §5): crear, borrar, leer y borrar las que no casan. Cubre: R1, R5, R6, R7, R8, R9, R10, R12.
- [x] T5 — `readNeedsAttention` reparte las tres listas marcables en pendientes y `checked` (design §5); sigue sin escribir. Cubre: R2, R3, R4.
- [x] T6 — Schemas y rutas `POST /checks` y `DELETE /checks/:id`; `checked` en la respuesta del `GET`. Cubre: R1, R5, R7, R10.
- [x] T7 — Tests en `needs-attention.checks.test.ts`:
  - `"checking an uncertain purchase takes it out of the lists and lowers total by one"` — responde 201 con la marca, la compra sale de `uncertainPurchases`, entra en `checked.uncertainPurchases` y `total` baja en 1. Cubre: R1, R2, R4.
  - `"checking a doubtful deposit movement takes it out of the lists and lowers total by one"` — Cubre: R1, R2.
  - `"checking a month without data of a product takes it out of gaps and lowers total by one"` — Cubre: R1, R2, R4.
  - `"a check of a gap does not cover a gap of the same product with other ends"` — Cubre: R3.
  - `"removing the check puts the element back as pending"` — Cubre: R5.
  - `"answers 404 NOT_FOUND when removing a check that does not exist"` — Cubre: R6.
  - `"answers 400 VALIDATION_ERROR for a list that has its own way to be resolved"` — `ownershipDoubtful`, `balanceMismatches`, `unparsedRows`, `ambiguousTransfers`, una lista inventada, un cuerpo de `gaps` con `movementId` y uno con `accountId` y `productId` a la vez. Cubre: R7.
  - `"answers 404 NOT_FOUND when the element is not pending now"` — un movimiento que no es compra sin certeza y un tramo con extremos que no existen. Cubre: R8.
  - `"answers 409 CONFLICT when the element is already checked and keeps the first check"` — Cubre: R9.
  - `"keeps an optional note and rejects one longer than 500 characters"` — Cubre: R10.
  - `"a check whose element stops being detected shows up nowhere and counts in no total"` — se marca una compra sin certeza y luego se enlaza como traspaso con `POST /api/transfers`. Cubre: R4.
  - `"checking and unchecking changes none of the three sums"` — los `totals` de `GET /api/movements`, `period.totals` de `GET /api/overview` y `GET /api/expenses-by-category`, iguales antes de marcar, con la marca y después de quitarla. Cubre: R13.
- [x] T8 — Si algún test de `needs-attention.test.ts` compara la respuesta entera y falla por `checked`, añadir `checked` vacío a lo esperado sin cambiar lo que comprueba. Cubre: R4.

## Lote B — importación y documentación
Archivos: `src/modules/import/import.service.ts`, `src/modules/needs-attention/needs-attention.import.test.ts`, `src/modules/needs-attention/needs-attention.docs.test.ts`, `docs/api-contract.md`, `docs/architecture.md`, `docs/vocabulary.md`
Depende de: Lote A

- [x] T9 — `reportNeedsAttention` llama a `deleteStaleNeedsAttentionChecks` tras una segunda lectura correcta; un fallo del borrado no cambia el bloque (design §5). Cubre: R11, R12.
- [x] T10 — Tests en `needs-attention.import.test.ts` (doble de Drive de `src/lib/drive.fixture.ts`):
  - `"a checked element stays out after another import and is not reported as new"` — se marca una compra sin certeza, se importa otro extracto: no sale en las listas del bloque, no cuenta en `newCount` ni en `pendingTotal`, y la marca sigue guardada. Cubre: R11.
  - `"a check whose element is no longer detected after an import is deleted"` — se marca un mes sin dato de un producto y se importa el archivo de producto con la foto de ese mes: la fila de la marca ya no existe. Cubre: R12.
- [x] T11 — `docs/api-contract.md` (design §4): bloque `checked`, `POST /api/needs-attention/checks` y `DELETE /api/needs-attention/checks/:id` (cuerpo, respuesta, errores), tabla de cómo se resuelve cada tipo, nota final del `GET` corregida, y en `POST /api/import` que `needsAttention` deja fuera lo marcado. Ejemplos inventados. Cubre: R14.
- [x] T12 — ADR-048 en `docs/architecture.md` (design §7); en ADR-047, una línea en la consecuencia de «se queda en la ruta para siempre» que remita a ADR-048. Cubre: R12.
- [x] T13 — `docs/vocabulary.md`: la fila de los nombres, **solo** si el humano aprobó el punto 6 de `decisions.md` (el leader lo dice en el encargo); si no, se deja sin tocar y se dice en el informe. Cubre: R14.
- [x] T14 — Test en `needs-attention.docs.test.ts`: `"api-contract: describes the two routes of the check and the checked block"`. Cubre: R14.

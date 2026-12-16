# Tasks — F74 `categorize-similar`

> Los nombres de test entre comillas son **exactos**: los `checks` de
> `feature_list.json` los filtran por nombre con `-t`. No se renombran.
> Fixtures inventados (lecciones 3 y 5 de `docs/lessons.md`): ni cifras ni
> conceptos de la base del humano.
>
> Un solo lote: son 7 tasks sobre el mismo módulo; partirlo costaría más
> coordinación de la que ahorra.

## Lote A — consulta, pruebas y documentación
Archivos: `src/modules/movements/movements.types.ts`, `src/modules/movements/movements.schema.ts`, `src/modules/movements/movements.similar.ts`, `src/modules/movements/movements.routes.ts`, `src/modules/movements/movements.similar.test.ts`, `src/modules/movements/movements.similar.docs.test.ts`, `docs/api-contract.md`, `docs/architecture.md`, `docs/vocabulary.md`
Depende de: —

- [x] T1 — Tipos `SimilarMovement` y `SimilarMovements` (design §2) y `similarMovementsSchema` (params como `PATCH /:id`). Cubre: R1, R4, R8.
- [x] T2 — `readSimilarMovements` en `movements.similar.ts` (design §3), reutilizando `proposedMatchText`, `normalizeForMatch` y `movementListOrder` sin modificarlos. Cubre: R1, R2, R3, R5, R6, R7, R9.
- [x] T3 — Ruta `GET /:id/similar` en `movements.routes.ts`. Cubre: R1, R7, R8.
- [x] T4 — Tests en `movements.similar.test.ts` (cuentas, categorías y descripciones inventadas; limpieza en `afterEach` como `movements.bulk.test.ts`):
  - `"lists the other movements of the same type that contain the text of the movement"` — mismo texto con números de tienda distintos en dos cuentas; entran uno `manual`, uno `rule`, uno `closing`, uno sin categoría, uno confirmado y uno con `excludedFromTotals: true`; no entran uno de `income` con el mismo texto, uno que solo comparte una palabra, ni el propio. Cubre: R1, R2.
  - `"each listed movement says its category and where it came from"` — comprueba los ocho campos de R4 y que `amount` va con dos decimales. Cubre: R4.
  - `"lists every match in the order of GET /api/movements"` — más de 200 coincidencias inventadas: vienen todas, en el orden de `movementListOrder`. Cubre: R5.
  - `"answers an empty list when no other movement contains the text"` — Cubre: R3.
  - `"answers no text and an empty list for a neutral movement or one without text"` — un `neutral`, uno cuya descripción solo tiene palabras con números y uno cuyo texto queda en menos de 5 caracteres. Cubre: R6.
  - `"answers 404 NOT_FOUND for a movement that does not exist"` — Cubre: R7.
  - `"answers 400 VALIDATION_ERROR for an id that is not a positive integer"` — `0`, `-1`, `abc`. Cubre: R8.
  - `"asking writes nothing"` — `updatedAt`, `categoryId` y `categorySource` de todos los movimientos del fixture y el número de reglas, iguales antes y después de la consulta. Cubre: R9.
  - `"gives the same text and movements as the rule suggestion it belongs to"` — tres movimientos `closing` con el mismo comercio inventado: `matchText` igual al de su propuesta en `GET /api/category-rules/suggestions` y los otros dos en `movements`. Cubre: R10.
- [x] T5 — Tests del flujo en `movements.similar.test.ts`:
  - `"categorizing the chosen ones leaves them manual and the others untouched"` — consulta, `PATCH /api/movements` con el movimiento pedido y dos de los cuatro de la lista: esos tres quedan con la categoría y `manual`; los otros dos, con su categoría, su `categorySource` y su `updatedAt` de antes. Cubre: R11, R12.
  - `"categorizing the chosen ones changes none of the three sums"` — `totals` de `GET /api/movements`, `period.totals` de `GET /api/overview` y `amount` de `GET /api/expenses-by-category` iguales antes y después del `PATCH`, y una línea de categoría distinta. Cubre: R13.
- [x] T6 — `docs/api-contract.md` (design §5), ADR-049 en `docs/architecture.md` (design §6) y `docs/vocabulary.md` **solo** si el humano aprobó el punto 5 de `decisions.md` (el leader lo dice en el encargo; si no, no se toca y se dice en el informe). Cubre: R14.
- [x] T7 — Test en `movements.similar.docs.test.ts`: `"api-contract: describes GET /api/movements/:id/similar and how to use it with PATCH /api/movements"`. Cubre: R14.

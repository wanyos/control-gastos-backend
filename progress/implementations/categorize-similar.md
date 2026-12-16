# categorize-similar — implementación

## Lote A — implementación

No se ha escrito nada en la base `gastos` ni en carpetas de datos del humano: todo
lo ejecutado usa las bases desechables `gastos_test_*` de la suite.

## Archivos modificados / creados

- `src/modules/movements/movements.types.ts` — tipos `SimilarMovement` y `SimilarMovements` (T1).
- `src/modules/movements/movements.schema.ts` — `similarMovementsSchema`, cuyos `params` son los mismos de `updateMovementSchema.params` (T1).
- `src/modules/movements/movements.similar.ts` (nuevo) — `readSimilarMovements` (T2).
- `src/modules/movements/movements.routes.ts` — ruta `GET /:id/similar` y su línea en el comentario de cabecera (T3).
- `src/modules/movements/movements.similar.test.ts` (nuevo) — los 11 tests de T4 y T5, con los nombres exactos de `tasks.md`.
- `src/modules/movements/movements.similar.docs.test.ts` (nuevo) — test de T7.
- `docs/api-contract.md` — sección `### GET /api/movements/:id/similar` justo antes de `### PATCH /api/movements`, y un párrafo «Desde la feature 74» en §`GET /api/movements` (T6).
- `docs/architecture.md` — ADR-049, delante de «Qué NO hacer» (T6).
- `docs/vocabulary.md` — una fila con los nombres del punto 5, aprobados el 2026-12-16 según el encargo del leader (T6).
- `specs/74-categorize-similar/tasks.md` — T1 a T7 marcadas `[x]`.

## Decisiones tomadas

- `toDateOnly` se importa de `category-rules.service.ts` (ya exportado allí). El de `movements.service.ts` no está exportado y ese archivo no es del lote, así que no lo he tocado.
- En `readSimilarMovements` el `neutral` se resuelve antes de llamar a `proposedMatchText` (mismo resultado que el design §3, pasos 2 y 3, en una sola línea).
- Para que las listas se puedan comparar exactas sin depender de lo que dejen otros archivos de test en la base compartida del worker, cada test genera una palabra aleatoria de 8 letras (sin dígitos, para que `proposedMatchText` la conserve) y la mete en sus descripciones.
- Test de R5: 205 coincidencias en diez días, una de cada cinco con `daySequence` nulo y posiciones repetidas dentro del día; se compara con las dos páginas de `GET /api/movements?accountId=…&pageSize=200`, quitando el movimiento pedido.
- Test de R10: tres movimientos `closing`, y se busca la propuesta que contiene al movimiento pedido (no se da por hecho su `matchText`).
- ADR-049: los recuentos del apartado «Medido» de `decisions.md` salen de la base del humano. Siguiendo la lección 5, en el ADR no he copiado ninguna cifra: solo describo las tres clases de fallo.
- La referencia del contexto del ADR es la idea 2 de `docs/ideas-de-mejora.md` del workspace (la he comprobado allí; el design solo decía «la idea 2»).

Comprobación a mano de que los tests cazan un fallo: quité el filtro `type: movement.type` de la consulta y fallaron 2 de 11 («lists the other movements…» y «answers an empty list…»). Después lo restauré y volvieron a pasar los 11.

## Trazabilidad (solo SDD)

- R1 → `lists the other movements of the same type that contain the text of the movement`
- R2 → `lists the other movements of the same type that contain the text of the movement`
- R3 → `answers an empty list when no other movement contains the text`
- R4 → `each listed movement says its category and where it came from`
- R5 → `lists every match in the order of GET /api/movements`
- R6 → `answers no text and an empty list for a neutral movement or one without text`
- R7 → `answers 404 NOT_FOUND for a movement that does not exist`
- R8 → `answers 400 VALIDATION_ERROR for an id that is not a positive integer`
- R9 → `asking writes nothing`
- R10 → `gives the same text and movements as the rule suggestion it belongs to`
- R11 → `categorizing the chosen ones leaves them manual and the others untouched`
- R12 → `categorizing the chosen ones leaves them manual and the others untouched`
- R13 → `categorizing the chosen ones changes none of the three sums`
- R14 → `api-contract: describes GET /api/movements/:id/similar and how to use it with PATCH /api/movements`

## Documentos actualizados

No se cambia ningún nombre, endpoint, columna ni comportamiento que ya existiera: solo se añade una ruta. Comandos lanzados:

- `git grep -n "movements/:id/similar\|similarMovements\|readSimilarMovements" -- . ':!progress' ':!specs'`: solo sale en los archivos de este lote y en `feature_list.json` (el `acceptance` y los `checks`, que no se tocan).
- `git grep -n "confirm-all" -- . ':!progress' ':!specs' ':!src'`: lo lancé para buscar listas de endpoints de movimientos fuera del contrato. No hay ninguna que tenga que nombrar la ruta nueva.

Líneas corregidas: ninguna fuera de las añadidas arriba.

## Prueba real (si la feature lee datos de fuera)

No aplica. La consulta solo lee la base de la aplicación; no lee archivos, APIs externas ni importaciones.

## Último ./init.sh

Exit 0. `Test Files  109 passed (109)`, `Tests  1631 passed (1631)`. Lint y formato OK, tipos OK.

## Último ./init.sh --checks (si la feature tiene checks)

Exit 0. `Feature: F74 categorize-similar` … `Checks: 12 de 12 en verde.`

## Sugerencias fuera de scope (NO aplicadas)

- `toDateOnly` está repetida en tres módulos (`movements.service.ts`, `category-rules.service.ts` y `expenses-by-category.service.ts`). Se podría dejar una sola en `src/lib/`.

## Correcciones tras la revisión 1

Hallazgo 1 de `progress/reviews/categorize-similar.md` (R2, movimiento emparejado
como traspaso). El hallazgo 2 es del leader y no se ha tocado.

### Archivo modificado

- `src/modules/movements/movements.similar.test.ts` (único archivo tocado).
  - `seedMovement` acepta `transferId` (por defecto `null`).
  - En el test «lists the other movements of the same type that contain the text
    of the movement» se añade un traspaso entre las dos cuentas: dos movimientos
    que comparten un `transferId` nuevo (`randomUUID()`, igual que lo escribe
    `transfers.service.ts`). La pata de gasto (`${word} PAPELERIA TDA 0631`,
    38.20) tiene el texto y se espera en `listedIds`; la pata de ingreso es de
    otro `type` y no sale.

### Decisión tomada

- En el esquema no existe un modelo `Transfer`: un traspaso son dos movimientos
  con el mismo valor en `Movement.transferId` (`prisma/schema.prisma`, comentario
  de la línea 26 y campo `transferId String?`). Por eso no hay que crear ni
  borrar ninguna otra fila: el `afterEach` existente borra los movimientos por
  `accountId`, y con ellos las dos patas.
- Valores inventados (palabra aleatoria + «PAPELERIA TDA 0631», importe 38.20).
  Nada contra la base `gastos`: la suite usa la base de tests de `./init.sh`.

### Trazabilidad

- R2 → «lists the other movements of the same type that contain the text of the
  movement» (ahora cubre `excludedFromTotals` y `transferId`).

### Código de `src/`

- No ha hecho falta cambiar nada: el test pasa con el código existente.

### Último ./init.sh

- exit 0 — `Test Files 109 passed (109)`, `Tests 1631 passed (1631)`, tipos OK.

### Último ./init.sh --checks

- exit 0 — `Checks: 12 de 12 en verde.`

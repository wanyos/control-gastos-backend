# Revisión — F72 `review-after-import`

## Review (2026-12-02)

**Veredicto:** CHANGES_REQUESTED

### Cambios requeridos

1. `feature_list.json:3778-3785` (checks 8 y 9 de la F72) — hay dos checks que
   no están en la tabla 🧪 de `specs/72-review-after-import/decisions.md`, que es
   la parte que aprobó el humano:
   - check 8, «(añadido) La consulta reúne los siete tipos con la forma de las
     rutas que ya existen» (test `lists doubtful own-account movements, uncertain
     purchases and doubtful deposit movements with the shape of GET /api/movements`);
   - check 9, «(añadido) Lo que ya estaba pendiente antes de importar no sale como
     nuevo en el informe» (test `an item already pending before the import is not
     reported as new`).

   La fila «(añadido)» de la tabla nombra solo tres: el total pendiente, el fallo
   del cálculo y el contrato (checks 10, 11 y 12). Los dos checks pasan y endurecen
   el cierre, no lo aflojan, pero la regla es que los `checks` coincidan con la
   tabla. No es código del implementer: le toca al leader, de una de estas dos
   formas: añadir esas dos filas a la tabla 🧪 de `decisions.md` y decírselo al
   humano, o quitar los dos checks de `feature_list.json` (los tests se quedan en
   la suite y se siguen ejecutando con `pnpm test`).

### Comprobado sin hallazgos

- **`./init.sh`**: ejecutado completo, **exit 0**. Tipos, lint y formato OK;
  `Test Files 105 passed (105)`, `Tests 1598 passed (1598)`.
- **`./init.sh --checks`**: **exit 0**, `Checks: 13 de 13 en verde.` Cada check
  con filtro `-t` imprime `Tests 1 passed | N skipped` (o `1 passed (1)` en el 12),
  así que en todos se ejecutó un test. El 13 es `pnpm test`.
- **Requirements ↔ tests**: R1–R14 tienen cada uno un test con su nombre en
  `needs-attention.test.ts` o en `needs-attention.import.test.ts`; R15, en
  `needs-attention.docs.test.ts`. Leídos los 17 tests: comparan valores concretos
  (ids, `toEqual` contra la respuesta de `GET /api/movements`,
  `GET /api/import/warnings`, `GET /api/transfers/ambiguous` y
  `GET /api/last-imports`), e incluyen casos que no deben salir (compra cierta,
  vencimiento con apertura, movimiento decidido, avisos `reviewed`). Cada criterio
  de `acceptance` y cada frase de `como_se_que_esta_bien` tienen su test.
- **`tasks.md`**: T1–T12 en `[x]`.
- **Cada lote, sus archivos**: `git diff --stat` y `git status` muestran en `src/`
  solo los 12 archivos del Lote A más el módulo nuevo, y en `docs/` solo
  `api-contract.md`, `architecture.md` y `vocabulary.md` (Lote B).
  `src/modules/import/import.service.test.ts`: `git diff` muestra solo 12 líneas
  añadidas, el bloque `needsAttention` vacío en el objeto esperado del test
  `reports nothing and touches nothing when there is no pending file`.
- **Lo de la actualización de dependencias, sin tocar por la F72**: `git diff` de
  `package.json` y `docs/stack.md` tiene solo cambios de versión; el de
  `docs/roadmap.md`, solo la fila del cabo 34.
- **No escribe nada**: `readNeedsAttention`
  (`src/modules/needs-attention/needs-attention.service.ts:52`) solo hace lecturas
  y `listPendingWarningsOnly` solo `findMany`. Lo comprueba el test de R9, que
  compara una foto de las 11 tablas antes y después.
- **No cambia ninguna suma**: no hay ningún cambio en `computeTotals`,
  `isCountedExpense`, overview ni expenses-by-category (`git diff` de `src/`). Los
  tests de sumas que ya existían no se han tocado y pasan dentro de la suite.
- **No detecta tipos nuevos, y usa las mismas reglas que las otras consultas**: las
  tres listas de movimientos se eligen con `readOwnership`,
  `readDepositMovements` y `readInvestmentPurchases`, las mismas funciones que
  llama `listMovements` (`movements.service.ts:347-349`). Se serializan con
  `toListedMovement`, que se sacó de `listMovements` y ahora usan las dos rutas.
  Además se pasan los mismos registros de banco desde `src/app.ts` y se usan
  `listAmbiguousTransfers` y `getLastImports`, las mismas funciones que sus rutas.
  Ninguna regla está copiada.
- **Si el cálculo falla, la importación se guarda igual**: `readNeedsAttentionSafely`
  y `reportNeedsAttention` (`import.service.ts`) capturan el error de las dos
  lecturas, y la lectura de antes va fuera de las transacciones de archivo. El test
  de R14 provoca el fallo al terminar y al empezar, y comprueba que el archivo se
  guarda, se mueve a `procesados/` y que `transfers` y `closingError` no cambian.
- **Documentos**: `docs/api-contract.md` (sección `GET /api/needs-attention` y
  punto `needsAttention` de `POST /api/import`), ADR-047 y la fila de
  `docs/vocabulary.md` describen lo que hace el código: campos, orden (el
  `detectedAt` del contrato sale de `createdAt`, `import.warnings.service.ts:54`),
  claves de comparación y forma del error. Con
  `git grep -n -i "solo viaj"` fuera de `progress/` y `specs/` no queda ninguna
  frase que siga diciendo que `deposit`, `ownership` e `investmentPurchase` solo
  viajan en `GET /api/movements`, salvo el punto 6 del ADR-046
  (`docs/architecture.md:3849`), que el ADR-047 corrige en sus consecuencias sin
  reescribir el registro anterior.
- **Lecciones**: la 2 no aplica, porque `git status` no muestra cambios en
  `prisma/` ni en `docs/data-model.md` y no hay ninguna columna nueva. Para la 3 y
  la 5, los fixtures son `.ts` y `.csv` hechos en código, sin `.xls` ni `.pdf`; los
  ejemplos del contrato son inventados y `src/no-real-data.test.ts` pasa dentro de
  la suite.
- **Convenciones y arquitectura**: el módulo sigue la estructura
  routes → service → prisma de los demás (`needsAttentionDb`). No hay
  `console.*` ni `TODO` en el código nuevo (`grep`).
- **CHECKPOINTS**: C1–C4 y C7 sin hallazgos. C4 bis no aplica: la feature no lee
  datos nuevos de fuera, y el informe lo dice. C6: el cambio solo añade cosas al
  contrato, que está actualizado en la misma feature. C5 y C8 corresponden al
  cierre.

## Review 2 (2026-12-02)

**Veredicto:** APPROVED
Comprobado: acceptance/requirements ↔ tests, arquitectura, convenciones,
verificación, CHECKPOINTS C1-C8. Checks: 13 de 13 en verde (`./init.sh --checks`,
exit 0; cada check con `-t` imprime `Tests 1 passed`). `./init.sh`, exit 0
(`Test Files 105 passed`, `Tests 1598 passed`). El hallazgo 1 de la revisión 1
está resuelto: la tabla 🧪 de `decisions.md` (filas 43-44, aprobadas por el
humano el 2026-12-02) cubre ahora los checks 8 y 9; las demás filas siguen
cubriendo los checks 1-7 y 10-13. Desde la revisión 1 solo ha cambiado
`specs/72-review-after-import/decisions.md` (`find -newer` sobre este informe;
`git status` y `git diff --stat` iguales a los de entonces).
Sin hallazgos.
Resumen de cierre: `progress/summaries/review-after-import.md`.

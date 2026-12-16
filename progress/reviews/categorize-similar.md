# Review — F74 `categorize-similar`

## Review (2026-12-16)

**Veredicto:** CHANGES_REQUESTED

### Cambios requeridos

1. `R2` / `src/modules/movements/movements.similar.test.ts:101-171` (test
   «lists the other movements of the same type that contain the text of the
   movement») — R2 enumera dos formas de «no cuenta en las sumas»:
   `excludedFromTotals` **y** `transferId`. El test solo siembra la primera
   (`notCounted`, `excludedFromTotals: true`); ningún movimiento del archivo está
   emparejado como traspaso (`grep -n transfer` sobre el archivo: 0 resultados).
   El contrato (`docs/api-contract.md`, §`GET /api/movements/:id/similar`,
   «Qué entra en `movements`») promete al frontend que los «emparejados como
   traspaso» entran. Añadir al fixture de ese test un movimiento del mismo `type`
   con el texto y con `transferId` puesto (con su `Transfer` inventado y su
   limpieza en `afterEach`), y esperarlo en `listedIds`. Es del `implementer`.
2. `feature_list.json`, F74, `checks[6]` («(añadido) La lista va entera y en el
   orden de Movements») — no tiene fila en la tabla 🧪 de
   `specs/74-categorize-similar/decisions.md:41-51`, que es lo que aprobó el
   humano: la fila «(añadido)» solo nombra «Sin texto, errores 400/404, mismo texto
   que la propuesta, contrato». El orden solo aparece en ⚙️ 2. O se añade a la fila
   «(añadido)» de la tabla 🧪 (y se le dice al humano), o se quita el check. Es del
   `leader` (el implementer no toca `checks` ni la hoja).

### Comprobado sin hallazgos

- **Trazabilidad:** R1, R3–R14 con test concreto y de salida exacta (`toEqual`
  sobre listas, códigos y campos); R2 salvo el punto 1. T1–T7 en `[x]`.
- **Misma función y comparación que reglas y propuestas:**
  `movements.similar.ts` importa `proposedMatchText`
  (`category-rules.suggestions.ts:46`) y `normalizeForMatch`
  (`category-rules.service.ts:38`) y filtra con `.includes(matchText)`; ni copia
  ni `ILIKE`/`descriptionSearch`. `category-rules/` no está en el diff y no
  importa nada de `movements` (sin ciclo).
- **No escribe nada:** solo `findUnique` y `findMany`; el test «asking writes
  nothing» compara `updatedAt`, `categoryId`, `categorySource`, número de reglas
  y de categorías antes y después.
- **Archivos del lote:** el diff del implementer se queda en los 9 `Archivos:`
  del Lote A más `tasks.md`. `docs/roadmap.md`, `progress/current.md`,
  `feature_list.json` y la nota de `decisions.md` son del leader.
- **Lecciones 3 y 5:** sin `.xls`/`.pdf`; descripciones, importes y cuentas
  inventados (palabra aleatoria + «PAPELERIA TDA»); el ADR-049 describe las clases
  de fallo sin copiar cifras de la base; `src/no-real-data.test.ts` pasa dentro de
  `./init.sh`. Los recuentos de `decisions.md` §Medido siguen la práctica de las
  hojas de F72/F73, aprobadas así.
- **Arquitectura y convenciones:** ruta en `movements.routes.ts`, lógica en
  `movements.similar.ts`, tipos y schema en sus archivos (ADR-004); 404 con
  `NotFoundError` y 400 por AJV (ADR-005). ADR-049 añadido.
- **Documentos y vocabulario:** contrato nuevo y remisión desde
  §`GET /api/movements`; `docs/vocabulary.md` con la fila del punto 5 aprobado.
  `git grep` de `/similar` y `categorize-similar` fuera de `progress/`, `specs/` y
  `src/`: solo contrato, ADR, vocabulario y `feature_list.json`.
- **`./init.sh`:** exit 0 — `Test Files 109 passed (109)`,
  `Tests 1631 passed (1631)`, lint, formato y tipos OK.
- **`./init.sh --checks`:** exit 0 — `Checks: 12 de 12 en verde.` Cada check
  muestra `Tests 1 passed | 10 skipped (11)` (el del contrato, `1 passed (1)`):
  todos ejecutan su test.
- **Checks ↔ tabla 🧪:** las filas 1, 2, 4, 5, 6 y la «(añadido)» tienen su check;
  la fila 3 se cubre con «asking writes nothing» como dice la tabla. Solo sobra el
  del punto 2.
- **CHECKPOINTS** C1–C7 (C4 bis no aplica: no lee datos de fuera; C6: contrato
  actualizado por el backend). C8 pendiente del APPROVED.

## Review 2 (2026-12-16)

**Veredicto:** APPROVED
Comprobado: acceptance/requirements ↔ tests, arquitectura, convenciones,
verificación, CHECKPOINTS C1-C8. Checks: 12 de 12 en verde.
Sin hallazgos.
Resumen de cierre: `progress/summaries/categorize-similar.md`.

### Comprobado sin hallazgos

- **Hallazgo 1 resuelto:** `movements.similar.test.ts:147-162` siembra las dos
  partes de un traspaso con el mismo `transferId`; la de gasto (`transferLeg`) se
  espera en `listedIds` (`:177-189`). Lo comprobé cambiando a mano y de forma
  temporal la consulta de `movements.similar.ts:42` para añadir
  `transferId: null` y lanzando
  `npx vitest run src/modules/movements/movements.similar.test.ts`: exit 1,
  `Tests 1 failed | 10 passed (11)`, falla justo ese test (`expected [ … 289 ] to
  deeply equal [ … 289, 290 ]`). Restaurado desde copia y comprobado con `cmp`
  (idéntico).
- **Hallazgo 2 resuelto:** `decisions.md:48` tiene la fila del orden, aprobada por
  el humano el 2026-12-16; el check 7 coincide con ella.
- **Sin cambios en `src/` fuera del test:** `find src prisma docs -newer
  progress/reviews/categorize-similar.md` solo devuelve
  `movements.similar.test.ts` (y `movements.similar.ts`, por mi restauración; su
  contenido es el mismo que leí en la revisión 1, consulta sin filtro de
  traspaso).
- **`./init.sh`:** exit 0 — tipos, lint y formato OK, `Test Files 109 passed
  (109)`, `Tests 1631 passed (1631)`.
- **`./init.sh --checks`:** exit 0 — `Feature: F74 categorize-similar` …
  `Checks: 12 de 12 en verde.` Once checks muestran
  `Tests 1 passed | 10 skipped (11)` y el del contrato `Tests 1 passed (1)`.
- Nada ejecutado contra la base `gastos`: la suite usa las bases `gastos_test_*`
  (`vitest.setup.ts`).

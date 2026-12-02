# Resumen — feature 72 `review-after-import`

Fecha de cierre: 2026-12-02
Intención original: `feature_list.json` → feature `review-after-import`, bloque `intent`
Spec: `specs/72-review-after-import/`

## Qué hace ahora la app que antes no

Ahora hay una sola consulta, `GET /api/needs-attention`, que reúne los siete tipos
de cosas dudosas que la app ya detectaba (dudosos de cuenta propia, compras de
MyInvestor sin certeza, movimientos de depósito dudosos, descuadres de saldo,
filas ilegibles, traspasos con varias parejas y tramos sin datos), y el informe
de cada importación trae un apartado `needsAttention` con lo que ha pasado a
pendiente durante esa importación y cuántas cosas quedan pendientes en total.
Antes cada tipo se miraba en un sitio distinto y el informe solo contaba algunos.
No detecta nada nuevo, no resuelve nada sola, no guarda nada y no cambia ninguna suma.

## Por dónde se toca (puntos de entrada)

| Cómo se usa | Código |
| --- | --- |
| `GET /api/needs-attention` — todo lo pendiente ahora | [needs-attention.routes.ts:37](../../src/modules/needs-attention/needs-attention.routes.ts#L37) |
| Registro de la ruta con prefijo `/api/needs-attention` | [app.ts:152](../../src/app.ts#L152) |
| `POST /api/import` — su informe lleva `needsAttention` | [import.routes.ts:70](../../src/modules/import/import.routes.ts#L70) |
| `importPending` — lee antes y después y monta el apartado | [import.service.ts:385](../../src/modules/import/import.service.ts#L385) |
| `readNeedsAttention` — la lectura de las siete listas | [needs-attention.service.ts:52](../../src/modules/needs-attention/needs-attention.service.ts#L52) |

## Dónde está el código

### La consulta (módulo nuevo)

| Qué hace | Dónde |
| --- | --- |
| Ruta `GET /` y sus opciones (registros de banco) | [needs-attention.routes.ts](../../src/modules/needs-attention/needs-attention.routes.ts) → `NeedsAttentionRoutesOptions` |
| Sin parámetros; forma de la respuesta (elementos abiertos para no perder campos de las rutas de origen) | [needs-attention.schema.ts](../../src/modules/needs-attention/needs-attention.schema.ts) → `getNeedsAttentionSchema` |
| Acceso a la base | [needs-attention.service.ts](../../src/modules/needs-attention/needs-attention.service.ts) → `needsAttentionDb` |
| Lee las siete listas con las mismas funciones que las rutas de hoy | [needs-attention.service.ts](../../src/modules/needs-attention/needs-attention.service.ts) → `readNeedsAttention` |
| Cuenta los elementos (`total`) | [needs-attention.service.ts](../../src/modules/needs-attention/needs-attention.service.ts) → `countNeedsAttention` |
| Siete listas vacías | [needs-attention.service.ts](../../src/modules/needs-attention/needs-attention.service.ts) → `emptyNeedsAttentionLists` |
| Tipos de las listas, de los tramos y del apartado del informe | [needs-attention.types.ts](../../src/modules/needs-attention/needs-attention.types.ts) → `NeedsAttentionLists`, `NeedsAttentionGap`, `NeedsAttentionResponse`, `ImportNeedsAttention`, `NeedsAttentionDeps` |

### El apartado del informe de importación

| Qué hace | Dónde |
| --- | --- |
| Lo pendiente al terminar que no lo estaba al empezar | [needs-attention.service.ts](../../src/modules/needs-attention/needs-attention.service.ts) → `diffNeedsAttention` |
| Monta `needsAttention` con `newCount` y `pendingTotal` | [needs-attention.service.ts](../../src/modules/needs-attention/needs-attention.service.ts) → `importNeedsAttention` |
| El apartado cuando el cálculo falla (con `error`) | [needs-attention.service.ts](../../src/modules/needs-attention/needs-attention.service.ts) → `failedImportNeedsAttention` |
| Las dos lecturas, capturando el error para que la importación se guarde igual | [import.service.ts](../../src/modules/import/import.service.ts) → `readNeedsAttentionSafely`, `reportNeedsAttention`, `importPending` (y `ImportPendingDeps` gana las dos matrices) |
| Error saneado, el mismo que el del cierre | [import.service.ts](../../src/modules/import/import.service.ts) → `describeClosingError` |
| Campo nuevo del informe | [import.types.ts](../../src/modules/import/import.types.ts) → `ImportRunResult.needsAttention` |
| La ruta de importación pasa las dos matrices | [import.routes.ts](../../src/modules/import/import.routes.ts) → `ImportRoutesOptions` |
| Registro de la ruta nueva y matrices para las dos rutas | [app.ts](../../src/app.ts) → `buildApp` (registro de `needsAttentionRoutes` e `importRoutes`) |

### Piezas compartidas con rutas que ya existían

| Qué hace | Dónde |
| --- | --- |
| Serializa un movimiento igual que `GET /api/movements` (sacada de `listMovements`) | [movements.service.ts](../../src/modules/movements/movements.service.ts) → `toListedMovement` |
| Orden de la lista de movimientos, ahora exportado | [movements.service.ts](../../src/modules/movements/movements.service.ts) → `movementListOrder` |
| Solo los avisos `pending` (descuadres y filas ilegibles) | [import.warnings.service.ts](../../src/modules/import/import.warnings.service.ts) → `listPendingWarningsOnly` |

### Documentos

| Qué hace | Dónde |
| --- | --- |
| Contrato de la consulta | [api-contract.md](../../docs/api-contract.md) → `### GET /api/needs-attention` |
| Punto `needsAttention` del informe de importación y su ejemplo | [api-contract.md](../../docs/api-contract.md) → `### POST /api/import` |
| Decisión técnica | [architecture.md](../../docs/architecture.md) → `ADR-047` |
| Nombres aprobados (punto 6) | [vocabulary.md](../../docs/vocabulary.md) → fila de `GET /api/needs-attention` |

### Tests

| Qué cubre | Dónde |
| --- | --- |
| R1: 200 con siete listas y `total` | [needs-attention.test.ts](../../src/modules/needs-attention/needs-attention.test.ts) → `answers 200 with the seven lists and a total that counts every element` |
| R2: los tres tipos de movimiento con la forma de `GET /api/movements` | [needs-attention.test.ts](../../src/modules/needs-attention/needs-attention.test.ts) → `lists doubtful own-account movements, uncertain purchases and doubtful deposit movements with the shape of GET /api/movements` |
| R3: solo avisos `pending` | [needs-attention.test.ts](../../src/modules/needs-attention/needs-attention.test.ts) → `lists only the pending balance mismatches and unparsed rows` |
| R4: traspasos con varias parejas | [needs-attention.test.ts](../../src/modules/needs-attention/needs-attention.test.ts) → `lists the same groups as GET /api/transfers/ambiguous` |
| R5: tramos sin datos con su cuenta o producto | [needs-attention.test.ts](../../src/modules/needs-attention/needs-attention.test.ts) → `lists every gap of GET /api/last-imports naming its account or product` |
| R6: nada pendiente | [needs-attention.test.ts](../../src/modules/needs-attention/needs-attention.test.ts) → `answers total 0 and seven empty lists when nothing is pending` |
| R7: lo resuelto deja de salir | [needs-attention.test.ts](../../src/modules/needs-attention/needs-attention.test.ts) → `an item resolved with ownershipDecision, a reviewed warning or a manual transfer link no longer appears` |
| R8: lo no resuelto sigue saliendo | [needs-attention.test.ts](../../src/modules/needs-attention/needs-attention.test.ts) → `an unresolved item still appears days later and after another import` |
| R9: no escribe nada | [needs-attention.test.ts](../../src/modules/needs-attention/needs-attention.test.ts) → `asking for needs-attention writes nothing in the database` |
| R10: las tres sumas no cambian | [needs-attention.test.ts](../../src/modules/needs-attention/needs-attention.test.ts) → `asking for needs-attention changes none of the three sums` |
| R11/R12: lo nuevo de la importación | [needs-attention.import.test.ts](../../src/modules/needs-attention/needs-attention.import.test.ts) → `an import that brings a doubtful own-account movement reports it in needsAttention with newCount 1`, `an import that brings an uncertain MyInvestor purchase and a maturity without principal reports both as new`, `an item already pending before the import is not reported as new`, `an import that brings nothing doubtful reports newCount 0 and empty lists even with older items pending` |
| R13: total pendiente | [needs-attention.import.test.ts](../../src/modules/needs-attention/needs-attention.import.test.ts) → `pendingTotal counts the new items plus the ones already pending` |
| R14: si el cálculo falla, la importación se guarda | [needs-attention.import.test.ts](../../src/modules/needs-attention/needs-attention.import.test.ts) → `if computing needsAttention fails the import stands and the block carries the error` |
| R15: el contrato lo publica | [needs-attention.docs.test.ts](../../src/modules/needs-attention/needs-attention.docs.test.ts) → `api-contract: describes GET /api/needs-attention and the needsAttention block of the import report` |
| Informe vacío de una importación sin archivos, con el apartado nuevo | [import.service.test.ts](../../src/modules/import/import.service.test.ts) → `reports nothing and touches nothing when there is no pending file` |

## Cumplimiento de la intención

- ✅ "Al importar un extracto con un movimiento que sale dudoso de cuenta propia, al terminar la importación se ve que hay uno por mirar y cuál es" → se cumple; lo verifica `an import that brings a doubtful own-account movement reports it in needsAttention with newCount 1`. Check 1: ✅ (`Tests 1 passed | 5 skipped`).
- ✅ "Lo mismo con una compra de inversión de MyInvestor que no es segura y con un vencimiento de depósito al que no se le encuentra el capital" → se cumple; lo verifica `an import that brings an uncertain MyInvestor purchase and a maturity without principal reports both as new`. Check 2: ✅.
- ✅ "Cuando resuelvo uno, deja de salir como pendiente" → se cumple; lo verifica `an item resolved with ownershipDecision, a reviewed warning or a manual transfer link no longer appears`. Check 3: ✅.
- ✅ "Si vuelvo a mirar días después sin haber resuelto nada, lo pendiente sigue saliendo" → se cumple; lo verifica `an unresolved item still appears days later and after another import`. Check 4: ✅.
- ✅ "Una importación en la que no entra nada dudoso dice que no hay nada que mirar" → se cumple; lo verifica `an import that brings nothing doubtful reports newCount 0 and empty lists even with older items pending`. Check 5: ✅.
- ✅ "Los totales de movimientos, Overview y Expenses by category salen igual que antes" → se cumple; lo verifican `asking for needs-attention changes none of the three sums` y `asking for needs-attention writes nothing in the database`, y la suite entera. Checks 6, 7 y 13: ✅.

Añadidos aprobados en la tabla 🧪 de `decisions.md`: forma de `GET /api/movements` (check 8 ✅), lo ya pendiente no sale como nuevo (check 9 ✅), total pendiente (check 10 ✅), fallo del cálculo (check 11 ✅) y contrato (check 12 ✅).

Resultado real de `./init.sh --checks` el 2026-12-02: exit 0, `Checks: 13 de 13 en verde.`

## Decisiones que se tomaron por ti

- (delegado) Se ve en los dos sitios: la consulta con todo lo pendiente y el apartado del informe con lo de esa importación (punto 1 de `decisions.md`; ADR-047).
- (delegado) «Lo que ha entrado» = pendiente al acabar y no al empezar, sin guardar nada; un movimiento antiguo que se vuelve dudoso por lo que acaba de entrar sale como nuevo (punto 2; ADR-047).
- (añadido) `pendingTotal` en el informe; si el cálculo falla, la importación se guarda y el apartado trae `error`; el contrato lo publica; y los dos checks aprobados tras la revisión 1.

## Qué NO se tocó / quedó fuera

- Ningún tipo de dudoso nuevo (devoluciones, Bizum, pagos excepcionales, movimientos repetidos).
- Ninguna forma nueva de resolver; las compras sin certeza, los vencimientos sin capital y los tramos vacíos de verdad siguen saliendo hasta que exista otra feature (punto 4).
- Ninguna tabla ni columna nueva: sin migración.
- Ninguna suma (`computeTotals`, overview, expenses-by-category).
- El frontend: va en su sesión, contra `docs/api-contract.md`.

## Notas para el futuro

- El implementer sugiere que el test `reports nothing and touches nothing when there is no pending file` compare solo sus campos, porque cada campo nuevo del informe lo rompe.
- El árbol de carpetas de `docs/architecture.md` no lista los módulos de las últimas features (`last-imports`, `needs-attention`, entre otros).

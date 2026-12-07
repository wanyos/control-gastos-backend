# Resumen — feature 73 `needs-attention-checked`

Fecha de cierre: 2026-12-06
Intención original: `feature_list.json` → feature `needs-attention-checked`, bloque `intent`
Spec (SDD): `specs/73-needs-attention-checked/`

## Qué hace ahora la app que antes no

Lo que sale en lo pendiente de mirar (`GET /api/needs-attention`) y no tiene otra forma de resolverse —compras de MyInvestor sin certeza, movimientos de depósito dudosos y tramos sin datos de productos o de cuentas— ahora se puede dar por mirado, uno a uno, con una nota opcional. Lo marcado deja de salir como pendiente y de contar en el total, tanto en la consulta como en el informe de cada importación; sale aparte, en el bloque `checked`. La marca se puede quitar y el elemento vuelve. Al terminar una importación se borran las marcas cuyo elemento ya no se detecta. Antes, lo que no se podía resolver salía siempre.

## Por dónde se toca (puntos de entrada)

| Cómo se usa | Código |
| --- | --- |
| `POST /api/needs-attention/checks` — da por mirado un elemento (201) | [needs-attention.routes.ts:56](../../src/modules/needs-attention/needs-attention.routes.ts#L56) |
| `DELETE /api/needs-attention/checks/:id` — quita la marca (204) | [needs-attention.routes.ts:76](../../src/modules/needs-attention/needs-attention.routes.ts#L76) |
| `GET /api/needs-attention` — ahora aparta lo marcado en `checked` | [needs-attention.routes.ts:52](../../src/modules/needs-attention/needs-attention.routes.ts#L52) |
| Borrado de marcas sin elemento al final de cada importación | [import.service.ts:529](../../src/modules/import/import.service.ts#L529) |

## Dónde está el código

### Marcas: crear, quitar, leer y borrar las que se quedan sin elemento

| Qué hace | Dónde |
| --- | --- |
| Crea una marca: valida la combinación del cuerpo, exige que el elemento esté pendiente ahora (404) y no marcado ya (409) | [needs-attention.checks.service.ts](../../src/modules/needs-attention/needs-attention.checks.service.ts) → `createNeedsAttentionCheck`, `assertValidCombination` |
| Quita una marca (404 si no existe) | [needs-attention.checks.service.ts](../../src/modules/needs-attention/needs-attention.checks.service.ts) → `deleteNeedsAttentionCheck` |
| Lee todas las marcas guardadas | [needs-attention.checks.service.ts](../../src/modules/needs-attention/needs-attention.checks.service.ts) → `readNeedsAttentionChecks` |
| Borra las marcas que no casaron con nada (salvo las puestas durante la lectura) | [needs-attention.checks.service.ts](../../src/modules/needs-attention/needs-attention.checks.service.ts) → `deleteStaleNeedsAttentionChecks` |
| Cómo se casa una marca con su elemento: movimiento por `id`, tramo por cuenta o producto y sus dos fechas | [needs-attention.checks.service.ts](../../src/modules/needs-attention/needs-attention.checks.service.ts) → `movementCheckKey`, `gapCheckKey`, `storedCheckKey` |
| Forma de la marca en las respuestas | [needs-attention.checks.service.ts](../../src/modules/needs-attention/needs-attention.checks.service.ts) → `serializeNeedsAttentionCheck`, `checkInfo` |

### La consulta y el informe de la importación

| Qué hace | Dónde |
| --- | --- |
| La consulta lee las marcas y reparte las tres listas entre pendientes y `checked` | [needs-attention.service.ts](../../src/modules/needs-attention/needs-attention.service.ts) → `readNeedsAttention`, `splitChecked` |
| Tras una segunda lectura sin error, borra las marcas sin elemento; un fallo de ese borrado no cambia el informe | [import.service.ts](../../src/modules/import/import.service.ts) → `reportNeedsAttention`, `deleteStaleChecksSafely`, `matchedCheckIds` |

### HTTP: rutas, esquemas y tipos

| Qué hace | Dónde |
| --- | --- |
| Las tres rutas del módulo | [needs-attention.routes.ts](../../src/modules/needs-attention/needs-attention.routes.ts) → `fastify.get('/')`, `fastify.post('/checks')`, `fastify.delete('/checks/:id')` |
| Esquemas: `checked` en la respuesta, cuerpo del `POST`, propiedades permitidas, parámetro del `DELETE` | [needs-attention.schema.ts](../../src/modules/needs-attention/needs-attention.schema.ts) → `getNeedsAttentionSchema`, `createNeedsAttentionCheckSchema`, `createNeedsAttentionCheckBodyProperties`, `deleteNeedsAttentionCheckSchema` |
| Tipos | [needs-attention.types.ts](../../src/modules/needs-attention/needs-attention.types.ts) → `CheckableList`, `NeedsAttentionCheckInfo`, `NeedsAttentionChecked`, `NeedsAttentionResponse`, `CreateNeedsAttentionCheckBody`, `SerializedNeedsAttentionCheck` |

### Base de datos

| Qué hace | Dónde |
| --- | --- |
| Tabla de marcas, su tipo de lista y relaciones inversas en `Account`, `Movement` e `InvestmentProduct` | [schema.prisma](../../prisma/schema.prisma) → `model NeedsAttentionCheck`, `enum NeedsAttentionCheckList` |
| Migración: crea tipo, tabla, tres claves únicas y tres claves ajenas con borrado en cascada | [migration.sql](../../prisma/migrations/20261206120000_needs_attention_check/migration.sql) |
| La nota entra en lo que vigila el guardián de datos reales | [test-real-data.ts](../../src/lib/test-real-data.ts) → `comparedColumns` (`NeedsAttentionCheck.note`) |

### Documentación

| Qué hace | Dónde |
| --- | --- |
| Contrato: las dos rutas nuevas, el bloque `checked` y «Lo marcado queda fuera» en el informe de importación | [api-contract.md](../../docs/api-contract.md) → §`POST /api/needs-attention/checks`, §`DELETE /api/needs-attention/checks/:id`, §`GET /api/needs-attention` |
| Decisión técnica | [architecture.md](../../docs/architecture.md) → ADR-048 (y la línea de remisión en ADR-047) |
| Modelo de datos | [data-model.md](../../docs/data-model.md) → «Lo que el humano da por mirado (F73)» |
| Nombres aprobados (punto 6 de la hoja) | [vocabulary.md](../../docs/vocabulary.md) |

### Tests

| Qué cubre | Dónde |
| --- | --- |
| Marcar una compra sin certeza, un depósito dudoso, un tramo de producto y un tramo de cuenta | [needs-attention.checks.test.ts](../../src/modules/needs-attention/needs-attention.checks.test.ts) → `checking an uncertain purchase…`, `checking a doubtful deposit movement…`, `checking a month without data of a product…`, `checking a gap between two imports of an account…` |
| Una marca de tramo solo cubre ese tramo exacto | ídem → `a check of a gap does not cover a gap of the same product with other ends` |
| Quitar la marca y errores 404 / 400 / 404 / 409, nota de 500 | ídem → `removing the check puts the element back as pending`, `answers 404 NOT_FOUND when removing…`, `answers 400 VALIDATION_ERROR…`, `answers 404 NOT_FOUND when the element is not pending now`, `answers 409 CONFLICT…`, `keeps an optional note…` |
| Marca sin elemento: no sale ni cuenta | ídem → `a check whose element stops being detected shows up nowhere and counts in no total` |
| Las tres sumas no cambian | ídem → `checking and unchecking changes none of the three sums` |
| Importación: lo marcado no cuenta como nuevo; la marca sin elemento se borra; si falla una lectura no se borra nada; si falla el borrado el informe sale igual | [needs-attention.import.test.ts](../../src/modules/needs-attention/needs-attention.import.test.ts) → `a checked element stays out after another import…`, `a check whose element is no longer detected after an import is deleted`, `if one of the two reads of needsAttention fails…`, `if deleting the checks fails…` |
| El contrato describe lo nuevo | [needs-attention.docs.test.ts](../../src/modules/needs-attention/needs-attention.docs.test.ts) → `api-contract: describes the two routes of the check and the checked block` |
| Tests de F72 ajustados a la clave nueva `checked` | [needs-attention.test.ts](../../src/modules/needs-attention/needs-attention.test.ts) → `answers total 0 and seven empty lists when nothing is pending` |

## Cumplimiento de la intención

Resultados reales de `./init.sh --checks` (2026-12-06): 16 de 16 en verde.

- ✅ «Cuando doy por mirada una compra de MyInvestor sin certeza, deja de salir en lo pendiente y el total baja en uno» → `checking an uncertain purchase takes it out of the lists and lowers total by one`. Check: ✅.
- ✅ «Lo mismo con un mes sin dato de un producto» → `checking a month without data of a product takes it out of gaps and lowers total by one`. Check: ✅.
- ✅ «Cuando quito la marca, el elemento vuelve a salir como pendiente» → `removing the check puts the element back as pending`. Check: ✅.
- ✅ «Después de otra importación, lo que di por mirado sigue sin salir, y en el informe de la importación no cuenta como nuevo» → `a checked element stays out after another import and is not reported as new`. Check: ✅.
- ✅ «Si el elemento cambia o se resuelve por su cuenta, no queda ninguna marca colgando» → `a check whose element is no longer detected after an import is deleted`, `a check whose element stops being detected shows up nowhere and counts in no total`, `a check of a gap does not cover a gap of the same product with other ends`. Checks: ✅ ✅ ✅.
- ✅ «Los totales de movimientos, Overview y Expenses by category salen igual que antes» → `checking and unchecking changes none of the three sums`, y la suite entera (`pnpm test`). Checks: ✅ ✅.
- ✅ (añadido) depósito dudoso, 400, los dos 404, 409, nota de 500 y contrato → un test y un check por cada uno. Checks: ✅ en los siete.

## Decisiones que se tomaron por ti

- (delegado) Se marcan tres tipos: compras sin certeza, movimientos de depósito dudosos y tramos sin datos (de productos y de cuentas). Los otros cuatro dan 400. Hoja, punto 1.
- (delegado) Un movimiento se identifica por su número; un tramo, por su cuenta o producto y sus dos fechas exactas. Si el tramo encoge o se parte, lo que queda vuelve a salir como pendiente. Hoja, punto 2.
- (delegado) Nota opcional de hasta 500 caracteres; para cambiarla se quita la marca y se pone otra. Hoja, punto 4.
- (delegado) La consulta enseña lo marcado aparte, en `checked`, con su propio total, que no suma al de pendientes. Hoja, punto 5.
- (añadido) Una marca cuyo elemento ya no aparece se borra al terminar la siguiente importación. Si una de las dos lecturas falla, no se borra nada; si falla el borrado, la importación y su informe salen igual. Hoja, punto 3 y técnica 2.
- (añadido) 404 al quitar una marca que no existe o al marcar algo que no está pendiente; 409 al marcar dos veces, sin tocar la primera marca.

## Qué NO se tocó / quedó fuera

- Qué se detecta como dudoso, las formas de resolver que ya existían y cómo se cuenta ningún movimiento.
- El frontend: el botón para marcar va en su sesión.
- La migración **no está aplicada a la base `gastos`**: es deber tuyo (`pnpm run prisma:migrate`).

## Notas para el futuro

- El implementer sugiere (no aplicado): añadir las rutas de F69, F72 y F73 a la tabla de endpoints de `README.md`; incluir `NeedsAttentionCheck` en la foto de tablas del test de F72 `asking for needs-attention writes nothing in the database`; unir `gapKey` (F72) y `gapCheckKey` (F73), que calculan la misma clave.

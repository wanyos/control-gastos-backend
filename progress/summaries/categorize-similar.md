# Resumen — feature 74 `categorize-similar`

Fecha de cierre: 2026-12-16
Intención original: `feature_list.json` → feature `categorize-similar`, bloque `intent`
Spec: `specs/74-categorize-similar/`

## Qué hace ahora la app que antes no

Dado un movimiento, el backend dice qué otros movimientos son «de lo mismo»: los
del mismo tipo (gasto con gasto, ingreso con ingreso), de cualquier cuenta, cuya
descripción contiene el mismo texto que se propondría para él en una regla. Cada
uno va con su categoría y de dónde salió (sin categoría, `Otros` del cierre, por
regla, puesta a mano). La consulta es solo de lectura: no cambia nada. Para
cambiar los que elijas se usa el `PATCH /api/movements` que ya existía. Antes ese
texto solo se veía dentro de una propuesta de regla, y solo si juntaba 3 o más
movimientos sin regla. La pregunta en pantalla es del frontend, en su sesión.

## Por dónde se toca (puntos de entrada)

| Cómo se usa | Código |
| --- | --- |
| `GET /api/movements/:id/similar` — la ruta | [movements.routes.ts:179](../../src/modules/movements/movements.routes.ts#L179) |
| La función que calcula la lista | [movements.similar.ts:26](../../src/modules/movements/movements.similar.ts#L26) |
| Lo que se le promete al frontend | [api-contract.md:1694](../../docs/api-contract.md#L1694) |

## Dónde está el código

### La consulta

| Qué hace | Dónde |
| --- | --- |
| Lee el movimiento (404 si no existe), saca su texto con la función de las propuestas de regla y filtra los otros del mismo tipo con la comparación de las reglas, en el orden de `GET /api/movements` | [movements.similar.ts](../../src/modules/movements/movements.similar.ts) → `readSimilarMovements` |
| Registra la ruta y su línea en el comentario de cabecera | [movements.routes.ts](../../src/modules/movements/movements.routes.ts) → `fastify.get('/:id/similar')` |
| Valida el `id` (400 si no es un entero positivo) y describe la respuesta | [movements.schema.ts](../../src/modules/movements/movements.schema.ts) → `similarMovementsSchema` |
| Forma de la respuesta y de cada elemento | [movements.types.ts](../../src/modules/movements/movements.types.ts) → `SimilarMovements`, `SimilarMovement` |

### Documentos

| Qué hace | Dónde |
| --- | --- |
| Sección del endpoint y remisión desde `GET /api/movements` («Desde la feature 74») | [api-contract.md](../../docs/api-contract.md) → `### GET /api/movements/:id/similar` |
| Por qué se calcula al leer y con la función de las reglas | [architecture.md](../../docs/architecture.md) → `ADR-049` |
| Nombres aprobados (punto 5 de la hoja) | [vocabulary.md](../../docs/vocabulary.md) → fila `GET /api/movements/:id/similar` |

### Tests

| Qué cubre | Dónde |
| --- | --- |
| Quién entra y quién no (mismo tipo, cualquier cuenta, categoría y origen, también los que no cuentan en las sumas y los emparejados como traspaso) | [movements.similar.test.ts](../../src/modules/movements/movements.similar.test.ts) → `lists the other movements of the same type that contain the text of the movement` |
| Cada elemento dice su categoría y su origen | ídem → `each listed movement says its category and where it came from` |
| Lista entera y en el orden de `GET /api/movements` | ídem → `lists every match in the order of GET /api/movements` |
| Lista vacía | ídem → `answers an empty list when no other movement contains the text` |
| Neutral o sin texto | ídem → `answers no text and an empty list for a neutral movement or one without text` |
| 404 y 400 | ídem → `answers 404 NOT_FOUND …`, `answers 400 VALIDATION_ERROR …` |
| Preguntar no escribe nada | ídem → `asking writes nothing` |
| Mismo texto y movimientos que la propuesta de regla | ídem → `gives the same text and movements as the rule suggestion it belongs to` |
| Cambiar los elegidos con `PATCH`: quedan a mano, los demás no cambian, las sumas tampoco | ídem → `categorizing the chosen ones leaves them manual and the others untouched`, `categorizing the chosen ones changes none of the three sums` |
| El contrato describe la consulta | [movements.similar.docs.test.ts](../../src/modules/movements/movements.similar.docs.test.ts) → `api-contract: describes GET /api/movements/:id/similar and how to use it with PATCH /api/movements` |

## Cumplimiento de la intención

Resultados reales de `./init.sh --checks` del 2026-12-16: 12 de 12 en verde.

- ✅ «Me dice cuántos y cuáles son antes de tocarlos» → `lists the other movements…` y `asking writes nothing`. Checks: ✅ ✅.
- ✅ «Cuando digo que sí, esos quedan con la categoría y los no elegidos no cambian» → `categorizing the chosen ones leaves them manual and the others untouched`. Check: ✅.
- ✅ «Cuando digo que no, solo cambia el que he tocado» → en el backend, `asking writes nothing`; no mandar los demás es del frontend. Check: ✅ (el de `asking writes nothing`).
- ✅ «Si no tiene otros, no se me pregunta» → `answers an empty list when no other movement contains the text`. Check: ✅.
- ✅ «Lo puesto a mano no cambia sin verlo en la lista» → `each listed movement says its category and where it came from`. Check: ✅.
- ✅ «Las sumas, igual que antes» → `categorizing the chosen ones changes none of the three sums`. Check: ✅.
- ✅ (añadido) Sin texto, 400, 404, mismo texto que la propuesta y contrato → un test cada uno. Checks: ✅ ✅ ✅ ✅ ✅.
- ✅ (añadido, aprobado por ti tras la revisión 1) Lista entera y en el orden de `Movements` → `lists every match in the order of GET /api/movements`. Check: ✅.

## Decisiones que se tomaron por ti

- (delegado) Sí hacía falta algo en el backend, y es solo esta consulta (hoja, 🔴 1).
- (delegado) «De lo mismo» = contiene el texto que propondría una regla, mínimo 5 letras, mismo tipo, cualquier banco (🔴 2).
- (delegado) Entran todos, con su categoría y origen, también los que no cuentan en las sumas (🔴 4).
- (añadido) Neutral o sin texto: sin lista (🔴 6). `accountId` en cada elemento. Lista entera y en el orden de `Movements`.
- Punto 3 decidido por ti: al decir que sí solo se cambian los que hay; el backend sirve igual para las dos opciones.

## Qué NO se tocó / quedó fuera

- Ni tabla ni columna nueva; no cambian las reglas, el cierre automático, las propuestas de regla ni `PATCH /api/movements`.
- La pregunta en pantalla y qué sale marcado de entrada: sesión del frontend.

## Notas para el futuro

- El implementer anotó que `toDateOnly` está repetida en tres módulos (`movements.service.ts`, `category-rules.service.ts`, `expenses-by-category.service.ts`); se podría dejar una sola en `src/lib/`. No aplicado.

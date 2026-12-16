# Design — F74 `categorize-similar`

> Material del `implementer` y del `reviewer`. Se apoya en ADR-004 (módulos),
> ADR-005 (errores), ADR-038 (`categorySource`) y ADR-039 (una sola función decide
> qué casa una regla).

## 1. Qué hay ya y qué falta

| Lo que pide el flujo | Qué lo da hoy | ¿Falta? |
|---|---|---|
| Para un movimiento, el texto que lo hace «de lo mismo» | `proposedMatchText` (F61), **sin ruta**: solo se ve dentro de una propuesta de `GET /api/category-rules/suggestions`, y solo si junta ≥ 3 movimientos sin regla | **Sí** |
| Los otros que contienen ese texto, con su categoría y su origen | `GET /api/movements?q=` busca por trozo, pero el cliente tiene que traer el texto y compara con la columna `descriptionSearch`, no con `normalizeForMatch` | **Sí** (la lista, con la comparación de las reglas) |
| Poner la categoría a los elegidos | `PATCH /api/movements` (F47/F60): todo o nada, deja `manual`, máx. 200 ids | No |
| Crear una regla para lo que llegue después | `GET /api/category-rules/preview` + `POST /api/category-rules` (F60/F61) | No |
| No cambiar ninguna suma | Categorizar no mueve `totals` (contrato de `PATCH /api/movements`) | No |

Lo único nuevo es una consulta de solo lectura. **No hay columna ni tabla
nueva** (la lección 2 no aplica: `docs/data-model.md` no cambia).

## 2. Ruta

`GET /api/movements/:id/similar` en `movements.routes.ts` (el recurso es un
movimiento). Sin querystring ni body.

```ts
// movements.types.ts
export interface SimilarMovement {
  movementId: number
  accountId: number
  description: string
  bookingDate: string           // YYYY-MM-DD
  amount: string                // positivo, dos decimales
  categoryId: number | null
  categoryName: string | null
  categorySource: 'manual' | 'rule' | 'closing' | null
}

export interface SimilarMovements {
  movementId: number
  matchText: string | null
  movements: SimilarMovement[]
}

// movements.similar.ts
export async function readSimilarMovements(
  prisma: AppPrismaClient,
  movementId: number,
): Promise<SimilarMovements>
```

`movements.schema.ts`: `similarMovementsSchema` con `params` igual que
`updateMovementSchema.params` (`id` entero ≥ 1, `additionalProperties: false`) →
el 400 de R8 lo da AJV y el handler central (ADR-005), como en `PATCH /:id`.

## 3. Cálculo (`readSimilarMovements`)

1. `findUnique` del movimiento (`id`, `type`, `description`). Si no existe →
   `NotFoundError` (R7), con el mismo mensaje que usa `updateMovement`.
2. Si `type === 'neutral'` → `{ movementId, matchText: null, movements: [] }`
   (R6).
3. `matchText = proposedMatchText(description)` importado de
   `../category-rules/category-rules.suggestions.js`. Si `null` → igual que 2 (R6).
4. Lee los movimientos del mismo `type`, `id ≠ movementId`, con `category`
   (`id`, `name`) y `orderBy: movementListOrder` (R5). Sin `where` por
   estado, categoría, origen, marca ni traspaso (R2).
5. Filtra en memoria con `normalizeForMatch(m.description).includes(matchText)`
   (de `../category-rules/category-rules.service.js`): la misma comparación que
   `matchingRules`, así que la lista es la que una regla con ese texto
   **contendría** (R2, R10). Sin `ILIKE` ni `descriptionSearch`.
6. Mapea a `SimilarMovement` (`toDateOnly` para `bookingDate`, `amount.toFixed(2)`
   como en `serializeMovement`).

Solo lecturas: ni `update`, ni `$transaction`, ni `updatedAt` (R9).

**Dirección de las importaciones.** `movements` importa de `category-rules`;
`category-rules` no importa nada de `movements` (comprobado en sus `import`), así
que no se crea un ciclo. `proposedMatchText` y `normalizeForMatch` **no se
modifican** (R10, `que_no_quiero`: «que cambie cómo funcionan las reglas… ni las
propuestas de regla»).

**Coste.** Lee todos los movimientos del mismo tipo en cada petición. Medido hoy,
la base tiene menos de dos mil movimientos de gasto o ingreso; el filtro es un
`includes` por fila. Si un día pesa, el primer paso es un prefiltro SQL con
`descriptionSearch` y confirmar con `normalizeForMatch` (no cambia el resultado);
no se hace ahora.

## 4. Lo que se usa después y no cambia (R11–R13)

Tras la pregunta, el frontend manda `PATCH /api/movements` con el movimiento
tocado más los ids elegidos (en tandas de 200 si hacen falta). Ese endpoint ya:
deja `categorySource: "manual"`, es todo o nada por petición, no toca los ids que
no van en el cuerpo y no mueve ninguna suma. Los tests de R11–R13 lo encadenan a
la consulta; no se cambia una línea de `bulkUpdateMovements`.

Si el humano elige además crear una regla (`decisions.md` 🔴 3), es el
`POST /api/category-rules` de siempre con `matchText`; tampoco cambia.

## 5. Contrato (R14)

En `docs/api-contract.md`, sección nueva `### GET /api/movements/:id/similar`
justo antes de `### PATCH /api/movements` (después de `GET /api/movements`):

- Qué hace, que es de solo lectura y que no categoriza nada.
- Cómo se saca `matchText` (remite a §`GET /api/category-rules/suggestions`,
  «Cómo se saca el texto propuesto»; no lo copia) y cuándo es `null`.
- Qué entra en `movements` (R2) y qué no; orden y lista completa (R5).
- Respuesta 200 con un ejemplo **inventado** (lección 5), tabla de campos.
- Errores 400 y 404.
- «Cómo se usa»: con `PATCH /api/movements` para cambiar los elegidos (dejan de
  ser cambiables por reglas: quedan `manual`), y con
  `GET /api/category-rules/preview` / `POST /api/category-rules` si se quiere
  regla; los que ya tienen la categoría elegida los descarta el cliente
  comparando `categoryId`.

En §`GET /api/movements`, una línea «Desde la feature 74» que remita a la sección.
Lo comprueba `src/modules/movements/movements.similar.docs.test.ts`.

## 6. ADR-049 en `docs/architecture.md`

«Qué movimientos son de lo mismo que uno se calcula al leer, con el texto y la
comparación de las reglas, y cambiarlos usa `PATCH /api/movements`». Contexto (la
idea 2), decisión (§2–§4), alternativas descartadas (§7), consecuencias: los
fallos medidos (`decisions.md` §Medido) se ven en la lista porque nada se cambia
sin elegirlo; los elegidos quedan `manual`.

## 7. Alternativas descartadas

- **Nada en el backend; el frontend copia la regla de los cinco pasos y usa
  `GET /api/movements?q=`.** Dos implementaciones de «lo mismo» en dos proyectos
  sin código compartido, que pueden divergir; además `q` compara con
  `descriptionSearch` y no con `normalizeForMatch`. Es lo que ADR-039 descartó
  para las reglas. Queda como alternativa viva en `decisions.md` 🔴 1.
- **Exponer solo el texto** (un campo nuevo en cada movimiento de
  `GET /api/movements`) y que el frontend busque con `q`: arrastra la misma
  diferencia de comparación y obliga a calcular el texto para cada fila de cada
  página, se use o no.
- **Una ruta que escriba** (recibe categoría y aplica a todos): duplicaría
  `PATCH /api/movements` y rompería «me dice cuáles… y yo digo sí o no».
- **Agrupar por descripción exacta sin números**: medido, deja fuera variantes del
  mismo comercio que el texto sí junta y no evita las clases de fallo medidas
  (transferencias a una misma persona, pasarela de pago).
- **Filtrar en el backend los que ya tienen la categoría elegida** (pasando
  `categoryId`): añade validaciones (existe, `kind` del tipo) para algo que el
  cliente hace comparando `categoryId` de cada elemento.

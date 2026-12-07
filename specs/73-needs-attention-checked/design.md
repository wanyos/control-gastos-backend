# Design — F73 `needs-attention-checked`

> Nombres de ruta, campos, tabla y enum: propuesta del punto 6 de `decisions.md`.
> Si el humano los cambia, se renombra aquí y en `requirements.md` antes de empezar.

## 1. Idea

La feature 72 calcula al leer, sin guardar nada, lo que necesita que lo mire el
humano (ADR-047). Esta feature añade **lo único que se guarda**: una marca por
elemento, en una tabla nueva, para las tres listas que no tienen otra forma de
resolverse (`uncertainPurchases`, `doubtfulDeposits`, `gaps`).

`readNeedsAttention` sigue detectando exactamente igual; al final **reparte** cada
una de las tres listas marcables en dos: lo que no tiene marca (la lista de
siempre) y lo que la tiene (bloque `checked`). Una marca que no casa con ningún
elemento detectado no sale en ningún sitio. La importación, después de su segunda
lectura, borra esas marcas sin elemento.

Ninguna suma cambia: la marca no la lee nadie más que `readNeedsAttention`, y
`computeTotals`, `isCountedExpense` y los tres servicios de sumas no se tocan.

## 2. Tabla nueva

```prisma
/// Feature 73: the human has looked at an element of GET /api/needs-attention
/// that has no other way to be resolved, and does not want to see it as pending.
/// Read only by readNeedsAttention; no sum reads it.
model NeedsAttentionCheck {
  id         Int                     @id @default(autoincrement())
  list       NeedsAttentionCheckList
  /// Set for uncertainPurchases and doubtfulDeposits; null for gaps.
  movement   Movement?               @relation(fields: [movementId], references: [id], onDelete: Cascade)
  movementId Int?
  /// For gaps exactly one of accountId / productId is set; both null otherwise.
  account    Account?                @relation(fields: [accountId], references: [id], onDelete: Cascade)
  accountId  Int?
  product    InvestmentProduct?      @relation(fields: [productId], references: [id], onDelete: Cascade)
  productId  Int?
  /// The two ends of the gap, exactly as GET /api/last-imports gives them.
  gapFrom    DateTime?               @db.Date
  gapTo      DateTime?               @db.Date
  note       String?
  checkedAt  DateTime                @default(now())

  @@unique([list, movementId])
  @@unique([accountId, gapFrom, gapTo])
  @@unique([productId, gapFrom, gapTo])
}

enum NeedsAttentionCheckList {
  uncertainPurchases
  doubtfulDeposits
  gaps
}
```

- Las tres `@@unique` son la red contra dos marcas del mismo elemento (R9). En
  Postgres un `NULL` no choca con otro `NULL`, así que cada una solo actúa sobre
  las filas de su tipo. El servicio comprueba antes y responde `409`; la
  restricción cubre la carrera (un `P2002` se traduce también a `ConflictError`).
- `onDelete: Cascade` en las tres claves ajenas: hoy ningún código borra
  movimientos, cuentas ni productos (comprobado: la importación solo hace
  `createMany` con `skipDuplicates` y no hay ruta de borrado), pero si un día se
  borra uno, su marca se va con él y no queda colgando.
- Migración `prisma/migrations/20261206120000_needs_attention_check/`: solo
  `CREATE TYPE`, `CREATE TABLE`, índices únicos y claves ajenas. No toca datos.
- La columna `note` entra en `comparedColumns` de `src/lib/test-real-data.ts` como
  `kind: 'text'` (la escribe el humano, como la nota de F54). Sin columnas
  `String` más.

## 3. Forma de lo nuevo

```ts
// needs-attention.types.ts (añadidos)
export type CheckableList = 'uncertainPurchases' | 'doubtfulDeposits' | 'gaps'

export interface NeedsAttentionCheckInfo { id: number; note: string | null; checkedAt: string }

export interface NeedsAttentionChecked {
  uncertainPurchases: (ListedMovement & { check: NeedsAttentionCheckInfo })[]
  doubtfulDeposits: (ListedMovement & { check: NeedsAttentionCheckInfo })[]
  gaps: (NeedsAttentionGap & { check: NeedsAttentionCheckInfo })[]
  total: number
}

/** GET /api/needs-attention: lo de F72 más `checked` (R4). */
export interface NeedsAttentionResponse extends NeedsAttentionLists {
  total: number
  checked: NeedsAttentionChecked
}

/** Respuesta de POST /api/needs-attention/checks (R1). */
export interface SerializedNeedsAttentionCheck {
  id: number
  list: CheckableList
  movementId: number | null
  accountId: number | null
  productId: number | null
  from: string | null   // YYYY-MM-DD, solo gaps
  to: string | null
  note: string | null
  checkedAt: string     // ISO
}
```

`ImportNeedsAttention` (el bloque del informe) **no cambia de forma**: sigue con
las siete listas, `newCount`, `pendingTotal` y `error`. No lleva `checked`.

Cuerpo de `POST /api/needs-attention/checks`:

| `list` | Obligatorios | Prohibidos |
|---|---|---|
| `uncertainPurchases`, `doubtfulDeposits` | `movementId` (entero ≥ 1) | `accountId`, `productId`, `from`, `to` |
| `gaps` | uno y solo uno de `accountId` / `productId`; `from` y `to` (`YYYY-MM-DD`) | `movementId` |

`note` opcional en los tres (string ≤ 500 o `null`). Cualquier otra propiedad →
400 con `assertOnlyAllowedBodyProperties` (`src/lib/strict-body.ts`), como F54. El
schema JSON valida tipos, el `enum` de `list` y `maxLength`; las combinaciones de
la tabla las valida el servicio con `ValidationError` (un `oneOf` de AJV da
mensajes ilegibles).

Orden del bloque `checked`: el mismo que la lista de pendientes de cada tipo
(F72 design §2), para que un elemento no salte de sitio al marcarlo.

## 4. Archivos

| Archivo | Qué |
|---|---|
| `prisma/schema.prisma` | Modelo y enum de §2; relaciones inversas en `Movement`, `Account` e `InvestmentProduct`. |
| `prisma/migrations/20261206120000_needs_attention_check/migration.sql` | La migración de §2. |
| `docs/data-model.md` | Lección 2: bloque Prisma de la Parte 1, diagrama ER, una subsección «Lo que el humano da por mirado (F73)» junto a «Lo que una importación deja sin resolver (F48, F54)» con sus claves naturales (las tres `@@unique`). No es columna reservada: tiene escritor desde el primer día. |
| `src/lib/test-real-data.ts` | `NeedsAttentionCheck.note` en `comparedColumns`. |
| `src/modules/needs-attention/needs-attention.types.ts` | Tipos de §3. |
| `src/modules/needs-attention/needs-attention.checks.service.ts` | `createNeedsAttentionCheck`, `deleteNeedsAttentionCheck`, `readNeedsAttentionChecks`, `deleteStaleNeedsAttentionChecks` (§5). |
| `src/modules/needs-attention/needs-attention.service.ts` | `readNeedsAttention` lee las marcas y reparte (§5). `diffNeedsAttention` e `importNeedsAttention` no cambian: reciben ya las listas sin lo marcado. |
| `src/modules/needs-attention/needs-attention.schema.ts` | `checked` en la respuesta del `GET` (listas abiertas, como las de F72); schemas del `POST` y del `DELETE`. |
| `src/modules/needs-attention/needs-attention.routes.ts` | `POST /checks` y `DELETE /checks/:id` bajo el prefijo `/api/needs-attention` que ya existe. `src/app.ts` no cambia. |
| `src/modules/needs-attention/needs-attention.checks.test.ts` | Tests de R1–R10 y R13 (nuevo). |
| `src/modules/needs-attention/needs-attention.test.ts` | Solo si algún test de F72 compara la respuesta entera y ahora falla por `checked`: se añade `checked` vacío a lo esperado, sin cambiar lo que comprueba. |
| `src/modules/import/import.service.ts` | `reportNeedsAttention` llama a `deleteStaleNeedsAttentionChecks` tras la segunda lectura correcta (R12). |
| `src/modules/needs-attention/needs-attention.import.test.ts` | Tests de R11 y R12. |
| `src/modules/needs-attention/needs-attention.docs.test.ts` | Test del contrato (R14). |
| `docs/api-contract.md` | §`GET /api/needs-attention`: bloque `checked`, las dos rutas nuevas, la tabla «Cómo se resuelve hoy cada tipo» (las tres filas «No hay ruta…» pasan a «Dándolo por mirado con…»), y la nota final «Solo existe el `GET`…» se corrige. §`POST /api/import`: `needsAttention` deja fuera lo marcado. |
| `docs/architecture.md` | ADR-048 (§7). |
| `docs/vocabulary.md` | Solo si el humano aprueba el punto 6 de `decisions.md`. |

## 5. Firmas y flujo

```ts
// needs-attention.checks.service.ts
export async function createNeedsAttentionCheck(
  prisma: AppPrismaClient, deps: NeedsAttentionDeps, body: CreateNeedsAttentionCheckBody,
): Promise<SerializedNeedsAttentionCheck>          // R1, R7–R10

export async function deleteNeedsAttentionCheck(prisma: AppPrismaClient, id: number): Promise<void>  // R5, R6

/** Todas las marcas, para que readNeedsAttention reparta. Solo findMany. */
export async function readNeedsAttentionChecks(prisma: AppPrismaClient): Promise<NeedsAttentionCheckRow[]>

/** Borra las marcas cuyo id no está en `matchedIds` y que son anteriores a `readStartedAt` (R12). */
export async function deleteStaleNeedsAttentionChecks(
  prisma: AppPrismaClient, matchedIds: number[], readStartedAt: Date,
): Promise<void>
```

**`createNeedsAttentionCheck`**: valida la combinación de §3 (`ValidationError`);
llama a `readNeedsAttention(prisma, deps)` con `today` de Madrid; busca el
elemento en la lista pendiente (`id` del movimiento, o dueño + `from` + `to` del
tramo). Si está → `create`. Si está en `checked` → `ConflictError` (R9). Si no
está en ninguna → `NotFoundError` (R8). Así una marca nunca nace sobre algo que la
consulta no enseña.

**`readNeedsAttention`** (cambia solo el final): lee también
`readNeedsAttentionChecks` en el `Promise.all`, y antes de devolver reparte las
tres listas marcables:

| Lista | Clave de casado |
|---|---|
| `uncertainPurchases`, `doubtfulDeposits` | `list` + `movementId` |
| `gaps` | `accountId` o `productId` + `from` + `to` (los `Date` de la marca pasados a `YYYY-MM-DD`) |

`total` cuenta solo lo pendiente (como hoy); `checked.total`, lo marcado. Sigue
sin escribir nada (R9 de F72).

**La importación** (`reportNeedsAttention` en `import.service.ts`): la segunda
lectura ya devuelve las listas sin lo marcado, así que `diffNeedsAttention` y
`newCount`/`pendingTotal` lo dejan fuera solos (R11). Después, si esa lectura no
falló, `deleteStaleNeedsAttentionChecks(prisma, ids de after.checked, instante
antes de la lectura)`. El filtro por instante evita borrar una marca creada
mientras se leía. Un fallo del borrado se traga (`try/catch` sin relanzar): la
marca se queda sin efecto hasta la siguiente importación y el bloque sale igual.
Si la primera o la segunda lectura fallaron, no se borra nada (sin lectura buena
no se sabe qué está detectado).

Errores: ninguno nuevo. `ValidationError` (400), `NotFoundError` (404),
`ConflictError` (409), los tres de `src/errors/app-error.ts`.

## 6. Alternativas descartadas

1. **Marcar los tramos mes a mes** (una marca por mes en vez de por tramo).
   Ventaja: si llega la foto de un mes en medio de un tramo marcado, los trozos
   que quedan siguen marcados. Descartada: medido en la base el 2026-12-06, los
   tramos de productos solo existen entre la primera y la última foto, así que no
   crecen con el tiempo; solo encogen o se parten cuando llega una foto, que es
   justo cuando conviene volver a mirarlos. Mes a mes obliga a partir y juntar
   marcas y añade ~2 requisitos.
2. **Una columna en `Movement`** (`attentionCheckedAt`) para las dos listas de
   movimientos. Descartada: un movimiento puede estar en las dos listas a la vez
   (F72 design §2) y cada una se mira por separado; y los tramos necesitan tabla
   igual. Una sola tabla para los tres tipos.
3. **Marcas eternas sin efecto**, sin borrarlas nunca. Descartada: un movimiento
   de depósito que deja de ser dudoso y más tarde vuelve a serlo por otro motivo
   saldría ya marcado sin que el humano lo vea (frase 5).
4. **Borrar las marcas huérfanas al leer la consulta.** Descartada: la consulta
   no escribe nada (R9 de F72, ADR-047).
5. **Permitir la marca en los siete tipos.** Descartada por «que no quiero»: la
   marca no sustituye a las formas de resolver que ya existen.

## 7. ADR-048 (a añadir en `docs/architecture.md`)

Título: «Lo que no tiene forma de resolverse se puede dar por mirado con una
marca por elemento; la consulta la aplica al leer y la importación borra las que
se han quedado sin elemento». Se apoya en ADR-047 y la revisa en un punto: la
consulta ya no deja «para siempre» lo que no tiene forma de resolverse.
Decisión: §1, §2, §5. Alternativas: §6. Consecuencias: primera escritura del
módulo `needs-attention`; una tabla y una migración; un tramo que cambia de
extremos vuelve a salir (y sale como nuevo en el informe, coherente con ADR-047).

## 8. Lo que no se toca

- Las reglas que deciden qué es dudoso (F57, F62, F71) y los tramos (F69).
- `computeTotals`, `isCountedExpense`, overview, expenses-by-category.
- Las formas de resolver que ya existen (`ownershipDecision`, avisos `reviewed`,
  `POST /api/transfers`).
- El frontend.

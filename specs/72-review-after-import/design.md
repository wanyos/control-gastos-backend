# Design — F72 `review-after-import`

> Nombres de ruta, módulo y campos: propuesta del punto 6 de `decisions.md`. Si
> el humano los cambia, se renombra aquí y en `requirements.md` antes de empezar.

## 1. Idea

Nada nuevo se detecta y nada se guarda. Un módulo nuevo,
`src/modules/needs-attention/`, **reúne** lo que ya calculan seis lectores
existentes y lo publica en una ruta de solo lectura. El importador llama a la
misma función **antes** del bucle de archivos y **después** del cierre, y pone en
el informe la diferencia: lo que está pendiente al final y no lo estaba al
principio.

Ninguna suma cambia porque el módulo no toca `computeTotals`, `isCountedExpense`
ni ninguno de los tres servicios de sumas: solo lee las mismas lecturas que ellos.

## 2. Forma de la respuesta

```ts
// needs-attention.types.ts
export interface NeedsAttentionGap {
  accountId: number | null   // uno de los dos es null
  productId: number | null
  bank: string
  name: string               // alias de la cuenta o name del producto
  from: string               // YYYY-MM-DD, tal cual GET /api/last-imports
  to: string
}

export interface NeedsAttentionLists {
  ownershipDoubtful: ListedMovement[]
  uncertainPurchases: ListedMovement[]
  doubtfulDeposits: ListedMovement[]
  balanceMismatches: SerializedBalanceMismatch[]
  unparsedRows: SerializedUnparsedRow[]
  ambiguousTransfers: AmbiguousTransferGroup[]
  gaps: NeedsAttentionGap[]
}

/** GET /api/needs-attention (R1). */
export interface NeedsAttentionResponse extends NeedsAttentionLists {
  total: number
}

/** ImportRunResult.needsAttention (R11–R14). */
export interface ImportNeedsAttention extends NeedsAttentionLists {
  newCount: number
  pendingTotal: number | null
  error?: { code: string; message: string }   // solo si falló (R14)
}
```

Orden de cada lista (estable, para tests y para el frontend):

| Lista | Orden |
|---|---|
| las tres de movimientos | el de `GET /api/movements`: `bookingDate DESC, daySequence DESC (nulos detrás), id DESC` |
| `balanceMismatches`, `unparsedRows` | el de `GET /api/import/warnings`: `createdAt DESC, id DESC` |
| `ambiguousTransfers` | el que devuelve `listAmbiguousTransfers` |
| `gaps` | primero cuentas, luego productos, en el orden de `GET /api/last-imports`, y dentro de cada uno en orden cronológico |

Un movimiento puede estar en dos listas a la vez (p. ej. dudoso de cuenta propia
y compra sin certeza): sale en las dos y cuenta 2 en `total`. Hoy no ocurre en la
base (medido: 0 dudosos de cuenta propia). No se deduplica: son dos cosas
distintas que mirar.

## 3. Archivos

| Archivo | Qué |
|---|---|
| `src/modules/needs-attention/needs-attention.types.ts` | Tipos de §2 y `NeedsAttentionDeps` (`matchers`, `purchaseMatchers`, `today`). |
| `src/modules/needs-attention/needs-attention.service.ts` | `readNeedsAttention`, `diffNeedsAttention`, `needsAttentionDb`. |
| `src/modules/needs-attention/needs-attention.schema.ts` | Schema de respuesta de la ruta (sin querystring: un parámetro desconocido se descarta, como en F69). |
| `src/modules/needs-attention/needs-attention.routes.ts` | `GET /` bajo el prefijo `/api/needs-attention`. |
| `src/modules/needs-attention/needs-attention.test.ts` | Tests de la consulta (R1–R10). |
| `src/modules/needs-attention/needs-attention.import.test.ts` | Tests del bloque del informe (R11–R14). |
| `src/modules/needs-attention/needs-attention.docs.test.ts` | Test del contrato (R15). |
| `src/modules/movements/movements.service.ts` | Extraer y exportar `toListedMovement(row, deposits, ownership, purchases)` de `listMovements` (hoy es un `map` en línea). `listMovements` lo usa; su salida no cambia. |
| `src/modules/import/import.warnings.service.ts` | Exportar `listPendingWarningsOnly(prisma)`: los dos avisos con `status: 'pending'`, misma serialización y orden que `listPendingImportWarnings`. Esta no cambia. |
| `src/modules/import/import.service.ts` | `importPending` llama a `readNeedsAttention` antes del bucle y después de `closeImportedMovements`, y añade `needsAttention` al resultado. `ImportPendingDeps` gana `depositMaturityMatchers?` y `investmentPurchaseMatchers?` (opcionales, `[]` por defecto, como `productParsers`). |
| `src/modules/import/import.types.ts` | `ImportRunResult.needsAttention: ImportNeedsAttention`. |
| `src/modules/import/import.routes.ts` | `ImportRoutesOptions` gana las dos matrices y las pasa a `importPending`. |
| `src/app.ts` | Registrar la ruta nueva con `depositMaturityMatchers` e `investmentPurchaseMatchers`; pasar las dos también a `importRoutes`. |
| `docs/api-contract.md` | Sección nueva `GET /api/needs-attention` y campo `needsAttention` en `POST /api/import` (R15). |
| `docs/architecture.md` | ADR-047 (§7). |
| `docs/vocabulary.md` | Solo si el humano aprueba los nombres del punto 6 de `decisions.md`: la fila con la ruta y los campos. |

`docs/data-model.md` no cambia: no hay tabla ni columna nueva (lección 2 no aplica).

## 4. Firmas

```ts
// needs-attention.service.ts
export function needsAttentionDb(app: FastifyInstance): AppPrismaClient

/** Solo find*/count: no escribe nada (R9). */
export async function readNeedsAttention(
  prisma: AppPrismaClient,
  deps: NeedsAttentionDeps,
): Promise<NeedsAttentionResponse>

/** Pura. Lo de `after` cuya clave (§5) no está en `before`. */
export function diffNeedsAttention(
  before: NeedsAttentionLists,
  after: NeedsAttentionLists,
): NeedsAttentionLists
```

`readNeedsAttention` reutiliza, sin copiarlas:

- `readOwnership` (own-accounts), `readDepositMovements` (investments),
  `readInvestmentPurchases` (movements) para elegir los ids de las tres listas de
  movimientos; luego **un** `findMany` de esos ids con `include: { account, category }`
  y `toListedMovement`.
- `listPendingWarningsOnly` (import) para los avisos.
- `listAmbiguousTransfers` (transfers).
- `getLastImports(prisma, today)` (last-imports) para los tramos.

Ruta: `today = todayInMadridAsDate()`, como `GET /api/last-imports`. Importador:
`today = todayInMadridAsDate(now())` con el reloj `deps.now` que ya existe.

## 5. Qué es «lo que ha entrado en esta importación» (R11)

Clave de cada elemento para comparar antes y después:

| Lista | Clave |
|---|---|
| tres de movimientos | `id` del movimiento |
| `balanceMismatches`, `unparsedRows` | `id` de la fila |
| `ambiguousTransfers` | los `id` de sus movimientos, ordenados y unidos |
| `gaps` | `accountId` o `productId` + `from` + `to` |

Consecuencias, dichas para que el reviewer no las tome por fallos:

- Un movimiento **antiguo** que pasa a dudoso por algo que entró ahora (un
  vencimiento antiguo que ahora tiene dos aperturas candidatas) **sale como
  nuevo**: es algo que la importación ha cambiado.
- Un grupo de traspasos que crece con un movimiento nuevo cambia de clave y sale
  como nuevo; un tramo que se acorta, también.
- Un aviso de fila ilegible que se vuelve a guardar al reimportar el mismo archivo
  conserva su `id` (clave natural de F48): si ya estaba pendiente, no sale como
  nuevo.

Errores (R14): el cálculo de antes y el de después van cada uno en su
`try/catch`. Si cualquiera falla, el bloque sale con `newCount: 0`,
`pendingTotal: null`, listas vacías y `error` saneado con el mismo patrón que
`describeClosingError` (un `AppError` con su `code`; otro error como
`INTERNAL_SERVER_ERROR`). El cálculo de antes va **antes** del bucle y no dentro
de ninguna transacción de archivo: si falla, los archivos se importan igual.

## 6. Alternativas descartadas

1. **Una tabla de importaciones** (`ImportRun`) y una columna en cada movimiento
   y aviso con la importación que lo trajo. Permitiría que la consulta dijera «de
   la importación del día X». Descartada: migración, columna en `Movement`, un
   escritor más en cada transacción de archivo, y no lo pide ninguna frase del
   intent. La comparación antes/después da lo mismo para el informe sin escribir
   nada.
2. **Agrupar por el instante de guardado (`Movement.createdAt`)**, como hace F69
   con los tramos. Descartada: cada archivo tiene su instante, no cada
   importación (medido: 20 instantes en 10 días; en un mismo día, archivos a
   segundos o a 35 minutos), y no cubre lo que no es un movimiento (tramos,
   grupos, ni un movimiento antiguo que pasa a dudoso).
3. **Solo el informe, sin consulta aparte.** Descartada: lo pendiente de antes no
   se volvería a ver sin importar (frase 4 y «se sigue viendo después»).
4. **Ampliar `GET /api/import/warnings`** con los demás tipos. Descartada: el
   término **aviso** está aprobado para exactamente dos cosas (F48) y ampliarlo
   rompería su definición en `docs/vocabulary.md`.

## 7. ADR-047 (a añadir en `docs/architecture.md`)

Título: «Lo que necesita que lo mire el humano se reúne al leer, con los
lectores que ya existen; el informe de la importación lleva lo que pasó a
pendiente durante esa importación, comparando antes y después, sin guardar nada».
Contexto: F72 e intent. Decisión: §1, §5. Alternativas: §6. Consecuencias: los
elementos sin forma de resolverse (compras sin certeza, depósitos dudosos sin
archivo de producto posible, tramos de verdad vacíos) siguen saliendo en la
consulta; ver `decisions.md` punto 4.

## 8. Lo que no se toca

- `computeTotals`, `isCountedExpense`, overview, expenses-by-category: nada.
- `GET /api/movements`, `GET /api/import/warnings`, `GET /api/transfers/ambiguous`,
  `GET /api/last-imports`: misma salida que hoy (los tests existentes lo cuidan).
- El frontend.
- Ningún tipo de dudoso nuevo.

# Modelo de datos

> **Estado: IMPLEMENTADO.** Este documento describe el modelo **real** que hay en
> `prisma/schema.prisma` y en la base de datos; ya no es un borrador. Tiene dos
> partes, y la segunda se añadió **encima** de la primera sin tocarla:
>
> | Parte | Qué cubre | Feature | Decisiones |
> | --- | --- | --- | --- |
> | [Parte 1 — Flujo](#parte-1--flujo) | cuentas, movimientos, categorías | 8 `data-model` (2026-08-06) | [ADR-011](architecture.md), [`specs/08-data-model/`](../specs/08-data-model/design.md) |
> | ↳ **[lo que una importación deja sin resolver](#lo-que-una-importación-deja-sin-resolver-f48-f54)** | las filas que el parser no pudo leer y los descuadres de saldo, con su revisión | 48 `import-warnings-persistence` (2026-09-18) y 54 `unparsed-row-review` (2026-10-02) | [ADR-031](architecture.md) |
> | ↳ **[las cuentas propias del humano](#las-cuentas-propias-del-humano-f62)** | la tabla de sus cuentas y productos con sus textos, las formas de su nombre y su decisión sobre un movimiento | 62 `own-accounts` (2026-10-20) | [ADR-040](architecture.md), [`specs/62-own-accounts/`](../specs/62-own-accounts/design.md) |
> | [Parte 2 — Inversiones](#parte-2--inversiones) | productos de inversión y su valoración periódica | 9 `investments-data-model` (2026-08-11) | [ADR-012](architecture.md), [`specs/09-investments-data-model/`](../specs/09-investments-data-model/design.md) |
> | ↳ **la cuenta remunerada** | quinto tipo de producto y su **foto mensual propia** (`SavingsSnapshot`) | 26 `savings-account-as-product` (2026-08-20) | [ADR-026](architecture.md), [`specs/26-savings-account-as-product/`](../specs/26-savings-account-as-product/design.md) |
> | ↳ **los otros cuatro tipos** | `Valuation` y las **condiciones del depósito** estrenan escritor; ni una columna nueva | 29 `myinvestor-products-to-db` (2026-08-21) | [ADR-012](architecture.md), [`progress/implementations/myinvestor-products-to-db.md`](../progress/implementations/myinvestor-products-to-db.md) |
>
> Las decisiones de producto están en `../../docs/ideas.md` §2 (flujo) y §3
> (patrimonio e inversiones).
>
> ⚠️ **Breaking change:** la Parte 1 **reemplazó** al `Expense` + `Category`
> placeholder del bootstrap, cuyas tablas y endpoints `/api/expenses`
> desaparecieron en la feature 8 (ver `docs/api-contract.md`).

## Las cinco reglas que explican el modelo

> Las tres primeras son del flujo (Parte 1); la **4** y la **5** llegaron con las
> inversiones (Parte 2) y **extienden** a las reglas 2 y 3 con el mismo
> razonamiento: el número lo da la fuente, y el apunte que ya existe no se
> duplica, se enlaza.

1. **Los movimientos solo entran por importación.** No hay alta ni borrado manual
   por API (`/api/movements` es de **solo lectura**). Si un movimiento existe,
   existe en el banco y llegará en su fichero; y si no viene del banco, no debe
   tocar el saldo. El efectivo se agota en la **retirada de cajero**, que ya es
   una línea del extracto: no hace falta saber en qué se gastó ese dinero.
2. **El saldo lo ancla el extracto; encima se suma lo posterior.** El número del
   banco manda donde el banco lo da —eso no ha cambiado nunca—, pero desde la
   **F31** (ADR-028) no se queda ahí: el saldo es el importe del **punto de
   anclaje** más el neto de los movimientos **estrictamente posteriores** a él.
   ⛔ ~~«Todo banco imprime el saldo tras cada línea, así que el saldo de una
   cuenta **es** el del banco»~~ era falso en las dos mitades: MyInvestor y N26 no
   traen saldo por línea (lo traen en el preámbulo), y el extracto se queda viejo
   en cuanto llega un movimiento posterior (ver
   [Cálculo del saldo](#cálculo-del-saldo-de-una-cuenta)).
3. **Un traspaso entre cuentas propias no se crea: se reconoce.** Sus dos apuntes
   ya llegan en los extractos; lo único propio es el `transferId` que los enlaza
   (ver [Traspasos](#traspasos-entre-cuentas-propias)).
4. **La valoración se lee, no se calcula.** `invested`, `marketValue`, `gain`,
   `gainPercent` y `uninvestedCash` se guardan **tal como vienen en el fichero**.
   Desde la F26 la regla cubre igual los **cinco importes** de `SavingsSnapshot`
   (`openingBalance`, `moneyIn`, `moneyOut`, `interest`, `balance`): tampoco se
   derivan, ni siquiera el saldo final, que el banco puede haber redondeado.
   La app **nunca** persiste `gain = marketValue − invested`: si un día el número
   guardado y la resta no cuadran, **manda el guardado**, porque es el que da el
   banco. Campo que el fichero no traiga → `NULL`, **nunca** un valor calculado.
   (Derivar al leer para pintar una pantalla, sí; **persistir lo derivado, no**.)
5. **Una aportación no se crea: se marca.** La aportación mensual a un fondo **ya
   es un movimiento del extracto** de la cuenta corriente. La app no fabrica un
   segundo apunte: lo único propio es `Movement.productId`. Consecuencia de
   agregación, gemela de la del traspaso: **un movimiento con `productId != null`
   no cuenta como gasto ni como ingreso en los totales globales** — no has gastado
   ese dinero, lo has cambiado de sitio. Un reembolso es lo mismo con el signo
   cambiado (`income` + `productId`), **sin columna nueva**.

> ✅ **Estado de la regla 5:** la exclusión está **implementada desde la F36**
> (2026-09-02): `computeTotals` deja fuera los movimientos con `productId != null`
> — y llegó **antes** que el escritor de la columna, al revés de lo que este
> párrafo preveía. La columna sigue sin escritor (marcar una aportación es una
> feature posterior), así que el efecto práctico hoy sigue siendo **cero**: lo
> que cambia es que el día que el escritor llegue, los totales ya estarán bien
> sin tocar nada.

## Parte 1 — Flujo

### Diagrama de entidades

```mermaid
erDiagram
    ACCOUNT ||--o{ MOVEMENT : registra
    CATEGORY ||--o{ MOVEMENT : clasifica
    ACCOUNT ||--o{ IMPORT_BALANCE_MISMATCH : "tiene descuadres"
    IMPORT_UNPARSED_ROW {
        int id PK
        string bank
        string year
        string fileName
        int rowNumber
        string reason
        ImportWarningStatus status
        string note
        datetime reviewedAt
    }
    IMPORT_BALANCE_MISMATCH {
        int id PK
        string bank
        string year
        string fileName
        int accountId FK
        date bookingDate
        string check
        decimal computed
        decimal fromFile
        ImportWarningStatus status
        string note
        datetime reviewedAt
    }
    ACCOUNT {
        int id PK
        string iban UK
        string bank
        string alias
        AccountType type
        decimal initialBalance
        decimal balanceAnchor
        date balanceAnchorDate
        int balanceAnchorDaySequence
        datetime lastImportedAt
    }
    CATEGORY {
        int id PK
        string name
        CategoryKind kind
        int parentId FK
        boolean isFixed
    }
    MOVEMENT {
        int id PK
        MovementType type
        date bookingDate
        date valueDate
        decimal amount
        string description
        decimal balanceAfter
        string currency
        int accountId FK
        int categoryId FK
        CategorySource categorySource
        PaymentMethod paymentMethod
        MovementOrigin origin
        MovementStatus status
        string transferId
        string undoneTransferId
        int daySequence
        OwnershipDecision ownershipDecision
    }
    OWN_ACCOUNT ||--o{ OWN_ACCOUNT_TEXT : "aparece con"
    OWN_ACCOUNT {
        int id PK
        string name
        string bank
        string accountNumber
        OwnAccountType type
        date openedAt
        date closedAt
    }
    OWN_ACCOUNT_TEXT {
        int id PK
        int ownAccountId FK
        string text
    }
    ACCOUNT_HOLDER_NAME {
        int id PK
        string name UK
    }
    MOVEMENT ||--o{ NEEDS_ATTENTION_CHECK : "dado por mirado"
    ACCOUNT ||--o{ NEEDS_ATTENTION_CHECK : "tramo dado por mirado"
    NEEDS_ATTENTION_CHECK {
        int id PK
        NeedsAttentionCheckList list
        int movementId FK
        int accountId FK
        int productId FK
        date gapFrom
        date gapTo
        string note
        datetime checkedAt
    }
```

> **Dos relaciones que el diagrama no dibuja como línea** (para no romper el
> render de Mermaid):
>
> - **Subcategoría:** `Category.parentId` es una **autorreferencia** — una
>   categoría puede colgar de otra (**un solo nivel** de subcategoría).
> - **Traspaso:** no es una FK. Son **dos filas `MOVEMENT` ordinarias** (un
>   `expense` en la cuenta origen y un `income` en la destino, tal como los
>   reportó cada banco) que comparten el mismo `transferId`. Es un enlace lógico.
>
> **`IMPORT_UNPARSED_ROW` no cuelga de nada, a propósito:** una fila que el parser
> no pudo leer no llegó a ser un movimiento ni tiene cuenta; se identifica por el
> archivo del que salió. Las dos tablas `IMPORT_*` se explican en
> [Lo que una importación deja sin resolver](#lo-que-una-importación-deja-sin-resolver-f48-f54).
>
> **`OWN_ACCOUNT` y `ACCOUNT_HOLDER_NAME` tampoco cuelgan de nada, a propósito**
> (F62): la tabla de cuentas propias no tiene clave ajena a `ACCOUNT` ni a
> `INVESTMENT_PRODUCT`, y ningún movimiento apunta a ella. Se explican en
> [Las cuentas propias del humano](#las-cuentas-propias-del-humano-f62).
>
> **`NEEDS_ATTENTION_CHECK` (F73) cuelga también de `INVESTMENT_PRODUCT`**
> (`productId`), que está en la Parte 2 y por eso no se dibuja aquí. Se explica en
> [Lo que el humano da por mirado](#lo-que-el-humano-da-por-mirado-f73).

### Esquema Prisma (el real; fuente de verdad: `prisma/schema.prisma`)

```prisma
// ── Enums ────────────────────────────────────────────────
enum AccountType {
  checking      // cuenta corriente
  savings       // cuenta de ahorro
}                // NO hay `cash`: no existe cuenta de efectivo

enum MovementType {
  expense       // gasto (lo que reportó el banco)
  income        // ingreso (lo que reportó el banco)
  neutral       // importe 0: ni ingreso ni gasto
}                // NO hay `transfer`, y NO existe el enum MovementDirection

enum CategoryKind {
  expense
  income
}

enum PaymentMethod {
  card           // tarjeta
  cash           // metálico
  bank_transfer  // transferencia
  direct_debit   // domiciliación
}

enum MovementOrigin {
  imported       // importado por la ingesta (idea #1)
  manual         // sin productor hoy; mantiene PARCIAL el índice de dedup
}

enum MovementStatus {
  confirmed
  pending_review // importado, pendiente de revisar antes de confirmar
}

// F60: quién escribió el `categoryId` que el movimiento tiene AHORA.
// NULL exactamente cuando `categoryId` es NULL. Una regla solo reescribe uno `closing` (ADR-038).
enum CategorySource {
  manual         // PATCH /api/movements/:id o PATCH /api/movements (el humano)
  rule           // la pasada de categorización por reglas (F43)
  closing        // confirmAllMovements: lo que corre al final de cada importación, o POST /api/movements/confirm-all
}

// F62: lo que el humano decidió sobre de quién es un movimiento. Manda sobre lo
// que diga la tabla de cuentas propias.
enum OwnershipDecision {
  mine           // dinero suyo que cambia de sitio: fuera de los totales
  not_mine       // de otra persona: la tabla de cuentas propias no lo saca de los totales
}

// F73: las tres listas de GET /api/needs-attention cuyos elementos se pueden dar
// por mirados. Las otras cuatro tienen su propia forma de resolverse.
enum NeedsAttentionCheckList {
  uncertainPurchases
  doubtfulDeposits
  gaps
}

// ── Modelos ──────────────────────────────────────────────
model Account {
  id             Int         @id @default(autoincrement())
  iban           String      @unique   // clave natural (normalizada Y validada en src/lib/iban.ts:
                                       // mayúsculas, sin espacios, mod-97 — ADR-021, F21)
  bank           String                // p. ej. "bankinter"
  alias          String                // por defecto "<bank> ···<4 últimos del IBAN>"
  type           AccountType @default(checking)
  initialBalance Decimal     @default(0) @db.Decimal(10, 2)  // semilla de la cuenta SIN ancla
                                       // y sin un solo balanceAfter (F31: ese es hoy su único papel)
  // ── Ancla del saldo (F31 `real-account-balance`, 2026-08-25, ADR-028) ──
  // El saldo que declaró el extracto, guardado como HECHO junto al punto de la
  // historia al que pertenece. NULL = la cuenta nunca se ancló. Importe y fecha
  // son los dos NULL o los dos no-NULL (CHECK Account_balance_anchor_pair).
  balanceAnchor            Decimal?    @db.Decimal(10, 2)
  balanceAnchorDate        DateTime?   @db.Date
  balanceAnchorDaySequence Int?        // posición dentro de ese día, para desempatar
  // ── Última importación (F69 `last-imports`, 2026-11-08) ──
  // Instante en que una importación guardó por última vez un extracto de esta
  // cuenta (también si todas sus filas ya estaban). Solo lo escribe
  // `importStatement`, dentro de la transacción del archivo. NULL = nunca importada.
  lastImportedAt           DateTime?
  movements      Movement[]
  importBalanceMismatches ImportBalanceMismatch[]  // relación inversa (F48); no es una columna
  needsAttentionChecks    NeedsAttentionCheck[]    // relación inversa (F73): tramos de esta cuenta dados por mirados
  createdAt      DateTime    @default(now())
  updatedAt      DateTime    @updatedAt
}

model Category {
  id        Int          @id @default(autoincrement())
  name      String
  kind      CategoryKind
  parent    Category?    @relation("Subcategories", fields: [parentId], references: [id])
  parentId  Int?
  children  Category[]   @relation("Subcategories")
  movements Movement[]
  rules     CategoryRule[]  // reglas de categorización que apuntan a ella (F43)
  isFixed   Boolean      @default(false) // F63: true = el humano la marca como gasto fijo; solo la escribe PATCH /api/categories/:id y solo la lee GET /api/expenses-by-category
  createdAt DateTime     @default(now())

  @@unique([parentId, kind, name]) // re-creado NULLS NOT DISTINCT en la migración
}

// Una regla de categorización (F43): si el concepto del movimiento CONTIENE
// `matchText` (los dos normalizados: minúsculas, sin tildes) y el `kind` de la
// categoría casa con el `type` del movimiento, la pasada de categorización le
// escribe `categoryId`. CRUD en /api/category-rules; el borrador de arranque se
// siembra con `pnpm run seed:category-rules` (idempotente), nunca solo.
// FK con el `Restrict` por defecto: la guarda amable (409 con el número de
// reglas) la pone deleteCategory, como ya hacía con movimientos e hijas.
model CategoryRule {
  id         Int      @id @default(autoincrement())
  category   Category @relation(fields: [categoryId], references: [id])
  categoryId Int
  matchText  String   @unique  // guardado YA normalizado; mínimo 3 caracteres
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt
}

model Movement {
  id           Int      @id @default(autoincrement())
  type         MovementType
  bookingDate  DateTime @db.Date   // fecha contable (date-only, alineada con el parser)
  valueDate    DateTime @db.Date   // fecha valor
  amount       Decimal  @db.Decimal(10, 2)  // SIEMPRE positivo; el signo lo da `type`
  description  String
  balanceAfter Decimal? @db.Decimal(10, 2)  // saldo tras el movimiento, según el extracto
  currency     String   @default("EUR")
  note         String?

  account       Account        @relation(fields: [accountId], references: [id])
  accountId     Int
  category      Category?      @relation(fields: [categoryId], references: [id])
  categoryId    Int?
  categorySource CategorySource?  // F60: quién escribió `categoryId`; se escribe en el MISMO `data` que él, nunca suelto
  paymentMethod PaymentMethod?

  origin MovementOrigin @default(imported)        // todo viene del banco
  status MovementStatus @default(pending_review)  // y nace pendiente de revisar

  transferId  String?   // enlace lógico entre las dos piernas de un traspaso
  undoneTransferId String? // el transferId que las dos piernas llevaban hasta que el humano deshizo esa pareja (F44)
  excludedFromTotals Boolean @default(false) // F49: true = fuera de income/expense de los totales (F57: salvo en un movimiento de depósito, donde no cuenta); el saldo no la mira
  ownershipDecision OwnershipDecision? // F62: NULL = sin decidir, decide la tabla de cuentas propias; solo la escribe PATCH /api/movements/:id
  daySequence Int?      // posición dentro de su bookingDate (1 = el primero del día)
  needsAttentionChecks NeedsAttentionCheck[] // relación inversa (F73); ninguna suma la lee

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([accountId, bookingDate, daySequence])
  @@index([transferId])
  // Dedup de importados: índice único PARCIAL creado con SQL crudo en la migración.
}
```

#### Columnas reservadas (definidas, sin escritor todavía)

| Columna | Quién la rellenará |
| --- | --- |
| ~~`transferId`~~ | 🔄 **ya lo escribe la detección de traspasos** (F40): corre al final de cada pasada de importación, empareja las parejas inequívocas —y desde la F41 también los grupos dudosos con el mismo número de salidas que de entradas en los que cada salida podría casar con cada entrada— y escribe el mismo `transferId` en las dos piernas, en una transacción por pareja. **Cero migración**: la columna y su índice existen desde la F8. Desde la **F44** tiene además **escritor manual**: `POST /api/transfers` enlaza dos movimientos por id y `DELETE /api/transfers/:transferId` deshace la pareja (manual o de la detección) apuntando la memoria del deshecho en `undoneTransferId` (esa sí trajo migración: una columna nullable, la primera desde la F9) |
| ~~`categoryId`~~ | 🔄 **ya tiene los dos escritores**: el **manual** desde la F37 (`PATCH /api/movements/:id` la escribe, y la pone a `NULL` para quitar la categoría) y el **automático** desde la F43 —la **pasada de categorización por reglas** sobre el `description` (tabla `CategoryRule`), que corre al final de cada importación y con `POST /api/category-rules/apply`, y solo toca movimientos sin categoría, sin confirmar y no neutrales. Esa sí trajo migración: la tabla `CategoryRule`. 🔄 **Desde la F60 cada escritor deja dicho quién fue en `categorySource`**, en la misma escritura: `manual` los dos `PATCH` de movimientos (y `NULL` al quitar la categoría), `rule` la pasada de categorización, `closing` la función `confirmAllMovements`, que pone `Otros gastos` / `Otros ingresos` a lo que queda sin categoría al final de cada importación y en `POST /api/movements/confirm-all`. Una regla solo puede reescribir un movimiento sin categoría y pendiente, o uno `closing`; nunca uno `manual` ni `rule`. Trajo migración: el enum `CategorySource`, la columna, y una migración de solo datos que dio `closing` a lo que estaba en las raíces `Otros gastos` / `Otros ingresos` y `manual` al resto de movimientos con categoría, sin tocar `updatedAt` |
| ~~`ownershipDecision`~~ | 🔄 **nace con su escritor** (F62): solo `PATCH /api/movements/:id`, cuando el humano resuelve de quién es un movimiento (`mine`, `not_mine`, o `null` para deshacerlo). `PATCH /api/movements` (varios a la vez), los importadores, la detección de traspasos y el reconocimiento de movimientos propios no la escriben. Trajo migración (`20261020120000_own_accounts`): la columna, nullable, a `NULL` en todos los movimientos que ya existían |
| ~~`Category.isFixed`~~ | 🔄 **nace con su escritor** (F63): solo `PATCH /api/categories/:id`, cuando el humano marca (`true`) o desmarca (`false`) una categoría como gasto fijo. `POST /api/categories` no la acepta (nace `false`), el sembrado de categorías no la escribe y una subcategoría no hereda la de su padre. La lee solo `GET /api/expenses-by-category`, para repartir el gasto entre fijo y variable. Trajo migración (`20261021120000_category_is_fixed`): la columna, `NOT NULL DEFAULT false`, así que todas las categorías que ya existían quedan como variables |
| `paymentMethod` | la misma feature de reglas (`RECIBO` → `direct_debit`, `PAGO TARJETA` → `card`…) |
| `note` | anotación manual sobre un movimiento, cuando exista pantalla |
| ~~`status`~~ | 🔄 **ya tiene quien lo revise** (F37): nace `pending_review` al importar (F12) y `PATCH /api/movements/:id` lo pasa a `confirmed` — y de vuelta — a mano |
| `balanceAfter`, `origin` | el **importer** (F12) |
| `daySequence` | 🔄 **lo emite el parser de cada banco**, ya normalizado (F11); el importer solo lo copia |
| `Movement.productId` | la feature de **enlace de aportaciones**, sobre el parser del fichero de inversiones (regla 5; el `model Movement` real lo lleva desde la F9, ver [Parte 2](#parte-2--inversiones)) |
| ~~`InvestmentProduct.closedAt`~~ | 🔄 **ya la escribe** `persistSavingsSnapshot` (F26): sale del campo `closedAt` del fichero, tal cual, `null` incluido. Sigue siendo un acto explícito del humano, escrito una sola vez |
| ~~`InvestmentProduct.openedAt`~~ | 🔄 **ya la escribe** `persistSavingsSnapshot` (F26): sale del campo `openedAt` del fichero, **obligatorio desde la F15** (un archivo sin él es un archivo fallido, nunca un producto con la fecha en blanco). **Cero migración**: la columna ya existía desde la F9 |
| ~~`InvestmentProduct.principal`, `.interestRate`, `.expectedGain`, `.maturityDate`~~ | 🔄 **ya las escribe** `persistDeposit` (F29), las cuatro de golpe y **solo en un `deposit`**: salen tal cual del `.json` del depósito. En los otros cuatro tipos se escriben explícitamente a `NULL`, nunca se inventan. **Cero migración**: existen desde la F9 |
| ~~`Account.lastImportedAt`, `InvestmentProduct.lastImportedAt`~~ | 🔄 **nacen con su escritor** (F69): el instante de la última importación que guardó un archivo de esa cuenta o de ese producto. En la cuenta la escribe solo `importStatement`, dentro de la transacción del extracto y como último paso, también cuando todos sus movimientos ya estaban; un extracto que falla no la cambia. En el producto la escribe solo `upsertProduct` (en `create` y en `update`, desde los tres escritores de producto), en la misma transacción que el producto y su foto; un archivo que falla tampoco la cambia. Ninguna otra ruta la escribe. Trajo dos migraciones: `20261108120000_last_imported_at` (las dos columnas, nullable) y `20261108120100_last_imported_at_backfill` (solo datos: a lo importado antes le da el `createdAt` más reciente de sus movimientos, o el más reciente entre el del producto y los de sus fotos; una cuenta sin movimientos se queda `NULL`; no toca `updatedAt`) |
| ~~`Valuation` (la tabla entera)~~ | 🔄 **ya la escribe** `persistValuation` (F29): una fila por `(productId, date)` con los cinco números del `.json` de un `fund`, `etf` o `managed_portfolio`. Nació en la F9 sin escritor y lo ha tenido pendiente **veinte features** |

> Las filas de **`Movement.productId`, `InvestmentProduct.closedAt` y
> `InvestmentProduct.openedAt`** las añadió la feature 9 y se explican en la
> [Parte 2](#parte-2--inversiones): `Movement.productId` es una columna del flujo,
> pero quien la escribirá y su regla (la 5) viven allí; las dos de
> `InvestmentProduct` son de esa parte entera. Las de **las condiciones del
> depósito** y **`Valuation`** son también de la feature 9 y de esa misma parte, y
> las tachó la feature 29. Viven todas aquí porque esta tabla es el registro único
> de columnas sin escritor del proyecto.
>
> 📌 Se nombran una por una **a propósito**: esta tabla crece, y un puntero
> posicional («las tres últimas») deja de señalar lo que decía en cuanto se añade
> una fila debajo — que es exactamente lo que pasó al añadir las dos de la F29.

> 🔄 **Cambio del 2026-08-20 (F26).** `InvestmentProduct.openedAt` y
> `InvestmentProduct.closedAt` **dejan de ser columnas sin escritor**: las dos las
> escribe `persistSavingsSnapshot`
> ([`src/modules/investments/investments.service.ts`](../src/modules/investments/investments.service.ts)),
> el importador de ficheros de producto que la F26 estrenó con la cuenta remunerada
> de Trade Republic. Se quedan tachadas, y no borradas, para que se vea **de dónde
> venían**: `openedAt` nació en la F9 sin escritor, la F15 le dio el campo en el
> fichero y la F26 le ha dado por fin quien lo guarde. **Ninguna de las dos se
> infiere**: si el fichero no trae `openedAt`, el fichero se rechaza entero; y una
> ausencia nunca cierra un producto (ver
> [Reglas de negocio de inversiones](#reglas-de-negocio-de-inversiones-las-vigila-el-servicio-no-la-bd)).
> `Movement.productId` **sigue sin escritor**: es la única fila de inversiones que
> queda en esta tabla.

> 🔄 **Cambio del 2026-08-21 (F29).** Las **cuatro columnas del depósito** y la tabla
> **`Valuation` entera** dejan de ser «definidas, sin escritor»: las escriben
> `persistDeposit` y `persistValuation`
> ([`src/modules/investments/investments.service.ts`](../src/modules/investments/investments.service.ts)),
> hermanos de `persistSavingsSnapshot` y elegidos por el `type` del fichero en
> `persistProductSnapshot`. **Cero migración y cero campos nuevos que teclear**: esta
> feature añadió **quién escribe**, no qué se lee. Con esto, la única fila de esta
> tabla que sigue sin escritor es `Movement.productId`, y ya no queda **ninguna tabla**
> de inversiones sin uno.

> 🔄 **Cambio del 2026-08-13 (F15).** `InvestmentProduct.openedAt` **ya tiene de dónde
> salir** (quien la guarda llegó después, con la F26: ver la nota de arriba). Nació en
> la F9 sin escritor porque el formato del fichero de producto no llevaba el campo, y esta tabla la daba por condenada a `NULL`. La F15 lo añadió al
> fichero y lo hizo **obligatorio en los cuatro tipos** (`fund`, `etf`,
> `managed_portfolio`, `deposit`), decidido así por el humano frente a admitirlo vacío.
> El formato está en [`myinvestor-product-files.md`](myinvestor-product-files.md).

> 🔄 **Cambio del 2026-08-11.** El design de la f8 dejó el cálculo de
> `daySequence` en el importer, pero avisó: «cuando haya un segundo banco,
> conviene que cada parser emita la posición ya normalizada»
> (`specs/08-data-model/design.md:584`). Ese segundo banco llegó, así que se mueve.
> El sentido de la exportación —Bankinter va de más reciente a más antiguo— es
> conocimiento del banco; si lo resolviera el importer, el importer sería
> bank-specific y no podría compartirse entre los ~7 bancos.

### Reglas de negocio (las vigila el servicio, no la BD)

- **`amount` siempre positivo.** El efecto sobre el saldo lo determina el `type`,
  no el signo del número. El importe 0 es `neutral` y aporta 0
  (`deriveMovementTypeFromAmount`: `<0 → expense`, `>0 → income`, `=0 → neutral`).
- **`type` es inmutable.** Es lo que reportó el banco y forma parte de la clave
  del índice de dedup: mutarlo (p. ej. para marcar un traspaso) haría que una
  reimportación del mismo extracto ya no colisionara → duplicado silencioso.
- **Categorías:** un solo nivel (el padre de una subcategoría debe ser raíz) y el
  `kind` de la hija debe coincidir con el del padre. El catálogo lo crea y lo
  mantiene el usuario (`POST`/`PATCH`/`DELETE /api/categories`, F37; hay una
  lista de arranque de 16 que siembra a mano `pnpm run seed:categories`, de
  forma idempotente). Asignar una categoría a un movimiento es manual
  (`PATCH /api/movements/:id`, F37): el `kind` de la categoría debe coincidir
  con el `type` del movimiento y un `neutral` no se categoriza; una categoría
  **en uso no se puede borrar** (409), así que borrar una categoría jamás borra
  ni des-categoriza un movimiento. La asignación automática por reglas llegó con
  la F43 (`CategoryRule`). Desde la F60 cada movimiento guarda en
  `categorySource` quién le puso la categoría (`manual`, `rule` o `closing`;
  `NULL` sin categoría), y una regla nunca reescribe una `manual` ni una `rule`.
  Categorizar o confirmar no toca ningún otro campo, ni el saldo, ni los totales.
  Desde la F63 cada categoría lleva `isFixed`, la marca de gasto fijo que pone el
  humano con `PATCH /api/categories/:id`: no se hereda del padre y no cambia ninguna
  suma, solo en qué grupo sale la categoría en `GET /api/expenses-by-category`.
- **Origen / estado:** lo importado entra como `imported` / `pending_review` y
  alimenta la pantalla de revisión (idea #1).

#### Cálculo del saldo de una cuenta

⛔ ~~El saldo **no se recalcula sumando**: se **lee** del extracto, y la suma es el
plan B.~~ → **reescrito por la F31 `real-account-balance`** (2026-08-25, ADR-028).
Desde entonces hay **una sola fórmula**: el saldo es el **importe del punto de
anclaje efectivo** más el **neto de lo estrictamente posterior** a él.

```
balance(cuenta):                                   # movements.service.ts
  A = ancla guardada de la cuenta                  # readAnchor()
      (balanceAnchor, balanceAnchorDate, balanceAnchorDaySequence)
      NULL si esa cuenta nunca se ancló
  M = movimiento de la cuenta con balanceAfter != null más reciente
      ORDER BY bookingDate DESC, daySequence DESC   LIMIT 1

  P = el más reciente entre A y M                  # resolveAnchorPoint()
      recencia = (bookingDate, daySequence), daySequence ausente = 0   # isAfter()
      empate exacto → gana A: sale del preámbulo del extracto, que manda
                      sobre el saldo de una sola línea

  si P existe:  balance = importe(P)
                        + Σ income − Σ expense de los movimientos
                          ESTRICTAMENTE posteriores a P
                        (neutral aporta 0; lo anterior ya está dentro de P)
  si no:        balance = initialBalance + Σ income − Σ expense   # CASO EXCEPCIONAL
```

**La precedencia NO se ha invertido.** Donde el archivo trae saldo por línea, ese
movimiento normalmente **es** `P` y el número sigue siendo el del banco, tal cual.
Lo que desaparece es que la suma fuera un *fallback*: ahora corre siempre, desde
el ancla en vez de desde cero. La consecuencia práctica es que un movimiento
**posterior** al último saldo del extracto sí mueve el saldo (antes no lo movía) y
uno **anterior** no lo mueve (ya estaba contado dentro del ancla).

La rama de `initialBalance` sigue siendo el caso excepcional, pero ahora es más
estrecho: una cuenta **sin ancla y sin un solo `balanceAfter`** — creada a mano y
que nunca vio un extracto. Ese es hoy el único papel de `initialBalance`.

Ninguna rama mira `transferId`: la pierna de un traspaso es un cargo (o un abono)
real de esa cuenta y ya está dentro del `balanceAfter` que dio el banco.

**Totales globales:** un movimiento con `transferId != null` **no** cuenta como
gasto ni como ingreso, y un `neutral` tampoco. Como el par de un traspaso se
compone de un cargo y un abono del mismo importe, excluirlo entero deja el total
global igual que antes del traspaso.

Además de los `neutral`, las exclusiones de los totales globales son **tres**
(las aplica `computeTotals`, que alimenta los `totals` de `GET /api/movements` y
los `period.totals` de `GET /api/overview`):

1. `transferId != null` — las dos piernas de un traspaso (arriba).
2. `productId != null` — una aportación a un producto de inversión (regla 5; la
   columna sigue sin escritor).
3. `excludedFromTotals = true` — **desde la F49 `honest-totals`** (2026-09-27): el
   movimiento que el humano marca a mano como que **no cuenta en las sumas**
   (`PATCH /api/movements/:id` o `PATCH /api/movements`), pensado para los
   depósitos de MyInvestor, cuya apertura y cuyo vencimiento no son ni gasto ni
   ingreso. Columna `Boolean NOT NULL DEFAULT false`: todo movimiento, existente
   o nuevo, nace sin marcar, y el importador no la escribe. Quitar la marca lo
   devuelve a las sumas tal como estaba. Es independiente de `transferId`:
   enlazar, deshacer o detectar traspasos no la toca.

**Movimientos de depósito — desde la F57 `deposit-totals-interest-only`
(2026-10-16, ADR-035).** Las tres exclusiones de arriba **no se aplican** a un
movimiento de depósito: una apertura (`expense` cuya descripción empieza por
`APERTURA DEP` en MyInvestor), una cancelación (`income`, `CANCELACION DEP`) o un
vencimiento (`income`, `INTERESES DEP`). Para ellos `computeTotals` suma solo lo
que dice su propia regla, sin mirar `excludedFromTotals`, `transferId` ni
`productId`:

- apertura y cancelación: `0`;
- vencimiento con capital cierto: `amount − capital` a `income` (su interés);
- vencimiento sin capital cierto: `0`, y sale dudoso en `GET /api/movements`.

El capital sale del producto `deposit` del mismo banco con `maturityDate` igual a
la `bookingDate` del vencimiento, o si no hay, de la apertura anterior de la misma
cuenta aún no devuelta. Se calcula **en cada lectura** sobre toda la historia de
las cuentas del banco, no sobre el filtro pedido, y **no se guarda en ninguna
columna**: no hay columnas nuevas ni ningún escritor nuevo. La regla completa está
en `docs/api-contract.md` §Movimientos de depósito en las sumas.

Así, en un movimiento de depósito la marca `excludedFromTotals` **se guarda, se
filtra y se devuelve, pero no cambia lo que suma**. La migración
`20261016120000_deposit_movements_unmark` puso a `false` la marca de los
movimientos de depósito de cuentas `myinvestor` que la tenían; las demás marcas,
filas y columnas no las toca.

**Movimientos entre cuentas propias — desde la F62 `own-accounts` (2026-10-20,
ADR-040).** Además de las tres de arriba, un movimiento cuyo concepto nombra una
cuenta propia del humano o a él mismo deja de contar: lo decide, **al leer**, el
reconocimiento de movimientos propios con la tabla `OwnAccount`, sus textos y las
formas del nombre del titular (ver
[Las cuentas propias del humano](#las-cuentas-propias-del-humano-f62)). No se
guarda en ningún movimiento; lo único que se guarda es la decisión del humano en
`ownershipDecision`, que manda sobre la tabla. Un movimiento de depósito sigue
sumando lo que dice su regla, diga lo que diga la tabla.

**Compras de inversión de MyInvestor — desde la F71
`myinvestor-investment-purchases` (2026-11-10, ADR-046).** Un `expense` de una
cuenta `myinvestor`, sin `transferId`, cuyo concepto no empieza por ninguno de los
seis conceptos fijos del banco (`SUSCRIPCION PREMIUM`, `IVA SUSCRIPCION PREMIUM`,
`RET. REMUNERACION PREMIUM`, `APERTURA DEP`, `APORTACION AUTOMATICA CARTERA`,
`APORTACION A MI CARTERA`) es una compra de inversión y **no suma** en
`computeTotals` ni en `isCountedExpense`, tenga o no `excludedFromTotals` y diga
lo que diga la tabla de cuentas propias. El orden es: regla de depósitos →
compras de inversión → cuentas propias → las tres exclusiones de arriba. Lo
decide, **al leer**, `readInvestmentPurchases`
(`src/modules/movements/movements.investment-purchases.ts`) con el registro
`investmentPurchaseMatchers` de `src/app.ts`. **No hay columna nueva ni ningún
escritor nuevo**: no se guarda en ningún movimiento, ni se toca su `amount`, su
`type`, su `balanceAfter`, `excludedFromTotals`, `ownershipDecision` ni el saldo de
la cuenta. La regla completa está en `docs/api-contract.md` §Compras de inversión de
MyInvestor en las sumas.

**El saldo no mira ninguna de las tres.** `computeAccountBalance` suma y resta
por `type`, sin consultar `transferId`, `productId` ni `excludedFromTotals`
(ver el párrafo de arriba sobre `transferId`): marcar o desmarcar un movimiento
no cambia su `amount`, su `balanceAfter` ni el `balance` de su cuenta. La marca
decide **qué cuenta como gasto o ingreso**, nunca **cuánto dinero hay**.

> Por qué una columna propia y no `productId`: `productId` es una FK a
> `InvestmentProduct`, así que marcar exigiría un producto por movimiento (y no
> todo depósito tiene su archivo de producto), y un movimiento que no va a ningún
> producto no se podría marcar nunca. `productId` se queda como estaba, sin
> escritor. Decisión del humano en `specs/49-honest-totals/decisions.md`.

#### Traspasos entre cuentas propias

Un traspaso **no se crea desde la app**: el banco de origen ya
lo reporta como un cargo (`expense`) y el de destino como un abono (`income`).
Fabricarlos por API los duplicaría (4 filas por traspaso). El modelo aporta:

- **`transferId` compartido** por las dos piernas — enlace lógico, indexado.
- **La regla de agregación:** no cuentan como gasto ni como ingreso en los
  totales globales.
- **`undoneTransferId`** (F44): el `transferId` que las dos piernas llevaban
  hasta que el humano deshizo esa pareja — la memoria del enlace deshecho.

Además de la detección, `transferId` tiene **escritor manual desde la F44**
(`POST /api/transfers`): enlaza por id dos movimientos existentes con la misma
compatibilidad que exige la detección —importe igual, un `expense` y un
`income` (`neutral` nunca es pierna), cuentas distintas— pero **sin** la
ventana de 3 días: el enlace manual existe justo para lo que la detección no
puede resolver. El `transferId` lo fabrica siempre el servidor y las dos
piernas se escriben en una transacción, juntas o ninguna.
`DELETE /api/transfers/:transferId` **deshace** una pareja —manual o de la
detección, misma regla— en una sola sentencia sobre las dos piernas:
`transferId` a `null` y `undoneTransferId` con el valor que acaban de perder.
Un deshecho posterior lo sobrescribe: cada movimiento recuerda solo su
**último** enlace deshecho. La columna es maquinaria interna de la detección
(no se expone en la API): dos candidatos que comparten el mismo valor no nulo
son la pareja deshecha y la detección **no vuelve a juntarlos** — el veto es
de la pareja, no del movimiento, así que cada pierna sigue siendo candidata
para emparejarse con otros, y un grupo par que contiene una combinación
deshecha deja de ser resoluble entero y sale dudoso, como manda la doctrina de
la F41. El enlace manual, en cambio, **no consulta** esa memoria: el humano
puede volver a enlazar a mano lo que él mismo deshizo.

`transferId` **lo escribe también la detección de traspasos** (F40,
`src/modules/transfers/transfers.service.ts`), que corre sola al final de cada
pasada de importación —`POST /api/import`— sobre todos
los movimientos sin marcar. Empareja las parejas inequívocas —mismo importe,
`type` opuesto, cuentas distintas, fechas contables a ≤ 3 días naturales, y cada
pierna es el **único** candidato posible de la otra— y, desde la F41, también los
grupos dudosos con el **mismo número de salidas que de entradas** en los que
**cada** salida podría casar con **cada** entrada (todas las combinaciones cruzan
cuentas y caben en los 3 días): ahí cada lado se ordena por fecha contable, luego
posición dentro del día (`daySequence`, ausente ordena como 0), luego `id`, y se
empareja posición a posición. Un grupo con distinto número de salidas que de
entradas, o con alguna combinación fuera de esas condiciones, no se empareja
**ni parcialmente** y sale entero en el campo `transfers` del informe de la
pasada; un movimiento sin pierna espejo (un Bizum, un tercero) ni se marca ni se
lista. La detección escribe **únicamente** `transferId` (las dos piernas juntas o
ninguna) y no toca el ancla, ningún saldo ni el dedup. El marcado manual, que
en la F40 se decidió no hacer todavía, **existe desde la F44** (párrafo de
arriba).

> **Por qué hace falta emparejar y no basta con leer el concepto:** el banco pone
> "TRANSFERENCIA" tanto cuando te pagas a ti mismo como cuando pagas a un tercero,
> y la segunda **sí** es un gasto real. Lo que distingue al traspaso interno es que
> la contrapartida sea **otra cuenta tuya**, y eso solo se ve mirando los dos
> extractos a la vez.

#### `daySequence`: el orden dentro del día

`Movement.daySequence` guarda la **posición del movimiento dentro de su
`bookingDate`** (`1` = el primero de ese día en orden cronológico). Fija el orden
intradía, que ni `bookingDate` ni el `id` autoincremental garantizan, y participa
en la clave del índice de dedup.

Se guarda la posición **dentro del día** y no el número de línea del fichero
porque ese número **no es estable entre descargas** (el mismo movimiento cae en
una línea distinta según el rango descargado), mientras que su posición dentro del
día sí lo es.

> **Contrato con el importer:** Bankinter exporta **de más reciente a más
> antiguo**, así que el importer recorre las filas de cada día **de abajo arriba**
> y numera `1, 2, 3…`. Conviene descargar por **días completos**: un día partido
> entre dos descargas reempezaría en 1 y produciría un duplicado (visible y
> corregible, no una pérdida silenciosa).

### Índices personalizados (SQL crudo en la migración)

Prisma 7 no expresa ninguno de los dos en el schema (el `@@index(where:, unique:)`
declarativo es de Prisma 8), así que se crean con SQL dentro del archivo de
migración `prisma/migrations/*_data_model/migration.sql`.

**1. Dedup de movimientos importados** — cierra el punto abierto nº 1 del
borrador anterior. Se **descartó** la columna `importHash` (abría la
sub-decisión de la receta del hash y la normalización del concepto); el índice
compuesto da la misma garantía con la clave **visible y auditable**:

```sql
CREATE UNIQUE INDEX "Movement_imported_dedup_key"
  ON "Movement" ("accountId", "bookingDate", "type", "amount", "description", "daySequence")
  WHERE "origin" = 'imported';
```

- `type` entra en la clave porque, con la convención "importe siempre positivo",
  una salida y una entrada del mismo día, importe y concepto son movimientos
  distintos.
- 🔴 **`daySequence` entra en la clave para no perder dinero.** Un extracto real
  trae líneas **idénticas legítimas**: en la muestra del humano hay **tres**
  `TRANS INM/ OTRO BANCO −850,00` el `2026-07-24`. Sin `daySequence` la clave las
  trataría como el mismo movimiento y la importación guardaría **una**,
  descartando dos en silencio (−2.000 €).
- Los movimientos `manual` quedan **fuera** del predicado: no se les impone
  unicidad.
- `categorySource` (F60) **no entra** en la clave, igual que `categoryId`: es quién
  escribió la categoría, no un dato del banco. La F60 no cambia ninguna clave
  natural ni ningún índice.

**2. Unicidad de categoría raíz** — cierra el punto abierto nº 2 del borrador
anterior. En Postgres los `NULL` son distintos entre sí, así que el
`@@unique([parentId, kind, name])` no impide dos raíces homónimas. Se resuelve con
**`NULLS NOT DISTINCT`** (Postgres 15+; el proyecto corre Postgres 17), mismo
nombre y mismas columnas que el índice que Prisma espera:

```sql
DROP INDEX "Category_parentId_kind_name_key";
CREATE UNIQUE INDEX "Category_parentId_kind_name_key"
  ON "Category" ("parentId", "kind", "name") NULLS NOT DISTINCT;
```

Alternativas descartadas: dos índices parciales (dos objetos donde basta uno) y un
centinela `parentId = 0` (ensucia el modelo y complica los `include`).

`isFixed` (F63) **no entra** en esta clave: es una marca del humano, no parte de lo
que identifica a una categoría. La F63 no cambia ninguna clave natural ni ningún
índice.

### Lo que una importación deja sin resolver (F48, F54)

Dos tablas que no son movimientos: guardan lo que una importación encontró y no
supo arreglar sola. Las creó la feature 48 (ADR-031) y este documento no las
nombraba hasta la feature 54, que añadió a la primera sus tres columnas de
revisión. Se leen y se escriben solo desde
[`src/modules/import/import.warnings.service.ts`](../src/modules/import/import.warnings.service.ts).

```prisma
// El estado de las dos tablas. Solo el humano da algo por revisado: un descuadre
// desde la F48 y una fila que el parser no pudo leer desde la F54.
enum ImportWarningStatus {
  pending
  reviewed
}

// Una fila de un archivo de extracto que el parser no pudo leer (F48).
// NO es un movimiento: nada de ella llega a la tabla Movement.
model ImportUnparsedRow {
  id         Int                 @id @default(autoincrement())
  bank       String
  year       String
  fileName   String
  rowNumber  Int                 // nº de fila en el archivo, 1-based
  reason     String              // el motivo que escribió el parser
  // Las tres columnas de la revisión (F54). Son del humano: la importación no
  // las escribe nunca, tampoco cuando vuelve a guardar la misma fila.
  status     ImportWarningStatus @default(pending)
  note       String?
  reviewedAt DateTime?
  createdAt  DateTime            @default(now())
  updatedAt  DateTime            @updatedAt

  // El `map:` es obligatorio: el nombre por defecto se pasa de los 63
  // caracteres que admite Postgres.
  @@unique([bank, year, fileName, rowNumber], map: "ImportUnparsedRow_identity_key")
}

// Un descuadre de saldo encontrado por una de las dos comprobaciones de la F32,
// guardado como el HECHO que fue: `computed` y `fromFile` nunca se recalculan.
model ImportBalanceMismatch {
  id          Int                 @id @default(autoincrement())
  bank        String
  year        String
  fileName    String
  account     Account             @relation(fields: [accountId], references: [id])
  accountId   Int
  bookingDate DateTime            @db.Date  // el punto comparado; se serializa como `date`
  check       String              // 'per-line' | 'statement-balance', tal cual lo escribe el informe
  computed    Decimal             @db.Decimal(10, 2)
  fromFile    Decimal             @db.Decimal(10, 2)
  status      ImportWarningStatus @default(pending)
  note        String?
  reviewedAt  DateTime?
  createdAt   DateTime            @default(now())
  updatedAt   DateTime            @updatedAt

  // `difference` NO se guarda: es `computed − fromFile` y se deriva al serializar.
  @@unique([bank, year, fileName, accountId, bookingDate, check, computed, fromFile], map: "ImportBalanceMismatch_identity_key")
  @@index([status])
}
```

**Claves naturales** (las dos son `@@unique` declarativos, sin SQL crudo):

| Tabla | Clave | Por qué basta |
| --- | --- | --- |
| `ImportUnparsedRow` | `@@unique([bank, year, fileName, rowNumber])`, con nombre `ImportUnparsedRow_identity_key` | El archivo del que salió más el número de fila dentro de él. Reimportar el mismo archivo **actualiza** la fila (`reason` y `updatedAt`) y no crea otra. |
| `ImportBalanceMismatch` | `@@unique([bank, year, fileName, accountId, bookingDate, check, computed, fromFile])`, con nombre `ImportBalanceMismatch_identity_key` | El archivo más el contenido del propio descuadre: la cuenta, la fecha, cuál de las dos comprobaciones y los dos importes comparados. Reimportar actualiza `updatedAt` y nada más. |

Quién escribe cada columna de la revisión, que es lo que hace que reimportar no
deshaga lo que el humano revisó:

| Columna | Quién la escribe |
| --- | --- |
| `status`, `reviewedAt` | Nacen `pending` y `NULL` al guardar la fila o el descuadre por primera vez. Después solo las escribe el humano: `PATCH /api/import/warnings/unparsed-rows/:id` (F54) y `PATCH /api/import/warnings/balance-mismatches/:id` (F48). `reviewedAt` se pone al pasar a `reviewed` y vuelve a `NULL` al volver a `pending`. |
| `note` | Solo el humano, por las mismas dos rutas. Máximo 500 caracteres, validado en la ruta y no en la base de datos. |

- **La importación nunca escribe esas tres columnas**, ni en una tabla ni en la
  otra: el `update` de su `upsert` las omite. Por eso reimportar el mismo archivo
  no le quita a nada la marca de revisado, la nota ni la fecha.
- **Ninguna de las dos tablas pierde filas**: revisar no borra, y una importación
  posterior tampoco.
- **`ImportUnparsedRow` no lleva `@@index([status])`** y `ImportBalanceMismatch`
  sí: la consulta filtra los descuadres por estado, pero las filas las devuelve
  todas, revisadas incluidas.
- **La migración de la F54 solo añade** las tres columnas a `ImportUnparsedRow`
  (`prisma/migrations/20261002120000_unparsed_row_review/`): las filas que ya
  existieran quedan `pending`, sin nota y sin fecha.

### Lo que el humano da por mirado (F73)

Una tabla que **no cambia ningún movimiento ni ninguna suma**: guarda que el humano
ha dado por mirado un elemento de `GET /api/needs-attention` que no tiene otra
forma de resolverse. La creó la feature 73 (ADR-048) y **nace vacía**. Se escribe
solo desde
[`src/modules/needs-attention/needs-attention.checks.service.ts`](../src/modules/needs-attention/needs-attention.checks.service.ts):
`POST /api/needs-attention/checks` crea una fila, `DELETE
/api/needs-attention/checks/:id` la borra, y al terminar una importación se borran
las filas cuyo elemento ya no se detecta. La lee solo `readNeedsAttention`
([`needs-attention.service.ts`](../src/modules/needs-attention/needs-attention.service.ts)),
que saca de su lista lo que tiene fila y lo enseña aparte, en `checked`.

Cada fila es de uno de tres tipos de elemento, según `list`: un movimiento de
`uncertainPurchases` o de `doubtfulDeposits` (con `movementId`), o un tramo sin
datos de `gaps` (con `accountId` **o** `productId`, y sus dos extremos exactos).

```prisma
model NeedsAttentionCheck {
  id         Int                     @id @default(autoincrement())
  list       NeedsAttentionCheckList
  movement   Movement?               @relation(fields: [movementId], references: [id], onDelete: Cascade)
  movementId Int?                    // uncertainPurchases y doubtfulDeposits; NULL en gaps
  account    Account?                @relation(fields: [accountId], references: [id], onDelete: Cascade)
  accountId  Int?                    // gaps: uno y solo uno de accountId / productId
  product    InvestmentProduct?      @relation(fields: [productId], references: [id], onDelete: Cascade)
  productId  Int?
  gapFrom    DateTime?               @db.Date  // gaps: los dos extremos del tramo, tal
  gapTo      DateTime?               @db.Date  // como los da GET /api/last-imports
  note       String?                 // la escribe el humano; máximo 500, validado en la ruta
  checkedAt  DateTime                @default(now())

  @@unique([list, movementId])
  @@unique([accountId, gapFrom, gapTo])
  @@unique([productId, gapFrom, gapTo])
}
```

**Claves naturales** (las tres son `@@unique` declarativos, sin SQL crudo):

| Tipo de elemento | Clave | Por qué basta |
| --- | --- | --- |
| Movimiento (`uncertainPurchases`, `doubtfulDeposits`) | `@@unique([list, movementId])` | Un movimiento se da por mirado una vez **por lista**: puede estar en las dos a la vez y cada una se mira por separado. La importación nunca borra ni rehace movimientos, así que su `id` es estable. |
| Tramo de una cuenta | `@@unique([accountId, gapFrom, gapTo])` | La cuenta más los dos extremos exactos. Un tramo de la misma cuenta con otros extremos es otro elemento y sale como pendiente. |
| Tramo de un producto | `@@unique([productId, gapFrom, gapTo])` | Lo mismo con el producto. |

- **En Postgres un `NULL` no choca con otro `NULL`**: cada clave solo actúa sobre
  las filas de su tipo (las de movimiento llevan `accountId`, `productId`,
  `gapFrom` y `gapTo` a `NULL`; las de tramo, `movementId`). Qué campos lleva cada
  tipo lo valida el servicio, no la base de datos.
- **`onDelete: Cascade` en las tres claves ajenas:** hoy ningún código borra
  movimientos, cuentas ni productos; si un día se borra uno, su fila se va con él.
- **`note` la compara `src/no-real-data.test.ts`** (`comparedColumns` de
  `src/lib/test-real-data.ts`), como la nota de la F54.
- **La migración `20261206120000_needs_attention_check` solo añade**: el enum, la
  tabla vacía, sus tres índices únicos y sus tres claves ajenas. No toca ninguna
  fila que ya exista.

### Las cuentas propias del humano (F62)

Tres tablas que **no son movimientos ni cuentas importadas**: lo que el humano
escribe de sus propias cuentas y productos, de cualquier banco (los importe o no),
y las formas en que aparece su nombre en los conceptos. Las creó la feature 62
(ADR-040), **nacen vacías** —las rellena el humano por `/api/own-accounts`— y se
leen y se escriben solo desde
[`src/modules/own-accounts/own-accounts.service.ts`](../src/modules/own-accounts/own-accounts.service.ts).

Las lee el reconocimiento de movimientos propios
([`own-accounts.recognition.ts`](../src/modules/own-accounts/own-accounts.recognition.ts)),
**en cada lectura**: un movimiento cuyo concepto contiene, como palabras enteras,
una forma del nombre del titular o un texto de una cuenta que no es el nombre de
un banco de la tabla, no cuenta en los totales; si lo único que contiene es el
nombre de un banco de la tabla, queda dudoso y sigue contando. Nada de eso se
copia al movimiento: cambiar un texto cambia el resultado al momento.

```prisma
// F62: tipo de una cuenta propia. Solo informativo: el reconocimiento no lo lee.
enum OwnAccountType {
  checking       // cuenta corriente
  savings        // cuenta remunerada
  investment     // cartera, fondo, ETF
  deposit
  crypto
  other
}

// Una cuenta o un producto del humano, en cualquier banco. Independiente de
// Account y de InvestmentProduct: sin clave ajena a ninguna de las dos.
model OwnAccount {
  id            Int              @id @default(autoincrement())
  name          String           // guardado con trim()
  bank          String           // guardado con trim(); NUNCA se compara con un concepto
  accountNumber String?          // solo informativo: ningún concepto lo trae
  type          OwnAccountType
  openedAt      DateTime?        @db.Date  // solo informativa
  closedAt      DateTime?        @db.Date  // solo informativa; nunca anterior a openedAt
  texts         OwnAccountText[]
  createdAt     DateTime         @default(now())
  updatedAt     DateTime         @updatedAt
}

// Un texto con el que una cuenta propia aparece en los conceptos. Se guarda como
// lo escribió el humano y se compara normalizado; mínimo 3 caracteres normalizado.
model OwnAccountText {
  id           Int        @id @default(autoincrement())
  ownAccount   OwnAccount @relation(fields: [ownAccountId], references: [id], onDelete: Cascade)
  ownAccountId Int
  text         String

  @@unique([ownAccountId, text])
}

// Las formas en que aparece el nombre del titular. PUT /api/own-accounts/holder-names
// las sustituye todas; mínimo 3 caracteres normalizado.
model AccountHolderName {
  id   Int    @id @default(autoincrement())
  name String @unique
}
```

**Claves naturales:**

| Tabla | Clave | Por qué |
| --- | --- | --- |
| `OwnAccount` | **ninguna** | Dos cuentas del mismo banco pueden llamarse igual hasta que el humano las renombre, y no hay importación que haga upsert sobre ellas. |
| `OwnAccountText` | `@@unique([ownAccountId, text])` | Un texto una vez por cuenta. El servicio ya quita los repetidos que son iguales una vez normalizados, así que la clave solo ve textos distintos. |
| `AccountHolderName` | `@@unique([name])` | Una forma una vez. Igual que con los textos, las repetidas una vez normalizadas se guardan una sola vez. |

- **No se borran filas de `OwnAccount`** (no hay `DELETE`): el humano pidió dar
  de alta, cambiar y consultar. Una cuenta que ya no quiera se deja sin textos, y
  entonces no reconoce nada. El `onDelete: Cascade` de los textos solo actúa si
  la fila se borra por otro camino (los tests la borran al terminar).
- **Ninguna de las tres tablas escribe en `Movement`**, y el reconocimiento
  tampoco: ni `amount`, ni el saldo, ni `transferId`, ni `excludedFromTotals`.
- **La migración `20261020120000_own_accounts` solo añade**: las tres tablas
  vacías, los dos enums y la columna `Movement.ownershipDecision` a `NULL`.

### Puntos abiertos

> Los puntos 1 y 2 del borrador (dedup y unicidad de raíz) quedaron **cerrados**
> por la feature 8; ver la sección anterior.

1. **¿Los `pending_review` cuentan en saldos/dashboards** o se excluyen hasta
   confirmarlos? (afecta a las consultas, no al esquema).
2. ✅ **Precisión `Decimal(10, 2)`:** heredada del bootstrap (máx. ~100 M).
   **Confirmada por el humano el 2026-08-11** en la puerta de la feature 9: se
   queda, y las inversiones (Parte 2) **heredan el mismo techo**. Si algún día se
   sube, hay que subirlo **en las dos capas a la vez**.
3. **`AccountType`:** hoy `checking` / `savings`. Añadir `credit` (tarjeta de
   crédito como cuenta) se puede hacer luego sin migración de datos.

## Parte 2 — Inversiones

> **Estado: IMPLEMENTADO** por la feature 9 `investments-data-model`
> (2026-08-11): **esquema y migración**, exactamente el mismo alcance que la
> feature 8 tuvo con el flujo. Decisiones en [ADR-012](architecture.md) y en
> [`specs/09-investments-data-model/`](../specs/09-investments-data-model/design.md).
>
> 🔄 **Ampliada por la feature 26 `savings-account-as-product`** (2026-08-20,
> [ADR-026](architecture.md)): entra el **quinto tipo de producto**,
> `savings_account`, con **serie propia** (`SavingsSnapshot`) en vez de `Valuation`,
> y esta parte **estrena escritor**: `persistSavingsSnapshot` guarda el producto y la
> foto del mes desde `POST /api/import`. **Sigue sin consultas:** ninguna ruta LEE
> todavía estas tablas. También **aditiva**: no se modificó ni un campo, índice o
> enum anterior.
>
> 🔄 **Completada por la feature 29 `myinvestor-products-to-db`** (2026-08-21): los
> ficheros de producto de **MyInvestor** entran por la misma vía y estrenan los dos
> escritores que faltaban, `Valuation` (fondo, ETF y cartera gestionada) y las cuatro
> columnas de condiciones del `deposit`. **Sin migración, sin campos nuevos en los
> ficheros y sin tocar el parser.** Sigue sin consultas: ninguna ruta LEE estas tablas.
>
> **Lo que sigue vale para los cinco tipos salvo donde se diga.**
>
> **Todo es aditivo:** la única línea que toca el núcleo del flujo es
> `Movement.productId`. Ningún campo, índice o enum de la Parte 1 se modificó.
>
> 📄 **Premisa que explica casi todo:** los productos de inversión **no** vienen
> de un export del banco, sino de un **fichero de texto escrito a mano** por el
> dueño. El fichero se hace **a medida del modelo, no al revés**: no hay que
> defenderse de lo que un banco decida imprimir. De ahí que la clave natural sea
> el nombre y que no existan `isin`, `alias`, participaciones ni valor
> liquidativo.

### Diagrama de entidades

```mermaid
erDiagram
    INVESTMENT_PRODUCT ||--o{ VALUATION : fotografia
    INVESTMENT_PRODUCT ||--o{ SAVINGS_SNAPSHOT : fotografia
    INVESTMENT_PRODUCT ||--o{ MOVEMENT : recibe
    INVESTMENT_PRODUCT {
        int id PK
        string bank
        string name
        InvestmentProductType type
        string currency
        date openedAt
        date closedAt
        decimal principal
        decimal interestRate
        decimal expectedGain
        date maturityDate
        datetime lastImportedAt
    }
    VALUATION {
        int id PK
        int productId FK
        date date
        decimal invested
        decimal marketValue
        decimal gain
        decimal gainPercent
        decimal uninvestedCash
    }
    SAVINGS_SNAPSHOT {
        int id PK
        int productId FK
        date date
        decimal openingBalance
        decimal moneyIn
        decimal moneyOut
        decimal interest
        decimal balance
    }
```

> Las cuatro columnas grises del producto (`principal`, `interestRate`,
> `expectedGain`, `maturityDate`) son **solo del depósito** y quedan `NULL` en los
> otros **cuatro** tipos. La relación `INVESTMENT_PRODUCT ||--o{ MOVEMENT` es la
> columna reservada `Movement.productId` (regla 5).

> **Dos tablas de foto, no una** (F26): un producto tiene serie de `VALUATION` **o**
> serie de `SAVINGS_SNAPSHOT`, nunca las dos. Cuál le toca lo dice su `type`, y lo
> vigila el servicio (ver
> [Reglas de negocio](#reglas-de-negocio-de-inversiones-las-vigila-el-servicio-no-la-bd)).
> El `deposit` no tiene ninguna de las dos.

### Esquema Prisma (el real; fuente de verdad: `prisma/schema.prisma`)

```prisma
// ── Enum ─────────────────────────────────────────────────
enum InvestmentProductType {
  fund               // fondo de inversión
  etf                // ETF
  managed_portfolio  // cartera automatizada: UN producto con su valor total
  deposit            // depósito a plazo: el único con parte específica
  savings_account    // cuenta remunerada (F26): no fluctúa, crece con los intereses
}

// ── Modelos ──────────────────────────────────────────────
model InvestmentProduct {
  id       Int                   @id @default(autoincrement())
  bank     String                // slug de la carpeta de Drive, igual que Account.bank
  name     String                // lo escribe el humano en el fichero → es estable
  type     InvestmentProductType
  currency String                @default("EUR")

  openedAt DateTime? @db.Date    // contratación / primera aportación
  closedAt DateTime? @db.Date    // NULL = vivo. Sin enum `status`

  // Parte específica del depósito (NULL en fund / etf / managed_portfolio)
  principal    Decimal?  @db.Decimal(10, 2)  // capital contratado
  interestRate Decimal?  @db.Decimal(6, 4)   // 🔴 TAE EN PORCENTAJE: 2.7500 = 2,75 %
  expectedGain Decimal?  @db.Decimal(10, 2)  // ganancia final, conocida desde el día uno
  maturityDate DateTime? @db.Date            // vencimiento

  // F69 `last-imports`: instante en que una importación guardó por última vez un
  // archivo de este producto. Solo lo escribe `upsertProduct` (los tres escritores
  // de producto). NO es `updatedAt`: un renombrado a mano mueve ese.
  lastImportedAt DateTime?

  valuations       Valuation[]        // serie de fund / etf / managed_portfolio
  savingsSnapshots SavingsSnapshot[]  // serie de savings_account (F26)
  movements        Movement[]
  needsAttentionChecks NeedsAttentionCheck[]  // relación inversa (F73): tramos de este producto dados por mirados

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@unique([bank, name])   // clave natural
}

model Valuation {
  id        Int               @id @default(autoincrement())
  product   InvestmentProduct @relation(fields: [productId], references: [id])
  productId Int
  date      DateTime          @db.Date

  invested       Decimal  @db.Decimal(10, 2)  // CRECE con las aportaciones mensuales
  marketValue    Decimal  @db.Decimal(10, 2)  // lo que vale hoy si lo vendes
  gain           Decimal? @db.Decimal(10, 2)  // CON SIGNO: una pérdida es negativa
  gainPercent    Decimal? @db.Decimal(7, 4)   // CON SIGNO: -3.4700 = −3,47 %
  uninvestedCash Decimal? @db.Decimal(10, 2)  // efectivo sin invertir, APARTE del marketValue

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt   // recargar el mismo fichero es UPSERT: gana el último

  @@unique([productId, date])     // una foto por producto y fecha
}

// La foto mensual de una CUENTA REMUNERADA (F26). Gemela de `Valuation` en oficio
// —una fila por producto y fecha, recargar es UPSERT, nada se calcula— y distinta
// en contenido: aquí no hay valor de mercado ni ganancia acumulada, hay un saldo
// que se mueve con lo que entra, lo que sale y los intereses.
model SavingsSnapshot {
  id        Int               @id @default(autoincrement())
  product   InvestmentProduct @relation(fields: [productId], references: [id])
  productId Int
  date      DateTime          @db.Date   // el día del abono de intereses

  openingBalance Decimal @db.Decimal(10, 2)  // saldo con el que empezó el mes
  moneyIn        Decimal @db.Decimal(10, 2)  // lo que entró, SIN los intereses
  moneyOut       Decimal @db.Decimal(10, 2)  // lo que salió
  interest       Decimal @db.Decimal(10, 2)  // los intereses abonados ese día
  balance        Decimal @db.Decimal(10, 2)  // saldo final, justo tras el abono

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@unique([productId, date])     // una foto por producto y fecha
}
```

> 🔴 **Los cinco importes son NOT NULL**, a diferencia de `gain`, `gainPercent` y
> `uninvestedCash` de `Valuation`, que sí admiten `NULL`. No es una asimetría
> gratuita: el parser **exige los cinco** y además comprueba que cuadren, así que un
> fichero al que le falte uno **no llega** a esta tabla y no hay ningún camino que
> pueda dejar un hueco.
>
> **`moneyIn` NO incluye los intereses** —van aparte, en `interest`—, y esa es la
> única resta que hace el humano al copiar el resumen de su extracto. La comprobación
> que el parser hace **antes** de escribir, en céntimos enteros y con un céntimo de
> margen para el redondeo del propio banco, es:
>
> ```
> openingBalance + moneyIn − moneyOut + interest = balance
> ```
>
> Es una **verificación, no un cálculo** (regla 4): si cuadra, los cinco números se
> guardan tal como están escritos; si no cuadra **no se guarda nada** —ni el producto
> ni la foto— y el fichero se rechaza entero. El formato del fichero está en
> [`trade-republic-product-files.md`](trade-republic-product-files.md).

Y lo único que esta parte añadió al `model Movement` de la Parte 1, junto a
`transferId`:

```prisma
  product   InvestmentProduct? @relation(fields: [productId], references: [id])
  productId Int?    // RESERVADA (regla 5). ⚠️ NO sirve para derivar `invested`

  @@index([productId])   // gemelo de @@index([transferId])
```

> ⚠️ **`Movement.productId` NO sirve para derivar `invested`.** La tentación es
> obvia: "si tengo los movimientos enlazados, puedo sumar las aportaciones y sacar
> el capital invertido". **No.** El `invested` de una foto es el número que da el
> banco (regla 4); la suma de los movimientos enlazados es otra cosa (le faltan
> las aportaciones anteriores a la primera importación, los traspasos internos del
> banco de inversión, las comisiones…). El enlace sirve para **no contar la
> aportación como gasto** (regla 5) y para navegar del movimiento a su producto.

### Una sola tabla de producto, con la parte del depósito dentro

`fund`, `etf` y `managed_portfolio` llevan **exactamente los mismos campos**: son
tres valores del enum, no tres tablas. La cartera automatizada es **un** producto
con su valor total, **sin desglose** de los fondos que lleva dentro. El único
distinto es el **depósito**, y su parte específica son **cuatro columnas nullable
de la misma tabla**.

**La cuenta remunerada (F26) tampoco añadió ninguna columna al producto:** es un
quinto valor del enum con **los mismos campos comunes** y las cuatro del depósito en
`NULL`. Lo propio suyo es **su serie**, `SavingsSnapshot`, porque `Valuation` habla de
«lo invertido» y «lo que vale hoy» y esta cuenta no invierte: crece con los intereses.
Encajar sus cinco importes en `Valuation` habría perdido **tres de los cinco**
(`openingBalance`, `moneyIn`, `moneyOut`) y con ellos la posibilidad de volver a
comprobar el cuadre desde la base; y peor, cualquier consulta futura de patrimonio
sumaría su `invested` como capital invertido, que es **falso**. Reutilizar `deposit`
tampoco valía: un depósito tiene vencimiento e interés pactado de antemano, y una
cuenta remunerada no tiene ni lo uno ni lo otro. El razonamiento entero, con las
cuatro alternativas descartadas, está en [ADR-026](architecture.md).

| Tipo | Parte del depósito | Su serie de fotos |
| --- | --- | --- |
| `fund` · `etf` · `managed_portfolio` | `NULL` | `Valuation` |
| `deposit` | las cuatro columnas | **ninguna** (no fluctúa) |
| `savings_account` | `NULL` | `SavingsSnapshot` |

**Por qué `invested` está en la foto y `principal` en el producto** — es la
consecuencia directa de las aportaciones mensuales: el capital invertido de un
fondo **no es un dato del producto, es un dato de la fecha** (en marzo 12.000 €,
en abril 12.300 €). Guardarlo en `InvestmentProduct` obligaría a **pisarlo cada
mes** y perdería la serie, que es justo lo que permite distinguir *"ha subido
porque metí dinero"* de *"ha subido porque el mercado subió"*. El depósito es el
caso contrario: se contrata una vez, con sus condiciones cerradas, y no fluctúa.

🔴 **`interestRate` es la TAE en PORCENTAJE, no una fracción.** `2.7500` significa
**2,75 %**, no 275 % ni 0,0275. Es el error clásico de este campo y el modelo no
puede detectarlo solo. De un depósito se guarda **una sola** TAE y **un solo**
`expectedGain`: los **aplicados**. Si el banco publica una segunda TAE hipotética
(p. ej. "sin Premium"), **no se guarda** en ninguna parte: es información
comercial, no una condición del producto contratado.

### Claves naturales

| Tabla | Clave | Por qué basta |
| --- | --- | --- |
| `InvestmentProduct` | `@@unique([bank, name])` | El `name` lo escribe el humano en un fichero hecho a mano, luego es **estable por construcción**: no hay un banco que lo renombre a mitad de año. Por eso caen el `isin` y la segunda clave `(bank, name, maturityDate)` para depósitos: dos depósitos los distingues tú al nombrarlos. El `bank` entra para no bloquear un futuro segundo banco con un producto homónimo. |
| `Valuation` | `@@unique([productId, date])` | Una foto por producto y fecha. Es también el índice que sirve la consulta de patrimonio ("la valoración más reciente con `date <= D`") sin ningún índice adicional. 🔄 **De esta clave cuelga toda la idempotencia de la F29**, igual que la de `SavingsSnapshot` sostiene la de la F26: las dos mitades —el `name` del producto y la `date` de la foto— **las escribe el humano** y nadie las renumera. |
| `SavingsSnapshot` | `@@unique([productId, date])` | Lo mismo y por lo mismo: una foto por producto y fecha, con la `date` que **escribe el humano** (el día del abono de intereses). **De esta clave cuelga toda la idempotencia de la F26**, y aguanta porque ni ella ni `(bank, name)` llevan un contador, una posición o un autoincremento que alguien pueda **renumerar** — que es justo lo que le pasó a `Movement.daySequence` en el flujo. |

- **Consecuencia que hay que conocer:** si un día **renombras** un producto en el
  fichero, el importador lo verá como un producto **nuevo** y la serie anterior
  quedará colgando del nombre viejo. Es el precio de usar el nombre como clave; a
  cambio, el fichero no necesita ningún identificador técnico que copiar a mano.
  Desde la F70, si el archivo con el nombre nuevo mantiene el banco, el `type` y la
  `openedAt` de un producto ya guardado (vivo o cerrado), la importación lo
  **rechaza** con `SAME_OPENING_PRODUCT` y no guarda nada (ADR-045); el producto
  nuevo solo se crea si alguno de los tres es distinto. No hay columna ni índice
  nuevo: es una consulta antes de escribir.
- **`lastImportedAt` (F69) no entra en ninguna clave natural**, ni en la de
  `InvestmentProduct` ni en la de `Account` (`iban`): cambia en cada importación,
  así que volver a subir el mismo archivo la mueve y deja la fila donde estaba.
  La F69 no cambia ninguna clave natural ni ningún índice.
- **Cero SQL crudo:** los **cuatro** índices de esta parte (`@@unique([bank, name])`,
  los **dos** `@@unique([productId, date])` —el de `Valuation` y el de
  `SavingsSnapshot`, F26— y `@@index([productId])`) son **declarativos**, así que
  Prisma los conoce y no puede haber drift — a diferencia de los dos índices a mano de
  la Parte 1, que Prisma 7 no sabe expresar.

### Recargar el mismo fichero: UPSERT, gana el último

Volver a cargar el fichero **no duplica nada**: la foto de un producto en una
fecha es única y se queda con el último dato cargado.

```
upsert(where: { productId_date: { productId, date } },
       create: {...}, update: {...})     // gana el último; updatedAt avanza
```

🔴 **Es una resolución de conflicto DISTINTA a la del flujo**, y conviene tenerlo
delante para que nadie invente una tercera:

| Colisión | Flujo (Parte 1) | Inversiones (Parte 2) |
| --- | --- | --- |
| Clave | `(accountId, bookingDate, type, amount, description, daySequence)` `WHERE origin='imported'` | `(productId, date)` |
| Qué pasa | El duplicado se **descarta**: el movimiento ya importado es **el mismo hecho** | El duplicado **sobrescribe**: la foto es una **medición** que puede corregirse |
| Por qué | Un movimiento es un hecho pasado inmutable | Una valoración es un dato observado que puede refinarse (el banco publica el valor definitivo un día después) |

> **Desde la feature 53 (2026-10-02), la columna Inversiones vale entre importaciones
> distintas.** Dentro de **una misma** llamada a `POST /api/import`, el segundo archivo
> de producto que declara el mismo banco, `name` y `date` que otro ya guardado en esa
> llamada **no sustituye: se rechaza** (`DUPLICATE_PRODUCT_FILE`), no se guarda nada de
> él y no se mueve a `procesados/`. La regla vive en el importador
> (`src/modules/import/import.service.ts`), no en la base de datos: ninguna clave ni
> columna cambia. Ver ADR-033.

📌 **El importador necesita DOS upserts, no uno.** Cada fichero mensual
**re-afirma** la identidad y las condiciones de **todos** los productos (el humano
copia el del mes pasado y cambia los números), así que el depósito vuelve a venir
entero mes tras mes. Un `create` del producto reventaría con `P2002` en el segundo
fichero: hay que hacer **UPSERT también del producto**, sobre `(bank, name)`.

✅ **Ya no es futuro (F26).** `persistSavingsSnapshot`
([`src/modules/investments/investments.service.ts`](../src/modules/investments/investments.service.ts))
hace exactamente esos dos upserts —producto sobre `(bank, name)`, foto sobre
`(productId, date)`— **dentro de una sola transacción**, y es el **único** escritor de
estas tablas en todo `src/` (lo vigila un guardián de `src/architecture.test.ts`). Los
dos van juntos o no va ninguno: no puede quedar un producto sin su foto.

✅ **Y ya está completo (F29).** `persistProductSnapshot` es **la** entrada de un
fichero de producto: resuelve el tipo **una sola vez** y reparte a tres escritores
hermanos —`persistSavingsSnapshot` (F26, intacta), `persistValuation` y
`persistDeposit`—. El upsert del producto sobre `(bank, name)` y el rechazo de un
`name` que ya existe **con otro tipo** están en un único sitio (`upsertProduct`), así
que la regla vale para los **cinco** tipos y no solo para el que la estrenó. El
guardián de `src/architecture.test.ts` cubre ahora las **tres** tablas: `Valuation`
también se escribe **solo** desde `modules/investments/`.

### Reglas de negocio de inversiones (las vigila el servicio, no la BD)

- 🔴 **Un depósito no tiene valoraciones.** Sus condiciones se escriben una vez al
  contratarlo y no fluctúan, así que no necesita foto periódica. Es una **regla
  del servicio**, igual que las demás reglas de negocio del proyecto, y **la base
  de datos no la impide**: hoy nada bloquea insertar una `Valuation` sobre un
  producto `deposit` (límite conocido, con test que lo deja escrito). 🔄 **Desde la F29
  el servicio la cumple de verdad, no solo la documenta:** el fichero de un depósito
  entra por `persistDeposit`, que hace **un solo upsert** —el del producto, con sus
  cuatro condiciones— y **ninguna inserción en `Valuation`**; su respuesta trae
  `snapshot: null` precisamente para no fingir una foto que no existe. Se decidió
  así por tres razones: coherencia con el resto del modelo (la BD impone
  **identidad y unicidad**, el servicio impone **coherencia de dominio**); mantiene
  el **cero SQL crudo**; y, sobre todo, un `CHECK` **no puede consultar otra
  tabla** — impedirlo en la BD exigiría un trigger o desnormalizar el `type` en
  `Valuation`.
- 🔴 **Cada producto tiene UNA serie, la que le toca por su tipo** (F26). Un
  `savings_account` no tiene `Valuation`, y un `fund`, `etf`, `managed_portfolio` o
  `deposit` no tiene `SavingsSnapshot`. Es la **regla gemela** de la anterior, se
  vigila igual —en el **servicio**, no en la BD— y por las mismas tres razones. En la
  práctica el servicio va un paso más allá que con el depósito: si llega un fichero de
  cuenta remunerada cuyo `name` **ya existe** en ese banco con otro tipo, el fichero se
  **rechaza** en vez de convertirle el tipo al producto en silencio.
- 🔴 **Dejar de escribir un producto NO lo cierra.** El cierre es explícito: el
  `closedAt` que el humano escribe **una sola vez** en el fichero, en la última
  aparición del producto (el mes en que vence o se reembolsa). Un mes con prisa en
  el que te dejas un fondo cerraría un producto vivo y hundiría el patrimonio sin
  motivo: convertir una **ausencia** (que puede ser un olvido) en un **hecho** (el
  producto se acabó) es exactamente la inferencia que no debe hacer un sistema con
  dinero dentro. El importador **no infiere nada de las ausencias**; como mucho,
  avisa.
- **Ciclo de vida solo con `closedAt`** (`NULL` = vivo). No hay enum `status` ni
  booleano `isClosed`: serían un dato derivable duplicado que acaba
  desincronizado, y el booleano además perdería **cuándo** se cerró, que es lo que
  la consulta de patrimonio necesita para excluir un depósito vencido a una fecha
  pasada.
- **Sin `origin` ni `status` en `Valuation`.** Sus dos razones de ser en `Movement`
  —mantener PARCIAL el índice de dedup y alimentar la pantalla de revisión— no
  existen aquí: la unicidad de la foto es total y deseada, y una valoración no se
  revisa (es un número que el humano transcribe él mismo a su fichero).

### Patrimonio: `marketValue + uninvestedCash`

✅ **El valor de mercado NO incluye el efectivo sin invertir: van aparte.**
Confirmado por el humano con la web del banco delante —*"el efectivo queda fuera
de cualquier total, eso siempre se queda como remanente"*— y **demostrado por la
aritmética de las muestras reales**:

| Muestra | Invertido | Ganancia | Suma | Valor de mercado | Efectivo |
| --- | --- | --- | --- | --- | --- |
| cartera automatizada | 8.250,45 | 1.250,15 | **9.500,60** | **9.500,60** ✅ | 75,25 **fuera** |
| fondo | 2.000,00 | 150,00 | **2.150,00** | **2.150,00** ✅ | — |

> **Cifras inventadas** (saneado el 2026-08-12, F14). La relación que la tabla
> demuestra es la que se observó en las muestras reales del humano; sus importes **no se
> versionan** — ver `docs/conventions.md` §Tests y `src/no-real-data.test.ts`.

El valor de mercado cuadra **al céntimo** con `invertido + ganancia`, sin el
efectivo. Por tanto **no hay doble conteo** y el patrimonio de un producto a una
fecha es:

```
patrimonio(producto, D) = marketValue + uninvestedCash   # de su Valuation más reciente con date <= D
```

**Patrimonio neto a una fecha `D`** (consulta de una feature posterior, aquí solo
documentada):

- **Productos que fluctúan y están vivos** (`closedAt IS NULL`): por cada uno, su
  `Valuation` más reciente con `date <= D` → `marketValue + uninvestedCash`.
- **Depósitos vivos:** su `principal` (no fluctúa; el `expectedGain` solo se
  realiza al vencimiento).
- **Cuentas remuneradas vivas (F26):** el `balance` de su `SavingsSnapshot` más
  reciente con `date <= D`. Es un saldo, no un valor de mercado, así que **no** se le
  suma nada aparte: aquí no hay `uninvestedCash` que valga. 📌 Esa consulta **no
  existe todavía** y nadie ha decidido su forma; aquí solo queda dicho de dónde
  saldría el número.
- **Cuentas:** el saldo que ya calcula `computeAccountBalance` (Parte 1).

> 📌 **Aviso sobre el saldo del banco de inversión.** Su extracto de cuenta
> corriente **no trae saldo por movimiento**, así que `Movement.balanceAfter` será
> siempre `NULL` para esa cuenta. ⛔ ~~`computeAccountBalance` caerá en la rama que
> suma desde `initialBalance` — el **caso excepcional** de la regla 2 pasa a ser el
> camino normal— … **`Account.initialBalance` deja de ser decorativo: es el único
> ancla del saldo de esa cuenta.**~~ → **actualizado por la F31
> `real-account-balance`** (2026-08-25, ADR-028): el ancla de esa cuenta sale del
> `accountBalance` de su preámbulo (la línea `saldo;<importe>` que escribe el
> humano) y se guarda en `Account.balanceAnchor` con su fecha; el saldo se calcula
> desde ahí más lo posterior. **`initialBalance` solo actúa en una cuenta sin ancla
> y sin ningún saldo por movimiento**, es decir, si esa línea no se escribió nunca.
> Y como su extracto **tampoco trae IBAN**, esa cuenta hay que darla
> de alta **a mano** (`POST /api/accounts`); es el camino previsto por
> `MISSING_ACCOUNT_DATA` (422), no un problema.

## Lo que NO está aquí (fase siguiente)

El modelo (las dos partes) ya está en la base de datos. Lo que falta es **quién lo
escribe y quién lo lee**:

- ✅ **Parsers** — hechos: el del fichero de producto de MyInvestor (F13, F15), el
  del extracto de su cuenta corriente (F10) y el de la cuenta remunerada de Trade
  Republic (F20). Sigue sin escribirse el del **extracto en PDF** de Trade Republic, y
  es deliberado (ADR-024).
- ✅ **Importador** — hecho: el flujo desde la F12 (`Movement` y `Account`, con su
  descarte por dedup) y las inversiones desde la F26, con sus **dos upserts**
  (`InvestmentProduct` + `SavingsSnapshot`). ✅ **Y desde la F29 también los ficheros
  de producto de MyInvestor**, por esa misma vía: escriben `Valuation` los tres tipos
  que fluctúan y las **cuatro columnas de condiciones** el depósito, que no escribe
  foto ninguna. **Ninguna tabla de inversiones queda ya sin escritor.**
- **Escritor de `Movement.productId`** (enlace de aportaciones) y, con él, la
  **implementación de la regla 5** en `computeTotals`.
- **Consulta de patrimonio neto y dashboards** (idea #4), con el cálculo que ya
  queda escrito arriba. 📌 Es lo que más se nota desde la F26: ya hay productos y
  fotos **escritos** en la base y **ninguna forma de leerlos** por API.

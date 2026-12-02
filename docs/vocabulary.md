# Vocabulario aprobado

> **Qué es este archivo.** La lista de términos que el humano ha aprobado para
> nombrar acciones, mecanismos y conceptos de este proyecto.
>
> **Si una palabra no está aquí, no está aprobada** y no se usa: se describe la
> cosa literalmente (qué archivo, qué hace, cuándo se ejecuta).
>
> La regla que obliga a esto está en [`../CLAUDE.md`](../CLAUDE.md)
> §Vocabulario. Creado el **2026-08-30**, a petición del humano.

## Cómo se añade un término

1. El agente **propone**: la palabra, qué abarca, qué **no** abarca, y por qué
   hace falta un nombre corto en vez de la descripción entera.
2. El humano **aprueba, cambia o rechaza**.
3. Solo si aprueba, el término se apunta aquí con su definición y la fecha.

No se da por aprobado por silencio, ni porque el humano no lo haya corregido, ni
porque ya aparezca escrito en otro documento del repositorio.

## Términos aprobados

Los seis se aprobaron el **2026-09-01**, de una vez: ya estaban usados en
el repositorio y el humano decidió que su significado está claro y que se sigue
adelante con ellos. **Pero cada uno se aprueba con UN significado y uno solo**, que
es lo que faltaba: «guardián» llegó a nombrar cuatro cosas distintas y «puerta»
dos, y esa es justamente la confusión que originó la regla. Lo que se queda sin
palabra corta se sigue describiendo entero.

| Término | Qué significa exactamente | Qué NO abarca | Aprobado el |
|---|---|---|---|
| **guardián** | Un **test que vigila una regla del proyecto**, no el comportamiento de una función: falla señalando archivo y línea cuando alguien rompe la regla. Hoy son dos, `src/no-real-data.test.ts` (datos reales del humano) y `src/architecture.test.ts` (reglas de estructura) | El código que compara la base de datos antes y después de la suite — eso es **la comprobación de `vitest.global-setup.ts`**, y se dice así. Tampoco `./init.sh` | 2026-09-01 |
| **red** | La **comprobación de `vitest.global-setup.ts`**: la foto que se toma antes y después de la pasada de tests para ver si algo de fuera se movió — hoy la base de datos | Los dos tests de reglas de arriba (esos son **guardianes**) | 2026-09-01 |
| **aviso** (`warning` en el código y en la ruta) | Las dos cosas que una importación deja sin resolver y que la feature 48 guarda: una fila que el parser no pudo leer y un descuadre de saldo. Viven en `ImportUnparsedRow` e `ImportBalanceMismatch`, se consultan con `GET /api/import/warnings` | Un archivo que falla entero, un traspaso dudoso, un choque de reglas de categoría, ni ningún otro error de la importación: esos tienen su sitio en el informe del run y se dicen enteros | 2026-09-18 |
| **puerta** | La **parada en la que el humano aprueba un spec**, entre `spec_ready` e `in_progress`. Es el único sitio donde el proyecto se detiene a esperar a una persona | `./init.sh`, que no espera a nadie: mientras no haya término aprobado se dice «`init.sh`» (ver §Propuestos) | 2026-09-01 |
| **testigo** | El saldo calculado **cuando se usa para comparar**, no para mandar: el número que la app pone al lado del que trae el archivo para ver si cuadran (features 31 y 32) | El saldo que se publica en `GET /api/accounts`, que ahí no compara nada: ese es **el saldo** a secas | 2026-09-01 |
| **ancla** / **anclar** | El importe que se lee **una sola vez** del extracto de una cuenta, junto con la fecha del movimiento más reciente de ese archivo, y desde el que se calcula el saldo hacia delante. Vive en las columnas `balanceAnchor`, `balanceAnchorDate` y `balanceAnchorDaySequence` | El saldo de cada línea (`Movement.balanceAfter`) y el saldo de la cuenta hoy (`balance`). Tampoco `initialBalance`, que ya no interviene en una cuenta anclada | 2026-09-01 |
| ~~**protección**~~ | **Rechazada.** Se usaba sin significado fijo, como sinónimo de cualquiera de las anteriores. No se usa: se dice cuál de las de arriba es | — | rechazada el 2026-09-01 |
| **lote igualado** | El grupo dudoso de la detección de traspasos que tiene **el mismo número de salidas que de entradas** del mismo importe y en el que **cualquier salida podría casar con cualquier entrada** (todas las combinaciones cruzan cuentas y caben en la ventana de 3 días). Es lo que la F41 empareja por orden fecha → posición dentro del día → id | Los grupos **desigualados** (distinto número de salidas que de entradas: siguen dudosos) y los **encadenados** (números iguales pero alguna combinación fuera de la ventana: siguen dudosos enteros). Propuesto en `specs/41-transfer-batch-pairing/decisions.md` decisión 4 | 2026-09-05 |
| **`categorySource`** (`manual`, `rule`, `closing`) | Columna de `Movement` (feature 60): de dónde salió la categoría del movimiento. `manual` = la puso el humano; `rule` = la puso una regla de categorización; `closing` = la puso el cierre de la importación (`Otros gastos` / `Otros ingresos` porque ninguna regla la reconoció). Las reglas pueden recolocar lo que está en `closing`, nunca lo que está en `manual` | El tipo (`income`/`expense`/`neutral`) y el `status` del movimiento. Propuesto en `specs/60-category-origin-and-rule-reapply/decisions.md` punto 1 | 2026-10-18 |
| **`OwnAccount`**, **`OwnAccountText`**, **`AccountHolderName`**; rutas `/api/own-accounts` y `/api/own-accounts/holder-names` | Feature 62: la tabla de cuentas y productos propios del humano (de cualquier banco, se importen o no), los textos con los que aparece cada uno en los conceptos, y las formas en que aparece su nombre | Las cuentas importadas (`Account`) y los productos de inversión, que son otras tablas. Propuesto en `specs/62-own-accounts/decisions.md` punto 6 | 2026-10-20 |
| **`ownership`** (`own`, `doubtful`, `mine`, `not_mine`) y **`ownershipDecision`** | Feature 62, en cada movimiento: `own` = la tabla lo reconoce como del humano y no cuenta en las sumas; `doubtful` = solo lo nombra el nombre de un banco, cuenta hasta que el humano lo resuelva; `mine` / `not_mine` = lo resolvió el humano. `ownershipDecision` guarda esa resolución | `excludedFromTotals` (la marca a mano) y `transferId` (el emparejado), que siguen mandando como antes. Propuesto en `specs/62-own-accounts/decisions.md` punto 6 | 2026-10-20 |
| **`isFixed`** (en `Category`); ruta **`GET /api/expenses-by-category`** con `month` / `year` y `compare` (`previous-month`, `same-month-last-year`); en cada línea **`change`** (`new`, `gone`); grupos **`fixed`** / **`variable`** | Feature 63: `isFixed` = el humano marca la categoría como gasto fijo (nace en `false`); la consulta da lo gastado por categoría en un mes o año natural frente al periodo con que se compara; `new` = gasto en el periodo y no en el comparado; `gone` = al revés | Los ingresos (la consulta es solo de gastos) y el nombre que escribe el banco (no agrupa por él). Propuesto en `specs/63-expenses-by-category/decisions.md` punto 6 | 2026-10-21 |
| Ruta **`GET /api/investments/gains`**; listas **`live`** / **`closed`**; en cada producto **`invested`**, **`currentValue`**, **`gain`**, **`gainPercent`**, **`valuedAt`**, **`closedOn`**, **`reason`**; motivos **`no_photo`**, **`gain_not_reported`**, **`gain_percent_not_reported`**, **`maturity_not_found`**, **`ambiguous`**, **`below_principal`**, **`missing_conditions`** | Feature 67: lo que gana o pierde cada fondo, ETF, cartera gestionada y depósito desde que se abrió, a fecha de hoy; `live` = sigue vivo y suma al total; `closed` = cerrado, se ve aparte y no suma; `valuedAt` = fecha del dato; `closedOn` = fecha de cierre; `reason` = por qué una cifra sale vacía | Las cuentas (corrientes y remuneradas), que no salen; `GET /api/investments/overview` (la foto de un mes), que no cambia. Propuesto en `specs/67-investments-gains/decisions.md` punto 6 | 2026-11-04 |
| **`hideNotCounted`** (`true` / `false`) | Parámetro de `GET /api/movements` (feature 68): con `true` deja fuera los movimientos marcados como que no cuentan (`excludedFromTotals`) y los emparejados como traspaso (`transferId`), **salvo** los movimientos de depósito que suman algo (`deposit.countedAmount` distinto de 0). `false` o sin él no esconde nada | Lo que no está marcado ni emparejado aunque no sume (dinero entre cuentas propias, importes 0, aperturas sin marcar): sale siempre | 2026-11-06 (punto 3 de `specs/68-movements-hide-not-counted/decisions.md`) |
| Ruta **`GET /api/last-imports`**; listas **`accounts`** / **`products`**; en cada una **`dataUntil`**, **`importedAt`**, **`expectedMonthly`**, **`gaps`** con **`from`** / **`to`**, y en los productos **`maturityDate`**; columna **`lastImportedAt`** en `Account` y en `InvestmentProduct` | Feature 69: por cada cuenta y cada producto vivo, `dataUntil` = hasta qué fecha hay datos; `importedAt` = qué día (en Madrid) se importó por última vez; `expectedMonthly` = se espera un archivo cada mes; `gaps` = los tramos sin datos, del día `from` al día `to` (en un producto, meses enteros sin foto); `lastImportedAt` = el instante de la última importación, que guarda el importador | **aviso** (`warning`), que sigue siendo solo lo de la feature 48; los productos cerrados o vencidos, que no salen. Propuesto en `specs/69-last-imports/decisions.md` punto 6 | 2026-11-08 |
| Código de error **`SAME_OPENING_PRODUCT`** y clase **`SameOpeningProductError`** | Feature 70: un archivo de producto declara un `name` que todavía no existe en ese banco, y ya hay otro producto del mismo banco, el mismo tipo y la misma `openedAt` (vivo o cerrado). El archivo se rechaza: no se guarda nada y no se mueve a `procesados/` | El choque entre dos archivos de la misma importación (`DUPLICATE_PRODUCT_FILE`) y el archivo mal escrito (`VALIDATION_ERROR`) | 2026-11-09 (punto 2 de `specs/70-product-file-same-opening/decisions.md`) |
| Campo **`investmentPurchase`** (`null`, `{ "certain": true }`, `{ "certain": false }`) en cada movimiento de `GET /api/movements`; en el código **`investmentPurchaseMatchers`** y **`classifyMyinvestorInvestmentPurchase`** | Feature 71: un gasto de la cuenta de MyInvestor que es una compra de inversión y no cuenta en las sumas. `certain: true` = el concepto lleva «@ nº de participaciones»; `certain: false` = es compra solo por no empezar por ninguno de los conceptos fijos del banco; `null` = no es compra | Las ventas y reembolsos, los depósitos, las aportaciones a cartera y los otros bancos | 2026-11-10 (punto 5 de `specs/71-myinvestor-investment-purchases/decisions.md`) |
| Ruta **`GET /api/needs-attention`**; listas **`ownershipDoubtful`**, **`uncertainPurchases`**, **`doubtfulDeposits`**, **`balanceMismatches`**, **`unparsedRows`**, **`ambiguousTransfers`**, **`gaps`** y **`total`**; en el informe de `POST /api/import`, el bloque **`needsAttention`** con **`newCount`** y **`pendingTotal`** | Feature 72: la consulta reúne en una respuesta los siete tipos de cosas dudosas que la app ya detecta y siguen sin resolver: `ownershipDoubtful` = movimientos con `ownership.status: "doubtful"`; `uncertainPurchases` = compras de MyInvestor con `investmentPurchase.certain: false`; `doubtfulDeposits` = movimientos con `deposit.ambiguous: true`; `balanceMismatches` / `unparsedRows` = los dos **avisos** de la feature 48 con `status: "pending"`; `ambiguousTransfers` = los grupos de `GET /api/transfers/ambiguous`; `gaps` = los tramos sin datos de `GET /api/last-imports`, diciendo de qué cuenta o producto son; `total` = cuántos elementos hay en las siete listas. `needsAttention` = las mismas siete listas con solo lo que pasó a pendiente durante esa importación; `newCount` = cuántos son; `pendingTotal` = el `total` de la consulta al terminar la importación | Ningún tipo de dudoso nuevo (devoluciones, Bizum, pagos excepcionales, movimientos repetidos) y ninguna forma de resolver: cada elemento se resuelve con lo que ya existía. No se usa la palabra `review`, que ya nombra la revisión de categorías (`pending_review`) y los avisos revisados (`reviewed`). **aviso** (`warning`) sigue siendo solo lo de la feature 48. Propuesto en `specs/72-review-after-import/decisions.md` punto 6 | 2026-12-02 (punto 6 de `specs/72-review-after-import/decisions.md`) |

## Propuestos, esperando respuesta

| Término | Qué abarcaría | Qué NO abarcaría | Por qué hace falta |
|---|---|---|---|
| **verificación** | `./init.sh`: los siete pasos que dicen si el repositorio está sano (estado, archivos del arnés, `feature_list.json`, tipos, lint y formato, tests, resumen) | La aprobación humana de un spec, que es **la puerta** | Al cerrar «puerta» sobre la aprobación del spec, `init.sh` se queda sin nombre corto y es de las cosas que más se nombran. Propuesto el 2026-09-01; **hasta que respondas se dice «`init.sh`»**, tal cual |

## Usados sin aprobar antes de que existiera esta regla

_Ya no queda ninguno._ Las siete palabras que estaban en esta lista se resolvieron
el **2026-09-01**: seis subieron a §Términos aprobados con una definición cerrada y
«protección» quedó rechazada. Se listaban aquí desde el 2026-08-30.

⚠️ **Lo que aprobar estas palabras NO significa.** No abre la puerta a inventar más:
la regla de [`../CLAUDE.md`](../CLAUDE.md) §Vocabulario sigue igual de vigente para
la siguiente palabra que a alguien le apetezca usar. Y no legaliza usarlas **con
otro significado** que el de la tabla: si hace falta nombrar algo que no encaja en
ninguna, se describe entero y se propone.

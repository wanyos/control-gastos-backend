# Roadmap — por dónde va el backend

> **Para qué sirve este archivo:** para saber en dos minutos **dónde estás**,
> **qué viene después** y **por qué en ese orden**. Es el mapa del recorrido
> completo, no el detalle de ninguna parada.
>
> **Última revisión:** 2026-11-04.

## Este documento frente a los otros cuatro

El proyecto ya tenía cuatro documentos de estado y ninguno respondía «¿por dónde
voy?». Cada uno hace una cosa distinta y por eso hacía falta un quinto:

| Documento | Responde a | Alcance temporal |
|---|---|---|
| [`docs/ideas.md`](../../docs/ideas.md) (workspace) | ¿Qué quiero que haga la app? | Producto, sin fecha |
| **`docs/roadmap.md`** (este) | **¿Por dónde voy y qué falta?** | **Todo el recorrido** |
| [`feature_list.json`](../feature_list.json) | ¿Qué hace exactamente la feature N? | Una feature |
| [`progress/current.md`](../progress/current.md) | ¿En qué quedó la última sesión? | Una sesión |
| [`progress/history.md`](../progress/history.md) | ¿Qué pasó y cuándo? | Bitácora, append-only |

**Regla de convivencia:** este archivo **no repite** el contenido de los otros,
enlaza a ellos. Si una etapa necesita más de cinco líneas aquí, es que su sitio
es el `intent` de una feature.

---

## Dónde estás ahora mismo 📍

**Revisado el 2026-12-16, con la F75 cerrada.** Las 75 features de `feature_list.json` están `done` y no hay ninguna `pending`.

- **Traer, entender y guardar (E0–E5) ✅.** Los siete bancos se leen y se importan desde Drive (BBVA, el séptimo, desde la F75); un extracto que falla no deja nada guardado (F66). Desde la F69, la importación guarda el día en que importó cada cuenta y cada producto, y `GET /api/last-imports` dice hasta qué fecha hay datos, cuándo se importó y qué tramos faltan. Desde la F70, un archivo de producto con un nombre nuevo y el banco, el tipo y el día de apertura de un producto ya guardado se rechaza en vez de crear un duplicado. Desde la F72, `GET /api/needs-attention` reúne todo lo pendiente de mirar (los siete tipos de dudoso que la app ya detectaba) y el informe de cada importación trae `needsAttention` con lo que ha pasado a pendiente en ella. Desde la F73, lo pendiente que no tiene otra forma de resolverse (compras de MyInvestor sin certeza, movimientos de depósito dudosos y tramos sin datos) se puede dar por mirado uno a uno con `POST /api/needs-attention/checks`, deja de contar como pendiente y sale aparte en `checked`; la marca se quita con `DELETE /api/needs-attention/checks/:id`.
- **Enriquecer (E6) 🟡.** Categorías (a mano, por reglas y sugeridas), traspasos y revisión están hechos. Desde la F74, `GET /api/movements/:id/similar` dice, dado un movimiento, qué otros son «de lo mismo» (los del mismo tipo cuya descripción contiene el texto que se propondría para él en una regla), sin cambiar nada; los elegidos se cambian con `PATCH /api/movements`. Falta enlazar una aportación con su producto (`Movement.productId`); la forma de pago y las notas están sin decidir.
- **Consultar (E7) ✅.** Movimientos con filtros y totales, resumen del mes, inversiones del mes, patrimonio de hoy, gasto por categoría y, desde la F67, lo que gana o pierde cada inversión (`GET /api/investments/gains`). Desde la F71, una compra de inversión en la cuenta de MyInvestor no cuenta como gasto en esas sumas, sin marcarla a mano. Sigue abierto el cabo 20: el patrimonio a una fecha pasada o como serie.
- **El frontend (E8)** avanza en su propio proyecto con 40 features `done` (contado el 2026-11-04).
- **Despliegue (E9) ⬜.** La API sigue sin autenticación y solo corre en tu máquina.

Lo que había antes en esta sección (las tandas 36–44) está en el histórico de git.

## El recorrido en etapas

Leyenda: ✅ hecho · ⏸ esperándote a ti · ⬜ sin empezar · ⚠️ hecho con deuda

| # | Etapa | Estado | Features |
|---|---|---|---|
| E0 | **Cimientos** — arranque, config, errores, tests, lint | ✅ | F1, F2, F14, **F33**, **F34**, **F51**, **F52**, **F55** |
| E1 | **El remoto** — hablar con Google Drive y organizarlo | ✅ | F3, F4 |
| E2 | **Traer los ficheros** — detectar pendientes y descargarlos | ✅ (deuda saldada por la F12) | F5 |
| E3 | **Dónde viven los datos** — el modelo y su migración | ✅ | F8, F9 |
| E4 | **Entender los ficheros** — un parser por banco, con salida común | ✅ **7 de 7 bancos**, **contrato ✅** · inventario ✅ (2026-08-17); Revolut entró con la **F46** (2026-09-15) y BBVA con la **F75** (2026-12-16) (Trade Republic entró por `.json` escrito a mano, sin parser de PDF: provisional) | F6, F7, F11, F10, F13, **F18**, **F19**, **F20**, **F46**, **F75** |
| E5 | **La importación** — del fichero parseado a la base de datos | ✅; ampliada después con los totales de la pasada (**F45**, 2026-09-11) y con lo que una importación deja sin resolver, que ya no se pierde (**F48**, 2026-09-18), y con el rechazo del segundo archivo de producto de una misma importación que declara el mismo banco, nombre y fecha que otro (**F53**, 2026-10-02), y con poder dar por revisada, con una nota, una fila que el parser no pudo leer (**F54**, 2026-10-02), y con que un extracto que falla no deje nada guardado (**F66**, 2026-11-02), y con el día de la última importación de cada cuenta y producto y la consulta de hasta qué fecha hay datos y qué tramos faltan (**F69**, 2026-11-08, `GET /api/last-imports`), y con el rechazo de un archivo de producto cuyo `name` es nuevo pero tiene el banco, el tipo y el día de apertura de un producto ya guardado (**F70**, 2026-11-10, `SAME_OPENING_PRODUCT`), y con una consulta que reúne todo lo pendiente de mirar y el apartado del informe con lo que ha pasado a pendiente en esa importación (**F72**, 2026-12-02, `GET /api/needs-attention` y `needsAttention`), y con poder dar por mirado, uno a uno, lo pendiente que no tiene otra forma de resolverse (**F73**, 2026-12-06, `POST /api/needs-attention/checks`, `DELETE /api/needs-attention/checks/:id` y el bloque `checked`) | **F12**, **F45**, **F48**, **F53**, **F54**, **F66**, **F69**, **F70**, **F72**, **F73** |
| E6 | **Enriquecer lo importado** — categoría, traspaso, aportación, confirmación | 🟡 **casi entera**: categorías a mano y confirmación ✅ (**F37**), traspasos ✅ (**F40** + **F41** + marcado manual **F44**), reglas automáticas ✅ (**F43**, 2026-09-06), y confirmar y categorizar **varios movimientos en una sola petición** ✅ (**F47**, 2026-09-18, `PATCH /api/movements`), y aplicar las reglas dice **qué movimientos categorizó** ✅ (**F56**, 2026-10-13, `categorizedMovements`), y crear o cambiar una regla **recoloca lo que quedó en `Otros gastos` / `Otros ingresos`** sin tocar lo puesto a mano ✅ (**F60**, 2026-10-18, `categorySource`), y proponer reglas y decir qué movería una antes de crearla ✅ (**F61**, 2026-10-18, `GET /api/category-rules/suggestions` y `GET /api/category-rules/preview`), y decir, dado un movimiento, qué otros son «de lo mismo» para ponerles la misma categoría ✅ (**F74**, 2026-12-16, `GET /api/movements/:id/similar`); queda solo el enlace aportación ↔ producto (`Movement.productId`, sin escritor y sin feature) | **F37**, **F40**, **F41**, **F43**, **F44**, **F47**, **F56**, **F60**, **F61**, **F74** |
| E7 | **Consultar** — filtros, saldos, totales, patrimonio | ✅ **entera** (2026-09-11): saldo real ✅ (F31), su comprobación ✅ (F32), filtros y totales ✅ (F36), resumen del dinero ✅ (**F38**, `GET /api/overview`), vista de inversiones ✅ (**F39**, 2026-09-05, `GET /api/investments/overview`); patrimonio neto total ✅ (**F42**, 2026-09-06, `GET /api/net-worth`); y los dos filtros que le faltaban al listado —por **categoría** / «sin categoría» y por **texto del concepto**— ✅ (**F47**, 2026-09-18); y en los totales un depósito solo cuenta por sus intereses ✅ (**F57**, 2026-10-16, commit `f8b2aa0`); y lo que el concepto reconoce como dinero entre cuentas propias del humano no cuenta en las sumas, y lo no claro queda dudoso ✅ (**F62**, 2026-10-20, commit `f905fdb`, tabla `OwnAccount`); y lo gastado por categoría en un mes o un año, fijo y variable, frente al periodo anterior ✅ (**F63**, 2026-10-21, commit `977d01c`, `GET /api/expenses-by-category`), que sustituye a `GET /api/recurring-expenses` (F58, F59), retirada ✅ (**F64**, 2026-10-25, commit `731414c`); y lo que gana o pierde cada inversión desde que se abrió, vivas y cerradas, con el total de las vivas ✅ (**F67**, 2026-11-04, commit `c17e578`, `GET /api/investments/gains`); y una compra de inversión en la cuenta de MyInvestor (un ETF, un ETC, un fondo, también uno que la app no ha visto nunca) no cuenta como gasto en los totales de movimientos, en Overview ni en Expenses by category, sin marcarla a mano ✅ (**F71**, 2026-11-10, campo `investmentPurchase` en `GET /api/movements`). ⚠️ Esta fila siguió diciendo «aún sin feature» cinco días después de cerrarse la F42, hasta el 2026-09-11 | **F31**, **F32**, **F36**, **F38**, **F39**, **F42**, **F47**, **F57**, **F62**, **F63**, **F64**, **F67**, **F71** |
| E8 | **Ver** — el frontend | 🟡 en marcha en su propio proyecto (40 features `done` a 2026-11-04) | otro proyecto |
| E9 | **Que esto viva en algún sitio** — despliegue y acceso | ⬜ | *sin etapa hasta hoy* |

> 🔄 **E3 y E4 se intercambiaron el 2026-08-11.** El modelo va **antes** que los
> parsers, no después: la salida del parser se deriva del modelo, así que ponerlo
> primero es lo que hace que guardar sea un mapeo directo. Y del banco **#3 en
> adelante, parser e importación son una sola feature** — ver §El eje que se
> repite.

### E0 — Cimientos ✅

Fastify + Prisma + Postgres en docker, TypeScript estricto ESM, Vitest, oxlint +
Prettier, config de entorno validada al arrancar y errores centralizados
([`src/errors/app-error.ts`](../src/errors/app-error.ts),
[`src/plugins/error-handler.ts`](../src/plugins/error-handler.ts)).

- **F14 `no-real-data`** ✅ (2026-08-12) — el repositorio deja de guardar datos
  financieros tuyos, y deja de depender de que alguien se acuerde:
  [`src/no-real-data.test.ts`](../src/no-real-data.test.ts) **falla en la suite**
  con archivo, línea y motivo si reaparece uno. El mismo escape había ocurrido
  **tres veces** (F6, F12, F13) y las tres las cazó el reviewer leyendo, nunca la
  suite, pese a estar la regla escrita en dos sitios. ADR-017.
- **F51 `no-real-data-from-db`** ✅ (2026-10-02) — la comprobación de la F14 deja de
  leer los archivos de `var/` y compara contra la base de datos. Primer paso de
  quitar `var/` entera; el segundo es la F52.
- **F52 `remove-var`** ✅ (2026-10-02) — el backend deja de usar la carpeta `var/`: la
  importación ya no deja copia en el disco y se retiran las ocho rutas que solo
  trabajaban con ella (lista en `docs/api-contract.md` §Rutas retiradas). Cierra los
  cabos 14 y 16. ADR-032.
- **F55 `db-backup`** (2026-10-02) — la base de datos tiene copia: `pnpm run db:backup`
  sube una copia completa a la carpeta `backup-control-gastos` de Drive y
  `pnpm run db:restore` la restaura en la base que se le diga. Se lanzan a mano, no
  hay ruta de la API y la copia no pasa por el disco. Cierra el cabo 6. ADR-034.
  Pasos: [`database-backup.md`](./database-backup.md). **Probada en real el
  2026-10-22**: copia y restauración en una base aparte, iguales fila a fila (cabo 6).
- **Tooling al día (2026-08-13, tarea directa):** TypeScript **7**, pnpm
  **11.21.0** y el linter cambiado de ESLint a **oxlint**, porque
  `typescript-eslint` tenía TypeScript congelado en 6.0.3. La regla que salió de
  ahí está en [`docs/stack.md`](./stack.md) §Restricciones: **ninguna herramienta
  de desarrollo bloquea una dependencia del runtime.**

### E1 — El remoto ✅

- **F3** — OAuth con refresh token, cliente de Drive expuesto como plugin
  ([`src/plugins/drive.ts`](../src/plugins/drive.ts)), comprobación bajo demanda
  en `GET /health/drive`.
- **F4** — `notas-banco/<banco>/<año>/procesados/`: crear idempotente, subir y
  mover ([`src/lib/drive-structure.ts`](../src/lib/drive-structure.ts)).
- **Tuyo, ya hecho:** la carpeta raíz la creaste a mano y el backend cuelga de
  ella por variable de entorno. Dar de alta un banco nuevo:
  [`docs/dar-de-alta-un-banco.md`](./dar-de-alta-un-banco.md).

### E2 — Traer los ficheros ✅

**F5** — `GET /api/ingestion/pending` cuenta lo pendiente sin tocarlo. La otra ruta
de la F5, que descargaba los pendientes a una carpeta del disco, **se retiró en la
F52** (2026-10-02): la descarga la hace `POST /api/import`, a memoria.

> ✅ **Deuda saldada por la F12** (2026-08-12): la ingesta **dejó de mover** archivos
> ([`ingestion.service.ts`](../src/modules/ingestion/ingestion.service.ts)), y
> mover a `procesados/` pasó a ser consecuencia de **guardar** los movimientos
> (`POST /api/import`). Un fallo de importación deja el fichero pendiente en Drive
> y se puede reintentar. La misma feature renombró el módulo y sus rutas a inglés
> (`ingesta` → `ingestion`): **breaking change** de contrato, sin consumidor.

### E3 — Dónde viven los datos ✅

- **F8** ✅ — `Account`, `Category`, `Movement` + migración aplicada. Los
  movimientos **no se crean ni se borran por API**: entran solo por importación.
- **F9** ✅ (2026-08-11) — `InvestmentProduct` + `Valuation` + la columna
  reservada `Movement.productId`. Solo esquema y migración, **estrictamente
  aditiva**: el modelo del flujo no cambió ni una línea. El patrimonio de un
  producto es `marketValue + uninvestedCash` (van aparte, confirmado).

Detalle del modelo: [`docs/data-model.md`](./data-model.md).

### E4 — Entender los ficheros 🟡

**La norma:** un parser por banco, sin excepciones, en `src/modules/<banco>/`
([`docs/conventions.md`](./conventions.md) §Parsers de banco). Un banco puede
tener varias entradas dentro de su módulo. **Lo que sí se comparte es la FORMA de
la salida**, no el código que lee el formato.

| Banco | Entradas | Estado |
|---|---|---|
| Bankinter | `.xlsx` de la cuenta | ✅ F6 + F7 (renombrado a inglés) |
| MyInvestor · extracto | CSV de la cuenta corriente | ✅ **F10 `myinvestor-statement`** (2026-08-11) — primer parser nacido ya contra el contrato. **F17** (2026-08-15) rechaza el fichero que no venga en UTF-8 y **F16** (2026-08-16) lee el **saldo de la cuenta** de una segunda línea de preámbulo `saldo;…` |
| MyInvestor · productos | un JSON por producto de inversión | ✅ **F13 `myinvestor-products`** (2026-08-12, ADR-016) — mismo módulo que el extracto, encaminado por extensión (la ruta propia que tuvo se retiró en la F52). **F15** (2026-08-13) le añadió `openedAt` **obligatorio en los cuatro tipos**. 🔴 **Sus 5 `.json` SIGUEN sin llegar a la base de datos** tras la F26, que entró solo con Trade Republic: entran en una feature hermana que reutiliza la misma vía de persistencia (ADR-026) |
| N26 | `.csv` de la cuenta (comas, con comillas) | ✅ **F18 `n26-statement`** (2026-08-18, ADR-020) — sin spec. El humano pone el IBAN y el saldo en el preámbulo con `;`, como en MyInvestor. Primer **lector de CSV entrecomillado** del repo (vive dentro del módulo) y **concepto compuesto** porque N26 no exporta ninguna columna de concepto |
| Openbank | «`.xls`» de la cuenta, que **es HTML en cp1252** | ✅ **F19 `openbank-statement`** (2026-08-19, ADR-022) — **con spec**. Se lee tal cual, sin conversión manual: lector de HTML propio **sin dependencias nuevas** y **cp1252 declarado por el parser** (la regla «siempre UTF-8» queda acotada a lo que escribe el humano). Trae el **saldo de la cuenta** en su propio preámbulo; el IBAN lo escribe el humano una vez, en un **comentario HTML** de la primera línea. ~~El saldo por movimiento existe y **no se guarda**~~ → ⛔ **revertido por la F31 `real-account-balance`** (2026-08-25, ADR-028): la quinta columna de cada fila **sí se guarda** desde entonces, en `Movement.balanceAfter`, porque es el **ancla** del saldo real de esta cuenta y tirarla obligaba a releer el fichero para saber cuánto hay. 🔴 No «restaures» el `null` del parser porque este texto dijera lo contrario hasta hoy |
| Revolut | `.csv` de la cuenta (comas) | ✅ **F46 `revolut-statement`** (2026-09-15) — sin spec. El humano pone solo el IBAN con `;`; el saldo lo trae el fichero en cada línea. Las filas `DEVUELTO` no entran. Prueba real: 35 movimientos, cuenta anclada, sin descuadres ([informe](../progress/explorations/prueba-real-revolut-2026-09-15.md)) |
| BBVA | `.xlsx` de la cuenta, tal cual se descarga | ✅ **F75 `bbva-statement`** (2026-12-16) — sin spec. El humano no escribe nada: sin IBAN (va a la única cuenta de BBVA) y con el saldo en cada línea (`Disponible`). El concepto junta `Concepto` y `Movimiento`. 🔴 El archivo tiene que empezar en un día completo ([`archivos-por-banco.md`](./archivos-por-banco.md)). Prueba real con `pnpm run parse-file`: 7 movimientos, 0 filas sin leer |
| Trade Republic | `.json` de cuenta remunerada escrito a mano (su `.pdf` se ignora) | ✅ **F20 `trade-republic-product-file`** (2026-08-19, ADR-024) — **con spec**. **No se parsea el PDF** y no hay parser de lo que emite el banco: entra como `.json` que el humano rellena cada mes, con **cuadre aritmético que rechaza** el mes que no cuadra. Formato en [`trade-republic-product-files.md`](./trade-republic-product-files.md). **Desde la F26 (2026-08-20, ADR-026) su `.json` ya no muere en un volcado: entra por `POST /api/import` y se guarda como producto con una foto por mes.** 🔴 **Provisional**: el día que esa cuenta tenga movimientos de verdad se escribe el parser del PDF ([diagnóstico](../progress/explorations/inventario-bancos-2026-08-17.md)). ⚠️ **El diagnóstico ya no es cierto** (2026-08-24): el extracto desde la apertura **sí sobrevive a la extracción de texto** y trae el saldo corriente por línea, y esa cuenta **sí tuvo movimientos** además de los intereses. Se usó una sola vez, a mano, para generar los 25 `.json` del histórico; **no se añadió parser** y la decisión del ADR-024 sigue en pie. Ver [`historico-cuentas-2026-08-24.md`](../progress/explorations/historico-cuentas-2026-08-24.md) |

**F11 `parsed-movement-contract`** ✅ (2026-08-11) — la pieza que faltaba, ya
puesta. El contrato vive en
[`src/lib/parsed-statement.ts`](../src/lib/parsed-statement.ts) y **no queda
ninguna declaración duplicada** de `ParsedMovement`, `UnparsedRow` ni
`ParsedMovementType`; Bankinter se queda solo con
`BankinterParseResult = ParsedStatement<'bankinter'>`. Lo que trajo:

- **El dato que no viene en el fichero es `null` explícito**, nunca `0` ni `''`:
  MyInvestor no trae ni saldo ni IBAN, y un cero mentiría.
- **El importe 0 sale `neutral`**, reutilizando el helper único
  [`movements.service.ts:33`](../src/modules/movements/movements.service.ts#L33).
  Cierra el cabo suelto #2.
- **`daySequence` la emite cada parser**, contando desde el más antiguo del día —
  el sentido en que exporta cada banco es conocimiento suyo, no del importador
  (Bankinter exporta `newest-first`). El design de la F8 lo predijo por escrito
  (`specs/08-data-model/design.md:584`).
- ⚠️ **Supuesto que la F12 debe conocer:** `daySequence` numera solo las filas
  parseadas, no las no reconocidas.

Decisiones en el **ADR-013** de [`docs/architecture.md`](./architecture.md).

> ~~📌 **Lo que falta antes de poder planificar los ~5 restantes:** la tabla
> «Inventario por banco» de `docs/ideas.md` sigue **vacía**.~~ ✅ **Se rellenó el
> 2026-08-17** ([`docs/ideas.md`](../../docs/ideas.md) §Inventario por banco) y
> **ya no bloquea nada**. Este párrafo siguió diciendo lo contrario hasta el
> 2026-09-01, en el mismo documento que arriba lo daba por hecho.

### E5 — La importación ✅ (**F12**, 2026-08-12)

**El eslabón que faltaba, ya puesto.** `POST /api/import` baja cada fichero
pendiente, lo parsea con el parser de su banco, **guarda sus movimientos** y solo
entonces lo mueve a `procesados/`. Lo que trajo:

1. Contrato del parser → `Movement` con la tabla de mapeo que el design de la F8
   §9 ya dejó escrita: `origin='imported'`, `status='pending_review'`, importe
   siempre positivo con el signo en `type`, y el saldo **leído, nunca inventado**.
2. **Auto-alta de cuenta desde el IBAN del fichero**; sin IBAN usa la única cuenta
   ya dada de alta de ese banco, y si hay cero o varias no importa nada y te pide
   escribir el IBAN una vez. **Nunca se crea una cuenta sin IBAN.**
3. **Dedup delegado en la base de datos** (índice único parcial con `daySequence`):
   reimportar el mismo fichero no duplica y te dice cuántos descartó.
4. **Mover a `procesados/` es consecuencia de guardar.** Cierra el cabo suelto #1.
5. **El importador no sabe de bancos:** la lista de parsers se le inyecta desde
   `app.ts`. Añadir un banco es una línea allí.
6. **`ingesta` → `ingestion`**, en código y en rutas. Cierra el cabo suelto #4.

Decisiones en el **ADR-015** de [`docs/architecture.md`](./architecture.md).

> ⚠️ **Límite que sigue vivo:** `daySequence` numera **solo las filas parseadas**
> (ADR-013). Si algún día arreglas un parser y reimportas un fichero que tenía
> líneas raras, ese día se renumera y puede aparecer algún movimiento **duplicado
> visible** de ese día — nunca una pérdida silenciosa. Riesgo aceptado por el humano el
> 2026-10-02 (cabo suelto 10).

**Orden acordado (2026-08-11):** F9 → F11 → F10 → F12. Las cuatro ✅.

**Lo que se le añadió después:**

- **F45 `import-run-totals`** (2026-09-11): el resumen de arriba de una pasada
  cuenta también los archivos de producto guardados, las cuentas ancladas y los
  saldos rellenados. Cierra los cabos 13 y 17.
- **F48 `import-warnings-persistence`** (2026-09-18): lo que una importación no
  puede resolver —las filas que el parser no pudo leer y los descuadres de
  saldo— **se guarda** con el archivo del que salió, en vez de morir en la
  respuesta. Se consulta con `GET /api/import/warnings` y un descuadre se da por
  revisado con `PATCH /api/import/warnings/balance-mismatches/:id`, con una nota.
  La importación en sí no cambia: mismos contadores y el archivo se sigue
  moviendo a `procesados/`. Decisión de fondo en el **ADR-031** (el hallazgo se
  guarda congelado, con clave natural legible, y solo lo cierra el humano), que
  deja **superada la decisión 3 del ADR-030**. Detalle:
  [`../progress/summaries/import-warnings-persistence.md`](../progress/summaries/import-warnings-persistence.md).
  Lo que **no** trae: arreglar o borrar una fila ilegible — era el cabo suelto 23,
  que cerró la F54.
- **F54 `unparsed-row-review`** (2026-10-02): una fila que el parser no pudo leer
  se puede dar por revisada, con una nota opcional, y devolver a no revisada, con
  `PATCH /api/import/warnings/unparsed-rows/:id`. Al consultar sigue saliendo,
  marcada como revisada con su nota y su fecha, y el contador de filas cuenta solo
  las que quedan sin revisar. Reimportar el archivo no le quita la marca ni la
  nota. No crea movimientos ni borra la fila. Cierra el cabo 23.

### E6 — Enriquecer lo importado 🟡

El modelo ya tiene los huecos reservados; lo que falta es **quién los llena**.
Cada línea de esta tabla es, como mínimo, una feature:

| Hueco en el modelo | Quién lo llenará | Feature |
|---|---|---|
| `Movement.categoryId` | categorización por reglas sobre `description` | ✅ F37 (a mano), F43 (reglas), F56, F60, F61, F74 |
| `Movement.transferId` | detección de las dos piernas de un traspaso | ✅ F40, F41, F44 (a mano) |
| `Movement.productId` | enlace aportación ↔ producto de inversión | ⬜ |
| `Movement.status` | pantalla de revisar y confirmar lo importado | ✅ F37, F47 (en bloque) |
| `Movement.paymentMethod`, `note` | sin decidir | ⬜ |
| `Movement.origin = manual` | sin productor a propósito (F8) | — |

### E7 — Consultar ✅ (**revisada el 2026-09-11**; queda abierto el cabo 20)

~~Hoy existen `GET /api/accounts`, `/api/categories` y `/api/movements`, y son
**listados planos: sin filtros, sin rango de fechas y sin paginación**.~~
✅ **Ya no.** La tanda 36–42 cubrió casi todo lo que pedía esta etapa; queda
media línea de filtros y el patrimonio a una fecha. Lo que había y lo que falta:

- Filtros por fecha, cuenta, categoría, forma de pago y texto del concepto.
  🟡 **A medias por la F36** (2026-09-02): `GET /api/movements` filtra por
  `accountId`, `from`, `to`, `type` y `status`, y pagina con `page`/`pageSize`.
  Los dos que faltaban —el filtro por **categoría** (y «sin categoría») y la
  **búsqueda por texto del concepto**— los añade la **F47
  `movements-review-bulk`** (2026-09-18) como `categoryId`, `uncategorized` y
  `q`, documentados en [`api-contract.md`](./api-contract.md#get-apimovements).
  Junto con el `PATCH /api/movements` en bloque de esa misma feature, **son lo
  que desbloquea la pantalla de revisión del frontend (su etapa E6) y parte de
  su vista de extracto (su etapa E7)** — parte 1 de
  `../../docs/handoff-pantalla-revision.md`. El filtro de forma de pago no tiene
  sentido pedirlo: `paymentMethod` se quedó sin fuente al descartar el Excel
  (ver `../../docs/ideas.md` §6).
- ~~Saldo por cuenta (del `balanceAfter` del movimiento más reciente).~~
  ✅ **hecho por la F31** (2026-08-26). Y la descripción de arriba se quedó corta:
  el saldo **no** es el `balanceAfter` más reciente a secas, sino el importe del
  punto de anclaje **más el neto de lo estrictamente posterior** — porque un
  extracto puede ir con retraso y el archivo no siempre es lo último. Donde el
  archivo trae saldo por línea, ese sigue mandando: la precedencia **no** se
  invirtió. ✅ Y desde la **F32** (2026-08-30) la importación **comprueba** que ese
  número cuadra y escribe los descuadres en su informe.
- ~~Totales del mes **excluyendo los movimientos con `transferId`**.~~
  ✅ **hecho por la F36 y la F38** (2026-09-02 y 2026-09-05): `computeTotals`
  excluye `transferId` y `productId`, y `GET /api/overview` da el mes.
- Patrimonio en una fecha (`marketValue + uninvestedCash` por producto).
  🟡 **A medias por la F42** (2026-09-06): `GET /api/net-worth` responde el
  patrimonio **de hoy**, sin parámetros y a propósito. **Falta la misma consulta
  a una fecha pasada y como serie** — ver el cabo suelto 20, que es lo que
  bloquea dos bloques de la primera vista del frontend.

### E8 — Ver: el frontend 🟡

Otro proyecto y **otra sesión** (regla de oro del workspace: backend primero,
frontend después). A 2026-11-04 tiene 40 features `done`; su estado vive en su
propio harness.

**Hecho en el frontend (F72 del backend → su F43, 2026-12-05, commit `3e55d39`):**
usa `GET /api/needs-attention` y el bloque `needsAttention` del informe de
`POST /api/import`.

**Hecho en el frontend (F73 del backend → su F44, commit `52472b0`):** dar por
mirado un elemento de lo pendiente y quitar la marca, con
`POST /api/needs-attention/checks`, `DELETE /api/needs-attention/checks/:id` y el
bloque `checked` de `GET /api/needs-attention`.

**Pendiente fuera de este proyecto (2026-11-10, F71):** una sesión del frontend
puede leer el campo `investmentPurchase` que cada movimiento trae ya en
`GET /api/movements` (`null`, `{ "certain": true }` o `{ "certain": false }`;
ver [`api-contract.md`](./api-contract.md#get-apimovements)). Los totales ya
dejan fuera esas compras sin que el frontend haga nada.

**Pendiente fuera de este proyecto (2026-12-16, F74):** una sesión del frontend
puede usar `GET /api/movements/:id/similar` para, al poner una categoría a un
movimiento, preguntar si se pone también a los demás que son de lo mismo: la
respuesta trae `matchText` y la lista `movements`, cada uno con su categoría y
`categorySource`; si la lista viene vacía, no hay pregunta. Para cambiar los
elegidos se usa `PATCH /api/movements` (hasta 200 por petición). El humano
eligió que al decir sí **solo se cambien los que ya hay, sin crear regla**
(punto 3 de `specs/74-categorize-similar/decisions.md`). Qué sale marcado de
entrada lo decide el frontend; la hoja propone todo menos lo puesto a mano.

**Pendiente fuera de este proyecto (2026-12-16, F75):** una sesión del frontend
añade el nombre visible «BBVA» para el banco `bbva` en su `src/shared/banks.ts`.


**2026-09-11 — por dónde arranca el frontend (decidido en una sesión de nivel
workspace).** La primera pantalla es **Patrimonio**, y consume
[`GET /api/net-worth`](./api-contract.md#get-apinet-worth). En desarrollo el
frontend no llama al backend directamente: lo hace **a través del proxy de su
servidor de desarrollo (Vite)**, porque el backend **no tiene CORS** y se
decidió no ponérselo ahora. CORS de verdad se decide en la **E9**, cuando haya
despliegue. **Aquí no se toca código por esto.** El primer corte de la pantalla
usa solo lo que `GET /api/net-worth` ya devuelve: la cifra total, el reparto por
naturaleza y por banco, el detalle por banco y producto, y los avisos de
`investments.issues`. La cascada y la evolución del patrimonio **no caben
todavía**: necesitan patrimonio a una fecha o como serie histórica, que hoy no
existe — cabo suelto **20**.

### E9 — Que esto viva en algún sitio ⬜

**Ninguna etapa lo cubría hasta hoy.** La app es web y se usa desde varios
ordenadores, así que en algún momento deja de ser `localhost`. Cuando eso pase
hará falta decidir: dónde corre, cómo se accede (hoy **la API no tiene
autenticación de ningún tipo**), dónde vive Postgres y qué se hace con el
refresh token de Drive fuera de tu máquina. No es urgente; es que no estaba.

---

## El eje que la lista de features esconde: **por cada banco**

La lista de features es plana y hace parecer que «los parsers» son un paso. No
lo son: son **un paso que se repite ~7 veces**, y cada repetición arrastra tres
cosas fuera del código.

Por cada banco nuevo:

1. Su carpeta en Drive ([`docs/dar-de-alta-un-banco.md`](./dar-de-alta-un-banco.md)) — **tú**.
2. Una muestra real del fichero delante — **tú** (sin ella no se escribe el spec:
   `proceso/specs.md` del plugin `harness`, §Regla 4). Desde la F52 las muestras **no se guardan
   en ninguna carpeta del proyecto**: están en tu Drive, y para pasar una por un
   parser nuevo se usa `pnpm run parse-file <banco> <ruta-del-archivo>`.
3. Su módulo `src/modules/<banco>/`, que emite el contrato común — **una feature**.
4. Su cuenta en la base de datos: automática si el extracto trae IBAN, **a mano
   si no** (le pasa a MyInvestor).

### Del banco #3 en adelante: **parsear e importar son la misma feature**

Los dos primeros bancos se hicieron en pasos separados (leer → parsear →
guardar) y **estuvo bien**: la F5 puso el fichero real delante y por eso la F6
salió a la primera, en vez de reescribirse dos veces como pasó cuando se redactó
sobre un formato supuesto (`proceso/specs.md` del plugin `harness`, §Regla 4).

Pero eso era **coste de arranque, y ya está pagado.** La fontanería (F3, F4, F5)
es agnóstica del banco, el modelo existe (F8) y a partir de F11 hay un contrato
al que adaptarse. Del tercer banco en adelante no se aprende nada separándolo:
**una feature = su parser + su alta en el importador.**

> ⚠️ **Juntar la feature no es juntar los pasos.** El fichero conservado en
> `procesados/` sigue siendo lo que te deja **volver a importar cuando mejores el
> parser** sin volver a bajar nada del banco: lo devuelves a mano a la carpeta del
> año. La copia cruda en el disco que acompañaba a ese fichero se quitó en la F52.
> Conservar el original está decidido en [`docs/ideas.md`](../../docs/ideas.md) y no
> cambia.

### Por qué el contrato común no contradice «un parser por banco»

La norma prohíbe compartir el **parser** —el código que lee el formato— porque el
formato de cada banco cambia sin avisar y un parser compartido convierte el
cambio de uno en una regresión para todos. Compartir el **tipo de salida** es lo
contrario: es la interfaz estable contra la que cada banco se adapta por su
cuenta, y es lo que permite que el importador no sepa de bancos.

Y el contrato **no es el modelo de la base de datos**, aunque se derive de él:

| Contrato del parser | `Movement` en la BD |
|---|---|
| `amount` con signo | `amount` positivo + `type` |
| `accountIban` (texto, opcional) | `accountId` (clave foránea; la cuenta puede no existir) |
| `balance` opcional | `balanceAfter` (MyInvestor no lo trae) |
| `unparsedRows` | no existe en la BD |
| — | `origin`, `status`, `transferId` (los fija el importador) |

Que `accountIban` y `balance` sean opcionales es justo **lo que MyInvestor
descubrió**: por eso el contrato se escribe ahora, que es la primera vez que hay
muestras reales de dos bancos delante.

---

## Cabos sueltos con dueño

Cosas que están mal a propósito y **dónde se arreglan**. Si una de estas no
tiene etapa, es que se va a perder.

| # | Cabo suelto | Lo resuelve |
|---|---|---|
| ~~1~~ | ~~«Procesado» significa «descargado», no «guardado»~~ | ✅ **cerrado por la F12** (2026-08-12): mover a `procesados/` es consecuencia de guardar, y `POST /api/ingestion/process` ya no mueve |
| ~~2~~ | ~~Importe 0: el parser de Bankinter lo trata como `income`~~ | ✅ **cerrado por la F11** (2026-08-11): sale `neutral` |
| ~~7~~ | ~~`ParsedMovement` vive dentro de `bankinter/`; `deriveMovementTypeFromAmount` reimplementado~~ | ✅ **cerrado por la F11**: contrato en [`src/lib/parsed-statement.ts`](../src/lib/parsed-statement.ts), helper único |
| ~~8~~ | ~~`computeTotals` **no excluye** `productId != null`~~ | ✅ **ya estaba cerrado por la F36** y esta tabla no se enteró: la exclusión existe en `computeTotals` junto a la de `transferId` (comprobado el 2026-09-05 por la F38 leyendo la función y ejecutando sus tests, [movements.service.ts:335](../src/modules/movements/movements.service.ts#L335)) |
| ~~9~~ | ~~`InvestmentProduct.openedAt` nace **sin escritor previsto**~~ | ✅ **cerrado del todo por la F26** (2026-08-20): la F15 puso la fecha en el JSON y la F26 le puso el escritor — `persistSavingsSnapshot` la guarda en la columna. Para los productos de MyInvestor sigue pendiente su feature hermana |
| ~~11~~ | ~~Lo que el humano deja en Drive **no llega a la base de datos**: los `.json` de producto morían en `var/parsed/`~~ | ✅ **cerrado del todo**: para Trade Republic por la **F26** (2026-08-20, ADR-026) y para los 5 `.json` de MyInvestor por la **F29** (2026-08-21). Los dos entran por `POST /api/import` y se guardan como `InvestmentProduct` (+ `SavingsSnapshot` o `Valuation`); sus dos parsers están en el registro de productos de [`src/app.ts`](../src/app.ts). ⚠️ Esta fila siguió diciendo «sigue abierto para MyInvestor» **diez días después de cerrarse**, hasta el 2026-09-01 |
| ~~12~~ | ~~**Nada LEE la capa de inversiones.**~~ | ✅ **cerrado por la F39** (2026-09-05): `GET /api/investments/overview` lee productos, valoraciones y los intereses de la cuenta remunerada. La consulta de **patrimonio neto total** sigue sin existir, a propósito (fuera del alcance de la F39); anotada en la fila E7 |
| ~~13~~ | ~~**Los contadores de `POST /api/import` cuentan movimientos, no productos.** Un archivo de producto que ha entrado bien sale con `status: "imported"` y su `product`/`snapshot` creados, pero el resumen de arriba dice `importedCount: 0`~~ | ✅ **cerrado por la F45** (2026-09-11): `importedProductCount` en la raíz de `POST /api/import` y `POST /api/import/local` cuenta los archivos de producto guardados; `importedCount` sigue contando solo movimientos. Encontrado en la **prueba real de la F26** ([informe](../progress/explorations/prueba-real-cuenta-remunerada-2026-08-20.md)) |
| ~~14~~ | ~~**Los dos inquilinos de `var/drive-read/` no saben volver a Drive.** Esa carpeta es una **caché**: la importación no la necesita (descarga a memoria, escribe la copia y parsea el buffer), pero **el ensayo** (`POST /api/parser/<banco>`) y **la reimportación local** (`POST /api/import/local`, F25) leen SOLO de ella. En producción la caché es efímera —se pierde en cada despliegue— y los dos dejan de funcionar en cuanto no está. El almacén duradero ya existe y es Drive: los ficheros ya importados viven en `procesados/`, que **hoy no lee ningún endpoint**. Anotado el 2026-08-22 a petición del humano, «para que no se me olvide», con la decisión explícita de **no construirlo todavía**: la forma del arreglo depende de cómo se despliegue y de si esas dos rutas tienen sentido en producción~~ | ✅ **cerrado por la F52** (2026-10-02): la carpeta deja de usarse y las rutas que solo leían de ella se retiran (ADR-032). Reimportar un archivo que ya está en `procesados/` es devolverlo a mano a la carpeta del año en Drive |
| ~~3~~ | ~~Todo lo importado nace `pending_review` y **nada lo pasa a `confirmed`**~~ | ✅ **cerrado por la F37** (2026-09-02): `PATCH /api/movements/:id` cambia `status` en los dos sentidos |
| ~~4~~ | ~~`src/modules/ingesta/` y `/api/ingesta/*` están en español~~ | ✅ **cerrado por la F12** (2026-08-12): `src/modules/ingestion/` y `/api/ingestion/*`; las rutas viejas responden 404 |
| 10 | `daySequence` numera solo las filas parseadas: reimportar un fichero tras arreglar su parser puede renumerar ese día y dejar duplicados **visibles** | **riesgo aceptado por el humano el 2026-10-02**, sin tocar código: «es un riesgo mínimo, quizás para más adelante si veo que es más de lo que pienso». Solo pasa si coinciden una fila que el parser no pudo leer, un arreglo del parser y la reimportación de ese archivo. Se reabre si llega a pasar. **Ampliado el 2026-12-16 (F75), para BBVA:** comprobado con datos inventados en una base desechable que un `.xlsx` de BBVA que empieza a mitad de un día duplica los movimientos de ese día que también trae otro archivo con el día entero (de 5 movimientos reales quedaron 7 guardados, en los dos órdenes de importación); si lo incompleto es el día más reciente, no duplica. No se añadió código: [`archivos-por-banco.md`](./archivos-por-banco.md) pide que el archivo de BBVA empiece en un día completo |
| ~~15~~ | ~~**`bankinter.routes.test.ts` es el único banco que NO comprueba que su ruta esté registrada en la app real.** Encontrado en la **F33** (2026-08-26) al arreglar el test hermano de Trade Republic~~ | ✅ **cerrado el 2026-09-11** (commit 83dc791, sin feature): el test comprueba con `hasRoute` que `POST /api/parser/bankinter` está registrada en la app real, como los otros bancos |
| ~~16~~ | ~~**El valor por defecto que apunta a `var/` vive en seis módulos de rutas.** Mientras exista, un test que olvide inyectar directorios cae en los datos reales del humano — que es exactamente lo que pasó y originó la F33. La red que puso la F33 lo **caza**, pero no lo **impide**. Pasar esos valores por defecto a inyectarse desde `src/app.ts` haría que un test no pudiera caer en `var/` ni queriendo. Es un cambio de firma en seis módulos~~ | ✅ **cerrado por la F52** (2026-10-02): ya no existe ningún valor por defecto que apunte a `var/`; las rutas que lo tenían se retiraron y un guardián de `src/architecture.test.ts` pone la suite roja si el código vuelve a nombrar la carpeta (ADR-032) |
| ~~18~~ | ~~`./init.sh` no ejecuta `format:check`~~ | ✅ **cerrado el 2026-09-01**, y era peor de lo escrito: **tampoco ejecutaba el linter**. Ahora hay un **paso 5, «Lint y formato»**, que corre `pnpm run lint` y `pnpm run format:check` y **pone la pasada en rojo** — comprobado metiendo un archivo mal formateado a propósito, no deducido. Va después de la salida del modo `--fast` para no cargar el ciclo corto del hook. ⚠️ **Y la última frase de este cabo era falsa**: `scripts/bankinter-pdf-a-xlsx.mjs` **no** incumple el estándar en `HEAD` (`prettier --check` lo da por bueno tal y como está commiteado; le quedan 5 líneas de más de 100 columnas, pero son cadenas y comentarios que el formateador no puede partir, y el formateador es quien hace cumplir la regla). Lo que fallaba era **la copia del árbol de trabajo, con finales de línea CRLF** — exactamente el caso que `.gitattributes` describe en su propio comentario. Se normalizó al vuelo y el commit no cambia ni un byte de ese archivo |
| ~~17~~ | ~~**Los contadores de `POST /api/import` no distinguen anclaje ni relleno en el total del run.** La F31 añadió `anchored` y `balancesFilled` por archivo, pero `ImportRunResult` no los agrega~~ | ✅ **cerrado por la F45** (2026-09-11), con el cabo 13: `anchoredCount` (archivos con `anchored: true`) y `balanceFilledCount` (suma de `balancesFilled`) en la raíz de las dos vías, y la nota del contrato que decía que no había total se sustituyó por su descripción |
| ~~5~~ | ~~El histórico del Excel de años~~ | ✅ **descartado (2026-08-22, reafirmado el 2026-08-23)**, ver `../../docs/ideas.md` §6. El vacío se llena con extractos de los bancos de varios años atrás, no con el Excel: una sola fuente, sin solape ni duplicados incasables |
| ~~6~~ | ~~La base de datos no tiene copia de seguridad; el crudo de Drive te salva los movimientos, **no** las categorías, alias ni `initialBalance`~~ | ✅ **cerrado por la F55** (2026-10-02): `pnpm run db:backup` sube una copia completa de la base a la carpeta `backup-control-gastos` de Drive y `pnpm run db:restore` la restaura (ADR-034, pasos en [`database-backup.md`](./database-backup.md)). La copia se hace a mano, cuando tú la lanzas; el `.env` no va en ella. **Probada en real el 2026-10-22**: seis copias en el Drive del humano (del 2 al 22 de octubre) y la de ese día restaurada en una base aparte con las 12 tablas de datos iguales fila a fila a `gastos` (`_prisma_migrations` 15 frente a 16: la migración de la F63 se aplicó después de la copia) |
| ~~19~~ | ~~**`src/modules/net-worth/` no está en la lista de árbol esperado de `src/architecture.test.ts`.** Encontrado por el reviewer de la F42 (2026-09-06)~~ | ✅ **cerrado el 2026-09-11** (commit 83dc791, sin feature): los cinco archivos del módulo están en la lista de árbol esperado |
| 20 | **`GET /api/net-worth` solo sabe decir el patrimonio de hoy.** No acepta fecha (`?asOf=`) ni devuelve una serie histórica, y las `Valuation`/`SavingsSnapshot` que necesitaría ya están en la base de datos. Eso deja fuera dos bloques de la pantalla de Patrimonio del frontend: **la cascada** (de qué se compone el cambio) y **la evolución** (cómo se movió el total mes a mes). Anotado el 2026-09-11 al decidir por dónde arranca el frontend (E8), con la decisión explícita de **no construirlo todavía**: la forma del parámetro y de la respuesta depende de qué necesite exactamente la vista | **sin abrir, hasta que el frontend lo pida** |
| ~~21~~ | ~~**Dos archivos de producto de la misma pasada pueden pisarse la foto sin que nada avise.** El producto se identifica por `(bank, name)` y la foto por `(productId, date)`, las dos claves salen del **contenido** del archivo, y el importador no comprueba si dos archivos de la misma pasada escriben la misma. Pasó en real el 2026-09-12: dos `.json` de MyInvestor llevaban el mismo `name`, el segundo sobrescribió la valoración del primero y los **dos** salieron `status: "imported"` sumando a `importedProductCount`; el dato del primero se perdió y el informe salió en verde ([prueba real](../progress/explorations/prueba-real-importacion-2026-09-12.md)). El contrato ya rechaza un `name` que existe con **otro** `type`; esto es el hueco de al lado. Hay que decidir si el aviso va en el informe del run o si es un rechazo. Y hay un agujero hermano: **no existe endpoint para borrar un producto ni una valoración**, así que deshacerlo exigió tocar la base de datos a mano~~ | ✅ **cerrado por la F53** (2026-10-02): dentro de una misma llamada a `POST /api/import`, el segundo archivo de producto que declara el mismo banco, `name` y `date` que otro ya guardado se rechaza con `DUPLICATE_PRODUCT_FILE`: no se guarda nada de él, no se mueve a `procesados/` y el informe nombra el otro archivo (ADR-033). Entre importaciones sigue sustituyendo. Borrar un producto o un valor desde la API sigue abierto: es el cabo 24 |
| 22 | **`exceljs` pesa 23 MB, no saca versión estable desde octubre de 2023 y trae 7 de los 8 avisos de subdependencias obsoletas de cada instalación.** Solo lo usan el parser de Bankinter (lee el `.xlsx`), su fixture de tests (escribe uno inventado) y dos scripts de un solo uso. Candidato revisado el 2026-09-13: `read-excel-file` (2,4 MB, actualizado en agosto de 2026) y `write-excel-file` para la fixture. **No es un cambio de una línea**: devuelven las celdas con otra forma, así que toca el parser y pide prueba real con un extracto de Bankinter de verdad. No se ha comprobado que lea bien esos archivos | **aparcado por el humano el 2026-10-02**: «el día que falle esa librería hacemos el cambio». No se toca mientras `exceljs` funcione |
| ~~23~~ | ~~**Una fila que el parser no sabe leer no se puede arreglar ni borrar.** Con la F48 esas filas quedan guardadas y se pueden consultar, pero ahí se acaba: no hay forma de meter a mano el movimiento que representan (el hecho bancario es de solo lectura, sin `POST` ni `DELETE` de movimientos) ni de descartar la fila cuando no importa. Anotado el 2026-09-17 al dictar la F48, con la decisión explícita del humano de dejarlo para después: «más adelante poder arreglarlas o borrarlas, para ello deberemos crear mecanismos que ahora no tenemos»~~ | ✅ **cerrado por la F54** (2026-10-02): la fila se puede dar por revisada, con una nota, por `PATCH /api/import/warnings/unparsed-rows/:id`, y quitarle esa marca; sigue saliendo en `GET /api/import/warnings`, marcada, y no se borra. Crear a mano el movimiento que la fila representa quedó **descartado por el humano** ese mismo día: «si en el futuro noto que es un problema ya haremos algo» |
| 24 | **No se puede borrar un producto de inversión ni uno de sus valores desde la API.** Si un archivo de producto entra con un dato equivocado, deshacerlo exige tocar la base de datos a mano; pasó el 2026-09-12. Separado del cabo 21 el 2026-10-02 por decisión del humano: «lo de borrar lo dejamos para otra feature, pero que no se pierda esta idea» | **sin abrir**, aparcado por el humano el 2026-10-02: «el día que esto sea un problema lo retomamos». El caso que lo originó ya lo impide la F53, y desde la F55 hay copia de seguridad antes de tocar la base a mano |
| ~~26~~ | ~~**`importStatement` no va en una transacción.** Si falla `persistImportWarnings` o la comprobación de saldo después de `persistMovements`, los movimientos (y la cuenta, si se acababa de crear) ya están guardados y el archivo sale `failed` sin moverse. Reintentar es seguro (índice de duplicados; los avisos se reescriben), así que el impacto es bajo. Envolverlo exige que ocho funciones acepten el cliente de transacción y que `anchorAccountIfMissing` deje de abrir la suya propia. Encontrado el 2026-10-16 en una revisión; no se arregló ese día para no tocar el camino crítico sin prueba real~~ | ✅ **cerrado por la F66 `import-statement-all-or-nothing`** (2026-11-02, commit `8dde37d`): cada extracto se guarda en una transacción por archivo y si algo falla no queda nada de él. Al mirarlo, eran **nueve** funciones, no ocho, y la que abría su propia transacción era `persistImportWarnings`, no `anchorAccountIfMissing`. ADR-042 |
| ~~27~~ | ~~**Dependencias con avisos de `pnpm audit --prod`**, todos en dependencias de otras. El 2026-10-16 eran 16 high y 8 moderate. El 2026-10-28, antes de subir dependencias, 34 (16 high, 13 moderate, 5 low); después de subir fastify 5.12.7, @prisma/client 7.10.1 y @googleapis/drive 27.0.0, **30 (14 high, 12 moderate, 4 low)**. Desaparecen los de `mysql2` y `deepmerge-ts` (@prisma/client) y el low de `fastify`. Quedan: `fast-uri` 3.1.5 y 4.1.2 (20 avisos; lo traen fastify y prisma vía `ajv`), `brace-expansion` 1.1.18 y 2.1.4 (6) y `uuid` 8.3.2 (1), los dos de exceljs (cabo 22), y `qs` 6.15.3 (3; @googleapis/drive vía `googleapis-common`). Las versiones que quedan son las que fija el lockfile para esas dependencias de otras; subirlas no entraba en el cambio del 2026-10-28 y no se ha probado si las versiones corregidas caben en los rangos que piden fastify, prisma, exceljs y googleapis-common. Ninguno en código que corra con datos de fuera. Detalle en [el informe](../progress/implementations/dependency-upgrade-2026-10.md). El 2026-11-04 eran **31 (14 high, 13 moderate, 4 low)**: los de antes más 1 moderate de `minimatch` (también de exceljs). Ese día se subió `brace-expansion` a 1.1.21 y 2.1.7 dentro del rango que ya pide `minimatch` (`pnpm update brace-expansion`; solo cambia `pnpm-lock.yaml`), y quedan **25 (10 high, 11 moderate, 4 low)**: `fast-uri` 20, `qs` 3, `uuid` 1 y `minimatch` 1. El mismo día se subió `fast-uri` a 3.1.9 y 4.2.3 dentro del rango que ya piden fastify y AJV (`pnpm update fast-uri`; solo cambia `pnpm-lock.yaml`), y quedan **5 (5 moderate)**: `qs` 3, `uuid` 1 y `minimatch` 1. El 2026-11-06, antes de tocar nada más, `minimatch` ya no salía en `pnpm audit` con las mismas versiones (por qué, no comprobado), y se subió `qs` a 6.17.1 dentro del rango que pide `googleapis-common` (`pnpm update qs`; solo cambia `pnpm-lock.yaml`), probado contra Drive real con `GET /health/drive` y `pnpm run db:backup`: queda **1 (moderate)**, `uuid` (de exceljs). Análisis de los cinco en [la exploración](../progress/explorations/audit-2026-11-04.md) y lo hecho en [el informe](../progress/implementations/audit-2026-11-04.md)~~ | ✅ **cerrado el 2026-11-06**: `brace-expansion` y `fast-uri` resueltos el 2026-11-04, `qs` el 2026-11-06 (falta que el humano pruebe una ingesta: ver «Deberes tuyos»). `uuid` queda como **riesgo aceptado por el humano** el 2026-11-06 («déjalo como está»): solo lo trae exceljs, que usa `v4()` sin buffer y el aviso es de `v3`/`v5`/`v6` (comprobado leyendo el código de exceljs, no ejecutándolo); la versión corregida (11.1.1) está fuera del rango que pide exceljs y solo entraría forzándola en `pnpm-workspace.yaml`. Desaparece si se cambia exceljs (cabo 22). Se reabre si el humano lo pide |
| 28 | **`GET /api/recurring-expenses` mete en «a personas» las transferencias y bizum a empresas.** La F58 manda a ese grupo todo gasto cuyo concepto lleve «transferencia» o «bizum», y el banco escribe igual los pagos a un taller o a una tienda. Con los datos reales del humano, el grupo sale inflado en varios cientos de euros al mes. Hoy la única salida es `excludedFromTotals`, que los saca de todas las sumas, y son gasto real. Propuesta (de una sesión del frontend, 2026-10-17): si el humano le ha puesto a una transferencia una categoría propia, va al gasto variable con esa categoría, y a «a personas» solo las que no la tengan. Falta concretar qué cuenta como «categoría propia», porque desde el 2026-10-16 todo movimiento tiene alguna (la genérica cuando ninguna regla lo reconoce). Después, una frase en el frontend | ✅ **cerrado el 2026-10-17 por la F59 `recurring-people-by-category`**: se quedan en «a personas» las transferencias sin categoría o con `Otros gastos` o `Transferencias a personas` (elección del humano); con cualquier otra categoría van al gasto variable de esa categoría y siguen en el total (puede moverse un céntimo por redondeo, aceptado por el humano). Commit `eebba15`. Falta la frase en el frontend → [resumen](../progress/summaries/recurring-people-by-category.md) |
| ~~29~~ | ~~**Retirar `GET /api/recurring-expenses`.** La sustituye `GET /api/expenses-by-category` (F63, 2026-10-21). Por decisión del humano en la hoja de la F63 (punto 1), la ruta vieja **sigue respondiendo igual** mientras la sección Recurrentes del frontend la use. Cuando la sesión del frontend tenga la vista nueva y quite Recurrentes, una feature del backend retira la ruta: el módulo `src/modules/recurring-expenses/` con sus tests, su registro en `src/app.ts`, su sección de `docs/api-contract.md` (pasa a «Rutas retiradas»), su fila del `README.md` y sus menciones en el resto de documentos. ADR-041~~ | ✅ **cerrado el 2026-10-25 por la F64 `retire-recurring-expenses`**: `GET /api/recurring-expenses` responde 404, el módulo `src/modules/recurring-expenses/` ya no existe, su sección del contrato pasó a «Rutas retiradas» y el README, ADR-037, ADR-040 y ADR-041 lo dicen. Se abrió cuando la feature 37 del frontend quitó `Monthly cost` (2026-10-25). Commit `731414c` |
| ~~30~~ | ~~**`GET /api/expenses-by-category` acepta el año `0000`.** `year=0000` y `month=0000-01` pasan la validación de parámetros, y `resolvePeriods` les calcula un periodo comparado con fechas mal formadas (el año anterior a `0000`). Encontrado por el reviewer de la F63 el 2026-10-21, comprobado llamando a la función; **por HTTP no comprobado** (qué responde la ruta con esos valores). No afecta a ningún año real~~ | ✅ **cerrado por la F65 `expenses-by-category-reject-year-zero`** (2026-11-02). Al probarlo por HTTP salió más: `year=0001` y cualquier `month` con año por debajo de 1000 respondían **500**, por `resolvePeriods` (el año del periodo comparado salía sin ceros delante, o caía en el año `0000`, que Postgres rechaza). Decisión del humano: `year` y `month` solo aceptan años **desde el 2000**; lo anterior, `0000` incluido, se rechaza en el schema de la ruta con `400 VALIDATION_ERROR`, así que esos años ya no llegan a `resolvePeriods`, que no cambia |
| 31 | **Un ingreso que llega en un mes distinto del que paga cuenta en el mes de la fecha del banco.** Las sumas de cada mes (`GET /api/overview`, y lo que enseña `Overview` en el frontend: entrada, ahorro, tasa de ahorro y si fue un mes normal) usan la fecha del banco y no saben a qué mes pertenece un ingreso. Ya pasó con los 350 € mensuales (`Pensión`): el 1 y el 30 de junio de 2026 caen los dos en junio y mayo queda sin ninguno. La nómina de la EMT no lo ha hecho nunca: de enero de 2024 a septiembre de 2026 llegó siempre entre el 26 y el 31 (comprobado en la base el 2026-10-29). No afecta a la suma de un año ni de varios meses, ni al gasto por categoría | **riesgo aceptado por el humano el 2026-10-29**, sin código: «de momento lo dejamos así». Se reabre si él lo pide |
| 32 | **Los tests de copias de seguridad hacen más lentas las pasadas de `./init.sh`.** `src/modules/backup/backup.service.test.ts` crea y borra unas 12 bases de prueba en cada pasada, y cada borrado obliga a PostgreSQL a escribir en disco todo lo pendiente; con eso y la carga de la máquina, una pasada de los tests tarda entre unos 25 s y unos 70 s (medido el 2026-11-04 en [la investigación](../progress/explorations/init-intermitente-2026-11-04.md)). Ya no da rojos: el cierre de ese archivo tiene 60 s desde el 2026-11-05. Reducirlo pediría que esos tests usen menos bases distintas, en un archivo de tests grande, y no se ha medido cuánto se ganaría | **aceptado por el humano el 2026-11-06**, sin código: «si esos test tardan más o menos un minuto o algo más, se pueden dejar como están». Se reabre si él lo pide |
| 33 | **`GET /api/net-worth` no dice desde cuándo hay dato de cada producto.** Lo pidió el frontend el 2026-11-06 como opcional (su cabo 4): la fecha del primer dato de cada producto, para un detalle de la ficha de Net Worth | **aparcado por el humano el 2026-11-06**, junto con el cabo 20 y las etapas sin empezar. Se abre si él lo pide |
| 34 | **`pnpm audit --prod` da un aviso de nivel alto en `effect` 3.20.0 que no se puede quitar sin forzarlo.** Llega por `@prisma/client` → `prisma` → `@prisma/config`, y `@prisma/config` 7.10.1 (la de la última prisma 7) pide `effect` 3.20.0 exacta; la corregida es la 3.22.1. En el código del proyecto solo lo usa `prisma.config.ts`, que lee el programa de línea de comandos de prisma (`generate`, `migrate`). Comprobado el 2026-11-21 registrando los módulos que carga Node: al importar `src/app.ts` y crear el cliente de la base no se carga `effect`; **no comprobado** que ninguna consulta del servidor lo cargue más tarde. Encontrado en la actualización de dependencias del 2026-11-21 ([informe](../progress/implementations/dependency-upgrade-2026-11.md), [revisión](../progress/reviews/dependency-upgrade-2026-11.md)) | **sin forzar, por decisión del humano el 2026-11-21.** Se cierra cuando prisma publique una 7.x que pida `effect` 3.22.1 o posterior, o al pasar a la 8 estable: mirar `pnpm audit --prod` en la siguiente actualización de dependencias |
| 35 | **`scripts/get-drive-refresh-token.mjs` escucha en todas las interfaces de red mientras está en marcha.** En la línea 78, `server.listen(port, …)` no indica dirección, así que el puerto 5555 queda abierto a la red local y no solo a este ordenador. Solo pasa al pedir un token nuevo de Drive. Se corrige pasando la dirección a `listen`. Encontrado por el reviewer el 2026-12-17 ([revisión](../progress/reviews/postgres-only-localhost.md)) | sin dueño |
| ~~25~~ | ~~**La consulta que elige el movimiento del que sale el saldo de una cuenta ordena sin último criterio.** `src/modules/accounts/accounts.service.ts:121` y `:140` piden, dentro de una cuenta, el movimiento con `balanceAfter` más reciente por `bookingDate desc, daySequence desc` y `take: 1`, sin `id` y sin decir dónde van los `daySequence` nulos; la comparación en memoria `byMostRecent` de `movements.service.ts` tiene el mismo hueco. El esquema no impide que dos movimientos de una cuenta compartan fecha y `daySequence` (leído en `prisma/schema.prisma` y en la migración `20260806191700_data_model` el 2026-10-04). **Comprobado el 2026-10-05 con una consulta de solo lectura sobre la base `gastos`: hoy no hay ningún caso.** De 1.607 movimientos, ningún grupo de cuenta, fecha y `daySequence` tiene más de una fila y ninguno tiene `daySequence` nulo. Vale para los datos de ese día, no para los que entren después. Encontrado al arreglar el orden de `GET /api/movements` (`progress/implementations/movements-stable-order.md` §Punto 6)~~ | ✅ **cerrado el 2026-10-16**, sin feature: la consulta de `listAccounts` y `getAccountById` ordena por `bookingDate desc, daySequence desc` (los nulos al final) **e `id desc`**, y `isAfter` —la única comparación de recencia del módulo de movimientos, con la que `byMostRecent` ordena en memoria— desempata por `id` cuando los dos puntos lo traen (el ancla guardada en la cuenta no tiene id y sigue empatando). Con empate completo, da el saldo la fila de id más alto y las otras dos de ese día no se suman encima. Tests de empate en `accounts.test.ts` y `movements.test.ts` |

> **Sobre el 6:** volver a parsear desde Drive te reconstruye lo importado, pero
> solo si el importador de la E5 es determinista y re-ejecutable. Merece la pena
> exigírselo en su `intent`.

---

## Deberes tuyos pendientes (no son código)

- ~~**Aplicar a tu base la migración de la F73 `needs-attention-checked`**~~ ✅ **hecho el
  2026-12-07** por el humano, con `pnpm run prisma:migrate` (`prisma migrate dev`): la
  migración de la F73 se aplicó, pero el comando creó y trató de aplicar otra,
  `20261207185426`, que quitaba algo a la columna calculada `descriptionSearch` (F47) y
  PostgreSQL la rechazó sin cambiar nada. El leader, con su permiso, la marcó como
  descartada (`prisma migrate resolve --rolled-back`) y borró su carpeta;
  `prisma migrate status` dice «Database schema is up to date!». **Para aplicar
  migraciones a tu base, `pnpm exec prisma migrate deploy`, no `prisma:migrate`.**

- ~~**Aplicar a tu base las dos migraciones de la F69 `last-imports`**~~ ✅ **hecho el
  2026-11-08** por el leader, con su permiso: copia `control-gastos-2026-11-08-171005.dump`
  y `pnpm exec prisma migrate deploy` (las dos aplicadas). `GET /api/last-imports` contra
  tu base: las cinco cuentas sin huecos y el depósito que venció el 3 de noviembre ya no sale.

- **Comprobar la ingesta con `qs` 6.17.1** (2026-11-06). Se subió `qs`, que usa la
  librería de Google Drive para montar sus peticiones. Ya está probada contra tu Drive
  la conexión (`GET /health/drive`) y la subida de copias (`pnpm run db:backup`); falta
  la ingesta. No tienes que hacer nada especial: la próxima vez que subas un extracto,
  comprueba que se importa y que el archivo se mueve de carpeta como siempre. Si falla
  al listar o al descargar, no estropea datos (el archivo se queda donde estaba): avisa
  y se vuelve a `qs` 6.15.3 en `pnpm-lock.yaml`.

- **La prueba real de la F67 `investments-gains`** (2026-11-04). Solo está probada
  con datos inventados. Es de solo lectura: no escribe nada en la base. Con
  `pnpm run dev`, pide `GET /api/investments/gains` y comprueba con la web de
  MyInvestor que un fondo sale con lo invertido, el valor y la ganancia de su
  última foto; que un depósito vivo da una ganancia razonable para los días que
  lleva abierto; que no sale ninguna cuenta; y que los cerrados, si tienes alguno,
  salen aparte y fuera del total.
  **2026-11-06:** la llamada ya se hizo contra tu base y las cuentas internas cuadran
  (reparto por días del depósito, suma y % del total; ninguna cuenta sale). Falta
  solo tu comparación con la web de MyInvestor: las carteras y el fondo en la fecha de
  su última foto, y el cobro del depósito de agosto (sale menos que la ganancia
  esperada). El depósito a 3 meses vencido el 2026-11-03 sale sin cifra hasta que
  importes el extracto de MyInvestor de ese día.

- **La prueba real de la F66 `import-statement-all-or-nothing`** (2026-11-02). Solo
  está probada con archivos inventados. ⚠️ Escribe en tu base real: saca antes la
  copia con `pnpm run db:backup`. Con `pnpm run dev`, importa un extracto normal y
  comprueba que el informe y `GET /api/accounts` salen igual que antes; y reimporta
  tu extracto más largo para ver que no se acerca a los 60 s que tiene como máximo
  la transacción de cada archivo (si los pasara, saldría fallido sin guardar nada).
- **Lo que queda a tu cargo con las copias** (F55): borrar a mano en Drive las
  copias antiguas que sobren y, en el contenedor, las bases
  `gastos_before_restore_…` que deje cada restauración sobre `gastos`. El `.env` no
  va en la copia: si se rompe el disco, las credenciales de Drive hay que volver a
  sacarlas.
- **La prueba real de la F53 `product-file-collision`** (2026-10-02). Solo está
  probada con archivos inventados. Sube a Drive dos archivos de producto del
  mismo banco con el mismo `name` y la misma `date` e importa: el primero tiene
  que guardarse y el segundo salir fallido con `DUPLICATE_PRODUCT_FILE`,
  nombrando al primero y sin moverse a `procesados/`. ⚠️ Escribe en tu base real:
  hazlo con una copia de un archivo que ya tengas importado y borra de Drive el
  archivo rechazado antes de volver a importar.

- **La prueba real de la F47 `movements-review-bulk`** (2026-09-18; pasada aquí
  desde `progress/current.md` el 2026-09-30). Ya está commiteada en `00c6790` y
  no bloquea nada. ⚠️ Los pasos 3 y 4 **escriben en tu base de datos real**:
  hazlos con tres o cuatro movimientos que elijas tú. Con `pnpm run dev`:
  **Los pasos 1 y 2 hechos el 2026-11-06** contra tu base, en verde (el de que no
  arrastra subcategorías no se pudo ver: no tienes ninguna categoría con hijas). Quedan
  los pasos 3 y 4, que haces tú cuando importes.
  1. `GET /api/movements?categoryId=<id>&pageSize=5`: todos los que salen son de
     esa categoría, los `totals` son solo los de esa categoría y **no** arrastra
     los de sus subcategorías (a propósito).
  2. `GET /api/movements?uncategorized=true&pageSize=5`: solo salen con
     `categoryId: null`. Después `q=cafeteria` y `q=CAFETERÍA` (o la palabra con
     tilde que te venga bien) devuelven lo mismo, y una palabra a medias
     (`q=eter`) encuentra `VETERINARIO`.
  3. `PATCH /api/movements` con `{"ids":[a,b,c],"status":"confirmed"}` →
     `updated: 3`. Se deshace con la misma petición y `"status":"pending_review"`.
  4. `{"ids":[…],"categoryId":<id>}` con dos o tres movimientos del mismo tipo:
     quedan con esa categoría. Para ver el «todo o nada», mete un ingreso entre
     dos gastos y pide una categoría de gasto: **400** con el id que falla, y
     ninguno de los tres cambia.

- ~~🔴 **Comparar los cuatro saldos con la web de tu banco**~~ — **retirado de
  los pendientes por decisión del humano el 2026-09-05** («no lo volvamos a
  mostrar como una cosa que falta por hacer»). Era el paso que quedaba del
  checkpoint C4 bis de la F31; los otros dos están hechos
  ([informe](../progress/explorations/prueba-real-f31-2026-08-31.md)). No se
  vuelve a listar: si algún día un saldo no cuadra con el banco, se trata como
  un problema nuevo, no como este deber.

- **El IBAN, una vez, en el fichero.** En el CSV de MyInvestor, una línea
  `iban;ES30…` **encima** de la fila de cabecera. Con ponerlo en uno de sus
  ficheros basta: los siguientes ya no lo necesitan. Si lo editas con Excel,
  guárdalo como **«CSV UTF-8»**.
- **El IBAN puedes escribirlo como quieras, pero bien** (F21, 2026-08-18): con
  espacios o sin ellos, en mayúsculas o en minúsculas, da lo mismo — el backend lo
  normaliza y el mismo IBAN ya no te crea **dos cuentas**. Lo que sí falla ahora es
  un **dígito mal tecleado**: el fichero se rechaza entero (`INVALID_IBAN`) y no se
  crea ninguna cuenta. El separador sigue siendo `;`; `iban: …` con dos puntos no
  vale, por decisión tuya del mismo día. Ver ADR-021.
- **El saldo, UNA VEZ por cuenta, debajo del IBAN** (F16, 2026-08-16; corregido
  por la **F31**, 2026-08-25): línea `saldo;1500,00` encima de la cabecera, y
  **borrar la fila `Saldo` del final** del fichero, que el backend no lee. ~~Cada
  mes~~: basta una vez, porque ese importe queda guardado como punto de partida y
  a partir de ahí el saldo se mantiene solo. Si algún mes te la saltas, no falla
  nada. Cómo se escribe: [`docs/archivos-por-banco.md`](archivos-por-banco.md)
  (tabla) o [`docs/dar-de-alta-un-banco.md`](dar-de-alta-un-banco.md) (el porqué).
- ~~**Cuenta corriente de MyInvestor: alta a mano.**~~ ✅ **ya no hace falta**
  (F12): con esa línea, la cuenta se crea sola al importar.
- ~~**`initialBalance` de esa cuenta: correcto a la primera.**~~ ✅ **deja de ser un
  deber** (2026-08-24, decisión tuya): el histórico se usa como **serie**, no como saldo
  absoluto, así que lo que tiene que cuadrar es el **total de hoy** y la **variación
  entre dos fechas**. Las cuatro cuentas siguen con `initialBalance` a `0`.
  ⛔ ~~su saldo calculado queda desplazado por lo que hubiera antes del primer
  movimiento importado; ese desplazamiento es **constante por cuenta** y por eso no
  toca la variación~~ → **ya no hay desplazamiento** desde la **F31
  `real-account-balance`** (2026-08-25, ADR-028): el total de hoy se ancla, ahora de
  verdad y en la base de datos (`Account.balanceAnchor`), en el saldo del preámbulo
  de cada extracto —o en el saldo de la línea más reciente si el archivo no trae
  preámbulo—, no en el de apertura, y `initialBalance` ya no interviene en una
  cuenta anclada. Ver
  [`historico-cuentas-2026-08-24.md`](../progress/explorations/historico-cuentas-2026-08-24.md).
- ~~**Inventario por banco:** entrar en cada web y anotar si da CSV/PDF.~~ ✅
  **hecho el 2026-08-17**, leyendo las muestras reales de Drive en vez de entrar
  en cada web. Ya no bloquea la E4.
- Los dos anteriores salen de
  [`specs/10-myinvestor-statement/decisions.md`](../specs/10-myinvestor-statement/decisions.md)
  (§Consecuencias que te tocan a ti).
- ~~**La plantilla mensual, en una carpeta HERMANA de `notas-banco/`**~~ ✅ **hecho**
  (2026-08-13): la carpeta ya está creada en Drive, fuera de `notas-banco/`. De
  [`specs/13-myinvestor-products/decisions.md`](../specs/13-myinvestor-products/decisions.md).
- ~~🔴 **Actualizar esa plantilla con `openedAt`** (F15, 2026-08-13).~~ ✅ **hecho** (confirmado por el humano el 2026-11-06). Nadie comprueba
  que la plantilla de Drive coincida con la documentación, así que **todo archivo
  escrito con la plantilla vieja fallará** por falta de la fecha de apertura. Es una
  línea; cópiala de
  [`docs/myinvestor-product-files.md`](./myinvestor-product-files.md).
- **Reimportar un fichero ya procesado** exige devolverlo a mano en Drive de
  `procesados/` a la carpeta del año. Reimportarlo no duplica nada.

### Dos decisiones que la F14 te devolvió (2026-08-12, ninguna urgente)

- ~~**El histórico de git.**~~ ✅ **decidido y cerrado (2026-08-13): se queda como
  está, riesgo aceptado.** No volver a sacar el tema. Se verificó primero que
  **no había habido reescritura** (los 36 commits conservan hash y fecha) y que
  el alcance real es mayor de lo que se creía: además de las cifras de inversión,
  desde la **F6** hay dos IBAN válidos por checksum (Bankinter en 14 commits
  desde `4caeb38`, otro en 4 commits de la F12) y lo saneado por la F14 en ~40
  archivos — importes, conceptos del extracto, el nombre de la empresa y el
  nombre completo de un tercero. Con eso delante, la decisión se mantiene: el
  repositorio es **privado**, **HEAD está limpio** y
  [`src/no-real-data.test.ts`](../src/no-real-data.test.ts) impide la recaída.
  Si algún día el repositorio deja de ser privado, esto **vuelve a la mesa** y la
  salida limpia es: rewrite del histórico **más** borrar y recrear el repo en
  GitHub (un force-push a secas deja los commits viejos alcanzables por SHA).
- ~~**Una línea real sigue en una migración ya aplicada.**~~ ✅ **cerrado
  (2026-08-15), y sin resetear nada.** Era
  `prisma/migrations/20260806191700_data_model/migration.sql`, cuyo comentario
  citaba un movimiento auténtico de tu extracto de Bankinter —concepto, importe y
  fecha— como ejemplo de por qué `daySequence` entra en el índice. Lo destapó el
  guardián de la F14 al haber capturas nuevas en `var/`; hasta entonces nadie lo
  veía. Se tomó la segunda salida de las dos que quedaban apuntadas aquí: **editar
  el comentario y realinear el checksum a mano**. Solo cambió el comentario, el DDL
  no se tocó, así que el esquema es idéntico. El checksum guardado en
  `_prisma_migrations` **sí** había quedado desalineado (`prisma migrate status`
  no lo detecta, hay que compararlo a mano); se corrigió y los tres vuelven a
  coincidir. **No hizo falta `migrate reset` ni se perdió la base de datos**, así
  que el temor que dejó anotado la F14 resultó ser mayor que el problema real.

---

## ~~⚠️ `docs/ideas.md` está desactualizado~~ ✅ resuelto

Comprobado el 2026-11-04 en el `docs/ideas.md` del workspace: los cinco puntos que contradecían al código llevan su corrección escrita en el propio documento (cuenta de efectivo, valor `transfer`, alta manual, deduplicación, número de feature) y la tabla «Decisiones: de idea a features» está rellena. La tabla antigua de este aviso está en el histórico de git.

---

## Cómo se mantiene este archivo

Para que no acabe como `ideas.md`:

1. **Se lee al empezar** la sesión, después de `progress/current.md`.
2. **Se actualiza al cerrar** una feature, en el mismo paso en que se vacía
   `current.md`: cambiar el estado de su etapa y tachar el cabo suelto que haya
   resuelto. Normalmente son **dos líneas**.
3. **No crece.** Si una etapa necesita más de cinco líneas, su sitio es el
   `intent` de una feature, no aquí.

# bbva-statement — implementación

Feature 75, flujo simple (sin spec). Estado en `feature_list.json`: `in_progress`
(pasada de `pending` a `in_progress` al empezar). Nada se ha escrito en la base
`gastos`, en Drive ni en `gastos-frontend/`. Sin commit, sin dependencias nuevas, sin
migración.

## Archivos modificados / creados

Creados, en `src/modules/bbva/`:

- `bbva.statement.parser.ts` — `parseBbvaStatement(content: Buffer)`: lee el `.xlsx`
  con exceljs, sin base de datos ni Drive. Código de lectura propio; no importa nada
  de otro banco.
- `bbva.types.ts` — `BbvaStatementResult = ParsedStatement<'bbva'>`.
- `bbva.fixture.ts` — genera en memoria un `.xlsx` sintético con la forma del real:
  hoja `Informe BBVA`, imagen incrustada (PNG de 1x1), título combinado en D2:G2,
  fecha de generación en D3, cabecera en la fila 5 desde la columna B, filas del más
  reciente al más antiguo. Valores inventados.
- `bbva.statement.parser.test.ts` (18 tests), `bbva.registry.test.ts` (3),
  `bbva.import.test.ts` (5).

Modificados:

- `src/app.ts` — import y una línea en `bankParsers`:
  `{ bank: 'bbva', extensions: ['.xlsx'], parse: parseBbvaStatement }`.
- `src/architecture.test.ts` — BBVA añadido a: el árbol de archivos esperado, la
  comprobación de que el módulo no nombra Prisma (test nuevo para `bbva`), la lista de
  bancos que el servicio de inversiones no puede nombrar, la lista `bankModules` de
  «shares no parsing code between bank modules», y `normalizeBankName('BBVA')`.
- Documentos: ver §Documentos actualizados.

## Decisiones tomadas

- **Cabecera:** se toma la fila con más nombres de columna reconocidos (al menos dos,
  para que una línea de título no cuente). Los nombres se comparan sin tildes, sin
  mayúsculas y sin espacios (`F.Valor` → `f.valor`). Esa fila tiene que tener las
  siete; si no, `ValidationError` con «a la cabecera de la tabla de BBVA le faltan
  columnas: <nombres>». Sin ninguna fila candidata: «no se encuentra la cabecera de la
  tabla de BBVA (…): el archivo no es un extracto de este banco».
- **`Divisa` repetida:** cuenta la primera **a la derecha de `Importe`**. Una `Divisa`
  escrita solo antes de `Importe` no vale (hay test). Si falta `Importe`, se toma la
  primera `Divisa` solo para que el mensaje nombre únicamente `Importe` como columna
  que falta; el archivo se rechaza igual.
- **Archivo que no es `.xlsx`:** el fallo de exceljs al abrirlo se convierte en
  `ValidationError` «el archivo no se puede abrir como .xlsx: no es un extracto de
  BBVA». Un libro sin hojas: «el .xlsx no tiene ninguna hoja: no es un extracto de BBVA».
- **Fechas:** solo texto con exactamente `dd/mm/aaaa` (dos, dos y cuatro dígitos) y
  comprobando que el día existe. Un `Date` nativo, `2026-11-20` o `20/11/26` van a
  `unparsedRows`. **Importe y Disponible:** solo `number` finito; un texto (`'731,26'`)
  va a `unparsedRows`.
- **Motivos de `unparsedRows`**, en español como en Openbank y Revolut:
  `fecha inválida ('…')`, `fecha valor inválida ('…')`, `importe no numérico ('…')`,
  `disponible no numérico ('…')`, unidos con `; ` si hay varios. `row` es el número de
  fila de la hoja (1-based).
- **Filas vacías:** se saltan las filas cuyas celdas están todas vacías o en blanco.
- **Concepto:** `Concepto` y `Movimiento`, cada uno recortado, unidos con un espacio
  quitando los vacíos; los dos vacíos → `""` y el movimiento entra (decisión del leader
  en el `acceptance`).
- `accountIban: null` y `accountBalance: null` siempre; `assignDaySequence` con
  `newest-first`.
- `src/architecture.test.ts`, test «has none of the files feature 52 removed»: **no** se
  ha añadido BBVA a su lista. Esa lista enumera archivos de rutas y servicios que
  existieron hasta la feature 52 y su recuento está fijado en 26; BBVA nunca los tuvo.

## Trazabilidad

| `acceptance` / check | Test |
|---|---|
| Check 1 — entran en la única cuenta, con fechas, concepto e importe | `bbva.import.test.ts` › `imports the movements into the single bbva account with their dates, description and amount` |
| Check 2 — Concepto + espacio + Movimiento | `bbva.statement.parser.test.ts` › `joins Concepto and Movimiento with a single space` |
| Check 3 — si una está vacía, queda la otra | `… › keeps only the other column when Concepto or Movimiento is empty`; las dos vacías: `… › enters the movement with an empty description when both columns are empty` |
| Check 4 — Fecha y F.Valor | `… › takes bookingDate from Fecha and valueDate from F.Valor` |
| Check 5 — signo → tipo | `… › derives expense and income from the sign of Importe` (incluye `0` → `neutral`) |
| Check 6 — saldo de cada línea | `bbva.import.test.ts` › `stores the Disponible of each line as its balance` |
| Check 7 — reimportar no duplica | `bbva.import.test.ts` › `importing the same file twice adds no movement` |
| Check 8 — fila ilegible con número y motivo | `… › reports an unreadable row with its sheet row number and reason and keeps the others` |
| Check 9 — Excel ajeno rechazado | `… › rejects an xlsx without the BBVA header`; no `.xlsx`: `… › rejects a file that is not an xlsx, naming BBVA` |
| Check 10 — falta una de las siete | `… › rejects the file when any of the seven columns it reads is missing` (prueba las siete una a una) y `… › does not take a Divisa written before Importe as the currency column` |
| Check 11 — dos cuentas de BBVA | `bbva.import.test.ts` › `fails with MISSING_ACCOUNT_DATA and imports nothing when the bank has two accounts`; ninguna cuenta: `… › fails with MISSING_ACCOUNT_DATA and creates no account when the bank has none` |
| currency de la primera Divisa, balance de Disponible | `… › takes the balance from Disponible and the currency from the Divisa right after Importe` |
| newest-first | `… › numbers the movements of a day from the oldest, which is the lowest in the file` |
| Observaciones no se lee | `… › does not read Observaciones` |
| accountIban siempre null | `… › returns one movement per data row, in file order, with no IBAN and no account balance`; `bbva.registry.test.ts` › `leaves the account to the existing importer path: the file carries no IBAN` |
| filas vacías y líneas e imagen de encima | `… › skips empty rows without reporting them`, `… › reads the table without the lines and the image above it`; el fixture por defecto lleva imagen y las dos líneas |
| fechas solo `dd/mm/aaaa` | `… › accepts dates only as text dd/mm/aaaa` |
| registro de `src/app.ts` con `.xlsx` | `bbva.registry.test.ts` › las dos primeras |
| módulo sin código de otro banco ni Prisma | `src/architecture.test.ts` › `shares no parsing code between bank modules (one parser per bank)` y `keeps the bbva parser module free of data access (no "prisma" reference)` |

## El archivo que empieza a mitad de un día (delego nº 2)

Comprobado con una prueba temporal (`src/modules/bbva/bbva.midday-probe.test.ts`,
**borrada después de ejecutarla**) que importaba con `importPending`, el registro real
y el Drive simulado, contra la base desechable de la suite. Datos inventados: el día
13/11 tiene tres movimientos A (el más antiguo), B y C; además un movimiento el 12/11 y
otro el 14/11. Cinco movimientos reales en total.

| Caso | 1.º archivo | 2.º archivo | Guardados |
|---|---|---|---|
| Al 1.º le falta A (empieza a mitad del 13/11), el 2.º trae el día entero | 3 importados | 4 importados, 1 duplicado | **7** (B y C dos veces) |
| El entero primero, luego el que empieza a mitad | 5 importados | 2 importados, 1 duplicado | **7** (B y C dos veces) |
| Al 1.º le falta C (el día más reciente a medias), el 2.º trae el día entero | 3 importados | 2 importados, 3 duplicados | **5**, correcto |

Ninguno de los tres casos dejó aviso de saldo (`balanceMismatches` vacío). Conclusión:
**sí duplica**, y solo cuando lo incompleto es el día **más antiguo** del archivo. La
causa es que `daySequence` numera desde el más antiguo del día **dentro de ese archivo**
y forma parte de la clave que decide si un movimiento ya está guardado. Según la
decisión del `acceptance`, no se ha añadido código: `docs/archivos-por-banco.md` (fila
de BBVA y una sección nueva) dice que el archivo tiene que empezar en un día completo y
que el más reciente sí puede venir a medias. Lo mismo está en la sección de BBVA de
`docs/api-contract.md`.

## Documentos actualizados

`git grep` lanzados fuera de `progress/` y `specs/`:

- `git grep -n -i -E "seis bancos|6 bancos|los seis|six banks|6 de 6|…" -- . ':!progress/' ':!specs/'`
- `git grep -n -i "revolut" -- docs/ README.md CHECKPOINTS.md` (listas de bancos)
- `git grep -n -i "bankinter" -- docs/conventions.md docs/architecture.md README.md docs/stack.md` (menciones de `.xlsx` / exceljs)
- `grep -rni "bbva" src` (la comprobación de `architecture.test.ts` exige que fuera de
  `modules/bbva/` solo `app.ts` lo nombre entre los archivos que no son tests: se cumple)

Corregido:

- `docs/api-contract.md` — §Importación «Qué bancos lee hoy el importador» (+ `bbva`
  `.xlsx`); tabla de los dos saldos (BBVA: `accountBalance` `null`, `balance` de
  `Disponible`); sección nueva «Qué lee el parser de BBVA» con la tabla campo → columna.
- `docs/archivos-por-banco.md` — fila de BBVA, sección «BBVA: el archivo tiene que
  empezar en un día completo» y fecha de última revisión.
- `docs/dar-de-alta-un-banco.md` — BBVA como último ejemplo de módulo, párrafo de BBVA
  en la sección del IBAN y en la del saldo.
- `docs/roadmap.md` — línea de E0–E5, fila E4 y fila de BBVA en la tabla de E4, como
  «implementada, pendiente de revisión». **Al cerrar hay que pasarlas a ✅** («7 de 7
  bancos», «Los siete bancos»).
- `docs/stack.md` — exceljs lee también el `.xlsx` de BBVA.
- `README.md` — línea `bbva/` en el árbol de `src/modules/`.

No corregido, con motivo:

- `docs/api-contract.md:5015` «Openbank es el **único** de los seis bancos que lo
  reporta»: ya era falso antes de esta feature (Bankinter y Revolut también traen saldo
  por línea) y es una nota histórica de la F19 dentro de la sección de Openbank. Ver
  sugerencias.
- `docs/architecture.md`, árbol de `src/modules/`: no lista n26, openbank ni revolut;
  no se añade solo BBVA. Ver sugerencias.

## Prueba real

`pnpm run parse-file bbva <ruta de la muestra, fuera del repositorio>`:

```
Tipo de archivo: extracto de movimientos
Movimientos leídos: 7
Filas que no se han podido leer: 0
Trae IBAN: no
Trae saldo de la cuenta: no
Movimientos con saldo en su línea: 7 de 7
Primera fecha: 2026-12-04
Última fecha: 2026-12-09
```

Comprobaciones de forma sobre la muestra, con scripts en la carpeta temporal de la
sesión, sin imprimir valores:

- Una hoja (`Informe BBVA`) con una imagen; 12 filas y 10 columnas; D2 a G2 con el
  mismo título (celda combinada); D3 con la forma `Fecha de generación del informe: 99/99/9999`;
  cabecera en la fila 5 de B a J; datos de la 6 a la 12. Fechas: texto `dd/mm/aaaa`;
  Importe y Disponible: número; las dos `Divisa`, iguales en las 7 filas.
- **Encadenado del saldo en el orden declarado (`newest-first`):** con la salida del
  parser, `balance[i] = balance[i+1] + amount[i]` se cumple en **6 de 6** pares. En el
  orden contrario, en 1 de 6. Ordenando por `(bookingDate, daySequence)`, cada saldo es
  el anterior más su importe en 6 de 6.
- `daySequence` por día en el orden del archivo: `5,4,3,2,1` y `2,1`.
- 4 gastos y 3 ingresos, 0 importes a cero; ninguna fila con `Concepto` o `Movimiento`
  vacío; `F.Valor` igual a `Fecha` en las 7.
- `Observaciones` coincide con `Movimiento` en las 7 filas si no se distinguen
  mayúsculas, y en 1 de 7 carácter a carácter (comprobado también por el leader). No
  cambia nada de lo implementado: `Observaciones` no se lee.

No se ha importado la muestra en ninguna base.

## Último ./init.sh

Exit 0. Type check, `pnpm run lint` y `pnpm run format:check` en OK.
`Test Files 112 passed (112)`, `Tests 1658 passed (1658)`. «Entorno listo».

## Último ./init.sh --checks

Exit 0. `Checks: 11 de 11 en verde.` Cada uno con `Tests 1 passed`.

## Sugerencias fuera de scope (NO aplicadas)

1. **Mensaje de `MISSING_ACCOUNT_DATA` con dos cuentas de BBVA:** el importador dice
   «add the "iban;<IBAN>" line so the file says which one it is», pero el parser de BBVA
   no lee esa línea. Hoy solo afectaría si hubiera dos cuentas de BBVA (`que_no_quiero`
   nº 2).
2. **El día incompleto también afecta a otros bancos que escriben del más reciente al
   más antiguo** (Bankinter): la causa está en `daySequence`, no en BBVA. No lo he
   comprobado para ellos.
3. `docs/api-contract.md:5015` y el árbol de `src/modules/` de `docs/architecture.md`
   están desactualizados desde antes de esta feature (Revolut, N26, Openbank).

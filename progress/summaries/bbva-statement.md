# Resumen — feature 75 `bbva-statement`

Fecha de cierre: 2026-12-16
Intención original: `feature_list.json` → feature `bbva-statement`, bloque `intent`
Spec: no tiene (flujo simple)

## Qué hace ahora la app que antes no

Ahora el Excel de movimientos que descargas de la web de BBVA, subido tal cual a
`bbva/<año>/` en Drive, se importa como el de los demás bancos: sus movimientos
entran en tu única cuenta de BBVA, con el saldo de cada línea. Antes la importación
se saltaba esos archivos (`skipped`). No tienes que escribir nada en el archivo.

## Por dónde se toca (puntos de entrada)

| Cómo se usa | Código |
| --- | --- |
| `POST /api/import` elige este parser para un `.xlsx` de la carpeta `bbva` | [app.ts:58](../../src/app.ts#L58) |
| La lectura del Excel: contenido del archivo → movimientos | [bbva.statement.parser.ts:79](../../src/modules/bbva/bbva.statement.parser.ts#L79) |
| `pnpm run parse-file bbva <ruta>` — pasa un archivo por el parser sin guardar nada | [parse-bank-file.ts:25](../../scripts/parse-bank-file.ts#L25) (sin cambios: usa el registro de `app.ts`) |

## Dónde está el código

### Lectura del Excel

| Qué hace | Dónde |
| --- | --- |
| Abre el `.xlsx` con exceljs, recorre la primera hoja y devuelve el resultado común de todos los bancos | [bbva.statement.parser.ts](../../src/modules/bbva/bbva.statement.parser.ts) → `parseBbvaStatement` |
| Nombres de columna que se leen y a qué campo van | [bbva.statement.parser.ts](../../src/modules/bbva/bbva.statement.parser.ts) → `headerToField`, `fieldLabel` |
| Orden del archivo (del más reciente al más antiguo) | [bbva.statement.parser.ts](../../src/modules/bbva/bbva.statement.parser.ts) → `statementOrder` |
| Lee las filas de la hoja | [bbva.statement.parser.ts](../../src/modules/bbva/bbva.statement.parser.ts) → `collectRows` |
| Busca la cabecera por nombre y rechaza el archivo si le falta alguna de las siete columnas | [bbva.statement.parser.ts](../../src/modules/bbva/bbva.statement.parser.ts) → `findHeaderRow`, `readHeaderColumns`, `normalizeHeader` |
| Convierte una fila en movimiento, o en fila sin leer con su motivo | [bbva.statement.parser.ts](../../src/modules/bbva/bbva.statement.parser.ts) → `parseDataRow`, `readNumber`, `parseDayMonthYear` |
| Junta `Concepto` y `Movimiento` | [bbva.statement.parser.ts](../../src/modules/bbva/bbva.statement.parser.ts) → `joinDescription` |
| Salta filas vacías y pasa cualquier celda a texto | [bbva.statement.parser.ts](../../src/modules/bbva/bbva.statement.parser.ts) → `isEmptyRow`, `cellToString` |
| Tipo del resultado (el contrato común, sin tipos propios) | [bbva.types.ts](../../src/modules/bbva/bbva.types.ts) → `BbvaStatementResult` |

### Conexión con la importación

| Qué hace | Dónde |
| --- | --- |
| Línea de BBVA en el registro de parsers, con `.xlsx` | [app.ts](../../src/app.ts) → `bankParsers` |
| BBVA en las reglas de estructura: árbol de archivos, módulo sin Prisma, sin código de lectura compartido con otro banco, nombre de carpeta de Drive | [architecture.test.ts](../../src/architecture.test.ts) → `keeps the bbva parser module free of data access (no "prisma" reference)`, `shares no parsing code between bank modules (one parser per bank)` |

### Tests

| Qué cubre | Dónde |
| --- | --- |
| Genera en memoria un Excel inventado con la forma del real (imagen, título, fecha del informe, cabecera en la fila 5) | [bbva.fixture.ts](../../src/modules/bbva/bbva.fixture.ts) → `buildBbvaXlsx`, `bbvaRow`, `bbvaSampleRows`, `bbvaHeaders` |
| Parser: campos, concepto, fechas, signo, saldo, divisa, orden dentro del día, filas ilegibles y vacías, archivos que no son de BBVA, columnas que faltan | [bbva.statement.parser.test.ts](../../src/modules/bbva/bbva.statement.parser.test.ts) (18 tests) |
| Registro: está en `bankParsers` con `.xlsx` y el importador lo elige para la carpeta `bbva` | [bbva.registry.test.ts](../../src/modules/bbva/bbva.registry.test.ts) (3 tests) |
| Importación de principio a fin contra una base desechable: entra en la única cuenta, saldo por línea, reimportar no duplica, cero o dos cuentas → `MISSING_ACCOUNT_DATA` | [bbva.import.test.ts](../../src/modules/bbva/bbva.import.test.ts) (5 tests) |

### Documentos

| Qué dice | Dónde |
| --- | --- |
| BBVA en la lista de bancos del importador, en la tabla de los dos saldos, y sección «Qué lee el parser de BBVA» | [api-contract.md](../../docs/api-contract.md) |
| Fila de BBVA y sección «BBVA: el archivo tiene que empezar en un día completo» | [archivos-por-banco.md](../../docs/archivos-por-banco.md) |
| BBVA como último ejemplo de módulo, sin IBAN y con saldo por línea | [dar-de-alta-un-banco.md](../../docs/dar-de-alta-un-banco.md) |
| exceljs lee también el Excel de BBVA | [stack.md](../../docs/stack.md) |
| Carpeta `bbva/` en el árbol de módulos | [README.md](../../README.md) |
| E4 y tabla de bancos (marcadas «pendiente de revisión»; se pasan a hechas al cerrar) | [roadmap.md](../../docs/roadmap.md) |

## Cumplimiento de la intención

- ✅ «Al importar el Excel, sus movimientos entran en mi cuenta de BBVA, que ya existe, con su fecha, su concepto y su importe» → `imports the movements into the single bbva account with their dates, description and amount`. Check: ✅
- ✅ «El concepto junta las columnas Concepto y Movimiento, separadas por un espacio; si una está vacía, queda solo la otra» → `joins Concepto and Movimiento with a single space` y `keeps only the other column when Concepto or Movimiento is empty`. Checks: ✅ ✅
- ✅ «La fecha contable es la de Fecha y la fecha valor la de F.Valor» → `takes bookingDate from Fecha and valueDate from F.Valor`. Check: ✅
- ✅ «Un gasto sale como gasto y un ingreso como ingreso, sin tocar el signo» → `derives expense and income from the sign of Importe` (un importe 0 sale `neutral`). Check: ✅
- ✅ «Se guarda el saldo que trae cada línea (Disponible)» → `stores the Disponible of each line as its balance`. Check: ✅
- ✅ «Si importo dos veces el mismo archivo, no se duplica nada» → `importing the same file twice adds no movement`. Check: ✅
- ✅ «Una fila que no se entiende sale en el informe con su número y el motivo, y las demás entran» → `reports an unreadable row with its sheet row number and reason and keeps the others`. Check: ✅
- ✅ «Un Excel que no es el de BBVA se rechaza entero con un mensaje claro» → `rejects an xlsx without the BBVA header`, `rejects the file when any of the seven columns it reads is missing`. Checks: ✅ ✅
- ✅ «Mi archivo de muestra da 7 movimientos y 0 filas sin leer con pnpm run parse-file» → sin check (el archivo está fuera del repositorio); repetido por el reviewer el 2026-12-16: 7 movimientos, 0 filas sin leer.
- Check de `que_no_quiero` nº 2 (dos cuentas de BBVA → aviso sin importar nada): `fails with MISSING_ACCOUNT_DATA and imports nothing when the bank has two accounts`. Check: ✅

Total: `./init.sh --checks` → 11 de 11 en verde.

## Decisiones que se tomaron por ti

- (delegado nº 1) La cabecera se busca por el nombre de las columnas, no por su posición; tienen que estar las siete que se leen, y la `Divisa` que cuenta es la primera que va después de `Importe`. Si falta alguna, el archivo se rechaza entero.
- (delegado nº 2) Un archivo que empieza a mitad de un día **sí duplica** los movimientos de ese día si después se importa otro que lo trae entero, pero solo cuando el día a medias es el más antiguo del archivo; el más reciente puede venir a medias. No se añadió código: `docs/archivos-por-banco.md` dice que el archivo tiene que empezar en un día completo.
- (decisión del leader) Si `Concepto` y `Movimiento` están vacías, el movimiento entra con el concepto vacío.
- (decisión del leader) Fechas solo como texto `dd/mm/aaaa`, importe y saldo solo como número; cualquier otra cosa es una fila sin leer.

## Qué NO se tocó / quedó fuera

- No se lee `Observaciones` ni la segunda `Divisa`.
- No hay línea de IBAN en el archivo: con una segunda cuenta de BBVA, cada archivo fallaría con `MISSING_ACCOUNT_DATA`.
- Sin cambios en los otros bancos, la base de datos (sin migración) ni las rutas de la API.
- El nombre «BBVA» en pantalla es de una sesión del frontend.

## Notas para el futuro

Sugerencias del implementer, no aplicadas:

- Con dos cuentas de BBVA, el mensaje de `MISSING_ACCOUNT_DATA` pide añadir la línea `iban;…`, que el parser de BBVA no lee.
- El problema del día a medias viene de cómo se numera la posición dentro del día; podría afectar a otros bancos que escriben del más reciente al más antiguo (no comprobado).
- `docs/api-contract.md` («el único de los seis bancos») y el árbol de módulos de `docs/architecture.md` estaban desactualizados desde antes de esta feature.

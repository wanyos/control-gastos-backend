# Contrato de la API — control de gastos (backend)

> **Este archivo es la FUENTE DE VERDAD de la API.** Es propiedad del backend.
> El frontend lo lee para saber cómo son los datos, pero no lo edita.
>
> Cuando el backend implementa o cambia un endpoint, actualiza este archivo en
> la MISMA feature. Un endpoint que no está aquí, para el frontend no existe.
>
> Es documentación en markdown, no código: el frontend define sus propios tipos
> a partir de lo que lee aquí. No se comparten tipos entre proyectos.
>
> **Idioma:** el contrato (rutas, campos, modelos) está en **inglés**. La prosa
> explicativa está en español.

## Convenciones generales

- **Base URL:** `http://localhost:3000/api` (el puerto se configura con `PORT`).
- **Formato:** JSON. `Content-Type: application/json`.
- **Autenticación:** ninguna por ahora.
- **Números decimales:** todo campo monetario (`amount`, `initialBalance`,
  `balanceAfter`, `balance`) se serializa como **string decimal con 2 decimales**
  (p. ej. `"45.90"`), no como número, porque proviene de un `Decimal(10,2)`.
- **Fechas:** ISO 8601 en UTC (p. ej. `"2026-07-04T00:00:00.000Z"`) para las
  marcas de tiempo (`createdAt`, `updatedAt`). Las **fechas de un movimiento**
  (`bookingDate`, `valueDate`) son **date-only** `YYYY-MM-DD` (p. ej.
  `"2026-07-31"`): son fechas de contabilidad bancaria, sin hora ni zona.
- **Errores:** todo cuerpo de error tiene la forma única
  `{ "statusCode": NUMBER, "code": "STRING", "message": "STRING" }`
  (ver la sección [Errores](#errores)).

## Rutas retiradas

> ⚠️ **BREAKING CHANGE (feature 52 `remove-var`, 2026-10-02).** El backend ha
> dejado de guardar archivos de banco en el disco de la máquina, y las **ocho
> rutas** que solo trabajaban con esa copia **han desaparecido**. Una petición a
> cualquiera de ellas responde ahora **404** con el cuerpo de error estándar
> (`{ "statusCode": 404, "code": "NOT_FOUND", "message": "…" }`). No se mantienen
> alias. **El frontend no llamaba a ninguna de las ocho**, así que no necesita
> cambios.

| # | Ruta retirada | Qué hacía | Qué se usa ahora |
| --- | --- | --- | --- |
| 1 | `POST /api/parser/bankinter` | Leía los `.xlsx` de la copia en disco y escribía en disco lo que entendía el parser, sin guardar nada en la base | Nada en la API |
| 2 | `POST /api/parser/myinvestor` | Lo mismo con el `.csv` y los `.json` de producto | Nada en la API |
| 3 | `POST /api/parser/n26` | Lo mismo con el `.csv` | Nada en la API |
| 4 | `POST /api/parser/openbank` | Lo mismo con el `.xls` | Nada en la API |
| 5 | `POST /api/parser/revolut` | Lo mismo con el `.csv` | Nada en la API |
| 6 | `POST /api/parser/trade-republic` | Lo mismo con el `.json` de la cuenta remunerada | Nada en la API |
| 7 | `POST /api/import/local` | Importaba desde la copia en disco, sin llamar a Drive | [`POST /api/import`](#post-apiimport). Para volver a importar un archivo que ya está en `procesados/`, se devuelve a mano a la carpeta del año en Drive |
| 8 | `POST /api/ingestion/process` | Descargaba los archivos pendientes al disco, sin importarlos | Nada en la API. La descarga la hace `POST /api/import`, a memoria |

- **Código de error retirado:** `LOCAL_COPY_NOT_FOUND` (404). Solo lo devolvía la
  ruta 7; ya no lo emite ninguna ruta.
- **Lo que NO cambia:** [`POST /api/import`](#post-apiimport) devuelve el mismo
  informe, con los mismos campos; lo único distinto es que ya no deja una copia
  del archivo en el disco. [`GET /api/ingestion/pending`](#get-apiingestionpending)
  devuelve lo mismo que antes.
- **Qué lee cada parser** sigue descrito en las secciones «Qué lee el parser de
  `<banco>`», más abajo: es lo que `POST /api/import` aplica a cada archivo.
- **Para ver qué entiende un parser de un archivo sin importarlo** ya no hay ruta:
  hay un comando de terminal, `pnpm run parse-file <banco> <ruta-del-archivo>`,
  que enseña solo recuentos y forma y no guarda nada.
- El porqué está en el ADR-032 de `docs/architecture.md`.

> ⚠️ **BREAKING CHANGE (feature 64 `retire-recurring-expenses`, 2026-10-25).**
> `GET /api/recurring-expenses` **ha desaparecido**: una petición responde ahora
> **404** con el cuerpo de error estándar
> (`{ "statusCode": 404, "code": "NOT_FOUND", "message": "…" }`). No se mantiene
> alias. **El frontend ya no la llamaba**: su feature 37 quitó la pantalla que la
> usaba (`Monthly cost`), así que no necesita cambios.

| # | Ruta retirada | Qué hacía | Qué se usa ahora |
| --- | --- | --- | --- |
| 9 | `GET /api/recurring-expenses` | Cuánto cuesta un mes (features 58 y 59): los recibos uno por uno, las transferencias a personas y el gasto variable por categoría, cada uno como media de los 12 meses anteriores, con sus movimientos y el total. Solo lectura | [`GET /api/expenses-by-category`](#get-apiexpenses-by-category) (feature 63): lo gastado por categoría en un mes o un año natural, separado en fijo y variable, frente al periodo con que se compara |

- **Lo que NO cambia:** [`GET /api/expenses-by-category`](#get-apiexpenses-by-category)
  responde igual que antes, y las sumas de las demás rutas tampoco cambian. No
  hay migración: la ruta no tenía tabla propia.
- El porqué está en el ADR-041 de `docs/architecture.md` (y la decisión de la
  ruta retirada, en el ADR-037).

## Errores

Toda respuesta de error de la API (validación, no encontrado, error interno,
ruta inexistente) usa el mismo cuerpo:

```json
{ "statusCode": 404, "code": "NOT_FOUND", "message": "Account not found" }
```

- `statusCode`: el código HTTP de la respuesta, repetido en el cuerpo.
- `code`: identificador **estable** para máquinas; el frontend puede
  discriminar por él (además de por el código HTTP).
- `message`: texto para humanos; **puede cambiar sin aviso**, no programar
  lógica contra él.

Códigos estables:

| `code`                  | HTTP | Cuándo                                                     |
| ----------------------- | ---- | ---------------------------------------------------------- |
| `BAD_REQUEST`           | 400  | La petición está mal formada **antes** de llegar al esquema de la ruta: cuerpo vacío con `Content-Type: application/json`, JSON mal escrito, `Content-Length` que no cuadra con lo enviado. Es culpa de quien llama, no una avería: hasta la feature 35 (2026-08-30) todos estos casos salían como `500 INTERNAL_SERVER_ERROR`. |
| `PAYLOAD_TOO_LARGE`     | 413  | El cuerpo de la petición supera el límite del servidor. Desde la feature 35 (2026-08-30). |
| `UNSUPPORTED_MEDIA_TYPE`| 415  | El `Content-Type` enviado no lo sabe leer ningún parser del servidor (la API habla `application/json`). Desde la feature 35 (2026-08-30). |
| `VALIDATION_ERROR`      | 400  | El body o los params no cumplen el esquema de la ruta, o la operación es incoherente (p. ej. subcategoría de una subcategoría). |
| `NOT_FOUND`             | 404  | El recurso pedido no existe, o la ruta no existe.          |
| `CONFLICT`              | 409  | El recurso ya existe (`iban` de cuenta duplicado, o categoría duplicada `(parentId, kind, name)` al crearla o renombrarla), o la operación chocaría con lo que hay: borrar una categoría **en uso** (con movimientos o con subcategorías) responde 409 sin borrar nada. |
| `NOT_UTF8`              | 422  | Los **bytes** de un fichero no son UTF-8 válido (típicamente guardado en cp1252/ANSI por el editor). El fichero se **rechaza entero**; nunca se decodifica ni se repara. Como `MISSING_ACCOUNT_DATA`, viaja **dentro del informe de un fichero** en una respuesta 200, no como cuerpo de error HTTP. |
| `INVALID_IBAN`          | 422  | El IBAN recibido no es un IBAN: forma incorrecta, longitud que no es la de su país, o **dígito de control mod-97 que no cuadra** (un dígito mal tecleado). Lo aplican por igual `POST /api/accounts` —donde sí es cuerpo de error HTTP— y los tres parsers de banco, donde **rechaza el fichero entero** y viaja dentro del informe de ese fichero en un 200. Nunca se crea una cuenta con él. Desde la feature 21 (2026-08-18). |
| `UNEXPECTED_ENCODING`   | 422  | Un fichero **no llega en la codificación que emite su banco**, y es el propio fichero el que lo dice: o no declara ninguna, o declara otra distinta. Se **rechaza entero**; nunca se lee «por si acaso». No es `NOT_UTF8`: allí el fichero está mal guardado y la solución es volver a guardarlo, aquí puede estar perfecto y venir en otra codificación. Viaja **dentro del informe de un fichero** en un 200. Desde la feature 19 (2026-08-19). **Desde la feature 22 (2026-08-19) cubre también el caso inverso:** el fichero declara una codificación y sus bytes **son de otra** (un editor lo reabrió y lo reguardó en UTF-8). Mismo código y mismo 422 porque la familia del fallo y el remedio son los mismos —se rechaza entero—; lo que cambia es el **motivo**, que dice si los caracteres siguen ahí (guárdalo con Western/Windows-1252) o si ya se han perdido (vuelve a descargarlo del banco). Ver ADR-023. |
| `MISSING_ACCOUNT_DATA`  | 422  | Los metadatos de un extracto no bastan para resolver la cuenta (falta el `iban` en el fichero y su banco no tiene exactamente una cuenta dada de alta). **Ya no está reservado:** desde la feature 12 lo emite `POST /api/import` **dentro del informe de un fichero**, en una respuesta 200, no como cuerpo de error HTTP (ver la nota más abajo). |
| `INTERNAL_SERVER_ERROR` | 500  | Error inesperado; el cuerpo no expone detalles internos.   |
| `DRIVE_CONNECTION_ERROR`| 503  | No se puede hablar con Google Drive (token caducado, API deshabilitada, scope insuficiente…). |
| `UNKNOWN_BANK`          | 404  | El banco (con formato válido) no está registrado en Drive. **Reservado** (interno; ningún endpoint lo devuelve todavía). |

> **Nota (errores de quien llama, feature "client-errors-are-not-500",
> 2026-08-30):** la API distingue **tres familias** por el rango del código HTTP,
> y el frontend puede decidir mirando solo eso:
>
> | Rango | Qué significa para el frontend |
> | ----- | ------------------------------ |
> | `2xx` | Fue bien. |
> | `4xx` | **Corrige la petición y vuelve a intentarlo.** La culpa es de quien llama y reintentar lo mismo dará el mismo resultado. |
> | `5xx` | **El backend falló.** La petición puede estar bien; reintentar tiene sentido. |
>
> Códigos HTTP que puede devolver la API hoy: **200** y **201** (camino feliz),
> **400** (`VALIDATION_ERROR` o `BAD_REQUEST`), **404** (`NOT_FOUND`), **409**
> (`CONFLICT`), **413** (`PAYLOAD_TOO_LARGE`), **415**
> (`UNSUPPORTED_MEDIA_TYPE`), **422** (los códigos de contenido inutilizable:
> `NOT_UTF8`, `INVALID_IBAN`, `UNEXPECTED_ENCODING`, `MISSING_ACCOUNT_DATA`),
> **500** (`INTERNAL_SERVER_ERROR`) y **503** (`DRIVE_CONNECTION_ERROR`, y el
> cuerpo propio de readiness de `/health*`).
>
> Cómo se decide, para que no haya sorpresas: un error que **el propio servidor
> HTTP ya clasificó como 4xx** conserva su código de estado; **todo lo demás sale
> como 500 con cuerpo genérico**. No hay una lista de casos escrita a mano, así
> que un error de petición que hoy no esté en la tabla saldrá igualmente con su
> 4xx y no como una avería del servidor. El `code` del cuerpo se deriva del
> **estado HTTP** (400 → `BAD_REQUEST`, 413 → `PAYLOAD_TOO_LARGE`, 415 →
> `UNSUPPORTED_MEDIA_TYPE`) y **nunca** es un identificador interno del framework:
> el vocabulario de `code` es el de esta tabla y solo cambia con una feature.
> El `message` de estos casos es una frase fija del servidor HTTP, verificada una
> a una para que no cuente nada de dentro; si alguna llevara un valor interpolado,
> el cuerpo recibe el texto estándar del estado (`Bad Request`) y el detalle
> completo se queda **solo en el log**. Como siempre: programa contra `statusCode`
> y `code`, nunca contra `message`.
>
> **Nota (`MISSING_ACCOUNT_DATA`, feature "import", 2026-08-12):** es el **único**
> código estable que **no** viaja como cuerpo de error HTTP. La importación reporta
> por fichero dentro de un 200 (un fichero roto no invalida los demás), así que este
> código aparece en `files[].error.code` de `POST /api/import`. Su `message` pide
> escribir el IBAN **una vez** en el fichero; ninguna cuenta se crea nunca sin IBAN.
>
> **Nota (`INVALID_IBAN`, feature "iban-normalization", 2026-08-18):** el IBAN se
> **normaliza** (sin espacios —tampoco los interiores— y en mayúsculas) y se
> **valida** (forma, longitud del país y dígito de control mod-97) en un único
> sitio, [`src/lib/iban.ts`](../src/lib/iban.ts), que usan los tres bancos y el
> alta de cuenta. Antes se guardaba literal, así que el mismo IBAN escrito con y
> sin espacios creaba **dos cuentas**, sin aviso. El `message` nombra el problema
> en castellano (`el iban de la línea 2 no es válido: el dígito de control no
> cuadra`) y **nunca repite el IBAN**. Ver ADR-021.
>
> **Nota (`NOT_UTF8`, feature "statement-encoding-guard", 2026-08-15):** todo
> fichero que entra por un parser se descodifica en **UTF-8 estricto**
> ([`src/lib/utf8.ts`](../src/lib/utf8.ts)). Un byte que no sea UTF-8 válido
> **rechaza el fichero entero** en vez de convertirse en `�` en silencio, que es
> lo que ocurría hasta hoy: un extracto guardado en cp1252 se parseaba sin un solo
> fallo y dejaba `SUSCRIPCI�N PREMIUM` de forma irreversible. El backend **no
> aprende cp1252** ni adivina codificaciones: el `message` dice qué byte y qué
> línea, y pide volver a guardar el fichero en UTF-8. Aparece en
> `files[].error.code` de `POST /api/import`.
>
> **Nota (`UNEXPECTED_ENCODING`, feature "openbank-statement", 2026-08-19):** la
> regla de arriba se **acota, no se rompe** (ADR-022). Lo que escribe **el humano**
> sigue teniendo que ir en UTF-8; lo que **emite el banco** se lee con la
> codificación de ese banco, declarada en su parser. Openbank exporta en cp1252 y
> se lee con `decodeCp1252Strict` ([`src/lib/cp1252.ts`](../src/lib/cp1252.ts)).
> Como cp1252 mapea los 256 bytes y **no puede fallar**, ese parser exige que el
> fichero **declare** su codificación (`<meta … charset=iso-8859-1 />`): si no la
> declara, o declara otra, el fichero se rechaza entero con este código. Sin esa
> guardia, un fichero que llegara en UTF-8 entraría con los 200 conceptos en
> mojibake y **sin un solo error**. Aparece en `files[].error.code` de
> `POST /api/import`.
>
> **Nota (`UNEXPECTED_ENCODING`, feature "encoding-mismatch-guard", 2026-08-19):**
> el mismo código cubre el desajuste **al revés**, que es el que pasó de verdad ese
> día: el fichero **declara** `iso-8859-1` y sus bytes **están guardados en UTF-8**,
> porque un editor lo reabrió y le dio a guardar dejando el `<meta>` intacto. Se
> detecta por un **hecho**, no por una corazonada —un cp1252 con acentos **no es**
> UTF-8 válido, así que unos bytes que sí lo son, con secuencias multibyte, no los
> escribió el banco— y **nunca** se adivina ni se repara nada. Un fichero puramente
> ASCII **no** lo dispara: ahí las dos lecturas son los mismos bytes. El `message`
> distingue dos situaciones: **reguardado** (los acentos siguen ahí → guárdalo con
> la codificación *Western (Windows-1252)*) y **reguardado con `U+FFFD` dentro**
> (los acentos **ya se han perdido** → vuelve a descargarlo del banco). Antes de
> esta feature ese fichero acababa en `VALIDATION_ERROR` diciendo que **no era un
> extracto de este banco**, que era falso. Ver ADR-023.
>
> **Nota (`DRIVE_CONNECTION_ERROR`, actualizada en la feature "drive-read",
> 2026-08-03):** desde la feature 5 este código **sí** sale en el cuerpo de error
> estándar. El endpoint de ingesta (`GET /api/ingestion/pending`) lo devuelve con
> `{ statusCode, code, message }`
> cuando falla una operación de Drive de nivel superior (p. ej. no se pueden ni
> listar los bancos). El `message` va **sanitizado** (nunca incluye token ni URL
> firmada). Nota histórica: hasta la feature 4 ningún endpoint de dominio lo
> devolvía; `GET /health/drive` sigue respondiendo con su cuerpo de readiness
> propio (`{ status, drive }`), no con el cuerpo de error estándar. `UNKNOWN_BANK`
> continúa **reservado**: la ingesta descubre los bancos por carpeta, no los
> resuelve por nombre, así que no lo emite.

> **Nota (feature "drive-structure", 2026-07-25):** la feature 4 (estructura en
> Drive: crear carpetas, subir y mover archivos) se resolvió como **servicio
> interno** (funciones en `src/lib/drive-structure.ts`), **sin endpoints de API**
> — razón en `specs/04-drive-structure/design.md` §5 y §7. Por eso este contrato **no
> gana endpoints** en esta feature. Añade sin embargo el código de error nuevo
> `UNKNOWN_BANK` (404) a la tabla de arriba, también **reservado** (interno; lo
> devolverá la feature que exponga la operación de cara al cliente, p. ej. la
> ingesta). Tanto `DRIVE_CONNECTION_ERROR` como `UNKNOWN_BANK` quedan documentados
> pero sin superficie HTTP todavía.

> **Nota de cambio (feature "foundations", 2026-07-11):** hasta ahora el
> cuerpo de error era `{ "message": "STRING" }` (y los errores de validación
> o de ruta inexistente salían con el formato default de Fastify). Ahora todo
> error responde con `{ statusCode, code, message }`. **No es breaking** para
> el frontend: los códigos HTTP no cambian y el contrato vigente indicaba
> discriminar por código HTTP, no por el cuerpo; este formato ya estaba
> anunciado aquí como previsto.

> ⚠️ **BREAKING CHANGE (feature "data-model", 2026-08-06).** El modelo `Expense`
> y los endpoints `/api/expenses` (GET lista, GET `:id`, POST, DELETE) del
> bootstrap **han desaparecido**: eran un placeholder de prueba, no el modelo del
> flujo. Cualquier petición a `/api/expenses*` responde ahora **404
> `NOT_FOUND`**. La `Category` del bootstrap (solo `id`/`name`) también se ha
> reemplazado por la nueva (con `kind` y `parentId`). En su lugar están los
> modelos y endpoints del flujo real: `Account`, `Category`, `Movement` y
> `/api/accounts`, `/api/categories`, `/api/movements`. **Aún NO consumido por el
> frontend**; su feature correspondiente se planifica contra estos nombres.

## Modelos

### `Account`

Una cuenta **bancaria**. No existe cuenta de efectivo: el efectivo se ve a través
de los movimientos que reporta el banco (retiradas de cajero).

| Campo            | Tipo                        | Descripción                                                     |
| ---------------- | --------------------------- | --------------------------------------------------------------- |
| `id`             | number                      | Identificador.                                                   |
| `iban`           | string                      | IBAN **único**, normalizado a mayúsculas y sin espacios. Clave natural de la cuenta. |
| `bank`           | string                      | Nombre del banco (p. ej. `"bankinter"`).                        |
| `alias`          | string                      | Alias legible. Si no se envía, se deriva de `bank` + últimos 4 del IBAN. |
| `type`           | `"checking"` \| `"savings"` | Tipo de cuenta. Def. `"checking"`. **No existe `cash`**.         |
| `initialBalance` | string (decimal)            | Punto de partida del saldo. **Desde la feature 31 solo actúa en una cuenta sin ancla y sin un solo saldo por movimiento** (una cuenta creada a mano que nunca vio un extracto). En cuanto la cuenta tiene ancla, no interviene en `balance`. |
| `balance`        | string (decimal)            | **Calculado por petición** (no se almacena). Desde la feature 31 hay **una sola fórmula**: el importe del **punto de anclaje efectivo** más el neto de los movimientos **estrictamente posteriores** a él (`(bookingDate, daySequence)` mayor). El punto de anclaje efectivo es el más reciente entre el ancla guardada de la cuenta (`balanceAnchor`) y el movimiento más reciente que trae `balanceAfter`; en empate exacto gana el ancla, que sale del preámbulo del extracto. Sin ancla y sin ningún `balanceAfter`, y solo entonces, se calcula como `initialBalance` + ingresos − gastos. |
| `balanceAnchor`     | string (decimal) \| null | Importe del ancla de la cuenta, tal cual lo escribió el archivo. `null` = **la cuenta todavía no está anclada** (nunca `"0.00"`, que es un ancla real). No se recalcula ni se reescribe: un extracto nuevo no lo pisa. |
| `balanceAnchorDate` | string (`YYYY-MM-DD`) \| null | Fecha del movimiento al que corresponde el ancla. `null` con la cuenta sin anclar. Va **siempre** en pareja con `balanceAnchor`: o los dos con valor o los dos a `null` (lo garantiza un `CHECK` en la base). |
| `createdAt`      | string (ISO)                | Fecha de creación del registro.                                  |
| `updatedAt`      | string (ISO)                | Fecha de última modificación.                                    |

### `Category`

Catálogo jerárquico de **un solo nivel** (una categoría raíz puede tener
subcategorías; una subcategoría no puede tener hijas). El banco no manda
categorías: el catálogo lo da de alta el usuario.

| Campo       | Tipo                          | Descripción                                                        |
| ----------- | ----------------------------- | ------------------------------------------------------------------ |
| `id`        | number                        | Identificador.                                                      |
| `name`      | string                        | Nombre. Único dentro de `(parentId, kind)`; dos **raíces** con el mismo `kind` y `name` no pueden coexistir. |
| `kind`      | `"expense"` \| `"income"`     | Tipo de la categoría.                                               |
| `parentId`  | number \| null                | Id de la categoría padre, o `null` si es raíz.                      |
| `isFixed`   | boolean                       | **Desde la feature 63.** `true` si el humano la ha marcado como gasto fijo. Nace en `false` y solo cambia con [`PATCH /api/categories/:id`](#patch-apicategoriesid). No se hereda: marcar una raíz no marca a sus subcategorías. Solo la lee [`GET /api/expenses-by-category`](#get-apiexpenses-by-category), para repartir el gasto entre fijo y variable. |
| `children`  | `Category[]`                  | Subcategorías embebidas (vacío en una subcategoría y en la respuesta del `POST`). |
| `createdAt` | string (ISO)                  | Fecha de creación.                                                  |

### `Movement`

Un apunte del extracto. **Solo entra por importación** (ver
[`/api/movements`](#get-apimovements)).

| Campo           | Tipo                                                        | Descripción                                                     |
| --------------- | ----------------------------------------------------------- | --------------------------------------------------------------- |
| `id`            | number                                                      | Identificador.                                                   |
| `type`          | `"expense"` \| `"income"` \| `"neutral"`                    | Lo que reportó el banco: el `amount` es **siempre positivo** y el signo lo da el `type`. `neutral` = importe 0 (ni ingreso ni gasto). **No existe `"transfer"`** ni un campo `direction`. |
| `bookingDate`   | string (`YYYY-MM-DD`)                                       | Fecha contable.                                                  |
| `valueDate`     | string (`YYYY-MM-DD`)                                       | Fecha valor.                                                     |
| `amount`        | string (decimal)                                            | Importe **positivo**.                                            |
| `description`   | string                                                      | Descripción tal cual la da el banco.                             |
| `balanceAfter`  | string (decimal) \| null                                    | Saldo **tras** el movimiento, según el extracto; `null` cuando el archivo no lo trae. El más reciente es **candidato a punto de anclaje** de la cuenta, no el `balance` sin más: lo posterior a él se suma encima (ver `balance` en `Account`). Lo traen Bankinter y —desde la feature 31— Openbank. |
| `currency`      | string                                                      | Divisa. Def. `"EUR"` (no hay conversión multi-divisa).           |
| `note`          | string \| null                                              | Anotación manual. Hoy siempre `null`.                            |
| `accountId`     | number                                                      | Id de la cuenta.                                                 |
| `account`       | objeto                                                      | Cuenta embebida: `{ id, iban, bank, alias, type }` (sin `balance`). |
| `categoryId`    | number \| null                                              | Id de la categoría, o `null` (no tener categoría no es una categoría). Se escribe a mano con [`PATCH /api/movements/:id`](#patch-apimovementsid) (feature 37) y [`PATCH /api/movements`](#patch-apimovements) (feature 47); desde la feature 43 también lo escribe la **categorización por reglas** ([`/api/category-rules`](#post-apicategory-rules)), y desde el 2026-10-16 el **cierre automático** ([`POST /api/movements/confirm-all`](#post-apimovementsconfirm-all), que corre también al final de cada importación). Quién la escribió lo dice `categorySource`, justo debajo. |
| `categorySource` | `"manual"` \| `"rule"` \| `"closing"` \| null            | **Desde la feature 60.** De dónde salió la categoría que el movimiento tiene **ahora**. `null` exactamente cuando `categoryId` es `null`. `"manual"` = la puso el humano con `PATCH /api/movements/:id` o `PATCH /api/movements` (también si eligió la misma que ya tenía, o `Otros gastos`); `"rule"` = la puso la categorización por reglas; `"closing"` = la puso el cierre automático (`Otros gastos` / `Otros ingresos`, o las categorías que traiga `POST /api/movements/confirm-all`) porque ninguna regla la reconoció. **Una regla solo reescribe un `"closing"`**, al crearse o cambiarse (ver [`POST /api/category-rules`](#post-apicategory-rules)); un `"manual"` o un `"rule"` no lo toca ninguna regla. Quitar la categoría (`categoryId: null`) deja `categorySource` a `null`. No tiene que ver con `origin` (si el movimiento vino de un extracto). Los movimientos que ya existían antes de la feature: los de las raíz `Otros gastos` / `Otros ingresos`, `"closing"`; el resto con categoría, `"manual"`. |
| `category`      | objeto \| null                                              | Categoría embebida: `{ id, name, kind, parentId }`, o `null` si el movimiento no tiene categoría. |
| `paymentMethod` | `"card"` \| `"cash"` \| `"bank_transfer"` \| `"direct_debit"` \| null | Forma de pago. Hoy siempre `null` (la derivará la feature de reglas). |
| `origin`        | `"imported"` \| `"manual"`                                  | Procedencia. Los movimientos nacen `"imported"`.                 |
| `status`        | `"confirmed"` \| `"pending_review"`                         | Estado de revisión. Nacen `"pending_review"`; se pasa a `"confirmed"` (y se vuelve atrás) con [`PATCH /api/movements/:id`](#patch-apimovementsid) (feature 37). |
| `transferId`    | string \| null                                              | Enlace lógico entre las **dos piernas** de un traspaso entre cuentas propias. Lo escriben dos cosas (ver la nota de abajo): la **detección de traspasos** que corre al final de cada importación (feature 40) y, desde la feature 44, el **enlace manual** `POST /api/transfers` (se deshace con `DELETE /api/transfers/:transferId`). Siempre lo fabrica el servidor: compartido por las dos piernas de cada pareja, `null` en todo lo demás. |
| `excludedFromTotals` | boolean                                                | **Desde la feature 49** (2026-09-27). `true` = el movimiento **no cuenta en las sumas** de `income` y `expense` (los `totals` de [`GET /api/movements`](#get-apimovements) y los `period.totals` de [`GET /api/overview`](#get-apioverview)). **No cambia el importe ni el saldo; solo saca el movimiento de `income` y `expense`**: el `amount`, el `type`, las fechas, la descripción, el `balanceAfter` y el `balance` de su cuenta en `GET /api/accounts` siguen iguales. Todo movimiento nace con `false` (también los que ya existían antes de la feature). Lo escribe **solo el humano**, con [`PATCH /api/movements/:id`](#patch-apimovementsid) o [`PATCH /api/movements`](#patch-apimovements), y se deshace escribiendo `false`. Es independiente de `transferId`: se puede marcar una pierna de un traspaso, y enlazar o deshacer un traspaso no lo cambia. **Desde la feature 57, en un movimiento de depósito la marca no cambia lo que suma**: se guarda, se filtra con `excluded` y se devuelve, pero lo que suma ese movimiento lo dice la regla de [Movimientos de depósito en las sumas](#movimientos-de-depósito-en-las-sumas). Las marcas que ya tenían los movimientos de depósito las quitó la migración de la feature 57. |
| `ownershipDecision` | `"mine"` \| `"not_mine"` \| null                        | **Desde la feature 62.** Lo que decidió el humano sobre si el movimiento es dinero que se mueve **entre sus propias cuentas**: `"mine"` = sí (no cuenta en las sumas), `"not_mine"` = no (cuenta como contaría sin la tabla de cuentas propias). `null` = sin decidir: lo dice el reconocimiento. Lo escribe **solo** [`PATCH /api/movements/:id`](#patch-apimovementsid); ningún importador, ni la detección de traspasos, ni el reconocimiento lo escriben. Todo movimiento nace con `null`. Ver [Movimientos entre tus cuentas en las sumas](#movimientos-entre-tus-cuentas-en-las-sumas). |
| `daySequence`   | number \| null                                              | Posición del movimiento **dentro de su `bookingDate`** (`1` = el primero del día). Fija el orden intradía y forma parte de la clave de deduplicación de importados. |
| `createdAt`     | string (ISO)                                                | Fecha de creación del registro.                                  |
| `updatedAt`     | string (ISO)                                                | Fecha de última modificación.                                    |

> **Traspasos entre cuentas propias.** No se crean desde la app: sus dos
> apuntes ya llegan en los extractos (un `expense` en la cuenta origen y un
> `income` en la destino). La **detección** sigue sin endpoint; lo que sí tiene
> endpoint desde la feature 44 es el **enlace manual** entre dos movimientos ya
> existentes ([`POST /api/transfers`](#post-apitransfers)) y su deshecho
> ([`DELETE /api/transfers/:transferId`](#delete-apitransferstransferid)), y
> desde la feature 49 dos consultas de solo lectura: la lista de las parejas
> enlazadas ([`GET /api/transfers`](#get-apitransfers)) y los grupos dudosos que
> la detección no puede resolver
> ([`GET /api/transfers/ambiguous`](#get-apitransfersambiguous)).
> Lo único propio de un traspaso es
> que ambas piernas comparten un `transferId` y que **no cuentan como gasto ni
> como ingreso** en los totales globales, salvo, desde la feature 57, una pierna
> que sea un movimiento de depósito: esa suma lo que diga su `deposit.countedAmount`
> (ver [Movimientos de depósito en las sumas](#movimientos-de-depósito-en-las-sumas)). El `type` que reportó el banco **no se
> muta** al identificarlo. Además del enlace manual, `transferId` lo escribe la
> **detección de traspasos**
> (feature 40), que corre sola al final de cada pasada de `POST /api/import`:
> empareja las parejas inequívocas (mismo importe,
> `type` opuesto, cuentas distintas, fechas contables a ≤ 3 días naturales, y cada
> pierna es el único candidato posible de la otra) y, desde la feature 41, también
> los grupos dudosos con el **mismo número de salidas que de entradas** en los que
> **cada** salida podría casar con **cada** entrada (todas las combinaciones cruzan
> cuentas y caben en los 3 días): ahí empareja por orden de fecha contable, luego
> posición dentro del día (`daySequence`, ausente ordena como 0), luego `id`. Lo
> que no cumple ni una cosa ni la otra sale en el campo `transfers` del informe de
> la pasada, sin emparejarse.

### `OwnAccount`

**Desde la feature 62** (2026-10-20). Una cuenta o un producto **del humano**, en
cualquier banco, se importe o no: la **tabla de cuentas propias**. Con sus textos
(`texts`) y las formas de su nombre
([`/api/own-accounts/holder-names`](#get-apiown-accountsholder-names)) se reconoce
qué movimiento es dinero que se mueve entre sus propias cuentas (ver
[Movimientos entre tus cuentas en las sumas](#movimientos-entre-tus-cuentas-en-las-sumas)).
Es **independiente** de [`Account`](#account) y de los productos de inversión: no
se enlaza con ellos ni se rellena sola; la escribe el humano entera.

| Campo           | Tipo                         | Descripción |
| --------------- | ---------------------------- | ----------- |
| `id`            | number                       | Identificador. |
| `name`          | string                       | Nombre que le da el humano. Se guarda sin espacios en los extremos. No es único. |
| `bank`          | string                       | Banco. Se guarda sin espacios en los extremos. **No sirve para reconocer nada por sí solo**: solo dice qué textos son el nombre de un banco. |
| `accountNumber` | string \| null               | Número de cuenta, tal cual se escribió. **Solo informativo**: no entra en el reconocimiento. |
| `type`          | `"checking"` \| `"savings"` \| `"investment"` \| `"deposit"` \| `"crypto"` \| `"other"` | Cuenta corriente, cuenta remunerada, inversión (cartera, fondo, ETF), depósito, cripto u otro. |
| `openedAt`      | string (`YYYY-MM-DD`) \| null | Fecha de apertura. **Solo informativa.** |
| `closedAt`      | string (`YYYY-MM-DD`) \| null | Fecha de cierre. **Solo informativa.** No puede ser anterior a `openedAt`. |
| `texts`         | string[]                     | Los textos con los que la cuenta aparece en el concepto de los movimientos, tal cual se escribieron, en el orden en que se guardaron. |
| `createdAt`     | string (ISO)                 | Fecha de creación. |
| `updatedAt`     | string (ISO)                 | Fecha de última modificación (también cuando solo cambian los `texts`). |

```json
{
  "id": 4,
  "name": "Cartera indexada inventada",
  "bank": "Trade Republic",
  "accountNumber": null,
  "type": "investment",
  "openedAt": "2024-03-11",
  "closedAt": null,
  "texts": ["Cartera Indexada Inventada", "Trade Republic"],
  "createdAt": "2026-10-20T09:12:44.000Z",
  "updatedAt": "2026-10-20T09:12:44.000Z"
}
```

### Inversiones — quién las escribe y quién las lee

La capa de inversiones (`InvestmentProduct`, `Valuation` y, desde la feature 26,
`SavingsSnapshot`) existe en la base de datos desde la feature 9
(`docs/data-model.md` §Parte 2, ADR-012). **Desde la feature 26 tiene un escritor**:
`POST /api/import` guarda las cuentas remuneradas de Trade Republic (ver §Importación,
«Archivos de producto»), y **desde la feature 29 también `Valuation`**, con los
productos de MyInvestor (fondo, ETF, cartera gestionada y depósito). **Y desde la
feature 39 tiene un lector**:
[`GET /api/investments/overview`](#get-apiinvestmentsoverview), la vista de solo
lectura que devuelve cada producto con su foto del mes, la variación frente a la
foto anterior y la ganancia total del periodo. Desde la feature 50 tiene un
segundo, [`GET /api/investments/deposits`](#get-apiinvestmentsdeposits) (lo que
generó cada depósito), y desde la feature 67 un tercero,
[`GET /api/investments/gains`](#get-apiinvestmentsgains) (lo que gana o pierde cada
inversión desde que se abrió, vivas y cerradas, con el total de las vivas). Desde la
feature 69, [`GET /api/last-imports`](#get-apilast-imports) lee también las fechas de
sus fotos y de su última importación. Bajo `/api/investments` solo hay `GET`: no hay `POST`,
`PATCH` ni `DELETE` — los datos entran solamente por la importación. **Y desde la feature 42 existe la consulta de
patrimonio neto**: [`GET /api/net-worth`](#get-apinet-worth), que suma el saldo
real de las cuentas y el valor de las inversiones según sus últimas fotos
(`marketValue` + `uninvestedCash` en los productos que fluctúan), sin tocar
ninguna de las dos vistas anteriores.

**`SavingsSnapshot`** — la foto mensual de una cuenta remunerada. Gemela de `Valuation`
en oficio (una fila por producto y fecha, recargar sobrescribe, nada se calcula) y
distinta en contenido: aquí no hay valor de mercado ni ganancia acumulada, hay un saldo
que se mueve con lo que entra, lo que sale y los intereses.

| Campo            | Tipo             | Notas                                              |
| ---------------- | ---------------- | -------------------------------------------------- |
| `productId`      | int              | El `InvestmentProduct` de tipo `savings_account`.   |
| `date`           | `YYYY-MM-DD`     | El día del abono de intereses. Identidad de la foto.|
| `openingBalance` | decimal(10,2)    | Saldo inicial del mes, tal cual se escribió.        |
| `moneyIn`        | decimal(10,2)    | Lo que entró, **sin** los intereses.                |
| `moneyOut`       | decimal(10,2)    | Lo que salió.                                       |
| `interest`       | decimal(10,2)    | Los intereses abonados ese día.                     |
| `balance`        | decimal(10,2)    | Saldo final justo después del abono.                |

Los cinco son **NOT NULL** y **ninguno se calcula**: el cuadre
`openingBalance + moneyIn − moneyOut + interest = balance` lo comprueba el parser
**antes** de escribir, y un archivo que no cuadra no llega a esta tabla.
`@@unique(productId, date)`: una foto por producto y fecha.

> La columna `Movement.productId` que esa feature añadió **no forma parte de esta
> respuesta**: `serializeMovement` mapea campo a campo, así que el `Movement` del
> contrato es exactamente el de la tabla de arriba, sin cambios.

## Endpoints

### `GET /api/accounts`

Lista todas las cuentas, con su `balance` resuelto en la propia petición.

**Respuesta 200**
```json
[
  {
    "id": 1,
    "iban": "ES9820385778983000760236",
    "bank": "bankinter",
    "alias": "bankinter ···0236",
    "type": "checking",
    "initialBalance": "0.00",
    "balance": "9954.63",
    "balanceAnchor": "9954.63",
    "balanceAnchorDate": "2026-07-31",
    "createdAt": "2026-08-06T18:30:00.000Z",
    "updatedAt": "2026-08-06T18:30:00.000Z"
  }
]
```

> `balance` **no es una suma desde cero**: arranca del punto de anclaje —el ancla
> de la cuenta o el saldo del último movimiento del extracto, el que sea más
> reciente— y le suma **solo lo posterior** a ese punto (ver el modelo `Account`).
> Por eso un movimiento importado después de la fecha del extracto **sí** mueve el
> saldo, y uno anterior al ancla **no**: el ancla ya lo contenía.

---

### `GET /api/accounts/:id`

Obtiene una cuenta por su `id` (incluye `balance`).

**Path params**
| Param | Tipo   | Descripción              |
| ----- | ------ | ------------------------ |
| `id`  | number | Id de la cuenta (entero).|

**Respuesta 200** — objeto `Account`.

**Errores**
| Código HTTP | `code`             | Cuándo                              |
| ----------- | ------------------ | ----------------------------------- |
| 400         | `VALIDATION_ERROR` | `id` no es un entero.               |
| 404         | `NOT_FOUND`        | No existe una cuenta con ese `id`.  |

---

### `POST /api/accounts`

Crea una cuenta bancaria.

**Body**
| Campo            | Tipo   | Obligatorio | Reglas                                                        |
| ---------------- | ------ | ----------- | ------------------------------------------------------------- |
| `iban`           | string | sí          | No vacío (`minLength: 1`). Se **normaliza** (mayúsculas, sin espacios, tampoco los interiores) y se **valida** (forma, longitud del país y dígito de control mod-97). Misma regla exacta que la vía de los ficheros de banco (ADR-021). |
| `bank`           | string | sí          | No vacío (`minLength: 1`).                                     |
| `alias`          | string | no          | No vacío. Def.: `"<bank> ···<4 últimos del IBAN>"`.            |
| `type`           | string | no          | `"checking"` \| `"savings"`. Def. `"checking"`.                |
| `initialBalance` | number | no          | ≥ 0. Def. `0`.                                                 |

> No se aceptan propiedades adicionales (`additionalProperties: false`).

**Respuesta 201** — objeto `Account` creado.

**Errores**
| Código HTTP | `code`             | Cuándo                                        |
| ----------- | ------------------ | --------------------------------------------- |
| 400         | `VALIDATION_ERROR` | Falta `iban` o `bank`, o el body no cumple el esquema. |
| 422         | `INVALID_IBAN`     | El `iban` no es un IBAN (forma, longitud del país o dígito de control). No se crea nada. |
| 409         | `CONFLICT`         | Ya existe una cuenta con ese `iban`. Se compara **ya normalizado**: el mismo IBAN escrito con espacios o en minúsculas es un duplicado, no una cuenta nueva. |

> **Alta automática de cuentas al importar.** Existe además un servicio interno
> de find-or-create por IBAN a partir de los metadatos de un extracto
> (`iban` + `bank` son los datos suficientes; si falta alguno no se crea nada y
> se lanza `MISSING_ACCOUNT_DATA`, 422). **No tiene endpoint** en esta feature:
> lo encadenará la feature de importación.

---

### `GET /api/categories`

Lista las categorías **raíz** con sus subcategorías embebidas en `children`.
Las subcategorías no aparecen como elementos de primer nivel.

**Respuesta 200**
```json
[
  {
    "id": 1,
    "name": "Food",
    "kind": "expense",
    "parentId": null,
    "isFixed": false,
    "createdAt": "2026-08-06T18:30:00.000Z",
    "children": [
      {
        "id": 2,
        "name": "Groceries",
        "kind": "expense",
        "parentId": 1,
        "isFixed": false,
        "createdAt": "2026-08-06T18:31:00.000Z",
        "children": []
      }
    ]
  }
]
```

---

### `POST /api/categories`

Crea una categoría raíz (sin `parentId`) o una subcategoría (con `parentId`).

**Body**
| Campo      | Tipo   | Obligatorio | Reglas                                                  |
| ---------- | ------ | ----------- | ------------------------------------------------------- |
| `name`     | string | sí          | No vacío (`minLength: 1`).                              |
| `kind`     | string | sí          | `"expense"` \| `"income"`.                              |
| `parentId` | number | no          | Entero. El padre debe existir, **ser raíz** y tener el **mismo `kind`**. |

> No se aceptan propiedades adicionales (`additionalProperties: false`).
> `isFixed` no está entre los campos del body: una categoría nueva nace siempre
> con `isFixed: false`, y se marca después con
> [`PATCH /api/categories/:id`](#patch-apicategoriesid).

**Respuesta 201** — objeto `Category` creado (con `isFixed: false` y `children: []`).

**Errores**
| Código HTTP | `code`             | Cuándo                                                            |
| ----------- | ------------------ | ----------------------------------------------------------------- |
| 400         | `VALIDATION_ERROR` | El body no cumple el esquema; el `parentId` ya es una subcategoría (solo se admite un nivel); el `kind` no coincide con el del padre. |
| 404         | `NOT_FOUND`        | El `parentId` indicado no existe.                                 |
| 409         | `CONFLICT`         | Ya existe una categoría con ese `(parentId, kind, name)`; en particular, otra **raíz** con el mismo `kind` y `name`. |

> **Lista de arranque.** El comando `pnpm run seed:categories` (feature 37) da de
> alta las 16 categorías de arranque (13 de gasto, 3 de ingreso, todas raíz). Es
> **idempotente**: crea solo las que faltan y no toca jamás una fila existente
> (una segunda ejecución crea 0). Lo lanza el humano a mano, **una vez**: nada se
> siembra solo, ni al arrancar ni al migrar. ⚠️ Si se renombra una sembrada y se
> vuelve a ejecutar, el nombre viejo reaparece como categoría nueva.

---

### `PATCH /api/categories/:id`

Renombra una categoría y/o la marca o desmarca como gasto fijo. **Solo cambian
el `name` y, desde la feature 63, `isFixed`**: el `kind` y el `parentId` son
inmutables por esta vía (convertir una categoría de gasto en una de ingreso con
movimientos colgando las volvería incoherentes). Se escribe solo lo que viaja:
mandar solo `isFixed` no toca el nombre, y mandar solo `name` no toca la marca.

**Body** — al menos uno de los dos campos.
| Campo     | Tipo    | Obligatorio | Reglas                     |
| --------- | ------- | ----------- | -------------------------- |
| `name`    | string  | no          | No vacío (`minLength: 1`). |
| `isFixed` | boolean | no          | Literalmente `true` o `false`. `"true"`, `1` o `null` responden **400**: no se convierten a booleano. Marca solo esta categoría: sus subcategorías se quedan como estaban. |

> Cualquier otra propiedad en el body (incluido `kind` o `parentId`) responde
> **400 `VALIDATION_ERROR`**: no se ignora ni se descarta en silencio.

**Respuesta 200** — objeto `Category` actualizado.

**Errores**
| Código HTTP | `code`             | Cuándo                                                            |
| ----------- | ------------------ | ----------------------------------------------------------------- |
| 400         | `VALIDATION_ERROR` | El body no cumple el esquema: `name` vacío (o solo espacios), `isFixed` que no es `true` ni `false`, body vacío, o propiedades distintas de `name` e `isFixed`. |
| 404         | `NOT_FOUND`        | La categoría no existe.                                           |
| 409         | `CONFLICT`         | El nombre nuevo colisiona con otra categoría del mismo `(parentId, kind)`. No se modifica nada. |

---

### `DELETE /api/categories/:id`

Borra una categoría **solo si está libre**: sin movimientos que la usen, sin
subcategorías y —desde la feature 43— sin **reglas de categorización** que la
referencien. Borrar una categoría **jamás borra ni modifica un movimiento**:
si está en uso, la petición se rechaza y hay que quitarla antes de los
movimientos que la llevan (un acto explícito, nunca una des-categorización
masiva en silencio). Con las reglas, igual: primero se borran o se cambian las
reglas que la usan ([`/api/category-rules`](#post-apicategory-rules)).

**Respuesta 204** — sin cuerpo.

**Errores**
| Código HTTP | `code`      | Cuándo                                                            |
| ----------- | ----------- | ----------------------------------------------------------------- |
| 404         | `NOT_FOUND` | La categoría no existe.                                           |
| 409         | `CONFLICT`  | La categoría tiene movimientos asignados, subcategorías o reglas de categorización que la usan (el `message` dice cuántos de cada). No se borra ni se modifica nada. |

---

### `POST /api/category-rules`

Crea una **regla de categorización** (feature 43): «si el concepto del
movimiento **contiene** este texto, ponle esta categoría». La comparación no
distingue mayúsculas ni tildes: `matchText` se guarda **ya normalizado**
(minúsculas, sin tildes, sin espacios en los extremos) y la descripción del
movimiento se normaliza igual al compararla. Además, el `kind` de la categoría
de la regla debe coincidir con el `type` del movimiento: una regla de una
categoría `income` jamás toca un gasto.

**Al crearse, la regla se aplica en la misma petición** (desde la feature 60):
después de guardarla, el servidor ejecuta la pasada de categorización con
**todas** las reglas (no solo la nueva) sobre un alcance más ancho que el de
siempre:

- los movimientos pendientes sin categoría de siempre (sin categoría,
  `pending_review`, `expense` o `income`), **y**
- los movimientos `expense` o `income` cuya categoría puso el cierre automático
  (`categorySource: "closing"`, normalmente en `Otros gastos` u `Otros ingresos`),
  estén confirmados o no.

Lo que **no** toca nunca: un movimiento con `categorySource: "manual"` (la categoría
la puso el humano, aunque sea `Otros gastos`) ni uno con `"rule"` (ya lo
categorizó una regla). Lo que cambia, lo dice el campo `categorization` de la
respuesta. Cada movimiento que la pasada recoloca recibe `categoryId` de la regla y
`categorySource: "rule"` y **nada más**: importes, saldos, `status`, fechas y los
`totals` de `GET /api/movements` quedan idénticos. Un movimiento `"closing"` que
casa con reglas de **dos categorías distintas** no se mueve: se queda donde está y
sale en `categorization.conflicts`. Una regla que apunta a la propia `Otros gastos`
y casa con un `"closing"` lo deja en la misma categoría, pero pasa a `"rule"` y sale
en la lista.

Importar y [`POST /api/category-rules/apply`](#post-apicategory-rulesapply) siguen
mirando **solo** lo pendiente sin categoría: los `"closing"` solo se recolocan al
crear o cambiar una regla.

Para saber **antes de crearla** qué movería esta petición, sin escribir nada:
[`GET /api/category-rules/preview`](#get-apicategory-rulespreview) con el mismo
`matchText` y `categoryId` responde el mismo `categorization` (desde la feature 61).

**Body**
| Campo        | Tipo   | Reglas                                                              |
| ------------ | ------ | ------------------------------------------------------------------- |
| `categoryId` | number | Id de una categoría existente.                                       |
| `matchText`  | string | Al menos **3 caracteres tras normalizar**; único (normalizado) entre todas las reglas. Cualquier otra propiedad en el body es un 400, nunca se descarta en silencio. |

**Respuesta 201** — la regla con su categoría embebida y, desde la feature 60, el
campo `categorization` con lo que hizo la pasada que se ejecutó al guardarla:

```json
{
  "id": 7,
  "matchText": "sintetico gimnasio",
  "categoryId": 4,
  "category": { "id": 4, "name": "Deporte", "kind": "expense", "parentId": null },
  "createdAt": "2026-09-06T10:00:00.000Z",
  "updatedAt": "2026-09-06T10:00:00.000Z",
  "categorization": {
    "categorized": 1,
    "categorizedMovements": [
      {
        "movementId": 315,
        "description": "RECIBO SINTETICO GIMNASIO ENERO",
        "bookingDate": "2026-08-03",
        "amount": "34.95",
        "type": "expense",
        "categoryId": 4,
        "categoryName": "Deporte",
        "rules": [{ "ruleId": 7, "matchText": "sintetico gimnasio" }]
      }
    ],
    "conflictCount": 0,
    "conflicts": [],
    "unmatched": 212
  }
}
```

- Los campos de la regla siguen en la raíz, como antes de la feature 60;
  `categorization` es un campo **nuevo** y **siempre presente**.
- `categorization` tiene **la misma forma** que la respuesta de
  [`POST /api/category-rules/apply`](#post-apicategory-rulesapply) (allí, el
  detalle campo a campo). Cada elemento de `categorizedMovements` es un movimiento
  que **esta** pasada movió: los `"closing"` que pasan a la categoría de la regla y
  los pendientes sin categoría que haya reconocido.
- `unmatched` cuenta los movimientos **de este alcance** que ninguna regla
  reconoció: incluye los `"closing"` que se quedan donde estaban, así que es un
  número distinto del de `POST /api/category-rules/apply`.
- Si la pasada falla a mitad, **la regla queda creada** igualmente: la respuesta
  sigue siendo 201 y el fallo viaja en `categorization.error`, con lo que se
  escribió antes del fallo en `categorized` y `categorizedMovements`.
- Si la regla se rechaza (400, 404, 409), **no se ejecuta la pasada**: no se mueve
  ningún movimiento.

**Errores**
| Código HTTP | `code`             | Cuándo                                                            |
| ----------- | ------------------ | ----------------------------------------------------------------- |
| 400         | `VALIDATION_ERROR` | `matchText` queda con menos de 3 caracteres tras normalizar, falta un campo o sobra una propiedad. |
| 404         | `NOT_FOUND`        | La categoría no existe.                                           |
| 409         | `CONFLICT`         | Ya existe una regla con ese `matchText` normalizado. No se escribe nada. |

---

### `GET /api/category-rules`

**Respuesta 200** — todas las reglas, cada una con su categoría embebida (la
misma forma que la respuesta del `POST`, **sin** `categorization`), ordenadas por
`id`.

---

### `PATCH /api/category-rules/:id`

Cambia `matchText` y/o `categoryId` de una regla, **y nada más** (cualquier
otra propiedad, o un body vacío, es un 400). Las validaciones son las del alta.
Cambiar una regla **no des-categoriza nada**: lo que ya asignó se queda
(`categorySource: "rule"`); se corrige movimiento a movimiento con
`PATCH /api/movements/:id` si hace falta.

**Desde la feature 60, al cambiarla se ejecuta la misma pasada que al crearla**
(ver [`POST /api/category-rules`](#post-apicategory-rules)): todas las reglas, ya
con el cambio, sobre los pendientes sin categoría y los `"closing"`. Nunca toca un
`"manual"` ni un `"rule"`.

**Respuesta 200** — la regla actualizada con su categoría embebida y el campo
`categorization`, con la misma forma y las mismas reglas que en la respuesta 201
del `POST`.

**Errores** — los mismos del `POST`, más `404 NOT_FOUND` si la regla no existe.

---

### `DELETE /api/category-rules/:id`

Borra la regla **sin modificar ningún movimiento**: lo que esa regla
categorizó se queda como está, con la misma categoría y el mismo
`categorySource` (`"rule"`). No ejecuta ninguna pasada de categorización.

**Respuesta 204** — sin cuerpo.

**Errores**
| Código HTTP | `code`      | Cuándo                |
| ----------- | ----------- | --------------------- |
| 404         | `NOT_FOUND` | La regla no existe.   |

---

### `POST /api/category-rules/apply`

Ejecuta **bajo demanda** la pasada de categorización: recorre los movimientos
**elegibles** —sin categoría (`categoryId` a `null`), sin confirmar
(`pending_review`) y de tipo `expense` o `income` (el `neutral`, importe 0,
nunca se categoriza)— y a cada uno le aplica las reglas cuyo `kind` casa con su
`type`. Es el gesto para repasar lo pendiente después de corregir una regla,
sin reimportar nada. Sin body.

Desde la feature 60 su alcance **no cambia**: un movimiento que ya tiene
categoría —también uno en `Otros gastos` con `categorySource: "closing"`— no es
elegible aquí. Los `"closing"` solo los recoloca crear o cambiar una regla (ver
[`POST /api/category-rules`](#post-apicategory-rules)).

- Si las reglas que casan apuntan todas a **una sola categoría**, se escribe
  `categoryId`, `categorySource: "rule"` (desde la feature 60) y **nada más**:
  importes, saldos, `status`, `transferId`, fechas y los totales de
  `GET /api/movements` quedan idénticos.
- Si casan reglas de **dos o más categorías distintas**, no se asigna nada y el
  choque sale en `conflicts` (antes sin categoría que mal categorizado).
- Si no casa ninguna, el movimiento queda sin categoría, visible, y suma a
  `unmatched`.
- La pasada es **idempotente**: ejecutarla dos veces seguidas deja la base
  idéntica y la segunda vez responde `categorized: 0` y `categorizedMovements: []`
  sobre lo ya asignado.

**Respuesta 200**

```json
{
  "categorized": 2,
  "categorizedMovements": [
    {
      "movementId": 198,
      "description": "COMPRA SINTETICO COLMADO NORTE",
      "bookingDate": "2026-08-11",
      "amount": "41.37",
      "type": "expense",
      "categoryId": 4,
      "categoryName": "Supermercado",
      "rules": [
        { "ruleId": 3, "matchText": "sintetico colmado" },
        { "ruleId": 12, "matchText": "colmado norte" }
      ]
    },
    {
      "movementId": 204,
      "description": "SINTETICO ABONO MENSUAL",
      "bookingDate": "2026-08-13",
      "amount": "1503.50",
      "type": "income",
      "categoryId": 9,
      "categoryName": "Nómina",
      "rules": [{ "ruleId": 5, "matchText": "sintetico abono" }]
    }
  ],
  "conflictCount": 1,
  "conflicts": [
    {
      "movementId": 210,
      "description": "PAGO SINTETICO EJEMPLO",
      "bookingDate": "2026-08-14",
      "matches": [
        { "ruleId": 3, "matchText": "sintetico", "categoryId": 4, "categoryName": "Supermercado" },
        { "ruleId": 9, "matchText": "ejemplo", "categoryId": 6, "categoryName": "Compras" }
      ]
    }
  ],
  "unmatched": 5,
  "error": { "code": "…", "message": "…  (solo presente si la pasada falló)" }
}
```

**`categorizedMovements`** (feature 56) dice **qué** movimientos categorizó la
pasada, no solo cuántos: un elemento por cada movimiento al que **esta** pasada le
escribió `categoryId`.

- **Siempre presente**; `[]` si no se escribió ninguno.
- **Tiene exactamente tantos elementos como diga `categorized`.** La lista va
  **completa**: no se acota ni se pagina.
- Ordenada por `movementId` **ascendente**.
- Los movimientos que salen en `conflicts` o que suman a `unmatched` **no** están
  en la lista: a esos no se les escribió nada.
- Un movimiento que otra petición cambió entre la lectura y la escritura de la
  pasada (por ejemplo, se confirmó a mano) no se escribe: ni suma a `categorized`
  ni sale en la lista.
- Si la pasada falla a mitad (`error` presente), la lista trae los movimientos que
  **sí** se escribieron antes del fallo, y sigue cuadrando con `categorized`.

Cada elemento:

| Campo | Tipo | Qué es |
| --- | --- | --- |
| `movementId` | number | Id del movimiento. Se llama igual que en cada elemento de `conflicts`. |
| `description` | string | Concepto del movimiento, tal como está guardado (sin normalizar). Igual que en `conflicts`. |
| `bookingDate` | string | Fecha del movimiento, `YYYY-MM-DD`. Igual que en `conflicts`. |
| `amount` | string | Importe: decimal **positivo** con dos decimales, con el mismo formato que `amount` en [`GET /api/movements`](#get-apimovements). El signo lo lleva `type`. |
| `type` | string | `"income"` o `"expense"`. Nunca `"neutral"`: un movimiento neutral no es elegible. |
| `categoryId` | number | Id de la categoría que se le escribió. Es el `categoryId` que devuelve después `GET /api/movements` para ese movimiento. |
| `categoryName` | string | Nombre de esa categoría. |
| `rules` | array | Las reglas que casaron, **todas**, cada una con `ruleId` (number) y `matchText` (string, normalizado). Al menos una; puede haber más, porque dos reglas de la misma categoría no chocan. Ordenadas por `ruleId` ascendente. |

Es el mismo objeto que viaja en el campo `categorization` del informe de
`POST /api/import` (ver allí el detalle del resto de campos), **incluido
`categorizedMovements`**: el frontend valida una sola forma para las dos respuestas.

> **Reglas de arranque.** Existe un borrador de reglas iniciales que se siembra
> con `pnpm run seed:category-rules` (idempotente: la segunda ejecución crea 0;
> una regla cuya categoría ya no exista —renombrada— se lista en vez de
> sembrarse). Nada siembra reglas por su cuenta: ni la migración ni el arranque.

---

### `GET /api/category-rules/suggestions`

**Desde la feature 61.** La lista de reglas propuestas: los conceptos que más se
repiten entre los movimientos que una regla todavía puede recolocar, cada uno con
el texto de regla que se propone y los movimientos que recogería. Es **de solo
lectura**: **no escribe nada** en la base (ni movimientos, tampoco su `updatedAt`,
ni reglas) y no guarda las propuestas; se calculan cada vez que se piden. **No crea
reglas ni cambia categorías**: para aplicar una propuesta, el cliente elige una
categoría y hace el [`POST /api/category-rules`](#post-apicategory-rules) de
siempre con su `matchText`.

Sin parámetros ni body.

**De qué movimientos sale.** Del mismo alcance que mira crear una regla: los
`expense` / `income` pendientes sin categoría y los de `categorySource: "closing"`
(normalmente en `Otros gastos` / `Otros ingresos`). Nunca de un `"manual"` ni de un
`"rule"`. De ellos, el texto propuesto solo se saca de los que **no casa ninguna
regla existente** de su mismo tipo: un concepto que ya recoge una regla no se
propone.

**Cómo se saca el texto propuesto** de la descripción de un movimiento, en este
orden:

1. Se normaliza igual que `matchText` al guardar una regla: minúsculas, sin tildes,
   sin espacios en los extremos.
2. Si contiene la palabra `concepto` precedida de un espacio o una coma, y no al
   principio, se corta desde ahí (lo que sigue es el texto libre que escribe quien
   hace una transferencia o un bizum).
3. Si empieza por entre 1 y 24 caracteres formados solo por letras, puntos y
   espacios seguidos de `/` (la palabra del banco: `RECIBO /`, `TRANSF /`,
   `ANUL. /`…), se quita esa parte, la barra y los espacios que la siguen.
4. Se toma el primer tramo de palabras seguidas que no llevan ningún dígito, tal
   como está escrito (se corta en el primer número: tienda, referencia, fecha).
5. Se quitan del principio y del final los caracteres que no son letra ni dígito.

El resultado es siempre un trozo seguido de la descripción normalizada, así que una
regla con ese texto recoge el movimiento del que salió. Ejemplos inventados:

| Descripción | Texto propuesto |
| --- | --- |
| `RECIBO /Academia Ficticia Norte` | `academia ficticia norte` |
| `SUPERMERCADO INVENTADO 4521` | `supermercado inventado` |
| `TRANSF ENVIO, CONCEPTO alquiler ficticio` | `transf envio` |
| `8812 KIOSCO DE PRUEBA` | `kiosco de prueba` |
| `ABC 1234` | ninguno (menos de 5 caracteres) |

**Qué propuestas salen:**

- Un texto propuesto con **menos de 5 caracteres** no se propone (un texto tan
  corto casa dentro de otras palabras y se lleva conceptos que no tienen que ver).
- Una propuesta que recoge **menos de 3 movimientos** no sale.
- **No se propone un texto que ya es el `matchText` de una regla**, de cualquier
  tipo (también de una regla de ingresos para una propuesta de gastos): `matchText`
  es único entre todas las reglas, así que crearla daría 409.
- `movements` son los movimientos a los que crear la regla con ese texto, y una
  categoría de ese `kind`, les **escribiría la categoría por esa regla**. Se calcula
  con la misma función que decide qué escribe `POST /api/category-rules`. Un
  movimiento que contiene el texto pero que ya casa con una regla existente **no
  cuenta**: al crear la regla chocaría o iría a la categoría de la otra.
- Si todos los movimientos de una propuesta los recoge también otra del mismo
  `kind` con más movimientos (o con los mismos y un texto más corto; a igualdad de
  longitud, la primera en orden alfabético), solo sale la otra.
- La lista **no se corta**: salen todas las que cumplen lo anterior. Sin ninguna,
  `[]`.

**Respuesta 200** — un array ordenado por `movementCount` **descendente** y, a
igualdad, por `matchText` ascendente:

```json
[
  {
    "matchText": "supermercado inventado",
    "kind": "expense",
    "movementCount": 4,
    "movements": [
      { "movementId": 412, "description": "SUPERMERCADO INVENTADO 4521", "bookingDate": "2026-07-03", "amount": "23.87" },
      { "movementId": 418, "description": "SUPERMERCADO INVENTADO 0087", "bookingDate": "2026-07-11", "amount": "41.06" },
      { "movementId": 433, "description": "SUPERMERCADO INVENTADO 4521", "bookingDate": "2026-08-02", "amount": "17.39" },
      { "movementId": 451, "description": "SUPERMERCADO INVENTADO 4521", "bookingDate": "2026-08-19", "amount": "36.72" }
    ],
    "manualMatches": 1
  },
  {
    "matchText": "academia ficticia norte",
    "kind": "expense",
    "movementCount": 3,
    "movements": [
      { "movementId": 405, "description": "RECIBO /Academia Ficticia Norte", "bookingDate": "2026-07-01", "amount": "48.50" },
      { "movementId": 437, "description": "RECIBO /Academia Ficticia Norte", "bookingDate": "2026-08-01", "amount": "48.50" },
      { "movementId": 466, "description": "RECIBO /Academia Ficticia Norte", "bookingDate": "2026-09-01", "amount": "48.50" }
    ],
    "manualMatches": 0
  },
  {
    "matchText": "cooperativa sintetica",
    "kind": "income",
    "movementCount": 3,
    "movements": [
      { "movementId": 409, "description": "ABONO /Cooperativa Sintetica 07", "bookingDate": "2026-07-02", "amount": "126.35" },
      { "movementId": 440, "description": "ABONO /Cooperativa Sintetica 08", "bookingDate": "2026-08-04", "amount": "118.90" },
      { "movementId": 468, "description": "ABONO /Cooperativa Sintetica 09", "bookingDate": "2026-09-03", "amount": "131.12" }
    ],
    "manualMatches": 0
  }
]
```

| Campo | Tipo | Qué es |
| --- | --- | --- |
| `matchText` | string | El texto propuesto, ya normalizado: es el `matchText` que guardaría `POST /api/category-rules` con él. |
| `kind` | string | `"expense"` o `"income"`: de qué tipo son sus movimientos, y de qué `kind` tiene que ser la categoría de la regla. Gastos e ingresos se proponen por separado. |
| `movementCount` | number | Cuántos movimientos recogería. Siempre igual a la longitud de `movements`; al menos 3. |
| `movements` | array | Esos movimientos, por `movementId` ascendente, completos (sin acotar ni paginar). Cada uno con `movementId` (number), `description` (string, tal como está guardada), `bookingDate` (`YYYY-MM-DD`) y `amount` (decimal **positivo** con dos decimales, como en [`GET /api/movements`](#get-apimovements)). |
| `manualMatches` | number | Cuántos movimientos con `categorySource: "manual"` del mismo tipo contienen el texto. **No cuentan** en `movementCount` ni salen en `movements`: ninguna regla toca lo puesto a mano. Sirve para saber que el texto también aparece en movimientos que el humano categorizó él mismo. |

**El número es el que mueve la regla.** Creando justo después la regla con ese
`matchText` y una categoría de ese `kind`, los movimientos que la respuesta del
`POST` trae en `categorization.categorizedMovements` **con el id de la regla nueva
en `rules`** son exactamente los de `movements`. Solo puede diferir si entre las dos
peticiones cambian los movimientos o las reglas. Para ver la respuesta exacta del
`POST` antes de hacerlo, con la categoría elegida, está
[`GET /api/category-rules/preview`](#get-apicategory-rulespreview).

**Errores** — ninguno propio: sin parámetros, solo puede fallar con un 500.

---

### `GET /api/category-rules/preview`

**Desde la feature 61.** Dice qué haría crear una regla **sin crearla**: responde
en `categorization` lo mismo que respondería en ese momento
[`POST /api/category-rules`](#post-apicategory-rules) con ese `matchText` y ese
`categoryId`. Es **de solo lectura**: **no escribe nada** en la base (ni
movimientos, tampoco su `updatedAt`, ni reglas). El número que da es el que
movería la regla al crearla, no una estimación: sale de la misma función que
decide qué escribe el `POST`, sobre los mismos movimientos (los pendientes sin
categoría y los `"closing"`; nunca un `"manual"` ni un `"rule"`) y con todas las
reglas existentes más la nueva.

Pide la categoría porque sin ella no se sabe si la regla chocará con otra.

**Parámetros (query string)** — los dos obligatorios; cualquier otro parámetro es un
400, nunca se descarta en silencio. En la URL, `matchText` va codificado
(`?matchText=Kiosco%20de%20Prueba&categoryId=6`).

| Parámetro    | Tipo   | Reglas |
| ------------ | ------ | ------ |
| `matchText`  | string | El texto de la regla, como se le mandaría al `POST`. Las mismas reglas: al menos **3 caracteres tras normalizar** y sin regla con ese mismo texto normalizado. |
| `categoryId` | number | Id de una categoría existente. |

Este endpoint no tiene mínimo de 3 movimientos ni de 5 caracteres en el texto (eso
es de [`GET /api/category-rules/suggestions`](#get-apicategory-rulessuggestions)):
vale para cualquier texto que el `POST` aceptaría.

**Respuesta 200**

```json
{
  "matchText": "kiosco de prueba",
  "categoryId": 6,
  "categorization": {
    "categorized": 2,
    "categorizedMovements": [
      {
        "movementId": 421,
        "description": "8812 KIOSCO DE PRUEBA",
        "bookingDate": "2026-07-14",
        "amount": "6.85",
        "type": "expense",
        "categoryId": 6,
        "categoryName": "Prensa",
        "rules": [{ "ruleId": null, "matchText": "kiosco de prueba" }]
      },
      {
        "movementId": 446,
        "description": "KIOSCO DE PRUEBA 0412",
        "bookingDate": "2026-08-09",
        "amount": "12.30",
        "type": "expense",
        "categoryId": 6,
        "categoryName": "Prensa",
        "rules": [{ "ruleId": null, "matchText": "kiosco de prueba" }]
      }
    ],
    "conflictCount": 1,
    "conflicts": [
      {
        "movementId": 470,
        "description": "KIOSCO DE PRUEBA PARAFARMACIA",
        "bookingDate": "2026-09-08",
        "matches": [
          { "ruleId": 11, "matchText": "parafarmacia", "categoryId": 7, "categoryName": "Salud" },
          { "ruleId": null, "matchText": "kiosco de prueba", "categoryId": 6, "categoryName": "Prensa" }
        ]
      }
    ],
    "unmatched": 37
  }
}
```

| Campo | Tipo | Qué es |
| --- | --- | --- |
| `matchText` | string | El texto **normalizado**, tal como lo guardaría el `POST`. |
| `categoryId` | number | La categoría pedida. |
| `categorization` | object | Lo que respondería el `POST` en su campo `categorization`, con **la misma forma** (el detalle campo a campo, en [`POST /api/category-rules/apply`](#post-apicategory-rulesapply)) y dos diferencias: la regla que aún no existe sale con **`"ruleId": null`** en `rules` y en `matches` (siempre la última de cada lista, porque al crearla tendría el id más alto), y **no hay campo `error`**: como no se escribe nada, un fallo es un 500. |

- Con los mismos datos, `categorization` es igual a la del `POST` posterior con el
  mismo cuerpo, cambiando `null` por el id de la regla creada. Solo puede diferir
  si entre las dos peticiones cambian los movimientos o las reglas.
- Igual que en el `POST`, `categorizedMovements` trae **todo** lo que movería esa
  petición. Lo que mueve la regla nueva es lo que lleva `"ruleId": null` en
  `rules`.
- Un movimiento que la regla casaría pero que casa también con una regla de otra
  categoría no se movería: sale en `conflicts`, como saldría en el `POST`.
- `unmatched` cuenta, como en el `POST`, los movimientos de este alcance que
  ninguna regla reconocería, incluida la nueva.

**Errores** — los mismos del `POST`, con el mismo `message`:

| Código HTTP | `code`             | Cuándo |
| ----------- | ------------------ | ------ |
| 400         | `VALIDATION_ERROR` | `matchText` queda con menos de 3 caracteres tras normalizar, falta un parámetro, `categoryId` no es un entero positivo o sobra un parámetro. |
| 404         | `NOT_FOUND`        | La categoría no existe. |
| 409         | `CONFLICT`         | Ya existe una regla con ese `matchText` normalizado. |

---

### `GET /api/movements`

Lista los movimientos **del más reciente al más antiguo** (`bookingDate DESC,
daySequence DESC, id DESC`; un `daySequence` nulo va detrás de los que lo
tienen, dentro de su fecha), cada uno con su `account` y su `category` embebidos.

El `id` es el **último criterio** y hace que el orden no tenga empates:
`daySequence` es la posición dentro del día **y de la cuenta**, así que dos
movimientos de cuentas distintas pueden compartir fecha y `daySequence`; entre
ellos sale primero el de `id` mayor. **Garantía:** mientras no cambien los datos,
recorrer todas las páginas de un mismo filtro, con cualquier `pageSize`, devuelve
cada movimiento **exactamente una vez** (ninguno repetido, ninguno sin salir).
Desde el 2026-10-04; hasta entonces el orden acababa en `daySequence` y un empate
en la frontera entre dos páginas podía repetir un movimiento y dejar otro fuera.

Desde la feature "movements-filters-and-totals" (2026-09-02) la respuesta viene
**siempre paginada** y admite **filtros combinables** por querystring; además de
la página trae el **total de coincidencias** y los **totales del filtro pedido**
(cuánto entró, cuánto salió y la diferencia).

Desde la feature 47 `movements-review-bulk` (2026-09-18) se filtra además por
**categoría** (`categoryId`), por **«sin categoría»** (`uncategorized=true`) y
por **texto de la descripción** (`q`, sin distinguir mayúsculas ni tildes). Son
tres parámetros más de la misma lista: se combinan con los de antes y con la
paginación, y `pagination.total` y `totals` se siguen calculando sobre **todas**
las coincidencias del filtro. La respuesta **no cambia de forma**.

Desde la feature 49 `honest-totals` (2026-09-27) se filtra además **por traspaso
enlazado** (`transfer`) y **por la marca de «no cuenta en las sumas»**
(`excluded`), cada movimiento trae el campo nuevo `excludedFromTotals`, y los
`totals` dejan fuera también los movimientos marcados (desde la feature 57, salvo
los movimientos de depósito: ver el párrafo siguiente).

Desde la feature 57 `deposit-totals-interest-only` (2026-10-16) cada movimiento
trae además el campo `deposit` (ver la tabla de debajo de la respuesta), y en los
`totals` una apertura y una cancelación de depósito suman `0` y un vencimiento
suma solo su interés: ver
[Movimientos de depósito en las sumas](#movimientos-de-depósito-en-las-sumas). Los
parámetros no cambian.

Desde la feature 62 `own-accounts` (2026-10-20) cada movimiento trae además el
campo `ownership`, los `totals` dejan fuera lo que la tabla de cuentas propias
reconoce como dinero que se mueve entre tus cuentas, y el parámetro nuevo
`ownership=doubtful` deja solo los dudosos: ver
[Movimientos entre tus cuentas en las sumas](#movimientos-entre-tus-cuentas-en-las-sumas).

Desde la feature 68 `movements-hide-not-counted` (2026-11-06) hay un parámetro
nuevo, `hideNotCounted=true`, que **esconde lo marcado como que no cuenta**
(`excludedFromTotals: true`) **y lo emparejado como traspaso** (`transferId` no
nulo), **salvo los movimientos de depósito que suman algo** (`deposit` no nulo
con `deposit.countedAmount` distinto de `"0.00"`; hoy, solo un vencimiento con
capital cierto e interés mayor que 0), que siguen en la lista y en los `totals`.
Lo que no está marcado ni emparejado sale siempre, aunque no sume. Los `totals`
**son los mismos que sin el parámetro**: todo lo que esconde suma `0`. La
respuesta no cambia de forma: ver
[Esconder lo que no cuenta](#esconder-lo-que-no-cuenta).

Desde la feature 71 `myinvestor-investment-purchases` (2026-11-10) cada
movimiento trae además el campo `investmentPurchase`, y los `totals` dejan fuera
todo gasto de una cuenta de MyInvestor que sea una compra de inversión, sin
marcarlo a mano y aunque el producto sea nuevo: ver
[Compras de inversión de MyInvestor en las sumas](#compras-de-inversión-de-myinvestor-en-las-sumas).
Los parámetros no cambian; `hideNotCounted` tampoco: una compra sin marcar ni
emparejar sale siempre.

Desde la feature 74 `categorize-similar` (2026-12-16), para saber qué otros
movimientos contienen el mismo texto que uno, antes de ponerles a todos la misma
categoría, está
[`GET /api/movements/:id/similar`](#get-apimovementsidsimilar). Esta lista no
cambia.

**Parámetros de querystring** (todos opcionales, combinables entre sí):

| Parámetro   | Tipo                                     | Qué filtra                                                       |
| ----------- | ---------------------------------------- | ---------------------------------------------------------------- |
| `accountId` | number (entero ≥ 1)                      | Solo los movimientos de esa cuenta. Si la cuenta no existe → **404 `NOT_FOUND`** (misma respuesta que `GET /api/accounts/:id`). |
| `from`      | string (`YYYY-MM-DD`)                    | Movimientos con `bookingDate` **≥ `from`**. Extremo **incluido**. |
| `to`        | string (`YYYY-MM-DD`)                    | Movimientos con `bookingDate` **≤ `to`**. Extremo **incluido**: `from=2026-08-01&to=2026-08-31` es agosto entero. |
| `type`      | `"expense"` \| `"income"` \| `"neutral"` | Solo movimientos de ese tipo.                                    |
| `status`    | `"confirmed"` \| `"pending_review"`      | Solo movimientos en ese estado.                                  |
| `categoryId`| number (entero ≥ 1)                      | Solo los movimientos cuyo `categoryId` es **exactamente** ese. Una categoría padre **no** arrastra los movimientos de sus subcategorías: si quieres las dos cosas, pides las dos. Si la categoría no existe → **404 `NOT_FOUND`** (mismo criterio que `accountId`). |
| `uncategorized` | boolean (`true` / `false`)           | `uncategorized=true` deja solo los movimientos **sin categoría** (`categoryId: null`). `uncategorized=false` **no filtra nada**, es igual que no mandarlo. Mandar `categoryId` y `uncategorized=true` en la misma petición → **400 `VALIDATION_ERROR`**. |
| `q`         | string (2–100 caracteres)                | Solo los movimientos cuya `description` **contiene** ese texto, **ignorando mayúsculas y tildes**. Ver la nota de debajo de la tabla. |
| `transfer`  | `"only"` \| `"none"`                     | **Desde la feature 49.** `transfer=only` deja solo los movimientos **enlazados como pierna de un traspaso** (`transferId` no nulo); `transfer=none`, solo los **no enlazados** (`transferId: null`). Sin el parámetro no filtra. Cualquier otro valor → **400 `VALIDATION_ERROR`**. |
| `excluded`  | `"only"` \| `"none"`                     | **Desde la feature 49.** `excluded=only` deja solo los movimientos **marcados como que no cuentan en las sumas** (`excludedFromTotals: true`); `excluded=none`, solo los **no marcados** (`excludedFromTotals: false`). Sin el parámetro no filtra. Cualquier otro valor → **400 `VALIDATION_ERROR`**. Se combina con `transfer` y con todos los demás. **Desde la feature 57**, filtra por la marca también en los movimientos de depósito, aunque en ellos la marca no cambie lo que suman. |
| `ownership` | `"doubtful"`                             | **Desde la feature 62.** `ownership=doubtful` deja solo los movimientos **dudosos** (`ownership.status: "doubtful"`) en este momento. Sin el parámetro no filtra. Cualquier otro valor → **400 `VALIDATION_ERROR`**. Se combina con todos los demás, y `pagination` y `totals` son los de ese filtro. |
| `hideNotCounted` | boolean (`true` / `false`)          | **Desde la feature 68.** `hideNotCounted=true` deja fuera los movimientos **marcados** (`excludedFromTotals: true`) o **emparejados** (`transferId` no nulo), **salvo los movimientos de depósito que suman algo** (`deposit.countedAmount` distinto de `"0.00"`), que salen estén marcados, emparejados o las dos cosas. Un vencimiento dudoso, una apertura, una cancelación y un vencimiento con interés exactamente `0`, marcados o emparejados, se esconden. `hideNotCounted=false` **no filtra nada**, es igual que no mandarlo. Se combina con todos los demás, también con `excluded`, `transfer` y `ownership`: se cumplen los dos a la vez. Cualquier otro valor → **400 `VALIDATION_ERROR`**. Los `totals` son los mismos que sin él. |
| `page`      | number (entero ≥ 1)                      | Página pedida. Def. `1`.                                         |
| `pageSize`  | number (entero 1–200)                    | Movimientos por página. Def. `50`, máximo `200`.                 |

**Cómo busca `q`** (feature 47, 2026-09-18):

- Es una búsqueda **por trozo de texto**, no por palabra entera ni por prefijo:
  `q=eter` encuentra `VETERINARIO`.
- **No distingue mayúsculas ni tildes**, en los dos sentidos: `q=cafeteria`
  encuentra `CAFETERÍA` y `q=CAFETERÍA` encuentra `cafeteria`. Se comparan las
  dos partes sin acentos y en minúsculas (`á à ä â ã é è ë ê í ì ï î ó ò ö ô õ
  ú ù ü û ñ ç` y sus mayúsculas).
- `%` y `_` se buscan como **caracteres literales** de la descripción, no como
  comodines: `q=100%` encuentra `PAGO 100% ONLINE` y no encuentra cualquier
  cosa. No hay ningún comodín disponible.
- Se le **recortan los espacios de los extremos** antes de buscar, y las dos
  longitudes se miden en momentos distintos: el **máximo de 100 caracteres** se
  mide sobre lo que llega **tal cual** (espacios incluidos), y el **mínimo de 2
  caracteres** sobre lo que queda **después de recortar**. Pasarse por arriba o
  no llegar por abajo es **400 `VALIDATION_ERROR`** en los dos casos, con
  mensajes distintos. Así, `q=` con 99 letras y tres espacios al final son 102
  caracteres y da 400, aunque recortada mida 99.
- Busca **solo en `description`**. No mira el `note`, ni el nombre de la cuenta,
  ni el de la categoría, ni el importe.

**Respuesta 200**
```json
{
  "movements": [
    {
      "id": 10,
      "type": "expense",
      "bookingDate": "2026-07-31",
      "valueDate": "2026-07-31",
      "amount": "45.37",
      "description": "RECIBO /Recibo luz",
      "balanceAfter": "9954.63",
      "currency": "EUR",
      "note": null,
      "accountId": 1,
      "account": {
        "id": 1,
        "iban": "ES9820385778983000760236",
        "bank": "bankinter",
        "alias": "bankinter ···0236",
        "type": "checking"
      },
      "categoryId": null,
      "categorySource": null,
      "category": null,
      "paymentMethod": null,
      "origin": "imported",
      "status": "pending_review",
      "transferId": null,
      "excludedFromTotals": false,
      "ownershipDecision": null,
      "daySequence": 2,
      "createdAt": "2026-08-06T18:30:00.000Z",
      "updatedAt": "2026-08-06T18:30:00.000Z",
      "deposit": null,
      "ownership": null,
      "investmentPurchase": null
    }
  ],
  "pagination": { "page": 1, "pageSize": 50, "total": 132, "totalPages": 3 },
  "totals": { "income": "1200.00", "expense": "845.37", "net": "354.63" }
}
```

- `movements`: la página pedida. Cada movimiento con la forma de
  [`Movement`](#movement); desde la feature 49 lleva **un campo más**,
  `excludedFromTotals`, desde la feature 57 **otro más**, `deposit`, desde la
  feature 60 **otro más**, `categorySource`, desde la feature 62 **dos más**,
  `ownershipDecision` y `ownership`, y desde la feature 71 **otro más**,
  `investmentPurchase` (ningún campo anterior cambia ni
  desaparece). `categorySource` y `ownershipDecision` viajan en todas las
  respuestas que devuelven movimientos serializados; `deposit` **solo** viaja en esta
  respuesta: las de `PATCH /api/movements`, `PATCH /api/movements/:id` y
  `/api/transfers` no lo llevan. `ownership` e `investmentPurchase` tampoco:
  **solo** viajan en esta respuesta. Desde la feature 72 los tres viajan también
  en las tres listas de movimientos de
  [`GET /api/needs-attention`](#get-apineeds-attention), que tienen esta misma forma.
- `movements[].deposit` (feature 57): `null` si el movimiento **no es de
  depósito**; si lo es, un objeto que dice qué clase de movimiento de depósito es
  y cuánto suma en los `totals` (la regla, en
  [Movimientos de depósito en las sumas](#movimientos-de-depósito-en-las-sumas)).
  No cambia el `amount` ni el `type` del movimiento, que siguen siendo los del
  banco:

  | Clave | Tipo | Qué es |
  | --- | --- | --- |
  | `kind` | `"opening"` \| `"cancellation"` \| `"maturity"` | `opening` = apertura de un depósito (un `expense`); `cancellation` = cancelación antes de vencer (un `income`); `maturity` = vencimiento (un `income`: capital más interés). |
  | `principal` | string (decimal) \| null | El capital del depósito: en una apertura, su propio `amount`; en una cancelación que encontró su apertura, su propio `amount`; en un vencimiento, el capital que se le encontró. `null` si no se sabe con certeza (un dudoso). |
  | `countedAmount` | string (decimal) | Lo que este movimiento suma en los `totals`: `"0.00"` en una apertura, en una cancelación y en un vencimiento dudoso; en un vencimiento con capital, `amount − principal` (su interés), que suma en `income`. |
  | `ambiguous` | boolean | `true` si el movimiento es dudoso: un vencimiento sin capital cierto o una cancelación que no encontró su apertura. |
  | `reason` | `"principal_not_found"` \| `"several_principals"` \| `"opening_not_found"` \| null | Por qué es dudoso; `null` si no lo es. `principal_not_found`: vencimiento sin ningún capital posible. `several_principals`: vencimiento con más de un capital posible. `opening_not_found`: cancelación sin apertura aún no devuelta de su mismo importe. |
  | `candidateMovementIds` | number[] | En un `several_principals` que viene de las aperturas, los ids de las aperturas candidatas, **ascendentes**. `[]` en todo lo demás (también si la duda viene de varios archivos de producto). |

  Una apertura, una cancelación, un vencimiento con su capital y un vencimiento
  dudoso (cifras inventadas):

  ```json
  [
    { "kind": "opening", "principal": "6000.00", "countedAmount": "0.00",
      "ambiguous": false, "reason": null, "candidateMovementIds": [] },
    { "kind": "cancellation", "principal": "2500.00", "countedAmount": "0.00",
      "ambiguous": false, "reason": null, "candidateMovementIds": [] },
    { "kind": "maturity", "principal": "6000.00", "countedAmount": "14.80",
      "ambiguous": false, "reason": null, "candidateMovementIds": [] },
    { "kind": "maturity", "principal": null, "countedAmount": "0.00",
      "ambiguous": true, "reason": "several_principals", "candidateMovementIds": [301, 318] }
  ]
  ```
- `movements[].ownership` (feature 62): si el movimiento es dinero que se mueve
  entre tus cuentas. `null` si su concepto no casa con nada de la tabla de
  cuentas propias ni con ninguna forma de tu nombre **y** no tiene
  `ownershipDecision`; si no, un objeto (la regla, en
  [Movimientos entre tus cuentas en las sumas](#movimientos-entre-tus-cuentas-en-las-sumas)):

  | Clave | Tipo | Qué es |
  | --- | --- | --- |
  | `status` | `"own"` \| `"doubtful"` \| `"mine"` \| `"not_mine"` | `own` = tuyo por la tabla (no cuenta en las sumas); `doubtful` = dudoso (sigue contando hasta que lo resuelvas); `mine` = lo resolviste como tuyo (no cuenta); `not_mine` = lo resolviste como no tuyo (cuenta como contaría sin la tabla). |
  | `ownAccountId` | number \| null | El `id` de la fila de la tabla de cuentas propias cuyo texto casó. `null` si casó una forma de tu nombre, o si no casó nada (un `mine` / `not_mine` sin texto). |
  | `ownAccountName` | string \| null | El `name` de esa fila; `null` en los mismos casos. |
  | `matchedText` | string \| null | El texto o la forma de tu nombre que casó, **tal como lo escribiste**; `null` si no casó nada. |

  Uno reconocido por tu nombre y uno dudoso (datos inventados):

  ```json
  { "status": "own", "ownAccountId": null, "ownAccountName": null, "matchedText": "Ana Pérez Gil" }
  ```

  ```json
  { "status": "doubtful", "ownAccountId": 4, "ownAccountName": "Cartera indexada inventada", "matchedText": "Trade Republic" }
  ```
- `movements[].investmentPurchase` (feature 71): si el movimiento es una compra
  de inversión de MyInvestor, que no suma en los `totals`. `null` si no lo es;
  si lo es, un objeto (la regla, en
  [Compras de inversión de MyInvestor en las sumas](#compras-de-inversión-de-myinvestor-en-las-sumas)).
  No cambia el `amount` ni el `type` del movimiento, que siguen siendo los del
  banco:

  | Clave | Tipo | Qué es |
  | --- | --- | --- |
  | `certain` | boolean | `true` si el concepto acaba en `@` y un número de participaciones (`ETC INVENTADO METAL @ 3`); `false` si es compra solo por no empezar por ninguno de los conceptos fijos del banco (`FONDO INVENTADO GLOBAL INDX`). Las dos clases dejan de sumar igual: `false` solo avisa de que conviene revisarla. |

  Una compra con participaciones en el concepto y una sin ellas (conceptos
  inventados):

  ```json
  { "certain": true }
  ```

  ```json
  { "certain": false }
  ```
- `pagination.total`: cuántos movimientos **coinciden con el filtro entero**, no
  cuántos trae la página. `totalPages` = `ceil(total / pageSize)` (`0` si no
  coincide ninguno).
- `totals`: calculados **sobre todas las coincidencias del filtro** —nunca sobre
  la página y nunca sobre toda la tabla—. `income` = suma de los `income`,
  `expense` = suma de los `expense`, `net` = `income − expense`. Strings
  decimales, como todos los importes del contrato. **Quedan fuera de los
  totales** (aunque sí se listan como movimientos): los `neutral` y, además,
  tres exclusiones — las dos piernas de un traspaso (`transferId != null`), las
  aportaciones a un producto de inversión (`productId != null`) y, **desde la
  feature 49**, los movimientos marcados con `excludedFromTotals: true` — (ver
  `docs/data-model.md` §Totales globales). Desde la feature 40,
  `transferId` lo escribe la detección de traspasos al final de cada importación,
  así que los traspasos emparejados **ya no inflan** estos totales; `productId`
  sigue sin escritor (feature posterior). Quitar la marca (`excludedFromTotals`
  de vuelta a `false`) devuelve el movimiento a los totales exactamente como
  estaba antes de marcarlo. **Desde la feature 57, nada de este párrafo vale para
  un movimiento de depósito** (`deposit` no nulo): suma su `deposit.countedAmount`
  y nada más, tenga o no `transferId`, `productId` o la marca (ver
  [Movimientos de depósito en las sumas](#movimientos-de-depósito-en-las-sumas)).
  **Desde la feature 62** queda fuera además todo movimiento con
  `ownership.status` `"own"` o `"mine"` (dinero entre tus cuentas, ver
  [Movimientos entre tus cuentas en las sumas](#movimientos-entre-tus-cuentas-en-las-sumas)),
  salvo un movimiento de depósito, que sigue sumando lo de su regla.
  **Desde la feature 71** queda fuera además toda compra de inversión de
  MyInvestor (`investmentPurchase` no nulo, con `certain` `true` o `false`),
  tenga o no marca u `ownership` (ver
  [Compras de inversión de MyInvestor en las sumas](#compras-de-inversión-de-myinvestor-en-las-sumas)).
- Con `transfer=only` o con `excluded=only` los `totals` salen a `"0.00"` los
  tres mientras el filtro no deje ningún vencimiento de depósito con capital
  cierto: el resto de movimientos de ese filtro están, por construcción, fuera de
  las sumas. **Desde la feature 57**, un vencimiento de depósito marcado (o con
  `transferId`) sí suma su interés también ahí. No es un error;
  `pagination.total` sí cuenta cuántos hay.
- **Desde la feature 68**, con `hideNotCounted=true` los `totals` son los mismos
  que sin él (ver [Esconder lo que no cuenta](#esconder-lo-que-no-cuenta)).

#### Esconder lo que no cuenta

Desde la feature 68 `movements-hide-not-counted` (2026-11-06). Con
`hideNotCounted=true`:

- **Sale** todo movimiento que no esté marcado (`excludedFromTotals: false`) ni
  emparejado (`transferId: null`), sea o no de depósito y sea cual sea su
  `ownership`, su `productId` o su `type`, aunque no sume (dinero entre tus
  cuentas, un `neutral`, una aportación a un producto, una apertura sin marcar y,
  desde la feature 71, una compra de inversión de MyInvestor).
- **Sale** todo movimiento de depósito que suma algo
  (`deposit.countedAmount` distinto de `"0.00"`), esté marcado, emparejado, las dos
  cosas o ninguna. Si suma algo se decide con toda la historia de su cuenta, no con
  el filtro (igual que en
  [Movimientos de depósito en las sumas](#movimientos-de-depósito-en-las-sumas)):
  un vencimiento de octubre cuya apertura es de septiembre sale aunque se pida solo
  octubre.
- **No sale** el resto: un movimiento marcado o emparejado que no es de depósito,
  y uno de depósito marcado o emparejado que suma `0` (vencimiento dudoso,
  apertura, cancelación, o vencimiento con interés exactamente `0`).

**Los `totals` son los mismos que sin el parámetro**, porque todo lo que esconde
ya sumaba `0`. `pagination` se calcula sobre lo que deja el filtro, como con
cualquier otro parámetro.

**Se combina con todos los demás parámetros**, también con `excluded`, `transfer`
y `ownership`, sin error: salen los movimientos que cumplen los dos a la vez. Por
ejemplo, `excluded=only&hideNotCounted=true` deja solo los marcados que son
movimientos de depósito que suman algo; `ownership=doubtful&hideNotCounted=true`
deja los dudosos (un dudoso nunca está marcado ni emparejado).

**Cuántos esconde.** La respuesta no lo trae: se pide **la misma petición sin
`hideNotCounted`** (basta con `pageSize=1`) y se **restan los dos
`pagination.total`**: el de sin el parámetro menos el de con él. Como el parámetro
solo quita movimientos, nunca añade, lo que se ve más lo escondido son todos los
movimientos de la petición sin el parámetro.

#### Movimientos de depósito en las sumas

Desde la feature 57 `deposit-totals-interest-only` (2026-10-16). Vale igual para
los `totals` de [`GET /api/movements`](#get-apimovements) y los `period.totals`
de [`GET /api/overview`](#get-apioverview): las dos respuestas salen de la misma
suma.

**Qué es un movimiento de depósito.** Uno que el código del banco de su cuenta
reconoce por su descripción **y** que tiene el `type` que le toca. Hoy solo lo
reconoce MyInvestor, por cómo empieza la descripción una vez quitados los
espacios iniciales:

| Clase (`deposit.kind`) | Descripción empieza por | `type` exigido |
| --- | --- | --- |
| `opening` (apertura) | `APERTURA DEP` | `expense` |
| `cancellation` (cancelación antes de vencer) | `CANCELACION DEP` | `income` |
| `maturity` (vencimiento: capital más interés) | `INTERESES DEP` | `income` |

Con esa descripción y otro `type`, o en una cuenta de otro banco, el movimiento
no es de depósito (`deposit: null`) y suma como cualquier otro. El número que
lleva la descripción **no se lee**.

**Qué suma cada clase:**

- **Apertura**: `0` (ni `income` ni `expense`). Es dinero que pasa de la cuenta
  al depósito, no un gasto.
- **Cancelación**: `0`. Es el capital que vuelve, no un ingreso.
- **Vencimiento con capital cierto**: suma a `income` **solo su interés**,
  `amount − capital`, el día de su `bookingDate`.
- **Vencimiento dudoso** (sin capital cierto): `0`. No se adivina: sale con
  `deposit.ambiguous: true` y su motivo.

El `amount` y el `type` del movimiento **no cambian**, ni en la base ni en la
respuesta; tampoco el saldo de la cuenta. Lo que cambia es solo cuánto cuenta en
las sumas, y eso es `deposit.countedAmount`.

**De dónde sale el capital de un vencimiento**, en este orden:

1. **El archivo de producto** (`.json` de depósito) del mismo banco cuyo
   `maturityDate` es la `bookingDate` del vencimiento y cuyo `principal` cumple la
   condición de importe (abajo): su `principal`. Si hay más de uno, el
   vencimiento es dudoso (`several_principals`, `candidateMovementIds: []`).
2. Si no hay ninguno, **las aperturas de la misma cuenta, anteriores al
   vencimiento y aún no devueltas**, que cumplan la condición de importe. Si
   todas tienen el mismo importe, ese es el capital. Si no hay ninguna, el
   vencimiento es dudoso (`principal_not_found`); si las hay de importes
   distintos, también (`several_principals`, con los ids de esas aperturas en
   `candidateMovementIds`, ascendentes).

**Condición de importe:** un capital `C` vale para un vencimiento de importe `M`
si `C ≤ M` (el interés no es negativo) y `M − C < C` (el interés no llega al
propio capital).

**Aperturas aún no devueltas.** Los movimientos de depósito de cada cuenta se
recorren en orden de `bookingDate`, después `daySequence` (nulo cuenta como 0) y
después `id`. Cada apertura se da por devuelta **una sola vez**: la más antigua
de importe igual al capital de cada vencimiento con capital cierto (venga del
archivo de producto o de las aperturas), y la más antigua de importe
**exactamente** igual al de cada cancelación. Una apertura del mismo día pero
posterior al vencimiento en ese orden no es candidata. Un vencimiento dudoso no da
por devuelta ninguna apertura. Una cancelación que no encuentra apertura aún no
devuelta de su mismo importe sigue sumando `0`, pero sale dudosa
(`opening_not_found`, `principal: null`).

**Toda la historia, no el filtro.** El capital se busca en todos los movimientos
de la cuenta, no solo en los que deja el filtro pedido: un vencimiento de octubre
cuya apertura es de septiembre suma su interés aunque se pida solo octubre.

**Se calcula en cada lectura y no se guarda nada.** Vale para los movimientos que
ya estaban y para los que entren en cada importación, sin marcar nada: la
siguiente consulta ya los cuenta así. Si un archivo de producto llega después, la
siguiente consulta ya lo usa.

**`excludedFromTotals`, `transferId` y `productId` no cambian lo que suma un
movimiento de depósito.** Lo que suma es solo lo de arriba. La marca se puede
seguir poniendo y quitando (se guarda, se filtra con `excluded` y se devuelve),
pero en un movimiento de depósito no cambia ninguna suma. Las marcas que tenían
los movimientos de depósito antes de la feature las quitó su migración
(`20261016120000_deposit_movements_unmark`); las demás marcas siguen como
estaban.

#### Movimientos entre tus cuentas en las sumas

Desde la feature 62 `own-accounts` (2026-10-20). Vale igual para las **tres
sumas**: los `totals` de [`GET /api/movements`](#get-apimovements), los
`period.totals` de [`GET /api/overview`](#get-apioverview) y lo que
[`GET /api/expenses-by-category`](#get-apiexpenses-by-category) cuenta como gasto
(desde la feature 63). Las tres salen de la misma regla: lo que deja de contar en
una deja de contar en las tres. Hasta la feature 64 la tercera era
`GET /api/recurring-expenses`, ya retirada (ver [Rutas retiradas](#rutas-retiradas)).

**Con qué se reconoce.** Con lo que escribes tú y nada más:

- la **tabla de cuentas propias** ([`/api/own-accounts`](#get-apiown-accounts)):
  cada fila con sus `texts`;
- las **formas de tu nombre**
  ([`/api/own-accounts/holder-names`](#get-apiown-accountsholder-names)): cómo
  aparece tu nombre en los conceptos (completo, con los apellidos delante,
  recortado por el banco…).

**Cómo se compara.** El concepto (`description`) y cada texto se pasan a
minúsculas, sin tildes, y cada tramo de caracteres que no sean letras `a-z` ni
cifras se cambia por un espacio. Un texto **casa** si aparece en el concepto
**como palabras enteras**: `ING` casa con `TRANSF ING` pero no dentro de
`INGRESO`; `Ana Pérez Gil` casa con `TRANSF /ANA_PEREZ_GIL`. Un texto o una forma
que se queda en menos de 3 caracteres así no se puede guardar.

**Cuándo un texto es el nombre de un banco.** Cuando, comparado así, es igual al
`bank` de **cualquier** fila de la tabla (no solo de la suya): si `Trade Republic`
es el banco de una fila, el texto `Trade Republic` es el nombre de un banco en
cualquier fila.

**Qué sale de cada movimiento** (`ownership.status`), en este orden:

1. **Tiene `ownershipDecision`** → manda tu decisión: `"mine"` o `"not_mine"`,
   case lo que case. `ownAccountId`, `ownAccountName` y `matchedText` dicen lo que
   casaría, para que se vea por qué; `null` si no casa nada.
2. **Casa una forma de tu nombre, o un texto que no es el nombre de un banco** →
   `"own"`: es tuyo **sin preguntarte**, y no cuenta en las sumas.
3. **Solo casa textos que son el nombre de un banco** → `"doubtful"` (dudoso), **salvo** que el
   movimiento sea una pierna de un traspaso (`transferId` no nulo) o esté marcado
   con `excludedFromTotals: true`: esos se quedan como estaban, sin `ownership`.
4. **No casa nada** → `ownership: null`.

**El campo `bank` de la tabla nunca reconoce nada por sí solo.** Una transferencia
a otra persona cuenta como gasto o ingreso normal aunque vaya a un banco donde
tienes cuenta, o aunque su concepto nombre ese banco, si no casa con ningún texto
ni con ninguna forma de tu nombre.

**Qué cuenta en las sumas:**

- `"own"` y `"mine"`: **no cuentan** ni como gasto ni como ingreso, sin
  marcarlos y sin pareja.
- `"doubtful"`: **sigue contando** como hasta ahora, hasta que lo resuelvas.
- `"not_mine"` y `ownership: null`: cuentan como contarían sin la tabla de
  cuentas propias (una pierna de traspaso o un marcado siguen fuera, como
  siempre).
- **Un movimiento de depósito** (`deposit` no nulo) suma lo que diga
  [su regla](#movimientos-de-depósito-en-las-sumas), sea cual sea su `ownership`.
- **Desde la feature 71, una compra de inversión de MyInvestor**
  (`investmentPurchase` no nulo) no cuenta, sea cual sea su `ownership`, también
  un `"doubtful"` o un `"not_mine"` (ver
  [Compras de inversión de MyInvestor en las sumas](#compras-de-inversión-de-myinvestor-en-las-sumas)).

**Cómo se ven los dudosos.** Con
[`GET /api/movements?ownership=doubtful`](#get-apimovements): solo los dudosos de
ahora, con `pagination` y `totals` de ese filtro.

**Cómo se resuelve uno dudoso.** Con
[`PATCH /api/movements/:id`](#patch-apimovementsid) y
`{ "ownershipDecision": "mine" }` (es tuyo: deja de contar) o
`{ "ownershipDecision": "not_mine" }` (no es tuyo: cuenta y deja de salir como
dudoso). Tu decisión se guarda y **manda sobre la tabla**, también sobre un
`"own"`. `{ "ownershipDecision": null }` la deshace y el movimiento vuelve al
reconocimiento. Se resuelve **de uno en uno**: `PATCH /api/movements` no admite
`ownershipDecision`.

**Se calcula en cada lectura y no se guarda nada**, como la regla de depósitos.
Vale para los movimientos que ya estaban antes de dar de alta la cuenta propia y
para los que entren en cada importación, sin marcar nada ni volver a ejecutar
nada; cambiar un texto vale en la siguiente consulta. **No escribe en ningún
movimiento**: el `amount`, el `type`, el `balanceAfter`, el `balance` de las
cuentas, `transferId`, `excludedFromTotals` y las parejas que forma la detección
de traspasos quedan exactamente como estarían sin la tabla. Lo único que se
guarda en un movimiento es tu decisión (`ownershipDecision`).

#### Compras de inversión de MyInvestor en las sumas

Desde la feature 71 `myinvestor-investment-purchases` (2026-11-10). Vale igual
para las **tres sumas**: los `totals` de [`GET /api/movements`](#get-apimovements),
los `period.totals` de [`GET /api/overview`](#get-apioverview) y lo que
[`GET /api/expenses-by-category`](#get-apiexpenses-by-category) cuenta como gasto.
Las tres salen de la misma regla: una compra que no suma en una no suma en
ninguna.

**Qué es una compra de inversión.** Un movimiento que cumple las cuatro cosas:

1. es de una cuenta de **MyInvestor** (en una cuenta de otro banco, el mismo
   concepto no es compra y suma como siempre);
2. es de `type` `expense` (un `income` nunca es compra, tampoco una venta o un
   reembolso: suma como siempre);
3. no es una pierna de un traspaso emparejado (`transferId: null`);
4. su concepto (`description`) **no empieza por ninguno de los conceptos fijos
   del banco** de esta lista cerrada. Se compara después de quitar los espacios
   iniciales, sin distinguir mayúsculas ni tildes y con los espacios repetidos
   contados como uno:

   | El concepto empieza por | Qué es |
   | --- | --- |
   | `SUSCRIPCION PREMIUM` | La suscripción premium del banco |
   | `IVA SUSCRIPCION PREMIUM` | El IVA de esa suscripción |
   | `RET. REMUNERACION PREMIUM` | La retención de la remuneración premium |
   | `APERTURA DEP` | La apertura de un depósito |
   | `APORTACION AUTOMATICA CARTERA` | Una aportación automática a la cartera |
   | `APORTACION A MI CARTERA` | Una aportación a la cartera |

Todo lo demás es compra, **también la de un producto que la aplicación no
conoce**: no hace falta archivo de producto, ni texto en la tabla de cuentas
propias, ni marcarla. Un gasto de verdad que la regla tome por compra (un pago
con tarjeta, una transferencia a otra persona) se devuelve a las sumas añadiendo
su concepto a esta lista, que es un cambio de código; no hay forma de hacerlo
desde la API.

**Con certeza o sin ella** (`investmentPurchase.certain`):

- `true` si el concepto acaba en `@`, espacios opcionales y un número de
  participaciones (entero o con decimales, con punto o coma), con espacios
  opcionales al final. Ejemplos inventados: `ETC INVENTADO METAL @ 3`,
  `ETC INVENTADO METAL @2,5`.
- `false` en cualquier otra compra (`FONDO INVENTADO GLOBAL INDX`).

Las dos dejan de sumar igual; `false` solo dice que se reconoció por descarte.

**Qué suma una compra:** nada, ni en `income` ni en `expense`, en las tres sumas,
tenga o no `excludedFromTotals`, tenga el `ownership` que tenga. Quitarle la
marca a una compra no la devuelve a las sumas.

**Orden en que se aplican las reglas a un movimiento:**

1. [Movimientos de depósito](#movimientos-de-depósito-en-las-sumas): un
   movimiento de depósito suma lo de su regla y nunca se mira como compra.
2. Compras de inversión de MyInvestor (esta sección): no suma.
3. [Movimientos entre tus cuentas](#movimientos-entre-tus-cuentas-en-las-sumas)
   (`ownership`).
4. Lo de siempre: los `neutral`, `transferId`, `productId` y
   `excludedFromTotals` (ver los `totals` de
   [`GET /api/movements`](#get-apimovements)).

**Se calcula en cada lectura y no se guarda nada**, como las reglas de depósitos
y de cuentas propias. Vale para las compras que ya estaban y para las que entren
en cada importación: la siguiente consulta ya las deja fuera. **No escribe en
ningún movimiento**: el `amount`, el `type`, el `balanceAfter`,
`excludedFromTotals`, `ownershipDecision`, los textos de la tabla de cuentas
propias y el `balance` de la cuenta quedan exactamente como estaban. La compra
se sigue listando en `GET /api/movements` con el `amount` y el `type` del banco.

**Errores**

| Código HTTP | `code`             | Cuándo                                                             |
| ----------- | ------------------ | ------------------------------------------------------------------ |
| 400         | `VALIDATION_ERROR` | Un parámetro no cumple el esquema (fecha que no es `YYYY-MM-DD`, `type`/`status` fuera de su enumeración, **desde la feature 49** `transfer`/`excluded` con un valor que no es `only` ni `none`, **desde la feature 62** `ownership` con un valor que no es `doubtful`, **desde la feature 68** `hideNotCounted` con un valor que no es `true` ni `false`, `page` < 1, `pageSize` fuera de 1–200, `accountId` o `categoryId` no entero, `q` fuera de 2–100 caracteres); `from` posterior a `to`; o `page` más allá de la última página con coincidencias. **Desde la feature 47:** `categoryId` y `uncategorized=true` en la misma petición (se piden dos cosas incompatibles: los de una categoría **y** los que no tienen ninguna). |
| 404         | `NOT_FOUND`        | El `accountId` pedido no existe. **Desde la feature 47:** o el `categoryId` pedido no existe. |

Un filtro **válido sin coincidencias** (una cuenta que existe pero sin
movimientos en el rango) **no es un error**: responde 200 con `movements: []`,
`total: 0` y totales a `"0.00"`. Un parámetro de querystring **desconocido se
ignora** (el esquema lo descarta antes del handler); no estrecha ni vacía el
resultado.

> ⚠️ Breaking change (feature "movements-filters-and-totals", 2026-09-02): la
> respuesta deja de ser un **array** de movimientos y pasa a ser el objeto
> `{ movements, pagination, totals }` de arriba, y **siempre paginada** (nunca
> más los 1520 movimientos —821 KB— en una respuesta). La forma de cada
> movimiento serializado no cambia. Aún **NO** consumido por el frontend; su
> feature correspondiente se planifica contra esta forma nueva.

> ⚠️ **El hecho bancario es de SOLO LECTURA.** Sigue sin haber
> `POST /api/movements` ni `DELETE /api/movements/:id`, y tampoco endpoint de
> traspasos. Los movimientos entran **únicamente por importación** desde los
> ficheros del banco: si un movimiento existe, existe en el
> banco y llegará en su extracto; y darlos de alta o borrarlos a mano
> descuadraría el saldo contra el banco. Lo único editable de un movimiento
> existente son sus **campos de anotación** — `categoryId` y `status` y, desde
> la feature 49, `excludedFromTotals` — vía
> [`PATCH /api/movements/:id`](#patch-apimovementsid) (feature 37) o, para varios
> movimientos a la vez, [`PATCH /api/movements`](#patch-apimovements) (feature
> 47); y desde la feature 62, solo por `PATCH /api/movements/:id`,
> `ownershipDecision`. Ninguno toca el hecho bancario ni el saldo.

---

### `GET /api/movements/:id/similar`

**Desde la feature 74** `categorize-similar` (2026-12-16). Para un movimiento, dice
**qué otros movimientos contienen su mismo texto**: el texto que saldría de él en
una regla propuesta, y la lista de los demás movimientos que lo contienen, cada uno
con su categoría y de dónde salió. Sirve para preguntar, al poner la categoría a un
movimiento, si se quiere poner también a los demás antes de tocarlos.

Es **de solo lectura**: **no categoriza nada** y **no escribe nada** en la base (ni
movimientos, tampoco su `updatedAt`, ni reglas, ni categorías). Se calcula cada
vez que se pide; no se guarda. Para cambiar los elegidos se usa
[`PATCH /api/movements`](#patch-apimovements) (ver «Cómo se usa», abajo).

Sin querystring ni body. `:id` es el id del movimiento.

**De dónde sale `matchText`.** Es el texto que se sacaría de la descripción del
movimiento para una regla propuesta, con los mismos cinco pasos de
[`GET /api/category-rules/suggestions`](#get-apicategory-rulessuggestions)
(«Cómo se saca el texto propuesto»), incluido su mínimo de 5 caracteres. Es
**`null`** cuando el movimiento es `neutral` (no se le puede poner categoría) o
cuando de su descripción no sale texto (todas sus palabras llevan algún dígito, o
el texto queda en menos de 5 caracteres); entonces `movements` es `[]`.

**Qué entra en `movements`.** Todos los **otros** movimientos del **mismo `type`**
(gasto con gasto, ingreso con ingreso) cuya descripción **contiene** `matchText`,
comparada igual que una regla casa un movimiento (minúsculas, sin tildes, sin
espacios en los extremos). Así, la lista es la que recogería una regla con ese
texto si pudiera tocarlos todos. Entran de **cualquier cuenta**, cualquier
`status`, cualquier categoría y **cualquier `categorySource`**: también los puestos
a mano (`"manual"`) y los puestos por una regla (`"rule"`), y también los que no
cuentan en las sumas (`excludedFromTotals: true` o emparejados como traspaso). **No
entra nunca el propio movimiento pedido** ni uno de otro `type`. Si ninguno lo
contiene, `movements: []`.

La lista va **completa, sin acotar ni paginar**, en el **mismo orden que
[`GET /api/movements`](#get-apimovements)**: `bookingDate` descendente,
`daySequence` descendente con los nulos detrás, `id` descendente.

Si el movimiento pedido está en una propuesta de
[`GET /api/category-rules/suggestions`](#get-apicategory-rulessuggestions), su
`matchText` es el de esa propuesta y los demás movimientos de la propuesta están en
`movements` (aquí además salen los que la propuesta no cuenta: los `"manual"`, los
`"rule"` y los que ya casa otra regla).

**Respuesta 200** (ejemplo inventado):

```json
{
  "movementId": 512,
  "matchText": "papeleria inventada",
  "movements": [
    {
      "movementId": 530,
      "accountId": 3,
      "description": "PAPELERIA INVENTADA TDA 0388",
      "bookingDate": "2026-08-21",
      "amount": "6.85",
      "categoryId": null,
      "categoryName": null,
      "categorySource": null
    },
    {
      "movementId": 497,
      "accountId": 5,
      "description": "Compra Papelería Inventada 2291",
      "bookingDate": "2026-07-09",
      "amount": "14.30",
      "categoryId": 4,
      "categoryName": "Otros gastos",
      "categorySource": "closing"
    },
    {
      "movementId": 461,
      "accountId": 3,
      "description": "PAPELERIA INVENTADA TDA 0417",
      "bookingDate": "2026-06-02",
      "amount": "3.95",
      "categoryId": 12,
      "categoryName": "Material de oficina",
      "categorySource": "manual"
    }
  ]
}
```

| Campo | Tipo | Qué es |
| --- | --- | --- |
| `movementId` | number | El id pedido. |
| `matchText` | string \| null | El texto del movimiento, ya normalizado (el que guardaría `POST /api/category-rules` con él). `null` si es `neutral` o de su descripción no sale texto. |
| `movements` | array | Los otros movimientos que lo contienen, como se explica arriba. |
| `movements[].movementId` | number | Id del movimiento. |
| `movements[].accountId` | number | Su cuenta. |
| `movements[].description` | string | Tal como está guardada. |
| `movements[].bookingDate` | string | `YYYY-MM-DD`. |
| `movements[].amount` | string | Decimal **positivo** con dos decimales, como en [`GET /api/movements`](#get-apimovements). |
| `movements[].categoryId` | number \| null | Su categoría ahora; `null` sin categoría. |
| `movements[].categoryName` | string \| null | El nombre de esa categoría; `null` sin categoría. |
| `movements[].categorySource` | `"manual"` \| `"rule"` \| `"closing"` \| null | De dónde salió su categoría, igual que en [`Movement`](#movement): `"manual"` dice que la puso el humano. |

**Cómo se usa.**

- **Para cambiar los elegidos**, el cliente manda
  [`PATCH /api/movements`](#patch-apimovements) con `ids` = el movimiento pedido
  más los de `movements` que se hayan elegido, y el `categoryId`. Esos quedan con
  esa categoría y `categorySource: "manual"` (así que **ninguna regla los vuelve a
  mover**); los de la lista que no se mandan **no cambian** (ni su categoría, ni su
  `categorySource`, ni su `updatedAt`). Ninguna suma cambia: los `totals` de
  [`GET /api/movements`](#get-apimovements), los `period.totals` de
  [`GET /api/overview`](#get-apioverview) y el `amount` de
  [`GET /api/expenses-by-category`](#get-apiexpenses-by-category) siguen iguales;
  solo cambia el reparto por categoría. `PATCH /api/movements` admite como mucho
  200 ids por petición: con más, se manda en varias, y cada una es todo o nada por
  separado.
- **Los que ya tienen la categoría elegida** los descarta el cliente comparando el
  `categoryId` de cada elemento; esta consulta no recibe la categoría.
- **Para que los que lleguen después se categoricen solos**, una regla con ese
  `matchText`: [`GET /api/category-rules/preview`](#get-apicategory-rulespreview)
  para ver qué haría y [`POST /api/category-rules`](#post-apicategory-rules) para
  crearla. Esta consulta no crea ninguna.

**Errores:**

| Código HTTP | `code`             | Cuándo                                                   |
| ----------- | ------------------ | -------------------------------------------------------- |
| 400         | `VALIDATION_ERROR` | `:id` no es un entero mayor o igual que 1 (`0`, `-1`, `abc`). |
| 404         | `NOT_FOUND`        | No existe ningún movimiento con ese id.                  |

---

### `PATCH /api/movements`

Aplica una categoría y/o un estado de revisión a **varios movimientos en una
sola petición** (feature 47, 2026-09-18). Es la operación que permite vaciar la
cola de pendientes sin mandar una petición por movimiento.

Vale exactamente lo mismo que en
[`PATCH /api/movements/:id`](#patch-apimovementsid): los únicos campos que se
pueden tocar son `categoryId`, `status` y, desde la feature 49,
`excludedFromTotals`. **`ownershipDecision` (feature 62) no se admite aquí**: se
resuelve de uno en uno con `PATCH /api/movements/:id`, y mandarlo en este body
es **400 `VALIDATION_ERROR`** como cualquier otra propiedad no admitida.
**Ningún otro campo del movimiento cambia** — importe,
tipo, fechas, descripción, `balanceAfter`, `note`, `transferId`, `daySequence`,
`origin`… quedan idénticos —, y los saldos de las cuentas tampoco se mueven.
Los `totals` de `GET /api/movements` y de `GET /api/overview` **solo** cambian
cuando se escribe `excludedFromTotals` (marcar saca los movimientos de las sumas;
desmarcar los devuelve); `categoryId` y `status` no los mueven. **Desde la
feature 57**, en un movimiento de depósito la marca se guarda pero tampoco los
mueve (ver
[Movimientos de depósito en las sumas](#movimientos-de-depósito-en-las-sumas)).

**Desde la feature 60**, mandar un `categoryId` numérico deja además
`categorySource: "manual"` en **todos** los movimientos de `ids`, en la misma
transacción (también si la categoría es la que ya tenían): desde ese momento
ninguna regla los cambia. Mandar `categoryId: null` deja `categorySource: null`.
Sin `categoryId` en el body, `categorySource` no cambia.

**Body** (`ids` siempre; además, **al menos una** de `categoryId`, `status` y
`excludedFromTotals`)

| Campo        | Tipo                                | Reglas                                                                 |
| ------------ | ----------------------------------- | ---------------------------------------------------------------------- |
| `ids`        | array de number (entero ≥ 1)        | Los movimientos a cambiar. **Mínimo 1, máximo 200** y **sin repetidos**. Todos tienen que existir. |
| `categoryId` | number (entero ≥ 1) \| null         | Id de una categoría existente cuyo `kind` **coincida con el `type`** de **cada uno** de los movimientos (`expense`↔`expense`, `income`↔`income`). `null` **quita** la categoría. Un movimiento `neutral` (importe 0) no se categoriza. |
| `status`     | `"confirmed"` \| `"pending_review"` | Se aplica a todos. Funciona en los dos sentidos: dar por revisado y volver atrás. |
| `excludedFromTotals` | boolean (`true` \| `false`, **literales**) | **Desde la feature 49.** Se aplica a todos. `true` los saca de las sumas de `income` y `expense`; `false` los devuelve. **Desde la feature 57, salvo en un movimiento de depósito, donde la marca se guarda pero no cambia lo que suma** (ver [Movimientos de depósito en las sumas](#movimientos-de-depósito-en-las-sumas)). Se puede mandar solo (`{ ids, excludedFromTotals }`) o junto a `categoryId` y/o `status`. Se puede marcar cualquier movimiento: también un `neutral` y también una pierna de traspaso. **Solo vale el booleano JSON**: `null`, `"true"`, `"false"`, `0` o `1` → **400 `VALIDATION_ERROR`**, sin escribir nada (no se convierten a booleano). |

```json
{ "ids": [10, 11, 12], "categoryId": 4, "status": "confirmed" }
```

```json
{ "ids": [210, 211], "excludedFromTotals": true }
```

- **El tope es de 200 ids**, el mismo que el `pageSize` máximo de
  `GET /api/movements`: «marcar todo lo de esta página» siempre cabe en una
  petición. Para más, se mandan varias peticiones.
- **No se admite pedirlo por filtro** («cambia todo lo que cumpla estas
  condiciones»): el servidor cambia exactamente los ids que el cliente enumera.
- Un cuerpo con **cualquier otra propiedad** (`amount`, `description`, `note`…),
  o **sin ninguna de `categoryId`, `status` y `excludedFromTotals`**, responde
  **400 `VALIDATION_ERROR`**: no se ignora ni se descarta en silencio.

**Respuesta 200**

```json
{
  "updated": 3,
  "movements": [ { "id": 10, "…": "…" } ]
}
```

- `updated`: cuántos movimientos se modificaron. Con la petición aceptada es
  siempre `ids.length` (los ids no se repiten y todos existen).
- `movements`: **los movimientos ya cambiados**, serializados con la misma forma
  que cada elemento de `movements` en `GET /api/movements` (con su `account` y su
  `category` embebidos), **salvo `deposit`**, `ownership` e `investmentPurchase`,
  que solo viajan en `GET /api/movements` (features 57, 62 y 71) y en
  `GET /api/needs-attention` (feature 72). Vienen para
  que la pantalla no tenga que releer la lista después de cambiarlos.

**Es todo o nada.** Las comprobaciones se hacen sobre el conjunto entero **antes**
de escribir, y la escritura va en una transacción: si un solo movimiento de `ids`
falla cualquier regla, la respuesta es el error correspondiente y **no se
modifica ninguno de los demás**. No existe una respuesta parcial ni una lista de
«estos sí y estos no». El `message` del error nombra los ids que fallaron (texto
para humanos: **no programar lógica contra él**, ver [Errores](#errores)).

**Errores**

| Código HTTP | `code`             | Cuándo                                                            |
| ----------- | ------------------ | ----------------------------------------------------------------- |
| 400         | `VALIDATION_ERROR` | El body no cumple el esquema: `ids` vacío, con **ids repetidos**, con **más de 200** elementos o con algo que no es un entero ≥ 1; propiedades no admitidas; ninguna de `categoryId`, `status` y `excludedFromTotals`; valores fuera de tipo o de enumeración; **desde la feature 49**, `excludedFromTotals` con un valor que no es literalmente `true` ni `false` (`null`, `"true"`, `0`, `1`…). También si el `kind` de la categoría no coincide con el `type` de alguno de los movimientos, o si alguno es `neutral` y se manda categoría. **No se modifica nada.** |
| 404         | `NOT_FOUND`        | Alguno de los `ids` no corresponde a un movimiento existente, o el `categoryId` enviado no existe. **No se modifica nada.** |

---

### `POST /api/movements/confirm-all`

Cierra de una vez **todo lo que sigue abierto** (2026-10-16): da una categoría a
cada movimiento que no la tiene, según su tipo, y da por revisado cada movimiento
`pending_review`. Es la respuesta a una decisión del humano: distinguir el
supermercado del gimnasio a mano, movimiento a movimiento, no le compensa; lo que
quiere es que **ninguna cifra quede incompleta** («38 sin categorizar — 22 % del
gasto») y que la cola de pendientes no sea un trabajo mensual.

**Body** (los dos obligatorios)

| Campo               | Tipo                 | Reglas                                                                                     |
| ------------------- | -------------------- | ------------------------------------------------------------------------------------------ |
| `expenseCategoryId` | number (entero ≥ 1)  | Categoría existente de `kind: "expense"`. La recibe **cada movimiento `expense` sin categoría**. |
| `incomeCategoryId`  | number (entero ≥ 1)  | Categoría existente de `kind: "income"`. La recibe **cada movimiento `income` sin categoría**.   |

```json
{ "expenseCategoryId": 17, "incomeCategoryId": 16 }
```

**Qué hace, en una sola transacción y en este orden**

1. Escribe `expenseCategoryId` en cada `expense` con `categoryId` a `null`, e
   `incomeCategoryId` en cada `income` con `categoryId` a `null`, **salvo** las
   piernas de un traspaso enlazado (`transferId != null`) y los movimientos de un
   producto de inversión (`productId != null`), que no son gasto ni ingreso y se
   quedan sin categoría. Un `neutral` tampoco la recibe. Un movimiento que ya
   tenía categoría **no la cambia**.
2. Pasa a `confirmed` **todo** movimiento `pending_review`, tenga la categoría que
   tenga (también las piernas de traspaso y los de producto).

Cada categoría que escribe el paso 1 lleva además `categorySource: "closing"`
(desde la feature 60): por eso una regla creada o cambiada después puede moverla a
su propia categoría (ver [`POST /api/category-rules`](#post-apicategory-rules)).
Un movimiento que ya tenía categoría conserva también su `categorySource`.

No toca **ningún otro campo**: ni el hecho bancario, ni `excludedFromTotals`, ni
`transferId`. Los `totals` de `GET /api/movements` y de `GET /api/overview` no se
mueven (`categoryId` y `status` nunca entran en una suma). Las categorías de
arranque incluyen desde esta fecha `Otros gastos` (`expense`), pensada como pareja
de `Otros ingresos` para este endpoint; `pnpm run seed:categories` la crea si
falta.

**Respuesta 200**

```json
{ "categorized": { "expense": 980, "income": 71 }, "confirmed": 1667 }
```

- `categorized.expense` / `categorized.income`: cuántos movimientos recibieron
  cada categoría en **esta** llamada.
- `confirmed`: cuántos pasaron de `pending_review` a `confirmed` en esta llamada.
- Una segunda llamada seguida responde con ceros: es idempotente.

> **Corre también al final de cada importación** (desde el 2026-10-16): el último
> paso de [`POST /api/import`](#post-apiimport), después de las reglas, hace esta
> misma operación con `Otros gastos` y `Otros ingresos` buscadas por nombre, y lo
> cuenta en el campo `closing` del informe (`null` si falta alguna de las dos).
> Por eso, tras una importación con las dos categorías de arranque, una llamada a
> esta ruta normalmente responde con ceros.

**Errores**

| Código HTTP | `code`             | Cuándo                                                                                                                           |
| ----------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| 400         | `VALIDATION_ERROR` | Falta uno de los dos campos, hay una propiedad desconocida (no admite `ids` ni filtros), o el `kind` de una categoría no es el que toca. **No se escribe nada.** |
| 404         | `NOT_FOUND`        | Alguna de las dos categorías no existe. **No se escribe nada.**                                                                   |

---

### `PATCH /api/movements/:id`

Actualiza **exclusivamente** la categoría, el estado de revisión y/o (desde la
feature 49) la marca de «no cuenta en las sumas» de **un**
movimiento existente (para varios a la vez, ver
[`PATCH /api/movements`](#patch-apimovements)). Ningún otro campo puede viajar
por aquí: el importe, el
tipo, las fechas, la descripción, el `balanceAfter`, el `transferId`… son el
hecho bancario (o el enlace de un traspaso) y no se tocan; el saldo de la cuenta
no cambia por nada de lo que viaja aquí. Los `totals` de `GET /api/movements` y
de `GET /api/overview` no cambian por categorizar ni por confirmar; **solo**
cambian al escribir `excludedFromTotals` (y desde la feature 62
`ownershipDecision`, ver el párrafo siguiente), y desde la feature 57 ni eso si el
movimiento es de depósito (ver
[Movimientos de depósito en las sumas](#movimientos-de-depósito-en-las-sumas)).

**Desde la feature 62** también se escribe aquí `ownershipDecision`: tu respuesta
a si el movimiento es dinero entre tus cuentas, que manda sobre lo que reconozca
la tabla de cuentas propias. Cambia las tres sumas como dice
[Movimientos entre tus cuentas en las sumas](#movimientos-entre-tus-cuentas-en-las-sumas).

**Desde la feature 60**, mandar un `categoryId` numérico deja además
`categorySource: "manual"` (también si es la categoría que ya tenía): desde ese
momento ninguna regla lo cambia. Mandar `categoryId: null` deja
`categorySource: null`. Si el body no lleva `categoryId`, `categorySource` no
cambia.

**Body** (al menos uno de los cuatro campos; pueden ir juntos en la misma petición)
| Campo        | Tipo                                    | Reglas                                                            |
| ------------ | --------------------------------------- | ----------------------------------------------------------------- |
| `categoryId` | number (entero ≥ 1) \| null             | Id de una categoría existente cuyo `kind` **coincida con el `type`** del movimiento (`expense`↔`expense`, `income`↔`income`). `null` **quita** la categoría. Un movimiento `neutral` (importe 0) no se categoriza. |
| `status`     | `"confirmed"` \| `"pending_review"`     | Funciona en los dos sentidos: dar por revisado y volver atrás.    |
| `excludedFromTotals` | boolean (`true` \| `false`, **literales**) | **Desde la feature 49.** `true` saca el movimiento de las sumas de `income` y `expense`; `false` lo devuelve, exactamente como estaba. **Desde la feature 57, salvo en un movimiento de depósito, donde la marca se guarda pero no cambia lo que suma** (ver [Movimientos de depósito en las sumas](#movimientos-de-depósito-en-las-sumas)). Se puede marcar cualquier movimiento, también un `neutral` y también una pierna de traspaso. **Solo vale el booleano JSON**: `null`, `"true"`, `"false"`, `0` o `1` → **400 `VALIDATION_ERROR`**, sin escribir nada (no se convierten a booleano). |
| `ownershipDecision` | `"mine"` \| `"not_mine"` \| null | **Desde la feature 62.** `"mine"` = es tuyo: sale de las tres sumas; `"not_mine"` = no es tuyo: cuenta como contaría sin la tabla de cuentas propias y deja de salir como dudoso; `null` = deshace la decisión y el movimiento vuelve al reconocimiento. Cualquier otro valor → **400 `VALIDATION_ERROR`**, sin escribir nada. Solo en este endpoint. |

```json
{ "excludedFromTotals": true }
```

```json
{ "ownershipDecision": "mine" }
```

> Un body vacío (`{}`) o con cualquier otra propiedad (`amount`,
> `description`…) responde **400 `VALIDATION_ERROR`**: no se ignora ni se
> descarta en silencio.

**Respuesta 200** — el movimiento serializado completo (la misma forma que cada
elemento de `movements` en `GET /api/movements`, **salvo `deposit`**,
**`ownership`** e **`investmentPurchase`**, que solo viajan en
`GET /api/movements` desde las features 57, 62 y 71 y en `GET /api/needs-attention`
desde la feature 72), con su `account` y su `category` embebidos. Lleva `ownershipDecision`.

**Errores**
| Código HTTP | `code`             | Cuándo                                                            |
| ----------- | ------------------ | ----------------------------------------------------------------- |
| 400         | `VALIDATION_ERROR` | El body no cumple el esquema (vacío, propiedades no admitidas, valores fuera de tipo/enumeración; **desde la feature 49**, `excludedFromTotals` con un valor que no es literalmente `true` ni `false`); el `kind` de la categoría no coincide con el `type` del movimiento; o el movimiento es `neutral` y se le manda una categoría. No se modifica nada. |
| 404         | `NOT_FOUND`        | El movimiento no existe, o el `categoryId` enviado no existe.     |

---

### `POST /api/transfers`

Enlaza **a mano** dos movimientos existentes como las dos piernas de un
traspaso entre cuentas propias (feature 44). Es el remiendo para lo que la
detección automática no puede resolver (un grupo dudoso, un traspaso que tardó
más de 3 días); no sustituye a la detección, que sigue corriendo sola tras cada
importación. **No crea ni borra movimientos**: solo escribe el mismo
`transferId` —fabricado por el servidor, nunca por el cliente— en las dos
piernas, juntas o ninguna (una transacción). Ningún otro campo cambia.

**Body**
| Campo         | Tipo                        | Reglas                                             |
| ------------- | --------------------------- | -------------------------------------------------- |
| `movementIds` | `[number, number]` (enteros ≥ 1, **distintos**) | Los ids de las dos piernas. Exactamente dos; cualquier otra propiedad en el body es un 400, nunca se descarta en silencio. |

La compatibilidad es obligatoria: **importe igual**, un `expense` y un `income`
(`neutral` nunca es pierna), y **cuentas distintas**. Lo que NO se exige es la
ventana de 3 días de la detección: aquí manda el humano aunque las fechas estén
lejos. Tampoco se consulta la memoria de un deshecho anterior: volver a enlazar
a mano una pareja que tú mismo deshiciste es legítimo.

**Respuesta 201**

```json
{
  "transferId": "3b6c1c4e-…",
  "movements": [ { "id": 210, "transferId": "3b6c1c4e-…", "…": "…" },
                 { "id": 587, "transferId": "3b6c1c4e-…", "…": "…" } ]
}
```

`movements` son los dos movimientos serializados completos (la misma forma que
en `GET /api/movements`, salvo `deposit`, `ownership` e `investmentPurchase`, que
solo viajan allí desde las features 57, 62 y 71 y en `GET /api/needs-attention`
desde la feature 72), en el orden en que llegaron
los ids.

**Traspasos y la marca `excludedFromTotals` (feature 49).** Son independientes:
un movimiento marcado se puede enlazar igual que uno sin marcar, y enlazarlo no
cambia su marca. Tampoco la cambian `DELETE /api/transfers/:transferId` ni la
detección de traspasos que corre tras cada importación.

**Errores**
| Código HTTP | `code`             | Cuándo                                                            |
| ----------- | ------------------ | ----------------------------------------------------------------- |
| 400         | `VALIDATION_ERROR` | El body no es exactamente `movementIds` con dos enteros ≥ 1 distintos (menos o más elementos, ids repetidos, propiedades desconocidas, body vacío); los importes difieren (el mensaje nombra los dos); los tipos no son un `expense` y un `income`; o las dos piernas son de la misma cuenta. No se escribe nada. |
| 404         | `NOT_FOUND`        | Alguno de los dos ids no corresponde a un movimiento existente.   |
| 409         | `CONFLICT`         | Alguna de las dos piernas ya tiene `transferId` (deshaz esa pareja primero), o otra escritura llegó antes durante la transacción. No se escribe nada. |

---

### `DELETE /api/transfers/:transferId`

Deshace una pareja de traspaso —**manual o de la detección, misma regla**— y
apunta en cada pierna la memoria del enlace deshecho, de forma que la siguiente
pasada de la detección **no vuelva a juntar a esas dos** (el veto es de la
pareja, no del movimiento: cada pierna sigue siendo candidata para emparejarse
con otros). Esa memoria es maquinaria interna: **no** aparece en
`GET /api/movements` ni en ningún otro endpoint. Una sola sentencia escribe las
dos piernas a la vez: `transferId` a `null` y la memoria con el valor que
acaban de perder. Nada más cambia y nada se borra (tampoco `excludedFromTotals`).

Desde la feature 49, deshacer es la forma de corregir una pareja **falsa** (dos
movimientos que la detección enlazó y no eran un traspaso tuyo): en cuanto se
deshace, sus dos piernas **vuelven a sumar** en los `totals` de
`GET /api/movements` —la de gasto en `expense`, la de ingreso en `income`—
siempre que ninguna de las dos esté marcada con `excludedFromTotals: true`, y la
pareja deja de salir en [`GET /api/transfers`](#get-apitransfers). Desde la
feature 57, una pierna que sea un movimiento de depósito suma lo que diga su
`deposit.countedAmount`, enlazada o no (ver
[Movimientos de depósito en las sumas](#movimientos-de-depósito-en-las-sumas)).

**Respuesta 204** — sin cuerpo.

**Errores**
| Código HTTP | `code`      | Cuándo                                            |
| ----------- | ----------- | ------------------------------------------------- |
| 404         | `NOT_FOUND` | Ningún movimiento lleva ese `transferId`.         |

---

### `GET /api/transfers`

Lista **todas las parejas de traspaso enlazadas** que hay ahora mismo en la base
(feature 49, 2026-09-27), para poder revisarlas y deshacer las falsas con
[`DELETE /api/transfers/:transferId`](#delete-apitransferstransferid). Da igual
quién las enlazó: la detección de traspasos o el enlace manual
(`POST /api/transfers`). **Solo lectura**: no escribe nada.

No tiene parámetros. **No va paginada** ni admite filtros: devuelve todas las
parejas de una vez. Un parámetro de query desconocido **se ignora** (responde
200 igual). Eso incluye `page` y `pageSize`: **no paginan**; con `?page=2` la
respuesta sigue trayendo todas las parejas.

**Respuesta 200**

```json
{
  "pairs": [
    {
      "transferId": "3b6c1c4e-…",
      "movements": [
        { "id": 210, "type": "expense", "bookingDate": "2026-08-03", "amount": "100.00",
          "accountId": 1, "transferId": "3b6c1c4e-…", "excludedFromTotals": false, "…": "…" },
        { "id": 587, "type": "income", "bookingDate": "2026-08-05", "amount": "100.00",
          "accountId": 2, "transferId": "3b6c1c4e-…", "excludedFromTotals": false, "…": "…" }
      ]
    }
  ]
}
```

- `pairs`: una entrada por cada `transferId` distinto que existe. `pairs: []`
  si no hay ninguna pareja enlazada (no es un error).
- `pairs[].transferId`: el enlace que comparten las dos piernas; es el que se
  pasa a `DELETE /api/transfers/:transferId` para deshacerla.
- `pairs[].movements`: las **dos piernas**, serializadas completas con la misma
  forma que cada elemento de `movements` en
  [`GET /api/movements`](#get-apimovements) (con `account` y `category`
  embebidos), salvo `deposit`, `ownership` e `investmentPurchase`, que solo viajan
  allí desde las features 57, 62 y 71 y en `GET /api/needs-attention` desde la
  feature 72.
  **Primero el `expense`, después el `income`.**
- **Orden de las parejas:** de la más reciente a la más antigua, según la
  `bookingDate` **más reciente de sus dos piernas**. Si dos parejas empatan en
  esa fecha, por `transferId` ascendente, para que el orden sea siempre el mismo.

**Errores:** ninguno propio. Un fallo de la base es un
**500 `INTERNAL_SERVER_ERROR`** con el cuerpo genérico.

---

### `GET /api/transfers/ambiguous`

Devuelve los **traspasos dudosos**: los grupos de movimientos que parecen
traspasos entre cuentas propias pero que la detección **no puede emparejar sin
ambigüedad** (feature 49, 2026-09-27). Se **calculan en el momento de la
petición**, no se guardan: con la misma lectura de candidatos y la misma función
de emparejado que usa la detección al final de cada importación. Por eso, si
después de importar enlazaste o deshiciste algo a mano, la respuesta ya lo
refleja. **Solo lectura**: no enlaza nada ni escribe nada en la base, aunque al
calcular encontrara algo emparejable (eso lo hace solo la detección, al
importar).

No tiene parámetros. Un parámetro de query desconocido **se ignora** (responde
200 igual).

**Respuesta 200** — los mismos dos campos, con la misma forma, que
`transfers.ambiguousCount` y `transfers.ambiguous` del informe de
[`POST /api/import`](#post-apiimport):

```json
{
  "ambiguousCount": 1,
  "ambiguous": [
    {
      "amount": "500.00",
      "movements": [
        { "id": 12, "accountId": 1, "accountAlias": "bankinter ···0236",
          "accountBank": "bankinter", "accountIban": "ES0000000000000000000236",
          "type": "expense", "bookingDate": "2026-08-01", "description": "TRANSFERENCIA" },
        { "id": 40, "accountId": 2, "accountAlias": "openbank ···1111",
          "accountBank": "openbank", "accountIban": "ES0000000000000000001111",
          "type": "income", "bookingDate": "2026-08-01", "description": "TRANSFERENCIA RECIBIDA" },
        { "id": 41, "accountId": 3, "accountAlias": "n26 ···2222",
          "accountBank": "n26", "accountIban": "ES0000000000000000002222",
          "type": "income", "bookingDate": "2026-08-02", "description": "ABONO" }
      ]
    }
  ]
}
```

- `ambiguousCount`: cuántos **grupos** dudosos hay (grupos, no movimientos).
  Siempre igual a `ambiguous.length`.
- `ambiguous`: cada grupo, **entero**, con su `amount` y los datos de cada
  movimiento para localizarlo (`id`, `accountId`, `accountAlias`, `accountBank`,
  `accountIban`, `type`, `bookingDate`, `description`; los dos de en medio desde el
  2026-10-16, ver el campo `ambiguous` de `POST /api/import`). Qué hace dudoso a
  un grupo está explicado en el
  campo `ambiguous` del informe de `POST /api/import`; desde el 2026-10-16 entra
  también aquí una pareja única por importe y fechas cuyos conceptos no dicen que
  sea un traspaso (ADR-036). `ambiguousCount: 0` y `ambiguous: []` si no hay
  ninguno (no es un error).

Para resolver un grupo dudoso a mano se enlazan sus dos piernas con
[`POST /api/transfers`](#post-apitransfers); en la siguiente petición a este
endpoint ese grupo habrá cambiado o desaparecido.

**Errores:** ninguno propio. A diferencia de la detección que corre al importar
(que, si falla, lo apunta en el informe y no rompe la importación), aquí un fallo
de la base es un **500 `INTERNAL_SERVER_ERROR`** con el cuerpo genérico.

---

### `GET /api/overview`

Una sola consulta de **solo lectura** (feature "money-overview", 2026-09-05) que
responde de un vistazo: cuánto dinero hay en total, cómo está repartido entre
las cuentas, y cuánto entró, salió y quedó (entradas menos salidas) en un mes.

No calcula nada propio — ese es el punto del endpoint:

- El saldo de cada cuenta (y por tanto el total) sale de **la misma fórmula**
  que publica [`GET /api/accounts`](#get-apiaccounts) (el ancla de la cuenta más
  los movimientos posteriores, feature 31). Los dos endpoints dicen siempre el
  mismo número para la misma cuenta.
- Los totales del mes salen de **la misma suma** que los `totals` de
  [`GET /api/movements`](#get-apimovements) (feature 36), con sus mismas
  exclusiones: quedan fuera los `neutral`, las dos piernas de un traspaso
  (`transferId != null`), las aportaciones a un producto de inversión
  (`productId != null`) y, **desde la feature 49**, los movimientos marcados con
  `excludedFromTotals: true`. Quitar la marca devuelve el movimiento a los
  totales de su mes exactamente como estaba. La marca **no** mueve los saldos
  (`totalBalance`, `balance`).
- **Desde la feature 57**, `period.totals` sigue la misma regla de depósitos que
  los `totals` de `GET /api/movements`: una apertura y una cancelación de
  depósito suman `0`, un vencimiento suma solo su interés y uno dudoso suma `0`,
  sin mirar su marca, su `transferId` ni su `productId` (ver
  [Movimientos de depósito en las sumas](#movimientos-de-depósito-en-las-sumas)).
  El capital se busca en toda la historia de la cuenta, no solo en el mes
  pedido. Los saldos no cambian.
- **Desde la feature 62**, `period.totals` deja fuera también lo que la tabla de
  cuentas propias reconoce como dinero entre tus cuentas, igual que los `totals`
  de `GET /api/movements` (ver
  [Movimientos entre tus cuentas en las sumas](#movimientos-entre-tus-cuentas-en-las-sumas)).
  Los saldos no cambian.
- **Desde la feature 71**, `period.totals` deja fuera también las compras de
  inversión de MyInvestor, igual que los `totals` de `GET /api/movements` (ver
  [Compras de inversión de MyInvestor en las sumas](#compras-de-inversión-de-myinvestor-en-las-sumas)).
  Los saldos no cambian.

Las **inversiones no aparecen aquí**: tendrán su propia consulta (feature 39).

**Parámetros de querystring**

| Parámetro | Tipo               | Qué hace                                                                 |
| --------- | ------------------ | ------------------------------------------------------------------------ |
| `month`   | string (`YYYY-MM`) | El mes del que se quieren los totales. **Opcional**: sin él, el mes en curso (UTC). Un valor mal formado (`2026-13`, una fecha completa) → **400 `VALIDATION_ERROR`**, nunca se adivina un mes. |

**Respuesta 200**
```json
{
  "totalBalance": "1275.50",
  "accounts": [
    {
      "id": 1,
      "iban": "ES9820385778983000760236",
      "bank": "bankinter",
      "alias": "bankinter ···0236",
      "type": "checking",
      "balance": "1200.00"
    },
    {
      "id": 2,
      "iban": "ES9121000418450200051332",
      "bank": "n26",
      "alias": "n26 ···1332",
      "type": "checking",
      "balance": "75.50"
    }
  ],
  "period": {
    "month": "2026-06",
    "from": "2026-06-01",
    "to": "2026-06-30",
    "totals": { "income": "1500.00", "expense": "400.25", "net": "1099.75" }
  }
}
```

- `totalBalance`: la suma del `balance` de todas las cuentas. String decimal,
  como todos los importes del contrato.
- `accounts`: una entrada por cuenta, con la misma forma embebida que el
  `account` de cada movimiento en `GET /api/movements` más su `balance`.
- `period.month`: el mes sobre el que se calcularon los totales — el pedido, o
  el mes en curso si no se pidió ninguno. `from`/`to` son su primer y último
  día, **ambos incluidos**.
- `period.totals`: la misma forma que los `totals` de `GET /api/movements`
  (`income` = lo que entró, `expense` = lo que salió, `net` = `income −
  expense`, que es el ahorro del mes). Los saldos (`totalBalance`, `balance`)
  **no dependen del mes pedido**: el dinero sigue ahí sea cual sea el periodo.

Un mes **sin movimientos no es un error**: responde 200 con los tres totales a
`"0.00"`. Un parámetro de querystring **desconocido se ignora** (el esquema lo
descarta antes del handler), igual que en `GET /api/movements`.

**Errores**

| Código HTTP | `code`             | Cuándo                                              |
| ----------- | ------------------ | --------------------------------------------------- |
| 400         | `VALIDATION_ERROR` | `month` no tiene la forma `YYYY-MM` (mes 01–12).    |

> Solo existe el `GET`: este endpoint **no escribe nada** (no hay `POST`, ni
> `PATCH`, ni `DELETE` bajo `/api/overview`).

---

### `GET /api/expenses-by-category`

Una sola consulta de **solo lectura** (feature 63 `expenses-by-category`,
2026-10-21) que, para un **mes** o un **año natural**, da lo gastado en cada
categoría, lo gastado en el periodo con que se compara y la diferencia, si la
categoría es nueva o ya no está, y sus movimientos; todo separado en **gasto
fijo** y **gasto variable** según la marca `isFixed` que el humano pone en cada
categoría ([`PATCH /api/categories/:id`](#patch-apicategoriesid)). Sustituye a
`GET /api/recurring-expenses`, retirada en la feature 64 (ver
[Rutas retiradas](#rutas-retiradas)). Se calcula en cada petición y **no guarda
nada**.

Agrupa **solo por categoría** (el `categoryId` del movimiento), nunca por el
concepto que escribe el banco. **Solo gastos**: los ingresos no entran.

**Parámetros de querystring** — exactamente uno de `month` y `year`.

| Parámetro | Tipo | Qué hace |
| --------- | ---- | -------- |
| `month`   | string (`YYYY-MM`, mes 01–12, año desde el 2000) | El mes que se pide. No puede ir junto con `year`. Un año anterior al 2000 (también el `0000`) se rechaza con `400 VALIDATION_ERROR` (feature 65). |
| `year`    | string (`YYYY`, cuatro cifras, desde el 2000) | El año natural que se pide, de enero a diciembre. No puede ir junto con `month`. Un año anterior al 2000 (también el `0000`) se rechaza con `400 VALIDATION_ERROR` (feature 65). |
| `compare` | `"previous-month"` \| `"same-month-last-year"` | **Solo con `month`.** Con qué mes se compara: el anterior (`2026-03` con `2026-02`) o el mismo del año anterior (`2026-03` con `2025-03`). Por defecto, `"previous-month"`. Para ver las dos comparaciones de un mes se hacen dos peticiones. |

**El periodo pedido y el comparado** (las fechas, en hora de Madrid):

- **Un mes:** del día 1 al último día del mes, comparado con el mes que diga
  `compare`. El **mes en curso** se compara tal cual va con el mes anterior
  entero, como hace [`GET /api/overview`](#get-apioverview).
- **Un año anterior al año de hoy:** de enero a diciembre, comparado con el año
  anterior entero.
- **El año de hoy (en curso):** de enero al último día del **mes de hoy**,
  comparado con **los mismos meses del año anterior** (pedido en octubre de
  2026: enero–octubre de 2026 con enero–octubre de 2025).
- **Un año posterior al de hoy:** se trata como un año cerrado (de enero a
  diciembre, con el anterior entero); no es un error, sale todo a `"0.00"`.

**Qué gasto entra.** Exactamente lo que [`GET /api/overview`](#get-apioverview)
suma como `period.totals.expense` (en el código, la misma función,
`isCountedExpense`, con las mismas lecturas de depósitos, de cuentas propias y,
desde la feature 71, de compras de inversión de MyInvestor):
`type: "expense"`, sin `transferId` (fuera las dos piernas de un traspaso), sin
`productId` (fuera las aportaciones a un producto de inversión), sin
`excludedFromTotals: true`, que no sea un movimiento de depósito (ver
[Movimientos de depósito en las sumas](#movimientos-de-depósito-en-las-sumas))
y que no sea dinero entre tus cuentas (`ownership.status` `"own"` o `"mine"`,
ver
[Movimientos entre tus cuentas en las sumas](#movimientos-entre-tus-cuentas-en-las-sumas);
un dudoso sí entra) y, desde la feature 71, que no sea una compra de inversión
de MyInvestor (ver
[Compras de inversión de MyInvestor en las sumas](#compras-de-inversión-de-myinvestor-en-las-sumas)).
Los ingresos y los `neutral` no entran nunca. Por eso **el
`amount` de un mes es igual al `period.totals.expense` de
`GET /api/overview?month=` de ese mes**, y el de un año, a la suma de los de sus
meses.

**Una línea por categoría** que tenga gasto que entre en el periodo pedido o en
el comparado:

- Una categoría cuyo gasto que entra es `0` en los dos periodos **no tiene
  línea**, aunque tenga movimientos (por ejemplo, solo aperturas de depósito).
- Los gastos que entran **sin categoría** van juntos en una línea con
  `category: null`, siempre en el grupo `variable`.
- Una **subcategoría tiene su propia línea**, con su `parentId`, y no se suma a
  la de su padre. Va al grupo que diga **su** `isFixed`, no el de su padre.
- `Otros gastos` se trata como cualquier otra categoría.

**Respuesta 200** (`?month=2026-09`, sin `compare`)
```json
{
  "period": { "month": "2026-09", "year": null, "from": "2026-09-01", "to": "2026-09-30", "months": 1 },
  "compared": { "from": "2026-08-01", "to": "2026-08-31", "months": 1 },
  "compare": "previous-month",
  "amount": "714.20",
  "comparedAmount": "688.34",
  "difference": "25.86",
  "fixed": {
    "amount": "612.37",
    "comparedAmount": "612.37",
    "difference": "0.00",
    "lines": [
      {
        "category": { "id": 3, "name": "Vivienda", "parentId": null, "isFixed": true },
        "amount": "612.37",
        "comparedAmount": "612.37",
        "difference": "0.00",
        "change": null,
        "monthlyAmount": null,
        "movements": [
          { "id": 1802, "bookingDate": "2026-09-01", "description": "RECIBO /ALQUILER FICTICIO", "amount": "612.37", "accountId": 1 }
        ]
      }
    ]
  },
  "variable": {
    "amount": "101.83",
    "comparedAmount": "75.97",
    "difference": "25.86",
    "lines": [
      {
        "category": { "id": 21, "name": "Combustible", "parentId": 4, "isFixed": false },
        "amount": "87.46",
        "comparedAmount": "52.16",
        "difference": "35.30",
        "change": null,
        "monthlyAmount": null,
        "movements": [
          { "id": 1847, "bookingDate": "2026-09-24", "description": "ESTACION SERVICIO INVENTADA", "amount": "39.63", "accountId": 2 },
          { "id": 1771, "bookingDate": "2026-09-12", "description": "ESTACION SERVICIO INVENTADA", "amount": "47.83", "accountId": 2 }
        ]
      },
      {
        "category": null,
        "amount": "14.37",
        "comparedAmount": "0.00",
        "difference": "14.37",
        "change": "new",
        "monthlyAmount": null,
        "movements": [
          { "id": 1819, "bookingDate": "2026-09-08", "description": "COMPRA SIN CATEGORIA INVENTADA", "amount": "14.37", "accountId": 1 }
        ]
      },
      {
        "category": { "id": 9, "name": "Restaurantes", "parentId": null, "isFixed": false },
        "amount": "0.00",
        "comparedAmount": "23.81",
        "difference": "-23.81",
        "change": "gone",
        "monthlyAmount": null,
        "movements": []
      }
    ]
  }
}
```

Todos los importes son strings decimales con dos decimales, como en el resto del
contrato; las fechas, `YYYY-MM-DD`.

- `period`: el periodo pedido. `month` (`YYYY-MM`) o `year` (`YYYY`), el otro a
  `null`; `from` y `to`, su primer y último día, **ambos incluidos**; `months`,
  cuántos meses abarca (`1` en un mes, `12` en un año cerrado, los que lleva en
  el año en curso).
- `compared`: el periodo comparado, con `from`, `to` y `months`. Nunca se solapa
  con `period`.
- `compare`: con qué se comparó: `"previous-month"` o `"same-month-last-year"`
  con `month`; `"previous-year"` siempre con `year`.
- `amount` / `comparedAmount` / `difference`: lo gastado en el periodo pedido, en
  el comparado y `amount − comparedAmount` (positivo, subió; negativo, bajó).
  En la raíz, la suma de los dos grupos.
- `fixed` / `variable`: los dos grupos, cada uno con la suma de sus líneas
  (`amount`, `comparedAmount`, `difference`) y sus `lines`. `fixed` lleva las
  líneas de las categorías con `isFixed: true`; `variable`, el resto y la línea
  sin categoría. Un grupo sin líneas sale con los tres importes a `"0.00"` y
  `lines: []`.

  Cada línea:

  | Campo | Qué es |
  | --- | --- |
  | `category` | `id`, `name`, `parentId` e `isFixed` de la categoría, o `null` para los gastos sin categoría. |
  | `amount` | Lo gastado en esa categoría en el periodo pedido. |
  | `comparedAmount` | Lo gastado en esa categoría en el periodo comparado. |
  | `difference` | `amount − comparedAmount`. Puede ser negativo (`"-23.81"`). |
  | `change` | `"new"` si `comparedAmount` es `0` y `amount` no (nueva); `"gone"` si `amount` es `0` y `comparedAmount` no (ya no está); `null` en el resto. |
  | `monthlyAmount` | **Solo con `year`:** `amount` entre los `months` del periodo, redondeado a céntimos (entre 12 en un año cerrado; entre los meses que lleva en el año en curso). Con `month`, `null`. |
  | `movements` | Los gastos que entran de esa categoría **en el periodo pedido** (no los del comparado), con `id`, `bookingDate`, `description`, `amount` y `accountId`, en el orden de [`GET /api/movements`](#get-apimovements): `bookingDate` del más reciente al más antiguo, después la posición dentro del día y después el `id`. Su suma es el `amount` de la línea. Una línea `"gone"` trae `[]`. El resto de campos de un movimiento se pide a `GET /api/movements`. |

  Orden de las líneas dentro de cada grupo: `amount` de mayor a menor; a
  igualdad, `comparedAmount` de mayor a menor; después, por nombre de
  categoría, y la línea sin categoría detrás.

Con `?year=2025` la forma es la misma; cambian `period` (`"month": null`,
`"year": "2025"`, de `2025-01-01` a `2025-12-31`, `"months": 12`), `compared`
(de `2024-01-01` a `2024-12-31`), `"compare": "previous-year"` y el
`monthlyAmount` de cada línea, que deja de ser `null`: una línea con
`"amount": "1471.20"` trae `"monthlyAmount": "122.60"`. ⚠️ Un año en el que
faltan meses por importar divide igual entre 12: la respuesta no avisa de los
meses que faltan.

**Respuesta vacía.** Sin ningún gasto que entre en los dos periodos, responde 200
con los importes a `"0.00"` y los dos grupos con `lines: []`. No es un error.

**Errores**

| Código HTTP | `code`             | Cuándo |
| ----------- | ------------------ | ------ |
| 400         | `VALIDATION_ERROR` | No viaja ni `month` ni `year`; viajan los dos; `month` no es `YYYY-MM` con mes 01–12; `year` no son cuatro cifras; el año de `month` o `year` es anterior al 2000 (feature 65); `compare` viaja junto con `year`; o `compare` no es `"previous-month"` ni `"same-month-last-year"`. No se escribe nada. |

> Solo existe el `GET`: este endpoint **no escribe nada** (no hay `POST`, ni
> `PATCH`, ni `DELETE` bajo `/api/expenses-by-category`).

---

### `GET /api/own-accounts`

**Desde la feature 62** (2026-10-20). La tabla de cuentas propias entera: cada
fila con la forma de [`OwnAccount`](#ownaccount), ordenadas por `bank`, después
por `name` y después por `id`. Solo lectura.

**Respuesta 200**
```json
{
  "ownAccounts": [
    {
      "id": 7,
      "name": "Hucha inventada",
      "bank": "Bankinter",
      "accountNumber": null,
      "type": "savings",
      "openedAt": null,
      "closedAt": null,
      "texts": ["Hucha inventada"],
      "createdAt": "2026-10-20T09:15:02.000Z",
      "updatedAt": "2026-10-20T09:15:02.000Z"
    }
  ]
}
```

Una tabla vacía responde `{ "ownAccounts": [] }`.

---

### `POST /api/own-accounts`

**Desde la feature 62.** Da de alta una fila de la tabla de cuentas propias con
sus textos. No hay `DELETE`: una fila que ya no quieras se deja sin textos, y
entonces no reconoce nada.

**Body**

| Campo           | Tipo                         | Reglas |
| --------------- | ---------------------------- | ------ |
| `name`          | string                       | **Obligatorio.** No vacío ni en blanco; se guarda sin espacios en los extremos. |
| `bank`          | string                       | **Obligatorio.** Igual que `name`. |
| `type`          | `"checking"` \| `"savings"` \| `"investment"` \| `"deposit"` \| `"crypto"` \| `"other"` | **Obligatorio.** |
| `accountNumber` | string \| null               | Opcional. Solo informativo. |
| `openedAt`      | string (`YYYY-MM-DD`) \| null | Opcional. |
| `closedAt`      | string (`YYYY-MM-DD`) \| null | Opcional. No puede ser anterior a `openedAt`. |
| `texts`         | string[]                     | Opcional (def. `[]`). Cada texto tiene que quedarse en **3 caracteres o más** una vez comparado como dice [Movimientos entre tus cuentas en las sumas](#movimientos-entre-tus-cuentas-en-las-sumas). Dos textos que comparados así son iguales se guardan **una vez**, el primero tal como se escribió. |

```json
{
  "name": "Cartera indexada inventada",
  "bank": "Trade Republic",
  "type": "investment",
  "openedAt": "2024-03-11",
  "texts": ["Cartera Indexada Inventada", "Trade Republic"]
}
```

**Respuesta 201** — la fila creada, con la forma de [`OwnAccount`](#ownaccount).

**Errores**

| Código HTTP | `code`             | Cuándo |
| ----------- | ------------------ | ------ |
| 400         | `VALIDATION_ERROR` | Falta `name`, `bank` o `type`; `name` o `bank` vacío o en blanco; `type` fuera de la lista; una fecha que no es `YYYY-MM-DD`; `closedAt` anterior a `openedAt`; un texto de menos de 3 caracteres una vez comparado; o una propiedad no admitida. No se escribe nada. |

---

### `PATCH /api/own-accounts/:id`

**Desde la feature 62.** Cambia **solo los campos que viajan** de una fila de la
tabla de cuentas propias. Los campos y sus reglas son los de
[`POST /api/own-accounts`](#post-apiown-accounts), todos opcionales, con al menos
uno. `texts`, si viaja, **sustituye la lista entera**, en una transacción.
`openedAt`, `closedAt` y `accountNumber` se borran mandando `null`. `closedAt`
anterior a `openedAt` se comprueba también contra el valor ya guardado del otro.

```json
{ "texts": ["Cartera Indexada Inventada"] }
```

**Respuesta 200** — la fila completa, con la forma de [`OwnAccount`](#ownaccount).

**Errores**

| Código HTTP | `code`             | Cuándo |
| ----------- | ------------------ | ------ |
| 400         | `VALIDATION_ERROR` | Body vacío (`{}`), una propiedad no admitida, o cualquiera de las condiciones de `POST /api/own-accounts`. No se escribe nada. |
| 404         | `NOT_FOUND`        | No existe ninguna fila con ese `id`. No se escribe nada. |

---

### `GET /api/own-accounts/holder-names`

**Desde la feature 62.** Las formas en que aparece tu nombre en los conceptos,
en orden alfabético. Solo lectura.

**Respuesta 200**
```json
{ "names": ["Ana Pérez Gil", "Pérez Gil Ana"] }
```

---

### `PUT /api/own-accounts/holder-names`

**Desde la feature 62.** Sustituye las formas de tu nombre por **exactamente**
la lista que viaja (una lista vacía las borra todas). Solo vale la forma entera:
un familiar con tus mismos apellidos no casa con ella.

**Body**
```json
{ "names": ["Ana Pérez Gil", "Pérez Gil Ana"] }
```

Cada forma tiene que quedarse en **3 caracteres o más** una vez comparada como
dice [Movimientos entre tus cuentas en las sumas](#movimientos-entre-tus-cuentas-en-las-sumas);
dos formas iguales una vez comparadas se guardan una vez.

**Respuesta 200** — `{ "names": [...] }`, la lista guardada, como en
[`GET /api/own-accounts/holder-names`](#get-apiown-accountsholder-names).

**Errores**

| Código HTTP | `code`             | Cuándo |
| ----------- | ------------------ | ------ |
| 400         | `VALIDATION_ERROR` | Falta `names`, no es una lista de textos, una forma se queda en menos de 3 caracteres, o hay una propiedad no admitida. **La lista anterior queda intacta.** |

---

### `GET /api/investments/overview`

La vista de **solo lectura** de las inversiones (feature "investments-overview",
2026-09-05): cada producto con su foto del mes, cuánto cambió desde la foto
anterior (en euros y en puntos porcentuales) y cuánto se ganó en total en el
periodo, sumando la fluctuación de los productos que fluctúan y los intereses
abonados en las cuentas remuneradas. Es el primer lector de la capa que
escriben las features 26 y 29. Desde la feature 50 no es el único endpoint bajo
`/api/investments`: también está
[`GET /api/investments/deposits`](#get-apiinvestmentsdeposits), y desde la
feature 67 [`GET /api/investments/gains`](#get-apiinvestmentsgains).

Reglas que gobiernan toda la respuesta:

- **Ningún importe escrito por el humano se recalcula ni se redondea** (regla 4
  del modelo, ADR-012): los cinco importes de una `Valuation` y los cinco de un
  `SavingsSnapshot` salen tal como están guardados. Nunca se deriva
  `gain = marketValue − invested`.
- **La variación se mide sobre `gain`/`gainPercent`**, nunca sobre
  `marketValue`: así una aportación mensual no cuenta como subida del mercado.
  `change.amount` = `gain` de la foto del periodo − `gain` de la anterior
  (euros, con signo); `change.percentPoints` = diferencia de los dos
  `gainPercent`, en **puntos porcentuales** (no es un ratio nuevo).
- **Lo no computable sale como hueco, jamás como cero**: `null` en su sitio, y
  el producto listado en `periodGain.excluded` con su motivo. Una foto anterior
  puede verse, pero siempre en `previousValuation` con su propia fecha — nunca
  haciéndose pasar por la del periodo.
- **No hay patrimonio total en esta vista**: `marketValue` y `uninvestedCash`
  van como campos separados y no se suman (aviso de la feature 9). La consulta
  de patrimonio neto es [`GET /api/net-worth`](#get-apinet-worth) (feature 42),
  que no cambia nada de esta respuesta.
- **Solo lectura**: la consulta no ejecuta ninguna escritura, y
  [`GET /api/accounts`](#get-apiaccounts) queda exactamente igual que antes de
  esta feature.

**Parámetros de querystring** (los tres opcionales y combinables)

| Parámetro   | Tipo               | Qué hace                                                                 |
| ----------- | ------------------ | ------------------------------------------------------------------------ |
| `month`     | string (`YYYY-MM`) | El mes del que se quiere la vista. **Opcional**: sin él, el mes en curso (UTC). Mal formado → **400 `VALIDATION_ERROR`**, nunca se adivina un mes. |
| `productId` | int ≥ 1            | Limita `products` y `periodGain` a ese producto. Si no existe → **404 `NOT_FOUND`**. |
| `type`      | enum               | Limita a un tipo: `fund`, `etf`, `managed_portfolio`, `deposit`, `savings_account`. Otro valor → **400 `VALIDATION_ERROR`**. |

Un producto con `closedAt` **anterior al primer día del periodo** no aparece ni
suma; cerrado dentro del periodo o después, sí aparece.

**Respuesta 200** (cifras inventadas)

```json
{
  "period": { "month": "2026-08", "from": "2026-08-01", "to": "2026-08-31" },
  "products": [
    {
      "id": 1, "bank": "myinvestor", "name": "Fondo Global", "type": "fund",
      "currency": "EUR", "openedAt": "2025-11-03", "closedAt": null,
      "valuation": {
        "date": "2026-08-29", "invested": "12300.00", "marketValue": "12800.50",
        "gain": "500.50", "gainPercent": "4.07", "uninvestedCash": "10.25"
      },
      "previousValuation": {
        "date": "2026-07-30", "invested": "12000.00", "marketValue": "12380.00",
        "gain": "380.00", "gainPercent": "3.17", "uninvestedCash": "10.25"
      },
      "change": { "amount": "120.50", "percentPoints": "0.9" }
    },
    {
      "id": 4, "bank": "myinvestor", "name": "Deposito 12m", "type": "deposit",
      "currency": "EUR", "openedAt": "2026-03-02", "closedAt": null,
      "conditions": {
        "principal": "10000.00", "interestRate": "2.75",
        "expectedGain": "275.00", "maturityDate": "2027-03-02"
      }
    },
    {
      "id": 5, "bank": "trade-republic", "name": "Cuenta remunerada",
      "type": "savings_account", "currency": "EUR",
      "openedAt": "2026-01-10", "closedAt": null,
      "snapshot": {
        "date": "2026-08-31", "openingBalance": "5000.00", "moneyIn": "200.00",
        "moneyOut": "0.00", "interest": "8.40", "balance": "5208.40"
      }
    }
  ],
  "periodGain": {
    "total": "128.90",
    "fluctuation": "120.50",
    "interest": "8.40",
    "excluded": [{ "productId": 2, "name": "ETF Mundo", "reason": "no_photo_in_period" }]
  }
}
```

**La forma de cada producto depende de su `type`** — así un `null` nunca es
ambiguo: el campo solo existe en los tipos que pueden tener ese dato.

- `fund` / `etf` / `managed_portfolio` (los que fluctúan): llevan `valuation`
  (la foto del periodo, o `null` si ese mes no se subió su archivo),
  `previousValuation` (la foto más reciente anterior a la del periodo — o
  anterior al periodo, si este no tiene foto — o `null` si no hay ninguna) y
  `change` (`null` si falta cualquiera de las dos fotos; cada componente a
  `null` si el `gain`/`gainPercent` implicado es `NULL` en alguna de las dos).
- `deposit`: lleva `conditions` (las cuatro condiciones con las que se firmó) y
  **no tiene** `valuation`, `previousValuation` ni `change` — un depósito no
  fluctúa y no guarda valoraciones a propósito (ADR-012).
- `savings_account`: lleva `snapshot` (la foto del periodo, o `null` si falta).
  Su `interest` cuenta como ganancia del mes de la `date` de su foto — el mes
  en que se abonó.

`periodGain`:

- `fluctuation`: Σ de los `change.amount` computables de los productos que
  fluctúan.
- `interest`: Σ del `interest` de los `SavingsSnapshot` con `date` dentro del
  periodo.
- `total` = `fluctuation + interest`.
- `excluded`: una entrada `{ productId, name, reason }` por cada producto con
  serie que no pudo entrar en la suma. Motivos (enum cerrado):

| `reason`             | Qué significa                                                        |
| -------------------- | -------------------------------------------------------------------- |
| `no_photo_in_period` | El producto no tiene foto con `date` dentro del periodo.              |
| `no_previous_photo`  | La foto del periodo es la primera de su serie: no hay contra qué variar. |
| `gain_not_reported`  | El `gain` es `NULL` en la foto del periodo o en la anterior.          |

Un `deposit` jamás aparece en `excluded`: no tiene serie que echar en falta.

Formato de los importes: los monetarios (`Decimal(10,2)`) como string decimal
con dos decimales, igual que en todo el contrato; los porcentajes
(`gainPercent`, `interestRate`) y `change.percentPoints` **sin relleno de
ceros** (`"4.07"`, `"0.9"`): no se inventan dígitos que el humano no tecleó.

Un periodo sin ninguna foto **no** es un error: 200 con los huecos a `null`,
`excluded` poblado y los tres importes de `periodGain` a `"0.00"`. Un parámetro
de querystring **desconocido se ignora**, igual que en `GET /api/overview`.

**Errores**

| Código HTTP | `code`             | Cuándo                                                              |
| ----------- | ------------------ | ------------------------------------------------------------------- |
| 400         | `VALIDATION_ERROR` | `month` mal formado, `type` fuera del enum, `productId` no entero ≥ 1. |
| 404         | `NOT_FOUND`        | El `productId` pedido no corresponde a ningún producto.              |

> Solo existe el `GET`: este endpoint **no escribe nada** (no hay `POST`, ni
> `PATCH`, ni `DELETE` bajo `/api/investments`).

### `GET /api/investments/deposits`

Lo que generó cada depósito (feature "deposit-earnings", 2026-09-28): la lista de
**todos** los productos `deposit` —vivos, vencidos o cerrados hace meses— y, si
ya vencieron, cuánto generaron: el importe con que vencieron en el extracto
menos el `principal` de su archivo de producto. Y el total de todos. **Solo
lectura**: se calcula en cada petición y no guarda nada; no cambia el saldo de
ninguna cuenta, ni el importe, `excludedFromTotals`, `productId` o `transferId`
de ningún movimiento, ni ningún producto. [`GET /api/investments/overview`](#get-apiinvestmentsoverview)
sigue exactamente igual.

**No tiene parámetros**: responde siempre a fecha de hoy (UTC, a medianoche). Un
parámetro de querystring desconocido **se ignora**, igual que en
`GET /api/investments/overview` y `GET /api/net-worth`.

**Cómo se encuentra el vencimiento de un depósito.** Se llama «candidato» a un
movimiento que cumple las cuatro condiciones a la vez:

- es de una cuenta cuyo `bank` es el `bank` del producto;
- es de `type` `income`;
- su `bookingDate` es **exactamente** el `maturityDate` del producto (sin días de
  margen);
- su descripción la reconoce como vencimiento el código del banco (en MyInvestor:
  empieza por `INTERESES DEP`, quitados los espacios iniciales; `APERTURA DEP` y
  `CANCELACION DEP` no cuentan).

El número que lleva la descripción **no se lee** (se repite entre depósitos), y
tampoco importan `excludedFromTotals`, `transferId` ni `productId`: un
vencimiento marcado se encuentra igual. Un banco sin ese
reconocimiento no tiene candidatos.

**Estado de cada depósito** (`status`), decidido en este orden:

| `status` | Cuándo | `earned` | `maturity` | `candidateMovementIds` |
| --- | --- | --- | --- | --- |
| `cancelled` | `closedAt` es **anterior** a `maturityDate` (cancelado antes de vencer). No se busca nada. | `null` | `null` | `[]` |
| `active` | `maturityDate` es posterior a hoy. | `null` | `null` | `[]` |
| `maturity_not_found` | Ya venció (`maturityDate` ≤ hoy) y no hay ningún candidato (p. ej. el extracto aún no está importado). | `null` | `null` | `[]` |
| `ambiguous` | Ya venció y hay **más de un** candidato. Nunca se elige uno. | `null` | `null` | ids de los candidatos, ascendentes |
| `below_principal` | Ya venció, hay un solo candidato y su importe es **menor** que el `principal`. | `null` | el movimiento | `[]` |
| `matured` | Ya venció, hay un solo candidato y su importe es **mayor o igual** que el `principal`. | importe − `principal` | el movimiento | `[]` |

Un `closedAt` igual a `maturityDate` (lo normal en un depósito) **no** es
`cancelled`. Un depósito vivo nunca lleva cifra, aunque `expectedGain` diga lo
que se espera: `expectedGain` se enseña y no se suma. Un producto con
`maturityDate` o `principal` a `NULL` (el parser lo impide) nunca lleva cifra.

`total` es la suma de `earned` de las entradas `matured` y de ninguna otra; sin
ninguna, `"0.00"`. Un vencimiento del extracto de un depósito sin archivo de
producto (los antiguos) **no aparece** ni suma, y no es un error.

Orden de `deposits`: por `maturityDate` descendente y, a igualdad, por `id`
descendente.

**Respuesta 200** (cifras inventadas)

```json
{
  "asOf": "2026-06-15",
  "deposits": [
    {
      "id": 7, "bank": "myinvestor", "name": "Deposito 3m", "openedAt": "2026-06-01",
      "closedAt": "2026-09-01", "principal": "5000.00", "expectedGain": "31.20",
      "maturityDate": "2026-09-01", "status": "active", "earned": null,
      "maturity": null, "candidateMovementIds": []
    },
    {
      "id": 5, "bank": "myinvestor", "name": "Deposito 1m", "openedAt": "2026-05-02",
      "closedAt": "2026-06-02", "principal": "4000.00", "expectedGain": "7.10",
      "maturityDate": "2026-06-02", "status": "matured", "earned": "7.25",
      "maturity": { "movementId": 812, "date": "2026-06-02", "amount": "4007.25" },
      "candidateMovementIds": []
    },
    {
      "id": 3, "bank": "myinvestor", "name": "Deposito 6m", "openedAt": "2025-11-04",
      "closedAt": "2026-03-10", "principal": "2000.00", "expectedGain": "22.00",
      "maturityDate": "2026-05-04", "status": "cancelled", "earned": null,
      "maturity": null, "candidateMovementIds": []
    }
  ],
  "total": "7.25"
}
```

Cada entrada lleva `id`, `bank`, `name`, `openedAt`, `closedAt`, `principal`,
`expectedGain` y `maturityDate` tal como están guardados en el producto
(importes con dos decimales, fechas `YYYY-MM-DD`, `null` donde no hay dato), más
`status`, `earned`, `maturity` (`{ movementId, date, amount }` del movimiento del
vencimiento) y `candidateMovementIds`.

**Errores:** ninguno propio. Sin depósitos, `200` con `deposits: []` y
`total: "0.00"`.

> Solo existe el `GET`: este endpoint **no escribe nada**, y la feature 57 no lo
> cambia. Lo que generan los depósitos **no entra** en la ganancia del mes de
> `GET /api/investments/overview`. **Desde la feature 57 sí entra en las sumas de
> ingresos**: cada vencimiento suma su interés en los `totals` de
> `GET /api/movements` y en los `period.totals` de `GET /api/overview`, con su
> propia regla (ver
> [Movimientos de depósito en las sumas](#movimientos-de-depósito-en-las-sumas)),
> que además saca el capital de las aperturas cuando no hay archivo de producto.
> Por eso un vencimiento antiguo sin archivo de producto no aparece aquí pero sí
> suma su interés allí.

### `GET /api/investments/gains`

Lo que gana o pierde cada inversión **desde que se abrió** (feature
"investments-gains", 2026-11-04): por cada fondo, ETF, cartera gestionada y
depósito, cuánto se metió, cuánto vale, cuánto se gana o se pierde en € y en %, y
de qué fecha es el dato. Los productos **vivos** y los **cerrados** en dos listas,
y un total solo de los vivos. **Solo lectura**: se calcula en cada petición y no
guarda nada. [`GET /api/investments/overview`](#get-apiinvestmentsoverview),
[`GET /api/investments/deposits`](#get-apiinvestmentsdeposits) y
[`GET /api/net-worth`](#get-apinet-worth) siguen exactamente igual.

**No tiene parámetros**: responde siempre a fecha de hoy (el día de hoy en
Madrid, como `GET /api/investments/deposits`). Un parámetro de querystring
desconocido **se ignora**.

**Qué productos salen.** Los de `type` `fund`, `etf`, `managed_portfolio` y
`deposit`. **Ninguna cuenta**: un producto `savings_account` no sale en `live`,
ni en `closed`, ni suma en `total`, tenga las fotos que tenga.

**Vivo o cerrado.** La **fecha de cierre** de un producto es:

- en un fondo, ETF o cartera, su `closedAt`;
- en un depósito, la más temprana de `closedAt` y `maturityDate` (de las que no
  son `null`): un depósito cuenta como cerrado **el día que vence**, aunque no se
  haya escrito su cierre.

Un producto con fecha de cierre **anterior o igual a hoy** va a `closed`, con esa
fecha en `closedOn`; el resto va a `live`.

**Las cifras de cada producto** (`invested`, `currentValue`, `gain`,
`gainPercent`, y `valuedAt`, la fecha del dato):

| Producto | De dónde salen |
| --- | --- |
| Fondo, ETF o cartera **vivo** | Su foto (`Valuation`) más reciente con fecha ≤ hoy, **sea del mes que sea**, tal como está guardada: `invested`, `currentValue` = `marketValue`, `gain` y `gainPercent`, sin recalcular nada (ADR-012). El efectivo sin invertir va aparte, en `uninvestedCash`, y no se suma a nada. `valuedAt` = fecha de la foto. |
| Fondo, ETF o cartera **cerrado** | Igual, con su foto más reciente con fecha ≤ su `closedAt`. Una foto posterior al cierre no se usa. |
| Depósito **vivo** | Su ganancia esperada **repartida por días** (fórmula abajo). `invested` = `principal`, `currentValue` = `principal + gain`, `gainPercent` = `gain / principal × 100`, `valuedAt` = hoy. |
| Depósito **vencido** (cerrado, `closedAt` vacío o no anterior a `maturityDate`) | La regla de [`GET /api/investments/deposits`](#get-apiinvestmentsdeposits): con `status` `matured`, `invested` = `principal`, `currentValue` = importe del movimiento del vencimiento, `gain` = `earned` (importe − `principal`), `gainPercent` = `earned / principal × 100`, `valuedAt` = fecha de ese movimiento. |
| Depósito **cancelado antes de vencer** (`closedAt` anterior a `maturityDate`) | `invested` = `currentValue` = `principal`, `gain` = `"0.00"`, `gainPercent` = `"0.00"`, `valuedAt` = su `closedAt`. La consulta no mira el extracto: si el banco pagara algo al cancelar, aquí seguiría saliendo 0. |

**Reparto por días de un depósito vivo:**

```
gain = expectedGain × d / D
```

- `D` = días naturales de `openedAt` a `maturityDate`;
- `d` = días naturales de `openedAt` a hoy (0 si hoy es anterior a `openedAt`);
- redondeado a 2 decimales, el medio céntimo hacia arriba. El día que se abre gana
  `"0.00"`; el día que vence ya está en `closed`.

El `gainPercent` de un depósito (vivo o vencido) es lo ganado sobre el capital, no
la TAE: uno de 3 meses al 2,5 % sale con algo más de 0,6 % al vencer. Los
`gainPercent` calculados (depósitos y total) llevan siempre dos decimales; el de
una foto sale tal como está guardado, sin rellenar ceros (como en
`GET /api/investments/overview`).

> **No coincide con `GET /api/net-worth` a propósito.** Allí un depósito vivo vale
> solo su capital, y uno vencido sin `closedAt` sigue sumando con el aviso
> `matured_not_closed`; aquí ese depósito ya está en `closed`. Allí importa dónde
> está el dinero; aquí, si el producto terminó.

**Cifra que no se puede sacar.** Sale `null` (nunca `0`) y `reason` dice por qué,
de esta lista cerrada:

| `reason` | Cuándo | Qué sale `null` |
| --- | --- | --- |
| `no_photo` | Fondo, ETF o cartera sin foto en la fecha que le toca. | `invested`, `currentValue`, `gain`, `gainPercent`, `uninvestedCash` y `valuedAt`. |
| `gain_not_reported` | La foto no trae `gain`. | `gain` (y `gainPercent` si tampoco lo trae). |
| `gain_percent_not_reported` | La foto trae `gain` pero no `gainPercent`. | `gainPercent`. |
| `maturity_not_found` | Depósito vencido sin el movimiento del vencimiento (p. ej. el extracto de ese día aún no está importado). | `currentValue`, `gain`, `gainPercent` y `valuedAt`. |
| `ambiguous` | Depósito vencido con más de un movimiento candidato. | Ídem. |
| `below_principal` | Depósito vencido cuyo único candidato es menor que el `principal`. | Ídem. |
| `missing_conditions` | Depósito con `principal` o `maturityDate` vacíos; o, si está vivo, con `openedAt` o `expectedGain` vacíos, o con `openedAt` igual o posterior a `maturityDate`. | Ídem. |

Un producto con sus cuatro cifras lleva `reason: null`. En un depósito,
`invested` es su `principal` aunque falte el resto.

**El total** (`total`) suma **solo los productos de `live`**; uno de `closed` no
suma nunca:

- `total.gain` = suma de los `gain` no nulos de `live` (`"0.00"` si no hay
  ninguno). Con la ganancia ya redondeada de cada depósito, así cuadra con la
  suma de las filas.
- `total.invested` = suma de los `invested` de los productos de `live` **cuyo
  `gain` entró en `total.gain`**, depósitos incluidos (su `principal`).
- **Fórmula del %:**

  ```
  total.gainPercent = total.gain / total.invested × 100
  ```

  redondeado a 2 decimales (el medio céntimo hacia arriba), o `null` si
  `total.invested` es `0` (no hay ningún vivo que entre).
- `total.excluded` lista, en el orden de `live`, cada producto de `live` con
  `gain` `null`, como `{ productId, name, reason }`.

**Orden:** `live` del más antiguo al más nuevo (`openedAt` ascendente, sin
`openedAt` al final) y después `id`; `closed` del cerrado más reciente al más
antiguo (`closedOn` descendente) y después `id` descendente.

**Respuesta 200** (cifras inventadas)

```json
{
  "asOf": "2026-11-03",
  "total": {
    "gain": "686.35",
    "invested": "22300.00",
    "gainPercent": "3.08",
    "excluded": [{ "productId": 2, "name": "ETF Mundo", "reason": "no_photo" }]
  },
  "live": [
    {
      "id": 1, "bank": "myinvestor", "name": "Fondo Global", "type": "fund",
      "openedAt": "2025-11-03", "closedAt": null,
      "invested": "12300.00", "currentValue": "12800.50", "gain": "500.50",
      "gainPercent": "4.07", "uninvestedCash": "10.25", "valuedAt": "2026-09-30",
      "reason": null
    },
    {
      "id": 4, "bank": "myinvestor", "name": "Deposito 12m", "type": "deposit",
      "openedAt": "2026-03-02", "closedAt": "2027-03-01",
      "conditions": { "principal": "10000.00", "interestRate": "2.75",
                      "expectedGain": "275.00", "maturityDate": "2027-03-01" },
      "invested": "10000.00", "currentValue": "10185.85", "gain": "185.85",
      "gainPercent": "1.86", "valuedAt": "2026-11-03", "reason": null
    },
    {
      "id": 2, "bank": "myinvestor", "name": "ETF Mundo", "type": "etf",
      "openedAt": null, "closedAt": null,
      "invested": null, "currentValue": null, "gain": null, "gainPercent": null,
      "uninvestedCash": null, "valuedAt": null, "reason": "no_photo"
    }
  ],
  "closed": [
    {
      "id": 7, "bank": "myinvestor", "name": "Deposito 3m", "type": "deposit",
      "openedAt": "2026-06-01", "closedAt": "2026-09-01", "closedOn": "2026-09-01",
      "conditions": { "principal": "5000.00", "interestRate": "2.5",
                      "expectedGain": "31.25", "maturityDate": "2026-09-01" },
      "invested": "5000.00", "currentValue": "5031.20", "gain": "31.20",
      "gainPercent": "0.62", "valuedAt": "2026-09-01", "reason": null
    },
    {
      "id": 3, "bank": "myinvestor", "name": "Deposito 6m", "type": "deposit",
      "openedAt": "2026-01-12", "closedAt": "2026-04-20", "closedOn": "2026-04-20",
      "conditions": { "principal": "2000.00", "interestRate": "2.2",
                      "expectedGain": "22.00", "maturityDate": "2026-07-12" },
      "invested": "2000.00", "currentValue": "2000.00", "gain": "0.00",
      "gainPercent": "0.00", "valuedAt": "2026-04-20", "reason": null
    }
  ]
}
```

En el ejemplo, el depósito vivo lleva 246 de sus 364 días: 275,00 × 246 / 364 =
185,85 (redondeado), y vale 10.000,00 + 185,85. El total es 500,50 + 185,85 =
686,35 sobre 12.300,00 + 10.000,00 = 22.300,00 → 3,08 %. El ETF sin foto no suma y
sale en `excluded`; los dos cerrados (uno vencido y uno cancelado) no suman.

Cada entrada lleva `id`, `bank`, `name`, `type`, `openedAt` y `closedAt` (tal
como están guardados), `invested`, `currentValue`, `gain`, `gainPercent`,
`valuedAt` y `reason`; las de `closed`, además, `closedOn`. Un fondo, ETF o
cartera lleva también `uninvestedCash` (tal cual; `null` si no está). Un depósito
lleva `conditions` (`principal`, `interestRate`, `expectedGain`, `maturityDate`),
el mismo objeto y formato que en `GET /api/investments/overview`. Importes con dos
decimales y fechas `YYYY-MM-DD`.

**Errores:** ninguno propio. Sin productos, `200` con `live: []`, `closed: []`,
`total.gain` y `total.invested` `"0.00"`, `total.gainPercent: null` y
`total.excluded: []`.

> Solo existe el `GET`: este endpoint **no escribe nada**. No hay series ni
> evolución en el tiempo; lo de un mes concreto sigue en
> `GET /api/investments/overview`.

### `GET /api/net-worth`

El patrimonio neto total (feature "net-worth", 2026-09-06): cuánto vale todo el
dinero junto **hoy** — el saldo real de las cuentas más lo que valen las
inversiones según sus últimas fotos — con el desglose de cada parte y avisos
cuando una pieza está incompleta, vieja o puede estar contada dos veces. Es la
vista de arriba del todo: [`GET /api/overview`](#get-apioverview) (el mes) y
[`GET /api/investments/overview`](#get-apiinvestmentsoverview) (las inversiones
del mes) siguen exactamente igual.

**No tiene parámetros**: responde siempre a fecha de hoy (UTC). Un parámetro de
querystring desconocido **se descarta antes del handler** — nunca es un 400.

| Campo | Tipo | Qué es |
| --- | --- | --- |
| `asOf` | string `YYYY-MM-DD` | El día para el que se calcula todo: hoy. |
| `lastDataDate` | string `YYYY-MM-DD` o `null` | (2026-10-16) Hasta qué día llegan los datos: la fecha **más reciente** entre `Movement.bookingDate`, `Valuation.date` y `SavingsSnapshot.date` de **toda** la base, sin filtrar por cuenta, producto ni por `asOf`. `null` si ninguna de las tres tablas tiene filas. `asOf` no cambia por esto: sigue siendo hoy. |
| `total` | string decimal | `accounts.total + investments.total`. |
| `accounts` | objeto | `total` y la lista `accounts`, con el mismo `balance` que `GET /api/accounts`. |
| `investments` | objeto | `total`, `products` e `issues`, descritos abajo. |

Reglas que gobiernan toda la respuesta:

- **El lado de las cuentas es la misma fórmula de saldo de la feature 31** que
  usan `GET /api/accounts` y `GET /api/overview`: cada cuenta muestra el mismo
  `balance` que esas vistas en el mismo instante, y `accounts.total` es su suma.
  No hay una segunda suma del mismo dinero.
- **Cada producto de inversión vivo se valora por su regla**:
  - `fund` / `etf` / `managed_portfolio`: `marketValue + uninvestedCash` de su
    `Valuation` más reciente con `date` ≤ hoy. Si `uninvestedCash` es `NULL`,
    vale solo `marketValue` — no se inventa un cero (regla de la feature 9).
  - `deposit`: su `principal` mientras viva. `expectedGain` se muestra pero
    **no se suma**: la ganancia solo se realiza al vencimiento.
  - `savings_account`: el `balance` de su `SavingsSnapshot` más reciente con
    `date` ≤ hoy.
- **Un producto cerrado (`closedAt` escrito) no aparece ni suma**: su dinero ya
  volvió a una cuenta corriente y sumarlo lo contaría dos veces.
- **Lo no computable sale como hueco, jamás como cero**: un producto vivo sin
  ninguna foto sale con `value: null`, fuera de `investments.total` y listado
  en `investments.issues` con su motivo.
- **Ningún importe escrito por el humano se recalcula ni se redondea**
  (ADR-012): `marketValue`, `uninvestedCash`, `principal` y `balance` salen tal
  como están guardados; la única aritmética es sumarlos, en decimal exacto.
- **Solo lectura**: la consulta no ejecuta ninguna escritura.

**Respuesta 200** (cifras inventadas)

```json
{
  "asOf": "2026-09-06",
  "lastDataDate": "2026-08-29",
  "total": "33519.15",
  "accounts": {
    "total": "5500.00",
    "accounts": [
      {
        "id": 1, "iban": "ES9121000418450200051332", "bank": "bankinter",
        "alias": "bankinter ···1332", "type": "checking", "balance": "5500.00"
      }
    ]
  },
  "investments": {
    "total": "28019.15",
    "products": [
      {
        "id": 1, "bank": "myinvestor", "name": "Fondo Global", "type": "fund",
        "value": "12810.75", "marketValue": "12800.50", "uninvestedCash": "10.25",
        "valuedAt": "2026-08-29", "stale": false
      },
      {
        "id": 2, "bank": "myinvestor", "name": "ETF Mundo", "type": "etf",
        "value": null, "marketValue": null, "uninvestedCash": null,
        "valuedAt": null, "stale": false
      },
      {
        "id": 4, "bank": "myinvestor", "name": "Deposito 12m", "type": "deposit",
        "value": "10000.00", "principal": "10000.00", "expectedGain": "275.00",
        "maturityDate": "2026-08-15", "matured": true
      },
      {
        "id": 5, "bank": "trade-republic", "name": "Cuenta remunerada",
        "type": "savings_account", "value": "5208.40",
        "valuedAt": "2026-06-30", "stale": true
      }
    ],
    "issues": [
      { "productId": 2, "name": "ETF Mundo", "reason": "no_valuation", "valuedAt": null },
      { "productId": 4, "name": "Deposito 12m", "reason": "matured_not_closed", "valuedAt": "2026-08-15" },
      { "productId": 5, "name": "Cuenta remunerada", "reason": "stale_valuation", "valuedAt": "2026-06-30" }
    ]
  }
}
```

En el ejemplo, `investments.total` = 12810.75 + 10000.00 + 5208.40 = 28019.15 (el
`value` a `null` del ETF no suma), y `total` = 5500.00 + 28019.15 = 33519.15.
`lastDataDate` es el 2026-08-29 porque es la fecha más reciente escrita en la
base: la `Valuation` del fondo; el movimiento más reciente y la foto de la cuenta
remunerada (2026-06-30) son anteriores.

**La forma de cada producto depende de su `type`** — así un `null` nunca es
ambiguo:

- `fund` / `etf` / `managed_portfolio`: llevan `value` (la suma de los dos
  campos de al lado, o solo `marketValue` si `uninvestedCash` es `null`),
  `marketValue` y `uninvestedCash` tal como están guardados, `valuedAt` (la
  `date` de la `Valuation` usada) y `stale`.
- `deposit`: lleva `value` (= `principal`), `principal`, `expectedGain`
  (informativo, **no sumado**), `maturityDate` y `matured` (`true` si
  `maturityDate` < hoy y el depósito sigue sin `closedAt`).
- `savings_account`: lleva `value` (= `balance` del último snapshot),
  `valuedAt` y `stale`.

`investments.issues` — una entrada `{ productId, name, reason, valuedAt }` por
cada aviso. Motivos (enum cerrado):

| `reason`             | Qué significa                                                                 | `valuedAt` |
| -------------------- | ----------------------------------------------------------------------------- | ---------- |
| `no_valuation`       | Producto vivo sin ninguna foto con `date` ≤ hoy: `value: null`, fuera de la suma. | `null` |
| `stale_valuation`    | La foto usada es **anterior al primer día del mes pasado** (UTC). El valor **sigue sumando**; el aviso señala con qué fecha. | La `date` de la foto usada. |
| `matured_not_closed` | Depósito con `maturityDate` < hoy y sin `closedAt`: sigue sumando su `principal`, pero el dinero puede estar ya también en una cuenta — hasta que se escriba el cierre, el total puede contarlo dos veces. | El `maturityDate`. |

El umbral de `stale_valuation` es exactamente ese: con hoy en septiembre, una
foto del 31-07 o anterior avisa; una del 01-08 en adelante no. Las fotos son
mensuales de fin de mes: a mitad de mes la del mes pasado es fresca, la de hace
dos meses no.

Los importes monetarios van como string decimal de dos decimales, como en todo
el contrato. Una base sin cuentas ni productos no es un error: 200 con las
listas vacías y los tres totales a `"0.00"`.

**Errores**

Ninguno propio: sin parámetros no hay 400 posible y no hay recurso
direccionable que dé 404. Solo los genéricos (500) del handler central.

> Solo existe el `GET`: este endpoint **no escribe nada** (no hay `POST`, ni
> `PATCH`, ni `DELETE` bajo `/api/net-worth`).

### `GET /api/last-imports`

Las últimas importaciones (feature 69, 2026-11-08): por cada cuenta y cada producto
de inversión vivo, **hasta qué fecha hay datos**, **qué día se importó por última
vez**, si se espera un archivo **cada mes** y los **tramos sin datos**. Es de solo
lectura: consultarla no escribe nada en la base.

**No tiene parámetros**: responde a fecha de hoy en el calendario de Madrid. Un
parámetro de querystring desconocido **se descarta antes del handler** — nunca es
un 400.

| Campo | Tipo | Qué es |
| --- | --- | --- |
| `asOf` | string `YYYY-MM-DD` | Hoy, en Madrid. |
| `accounts` | lista | Una entrada por **cada** cuenta (`Account`), ordenadas por `bank` e `id`. |
| `products` | lista | Una entrada por cada producto de inversión **vivo**, ordenados por `bank` y `name`. |

Cada entrada de `accounts`:

| Campo | Tipo | Qué es |
| --- | --- | --- |
| `accountId` | int | El `id` de la cuenta. |
| `bank` | string | El banco de la cuenta. |
| `alias` | string | El alias de la cuenta. |
| `dataUntil` | string `YYYY-MM-DD` o `null` | El `bookingDate` de su movimiento más reciente. `null` si no tiene movimientos. |
| `importedAt` | string `YYYY-MM-DD` o `null` | Qué día se importó por última vez un extracto suyo (ver abajo). `null` si nunca. |
| `expectedMonthly` | boolean | Siempre `true`: una cuenta no tiene fecha de cierre ni de vencimiento. |
| `gaps` | lista de `{ from, to }` | Los tramos sin movimientos entre dos importaciones (ver abajo), en orden cronológico. |

Cada entrada de `products`:

| Campo | Tipo | Qué es |
| --- | --- | --- |
| `productId` | int | El `id` del producto. |
| `bank` | string | El banco del producto. |
| `name` | string | El nombre del producto. |
| `type` | string | `fund`, `etf`, `managed_portfolio`, `deposit` o `savings_account`. |
| `maturityDate` | string `YYYY-MM-DD` o `null` | Su fecha de vencimiento; solo la tiene un depósito. |
| `dataUntil` | string `YYYY-MM-DD` o `null` | La fecha de su foto más reciente (`Valuation` o `SavingsSnapshot`). `null` si no tiene ninguna: hoy, los depósitos, que no tienen serie. |
| `importedAt` | string `YYYY-MM-DD` o `null` | Qué día se importó por última vez un archivo suyo (ver abajo). `null` si nunca. |
| `expectedMonthly` | boolean | `false` si tiene `maturityDate` (futura: si no, ya no saldría); `true` si no la tiene. |
| `gaps` | lista de `{ from, to }` | Los meses enteros sin foto (ver abajo), en orden cronológico. `[]` si `expectedMonthly` es `false`. |

Reglas que gobiernan toda la respuesta:

- **Producto vivo.** La fecha de cierre de un producto es la más temprana de las
  que tenga escritas entre `closedAt` y `maturityDate`, sea del tipo que sea. Un
  producto sale en `products` si no tiene fecha de cierre o si es **posterior a
  hoy**: el mismo día del cierre o del vencimiento ya no sale (misma regla que
  `GET /api/investments/gains`). Un depósito vencido sin `closedAt` tampoco sale.
- **`expectedMonthly`.** Lo que no tiene fecha de vencimiento se espera cada mes
  (todas las cuentas, y los fondos, ETF, carteras y cuentas remuneradas). Lo que
  tiene una fecha de vencimiento futura no: sale con `expectedMonthly: false` y
  `gaps: []`.
- **`gaps` de una cuenta.** Se recorren sus movimientos en orden `bookingDate`,
  posición dentro del día e `id`. Entre dos movimientos seguidos que llegaron en
  **importaciones distintas** y cuyos `bookingDate` distan **más de 31 días**, sale
  un tramo con `from` = el día siguiente al primero y `to` = el día anterior al
  segundo. 31 días justos no es un tramo. Dos movimientos son de la misma
  importación si se guardaron en el mismo instante (todas las filas que guarda un
  archivo se guardan juntas): **dentro de un mismo extracto nunca hay tramo**, por
  mucho que pase entre dos movimientos, porque el banco ya cubrió ese periodo.
- **`gaps` de un producto.** Entre el mes de su primera foto y el mes de su última
  foto (los dos excluidos), cada racha de meses naturales sin ninguna foto es un
  tramo: `from` = el día 1 del primer mes que falta y `to` = el último día del
  último mes que falta. Se busca en toda su historia, no solo en los últimos meses.
- **`importedAt` es una fecha de Madrid.** La importación guarda el instante
  (`lastImportedAt` en la cuenta y en el producto) y aquí se publica el **día en
  Madrid** de ese instante: una importación a las 00:30 de Madrid cuenta para ese
  día, aunque en UTC fuera el anterior. Un extracto cuenta como importado también
  si todos sus movimientos ya estaban; un archivo que falla no cambia la fecha.
- **Lo importado antes de la feature 69.** Al aplicar su migración, la fecha se
  rellenó con el día en que entraron las filas más recientes: en una cuenta, el de
  sus movimientos más recientes (sigue `null` si no tiene ninguno); en un producto,
  el más reciente entre el día en que se creó y el día en que entraron sus fotos. Si
  una foto se volvió a subir después, sale el día de la primera vez. Desde la
  primera importación posterior, sale el día de esa importación.

Ejemplo (inventado):

```json
{
  "asOf": "2026-11-08",
  "accounts": [
    {
      "accountId": 1,
      "bank": "bankinter",
      "alias": "Bankinter",
      "dataUntil": "2026-10-15",
      "importedAt": "2026-11-02",
      "expectedMonthly": true,
      "gaps": []
    }
  ],
  "products": [
    {
      "productId": 7,
      "bank": "myinvestor",
      "name": "Fondo X",
      "type": "fund",
      "maturityDate": null,
      "dataUntil": "2026-10-14",
      "importedAt": "2026-10-15",
      "expectedMonthly": true,
      "gaps": [{ "from": "2026-09-01", "to": "2026-09-30" }]
    },
    {
      "productId": 9,
      "bank": "myinvestor",
      "name": "Depósito Y",
      "type": "deposit",
      "maturityDate": "2027-05-20",
      "dataUntil": null,
      "importedAt": "2026-05-21",
      "expectedMonthly": false,
      "gaps": []
    }
  ]
}
```

Una base sin cuentas ni productos no es un error: 200 con las dos listas vacías.

**Errores**

Ninguno propio: sin parámetros no hay 400 posible y no hay recurso direccionable
que dé 404. Solo los genéricos (500) del handler central.

> Solo existe el `GET`: este endpoint **no escribe nada** (no hay `POST`, ni
> `PATCH`, ni `DELETE` bajo `/api/last-imports`).

---

### `GET /api/needs-attention`

Lo que necesita que lo mires (feature 72, 2026-12-02): reúne en una sola
respuesta los **siete tipos de cosas dudosas que la app ya detecta** y que siguen
sin resolver. **No detecta nada nuevo**: cada lista sale del mismo cálculo que la
ruta que ya enseña ese tipo, así que esta respuesta y esas rutas nunca dicen cosas
distintas. **No resuelve nada sola**: cada elemento se resuelve con la ruta que ya
existe para él, y los de las tres listas que no tienen otra forma de resolverse se
pueden dar por mirados con una marca (feature 73, ver abajo). Es de solo lectura:
**no escribe nada en la base** y
**no cambia ninguna suma** (ni los `totals` de `GET /api/movements`, ni los
`period.totals` de `GET /api/overview`, ni lo que cuenta como gasto
`GET /api/expenses-by-category`).

**Se calcula en cada petición.** Lo único que se guarda son las marcas de «lo he
mirado» que pones tú con
[`POST /api/needs-attention/checks`](#post-apineeds-attentionchecks) (feature 73):
la consulta las lee y aparta lo marcado en el bloque `checked`. Lo que no resuelves
ni marcas sigue saliendo en cada petición, pasen los días que pasen y aunque entre
medias haya otras importaciones; lo que resuelves o marcas deja de salir en la
siguiente.

**No tiene parámetros**: responde a fecha de hoy en el calendario de Madrid (la
fecha que usa `gaps`). Un parámetro de querystring desconocido **se descarta antes
del handler** — nunca es un 400 —, igual que en `GET /api/last-imports`.

| Campo | Tipo | Qué es |
| --- | --- | --- |
| `ownershipDoubtful` | lista de movimientos | Los movimientos que `GET /api/movements` devolvería ahora con `ownership.status: "doubtful"` (dudosos de cuenta propia, feature 62). |
| `uncertainPurchases` | lista de movimientos | Los que devolvería con `investmentPurchase.certain: false` (compras de inversión de MyInvestor sin certeza, feature 71). |
| `doubtfulDeposits` | lista de movimientos | Los que devolvería con `deposit.ambiguous: true` (movimientos de depósito dudosos, feature 57). |
| `balanceMismatches` | lista de descuadres | Los descuadres de saldo con `status: "pending"`, con la forma de `balanceMismatches[]` de `GET /api/import/warnings`. |
| `unparsedRows` | lista de filas | Las filas que el parser no pudo leer con `status: "pending"`, con la forma de `unparsedRows[]` de `GET /api/import/warnings`. **Ninguna** con `status: "reviewed"`. |
| `ambiguousTransfers` | lista de grupos | Los grupos que devolvería ahora `GET /api/transfers/ambiguous` en `ambiguous`, con la misma forma (`amount` y `movements`). |
| `gaps` | lista de tramos | Cada tramo `{ from, to }` que devolvería ahora `GET /api/last-imports`, de cuentas y de productos, diciendo de quién es (tabla de abajo). |
| `total` | int | Cuántos elementos hay sumando las siete listas. Un grupo de `ambiguousTransfers` cuenta **1**, un tramo de `gaps` cuenta **1**. Lo marcado **no** cuenta. |
| `checked` | objeto | Lo que está detectado y tiene marca de «lo he mirado» (feature 73), aparte de las siete listas. Tabla de abajo. |

**Las tres listas de movimientos.** Cada elemento tiene **exactamente la misma
forma** que un elemento de `movements[]` de
[`GET /api/movements`](#get-apimovements), con su `account` y su `category`
embebidos y con `deposit`, `ownership` e `investmentPurchase`. Un movimiento que
es dudoso por dos motivos (por ejemplo, dudoso de cuenta propia y compra sin
certeza) **sale en las dos listas y cuenta 2** en `total`: son dos cosas
distintas que mirar.

Cada elemento de `gaps`:

| Campo | Tipo | Qué es |
| --- | --- | --- |
| `accountId` | int o `null` | El `id` de la cuenta del tramo; `null` si el tramo es de un producto. |
| `productId` | int o `null` | El `id` del producto del tramo; `null` si es de una cuenta. Siempre uno de los dos es `null` y el otro no. |
| `bank` | string | El banco de la cuenta o del producto. |
| `name` | string | El `alias` de la cuenta, o el `name` del producto. |
| `from` | string `YYYY-MM-DD` | Primer día sin datos, tal cual `GET /api/last-imports`. |
| `to` | string `YYYY-MM-DD` | Último día sin datos, tal cual `GET /api/last-imports`. |

**El bloque `checked`** (feature 73). Las tres listas que se pueden marcar, con
lo que está detectado **y** tiene marca. Un elemento marcado sale **aquí y no en
su lista** de pendientes, ni cuenta en `total`.

| Campo | Tipo | Qué es |
| --- | --- | --- |
| `uncertainPurchases` | lista de movimientos | Las compras sin certeza marcadas. |
| `doubtfulDeposits` | lista de movimientos | Los movimientos de depósito dudosos marcados. |
| `gaps` | lista de tramos | Los tramos sin datos marcados. |
| `total` | int | Cuántos elementos hay sumando las tres listas de `checked`. |

Cada elemento tiene **la misma forma que en su lista de pendientes** (un
movimiento como en `movements[]` de `GET /api/movements`, un tramo como en
`gaps`) **más** `check`:

| Campo de `check` | Tipo | Qué es |
| --- | --- | --- |
| `id` | int | El `id` de la marca: el que se usa en [`DELETE /api/needs-attention/checks/:id`](#delete-apineeds-attentionchecksid) para quitarla. |
| `note` | string o `null` | La nota que pusiste al marcarlo. |
| `checkedAt` | string ISO | Cuándo se puso la marca. |

Cada lista de `checked` va **en el mismo orden** que su lista de pendientes (tabla
de abajo): un elemento no cambia de sitio al marcarlo. Una marca cuyo elemento **ya
no se detecta** (la compra se enlazó como traspaso, llegó la foto del mes que
faltaba…) **no sale en ningún sitio** ni cuenta en ningún total; la borra la
siguiente [`POST /api/import`](#post-apiimport).

Una marca de un tramo vale **solo para ese tramo exacto**: la misma cuenta o el
mismo producto y los mismos `from` y `to`. Si el tramo cambia de extremos (llega la
foto de un mes de en medio y se parte, o se acorta), lo que queda **vuelve a salir
como pendiente**.

**Orden de cada lista** (estable):

| Lista | Orden |
| --- | --- |
| `ownershipDoubtful`, `uncertainPurchases`, `doubtfulDeposits` | El de `GET /api/movements`: `bookingDate DESC, daySequence DESC` (nulos detrás), `id DESC`. |
| `balanceMismatches`, `unparsedRows` | El de `GET /api/import/warnings`: de lo más reciente a lo más antiguo por `detectedAt`, y a igualdad, `id` descendente. |
| `ambiguousTransfers` | El de `GET /api/transfers/ambiguous`. |
| `gaps` | Primero los de las cuentas y después los de los productos, en el orden en que `GET /api/last-imports` lista las cuentas y los productos; dentro de cada cuenta o producto, en orden cronológico. |

**Cómo se resuelve hoy cada tipo** (esta ruta no añade ninguna forma nueva de
resolver; las tres listas sin otra forma de resolverse se pueden dar por miradas
con una marca, feature 73):

| Lista | Cómo deja de salir |
| --- | --- |
| `ownershipDoubtful` | Con [`PATCH /api/movements/:id`](#patch-apimovementsid) y `ownershipDecision` `"mine"` o `"not_mine"`. |
| `balanceMismatches` | Con [`PATCH /api/import/warnings/balance-mismatches/:id`](#patch-apiimportwarningsbalance-mismatchesid) y `status: "reviewed"`. |
| `unparsedRows` | Con [`PATCH /api/import/warnings/unparsed-rows/:id`](#patch-apiimportwarningsunparsed-rowsid) y `status: "reviewed"`. |
| `ambiguousTransfers` | Enlazando las dos piernas con [`POST /api/transfers`](#post-apitransfers): en la siguiente petición el grupo habrá cambiado o desaparecido. |
| `uncertainPurchases` | Dándola por mirada con [`POST /api/needs-attention/checks`](#post-apineeds-attentionchecks) y `list: "uncertainPurchases"`: pasa a `checked`. Sin marca, sale mientras la regla de [Compras de inversión de MyInvestor en las sumas](#compras-de-inversión-de-myinvestor-en-las-sumas) la siga leyendo como compra sin certeza (feature 71). La marca **no** cambia cómo se cuenta: sigue fuera de las sumas. |
| `doubtfulDeposits` | Dándolo por mirado con [`POST /api/needs-attention/checks`](#post-apineeds-attentionchecks) y `list: "doubtfulDeposits"`: pasa a `checked`. Sin marca, sale mientras [la regla de los depósitos](#movimientos-de-depósito-en-las-sumas) no le encuentre capital cierto o apertura (por ejemplo, hasta que llegue el archivo de producto del depósito con su `maturityDate` y su `principal`). |
| `gaps` | Dándolo por mirado con [`POST /api/needs-attention/checks`](#post-apineeds-attentionchecks) y `list: "gaps"`: pasa a `checked`. Sin marca, sale mientras `GET /api/last-imports` lo siga dando como tramo sin datos. |

Ejemplo (inventado): un dudoso de cuenta propia, una compra sin certeza, un
descuadre y un mes sin foto de un producto pendientes, y otro mes sin foto del
mismo producto dado por mirado.

```json
{
  "ownershipDoubtful": [
    {
      "id": 214,
      "type": "expense",
      "bookingDate": "2026-11-18",
      "valueDate": "2026-11-18",
      "amount": "263.40",
      "description": "TRANSF A TRADE REPUBLIC INVENTADA",
      "balanceAfter": "3187.55",
      "currency": "EUR",
      "note": null,
      "accountId": 1,
      "account": {
        "id": 1,
        "iban": "ES0000000000000000000236",
        "bank": "bankinter",
        "alias": "bankinter ···0236",
        "type": "checking"
      },
      "categoryId": 9,
      "categorySource": "closing",
      "category": { "id": 9, "name": "Otros gastos", "kind": "expense", "parentId": null },
      "paymentMethod": null,
      "origin": "imported",
      "status": "confirmed",
      "transferId": null,
      "excludedFromTotals": false,
      "ownershipDecision": null,
      "daySequence": 1,
      "createdAt": "2026-11-20T08:12:00.000Z",
      "updatedAt": "2026-11-20T08:12:00.000Z",
      "deposit": null,
      "ownership": {
        "status": "doubtful",
        "ownAccountId": 4,
        "ownAccountName": "Cartera indexada inventada",
        "matchedText": "Trade Republic"
      },
      "investmentPurchase": null
    }
  ],
  "uncertainPurchases": [
    {
      "id": 207,
      "type": "expense",
      "bookingDate": "2026-11-12",
      "valueDate": "2026-11-13",
      "amount": "118.65",
      "description": "FONDO INVENTADO GLOBAL INDX",
      "balanceAfter": "1452.09",
      "currency": "EUR",
      "note": null,
      "accountId": 2,
      "account": {
        "id": 2,
        "iban": "ES0000000000000000004417",
        "bank": "myinvestor",
        "alias": "myinvestor ···4417",
        "type": "checking"
      },
      "categoryId": 9,
      "categorySource": "closing",
      "category": { "id": 9, "name": "Otros gastos", "kind": "expense", "parentId": null },
      "paymentMethod": null,
      "origin": "imported",
      "status": "confirmed",
      "transferId": null,
      "excludedFromTotals": false,
      "ownershipDecision": null,
      "daySequence": 1,
      "createdAt": "2026-11-20T08:12:03.000Z",
      "updatedAt": "2026-11-20T08:12:03.000Z",
      "deposit": null,
      "ownership": null,
      "investmentPurchase": { "certain": false }
    }
  ],
  "doubtfulDeposits": [],
  "balanceMismatches": [
    {
      "id": 7,
      "file": { "bank": "bankinter", "year": "2026", "name": "movs.xlsx" },
      "accountId": 1,
      "accountAlias": "bankinter ···0236",
      "accountBank": "bankinter",
      "accountIban": "ES0000000000000000000236",
      "date": "2026-11-04",
      "computed": "-37.20",
      "fromFile": "-27.20",
      "difference": "-10.00",
      "check": "per-line",
      "status": "pending",
      "note": null,
      "detectedAt": "2026-11-20T08:12:00.000Z",
      "lastSeenAt": "2026-11-20T08:12:00.000Z"
    }
  ],
  "unparsedRows": [],
  "ambiguousTransfers": [],
  "gaps": [
    {
      "accountId": null,
      "productId": 7,
      "bank": "myinvestor",
      "name": "Fondo X",
      "from": "2026-09-01",
      "to": "2026-09-30"
    }
  ],
  "total": 4,
  "checked": {
    "uncertainPurchases": [],
    "doubtfulDeposits": [],
    "gaps": [
      {
        "accountId": null,
        "productId": 7,
        "bank": "myinvestor",
        "name": "Fondo X",
        "from": "2026-06-01",
        "to": "2026-07-31",
        "check": {
          "id": 3,
          "note": "ese verano no descargué la foto, inventado",
          "checkedAt": "2026-11-21T19:04:12.000Z"
        }
      }
    ],
    "total": 1
  }
}
```

Con nada pendiente de ningún tipo, la respuesta es `200` con `total: 0` y las siete
listas vacías (no es un error); `checked` sale siempre, con sus tres listas vacías
y `total: 0` si no hay nada marcado.

**Errores**

Ninguno propio: sin parámetros no hay 400 posible y no hay recurso direccionable
que dé 404. Un fallo de la base es un **500 `INTERNAL_SERVER_ERROR`** con el cuerpo
genérico (a diferencia del bloque `needsAttention` del informe de
[`POST /api/import`](#post-apiimport), que si falla no rompe la importación).

> El `GET` **no escribe nada**. Lo único que se escribe bajo
> `/api/needs-attention` son las marcas, con las dos rutas de abajo
> ([`POST /api/needs-attention/checks`](#post-apineeds-attentionchecks) y
> [`DELETE /api/needs-attention/checks/:id`](#delete-apineeds-attentionchecksid));
> además, [`POST /api/import`](#post-apiimport) borra al terminar las marcas que se
> han quedado sin elemento. No hay `PATCH`: para cambiar la nota se quita la marca y
> se pone de nuevo.

---

### `POST /api/needs-attention/checks`

Feature 73 (2026-12-06). Da por mirado **un elemento** de
[`GET /api/needs-attention`](#get-apineeds-attention) que no tiene otra forma de
resolverse: guarda una marca de «lo he mirado» y, desde la siguiente petición, el
elemento sale en `checked` y no en su lista de pendientes, y deja de contar en
`total`. **No cambia ninguna suma** (ni los `totals` de `GET /api/movements`, ni
los `period.totals` de `GET /api/overview`, ni lo que cuenta como gasto
`GET /api/expenses-by-category`) ni cómo se detecta nada: solo aparta el elemento.

Solo se marcan las **tres listas que no tienen otra forma de resolverse**:
`uncertainPurchases`, `doubtfulDeposits` y `gaps`. Las otras cuatro
(`ownershipDoubtful`, `balanceMismatches`, `unparsedRows`, `ambiguousTransfers`) se
resuelven con su ruta de siempre y aquí responden **400**.

**Body**

| Campo | Tipo | Reglas |
| --- | --- | --- |
| `list` | `"uncertainPurchases"` \| `"doubtfulDeposits"` \| `"gaps"` | **Obligatorio.** La lista del elemento. |
| `movementId` | number (entero ≥ 1) | **Obligatorio** con `uncertainPurchases` y `doubtfulDeposits`: el `id` del movimiento. **Prohibido** con `gaps`. |
| `accountId` | number (entero ≥ 1) | Con `gaps`, **uno y solo uno** de `accountId` / `productId`: de quién es el tramo. **Prohibido** con las otras dos listas. |
| `productId` | number (entero ≥ 1) | Ídem. |
| `from` | string `YYYY-MM-DD` | **Obligatorio** con `gaps`: el `from` exacto del tramo. **Prohibido** con las otras dos listas. |
| `to` | string `YYYY-MM-DD` | **Obligatorio** con `gaps`: el `to` exacto del tramo. **Prohibido** con las otras dos listas. |
| `note` | string (máx. 500) \| null | **Opcional** en las tres listas, igual que la nota de una fila ilegible (feature 54). Se guarda tal cual. |

> Ningún otro campo puede viajar por aquí: cualquier otra propiedad responde
> **400 `VALIDATION_ERROR`** y **no guarda nada**; no se ignora en silencio.

**Solo se marca lo que la consulta enseña ahora como pendiente.** Antes de guardar,
la ruta lee lo mismo que respondería `GET /api/needs-attention` en ese momento: el
elemento tiene que estar en su lista de pendientes. Si ya está en `checked`, es un
**409**; si no está en ninguna de las dos, un **404**. Un movimiento se identifica
por su `id` y la lista (un movimiento que está a la vez en `uncertainPurchases` y en
`doubtfulDeposits` se marca en cada una por separado); un tramo, por su cuenta o su
producto y sus **dos extremos exactos**.

**Respuesta 201** — la marca guardada:

| Campo | Tipo | Qué es |
| --- | --- | --- |
| `id` | int | El `id` de la marca (el de `check.id` en la consulta). |
| `list` | string | La lista marcada. |
| `movementId` | int o `null` | El movimiento; `null` en `gaps`. |
| `accountId` | int o `null` | La cuenta del tramo; `null` si no es un tramo de cuenta. |
| `productId` | int o `null` | El producto del tramo; `null` si no es un tramo de producto. |
| `from` | string `YYYY-MM-DD` o `null` | El primer día del tramo; `null` fuera de `gaps`. |
| `to` | string `YYYY-MM-DD` o `null` | El último día del tramo; `null` fuera de `gaps`. |
| `note` | string o `null` | La nota, tal cual se mandó (`null` si no se mandó). |
| `checkedAt` | string ISO | Cuándo se guardó la marca. |

Ejemplo (inventado): dar por mirada una compra sin certeza.

```json
{ "list": "uncertainPurchases", "movementId": 207, "note": "aportación al fondo de siempre, inventado" }
```

```json
{
  "id": 4,
  "list": "uncertainPurchases",
  "movementId": 207,
  "accountId": null,
  "productId": null,
  "from": null,
  "to": null,
  "note": "aportación al fondo de siempre, inventado",
  "checkedAt": "2026-11-21T19:06:40.000Z"
}
```

Y un mes sin foto de un producto: `{ "list": "gaps", "productId": 7, "from":
"2026-09-01", "to": "2026-09-30" }`.

**Errores**

| Código HTTP | `code` | Cuándo |
| ----------- | ------------------ | ----------------------------------------------------------------- |
| 400 | `VALIDATION_ERROR` | Falta `list`, o es una de las cuatro listas con forma propia de resolverse o una que no existe; faltan los campos que identifican el elemento de esa lista o trae alguno prohibido (por ejemplo, `movementId` con `gaps`, o `accountId` y `productId` a la vez); una fecha no es `YYYY-MM-DD`; una `note` de más de 500 caracteres; o cualquier propiedad no admitida. No se guarda nada. |
| 404 | `NOT_FOUND` | El elemento no está ahora detectado en esa lista: el movimiento no es de esa lista, no existe, o el tramo no existe con esos extremos exactos. No se guarda nada. |
| 409 | `CONFLICT` | El elemento ya tiene marca en esa lista. La marca que había **no cambia** (ni su nota ni su `checkedAt`). |

Ningún código nuevo: los tres ya están en la tabla de [Errores](#errores).

**Cuándo desaparece una marca sola.** Si su elemento deja de detectarse (la compra
se enlaza como traspaso, llega el archivo de producto del depósito, llega la foto
del mes que faltaba), la marca deja de salir en `checked` en ese mismo momento, y la
borra la siguiente [`POST /api/import`](#post-apiimport) al terminar. Si se borrara
un movimiento, una cuenta o un producto, sus marcas se irían con él.

---

### `DELETE /api/needs-attention/checks/:id`

Feature 73 (2026-12-06). Quita una marca de «lo he mirado». Si el elemento sigue
detectado, **vuelve a su lista de pendientes** y a `total` en la siguiente petición
de [`GET /api/needs-attention`](#get-apineeds-attention). No cambia ninguna suma.

**Params**
| Campo | Tipo | Reglas |
| --- | --- | --- |
| `id` | number (entero ≥ 1) | El `id` de la marca: `check.id` de un elemento de `checked`, o el `id` que respondió el `POST`. |

**Respuesta 204** — sin cuerpo.

**Errores**
| Código HTTP | `code` | Cuándo |
| ----------- | ------------------ | ----------------------------------------------------------------- |
| 400 | `VALIDATION_ERROR` | El `:id` no es un entero ≥ 1. |
| 404 | `NOT_FOUND` | No hay ninguna marca guardada con ese `id`. |

---

## Ingesta desde Google Drive

> **Feature "drive-read" (2026-08-03).** Primera lectura de archivos de banco
> desde Drive, **sin parsear y sin base de datos**. El banco y el año se saben por
> la carpeta (`notas-banco/<banco>/<año>/`), no por el contenido; los bancos se
> descubren dinámicamente (las subcarpetas de la raíz SON los bancos). Sin
> autenticación nueva. **Desde la feature 52 (2026-10-02) esta sección tiene una
> sola ruta**, la detección de pendientes: la que descargaba los archivos al disco
> está en [§Rutas retiradas](#rutas-retiradas).

> ⚠️ **BREAKING CHANGE (feature "import", 2026-08-12).** Las rutas en español
> **han desaparecido**: `/api/ingesta/pending` y `/api/ingesta/process` responden
> ahora **404 `NOT_FOUND`** con el cuerpo de error estándar. La detección de
> pendientes está en `/api/ingestion/pending` (la otra ruta que se renombró ese día
> se retiró en la feature 52: ver [§Rutas retiradas](#rutas-retiradas)). No se
> mantienen alias. Motivo: la norma del proyecto es que todo identificador va en
> inglés (`docs/conventions.md` §Idioma) y este era el último resto en español de
> la API. **Aún NO consumido por el frontend**, así que el coste es cero.
>
> ⚠️ **Segundo cambio de comportamiento en la misma feature:** mover un archivo a
> `procesados/` es desde entonces consecuencia de **guardar sus movimientos**, y
> eso lo hace [`POST /api/import`](#post-apiimport).

### `GET /api/ingestion/pending`

Detección **no destructiva**: recorre todas las carpetas de banco bajo la raíz y,
dentro de cada `<banco>/<año>/`, cuenta y lista los archivos pendientes (los que
cuelgan del año y NO están en `procesados/`). No descarga ni mueve nada. Solo se
listan los bancos/años que tienen algún pendiente.

**Respuesta 200**
```json
{
  "totalPending": 2,
  "banks": [
    {
      "bank": "bankinter",
      "years": [
        {
          "year": "2026",
          "pendingCount": 1,
          "pending": [{ "fileId": "1AbC...", "name": "movs.xlsx" }]
        }
      ]
    }
  ]
}
```

**Errores**
| Código HTTP | `code`                   | Cuándo                                            |
| ----------- | ------------------------ | ------------------------------------------------- |
| 503         | `DRIVE_CONNECTION_ERROR` | No se puede hablar con Drive (mensaje sanitizado). |

---

## Importación (Drive → parser → base de datos)

> **Feature "import" (2026-08-12).** El eslabón que faltaba: baja cada archivo
> pendiente, lo parsea con el parser de su banco, **guarda sus movimientos** y solo
> entonces lo mueve a `procesados/`. **No** categoriza, **no** empareja traspasos,
> **no** confirma nada y **no** guarda productos de inversión: todo entra como
> `origin: "imported"`, `status: "pending_review"`, sin categoría ni forma de pago.

### `POST /api/import`

**Una importación a la vez (2026-10-16).** Si llega una segunda llamada mientras
otra sigue en marcha en este mismo proceso del servidor, responde **409
`CONFLICT`** (`An import is already running; wait for it to finish`) sin empezar
nada; cuando la primera termina, la siguiente vuelve a aceptarse.

Sin cuerpo de petición y sin autenticación nueva. Por cada archivo pendiente de
cada `<banco>/<año>/`, en el orden en que Drive los lista (por nombre):

1. elige el parser por el **banco de la carpeta** y por la **extensión**;
2. descarga el contenido **a memoria** (desde la feature 52 no se escribe ninguna
   copia en el disco de la máquina);
3. parsea;
4. resuelve la cuenta: con el `iban` del archivo la crea si no existía; sin `iban`
   usa la **única** cuenta ya dada de alta de ese banco;
5. guarda los movimientos en **una sola operación** (o entran todos los buenos de
   ese archivo, o ninguno);
6. **solo entonces** mueve el original a `<banco>/<año>/procesados/`.

> **Qué bancos lee hoy el importador:** `bankinter` (`.xlsx`), `myinvestor`
> (`.csv`), `n26` (`.csv`), `openbank` (`.xls`), desde la feature 46, `revolut`
> (`.csv`) y, desde la feature 75, `bbva` (`.xlsx`) como **extractos**; y, desde la
> feature 26, `trade-republic` (`.json`) y, desde la feature 29, `myinvestor`
> (`.json`) como **archivos de producto** —MyInvestor está en los **dos** registros, y
> es seguro porque sus dos entradas nunca reclaman la misma extensión (`.csv` extracto,
> `.json` producto), cosa que vigila un test de
> `src/modules/import/import.routes.test.ts`. Los dos
> registros viven en `src/app.ts`, el único archivo de `src/` que puede nombrar un
> banco (ADR-015); mientras un banco no tenga su línea ahí, sus archivos salen como
> `skipped` (ni se importan ni se mueven), que es justo lo que permite
> inspeccionarlos.

Un fallo en cualquier paso **aísla** ese archivo: no se importa, **no se mueve**
(sigue pendiente y se puede reintentar) y el resto continúa.

#### Archivos de producto (features 26 y 29)

Un archivo que **ningún parser de extractos** lee se consulta contra un **segundo
registro**, el de los archivos de producto escritos a mano. Tiene dos entradas:
`trade-republic` / `.json` (la cuenta remunerada, ADR-024 y ADR-026) y, desde la
feature 29, `myinvestor` / `.json` (sus fondos, su ETF, su cartera gestionada y sus
depósitos, ADR-016). Para esos archivos los pasos 4 y 5 son otros:

4'. **upsert del producto** sobre `(bank, name)` — el `bank` lo dice la **carpeta**,
    nunca el contenido — con su `type`, `currency`, `openedAt` y `closedAt` tal como
    vienen, y (feature 69) con el instante de la importación en `lastImportedAt`,
    también si el producto ya existía. Un `name` que **ya existe en ese banco con otro
    tipo** se **rechaza**: un producto no cambia de tipo, y convertirlo dejaría su
    serie anterior huérfana;
5'. **upsert de la foto de la fecha** sobre `(productId, date)`, con los importes **tal
    como están escritos** (nada se calcula). Qué tabla es la foto lo decide el tipo:

| `type` del archivo | Dónde va la foto | Qué se guarda |
| --- | --- | --- |
| `savings_account` | `SavingsSnapshot` | los **cinco importes** del mes (F26) |
| `fund` · `etf` · `managed_portfolio` | `Valuation` | `invested`, `marketValue`, `gain`, `gainPercent` y `uninvestedCash` **aparte** (F29) |
| `deposit` | **ninguna** | sus **condiciones** (`principal`, `interestRate`, `expectedGain`, `maturityDate`) son columnas **del propio producto**: un depósito no fluctúa, así que no tiene serie (ADR-012) |

Los guardados de un archivo van **en una sola transacción**: no puede quedar un producto
sin su foto. Y toda la validación del parser —**el cuadre de los cinco importes de la
cuenta remunerada incluido**— ocurre **antes** de abrirla, así que un archivo que no
cuadra **no deja rastro**: ni producto, ni foto, ni movimiento a `procesados/`.

**Dos archivos de producto de la misma llamada con el mismo banco, `name` y `date`
(feature 53):** antes de guardar un archivo de producto se comprueba si **otro archivo
de esta misma llamada** a `POST /api/import` ya guardó el mismo `(bank, name, date)`
—el `bank` es el de la carpeta y el `name` se compara carácter a carácter, igual que la
base de datos distingue los productos—. Si es así, el archivo se **rechaza** con
`DUPLICATE_PRODUCT_FILE`: **no se guarda nada** de él (ni producto ni valor; lo que
guardó el otro archivo queda tal como lo guardó), **no se mueve a `procesados/`** y su
`error.message` nombra el archivo con el que coincide y la carpeta de año en la que
está. El resto de archivos se sigue importando.

- **Cuál de los dos se rechaza:** el que la importación recorre **después**. El orden
  es por nombre de banco, luego de carpeta de año, luego de archivo.
- **La comparación cruza carpetas de año** del mismo banco (uno en `2025/` y otro en
  `2026/` también coinciden). Dos bancos distintos nunca coinciden.
- **Vale igual para los tres tipos** de la tabla de arriba. En el `deposit` la `date`
  no se guarda en ninguna fila, pero se compara igual.
- **Solo cuenta un archivo que sí guardó su valor.** Si el primero de los dos falló
  (no cuadra, está mal escrito), el segundo se importa con normalidad. Si el primero
  guardó su valor y lo que falló fue moverlo a `procesados/`, sí cuenta.
- **Solo compara archivos de una misma llamada.** No mira la base de datos: lo que
  llega en **otra** llamada sigue la regla de «Idempotencia» de abajo. Por eso, si el
  archivo rechazado se vuelve a importar **sin corregirlo ni borrarlo de Drive**, en
  la llamada siguiente está solo (el otro ya está en `procesados/`), entra y
  **sustituye** el valor que guardó el primero.

**Un archivo de producto con un `name` nuevo y el mismo día de apertura que un producto
guardado (feature 70):** antes de guardar un archivo de producto, si su `name` **no
existe** todavía en ese banco (comparado carácter a carácter) y en la base ya hay otro
producto del **mismo banco** (el de la carpeta), del **mismo `type`** y con la **misma
`openedAt`**, el archivo se **rechaza** con `SAME_OPENING_PRODUCT`: **no se guarda nada**
de él (ni producto ni valor; el producto que ya había queda igual, incluido su
`lastImportedAt`), **no se mueve a `procesados/`** y su `error.message` nombra el
producto (o los productos) con el que coincide y te pide corregir el `"name"` del
archivo para que diga ese nombre. El resto de archivos se sigue importando.

- **Solo aplica a un `name` que no existe.** Un archivo cuyo `name` ya existe en ese
  banco se importa como siempre, aunque haya otro producto del mismo día.
- **Con banco, `type` u `openedAt` distintos** no hay rechazo: el producto se crea como
  antes.
- **Vale para los cinco tipos**, depósitos incluidos, y también si el producto que
  coincide está **cerrado** (`closedAt`).
- **Mira la base de datos**, no otros archivos de la llamada; el choque entre dos
  archivos de la misma llamada sigue siendo `DUPLICATE_PRODUCT_FILE`. Dos llamadas a
  `POST /api/import` lanzadas a la vez no se ven entre sí.
- La aplicación **no renombra ni junta** productos: si es el mismo producto con otro
  nombre, se corrige el `name` del archivo en Drive y se vuelve a importar.

**Idempotencia:** subir **la misma fecha** otra vez (mismo `name`, misma `date`) **en
otra llamada** a `POST /api/import` —el archivo corregido de otro día—
sobrescribe la foto y deja **un** producto y **una** fila; subir el **mes siguiente**
reutiliza el producto y añade **una fila más**. Un depósito, que no tiene serie, se
limita a reescribir sus mismas condiciones. Ninguna de las dos claves lleva un
contador ni una posición que se renumere, a diferencia de la de los movimientos.

> ⚠️ **El `name` es la identidad de la cuenta.** Cambiarlo en el archivo crea **otra**
> cuenta y deja la serie anterior colgando del nombre viejo (límite conocido de ADR-012),
> salvo que el archivo mantenga el banco, el `type` y la `openedAt` del producto
> guardado: entonces se rechaza con `SAME_OPENING_PRODUCT` (feature 70).
>
> **Un archivo de producto no crea ni modifica ninguna `Account` ni ningún `Movement`.**

**Estados por archivo**

| `status`   | Qué significa                                                                 | ¿Se mueve? |
| ---------- | ----------------------------------------------------------------------------- | ---------- |
| `imported` | Sus movimientos están guardados (aunque alguna línea no se haya interpretado). En un archivo de **producto**: el producto y la foto del mes están guardados. | Sí         |
| `skipped`  | **Ninguno de los dos registros** lee ese archivo: ni el de extractos ni el de productos. El `reason` es el del registro de extractos, igual que antes de la feature 26. | No         |
| `failed`   | Falló la descarga, el parseo, la resolución de cuenta o el guardado, **o el archivo no aportó ni un movimiento** (feature 25). Un extracto `failed` **no deja nada guardado** de ese archivo (feature 66), salvo si lo único que falló fue moverlo a `procesados/`. | No         |

> **Un archivo del que no entra ni un movimiento NO se cuenta como importado**
> (feature 25). «Cero movimientos» son tres casos distintos y no se tratan igual:
>
> | Caso | `code` | ¿Se mueve? |
> | ---- | ------ | ---------- |
> | El archivo se lee sin un solo error y **no trae ni una línea** de movimiento. | `EMPTY_STATEMENT` | **No** |
> | El archivo trae líneas y **ninguna** se pudo interpretar. | `ALL_ROWS_UNPARSED` | **No** |
> | Trae líneas y **todas ya estaban** guardadas (`imported: 0, duplicates: n`). | — (`imported`) | Sí |
>
> La regla, en una frase: **un archivo llega a `procesados/` solo cuando al menos
> una de sus líneas está en la base de datos**, se haya guardado ahora o ya
> estuviera. Un archivo con **algunas** líneas ilegibles y otras buenas sigue
> comportándose como siempre: se guarda lo bueno, se reporta el resto y se mueve.

**Respuesta 200**
```json
{
  "importedCount": 39,
  "duplicateCount": 2,
  "unparsedCount": 1,
  "failedCount": 1,
  "skippedCount": 1,
  "balanceMismatchCount": 1,
  "importedProductCount": 1,
  "anchoredCount": 1,
  "balanceFilledCount": 0,
  "files": [
    {
      "bank": "bankinter", "year": "2026", "fileId": "1AbC...", "name": "movs.xlsx",
      "status": "imported",
      "account": {
        "id": 3, "iban": "ES21012800...", "bank": "bankinter",
        "alias": "bankinter ···0236", "type": "checking",
        "created": true, "appliedDefaults": { "alias": true, "type": true },
        "balanceAnchor": "1500.00"
      },
      "imported": 39,
      "duplicates": 2,
      "anchored": true,
      "balancesFilled": 0,
      "unparsedCount": 1,
      "unparsedRows": [{ "row": 42, "reason": "importe no interpretable" }],
      "balanceMismatches": [
        {
          "accountId": 3,
          "accountAlias": "bankinter ···0236",
          "accountBank": "bankinter",
          "accountIban": "ES0000000000000000000236",
          "date": "2026-07-21",
          "computed": "-40.00",
          "fromFile": "-20.00",
          "difference": "-20.00",
          "check": "per-line"
        }
      ],
      "movedToProcessed": true
    },
    {
      "bank": "myinvestor", "year": "2026", "fileId": "9XyZ...", "name": "extracto.csv",
      "status": "failed", "account": null, "imported": 0, "duplicates": 0,
      "anchored": false, "balancesFilled": 0,
      "unparsedCount": 0, "unparsedRows": [], "balanceMismatches": [],
      "movedToProcessed": false,
      "error": {
        "code": "MISSING_ACCOUNT_DATA",
        "message": "No iban in the file and no account registered for bank myinvestor: add a line \"iban;<IBAN>\" at the top of one of its files, once."
      }
    },
    {
      "bank": "myinvestor", "year": "2026", "fileId": "5Qrs...", "name": "fondo-indexado.json",
      "status": "imported",
      "product": {
        "id": 7, "bank": "myinvestor", "name": "<como lo llames tú>",
        "type": "fund", "created": true
      },
      "snapshot": { "date": "2026-08-31", "created": true },
      "movedToProcessed": true
    },
    {
      "bank": "myinvestor", "year": "2026", "fileId": "6Stu...", "name": "deposito.json",
      "status": "imported",
      "product": {
        "id": 8, "bank": "myinvestor", "name": "<como lo llames tú>",
        "type": "deposit", "created": true
      },
      "snapshot": null,
      "movedToProcessed": true
    },
    {
      "bank": "trade-republic", "year": "2026", "fileId": "7Tuv...",
      "name": "cuenta-remunerada-2026-08-31.json",
      "status": "imported",
      "product": {
        "id": 4, "bank": "trade-republic", "name": "<como la llames tú>",
        "type": "savings_account", "created": true
      },
      "snapshot": { "date": "2026-08-31", "created": true },
      "movedToProcessed": true
    }
  ],
  "transfers": {
    "pairsCreated": 2,
    "ambiguousCount": 1,
    "ambiguous": [
      {
        "amount": "500.00",
        "movements": [
          { "id": 12, "accountId": 1, "accountAlias": "bankinter ···0236",
            "accountBank": "bankinter", "accountIban": "ES0000000000000000000236",
            "type": "expense", "bookingDate": "2026-08-01", "description": "TRANSFERENCIA" },
          { "id": 40, "accountId": 2, "accountAlias": "openbank ···1111",
            "accountBank": "openbank", "accountIban": "ES0000000000000000001111",
            "type": "income", "bookingDate": "2026-08-01", "description": "TRANSFERENCIA RECIBIDA" },
          { "id": 41, "accountId": 3, "accountAlias": "n26 ···2222",
            "accountBank": "n26", "accountIban": "ES0000000000000000002222",
            "type": "income", "bookingDate": "2026-08-02", "description": "ABONO" }
        ]
      }
    ]
  },
  "categorization": {
    "categorized": 1,
    "categorizedMovements": [
      {
        "movementId": 198,
        "description": "COMPRA SINTETICO COLMADO NORTE",
        "bookingDate": "2026-08-11",
        "amount": "41.37",
        "type": "expense",
        "categoryId": 4,
        "categoryName": "Supermercado",
        "rules": [{ "ruleId": 3, "matchText": "sintetico colmado" }]
      }
    ],
    "conflictCount": 0,
    "conflicts": [],
    "unmatched": 5
  },
  "closing": { "categorized": { "expense": 5, "income": 0 }, "confirmed": 41 },
  "needsAttention": {
    "ownershipDoubtful": [],
    "uncertainPurchases": [],
    "doubtfulDeposits": [],
    "balanceMismatches": [],
    "unparsedRows": [],
    "ambiguousTransfers": [
      {
        "amount": "500.00",
        "movements": [
          { "id": 12, "accountId": 1, "accountAlias": "bankinter ···0236",
            "accountBank": "bankinter", "accountIban": "ES0000000000000000000236",
            "type": "expense", "bookingDate": "2026-08-01", "description": "TRANSFERENCIA" },
          { "id": 40, "accountId": 2, "accountAlias": "openbank ···1111",
            "accountBank": "openbank", "accountIban": "ES0000000000000000001111",
            "type": "income", "bookingDate": "2026-08-01", "description": "TRANSFERENCIA RECIBIDA" },
          { "id": 41, "accountId": 3, "accountAlias": "n26 ···2222",
            "accountBank": "n26", "accountIban": "ES0000000000000000002222",
            "type": "income", "bookingDate": "2026-08-02", "description": "ABONO" }
        ]
      }
    ],
    "gaps": [],
    "newCount": 1,
    "pendingTotal": 6
  }
}
```

> **El informe de un archivo de producto tiene su propia forma**, no una versión
> nullable de la del extracto: trae `product` y `snapshot`, y **no** trae `account`,
> `imported`, `duplicates`, `anchored`, `balancesFilled`, `unparsedCount` ni
> `unparsedRows` (un archivo de producto no aporta ni un movimiento ni una cuenta,
> así que esos contadores serían ceros que no dicen nada).
>
> - `product.created`: `true` si esta llamada **creó** la cuenta, `false` si la
>   **actualizó**.
> - `snapshot.created`: `true` si el mes es **nuevo**, `false` si se ha **pisado** el que
>   ya había. Sin estos dos no podrías distinguir «se ha guardado» de «se ha vuelto a
>   guardar lo mismo».
> - `snapshot` es **`null` en un depósito, y solo ahí** (feature 29): sus condiciones son
>   columnas del propio producto y no guarda serie, así que no hay foto que reportar. Un
>   `snapshot` con ceros diría «se ha guardado una foto», que es justo la mentira que
>   ADR-012 evita; para saber si el depósito se ha creado o actualizado está
>   `product.created`.
> - Un archivo de producto **no suma** a `importedCount` ni a `duplicateCount` (esos
>   cuentan movimientos). El que entra bien (`status: "imported"`) suma **1** a
>   `importedProductCount` (feature 45), tanto si creó el producto como si volvió a
>   escribir el mismo mes (`created: false` no es un descarte: la foto se pisa y se
>   guarda). Si falla, suma a `failedCount` y a nada más. El archivo rechazado con
>   `DUPLICATE_PRODUCT_FILE` (feature 53) o con `SAME_OPENING_PRODUCT` (feature 70) es
>   un fallo más: lleva `product: null` y `snapshot: null`, suma **1** a `failedCount`
>   y **0** a `importedProductCount`.

- **Totales:** `importedCount` movimientos guardados, `duplicateCount` descartados
  por ya existir, `unparsedCount` líneas que ningún parser supo interpretar,
  `failedCount` y `skippedCount` archivos, y `balanceMismatchCount` descuadres de
  toda la ejecución (feature 32). Desde la feature 45 hay además tres totales de
  la pasada entera, sumados de los informes por archivo:
  - `importedProductCount`: archivos de producto guardados (`status: "imported"`
    con `product` presente). Un mes con solo archivos de producto ya no se lee
    como «0 importados»: sale `importedCount: 0` e `importedProductCount: n`.
  - `anchoredCount`: archivos con `anchored: true`, es decir, cuentas que **esta
    pasada** ancló. Una cuenta ya anclada que recibe otro extracto no suma.
  - `balanceFilledCount`: suma de `balancesFilled` de todos los archivos.
  Un archivo `failed` o `skipped` no suma a ninguno de los tres. Los seis
  contadores anteriores no cambian ni de nombre ni de significado.
- `imported` / `duplicates`: movimientos **guardados** y **descartados por
  duplicado** de ese archivo. Reimportar el mismo archivo no duplica nada: sale
  `imported: 0` y `duplicates: n`. Dos líneas idénticas del mismo día **no** son
  duplicados (se distinguen por su posición dentro del día) y se guardan las dos.
- `unparsedCount` / `unparsedRows`: cuántas líneas fallaron **y cuáles**, con su
  número de fila y su motivo. Una línea ilegible **no** retiene el archivo: lo bueno
  se guarda y el archivo se mueve igual. Desde la feature 48 esas líneas **también
  quedan guardadas** y se consultan por
  [`GET /api/import/warnings`](#get-apiimportwarnings); este campo del informe no
  cambia de forma.
- `account`: la cuenta usada. `created: true` significa que se dio de alta en esta
  llamada con el IBAN del archivo, y `appliedDefaults` dice qué valores se
  rellenaron solos (`alias` derivado de banco + últimos 4 del IBAN, `type`
  `"checking"`). **Nunca se crea una cuenta sin IBAN.**
- `account.balanceAnchor` (feature 31): el ancla que la cuenta tiene **DESPUÉS de
  este archivo**, como string decimal, o `null` si sigue sin anclar. 🔴 **No es el
  ancla que este archivo ofrecía**: un extracto que llega a una cuenta **ya
  anclada** reporta la que se quedó, no la que traía, porque el ancla no se
  reescribe nunca (es la regla que impide que un extracto nuevo pise el saldo de
  partida). Leerlo al revés hace creer que ha cambiado algo que no se ha tocado.
- `anchored` (feature 31): `true` solo cuando **este archivo** es el que ancló la
  cuenta. `false` cubre a propósito los dos casos que aquí no se distinguen —el
  archivo no traía saldo, o la cuenta ya estaba anclada y se conservó la suya—;
  para saber en cuál estás, mira `account.balanceAnchor`.
- `balancesFilled` (feature 31): cuántas filas **ya guardadas** tenían su saldo por
  línea vacío y este archivo se lo ha rellenado. **Nunca** pisa uno ya guardado, y
  esas filas **no** son movimientos nuevos: siguen contando como `duplicates` y no
  como `imported`. Es lo que arregla los movimientos que entraron cuando el parser
  de su banco todavía tiraba el saldo, sin borrar filas ni volver a subir nada.
- `balanceMismatches` (feature 32): los **descuadres** que ese archivo ha producido.
  **Siempre es un array**, `[]` cuando no hubo ninguno: nunca llega `undefined`, para
  que «no se ha encontrado nada» y «no se ha comprobado nada» no se lean igual. Al
  importar, la app suma por su cuenta y compara el resultado contra lo que dice el
  archivo; si la diferencia **no es exactamente `0,00`**, lo escribe aquí. Un descuadre
  **no** hace fallar el archivo (sale `imported` igual) y **no** cambia ningún saldo.

  > **Cambio (feature 48, 2026-09-18):** hasta hoy el descuadre «se contaba en esta
  > respuesta y ya», sin guardarse en ninguna parte. **Ahora se guarda** cuando el
  > archivo sale `imported`, y se consulta y se cierra por
  > [`GET /api/import/warnings`](#get-apiimportwarnings) y su `PATCH`. Este campo
  > del informe **no cambia de forma**: sigue trayendo los mismos campos, sin `id`
  > ni `status`; esos solo salen por la ruta nueva.

  | Campo | Qué es |
  | --- | --- |
  | `accountId` / `accountAlias` | La cuenta del descuadre. |
  | `accountBank` / `accountIban` | El slug del banco (`Account.bank`) y el IBAN (`Account.iban`) de esa cuenta, desde el **2026-10-16**, para que el frontend la nombre como «Banco ···dígitos»; `accountAlias` sigue viajando. |
  | `date` | `YYYY-MM-DD` del punto comparado. |
  | `computed` | El número que sale del cálculo de la app, string decimal. |
  | `fromFile` | El número que trae el archivo, string decimal. |
  | `difference` | `computed − fromFile`, con su signo. Nunca es `"0.00"`. |
  | `check` | Cuál de las **dos** comprobaciones lo produjo: `"per-line"` o `"statement-balance"`. |

  Las dos comprobaciones no son la misma y por eso `check` viaja:

  | `check` | Qué compara | Cuándo se hace |
  | --- | --- | --- |
  | `"per-line"` | Dentro del archivo: la diferencia entre los saldos de dos líneas consecutivas contra el importe de la línea más reciente del par. En el ejemplo de arriba el saldo baja 40,00 y la línea dice 20,00. | Cuando **las dos** líneas de un par traen saldo por línea. Un hueco se salta en silencio: no es un descuadre. |
  | `"statement-balance"` | El saldo del **preámbulo** del archivo contra el ancla guardada de la cuenta más el neto de lo posterior a ella. | Cuando el archivo trae saldo de preámbulo **y** la cuenta ya estaba anclada **antes** de este archivo. El archivo que ancla la cuenta no se compara contra sí mismo. |

  Un archivo puede disparar **las dos** si trae las dos cosas. Donde no hay dos números
  que comparar (archivo sin saldos, o primer archivo de una cuenta) no se dice nada:
  esa vez no hay comprobación, que no es lo mismo que estar bien.
- `balanceMismatchCount` (feature 32): cuántos descuadres ha habido en **toda la
  ejecución**, sumando los de todos los archivos. Un `0` cierra el tema de un vistazo
  sin leerse archivo por archivo.
- `transfers` (feature 40): qué hizo la **detección de traspasos**, que corre una vez
  **al final de la pasada** (después de todos los archivos) sobre **todos** los
  movimientos guardados con `transferId` a `null` y `type` distinto de `neutral` — no
  solo sobre lo importado en esta pasada, que es lo que hace que una pierna que llega
  semanas después encuentre a la vieja. **Siempre presente**, con `pairsCreated: 0` y
  `ambiguous: []` cuando no hay nada (misma regla que `balanceMismatches`).

  | Campo | Qué es |
  | --- | --- |
  | `pairsCreated` | Parejas escritas en **esta** pasada. Cada pareja recibe un `transferId` nuevo, compartido solo por sus dos piernas, escritas juntas o ninguna. |
  | `ambiguousCount` | Grupos dudosos (grupos, no movimientos). |
  | `ambiguous` | Los grupos que tienen candidatos válidos pero no se resuelven: ni forman pareja inequívoca ni (desde la feature 41) son un grupo con el mismo número de salidas que de entradas donde cada salida podría casar con cada entrada. Un grupo con distinto número de salidas que de entradas, o con alguna combinación salida–entrada que comparte cuenta o se sale de los 3 días, sale aquí **entero** —nadie de él se empareja, ni parcialmente— con `amount` y los datos de cada movimiento (`id`, `accountId`, `accountAlias`, `accountBank`, `accountIban`, `type`, `bookingDate`, `description`) para localizarlos. `accountBank` (el slug del banco, `Account.bank`) y `accountIban` (`Account.iban`) van desde el **2026-10-16** para que el frontend nombre la cuenta como «Banco ···dígitos» igual que en el resto de pantallas; `accountAlias` **no se quita**. Un movimiento **sin ningún candidato** (un Bizum, una transferencia a un tercero) ni se marca ni se lista. **Desde el 2026-10-16 (ADR-036), coincidir en importe, cuentas y fechas no basta para emparejar**: la detección exige además que lo que escribió el banco lo diga —una palabra de transferencia (`TRANS`, `TRANSF`, `TRANSFERENCIA`, `Transfer`, `TRASPASO`) en el concepto de cualquiera de las dos piernas, o que el concepto de una nombre al banco de la cuenta de la otra (una salida de Bankinter que dice `TRANS` y después el nombre del banco que recibe)—. Una pareja que sería única por importe y fechas pero no trae esa señal (una multa pagada desde una cuenta y un Bizum recibido en otra por el mismo importe) **no se enlaza: sale aquí como grupo dudoso de dos**, para que el humano la enlace a mano con `POST /api/transfers` si lo es. En un grupo resoluble por posiciones, basta una pareja sin señal para que el grupo entero quede dudoso. |
  | `error` | Solo presente si la detección falló: `{ code, message }` saneado. Los movimientos importados **no se pierden** —los informes por archivo y el código HTTP no cambian— y `pairsCreated` cuenta las parejas que sí llegaron a escribirse antes del fallo. |

  Correr la detección dos veces deja exactamente las mismas parejas: una pierna ya
  emparejada (`transferId != null`) no se reevalúa, no se reempareja y no se
  desempareja. Desde que las dos piernas comparten `transferId`, los `totals` de
  `GET /api/movements` las dejan fuera de `income` y `expense` (feature 36), salvo,
  desde la feature 57, una pierna que sea un movimiento de depósito, que suma lo
  que diga su `deposit.countedAmount` (ver
  [Movimientos de depósito en las sumas](#movimientos-de-depósito-en-las-sumas)).
- `categorization` (feature 43): qué hizo la **pasada de categorización por reglas**,
  que corre **después de la detección de traspasos** (orden fijo para que el informe
  sea estable) sobre **todos** los movimientos elegibles —sin categoría, sin
  confirmar y no neutrales—, no solo sobre lo importado en esta pasada. **Siempre
  presente**, con ceros y `conflicts: []` cuando no hay nada (misma regla que
  `transfers`). Es el mismo objeto que responde
  [`POST /api/category-rules/apply`](#post-apicategory-rulesapply):

  | Campo | Qué es |
  | --- | --- |
  | `categorized` | Movimientos a los que **esta** pasada escribió `categoryId` (y, desde la feature 60, `categorySource: "rule"`). Ningún otro campo cambia. |
  | `categorizedMovements` | (feature 56) **Viaja también aquí**, con la misma forma que en `POST /api/category-rules/apply`: la lista de esos movimientos, uno por elemento, tantos como diga `categorized`, completa y por `movementId` ascendente; `[]` si no se escribió ninguno. Como la pasada recorre **todos** los elegibles, puede traer movimientos que no entraron en esta importación. Cada elemento trae `movementId`, `description`, `bookingDate`, `amount`, `type`, `categoryId`, `categoryName` y `rules` (`ruleId`, `matchText`); el detalle campo a campo está en [`POST /api/category-rules/apply`](#post-apicategory-rulesapply). |
  | `conflictCount` | Movimientos con reglas de **categorías distintas** casando a la vez. |
  | `conflicts` | Cada choque con su movimiento (`movementId`, `description`, `bookingDate`) y las reglas que compitieron (`ruleId`, `matchText`, `categoryId`, `categoryName`). Nadie asigna en el choque: el movimiento queda sin categoría, visible. |
  | `unmatched` | Elegibles que ninguna regla reconoció: quedan con `categoryId` a `null`, pendientes. |
  | `error` | Solo presente si la pasada falló: `{ code, message }` saneado. La importación **no se pierde**: los informes por archivo, el campo `transfers` y el código HTTP no cambian. |
- `closing` (2026-10-16): qué hizo el **cierre automático** que corre **después de la
  pasada de categorización**, al final de cada importación. Es la misma operación
  que [`POST /api/movements/confirm-all`](#post-apimovementsconfirm-all), con las dos
  categorías de arranque buscadas por su nombre entre las raíz (`parentId` a
  `null`): `Otros gastos` (`kind: "expense"`) y `Otros ingresos` (`kind: "income"`).
  Existe porque el humano decidió el 2026-10-16 que categorizar a mano no le
  compensa y que lo que quiere es que **ninguna cifra quede incompleta**: las reglas
  van antes, así que tienen prioridad, y lo que ninguna regla reconoce recibe la
  categoría genérica; después todo lo `pending_review` pasa a `confirmed`. Como la
  operación recorre **toda** la tabla, cierra también lo que estaba pendiente de
  importaciones anteriores. Lo que recibe la categoría genérica queda con
  `categorySource: "closing"` (feature 60). La importación **no** recoloca los
  `"closing"` de importaciones anteriores aunque una regla los reconozca: eso solo
  ocurre al crear o cambiar una regla. **Siempre presente**:

  | Valor | Cuándo |
  | --- | --- |
  | `{ "categorized": { "expense": n, "income": n }, "confirmed": n }` | El cierre se ejecutó: los mismos tres contadores que responde `POST /api/movements/confirm-all`, contando solo lo que escribió **esta** pasada. |
  | `null` | Faltaba alguna de las dos categorías (no se escribe **nada**: ni categoría ni confirmación, y los movimientos siguen `pending_review`), o el cierre falló (entonces viaja además `closingError`). |

- `closingError`: **solo presente** si el cierre falló: `{ code, message }` saneado,
  con el mismo patrón que `transfers.error` y `categorization.error`. La importación
  **no se pierde**: los informes por archivo, `transfers`, `categorization` y el
  código HTTP no cambian, y `closing` viaja a `null`.
- `needsAttention` (feature 72, 2026-12-02): lo que **ha pasado a necesitar que lo
  mires durante esta importación**. Lleva las mismas siete listas que
  [`GET /api/needs-attention`](#get-apineeds-attention), con la misma forma y el
  mismo orden, pero en cada una **solo los elementos que están pendientes al
  terminar la importación y no lo estaban al empezarla**. **Siempre presente**,
  vaya como vaya (misma regla que `transfers` y `categorization`).

  **Qué cuenta como nuevo.** La importación lee lo pendiente (lo mismo que
  respondería `GET /api/needs-attention`) **antes** de recorrer los archivos y
  **después** del cierre automático (`closing`), y se queda con lo que está en la
  segunda lectura y no en la primera. **No se guarda nada**: la base no apunta qué
  movimiento trajo cada importación. Dos elementos son el mismo si coinciden en:

  | Lista | Se comparan por |
  | --- | --- |
  | `ownershipDoubtful`, `uncertainPurchases`, `doubtfulDeposits` | El `id` del movimiento. |
  | `balanceMismatches`, `unparsedRows` | El `id` del aviso. |
  | `ambiguousTransfers` | Los `id` de todos sus movimientos. |
  | `gaps` | La cuenta o el producto (`accountId` / `productId`) y los dos extremos `from` y `to`. |

  Lo que eso significa:

  - Lo que **ya estaba pendiente antes** de la importación **no sale** aquí, aunque
    siga pendiente: para verlo está `GET /api/needs-attention`, y `pendingTotal`
    dice cuántos hay en total.
  - Un movimiento **antiguo** que pasa a ser dudoso por algo que acaba de entrar
    (un vencimiento que ahora tiene dos aperturas posibles) **sale como nuevo**.
  - Un grupo de traspasos que gana un movimiento, o un tramo sin datos que se
    acorta, cambia y **sale como nuevo**.
  - Una fila ilegible que ya estaba pendiente y vuelve a aparecer al reimportar el
    mismo archivo conserva su `id` y **no** sale como nueva.

  **Lo marcado queda fuera** (feature 73). Las dos lecturas ya apartan lo que tiene
  marca de «lo he mirado» ([`POST /api/needs-attention/checks`](#post-apineeds-attentionchecks)),
  así que un elemento marcado **no sale** en las listas de este bloque, **no cuenta**
  en `newCount` ni en `pendingTotal`, y su marca sigue guardada. El bloque **no
  lleva** `checked`. Después de la segunda lectura, si no falló, la importación
  **borra las marcas cuyo elemento ya no se detecta** (por ejemplo, la de un mes sin
  foto cuando este mismo archivo trae la foto). Si ese borrado falla, la importación
  y el bloque salen igual y la marca, que ya no se aplica a nada, se borra en la
  siguiente. Si alguna de las dos lecturas falló, no se borra ninguna marca.

  | Campo | Tipo | Qué es |
  | --- | --- | --- |
  | las siete listas | listas | Como en `GET /api/needs-attention`, solo con lo nuevo. Vacías si no entró nada pendiente. |
  | `newCount` | int | Cuántos elementos hay sumando las siete listas de este bloque (un grupo cuenta 1, un tramo cuenta 1). `0`, con las siete listas vacías, si la importación no trajo nada que mirar, **aunque queden pendientes cosas de antes**. |
  | `pendingTotal` | int o `null` | El `total` que daría `GET /api/needs-attention` al terminar la importación: lo nuevo **más** lo que ya estaba pendiente. `null` solo si el cálculo falló. |
  | `error` | `{ code, message }` | **Solo presente** si falló el cálculo de este bloque, al empezar o al terminar. Saneado con el mismo patrón que `closingError`. |

  **Si el cálculo falla**, la importación **no se pierde**: los archivos se
  guardan y se mueven a `procesados/` igual que si el bloque no existiera, los
  informes por archivo, `transfers`, `categorization`, `closing` y el código HTTP no
  cambian, y el bloque viaja con `newCount: 0`, `pendingTotal: null`, las siete
  listas vacías y `error`:

  ```json
  {
    "ownershipDoubtful": [], "uncertainPurchases": [], "doubtfulDeposits": [],
    "balanceMismatches": [], "unparsedRows": [], "ambiguousTransfers": [], "gaps": [],
    "newCount": 0,
    "pendingTotal": null,
    "error": { "code": "INTERNAL_SERVER_ERROR", "message": "Unexpected failure" }
  }
  ```

  El bloque solo avisa: **no cambia ninguna suma** ni resuelve nada. En el ejemplo
  de arriba la importación trajo un grupo de traspasos dudoso nuevo (`newCount: 1`)
  y quedan 6 cosas pendientes en total, contando las de antes (`pendingTotal: 6`).

> 🔴 **`GET /api/accounts` NO cambia.** El descuadre se ve **solo aquí**, en el informe
> de la importación. Ni `GET /api/accounts` ni `GET /api/accounts/:id` ganan campo
> alguno, y su `balance` sigue significando exactamente lo mismo que escribió la
> feature 31: donde manda el archivo, sigue mandando el archivo. Un descuadre **no**
> mueve ese saldo, **no** toca el ancla y **no** añade ninguna columna a la base de
> datos. Los descuadres solo existen mientras dura la respuesta de la importación:
> si quieres volver a verlos, se vuelve a importar.
- **En un extracto `failed` no se ancla ni se rellena nada, y no queda nada de él**
  (feature 66): todo lo que el archivo escribe en la base —la cuenta si es nueva,
  sus movimientos, los saldos que rellena, el ancla, sus avisos y (feature 69) la
  fecha de importación de la cuenta (`lastImportedAt`)— se guarda en una
  sola transacción por archivo, y si cualquier paso falla se deshace entera. No
  quedan sus movimientos, ni la cuenta si se creó con él, ni el ancla si la fijó
  él, ni sus avisos. El informe lo dice así: `account` es `null`, `imported`,
  `duplicates` y `balancesFilled` son `0`, `anchored` es `false` y
  `balanceMismatches` es `[]`; conserva `unparsedRows`, `unparsedCount` y `error`.
  Un archivo que falla deja la cuenta **exactamente como la encontró**. Solo se
  deshace el archivo que falla: los demás de la misma llamada que salieron
  `imported` se quedan.
- **Excepción: si todo se guardó y lo único que falla es moverlo a `procesados/`**,
  lo guardado **se queda** (Drive no puede deshacerse junto con la base). El archivo
  sale `failed` con `movedToProcessed: false`, y el informe conserva lo que se
  guardó; al reintentarlo no se duplica nada.
- `error`: `code` estable + `message` **sanitizado** (nunca tokens ni secretos ni
  rutas absolutas de la máquina).
- Un fallo por archivo **NO** cambia el código HTTP: la respuesta es 200 con el
  detalle. Solo un fallo de Drive de nivel superior (no se pueden ni listar los
  bancos) devuelve 503.
- Reimportar un archivo ya movido es **devolverlo a mano** de `procesados/` a la
  carpeta del año en Drive y volver a llamar a esta ruta: desde la feature 52 no
  hay otra vía (ver [§Rutas retiradas](#rutas-retiradas)). Repetirlo no duplica
  movimientos **mientras el parser de ese banco sea el mismo** con el que se
  importó la primera vez: la deduplicación distingue dos líneas del mismo día por
  su posición dentro del día (`daySequence`), que se recalcula al parsear, así que
  un parser que hoy lee una línea que antes dejaba sin interpretar renumera ese día
  y sus líneas entran como movimientos nuevos (límite heredado del modelo,
  ADR-011 / ADR-015). Mira `imported` / `duplicates` del archivo en la respuesta.

**Errores**
| Código HTTP | `code`                   | Cuándo                                                 |
| ----------- | ------------------------ | ------------------------------------------------------ |
| 503         | `DRIVE_CONNECTION_ERROR` | Fallo de Drive de nivel superior (mensaje sanitizado).  |

**Códigos que aparecen por archivo (dentro del 200)**
| `code`                   | Cuándo                                                                            |
| ------------------------ | --------------------------------------------------------------------------------- |
| `MISSING_ACCOUNT_DATA`   | El archivo no trae `iban` y su banco tiene **cero** o **más de una** cuenta dada de alta. Escribe el IBAN una vez en el archivo. |
| `INVALID_IBAN`           | El IBAN del archivo (la línea `iban;<IBAN>` o, en Bankinter, la que escribe el propio banco) no es un IBAN válido. El archivo se rechaza **entero**, no se crea ninguna cuenta y **no** se mueve a `procesados/`: corrige la línea y reintenta. |
| `NOT_UTF8`               | Los bytes del archivo no son UTF-8 (guardado en cp1252/ANSI al editarlo). Vuelve a guardarlo como UTF-8 y reintenta: **no** se importa nada de él y **no** se mueve a `procesados/`. |
| `UNEXPECTED_ENCODING`    | El archivo no llega en la codificación que emite su banco: no la declara, declara otra, **o declara una y sus bytes son de otra** (lo reabriste y lo guardaste, y el editor lo pasó a UTF-8). Se rechaza **entero**, no se importa nada y **no** se mueve a `procesados/`. El motivo te dice cuál de las dos cosas es: si los acentos siguen ahí, vuelve a guardarlo con **Western (Windows-1252)**; si ya salen como `�`, están perdidos y hay que **volver a descargarlo del banco**. |
| `EMPTY_STATEMENT`        | El archivo se ha leído sin un solo error y **no trae ni una línea de movimiento**. No se guarda nada y **no** se mueve a `procesados/`, así que se puede reintentar. Comprueba que descargaste el extracto del periodo que querías. |
| `ALL_ROWS_UNPARSED`      | El archivo trae líneas y **ninguna** se ha podido interpretar (formato del banco cambiado). No se guarda nada y **no** se mueve; el motivo de cada línea está en `unparsedRows`. |
| `VALIDATION_ERROR`       | El archivo no es un extracto reconocible para el parser de su banco. En un **archivo de producto**: el parser lo ha rechazado y el `message` trae el motivo **íntegro** —descuadre de los cinco importes, marcador `<…>` sin sustituir, campo obligatorio ausente, número escrito como texto, fecha inválida, clave desconocida, o un `name` que ya existe en ese banco **con otro
tipo**—. **No se guarda ni el producto ni la foto** y **no** se mueve a `procesados/`: corrígelo y vuelve a subirlo. |
| `DUPLICATE_PRODUCT_FILE` | Solo en un **archivo de producto**: declara el mismo banco, `name` y `date` que otro archivo que **esta misma llamada** ya guardó (feature 53). El archivo puede estar bien escrito. **No se guarda nada** de él y **no** se mueve a `procesados/`; el `message` nombra el otro archivo y su carpeta de año. Si son dos productos distintos, corrige el `name` de uno; si es el mismo archivo subido dos veces, bórralo de Drive. |
| `SAME_OPENING_PRODUCT` | Solo en un **archivo de producto**: su `name` no existe en ese banco y la base ya tiene otro producto del mismo banco, el mismo `type` y la misma `openedAt`, vivo o cerrado (feature 70). El archivo puede estar bien escrito. **No se guarda nada** de él y **no** se mueve a `procesados/`; el `message` nombra el producto (o los productos) con el que coincide. Si es el mismo producto con otro nombre, corrige el `"name"` del archivo para que diga el del guardado y vuelve a importar. |
| `DRIVE_CONNECTION_ERROR` | Falló la descarga de **ese** archivo.                                              |
| `INTERNAL_SERVER_ERROR`  | Cualquier otro fallo de ese archivo (mensaje sanitizado).                          |

---

## Lo que una importación deja sin resolver (feature 48)

> **Feature 48 `import-warnings-persistence` (2026-09-18).** Hasta hoy las filas
> que el parser no pudo leer y los descuadres de saldo **solo** viajaban en la
> respuesta de la importación: al cerrar el informe se perdían. Ahora la
> importación los **guarda**, y estas dos rutas son la forma de consultarlos y de
> darlos por revisados. En la ruta y en el código se llaman `warnings`.
>
> **Qué se guarda y cuándo:** solo lo de un archivo que terminó en
> `status: "imported"`, al terminar ese archivo. Un archivo `failed` no deja
> nada, y si el guardado falla, ese archivo sale `failed`, **no** se mueve a
> `procesados/` y no queda nada de él (feature 66). Un archivo sin ninguna de las
> dos cosas no guarda nada.
>
> **Reimportar el mismo archivo no duplica.** Dos son el mismo cuando coinciden
> el archivo del que salen (`bank`, `year`, `name`) y su contenido: el número de
> fila en una fila ilegible; la cuenta, la fecha, la comprobación y los dos
> importes comparados en un descuadre. La reimportación **actualiza** el
> existente y **nunca** devuelve a pendiente uno ya marcado como revisado.
>
> **Nada se recalcula al leer.** `computed` y `fromFile` son los números tal como
> los calculó la comprobación el día que la encontró (ADR-031).
>
> **Feature 54 `unparsed-row-review` (2026-10-02) — cambio visible para el
> frontend.** Una fila que el parser no pudo leer ya se puede dar por revisada,
> con una nota, por
> [`PATCH /api/import/warnings/unparsed-rows/:id`](#patch-apiimportwarningsunparsed-rowsid).
> Cada elemento de `unparsedRows` gana tres campos (`status`, `note`,
> `reviewedAt`). Dos cosas cambian en `GET /api/import/warnings`: la lista
> `unparsedRows` **incluye las filas ya revisadas**, marcadas, y
> `counts.unparsedRows` **ya no es el tamaño de esa lista**: cuenta solo las que
> siguen sin revisar. Los descuadres de saldo no cambian en nada. Reimportar el
> mismo archivo no le quita a una fila ni la marca de revisada, ni la nota, ni la
> fecha de revisión.

### `GET /api/import/warnings`

Sin cuerpo de petición, sin parámetros y sin autenticación nueva. Devuelve
**todas** las filas que el parser no pudo leer, revisadas y sin revisar, y los
descuadres de saldo **que siguen sin revisar**, de lo más reciente a lo más
antiguo (`detectedAt` descendente; a igualdad, id descendente).

**Respuesta 200**

```json
{
  "unparsedRows": [
    {
      "id": 3,
      "file": { "bank": "bankinter", "year": "2026", "name": "movs.xlsx" },
      "row": 42,
      "reason": "importe no interpretable",
      "status": "reviewed",
      "note": "era la fila de totales del pie",
      "reviewedAt": "2026-10-02T09:30:00.000Z",
      "detectedAt": "2026-09-18T10:00:00.000Z"
    }
  ],
  "balanceMismatches": [
    {
      "id": 7,
      "file": { "bank": "bankinter", "year": "2026", "name": "movs.xlsx" },
      "accountId": 3,
      "accountAlias": "bankinter ···0236",
      "accountBank": "bankinter",
      "accountIban": "ES0000000000000000000236",
      "date": "2026-07-21",
      "computed": "-40.00",
      "fromFile": "-20.00",
      "difference": "-20.00",
      "check": "per-line",
      "status": "pending",
      "note": null,
      "detectedAt": "2026-09-18T10:00:00.000Z",
      "lastSeenAt": "2026-09-18T10:00:00.000Z"
    }
  ],
  "counts": { "unparsedRows": 0, "balanceMismatches": 1 }
}
```

> En el ejemplo `counts.unparsedRows` es `0` con una fila en la lista: esa fila
> ya está revisada y el contador solo cuenta las que quedan sin revisar.

`unparsedRows[]` — una fila de un archivo de extracto que el parser no pudo leer:

| Campo | Qué es |
| --- | --- |
| `id` | Identificador de la fila guardada; es el `:id` del `PATCH` de filas de abajo. |
| `file` | De dónde salió: `bank` (el slug de la carpeta), `year` y `name` del archivo. |
| `row` | Número de fila dentro del archivo, 1-based. **Mismo campo y mismo valor** que el `row` de `unparsedRows` en el informe de `POST /api/import`. |
| `reason` | El motivo, en castellano. Mismo campo que en el informe de la importación. |
| `status` | `"pending"` (sin revisar; así nace toda fila) o `"reviewed"` (el humano la dio por revisada). Aquí llegan **las dos**. |
| `note` | La nota que escribió el humano, o `null`. Máximo 500 caracteres. |
| `reviewedAt` | Cuándo la dio por revisada. ISO 8601 UTC. `null` mientras esté `"pending"`, y vuelve a `null` si se le quita la marca. |
| `detectedAt` | Cuándo se guardó por primera vez. ISO 8601 UTC. |

`balanceMismatches[]` — un descuadre de saldo de los que describe
[`POST /api/import`](#post-apiimport):

| Campo | Qué es |
| --- | --- |
| `id` | Identificador del descuadre guardado; es el `:id` del `PATCH` de abajo. |
| `file` | El archivo del que salió: `bank`, `year`, `name`. |
| `accountId` / `accountAlias` | La cuenta del descuadre. El alias se lee de la cuenta **al consultar**, así que si la renombras, aquí sale el nombre nuevo. |
| `accountBank` / `accountIban` | El slug del banco (`Account.bank`) y el IBAN (`Account.iban`) de esa cuenta, leídos también **al consultar** (desde el **2026-10-16**), para que el frontend la nombre como «Banco ···dígitos». |
| `date` | `YYYY-MM-DD` del punto comparado. |
| `computed` | El número que salió del cálculo de la app, string decimal, **congelado**. |
| `fromFile` | El número que traía el archivo, string decimal, **congelado**. |
| `difference` | `computed − fromFile`, con su signo. No se guarda: se calcula al serializar, para que no pueda divergir de sus dos sumandos. |
| `check` | Cuál de las **dos** comprobaciones lo produjo: `"per-line"` o `"statement-balance"` (los mismos dos valores y el mismo significado que en el informe de la importación). |
| `status` | `"pending"` o `"reviewed"`. En un descuadre, aquí **siempre** llega `"pending"`: ver abajo. |
| `note` | La nota que escribió el humano al revisarlo, o `null`. Máximo 500 caracteres. |
| `detectedAt` | Cuándo se guardó por primera vez. ISO 8601 UTC. |
| `lastSeenAt` | La última importación que volvió a producirlo. ISO 8601 UTC. Igual a `detectedAt` si solo se ha visto una vez. |

`counts` — lo que queda **sin revisar** de cada tipo, para pintar un contador sin
recorrer las listas. Los dos números **no se calculan igual**:

- `counts.unparsedRows` es el número de elementos de `unparsedRows` con
  `status: "pending"`. **No es el tamaño de la lista**, que incluye también las
  filas revisadas.
- `counts.balanceMismatches` es el tamaño de la lista `balanceMismatches`, que
  solo trae descuadres sin revisar.

Y lo que hay que saber de las dos listas:

- **Un descuadre marcado como revisado no aparece aquí ni cuenta en `counts`.**
  Es la única forma de que un descuadre salga de esta lista: el sistema **nunca**
  lo quita solo, ni siquiera si una importación posterior ya no lo encuentra.
- **Las filas que el parser no pudo leer salen todas, también las revisadas**
  (feature 54). Una fila revisada sigue en la lista con `status: "reviewed"`, su
  `note` y su `reviewedAt`; lo único que deja de hacer es contar en
  `counts.unparsedRows`. No hay filtro ni parámetro para pedir solo unas u otras:
  se distinguen por `status`. Una fila nunca se borra, ni al revisarla ni después.
- **No pagina.** Devuelve entera cada lista, que se espera corta. No admite
  `page`, `limit` ni filtros. Si un día deja de ser corta, será otra feature y
  este contrato lo dirá. Las filas revisadas no salen nunca de `unparsedRows`,
  así que esa lista solo crece.
- Las dos listas vacías y los dos contadores a `0` significan que no hay nada
  guardado: ni sin revisar ni revisado; nunca llega `undefined`.

**Errores:** ninguno propio. Solo los genéricos de la API.

---

### `PATCH /api/import/warnings/balance-mismatches/:id`

Marca un descuadre guardado como revisado, o lo devuelve a pendiente, y guarda
la nota del humano. **Solo** aplica a los descuadres: una fila que el parser no
pudo leer se revisa por su propia ruta,
[`PATCH /api/import/warnings/unparsed-rows/:id`](#patch-apiimportwarningsunparsed-rowsid).

**Params**
| Campo | Tipo | Reglas |
| --- | --- | --- |
| `id` | number (entero ≥ 1) | El `id` de un descuadre de `balanceMismatches`. |

**Body** (al menos una de las dos; pueden ir juntas en la misma petición)
| Campo | Tipo | Reglas |
| --- | --- | --- |
| `status` | `"reviewed"` \| `"pending"` | Funciona en los **dos** sentidos: dar por revisado y volver atrás. Un clic equivocado no es irreversible. |
| `note` | string (máx. 500) \| null | Texto libre del humano. `null` **borra** la nota; omitirla **conserva** la que hubiera, también al volver a pendiente. |

> Ningún otro campo puede viajar por aquí: los dos importes, la fecha, la cuenta
> y el archivo son el hecho que se encontró y no se tocan. Un body vacío (`{}`) o
> con cualquier otra propiedad (`computed`, `fromFile`…) responde **400
> `VALIDATION_ERROR`** y **no modifica nada**: no se ignora en silencio.

**Respuesta 200** — **el descuadre** serializado, con exactamente la misma forma
que un elemento de `balanceMismatches` en `GET /api/import/warnings` (incluidos
`difference`, `detectedAt` y `lastSeenAt`). Con `status: "reviewed"` esa es la
última vez que lo ves: deja de salir en la consulta. La marca de tiempo de la
revisión se guarda pero **no** se serializa.

**Errores**
| Código HTTP | `code` | Cuándo |
| ----------- | ------------------ | ----------------------------------------------------------------- |
| 400 | `VALIDATION_ERROR` | El body está vacío, trae una propiedad no admitida, un `status` fuera de la enumeración, una `note` de más de 500 caracteres, o el `:id` no es un entero ≥ 1. No se modifica nada. |
| 404 | `NOT_FOUND` | No hay ningún descuadre guardado con ese `id`. |

**Ningún código de error nuevo:** los dos ya están en la tabla de
[Errores](#errores).

---

### `PATCH /api/import/warnings/unparsed-rows/:id`

Feature 54 (2026-10-02). Da por revisada una fila guardada que el parser no pudo
leer, o le quita esa marca, y guarda la nota del humano. Tiene el mismo cuerpo y
los mismos errores que la ruta de los descuadres de arriba. **No crea ningún
movimiento** a partir de la fila y **no borra** la fila.

**Params**
| Campo | Tipo | Reglas |
| --- | --- | --- |
| `id` | number (entero ≥ 1) | El `id` de un elemento de `unparsedRows`. |

**Body** (al menos una de las dos; pueden ir juntas en la misma petición)
| Campo | Tipo | Reglas |
| --- | --- | --- |
| `status` | `"reviewed"` \| `"pending"` | `"reviewed"` da la fila por revisada y apunta en `reviewedAt` el momento de esa petición. `"pending"` le quita la marca y deja `reviewedAt` a `null`. |
| `note` | string (máx. 500) \| null | Texto libre del humano, **opcional**: se puede dar una fila por revisada sin nota. `null` **borra** la nota; omitirla **conserva** la que hubiera, también al quitar la marca. Mandar solo `note` no cambia `status` ni `reviewedAt`. |

> Ningún otro campo puede viajar por aquí: el archivo, el número de fila y el
> motivo son lo que se encontró y no se tocan. Un body vacío (`{}`) o con
> cualquier otra propiedad (`reason`, `row`…) responde **400 `VALIDATION_ERROR`**
> y **no modifica nada**: no se ignora en silencio.

**Respuesta 200** — **la fila** serializada, con exactamente la misma forma que
un elemento de `unparsedRows` en `GET /api/import/warnings`: `id`, `file`, `row`,
`reason`, `status`, `note`, `reviewedAt` y `detectedAt`. A diferencia de un
descuadre, la fila revisada **sigue saliendo** en la consulta, y por eso
`reviewedAt` sí se serializa.

```json
{
  "id": 3,
  "file": { "bank": "bankinter", "year": "2026", "name": "movs.xlsx" },
  "row": 42,
  "reason": "importe no interpretable",
  "status": "reviewed",
  "note": "era la fila de totales del pie",
  "reviewedAt": "2026-10-02T09:30:00.000Z",
  "detectedAt": "2026-09-18T10:00:00.000Z"
}
```

**Errores**
| Código HTTP | `code` | Cuándo |
| ----------- | ------------------ | ----------------------------------------------------------------- |
| 400 | `VALIDATION_ERROR` | El body está vacío, trae una propiedad no admitida, un `status` fuera de la enumeración, una `note` de más de 500 caracteres, o el `:id` no es un entero ≥ 1. No se modifica nada. |
| 404 | `NOT_FOUND` | No hay ninguna fila guardada con ese `id`. |

Tampoco aquí hay ningún código nuevo: los dos ya están en la tabla de
[Errores](#errores).

---

## Qué lee el parser de Bankinter

> **Feature "bankinter-parser" (2026-08-04).** Convierte el `.xlsx` de Bankinter
> en movimientos estructurados. El parser **no toca la base de datos, no deduplica
> y no mueve nada en Drive**: lo que devuelve lo guarda
> [`POST /api/import`](#post-apiimport). Hasta la feature 52 (2026-10-02) este banco
> tenía además una ruta propia, que escribía ese resultado en disco: está en
> [§Rutas retiradas](#rutas-retiradas).

> ⚠️ Breaking change (feature "parser-english", 2026-08-05): los campos del modelo
> del parser pasan de español a inglés (`fechaContable`→`bookingDate`,
> `fechaValor`→`valueDate`, `descripcion`→`description`, `importe`→`amount`,
> `saldo`→`balance`, `divisa`→`currency`, `tipo`→`type` con valores
> `'ingreso'`→`'income'` / `'gasto'`→`'expense'`; a nivel de resultado
> `banco`→`bank`, `cuentaIban`→`accountIban`, `movimientos`→`movements`,
> `noReconocidas`→`unparsedRows`, con `fila`→`row` y `motivo`→`reason`). Aún **NO**
> consumido por el frontend; su feature correspondiente se planifica contra estos
> nombres nuevos. Solo cambian los nombres de campo: el comportamiento del parser
> (columnas, detección de cabecera, interpretación de fechas/importes) no cambia.

> ⚠️ Breaking change (feature "parsed-movement-contract", 2026-08-11): el modelo
> del parser deja de ser de Bankinter y pasa a ser **el contrato común de todos los
> parsers de banco** (`src/lib/parsed-statement.ts`, ADR-013). Tres cambios
> observables: (1) un importe **0** sale como `"neutral"` y ya **no** como
> `"income"` —se alinea con el modelo de la BD—; (2) cada movimiento trae
> **`daySequence`** (posición dentro de su día, `1` = el **más antiguo** del día); y (3)
> `accountIban` y `balance` pueden ser **`null`** cuando el archivo no los trae
> (`null`, nunca `""` ni `0`). Aún **NO** consumido por el frontend. El resto del
> comportamiento del parser de Bankinter no cambia: mismas columnas, misma
> detección de cabecera, misma interpretación de fechas e importes y los mismos
> valores para el mismo archivo.

### Modelo `ParsedMovement` (contrato común de todos los bancos)

Lo devuelve el parser de **cualquier** banco. En Bankinter se llena con sus
columnas reales `Fecha contable | Fecha valor | Descripción | Importe | Saldo |
Divisa`; un banco que no reporte saldo (o IBAN) deja esos campos en `null`.

| Campo         | Tipo                                     | Descripción                                                          |
| ------------- | ---------------------------------------- | -------------------------------------------------------------------- |
| `bookingDate` | string (ISO `YYYY-MM-DD`)                | Fecha contable.                                                      |
| `valueDate`   | string (ISO `YYYY-MM-DD`)                | Fecha valor.                                                         |
| `description` | string                                   | Descripción del movimiento.                                          |
| `amount`      | number                                   | Importe con signo, en euros (negativo = salida).                     |
| `balance`     | number \| `null`                         | Saldo tras el movimiento; `null` = **el archivo no lo trae** (≠ 0).  |
| `currency`    | string                                   | Divisa del movimiento (p. ej. `"EUR"`); `""` si no aparece.          |
| `type`        | `"income"` \| `"expense"` \| `"neutral"` | Derivado del signo del importe; **`0` → `"neutral"`**.               |
| `daySequence` | number                                   | Posición dentro de su `bookingDate`; `1` = el **más antiguo** de ese día, creciendo hacia el más reciente (no es el orden de aparición en el archivo). Solo se numeran los movimientos parseados: una fila de `unparsedRows` no consume número. |

> El resultado completo de un archivo tiene la forma `{ bank: "bankinter",
> accountIban, accountBalance, movements: ParsedMovement[], unparsedRows: { row,
> reason }[] }`, con `accountIban` a `null` cuando el archivo no lo trae (nunca `""`),
> y es lo que recibe el importador de `POST /api/import`. De dónde sale ese
> `accountIban` es
> conocimiento de cada banco: Bankinter lo trae en el preámbulo de su `.xlsx`; en
> MyInvestor lo escribe el humano **una vez**, como línea `iban;<IBAN>` encima de la
> cabecera del `.csv` (feature 12). Ningún parser lo infiere de un concepto con
> forma de IBAN. **Desde la feature 21 (2026-08-18) ese `accountIban` sale siempre
> normalizado —sin espacios y en mayúsculas— y validado —forma, longitud del país y
> dígito de control mod-97—: si la línea está y lo que lleva al lado no es un IBAN,
> el archivo se rechaza entero con `INVALID_IBAN` (ADR-021); si no está o está
> vacía, sigue siendo `null` como siempre.** `amount` y `balance` se interpretan tanto
> desde el número nativo del Excel como desde texto español (coma decimal / punto
> de miles, `1.234,56` → `1234.56`). **No** se deduplica: dos filas idénticas
> aparecen las dos. Una fila no interpretable (fecha, importe o saldo ilegibles) va
> a `unparsedRows` (con su nº de fila en `row` y el motivo en `reason`), sin perderse.

#### Los dos «saldos» del contrato, que NO son el mismo dato

> Añadido por la feature 16 (`statement-balance`, 2026-08-16). Campo nuevo en el
> contrato común: `accountBalance`. Aún **NO** consumido por el frontend.

| Campo del resultado | Qué es | Quién lo trae hoy |
| --- | --- | --- |
| `accountBalance` (nivel **extracto**) | Saldo **de la cuenta** en la fecha del extracto. Un solo valor por archivo | MyInvestor y N26, de la línea de preámbulo `saldo;<importe>` que escribe el humano; **Openbank, de la fila `Saldo:` de su propio preámbulo**. Bankinter, Revolut y BBVA: `null` |
| `balance` (dentro de cada **movimiento**) | Saldo **tras esa línea**. Uno por movimiento | Bankinter, de su columna `Saldo`; **Openbank, de su quinta columna** (desde la feature 31, que revierte la decisión de la F19 de leerlo y tirarlo; ver ADR-028), **Revolut, de su columna `Saldo`** (feature 46), y **BBVA, de su columna `Disponible`** (feature 75). MyInvestor, N26 y Trade Republic: `null` siempre, porque el archivo no lo trae (ADR-013) |

Son **dos datos distintos y no comparten campo ni nombre**: sumarlos o usar uno
como sustituto del otro es un error. `accountBalance` es `number | null`, con
`null` = «el archivo no trae esa línea» (nunca `0`, que es un saldo real) y se
emite **tal cual está escrito** —no se calcula, no se acumula desde los importes y
no se cuadra contra ellos—.

> ⏩ **«…y no se persiste: esta feature es parser y volcado» dejó de ser cierto con
> la feature 31** (2026-08-25). El importador guarda ese `accountBalance` **una
> sola vez por cuenta**, como `Account.balanceAnchor` + `balanceAnchorDate` (el
> ancla), y a partir de ahí el `balance` de la cuenta se calcula desde él. Un
> extracto posterior **no** lo reescribe. Sigue sin cuadrarse contra los importes:
> comparar el saldo calculado con el del archivo es otra feature (ver ADR-028).

---

## Qué lee el parser de MyInvestor

> **Feature "myinvestor-statement" (2026-08-11, ADR-014).** Convierte el
> **extracto CSV de la cuenta corriente** de MyInvestor en movimientos
> estructurados. El parser **no toca la base de datos, no deduplica y no mueve nada
> en Drive**: lo que devuelve lo guarda [`POST /api/import`](#post-apiimport).
> Devuelve el **mismo contrato** `ParsedMovement` / `ParsedStatement` que Bankinter
> (ver §Modelo `ParsedMovement` más arriba): el módulo del banco no declara su
> propia forma de movimiento. La ruta propia que tuvo este banco hasta la feature
> 52 está en [§Rutas retiradas](#rutas-retiradas).

> 📌 **Dos datos que este banco NO aporta y que salen como `null` explícito**
> (nunca `0`, nunca `""` y **sin ningún campo aparte que lo anuncie** —ADR-013
> descartó `providesBalance`):
>
> - `balance` en **todos** los movimientos: el extracto no trae columna de saldo, y
>   el parser **no lo calcula ni lo acumula**. Consecuencia para la importación:
>   ~~el saldo de esta cuenta se obtiene sumando desde `Account.initialBalance`, así
>   que `initialBalance` es su único ancla~~ → **actualizado por la feature 31
>   (2026-08-25)**: el ancla de esta cuenta sale del `accountBalance` del preámbulo
>   (la línea `saldo;<importe>` que escribe el humano) y se guarda en
>   `Account.balanceAnchor` con su fecha; el saldo se calcula desde ahí.
>   `initialBalance` solo actúa si esa línea no se escribió nunca (ver ADR-028).
> - ~~`accountIban` en el resultado~~ → **actualizado por la feature 12
>   (2026-08-12)**: el banco sigue sin aportarlo, pero **el humano lo escribe a
>   mano, una sola vez**, como línea de preámbulo `iban;ES30…` **encima** de la fila
>   de cabecera. El parser lee **esa línea etiquetada y solo esa** (primera celda
>   `iban`, sin distinguir mayúsculas ni espacios; el valor es la segunda celda) y
>   emite su valor como `accountIban`. Sigue sin deducirse del nombre del archivo,
>   de la carpeta ni de un concepto con forma de IBAN. Si la línea falta, está vacía
>   o va por debajo de la cabecera, `accountIban` es `null`. Con ella, la cuenta se
>   crea sola al importar y ya no hace falta darla de alta a mano.

> 💶 **El saldo de la cuenta: segunda línea de preámbulo etiquetada** (feature 16,
> 2026-08-16). Igual que el IBAN, el banco no lo exporta y **lo escribe el humano a
> mano**, como línea `saldo;<importe>` **encima** de la fila de cabecera, junto a la
> del `iban;`. El parser lee **esa línea etiquetada y solo esa** (primera celda
> `saldo`, **sin distinguir mayúsculas ni acentos**; el valor es la segunda celda) y
> emite `accountBalance`. Reglas:
>
> - El importe se interpreta con **el mismo normalizador que la columna `Importe`**
>   de este banco: coma decimal española, punto de miles y signo (`1.234,56` →
>   `1234.56`).
> - **Si la línea falta o viene vacía, `accountBalance` es `null` y no pasa nada**:
>   el extracto se parsea igual, como con el IBAN. Su ausencia no es un fallo.
> - Si la línea **está** pero el importe no es interpretable (`saldo;abc`), no se
>   descarta en silencio: va a `unparsedRows` con su nº de línea y el motivo
>   «saldo de la cuenta no interpretable», y el resto del archivo se parsea igual.
>   Un archivo solo se rechaza entero por su **codificación** (F17) o por no tener
>   cabecera reconocible.
> - Si la etiqueta aparece **dos veces**, gana la **primera** (misma regla que el
>   IBAN desde la F12).
> - La fila `Saldo` que algunos exports llevan **al final** del archivo **NO** se
>   lee: hay **una sola forma** de escribir este dato, la del preámbulo. Debajo de
>   la cabecera esa fila es data y se trata como cualquier fila ilegible.
> - `accountBalance` **no es** el `balance` de cada movimiento (ver §Los dos
>   «saldos» del contrato).

> 🔴 **El extracto DEBE estar guardado en UTF-8** (feature
> "statement-encoding-guard", 2026-08-15). El fichero se descodifica en UTF-8
> **estricto**: si sus bytes no son UTF-8 válido —lo que hace el Bloc de notas o
> Excel en modo ANSI cuando editas el fichero para añadir la línea `iban;`— el
> extracto **entero** se rechaza como fallo de ese archivo (`NOT_UTF8`), con el
> byte y la línea del problema y la instrucción de volver a guardarlo. No se
> rechazan «solo las filas afectadas» y **no** se descodifica cp1252: la
> codificación es una propiedad del fichero completo, y aceptar la mitad buena
> dejaría entrar un extracto que parece completo y no lo es. El BOM inicial sigue
> siendo válido y tolerado.

Columnas reales del extracto (`;` como separador, UTF-8, BOM tolerado), mapeadas
**por nombre** de cabecera y no por posición:
`Fecha de operación | Fecha de valor | Concepto | Importe | Divisa` →
`bookingDate | valueDate | description | amount | currency`. Los importes se
interpretan aunque mezclen separador de miles dentro del mismo archivo
(`-60`, `-9,49`, `-4200`, `-31.000`, `12.345,67`). **No** se deduplica. Una línea no
interpretable va a `unparsedRows` (`{ row, reason }`, con `row` 1-based contando la
cabecera) sin detener el resto, y **no consume `daySequence`**.

### Productos de inversión: la segunda entrada del mismo banco

> **Feature "myinvestor-products" (2026-08-12, ADR-016).** El mismo banco aporta
> además **archivos `.json` de producto de inversión escritos a mano** por el
> humano (fondos, ETF, cartera automatizada y depósitos), uno por producto y por
> foto. Se distinguen del extracto **por la extensión** (`.csv` → extracto,
> `.json` → producto) y el banco sigue saliendo de la carpeta. Desde la feature 29
> `POST /api/import` los guarda (ver §Importación, «Archivos de producto»).
>
> El **formato del archivo** (plantillas, tabla de campos, reglas de números y
> fechas) es `docs/myinvestor-product-files.md`, no este contrato.

Modelo de un producto parseado, tal como lo devuelve el parser:

```json
{
  "bank": "myinvestor",
  "file": "mi-fondo-2026-08-31.json",
  "type": "fund",
  "name": "Mi Fondo de Ejemplo",
  "date": "2026-08-31",
  "currency": "EUR",
  "openedAt": "2025-01-15",
  "closedAt": null,
  "valuation": {
    "invested": 800,
    "marketValue": 947.25,
    "gain": 147.25,
    "gainPercent": 18.41,
    "uninvestedCash": null
  },
  "depositTerms": null
}
```

| Campo | Tipo | Notas |
| --- | --- | --- |
| `bank` | `string` | siempre `"myinvestor"`; sale de la carpeta, nunca del contenido |
| `file` | `string` | **procedencia**: el nombre del archivo de origen. No decide ni el nombre ni la fecha |
| `type` | `string` | `fund` \| `etf` \| `managed_portfolio` \| `deposit` |
| `name` | `string` | identidad del producto, escrita dentro del archivo |
| `date` | `string` | ISO `YYYY-MM-DD`: la fecha de la foto (del apunte, en un depósito) |
| `currency` | `string` | `"EUR"` si el archivo no la trae |
| `openedAt` | `string` | ISO; **obligatorio en los cuatro tipos** (feature 15). Nunca `null`: un archivo sin él es un archivo **fallido**, no un producto con hueco |
| `closedAt` | `string \| null` | ISO; `null` = vivo. **Dejar de escribir un producto NO lo cierra** |
| `valuation` | objeto \| `null` | `null` en `deposit` |
| `depositTerms` | objeto \| `null` | `null` en los otros tres tipos |

`valuation` (los productos que fluctúan): `invested`, `marketValue`, `gain`,
`gainPercent` (**porcentaje** con signo: `7.01` es 7,01 %) y `uninvestedCash`
(`number | null`, **aparte** de `marketValue` y **nunca sumado** dentro de él ni de
ningún total).

`depositTerms` (solo `deposit`): `principal`, `interestRate` (la **única** TAE, la
que se aplica, en porcentaje), `expectedGain` y `maturityDate` (ISO).

Todos los importes son **números**, emitidos **tal cual se escribieron**: sin
redondear, sin fijar decimales y sin recalcular nada. Si los valores de un archivo no
cuadran entre ellos, salen como están: el parser **no calcula**.

---

## Qué lee el parser de N26

> **Feature "n26-statement" (2026-08-17).** Convierte el **extracto `.csv` de la
> cuenta de N26** en movimientos estructurados. El parser **no toca la base de
> datos, no deduplica y no mueve nada en Drive**: lo que devuelve lo guarda
> [`POST /api/import`](#post-apiimport). Devuelve el **mismo contrato**
> `ParsedMovement` / `ParsedStatement` que los otros dos bancos (ver §Modelo
> `ParsedMovement`): el módulo del banco no declara su propia forma de movimiento.
> La ruta propia que tuvo este banco hasta la feature 52 está en
> [§Rutas retiradas](#rutas-retiradas).

**Qué tiene de distinto este fichero** (y por qué tiene su propio lector, en
`src/modules/n26/n26.csv.ts`):

- **Separador coma y campos entrecomillados**, con comas **dentro** de las
  comillas. Se lee como CSV de verdad (comillas, `""` como comilla literal y
  saltos de línea dentro de un campo); partir la línea por `,` cortaría filas.
- **Fechas ya en ISO `AAAA-MM-DD`**: no se convierten. Se valida que el día
  exista (`2026-02-31` no se «arregla», se reporta).
- **Importes con punto decimal y el signo dentro** (`-3.40`). La columna del
  banco se lee **estricta**: cualquier otra forma va a `unparsedRows` en vez de
  adivinarse.
- **11 columnas**, mapeadas **por nombre** de cabecera y no por posición. Las que
  no tienen sitio en el contrato (IBAN de la contraparte, alias de la cuenta,
  importe/divisa de origen y tipo de cambio) **no se inventan como campos
  nuevos**: se quedan en el fichero.
- **La divisa del movimiento sale de la cabecera** de la columna de importes,
  que la declara una sola vez (`Amount (EUR)` → `"EUR"`), nunca fila a fila.

> 🧩 **El concepto se COMPONE: este banco no exporta ninguna columna de concepto.**
> `description` = **contraparte** + (`" - "` + **referencia libre**, si está
> escrita y no repite a la contraparte). Si no hay contraparte, manda la
> referencia; si no hay ninguna de las dos, se usa el **tipo de apunte** del
> banco, que siempre viene relleno. Un movimiento **nunca** sale con el concepto
> vacío, y una fila en la que no se pueda componer ninguno se **reporta** en
> `unparsedRows` en lugar de recibir un nombre inventado.

> 📌 **Dos datos que este banco NO aporta y que salen como `null` explícito**
> (nunca `0`, nunca `""`):
>
> - `balance` en **todos** los movimientos: no hay columna de saldo y el parser
>   **no lo calcula ni lo acumula**.
> - `accountIban`: el fichero trae el IBAN **de la contraparte**, que no es el de
>   la cuenta y **nunca** se confunde con él. El de la cuenta lo escribe el humano
>   **una vez**, como línea de preámbulo `iban;ES…` **encima** de la cabecera,
>   igual que en MyInvestor. Sin esa línea, la importación se apoya en el camino
>   que ya existe: la **única** cuenta registrada de ese banco, o
>   `MISSING_ACCOUNT_DATA` si hay cero o varias.

> 💶 **El saldo de la cuenta**, `accountBalance`, sale de la segunda línea de
> preámbulo, `saldo;<importe>`, con las mismas reglas que en MyInvestor: etiqueta
> sin distinguir mayúsculas ni acentos, separadores de relleno finales inocuos,
> **ausente o vacía → `null` y el fichero se parsea igual**, presente pero
> ilegible → `unparsedRows` con su nº de línea y su motivo, repetida → gana la
> primera, y **solo por encima de la cabecera** (debajo es data).
>
> 🔴 **Las dos líneas de preámbulo se escriben con `;` aunque este fichero separe
> por comas** (decisión del leader, feature 18): una sola forma de escribirlas en
> todo el proyecto y una línea que se distingue a simple vista de las del banco.
> Escrita con la coma del fichero también se entiende, pero la forma documentada
> es la del `;` (ver `docs/dar-de-alta-un-banco.md`).
>
> El **importe de esa línea** admite las dos escrituras —`1.500,00` (española) y
> `1500.00` (la del fichero)— porque esa línea **la escribe el humano**, no el
> banco. La columna de importes del banco, no: ahí solo vale el punto decimal.

> 🔴 **El extracto DEBE estar guardado en UTF-8** (feature
> "statement-encoding-guard"): se descodifica con `decodeUtf8Strict` y un byte que
> no sea UTF-8 válido **rechaza el fichero entero** (`NOT_UTF8`). La muestra de hoy
> es ASCII puro, pero en cuanto un comercio traiga una tilde el problema es el
> mismo. El BOM inicial es válido y se tolera.

Otras reglas, idénticas a las de los demás bancos: **no** se deduplica (dos filas
idénticas salen las dos), las líneas en blanco se ignoran, una fila no
interpretable va a `unparsedRows` (`{ row, reason }`, `row` 1-based contando la
cabecera) sin detener el resto y **sin consumir `daySequence`**, y `daySequence`
se numera con `1` = el **más antiguo** del día (este banco exporta de más antiguo
a más reciente).

---

## Qué lee el parser de Openbank

> **Feature "openbank-statement" (2026-08-19).** Convierte el **extracto de la
> cuenta de Openbank** en movimientos estructurados. El parser **no toca la base de
> datos, no deduplica y no mueve nada en Drive**: lo que devuelve lo guarda
> [`POST /api/import`](#post-apiimport). Devuelve el **mismo contrato**
> `ParsedMovement` / `ParsedStatement` que los otros tres bancos (ver §Modelo
> `ParsedMovement`). La ruta propia que tuvo este banco hasta la feature 52 está en
> [§Rutas retiradas](#rutas-retiradas).

**Qué tiene de distinto este fichero** (y por qué tiene su propio lector, en
`src/modules/openbank/openbank.html.ts`):

- 🔴 **Se llama `.xls` y NO es un Excel: por dentro es una página HTML** con una
  sola `<table>`. `exceljs` no puede abrirlo (no hay ZIP ni OOXML) y este parser
  **no lo intenta**. La tabla se lee con código propio y **sin ninguna
  dependencia nueva** (decisión del humano: `cheerio` descartado). La extensión
  `.xls` solo dice **qué parser aplica**; lo que hay dentro es asunto del parser.
- 🔴 **Llega en cp1252 porque lo emite así el banco**, y lo **declara** en su
  `<meta http-equiv="Content-Type" … charset=iso-8859-1 />`. Se descodifica con
  `decodeCp1252Strict`; el humano **no convierte nada**. Si el fichero deja de
  declarar esa codificación, se **rechaza entero** con `UNEXPECTED_ENCODING`
  (ver §Errores y ADR-022).
- 🔴 **Y si declara una codificación pero sus bytes son de otra, también se
  rechaza entero, con el mismo código y un motivo que dice qué hacer** (feature
  22, ADR-023). Es lo que pasa al abrir el fichero con un editor moderno y darle a
  guardar: lo reescribe en UTF-8 y deja el `<meta>` diciendo `iso-8859-1`. Se
  detecta porque unos bytes que son **UTF-8 válido con secuencias multibyte** no
  los puede haber escrito un cp1252 con acentos; nada se adivina y nada se repara.
  Si además el fichero ya trae `U+FFFD`, los acentos están **perdidos** y el motivo
  manda a **volver a descargarlo del banco**. Antes de la feature 22 este caso
  salía como `VALIDATION_ERROR` diciendo que el archivo no era un extracto de este
  banco, que era **falso**.
- **Cada `<tr>` trae diez celdas**: cinco separadores decorativos vacíos
  alternados con las cinco que llevan contenido. Una fila de movimiento es la que
  está **después de la cabecera** y tiene **exactamente cinco celdas con algo**;
  las filas de solo separadores son decoración y no se reportan.
- **Fechas `DD/MM/AAAA` e importes con punto de miles y coma decimal**
  (`-2.615,08`), como en MyInvestor — pero **el código no se comparte**: el
  formato de este banco vive en su módulo (`openbank.format.ts`).
- **Entra el histórico entero**: el fichero real trae **dos años y 200
  movimientos** y entran los 200. No se recorta por fecha ni se limita al mes.
- **El orden del fichero es de más reciente a más antiguo**, así que
  `daySequence` se numera con `1` = el **más antiguo** del día, como en todos los
  demás bancos (lo hace el helper compartido).

> 💶 **El saldo de la cuenta lo trae el propio fichero: aquí el humano NO escribe
> ninguna línea `saldo;…`.** `accountBalance` sale de la fila `Saldo:` del
> preámbulo, descartando la divisa pegada al número (`1.234,56 EUR` → `1234.56`).
> Si esa fila no está → `null` y el fichero se parsea igual; si está y el número
> no se entiende → `unparsedRows` con su nº de fila y su motivo. Es el mismo campo
> de la feature 16, **no** el saldo por movimiento.

> 📌 **El saldo TRAS CADA MOVIMIENTO existe en este fichero y SÍ se guarda**
> (⛔ ~~«se lee y se descarta»~~ — **revertido por la feature 31**, 2026-08-25).
> Openbank es el **único** de los seis bancos que lo reporta (quinta columna de
> cada fila). Se **lee** —una fila cuya quinta celda no es un importe no es una
> fila de esta tabla— y desde la F31 se **emite** en `balance`, como en Bankinter.
> Lo que se revierte es la decisión de producto de la F19 (del 2026-08-17) de
> tirarlo; **el ADR-013 sigue en pie** —un dato que el fichero no trae es `null`, y
> este fichero SÍ lo trae— y el porqué está en el **ADR-028**. 🔴 Si vas a
> «restaurar» el `null` porque algún texto viejo diga que se descarta: no lo hagas,
> es la columna de la que sale el ancla de este banco.

> 📌 **La divisa de cada movimiento sale vacía** (`""`). El fichero **no tiene
> columna de divisa**: la única que aparece es la que acompaña al saldo del
> preámbulo, y **no se propaga** a los movimientos. Es todo en euros, pero el dato
> no está en el fichero y no se inventa (decisión del humano).

> 📌 **El IBAN lo escribe el humano UNA SOLA VEZ, en un comentario HTML de la
> primera línea:**
>
> ```html
> <!-- iban;ES9121000418450200051332 -->
> ```
>
> Se lee **solo** de un comentario **anterior a `<table>`** y gana el primero;
> con `:` en lugar de `;` no se lee (una sola forma documentada, feature 21). El
> número de cuenta que el fichero imprime en su preámbulo es un **CCC** y el
> backend **nunca** deriva de él un IBAN, aunque el cálculo sea exacto. Sin esa
> línea, `accountIban` es `null` y la importación se apoya en el camino que ya
> existe: la **única** cuenta registrada de ese banco, o `MISSING_ACCOUNT_DATA`.
> El IBAN escrito se **normaliza y se valida** como en todos los bancos
> (`INVALID_IBAN` rechaza el fichero entero).

> 🤫 **Las demás filas del preámbulo se ignoran en silencio**: fecha de descarga,
> número de cuenta, descripción del producto y titular. **No** aparecen en
> `unparsedRows`: ese campo señala lo que hay que mirar, y cuatro avisos fijos en
> cada fichero lo inutilizarían.

Otras reglas, idénticas a las de los demás bancos: **no** se deduplica (dos filas
idénticas salen las dos), el concepto se emite **entero y sin trocear**, y una
fila con forma de movimiento que no se entiende va a `unparsedRows`
(`{ row, reason }`, con `row` = **nº de `<tr>` del documento**, 1-based, contando
las decorativas) sin detener el resto y **sin consumir `daySequence`**. Un
fichero sin cabecera reconocible se rechaza entero con `VALIDATION_ERROR`.

---

## Qué lee el parser de Revolut

> **Feature "revolut-statement" (2026-09-15).** Convierte el **extracto `.csv` de
> la cuenta de Revolut** en movimientos estructurados. El parser **no toca la base
> de datos, no deduplica y no mueve nada en Drive**: lo que devuelve lo guarda
> [`POST /api/import`](#post-apiimport). Devuelve el **mismo contrato**
> `ParsedMovement` / `ParsedStatement` que los demás bancos (ver §Modelo
> `ParsedMovement`). Desde esta feature el banco está en el registro de
> `src/app.ts`, así que `POST /api/import` **importa** sus `.csv` en vez de
> reportarlos como `skipped`. La ruta propia que tuvo este banco hasta la feature
> 52 está en [§Rutas retiradas](#rutas-retiradas).

**Qué tiene este fichero** (y por qué tiene su propio lector, en
`src/modules/revolut/revolut.csv.ts`):

- **Separador coma.** La muestra no trae comillas, pero se lee como **CSV de
  verdad** (comillas, `""` como comilla literal y saltos de línea dentro de un
  campo): una descripción con una coma dentro no parte la fila.
- **Diez columnas**, mapeadas **por nombre** de cabecera y no por posición. Se
  leen siete: las dos fechas; `Descripción` para el concepto; `Importe` para la
  cantidad; la divisa; el estado —columna titulada `State`, en inglés, tal cual
  la escribe el banco—, y `Saldo`. Si falta alguna de esas siete, el fichero se
  rechaza entero (`VALIDATION_ERROR`).
- **Fechas con hora** (`AAAA-MM-DD HH:MM:SS`). `bookingDate` es el **día** de
  `Fecha de finalización` y `valueDate` el **día** de `Fecha de inicio`; **la hora
  se descarta** y no se aplica zona horaria. Se valida que el día y la hora
  existan; si no, la fila va a `unparsedRows`.
- **Importes con punto decimal y el signo dentro** (`-42.40`, `1000.00`), leídos
  **estrictos**. El tipo ingreso/gasto/neutral sale del signo.
- **`Comisión` no se lee** ni se suma al importe.
- **`Tipo` y `Producto` no se leen.** `Divisa` va a `currency`.

> 🚦 **Cada fila se decide primero por su `State`:**
>
> - `COMPLETADO` → movimiento.
> - `DEVUELTO` → **no** produce movimiento y **no** va a `unparsedRows`: no es una
>   fila rota, es una operación devuelta, sin fecha de finalización ni saldo.
> - **Cualquier otro estado** (p. ej. un pendiente) → `unparsedRows` con su nº de
>   línea y el motivo `estado no importable ('<ESTADO>'): solo entra COMPLETADO`.
>   No entra como firme ni se pierde callado.

> 💶 **El saldo va en cada línea y se emite en `balance`.** El importador lo guarda
> en `balanceAfter` y, si la cuenta no está anclada, la ancla con la línea más
> reciente (ADR-028). `accountBalance` es **siempre `null`**: aquí **no se lee**
> ninguna línea `saldo;`, porque el archivo ya trae el saldo. Un `Saldo` **vacío**
> en una fila `COMPLETADO` sale como `balance: null`; uno escrito que no sea un
> número va a `unparsedRows`.
>
> El fichero viene ordenado por `Fecha de finalización`, del **más antiguo** al
> más reciente, así que `daySequence` se numera con `1` = el **más antiguo** del
> día en el orden del propio fichero.

> 📌 **El IBAN lo escribe el humano UNA SOLA VEZ**, como línea `iban;ES…` **encima**
> de la cabecera, con `;` aunque el fichero separe por comas (con la coma del
> fichero también se entiende; con `:` no). Se **normaliza y se valida** como en
> todos los bancos (`INVALID_IBAN` rechaza el fichero entero). Es **opcional**: sin
> ella, `accountIban` es `null` y la importación se apoya en el camino que ya
> existe: la **única** cuenta registrada de ese banco, o `MISSING_ACCOUNT_DATA` si
> hay cero o varias.

> 🔴 **El extracto DEBE estar en UTF-8**: se descodifica con `decodeUtf8Strict` y un
> byte que no sea UTF-8 válido **rechaza el fichero entero** (`NOT_UTF8`). El BOM
> inicial se tolera.

Otras reglas, idénticas a las de los demás bancos: **no** se deduplica (dos filas
idénticas salen las dos), las líneas en blanco se ignoran, y una fila no
interpretable va a `unparsedRows` (`{ row, reason }`, `row` 1-based contando la
línea del IBAN y la cabecera) sin detener el resto y **sin consumir
`daySequence`**.

---

## Qué lee el parser de BBVA

> **Feature "bbva-statement" (2026-12-16).** Convierte el **extracto `.xlsx` de la
> cuenta de BBVA**, tal cual lo descarga el humano, en movimientos estructurados. El
> parser **no toca la base de datos, no deduplica y no mueve nada en Drive**: lo que
> devuelve lo guarda [`POST /api/import`](#post-apiimport). Devuelve el **mismo
> contrato** `ParsedMovement` / `ParsedStatement` que los demás bancos (ver §Modelo
> `ParsedMovement`). El banco está en el registro de `src/app.ts` con la extensión
> `.xlsx`, así que `POST /api/import` **importa** sus archivos en vez de reportarlos
> como `skipped`. No tiene ruta propia.

**Qué tiene este fichero** (leído con exceljs, con su propio código en
`src/modules/bbva/bbva.statement.parser.ts`):

- **Una hoja** con una imagen y dos líneas encima de la tabla (un título y la fecha
  en que se generó el informe). **No se leen.**
- **La cabecera se busca por nombre**, no por posición. En el archivo del banco
  está en la fila 5 y empieza en la columna B, con nueve columnas:
  `F.Valor | Fecha | Concepto | Movimiento | Importe | Divisa | Disponible | Divisa | Observaciones`.
  Se leen siete; si falta alguna de las siete, el fichero se **rechaza entero**
  (`VALIDATION_ERROR`, con un mensaje que nombra BBVA y las columnas que faltan).
  Un archivo que no se puede abrir como `.xlsx`, o sin esa cabecera, también se
  rechaza entero con `VALIDATION_ERROR`.

| Campo de `ParsedMovement` | De dónde sale |
| --- | --- |
| `bookingDate` | `Fecha`, texto `dd/mm/aaaa` → `AAAA-MM-DD` |
| `valueDate` | `F.Valor`, texto `dd/mm/aaaa` → `AAAA-MM-DD` (en el archivo va **antes** que `Fecha`) |
| `description` | `Concepto` + un espacio + `Movimiento`, cada uno sin espacios al principio ni al final. Si uno está vacío, queda solo el otro; si los dos lo están, `""` y el movimiento entra igual |
| `amount` | `Importe`, número con su signo |
| `type` | del signo de `Importe` (`0` → `neutral`) |
| `currency` | la **primera** `Divisa`, la que sigue a `Importe` |
| `balance` | `Disponible`: el saldo tras esa línea |

- **No se leen** `Observaciones` ni la segunda `Divisa` (la del saldo).
- **Las fechas solo se aceptan como texto `dd/mm/aaaa`** y comprobando que el día
  existe; **el importe y el saldo, solo como número**, que es como los escribe el
  banco. Cualquier otra cosa no se adivina: la fila va a `unparsedRows` con su nº
  de fila de la hoja (`row`, 1-based) y el motivo, y las demás entran. Las filas
  vacías se saltan.
- **`accountIban` es siempre `null`**: el archivo no trae IBAN y no se escribe nada
  en él. La importación usa la **única** cuenta registrada de BBVA, o
  `MISSING_ACCOUNT_DATA` sin importar nada si hay cero o varias.
- **`accountBalance` es siempre `null`**: el saldo va en cada línea (`balance`), y
  con él el importador ancla la cuenta si no lo estaba (ADR-028).
- El fichero va del **más reciente** al más antiguo, así que `daySequence` se
  numera con `1` = el **último** del día en el fichero (el más antiguo).

> 🔴 **El día más antiguo del archivo tiene que venir entero.** Si el archivo
> empieza a mitad de un día y otro archivo trae ese día completo, los movimientos
> de ese día que están en los dos se guardan **dos veces**: su `daySequence` no
> coincide y no se reconocen como ya guardados. Comprobado el 2026-12-16 con datos
> inventados en una base desechable. El día más reciente sí puede venir a medias.
> Qué hace el humano al descargarlo: `docs/archivos-por-banco.md`.

Otras reglas, idénticas a las de los demás bancos: **no** se deduplica (dos filas
idénticas salen las dos) y una fila no interpretable **no consume `daySequence`**.

---

## Qué lee el parser de Trade Republic

> **Feature "trade-republic-product-file" (2026-08-19, ADR-024).** Este banco es el
> **único que entra sin parser de lo que emite el banco**: su extracto es un `.pdf`
> cuya tabla no sobrevive a la extracción de texto y la cuenta tiene uno o dos apuntes
> al mes, así que **no se abre nunca**. Lo que se lee es un **`.json` de cuenta
> remunerada que el humano escribe a mano cada mes**, igual que los productos de
> MyInvestor. Desde la feature 26 `POST /api/import` guarda ese `.json` (ver
> §Importación, «Archivos de producto»); el `.pdf` que sigue bajando a esa carpeta
> **no lo lee ningún parser**. La ruta propia que tuvo este banco hasta la feature
> 52 está en [§Rutas retiradas](#rutas-retiradas).
>
> El **formato del archivo** (plantilla, tabla de campos, el cuadre aritmético y las
> reglas de escritura) es `docs/trade-republic-product-files.md`, no este contrato.
>
> ⚠️ **Provisional por decisión del humano:** el día que esa cuenta tenga movimientos
> de verdad se escribe el parser del PDF y esta vía desaparece.

Modelo de una cuenta parseada, tal como la devuelve el parser (**valores inventados**):

```json
{
  "bank": "trade-republic",
  "file": "cuenta-remunerada-2026-08-31.json",
  "type": "savings_account",
  "name": "Cuenta Sintetica Remunerada",
  "date": "2026-08-31",
  "openedAt": "2025-03-10",
  "currency": "EUR",
  "openingBalance": 4000,
  "moneyIn": 500,
  "moneyOut": 120,
  "balance": 4386.4,
  "interest": 6.4,
  "closedAt": null
}
```

| Campo | Tipo | Notas |
| --- | --- | --- |
| `bank` | `string` | siempre `"trade-republic"`; sale de la carpeta, nunca del contenido |
| `file` | `string` | **procedencia**: el nombre del archivo de origen. No decide ni el nombre ni la fecha |
| `type` | `string` | **único valor admitido** `savings_account` |
| `name` | `string` | identidad de la cuenta, escrita dentro del archivo |
| `date` | `string` | ISO `YYYY-MM-DD`: el día del abono de intereses (la foto del mes) |
| `openedAt` | `string` | ISO; **obligatorio**. Nunca `null`: un archivo sin él es un archivo **fallido** |
| `currency` | `string` | `"EUR"` si el archivo no la trae |
| `openingBalance` | `number` | saldo inicial del mes |
| `moneyIn` | `number` | lo que entró en el mes **sin contar los intereses** (van aparte en `interest`) |
| `moneyOut` | `number` | lo que salió en el mes |
| `balance` | `number` | saldo final, justo después del abono |
| `interest` | `number` | intereses abonados ese día |
| `closedAt` | `string \| null` | ISO; `null` = viva. **Dejar de subir el archivo NO la cierra** |

Todos los importes son **números**, emitidos **tal cual se escribieron**: sin redondear,
sin fijar decimales y sin recalcular nada. **Pero sí se comprueban entre ellos:**

```
openingBalance + moneyIn − moneyOut + interest = balance
```

Si no cuadra, **el archivo de ese mes se RECHAZA** (sale `failed` en el informe de
`POST /api/import`, con `VALIDATION_ERROR`) y el motivo dice
la desviación con signo, el saldo esperado frente al escrito y los cinco importes. La
comparación se hace en **céntimos enteros** con **1 céntimo de tolerancia**, y **no se
evalúa** cuando falta alguno de los cinco importes o alguno es inválido: ese archivo ya
se rechaza por su campo, sin un descuadre encima.

Este banco **no** está en el registro de parsers de **extracto** que recibe el
importador (`POST /api/import`): no tiene extracto que importar. **Sí** está en el
de **archivos de producto**, leyendo solo su `.json` (feature 26).

---

## Endpoints de operación (no de dominio)

Para monitorización; el frontend no los consume.

| Método | Ruta            | Descripción                                       |
| ------ | --------------- | ------------------------------------------------- |
| `GET`  | `/health`       | Liveness (el proceso responde).                   |
| `GET`  | `/health/db`    | Readiness (la base de datos responde).            |
| `GET`  | `/health/drive` | Readiness (Google Drive responde).                |

### `GET /health/drive`

Comprobación bajo demanda de la conexión con Google Drive. No lleva prefijo
`/api` (es un endpoint de operación). Es idempotente y **no tumba la app** si
Drive no responde.

**Respuesta 200** — Drive es alcanzable.
```json
{ "status": "ok", "drive": "up" }
```

**Respuesta 503** — Drive no es alcanzable (token caducado, API deshabilitada,
scope insuficiente, red, etc.).
```json
{ "status": "error", "drive": "down" }
```

> La cuenta de Drive conectada (`emailAddress`) **no** se incluye en el cuerpo:
> el endpoint no tiene autenticación y solo se registra en los logs del servidor.
> El detalle del fallo va sanitizado al log, nunca al cuerpo.

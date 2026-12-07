# needs-attention-checked — implementación

## Lote A — implementación

**Estado: hecho.** T1–T8 marcadas en `specs/73-needs-attention-checked/tasks.md`. `./init.sh` completo sale con exit 0. No se ha escrito nada en la base `gastos`: la migración no se ha aplicado a ella (ver «Migración»), y los tests corren en las bases desechables de la suite.

### Archivos modificados / creados

Todos dentro de la cabecera `Archivos:` del Lote A:

- `prisma/schema.prisma`: enum `NeedsAttentionCheckList`, modelo `NeedsAttentionCheck` (design §2) y relaciones inversas `needsAttentionChecks` en `Account`, `Movement` e `InvestmentProduct`.
- `prisma/migrations/20261206120000_needs_attention_check/migration.sql` (nuevo): `CREATE TYPE`, `CREATE TABLE`, tres índices únicos y tres claves ajenas con `ON DELETE CASCADE`. No toca filas.
- `docs/data-model.md`: diagrama ER de la Parte 1 (entidad `NEEDS_ATTENTION_CHECK` y sus dos líneas, más una nota sobre la de `INVESTMENT_PRODUCT`), enum y relaciones inversas en el bloque Prisma de la Parte 1, relación inversa en `InvestmentProduct` de la Parte 2, y la subsección «Lo que el humano da por mirado (F73)» con el modelo y sus tres claves naturales.
- `src/lib/test-real-data.ts`: `NeedsAttentionCheck.note` en `comparedColumns` (`kind: 'text'`).
- `src/modules/needs-attention/needs-attention.types.ts`: `CheckableList`, `NeedsAttentionCheckInfo`, `NeedsAttentionChecked`, `checked` en `NeedsAttentionResponse`, `CreateNeedsAttentionCheckBody` y `SerializedNeedsAttentionCheck`. Corregida la cabecera del archivo, que decía «Nothing is stored either».
- `src/modules/needs-attention/needs-attention.checks.service.ts` (nuevo): `createNeedsAttentionCheck`, `deleteNeedsAttentionCheck`, `readNeedsAttentionChecks`, `deleteStaleNeedsAttentionChecks` (design §5), más las claves de casado y la serialización.
- `src/modules/needs-attention/needs-attention.service.ts`: `readNeedsAttention` lee las marcas en el mismo `Promise.all` y reparte las tres listas marcables con `splitChecked`. `diffNeedsAttention` e `importNeedsAttention` no cambian.
- `src/modules/needs-attention/needs-attention.schema.ts`: `checked` en la respuesta del `GET`; `createNeedsAttentionCheckSchema`, su lista de propiedades permitidas y `deleteNeedsAttentionCheckSchema`.
- `src/modules/needs-attention/needs-attention.routes.ts`: `POST /checks` (201) y `DELETE /checks/:id` (204).
- `src/modules/needs-attention/needs-attention.checks.test.ts` (nuevo): los 12 tests de T7, con los nombres exactos.
- `src/modules/needs-attention/needs-attention.test.ts` (T8): dos tests de F72 comparaban la respuesta entera. Se ha añadido `'checked'` a la lista de claves del primero y `checked` vacío al `toEqual` de «answers total 0 and seven empty lists when nothing is pending». No cambia lo que comprueban.

### Decisiones tomadas

- **La migración se generó sin conectar a ninguna base:** `prisma migrate diff --from-schema <schema.prisma de HEAD> --to-schema prisma/schema.prisma --script`, que compara dos archivos de esquema. No se lanzó `prisma migrate dev` ni nada contra `gastos`. La base de tests la migra sola la suite (`docs/conventions.md` §Tests con base de datos).
- **Dependencia circular entre `needs-attention.service.ts` y `needs-attention.checks.service.ts`:** el design pide que `createNeedsAttentionCheck` llame a `readNeedsAttention` y que `readNeedsAttention` lea `readNeedsAttentionChecks`, cada una en su archivo. Los dos se importan entre sí. En ESM funciona, porque solo se usan dentro de funciones y no al cargar el módulo. Ni `oxlint` ni `architecture.test.ts` lo prohíben, y la suite pasa.
- **Combinaciones del cuerpo (R7):** las valida `assertValidCombination` con `ValidationError`, como dice el design §3. El schema JSON valida tipos, el `enum` de `list`, `format: 'date'` en `from`/`to` y `maxLength: 500` en `note`. Las propiedades desconocidas se rechazan con `assertOnlyAllowedBodyProperties` en `preValidation`.
- **`deleteNeedsAttentionCheck`** usa `deleteMany({ where: { id } })` y responde 404 si el recuento es 0: así son una sola consulta, sin leer antes.
- **Orden del bloque `checked`:** el mismo que el de la lista de pendientes (design §3), porque `splitChecked` recorre la lista una vez y reparte.
- **Esquema de respuesta de `checked.gaps`:** nombra los campos del tramo más `check`, porque un esquema de respuesta solo serializa lo que declara. Las dos listas de movimientos de `checked` siguen abiertas, como las de F72.
- Una marca que no casa con nada (su elemento ya no se detecta) no sale en ningún sitio y la consulta no la borra. `deleteStaleNeedsAttentionChecks` existe y la llamará el Lote B desde `reportNeedsAttention`.

### Trazabilidad

Tests en `src/modules/needs-attention/needs-attention.checks.test.ts` salvo que se diga otra cosa:

- R1 → `checking an uncertain purchase takes it out of the lists and lowers total by one`, `checking a doubtful deposit movement takes it out of the lists and lowers total by one`, `checking a month without data of a product takes it out of gaps and lowers total by one`
- R2 → los tres anteriores
- R3 → `a check of a gap does not cover a gap of the same product with other ends`
- R4 → `checking an uncertain purchase …` (forma del bloque `checked`), `a check whose element stops being detected shows up nowhere and counts in no total`; `needs-attention.test.ts` `answers total 0 and seven empty lists when nothing is pending` (`checked` vacío)
- R5 → `removing the check puts the element back as pending`
- R6 → `answers 404 NOT_FOUND when removing a check that does not exist`
- R7 → `answers 400 VALIDATION_ERROR for a list that has its own way to be resolved`
- R8 → `answers 404 NOT_FOUND when the element is not pending now`
- R9 → `answers 409 CONFLICT when the element is already checked and keeps the first check`
- R10 → `keeps an optional note and rejects one longer than 500 characters`
- R11, R12 → Lote B (`needs-attention.import.test.ts`)
- R13 → `checking and unchecking changes none of the three sums`
- R14 → Lote B (`needs-attention.docs.test.ts`)

### Documentos actualizados

`git grep -n "needs-attention\|readNeedsAttention\|NeedsAttentionResponse" -- . ':!progress' ':!specs' ':!src/generated'`:

- `src/modules/needs-attention/needs-attention.types.ts:1-8`: la cabecera decía que no se guarda nada. Corregida.
- `src/modules/needs-attention/needs-attention.schema.ts`: «the eight keys» pasa a «the nine keys».
- `src/modules/needs-attention/needs-attention.routes.ts`: el comentario de la capa HTTP listaba solo el `GET`. Ahora lista las tres rutas.
- `docs/api-contract.md:3227` y siguientes (§`GET /api/needs-attention` sin `checked`) y `docs/api-contract.md:3427-3428` («Solo existe el `GET` … no hay `POST`, ni `PATCH`, ni `DELETE` bajo `/api/needs-attention`»): **dejan de ser verdad con este lote**. No los he tocado porque son del Lote B (T11, `docs/api-contract.md` está en su cabecera `Archivos:`). Hasta que termine el Lote B, el contrato no describe las dos rutas ni el bloque `checked`.
- Revisado sin cambios: `src/app.ts:157-159`, `src/modules/import/import.routes.ts:28` y `src/modules/import/import.types.ts:161` siguen siendo verdad.

### Migración

Solo existe en el repositorio y en las bases desechables de la suite (`gastos_test_*`), que la suite migra sola. **No se ha aplicado a la base `gastos`.** Aplicarla es deber del humano (`decisions.md` §📌).

### Prueba real

No aplica en el Lote A: no lee datos de fuera del código, solo de la base. La comprobación con datos reales (marcar uno de los pendientes de hoy) necesita la migración aplicada a la base `gastos`, que es deber del humano.

### Datos de prueba (lecciones 3 y 5)

Todos inventados: cuentas con `syntheticIban()`; conceptos `FONDO FICTICIO MIXTO`, `PAPELERIA INVENTADA`, `ETC FICTICIO PLATA @ 3`, `ABONO FICTICIO DESDE INVERSION`, `FERRETERIA FICTICIA`, `NOMINA EMPRESA INVENTADA`; número de depósito `586201`; producto `Fondo inventado de comprobacion`; importes no redondos; notas inventadas. `INTERESES DEP.` es la etiqueta del banco. No hay fixtures `.xls` ni `.pdf`. `src/no-real-data.test.ts` pasa en la pasada completa.

### Último ./init.sh

`./init.sh` → exit 0. tsc OK, lint OK, format:check OK, `Test Files 106 passed (106)`, `Tests 1610 passed (1610)`.

### Último ./init.sh --checks

Exit 1, `Checks: 13 de 16 en verde`. Los 13 de `needs-attention.checks.test.ts` están en verde. Los 3 en rojo son del Lote B y todavía no existen:

- `needs-attention.import.test.ts -t "a checked element stays out after another import and is not reported as new"`
- `needs-attention.import.test.ts -t "a check whose element is no longer detected after an import is deleted"`
- `needs-attention.docs.test.ts -t "api-contract: describes the two routes of the check and the checked block"`

### Lo que no he podido hacer

- **`progress/current.md`:** intenté apuntar la feature en curso, el lote y el plan (paso 3 del protocolo), y la herramienta me denegó la escritura. No está apuntado. Lo tiene que hacer el leader.

### Sugerencias fuera de scope (NO aplicadas)

- El test de F72 `asking for needs-attention writes nothing in the database` hace una foto de las tablas que no incluye `NeedsAttentionCheck`. Añadirla dejaría comprobado también ahí que el `GET` no escribe en la tabla nueva. Es una línea; T8 no lo pedía.
- `gapKey` de `needs-attention.service.ts` (F72) y `gapCheckKey` de `needs-attention.checks.service.ts` calculan la misma clave. Se podría usar una sola función. No lo he hecho porque `gapKey` es de F72 y el spec no lo pide.

## Lote B — implementación

**Estado: hecho.** T9–T14 marcadas en `specs/73-needs-attention-checked/tasks.md`. `./init.sh` completo sale con exit 0 y `./init.sh --checks` con `Checks: 16 de 16 en verde`. No se ha escrito nada en la base `gastos`: los tests corren en las bases desechables de la suite y no se ha lanzado nada contra la base del humano.

### Archivos modificados

Todos dentro de la cabecera `Archivos:` del Lote B (más `tasks.md` para marcar las tasks):

- `src/modules/import/import.service.ts` (T9): `reportNeedsAttention` guarda el instante antes de la segunda lectura y, si esa lectura no falló, llama a `deleteStaleChecksSafely`, que pasa a `deleteStaleNeedsAttentionChecks` los `id` de las marcas de `after.checked` (las que casaron con un elemento detectado) y ese instante. Un fallo del borrado se traga con `try/catch` sin relanzar: el bloque `needsAttention` sale igual. Si falló la primera o la segunda lectura no se llega a borrar nada.
- `src/modules/needs-attention/needs-attention.import.test.ts` (T10): los dos tests de T10 con los nombres exactos, un ayudante `fundPhotoFile` (archivo `.json` de fondo de MyInvestor construido con `buildProductFund` / `buildProductJson` de `myinvestor.fixture.ts`), un ayudante `check` que llama a `POST /api/needs-attention/checks`, y `needsAttentionCheck.deleteMany()` en el `afterEach`. Cabecera del archivo ampliada con la feature 73.
- `docs/api-contract.md` (T11): ver «Documentos actualizados».
- `docs/architecture.md` (T12): ADR-048 al final de la lista de ADR (antes de «Qué NO hacer») y, en la consecuencia de ADR-047 «se queda en la ruta para siempre», la frase «**Revisado por ADR-048** (feature 73, 2026-12-06): esos tres tipos ya se pueden dar por mirados con una marca por elemento».
- `docs/vocabulary.md` (T13): una fila en «Términos aprobados» con los nombres del punto 6 de `decisions.md` (rutas, campos del cuerpo, `checked`, `check`, `id`, `note`, `checkedAt`, `NeedsAttentionCheck`, `NeedsAttentionCheckList`), fecha 2026-12-06. El leader dice en el encargo que el humano aprobó el punto 6 sin cambios.
- `src/modules/needs-attention/needs-attention.docs.test.ts` (T14): test nuevo `api-contract: describes the two routes of the check and the checked block`, en un `describe` propio de la feature 73.

### Decisiones tomadas

- **Test de F72 en `needs-attention.docs.test.ts`:** comparaba las claves del ejemplo del `GET` con `[...listKeys, 'total']`. El ejemplo del contrato tiene que llevar ahora `checked` (R4, R14), así que la lista esperada pasa a `[...listKeys, 'total', 'checked']`. No cambia nada más de ese test; el contenido de `checked` lo comprueba el test nuevo. Es el mismo caso que T8 hizo en `needs-attention.test.ts`.
- **El ejemplo del `GET` lleva un tramo marcado** del mismo producto que el tramo pendiente, con otros extremos, para que se vea que un tramo marcado y uno pendiente conviven. `total` sigue siendo 4 (no cuenta lo marcado) y `checked.total` es 1; el test lo comprueba.
- **La frase «Lo marcado queda fuera»** del bloque `needsAttention` va dentro del punto de `needsAttention` de `POST /api/import`, después de la lista de «Lo que eso significa», para que el test de F72 (que corta ese punto hasta la siguiente cita `> `) y el nuevo la lean en el mismo trozo.
- **Instante para no borrar marcas recientes:** se toma con `new Date()` justo antes de la segunda lectura, no con `deps.now`, porque `checkedAt` lo pone la base con la hora real y `deps.now` lo pueden fijar los tests.
- **Comprobado que el test de R12 detecta la falta del borrado:** con la llamada a `deleteStaleChecksSafely` sustituida por `void readStartedAt`, `pnpm exec vitest run src/modules/needs-attention/needs-attention.import.test.ts` dio `Tests 1 failed | 7 passed (8)`, el que falla es `a check whose element is no longer detected after an import is deleted`. Restaurado el archivo, `Tests 8 passed (8)`.
- **Sin test para «un fallo del borrado no cambia el bloque»:** T9 lo pide en el código y T10 no lista test para ello. El `try/catch` está, pero no lo he provocado con un test.

### Trazabilidad (Lote B)

- R11 → `needs-attention.import.test.ts` `a checked element stays out after another import and is not reported as new`: se marca una compra sin certeza, se importa otro extracto con una compra sin certeza nueva; el bloque trae solo la nueva (`newCount: 1`, `pendingTotal: 1`), la marca sigue guardada con su nota y su `checkedAt`, y la consulta la sigue enseñando en `checked`.
- R12 → `needs-attention.import.test.ts` `a check whose element is no longer detected after an import is deleted`: fotos de enero y marzo de un fondo inventado (tramo de febrero), se marca el tramo, se importa el archivo con la foto de febrero; la fila de la marca ya no existe y `checked.gaps` está vacío.
- R14 → `needs-attention.docs.test.ts` `api-contract: describes the two routes of the check and the checked block`.

Con el Lote A, los catorce requisitos tienen al menos un test.

### Documentos actualizados

`docs/api-contract.md`:

- §`GET /api/needs-attention`: la introducción dice que los tres tipos sin otra forma de resolverse se pueden dar por mirados; «Se calcula en cada petición y no se guarda nada» pasa a decir que lo único que se guarda son las marcas; fila `checked` en la tabla de campos y «Lo marcado no cuenta» en la de `total`; subsección «El bloque `checked`» (sus cuatro campos, la forma de cada elemento con `check`, orden, marca sin elemento, marca de tramo solo para ese tramo exacto); las tres filas «No hay ruta…» de «Cómo se resuelve hoy cada tipo» pasan a «Dándolo por mirado con `POST /api/needs-attention/checks`…»; el ejemplo lleva `checked`; la nota final «Solo existe el `GET`…» (antes líneas 3427-3428) se sustituye por una que nombra las dos rutas y el borrado de la importación.
- §`POST /api/needs-attention/checks` y §`DELETE /api/needs-attention/checks/:id` nuevas: cuerpo, respuesta, ejemplos y errores.
- §`POST /api/import`, punto `needsAttention`: párrafo «**Lo marcado queda fuera** (feature 73)».

`git grep` lanzados fuera de `progress/` y `specs/`:

- `git grep -n "needs-attention" -- . ':!progress' ':!specs' ':!src/generated'`: `src/app.ts`, `src/modules/import/import.routes.ts:28`, `src/modules/import/import.types.ts:161`, `docs/data-model.md`, `prisma/schema.prisma` y `docs/roadmap.md:32,51,285` siguen siendo verdad (el roadmap cuenta lo de F72, no dice que no haya marcas). ADR-047 corregido con la línea de T12.
- `git grep -n -i "deleteStaleNeedsAttentionChecks\|reportNeedsAttention\|no se guarda nada\|Nothing is stored\|writes nothing"`: las apariciones de «no se guarda nada» del contrato que quedan son de otras features (depósitos, compras, archivos de producto) o del punto `needsAttention`, donde se refiere a que la base no apunta qué movimiento trajo cada importación, que sigue siendo verdad.
- `README.md` (tabla de endpoints): no tiene ninguna línea que haya dejado de ser verdad, pero tampoco lista `GET /api/needs-attention` ni `GET /api/last-imports`, y ahora tampoco las dos rutas nuevas. Está fuera de mi lote: ver sugerencias.

### Vocabulario del informe y de los documentos

Los nombres de ruta, campo y tabla son los del punto 6 de `decisions.md`, ya en `docs/vocabulary.md`. En la prosa he usado «marca de "lo he mirado"» y «dar por mirado», que son las palabras de `decisions.md` aprobado por el humano, y «tramo», que ya usa el contrato de F69/F72.

### Datos de prueba (lecciones 3 y 5)

Inventados: cuentas con `syntheticIban()`; conceptos nuevos `FONDO INVENTADO RENTA FIJA` (importe `-367,48`); nota `nota inventada: compra revisada a mano`; producto `Fondo inventado de cobertura <Date.now()>` con los importes de `buildProductFund` (fixture sintético de la feature 13). En el contrato, las notas de ejemplo llevan la palabra «inventado» y los `id` e instantes son inventados. No hay fixtures `.xls` ni `.pdf`. `src/no-real-data.test.ts` pasa en la pasada completa.

### Prueba real

No hecha. El Lote B no cambia cómo se leen los archivos de Drive; lo que cambia (borrar marcas al terminar una importación) solo se puede probar con datos reales si la migración `20261206120000_needs_attention_check` está aplicada a la base `gastos`, que es deber del humano (`decisions.md` §📌). Para comprobarlo haría falta: aplicar la migración, marcar uno de los tramos pendientes de hoy con `POST /api/needs-attention/checks` e importar el archivo de producto de ese mes.

### Último ./init.sh

`./init.sh` → exit 0. tsc OK, lint OK, format:check OK, `Test Files 106 passed (106)`, `Tests 1613 passed (1613)`.

### Último ./init.sh --checks

`./init.sh --checks` → exit 0, `Checks: 16 de 16 en verde.`

### Sugerencias fuera de scope (NO aplicadas)

- `README.md`, tabla de endpoints: le faltan `GET /api/last-imports` (F69), `GET /api/needs-attention` (F72) y las dos rutas de esta feature. Una fila por ruta; no estaba en ningún lote.
- Un test que provoque un fallo de `deleteStaleNeedsAttentionChecks` dentro de una importación y compruebe que el bloque `needsAttention` sale igual. Hoy el `try/catch` existe pero ningún test lo ejercita.

## Correcciones tras la revisión 1

Atiende los dos «Cambios requeridos» de `progress/reviews/needs-attention-checked.md`. Solo se han tocado los dos archivos de test; ningún archivo de `src/` que no sea test ha cambiado y no ha hecho falta: los tres tests nuevos pasaron a la primera contra el código tal como estaba.

### Archivos modificados

- `src/modules/needs-attention/needs-attention.checks.test.ts`: test nuevo `checking a gap between two imports of an account takes it out of gaps and lowers total by one`.
- `src/modules/needs-attention/needs-attention.import.test.ts`: tests nuevos `if one of the two reads of needsAttention fails, the import deletes no check` y `if deleting the checks fails, the needsAttention block and the rest of the report come out the same`, más el ayudante `fundWithCheckedFebruaryGap` y el import de `vi`.

### Hallazgo 1 — tramo de una cuenta (R1, rama `accountId`)

Monta un tramo de cuenta con dos movimientos de una cuenta de ahorro inventada cuyas fechas de creación (las dos importaciones) son distintas y cuyas fechas de movimiento distan más de 31 días, como en `needs-attention.test.ts`. Comprueba: el tramo sale en `gaps` con `accountId` y `productId: null`; el `POST` responde 201 con `accountId`, `productId: null` y `movementId: null`; la fila guardada lleva esos mismos tres valores; el tramo sale de `gaps`, los dos tramos del fondo siguen pendientes, entra en `checked.gaps` con su `check` y `total` baja en uno; y repetir el mismo `POST` responde 409 `CONFLICT` sin guardar una segunda fila (clave única `[accountId, gapFrom, gapTo]`).

### Hallazgo 2 — fallos dentro de la importación (R12, R14)

- **(a) Falla una de las lecturas:** un fondo con su tramo de febrero marcado y el comparador de depósitos roto del test de F72. Primera importación: trae la foto de febrero (el tramo marcado deja de detectarse, así que con una lectura buena la marca se borraría) y un extracto de MyInvestor que rompe la lectura del final; el bloque lleva el error y las marcas guardadas son idénticas a las de antes (id, nota, instante). Segunda importación: ya hay un movimiento de MyInvestor antes del bucle, así que falla también la lectura del principio; las marcas siguen idénticas.
- **(b) Falla el borrado:** `vi.spyOn(app.prisma.needsAttentionCheck, 'deleteMany')` lanzando un error, restaurado en un `finally`. La importación trae la foto que deja la marca sin elemento y un extracto con una compra dudosa nueva. Se comprueba que el espía se llamó una vez, que los dos archivos se importaron, que `transfers.error`, `categorization.error` y `closingError` no existen, que el bloque `needsAttention` es exactamente el de una importación sin fallo (la compra nueva, `newCount: 1`, `pendingTotal: 1`, sin `error`) y que la marca sigue guardada.

Nota sobre (a), no comprobada: leyendo `import.service.ts:535-562`, si se quitara el `return` adelantado de la línea 537, `matchedCheckIds` recibiría el objeto de error y lanzaría dentro del `try` de `deleteStaleChecksSafely`, así que tampoco se borraría nada y el test (a) seguiría en verde. No lo he comprobado (habría que cambiar `src/` y lanzar el test, y el encargo solo me deja tocar los dos tests). El test sí se pondría en rojo si la lectura fallida devolviera listas vacías en vez de error.

### Trazabilidad añadida

- R1 (rama `accountId`) → `checking a gap between two imports of an account takes it out of gaps and lowers total by one`
- R12 / R14 (si falla una lectura no se borra ninguna marca) → `if one of the two reads of needsAttention fails, the import deletes no check`
- R12 (si falla el borrado el bloque sale igual) → `if deleting the checks fails, the needsAttention block and the rest of the report come out the same`

### Datos de prueba (lecciones 3 y 5)

Inventados: cuenta `Cuenta inventada de ahorro` con `syntheticIban()`, conceptos `INTERES FICTICIO DICIEMBRE` / `INTERES FICTICIO MARZO`, importes `57.13` y `64.28`; fondos `Fondo inventado de lectura rota <Date.now()>` y `Fondo inventado de borrado roto <Date.now()>` con los importes de `buildProductFund`; notas `nota inventada: el banco no mando la foto`; errores `matcher inventado roto` y `borrado inventado roto`. Sin fixtures `.xls` ni `.pdf`. Todo corre en la base desechable de los tests; nada se ha escrito en la base `gastos`.

### Documentos actualizados

Ninguno: solo se añaden tests, no cambia ningún nombre, ruta ni comportamiento. La sugerencia del Lote B sobre el test del fallo del borrado queda resuelta por el test (b).

### Último ./init.sh

`./init.sh` → exit 0. tsc OK, lint OK, format:check OK, `Test Files 106 passed (106)`, `Tests 1616 passed (1616)` (3 más que antes).

### Último ./init.sh --checks

`./init.sh --checks` → exit 0, `Checks: 16 de 16 en verde.`

# Requirements — F73 `needs-attention-checked`

> Fuente de verdad: el `intent` de la feature 73 en `feature_list.json`
> (aprobado por el humano sin cambios el 2026-12-06). Nace del punto 4 de
> `specs/72-review-after-import/decisions.md`. Los nombres de ruta, campos, tabla
> y enum de este archivo son la **propuesta** del punto 6 de `decisions.md`; si el
> humano los cambia, se cambian aquí antes de implementar.

Términos de este archivo:

- **la consulta**: `GET /api/needs-attention` (feature 72).
- **las tres listas marcables**: `uncertainPurchases`, `doubtfulDeposits` y
  `gaps` de la consulta. Las otras cuatro (`ownershipDoubtful`,
  `balanceMismatches`, `unparsedRows`, `ambiguousTransfers`) ya tienen una forma
  de resolverse y **no** se marcan.
- **elemento**: un movimiento de `uncertainPurchases` o de `doubtfulDeposits`
  (identificado por su `id`), o un tramo de `gaps` (identificado por su
  `accountId` o su `productId` más `from` y `to` exactos).
- **marca**: una fila de la tabla nueva `NeedsAttentionCheck` que dice que el
  humano ha dado por mirado un elemento de una de las tres listas marcables.
- **elemento detectado**: el que la consulta incluiría en su lista si no tuviera
  marca (mismas reglas que la feature 72; esta feature no cambia ninguna).
- **las tres sumas**: los `totals` de `GET /api/movements`, los `period.totals`
  de `GET /api/overview` y lo que cuenta como gasto `GET /api/expenses-by-category`.

## Dar por mirado y quitar la marca

## R1
CUANDO un cliente hace `POST /api/needs-attention/checks` con `list` igual a
`uncertainPurchases` o `doubtfulDeposits` y un `movementId`, o con `list` igual a
`gaps`, uno solo de `accountId` / `productId`, `from` y `to`, y ese elemento está
ahora detectado y sin marca en esa lista, el sistema DEBE guardar la marca y
responder `201` con `{ id, list, movementId, accountId, productId, from, to,
note, checkedAt }`.

## R2
MIENTRAS un elemento detectado tenga marca, el sistema NO DEBE incluirlo en su
lista de la consulta ni contarlo en `total`.

## R3
MIENTRAS haya una marca de un tramo, el sistema DEBE aplicarla solo al tramo de
`gaps` con la misma cuenta o el mismo producto y exactamente los mismos `from` y
`to`: un tramo de esa cuenta o producto con otros extremos DEBE seguir saliendo
como pendiente.

## R4
CUANDO se pide la consulta, el sistema DEBE incluir el bloque `checked` con las
listas `uncertainPurchases`, `doubtfulDeposits` y `gaps`, cada una con los
elementos detectados que tienen marca, con la misma forma que en su lista de
pendientes más `check: { id, note, checkedAt }`, y `checked.total` con cuántos
son; una marca cuyo elemento ya no está detectado NO DEBE salir en ninguna lista
ni contar en ningún total.

## R5
CUANDO un cliente hace `DELETE /api/needs-attention/checks/:id` con el `id` de
una marca guardada, el sistema DEBE borrar la marca y responder `204`, y el
elemento, si sigue detectado, DEBE volver a su lista de pendientes y a `total` en
la siguiente respuesta de la consulta.

## R6
SI `DELETE /api/needs-attention/checks/:id` recibe un `id` que no es de ninguna
marca guardada ENTONCES el sistema DEBE responder `404` con `code: "NOT_FOUND"`.

## R7
SI el cuerpo de `POST /api/needs-attention/checks` trae un `list` que no es una de
las tres listas marcables, le faltan los campos que identifican el elemento de esa
lista o trae campos de más ENTONCES el sistema DEBE responder `400` con
`code: "VALIDATION_ERROR"` sin guardar nada.

## R8
SI el elemento del cuerpo de `POST /api/needs-attention/checks` no está ahora
detectado en esa lista ENTONCES el sistema DEBE responder `404` con
`code: "NOT_FOUND"` sin guardar nada.

## R9
SI el elemento del cuerpo de `POST /api/needs-attention/checks` ya tiene marca en
esa lista ENTONCES el sistema DEBE responder `409` con `code: "CONFLICT"` sin
cambiar la marca que había.

## R10
El sistema DEBE aceptar en `POST /api/needs-attention/checks` un `note` opcional
(texto de hasta 500 caracteres, o `null`), guardarlo tal cual y devolverlo en la
marca y en `check.note`; un `note` de más de 500 caracteres DEBE responderse con
`400 VALIDATION_ERROR`.

## La importación

## R11
CUANDO termina `POST /api/import`, el bloque `needsAttention` NO DEBE incluir
ningún elemento con marca en sus listas, ni contarlo en `newCount` ni en
`pendingTotal`, y la marca DEBE seguir guardada si su elemento sigue detectado.

## R12
CUANDO termina `POST /api/import` y el bloque `needsAttention` se ha calculado
sin error, el sistema DEBE borrar las marcas cuyo elemento ya no está detectado
en ese momento.

## Lo que no cambia

## R13
El sistema NO DEBE cambiar lo que suman las tres sumas al poner o quitar una
marca: cada una da para cualquier periodo y filtro lo mismo con marca que sin
ella.

## R14
El sistema DEBE publicar en `docs/api-contract.md` las dos rutas de la marca, el
bloque `checked` de la consulta y que el bloque `needsAttention` del informe deja
fuera lo marcado.

---

## Cobertura de `como_se_que_esta_bien`

| Frase del intent | R |
|---|---|
| 1. Doy por mirada una compra sin certeza: deja de salir y el total baja en uno | R1, R2 |
| 2. Lo mismo con un mes sin dato de un producto | R1, R2, R3 |
| 3. Quito la marca y vuelve a salir como pendiente | R5, R6 |
| 4. Tras otra importación sigue sin salir y no cuenta como nueva en el informe | R2, R11 |
| 5. Si el elemento cambia o se resuelve solo, no queda marca colgando que dé problemas | R3, R4, R12 |
| 6. Las tres sumas, igual que antes | R13 |

## Procedencia

- R1 — (humano) Sale de «se pueda dar por mirado, elemento a elemento» y de la
  frase 1. (delegado) El humano cedió a qué tipos se aplica: decido las tres
  listas sin otra forma de resolverse (`decisions.md` punto 1). (delegado) Cómo
  se identifica cada elemento: movimiento por su `id`, tramo por cuenta o
  producto y sus dos extremos (punto 2, medido en la base).
- R2 — (humano) Sale de «deje de salir como pendiente» y de «el total baja en
  uno» (frase 1).
- R3 — (delegado) Sale de «para que la marca no se aplique a otro distinto, sobre
  todo los meses sin dato». Decido extremos exactos; alternativa descartada: mes a
  mes (`design.md §6`). ← REVISAR EN APROBACIÓN (punto 2).
- R4 — (delegado) El humano cedió «si la consulta sigue enseñando lo marcado
  aparte o simplemente lo quita». Decido enseñarlo aparte, en `checked`, porque
  sin verlo el frontend no puede ofrecer quitar la marca (frase 3). La segunda
  mitad (marca sin elemento: no sale) sale de la frase 5.
- R5 — (humano) Sale de «la marca se puede quitar, y entonces el elemento vuelve
  a salir» y de la frase 3.
- R6 — (añadido) El humano no dijo qué pasa al quitar una marca que no existe.
  Propongo `404`, como cualquier ruta del proyecto con `:id`.
- R7 — (humano) Sale de «que la marca sustituya a las formas de resolver que ya
  existen» (que no quiero): las cuatro listas con forma propia se rechazan. El
  resto de validación del cuerpo es (añadido) menor, igual que F54.
- R8 — (añadido) El humano no dijo qué pasa si se marca algo que no está
  pendiente. Propongo `404`: es lo que impide guardar una marca que no se aplica a
  nada o que se aplicaría a otro elemento («que no se aplique a otro distinto»).
- R9 — (añadido) El humano no dijo qué pasa al marcar dos veces. Propongo `409`
  sin tocar la marca que había (la nota y la fecha primeras se conservan).
- R10 — (delegado) El humano cedió si la marca lleva nota opcional, «como la de
  dar por revisada una fila ilegible (F54)». Decido lo mismo que F54: opcional,
  hasta 500 caracteres.
- R11 — (humano) Sale de la frase 4 («sigue sin salir, y en el informe de la
  importación no cuenta como nuevo»).
- R12 — (añadido) Sale de la frase 5 («no queda ninguna marca colgando»), pero
  el cuándo lo decido yo: al terminar cada importación, que es cuando llega lo que
  resuelve un elemento solo (el archivo que faltaba). ← REVISAR EN APROBACIÓN
  (punto 3).
- R13 — (humano) Sale de la frase 6 y de «que dar por mirado cambie cómo se
  cuenta ningún movimiento» (que no quiero).
- R14 — (añadido) El contrato lo exige `CLAUDE.md` del workspace: el backend es
  dueño del contrato y el frontend construye contra él («el botón va en una
  sesión suya, después»).

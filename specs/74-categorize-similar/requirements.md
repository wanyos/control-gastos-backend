# Requirements — F74 `categorize-similar`

> Fuente de verdad: el `intent` de la feature 74 en `feature_list.json`
> (aprobado por el humano el 2026-12-16). Este archivo es material del
> `implementer` y del `reviewer`; el humano lee `decisions.md`.
>
> **Alcance en el backend:** una consulta de **solo lectura** que, para un
> movimiento, dice qué otros movimientos «son de lo mismo». Para cambiar la
> categoría de los elegidos se usa lo que ya existe (`PATCH /api/movements`); para
> crear una regla, lo que ya existe (`GET /api/category-rules/preview` y
> `POST /api/category-rules`). La pregunta en pantalla es del frontend, en su
> sesión. Nada de lo que ya existe cambia de comportamiento.
>
> **Definiciones que usan los requirements:**
>
> - **texto del movimiento**: lo que devuelve `proposedMatchText(description)`
>   (`src/modules/category-rules/category-rules.suggestions.ts`, feature 61), la
>   misma función que saca el texto de `GET /api/category-rules/suggestions`. Sin
>   cambiarla.
> - **contiene el texto**: `normalizeForMatch(description).includes(texto)`
>   (`category-rules.service.ts`), la misma comparación con la que una regla casa
>   un movimiento.
> - **la consulta**: `GET /api/movements/:id/similar` (nombre pendiente de
>   aprobación, `decisions.md` 🔴 5).

## R1
CUANDO un cliente hace `GET /api/movements/:id/similar` con el id de un movimiento
existente, el sistema DEBE responder `200` con un objeto `{ movementId, matchText,
movements }`, donde `movementId` es el id pedido y `matchText` es el texto del
movimiento.

## R2
CUANDO el movimiento pedido tiene texto, el sistema DEBE devolver en `movements`
exactamente los **otros** movimientos del **mismo `type`** cuya descripción
contiene el texto, de cualquier cuenta, cualquier `status`, cualquier categoría y
cualquier `categorySource` (también `manual` y `rule`), y también los que no
cuentan en las sumas (`excludedFromTotals`, `transferId`); nunca el propio
movimiento pedido ni uno de otro `type`.

## R3
CUANDO el movimiento pedido tiene texto y ningún otro movimiento del mismo `type`
lo contiene, el sistema DEBE responder `movements: []`.

## R4
El sistema DEBE dar en cada elemento de `movements` los campos `movementId`,
`accountId`, `description` (tal como está guardada), `bookingDate`
(`YYYY-MM-DD`), `amount` (decimal positivo con dos decimales, como en
`GET /api/movements`), `categoryId` (number o `null`), `categoryName` (string o
`null`) y `categorySource` (`"manual"`, `"rule"`, `"closing"` o `null`).

## R5
El sistema DEBE devolver `movements` **completo**, sin acotar ni paginar, en el
mismo orden que `GET /api/movements` (`movementListOrder`: `bookingDate` desc,
`daySequence` desc con nulos detrás, `id` desc).

## R6
SI el movimiento pedido es `neutral` o su descripción no da texto
(`proposedMatchText` devuelve `null`) ENTONCES el sistema DEBE responder `200`
con `matchText: null` y `movements: []`.

## R7
SI no existe ningún movimiento con ese id ENTONCES el sistema DEBE responder
`404 NOT_FOUND`.

## R8
SI el `:id` no es un entero `≥ 1` ENTONCES el sistema DEBE responder
`400 VALIDATION_ERROR`.

## R9
CUANDO se atiende la consulta, el sistema NO DEBE escribir nada en la base: ni
movimientos (tampoco su `updatedAt`), ni reglas, ni categorías.

## R10
CUANDO el movimiento pedido es uno de los movimientos de una propuesta de
`GET /api/category-rules/suggestions`, el sistema DEBE responder con el
`matchText` de esa propuesta y con todos los demás movimientos de la propuesta
dentro de `movements`.

## R11
CUANDO, tras la consulta, un cliente hace `PATCH /api/movements` con el
movimiento pedido más **una parte** de los ids de `movements` y un `categoryId`,
el sistema DEBE dejar los movimientos mandados con esa categoría y
`categorySource: "manual"`.

## R12
CUANDO se aplica el cambio de R11, el sistema NO DEBE cambiar la categoría, el
`categorySource` ni el `updatedAt` de los movimientos de `movements` que no se
mandaron.

## R13
CUANDO se aplica el cambio de R11, el sistema DEBE devolver los mismos `totals`
de `GET /api/movements`, los mismos `period.totals` de `GET /api/overview` y el
mismo `amount` total de `GET /api/expenses-by-category` que antes del cambio.

## R14
El sistema DEBE publicar la consulta en `docs/api-contract.md` (ruta, respuesta,
cómo se calcula la lista, errores y cómo se usa junto a `PATCH /api/movements`),
con ejemplos inventados.

## Procedencia

- R1 — (humano) De «me dice cuáles serían los otros y cuántos» y del primer punto
  de `como_se_que_esta_bien`. La ruta y los nombres son (delegado) de «si hace
  falta algo nuevo en el backend»: decido que hace falta **solo esta consulta**
  porque nada de lo que existe da, para un movimiento, su texto ni su lista (las
  propuestas solo salen con 3 o más movimientos sin regla, y `?q=` de
  `GET /api/movements` exige que el cliente ya tenga el texto). Alternativa
  descartada: nada en el backend y que el frontend copie la regla de los cinco
  pasos (dos definiciones de «lo mismo» que pueden divergir; ADR-039 ya lo
  descartó para las reglas). ← REVISAR EN APROBACIÓN (`decisions.md` 🔴 1).
- R2 — (delegado) «Cómo se decide qué movimientos son de lo mismo»: el mismo texto
  que las propuestas de regla, el mismo `type`, cualquier banco. Medido sobre la
  base real (`decisions.md` §Medido). Y (delegado) «si los que ya tienen una
  categoría entran en la lista»: entran todos, con su origen, para que el
  frontend enseñe lo puesto a mano y decida qué sale marcado; cubre «un movimiento
  al que yo ya puse una categoría a mano no me lo cambia sin que yo lo vea en la
  lista». Que entren también los que no cuentan en las sumas es (añadido): cambiar
  su categoría no mueve ninguna suma. ← REVISAR (`decisions.md` 🔴 2 y 4).
- R3 — (humano) «Cuando el movimiento no tiene otros del mismo concepto, no se me
  pregunta nada»: el backend da la lista vacía; no preguntar es del frontend.
- R4 — (humano) «me dice cuántos y cuáles son antes de tocarlos» y «no me lo
  cambia sin que yo lo vea en la lista»: `categorySource` es lo que deja ver que
  uno se puso a mano. `accountId` es (añadido) para que el frontend pueda decir de
  qué cuenta es cada uno sin otra petición.
- R5 — (añadido) Orden y lista completa: el humano no dijo nada. Elijo el orden de
  `GET /api/movements` (el que ya ve en `Movements`) y sin paginar (hoy la lista
  más larga medida no llega a 400 elementos).
- R6 — (añadido) El humano no dijo qué pasa con un movimiento del que no sale
  texto (todas sus palabras llevan números, o el texto tiene menos de 5
  caracteres) ni con uno `neutral`, que no se puede categorizar. Propongo: no hay
  lista, y por tanto no hay pregunta. ← REVISAR (`decisions.md` 🔴 6).
- R7 — (añadido) Error de un id que no existe, como `PATCH /api/movements/:id`.
- R8 — (añadido) Error de un id mal formado, como `PATCH /api/movements/:id`.
- R9 — (humano) «Que la aplicación categorice nada sin preguntarme» y «cuando digo
  que no, solo cambia el movimiento que he tocado»: preguntar no puede cambiar
  nada.
- R10 — (humano) «Que no cambie cómo funcionan hoy las reglas… ni las propuestas
  de regla» y «que se lleve movimientos que no son de lo mismo solo porque
  comparten una palabra corta» en `que_no_quiero`: la consulta reutiliza la función
  de las propuestas (con su mínimo de 5 caracteres) sin tocarla, y este requisito
  comprueba que dicen lo mismo.
- R11 — (humano) «Cuando digo que sí, todos esos quedan con la misma categoría». Es comportamiento que ya existe
  (`PATCH /api/movements`, features 47 y 60); se prueba encadenado a la consulta
  para que el flujo completo quede cubierto. La decisión «solo cambiar los que hay,
  sin crear regla» está SIN DECIDIR POR EL HUMANO (`decisions.md` 🔴 3); el
  backend sirve igual para las dos opciones.
- R12 — (humano) La segunda mitad de la misma frase: «y los que no he elegido no
  cambian». También comportamiento existente, probado encadenado.
- R13 — (humano) «Los totales de movimientos, Overview y Expenses by category de
  antes cambian solo en el reparto por categoría, no en las sumas».
- R14 — (humano) Regla del workspace: el backend es dueño del contrato y el
  frontend construye contra él en su sesión.

# Requirements — F72 `review-after-import`

> Fuente de verdad: el `intent` de la feature 72 en `feature_list.json`
> (aprobado por el humano sin cambios el 2026-12-01). Los nombres de ruta y de
> campos de este archivo son la **propuesta** del punto 6 de `decisions.md`; si el
> humano los cambia, se cambian aquí antes de implementar.

Términos de este archivo:

- **la consulta**: `GET /api/needs-attention` (nueva).
- **las siete listas**: `ownershipDoubtful`, `uncertainPurchases`,
  `doubtfulDeposits`, `balanceMismatches`, `unparsedRows`, `ambiguousTransfers`,
  `gaps` (forma exacta en `design.md §2`).
- **elemento**: un movimiento en una de las tres primeras listas, un aviso en
  las dos siguientes, un grupo en `ambiguousTransfers`, un tramo en `gaps`.
- **las tres sumas**: los `totals` de `GET /api/movements`, los `period.totals`
  de `GET /api/overview` y lo que cuenta como gasto `GET /api/expenses-by-category`.

## La consulta

## R1
CUANDO un cliente hace `GET /api/needs-attention`, el sistema DEBE responder
`200` con un objeto que lleva las siete listas y `total`, igual al número de
elementos sumando las siete listas (un grupo de traspasos cuenta 1, un tramo
cuenta 1).

## R2
CUANDO se pide la consulta, el sistema DEBE incluir cada movimiento que en ese
momento `GET /api/movements` devolvería con `ownership.status: "doubtful"` en
`ownershipDoubtful`, con `investmentPurchase.certain: false` en
`uncertainPurchases`, y con `deposit.ambiguous: true` en `doubtfulDeposits`,
cada uno con la misma forma que un elemento de `movements[]` de
`GET /api/movements`, y ningún otro movimiento en esas tres listas.

## R3
CUANDO se pide la consulta, el sistema DEBE incluir en `balanceMismatches` y en
`unparsedRows` los avisos de la feature 48 cuyo `status` es `pending`, con la
misma forma que en `GET /api/import/warnings`, y ninguno con `status: "reviewed"`.

## R4
CUANDO se pide la consulta, el sistema DEBE incluir en `ambiguousTransfers`
exactamente los grupos que en ese momento devolvería
`GET /api/transfers/ambiguous`, con la misma forma.

## R5
CUANDO se pide la consulta, el sistema DEBE incluir en `gaps` un elemento por
cada tramo `{ from, to }` que en ese momento devolvería `GET /api/last-imports`,
de cuentas y de productos, diciendo de qué cuenta o producto es.

## R6
MIENTRAS no haya ningún elemento pendiente de ningún tipo, el sistema DEBE
responder a la consulta con `total: 0` y las siete listas vacías.

## R7
CUANDO el humano resuelve un elemento con lo que ya existe —`ownershipDecision`
en `PATCH /api/movements/:id`, `status: "reviewed"` en las dos rutas `PATCH` de
`/api/import/warnings`, o el enlace de `POST /api/transfers`—, el sistema DEBE
dejar de incluir ese elemento en la siguiente respuesta de la consulta.

## R8
MIENTRAS un elemento no se resuelva, el sistema DEBE seguir incluyéndolo en
cada respuesta de la consulta, aunque pasen días y aunque entre medias haya
otras importaciones.

## R9
CUANDO se pide la consulta, el sistema NO DEBE escribir nada en la base de
datos.

## R10
El sistema NO DEBE cambiar lo que suman las tres sumas: con la feature, cada una
da para cualquier periodo y filtro lo mismo que daría sin ella.

## El informe de la importación

## R11
CUANDO termina `POST /api/import`, el informe DEBE incluir el bloque
`needsAttention` con las siete listas, cada una con solo los elementos que están
pendientes al terminar la importación y no lo estaban al empezarla.

## R12
CUANDO termina `POST /api/import`, el bloque `needsAttention` DEBE llevar
`newCount`, igual al número de elementos de sus siete listas; `0`, con las siete
listas vacías, si no entró nada pendiente aunque queden elementos pendientes de
antes.

## R13
CUANDO termina `POST /api/import`, el bloque `needsAttention` DEBE llevar
`pendingTotal`, igual al `total` que daría la consulta en ese momento (lo nuevo
más lo que ya estaba pendiente).

## R14
SI falla el cálculo del bloque `needsAttention` (al empezar o al terminar la
importación) ENTONCES el sistema DEBE terminar la importación igual, con los
archivos guardados como sin la feature, y devolver el bloque con `newCount: 0`,
`pendingTotal: null`, las siete listas vacías y `error: { code, message }`.

## R15
El sistema DEBE publicar en `docs/api-contract.md` la consulta y el bloque
`needsAttention` del informe de `POST /api/import`.

---

## Cobertura de `como_se_que_esta_bien`

| Frase del intent | R |
|---|---|
| 1. Un dudoso de cuenta propia que entra al importar se ve al terminar, cuál es | R2, R11, R12 |
| 2. Lo mismo con una compra de MyInvestor no segura y un vencimiento sin capital | R2, R11 |
| 3. Cuando resuelvo uno, deja de salir como pendiente | R7 |
| 4. Días después sin resolver nada, lo pendiente sigue saliendo | R8 |
| 5. Una importación sin nada dudoso dice que no hay nada que mirar | R12 |
| 6. Las tres sumas salen igual que antes: solo avisa | R9, R10 |

## Procedencia

- R1 — (delegado) El humano cedió «dónde se ve»; decido una consulta aparte que
  se puede pedir en cualquier momento, además del informe (R11). Sale de «en un
  solo sitio, sin ir pantalla por pantalla» y de «se sigue viendo después».
  `total` es (añadido) menor: lo necesita la frase 5 para decir «nada».
- R2 — (humano) Sale de «reúne ... los movimientos dudosos de cuenta propia, las
  compras de inversión de MyInvestor que no son seguras, los movimientos de
  depósito dudosos». Usa las mismas reglas de lectura que `GET /api/movements`
  (F57, F62, F71): no detecta nada nuevo («que no quiero: detectar tipos nuevos»).
- R3 — (humano) Sale de «los descuadres de saldo, las filas que el banco no pudo
  leer». Solo los `pending`: un aviso marcado como revisado ya está resuelto.
- R4 — (humano) Sale de «los traspasos con más de una pareja posible». Misma
  función que `GET /api/transfers/ambiguous`, que desde 2026-10-16 incluye
  también la pareja única cuyos conceptos no dicen traspaso (ADR-036).
- R5 — (humano) Sale de «los tramos sin datos». Mismos tramos que
  `GET /api/last-imports` (F69).
- R6 — (humano) Sale de la frase 5, aplicada a la consulta.
- R7 — (humano) Sale de la frase 3 y de «que la aplicación resuelva nada sola:
  decido yo». Solo vale lo que ya existe para resolver: no se añade ninguna forma
  nueva (ver `decisions.md` punto 4).
- R8 — (humano) Sale de «lo que no resuelvo se sigue viendo después ... hasta que
  lo resuelva» y de la frase 4.
- R9 — (humano) Sale de «esto solo avisa». (añadido) menor: lo garantiza un test,
  como en F62/F69/F71.
- R10 — (humano) Sale de la frase 6 y de «que cambie cómo se cuenta ningún
  movimiento» (que no quiero).
- R11 — (delegado) El humano cedió «dónde se ve» y «cómo se sabe qué ha entrado en
  cada importación». Decido: el informe de la importación lleva el bloque, y «lo
  que ha entrado» es lo que está pendiente al terminar y no lo estaba al empezar,
  comparando la consulta antes y después de la importación, sin guardar nada.
  Medido en la base (`decisions.md`): la base no guarda qué movimientos son de qué
  importación, solo el instante de cada archivo. Alternativa descartada: una tabla
  de importaciones (ver `design.md §6`).
- R12 — (humano) Sale de la frase 5 («dice que no hay nada que mirar») y de la
  frase 1 («se ve que hay uno por mirar»).
- R13 — (añadido) El humano no lo pidió. Sin él, una importación que no trae nada
  nuevo diría «nada que mirar» aunque sigan pendientes cosas de antes (hoy 14,
  ver `decisions.md`). ← REVISAR EN APROBACIÓN.
- R14 — (añadido) El humano no dijo qué pasa si el cálculo falla. Propongo lo mismo
  que la detección de traspasos (F40) y el cierre de la importación: la
  importación no se rompe y el error viaja en el bloque.
- R15 — (añadido) El contrato lo exige `CLAUDE.md` del workspace: el backend es
  dueño del contrato y el frontend construye contra él.

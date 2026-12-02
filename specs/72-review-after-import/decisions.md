# Decisiones — F72 `review-after-import`

> **Esto es lo único que necesitas leer para aprobar.** Los otros tres archivos
> (`requirements` / `design` / `tasks`) son material del implementer y del reviewer.
> Si algo de aquí no te convence, dilo y se cambia ahí; no hace falta que los abras.

**Qué hace:** una consulta nueva que reúne en una sola respuesta los siete tipos de cosas dudosas que la app ya detecta, y un apartado nuevo en el informe de cada importación con las que han entrado en esa importación. **No detecta nada nuevo, no resuelve nada sola, no guarda nada y no cambia ninguna suma.** El frontend no se toca.

**Lo que saldría hoy en tu base** (medido el 2026-12-01 con la API en marcha, solo lecturas a `GET /api/movements` página a página, `/api/import/warnings`, `/api/transfers/ambiguous` y `/api/last-imports`): **14 en total** — 9 compras de MyInvestor sin certeza y 5 meses sin foto en productos. Dudosos de cuenta propia, depósitos dudosos, descuadres, filas ilegibles, traspasos con varias parejas y tramos de cuentas: **0**.

---

## 🔴 Confirma o corrige (6)

| # | Decisión | Alternativa si no te gusta |
|---|---|---|
| 1 | **(lo delegaste) Se ve en los dos sitios:** una consulta que pides cuando quieras, con todo lo pendiente, y en el informe de la importación solo lo que ha entrado en ella, más cuántas quedan pendientes en total. | Solo la consulta: el frontend la pide después de importar, pero no sabría separar lo nuevo de lo de antes. |
| 2 | **(lo delegaste) «Lo que ha entrado» = lo que está pendiente al acabar la importación y no lo estaba al empezar.** No se guarda nada. Medido: la base no apunta qué movimientos son de qué importación, solo el instante de cada archivo (20 instantes en 10 días; los archivos de una misma importación, a segundos; un día con tres a hasta 35 minutos), así que por ahí no se distinguen bien. Un movimiento antiguo que se vuelve dudoso por lo que acaba de entrar sale como nuevo. | Una tabla de importaciones y una columna en cada movimiento con la importación que lo trajo: la consulta podría decir «entró el día X». Cuesta una migración y unos 3 requisitos más. |
| 3 | **(SIN DECIDIR) Lo dudoso que ya está en la base sale en la consulta desde el primer día** (hoy, los 14). En el informe no: la primera importación solo te enseña lo que entre con ella. | Solo lo que entre desde ahora: se guarda la fecha de arranque y lo anterior no sale nunca. Los 14 quedarían sin mirar; unos 2 requisitos más. |
| 4 | **Lo que no tiene forma de resolverse se queda en la consulta para siempre:** las compras sin certeza (en la F71 cerraste que no se deshacen desde la app), un vencimiento cuyo archivo de producto no llega nunca y un tramo que de verdad está vacío. Hoy son los 14. Propongo **otra feature** con una marca por elemento de «lo he mirado, está bien». | Meter la marca aquí: tabla nueva, ruta para ponerla y quitarla, unos 4 requisitos más; la feature pasaría de 15 y habría que partirla igual. |
| 5 | **(SIN DECIDIR) Solo lo que la app ya detecta.** Devoluciones, Bizum y familia, pagos excepcionales y movimientos idénticos el mismo día, fuera: cada uno, su feature con su regla, y se suma a esta consulta. | Meter uno ya: su regla sin discutir y unos 4 requisitos más; pasaría de 15. |
| 6 | **Nombres a aprobar:** ruta `GET /api/needs-attention`; listas `ownershipDoubtful`, `uncertainPurchases`, `doubtfulDeposits`, `balanceMismatches`, `unparsedRows`, `ambiguousTransfers`, `gaps` y `total`; en el informe, `needsAttention` con `newCount` y `pendingTotal`. **No abarca** ningún tipo nuevo ni ninguna forma de resolver. Evito la palabra `review`: ya nombra la revisión de categorías (`pending_review`) y los avisos revisados (`reviewed`). Si los apruebas, van a `docs/vocabulary.md`. | Otros nombres que prefieras; mientras no haya, se describe entero. |

## ✅ Ya las cerraste tú (5)

- **Se revisa después de cada importación, no una sola vez**, y lo que no resuelves se sigue viendo después.
- **Entran los siete tipos que ya se detectan:** dudosos de cuenta propia, compras de MyInvestor sin certeza, movimientos de depósito dudosos, descuadres, filas ilegibles, traspasos con varias parejas y tramos sin datos.
- **Resuelves tú**, con lo que ya existe: decir si un movimiento es tuyo, marcar un aviso como revisado, enlazar un traspaso.
- **Solo avisa:** ninguna suma cambia.
- **El frontend va después**, en su sesión.

## 🧪 Cómo se comprobará que está hecho

| Tu frase de «cómo sé que está bien» | Se comprueba ejecutando |
|---|---|
| Un dudoso de cuenta propia que entra al importar se ve al terminar, cuál es | El test que importa un extracto inventado con uno y mira el apartado del informe |
| Lo mismo con una compra no segura y un vencimiento sin capital | El test que importa los dos y los ve como nuevos |
| Cuando resuelvo uno, deja de salir | El test que lo resuelve (tuyo/no tuyo, aviso revisado, traspaso enlazado) y vuelve a pedir la consulta |
| Días después, lo pendiente sigue saliendo | El test que vuelve a pedir la consulta otro día y tras otra importación |
| Una importación sin nada dudoso dice que no hay nada | El test que importa sin dudosos, con otros pendientes de antes, y ve 0 |
| Las sumas salen igual que antes | El test que compara las tres sumas antes y después, el que comprueba que no escribe nada, y la suite entera (`pnpm test`) |
| (añadido) El total pendiente en el informe; si el cálculo falla la importación sigue; el contrato lo publica | Un test por cada uno |
| (añadido, aprobado por el humano el 2026-12-02 tras la revisión 1) La consulta saca los movimientos con la misma forma que la lista de movimientos de hoy | El test que compara cada movimiento de la consulta con el de `GET /api/movements` |
| (añadido, aprobado por el humano el 2026-12-02 tras la revisión 1) Lo que ya estaba pendiente antes de importar no sale como nuevo en el informe | El test que importa con algo ya pendiente y comprueba que no cuenta como nuevo |

## ⚙️ Técnicas — decididas, no necesitan tu visto bueno (4)

1. **Usa exactamente las mismas reglas que las pantallas de hoy**: no puede decir que algo es dudoso y que la lista de movimientos diga otra cosa.
2. **Si el cálculo de este apartado falla, la importación se guarda igual** y el informe dice el error, como pasa con la detección de traspasos.
3. **Un movimiento que es dudoso por dos motivos sale en las dos listas** y cuenta dos (hoy no hay ninguno).
4. **Sin tabla ni columna nueva**: no hay migración que aplicar.

## 📌 Consecuencias que te tocan a ti (no son código)

- **Aprobar o cambiar los nombres del punto 6** antes de implementar.
- **Decidir si se abre la feature de la marca «lo he mirado» (punto 4)**; si no, los 14 de hoy saldrán siempre en la consulta.
- **Para verlo en la app hace falta una sesión del frontend** cuando el contrato esté publicado.

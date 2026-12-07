# Decisiones — F73 `needs-attention-checked`

> **Esto es lo único que necesitas leer para aprobar.** Los otros tres archivos
> (`requirements` / `design` / `tasks`) son material del implementer y del reviewer.
> Si algo de aquí no te convence, dilo y se cambia ahí; no hace falta que los abras.

**Qué hace:** una marca de «lo he mirado» que pones y quitas elemento a elemento en lo que no tiene otra forma de resolverse; con la marca, el elemento deja de salir como pendiente en `GET /api/needs-attention` y en el informe de la importación. Lleva **una tabla nueva** (una migración) y **dos rutas**. **No cambia qué se detecta como dudoso, no toca las formas de resolver que ya existen, no cambia ninguna suma ni el frontend.** 14 requisitos.

**Medido hoy** (2026-12-06, solo lecturas a la API en marcha): **14 pendientes**, todos marcables: 9 compras de MyInvestor sin certeza y 5 tramos sin foto en 4 productos (tres de ellos abarcan varios meses, uno casi un año). Depósitos dudosos y tramos de cuentas: 0.

---

## 🔴 Confirma o corrige (6)

| # | Decisión | Alternativa si no te gusta |
|---|---|---|
| 1 | **(lo delegaste) Se marcan tres tipos, los que no tienen otra forma de resolverse:** compras sin certeza, movimientos de depósito dudosos y tramos sin datos (de productos y de cuentas). Los otros cuatro se rechazan con un error: se resuelven como hasta ahora. | Solo los dos que hay hoy (compras y tramos de productos): un depósito dudoso sin archivo posible saldría siempre. |
| 2 | **(lo delegaste) Cómo se identifica lo marcado:** un movimiento, por su número; un tramo, por su cuenta o producto **y sus dos fechas exactas**. Medido: la importación nunca borra ni rehace movimientos, y un tramo de producto solo existe entre la primera y la última foto, así que no crece con el tiempo; solo encoge o se parte si llega la foto de un mes de en medio. Si eso pasa, **lo que queda vuelve a salir como pendiente** (y como nuevo en el informe). | Marcar mes a mes: al llegar un mes de en medio, el resto sigue marcado. Cuesta partir y juntar marcas, unos 2 requisitos más. |
| 3 | **(añadido, de tu frase 5) Una marca cuyo elemento ya no aparece se borra al terminar la siguiente importación** (la que trae el archivo que faltaba la borra ella misma). Mientras tanto no sale en ningún sitio ni cuenta. | Dejarla guardada para siempre sin efecto: si ese movimiento volviera a ser dudoso más tarde por otro motivo, saldría ya marcado sin que lo vieras. |
| 4 | **(lo delegaste) La nota es opcional**, hasta 500 caracteres, igual que al dar por revisada una fila ilegible (F54). Para cambiarla, quitas la marca y la pones de nuevo. | Nota obligatoria: un error más si la mandas vacía. |
| 5 | **(lo delegaste) La consulta enseña lo marcado aparte**, en un bloque con las tres listas, cada elemento con su nota y su fecha, y su propio total; **no** cuenta en el total de pendientes. Hace falta para que el frontend te deje quitar la marca. | Quitarlo sin más y una ruta aparte para listar las marcas: una ruta más. |
| 6 | **Nombres a aprobar:** rutas `POST /api/needs-attention/checks` y `DELETE /api/needs-attention/checks/:id`; en el cuerpo `list` (el nombre de la lista), `movementId`, `accountId`, `productId`, `from`, `to`, `note`; en la consulta el bloque `checked` con su `total`, y en cada elemento `check` con `id`, `note` y `checkedAt`; tabla `NeedsAttentionCheck` y su tipo `NeedsAttentionCheckList`. **No abarca** dar por revisado un aviso (eso es `reviewed`, F54) ni ninguna forma de resolver existente. Si los apruebas, van a `docs/vocabulary.md`. | Otros nombres que prefieras; mientras no haya, se describe entero. |

## ✅ Ya las cerraste tú (5)

- **Solo para lo que no tiene forma de resolverse**: decir si un movimiento es tuyo, revisar un aviso o enlazar un traspaso siguen siendo la forma de resolver lo suyo.
- **Las compras sin certeza siguen fuera de los totales** (F71): la marca no cambia cómo se cuenta nada.
- **La app no marca nada sola.**
- **La marca se quita y el elemento vuelve a salir.**
- **El frontend va después**, en su sesión. El nombre de la feature, aprobado.

## 🧪 Cómo se comprobará que está hecho

| Tu frase de «cómo sé que está bien» | Se comprueba ejecutando |
|---|---|
| Doy por mirada una compra sin certeza: deja de salir y el total baja en uno | El test que la marca y vuelve a pedir la consulta |
| Lo mismo con un mes sin dato de un producto | El test que marca un tramo de producto inventado |
| Quito la marca y vuelve a salir | El test que la quita y la busca en los pendientes |
| Tras otra importación sigue sin salir y no cuenta como nuevo | El test que marca, importa otro extracto y mira el apartado del informe |
| Si cambia o se resuelve solo, no queda marca colgando | Tres tests: el archivo que faltaba llega y la marca se borra; una compra que deja de serlo no sale en ningún sitio; un tramo con otras fechas no queda cubierto |
| Las sumas, igual que antes | El test que compara las tres sumas antes, con y sin la marca, y la suite entera |
| (añadido) Depósito dudoso; errores 400, 404 y 409; nota de 500; contrato | Un test por cada uno |

## ⚙️ Técnicas — decididas, no necesitan tu visto bueno (4)

1. **Solo se puede marcar lo que la consulta enseña ahora como pendiente**: lo demás da 404, y marcar dos veces da 409 sin tocar la primera marca.
2. **La consulta sigue sin escribir nada**: las marcas solo se escriben con las dos rutas y se borran al final de la importación. Si ese borrado falla, la importación y su informe salen igual.
3. **La nota entra en lo que vigila el guardián `src/no-real-data.test.ts`**, como la de F54.
4. **Si un día se borrara un movimiento, una cuenta o un producto, su marca se va con él.**

## 📌 Consecuencias que te tocan a ti (no son código)

- **Aplicar la migración a tu base** con `pnpm run prisma:migrate` (o al desplegar): solo crea la tabla nueva, vacía.
- **Aprobar o cambiar los nombres del punto 6** antes de implementar.
- **Hasta la sesión del frontend, los 14 de hoy se marcan llamando a la ruta a mano.**

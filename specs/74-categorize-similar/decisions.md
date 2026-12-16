# Decisiones — F74 `categorize-similar`

> **Esto es lo único que necesitas leer para aprobar.** Los otros tres archivos
> (`requirements` / `design` / `tasks`) son material del implementer y del reviewer.
> Si algo de aquí no te convence, dilo y se cambia ahí; no hace falta que los abras.

**Qué hace:** casi todo ya existe (cambiar la categoría de varios movimientos a la vez, crear una regla y ver antes qué movería). **Falta una sola cosa: que, dado un movimiento, el backend diga cuáles son «de lo mismo».** La feature añade esa consulta, **de solo lectura**: no categoriza nada, no cambia reglas, ni el cierre automático, ni las propuestas de regla, ni ninguna suma. **Sin tabla ni columna nueva.** La pregunta en pantalla es del frontend, en su sesión. 14 requisitos.

**Medido hoy** (2026-12-16, consultas de solo lectura a tu base), con el mismo texto que ya usan las propuestas de regla:

- De 1.711 gastos e ingresos, **23 no dan texto** (todas sus palabras llevan números o queda muy corto).
- **Acierta:** de 119 textos que juntan dos o más movimientos ya categorizados por ti o por una regla, **106 los tienen todos en la misma categoría**.
- **Falla en 13**, de tres clases: **5** son transferencias o bizum a (o de) una misma persona, que tú repartes entre categorías según para qué fue; **1** es el texto genérico de una pasarela de pago que comparten varias tiendas; **7** son una misma tienda que tienes en dos categorías (en 6 es uno contra uno; en la más grande, 3 de unos 370).
- Como nada se cambia sin que lo elijas en la lista, un fallo cuesta desmarcar; con una regla, se repetiría solo en cada importación.

---

## 🔴 Confirma o corrige (6)

| # | Decisión | Alternativa si no te gusta |
|---|---|---|
| 1 | **(lo delegaste) Sí hace falta algo en el backend, y es lo mínimo:** una consulta que, para un movimiento, devuelve su texto y la lista de los otros que lo contienen. Hoy ese texto solo se ve dentro de una propuesta de regla, y solo si junta 3 o más movimientos sin regla. | **Nada en el backend** y la feature entera al frontend: allí se copia la regla de los cinco pasos que saca el texto y se busca con el buscador de movimientos. Cuesta tener dos definiciones de «lo mismo» que pueden separarse (y el buscador compara un poco distinto que las reglas). |
| 2 | **(lo delegaste) «De lo mismo» = contiene el mismo texto que propondría una regla** (el de las propuestas, con su mínimo de 5 letras), del mismo tipo (gasto con gasto, ingreso con ingreso), de cualquier banco. | Misma descripción entera sin contar los números: listas más cortas, deja fuera variantes de la misma tienda y no evita las tres clases de fallo. |
| 3 | **DECIDIDO POR EL HUMANO el 2026-12-16 (aprobó la hoja tal cual, con la recomendación): al decir que sí, solo se cambian los que ya hay**, con los que elijas en la lista; quedan como puestos a mano. El backend sirve igual para las dos opciones: se decide en la sesión del frontend. | **Además crear una regla**, para que los que lleguen se categoricen solos: no respeta lo que desmarques, repetiría en cada importación los fallos de arriba sin preguntarte, y para 756 de tus movimientos ya hay una regla con ese mismo texto (crearla daría error). |
| 4 | **(lo delegaste) Entran en la lista todos, con su categoría y de dónde salió** (sin categoría, `Otros` del cierre, por regla, puesta a mano), también los que no cuentan en las sumas. Así ves los puestos a mano antes de tocarlos. Qué sale marcado de entrada lo decide el frontend; propongo: todo menos lo puesto a mano. | **Solo los sin categoría o en `Otros`:** hoy la pregunta saldría al categorizar unos 145 movimientos en vez de casi 9 de cada 10, pero no serviría para corregir los ya categorizados. |
| 5 | **Nombres a aprobar:** ruta `GET /api/movements/:id/similar`; en la respuesta `movementId`, `matchText` (el texto, mismo nombre que en las reglas) y `movements`; en cada elemento `movementId`, `accountId`, `description`, `bookingDate`, `amount`, `categoryId`, `categoryName` y `categorySource`. Nuevo solo `similar`: **abarca** «los otros que contienen el mismo texto»; **no abarca** cambiar nada. Si los apruebas, van a `docs/vocabulary.md`. | Otro nombre para la ruta (por ejemplo `same-text`); mientras no haya, se describe entero. |
| 6 | **(añadido) Si de un movimiento no sale texto, o es de importe 0, no hay lista** y por tanto no hay pregunta (hoy, 23 movimientos). | Usar entonces la descripción entera: con números de referencia dentro, casi nunca encontraría otro. |

## ✅ Ya las cerraste tú (5)

- **La aplicación pregunta, no lo hace sola**: te dice cuáles y cuántos, y tú dices sí o no.
- **Lo primordial es que los datos sean fiables**: mejor desmarcar que categorizar mal.
- **No cambian las reglas, el cierre automático ni las propuestas de regla.**
- **Las sumas no cambian**, solo el reparto por categoría.
- **El frontend va después**, en su sesión. El nombre de la feature, aprobado.

## 🧪 Cómo se comprobará que está hecho

| Tu frase de «cómo sé que está bien» | Se comprueba ejecutando |
|---|---|
| Me dice cuántos y cuáles antes de tocarlos | El test que pide la lista de un movimiento inventado y mira quién entra y quién no, y el que comprueba que preguntar no escribe nada |
| Cuando digo que sí, esos quedan con la categoría y los no elegidos no cambian | El test que pide la lista, cambia el tocado y dos de cuatro, y mira los otros dos |
| Cuando digo que no, solo cambia el que he tocado | — es del frontend (no mandar los demás); en el backend lo cubre el test de que preguntar no escribe nada |
| Si no tiene otros, no se me pregunta | El test de la lista vacía |
| Lo puesto a mano no cambia sin verlo en la lista | El test que comprueba que cada elemento dice de dónde salió su categoría |
| Las sumas, igual que antes | El test que compara las tres sumas antes y después de cambiar los elegidos |
| (añadido) Sin texto, errores 400/404, mismo texto que la propuesta, contrato | Un test por cada uno |
| (añadido, aprobado por el humano el 2026-12-16 tras la revisión 1) La lista va entera y en el orden de `Movements`, lo más reciente primero | El test que pide la lista y compara su orden con el de `GET /api/movements` |

## ⚙️ Técnicas — decididas, no necesitan tu visto bueno (3)

1. **La lista se calcula al pedirla, con la misma función y la misma comparación que las reglas**; no se guarda nada.
2. **La lista va entera y en el orden de `Movements`** (lo más reciente primero).
3. **Para cambiar los elegidos se usa el cambio de varios a la vez que ya existe.**
   ⚠️ *Efecto:* admite 200 por petición; con más (hoy, una sola tienda), el frontend manda varias y, si una falla, las anteriores ya quedaron hechas.

> **Aprobada por el humano el 2026-12-16 sin cambios** («me parece bien hacerlo así»), nombres del punto 5 incluidos.

## 📌 Consecuencias que te tocan a ti (no son código)

- **Decidir el punto 3** (solo los que hay, o también regla) antes de la sesión del frontend.
- **Aprobar o cambiar los nombres del punto 5** antes de implementar.
- Nada que migrar ni aplicar a tu base.

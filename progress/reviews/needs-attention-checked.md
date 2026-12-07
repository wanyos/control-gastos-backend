## Review — 2026-12-06

**Veredicto:** CHANGES_REQUESTED

### Cambios requeridos

1. `src/modules/needs-attention/needs-attention.checks.test.ts` — **R1, en su rama `accountId`, sin test.** El punto 1 de `decisions.md` hace marcables los tramos de cuentas, y R1 y el primer `acceptance` dicen «`accountId` o `productId`». Ningún test hace un `POST /api/needs-attention/checks` con `accountId` que responda 201 (`grep accountId` en los tests del módulo: solo aparece en el 400 de la línea 349 y en el 404 de la línea 395). Eso deja sin comprobar la clave `account:` de `gapCheckKey`, la clave única `[accountId, gapFrom, gapTo]` y la clave ajena a `Account`. Hay que añadir un test que marque un tramo de una cuenta (se puede montar como en `needs-attention.test.ts:465`, con `lastImportedAt`), compruebe el 201 con `accountId` y `productId: null`, que el tramo sale de `gaps`, que entra en `checked.gaps` y que `total` baja en uno.
2. `src/modules/import/import.service.ts:535-538` — **lo que pasa si algo falla en la importación no tiene test, y el contrato lo promete** (`docs/api-contract.md:4181-4183`; punto 2 de las decisiones técnicas de `decisions.md`). Son dos casos: (a) si falla una de las dos lecturas, no se borra ninguna marca; (b) si falla el borrado, el bloque `needsAttention` sale igual. El test de F72 `if computing needsAttention fails the import stands and the block carries the error` (`needs-attention.import.test.ts:335`) corre sin ninguna marca guardada, así que no comprueba (a). Si alguien quita el `return` adelantado, la importación borraría todas las marcas del humano y ningún test se pondría en rojo. Hay que añadir: un test con una marca guardada y el matcher roto de ese test que compruebe que la marca sigue en la base; y otro con `vi.spyOn` sobre `deleteMany` de `app.prisma.needsAttentionCheck` lanzando un error que compruebe que el bloque `needsAttention` y el resto del informe salen iguales. El implementer ya apuntó el caso (b) en su informe como «sin test».

### Comprobado sin hallazgos

- **Requirements ↔ tests:** de R1 a R14, todos tienen al menos un test concreto, salvo la rama `accountId` de R1 (hallazgo 1). Lo he comprobado leyendo `needs-attention.checks.test.ts`, el diff de `needs-attention.import.test.ts`, `needs-attention.docs.test.ts` y `needs-attention.test.ts`. Los tests comprueban salidas concretas (cuerpo del 201, listas, `total`, `checked`, filas de la tabla) y corren en las bases desechables `gastos_test_*`.
- **`tasks.md`:** de T1 a T14, todas en `[x]`.
- **Cada lote tocó solo los archivos de su lista `Archivos:`.** `git status` muestra solo archivos de las listas del Lote A y del Lote B, más `tasks.md`. Los otros tres son ajenos a los lotes: `feature_list.json` es del leader (`checks`); `docs/roadmap.md` y `progress/current.md` traen cambios del leader de fuera de la F73.
- **`checks` ↔ tabla 🧪 de `decisions.md`:** coinciden. Hay un check por cada frase, tres para la frase 5, uno por cada fila «(añadido)» (depósito, 400, los dos 404, 409, nota y contrato) y `pnpm test` para «y la suite entera». Ninguno se ha aflojado ni sobra.
- **Lección 2:** `docs/data-model.md` tiene el diagrama ER (con una nota sobre la relación con `INVESTMENT_PRODUCT`), el enum, las relaciones inversas, el bloque Prisma de la subsección F73 y la tabla de sus tres claves naturales. Todo coincide con `prisma/schema.prisma` y con la migración. «Columnas reservadas» no aplica: es una tabla nueva y tiene escritor.
- **Lecciones 3 y 5:** no hay fixtures `.xls` ni `.pdf`. Los conceptos, importes, nombres de producto y notas de los tests y del contrato son inventados. `NeedsAttentionCheck.note` está en `comparedColumns`. No hay ningún dato del humano en los archivos que van a git.
- **Arquitectura y convenciones:** el servicio y las rutas siguen la separación por capas (las rutas no importan Prisma), las propiedades de más se rechazan con `assertOnlyAllowedBodyProperties` y los errores usan `ValidationError`, `NotFoundError` y `ConflictError`. Los dos servicios del módulo se importan el uno al otro, pero solo dentro de funciones: `architecture.test.ts` y `oxlint` pasan. No hay `console.log` ni TODO.
- **Documentos que la feature ha vuelto falsos:** he buscado con `git grep` «Solo existe el `GET`», «No hay ruta para», «Nothing is stored», «eight keys» y `needs-attention` fuera de `progress/` y `specs/`. Las frases de §`GET /api/needs-attention` que dejaban de ser verdad están corregidas en el contrato. Las demás apariciones son de otros endpoints. ADR-047 lleva la línea que remite a ADR-048, y su «sin tabla» describe solo la F72.
- **Vocabulario:** los nombres de ruta, campo, tabla y enum están en `docs/vocabulary.md` con fecha 2026-12-06. «Guardián», «tramo», «marca» y «aviso» ya estaban aprobados.
- **`./init.sh`:** la primera pasada salió con exit 1 porque otra ejecución de la suite tenía cogido el bloqueo de PostgreSQL (`lockTestSuite`, `src/lib/test-db.ts:358`). No es un fallo de la feature. La segunda pasada salió con exit 0: tsc OK, lint OK, format:check OK, `Test Files 106 passed (106)`, `Tests 1613 passed (1613)`.
- **`./init.sh --checks`:** `Checks: 16 de 16 en verde.`, exit 0. Los 15 checks que filtran por nombre muestran `Tests 1 passed | N skipped`: cada uno ejecutó su test.
- **CHECKPOINTS C1-C7.** C1 y C2: una sola feature en `in_progress`. C3: sin dependencias nuevas. C4: hay camino feliz y camino de error, salvo los de los hallazgos 1 y 2. C4 bis no aplica: la feature no cambia cómo se leen los archivos de Drive, y el informe dice por qué no hay prueba real. C5 se comprueba al cerrar. C6: contrato actualizado y el cambio no rompe nada (`checked` es una clave nueva). C7: los cuatro archivos del spec, el bloque 🔴 con 6 puntos y cada uno con su alternativa, 14 requirements en EARS, procedencia de R1 a R14 clasificada. Ninguna escritura en la base `gastos`: no se ha aplicado ninguna migración y los tests corren en `gastos_test_*`.

## Review 2 — 2026-12-06

**Veredicto:** APPROVED
Comprobado: acceptance/requirements ↔ tests, arquitectura, convenciones,
verificación, CHECKPOINTS C1-C8. Checks: 16 de 16 en verde.
Sin hallazgos.
Resumen de cierre: `progress/summaries/needs-attention-checked.md`.

### Cómo se comprobó que los dos hallazgos de la revisión 1 quedan resueltos

- **Solo cambiaron los dos archivos de test.** `ls -l --time-style=full-iso`: tras la revisión 1 (19:32:11) solo se modificaron `needs-attention.checks.test.ts` (19:32:50) y `needs-attention.import.test.ts` (19:33:27). El resto de `src/` es anterior (`import.service.ts` 19:23, `needs-attention.checks.service.ts` 19:17, el resto entre 19:14 y 19:25). `git status` muestra el mismo conjunto de archivos que en la revisión 1.
- **Los tests nuevos se ponen en rojo si se rompe lo que vigilan.** En una copia del proyecto en la carpeta temporal de la sesión (no en el repositorio; la copia se borró al terminar), con la suite contra las bases desechables `gastos_test_*`. Primero, sin cambios: `Tests 23 passed (23)` en los dos archivos. Después, un cambio cada vez:
  1. `import.service.ts:537`: si falla la lectura del final, borrar las marcas como si no casara ninguna → `× if one of the two reads of needsAttention fails, the import deletes no check`, `Tests 1 failed | 9 passed (10)`.
  2. `import.service.ts:557-561`: quitar el `try/catch` de `deleteStaleChecksSafely` → `× if deleting the checks fails, the needsAttention block and the rest of the report come out the same`, `Tests 1 failed | 9 passed (10)`.
  3. `needs-attention.checks.service.ts:75`: `storedCheckKey` con `accountId: null` (la marca de un tramo de cuenta deja de casar) → `× checking a gap between two imports of an account takes it out of gaps and lowers total by one`, `Tests 1 failed | 12 passed (13)`.
  4. `needs-attention.checks.service.ts:162`: guardar la marca de tramo con `accountId: null` → el mismo test en rojo, `Tests 1 failed | 12 passed (13)`.
- **`./init.sh`** → exit 0. tsc OK, lint OK, format:check OK, `Test Files 106 passed (106)`, `Tests 1616 passed (1616)`.
- **`./init.sh --checks`** → exit 0, `Checks: 16 de 16 en verde.` Cada uno de los 15 checks que filtran por nombre muestra `Tests 1 passed | N skipped`.
- Datos de los tests nuevos inventados (cuenta `Cuenta inventada de ahorro` con `syntheticIban()`, conceptos `INTERES FICTICIO …`, fondos `Fondo inventado …`). Nada se ha escrito en la base `gastos`.

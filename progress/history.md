# Bitácora histórica (append-only)

> Cada vez que se cierra una sesión, su resumen se añade aquí.
> No edites entradas anteriores. Solo añades al final.

---

<!--
Plantilla para cada entrada nueva:

## YYYY-MM-DD — Feature N: nombre_de_la_feature
- **Agente:** quién/qué modelo
- **Plan:** descripción breve del enfoque tomado
- **Cambios:** lista de archivos tocados (alto nivel, no diff)
- **Verificación:** resultado de ./init.sh, número de tests
- **Cierre:** estado final de la feature, próxima feature
-->

## 2026-07-08 → 2026-07-10 — Tarea directa: english-migration

- **Agente:** implementer (verificación final: leader)
- **Plan:** migrar el dominio de español a inglés (schema Prisma + migración
  init reescrita para reset + rutas/mensajes/comentarios), sin cambiar
  comportamiento ni infraestructura.
- **Cambios:** `prisma/schema.prisma` (Categoria/Gasto → Category/Expense),
  `prisma/migrations/20260707171322_init/migration.sql`, `src/routes/gastos.ts`
  → `src/routes/expenses.ts`, `src/app.ts` (prefix `/api/expenses`),
  traducciones en server/health/plugins/lib/prisma.config.
  Detalle: `progress/impl_english-migration.md`.
- **Verificación:** `prisma generate` OK; `typecheck` 0 errores. 2026-07-10:
  usuario ejecutó `prisma migrate reset --force` (esquema inglés aplicado);
  smoke-test niveles 2-3 de docs/verification.md en verde (health, health/db,
  POST 201, GET, 400 sin `amount`, 404, DELETE 204; BD limpia al terminar).
- **Cierre:** completa y verificada end-to-end. No era feature de
  `feature_list.json` (tarea directa). Siguiente: configurar test runner y
  luego feature 1 (bootstrap).

## 2026-07-10 — Feature 1: bootstrap (+ fix init.sh y tarea test-runner)

- **Agente:** leader (orquestando) + implementer + reviewer (Claude).
- **Plan:** sesión en tres tramos: (a) desbloquear `./init.sh` en Windows;
  (b) tarea directa test-runner (configurar Vitest y portar el smoke-test
  manual a tests automáticos); (c) feature 1 `bootstrap` en flujo simple —
  el proyecto ya existía, así que el enfoque fue verificar cada criterio de
  aceptación contra la realidad con evidencia ejecutable, sin reconstruir
  nada ni robar trabajo a la feature 2 (migración a `modules/`).
- **Cambios:**
  - init.sh (leader): el alias falso `python.exe` de la Microsoft Store
    engañaba a `command -v`; ahora se comprueba que el binario responde a
    `--version` (fallback a Node). Post-cierre (leader): añadida también
    normalización del casing del cwd con `cygpath -m` — vitest 4.1.10 falla
    si la letra de unidad va en minúscula (`c:/`), y algunos shells heredan
    ese casing; verificado init.sh verde desde ambos casings.
  - test-runner (implementer, APPROVED): `vitest@4.1.10` + `vitest.config.ts`,
    scripts `test`/`test:watch`, 8 tests de integración (`buildApp()` +
    `app.inject()` contra Postgres real): `src/routes/health.test.ts` y
    `src/routes/expenses.test.ts`. Leader actualizó docs/stack.md (§Testing)
    y docs/verification.md. Informes: impl_/review_test-runner.md.
  - Feature 1 bootstrap (implementer): **0 cambios en código fuente y 0
    dependencias nuevas** — los 4 criterios ya se cumplían; se produjo la
    evidencia (arranque real `npm run dev` → /health y /health/db 200;
    stack.md contrastado dato a dato con `npm ls`; init.sh verde; árbol de
    src/ coincidente archivo a archivo con el estado presente de
    architecture.md). Se detectó y limpió un servidor dev huérfano en :3000.
    Primer veredicto del reviewer: **REJECTED** (quedaron watchers `tsx
    watch` vivos y el informe afirmaba una limpieza completa falsa);
    corregido (3 árboles de proceso matados de verdad, verificación por
    lista de procesos Win32_Process, informe reescrito con la lección de
    re-parenting en Windows) → **APPROVED** en re-review. Informes:
    impl_/review_/resumen_bootstrap.md.
- **Verificación:** `bash ./init.sh` → stack node (v24.11.0), typecheck 0
  errores, tests 8/8, `[OK] Entorno listo` (re-ejecutado también por el
  reviewer). Arranque real demostrado y proceso parado sin huérfanos.
- **Cierre:** feature 1 `bootstrap` → **done** en feature_list.json.
  ⚠️ Decisión pendiente del humano: colisión del puerto 5432 (PostgreSQL
  17.6 nativo de Windows responde en localhost:5432 en lugar del contenedor
  `gastos-postgres`; app y tests usan coherentemente el nativo) — parar el
  servicio nativo o remapear el contenedor (ej. 5433) y ajustar
  DATABASE_URL. Próxima feature: 2 `fundamentos` (SDD: requiere spec_author
  y aprobación humana antes de implementar).

## 2026-07-10 — Tarea directa: resolver colisión de puerto de PostgreSQL

- **Agente:** leader (solo configuración; decisión tomada por el humano:
  remapear el contenedor, no parar el servicio nativo).
- **Cambios:** `docker-compose.yml` → `5434:5432` (5433 también estaba
  ocupado, por el relay de WSL/Docker); `DATABASE_URL` en `.env` y
  `.env.example` → `localhost:5434`; docs/stack.md (§BD reescrita: colisión
  resuelta, razón del 5434) y docs/verification.md (puerto del smoke).
- **Verificación:** contenedor recreado y healthy en 5434;
  `prisma migrate deploy` aplicó la migración init a la BD del contenedor
  (estaba vacía); `SELECT version()` vía DATABASE_URL → "PostgreSQL 17.9 on
  x86_64-pc-linux-musl" (es el contenedor, ya no el nativo de Windows);
  `./init.sh` → typecheck OK + 8/8 tests + `[OK] Entorno listo`.
- **Cierre:** app y tests trabajan contra el contenedor. El PostgreSQL
  nativo de Windows sigue corriendo con su BD `gastos` residual (sin uso;
  el humano puede pararlo o borrarla cuando quiera).

## 2026-07-10 → 2026-07-11 — Feature 2: fundamentos (SDD) + tarea directa lint-tooling

- **Agente:** leader (orquestando) + spec_author + implementer + reviewer.
- **Plan:** flujo SDD completo. (a) spec_author redactó
  `specs/fundamentos/` (R1-R18 en EARS con procedencia, design, T1-T25);
  (b) puerta humana: aprobado el 2026-07-11 sin cambios (R3 valores de env
  inválidos y R10 404 de router normalizado ENTRAN; R18 se dio por
  satisfecho vía tarea directa); (c) implementer ejecutó las tasks en
  orden; (d) reviewer validó trazabilidad R↔test re-ejecutando todo.
  Durante la revisión del spec, el humano pidió adelantar el lint tooling
  como tarea directa.
- **Cambios:**
  - lint-tooling (implementer, APPROVED): ESLint 10 flat config +
    typescript-eslint 8 + Prettier 3 + eslint-config-prettier; scripts
    `lint`/`lint:fix`/`format`/`format:check`; cero reformateo en `src/`.
    Leader actualizó docs/conventions.md y docs/stack.md. Informes:
    impl_/review_lint-tooling.md.
  - Feature 2 fundamentos (implementer; T1-T25 completadas, T22 N/A por el
    lint ya hecho):
    - `src/config/env.ts` — `loadConfig()` tipado que valida al arrancar y
      acumula todos los problemas en un mensaje; fail-fast en `server.ts`
      (stderr + exit 1); `process.env` centralizado (adiós lecturas
      dispersas en app/server/lib).
    - `src/errors/app-error.ts` (`AppError`, `NotFoundError`,
      `ValidationError`) + `src/plugins/error-handler.ts`
      (`setErrorHandler` + `setNotFoundHandler`): formato único de error
      `{ statusCode, code, message }`; 500 genérico sin filtrar detalles.
    - Migración a `modules/` (ADR-004): `expenses/`
      (routes/service/schema/types, service único punto de acceso a Prisma
      vía accessor `expensesDb`) y `health/`; `src/routes/` eliminado; los
      8 tests movidos sin tocar asserts.
    - `src/architecture.test.ts` — guardián de invariantes (R4, R11, R12,
      R13).
    - Docs: api-contract.md §Errores nueva (códigos estables + nota
      no-breaking), architecture.md (ADR-005 patrón de errores, ADR-006
      validación de env a mano, árbol sin `(nueva)`, notas de realidad),
      stack.md y verification.md (referencias a `src/modules/*`).
    - Suite: de 8 → **35 tests**. Informes:
      impl_/review_/resumen_fundamentos.md.
- **Verificación:** `npm test` 35/35; `typecheck`/`lint`/`format:check`
  exit 0; `bash ./init.sh` → `[OK] Entorno listo` (re-ejecutado también
  por el reviewer). Smoke real: `npm run dev` responde /health, /health/db
  y 404 normalizado; sin `DATABASE_URL` → exit 1 con mensaje claro;
  `PORT`/`LOG_LEVEL` inválidos → exit 1 listando ambos problemas. Procesos
  `tsx watch` matados por PID y verificados por lista de procesos
  (Win32_Process) + puerto 3000 libre.
- **Cierre:** feature 2 `fundamentos` → **done** (reviewer APPROVED sin
  cambios requeridos; resumen en `progress/resumen_fundamentos.md`).
  Observaciones no bloqueantes anotadas en `review_fundamentos.md` para el
  leader: nota obsoleta en conventions.md §Manejo de errores, pie de
  stack.md §Variables de entorno desactualizado, placeholder en
  related-projects.md, assert histórico redundante en expenses.test.ts.
  Próxima feature: no quedan features pendientes en `feature_list.json`;
  esperar el siguiente `intent` del humano.

## 2026-07-11 — Tarea directa: reorganización de progress/ y regla de nombres en inglés

- **Agente:** leader (solo harness/docs). Decisiones del humano: subcarpetas
  sin prefijo; renombrar la feature "fundamentos" → "foundations".
- **Cambios:** `progress/` organizado por tipo — `implementations/`,
  `reviews/`, `summaries/` (y `explorations/` para el futuro); `current.md`
  e `history.md` quedan en la raíz. Renombrados a inglés:
  `specs/fundamentos/` → `specs/02-foundations/`, `name` de la feature 2 →
  `foundations`, `docs/resumen-template.md` → `docs/summary-template.md`.
  Referencias actualizadas en `.claude/agents/*` (leader, implementer,
  reviewer, spec_author — este último ahora reporta bloqueos en
  `progress/current.md`), `CHECKPOINTS.md` (C8) y
  `docs/{specs,verification,conventions,architecture,api-contract}.md`.
  Regla codificada en `docs/conventions.md` §Idioma: nombres de archivos y
  carpetas SIEMPRE en inglés; solo la prosa de los documentos va en español.
  Corregida de paso la nota obsoleta de conventions.md §Manejo de errores
  ("aún no implementado" → implementado por foundations).
- **Verificación:** `./init.sh` → `[OK] Entorno listo` (su paso 3 valida
  `specs/02-foundations/` contra el nombre nuevo); 35/35 tests.
- **Cierre:** los informes históricos NO se editaron (history.md es
  append-only; las rutas citadas en su contenido reflejan la época en que
  se escribieron). Siguiente: commits del trabajo pendiente.

## 2026-07-20 — Feature 3: drive-connection (SDD)

- **Agente:** leader (orquestando) + spec-author + implementer + reviewer.
- **Verificación:** `bash ./init.sh` → typecheck OK + **61 tests** en verde +
  `[OK] Entorno listo` (re-ejecutado por el reviewer). Suite hermética: verde sin
  credenciales reales de Drive y sin red (placeholders en `vitest.config.ts` +
  arranque lazy del plugin).
- **Cierre:** feature 3 `drive-connection` → **done** (reviewer APPROVED, 0
  problemas bloqueantes; review en `progress/reviews/drive-connection.md`, informe
  del implementer en `progress/implementations/drive-connection.md`). Pendiente
  del humano: **T25** (smoke real contra su Drive + pasos manuales de
  `specs/03-drive-connection/design.md` §10). Próxima feature: 4 `drive-structure`
  (SDD, `pending`: requiere spec-author y aprobación humana antes de implementar).

### Resumen de cierre

Fecha de cierre: 2026-07-20
Intención original: `feature_list.json` -> feature `drive-connection`, bloque `intent`
Spec (SDD): `specs/03-drive-connection/`

#### Qué hace ahora la app que antes no

El backend ya sabe hablar con tu Google Drive. Al arrancar valida que las tres
credenciales OAuth de Drive están puestas (si falta alguna, no arranca y te dice
exactamente cuáles faltan, sin tocar la red). El cliente de Drive queda disponible
para toda la app como `fastify.drive`, listo para que la feature 4 lo use sin
volver a resolver el auth. Y hay un endpoint nuevo, `GET /health/drive`, que
comprueba bajo demanda si de verdad se llega a Drive. Antes el backend no tenía
ninguna forma de conectarse a Drive.

Importante: esto es solo la tubería de conexión. No crea carpetas ni sube/mueve
archivos (eso es la feature 4). La única llamada real a Drive es `about.get`, para
saber "conecto / no conecto" y con qué cuenta.

#### Por dónde se usa (puntos de entrada)

- `GET /health/drive` — 200 `{ "status": "ok", "drive": "up" }` si Drive responde;
  503 `{ "status": "error", "drive": "down" }` si no. No tumba la app cuando Drive
  falla. La cuenta conectada (email) se registra en el log, nunca en la respuesta.
- `fastify.drive` — el cliente de Drive v3, disponible en cualquier ruta/plugin
  registrado después. Es lo que consumirá la feature 4.
- `node scripts/get-drive-refresh-token.mjs` — script de un solo uso (lo ejecutas
  tú una vez) para obtener el refresh token tras el consentimiento OAuth.

#### Dónde está el código (para revisión directa)

| Qué | Archivo:línea |
|-----|---------------|
| Fábrica del cliente + auth OAuth2 + scope | `src/lib/drive.ts:10,18,31` |
| Comprobación de conexión (devuelve el email) | `src/lib/drive.ts:110` |
| Mapeo de errores a mensaje fijo (sin fuga de tokens) | `src/lib/drive.ts:38-67` |
| Plugin que expone `fastify.drive` (sin handshake) | `src/plugins/drive.ts:22-30` |
| Registro del plugin en la app | `src/app.ts:26` |
| Endpoint `GET /health/drive` | `src/modules/health/health.routes.ts:26-38` |
| Validación de las 3 variables al arrancar | `src/config/env.ts:66-92` |
| Error de dominio `DriveConnectionError` (503) | `src/errors/app-error.ts:29-33` |
| Placeholders que hacen hermética la suite | `vitest.config.ts:14-19` |
| Guardianes (.env.example sin secretos, sin `files.*`) | `src/architecture.test.ts:66,77` |
| Tests unitarios del cliente de Drive | `src/lib/drive.test.ts` |
| Tests del endpoint y del logueo del email | `src/modules/health/health.test.ts:42-102` |
| Tests del arranque lazy del plugin | `src/plugins/drive.test.ts` |

#### Cumplimiento de la intención

Por cada punto del `como_se_que_esta_bien` del `intent`:

- ✅ "Arranca con las credenciales configuradas y establece conexión sin
  intervención en cada arranque" -> el refresh token deja que la librería renueve
  el access token sola; verificado en `src/lib/drive.test.ts:36` (R4). La conexión
  real end-to-end la valida tu smoke test (T25).
- ✅ "Falta o es inválida una credencial -> lo detecta y falla con mensaje claro"
  -> `loadConfig` lista todas las que faltan sin llamar a la red; verificado en
  `src/config/env.test.ts:86-132` (R2, R3).
- ✅ "Cuando compruebo la conexión, me dice si llega a Drive o no" ->
  `GET /health/drive` 200/503 sin tumbar la app; verificado en
  `src/modules/health/health.test.ts:43 y 85` (R9, R10).
- ✅ "Cualquier feature futura reutiliza la conexión sin volver a resolver el auth"
  -> `fastify.drive` decorado por plugin `fp`; verificado en
  `src/plugins/drive.test.ts:22,29` (R7).

Y los `que_no_quiero`:

- ✅ "No crear carpetas ni subir/leer/mover archivos" -> guardián de alcance:
  `src/lib/drive.ts` no contiene `files.*`; `src/architecture.test.ts:77` (R17).
- ✅ "No guardar credenciales ni tokens en el código ni el repo" -> `.env.example`
  solo con placeholders, guardado por test; `src/architecture.test.ts:66` (R14).
  Los mensajes de error nunca filtran el token; `src/lib/drive.test.ts:66` (R12).

#### Decisiones que se tomaron por ti

- (delegado) **Auth = OAuth2 con refresh token de larga duración** (no Service
  Account, que no funciona con un Drive personal). ADR-007 en
  `docs/architecture.md:207`.
- (delegado) **Librería = `@googleapis/drive`**, no el monolito `googleapis`
  (~85x más pesado); y NO se declara `google-auth-library` aparte (se usa el
  `auth` reexportado). `package.json:34`, ADR-007.
- (delegado) **Variables en forma anidada** `drive: { clientId, clientSecret,
  refreshToken }` y la comprobación con `about.get`. `src/config/env.ts:5-9`,
  `src/lib/drive.ts:112`.
- (añadido) **Tabla de diagnóstico de 4 síntomas** (`invalid_grant`,
  `invalid_client`, `accessNotConfigured`, `insufficientPermissions`) con mensaje
  fijo y accionable cada uno; pediste "un mensaje claro", esto lo hace concreto.
  `src/lib/drive.ts:38-44` (R19). En especial `invalid_grant` avisa de que el
  token caducó (app dejada en "Testing").
- (añadido) **El email de la cuenta conectada se registra en el log** (no en la
  respuesta HTTP) para que detectes si consentiste con la cuenta equivocada.
  `src/modules/health/health.routes.ts:31` (R20).

#### Qué NO se tocó / quedó fuera

- No se crean carpetas ni se suben/mueven archivos: es la feature 4.
- `about.get` pide solo `fields: 'user'`; el aviso de cuota (`storageQuota`) queda
  para la feature 4 (la que sube archivos).
- No se tocó `.env` (tus secretos locales) ni la línea del gestor de paquetes de
  `docs/stack.md`.
- El handler central de errores no se tocó: `DriveConnectionError` funciona por
  `instanceof AppError`.

#### Notas para el futuro

- **Pendiente tuyo (T25):** haz los pasos manuales de `specs/03-drive-connection/design.md`
  §10 (Google Cloud Console) y ejecuta `node scripts/get-drive-refresh-token.mjs`.
  EL PASO QUE MÁS IMPORTA: publicar la app "In production"; si la dejas en
  "Testing", el refresh token caduca cada 7 días. Luego `pnpm dev` + `curl
  http://localhost:3000/health/drive` debe dar `{"status":"ok","drive":"up"}`, y el
  log debe mostrar TU cuenta.
- El scope es Drive completo (restringido): si el refresh token se filtra, alcanza
  todo tu Drive. Es una decisión que aceptaste con las alternativas delante
  (revocable en myaccount.google.com/permissions).
- Umbral de ADR-006 (config a mano vs. librería): con Drive vas por 7 variables;
  reevaluar de verdad cuando la feature 4 llegue a 8 y aparezca la primera variable
  que no sea un string plano. Nota en `docs/architecture.md:199-205`.

## 2026-07-25 — Feature 4: drive-structure (SDD)

- **Agente:** leader (orquestando) + spec-author + implementer + reviewer.
- **Plan:** flujo SDD completo con dos puertas de aprobación humana. spec-author
  redactó `specs/04-drive-structure/` (R1-R28 en EARS + design + T1-T20); la 1ª puerta
  cambió el modelo de identidad de banco a "Drive es el registro; crear es
  explícito" (R23-R28 nuevos) y la 2ª aprobó el umbral de sugerencia (Levenshtein
  ≤ 2, desempate alfabético). El implementer ejecutó las tasks en orden; el reviewer
  validó trazabilidad R↔test re-ejecutando todo.
- **Cambios (alto nivel):** creado `src/lib/drive-structure.ts` (servicio interno
  `files.*`: `ensureBankYearFolders`, `resolveBankFolder`, `createBank`,
  `uploadFile`, `moveFileToProcessed`, `findFolder`/`ensureFolder` idempotentes con
  lock en memoria, `normalizeBankName`/`validateYear`/`suggestBank` puras) +
  `drive-structure.test.ts` (26 casos con dobles, sin red). `GOOGLE_DRIVE_ROOT_FOLDER_ID`
  obligatoria (`env.ts`, `vitest.config.ts`, `env.test.ts`). Nueva clase
  `UnknownBankError` (`UNKNOWN_BANK`, 404). `driveErrorMessage` exportado de
  `drive.ts`. Guardianes de arquitectura (no `prisma`, no auth-wiring). Docs:
  ADR-008, `stack.md`, `api-contract.md` (`UNKNOWN_BANK` reservado, servicio
  interno), `.env.example`. Informe: `progress/implementations/drive-structure.md`.
- **Verificación:** `bash ./init.sh` → typecheck OK + **95 tests** en verde
  (baseline 61 + 34 nuevos) + `[OK] Entorno listo` (re-ejecutado por el reviewer).
  Suite hermética: verde sin credenciales reales de Drive y sin red (dobles del
  cliente + placeholder en `vitest.config.ts`). `format:check` verde.
- **Cierre:** feature 4 `drive-structure` → **done** (reviewer APPROVED; review en
  `progress/reviews/drive-structure.md`, resumen en
  `progress/summaries/drive-structure.md`). Pendiente del humano: **T20** (smoke
  real: crear `notas-banco/` a mano, pegar su fileId en `.env`, dar de alta un
  banco). ⚠️ Observación no bloqueante (ajena a la feature): `pnpm lint` roto por un
  bump sin commitear en `package.json` (`typescript ^6.0.3 → ^7.0.2`,
  `typescript-eslint 8.63 → 8.65`; typescript-eslint 8.65 no soporta TS 7.0) —
  `init.sh` no usa lint y está verde; alinear versiones y actualizar `docs/stack.md`
  es decisión de dependencias del humano. No quedan features `pending` en
  `feature_list.json`: esperar el siguiente `intent` del humano.

### Resumen de cierre

Fecha de cierre: 2026-07-25
Intención original: `feature_list.json` → feature `drive-structure`, bloque `intent`
Spec (SDD): `specs/04-drive-structure/`

#### Qué hace ahora la app que antes no

Ahora el backend sabe organizar físicamente el Drive del dueño para la ingesta:
asegura la estructura `notas-banco/<banco>/<año>/procesados/` colgando de una raíz
que tú creas a mano, sube archivos nuevos a la carpeta del banco/año, y mueve un
archivo a `procesados/` cuando se da por procesado. Antes solo sabía **conectarse**
a Drive (feature 3); no tocaba carpetas ni archivos.

Punto clave decidido por ti en la puerta: **Drive es el registro de bancos**. Un
banco existe si existe su carpeta bajo la raíz. La operación normal (asegurar/subir/
mover) **exige** que el banco exista y falla ruidosamente si no —con la lista de
bancos conocidos y una sugerencia del más parecido—, en vez de crear una carpeta
equivocada por un typo. Dar de alta un banco es una acción aparte y deliberada.

Es un **servicio interno** (funciones en `src/lib/`), sin endpoints de API: el
consumidor será la futura feature de ingesta, no el frontend.

#### Por dónde se usa (puntos de entrada)

Funciones públicas de `src/lib/drive-structure.ts` (reciben `fastify.drive` y
`fastify.config.driveRootFolderId` por parámetro; no hay HTTP):

- `ensureBankYearFolders(client, rootFolderId, bank, year)` — asegura
  `<banco>/<año>/procesados` (el banco debe existir) y devuelve los tres ids.
- `createBank(client, rootFolderId, bank)` — **único** camino de alta de un banco
  (idempotente).
- `resolveBankFolder(client, rootFolderId, bank)` — resuelve el banco existente o
  lanza `UnknownBankError`.
- `uploadFile(client, folderId, file)` — sube un archivo nuevo, devuelve su fileId.
- `moveFileToProcessed(client, fileId, folders)` — mueve el archivo a `procesados/`.
- `normalizeBankName`, `validateYear`, `suggestBank` — validación/ayuda puras.

#### Decisiones que se tomaron por ti

- (humano, puerta 2026-07-24) **Drive es el registro de bancos; crear es explícito.**
  La ruta normal exige que el banco exista (`resolveBankFolder`); el alta es una
  función aparte (`createBank`). Elegido sobre un flag `{create:true}` para que un
  typo no cree basura.
- (delegado) **Raíz por variable de entorno obligatoria** `GOOGLE_DRIVE_ROOT_FOLDER_ID`,
  validada al arrancar; el backend nunca crea la raíz. Campo hermano de `drive`.
- (delegado) **Servicio interno, sin endpoints.** No se abre superficie HTTP sin
  auth sobre un Drive con scope completo.
- (delegado) **Error nuevo `UnknownBankError`** (`UNKNOWN_BANK`, 404), distinguible
  de `ValidationError` (400) y `DriveConnectionError` (503).
- (delegado) **Idempotencia/carrera:** de-dup por la carpeta más antigua + lock en
  memoria por proceso (límite honesto: multi-instancia puede duplicar, pero de forma
  inofensiva).
- (añadido) **Rango de año fijo 2000-2100** (tests deterministas) y **umbral de
  sugerencia Levenshtein ≤ 2 con desempate alfabético** (aprobado en la 2ª puerta).

#### Qué NO se tocó / quedó fuera

- No lee ni parsea el contenido de los archivos, ni importa nada a la base de datos.
- No detecta "N nuevos" ni dispara la importación (eso es la feature de ingesta).
- No re-monta la conexión con Drive: consume `fastify.drive` de la feature 3.
- No crea la carpeta raíz `notas-banco/` (la creas tú a mano; ver `design.md §9`).
- No expone endpoints HTTP (los códigos `UNKNOWN_BANK` y `DRIVE_CONNECTION_ERROR`
  quedan **reservados** en el contrato).

#### Notas para el futuro

- **Pendiente tuyo (T20, smoke real):** crea `notas-banco/` en tu Drive, pega su
  fileId en `.env` como `GOOGLE_DRIVE_ROOT_FOLDER_ID`, y da de alta al menos un banco
  (subcarpeta a mano o `createBank`). El contacto real con Drive llegará con la ingesta.
- **Bloqueo de lint ajeno a la feature:** el árbol trae un bump sin commitear en
  `package.json` (`typescript ^6.0.3 → ^7.0.2`, `typescript-eslint 8.63 → 8.65`), y
  esa versión de typescript-eslint no soporta TS 7.0, así que `pnpm lint` falla al
  cargar el config (antes de mirar código). `init.sh` (tsc + tests) no usa lint y
  está verde. Conviene alinear versiones y actualizar `docs/stack.md` (aún dice
  `typescript@^6.0.3`).
- **`console.warn` diagnóstico** en `findFolder` cuando Drive tiene carpetas
  homónimas: exigido por el spec; las funciones son puras y no tienen logger. A
  migrar si algún día reciben uno.

## 2026-08-04 — Feature 5: drive-read (no-SDD)

- **Agente:** leader (orquestando) + implementer + reviewer. Feature **no-SDD**
  (sin spec formal; medida contra `intent` + `acceptance`).
- **Qué hace:** primera lectura de archivos de banco desde Drive, **sin parsear y
  sin base de datos**. `GET /api/ingesta/pending` detecta pendientes recorriendo
  TODAS las carpetas de banco (descubiertas dinámicamente de la raíz, no lista
  fija); `POST /api/ingesta/process` descarga cada pendiente tal cual, guarda una
  copia local gitignoreada en `var/drive-read/<banco>/<año>/<archivo>` y, solo si
  la copia se escribió, mueve el original a `procesados/` (reusa la f4). Fallo por
  archivo aislado. Consume f3 (conexión) y f4 (estructura).
- **Cambios (alto nivel):** nuevas ops de lectura en `src/lib/drive-structure.ts`
  (`listBankFolders`, `listYearFolders`, `listPendingFiles`, `downloadFileContent`)
  + módulo `src/modules/ingesta/` (routes + service + types) + tests con dobles.
  Guardianes: ingesta sin `prisma`, `.gitignore` tapa el volcado. **ADR-009**
  (endpoints HTTP sin auth, razonado frente al servicio interno de ADR-008);
  `api-contract.md` §Ingesta (los 2 endpoints; `DRIVE_CONNECTION_ERROR` ya en el
  cuerpo). Informe: `progress/implementations/drive-read.md`; resumen:
  `progress/summaries/drive-read.md`.
- **Smoke real Nivel 3 (2026-08-04, leader + humano):** end-to-end contra el Drive
  real → `pending` detectó `bankinter/2026/Movimientos_3_8_2026.xlsx`, `process` lo
  descargó (copia local de 8.548 bytes), lo movió a `procesados/` y `pending` volvió
  a 0. **El smoke cazó un fallo de configuración** invisible para los tests con
  dobles: `GOOGLE_DRIVE_ROOT_FOLDER_ID` en el `.env` tenía la **URL completa** de la
  carpeta en vez del fileId, así que `files.list` daba 404. Se endureció con
  **`normalizeDriveFolderId`** (`src/config/env.ts`): acepta el fileId pelado, la URL
  `/drive/folders/<id>` y `open?id=<id>`, extrayendo el id al arrancar. También se
  normalizó el campo `path` del response a barras `/` (antes salía con `\` en Windows).
- **Verificación:** `bash ./init.sh` → typecheck OK + **123 tests** en 11 archivos +
  `[OK] Entorno listo`; `lint` y `format:check` verdes. Sin red (dobles + tempdir);
  privacidad confirmada (`git check-ignore` sobre el volcado; ningún dato bancario
  trackeado). Sin variables de entorno ni dependencias nuevas.
- **Cierre:** feature 5 `drive-read` → **done** (reviewer APPROVED, review en
  `progress/reviews/drive-read.md`; los retoques post-review —normalización de la raíz
  y del `path`— con puertas verdes y smoke real superado). Límites conocidos (ADR-009):
  listas con `pageSize 1000` sin `nextPageToken`; la copia local se sobrescribiría con
  dos pendientes homónimos en el mismo banco/año (el original en Drive nunca se pierde).
  No quedan features `pending`: la siguiente (parser + modelo de datos del primer banco
  → BD) espera el `intent` del humano.

## 2026-08-04 — Feature 6: bankinter-parser (no-SDD)

- **Agente:** leader (orquestando) + implementer + reviewer. No-SDD (contra `intent` + `acceptance`).
- **Qué hace:** parsea un `.xlsx` de Bankinter (la copia local que dejó la f5) a
  movimientos estructurados, **sin base de datos ni persistencia**. Salta el
  preámbulo, extrae el IBAN, mapea las columnas reales y vuelca el resultado a un
  JSON local gitignoreado. `POST /api/parser/bankinter` (read-only: no persiste, no
  toca Drive, no mueve).
- **Modelo (ajustado a las columnas reales tras el smoke):** `MovimientoParseado {
  fechaContable, fechaValor (ISO), descripcion, importe (number con signo), saldo
  (number), divisa, tipo 'ingreso'|'gasto' }` dentro de `BankinterParseResult {
  banco, cuentaIban, movimientos[], noReconocidas[] }`. El extracto real trae
  `Fecha contable | Fecha valor | Descripción | Importe | Saldo | Divisa` (no
  `Concepto`/`Tipo de movimiento`, que eran etiquetas del preámbulo); se quitaron
  esos campos y se añadieron `saldo`/`divisa`. El `saldo` (saldo corrido) reforzará
  el dedup en la feature de persistencia.
- **Cambios (alto nivel):** módulo `src/modules/bankinter/` (parser + service +
  routes + types + fixture) + tests con fixture sintético (sin datos reales, sin
  red). Dependencia **`exceljs@^4.4.0`** (ADR-010; elegida sobre SheetJS `xlsx` por
  CVEs sin parchear). Guardián: parser sin `prisma`; `var/parsed/` en `.gitignore`.
  `api-contract.md` (endpoint + modelo), `architecture.md` (ADR-010). Informe:
  `progress/implementations/bankinter-parser.md`; resumen:
  `progress/summaries/bankinter-parser.md`.
- **Smoke real Nivel 3 (2026-08-04, leader + humano):** `POST /api/parser/bankinter`
  sobre la copia local real → **39 movimientos, 0 no reconocidas**, IBAN extraído,
  fechas ISO, importe con signo, saldo, divisa EUR, tipo por signo. Volcado en
  `var/parsed/bankinter/2026/...json` (gitignoreado).
- **Verificación:** `bash ./init.sh` → typecheck OK + **146 tests** + `[OK]`; lint y
  format verdes. Privacidad confirmada (volcado gitignoreado; ningún dato real
  trackeado).
- **Cierre:** feature 6 `bankinter-parser` → **done** (reviewer APPROVED, review en
  `progress/reviews/bankinter-parser.md`). No bloqueante: un importe `0` cae hoy en
  `ingreso` (el acceptance no define el cero). No quedan features `pending`. La
  siguiente es la **persistencia** (guardar los movimientos en BD + dedup), que el
  humano ya está diseñando en `docs/data-model.md` (esquema Account/Category/Movement
  con `importHash`, `pending_review`, traspasos como dos filas).

## 2026-08-06 — Feature 8: data-model (SDD)

> Informe completo del implementer:
> [`progress/implementations/data-model.md`](implementations/data-model.md).
> Review: [`progress/reviews/data-model.md`](reviews/data-model.md).
> Resumen de cierre: [`progress/summaries/data-model.md`](summaries/data-model.md).

- **Agente:** leader (orquestando) + spec-author + **puerta humana (4 correcciones)**
  + implementer + reviewer. SDD: `specs/08-data-model/{requirements,design,tasks}.md`
  fue la fuente de verdad, no el `acceptance` original.
- **Qué hace:** fija la **base de datos real del flujo de dinero**. Reemplaza el
  `Expense` + `Category` placeholder del bootstrap por `Account` / `Category`
  (jerárquica, un nivel) / `Movement`, en inglés y alineado con el parser (f6/f7).
  Expone `/api/accounts` (POST, GET, GET `:id`), `/api/categories` (POST, GET) y
  `/api/movements` (**solo GET**), más el servicio reutilizable de auto-alta de
  cuenta que consumirá la importación.
- **Las cuatro correcciones humanas en la puerta (todas respetadas):**
  1. **No hay endpoint de traspasos.** Un traspaso son **dos movimientos ordinarios
     que ya llegan de los extractos** (gasto en origen, ingreso en destino),
     enlazados por `transferId`; crearlos por API los duplicaría. Sin
     `createTransfer`, sin `POST /transfer`, sin `MovementType.transfer`, sin enum
     ni columna `direction`. `transferId` queda como **columna reservada** (nadie la
     escribe todavía; el emparejado es una feature posterior).
  2. **No hay alta ni borrado manual de movimientos.** El módulo `movements` es de
     **solo lectura**: entran únicamente por importación. `Movement` nace
     `origin=imported` / `status=pending_review`. R12, R14-R17 retirados.
  3. **El saldo se LEE del extracto**, no se suma: `balanceAfter` del movimiento más
     reciente (`bookingDate DESC, daySequence DESC`). La suma desde `initialBalance`
     es solo el plan B de una cuenta sin saldo corrido importado.
  4. **`Movement.daySequence`** (posición dentro del `bookingDate`) entra en la clave
     del índice único parcial de dedup. Sin ella, las **tres** líneas idénticas
     legítimas `TRANS INM/ OTRO BANCO −850,00` del mismo día de la muestra real se
     habrían tomado por duplicados: −2.000 € perdidos en silencio.
- **Cambios (alto nivel):** `prisma/schema.prisma` reemplazado (6 enums + 3 modelos);
  migración `20260806191700_data_model` con **DROP + CREATE** y los **dos índices en
  SQL crudo** (dedup parcial `WHERE origin='imported'` y raíz de categorías con
  `NULLS NOT DISTINCT`, Postgres 17); módulos nuevos `accounts/`, `categories/` y
  `movements/`; **borrado** `src/modules/expenses/`; errores nuevos `ConflictError`
  (409) y `MissingAccountDataError` (422, **reservado**); helpers de dominio
  `deriveMovementTypeFromAmount`, `computeAccountBalance`, `computeTotals`;
  `architecture.test.ts` endurecido (árbol nuevo, rutas sin `prisma`, `movements`
  read-only, `/api/expenses` → 404, tablas viejas ausentes en BD). **Sin
  dependencias ni variables de entorno nuevas.**
- **Docs:** `api-contract.md` (**breaking change** visible + modelos y endpoints
  nuevos + códigos `CONFLICT` y `MISSING_ACCOUNT_DATA`), `data-model.md` reescrito al
  modelo final (cierra sus puntos abiertos 1 y 2), `architecture.md` con **ADR-011**
  y el árbol actualizado. `stack.md` sin cambios.
- **Verificación:** `bash ./init.sh` → typecheck OK + **197 tests** en 16 archivos +
  `[OK] Entorno listo` (la suite estaba en 146); `lint` y `format:check` verdes.
  Además, historial de migraciones aplicado sobre una **BD limpia** creada al efecto
  (`migrate deploy` → solo `Account`/`Category`/`Movement`; `migrate status` al día;
  `migrate diff` → *empty migration*, **sin drift** pese a los índices fuera del
  schema). Trazabilidad de los **27 requirements vigentes** (R1-R11, R3b, R13,
  R18-R20, R25-R37) en el informe; **R32 y R36 son de proceso** (checklist del
  reviewer, sin superficie ejecutable) y de **R18** el "no existe endpoint" lo
  verificó el reviewer sobre el diff.
- **Cierre:** feature 8 `data-model` → **done** (reviewer **APPROVED**). **Breaking
  change** asumido: `/api/expenses*` responde 404 y las tablas del bootstrap
  desaparecen (eran placeholder sin datos). Aún **no consumido por el frontend**.
  Límites conocidos anotados en ADR-011: un día del extracto partido entre dos
  descargas reempezaría en `daySequence = 1` (duplicado **visible**, no pérdida);
  `GET /api/movements` sin paginación; carrera pendiente de blindar en
  `findOrCreateAccountFromMetadata` cuando la importación lo llame. La siguiente es
  la **importación** (mapear el JSON del parser a la BD invirtiendo el array de
  Bankinter, auto-alta de cuenta, dedup y mover a `procesados/`); después,
  **categorización por reglas** y **detección de traspasos**.

## 2026-08-11 — Feature 9: investments-data-model (SDD)

> Informe completo del implementer:
> [`progress/implementations/investments-data-model.md`](implementations/investments-data-model.md).
> Review: [`progress/reviews/investments-data-model.md`](reviews/investments-data-model.md).
> Resumen de cierre: [`progress/summaries/investments-data-model.md`](summaries/investments-data-model.md).

- **Agente:** leader (orquestando) + spec-author + **puerta humana (2 decisiones
  confirmadas)** + implementer + reviewer. SDD:
  `specs/09-investments-data-model/{requirements,design,tasks}.md` (28 requirements,
  20 tasks) fue la fuente de verdad, no el `acceptance` original.
- **Qué hace:** llena el hueco que la feature 8 dejó reservado a propósito — ahora
  la base de datos sabe guardar **inversiones**. `InvestmentProduct` es la
  abstracción única del producto (banco, nombre, tipo, divisa, alta y cierre) con
  las **cuatro columnas del depósito dentro y nullable** (capital, TAE, ganancia
  final, vencimiento); `Valuation` es la **foto** de un producto en una fecha
  (invertido, valor de mercado, ganancia, porcentaje, efectivo sin invertir), que
  conserva la **serie** mes a mes. **Alcance idéntico al de la feature 8 con el
  flujo: solo esquema + migración.** Sin endpoints, sin parser, sin importador y
  sin servicio.
- **Las dos decisiones de la puerta humana (confirmadas tal cual las proponía el
  spec):**
  1. **Que un depósito no tenga valoraciones es regla del SERVICIO, no de la BD.**
     Se conserva el **cero SQL crudo**: los tres índices son declarativos, Prisma
     los conoce y el esquema no puede desincronizarse. Un `CHECK` además **no
     puede consultar otra tabla** (haría falta un trigger). Coste asumido y
     escrito: hoy nada impide insertar una `Valuation` sobre un `deposit`, y hay
     un test que lo deja como **límite conocido** y se pondría rojo si alguien
     añadiera el `CHECK` en silencio.
  2. **Los importes se quedan en `Decimal(10,2)`** (techo ~100 M €), heredado del
     flujo: que las dos capas tengan el mismo techo importa más que el techo. Si
     se sube, se sube **en las dos a la vez**.
- **Cambios (alto nivel):** `prisma/schema.prisma` **+77 líneas y −0** (enum
  `InvestmentProductType` de cuatro valores, `model InvestmentProduct`, `model
  Valuation` y, dentro de `Movement`, la columna reservada `productId` con su
  relación e índice); migración `20260811152117_investments` **100 % generada**,
  sin una línea de SQL a mano, sin `CHECK`, sin `DROP` ni `ALTER COLUMN` sobre el
  flujo; módulo nuevo `src/modules/investments/` con **un solo archivo**, su test
  (`investments.model.test.ts`); `architecture.test.ts` con **una entrada aditiva**
  al árbol. **Sin dependencias ni variables de entorno nuevas** → `stack.md` sin
  tocar. Deliberadamente **no** se escribió el guardián de "esta carpeta solo tiene
  un archivo": el módulo está diseñado para crecer con el servicio del importador.
- **Decisiones delegadas que cierra (ADR-012):** clave natural `(bank, name)` para
  el producto —cae el `isin`: el nombre lo escribe el humano en su propio fichero,
  luego es estable— y `(productId, date)` para la foto; **recargar el mismo fichero
  es un UPSERT** que gana el último, **al revés que el flujo**, donde un duplicado
  importado se descarta (una valoración es una medición que puede corregirse, un
  movimiento es un hecho inmutable); **`interestRate` es la TAE en PORCENTAJE**
  (`2.7500` = 2,75 %) y del depósito se guarda **una sola**, la aplicada; y ✅ el
  único punto capaz de dar un patrimonio equivocado, **`marketValue` NO incluye
  `uninvestedCash`**, confirmado por el humano y por la aritmética de las muestras
  reales (cifras **inventadas** desde la F14: `8.250,45 + 1.250,15 = 9.500,60`, con
  los `75,25 €` fuera): el
  patrimonio de un producto es **su suma**, sin doble conteo.
- **Docs:** `data-model.md` retitulado a `# Modelo de datos`, con **cinco reglas**
  (nuevas: *la valoración se lee, no se calcula* y *una aportación no se crea, se
  marca*), `## Parte 1 — Flujo` (prosa intacta) y `## Parte 2 — Inversiones` nueva;
  `architecture.md` con **ADR-012** y el árbol actualizado; `api-contract.md` con
  una nota de que la capa de inversiones **no expone endpoints todavía** (y que
  `Movement.productId` no se filtra a la respuesta: `serializeMovement` mapea campo
  a campo).
- **Verificación:** `bash ./init.sh` → typecheck OK + **220 tests** en 17 archivos
  + `[OK] Entorno listo` (la suite estaba en **197 / 16**: **+23 tests, +1 fichero,
  0 tests modificados**, que es la prueba de que la capa es aditiva); `lint` y
  `format:check` verdes; `prisma migrate dev` posterior responde *"Already in
  sync"* → **cero drift**. El reviewer verificó además de forma independiente el
  **77/0** del schema, aplicó el historial sobre una **BD limpia** creada al efecto
  y comprobó una a una las **21 referencias de línea** del mapa de trazabilidad.
  De los 28 requirements, **nueve son de proceso** (R17, R18, R19, R21, R23, R24,
  R25, R26, R27), verificados por checklist sobre el diff.
- **Cierre:** feature 9 `investments-data-model` → **done** (reviewer
  **APPROVED**). Dos desviaciones declaradas y aceptadas: se **revirtió el
  realineado de `prisma format`** sobre líneas preexistentes de `model Movement`
  para que el diff fuera estrictamente aditivo (el schema queda fuera de la forma
  canónica, como ya estaba), y las secciones de la Parte 1 de `data-model.md`
  **bajaron un nivel de encabezado** con la prosa intacta. Límites conocidos: la BD
  no impide una valoración sobre un depósito, y **renombrar** un producto en el
  fichero crearía uno nuevo dejando la serie colgando del nombre viejo (precio de
  la clave natural). Columnas reservadas sin escritor: `Movement.productId`,
  `InvestmentProduct.closedAt` y `openedAt` (esta última **sin escritor previsto**:
  el fichero no lleva el campo). ⚠️ **Deuda anotada, no aplicada:** quien escriba
  `Movement.productId` deberá excluir en esa misma feature los movimientos con
  producto de `computeTotals`, o las aportaciones mensuales seguirán contando como
  gasto. Y 📌 **deber del humano:** la cuenta corriente de MyInvestor hay que darla
  de alta **a mano** y con un `initialBalance` correcto — su extracto no trae IBAN
  ni saldo por línea, así que ese saldo inicial será el **único ancla** de esa
  cuenta. Orden acordado a partir de aquí: **F11 → F10 → F12**.

## 2026-08-11 — Tareas de harness previas a la F9 (archivadas a posteriori)

> Se añaden **después** de la entrada de la feature 9 aunque ocurrieron antes que
> ella: se quedaron en `current.md` y se archivan al cerrar la sesión, sin editar
> nada anterior (append-only).

### (1) El mapa del proyecto: `docs/roadmap.md`

- **Agente:** leader (sin tocar código de aplicación).
- **Plan:** el humano sintió que perdía el control del proyecto al leer una spec
  con decisiones que no recordaba. La causa real era otra: `docs/ideas.md` del
  workspace llevaba desde el 2026-08-04 sin actualizarse y **contradecía al código
  en cinco puntos** del modelo del flujo (cuenta de efectivo, `type = transfer`,
  alta manual de movimientos, dedup sin `daySequence`, «será la feature 6»).
- **Cambios:** nuevo [`docs/roadmap.md`](../docs/roadmap.md) — el recorrido en
  diez etapas (E0–E9) con su estado, el eje «por cada banco» que la lista plana de
  features escondía, seis cabos sueltos con su columna de «lo resuelve» y los
  deberes del humano. Cableado al harness para que se lea al empezar
  ([`AGENTS.md`](../AGENTS.md) §1 y §2, `CLAUDE.md`,
  [`.claude/agents/leader.md`](../.claude/agents/leader.md)) y **se actualice al
  cerrar** cada feature (§5, en el mismo paso en que se vacía `current.md`).
  `docs/ideas.md` corregido: las cinco divergencias marcadas con 🔄 y su fecha —no
  borradas, para ver qué se decidió y cuándo cambió—, y la tabla «de idea a
  features» rellena tras diez features vacía.
- **Verificación:** sin código; `./init.sh` en verde (197 tests, 16 ficheros).
- **Cierre:** responde a «¿por dónde voy?», la pregunta que ninguno de los otros
  cuatro documentos de estado contestaba.

### (2) Reordenar leer → parsear → guardar, y el contrato que faltaba

- **Agente:** leader.
- **Plan:** el humano preguntó si el parser debía ir a la par de la lectura y si
  debía basarse en el modelo de la BD. Revisando el código apareció un hallazgo
  urgente **porque la F10 estaba en la puerta y lo iba a cementar**:
  `ParsedMovement`, `UnparsedRow` y `ParsedMovementType` viven dentro de
  [`src/modules/bankinter/bankinter.types.ts:9`](../src/modules/bankinter/bankinter.types.ts#L9)
  y la spec de F10 los volvía a declarar, **ya divergiendo** (Bankinter emite
  `income|expense`; MyInvestor `income|expense|neutral`). La versión correcta de
  tres vías existía desde la F8 en
  [`movements.service.ts:33`](../src/modules/movements/movements.service.ts#L33)
  y los dos parsers la reimplementaban mal. El design de la F8 lo había predicho
  por escrito (`specs/08-data-model/design.md:584`).
- **Cambios:** orden nuevo **F9 → F11 → F10 → F12** (E3 y E4 intercambiadas en el
  roadmap: el modelo va antes que los parsers porque la salida del parser se
  deriva de él). Dos features nuevas en `feature_list.json`: **F11
  `parsed-movement-contract`** (saca los tipos a un módulo compartido, `balance` y
  `accountIban` opcionales, `type` a tres vías reutilizando el helper y
  `daySequence` emitido por cada parser; único cambio de comportamiento: el
  importe 0 pasa de `income` a `neutral`) y **F12 `import`**. Norma escrita en
  [`docs/conventions.md`](../docs/conventions.md) §Parsers de banco: un parser por
  banco, y **el contrato no es el modelo de la BD** aunque se derive de él. Del
  banco #3 en adelante, parser e importación son **una sola feature**.
- **Bonus — agujero de encoding:** al añadir las features, `init.sh` se puso rojo
  (`'charmap' codec can't decode byte 0x8f`): su validador de Python abría
  `feature_list.json` sin declarar encoding y en Windows caía a `cp1252`. Es el
  mismo incidente que el frontend tuvo en su feature #5 (commit `9649ec1`, «se
  ataca la causa, no el síntoma») y que al backend nunca le llegó. Arreglado igual
  que allí: `init.sh:425` → `open(..., encoding="utf-8")`, regla en
  `docs/conventions.md` §Idioma y **`.editorconfig` creado** (el backend no tenía).
- **Verificación:** `./init.sh` en verde — 197 tests, 16 ficheros, 12 features.
- **Cierre:** ⚠️ los `intent` de F11 y F12 son **borrador del agente**, marcados
  con `_intent_es_borrador` en `feature_list.json`. El QUÉ es del humano: hasta que
  los cierre no se deriva `acceptance` ni se lanza a nadie. La F10 se
  **re-especifica** contra el contrato de la F11 con changelog de cinco líneas
  (`docs/specs.md` §Regla 3), no reescribiendo el documento.

---

## 2026-08-11 — Feature 11: parsed-movement-contract (no-SDD)

> Informe completo del implementer:
> [`progress/implementations/parsed-movement-contract.md`](implementations/parsed-movement-contract.md).
> Review: [`progress/reviews/parsed-movement-contract.md`](reviews/parsed-movement-contract.md).
> Resumen de cierre: [`progress/summaries/parsed-movement-contract.md`](summaries/parsed-movement-contract.md).

- **Agente:** leader (orquestando) + **cierre del `intent` por el humano** +
  implementer + reviewer. Sin SDD: el contrato fueron el `intent` y los **10
  criterios de `acceptance`** de `feature_list.json`.
- **Qué hace:** «cómo es un movimiento parseado» deja de vivir **dentro** del
  módulo de Bankinter y pasa a un único archivo compartido que no es de ningún
  banco, [`src/lib/parsed-statement.ts`](../src/lib/parsed-statement.ts)
  (`ParsedMovementType`, `ParsedMovement`, `UnparsedRow`, `ParsedStatement<Bank>`
  y el helper `assignDaySequence`). Bankinter se queda solo con lo suyo:
  [`BankinterParseResult = ParsedStatement<'bankinter'>`](../src/modules/bankinter/bankinter.types.ts#L14).
  Un banco nuevo **se adapta al contrato**; lo que se comparte es la FORMA de la
  salida, **nunca** el código que lee el formato.
- **Las dos decisiones que cerró el humano:**
  1. **El importe 0 pasa de `income` a `neutral` aquí**, reutilizando
     [`deriveMovementTypeFromAmount`](../src/modules/movements/movements.service.ts#L33)
     de la F8 en vez de reimplementar la regla del signo. Es el **único** cambio
     de comportamiento de la feature y **cierra el cabo suelto #2** del roadmap.
  2. **`daySequence` lo emite cada parser**, no el importador: `1` es el
     movimiento **más antiguo** de su `bookingDate`. Lo único bank-specific es
     decir en qué sentido exporta el banco
     ([`statementOrder = 'newest-first'`](../src/modules/bankinter/bankinter.parser.ts#L10),
     verificado con los saldos de la muestra real: 10 000,00 − 45,37 = 9 954,63).
- **Decisiones delegadas (ADR-013 en [`docs/architecture.md`](../docs/architecture.md)):**
  el contrato vive en `lib/` («lo que usan todos y no es de nadie»; `modules/` es
  un directorio por recurso); **el dato que no viene en el fichero es `null`**,
  nunca `0` ni `''` —con la clave presente en el JSON volcado—, que es lo que
  necesita MyInvestor (no trae ni saldo ni IBAN); y el contrato **no gana nada
  más** para el importador (`origin`, `status`, `transferId`, `accountId` los pone
  él: meterlos aquí lo convertiría en el modelo de la BD).
- **Cambios (alto nivel):** dos archivos nuevos (`src/lib/parsed-statement.ts` y
  su test); `bankinter.types.ts` pierde las tres declaraciones propias;
  `bankinter.parser.ts` importa el contrato, numera con `assignDaySequence` y
  devuelve `accountIban: null` en vez de `''` cuando el extracto no lo trae.
  **Tres guardianes nuevos** en `src/architecture.test.ts`: ninguna segunda
  declaración de esos tipos en `src/`, el contrato sin BD y **sin ningún import**,
  y todo `*.parser.ts` usando el helper del signo. Docs: **ADR-013**,
  `docs/conventions.md` §Parsers de banco apuntando ya al archivo y sus líneas, y
  `docs/api-contract.md` con la nota de **breaking change** (`type` puede ser
  `"neutral"`, `daySequence` nuevo, `accountIban`/`balance` pueden ser `null`)
  **aún no consumido por el frontend**.
- **Hallazgo registrado:** **no existía** ningún test que fijara el comportamiento
  viejo del importe 0 (`0 → income`); la regla vivía solo en un ternario del
  parser. El reviewer lo confirmó con `git show HEAD`. Se añadió el test que
  faltaba, ya con el comportamiento nuevo.
- **No regresión demostrada:** el test
  `produces exactly the same movements and values as before the shared contract`
  compara con `toEqual` el **resultado entero** (5 movimientos campo a campo + la
  fila 15 no reconocida) contra los valores de la F7; el reviewer verificó que no
  es un subconjunto. Las funciones que leen el formato (cabecera, fechas,
  importes) están **intactas**.
- **Verificación:** `./init.sh` en verde — **233 tests en 18 ficheros** (línea base
  220/17: +13). `lint` y `format:check` también verdes. Sin dependencias ni
  variables de entorno nuevas; **sin tocar Prisma ni la base de datos**.
- **Cierre:** reviewer **APROBADO**; feature 11 marcada `done`. Nits del reviewer
  aplicados (rótulos de enlace de `conventions.md`, prosa «1 = el más antiguo del
  día» en vez de «el primero», y el supuesto de que `daySequence` **solo numera lo
  parseado** escrito en el contrato y en ADR-013 para quien haga la F12).
  Fuera de scope y anotados, no aplicados: renombrar `balance` → `balanceAfter` y
  `currency: ''` → nullable. **Siguiente paso acordado: re-especificar la F10
  (MyInvestor) contra este contrato** — su `design.md` §13 todavía declara
  `MyinvestorMovement`, `balanceAfter` y `providesBalance`.

---

## 2026-08-11 — Feature 10: myinvestor-statement (SDD)

> Informe completo del implementer:
> [`progress/implementations/myinvestor-statement.md`](implementations/myinvestor-statement.md).
> Review: [`progress/reviews/myinvestor-statement.md`](reviews/myinvestor-statement.md).
> Resumen de cierre: [`progress/summaries/myinvestor-statement.md`](summaries/myinvestor-statement.md).
> Spec: [`specs/10-myinvestor-statement/`](../specs/10-myinvestor-statement/decisions.md).

- **Agente:** leader (orquestando) + spec-author (re-especificación y corte) +
  implementer + reviewer. **SDD**: puerta de aprobación humana pasada el
  2026-08-11 sobre un `decisions.md` **sin ningún punto 🔴**.
- **⚠️ La antigua F10 `myinvestor-parser` se partió en dos** (aprobado por el
  humano; historial en
  [`CHANGELOG-respec.md`](../specs/10-myinvestor-statement/CHANGELOG-respec.md)):
  tenía **70 requirements** —muy por encima del tope de ~15 de `docs/specs.md`
  §2— y sus cinco puntos rojos pendientes eran **todos** del JSON de producto.
  - **F10 `myinvestor-statement`** (esta): **el extracto CSV** que genera el
    banco. Formato que no se elige.
  - **F13 `myinvestor-products`**: **los JSON de producto**, que escribe el
    humano a mano y cuyo formato **sí** se diseña. Sigue en `spec_ready`
    esperando sus cinco 🔴. **Aquí no se escribió ni una línea de eso.**
  - La numeración `R<n>` **no se tocó** al repartir: los huecos de cada spec son
    la otra feature, y cada documento dice dónde buscarlos.
  - Además, la spec se **re-especificó** antes contra el contrato de la F11
    (fuera `MyinvestorMovement`, `balanceAfter` → `balance`, fuera
    `providesBalance`, y `daySequence` nueva).
- **Qué hace:** el backend entiende el **extracto de la cuenta corriente de
  MyInvestor** (`.csv` separado por `;`) y lo convierte en movimientos
  estructurados volcados a un JSON local revisable. **Segundo banco con parser
  propio**: la norma «un parser por banco» pasa de escrita a demostrada.
  Endpoint `POST /api/parser/myinvestor` (mismo prefijo `/api/parser` que
  Bankinter). **Sin base de datos, sin Prisma, sin mover nada en Drive y sin
  interfaz.**
- **Lo que este banco NO da, dicho en voz alta:** `balance: null` en **todos** los
  movimientos y `accountIban: null` en el resultado — clave **presente y nula**,
  nunca `0`, nunca `''` y **sin ningún campo aparte que lo anuncie**
  (`providesBalance` lo descartó ADR-013). El parser **no acumula ni calcula
  ningún saldo**, ni en una variable local.
- **Conformidad con el contrato de la F11:** el módulo **consume**
  [`src/lib/parsed-statement.ts`](../src/lib/parsed-statement.ts) y solo declara
  [`MyinvestorStatementResult = ParsedStatement<'myinvestor'>`](../src/modules/myinvestor/myinvestor.types.ts#L19);
  emite `daySequence` con `assignDaySequence(drafts, statementOrder)` y
  [`statementOrder = 'newest-first'`](../src/modules/myinvestor/myinvestor.statement.parser.ts#L9)
  (verificado sobre la muestra real), con las filas de `unparsedRows` **sin
  consumir número**; y **importa** `deriveMovementTypeFromAmount` (importe 0 →
  `neutral`).
- **Decisiones delegadas (ADR-014 en [`docs/architecture.md`](../docs/architecture.md)):**
  módulo `src/modules/myinvestor/` (slug de `normalizeBankName`); CSV leído como
  texto delimitado **sin ninguna librería** (cero dependencias nuevas, y
  **prohibido** usar el parser de CSV transitivo de `exceljs`); cabecera
  localizada **por nombre** de columna con prefijo ASCII para la única acentuada;
  **el banco sale de la carpeta y el parser lo decide la extensión**
  (`.csv` → extracto; el resto → `ignored[]`); errores por archivo aislados en
  `failed[]` con respuesta **200**; y volcado determinista en
  `var/parsed/myinvestor/<año>/` con rutas **relativas**.
- **Cambios (alto nivel):** 10 archivos nuevos en `src/modules/myinvestor/`
  (tipos, formato, parser puro, servicio, ruta, fixture sintético y 4 tests);
  `src/app.ts` registra la ruta; **3 guardianes nuevos** en
  `src/architecture.test.ts` (módulo sin `prisma`, aislamiento entre módulos de
  banco, slug = nombre del módulo) y 10 entradas al árbol esperado. Docs:
  **ADR-014** + árbol, `docs/api-contract.md` con el endpoint y el modelo, y
  **`docs/dar-de-alta-un-banco.md` gana el paso que le faltaba**: dar de alta un
  banco obliga a crear **su módulo de parser**.
- **Piezas que la F13 va a consumir y que quedan construidas con el nombre y la
  ubicación que su spec da por hechos** (verificado por el reviewer, su spec no
  queda mintiendo): `parseAmountText` en `myinvestor.format.ts`, el recorrido +
  `failed[]` + `ignored[]` + aislamiento + determinismo en
  `myinvestor.service.ts`, la ruta en `myinvestor.routes.ts` y
  `FailedFile`/`IgnoredFile` en `myinvestor.types.ts`.
- **Verificación:** `./init.sh` en verde — **280 tests en 22 ficheros** (línea
  base 233/18: **+47 tests, +4 ficheros**). `lint`, `format:check` y `typecheck`
  también verdes. **Sin dependencias, sin variables de entorno y sin tocar Prisma
  ni la base de datos.** Fixtures **sintéticos**, sin red: ningún dato financiero
  real se versiona.
- **Cierre:** reviewer **APROBADO con cero cambios requeridos**; feature 10
  marcada `done`. Verificó a mano la aritmética de `daySequence` contra el
  fixture, confirmó el `'newest-first'` sobre la muestra real y juzgó que el test
  que lee el fuente del parser **vale y no es tautológico** (cubre el acumulador
  local que un test de salida no puede ver). Dio la razón a las dos declaraciones
  del implementer.
- **Cuatro anotaciones NO bloqueantes del reviewer — deuda conocida, no
  despistes:**
  1. **Redacción de R2.** Pide un guardián de que «ningún archivo de `src/`
     importa `modules/myinvestor/`», lo que **contradice su propio `design.md`
     §1 y R51** (la ruta hay que registrarla en `app.ts`). El guardián
     implementado exige que el **único** importador externo sea `app.ts` y que
     ningún módulo de banco nombre a otro. El defecto es del spec, no del código.
  2. **`error` vs `reason`.** Bankinter devuelve los fallos con la clave `error`
     y MyInvestor con `reason` (lo que pedía el spec). Unificarlo exigía tocar el
     módulo de Bankinter, que las tasks prohibían: **se hizo bien en no tocarlo**.
     Conviene unificarlo la próxima vez que se toque ese endpoint, **antes** de
     que el frontend consuma los dos.
  3. **Un `;` dentro de un campo** se reporta como «número de columnas
     inesperado» en `unparsedRows` en vez de parsearse (no hay soporte de
     comillas). Visible, no silencioso; anotado en el ADR-014 para reevaluarlo
     con el caso real delante.
  4. **Matiz del `row` 1-based:** el número que se reporta es el de **línea del
     archivo**, así que con un preámbulo por delante no coincide con «la enésima
     fila de datos». Es lo que se quería (coincide con lo que ve el humano al
     abrir el archivo), pero conviene tenerlo presente al leer un `reason`.
- **Consecuencias operativas para el humano (siguen en pie):** sin IBAN, **la
  cuenta corriente de MyInvestor hay que darla de alta a mano** por
  `POST /api/accounts` (`findOrCreateAccountFromMetadata` devolvería
  `MISSING_ACCOUNT_DATA`, 422); y sin saldo en el archivo, **`initialBalance` es
  el único ancla** del saldo de esa cuenta — la rama que ADR-011 describía como
  excepcional pasa a ser la normal para este banco.

- 2026-08-12 — F12 `import`: la app **guarda datos de verdad** — `POST /api/import` baja de Drive, parsea, escribe los movimientos en su cuenta (creada sola con el IBAN del fichero) y solo entonces mueve el fichero a `procesados/`; reimportar no duplica. De paso, `ingesta` → `ingestion` (`/api/ingesta/*` → 404) → [resumen](summaries/import.md)

- 2026-08-12 — F13 `myinvestor-products`: el módulo de MyInvestor lee ya **su segunda entrada** — los `.json` de producto de inversión que escribes a mano (fondo, ETF, cartera y depósito) — desde el mismo `POST /api/parser/myinvestor`, encaminados por extensión, con los errores de cada archivo acumulados en un solo motivo y un `products.json` por año para revisarlos. Sin base de datos → [resumen](summaries/myinvestor-products.md)

- 2026-08-12 — F14 `no-real-data`: el repositorio deja de guardar datos financieros tuyos y deja de depender de que alguien se acuerde — `src/no-real-data.test.ts` **falla en la suite** señalando archivo, línea y motivo cuando reaparece uno, con dos capas (IBAN por checksum, siempre activa; comparación contra las capturas de `var/`, que **se salta diciéndolo** si no están o están a medias). De paso salió y se limpió lo que quedaba desde la F6, incluido tu IBAN real en un test → [resumen](summaries/no-real-data.md)

- 2026-08-13 — F15 `product-opened-at`: el `.json` de producto de inversión que escribes a mano lleva ya **la fecha de apertura** (`openedAt`, `AAAA-MM-DD`), **obligatoria en los cuatro tipos** — se lee antes de bifurcar depósito/resto, así que lo es de verdad y no solo donde se probó; sin ella el archivo sale como fallido nombrando el campo, en el motivo único de siempre, sin tumbar el resto del lote. Cierra el cabo suelto nº 9: la columna `openedAt` de la F9 deja de estar condenada a `NULL`. Sin tocar Prisma ni persistir nada → [resumen](summaries/product-opened-at.md)

- 2026-08-15 — F17 `statement-encoding-guard`: un extracto `.csv` que no esté guardado en UTF-8 **se rechaza entero** en vez de leerse igualmente — hasta hoy un guardado en cp1252 convertía la `Ó` de los conceptos en `�` de forma irreversible y el parseo aparentaba ir perfecto (11 movimientos, cero filas sin parsear). Ahora falla en voz alta, como fallo **de ese archivo** (`NOT_UTF8`, dentro del 200) diciendo el byte, la línea y que lo vuelvas a guardar en UTF-8; el resto del lote se parsea igual y el archivo no se mueve a `procesados/`. El backend no aprende cp1252 ni adivina codificaciones (ADR-018) → [resumen](summaries/statement-encoding-guard.md)

- 2026-08-16 — F16 `statement-balance`: el **saldo de la cuenta** entra en el sistema — lo escribes como segunda línea de preámbulo `saldo;1500,00` debajo de la del `iban;`, y el extracto parseado lo devuelve como `accountBalance`, campo del contrato común y **distinto del `balance` de cada movimiento** (que en este banco sigue siendo `null` para siempre). Si algún mes se te olvida, no falla nada; si la línea está y el número no se entiende, sale en `unparsedRows` en vez de perderse. La fila `Saldo` del final del archivo ya no se lee: una sola forma de escribirlo (ADR-019) → [resumen](summaries/statement-balance.md)

- 2026-08-18 — F18 `n26-statement`: **N26 es el tercer banco que entra en el sistema** — su `.csv` se lee tal y como lo exporta el banco (solo con tus dos líneas de preámbulo `iban;` y `Saldo;` arriba, con `;` aunque el fichero separe por comas) y sus movimientos entran por `POST /api/parser/n26`, con `POST /api/import` dejando de reportarlos como `skipped`. Trae el **primer lector de CSV de verdad** del repo —comas y saltos de línea dentro de un campo entrecomillado, `""` literal—, que vive **dentro** del módulo del banco y no en `lib/`, y un **concepto compuesto** (contraparte + referencia) porque N26 no exporta ninguna columna de concepto: ningún movimiento sale nunca con el concepto vacío (ADR-020) → [resumen](summaries/n26-statement.md)

- 2026-08-18 — F21 `iban-normalization`: el IBAN deja de guardarse **literal** — un solo normalizador+validador en [`src/lib/iban.ts`](../src/lib/iban.ts) al que llaman los **tres bancos** y las **dos** entradas del alta de cuenta, así que `'ES00 1111 …'` y `'es001111…'` son **la misma cuenta** y ya no se crean dos en silencio. Además el IBAN **se comprueba** (forma, longitud del país y dígito de control mod-97): uno mal tecleado rechaza el fichero entero con `INVALID_IBAN` (422) diciendo la línea y el problema por su nombre, sin crear ninguna cuenta. Sin migración (justificada: las cuentas de hoy ya están en forma canónica y la normalización es idempotente) y sin tocar los movimientos ya importados; `:` sigue fallando y `iban;<IBAN>` sigue siendo la única forma (ADR-021) → [resumen](summaries/iban-normalization.md)

- 2026-08-19 — F19 `openbank-statement`: **Openbank es el cuarto banco que entra en el sistema**, y el de más volumen — su archivo, que se llama `.xls` pero por dentro es **una página HTML**, se lee **tal y como lo descargas**, sin convertirlo a mano cada mes y **sin añadir ninguna librería**: entran sus **dos años de histórico enteros** por `POST /api/parser/openbank`, y `POST /api/import` deja de reportarlos como `skipped`. Es el primer banco que trae el **saldo de la cuenta en el propio archivo** (tú no escribes la línea `saldo;`); lo único que escribes es el IBAN, **una sola vez**, en un comentario HTML de la primera línea. La regla «siempre UTF-8» queda **acotada, no rota**: lo que escribes tú sigue yendo en UTF-8 y lo que emite el banco se lee con **su** codificación (cp1252), que el archivo tiene que **declarar** — si deja de declararla, se rechaza entero (`UNEXPECTED_ENCODING`) en vez de entrar con los acentos rotos en silencio (ADR-022). El saldo tras cada movimiento **existe en el archivo y no se guarda**, a propósito → [resumen](summaries/openbank-statement.md)

- 2026-08-19 — F22 `encoding-mismatch-guard`: cuando el archivo de Openbank llega **reguardado en otra codificación** —lo que le pasa a cualquiera que lo abra con Visual Studio Code y le dé a guardar—, el error **dice la verdad y dice qué hacer**: que el fichero se ha vuelto a guardar en UTF-8 declarando todavía `iso-8859-1`, y con qué codificación hay que guardarlo (**Western/Windows-1252**); y si además ya trae los caracteres destrozados (`U+FFFD`), que **están perdidos** y hay que volver a descargarlo del banco. Hasta hoy ese archivo se rechazaba diciendo «no es un extracto de este banco», que era **falso** y costó una vuelta entera de diagnóstico. Se detecta por un **hecho** —un cp1252 con acentos no es UTF-8 válido—, nunca adivinando la codificación ni reparando el fichero; un archivo legítimo entra exactamente igual (200 movimientos, 0 sin parsear) y los otros tres bancos no cambian (ADR-023) → [resumen](summaries/encoding-mismatch-guard.md)

- 2026-08-19 — F23 `no-real-data-blind-spot`: el guardián que impide que tus datos acaben en el repositorio **mira ya todos tus ficheros de banco**, no solo los de ciertas extensiones — el `.xls` de Openbank (el único que trae **nombres de personas**, y el que nunca se había abierto: por ahí pasó la fuga de importes de la F19 con la suite en verde) **entra y se compara** como cualquier `.csv`. Lo que se captura lo deciden ahora **los bytes** —¿se leen como texto?— y no una lista de extensiones que dentro de un año vuelve a dejar un hueco; de un fichero de marcado se compara **lo que dice, no sus etiquetas**, y los dos binarios de verdad (el `.xlsx` de Bankinter y el `.pdf` de Trade Republic) quedan fuera para no meter ruido. Y lo que no puede vigilar **te lo dice**: un banco cuya carpeta tiene ficheros y ninguno legible sale **por su nombre en la salida de `./init.sh`**, en toda ejecución, y si aparece uno nuevo la suite se pone **roja** — se acabó el verde silencioso sobre lo que no ha mirado. Sus mensajes dejan además de transcribir tu importe: dicen `archivo:línea` y el tipo, nunca el valor. **Trade Republic sigue sin vigilancia** (su extracto es un PDF ilegible sin las fuentes): queda **declarado y a la vista**, no resuelto (ADR-017 revisado) → [resumen](summaries/no-real-data-blind-spot.md)

- 2026-08-20 — F24 `guardian-own-words`: el guardián **deja de confundir sus propias frases con tus datos** — cada vez que un archivo tuyo se rechaza, el volcado de `var/parsed/` se queda con el **motivo del rechazo que escribe el propio programa** (la fórmula del cuadre, el formato de fecha que se espera), y como la documentación publica esas mismas frases, el guardián las leía como «una frase de tu extracto copiada en los docs»: **270 avisos falsos en una sola ejecución**, con el aviso bueno perdido entre los otros 269, y le pasaba a **cualquier banco**. Ahora son **cero**, y **sin bajar la guardia**: una frase solo se da por nuestra si además de estar fuera de comillas está **literal en nuestro código de producción** (las dos condiciones, nunca una), los cinco importes que ese mensaje lleva dentro se siguen vigilando igual —la capa de importes no se ha tocado— y si mañana copias un importe o un concepto tuyo a un archivo del repositorio, se sigue cazando. Sin una sola excepción nueva: ni un archivo ignorado, ni una frase quitada de los docs. Y **Trade Republic deja de estar sin vigilancia** —lo que la línea de la F23 dejó declarado y a la vista—: tu `.json` escrito a mano sí se lee, así que el banco sale de la lista de huecos, que queda **vacía**. Un silencio que encontró la review por el camino (un concepto con **apóstrofo dentro** dejaba de compararse) quedó cerrado de raíz y con test (ADR-017 revisado) → [resumen](summaries/guardian-own-words.md)

- 2026-08-20 — F20 `trade-republic-product-file`: **Trade Republic es el quinto banco que entra en el sistema**, y el único que entra **sin parser de lo que emite el banco** — su extracto es un PDF con dos apuntes al mes, así que en vez de leerlo **escribes tú un `.json` al mes** con la foto del saldo, lo dejas en su carpeta de Drive y entra por `POST /api/parser/trade-republic`, igual que los productos de MyInvestor y sin tocar la base de datos. Tienes un **archivo copiable** (`docs/plantillas/trade-republic-cuenta-remunerada.json`, **retirado del repositorio el 2026-08-22** por decisión del humano: sus plantillas viven en Drive; el formato sigue siendo el de [`docs/trade-republic-product-files.md`](../docs/trade-republic-product-files.md)) donde **todos** los valores son marcadores `<…>`, atado byte a byte al documento y al test para que las tres copias no puedan separarse, y lo que te dejes sin rellenar se rechaza **nombrando los diez campos**, no muriendo con un «JSON inválido». Lo que ningún banco tenía hasta hoy: **el archivo se comprueba a sí mismo** —`saldo inicial + entradas − salidas + intereses = saldo final`, en céntimos enteros y con 1 céntimo de tolerancia— y un descuadre **lo rechaza, no lo avisa**: en la prueba real el abono de intereses acabó escrito en la casilla de entradas, exactamente la errata que el documento avisaba, y el cuadre lo paró en vez de dejarlo entrar en silencio. Esto es **provisional y está escrito que lo es**: el día que la cuenta tenga movimientos de verdad se escribe el parser del PDF y el `.json` a mano desaparece (ADR-024). Y es **la primera feature que pasa por el checkpoint de la prueba real** (C4 bis), que en una tarde encontró dos cosas que la suite en verde no veía: una documentación que afirmaba como hecho algo **falso** sobre su extracto (el resumen no da los datos del mes, da los del **periodo**: seguirla daba descuadre garantizado todos los meses) y un guardián que soltaba **270 avisos falsos** —de ahí salió la F24—. Pasada final con tu archivo ya corregido: **tu cuenta entra entera, el cuadre no protesta y el `.pdf` se lista como ignorado con su motivo, no como fallo**. Queda **Revolut** para cerrar el inventario: su fichero ya se baja de Drive, pero nadie lo parsea todavía (E4: 5 de 6) → [resumen](summaries/trade-republic-product-file.md)

- 2026-08-20 — F25 `reimport-from-local-copy`: **`procesados/` deja de ser una puerta de un solo sentido** — hasta hoy, en cuanto un archivo entraba ahí desaparecía del sistema para siempre y la única salida era **entrar en Drive y moverlo a mano**, que es exactamente lo que tuviste que hacer con Bankinter para rescatar sus 39 movimientos. Ahora se reimporta **desde la copia local** que cada descarga deja en `var/drive-read/<banco>/<año>/` (`POST /api/import/local`, con `{ bank, year, name }` opcionales), y esa vía **no toca tu Drive**: no descarga, no lista, no mueve y no borra —ni una llamada, comprobado con espías—, así que puedes repetirla sin miedo y la segunda pasada te sale como `duplicates`, no como movimientos nuevos. Y se tapa el silencio que dejó vivo el diagnóstico: **un archivo del que no entra ni un movimiento deja de contarse como importado y deja de moverse** — si se lee sin errores y no trae ni una línea, o si trae líneas y **ninguna** se puede interpretar (que es lo que parece un formato del banco que ha cambiado), sale como fallo con su motivo y **se queda pendiente**; en corto: a `procesados/` solo se llega **si al menos una de sus filas está en la base de datos**, ahora o de antes. La importación de cada mes no cambia ni una línea. **Queda un límite vivo y escrito** en el contrato y en el ADR-025: repetir la llamada **sin cuerpo** solo es inocuo **mientras el parser de ese banco sea el mismo** con el que se importó el archivo — si ha cambiado (mejoró y hoy lee una fila que antes no leía), la renumeración del orden dentro del día **puede insertar copias**, así que sobre copias antiguas se pide **el archivo concreto** y se mira el recuento (ADR-025) → [resumen](summaries/reimport-from-local-copy.md)

- 2026-08-20 — F26 `savings-account-as-product`: **tu cuenta remunerada ya vive en la base de datos**, no en un volcado — el `.json` que escribes cada mes deja de morir en `var/parsed/` y entra por el **botón de siempre** (`POST /api/import`, que ahora distingue un archivo de producto de un extracto), donde queda guardada como un producto más con **una foto por mes**: saldo inicial, entradas, salidas, intereses y saldo final, los cinco **tal y como los tecleas** — no se calcula ni se redondea un céntimo, ni siquiera el saldo final, y el cuadre que ya te protegía de las erratas sigue **rechazando antes de escribir nada**: un mes que no cuadra no deja rastro (ni cuenta, ni foto, ni movimiento a `procesados/`) y te dice el motivo entero para que lo corrijas y lo vuelvas a subir. **Subir el mismo mes dos veces no te duplica nada y el mes siguiente añade una fila**, sin crearte una segunda cuenta: la identidad son **el nombre y la fecha que escribes tú**, y no algo que el sistema renumere por su cuenta — que es exactamente la trampa en la que cae el orden de los movimientos dentro del día y por la que la F25 dejó un aviso. **Tu plantilla no cambia** (ni un campo nuevo, IBAN incluido) y `var/parsed/` sigue ahí con otro oficio: pasa a ser el **ensayo**, para mirar qué ha entendido el sistema de un archivo **sin** que se escriba nada. La **prueba real** lo confirmó con tu archivo: entró creando cuenta y mes, se movió a `procesados/` **después** de guardarse de verdad, el cuadre de los cinco importes se sostiene consultado **dentro de la base**, y la reimportación de la misma copia salió `created: false` en cuenta y en foto, dejando **1 producto y 1 foto**, con tus 4 cuentas y tus 455 movimientos intactos. Sigue sin haber **ninguna pantalla ni consulta** que te lo enseñe —escribirlo era esta feature, leerlo es la siguiente— y los 5 `.json` de **MyInvestor siguen fuera**, en su feature hermana, que reutilizará esta misma vía (ADR-026) → [resumen](summaries/savings-account-as-product.md)

- 2026-08-20 — F27 `tests-dont-touch-real-db`: **la suite deja de escribir en tu base de datos** — hasta hoy `pnpm test` corría contra la tuya, y el día que se miró de verdad había dentro **15 cuentas, 5 movimientos y 140 productos de inversión** sintéticos dejados por las pasadas de una sola tarde (se limpiaron a mano, con copia previa y comprobando fila a fila que ninguna era tuya). Ahora **cada worker corre contra una base desechable** (`gastos_test_<n>`, en el mismo contenedor, clonada de una plantilla migrada), y **tú no tienes que arrancar nada nuevo**: se crean solas, `./init.sh` no cambia ni una línea y `docker compose up -d` sigue siendo todo lo que hace falta. Los tests **siguen probando contra un PostgreSQL de verdad** —ninguno se ha convertido en simulación— y de tu base **no se borra nunca nada**: el único código que la abre hace `select`. Y esto **no era higiene**: esa misma concurrencia de varios tests sobre una base compartida hacía fallar `./init.sh` **4 de cada 13 veces** con un 500 en el listado de movimientos (una cuenta borrada por otro archivo justo mientras se listaba), un fallo que parecía aleatorio y no lo era; reproducido a voluntad, y muerto: **18 pasadas seguidas, 18 verdes**. Dos guardianes lo sostienen sin depender de que nadie se acuerde: uno pone **en rojo el archivo** que deja una sola fila detrás, y otro compara una **foto de solo lectura** de tu base antes y después de cada pasada —recuentos **y** contadores, así que caza hasta el test que inserta y borra— y tiñe la pasada entera si algo se movió. Lo que cuesta: la suite pasa de **~6,1 s a ~7,4 s** (ADR-027) → [resumen](summaries/tests-dont-touch-real-db.md)

- 2026-08-21 — F28 `half-erased-marker-message`: si al rellenar la plantilla te dejas **medio corchete** de un marcador —`"<2026-08-01"` en vez de `2026-08-01`—, el error te dice **eso mismo**: que te dejaste un símbolo suelto, **en qué campo**, y con el valor delante para que veas el carácter que sobra. Antes te decía «fecha inválida, se espera el formato AAAA-MM-DD», que era verdad y te mandaba a mirar el formato, que estaba bien: por eso ese mismo `<` **sobrevivió a una corrección entera** el 2026-08-20 y costó una segunda vuelta por un carácter. Vale para **los once campos**, no solo las fechas: un importe con el corchete pegado (`"<4006.40"`, `"0>"`) también se dice por su nombre en vez de «se espera un número». El símbolo **en medio** del texto NO cuenta —solo al principio o al final, tras recortar espacios—, así que un `name` tuyo puede llevarlo sin que nadie te moleste; el mensaje del marcador **entero** (`<…>`) no cambia ni una letra; el archivo se **rechaza igual** (no te lo arregla ni adivina el valor), solo cambia el motivo; y lo que ya estaba mal de verdad —una fecha que no existe, un número con letras— sigue diciendo exactamente lo de siempre, con test de no-regresión. **No se comparte con MyInvestor a propósito**: la norma del proyecto es **un parser por banco** y el marcador es forma del fichero, no de la plantilla, así que se queda en Trade Republic hasta que alguien lo necesite dos veces → [resumen](summaries/half-erased-marker-message.md)

- 2026-08-21 — F29 `myinvestor-products-to-db`: **tus 5 productos de MyInvestor ya están en la base de datos** — subes los mismos `.json` de siempre por `POST /api/import` y dejan de salir «ignorados»: tu **fondo, tu ETF y tu cartera gestionada** entran con **una valoración por fecha**, y tus **dos depósitos no guardan ni una valoración**, porque no fluctúan: sus condiciones (principal, tipo de interés, ganancia esperada y vencimiento) viven en el **propio producto** (ADR-012), y por eso su respuesta trae `snapshot: null` en vez de fingir una foto que no existe. **No escribes ni un campo nuevo** y **el parser no se ha tocado**: esta feature añadió **quién escribe**, no cómo se lee, y sin migración —las tablas estaban ahí desde la F9, esperando escritor desde hacía veinte features—. **Subir el mismo mes dos veces no duplica nada y el mes siguiente añade una valoración** sin crearte un producto nuevo: la identidad son **el nombre y la fecha que escribes tú**, nunca algo que el sistema renumere (el aviso de la F25). Y **o entra entero o no entra**: un archivo con una errata no deja medio producto detrás ni se mueve a `procesados/`. La **prueba real** lo confirmó con tus cinco archivos: los cinco `imported` y creados, la base enseñando 1+1+1 valoraciones para lo que fluctúa y **0 para los dos depósitos**, y la reimportación entera saliendo `created: false` sin duplicar nada —con tu **cuenta remunerada de la F26 intacta** (su foto, sin valoraciones) y tus **4 cuentas y 455 movimientos** sin tocar → [resumen](summaries/myinvestor-products-to-db.md) · [prueba real](explorations/prueba-real-myinvestor-productos-2026-08-21.md)

- 2026-08-23 — F30 `myinvestor-template-marker-guard`: **un `.json` de producto de MyInvestor con un campo sin sustituir deja de entrar en silencio** — si te dejas el marcador de la plantilla (`<nombre del producto, tal y como lo llamas siempre>`), el archivo se **rechaza y el motivo te dice qué campo es**, en vez de guardarte un producto llamado literalmente así. **Los expuestos eran dos y está medido, no supuesto**: de las 13 claves de tus dos plantillas, once ya se rechazaban solas —el `type` por no ser uno de los cuatro, las fechas por no ser `AAAA-MM-DD` y los ocho importes por venir como texto— y las que entraban en verde eran **el nombre y la divisa**, los dos de texto libre (la auditoría solo señalaba el nombre; `currency` apareció al medir, y el revisor reprodujo los 99 casos con el parser de antes y el de ahora). **El nombre es el que importa**: desde la F29 es la **identidad** del producto, así que uno que entra a medio rellenar se queda en la base y el mes siguiente, ya con el nombre bueno, **te crea otro producto en vez de continuar el mismo** —la serie partida en dos y la primera foto colgando de un nombre que no existe—. Y el riesgo no era teórico: **el 2026-08-15 subiste un archivo con los valores del ejemplo y sobrevivió a una revisión humana**, porque eran valores legales, solo que falsos. También caza el **marcador a medio borrar** (`"<nombre del producto"`), la errata número uno al rellenar a mano, con la misma regla de la F28: cuenta al principio o al final, **en mitad del texto no**, así que un producto llamado `Cartera 3 > 2` entra sin que nadie te moleste. **Tus 5 productos siguen entrando igual** (comprobado con tus propios ficheros: 5 de 5, los cuatro tipos), no escribes ni un campo nuevo, el parser **no adivina ni repara**, lo ya guardado no se toca y **ningún otro banco cambia**. La comprobación **no se comparte con Trade Republic** y la decisión se volvió a tomar, no se heredó: cada banco tiene la suya porque **la política diverge** —TR la pasa por todos sus campos, MyInvestor solo por los dos expuestos—, y queda escrito que el tercer banco con plantilla a mano **copia el patrón y mide antes** → [resumen](summaries/myinvestor-template-marker-guard.md)

- 2026-08-26 — F31 `real-account-balance`: **cada cuenta corriente sabe ya cuánto dinero tiene dentro**, no solo cuánto ha variado desde cero — el saldo del extracto, que los parsers leían y el importador tiraba, se guarda **una sola vez** como ancla (saldo + fecha, tal cual viene, no despejado: así el orden en que entren los archivos no lo puede envenenar) y a partir de ahí el saldo **se mantiene solo** con los movimientos que van entrando, sin que escribas nada nunca más. Un segundo extracto de una cuenta ya anclada **no reescribe** el ancla. La **precedencia sigue intacta**: en las cuentas cuyo archivo trae saldo manda el archivo —más lo que haya llegado después—, y lo que cambia es que el cálculo deja de ser un fallback que nadie miraba y pasa a hacerse **siempre, en todas las cuentas**, que es lo que sostiene a N26 y MyInvestor hoy y lo que hará de testigo cuando llegue la F32. Se implementó en **cuatro lotes** y con una migración que **solo añade columnas** → [resumen](summaries/real-account-balance.md)

- 2026-08-26 — F34 `guardian-knows-our-own-filenames`: **parsear tus archivos de verdad deja de ponerte la suite en rojo** — cada parseo real de Trade Republic dejaba dentro del volcado el **nombre del archivo** (`cuenta-remunerada-2026-07-01.json`), que es la convención que **el propio proyecto te dice que uses**, y el guardián de datos reales lo leía como una frase de tu extracto: de ahí salían los **52 avisos** de esta semana, todos del mismo trigrama y todos señalando textos **nuestros**. Ahora sabe distinguirlos, y **sin aflojar un milímetro**: un texto solo pasa si cumple **las dos** condiciones a la vez —estar bajo un campo que sabemos que guarda un nombre de archivo (`file`) **y** encajar **entero** con un patrón publicado en nuestra propia documentación—, y solo valen los patrones cuyo **único hueco es una fecha**, así que lo que se exime es, por construcción, texto nuestro más dígitos. **No hay lista de excepciones a mano**: las convenciones se **leen de los `docs/`** (un banco nuevo entra por documentarse, no por tocar el guardián) y cuando deja pasar algo se puede preguntar **qué** dejó pasar y **qué página lo autoriza**. Que sigue cazando está probado, no afirmado: un test mete un dato tuyo dentro de un nombre de archivo y exige aviso con **archivo y línea** y **sin escribir el valor**; el reviewer lo puso a prueba con **tres mutaciones** —aflojar cada mitad de la regla y apagar la exención entera— y la suite se puso roja las tres veces, con los 52 avisos volviendo **exactos, ni uno más**. Comprobado banco por banco y no supuesto: de tus siete volcados solo dos guardan nombres, Trade Republic exime 24 de 26 y **MyInvestor exime 0 de 5** (su convención lleva **tu** nombre de producto dentro, así que se sigue vigilando entera). **No renombras nada** ni cambias cómo escribes tus archivos, y no se tocó ni la aplicación, ni `var/`, ni la F31, ni la F33: **950 tests en verde** con tu volcado real delante (ADR-017 revisado) → [resumen](summaries/guardian-knows-our-own-filenames.md)

- 2026-08-29 — F33 `tests-dont-touch-real-var`: **pasar los tests deja de tocar tus datos** — un test construía la aplicación **real** y llamaba de verdad a la ruta de Trade Republic sin inyectarle directorios de prueba, así que cada pasada de la suite **parseaba tus archivos descargados del banco y te reescribía el volcado** `var/parsed/trade-republic/2026/products.json` sin que te enteraras (y de rebote envenenaba al guardián de datos reales, que a partir de la segunda ejecución dejaba el repositorio en rojo sin que nadie hubiera escrito nada mal). Ese test comprueba ahora lo mismo —que la ruta está registrada en la app de verdad— **sin ejecutar nada**. Y para que no vuelva a colarse por descuido, la suite **se vigila a sí misma**: fotografía `var/` antes de empezar y al terminar, y si un solo archivo cambió de contenido, de tamaño o **solo de fecha**, la pasada acaba en **rojo** diciendo **qué archivo** se movió y nunca lo que dice dentro. De propina se arregló un fallo heredado y serio: el **guardián de tu base de datos de la F27** llevaba desde el día que se escribió **detectando pero sin poder tumbar una pasada** —avisaba e `./init.sh` seguía diciendo que todo pasaba—; los dos guardianes comparten ahora el mismo mecanismo, que sí pone la pasada en rojo → [resumen](summaries/tests-dont-touch-real-var.md)

- 2026-08-30 — F35 `client-errors-are-not-500`: **una petición mal mandada deja de parecer una avería del servidor** — cuerpo vacío con cabecera de JSON, JSON mal escrito, tipo de contenido no soportado o cuerpo demasiado grande salían todos como `500 INTERNAL_SERVER_ERROR`, indistinguibles de un backend caído: ahora cada uno responde con **su propio código de estado** (400, 415, 413), con un `code` **derivado del estado HTTP** en vez de una lista escrita a mano que haya que ampliar, y con el **mensaje propagado solo si es la plantilla estática que declara Fastify**, para no filtrar detalle interno. Los errores nuestros y los de validación de esquema siguen exactamente igual, y un fallo inesperado de verdad sigue siendo un 500 genérico con el detalle solo en el log → [resumen](summaries/client-errors-are-not-500.md)

- 2026-08-30 — F32 `balance-reconciliation`: **al importar, la app contrasta sus propias sumas contra lo que dice el archivo y canta el descuadre** — línea a línea donde el archivo trae saldo por movimiento (Bankinter, Openbank) y contra el saldo del preámbulo donde no lo trae (N26, MyInvestor, Openbank), decidiendo cuál toca por lo que el archivo trae y no por el banco que sea. Si la diferencia **no es exactamente 0,00** (tolerancia cero), la respuesta de esa importación te lo dice con la cuenta, la fecha, el número que calcula la app, el número del archivo, la diferencia y cuál de las dos comprobaciones lo encontró, más un contador de la ejecución entera. Y **no cambia nada más**: un descuadre **no tumba el archivo** (entra igual y la ejecución sigue), **no mueve ningún saldo ni el ancla de la F31**, `GET /api/accounts` **no gana ni un campo** y no hay migración —el aviso viaja en el informe de esa importación y desaparece con ella—. Donde no hay dos números que comparar no se dice nada, y eso es «esta vez no hubo comprobación», no «está bien» → [resumen](summaries/balance-reconciliation.md)

- 2026-09-02 — F36 `movements-filters-and-totals`: **por fin puedes preguntarle algo a tus movimientos en vez de recibirlos todos** — `GET /api/movements` acepta filtros combinables por cuenta, rango de fechas (extremos incluidos), tipo y estado; responde siempre paginado (50 por página por defecto, nunca más los 1520 de golpe) con el total de coincidencias, y trae los totales de lo pedido: cuánto entró, cuánto salió y la diferencia. Un filtro imposible responde 400/404, nunca 500 ni lista vacía silenciosa. De paso `computeTotals` deja fuera las aportaciones a productos de inversión (`productId != null`), como ya hacía con los traspasos — cabo suelto 8 cerrado, sin efecto visible hasta que esas columnas tengan escritor → [resumen](summaries/movements-filters-and-totals.md)

## 2026-09-02 — Feature 37: categories-and-tagging

- **Agente:** leader (orquestando) + spec-author + implementer + reviewer.
- **Plan:** spec SDD aprobado por el humano el mismo día (4 decisiones: borrar
  categoría en uso se impide con 409; siembra por comando manual idempotente
  `pnpm run seed:categories`; categoría y revisado juntos en un PATCH acotado;
  el kind de la categoría debe casar con el type del movimiento).
- **Cambios:** renombrar/borrar categorías por API, `PATCH /api/movements/:id`
  (solo `categoryId`/`status`, resto rechazado con 400 vía
  `src/lib/strict-body.ts`), siembra de las 16 categorías de arranque,
  `docs/api-contract.md` y `docs/data-model.md` actualizados. Cero cambios de
  esquema. Detalle: `progress/summaries/categories-and-tagging.md`.
- **Verificación:** `./init.sh` completo en verde (reviewer lo relanzó): 53
  archivos, 1041 tests, lint y formato OK. Veredicto APROBADO en
  `progress/reviews/categories-and-tagging.md`.
- **Cierre:** done. Cierra el cabo suelto 3 del roadmap. La siembra contra la
  base real quedó ejecutada (incidente del implementer, coincide con el deber
  del humano; idempotencia comprobada: segunda pasada `created 0`). Siguiente
  según el orden acordado: F40 `transfer-detection`.

## 2026-09-03 — Feature 40: transfer-detection

- **Agente:** leader (orquestando) + spec-author + implementer + reviewer.
- **Plan:** spec SDD aprobado por el humano el mismo día (4 decisiones: ventana
  de 3 días naturales; con más de un candidato nadie se empareja y los dudosos
  salen en el informe; corre al final de cada importación sin endpoint propio;
  deshacer una pareja queda fuera, sería feature propia).
- **Cambios:** módulo nuevo `src/modules/transfers/` (types + service + tests);
  las dos vías de importación llaman a la detección al terminar y su informe
  gana el campo `transfers`; `docs/api-contract.md` y `docs/data-model.md`
  actualizados (el segundo deja de decir que nada escribe `transferId`). Cero
  cambios de esquema. Detalle: `progress/summaries/transfer-detection.md`.
- **Verificación:** `./init.sh` completo en verde (reviewer lo relanzó): 54
  archivos, 1060 tests, lint y formato OK. Veredicto APROBADO en
  `progress/reviews/transfer-detection.md`.
- **Cierre:** done. `Movement.transferId` tiene por fin su escritor (reservado
  desde la F8). Deber del humano: lanzar una vez `POST /api/import/local` para
  emparejar los ~1520 movimientos ya guardados (~36 parejas, 44.550 EUR) y
  revisar los dudosos del informe. Siguiente según el orden acordado: F38
  `money-overview`.

## 2026-09-03 — Feature 41: transfer-batch-pairing

- **Agente:** leader (orquestando) + spec-author + implementer + reviewer.
- **Plan:** feature dictada por el humano tras la prueba real de la F40 (4
  grupos dudosos): cuando un grupo dudoso tiene el mismo número de salidas que
  de entradas y cualquier salida podría casar con cualquier entrada, se
  empareja por orden fecha → daySequence (null=0) → id. Un grupo desigualado o
  encadenado fuera de la ventana sigue dudoso entero. La propuesta de
  vocabulario «lote igualado» quedó SIN respuesta del humano: se describe
  literalmente en todas partes.
- **Cambios:** solo el módulo de traspasos existente
  (`src/modules/transfers/`), cero archivos nuevos de producción, cero
  migraciones; fixtures sintéticos de los 3 casos reales aprobados y del que
  debe seguir dudoso. Detalle: `progress/summaries/transfer-batch-pairing.md`.
- **Verificación:** `./init.sh` completo en verde (reviewer lo relanzó): 54
  archivos, 1068 tests. Suite de traspasos 22/22 (14 de la F40 intactos + 8
  nuevos). Veredicto APROBADO en `progress/reviews/transfer-batch-pairing.md`.
- **Cierre:** done. Deber del humano: relanzar `POST /api/import/local` para
  emparejar sus 3 grupos aprobados (6 parejas nuevas); el de 2×500 con una
  entrada seguirá dudoso hasta que exista marcado manual (aplazado). Siguiente
  según el orden acordado: F38 `money-overview`.

## 2026-09-05 — Feature 38: money-overview

- **Agente:** leader (orquestando) + implementer + reviewer (sin spec: sdd false).
- **Plan:** endpoint nuevo de solo lectura `GET /api/overview` en su propio
  módulo: total de dinero y desglose por cuenta con el saldo real de la F31
  (via listAccounts, sin segunda fórmula), y entradas/salidas/ahorro del mes
  pedido con `?month=YYYY-MM` (sin él, el mes en curso UTC) reutilizando
  computeTotals/serializeTotals de la F36.
- **Cambios:** `src/modules/overview/` (routes/schema/service/types/test),
  registro en `src/app.ts`, guardianes de `src/architecture.test.ts`,
  sección nueva en `docs/api-contract.md`. Cero cambios de esquema. Detalle:
  `progress/summaries/money-overview.md`.
- **Verificación:** `./init.sh` completo en verde (reviewer lo relanzó): 55
  archivos, 1080 tests. Veredicto APROBADO en
  `progress/reviews/money-overview.md`.
- **Cierre:** done. De paso se descubrió que el cabo suelto 8 del roadmap ya
  estaba cerrado por la F36 (la exclusión de productId en computeTotals
  existía); la tabla queda corregida. Siguiente y última de la tanda: F39
  `investments-overview` (con spec).

## 2026-09-05 — Feature 39: investments-overview

- **Agente:** leader (orquestando) + spec-author + implementer + reviewer.
- **Plan:** spec SDD aprobado por el humano el mismo día (6 decisiones: un solo
  endpoint GET /api/investments/overview con ?month como la F38 y filtros solo
  por producto y tipo; la variación se mide con el gain/gainPercent que escribe
  el humano, nunca sobre marketValue; lo no calculable sale como hueco con
  lista de excluidos y motivo, jamás cero silencioso; foto que falta = null;
  producto cerrado antes del mes no aparece; sin mes pedido, el mes en curso).
- **Cambios:** lectura nueva en `src/modules/investments/` (los escritores de
  la importación intactos), registro en `src/app.ts`, sección nueva en
  `docs/api-contract.md` (y su nota de inversiones ya no dice «todavía no se
  leen»). Cero cambios de esquema. Dos desviaciones del design documentadas y
  validadas por el reviewer. Detalle:
  `progress/summaries/investments-overview.md`.
- **Verificación:** `./init.sh` completo en verde (reviewer lo relanzó): 56
  archivos, 1098 tests; la suite nueva 18/18 vista pasar por nombre. Veredicto
  APROBADO en `progress/reviews/investments-overview.md`, con dos hallazgos de
  severidad baja anotados (la ruta nueva no está en el guardián de rutas, y el
  caso combinado productId+cerrado-antes sin test dedicado).
- **Cierre:** done. Cierra el cabo suelto 12 del roadmap; la consulta de
  patrimonio neto total queda fuera a propósito y anotada en la fila E7. Con
  esta, las 6 features de la tanda del 2026-09-01 (36-41) están cerradas.

## 2026-09-05 → 2026-09-06 — Feature 44: manual-transfer-marking

- **Agente:** leader (orquestando) + spec-author + implementer (x2: el primero
  interrumpido por un apagado accidental del ordenador, el segundo terminó) +
  reviewer.
- **Plan:** spec SDD aprobado por el humano el 2026-09-05 (5 decisiones:
  endpoints propios POST /api/transfers y DELETE /api/transfers/:transferId;
  enlazar a mano sin ventana de fechas pero con el resto de compatibilidad
  obligatoria; la memoria del deshecho es la columna nueva
  Movement.undoneTransferId, que guarda el último enlace deshecho; deshacer una
  pareja manual también la apunta; el veto es de la pareja, no del movimiento).
- **Cambios:** migración 20260905163246_movement_undone_transfer_id (la primera
  desde la F9, solo esa columna), enlazar/deshacer en src/modules/transfers/
  (routes/schema nuevos, service ampliado con el veto en la detección),
  registro en src/app.ts, docs/api-contract.md y docs/data-model.md. La columna
  no se expone en GET /api/movements. Detalle:
  progress/summaries/manual-transfer-marking.md.
- **Verificación:** ./init.sh completo en verde (reviewer lo relanzó): 57
  archivos, 1125 tests; migrate status al día; los 14 R verificados uno a uno.
  El único test roto tras la interrupción no era de la feature: el guardián de
  datos reales cazó una nota del leader en progress/current.md con importes
  reales, reescrita sin cifras. Veredicto APROBADO en
  progress/reviews/manual-transfer-marking.md.
- **Cierre:** done. Deber del humano: enlazar por fin el caso vivo de las 2x500
  con POST /api/transfers. Siguiente del orden acordado: F42 net-worth.

## 2026-09-06 — Feature 42: net-worth

- **Agente:** leader (orquestando) + spec-author + implementer + reviewer.
- **Plan:** spec SDD aprobado por el humano el mismo día (5 decisiones:
  endpoint nuevo GET /api/net-worth solo «hoy»; foto vieja = anterior al
  primer día del mes pasado, suma con aviso; depósito vencido sin closedAt
  suma con aviso de posible doble conteo; producto cerrado no aparece).
- **Cambios:** módulo nuevo `src/modules/net-worth/` que solo compone:
  cuentas vía listAccounts (fórmula única de la F31) + inversiones leídas
  desde investments.service (ADR-026 intacto); fluctuante = marketValue +
  uninvestedCash de la última foto, depósito = principal, remunerada = balance
  del último snapshot; huecos y avisos, jamás ceros silenciosos. Sección nueva
  en docs/api-contract.md. Cero cambios de esquema. Detalle:
  `progress/summaries/net-worth.md`.
- **Verificación:** ./init.sh completo en verde (reviewer lo relanzó): 58
  archivos, 1139 tests; los 14 de la F42 vistos pasar uno a uno. Veredicto
  APROBADO en progress/reviews/net-worth.md; hallazgo único de severidad baja
  anotado como cabo suelto 19 del roadmap.
- **Cierre:** done. Queda la F43 auto-categorization, última del planteamiento
  del 2026-09-05, con su pregunta de puerta (quién escribe las reglas de
  arranque).

## 2026-09-06 — Feature 43: auto-categorization

- **Agente:** leader (orquestando) + spec-author + implementer + reviewer.
- **Plan:** spec SDD aprobado por el humano el mismo día (6 decisiones: reglas
  en tabla nueva CategoryRule con CRUD en /api/category-rules; regla = «el
  concepto contiene este texto» sin mayúsculas ni tildes, mínimo 3 letras;
  corre tras cada importación y bajo demanda con POST /api/category-rules/apply;
  choque de reglas no asigna y sale en el informe; solo se toca lo sin
  categoría y sin confirmar, neutral nunca, y solo se escribe categoryId;
  borrador de arranque nuevo — se comprobó que las reglas del análisis del
  2026-09-01 no quedaron escritas — con 61 reglas de marcas públicas sembrables
  con pnpm run seed:category-rules). Antes, el humano respondió la pregunta de
  puerta: reglas derivadas y él las corrige.
- **Cambios:** migración 20260906120000_category_rule (solo la tabla de
  reglas), módulo src/modules/category-rules/, guarda 409 al borrar categoría
  con reglas, campo categorization en los dos informes de importación, docs
  actualizados. El seed NO se ejecutó contra la base real (lección de la F37).
  Detalle: progress/summaries/auto-categorization.md.
- **Verificación:** ./init.sh completo en verde (reviewer lo relanzó): 60
  archivos, 1169 tests; migración verificada con migrate deploy sobre la
  plantilla de test y base real comprobada intacta; seed muestreado (61 reglas,
  todas públicas). Veredicto APROBADO en
  progress/reviews/auto-categorization.md (1 hallazgo menor fuera de scope:
  POST /apply acepta cualquier body).
- **Cierre:** done. Con esta se cierra el planteamiento del 2026-09-05 entero
  (42, 43, 44). Deberes del humano: aplicar la migración, sembrar las reglas y
  lanzar la primera pasada real de apply. De la E6 solo queda el enlace
  aportación-producto (Movement.productId, sin feature).

## 2026-09-11 — Feature 45: import-run-totals

- **Agente:** leader (orquestando) + implementer + reviewer. Sin SDD.
- **Plan:** cerrar los cabos 13 y 17 del roadmap: que el resumen de arriba de
  `POST /api/import` y `POST /api/import/local` cuente también los archivos de
  producto guardados, las cuentas ancladas y los saldos rellenados de la pasada
  entera, sin renombrar ni cambiar de valor los seis contadores existentes ni
  tocar los informes por archivo.
- **Cambios:** tres contadores nuevos en `ImportRunResult` y
  `LocalImportRunResult` (`importedProductCount`, `anchoredCount`,
  `balanceFilledCount`), sumados en la `totals()` que ya compartían los dos
  caminos desde la F25 (el local no cambió ni una línea); `FileCounts` gana
  `anchored?`, `balancesFilled?` y `product?`. Un producto repetido cuenta como
  guardado (se pisa la foto, no se descarta) y un fallido solo en `failedCount`.
  Contrato actualizado (nota de «no hay total» sustituida, dos ejemplos) y cabos
  13 y 17 tachados en el roadmap. Detalle: `progress/summaries/import-run-totals.md`.
- **Verificación:** ./init.sh completo en verde: 60 archivos, 1176 tests, tsc,
  lint y formato OK, exit 0. La primera pasada salió roja por el guardián de
  datos reales (un importe de fixture que coincidía con una captura de `var/`);
  se inventó otro y la segunda pasada quedó verde. Veredicto APROBADO en
  `progress/reviews/import-run-totals.md`.
- **Cierre:** done, pendiente de commit. En esta misma sesión (2026-09-11) se
  cerraron también los cabos 15 y 19 del roadmap en el commit 83dc791
  (`hasRoute` en el test de rutas de Bankinter y `net-worth` en el árbol
  esperado de `src/architecture.test.ts`).

- 2026-09-15 — F46 `revolut-statement`: **la app lee por fin el `.csv` de Revolut y mete sus movimientos en la base de datos** por el mismo camino de importación que los otros cinco bancos — `POST /api/import` deja de saltar esos ficheros, la fecha contable sale de «Fecha de finalización» y la fecha valor de «Fecha de inicio», las filas `DEVUELTO` no entran, cualquier otro estado distinto de `COMPLETADO` va a `unparsedRows`, se guarda el saldo de cada línea y se ancla la cuenta; hay además `POST /api/parser/revolut` para la pasada local sin base de datos. Con el fichero real del 2025: 35 movimientos, 0 filas sin leer y los saldos cuadrando. Sin cambios de esquema → [resumen](summaries/revolut-statement.md)

- 2026-09-18 — F48 `import-warnings-persistence`: **lo que una importación no sabe arreglar sola ya no se pierde al cerrar el informe** — las filas que el parser no pudo leer y los descuadres de saldo quedan guardados en la base de datos con el archivo del que salieron, se piden cuando haga falta con `GET /api/import/warnings` y un descuadre se puede dar por revisado con una nota (`PATCH /api/import/warnings/balance-mismatches/:id`), sin que cambie nada de lo que ya hacía la importación: el archivo se mueve a `procesados/` igual y los contadores del informe siguen siendo los mismos → [resumen](summaries/import-warnings-persistence.md)

- 2026-09-18 — F47 `movements-review-bulk`: **la cola de movimientos sin revisar ya se puede vaciar sin ir de uno en uno** — `GET /api/movements` filtra además por categoría, por «sin categoría» (`uncategorized=true`) y por un trozo de texto de la descripción (`q`, sin distinguir mayúsculas ni tildes, gracias a una columna que PostgreSQL calcula sola), combinándose con los filtros y la paginación que ya había y con los totales saliendo de lo filtrado; y el nuevo `PATCH /api/movements` confirma y/o categoriza hasta 200 movimientos en una sola petición, todo o nada, sin poder tocar importe, fecha ni descripción. Es la parte 1 del traspaso de la pantalla de revisión del frontend → [resumen](summaries/movements-review-bulk.md)

- 2026-09-27 — F49 `honest-totals`: **un movimiento concreto ya se puede sacar de las sumas de ingreso y gasto, y volver a meterlo** — `PATCH /api/movements/:id` y `PATCH /api/movements` escriben `excludedFromTotals` sin tocar importe, fechas ni saldo, y los totals de `GET /api/movements` y `GET /api/overview` dejan fuera los marcados; `GET /api/movements` filtra además por `transfer=only|none` y `excluded=only|none`; y los nuevos `GET /api/transfers` (todas las parejas enlazadas, para deshacer las falsas) y `GET /api/transfers/ambiguous` (los traspasos dudosos, calculados al pedirlos) dejan revisar lo que emparejó la detección. Migración nueva: columna `excludedFromTotals` en `Movement` → [resumen](summaries/honest-totals.md)

- 2026-09-28 — F50 `deposit-earnings`: **ya se ve cuánto generó cada depósito con su .json** — el nuevo `GET /api/investments/deposits` lista todos los depósitos y, si vencieron, lo que generaron (el importe del vencimiento `INTERESES DEP` de su `maturityDate` menos el `principal` de su .json), con el total; sin cifra si el vencimiento no aparece, aparece dos veces, trae menos que el principal o el depósito se canceló antes. Solo lectura, sin migración → [resumen](summaries/deposit-earnings.md)

- 2026-10-02 — F51 `no-real-data-from-db`: **la comprobación de que ningún dato real del humano acaba en el repositorio compara ya contra su base de datos y no contra los archivos de `var/`** — `src/no-real-data.test.ts` deja de leer `var/`; `vitest.global-setup.ts` lee los importes, textos e IBAN de la base por una conexión de solo lectura y se los entrega a los tests en memoria; con la base sin datos la comparación se salta y lo dice → [resumen](summaries/no-real-data-from-db.md)

- 2026-10-02 — F52 `remove-var`: **el backend ya no usa la carpeta `var/` del disco** — `POST /api/import` descarga de Drive, lee, guarda y mueve a `procesados/` sin dejar copia local; las ocho rutas que solo trabajaban con esa copia (las seis `POST /api/parser/<banco>`, `POST /api/import/local` y `POST /api/ingestion/process`) responden 404; para probar un parser con un archivo propio está `pnpm run parse-file <banco> <ruta>`, que enseña recuentos y forma sin guardar nada → [resumen](summaries/remove-var.md)

- 2026-10-02 — F53 `product-file-collision`: **cuando en una misma llamada a `POST /api/import` hay dos archivos de producto con el mismo banco, el mismo `name` y la misma `date`, el primero se guarda y el segundo se rechaza** — sale `failed` con el código `DUPLICATE_PRODUCT_FILE`, no se guarda nada de él, no se mueve a `procesados/` y el informe nombra el archivo con el que coincide y su carpeta de año; importar otro día un archivo corregido del mismo producto y fecha sigue sustituyendo el valor → [resumen](summaries/product-file-collision.md)

- 2026-10-02 — F54 `unparsed-row-review`: **una fila que el parser no pudo leer se puede dar por revisada, con una nota opcional, y devolver a no revisada** — con `PATCH /api/import/warnings/unparsed-rows/:id`; en `GET /api/import/warnings` sigue saliendo, marcada como revisada con su nota y su fecha, y `counts.unparsedRows` cuenta solo las que quedan sin revisar; reimportar el archivo no le quita la marca ni la nota, la fila no se borra y no se crea ningún movimiento a partir de ella → [resumen](summaries/unparsed-row-review.md)

- 2026-10-02 — F55 `db-backup`: **la base de datos se puede copiar a Google Drive y restaurar desde una de esas copias, a mano y desde el terminal** — `pnpm run db:backup` sube un archivo nuevo con fecha y hora a la carpeta de `GOOGLE_DRIVE_BACKUP_FOLDER_ID` sin borrar las anteriores, y `pnpm run db:restore` lista las copias o restaura una en la base que se le diga; sobre una base con tablas solo sigue si se escribe su nombre en el terminal, y lo que había se conserva con otro nombre → [resumen](summaries/db-backup.md)

- 2026-10-13 — F56 `categorized-movements-list`: **aplicar las reglas de categoría dice qué movimientos categorizó, no solo cuántos** — la respuesta de `POST /api/category-rules/apply` trae `categorizedMovements`, un elemento por cada movimiento al que esa pasada le escribió categoría, con su concepto, fecha, importe, tipo, categoría y las reglas que casaron; la misma lista viaja en `categorization` del informe de `POST /api/import` → [resumen](summaries/categorized-movements-list.md)

- 2026-10-16 — F57 `deposit-totals-interest-only`: **en las sumas de entrada y salida un depósito solo cuenta por sus intereses, sin marcar nada** — en los `totals` de `GET /api/movements` y los `period.totals` de `GET /api/overview` una apertura y una cancelación de depósito suman 0 y un vencimiento suma solo su interés; cada movimiento trae `deposit` con lo que suma y, si su capital no es cierto, sale dudoso con el motivo → [resumen](summaries/deposit-totals-interest-only.md)

- 2026-10-16 — revisión del humano con Claude, sin feature: **cinco arreglos y un endpoint nuevo**. (1) La detección de traspasos deja de enlazar dos movimientos que solo coinciden en importe, cuentas y fechas: exige una palabra de transferencia en el concepto o que uno nombre al banco del otro, y lo que no la trae sale como grupo dudoso (ADR-036; 39 de 39 parejas reales la traen, 0 dudosos nuevos). (2) `HOST` pasa a `127.0.0.1` por defecto: la API no tiene autenticación. (3) «Hoy» se calcula en el calendario de Madrid (`src/lib/local-date.ts`) en overview, patrimonio y depósitos. (4) El parser de Bankinter lee `"-2.000"` como −2000 cuando llega como texto. (5) Dos `POST /api/import` a la vez: el segundo responde 409. Y `POST /api/movements/confirm-all`, que da una categoría a todo lo que no la tiene y confirma todo lo pendiente, con `Otros gastos` nueva en el seed. Cabos 26 y 27 apuntados. Suite: 83 archivos, 1.405 tests.

- 2026-10-16 — cinco tareas pequeñas del humano con Claude, sin feature, en un commit: (1) cabo 25 cerrado: la línea de la que sale el saldo de una cuenta se elige por `bookingDate desc, daySequence desc` (nulos al final) **e `id desc`**, y `isAfter` desempata por `id`. (2) Los movimientos de un grupo dudoso de traspasos (`POST /api/import` y `GET /api/transfers/ambiguous`) y los descuadres de saldo (informe de importación y `GET /api/import/warnings`) traen `accountBank` y `accountIban` además de `accountAlias`, para que el frontend pinte «Banco ···dígitos» (cabo 33 del frontend). (3) `GET /api/net-worth` gana `lastDataDate`: la fecha más reciente entre movimientos, valoraciones y fotos de la cuenta remunerada de toda la base, o `null`. (4) Cada importación termina con el cierre automático: tras las reglas, `confirmAllMovements` con `Otros gastos` y `Otros ingresos` buscadas por nombre; el informe lo cuenta en `closing` (`null` si falta alguna) y un fallo viaja en `closingError` sin romper la importación. (5) El ejemplo de `GET /api/net-worth` del contrato vuelve a cuadrar (`investments.total` 28019.15, `total` 33519.15; cabo 5 del frontend).

- 2026-10-17 — F58 `recurring-expenses`: **`GET /api/recurring-expenses` dice cuánto cuesta un mes** — los recibos uno por uno (periodicidad, importe habitual, si han subido), las transferencias y bizum a personas en un grupo y el gasto variable por categoría, cada uno sumado por mes, con sus movimientos y el total; calculado al leer, sin escribir nada → [resumen](summaries/recurring-expenses.md)

- 2026-10-17 — F59 `recurring-people-by-category`: en `GET /api/recurring-expenses`, una transferencia o un bizum con una categoría que no sea `Otros gastos` ni `Transferencias a personas` sale de «a personas» y va al gasto variable de esa categoría, sin dejar de contar en el total → [resumen](summaries/recurring-people-by-category.md)

- 2026-10-18 — F60 `category-origin-and-rule-reapply`: cada movimiento dice en `categorySource` quién le puso la categoría (`manual`, `rule` o `closing`), y crear o cambiar una regla recoloca en ese momento lo que `confirmAllMovements` dejó en `Otros gastos` / `Otros ingresos`, sin tocar nunca lo puesto a mano, y devuelve lo que movió en `categorization` → [resumen](summaries/category-origin-and-rule-reapply.md)

- 2026-10-18 — F61 `rule-suggestions`: `GET /api/category-rules/suggestions` propone reglas con los conceptos que más se repiten en `Otros gastos` / `Otros ingresos`, cada una con su texto y los movimientos que recogería, y `GET /api/category-rules/preview` dice qué movería crear una regla antes de crearla; las dos sin escribir nada → [resumen](summaries/rule-suggestions.md)

- 2026-10-20 — F62 `own-accounts`: hay una tabla de cuentas y productos propios (`/api/own-accounts`) y una lista de las formas del nombre del titular; un movimiento cuyo concepto nombra una de ellas deja de contar en las tres sumas sin marcarlo, uno que solo nombra un banco queda dudoso y sigue contando, y el humano lo resuelve con `ownershipDecision` en `PATCH /api/movements/:id` → [resumen](summaries/own-accounts.md)

- 2026-10-21 — F63 `expenses-by-category`: `GET /api/expenses-by-category` da lo gastado por categoría en un mes o un año natural frente al mes anterior, al mismo mes del año pasado o al año anterior, con la diferencia, si es nueva o ya no está, sus movimientos y, en el año, cuánto sale al mes, separado en fijo y variable según la marca `isFixed` que el humano pone en cada categoría con `PATCH /api/categories/:id` → [resumen](summaries/expenses-by-category.md)

- 2026-10-25 — F64 `retire-recurring-expenses`: `GET /api/recurring-expenses` ya no existe y responde 404, porque la sustituye `GET /api/expenses-by-category`; su módulo se ha borrado y el contrato la lista en «Rutas retiradas» → [resumen](summaries/retire-recurring-expenses.md)

- 2026-10-28 — **Mantenimiento, sin feature:** fuera el campo `packageManager` de `package.json` (y su bloque en `pnpm-lock.yaml`; el pnpm del equipo pasa a mandar, probado con 11.22.0 y 12.5.1) y dependencias al día: parches de Prisma 7.10.1, fastify 5.12.7, fastify-plugin 6.0.1, pg 8.23.1 (una sola copia), Prettier 3.9.10 y Vitest 5.0.5, oxlint 1.90.0 y `@googleapis/drive` 27 (solo cambian comentarios). `@types/node` sigue en 24 y `prisma` 8 (rc) no se sube. `pnpm audit --prod` baja de 34 a 30 avisos (cabo 27). Reviewer `APPROVED` en la segunda revisión → [implementación](implementations/dependency-upgrade-2026-10.md), [revisión](reviews/dependency-upgrade-2026-10.md)
- 2026-11-02 — F65 `expenses-by-category-reject-year-zero`: `GET /api/expenses-by-category` solo acepta `year` y `month` con años desde el 2000; un año anterior, `0000` incluido, responde `400 VALIDATION_ERROR` en vez de pasar la validación o responder 500 (cabo 30 cerrado) → [resumen](summaries/expenses-by-category-reject-year-zero.md)
- 2026-11-02 — F66 `import-statement-all-or-nothing`: un extracto que falla al importarse ya no deja nada guardado (ni movimientos, ni la cuenta si se creó con él, ni el ancla, ni los saldos rellenados, ni avisos); cada archivo va en una transacción de 60 s como máximo y los demás archivos de la misma importación se quedan (cabo 26 cerrado) → [resumen](summaries/import-statement-all-or-nothing.md)
- 2026-11-04 — F67 `investments-gains`: nueva consulta `GET /api/investments/gains` con lo que gana o pierde cada fondo, ETF, cartera y depósito desde que se abrió (invertido, valor, ganancia en € y %, fecha del dato), vivos y cerrados aparte y el total de los vivos; un depósito vivo reparte su ganancia esperada por días y uno cancelado cierra con 0 → [resumen](summaries/investments-gains.md)
- 2026-11-06 — F68 `movements-hide-not-counted`: `GET /api/movements?hideNotCounted=true` esconde lo marcado como que no cuenta y lo emparejado como traspaso salvo los movimientos de depósito que suman algo (un vencimiento con su interés sigue en la lista y en los totales); los totales salen iguales con y sin el parámetro. Encargo del frontend (su cabo 37 b) → [resumen](summaries/movements-hide-not-counted.md)
- 2026-11-08 — F69 `last-imports`: la importación guarda el día en que importó cada cuenta y cada producto, y la consulta nueva `GET /api/last-imports` dice, por cada cuenta y producto vivo, hasta qué fecha hay datos, qué día se importó, si se espera cada mes y los tramos sin datos → [resumen](summaries/last-imports.md)
- 2026-11-10 — F70 `product-file-same-opening`: un archivo de producto con un `name` nuevo y el mismo banco, tipo y día de apertura que un producto ya guardado (vivo o cerrado, depósitos incluidos) se rechaza con `SAME_OPENING_PRODUCT`: no se guarda nada, no se mueve a `procesados/` y el mensaje nombra el producto con el que coincide; los demás archivos siguen → [resumen](summaries/product-file-same-opening.md)
- 2026-11-10 — F71 `myinvestor-investment-purchases`: una compra de inversión en la cuenta de MyInvestor (ETF, ETC, fondo, también uno que la app no ha visto nunca) ya no cuenta como gasto en los totales de movimientos, en Overview ni en Expenses by category, sin marcarla a mano; se decide al sumar, sin escribir en la base, y cada movimiento de `GET /api/movements` trae el campo `investmentPurchase` → [resumen](summaries/myinvestor-investment-purchases.md)
- 2026-12-02 — F72 `review-after-import`: nueva consulta `GET /api/needs-attention` que reúne en un solo sitio los siete tipos de dudoso que la app ya detectaba (dudosos de cuenta propia, compras de MyInvestor sin certeza, movimientos de depósito dudosos, descuadres de saldo, filas ilegibles, traspasos con varias parejas y tramos sin datos), y el informe de `POST /api/import` trae `needsAttention` con lo que ha pasado a pendiente en esa importación y cuántos quedan en total; no guarda nada ni cambia ninguna suma → [resumen](summaries/review-after-import.md)
- 2026-12-06 — F73 `needs-attention-checked`: lo pendiente de `GET /api/needs-attention` que no tiene otra forma de resolverse (compras de MyInvestor sin certeza, movimientos de depósito dudosos y tramos sin datos) se puede dar por mirado uno a uno con `POST /api/needs-attention/checks`, con nota opcional; deja de contar como pendiente, en la consulta y en el informe de cada importación, y sale aparte en `checked`; `DELETE /api/needs-attention/checks/:id` quita la marca, y las marcas cuyo elemento ya no se detecta se borran al terminar la siguiente importación → [resumen](summaries/needs-attention-checked.md)
- 2026-12-16 — F74 `categorize-similar`: nueva consulta de solo lectura `GET /api/movements/:id/similar` que, dado un movimiento, devuelve el texto que se propondría para él en una regla (`matchText`) y los demás movimientos del mismo tipo, de cualquier cuenta, cuya descripción lo contiene, cada uno con su categoría y de dónde salió (`categorySource`), en el orden de `GET /api/movements`; los elegidos se cambian con el `PATCH /api/movements` que ya existía, sin crear regla → [resumen](summaries/categorize-similar.md)
- 2026-12-16 — F75 `bbva-statement`: el Excel de movimientos de BBVA, subido tal cual a Drive, se importa en la única cuenta de BBVA con su fecha, fecha valor, concepto (`Concepto` + `Movimiento`), importe y saldo de cada línea, sin escribir nada a mano en el archivo; antes la importación se lo saltaba → [resumen](summaries/bbva-statement.md)
- 2026-12-17 — Mantenimiento `postgres-only-localhost`: PostgreSQL se publica solo en `127.0.0.1:5434`; antes aceptaba conexiones por la red local → [resumen](summaries/postgres-only-localhost.md)

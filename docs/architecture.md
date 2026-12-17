# Arquitectura — Qué significa "hacer un buen trabajo"

> **Este documento es la referencia de arquitectura del backend y lo posees tú
> (humano).** Recoge las decisiones ya tomadas. Donde el código actual todavía
> diverge del destino descrito, se indica explícitamente.

## Principios

> Basado en el patrón estándar Fastify + Prisma (capas HTTP → servicio → datos).
> Nota de realidad: implementados por la feature #2 "foundations" (2026-07-11).
> El código de `src/` cumple estos principios; `src/architecture.test.ts` los
> guarda como test (no `process.env` fuera de `config/`, rutas sin `prisma`,
> árbol de módulos presente).

1. **La capa HTTP no contiene lógica de negocio.** Una ruta
   (`modules/<recurso>/*.routes.ts`) solo: valida la entrada con un JSON Schema,
   llama a un servicio y formatea la salida. Toda decisión de negocio vive en el
   servicio del módulo (`modules/<recurso>/*.service.ts`).

2. **El acceso a datos se aísla.** Solo la capa de servicios/repositorio habla
   con Prisma (`fastify.prisma`). Ninguna ruta importa el cliente de Prisma
   directamente.

3. **Errores explícitos y tipados.** Las funciones que pueden fallar lanzan
   errores de dominio nombrados (`NotFoundError`, `ValidationError`, …), no
   devuelven `null` ambiguo. Un error handler central los traduce a respuesta HTTP.

4. **Configuración validada al arrancar.** La app no lee `process.env` disperso:
   lo hace en un único punto que valida al inicio y falla con mensaje claro si
   falta algo obligatorio (`DATABASE_URL`).

5. **Composición por plugins.** La infraestructura compartida (Prisma, config,
   error handler) se registra como plugins Fastify con `fastify-plugin`, no
   como singletons importados sueltos.

## Estructura de carpetas

> **DECIDIDO — estructura por módulos** (ver ADR-004). Alineado con la feature #2
> ("estructura por features"). Árbol implementado (feature #2, 2026-07-11).
>
> **La organización es por recurso, no por capa.** Cada recurso agrupa su ruta,
> su servicio, sus schemas y sus tipos en `modules/<recurso>/`. La separación de
> responsabilidades (HTTP → servicio → datos) de los Principios se mantiene
> idéntica; lo único que cambia es que los archivos de un mismo recurso viven
> juntos en vez de repartidos por carpetas de capa.

```
src/
  server.ts              # punto de entrada: carga env, arranca listen()
  app.ts                 # buildApp(): registra infra transversal + módulos
  architecture.test.ts   # test guardián de los invariantes de este árbol
  config/                # carga y validación de env tipada (loadConfig)
  plugins/               # plugins Fastify transversales
    prisma.ts            #   expone fastify.prisma + cierre limpio
    drive.ts             #   expone fastify.drive (sin handshake eager, ADR-007)
    error-handler.ts     #   setErrorHandler + setNotFoundHandler centrales
  lib/                   # utilidades de infraestructura
    prisma.ts            #   fábrica de PrismaClient (driver adapter pg)
    drive.ts             #   fábrica del cliente de Drive + checkDriveConnection
    drive-structure.ts   #   estructura en Drive (files.*): carpetas, subir, mover (ADR-008)
    parsed-statement.ts  #   CONTRATO de salida de todo parser de banco (ADR-013)
  errors/                # clases de error de dominio (AppError, ...)
  modules/                 # un directorio por recurso (vertical slice)
    accounts/              # cuentas bancarias (data-model, ADR-011)
      accounts.routes.ts   #   capa HTTP: valida, llama al servicio, formatea
      accounts.service.ts  #   lógica de negocio; único que habla con Prisma
      accounts.schema.ts   #   JSON Schemas del recurso
      accounts.types.ts    #   tipos del recurso (CreateAccountBody, ...)
    categories/            # catálogo de categorías (un nivel de subcategoría)
      categories.routes.ts
      categories.service.ts
      categories.schema.ts
      categories.types.ts
    movements/             # movimientos: SOLO LECTURA (entran por importación)
      movements.routes.ts  #   solo GET /
      movements.service.ts #   listado + helpers de dominio (saldo, totales, signo)
      movements.types.ts   #   (sin *.schema.ts: no hay body que validar)
    health/
      health.routes.ts
    ingestion/             # detección de archivos pendientes en Drive (drive-read)
      ingestion.routes.ts  #   GET /api/ingestion/pending
      ingestion.service.ts #   detectPending: cuenta y lista los pendientes; no descarga,
                           #   no mueve y no usa el disco (ADR-032)
      ingestion.types.ts   #   tipos de la respuesta (DetectionResult, ...)
    import/                # el importador: Drive -> parser -> base de datos (ADR-015)
      import.routes.ts     #   POST /api/import
      import.service.ts    #   recorrido, descarga a memoria, mapeo, dedup y movimiento
                           #   a procesados/; no escribe ningún archivo (ADR-032)
      import.types.ts      #   BankParserAdapter (registro inyectado) + informe por fichero
      import.parse-file.ts #   lo que ejecuta `pnpm run parse-file`: pasa UN archivo por el
                           #   parser de su banco y resume recuentos y forma, sin base de
                           #   datos ni Drive (ADR-032)
    bankinter/             # parser del extracto .xlsx de Bankinter (bankinter-parser)
      bankinter.parser.ts  #   parser puro (buffer .xlsx -> movimientos + IBAN), sin BD/Drive
      bankinter.types.ts   #   SOLO lo suyo: BankinterParseResult = ParsedStatement<'bankinter'>
                           #   (ADR-013)
      bankinter.fixture.ts #   helper de test: genera .xlsx sintético en memoria (exceljs)
    myinvestor/            # las DOS entradas de MyInvestor: extracto .csv + productos .json
      myinvestor.format.ts #   números y fechas de ESTE banco (compartido solo dentro)
      myinvestor.statement.parser.ts # parser puro (buffer .csv -> movimientos), sin BD/Drive
      myinvestor.product.parser.ts   # parser puro de UN .json de producto escrito a mano,
                           #   sin BD/Drive y sin usar el normalizador del .csv (ADR-016)
      myinvestor.service.ts #  parseMyinvestorProductFile: lo que el registro de productos
                           #   de src/app.ts entrega al importador
      myinvestor.types.ts  #   SOLO lo suyo: MyinvestorStatementResult =
                           #   ParsedStatement<'myinvestor'> + los tipos de producto
                           #   (ParsedProduct, ParsedValuation, ...) (ADR-014/016)
      myinvestor.fixture.ts #  helper de test: CSV y JSON de producto sintéticos en memoria
    trade-republic/        # el ÚNICO banco sin parser de lo que emite el banco (ADR-024):
                           #   su .pdf no se abre nunca
      trade-republic.product.parser.ts # parser puro de UN .json de cuenta remunerada
                           #   escrito a mano, con el CUADRE aritmético que rechaza el
                           #   mes cuyos cinco importes no encajan
      trade-republic.service.ts  # parseTradeRepublicProductFile: lo que el registro de
                           #   productos de src/app.ts entrega al importador
      trade-republic.types.ts    # SOLO lo suyo: ParsedSavingsAccount;
                           #   NO comparte tipo con los productos de MyInvestor (ADR-024)
      trade-republic.fixture.ts  # helper de test: archivos de cuenta sintéticos en memoria
    investments/           # inversiones: productos y su valoración (ADR-012)
      investments.model.test.ts  # CARPETA PARCIAL a propósito: la f9 es esquema +
                                 #   migración, sin superficie HTTP (precedente:
                                 #   health/). La completará la feature de
                                 #   importación con su *.service.ts, y más
                                 #   adelante las rutas de patrimonio.
      investments.deposit-movements.ts # resolveDepositMovements (F57, ADR-035): función
                                 #   pura que dice qué suma cada movimiento de depósito;
                                 #   sin Prisma y sin nombrar ningún banco
    backup/                # la copia de la base de datos a Drive y su restauración
                           #   (ADR-034). SIN rutas y sin que nada de src/ lo importe:
                           #   lo ejecutan scripts/db-backup.ts y scripts/db-restore.ts
      backup.service.ts    #   createBackup, listBackups, restoreBackup y los textos
                           #   que imprimen los dos comandos
      backup.database.ts   #   lo que se ejecuta dentro del contenedor, siempre con
                           #   `docker exec gastos-postgres` (pg_dump, pg_restore, psql)
      backup.drive.ts      #   lo que se le pide a Drive: localizar la carpeta, añadir
                           #   un archivo y listar; nada que borre, mueva o renombre
      backup.confirm.ts    #   la pregunta del nombre de la base, solo en un terminal
      backup.types.ts      #   tipos del módulo (BackupDeps, ContainerCommand, ...)
      backup.fixture.ts    #   helper de test: cliente de Drive simulado en memoria
      backup.docs.test.ts  #   comprueba que docs/database-backup.md tiene los pasos
      backup.scripts.test.ts #  lanza los dos scripts con un .env mal escrito y fija
                           #   qué imprimen y con qué código salen
      backup.drive.test.ts #   sube una copia con el cliente de Drive de verdad y sin red:
                           #   el contenido tiene que ir como flujo de lectura
  generated/prisma/      # cliente Prisma generado (no se versiona)
```

> **Regla para decidir dónde va un archivo:** ¿pertenece a un recurso concreto?
> → `modules/<recurso>/`. ¿lo usan todos y no es de nadie (config, cliente
> Prisma, error handler, clases de error)? → carpeta transversal (`config/`,
> `plugins/`, `lib/`, `errors/`).
>
> Nota de migración: **ejecutada** (feature #2, 2026-07-11). Los antiguos
> `src/routes/{health,expenses}.ts` viven ahora en `modules/<recurso>/` con el
> `*.service.ts` extraído (la lógica y `fastify.prisma` fuera de la ruta) y el
> `*.schema.ts`. `src/routes/` ya no existe (lo guarda
> `src/architecture.test.ts`).
>
> Nota de la feature #8 "data-model" (2026-08-06): `modules/expenses/` **se
> borró** (era el placeholder del bootstrap) y lo sustituyen `accounts/`,
> `categories/` y `movements/`. `src/architecture.test.ts` guarda que la carpeta
> ya no exista, que las tres rutas nuevas no importen Prisma y que `movements`
> siga siendo de solo lectura.

## Flujo de datos

```
Request
  → ruta (*.routes.ts)      valida con JSON Schema (AJV)
  → servicio (*.service.ts) aplica reglas de negocio
  → Prisma (fastify.prisma) habla con PostgreSQL
  ← servicio                devuelve datos de dominio
  ← ruta                    formatea la respuesta (status + body del contrato)
Response

Errores: cualquier throw de dominio → error-handler central → respuesta HTTP normalizada
```

## Decisiones de arquitectura (ADRs)

> ADRs que documentan las decisiones tomadas en el bootstrap.

### ADR-001: ESM + NodeNext

- **Fecha:** 2026-07-07
- **Estado:** aceptada (implementada en el código)
- **Contexto:** proyecto Node/TS nuevo; elegir sistema de módulos.
- **Decisión:** ESM (`"type": "module"`) con `module`/`moduleResolution`
  `NodeNext`. Imports relativos con extensión `.js`.
- **Alternativas consideradas:** CommonJS (más simple, sin extensiones) — se
  descartó por ser el modo legacy y porque el generador `prisma-client` de
  Prisma 7 emite ESM de forma natural.
- **Consecuencias:** hay que escribir `.js` en imports relativos; a cambio,
  runtime moderno y sin transpilación intermedia en dev (`tsx`).

### ADR-002: Prisma 7 con driver adapter (`@prisma/adapter-pg`)

- **Fecha:** 2026-07-07
- **Estado:** aceptada (implementada)
- **Contexto:** Prisma 7 sacó la URL de conexión del `schema.prisma`.
- **Decisión:** conexión del CLI en `prisma.config.ts`; en runtime, driver
  adapter `PrismaPg` con `DATABASE_URL` en `src/lib/prisma.ts`.
- **Alternativas consideradas:** generador clásico `prisma-client-js` sin
  adapter — se descartó por estar en vía de deprecación en Prisma 7.
- **Consecuencias:** `.env` debe cargarse manualmente. Lo hace
  `src/lib/load-env-file.ts` con `process.loadEnvFile()` nativo de Node 24; un
  `.env` ausente se ignora, cualquier otro error se lanza.

### ADR-003: Validación con JSON Schema nativo de Fastify

- **Fecha:** 2026-07-07
- **Estado:** aceptada (implementada parcialmente)
- **Contexto:** validar cuerpos/params de las peticiones.
- **Decisión:** usar el `schema` nativo de Fastify (AJV) por endpoint.
- **Alternativas consideradas:** Zod/Typebox — más ergonómicos y con inferencia
  de tipos, pero suman dependencia. Reconsiderar si crece la superficie de API.
- **Consecuencias:** validación rápida y sin deps; los tipos del `Body` se
  declaran a mano (no se infieren del schema).

### ADR-004: Organización de carpetas por módulos (vertical slices)

- **Fecha:** 2026-07-08
- **Estado:** aceptada
- **Contexto:** elegir cómo agrupar el código en `src/`: por capa (`routes/`,
  `services/`, `schemas/`) o por recurso/feature (`modules/expenses/{routes,
  service,schema}`). La feature #2 pide en su `intent` una "estructura por
  features"; el borrador inicial proponía por capa y dejaba la decisión abierta.
- **Decisión:** organizar por **módulos**. Cada recurso vive en
  `modules/<recurso>/` con sus archivos `*.routes.ts`, `*.service.ts`,
  `*.schema.ts` y `*.types.ts`. La infraestructura transversal que no pertenece a
  ningún recurso (config, cliente Prisma, error handler, clases de error) queda
  fuera, en `config/`, `plugins/`, `lib/` y `errors/`.
- **Alternativas consideradas:** organización **por capa** — descartada porque
  esta app crece por recurso (expenses, income, categories, dashboard) y por
  capa cada cambio de un recurso se reparte por 4 carpetas. También contradecía
  el `intent` de la feature #2.
- **Consecuencias:** cada módulo se registra como plugin Fastify con su prefijo
  (encaja con el modelo `register` + `prefix` de Fastify). La separación de
  responsabilidades de los Principios (HTTP → servicio → datos) no cambia: solo
  cambia dónde se agrupan los archivos. Alta cohesión por recurso; encontrar,
  tocar y borrar una feature se hace en un único sitio.

### ADR-005: Manejo de errores — jerarquía `AppError` + handler central de Fastify

- **Fecha:** 2026-07-11
- **Estado:** aceptada (implementada en la feature #2)
- **Contexto:** el `intent` de la feature #2 exige que todo error salga "con un
  formato consistente en toda la app". El patrón concreto estaba delegado al
  agente (ver `specs/02-foundations/`).
- **Decisión:** clases de error de dominio (`AppError` con `code` + `statusCode`;
  subclases `NotFoundError`, `ValidationError` en `src/errors/app-error.ts`) +
  `setErrorHandler` central registrado como plugin `fp`
  (`src/plugins/error-handler.ts`), con `setNotFoundHandler` para normalizar
  también el 404 de router. Formato único del body de error:
  `{ statusCode, code, message }`; los errores no-`AppError` responden un 500
  genérico sin detalles internos y se loguean con `request.log.error`.
- **Alternativas consideradas:** armar respuestas por ruta (statu quo) — el
  formato deriva con el tiempo, es la incoherencia que el intent impide;
  `http-errors` / `@fastify/sensible` — resuelven el status pero no dan un
  `code` de dominio estable y añaden dependencia para 3 clases pequeñas.
- **Consecuencias:** las rutas no arman bodies de error a mano; nuevas
  subclases (p. ej. `ConflictError`) se añaden cuando una feature las
  necesite. El contrato (`docs/api-contract.md` §Errores) documenta los
  códigos estables.
  - **Subclase añadida (feature #4 "drive-structure", 2026-07-25):**
    `UnknownBankError` (`UNKNOWN_BANK`, 404), la nueva subclase idiomática que
    esta feature necesitó para distinguir "banco con formato válido pero no
    registrado" tanto de `ValidationError` (formato inválido, 400) como de
    `DriveConnectionError` (fallo de Drive, 503). Ver ADR-008.
  - **Subclases añadidas (feature #8 "data-model", 2026-08-06):**
    `ConflictError` (`CONFLICT`, 409) — el `iban` de una cuenta y la categoría
    raíz `(kind, name)` son únicos, y el `P2002` de Prisma se traduce a un 409
    claro en vez de escaparse como 500; y `MissingAccountDataError`
    (`MISSING_ACCOUNT_DATA`, **422**) — los metadatos de un extracto no bastan
    para crear la cuenta, distinguible de `VALIDATION_ERROR` (400, formato) y de
    `NOT_FOUND` (404) para que el frontend pueda ofrecer el alta manual
    exactamente en ese caso. `MISSING_ACCOUNT_DATA` queda **reservado** en el
    contrato (interno; lo devolverá la feature de importación). Ver ADR-011.

### ADR-006: Validación de configuración de entorno a mano

- **Fecha:** 2026-07-11
- **Estado:** aceptada (implementada en la feature #2)
- **Contexto:** la config por entorno debe validarse al arrancar y fallar con
  mensaje claro (Principio 4). ¿Librería declarativa o validador manual?
  Decisión delegada al agente (ver `specs/02-foundations/design.md` §2).
- **Decisión:** validador manual tipado en `src/config/env.ts`
  (`loadConfig(env)`): 4 variables, 1 obligatoria; acumula todos los problemas
  en un único error. `src/server.ts` hace fail-fast (stderr + `exit(1)`).
- **Alternativas consideradas:** `@fastify/env` — valida dentro del ciclo de
  plugins, demasiado tarde para el `logLevel` que se necesita al crear la
  instancia, y añade dependencia; Zod/znv — contradice ADR-003 (no sumar
  librerías de schema).
- **Consecuencias:** menos declarativo y sin coerción automática.
  **Umbral para reconsiderar:** si las variables crecen (>8-10) o aparecen
  tipos complejos, reevaluar `@fastify/env`.
  - **Evaluado el 2026-07-20 (feature "drive-connection"):** las tres variables
    de Drive llevan la cuenta de 4 a **7**. Se **mantiene el validador manual**:
    aún no se cruza el umbral (7 de 8-10) y las tres nuevas son el caso más
    simple posible (strings obligatorios, sin coerción ni enum). Reevaluar de
    verdad cuando la feature 4 lleve la cuenta a 8 **y** aparezca la primera
    variable que no sea un string plano (detalle en
    `specs/03-drive-connection/design.md` §3).
  - **Evaluado el 2026-07-25 (feature "drive-structure"):**
    `GOOGLE_DRIVE_ROOT_FOLDER_ID` lleva la cuenta a **8**. Se **mantiene el
    validador manual**: la 8ª variable sigue siendo un string plano obligatorio
    (fileId), sin coerción ni enum, así que se cruza el umbral en **número** pero
    no en **tipo**. Reevaluar `@fastify/env` cuando aparezca la primera variable
    que no sea un string plano (detalle en `specs/04-drive-structure/design.md` §10,
    ADR-008 consecuencias).

### ADR-007: Conexión con Google Drive — `@googleapis/drive` + OAuth2 con refresh token

- **Fecha:** 2026-07-14
- **Estado:** aceptada (implementada en la feature #3)
- **Contexto:** la feature #3 necesita que el backend hable con el Google Drive
  **personal** del dueño (cuenta Gmail, sin Workspace) de forma desatendida, como
  cimiento de la ingesta automática. El `intent` delegaba en el agente el
  mecanismo de auth, la librería y la forma de exponer el cliente; el humano
  cerró el 2026-07-14 el scope y la política de arranque.
- **Decisión:**
  1. **Librería:** `@googleapis/drive@^20.2.0`, única dependencia nueva.
     `google-auth-library` **no** se declara: se usa el `auth` que el paquete
     reexporta.
  2. **Auth:** OAuth2 con refresh token de larga duración, cliente OAuth de tipo
     *Desktop app*, app publicada **"In production"**. El consentimiento es
     manual y se hace **una vez** con un script fuera de `src/`.
  3. **Scope:** `https://www.googleapis.com/auth/drive` completo (restringido),
     como constante de código.
  4. **Exposición:** triángulo `config/env.ts` + `lib/drive.ts` (fábrica pura) +
     `plugins/drive.ts` (plugin `fp` que decora `fastify.drive`), igual que
     Prisma pero **sin handshake eager**: el cliente se construye sin I/O y la
     conectividad se comprueba bajo demanda en `GET /health/drive`.
  5. **Errores:** `DriveConnectionError` (`DRIVE_CONNECTION_ERROR`, 503) envuelve
     todo error de la librería con un mensaje fijo; el error crudo nunca sale.
- **Alternativas consideradas:**
  - **`googleapis` (monolito):** 207 MB frente a 2,45 MB (~85x) para
    funcionalidad idéntica en Drive. Descartada por peso.
  - **Service Account:** descartada — **no funciona** con Drive personal: no
    tiene cuota de almacenamiento y no puede poseer archivos, así que la subida
    de la feature 4 fallaría con `403 storageQuotaExceeded`. Sus dos vías de
    escape (Shared Drives, domain-wide delegation) exigen Google Workspace **de
    pago**.
  - **ADC:** no es un mecanismo de auth, solo descubrimiento de credenciales;
    acaba en una Service Account (mismo problema) o en credenciales de `gcloud`
    de desarrollo, y añade magia implícita que dificulta el fail-fast al arrancar.
  - **Scope `drive.file` (no sensible):** descartado por el humano con las
    alternativas delante. No sirve para el diseño acordado: es acceso *por
    archivo*, no ve la raíz creada a mano ni los archivos depositados a mano,
    que es el corazón de la idea nº1. No existe un scope de "solo esta carpeta".
  - **Handshake eager en el arranque (como Prisma `$connect()`):** descartado por
    el humano. Ataría cada `app.ready()` de la suite a una llamada de red real a
    Google, y no hay "Drive local" con el que compensarlo.
- **Consecuencias:**
  - **Coste asumido conscientemente:** el refresh token da acceso de
    lectura/escritura a **todo** el Drive del dueño; si se filtra, se filtra todo.
    Mitigaciones: solo en `.env` (gitignoreado), nunca en logs (los errores se
    envuelven con mensaje fijo), nunca en el repo (`.env.example` con
    placeholders, guardado por test), revocable en
    [myaccount.google.com/permissions](https://myaccount.google.com/permissions).
  - `pnpm dev` deja de arrancar sin las tres credenciales. La suite no las
    necesita: usa placeholders en `vitest.config.ts` (posible solo gracias al
    arranque lazy; R8 lo convierte en test).
  - La feature 4 hereda el cliente vía `fastify.drive` sin volver a resolver auth.
  - **Umbral de ADR-006 evaluado**: 7 variables tras esta feature; se mantiene el
    validador manual (razones en `specs/03-drive-connection/design.md` §3).

### ADR-008: Estructura en Drive — servicio interno idempotente en `lib/`, Drive como registro de bancos, raíz por env

- **Fecha:** 2026-07-24
- **Estado:** aceptada (implementada en la feature #4; modelo de identidad de banco
  revisado en la puerta de aprobación el 2026-07-24)
- **Contexto:** la feature #4 crea la organización física de la ingesta en el Drive
  del dueño: `notas-banco/<banco>/<año>/procesados/`. Se apoya en el cliente de la
  feature #3 (`fastify.drive`, ADR-007) sin volver a montar auth. El `intent`
  delegó: resolución nombre→fileId + idempotencia + carrera; cómo conoce la raíz;
  superficie de exposición; e identidad de banco/validación de año. En la puerta de
  aprobación el humano fijó el **modelo de identidad de banco** (ver Decisión 7).
- **Decisión:**
  1. **Ubicación:** funciones puras en `src/lib/drive-structure.ts` (contraparte
     `files.*` de `lib/drive.ts`, que se queda "solo conexión"). Reciben el
     `AppDriveClient` por parámetro (seam inyectable, testeable sin red).
  2. **Exposición:** **servicio interno, sin endpoints**. El consumidor es la
     ingesta (feature futura); no se abre superficie HTTP sin auth sobre scope
     completo. `api-contract.md` sin endpoints nuevos; `DRIVE_CONNECTION_ERROR` y
     el nuevo `UNKNOWN_BANK` quedan **reservados**.
  3. **Raíz:** variable **obligatoria** `GOOGLE_DRIVE_ROOT_FOLDER_ID` (8ª variable),
     validada al arrancar; el backend **nunca** crea la raíz. Campo hermano
     `config.driveRootFolderId` (no dentro de `DriveCredentials`).
  4. **Idempotencia y carrera:** `findFolder` busca por `files.list` (`q` por
     nombre+mimeType+padre+`trashed=false`) y de-duplica de forma determinista (la
     más antigua); `ensureFolder` crea solo si no existe, con lock en memoria por
     `(padre, nombre)` para el concurrente **intra-proceso**. **Límite:** el lock es
     de un proceso; en multi-instancia pueden aparecer duplicados, hechos
     inofensivos por la de-dup pero no borrados.
  5. **"No a medias":** Drive no tiene transacciones; se garantiza por convergencia
     idempotente en el reintento + no reportar éxito parcial (no rollback).
  6. **Subir/mover:** `files.create` con `media` (archivo nuevo, nunca
     sobrescribe); `files.update` con `addParents`/`removeParents` (mover a
     `procesados`).
  7. **Identidad de banco — Drive es el registro; crear es explícito (decisión del
     humano en la puerta):** las **subcarpetas directas de la raíz** son la única
     fuente de verdad de "qué bancos existen" (no hay lista en config ni BD). Dos
     operaciones separadas: **`resolveBankFolder`** (ruta por defecto, segura) exige
     que la carpeta de banco exista; si no, lanza `UnknownBankError` con la lista de
     bancos conocidos y una sugerencia por distancia de edición (Levenshtein ≤ 2,
     desempate alfabético), y **no crea nada**. **`createBank`** (operación explícita
     y aparte) es el **único** camino de alta, idempotente. El nivel año y su
     `procesados/` se auto-crean siempre (rutina acotada por la validación de año).
     La validación de **forma** del slug (`^[a-z0-9-]{1,64}$`, no `procesados`) y del
     año (`^\d{4}$` en 2000-2100) protege el nombre de carpeta **y** el filtro `q`
     (sin escapar).
  8. **Errores:** `ValidationError` (formato de slug/año inválido, 400) y
     `DriveConnectionError` (fallo de Drive, 503) se **reutilizan**; se **añade**
     `UnknownBankError` (`UNKNOWN_BANK`, 404) para "banco con formato válido pero no
     registrado", requisito de distinguibilidad del humano.
- **Alternativas consideradas:**
  - **Auto-crear el banco en la ruta normal (modelo anterior, descartado por el
    humano en la puerta):** un typo en el slug (`santender` por `santander`) crearía
    silenciosamente una carpeta de banco nueva y equivocada, donde la ingesta
    depositaría sin que nadie lo note. Separar usar (resuelve-existente) de crear
    (explícito) cierra ese agujero: un banco mal escrito falla ruidosamente con
    lista + sugerencia en vez de crear basura.
  - **Flag `{ create: true }` en la ruta normal en vez de función aparte:**
    descartada — un booleano es fácil de colar por descuido y reabre el agujero del
    typo; una función dedicada (`createBank`) hace el alta imposible por accidente.
  - **Lista cerrada de bancos hardcodeada en código:** descartada — obligaría a un
    deploy por banco nuevo y a inventar nombres sin conocerlos; el registro en Drive
    da la misma seguridad sin acoplar la lista al código.
  - **Reutilizar `ValidationError` (o `NotFoundError`) para banco desconocido:**
    descartada — rompe la distinguibilidad que el humano exige (indistinguible del
    formato inválido, o del not-found genérico de dominio).
  - **Endpoints de API:** descartada — superficie HTTP sin consumidor ni auth sobre
    scope completo; la ingesta definirá su contrato cuando exista.
  - **`rootFolderId` dentro de `DriveCredentials`:** descartada — no es credencial
    y ensuciaría la firma de `createDriveClient`.
  - **`appProperties` como marca de unicidad:** descartada — Drive no la impone, no
    elimina la carrera, complica la lectura.
  - **Borrar lo creado al fallar (rollback):** descartada — destructivo y contrario
    a la idempotencia que quiere reutilizarlo en el reintento.
- **Consecuencias:**
  - **8ª variable de entorno.** El umbral de ADR-006 se cruza en número (8) pero
    **no en tipo** (sigue siendo string plano): se **mantiene el validador manual**;
    reevaluar `@fastify/env` cuando aparezca la primera variable no-string.
  - **Nueva subclase de error `UnknownBankError`** en `src/errors/app-error.ts`
    (idiomática bajo ADR-005). El `error-handler` la mapea sin cambios.
  - `pnpm dev` deja de arrancar sin `GOOGLE_DRIVE_ROOT_FOLDER_ID`. La suite usa
    placeholder.
  - **Dar de alta un banco es una acción deliberada** (`createBank` o crear la
    subcarpeta a mano en Drive). La ingesta cotidiana nunca crea bancos: un banco
    desconocido falla con lista + sugerencia.
  - La ingesta (feature futura) hereda el servicio sin re-resolver auth ni estructura,
    y puede discriminar `UNKNOWN_BANK` para ofrecer el alta.
  - `src/lib/drive.ts` gana un `export` (`driveErrorMessage`) reutilizado por
    `drive-structure.ts`; su guardián `no files.` sigue verde (los `files.*` viven
    en `drive-structure.ts`).

### ADR-009: Lectura de banco desde Drive (`drive-read`) — endpoints HTTP de ingesta, proceso archivo-a-archivo con volcado local gitignoreado

> **Revisado el 2026-10-02 por la feature 52 `remove-var`:** se quitan `POST /api/ingestion/process` y la copia en disco que
> escribía (el «volcado local gitignoreado» del título). De este ADR queda
> `GET /api/ingestion/pending`, con su descubrimiento dinámico de bancos y años. Lo que
> aquí se dice del proceso archivo a archivo, del volcado y de su idempotencia queda
> como historia. Ver ADR-032.

- **Fecha:** 2026-08-03
- **Estado:** aceptada (implementada en la feature #5), **retocada por ADR-015**
  (F12, 2026-08-12) en dos puntos: el módulo y sus rutas se llaman ahora
  `ingestion` / `/api/ingestion/*` (las españolas responden 404) y
  `POST /api/ingestion/process` **ya no mueve** el fichero a `procesados/` —mover
  es consecuencia de guardar, y guardar es del importador—. Todo lo demás de este
  ADR sigue vigente: descubrimiento dinámico, proceso archivo a archivo,
  aislamiento del fallo, volcado local gitignoreado e idempotencia.
- **Contexto:** la feature #5 hace la **primera lectura real** de archivos de banco
  desde Drive antes de escribir cualquier parser (feature 6): detectar pendientes,
  descargar el contenido **tal cual** (p. ej. el `.xlsx` de Bankinter), copiarlo a
  una carpeta local para inspeccionarlo, y marcar el original como procesado
  moviéndolo. Sin parsear y **sin base de datos**. El `intent` delegó: la forma de
  los endpoints, dónde se guardan las copias, si el proceso trata todos los
  archivos de una vez o uno a uno, y cómo listar/descargar reutilizando la
  feature 4 (`src/lib/drive-structure.ts`).
- **Decisión:**
  1. **Operaciones Drive nuevas en `lib/drive-structure.ts`** (contraparte
     `files.*`, ADR-008), todas read-only salvo la descarga: `listBankFolders`
     (registro dinámico de bancos = subcarpetas de la raíz), `listYearFolders`
     (solo carpetas con forma `^\d{4}$`), `listPendingFiles` (hijos no-carpeta del
     año, excluye `procesados/`) y `downloadFileContent` (`files.get` con
     `alt: 'media'` + `responseType: 'arraybuffer'` → `Buffer`, envuelto en
     `DriveConnectionError` sanitizado). El mover reutiliza `moveFileToProcessed`
     de la f4; el `procesados/` se resuelve con `ensureFolder` de la f4.
  2. **Se expone como endpoints HTTP** en `modules/ingesta/`:
     `GET /api/ingesta/pending` (detección) y `POST /api/ingesta/process`
     (proceso). **Sin auth nueva** (coherente con el contrato). A diferencia de la
     f4 (servicio interno, ADR-008 decisión 2), aquí sí hay superficie HTTP porque
     el `intent` pide explícitamente que el backend "me diga" los pendientes y que
     el proceso se dispare "cuando lo pida", y porque el frontend consumirá esta
     API en otra sesión.
  3. **Proceso archivo-a-archivo con aislamiento del fallo:** cada pendiente se
     descarga, se copia y **solo si la copia se escribió con éxito** se mueve a
     `procesados/`. Un fallo (lectura o copia) de un archivo se captura, se reporta
     en `failed[]` (su original **no** se mueve) y no detiene al resto; la
     respuesta sigue siendo 200. Solo un fallo de Drive de nivel superior (ni
     listar los bancos) sube como 503 `DRIVE_CONNECTION_ERROR`. Idempotencia
     observable: sin pendientes no hace nada ni duplica copias (el estado
     pendiente/procesado lo lleva Drive moviendo el archivo).
  4. **Volcado local gitignoreado:** las copias van a
     `var/drive-read/<banco>/<año>/<archivo>` (base **inyectable** para testear
     contra un tempdir; por defecto `process.cwd()/var/drive-read`). La carpeta
     está en `.gitignore` (privacidad crítica: datos bancarios reales **nunca** se
     versionan ni se suben). Un guardián en `architecture.test.ts` lo verifica.
  5. **Errores:** se **reutiliza** `DriveConnectionError` (503, ahora **sí**
     devuelto en el cuerpo por estos endpoints; ver `api-contract.md`). El
     mensaje sale sanitizado (los fallos de Drive pasan por `callDrive`; los de
     escritura local son rutas, no secretos). `UNKNOWN_BANK` **no** se emite: la
     ingesta descubre los bancos por carpeta, no los resuelve por nombre.
- **Alternativas consideradas:**
  - **Servicio interno sin endpoints (como la f4):** descartada — el `intent`
    pide una API que el backend expone y que el frontend consumirá; no había
    consumidor en la f4, sí lo hay aquí.
  - **Procesar todo el lote de forma atómica (todo-o-nada):** descartada — un
    archivo corrupto o un fallo de red puntual abortaría el lote entero y
    escondería los que sí se pudieron leer; el aislamiento por archivo entrega el
    máximo y reporta lo que falló, y converge en el siguiente disparo.
  - **Guardar las copias en BD o fuera del repo:** descartada — el objetivo es
    **ver** el formato crudo delante para diseñar el parser (f6); una carpeta del
    repo gitignoreada es lo más directo y no toca BD (fuera de scope).
  - **Prefijar el nombre local con el `fileId` para evitar colisiones:**
    descartada por ahora — perjudica la legibilidad que el humano quiere ("ver con
    qué formato llega cada banco") y las colisiones de nombre dentro de un mismo
    banco/año son improbables; anotado como límite conocido.
- **Consecuencias:**
  - **Sin variables de entorno ni dependencias nuevas.** El único parámetro nuevo
    (carpeta de volcado) es una ruta fija del repo, inyectable, no configurable por
    entorno; no cruza el umbral de ADR-006.
  - `DRIVE_CONNECTION_ERROR` deja de estar solo "reservado": es el primer código de
    Drive que un endpoint de dominio devuelve en el cuerpo.
  - **Límite conocido (paginación):** las listas usan `pageSize: 1000` sin seguir
    `nextPageToken` (igual que `listBankNames` de la f4). Suficiente para el uso
    previsto; revisitar si un año acumula >1000 pendientes.
  - **Límite conocido (colisión de nombre):** dos pendientes con el mismo nombre en
    el mismo `<banco>/<año>/` sobrescribirían la copia local; cada uno es un fichero
    distinto en Drive y se mueve igual, así que no se pierde el original.

### ADR-010: Parser de Bankinter — `exceljs` para leer `.xlsx`, parser puro en `modules/bankinter/`, volcado JSON local gitignoreado

> **Revisado el 2026-10-02 por la feature 52 `remove-var`:** se quitan la ruta `POST /api/parser/bankinter`, el servicio
> que recorría las copias en disco y el volcado JSON (el final del título). El parser
> puro de `modules/bankinter/` y la elección de `exceljs` siguen igual, sin cambiar una
> línea: lo llama el importador de `POST /api/import`. Ver ADR-032.

- **Fecha:** 2026-08-04
- **Estado:** aceptada (implementada en la feature #6)
- **Contexto:** la feature #6 convierte el `.xlsx` de Bankinter (ya descargable en
  local por la f5) en movimientos estructurados + el IBAN de la cuenta, **sin
  base de datos, sin persistir, sin deduplicar y sin mover archivos**. El `intent`
  delegó: qué librería `.xlsx` usar, la forma final del modelo, cómo se dispara y
  dónde se vuelca el JSON, y cómo localizar la cabecera e interpretar fechas
  (dd/mm/yyyy) e importes (formato español).
- **Decisión:**
  1. **Librería `.xlsx`: `exceljs@^4.4.0`** (MIT, en npm). Lee desde `Buffer` y
     **escribe** libros en memoria, así los fixtures sintéticos de test se generan
     en código, sin datos reales ni red. Descartado SheetJS `xlsx`: su versión en
     npm está **congelada en 0.18.5** con CVEs sin parchear (prototype pollution,
     ReDoS); las corregidas solo están en su CDN, lo que rompería el flujo
     pnpm/lockfile. Coste asumido: árbol de deps más pesado (documentado en
     `docs/stack.md`).
  2. **Parser puro en `src/modules/bankinter/bankinter.parser.ts`**
     (`parseBankinterXlsx(buffer) → BankinterParseResult`): sin I/O, sin Drive, sin
     Prisma. Localiza la cabecera **por nombre de columna** (robusto al preámbulo),
     extrae el IBAN de la línea `MOVIMIENTOS DE LA CUENTA <IBAN>`, y mapea cada
     fila. `tipo` deriva del signo del importe. **No deduplica.** Las filas no
     interpretables van a `noReconocidas` (nº de fila + motivo) sin perderse; el
     resto se parsea igual. Lanza `ValidationError` solo ante fallo estructural (no
     hay cabecera reconocible).
  3. **Interpretación española:** fechas `dd/mm/yyyy` → ISO `YYYY-MM-DD`
     (validando fecha real); importes → number con signo. El importe se acepta
     tanto como **número nativo** (el export real lo guarda así) como **texto
     español** (`1.234,56` → `1234.56`), cubriendo ambas variantes.
  4. **Modelo (`bankinter.types.ts`), ajustado a las columnas REALES de Bankinter
     (confirmado por el humano el 2026-08-04):** `BankinterParseResult { banco,
     cuentaIban, movimientos[], noReconocidas[] }`, `MovimientoParseado {
     fechaContable, fechaValor (ISO), descripcion, importe (number con signo),
     saldo (number), divisa, tipo 'ingreso'|'gasto' }`, `FilaNoReconocida { fila,
     motivo }`. El extracto real trae `Fecha contable | Fecha valor | Descripción |
     Importe | Saldo | Divisa`; no existen columnas `Concepto` ni `Tipo de
     movimiento` (esos textos solo aparecen en el preámbulo como etiquetas de
     filtro). `importe` y `saldo` se aceptan como número nativo o texto español.
     Una fila con fecha, importe o saldo ilegible va a `noReconocidas`.
  5. **Exposición: endpoint read-only `POST /api/parser/bankinter`**
     (`modules/bankinter/bankinter.routes.ts`), coherente con la f5 y consumible
     por el frontend. Lee las **copias locales de la f5**
     (`var/drive-read/bankinter/<año>/*.xlsx`), parsea archivo a archivo (fallo
     aislado en `failed[]`) y **vuelca** cada resultado a
     `var/parsed/bankinter/<año>/<archivo>.json`. **No toca Drive, no persiste en
     BD, no mueve nada.** Contrato actualizado en `docs/api-contract.md`.
  6. **Privacidad:** `var/parsed/` está en `.gitignore` (misma política que la f5);
     ningún dato bancario real se versiona. Guardián en `architecture.test.ts`.
- **Alternativas consideradas:**
  - **SheetJS `xlsx`:** cero dependencias pero versión npm vulnerable y congelada;
    instalar desde el CDN rompe el lockfile versionado. Descartada por seguridad.
  - **`read-excel-file` (solo lectura, ligera):** no escribe `.xlsx`, así que
    habría que generar los fixtures por otra vía (OOXML a mano o binario
    versionado); exceljs mantiene todo en un solo paquete y en código.
  - **Servicio interno sin endpoint (como la f4):** descartada — el `intent` pide
    "ver el resultado" y el frontend lo consumirá; un endpoint encaja con la f5.
  - **Inventar columnas `Concepto`/`Tipo de movimiento` que el extracto no trae
    (o dividir `descripcion` heurísticamente):** descartada — inventaría datos. El
    modelo se ciñe a las columnas reales; el mapeo es **por nombre de cabecera**,
    robusto a la posición.
- **Consecuencias:**
  - **Una dependencia nueva** (`exceljs`), la primera con árbol transitivo grande;
    anotada en `docs/stack.md`. **Sin variables de entorno nuevas.**
  - **Modelo alineado con el formato real:** durante la implementación se verificó
    sobre el `.xlsx` real (OOXML) que la tabla es `Fecha contable | Fecha valor |
    Descripción | Importe | Saldo | Divisa` y que el importe llega como número
    nativo. El humano confirmó (2026-08-04) el modelo a esas columnas: se
    descartaron `concepto`/`tipoMovimiento` y se añadieron `saldo` y `divisa`.
  - `var/parsed/` es el segundo directorio gitignoreado de datos bancarios (tras
    `var/drive-read/` de la f5). La persistencia en BD y la deduplicación quedan
    explícitamente **fuera** de esta feature (features futuras).

### ADR-011: Modelo de datos del flujo — `Account`/`Category`/`Movement`, saldo leído del extracto, importe 0 = `neutral`, índices personalizados por SQL crudo, reemplazo del `Expense`

> **Revisado el 2026-10-16 por la feature 57 `deposit-totals-interest-only`:** la
> regla de agregación de la decisión 2 (los totales excluyen `transferId != null`)
> ya no se aplica a un movimiento de depósito: lo que suma lo calcula su propia regla,
> sin mirar `transferId`. Por qué: una apertura, una cancelación y un vencimiento de
> depósito tienen que sumar 0, 0 y su interés pase lo que pase con sus otras columnas
> (ADR-035).

- **Fecha:** 2026-08-06
- **Estado:** aceptada (implementada en la feature #8; el spec pasó por cuatro
  correcciones humanas en la puerta de aprobación)
- **Contexto:** la feature #8 fija la **base de datos real del flujo** según
  `docs/data-model.md` + el `intent`: cuentas bancarias (sin efectivo),
  movimientos alineados con el parser (features 6/7) y categorías jerárquicas.
  Hasta ahora solo existía el `Expense` + `Category` placeholder del bootstrap.
  El `intent` delegó cinco decisiones: materialización en Prisma/Postgres
  (tipos, enums, **índices**), ubicación y límite del servicio de auto-alta de
  cuenta, tratamiento del **importe 0**, cómo reemplazar el `Expense`, y qué
  **endpoints mínimos** expone la feature.
- **Decisión:**
  1. **Esquema** `Account` / `Category` / `Movement` + 6 enums, todo en inglés y
     alineado con el parser (`bookingDate`, `valueDate`, `description`, `amount`,
     `balanceAfter`, `currency`, `iban`). `AccountType` **sin `cash`** (no hay
     cuenta de efectivo: el efectivo se ve en la retirada de cajero, que ya es una
     línea del extracto). `Account.iban` **obligatorio y único**: es la clave
     natural del find-or-create.
  2. **`amount` siempre positivo; el signo lo da `type`, y `type` es inmutable**
     (es lo que reportó el banco). Un **traspaso no se crea**: son **dos
     movimientos ordinarios** que ya llegan de los extractos (un `expense` en
     origen y un `income` en destino) enlazados por un `transferId` compartido.
     **No hay endpoint de traspasos**, ni valor `MovementType.transfer`, ni enum
     `MovementDirection`. La única regla propia es de agregación: los totales
     globales excluyen `transferId != null` (y los `neutral`).
  3. **El saldo de la cuenta se LEE del extracto**, no se recalcula: es el
     `balanceAfter` del movimiento más reciente (`bookingDate DESC, daySequence
     DESC`). La suma desde `initialBalance` queda como **caso excepcional** (un
     banco sin saldo corrido, o una cuenta sin nada importado).
     ⛔ **Revisada por el ADR-028** (2026-08-25, F31): la precedencia del archivo
     **no cambia** —donde el banco da saldo, ese número sigue mandando—, pero la
     fórmula ya no tiene dos ramas: es el importe del **punto de anclaje efectivo**
     más el neto de lo **estrictamente posterior**, así que un movimiento posterior
     al extracto sí mueve el saldo. La suma desde `initialBalance` deja de ser un
     *fallback* y queda solo para la cuenta **sin ancla y sin un solo
     `balanceAfter`**.
  4. **Columna `daySequence`** (posición dentro del `bookingDate`, `1` = el
     primero del día): fija el orden intradía y **entra en la clave del índice de
     dedup**. Se guarda la posición del día, no el número de línea del fichero,
     porque ese número no es estable entre descargas.
  5. **Los movimientos solo entran por importación:** `/api/movements` es de
     **solo lectura** (`GET /`), sin alta ni borrado manual, y `Movement` nace
     `origin=imported` / `status=pending_review`. Las **categorías** sí se dan de
     alta a mano (`POST /api/categories`): el banco no manda categorías, el
     catálogo solo puede definirlo el usuario; lo automático será **asignarlas**.
  6. **Importe 0 → tipo `neutral`** (ni ingreso ni gasto), con el helper de
     dominio `deriveMovementTypeFromAmount` (`<0 expense`, `>0 income`,
     `=0 neutral`).
  7. **Dedup de importados = índice ÚNICO PARCIAL** `(accountId, bookingDate,
     type, amount, description, daySequence) WHERE origin='imported'`, creado con
     **SQL crudo** en la migración (Prisma 7 no lo declara; Prisma 8 sí con
     `@@index(where:, unique:)`), **sin** columna `importHash`.
  8. **Unicidad de categoría raíz con `NULLS NOT DISTINCT`** (Postgres 17),
     también por SQL crudo, re-creando el índice de Prisma con el mismo nombre y
     las mismas columnas.
  9. **Servicio reutilizable `findOrCreateAccountFromMetadata`** (find-or-create
     por IBAN; datos suficientes = **IBAN + banco**; defaults `alias` derivado /
     `type checking` / `initialBalance 0`; devuelve `{account, created,
     appliedDefaults}`) con el error **`MissingAccountDataError`** (422). **Sin
     endpoint ni disparo desde Drive**: eso es la feature de importación.
  10. **Reemplazo del `Expense`:** se borra el módulo `modules/expenses/`, su
      registro en `app.ts` y las tablas viejas en la migración (**DROP + CREATE**,
      no `ALTER`). `/api/expenses*` responde 404. **Breaking change** anotado en
      `docs/api-contract.md`.
- **Alternativas consideradas:**
  - **Recalcular el saldo sumando movimientos** teniendo el `balanceAfter` del
    banco: descartada por el humano — es recalcular algo que ya nos dan y
    arriesgarse a divergir de ello.
  - **Fiar el orden intradía al `id` autoincremental:** descartada — obligaría al
    importer a insertar invirtiendo el array y se rompe al importar un extracto
    antiguo después de uno reciente.
  - **Guardar el número de línea del fichero** en vez de la posición dentro del
    día: descartada — no es estable entre descargas.
  - **Clave de dedup sin `daySequence`:** descartada — un extracto real trae
    líneas idénticas legítimas (tres `TRANS INM/ OTRO BANCO −850,00` el mismo día
    en la muestra), y se habrían perdido dos en silencio (−2.000 €).
  - **Columna `importHash`** (la del borrador de `data-model.md`): descartada —
    abre la sub-decisión de la receta del hash y la normalización del concepto; el
    índice compuesto da la misma garantía con la clave visible y auditable.
  - **Crear los traspasos por API** (`POST /transfer` con dos piernas nuevas):
    descartada por el humano — duplicaría lo que ya llega del banco (4 filas por
    traspaso). Y **marcarlos mutando el `type` a `transfer`**: rompería la clave
    del índice de dedup y con ella la protección contra reimportaciones.
  - **Mantener el alta y el borrado manual de movimientos:** descartada por el
    humano — obligaría a cuadrar el saldo a mano contra el banco.
  - **Dos índices parciales / un centinela `parentId = 0`** para la unicidad de
    raíz: descartadas (dos objetos donde basta uno; valor mágico en el modelo).
  - **Dejar el importe 0 como `income`:** descartada — arrastra un dato incorrecto
    que el `intent` quiere corregir.
  - **Disparar el auto-alta de cuenta con un endpoint en esta feature:**
    descartada — el consumidor real es la importación (feature siguiente).
  - **`ALTER` de `Category` en vez de DROP+CREATE:** descartada — la vieja y la
    nueva tienen forma incompatible y ambas tablas eran placeholder sin datos.
- **Consecuencias:**
  - **Breaking change** en `/api/expenses` (404) y en el modelo `Category`; aún no
    consumido por el frontend.
  - **Dos errores de dominio nuevos** (`ConflictError` 409,
    `MissingAccountDataError` 422, ver ADR-005); `MISSING_ACCOUNT_DATA` queda
    **reservado** en el contrato, mismo patrón que `UNKNOWN_BANK` en la feature 4.
  - **Dos índices fuera del schema** (dedup parcial y `NULLS NOT DISTINCT`), solo
    en el archivo de migración. `prisma migrate dev` no reporta drift (el shadow DB
    replica la migración), pero **no** deben declararse en el schema.
  - **Límite conocido:** un día del extracto **partido** entre dos descargas
    reempieza en `daySequence = 1` y produciría un duplicado. Se evita descargando
    por días completos; es un duplicado **visible**, no una pérdida silenciosa.
  - **Columnas reservadas sin escritor** (`transferId`, `categoryId`,
    `paymentMethod`, `note`): son el cimiento de las features siguientes
    (importación, categorización por reglas, detección de traspasos). Mientras
    tanto, un traspaso interno **cuenta** en los totales globales: asumido, porque
    todavía no hay dashboards que los consuman.
  - **Sin dependencias nuevas y sin variables de entorno nuevas** (todo con
    Prisma/Postgres ya presentes): `docs/stack.md` no cambia.

### ADR-012: Modelo de datos de inversiones — un `InvestmentProduct` único con la parte del depósito en columnas nullable, `Valuation` como serie, `invested` en la foto, clave natural `(bank, name)`, recarga por UPSERT y cero SQL crudo

> **Revisado el 2026-11-09 por la feature 70 `product-file-same-opening`:** el
> «Límite conocido» de que renombrar un producto en el fichero crea uno nuevo ya no
> vale siempre: si el `name` nuevo mantiene el banco, el `type` y la `openedAt` de un
> producto guardado, el archivo se rechaza con `SAME_OPENING_PRODUCT` sin guardar
> nada. Por qué: un archivo llegó con el nombre viejo y duplicó un producto
> (ADR-045).

> **Revisado el 2026-10-16 por la feature 57 `deposit-totals-interest-only`:** la
> regla 5 (un movimiento con `productId != null` no cuenta en los totales) ya no se
> aplica a un movimiento de depósito: lo que suma lo calcula su propia regla, sin
> mirar `productId`. Por qué: el mismo que en el ADR-011 (ADR-035).

- **Fecha:** 2026-08-11
- **Estado:** aceptada (implementada en la feature #9; las dos decisiones marcadas
  en rojo se confirmaron **tal cual** en la puerta de aprobación humana)
- **Contexto:** la feature #9 llena el hueco que la feature 8 dejó reservado a
  propósito en `docs/data-model.md` ("idea #3, patrimonio e inversiones, se añade
  encima sin tocar lo anterior"). Hay **un** banco de inversión con varios fondos,
  un ETF, varios depósitos y una cartera automatizada, más una cuenta corriente
  que ya encaja tal cual en el modelo del flujo. Lo que se quiere saber es
  deliberadamente simple: cuánto he metido, cuánto vale hoy y cuánto gano o
  pierdo. **Alcance: solo esquema + migración**, igual que la feature 8. **Premisa
  clave:** los productos no vendrán de un export del banco sino de un **fichero de
  texto escrito a mano** por el humano → **el fichero se hace a medida del modelo,
  no al revés**. El `intent` delegó cinco decisiones: materialización en Prisma
  (tipos, enum, precisión decimal, índices), las claves naturales y la resolución
  del recargado, cómo se vigila que un depósito no tenga valoraciones, si
  `marketValue` incluye el efectivo sin invertir, y dónde se documenta todo.
- **Decisión:**
  1. **Un solo modelo `InvestmentProduct`** con lo común (`bank`, `name`, `type`,
     `currency`, `openedAt`, `closedAt`) y la parte específica del depósito
     (`principal`, `interestRate`, `expectedGain`, `maturityDate`) como **columnas
     nullable de la misma tabla**. **Sin tabla por tipo.** `fund`, `etf` y
     `managed_portfolio` son tres valores del enum con **campos idénticos**; la
     cartera automatizada es **un** producto con su valor total, **sin desglose**.
     `bank` es un `String` con el slug de la carpeta de Drive, mismo criterio que
     `Account.bank` (sin FK ni tabla de bancos: el registro de bancos vive en
     Drive, ADR-008, y duplicarlo en BD sería una segunda fuente de verdad).
  2. **`Valuation` es la foto periódica** de un producto que fluctúa, con
     `invested`, `marketValue`, `gain`, `gainPercent` y `uninvestedCash`.
     **`invested` vive en la foto, no en el producto**, porque crece con las
     aportaciones mensuales: ponerlo en el producto obligaría a pisarlo cada mes y
     perdería la serie. **`principal` sí va en el producto**: se contrata una vez y
     no fluctúa; por eso un depósito **no** tiene valoraciones.
  3. **Regla 4 — la valoración se lee, no se calcula.** Los cinco números se
     guardan tal como vienen; **nunca** se persiste `gain = marketValue −
     invested`; campo ausente → `NULL`, jamás un valor calculado.
  4. **Regla 5 — una aportación no se crea, se marca.** La aportación ya es un
     `Movement` del extracto; lo único propio es `Movement.productId` (nullable,
     indexado, **reservado sin escritor**). Regla de agregación gemela a la del
     traspaso: **un movimiento con `productId != null` no cuenta como gasto ni como
     ingreso** en los totales globales. Un reembolso es `income` + `productId`, sin
     columna nueva. En esta feature la regla se **documenta**; su implementación en
     `computeTotals` llega con el escritor de la columna.
  5. **Claves naturales:** `@@unique([bank, name])` para el producto (basta porque
     el nombre lo escribe el humano, luego es estable → caen `isin` y la segunda
     clave compuesta) y `@@unique([productId, date])` para la foto.
  6. **Recargar el mismo fichero es un UPSERT** sobre `(productId, date)`: gana el
     último, `updatedAt` avanza. Es una resolución de conflicto **distinta** a la
     del flujo, donde un duplicado importado se **descarta**. 📌 Como cada fichero
     mensual **re-afirma** las condiciones de todos los productos, el futuro
     importador tendrá que hacer **UPSERT también del producto** sobre
     `@@unique([bank, name])`, no un `create`: **dos upserts, no uno**.
     ✅ **Ese contrato ya tiene ejecutor desde la feature 26** (ADR-026):
     `persistSavingsSnapshot` en `modules/investments/investments.service.ts` hace
     exactamente esos dos upserts, dentro de **una** transacción, y es el único
     escritor de la capa (guardián en `src/architecture.test.ts`). Lo hace hoy para
     la cuenta remunerada de Trade Republic; el día que entren los productos de
     MyInvestor reutilizan la misma vía con `Valuation` en lugar de
     `SavingsSnapshot`.
  7. **Cero SQL crudo:** los tres índices son declarativos, así que Prisma los
     conoce y **no puede haber drift** — a diferencia de la feature 8, que arrastra
     ese riesgo con sus dos índices escritos a mano (parcial y `NULLS NOT
     DISTINCT`, que Prisma 7 no expresa).
  8. **Sin `origin` ni `status` en `Valuation`** (sus dos razones de ser en
     `Movement` —mantener PARCIAL el índice de dedup y alimentar la pantalla de
     revisión— no existen aquí) y **solo `closedAt` en el producto**, sin enum
     `status` (un booleano derivable duplicado acaba desincronizado y además
     perdería **cuándo** se cerró). Su escritor lo aporta el importador del
     fichero: el humano escribe `closedAt` **una sola vez**, en la última aparición
     del producto, y **dejar de escribir un producto NO lo cierra** — un olvido es
     indistinguible de un cierre, y convertir una ausencia en un hecho es la
     inferencia que no debe hacer un sistema con dinero dentro. `openedAt`, en
     cambio, **se queda `NULL`**: el formato del fichero no lo lleva.
  9. 🔴 **Un depósito no tiene valoraciones = regla del SERVICIO**, no restricción
     de BD (**confirmado por el humano en la puerta, 2026-08-11**): coherente con
     las demás reglas de negocio del proyecto, mantiene el cero SQL crudo, y un
     `CHECK` **no puede consultar otra tabla** (haría falta un trigger o
     desnormalizar el `type` en `Valuation`). Coste asumido y explícito: hoy nada
     impide insertar una `Valuation` sobre un `deposit`; el test lo deja escrito
     como **límite conocido** y se pondría rojo si alguien añadiera un `CHECK` en
     silencio.
  10. 🔴 **Precisión** (**confirmada por el humano en la puerta, 2026-08-11**):
      `Decimal(10,2)` para todos los importes (**heredado del flujo**; si se sube
      el techo, se sube en las dos capas a la vez), `Decimal(6,4)` para
      `interestRate` (**TAE EN PORCENTAJE**: `2.7500` = 2,75 %) y `Decimal(7,4)`
      para `gainPercent` (con signo, hasta ±999,9999 %). Un depósito guarda **una
      sola** TAE y **un solo** `expectedGain`: los **aplicados**; si el banco
      publica una segunda TAE hipotética (p. ej. "sin Premium"), **no se guarda** —
      es información comercial, no una condición del producto contratado.
      **`gain` y `gainPercent` se quedan `NULL`-ables en la BD** aunque el fichero
      los exija: la restricción vive donde puede dar un mensaje útil (el parser
      dice qué producto y qué campo falta; una columna `NOT NULL` solo daría un
      `P2011`), y es un seguro sin coste ante un cambio futuro del formato.
  11. ✅ **`marketValue` NO incluye `uninvestedCash`** (la suposición que el
      `intent` pidió dejar visible; confirmada por el humano y por la aritmética de
      las muestras reales: en la cartera, `8.250,45 + 1.250,15 = 9.500,60`,
      exactamente el valor de mercado, con los `75,25 €` de efectivo fuera —
      **cifras inventadas** desde la F14, la relación es la observada). El
      patrimonio de un producto es **`marketValue + uninvestedCash`**, sin doble
      conteo. Era el único punto capaz de dar un patrimonio equivocado.
  12. **Sin endpoints, sin parser, sin importador y sin servicio:** el módulo
      `src/modules/investments/` recibe de esta feature **únicamente** su test
      (`investments.model.test.ts`), verificado sobre el diff y **no** por un
      guardián de árbol: el módulo está **diseñado para crecer** (el servicio del
      importador y, después, las rutas de patrimonio), así que congelar su
      contenido sería incorrecto por construcción. `docs/api-contract.md` anota que
      la capa de inversiones todavía no expone superficie HTTP.
  13. 📌 **Dos hechos del extracto del banco de inversión que afectan al saldo del
      flujo** (sin cambio de esquema): (a) ese banco **no da saldo por
      movimiento**, así que `Movement.balanceAfter` será siempre `NULL` para esa
      cuenta y la rama "sumar desde `initialBalance`" que ADR-011 decisión 3
      describió como **caso excepcional** pasa a ser el **camino normal** —
      `computeAccountBalance` ya lo soporta sin tocar código, pero
      ~~**`Account.initialBalance` deja de ser decorativo: es el único ancla del
      saldo de esa cuenta**~~ ⛔ **corregido por el ADR-028** (2026-08-25, F31): el
      ancla de esa cuenta sale del `accountBalance` del preámbulo —la línea
      `saldo;<importe>` que escribe el humano desde la F16— y se guarda en
      `Account.balanceAnchor` con su fecha; `initialBalance` solo actúa si esa línea
      no se escribió nunca; y (b) tampoco trae **IBAN**, así que
      `findOrCreateAccountFromMetadata` devolverá `MISSING_ACCOUNT_DATA` (422) y
      esa cuenta habrá que darla de alta **a mano** — que es exactamente el camino
      previsto por ADR-011 decisión 9 y ADR-005 para este caso.
- **Alternativas consideradas:**
  - **Modelar los productos como `Account` y las valoraciones como `Movement`:**
    descartada — es la más tentadora y la peor. **Contaminaría el flujo en vez de
    construir encima**: un producto no tiene IBAN (clave natural obligatoria y
    única de `Account`), una valoración no tiene fecha valor ni descripción ni
    saldo corrido, y meterlas en `Movement` las arrastraría al índice de dedup, a
    los totales globales y al cálculo del saldo.
  - **Una tabla por tipo de producto** (`Fund`, `Etf`, `Deposit`, …): descartada
    por el humano en el `que_no_quiero`. Multiplicaría por cuatro las consultas de
    patrimonio para tres tipos con **campos idénticos**, y obligaría a un `UNION` o
    a herencia simulada.
  - **Autorreferencia `parentId` para desglosar la cartera automatizada:**
    descartada por el humano ("la quiero como un producto con su valor total").
    Añadiría un nivel de agregación que nadie va a consultar y obligaría a decidir
    si el padre suma o duplica a los hijos.
  - **Guardar la última valoración como columnas del producto** (`lastValue`,
    `lastGain`…): descartada — **perdería la serie**, que es justo lo que el humano
    pide conservar, y haría imposible distinguir "subió porque metí dinero" de
    "subió porque el mercado subió".
  - **Derivar `gain`** (restando `marketValue − invested` o sumando los `Movement`
    enlazados por `productId`): descartada — el `que_no_quiero` lo prohíbe y la
    suma de movimientos **no es** el capital invertido (le faltan aportaciones
    anteriores a la primera importación, movimientos internos del banco de
    inversión y comisiones).
  - **`isin` y segunda clave `(bank, name, maturityDate)`:** descartadas —
    resuelven la amenaza de que un **banco** renombre un producto, y aquí el nombre
    lo escribe el humano en su propio fichero.
  - **`CHECK` (o trigger) para impedir valoraciones de un depósito:** descartada —
    rompería el cero SQL crudo y un `CHECK` no puede consultar otra tabla.
  - **`units` / `unitPrice` (participaciones y valor liquidativo) y `alias`:**
    descartadas por el humano — nivel de detalle que no quiere y que complicaría el
    fichero manual.
  - **Versionar las fotos de la misma fecha** en vez de sobrescribir: descartada —
    el humano pidió "que gane el último"; multiplicaría filas y obligaría a filtrar
    "la última" en cada consulta.
  - **Guardar las dos TAE del depósito** (la aplicada y la hipotética): descartada
    — duplicaría el ancho del depósito para responder una pregunta que nadie hace y
    ataría el modelo a la mecánica comercial de **un** banco concreto.
- **Consecuencias:**
  - **Todo aditivo:** ninguna columna, índice o enum del flujo se modifica; la
    única línea que lo toca es `Movement.productId`. La suite del flujo
    (`accounts`, `categories`, `movements`) pasa **sin cambios en sus archivos**.
  - **Cero SQL crudo y cero riesgo de drift** en esta capa (contraste explícito con
    ADR-011).
  - **Sin dependencias ni variables de entorno nuevas** → `docs/stack.md` no
    cambia. **Sin endpoints** → `docs/api-contract.md` solo gana una nota.
  - **Columnas reservadas sin escritor:** `Movement.productId` (lo escribirá el
    enlace de aportaciones), `InvestmentProduct.closedAt` (lo escribirá el
    importador del fichero) y `openedAt` (sin escritor previsto: se queda `NULL`).
    Hasta que `productId` se rellene, una aportación a un fondo **cuenta como
    gasto** en los totales globales (asumido: no hay dashboards todavía, mismo
    trade-off que `transferId` en ADR-011).
  - **Divergencia consciente con ADR-011:** allí `transferId` nació sin escritor
    **pero** `computeTotals` ya lo excluía. Aquí el alcance congela los servicios
    del flujo, así que la exclusión de `productId` se implementará **con** su
    escritor. Efecto práctico hoy: **cero**, porque `productId` es siempre `null`.
  - **Contrato con el futuro importador:** **dos upserts**, el del producto sobre
    `(bank, name)` y el de la foto sobre `(productId, date)`.
  - **Límite conocido:** la BD **no** impide una valoración sobre un depósito
    (regla de servicio, sin servicio todavía).
  - **Límite conocido:** renombrar un producto en el fichero crea un producto nuevo
    y deja la serie anterior colgando del nombre viejo (precio de la clave
    natural).
  - **Si algún día se quiere el detalle** (participaciones, valor liquidativo,
    ISIN, desglose de la cartera), todo son **columnas nullable añadidas después**:
    un `ADD COLUMN` barato, sin migrar datos.

### ADR-013: Contrato común de movimiento parseado — un módulo compartido en `lib/parsed-statement.ts`, el dato ausente es `null`, `daySequence` lo emite cada parser y el importe 0 pasa a `neutral`

- **Fecha:** 2026-08-11
- **Estado:** aceptada (implementada en la feature #11, sin SDD)
- **Contexto:** con dos bancos ya había **tres** copias del mismo tipo y una
  divergencia silenciosa: `ParsedMovement` vivía **dentro** de
  [`src/modules/bankinter/`](../src/modules/bankinter/bankinter.types.ts) con
  `type: 'income'|'expense'`, la spec de la F10 lo re-declaraba con `neutral`, y la
  versión correcta de 3 vías existía desde la F8 en
  [`movements.service.ts:33`](../src/modules/movements/movements.service.ts#L33).
  El `intent` (cerrado por el humano el 2026-08-11) confirmó dos puntos con
  consecuencia —**el importe 0 pasa a `neutral` en esta feature** y **`daySequence`
  lo emite cada parser**— y delegó cuatro decisiones: dónde vive el módulo
  compartido y cómo se llama, cómo se representa un dato que **no viene** en el
  fichero, cómo se propaga el cambio sin tocar más comportamiento, y si el contrato
  debe incluir ya algo más que necesite el importador.
- **Decisión:**
  1. **Ubicación y nombre: [`src/lib/parsed-statement.ts`](../src/lib/parsed-statement.ts).**
     Es la carpeta transversal que la regla de este documento reserva a lo que
     "lo usan todos y no es de nadie"; `modules/` está reservado a **recursos**, y
     el contrato no es un recurso ni tiene rutas. Declara `ParsedMovementType`,
     `ParsedMovement`, `UnparsedRow`, `ParsedStatement<Bank>`, `ParsedMovementDraft`,
     `StatementOrder` y el helper `assignDaySequence`. **No importa nada**
     (guardián en `architecture.test.ts`): sin Prisma, sin `exceljs`, sin módulo de
     banco.
  2. **El dato ausente es `null`, nunca `0` ni `''`:** `balance: number | null` y
     `accountIban: string | null`. Es la representación que ya usa la BD
     (`Movement.balanceAfter` nullable) y la que la F10 propone para MyInvestor, que
     **no trae ninguno de los dos**. Consecuencia inmediata: Bankinter deja de
     devolver `accountIban: ''` cuando el preámbulo no trae IBAN y devuelve `null`;
     en el JSON volcado la clave sigue presente, así que "no viene en el fichero" es
     **visible** para quien lo lea.
  3. **`daySequence` en el contrato, calculado por el helper compartido
     `assignDaySequence(drafts, fileOrder)`.** `1` es **el movimiento más antiguo
     de ese `bookingDate`** y el número crece hacia el más reciente del mismo día
     (no es el orden de aparición en el fichero). Lo único que aporta el banco es
     el argumento que dice cómo exporta (`'newest-first'` para Bankinter,
     verificado con los saldos de la muestra real). Numerar **no es leer el
     formato**, así que compartirlo no rompe la norma «un parser por banco»; lo
     que sí la rompería es que el importador lo calculara, porque el importador
     sería bank-specific.
  4. **La regla del signo se importa, no se copia:** el parser llama a
     [`deriveMovementTypeFromAmount`](../src/modules/movements/movements.service.ts#L33)
     de la F8. Con ello el **importe 0 pasa de `income` a `neutral`** — el **único**
     cambio de comportamiento de la feature, y el cabo suelto #2 del roadmap.
  5. **El contrato NO gana nada más para el importador.** Repasada la tabla de
     mapeo de `specs/08-data-model/design.md` §9, el importador ya tiene todo lo que
     necesita (`bookingDate`, `valueDate`, `description`, `amount`, `balance`,
     `currency`, `daySequence`, `accountIban`, `bank`); el resto (`origin`,
     `status`, `transferId`, `accountId`) lo pone **él**, y meterlo aquí convertiría
     el contrato en el modelo de la BD, que es justo lo que el `intent` prohíbe.
- **Alternativas consideradas:**
  - **Renombrar `balance` → `balanceAfter`** para que el mapeo al `Movement` sea
    literal: descartada — el criterio de no-regresión de la feature pide que, salvo
    el importe 0, el mismo `.xlsx` produzca lo mismo que antes, y un renombrado es
    un segundo cambio de forma no pedido. El mapeo queda documentado en la tabla
    (una línea), y `balance` es el nombre que ya publica `api-contract.md` desde la
    F7. **Anotado como sugerencia fuera de scope** para quien escriba el importador.
  - **Campo de statement `providesBalance: false`** (lo que propone hoy la spec de
    la F10): descartada — `balance: null` por línea ya dice que ese dato no viene, y
    una constante por banco duplica ese conocimiento y hay que mantener los dos
    coherentes. La F10 se re-espeficará contra esta decisión.
  - **Dejar el contrato en `src/modules/shared/` o en un `src/contracts/` nuevo:**
    descartadas — `modules/` es "un directorio por recurso" (ADR-004) y un
    `modules/shared` es exactamente el cajón de sastre que la norma evita; una
    quinta carpeta transversal para un archivo no compensa frente a `lib/`, que ya
    aloja piezas de dominio-infraestructura como `drive-structure.ts`.
  - **Mover `deriveMovementTypeFromAmount` al módulo compartido** para que el parser
    no dependa de `modules/movements/`: descartada — el `acceptance` nombra el
    helper **en su ubicación actual**, y moverlo obligaría a cambiar el tipo de
    retorno (hoy es el `MovementType` de Prisma, que es lo que garantiza que parser
    y BD no puedan divergir).
- **Consecuencias:**
  - **Breaking change en el JSON del parser** (`var/parsed/**` y por tanto el
    resultado de `POST /api/parser/bankinter`): `accountIban` puede ser `null`,
    cada movimiento gana `daySequence` y un importe 0 sale `neutral`. **Aún no
    consumido por el frontend**; anotado en `docs/api-contract.md`.
  - **`bankinter.parser.ts` importa ahora `modules/movements/movements.service.ts`**
    y, por transitividad, el cliente de Prisma. El parser sigue **sin tocar la BD**
    (el guardián "no prisma reference" del módulo sigue verde) y el helper es una
    función pura de un número; el coste es una dependencia de carga, no de datos.
    Alternativa si algún día molesta: mover el helper al contrato (ver arriba).
  - **Tres guardianes nuevos** en `src/architecture.test.ts`: una sola declaración
    de los tipos del contrato en todo `src/`, el contrato sin BD ni imports, y todo
    `*.parser.ts` usando el helper del signo sin reimplementar la regla. Un tercer
    banco que copie los tipos pone la suite en rojo.
  - 📌 **Supuesto que la F12 (importación) tiene que conocer: `daySequence` numera
    solo los movimientos PARSEADOS.** Una fila que acabó en `unparsedRows` no
    consume número, así que la secuencia de un día es siempre
    `1..movimientos-de-ese-día` y no tiene huecos. Consecuencia: si esa fila se
    recupera después (parser corregido, nueva descarga), ese día **se renumera** y
    los números ya guardados de ese día dejan de coincidir — es el mismo tipo de
    límite que el "día partido entre dos descargas" de ADR-011, y produce un
    duplicado **visible**, no una pérdida silenciosa. Escrito también en el
    contrato, junto al campo
    ([`parsed-statement.ts`](../src/lib/parsed-statement.ts)), que es donde lo
    va a leer quien implemente la importación.
  - **La spec de la F10 (MyInvestor) queda desalineada a propósito** en tres puntos
    (`MyinvestorMovement` propio, `balanceAfter` en vez de `balance`,
    `providesBalance`): se re-espeficará contra este contrato antes de implementarse,
    que es el orden acordado (F11 → F10).
  - **Sin dependencias, sin variables de entorno y sin tocar Prisma ni la BD.**

### ADR-014: Parser del extracto de MyInvestor — módulo por banco, CSV leído sin librería, sin saldo y sin IBAN

> **Revisado el 2026-10-02 por la feature 52 `remove-var`:** se quitan la ruta `POST /api/parser/myinvestor`, el
> recorrido de las copias en disco y el volcado (decisión 8). El parser del extracto
> sigue igual, sin cambiar una línea; de `myinvestor.service.ts` queda solo la función
> que el registro de productos de `src/app.ts` entrega al importador. Ver ADR-032.

- **Fecha:** 2026-08-11
- **Estado:** aceptada (implementada en la feature #10, spec re-especificado contra
  el contrato de la F11 y **cortado** en dos: los archivos JSON de producto son la
  F13 `myinvestor-products`), **ampliada por ADR-015** (F12, 2026-08-12): el título
  dice «sin IBAN» y ya no es exacto —el humano escribe una línea de preámbulo
  `iban;ES…` **una sola vez** y el parser la lee—. Lo que **no** ha cambiado: el
  IBAN se lee **solo** de esa línea etiquetada y **nunca** se infiere de un concepto
  con forma de IBAN. Ese test de la F10 sigue en verde sin tocarlo.
- **Contexto:** **segundo banco del repo con parser propio** y primero con **varias
  entradas** (la segunda, los archivos de producto, la trae la F13). La norma
  «Parsers de banco» de `docs/conventions.md` ya fija el módulo por banco y, desde
  el 2026-08-11, **una única forma de salida** (ADR-013). De las decisiones que el
  `intent` delegó, este ADR resuelve las del extracto: banco por carpeta o por
  contenido, taxonomía de errores del servicio, disparo y volcado, y dependencias.
  **Premisa que lo condiciona todo:** el extracto lo **genera el banco** y hay que
  aceptarlo como viene (fechas `dd/mm/aaaa`, separador de miles a medias, ninguna
  columna de saldo). No hay formato que elegir.
- **Decisión:**
  1. **Módulo [`src/modules/myinvestor/`](../src/modules/myinvestor/myinvestor.statement.parser.ts)**
     (slug de [`normalizeBankName`](../src/lib/drive-structure.ts#L66)), con su
     parser puro del extracto, su servicio, su ruta y un normalizador de números y
     fechas compartido **solo dentro del banco**
     ([`myinvestor.format.ts`](../src/modules/myinvestor/myinvestor.format.ts)),
     que la F13 reutilizará y ampliará. Disjunto de `src/modules/investments/`
     (feature 9). **El módulo no declara la forma de un movimiento parseado:
     consume el contrato de ADR-013** y solo declara
     [`MyinvestorStatementResult = ParsedStatement<'myinvestor'>`](../src/modules/myinvestor/myinvestor.types.ts#L19)
     y los resúmenes de su ejecución local.
  2. **El extracto se lee como texto delimitado por `;`, decodificado
     explícitamente como UTF-8** (con BOM tolerado), con la **cabecera localizada
     por nombre** de columna (insensible a mayúsculas/acentos, y con **prefijo
     ASCII** `fecha de operaci` para la única columna acentuada, que así sobrevive a
     un acento corrompido) y **no por posición**.
  3. **Este banco no da saldo ni IBAN.** Cada movimiento sale con `balance: null` y
     el resultado con `accountIban: null`, que es la representación que ADR-013 fija
     para "no viene en el fichero". **Sin campo `providesBalance`** (ADR-013 lo
     descartó: duplicaría el mismo hecho). **El parser no inventa ni calcula el
     saldo**, ni siquiera en una variable local. Consecuencia para la importación:
     ~~la rama de ADR-011 que suma desde `Account.initialBalance` —pensada como
     excepcional— es el **camino normal** de esta cuenta~~ ⛔ **corregido por el
     ADR-028** (2026-08-25, F31): el ancla de esta cuenta sale del `accountBalance`
     de su preámbulo (F16) y se guarda en `Account.balanceAnchor`; el saldo se
     calcula desde ahí más lo posterior, y `initialBalance` solo interviene si esa
     línea no se escribió nunca. Que el **parser** siga sin dar saldo por línea no
     cambia: sigue emitiendo `balance: null` y sigue sin inventarlo. Y la cuenta
     habrá que **crearla a mano** (sin IBAN, `findOrCreateAccountFromMetadata`
     devuelve `MISSING_ACCOUNT_DATA`).
  4. **Una única regla de números para todo el banco**
     ([`parseAmountText`](../src/modules/myinvestor/myinvestor.format.ts#L28)): con
     coma → decimal español; sin coma y con puntos cada tres dígitos → miles; en
     otro caso, punto decimal. El caso ambiguo (`1.500`) se resuelve como **mil
     quinientos** porque el error de esa elección es visible a simple vista y el
     contrario (`25.000` → 25) borraría tres ceros en silencio. Vive **dentro** del
     módulo y **no sube a `src/lib/`**.
  5. **Qué parser aplica se decide por la extensión** (`.csv` → extracto; el resto →
     `ignored[]`), y **el banco sale de la carpeta** (`<banco>/<año>/`), nunca del
     contenido: mirar dentro obligaría a adivinar antes de decidir y crearía una
     segunda fuente de verdad frente a la carpeta.
  6. **Errores por archivo y aislados**: `failed[]` (archivo no interpretable),
     `ignored[]` (extensión que este parser no maneja: los `.txt` con notas y, de
     momento, los `.json` de producto) y `unparsedRows[]` (líneas del extracto, con
     su número 1-based y su motivo). Respuesta **200** con los fallos dentro:
     el 200 dice "el proceso corrió", los `failed[]` dicen qué no salió. **Ninguna
     subclase de error nueva** (`ValidationError` se usa dentro del parser puro para
     el fallo estructural y el servicio lo convierte en una entrada de `failed[]`).
  7. **Cero dependencias nuevas**: `split(';')`. El archivo no usa comillas ni
     escapes. Queda **prohibido** usar el parser de CSV que llega como dependencia
     **transitiva** de `exceljs`: no está en `package.json` y una actualización
     ajena rompería este parser.
  8. **Disparo y volcado por el camino existente:** `POST /api/parser/myinvestor`
     bajo el prefijo `/api/parser` que ya existía, origen
     `var/drive-read/myinvestor/<año>/`, volcado `var/parsed/myinvestor/<año>/` con
     `<archivo>.json` por extracto y rutas **relativas** en la respuesta.
     Determinismo: años y archivos recorridos **ordenados** y serialización estable.
  9. **MyInvestor exporta `'newest-first'`** (verificado sobre la muestra real: las
     fechas de operación bajan de `06/08/2026` a `08/07/2026`). Ese argumento es lo
     único que aporta el banco a
     [`assignDaySequence`](../src/lib/parsed-statement.ts#L96). **Solo se numeran
     las filas parseadas**: las de `unparsedRows` no consumen número. Y la regla del
     signo **se importa, no se copia**
     ([`deriveMovementTypeFromAmount`](../src/modules/movements/movements.service.ts#L33)),
     de modo que el importe 0 sale `neutral` por el mismo camino que en Bankinter.
- **Alternativas consideradas:**
  - **Agrupar el parser por recurso funcional (`modules/investments/`) en vez de por
    banco:** descartada — contradice la norma vigente y partiría en dos módulos las
    **dos entradas del mismo banco**, que llegan por la misma carpeta de Drive, se
    disparan juntas y comparten el normalizador de números.
  - **Añadir un parser de CSV (`csv-parse`, `papaparse`):** sería lo correcto con
    comillas, campos multilínea o delimitadores variables. Este archivo no los
    tiene. Si algún día un concepto trae un `;`, esa línea cae en `unparsedRows` con
    su motivo —**visible, no silenciosa**— y se reevalúa con el caso real delante.
  - **Mirar el contenido en vez de la extensión** para decidir qué parser aplica:
    funciona, pero convierte un archivo corrupto en "no sé ni qué querías que fuera
    esto"; con la extensión el motivo es accionable.
  - **Subcarpetas en Drive (`extracto/`, `productos/`):** cambiaría la estructura que
    fijaron las features 4 y 5 y obligaría a tocar la ingesta. Coste
    desproporcionado para distinguir dos extensiones.
  - **Campo `providesBalance: false`** (lo que proponía el spec original): descartado
    ya por ADR-013.
- **Consecuencias:**
  - **Sin dependencias, sin variables de entorno y sin migración.** `docs/stack.md`
    no cambia; `.gitignore` tampoco (`var/drive-read/` y `var/parsed/` ya están
    cubiertos con sus dos guardianes).
  - **Segundo banco con parser propio**: la norma «un parser por banco» pasa de
    escrita a demostrada, y `docs/dar-de-alta-un-banco.md` gana el paso que le
    faltaba (crear el módulo de parser).
  - **Tres guardianes nuevos** en [`architecture.test.ts`](../src/architecture.test.ts):
    el módulo sin `prisma`, el aislamiento entre módulos de banco (solo se permiten
    imports de `errors/`, `lib/`, del propio módulo, de vendor y del helper único del
    signo en `modules/movements/`; `app.ts` es el único importador externo por ser la
    raíz de composición) y el slug del banco igual al nombre de su módulo.
  - **Límite conocido:** una línea del CSV con un `;` dentro de un campo se reporta
    como no interpretable (número de columnas inesperado) en vez de parsearse.
  - **La F13 amplía este módulo**, no lo duplica: añade el parser de productos, una
    función de fecha ISO a `myinvestor.format.ts` y una rama `.json` al servicio.
  - **Contrato con la feature de importación:** para este banco tendrá que (a) no
    esperar saldo y (b) ~~no esperar IBAN~~ → **corregido por ADR-015 (F12)**: el
    humano escribe el IBAN **una vez** como línea de preámbulo `iban;ES…` y el
    parser la lee. La restricción original —no inferirlo nunca de un concepto con
    forma de IBAN— **sigue vigente y su test no se ha relajado**.

### ADR-015: Importación — módulo `import/` con registro de parsers inyectado, dedup delegado en el índice parcial, `procesados/` como consecuencia del guardado, IBAN obligatorio e `ingesta` renombrado a `ingestion`

> **Revisado el 2026-10-02 por la feature 52 `remove-var`:** la importación ya **no escribe la copia** del archivo
> descargado: lo baja a memoria y le pasa esos bytes al parser, que es lo que ya hacía.
> `POST /api/ingestion/process` desaparece. El resto de este ADR (registro de parsers
> inyectado, dedup en el índice parcial, `procesados/` como consecuencia del guardado,
> IBAN obligatorio) sigue vigente. Ver ADR-032.

- **Estado:** aceptada (feature 12 `import`, 2026-08-12).
- **Contexto:** los parsers (F6, F10), el modelo de datos (F8, F9), el contrato
  común (F11) y la fontanería de Drive (F4, F5) existían **sin tocarse entre sí**:
  ninguna línea del proyecto convertía un fichero parseado en filas de `Movement`.
  Faltaba la costura, y con ella cuatro decisiones que ningún ADR anterior tomaba:
  quién elige el parser, quién descarta los duplicados, cuándo se considera
  «procesado» un fichero y de dónde sale la cuenta.
- **Decisión:**
  1. **Módulo propio `src/modules/import/` y `POST /api/import`.** El importador no
     es de un banco ni es «la ingesta»: es la costura. Módulo propio (ADR-004) y en
     inglés (`docs/conventions.md` §Idioma). Sin cuerpo de petición y sin
     autenticación nueva.
  2. **El registro banco→parser se inyecta desde `app.ts`**, la raíz de composición,
     como `BankParserAdapter[]` (`bank`, `extensions`, `parse`). Añadir un banco es
     añadir una línea allí; el importador no cambia nunca y **sigue sin nombrar a
     ningún banco**, que es lo que mantiene cierto el guardián de «un parser por
     banco» (ADR-014). Alternativa descartada: un `import.registry.ts` dentro del
     módulo, que habría obligado a relajar ese guardián.
  3. **El dedup lo resuelve la base de datos**, con `createMany({ skipDuplicates })`
     → `ON CONFLICT DO NOTHING` **sin target**, que es lo que cubre el índice único
     **parcial** `Movement_imported_dedup_key` (ADR-011), que Prisma no sabe
     expresar. Un solo `createMany` por fichero: o entran todos sus movimientos
     buenos o ninguno. Alternativa descartada: consultar antes y filtrar en memoria
     (una consulta de más y una carrera que el índice ya resuelve).
  4. **`procesados/` es una consecuencia del guardado, no de la descarga.** Un
     fichero se mueve solo tras persistir sus movimientos, y por eso
     `POST /api/ingestion/process` **deja de mover**: se queda como descarga de la
     copia cruda, que es lo que permite inspeccionar el fichero de un banco del que
     todavía no hay parser (regla 4 de `proceso/specs.md`, del plugin `harness`). Un fichero con filas no
     interpretables **sí** se mueve: se importa lo bueno y se reporta el resto.
  5. **Ninguna cuenta se crea sin IBAN, por ninguna vía.** El IBAN viaja en el
     fichero (en MyInvestor, la línea `iban;…` del preámbulo) y basta escribirlo
     **una vez**: los ficheros siguientes de ese banco resuelven por su única cuenta
     registrada. Cero o varias cuentas → `MISSING_ACCOUNT_DATA` dentro del informe
     del fichero, sin importar y sin mover. La única vía de alta sigue siendo
     `findOrCreateAccountFromMetadata` (F8), y un guardián comprueba que el módulo
     no llama a `account.create`.
  6. **`ingesta` → `ingestion`.** Módulo, archivos, símbolos y rutas pasan a inglés
     (`/api/ingesta/*` → **404**). Entra aquí porque esta feature ya retoca esos
     mismos archivos; hacerlo aparte serían dos ediciones y dos breaking changes.
- **Alternativas descartadas:**
  - **Convertir `POST /api/ingestion/process` en el importador:** un endpoint menos,
    pero se pierde la descarga sin importar.
  - **Importar desde las copias locales de `var/drive-read/`:** más fácil de probar,
    pero entonces el movimiento a `procesados/` no podría depender del guardado.
  - **Mapa banco→cuenta por configuración o `accountId` en la petición:** otra fuente
    de verdad que se desincroniza, y rompe el disparo de un solo botón.
- **Consecuencias:**
  - **Sin dependencias nuevas y sin migración**: el modelo de la F8/F9 ya tenía todo.
  - **Cabos sueltos nº 1 y nº 4 cerrados** (`docs/roadmap.md`).
  - **`MISSING_ACCOUNT_DATA` deja de estar «reservado»**, y es el único código estable
    del contrato que viaja **dentro de un 200**, en el informe de su fichero, no como
    cuerpo de error HTTP.
  - **Breaking change de contrato** (`/api/ingesta/*`), hoy sin consumidor.
  - **Límite vivo heredado de ADR-013:** `daySequence` numera **solo** las filas
    parseadas. Si un fichero con filas no interpretables se reimporta tras mejorar su
    parser, ese día se renumera y pueden aparecer duplicados **visibles** de ese día.
    Sin dueño todavía.

### ADR-016: Archivos de producto de MyInvestor — un JSON por producto escrito a mano, números JSON nativos, fechas ISO estrictas y claves cerradas

> **Revisado el 2026-10-02 por la feature 52 `remove-var`:** la ruta que devolvía `products[]` y escribía un
> `products.json` por año desaparece. El parser de producto y el formato del archivo
> (números JSON nativos, fechas ISO estrictas, claves cerradas) siguen igual; los
> productos entran por `POST /api/import` desde la feature 29. Ver ADR-032.

- **Fecha:** 2026-08-12.
- **Estado:** aceptada (feature 13 `myinvestor-products`).
- **Contexto:** MyInvestor tiene **dos entradas** y la norma «Parsers de banco» de
  `docs/conventions.md` lo contempla explícitamente: dentro de un banco sí se comparte.
  El ADR-014 fijó el módulo, el servicio, la ruta y el normalizador de números del
  extracto; aquí se decide el formato de la **segunda entrada**, que es el **primer
  formato escrito por el humano** en vez de exportado por un banco. Esa es toda la
  diferencia: un formato que se puede **diseñar** en vez de aceptar.
- **Decisión:**
  1. **Un JSON por producto**, encaminado **por la extensión** (`.json`) dentro del
     servicio que ya existía; el banco sale de la carpeta y el producto y la fecha,
     **de dentro del archivo** (el nombre del archivo es libre y solo se usa para
     reportar y como procedencia).
  2. **Números como número JSON nativo** (`947.25`), con punto decimal, sin separador
     de miles y sin símbolos. Un valor numérico escrito **como texto se rechaza con
     motivo y no se interpreta nunca**, ni siquiera cuando sería inequívoco. En
     consecuencia este parser **no importa `parseAmountText`**, que queda como pieza
     exclusiva del `.csv`: menos acoplamiento entre las dos entradas del banco.
  3. **Fechas siempre `AAAA-MM-DD`** (`parseIsoDate`, añadido al `myinvestor.format.ts`
     que ya existía, no un segundo archivo de formato); los porcentajes en
     **porcentaje**, nunca en fracción.
  4. **`closedAt` opcional escrito una sola vez** por el humano, en los dos tipos;
     **dejar de escribir un producto NO lo cierra** y el sistema no infiere nada de una
     ausencia. Con esto la columna `InvestmentProduct.closedAt` de ADR-012 **ya tiene
     escritor**.
  5. **Errores acumulados por archivo** en el `failed[]` que ya construyó el extracto:
     un archivo roto reporta **todos** sus problemas de golpe. **Clave desconocida =
     error**, salvo las que empiezan por `_` (las notas del humano), porque es lo único
     que atrapa una errata silenciosa en un campo opcional. El choque `(name, date)` se
     resuelve **en el servicio** —el parser ve un archivo cada vez— conservando el
     primero por orden alfabético.
  6. **Un `products.json` por año**, no un volcado por archivo: el volcado es la
     **interpretación** (estructura, fechas validadas, todo el año junto y lo que falló),
     no una copia del origen.
  7. **El parser no calcula nada** y **el efectivo sin invertir va aparte**, jamás
     sumado a `marketValue` ni a ningún total.
  8. **Cero dependencias nuevas** (`JSON.parse` es nativo, la validación va a mano),
     **ninguna subclase de error nueva** y **sin base de datos**: guardar los productos
     tiene la regla de duplicado contraria (recargar **sobrescribe**) y es de otra
     feature.
- **Alternativas consideradas:** la identidad del producto en el **nombre del archivo**
  (Drive renombra a `fondo (1).json` y renombrar crearía otro producto); **números como
  cadena en formato español** (era la propuesta del spec, **descartada por el humano**
  el 2026-08-11: obligaba a arrastrar `parseAmountText` y su heurística del punto sin
  coma a un formato que se puede diseñar); **aceptar los dos formatos a la vez** (la
  peor: garantiza que un día convivan `947.25` y `"947,25"`); aceptar `dd/mm/aaaa` y
  `dd/mm/aa` (con dos cifras hay que inventarse el siglo); `"closed": true` en vez de
  `closedAt` (pierde **cuándo**, que es lo que necesita el patrimonio a una fecha
  pasada); guardar las **dos TAE** del depósito (dos columnas para responder «¿y si no
  tuviera Premium?»); un **volcado por archivo** (`fondo.json.json`, y sin sitio donde
  reportar el choque, que es un hecho del conjunto); **validar con AJV** (es la
  herramienta de la capa HTTP y acumula peor los motivos); **mirar el contenido** en vez
  de la extensión (convierte un archivo corrupto en «no sé ni qué querías que fuera»).
- **Consecuencias:**
  - **El módulo del banco queda completo:** sus dos entradas, **un solo disparo**
    (`POST /api/parser/myinvestor` no cambia; su resultado gana `products[]`).
  - **El guardián del signo de `architecture.test.ts` se acota** a los parsers que
    devuelven el contrato de `lib/parsed-statement.ts`: un parser de producto no tiene
    movimientos de los que derivar un signo.
  - **Lo que el humano hereda:** la plantilla que copia cada mes vive en Drive, en una
    carpeta **hermana** de `notas-banco/` (todo lo que cuelga de ahí se toma por un
    banco). La referencia del formato en el repo es
    [`docs/myinvestor-product-files.md`](myinvestor-product-files.md), y **nadie
    comprueba que las dos coincidan**.
  - **Límite conocido:** subir dos archivos con el mismo nombre en el mismo
    `<banco>/<año>/` hace que la ingesta pise la copia local (ADR-009); la convención de
    nombre recomendada lo evita, pero **no se valida**.
  - **Contrato con la importación:** los productos **todavía no se guardan**. Quien lo
    haga tendrá que hacer los dos upserts de ADR-012 y enlazar movimientos con
    productos, y su regla de recarga es **sobrescribir**, no descartar duplicados.

### ADR-017: Los datos reales del humano no se versionan — un guardián de dos capas (forma + comparación contra `var/`, que se salta si no está)

> **Revisado el 2026-08-19 por la feature 23 `no-real-data-blind-spot`:** la captura ya
> **no** se decide por una lista de extensiones (ese era el hueco por el que pasó la fuga
> de la F19), y un banco que el guardián no puede leer **se nombra en la salida de
> `./init.sh`**, en toda ejecución, en vez de pasar en verde. Detalle en §Consecuencias.

> **Revisado el 2026-08-20 por la feature 24 `guardian-own-words`:** el volcado de
> `var/parsed/` **no es una copia de su extracto**, es lo que *nuestro* parser escribió
> sobre él; cuando un archivo se rechaza, el volcado lleva dentro **nuestro mensaje de
> rechazo**, que la documentación publica palabra por palabra. La capa de frases se
> tragaba eso como «una frase suya copiada en los docs» (270 avisos falsos en una
> ejecución). Cómo se separan ahora las dos cosas, en §Consecuencias.

> **Revisado el 2026-08-26 por la feature 34 `guardian-knows-our-own-filenames`:** el
> volcado guarda además el **nombre del archivo** que parseó, y ese nombre puede ser la
> **convención que nosotros publicamos** en la página del banco. El guardián la leía como
> una frase suya y devolvía 52 avisos falsos salidos de **un solo trigrama**, así que
> cualquier parseo real de Trade Republic dejaba la suite en rojo. La exención —por
> procedencia **y** por forma, con los patrones leídos de los propios `docs/`— y la
> prueba de que no se ha aflojado, en §Consecuencias.

> **Revisado el 2026-10-02 por la feature 51 `no-real-data-from-db`:** la comparación
> deja de hacerse contra los archivos de `var/` y pasa a hacerse contra **la base de
> datos del humano**; el guardián ya no lee ni lista nada de `var/`. Los valores los lee
> `vitest.global-setup.ts` por una conexión de solo lectura y se los entrega a los tests
> en memoria (ver la revisión del ADR-027). **Columnas:** todas las `Decimal` del
> esquema como importes; `Movement.description`, `Movement.note`,
> `InvestmentProduct.name`, `Account.alias`, `CategoryRule.matchText` e
> `ImportBalanceMismatch.note` como textos; `ImportUnparsedRow.reason` con el trato que
> la F24 daba al motivo de un volcado; y `Account.iban`, que es una comparación nueva y
> sin excepciones de ruta ni de marca. Una columna `Decimal` o `String` nueva que no
> esté ni en la lista de comparadas ni en la de no comparadas pone la suite roja
> (`src/lib/test-real-data.ts`). **Lo que deja de vigilarse:** todo lo que estaba en los
> archivos y no está en la base (texto del extracto que el parser no guarda, archivos
> aún no importados) y los nombres de archivo. Con ello desaparece del guardián lo que
> solo servía para leer archivos: la decisión por contenido y los binarios de la F23, la
> lista `unwatchedBanks` y la exención de nombres de archivo publicados de la F34
> (`fileNameKeys`, `letThrough`). Lo que §Consecuencias dice de esas piezas queda como
> historia. Con la base sin datos de un tipo, la comparación de ese tipo se salta y lo
> escribe en el descriptor 2. Por qué: el humano no quiere conservar `var/` solo para
> esto, y la base es la que está siempre al día.

> **Revisado el 2026-10-02 por la feature 52 `remove-var`:** `.gitignore` pasa de tres líneas a una sola, `var/`, que
> ignora la carpeta entera, y **nada del proyecto escribe ni lee ahí**. La línea se
> mantiene para que, mientras la carpeta siga en el disco del humano, sus archivos no se
> puedan versionar; lo comprueba el test `has the var folder gitignored whole, and
> versions nothing under it` de `src/no-real-data.test.ts`. Ver ADR-032.

- **Fecha:** 2026-08-12.
- **Estado:** aceptada (feature 14 `no-real-data`).
- **Contexto:** dos features seguidas versionaron datos financieros reales del dueño
  del proyecto (el IBAN en la F12, los importes de su cartera en la F13). Las dos las
  cazó el `reviewer` leyendo con lupa; **la suite nunca**. La regla ya estaba escrita
  en `docs/conventions.md` §Tests y hasta en el `acceptance` de la F13, y se incumplió
  igual: una regla que tres agentes distintos tienen que recordar es una esperanza, no
  una regla. Al barrer se encontró **bastante más** de lo listado: su IBAN real seguía
  en `bankinter.parser.test.ts`, y las líneas de su extracto (importes, saldos, el
  nombre de su empresa, el de una persona, su gimnasio) estaban repartidas por `src/`,
  `docs/`, `specs/` y `progress/` desde la F6.
- **Decisión:** un test más de la suite,
  [`src/no-real-data.test.ts`](../src/no-real-data.test.ts), con **dos capas**:
  1. **Por forma (siempre activa, no necesita nada de la máquina):** cualquier IBAN
     español bien formado —con **checksum mod-97 válido**— que no esté en una
     lista blanca de dos IBAN sintéticos documentados es una fuga. Es la capa que
     protege cuando el que escribe es un agente en otra máquina, donde no hay `var/`.
  2. **Por comparación contra las capturas gitignoreadas de `var/`:** de ellas se
     extraen los importes con **≥ 4 cifras significativas** (en cualquier notación:
     `9.876,54`, `9876.54`, `9876,54` son el mismo número) y los **trigramas** de
     palabras poco comunes, y
     se buscan en todo archivo versionado. Si `var/` no está, la capa **se salta con
     un mensaje** (`context.skip`) en vez de fallar: exigir los datos reales dentro
     del repositorio sería el mismo problema con otro nombre.
- **Alternativas consideradas:** **solo por forma** (no habría cazado ni uno de los
  importes de la F13: un número no tiene checksum); **solo por comparación** (decorativa
  fuera de la máquina del humano, que es justo donde trabaja el agente que mete el
  dato); **una lista negra de valores en el repositorio** (versionar los datos para
  protegerlos, prohibido de forma explícita en el `intent`, y a mantener a mano);
  **un hook de git** (no se ejecuta en la máquina del agente ni en `./init.sh`, y se
  salta con `--no-verify`).
- **Consecuencias:**
  - **Lo que el alcance define:** el archivo se recorre con
    `git ls-files --cached --others --exclude-standard`, así que cubre también el
    **archivo nuevo aún sin commitear** —que es donde el `reviewer` lee— y **nunca**
    lo gitignoreado.
  - **Límites conocidos y aceptados**, anotados aquí para que nadie confunda verde con
    seguro: no caza un importe **redondo o corto** (`4.000`, `12,30`, un porcentaje de
    tres cifras) porque es indistinguible de uno inventado —**lo que cae por debajo
    del umbral hay que mirarlo a mano**, y la primera pasada de la F14 dejó dos
    escapar—; no caza un valor
    **derivado** (una suma de dos suyos que no aparece en el archivo); no caza fechas;
    y de los conceptos solo caza secuencias de tres palabras con dos poco comunes.
  - **Lo binario solo se ve a través de su volcado.** Las capturas se leen en texto,
    así que el `.xlsx` de Bankinter **solo** es comparable a través de
    `var/parsed/**.json`. Por eso el guardián exige **las dos ramas** de `var/`
    (`drive-read/` y `parsed/`): si falta una, **se salta diciendo cuál** en vez de
    comparar contra la mitad de los datos y pasar en verde. Ese verde silencioso era
    justo lo que esta feature existe para evitar.
  - **Qué se captura lo decide el CONTENIDO, no la extensión** (revisión de la
    **feature 23 `no-real-data-blind-spot`**, 2026-08-19). Hasta ese día la captura
    abría `.txt .csv .json .md .tsv` y nada más, así que el `.xls` de Openbank —que es
    una **página HTML en texto plano**— **no se abrió nunca**, y es el único banco
    cuyo extracto trae **nombres de personas**. Por ahí pasó la fuga de la F19
    (importes reales copiados a un fixture) **con la suite entera en verde**: el
    guardián corrió «con su capa de comparación activa» sin haber leído el fichero
    contra el que comparaba. Una lista de extensiones es una promesa sobre el futuro
    que nadie cumple —el banco número siete llega con otra y el hueco se reabre en
    silencio—, así que la pregunta pasa a ser sobre los **bytes**: ¿se leen como
    texto? Binario = hay un byte NUL, o más del 1 % de bytes de control en los
    primeros 8 KiB. Nada más decide.
  - **Los dos binarios de verdad se quedan fuera a propósito**, y no es un olvido: el
    `.xlsx` de Bankinter (un ZIP) y el `.pdf` de Trade Republic. Leerlos como texto
    metería **bytes comprimidos** en la comparación, que es ruido, y el ruido produce
    falsos positivos y enseña a añadir excepciones —justo lo que desarma un guardián—.
    El ZIP **ya es comparable** por su volcado de `var/parsed/`; el PDF **no lo es por
    ninguna vía**, y eso tampoco se tapa (siguiente punto).
  - **De un fichero de marcado se compara lo que DICE, no sus etiquetas.** Las
    etiquetas del `.xls` de Openbank son el formato del banco, que nuestro propio
    parser tiene que reproducir: compararlas señalaría a nuestro código. Es el mismo
    criterio que ya se aplicaba a las **claves** de un `.json` de `var/parsed/`. Lo
    que el comentario HTML **dice** sí se conserva: ahí es donde el humano escribe su
    IBAN (F19).
  - **Contabilidad por banco: «carpeta que no se puede leer» ≠ «carpeta vacía».** Una
    carpeta de `var/drive-read/<banco>/` **con ficheros** donde no se pudo capturar
    ninguno **y** sin volcado en `var/parsed/<banco>/` es un **hueco declarado**, no un
    verde silencioso: su nombre **se imprime en la salida de `./init.sh`** en toda
    ejecución y vive en la lista `unwatchedBanks` del guardián, con su motivo y con
    **cómo se cierra**. El aviso se escribe al **descriptor 2** (`writeSync(2, …)`) y
    **no** por `console`: vitest intercepta la consola, así que un `console.warn` **no
    sale** con el reporter por defecto. Así se redactó en la primera pasada de la F23 y
    el resultado fue exactamente el fallo que la feature perseguía —verde y en
    silencio—; lo cazó el reviewer y hay un test que ahora lo impide. El test
    afirma que esa lista es **exactamente** el estado real **en las dos direcciones**:
    un banco nuevo ilegible pone la suite en **rojo**, y un banco que pasa a ser
    legible la pone en rojo hasta que se borra su entrada. Una carpeta **vacía** no
    tiene nada suyo que vigilar y no dice nada.
  - ✅ **El hueco de Trade Republic está cerrado** (2026-08-20). Su extracto es un PDF
    cuyo texto visible vive en flujos comprimidos con **fuentes subset**, así que nunca
    se leyó ni se leerá, y la F20 decidió que ese banco entra como **JSON de producto**
    en vez de como parser del PDF. El día que ese JSON aterrizó en `var/drive-read/`, el
    test se puso **rojo pidiendo que se borrase la entrada**, tal y como su propio texto
    prometía, y se borró: `unwatchedBanks` está **vacía** y el test que exige que sea
    exactamente el estado real sigue igual de estricto (banco número siete ilegible ⇒
    rojo). El PDF sigue sin leerse, y ya no hace falta: lo que se vigila de ese banco es
    el JSON que él escribe y su volcado.
  - **En el volcado hay texto NUESTRO además de datos suyos** (feature 24, 2026-08-20).
    `var/parsed/**.json` lo escribe nuestro parser: cuando un archivo se rechaza, el
    volcado guarda el **motivo**, que es una frase nuestra —la fórmula del cuadre, el
    formato de fecha que se espera— y que los `docs/` publican tal cual porque son
    nuestras. Pasa con **cualquier banco** cada vez que un archivo se rechaza. Cómo se
    separan, y por qué así:
    - **No por archivo ni por lista de excepciones**: eso desarma al guardián, que es lo
      que esta decisión lleva tres features evitando.
    - **Tampoco por campo.** Descartar el `reason` entero era una línea, pero el mensaje
      del descuadre lleva **dentro los cinco importes** del mes: se habría dejado de
      vigilar un dato real para arreglar un aviso falso.
    - **Por frase, y solo donde dos condiciones independientes coinciden:** (a) la frase
      **no forma parte de un valor entrecomillado** —todo valor sacado de su fichero va
      entre comillas, por convención de todos los parsers, y lo entrecomillado se
      **sube** al cubo que se compara sin preguntar—; **y** (b) la frase está
      **literalmente en nuestro código de producción** (los literales de mensaje de
      `src/**.ts`, tests y fixtures excluidos: un test es donde una frase se **copia**,
      no donde nace). Las dos, nunca una. Un dato suyo devuelto **sin comillas** falla
      (b) y se sigue vigilando; una frase nuestra entrecomillada por accidente falla (a)
      y se sigue vigilando. Y como los mensajes se componen **alrededor** de sus huecos
      (`${key}: fecha inválida` en el código, `openedAt: fecha inválida` en el volcado),
      (b) acepta también un trigrama cuyas **tres palabras** estén en nuestro
      vocabulario; una sola palabra suya y la frase se vigila.
    - **El mensaje NUNCA se trocea para hacer esa pregunta**, y esto es una **corrección
      del 2026-08-20**, de la review de esta misma feature. La primera versión cortaba el
      motivo por las comillas y repartía los trozos en dos cubos; un valor suyo con
      **apóstrofo dentro** entrecomillado con simples —`COMPRA D'ALIMENTS…`, y apóstrofos
      hay en conceptos de tarjeta reales (`L'…`, `D'…`, `O'…`)— partía por el sitio
      equivocado, cada mitad caía en un cubo distinto, ninguna llegaba a tres palabras y
      **el valor entero dejaba de compararse**. Era un **silencio**, y encima una
      **regresión** (antes de la F24 ese motivo se comparaba entero), en la única función
      cuyo comentario prometía que no podía producir uno. Ahora el motivo va **entero** a
      la pregunta y lo entrecomillado se añade **encima**: un corte mal puesto solo puede
      hacer que se compare un trozo **dos veces**, nunca que se compare un carácter
      menos. Dicho como invariante, porque una promesa sin test es lo que falló:
      **el corte solo puede AÑADIR a lo que se compara**, y hay tres tests que lo fijan
      (uno de ellos se pone rojo si alguien vuelve a trocear el mensaje).
    - **La capa de importes no se toca**: sigue comparando contra el texto **crudo** de
      la captura, mensajes incluidos. Los cinco importes del descuadre se vigilan hoy
      igual que ayer. La línea que se ha trazado es solo sobre **palabras**, que es
      donde estaba la confusión.
    - **Y una frase deja de inventarse donde no la escribió nadie:** los valores de un
      volcado se comparan **uno a uno**, no pegados en un churro. `bank` y `year` se
      repiten en cada entrada, así que el volcado de un archivo rechazado «contenía» la
      frase «trade republic trade», y con eso se señalaba a todo documento que nombrase
      al banco dos veces. Una frase suya vive **dentro de un valor**; la costura entre
      dos valores es nuestro JSON, no su extracto.
  - **En el volcado hay también NOMBRES DE ARCHIVO, y el nombre puede ser una
    convención NUESTRA** (feature 34, 2026-08-26; lo midió la F33 y no lo tapó). Cada
    entrada del volcado de un parser de producto guarda el **nombre del fichero** que
    parseó, en el campo `file`. Para Trade Republic ese nombre es la **convención que
    este proyecto publica** en `docs/trade-republic-product-files.md` y que el humano
    copia al nombrar sus archivos: `cuenta-remunerada-<fecha>.json`. La capa de frases lo
    leía como «una frase de su extracto», y como esas mismas palabras están en nuestros
    propios textos (el contrato de API, tres tests con datos **sintéticos**, la bitácora)
    devolvía **52 avisos falsos salidos de un único trigrama**. No era residuo de la F33:
    **cada parseo real que él hace vuelve a escribir ese nombre**, así que usar la
    aplicación de verdad le dejaba la suite en rojo. Cómo se separa, y por qué así:
    - **No sirve el mecanismo de la F24**, y esto es lo que la hace pieza aparte: aquel
      solo da por nuestra una frase que esté **literal en el código de producción**, y
      excluye tests y fixtures a propósito. La palabra de esta convención vive en la
      **documentación** y en la plantilla, nunca en un literal de mensaje de `src/`, así
      que `ownSourceVocabulary` responde —con razón— «esto no es mío». Hacía falta una
      prueba de otro tipo, y se lee de otro sitio.
    - **Por PROCEDENCIA y por FORMA, las dos.** Procedencia: solo un valor bajo una clave
      que sabemos que guarda un nombre de archivo (`fileNameKeys`, hoy `file`). Forma:
      además, el valor tiene que **encajar entero y anclado** con un patrón que
      **publica nuestra propia documentación**. La misma forma de dos condiciones
      independientes que la F24. El mismo texto puesto en `name` —que es donde cae un
      producto suyo— se compara exactamente como antes.
    - **Los patrones se LEEN de los `docs/`, no se escriben en el guardián**: la línea
      «Convención recomendada …» de cada página, con el patrón entre comillas invertidas.
      No hay lista de excepciones a mano que ampliar cada vez que salte, y un banco nuevo
      que publique su convención entra solo.
    - **Un patrón con un hueco que NO es una fecha se descarta entero**, porque todo lo
      que admite un hueco es **suyo**. Es lo que mantiene vigilado a MyInvestor: su
      convención publicada es `<producto>-<fecha>.json` y `<producto>` es el nombre que
      él le da a su fondo. **Comprobado, no supuesto:** de los nombres que hay hoy en
      `var/parsed/`, MyInvestor exime **0 de 5** y Trade Republic 24 de 26 (los otros dos
      no siguen la convención y **siguen vigilados**). Un valor eximido es, por
      construcción, **texto publicado por nosotros más una fecha**: no cabe nada suyo
      dentro.
    - **La capa de importes no se toca** (otra vez): sigue leyendo el texto **crudo** de
      la captura, nombres de archivo incluidos.
    - **Lo que se deja pasar queda registrado** con la página que lo autoriza
      (`letThrough`), para que «por qué lo dejó pasar» tenga respuesta sin abrir una
      lista. Y hay **un test central** que mete un dato suyo simulado dentro de un nombre
      de archivo y exige que se siga cazando con archivo y línea: sin él, esta decisión
      sería indistinguible de apagar la alarma. Dos mutaciones lo fijan —ensanchar la
      exención a todo `file`, o quitar la mitad de procedencia— y las dos ponen la suite
      roja.
  - **El mensaje de fallo nunca lleva el valor.** Decía «el importe `X` está en
    `var/`», y ese mensaje se imprime, se pega en informes y se versiona: un guardián
    escribiendo el dato del humano para quejarse de que se escribe el dato del humano.
    Desde la F23 dice **dónde** (`archivo:línea`) y **de qué tipo**, y nada más.
  - **Excepciones**: lista blanca de IBAN, lista de rutas con su motivo y marcador
    `no-real-data-ok` en la línea. El guardián **no se exceptúa a sí mismo**: si se
    exceptuara no podría cazarse, y en la primera pasada llevaba dentro un concepto
    real suyo. Todos sus ejemplos son inventados: solo tienen que tener la **forma**
    correcta, nunca ser ciertos.
  - **La única exclusión de ruta es `prisma/migrations/`**, porque una migración
    aplicada es **inmutable** (Prisma guarda su checksum: editarla obliga a
    `migrate reset` y a perder la base de datos del humano). Dicho sin rebajarlo:
    lo que queda dentro **no** es «el nombre de un banco», es **una línea entera de
    su extracto** en un comentario SQL —concepto, importe, fecha y número de
    repeticiones—. Sigue siendo un **riesgo residual aceptado**, y se cierra el día
    que la base se resetee por otro motivo (los movimientos se reimportan de Drive),
    o corrigiendo a mano el checksum guardado tras editar el comentario. Las dos son
    decisión del humano.
  - **El histórico de git NO se reescribe** (decisión del humano del 2026-08-12): las
    cifras siguen en los commits `9588389` y `0e95035` y el repositorio es privado.
    Riesgo **conocido y aceptado**; si dejara de ser privado, sanear el árbol no basta.

### ADR-018: Un fichero que no es UTF-8 se rechaza entero — `decodeUtf8Strict` en `lib/`, verdicto por bytes y ni una rama de tolerancia

- **Fecha:** 2026-08-15.
- **Estado:** aceptada (feature 17 `statement-encoding-guard`).
- **Contexto:** la prueba con archivos reales del 2026-08-15
  (`progress/explorations/prueba-drive-real-2026-08-15.md` §E) midió el daño byte a byte: el humano
  editó el CSV que MyInvestor exporta en UTF-8 y su editor lo guardó en **cp1252**
  (la `Ó` pasó de `c3 93` a `d3`). `content.toString('utf8')` **no lanza nunca**: los
  bytes inválidos se convirtieron en `U+FFFD` y `SUSCRIPCIÓN PREMIUM` quedó como
  `SUSCRIPCI�N PREMIUM` de forma **irreversible**, mientras el parseo aparentaba ir
  perfecto (11 movimientos, cero `unparsedRows` de más). La cabecera sobrevive porque
  se reconoce por su prefijo ASCII —previsión deliberada de la F10—, lo que hace el
  fallo aún más invisible.
- **Decisión:** descodificar en **UTF-8 estricto** y **rechazar**, nunca reparar.
  1. **Detección por los BYTES, no por el `�`.** `new TextDecoder('utf-8', { fatal:
     true })` es el veredicto: es el hecho real («estos bytes no son UTF-8») y no una
     heurística. Buscar `U+FFFD` en el texto ya descodificado sería mirar la
     consecuencia, y además `U+FFFD` **puede** venir en un fichero UTF-8 perfectamente
     válido que ya lo contenga. Esa segunda comprobación existe igualmente, pero como
     guardia secundaria y con su propio motivo: un `�` en un extracto es la cicatriz de
     una decodificación fallida **anterior**, texto ya corrompido, y merece el mismo
     rechazo. El motivo primario nombra el **byte** y la **línea** (`0xD3`), que es lo
     que el humano puede reconocer en su editor.
  2. **Se rechaza el FICHERO ENTERO, no las filas afectadas.** La codificación es una
     propiedad del flujo de bytes, no de una línea: un guardado en cp1252 corrompe
     toda línea con acentos y deja intactas las de puro ASCII, así que un rechazo por
     filas importaría un subconjunto arbitrario **con pinta de completo** y su
     reintento sería un lío de duplicados parciales. Y el arreglo es atómico —volver a
     guardar el fichero—, así que la unidad de rechazo debe ser la misma.
  3. **Vive en `src/lib/utf8.ts`, no en el módulo del banco.** La codificación no es un
     formato: no hay conocimiento de ningún banco ahí dentro, así que compartirla no
     rompe la norma «un parser por banco» (§ADR-013 hizo lo propio con la forma de la
     salida). Y como el guardián está **dentro del parser**, los **dos** caminos que lo
     llaman —`POST /api/parser/myinvestor` y `POST /api/import`— quedan cubiertos sin
     duplicar una línea.
  4. **Sale por el camino de fallo POR ARCHIVO**, no como error de la petición: se
     lanza `NotUtf8Error` (código estable `NOT_UTF8`, 422), que el aislamiento ya
     existente convierte en un elemento de `failed[]`/`files[].error` dentro de un 200.
     El resto del lote se parsea igual y el fichero **no se mueve a `procesados/`**:
     sigue pendiente y se reintenta solo con volver a guardarlo.
- **Alternativa descartada:** descodificar cp1252 como *fallback* (era la
  recomendación nº 1 de la propia prueba). **El humano la descartó explícitamente el
  2026-08-15:** sus ficheros los escribe él y prefiere volver a guardar uno a que el
  código acumule ramas de tolerancia; adivinar la codificación además acierta «casi
  siempre», que es la peor garantía posible para un dato que luego va a la base de
  datos. Cero dependencias nuevas (`TextDecoder` es de Node).
- **Consecuencia:** cualquier parser de banco cuyo fichero sea **texto** usa
  `decodeUtf8Strict` y no `toString('utf8')` (anotado en `docs/conventions.md`
  §Parsers de banco y en `docs/dar-de-alta-un-banco.md`). El BOM inicial se sigue
  tolerando: es UTF-8 válido y la función no lo toca —quien lee el formato decide—.
- **Acotado por el ADR-022 (2026-08-19), sin debilitarse:** esta guardia es la del
  fichero que **escribe el humano**, y ahí **no cambia ni una línea** (MyInvestor y
  N26 siguen exactamente igual, con test de regresión que lo fija). Lo que el
  ADR-022 añade es el otro caso, que este ADR no contemplaba porque todavía no
  existía: el fichero que **emite el banco** en su propia codificación.

### ADR-019: El saldo de la cuenta es un campo del contrato común (`accountBalance`), no el `balance` de una línea, y se lee de una segunda línea de preámbulo etiquetada

- **Fecha:** 2026-08-16.
- **Estado:** aceptada (feature 16 `statement-balance`).
- **Contexto:** el extracto de MyInvestor no trae el saldo de la cuenta por ningún
  lado, y el humano lo quiere en el sistema: sin él solo hay movimientos sueltos sin
  punto de referencia. Él mismo decidió el 2026-08-15
  (`progress/explorations/prueba-drive-real-2026-08-15.md` §Decisión del humano sobre el saldo)
  escribirlo **a mano como línea de preámbulo**, frente a leer la fila `Saldo` que su
  export lleva al final del fichero.
- **Decisión:**
  1. **Vive en el contrato común** `src/lib/parsed-statement.ts` como
     `accountBalance: number | null`, y **no** en el módulo de MyInvestor. Es el mismo
     razonamiento del ADR-013 y de `docs/conventions.md` §Parsers de banco: lo que no
     se comparte es el código que **lee** el formato; la **forma de la salida** sí, y
     un banco que no aporte un dato lo deja en `null` explícito, como ya hace
     `accountIban` (que MyInvestor tampoco exporta y Bankinter sí). Declararlo como
     una extensión dentro del módulo del banco habría sido justo lo que la norma
     prohíbe: un banco declarando su propia forma de resultado. Consecuencia:
     Bankinter emite `accountBalance: null` —una línea— sin que cambie nada de cómo
     lee su `.xlsx`.
  2. **Nombre propio, nunca `balance`.** `ParsedMovement.balance` es el saldo **tras
     una línea** (Bankinter lo trae; MyInvestor es `null` para siempre) y
     `accountBalance` es el saldo **de la cuenta** en la fecha del extracto: uno por
     archivo. Compartir nombre o campo invitaría a sumarlos el día de la persistencia.
  3. **Una sola forma de escribirlo: la línea de preámbulo.** El parser NO aprende a
     leer también la fila `Saldo` del final. Dos formas obligarían a distinguir «fila
     de cierre legítima» de «fila corrupta», que es precisamente la distinción que
     hace útil a `unparsedRows`; y de paso esa fila deja de ensuciarlo en todos los
     extractos. La regla «solo por encima de la cabecera» ya lo garantiza sola.
  4. **Un solo buscador para las dos etiquetas.** `findIbanLine` se generalizó a
     `findPreambleLine(lines, headerLine, label)`: es el mismo mecanismo montado y
     probado en la F12, y duplicarlo casi igual habría dejado dos sitios donde
     arreglar el mismo bug. La etiqueta se normaliza **sin acentos y sin mayúsculas**
     porque el fichero real del humano ya dice `Saldo;…`: exigir minúscula rompería un
     fichero que él da por bueno. Si la etiqueta se repite, gana la **primera**, misma
     regla que el IBAN.
  5. **El número pasa por `parseAmountText`**, el normalizador que este banco ya tiene
     para su columna `Importe`: en el CSV la coma decimal es correcta, y escribir un
     segundo normalizador para el mismo fichero sería garantizar que un día divergen.
  6. **Etiqueta presente + importe ilegible → `unparsedRows`**, con su nº de línea y
     su motivo; ausente o vacía → `null` y no pasa nada. Es la doctrina del parser
     aplicada tal cual: lo que **no está** no es un fallo (la ausencia del IBAN
     tampoco lo es), y lo que **está y no se entiende** no se descarta en silencio
     sino que se reporta con su fila. Rechazar el fichero entero se reserva para lo
     que es propiedad del fichero entero —la codificación (ADR-018) o no tener
     cabecera—, y sería desproporcionado por una línea que el resto del extracto no
     necesita.
- **Alternativas descartadas:** (a) leer la fila del final, descartada por el humano
  (§3); (b) declarar el campo solo en `myinvestor.types.ts`, descartada por §1: lo
  dejaría invisible para el importador, que consume el contrato común; (c) reutilizar
  `balance` a nivel de resultado, descartada por §2.
- **Consecuencia:** `accountBalance` viaja en el volcado JSON y en el resumen de
  `POST /api/parser/myinvestor`, y **no se persiste**: esta feature es parser y
  volcado. El día que la importación quiera usarlo, el dato ya está en el contrato y
  con un nombre que no se confunde con el otro saldo.

### ADR-020: N26 — lector de CSV entrecomillado **dentro** del módulo del banco, preámbulo con `;` en un fichero de comas y concepto **compuesto**

> **Revisado el 2026-10-02 por la feature 52 `remove-var`:** se quita `POST /api/parser/n26` con el recorrido de las
> copias en disco y su volcado. El lector de CSV, el preámbulo con `;` y el concepto
> compuesto siguen igual, sin cambiar una línea de código del parser. Ver ADR-032.

- **Fecha:** 2026-08-17.
- **Estado:** aceptada (feature 18 `n26-statement`).
- **Contexto:** el tercer banco exporta un `.csv` **separado por comas y con los
  campos de texto entrecomillados**, con comas dentro de las comillas
  (`progress/explorations/inventario-bancos-2026-08-17.md` §N26). Es el primer
  fichero del repo que no se puede leer partiendo la línea. Además no trae el IBAN
  de la cuenta (trae el de la contraparte), no trae saldo de ninguna clase y **no
  tiene columna de concepto**.
- **Decisión:**
  1. **El lector de CSV con comillas vive en `src/modules/n26/n26.csv.ts`**, no en
     `lib/`, aunque el algoritmo sea genérico y Revolut vaya a necesitar otro
     igual. La norma no prohíbe compartir «lo difícil», prohíbe compartir **el
     código que lee un formato**: si N26 cambia el entrecomillado, el arreglo tiene
     que caber en su módulo y en su suite. Lo que sí se comparte es lo que no es
     formato: la forma de la salida (ADR-013) y la codificación (ADR-018). El banco
     siguiente copia el patrón, no el módulo.
  2. **Las dos líneas de preámbulo se escriben con `;` también aquí.** Una sola
     forma de escribirlas en todo el proyecto, ya documentada, y la línea nuestra
     se distingue a simple vista de las del banco. Se acepta además la variante con
     la coma del fichero **al leer** —entenderla no cuesta nada y evita un `null`
     silencioso en una línea que el humano da por escrita—, pero la forma
     documentada es una sola. El importe de esa línea admite coma o punto decimal
     porque **la escribe una persona**; la columna de importes del banco se lee
     estricta (punto decimal), porque cualquier tolerancia ahí sería adivinar.
  3. **El concepto se compone: contraparte + referencia libre**, unidas por
     `" - "`, saltando lo que esté vacío y sin repetir la referencia cuando solo
     copia a la contraparte; si no hay ninguna de las dos, el **tipo de apunte**
     del banco. Ningún movimiento sale con concepto vacío y ninguna otra columna
     se convierte en un campo nuevo del contrato: el IBAN de la contraparte, el
     alias de la cuenta, el importe/divisa de origen y el tipo de cambio se quedan
     en el fichero. **Por qué compuesto y no solo la contraparte:** sin la
     referencia, dos transferencias a la misma persona son indistinguibles; **por
     qué no solo la referencia:** viene vacía en casi todas las filas.
  4. **La divisa sale de la cabecera de la columna de importes** (`Amount (EUR)`),
     que la declara una vez, en vez de escribirse `'EUR'` a mano en el código: el
     dato está en el fichero y leerlo de ahí es lo mismo que hacemos con todo lo
     demás.
- **Alternativas descartadas:** (a) subir el lector de CSV a `lib/`, descartada por
  §1; (b) preámbulo con la coma del fichero, descartada por §2 (dos formas del
  mismo dato según el banco); (c) usar solo la contraparte como concepto o
  inventarle campos nuevos al contrato para las seis columnas restantes,
  descartadas por §3.
- **Consecuencia:** `POST /api/parser/n26` y una línea más en el registro de
  `src/app.ts`, que es lo que hace que `POST /api/import` deje de reportar sus
  ficheros como `skipped`. `balance` por línea sigue a `null` y el ADR-013 no se
  toca.

### ADR-021: El IBAN se normaliza y se valida en `src/lib/iban.ts`, una sola vez, y un IBAN que no pasa el mod-97 rechaza el fichero entero

- **Fecha:** 2026-08-18.
- **Estado:** aceptada (feature 21 `iban-normalization`).
- **Contexto:** la prueba real del tercer banco del 2026-08-18
  (`progress/explorations/`, §Pasada 2) midió el fallo: el IBAN se guardaba
  **literal**. `import.service.ts` lo tomaba con un `.trim()` y el esquema del alta
  manual solo exigía `minLength: 1`, así que el mismo IBAN escrito
  `ES91 2100 …` y `ES912100…` producía **dos cuentas distintas, en silencio**, y los
  movimientos del mes se repartían entre las dos. La línea la escribe el humano a
  mano en todo banco que no exporta su IBAN, así que la variación no es hipotética;
  y con un cuarto banco entrando por la misma vía, el coste de arreglarlo después
  crece con cada importación.
- **Decisión:**
  1. **Un solo normalizador+validador, en [`src/lib/iban.ts`](../src/lib/iban.ts).**
     Un IBAN **no es el formato de ningún banco**: es el identificador ISO 13616 de
     una cuenta. Compartirlo no rompe la norma «un parser por banco» por la misma
     razón que no la rompen la codificación (ADR-018) ni la forma de la salida
     (ADR-013). Lo consumen los **tres** parsers (`readPreambleIban`, sobre la línea
     etiquetada que cada uno ya sabía localizar) y el **servicio de cuentas**
     (`requireValidIban`, en `createAccount` y en `findOrCreateAccountFromMetadata`),
     que son las dos únicas puertas por las que un IBAN llega a la base de datos. El
     antiguo `normalizeIban` de `accounts.service.ts` **desaparece**: no se
     reexporta, se mueve, para que no queden dos sitios donde arreglar la regla. Un
     guardián de [`iban.test.ts`](../src/lib/iban.test.ts) falla si aparece un
     segundo normalizador o un segundo mod-97 en `src/`.
  2. **Qué es «un IBAN válido»**, en este orden: no vacío; la forma ISO (dos letras
     de país, dos dígitos de control y a partir de ahí solo letras o dígitos); la
     **longitud que declara su país**; y el **dígito de control mod-97** (ISO 7064
     MOD 97-10), que es la única capa que caza un dígito mal tecleado. La tabla de
     longitudes es **deliberadamente asimétrica**: un país que no está en ella no se
     rechaza por longitud (solo por el rango genérico 15–34) porque una fila
     equivocada o ausente rechazaría un fichero legítimo, que es un fallo peor que
     aceptar el IBAN de un país que aquí no tiene nadie.
  3. **Un IBAN inválido rechaza el FICHERO ENTERO**, con `InvalidIbanError` (código
     estable `INVALID_IBAN`, 422), no una fila en `unparsedRows`. Es la doctrina del
     ADR-018: el IBAN es propiedad del fichero entero —dice a qué cuenta van **todos**
     sus movimientos—, así que importar «el resto» sería importar movimientos sin
     saber de quién son. Sale por el camino de fallo **por archivo**, dentro del 200
     de `POST /api/import`, el fichero **no** se mueve a `procesados/` y se reintenta
     con solo corregir la línea. Ninguna cuenta se crea.
  4. **El motivo va en castellano y nombra el problema**, como los del parser de
     productos: `el iban de la línea 2 no es válido: el dígito de control no cuadra`.
     Lo lee la persona que escribió esa línea, y es la misma frase en las dos puertas
     (la del fichero añade la línea; el alta manual no la tiene). **El IBAN nunca se
     repite en el motivo**: es un número de cuenta y ese texto acaba en la respuesta
     HTTP y en los logs.
  5. **Sin migración de las cuentas guardadas.** Las dos que existen hoy ya están en
     forma canónica (sin espacios y en mayúsculas, comprobado contra la base de datos
     el 2026-08-18) y el normalizador es **idempotente**, así que una migración sería
     un `UPDATE` que no cambia ninguna fila. Justificado por escrito y con test en
     `progress/implementations/iban-normalization.md`. La consecuencia práctica: los
     movimientos ya importados **no se tocan** y no hay que reimportar nada.
- **Alternativas descartadas:** (a) **solo normalizar, sin validar** — la descartó el
  humano el 2026-08-18 en la puerta: normalizar arregla el IBAN bien escrito de dos
  formas, pero un dígito mal tecleado seguiría creando una cuenta con pinta de buena,
  que es la mitad cara del problema; (b) **aceptar `:` como separador del preámbulo**
  — descartada también por él el mismo día: hoy falla y falla con un motivo
  accionable, y prefiere una sola forma documentada (`iban;<IBAN>`) a dos formas
  toleradas; `firstSeparatorIndex` no se toca; (c) **validar en el esquema JSON de la
  ruta** (`pattern`) — JSON Schema no puede calcular un mod-97, así que la regla
  quedaría partida en dos mitades que se contradicen con el tiempo; (d) **arreglar el
  IBAN en la base de datos al vuelo** (buscar por IBAN normalizado y actualizar) —
  innecesario con las dos cuentas limpias y peligroso: escribiría en una fila que el
  usuario no ha pedido tocar.
- **Consecuencia:** un banco nuevo **no** escribe validación de IBAN: llama a
  `readPreambleIban` sobre su línea y ya. `docs/api-contract.md` gana el código
  `INVALID_IBAN`, `docs/conventions.md` §Parsers de banco lo recoge como norma y
  `docs/dar-de-alta-un-banco.md` explica qué pasa si el IBAN se teclea mal.


### ADR-022: El alcance de la regla de codificación — lo que escribe el humano va en UTF-8; lo que emite el banco se lee con la codificación de ESE banco, declarada por su parser y exigida al fichero

- **Fecha:** 2026-08-19.
- **Estado:** aceptada (feature 19 `openbank-statement`, decisión delegada nº 2 del
  `intent`, aprobada por el humano en la puerta el mismo día).
- **Contexto:** Openbank exporta su extracto en **cp1252** y lo declara en su
  `<meta http-equiv="Content-Type" … charset=iso-8859-1 />`. No es un fichero mal
  guardado: es lo que da el banco, todos los meses. La regla del ADR-018 —«el
  fichero se guarda en UTF-8, siempre»— se escribió para el texto que **edita el
  humano**, y aplicada tal cual a este banco rechazaría su fichero cada mes y
  obligaría a una conversión manual mensual, que es justo el tipo de paso que ya
  ha costado dos incidencias a este proyecto (la coma decimal y el cp1252 de
  MyInvestor).
- **Decisión:** acotar la regla por **quién escribe el fichero**, no debilitarla.
  1. **Lo que escribe el humano se guarda en UTF-8** (ADR-018, intacto).
     `decodeUtf8Strict` sigue rechazando un extracto que él guardó en ANSI, con el
     mismo código y el mismo motivo; hay **test de regresión** que lo fija
     (`src/lib/utf8.test.ts`, feature 19, T5).
  2. **Lo que emite un banco se descodifica con la codificación DE ESE BANCO,
     declarada explícitamente en su parser.** Openbank usa `decodeCp1252Strict`
     (`src/lib/cp1252.ts`); MyInvestor y N26 no cambian.
  3. **Las tres prohibiciones del ADR-018 siguen en pie:** nadie adivina la
     codificación, no hay cascada de *fallback* y no se repara ningún fichero.
  4. **El descodificador vive en `lib/`, no en el módulo del banco**, por el mismo
     razonamiento del ADR-018 §3: la codificación no es un formato y no lleva
     dentro conocimiento de ningún banco. El guardián del carácter de sustitución
     se **extrajo** de `utf8.ts` a un export reutilizable
     (`assertNoReplacementCharacter`) en vez de copiarse, y el **motivo y el
     código** los pone quien llama, porque pertenecen a la codificación que se
     estaba leyendo.
  5. **La guardia nueva, que es el núcleo de este ADR: el fichero tiene que
     DECLARAR su codificación.** cp1252 mapea los **256 bytes** (medido en Node
     24: los cinco no asignados salen como su control C1), así que **no puede
     fallar nunca**: un fichero que llegara en UTF-8 se leería como cp1252 y
     produciría mojibake (`Ó` → `Ã“`) **sin un solo byte inválido, sin `U+FFFD` y
     sin ningún error** — el daño exacto del ADR-018, en espejo. Por eso el parser
     lee lo que el propio fichero **afirma** (`<meta>`) y, si no dice
     `iso-8859-1`/`windows-1252`, **rechaza el fichero entero** con
     `UnexpectedEncodingError` (código estable `UNEXPECTED_ENCODING`, 422). Es un
     hecho del fichero, no una heurística sobre sus bytes.
  6. **Código nuevo y no reutilización de `NOT_UTF8`:** ahí el fichero **está mal**
     y el arreglo es volver a guardarlo; aquí el fichero puede estar perfecto y
     simplemente venir en otra codificación, así que decirle al humano «guárdalo
     en UTF-8» sería un consejo equivocado. Dos situaciones, dos códigos, dos
     motivos.
- **Alternativas descartadas:** (a) **que el humano reconvierta el fichero a UTF-8
  cada mes** — descartada por el `intent` («no quiero convertir el archivo a mano
  cada mes») y por el historial de incidencias de los pasos manuales recurrentes;
  (b) **leer siempre cp1252 pase lo que pase, sin exigir la declaración** —
  descartada por el humano en la puerta: nunca falla nada… hasta el mes en que
  entran 200 conceptos con la tilde rota y nadie se entera; (c) **cascada UTF-8 →
  cp1252** — es adivinar la codificación, prohibido por el ADR-018; (d) **aprender
  la codificación de los bytes** (detección estadística) — acierta «casi siempre»,
  que es la peor garantía posible para un dato que va a la base de datos.
- **Consecuencia:** al dar de alta un banco, su parser **declara con qué
  codificación lee**; el descodificador estricto que le toque vive en `lib/` y
  `toString('utf8')` sigue prohibido en todo el proyecto. Dos bancos con dos
  codificaciones distintas es, a partir de hoy, lo normal y no un descuido:
  `docs/conventions.md` §Parsers de banco lo recoge como norma y
  `docs/dar-de-alta-un-banco.md` explica al humano qué le toca a él (nada, salvo
  no volver a guardar el fichero con Excel). `docs/api-contract.md` gana el código
  `UNEXPECTED_ENCODING`.

> **Completado por el ADR-023 (2026-08-19, feature 22), sin cambiar nada de aquí:**
> exigir la declaración resuelve «el fichero no dice en qué codificación viene»,
> pero no «lo dice y miente», que es lo que hace un editor al reabrir el fichero y
> guardarlo. Esa segunda mitad se comprueba contra los bytes, y solo en la dirección
> en que hacerlo es un hecho y no una adivinación.

> **Nota de numeración:** el `design.md` de la feature 19 llamaba a este ADR
> «ADR-020». Ese número lo ocupa la feature 18 y el 021 la feature 21, ambas
> cerradas después de redactarse ese spec: el contenido es el mismo y solo cambia
> el número.

### ADR-023: Declarar una codificación y traer otra se detecta por un hecho comprobable (bytes que son UTF-8 válido multibyte), se rechaza con `UNEXPECTED_ENCODING` y el motivo dice qué hacer

- **Fecha:** 2026-08-19.
- **Estado:** aceptada (feature 22 `encoding-mismatch-guard`, las tres decisiones
  delegadas del `intent`).
- **Contexto:** el mismo día que se cerró la F19, el humano probó su fichero real de
  Openbank. Llegó del banco en **cp1252**, declarando `iso-8859-1`, con 8 caracteres
  acentuados. Lo abrió con **Visual Studio Code** para escribir la línea del IBAN y le
  dio a guardar: el editor lo leyó como UTF-8, convirtió esos 8 bytes en **`U+FFFD`** y
  lo reguardó **en UTF-8**, dejando la declaración `iso-8859-1` **intacta**. Medido
  sobre el fichero resultante: decodifica **limpiamente como UTF-8**, contiene **8
  `U+FFFD`** y ningún otro carácter no-ASCII, y el `<meta>` sigue diciendo
  `iso-8859-1`. El parser hizo lo correcto —leerlo como cp1252, que es lo que el
  fichero afirma—, la cabecera pasó a ser `Fecha Operaci<U+FFFD>n` y el fichero se
  rechazó con `VALIDATION_ERROR`: «no se encuentra la cabecera de la tabla de Openbank:
  el archivo no es un extracto de este banco». **Falló ruidosamente, que está bien, pero
  el mensaje era falso** y mandaba a mirar al sitio equivocado; costó una vuelta entera
  de diagnóstico.
- **Decisión:**
  1. **La señal es un hecho comprobable, no una adivinación** (delegada nº 1). Se
     rechaza el fichero cuando **declara cp1252/iso-8859-1** y sus bytes son **UTF-8
     válido con al menos una secuencia multibyte**. Es una comprobación de
     **consistencia** entre lo que el fichero afirma y lo que sus bytes pueden ser: la
     declaración sigue decidiendo cómo se lee, no se husmea ninguna codificación y no
     hay cascada de *fallbacks* (las tres prohibiciones del ADR-018 y del ADR-022,
     intactas).
     - **Por qué no da falsos positivos:** un cp1252 **con acentos no es UTF-8
       válido**. En cp1252 cada letra acentuada es **un byte** de `0xC0-0xFF`, y UTF-8
       exige que tras un byte así venga uno de continuación `0x80-0xBF` —que en cp1252
       son las comillas tipográficas, las rayas y el euro—. Para un falso positivo
       **todos** los bytes no-ASCII del fichero **entero** tendrían que caer en pares
       así (`Ã` + `“`, y ningún vecino distinto en ninguna parte), que no es español ni
       es lo que imprime un banco. Hay test de fuerza bruta: cada carácter acentuado que
       este banco puede escribir, en tres posiciones de una frase, **nunca** dispara.
     - **El fichero puramente ASCII se deja pasar a propósito:** por debajo de `0x80`
       cp1252 y UTF-8 son **los mismos bytes**, así que no hay dos lecturas que puedan
       diferir y **no hay daño posible** del que proteger. Por eso el criterio no puede
       ser «no tiene acentos, sospechoso».
     - **La dirección contraria no es decidible y no se intenta:** texto UTF-8 leído
       como cp1252 es mojibake **sin un solo byte inválido**, y eso lo cubre la guardia
       de la declaración de la F19, que **no se debilita** (sin `<meta>`, o con una
       codificación que el parser no acepta, se sigue rechazando entero, y esa
       comprobación va **primero**: sin declaración no hay nada que contradecir).
  2. **Dónde vive** (delegada nº 2): en **`src/lib/cp1252.ts`**
     (`detectResaveAsUtf8`), junto al descodificador del que es la otra mitad, y por el
     mismo motivo del ADR-018 §3 y el ADR-022 §4: **la codificación no es un formato**.
     Pero es **opt-in, no herencia**: la llama el parser cuyo banco emite una
     codificación de un solo byte. **Bankinter, MyInvestor y N26 no cambian de
     comportamiento** —los dos de texto siguen con `decodeUtf8Strict`, donde este
     desajuste no existe (declaran UTF-8 y llegan en UTF-8) y donde la forma que aquí se
     rechaza es justo la **correcta**—. Hay un guardián en `architecture.test.ts` que
     comprueba que el único parser que la cablea es el de Openbank, y tests de regresión
     en `src/lib/utf8.test.ts`.
  3. **Se reutiliza `UNEXPECTED_ENCODING` (422), no se crea un código nuevo**
     (delegada nº 3). La familia del fallo es exactamente la que ese código ya nombra
     —«este fichero no llega en la codificación que emite su banco, y lo dice el propio
     fichero»— y la consecuencia es la misma: **se rechaza entero**, no se importa nada
     y no se mueve a `procesados/`. Lo que cambia es el **motivo**, que es lo que lee el
     humano. Un código nuevo obligaría a cada consumidor a aprender un segundo código
     para el mismo remedio, y el ADR-005 reserva el código para la **clase** de error,
     no para su causa concreta. Documentado en `docs/api-contract.md`.
  4. **Dos motivos distintos, porque el remedio no es el mismo:**
     - **reguardado, caracteres intactos** → «vuelve a abrirlo y guárdalo con la
       codificación **Western (Windows-1252)**», nombrada como la escribe un editor;
     - **reguardado y ya con `U+FFFD`** → los acentos **están perdidos**, no se reparan
       y hay que **volver a descargar el fichero del banco**. Los dos empiezan diciendo
       que el fichero **se ha vuelto a guardar en otra codificación** y los dos dicen
       explícitamente que **no** es que el archivo no sea un extracto de este banco.
  5. **No se adivina y no se repara nada.** El fichero reguardado no se «arregla»
     releyéndolo como UTF-8 (podría hacerse, y sería exactamente el *fallback*
     prohibido): con `U+FFFD` dentro los caracteres ya no existen, y sin él seguiría
     siendo un fichero que miente sobre sí mismo.
- **Alternativas descartadas:** (a) **detectar la codificación por estadística** —
  acierta «casi siempre», la peor garantía posible para un dato que va a la base de
  datos (ADR-018); (b) **releer como UTF-8 cuando cp1252 dé mojibake** — es la cascada
  de *fallbacks* prohibida, y además el mojibake no es detectable sin adivinar; (c)
  **código de error nuevo** — ver §3; (d) **mejorar solo el mensaje de «cabecera no
  encontrada»** — el mensaje seguiría siendo el del sitio equivocado y no distinguiría
  un fichero reguardado de un fichero que de verdad no es de este banco.
- **Consecuencia:** el runbook `docs/dar-de-alta-un-banco.md` explica cómo editar el
  fichero **con Visual Studio Code**, que es el editor que el humano usa de verdad
  (reabrir con *Reopen with Encoding* y guardar con *Save with Encoding →
  Western (Windows 1252)*), y advierte de que el guardado por defecto de un editor
  moderno es UTF-8 y **destruye el fichero sin avisar**. Un banco futuro que emita en
  una codificación de un solo byte llama a la misma guardia; uno que emita UTF-8 no la
  necesita.

### ADR-024: Un banco puede entrar SIN parser de lo que emite el banco — Trade Republic entra por `.json` escrito a mano, con un cuadre aritmético que RECHAZA, y sin compartir el tipo de producto con MyInvestor

> **Revisado el 2026-10-02 por la feature 51 `no-real-data-from-db`:** la consecuencia
> que dice que `src/no-real-data.test.ts` no puede vigilar este banco (`unwatchedBanks`)
> y que la suite lo anuncia en cada ejecución queda como historia. Esa lista ya no
> existe: la comparación se hace contra la base de datos y no contra los archivos de
> `var/`, así que lo que este banco guarda en la base se compara como lo de cualquier
> otro (ver la revisión del ADR-017).

> **Revisado el 2026-10-02 por la feature 52 `remove-var`:** Trade Republic deja de tener ruta propia
> (`POST /api/parser/trade-republic`) y volcado. **Sigue en el registro de productos**
> de `src/app.ts`, leyendo solo su `.json`, y sigue fuera del registro de extractos; el
> cuadre aritmético que rechaza no cambia. Ver ADR-032.

- **Fecha:** 2026-08-19.
- **Estado:** aceptada (feature 20 `trade-republic-product-file`; las tres decisiones
  delegadas del `intent` y los seis puntos de la puerta de aprobación, uno de ellos
  cambiado por el humano).
- **Contexto:** el inventario del 2026-08-17
  ([`progress/explorations/inventario-bancos-2026-08-17.md`](../progress/explorations/inventario-bancos-2026-08-17.md)
  §Trade Republic) midió el `.pdf` de este banco: el texto se extrae, pero **la tabla no
  sobrevive a la extracción** —las descripciones se desalinean de su fila—, así que
  reconstruirla exige agrupar por coordenadas. Es el parser más caro de los pendientes y
  el banco con **menos apuntes**: uno o dos al mes, todos abonos de intereses sobre una
  cuenta que el humano dejó con saldo. Su decisión, dictada el 2026-08-17: «lo que puedo
  hacer es un json al igual que hice con las inversiones de myinvestor».
- **Decisión:**
  1. **Este banco entra sin parser del fichero del banco.** Tiene su módulo
     [`src/modules/trade-republic/`](../src/modules/trade-republic/trade-republic.product.parser.ts),
     su ruta `POST /api/parser/trade-republic` y sus guardianes, como cualquier otro;
     lo que **no** tiene es código que lea el `.pdf`. Ese `.pdf` **sigue bajando cada
     mes** a la misma carpeta y se lista como **`ignored`, nunca como fallo**: si fuera
     un fallo, habría un error rojo mensual por un fichero que hace bien en estar ahí.
     La norma «un parser por banco» no se rompe; se precisa: lo que no compensa leer,
     **no se lee**, y queda escrito qué lo revierte.
  2. **Es PROVISIONAL, y está escrito en los dos sitios donde se mira:** la referencia
     del formato ([`docs/trade-republic-product-files.md`](./trade-republic-product-files.md),
     que el humano ve cada mes) y `docs/roadmap.md` §E4 (donde se decide qué se hace
     después). Lo revierte **el día que esa cuenta tenga movimientos de verdad**.
  3. **Los campos de una cuenta remunerada, que no es ninguno de los cuatro tipos del
     ADR-016.** Nueve obligatorios: `type` (único valor `savings_account`), `name`,
     `date`, `openedAt`, `openingBalance`, `moneyIn`, `moneyOut`, `interest` y
     `balance`; opcionales `currency` (def. `EUR`), `closedAt` y las claves `_`.
     Descartados con razón: el **IBAN** (es el único banco que lo da solo, pero sin base
     de datos no hay quien lo lea: se añade el día de la importación) y la **TAE** (no
     está en el extracto y con los cinco importes se calcula sola).
  4. **El fichero se comprueba a sí mismo, y el descuadre RECHAZA.**
     `openingBalance + moneyIn − moneyOut + interest = balance`. Es la decisión del
     humano en la puerta del 2026-08-19, en su variante dura y frente a la blanda
     («avisar y dejarlo pasar»): un aviso dentro de un `products.json` que no se lee
     cada mes no impide que el dato malo entre, y entonces los tres campos nuevos serían
     solo tres campos más que teclear. **Es lo que convierte un formato escrito a mano en
     algo con red:** en un extracto la consistencia la garantiza el banco; aquí no la
     garantiza nadie.
     - **Se compara en céntimos enteros** (`Math.round(v * 100)`), no en `number`:
       `0.1 + 0.2 !== 0.3` y sumar cinco importes en euros deja restos de `1e-13` que
       rechazarían meses buenos.
     - **Tolerancia de 1 céntimo, ni más ni menos:** los cinco importes ya vienen
       redondeados al céntimo por el banco, así que ese margen perdona **su** redondeo;
       más dejaría pasar erratas y menos rechazaría el redondeo del propio banco.
     - **`moneyIn` excluye los intereses**, que van aparte en `interest`: si fueran
       dentro, un mes cuyo único movimiento es el abono los contaría dos veces.
     - **No se evalúa** si falta alguno de los cinco importes o alguno es inválido: ese
       fichero ya se rechaza por campo ausente o valor inválido, y un descuadre
       calculado sobre datos incompletos mandaría a buscar un error de importes donde
       solo hay un campo sin escribir. Es la **última** comprobación del parser.
     - **No calcula nada:** los céntimos son locales a la comprobación y cada importe
       sale **tal y como se escribió** (doctrina del ADR-016).
  5. **La FORMA de la salida se copia; el TIPO no se comparte.** Vocabulario, reglas de
     escritura, motivo acumulado por fichero y **un `products.json` por año** son los
     mismos que en el ADR-016, a propósito. Pero `ParsedProduct` **no** se mueve a
     `src/lib/`: lleva `valuation` y `depositTerms`, que una cuenta remunerada no tiene,
     y compartirlo obligaría a una tercera rama nullable y a un quinto
     `InvestmentProductType` **que MyInvestor no podría emitir jamás** — el mismo error
     que el ADR-013 rechazó con `providesBalance`. Además `ParsedProduct` no es un
     contrato: nació dentro del módulo de MyInvestor, con **un solo** productor.
     [`trade-republic.types.ts`](../src/modules/trade-republic/trade-republic.types.ts)
     declara lo suyo, como hicieron Bankinter, N26 y Openbank.
  6. **Guardianes, no promesas.** `src/architecture.test.ts` añade este módulo a la
     lista del árbol, lo mete en `bankModules` (imports permitidos `./`,
     `../../errors/`, `../../lib/`; único importador externo `app.ts`; ningún módulo de
     banco nombra a otro) y comprueba que **no contiene ninguna referencia a `prisma`**.
     Y `trade-republic.docs.test.ts` vigila el documento: **todos** los valores de la
     plantilla publicada son marcadores `<…>`, y esa plantilla es **la misma** que el
     test del parser copia tal cual para comprobar que sale rechazada.
  7. **Marcadores con dientes.** La plantilla lleva `<…>` en **todos** sus valores
     (lección del 2026-08-15: un fichero se subió con los valores del ejemplo y
     sobrevivió a una revisión humana). Los marcadores de los importes van **entre
     comillas** para que la plantilla entera sea JSON válido y el parser pueda nombrar
     **todos** los campos sin sustituir en vez de morir en el primer error de sintaxis.
     Y el parser reconoce un valor con forma de marcador **explícitamente**: sin eso,
     `name` —donde un marcador es una cadena perfectamente válida— habría entrado como
     nombre de la cuenta, que es justo el accidente que los marcadores evitan.
- **Consecuencias:**
  - `docs/conventions.md` §Parsers de banco gana la excepción, acotada y con su caso.
  - `docs/roadmap.md` §E4 pasa a **5 de 6 bancos**; solo queda Revolut, aparcado.
  - **El guardián de datos reales sigue sin poder vigilar este banco**
    (`unwatchedBanks` en `src/no-real-data.test.ts`): su `.pdf` es binario ilegible y
    **no habrá volcado suyo**, porque esta decisión es justo que no se parsee. Esa
    entrada se borra el día que el `.json` aterrice en `var/drive-read/trade-republic/`,
    y hasta entonces la suite **lo dice en voz alta en cada ejecución**.
  - **Cuando un TERCER banco entre por `.json` escrito a mano, esta decisión se
    revisa**: ahí sí habrá tres productores y el contrato común de producto tendrá que
    salir a `src/lib/` con su ADR y su guardián, igual que hizo el ADR-013 con los
    extractos al llegar el segundo banco.

> **Nota de numeración:** el `design.md` y el `tasks.md` de esta feature llamaban a este
> ADR «ADR-019». Ese número lo ocupa la feature 16 y los 020-023 las features 18, 21, 22
> y 19, todas cerradas después de redactarse ese spec: el contenido es el mismo y solo
> cambia el número.

### ADR-025: `procesados/` deja de ser una puerta de un solo sentido — reimportación desde la copia local en `POST /api/import/local`, sin Drive, y un archivo sin movimientos ni se cuenta como importado ni se mueve

> **Revisado el 2026-10-02 por la feature 52 `remove-var`:** se quita la **reimportación desde la copia local**
> (`POST /api/import/local`), el error `LOCAL_COPY_NOT_FOUND` y la copia misma: para
> volver a importar un archivo que ya está en `procesados/`, el humano lo devuelve a
> mano a la carpeta del año en Drive. **Sigue vigente la otra mitad de este ADR:** un
> archivo sin movimientos ni se cuenta como importado ni se mueve. Por eso este ADR se
> revisa y no queda superado. Ver ADR-032.

- **Fecha:** 2026-08-20.
- **Estado:** aceptada (feature 25 `reimport-from-local-copy`).
- **Contexto:** los 39 movimientos de Bankinter no estaban en la base de datos con la
  suite en verde. El diagnóstico
  ([`progress/explorations/diagnostico-bankinter-sin-persistir-2026-08-20.md`](../progress/explorations/diagnostico-bankinter-sin-persistir-2026-08-20.md))
  encontró dos cosas distintas:
  1. **Un artefacto histórico.** El 2026-08-04 la ruta de ingesta de la F5 movía el
     archivo a `procesados/` **antes de que existieran el modelo de datos y el
     importador**. Ese comportamiento murió en la F12, pero el archivo ya estaba fuera:
     `listPendingFiles` solo mira los hijos directos de la carpeta del año, y **ningún
     endpoint sabía leer `procesados/`**. Se rescató a mano, moviendo el archivo en Drive.
  2. **Un agujero todavía vivo** (§1.4 del diagnóstico): `persistMovements` devuelve
     `{ imported: 0, duplicates: 0 }` con `rows` vacío y `importFile` seguía adelante,
     **movía el archivo y lo reportaba como `imported`**. Un parser que un día devuelva
     cero movimientos en silencio repite la historia, esta vez sin histórico que la explique.
- **Decisión:**
  1. **Una segunda vía de entrada, no un parámetro de la que hay.**
     `POST /api/import/local` en el mismo módulo, con cuerpo **opcional**
     `{ bank?, year?, name? }`. La importación de cada mes (`POST /api/import`) no cambia
     ni en contrato ni en comportamiento: son dos operaciones con **garantías
     distintas** (una mueve lo que guarda, la otra no mueve nunca) y meterlas en la misma
     ruta obligaba a leer una bandera para saber si tu Drive se toca o no.
  2. **El origen es la copia local, no `procesados/`.** `var/drive-read/<banco>/<año>/`
     ya guarda el mismo contenido que se descargó. Eso deja la vía **sin cliente de
     Drive**: no descarga, no lista, no mueve y no borra — lo pidió el humano con esas
     palabras y hay un guardián en `src/architecture.test.ts` que lo comprueba leyendo el
     archivo, no fiándose del informe. Alternativa descartada: leer `procesados/` por API
     (opción (c) del diagnóstico), que reintroduce en el importador la idea de «volver a
     mirar lo ya procesado» que la F12 quitó, y necesita red para funcionar.
  3. **El archivo se identifica por su RUTA** (carpeta de banco + año + nombre), porque
     en disco no hay id y el nombre solo es único dentro de su año. Cada parte es
     opcional y estrecha el recorrido; sin ninguna, recorre todas las copias — no mueve
     nada y el índice parcial descarta lo ya guardado, **con la salvedad del `daySequence`
     de la consecuencia de abajo**.
  4. **Una copia que no está se responde por su nombre:** `LOCAL_COPY_NOT_FOUND` (404),
     diciendo qué falta, qué sí hay ahí y dónde viven las copias. **Nunca** un 200 con
     cero archivos: es la lección de la F22 —un mensaje que manda a mirar donde no es
     cuesta una vuelta entera— y aquí «no hay nada que importar» y «lo que pides no está»
     son respuestas distintas.
  5. **«Cero movimientos» son tres casos y solo dos retienen el archivo.** Ninguna línea
     y nada sin leer → `EMPTY_STATEMENT`; líneas que **ninguna** se pudo interpretar →
     `ALL_ROWS_UNPARSED` (otro código: un archivo lleno e ilegible es un formato que ha
     cambiado, no un mes sin actividad); **todas duplicadas** → `imported: 0,
     duplicates: n` y **sí se mueve**, porque todas sus filas están en la base de datos.
     Dicho como regla: **un archivo llega a `procesados/` solo si al menos una de sus
     filas está guardada, ahora o de antes.** La comprobación va **antes** de resolver la
     cuenta, así que un archivo vacío tampoco crea cuentas.
  6. **El núcleo se extrae, no se duplica.** `importStatement()` (parsear → resolver
     cuenta → mapear → guardar) lo comparten las dos vías; lo único que las distingue es
     Drive. Así «qué significa un archivo» se decide en un solo sitio.
- **Alternativas descartadas:**
  - **Una bandera en `POST /api/import`:** una sola ruta, pero la garantía «esto no toca
    tu Drive» pasaría a depender de un campo del cuerpo.
  - **Escribir los movimientos a mano en la base de datos** (opción (d) del diagnóstico):
    se salta el mapeo, el IBAN validado y el `daySequence`.
  - **Reportar el archivo de cero movimientos como `skipped`:** `skipped` significa hoy
    «nadie sabe leer esto» y no lleva error; el caso que se quiere tapar necesita
    justamente un motivo que obligue a mirar.
- **Consecuencias:**
  - **Sin dependencias nuevas, sin migración y sin tocar un dato**: el índice parcial de
    la ADR-011 ya hacía idempotente la reimportación.
  - **Cambio de comportamiento acotado:** un archivo que hoy parsea a cero movimientos
    pasa de `imported` + movido a `failed` + no movido. Es el objetivo de la feature.
  - **La copia local pasa a ser parte del mecanismo de recuperación**, no solo un volcado
    para inspeccionar. Sigue gitignoreada, y su límite conocido de la F5 (dos pendientes
    homónimos se pisan) es ahora también un límite de la reimportación.
  - **Sigue sin haber vuelta atrás desde `procesados/` sin copia local**: si el archivo
    nunca se descargó en esta máquina, la respuesta es un 404 que lo dice, y el camino es
    el de siempre (moverlo en Drive).
  - **La idempotencia tiene una condición, y hay que decirla en voz alta: el parser tiene
    que ser el mismo con el que se importó el archivo.** El índice parcial distingue dos
    líneas del mismo día por su `daySequence`, que **se recalcula al parsear** y numera
    solo las filas interpretadas (límite vivo heredado del ADR-013/ADR-015). Si el parser
    antiguo dejaba una fila sin leer y el de hoy la lee, ese día se renumera y sus filas
    entran **como movimientos nuevos**: mismo importe, mismo concepto, `daySequence`
    distinto. Reproducido en la revisión de esta feature: 4 filas para 3 movimientos
    reales. Esta vía **no crea** el defecto, pero lo pone a una llamada sin cuerpo de
    distancia y justo sobre su caso de uso —copias antiguas, importadas con parsers
    anteriores a la F19 y la F22—, y el humano pidió expresamente que la reimportación no
    fuera «una forma fácil de duplicarme los movimientos». Por eso **la recomendación
    escrita en el contrato es pedir el archivo concreto con `{ bank, year, name }` y mirar
    el recuento**, no la llamada sin cuerpo. Arreglarlo de raíz (que la clave de dedup no
    dependa de una posición recalculable) es otra feature, con su migración.

### ADR-026: La cuenta remunerada entra como `InvestmentProductType` nuevo con su propia serie (`SavingsSnapshot`), el importador gana un SEGUNDO registro y `var/parsed/` pasa a ser el ENSAYO

> **Revisado el 2026-10-02 por la feature 53 `product-file-collision`:** dentro de una misma importación el segundo
> archivo del mismo producto y fecha se rechaza en vez de sustituir; entre
> importaciones sigue sustituyendo. Ver ADR-033.

> **Revisado el 2026-10-02 por la feature 52 `remove-var`:** la decisión 10 (`var/parsed/` como sitio donde mirar lo
> que entiende un parser sin guardar nada, el final del título) desaparece con las
> rutas `POST /api/parser/<banco>`. Para eso hay ahora un comando de terminal,
> `pnpm run parse-file <banco> <ruta-del-archivo>`. El resto (el tipo
> `savings_account`, `SavingsSnapshot` y el segundo registro del importador) sigue
> vigente. Ver ADR-032.

- **Fecha:** 2026-08-20
- **Estado:** aceptada (implementada en la feature #26; las 6 decisiones 🔴 se
  aprobaron en la puerta **tal y como venían recomendadas**)
- **Contexto:** desde la feature 20 el humano escribe a mano un `.json` al mes con
  la foto de su cuenta remunerada de Trade Republic, y el archivo **moría en un
  volcado**: `POST /api/parser/trade-republic` lo parseaba, comprobaba el cuadre de
  los cinco importes y lo escribía en `var/parsed/`. Nada llegaba a la base de
  datos, y `InvestmentProduct` / `Valuation` seguían **sin un solo escritor** desde
  la feature 9. Lo que el humano pidió: «después de subir el `.json` de un mes, mi
  cuenta remunerada está en la base de datos con su saldo y sus intereses», sin
  perder el cuadre y sin tocar sus 4 cuentas ni sus 455 movimientos.
- **Decisión:**
  1. **Quinto valor del enum, `savings_account`**, por migración **aditiva**. *No*
     se reutiliza `deposit`: un depósito tiene vencimiento e interés pactado de
     antemano y una cuenta remunerada no tiene ni lo uno ni lo otro, así que
     reutilizarlo **mentiría** sobre lo que es el producto.
  2. **Tabla propia `SavingsSnapshot`**, gemela de `Valuation` en oficio (una fila
     por producto y fecha, recarga por UPSERT, nada se calcula) y distinta en
     contenido: `openingBalance`, `moneyIn`, `moneyOut`, `interest` y `balance`,
     los cinco `Decimal(10,2)` **NOT NULL**, con `@@unique([productId, date])`.
     *Alternativas descartadas:* mapear los cinco sobre las columnas de `Valuation`
     (perdería **tres de los cinco** y haría imposible re-comprobar el cuadre desde
     la base, además de contaminar cualquier vista futura de patrimonio sumando
     `invested` de una cuenta que no invierte) y ensanchar `Valuation` con cinco
     columnas nullable aflojando `invested`/`marketValue` (debilita dos NOT NULL
     vivos y deja diez columnas siempre nulas).
     **Son NOT NULL porque el parser los exige los cinco:** un archivo al que le
     falte uno **no llega** a la tabla, así que no hay camino que produzca un hueco.
  3. **Un solo escritor:** `persistSavingsSnapshot` en
     `modules/investments/investments.service.ts`, con los **dos upserts**
     —producto sobre `(bank, name)`, foto sobre `(productId, date)`— dentro de
     **un `prisma.$transaction`**. Ningún otro archivo de `src/` menciona
     `investmentProduct.` ni `savingsSnapshot.` del cliente Prisma (guardián).
  4. **La regla «un fondo no tiene foto de ahorro» la vigila el SERVICIO, no un
     `CHECK`**, exactamente como ADR-012 decisión 9 hizo con «un depósito no tiene
     valoraciones»: un `CHECK` no puede mirar otra tabla y rompería el cero SQL
     crudo. En la práctica, un producto que ya existe con **otro tipo** hace que el
     archivo se **rechace**, no que el producto se convierta en silencio.
  5. **El importador gana un SEGUNDO registro**, `productParsers`, construido en
     `src/app.ts` como el de extractos. El orden de consulta es fijo —extractos,
     después productos— y un guardián comprueba que **ningún banco declara la misma
     extensión en los dos**, que es lo que hace que el orden no pueda morder nunca.
     *Alternativas descartadas:* una ruta aparte (dos botones al mes para el humano,
     y duplicar el recorrido de Drive, el movimiento a `procesados/` y el informe) y
     un `kind: 'statement' | 'product'` en el mismo registro (obligaría a discriminar
     una unión en **cada** uso, la misma rama nullable que ADR-013 rechazó con
     `providesBalance`; dos registros la resuelven **una** vez, donde se elige).
  6. **Un archivo que un registro no lee, y el otro tampoco, sigue siendo
     `skipped` con el motivo del registro de EXTRACTOS**, tal cual antes de esta
     feature: es el contrato que los otros cuatro bancos ya tenían y cambiarlo sería
     un breaking change silencioso. 📌 Consecuencia conocida: el `.pdf` de Trade
     Republic sigue diciendo «no hay parser para el banco trade-republic», que es
     **falso** —parser hay, lo que no hay es parser **de su extracto**—. Defecto
     conocido, **fuera de alcance** a propósito, necesita su propia feature.
  7. **La validación entera del parser ocurre ANTES de abrir la transacción**, el
     cuadre de los cinco importes incluido. Es lo que hace comprobable que un
     archivo que no cuadra **no deja rastro**: ni producto, ni foto, ni movimiento a
     `procesados/`, y el motivo íntegro viaja en `error.message` con
     `movedToProcessed: false`.
  8. **Idempotencia sin renumeraciones.** Ni `(bank, name)` ni `(productId, date)`
     llevan un contador, una posición o un autoincremento: el `name` y la `date` los
     escribe el humano y no los genera nadie. Por eso el aviso de la F25 («una
     idempotencia que depende de algo que se renumera no es idempotencia», por
     `Movement.daySequence`) **no aplica aquí**. Mismo mes → sobrescribe; mes
     siguiente → una fila más.
  9. **El informe por archivo dice si el producto se creó o se actualizó y si la
     foto es nueva o se ha pisado.** Sin eso el humano no podría distinguir «se ha
     guardado» de «se ha vuelto a guardar lo mismo», que es justo lo que le prometen
     las dos frases anteriores. El `created` se deduce con un `findUnique` **dentro
     de la misma transacción**, no comparando `createdAt` con `updatedAt`: lo segundo
     depende de la resolución del reloj.
  10. **`var/parsed/` sigue existiendo y cambia de oficio:** deja de ser la base de
      datos falsa y pasa a ser el **ensayo** — ver qué ha entendido el sistema de un
      archivo **sin escribir nada**. `POST /api/parser/trade-republic` no se toca, no
      persiste y sigue escribiendo su `products.json` por año. *Alternativa
      descartada:* borrarlo, que le quitaría la única forma de revisar un archivo
      antes de que entre.
  11. **El módulo del banco sigue sin base de datos** (ADR-024 y su guardián siguen
      verdes): solo **exporta** el paso que ya tenía, `parseTradeRepublicProductFile`
      (bytes → cuenta, `ValidationError` con el motivo íntegro). Quien escribe es el
      módulo de inversiones; el banco solo lee su formato.
- **Consecuencias:**
  - **La plantilla del humano NO cambia**, IBAN incluido (decisión 🔴 3): un producto
    no tiene IBAN, y el IBAN solo sirve para enganchar movimientos a una cuenta
    corriente. Si lo quiere tener escrito, `"_iban"` ya se ignora sin molestar.
  - **Cambiar el `name` en el archivo crea OTRA cuenta** y deja la serie anterior
    colgando del nombre viejo. Límite heredado de la clave natural de ADR-012, no se
    arregla aquí. Por eso el humano corrigió su errata **antes** de la primera
    importación, cuando no costaba nada: es un dato suyo y **no aparece en ningún
    fixture ni constante** (ADR-017).
  - **Los 5 `.json` de MyInvestor siguen fuera**, con «extensión no soportada por el
    parser de myinvestor». Entran en una feature hermana que solo tiene que añadir un
    adaptador y un segundo upsert: **la vía se construye una vez y se usa dos**.
  - **Todavía no hay ninguna consulta** que enseñe esos datos: escribirlos es esta
    feature, leerlos es la siguiente. Y la cuenta remunerada **sigue sin aparecer en
    los totales de gasto e ingreso**, igual que el resto de productos de inversión.

### ADR-027: La suite corre contra una base DESECHABLE por worker, clonada de una plantilla migrada, y dos guardianes la ponen roja si toca la base del humano o deja una fila

> **Revisado el 2026-10-02 por la feature 51 `no-real-data-from-db`:**
> `vitest.global-setup.ts`, además de la foto de antes y después, **lee** de la base del
> humano los valores de las columnas con las que compara `src/no-real-data.test.ts` y se
> los entrega a los tests con `provide`. Lo hace por una conexión abierta con
> `default_transaction_read_only=on`, por la que PostgreSQL rechaza cualquier escritura
> (`withReadOnlyClient` en `src/lib/test-real-data.ts`). Sigue siendo el único archivo de
> la suite que abre esa base: ningún test la abre. Por qué: la comparación del ADR-017
> necesita esos valores, y que el test abriera él la base rompía esta decisión.
>
> **Revisado el 2026-11-04 (mantenimiento, sin feature): una sola ejecución de la suite
> a la vez contra el mismo PostgreSQL.** El nombre de cada base de worker sale solo de
> `VITEST_POOL_ID`, que empieza en 1 en cada proceso vitest, así que dos procesos
> lanzados a la vez usaban las mismas `gastos_test_1..8`: el `globalSetup` de uno
> reclonaba la base del otro y cada uno veía filas que no había creado (reproducido en
> `progress/explorations/init-intermitente-2026-11-04.md`). Desde hoy
> `vitest.global-setup.ts`, **antes de tocar ninguna base**, toma un bloqueo consultivo
> de PostgreSQL con `pg_try_advisory_lock` (`lockTestSuite` en `src/lib/test-db.ts`) por
> una conexión a la base de mantenimiento `postgres` que queda abierta hasta el
> teardown, que suelta el bloqueo y la cierra. Si otro proceso ya lo tiene, la ejecución
> falla en el acto con «Ya hay otra ejecución de la suite de tests en marcha contra ese
> PostgreSQL (…). Hay que esperar a que acabe…». Por qué en `postgres`: un bloqueo
> consultivo solo choca con la misma clave tomada **en la misma base**, así que todas las
> ejecuciones tienen que usar una que exista siempre, que la suite no borre nunca (las
> de worker se borran y reclonan, y eso cortaría la conexión) y que no sea la del humano.
> Si un proceso muere a mitad, PostgreSQL suelta el bloqueo al cerrarse su conexión.
> *Alternativa descartada:* nombrar las bases con algo propio de cada proceso; serían 8
> `DROP DATABASE` más por pasada (cada uno fuerza un checkpoint) y quedarían bases
> sueltas si una pasada se mata a mitad. Ejecutar la suite varias veces **seguidas**
> (como hace `./init.sh --checks`) sigue funcionando: cada una suelta el bloqueo al
> acabar.

- **Fecha:** 2026-08-20
- **Estado:** aceptada (implementada en la feature #27)
- **Contexto:** hasta hoy `pnpm test` corría contra **la base del humano** (`gastos`,
  la de `.env`). El 2026-08-20 se comprobó qué había dejado ahí una sola tarde de
  pasadas de test: **15 cuentas, 5 movimientos y 140 productos de inversión**
  sintéticos, añadidos a sus 4 cuentas y sus 455 movimientos. Se limpió a mano, con
  copia previa. Y no era solo suciedad: la review de la F26 ejecutó `./init.sh`
  **13 veces y falló 4**, siempre con un **500 en `GET /api/movements`**
  (`movements.test.ts:281`, `import.routes.test.ts:164`, la familia del flake
  fichado en `movements.test.ts:318`). La causa es la misma raíz: **varios archivos
  de test escribiendo y borrando a la vez en la misma base**. El listado incluye
  `account` —una relación obligatoria—, así que si otro archivo borra su cuenta
  entre la lectura de los movimientos y la de las cuentas, Prisma no puede componer
  la fila y la petición se cae con un 500. Con más filas en la base, más ancha es la
  ventana: por eso le pasaba a él y no en una base vacía (reproducido: sembrando 455
  movimientos en una base de test compartida, 2 rojos en 14 pasadas).
- **Decisión:**
  1. **Base aparte, no «limpiar mejor».** Cada worker de vitest corre contra su
     propia base desechable `gastos_test_<poolId>`, en el **mismo** contenedor de
     PostgreSQL. Los tests siguen siendo de integración contra un PostgreSQL de
     verdad (nada se sustituye por simulaciones): lo que cambia es **qué** base, no
     **contra qué**. *Alternativa descartada:* apretar la limpieza de cada test.
     La limpieza ya existía y ya funcionaba **cuando la suite iba en verde** —
     comprobado: una pasada verde no dejaba ni una fila—; falla exactamente el día
     que un test **se cae a la mitad** y su `afterEach` no llega a correr, que es el
     día que más basura genera. Una regla que se cae sola cuando peor viene no es
     una garantía.
  2. **Una base POR WORKER, no una sola compartida.** Vitest ejecuta los archivos en
     paralelo pero **uno cada vez dentro de un worker**: una base por worker deja la
     concurrencia entre archivos en cero sin serializar la suite, y con ella
     desaparece la carrera del 500. Una sola base de test compartida habría quitado
     la basura pero **no el flake**.
  3. **Clonadas de una plantilla migrada, no migradas una a una.**
     `gastos_test_template` se crea y se migra con `prisma migrate deploy` **solo
     cuando su historial no coincide** con `prisma/migrations/` (~1,7 s, y solo ese
     día); las bases de worker salen de `CREATE DATABASE … TEMPLATE`, que cuesta
     ~50 ms. Una base que ya está limpia y al día **no se vuelve a clonar**.
  4. **Guardián 1 — la fila que se queda:** después de **cada archivo de test**, un
     `afterAll` global cuenta las filas de su base y **pone el archivo en rojo**
     nombrando tabla y cantidad, y la vacía para que el siguiente archivo no herede
     el estropicio. Demostrado con un test que deja una fila a propósito.
  5. **Guardián 2 — la base del humano:** el `globalSetup` hace una foto **de solo
     lectura** de `gastos` antes de la suite y la compara al terminar. Si cambia
     algo, la pasada termina en **rojo** con la diferencia dicha en claro. La foto
     lleva los recuentos **y el último valor de cada secuencia**, así que caza
     incluso el test que inserta y borra después: «no toques mi base» es también
     eso.
  6. **Nada escribe en una base que no se llame `gastos_test_*`.** Toda función que
     escribe pasa antes por `assertTestDatabase`, así que un `.env` equivocado o una
     línea copiada no pueden truncar `gastos`. **De su base no se borra nunca nada**:
     el único código que la abre hace `select`.
  7. **La fontanería vive en [`src/lib/test-db.ts`](../src/lib/test-db.ts)** (tipada
     por `tsc`, con sus tests) y el pegamento de vitest en la raíz
     (`vitest.setup.ts`, `vitest.global-setup.ts`), que es quien lee el entorno:
     `src/config/env.ts` sigue siendo el único archivo de `src/` que toca
     `process.env`.
- **Consecuencias:**
  - **Al humano no le cuesta ningún paso nuevo.** Sigue siendo `docker compose up -d`
    y `pnpm test` / `./init.sh`; las bases de prueba se crean solas la primera vez.
    **`init.sh` no cambia.**
  - **La suite pasa de ~6,1 s a ~7,4 s** (~+1,3 s, de los cuales ~0,4 s son los
    tests nuevos de esta feature). La primera pasada tras un clon nuevo cuesta ~2 s
    más, por la plantilla.
  - **`maxWorkers` queda fijado** en `vitest.config.ts` al mismo número de bases que
    se preparan (`availableParallelism − 1`, tope 8). Pasar `--maxWorkers` a mano
    falla con un mensaje que lo explica, en vez de que dos workers compartan base en
    silencio.
  - **Los tests siguen limpiando lo que crean** y siguen usando datos únicos: la
    base desechable es una red, no un permiso para ensuciar. Lo obliga el guardián 1.
  - **Lo que NO cubre:** si él está importando algo mientras corre la suite, el
    guardián 2 verá cambiar su base y la pondrá en rojo. El mensaje lo dice como
    primera hipótesis para que no se busque un bug donde no lo hay.

### ADR-028: El saldo real de una cuenta sale de un ANCLA guardada como hecho (importe + fecha) más lo posterior a ella; el archivo sigue mandando y la F19 se revierte sin derogar el ADR-013

- **Fecha:** 2026-08-25
- **Estado:** aceptada (implementada en la feature #31 `real-account-balance`, SDD)
- **Contexto:** el `balance` de una cuenta tenía **dos caminos** (ADR-011): el
  `balanceAfter` del movimiento más reciente, y —solo si ningún movimiento traía
  saldo— una suma desde `initialBalance`. Las dos ramas fallaban en producción por
  motivos distintos y a la vez:
  - En una cuenta cuyo extracto trae saldo por línea, el saldo quedaba **congelado
    en la fecha del extracto**: un movimiento importado después, de una fecha
    posterior, no lo movía. Comprobado el 2026-08-25 sobre la base del humano: una
    cuenta parada a finales de julio y otra que llegaba a finales de agosto, cada
    una diciendo un número de un día distinto.
  - En una cuenta cuyo extracto **no** trae saldo por línea (MyInvestor, N26), el
    saldo era una **variación desde cero**, no un saldo: `initialBalance` valía `0`
    y nadie lo había puesto nunca. El dato existía —el humano escribe la línea
    `saldo;<importe>` en el preámbulo desde la feature 16— pero el importador lo
    **tiraba**.
  - Y Openbank, el único banco que reporta el saldo tras cada línea, lo **leía y lo
    descartaba** por la decisión de producto de la F19 (2026-08-17).
- **Decisión:**
  1. **El ancla se guarda como HECHO: importe + fecha, no un saldo de partida
     despejado.** Tres columnas nullable nuevas en `Account` —`balanceAnchor`,
     `balanceAnchorDate` y `balanceAnchorDaySequence`— con un `CHECK` que obliga a
     que importe y fecha sean ambos `NULL` o ambos no `NULL`. El importador las
     escribe **una sola vez por cuenta**, del `accountBalance` del preámbulo o, si
     el archivo no lo trae, del saldo de su línea más reciente; un extracto
     posterior **no** las reescribe (la condición viaja en el `WHERE`, no en un
     `if`). *Alternativa descartada:* guardar en `initialBalance` el saldo de
     partida ya **despejado** (ancla − neto hasta su fecha). Es más fácil de leer,
     pero solo es correcto si todos los movimientos anteriores al ancla ya están
     dentro: importar después un mes antiguo lo estropea **en silencio**, que es
     exactamente lo que el humano marcó como su preocupación. Con el ancla fechada
     eso no puede pasar, porque un movimiento anterior al ancla ya estaba contenido
     en su importe. *Alternativa descartada 2:* un booleano `isAnchored` junto a
     `initialBalance` — distingue «anclada» de «vale 0», pero no da la fecha, así
     que no resuelve el orden de importación.
  2. **Una sola fórmula, y la precedencia del archivo NO cambia:**

     ```
     balance = importe(punto de anclaje efectivo) + neto(movimientos posteriores)
     ```

     El **punto de anclaje efectivo** es el más reciente, por
     `(bookingDate, daySequence)`, entre el ancla guardada y el movimiento más
     reciente que trae `balanceAfter`; en **empate exacto gana el ancla**, porque
     sale del preámbulo, que es el saldo de la CUENTA y manda sobre el de una
     línea. Donde el archivo trae saldo, el número que se ve **sigue siendo el del
     archivo**: ese movimiento normalmente *es* el punto de anclaje. Lo que
     desaparece es que la suma fuera un ***fallback***: ahora corre siempre, desde
     el ancla en vez de desde cero, así que lo posterior al extracto **sí** mueve
     el saldo y lo anterior al ancla **no**. Ejemplo (importes inventados): ancla
     de `5.000,00 €` a 31-07 y dos movimientos posteriores, `+300,50` y `−100,25`
     → `5.200,25 €`; un gasto de `200,00` del 30-07 no cambia nada. Sin ancla y sin
     un solo `balanceAfter` —una cuenta creada a mano que nunca vio un extracto— se
     suma sobre `initialBalance`, **exactamente como antes**: ese es hoy el único
     papel de `initialBalance`.
  3. **La comparación de recencia es UNA (`isAfter`).** El punto de anclaje y el
     filtro de «lo posterior» no pueden juzgar distinto, así que `byMostRecent` se
     reescribió encima de ella y la consulta SQL solo hace un prefiltro grueso
     (`bookingDate >= la del punto`): el corte exacto lo hace siempre el dominio.
  4. **De la F19 se revierte UNA cosa y solo una: que el saldo por línea de
     Openbank se leyera y se tirara.** El parser ya lo parseaba para validar la
     forma de la fila; ahora lo emite en `balance`. **El ADR-013 NO se deroga**, ni
     entero ni en parte: lo que dice es «el dato que el fichero **no trae** es
     `null`», y este fichero **sí lo trae**, así que guardarlo lo *cumple* mejor de
     lo que lo cumplía tirarlo. Lo derogado es la decisión de producto del humano
     del 2026-08-17 («que no se guarde por ahora»), y el motivo del cambio es este
     ADR: esa columna **es el ancla** de ese banco, y sin ella el saldo de esas
     cuentas no se puede derivar sin volver a leer el archivo. Qué filas se aceptan
     y cuáles van a `unparsedRows` **no cambia**.
- **Consecuencias:**
  - **`GET /api/accounts` y `GET /api/accounts/:id` ganan dos campos**,
    `balanceAnchor` y `balanceAnchorDate` (`null` los dos en una cuenta sin
    anclar), y la definición de `balance` en `docs/api-contract.md` se reescribe.
    El frontend **no se toca en esta sesión** (regla de oro del workspace).
  - **El saldo se sigue calculando por petición y NO se almacena.** Un saldo
    guardado es un saldo que se queda viejo; lo que se almacena es el **ancla**,
    que es un hecho del pasado y no caduca.
  - **`attachBalances` resuelve el lote con DOS consultas**, no una por cuenta: las
    cuentas con su línea más reciente y un `findMany` con un `OR` de ventanas por
    cuenta.
  - **Las cuentas que ya están dentro se arreglan solas**, sin script de migración
    de datos ni volver a subir nada a Drive: la reimportación local de la F25
    (ADR-025) pasa por el importador, así que ancla las cuentas y rellena los
    `balanceAfter` que faltan. Rellenar **nunca** sobrescribe uno ya guardado.
  - **Lo que este ADR NO decide:** comparar el saldo calculado contra el que dice
    el archivo y avisar de la desviación. Es otra feature (`balance-reconciliation`);
    aquí solo se **produce** el número. El ancla se establece igual en los bancos
    que traen saldo por línea precisamente para que esa feature tenga dos números
    que comparar.
  - **Un archivo sin saldo no es un error** y una cuenta sin anclar no es un estado
    inválido: es una cuenta que todavía no ha visto un archivo con saldo. Ninguna
    excepción nueva.


### ADR-029: La suite fotografía `var/` antes y después, y cualquier cambio la pone roja

- **Fecha:** 2026-08-25
- **Estado:** superada por ADR-032 (feature 52 `remove-var`, 2026-10-02). Fue aceptada
  e implementada en la feature #33 `tests-dont-touch-real-var`. Lo que se va es la foto
  de `var/` y `src/lib/test-var.ts`; lo que este ADR dice de `failRun` (un `throw` en
  el cierre de `globalSetup` no tumba la pasada) **sigue en uso** para la comprobación
  de la base de datos del ADR-027.
- **Contexto:** un test comprobaba que la ruta de Trade Republic está registrada en
  la app real **invocándola** (`buildApp()` sin inyectar `sourceBaseDir` /
  `dumpBaseDir`). Esos parámetros caen por defecto en `var/`, así que **cada pasada
  de la suite parseaba los archivos reales del humano y reescribía**
  `var/parsed/trade-republic/2026/products.json`. El comentario del propio test
  explicaba por qué nadie lo vio: «`var/` no existe en una máquina limpia». En la
  suya sí existe. Y `var/` es lo único del proyecto **sin copia en git**.
- **Decisión:** la misma que el ADR-027 tomó con la base de datos, aplicada a los
  archivos: `vitest.global-setup.ts` hace una **foto de solo lectura de `var/`**
  antes de la suite y otra al terminar, y si algún archivo cambió de contenido, de
  tamaño o **solo de fecha de modificación**, la pasada termina en **rojo** con la
  ruta y qué se movió. La lógica vive en
  [`src/lib/test-var.ts`](../src/lib/test-var.ts), con sus tests.
- **Cómo se pone roja de verdad, que es media decisión** (corregido el 2026-08-26,
  en la review de la F33): **un `throw` en el *teardown* de `globalSetup` NO sirve**.
  Vitest lo reporta como `error during close` y **`vitest run` sigue saliendo con
  código 0**, así que [`init.sh:343`](../init.sh) —que decide con `if eval
  "$TEST_CMD"`— imprimía «Todos los tests pasan» con la carpeta del humano tocada.
  La pasada se tumba **fijando el código de salida**
  ([`failRun`](../src/lib/test-guard.ts)), y el informe se escribe al **descriptor
  2**, no por `console`, por el mismo motivo que el guardián del ADR-017: vitest
  intercepta la consola y con el reporter por defecto un `console.warn` no se
  imprime. Medido extremo a extremo, no deducido: con un archivo probe en `var/`
  reescrito con los mismos bytes, `./init.sh` sale con **1** y dice `[FAIL]` aunque
  los 955 tests estén verdes.
- **El guardián de la base de datos del ADR-027 tenía el mismo fallo desde el día
  que se escribió**, porque comparte ese *teardown*: **se ha arreglado aquí**, en la
  F33, en vez de anotarlo para otro día. Los tres avisos (base cambiada, filas
  dejadas atrás, `var/` tocado) pasan ahora por el mismo `failRun`, y se
  **acumulan**: el primero ya no tapa a los otros dos.
- **Y hay un test que lo demuestra**, no solo el mecanismo en aislamiento:
  [`src/lib/test-guard.e2e.test.ts`](../src/lib/test-guard.e2e.test.ts) escribe un
  proyecto vitest de usar y tirar que cablea **el código real** del guardián sobre
  una carpeta inventada, lo ejecuta en un proceso hijo y comprueba el **código de
  salida** en los dos sentidos: ≠ 0 cuando se tocó un archivo (con todos sus tests
  en verde) y 0 cuando no se tocó nada.
- **Por qué una red y no solo el arreglo del test:** la F14 y la F27 ya enseñaron
  que una regla que depende de que el próximo se acuerde vuelve a fallar. El mismo
  patrón (un valor por defecto que apunta a `var/` + un `buildApp()` sin inyectar)
  está disponible en los cinco módulos de banco y en el de ingesta: el arreglo
  cierra el caso de hoy, la foto cierra la clase entera.
- **Por qué la fecha cuenta como diferencia:** un volcado reescrito byte a byte
  sigue siendo una escritura donde no toca, y el día que ese volcado cambie de
  verdad la fecha es el único rastro de quién lo hizo.
- **Sus mensajes no llevan ni un dato suyo** (misma regla que el ADR-017): dicen la
  ruta y qué se movió, nunca lo que el archivo dice.
- **Lo que NO cubre, dicho a las claras:** vigila **escrituras**, no lecturas. Un
  test que *lea* `var/` y afirme algo sobre sus datos no cambia una fecha y esta
  red no lo ve; de eso sigue encargándose el guardián del ADR-017, que prohíbe que
  un dato suyo acabe versionado. Y una máquina sin `var/` obtiene una foto vacía:
  ahí no hay nada que proteger.


### ADR-030: La importación comprueba sus propias sumas contra el archivo con tolerancia CERO, en dos comprobaciones que no pueden reutilizar `computeAccountBalance`, y el descuadre no se guarda en ninguna parte

- **Fecha:** 2026-08-30
- **Estado:** aceptada (implementada en la feature #32 `balance-reconciliation`, SDD)
- **Contexto:** el ADR-028 dejó a cada cuenta diciendo un saldo real, pero ese
  número se sostiene sobre una cadena de sumas y restas. Un descuadre silencioso en
  esa cadena es **peor que no tener el dato**, porque se lo cree uno. La feature 31
  **produce** el número; esta lo **vigila**. Lo vigilado es lo que el propio archivo
  afirma, que llega por dos vías distintas y no intercambiables: el `accountBalance`
  del **preámbulo** (un dato por archivo, N26, MyInvestor y Openbank) y el
  `balanceAfter` **por línea** (un dato por movimiento, Bankinter y Openbank).
- **Decisión:**
  1. **Dos comprobaciones, elegidas por lo que el archivo TRAE, nunca por el banco**
     (ADR-015: el único archivo de `src/` que nombra un banco es `src/app.ts`). Viven
     en [`src/modules/import/import.balance.service.ts`](../src/modules/import/import.balance.service.ts)
     y viajan etiquetadas en el campo `check` del informe:
     - `per-line` — dentro del archivo, la diferencia entre los saldos de dos líneas
       consecutivas contra el importe de la línea más reciente del par. Pura: ni base
       de datos, ni reloj, ni ancla.
     - `statement-balance` — el `accountBalance` del archivo contra el **ancla
       guardada** más el neto de lo posterior a ella y no posterior al movimiento más
       reciente del archivo.
     Un archivo que trae las dos cosas dispara **las dos**, y son distintas: la
     primera comprueba la cadena corta dentro del archivo, la segunda la cadena larga
     desde el ancla.
  2. **La tolerancia es CERO**: hay descuadre en cuanto la diferencia no es
     exactamente `0,00`. No hay ninguna constante de tolerancia en el código y no debe
     aparecer.
  3. **El descuadre NO se persiste.** No hay migración, no hay columna nueva y
     `GET /api/accounts` no cambia de forma. Viaja en el informe de la importación
     (`balanceMismatches` por archivo, `balanceMismatchCount` de la ejecución) y
     desaparece con la respuesta.

     > ⚠️ **Esta decisión 3 queda SUPERADA por el ADR-031** (feature 48
     > `import-warnings-persistence`, 2026-09-18): desde entonces el descuadre de
     > un archivo que entró **sí** se guarda, en su propia tabla y como el hecho
     > congelado que fue. Lo que sigue en pie es el motivo que la sostenía —el
     > descuadre **no se recalcula nunca al leer**, y por eso no puede quedarse
     > viejo diciendo algo falso—, y también su letra pequeña: no hay columna
     > nueva en `Account` y `GET /api/accounts` sigue sin cambiar de forma. El
     > resto de este ADR (las dos comprobaciones, la tolerancia cero, que un
     > descuadre no tumba nada) sigue vigente tal cual.
  4. **Un descuadre no tumba nada.** El archivo sale `imported`, se guarda todo, el
     ancla no se toca, el saldo no se mueve y la ejecución sigue con el archivo
     siguiente.
- **Por qué la comprobación del preámbulo NO puede reutilizar `computeAccountBalance`,
  que es lo que más caro sale «simplificar»:** esa función resuelve su punto de
  partida con `resolveAnchorPoint`, que **prefiere el saldo por línea más reciente**
  cuando es posterior al ancla. En Bankinter y Openbank ese saldo por línea sale del
  archivo que se está importando, así que la comparación sería *el archivo contra sí
  mismo* y daría **cero siempre**: la comprobación parecería funcionar sin comprobar
  nada. La comprobación suma **desde el ancla guardada**, ignorando a propósito los
  saldos por línea, y eso es justo lo que hace que compruebe algo. Las dos usan el
  mismo `netOf` y el mismo `isAfter` —exportados, no copiados— para que la regla de
  signos y la de recencia existan **una sola vez**.
- **La misma trampa, en el orden de las líneas del importador:** el ancla que recibe
  la comprobación se lee **ANTES** de `anchorAccountIfMissing`
  ([`import.service.ts`](../src/modules/import/import.service.ts), `readStoredAnchor`).
  Leerla después devuelve el ancla que **este mismo archivo** acaba de escribir, y la
  comprobación vuelve a comparar el archivo contra sí mismo y a no encontrar nunca
  nada. **Ninguna aserción de caja negra distingue los dos órdenes** —comprobado
  invirtiendo el orden y ejecutando la suite: los 53 tests restantes del archivo
  siguen verdes—, así que el orden lo fija un test explícito que graba las llamadas a
  `prisma.account` y exige que la lectura del ancla ocurra antes del anclaje y
  devuelva `null` (`hands the preamble check the anchor from BEFORE this file
  anchored the account`, en `import.service.test.ts`).
- **Por qué tolerancia cero y no ±0,01:** los importes viven como `Decimal(10,2)` y se
  comparan con `Prisma.Decimal`, así que no hay error de coma flotante que absorber. Un
  margen de un céntimo taparía **justo** el error que un fallo de redondeo produce, que
  es el que interesa ver. La comprobación a mano del 2026-08-25 contra los datos reales
  salió limpia al céntimo en las dos modalidades.
- **Por qué el descuadre no se guarda:** el `accountBalance` de un archivo concreto no
  está almacenado en ninguna parte, así que el dato **no se puede recalcular al leer**.
  Una columna en `Account` se quedaría vieja en cuanto entrara otro archivo, y un aviso
  viejo que dice «hay descuadre» es peor que no tenerlo. Es también la razón de que el
  aviso viva solo donde se produce: la importación.
- **Dónde no llega, dicho a las claras:** la comprobación mira **el archivo que se está
  importando**, no todo el histórico de la cuenta, así que **no cruza la frontera entre
  dos archivos**: si el último movimiento de un extracto y el primero del siguiente no
  encajan, `per-line` no lo ve, y `statement-balance` solo lo vería donde el saldo del
  preámbulo existe. Donde no hay dos números que comparar —una línea sin saldo en medio,
  o el primer archivo de una cuenta, que es el que la ancla— **no se dice nada**: esa vez
  no hay comprobación, que no es lo mismo que estar bien. Y detectar no es corregir: qué
  hacer con un descuadre real es una decisión del humano el día que salga el primero.

### ADR-031: Lo que una importación no puede resolver se guarda como el hecho congelado que fue, con su clave natural, y solo el humano lo cierra

> **Revisado el 2026-10-02 por la feature 54 `unparsed-row-review`:** una fila que el
> parser no pudo leer ya tiene estado, nota y fecha de revisión, y se revisa por
> `PATCH /api/import/warnings/unparsed-rows/:id`; a diferencia del descuadre, sigue
> saliendo en la consulta una vez revisada, y `counts.unparsedRows` cuenta solo las que
> quedan sin revisar. Lo que abajo dice que una fila ilegible «**no** tiene estado» y
> que hay «dos rutas» queda como historia. El resto no cambia: la reimportación sigue
> sin tocar `status`, `note` ni la fecha de revisión, ahora también en esa tabla, y
> `ImportUnparsedRow.note` entra en los textos que compara `src/no-real-data.test.ts`.

- **Fecha:** 2026-09-18
- **Estado:** aceptada (implementada en la feature #48 `import-warnings-persistence`, SDD).
  **Supera la decisión 3 del ADR-030.**
- **Contexto:** una importación encuentra dos cosas que no sabe arreglar sola: filas
  de un extracto que el parser no pudo leer y descuadres de saldo (ADR-030). Hasta
  esta feature las dos solo viajaban en la respuesta de la importación, así que
  **cerrar el informe las perdía**: no quedaba dónde mirar qué seguía sin resolver,
  ni forma de decir «esta ya la he mirado». El ADR-030 decidió no persistir el
  descuadre por una razón concreta —un aviso viejo que dice «hay descuadre» es peor
  que no tenerlo—, no por no querer el dato.
- **Decisión:**
  1. **Se guarda el HECHO, no el estado actual.** Lo que entra en la base de datos
     es «el día X, al importar el archivo Y, estos dos números no cuadraban», con
     `computed` y `fromFile` **tal como los calculó la comprobación**. **Nunca se
     recalculan al leer.** Por eso la objeción del ADR-030 no se le aplica: esto no
     puede quedarse viejo diciendo algo falso, porque no afirma cómo están las cosas
     hoy, sino lo que pasó aquel día.
  2. **Dos tablas, no una con un discriminador**
     ([`prisma/schema.prisma`](../prisma/schema.prisma)): `ImportUnparsedRow` y
     `ImportBalanceMismatch`. Una fila ilegible y un descuadre no comparten **ni una**
     columna de contenido (`rowNumber`/`reason` contra `accountId`/`computed`/
     `fromFile`), así que una sola tabla dejaría media fila a `NULL` y la clave de
     deduplicación no se podría escribir como un `@@unique` honesto.
  3. **La identidad es una clave natural legible, no una huella calculada.** El
     archivo del que salió (`bank`, `year`, `fileName`) más el contenido del propio
     hallazgo: el número de fila en una fila ilegible, y la cuenta, la fecha, la
     comprobación y los dos importes en un descuadre. Va como `@@unique` con `map:`
     explícito (el nombre por defecto de un índice de ocho columnas se pasa del
     límite de 63 caracteres de Postgres) y se escribe con `upsert`, así que
     reimportar el mismo archivo **actualiza y no duplica**. Una huella opaca en una
     sola columna daría el mismo efecto y haría imposible entender, mirando la tabla,
     por qué dos filas son la misma.
  4. **El sistema NUNCA borra ni cierra nada; lo cierra el humano.** Un descuadre
     sale de la lista de lo abierto solo cuando él lo marca `reviewed` por
     `PATCH /api/import/warnings/balance-mismatches/:id`, y el marcado es reversible.
     Una reimportación **no** resucita lo ya revisado: el `update` del `upsert` toca
     la marca de tiempo y nada más, nunca `status`, `note` ni la fecha de revisión.
     Borrar lo que una importación posterior ya no encuentra queda descartado: sería
     hacer desaparecer una señal sin que nadie la haya visto, y además el `per-line`
     de un archivo reimportado da siempre el mismo resultado, así que «ya no está»
     casi siempre significaría «ese archivo no se ha vuelto a importar».
  5. **Solo se guarda lo de un archivo que entró, y guardarlo es parte de entrar.**
     La escritura vive dentro del `try` de `importStatement`
     ([`src/modules/import/import.service.ts`](../src/modules/import/import.service.ts)),
     después de las dos comprobaciones de saldo y **antes** de marcar el archivo
     `imported`: un archivo que falla entero nunca llega a esa línea (no deja nada
     que se repetiría solo en el siguiente reintento) y un fallo al escribir deja el
     archivo `failed` y sin mover a `procesados/`, en vez de importarlo perdiendo el
     hallazgo en silencio. Las filas ilegibles y los descuadres de un mismo
     archivo entran en **una**
     transacción: o todos o ninguno. Un archivo sin nada raro no abre transacción.
     > **Revisado el 2026-11-02 por la feature 66 (ADR-042):** esa transacción ya no
     > la abre `persistImportWarnings`; es la de todo el extracto, que abre
     > `importStatement`, y si falla deshace también los movimientos, la cuenta
     > creada y el ancla de ese archivo.
  6. **Un único módulo lee y escribe las dos tablas**
     ([`src/modules/import/import.warnings.service.ts`](../src/modules/import/import.warnings.service.ts)),
     y las dos rutas
     ([`import.warnings.routes.ts`](../src/modules/import/import.warnings.routes.ts))
     no tocan Prisma, como manda la estructura por módulos. Cuelgan del prefijo
     `/api/import` que ya existía, así que `src/app.ts` no se toca.
- **Consecuencias:**
  - Hay una migración nueva y dos tablas más. `Account` gana la relación inversa que
    exige Prisma; `GET /api/accounts` **no** cambia de forma.
  - `difference` y `accountAlias` **no se guardan**: el primero se deriva al
    serializar (`computed − fromFile`) para que no pueda divergir de sus sumandos, y
    el segundo se lee de la cuenta, así que renombrarla cambia lo que se ve.
  - La consulta **no pagina**: devuelve entero lo que queda por mirar, que se espera
    corto. Si deja de serlo, es otra feature; queda dicho en el contrato.
  - Una fila ilegible **no** tiene estado: hoy no hay forma de darla por resuelta.
    Arreglarla o descartarla es trabajo aparte (cabo suelto 23 del roadmap).
  - El informe de la importación **no cambia de forma**: `unparsedRows`,
    `balanceMismatches` y `balanceMismatchCount` siguen viajando igual, sin `id` ni
    `status`. Lo nuevo se lee por la ruta nueva, descrita en
    [`docs/api-contract.md`](api-contract.md).

### ADR-032: El backend no guarda en disco ningún archivo de banco — se quitan `var/`, la copia de la importación y las ocho rutas que solo trabajaban con ella

- **Fecha:** 2026-10-02
- **Estado:** aceptada (implementada en la feature #52 `remove-var`, SDD). **Supera al
  ADR-029** y revisa los ADR-009, 010, 014, 015, 016, 017, 020, 024, 025 y 026, que
  llevan encima su línea de revisión.
- **Contexto:** la carpeta `var/` nació como algo temporal, para simular cómo se
  leerían los archivos antes de poder leer de Google Drive. Hoy se lee de Drive, los
  datos van a la base de datos y el archivo original queda en `procesados/`. En
  palabras del humano: «los archivos en var no sirven para nada», las rutas que
  trabajan con ellos «nadie las llama» y «lo mejor sería quitar var entero». Tener ahí
  sus archivos reales era además un riesgo: un test que olvidaba decir qué carpeta usar
  los leía y los reescribía (el origen de la feature 33, ADR-029). El frontend solo
  llama a `GET /api/ingestion/pending`.
- **Decisión:**
  1. **La importación no escribe ni lee ningún archivo del disco.** `POST /api/import`
     descarga cada archivo de Drive a memoria, le pasa esos bytes al parser, guarda en
     la base y mueve el original a `procesados/`. La copia que dejaba en
     `var/drive-read/` no la volvía a leer ese camino, así que quitarla no cambia lo
     que devuelve. Lo vigila el test `keeps the importer off the filesystem` de
     [`src/architecture.test.ts`](../src/architecture.test.ts): ningún archivo de
     `src/modules/import/` ni de `src/modules/ingestion/` que no sea un test usa
     `node:fs`.
  2. **Se quitan las ocho rutas que solo trabajaban con esa copia:** las seis
     `POST /api/parser/<banco>` (bankinter, myinvestor, n26, openbank, revolut,
     trade-republic), `POST /api/import/local` y `POST /api/ingestion/process`.
     Responden **404 `NOT_FOUND`** por el manejador central, como las demás rutas
     retiradas antes; no se añade ningún error y desaparece `LOCAL_COPY_NOT_FOUND`. El
     contrato lo anuncia en su sección «Rutas retiradas».
  3. **De cada módulo de banco queda lo que lee el formato:** sus `*.parser.ts`, sus
     lectores de formato, sus fixtures y sus tests de parser, **sin cambiar una línea
     de código de ningún parser**. Se van sus `*.routes.ts` y, en Bankinter, N26,
     Openbank y Revolut, el `*.service.ts`, que solo recorría la copia. En MyInvestor y
     Trade Republic ese archivo se queda con la única función que usa `src/app.ts`.
  4. **El código no nombra la carpeta `var/`.** El test `mentions the var folder
     nowhere in the code` recorre `src/`, `scripts/`, `prisma/*.ts`, la configuración
     de vitest y `package.json`, con tres excepciones declaradas con su motivo: los
     tres tests que vigilan precisamente eso (`src/architecture.test.ts`,
     `src/no-real-data.test.ts` y `src/retired-routes.docs.test.ts`).
  5. **La foto de `var/` de la feature 33 se quita entera** (`src/lib/test-var.ts` y su
     parte de `vitest.global-setup.ts`): ya nada del proyecto puede escribir ahí, y
     mantenerla obligaba a seguir nombrando la carpeta. La suite no lee, lista ni
     compara ninguna carpeta del disco del humano. `failRun` se queda: lo usa la
     comprobación de la base de datos (ADR-027).
  6. **`.gitignore` conserva una sola línea, `var/`.** La carpeta sigue en el disco
     del humano hasta que él la borre; sin esa línea, git ofrecería sus archivos para
     versionar.
  7. **Para pasar un archivo real por un parser sin importarlo hay un comando de
     terminal, no una ruta:** `pnpm run parse-file <banco> <ruta-del-archivo>`
     ([`scripts/parse-bank-file.ts`](../scripts/parse-bank-file.ts), con la lógica y
     sus tests en
     [`src/modules/import/import.parse-file.ts`](../src/modules/import/import.parse-file.ts)).
     Elige el parser con las mismas funciones y en el mismo orden que la importación,
     no recibe ni base de datos ni cliente de Drive, y enseña **solo recuentos y
     forma**: nunca un importe, un IBAN, un nombre ni un concepto, y de un rechazo solo
     su código. Así su salida se puede pegar en un informe.
- **Alternativas descartadas:**
  - **Mantener la foto de `var/` hasta que el humano borre la carpeta.** Dejaría
    código nombrando `var/` y vigilaría una carpeta en la que nada del proyecto puede
    ya escribir. Lo que causó la feature 33 —un valor por defecto que apunta ahí— lo
    impide el test de la decisión 4.
  - **Dejar las rutas y pasar el valor por defecto a `src/app.ts`** (lo que proponía el
    cabo suelto 16 del roadmap). Arregla el accidente de los tests y conserva ocho
    rutas que nadie llama y la carpeta con sus archivos reales.
  - **Que el comando de la decisión 7 fuera una ruta HTTP que recibe el archivo.**
    Volvería a poner en el contrato una ruta que el frontend no usa y obligaría a
    añadir subida de archivos, que el proyecto no tiene.
  - **No dar ningún comando: que la prueba sea la primera importación de verdad.** Un
    parser que falla deja el archivo sin mover y no guarda nada, pero uno que lee mal
    **sin fallar** guarda datos erróneos en la base del humano y mueve el archivo.
  - **Quitar `var/` de `.gitignore`.** Mientras la carpeta siga en su disco,
    `git status` ofrecería sus archivos de banco para versionar.
- **Consecuencias:**
  - **Reimportar un archivo que ya está en `procesados/` es devolverlo a mano a la
    carpeta del año en Drive** y volver a llamar a `POST /api/import`. No hay un flujo
    nuevo para eso, por decisión del humano.
  - `POST /api/import` y `GET /api/ingestion/pending` devuelven lo mismo que antes.
  - La prueba con un archivo real de `docs/verification.md` se hace con el comando de
    la decisión 7 y el archivo donde el humano lo tenga.
  - Dos comportamientos desaparecen con el recorrido de la copia y no existen en
    `POST /api/import`: «si dos archivos declaran el mismo producto y fecha, se queda
    el primero por orden alfabético» y el volcado byte a byte idéntico.
  - **La carpeta `var/` del disco la borra el humano**, no un agente. Hasta entonces
    sigue ahí, ignorada por git y sin que nada la use.
  - **Las menciones de pasada a estas rutas y a `var/` en los ADR-013, 018 y 019 son
    históricas:** cuentan lo que había cuando se escribieron y no llevan línea de
    revisión. Los títulos de los ADR-009, 010, 017, 025, 026 y 029 siguen nombrando
    `var/` o las rutas porque un ADR no se reescribe.

### ADR-033: Dentro de una misma importación, el segundo archivo de producto con el mismo banco, nombre y fecha se rechaza; entre importaciones sigue sustituyendo

- **Fecha:** 2026-10-02
- **Estado:** aceptada (implementada en la feature #53 `product-file-collision`, SDD).
  Revisa el ADR-026, que lleva encima su línea de revisión.
- **Contexto:** un producto se identifica por `(bank, name)` y su valor en una fecha por
  `(productId, date)`; las dos claves salen del **contenido** del archivo y las dos
  escrituras son `upsert`. `importPending` trataba cada archivo por separado, así que
  dos archivos de la misma llamada con el mismo banco, `name` y `date` se guardaban uno
  detrás de otro: el segundo sustituía lo que acababa de guardar el primero y los dos
  salían `status: "imported"`. Le pasó al humano el 2026-09-12 con dos `.json` de
  MyInvestor que llevaban el mismo `name` por error: el dato del primero se perdió sin
  que el informe dijera nada y hubo que arreglarlo en la base de datos a mano.
- **Decisión:**
  1. **`importPending` recuerda, en memoria y solo mientras dura esa ejecución, qué
     archivo de producto guardó cada `(bank, name, date)`** (un `Map`,
     `ProductFilesStoredInRun`, con la clave de `productFileKey`). No se guarda en la
     base de datos y una llamada nueva a `POST /api/import` empieza con él vacío.
  2. **`importProductFile` lo consulta después de `adapter.parse` y antes de
     `persistProductSnapshot`.** Si la clave ya está, lanza `DuplicateProductFileError`
     (`DUPLICATE_PRODUCT_FILE`, 422, solo dentro de `files[].error` de un 200): el
     archivo no llega a abrir ninguna escritura, sale `failed` con `product: null` y
     `snapshot: null`, `importDriveFile` no lo mueve a `procesados/` y el recorrido
     sigue con el archivo siguiente.
  3. **El archivo se apunta solo después de que `persistProductSnapshot` termine sin
     error**, y antes del movimiento a `procesados/`: un archivo que falló al leerse o
     al guardarse no rechaza a nadie, y uno cuyo valor se guardó pero que Drive no pudo
     mover sí cuenta, porque su valor ya está en la base.
  4. **La clave es `(slug de la carpeta del banco, name, date)`, comparada carácter a
     carácter y sin el `type`.** Es la misma para los tres tipos de archivo de producto
     (`Valuation`, `SavingsSnapshot` y `deposit`), cruza las carpetas de año de un banco
     y nunca coincide entre dos bancos.
  5. **El archivo rechazado es el que el recorrido encuentra después:** orden por nombre
     de banco, de carpeta de año y de archivo, que es el que devuelve
     `src/lib/drive-structure.ts`.
  6. **El mensaje nombra el otro archivo y su carpeta de año** y dice qué hacer:
     corregir el `name` de uno o borrar de Drive el que sobra.
- **Alternativas descartadas:**
  1. *Comparar contra la base de datos* (rechazar todo archivo cuyo producto y fecha ya
     existan): rompe lo que el humano pidió conservar —importar otro día el archivo
     corregido de una fecha sigue sustituyendo— y el uso documentado de volver a subir
     un mes para corregirlo.
  2. *Leer todos los archivos pendientes antes de guardar ninguno y rechazar los dos:*
     el humano pidió rechazar el segundo; además obligaría a descargar y parsear todo
     antes de escribir nada y cambiaría el recorrido archivo a archivo en el que se
     apoya el aislamiento de fallos.
  3. *Hacer la comprobación dentro de `persistProductSnapshot`:*
     `investments.service.ts` es el escritor y no sabe qué es una ejecución de la
     importación ni cómo se llama un archivo; ese dato solo lo tiene el importador.
  4. *Guardar en la base de datos qué archivo escribió cada valor:* pide migración y es
     otra feature; detectaría además el caso entre importaciones, que el humano quiere
     que siga sustituyendo.
  5. *Reutilizar `VALIDATION_ERROR`:* ese código dice «el archivo está mal escrito», y
     aquí el archivo puede estar bien escrito y sobrar. Un código propio deja al
     frontend dar un texto propio.
- **Consecuencias:**
  - No hay migración, ni dependencia, ni ruta nueva. `persistProductSnapshot`, los
    parsers y `importStatement` no cambian; los extractos de movimientos entran igual.
  - El contrato gana un valor más de `files[].error.code`; ningún campo cambia de forma.
  - **El archivo rechazado, importado otra vez sin corregirlo ni borrarlo, entra y
    sustituye:** en la llamada siguiente está solo (el otro ya está en `procesados/`)
    y el registro en memoria empieza vacío. El sistema no puede distinguirlo del
    archivo corregido de otro día. Está dicho en los dos documentos de archivos de
    producto y en el contrato.
  - Casos parecidos que esta regla **no** cubre y siguen como estaban: el mismo `name`
    con otro `type` y fechas distintas (ya se rechazaba con `VALIDATION_ERROR`); dos
    productos distintos con el mismo `name` por error y fechas distintas (entran como
    uno solo); dos archivos del mismo depósito con fechas distintas en la misma
    llamada (el segundo reescribe las condiciones del primero); dos llamadas a
    `POST /api/import` a la vez (cada una recuerda solo lo suyo); nombres que solo
    difieren en mayúsculas o espacios (son productos distintos).
  - Borrar un producto o uno de sus valores desde la API sigue sin existir: es el cabo
    suelto 24 de `docs/roadmap.md`.

### ADR-034: La copia de la base de datos se saca con el `pg_dump` del contenedor, sube a Drive sin pasar por el disco, y restaurar sobre una base con tablas exige escribir su nombre en un terminal

- **Fecha:** 2026-10-02
- **Estado:** aceptada (implementada en la feature #55 `db-backup`, SDD). No revisa
  ningún ADR anterior.
- **Contexto:** la base de datos no tenía copia (cabo suelto 6 de `docs/roadmap.md`).
  Los archivos de banco de Drive permiten volver a importar los movimientos, pero no
  las categorías puestas a mano, las reglas, los alias ni las notas. El humano pidió
  una copia en una carpeta de Drive que crea él (`backup-control-gastos`), hecha a
  mano con un comando, el comando contrario para restaurarla, que la copia no se
  quede en su ordenador ni en el repositorio, que no haya ruta de la API y que nada
  restaure sobre su base sin que él lo confirme. Comprobado el 2026-10-02: en el
  Windows del humano no hay `pg_dump` en el `PATH`; dentro del contenedor
  `gastos-postgres` están `pg_dump`, `pg_restore` y `psql` 17.9 y se entra sin
  contraseña; la base ocupaba 9310 kB.
- **Decisión:**
  1. **Dos comandos de terminal y nada más:** `pnpm run db:backup` y
     `pnpm run db:restore` (`scripts/db-backup.ts` y `scripts/db-restore.ts`). El
     código vive en `src/modules/backup/`, sin rutas, y ningún otro archivo de `src/`
     lo importa: ni el arranque del servidor, ni la importación. Lo comprueba
     `src/architecture.test.ts`.
  2. **La copia se obtiene dentro del contenedor**, con
     `docker exec gastos-postgres pg_dump --format=custom --no-owner --no-privileges`,
     y llega a Node por la salida estándar como un `Buffer`. El `pg_dump` del
     contenedor es siempre de la misma versión que el servidor.
  3. **Sin archivo intermedio, en los dos sentidos.** La copia va del contenedor a
     Drive, y de Drive a `pg_restore`, por la memoria del proceso. Ningún archivo del
     módulo ni de los dos scripts usa `node:fs` ni el directorio temporal; lo comprueba
     `src/architecture.test.ts`.
  4. **Todo lo que estos comandos hacen sobre PostgreSQL pasa por la misma función,
     `runInContainer`,** que lanza `docker exec gastos-postgres` con `pg_dump`,
     `pg_restore` o `psql`. No se abre una conexión con `pg` ni con Prisma.
  5. **La carpeta se localiza por su identificador**, en la variable
     `GOOGLE_DRIVE_BACKUP_FOLDER_ID`, que admite el identificador o la dirección de
     la carpeta (`normalizeDriveFolderId`, el mismo de la raíz). Es **opcional** en
     `loadConfig`: sin ella el servidor arranca y la suite pasa; solo fallan los dos
     comandos, diciendo qué falta. La carpeta va **fuera de `notas-banco/`**, porque
     toda subcarpeta de la raíz es un banco para `listBankFolders`.
  6. **Cada copia es un archivo nuevo**, `control-gastos-AAAA-MM-DD-HHMMSS.dump`, con
     la hora local. `backup.drive.ts` solo llama a `files.get`, `files.create` y
     `files.list`: el código no borra, mueve, renombra ni sustituye ningún archivo de
     la carpeta. Las copias antiguas las borra el humano en Drive.
  7. **Tras subir, se compara el tamaño que Drive dice haber guardado con los bytes
     enviados.** Si no coinciden, el comando falla.
  8. **La copia se elige por el nombre exacto del archivo y la base de destino es
     obligatoria.** Sin argumentos, `db:restore` lista las copias, de la más reciente
     a la más antigua, sin tocar ninguna base. El nombre que escribe el humano no
     entra en una consulta a Drive: se compara en código con la lista de la carpeta.
  9. **Se restaura siempre en una base que no tiene nada que perder.** Destino que no
     existe: se crea, y si la restauración falla se borra. Destino sin tablas: se
     restaura dentro, en una sola transacción (`--single-transaction
     --exit-on-error`). Destino con tablas: la copia se restaura primero en
     `<base>_restore_<AAAAMMDDHHMMSS>`; solo si termina bien se renombra el destino a
     `<base>_before_restore_<AAAAMMDDHHMMSS>` y la base nueva toma su nombre. Lo que
     había no se borra: lo borra el humano cuando quiera.
  10. **Restaurar sobre una base con tablas exige escribir su nombre exacto en el
      terminal** cuando el comando lo pide (`askDatabaseName`). No hay argumento ni
      variable que lo sustituya, y si la entrada del comando no es un terminal
      (`process.stdin.isTTY` distinto de `true`) no pregunta y se niega, sin haber
      descargado nada.
  11. **Los nombres de base se validan antes de llegar a SQL**, porque se interpolan
      en las órdenes de `psql`. El que escribe el humano: una minúscula seguida de
      minúsculas, números o guiones bajos, 30 caracteres como mucho
      (`assertDatabaseName`). Los que deriva el comando (los dos sufijos de arriba)
      pasan de 30, así que toda función que interpola un nombre lo comprueba con el
      tope de PostgreSQL, 63. Esto último se aparta del design del spec, que pedía la
      regla de 30 para todos y hacía fallar siempre la restauración sobre una base con
      tablas. **Las tres bases internas de PostgreSQL (`postgres`, `template0` y
      `template1`) se rechazan como destino** (`assertNotInternalDatabase`), antes de
      llamar a Drive y de ejecutar nada en el contenedor: no tienen tablas, así que se
      restauraría dentro sin preguntar, y de `template1` hereda cada base creada
      después. Añadido el 2026-10-02, tras la observación del reviewer.
  12. **Los mensajes son nuestros.** Un código de salida distinto de 0 se convierte en
      un `BackupError` (`BACKUP_FAILED`; no llega nunca a una respuesta HTTP) que dice
      qué paso falló. Del texto del programa del contenedor solo se reconocen síntomas
      conocidos (no se puede ejecutar `docker`, el contenedor no existe o está parado,
      la base está en uso, el archivo no es una copia válida, la base ya existe, la
      base o el usuario no existen); el texto crudo no se imprime, y de un error de
      Drive tampoco.
  13. **Los tests usan el PostgreSQL de verdad del contenedor**, por el mismo
      `docker exec`, sobre las bases desechables de la suite (`gastos_test_<n>` como
      origen y `gastos_test_backup_<n>_<sufijo>` como destino, que el propio archivo
      crea y borra), y un cliente de Drive simulado en memoria
      (`backup.fixture.ts`). Ningún test llama al Drive real ni abre la base `gastos`.
- **Alternativas descartadas:**
  1. *`pg_dump` desde el host contra `localhost:5434`:* no hay `pg_dump` en el `PATH`;
     instalarlo o fijar una ruta de Windows ata el comando a esta máquina y abre el
     fallo de versiones distintas entre cliente y servidor.
  2. *Buscar la carpeta por su nombre en todo Drive:* sin variable nueva, pero dos
     carpetas con ese nombre, una en la papelera o un cambio de nombre vuelven la
     búsqueda ambigua.
  3. *Archivo intermedio en el directorio temporal, borrado al terminar:* solo hace
     falta si la copia no cabe en memoria, y un fallo a mitad dejaría el archivo en el
     disco, contra lo que pidió el humano.
  4. *`pg_restore --clean` sobre el destino con tablas:* borra antes de saber si la
     copia se puede restaurar y deja las tablas que no estén en la copia.
  5. *Confirmar con un argumento (`--yes`, `--confirm=<base>`):* lo puede pasar un
     agente o un script; lo tecleado en un terminal, no.
  6. *Operar sobre PostgreSQL con `pg` o Prisma desde Node:* serían dos mecanismos
     (uno para `pg_dump`, otro para lo demás), y `pg` suelto es dependencia de
     desarrollo.
  7. *Conservar solo las N últimas copias:* el backend pasaría a borrar archivos del
     Drive del humano.
  8. *Cifrar la copia con una contraseña:* habría que guardar esa contraseña en otro
     sitio, y sin ella la copia no sirve.
- **Consecuencias:**
  - No hay migración, ni dependencia nueva, ni ruta nueva; `docs/api-contract.md` y
    `docs/data-model.md` no cambian.
  - **Los dos comandos necesitan Docker en marcha y solo sirven mientras PostgreSQL
    sea el contenedor `gastos-postgres` de `docker-compose.yml`.** Si `DATABASE_URL`
    apuntara a otro servidor, operarían igualmente sobre el contenedor local: de la
    URL solo se leen el usuario y el nombre de la base. Se revisa en la etapa E9.
  - La suite pasa a ejecutar `docker` desde Node, además de conectarse al PostgreSQL
    del contenedor. La pasada tarda unos 2,3 s más (medido el 2026-10-02 por el
    implementer del código; el reviewer midió ese día unos 3 s). El test más lento es el de la base en uso: PostgreSQL
    espera unos 5 s antes de negarse a renombrarla, y por eso los tests de
    `restoreBackup` se ejecutan a la vez y no uno detrás de otro.
  - **La copia sube sin cifrar**, igual que los archivos de banco que ya están en ese
    Drive, y lleva todas las tablas, también `_prisma_migrations`.
  - **El `.env` no va en la copia.** Si se pierde el disco, las credenciales de Drive
    hay que volver a sacarlas.
  - Las bases `<base>_before_restore_<AAAAMMDDHHMMSS>` y las copias antiguas de Drive se
    acumulan hasta que el humano las borra.
  - Un valor de `GOOGLE_DRIVE_BACKUP_FOLDER_ID` que sea el nombre de la carpeta, sin
    espacios, no se distingue de un identificador al cargar la configuración: el
    servidor arranca, y son los dos comandos los que fallan al preguntarle a Drive.
  - **No comprobado sin el Drive y la base del humano**, y queda para su prueba real
    (`docs/roadmap.md` §Deberes tuyos): que `files.create` devuelva `size`, que su
    acceso a Drive pueda escribir fuera de `notas-banco/`, y que bajo `pnpm run` la
    entrada del comando sea un terminal.
  - Los pasos para el humano están en [`database-backup.md`](./database-backup.md);
    `src/modules/backup/backup.docs.test.ts` comprueba que el documento los tiene.

### ADR-035: Lo que suma un movimiento de depósito se calcula al leer, por cuenta y en orden, con el capital del archivo de producto o de la apertura aún no devuelta; y en él la marca `excludedFromTotals` no cuenta

- **Fecha:** 2026-10-16
- **Estado:** aceptada (implementada en la feature #57 `deposit-totals-interest-only`,
  SDD). Revisa el ADR-011 (decisión 2) y el ADR-012 (regla 5) solo para los
  movimientos de depósito: ver la línea añadida arriba de cada uno.
- **Contexto:** hasta la F57 una apertura, una cancelación y un vencimiento de un
  depósito de MyInvestor contaban enteros en los `totals` de `GET /api/movements` y en
  los `period.totals` de `GET /api/overview`, como un gasto y un ingreso más. La única
  forma de sacarlos era marcarlos a mano con `excludedFromTotals` (F49), lo que además
  dejaba sin contar el interés del vencimiento, y cada importación traía movimientos
  de depósito nuevos sin marcar. El humano pidió que, sin marcar nada, una apertura y
  una cancelación sumen 0 y un vencimiento sume solo su interés (`amount − capital`),
  para lo que ya está en la base y para lo que entre. Los depósitos antiguos no tienen
  archivo de producto (F50), así que su capital no siempre se puede leer de él.
- **Decisión:**
  1. **Qué es un movimiento de depósito lo sabe el código del banco**
     (`classifyMyinvestorDepositMovement` en
     `src/modules/myinvestor/myinvestor.deposit-maturity.ts`), y llega al resto por el
     mismo registro de `src/app.ts` que ya usaba la F50 (ADR-015): ni inversiones ni
     movimientos nombran un banco. Además se exige el `type`: apertura `expense`,
     cancelación y vencimiento `income`.
  2. **Se calcula en cada lectura y no se guarda nada.** Una función pura,
     `resolveDepositMovements` (`src/modules/investments/investments.deposit-movements.ts`),
     recibe los movimientos de las cuentas de los bancos del registro y los productos
     `deposit`, y devuelve, por id de movimiento, su clase, su capital, lo que suma y
     si es dudoso. La lee `readDepositMovements` (`investments.service.ts`), solo con
     `find*`.
  3. **Por cuenta y en orden** (`bookingDate`, `daySequence` nulo como 0, `id`), con
     una lista de aperturas aún no devueltas. El capital de un vencimiento sale
     primero del archivo de producto del mismo banco con `maturityDate` igual a su
     `bookingDate`, y si no hay, de las aperturas anteriores aún no devueltas; en los
     dos casos el capital `C` tiene que cumplir `C ≤ amount` y `amount − C < C`. Cada
     apertura se da por devuelta una sola vez (por una cancelación de su mismo importe
     o por un vencimiento). El número de la descripción no se lee.
  4. **Sobre toda la historia de la cuenta, no sobre el filtro pedido:** lo que suma
     un vencimiento no depende de que el filtro deje fuera su apertura.
  5. **Lo que no se sabe con certeza suma 0 y se dice:** un vencimiento sin capital
     cierto, o una cancelación sin apertura, sale con `deposit.ambiguous: true` y su
     motivo en `GET /api/movements`.
  6. **Una sola suma:** `computeTotals(movements, deposits)` sigue siendo la única
     función de los `totals` de `GET /api/movements` y de los `period.totals` de
     `GET /api/overview`. Para un movimiento de depósito suma lo que dice el punto 2
     **sin mirar `excludedFromTotals`, `transferId` ni `productId`**; para el resto,
     la regla de antes sin cambios.
  7. **La marca deja de contar en los movimientos de depósito**, y la migración
     `20261016120000_deposit_movements_unmark` quita las que ya tenían, con un
     `UPDATE` que repite los tres prefijos del punto 1 (una migración no puede llamar
     al código; su comentario remite al archivo del banco). No toca ninguna otra fila
     ni columna.
- **Alternativas descartadas:**
  - **Guardar la clase y el capital al importar**, en columnas nuevas de `Movement`:
    habría que recalcular al llegar un archivo de producto, al importar un mes
    anterior (cambia qué aperturas siguen sin devolver) y rellenar lo que ya hay;
    tres escritores para un dato que se calcula en memoria sobre los movimientos de
    las cuentas de los bancos del registro (hoy, solo MyInvestor).
  - **Leer el número de la descripción:** el humano lo descartó en la F50 (se repite
    entre depósitos), y la condición de importe resuelve el único caso en que haría
    falta.
  - **Que un dudoso cuente entero:** vuelve a meter el capital como ingreso.
  - **Que la marca mande sobre la regla:** un vencimiento marcado seguiría ocultando su
    interés.
  - **Calcular solo con los movimientos del filtro:** un mes cuyo vencimiento tiene la
    apertura en el mes anterior saldría dudoso.
- **Consecuencias:**
  - `GET /api/movements` gana el campo `deposit` en cada movimiento; los `PATCH` y
    `/api/transfers` no cambian de forma.
  - **No cambia** el `amount` ni el `type` de ningún movimiento, el saldo,
    `GET /api/net-worth`, `GET /api/investments/deposits` ni la importación.
  - Un vencimiento cuya apertura es anterior al primer extracto importado queda
    dudoso y su interés sin contar, mientras no haya archivo de producto que lo
    resuelva.
  - Si un día los prefijos de la migración y los del código divergieran, ninguna suma
    cambiaría (la marca no cuenta en un movimiento de depósito); solo el filtro
    `excluded=only` del listado.


### ADR-036: Coincidir en importe, cuentas y fechas no basta para enlazar un traspaso — lo que escribió el banco tiene que decirlo, y si no lo dice la pareja queda dudosa

- **Fecha:** 2026-10-16
- **Estado:** aceptada (implementada en `src/modules/transfers/transfers.service.ts`,
  `looksLikeTransfer`). Completa la decisión 4 de
  `specs/40-transfer-detection/decisions.md`.
- **Contexto:** la detección (F40, F41) emparejaba por tres hechos: mismo importe,
  cuentas distintas y fechas a 3 días o menos. Nunca leía el concepto. Comprobado
  ejecutando el código el 2026-10-16: una multa de 50 € pagada desde N26 y un Bizum
  de 50 € recibido en Openbank tres días después salían enlazados sin dudoso, y los
  dos dejaban de contar en gasto e ingreso sin que nada avisara. El humano ya había
  tenido que deshacer a mano dos parejas exactamente así. Y como la detección
  recorre toda la base en cada importación, cualquier movimiento viejo puede
  casar con uno nuevo por casualidad.
- **Decisión:** para ENLAZAR hace falta, además, una señal en el texto: una palabra
  de transferencia (`TRANS`, `TRANSF`, `TRANSFERENCIA`, `Transfer…`, `TRASPASO…`,
  anclada al principio de palabra para que `TRANSPORTES` no cuente) en el concepto
  de cualquiera de las dos piernas, o que el concepto de una nombre al banco de la
  cuenta de la otra (`Account.bank`: una salida de Bankinter que dice `TRANS` y después
  el nombre del banco que recibe). La pareja que no la
  trae **no se tira ni se enlaza: se devuelve como grupo dudoso de dos**, en el
  informe de la importación y en `GET /api/transfers/ambiguous`, para que el humano
  la enlace a mano (`POST /api/transfers`, que no exige la señal). En un grupo
  resoluble por posiciones (F41), basta una pareja sin señal para que el grupo
  entero quede dudoso: nunca se enlaza a medias.
- **Qué lo sostiene:** medido contra la base del humano el mismo día: las 39 parejas
  que la detección ya había enlazado traen la señal (39 de 39), y las dos que él
  deshizo no la traen. Con los datos de ese día la regla nueva no deja ningún grupo
  dudoso (0): no añade trabajo, solo quita el fallo silencioso.
- **Lo que NO cubre:** el nombre del titular como señal (lo traen N26 y Openbank en
  la pierna de entrada). Sería más robusto, pero obligaría a guardar su nombre en
  la configuración; hoy no hace falta porque la pierna de salida siempre trae
  `TRANS`. Si un banco nuevo no lo trajera, se añade aquí la palabra que use.
- **Consecuencias:**
  - `TransferCandidate` gana `accountBank`, leído de `Account.bank` en la misma
    consulta de candidatos.
  - Un traspaso real sin ninguna de las dos señales (ni palabra ni banco) deja de
    enlazarse solo: aparece como dudoso y se enlaza a mano. Es el coste elegido:
    mejor una pareja de más que revisar que una suma falsa que nadie ve.

### ADR-037: Qué gasto es un recibo, cuál es una transferencia a una persona y cuánto cuesta un mes se decide al leer, en `recurring-expenses`, sin guardar nada

> **Revisado el 2026-10-25 por la feature 64 `retire-recurring-expenses`:** la ruta
> que decide este ADR, `GET /api/recurring-expenses`, **quedó retirada** y responde
> 404; la sustituye `GET /api/expenses-by-category` (ADR-041). El módulo
> `src/modules/recurring-expenses/` ya no existe, ni su sección del contrato (pasó a
> «Rutas retiradas» de `docs/api-contract.md`) ni su test de documentación. Lo que
> este ADR sacó a otros módulos sigue donde estaba y sin cambios:
> `isCountedExpense` (`movements.service.ts`), que usan las sumas y
> `GET /api/expenses-by-category`, y `transferWords` (`transfers.service.ts`), que
> usa la detección de traspasos. El resto del ADR se queda como historia.

> **Revisado el 2026-10-17 por la feature 59 `recurring-people-by-category`:** en la
> decisión 3, un gasto con palabra de transferencia o `bizum` solo va al grupo de
> transferencias a personas si no tiene categoría o su categoría se llama
> exactamente `Otros gastos` o `Transferencias a personas`; con cualquier otra
> categoría va al gasto variable de esa categoría. Deja de ser verdad la
> consecuencia de que una transferencia a una empresa solo sale del grupo con
> `excludedFromTotals`: sale poniéndole su categoría, y sigue en el total. Por qué:
> el banco escribe igual las transferencias a personas y a empresas, y el grupo
> salía inflado. Las dos categorías se reconocen por su nombre, como la importación
> reconoce `Otros gastos`; es la alternativa que este ADR descartó como regla
> única, y aquí solo decide entre dos grupos lo que la palabra del concepto ya
> había reconocido.

- **Fecha:** 2026-10-17
- **Estado:** aceptada (implementada en la feature #58 `recurring-expenses`, SDD;
  hoja aprobada por el humano el 2026-10-17). No revisa ningún ADR anterior.
- **Contexto:** el humano quiere ver cuánto le cuesta un mes: sus recibos uno por
  uno (también los anuales y los que salen una sola vez), lo que transfiere a
  personas, y el resto de su gasto por categoría, cada uno sumado por mes, con un
  total. Ningún importador escribe cómo se cobró un gasto (`paymentMethod` es
  siempre `null`), así que un recibo solo se puede reconocer por lo que escribió el
  banco en el concepto.
- **Decisión:**
  1. **Un solo `GET /api/recurring-expenses`**, en el módulo
     `src/modules/recurring-expenses/`, que lo calcula en cada petición con solo
     `findMany` y no guarda nada: ni tablas nuevas, ni categorías, ni reglas.
  2. **Los gastos que entran son exactamente los que la suma general cuenta como
     gasto.** La regla sale de `computeTotals` a una función exportada,
     `isCountedExpense(movement, deposits)` (`movements.service.ts`), y la usan las
     dos: fuera los movimientos de depósito (ADR-035), lo marcado con
     `excludedFromTotals`, las piernas de un traspaso, las aportaciones a un
     producto y todo lo que no sea `expense`. `computeTotals` no cambia de
     comportamiento.
  3. **Cada gasto va al primer grupo cuya regla cumple:** **recibo** si su concepto
     normalizado (`normalizeForMatch`) empieza por `recibo`, `recib` o `tributo` sin
     otra letra detrás; **transferencia a una persona** si tiene una de las palabras
     de transferencia de la detección de traspasos (`transferWords`, que pasa a
     exportarse desde `transfers.service.ts`; ADR-036) o la palabra `bizum`;
     **gasto variable** el resto, por su categoría (o sin categoría).
  4. **Los cargos de un recibo se juntan por las dos primeras palabras de su
     concepto** que quedan al quitar las palabras de recibo y toda palabra con una
     cifra (`billKey`): el banco corta el concepto a 30 caracteres y las grafías de
     un mismo proveedor difieren después de la segunda palabra.
  5. **La periodicidad de un recibo** (siete valores, de `once` a `annual`) sale de
     la mediana de los huecos entre sus meses con cargo, sobre toda su historia
     (`billPeriodicity`); es solo una etiqueta y no entra en ninguna suma.
  6. **Lo que cuesta un mes** es lo gastado en los **12 meses completos anteriores
     al mes en curso** (en hora de Madrid), entre 12, redondeado a céntimos; el
     total es la suma de esas partes ya redondeadas.
  7. **Los movimientos de cada entrada van en la misma respuesta**: los de un recibo
     de toda su historia; los de las transferencias a personas y del gasto variable,
     del periodo.
- **Alternativas descartadas:**
  - **Reconocer un recibo por su regularidad** (el mismo concepto en muchos meses):
    no cumple «aunque haya aparecido una sola vez» y mete como recibo un gasto con
    tarjeta muy frecuente.
  - **Usar `paymentMethod = direct_debit`:** ningún importador lo escribe.
  - **Reconocer las transferencias a personas por una categoría con ese nombre:**
    depende de un nombre que el humano puede cambiar, y hoy la mayoría no la tienen.
  - **Una consulta aparte para los movimientos de cada entrada:** una ruta más y una
    clave que mantener estable; embebidos cuesta menos.
  - **Guardar el resultado en una tabla:** habría que recalcularlo en cada
    importación y en cada cambio de categoría o de `excludedFromTotals`.
- **Consecuencias:**
  - Una sola respuesta a «qué es un gasto» en todo el backend: si cambia la regla de
    las sumas, esta consulta cambia con ella.
  - Dos recibos distintos cuyo concepto empiece por las mismas dos palabras salen
    como uno. Un banco que escriba sus recibos con otra palabra (p. ej. `adeudo`)
    no tendrá recibos hasta que se añada aquí; hoy no hay ninguno.
  - Las transferencias a empresas que el banco escribe con palabra de
    transferencia salen como transferencias a personas hasta que el humano las
    marque con `excludedFromTotals`, que las saca también de las sumas.
  - Contrato en `docs/api-contract.md` §`GET /api/recurring-expenses`; lo comprueba
    `src/modules/recurring-expenses/recurring-expenses.docs.test.ts`.

### ADR-038: De dónde salió la categoría de un movimiento se guarda en una columna (`categorySource`), y una regla solo reescribe la que puso `confirmAllMovements`

- **Fecha:** 2026-10-18
- **Estado:** aceptada (implementada en la feature #60
  `category-origin-and-rule-reapply`, SDD; hoja aprobada por el humano el
  2026-10-18). No revisa ningún ADR anterior.
- **Contexto:** desde el 2026-10-16, `confirmAllMovements` (al final de cada
  importación y en `POST /api/movements/confirm-all`) pone `Otros gastos` /
  `Otros ingresos` a todo lo que ninguna regla reconoció, y la categorización por
  reglas de la feature 43 solo miraba movimientos pendientes sin categoría. Una
  regla creada después ya no alcanzaba nada de lo que estaba en esas dos
  categorías, y el humano no quiere repasarlo a mano. A la vez, una regla no puede
  pisar nunca una categoría que el humano puso a mano, y en la base no queda rastro
  de quién puso cada categoría.
- **Decisión:**
  1. **Una columna nueva, `Movement.categorySource`** (enum `CategorySource`:
     `manual`, `rule`, `closing`), `null` exactamente cuando `categoryId` es `null`.
     La escriben, en el mismo `data` que `categoryId`, sus cuatro escritores:
     `updateMovement` y `bulkUpdateMovements` (`manual` con un `categoryId`
     numérico, `null` al quitarla), `confirmAllMovements` (`closing`) y
     `applyCategoryRules` (`rule`). Sin `CHECK` en la base: la coherencia la
     vigilan los cuatro escritores y sus tests.
  2. **Migración de datos aparte de la de esquema:** las raíz `Otros gastos`
     (`expense`) y `Otros ingresos` (`income`) → `closing`; todo lo demás con
     categoría → `manual` (lo que menos riesgo tiene de que una regla pise algo
     puesto a mano). No escribe `updatedAt`.
  3. **La pasada de categorización tiene dos alcances**
     (`categorizationEligibleWhere` en `category-rules.service.ts`): `pending`, el
     de siempre, que usan la importación y `POST /api/category-rules/apply` sin
     cambiar una línea (es el valor por defecto de `applyCategoryRules`); y
     `pendingAndClosing`, que añade los movimientos `expense` / `income` con
     `categorySource` `closing`. Ningún alcance incluye `manual` ni `rule`. La
     escritura de cada movimiento repite el `where` del alcance más el `id`, así que
     un movimiento al que el humano le puso la categoría entre la lectura y la
     escritura (ya `manual`) no se escribe.
  4. **`POST` y `PATCH /api/category-rules` ejecutan la pasada `pendingAndClosing`
     con todas las reglas** justo después de guardar la regla, y la devuelven en el
     campo nuevo `categorization`. La regla se guarda antes y aparte: la pasada no
     lanza nunca, así que un fallo suyo viaja en `categorization.error` con la
     regla creada; un 400/404/409 de la regla sale antes y no se recoloca nada.
     `DELETE` no ejecuta nada.
  5. **La comparación de una descripción con las reglas** sale a una función pura
     exportada, `matchingRules`, sin cambiar lo que hace. Con ella y con
     `categorizationEligibleWhere`, la feature 61 podrá contar lo que una regla
     recogería con el mismo código que luego lo mueve.
- **Alternativas descartadas:**
  - **Deducir el origen al leer** (la categoría es una de las dos genéricas →
    `closing`): no distingue la genérica que el humano eligió a mano, que es
    justo lo que no se puede pisar.
  - **Guardar el id de la regla que categorizó** (`categoryRuleId`): permitiría que
    cambiar o borrar una regla deshaga lo suyo, pero el humano no lo pidió y añade
    una relación con su política de borrado (`decisions.md` 🔴 4).
  - **Recolocar solo con `POST /api/category-rules/apply`:** el frontend tendría
    que encadenar dos peticiones y la de crear la regla no diría qué movió.
  - **Ejecutar solo la regla nueva:** un movimiento que casa con ella y con otra
    regla de otra categoría se escribiría sin detectar el choque, al revés que en
    la importación.
- **Consecuencias:**
  - Lo que categorizó una regla (`rule`) se queda donde está aunque la regla
    cambie o se borre.
  - Un movimiento `closing` que casa con reglas de dos categorías no se mueve y
    sale en `categorization.conflicts`.
  - Si el humano metió a mano algo en `Otros gastos` antes de esta feature, la
    migración lo deja `closing` y una regla podrá moverlo: no hay forma de
    distinguirlo (`decisions.md` 🔴 2).
  - `unmatched` de la respuesta de `POST` / `PATCH /api/category-rules` cuenta
    también los `closing` que no casan: es un número distinto del de
    `POST /api/category-rules/apply`.
  - Contrato en `docs/api-contract.md` (§`Movement` y §`POST /api/category-rules`);
    lo comprueba `src/modules/category-rules/category-rules.docs.test.ts`.

### ADR-039: Las reglas propuestas (`GET /api/category-rules/suggestions`) y lo que haría crear una regla (`GET /api/category-rules/preview`) se calculan al leer, con la misma función que decide qué escribe la categorización por reglas, y no guardan nada

- **Fecha:** 2026-10-18
- **Estado:** aceptada (implementada en la feature #61 `rule-suggestions`, SDD;
  hoja aprobada por el humano el 2026-10-18). Se apoya en ADR-038; no revisa
  ningún ADR anterior.
- **Contexto:** desde la feature 60, crear o cambiar una regla recoloca lo que el
  cierre automático dejó en `Otros gastos` / `Otros ingresos` (`categorySource`
  `closing`). Para sacar partido de eso, el humano quiere que la aplicación le
  enseñe qué reglas merece la pena crear y, antes de crear una, cuántos
  movimientos y cuáles recogería. Pidió dos cosas a la vez: que el número que ve
  sea **el que de verdad mueve la regla** al crearla, y que la aplicación **no cree
  reglas ni cambie categorías sola**.
- **Decisión:**
  1. **Una sola función decide qué escribe una regla.** El bucle de
     `applyCategoryRules` decidía, para cada movimiento leído, si se le escribe una
     categoría (reglas de una sola categoría), si es un choque (dos o más) o si no
     casa ninguna. Esa decisión sale a `planCategorization` (pura, en
     `category-rules.service.ts`), que recibe reglas con `id: number | null` (`null`
     = una regla que aún no existe). La lectura de reglas y movimientos sale a
     `readCategorizationInput(prisma, scope)`, y la forma de la respuesta a
     `toCategorizedMovement` / `toCategorizationConflict`. `applyCategoryRules` (la
     importación, `POST /api/category-rules/apply`, `POST` y `PATCH
     /api/category-rules`) y las dos consultas nuevas pasan por las mismas tres
     piezas; el comportamiento de `applyCategoryRules` no cambia.
  2. **`GET /api/category-rules/preview?matchText=…&categoryId=…`**
     (`previewCategoryRule`): las mismas validaciones que `createCategoryRule`
     (400, 404, y el 409 con el mensaje de `duplicateMatchTextMessage`, que usan
     los dos), sin escribir; lee como la pasada `pendingAndClosing`, añade al final
     la regla que aún no existe y responde lo que el `POST` respondería en
     `categorization`, con `ruleId: null` para ella.
  3. **`GET /api/category-rules/suggestions`** (`listRuleSuggestions`, en
     `category-rules.suggestions.ts`): de los movimientos del alcance
     `pendingAndClosing` que ninguna regla existente casa, saca un texto con
     `proposedMatchText` (normaliza, corta desde `concepto`, quita la palabra del
     banco antes de la barra, se queda con el primer tramo de palabras sin dígitos;
     siempre un trozo de la descripción normalizada). Por cada texto, los
     movimientos que contaría son los que `planCategorization`, con las reglas
     existentes más una regla con ese texto y una categoría que no es ninguna real,
     le daría a esa regla. No se propone un texto que ya es el `matchText` de una
     regla de cualquier tipo (es único en la tabla: crearla daría 409).
     Mínimo 5 caracteres y 3 movimientos; se quita la
     propuesta cuyos movimientos recoge otra mayor; `manualMatches` cuenta, sin
     incluirlos, los `manual` que contienen el texto.
  4. **Nada se guarda.** Las dos consultas leen y calculan en cada petición; no
     escriben movimientos (tampoco su `updatedAt`) ni reglas.
- **Alternativas descartadas:**
  - **Guardar las propuestas en una tabla** y recalcularlas al importar: cuadrar
    esa tabla con reglas y movimientos que cambian es justo lo que puede hacer que
    el número no coincida.
  - **Calcular en la consulta con un `ILIKE` de SQL:** rápido, pero es otra
    definición de «casa» (normalización, tipo, choques) que puede divergir de la
    que usa `applyCategoryRules`. Es lo que el humano pidió que no pase.
  - **Agrupar por descripción exacta**, sin sacar un texto: solo junta
    repeticiones idénticas; con números de tienda, referencias y textos libres de
    transferencias deja fuera buena parte.
  - **Proponer también la categoría** (por ejemplo, la de los `manual` que
    contienen el texto): el humano no lo pidió; elige él la categoría.
  - **Una sola ruta** que devuelva las propuestas y acepte un `matchText` opcional:
    mezcla en una ruta dos respuestas de forma distinta (una lista frente al
    resultado de una pasada); dos rutas se documentan y se prueban mejor.
- **Consecuencias:**
  - El número de una propuesta y el de `GET /api/category-rules/preview` coinciden
    con lo que mueve el `POST` siempre que entre las dos peticiones no cambien
    movimientos ni reglas.
  - Un movimiento que el texto recogería pero que ya casa con una regla existente
    no cuenta en la propuesta: al crear la regla chocaría o iría a la otra.
  - Lo que el banco corta (conceptos de tarjeta de unos 22 caracteres) o escribe de
    dos formas sale como dos propuestas; el humano las junta escribiendo un texto
    más corto en `GET /api/category-rules/preview`.
  - El coste de `GET /api/category-rules/suggestions` crece con textos candidatos ×
    movimientos del mismo tipo; no se ha medido con un volumen como el de la base
    del humano.
  - Contrato en `docs/api-contract.md` (§`GET /api/category-rules/suggestions` y
    §`GET /api/category-rules/preview`); lo comprueba
    `src/modules/category-rules/category-rules.docs.test.ts`.

### ADR-040: Si un movimiento es entre cuentas propias se decide al leer, con los textos que escribe el humano y nunca con el nombre del banco solo; lo único que se guarda es su decisión

> **Revisado el 2026-10-25 por la feature 64 `retire-recurring-expenses`:** la
> tercera de las «tres sumas» de la decisión 4, `getRecurringExpenses`
> (`GET /api/recurring-expenses`), quedó retirada. Desde la feature 63 lee el mismo
> mapa `getExpensesByCategory` (`GET /api/expenses-by-category`), y es ella la que
> comprueban ahora `own-accounts.totals.test.ts` y `own-accounts.docs.test.ts`.

- **Fecha:** 2026-10-20
- **Estado:** aceptada (implementada en la feature #62 `own-accounts`, SDD; hoja
  aprobada por el humano el 2026-10-20). Se apoya en ADR-035 (calcular al leer) y no
  revisa ningún ADR anterior: las exclusiones que ya había en las sumas siguen igual.
- **Contexto:** hasta la F62, el dinero que el humano mueve entre sus propias cuentas
  solo salía de las sumas si la detección de traspasos encontraba las dos piernas
  (ADR-036) o si él lo marcaba a mano con `excludedFromTotals` (F49). Una
  transferencia a una cuenta suya que no se importa (otro banco, una cartera, un
  fondo, un exchange) no tiene pareja, y cada importación traía movimientos de esos
  sin marcar. El humano pidió una tabla con sus cuentas y productos, de cualquier
  banco, con los textos con los que aparecen en los conceptos, y que lo que nombre una
  cuenta suya o a él mismo no cuente en las sumas, sin marcarlo; que una transferencia
  a otra persona cuente aunque vaya a un banco donde él tiene cuenta; y que lo no
  claro quede dudoso para resolverlo él.
- **Decisión:**
  1. **Tres tablas nuevas, escritas solo por el humano** desde
     `/api/own-accounts` (módulo `src/modules/own-accounts/`): `OwnAccount` (nombre,
     banco, número, tipo, fechas), `OwnAccountText` (los textos de cada fila) y
     `AccountHolderName` (las formas de su nombre). **Independientes** de `Account` y
     de `InvestmentProduct`: sin clave ajena y sin rellenarse solas. Número de cuenta y
     fechas son solo informativos.
  2. **El reconocimiento es una función pura**, `resolveOwnership`
     (`own-accounts.recognition.ts`): compara el concepto y cada texto en minúsculas,
     sin tildes y con todo lo que no es letra o cifra cambiado por un espacio, y por
     **palabras enteras**. En orden: la decisión del humano manda; una forma de su
     nombre o un texto que no es el nombre de un banco → `own`; solo nombres de banco
     → `doubtful` (salvo una pierna de traspaso o un marcado, que se quedan como
     estaban); nada → sin lectura. Un texto es el nombre de un banco si es igual al
     `bank` de cualquier fila de la tabla. El campo `bank` **nunca** casa con un
     concepto por sí solo.
  3. **Se calcula en cada lectura y no se guarda nada.** `readOwnership`
     (`own-accounts.service.ts`, solo `findMany`) lee la tabla, las formas y los
     movimientos y llama a la función pura. Vale igual para lo que ya estaba y para lo
     que entre en cada importación, sin volver a ejecutar nada.
  4. **Una sola regla en las tres sumas.** `computeTotals(movements, deposits,
     ownership)` e `isCountedExpense(movement, deposits, ownership)`
     (`movements.service.ts`) reciben el mapa; `listMovements`, `getOverview` y
     `getRecurringExpenses` lo leen con `readOwnership`. Orden en `computeTotals`:
     primero la regla de depósitos (ADR-035), después «sale de las sumas si su lectura
     es `own` o `mine`», después lo de siempre. Un dudoso **sigue contando**.
  5. **Lo único que se guarda en un movimiento es la decisión del humano**,
     `Movement.ownershipDecision` (`mine` / `not_mine` / `NULL`), escrita solo por
     `PATCH /api/movements/:id`. `PATCH /api/movements` (varios a la vez) no la
     admite.
  6. **El listado lo enseña y lo filtra:** `GET /api/movements` lleva `ownership` en
     cada movimiento, y `ownership=doubtful` entra en el `where` compartido como la
     lista de ids dudosos de ese momento, así que página, `total` y `totals` ven el
     mismo conjunto.
- **Alternativas descartadas:**
  - **Guardar el reconocimiento en una columna del movimiento**, escrita al importar
    y reescrita al cambiar la tabla: obliga a repasar toda la base cada vez que el
    humano toca un texto y a acordarse de llamarlo en dos sitios; si uno se olvida,
    las sumas salen mal sin aviso.
  - **Reconocer por el banco de la cuenta o por el nombre del banco solo:** el humano
    lo descartó; una transferencia a otra persona del mismo banco dejaría de contar.
  - **Una casilla por fila, «en este banco solo tengo cuentas yo»,** para no dejar
    dudoso lo que solo nombra el banco: descartada por el humano en la hoja.
  - **Que un dudoso no cuente hasta resolverlo:** las sumas cambiarían sin que él lo
    haya decidido.
  - **Enlazar la tabla con `Account` / `InvestmentProduct` y sembrarla en la
    migración:** la mitad de lo que el humano quiere dar de alta no está en ninguna de
    las dos, y el reconocimiento solo necesita textos.
- **Consecuencias:**
  - No cambia el `amount`, el `type`, el `balanceAfter` ni el `balance` de nada, ni
    `transferId`, `excludedFromTotals` ni las parejas que forma la detección de
    traspasos. Las 55 marcas a mano se quedan como están.
  - Hasta que el humano rellene la tabla y las formas de su nombre, ninguna suma
    cambia.
  - Si el banco recorta su nombre de una forma que no escribió, ese movimiento cuenta
    como de otra persona sin avisar. Si pone como texto el nombre de un banco donde
    otra persona de su familia tiene cuenta, todo lo que lo nombre saldrá dudoso.
  - Cada lectura de las tres sumas lee además todas las descripciones (1.667
    movimientos medidos el 2026-10-20); con la tabla y las formas vacías solo lee los
    movimientos con decisión.
  - `OwnAccount.name`, `OwnAccount.accountNumber`, `OwnAccountText.text` y
    `AccountHolderName.name` entran en los textos que compara
    `src/no-real-data.test.ts`; `OwnAccount.bank` va a las no comparadas, como los
    demás nombres de banco.
  - Contrato en `docs/api-contract.md` (§`OwnAccount`, las cinco rutas de
    `/api/own-accounts` y §Movimientos entre tus cuentas en las sumas); lo comprueba
    `src/modules/own-accounts/own-accounts.docs.test.ts`.

### ADR-041: El gasto por categoría se agrupa al leer, con `isCountedExpense`, y el corte fijo/variable es una marca del humano en `Category`

> **Revisado el 2026-10-25 por la feature 64 `retire-recurring-expenses`:**
> `GET /api/recurring-expenses` **quedó retirada** (responde 404; pasó a «Rutas
> retiradas» de `docs/api-contract.md`), porque el frontend dejó de usarla en su
> feature 37. Dejan de ser verdad la frase del estado («sigue funcionando igual
> hasta que se retire») y la consecuencia de que la ruta vieja «queda viva»; el
> cabo suelto 29 de `docs/roadmap.md` lo cerró esta feature.

- **Fecha:** 2026-10-21
- **Estado:** aceptada (implementada en la feature #63 `expenses-by-category`, SDD;
  hoja aprobada por el humano el 2026-10-21). Se apoya en ADR-035, ADR-037 (la
  función `isCountedExpense`) y ADR-040, y no revisa ninguno: `GET /api/recurring-expenses`
  sigue funcionando igual hasta que se retire.
- **Contexto:** la consulta de las features 58 y 59 (`GET /api/recurring-expenses`,
  ADR-037) no le sirve al humano: elige los recibos por el concepto que escribe el
  banco, y eso falla cuando el banco cambia el concepto o dos pólizas lo comparten, y
  su «lo que cuesta al mes» es una media de 12 meses, no lo gastado en un mes. Las
  categorías, en cambio, las controla él y ya están revisadas (F60, F61, F62). Pidió
  ver lo gastado por categoría en un mes o en un año natural, compararlo con el mes
  anterior, con el mismo mes del año anterior o con el año anterior, y separarlo en
  fijo y variable según marque él cada categoría.
- **Decisión:**
  1. **Un solo `GET /api/expenses-by-category`**, en el módulo
     `src/modules/expenses-by-category/`, que lo calcula en cada petición con solo
     `findMany` y no guarda nada. Con `month` o `year` (excluyentes) y, solo con
     `month`, `compare` (`previous-month` / `same-month-last-year`): una comparación
     por petición.
  2. **El gasto que entra es exactamente el que suma `GET /api/overview`.** Cada
     gasto pasa por `isCountedExpense(movement, deposits, ownership)`
     (`movements.service.ts`) con las mismas lecturas que el resumen del mes
     (`readDepositMovements` sobre toda la historia y `readOwnership`). No se
     reescribe ninguna condición de esa regla en el módulo nuevo, así que el total
     de un mes es el `period.totals.expense` de ese mes por construcción.
  3. **Se agrupa solo por `categoryId`.** Una subcategoría es su propia línea; los
     gastos sin categoría van a una línea con `category: null`; una categoría cuyo
     gasto que entra es 0 en los dos periodos no sale.
  4. **El corte fijo/variable es una columna nueva, `Category.isFixed`**
     (`Boolean`, `false` por defecto, migración `20261021120000_category_is_fixed`),
     que solo escribe el humano con `PATCH /api/categories/:id`. El backend no
     decide qué es fijo. No se hereda de la categoría padre.
  5. **Los periodos:** un mes con el anterior o con el mismo del año anterior; un
     año cerrado con el anterior entero, y `monthlyAmount` = lo gastado entre 12;
     el año en curso, de enero al mes de hoy (hora de Madrid) con los mismos meses
     del año anterior, y entre esos meses.
  6. **Los movimientos de cada línea van en la misma respuesta**, solo los del
     periodo pedido y solo los que entran, para que sumen lo de la línea.
- **Alternativas descartadas:**
  - **Arreglar `GET /api/recurring-expenses`** (agrupar por categoría y quitar la
    media de 12 meses): su forma (recibos, transferencias a personas, gasto
    variable) es justo lo que el humano descartó, y cambiarla rompería a la vez la
    pantalla del frontend que hoy la usa.
  - **Dar solo la forma de pedir los movimientos a `GET /api/movements`:** esa lista
    trae también lo que no cuenta (por ejemplo, las aperturas de depósito en
    `Otros gastos`) y no sumaría lo de la línea.
  - **Las dos comparaciones del mes en una sola respuesta:** duplica cada campo de
    la línea; el frontend pide dos veces.
  - **Guardar los resultados en una tabla por mes y categoría:** habría que
    recalcularla con cada cambio de categoría, de marca o de la tabla de cuentas
    propias; al leer cuadra siempre (como ADR-040).
  - **Comparar el año en curso con el año anterior entero:** hasta diciembre casi
    todo saldría bajando.
- **Consecuencias:**
  - Hasta que el humano aplique la migración en su base y marque sus categorías
    fijas, todo el gasto sale en `variable`.
  - Si cambia la regla de las sumas, esta consulta cambia con ella, como
    `GET /api/recurring-expenses` y `GET /api/overview`.
  - Un año con meses sin importar divide igual entre 12: la respuesta no avisa.
  - `GET /api/recurring-expenses` queda viva hasta que el frontend use la consulta
    nueva; después se retira en una feature del backend (cabo suelto 29 de
    `docs/roadmap.md`).
  - Contrato en `docs/api-contract.md` §`GET /api/expenses-by-category`, §`Category`
    y §`PATCH /api/categories/:id`; lo comprueba
    `src/modules/expenses-by-category/expenses-by-category.docs.test.ts`.

### ADR-042: Todo lo que un extracto escribe en la base va en una transacción por archivo, y si algo falla no queda nada de ese archivo

- **Fecha:** 2026-11-02
- **Estado:** aceptada (implementada en la feature #66 `import-statement-all-or-nothing`,
  SDD; hoja aprobada por el humano el 2026-11-02). Revisa el punto 5 del ADR-031.
- **Contexto:** cabo suelto 26 de `docs/roadmap.md`. `importStatement`
  ([`src/modules/import/import.service.ts`](../src/modules/import/import.service.ts))
  escribía cada paso con el cliente global: si fallaba la comprobación de saldo o
  el guardado de avisos después de guardar los movimientos, el archivo salía
  `failed` pero sus movimientos (y la cuenta, si se acababa de crear, y el ancla)
  se quedaban en la base. Reintentar era seguro, pero la base quedaba a medias con
  un archivo que decía haber fallado.
- **Decisión:**
  1. **Una transacción de la base de datos por archivo de extracto**
     (`deps.prisma.$transaction(async (tx) => …)`), desde `resolveAccount` hasta
     `persistImportWarnings`, en el mismo orden de antes. Leer el archivo y
     comprobar que trae movimientos van **fuera**: no escriben, y un archivo vacío o
     ilegible no abre ninguna.
  2. **Las nueve funciones que escriben o leen dentro** reciben el tipo
     `TransactionClient` ([`src/lib/prisma.ts`](../src/lib/prisma.ts)): `resolveAccount`,
     `findOrCreateAccountFromMetadata`, `persistMovements`,
     `backfillMissingBalances`, `readStoredAnchor`, `anchorAccountIfMissing`,
     `readAccountAnchor`, `findStatementBalanceMismatch` (por
     `StatementBalanceCheckDeps.prisma`) y `persistImportWarnings`. El cliente
     global también es de ese tipo, así que los llamantes que ya existían no cambian.
  3. **`persistImportWarnings` deja de abrir su propia transacción**: hace sus
     `upsert` uno detrás de otro, dentro de la de `importStatement`, que es su único
     llamante de producción.
  4. **Tiempo máximo de 60 s** (`STATEMENT_TRANSACTION_TIMEOUT_MS`). Prisma 7 corta
     a los 5 s si no se dice nada, y reimportar un extracto largo hace una consulta
     por línea con saldo (`backfillMissingBalances`). No está medido con datos
     reales.
  5. **Un archivo `failed` se informa sin cuenta y con todo a cero**
     (`failedStatementResult`): `account: null`, `imported`, `duplicates` y
     `balancesFilled` a `0`, `anchored: false`, `balanceMismatches: []`; conserva
     sus filas ilegibles y el error.
  6. **Un descuadre sigue sin hacer fallar el archivo**: se guarda como aviso, como
     desde la feature 48. Lo que deshace el archivo es que la comprobación **no se
     pueda hacer** (que lance un error).
- **Alternativas descartadas:**
  - **Una transacción por llamada a `POST /api/import`** (todos los archivos o
    ninguno): contradice la decisión del humano de deshacer solo el archivo que
    falla, y tendría la base bloqueada mientras dura toda la importación.
  - **Mover a `procesados/` dentro de la transacción:** si Drive mueve y luego la
    base falla al confirmar, el archivo acaba en `procesados/` sin nada guardado y
    nadie lo reintenta.
  - **Borrar a mano lo escrito si algo falla:** habría que saber qué filas eran
    nuevas, qué saldos se rellenaron y si la cuenta se creó, y un fallo en el propio
    borrado dejaría la base a medias otra vez.
  - **Que `persistImportWarnings` decida si abre transacción según el cliente que
    recibe:** una función que se comporta distinto según el tipo de cliente es más
    difícil de leer que «la transacción la pone quien llama».
  - **Dejar los 5 s por defecto:** convertiría en fallo una reimportación grande que
    hoy entra.
- **Consecuencias:**
  - Si cualquier paso de un extracto falla, no quedan sus movimientos, ni la cuenta
    si se creó con él, ni el ancla si la fijó él, ni los saldos que rellenó, ni sus
    avisos. Los demás archivos de la misma importación que entraron se quedan.
  - **Si todo se guardó y lo único que falla es moverlo a `procesados/`, lo guardado
    se queda**, como antes: el archivo sale `failed` y reintentarlo no duplica nada.
  - Si un extracto tardase más de 60 s en guardarse, saldría `failed` sin dejar
    nada. Lo comprueba el humano con su extracto más largo (deber en
    `docs/roadmap.md`).
  - Lo que corre después de todos los archivos (traspasos, reglas de categoría y el
    cierre a `Otros gastos` / `Otros ingresos`) no cambia ni entra en la
    transacción. La importación de archivos de producto tampoco cambia.
  - Sin migraciones. Contrato en `docs/api-contract.md` §`POST /api/import`.

### ADR-043: Lo que gana cada inversión desde que se abrió se lee en una ruta propia, a fecha de hoy, con las fotos tal como están y la regla de los depósitos de la F50; un depósito vivo reparte su ganancia esperada por días y entra en el total con su capital

- **Fecha:** 2026-11-04
- **Estado:** aceptada (implementada en la feature #67 `investments-gains`, SDD;
  hoja aprobada por el humano el 2026-11-04).
- **Contexto:** la pantalla de inversiones del frontend (su feature 40) tiene que
  enseñar de forma simple cuánto se gana o se pierde con cada inversión, y el
  backend solo daba la foto del mes que se le pidiera
  (`GET /api/investments/overview`). Encargo del leader del frontend y decisiones
  del humano del 2026-11-03 (las cuentas no salen; los cerrados aparte y sin
  sumar; el total solo de lo vivo), cambiadas en la puerta del spec el 2026-11-04
  (un depósito vivo es inversión y su ganancia entra en el total).
- **Decisión:**
  1. **Ruta nueva, `GET /api/investments/gains`**, sin parámetros y a fecha de hoy
     en Madrid (`todayInMadridAsDate()`). La función es `getInvestmentGains`, en
     [`src/modules/investments/investments.service.ts`](../src/modules/investments/investments.service.ts):
     es el único archivo que puede nombrar las tablas de inversiones
     (`src/architecture.test.ts`). Solo `find*`: no escribe nada.
  2. **Salen fondos, ETF, carteras gestionadas y depósitos**; ningún
     `savings_account`.
  3. **Vivo o cerrado por la fecha de cierre**: `closedAt` en lo que fluctúa; en un
     depósito, la más temprana de `closedAt` y `maturityDate`. Cerrado si es ≤ hoy,
     con esa fecha en `closedOn`.
  4. **Lo que fluctúa usa su foto tal como está** (ADR-012): la más reciente con
     fecha ≤ hoy si está vivo, o ≤ su `closedAt` si está cerrado, sea del mes que
     sea; `currentValue` = `marketValue` y `uninvestedCash` aparte.
  5. **Un depósito vivo reparte su ganancia esperada por días naturales**:
     `expectedGain × d / D` (`d` de `openedAt` a hoy, acotado a `[0, D]`; `D` de
     `openedAt` a `maturityDate`), redondeado al céntimo con el medio hacia arriba.
     Vale `principal + gain`, y su `principal` cuenta como invertido.
  6. **Un depósito cerrado sigue la regla de la F50 llamándola**
     (`getDepositEarnings`), no copiándola: `matured` da lo ganado y el importe del
     vencimiento; `maturity_not_found`, `ambiguous` y `below_principal` pasan a
     `reason` sin cifra; `cancelled` (cancelado antes de vencer) sale con ganancia
     `"0.00"` y su `principal` como valor.
  7. **Lo que no se puede sacar es `null` con un motivo** de una lista cerrada de
     siete (`no_photo`, `gain_not_reported`, `gain_percent_not_reported`,
     `maturity_not_found`, `ambiguous`, `below_principal`, `missing_conditions`),
     nunca `0`.
  8. **El total es solo de `live`**: suma de los `gain` no nulos, sobre la suma de
     los `invested` de esos mismos productos; % = ganancia / invertido × 100 a dos
     decimales, `null` si no entra ninguno. Lo que no entra se lista en
     `total.excluded`.
- **Alternativas descartadas:**
  - **Ampliar `GET /api/investments/overview`** (p. ej. `?since=opened`): es una
    vista de un mes y su `periodGain` es variación de un mes; darle también lo
    acumulado le daría dos significados a la misma respuesta y rompería lo que el
    frontend ya consume.
  - **Dejar fuera del total los depósitos vivos** (propuesta inicial): rechazada
    por el humano el 2026-11-04, un depósito vivo es inversión.
  - **Sumar la `expectedGain` entera de un depósito vivo**: el humano eligió el
    reparto por días. **Repartir con la TAE a interés compuesto**: más fino en
    teoría, pero se aparta de `expectedGain`, que es la cifra que escribe el humano.
  - **`currentValue` = `marketValue + uninvestedCash`** (como `GET /api/net-worth`):
    dejaría de cumplirse `invested + gain = currentValue` con las cifras guardadas.
  - **Rehacer la búsqueda del vencimiento** dentro de la consulta nueva: dos copias
    de la misma regla que acabarían separándose.
  - **Un archivo de servicio propio** (`investments.gains.ts`): lo impide la
    comprobación de `src/architecture.test.ts` que solo deja nombrar las tablas de
    inversiones desde `investments.service.ts`.
- **Consecuencias:**
  - Un depósito vencido sin `closedAt` cuenta aquí como cerrado, pero
    `GET /api/net-worth` lo sigue sumando con `matured_not_closed`. A propósito:
    allí importa dónde está el dinero; aquí, si el producto terminó.
  - Lo que vale hoy un depósito vivo es aquí `principal` + ganancia repartida, y en
    `GET /api/net-worth` solo el `principal`: no coinciden hasta que vence.
  - Un depósito cancelado sale siempre con ganancia 0: la consulta no mira el
    extracto, así que si un banco pagara algo al cancelar no se vería aquí.
  - Un fondo vendido solo sale en `closed` si su archivo lleva la fecha de cierre:
    dejar de subirlo no lo cierra.
  - `GET /api/investments/overview`, `GET /api/investments/deposits` y
    `GET /api/net-worth` no cambian. Sin migraciones. Contrato en
    `docs/api-contract.md` §`GET /api/investments/gains`.

### ADR-044: El día de la última importación se guarda en una columna de la cuenta y otra del producto, y los huecos se calculan al leer: en una cuenta, más de 31 días entre dos importaciones distintas; en un producto, meses enteros sin foto

- **Fecha:** 2026-11-08
- **Estado:** aceptada (implementada en la feature #69 `last-imports`, SDD; hoja
  aprobada por el humano el 2026-11-08).
- **Contexto:** el humano quiere ver, para cada cuenta y cada producto vivo, hasta
  qué fecha hay datos y qué día se importó por última vez, y que se le diga qué
  falta. La base sabía la fecha de los datos (`bookingDate`, la fecha de cada
  foto), pero no cuándo se importó cada cosa: un extracto de Revolut sin
  movimientos nuevos no dejaba ninguna fila, y el `updatedAt` de un producto se
  mueve también al renombrarlo a mano (2026-11-08).
- **Decisión:**
  1. **Dos columnas, no una tabla.** `Account.lastImportedAt` e
     `InvestmentProduct.lastImportedAt` (`DateTime?`, el instante). Solo las escribe
     el importador, dentro de la transacción del archivo: `importStatement` (también
     cuando todos los movimientos ya estaban) y `upsertProduct`, a través de los
     tres escritores de producto. Un archivo que falla no las mueve. El reloj se
     inyecta (`now`) para los tests.
  2. **La consulta es una ruta propia, `GET /api/last-imports`**, módulo
     `src/modules/last-imports/`, sin parámetros y a fecha de hoy en Madrid. Las
     tablas de inversiones las lee `listProductsForLastImports`, en
     `investments.service.ts` (único archivo que puede nombrarlas,
     `src/architecture.test.ts`); el módulo nuevo decide con funciones puras
     (`closingDate`, `missingPhotoMonths`, `accountGaps`). Solo `find*`.
  3. **Producto vivo:** sin fecha de cierre, o con ella posterior a hoy; la fecha de
     cierre es la más temprana escrita entre `closedAt` y `maturityDate`, sea del
     tipo que sea (la regla de la F67). Con `maturityDate` (futura) no se espera
     cada mes y no tiene huecos; sin ella, sí. Las cuentas se esperan siempre.
  4. **Hueco en una cuenta:** dos movimientos seguidos (orden `bookingDate`,
     posición dentro del día, `id`) de **importaciones distintas** y separados más
     de 31 días (`ACCOUNT_GAP_DAYS`). Dos movimientos son de la misma importación si
     comparten `createdAt`: un archivo los guarda todos en un solo `createMany`
     (medido en la base del humano el 2026-11-08). Dentro de un mismo archivo no hay
     hueco nunca: el banco ya cubrió ese periodo.
  5. **Hueco en un producto:** cada racha de meses naturales sin foto entre el mes
     de la primera y el de la última, en toda su historia.
  6. **`importedAt` se publica como el día en Madrid** del instante guardado.
  7. **Lo importado antes de la feature se rellena con `createdAt`** en una migración
     solo de datos (`20261108120100_last_imported_at_backfill`): en la cuenta, el
     `createdAt` más reciente de sus movimientos; en el producto, el más reciente
     entre el suyo y el de sus fotos. Nunca `updatedAt`. Solo toca lo que está a
     `NULL`.
- **Alternativas descartadas:**
  - **Una tabla con una fila por archivo importado:** daría historial y el periodo
    que cubre cada archivo, pero se pide solo la última fecha, el pasado no se puede
    rellenar con nombres de archivo y el `createdAt` de los movimientos ya separa
    una importación de otra.
  - **Leer el periodo que escribe cada extracto:** sería lo exacto, pero ningún
    parser lo lee y no se han abierto los archivos reales de los cinco bancos.
  - **Sacar la fecha de importación al leer** (`MAX(createdAt)`): no ve una
    importación sin movimientos nuevos.
  - **El `updatedAt` del producto o de la foto:** se mueve por cambios que no son
    importaciones.
  - **Umbral de 20 días:** con los datos del 2026-11-08 sacaría dos huecos en una
    cuenta con pocos movimientos que no se sabe si son reales.
  - **La ruta bajo `/api/import`** (`GET /api/import/status`): el módulo de
    importación es el que escribe; esta consulta mezcla cuentas e inversiones, como
    `net-worth`, y va en módulo propio.
- **Consecuencias:**
  - Solo se guarda la última importación: no se puede ver qué se importó en un mes
    concreto. Si hace falta, es una tabla nueva.
  - Un mes olvidado en una cuenta casi sin movimientos puede no salir como hueco
    (si el salto entre dos importaciones no pasa de 31 días).
  - Lo importado antes de la feature sale con el día en que entraron sus filas más
    recientes; una foto vuelta a subir después sale con el día de la primera vez.
  - Un depósito vencido sin `closedAt` no sale aquí, como en
    `GET /api/investments/gains`, pero `GET /api/net-worth` lo sigue sumando con
    `matured_not_closed`.
  - `POST /api/import` responde lo mismo y ninguna otra ruta cambia. Contrato en
    `docs/api-contract.md` §`GET /api/last-imports`; columnas en
    `docs/data-model.md`.

### ADR-045: Un archivo de producto con un `name` nuevo y el mismo banco, tipo y día de apertura que un producto guardado se rechaza antes de escribir nada

- **Fecha:** 2026-11-09
- **Estado:** aceptada (implementada en la feature #70 `product-file-same-opening`,
  SDD; hoja aprobada por el humano el 2026-11-09).
- **Contexto:** la clave natural de un producto es `(bank, name)` (ADR-012), así que
  un archivo con el `name` viejo o mal copiado crea un producto **nuevo** y parte la
  serie. Pasó en la importación del 2026-11-09 y hubo que arreglarlo a mano en la
  base. El humano pide que ese archivo se rechace.
- **Decisión:**
  1. **Cuándo se rechaza:** el `name` del archivo no existe en ese banco (comparado
     carácter a carácter, como la clave única) y ya hay al menos un producto del
     **mismo banco** (el de la carpeta, ADR-009), del **mismo `type`** y con la
     **misma `openedAt`**. Vale para los cinco tipos, depósitos incluidos, y también
     si el producto guardado está cerrado (`closedAt`). Un producto guardado con
     `openedAt` a `NULL` nunca coincide.
  2. **Qué pasa:** el archivo sale `failed` con el código nuevo `SAME_OPENING_PRODUCT`
     (`SameOpeningProductError`, 422), no se guarda nada, no se mueve a
     `procesados/` y el mensaje nombra el producto (o los productos) con el que
     coincide y pide corregir el `"name"`. El resto de archivos sigue.
  3. **Dónde:** en `importProductFile` (`src/modules/import/import.service.ts`),
     después de la comprobación de la F53 y antes de `persistProductSnapshot`. La
     consulta es `findSameOpeningProducts`, en `investments.service.ts` (único
     archivo de `src/` que puede nombrar la tabla de productos,
     `src/architecture.test.ts`). Solo `find*`.
  4. **Los escritores no cambian** (`persistProductSnapshot`, los tres de debajo y
     `upsertProduct`): un archivo cuyo `name` ya existe se importa exactamente igual
     que antes, aunque haya otro producto del mismo día.
- **Alternativas descartadas:**
  - **Comprobar dentro de `upsertProduct`, en la transacción del escritor:** cerraría
    el caso de dos importaciones a la vez, pero cambia los tres escritores y los
    tests que los llaman directamente.
  - **Reutilizar `DUPLICATE_PRODUCT_FILE` o `VALIDATION_ERROR`:** el primero es el
    choque entre dos archivos de la misma importación; el segundo, un archivo mal
    escrito. Aquí el archivo puede estar bien escrito y el choque es con la base.
  - **Renombrar o juntar productos automáticamente:** el humano no lo quiere.
  - **Dejar fuera los depósitos:** el archivo del vencimiento se escribe a mano
    meses después y un `name` mal copiado crearía un depósito que nunca se cierra.
- **Consecuencias:**
  - Dos productos del mismo banco y tipo abiertos el mismo día con nombres
    distintos no pueden entrar los dos: el segundo se rechaza hasta cambiar esta
    regla. Medido el 2026-11-09: ningún producto de la base comparte banco, tipo y
    `openedAt` con otro.
  - Un renombrado que además cambie la `openedAt` del archivo sigue creando un
    producto nuevo sin avisar.
  - Dos llamadas a `POST /api/import` lanzadas a la vez no se ven entre sí, igual
    que en la F53.
  - Sin migración, sin columna y sin ruta nueva. Contrato en `docs/api-contract.md`
    §`POST /api/import`.

### ADR-046: Una compra de inversión de MyInvestor se reconoce al leer, por no ser ninguno de los conceptos fijos del banco, y no suma

- **Fecha:** 2026-11-10
- **Estado:** aceptada (implementada en la feature #71
  `myinvestor-investment-purchases`, SDD; hoja aprobada por el humano el
  2026-11-10). Se añade a ADR-035 (depósitos) y ADR-040 (cuentas propias) y no
  revisa ninguno: sus reglas siguen igual y van antes y después de esta.
- **Contexto:** una compra de un fondo o de un ETC desde la cuenta de MyInvestor
  es un `expense` del extracto, y contaba como gasto en las tres sumas (los
  `totals` de `GET /api/movements`, los `period.totals` de `GET /api/overview` y
  el gasto de `GET /api/expenses-by-category`) hasta que el humano la marcaba a
  mano o daba de alta un texto para ese producto en la tabla de cuentas propias.
  Pidió que pase sola, al importar, también con un producto que la aplicación no
  conoce.
- **Decisión:**
  1. **Qué es una compra:** un `expense` de una cuenta con `bank = 'myinvestor'`,
     sin `transferId`, cuyo concepto **no empieza por ninguno de los seis
     conceptos fijos del banco**: `SUSCRIPCION PREMIUM`,
     `IVA SUSCRIPCION PREMIUM`, `RET. REMUNERACION PREMIUM`, `APERTURA DEP`,
     `APORTACION AUTOMATICA CARTERA`, `APORTACION A MI CARTERA` (quitados los
     espacios iniciales, sin distinguir mayúsculas ni tildes, con los espacios
     repetidos como uno). Un `income` nunca es compra: las ventas y los
     reembolsos quedan para cuando llegue la primera línea real.
  2. **Con certeza o sin ella:** `certain: true` si el concepto acaba en `@` y un
     número de participaciones; `false` en el resto. Las dos dejan de sumar
     igual; `false` solo avisa.
  3. **Dónde vive:** la lista y la regla de `certain` son conocimiento del banco y
     viven en `classifyMyinvestorInvestmentPurchase`
     (`src/modules/myinvestor/myinvestor.investment-purchase.ts`, función pura).
     Llegan a los demás módulos por un **cuarto registro de `src/app.ts`**,
     `investmentPurchaseMatchers`, gemelo de `depositMaturityMatchers` (ADR-015:
     solo `app.ts` nombra bancos; lo vigila `src/architecture.test.ts`).
  4. **Se calcula en cada lectura y no se guarda nada**, como ADR-035 y ADR-040.
     `readInvestmentPurchases` (`src/modules/movements/movements.investment-purchases.ts`,
     solo `findMany`; con el registro vacío no consulta) devuelve un mapa
     `id de movimiento → { certain }`, y `resolveInvestmentPurchases` es la parte
     pura. Vale igual para las compras ya guardadas y para las que entren en la
     siguiente importación, sin migración.
  5. **Una sola regla en las tres sumas.** `computeTotals` e `isCountedExpense`
     (`movements.service.ts`) reciben el mapa como **cuarto parámetro,
     obligatorio**: un llamador que lo olvide no compila, en vez de sumar compras
     en silencio. `listMovements`, `getOverview` y `getExpensesByCategory` lo leen.
     Orden en `computeTotals`: regla de depósitos → compra (no suma nada, tenga o
     no marca u `ownership`) → `ownership` → lo de siempre.
  6. **El listado lo enseña:** cada movimiento de `GET /api/movements` lleva
     `investmentPurchase` (`null` o `{ certain }`). Solo viaja ahí, como `deposit`
     y `ownership`. `hideNotCounted` (F68) no cambia: una compra sin marcar ni
     emparejar sale siempre.
- **Alternativas descartadas:**
  - **Escribir `excludedFromTotals = true` al importar:** confunde la marca del
    humano con la del importador, no arregla las compras ya guardadas y
    contradice ADR-040 (lo único que se guarda es la decisión del humano).
  - **Escribir `productId` al importar:** una compra de un producto nuevo no tiene
    archivo de producto con el que enlazar.
  - **Reconocer solo por forma positiva** (solo `@ n`, o una lista de gestoras):
    `@ n` no reconoce las compras de un fondo, y una lista de gestoras falla con la
    primera gestora nueva.
  - **Reutilizar `depositMaturityMatchers`** con un método más: mezcla en un nombre
    de depósitos algo que no lo es.
- **Consecuencias:**
  - No hay forma de devolver a las sumas, desde la aplicación, un gasto de verdad
    que la regla tome por compra (un pago con la tarjeta de MyInvestor, una
    transferencia a otra persona): se arregla añadiendo su concepto a la lista, que
    es un cambio de código. Un concepto fijo nuevo del banco se comporta igual
    hasta que se añada.
  - No cambia el `amount`, el `type`, el `balanceAfter` ni el `balance` de nada,
    ni `excludedFromTotals`, `ownershipDecision` o los textos de la tabla de
    cuentas propias. Las compras que ya estaban marcadas o reconocidas siguen
    igual de fuera.
  - Cada lectura de las tres sumas lee además los `expense` sin `transferId` de las
    cuentas de MyInvestor.
  - Sin migración, sin columna y sin ruta nueva. Contrato en
    `docs/api-contract.md` (§`GET /api/movements` y §Compras de inversión de
    MyInvestor en las sumas); lo comprueba
    `src/modules/movements/movements.investment-purchases.docs.test.ts`.

### ADR-047: Lo que necesita que lo mire el humano se reúne al leer, con los lectores que ya existen; el informe de la importación lleva lo que pasó a pendiente durante esa importación, comparando antes y después, sin guardar nada

- **Fecha:** 2026-12-02
- **Estado:** aceptada (implementada en la feature #72 `review-after-import`, SDD;
  hoja aprobada por el humano el 2026-12-02). Se apoya en ADR-035 (depósitos),
  ADR-040 (cuentas propias), ADR-044 (tramos sin datos) y ADR-046 (compras de
  MyInvestor) y no revisa ninguno.
- **Contexto:** la app ya detecta siete tipos de cosas dudosas —movimientos
  dudosos de cuenta propia (F62), compras de MyInvestor sin certeza (F71),
  movimientos de depósito dudosos (F57), descuadres de saldo y filas que el parser
  no pudo leer (F48), traspasos con más de una pareja posible (F40/F49) y tramos sin
  datos (F69)—, pero cada uno se ve en una pantalla distinta. El humano quiere
  verlos en un solo sitio después de cada importación, saber cuáles han entrado con
  esa importación, y que lo que no resuelve se siga viendo después. No quiere que se
  detecte nada nuevo, que la app resuelva nada sola ni que cambie ninguna suma.
- **Decisión:**
  1. **Un módulo nuevo que reúne, no que detecta:** `src/modules/needs-attention/`,
     con una ruta de solo lectura, `GET /api/needs-attention`, sin parámetros, a
     fecha de hoy en Madrid. `readNeedsAttention` llama a los lectores que ya
     existen, sin copiarlos: `readOwnership`, `readDepositMovements`,
     `readInvestmentPurchases`, `listPendingWarningsOnly`, `listAmbiguousTransfers`
     y `getLastImports`. Los movimientos elegidos se leen con un solo `findMany` y se
     serializan con `toListedMovement`, la misma función que usa `listMovements`
     (extraída de ella en esta feature), así que tienen la forma de
     `GET /api/movements`. Solo `find*`: no escribe nada.
  2. **Las mismas reglas que las pantallas de hoy.** El módulo recibe de `src/app.ts`
     los mismos registros de banco que `GET /api/movements`
     (`depositMaturityMatchers` e `investmentPurchaseMatchers`, ADR-015), así que no
     puede decir que algo es dudoso y que la lista de movimientos diga otra cosa.
  3. **Siete listas y `total`.** Un movimiento dudoso por dos motivos sale en las dos
     listas y cuenta dos; un grupo de traspasos cuenta uno y un tramo cuenta uno.
  4. **El informe de `POST /api/import` lleva el bloque `needsAttention`.**
     `importPending` llama a `readNeedsAttention` **antes** del bucle de archivos
     (fuera de toda transacción de archivo) y **después** del cierre automático, con
     un mismo `today` para las dos lecturas. `diffNeedsAttention` (pura) se queda con
     lo que está en la segunda y no en la primera, comparando por el `id` del
     movimiento, el `id` del aviso, los `id` ordenados de los movimientos de un grupo
     de traspasos, y la cuenta o el producto más los dos extremos de un tramo.
     `newCount` cuenta lo nuevo; `pendingTotal` es el `total` de la segunda lectura.
  5. **Si una de las dos lecturas falla, la importación sigue:** el bloque sale con
     `newCount: 0`, `pendingTotal: null`, las listas vacías y `error` saneado con el
     mismo patrón que el cierre (`describeClosingError`). Si falla la de antes, la de
     después no se hace.
- **Alternativas descartadas:**
  - **Una tabla de importaciones y una columna en cada movimiento con la importación
    que lo trajo:** permitiría decir «entró el día X», pero cuesta una migración, una
    columna en `Movement` y un escritor más en cada transacción de archivo, y ninguna
    frase del humano lo pide. Comparar antes y después da lo mismo para el informe sin
    escribir nada.
  - **Agrupar por el instante de guardado (`Movement.createdAt`)**, como los tramos
    de ADR-044: cada archivo tiene su instante, no cada importación (medido el
    2026-12-01: 20 instantes en 10 días; archivos de una misma importación a segundos
    y, un día, a hasta 35 minutos), y no cubre lo que no es un movimiento nuevo.
  - **Solo el informe, sin ruta aparte:** lo pendiente de antes no se volvería a ver
    sin importar.
  - **Ampliar `GET /api/import/warnings`** con los demás tipos: «aviso» está aprobado
    solo para los dos de la F48 (`docs/vocabulary.md`).
- **Consecuencias:**
  - Lo que no tiene forma de resolverse desde la app se queda en la ruta para
    siempre: las compras sin certeza (la F71 no las deshace), un movimiento de
    depósito dudoso cuyo archivo de producto no llega nunca y un tramo que de verdad
    está vacío. Una marca de «lo he mirado» sería otra feature (punto 4 de
    `specs/72-review-after-import/decisions.md`). **Revisado por ADR-048** (feature
    73, 2026-12-06): esos tres tipos ya se pueden dar por mirados con una marca por
    elemento.
  - Un movimiento antiguo que pasa a dudoso por algo que acaba de entrar sale como
    nuevo en el informe, y un grupo de traspasos que crece o un tramo que se acorta
    también: es algo que la importación ha cambiado.
  - `deposit`, `ownership` e `investmentPurchase`, que ADR-046 (punto 6) describía
    como campos que solo viajan en `GET /api/movements`, viajan también en las tres
    listas de movimientos de `GET /api/needs-attention`.
  - Cada importación hace dos lecturas más de todo lo pendiente. Ninguna suma cambia:
    el módulo no toca `computeTotals` ni `isCountedExpense`.
  - Sin migración, sin tabla y sin columna. Contrato en `docs/api-contract.md`
    (§`GET /api/needs-attention` y el campo `needsAttention` de §`POST /api/import`);
    lo comprueba `src/modules/needs-attention/needs-attention.docs.test.ts`.

### ADR-048: Lo que no tiene forma de resolverse se puede dar por mirado con una marca por elemento; la consulta la aplica al leer y la importación borra las que se han quedado sin elemento

- **Fecha:** 2026-12-06
- **Estado:** aceptada (implementada en la feature #73 `needs-attention-checked`,
  SDD; hoja aprobada por el humano el 2026-12-06 sin cambios). Se apoya en ADR-047
  y la revisa en un punto: la consulta ya no deja «para siempre» lo que no tiene
  forma de resolverse.
- **Contexto:** con ADR-047, tres de los siete tipos de `GET /api/needs-attention`
  no tenían forma de resolverse desde la aplicación: las compras de MyInvestor sin
  certeza (`uncertainPurchases`), los movimientos de depósito dudosos
  (`doubtfulDeposits`) y los tramos sin datos (`gaps`). Salían en cada petición y
  en el total para siempre. El humano pidió poder darlos por mirados elemento a
  elemento, quitar esa marca para que vuelvan a salir, y que ninguna marca se
  quede colgando cuando el elemento cambie o se resuelva solo. No quiere que la
  marca sustituya a las formas de resolver que ya existen ni que cambie cómo se
  cuenta ningún movimiento.
- **Decisión:**
  1. **Una tabla nueva, `NeedsAttentionCheck`**, con el enum
     `NeedsAttentionCheckList` (`uncertainPurchases`, `doubtfulDeposits`, `gaps`):
     una fila por elemento marcado, con su `note` opcional (hasta 500 caracteres) y
     `checkedAt`. Un movimiento se identifica por la lista y su `movementId`; un
     tramo, por `accountId` o `productId` y sus dos extremos exactos (`gapFrom`,
     `gapTo`). Tres claves únicas impiden dos marcas del mismo elemento; las tres
     claves ajenas llevan `onDelete: Cascade`. Migración
     `20261206120000_needs_attention_check`: solo crea; no toca filas.
  2. **Dos rutas:** `POST /api/needs-attention/checks` (201 con la marca) y
     `DELETE /api/needs-attention/checks/:id` (204). El `POST` lee antes la
     consulta: solo marca lo que está ahora en su lista de pendientes (si ya está
     marcado, 409; si no se detecta, 404). Las otras cuatro listas responden 400.
     Viven en `src/modules/needs-attention/needs-attention.checks.service.ts`.
  3. **La consulta reparte al leer.** `readNeedsAttention` detecta igual que antes,
     lee también las marcas y reparte cada una de las tres listas: lo que no tiene
     marca sigue en su lista y en `total`; lo que la tiene va al bloque `checked`
     (las tres listas más su `total`, cada elemento con `check`). Una marca que no
     casa con ningún elemento detectado no sale en ningún sitio. La consulta **sigue
     sin escribir nada**.
  4. **La importación borra las marcas sin elemento.** Sus dos lecturas ya apartan lo
     marcado, así que `newCount` y `pendingTotal` lo dejan fuera solos. Después de la
     segunda lectura, si no falló, `reportNeedsAttention` (`import.service.ts`) llama
     a `deleteStaleNeedsAttentionChecks` con los `id` de las marcas que casaron y el
     instante de antes de esa lectura, para no borrar una marca creada mientras se
     leía. Si el borrado falla, se traga: la importación y su informe salen igual, y
     la marca, sin efecto, se borra en la siguiente.
  5. **Ninguna suma cambia:** la marca solo la lee `readNeedsAttention`.
     `computeTotals`, `isCountedExpense` y las tres sumas no se tocan.
- **Alternativas descartadas:**
  - **Marcar los tramos mes a mes:** si llega la foto de un mes de en medio, el resto
    seguiría marcado. Medido el 2026-12-06: un tramo de producto solo existe entre la
    primera y la última foto, así que no crece; solo encoge o se parte cuando llega
    una foto, que es cuando conviene volver a mirarlo. Mes a mes obliga a partir y
    juntar marcas.
  - **Una columna en `Movement`:** un movimiento puede estar en dos listas a la vez y
    cada una se mira por separado, y los tramos necesitarían tabla igual.
  - **Marcas que nunca se borran:** un movimiento que deja de ser dudoso y más tarde
    vuelve a serlo por otro motivo saldría ya marcado sin que el humano lo viera.
  - **Borrar las marcas sin elemento al leer la consulta:** la consulta no escribe
    (ADR-047).
  - **Permitir la marca en los siete tipos:** sustituiría las formas de resolver que
    ya existen, que el humano no quiere.
- **Consecuencias:**
  - Primera escritura del módulo `needs-attention`: una tabla y una migración, que el
    humano aplica a su base.
  - Un tramo que cambia de extremos vuelve a salir como pendiente, y en el informe
    sale como nuevo, coherente con ADR-047.
  - Para cambiar la nota se quita la marca y se pone de nuevo: no hay `PATCH`.
  - `NeedsAttentionCheck.note` la vigila `src/no-real-data.test.ts`
    (`comparedColumns` de `src/lib/test-real-data.ts`).
  - Contrato en `docs/api-contract.md` (§`GET /api/needs-attention`,
    §`POST /api/needs-attention/checks`, §`DELETE /api/needs-attention/checks/:id` y
    el campo `needsAttention` de §`POST /api/import`); lo comprueba
    `src/modules/needs-attention/needs-attention.docs.test.ts`.

### ADR-049: Qué movimientos son de lo mismo que uno se calcula al leer, con el texto y la comparación de las reglas, y cambiarlos usa `PATCH /api/movements`

- **Fecha:** 2026-12-16
- **Estado:** aceptada (implementada en la feature #74 `categorize-similar`, SDD;
  hoja aprobada por el humano el 2026-12-16 sin cambios). Se apoya en ADR-038
  (`categorySource`) y ADR-039 (una sola función decide qué casa una regla).
- **Contexto:** al poner la categoría a un movimiento, el humano quiere que la
  aplicación le diga cuántos y cuáles otros movimientos son del mismo concepto, y
  que él diga sí o no antes de tocarlos (idea 2 de `docs/ideas-de-mejora.md` del workspace).
  Casi todo ya existía: cambiar la categoría de varios a la vez
  (`PATCH /api/movements`, features 47 y 60) y crear una regla viendo antes qué
  movería (`GET /api/category-rules/preview` y `POST /api/category-rules`, features
  60 y 61). Faltaba, dado un movimiento, saber cuáles son «de lo mismo»: el texto
  que lo define solo se veía dentro de una propuesta de
  `GET /api/category-rules/suggestions`, y solo si juntaba 3 o más movimientos sin
  regla. Lo primordial para él es que los datos sean fiables: mejor desmarcar que
  categorizar mal.
- **Decisión:**
  1. **Una consulta de solo lectura,** `GET /api/movements/:id/similar`
     (`src/modules/movements/movements.similar.ts`, `readSimilarMovements`), que
     devuelve `{ movementId, matchText, movements }`. No hay tabla ni columna
     nueva, y no escribe nada (ni movimientos, ni su `updatedAt`, ni reglas).
  2. **«De lo mismo» = contiene el mismo texto que propondría una regla.**
     `matchText` sale de `proposedMatchText` (feature 61), con su mínimo de 5
     caracteres, y la lista se filtra con `normalizeForMatch(description).includes(matchText)`,
     la comparación con la que una regla casa un movimiento. Las dos funciones se
     importan de `category-rules` **sin modificarlas** (`category-rules` no importa
     nada de `movements`: no hay ciclo). Así la lista es la que recogería una regla
     con ese texto, y para un movimiento de una propuesta coincide con ella.
  3. **Entran todos los del mismo `type`**, de cualquier cuenta, `status`,
     categoría y `categorySource` (también `manual` y `rule`), y los que no cuentan
     en las sumas; nunca el propio ni uno de otro `type`. Cada elemento dice su
     categoría y su `categorySource`, para que el frontend enseñe lo puesto a mano
     antes de tocarlo y decida qué sale marcado de entrada.
  4. **Sin lista** (`matchText: null`, `movements: []`) para un movimiento
     `neutral` o uno de cuya descripción no sale texto.
  5. **Lista completa, sin paginar, en el orden de `GET /api/movements`**
     (`movementListOrder`).
  6. **Cambiar los elegidos es el `PATCH /api/movements` de siempre**, con el
     movimiento tocado más los elegidos: quedan `manual` y los no mandados no
     cambian. Ninguna suma cambia. No se cambia una línea de
     `bulkUpdateMovements`. El humano eligió (punto 3 de
     `specs/74-categorize-similar/decisions.md`) que al decir que sí solo se
     cambian los movimientos que ya hay, sin crear regla; eso lo hace el frontend,
     y el backend sirve igual si un día se quiere también la regla.
- **Alternativas descartadas:**
  - **Nada en el backend:** el frontend copiaría la regla de los cinco pasos que
    saca el texto y buscaría con `GET /api/movements?q=`. Dos definiciones de «lo
    mismo» en dos proyectos sin código compartido, que pueden separarse; además `q`
    compara con `descriptionSearch` y no con `normalizeForMatch`. Es lo que ADR-039
    descartó para las reglas.
  - **Un campo con el texto en cada movimiento de `GET /api/movements`:** arrastra la
    misma diferencia de comparación y calcula el texto en cada fila de cada página.
  - **Una ruta que escriba** (recibe la categoría y la pone a todos): duplicaría
    `PATCH /api/movements` y quitaría al humano el sí o no de cada uno.
  - **Agrupar por la descripción entera sin números:** deja fuera variantes de la
    misma tienda y no evita los fallos medidos.
  - **Filtrar en el backend los que ya tienen la categoría elegida:** añade
    validaciones para algo que el cliente hace comparando `categoryId`.
- **Consecuencias:**
  - Los fallos medidos al aprobar la hoja (transferencias a una misma persona que
    el humano reparte entre categorías, el texto genérico de una pasarela de pago,
    una tienda en dos categorías) salen en la lista; como nada se cambia sin
    elegirlo, un fallo cuesta desmarcar.
  - Los elegidos quedan `manual`, así que ninguna regla los vuelve a mover.
  - Lee todos los movimientos del mismo `type` en cada petición. Si un día pesa, el
    primer paso es un prefiltro SQL con `descriptionSearch` confirmado con
    `normalizeForMatch`, que no cambia el resultado.
  - Contrato en `docs/api-contract.md` (§`GET /api/movements/:id/similar` y una
    línea en §`GET /api/movements`); lo comprueba
    `src/modules/movements/movements.similar.docs.test.ts`.

## Qué NO hacer

- **No importar el cliente de Prisma en una ruta.** El acceso a datos vive en
  el `*.service.ts` del módulo (que recibe `fastify.prisma`).
- **No devolver el modelo de Prisma tal cual** si diverge del contrato de la
  API; mapéalo a la forma esperada por el consumidor.
- **No leer `process.env` disperso por el código.** Centralizar en `config/`.
- **No usar `console.log` para errores.** Usar el logger de Fastify
  (`fastify.log` / `request.log`).
- **No añadir librerías nuevas sin anotar el trade-off** aquí (o pasar la
  feature a `blocked` en `feature_list.json` para discutirlo).

# Resumen — mantenimiento `postgres-only-localhost` (sin feature)

Fecha de cierre: 2026-12-17
Intención original: tarea de mantenimiento aprobada por el humano el 2026-12-17, sin
entrada en `feature_list.json` (y por tanto sin bloque `intent` ni `checks`).
Informe del implementer: [`progress/implementations/postgres-only-localhost.md`](../implementations/postgres-only-localhost.md).

## Qué hace ahora la app que antes no

La base de datos solo acepta conexiones desde este ordenador. Antes, el puerto
estaba abierto también a tu red local, con el usuario y la contraseña por defecto. Para ti no cambia nada: se arranca igual y los datos son los mismos.

## Por dónde se toca (puntos de entrada)

| Cómo se usa | Código |
| --- | --- |
| `docker compose up -d` | [docker-compose.yml:15](../../docker-compose.yml#L15) |

## Dónde está el código

| Qué hace | Dónde |
| --- | --- |
| Publica el puerto 5434 solo en `127.0.0.1` | [docker-compose.yml](../../docker-compose.yml) → `ports` |
| Lo documenta | [docs/stack.md](../../docs/stack.md) → §Base de datos / Persistencia |

## Cumplimiento de lo aprobado

| Qué se pidió | Cómo se ha comprobado |
| --- | --- |
| Solo este ordenador puede conectar | `docker port`: `127.0.0.1:5434`. Por la IP de Ethernet: antes aceptaba, ahora `ECONNREFUSED` (probado desde este equipo, no desde otro) |
| Todo sigue funcionando por `localhost` | 10 de 10 conexiones; `npx prisma migrate status` al día; `./init.sh` en verde (1658 tests) |
| Los datos no cambian | Mismo volumen; los recuentos y la suma, igual que antes |

## Cómo fue la revisión

Rondas: 1. Riesgo: normal. Importantes: 0. Menores sin arreglar: 0.
Preexistentes para el roadmap: 1 (`scripts/get-drive-refresh-token.mjs` escucha en
todas las interfaces mientras está en marcha).
Veredicto: [`progress/reviews/postgres-only-localhost.md`](../reviews/postgres-only-localhost.md).

## Qué NO comprueban las pruebas

- Ningún test mira en qué dirección se publica el puerto: si alguien quita
  `127.0.0.1` de `docker-compose.yml`, `./init.sh` sigue en verde. Para comprobarlo:
  `docker port gastos-postgres` tiene que dar solo `127.0.0.1:5434`.
- No se ha probado desde otro equipo de la red, solo desde este usando su IP de red.
  Para comprobarlo: desde otro equipo, intentar conectar al puerto 5434 de este.

## Cómo se deshace

- Volver a poner `'5434:5432'` en `docker-compose.yml`, quitar la frase de
  `docs/stack.md` y ejecutar `docker compose up -d`, que recrea el contenedor.
- Fuera del repositorio, lo único cambiado es el contenedor `gastos-postgres`,
  recreado con el puerto nuevo. Los datos están en el volumen, que es el mismo.

## Decisiones que se tomaron por ti

- Solo se publica en IPv4. Un programa que se conecte expresamente por `::1` (IPv6)
  ya no entra; por `localhost` y por `127.0.0.1`, sí.

## Qué NO se tocó / quedó fuera

La contraseña, `DATABASE_URL`, el código de la API y los contenedores de los otros
proyectos.

# Mantenimiento `postgres-only-localhost` (sin feature) — implementación

Aprobado por el humano el 2026-12-17. PostgreSQL solo acepta conexiones desde este
ordenador. Sin commit.

## Archivos modificados / creados

- `docker-compose.yml`: el puerto pasa de `'5434:5432'` a `'127.0.0.1:5434:5432'`,
  con un comentario del porqué.
- `docs/stack.md` §Base de datos / Persistencia: una frase que lo dice.
- Este informe y `progress/summaries/postgres-only-localhost.md`.

## Decisiones tomadas

- El contenedor se recreó con `docker compose up -d --pull never --wait postgres`.
  `--pull never` impide que se descargue otra imagen; `--wait` espera a que el
  contenedor esté `healthy`. Antes se comprobó que la imagen local
  `postgres:17-alpine` era la misma que usaba el contenedor.
- Solo se publica en IPv4. `[::1]:5434` deja de responder (ver abajo).
- Sin test automático: el cambio es de configuración de Docker. Se ha comprobado
  conectando de verdad, antes y después.

## Comprobaciones

| | Antes | Después |
|---|---|---|
| `docker port gastos-postgres` | `5432/tcp -> 0.0.0.0:5434` y `5432/tcp -> [::]:5434` | `5432/tcp -> 127.0.0.1:5434` |
| Volumen (`docker inspect`) | `gastos-backend_gastos_pgdata` en `/var/lib/postgresql/data` | el mismo, mismo destino |
| Imagen (`docker inspect`) | `sha256:c7526c0f6c3f…` | la misma |
| `127.0.0.1` (paquete `pg`) | aceptada | aceptada |
| `localhost` (`pg`, 10 conexiones) | 10 de 10 | 10 de 10 |
| `::1` (`pg`) | aceptada | `ECONNREFUSED` |
| IP de Ethernet de este equipo (`pg`) | aceptada | `ECONNREFUSED` |
| Consulta de recuentos y suma | — | igual que antes (también después de la suite) |

`netstat -ano` del 5434, en escucha:

```
Antes:
  TCP    0.0.0.0:5434           0.0.0.0:0              LISTENING       23996   (com.docker.backend)
  TCP    [::]:5434              [::]:0                 LISTENING       23996   (com.docker.backend)
  TCP    [::1]:5434             [::]:0                 LISTENING       27492   (wslrelay)
Después:
  TCP    127.0.0.1:5434         0.0.0.0:0              LISTENING       23996   (com.docker.backend)
```

- **El proceso de WSL (`wslrelay`) ya no escucha en `[::1]:5434`.** Ninguna conexión
  por `localhost` ha fallado, ni con `pg` ni con Prisma, así que `DATABASE_URL` no
  cambia. Un programa que se conecte solo por IPv6 (`::1`) ya no podría.
- El rechazo por la IP de Ethernet se ha probado desde este mismo ordenador, no
  desde otro equipo de la red.
- Los contenedores `calendario-*` y `motorutas-*` siguen con el mismo
  identificador: no se han tocado.

`npx prisma migrate status`:

```
Datasource "db": PostgreSQL database "gastos", schema "public" at "localhost:5434"
19 migrations found in prisma/migrations
Database schema is up to date!
```

## Documentos actualizados

`git grep -n -E "5434|0\.0\.0\.0|docker-compose|docker compose|red local" -- . ':!progress' ':!specs'`:
solo se cambia `docs/stack.md`. El resto habla de `localhost:5434` o de
`docker compose up -d`, que siguen siendo verdad. La mención a `5434:5432` en
`docs/stack.md` (§Por qué 5434) cuenta el cambio de puerto del 2026-07-10 y se deja.

## Último ./init.sh

Salida 0: tipos, lint y formato en verde; 112 archivos y 1658 tests pasados;
`Entorno listo. Puedes empezar a trabajar.`

## Sugerencias fuera de scope (NO aplicadas)

Ninguna.

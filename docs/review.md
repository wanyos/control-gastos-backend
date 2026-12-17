# Revisión — qué importa en este proyecto

> **Qué es este archivo.** Lo que el `reviewer` tiene que saber de este proyecto
> y no puede deducir del código: qué cuenta como fallo aquí, qué rutas son
> sensibles, cuáles no se revisan y cuántas pegas menores admite. Lo lee en cada
> ronda de revisión, así que es **corto a propósito**.
>
> **Quién lo escribe:** el humano. El leader lo redacta como `PROPUESTA —
> confirmar` en el setup asistido. El update del harness no lo toca nunca.
>
> **Qué NO va aquí:** las correcciones a los agentes (`docs/lessons.md`) ni el
> estilo del código (`docs/conventions.md`). Si una pega menor se repite en
> varias features, `/harness:lessons` propondrá subirla aquí o convertirla en un
> test o una regla de lint.
>
> Sin este archivo el reviewer aplica los valores por defecto: 3 pegas menores
> por revisión y solo las rutas sensibles del harness (`agents/leader.md` del
> plugin, §Riesgo alto).

## Qué cuenta como fallo aquí

> Lo que en este proyecto es grave aunque los tests pasen. Un incumplimiento de
> esta lista es un hallazgo Importante. Ejemplos: «un informe que da una cifra
> que no cuadra con la base», «una importación que se salta filas sin decirlo»,
> «un texto de la interfaz en inglés».

- TODO:

## Rutas sensibles (riesgo alto)

> Se suman a las del harness. Un cambio que toca una de estas rutas necesita la
> aprobación del humano antes de pasar a `done`. Un patrón de ruta por línea,
> con el porqué. Ejemplos: `src/auth/**` (sesiones y permisos), `src/billing/**`
> (cobros), `src/**/delete*.ts` (borrados de datos).

- TODO:

## Rutas que no se revisan

> Código generado, copiado de fuera o que no es de este proyecto.

- TODO:

## Pegas menores

Máximo por revisión: 3

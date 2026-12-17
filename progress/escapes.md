# Fallos escapados

> **Qué es este archivo.** Cada bug que el humano encuentra en algo ya `done`:
> pasó todos los pasos de revisión sin que nadie lo viera. Se apunta para que el
> proceso aprenda, no solo el código: qué paso debió pillarlo, si el resumen de
> cierre de la feature ya avisaba de ese riesgo, y qué se cambió para que no
> vuelva.
>
> **Qué NO va aquí:** los hallazgos del reviewer durante una feature, ni sus
> Preexistentes (esos van a los cabos sueltos de `docs/roadmap.md`).
>
> **Quién escribe:** el leader. Abre la fila cuando el humano le cuenta el bug y
> la cierra cuando el arreglo se aprueba (`agents/leader.md` del plugin,
> §Fallos escapados). El arreglo empieza siempre por un test de regresión.
>
> **Quién lo lee:** `/harness:lessons`, para ver qué paso del proceso deja
> escapar fallos; y `/harness:project-status`, para contar los abiertos.
>
> Append-only: las filas cerradas no se editan.

Columnas:

- **Debió pillarlo:** los tests · los `checks` · el reviewer · el refuter ·
  la aprobación de riesgo alto · ninguno razonable.
- **¿Avisado?:** `sí` si el «Qué NO comprueban las pruebas» del resumen de la
  feature lo mencionaba (era un riesgo conocido); `no` si nadie lo previó.
- **Estado:** `abierto` · `cerrado`.

| # | Fecha | Feature | Qué falló | Cómo se notó | Debió pillarlo | ¿Avisado? | Qué se cambió | Estado |
|---|---|---|---|---|---|---|---|---|

#!/usr/bin/env bash
# logica.sh — envoltorio. El verificador de verdad está en el plugin `harness`
# (bin/verificar-logica); este archivo solo lo busca y le pasa los argumentos.
#
# Dentro de Claude Code, el plugin pone su bin/ en el PATH. Fuera (tu terminal),
# se busca la última versión instalada en la caché de plugins de Claude Code.
#
#   ./logica.sh                comprueba la página contra el código
#   ./logica.sh --arreglar     corrige lo mecánico (líneas movidas, recuentos)
#   ./logica.sh --cobertura    qué falta por documentar, por grupos
#   ./logica.sh --afectadas    qué secciones tocan los cambios desde el sello
#   ./logica.sh --anclar       pone el ancla a los enlaces que no la tienen
#   ./logica.sh --sellar       apunta en la página el commit verificado

cd "$(dirname "$0")" || exit 1

V=$(command -v verificar-logica 2>/dev/null)
[ -z "$V" ] && V=$(ls -d "$HOME"/.claude/plugins/cache/*/harness/*/bin/verificar-logica 2>/dev/null | sort -V | tail -n 1)

if [ -z "$V" ]; then
  echo "[FAIL]  No encuentro verificar-logica: ¿está instalado y activo el plugin harness?" >&2
  exit 1
fi

# En Git Bash, `node` es un alias con winpty y falla con tuberías: se usa node.exe si está.
N=$(command -v node.exe 2>/dev/null)
[ -z "$N" ] && N=$(command -v node 2>/dev/null)

if [ -z "$N" ]; then
  echo "[FAIL]  No encuentro node en el PATH." >&2
  exit 1
fi

exec "$N" "$V" "$@"

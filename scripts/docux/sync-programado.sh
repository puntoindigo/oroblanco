#!/usr/bin/env bash
# Lo ejecuta el Programador de tareas de Windows (tarea "Oro Blanco - sync DocUX") vía wsl.exe.
# Registro: ~/.local/share/oroblanco-docux/sync.log
set -u
LOG="$HOME/.local/share/oroblanco-docux/sync.log"
mkdir -p "$(dirname "$LOG")"
NODE="$(ls -d "$HOME"/.nvm/versions/node/*/bin/node 2>/dev/null | sort -V | tail -1)"
cd "$(dirname "$0")" && "${NODE:-node}" sync.mjs >>"$LOG" 2>&1
# El registro no crece sin límite.
tail -n 500 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"

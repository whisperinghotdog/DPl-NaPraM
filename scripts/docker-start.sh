#!/bin/sh
# Start im Container (Railway/Docker). Datenbank-Pfad bleibt wie im Prisma-Schema (prisma/dev.db).
# Ist ein Volume unter $NAPRAM_DATA_DIR (Standard /data) gemountet, liegt die Datenbank dort und
# übersteht Neustarts/Redeploys; ohne Volume ist sie flüchtig.
#   NAPRAM_START_MODE=db:reset (Standard, Demo-Daten) | db:init-empty (Leer-Start)
#   NAPRAM_FORCE_RESET=1  → Datenbank beim Start neu anlegen (z. B. frische Demo-Woche)
set -e
export PORT="${PORT:-3000}"
export INTERNAL_ORIGIN="http://127.0.0.1:$PORT"
MODE="${NAPRAM_START_MODE:-db:reset}"
DATA="${NAPRAM_DATA_DIR:-/data}"

if [ -d "$DATA" ] && [ -w "$DATA" ]; then
  [ "$NAPRAM_FORCE_RESET" = "1" ] && rm -f "$DATA/dev.db" && echo "NAPRAM_FORCE_RESET=1 – Datenbank wird neu angelegt"
  if [ ! -f "$DATA/dev.db" ]; then
    echo "Keine Datenbank im Volume – lege an ($MODE)"
    rm -f prisma/dev.db
    npm run "$MODE"
    mv prisma/dev.db "$DATA/dev.db"
  fi
  ln -sf "$DATA/dev.db" prisma/dev.db
  # Sitzungsschlüssel ebenfalls im Volume, damit Anmeldungen einen Redeploy überstehen
  [ -f "$DATA/.napram-session-secret" ] || node -e "require('fs').writeFileSync('$DATA/.napram-session-secret', require('crypto').randomBytes(48).toString('hex'))"
  ln -sf "$DATA/.napram-session-secret" .napram-session-secret
  echo "Datenbank: $DATA/dev.db (Volume)"
else
  [ -f prisma/dev.db ] || npm run "$MODE"
  echo "Datenbank: prisma/dev.db (flüchtig, kein Volume)"
fi

exec npx next start -p "$PORT" -H 0.0.0.0

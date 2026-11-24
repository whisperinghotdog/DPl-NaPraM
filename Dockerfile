# NaPraM Dienstplan – Container für Railway (oder jeden anderen Docker-Host)
# Next.js 16 + Prisma 6 + SQLite. Beim Start ohne vorhandene Datenbank werden die Daten angelegt:
#   NAPRAM_START_MODE=db:reset       (Standard) Demo-Daten, Demo-Konten, Personenwechsel
#   NAPRAM_START_MODE=db:init-empty  Leer-Start, nur admin@praxis.local / start1234
# Ohne Volume ist die Datenbank flüchtig: Jeder Neustart/Redeploy beginnt mit frischem Stand.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    SESSION_SECURE=1
EXPOSE 3000
# Railway setzt PORT selbst; lokal wird 3000 verwendet. INTERNAL_ORIGIN = Rechte-Abfrage des Proxys direkt am eigenen Server.
CMD ["sh", "-c", "export PORT=${PORT:-3000}; export INTERNAL_ORIGIN=http://127.0.0.1:$PORT; [ -f prisma/dev.db ] || npm run ${NAPRAM_START_MODE:-db:reset}; exec npx next start -p $PORT -H 0.0.0.0"]

# NaPraM Dienstplan – Container für Railway (oder jeden anderen Docker-Host)
# Next.js 16 + Prisma 6 + SQLite. Beim Start ohne vorhandene Datenbank werden die Daten angelegt:
#   NAPRAM_START_MODE=db:reset       (Standard) Demo-Daten, Demo-Konten, Personenwechsel
#   NAPRAM_START_MODE=db:init-empty  Leer-Start, nur admin@praxis.local / start1234
# Mit Volume unter /data bleibt die Datenbank über Neustarts erhalten; ohne Volume ist sie flüchtig.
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
# Railway setzt PORT selbst; lokal 3000. Datenbank im Volume /data, falls vorhanden (siehe scripts/docker-start.sh).
CMD ["sh", "scripts/docker-start.sh"]

# Fourni : le Worker et ses données (D1, KV, R2), en local, dans le même moteur qu'en production.
FROM node:24-slim
# workerd refuse de démarrer sans autorités de certification, absentes de l'image « slim ».
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV CF_SEND_TELEMETRY=false WRANGLER_SEND_METRICS=false CI=true
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund && npm cache clean --force
COPY *.ts ./
COPY migrations migrations
RUN npx cf d1 migrations apply 00000000-0000-4000-8000-000000000000 --local
CMD ["npx", "cf", "dev", "--ip", "0.0.0.0", "--port", "8787", "--show-interactive-dev-session=false"]

# Fourni : le Worker et ses données (D1, KV, R2), en local, dans le même moteur qu'en production.
FROM node:24
WORKDIR /app
ENV WRANGLER_SEND_METRICS=false CI=true
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY wrangler.jsonc *.ts ./
COPY migrations migrations
RUN npx wrangler d1 migrations apply liens --local
CMD ["npx", "wrangler", "dev", "--ip", "0.0.0.0", "--port", "8787", "--show-interactive-dev-session=false"]

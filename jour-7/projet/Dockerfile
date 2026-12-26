FROM node:24-slim
LABEL cours="jour-7"
WORKDIR /app
COPY package.json ./
COPY src src
# La version est donnée à la construction : docker build --build-arg VERSION=…
ARG VERSION=inconnue
ENV VERSION=$VERSION
USER node
CMD ["node", "src/serveur.ts"]

# Ce Dockerfile fonctionne, mais il cumule presque toutes les mauvaises pratiques. À vous de le réécrire.
FROM node:24
WORKDIR /app
COPY . .
RUN npm ci
RUN npm run build
CMD npm start

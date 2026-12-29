# PharmaShare — image unique : API Express + SQLite (node:sqlite) + SPA React servie en statique
# Aucun service externe (pas de Redis/AWS) : un seul conteneur suffit.
FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

# Dépendances (build inclus : Vite est nécessaire pour compiler le frontend)
COPY package.json package-lock.json ./
RUN npm ci

# Code source puis build du frontend
COPY . .
RUN npm run build && npm prune --omit=dev

# Données persistantes (base SQLite + preuves téléversées)
RUN mkdir -p /app/data /app/server/data/uploads
VOLUME ["/app/data", "/app/server/data/uploads"]

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server/index.js"]

# Una sola imagen: la web app (Vite) + el servidor (chat con Claude y MCP).
# Cloud Run: gcloud run deploy derechovial --source . --region us-central1

FROM node:22-slim AS web
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM node:22-slim AS server
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci
COPY server/ ./
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
ENV NODE_ENV=production STATIC_DIR=/app/public PORT=8080
WORKDIR /app/server
COPY --from=server /app/server/node_modules ./node_modules
COPY --from=server /app/server/dist ./dist
COPY --from=server /app/server/package.json ./
COPY server/data/articulos.json server/data/embeddings.json ./data/
COPY --from=web /app/web/dist /app/public
USER node
EXPOSE 8080
CMD ["node", "dist/http.js"]

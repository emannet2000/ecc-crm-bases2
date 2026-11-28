FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY contracts/package.json contracts/package.json
COPY server/package.json server/package.json
COPY processing/package.json processing/package.json
COPY frontend/package.json frontend/package.json
COPY intake/package.json intake/package.json
RUN npm ci
COPY contracts contracts
COPY server server
COPY processing processing
COPY frontend frontend
COPY intake intake
RUN npm run build
FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 DB_PATH=/data/ecc.sqlite DOCUMENT_DIR=/data/documents
WORKDIR /app
COPY --from=build /app/package*.json ./
COPY --from=build /app/contracts/package.json contracts/package.json
COPY --from=build /app/server/package.json server/package.json
COPY --from=build /app/processing/package.json processing/package.json
COPY --from=build /app/frontend/package.json frontend/package.json
COPY --from=build /app/intake/package.json intake/package.json
RUN npm ci --omit=dev && mkdir -p /data/documents && chown -R node:node /data
COPY --from=build /app/contracts/dist contracts/dist
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/processing/dist processing/dist
COPY --from=build /app/frontend/dist frontend/dist
COPY --from=build /app/intake/dist intake/dist
USER node
FROM runtime AS processing
ENV PROCESSING_PORT=8090 PROCESSING_DB_PATH=/data/processing.sqlite
EXPOSE 8090
CMD ["node","processing/dist/index.js"]
FROM nginx:stable-alpine AS intake
COPY --from=build /app/intake/dist /usr/share/nginx/html/apply
COPY intake/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
FROM runtime AS crm
EXPOSE 8080
CMD ["node","server/dist/index.js"]

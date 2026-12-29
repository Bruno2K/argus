FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --no-fund --no-audit --ignore-scripts
COPY apps apps
RUN npm run build

FROM node:24-bookworm-slim AS api
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/apps/api/dist apps/api/dist
COPY db db
COPY scripts/snapshot.cjs scripts/compare-snapshots.cjs scripts/
USER node
CMD ["node","apps/api/dist/main.js"]

FROM node:24-bookworm-slim AS web
WORKDIR /app
COPY --from=build /app/apps/web/dist apps/web/dist
COPY scripts/web.mjs scripts/
USER node
CMD ["node","scripts/web.mjs"]

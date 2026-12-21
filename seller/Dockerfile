FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tsconfig.json ./
COPY src/ ./src/
RUN npm run build

FROM caddy:2.10.2-alpine
COPY --from=build /app/dist /srv/seller

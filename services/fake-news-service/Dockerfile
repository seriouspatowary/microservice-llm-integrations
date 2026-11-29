# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim

WORKDIR /app

COPY package*.json ./

RUN --mount=type=cache,target=/root/.npm \
    npm ci --verbose --prefer-offline --no-audit --no-fund

COPY . .

RUN npm run build

EXPOSE 5002

CMD ["node", "dist/server.js"]
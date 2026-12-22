# ── Stage 1: Build client + server ──
FROM node:20-alpine AS build
RUN apk add --no-cache python3 make g++
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm run build:server

# ── Stage 2: Production dependencies ──
FROM node:20-alpine AS deps
RUN apk add --no-cache python3 make g++
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

# ── Stage 3: Runtime ──
FROM node:20-alpine
RUN apk add --no-cache tini
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist/server ./server
COPY --from=build /app/dist/client ./public
COPY package.json ./

RUN mkdir -p /app/data

ENV NODE_ENV=production
ENV DB_PATH=/app/data/zombie-killer.db

EXPOSE 3001

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "server/index.js"]

FROM node:20-alpine AS base
WORKDIR /app

# Base stage - install dependencies only
FROM base AS deps
COPY package.json package-lock.json* ./
RUN npm ci --only=production

# Builder stage - for development
FROM base AS builder
COPY package.json package-lock.json* ./
RUN npm ci
COPY . .
RUN mkdir -p uploads

# Production stage
FROM base AS production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app .
RUN mkdir -p uploads && chown -R node:node /app

USER node
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:4000/api/health || exit 1

CMD ["node", "server.js"]

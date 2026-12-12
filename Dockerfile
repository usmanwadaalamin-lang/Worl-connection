# Production Dockerfile for USY FX on Google Cloud Run
FROM node:22-slim AS builder

WORKDIR /app

# Install dependencies cleanly
COPY package.json bun.lock* package-lock.json* ./
RUN npm install --no-audit --no-fund

# Copy application source and Firebase config
COPY . .

# Build Vite client bundle (dist/) and lightweight production Node server (server.js)
RUN npm run build:cloudrun

FROM node:22-slim AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080

# Install only production runtime dependencies
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

# Copy built assets, bundled Express server, public/.well-known, and Firebase config
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.js ./server.js
COPY --from=builder /app/public ./public
COPY --from=builder /app/firebase-applet-config.json ./firebase-applet-config.json

EXPOSE 8080

CMD ["node", "server.js"]

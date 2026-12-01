# Multi-stage Cloud Run Dockerfile for GRIP Next.js Portal
# Build context: repository root (docker build -f web/Dockerfile .)

FROM node:24-alpine AS deps
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci

FROM node:24-alpine AS builder
WORKDIR /app/web
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_OUTPUT=standalone
COPY --from=deps /app/web/node_modules ./node_modules
COPY web/ ./
COPY data/ ../data/
RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app/web
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=8080
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder /app/web/.next/standalone ./
COPY --from=builder /app/web/.next/static ./.next/static
COPY --from=builder /app/web/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/data /app/data

USER nextjs
EXPOSE 8080
CMD ["node", "server.js"]

# ─────────────────────────────────────────────────────────────────────────────
# Stage 1 – Install dependencies
# ─────────────────────────────────────────────────────────────────────────────
FROM node:20-alpine AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

# ─────────────────────────────────────────────────────────────────────────────
# Stage 2 – Build the application
# NEXT_PUBLIC_* vars must be baked in at build time. Pass them via --build-arg.
# ─────────────────────────────────────────────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Build-time NEXT_PUBLIC_ variables
ARG NEXT_PUBLIC_GQL_PROXY_KEY
ENV NEXT_PUBLIC_GQL_PROXY_KEY=$NEXT_PUBLIC_GQL_PROXY_KEY

RUN npm run build

# ─────────────────────────────────────────────────────────────────────────────
# Stage 3 – Production runner (minimal image, standalone output)
# ─────────────────────────────────────────────────────────────────────────────
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# Create a non-root user for security
RUN addgroup --system --gid 1001 nodejs \
 && adduser  --system --uid 1001 nextjs

# Copy only the minimal standalone output
COPY --from=builder /app/public                        ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static     ./.next/static

USER nextjs

EXPOSE 3000

# next.config: output=standalone produces server.js at the project root
CMD ["node", "server.js"]

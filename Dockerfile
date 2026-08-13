# Multi-stage build for Next.js
# SECURITY: Multi-stage build to minimize final image size and attack surface

# Stage 1: Dependencies
FROM node:20-alpine AS deps
WORKDIR /app

# SECURITY: Install only production dependencies and clean cache
COPY package.json package-lock.json* ./
RUN npm ci --only=production && \
    npm cache clean --force

# Stage 2: Builder
FROM node:20-alpine AS builder
WORKDIR /app

ARG NODE_OPTIONS="--max-old-space-size=4096"
ENV NODE_OPTIONS=$NODE_OPTIONS

# SECURITY: Install ALL dependencies (including dev) for build process
COPY package.json package-lock.json* ./
RUN npm ci

# Copy source code
COPY . .

# Build args for PUBLIC environment variables only (safe to embed in image)
ARG NEXT_TELEMETRY_DISABLED
ARG NEXT_PUBLIC_AUTH_TOKEN

# Set PUBLIC environment variables from build args
ENV NEXT_TELEMETRY_DISABLED=$NEXT_TELEMETRY_DISABLED
ENV NEXT_PUBLIC_AUTH_TOKEN=$NEXT_PUBLIC_AUTH_TOKEN
ENV NODE_ENV=production

# Increase Node.js memory limit to prevent heap out of memory errors
ENV NODE_OPTIONS="--max-old-space-size=4096"

# Auth0, BACKEND_API_URL, and LLM_GATEWAY_URL are read at runtime (server-side
# only, no NEXT_PUBLIC_ prefix) — inject them via `-e` or `--env-file` at
# `docker run` time, not as build args.

# Build application
RUN npm run build

# SECURITY: Remove source code and sensitive files after build
# This prevents extraction of original source from the image
# Note: Keep public folder if it exists, as Next.js may need static assets
RUN rm -rf src/ app/ components/ pages/ lib/ utils/ styles/ hooks/ \
    types/ constants/ config/ contexts/ layouts/ \
    .git/ .gitignore .env* *.md README* CHANGELOG* LICENSE* \
    tests/ __tests__/ .vscode/ .idea/ *.test.* *.spec.* \
    && npm cache clean --force

# Stage 3: Runner (Minimal production image)
FROM node:20-alpine AS runner
WORKDIR /app

# SECURITY: Set production environment
ENV NODE_ENV=production
ENV PORT=5173
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1

# SECURITY: Install only minimal required packages and remove package manager
RUN apk add --no-cache \
    curl \
    dumb-init \
    && rm -rf /var/cache/apk/*

# SECURITY: Create non-root user with minimal privileges
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

# SECURITY: Copy ONLY production artifacts (no source code, no dev dependencies)
# Only the built JavaScript will be in the final image
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

# SECURITY: Remove any remaining sensitive files
RUN rm -rf /root/.npm /tmp/* /var/tmp/* /home/nextjs/.npm 2>/dev/null || true

# SECURITY: Run as non-root user
USER nextjs

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -f http://localhost:5173/ || exit 1

EXPOSE 5173

# SECURITY: Use dumb-init to handle signals properly
CMD ["dumb-init", "node", "server.js"]

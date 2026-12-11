# One image runs the whole app: the Next.js web app (public) and the Express API (private, localhost).

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY apps ./apps
# The web build bakes in where the API lives; in this image it's always next door.
ENV API_URL=http://127.0.0.1:4000 NEXT_TELEMETRY_DISABLED=1
RUN npm run build -w api && npm run build -w web

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production API_URL=http://127.0.0.1:4000 NEXT_TELEMETRY_DISABLED=1

# API: production dependencies only, plus the compiled code (which includes the SQL migrations).
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev -w api && npm cache clean --force
COPY --from=build /app/apps/api/dist apps/api/dist

# Web: Next's self-contained server and its static files.
COPY --from=build /app/apps/web/.next/standalone web
COPY --from=build /app/apps/web/.next/static web/apps/web/.next/static

COPY scripts/start.mjs scripts/start.mjs
USER node
EXPOSE 3000
CMD ["node", "scripts/start.mjs"]

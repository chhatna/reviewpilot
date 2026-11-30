# syntax=docker/dockerfile:1

# --- build stage: install everything and compile api + web ---
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY . .
RUN npm run build

# --- runtime stage: production deps + compiled output only ---
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
RUN npm ci --omit=dev
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/web/dist apps/web/dist

ENV PORT=3000
ENV DATABASE_PATH=/data/reviewpilot.db
EXPOSE 3000
WORKDIR /app/apps/api
CMD ["node", "dist/server.js"]

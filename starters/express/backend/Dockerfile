# Two stages: build with dev dependencies, run with production ones only.
FROM node:20-alpine AS build
# Prisma's database engine needs OpenSSL, which the alpine image does not ship.
RUN apk add --no-cache openssl
WORKDIR /app
COPY package*.json ./
# npm ci gives the exact versions of package-lock.json; a project that was never installed has no lock yet.
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY . .
RUN npx prisma generate && npm run build && npm prune --omit=dev

FROM node:20-alpine
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Schema and migrations, at the path package.json points to, for `prisma migrate deploy` below.
COPY --from=build /app/src/common-libs/prisma ./src/common-libs/prisma
# The API description, served at /docs and /docs-json (common-libs/openapi).
COPY --from=build /app/openapi.json ./
COPY package.json ./
EXPOSE 3000
# Apply pending migrations, then start. `migrate deploy` never resets data.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]

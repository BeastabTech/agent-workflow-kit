# Two stages: build the app, then run only what the build produced ("standalone" output:
# a small server.js with just the files it needs, no node_modules folder to copy).
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY . .
# NEXT_PUBLIC_ values are written into the JavaScript at build time, because they run in the
# browser. So this must be the API address as the BROWSER sees it, and changing it means rebuilding.
ARG NEXT_PUBLIC_API_URL=http://localhost:3000/v1
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
RUN npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3001 HOSTNAME=0.0.0.0
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
EXPOSE 3001
CMD ["node", "server.js"]

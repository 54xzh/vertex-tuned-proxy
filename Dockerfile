FROM node:20-alpine AS build

WORKDIR /app

COPY package.json package-lock.json tsconfig.json ./
RUN npm ci

COPY src ./src
COPY tests ./tests
COPY config ./config
RUN npm run build

FROM node:20-alpine AS runtime

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --from=build /app/dist ./dist
COPY config/models.example.json ./config/models.example.json
COPY README.md ./README.md

EXPOSE 3000

CMD ["node", "dist/src/server.js"]

FROM node:24-bookworm AS build
WORKDIR /shop/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev
FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /shop/backend
COPY --from=build /shop/backend/node_modules ./node_modules
COPY backend/ ./
COPY frontend/ /shop/frontend/
RUN mkdir -p data && chown node:node data
USER node
EXPOSE 3847
CMD ["node","server.js"]

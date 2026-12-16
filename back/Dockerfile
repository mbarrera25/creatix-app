FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY certificates/sectigo-ov-r36.pem /app/certificates/sectigo-ov-r36.pem
ENV NODE_EXTRA_CA_CERTS=/app/certificates/sectigo-ov-r36.pem
EXPOSE 3000
CMD ["node", "dist/main.js"]

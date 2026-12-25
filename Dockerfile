FROM node:22-alpine AS builder

WORKDIR /app

COPY package*.json .npmrc* ./
RUN npm install --no-package-lock

COPY . .
RUN npm run build:app

FROM nginx:alpine

COPY --from=builder /app/dist-app /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s \
  CMD wget --quiet --tries=1 --spider http://localhost/health || exit 1

CMD ["nginx", "-g", "daemon off;"]

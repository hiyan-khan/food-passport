FROM node:22-alpine AS build
WORKDIR /build
COPY package.json index.html legacy-migration.html sitemap.xml manifest.webmanifest ./
COPY app app
COPY assets assets
COPY data data
COPY scripts scripts
RUN npm run data:build

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /build/dist/ /usr/share/nginx/html/
EXPOSE 80

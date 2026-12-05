FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html data.js restaurants.json maintenance.md README.md DATA_POLICY.md /usr/share/nginx/html/
EXPOSE 80

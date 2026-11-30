FROM nginx:1.28-alpine
COPY gateway.conf /etc/nginx/conf.d/default.conf

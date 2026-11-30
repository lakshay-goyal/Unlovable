FROM nginx:1.28-alpine
COPY gateway.conf /etc/nginx/templates/default.conf.template

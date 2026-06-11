# Wraps the production web image with the AWS Lambda Web Adapter so the
# Next.js server runs unchanged inside Lambda. CI builds the normal web
# image first, then this thin layer on top of it.

ARG BASE_IMAGE=unlovable/web:latest
FROM ${BASE_IMAGE}

# The adapter runs as a Lambda extension and proxies invocations to the
# HTTP server listening on AWS_LWA_PORT.
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:0.9.1 /lambda-adapter /opt/extensions/lambda-adapter

ENV PORT=3001 \
    AWS_LWA_PORT=3001 \
    AWS_LWA_READINESS_CHECK_PATH=/api/health

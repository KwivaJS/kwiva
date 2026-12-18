# helpdesk-app production image.
#
# Build context is the repository root: the app depends on the @kwivajs/*
# workspace packages, so the whole workspace is copied and installed once.
# EasyPanel: app service with source path "/" and build file
# examples/helpdesk-app/Dockerfile.

FROM oven/bun:1
WORKDIR /app

COPY package.json bun.lock tsconfig.json ./
COPY packages ./packages
COPY examples/helpdesk-app ./examples/helpdesk-app

RUN bun install

WORKDIR /app/examples/helpdesk-app
RUN bun run build

ENV NODE_ENV=production PORT=3000
EXPOSE 3000
CMD ["bun", "run", "kwiva", "serve", "--port", "3000"]

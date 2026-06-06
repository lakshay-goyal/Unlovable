FROM oven/bun:1.3.0

WORKDIR /app

COPY package.json bun.lock bunfig.toml turbo.json .npmrc ./
COPY apps ./apps
COPY packages ./packages
COPY scripts ./scripts

RUN bun install --frozen-lockfile

EXPOSE 3000 3001 3002 3003 8081 19000 19001 19002

CMD ["bun", "run", "dev:local"]
